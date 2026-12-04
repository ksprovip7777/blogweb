'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGasRuntime } = require('./helpers/gas-runtime');

test('Schema registry, migrations, 78 business tables, and presentation checks pass', () => {
  const gas = createGasRuntime();
  const created = gas.ctx.mnCreateIsolatedTestWorkbook();
  assert.equal(created.success, true);
  assert.match(created.spreadsheetName, /^TEST_MN_PPTANSAIGON_DB_/);

  const acceptance = gas.ctx.mnRunIsolatedWorkbookAcceptance();
  assert.equal(acceptance.success, true);
  assert.equal(acceptance.infrastructureTabs, 4);
  assert.equal(acceptance.businessTabs, 78);
  assert.equal(acceptance.tests.static.totalTables, 78);
  assert.equal(acceptance.tests.static.failureCount, 0);
  assert.equal(acceptance.tests.headers.success, true);
  assert.equal(acceptance.tests.presentation.success, true);
  assert.equal(acceptance.tests.kiotVietNormalizer.success, true);

  const validation = gas.schema.validateAll();
  assert.equal(validation.valid, true);
  assert.equal(validation.tableCount, 78);
  assert.equal(validation.foreignKeyCount, 220);
});

test('MN_DB read cache eliminates redundant sheet reads and invalidates on write & lock', () => {
  const gas = createGasRuntime();
  gas.ctx.mnCreateIsolatedTestWorkbook();
  gas.ctx.mnRunIsolatedWorkbookAcceptance();
  gas.ctx.mnSeedAuthorizationCatalog_();

  gas.db.clearCache();
  gas.stats.sheetReads = 0;

  const first = gas.db.all('Roles');
  const readsAfterFirst = gas.stats.sheetReads;
  assert.equal(first.length, 6);
  assert.ok(readsAfterFirst >= 1);

  // Repeated all() and byId() calls must hit the in-memory cache with 0 new sheet reads
  const second = gas.db.all('Roles');
  const byId = gas.db.byId('Roles', first[0].role_id);
  assert.equal(gas.stats.sheetReads, readsAfterFirst);
  assert.equal(second.length, 6);
  assert.equal(byId.role_code, first[0].role_code);

  // Mutating returned object must NOT corrupt cached rows
  byId.role_code = 'MUTATED';
  assert.equal(gas.db.byId('Roles', first[0].role_id).role_code, first[0].role_code);

  // Writing invalidates table cache and records accurate module_code in AuditLogs
  const cat = gas.db.insert('Categories', {
    category_code: 'GLASS',
    category_name: 'Ly thủy tinh',
    sort_order: 1,
    status: 'ACTIVE'
  }, null);
  assert.equal(cat.success, true);
  assert.equal(gas.db.byId('Categories', cat.id).category_code, 'GLASS');

  const audits = gas.db.all('AuditLogs').filter(a => a.entity_id === cat.id);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].entity_type, 'Categories');
  assert.equal(audits[0].module_code, 'CATALOG'); // Fixed bug: was always 'PLATFORM'

  // Multi-write inside warm connection must NOT reopen SpreadsheetApp.openById per write
  const opensBefore = gas.stats.openByIdCalls;
  const upd = gas.db.update('Categories', cat.id, { category_name: 'Ly cao cấp' }, null, 'Rename');
  assert.equal(upd.success, true);
  assert.equal(gas.stats.openByIdCalls, opensBefore);
  assert.equal(gas.db.byId('Categories', cat.id).category_name, 'Ly cao cấp');
});

test('RBAC catalog ScriptCache cuts repeated sheet reads and invalidates immediately on revoke', () => {
  const gas = createGasRuntime({
    properties: {
      MN_AUTH_PASSWORD_PEPPER_V1: 'test-pepper-secret-at-least-32-characters-long',
      MN_AUTH_BOOTSTRAP_SECRET: 'bootstrap-secret-at-least-32-characters-long'
    }
  });
  gas.ctx.mnCreateIsolatedTestWorkbook();
  gas.ctx.mnRunIsolatedWorkbookAcceptance();
  gas.ctx.mnSeedAuthorizationCatalog_();
  gas.ctx.mnAuthBootstrapFirstAdmin_({
    bootstrapSecret: 'bootstrap-secret-at-least-32-characters-long',
    phone: '0900000001',
    fullName: 'Admin TEST',
    email: 'admin@test.local',
    password: 'AdminPassword123!'
  });

  const login = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000001', password: 'AdminPassword123!' });
  assert.equal(login.success, true);

  // Clear ScriptCache to measure cold vs warm RBAC catalog reads across separate HTTP requests
  gas.scriptCache._clear();
  gas.stats.sheetReads = 0;
  const firstMe = gas.post({ action: 'mnAuthMe', sessionToken: login.sessionToken });
  const readsCold = gas.stats.sheetReads;
  assert.equal(firstMe.authenticated, true);

  gas.stats.sheetReads = 0;
  const secondMe = gas.post({ action: 'mnAuthMe', sessionToken: login.sessionToken });
  const readsWarm = gas.stats.sheetReads;
  assert.equal(secondMe.authenticated, true);
  assert.ok(readsWarm < readsCold, `Expected warm RBAC reads (${readsWarm}) < cold reads (${readsCold})`);
  assert.ok(readsCold - readsWarm >= 3, `Expected at least 3 fewer sheet reads (saved ${readsCold - readsWarm})`);
  assert.equal(readsWarm, 2); // Only Users + UserRoles read; 0 header/catalog reads

  // Full cold container (clearCache + clear ScriptCache) vs warm request saves >= 8 sheet reads
  gas.db.clearCache();
  gas.scriptCache._clear();
  gas.stats.sheetReads = 0;
  const fullColdMe = gas.post({ action: 'mnAuthMe', sessionToken: login.sessionToken });
  const readsFullCold = gas.stats.sheetReads;
  assert.equal(fullColdMe.authenticated, true);
  assert.ok(readsFullCold - readsWarm >= 8, `Expected at least 8 fewer reads vs full cold container (saved ${readsFullCold - readsWarm})`);

  // Revoking a RolePermission must immediately invalidate RBAC ScriptCache
  const rp = gas.db.all('RolePermissions').find(r => r.status === 'ACTIVE');
  const perm = gas.db.byId('Permissions', rp.permission_id);
  const adminRole = gas.db.all('Roles').find(r => r.role_code === 'ADMIN');
  const adminGrant = gas.db.all('RolePermissions').find(
    r => r.role_id === adminRole.role_id && r.permission_id === perm.permission_id && r.status === 'ACTIVE'
  );
  gas.db.update('RolePermissions', adminGrant.role_permission_id, { status: 'REVOKED' }, null, 'Revoke test');

  const principalAfter = gas.ctx.mnAuthzResolvePrincipal_(login.sessionToken);
  assert.equal(principalAfter.permissionCodes.includes(perm.permission_code), false);
});

test('MN_DB skips redundant format RPCs, flushes dirty locks, and batches multi-row writes', () => {
  const gas = createGasRuntime();
  gas.ctx.mnCreateIsolatedTestWorkbook();
  gas.ctx.mnRunIsolatedWorkbookAcceptance();

  // Read-only lock must not call SpreadsheetApp.flush()
  const flushesBeforeRead = gas.stats.flushCalls;
  gas.db.withLock(() => gas.db.all('Categories'));
  assert.equal(gas.stats.flushCalls, flushesBeforeRead);

  // First write probes format once; subsequent writes incur 0 format calls and flush on lock exit
  gas.stats.formatCalls = 0;
  gas.stats.flushCalls = 0;
  const c1 = gas.db.insert('Categories', {
    category_code: 'CAT-A', category_name: 'Danh mục A', sort_order: 1, status: 'ACTIVE'
  }, null);
  assert.equal(c1.success, true);
  assert.equal(gas.stats.formatCalls, 0);
  assert.equal(gas.stats.flushCalls, 1);

  // Batch insert 10 Categories in 1 lock: 4 sheetWrites total (journal start + table + journal finish + AuditLogs)
  gas.stats.sheetWrites = 0;
  gas.stats.flushCalls = 0;
  gas.stats.formatCalls = 0;
  const batchInputs = Array.from({ length: 10 }, (_, i) => ({
    category_code: 'CAT-B-' + String(i).padStart(2, '0'),
    category_name: 'Danh mục B ' + i,
    sort_order: i + 2,
    status: 'ACTIVE'
  }));
  const batchRes = gas.db.withLock(() => gas.db.batchInsertUnlocked_('Categories', batchInputs, null));
  assert.equal(batchRes.length, 10);
  assert.equal(gas.stats.flushCalls, 1);
  assert.equal(gas.stats.formatCalls, 0);
  assert.equal(gas.stats.sheetWrites, 4);
  assert.equal(gas.db.all('Categories').length, 11);
  assert.equal(gas.db.all('AuditLogs').filter(a => a.entity_type === 'Categories').length, 11);

  // Batch update 10 Categories in 1 lock flushes cleanly
  const updRes = gas.db.withLock(() =>
    gas.db.batchUpdateUnlocked_(
      'Categories',
      batchRes.map((r, i) => ({ id: r.id, changes: { sort_order: 100 + i } })),
      null,
      'Batch sort update'
    )
  );
  assert.equal(updRes.length, 10);
  assert.equal(gas.db.byId('Categories', batchRes[3].id).sort_order, 103);
});
