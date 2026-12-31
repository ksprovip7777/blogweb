/**
 * MN_PPTANSAIGON – KiotViet Sync Workspace, Customer JSON Staging, Links & Note Reviews.
 */

function mnKvStartCustomerImportForPrincipal_(options, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'KV_IMPORT.STAGE');
  const opts = Object.assign({}, options || {}, {
    actorId: principal.userId,
    importMethod: (options && options.importMethod) || 'MANUAL'
  });
  return mnKvStartCustomerImport(opts);
}

function mnKvStageCustomerRowsForPrincipal_(batchId, rawRows, options, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'KV_IMPORT.STAGE');
  mnAssert_(!!batchId, 'Thiếu batchId import khách hàng KiotViet.');
  mnAssert_(Array.isArray(rawRows) && rawRows.length > 0 && rawRows.length <= 200,
    'Dữ liệu staging mỗi lần phải từ 1 đến 200 dòng.');
  const opts = Object.assign({}, options || {}, { actorId: principal.userId });
  return mnKvStageCustomerRows(batchId, rawRows, opts);
}

function mnKvCreateCustomerLinkForPrincipal_(kvCustomerId, customerId, matchMethod, confidence, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'KV_CUSTOMER_LINK.REVIEW');
  const src = MN_DB.byId('KVSourceCustomers', mnCatalogText_(kvCustomerId, 'khách nguồn KiotViet'));
  mnAssert_(src && String(src.source_scope_code) === 'MN_PPTANSAIGON', 'Khách nguồn KiotViet không hợp lệ.');
  const crm = MN_DB.byId('Customers', mnCatalogText_(customerId, 'khách CRM nội bộ'));
  mnAssert_(crm, 'Không tìm thấy khách hàng CRM.');
  const method = String(matchMethod || 'MANUAL').trim().toUpperCase();
  mnAssert_(['MANUAL', 'PHONE', 'TAX_CODE', 'NAME_ADDRESS', 'OTHER'].includes(method), 'match_method không hợp lệ.');
  return mnKvCreatePendingCustomerLink(src.kv_customer_id, crm.customer_id, method, confidence, principal.userId);
}

function mnKvReviewNoteForPrincipal_(noteReviewId, decision, reviewNote, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'KV_SOURCE.READ');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN') || mnAuthzHasPermission_(principal, 'KV_IMPORT.AUDIT'),
    'Không đủ quyền duyệt ghi chú KiotViet.', 'FORBIDDEN');
  const nextStatus = String(decision || '').trim().toUpperCase();
  mnAssert_(['APPROVED', 'REJECTED', 'NEEDS_CLARIFICATION'].includes(nextStatus),
    'Trạng thái duyệt ghi chú phải là APPROVED, REJECTED hoặc NEEDS_CLARIFICATION.');
  return MN_DB.withLock(() => {
    const row = MN_DB.byId('KVNoteReviews', mnCatalogText_(noteReviewId, 'ghi chú KiotViet'));
    mnAssert_(row, 'Không tìm thấy KVNoteReviews.');
    const updated = MN_DB.updateUnlocked_('KVNoteReviews', row.note_review_id, {
      review_status: nextStatus,
      reviewed_by: principal.userId,
      reviewed_at: mnNow_(),
      review_note: String(reviewNote || '').trim()
    }, principal.userId, 'Review KiotViet note -> ' + nextStatus).data;
    return { success: true, noteReviewId: updated.note_review_id, reviewStatus: updated.review_status };
  });
}

function mnKvGetWorkspaceForPrincipal_(filters, principal) {
  mnAuthzRequirePrincipal_(principal);
  if (!mnAuthzHasRole_(principal, 'ADMIN')) {
    const ok = mnAuthzHasPermission_(principal, 'KV_SOURCE.READ') ||
      mnAuthzHasPermission_(principal, 'KV_IMPORT.AUDIT') ||
      mnAuthzHasPermission_(principal, 'KV_CUSTOMER_LINK.REVIEW');
    mnAssert_(ok, 'Bạn chưa được cấp quyền xem dữ liệu đồng bộ KiotViet.', 'FORBIDDEN');
  }

  const usersById = {};
  MN_DB.all('Users').forEach(u => { usersById[String(u.user_id)] = u; });

  const batches = MN_DB.all('KVImportBatches')
    .filter(b => String(b.source_scope_code) === 'MN_PPTANSAIGON')
    .sort((a, b) => Date.parse(b.started_at || 0) - Date.parse(a.started_at || 0))
    .slice(0, 40)
    .map(b => ({
      batchId: b.import_batch_id,
      importMethod: b.import_method || '',
      startedAt: b.started_at || '',
      completedAt: b.completed_at || '',
      totalRecords: Number(b.total_records || 0),
      successCount: Number(b.success_count || 0),
      changedCount: Number(b.changed_count || 0),
      unchangedCount: Number(b.unchanged_count || 0),
      errorCount: Number(b.error_count || 0),
      batchStatus: b.batch_status || '',
      errorDetailsJson: b.error_details_json || '',
      initiatedByName: (usersById[String(b.initiated_by)] || {}).full_name || ''
    }));

  const crmById = {};
  MN_DB.all('Customers').forEach(c => { crmById[String(c.customer_id)] = c; });
  const kvCustById = {};
  MN_DB.all('KVSourceCustomers').forEach(kc => { kvCustById[String(kc.kv_customer_id)] = kc; });

  const linksByKvCust = {};
  const customerLinks = MN_DB.all('KVCustomerLinks')
    .slice()
    .sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))
    .slice(0, 150)
    .map(lk => {
      const kc = kvCustById[String(lk.kv_customer_id)] || {};
      const crm = crmById[String(lk.customer_id)] || {};
      if (!linksByKvCust[String(lk.kv_customer_id)] || lk.link_status === 'APPROVED') {
        linksByKvCust[String(lk.kv_customer_id)] = lk.link_status;
      }
      return {
        linkId: lk.customer_link_id,
        kvCustomerId: lk.kv_customer_id,
        sourceCustomerCode: kc.source_customer_code || '',
        sourceCustomerName: kc.source_customer_name || '',
        sourcePhone: kc.source_phone || '',
        customerId: lk.customer_id,
        customerCode: crm.customer_code || '',
        customerName: crm.customer_name || '',
        linkStatus: lk.link_status || '',
        matchMethod: lk.match_method || '',
        matchConfidence: lk.match_confidence === '' || lk.match_confidence == null ? '' : Number(lk.match_confidence),
        reviewNote: lk.review_note || '',
        createdAt: lk.created_at || '',
        reviewedAt: lk.reviewed_at || ''
      };
    });

  const sourceCustomers = MN_DB.all('KVSourceCustomers')
    .filter(kc => String(kc.source_scope_code) === 'MN_PPTANSAIGON')
    .sort((a, b) => Date.parse(b.last_imported_at || 0) - Date.parse(a.last_imported_at || 0))
    .slice(0, 150)
    .map(kc => ({
      kvCustomerId: kc.kv_customer_id,
      sourceCustomerCode: kc.source_customer_code || '',
      sourceCustomerName: kc.source_customer_name || '',
      sourcePhone: kc.source_phone || '',
      sourceAddress: kc.source_address || '',
      sourceGroup: kc.source_customer_group || '',
      currentReceivable: Number(kc.source_current_receivable || 0),
      totalSales: Number(kc.source_total_sales || 0),
      sourceStatus: kc.source_status || '',
      lastImportedAt: kc.last_imported_at || '',
      linkStatus: linksByKvCust[String(kc.kv_customer_id)] || 'UNLINKED'
    }));

  const itemsCountByOrder = {};
  const inboundByItem = {};
  MN_DB.all('InboundReservations').forEach(ir => {
    if (['RELEASED', 'CANCELLED'].includes(String(ir.reservation_status))) return;
    inboundByItem[String(ir.kv_item_id)] = (inboundByItem[String(ir.kv_item_id)] || 0) + Number(ir.quantity_committed || 0);
  });
  const kvOrdersById = {};
  MN_DB.all('KVSourceOrders').forEach(ko => { kvOrdersById[String(ko.kv_order_id)] = ko; });
  MN_DB.all('KVSourceItems').forEach(ki => {
    itemsCountByOrder[String(ki.kv_order_id)] = (itemsCountByOrder[String(ki.kv_order_id)] || 0) + 1;
  });

  const sourceOrders = MN_DB.all('KVSourceOrders')
    .filter(ko => String(ko.source_scope_code) === 'MN_PPTANSAIGON')
    .sort((a, b) => Date.parse(b.last_imported_at || 0) - Date.parse(a.last_imported_at || 0))
    .slice(0, 150)
    .map(ko => ({
      kvOrderId: ko.kv_order_id,
      sourceOrderCode: ko.source_order_code || ko.source_order_id || '',
      sourceCreatedAt: ko.source_created_at || '',
      sourceStatus: ko.source_status || '',
      sourceCustomerId: ko.source_customer_id || '',
      sourceCustomerName: ko.source_customer_name || '',
      totalAmount: Number(ko.source_total_amount || 0),
      paidAmount: Number(ko.source_paid_amount || 0),
      itemCount: itemsCountByOrder[String(ko.kv_order_id)] || 0,
      lastImportedAt: ko.last_imported_at || ''
    }));

  const sourceItems = MN_DB.all('KVSourceItems')
    .filter(ki => kvOrdersById[String(ki.kv_order_id)] && String(kvOrdersById[String(ki.kv_order_id)].source_scope_code) === 'MN_PPTANSAIGON')
    .slice(-200)
    .reverse()
    .map(ki => {
      const ko = kvOrdersById[String(ki.kv_order_id)] || {};
      const qty = Number(ki.source_quantity || 0);
      const committed = inboundByItem[String(ki.kv_item_id)] || 0;
      return {
        kvItemId: ki.kv_item_id,
        kvOrderId: ki.kv_order_id,
        sourceOrderCode: ko.source_order_code || ko.source_order_id || '',
        sourceSku: ki.source_sku || '',
        sourceProductName: ki.source_product_name || '',
        sourceUnit: ki.source_unit || '',
        sourceQuantity: qty,
        committedQty: committed,
        availableInboundQty: Math.max(0, qty - committed),
        sourceLineTotal: Number(ki.source_line_total || 0)
      };
    });

  const noteReviews = MN_DB.all('KVNoteReviews')
    .slice(-100)
    .reverse()
    .map(nr => {
      const ko = kvOrdersById[String(nr.kv_order_id)] || {};
      return {
        noteReviewId: nr.note_review_id,
        kvOrderId: nr.kv_order_id,
        sourceOrderCode: ko.source_order_code || ko.source_order_id || '',
        kvItemId: nr.kv_item_id || '',
        noteScope: nr.note_scope || '',
        rawNoteText: nr.raw_note_text || '',
        suggestedCategory: nr.suggested_category || '',
        reviewStatus: nr.review_status || 'PENDING',
        reviewNote: nr.review_note || ''
      };
    });

  return {
    success: true,
    batches: batches,
    sourceCustomers: sourceCustomers,
    customerLinks: customerLinks,
    sourceOrders: sourceOrders,
    sourceItems: sourceItems,
    noteReviews: noteReviews,
    customerHeaders: Array.from(MN_KV_CUSTOMER_SOURCE_HEADERS),
    orderHeaders: Array.from(MN_KV_ORDER_SOURCE_HEADERS)
  };
}
