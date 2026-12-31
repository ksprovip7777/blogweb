'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createGasRuntime } = require('./helpers/gas-runtime');

function writeRowsFast(gas, table, rows) {
  if (!rows.length) return;
  const d = gas.schema.table(table);
  const cols = d.columns.map(c => c.name);
  const sh = gas.db.sheet(table);
  const startRow = Math.max(1, sh.getLastRow()) + 1;
  const needed = startRow + rows.length - 1;
  if (needed > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), needed - sh.getMaxRows() + 20);
  const matrix = rows.map(row => cols.map(col => (row[col] === undefined ? '' : row[col])));
  sh.getRange(startRow, 1, rows.length, cols.length).setValues(matrix);
  gas.db.clearDataCache(table);
}

function setupScaleDebtEnv() {
  const gas = createGasRuntime({
    properties: {
      MN_AUTH_PASSWORD_PEPPER_V1: 'perf-test-pepper-secret-at-least-32-characters',
      MN_AUTH_BOOTSTRAP_SECRET: 'perf-bootstrap-secret-at-least-32-characters',
      MN_SNAPSHOT_FOLDER_ID: 'perf-snapshot-folder-001'
    }
  });
  gas.DriveApp._createFolder('perf-snapshot-folder-001', 'PRIVATE');
  gas.ctx.mnCreateIsolatedTestWorkbook();
  gas.ctx.mnRunIsolatedWorkbookAcceptance();
  gas.ctx.mnSeedAuthorizationCatalog_();
  gas.ctx.mnAuthBootstrapFirstAdmin_({
    bootstrapSecret: 'perf-bootstrap-secret-at-least-32-characters',
    phone: '0900000001',
    fullName: 'Admin Perf',
    password: 'AdminPassword123!'
  });
  const admin = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000001', password: 'AdminPassword123!' });
  const createStaff = (phone, fullName, role) => {
    const res = gas.post({
      action: 'mnAuthCreateStaff',
      sessionToken: admin.sessionToken,
      input: { phone, fullName, password: 'StaffPassword123!', roleCodes: [role] }
    });
    assert.equal(res.success, true);
    const login = gas.post({ action: 'mnAuthStaffLogin', phone, password: 'StaffPassword123!' });
    assert.equal(login.success, true);
    return { userId: res.userId, token: login.sessionToken, fullName };
  };

  const accountant = createStaff('0900000002', 'Kế Toán Perf', 'ACCOUNTANT');
  const warehouse = createStaff('0900000003', 'Thủ Kho Perf', 'WAREHOUSE_DISPATCH');
  const sales1 = createStaff('0900000011', 'Sale Một', 'SALES');
  const sales2 = createStaff('0900000012', 'Sale Hai', 'SALES');
  const sales3 = createStaff('0900000013', 'Sale Ba', 'SALES');
  const salesList = [sales1, sales2, sales3];
  const adminRow = gas.db.all('Users').find(u => u.phone === '0900000001');
  const nowIso = '2026-12-30T08:00:00.000Z';
  const todayStr = gas.ctx.mnDebtHandoverToday_();

  gas.ctx.mnDebtHandoverEnsureTables_();

  // Seed 200 CRM customers (including one with {DEL} test code)
  const customers = [];
  const contacts = [];
  for (let i = 1; i <= 200; i++) {
    const cid = 'CUST-P-' + String(i).padStart(4, '0');
    customers.push({
      customer_id: cid,
      customer_code: i === 1 ? 'KH-DELCHECK' : ('KH' + String(i).padStart(5, '0')),
      customer_name: 'Khách Perf #' + i,
      customer_type: 'RETAIL',
      user_id: '',
      tax_code: '',
      company_name: '',
      default_address_id: '',
      customer_source: 'IMPORT',
      tier_code: '',
      tier_approved_at: '',
      total_eligible_purchase: 0,
      status: 'ACTIVE',
      notes: '',
      created_at: nowIso,
      created_by: adminRow.user_id,
      updated_at: nowIso,
      updated_by: adminRow.user_id
    });
    contacts.push({
      contact_id: 'CNT-P-' + String(i).padStart(4, '0'),
      customer_id: cid,
      contact_name: 'Khách Perf #' + i,
      phone: '09' + String(20000000 + i).slice(-8),
      email: '',
      contact_role: 'OWNER',
      is_primary: true,
      verified_at: '',
      status: 'ACTIVE',
      created_at: nowIso,
      created_by: adminRow.user_id,
      updated_at: nowIso,
      updated_by: adminRow.user_id
    });
  }
  writeRowsFast(gas, 'Customers', customers);
  writeRowsFast(gas, 'CustomerContacts', contacts);

  // Seed 3 active KYNO-* batches = 218 slips = exact 477,118,550 VND, COLLECTED=0
  const TARGET_TOTAL = 477118550;
  const counts = [80, 75, 63];
  const baseAmt = Math.floor(TARGET_TOTAL / 218);
  const amounts = new Array(218).fill(baseAmt);
  amounts[217] += TARGET_TOTAL - baseAmt * 218;

  const batches = [];
  const slips = [];
  let idx = 0;
  let expectedOverdue = 0;
  let expectedNoProof = 0;

  for (let b = 0; b < 3; b++) {
    const bid = 'DHB-KYNO-0' + (b + 1);
    const owner = salesList[b];
    let bTotal = 0;
    for (let j = 0; j < counts[b]; j++) {
      const i = idx++;
      const amt = amounts[i];
      bTotal += amt;
      const isOverdue = i % 3 === 0;
      const hasProof = i % 4 !== 0;
      if (isOverdue) expectedOverdue++;
      if (!hasProof) expectedNoProof++;
      slips.push({
        handover_slip_id: 'DHS-KYNO-' + String(i + 1).padStart(4, '0'),
        handover_batch_id: bid,
        slip_code: 'KY-' + String(20000 + i),
        slip_date: '2026-12-10',
        delivery_date: '2026-12-10',
        due_date: isOverdue ? '2026-12-15' : '2027-01-20',
        sales_order_id: '',
        customer_id: customers[i % customers.length].customer_id,
        customer_name: customers[i % customers.length].customer_name,
        customer_phone: contacts[i % contacts.length].phone,
        deliverer_name: 'Tài Xế Perf',
        assigned_sales_user_id: owner.userId,
        assigned_amount: amt,
        actual_amount: amt,
        discrepancy_amount: 0,
        collected_amount: 0,
        pending_collection_amount: 0,
        remaining_amount: amt,
        slip_status: i < 20 ? 'PENDING_ACCEPT' : 'ACCEPTED',
        reconcile_status: i < 20 ? 'UNRECONCILED' : 'MATCHED',
        discrepancy_reason: '',
        proof_file_id: '',
        proof_url: hasProof ? 'https://lh3.googleusercontent.com/d/1ValidPerfProofId000001=w1200' : '',
        pending_receipt_id: '',
        pending_payment_method: '',
        pending_transaction_ref: '',
        accepted_at: i < 20 ? '' : nowIso,
        accepted_by: i < 20 ? '' : owner.userId,
        reconciled_at: '',
        reconciled_by: '',
        promised_payment_date: '',
        next_follow_up_at: '',
        last_contacted_at: '',
        last_contact_note: '',
        follow_up_count: 0,
        notes: '',
        created_at: nowIso,
        updated_at: nowIso
      });
    }
    batches.push({
      handover_batch_id: bid,
      batch_code: 'KYNO-PERF-0' + (b + 1),
      batch_title: 'Đợt KYNO #' + (b + 1),
      handover_date: '2026-12-20',
      due_date: '2027-01-20',
      handed_over_by: accountant.userId,
      assigned_sales_user_id: owner.userId,
      source_type: 'IMPORT_EXCEL',
      total_slips: counts[b],
      accepted_slips: counts[b] - (b === 0 ? 20 : 0),
      settled_slips: 0,
      total_assigned_amount: bTotal,
      total_actual_amount: bTotal,
      total_collected_amount: 0,
      total_remaining_amount: bTotal,
      batch_status: 'IN_PROGRESS',
      accepted_at: nowIso,
      completed_at: '',
      notes: '',
      created_at: '2026-12-20T08:00:0' + b + 'Z',
      updated_at: nowIso
    });
  }

  // Seed 22 CANCELLED KV-* batches = 2,235 CANCELLED slips
  let left = 2235;
  let kvIdx = 0;
  for (let b = 0; b < 22; b++) {
    const bid = 'DHB-KV-' + String(b + 1).padStart(2, '0');
    const cnt = b === 21 ? left : 102;
    left -= cnt;
    for (let j = 0; j < cnt; j++) {
      const i = kvIdx++;
      slips.push({
        handover_slip_id: 'DHS-KV-' + String(i + 1).padStart(4, '0'),
        handover_batch_id: bid,
        slip_code: i === 0 ? 'KV-REUSE-001' : ('KV-' + String(60000 + i)),
        slip_date: '2026-11-10',
        delivery_date: '2026-11-10',
        due_date: '2026-11-25',
        sales_order_id: '',
        customer_id: customers[i % customers.length].customer_id,
        customer_name: customers[i % customers.length].customer_name,
        customer_phone: contacts[i % contacts.length].phone,
        deliverer_name: 'Tài Xế Cũ',
        assigned_sales_user_id: sales1.userId,
        assigned_amount: 500000,
        actual_amount: 500000,
        discrepancy_amount: 0,
        collected_amount: 0,
        pending_collection_amount: 0,
        remaining_amount: 500000,
        slip_status: 'CANCELLED',
        reconcile_status: 'UNRECONCILED',
        discrepancy_reason: '',
        proof_file_id: '',
        proof_url: '',
        pending_receipt_id: '',
        pending_payment_method: '',
        pending_transaction_ref: '',
        accepted_at: '',
        accepted_by: '',
        reconciled_at: '',
        reconciled_by: '',
        promised_payment_date: '',
        next_follow_up_at: '',
        last_contacted_at: '',
        last_contact_note: '',
        follow_up_count: 0,
        notes: 'Archived KV cancelled slip',
        created_at: '2026-11-10T08:00:00Z',
        updated_at: '2026-11-15T08:00:00Z'
      });
    }
    batches.push({
      handover_batch_id: bid,
      batch_code: 'KV-ARCH-' + String(b + 1).padStart(2, '0'),
      batch_title: 'Lưu trữ KV đã hủy #' + (b + 1),
      handover_date: '2026-11-10',
      due_date: '2026-11-25',
      handed_over_by: accountant.userId,
      assigned_sales_user_id: sales1.userId,
      source_type: 'IMPORT_EXCEL',
      total_slips: 0,
      accepted_slips: 0,
      settled_slips: 0,
      total_assigned_amount: 0,
      total_actual_amount: 0,
      total_collected_amount: 0,
      total_remaining_amount: 0,
      batch_status: 'CANCELLED',
      accepted_at: '',
      completed_at: '',
      notes: '',
      created_at: '2026-11-10T08:00:00Z',
      updated_at: '2026-11-15T08:00:00Z'
    });
  }

  writeRowsFast(gas, 'DebtHandoverBatches', batches);
  writeRowsFast(gas, 'DebtHandoverSlips', slips);
  gas.db.clearCache();
  gas.scriptCache._clear();

  return { gas, admin, accountant, warehouse, sales1, sales2, sales3, expectedOverdue, expectedNoProof, todayStr };
}

test('Debt Handover live-scale totals, CANCELLED archive retrieval, RBAC isolation & perf budgets', () => {
  const { gas, admin, accountant, warehouse, sales1, sales2, expectedOverdue, expectedNoProof } = setupScaleDebtEnv();

  // 1. Default workspace returns ONLY 218 active KYNO slips with exact 477,118,550 VND totals
  const wsAcc = gas.post({
    action: 'mnDebtHandoverGetWorkspace',
    sessionToken: accountant.token,
    filters: { includeEvents: false, includeEligibleOrders: false, includeLookups: true }
  });
  assert.equal(wsAcc.success, true);
  assert.equal(wsAcc.slips.length, 218);
  assert.equal(wsAcc.pagination.totalMatched, 218);
  assert.equal(wsAcc.pagination.totalPages, 1);
  assert.equal(wsAcc.events.length, 0);
  assert.equal(wsAcc.eligibleOrders.length, 0);
  assert.equal(wsAcc.summary.totalSlips, 218);
  assert.equal(wsAcc.summary.totalActualAmount, 477118550);
  assert.equal(wsAcc.summary.totalRemainingAmount, 477118550);
  assert.equal(wsAcc.summary.totalCollectedAmount, 0);
  assert.equal(wsAcc.summary.overdueSlips, expectedOverdue);
  assert.equal(wsAcc.summary.missingProofSlips, expectedNoProof);
  assert.equal(wsAcc.summary.cancelledSlips, 2235);
  assert.equal(wsAcc.summary.returnedOrCancelledSlips, 2235);
  assert.equal(wsAcc.summary.totalBatches, 3);
  assert.equal(wsAcc.batches.length, 25); // 3 active + 22 archived CANCELLED

  // Sum of salesSummaries equals global summary
  const ssTotal = wsAcc.salesSummaries.reduce((s, r) => s + r.totalActualAmount, 0);
  assert.equal(ssTotal, 477118550);
  // Sum of customerSummaries equals global summary
  const csTotal = wsAcc.customerSummaries.reduce((s, r) => s + r.totalActualAmount, 0);
  assert.equal(csTotal, 477118550);

  // 2. Warm lean workspace hits ScriptCache with <= 2 sheetReads (0 DebtHandover* sheet reads)
  const rBefore = gas.stats.sheetReads;
  const wsWarm = gas.post({
    action: 'mnDebtHandoverGetWorkspace',
    sessionToken: accountant.token,
    filters: { status: 'OVERDUE', slipsOnly: true, includeEvents: false, includeEligibleOrders: false, includeLookups: false }
  });
  const readsUsed = gas.stats.sheetReads - rBefore;
  assert.equal(wsWarm.success, true);
  assert.equal(wsWarm.slips.length, expectedOverdue);
  assert.ok(readsUsed <= 2, `Expected warm lean workspace sheetReads <= 2, got ${readsUsed}`);

  // 3. Archived CANCELLED KV batch is still retrievable via batchId or status=RETURNED
  const kvBatch = gas.post({
    action: 'mnDebtHandoverGetWorkspace',
    sessionToken: accountant.token,
    filters: { batchId: 'DHB-KV-01', includeEvents: false, includeEligibleOrders: false, includeLookups: false }
  });
  assert.equal(kvBatch.success, true);
  assert.equal(kvBatch.slips.length, 102);
  assert.ok(kvBatch.slips.every(s => s.slipStatus === 'CANCELLED'));

  const retTab = gas.post({
    action: 'mnDebtHandoverGetWorkspace',
    sessionToken: accountant.token,
    filters: { status: 'RETURNED', limit: 500, includeEvents: false, includeEligibleOrders: false, includeLookups: false }
  });
  assert.equal(retTab.success, true);
  assert.equal(retTab.pagination.totalMatched, 2235);
  assert.equal(retTab.slips.length, 500);

  // 4. RBAC strict isolation: Sales 1 sees only own 80 active slips; Sales 2 sees only own 75; cross-Sales forbidden
  const wsS1 = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales1.token, filters: { includeEvents: false, includeEligibleOrders: false } });
  const wsS2 = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales2.token, filters: { includeEvents: false, includeEligibleOrders: false } });
  assert.equal(wsS1.slips.length, 80);
  assert.equal(wsS2.slips.length, 75);
  assert.ok(wsS1.slips.every(s => s.assignedSalesUserId === sales1.userId));
  assert.ok(wsS2.slips.every(s => s.assignedSalesUserId === sales2.userId));
  assert.equal(
    gas.post({ action: 'mnDebtHandoverRespond', sessionToken: sales2.token, input: { action: 'ACCEPT_SLIP', handover_slip_id: 'DHS-KYNO-0001' } }).code,
    'FORBIDDEN'
  );
  // Warehouse cannot confirm collection, reconcile, or manage batch
  assert.equal(
    gas.post({ action: 'mnDebtHandoverConfirmCollection', sessionToken: warehouse.token, input: { handover_slip_id: 'DHS-KYNO-0001', decision: 'CONFIRM' } }).code,
    'FORBIDDEN'
  );
  assert.equal(
    gas.post({ action: 'mnDebtHandoverReconcileSlip', sessionToken: warehouse.token, input: { handover_slip_id: 'DHS-KYNO-0001', mode: 'ADJUST', actual_amount: 1000 } }).code,
    'FORBIDDEN'
  );
  assert.equal(
    gas.post({ action: 'mnDebtHandoverManageBatch', sessionToken: warehouse.token, input: { action: 'UPDATE_DUE_DATE', handover_batch_id: 'DHB-KYNO-01', due_date: '2027-02-01' } }).code,
    'FORBIDDEN'
  );
  // Admin can view full portfolio
  const wsAdmin = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: admin.sessionToken, filters: { slipsOnly: true } });
  assert.equal(wsAdmin.summary.totalSlips, 218);

  // 5. Edge case: oversized OCR image rejected cleanly
  const bigB64 = 'A'.repeat(460001);
  const bigScan = gas.post({ action: 'mnDebtHandoverScanImage', sessionToken: accountant.token, input: { base64_data: bigB64, mime_type: 'image/jpeg' } });
  assert.equal(bigScan.success, false);

  // 6. Edge case: duplicate slip code against CANCELLED KV slip succeeds, {DEL1} matches KH-DELCHECK, long note preserved, delta DTO returned, cache invalidated immediately
  const longNote = 'Ghi chú rất dài '.repeat(35);
  const created = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'TEST-PERF-EDGE-001',
      auto_accept: true,
      source_type: 'MANUAL',
      assigned_sales_user_id: sales1.userId,
      handover_date: '2026-12-30',
      due_date: '2027-01-30',
      manual_slips: [{
        slip_code: 'KV-REUSE-001',
        customer_name: 'Khách {DEL1} Tái Dùng',
        customer_code: 'KH-DELCHECK{DEL1}',
        assigned_amount: 123456,
        notes: longNote
      }]
    }
  });
  assert.equal(created.success, true, JSON.stringify(created));
  assert.ok(created.updatedSlip && created.updatedBatch && Array.isArray(created.newEvents));
  assert.equal(created.updatedSlip.customerId, 'CUST-P-0001');
  assert.equal(created.updatedSlip.notes, longNote.trim());

  // Idempotent replay returns recovered without duplicating
  const replay = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'TEST-PERF-EDGE-001',
      auto_accept: true,
      assigned_sales_user_id: sales1.userId,
      manual_slips: [{ slip_code: 'KV-REUSE-001', customer_name: 'X', assigned_amount: 123456 }]
    }
  });
  assert.equal(replay.success, true);
  assert.equal(replay.recovered, true);

  // Workspace cache MUST reflect new slip immediately (218 -> 219!)
  const wsAfterCreate = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { slipsOnly: true } });
  assert.equal(wsAfterCreate.summary.totalSlips, 219);
  assert.equal(wsAfterCreate.summary.totalActualAmount, 477118550 + 123456);

  // 7. Delta DTO parity + contiguous bulk write budget on UPDATE_DUE_DATE (63 slips)
  const wBefore = gas.stats.sheetWrites;
  const updDue = gas.post({
    action: 'mnDebtHandoverManageBatch',
    sessionToken: accountant.token,
    input: { action: 'UPDATE_DUE_DATE', handover_batch_id: 'DHB-KYNO-03', due_date: '2027-02-28', reason: 'Gia hạn kiểm thử' }
  });
  const writesUsed = gas.stats.sheetWrites - wBefore;
  assert.equal(updDue.success, true);
  assert.equal(updDue.updatedSlipsCount, 63);
  assert.equal(updDue.updatedSlips.length, 63);
  assert.ok(writesUsed <= 16, `Expected coalesced contiguous bulk sheetWrites <= 16 for 63 slips, got ${writesUsed}`);

  const verifyDue = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { batchId: 'DHB-KYNO-03', slipsOnly: true } });
  assert.ok(verifyDue.slips.every(s => s.dueDate === '2027-02-28'));

  // 8. Respond ACCEPT_SLIP delta matches workspace & invalidates cache
  const accRes = gas.post({ action: 'mnDebtHandoverRespond', sessionToken: sales1.token, input: { action: 'ACCEPT_SLIP', handover_slip_id: 'DHS-KYNO-0001' } });
  assert.equal(accRes.success, true);
  assert.equal(accRes.updatedSlip.slipStatus, 'ACCEPTED');
  assert.equal(accRes.updatedBatch.handoverBatchId, 'DHB-KYNO-01');
  const wsS1After = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales1.token, filters: { query: 'KY-20000', slipsOnly: true } });
  assert.equal(wsS1After.slips[0].slipStatus, 'ACCEPTED');

  // 9. Frontend mn-portal.js compiles & includes optimization primitives
  const portalJs = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'mn-platform', 'mn-portal.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(portalJs, { filename: 'mn-portal.js' }));
  for (const sym of [
    'applyDebtMutationDelta',
    'recomputeDebtAggregatesLocal',
    'debtQueryCache',
    'debtSlipEventsCache',
    'applyDebtCustomerSearch',
    'debt-slip-more',
    'rerenderDebtTabInPlace',
    'snapshotDebtWorkspaceLight',
    'restoreDebtWorkspaceLight',
    'mn-debt-panel',
    'mn-debt-live-status',
    'role="tablist"',
    'aria-selected',
    'aria-pressed',
    'scope="col"',
    'debt-clear-filters',
    'shell.inert',
    "mnIcon('scan'",
    "mnIcon('camera'",
    "mnIcon('search'",
    'debtHasActiveFilters',
    'syncDebtClearFiltersBtn',
    'resetDebtFilters',
    'applyDebtFilterChange',
    'mn-debt-clear-btn',
    'mn-debt-col-actions',
    'aria-label="Tìm kiếm phiếu công nợ"'
  ]) {
    assert.ok(portalJs.includes(sym), 'Missing Debt Handover symbol in mn-portal.js: ' + sym);
  }

  // 10. Frontend mn-portal.css modern web & UI/UX Pro Max invariants + validator guards
  const portalCss = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'mn-platform', 'mn-portal.css'), 'utf8');
  for (const tok of [
    'content-visibility: auto',
    'contain-intrinsic-size',
    '@container',
    '@property --mn-fade-start',
    '.visually-hidden',
    ':focus-visible',
    'scroll-padding-top',
    'pointer: coarse',
    '.mn-debt-toolbar',
    '.mn-debt-kpi-grid',
    '.mn-debt-bullet-card',
    'grid-template-columns: minmax(0, 1fr)',
    '.mn-debt-panel > *',
    '.mn-debt-col-actions',
    '.mn-debt-actions-cell .mn-btn',
    '@container debt-panel (width < 420px)'
  ]) {
    assert.ok(portalCss.includes(tok), 'Missing Debt Handover CSS token in mn-portal.css: ' + tok);
  }
  assert.ok(!portalCss.includes('z-index: 9999'), 'Forbidden z-index: 9999 found in mn-portal.css');
  assert.ok(!portalCss.includes('aspect-ratio: 4 / 3'), 'Forbidden aspect-ratio: 4 / 3 found in mn-portal.css');
});
