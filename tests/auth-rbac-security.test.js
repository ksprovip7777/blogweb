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
  assert.equal(seed.permissions, 85);
  assert.equal(seed.grantsCreated, 161);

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
  assert.equal(second.existingOrRevokedGrantsPreserved, 161);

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

test('Staff provisioning enforces lock/uniqueness, supports idempotency_key, and caches sessions', () => {
  const gas = bootstrapTestPlatform();
  const adminLogin = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000001', password: 'AdminPassword123!' });
  assert.equal(adminLogin.success, true);

  // Subsequent mnAuthMe hits ScriptCache for session lookup (0 PropertiesService session reads)
  const me1 = gas.post({ action: 'mnAuthMe', sessionToken: adminLogin.sessionToken });
  assert.equal(me1.authenticated, true);
  gas.stats.propsReads = 0;
  const me2 = gas.post({ action: 'mnAuthMe', sessionToken: adminLogin.sessionToken });
  assert.equal(me2.authenticated, true);
  assert.equal(gas.stats.propsReads, 1); // Only 1 mnDbId_(true) check at beginRequest_(), 0 session property reads

  // Create staff with idempotency_key
  gas.stats.flushCalls = 0;
  const staff1 = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: adminLogin.sessionToken,
    input: {
      phone: '0938141966',
      fullName: 'Võ Quang Hiếu',
      email: 'HieuVQ.VietTiep@gmail.com',
      password: 'StaffPassword123!',
      roleCodes: ['SALES'],
      idempotency_key: 'STF-IDEM-KEY-0001'
    }
  });
  assert.equal(staff1.success, true);
  assert.equal(staff1.email, 'hieuvq.viettiep@gmail.com');
  assert.equal(gas.stats.flushCalls, 1); // Single atomic lock + flush for Users + UserRoles

  // Idempotent replay with same key & payload returns same userId without duplicating Users
  const replay = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: adminLogin.sessionToken,
    input: {
      phone: '+84 938 141 966',
      fullName: 'Võ Quang Hiếu',
      email: 'hieuvq.viettiep@gmail.com',
      password: 'StaffPassword123!',
      roleCodes: ['SALES'],
      idempotency_key: 'STF-IDEM-KEY-0001'
    }
  });
  assert.equal(replay.success, true);
  assert.equal(replay.replayed, true);
  assert.equal(replay.userId, staff1.userId);
  assert.equal(gas.db.all('Users').filter(u => u.phone === '0938141966').length, 1);

  // Same idempotency_key with different payload rejected with CONFLICT
  const mismatch = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: adminLogin.sessionToken,
    input: {
      phone: '0938141999',
      fullName: 'Khác Tên',
      password: 'StaffPassword123!',
      roleCodes: ['SALES'],
      idempotency_key: 'STF-IDEM-KEY-0001'
    }
  });
  assert.equal(mismatch.success, false);
  assert.equal(mismatch.code, 'CONFLICT');

  // Duplicate normalized phone without same idempotency_key rejected with CONFLICT
  const dupPhone = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: adminLogin.sessionToken,
    input: {
      phone: '+84 938 141 966',
      fullName: 'Trùng SĐT',
      email: 'other@test.local',
      password: 'StaffPassword123!',
      roleCodes: ['DRIVER']
    }
  });
  assert.equal(dupPhone.success, false);
  assert.equal(dupPhone.code, 'CONFLICT');

  // Duplicate email (case-insensitive) rejected with CONFLICT
  const dupEmail = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: adminLogin.sessionToken,
    input: {
      phone: '0938141888',
      fullName: 'Trùng Email',
      email: 'hieuvq.viettiep@gmail.com',
      password: 'StaffPassword123!',
      roleCodes: ['DRIVER']
    }
  });
  assert.equal(dupEmail.success, false);
  assert.equal(dupEmail.code, 'CONFLICT');
  assert.equal(gas.db.all('Users').filter(u => u.phone === '0938141966').length, 1);

  // AuditLogs must redact password_hash & password_salt for Users
  const userAudit = gas.db.all('AuditLogs').find(a => a.entity_type === 'Users' && a.entity_id === staff1.userId);
  assert.ok(userAudit);
  const parsedAfter = JSON.parse(userAudit.after_json);
  assert.equal(parsedAfter.password_hash, '[REDACTED]');
  assert.equal(parsedAfter.password_salt, '[REDACTED]');
});

test('Staff management, CRM edit/search, and workspace RBAC endpoints enforce strict scoping', () => {
  const gas = bootstrapTestPlatform();
  const adminToken = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000001', password: 'AdminPassword123!' }).sessionToken;
  const createStaff = (phone, fullName, roleCode) => {
    const res = gas.post({
      action: 'mnAuthCreateStaff',
      sessionToken: adminToken,
      input: { phone, fullName, password: 'StaffPassword123!', roleCodes: [roleCode] }
    });
    assert.equal(res.success, true);
    const login = gas.post({ action: 'mnAuthStaffLogin', phone, password: 'StaffPassword123!' });
    assert.equal(login.success, true);
    return { userId: res.userId, token: login.sessionToken };
  };
  const sales1 = createStaff('0900000011', 'Sales One', 'SALES');
  const sales2 = createStaff('0900000012', 'Sales Two', 'SALES');
  const adminMe = gas.post({ action: 'mnAuthMe', sessionToken: adminToken });

  // mnAuthListStaff: Admin sees list without password secrets; Sales rejected
  const staffListDenied = gas.post({ action: 'mnAuthListStaff', sessionToken: sales1.token, filters: {} });
  assert.equal(staffListDenied.success, false);
  const staffList = gas.post({ action: 'mnAuthListStaff', sessionToken: adminToken, filters: {} });
  assert.equal(staffList.success, true);
  assert.ok(staffList.items.length >= 3);
  staffList.items.forEach(item => {
    assert.equal(item.password_hash, undefined);
    assert.equal(item.password_salt, undefined);
  });

  // mnAuthUpdateStaff & mnAuthSetStaffStatus guards
  const updStaff = gas.post({
    action: 'mnAuthUpdateStaff',
    sessionToken: adminToken,
    userId: sales1.userId,
    changes: { full_name: 'Sales One Updated', email: 'sales1@lotusglass.local' },
    reason: 'Cập nhật hồ sơ Sales 1'
  });
  assert.equal(updStaff.success, true);
  assert.equal(updStaff.user.fullName, 'Sales One Updated');

  const selfLock = gas.post({
    action: 'mnAuthSetStaffStatus',
    sessionToken: adminToken,
    userId: adminMe.user.userId,
    status: 'LOCKED',
    reason: 'Test tự khóa'
  });
  assert.equal(selfLock.success, false);
  assert.equal(selfLock.code, 'CONFLICT');

  const lockSales2 = gas.post({
    action: 'mnAuthSetStaffStatus',
    sessionToken: adminToken,
    userId: sales2.userId,
    status: 'LOCKED',
    reason: 'Tạm khóa tài khoản thử nghiệm'
  });
  assert.equal(lockSales2.success, true);
  assert.equal(gas.post({ action: 'mnAuthSetStaffStatus', sessionToken: adminToken, userId: sales2.userId, status: 'ACTIVE', reason: 'Mở lại tài khoản' }).success, true);

  // CRM Search (via CustomerContacts phone!) + Update Customer + Update Address scope isolation
  const cust1 = gas.post({
    action: 'mnCrmCreateCustomer',
    sessionToken: sales1.token,
    input: { customer_name: 'Nhà hàng Pha Lê Q1', phone: '0911222333', customer_type: 'HORECA' }
  });
  assert.equal(cust1.success, true);
  const addr1 = gas.post({
    action: 'mnCrmAddCustomerAddress',
    sessionToken: sales1.token,
    input: {
      idempotency_key: 'ADDR-RBAC-0001',
      customer_id: cust1.customerId,
      recipient_name: 'Chị Lan',
      recipient_phone: '0911222333',
      province: 'TP.HCM',
      district: 'Quận 1',
      address_line: '12 Nguyễn Huệ'
    }
  });
  assert.equal(addr1.success, true);

  // Empty query returns Sales1's customers, phone search works via joined CustomerContacts
  const searchEmpty = gas.post({ action: 'mnCrmSearchCustomers', sessionToken: sales1.token, filters: {} });
  assert.equal(searchEmpty.success, true);
  assert.ok(searchEmpty.items.some(c => c.customerId === cust1.customerId && c.phone === '0911222333'));

  const searchPhone = gas.post({ action: 'mnCrmSearchCustomers', sessionToken: sales1.token, filters: { query: '0911222333' } });
  assert.equal(searchPhone.items.length, 1);

  const sales2DeniedCust = gas.post({
    action: 'mnCrmUpdateCustomer',
    sessionToken: sales2.token,
    customerId: cust1.customerId,
    changes: { customer_name: 'Hijack' },
    reason: 'Unauthorized'
  });
  assert.equal(sales2DeniedCust.success, false);

  const sales1UpdCust = gas.post({
    action: 'mnCrmUpdateCustomer',
    sessionToken: sales1.token,
    customerId: cust1.customerId,
    changes: { customer_name: 'Nhà hàng Pha Lê Premium', phone: '0911222444' },
    reason: 'Đổi tên và SĐT khách'
  });
  assert.equal(sales1UpdCust.success, true);

  const sales1UpdAddr = gas.post({
    action: 'mnCrmUpdateCustomerAddress',
    sessionToken: sales1.token,
    addressId: addr1.addressId,
    changes: { address_line: '18 Lê Lợi', district: 'Quận 1' },
    reason: 'Cập nhật số nhà mới'
  });
  assert.equal(sales1UpdAddr.success, true);

  // Workspace RBAC isolation: Sales denied Finance & Delivery resources; Customer denied all internal workspaces
  const custReg = gas.post({
    action: 'mnAuthRegister',
    phone: '0988777666',
    password: 'CustPassword123!',
    fullName: 'Khách Thường'
  });
  assert.equal(custReg.success, true);

  assert.equal(gas.post({ action: 'mnFinanceGetStaffWorkspace', sessionToken: sales1.token }).success, false);
  assert.equal(gas.post({ action: 'mnDeliveryListStaffResources', sessionToken: sales1.token }).success, false);
  const sales1DebtWs = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales1.token });
  assert.equal(sales1DebtWs.success, true);
  assert.equal(sales1DebtWs.canManage, false);
  assert.equal(sales1DebtWs.canDispatch, false);
  assert.equal(sales1DebtWs.canSelfClaim, true);
  // Sales cannot use standard dispatch without self_claim=true, and cannot self_claim on behalf of another Sales user
  assert.equal(gas.post({ action: 'mnDebtHandoverCreateBatch', sessionToken: sales1.token, input: { assigned_sales_user_id: sales1.userId, manual_slips: [{ slip_code: 'S1', customer_name: 'X', assigned_amount: 100000 }] } }).success, false);
  assert.equal(gas.post({ action: 'mnDebtHandoverCreateBatch', sessionToken: sales1.token, input: { self_claim: true, assigned_sales_user_id: sales2.userId, manual_slips: [{ slip_code: 'S2', customer_name: 'X', assigned_amount: 100000 }] } }).code, 'FORBIDDEN');

  // Warehouse can read Debt Handover workspace & dispatch slips to Sales, but CANNOT confirm collections, reconcile, or manage batches
  const whStaff = createStaff('0900000013', 'Thủ Kho Test', 'WAREHOUSE_DISPATCH');
  const whDebtWs = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: whStaff.token });
  assert.equal(whDebtWs.success, true);
  assert.equal(whDebtWs.canDispatch, true);
  assert.equal(whDebtWs.isWarehouseOnly, true);
  assert.equal(whDebtWs.canManage, false);
  assert.equal(whDebtWs.canReconcile, false);
  const whCreated = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: whStaff.token,
    input: { assigned_sales_user_id: sales1.userId, manual_slips: [{ slip_code: 'WH-S1', customer_name: 'Khách Kho Giao', assigned_amount: 150000 }] }
  });
  assert.equal(whCreated.success, true);
  assert.equal(gas.post({ action: 'mnDebtHandoverConfirmCollection', sessionToken: whStaff.token, input: { handover_slip_id: whCreated.slipIds[0], decision: 'CONFIRM' } }).code, 'FORBIDDEN');
  assert.equal(gas.post({ action: 'mnDebtHandoverReconcileSlip', sessionToken: whStaff.token, input: { handover_slip_id: whCreated.slipIds[0], mode: 'ADJUST', actual_amount: 100000, reason: 'No perm' } }).code, 'FORBIDDEN');
  assert.equal(gas.post({ action: 'mnDebtHandoverManageBatch', sessionToken: whStaff.token, input: { action: 'CANCEL_BATCH', handover_batch_id: whCreated.handoverBatchId, reason: 'No perm' } }).code, 'FORBIDDEN');

  assert.equal(gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: custReg.sessionToken }).success, false);
  assert.equal(gas.post({ action: 'mnCatalogGetAdminWorkspace', sessionToken: custReg.sessionToken }).success, false);
  assert.equal(gas.post({ action: 'mnInventoryGetStaffWorkspace', sessionToken: custReg.sessionToken }).success, false);
  assert.equal(gas.post({ action: 'mnPromotionGetAdminWorkspace', sessionToken: custReg.sessionToken }).success, false);
});

test('Gateway enforces tiered body size limits: 64KB standard vs 512KB bulk routes', () => {
  const gas = bootstrapTestPlatform();
  const adminLogin = gas.post({
    action: 'mnAuthStaffLogin',
    phone: '0900000001',
    password: 'AdminPassword123!'
  });
  assert.equal(adminLogin.success, true);

  // >64KB on standard route (mnAuthMe) rejected with VALIDATION_ERROR
  const stdTooLarge = gas.post({
    action: 'mnAuthMe',
    sessionToken: adminLogin.sessionToken,
    pad: 'x'.repeat(70 * 1024)
  });
  assert.equal(stdTooLarge.success, false);
  assert.equal(stdTooLarge.code, 'VALIDATION_ERROR');
  assert.match(stdTooLarge.message, /vượt giới hạn/i);

  // ~180KB on allowlisted bulk route (mnCatalogBulkUpsert) passes gateway body check
  const bulkOk = gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: adminLogin.sessionToken,
    input: {
      entity_type: 'UNITS',
      rows: [{ unit_code: 'BIGUNIT', unit_name: 'Đơn vị kiểm thử', description: 'd'.repeat(180 * 1024) }]
    }
  });
  assert.equal(bulkOk.success, true);
  assert.equal(bulkOk.created, 1);

  // >512KB on bulk route rejected with VALIDATION_ERROR
  const bulkTooLarge = gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: adminLogin.sessionToken,
    pad: 'y'.repeat(530 * 1024)
  });
  assert.equal(bulkTooLarge.success, false);
  assert.equal(bulkTooLarge.code, 'VALIDATION_ERROR');
  assert.match(bulkTooLarge.message, /vượt giới hạn/i);
});
