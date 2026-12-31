'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGasRuntime } = require('./helpers/gas-runtime');

function setupFullEnvironment() {
  const gas = createGasRuntime({
    properties: {
      MN_AUTH_PASSWORD_PEPPER_V1: 'test-pepper-secret-at-least-32-characters-long',
      MN_AUTH_BOOTSTRAP_SECRET: 'bootstrap-secret-at-least-32-characters-long',
      MN_SNAPSHOT_FOLDER_ID: 'private-snapshot-folder-001'
    }
  });
  gas.DriveApp._createFolder('private-snapshot-folder-001', 'PRIVATE');
  gas.ctx.mnCreateIsolatedTestWorkbook();
  gas.ctx.mnRunIsolatedWorkbookAcceptance();
  gas.ctx.mnSeedAuthorizationCatalog_();
  gas.ctx.mnAuthBootstrapFirstAdmin_({
    bootstrapSecret: 'bootstrap-secret-at-least-32-characters-long',
    phone: '0900000001',
    fullName: 'Admin ERP',
    password: 'AdminPassword123!'
  });
  const admin = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000001', password: 'AdminPassword123!' });
  assert.equal(admin.success, true);

  const createStaff = (phone, fullName, role) => {
    const res = gas.post({
      action: 'mnAuthCreateStaff',
      sessionToken: admin.sessionToken,
      input: { phone, fullName, password: 'StaffPassword123!', roleCodes: [role] }
    });
    assert.equal(res.success, true, 'Failed creating staff ' + role + ': ' + JSON.stringify(res));
    const login = gas.post({ action: 'mnAuthStaffLogin', phone, password: 'StaffPassword123!' });
    assert.equal(login.success, true);
    return { userId: res.userId, token: login.sessionToken };
  };

  const warehouse = createStaff('0900000002', 'Kho Điều Phối', 'WAREHOUSE_DISPATCH');
  const driver1 = createStaff('0900000003', 'Tài Xế 1', 'DRIVER');
  const driver2 = createStaff('0900000004', 'Tài Xế 2', 'DRIVER');
  const accountant = createStaff('0900000005', 'Kế Toán', 'ACCOUNTANT');

  const customer = gas.post({
    action: 'mnAuthRegister',
    fullName: 'Công Ty Thủy Tinh Minh Anh',
    phone: '0988777666',
    password: 'CustomerPass123'
  });
  assert.equal(customer.success, true);

  return { gas, admin: admin.sessionToken, warehouse, driver1, driver2, accountant, customer };
}

test('End-to-end ERP flow: Catalog -> Quote -> Order -> Inventory -> Delivery -> Finance -> Promotions -> Snapshots', () => {
  const { gas, admin, warehouse, driver1, driver2, accountant, customer } = setupFullEnvironment();

  // 1. Admin sets up Category, Unit, Product, PriceList, PriceListItem, TaxRule, DeliveryZoneMap, DeliveryFeeRule
  const cat = gas.post({
    action: 'mnCatalogCreateCategory',
    sessionToken: admin,
    input: { category_code: 'CUP', category_name: 'Ly thủy tinh' }
  });
  assert.equal(cat.success, true);

  const unit = gas.post({
    action: 'mnCatalogCreateUnit',
    sessionToken: admin,
    input: { unit_code: 'BOX', unit_name: 'Thùng' }
  });
  assert.equal(unit.success, true);

  const prod = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: {
      sku: 'LG-CUP-350',
      product_name: 'Ly thủy tinh Lotus 350ml',
      category_id: cat.id,
      unit_id: unit.id,
      brand: 'Lotus Glass',
      weight_gram: 2000,
      volume_ml: 5000,
      is_featured: true
    }
  });
  assert.equal(prod.success, true);

  const pl = gas.post({
    action: 'mnCatalogCreatePriceList',
    sessionToken: admin,
    input: {
      price_list_code: 'PL-RETAIL-2026',
      price_list_name: 'Bảng giá lẻ 2026',
      customer_type: 'RETAIL',
      valid_from: '2026-01-01T00:00:00Z',
      priority: 10
    }
  });
  assert.equal(pl.success, true);

  const pli = gas.post({
    action: 'mnCatalogCreatePriceListItem',
    sessionToken: admin,
    input: {
      price_list_id: pl.id,
      product_id: prod.id,
      unit_id: unit.id,
      unit_price: 250000,
      min_quantity: 1
    }
  });
  assert.equal(pli.success, true);

  const taxRule = gas.post({
    action: 'mnCatalogCreateTaxRule',
    sessionToken: admin,
    input: {
      rule_name: 'VAT 8% tiêu chuẩn',
      customer_type: 'RETAIL',
      tax_rate: 8,
      tax_included: false,
      valid_from: '2026-01-01T00:00:00Z'
    }
  });
  assert.equal(taxRule.success, true);

  const zoneMap = gas.post({
    action: 'mnCatalogSetDeliveryZoneMap',
    sessionToken: admin,
    rules: [{ province: 'TP.HCM', district: 'Quận 6', zone_code: 'HCM_INNER' }]
  });
  assert.equal(zoneMap.success, true);

  const feeRule = gas.post({
    action: 'mnCatalogCreateDeliveryFeeRule',
    sessionToken: admin,
    input: {
      rule_name: 'Giao nội thành HCM',
      delivery_type: 'STANDARD',
      zone_code: 'HCM_INNER',
      base_fee: 30000,
      free_shipping_threshold: 2000000,
      valid_from: '2026-01-01T00:00:00Z'
    }
  });
  assert.equal(feeRule.success, true);

  // 2. Customer adds address and quotes + creates idempotent draft order
  const addr = gas.post({
    action: 'mnCrmAddCustomerAddress',
    sessionToken: customer.sessionToken,
    input: {
      idempotency_key: 'ADDR-FLOW-0001',
      recipient_name: 'Anh Minh',
      recipient_phone: '0988777666',
      province: 'TP.HCM',
      district: 'Quận 6',
      address_line: '136 Bãi Sậy'
    }
  });
  assert.equal(addr.success, true);

  const priceQ = gas.post({
    action: 'mnCatalogQuotePrice',
    sessionToken: customer.sessionToken,
    input: { product_id: prod.id, unit_id: unit.id, quantity: 4 }
  });
  assert.equal(priceQ.success, true);
  assert.equal(priceQ.unitPrice, 250000);

  const orderInput = {
    idempotency_key: 'ORDER-FLOW-0001',
    address_id: addr.addressId,
    delivery_type: 'STANDARD',
    customer_note: 'Giao giờ hành chính',
    items: [{ product_id: prod.id, unit_id: unit.id, quantity: 4 }]
  };
  const draft = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: customer.sessionToken,
    input: orderInput
  });
  assert.equal(draft.success, true);
  // 4 * 250,000 = 1,000,000 + 8% VAT (80,000) + 30,000 delivery = 1,110,000 VND
  assert.equal(draft.grandTotal, 1110000);

  // Idempotent replay returns same orderId
  const replay = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: customer.sessionToken,
    input: orderInput
  });
  assert.equal(replay.success, true);
  assert.equal(replay.orderId, draft.orderId);
  assert.equal(replay.recovered, true);

  // 3. Admin confirms order -> posts deterministic CustomerLedger DEBIT
  const confirmed = gas.post({
    action: 'mnOrderConfirm',
    sessionToken: admin,
    orderId: draft.orderId,
    reason: 'Xác nhận đơn hợp lệ'
  });
  assert.equal(confirmed.success, true);

  const custLedgerAfterConfirm = gas.post({
    action: 'mnFinanceGetCustomerLedger',
    sessionToken: accountant.token,
    customerId: customer.user.customerId
  });
  assert.equal(custLedgerAfterConfirm.success, true);
  assert.equal(custLedgerAfterConfirm.balance, 1110000);

  // 4. Inventory: Warehouse creates warehouse, receives 10 boxes, allocates 4 boxes to order
  const wh = gas.post({
    action: 'mnInventoryCreateWarehouse',
    sessionToken: admin,
    input: { warehouse_code: 'WH-Q6', warehouse_name: 'Kho Quận 6', address_text: '136 Bãi Sậy, Q6' }
  });
  assert.equal(wh.success, true);

  const rcv = gas.post({
    action: 'mnInventoryCreateStockReceipt',
    sessionToken: warehouse.token,
    input: {
      idempotency_key: 'RCV-FLOW-0001',
      warehouse_id: wh.id,
      source_type: 'PURCHASE',
      items: [{ product_id: prod.id, unit_id: unit.id, quantity_expected: 10, quantity_received: 10 }]
    }
  });
  assert.equal(rcv.success, true);

  const rcvConfirm = gas.post({
    action: 'mnInventoryConfirmStockReceipt',
    sessionToken: warehouse.token,
    receiptId: rcv.receiptId,
    reason: 'Kiểm đếm đủ 10 thùng'
  });
  assert.equal(rcvConfirm.success, true);

  const alloc = gas.post({
    action: 'mnInventoryAllocateOrder',
    sessionToken: warehouse.token,
    orderId: draft.orderId,
    warehouseId: wh.id,
    idempotencyKey: 'ALLOC-FLOW-0001'
  });
  assert.equal(alloc.success, true);

  const bal = gas.post({
    action: 'mnInventoryGetStockBalance',
    sessionToken: warehouse.token,
    warehouseId: wh.id,
    productId: prod.id
  });
  assert.equal(bal.onHand, 10);
  assert.equal(bal.reserved, 4);
  assert.equal(bal.available, 6);

  // 5. Delivery: Vehicle -> Plan -> Reassign driver (verify driverUserId fix!) -> Dispatch -> ListShipments -> GPS -> Deliver
  const veh = gas.post({
    action: 'mnDeliveryCreateVehicle',
    sessionToken: admin,
    input: { vehicle_code: 'TRUCK-01', license_plate: '51C-12345', vehicle_type: 'TRUCK', payload_capacity_kg: 1000 }
  });
  assert.equal(veh.success, true);

  const detail = gas.post({ action: 'mnOrderGetDetail', sessionToken: admin, orderId: draft.orderId });
  const orderItemId = detail.items[0].order_item_id;

  const shp = gas.post({
    action: 'mnDeliveryPlanShipment',
    sessionToken: warehouse.token,
    input: {
      idempotency_key: 'SHP-FLOW-0001',
      warehouse_id: wh.id,
      vehicle_id: veh.id,
      driver_user_id: driver1.userId,
      items: [{ order_item_id: orderItemId, quantity_loaded: 4 }]
    }
  });
  assert.equal(shp.success, true);

  // Reassign to driver2 -> verifies our bug fix (driver.user_id instead of driver.userId)
  const reassigned = gas.post({
    action: 'mnDeliveryAssignDriver',
    sessionToken: warehouse.token,
    shipmentId: shp.shipmentId,
    driverUserId: driver2.userId,
    vehicleId: veh.id,
    reason: 'Đổi tài xế tuyến Q6'
  });
  assert.equal(reassigned.success, true);
  assert.equal(reassigned.driverUserId, driver2.userId);

  const dispatched = gas.post({
    action: 'mnDeliveryDispatchShipment',
    sessionToken: warehouse.token,
    shipmentId: shp.shipmentId
  });
  assert.equal(dispatched.success, true);

  // Verify operational shipment list for Warehouse and driver-owned list for Driver2/Driver1
  assert.equal(gas.post({ action: 'mnDeliveryListOperationalShipments', sessionToken: warehouse.token }).items.length, 1);
  assert.equal(gas.post({ action: 'mnDeliveryListMyShipments', sessionToken: driver2.token }).items.length, 1);
  assert.equal(gas.post({ action: 'mnDeliveryListMyShipments', sessionToken: driver1.token }).items.length, 0);

  // 6. Finance: Allocate payment while order is IN_TRANSIT (verifies our status list fix!)
  const receipt = gas.post({
    action: 'mnFinanceCreateReceipt',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'RCT-FLOW-0001',
      customer_id: customer.user.customerId,
      amount: 1110000,
      payment_method: 'BANK_TRANSFER',
      transaction_reference: 'MB-TX-999'
    }
  });
  assert.equal(receipt.success, true);

  const confirmRct = gas.post({
    action: 'mnFinanceConfirmReceipt',
    sessionToken: accountant.token,
    receiptId: receipt.id,
    reason: 'Khớp sao kê MB Bank'
  });
  assert.equal(confirmRct.success, true);

  const allocPay = gas.post({
    action: 'mnFinanceAllocateReceipt',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'RCA-FLOW-0001',
      receipt_id: receipt.id,
      sales_order_id: draft.orderId,
      allocated_amount: 1110000
    }
  });
  assert.equal(allocPay.success, true, 'Payment allocation on IN_TRANSIT order failed: ' + JSON.stringify(allocPay));
  assert.equal(allocPay.paymentStatus, 'PAID');
  assert.equal(allocPay.customerReceivableBalance, 0);

  // SupplierLedger remains strictly separate from CustomerLedger
  const supEntry = gas.post({
    action: 'mnFinancePostSupplierLedgerEntry',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'SUP-FLOW-0001',
      counterparty_code: 'LOTUS_HQ',
      entry_type: 'DEBIT',
      amount: 5000000,
      reason: 'Nhập lô hàng tháng 12'
    }
  });
  assert.equal(supEntry.success, true);
  assert.equal(gas.post({ action: 'mnFinanceGetSupplierLedger', sessionToken: accountant.token, counterpartyCode: 'LOTUS_HQ' }).balance, 5000000);
  assert.equal(gas.post({ action: 'mnFinanceGetCustomerLedger', sessionToken: accountant.token, customerId: customer.user.customerId }).balance, 0);

  // Driver2 explicitly starts GPS sharing (decoupled from dispatch), records GPS, and completes delivery
  const gpsStart = gas.post({
    action: 'mnDeliveryStartGpsShare',
    sessionToken: driver2.token,
    shipmentId: shp.shipmentId
  });
  assert.equal(gpsStart.success, true);

  const gps = gas.post({
    action: 'mnDeliveryRecordDriverLocation',
    sessionToken: driver2.token,
    input: { shipment_id: shp.shipmentId, latitude: 10.75, longitude: 106.64, accuracy_m: 10 }
  });
  assert.equal(gps.success, true);

  const shpDetail = gas.post({ action: 'mnDeliveryGetShipment', sessionToken: driver2.token, shipmentId: shp.shipmentId });
  const updItem = gas.post({
    action: 'mnDeliveryUpdateItem',
    sessionToken: driver2.token,
    shipmentItemId: shpDetail.items[0].shipment_item_id,
    input: { quantity_delivered: 4, quantity_failed: 0, quantity_returned: 0, notes: 'Đã ký nhận đủ' }
  });
  assert.equal(updItem.success, true);
  assert.equal(updItem.shipmentStatus, 'DELIVERED');

  // 7. Snapshot export: Users redacts password_hash/password_salt; AuditLogs works by MONTH (occurred_at fix!)
  const userSnapStart = gas.post({
    action: 'mnSnapshotStartTableExport',
    sessionToken: admin,
    input: { table_name: 'Users', period: 'MASTER', idempotency_key: 'SNP-USERS-0001' }
  });
  assert.equal(userSnapStart.success, true);
  const userSnapCont = gas.post({
    action: 'mnSnapshotContinueTableExport',
    sessionToken: admin,
    snapshotId: userSnapStart.snapshotId
  });
  assert.equal(userSnapCont.success, true);
  assert.equal(userSnapCont.completed, true);

  const folder = gas.DriveApp.getFolderById('private-snapshot-folder-001');
  const userPartFile = folder._files.find(f => f.getName().includes('_Users_') && f.getName().includes('_PART_'));
  assert.ok(userPartFile);
  const userPartJson = JSON.parse(userPartFile._content);
  assert.ok(userPartJson.rows.length > 0);
  assert.equal(userPartJson.rows[0].password_hash, undefined);
  assert.equal(userPartJson.rows[0].password_salt, undefined);

  const auditSnapStart = gas.post({
    action: 'mnSnapshotStartTableExport',
    sessionToken: admin,
    input: { table_name: 'AuditLogs', period: 'MONTH', idempotency_key: 'SNP-AUDIT-0001' }
  });
  assert.equal(auditSnapStart.success, true, 'AuditLogs MONTH snapshot failed: ' + JSON.stringify(auditSnapStart));
  assert.equal(auditSnapStart.dateField, 'occurred_at');
  const auditSnapCont = gas.post({
    action: 'mnSnapshotContinueTableExport',
    sessionToken: admin,
    snapshotId: auditSnapStart.snapshotId
  });
  assert.equal(auditSnapCont.success, true);
  assert.equal(auditSnapCont.completed, true);
  assert.ok(auditSnapCont.exportedRows > 0);

  // 8. Promotions governance: Notice -> Campaign -> Window -> Rule -> Benefit -> Approve -> Activate -> Customer Feed
  const notice = gas.post({
    action: 'mnPromotionCreateNotice',
    sessionToken: admin,
    input: {
      notice_code: 'TB-2026-12',
      issuer_name: 'Lotus Glass HQ',
      notice_title: 'Ưu đãi tháng 12',
      source_checksum: 'a'.repeat(64),
      source_format: 'PDF',
      transcription_text: 'Mua từ 4 thùng giảm 5% theo thông báo TB-2026-12.'
    }
  });
  assert.equal(notice.success, true);
  assert.equal(gas.post({
    action: 'mnPromotionReviewNotice',
    sessionToken: admin,
    noticeId: notice.id,
    decision: 'APPROVE',
    note: 'Đã đối chiếu bản gốc'
  }).success, true);

  const camp = gas.post({
    action: 'mnPromotionCreateCampaign',
    sessionToken: admin,
    input: {
      notice_id: notice.id,
      campaign_code: 'DEC-2026-PROMO',
      campaign_name: 'Ưu đãi cuối năm 2026',
      campaign_type: 'SEASONAL',
      stacking_mode: 'EXCLUSIVE',
      source_rule_completeness: 'COMPLETE',
      campaign_description: 'Chương trình ưu đãi chính thức cuối năm'
    }
  });
  assert.equal(camp.success, true);

  const nowMs = Date.now();
  const win = gas.post({
    action: 'mnPromotionCreateWindow',
    sessionToken: admin,
    input: {
      campaign_id: camp.id,
      window_type: 'ORDER',
      starts_at: new Date(nowMs - 3600000).toISOString(),
      ends_at: new Date(nowMs + 86400000).toISOString()
    }
  });
  assert.equal(win.success, true);

  const rule = gas.post({
    action: 'mnPromotionCreateRule',
    sessionToken: admin,
    input: {
      campaign_id: camp.id,
      rule_code: 'R-MIN-4',
      rule_name: 'Mua tối thiểu 4 thùng',
      rule_type: 'PERCENT_DISCOUNT',
      rule_group: 'VOLUME',
      conditions_json: JSON.stringify({ min_qty: 4 }),
      calculation_json: JSON.stringify({ percent: 5 }),
      source_clause: 'Điều 2.1 TB-2026-12'
    }
  });
  assert.equal(rule.success, true);

  const benefit = gas.post({
    action: 'mnPromotionCreateBenefit',
    sessionToken: admin,
    input: {
      promotion_rule_id: rule.id,
      benefit_type: 'DIRECT_DISCOUNT',
      benefit_value: 5,
      fulfillment_method: 'INVOICE_DEDUCTION',
      source_wording: 'Giảm 5% trực tiếp',
      is_confirmed: true
    }
  });
  assert.equal(benefit.success, true);

  assert.equal(gas.post({
    action: 'mnPromotionReviewRule',
    sessionToken: admin,
    ruleId: rule.id,
    decision: 'CONFIRM'
  }).success, true);

  assert.equal(gas.post({
    action: 'mnPromotionApproveCampaign',
    sessionToken: admin,
    campaignId: camp.id
  }).success, true);

  assert.equal(gas.post({
    action: 'mnPromotionSetCampaignStatus',
    sessionToken: admin,
    campaignId: camp.id,
    status: 'ACTIVE',
    reason: 'Mở chiến dịch tháng 12'
  }).success, true);

  const customerFeed = gas.post({
    action: 'mnPromotionListCustomerCampaigns',
    sessionToken: customer.sessionToken,
    filters: { limit: 20, offset: 0 }
  });
  assert.equal(customerFeed.success, true);
  assert.equal(customerFeed.items.length, 1);
  assert.equal(customerFeed.items[0].campaignCode, 'DEC-2026-PROMO');
  assert.equal(customerFeed.items[0].admin_notes, undefined);

  // 9. VAT request -> Accountant approval -> E-Invoice metadata recording
  const vatReq = gas.post({
    action: 'mnFinanceCreateVatRequest',
    sessionToken: customer.sessionToken,
    input: {
      sales_order_id: draft.orderId,
      tax_name: 'Công Ty TNHH Thủy Tinh Minh Anh',
      tax_code: '0312345678',
      tax_address: '136 Bãi Sậy, Q6, TP.HCM',
      tax_email: 'ketoan@minhanh.local'
    }
  });
  assert.equal(vatReq.success, true);

  const vatApprove = gas.post({
    action: 'mnFinanceReviewVatRequest',
    sessionToken: accountant.token,
    requestId: vatReq.id,
    decision: 'APPROVE',
    note: 'Đủ thông tin pháp lý'
  });
  assert.equal(vatApprove.success, true);

  const einv = gas.post({
    action: 'mnFinanceRecordEInvoice',
    sessionToken: accountant.token,
    input: {
      vat_request_id: vatReq.id,
      provider_code: 'MISA',
      invoice_number: '00001234',
      invoice_series: '1C26TLL',
      invoice_status: 'ISSUED',
      issued_at: new Date().toISOString()
    }
  });
  assert.equal(einv.success, true);

  // 10. Two-person stock adjustment governance (Warehouse requests -> Admin independently approves)
  const adjReq = gas.post({
    action: 'mnInventoryRequestStockAdjustment',
    sessionToken: warehouse.token,
    input: {
      idempotency_key: 'ADJ-FLOW-0001',
      warehouse_id: wh.id,
      product_id: prod.id,
      unit_id: unit.id,
      quantity_change: 2,
      reason: 'Kiểm kê cuối kỳ thừa 2 thùng'
    }
  });
  assert.equal(adjReq.success, true);
  const adjId = adjReq.adjustmentRequestId || adjReq.id;

  // Requester cannot self-approve
  const selfApprove = gas.post({
    action: 'mnInventoryReviewStockAdjustment',
    sessionToken: warehouse.token,
    adjustmentRequestId: adjId,
    decision: 'APPROVE',
    reviewNote: 'Tự duyệt phải bị chặn'
  });
  assert.equal(selfApprove.success, false);

  const adminApproveAdj = gas.post({
    action: 'mnInventoryReviewStockAdjustment',
    sessionToken: admin,
    adjustmentRequestId: adjId,
    decision: 'APPROVE',
    reviewNote: 'Admin xác nhận biên bản kiểm kê'
  });
  assert.equal(adminApproveAdj.success, true);

  // 11. Cancel a confirmed order and verify deterministic CustomerLedger debit reversal
  const order2 = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: customer.sessionToken,
    input: {
      idempotency_key: 'ORDER-CANCEL-0002',
      address_id: addr.addressId,
      delivery_type: 'STANDARD',
      items: [{ product_id: prod.id, unit_id: unit.id, quantity: 1 }]
    }
  });
  assert.equal(order2.success, true);
  assert.equal(gas.post({
    action: 'mnOrderConfirm',
    sessionToken: admin,
    orderId: order2.orderId,
    reason: 'Xác nhận đơn test hủy'
  }).success, true);
  assert.equal(gas.post({
    action: 'mnOrderCancel',
    sessionToken: admin,
    orderId: order2.orderId,
    reason: 'Khách đổi nhu cầu trước khi xuất kho'
  }).success, true);
  assert.equal(
    gas.post({ action: 'mnFinanceGetCustomerLedger', sessionToken: accountant.token, customerId: customer.user.customerId }).balance,
    0
  );

  // 12. Public Storefront API returns live database Categories, Products (with RETAIL price & soldCount), and ACTIVE Promotions — cached & auto-invalidated
  const sfGet = gas.get({ action: 'storefront' });
  assert.equal(sfGet.success, true);
  assert.equal(sfGet.stats.totalCategories, 1);
  assert.equal(sfGet.stats.totalProducts, 1);
  assert.equal(sfGet.stats.totalActivePromotions, 1);
  assert.equal(sfGet.categories[0].categoryName, 'Ly thủy tinh');
  assert.equal(sfGet.categories[0].productCount, 1);
  assert.equal(sfGet.newProducts[0].sku, 'LG-CUP-350');
  assert.equal(sfGet.newProducts[0].publicUnitPrice, 250000);
  assert.equal(sfGet.bestSellers[0].soldCount, 4); // Only non-cancelled order counted!
  assert.equal(sfGet.promotions[0].campaignCode, 'DEC-2026-PROMO');
  assert.equal(sfGet.promotions[0].admin_notes, undefined); // Never leaks admin fields!

  // Second storefront call hits ScriptCache with 0 sheet reads
  gas.stats.sheetReads = 0;
  const sfPostCached = gas.post({ action: 'mnPublicStorefront' });
  assert.equal(sfPostCached.success, true);
  assert.equal(gas.stats.sheetReads, 0);

  // Creating a new Product with optional manual i18n override automatically invalidates ALL language storefront caches
  const prod2 = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: {
      sku: 'LG-JUG-02',
      product_name: 'Bình thủy tinh 1.5L',
      category_id: cat.id,
      unit_id: unit.id,
      brand: 'LotusGlass',
      volume_ml: 1500,
      is_featured: false,
      specifications_json: JSON.stringify({
        i18n: {
          en: { productName: 'Lotus Glass Pitcher 1.5L' },
          'zh-TW': { productName: 'Lotus Glass 1.5L 玻璃水壺' }
        }
      })
    }
  });
  assert.equal(prod2.success, true);
  const sfAfterCreate = gas.get({ action: 'storefront' });
  assert.equal(sfAfterCreate.stats.totalProducts, 2);
  assert.equal(sfAfterCreate.categories[0].productCount, 2);
  assert.equal(sfAfterCreate.language, 'vi');

  // 13. Multi-language storefront (EN / ZH-TW): respects specifications_json.i18n override + auto-translates Vietnamese DB text via LanguageApp with per-language caching
  gas.ctx.LanguageApp = {
    calls: 0,
    translate(text, src, dst) {
      this.calls++;
      return String(text).split('\n[[MN_I18N_SEP_91]]\n').map(part => '[' + dst + '] ' + part).join('\n[[MN_I18N_SEP_91]]\n');
    }
  };
  const sfEn = gas.get({ action: 'storefront', lang: 'en' });
  assert.equal(sfEn.success, true);
  assert.equal(sfEn.language, 'en');
  assert.equal(sfEn.translationStatus, 'LIVE');
  assert.equal(sfEn.categories[0].categoryName, '[en] Ly thủy tinh');
  const enJug = sfEn.products.find(p => p.sku === 'LG-JUG-02');
  assert.equal(enJug.productName, 'Lotus Glass Pitcher 1.5L'); // Manual i18n override wins
  const enCup = sfEn.products.find(p => p.sku === 'LG-CUP-350');
  assert.equal(enCup.productName, '[en] Ly thủy tinh Lotus 350ml');
  assert.ok(gas.ctx.LanguageApp.calls >= 1 && gas.ctx.LanguageApp.calls <= 3);

  // Second EN call hits per-language ScriptCache with 0 LanguageApp calls & 0 sheet reads
  const callsBeforeEnCache = gas.ctx.LanguageApp.calls;
  gas.stats.sheetReads = 0;
  const sfEnCached = gas.post({ action: 'mnPublicStorefront', filters: { lang: 'en' } });
  assert.equal(sfEnCached.language, 'en');
  assert.equal(gas.ctx.LanguageApp.calls, callsBeforeEnCache);
  assert.equal(gas.stats.sheetReads, 0);

  // ZH-TW call works independently and respects zh-TW manual override
  const sfZh = gas.get({ action: 'storefront', lang: 'zh-TW' });
  assert.equal(sfZh.success, true);
  assert.equal(sfZh.language, 'zh-TW');
  assert.equal(sfZh.products.find(p => p.sku === 'LG-JUG-02').productName, 'Lotus Glass 1.5L 玻璃水壺');

  // 14. Multi-line order draft, confirm, and cancel execute atomically under single lock with batch writes
  gas.stats.flushCalls = 0;
  gas.stats.sheetWrites = 0;
  const multiOrder = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: customer.sessionToken,
    input: {
      idempotency_key: 'ORDER-MULTI-0001',
      address_id: addr.addressId,
      delivery_type: 'STANDARD',
      items: [
        { product_id: prod.id, unit_id: unit.id, quantity: 2 },
        { product_id: prod.id, unit_id: unit.id, quantity: 3 },
        { product_id: prod.id, unit_id: unit.id, quantity: 1 }
      ]
    }
  });
  assert.equal(multiOrder.success, true);
  assert.equal(multiOrder.itemCount, 3);
  assert.equal(gas.stats.flushCalls, 1);

  gas.stats.flushCalls = 0;
  const multiConfirm = gas.post({
    action: 'mnOrderConfirm',
    sessionToken: admin,
    orderId: multiOrder.orderId,
    reason: 'Xác nhận đơn nhiều dòng'
  });
  assert.equal(multiConfirm.success, true);
  assert.equal(multiConfirm.confirmedItems, 3);
  assert.equal(gas.stats.flushCalls, 1);

  gas.stats.flushCalls = 0;
  const multiCancel = gas.post({
    action: 'mnOrderCancel',
    sessionToken: admin,
    orderId: multiOrder.orderId,
    reason: 'Hủy đơn nhiều dòng test batch'
  });
  assert.equal(multiCancel.success, true);
  assert.equal(multiCancel.cancelledItems, 3);
  assert.equal(gas.stats.flushCalls, 1);

  // 15. POS Batch Quote, Price Update, Rich Order Search, and Staff Workspaces
  const adminWorkspace = gas.post({ action: 'mnCatalogGetAdminWorkspace', sessionToken: admin });
  assert.equal(adminWorkspace.success, true);
  assert.ok(adminWorkspace.categories.length >= 1);
  assert.ok(adminWorkspace.products.some(p => p.productId === prod.id && Number(p.refPrice) === 250000));
  assert.ok(adminWorkspace.priceListItems.length >= 1);

  // Admin can also search CRM customers (regression check for userType === 'ADMIN')
  const adminCrmSearch = gas.post({ action: 'mnCrmSearchCustomers', sessionToken: admin, filters: { query: 'Minh Anh' } });
  assert.equal(adminCrmSearch.success, true);
  assert.ok(adminCrmSearch.items.length >= 1);

  // Batch quote in 1 call matches mnOrderCreateDraft calculation
  const batchQuote = gas.post({
    action: 'mnCatalogQuoteOrder',
    sessionToken: admin,
    input: {
      customer_id: customer.user.customerId,
      address_id: addr.addressId,
      delivery_type: 'STANDARD',
      items: [{ product_id: prod.id, unit_id: unit.id, quantity: 2 }]
    }
  });
  assert.equal(batchQuote.success, true);
  assert.equal(batchQuote.subtotal, 500000);
  assert.equal(batchQuote.taxTotal, 40000);
  assert.equal(batchQuote.deliveryFee, 30000);
  assert.equal(batchQuote.grandTotal, 570000);

  // Update PriceListItem then re-quote
  const priceItem = adminWorkspace.priceListItems[0];
  const updPrice = gas.post({
    action: 'mnCatalogUpdatePriceListItem',
    sessionToken: admin,
    priceItemId: priceItem.priceItemId,
    changes: { unit_price: 260000 },
    reason: 'Điều chỉnh bảng giá test'
  });
  assert.equal(updPrice.success, true);

  const reQuote = gas.post({
    action: 'mnCatalogQuoteOrder',
    sessionToken: admin,
    input: {
      customer_id: customer.user.customerId,
      address_id: addr.addressId,
      delivery_type: 'STANDARD',
      items: [{ product_id: prod.id, unit_id: unit.id, quantity: 2 }]
    }
  });
  assert.equal(reQuote.subtotal, 520000);

  // Rich order search matches customer_name
  const searchedOrders = gas.post({
    action: 'mnOrderList',
    sessionToken: admin,
    filters: { search: 'Minh Anh' }
  });
  assert.equal(searchedOrders.success, true);
  assert.ok(searchedOrders.items.length >= 1);
  assert.ok(searchedOrders.items[0].customer_name);

  // Operational staff workspaces return rich populated data
  const invWs = gas.post({ action: 'mnInventoryGetStaffWorkspace', sessionToken: warehouse.token });
  assert.equal(invWs.success, true);
  assert.ok(invWs.warehouses.some(w => w.warehouseId === wh.id));
  assert.ok(invWs.balances.some(b => b.productId === prod.id && b.onHand >= 6));
  assert.ok(invWs.receipts.length >= 1);
  assert.ok(Array.isArray(invWs.movements) && invWs.movements.length >= 1);
  assert.ok(invWs.movements[0].sku === 'LG-CUP-350');

  const delWs = gas.post({ action: 'mnDeliveryListStaffResources', sessionToken: warehouse.token });
  assert.equal(delWs.success, true);
  assert.ok(delWs.vehicles.some(v => v.vehicleId === veh.id));
  assert.ok(delWs.drivers.length >= 2);
  assert.ok(delWs.shipments.length >= 1);

  const finWs = gas.post({ action: 'mnFinanceGetStaffWorkspace', sessionToken: accountant.token });
  assert.equal(finWs.success, true);
  assert.ok(finWs.receipts.some(r => r.receiptId === receipt.id));
  assert.ok(finWs.supplierSummaries.some(s => s.counterpartyCode === 'LOTUS_HQ' && s.balance === 5000000));
  // Cancelled order2 MUST NOT appear in allocatable openOrders (regression for o.order_status typo)
  assert.equal(finWs.openOrders.some(o => o.orderId === order2.orderId), false);

  const promoWs = gas.post({ action: 'mnPromotionGetAdminWorkspace', sessionToken: admin });
  assert.equal(promoWs.success, true);
  assert.ok(promoWs.notices.length >= 1);
  assert.ok(promoWs.campaigns.length >= 1);
  assert.ok(Array.isArray(promoWs.evaluations));

  // 16. Cross-domain relational enrichment checks: Category hierarchy, Product full specs, Order linkages, Shipment item metadata, Address delivery fields, Loyalty detail
  const childCat = gas.post({
    action: 'mnCatalogCreateCategory',
    sessionToken: admin,
    input: { category_code: 'CUP_HIGH', category_name: 'Ly cao cấp', parent_category_id: cat.id, sort_order: 2 }
  });
  assert.equal(childCat.success, true);
  // Cannot deactivate parent category while child category is still ACTIVE
  const stopParentFail = gas.post({
    action: 'mnCatalogSetStatus',
    sessionToken: admin,
    table: 'Categories',
    id: cat.id,
    status: 'INACTIVE',
    reason: 'Kiểm tra ràng buộc danh mục con'
  });
  assert.equal(stopParentFail.success, false);

  const listedProds = gas.post({
    action: 'mnCatalogListProducts',
    sessionToken: customer.sessionToken,
    filters: { query: 'Ly thủy tinh' }
  });
  assert.equal(listedProds.success, true);
  assert.ok(listedProds.items.some(p => p.productId === prod.id && p.categoryName === 'Ly thủy tinh' && p.unitName === 'Thùng'));

  const wsFull = gas.post({ action: 'mnCatalogGetAdminWorkspace', sessionToken: admin });
  assert.equal(wsFull.success, true);
  assert.ok(wsFull.products.some(p => p.productId === prod.id && 'cartonQuantity' in p && 'specificationsJson' in p && 'galleryJson' in p));

  const updAddr = gas.post({
    action: 'mnCrmUpdateCustomerAddress',
    sessionToken: customer.sessionToken,
    addressId: addr.addressId,
    changes: { truck_access: true, parking_notes: 'Đỗ cổng B', delivery_time_note: '9h-11h', fragile_handling_note: 'Xếp riêng từng kiện' },
    reason: 'Bổ sung lưu ý giao hàng thủy tinh'
  });
  assert.equal(updAddr.success, true);
  const custAddrs = gas.post({ action: 'mnCrmListCustomerAddresses', sessionToken: customer.sessionToken });
  assert.equal(custAddrs.items[0].truck_access, true);
  assert.equal(custAddrs.items[0].fragile_handling_note, 'Xếp riêng từng kiện');

  const staffOrderDetail = gas.post({ action: 'mnOrderGetDetail', sessionToken: admin, orderId: draft.orderId });
  assert.equal(staffOrderDetail.success, true);
  assert.ok(Array.isArray(staffOrderDetail.events) && staffOrderDetail.events.length >= 2);
  assert.ok(Array.isArray(staffOrderDetail.allocations) && staffOrderDetail.allocations.length >= 1);
  assert.ok(Array.isArray(staffOrderDetail.shipments) && staffOrderDetail.shipments.length >= 1);
  assert.ok(Array.isArray(staffOrderDetail.receiptAllocations) && staffOrderDetail.receiptAllocations.length >= 1);
  assert.ok(staffOrderDetail.vatRequest && staffOrderDetail.vatRequest.eInvoice && staffOrderDetail.vatRequest.eInvoice.invoiceNumber === '00001234');

  const custOrderDetail = gas.post({ action: 'mnOrderGetDetail', sessionToken: customer.sessionToken, orderId: draft.orderId });
  assert.equal(custOrderDetail.success, true);
  assert.ok(custOrderDetail.vatRequest && custOrderDetail.vatRequest.eInvoice);
  assert.ok(Array.isArray(custOrderDetail.shipments) && custOrderDetail.shipments.length >= 1);

  const enrichedShp = gas.post({ action: 'mnDeliveryGetShipment', sessionToken: driver2.token, shipmentId: shp.shipmentId });
  assert.equal(enrichedShp.success, true);
  assert.equal(enrichedShp.items[0].sku, 'LG-CUP-350');
  assert.equal(enrichedShp.items[0].productName, 'Ly thủy tinh Lotus 350ml');
  assert.ok(enrichedShp.items[0].orderCode);

  const loy = gas.post({ action: 'mnFinanceGetLoyaltyBalance', sessionToken: customer.sessionToken });
  assert.equal(loy.success, true);
  assert.ok(Array.isArray(loy.transactions) && Array.isArray(loy.rewards) && Array.isArray(loy.redemptions));
});

test('Atomic bulk upserts (Categories, Products+Prices, Prices), CRM bulk import & Google Drive media manifest', () => {
  const { gas, admin } = setupFullEnvironment();

  // 1. Configure structured Google Drive Media folder tree
  const mediaCfg = gas.post({
    action: 'mnMediaSaveDriveAsset',
    sessionToken: admin,
    input: { mode: 'CONFIGURE_FOLDER' }
  });
  assert.equal(mediaCfg.success, true);
  assert.ok(mediaCfg.config.rootFolderId);
  assert.ok(mediaCfg.config.folders.products);
  assert.ok(mediaCfg.config.folders.categories);

  // 2. Bulk upsert hierarchical Categories in ONE atomic locked transaction
  gas.stats.flushCalls = 0;
  const bulkCats = gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: admin,
    input: {
      entity_type: 'CATEGORIES',
      reason: 'Nhập nhanh danh mục từ Excel',
      rows: [
        { category_code: 'CTG-BULK-1', category_name: 'Đồ Uống Bulk', parent_code: '', sort_order: 1, image_url: 'https://drive.google.com/file/d/1CatDriveImgId00000000000001/view?usp=sharing' },
        { category_code: 'CTG-BULK-2', category_name: 'Ly Giải Khát Bulk', parent_code: 'CTG-BULK-1', sort_order: 1 }
      ]
    }
  });
  assert.equal(bulkCats.success, true);
  assert.equal(bulkCats.created, 2);
  assert.equal(gas.stats.flushCalls, 1);

  const bulkUnits = gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: admin,
    input: {
      entity_type: 'UNITS',
      rows: [{ unit_code: 'SET6', unit_name: 'Bộ 6 cái' }]
    }
  });
  assert.equal(bulkUnits.success, true);
  assert.equal(bulkUnits.created, 1);

  const plBulk = gas.post({
    action: 'mnCatalogCreatePriceList',
    sessionToken: admin,
    input: {
      price_list_code: 'PL-BULK-RETAIL',
      price_list_name: 'Bảng giá lẻ Bulk',
      customer_type: 'RETAIL',
      valid_from: '2026-01-01T00:00:00Z',
      priority: 20
    }
  });
  assert.equal(plBulk.success, true);

  // 3. Bulk upsert tightly linked Products + Inline Price + Normalized Drive URLs in 1 transaction
  gas.stats.flushCalls = 0;
  const bulkProds = gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: admin,
    input: {
      entity_type: 'PRODUCTS',
      default_price_list_id: plBulk.id,
      reason: 'Nhập SP kèm giá và ảnh Drive',
      rows: [
        {
          sku: 'LG-BULK-101',
          product_name: 'Ly Bulk 300ml',
          category_code: 'CTG-BULK-2',
          unit_code: 'SET6',
          unit_price: 185000,
          min_quantity: 1,
          max_quantity: 9,
          carton_quantity: 12,
          main_image_url: 'https://drive.google.com/open?id=1ProdMainImgId0000000000001'
        },
        {
          sku: 'LG-BULK-102',
          product_name: 'Bình Bulk 1200ml',
          category_code: 'CTG-BULK-1',
          unit_code: 'SET6',
          unit_price: 320000,
          carton_quantity: 6
        }
      ]
    }
  });
  assert.equal(bulkProds.success, true);
  assert.equal(bulkProds.created, 2);
  assert.equal(bulkProds.linkedPrices, 2);
  assert.equal(gas.stats.flushCalls, 1);

  // 4. Bulk upsert tiered pricing in 1 transaction (1 update + 1 new tier)
  const bulkPrices = gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: admin,
    input: {
      entity_type: 'PRICES',
      price_list_id: plBulk.id,
      reason: 'Cập nhật giá bậc thang Excel',
      rows: [
        { sku: 'LG-BULK-101', unit_price: 179000, min_quantity: 1, max_quantity: 9 },
        { sku: 'LG-BULK-101', unit_price: 165000, min_quantity: 10 }
      ]
    }
  });
  assert.equal(bulkPrices.success, true);
  assert.equal(bulkPrices.updated, 1);
  assert.equal(bulkPrices.created, 1);

  // 5. Chunked WebP Drive Upload + Auto-Match by SKU + Portable Manifest Export
  const fakeImgB64 = Buffer.from('RIFF....WEBPVP8_DEMO_BYTES_1234567890').toString('base64');
  const mid = Math.ceil(fakeImgB64.length / 2);
  const up1 = gas.post({
    action: 'mnMediaSaveDriveAsset',
    sessionToken: admin,
    input: {
      mode: 'UPLOAD',
      scope: 'products',
      sub_key: 'lg-bulk-102',
      file_name: 'LG-BULK-102.webp',
      mime_type: 'image/webp',
      upload_id: 'UPL-CHUNK-0001',
      chunk_index: 0,
      total_chunks: 2,
      base64_data: fakeImgB64.slice(0, mid)
    }
  });
  assert.equal(up1.success, true);
  assert.equal(up1.staged, true);

  const up2 = gas.post({
    action: 'mnMediaSaveDriveAsset',
    sessionToken: admin,
    input: {
      mode: 'UPLOAD',
      scope: 'products',
      sub_key: 'lg-bulk-102',
      file_name: 'LG-BULK-102.webp',
      mime_type: 'image/webp',
      upload_id: 'UPL-CHUNK-0001',
      chunk_index: 1,
      total_chunks: 2,
      base64_data: fakeImgB64.slice(mid)
    }
  });
  assert.equal(up2.success, true);
  assert.match(up2.cdnUrl, /^https:\/\/lh3\.googleusercontent\.com\/d\/.*=w1200$/);

  const autoMatched = gas.post({
    action: 'mnMediaBindToEntity',
    sessionToken: admin,
    input: { autoMatchByFilename: true }
  });
  assert.equal(autoMatched.success, true);
  assert.ok(autoMatched.bindings.some(b => b.code === 'LG-BULK-102'));

  const mediaList = gas.post({ action: 'mnMediaList', sessionToken: admin, filters: {} });
  assert.equal(mediaList.success, true);
  assert.ok(mediaList.items.some(it => it.fileName === 'products/lg-bulk-102/lg-bulk-102.webp'));

  const manifest = gas.post({ action: 'mnMediaExportManifest', sessionToken: admin, filters: {} });
  assert.equal(manifest.success, true);
  assert.equal(manifest.storageProvider, 'GOOGLE_DRIVE');
  assert.ok(manifest.totalAssets >= 1);

  const sfCheck = gas.get({ action: 'storefront' });
  assert.equal(sfCheck.success, true);
  const sfProd1 = sfCheck.products.find(p => p.sku === 'LG-BULK-101');
  const sfProd2 = sfCheck.products.find(p => p.sku === 'LG-BULK-102');
  assert.equal(sfProd1.mainImageUrl, 'https://lh3.googleusercontent.com/d/1ProdMainImgId0000000000001=w1200');
  assert.equal(sfProd2.mainImageUrl, up2.cdnUrl);
  const sfCat1 = sfCheck.categories.find(c => c.categoryCode === 'CTG-BULK-1');
  const sfCat2 = sfCheck.categories.find(c => c.categoryCode === 'CTG-BULK-2');
  assert.equal(sfCat1.productCount, 2);
  assert.equal(sfCat2.productCount, 1);
  assert.equal(sfCat2.imageUrl, sfProd1.mainImageUrl);

  // 6. Atomic CRM Bulk Create Customers (Customers + Contacts + Addresses + SalesAssignments)
  gas.stats.flushCalls = 0;
  const crmBulk = gas.post({
    action: 'mnCrmBulkCreateCustomers',
    sessionToken: admin,
    input: {
      default_customer_type: 'HORECA',
      skipDuplicates: true,
      rows: [
        {
          customer_name: 'Khách sạn Bến Thành',
          phone: '0911222333',
          customer_type: 'HORECA',
          province: 'TP.HCM',
          district: 'Quận 1',
          address_line: '71 Lê Lợi',
          tax_code: '0309998887'
        },
        {
          customer_name: 'Khách sạn Bến Thành Trùng SĐT',
          phone: '0911222333',
          province: 'TP.HCM',
          address_line: '72 Lê Lợi'
        },
        {
          customer_name: 'Đại lý Thủy Tinh Chợ Lớn',
          phone: '0911222444',
          customer_type: 'AGENT',
          province: 'TP.HCM',
          district: 'Quận 5',
          address_line: '120 Trần Hưng Đạo'
        }
      ]
    }
  });
  assert.equal(crmBulk.success, true);
  assert.equal(crmBulk.created, 2);
  assert.equal(crmBulk.skippedCount, 1);
  assert.equal(gas.stats.flushCalls, 1);

  const bulkSearch = gas.post({
    action: 'mnCrmSearchCustomers',
    sessionToken: admin,
    filters: { query: 'Bến Thành', limit: 250 }
  });
  assert.equal(bulkSearch.success, true);
  assert.equal(bulkSearch.limit, 250);
  const btCust = bulkSearch.items.find(c => c.customerName === 'Khách sạn Bến Thành');
  assert.ok(btCust, 'Expected bulk customer in mnCrmSearchCustomers');
  assert.equal(btCust.province, 'TP.HCM');
  assert.equal(btCust.district, 'Quận 1');
  assert.equal(btCust.addressLine, '71 Lê Lợi');

  // 7. Auto-create default PL-RETAIL when bulk importing products with inline prices on fresh DB
  const freshEnv = setupFullEnvironment();
  assert.equal(freshEnv.gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: freshEnv.admin,
    input: { entity_type: 'CATEGORIES', rows: [{ category_code: 'CTG-AUTO', category_name: 'Ly Thủy Tinh Auto' }] }
  }).success, true);
  assert.equal(freshEnv.gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: freshEnv.admin,
    input: { entity_type: 'UNITS', rows: [{ unit_code: 'BO', unit_name: 'Bộ' }] }
  }).success, true);
  const autoPriceRes = freshEnv.gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: freshEnv.admin,
    input: {
      entity_type: 'PRODUCTS',
      rows: [{
        sku: 'VTC223-AUTO',
        product_name: 'Bộ 6 cốc Lotus VTC223',
        category_code: 'CTG-AUTO',
        unit_code: 'BO',
        unit_price: 87000
      }]
    }
  });
  assert.equal(autoPriceRes.success, true);
  assert.equal(autoPriceRes.created, 1);
  assert.equal(autoPriceRes.linkedPrices, 1);
  const autoSf = freshEnv.gas.get({ action: 'storefront' });
  const autoProd = autoSf.products.find(p => p.sku === 'VTC223-AUTO');
  assert.equal(autoProd.publicUnitPrice, 87000);
});

test('Full-schema serializer enrichments expose every backend domain entity & column cleanly', () => {
  const { gas, admin, customer } = setupFullEnvironment();

  // Seed category, unit, product with gallery/specs/dimensions, multi-tier price list, and delivery fee distance fields
  const cat = gas.post({ action: 'mnCatalogCreateCategory', sessionToken: admin, input: { category_code: 'CAT-S', category_name: 'Cốc Pha Lê' } });
  assert.equal(cat.success, true);
  const unit = gas.post({ action: 'mnCatalogCreateUnit', sessionToken: admin, input: { unit_code: 'HOP', unit_name: 'Hộp' } });
  assert.equal(unit.success, true);
  const prod = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: {
      sku: 'SKU-FULL-01', barcode: '8938500001111', product_name: 'Bộ 6 Cốc Pha Lê Full Schema',
      category_id: cat.id, unit_id: unit.id, brand: 'Lotus Glass', material: 'Crystal',
      volume_ml: 320, length_mm: 80, width_mm: 80, height_mm: 120, weight_gram: 260,
      carton_quantity: 8, carton_weight_kg: 14.5, description: 'Cốc full schema',
      main_image_url: 'https://lh3.googleusercontent.com/d/1FullImgMain=w1200-rw',
      gallery_json: JSON.stringify(['https://lh3.googleusercontent.com/d/1FullImgSide=w1200-rw']),
      specifications_json: JSON.stringify({ origin: 'Vietnam', dishwasherSafe: true, i18n: { en: { productName: 'Crystal Set' } } }),
      is_featured: true
    }
  });
  assert.equal(prod.success, true);
  const pl = gas.post({
    action: 'mnCatalogCreatePriceList',
    sessionToken: admin,
    input: { price_list_code: 'PL-RETAIL-FULL', price_list_name: 'Bảng giá lẻ bậc thang', customer_type: 'RETAIL', priority: 50, valid_from: '2026-01-01T00:00:00Z' }
  });
  assert.equal(pl.success, true);
  assert.equal(gas.post({
    action: 'mnCatalogCreatePriceListItem',
    sessionToken: admin,
    input: { price_list_id: pl.id, product_id: prod.id, unit_id: unit.id, unit_price: 120000, min_quantity: 1, max_quantity: 9 }
  }).success, true);
  assert.equal(gas.post({
    action: 'mnCatalogCreatePriceListItem',
    sessionToken: admin,
    input: { price_list_id: pl.id, product_id: prod.id, unit_id: unit.id, unit_price: 105000, min_quantity: 10 }
  }).success, true);
  assert.equal(gas.post({
    action: 'mnCatalogCreateTaxRule',
    sessionToken: admin,
    input: { rule_name: 'VAT 10% Full', customer_type: 'RETAIL', tax_rate: 10, tax_included: false, priority: 10, valid_from: '2026-01-01T00:00:00Z' }
  }).success, true);
  assert.equal(gas.post({
    action: 'mnCatalogCreateDeliveryFeeRule',
    sessionToken: admin,
    input: { rule_name: 'Giao Full', delivery_type: 'STANDARD', zone_code: '', min_distance_km: 0, max_distance_km: 15, base_fee: 25000, fee_per_km: 5000, min_fee: 20000, free_shipping_threshold: 1000000, valid_from: '2026-01-01T00:00:00Z', priority: 10 }
  }).success, true);

  // Public storefront check
  const sf = gas.get({ action: 'storefront' });
  const sfItem = sf.products.find(p => p.sku === 'SKU-FULL-01');
  assert.ok(sfItem);
  assert.equal(sfItem.barcode, '8938500001111');
  assert.equal(sfItem.unitCode, 'HOP');
  assert.equal(sfItem.publicUnitPrice, 120000);
  assert.equal(sfItem.priceTiers.length, 2);
  assert.equal(sfItem.priceTiers[1].unitPrice, 105000);
  assert.deepEqual(sfItem.galleryImages, ['https://lh3.googleusercontent.com/d/1FullImgSide=w1200-rw']);
  assert.equal(sfItem.specifications.origin, 'Vietnam');
  assert.equal(sfItem.taxRate, 10);

  // Authenticated customer product catalog & session profile fields
  const me = gas.post({ action: 'mnAuthMe', sessionToken: customer.sessionToken });
  assert.equal(me.user.customerType, 'RETAIL');
  assert.ok(me.user.customerCode);
  const custProds = gas.post({ action: 'mnCatalogListProducts', sessionToken: customer.sessionToken, filters: { query: 'SKU-FULL-01' } });
  assert.equal(custProds.items.length, 1);
  assert.equal(custProds.items[0].refPrice, 120000);
  assert.equal(custProds.items[0].priceTiers.length, 2);
  assert.equal(custProds.items[0].lengthMm, 80);

  // Admin catalog workspace + CRM + Inventory + Delivery + Finance + Promotions enrichment
  const adminWs = gas.post({ action: 'mnCatalogGetAdminWorkspace', sessionToken: admin });
  assert.equal(adminWs.deliveryFeeRules[0].minDistanceKm, 0);
  assert.equal(adminWs.deliveryFeeRules[0].feePerKm, 5000);
  assert.ok(Array.isArray(adminWs.tierRules));
  assert.ok(Array.isArray(adminWs.systemSettings));
  assert.ok(!adminWs.systemSettings.some(s => /PEPPER|SECRET/i.test(s.settingKey)));

  const crmRes = gas.post({ action: 'mnCrmSearchCustomers', sessionToken: admin, filters: { limit: 50 } });
  assert.equal(crmRes.success, true);
  assert.ok(Array.isArray(crmRes.tierRules));
  assert.ok(crmRes.items.length > 0 && 'customerSource' in crmRes.items[0] && 'contactName' in crmRes.items[0]);

  const invWs = gas.post({ action: 'mnInventoryGetStaffWorkspace', sessionToken: admin });
  assert.ok(Array.isArray(invWs.reservations));

  const delWs = gas.post({ action: 'mnDeliveryListStaffResources', sessionToken: admin });
  assert.ok(Array.isArray(delWs.shipments));

  const finWs = gas.post({ action: 'mnFinanceGetStaffWorkspace', sessionToken: admin });
  assert.ok(Array.isArray(finWs.loyaltyPrograms));
  assert.ok(Array.isArray(finWs.tierRules));

  const promoWs = gas.post({ action: 'mnPromotionGetAdminWorkspace', sessionToken: admin });
  assert.ok(Array.isArray(promoWs.ruleProducts));
  assert.ok(Array.isArray(promoWs.stackingRules));
  assert.ok(Array.isArray(promoWs.audienceRules));
  assert.ok(Array.isArray(promoWs.dispatches));
  assert.ok(Array.isArray(promoWs.claims));
  assert.ok(Array.isArray(promoWs.loyaltyPrograms));
});

test('Storefront zh-TW glossary/numeric guard, COUNTER_PICKUP without address & self-service change password', () => {
  const { gas, admin, customer } = setupFullEnvironment();

  gas.ctx.LanguageApp = {
    calls: 0,
    translate(text, _src, dst) {
      this.calls++;
      return String(text).split('\n[[MN_I18N_SEP_91]]\n').map(part => '[' + dst + '] ' + part).join('\n[[MN_I18N_SEP_91]]\n');
    }
  };

  const cat = gas.post({ action: 'mnCatalogCreateCategory', sessionToken: admin, input: { category_code: 'GLS-1', category_name: 'Ly thủy tinh' } });
  const uCai = gas.post({ action: 'mnCatalogCreateUnit', sessionToken: admin, input: { unit_code: 'CAI', unit_name: 'Cái' } });
  const uBo = gas.post({ action: 'mnCatalogCreateUnit', sessionToken: admin, input: { unit_code: 'BO', unit_name: 'Bộ' } });
  const uHop = gas.post({ action: 'mnCatalogCreateUnit', sessionToken: admin, input: { unit_code: 'HOP', unit_name: 'Hộp' } });
  assert.equal(cat.success && uCai.success && uBo.success && uHop.success, true);

  const p1 = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: { sku: 'LG-GLS-205', product_name: 'Ly thủy tinh 205ml', category_id: cat.id, unit_id: uCai.id, volume_ml: 205, description: '205 ml' }
  });
  const p2 = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: { sku: 'LG-SET-06', product_name: 'Bộ ly 6 chiếc', category_id: cat.id, unit_id: uBo.id }
  });
  const p3 = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: { sku: 'LG-BOX-01', product_name: 'Hộp quà pha lê', category_id: cat.id, unit_id: uHop.id }
  });
  const pl = gas.post({
    action: 'mnCatalogCreatePriceList',
    sessionToken: admin,
    input: { price_list_code: 'PL-RET', price_list_name: 'Bảng giá lẻ', customer_type: 'RETAIL', priority: 10, valid_from: '2026-01-01T00:00:00Z' }
  });
  assert.equal(pl.success, true);
  assert.equal(gas.post({
    action: 'mnCatalogCreateTaxRule',
    sessionToken: admin,
    input: { rule_name: 'VAT 8% Retail', customer_type: 'RETAIL', tax_rate: 8, tax_included: false, valid_from: '2026-01-01T00:00:00Z' }
  }).success, true);
  assert.equal(gas.post({ action: 'mnCatalogCreatePriceListItem', sessionToken: admin, input: { price_list_id: pl.id, product_id: p1.id, unit_id: uCai.id, unit_price: 25000 } }).success, true);
  assert.equal(gas.post({ action: 'mnCatalogCreatePriceListItem', sessionToken: admin, input: { price_list_id: pl.id, product_id: p2.id, unit_id: uBo.id, unit_price: 150000 } }).success, true);
  assert.equal(gas.post({ action: 'mnCatalogCreatePriceListItem', sessionToken: admin, input: { price_list_id: pl.id, product_id: p3.id, unit_id: uHop.id, unit_price: 220000 } }).success, true);

  const sfZh = gas.get({ action: 'storefront', lang: 'zh-TW' });
  assert.equal(sfZh.success, true);
  assert.equal(sfZh.language, 'zh-TW');
  const zh1 = sfZh.products.find(p => p.sku === 'LG-GLS-205');
  const zh2 = sfZh.products.find(p => p.sku === 'LG-SET-06');
  const zh3 = sfZh.products.find(p => p.sku === 'LG-BOX-01');
  assert.equal(zh1.unitName, '個');
  assert.equal(zh1.description, '205 ml');
  assert.equal(zh2.unitName, '組');
  assert.equal(zh3.unitName, '盒');

  // COUNTER_PICKUP option works without customer address
  const opts = gas.post({ action: 'mnCatalogListCustomerDeliveryOptions', sessionToken: customer.sessionToken, input: {} });
  assert.equal(opts.success, true);
  assert.ok(opts.items.some(o => o.deliveryType === 'COUNTER_PICKUP'));

  const quotePickup = gas.post({
    action: 'mnCatalogQuoteOrder',
    sessionToken: customer.sessionToken,
    input: { delivery_type: 'COUNTER_PICKUP', items: [{ product_id: p1.id, unit_id: uCai.id, quantity: 3 }] }
  });
  assert.equal(quotePickup.success, true);
  assert.equal(quotePickup.deliveryFee, 0);

  const draftPickup = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: customer.sessionToken,
    input: { idempotency_key: 'PICKUP-NOADDR-001', delivery_type: 'COUNTER_PICKUP', items: [{ product_id: p1.id, unit_id: uCai.id, quantity: 3 }] }
  });
  assert.equal(draftPickup.success, true);
  assert.equal(gas.post({ action: 'mnOrderConfirm', sessionToken: admin, orderId: draftPickup.orderId, reason: 'Khách lấy tại quầy' }).success, true);

  // Self-service password change enforces min length and rotates hash
  assert.equal(gas.post({
    action: 'mnAuthChangePassword',
    sessionToken: customer.sessionToken,
    input: { currentPassword: 'CustomerPass123', newPassword: 'short' }
  }).success, false);
  assert.equal(gas.post({
    action: 'mnAuthChangePassword',
    sessionToken: customer.sessionToken,
    input: { currentPassword: 'CustomerPass123', newPassword: 'CustomerPass456!' }
  }).success, true);
  assert.equal(gas.post({ action: 'mnAuthLogin', phone: '0988777666', password: 'CustomerPass123' }).success, false);
  assert.equal(gas.post({ action: 'mnAuthLogin', phone: '0988777666', password: 'CustomerPass456!' }).success, true);
});

test('KiotViet JSON staging, customer links, InboundReservations, TierRules, Loyalty Redemptions, Promo extensions & Operations workspace', () => {
  const { gas, admin, warehouse, driver1, customer } = setupFullEnvironment();

  // Setup master data + 1 delivered order (for SalesBacklog) + 1 open confirmed order (for InboundReservations)
  const cat = gas.post({ action: 'mnCatalogCreateCategory', sessionToken: admin, input: { category_code: 'CAT-OP', category_name: 'Ly Khuyến Mãi' } });
  const unit = gas.post({ action: 'mnCatalogCreateUnit', sessionToken: admin, input: { unit_code: 'THUNG', unit_name: 'Thùng' } });
  const prod = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: { sku: 'SKU-KV-01', product_name: 'Thùng 24 Ly Lotus', category_id: cat.id, unit_id: unit.id, carton_quantity: 1, weight_gram: 4000 }
  });
  const pl = gas.post({
    action: 'mnCatalogCreatePriceList',
    sessionToken: admin,
    input: { price_list_code: 'PL-OPS', price_list_name: 'Bảng giá vận hành', customer_type: 'RETAIL', priority: 1, valid_from: '2026-01-01T00:00:00Z' }
  });
  assert.equal(gas.post({ action: 'mnCatalogCreatePriceListItem', sessionToken: admin, input: { price_list_id: pl.id, product_id: prod.id, unit_id: unit.id, unit_price: 200000 } }).success, true);
  assert.equal(gas.post({
    action: 'mnCatalogCreateTaxRule',
    sessionToken: admin,
    input: { rule_name: 'VAT 8% OPS', customer_type: 'RETAIL', tax_rate: 8, tax_included: false, valid_from: '2026-01-01T00:00:00Z' }
  }).success, true);
  assert.equal(gas.post({
    action: 'mnCatalogSetDeliveryZoneMap',
    sessionToken: admin,
    rules: [{ province: 'TP.HCM', district: 'Quận 5', zone_code: 'HCM_Q5' }]
  }).success, true);
  assert.equal(gas.post({
    action: 'mnCatalogCreateDeliveryFeeRule',
    sessionToken: admin,
    input: { rule_name: 'Nội thành OPS', delivery_type: 'STANDARD', zone_code: 'HCM_Q5', base_fee: 20000, valid_from: '2026-01-01T00:00:00Z', priority: 1 }
  }).success, true);

  const addr = gas.post({
    action: 'mnCrmAddCustomerAddress',
    sessionToken: customer.sessionToken,
    input: { idempotency_key: 'ADDR-OPS-0001', recipient_name: 'Chị Lan', recipient_phone: '0988777666', address_line: '88 Hải Thượng Lãn Ông', ward: 'Phường 10', district: 'Quận 5', province: 'TP.HCM', is_default: true }
  });
  assert.equal(addr.success, true);
  const addrOpts = gas.post({ action: 'mnCatalogListCustomerDeliveryOptions', sessionToken: customer.sessionToken, input: { address_id: addr.addressId } });
  assert.equal(addrOpts.success, true, 'Delivery options with address failed: ' + JSON.stringify(addrOpts));
  assert.ok(addrOpts.items.some(o => o.deliveryType === 'STANDARD'));
  const wh = gas.post({ action: 'mnInventoryCreateWarehouse', sessionToken: admin, input: { warehouse_code: 'WH-OPS', warehouse_name: 'Kho Chợ Lớn', address_text: '88 Hải Thượng Lãn Ông, Q5' } });
  assert.equal(wh.success, true);
  const rcv = gas.post({
    action: 'mnInventoryCreateStockReceipt',
    sessionToken: warehouse.token,
    input: { idempotency_key: 'RCV-OPS-0001', warehouse_id: wh.id, source_type: 'PURCHASE', items: [{ product_id: prod.id, unit_id: unit.id, quantity_received: 5, quantity_expected: 5 }] }
  });
  assert.equal(rcv.success, true);
  assert.equal(gas.post({ action: 'mnInventoryConfirmStockReceipt', sessionToken: warehouse.token, receiptId: rcv.receiptId, reason: 'Đủ hàng' }).success, true);

  const ordDone = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: customer.sessionToken,
    input: { idempotency_key: 'ORD-DONE-0001', address_id: addr.addressId, delivery_type: 'STANDARD', items: [{ product_id: prod.id, unit_id: unit.id, quantity: 2 }] }
  });
  assert.equal(gas.post({ action: 'mnOrderConfirm', sessionToken: admin, orderId: ordDone.orderId, reason: 'Xác nhận đơn 1' }).success, true);
  assert.equal(gas.post({ action: 'mnInventoryAllocateOrder', sessionToken: warehouse.token, orderId: ordDone.orderId, warehouseId: wh.id, idempotencyKey: 'ALLOC-DONE-01' }).success, true);
  const doneDetail = gas.post({ action: 'mnOrderGetDetail', sessionToken: admin, orderId: ordDone.orderId });
  const veh = gas.post({ action: 'mnDeliveryCreateVehicle', sessionToken: admin, input: { vehicle_code: 'VAN-OPS', license_plate: '51D-99999', vehicle_type: 'VAN', payload_capacity_kg: 800 } });
  const shp = gas.post({
    action: 'mnDeliveryPlanShipment',
    sessionToken: warehouse.token,
    input: { idempotency_key: 'SHP-OPS-0001', warehouse_id: wh.id, vehicle_id: veh.id, driver_user_id: driver1.userId, items: [{ order_item_id: doneDetail.items[0].order_item_id, quantity_loaded: 2 }] }
  });
  assert.equal(gas.post({ action: 'mnDeliveryDispatchShipment', sessionToken: warehouse.token, shipmentId: shp.shipmentId }).success, true);
  const shpDet = gas.post({ action: 'mnDeliveryGetShipment', sessionToken: driver1.token, shipmentId: shp.shipmentId });
  assert.equal(gas.post({
    action: 'mnDeliveryUpdateItem',
    sessionToken: driver1.token,
    shipmentItemId: shpDet.items[0].shipment_item_id,
    input: { quantity_delivered: 2, quantity_failed: 0, quantity_returned: 0, notes: 'Giao đủ' }
  }).shipmentStatus, 'DELIVERED');

  // 1. KiotViet 35-col customer & 39-col order JSON staging -> inspect -> commit -> link -> note review
  const kvCustHeaders = [
    'Loại khách', 'Chi nhánh tạo', 'Mã khách hàng', 'Tên khách hàng', 'Điện thoại',
    'Địa chỉ', 'Khu vực giao hàng', 'Phường/Xã', 'Ngày sinh', 'Giới tính', 'Email',
    'Facebook', 'Nhóm khách hàng', 'Ghi chú', 'Tên người mua (xuất HĐ)',
    'Tên công ty (xuất HĐ)', 'Địa chỉ chi tiết (xuất HĐ)',
    'Tỉnh/Thành phố (xuất HĐ)', 'Phường/Xã (xuất HĐ)', 'MST (xuất HĐ)',
    'Số CCCD/CMND (xuất HĐ)', 'Số hộ chiếu (xuất HĐ)', 'MSĐVCQHVNS (xuất HĐ)',
    'Email (xuất HĐ)', 'SĐT (xuất HĐ)', 'Ngân hàng (xuất HĐ)',
    'Số TK ngân hàng (xuất HĐ)', 'Người phụ trách', 'Người tạo', 'Ngày tạo',
    'Ngày giao dịch cuối', 'Nợ cần thu hiện tại', 'Tổng bán',
    'Tổng bán trừ trả hàng', 'Trạng thái'
  ];
  const makeKvCustRow = overrides => Object.assign(Object.fromEntries(kvCustHeaders.map(h => [h, ''])), overrides);
  const kvCStart = gas.post({ action: 'mnKvStartCustomerImport', sessionToken: admin, options: { importMethod: 'MANUAL' } });
  assert.equal(kvCStart.success, true);
  const kvCStage = gas.post({
    action: 'mnKvStageCustomerRows',
    sessionToken: admin,
    batchId: kvCStart.batchId,
    rows: [
      makeKvCustRow({ 'Loại khách': 'Công ty', 'Chi nhánh tạo': 'MN_PPTANSAIGON', 'Mã khách hàng': 'KV-C001', 'Tên khách hàng': 'Công Ty Thủy Tinh Minh Anh', 'Điện thoại': '0988777666', 'Trạng thái': 'Đang hoạt động' }),
      makeKvCustRow({ 'Loại khách': 'Cá nhân', 'Chi nhánh tạo': 'CHI_NHANH_KHAC', 'Mã khách hàng': 'KV-OTHER', 'Tên khách hàng': 'Ngoài phạm vi', 'Điện thoại': '0911000999' })
    ]
  });
  assert.equal(kvCStage.stagedCount, 1);
  assert.equal(kvCStage.filteredOutOfScope, 1);
  assert.equal(gas.post({ action: 'mnKvInspectCustomerImport', sessionToken: admin, batchId: kvCStart.batchId }).success, true);
  assert.equal(gas.post({ action: 'mnKvCommitCustomerImport', sessionToken: admin, batchId: kvCStart.batchId }).success, true);

  const kvOrdHeaders = [
    'Chi nhánh xử lý', 'Chi nhánh tạo', 'Mã đặt hàng', 'Mã hóa đơn', 'Thời gian',
    'Thời gian tạo', 'Mã khách hàng', 'Tên khách hàng', 'Điện thoại',
    'Địa chỉ (Khách hàng)', 'Khu vực (Khách hàng)', 'Phường/Xã (Khách hàng)',
    'Người nhận đặt', 'Kênh bán', 'Người tạo', 'Ghi chú', 'Tổng tiền hàng',
    'Giảm giá phiếu đặt', 'Khách cần trả', 'Khách đã trả', 'Tiền mặt', 'Thẻ', 'ĐVT',
    'Chuyển khoản', 'Ví', 'Điểm', 'Thời gian giao hàng', 'Trạng thái', 'Mã hàng',
    'Mã vạch', 'Tên hàng', 'Thương hiệu', 'Ghi chú hàng hóa', 'Số lượng',
    'Đơn giá', 'Giảm giá %', 'Giảm giá', 'Giá bán', 'Thành tiền'
  ];
  const makeKvOrdRow = overrides => Object.assign(Object.fromEntries(kvOrdHeaders.map(h => [h, ''])), overrides);
  const kvOStart = gas.post({ action: 'mnKvStartOrderImport', sessionToken: admin, options: { importMethod: 'MANUAL' } });
  assert.equal(kvOStart.success, true);
  const kvOStage = gas.post({
    action: 'mnKvStageOrderRows',
    sessionToken: admin,
    batchId: kvOStart.batchId,
    rows: [makeKvOrdRow({
      'Chi nhánh xử lý': 'MN_PPTANSAIGON', 'Chi nhánh tạo': 'MN_PPTANSAIGON',
      'Mã đặt hàng': 'DH-KV-9001', 'Thời gian': '2026-12-04 09:00:00',
      'Mã khách hàng': 'KV-C001', 'Tên khách hàng': 'Công Ty Thủy Tinh Minh Anh', 'Điện thoại': '0988777666',
      'Ghi chú': 'Khách cần xuất hóa đơn riêng cuối tuần',
      'Tổng tiền hàng': 1000000, 'Khách cần trả': 1000000, 'ĐVT': 'Thùng',
      'Trạng thái': 'Phiếu tạm', 'Mã hàng': 'SKU-KV-01', 'Tên hàng': 'Thùng 24 Ly Lotus',
      'Số lượng': 5, 'Đơn giá': 200000, 'Giá bán': 200000, 'Thành tiền': 1000000
    })]
  });
  assert.equal(kvOStage.readyCount, 1);
  const kvOInsp = gas.post({ action: 'mnKvInspectOrderImport', sessionToken: admin, batchId: kvOStart.batchId });
  assert.equal(kvOInsp.success, true, 'Inspect order failed: ' + JSON.stringify(kvOInsp));
  const kvOCommit = gas.post({ action: 'mnKvCommitOrderImport', sessionToken: admin, batchId: kvOStart.batchId });
  assert.equal(kvOCommit.success, true, 'Commit order failed: ' + JSON.stringify(kvOCommit));

  const kvWs1 = gas.post({ action: 'mnKvGetWorkspace', sessionToken: admin });
  assert.equal(kvWs1.success, true);
  assert.equal(kvWs1.sourceCustomers.length, 1);
  assert.equal(kvWs1.sourceOrders.length, 1);
  assert.equal(kvWs1.sourceItems.length, 1);
  assert.ok(kvWs1.noteReviews.length >= 1);

  const matches = gas.post({ action: 'mnKvSuggestCustomerMatches', sessionToken: admin, kvCustomerId: kvWs1.sourceCustomers[0].kvCustomerId });
  assert.ok(matches.candidates.some(c => c.customerId === customer.user.customerId));

  const linkRes = gas.post({
    action: 'mnKvCreateCustomerLink',
    sessionToken: admin,
    kvCustomerId: kvWs1.sourceCustomers[0].kvCustomerId,
    customerId: customer.user.customerId,
    matchMethod: 'PHONE',
    confidence: 0.95
  });
  assert.equal(linkRes.success, true);
  assert.equal(gas.post({ action: 'mnKvReviewCustomerLink', sessionToken: admin, linkId: linkRes.linkId, decision: 'APPROVED', note: 'Khớp SĐT 0988777666' }).success, true);
  assert.equal(gas.post({ action: 'mnKvReviewNote', sessionToken: admin, noteReviewId: kvWs1.noteReviews[0].noteReviewId, decision: 'APPROVED', reviewNote: 'Đã ghi chú kế toán' }).success, true);

  // InboundReservation linking KVSourceItem -> new open SalesOrderItem
  const ordOpen = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: customer.sessionToken,
    input: { idempotency_key: 'ORD-INB-0001', delivery_type: 'COUNTER_PICKUP', items: [{ product_id: prod.id, unit_id: unit.id, quantity: 3 }] }
  });
  assert.equal(gas.post({ action: 'mnOrderConfirm', sessionToken: admin, orderId: ordOpen.orderId, reason: 'Chờ hàng từ KiotViet' }).success, true);
  const openDetail = gas.post({ action: 'mnOrderGetDetail', sessionToken: admin, orderId: ordOpen.orderId });
  const inbRes = gas.post({
    action: 'mnInventoryCreateInboundReservation',
    sessionToken: warehouse.token,
    input: {
      idempotency_key: 'INB-RES-0001',
      kv_item_id: kvWs1.sourceItems[0].kvItemId,
      order_item_id: openDetail.items[0].order_item_id,
      quantity_committed: 2
    }
  });
  assert.equal(inbRes.success, true, 'InboundReservation failed: ' + JSON.stringify(inbRes));
  const invWs = gas.post({ action: 'mnInventoryGetStaffWorkspace', sessionToken: warehouse.token });
  assert.ok(invWs.kvSourceItems.length >= 1 && invWs.openOrderItems.length >= 1 && invWs.reservations.some(r => r.type === 'INBOUND' && r.remaining === 2));

  // 2. CRM Tier Rule + Finance Loyalty Program, Reward Catalog & Redemption Review with Point Refund
  assert.equal(gas.post({
    action: 'mnCrmSaveTierRule',
    sessionToken: admin,
    input: { tier_code: 'GOLD', tier_name: 'Hạng Vàng', min_purchase_amount: 50000000, evaluation_period: 'YEARLY' }
  }).success, true);
  assert.equal(gas.post({
    action: 'mnFinanceSaveLoyaltyProgram',
    sessionToken: admin,
    input: { program_code: 'LOYAL-2026', program_name: 'Tích điểm Lotus 2026', program_issuer: 'NPP_INTERNAL', base_amount_per_point: 10000, base_points_per_unit: 1 }
  }).success, true);
  const rw = gas.post({
    action: 'mnFinanceSaveReward',
    sessionToken: admin,
    input: { reward_code: 'VOUCHER-50K', reward_name: 'Voucher 50.000đ', reward_type: 'VOUCHER', points_required: 20, reward_value: 50000, stock_quantity: '' }
  });
  assert.equal(rw.success, true);
  const adj = gas.post({
    action: 'mnFinanceAdjustLoyalty',
    sessionToken: admin,
    input: { customer_id: customer.user.customerId, points_change: 50, idempotency_key: 'PTS-SEED-0001', reason: 'Thưởng khai trương' }
  });
  assert.equal(adj.success, true, 'Adjust failed: ' + JSON.stringify(adj));
  assert.equal(adj.balanceAfter, 50);
  const rdm = gas.post({
    action: 'mnFinanceRedeemReward',
    sessionToken: customer.sessionToken,
    input: { reward_id: rw.rewardId, idempotency_key: 'RDM-TEST-0001' }
  });
  assert.equal(rdm.success, true, 'Redeem failed: ' + JSON.stringify(rdm));
  assert.equal(rdm.balanceAfter, 30);
  // Rejecting a redemption must refund the 20 points back to 50
  const rdmRev = gas.post({
    action: 'mnFinanceReviewRedemption',
    sessionToken: admin,
    redemptionId: rdm.redemptionId,
    decision: 'REJECTED',
    notes: 'Hết đợt phát hành voucher'
  });
  assert.equal(rdmRev.success, true, 'Review redemption failed: ' + JSON.stringify(rdmRev));
  assert.equal(rdmRev.status, 'REJECTED');
  assert.equal(gas.post({ action: 'mnFinanceGetLoyaltyBalance', sessionToken: customer.sessionToken }).balance, 50);

  // 3. Promotions extended schema tables + IN_APP Dispatch notification
  const notice = gas.post({
    action: 'mnPromotionCreateNotice',
    sessionToken: admin,
    input: { notice_code: 'TB-EXT-01', issuer_name: 'Lotus Glass HQ', notice_title: 'KM Mở rộng', source_checksum: 'b'.repeat(64), source_format: 'PDF', transcription_text: 'Chi tiết KM mở rộng' }
  });
  assert.equal(gas.post({ action: 'mnPromotionReviewNotice', sessionToken: admin, noticeId: notice.id, decision: 'APPROVE' }).success, true);
  const camp = gas.post({
    action: 'mnPromotionCreateCampaign',
    sessionToken: admin,
    input: { notice_id: notice.id, campaign_code: 'CAMP-EXT-01', campaign_name: 'Chiến dịch Mở rộng', campaign_type: 'SEASONAL', stacking_mode: 'ALLOW_LIST_ONLY', source_rule_completeness: 'COMPLETE' }
  });
  assert.equal(camp.success, true, 'Camp failed: ' + JSON.stringify(camp));
  const nowMs = Date.now();
  assert.equal(gas.post({ action: 'mnPromotionCreateWindow', sessionToken: admin, input: { campaign_id: camp.id, window_type: 'ORDER', starts_at: new Date(nowMs - 3600000).toISOString(), ends_at: new Date(nowMs + 86400000).toISOString() } }).success, true);
  const rule = gas.post({ action: 'mnPromotionCreateRule', sessionToken: admin, input: { campaign_id: camp.id, rule_code: 'R-EXT-1', rule_name: 'Giảm SP KV', rule_type: 'FIXED_DISCOUNT', rule_group: 'SKU', conditions_json: '{}', calculation_json: '{"amount":10000}', source_clause: 'Điều 1 TB-EXT-01' } });
  assert.equal(rule.success, true, 'Rule failed: ' + JSON.stringify(rule));
  const benefit = gas.post({ action: 'mnPromotionCreateBenefit', sessionToken: admin, input: { promotion_rule_id: rule.id, benefit_type: 'DIRECT_DISCOUNT', benefit_value: 10000, fulfillment_method: 'INVOICE_DEDUCTION', source_wording: 'Giảm 10k trực tiếp', is_confirmed: true } });
  assert.equal(benefit.success, true, 'Benefit failed: ' + JSON.stringify(benefit));
  assert.equal(gas.post({ action: 'mnPromotionReviewRule', sessionToken: admin, ruleId: rule.id, decision: 'CONFIRM' }).success, true);
  assert.equal(gas.post({ action: 'mnPromotionApproveCampaign', sessionToken: admin, campaignId: camp.id }).success, true);
  assert.equal(gas.post({ action: 'mnPromotionSetCampaignStatus', sessionToken: admin, campaignId: camp.id, status: 'ACTIVE', reason: 'Kích hoạt' }).success, true);

  assert.equal(gas.post({ action: 'mnPromotionAddRuleProduct', sessionToken: admin, input: { promotion_rule_id: rule.id, product_id: prod.id, match_mode: 'EXACT_SKU', min_quantity: 1 } }).success, true);
  assert.equal(gas.post({ action: 'mnPromotionAddStackingRule', sessionToken: admin, input: { campaign_id: camp.id, other_campaign_code: 'DEC-2026-PROMO', compatibility: 'ALLOW', precedence: 1 } }).success, true);
  assert.equal(gas.post({ action: 'mnPromotionAddAudienceRule', sessionToken: admin, input: { campaign_id: camp.id, audience_type: 'ALL_CUSTOMERS', is_confirmed: true } }).success, true);
  assert.equal(gas.post({ action: 'mnPromotionCreateDispatch', sessionToken: admin, input: { campaign_id: camp.id, dispatch_name: 'Gửi App toàn bộ', channel: 'IN_APP', message: 'Ưu đãi mới đã mở!' } }).sentCount >= 1, true);
  const claim = gas.post({ action: 'mnPromotionSaveClaim', sessionToken: admin, input: { campaign_id: camp.id, promotion_benefit_id: benefit.id, customer_id: customer.user.customerId, claim_quantity: 1, claim_value: 10000 } });
  assert.equal(claim.success, true);
  assert.equal(gas.post({ action: 'mnPromotionSaveClaim', sessionToken: admin, input: { promotion_claim_id: claim.claimId, claim_status: 'FULFILLED' } }).claimStatus, 'FULFILLED');

  const promoWs = gas.post({ action: 'mnPromotionGetAdminWorkspace', sessionToken: admin });
  assert.equal(promoWs.ruleProducts.length, 1);
  assert.equal(promoWs.stackingRules.length, 1);
  assert.equal(promoWs.audienceRules.length, 1);
  assert.equal(promoWs.dispatches.length, 1);
  assert.equal(promoWs.claims.length, 1);

  // 4. Operations Workspace: WorkSchedules, SalesBacklog/SubmissionBatches, Notifications, SystemSettings guard
  const schedReq = gas.post({
    action: 'mnOpsSaveWorkSchedule',
    sessionToken: warehouse.token,
    input: { work_date: '2026-12-20', shift_code: 'DAY', is_working_day: true, start_time: '08:00', end_time: '17:30', notes: 'Trực kho kiểm cuối năm' }
  });
  assert.equal(schedReq.status, 'REQUESTED');
  assert.equal(gas.post({ action: 'mnOpsSaveWorkSchedule', sessionToken: admin, input: { action: 'REVIEW', scheduleId: schedReq.scheduleId, decision: 'APPROVED', notes: 'OK' } }).status, 'APPROVED');

  const opsStaffWs1 = gas.post({ action: 'mnOpsGetWorkspace', sessionToken: admin });
  assert.ok(opsStaffWs1.eligibleOrders.some(o => o.orderId === ordDone.orderId));
  const subBatch = gas.post({ action: 'mnOpsManageBacklogBatch', sessionToken: admin, input: { orderIds: [ordDone.orderId], submission_mode: 'CONSOLIDATED', notes: 'Chốt đợt 1' } });
  assert.equal(subBatch.totalOrders, 1);
  assert.equal(gas.post({ action: 'mnOpsManageBacklogBatch', sessionToken: admin, input: { action: 'REVIEW', submissionBatchId: subBatch.submissionBatchId, decision: 'APPROVED' } }).status, 'APPROVED');

  const custOps1 = gas.post({ action: 'mnOpsGetWorkspace', sessionToken: customer.sessionToken });
  assert.ok(custOps1.unreadCount >= 1);
  assert.equal(gas.post({ action: 'mnOpsMarkNotificationRead', sessionToken: customer.sessionToken, markAll: true }).success, true);
  assert.equal(gas.post({ action: 'mnOpsGetWorkspace', sessionToken: customer.sessionToken }).unreadCount, 0);

  // Security guard on secret system settings + allowed update on public setting
  assert.equal(gas.post({ action: 'mnOpsSaveSystemSetting', sessionToken: admin, input: { setting_key: 'MN_AUTH_PASSWORD_PEPPER_V1', setting_value: 'hacked' } }).success, false);
  assert.equal(gas.post({ action: 'mnOpsSaveSystemSetting', sessionToken: admin, input: { setting_key: 'STORE_HOTLINE', setting_value: '1800 6639', setting_group: 'STOREFRONT', description: 'Hotline chính thức' } }).success, true);
  const opsAfterSet = gas.post({ action: 'mnOpsGetWorkspace', sessionToken: admin });
  assert.ok(opsAfterSet.systemSettings.some(s => s.settingKey === 'STORE_HOTLINE'));
  assert.ok(!opsAfterSet.systemSettings.some(s => /PEPPER|SECRET|PASSWORD|TOKEN/i.test(s.settingKey)));
});

test('Packaging hierarchy (6x12=72, 12x18=216, 1 Lo=12), derived unit quoting, smart customer unit history preference & storefront sync', () => {
  const { gas, admin, customer } = setupFullEnvironment();

  // 1. Category description update & TaxRules change immediately bust public storefront cache
  const cat = gas.post({
    action: 'mnCatalogCreateCategory',
    sessionToken: admin,
    input: { category_code: 'GLASS-BOX', category_name: 'Bộ Ly Hộp', description: 'Mô tả ban đầu' }
  });
  assert.equal(cat.success, true);

  const uCai = gas.post({
    action: 'mnCatalogCreateUnit',
    sessionToken: admin,
    input: { unit_code: 'CAI', unit_name: 'Cái' }
  });
  assert.equal(uCai.success, true);

  const prod = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: {
      sku: 'VTC-PACK-72',
      product_name: 'Ly Thủy Tinh 6x12',
      category_id: cat.id,
      unit_id: uCai.id,
      weight_gram: 180,
      is_featured: true
    }
  });
  assert.equal(prod.success, true);

  const sf1 = gas.post({ action: 'mnPublicStorefront' });
  assert.equal(sf1.categories.find(c => c.categoryId === cat.id).description, 'Mô tả ban đầu');

  const upCat = gas.post({
    action: 'mnCatalogUpdateCategory',
    sessionToken: admin,
    categoryId: cat.id,
    changes: { description: 'Mô tả mới đồng bộ tức thì sang Customer' },
    reason: 'Cập nhật mô tả danh mục'
  });
  assert.equal(upCat.success, true);

  const taxRes = gas.post({
    action: 'mnCatalogCreateTaxRule',
    sessionToken: admin,
    input: { rule_name: 'VAT 8% Toàn bộ', customer_type: 'RETAIL', tax_rate: 8, tax_included: false, priority: 50, valid_from: '2026-01-01T00:00:00Z' }
  });
  assert.equal(taxRes.success, true);

  // 2. Atomic packaging setup (6 x 12 = 72) + multi-unit prices (CAI & THUNG; HOP & LO derived automatically)
  const setupRes = gas.post({
    action: 'mnCatalogSetupProductPackaging',
    sessionToken: admin,
    input: {
      product_id: prod.id,
      pieces_per_box: 6,
      boxes_per_carton: 12,
      pieces_per_dozen: 12,
      prices: { CAI: 10000, THUNG: 684000 }
    }
  });
  assert.equal(setupRes.success, true, 'Setup packaging failed: ' + JSON.stringify(setupRes));
  assert.equal(setupRes.cartonQuantity, 72);
  assert.equal(setupRes.packaging.formula, '6 × 12 = 72');

  const sf2 = gas.post({ action: 'mnPublicStorefront' });
  assert.equal(sf2.categories.find(c => c.categoryId === cat.id).description, 'Mô tả mới đồng bộ tức thì sang Customer');
  const sfProd = sf2.products.find(p => p.productId === prod.id);
  assert.equal(sfProd.taxRate, 8);
  assert.equal(sfProd.cartonQuantity, 72);
  assert.equal(sfProd.packaging.formula, '6 × 12 = 72');
  const sfCai = sfProd.unitOptions.find(o => o.canonicalCode === 'CAI');
  const sfHop = sfProd.unitOptions.find(o => o.canonicalCode === 'HOP');
  const sfLo = sfProd.unitOptions.find(o => o.canonicalCode === 'LO');
  const sfThung = sfProd.unitOptions.find(o => o.canonicalCode === 'THUNG');
  assert.equal(sfCai.unitPrice, 10000);
  assert.equal(sfHop.unitPrice, 60000);
  assert.equal(sfHop.isDerived, true);
  assert.equal(sfLo.unitPrice, 120000);
  assert.equal(sfLo.pieceFactor, 12);
  assert.equal(sfThung.unitPrice, 684000);
  assert.equal(sfThung.isDerived, false);

  // 3. Direct & derived unit quoting + order snapshot conversion metadata
  const qHop = gas.post({
    action: 'mnCatalogQuotePrice',
    sessionToken: customer.sessionToken,
    input: { product_id: prod.id, unit_id: sfHop.unitId, quantity: 2 }
  });
  assert.equal(qHop.unitPrice, 60000);
  assert.equal(qHop.unitFactor, 6);
  assert.equal(qHop.derivedFromUnitCode, 'CAI');

  const qThung = gas.post({
    action: 'mnCatalogQuotePrice',
    sessionToken: customer.sessionToken,
    input: { product_id: prod.id, unit_id: sfThung.unitId, quantity: 1 }
  });
  assert.equal(qThung.unitPrice, 684000);
  assert.equal(qThung.unitFactor, 72);
  assert.equal(qThung.derivedFromUnitCode, '');

  const draftOrd = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: customer.sessionToken,
    input: {
      idempotency_key: 'ORD-PACK-72-001',
      delivery_type: 'COUNTER_PICKUP',
      items: [{ product_id: prod.id, unit_id: sfThung.unitId, quantity: 2 }]
    }
  });
  assert.equal(draftOrd.success, true, 'Counter order failed: ' + JSON.stringify(draftOrd));
  const custDetail = gas.post({ action: 'mnOrderGetDetail', sessionToken: customer.sessionToken, orderId: draftOrd.orderId });
  assert.equal(custDetail.success, true);
  assert.equal(custDetail.items[0].quantity_ordered, 2);
  const detail = gas.post({ action: 'mnOrderGetDetail', sessionToken: admin, orderId: draftOrd.orderId });
  assert.equal(detail.success, true);
  const snap = JSON.parse(detail.order.pricing_snapshot_json);
  assert.equal(snap.lines[0].unit_factor, 72);
  assert.equal(snap.lines[0].base_unit_code, 'CAI');
  assert.equal(snap.lines[0].base_equivalent_quantity, 144);

  // 4. Smart customer unit detection from Backend 2 SalesOrders + approved KiotViet order history
  const kvCustHeaders = [
    'Loại khách', 'Chi nhánh tạo', 'Mã khách hàng', 'Tên khách hàng', 'Điện thoại',
    'Địa chỉ', 'Khu vực giao hàng', 'Phường/Xã', 'Ngày sinh', 'Giới tính', 'Email',
    'Facebook', 'Nhóm khách hàng', 'Ghi chú', 'Tên người mua (xuất HĐ)',
    'Tên công ty (xuất HĐ)', 'Địa chỉ chi tiết (xuất HĐ)',
    'Tỉnh/Thành phố (xuất HĐ)', 'Phường/Xã (xuất HĐ)', 'MST (xuất HĐ)',
    'Số CCCD/CMND (xuất HĐ)', 'Số hộ chiếu (xuất HĐ)', 'MSĐVCQHVNS (xuất HĐ)',
    'Email (xuất HĐ)', 'SĐT (xuất HĐ)', 'Ngân hàng (xuất HĐ)',
    'Số TK ngân hàng (xuất HĐ)', 'Người phụ trách', 'Người tạo', 'Ngày tạo',
    'Ngày giao dịch cuối', 'Nợ cần thu hiện tại', 'Tổng bán',
    'Tổng bán trừ trả hàng', 'Trạng thái'
  ];
  const makeKvCustRow = overrides => Object.assign(Object.fromEntries(kvCustHeaders.map(h => [h, ''])), overrides);
  const kvCustBatch = gas.post({ action: 'mnKvStartCustomerImport', sessionToken: admin, options: { importMethod: 'MANUAL' } });
  const kvCustStg = gas.post({
    action: 'mnKvStageCustomerRows',
    sessionToken: admin,
    batchId: kvCustBatch.batchId,
    rows: [makeKvCustRow({
      'Loại khách': 'Công ty',
      'Chi nhánh tạo': 'MN_PPTANSAIGON',
      'Mã khách hàng': 'KHKV-THUNG-01',
      'Tên khách hàng': customer.user.fullName,
      'Điện thoại': '0988777666',
      'Trạng thái': 'Đang hoạt động'
    })]
  });
  assert.equal(kvCustStg.stagedCount, 1);
  assert.equal(gas.post({ action: 'mnKvInspectCustomerImport', sessionToken: admin, batchId: kvCustBatch.batchId }).success, true);
  assert.equal(gas.post({ action: 'mnKvCommitCustomerImport', sessionToken: admin, batchId: kvCustBatch.batchId }).success, true);

  const kvWs1 = gas.post({ action: 'mnKvGetWorkspace', sessionToken: admin });
  const kvCust = kvWs1.sourceCustomers.find(c => c.sourceCustomerCode === 'KHKV-THUNG-01');
  const lk = gas.post({
    action: 'mnKvCreateCustomerLink',
    sessionToken: admin,
    kvCustomerId: kvCust.kvCustomerId,
    customerId: customer.user.customerId,
    matchMethod: 'PHONE',
    confidence: 1
  });
  assert.equal(lk.success, true);
  assert.equal(gas.post({ action: 'mnKvReviewCustomerLink', sessionToken: admin, linkId: lk.linkId, decision: 'APPROVED', note: 'Khớp SĐT' }).success, true);

  const kvOrdHeaders = [
    'Chi nhánh xử lý', 'Chi nhánh tạo', 'Mã đặt hàng', 'Mã hóa đơn', 'Thời gian',
    'Thời gian tạo', 'Mã khách hàng', 'Tên khách hàng', 'Điện thoại',
    'Địa chỉ (Khách hàng)', 'Khu vực (Khách hàng)', 'Phường/Xã (Khách hàng)',
    'Người nhận đặt', 'Kênh bán', 'Người tạo', 'Ghi chú', 'Tổng tiền hàng',
    'Giảm giá phiếu đặt', 'Khách cần trả', 'Khách đã trả', 'Tiền mặt', 'Thẻ', 'ĐVT',
    'Chuyển khoản', 'Ví', 'Điểm', 'Thời gian giao hàng', 'Trạng thái', 'Mã hàng',
    'Mã vạch', 'Tên hàng', 'Thương hiệu', 'Ghi chú hàng hóa', 'Số lượng',
    'Đơn giá', 'Giảm giá %', 'Giảm giá', 'Giá bán', 'Thành tiền'
  ];
  const makeKvOrdRow = overrides => Object.assign(Object.fromEntries(kvOrdHeaders.map(h => [h, ''])), overrides);
  const kvOrdBatch = gas.post({ action: 'mnKvStartOrderImport', sessionToken: admin, options: { importMethod: 'MANUAL' } });
  const kvOrdStg = gas.post({
    action: 'mnKvStageOrderRows',
    sessionToken: admin,
    batchId: kvOrdBatch.batchId,
    rows: [
      makeKvOrdRow({
        'Chi nhánh xử lý': 'MN_PPTANSAIGON',
        'Chi nhánh tạo': 'MN_PPTANSAIGON',
        'Mã đặt hàng': 'DH-KV-THUNG-1',
        'Thời gian': '2026-11-10 09:30:00',
        'Thời gian tạo': '2026-11-10 09:30:00',
        'Mã khách hàng': 'KHKV-THUNG-01',
        'Tên khách hàng': customer.user.fullName,
        'Điện thoại': '0988777666',
        'Tổng tiền hàng': 2052000,
        'Khách cần trả': 2052000,
        'ĐVT': 'Thùng',
        'Trạng thái': 'Phiếu tạm',
        'Mã hàng': 'VTC-PACK-72',
        'Tên hàng': 'Ly Thủy Tinh 6x12',
        'Số lượng': 3,
        'Đơn giá': 684000,
        'Giá bán': 684000,
        'Thành tiền': 2052000
      }),
      makeKvOrdRow({
        'Chi nhánh xử lý': 'MN_PPTANSAIGON',
        'Chi nhánh tạo': 'MN_PPTANSAIGON',
        'Mã đặt hàng': 'DH-KV-THUNG-2',
        'Thời gian': '2026-11-12 14:15:00',
        'Thời gian tạo': '2026-11-12 14:15:00',
        'Mã khách hàng': 'KHKV-THUNG-01',
        'Tên khách hàng': customer.user.fullName,
        'Điện thoại': '0988777666',
        'Tổng tiền hàng': 3420000,
        'Khách cần trả': 3420000,
        'ĐVT': 'Thùng',
        'Trạng thái': 'Phiếu tạm',
        'Mã hàng': 'VTC-PACK-72',
        'Tên hàng': 'Ly Thủy Tinh 6x12',
        'Số lượng': 5,
        'Đơn giá': 684000,
        'Giá bán': 684000,
        'Thành tiền': 3420000
      })
    ]
  });
  assert.equal(kvOrdStg.readyCount, 2);
  assert.equal(gas.post({ action: 'mnKvInspectOrderImport', sessionToken: admin, batchId: kvOrdBatch.batchId }).success, true);
  assert.equal(gas.post({ action: 'mnKvCommitOrderImport', sessionToken: admin, batchId: kvOrdBatch.batchId }).success, true);

  const unitPrefAuto = gas.post({ action: 'mnCatalogGetCustomerUnitPreference', sessionToken: customer.sessionToken, input: {} });
  assert.equal(unitPrefAuto.success, true);
  assert.equal(unitPrefAuto.detectedUnitCode, 'THUNG');
  assert.equal(unitPrefAuto.effectiveUnitCode, 'THUNG');
  assert.equal(unitPrefAuto.source, 'HISTORY_AUTO');
  assert.equal(unitPrefAuto.confidence, 'HIGH');
  assert.equal(unitPrefAuto.totalOrders >= 3, true);

  const custCatalog1 = gas.post({ action: 'mnCatalogListProducts', sessionToken: customer.sessionToken, filters: { limit: 50, offset: 0 } });
  assert.equal(custCatalog1.preferredUnitCode, 'THUNG');
  const pItem1 = custCatalog1.items.find(p => p.productId === prod.id);
  assert.equal(pItem1.preferredUnitOption.canonicalCode, 'THUNG');
  assert.equal(pItem1.preferredUnitOption.unitPrice, 684000);

  // Manual override to HOP, verify CRM + Customer list reflect it, then revert to AUTO
  const saveManual = gas.post({
    action: 'mnCatalogSaveCustomerUnitPref',
    sessionToken: customer.sessionToken,
    input: { mode: 'MANUAL', preferred_unit_code: 'HOP' }
  });
  assert.equal(saveManual.mode, 'MANUAL');
  assert.equal(saveManual.effectiveUnitCode, 'HOP');

  const crmSearch = gas.post({ action: 'mnCrmSearchCustomers', sessionToken: admin, filters: { query: '0988777666' } });
  assert.equal(crmSearch.items[0].preferredUnitCode, 'HOP');

  const custCatalog2 = gas.post({ action: 'mnCatalogListProducts', sessionToken: customer.sessionToken, filters: { limit: 50, offset: 0 } });
  assert.equal(custCatalog2.preferredUnitCode, 'HOP');
  assert.equal(custCatalog2.items.find(p => p.productId === prod.id).preferredUnitOption.unitPrice, 60000);

  const saveAuto = gas.post({
    action: 'mnCatalogSaveCustomerUnitPref',
    sessionToken: admin,
    input: { customer_id: customer.user.customerId, mode: 'AUTO' }
  });
  assert.equal(saveAuto.effectiveUnitCode, 'THUNG');
  assert.equal(saveAuto.source, 'HISTORY_AUTO');

  // 5. Bulk upsert with 12 x 18 = 216 pack_spec and multi-unit columns
  const bulk216 = gas.post({
    action: 'mnCatalogBulkUpsert',
    sessionToken: admin,
    input: {
      entity_type: 'PRODUCTS',
      default_category_id: cat.id,
      default_unit_id: uCai.id,
      reason: 'Nhập quy cách 12x18=216 hàng loạt',
      rows: [{
        sku: 'VTC-PACK-216',
        product_name: 'Chén Thủy Tinh 12x18',
        pack_spec: '12x18=216',
        price_cai: 15000,
        price_thung: 3100000
      }]
    }
  });
  assert.equal(bulk216.success, true, 'Bulk 216 failed: ' + JSON.stringify(bulk216));
  assert.equal(bulk216.created, 1);

  const wsAfter = gas.post({ action: 'mnCatalogGetAdminWorkspace', sessionToken: admin });
  const p216 = wsAfter.products.find(p => p.sku === 'VTC-PACK-216');
  assert.equal(p216.cartonQuantity, 216);
  assert.equal(p216.packaging.formula, '12 × 18 = 216');
  assert.equal(p216.packaging.piecesPerBox, 12);
  assert.equal(p216.packaging.boxesPerCarton, 18);
  assert.equal(p216.unitOptions.find(o => o.canonicalCode === 'THUNG').unitPrice, 3100000);
  assert.equal(p216.unitOptions.find(o => o.canonicalCode === 'HOP').unitPrice, 180000);
});

test('Guest Checkout without login: reverse-geocode coordinates, strict delivery validation, RETAIL isolation & GPS persistence', () => {
  const { createGasRuntime } = require('./helpers/gas-runtime');
  const mockUrlFetch = {
    fetch(url) {
      const u = String(url || '');
      if (u.includes('nominatim.openstreetmap.org/reverse')) {
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify({
            display_name: '136 Bãi Sậy, Phường 1, Quận 6, Thành phố Hồ Chí Minh, Việt Nam',
            address: {
              house_number: '136',
              road: 'Bãi Sậy',
              suburb: 'Phường 1',
              city_district: 'Quận 6',
              state: 'Thành phố Hồ Chí Minh'
            }
          })
        };
      }
      return { getResponseCode: () => 404, getContentText: () => '{}' };
    }
  };
  const gas = createGasRuntime({
    UrlFetchApp: mockUrlFetch,
    properties: {
      MN_AUTH_PASSWORD_PEPPER_V1: 'test-pepper-secret-at-least-32-characters-long',
      MN_AUTH_BOOTSTRAP_SECRET: 'bootstrap-secret-at-least-32-characters-long'
    }
  });
  gas.ctx.mnCreateIsolatedTestWorkbook();
  gas.ctx.mnRunIsolatedWorkbookAcceptance();
  gas.ctx.mnSeedAuthorizationCatalog_();
  const boot = gas.ctx.mnAuthBootstrapFirstAdmin_({
    bootstrapSecret: 'bootstrap-secret-at-least-32-characters-long',
    phone: '0900000001',
    fullName: 'Admin Guest Flow',
    email: 'admin-guest@test.local',
    password: 'AdminPassword123!'
  });
  assert.equal(boot.success, true);
  const adminLogin = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000001', password: 'AdminPassword123!' });
  const admin = adminLogin.sessionToken;

  const cat = gas.post({ action: 'mnCatalogCreateCategory', sessionToken: admin, input: { category_code: 'CUP-G', category_name: 'Ly Guest Test' } });
  const unit = gas.post({ action: 'mnCatalogCreateUnit', sessionToken: admin, input: { unit_code: 'CAI', unit_name: 'Cái' } });
  const prod = gas.post({
    action: 'mnCatalogCreateProduct',
    sessionToken: admin,
    input: { sku: 'G-CUP-01', product_name: 'Ly Thủy Tinh 01', category_id: cat.id, unit_id: unit.id, is_featured: true }
  });
  const plRetail = gas.post({
    action: 'mnCatalogCreatePriceList',
    sessionToken: admin,
    input: { price_list_code: 'PL-RETAIL-G', price_list_name: 'Giá Lẻ', customer_type: 'RETAIL', valid_from: '2026-01-01T00:00:00Z', priority: 10 }
  });
  const plWhs = gas.post({
    action: 'mnCatalogCreatePriceList',
    sessionToken: admin,
    input: { price_list_code: 'PL-WHS-G', price_list_name: 'Giá Sỉ', customer_type: 'WHOLESALE', valid_from: '2026-01-01T00:00:00Z', priority: 20 }
  });
  gas.post({ action: 'mnCatalogCreatePriceListItem', sessionToken: admin, input: { price_list_id: plRetail.id, product_id: prod.id, unit_id: unit.id, unit_price: 50000 } });
  gas.post({ action: 'mnCatalogCreatePriceListItem', sessionToken: admin, input: { price_list_id: plWhs.id, product_id: prod.id, unit_id: unit.id, unit_price: 35000 } });

  // 1. Fresh workbook WITHOUT TaxRules / DeliveryFeeRules still lets Guest quote & place COUNTER_PICKUP cleanly
  const qPending = gas.post({
    action: 'mnPublicQuoteGuestOrder',
    input: { delivery_type: 'COUNTER_PICKUP', items: [{ product_id: prod.id, unit_id: unit.id, quantity: 2 }] }
  });
  assert.equal(qPending.success, true);
  assert.equal(qPending.taxRulePending, true);
  assert.equal(qPending.grandTotal, 100000);

  // Configure zone map, tax rule, and delivery fee rule
  gas.post({
    action: 'mnCatalogSetDeliveryZoneMap',
    sessionToken: admin,
    rules: [{ province: 'TP.HCM', district: 'Quận 6', zone_code: 'HCM_INNER' }]
  });
  gas.post({
    action: 'mnCatalogCreateTaxRule',
    sessionToken: admin,
    input: { rule_name: 'VAT 10% RETAIL', customer_type: 'RETAIL', tax_rate: 10, tax_included: false, priority: 50, valid_from: '2026-01-01T00:00:00Z' }
  });
  gas.post({
    action: 'mnCatalogCreateDeliveryFeeRule',
    sessionToken: admin,
    input: { rule_name: 'Giao nội thành Q6', delivery_type: 'STANDARD', zone_code: 'HCM_INNER', base_fee: 25000, free_shipping_threshold: 500000, valid_from: '2026-01-01T00:00:00Z' }
  });

  // 2. Reverse-geocode GPS coordinates & verify province alias matches TP.HCM zone
  assert.equal(gas.post({ action: 'mnPublicReverseGeocode', input: { latitude: 0, longitude: 0 } }).success, false);
  assert.equal(gas.post({ action: 'mnPublicReverseGeocode', input: { latitude: 95, longitude: 106 } }).success, false);
  const geo = gas.post({ action: 'mnPublicReverseGeocode', input: { latitude: 10.7478, longitude: 106.6492 } });
  assert.equal(geo.success, true);
  assert.equal(geo.exact, true);
  assert.equal(geo.suggested.province, 'TP. Hồ Chí Minh');
  assert.equal(geo.suggested.district, 'Quận 6');
  assert.equal(geo.suggested.ward, 'Phường 1');
  assert.equal(geo.suggested.address_line, '136 Bãi Sậy');
  assert.equal(geo.deliveryZone, 'HCM_INNER');
  assert.ok(geo.availableDeliveryTypes.some(d => d.deliveryType === 'STANDARD'));

  // 3. Registered WHOLESALE user with same phone NEVER leaks wholesale discount to unauthenticated guest
  const whsReg = gas.post({ action: 'mnAuthRegister', phone: '0912888999', fullName: 'Đại Lý Sỉ', password: 'Password123!' });
  assert.equal(whsReg.success, true);
  gas.post({ action: 'mnCrmUpdateCustomer', sessionToken: admin, customerId: whsReg.user.customerId, changes: { customer_type: 'WHOLESALE' }, reason: 'Chuyển khách sỉ' });

  const qGuest = gas.post({
    action: 'mnPublicQuoteGuestOrder',
    input: {
      delivery_type: 'STANDARD',
      province: geo.suggested.province,
      district: geo.suggested.district,
      ward: geo.suggested.ward,
      items: [{ product_id: prod.id, unit_id: unit.id, quantity: 3 }]
    }
  });
  assert.equal(qGuest.success, true);
  assert.equal(qGuest.lines[0].unitPrice, 50000);
  assert.equal(qGuest.taxTotal, 15000);
  assert.equal(qGuest.deliveryFee, 25000);
  assert.equal(qGuest.grandTotal, 190000);

  // 4. Strict validation rejections on invalid/incomplete shipping fields & unpaired/missing GPS
  assert.equal(gas.post({
    action: 'mnPublicPlaceGuestOrder',
    input: {
      idempotency_key: 'GST-BAD-PHONE', recipient_name: 'Khách Lẻ', recipient_phone: '01234',
      delivery_type: 'STANDARD', province: 'TP. Hồ Chí Minh', district: 'Quận 6', ward: 'Phường 1',
      address_line: '136 Bãi Sậy', latitude: 10.7478, longitude: 106.6492,
      items: [{ product_id: prod.id, unit_id: unit.id, quantity: 1 }]
    }
  }).success, false);

  assert.equal(gas.post({
    action: 'mnPublicPlaceGuestOrder',
    input: {
      idempotency_key: 'GST-NO-GPS-UNCONF', recipient_name: 'Khách Lẻ', recipient_phone: '0933444555',
      delivery_type: 'STANDARD', province: 'TP. Hồ Chí Minh', district: 'Quận 6', ward: 'Phường 1',
      address_line: '136 Bãi Sậy', items: [{ product_id: prod.id, unit_id: unit.id, quantity: 1 }]
    }
  }).success, false);

  // 5. Successful Guest order with full shipping info + GPS coordinates & idempotency checks
  const placePayload = {
    idempotency_key: 'GST-ORDER-0001-KEY',
    recipient_name: 'Cô Ba Thủy Tinh',
    recipient_phone: '0933444555',
    email: 'coba@example.com',
    delivery_type: 'STANDARD',
    province: geo.suggested.province,
    district: geo.suggested.district,
    ward: geo.suggested.ward,
    address_line: geo.suggested.address_line,
    latitude: 10.7478,
    longitude: 106.6492,
    gps_accuracy_m: 18,
    geocode_provider: geo.provider,
    delivery_time_note: '8h30-11h30',
    fragile_handling_note: 'Đóng xốp kỹ',
    truck_access: true,
    items: [{ product_id: prod.id, unit_id: unit.id, quantity: 3 }]
  };
  const ordRes = gas.post({ action: 'mnPublicPlaceGuestOrder', input: placePayload });
  assert.equal(ordRes.success, true, 'Guest place order failed: ' + JSON.stringify(ordRes));
  assert.equal(ordRes.isGuest, true);
  assert.equal(ordRes.grandTotal, 190000);
  assert.ok(ordRes.orderCode.startsWith('ORD-G'));
  assert.equal(ordRes.recipientSummary.latitude, 10.7478);

  const ordReplay = gas.post({ action: 'mnPublicPlaceGuestOrder', input: placePayload });
  assert.equal(ordReplay.success, true);
  assert.equal(ordReplay.recovered, true);
  assert.equal(ordReplay.orderId, ordRes.orderId);

  const ordConflict = gas.post({
    action: 'mnPublicPlaceGuestOrder',
    input: Object.assign({}, placePayload, { recipient_name: 'Người Khác' })
  });
  assert.equal(ordConflict.success, false);
  assert.equal(ordConflict.code, 'CONFLICT');

  // Admin can inspect Guest order + GPS, while system guest actor cannot log in, and guest phone can later register!
  const det = gas.post({ action: 'mnOrderGetDetail', sessionToken: admin, orderId: ordRes.orderId });
  assert.equal(det.success, true);
  const recSnap = JSON.parse(det.order.recipient_snapshot_json);
  assert.equal(recSnap.is_guest, true);
  assert.equal(recSnap.latitude, 10.7478);
  assert.equal(recSnap.truck_access, true);

  const botLogin = gas.post({ action: 'mnAuthLogin', phone: '__mn_guest_web_actor__', password: 'any' });
  assert.equal(botLogin.success, false);

  const postGuestReg = gas.post({ action: 'mnAuthRegister', phone: '0933444555', fullName: 'Cô Ba Đăng Ký Sau', password: 'Password123!' });
  assert.equal(postGuestReg.success, true);
});

test('Debt Handover & Sales Collection Tracking E2E: handover, scoping, accept/dispute, follow-up, collect/confirm, direct-alloc sync & reassign', () => {
  const { gas, admin, accountant, customer } = setupFullEnvironment();

  const createSales = (phone, fullName) => {
    const res = gas.post({
      action: 'mnAuthCreateStaff',
      sessionToken: admin,
      input: { phone, fullName, password: 'SalesPassword123!', roleCodes: ['SALES'] }
    });
    assert.equal(res.success, true);
    const login = gas.post({ action: 'mnAuthStaffLogin', phone, password: 'SalesPassword123!' });
    assert.equal(login.success, true);
    return { userId: res.userId, token: login.sessionToken };
  };
  const sales1 = createSales('0900000011', 'Sales Thu Nợ 1');
  const sales2 = createSales('0900000012', 'Sales Thu Nợ 2');

  // Seed catalog + confirmed SalesOrder worth 1,000,000 VND with 200,000 VND pre-paid before handover
  const cat = gas.post({ action: 'mnCatalogCreateCategory', sessionToken: admin, input: { category_code: 'DH-CAT', category_name: 'Ly Thủy Tinh' } });
  const unit = gas.post({ action: 'mnCatalogCreateUnit', sessionToken: admin, input: { unit_code: 'THUNG', unit_name: 'Thùng' } });
  const prod = gas.post({ action: 'mnCatalogCreateProduct', sessionToken: admin, input: { sku: 'DH-SKU-01', product_name: 'Thùng Ly 200k', category_id: cat.id, unit_id: unit.id } });
  const pl = gas.post({ action: 'mnCatalogCreatePriceList', sessionToken: admin, input: { price_list_code: 'PL-RETAIL', price_list_name: 'Giá lẻ', customer_type: 'RETAIL', valid_from: '2026-01-01T00:00:00Z' } });
  assert.equal(gas.post({ action: 'mnCatalogCreatePriceListItem', sessionToken: admin, input: { price_list_id: pl.id, product_id: prod.id, unit_id: unit.id, unit_price: 200000, min_quantity: 1 } }).success, true);
  assert.equal(gas.post({ action: 'mnCatalogCreateTaxRule', sessionToken: admin, input: { rule_name: 'VAT 0%', customer_type: 'RETAIL', tax_rate: 0, tax_included: false, priority: 10, valid_from: '2026-01-01T00:00:00Z' } }).success, true);
  assert.equal(gas.post({ action: 'mnCrmAssignSalesOwner', sessionToken: admin, customerId: customer.user.customerId, salesUserId: sales1.userId, reason: 'Phụ trách khách' }).success, true);

  const ord = gas.post({
    action: 'mnOrderCreateDraft',
    sessionToken: sales1.token,
    input: {
      idempotency_key: 'DH-ORD-0001-KEY',
      customer_id: customer.user.customerId,
      delivery_type: 'COUNTER_PICKUP',
      items: [{ product_id: prod.id, unit_id: unit.id, quantity: 5 }]
    }
  });
  assert.equal(ord.success, true, 'Order draft failed: ' + JSON.stringify(ord));
  assert.equal(gas.post({ action: 'mnOrderConfirm', sessionToken: sales1.token, orderId: ord.orderId, reason: 'Xác nhận đơn' }).success, true);

  // Pre-pay 200,000 VND via Finance before handover -> remaining receivable is 800,000 VND
  const preRct = gas.post({
    action: 'mnFinanceCreateReceipt',
    sessionToken: accountant.token,
    input: { idempotency_key: 'DH-PRE-RCT-0001', customer_id: customer.user.customerId, amount: 200000, payment_method: 'CASH' }
  });
  assert.equal(preRct.success, true);
  assert.equal(gas.post({ action: 'mnFinanceConfirmReceipt', sessionToken: accountant.token, receiptId: preRct.id, reason: 'Khớp tiền cọc' }).success, true);
  assert.equal(gas.post({
    action: 'mnFinanceAllocateReceipt',
    sessionToken: accountant.token,
    input: { idempotency_key: 'DH-PRE-ALLOC-0001', receipt_id: preRct.id, sales_order_id: ord.orderId, allocated_amount: 200000 }
  }).success, true);

  // 1. Accountant workspace shows open order with 800,000 VND remaining
  const accWs0 = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token });
  assert.equal(accWs0.success, true);
  assert.equal(accWs0.canManage, true);
  const elig = accWs0.eligibleOrders.find(o => o.orderId === ord.orderId);
  assert.ok(elig);
  assert.equal(elig.remainingAmount, 800000);
  assert.equal(elig.alreadyHandedOver, false);

  // 2. Accountant creates MIXED handover batch: internal order (800k) + manual imported slip (500k)
  const batchInput = {
    idempotency_key: 'DH-BATCH-IDEM-0001',
    assigned_sales_user_id: sales1.userId,
    batch_code: 'BGCN-TEST-01',
    handover_date: '2026-12-01',
    due_date: '2026-12-05',
    notes: 'Bàn giao công nợ đầu tháng',
    order_ids: [ord.orderId],
    manual_slips: [{
      slip_code: 'PN-EXT-001',
      slip_date: '2026-11-28',
      customer_name: 'Tiệm Ly Gia Dụng Phương Nam',
      customer_phone: '0911223344',
      assigned_amount: 500000,
      due_date: '2026-12-05',
      deliverer_name: 'Tài xế Minh'
    }]
  };
  const created = gas.post({ action: 'mnDebtHandoverCreateBatch', sessionToken: accountant.token, input: batchInput });
  assert.equal(created.success, true, 'Create batch failed: ' + JSON.stringify(created));
  assert.equal(created.totalSlips, 2);
  assert.equal(created.totalAssignedAmount, 1300000);
  assert.equal(created.batchStatus, 'PENDING_ACCEPT');

  // Idempotent replay succeeds without duplicating; duplicate active order in a new batch rejected with CONFLICT
  const replayed = gas.post({ action: 'mnDebtHandoverCreateBatch', sessionToken: accountant.token, input: batchInput });
  assert.equal(replayed.success, true);
  assert.equal(replayed.recovered, true);
  const dupOrderBatch = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: accountant.token,
    input: { assigned_sales_user_id: sales2.userId, order_ids: [ord.orderId] }
  });
  assert.equal(dupOrderBatch.success, false);
  assert.equal(dupOrderBatch.code, 'CONFLICT');

  // Sales 1 received a Notification; Sales 2 sees 0 slips and gets FORBIDDEN on Sales 1's slip
  const s1Notifs = gas.post({ action: 'mnOpsGetWorkspace', sessionToken: sales1.token });
  assert.ok(s1Notifs.notifications.some(n => n.notificationType === 'DEBT_HANDOVER_ASSIGNED'));

  const s2Ws0 = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales2.token });
  assert.equal(s2Ws0.success, true);
  assert.equal(s2Ws0.slips.length, 0);
  assert.equal(s2Ws0.batches.length, 0);
  const s2Steal = gas.post({
    action: 'mnDebtHandoverRespond',
    sessionToken: sales2.token,
    input: { action: 'ACCEPT_SLIP', handover_slip_id: created.slipIds[0] }
  });
  assert.equal(s2Steal.success, false);
  assert.equal(s2Steal.code, 'FORBIDDEN');

  // 3. Sales 1 reviews workspace, accepts order slip, flags manual slip as DISPUTED
  const s1Ws1 = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales1.token });
  assert.equal(s1Ws1.slips.length, 2);
  assert.equal(s1Ws1.summary.pendingAcceptSlips, 2);
  assert.equal(s1Ws1.summary.overdueSlips, 2);

  const orderSlip = s1Ws1.slips.find(s => s.salesOrderId === ord.orderId);
  const manualSlip = s1Ws1.slips.find(s => s.slipCode === 'PN-EXT-001');
  assert.ok(orderSlip && manualSlip);

  const accSlip = gas.post({
    action: 'mnDebtHandoverRespond',
    sessionToken: sales1.token,
    input: { action: 'ACCEPT_SLIP', handover_slip_id: orderSlip.handoverSlipId, note: 'Đã nhận phiếu gốc' }
  });
  assert.equal(accSlip.success, true);
  assert.equal(accSlip.status, 'ACCEPTED');

  const dispSlip = gas.post({
    action: 'mnDebtHandoverRespond',
    sessionToken: sales1.token,
    input: {
      action: 'DISPUTE_SLIP',
      handover_slip_id: manualSlip.handoverSlipId,
      proposed_actual_amount: 450000,
      reason: 'Khách báo bể 1 bộ trừ 50k'
    }
  });
  assert.equal(dispSlip.success, true);
  assert.equal(dispSlip.status, 'DISPUTED');
  assert.equal(dispSlip.batchStatus, 'DISPUTED');

  // 4. Sales 1 logs follow-up & customer promise date
  const follow = gas.post({
    action: 'mnDebtHandoverLogFollowUp',
    sessionToken: sales1.token,
    input: {
      handover_slip_id: orderSlip.handoverSlipId,
      contact_channel: 'PROMISE',
      promised_payment_date: '2026-12-10',
      next_follow_up_at: '2026-12-10',
      note: 'Khách hẹn chuyển trước 300k hôm nay'
    }
  });
  assert.equal(follow.success, true);
  assert.equal(follow.status, 'PROMISED');
  assert.equal(follow.followUpCount, 1);

  // 5. Sales 1 submits 300,000 VND partial collection -> creates PENDING Receipt; Accountant rejects, then Sales re-submits & Accountant confirms!
  const sub1 = gas.post({
    action: 'mnDebtHandoverSubmitCollection',
    sessionToken: sales1.token,
    input: {
      idempotency_key: 'DH-COLL-SUBMIT-01',
      handover_slip_id: orderSlip.handoverSlipId,
      amount: 300000,
      payment_method: 'BANK_TRANSFER',
      transaction_reference: 'FT-WRONG-REF',
      note: 'Khách CK đợt 1'
    }
  });
  assert.equal(sub1.success, true);
  assert.equal(sub1.status, 'COLLECTION_SUBMITTED');
  assert.ok(sub1.pendingReceiptId);
  assert.equal(gas.db.byId('Receipts', sub1.pendingReceiptId).receipt_status, 'PENDING');

  // Sales cannot confirm their own collection (RBAC FORBIDDEN)
  assert.equal(gas.post({
    action: 'mnDebtHandoverConfirmCollection',
    sessionToken: sales1.token,
    input: { handover_slip_id: orderSlip.handoverSlipId, decision: 'CONFIRM' }
  }).success, false);

  // Accountant rejects -> PENDING Receipt cancelled, slip returns to IN_PROGRESS
  const rej1 = gas.post({
    action: 'mnDebtHandoverConfirmCollection',
    sessionToken: accountant.token,
    input: { handover_slip_id: orderSlip.handoverSlipId, decision: 'REJECT', reason: 'Chưa thấy tiền vào sao kê' }
  });
  assert.equal(rej1.success, true);
  assert.equal(rej1.status, 'IN_PROGRESS');
  assert.equal(gas.db.byId('Receipts', sub1.pendingReceiptId).receipt_status, 'CANCELLED');

  // Sales 1 re-submits 300,000 VND -> Accountant confirms -> atomically confirms Receipt, allocates SalesOrder, credits CustomerLedger!
  const sub2 = gas.post({
    action: 'mnDebtHandoverSubmitCollection',
    sessionToken: sales1.token,
    input: {
      idempotency_key: 'DH-COLL-SUBMIT-02',
      handover_slip_id: orderSlip.handoverSlipId,
      amount: 300000,
      payment_method: 'BANK_TRANSFER',
      transaction_reference: 'FT-REAL-20261207'
    }
  });
  assert.equal(sub2.success, true);
  const conf2 = gas.post({
    action: 'mnDebtHandoverConfirmCollection',
    sessionToken: accountant.token,
    input: { handover_slip_id: orderSlip.handoverSlipId, decision: 'CONFIRM', reason: 'Khớp sao kê VCB' }
  });
  assert.equal(conf2.success, true);
  assert.equal(conf2.allocatedToOrder, true);
  assert.equal(conf2.collectedAmount, 300000);
  assert.equal(conf2.remainingAmount, 500000);
  assert.equal(conf2.status, 'PARTIAL_COLLECTED');
  // Order now has 200k (pre-paid) + 300k (handover confirmed) = 500k paid, ledger balance = 500k!
  assert.equal(gas.db.byId('SalesOrders', ord.orderId).paid_amount_cache, 500000);
  assert.equal(gas.post({ action: 'mnFinanceGetCustomerLedger', sessionToken: accountant.token, customerId: customer.user.customerId }).balance, 500000);

  // 6. Customer pays remaining 500k directly via Finance tab -> auto-syncs DebtHandoverSlip to SETTLED; reversing reverts to PARTIAL_COLLECTED!
  const dirRct = gas.post({
    action: 'mnFinanceCreateReceipt',
    sessionToken: accountant.token,
    input: { idempotency_key: 'DH-DIR-RCT-0001', customer_id: customer.user.customerId, amount: 500000, payment_method: 'BANK_TRANSFER' }
  });
  assert.equal(gas.post({ action: 'mnFinanceConfirmReceipt', sessionToken: accountant.token, receiptId: dirRct.id, reason: 'Khách CK trực tiếp' }).success, true);
  const dirAlloc = gas.post({
    action: 'mnFinanceAllocateReceipt',
    sessionToken: accountant.token,
    input: { idempotency_key: 'DH-DIR-ALLOC-0001', receipt_id: dirRct.id, sales_order_id: ord.orderId, allocated_amount: 500000 }
  });
  assert.equal(dirAlloc.success, true);
  assert.equal(gas.db.byId('DebtHandoverSlips', orderSlip.handoverSlipId).slip_status, 'SETTLED');
  assert.equal(gas.db.byId('DebtHandoverSlips', orderSlip.handoverSlipId).remaining_amount, 0);

  // Reversing direct allocation accurately restores slip remaining_amount to 500,000 (preserving pre-paid 200k + handover 300k math!)
  const revDir = gas.post({
    action: 'mnFinanceReverseReceiptAllocation',
    sessionToken: accountant.token,
    allocationId: dirAlloc.allocationId,
    reason: 'Hoàn nhầm UNC'
  });
  assert.equal(revDir.success, true);
  assert.equal(gas.db.byId('DebtHandoverSlips', orderSlip.handoverSlipId).remaining_amount, 500000);
  assert.equal(gas.db.byId('DebtHandoverSlips', orderSlip.handoverSlipId).collected_amount, 300000);
  assert.equal(gas.db.byId('DebtHandoverSlips', orderSlip.handoverSlipId).slip_status, 'PARTIAL_COLLECTED');

  // Re-allocate 500k cleanly to settle order slip again
  assert.equal(gas.post({
    action: 'mnFinanceAllocateReceipt',
    sessionToken: accountant.token,
    input: { idempotency_key: 'DH-DIR-ALLOC-0002', receipt_id: dirRct.id, sales_order_id: ord.orderId, allocated_amount: 500000 }
  }).success, true);
  assert.equal(gas.db.byId('DebtHandoverSlips', orderSlip.handoverSlipId).slip_status, 'SETTLED');

  // 7. Accountant reconciles disputed manual slip (500k -> 450k), reassigns ONLY that slip to Sales 2, Sales 2 accepts & settles it -> Batch COMPLETED!
  const rec = gas.post({
    action: 'mnDebtHandoverReconcileSlip',
    sessionToken: accountant.token,
    input: {
      handover_slip_id: manualSlip.handoverSlipId,
      mode: 'ADJUST',
      actual_amount: 450000,
      reason: 'Chấp nhận trừ 50k hàng bể có ảnh'
    }
  });
  assert.equal(rec.success, true);
  assert.equal(rec.discrepancyAmount, -50000);
  assert.equal(rec.remainingAmount, 450000);

  const reas = gas.post({
    action: 'mnDebtHandoverManageBatch',
    sessionToken: accountant.token,
    input: {
      action: 'REASSIGN_SALES',
      handover_batch_id: created.handoverBatchId,
      handover_slip_id: manualSlip.handoverSlipId,
      new_sales_user_id: sales2.userId,
      require_reaccept: true,
      reason: 'Chuyển tuyến khu vực cho Sales 2'
    }
  });
  assert.equal(reas.success, true);
  assert.equal(reas.reassignedCount, 1);

  // Sales 2 now sees ONLY the reassigned manual slip (not Sales 1's order slip!) and scoped batch totals reflect only Sales 2's slip
  const s2Ws1 = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales2.token });
  assert.equal(s2Ws1.slips.length, 1);
  assert.equal(s2Ws1.slips[0].slipCode, 'PN-EXT-001');
  assert.equal(s2Ws1.batches.length, 1);
  assert.equal(s2Ws1.batches[0].totalSlips, 1);
  assert.equal(s2Ws1.batches[0].totalActualAmount, 450000);

  assert.equal(gas.post({ action: 'mnDebtHandoverRespond', sessionToken: sales2.token, input: { action: 'ACCEPT_SLIP', handover_slip_id: manualSlip.handoverSlipId } }).success, true);
  assert.equal(gas.post({
    action: 'mnDebtHandoverSubmitCollection',
    sessionToken: sales2.token,
    input: { idempotency_key: 'DH-S2-COLL-01', handover_slip_id: manualSlip.handoverSlipId, amount: 450000, payment_method: 'CASH', note: 'Thu đủ tiền mặt' }
  }).success, true);
  const confFinal = gas.post({
    action: 'mnDebtHandoverConfirmCollection',
    sessionToken: accountant.token,
    input: { handover_slip_id: manualSlip.handoverSlipId, decision: 'CONFIRM', reason: 'Đã nhận đủ 450k tiền mặt từ Sales 2' }
  });
  assert.equal(confFinal.success, true);
  assert.equal(confFinal.status, 'SETTLED');
  assert.equal(confFinal.batchStatus, 'COMPLETED');

  // Relational integrity audit across all 81 business tables passes cleanly
  const audit = gas.ctx.mnAuditRelationalIntegrityReadOnly();
  assert.equal(audit.success, true, 'Relational audit failed: ' + JSON.stringify(audit.findings));
});

test('Debt Handover Phase 2: Warehouse dispatch with Shipment/Driver join, Sales self-claim with Drive proof, bulk ACCEPT_SLIPS, UPDATE_DUE_DATE & Order detail/cancel linking', () => {
  const { gas, admin, warehouse, driver1, accountant, customer } = setupFullEnvironment();

  const createSales = (phone, fullName) => {
    const res = gas.post({
      action: 'mnAuthCreateStaff',
      sessionToken: admin,
      input: { phone, fullName, password: 'SalesPassword123!', roleCodes: ['SALES'] }
    });
    assert.equal(res.success, true);
    const login = gas.post({ action: 'mnAuthStaffLogin', phone, password: 'SalesPassword123!' });
    assert.equal(login.success, true);
    return { userId: res.userId, token: login.sessionToken };
  };
  const sales1 = createSales('0900000021', 'Sales Tuyến Q6');
  const sales2 = createSales('0900000022', 'Sales Tuyến Q1');

  // Seed Catalog, Warehouse, Stock, Vehicle & Customer assignment
  const cat = gas.post({ action: 'mnCatalogCreateCategory', sessionToken: admin, input: { category_code: 'DH2-CAT', category_name: 'Ly Pha Lê' } });
  const unit = gas.post({ action: 'mnCatalogCreateUnit', sessionToken: admin, input: { unit_code: 'THUNG2', unit_name: 'Thùng' } });
  const prod = gas.post({ action: 'mnCatalogCreateProduct', sessionToken: admin, input: { sku: 'DH2-SKU-01', product_name: 'Thùng Ly 300k', category_id: cat.id, unit_id: unit.id, weight_gram: 2000 } });
  const pl = gas.post({ action: 'mnCatalogCreatePriceList', sessionToken: admin, input: { price_list_code: 'PL-DH2', price_list_name: 'Giá lẻ DH2', customer_type: 'RETAIL', valid_from: '2026-01-01T00:00:00Z' } });
  assert.equal(gas.post({ action: 'mnCatalogCreatePriceListItem', sessionToken: admin, input: { price_list_id: pl.id, product_id: prod.id, unit_id: unit.id, unit_price: 300000, min_quantity: 1 } }).success, true);
  assert.equal(gas.post({ action: 'mnCatalogCreateTaxRule', sessionToken: admin, input: { rule_name: 'VAT 0%', customer_type: 'RETAIL', tax_rate: 0, tax_included: false, priority: 10, valid_from: '2026-01-01T00:00:00Z' } }).success, true);
  assert.equal(gas.post({ action: 'mnCatalogSetDeliveryZoneMap', sessionToken: admin, rules: [{ province: 'TP.HCM', district: 'Quận 6', zone_code: 'HCM_INNER' }] }).success, true);
  assert.equal(gas.post({ action: 'mnCatalogCreateDeliveryFeeRule', sessionToken: admin, input: { rule_name: 'Giao HCM', delivery_type: 'STANDARD', zone_code: 'HCM_INNER', base_fee: 0, valid_from: '2026-01-01T00:00:00Z' } }).success, true);
  assert.equal(gas.post({ action: 'mnCrmAssignSalesOwner', sessionToken: admin, customerId: customer.user.customerId, salesUserId: sales1.userId, reason: 'Phụ trách tuyến Q6' }).success, true);

  const addr = gas.post({
    action: 'mnCrmAddCustomerAddress',
    sessionToken: customer.sessionToken,
    input: {
      idempotency_key: 'DH2-ADDR-0001',
      recipient_name: 'Chị Hương',
      recipient_phone: '0988777666',
      province: 'TP.HCM',
      district: 'Quận 6',
      address_line: '136 Bãi Sậy'
    }
  });
  assert.equal(addr.success, true);

  const wh = gas.post({ action: 'mnInventoryCreateWarehouse', sessionToken: admin, input: { warehouse_code: 'WH-DH2', warehouse_name: 'Kho Chính', address_text: 'Q6' } });
  assert.equal(wh.success, true);
  const rcv = gas.post({
    action: 'mnInventoryCreateStockReceipt',
    sessionToken: warehouse.token,
    input: { idempotency_key: 'DH2-RCV-0001', warehouse_id: wh.id, source_type: 'PURCHASE', items: [{ product_id: prod.id, unit_id: unit.id, quantity_expected: 20, quantity_received: 20 }] }
  });
  assert.equal(gas.post({ action: 'mnInventoryConfirmStockReceipt', sessionToken: warehouse.token, receiptId: rcv.receiptId, reason: 'Đủ 20 thùng' }).success, true);
  const veh = gas.post({ action: 'mnDeliveryCreateVehicle', sessionToken: admin, input: { vehicle_code: 'TRK-DH2', license_plate: '51D-99999', vehicle_type: 'TRUCK', payload_capacity_kg: 1500 } });
  assert.equal(veh.success, true);

  // Create 3 confirmed orders for Sales 1:
  // - ordA: allocated & dispatched on Shipment with driver1 (tests Warehouse dispatch + Shipment/Driver auto-join)
  // - ordB: Sales 1 self-claims directly from Warehouse with Drive proof (tests Sales self-claim + cross-Sales isolation + cancel block on COLLECTION_SUBMITTED)
  // - ordC: Warehouse dispatches -> Sales 1 accepts -> Admin cancels uncollected order -> auto-cancels debt slip!
  const makeConfirmedOrder = (idemKey, qty, delivType) => {
    const o = gas.post({
      action: 'mnOrderCreateDraft',
      sessionToken: sales1.token,
      input: {
        idempotency_key: idemKey,
        customer_id: customer.user.customerId,
        address_id: delivType === 'STANDARD' ? addr.addressId : '',
        delivery_type: delivType,
        items: [{ product_id: prod.id, unit_id: unit.id, quantity: qty }]
      }
    });
    assert.equal(o.success, true, 'Create draft failed: ' + JSON.stringify(o));
    assert.equal(gas.post({ action: 'mnOrderConfirm', sessionToken: sales1.token, orderId: o.orderId, reason: 'Xác nhận đơn' }).success, true);
    return o;
  };
  const ordA = makeConfirmedOrder('DH2-ORD-A-0001', 2, 'STANDARD'); // 600,000
  const ordB = makeConfirmedOrder('DH2-ORD-B-0001', 3, 'COUNTER_PICKUP'); // 900,000
  const ordC = makeConfirmedOrder('DH2-ORD-C-0001', 1, 'COUNTER_PICKUP'); // 300,000

  // Allocate & dispatch ordA on Shipment driven by driver1
  assert.equal(gas.post({ action: 'mnInventoryAllocateOrder', sessionToken: warehouse.token, orderId: ordA.orderId, warehouseId: wh.id, idempotencyKey: 'DH2-ALLOC-A-01' }).success, true);
  const ordADet0 = gas.post({ action: 'mnOrderGetDetail', sessionToken: admin, orderId: ordA.orderId });
  const shpA = gas.post({
    action: 'mnDeliveryPlanShipment',
    sessionToken: warehouse.token,
    input: {
      idempotency_key: 'DH2-SHP-A-0001',
      warehouse_id: wh.id,
      vehicle_id: veh.id,
      driver_user_id: driver1.userId,
      items: [{ order_item_id: ordADet0.items[0].order_item_id, quantity_loaded: 2 }]
    }
  });
  assert.equal(shpA.success, true);
  assert.equal(gas.post({ action: 'mnDeliveryDispatchShipment', sessionToken: warehouse.token, shipmentId: shpA.shipmentId }).success, true);

  // 1. Warehouse sees eligibleOrders enriched with Shipment code + Driver name and dispatches ordA + ordC to Sales 1
  const whWs = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: warehouse.token });
  assert.equal(whWs.success, true);
  assert.equal(whWs.canDispatch, true);
  assert.equal(whWs.isWarehouseOnly, true);
  const eligA = whWs.eligibleOrders.find(o => o.orderId === ordA.orderId);
  assert.ok(eligA);
  assert.equal(eligA.driverName, 'Tài Xế 1');
  assert.ok(eligA.shipmentCode);

  const whBatch = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: warehouse.token,
    input: {
      idempotency_key: 'DH2-WH-BATCH-01',
      assigned_sales_user_id: sales1.userId,
      due_date: '2026-12-20',
      order_ids: [ordA.orderId, ordC.orderId],
      notes: 'Thủ kho giao 2 phiếu sáng nay'
    }
  });
  assert.equal(whBatch.success, true, 'Warehouse create batch failed: ' + JSON.stringify(whBatch));
  assert.equal(whBatch.batchStatus, 'PENDING_ACCEPT');
  assert.equal(whBatch.totalSlips, 2);

  // Verify Shipment/Driver metadata auto-populated on ordA's slip
  const s1WsAfterWh = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: sales1.token });
  const slipA = s1WsAfterWh.slips.find(s => s.salesOrderId === ordA.orderId);
  const slipC = s1WsAfterWh.slips.find(s => s.salesOrderId === ordC.orderId);
  assert.ok(slipA && slipC);
  assert.equal(slipA.delivererName, 'Tài Xế 1');
  assert.equal(slipA.shipmentCode, eligA.shipmentCode);

  // 2. Sales 1 bulk-accepts both slips via ACCEPT_SLIPS
  const bulkAcc = gas.post({
    action: 'mnDebtHandoverRespond',
    sessionToken: sales1.token,
    input: { action: 'ACCEPT_SLIPS', handover_slip_ids: [slipA.handoverSlipId, slipC.handoverSlipId], note: 'Đã nhận đủ 2 phiếu từ kho' }
  });
  assert.equal(bulkAcc.success, true);
  assert.equal(bulkAcc.acceptedCount, 2);
  assert.equal(gas.db.byId('DebtHandoverSlips', slipA.handoverSlipId).slip_status, 'ACCEPTED');
  assert.equal(gas.db.byId('DebtHandoverSlips', slipC.handoverSlipId).slip_status, 'ACCEPTED');

  // 3. Sales 1 uploads Drive proof (verifying DEBT_HANDOVER.SELF_CLAIM media scope='proofs') & self-claims ordB received directly from Warehouse
  assert.equal(gas.post({ action: 'mnMediaSaveDriveAsset', sessionToken: admin, input: { mode: 'CONFIGURE_FOLDER' } }).success, true);
  const proofB64 = Buffer.from('RIFF....WEBPVP8_SELF_CLAIM_PROOF').toString('base64');
  const proofUp = gas.post({
    action: 'mnMediaSaveDriveAsset',
    sessionToken: sales1.token,
    input: {
      mode: 'UPLOAD',
      scope: 'proofs',
      file_name: 'phieu-no-kho.webp',
      mime_type: 'image/webp',
      upload_id: 'DH2-PROOF-UPL-01',
      chunk_index: 0,
      total_chunks: 1,
      base64_data: proofB64
    }
  });
  assert.equal(proofUp.success, true, 'Sales proof upload failed: ' + JSON.stringify(proofUp));
  const proofFileId = proofUp.file && proofUp.file.file_id;
  assert.ok(proofFileId && proofUp.cdnUrl);

  // Sales 2 CANNOT self-claim Sales 1's order ordB (strict record-scope isolation!)
  const s2SelfClaimFail = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: sales2.token,
    input: {
      self_claim: true,
      handed_over_by: warehouse.userId,
      order_ids: [ordB.orderId]
    }
  });
  assert.equal(s2SelfClaimFail.success, false);
  assert.equal(s2SelfClaimFail.code, 'FORBIDDEN');

  // Sales 1 self-claims ordB -> immediately ACCEPTED / IN_PROGRESS, sourceType SALES_SELF_CLAIM, notifies Warehouse & Accountant
  const selfClaimRes = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: sales1.token,
    input: {
      idempotency_key: 'DH2-SELF-CLAIM-01',
      self_claim: true,
      handed_over_by: warehouse.userId,
      due_date: '2026-12-22',
      order_ids: [ordB.orderId],
      proof_file_id: proofFileId,
      proof_url: proofUp.cdnUrl,
      notes: 'Nhận phiếu giấy trực tiếp từ anh thủ kho'
    }
  });
  assert.equal(selfClaimRes.success, true, 'Sales self-claim failed: ' + JSON.stringify(selfClaimRes));
  assert.equal(selfClaimRes.selfClaim, true);
  assert.equal(selfClaimRes.sourceType, 'SALES_SELF_CLAIM');
  assert.equal(selfClaimRes.batchStatus, 'IN_PROGRESS');
  assert.equal(selfClaimRes.handedOverBy, warehouse.userId);
  const slipBId = selfClaimRes.slipIds[0];
  const slipBRow = gas.db.byId('DebtHandoverSlips', slipBId);
  assert.equal(slipBRow.slip_status, 'ACCEPTED');
  assert.equal(slipBRow.proof_file_id, proofFileId);

  const whNotifs = gas.post({ action: 'mnOpsGetWorkspace', sessionToken: warehouse.token });
  assert.ok(whNotifs.notifications.some(n => n.notificationType === 'DEBT_HANDOVER_SELF_CLAIMED'));
  const accNotifs = gas.post({ action: 'mnOpsGetWorkspace', sessionToken: accountant.token });
  assert.ok(accNotifs.notifications.some(n => n.notificationType === 'DEBT_HANDOVER_SELF_CLAIMED'));

  // 4. Tight Order Detail linking: Staff sees debtHandoverSlips; Customer NEVER sees internal debt handover slips
  const staffOrdBDet = gas.post({ action: 'mnOrderGetDetail', sessionToken: sales1.token, orderId: ordB.orderId });
  assert.equal(staffOrdBDet.success, true);
  assert.ok(Array.isArray(staffOrdBDet.debtHandoverSlips) && staffOrdBDet.debtHandoverSlips.length === 1);
  assert.equal(staffOrdBDet.debtHandoverSlips[0].handoverSlipId, slipBId);
  assert.equal(staffOrdBDet.debtHandoverSlips[0].sourceType, 'SALES_SELF_CLAIM');

  const custOrdBDet = gas.post({ action: 'mnOrderGetDetail', sessionToken: customer.sessionToken, orderId: ordB.orderId });
  assert.equal(custOrdBDet.success, true);
  assert.equal(custOrdBDet.debtHandoverSlips, undefined);

  // 5. UPDATE_DUE_DATE on single slip & on batch (propagating to open slips)
  const updSlipDue = gas.post({
    action: 'mnDebtHandoverManageBatch',
    sessionToken: accountant.token,
    input: { action: 'UPDATE_DUE_DATE', handover_batch_id: selfClaimRes.handoverBatchId, handover_slip_id: slipBId, due_date: '2026-12-28', reason: 'Khách xin dời hạn' }
  });
  assert.equal(updSlipDue.success, true);
  assert.equal(gas.db.byId('DebtHandoverSlips', slipBId).due_date, '2026-12-28');

  const updBatchDue = gas.post({
    action: 'mnDebtHandoverManageBatch',
    sessionToken: accountant.token,
    input: { action: 'UPDATE_DUE_DATE', handover_batch_id: whBatch.handoverBatchId, due_date: '2026-12-30', reason: 'Gia hạn cả đợt cuối năm' }
  });
  assert.equal(updBatchDue.success, true);
  assert.equal(updBatchDue.updatedSlipsCount, 2);
  assert.equal(gas.db.byId('DebtHandoverSlips', slipA.handoverSlipId).due_date, '2026-12-30');
  assert.equal(gas.db.byId('DebtHandoverSlips', slipC.handoverSlipId).due_date, '2026-12-30');

  // 6. Tight Order Cancel linking:
  //    a) Cancelling ordB while slipB has COLLECTION_SUBMITTED is BLOCKED!
  assert.equal(gas.post({
    action: 'mnDebtHandoverSubmitCollection',
    sessionToken: sales1.token,
    input: { idempotency_key: 'DH2-COLL-B-01', handover_slip_id: slipBId, amount: 400000, payment_method: 'CASH', note: 'Thu tiền mặt đợt 1' }
  }).success, true);
  const cancelBlocked = gas.post({
    action: 'mnOrderCancel',
    sessionToken: admin,
    orderId: ordB.orderId,
    reason: 'Thử hủy đơn đang có báo thu'
  });
  assert.equal(cancelBlocked.success, false);
  assert.match(cancelBlocked.message, /phiếu bàn giao công nợ/i);

  //    b) Cancelling uncollected ordC AUTO-CANCELS slipC, updates parent batch, and notifies Sales 1!
  const cancelOrdC = gas.post({
    action: 'mnOrderCancel',
    sessionToken: admin,
    orderId: ordC.orderId,
    reason: 'Khách báo hủy đơn trước khi giao'
  });
  assert.equal(cancelOrdC.success, true, 'Cancel uncollected order C failed: ' + JSON.stringify(cancelOrdC));
  assert.equal(gas.db.byId('DebtHandoverSlips', slipC.handoverSlipId).slip_status, 'CANCELLED');
  assert.equal(gas.db.byId('DebtHandoverBatches', whBatch.handoverBatchId).total_slips, 1);
  const s1NotifsAfterCancel = gas.post({ action: 'mnOpsGetWorkspace', sessionToken: sales1.token });
  assert.ok(s1NotifsAfterCancel.notifications.some(n => n.notificationType === 'DEBT_HANDOVER_CANCELLED'));

  // 7. Full relational integrity audit across all 81 tables
  const audit = gas.ctx.mnAuditRelationalIntegrityReadOnly();
  assert.equal(audit.success, true, 'Relational audit failed: ' + JSON.stringify(audit.findings));
});

test('Debt Handover Phase 3: Quick-entry auto_accept with auto slip_code, multi-photo proof gallery, attach_proof_only & customerSummaries', () => {
  const { gas, admin, accountant } = setupFullEnvironment();

  const salesRes = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: admin,
    input: { phone: '0900000099', fullName: 'Sale Ảnh CT', password: 'StaffPassword123!', roleCodes: ['SALES'] }
  });
  assert.equal(salesRes.success, true, 'Create sales failed: ' + JSON.stringify(salesRes));
  const salesLogin = gas.post({ action: 'mnAuthStaffLogin', phone: '0900000099', password: 'StaffPassword123!' });
  assert.equal(salesLogin.success, true);
  const salesUserId = salesRes.userId;

  // Insert 3 mock Drive Files rows for proof attachments
  const proofFiles = ['MED-PROOF-A', 'MED-PROOF-B', 'MED-PROOF-C'].map((fid, i) => {
    const url = 'https://lh3.googleusercontent.com/d/1DebtProofFileValid000' + (i + 1) + '=w1200';
    gas.db.insert('Files', {
      file_id: fid,
      file_name: 'proofs/quick/slip_' + (i + 1) + '.webp',
      mime_type: 'image/webp',
      storage_provider: 'GOOGLE_DRIVE',
      storage_file_id: '1DebtProofFileValid000' + (i + 1),
      file_url: url,
      file_size_bytes: 12000,
      uploaded_by: salesUserId,
      uploaded_at: new Date().toISOString()
    }, salesUserId);
    return { fid, url };
  });

  // 1. Accountant quick-creates a slip with blank slip_code, auto_accept: true, primary + extra_proofs
  const quickRes = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'DH3-QUICK-01',
      auto_accept: true,
      source_type: 'MANUAL',
      assigned_sales_user_id: salesUserId,
      handover_date: '2026-12-29',
      due_date: '2027-01-13',
      manual_slips: [{
        customer_name: 'Quán Cà Phê Sen',
        customer_phone: '0911222333',
        assigned_amount: 1250000,
        proof_file_id: proofFiles[0].fid,
        proof_url: proofFiles[0].url,
        extra_proofs: [{ proof_file_id: proofFiles[1].fid, proof_url: proofFiles[1].url, note: 'Mặt sau phiếu giấy' }]
      }]
    }
  });
  assert.equal(quickRes.success, true, 'Quick create failed: ' + JSON.stringify(quickRes));
  assert.equal(quickRes.batchStatus, 'IN_PROGRESS');
  const slipId = quickRes.slipIds[0];
  const createdSlip = gas.db.byId('DebtHandoverSlips', slipId);
  assert.equal(createdSlip.slip_status, 'ACCEPTED');
  assert.match(createdSlip.slip_code, /^CN-\d{6}-01-/);

  // 2. Also create a second slip for same customer WITHOUT photo, left PENDING_ACCEPT
  const secondRes = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'DH3-QUICK-02',
      assigned_sales_user_id: salesUserId,
      handover_date: '2026-12-29',
      manual_slips: [{
        slip_code: 'PN-NOIMG-01',
        customer_name: 'Quán Cà Phê Sen',
        customer_phone: '0911222333',
        assigned_amount: 750000
      }]
    }
  });
  assert.equal(secondRes.success, true);
  const slip2Id = secondRes.slipIds[0];

  // Check missingProofSlips before attaching proof
  const wsBefore = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token });
  assert.equal(wsBefore.success, true);
  assert.equal(wsBefore.summary.missingProofSlips, 1);
  const s1Before = wsBefore.slips.find(s => s.handoverSlipId === slipId);
  assert.equal(s1Before.proofCount, 2);
  assert.equal(s1Before.proofGallery.length, 2);

  // 3. Attach proof directly onto PENDING_ACCEPT slip using attach_proof_only + set_as_primary_proof
  const attachRes = gas.post({
    action: 'mnDebtHandoverLogFollowUp',
    sessionToken: accountant.token,
    input: {
      handover_slip_id: slip2Id,
      attach_proof_only: true,
      proof_file_id: proofFiles[2].fid,
      proof_url: proofFiles[2].url,
      set_as_primary_proof: true,
      note: 'Ảnh phiếu nợ gốc chụp tại kho'
    }
  });
  assert.equal(attachRes.success, true, 'Attach proof failed: ' + JSON.stringify(attachRes));
  assert.equal(attachRes.attachedProofCount, 1);
  assert.equal(attachRes.proofUrl, proofFiles[2].url);

  // 4. Verify workspace proofGallery, missingProofSlips = 0, and customerSummaries aggregation
  const wsAfter = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token });
  assert.equal(wsAfter.summary.missingProofSlips, 0);
  const custSen = wsAfter.customerSummaries.find(c => c.customerName === 'Quán Cà Phê Sen');
  assert.ok(custSen, 'Expected customerSummaries entry for Quán Cà Phê Sen');
  assert.equal(custSen.totalSlips, 2);
  assert.equal(custSen.totalActualAmount, 2000000);
  assert.equal(custSen.totalRemainingAmount, 2000000);
  assert.equal(custSen.proofCount, 3);

  // 5. Verify Sales with DEBT_HANDOVER.TRACK can upload a proof asset with link-sharing enabled
  const upProof = gas.post({
    action: 'mnMediaSaveDriveAsset',
    sessionToken: salesLogin.sessionToken,
    input: {
      mode: 'UPLOAD',
      scope: 'proofs',
      sub_key: 'quick-test',
      file_name: 'receipt.webp',
      mime_type: 'image/webp',
      base64_data: Buffer.from('RIFF\x00\x00\x00\x00WEBP').toString('base64')
    }
  });
  assert.equal(upProof.success, true, 'Proof upload by Sales failed: ' + JSON.stringify(upProof));
  assert.ok(upProof.cdnUrl.startsWith('https://lh3.googleusercontent.com/d/'));

  const audit = gas.ctx.mnAuditRelationalIntegrityReadOnly();
  assert.equal(audit.success, true, 'Relational audit failed: ' + JSON.stringify(audit.findings));
});

test('Debt Handover OCR Scan: fallback without key, Gemini Vision mock on 9-row list, and KiotViet short-code DH067158 linking', () => {
  const { gas, admin, accountant, customer } = setupFullEnvironment();

  const hieuRes = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: admin,
    input: { phone: '0900000088', fullName: 'Võ Quang Hiếu', password: 'StaffPassword123!', roleCodes: ['SALES'] }
  });
  assert.equal(hieuRes.success, true);

  // 1. Without MN_GEMINI_API_KEY -> cleanly requests browser OCR fallback
  const fbRes = gas.post({
    action: 'mnDebtHandoverScanImage',
    sessionToken: accountant.token,
    input: { base64_data: Buffer.from('fake-jpeg').toString('base64'), mime_type: 'image/jpeg' }
  });
  assert.equal(fbRes.success, true);
  assert.equal(fbRes.engine, 'CLIENT_OCR_REQUIRED');
  assert.equal(fbRes.fallbackToClientOcr, true);

  // 2. With mock MN_GEMINI_API_KEY + UrlFetchApp -> parses exact 9-row table from uploaded Image 1
  gas.propsStore.set('MN_GEMINI_API_KEY', 'test-gemini-key-only');
  let capturedHeaders = null;
  let capturedUrl = '';
  gas.ctx.UrlFetchApp = {
    fetch(url, params) {
      capturedUrl = String(url);
      capturedHeaders = params && params.headers;
      const geminiPayload = {
        mode: 'HANDOVER_TABLE',
        sales_name_hint: 'Hiếu',
        handover_date: '2026-12-09',
        rows: [
          { slip_date: '3/12/2026', customer_name: 'Trần Dương', slip_code: '67292', assigned_amount: 2770200, sales_name_hint: 'Hiếu', handover_date: '9/12/2026' },
          { slip_date: '2/12/2026', customer_name: 'Thu Ba', slip_code: '67158', assigned_amount: 592173 },
          { slip_date: '3/12/2026', customer_name: 'Anh Phi', slip_code: '67293', assigned_amount: 2683000 },
          { slip_date: '4/12/2026', customer_name: 'Thúy Hiệp Thành', slip_code: '67432', assigned_amount: 3145000 },
          { slip_date: '7/12/2026', customer_name: 'Kim Hồng', slip_code: '67694', assigned_amount: 2523095 },
          { slip_date: '30/11/2026', customer_name: 'Thúy Hiệp Thành', slip_code: '66886', assigned_amount: 3145000 },
          { slip_date: '30/11/2026', customer_name: 'CH cô Bảy', slip_code: '66887', assigned_amount: 384874 },
          { slip_date: '7/12/2026', customer_name: 'Cô Năm', slip_code: '67691', assigned_amount: 5029186 },
          { slip_date: '7/12/2026', customer_name: 'Thúy Hiệp Thành', slip_code: '67705', assigned_amount: 5031999 }
        ]
      };
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(geminiPayload) }] } }] })
      };
    }
  };
  const scanRes = gas.post({
    action: 'mnDebtHandoverScanImage',
    sessionToken: accountant.token,
    input: { base64_data: Buffer.from('fake-jpeg').toString('base64'), mime_type: 'image/jpeg' }
  });
  assert.equal(scanRes.success, true);
  assert.equal(scanRes.engine, 'GEMINI_VISION');
  assert.equal(scanRes.rows.length, 9);
  assert.equal(scanRes.salesNameHint, 'Hiếu');
  assert.equal(scanRes.matchedSalesUserId, hieuRes.userId);
  assert.equal(scanRes.handoverDate, '2026-12-09');
  assert.equal(scanRes.rows.reduce((s, r) => s + r.assigned_amount, 0), 25304527);
  assert.ok(!capturedUrl.includes('test-gemini-key-only'), 'API key must NEVER be in URL query string');
  assert.equal(capturedHeaders['x-goog-api-key'], 'test-gemini-key-only');

  // 3. Short-code linking: manual slip "67158" auto-links to SalesOrder "DH067158"
  const adminUserId = gas.db.all('Users').find(u => u.phone === '0900000001').user_id;
  const custId = gas.db.all('Customers')[0].customer_id;
  const orderId = 'ORD-KV-67158';
  gas.db.insert('SalesOrders', {
    sales_order_id: orderId,
    order_code: 'DH067158',
    customer_id: custId,
    sales_user_id: hieuRes.userId,
    created_by: adminUserId,
    order_source: 'SALES',
    order_date: '2026-12-02T07:39:00Z',
    recipient_snapshot_json: JSON.stringify({ name: 'Thu Ba', phone: '0908497406' }),
    pricing_snapshot_json: JSON.stringify({ currency: 'VND' }),
    tax_snapshot_json: JSON.stringify({ tax_rate: 0 }),
    subtotal: 592173,
    discount_amount: 0,
    tax_amount: 0,
    delivery_fee: 0,
    grand_total: 592173,
    paid_amount_cache: 0,
    payment_status: 'UNPAID',
    fulfillment_status: 'CONFIRMED',
    delivery_status: 'DELIVERED',
    updated_at: new Date().toISOString()
  }, adminUserId);

  const linkBatch = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'DH-SCAN-LINK-67158',
      auto_accept: true,
      assigned_sales_user_id: hieuRes.userId,
      handover_date: '2026-12-09',
      manual_slips: [{ slip_code: '67158', slip_date: '2026-12-02', customer_name: 'Thu Ba', customer_phone: '0908497406', assigned_amount: 592173 }]
    }
  });
  assert.equal(linkBatch.success, true);
  assert.equal(gas.db.byId('DebtHandoverSlips', linkBatch.slipIds[0]).sales_order_id, orderId);
});

test('Debt Handover Scale Pagination, {DEL} customer matching, 100%-unpaid reset & KiotViet note classifier', () => {
  const { gas, admin, accountant } = setupFullEnvironment();

  const salesRes = gas.post({
    action: 'mnAuthCreateStaff',
    sessionToken: admin,
    input: { phone: '0900000077', fullName: 'Sale Pagination Test', password: 'StaffPassword123!', roleCodes: ['SALES'] }
  });
  assert.equal(salesRes.success, true);

  // Create live CRM customer KH-TESTDEL
  const crmCust = gas.post({
    action: 'mnCrmCreateCustomer',
    sessionToken: admin,
    input: { customer_code: 'KH-TESTDEL', customer_name: 'Khách {DEL} Test', customer_type: 'RETAIL', contact: { full_name: 'Khách {DEL} Test', phone: '0919888777' } }
  });
  assert.equal(crmCust.success, true);

  // Create 5 unpaid slips including one with {DEL} customer_code
  const batchRes = gas.post({
    action: 'mnDebtHandoverCreateBatch',
    sessionToken: accountant.token,
    input: {
      idempotency_key: 'DH-PAG-TEST-01',
      auto_accept: true,
      source_type: 'IMPORT_EXCEL',
      assigned_sales_user_id: salesRes.userId,
      handover_date: '2026-12-30',
      manual_slips: [
        { slip_code: 'DH100001', slip_date: '2026-12-01', customer_name: 'Khách 1', customer_code: 'KH-TESTDEL{DEL}', assigned_amount: 1000000 },
        { slip_code: 'DH100002', slip_date: '2026-12-02', customer_name: 'Khách 2', assigned_amount: 2000000 },
        { slip_code: 'DH100003', slip_date: '2026-12-03', customer_name: 'Khách 3', assigned_amount: 3000000 },
        { slip_code: 'DH100004', slip_date: '2026-12-04', customer_name: 'Khách 4', assigned_amount: 4000000 },
        { slip_code: 'DH100005', slip_date: '2026-12-05', customer_name: 'Khách 5', assigned_amount: 5000000 }
      ]
    }
  });
  assert.equal(batchRes.success, true);
  // Verify {DEL} stripped code matched live CRM customer AND 100% unpaid (collected=0, remaining=assigned)
  const delSlip = gas.db.byId('DebtHandoverSlips', batchRes.slipIds[0]);
  assert.equal(delSlip.customer_id, crmCust.customerId);
  assert.equal(delSlip.collected_amount, 0);
  assert.equal(delSlip.remaining_amount, 1000000);

  // Server-side pagination: limit=2 returns 2 slips, but summary keeps ALL 5 slips / 15,000,000 VND!
  const pg1 = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { page: 1, limit: 2 } });
  assert.equal(pg1.success, true);
  assert.equal(pg1.slips.length, 2);
  assert.equal(pg1.pagination.page, 1);
  assert.equal(pg1.pagination.totalMatched, 5);
  assert.equal(pg1.pagination.totalPages, 3);
  assert.equal(pg1.pagination.hasMore, true);
  assert.equal(pg1.summary.totalSlips, 5);
  assert.equal(pg1.summary.totalRemainingAmount, 15000000);

  const pg3 = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { page: 3, limit: 2 } });
  assert.equal(pg3.slips.length, 1);
  assert.equal(pg3.pagination.hasMore, false);

  // Server-side search query
  const qRes = gas.post({ action: 'mnDebtHandoverGetWorkspace', sessionToken: accountant.token, filters: { query: 'DH100004' } });
  assert.equal(qRes.slips.length, 1);
  assert.equal(qRes.slips[0].slipCode, 'DH100004');

  // KiotViet deterministic note classifier
  const cls1 = gas.ctx.mnKvOrderClassifyNote_('Trả 1 hộp bị bể, giao chành xe 0908123456');
  assert.equal(cls1.category, 'BREAKAGE');
  assert.ok(cls1.entities.tags.includes('DELIVERY'));
  assert.deepStrictEqual(Array.from(cls1.entities.phones), ['0908123456']);
  const cls2 = gas.ctx.mnKvOrderClassifyNote_('KM tem cào tặng quà');
  assert.equal(cls2.category, 'PROMOTION');
  assert.ok(cls2.entities.tags.includes('GIFT'));

  // Regression: Google Sheets auto-coerced Date objects in DATE columns must normalize to YYYY-MM-DD on read & follow-up update
  const targetSlip = pg1.slips[0];
  const rawSlipSheet = gas.ctx.mnDb_().getSheetByName('DebtHandoverSlips');
  const slipHeaders = rawSlipSheet.getRange(1, 1, 1, rawSlipSheet.getLastColumn()).getValues()[0];
  const slipDateCol = slipHeaders.indexOf('slip_date') + 1;
  const dueDateCol = slipHeaders.indexOf('due_date') + 1;
  const pkCol = slipHeaders.indexOf('handover_slip_id') + 1;
  for (let r = 2; r <= rawSlipSheet.getLastRow(); r++) {
    if (String(rawSlipSheet.getRange(r, pkCol).getValue()) === targetSlip.handoverSlipId) {
      rawSlipSheet.getRange(r, slipDateCol).setValue(new Date('2026-11-26T06:00:00.000Z'));
      rawSlipSheet.getRange(r, dueDateCol).setValue('Fri Dec 11 2026 00:00:00 GMT-0600 (Central Standard Time)');
      break;
    }
  }
  const fuRes = gas.post({
    action: 'mnDebtHandoverLogFollowUp',
    sessionToken: accountant.token,
    input: { handover_slip_id: targetSlip.handoverSlipId, contact_channel: 'NOTE', note: 'Sổ ký nợ test DATE coercion' },
  });
  assert.equal(fuRes.success, true, JSON.stringify(fuRes));
  const reloadedSlip = gas.post({
    action: 'mnDebtHandoverGetWorkspace',
    sessionToken: accountant.token,
    filters: { query: targetSlip.slipCode },
  }).slips[0];
  assert.equal(reloadedSlip.slipDate, '2026-11-26');
  assert.equal(reloadedSlip.dueDate, '2026-12-11');
});
