/**
 * MN_PPTANSAIGON – Debt Handover & Sales Receivable Collection Tracking Service.
 *
 * Workflow:
 * 1. Admin / Accountant creates a DebtHandoverBatch from open internal SalesOrders
 *    and/or imported/manual debt slips, assigning them to a Sales owner.
 * 2. Assigned Sales receives notification, reviews & accepts slips (batch or individual),
 *    or flags discrepancies (DISPUTED) with proof photo.
 * 3. Sales tracks & manages assigned slips: aging/overdue view, call/Zalo/visit logs,
 *    customer promised payment dates, next follow-up reminders.
 * 4. Sales submits full or partial collections (with payment method, reference & Drive proof).
 *    For linked internal customers, a PENDING Receipt is created automatically.
 * 5. Accountant / Admin verifies & confirms/rejects collections (atomically confirming the
 *    Receipt, allocating to SalesOrder, posting CustomerLedger CREDIT & updating order
 *    payment_status), reconciles discrepancies, reassigns or returns slips.
 * 6. Direct allocations/reversals in 25_FinanceLoyaltyService also sync back to active slips.
 *
 * CustomerLedger and SupplierLedger remain strictly separate.
 */

const MN_DEBT_HANDOVER_TABLES = Object.freeze([
  'DebtHandoverBatches',
  'DebtHandoverSlips',
  'DebtHandoverEvents'
]);

const MN_DEBT_HANDOVER_OPEN_SLIP_STATUSES = Object.freeze([
  'PENDING_ACCEPT',
  'ACCEPTED',
  'IN_PROGRESS',
  'PROMISED',
  'PARTIAL_COLLECTED',
  'COLLECTION_SUBMITTED',
  'DISPUTED'
]);

function mnDebtHandoverIsManager_(principal) {
  return mnAuthzHasRole_(principal, 'ADMIN') || mnAuthzHasRole_(principal, 'ACCOUNTANT');
}

function mnDebtHandoverIsWarehouse_(principal) {
  return mnAuthzHasRole_(principal, 'WAREHOUSE_DISPATCH');
}

function mnDebtHandoverCanDispatch_(principal) {
  return mnDebtHandoverIsManager_(principal) || mnDebtHandoverIsWarehouse_(principal);
}

function mnDebtHandoverBuildOrderShipmentMeta_(usersById) {
  const shipmentsById = {};
  MN_DB.all('Shipments').forEach(sh => { shipmentsById[String(sh.shipment_id)] = sh; });
  const metaByOrder = {};
  MN_DB.all('ShipmentItems').forEach(si => {
    const oid = String(si.sales_order_id || '');
    if (!oid) return;
    const sh = shipmentsById[String(si.shipment_id)];
    if (!sh || String(sh.shipment_status) === 'CANCELLED') return;
    const drv = sh.driver_user_id ? (usersById[String(sh.driver_user_id)] || {}) : {};
    const delivDate = String(sh.actual_return_at || sh.actual_departure_at || sh.planned_departure_at || '').slice(0, 10);
    const prev = metaByOrder[oid];
    // Prefer delivered/latest shipment metadata
    const isBetter = !prev ||
      (String(si.delivery_status) === 'DELIVERED' && prev.itemDeliveryStatus !== 'DELIVERED') ||
      Date.parse(sh.actual_return_at || sh.actual_departure_at || 0) >= Date.parse(prev.sortTs || 0);
    if (isBetter) {
      metaByOrder[oid] = {
        shipmentId: sh.shipment_id,
        shipmentCode: sh.shipment_code || '',
        shipmentStatus: sh.shipment_status || '',
        itemDeliveryStatus: si.delivery_status || '',
        driverName: drv.full_name || drv.username || '',
        driverPhone: drv.phone || '',
        deliveryDate: /^\d{4}-\d{2}-\d{2}$/.test(delivDate) ? delivDate : '',
        sortTs: sh.actual_return_at || sh.actual_departure_at || sh.planned_departure_at || ''
      };
    }
  });
  return metaByOrder;
}

function mnDebtHandoverToday_() {
  return Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyyy-MM-dd');
}

function mnDebtHandoverNormalizeDate_(raw, label, required) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) {
    if (required) mnAssert_(false, 'Thiếu ' + label + '.');
    return '';
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const iso = s.slice(0, 10);
    mnAssert_(!isNaN(Date.parse(iso + 'T00:00:00Z')), label + ' không hợp lệ.');
    return iso;
  }
  const dmy = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    const iso = yyyy + '-' + mm + '-' + dd;
    const dt = new Date(iso + 'T00:00:00Z');
    mnAssert_(
      !isNaN(dt.getTime()) &&
      dt.getUTCFullYear() === Number(yyyy) &&
      (dt.getUTCMonth() + 1) === Number(mm) &&
      dt.getUTCDate() === Number(dd),
      label + ' không phải ngày hợp lệ.'
    );
    return iso;
  }
  const parsed = Date.parse(s);
  mnAssert_(!isNaN(parsed), label + ' phải theo định dạng YYYY-MM-DD hoặc DD/MM/YYYY.');
  return Utilities.formatDate(new Date(parsed), MN.DEFAULT_TIMEZONE, 'yyyy-MM-dd');
}

function mnDebtHandoverAddDays_(isoDate, days) {
  const base = Date.parse(String(isoDate || mnDebtHandoverToday_()) + 'T00:00:00Z');
  if (isNaN(base)) return '';
  return new Date(base + (Number(days) || 0) * 86400000).toISOString().slice(0, 10);
}

function mnDebtHandoverDaysBetween_(fromIso, toIso) {
  if (!fromIso || !toIso) return 0;
  const a = Date.parse(String(fromIso).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(toIso).slice(0, 10) + 'T00:00:00Z');
  if (isNaN(a) || isNaN(b)) return 0;
  return Math.floor((b - a) / 86400000);
}

function mnDebtHandoverPhoneKey_(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('84') && digits.length >= 10) return '0' + digits.slice(2);
  return digits;
}

function mnDebtHandoverTablesExist_() {
  const ss = mnDb_();
  return MN_DEBT_HANDOVER_TABLES.every(name => !!ss.getSheetByName(name));
}

function mnDebtHandoverEnsureTablesUnlocked_() {
  const ss = mnDb_();
  let createdAny = false;
  MN_DEBT_HANDOVER_TABLES.forEach(tableName => {
    let sh = ss.getSheetByName(tableName);
    const d = MN_SCHEMA.table(tableName);
    const headers = d.columns.map(c => c.name);
    if (!sh) {
      sh = ss.insertSheet(tableName);
      mnEnsureBusinessSheetGrid_(sh, headers.length);
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      if (!sh.getFilter()) {
        sh.getRange(1, 1, Math.max(2, sh.getMaxRows()), headers.length).createFilter();
      }
      mnApplyBusinessTableFormatting_(sh, d);
      mnProtectTechnicalTable_(sh, tableName);
      delete MN_DB._sheetCache[tableName];
      delete MN_DB._headerCache[tableName];
      MN_DB.clearDataCache(tableName);
      createdAny = true;
    } else if (sh.getLastRow() === 0 && sh.getLastColumn() === 0) {
      mnEnsureBusinessSheetGrid_(sh, headers.length);
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      mnApplyBusinessTableFormatting_(sh, d);
      mnProtectTechnicalTable_(sh, tableName);
      delete MN_DB._headerCache[tableName];
      MN_DB.clearDataCache(tableName);
      createdAny = true;
    }
  });
  if (createdAny) {
    MN_DB._dirtyInLock = true;
    SpreadsheetApp.flush();
  }
}

function mnDebtHandoverEnsureTables_() {
  if (mnDebtHandoverTablesExist_()) return;
  MN_DB.withLock(() => mnDebtHandoverEnsureTablesUnlocked_());
}

function mnDebtHandoverResolveProof_(proofFileId, proofUrl) {
  let fileId = String(proofFileId || '').trim();
  let url = String(proofUrl || '').trim();
  if (fileId) {
    const fileRow = MN_DB.byId('Files', fileId);
    mnAssert_(fileRow, 'Không tìm thấy tệp chứng từ đã tải lên.');
    if (!url) url = String(fileRow.file_url || '');
  }
  if (url) {
    if (typeof mnMediaNormalizeUrl_ === 'function') url = mnMediaNormalizeUrl_(url);
    mnAssert_(/^https?:\/\//i.test(url), 'Link chứng từ phải là URL HTTP(S) hợp lệ.');
  }
  return { fileId, url };
}

function mnDebtHandoverGetActiveRoleUsers_(roleCodes) {
  const wanted = new Set((roleCodes || []).map(r => String(r).toUpperCase()));
  const roleIdToCode = {};
  MN_DB.all('Roles').forEach(r => {
    if (String(r.status) === 'ACTIVE' && wanted.has(String(r.role_code).toUpperCase())) {
      roleIdToCode[String(r.role_id)] = String(r.role_code).toUpperCase();
    }
  });
  const rolesByUser = {};
  MN_DB.all('UserRoles').forEach(ur => {
    if (String(ur.status) !== 'ACTIVE' || ur.revoked_at) return;
    const code = roleIdToCode[String(ur.role_id)];
    if (!code) return;
    const uid = String(ur.user_id);
    if (!rolesByUser[uid]) rolesByUser[uid] = [];
    if (!rolesByUser[uid].includes(code)) rolesByUser[uid].push(code);
  });
  return MN_DB.all('Users')
    .filter(u => String(u.status) === 'ACTIVE' && rolesByUser[String(u.user_id)])
    .map(u => ({
      userId: String(u.user_id),
      fullName: String(u.full_name || u.username || ''),
      phone: String(u.phone || ''),
      email: String(u.email || ''),
      roleCodes: rolesByUser[String(u.user_id)]
    }));
}

function mnDebtHandoverNotifyUnlocked_(recipientUserIds, type, title, message, entityType, entityId, actorId) {
  const uniqueIds = Array.from(new Set(
    (recipientUserIds || [])
      .map(id => String(id || '').trim())
      .filter(id => id && id !== String(actorId || ''))
  ));
  if (!uniqueIds.length) return 0;
  const now = mnNow_();
  const rows = [];
  uniqueIds.forEach(uid => {
    const u = MN_DB.byId('Users', uid);
    if (!u || String(u.status) !== 'ACTIVE') return;
    rows.push({
      notification_id: mnId_(),
      user_id: uid,
      notification_type: String(type || 'DEBT_HANDOVER'),
      title: String(title || 'Cập nhật phiếu công nợ').slice(0, 160),
      message: String(message || '').slice(0, 500),
      entity_type: String(entityType || 'DebtHandoverBatches'),
      entity_id: String(entityId || ''),
      created_at: now,
      read_at: '',
      notification_status: 'UNREAD'
    });
  });
  if (rows.length) MN_DB.batchInsertUnlocked_('Notifications', rows, actorId || null);
  return rows.length;
}

function mnDebtHandoverAppendEventsUnlocked_(events, actorId) {
  if (!events || !events.length) return [];
  const now = mnNow_();
  const prepared = events.map(ev => ({
    handover_event_id: ev.handover_event_id || mnId_(),
    handover_batch_id: String(ev.handover_batch_id),
    handover_slip_id: String(ev.handover_slip_id || ''),
    event_type: String(ev.event_type),
    contact_channel: String(ev.contact_channel || ''),
    amount: ev.amount === '' || ev.amount === null || ev.amount === undefined ? '' : Number(ev.amount),
    promised_date: String(ev.promised_date || ''),
    next_follow_up_at: String(ev.next_follow_up_at || ''),
    proof_file_id: String(ev.proof_file_id || ''),
    proof_url: String(ev.proof_url || ''),
    receipt_id: String(ev.receipt_id || ''),
    old_status: String(ev.old_status || ''),
    new_status: String(ev.new_status || ''),
    note: String(ev.note || ''),
    event_at: ev.event_at || now,
    event_by: String(ev.event_by || actorId || '')
  }));
  return MN_DB.batchInsertUnlocked_('DebtHandoverEvents', prepared, actorId || null);
}

function mnDebtHandoverRecalcBatchUnlocked_(batchId, actorId, reason) {
  const batch = MN_DB.byId('DebtHandoverBatches', batchId);
  if (!batch) return null;
  const slips = MN_DB.all('DebtHandoverSlips').filter(s => String(s.handover_batch_id) === String(batchId));
  const nonCancelled = slips.filter(s => String(s.slip_status) !== 'CANCELLED');
  const activePortfolio = nonCancelled.filter(s => String(s.slip_status) !== 'RETURNED');

  const totalSlips = nonCancelled.length;
  const acceptedSlips = nonCancelled.filter(s => String(s.slip_status) !== 'PENDING_ACCEPT').length;
  const settledSlips = nonCancelled.filter(s => String(s.slip_status) === 'SETTLED').length;
  const totalAssigned = nonCancelled.reduce((sum, s) => sum + Number(s.assigned_amount || 0), 0);
  const totalActual = activePortfolio.reduce((sum, s) => sum + Number(s.actual_amount || 0), 0);
  const totalCollected = nonCancelled.reduce((sum, s) => sum + Number(s.collected_amount || 0), 0);
  const totalRemaining = activePortfolio.reduce((sum, s) => sum + Number(s.remaining_amount || 0), 0);

  let nextStatus = 'IN_PROGRESS';
  if (!nonCancelled.length) {
    nextStatus = 'CANCELLED';
  } else if (nonCancelled.every(s => ['SETTLED', 'RETURNED'].includes(String(s.slip_status)))) {
    nextStatus = 'COMPLETED';
  } else if (nonCancelled.some(s => String(s.slip_status) === 'DISPUTED')) {
    nextStatus = 'DISPUTED';
  } else if (nonCancelled.every(s => String(s.slip_status) === 'PENDING_ACCEPT')) {
    nextStatus = 'PENDING_ACCEPT';
  } else if (totalCollected > 0) {
    nextStatus = 'PARTIAL_COLLECTED';
  } else {
    nextStatus = 'IN_PROGRESS';
  }

  const now = mnNow_();
  const patch = {
    total_slips: totalSlips,
    accepted_slips: acceptedSlips,
    settled_slips: settledSlips,
    total_assigned_amount: totalAssigned,
    total_actual_amount: totalActual,
    total_collected_amount: totalCollected,
    total_remaining_amount: totalRemaining,
    batch_status: nextStatus,
    accepted_at: acceptedSlips > 0 ? (batch.accepted_at || now) : '',
    completed_at: nextStatus === 'COMPLETED' ? (batch.completed_at || now) : ''
  };

  return MN_DB.updateUnlocked_(
    'DebtHandoverBatches',
    batchId,
    patch,
    actorId || null,
    reason || 'Recalculate debt handover batch summary'
  ).data;
}

function mnDebtHandoverAssertSlipAccess_(principal, slip) {
  mnAssert_(slip, 'Không tìm thấy phiếu bàn giao công nợ.');
  if (mnDebtHandoverIsManager_(principal)) return true;
  if (mnAuthzHasRole_(principal, 'SALES') && String(slip.assigned_sales_user_id) === String(principal.userId)) {
    return true;
  }
  mnAssert_(false, 'Bạn không được phép thao tác trên phiếu công nợ của nhân sự khác.', 'FORBIDDEN');
}

function mnDebtHandoverAssertBatchAccess_(principal, batch) {
  mnAssert_(batch, 'Không tìm thấy đợt bàn giao công nợ.');
  if (mnDebtHandoverIsManager_(principal)) return true;
  if (mnAuthzHasRole_(principal, 'SALES') && String(batch.assigned_sales_user_id) === String(principal.userId)) {
    return true;
  }
  mnAssert_(false, 'Bạn không được phép truy cập đợt bàn giao công nợ này.', 'FORBIDDEN');
}

/**
 * Called inside an active MN_DB.withLock() from 25_FinanceLoyaltyService whenever
 * a receipt allocation is created or reversed on a SalesOrder. Keeps active
 * DebtHandoverSlips synchronized with the canonical SalesOrder paid balance.
 */
function mnDebtHandoverSyncOrderUnlocked_(orderId, actorId, note, allocatedReceiptId) {
  if (!orderId || !mnDebtHandoverTablesExist_()) return { synced: 0 };
  const order = MN_DB.byId('SalesOrders', orderId);
  if (!order) return { synced: 0 };
  const slips = MN_DB.all('DebtHandoverSlips').filter(s =>
    String(s.sales_order_id || '') === String(orderId) &&
    !['CANCELLED', 'RETURNED'].includes(String(s.slip_status))
  );
  if (!slips.length) return { synced: 0 };

  const orderRemaining = Math.max(0, Number(order.grand_total || 0) - Number(order.paid_amount_cache || 0));
  const touchedBatchIds = new Set();
  const events = [];

  slips.forEach(slip => {
    const actualAmt = Number(slip.actual_amount || 0);
    const adjustedOrderRemaining = Math.max(0, orderRemaining + Number(slip.discrepancy_amount || 0));
    const nextRemaining = Math.min(actualAmt, adjustedOrderRemaining);
    const nextCollected = Math.max(0, actualAmt - nextRemaining);
    const clearPending =
      allocatedReceiptId && String(slip.pending_receipt_id || '') === String(allocatedReceiptId);
    const nextPendingAmt = clearPending
      ? 0
      : Math.min(Number(slip.pending_collection_amount || 0), nextRemaining);

    let nextStatus = String(slip.slip_status);
    if (nextRemaining === 0) {
      nextStatus = 'SETTLED';
    } else if (nextPendingAmt > 0) {
      nextStatus = 'COLLECTION_SUBMITTED';
    } else if (nextCollected > 0) {
      if (['PENDING_ACCEPT', 'DISPUTED'].includes(nextStatus)) {
        // Keep PENDING_ACCEPT or DISPUTED untouched if payment was partial before acceptance/dispute resolution
      } else {
        nextStatus = 'PARTIAL_COLLECTED';
      }
    } else if (['SETTLED', 'PARTIAL_COLLECTED'].includes(nextStatus)) {
      nextStatus = slip.accepted_at ? 'IN_PROGRESS' : 'PENDING_ACCEPT';
    }

    const changed =
      nextCollected !== Number(slip.collected_amount || 0) ||
      nextRemaining !== Number(slip.remaining_amount || 0) ||
      nextPendingAmt !== Number(slip.pending_collection_amount || 0) ||
      nextStatus !== String(slip.slip_status) ||
      clearPending;

    if (!changed) return;

    const patch = {
      collected_amount: nextCollected,
      remaining_amount: nextRemaining,
      pending_collection_amount: nextPendingAmt,
      slip_status: nextStatus
    };
    if (clearPending || nextPendingAmt === 0) {
      patch.pending_receipt_id = '';
      patch.pending_payment_method = '';
      patch.pending_transaction_ref = '';
    }

    MN_DB.updateUnlocked_(
      'DebtHandoverSlips',
      slip.handover_slip_id,
      patch,
      actorId || null,
      note || 'Đồng bộ công nợ từ phân bổ phiếu thu đơn ' + order.order_code
    );
    touchedBatchIds.add(String(slip.handover_batch_id));
    events.push({
      handover_batch_id: slip.handover_batch_id,
      handover_slip_id: slip.handover_slip_id,
      event_type: 'ORDER_SYNCED',
      contact_channel: 'SYSTEM',
      amount: nextCollected,
      receipt_id: allocatedReceiptId ? String(allocatedReceiptId) : '',
      old_status: slip.slip_status,
      new_status: nextStatus,
      note: String(note || ('Đồng bộ thanh toán từ đơn ' + order.order_code + ': đã thu ' + nextCollected + ', còn ' + nextRemaining))
    });
  });

  if (events.length) mnDebtHandoverAppendEventsUnlocked_(events, actorId || null);
  touchedBatchIds.forEach(bid => mnDebtHandoverRecalcBatchUnlocked_(bid, actorId || null, 'Sync batch after order payment'));
  return { synced: events.length };
}

/**
 * Called inside mnOrderCancel_ lock when a SalesOrder is cancelled.
 * Cancels any uncollected open DebtHandoverSlips linked to that order, recalculates
 * parent batches, and notifies assigned Sales so they do not chase cancelled debt.
 */
function mnDebtHandoverCancelByOrderUnlocked_(orderId, actorId, reason) {
  if (!orderId || !mnDebtHandoverTablesExist_()) return { cancelled: 0 };
  const order = MN_DB.byId('SalesOrders', orderId);
  const openSlips = MN_DB.all('DebtHandoverSlips').filter(s =>
    String(s.sales_order_id || '') === String(orderId) &&
    !['CANCELLED', 'RETURNED'].includes(String(s.slip_status))
  );
  if (!openSlips.length) return { cancelled: 0 };
  const orderCode = order ? order.order_code : String(orderId);
  const cancelNote = 'Tự động hủy phiếu công nợ do đơn ' + orderCode + ' bị hủy' + (reason ? ': ' + reason : '');
  const touchedBatchIds = new Set();
  const events = [];
  const salesToNotify = [];

  openSlips.forEach(slip => {
    MN_DB.updateUnlocked_('DebtHandoverSlips', slip.handover_slip_id, {
      slip_status: 'CANCELLED',
      notes: [slip.notes, cancelNote].filter(Boolean).join(' · ')
    }, actorId || null, cancelNote);
    touchedBatchIds.add(String(slip.handover_batch_id));
    salesToNotify.push(slip.assigned_sales_user_id);
    events.push({
      handover_batch_id: slip.handover_batch_id,
      handover_slip_id: slip.handover_slip_id,
      event_type: 'CANCELLED',
      contact_channel: 'SYSTEM',
      amount: Number(slip.remaining_amount || 0),
      old_status: slip.slip_status,
      new_status: 'CANCELLED',
      note: cancelNote
    });
  });

  mnDebtHandoverAppendEventsUnlocked_(events, actorId || null);
  touchedBatchIds.forEach(bid => mnDebtHandoverRecalcBatchUnlocked_(bid, actorId || null, 'Sync batch after order cancellation'));
  mnDebtHandoverNotifyUnlocked_(
    salesToNotify,
    'DEBT_HANDOVER_CANCELLED',
    'Phiếu nợ đơn ' + orderCode + ' đã tự hủy',
    cancelNote,
    'SalesOrders',
    String(orderId),
    actorId || null
  );
  return { cancelled: openSlips.length };
}

/**
 * Workspace query for Sales (strictly scoped to own assigned batches/slips + own unpaid orders),
 * Warehouse (dispatch-only view + all unpaid orders), and Admin/Accountant (full workspace + scoreboard).
 */
function mnDebtHandoverGetWorkspace_(filters, principal) {
  mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.READ');
  mnDebtHandoverEnsureTables_();
  filters = filters || {};

  const isManager = mnDebtHandoverIsManager_(principal);
  const isWarehouse = mnDebtHandoverIsWarehouse_(principal);
  const canDispatch = mnDebtHandoverCanDispatch_(principal);
  const isSales = mnAuthzHasRole_(principal, 'SALES');
  mnAssert_(canDispatch || isSales, 'Chỉ Admin, Kế toán, Thủ kho hoặc Sales được truy cập công nợ bàn giao.', 'FORBIDDEN');

  const today = mnDebtHandoverToday_();
  const usersById = {};
  MN_DB.all('Users').forEach(u => { usersById[String(u.user_id)] = u; });

  const ordersById = {};
  MN_DB.all('SalesOrders').forEach(o => { ordersById[String(o.sales_order_id)] = o; });
  const shipmentMetaByOrder = mnDebtHandoverBuildOrderShipmentMeta_(usersById);

  const customersById = {};
  MN_DB.all('Customers').forEach(c => { customersById[String(c.customer_id)] = c; });

  const phoneByCustomer = {};
  MN_DB.all('CustomerContacts').forEach(cc => {
    if (String(cc.status) !== 'ACTIVE' || !cc.phone) return;
    const cid = String(cc.customer_id);
    if (!phoneByCustomer[cid] || cc.is_primary === true) phoneByCustomer[cid] = String(cc.phone);
  });

  const allBatches = MN_DB.all('DebtHandoverBatches');
  const batchById = {};
  allBatches.forEach(b => { batchById[String(b.handover_batch_id)] = b; });

  const allSlips = MN_DB.all('DebtHandoverSlips');
  const activeSlipByOrderId = {};
  allSlips.forEach(s => {
    if (s.sales_order_id && MN_DEBT_HANDOVER_OPEN_SLIP_STATUSES.includes(String(s.slip_status))) {
      activeSlipByOrderId[String(s.sales_order_id)] = {
        handoverSlipId: s.handover_slip_id,
        slipCode: s.slip_code,
        batchCode: (batchById[String(s.handover_batch_id)] || {}).batch_code || '',
        assignedSalesUserId: s.assigned_sales_user_id
      };
    }
  });

  const scopedSlips = allSlips.filter(s =>
    canDispatch || String(s.assigned_sales_user_id) === String(principal.userId)
  );
  const scopedSlipBatchIds = new Set(scopedSlips.map(s => String(s.handover_batch_id)));
  const scopedBatches = allBatches.filter(b =>
    canDispatch ||
    String(b.assigned_sales_user_id) === String(principal.userId) ||
    scopedSlipBatchIds.has(String(b.handover_batch_id))
  );
  const allowedBatchIds = new Set(scopedBatches.map(b => String(b.handover_batch_id)));

  const allEventsRaw = MN_DB.all('DebtHandoverEvents');
  const proofGalleryBySlip = {};
  const batchProofEventsByBatch = {};
  allEventsRaw.forEach(ev => {
    if (!ev.proof_url) return;
    if (String(ev.event_type) === 'BATCH_CREATED' && !ev.handover_slip_id) {
      const bid = String(ev.handover_batch_id || '');
      if (!batchProofEventsByBatch[bid]) batchProofEventsByBatch[bid] = [];
      batchProofEventsByBatch[bid].push(ev);
    }
  });
  const pushProofItem = (bucket, seen, evOrObj) => {
    const u = String(evOrObj.url || evOrObj.proof_url || '').trim();
    if (!u || seen.has(u)) return;
    seen.add(u);
    const actor = evOrObj.event_by ? (usersById[String(evOrObj.event_by)] || {}) : {};
    bucket.push({
      url: u,
      fileId: String(evOrObj.fileId || evOrObj.proof_file_id || ''),
      eventType: String(evOrObj.eventType || evOrObj.event_type || 'SLIP_PROOF'),
      eventAt: String(evOrObj.eventAt || evOrObj.event_at || ''),
      eventByName: String(evOrObj.eventByName || actor.full_name || actor.username || 'SYSTEM'),
      note: String(evOrObj.note || '')
    });
  };
  const evsBySlipId = {};
  allEventsRaw.forEach(ev => {
    if (!ev.handover_slip_id || !ev.proof_url) return;
    const sid = String(ev.handover_slip_id);
    if (!evsBySlipId[sid]) evsBySlipId[sid] = [];
    evsBySlipId[sid].push(ev);
  });
  scopedSlips.forEach(s => {
    const sid = String(s.handover_slip_id);
    const bucket = [];
    const seen = new Set();
    const slipEvs = (evsBySlipId[sid] || []).concat(batchProofEventsByBatch[String(s.handover_batch_id)] || []);
    slipEvs.sort((a, b) => Date.parse(b.event_at || 0) - Date.parse(a.event_at || 0));
    slipEvs.forEach(ev => pushProofItem(bucket, seen, ev));
    if (s.proof_url) {
      pushProofItem(bucket, seen, {
        url: s.proof_url,
        fileId: s.proof_file_id || '',
        eventType: 'SLIP_PROOF',
        eventAt: s.updated_at || s.created_at || '',
        eventByName: (usersById[String(s.accepted_by || s.assigned_sales_user_id || '')] || {}).full_name || 'Hệ thống',
        note: 'Ảnh đại diện phiếu công nợ'
      });
    }
    proofGalleryBySlip[sid] = bucket;
  });

  const slips = scopedSlips
    .map(s => {
      const sid = String(s.handover_slip_id);
      const gallery = proofGalleryBySlip[sid] || [];
      const batch = batchById[String(s.handover_batch_id)] || {};
      const salesUser = usersById[String(s.assigned_sales_user_id)] || {};
      const order = s.sales_order_id ? (ordersById[String(s.sales_order_id)] || {}) : {};
      const shipMeta = s.sales_order_id ? (shipmentMetaByOrder[String(s.sales_order_id)] || null) : null;
      const cust = s.customer_id ? (customersById[String(s.customer_id)] || {}) : {};
      const accUser = s.accepted_by ? (usersById[String(s.accepted_by)] || {}) : {};
      const recUser = s.reconciled_by ? (usersById[String(s.reconciled_by)] || {}) : {};
      const remaining = Number(s.remaining_amount || 0);
      const isOpen = MN_DEBT_HANDOVER_OPEN_SLIP_STATUSES.includes(String(s.slip_status));
      const effectiveDue = String(s.due_date || batch.due_date || '');
      const overdueDays = (isOpen && remaining > 0 && effectiveDue && effectiveDue < today)
        ? mnDebtHandoverDaysBetween_(effectiveDue, today)
        : 0;
      const isDueToday = isOpen && remaining > 0 && (
        effectiveDue === today ||
        String(s.promised_payment_date || '') === today ||
        String(s.next_follow_up_at || '') === today
      );
      const agingBase = String(s.slip_date || batch.handover_date || String(s.created_at || '').slice(0, 10));
      const agingDays = agingBase ? Math.max(0, mnDebtHandoverDaysBetween_(agingBase, today)) : 0;

      return {
        handoverSlipId: s.handover_slip_id,
        handoverBatchId: s.handover_batch_id,
        batchCode: batch.batch_code || '',
        batchTitle: batch.batch_title || '',
        batchSourceType: batch.source_type || '',
        handoverDate: batch.handover_date || '',
        slipCode: s.slip_code,
        slipDate: s.slip_date || '',
        deliveryDate: s.delivery_date || (shipMeta ? shipMeta.deliveryDate : ''),
        dueDate: effectiveDue,
        salesOrderId: s.sales_order_id || '',
        orderCode: order.order_code || '',
        orderPaymentStatus: order.payment_status || '',
        orderDeliveryStatus: order.delivery_status || '',
        shipmentCode: shipMeta ? shipMeta.shipmentCode : '',
        customerId: s.customer_id || '',
        customerCode: cust.customer_code || '',
        customerName: s.customer_name || cust.customer_name || '',
        customerPhone: s.customer_phone || phoneByCustomer[String(s.customer_id || '')] || '',
        delivererName: s.deliverer_name || (shipMeta ? shipMeta.driverName : ''),
        assignedSalesUserId: s.assigned_sales_user_id,
        assignedSalesName: salesUser.full_name || salesUser.username || '',
        assignedAmount: Number(s.assigned_amount || 0),
        actualAmount: Number(s.actual_amount || 0),
        discrepancyAmount: Number(s.discrepancy_amount || 0),
        collectedAmount: Number(s.collected_amount || 0),
        pendingCollectionAmount: Number(s.pending_collection_amount || 0),
        remainingAmount: remaining,
        slipStatus: s.slip_status,
        reconcileStatus: s.reconcile_status,
        discrepancyReason: s.discrepancy_reason || '',
        proofFileId: s.proof_file_id || '',
        proofUrl: s.proof_url || (gallery[0] ? gallery[0].url : ''),
        proofGallery: gallery,
        proofCount: gallery.length,
        pendingReceiptId: s.pending_receipt_id || '',
        pendingPaymentMethod: s.pending_payment_method || '',
        pendingTransactionRef: s.pending_transaction_ref || '',
        acceptedAt: s.accepted_at || '',
        acceptedByName: accUser.full_name || '',
        reconciledAt: s.reconciled_at || '',
        reconciledByName: recUser.full_name || '',
        promisedPaymentDate: s.promised_payment_date || '',
        nextFollowUpAt: s.next_follow_up_at || '',
        lastContactedAt: s.last_contacted_at || '',
        lastContactNote: s.last_contact_note || '',
        followUpCount: Number(s.follow_up_count || 0),
        notes: s.notes || '',
        overdueDays: overdueDays,
        isOverdue: overdueDays > 0,
        isDueToday: isDueToday,
        agingDays: agingDays,
        createdAt: s.created_at || '',
        updatedAt: s.updated_at || ''
      };
    })
    .sort((a, b) =>
      (b.overdueDays - a.overdueDays) ||
      (Number(b.isDueToday) - Number(a.isDueToday)) ||
      (b.remainingAmount - a.remainingAmount) ||
      Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0)
    );

  const batches = scopedBatches
    .map(b => {
      const ho = usersById[String(b.handed_over_by)] || {};
      const sa = usersById[String(b.assigned_sales_user_id)] || {};
      const batchSlips = slips.filter(s => String(s.handoverBatchId) === String(b.handover_batch_id));
      const nonCancelBatchSlips = batchSlips.filter(s => s.slipStatus !== 'CANCELLED');
      const activePortfolioSlips = nonCancelBatchSlips.filter(s => s.slipStatus !== 'RETURNED');
      const pendingAcceptSlips = nonCancelBatchSlips.filter(s => s.slipStatus === 'PENDING_ACCEPT').length;
      const pendingConfirmSlips = nonCancelBatchSlips.filter(s => s.slipStatus === 'COLLECTION_SUBMITTED').length;
      const disputedSlips = nonCancelBatchSlips.filter(s => s.slipStatus === 'DISPUTED').length;
      const overdueSlips = activePortfolioSlips.filter(s => s.isOverdue).length;
      const partialScope = !canDispatch && String(b.assigned_sales_user_id) !== String(principal.userId);
      return {
        handoverBatchId: b.handover_batch_id,
        batchCode: b.batch_code,
        batchTitle: b.batch_title,
        handoverDate: b.handover_date,
        dueDate: b.due_date || '',
        handedOverBy: b.handed_over_by,
        handedOverByName: ho.full_name || ho.username || '',
        assignedSalesUserId: b.assigned_sales_user_id,
        assignedSalesName: sa.full_name || sa.username || '',
        assignedSalesPhone: sa.phone || '',
        sourceType: b.source_type,
        totalSlips: partialScope ? nonCancelBatchSlips.length : Number(b.total_slips || 0),
        acceptedSlips: partialScope ? nonCancelBatchSlips.filter(s => s.slipStatus !== 'PENDING_ACCEPT').length : Number(b.accepted_slips || 0),
        settledSlips: partialScope ? nonCancelBatchSlips.filter(s => s.slipStatus === 'SETTLED').length : Number(b.settled_slips || 0),
        pendingAcceptSlips: pendingAcceptSlips,
        pendingConfirmSlips: pendingConfirmSlips,
        disputedSlips: disputedSlips,
        overdueSlips: overdueSlips,
        totalAssignedAmount: partialScope ? nonCancelBatchSlips.reduce((sum, s) => sum + s.assignedAmount, 0) : Number(b.total_assigned_amount || 0),
        totalActualAmount: partialScope ? activePortfolioSlips.reduce((sum, s) => sum + s.actualAmount, 0) : Number(b.total_actual_amount || 0),
        totalCollectedAmount: partialScope ? nonCancelBatchSlips.reduce((sum, s) => sum + s.collectedAmount, 0) : Number(b.total_collected_amount || 0),
        totalRemainingAmount: partialScope ? activePortfolioSlips.reduce((sum, s) => sum + s.remainingAmount, 0) : Number(b.total_remaining_amount || 0),
        batchStatus: b.batch_status,
        acceptedAt: b.accepted_at || '',
        completedAt: b.completed_at || '',
        notes: b.notes || '',
        createdAt: b.created_at || '',
        updatedAt: b.updated_at || ''
      };
    })
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

  const allowedSlipIds = new Set(slips.map(s => String(s.handoverSlipId)));
  const filterSlipId = String(filters.slipId || '').trim();
  const events = allEventsRaw
    .filter(ev => {
      if (filterSlipId) {
        return String(ev.handover_slip_id) === filterSlipId && allowedSlipIds.has(filterSlipId);
      }
      if (canDispatch) return true;
      return allowedBatchIds.has(String(ev.handover_batch_id)) ||
        (ev.handover_slip_id && allowedSlipIds.has(String(ev.handover_slip_id)));
    })
    .sort((a, b) => Date.parse(b.event_at || 0) - Date.parse(a.event_at || 0))
    .slice(0, filterSlipId ? 100 : 180)
    .map(ev => {
      const actor = ev.event_by ? (usersById[String(ev.event_by)] || {}) : {};
      return {
        eventId: ev.handover_event_id,
        handoverBatchId: ev.handover_batch_id,
        handoverSlipId: ev.handover_slip_id || '',
        eventType: ev.event_type,
        contactChannel: ev.contact_channel || '',
        amount: ev.amount === '' || ev.amount == null ? null : Number(ev.amount),
        promisedDate: ev.promised_date || '',
        nextFollowUpAt: ev.next_follow_up_at || '',
        proofFileId: ev.proof_file_id || '',
        proofUrl: ev.proof_url || '',
        receiptId: ev.receipt_id || '',
        oldStatus: ev.old_status || '',
        newStatus: ev.new_status || '',
        note: ev.note || '',
        eventAt: ev.event_at || '',
        eventByName: actor.full_name || actor.username || 'SYSTEM'
      };
    });

  // Portfolio summary
  const activeSlips = slips.filter(s => !['CANCELLED', 'RETURNED'].includes(s.slipStatus));
  const summary = {
    today: today,
    totalBatches: batches.filter(b => b.batchStatus !== 'CANCELLED').length,
    pendingAcceptBatches: batches.filter(b => b.pendingAcceptSlips > 0 && b.batchStatus !== 'CANCELLED').length,
    totalSlips: activeSlips.length,
    pendingAcceptSlips: activeSlips.filter(s => s.slipStatus === 'PENDING_ACCEPT').length,
    trackingSlips: activeSlips.filter(s => ['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus)).length,
    pendingSubmitSlips: activeSlips.filter(s => s.slipStatus === 'COLLECTION_SUBMITTED').length,
    disputedSlips: activeSlips.filter(s => s.slipStatus === 'DISPUTED').length,
    settledSlips: activeSlips.filter(s => s.slipStatus === 'SETTLED').length,
    overdueSlips: activeSlips.filter(s => s.isOverdue).length,
    dueTodaySlips: activeSlips.filter(s => s.isDueToday).length,
    missingProofSlips: activeSlips.filter(s => s.proofCount === 0 && s.slipStatus !== 'SETTLED').length,
    totalAssignedAmount: activeSlips.reduce((sum, s) => sum + s.assignedAmount, 0),
    totalActualAmount: activeSlips.reduce((sum, s) => sum + s.actualAmount, 0),
    totalCollectedAmount: activeSlips.reduce((sum, s) => sum + s.collectedAmount, 0),
    totalPendingSubmitAmount: activeSlips.reduce((sum, s) => sum + s.pendingCollectionAmount, 0),
    totalRemainingAmount: activeSlips.reduce((sum, s) => sum + s.remainingAmount, 0),
    overdueAmount: activeSlips.filter(s => s.isOverdue).reduce((sum, s) => sum + s.remainingAmount, 0)
  };
  summary.collectionRatePct = summary.totalActualAmount > 0
    ? Math.round((summary.totalCollectedAmount / summary.totalActualAmount) * 1000) / 10
    : 0;

  let salesUsers = [];
  let warehouseUsers = [];
  let eligibleOrders = [];
  let salesSummaries = [];

  const currentSalesByCustomer = {};
  const myAssignedCustomers = new Set();
  MN_DB.all('SalesAssignments').forEach(sa => {
    if (sa.is_current === true) {
      currentSalesByCustomer[String(sa.customer_id)] = String(sa.sales_user_id);
      if (String(sa.sales_user_id) === String(principal.userId)) myAssignedCustomers.add(String(sa.customer_id));
    }
  });

  if (canDispatch || mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.SELF_CLAIM')) {
    warehouseUsers = mnDebtHandoverGetActiveRoleUsers_(['WAREHOUSE_DISPATCH', 'ACCOUNTANT', 'ADMIN'])
      .sort((a, b) => {
        const rank = u => u.roleCodes.includes('WAREHOUSE_DISPATCH') ? 0 : (u.roleCodes.includes('ACCOUNTANT') ? 1 : 2);
        return (rank(a) - rank(b)) || a.fullName.localeCompare(b.fullName, 'vi');
      });

    const deliveryPriority = st => {
      const s = String(st || '').toUpperCase();
      if (s === 'DELIVERED') return 0;
      if (s === 'PARTIAL' || s === 'PARTIALLY_DELIVERED') return 1;
      if (s === 'IN_TRANSIT') return 2;
      return 3;
    };

    eligibleOrders = MN_DB.all('SalesOrders')
      .filter(o => {
        if (['DRAFT', 'CANCELLED'].includes(String(o.fulfillment_status))) return false;
        if (String(o.payment_status) === 'PAID') return false;
        if (canDispatch) return true;
        // Strict record-scope isolation for Sales self-claim: ONLY own orders or currently assigned customers!
        return String(o.sales_user_id || '') === String(principal.userId) ||
          myAssignedCustomers.has(String(o.customer_id));
      })
      .map(o => {
        const grand = Number(o.grand_total || 0);
        const paid = Number(o.paid_amount_cache || 0);
        const rem = Math.max(0, grand - paid);
        const cust = customersById[String(o.customer_id)] || {};
        const effectiveSalesId = String(o.sales_user_id || currentSalesByCustomer[String(o.customer_id)] || '');
        const su = effectiveSalesId ? (usersById[effectiveSalesId] || {}) : {};
        const activeLink = activeSlipByOrderId[String(o.sales_order_id)] || null;
        const shipMeta = shipmentMetaByOrder[String(o.sales_order_id)] || null;
        return {
          orderId: o.sales_order_id,
          orderCode: o.order_code,
          orderDate: String(o.order_date || '').slice(0, 10),
          customerId: o.customer_id,
          customerCode: cust.customer_code || '',
          customerName: cust.customer_name || '',
          customerPhone: phoneByCustomer[String(o.customer_id)] || '',
          salesUserId: effectiveSalesId,
          salesUserName: su.full_name || su.username || '',
          grandTotal: grand,
          paidAmount: paid,
          remainingAmount: rem,
          paymentStatus: o.payment_status || 'UNPAID',
          fulfillmentStatus: o.fulfillment_status || '',
          deliveryStatus: o.delivery_status || '',
          shipmentCode: shipMeta ? shipMeta.shipmentCode : '',
          driverName: shipMeta ? shipMeta.driverName : '',
          deliveryDate: shipMeta ? shipMeta.deliveryDate : '',
          alreadyHandedOver: !!activeLink,
          activeSlipCode: activeLink ? activeLink.slipCode : '',
          activeBatchCode: activeLink ? activeLink.batchCode : ''
        };
      })
      .filter(o => o.remainingAmount > 0)
      .sort((a, b) =>
        (Number(a.alreadyHandedOver) - Number(b.alreadyHandedOver)) ||
        (deliveryPriority(a.deliveryStatus) - deliveryPriority(b.deliveryStatus)) ||
        (b.remainingAmount - a.remainingAmount)
      )
      .slice(0, 200);
  }

  if (canDispatch) {
    salesUsers = mnDebtHandoverGetActiveRoleUsers_(['SALES', 'ADMIN'])
      .sort((a, b) => {
        const aIsSales = a.roleCodes.includes('SALES') ? 0 : 1;
        const bIsSales = b.roleCodes.includes('SALES') ? 0 : 1;
        return (aIsSales - bIsSales) || a.fullName.localeCompare(b.fullName, 'vi');
      });
  }

  if (isManager) {
    const bySales = {};
    salesUsers.forEach(u => {
      if (!u.roleCodes.includes('SALES')) return;
      bySales[u.userId] = {
        salesUserId: u.userId,
        salesUserName: u.fullName,
        phone: u.phone,
        totalSlips: 0,
        pendingAcceptSlips: 0,
        activeSlips: 0,
        overdueSlips: 0,
        pendingSubmitSlips: 0,
        disputedSlips: 0,
        settledSlips: 0,
        totalAssignedAmount: 0,
        totalActualAmount: 0,
        totalCollectedAmount: 0,
        totalPendingSubmitAmount: 0,
        totalRemainingAmount: 0,
        overdueAmount: 0,
        collectionRatePct: 0
      };
    });
    activeSlips.forEach(s => {
      const uid = String(s.assignedSalesUserId);
      if (!bySales[uid]) {
        bySales[uid] = {
          salesUserId: uid,
          salesUserName: s.assignedSalesName || uid,
          phone: (usersById[uid] || {}).phone || '',
          totalSlips: 0, pendingAcceptSlips: 0, activeSlips: 0, overdueSlips: 0,
          pendingSubmitSlips: 0, disputedSlips: 0, settledSlips: 0,
          totalAssignedAmount: 0, totalActualAmount: 0, totalCollectedAmount: 0,
          totalPendingSubmitAmount: 0, totalRemainingAmount: 0, overdueAmount: 0,
          collectionRatePct: 0
        };
      }
      const row = bySales[uid];
      row.totalSlips += 1;
      if (s.slipStatus === 'PENDING_ACCEPT') row.pendingAcceptSlips += 1;
      if (['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus)) row.activeSlips += 1;
      if (s.slipStatus === 'COLLECTION_SUBMITTED') row.pendingSubmitSlips += 1;
      if (s.slipStatus === 'DISPUTED') row.disputedSlips += 1;
      if (s.slipStatus === 'SETTLED') row.settledSlips += 1;
      if (s.isOverdue) {
        row.overdueSlips += 1;
        row.overdueAmount += s.remainingAmount;
      }
      row.totalAssignedAmount += s.assignedAmount;
      row.totalActualAmount += s.actualAmount;
      row.totalCollectedAmount += s.collectedAmount;
      row.totalPendingSubmitAmount += s.pendingCollectionAmount;
      row.totalRemainingAmount += s.remainingAmount;
    });
    salesSummaries = Object.values(bySales).map(r => {
      r.collectionRatePct = r.totalActualAmount > 0
        ? Math.round((r.totalCollectedAmount / r.totalActualAmount) * 1000) / 10
        : 0;
      return r;
    }).sort((a, b) => b.totalRemainingAmount - a.totalRemainingAmount || b.totalSlips - a.totalSlips);
  }

  const custAgg = {};
  activeSlips.forEach(s => {
    const cKey = s.customerId
      ? ('ID:' + String(s.customerId))
      : ('NM:' + String(s.customerName || '').trim().toLocaleLowerCase('vi') + '|' + mnDebtHandoverPhoneKey_(s.customerPhone || ''));
    if (!custAgg[cKey]) {
      custAgg[cKey] = {
        customerKey: cKey,
        customerId: s.customerId || '',
        customerName: s.customerName || '',
        customerPhone: s.customerPhone || '',
        totalSlips: 0,
        openSlips: 0,
        overdueSlips: 0,
        settledSlips: 0,
        totalActualAmount: 0,
        totalCollectedAmount: 0,
        totalPendingSubmitAmount: 0,
        totalRemainingAmount: 0,
        overdueAmount: 0,
        maxOverdueDays: 0,
        latestProofUrl: '',
        proofCount: 0,
        nextDueDate: '',
        collectionRatePct: 0
      };
    }
    const c = custAgg[cKey];
    if (!c.customerPhone && s.customerPhone) c.customerPhone = s.customerPhone;
    c.totalSlips += 1;
    if (s.slipStatus === 'SETTLED') c.settledSlips += 1;
    else c.openSlips += 1;
    if (s.isOverdue) {
      c.overdueSlips += 1;
      c.overdueAmount += s.remainingAmount;
      if (s.overdueDays > c.maxOverdueDays) c.maxOverdueDays = s.overdueDays;
    }
    c.totalActualAmount += s.actualAmount;
    c.totalCollectedAmount += s.collectedAmount;
    c.totalPendingSubmitAmount += s.pendingCollectionAmount;
    c.totalRemainingAmount += s.remainingAmount;
    c.proofCount += s.proofCount;
    if (!c.latestProofUrl && s.proofUrl) c.latestProofUrl = s.proofUrl;
    if (s.slipStatus !== 'SETTLED' && s.dueDate && (!c.nextDueDate || s.dueDate < c.nextDueDate)) {
      c.nextDueDate = s.dueDate;
    }
  });
  const customerSummaries = Object.values(custAgg)
    .map(c => {
      c.collectionRatePct = c.totalActualAmount > 0
        ? Math.round((c.totalCollectedAmount / c.totalActualAmount) * 1000) / 10
        : 0;
      return c;
    })
    .sort((a, b) => (b.overdueAmount - a.overdueAmount) || (b.totalRemainingAmount - a.totalRemainingAmount) || (b.totalSlips - a.totalSlips));

  const normText = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  const fStatus = String(filters.status || '').trim().toUpperCase();
  const fBatchId = String(filters.batchId || '').trim();
  const fSalesId = String(filters.salesUserId || '').trim();
  const fQuery = normText(filters.query || '');
  const fDateFrom = String(filters.dateFrom || '').trim().slice(0, 10);
  const fDateTo = String(filters.dateTo || '').trim().slice(0, 10);
  const filteredForReturn = slips.filter(s => {
    if (fBatchId && String(s.handoverBatchId) !== fBatchId) return false;
    if (fSalesId && String(s.assignedSalesUserId) !== fSalesId) return false;
    if (fDateFrom && s.slipDate && s.slipDate < fDateFrom) return false;
    if (fDateTo && s.slipDate && s.slipDate > fDateTo) return false;
    if (fStatus && fStatus !== 'ALL') {
      if (fStatus === 'ACTIVE' && !['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus)) return false;
      else if (fStatus === 'OVERDUE' && !s.isOverdue) return false;
      else if (fStatus === 'DUE_TODAY' && !s.isDueToday) return false;
      else if (fStatus === 'NO_PROOF' && (Number(s.proofCount || 0) > 0 || s.proofUrl || ['SETTLED', 'CANCELLED', 'RETURNED'].includes(s.slipStatus))) return false;
      else if (fStatus === 'RETURNED' && !['RETURNED', 'CANCELLED'].includes(s.slipStatus)) return false;
      else if (!['ACTIVE', 'OVERDUE', 'DUE_TODAY', 'NO_PROOF', 'RETURNED'].includes(fStatus) && s.slipStatus !== fStatus) return false;
    }
    if (fQuery) {
      const hay = normText([s.slipCode, s.batchCode, s.orderCode, s.customerName, s.customerPhone, s.assignedSalesName, s.delivererName, s.notes, s.lastContactNote].join(' '));
      if (!hay.includes(fQuery)) return false;
    }
    return true;
  });

  const reqLimit = Number(filters.limit);
  const limit = Number.isFinite(reqLimit) && reqLimit > 0 ? Math.min(1000, Math.floor(reqLimit)) : 350;
  const reqPage = Number(filters.page);
  const totalMatched = filteredForReturn.length;
  const totalPages = Math.max(1, Math.ceil(totalMatched / limit));
  const page = Number.isFinite(reqPage) && reqPage >= 1 ? Math.min(totalPages, Math.floor(reqPage)) : 1;
  const startIdx = (page - 1) * limit;
  const pagedSlips = filteredForReturn.slice(startIdx, startIdx + limit);

  return {
    success: true,
    canManage: isManager,
    canDispatch: canDispatch,
    isWarehouseOnly: isWarehouse && !isManager && !isSales,
    canSelfClaim: mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.SELF_CLAIM'),
    canAccept: mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.ACCEPT'),
    canTrack: mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.TRACK'),
    canCollect: mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.COLLECT'),
    canReconcile: mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.RECONCILE'),
    summary: summary,
    pagination: {
      page: page,
      limit: limit,
      totalMatched: totalMatched,
      totalPages: totalPages,
      hasMore: page < totalPages
    },
    batches: batches.slice(0, 200),
    slips: pagedSlips,
    events: events,
    salesUsers: salesUsers,
    warehouseUsers: warehouseUsers,
    eligibleOrders: eligibleOrders,
    salesSummaries: salesSummaries,
    customerSummaries: customerSummaries
  };
}

/**
 * Create a debt handover batch in two explicit, auditable modes:
 * 1. Standard Dispatch (Admin / Accountant / Warehouse): hands over slips to a chosen Sales user (starts PENDING_ACCEPT).
 * 2. Sales Self-Claim (input.self_claim === true, requires DEBT_HANDOVER.SELF_CLAIM):
 *    Sales declares debt slips received directly in-person from Warehouse (starts ACCEPTED immediately so
 *    Sales can follow up & collect right away, strictly scoped to Sales's own orders, notifies Warehouse + Accountant).
 */
function mnDebtHandoverCreateBatch_(input, principal) {
  input = input || {};
  const isSelfClaim = input.self_claim === true || input.self_claim === 'true' || input.self_claim === '1' ||
    String(input.source_type || '').toUpperCase() === 'SALES_SELF_CLAIM';

  let assignedSalesId = '';
  if (isSelfClaim) {
    mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.SELF_CLAIM');
    const requestedSales = String(input.assigned_sales_user_id || input.assignedSalesUserId || '').trim();
    if (requestedSales && requestedSales !== String(principal.userId)) {
      mnAssert_(mnDebtHandoverCanDispatch_(principal), 'Sale chỉ được tự khai báo nhận phiếu công nợ cho chính mình.', 'FORBIDDEN');
    }
    assignedSalesId = requestedSales || String(principal.userId);
  } else {
    mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.CREATE');
    mnAssert_(mnDebtHandoverCanDispatch_(principal), 'Chỉ Admin, Kế toán hoặc Thủ kho được phân giao phiếu công nợ cho Sale.', 'FORBIDDEN');
    assignedSalesId = mnCatalogText_(
      input.assigned_sales_user_id || input.assignedSalesUserId,
      'nhân viên Sale nhận bàn giao'
    );
  }

  const idemKey = String(input.idempotency_key || '').trim();
  if (idemKey) mnAssert_(idemKey.length >= 8 && idemKey.length <= 128, 'idempotency_key phải dài 8–128 ký tự.');

  const orderIds = Array.isArray(input.order_ids || input.orderIds)
    ? Array.from(new Set((input.order_ids || input.orderIds).map(x => String(x || '').trim()).filter(Boolean)))
    : [];
  const manualSlips = Array.isArray(input.manual_slips || input.items)
    ? (input.manual_slips || input.items).filter(it => it && typeof it === 'object')
    : [];

  mnAssert_(orderIds.length + manualSlips.length > 0, 'Cần chọn ít nhất 1 đơn hàng còn nợ hoặc nhập tối thiểu 1 phiếu nợ.');
  mnAssert_(orderIds.length + manualSlips.length <= 200, 'Mỗi đợt bàn giao tối đa 200 phiếu công nợ.');

  const today = mnDebtHandoverToday_();
  const handoverDate = mnDebtHandoverNormalizeDate_(input.handover_date || input.handoverDate || today, 'ngày bàn giao', true);
  const dueDate = mnDebtHandoverNormalizeDate_(input.due_date || input.dueDate || '', 'hạn thu đợt bàn giao', false);
  const rawNotes = String(input.notes || '').trim();
  const handedOverByNameHint = String(input.handed_over_by_name || input.warehouse_keeper_name || '').trim();

  return MN_DB.withLock(() => {
    mnDebtHandoverEnsureTablesUnlocked_();

    const batchId = idemKey
      ? 'DHB-' + mnOrderHash_({ key: idemKey }).slice(0, 28).toUpperCase()
      : 'DHB-' + mnId_().slice(0, 28).toUpperCase();

    const existingBatch = MN_DB.byId('DebtHandoverBatches', batchId);
    if (existingBatch) {
      mnAssert_(
        String(existingBatch.assigned_sales_user_id) === assignedSalesId,
        'idempotency_key đợt bàn giao đã dùng cho nhân sự Sale khác.',
        'CONFLICT'
      );
      return {
        success: true,
        recovered: true,
        handoverBatchId: existingBatch.handover_batch_id,
        batchCode: existingBatch.batch_code,
        totalSlips: Number(existingBatch.total_slips || 0),
        totalAssignedAmount: Number(existingBatch.total_assigned_amount || 0),
        batchStatus: existingBatch.batch_status
      };
    }

    const salesUser = MN_DB.byId('Users', assignedSalesId);
    mnAssert_(salesUser && String(salesUser.status) === 'ACTIVE', 'Tài khoản Sale nhận bàn giao không tồn tại hoặc đang khóa.');
    const targetRoles = mnAuthzGetUserActiveRoleCodes_(assignedSalesId);
    mnAssert_(
      targetRoles.includes('SALES') || targetRoles.includes('ADMIN'),
      'Người nhận bàn giao công nợ phải có vai trò SALES (hoặc ADMIN).'
    );

    let handedOverById = String(principal.userId);
    let handedOverUser = MN_DB.byId('Users', handedOverById);
    if (isSelfClaim) {
      const reqKeeperId = String(input.handed_over_by || input.warehouse_user_id || '').trim();
      if (reqKeeperId) {
        const keeper = MN_DB.byId('Users', reqKeeperId);
        mnAssert_(keeper && String(keeper.status) === 'ACTIVE', 'Tài khoản Thủ kho bàn giao không hợp lệ.');
        const kRoles = mnAuthzGetUserActiveRoleCodes_(reqKeeperId);
        mnAssert_(
          kRoles.includes('WAREHOUSE_DISPATCH') || kRoles.includes('ACCOUNTANT') || kRoles.includes('ADMIN'),
          'Người giao phiếu phải thuộc vai trò Thủ kho, Kế toán hoặc Admin.'
        );
        handedOverById = reqKeeperId;
        handedOverUser = keeper;
      }
    }

    const batchProof = mnDebtHandoverResolveProof_(input.proof_file_id || input.proofFileId, input.proof_url || input.proofUrl);

    const rawCode = String(input.batch_code || input.batchCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const codePrefix = isSelfClaim ? 'SLCN-' : 'BGCN-';
    const batchCode = rawCode || (codePrefix + handoverDate.replace(/-/g, '').slice(2) + '-' + batchId.slice(-6));
    const dupBatch = MN_DB.all('DebtHandoverBatches').find(b => String(b.batch_code).toUpperCase() === batchCode);
    mnAssert_(!dupBatch, 'Mã đợt bàn giao đã tồn tại: ' + batchCode, 'CONFLICT');

    const keeperLabel = handedOverByNameHint || (handedOverUser ? (handedOverUser.full_name || handedOverUser.username) : 'Thủ kho');
    const batchTitle = String(input.batch_title || input.batchTitle || '').trim() || (
      isSelfClaim
        ? ('Sale ' + (salesUser.full_name || salesUser.username) + ' tự nhận phiếu từ ' + keeperLabel + ' (' + handoverDate + ')')
        : ('Bàn giao phiếu công nợ ' + handoverDate + ' → ' + (salesUser.full_name || salesUser.username))
    );
    const notes = [
      isSelfClaim ? ('Sale tự khai báo nhận trực tiếp từ ' + keeperLabel) : '',
      rawNotes
    ].filter(Boolean).join(' · ');

    const existingOpenOrderMap = {};
    const existingBatchesById = {};
    MN_DB.all('DebtHandoverBatches').forEach(b => { existingBatchesById[String(b.handover_batch_id)] = b; });
    MN_DB.all('DebtHandoverSlips').forEach(s => {
      if (s.sales_order_id && MN_DEBT_HANDOVER_OPEN_SLIP_STATUSES.includes(String(s.slip_status))) {
        existingOpenOrderMap[String(s.sales_order_id)] = {
          slipCode: s.slip_code,
          batchCode: (existingBatchesById[String(s.handover_batch_id)] || {}).batch_code || ''
        };
      }
    });

    const usersById = {};
    MN_DB.all('Users').forEach(u => { usersById[String(u.user_id)] = u; });
    const shipmentMetaByOrder = mnDebtHandoverBuildOrderShipmentMeta_(usersById);

    const customersById = {};
    const customersByCode = {};
    const customersByName = {};
    MN_DB.all('Customers').forEach(c => {
      customersById[String(c.customer_id)] = c;
      if (c.customer_code) customersByCode[String(c.customer_code).toUpperCase()] = c;
      if (c.customer_name) customersByName[String(c.customer_name).trim().toLocaleLowerCase('vi')] = c;
    });
    const phoneByCustomer = {};
    const customerByPhone = {};
    MN_DB.all('CustomerContacts').forEach(cc => {
      if (String(cc.status) !== 'ACTIVE' || !cc.phone) return;
      const cid = String(cc.customer_id);
      if (!phoneByCustomer[cid] || cc.is_primary === true) phoneByCustomer[cid] = String(cc.phone);
      const pk = mnDebtHandoverPhoneKey_(cc.phone);
      if (pk && customersById[cid] && !customerByPhone[pk]) customerByPhone[pk] = customersById[cid];
    });
    const ordersById = {};
    const ordersByCode = {};
    const ordersByShortNum = {};
    const shortNumAmbiguous = new Set();
    MN_DB.all('SalesOrders').forEach(o => {
      ordersById[String(o.sales_order_id)] = o;
      if (o.order_code) {
        const up = String(o.order_code).trim().toUpperCase();
        ordersByCode[up] = o;
        const shortKey = up.replace(/^(?:DH|HD|PN)[-_\s]*/i, '').replace(/^0+/, '');
        if (/^\d{4,10}$/.test(shortKey)) {
          if (ordersByShortNum[shortKey] && String(ordersByShortNum[shortKey].sales_order_id) !== String(o.sales_order_id)) {
            shortNumAmbiguous.add(shortKey);
            delete ordersByShortNum[shortKey];
          } else if (!shortNumAmbiguous.has(shortKey)) {
            ordersByShortNum[shortKey] = o;
          }
        }
      }
    });

    const now = mnNow_();
    const usedSlipCodes = new Set();
    const usedOrderIds = new Set();
    const slipRows = [];
    const extraProofEvents = [];
    const autoAccept = isSelfClaim || (mnDebtHandoverIsManager_(principal) &&
      (input.auto_accept === true || input.auto_accept === 'true' || input.auto_accept === '1'));
    const initialSlipStatus = autoAccept ? 'ACCEPTED' : 'PENDING_ACCEPT';

    // 1. From internal SalesOrders
    orderIds.forEach(oid => {
      const order = ordersById[oid];
      mnAssert_(order, 'Không tìm thấy đơn hàng nội bộ: ' + oid);
      if (isSelfClaim && !mnDebtHandoverCanDispatch_(principal)) {
        mnAuthzRequireOrderScope_(principal, oid);
      }
      mnAssert_(
        !['DRAFT', 'CANCELLED'].includes(String(order.fulfillment_status)),
        'Đơn hàng ' + order.order_code + ' đang ở trạng thái DRAFT hoặc đã hủy, không thể bàn giao công nợ.'
      );
      const already = existingOpenOrderMap[oid];
      mnAssert_(
        !already,
        'Đơn hàng ' + order.order_code + ' đang thuộc phiếu nợ ' + (already ? already.slipCode : '') +
        (already && already.batchCode ? ' (đợt ' + already.batchCode + ')' : '') + ' chưa quyết toán.',
        'CONFLICT'
      );
      const rem = Math.max(0, Number(order.grand_total || 0) - Number(order.paid_amount_cache || 0));
      mnAssert_(rem > 0, 'Đơn hàng ' + order.order_code + ' đã thanh toán đủ, không còn công nợ.');

      const cust = customersById[String(order.customer_id)] || {};
      const shipMeta = shipmentMetaByOrder[oid] || null;
      const slipCode = String(order.order_code).trim();
      mnAssert_(!usedSlipCodes.has(slipCode.toUpperCase()), 'Trùng mã phiếu trong đợt bàn giao: ' + slipCode);
      usedSlipCodes.add(slipCode.toUpperCase());
      usedOrderIds.add(oid);

      const slipId = 'DHS-' + mnOrderHash_({ batchId, slipCode }).slice(0, 28).toUpperCase();
      const orderDate = String(order.order_date || '').slice(0, 10) || handoverDate;
      slipRows.push({
        handover_slip_id: slipId,
        handover_batch_id: batchId,
        slip_code: slipCode,
        slip_date: orderDate,
        delivery_date: shipMeta ? shipMeta.deliveryDate : '',
        due_date: dueDate || mnDebtHandoverAddDays_(orderDate, 15),
        sales_order_id: oid,
        customer_id: String(order.customer_id),
        customer_name: String(cust.customer_name || order.order_code),
        customer_phone: phoneByCustomer[String(order.customer_id)] || '',
        deliverer_name: shipMeta ? shipMeta.driverName : '',
        assigned_sales_user_id: assignedSalesId,
        assigned_amount: rem,
        actual_amount: rem,
        discrepancy_amount: 0,
        collected_amount: 0,
        pending_collection_amount: 0,
        remaining_amount: rem,
        slip_status: initialSlipStatus,
        reconcile_status: autoAccept ? 'MATCHED' : 'UNRECONCILED',
        discrepancy_reason: '',
        proof_file_id: batchProof.fileId,
        proof_url: batchProof.url,
        pending_receipt_id: '',
        pending_payment_method: '',
        pending_transaction_ref: '',
        accepted_at: autoAccept ? now : '',
        accepted_by: autoAccept ? principal.userId : '',
        reconciled_at: '',
        reconciled_by: '',
        promised_payment_date: '',
        next_follow_up_at: '',
        last_contacted_at: '',
        last_contact_note: '',
        follow_up_count: 0,
        notes: String(order.internal_note || order.customer_note || '').slice(0, 300),
        created_at: now,
        updated_at: now
      });
    });

    // 2. From manual / imported Excel/CSV slips
    manualSlips.forEach((raw, idx) => {
      const rawSlipCode = String(raw.slip_code || raw.slipCode || raw.MaPhieu || '').trim();
      const slipCode = rawSlipCode || ('CN-' + handoverDate.replace(/-/g, '').slice(2) + '-' + String(idx + 1).padStart(2, '0') + '-' + mnOrderHash_({ batchId, idx, ts: now }).slice(0, 4).toUpperCase());
      mnAssert_(!usedSlipCodes.has(slipCode.toUpperCase()), 'Trùng mã phiếu trong cùng đợt: ' + slipCode);

      const amount = mnFinanceMoney_(
        raw.assigned_amount !== undefined ? raw.assigned_amount : (raw.amountNPP !== undefined ? raw.amountNPP : raw.amount),
        'Số tiền phiếu ' + slipCode,
        false
      );

      // Optional auto-match to internal SalesOrder & Customer
      const shortCodeOf = c => String(c || '').trim().toUpperCase().replace(/^#/, '').replace(/^(?:DH|HD|PN)[-_\s]*/i, '').replace(/^0+/, '');
      const orderCodeHint = String(raw.order_code || raw.orderCode || '').trim().toUpperCase();
      let matchedOrder = raw.sales_order_id ? ordersById[String(raw.sales_order_id)] : null;
      if (!matchedOrder && orderCodeHint) matchedOrder = ordersByCode[orderCodeHint] || ordersByShortNum[shortCodeOf(orderCodeHint)] || null;
      if (!matchedOrder) matchedOrder = ordersByCode[slipCode.toUpperCase()] || ordersByShortNum[shortCodeOf(slipCode)] || null;
      if (matchedOrder) {
        const mOid = String(matchedOrder.sales_order_id);
        if (isSelfClaim && !mnDebtHandoverCanDispatch_(principal) && !mnAuthzCanAccessOrder_(principal, mOid)) {
          if (raw.sales_order_id || orderCodeHint) {
            mnAssert_(false, 'Đơn hàng ' + matchedOrder.order_code + ' thuộc phạm vi nhân sự Sale khác.', 'FORBIDDEN');
          }
          matchedOrder = null;
        }
      }
      if (matchedOrder) {
        const mOid = String(matchedOrder.sales_order_id);
        const orderRem = Math.max(0, Number(matchedOrder.grand_total || 0) - Number(matchedOrder.paid_amount_cache || 0));
        if (['DRAFT', 'CANCELLED'].includes(String(matchedOrder.fulfillment_status)) ||
            orderRem <= 0 || existingOpenOrderMap[mOid] || usedOrderIds.has(mOid)) {
          if (raw.sales_order_id || orderCodeHint) {
            mnAssert_(false, 'Đơn hàng liên kết ' + matchedOrder.order_code + ' đã thanh toán đủ, không hợp lệ hoặc đã nằm trong đợt bàn giao mở khác.', 'CONFLICT');
          }
          matchedOrder = null;
        } else {
          usedOrderIds.add(mOid);
        }
      }

      let matchedCust = raw.customer_id ? customersById[String(raw.customer_id)] : null;
      if (!matchedCust && matchedOrder) matchedCust = customersById[String(matchedOrder.customer_id)] || null;
      if (!matchedCust && raw.customer_code) {
        const rawCodeUp = String(raw.customer_code).trim().toUpperCase();
        const cleanCodeUp = rawCodeUp.replace(/\{DEL\d*\}/gi, '').trim();
        matchedCust = customersByCode[rawCodeUp] || customersByCode[cleanCodeUp] || null;
      }
      const phoneRaw = String(raw.customer_phone || raw.phone || '').trim();
      if (!matchedCust && phoneRaw) matchedCust = customerByPhone[mnDebtHandoverPhoneKey_(phoneRaw)] || null;
      const custNameRaw = String(raw.customer_name || raw.customerName || raw.KhachHang || '').trim();
      if (!matchedCust && custNameRaw) matchedCust = customersByName[custNameRaw.toLocaleLowerCase('vi')] || null;
      if (matchedCust && isSelfClaim && !mnDebtHandoverCanDispatch_(principal) && !mnAuthzCanAccessCustomer_(principal, matchedCust.customer_id) && !matchedOrder) {
        matchedCust = null;
      }

      const customerName = custNameRaw || (matchedCust ? matchedCust.customer_name : '');
      mnAssert_(customerName, 'Thiếu tên khách hàng ở phiếu ' + slipCode);

      const shipMeta = matchedOrder ? (shipmentMetaByOrder[String(matchedOrder.sales_order_id)] || null) : null;
      const slipDate = mnDebtHandoverNormalizeDate_(raw.slip_date || raw.date || raw.NgayPhieu || handoverDate, 'ngày phiếu ' + slipCode, false) || handoverDate;
      const deliveryDate = mnDebtHandoverNormalizeDate_(raw.delivery_date || raw.deliveryDate || raw.NgayGiao || (shipMeta ? shipMeta.deliveryDate : ''), 'ngày giao ' + slipCode, false);
      const slipDueDate = mnDebtHandoverNormalizeDate_(raw.due_date || raw.dueDate || dueDate || '', 'hạn thu ' + slipCode, false) || mnDebtHandoverAddDays_(slipDate, 15);

      usedSlipCodes.add(slipCode.toUpperCase());
      const slipId = 'DHS-' + mnOrderHash_({ batchId, slipCode }).slice(0, 28).toUpperCase();
      const slipProof = mnDebtHandoverResolveProof_(raw.proof_file_id || raw.proofFileId, raw.proof_url || raw.proofUrl);
      const effProofFileId = slipProof.fileId || batchProof.fileId;
      const effProofUrl = slipProof.url || batchProof.url;
      if (slipProof.url && slipProof.url !== batchProof.url) {
        extraProofEvents.push({
          handover_batch_id: batchId,
          handover_slip_id: slipId,
          event_type: 'FOLLOW_UP',
          contact_channel: 'NOTE',
          proof_file_id: slipProof.fileId,
          proof_url: slipProof.url,
          old_status: initialSlipStatus,
          new_status: initialSlipStatus,
          note: String(raw.proof_note || 'Ảnh phiếu công nợ gốc').trim()
        });
      }
      const rawExtraProofs = Array.isArray(raw.extra_proofs) ? raw.extra_proofs.slice(0, 10) : [];
      rawExtraProofs.forEach((ep, pIdx) => {
        if (!ep || typeof ep !== 'object') return;
        const resolved = mnDebtHandoverResolveProof_(ep.proof_file_id || ep.proofFileId || ep.fileId, ep.proof_url || ep.proofUrl || ep.url);
        if (!resolved.url) return;
        extraProofEvents.push({
          handover_batch_id: batchId,
          handover_slip_id: slipId,
          event_type: 'FOLLOW_UP',
          contact_channel: 'NOTE',
          proof_file_id: resolved.fileId,
          proof_url: resolved.url,
          old_status: initialSlipStatus,
          new_status: initialSlipStatus,
          note: String(ep.note || ('Đính kèm ảnh chứng từ #' + (pIdx + 2))).trim()
        });
      });
      slipRows.push({
        handover_slip_id: slipId,
        handover_batch_id: batchId,
        slip_code: slipCode,
        slip_date: slipDate,
        delivery_date: deliveryDate,
        due_date: slipDueDate,
        sales_order_id: matchedOrder ? String(matchedOrder.sales_order_id) : '',
        customer_id: matchedCust ? String(matchedCust.customer_id) : '',
        customer_name: customerName,
        customer_phone: phoneRaw || (matchedCust ? (phoneByCustomer[String(matchedCust.customer_id)] || '') : ''),
        deliverer_name: String(raw.deliverer_name || raw.deliverer || raw.NguoiGiao || (shipMeta ? shipMeta.driverName : '')).trim(),
        assigned_sales_user_id: assignedSalesId,
        assigned_amount: amount,
        actual_amount: amount,
        discrepancy_amount: 0,
        collected_amount: 0,
        pending_collection_amount: 0,
        remaining_amount: amount,
        slip_status: initialSlipStatus,
        reconcile_status: autoAccept ? 'MATCHED' : 'UNRECONCILED',
        discrepancy_reason: '',
        proof_file_id: effProofFileId,
        proof_url: effProofUrl,
        pending_receipt_id: '',
        pending_payment_method: '',
        pending_transaction_ref: '',
        accepted_at: autoAccept ? now : '',
        accepted_by: autoAccept ? principal.userId : '',
        reconciled_at: '',
        reconciled_by: '',
        promised_payment_date: '',
        next_follow_up_at: '',
        last_contacted_at: '',
        last_contact_note: '',
        follow_up_count: 0,
        notes: String(raw.notes || raw.note || '').trim(),
        created_at: now,
        updated_at: now
      });
    });

    const totalAssigned = slipRows.reduce((sum, s) => sum + Number(s.assigned_amount || 0), 0);
    const sourceType = isSelfClaim
      ? 'SALES_SELF_CLAIM'
      : (input.source_type && ['INTERNAL_ORDERS', 'IMPORT_EXCEL', 'MANUAL', 'MIXED'].includes(String(input.source_type).toUpperCase())
          ? String(input.source_type).toUpperCase()
          : (orderIds.length && manualSlips.length ? 'MIXED' : (orderIds.length ? 'INTERNAL_ORDERS' : 'IMPORT_EXCEL')));
    const initialBatchStatus = autoAccept ? 'IN_PROGRESS' : 'PENDING_ACCEPT';

    MN_DB.insertUnlocked_('DebtHandoverBatches', {
      handover_batch_id: batchId,
      batch_code: batchCode,
      batch_title: batchTitle,
      handover_date: handoverDate,
      due_date: dueDate,
      handed_over_by: handedOverById,
      assigned_sales_user_id: assignedSalesId,
      source_type: sourceType,
      total_slips: slipRows.length,
      accepted_slips: autoAccept ? slipRows.length : 0,
      settled_slips: 0,
      total_assigned_amount: totalAssigned,
      total_actual_amount: totalAssigned,
      total_collected_amount: 0,
      total_remaining_amount: totalAssigned,
      batch_status: initialBatchStatus,
      accepted_at: autoAccept ? now : '',
      completed_at: '',
      notes: notes,
      created_at: now,
      updated_at: now
    }, principal.userId);

    MN_DB.batchInsertUnlocked_('DebtHandoverSlips', slipRows, principal.userId);

    mnDebtHandoverAppendEventsUnlocked_([{
      handover_batch_id: batchId,
      handover_slip_id: '',
      event_type: 'BATCH_CREATED',
      contact_channel: 'SYSTEM',
      amount: totalAssigned,
      proof_file_id: batchProof.fileId,
      proof_url: batchProof.url,
      old_status: '',
      new_status: initialBatchStatus,
      note: (isSelfClaim
        ? ('Sale ' + (salesUser.full_name || salesUser.username) + ' tự khai báo nhận trực tiếp ' + slipRows.length + ' phiếu công nợ (tổng ' + totalAssigned + ' VND) từ ' + keeperLabel)
        : ('Bàn giao ' + slipRows.length + ' phiếu công nợ (tổng ' + totalAssigned + ' VND) cho ' + (salesUser.full_name || salesUser.username))
      ) + (rawNotes ? ' · ' + rawNotes : '')
    }].concat(extraProofEvents), principal.userId);

    if (isSelfClaim) {
      const notifyIds = [handedOverById]
        .concat(mnDebtHandoverGetActiveRoleUsers_(['WAREHOUSE_DISPATCH', 'ACCOUNTANT', 'ADMIN']).map(u => u.userId));
      mnDebtHandoverNotifyUnlocked_(
        notifyIds,
        'DEBT_HANDOVER_SELF_CLAIMED',
        'Sale tự nhận phiếu nợ từ kho: ' + batchCode,
        (salesUser.full_name || 'Sale') + ' đã khai báo nhận trực tiếp ' + slipRows.length + ' phiếu công nợ (tổng ' +
        totalAssigned.toLocaleString('vi-VN') + 'đ) từ ' + keeperLabel + '. Kiểm tra đối chiếu nếu cần.',
        'DebtHandoverBatches',
        batchId,
        principal.userId
      );
    } else {
      mnDebtHandoverNotifyUnlocked_(
        [assignedSalesId],
        'DEBT_HANDOVER_ASSIGNED',
        'Bàn giao phiếu công nợ mới: ' + batchCode,
        'Bạn nhận được ' + slipRows.length + ' phiếu công nợ (tổng ' + totalAssigned.toLocaleString('vi-VN') + 'đ) từ ' +
        (principal.fullName || 'Thủ kho / Kế toán') + '. Vui lòng kiểm tra và xác nhận nhận phiếu.',
        'DebtHandoverBatches',
        batchId,
        principal.userId
      );
    }

    return {
      success: true,
      selfClaim: isSelfClaim,
      sourceType: sourceType,
      handoverBatchId: batchId,
      batchCode: batchCode,
      batchTitle: batchTitle,
      handedOverBy: handedOverById,
      assignedSalesUserId: assignedSalesId,
      totalSlips: slipRows.length,
      totalAssignedAmount: totalAssigned,
      batchStatus: initialBatchStatus,
      slipIds: slipRows.map(s => s.handover_slip_id)
    };
  });
}

/**
 * Sales accepts a handover batch, multiple selected slips, or individual slip, or flags a discrepancy (DISPUTED).
 */
function mnDebtHandoverRespond_(input, principal) {
  mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.ACCEPT');
  input = input || {};
  const mode = String(input.action || input.mode || '').trim().toUpperCase();
  mnAssert_(['ACCEPT_BATCH', 'ACCEPT_SLIPS', 'ACCEPT_SLIP', 'DISPUTE_SLIP'].includes(mode),
    'Hành động phản hồi phải là ACCEPT_BATCH, ACCEPT_SLIPS, ACCEPT_SLIP hoặc DISPUTE_SLIP.');

  return MN_DB.withLock(() => {
    mnDebtHandoverEnsureTablesUnlocked_();
    const now = mnNow_();

    if (mode === 'ACCEPT_SLIPS') {
      const slipIds = Array.isArray(input.handover_slip_ids || input.handoverSlipIds)
        ? Array.from(new Set((input.handover_slip_ids || input.handoverSlipIds).map(x => String(x || '').trim()).filter(Boolean)))
        : [];
      mnAssert_(slipIds.length > 0 && slipIds.length <= 100, 'Chọn từ 1 đến 100 phiếu công nợ để xác nhận.');
      const noteText = String(input.note || 'Sale xác nhận nhận danh sách phiếu nợ đã chọn').trim();
      const targetSlips = [];
      slipIds.forEach(sid => {
        const slip = MN_DB.byId('DebtHandoverSlips', sid);
        mnDebtHandoverAssertSlipAccess_(principal, slip);
        if (String(slip.slip_status) === 'PENDING_ACCEPT') targetSlips.push(slip);
      });
      if (!targetSlips.length) {
        return { success: true, unchanged: true, acceptedCount: 0 };
      }
      MN_DB.batchUpdateUnlocked_(
        'DebtHandoverSlips',
        targetSlips.map(s => ({
          id: s.handover_slip_id,
          changes: {
            slip_status: 'ACCEPTED',
            reconcile_status: s.reconcile_status === 'UNRECONCILED' ? 'MATCHED' : s.reconcile_status,
            accepted_at: now,
            accepted_by: principal.userId
          }
        })),
        principal.userId,
        noteText
      );
      const touchedBatches = new Set();
      const events = targetSlips.map(s => {
        touchedBatches.add(String(s.handover_batch_id));
        return {
          handover_batch_id: s.handover_batch_id,
          handover_slip_id: s.handover_slip_id,
          event_type: 'SLIP_ACCEPTED',
          contact_channel: 'SYSTEM',
          amount: Number(s.actual_amount || 0),
          old_status: 'PENDING_ACCEPT',
          new_status: 'ACCEPTED',
          note: noteText
        };
      });
      mnDebtHandoverAppendEventsUnlocked_(events, principal.userId);
      const notifyOwners = [];
      touchedBatches.forEach(bid => {
        const b = mnDebtHandoverRecalcBatchUnlocked_(bid, principal.userId, 'Sales bulk-accepted slips');
        if (b && b.handed_over_by) notifyOwners.push(b.handed_over_by);
      });
      mnDebtHandoverNotifyUnlocked_(
        notifyOwners,
        'DEBT_HANDOVER_ACCEPTED',
        'Sale đã xác nhận nhận ' + targetSlips.length + ' phiếu công nợ',
        (principal.fullName || 'Sale') + ' đã xác nhận nhận ' + targetSlips.length + ' phiếu công nợ.',
        'DebtHandoverBatches',
        Array.from(touchedBatches)[0] || '',
        principal.userId
      );
      return { success: true, acceptedCount: targetSlips.length, acceptedSlipIds: targetSlips.map(s => s.handover_slip_id) };
    }

    if (mode === 'ACCEPT_BATCH') {
      const batchId = mnCatalogText_(input.handover_batch_id || input.handoverBatchId, 'đợt bàn giao');
      const batch = MN_DB.byId('DebtHandoverBatches', batchId);
      mnDebtHandoverAssertBatchAccess_(principal, batch);
      mnAssert_(String(batch.batch_status) !== 'CANCELLED', 'Đợt bàn giao đã bị hủy.');

      const pendingSlips = MN_DB.all('DebtHandoverSlips').filter(s =>
        String(s.handover_batch_id) === batchId && String(s.slip_status) === 'PENDING_ACCEPT'
      );
      if (!pendingSlips.length) {
        return { success: true, unchanged: true, handoverBatchId: batchId, acceptedCount: 0, batchStatus: batch.batch_status };
      }

      const noteText = String(input.note || 'Sale xác nhận đã nhận đủ danh sách phiếu nợ').trim();
      MN_DB.batchUpdateUnlocked_(
        'DebtHandoverSlips',
        pendingSlips.map(s => ({
          id: s.handover_slip_id,
          changes: {
            slip_status: 'ACCEPTED',
            reconcile_status: s.reconcile_status === 'UNRECONCILED' ? 'MATCHED' : s.reconcile_status,
            accepted_at: now,
            accepted_by: principal.userId
          }
        })),
        principal.userId,
        noteText
      );

      mnDebtHandoverAppendEventsUnlocked_([{
        handover_batch_id: batchId,
        handover_slip_id: '',
        event_type: 'BATCH_ACCEPTED',
        contact_channel: 'SYSTEM',
        amount: pendingSlips.reduce((sum, s) => sum + Number(s.actual_amount || 0), 0),
        old_status: batch.batch_status,
        new_status: 'IN_PROGRESS',
        note: 'Xác nhận nhận ' + pendingSlips.length + ' phiếu công nợ · ' + noteText
      }], principal.userId);

      const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(batchId, principal.userId, 'Sales accepted handover batch');

      mnDebtHandoverNotifyUnlocked_(
        [batch.handed_over_by],
        'DEBT_HANDOVER_ACCEPTED',
        'Sale đã nhận đợt công nợ ' + batch.batch_code,
        (principal.fullName || 'Sale') + ' đã xác nhận nhận ' + pendingSlips.length + ' phiếu trong đợt ' + batch.batch_code + '.',
        'DebtHandoverBatches',
        batchId,
        principal.userId
      );

      return {
        success: true,
        handoverBatchId: batchId,
        acceptedCount: pendingSlips.length,
        batchStatus: updatedBatch ? updatedBatch.batch_status : 'IN_PROGRESS'
      };
    }

    const slipId = mnCatalogText_(input.handover_slip_id || input.handoverSlipId, 'phiếu công nợ');
    const slip = MN_DB.byId('DebtHandoverSlips', slipId);
    mnDebtHandoverAssertSlipAccess_(principal, slip);
    const batch = MN_DB.byId('DebtHandoverBatches', slip.handover_batch_id);

    if (mode === 'ACCEPT_SLIP') {
      if (String(slip.slip_status) !== 'PENDING_ACCEPT') {
        mnAssert_(
          ['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED', 'SETTLED'].includes(String(slip.slip_status)),
          'Phiếu không ở trạng thái chờ xác nhận nhận.'
        );
        return { success: true, unchanged: true, handoverSlipId: slipId, status: slip.slip_status };
      }
      const noteText = String(input.note || 'Xác nhận nhận phiếu công nợ').trim();
      MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, {
        slip_status: 'ACCEPTED',
        reconcile_status: slip.reconcile_status === 'UNRECONCILED' ? 'MATCHED' : slip.reconcile_status,
        accepted_at: now,
        accepted_by: principal.userId
      }, principal.userId, noteText);

      mnDebtHandoverAppendEventsUnlocked_([{
        handover_batch_id: slip.handover_batch_id,
        handover_slip_id: slipId,
        event_type: 'SLIP_ACCEPTED',
        contact_channel: 'SYSTEM',
        amount: Number(slip.actual_amount || 0),
        old_status: 'PENDING_ACCEPT',
        new_status: 'ACCEPTED',
        note: noteText
      }], principal.userId);

      const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(slip.handover_batch_id, principal.userId, 'Sales accepted slip ' + slip.slip_code);
      return {
        success: true,
        handoverSlipId: slipId,
        status: 'ACCEPTED',
        batchStatus: updatedBatch ? updatedBatch.batch_status : ''
      };
    }

    // DISPUTE_SLIP
    mnAssert_(
      ['PENDING_ACCEPT', 'ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(String(slip.slip_status)),
      'Chỉ báo chênh lệch trên phiếu đang mở và chưa có khoản thu chờ duyệt.'
    );
    const reason = mnCatalogText_(input.reason || input.discrepancy_reason, 'lý do chênh lệch / khiếu nại');
    const proposedAmt = input.proposed_actual_amount !== undefined && input.proposed_actual_amount !== ''
      ? mnFinanceMoney_(input.proposed_actual_amount, 'Số tiền đề xuất đối chiếu', true)
      : null;
    const proof = mnDebtHandoverResolveProof_(input.proof_file_id || input.proofFileId, input.proof_url || input.proofUrl);
    const oldStatus = slip.slip_status;

    const patch = {
      slip_status: 'DISPUTED',
      reconcile_status: 'DISPUTED',
      discrepancy_reason: reason + (proposedAmt !== null ? (' (Sale đề xuất thực tế: ' + proposedAmt.toLocaleString('vi-VN') + 'đ)') : '')
    };
    if (proof.fileId) patch.proof_file_id = proof.fileId;
    if (proof.url) patch.proof_url = proof.url;

    MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, patch, principal.userId, 'Báo chênh lệch phiếu ' + slip.slip_code);

    mnDebtHandoverAppendEventsUnlocked_([{
      handover_batch_id: slip.handover_batch_id,
      handover_slip_id: slipId,
      event_type: 'DISPUTED',
      contact_channel: 'NOTE',
      amount: proposedAmt !== null ? proposedAmt : Number(slip.actual_amount || 0),
      proof_file_id: proof.fileId,
      proof_url: proof.url,
      old_status: oldStatus,
      new_status: 'DISPUTED',
      note: patch.discrepancy_reason
    }], principal.userId);

    const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(slip.handover_batch_id, principal.userId, 'Slip disputed ' + slip.slip_code);
    const notifyTargets = [batch ? batch.handed_over_by : '']
      .concat(mnDebtHandoverGetActiveRoleUsers_(['ACCOUNTANT', 'ADMIN']).map(u => u.userId));
    mnDebtHandoverNotifyUnlocked_(
      notifyTargets,
      'DEBT_HANDOVER_DISPUTED',
      'Cảnh báo lệch phiếu nợ #' + slip.slip_code,
      (principal.fullName || 'Sale') + ' báo chênh lệch phiếu #' + slip.slip_code + ' (' + slip.customer_name + '): ' + patch.discrepancy_reason,
      'DebtHandoverSlips',
      slipId,
      principal.userId
    );

    return {
      success: true,
      handoverSlipId: slipId,
      status: 'DISPUTED',
      batchStatus: updatedBatch ? updatedBatch.batch_status : 'DISPUTED'
    };
  });
}

/**
 * Record Sales follow-up activity (call/Zalo/visit/promise date/next reminder).
 */
function mnDebtHandoverLogFollowUp_(input, principal) {
  mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.TRACK');
  input = input || {};
  const slipId = mnCatalogText_(input.handover_slip_id || input.handoverSlipId, 'phiếu công nợ');
  const attachProofOnly = input.attach_proof_only === true || input.attach_proof_only === 'true' || input.attach_proof_only === '1';
  const noteText = attachProofOnly
    ? String(input.note || 'Đính kèm ảnh chứng từ công nợ').trim()
    : mnCatalogText_(input.note, 'nội dung theo dõi công nợ');
  const channel = String(input.contact_channel || input.channel || (attachProofOnly ? 'NOTE' : 'CALL')).trim().toUpperCase();
  mnAssert_(['CALL', 'ZALO', 'VISIT', 'PROMISE', 'NO_ANSWER', 'NOTE'].includes(channel),
    'Kênh liên hệ phải là CALL, ZALO, VISIT, PROMISE, NO_ANSWER hoặc NOTE.');

  const promisedDate = attachProofOnly ? '' : mnDebtHandoverNormalizeDate_(input.promised_payment_date || input.promisedDate || '', 'ngày hẹn thanh toán', false);
  const nextFollowUp = attachProofOnly ? '' : mnDebtHandoverNormalizeDate_(input.next_follow_up_at || input.nextFollowUpAt || '', 'ngày nhắc lại tiếp theo', false);

  return MN_DB.withLock(() => {
    mnDebtHandoverEnsureTablesUnlocked_();
    const slip = MN_DB.byId('DebtHandoverSlips', slipId);
    mnDebtHandoverAssertSlipAccess_(principal, slip);
    const proof = mnDebtHandoverResolveProof_(input.proof_file_id || input.proofFileId, input.proof_url || input.proofUrl);
    const extraProofs = [];
    (Array.isArray(input.extra_proofs) ? input.extra_proofs.slice(0, 10) : []).forEach(ep => {
      if (!ep || typeof ep !== 'object') return;
      const r = mnDebtHandoverResolveProof_(ep.proof_file_id || ep.proofFileId || ep.fileId, ep.proof_url || ep.proofUrl || ep.url);
      if (r.url) extraProofs.push({ fileId: r.fileId, url: r.url, note: String(ep.note || '').trim() });
    });
    if (attachProofOnly) {
      mnAssert_(proof.url || extraProofs.length > 0, 'Vui lòng tải lên ít nhất 1 ảnh chứng từ công nợ.');
    }
    mnAssert_(
      !['SETTLED', 'RETURNED', 'CANCELLED'].includes(String(slip.slip_status)) || attachProofOnly,
      'Phiếu công nợ đã đóng, không thể thêm nhật ký theo dõi.'
    );
    if (!mnDebtHandoverIsManager_(principal) && !attachProofOnly) {
      mnAssert_(
        String(slip.slip_status) !== 'PENDING_ACCEPT',
        'Vui lòng xác nhận nhận phiếu công nợ trước khi cập nhật theo dõi.'
      );
    }

    const now = mnNow_();
    const oldStatus = String(slip.slip_status);
    let nextStatus = oldStatus;
    if (!attachProofOnly && ['ACCEPTED', 'IN_PROGRESS', 'PROMISED'].includes(oldStatus)) {
      nextStatus = promisedDate ? 'PROMISED' : (oldStatus === 'ACCEPTED' ? 'IN_PROGRESS' : oldStatus);
    }

    const patch = {};
    if (!attachProofOnly) {
      patch.last_contacted_at = now;
      patch.last_contact_note = '[' + channel + '] ' + noteText.slice(0, 260);
      patch.follow_up_count = Number(slip.follow_up_count || 0) + 1;
      patch.slip_status = nextStatus;
      if (promisedDate) patch.promised_payment_date = promisedDate;
      if (nextFollowUp) patch.next_follow_up_at = nextFollowUp;
      else if (promisedDate && !slip.next_follow_up_at) patch.next_follow_up_at = promisedDate;
    }

    const primaryProof = proof.url ? proof : (extraProofs[0] || { fileId: '', url: '' });
    const setPrimary = input.set_as_primary_proof === true || input.set_as_primary_proof === 'true';
    if (primaryProof.url && (!slip.proof_url || setPrimary)) {
      patch.proof_file_id = primaryProof.fileId;
      patch.proof_url = primaryProof.url;
    }

    const updated = Object.keys(patch).length
      ? MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, patch, principal.userId,
          (attachProofOnly ? 'Đính kèm ảnh chứng từ phiếu #' : 'Cập nhật theo dõi phiếu #') + slip.slip_code).data
      : slip;

    const eventsToWrite = [];
    if (!attachProofOnly || proof.url) {
      eventsToWrite.push({
        handover_batch_id: slip.handover_batch_id,
        handover_slip_id: slipId,
        event_type: promisedDate ? 'PROMISE_SET' : 'FOLLOW_UP',
        contact_channel: channel,
        promised_date: promisedDate,
        next_follow_up_at: patch.next_follow_up_at || '',
        proof_file_id: proof.fileId,
        proof_url: proof.url,
        old_status: oldStatus,
        new_status: nextStatus,
        note: noteText
      });
    }
    extraProofs.forEach((ep, idx) => {
      eventsToWrite.push({
        handover_batch_id: slip.handover_batch_id,
        handover_slip_id: slipId,
        event_type: 'FOLLOW_UP',
        contact_channel: 'NOTE',
        proof_file_id: ep.fileId,
        proof_url: ep.url,
        old_status: nextStatus,
        new_status: nextStatus,
        note: ep.note || (noteText + (extraProofs.length > 1 ? ' (#' + (idx + (proof.url ? 2 : 1)) + ')' : ''))
      });
    });
    if (eventsToWrite.length) mnDebtHandoverAppendEventsUnlocked_(eventsToWrite, principal.userId);

    return {
      success: true,
      handoverSlipId: slipId,
      status: updated.slip_status,
      followUpCount: Number(updated.follow_up_count || 0),
      promisedPaymentDate: updated.promised_payment_date || '',
      nextFollowUpAt: updated.next_follow_up_at || '',
      proofUrl: updated.proof_url || '',
      proofFileId: updated.proof_file_id || '',
      attachedProofCount: (proof.url ? 1 : 0) + extraProofs.length
    };
  });
}

/**
 * Sales reports money collected from a customer (full or partial) with optional Drive proof.
 * Automatically creates a PENDING Receipt when the slip links to an active internal Customer.
 * Does NOT reduce CustomerLedger until Accountant/Admin confirms via mnDebtHandoverConfirmCollection_.
 */
function mnDebtHandoverSubmitCollection_(input, principal) {
  mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.COLLECT');
  input = input || {};
  const slipId = mnCatalogText_(input.handover_slip_id || input.handoverSlipId, 'phiếu công nợ');
  const amount = mnFinanceMoney_(input.amount, 'Số tiền báo thu', false);
  const method = mnCatalogText_(input.payment_method || input.paymentMethod || 'CASH', 'phương thức thanh toán').toUpperCase();
  mnAssert_(['CASH', 'BANK_TRANSFER', 'CARD', 'E_WALLET', 'OTHER'].includes(method), 'Phương thức thanh toán không hợp lệ.');

  const idemKey = mnCatalogText_(input.idempotency_key || ('DHC-' + slipId.slice(-10) + '-' + amount), 'idempotency_key');
  mnAssert_(idemKey.length >= 8 && idemKey.length <= 128, 'idempotency_key phải dài 8–128 ký tự.');

  const txRef = String(input.transaction_reference || input.transactionReference || '').trim();
  const noteText = String(input.note || '').trim();

  return MN_DB.withLock(() => {
    mnDebtHandoverEnsureTablesUnlocked_();
    const slip = MN_DB.byId('DebtHandoverSlips', slipId);
    mnDebtHandoverAssertSlipAccess_(principal, slip);
    const batch = MN_DB.byId('DebtHandoverBatches', slip.handover_batch_id);

    const proof = mnDebtHandoverResolveProof_(input.proof_file_id || input.proofFileId, input.proof_url || input.proofUrl);
    const expectedReceiptId = 'RCT-' + mnOrderHash_({ key: idemKey, slipId: slipId }).slice(0, 28).toUpperCase();

    // Idempotent replay check
    if (String(slip.slip_status) === 'COLLECTION_SUBMITTED' &&
        Number(slip.pending_collection_amount) === amount &&
        String(slip.pending_payment_method) === method &&
        (!slip.pending_receipt_id || String(slip.pending_receipt_id) === expectedReceiptId)) {
      return {
        success: true,
        recovered: true,
        handoverSlipId: slipId,
        pendingAmount: amount,
        pendingReceiptId: slip.pending_receipt_id || '',
        status: 'COLLECTION_SUBMITTED'
      };
    }

    mnAssert_(
      ['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(String(slip.slip_status)),
      'Phiếu phải ở trạng thái đã nhận / đang theo dõi (và không có khoản thu chờ duyệt trước đó).'
    );
    mnAssert_(
      Number(slip.pending_collection_amount || 0) === 0,
      'Phiếu đang có khoản thu chờ Kế toán xác nhận; vui lòng đợi duyệt trước khi nộp đợt tiếp theo.'
    );
    const remaining = Number(slip.remaining_amount || 0);
    mnAssert_(amount <= remaining, 'Số tiền báo thu (' + amount + ') vượt số còn phải thu (' + remaining + ').');

    let receiptId = '';
    const linkedCustomer = slip.customer_id ? MN_DB.byId('Customers', slip.customer_id) : null;
    if (linkedCustomer && String(linkedCustomer.status) === 'ACTIVE') {
      const existingRct = MN_DB.byId('Receipts', expectedReceiptId);
      if (existingRct) {
        receiptId = existingRct.receipt_id;
      } else {
        const rctCode = 'PT-' + expectedReceiptId.slice(-12);
        MN_DB.insertUnlocked_('Receipts', {
          receipt_id: expectedReceiptId,
          receipt_code: rctCode,
          customer_id: String(linkedCustomer.customer_id),
          received_by: principal.userId,
          received_at: mnNow_(),
          payment_method: method,
          amount: amount,
          transaction_reference: txRef,
          receipt_status: 'PENDING',
          notes: 'Sale nộp thu phiếu nợ #' + slip.slip_code + (batch ? ' (' + batch.batch_code + ')' : '') + (noteText ? ' · ' + noteText : '')
        }, principal.userId);
        receiptId = expectedReceiptId;
      }
    }

    const oldStatus = slip.slip_status;
    const patch = {
      pending_collection_amount: amount,
      pending_receipt_id: receiptId,
      pending_payment_method: method,
      pending_transaction_ref: txRef,
      slip_status: 'COLLECTION_SUBMITTED',
      last_contacted_at: mnNow_(),
      last_contact_note: '[THU TIỀN] Báo thu ' + amount.toLocaleString('vi-VN') + 'đ (' + method + ')' + (noteText ? ' · ' + noteText : '')
    };
    if (proof.fileId) patch.proof_file_id = proof.fileId;
    if (proof.url) patch.proof_url = proof.url;

    MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, patch, principal.userId, 'Sale báo thu tiền phiếu #' + slip.slip_code);

    mnDebtHandoverAppendEventsUnlocked_([{
      handover_batch_id: slip.handover_batch_id,
      handover_slip_id: slipId,
      event_type: 'COLLECTION_SUBMITTED',
      contact_channel: method,
      amount: amount,
      proof_file_id: proof.fileId,
      proof_url: proof.url,
      receipt_id: receiptId,
      old_status: oldStatus,
      new_status: 'COLLECTION_SUBMITTED',
      note: 'Báo thu ' + amount.toLocaleString('vi-VN') + 'đ · ' + method + (txRef ? ' · Ref: ' + txRef : '') + (noteText ? ' · ' + noteText : '')
    }], principal.userId);

    const notifyTargets = [batch ? batch.handed_over_by : '']
      .concat(mnDebtHandoverGetActiveRoleUsers_(['ACCOUNTANT', 'ADMIN']).map(u => u.userId));
    mnDebtHandoverNotifyUnlocked_(
      notifyTargets,
      'DEBT_COLLECTION_SUBMITTED',
      'Sale nộp tiền thu nợ #' + slip.slip_code,
      (principal.fullName || 'Sale') + ' báo thu ' + amount.toLocaleString('vi-VN') + 'đ (' + method + ') cho khách ' +
      slip.customer_name + ' (phiếu #' + slip.slip_code + '). Vui lòng kiểm tra và xác nhận tiền về.',
      'DebtHandoverSlips',
      slipId,
      principal.userId
    );

    return {
      success: true,
      handoverSlipId: slipId,
      pendingAmount: amount,
      pendingReceiptId: receiptId,
      status: 'COLLECTION_SUBMITTED',
      proofUrl: proof.url || slip.proof_url || ''
    };
  });
}

/**
 * Accountant / Admin confirms or rejects a Sales-submitted debt collection.
 * On CONFIRM: confirms linked Receipt, allocates to linked SalesOrder, posts CustomerLedger CREDIT,
 * updates order paid_amount_cache/payment_status, settles/updates slip & batch atomically.
 */
function mnDebtHandoverConfirmCollection_(input, principal) {
  mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.RECONCILE');
  mnAssert_(mnDebtHandoverIsManager_(principal), 'Chỉ Admin/Kế toán được xác nhận tiền Sale nộp thu nợ.', 'FORBIDDEN');
  input = input || {};

  const slipId = mnCatalogText_(input.handover_slip_id || input.handoverSlipId, 'phiếu công nợ');
  const decision = mnCatalogText_(input.decision || 'CONFIRM', 'quyết định xác nhận').toUpperCase();
  mnAssert_(['CONFIRM', 'REJECT'].includes(decision), 'Quyết định phải là CONFIRM hoặc REJECT.');
  const reason = String(input.reason || input.note || '').trim();
  if (decision === 'REJECT') mnAssert_(reason, 'Từ chối khoản thu phải ghi lý do cụ thể.');

  return MN_DB.withLock(() => {
    mnDebtHandoverEnsureTablesUnlocked_();
    const slip = MN_DB.byId('DebtHandoverSlips', slipId);
    mnAssert_(slip, 'Không tìm thấy phiếu bàn giao công nợ.');
    mnAssert_(
      String(slip.slip_status) === 'COLLECTION_SUBMITTED' && Number(slip.pending_collection_amount || 0) > 0,
      'Phiếu không có khoản thu nào đang chờ Kế toán xác nhận.'
    );

    const now = mnNow_();
    const pendingAmt = Number(slip.pending_collection_amount || 0);
    const pendingReceiptId = String(slip.pending_receipt_id || '');

    if (decision === 'REJECT') {
      if (pendingReceiptId) {
        const rct = MN_DB.byId('Receipts', pendingReceiptId);
        if (rct && String(rct.receipt_status) === 'PENDING') {
          MN_DB.updateUnlocked_('Receipts', pendingReceiptId, {
            receipt_status: 'CANCELLED',
            notes: [rct.notes, 'Từ chối đối chiếu thu nợ: ' + reason].filter(Boolean).join(' · ')
          }, principal.userId, reason);
        }
      }
      const nextStatus = Number(slip.collected_amount || 0) > 0 ? 'PARTIAL_COLLECTED' : 'IN_PROGRESS';
      MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, {
        pending_collection_amount: 0,
        pending_receipt_id: '',
        pending_payment_method: '',
        pending_transaction_ref: '',
        slip_status: nextStatus
      }, principal.userId, 'Từ chối khoản thu phiếu #' + slip.slip_code + ': ' + reason);

      mnDebtHandoverAppendEventsUnlocked_([{
        handover_batch_id: slip.handover_batch_id,
        handover_slip_id: slipId,
        event_type: 'COLLECTION_REJECTED',
        contact_channel: 'SYSTEM',
        amount: pendingAmt,
        receipt_id: pendingReceiptId,
        old_status: 'COLLECTION_SUBMITTED',
        new_status: nextStatus,
        note: 'Kế toán từ chối khoản thu ' + pendingAmt.toLocaleString('vi-VN') + 'đ: ' + reason
      }], principal.userId);

      const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(slip.handover_batch_id, principal.userId, 'Rejected collection on ' + slip.slip_code);
      mnDebtHandoverNotifyUnlocked_(
        [slip.assigned_sales_user_id],
        'DEBT_COLLECTION_REJECTED',
        'Khoản thu phiếu #' + slip.slip_code + ' bị từ chối',
        'Kế toán từ chối xác nhận ' + pendingAmt.toLocaleString('vi-VN') + 'đ phiếu #' + slip.slip_code + ': ' + reason,
        'DebtHandoverSlips',
        slipId,
        principal.userId
      );

      return {
        success: true,
        decision: 'REJECT',
        handoverSlipId: slipId,
        status: nextStatus,
        batchStatus: updatedBatch ? updatedBatch.batch_status : ''
      };
    }

    // CONFIRM collection
    let allocatedToOrder = false;
    let allocationId = '';
    if (pendingReceiptId) {
      const rct = MN_DB.byId('Receipts', pendingReceiptId);
      if (rct) {
        if (String(rct.receipt_status) === 'PENDING') {
          MN_DB.updateUnlocked_('Receipts', pendingReceiptId, { receipt_status: 'CONFIRMED' },
            principal.userId, reason || ('Xác nhận thu phiếu nợ #' + slip.slip_code));
          const evId = pendingReceiptId + ':CONFIRMED';
          if (!MN_DB.byId('PaymentEvents', evId)) {
            MN_DB.insertUnlocked_('PaymentEvents', {
              payment_event_id: evId,
              receipt_id: pendingReceiptId,
              event_type: 'CONFIRMED',
              amount_change: Number(rct.amount),
              old_value_json: JSON.stringify({ receipt_status: 'PENDING' }),
              new_value_json: JSON.stringify({ receipt_status: 'CONFIRMED' }),
              event_at: now,
              event_by: principal.userId,
              reason: reason || ('Xác nhận thu nợ phiếu #' + slip.slip_code)
            }, principal.userId);
          }
        }

        // Auto-allocate confirmed receipt to linked SalesOrder when eligible
        if (slip.sales_order_id) {
          const order = MN_DB.byId('SalesOrders', slip.sales_order_id);
          if (order &&
              String(order.customer_id) === String(rct.customer_id) &&
              !['DRAFT', 'CANCELLED'].includes(String(order.fulfillment_status))) {
            const receiptAllocated = MN_DB.all('ReceiptAllocations')
              .filter(a => String(a.receipt_id) === pendingReceiptId && String(a.status) !== 'REVERSED')
              .reduce((sum, a) => sum + Number(a.allocated_amount || 0), 0);
            const orderAllocated = MN_DB.all('ReceiptAllocations')
              .filter(a => String(a.sales_order_id) === String(order.sales_order_id) && String(a.status) !== 'REVERSED')
              .reduce((sum, a) => sum + Number(a.allocated_amount || 0), 0);
            const receiptAvail = Math.max(0, Number(rct.amount) - receiptAllocated);
            const orderAvail = Math.max(0, Number(order.grand_total) - orderAllocated);
            const allocAmt = Math.min(pendingAmt, receiptAvail, orderAvail);
            if (allocAmt > 0) {
              allocationId = 'RCA-' + mnOrderHash_({
                receipt_id: pendingReceiptId,
                order_id: order.sales_order_id,
                key: 'DH-CONFIRM:' + slipId + ':' + pendingReceiptId
              }).slice(0, 28).toUpperCase();
              if (!MN_DB.byId('ReceiptAllocations', allocationId)) {
                MN_DB.insertUnlocked_('ReceiptAllocations', {
                  receipt_allocation_id: allocationId,
                  receipt_id: pendingReceiptId,
                  sales_order_id: order.sales_order_id,
                  allocated_amount: allocAmt,
                  allocated_at: now,
                  allocated_by: principal.userId,
                  status: 'ACTIVE'
                }, principal.userId);
              }
              const ledgerId = 'RECEIPT:' + allocationId + ':CREDIT';
              if (!MN_DB.byId('CustomerLedger', ledgerId)) {
                MN_DB.insertUnlocked_('CustomerLedger', {
                  customer_ledger_id: ledgerId,
                  customer_id: order.customer_id,
                  sales_order_id: order.sales_order_id,
                  receipt_id: pendingReceiptId,
                  entry_type: 'CREDIT',
                  amount: allocAmt,
                  balance_effect: -allocAmt,
                  entry_at: now,
                  reference_type: 'RECEIPT_ALLOCATION',
                  reference_id: allocationId,
                  description: 'Phân bổ thu nợ bàn giao ' + rct.receipt_code + ' (phiếu #' + slip.slip_code + ')',
                  created_by: principal.userId
                }, principal.userId);
              }
              const nextPaid = orderAllocated + allocAmt;
              MN_DB.updateUnlocked_('SalesOrders', order.sales_order_id, {
                paid_amount_cache: nextPaid,
                payment_status: nextPaid >= Number(order.grand_total) ? 'PAID' : (nextPaid > 0 ? 'PARTIAL' : 'UNPAID')
              }, principal.userId, 'Auto-allocate confirmed debt handover collection ' + slip.slip_code);
              allocatedToOrder = true;
            }
          }
        }
      }
    }

    const nextCollected = Math.min(Number(slip.actual_amount || 0), Number(slip.collected_amount || 0) + pendingAmt);
    const nextRemaining = Math.max(0, Number(slip.actual_amount || 0) - nextCollected);
    const nextStatus = nextRemaining === 0 ? 'SETTLED' : 'PARTIAL_COLLECTED';

    MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, {
      collected_amount: nextCollected,
      pending_collection_amount: 0,
      remaining_amount: nextRemaining,
      pending_receipt_id: '',
      pending_payment_method: '',
      pending_transaction_ref: '',
      slip_status: nextStatus,
      reconciled_at: now,
      reconciled_by: principal.userId
    }, principal.userId, reason || ('Xác nhận thu ' + pendingAmt + ' phiếu #' + slip.slip_code));

    mnDebtHandoverAppendEventsUnlocked_([{
      handover_batch_id: slip.handover_batch_id,
      handover_slip_id: slipId,
      event_type: 'COLLECTION_CONFIRMED',
      contact_channel: 'SYSTEM',
      amount: pendingAmt,
      receipt_id: pendingReceiptId,
      old_status: 'COLLECTION_SUBMITTED',
      new_status: nextStatus,
      note: 'Kế toán xác nhận đã nhận ' + pendingAmt.toLocaleString('vi-VN') + 'đ' +
        (allocatedToOrder ? ' (đã phân bổ đơn & ghi sổ công nợ)' : '') +
        (reason ? ' · ' + reason : '')
    }], principal.userId);

    const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(slip.handover_batch_id, principal.userId, 'Confirmed collection on ' + slip.slip_code);

    mnDebtHandoverNotifyUnlocked_(
      [slip.assigned_sales_user_id],
      'DEBT_COLLECTION_CONFIRMED',
      'Đã xác nhận thu nợ phiếu #' + slip.slip_code,
      'Kế toán đã xác nhận khoản thu ' + pendingAmt.toLocaleString('vi-VN') + 'đ cho phiếu #' + slip.slip_code +
      (nextRemaining === 0 ? ' — ĐÃ TẤT TOÁN.' : ' — Còn lại ' + nextRemaining.toLocaleString('vi-VN') + 'đ.'),
      'DebtHandoverSlips',
      slipId,
      principal.userId
    );

    return {
      success: true,
      decision: 'CONFIRM',
      handoverSlipId: slipId,
      confirmedAmount: pendingAmt,
      collectedAmount: nextCollected,
      remainingAmount: nextRemaining,
      status: nextStatus,
      allocatedToOrder: allocatedToOrder,
      allocationId: allocationId,
      batchStatus: updatedBatch ? updatedBatch.batch_status : ''
    };
  });
}

/**
 * Accountant / Admin reconciles discrepancy (adjust actual_amount), returns slip, or cancels slip.
 */
function mnDebtHandoverReconcileSlip_(input, principal) {
  mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.RECONCILE');
  mnAssert_(mnDebtHandoverIsManager_(principal), 'Chỉ Admin/Kế toán được đối soát hoặc thu hồi phiếu công nợ.', 'FORBIDDEN');
  input = input || {};

  const slipId = mnCatalogText_(input.handover_slip_id || input.handoverSlipId, 'phiếu công nợ');
  const mode = String(input.mode || 'ADJUST').trim().toUpperCase();
  mnAssert_(['ADJUST', 'RETURN', 'CANCEL'].includes(mode), 'Chế độ xử lý phải là ADJUST, RETURN hoặc CANCEL.');
  const reason = String(input.reason || input.discrepancy_reason || '').trim();

  return MN_DB.withLock(() => {
    mnDebtHandoverEnsureTablesUnlocked_();
    const slip = MN_DB.byId('DebtHandoverSlips', slipId);
    mnAssert_(slip, 'Không tìm thấy phiếu bàn giao công nợ.');
    mnAssert_(Number(slip.pending_collection_amount || 0) === 0,
      'Phiếu đang có khoản thu chờ xác nhận; cần duyệt hoặc từ chối khoản thu trước.');

    const now = mnNow_();
    const oldStatus = String(slip.slip_status);

    if (mode === 'RETURN') {
      mnAssert_(reason, 'Thu hồi phiếu về Kế toán bắt buộc ghi lý do.');
      mnAssert_(!['SETTLED', 'RETURNED', 'CANCELLED'].includes(oldStatus), 'Phiếu đã đóng, không thể thu hồi.');
      MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, {
        slip_status: 'RETURNED',
        reconciled_at: now,
        reconciled_by: principal.userId,
        notes: [slip.notes, 'Thu hồi: ' + reason].filter(Boolean).join(' · ')
      }, principal.userId, 'Thu hồi phiếu #' + slip.slip_code + ': ' + reason);

      mnDebtHandoverAppendEventsUnlocked_([{
        handover_batch_id: slip.handover_batch_id,
        handover_slip_id: slipId,
        event_type: 'RETURNED',
        contact_channel: 'SYSTEM',
        amount: Number(slip.remaining_amount || 0),
        old_status: oldStatus,
        new_status: 'RETURNED',
        note: 'Thu hồi phiếu về Kế toán: ' + reason
      }], principal.userId);

      const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(slip.handover_batch_id, principal.userId, 'Returned slip ' + slip.slip_code);
      mnDebtHandoverNotifyUnlocked_(
        [slip.assigned_sales_user_id],
        'DEBT_SLIP_RETURNED',
        'Thu hồi phiếu công nợ #' + slip.slip_code,
        'Kế toán đã thu hồi phiếu #' + slip.slip_code + ' (' + slip.customer_name + '): ' + reason,
        'DebtHandoverSlips',
        slipId,
        principal.userId
      );
      return { success: true, mode: 'RETURN', handoverSlipId: slipId, status: 'RETURNED', batchStatus: updatedBatch ? updatedBatch.batch_status : '' };
    }

    if (mode === 'CANCEL') {
      mnAssert_(reason, 'Hủy phiếu bàn giao bắt buộc ghi lý do.');
      mnAssert_(Number(slip.collected_amount || 0) === 0, 'Phiếu đã có tiền thu được xác nhận, không thể hủy; hãy dùng Thu hồi.');
      MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, {
        slip_status: 'CANCELLED',
        reconciled_at: now,
        reconciled_by: principal.userId,
        notes: [slip.notes, 'Hủy: ' + reason].filter(Boolean).join(' · ')
      }, principal.userId, 'Hủy phiếu #' + slip.slip_code + ': ' + reason);

      mnDebtHandoverAppendEventsUnlocked_([{
        handover_batch_id: slip.handover_batch_id,
        handover_slip_id: slipId,
        event_type: 'CANCELLED',
        contact_channel: 'SYSTEM',
        amount: Number(slip.assigned_amount || 0),
        old_status: oldStatus,
        new_status: 'CANCELLED',
        note: 'Hủy phiếu bàn giao: ' + reason
      }], principal.userId);

      const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(slip.handover_batch_id, principal.userId, 'Cancelled slip ' + slip.slip_code);
      return { success: true, mode: 'CANCEL', handoverSlipId: slipId, status: 'CANCELLED', batchStatus: updatedBatch ? updatedBatch.batch_status : '' };
    }

    // ADJUST / Reconcile actual_amount
    mnAssert_(!['RETURNED', 'CANCELLED'].includes(oldStatus), 'Không thể đối soát phiếu đã thu hồi hoặc đã hủy.');
    const assignedAmt = Number(slip.assigned_amount || 0);
    const collectedAmt = Number(slip.collected_amount || 0);
    const actualAmt = input.actual_amount !== undefined && input.actual_amount !== ''
      ? mnFinanceMoney_(input.actual_amount, 'Số tiền thực tế sau đối soát', true)
      : assignedAmt;
    mnAssert_(actualAmt >= collectedAmt, 'Số tiền thực tế (' + actualAmt + ') không được nhỏ hơn số đã thu (' + collectedAmt + ').');

    const diff = actualAmt - assignedAmt;
    if (diff !== 0) mnAssert_(reason, 'Điều chỉnh lệch số tiền phải ghi rõ lý do đối soát.');
    const proof = mnDebtHandoverResolveProof_(input.proof_file_id || input.proofFileId, input.proof_url || input.proofUrl);
    const nextRemaining = Math.max(0, actualAmt - collectedAmt);
    const nextReconcile = diff !== 0 ? 'ADJUSTED' : 'MATCHED';
    const nextStatus = nextRemaining === 0
      ? 'SETTLED'
      : (collectedAmt > 0 ? 'PARTIAL_COLLECTED' : (slip.accepted_at ? 'IN_PROGRESS' : 'ACCEPTED'));

    const patch = {
      actual_amount: actualAmt,
      discrepancy_amount: diff,
      remaining_amount: nextRemaining,
      reconcile_status: nextReconcile,
      discrepancy_reason: reason || (diff === 0 ? '' : slip.discrepancy_reason || ''),
      slip_status: nextStatus,
      reconciled_at: now,
      reconciled_by: principal.userId,
      accepted_at: slip.accepted_at || now,
      accepted_by: slip.accepted_by || principal.userId
    };
    if (proof.fileId) patch.proof_file_id = proof.fileId;
    if (proof.url) patch.proof_url = proof.url;

    MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, patch, principal.userId, 'Đối soát phiếu #' + slip.slip_code);

    mnDebtHandoverAppendEventsUnlocked_([{
      handover_batch_id: slip.handover_batch_id,
      handover_slip_id: slipId,
      event_type: 'RECONCILED',
      contact_channel: 'SYSTEM',
      amount: actualAmt,
      proof_file_id: proof.fileId,
      proof_url: proof.url,
      old_status: oldStatus,
      new_status: nextStatus,
      note: 'Đối soát: giao ' + assignedAmt.toLocaleString('vi-VN') + 'đ → thực tế ' + actualAmt.toLocaleString('vi-VN') +
        'đ (lệch ' + (diff > 0 ? '+' : '') + diff.toLocaleString('vi-VN') + 'đ)' + (reason ? ' · ' + reason : '')
    }], principal.userId);

    const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(slip.handover_batch_id, principal.userId, 'Reconciled slip ' + slip.slip_code);

    mnDebtHandoverNotifyUnlocked_(
      [slip.assigned_sales_user_id],
      'DEBT_SLIP_RECONCILED',
      'Đã đối soát phiếu nợ #' + slip.slip_code,
      'Kế toán đã chốt số tiền thực tế phiếu #' + slip.slip_code + ': ' + actualAmt.toLocaleString('vi-VN') +
      'đ (còn phải thu ' + nextRemaining.toLocaleString('vi-VN') + 'đ).' + (reason ? ' Lý do: ' + reason : ''),
      'DebtHandoverSlips',
      slipId,
      principal.userId
    );

    return {
      success: true,
      mode: 'ADJUST',
      handoverSlipId: slipId,
      assignedAmount: assignedAmt,
      actualAmount: actualAmt,
      discrepancyAmount: diff,
      remainingAmount: nextRemaining,
      reconcileStatus: nextReconcile,
      status: nextStatus,
      batchStatus: updatedBatch ? updatedBatch.batch_status : ''
    };
  });
}

/**
 * Batch-level & transfer operations for Admin / Accountant:
 * REASSIGN_SALES, CANCEL_BATCH, UPDATE_DUE_DATE.
 */
function mnDebtHandoverManageBatch_(input, principal) {
  mnAuthzRequirePermission_(principal, 'DEBT_HANDOVER.MANAGE');
  mnAssert_(mnDebtHandoverIsManager_(principal), 'Chỉ Admin/Kế toán được điều phối đợt bàn giao công nợ.', 'FORBIDDEN');
  input = input || {};
  const action = mnCatalogText_(input.action, 'hành động quản lý đợt bàn giao').toUpperCase();
  mnAssert_(['REASSIGN_SALES', 'CANCEL_BATCH', 'UPDATE_DUE_DATE'].includes(action),
    'Hành động phải là REASSIGN_SALES, CANCEL_BATCH hoặc UPDATE_DUE_DATE.');

  return MN_DB.withLock(() => {
    mnDebtHandoverEnsureTablesUnlocked_();
    const batchId = mnCatalogText_(input.handover_batch_id || input.handoverBatchId, 'đợt bàn giao');
    const batch = MN_DB.byId('DebtHandoverBatches', batchId);
    mnAssert_(batch, 'Không tìm thấy đợt bàn giao công nợ.');

    if (action === 'UPDATE_DUE_DATE') {
      const nextDue = mnDebtHandoverNormalizeDate_(input.due_date || input.dueDate, 'hạn thu mới', true);
      const slipId = String(input.handover_slip_id || input.handoverSlipId || '').trim();
      const noteText = String(input.notes || input.reason || '').trim();
      if (slipId) {
        const slip = MN_DB.byId('DebtHandoverSlips', slipId);
        mnAssert_(slip && String(slip.handover_batch_id) === batchId, 'Phiếu không thuộc đợt bàn giao này.');
        MN_DB.updateUnlocked_('DebtHandoverSlips', slipId, {
          due_date: nextDue,
          notes: noteText ? [slip.notes, noteText].filter(Boolean).join(' · ') : slip.notes
        }, principal.userId, 'Cập nhật hạn thu phiếu #' + slip.slip_code);
        mnDebtHandoverAppendEventsUnlocked_([{
          handover_batch_id: batchId,
          handover_slip_id: slipId,
          event_type: 'FOLLOW_UP',
          contact_channel: 'SYSTEM',
          promised_date: nextDue,
          old_status: slip.slip_status,
          new_status: slip.slip_status,
          note: 'Cập nhật hạn thu phiếu #' + slip.slip_code + ' → ' + nextDue + (noteText ? ' · ' + noteText : '')
        }], principal.userId);
        return { success: true, action: action, handoverSlipId: slipId, dueDate: nextDue };
      }
      MN_DB.updateUnlocked_('DebtHandoverBatches', batchId, {
        due_date: nextDue,
        notes: noteText ? [batch.notes, noteText].filter(Boolean).join(' · ') : batch.notes
      }, principal.userId, 'Cập nhật hạn thu đợt ' + batch.batch_code);
      const applyToOpenSlips = input.apply_to_open_slips !== false && input.apply_to_open_slips !== 'false';
      let updatedSlipsCount = 0;
      if (applyToOpenSlips) {
        const openSlips = MN_DB.all('DebtHandoverSlips').filter(s =>
          String(s.handover_batch_id) === batchId &&
          MN_DEBT_HANDOVER_OPEN_SLIP_STATUSES.includes(String(s.slip_status))
        );
        if (openSlips.length) {
          MN_DB.batchUpdateUnlocked_(
            'DebtHandoverSlips',
            openSlips.map(s => ({ id: s.handover_slip_id, changes: { due_date: nextDue } })),
            principal.userId,
            'Cập nhật hạn thu theo đợt ' + batch.batch_code
          );
          updatedSlipsCount = openSlips.length;
        }
      }
      mnDebtHandoverAppendEventsUnlocked_([{
        handover_batch_id: batchId,
        handover_slip_id: '',
        event_type: 'FOLLOW_UP',
        contact_channel: 'SYSTEM',
        promised_date: nextDue,
        old_status: batch.batch_status,
        new_status: batch.batch_status,
        note: 'Cập nhật hạn thu đợt ' + batch.batch_code + ' → ' + nextDue +
          (updatedSlipsCount ? ' (áp dụng ' + updatedSlipsCount + ' phiếu đang mở)' : '') +
          (noteText ? ' · ' + noteText : '')
      }], principal.userId);
      return { success: true, action: action, handoverBatchId: batchId, dueDate: nextDue, updatedSlipsCount: updatedSlipsCount };
    }

    if (action === 'CANCEL_BATCH') {
      const reason = mnCatalogText_(input.reason, 'lý do hủy đợt bàn giao');
      mnAssert_(String(batch.batch_status) !== 'CANCELLED', 'Đợt bàn giao đã bị hủy trước đó.');
      const slips = MN_DB.all('DebtHandoverSlips').filter(s => String(s.handover_batch_id) === batchId);
      const hasMoney = slips.some(s => Number(s.collected_amount || 0) > 0 || Number(s.pending_collection_amount || 0) > 0);
      mnAssert_(!hasMoney, 'Đợt bàn giao đã có phát sinh thu tiền, không thể hủy toàn đợt.');

      if (slips.length) {
        MN_DB.batchUpdateUnlocked_(
          'DebtHandoverSlips',
          slips.filter(s => String(s.slip_status) !== 'CANCELLED').map(s => ({
            id: s.handover_slip_id,
            changes: { slip_status: 'CANCELLED' }
          })),
          principal.userId,
          'Hủy đợt bàn giao: ' + reason
        );
      }
      const updated = mnDebtHandoverRecalcBatchUnlocked_(batchId, principal.userId, 'Cancel batch: ' + reason);
      mnDebtHandoverAppendEventsUnlocked_([{
        handover_batch_id: batchId,
        handover_slip_id: '',
        event_type: 'CANCELLED',
        contact_channel: 'SYSTEM',
        old_status: batch.batch_status,
        new_status: 'CANCELLED',
        note: 'Hủy toàn bộ đợt bàn giao ' + batch.batch_code + ': ' + reason
      }], principal.userId);
      mnDebtHandoverNotifyUnlocked_(
        [batch.assigned_sales_user_id],
        'DEBT_HANDOVER_CANCELLED',
        'Đã hủy đợt bàn giao công nợ ' + batch.batch_code,
        'Đợt bàn giao ' + batch.batch_code + ' đã bị hủy. Lý do: ' + reason,
        'DebtHandoverBatches',
        batchId,
        principal.userId
      );
      return { success: true, action: action, handoverBatchId: batchId, batchStatus: updated ? updated.batch_status : 'CANCELLED' };
    }

    // REASSIGN_SALES
    const newSalesId = mnCatalogText_(input.new_sales_user_id || input.assigned_sales_user_id, 'nhân sự Sale nhận chuyển giao');
    const reason = mnCatalogText_(input.reason, 'lý do chuyển giao phiếu công nợ');
    const newSales = MN_DB.byId('Users', newSalesId);
    mnAssert_(newSales && String(newSales.status) === 'ACTIVE', 'Nhân sự Sale mới không tồn tại hoặc đang khóa.');
    const targetRoles = mnAuthzGetUserActiveRoleCodes_(newSalesId);
    mnAssert_(targetRoles.includes('SALES') || targetRoles.includes('ADMIN'), 'Người nhận chuyển giao phải có vai trò SALES (hoặc ADMIN).');

    const singleSlipId = String(input.handover_slip_id || input.handoverSlipId || '').trim();
    const requireReaccept = input.require_reaccept !== false && input.require_reaccept !== 'false';
    const allBatchSlips = MN_DB.all('DebtHandoverSlips').filter(s => String(s.handover_batch_id) === batchId);

    const targetSlips = singleSlipId
      ? allBatchSlips.filter(s => String(s.handover_slip_id) === singleSlipId)
      : allBatchSlips.filter(s => !['SETTLED', 'RETURNED', 'CANCELLED'].includes(String(s.slip_status)));

    mnAssert_(targetSlips.length > 0, 'Không có phiếu công nợ đang mở nào để chuyển giao.');
    mnAssert_(
      !targetSlips.some(s => Number(s.pending_collection_amount || 0) > 0),
      'Có phiếu đang chờ Kế toán xác nhận thu tiền; vui lòng xử lý trước khi chuyển Sale.'
    );

    const oldSalesIds = Array.from(new Set(targetSlips.map(s => String(s.assigned_sales_user_id))));
    const updates = targetSlips.map(s => {
      const ch = { assigned_sales_user_id: newSalesId };
      if (requireReaccept && !['PARTIAL_COLLECTED', 'DISPUTED'].includes(String(s.slip_status))) {
        ch.slip_status = 'PENDING_ACCEPT';
        ch.accepted_at = '';
        ch.accepted_by = '';
      }
      return { id: s.handover_slip_id, changes: ch };
    });
    MN_DB.batchUpdateUnlocked_('DebtHandoverSlips', updates, principal.userId, 'Chuyển Sale công nợ: ' + reason);

    if (!singleSlipId) {
      MN_DB.updateUnlocked_('DebtHandoverBatches', batchId, { assigned_sales_user_id: newSalesId },
        principal.userId, 'Chuyển phụ trách đợt ' + batch.batch_code + ': ' + reason);
    }
    const updatedBatch = mnDebtHandoverRecalcBatchUnlocked_(batchId, principal.userId, 'Reassign sales');

    mnDebtHandoverAppendEventsUnlocked_([{
      handover_batch_id: batchId,
      handover_slip_id: singleSlipId || '',
      event_type: 'REASSIGNED',
      contact_channel: 'SYSTEM',
      amount: targetSlips.reduce((sum, s) => sum + Number(s.remaining_amount || 0), 0),
      old_status: batch.batch_status,
      new_status: updatedBatch ? updatedBatch.batch_status : batch.batch_status,
      note: 'Chuyển ' + targetSlips.length + ' phiếu sang ' + (newSales.full_name || newSales.username) + ' · ' + reason
    }], principal.userId);

    mnDebtHandoverNotifyUnlocked_(
      [newSalesId],
      'DEBT_HANDOVER_REASSIGNED',
      'Nhận chuyển giao ' + targetSlips.length + ' phiếu nợ (' + batch.batch_code + ')',
      'Bạn được chuyển giao ' + targetSlips.length + ' phiếu công nợ trong đợt ' + batch.batch_code + '. Lý do: ' + reason,
      'DebtHandoverBatches',
      batchId,
      principal.userId
    );
    mnDebtHandoverNotifyUnlocked_(
      oldSalesIds.filter(id => id !== newSalesId),
      'DEBT_HANDOVER_REASSIGNED',
      'Đã chuyển giao phiếu công nợ (' + batch.batch_code + ')',
      targetSlips.length + ' phiếu công nợ trong đợt ' + batch.batch_code + ' đã được chuyển sang ' + (newSales.full_name || 'Sale khác') + '. Lý do: ' + reason,
      'DebtHandoverBatches',
      batchId,
      principal.userId
    );

    return {
      success: true,
      action: action,
      handoverBatchId: batchId,
      reassignedCount: targetSlips.length,
      newSalesUserId: newSalesId,
      batchStatus: updatedBatch ? updatedBatch.batch_status : ''
    };
  });
}

function mnDebtHandoverSafeDate_(raw) {
  try { return mnDebtHandoverNormalizeDate_(raw, 'ngày', false); }
  catch (_) { return ''; }
}

function mnDebtHandoverMatchSalesHint_(salesUsers, hint) {
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  const h = norm(hint);
  if (!h) return '';
  const exact = (salesUsers || []).find(u => norm(u.fullName) === h);
  if (exact) return String(exact.userId);
  const wordHit = (salesUsers || []).find(u => {
    const parts = norm(u.fullName).split(/\s+/);
    return parts.includes(h) || norm(u.fullName).includes(h);
  });
  return wordHit ? String(wordHit.userId) : '';
}

/**
 * Hybrid image scanner for debt handover tables & KiotViet mobile order screenshots.
 * Uses Gemini Vision REST API when Script Property `MN_GEMINI_API_KEY` is configured;
 * otherwise cleanly signals `fallbackToClientOcr: true` so the browser runs Tesseract.js.
 */
function mnDebtHandoverScanImage_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  const canScan =
    mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.CREATE') ||
    mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.SELF_CLAIM') ||
    mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.TRACK');
  mnAssert_(canScan, 'Bạn không có quyền quét ảnh bàn giao công nợ.', 'FORBIDDEN');

  input = input || {};
  const b64 = String(input.base64_data || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  mnAssert_(b64.length > 0, 'Dữ liệu ảnh quét không được để trống.');
  mnAssert_(b64.length <= 460000, 'Ảnh quét quá lớn (tối đa ~340KB ảnh nén).');
  const rawMime = String(input.mime_type || 'image/jpeg').toLowerCase();
  const mime = ['image/jpeg', 'image/png', 'image/webp'].includes(rawMime) ? rawMime : 'image/jpeg';

  let apiKey = '';
  let model = 'gemini-2.5-flash';
  try {
    const props = (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties)
      ? PropertiesService.getScriptProperties()
      : null;
    if (props) {
      apiKey = String(props.getProperty('MN_GEMINI_API_KEY') || props.getProperty('GEMINI_API_KEY') || '').trim();
      const customModel = String(props.getProperty('MN_GEMINI_MODEL') || '').trim();
      if (/^[a-z0-9._-]+$/i.test(customModel)) model = customModel;
    }
  } catch (_) {}

  if (!apiKey || typeof UrlFetchApp === 'undefined' || typeof UrlFetchApp.fetch !== 'function') {
    return {
      success: true,
      engine: 'CLIENT_OCR_REQUIRED',
      fallbackToClientOcr: true,
      message: 'Chưa cấu hình MN_GEMINI_API_KEY trên GAS; tự động chuyển sang quét OCR trực tiếp trên trình duyệt.'
    };
  }

  const prompt = [
    'Bạn là trợ lý OCR chính xác tuyệt đối cho chứng từ công nợ Việt Nam (Lotus Glass / KiotViet).',
    'Hãy đọc ảnh và phân loại thành 1 trong 2 dạng:',
    '1) HANDOVER_TABLE: Bảng danh sách Excel/Zalo/giấy (thường gồm các cột: Ngày phiếu | Tên khách | Mã phiếu/số đơn | Số tiền VND | Tên Sale ở dòng đầu | Ngày bàn giao ở dòng đầu). Nếu cột Sale hoặc Ngày bàn giao để trống ở các dòng dưới, tự fill down từ dòng đầu.',
    '2) KIOTVIET_ORDER: Ảnh chụp màn hình chi tiết đơn hàng trên app KiotViet (có mã DH0xxxxx, ngày giờ, tên khách, SĐT, sản phẩm, SKU VTC..., Tổng tiền hàng, Khách cần trả, Khách đã trả, phương thức thanh toán, Người bán).',
    'Trả về DUY NHẤT JSON hợp lệ theo schema:',
    '{"mode":"HANDOVER_TABLE|KIOTVIET_ORDER","sales_name_hint":"","handover_date":"YYYY-MM-DD hoặc rỗng","rows":[{"slip_date":"DD/MM/YYYY","customer_name":"","customer_phone":"","slip_code":"","order_code":"","assigned_amount":0,"paid_amount":0,"payment_method":"","sales_name_hint":"","handover_date":"DD/MM/YYYY","items_summary":"","notes":""}]}',
    'Quy tắc: Giữ nguyên dấu tiếng Việt; assigned_amount là số nguyên VND (không dấu phẩy/chấm); với KIOTVIET_ORDER thì slip_code = order_code (VD DH067158) và assigned_amount lấy từ Khách cần trả (hoặc Tổng tiền hàng).'
  ].join('\n');

  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  let resp;
  try {
    resp = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey },
      muteHttpExceptions: true,
      payload: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mime, data: b64 } }
          ]
        }],
        generationConfig: Object.assign(
          {
            temperature: 0,
            responseMimeType: 'application/json'
          },
          /^gemini-2\.5/i.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}
        )
      })
    });
  } catch (err) {
    return {
      success: true,
      engine: 'CLIENT_OCR_REQUIRED',
      fallbackToClientOcr: true,
      geminiError: String((err && err.message) || 'NETWORK_ERROR').slice(0, 120)
    };
  }

  const code = typeof resp.getResponseCode === 'function' ? Number(resp.getResponseCode()) : 0;
  const rawBody = typeof resp.getContentText === 'function' ? String(resp.getContentText() || '') : '';
  if (code !== 200) {
    return {
      success: true,
      engine: 'CLIENT_OCR_REQUIRED',
      fallbackToClientOcr: true,
      geminiError: 'HTTP_' + code
    };
  }

  let parsed = null;
  try {
    const outer = JSON.parse(rawBody);
    const txt = String(
      (((outer.candidates || [])[0] || {}).content || {}).parts &&
      outer.candidates[0].content.parts[0] &&
      outer.candidates[0].content.parts[0].text || ''
    ).trim();
    const cleanTxt = txt.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '').trim();
    parsed = JSON.parse(cleanTxt);
  } catch (_) {
    return {
      success: true,
      engine: 'CLIENT_OCR_REQUIRED',
      fallbackToClientOcr: true,
      geminiError: 'INVALID_GEMINI_JSON'
    };
  }

  const mode = String((parsed && parsed.mode) || '').toUpperCase() === 'KIOTVIET_ORDER'
    ? 'KIOTVIET_ORDER'
    : 'HANDOVER_TABLE';
  const rawRows = Array.isArray(parsed && parsed.rows) ? parsed.rows : [];
  let salesHint = String((parsed && parsed.sales_name_hint) || '').trim();
  let handoverDate = mnDebtHandoverSafeDate_(parsed && parsed.handover_date);

  // Build customer phone lookup for enrichment
  const custByName = {};
  const phoneByCustId = {};
  MN_DB.all('CustomerContacts').forEach(cc => {
    if (String(cc.status) !== 'ACTIVE' || !cc.phone) return;
    const cid = String(cc.customer_id);
    if (!phoneByCustId[cid] || cc.is_primary === true) phoneByCustId[cid] = String(cc.phone);
  });
  MN_DB.all('Customers').forEach(c => {
    const key = String(c.customer_name || '').trim().toLocaleLowerCase('vi');
    if (key && !custByName[key]) custByName[key] = { customerId: String(c.customer_id), phone: phoneByCustId[String(c.customer_id)] || '' };
  });

  const rows = [];
  rawRows.forEach(r => {
    if (!r || typeof r !== 'object') return;
    const rSales = String(r.sales_name_hint || '').trim();
    const rHoDate = mnDebtHandoverSafeDate_(r.handover_date);
    if (rSales && !salesHint) salesHint = rSales;
    if (rHoDate && !handoverDate) handoverDate = rHoDate;

    const amt = Math.round(Number(String(r.assigned_amount == null ? 0 : r.assigned_amount).replace(/[^\d.-]/g, '')) || 0);
    const paidAmt = Math.round(Number(String(r.paid_amount == null ? 0 : r.paid_amount).replace(/[^\d.-]/g, '')) || 0);
    const custName = String(r.customer_name || '').trim();
    const slipCode = String(r.slip_code || r.order_code || '').trim();
    if (!custName && !slipCode && amt <= 0) return;

    const matchedCust = custName ? (custByName[custName.toLocaleLowerCase('vi')] || null) : null;
    const phone = String(r.customer_phone || (matchedCust ? matchedCust.phone : '') || '').trim();
    const noteParts = [];
    if (r.items_summary) noteParts.push(String(r.items_summary).trim());
    if (paidAmt > 0) noteParts.push('App ghi đã trả: ' + paidAmt.toLocaleString('vi-VN') + 'đ' + (r.payment_method ? ' (' + r.payment_method + ')' : ''));
    if (r.notes) noteParts.push(String(r.notes).trim());

    rows.push({
      slip_date: mnDebtHandoverSafeDate_(r.slip_date),
      customer_name: custName,
      customer_phone: phone,
      customer_id: matchedCust ? matchedCust.customerId : '',
      slip_code: slipCode,
      order_code: String(r.order_code || '').trim(),
      assigned_amount: Math.max(0, amt),
      paid_amount: Math.max(0, paidAmt),
      payment_method: String(r.payment_method || '').trim(),
      sales_name_hint: rSales || salesHint,
      handover_date: rHoDate || handoverDate,
      notes: noteParts.join(' · ')
    });
  });

  const salesUsers = mnDebtHandoverGetActiveRoleUsers_(['SALES', 'ADMIN']);
  const matchedSalesUserId = mnDebtHandoverMatchSalesHint_(salesUsers, salesHint);

  return {
    success: true,
    engine: 'GEMINI_VISION',
    fallbackToClientOcr: false,
    model: model,
    mode: mode,
    salesNameHint: salesHint,
    matchedSalesUserId: matchedSalesUserId,
    handoverDate: handoverDate,
    rows: rows
  };
}
