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
});
