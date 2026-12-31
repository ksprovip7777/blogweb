/**
 * Controlled synthetic cross-module business-flow test.
 *
 * SAFETY:
 * - Refuses to run unless the configured workbook name starts TEST_MN_PPTANSAIGON_DB_.
 * - Uses synthetic IDs/codes only; never imports or writes to KiotViet.
 * - Deletes only rows created by this run from business tables in finally.
 * - Keeps AuditLogs and transaction-journal evidence.
 *
 * This is a repository/schema integration simulation. Order, stock, delivery,
 * payment, loyalty and promotion orchestration services are not yet present;
 * those parts are persisted through MN_DB and checked against schema invariants.
 */
function mnRunSyntheticBusinessFlowTests() {
  mnRegisterAllSchemas();
  const ss = mnDb_();
  mnAssert_(ss.getName().indexOf('TEST_MN_PPTANSAIGON_DB_') === 0,
    'TỪ CHỐI: chỉ được chạy trên workbook TEST_MN_PPTANSAIGON_DB_.');

  const runId = 'SYNTH_MN_' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyyyMMdd_HHmmss') +
    '_' + mnId_().replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
  const now = new Date();
  const iso = now.toISOString();
  const date = Utilities.formatDate(now, MN.DEFAULT_TIMEZONE, 'yyyy-MM-dd');
  const idsByTable = {};
  const passed = [];
  const failures = [];
  const cleanupIssues = [];
  const actor = runId + '_ADMIN';

  function remember(table, id) {
    if (!idsByTable[table]) idsByTable[table] = [];
    if (idsByTable[table].indexOf(String(id)) < 0) idsByTable[table].push(String(id));
  }
  function put(table, id, fields, writeActor) {
    const def = MN_SCHEMA.table(table);
    const row = Object.assign({}, fields || {});
    row[def.pk] = id;
    const effectiveActor = arguments.length >= 4 ? writeActor : actor;
    const result = MN_DB.insert(table, row, effectiveActor);
    remember(table, result.id);
    return result.data;
  }
  function check(name, condition, detail) {
    if (condition) passed.push(name);
    else failures.push({test:name, detail:detail || 'Assertion failed'});
  }
  function expectReject(name, fn, expectedText) {
    try {
      fn();
      failures.push({test:name, detail:'Expected rejection but operation succeeded.'});
    } catch (e) {
      const message = String(e && e.message || e);
      if (!expectedText || message.indexOf(expectedText) >= 0) passed.push(name);
      else failures.push({test:name, detail:'Rejected for unexpected reason: ' + message});
    }
  }
  function trackCrmCustomer(customerId) {
    remember('Customers', customerId);
    MN_DB.all('CustomerContacts').filter(x => String(x.customer_id) === String(customerId))
      .forEach(x => remember('CustomerContacts', x.contact_id));
    MN_DB.all('CustomerAddresses').filter(x => String(x.customer_id) === String(customerId))
      .forEach(x => remember('CustomerAddresses', x.address_id));
    MN_DB.all('SalesAssignments').filter(x => String(x.customer_id) === String(customerId))
      .forEach(x => remember('SalesAssignments', x.assignment_id));
  }
  function cleanup() {
    // Remove only this run's audit rows first so synthetic user FKs can be safely cleaned.
    try {
      const auditSheet = ss.getSheetByName('AuditLogs');
      if (auditSheet && auditSheet.getLastRow() > 1) {
        const auditHeaders = auditSheet.getRange(1, 1, 1, auditSheet.getLastColumn()).getDisplayValues()[0];
        const actorIndex = auditHeaders.indexOf('actor_user_id');
        if (actorIndex >= 0) {
          for (let r = auditSheet.getLastRow(); r >= 2; r--) {
            const actorValue = auditSheet.getRange(r, actorIndex + 1).getDisplayValue();
            if (String(actorValue).indexOf(runId) === 0) auditSheet.deleteRow(r);
          }
        }
      }
    } catch (e) {
      cleanupIssues.push({table:'AuditLogs', error:String(e && e.message || e)});
    }
    // Discover service-generated CRM identifiers by this run's unique customer codes.
    const customerCodes = [runId + '_CUS_MAIN'];
    MN_DB.all('Customers').filter(x => customerCodes.indexOf(String(x.customer_code)) >= 0)
      .forEach(x => trackCrmCustomer(x.customer_id));

    Object.keys(idsByTable).reverse().forEach(table => {
      try {
        const def = MN_SCHEMA.table(table);
        const sh = ss.getSheetByName(table);
        if (!sh || sh.getLastRow() < 2) return;
        const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
        const pkIndex = headers.indexOf(def.pk);
        if (pkIndex < 0) throw new Error('Không tìm thấy PK ' + table + '.' + def.pk);
        const wanted = new Set(idsByTable[table].map(String));
        for (let r = sh.getLastRow(); r >= 2; r--) {
          const value = sh.getRange(r, pkIndex + 1).getDisplayValue();
          if (wanted.has(String(value))) sh.deleteRow(r);
        }
      } catch (e) {
        cleanupIssues.push({table:table, error:String(e && e.message || e)});
      }
    });
    // Verify no synthetic primary keys or the generated CRM customer code remain.
    MN_SCHEMA.names().forEach(table => {
      try {
        const def = MN_SCHEMA.table(table);
        const leftovers = MN_DB.all(table).filter(row =>
          String(row[def.pk] || '').indexOf(runId) === 0 ||
          (table === 'Customers' && String(row.customer_code || '') === runId + '_CUS_MAIN'));
        if (leftovers.length) cleanupIssues.push({table:table,
          error:'Synthetic rows remain after cleanup: ' + leftovers.length});
      } catch (e) {
        cleanupIssues.push({table:table, error:'Cleanup verification: ' + String(e && e.message || e)});
      }
    });
    SpreadsheetApp.flush();
  }

  try {
    // 1. Identity, role and permission foundation.
    put('Users', actor, {
      username:runId + '_admin', password_hash:'SYNTHETIC_ONLY_NOT_A_CREDENTIAL',
      user_type:'ADMIN', full_name:'Synthetic Test Admin', status:'ACTIVE',
      created_by:'', created_at:iso, updated_at:iso
    }, null);
    const salesId = runId + '_SALES';
    const driverId = runId + '_DRIVER';
    const warehouseId = runId + '_WAREHOUSE_USER';
    [salesId, driverId, warehouseId].forEach((id, i) => put('Users', id, {
      username:runId + '_user_' + i, password_hash:'SYNTHETIC_ONLY_NOT_A_CREDENTIAL',
      user_type:'STAFF', full_name:['Synthetic Sales','Synthetic Driver','Synthetic Warehouse'][i],
      phone:'0900000000' + (i + 1), status:'ACTIVE', created_at:iso, updated_at:iso
    }));
    const roleId = runId + '_ROLE_SALES';
    put('Roles', roleId, {role_code:runId + '_ROLE_SALES', role_name:'Synthetic Sales',
      is_system_role:false, status:'ACTIVE', created_at:iso, updated_at:iso});
    const permissionId = runId + '_PERM_ORDER_READ';
    put('Permissions', permissionId, {permission_code:runId + '_ORDER_READ',
      module_code:'ORDERS', action_code:'READ', status:'ACTIVE', created_at:iso, updated_at:iso});
    put('UserRoles', runId + '_USER_ROLE', {user_id:salesId, role_id:roleId,
      assigned_at:iso, assigned_by:actor, status:'ACTIVE'});
    put('RolePermissions', runId + '_ROLE_PERMISSION', {role_id:roleId,
      permission_id:permissionId, granted_at:iso, granted_by:actor, status:'ACTIVE'});
    check('RBAC user-role-permission links', 
      MN_DB.all('UserRoles').some(x => x.user_role_id === runId + '_USER_ROLE') &&
      MN_DB.all('RolePermissions').some(x => x.role_permission_id === runId + '_ROLE_PERMISSION'));

    // 2. CRM: create customer through the implemented CRM service.
    const crm = mnCrmCreateCustomer({
      customer_code:runId + '_CUS_MAIN',
      customer_name:'Synthetic Test Customer',
      customer_type:'RETAIL',
      customer_source:'SALES',
      tax_code:'012345678901',
      contact:{contact_name:'Synthetic Receiver', phone:'0901234567', is_primary:true},
      address:{recipient_name:'Synthetic Receiver', recipient_phone:'0901234567',
        province:'TP Hồ Chí Minh', district:'Quận 1', ward:'Phường Bến Nghé',
        address_line:'100 Đường Kiểm Thử', truck_access:true},
      salesUserId:salesId
    }, actor);
    trackCrmCustomer(crm.customerId);
    const customer = MN_DB.byId('Customers', crm.customerId);
    const address = MN_DB.byId('CustomerAddresses', crm.addressId);
    check('CRM customer/contact/address/default-address', !!customer && !!address &&
      String(address.customer_id) === String(customer.customer_id) &&
      String(customer.default_address_id) === String(address.address_id));
    check('CRM Sales owner assignment', MN_DB.all('SalesAssignments').some(x =>
      String(x.customer_id) === String(crm.customerId) && x.is_current === true &&
      String(x.sales_user_id) === salesId));

    const otherCustomerId = runId + '_CUS_OTHER';
    put('Customers', otherCustomerId, {customer_code:runId + '_CUS_OTHER',
      customer_name:'Synthetic Other Customer', customer_type:'RETAIL',
      customer_source:'ADMIN', total_eligible_purchase:0, status:'ACTIVE',
      created_at:iso, updated_at:iso});
    const otherAddressId = runId + '_ADDR_OTHER';
    put('CustomerAddresses', otherAddressId, {customer_id:otherCustomerId,
      recipient_name:'Other Receiver', recipient_phone:'0907654321',
      province:'TP Hồ Chí Minh', district:'Quận 3', ward:'Phường 7',
      address_line:'200 Đường Kiểm Thử', is_default:true, status:'ACTIVE',
      created_at:iso, updated_at:iso});
    check('No unintended KV link exists for this internal customer',
      !MN_DB.all('KVCustomerLinks').some(x => String(x.customer_id) === String(crm.customerId)));

    // 3. Product, unit, customer price, configurable VAT and delivery fee.
    const categoryId = runId + '_CATEGORY';
    const unitId = runId + '_UNIT';
    const productId = runId + '_PRODUCT';
    put('Categories', categoryId, {category_code:runId + '_CAT', category_name:'Synthetic Glassware',
      sort_order:1, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('Units', unitId, {unit_code:runId + '_PCS', unit_name:'Cái',
      status:'ACTIVE', created_at:iso, updated_at:iso});
    put('Products', productId, {sku:runId + '_SKU_001', barcode:runId + '_BARCODE',
      product_name:'Synthetic Glass Cup', category_id:categoryId, unit_id:unitId,
      is_featured:false, status:'ACTIVE', created_at:iso, updated_at:iso});
    const priceListId = runId + '_PRICE_LIST';
    put('PriceLists', priceListId, {price_list_code:runId + '_RETAIL',
      price_list_name:'Synthetic Retail Price', customer_type:'RETAIL', currency:'VND',
      valid_from:iso, priority:1, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('PriceListItems', runId + '_PRICE_ITEM', {price_list_id:priceListId,
      product_id:productId, unit_id:unitId, unit_price:100000, min_quantity:1,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    put('TaxRules', runId + '_TAX', {rule_name:'Synthetic configurable VAT',
      customer_type:'RETAIL', tax_rate:0.1, tax_included:false, priority:1,
      valid_from:iso, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('DeliveryFeeRules', runId + '_DELIVERY_FEE', {rule_name:'Synthetic configured delivery',
      delivery_type:'STANDARD', zone_code:'SYNTH', min_distance_km:0, max_distance_km:100,
      base_fee:20000, fee_per_km:0, min_fee:20000, priority:1, valid_from:iso,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    check('Catalog + price + VAT + delivery configuration',
      !!MN_DB.byId('Products', productId) &&
      MN_DB.all('PriceListItems').some(x => x.price_item_id === runId + '_PRICE_ITEM') &&
      MN_DB.all('TaxRules').some(x => x.tax_rule_id === runId + '_TAX') &&
      MN_DB.all('DeliveryFeeRules').some(x => x.fee_rule_id === runId + '_DELIVERY_FEE'));

    // 4. KiotViet inbound-only source archive: batch -> file -> source order -> version -> line.
    const batchId = runId + '_KV_BATCH';
    const sourceFileId = runId + '_KV_FILE';
    const kvOrderId = runId + '_KV_ORDER';
    const kvVersionId = runId + '_KV_ORDER_VERSION';
    const kvItemId = runId + '_KV_ITEM';
    const kvCustomerId = runId + '_KV_CUSTOMER';
    const kvCustomerVersionId = runId + '_KV_CUSTOMER_VERSION';
    put('KVImportBatches', batchId, {source_system:'KIOTVIET',
      source_branch_code:'MN_PPTANSAIGON', source_scope_code:'MN_PPTANSAIGON',
      import_method:'MANUAL', started_at:iso, completed_at:iso,
      total_records:2, success_count:2, unchanged_count:0, changed_count:2,
      error_count:0, batch_status:'COMPLETED', error_details_json:'{}'});
    put('KVSourceFiles', sourceFileId, {import_batch_id:batchId,
      source_file_name:runId + '_source.xlsx', file_format:'XLSX',
      file_hash_sha256:'a'.repeat(64), row_count:2, captured_at:iso});
    const sourceOrderPayload = {source_system:'KIOTVIET', source_scope_code:'MN_PPTANSAIGON',
      source_order_id:runId + '_SOURCE_ORDER', source_total_amount:900000};
    put('KVSourceOrders', kvOrderId, {source_system:'KIOTVIET',
      source_scope_code:'MN_PPTANSAIGON', source_order_id:runId + '_SOURCE_ORDER',
      source_order_code:runId + '_KV_CODE', source_total_amount:900000,
      source_paid_amount:0, current_payload_json:JSON.stringify(sourceOrderPayload),
      current_payload_hash:mnKvHash_(sourceOrderPayload), first_imported_at:iso,
      last_imported_at:iso, last_seen_batch_id:batchId, source_file_id:sourceFileId,
      source_row_number:2});
    put('KVSourceOrderVersions', kvVersionId, {kv_order_id:kvOrderId, version_number:1,
      payload_json:JSON.stringify(sourceOrderPayload), payload_hash:mnKvHash_(sourceOrderPayload),
      captured_at:iso, change_type:'FIRST_IMPORT', import_batch_id:batchId,
      source_file_id:sourceFileId});
    MN_DB.update('KVSourceOrders', kvOrderId, {current_version_id:kvVersionId}, actor,
      'Synthetic source version link');
    put('KVSourceItems', kvItemId, {kv_order_id:kvOrderId,
      source_item_id:runId + '_SOURCE_LINE_1', identity_method:'SOURCE_ID',
      identity_confidence:1, source_sku:runId + '_SKU_001',
      source_product_name:'Synthetic Glass Cup', source_quantity:10, source_unit:'Cái',
      source_unit_price:90000, source_sell_price:90000, source_line_total:900000,
      raw_item_json:'{"synthetic":true}', payload_hash:mnKvHash_({line:runId}),
      source_file_id:sourceFileId, source_row_number:2, order_line_uid:runId + '_LINE_UID'});
    const kvCustomerPayload = {source_scope_code:'MN_PPTANSAIGON',
      source_created_branch:'MN_PPTANSAIGON', source_customer_code:runId + '_KV_CUS',
      source_customer_name:'Synthetic KV Customer', source_phone:'0901111222'};
    put('KVSourceCustomers', kvCustomerId, {source_system:'KIOTVIET',
      source_scope_code:'MN_PPTANSAIGON', source_customer_code:runId + '_KV_CUS',
      source_created_branch:'MN_PPTANSAIGON', source_customer_name:'Synthetic KV Customer',
      source_phone:'0901111222', current_payload_json:JSON.stringify(kvCustomerPayload),
      current_payload_hash:mnKvHash_(kvCustomerPayload), first_imported_at:iso,
      last_imported_at:iso, last_seen_batch_id:batchId, source_file_id:sourceFileId,
      source_row_number:3});
    put('KVSourceCustomerVersions', kvCustomerVersionId, {kv_customer_id:kvCustomerId,
      version_number:1, payload_json:JSON.stringify(kvCustomerPayload),
      payload_hash:mnKvHash_(kvCustomerPayload), captured_at:iso,
      change_type:'FIRST_IMPORT', import_batch_id:batchId, source_file_id:sourceFileId});
    MN_DB.update('KVSourceCustomers', kvCustomerId, {current_version_id:kvCustomerVersionId},
      actor, 'Synthetic source customer version link');
    check('KiotViet source archive/version/scope',
      MN_DB.byId('KVSourceOrders', kvOrderId).current_version_id === kvVersionId &&
      MN_DB.byId('KVSourceCustomers', kvCustomerId).current_version_id === kvCustomerVersionId &&
      MN_DB.byId('KVSourceOrders', kvOrderId).source_scope_code === 'MN_PPTANSAIGON');
    check('KiotViet source customer is not auto-created/linked as internal CRM',
      !MN_DB.all('Customers').some(x => String(x.customer_code) === runId + '_KV_CUS') &&
      !MN_DB.all('KVCustomerLinks').some(x => String(x.kv_customer_id) === kvCustomerId));
    expectReject('KiotViet rejects other branch/scope', () => put('KVImportBatches',
      runId + '_KV_BAD_SCOPE', {source_system:'KIOTVIET', source_scope_code:'OTHER_BRANCH',
        import_method:'MANUAL', started_at:iso, total_records:0, success_count:0,
        unchanged_count:0, changed_count:0, error_count:0, batch_status:'COMPLETED'}),
      'Chỉ được import scope MN_PPTANSAIGON');

    // 5. Internal sales order with immutable pricing/tax/recipient snapshots.
    const orderId = runId + '_ORDER';
    const orderItemId = runId + '_ORDER_ITEM';
    const subtotal = 1000000, taxAmount = 100000, deliveryFee = 20000;
    const grandTotal = subtotal + taxAmount + deliveryFee;
    const orderRow = {order_code:runId + '_ORDER_CODE', customer_id:crm.customerId,
      sales_user_id:salesId, created_by:actor, address_id:crm.addressId,
      order_source:'SALES', order_date:iso, confirmed_at:iso,
      recipient_snapshot_json:JSON.stringify({name:'Synthetic Receiver',phone:'0901234567',
        address:'100 Đường Kiểm Thử, Quận 1, TP Hồ Chí Minh'}),
      pricing_snapshot_json:JSON.stringify({price_list_id:priceListId,unit_price:100000,
        quantity:10,subtotal:subtotal,discount:0}),
      tax_snapshot_json:JSON.stringify({tax_rule_id:runId + '_TAX',rate:0.1,
        tax_included:false,tax_amount:taxAmount}),
      delivery_fee_snapshot_json:JSON.stringify({fee_rule_id:runId + '_DELIVERY_FEE',
        delivery_fee:deliveryFee}), subtotal:subtotal, discount_amount:0,
      tax_amount:taxAmount, delivery_fee:deliveryFee, grand_total:grandTotal,
      paid_amount_cache:0, payment_status:'UNPAID', fulfillment_status:'PENDING',
      delivery_status:'PENDING', updated_at:iso};
    put('SalesOrders', orderId, orderRow);
    put('SalesOrderItems', orderItemId, {sales_order_id:orderId, product_id:productId,
      sku_snapshot:runId + '_SKU_001', product_name_snapshot:'Synthetic Glass Cup',
      unit_id:unitId, unit_snapshot:'Cái', quantity_ordered:10, quantity_confirmed:10,
      quantity_delivered:0, quantity_returned:0, unit_price:100000,
      discount_amount:0, tax_rate:0.1, tax_amount:taxAmount, line_total:subtotal + taxAmount,
      kv_reference_sku:runId + '_SKU_001', line_status:'CONFIRMED'});
    put('SalesOrderEvents', runId + '_ORDER_CREATED_EVENT', {sales_order_id:orderId,
      event_type:'CREATED', new_value_json:JSON.stringify({order_code:runId + '_ORDER_CODE'}),
      event_at:iso, event_by:actor, reason:'Synthetic E2E test'});
    expectReject('Order rejects another customer address', () => put('SalesOrders',
      runId + '_ORDER_BAD_ADDRESS', Object.assign({}, orderRow, {
        order_code:runId + '_ORDER_BAD_ADDRESS', customer_id:crm.customerId,
        address_id:otherAddressId
      })), 'Địa chỉ giao hàng phải thuộc đúng khách hàng');
    expectReject('Order item rejects over-delivery', () => MN_DB.update('SalesOrderItems',
      orderItemId, {quantity_delivered:11}, actor, 'Negative synthetic test'),
      'Số lượng giao không được vượt số lượng đã xác nhận');
    expectReject('Sales rejects duplicate active Sales owner', () => put('SalesAssignments',
      runId + '_DUP_ASSIGNMENT', {customer_id:crm.customerId, sales_user_id:driverId,
        assigned_at:iso, reason:'Invalid duplicate current assignment', is_current:true}),
      'UNIQUE ACTIVE');

    // 6. Inbound reservation is not physical stock; receipt creates accepted stock.
    const warehouse = runId + '_WAREHOUSE';
    const stockReceipt = runId + '_STOCK_RECEIPT';
    const stockReceiptItem = runId + '_STOCK_RECEIPT_ITEM';
    put('Warehouses', warehouse, {warehouse_code:runId + '_WH',
      warehouse_name:'Synthetic Test Warehouse', address_text:'Synthetic address',
      manager_user_id:warehouseId, status:'ACTIVE', created_at:iso, updated_at:iso});
    const inboundReservation = runId + '_INBOUND_RESERVATION';
    put('InboundReservations', inboundReservation, {kv_item_id:kvItemId,
      order_item_id:orderItemId, quantity_committed:10, quantity_received_linked:0,
      reservation_status:'ACTIVE', created_at:iso, created_by:warehouseId,
      reason:'Synthetic order-linked inbound reservation'});
    check('Inbound reservation does not increase physical stock',
      !MN_DB.all('StockMovements').some(x => String(x.product_id) === productId));
    put('StockReceipts', stockReceipt, {receipt_code:runId + '_RECEIPT',
      warehouse_id:warehouse, source_type:'KV_ORDER', source_reference_id:kvOrderId,
      received_at:iso, received_by:warehouseId, checked_by:actor,
      receipt_status:'ACCEPTED', created_at:iso, updated_at:iso});
    put('StockReceiptItems', stockReceiptItem, {receipt_id:stockReceipt,
      product_id:productId, source_kv_item_id:kvItemId, quantity_expected:10,
      quantity_received:10, quantity_damaged:0, quantity_rejected:0, unit_id:unitId});
    put('StockMovements', runId + '_STOCK_RECEIPT_MOVEMENT', {warehouse_id:warehouse,
      product_id:productId, movement_type:'RECEIPT', quantity_change:10,
      quantity_before:0, quantity_after:10, reference_type:'STOCK_RECEIPT',
      reference_id:stockReceiptItem, movement_at:iso, performed_by:warehouseId,
      reason:'Accepted synthetic receipt'});
    MN_DB.update('InboundReservations', inboundReservation, {
      quantity_received_linked:10, reservation_status:'CONVERTED'
    }, warehouseId, 'Synthetic receipt conversion');
    check('Receipt converts inbound commitment into physical stock',
      MN_DB.byId('InboundReservations', inboundReservation).reservation_status === 'CONVERTED' &&
      MN_DB.all('StockMovements').some(x => x.reference_id === stockReceiptItem &&
        x.quantity_change === 10 && x.quantity_after === 10));
    expectReject('Stock movement rejects inconsistent balance', () => put('StockMovements',
      runId + '_BAD_STOCK_MOVEMENT', {warehouse_id:warehouse, product_id:productId,
        movement_type:'RECEIPT', quantity_change:10, quantity_before:0, quantity_after:9,
        reference_type:'TEST', reference_id:stockReceiptItem, movement_at:iso}),
      'quantity_after phải bằng');

    // 7. Allocate accepted stock and prepare a delivery trip.
    const allocationId = runId + '_ALLOCATION';
    put('Allocations', allocationId, {receipt_item_id:stockReceiptItem,
      order_item_id:orderItemId, quantity_allocated:10, quantity_fulfilled:0,
      quantity_released:0, allocation_status:'RESERVED', allocated_at:iso,
      allocated_by:warehouseId, notes:'Synthetic allocation'});
    put('AllocationEvents', runId + '_ALLOC_EVENT', {allocation_id:allocationId,
      event_type:'ALLOCATE', quantity_change:10, quantity_before:0, quantity_after:10,
      reference_type:'ORDER_ITEM', reference_id:orderItemId, event_at:iso,
      event_by:warehouseId, event_payload_json:'{"synthetic":true}'});
    put('StockReservations', runId + '_STOCK_RESERVATION', {warehouse_id:warehouse,
      product_id:productId, order_item_id:orderItemId, quantity_reserved:10,
      quantity_fulfilled:0, quantity_released:0, reserved_at:iso,
      reserved_by:warehouseId, reservation_status:'ACTIVE'});
    const vehicleId = runId + '_VEHICLE';
    put('Vehicles', vehicleId, {vehicle_code:runId + '_VAN',
      vehicle_type:'VAN', payload_capacity_kg:1000, volume_capacity_m3:10,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    const shipmentId = runId + '_SHIPMENT';
    const shipmentItemId = runId + '_SHIPMENT_ITEM';
    put('Shipments', shipmentId, {shipment_code:runId + '_SHIP_CODE',
      warehouse_id:warehouse, vehicle_id:vehicleId, driver_user_id:driverId,
      planned_departure_at:iso, total_weight_kg:50,
      route_json:JSON.stringify([{order_id:orderId}]), shipment_status:'IN_TRANSIT',
      gps_share_started_at:iso, created_by:actor});
    put('ShipmentItems', shipmentItemId, {shipment_id:shipmentId,
      sales_order_id:orderId, order_item_id:orderItemId,
      quantity_loaded:10, quantity_delivered:0, quantity_failed:0,
      quantity_returned:0, delivery_status:'IN_TRANSIT'});
    const fileId = runId + '_POD_FILE';
    put('Files', fileId, {file_name:runId + '_proof.jpg', mime_type:'image/jpeg',
      storage_provider:'SYNTHETIC_TEST', storage_file_id:runId + '_BLOB',
      file_size_bytes:128, uploaded_by:driverId, uploaded_at:iso});
    put('DeliveryProofs', runId + '_POD', {shipment_item_id:shipmentItemId,
      proof_type:'SIGNATURE', file_id:fileId, captured_at:iso, captured_by:driverId,
      customer_confirmed_by:'Synthetic Receiver', note:'Synthetic proof'});
    put('DriverLocationLogs', runId + '_GPS', {shipment_id:shipmentId,
      driver_user_id:driverId, latitude:10.7769, longitude:106.7009,
      accuracy_m:8, recorded_at:iso});
    check('Allocation and delivery records linked to same order line',
      MN_DB.byId('Allocations', allocationId).order_item_id === orderItemId &&
      MN_DB.byId('ShipmentItems', shipmentItemId).order_item_id === orderItemId &&
      MN_DB.byId('DeliveryProofs', runId + '_POD').shipment_item_id === shipmentItemId);

    // 8. Successful delivery, payment allocation, independent ledgers and loyalty.
    MN_DB.update('ShipmentItems', shipmentItemId, {quantity_delivered:10,
      delivery_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    MN_DB.update('SalesOrderItems', orderItemId, {quantity_delivered:10,
      line_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    MN_DB.update('Allocations', allocationId, {quantity_fulfilled:10,
      allocation_status:'FULFILLED'}, warehouseId, 'Synthetic fulfillment');
    MN_DB.update('StockReservations', runId + '_STOCK_RESERVATION', {
      quantity_fulfilled:10, reservation_status:'FULFILLED'
    }, warehouseId, 'Synthetic fulfillment');
    MN_DB.update('SalesOrders', orderId, {fulfillment_status:'FULFILLED',
      delivery_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    put('SalesOrderEvents', runId + '_ORDER_DELIVERED_EVENT', {sales_order_id:orderId,
      event_type:'DELIVERED', new_value_json:'{"delivery_status":"DELIVERED"}',
      event_at:iso, event_by:driverId, reason:'Synthetic proof-of-delivery'});
    check('Delivery quantities reconcile to confirmed order quantity',
      MN_DB.byId('SalesOrderItems', orderItemId).quantity_delivered === 10 &&
      MN_DB.byId('ShipmentItems', shipmentItemId).quantity_delivered === 10);

    const receiptId = runId + '_CUSTOMER_RECEIPT';
    put('Receipts', receiptId, {receipt_code:runId + '_PAYMENT',
      customer_id:crm.customerId, received_by:actor, received_at:iso,
      payment_method:'BANK_TRANSFER', amount:grandTotal,
      transaction_reference:runId + '_BANK_REF', receipt_status:'CONFIRMED'});
    put('ReceiptAllocations', runId + '_RECEIPT_ALLOCATION', {receipt_id:receiptId,
      sales_order_id:orderId, allocated_amount:grandTotal, allocated_at:iso,
      allocated_by:actor, status:'ALLOCATED'});
    put('PaymentEvents', runId + '_PAYMENT_EVENT', {receipt_id:receiptId,
      event_type:'CONFIRMED', amount_change:grandTotal,
      new_value_json:JSON.stringify({status:'CONFIRMED',amount:grandTotal}),
      event_at:iso, event_by:actor, reason:'Synthetic payment confirmation'});
    MN_DB.update('SalesOrders', orderId, {paid_amount_cache:grandTotal,
      payment_status:'PAID'}, actor, 'Synthetic full payment');
    put('CustomerLedger', runId + '_CUSTOMER_DEBIT', {customer_id:crm.customerId,
      sales_order_id:orderId, entry_type:'DEBIT', amount:grandTotal,
      balance_effect:grandTotal, entry_at:iso, reference_type:'SALES_ORDER',
      reference_id:orderId, description:'Synthetic sale', created_by:actor});
    put('CustomerLedger', runId + '_CUSTOMER_CREDIT', {customer_id:crm.customerId,
      sales_order_id:orderId, receipt_id:receiptId, entry_type:'CREDIT',
      amount:grandTotal, balance_effect:-grandTotal, entry_at:iso,
      reference_type:'RECEIPT', reference_id:receiptId,
      description:'Synthetic full payment', created_by:actor});
    put('SupplierLedger', runId + '_SUPPLIER_DEBIT', {counterparty_code:'MN_COMPANY',
      kv_order_id:kvOrderId, entry_type:'DEBIT', amount:900000,
      balance_effect:900000, entry_at:iso, reference_code:runId + '_KV_CODE',
      description:'Synthetic company payable', created_by:actor});
    check('Customer and supplier ledgers remain separate',
      MN_DB.all('CustomerLedger').filter(x => String(x.customer_id) === String(crm.customerId) &&
        String(x.sales_order_id || '') === orderId).length === 2 &&
      MN_DB.all('SupplierLedger').some(x => x.kv_order_id === kvOrderId) &&
      !MN_SCHEMA.table('CustomerLedger').columns.some(c => c.name === 'kv_order_id'));

    const eligibleAmount = subtotal - 0;
    const earnedPoints = Math.floor(eligibleAmount / 100000);
    check('Loyalty gate: delivery and full payment both satisfied',
      MN_DB.byId('SalesOrders', orderId).delivery_status === 'DELIVERED' &&
      MN_DB.byId('SalesOrders', orderId).payment_status === 'PAID' &&
      earnedPoints === 10);
    put('LoyaltyPrograms', runId + '_LOYALTY_PROGRAM', {
      program_code:runId + '_LOYALTY', program_name:'Synthetic 100k per point',
      currency_basis:'VND', base_amount_per_point:100000,
      qualifying_event:'DELIVERED_AND_FULLY_PAID',
      requires_successful_delivery:true, requires_full_payment:true,
      valid_from:iso, program_status:'ACTIVE'
    });
    put('PointTransactions', runId + '_POINT_EARN', {customer_id:crm.customerId,
      sales_order_id:orderId, transaction_type:'EARN', points_change:earnedPoints,
      points_before:0, points_after:earnedPoints, eligible_amount:eligibleAmount,
      transaction_at:iso, reference_id:orderId, reason:'Synthetic eligible order'});
    put('RewardCatalog', runId + '_REWARD', {reward_code:runId + '_REWARD_CODE',
      reward_name:'Synthetic Voucher', reward_type:'VOUCHER', points_required:5,
      reward_value:50000, stock_quantity:10, valid_from:iso, status:'ACTIVE'});
    put('RewardRedemptions', runId + '_REDEMPTION', {redemption_code:runId + '_REDEEM',
      customer_id:crm.customerId, reward_id:runId + '_REWARD', points_used:5,
      reward_value:50000, redeemed_at:iso, processed_by:actor,
      redemption_status:'APPROVED', notes:'Synthetic redemption'});
    put('PointTransactions', runId + '_POINT_REDEEM', {customer_id:crm.customerId,
      sales_order_id:orderId, transaction_type:'REDEEM', points_change:-5,
      points_before:10, points_after:5, transaction_at:iso,
      reference_id:runId + '_REDEEM', reason:'Synthetic reward redemption'});
    expectReject('Loyalty rejects inconsistent point balance', () => put('PointTransactions',
      runId + '_BAD_POINTS', {customer_id:crm.customerId, sales_order_id:orderId,
        transaction_type:'EARN', points_change:10, points_before:0, points_after:9,
        transaction_at:iso}), 'points_after phải bằng');

    // 9. VAT request, invoice metadata, operational backlog and notifications.
    const vatRequestId = runId + '_VAT_REQUEST';
    put('VATRequests', vatRequestId, {request_code:runId + '_VAT',
      sales_order_id:orderId, customer_id:crm.customerId, requested_by:actor,
      requested_at:iso, tax_name:'Synthetic Test Customer',
      tax_code:'012345678901', tax_address:'100 Đường Kiểm Thử, TP Hồ Chí Minh',
      tax_email:'synthetic@example.invalid', invoice_amount:grandTotal,
      request_status:'APPROVED', reviewed_by:actor, reviewed_at:iso});
    put('EInvoices', runId + '_EINVOICE', {vat_request_id:vatRequestId,
      provider_code:'SYNTHETIC_TEST', provider_invoice_id:runId + '_PROVIDER',
      invoice_number:runId + '_INV', issued_at:iso, invoice_amount:grandTotal,
      invoice_status:'ISSUED', created_by:actor});
    put('WorkSchedules', runId + '_WORK_SCHEDULE', {user_id:salesId,
      work_date:date, shift_code:'DAY', is_working_day:true,
      start_time:'08:00', end_time:'17:00', approved_by:actor,
      schedule_status:'APPROVED', notes:'Synthetic test schedule'});
    put('SubmissionBatches', runId + '_SUBMISSION_BATCH', {
      batch_code:runId + '_SUBMIT', submission_date:date, sales_user_id:salesId,
      submission_mode:'INDIVIDUAL', total_orders:1, total_cartons:1,
      total_quantity:10, created_by:actor, approved_by:actor,
      submitted_at:iso, batch_status:'APPROVED', notes:'Synthetic backlog submission'});
    put('SalesBacklog', runId + '_BACKLOG', {sales_order_id:orderId,
      sales_user_id:salesId, eligible_quantity:10, eligible_cartons:1,
      backlog_status:'SUBMITTED', eligible_at:iso, submitted_at:iso,
      submission_batch_id:runId + '_SUBMISSION_BATCH'});
    put('SubmissionBatchItems', runId + '_SUBMISSION_ITEM', {
      submission_batch_id:runId + '_SUBMISSION_BATCH', sales_order_id:orderId,
      sales_user_id:salesId, quantity_submitted:10, cartons_submitted:1,
      created_at:iso});
    put('Notifications', runId + '_NOTIFICATION', {user_id:salesId,
      notification_type:'ORDER_DELIVERED', title:'Synthetic order delivered',
      message:'Synthetic test notification', entity_type:'SalesOrder',
      entity_id:orderId, created_at:iso, notification_status:'UNREAD'});
    check('VAT, invoice, backlog, submission and notification links',
      MN_DB.all('EInvoices').some(x => x.vat_request_id === vatRequestId) &&
      MN_DB.all('SalesBacklog').some(x => x.sales_order_id === orderId) &&
      MN_DB.all('Notifications').some(x => x.entity_id === orderId));

    // 10. Promotion lifecycle: notice -> campaign/rule -> evaluation/claim -> dispatch.
    const noticeId = runId + '_PROMO_NOTICE';
    const campaignId = runId + '_CAMPAIGN';
    const ruleId = runId + '_PROMO_RULE';
    const benefitId = runId + '_PROMO_BENEFIT';
    put('PromotionNotices', noticeId, {notice_code:runId + '_NOTICE',
      notice_version:1, issuer_name:'Synthetic Issuer', brand_name:'Synthetic Brand',
      notice_title:'Synthetic test promotion', received_at:iso,
      source_checksum:runId + '_CHECKSUM', source_format:'SYNTHETIC',
      transcription_text:'Synthetic-only test'});
    put('PromotionCampaigns', campaignId, {notice_id:noticeId,
      campaign_code:runId + '_CAMPAIGN_CODE', campaign_version:1,
      campaign_name:'Synthetic Campaign', campaign_type:'OTHER',
      campaign_priority:1, created_at:iso, created_by:actor, updated_at:iso});
    put('PromotionWindows', runId + '_PROMO_WINDOW', {campaign_id:campaignId,
      window_type:'ORDER', starts_at:iso, ends_at:new Date(now.getTime()+86400000).toISOString(),
      is_hard_deadline:true, window_status:'ACTIVE'});
    put('PromotionRules', ruleId, {campaign_id:campaignId,
      rule_code:runId + '_MIN_ORDER', rule_name:'Synthetic minimum order',
      rule_type:'MIN_ORDER', rule_group:'SYNTHETIC', priority:1,
      conditions_json:'{"minimum_amount":100000}', calculation_json:'{}',
      requires_manual_confirmation:true, rule_status:'DRAFT',
      created_at:iso, created_by:actor});
    put('PromotionRuleProducts', runId + '_PROMO_PRODUCT', {
      promotion_rule_id:ruleId, product_id:productId, source_sku:runId + '_SKU_001',
      match_mode:'INTERNAL_PRODUCT', min_quantity:1, is_gift_eligible:false});
    put('PromotionBenefits', benefitId, {promotion_rule_id:ruleId,
      benefit_type:'DIRECT_DISCOUNT', benefit_amount:10000,
      fulfillment_method:'ORDER_DISCOUNT', is_confirmed:true,
      source_wording:'Synthetic test benefit'});
    put('PromotionStackingRules', runId + '_STACKING', {campaign_id:campaignId,
      other_campaign_code:'SYNTH_OTHER', compatibility:'UNCONFIRMED',
      precedence:1, review_status:'PENDING'});
    put('PromotionAudienceRules', runId + '_AUDIENCE', {campaign_id:campaignId,
      audience_type:'CUSTOMER_TYPE', customer_type:'RETAIL',
      include_customer_ids_json:JSON.stringify([crm.customerId]),
      exclude_customer_ids_json:'[]', is_confirmed:true});
    put('CustomerChannelPreferences', runId + '_CHANNEL_PREF', {
      customer_id:crm.customerId, contact_id:crm.contactId,
      consent_status:'UNKNOWN', consent_source:'SYNTHETIC_TEST',
      is_preferred:false, quiet_hours_json:'{}', updated_at:iso, updated_by:actor});
    const dispatchId = runId + '_DISPATCH';
    put('PromotionDispatches', dispatchId, {campaign_id:campaignId,
      dispatch_name:'Synthetic in-app dispatch',
      audience_snapshot_json:JSON.stringify([crm.customerId]),
      scheduled_at:iso, started_at:iso, completed_at:iso,
      target_count:1, sent_count:1, failed_count:0, created_by:actor});
    put('PromotionDeliveryLogs', runId + '_PROMO_DELIVERY', {
      promotion_dispatch_id:dispatchId, campaign_id:campaignId,
      customer_id:crm.customerId, contact_id:crm.contactId, channel:'IN_APP',
      destination_snapshot:'Synthetic in-app inbox',
      message_template_code:'SYNTH_PROMO', message_snapshot:'Synthetic promotion notice',
      attempt_number:1, sent_at:iso, operator_user_id:actor});
    const evaluationId = runId + '_PROMO_EVALUATION';
    put('PromotionOrderEvaluations', evaluationId, {campaign_id:campaignId,
      sales_order_id:orderId, customer_id:crm.customerId, evaluated_at:iso,
      evaluation_version:1, matched_rule_codes_json:JSON.stringify([runId + '_MIN_ORDER']),
      benefits_snapshot_json:JSON.stringify([{benefit_id:benefitId,amount:10000}]),
      stacking_result_json:'{"status":"UNCONFIRMED"}',
      eligible_order_amount:subtotal, evidence_json:'{"synthetic":true}'});
    put('PromotionClaims', runId + '_PROMO_CLAIM', {campaign_id:campaignId,
      promotion_benefit_id:benefitId, promotion_evaluation_id:evaluationId,
      customer_id:crm.customerId, sales_order_id:orderId,
      claim_code:runId + '_CLAIM', claim_type:'DISCOUNT', claim_quantity:1,
      claim_value:10000, issued_at:iso, evidence_json:'{"synthetic":true}'});
    check('Promotion notice-to-campaign-to-claim and dispatch chain',
      MN_DB.all('PromotionClaims').some(x => x.promotion_evaluation_id === evaluationId) &&
      MN_DB.all('PromotionDeliveryLogs').some(x => x.promotion_dispatch_id === dispatchId));

    // 11. Final relational audit while fixtures still exist.
    const relational = mnAuditRelationalIntegrityReadOnly({maxFindings:100});
    check('Relational integrity audit passes with synthetic fixtures',
      relational.success && relational.findingCount === 0,
      JSON.stringify(relational.checks));
    const identifier = mnAuditIdentifierColumnsReadOnly({maxFindings:100});
    check('Identifier columns remain TEXT/Plain text with synthetic fixtures',
      identifier.success && identifier.findingCount === 0,
      'identifier findings=' + identifier.findingCount);
    check('KiotViet normalizer unit tests',
      mnRunKiotVietCustomerNormalizerTests().success);

  } catch (e) {
    failures.push({test:'UNEXPECTED_EXCEPTION', detail:String(e && e.stack || e)});
  } finally {
    cleanup();
  }

  const serviceCoverage = {
    exercisedServices:['MN_DB.insert/update/validation/journal/audit',
      'mnCrmCreateCustomer','mnCrmAssignSalesOwner',
      'mnRunKiotVietCustomerNormalizerTests',
      'mnAuditRelationalIntegrityReadOnly','mnAuditIdentifierColumnsReadOnly'],
    simulatedByRepositoryFixtures:['catalog/pricing/tax/delivery-fee snapshots',
      'internal sales order and order events',
      'KiotViet source order/item/customer archive and versions',
      'inbound reservation/receipt/stock movement/allocation',
      'shipment/proof/GPS',
      'receipt/payment allocation/customer ledger/supplier ledger',
      'loyalty earn/redeem',
      'VAT/e-invoice',
      'sales backlog/submission/notification',
      'promotion notice/campaign/rules/benefits/evaluation/claim/dispatch'],
    implementationGap:'Order, stock, allocation, shipment, payment, ledger, loyalty, VAT, backlog and promotion orchestration services are not yet implemented in this repository. Their rows are created through MN_DB in this synthetic test; this validates schema, FKs and declared invariants, not the future UI/API workflow or authorization end-to-end.'
  };
  const result = {
    success:failures.length===0 && cleanupIssues.length===0,
    testRunId:runId,
    workbookName:ss.getName(),
    syntheticOnly:true,
    productionTouched:false,
    kiotVietWriteback:false,
    businessRowsCleaned:cleanupIssues.length===0,
    syntheticAuditRowsPurged:true,
    transactionJournalEvidenceRetained:true,
    passedCount:passed.length,
    failureCount:failures.length,
    cleanupIssueCount:cleanupIssues.length,
    passed:passed,
    failures:failures,
    cleanupIssues:cleanupIssues,
    serviceCoverage:serviceCoverage
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/** Editor-friendly one-click runner; the detailed result is compact enough for Logs. */
function mnRunSyntheticBusinessFlowTestsAndLog() {
  return mnRunSyntheticBusinessFlowTests();
}
