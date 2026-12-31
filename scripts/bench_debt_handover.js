#!/usr/bin/env node
'use strict';

/**
 * Repeatable Debt Handover benchmark at live-equivalent scale:
 *   - 3 active batches KYNO-01..03 = 218 active slips = 477,118,550 VND, COLLECTED=0
 *   - 22 CANCELLED batches KV-01..22 = 2,235 CANCELLED slips (total 2,453 slips, 25 batches)
 *   - 592 CRM customers + 592 active contacts + 592 sales assignments
 *   - 100 SalesOrders + 100 SalesOrderItems + 40 Shipments + 60 ShipmentItems
 *   - 5,000 DebtHandoverEvents (including proof URLs)
 *
 * Also measures frontend filter/render cost inside a lightweight VM sandbox.
 * Usage: node scripts/bench_debt_handover.js [--json]
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const { createGasRuntime } = require('../tests/helpers/gas-runtime');

const JSON_OUT = process.argv.includes('--json');

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function writeRowsFast(gas, table, rows) {
  if (!rows.length) return;
  const d = gas.schema.table(table);
  const cols = d.columns.map(c => c.name);
  const sh = gas.db.sheet(table);
  const lastRow = sh.getLastRow();
  const startRow = Math.max(1, lastRow) + 1;
  const needed = startRow + rows.length - 1;
  if (needed > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), needed - sh.getMaxRows() + 20);
  const matrix = rows.map(row => cols.map(col => (row[col] === undefined ? '' : row[col])));
  sh.getRange(startRow, 1, rows.length, cols.length).setValues(matrix);
  gas.db.clearDataCache(table);
}

function setupLiveScaleEnv() {
  const rng = makeRng(20261230);
  const gas = createGasRuntime({
    properties: {
      MN_AUTH_PASSWORD_PEPPER_V1: 'bench-pepper-secret-at-least-32-characters-long',
      MN_AUTH_BOOTSTRAP_SECRET: 'bench-bootstrap-secret-at-least-32-chars-long',
      MN_SNAPSHOT_FOLDER_ID: 'bench-snapshot-folder-001'
    }
  });
  gas.DriveApp._createFolder('bench-snapshot-folder-001', 'PRIVATE');
  gas.ctx.mnCreateIsolatedTestWorkbook();
  gas.ctx.mnRunIsolatedWorkbookAcceptance();
  gas.ctx.mnSeedAuthorizationCatalog_();
  gas.ctx.mnAuthBootstrapFirstAdmin_({
    bootstrapSecret: 'bench-bootstrap-secret-at-least-32-chars-long',
    phone: '0900000001',
    fullName: 'Admin Lotus',
    password: 'AdminPassword123!'
  });

  const admin = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000001', password: 'AdminPassword123!' });
  const createStaff = (phone, fullName, role) => {
    const res = gas.post({
      action: 'mnAuthCreateStaff',
      sessionToken: admin.sessionToken,
      input: { phone, fullName, password: 'StaffPassword123!', roleCodes: [role] }
    });
    const login = gas.post({ action: 'mnAuthStaffLogin', phone, password: 'StaffPassword123!' });
    return { userId: res.userId, token: login.sessionToken, fullName };
  };

  const accountant = createStaff('0900000002', 'Kế Toán Trưởng', 'ACCOUNTANT');
  const warehouse = createStaff('0900000003', 'Thủ Kho Chính', 'WAREHOUSE_DISPATCH');
  const driver = createStaff('0900000004', 'Tài Xế Hùng', 'DRIVER');
  const sales1 = createStaff('0900000011', 'Võ Quang Hiếu', 'SALES');
  const sales2 = createStaff('0900000012', 'Nguyễn Minh Tuấn', 'SALES');
  const sales3 = createStaff('0900000013', 'Trần Thị Lan', 'SALES');
  const salesList = [sales1, sales2, sales3];

  // Ensure DebtHandover tables exist
  gas.ctx.mnDebtHandoverEnsureTables_();

  const nowIso = '2026-12-30T08:00:00.000Z';
  const adminRow = gas.db.all('Users').find(u => u.phone === '0900000001');
  const adminUserId = adminRow.user_id;

  // Warehouse & Vehicle for Shipments
  const whId = 'WH-BENCH-01';
  writeRowsFast(gas, 'Warehouses', [{
    warehouse_id: whId,
    warehouse_code: 'KHO-LH',
    warehouse_name: 'Kho Long Hậu',
    address_text: 'Long Hậu, Cần Giuộc',
    status: 'ACTIVE',
    created_at: nowIso,
    created_by: adminUserId,
    updated_at: nowIso,
    updated_by: adminUserId
  }]);
  const vehId = 'VEH-BENCH-01';
  writeRowsFast(gas, 'Vehicles', [{
    vehicle_id: vehId,
    vehicle_code: 'XE-01',
    license_plate: '51D-12345',
    vehicle_type: 'TRUCK',
    payload_capacity_kg: 2000,
    volume_capacity_m3: 10,
    status: 'ACTIVE',
    notes: '',
    created_at: nowIso,
    created_by: adminUserId,
    updated_at: nowIso,
    updated_by: adminUserId
  }]);

  // 592 Customers + Contacts + SalesAssignments
  const customers = [];
  const contacts = [];
  const assignments = [];
  for (let i = 1; i <= 592; i++) {
    const cid = 'CUST-B-' + String(i).padStart(4, '0');
    const code = 'KH' + String(i).padStart(5, '0');
    const name = i === 1 ? 'Cửa Hàng Thủy Tinh Kim Hồng' : ('Đại Lý Ly Tách #' + i);
    const phone = '09' + String(10000000 + i).slice(-8);
    const owner = salesList[(i - 1) % salesList.length];
    customers.push({
      customer_id: cid,
      customer_code: code,
      customer_name: name,
      customer_type: i % 3 === 0 ? 'WHOLESALE' : 'RETAIL',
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
      created_by: adminUserId,
      updated_at: nowIso,
      updated_by: adminUserId
    });
    contacts.push({
      contact_id: 'CNT-B-' + String(i).padStart(4, '0'),
      customer_id: cid,
      contact_name: name,
      phone,
      email: '',
      contact_role: 'OWNER',
      is_primary: true,
      verified_at: '',
      status: 'ACTIVE',
      created_at: nowIso,
      created_by: adminUserId,
      updated_at: nowIso,
      updated_by: adminUserId
    });
    assignments.push({
      assignment_id: 'SA-B-' + String(i).padStart(4, '0'),
      customer_id: cid,
      sales_user_id: owner.userId,
      assigned_at: nowIso,
      assigned_by: adminUserId,
      ended_at: '',
      ended_by: '',
      reason: 'Seed tuyến',
      is_current: true
    });
  }
  writeRowsFast(gas, 'Customers', customers);
  writeRowsFast(gas, 'CustomerContacts', contacts);
  writeRowsFast(gas, 'SalesAssignments', assignments);

  // 100 SalesOrders + 100 SalesOrderItems + 40 Shipments + 60 ShipmentItems
  const orders = [];
  const orderItems = [];
  const shipments = [];
  const shipmentItems = [];
  for (let i = 1; i <= 100; i++) {
    const oid = 'ORD-B-' + String(i).padStart(4, '0');
    const cid = customers[(i - 1) % 200].customer_id;
    const su = salesList[(i - 1) % salesList.length];
    const amt = 1500000 + (i % 10) * 250000;
    orders.push({
      sales_order_id: oid,
      order_code: 'DH0' + String(67000 + i),
      customer_id: cid,
      sales_user_id: su.userId,
      created_by: adminUserId,
      address_id: '',
      order_source: 'SALES',
      order_date: '2026-12-' + String((i % 25) + 1).padStart(2, '0') + 'T07:00:00Z',
      requested_delivery_at: '',
      confirmed_at: '2026-12-' + String((i % 25) + 1).padStart(2, '0') + 'T08:00:00Z',
      recipient_snapshot_json: '{}',
      pricing_snapshot_json: '{}',
      tax_snapshot_json: '{}',
      delivery_fee_snapshot_json: '',
      subtotal: amt,
      discount_amount: 0,
      tax_amount: 0,
      delivery_fee: 0,
      grand_total: amt,
      paid_amount_cache: 0,
      payment_status: 'UNPAID',
      fulfillment_status: 'CONFIRMED',
      delivery_status: i <= 60 ? 'DELIVERED' : 'PENDING',
      customer_note: '',
      internal_note: '',
      cancelled_at: '',
      cancelled_by: '',
      cancel_reason: '',
      updated_at: nowIso,
      updated_by: adminUserId
    });
    orderItems.push({
      order_item_id: 'OI-B-' + String(i).padStart(4, '0'),
      sales_order_id: oid,
      product_id: '',
      sku_snapshot: 'LG-SKU-' + i,
      product_name_snapshot: 'Ly Thủy Tinh',
      unit_id: '',
      unit_snapshot: 'Thùng',
      quantity_ordered: 5,
      quantity_confirmed: 5,
      quantity_delivered: i <= 60 ? 5 : 0,
      quantity_returned: 0,
      unit_price: Math.round(amt / 5),
      discount_amount: 0,
      tax_rate: 0,
      tax_amount: 0,
      line_total: amt,
      kv_reference_sku: '',
      line_status: 'CONFIRMED'
    });
  }
  for (let s = 1; s <= 40; s++) {
    shipments.push({
      shipment_id: 'SHP-B-' + String(s).padStart(3, '0'),
      shipment_code: 'CG-' + String(s).padStart(4, '0'),
      warehouse_id: whId,
      vehicle_id: vehId,
      driver_user_id: driver.userId,
      planned_departure_at: '2026-12-10T07:00:00Z',
      actual_departure_at: '2026-12-10T07:30:00Z',
      planned_return_at: '',
      actual_return_at: '2026-12-10T11:30:00Z',
      total_weight_kg: 300,
      route_json: '',
      shipment_status: 'COMPLETED',
      gps_share_started_at: '',
      gps_share_ended_at: '',
      created_by: warehouse.userId
    });
  }
  for (let i = 1; i <= 60; i++) {
    shipmentItems.push({
      shipment_item_id: 'SI-B-' + String(i).padStart(4, '0'),
      shipment_id: shipments[(i - 1) % 40].shipment_id,
      sales_order_id: orders[i - 1].sales_order_id,
      order_item_id: orderItems[i - 1].order_item_id,
      quantity_loaded: 5,
      quantity_delivered: 5,
      quantity_failed: 0,
      quantity_returned: 0,
      delivery_status: 'DELIVERED',
      notes: ''
    });
  }
  writeRowsFast(gas, 'SalesOrders', orders);
  writeRowsFast(gas, 'SalesOrderItems', orderItems);
  writeRowsFast(gas, 'Shipments', shipments);
  writeRowsFast(gas, 'ShipmentItems', shipmentItems);

  // Proof Files (20 mock Drive files)
  const files = [];
  for (let f = 1; f <= 20; f++) {
    files.push({
      file_id: 'FILE-B-' + String(f).padStart(3, '0'),
      file_name: 'proofs/bench/p' + f + '.webp',
      mime_type: 'image/webp',
      storage_provider: 'GOOGLE_DRIVE',
      storage_file_id: '1BenchProofDriveId0000' + String(f).padStart(2, '0'),
      file_url: 'https://lh3.googleusercontent.com/d/1BenchProofDriveId0000' + String(f).padStart(2, '0') + '=w1200',
      file_size_bytes: 45000,
      uploaded_by: sales1.userId,
      uploaded_at: nowIso
    });
  }
  writeRowsFast(gas, 'Files', files);

  // DebtHandoverBatches: 3 active KYNO-* (218 slips = 477,118,550) + 22 CANCELLED KV-* (2,235 slips)
  const TARGET_TOTAL = 477118550;
  const activeBatchCounts = [80, 75, 63]; // sum = 218
  const batches = [];
  const slips = [];
  const events = [];

  // Build exact amounts summing to 477,118,550
  const baseAmounts = [];
  let accAmt = 0;
  for (let i = 0; i < 218; i++) {
    const a = 1200000 + Math.floor(rng() * 1950000);
    baseAmounts.push(a);
    accAmt += a;
  }
  baseAmounts[217] += (TARGET_TOTAL - accAmt);

  let activeIdx = 0;
  const activeSlipIds = [];
  const pendingAcceptSlipIds = [];
  const submittedSlipIds = [];
  const disputedSlipIds = [];
  const orderLinkedSlipIds = [];
  const batchIdsKyno = [];
  const batchIdsKv = [];
  const todayStr = gas.ctx.mnDebtHandoverToday_();

  for (let b = 0; b < 3; b++) {
    const bid = 'DHB-KYNO-0' + (b + 1);
    const bCode = 'KYNO-2026-0' + (b + 1);
    batchIdsKyno.push(bid);
    const owner = salesList[b];
    const count = activeBatchCounts[b];
    let batchTotal = 0;
    let acceptedCount = 0;
    let hasDisputed = false;
    for (let j = 0; j < count; j++) {
      const idx = activeIdx++;
      const amt = baseAmounts[idx];
      batchTotal += amt;
      const sid = 'DHS-KYNO-' + String(idx + 1).padStart(4, '0');
      activeSlipIds.push(sid);
      const cust = customers[idx % customers.length];
      const hasOrder = idx < 30;
      const orderId = hasOrder ? orders[idx].sales_order_id : '';
      if (hasOrder) orderLinkedSlipIds.push(sid);

      let st = 'IN_PROGRESS';
      if (idx < 30) { st = 'PENDING_ACCEPT'; pendingAcceptSlipIds.push(sid); }
      else if (idx < 35) { st = 'COLLECTION_SUBMITTED'; submittedSlipIds.push(sid); }
      else if (idx < 38) { st = 'DISPUTED'; disputedSlipIds.push(sid); hasDisputed = true; }
      else if (idx < 75) { st = 'PROMISED'; }
      else if (idx < 130) { st = 'ACCEPTED'; }
      if (st !== 'PENDING_ACCEPT') acceptedCount++;

      // Mix overdue, due today, and future due dates
      const dueDate = idx % 3 === 0
        ? '2026-12-10'
        : (idx % 5 === 0 ? todayStr : '2027-01-15');
      const hasProof = idx % 4 !== 0;
      const pf = hasProof ? files[idx % files.length] : null;
      const pendingAmt = st === 'COLLECTION_SUBMITTED' ? Math.min(amt, 500000) : 0;
      const slipRow = {
        handover_slip_id: sid,
        handover_batch_id: bid,
        slip_code: hasOrder ? orders[idx].order_code : ('KY-' + String(10000 + idx)),
        slip_date: '2026-12-' + String((idx % 20) + 1).padStart(2, '0'),
        delivery_date: '2026-12-' + String((idx % 20) + 1).padStart(2, '0'),
        due_date: dueDate,
        sales_order_id: orderId,
        customer_id: cust.customer_id,
        customer_name: cust.customer_name,
        customer_phone: contacts[idx % contacts.length].phone,
        deliverer_name: driver.fullName,
        assigned_sales_user_id: owner.userId,
        assigned_amount: amt,
        actual_amount: amt,
        discrepancy_amount: 0,
        collected_amount: 0,
        pending_collection_amount: pendingAmt,
        remaining_amount: amt,
        slip_status: st,
        reconcile_status: st === 'DISPUTED' ? 'DISPUTED' : (st === 'PENDING_ACCEPT' ? 'UNRECONCILED' : 'MATCHED'),
        discrepancy_reason: st === 'DISPUTED' ? 'Lệch tiền hàng bể' : '',
        proof_file_id: pf ? pf.file_id : '',
        proof_url: pf ? pf.file_url : '',
        pending_receipt_id: '',
        pending_payment_method: pendingAmt > 0 ? 'CASH' : '',
        pending_transaction_ref: '',
        accepted_at: st !== 'PENDING_ACCEPT' ? nowIso : '',
        accepted_by: st !== 'PENDING_ACCEPT' ? owner.userId : '',
        reconciled_at: '',
        reconciled_by: '',
        promised_payment_date: st === 'PROMISED' ? todayStr : '',
        next_follow_up_at: st === 'PROMISED' ? todayStr : '',
        last_contacted_at: st === 'PROMISED' ? nowIso : '',
        last_contact_note: st === 'PROMISED' ? '[CALL] Khách hẹn trả' : '',
        follow_up_count: st === 'PROMISED' ? 1 : 0,
        notes: 'Sổ ký nợ active batch ' + bCode,
        created_at: nowIso,
        updated_at: nowIso
      };
      slips.push(slipRow);
    }
    batches.push({
      handover_batch_id: bid,
      batch_code: bCode,
      batch_title: 'Đợt ký nợ thực tế ' + bCode,
      handover_date: '2026-12-20',
      due_date: '2027-01-15',
      handed_over_by: accountant.userId,
      assigned_sales_user_id: owner.userId,
      source_type: 'IMPORT_EXCEL',
      total_slips: count,
      accepted_slips: acceptedCount,
      settled_slips: 0,
      total_assigned_amount: batchTotal,
      total_actual_amount: batchTotal,
      total_collected_amount: 0,
      total_remaining_amount: batchTotal,
      batch_status: hasDisputed ? 'DISPUTED' : 'IN_PROGRESS',
      accepted_at: nowIso,
      completed_at: '',
      notes: 'Active KYNO batch',
      created_at: '2026-12-20T08:00:0' + b + 'Z',
      updated_at: nowIso
    });
  }

  // 22 CANCELLED KV-* batches = 2,235 CANCELLED slips
  let kvLeft = 2235;
  let kvIdx = 0;
  for (let b = 0; b < 22; b++) {
    const bid = 'DHB-KV-' + String(b + 1).padStart(2, '0');
    const bCode = 'KV-CANCEL-' + String(b + 1).padStart(2, '0');
    batchIdsKv.push(bid);
    const count = b === 21 ? kvLeft : 102;
    kvLeft -= count;
    const owner = salesList[b % salesList.length];
    let batchTotal = 0;
    for (let j = 0; j < count; j++) {
      const idx = kvIdx++;
      const amt = 800000 + (idx % 12) * 150000;
      batchTotal += amt;
      const cust = customers[idx % customers.length];
      slips.push({
        handover_slip_id: 'DHS-KV-' + String(idx + 1).padStart(4, '0'),
        handover_batch_id: bid,
        slip_code: 'KV-' + String(50000 + idx),
        slip_date: '2026-11-15',
        delivery_date: '2026-11-15',
        due_date: '2026-11-30',
        sales_order_id: idx < 20 ? orders[idx].sales_order_id : '',
        customer_id: cust.customer_id,
        customer_name: cust.customer_name,
        customer_phone: contacts[idx % contacts.length].phone,
        deliverer_name: driver.fullName,
        assigned_sales_user_id: owner.userId,
        assigned_amount: amt,
        actual_amount: amt,
        discrepancy_amount: 0,
        collected_amount: 0,
        pending_collection_amount: 0,
        remaining_amount: amt,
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
        notes: 'Archived cancelled KiotViet batch',
        created_at: '2026-11-15T08:00:00Z',
        updated_at: '2026-11-20T08:00:00Z'
      });
    }
    batches.push({
      handover_batch_id: bid,
      batch_code: bCode,
      batch_title: 'Lưu trữ đợt KV đã hủy ' + (b + 1),
      handover_date: '2026-11-15',
      due_date: '2026-11-30',
      handed_over_by: accountant.userId,
      assigned_sales_user_id: owner.userId,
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
      notes: 'Cancelled archive',
      created_at: '2026-11-15T08:00:00Z',
      updated_at: '2026-11-20T08:00:00Z'
    });
  }

  // 5,000 DebtHandoverEvents
  for (let e = 0; e < 5000; e++) {
    const isActiveEv = e < 1200;
    const targetSlip = isActiveEv
      ? slips[e % 218]
      : slips[218 + (e % 2235)];
    const withProof = e % 10 === 0 && (isActiveEv ? (e % 218) % 4 !== 0 : true);
    const pf = withProof ? files[e % files.length] : null;
    events.push({
      handover_event_id: 'DHE-B-' + String(e + 1).padStart(5, '0'),
      handover_batch_id: targetSlip.handover_batch_id,
      handover_slip_id: targetSlip.handover_slip_id,
      event_type: isActiveEv ? (withProof ? 'FOLLOW_UP' : 'PROMISE_SET') : 'CANCELLED',
      contact_channel: isActiveEv ? 'CALL' : 'SYSTEM',
      amount: '',
      promised_date: '',
      next_follow_up_at: '',
      proof_file_id: pf ? pf.file_id : '',
      proof_url: pf ? pf.file_url : '',
      receipt_id: '',
      old_status: 'ACCEPTED',
      new_status: targetSlip.slip_status,
      note: 'Event log #' + (e + 1),
      event_at: new Date(Date.parse('2026-11-15T00:00:00Z') + e * 60000).toISOString(),
      event_by: accountant.userId
    });
  }

  writeRowsFast(gas, 'DebtHandoverBatches', batches);
  writeRowsFast(gas, 'DebtHandoverSlips', slips);
  writeRowsFast(gas, 'DebtHandoverEvents', events);
  gas.db.clearCache();

  return {
    gas,
    admin,
    accountant,
    warehouse,
    sales1,
    sales2,
    sales3,
    batchIdsKyno,
    batchIdsKv,
    activeSlipIds,
    pendingAcceptSlipIds,
    submittedSlipIds,
    disputedSlipIds,
    orderLinkedSlipIds,
    files,
    orders,
    customers
  };
}

function createInstrumenter(gas) {
  const m = {
    allCalls: 0,
    allReadOnlyCalls: 0,
    allRawMisses: 0,
    allByTable: {},
    updateCalls: 0,
    batchUpdateCalls: 0,
    cacheGets: 0,
    cacheHits: 0,
    cachePuts: 0,
    lockWaits: 0,
    sheetReads: 0,
    sheetWrites: 0,
    formatCalls: 0,
    flushCalls: 0
  };
  let baseStats = { ...gas.stats };

  const origAll = gas.db.all.bind(gas.db);
  gas.db.all = function (table) {
    m.allCalls++;
    m.allByTable[table] = (m.allByTable[table] || 0) + 1;
    return origAll(table);
  };
  if (typeof gas.db.allReadOnly === 'function') {
    const origAllRO = gas.db.allReadOnly.bind(gas.db);
    gas.db.allReadOnly = function (table) {
      m.allReadOnlyCalls++;
      m.allByTable[table] = (m.allByTable[table] || 0) + 1;
      return origAllRO(table);
    };
  }
  const origRaw = gas.db._allRaw_.bind(gas.db);
  gas.db._allRaw_ = function (table) {
    if (!this._cache[table]) m.allRawMisses++;
    return origRaw(table);
  };
  const origUpd = gas.db.updateUnlocked_.bind(gas.db);
  gas.db.updateUnlocked_ = function (...args) {
    m.updateCalls++;
    return origUpd(...args);
  };
  const origBUpd = gas.db.batchUpdateUnlocked_.bind(gas.db);
  gas.db.batchUpdateUnlocked_ = function (...args) {
    m.batchUpdateCalls++;
    return origBUpd(...args);
  };

  const origCacheGet = gas.scriptCache.get.bind(gas.scriptCache);
  gas.scriptCache.get = function (k) {
    m.cacheGets++;
    const v = origCacheGet(k);
    if (v !== null && v !== undefined) m.cacheHits++;
    return v;
  };
  const origCachePut = gas.scriptCache.put.bind(gas.scriptCache);
  gas.scriptCache.put = function (k, v, ttl) {
    m.cachePuts++;
    return origCachePut(k, v, ttl);
  };

  const origGetLock = gas.ctx.LockService.getScriptLock.bind(gas.ctx.LockService);
  gas.ctx.LockService.getScriptLock = function () {
    const lock = origGetLock();
    return {
      waitLock(...a) { m.lockWaits++; return lock.waitLock(...a); },
      tryLock(...a) { m.lockWaits++; return lock.tryLock(...a); },
      releaseLock(...a) { return lock.releaseLock(...a); }
    };
  };

  function reset() {
    m.allCalls = 0;
    m.allReadOnlyCalls = 0;
    m.allRawMisses = 0;
    m.allByTable = {};
    m.updateCalls = 0;
    m.batchUpdateCalls = 0;
    m.cacheGets = 0;
    m.cacheHits = 0;
    m.cachePuts = 0;
    m.lockWaits = 0;
    baseStats = { ...gas.stats };
  }

  function snapshot() {
    return {
      ...m,
      allByTable: { ...m.allByTable },
      sheetReads: gas.stats.sheetReads - baseStats.sheetReads,
      sheetWrites: gas.stats.sheetWrites - baseStats.sheetWrites,
      formatCalls: gas.stats.formatCalls - baseStats.formatCalls,
      flushCalls: gas.stats.flushCalls - baseStats.flushCalls
    };
  }

  return { reset, snapshot };
}

function measure(inst, label, fn, repeats = 1) {
  let lastRes = null;
  let totalMs = 0;
  let lastSnap = null;
  for (let i = 0; i < repeats; i++) {
    inst.reset();
    const t0 = performance.now();
    lastRes = fn(i);
    totalMs += performance.now() - t0;
    lastSnap = inst.snapshot();
  }
  const payloadBytes = Buffer.byteLength(JSON.stringify(lastRes || {}), 'utf8');
  return {
    label,
    ok: !!(lastRes && lastRes.success !== false),
    error: lastRes && lastRes.success === false ? lastRes.message : '',
    allCalls: lastSnap.allCalls + lastSnap.allReadOnlyCalls,
    allMutableCalls: lastSnap.allCalls,
    allReadOnlyCalls: lastSnap.allReadOnlyCalls,
    allByTable: lastSnap.allByTable,
    sheetReads: lastSnap.sheetReads,
    sheetWrites: lastSnap.sheetWrites,
    flushCalls: lastSnap.flushCalls,
    cacheGets: lastSnap.cacheGets,
    cacheHits: lastSnap.cacheHits,
    cachePuts: lastSnap.cachePuts,
    lockWaits: lastSnap.lockWaits,
    payloadKB: Math.round((payloadBytes / 1024) * 10) / 10,
    latencyMs: Math.round((totalMs / repeats) * 100) / 100,
    res: lastRes
  };
}

function measureFrontendRender(wsPayload) {
  const portalCode = fs.readFileSync(path.resolve(__dirname, '../assets/mn-platform/mn-portal.js'), 'utf8');
  // Measure pure client-side JSON parse + filter + HTML assembly speed on the returned payload
  const rawJson = JSON.stringify(wsPayload);
  const tParse0 = performance.now();
  const parsed = JSON.parse(rawJson);
  const parseMs = performance.now() - tParse0;

  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const tFilt0 = performance.now();
  const slips = parsed.slips || [];
  const overdue = slips.filter(s => s.isOverdue);
  const searchHit = slips.filter(s => norm([s.slipCode, s.batchCode, s.orderCode, s.customerName, s.customerPhone, s.notes].join(' ')).includes('kim hong'));
  const filtMs = performance.now() - tFilt0;

  const tCust0 = performance.now();
  const custs = parsed.customerSummaries || [];
  const custHit = custs.filter(c => norm(c.customerName + ' ' + c.customerPhone).includes('450'));
  const custMs = performance.now() - tCust0;

  return {
    portalBytesKB: Math.round((Buffer.byteLength(portalCode, 'utf8') / 1024) * 10) / 10,
    payloadKB: Math.round((Buffer.byteLength(rawJson, 'utf8') / 1024) * 10) / 10,
    slipsReturned: slips.length,
    customersReturned: custs.length,
    eventsReturned: (parsed.events || []).length,
    eligibleOrdersReturned: (parsed.eligibleOrders || []).length,
    overdueMatched: overdue.length,
    searchMatched: searchHit.length,
    custSearchMatched: custHit.length,
    parseMs: Math.round(parseMs * 100) / 100,
    clientFilterMs: Math.round(filtMs * 100) / 100,
    clientCustFilterMs: Math.round(custMs * 100) / 100
  };
}

function run() {
  const env = setupLiveScaleEnv();
  const { gas, accountant, sales1, sales2, sales3, batchIdsKyno, batchIdsKv, pendingAcceptSlipIds, activeSlipIds, submittedSlipIds, disputedSlipIds, orderLinkedSlipIds, files } = env;
  const inst = createInstrumenter(gas);
  const rows = [];

  // 1a. Workspace Cold (default)
  gas.scriptCache._clear();
  gas.db.clearDataCache();
  const r1a = measure(inst, '1a. Workspace Cold (Accountant)', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: {} })
  );
  rows.push(r1a);

  // 1b. Workspace Warm (second call with ScriptCache hot)
  const r1b = measure(inst, '1b. Workspace Warm (Accountant)', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: {} })
  , 3);
  rows.push(r1b);

  // 1c. Workspace Sales1 (scoped)
  gas.scriptCache._clear();
  const r1c = measure(inst, '1c. Workspace Cold (Sales1)', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales1.token, filters: {} })
  );
  rows.push(r1c);

  // 1d. Workspace SlipsOnly (compact mode)
  const r1d = measure(inst, '1d. Workspace Lean/SlipsOnly (Warm)', () =>
    gas.post({
      action: 'mnDebtHandoverGetWorkspace',
      sessionToken: accountant.token,
      filters: { slipsOnly: true, includeEvents: false, includeEligibleOrders: false, includeLookups: false }
    })
  , 3);
  rows.push(r1d);

  // Frontend micro-bench on 1a payload
  const feCold = measureFrontendRender(r1a.res);
  const feLean = measureFrontendRender(r1d.res);

  // 2. Filter / Search / Pagination
  rows.push(measure(inst, '2a. Filter OVERDUE', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { status: 'OVERDUE', includeEvents: false, includeEligibleOrders: false, includeLookups: false } })
  ));
  rows.push(measure(inst, '2b. Filter NO_PROOF', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { status: 'NO_PROOF', includeEvents: false, includeEligibleOrders: false, includeLookups: false } })
  ));
  rows.push(measure(inst, '2c. Filter batchId=KYNO-01', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { batchId: batchIdsKyno[0], includeEvents: false, includeEligibleOrders: false, includeLookups: false } })
  ));
  rows.push(measure(inst, '2d. Search query="Kim Hong"', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { query: 'Kim Hong', includeEvents: false, includeEligibleOrders: false, includeLookups: false } })
  ));
  rows.push(measure(inst, '2e. Page=2 limit=100', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { page: 2, limit: 100, includeEvents: false, includeEligibleOrders: false, includeLookups: false } })
  ));
  rows.push(measure(inst, '2f. Archived CANCELLED KV batch', () =>
    gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { batchId: batchIdsKv[0], includeCancelled: true, includeEvents: false, includeEligibleOrders: false, includeLookups: false } })
  ));

  // 3. Create Batch (1 slip quick vs 30 slips bulk)
  rows.push(measure(inst, '3a. CreateBatch (1 slip auto_accept)', () =>
    gas.post({
      action: 'mnDebtHandoverCreateBatch',
      sessionToken: accountant.token,
      input: {
        idempotency_key: 'TEST-PERF-QUICK-001',
        auto_accept: true,
        source_type: 'MANUAL',
        assigned_sales_user_id: sales1.userId,
        handover_date: '2026-12-30',
        due_date: '2027-01-15',
        manual_slips: [{
          slip_code: 'TEST-PERF-S1',
          customer_name: 'Khách Test Perf',
          customer_code: 'KH00001{DEL}',
          assigned_amount: 500000
        }]
      }
    })
  ));
  const bulkSlips = [];
  for (let i = 0; i < 30; i++) {
    bulkSlips.push({
      slip_code: 'TEST-PERF-BULK-' + i,
      customer_name: 'Khách Bulk ' + i,
      assigned_amount: 250000 + i * 10000
    });
  }
  rows.push(measure(inst, '3b. CreateBatch (30 slips bulk)', () =>
    gas.post({
      action: 'mnDebtHandoverCreateBatch',
      sessionToken: accountant.token,
      input: {
        idempotency_key: 'TEST-PERF-BULK-001',
        auto_accept: true,
        source_type: 'IMPORT_EXCEL',
        assigned_sales_user_id: sales1.userId,
        handover_date: '2026-12-30',
        manual_slips: bulkSlips
      }
    })
  ));

  // 4. Respond (1 slip, bulk 25 slips, dispute 1 slip)
  rows.push(measure(inst, '4a. Respond ACCEPT_SLIP (1)', () =>
    gas.post({
      action: 'mnDebtHandoverRespond',
      sessionToken: sales1.token,
      input: { action: 'ACCEPT_SLIP', handover_slip_id: pendingAcceptSlipIds[0] }
    })
  ));
  rows.push(measure(inst, '4b. Respond ACCEPT_SLIPS (bulk 25)', () =>
    gas.post({
      action: 'mnDebtHandoverRespond',
      sessionToken: sales1.token,
      input: { action: 'ACCEPT_SLIPS', handover_slip_ids: pendingAcceptSlipIds.slice(1, 26) }
    })
  ));
  rows.push(measure(inst, '4c. Respond DISPUTE_SLIP', () =>
    gas.post({
      action: 'mnDebtHandoverRespond',
      sessionToken: sales1.token,
      input: { action: 'DISPUTE_SLIP', handover_slip_id: activeSlipIds[50], reason: 'Lệch thử benchmark' }
    })
  ));

  // 5. LogFollowUp
  rows.push(measure(inst, '5. LogFollowUp', () =>
    gas.post({
      action: 'mnDebtHandoverLogFollowUp',
      sessionToken: sales2.token,
      input: {
        handover_slip_id: activeSlipIds[110],
        contact_channel: 'PROMISE',
        promised_payment_date: '2027-01-05',
        note: 'Khách hẹn chuyển khoản'
      }
    })
  ));

  // 6. SubmitCollection & ConfirmCollection (on order-linked slip!)
  const targetOrdSlip = gas.db.all('DebtHandoverSlips').find(s => s.sales_order_id && s.slip_status === 'ACCEPTED') || gas.db.byId('DebtHandoverSlips', activeSlipIds[40]);
  const ownerTok = targetOrdSlip.assigned_sales_user_id === sales1.userId ? sales1.token : accountant.token;
  rows.push(measure(inst, '6a. SubmitCollection', () =>
    gas.post({
      action: 'mnDebtHandoverSubmitCollection',
      sessionToken: ownerTok,
      input: {
        idempotency_key: 'TEST-PERF-COLL-001',
        handover_slip_id: targetOrdSlip.handover_slip_id,
        amount: 300000,
        payment_method: 'BANK_TRANSFER',
        transaction_reference: 'FT-PERF-001'
      }
    })
  ));
  rows.push(measure(inst, '6b. ConfirmCollection (CONFIRM)', () =>
    gas.post({
      action: 'mnDebtHandoverConfirmCollection',
      sessionToken: accountant.token,
      input: { handover_slip_id: targetOrdSlip.handover_slip_id, decision: 'CONFIRM', reason: 'Khớp sao kê' }
    })
  ));

  // 7. Attach proofs (3 photos) & OCR Scan (fallback + mock Gemini)
  rows.push(measure(inst, '7a. Attach proofs (3 photos)', () =>
    gas.post({
      action: 'mnDebtHandoverLogFollowUp',
      sessionToken: accountant.token,
      input: {
        handover_slip_id: activeSlipIds[115],
        attach_proof_only: true,
        proof_file_id: files[0].file_id,
        proof_url: files[0].file_url,
        extra_proofs: [
          { proof_file_id: files[1].file_id, proof_url: files[1].file_url, note: 'Ảnh 2' },
          { proof_file_id: files[2].file_id, proof_url: files[2].file_url, note: 'Ảnh 3' }
        ]
      }
    })
  ));
  rows.push(measure(inst, '7b. ScanImage (fallback no key)', () =>
    gas.post({
      action: 'mnDebtHandoverScanImage',
      sessionToken: accountant.token,
      input: { base64_data: Buffer.from('fake-jpeg').toString('base64'), mime_type: 'image/jpeg' }
    })
  ));
  gas.propsStore.set('MN_GEMINI_API_KEY', 'bench-gemini-key');
  gas.ctx.UrlFetchApp = {
    fetch() {
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ mode: 'HANDOVER_TABLE', sales_name_hint: 'Hiếu', handover_date: '2026-12-30', rows: [{ slip_date: '29/12/2026', customer_name: 'Khách A', slip_code: '67292', assigned_amount: 1000000 }] }) }] } }]
        })
      };
    }
  };
  rows.push(measure(inst, '7c. ScanImage (mock Gemini Vision)', () =>
    gas.post({
      action: 'mnDebtHandoverScanImage',
      sessionToken: accountant.token,
      input: { base64_data: Buffer.from('fake-jpeg').toString('base64'), mime_type: 'image/jpeg' }
    })
  ));

  // 8. ReconcileSlip & ManageBatch (UPDATE_DUE_DATE 63 slips, REASSIGN_SALES)
  rows.push(measure(inst, '8a. ReconcileSlip (ADJUST)', () =>
    gas.post({
      action: 'mnDebtHandoverReconcileSlip',
      sessionToken: accountant.token,
      input: {
        handover_slip_id: disputedSlipIds[0],
        mode: 'ADJUST',
        actual_amount: gas.db.byId('DebtHandoverSlips', disputedSlipIds[0]).assigned_amount - 50000,
        reason: 'Trừ bể 50k'
      }
    })
  ));
  rows.push(measure(inst, '8b. ManageBatch UPDATE_DUE_DATE (63)', () =>
    gas.post({
      action: 'mnDebtHandoverManageBatch',
      sessionToken: accountant.token,
      input: {
        action: 'UPDATE_DUE_DATE',
        handover_batch_id: batchIdsKyno[2],
        due_date: '2027-02-01',
        reason: 'Gia hạn đợt 3'
      }
    })
  ));
  rows.push(measure(inst, '8c. ManageBatch REASSIGN_SALES (1)', () =>
    gas.post({
      action: 'mnDebtHandoverManageBatch',
      sessionToken: accountant.token,
      input: {
        action: 'REASSIGN_SALES',
        handover_batch_id: batchIdsKyno[1],
        handover_slip_id: activeSlipIds[110],
        new_sales_user_id: sales3.userId,
        require_reaccept: false,
        reason: 'Chuyển tuyến benchmark'
      }
    })
  ));

  // Cleanup sensitive dummy key from output
  const cleanRows = rows.map(({ res, ...rest }) => rest);

  if (JSON_OUT) {
    console.log(JSON.stringify({ rows: cleanRows, feCold, feLean, workspace1aBreakdown: r1a.allByTable, summary1a: r1a.res.summary }, null, 2));
    return;
  }

  console.log('\n=== DEBT HANDOVER BENCHMARK (2,453 slips: 218 active KYNO + 2,235 CANCELLED KV | 592 KH | 25 batches | 5,000 events) ===');
  console.log('Flow'.padEnd(38) + 'OK'.padEnd(5) + 'MN_DB.all'.padEnd(11) + 'ShRead'.padEnd(8) + 'ShWrite'.padEnd(9) + 'CacheH/G'.padEnd(10) + 'Lock'.padEnd(6) + 'KB'.padEnd(9) + 'ms');
  console.log('-'.repeat(106));
  for (const r of cleanRows) {
    console.log(
      r.label.padEnd(38) +
      (r.ok ? 'OK' : 'ERR').padEnd(5) +
      String(r.allCalls).padEnd(11) +
      String(r.sheetReads).padEnd(8) +
      String(r.sheetWrites).padEnd(9) +
      (r.cacheHits + '/' + r.cacheGets).padEnd(10) +
      String(r.lockWaits).padEnd(6) +
      String(r.payloadKB).padEnd(9) +
      String(r.latencyMs)
    );
    if (!r.ok) console.log('   ERROR:', r.error);
  }
  console.log('\n--- 1a. Workspace Cold MN_DB.all() breakdown by table ---');
  for (const [tbl, cnt] of Object.entries(r1a.allByTable).sort((a, b) => b[1] - a[1])) {
    console.log('  ' + tbl.padEnd(26) + cnt);
  }
  console.log('\n--- 1a. Summary Check ---');
  console.log('  totalSlips:', r1a.res.summary.totalSlips, '| totalActual:', r1a.res.summary.totalActualAmount, '| collected:', r1a.res.summary.totalCollectedAmount, '| overdue:', r1a.res.summary.overdueSlips, '| noProof:', r1a.res.summary.missingProofSlips);
  console.log('\n--- Frontend Parse/Filter Benchmark ---');
  console.log('  Cold Payload:', JSON.stringify(feCold));
  console.log('  Lean Payload:', JSON.stringify(feLean));
}

run();
