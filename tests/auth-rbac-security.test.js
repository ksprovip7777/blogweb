'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createGasRuntime } = require('./helpers/gas-runtime');

function bootstrapTestPlatform() {
  const gas = createGasRuntime({
    properties: {
      MN_AUTH_PASSWORD_PEPPER_V1: 'test-pepper-secret-at-least-32-characters-long',
      MN_AUTH_BOOTSTRAP_SECRET: 'bootstrap-secret-at-least-32-characters-long'
    }
  });
  gas.ctx.mnCreateIsolatedTestWorkbook();
  gas.ctx.mnRunIsolatedWorkbookAcceptance();
  const seed = gas.ctx.mnSeedAuthorizationCatalog_();
  assert.equal(seed.roles, 6);
  assert.equal(seed.permissions, 77);
  assert.equal(seed.grantsCreated, 140);

  const boot = gas.ctx.mnAuthBootstrapFirstAdmin_({
    bootstrapSecret: 'bootstrap-secret-at-least-32-characters-long',
    phone: '0900000001',
    fullName: 'Admin TEST',
    email: 'admin@test.local',
    password: 'AdminPassword123!'
  });
  assert.equal(boot.success, true);
  return gas;
}

test('Health endpoint returns BACKEND_2 READY without leaking sensitive metadata', () => {
  const gas = bootstrapTestPlatform();
  const res = gas.get({ action: 'health' });
  assert.equal(res.success, true);
  assert.equal(res.backend, 'BACKEND_2');
  assert.equal(res.status, 'READY');
  assert.equal(res.apiVersion, 'v1');
  assert.equal(res.spreadsheetId, undefined);

  const badGet = gas.get({ action: 'users' });
  assert.equal(badGet.success, false);
  assert.equal(badGet.code, 'ROUTE_NOT_FOUND');
});

test('Authorization seed is idempotent and preserves revoked grants', () => {
  const gas = bootstrapTestPlatform();
  const second = gas.ctx.mnSeedAuthorizationCatalog_();
  assert.equal(second.grantsCreated, 0);
  assert.equal(second.existingOrRevokedGrantsPreserved, 140);

  // Revoke one grant and confirm re-seeding does NOT restore it
  const rp = gas.db.all('RolePermissions')[0];
  gas.db.update('RolePermissions', rp.role_permission_id, { status: 'REVOKED' }, null, 'Test revoke');
  const third = gas.ctx.mnSeedAuthorizationCatalog_();
  assert.equal(third.grantsCreated, 0);
  assert.equal(gas.db.byId('RolePermissions', rp.role_permission_id).status, 'REVOKED');
});

test('Customer auth lifecycle, profile update, rate limiting, and session pruning', () => {
  const gas = bootstrapTestPlatform();

  // Seed an expired session to verify opportunistic pruning on new session creation
  gas.propsStore.set('MN_AUTH_SESSION_' + '0'.repeat(64), JSON.stringify({
    userId: 'old-user',
    expiresAt: new Date(Date.now() - 10000).toISOString()
  }));

  const reg = gas.post({
    action: 'mnAuthRegister',
    fullName: 'Nguyễn Văn A',
    phone: '+84 912 345 678',
    password: 'CustomerPass123'
  });
  assert.equal(reg.success, true);
  assert.equal(reg.user.phone, '0912345678');
  assert.equal(reg.user.userType, 'CUSTOMER');
  assert.ok(reg.sessionToken);
  assert.equal(gas.propsStore.has('MN_AUTH_SESSION_' + '0'.repeat(64)), false); // Pruned!

  // Duplicate phone rejected with CONFLICT
  const dup = gas.post({
    action: 'mnAuthRegister',
    fullName: 'Duplicate',
    phone: '0912345678',
    password: 'CustomerPass123'
  });
  assert.equal(dup.success, false);
  assert.equal(dup.code, 'CONFLICT');

  // Profile update adds optional email
  const upd = gas.post({
    action: 'mnAuthUpdateProfile',
    sessionToken: reg.sessionToken,
    input: { email: 'khacha@test.local', full_name: 'Nguyễn Văn A Updated' }
  });
  assert.equal(upd.success, true);
  assert.equal(upd.user.email, 'khacha@test.local');

  // Logout revokes session
  const out = gas.post({ action: 'mnAuthLogout', sessionToken: reg.sessionToken });
  assert.equal(out.success, true);
  const meAfterLogout = gas.post({ action: 'mnAuthMe', sessionToken: reg.sessionToken });
  assert.equal(meAfterLogout.authenticated, false);

  // Brute-force lockout after 5 wrong passwords
  for (let i = 0; i < 5; i++) {
    const bad = gas.post({ action: 'mnAuthLogin', phone: '0912345678', password: 'WrongPassword!' });
    assert.equal(bad.success, false);
    assert.equal(bad.code, 'UNAUTHORIZED');
  }
  const locked = gas.post({ action: 'mnAuthLogin', phone: '0912345678', password: 'CustomerPass123' });
  assert.equal(locked.success, false);
  assert.equal(locked.code, 'RATE_LIMITED');

  // Clear cache simulates lockout expiry -> valid login succeeds
  gas.scriptCache._clear();
  const okLogin = gas.post({ action: 'mnAuthLogin', phone: '0912345678', password: 'CustomerPass123' });
  assert.equal(okLogin.success, true);
  assert.ok(okLogin.sessionToken);
});

test('RBAC and record-scope isolation block unauthorized cross-account & privilege escalation calls', () => {
  const gas = bootstrapTestPlatform();

  // Anonymous rejected
  const anon = gas.post({ action: 'mnCatalogListProducts', filters: {} });
  assert.equal(anon.success, false);
  assert.equal(anon.code, 'UNAUTHORIZED');

  // Register Customer A and Customer B
  const custA = gas.post({ action: 'mnAuthRegister', fullName: 'Khách A', phone: '0911111111', password: 'PasswordA123' });
  const custB = gas.post({ action: 'mnAuthRegister', fullName: 'Khách B', phone: '0922222222', password: 'PasswordB123' });
  assert.equal(custA.success, true);
  assert.equal(custB.success, true);

  // Customer A adds an address
  const addrA = gas.post({
    action: 'mnCrmAddCustomerAddress',
    sessionToken: custA.sessionToken,
    input: {
      idempotency_key: 'ADDR-TEST-A-0001',
      recipient_name: 'Khách A',
      recipient_phone: '0911111111',
      province: 'TP.HCM',
      district: 'Quận 6',
      address_line: '136 Bãi Sậy'
    }
  });
  assert.equal(addrA.success, true);

  // Customer B cannot set Customer A's address as default (even if trying to spoof userId/role)
  const crossAddr = gas.post({
    action: 'mnCrmSetDefaultCustomerAddress',
    sessionToken: custB.sessionToken,
    addressId: addrA.addressId,
    userId: custA.user.userId,
    role: 'ADMIN'
  });
  assert.equal(crossAddr.success, false);
  assert.equal(crossAddr.code, 'VALIDATION_ERROR');

  // Customer A cannot create staff users
  const custCreateStaff = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: custA.sessionToken,
    input: { phone: '0933333333', fullName: 'Fake Staff', password: 'StaffPassword123!', roleCodes: ['SALES'] }
  });
  assert.equal(custCreateStaff.success, false);
  assert.equal(custCreateStaff.code, 'FORBIDDEN');

  // Admin logs in and provisions Sales & Accountant
  const adminLogin = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000001', password: 'AdminPassword123!' });
  assert.equal(adminLogin.success, true);
  assert.deepEqual(adminLogin.user.roleCodes, ['ADMIN']);

  const salesUser = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: adminLogin.sessionToken,
    input: { phone: '0944444444', fullName: 'Sales One', password: 'SalesPassword123!', roleCodes: ['SALES'] }
  });
  assert.equal(salesUser.success, true);

  const salesLogin = gas.post({ action: 'mnAuthStaffLogin', phone: '0944444444', password: 'SalesPassword123!' });
  assert.equal(salesLogin.success, true);

  // Unassigned Sales cannot read Customer A's addresses
  const unassignedRead = gas.post({
    action: 'mnCrmListCustomerAddresses',
    sessionToken: salesLogin.sessionToken,
    customerId: custA.user.customerId
  });
  assert.equal(unassignedRead.success, false);
  assert.equal(unassignedRead.code, 'FORBIDDEN');

  // Admin assigns Sales to Customer A -> now Sales CAN read Customer A's addresses
  const assign = gas.post({
    action: 'mnCrmAssignSalesOwner',
    sessionToken: adminLogin.sessionToken,
    customerId: custA.user.customerId,
    salesUserId: salesUser.userId,
    reason: 'Phân công khu vực Q6'
  });
  assert.equal(assign.success, true);

  const assignedRead = gas.post({
    action: 'mnCrmListCustomerAddresses',
    sessionToken: salesLogin.sessionToken,
    customerId: custA.user.customerId
  });
  assert.equal(assignedRead.success, true);
  assert.equal(assignedRead.items.length, 1);

  // Sales cannot read SupplierLedger (Accountant/Admin only)
  const salesSupplier = gas.post({
    action: 'mnFinanceGetSupplierLedger',
    sessionToken: salesLogin.sessionToken,
    counterpartyCode: 'LOTUS_HQ'
  });
  assert.equal(salesSupplier.success, false);
  assert.equal(salesSupplier.code, 'FORBIDDEN');
});

test('Pure-JS V8 PBKDF2-HMAC-SHA256 matches Node crypto.pbkdf2Sync bit-for-bit across ASCII, UTF-8, and >64B keys', () => {
  const pepper = 'test-pepper-secret-at-least-32-characters-long';
  const gas = createGasRuntime({
    properties: { MN_AUTH_PASSWORD_PEPPER_V1: pepper }
  });

  const cases = [
    { password: 'AdminPassword123!', salt: 'salt-ascii-001' },
    { password: 'MậtKhẩuTiếngViệt@2026!', salt: 'muối-utf8-sài-gòn' },
    { password: 'VeryLongPasswordExceedingSixtyFourBytesAfterAppendingPepperValue1234567890!', salt: 'a'.repeat(64) }
  ];

  for (const tc of cases) {
    const t0 = Date.now();
    const actual = gas.ctx.mnAuthPasswordHash_(tc.password, tc.salt);
    const elapsedMs = Date.now() - t0;
    const expected = crypto.pbkdf2Sync(
      Buffer.from(tc.password + pepper, 'utf8'),
      Buffer.from(tc.salt, 'utf8'),
      10000,
      32,
      'sha256'
    ).toString('hex');
    assert.equal(actual, expected, 'PBKDF2 mismatch for password: ' + tc.password);
    assert.ok(elapsedMs < 2000, `PBKDF2 should run fast in V8 (took ${elapsedMs}ms)`);
  }
});
