/**
 * Resumable synthetic business-flow test. Each stage is a separate GAS execution.
 * Only TEST_MN_PPTANSAIGON_DB_ workbooks are accepted. No KV writeback or external messages.
 * TransactionJournal is intentionally retained; synthetic business rows and AuditLogs are cleaned.
 */
function mnSyntheticStageTables_() { return ["Customers","CustomerContacts","CustomerAddresses","SalesAssignments","Users","Roles","Permissions","UserRoles","RolePermissions","Categories","Units","Products","PriceLists","PriceListItems","TaxRules","DeliveryFeeRules","KVImportBatches","KVSourceFiles","KVSourceOrders","KVSourceOrderVersions","KVSourceItems","KVSourceCustomers","KVSourceCustomerVersions","SalesOrders","SalesOrderItems","SalesOrderEvents","Warehouses","InboundReservations","StockReceipts","StockReceiptItems","StockMovements","Allocations","AllocationEvents","StockReservations","Vehicles","Shipments","ShipmentItems","Files","DeliveryProofs","DriverLocationLogs","Receipts","ReceiptAllocations","PaymentEvents","CustomerLedger","SupplierLedger","LoyaltyPrograms","PointTransactions","RewardCatalog","RewardRedemptions","VATRequests","EInvoices","WorkSchedules","SubmissionBatches","SalesBacklog","SubmissionBatchItems","Notifications","PromotionNotices","PromotionCampaigns","PromotionWindows","PromotionRules","PromotionRuleProducts","PromotionBenefits","PromotionStackingRules","PromotionAudienceRules","CustomerChannelPreferences","PromotionDispatches","PromotionDeliveryLogs","PromotionOrderEvaluations","PromotionClaims"]; }


/** Roll back only the failed synthetic stage; preserve earlier completed stages. */
function mnSyntheticRollbackActiveStage_(state, props) {
  const journal=state.activeStageJournal;
  if(!journal || !journal.stage) return {success:false,reason:'Không có stage journal; từ chối rollback mù.'};
  const ss=mnDb_(), failures=[], entityIds={};
  // Remove rows created by this stage, in reverse insertion order.
  (journal.created||[]).slice().reverse().forEach(item=>{
    entityIds[String(item.id)]=true;
    try {
      const def=MN_SCHEMA.table(item.table), sh=ss.getSheetByName(item.table);
      if(!sh || sh.getLastRow()<2) return;
      const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
      const ix=headers.indexOf(def.pk);
      if(ix<0) throw new Error('Missing PK '+item.table+'.'+def.pk);
      for(let r=sh.getLastRow();r>=2;r--) if(String(sh.getRange(r,ix+1).getDisplayValue())===String(item.id)) {
        sh.deleteRow(r); entityIds[String(item.id)]=true; break;
      }
    } catch(e) { failures.push({table:item.table,id:item.id,error:String(e&&e.message||e)}); }
  });
  // Restore pre-stage snapshots for rows updated by this stage.
  Object.keys(journal.updated||{}).reverse().forEach(key=>{
    const item=journal.updated[key];
    try {
      const def=MN_SCHEMA.table(item.table), old=item.row||{}, id=old[def.pk];
      if(id===undefined || id===null) throw new Error('Snapshot thiếu PK');
      entityIds[String(id)]=true;
      const sh=ss.getSheetByName(item.table);
      if(!sh || sh.getLastRow()<2) throw new Error('Không tìm thấy bảng hoặc dữ liệu để khôi phục');
      const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
      const pkIndex=headers.indexOf(def.pk);
      if(pkIndex<0) throw new Error('Thiếu PK '+item.table+'.'+def.pk);
      let rowNumber=0;
      for(let r=sh.getLastRow();r>=2;r--) {
        if(String(sh.getRange(r,pkIndex+1).getDisplayValue())===String(id)) { rowNumber=r; break; }
      }
      if(!rowNumber) throw new Error('Không tìm thấy bản ghi cần khôi phục: '+id);
      const current=sh.getRange(rowNumber,1,1,headers.length).getValues()[0];
      const restored=current.slice();
      headers.forEach((name,i)=>{
        if(Object.prototype.hasOwnProperty.call(old,name)) restored[i]=old[name];
      });
      // Restore the raw pre-stage row directly. MN_DB.update is intentionally avoided:
      // its FK/audit validation can reject a valid snapshot when rollback actor is absent.
      sh.getRange(rowNumber,1,1,headers.length).setValues([restored]);
      entityIds[String(id)]=true;
    } catch(e) { failures.push({table:item.table,id:key,error:String(e&&e.message||e)}); }
  });
  // Remove audit rows tied to entities created/changed by the failed stage; keep TransactionJournal.
  try {
    const sh=ss.getSheetByName('AuditLogs');
    if(sh && sh.getLastRow()>1) {
      const values=sh.getDataRange().getDisplayValues(), headers=values[0];
      const ix=headers.indexOf('entity_id');
      if(ix>=0) for(let r=values.length-1;r>=1;r--) if(entityIds[String(values[r][ix])]) sh.deleteRow(r+1);
    }
  } catch(e) { failures.push({table:'AuditLogs',error:String(e&&e.message||e)}); }
  SpreadsheetApp.flush();
  const result={success:failures.length===0,stage:journal.stage,createdCount:(journal.created||[]).length,
    restoredCount:Object.keys(journal.updated||{}).length,failures:failures,earlierStagesPreserved:true,
    transactionJournalEvidenceRetained:true};
  if(result.success) {
    state.activeStageJournal=null;
    state.rollbackFailed=false; state.rollbackFailures=[];
    state.completedStages=(state.completedStages||[]).filter(x=>x!==journal.stage);
    state.failures=[]; state.lastStageRollbackAt=new Date().toISOString();
    props.setProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1',JSON.stringify(state));
  } else {
    state.rollbackFailed=true; state.rollbackFailures=failures;
    props.setProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1',JSON.stringify(state));
  }
  return result;
}

function mnRunSyntheticBusinessFlowStage(stageName, cleanupRunId) {
  const orderedStages = ['FOUNDATION','OPERATIONS','FINANCE','AUDIT_RELATIONAL','AUDIT_IDENTIFIERS'];
  const allowed = orderedStages.concat(['CLEANUP']);
  const stage = String(stageName || '').toUpperCase();
  mnAssert_(allowed.indexOf(stage) >= 0, 'Stage không hợp lệ. Chọn: ' + allowed.join(', '));
  mnRegisterAllSchemas();
  const ss = mnDb_();
  mnAssert_(ss.getName().indexOf('TEST_MN_PPTANSAIGON_DB_') === 0,
    'TỪ CHỐI: chỉ được chạy trên workbook TEST_MN_PPTANSAIGON_DB_.');
  const props = PropertiesService.getScriptProperties();
  let state = {};
  const raw = props.getProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');
  if (raw) { try { state = JSON.parse(raw) || {}; } catch (e) { throw new Error('State kiểm thử hỏng; không tự ghi đè.'); } }
  const order = orderedStages;
  const stageIndex = order.indexOf(stage);
  if (stage === 'CLEANUP' && !state.runId && cleanupRunId) {
    mnAssert_(/^SYNTH_MN_[A-Za-z0-9_]+$/.test(String(cleanupRunId)),
      'Mã phiên cleanup không hợp lệ; chỉ chấp nhận tiền tố SYNTH_MN_.');
    state = {runId:String(cleanupRunId), workbookName:ss.getName(),
      completedStages:[], passed:[], failures:[], auditResults:{}};
  } else if (stage === 'FOUNDATION') {
    if (state.runId) throw new Error('Đã có phiên ' + state.runId + '. Hãy CLEANUP trước khi tạo phiên mới.');
    const now = new Date();
    state = {
      runId:'SYNTH_MN_' + Utilities.formatDate(now, MN.DEFAULT_TIMEZONE, 'yyyyMMdd_HHmmss') +
        '_' + mnId_().replace(/[^A-Za-z0-9]/g, '').slice(0,8).toUpperCase(),
      iso:now.toISOString(),
      date:Utilities.formatDate(now, MN.DEFAULT_TIMEZONE, 'yyyy-MM-dd'),
      workbookName:ss.getName(), completedStages:[], passed:[], failures:[],
      auditResults:{}, startedAt:now.toISOString()
    };
  } else {
    mnAssert_(!!state.runId, 'Chưa có phiên kiểm thử. Hãy chạy FOUNDATION trước hoặc truyền runId cho CLEANUP.');
    if (cleanupRunId && String(cleanupRunId) !== String(state.runId))
      throw new Error('runId cleanup không khớp phiên đang lưu; từ chối xóa nhầm dữ liệu.');
    if (stage !== 'CLEANUP') {
      const expected = order.slice(0, stageIndex);
      expected.forEach(x => mnAssert_(state.completedStages.indexOf(x) >= 0,
        'Chưa hoàn thành chặng ' + x + '. Phải chạy tuần tự.'));
    }
    mnAssert_(state.workbookName === ss.getName(), 'Phiên kiểm thử thuộc workbook khác.');
  }
  if(stage==='CLEANUP' && !cleanupRunId && (state.rollbackFailed || state.activeStageJournal))
    throw new Error('Không thể CLEANUP mặc định khi stage trước chưa rollback sạch. Hãy khôi phục stage hoặc dùng mnSyntheticCleanupRun(runId) nếu chủ động hủy toàn bộ phiên.');
  if (stage === 'CLEANUP') state.failures = [];
  const runId=state.runId, iso=state.iso, date=state.date, actor=runId+'_ADMIN';
  const now = new Date(iso || new Date().toISOString());
  const salesId=runId+'_SALES', driverId=runId+'_DRIVER', warehouseId=runId+'_WAREHOUSE_USER';
  const crmCustomer=MN_DB.all('Customers').find(x => String(x.customer_code) === runId+'_CUS_MAIN');
  const crm = crmCustomer ? {
    customerId:crmCustomer.customer_id,
    addressId:crmCustomer.default_address_id,
    contactId:(MN_DB.all('CustomerContacts').find(x => String(x.customer_id)===String(crmCustomer.customer_id) && x.is_primary===true) ||
      MN_DB.all('CustomerContacts').find(x => String(x.customer_id)===String(crmCustomer.customer_id)) || {}).contact_id
  } : null;
  const productId=runId+'_PRODUCT', unitId=runId+'_UNIT', categoryId=runId+'_CATEGORY';
  const priceListId=runId+'_PRICE_LIST', orderId=runId+'_ORDER', orderItemId=runId+'_ORDER_ITEM';
  const kvOrderId=runId+'_KV_ORDER', kvItemId=runId+'_KV_ITEM';
  const subtotal=1000000, taxAmount=100000, deliveryFee=20000, grandTotal=subtotal+taxAmount+deliveryFee;
  const warehouse=runId+'_WAREHOUSE', stockReceipt=runId+'_STOCK_RECEIPT';
  const stockReceiptItem=runId+'_STOCK_RECEIPT_ITEM', inboundReservation=runId+'_INBOUND_RESERVATION';
  const allocationId=runId+'_ALLOCATION', shipmentId=runId+'_SHIPMENT', shipmentItemId=runId+'_SHIPMENT_ITEM';
  const passed=state.passed, failures=state.failures;
  function save(){ props.setProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1', JSON.stringify(state)); }
  if(state.rollbackFailed && stage!=='CLEANUP')
    throw new Error('Rollback chặng trước chưa hoàn tất; không được chạy tiếp. Hãy kiểm tra state và xử lý cleanup.');
  if(stage!=='CLEANUP' && state.activeStageJournal)
    throw new Error('Phát hiện stage journal dở dang của '+state.activeStageJournal.stage+'. Hãy chạy mnSyntheticRollbackInterruptedStage() trước khi chạy lại.');
  if(stage!=='CLEANUP') { state.activeStageJournal={stage:stage,created:[],updated:{}}; save(); }
  function put(table,id,fields,writeActor) {
    const def=MN_SCHEMA.table(table), row=Object.assign({},fields||{});
    row[def.pk]=id;
    const effectiveActor=arguments.length>=4?writeActor:actor;
    const schemaNames=def.columns.map(col=>col.name);
    if(schemaNames.indexOf('created_at')>=0 && !row.created_at) row.created_at=iso;
    if(schemaNames.indexOf('updated_at')>=0 && !row.updated_at) row.updated_at=iso;
    if(schemaNames.indexOf('created_by')>=0 && effectiveActor && !row.created_by) row.created_by=effectiveActor;
    if(schemaNames.indexOf('updated_by')>=0 && effectiveActor && !row.updated_by) row.updated_by=effectiveActor;
    // Fixture preflight: required columns and enum domains are checked against the live schema.
    def.columns.forEach(col => {
      let value=row[col.name];
      let empty=value===undefined || value===null || value==='';
      if(empty && col.default!==undefined) { row[col.name]=col.default; value=col.default; empty=false; }
      if(col.required) mnAssert_(!empty,'FIXTURE_PREFLIGHT '+table+'.'+col.name+' is required');
      if(empty) return;
      const numeric=typeof value==='number' && Number.isFinite(value);
      if(['ID','TEXT','URL'].includes(col.type)) mnAssert_(typeof value==='string','FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be text');
      if(['INT','MONEY'].includes(col.type)) mnAssert_(numeric && Number.isInteger(value),'FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be integer');
      if(col.type==='DECIMAL') mnAssert_(numeric,'FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be numeric');
      if(col.type==='BOOL') mnAssert_(typeof value==='boolean','FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be boolean');
      if(col.type==='DATE') mnAssert_(typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value),'FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be YYYY-MM-DD');
      if(col.type==='TS') mnAssert_((value instanceof Date && !isNaN(value.getTime())) || (typeof value==='string' && !isNaN(Date.parse(value))),'FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be timestamp');
      if(col.type==='JSON') { mnAssert_(typeof value==='string','FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be JSON text'); try { JSON.parse(value); } catch(e) { throw new Error('FIXTURE_PREFLIGHT '+table+'.'+col.name+' invalid JSON'); } }
      if(Array.isArray(col.enum)) mnAssert_(col.enum.indexOf(value)>=0,'FIXTURE_PREFLIGHT '+table+'.'+col.name+' invalid enum: '+value);
    });
    const existing=MN_DB.byId(table,id);
    mnAssert_(!existing,'FIXTURE_ID_COLLISION '+table+'.'+def.pk+'='+id+' already exists; refusing to journal/delete a pre-existing row.');
    const journal=state.activeStageJournal;
    if(journal) { journal.created.push({table:table,id:id}); save(); }
    const result=MN_DB.insert(table,row,effectiveActor);
    return result.data;
  }
  function updateTracked(table,id,patch,writeActor,reason) {
    const journal=state.activeStageJournal;
    if(journal) {
      const key=table+'::'+String(id);
      if(!journal.updated[key]) {
        const before=MN_DB.byId(table,id);
        if(before) { journal.updated[key]={table:table,row:before}; save(); }
      }
    }
    return MN_DB.update(table,id,patch,writeActor,reason);
  }
  function check(name,condition,detail) {
    if(condition) passed.push(name); else failures.push({test:name,detail:detail||'Assertion failed'});
  }
  function expectReject(name,fn,expectedText) {
    try { fn(); failures.push({test:name,detail:'Expected rejection but operation succeeded.'}); }
    catch(e) { const msg=String(e&&e.message||e);
      if(!expectedText || msg.indexOf(expectedText)>=0) passed.push(name);
      else failures.push({test:name,detail:'Rejected for unexpected reason: '+msg}); }
  }
  // Persist the run ID before the first fixture write so a hard timeout is recoverable.
  if (stage === 'FOUNDATION') save();
  try {
    if(stage==='FOUNDATION') {
      {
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
    // Record CRM side effects even if the service throws halfway through its multi-row write.
    // The service creates parent first, then children; rollback reverses this journal to delete children first.
    const crmTrackedTables=['Customers','CustomerContacts','CustomerAddresses','SalesAssignments'];
    const crmBefore={};
    crmTrackedTables.forEach(t=>{const d=MN_SCHEMA.table(t);crmBefore[t]={};MN_DB.all(t).forEach(x=>{crmBefore[t][String(x[d.pk])]=true;});});
    let crm;
    try {
      crm = mnCrmCreateCustomer({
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
    } finally {
      crmTrackedTables.forEach(t=>{const d=MN_SCHEMA.table(t);MN_DB.all(t).forEach(x=>{const id=String(x[d.pk]);if(!crmBefore[t][id] && state.activeStageJournal && !state.activeStageJournal.created.some(y=>y.table===t&&String(y.id)===id)){state.activeStageJournal.created.push({table:t,id:id});}});});
      save();
    }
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


      }
    } else if(stage==='OPERATIONS') {
      mnAssert_(!!crm && !!crm.addressId, 'Thiếu CRM foundation; không chạy OPERATIONS.');
      {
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
    updateTracked('KVSourceOrders', kvOrderId, {current_version_id:kvVersionId}, actor,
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
    updateTracked('KVSourceCustomers', kvCustomerId, {current_version_id:kvCustomerVersionId},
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
    const otherAddressId = runId + '_ADDR_OTHER';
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
    updateTracked('InboundReservations', inboundReservation, {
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


      }
    } else if(stage==='FINANCE') {
      mnAssert_(!!crm && !!MN_DB.byId('SalesOrders',orderId) && !!MN_DB.byId('ShipmentItems',shipmentItemId),
        'Thiếu dữ liệu OPERATIONS; không chạy FINANCE.');
      {
    // 8. Successful delivery, payment allocation, independent ledgers and loyalty.
    updateTracked('ShipmentItems', shipmentItemId, {quantity_delivered:10,
      delivery_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    updateTracked('SalesOrderItems', orderItemId, {quantity_delivered:10,
      line_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    updateTracked('Allocations', allocationId, {quantity_fulfilled:10,
      allocation_status:'FULFILLED'}, warehouseId, 'Synthetic fulfillment');
    updateTracked('StockReservations', runId + '_STOCK_RESERVATION', {
      quantity_fulfilled:10, reservation_status:'FULFILLED'
    }, warehouseId, 'Synthetic fulfillment');
    updateTracked('SalesOrders', orderId, {fulfillment_status:'FULFILLED',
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
    updateTracked('SalesOrders', orderId, {paid_amount_cache:grandTotal,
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
      program_issuer:'NPP_INTERNAL', currency_basis:'VND', base_amount_per_point:100000,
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
      notice_title:'Synthetic test promotion', received_at:iso, review_status:'RECEIVED',
      source_checksum:runId + '_CHECKSUM', source_format:'SYNTHETIC',
      transcription_text:'Synthetic-only test'});
    put('PromotionCampaigns', campaignId, {notice_id:noticeId,
      campaign_code:runId + '_CAMPAIGN_CODE', campaign_version:1,
      campaign_name:'Synthetic Campaign', campaign_type:'OTHER', stacking_mode:'UNCONFIRMED',
      campaign_priority:1, campaign_status:'DRAFT', source_rule_completeness:'PARTIAL',
      created_at:iso, created_by:actor, updated_at:iso});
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
      customer_id:crm.customerId, contact_id:crm.contactId, channel:'IN_APP',
      consent_status:'UNKNOWN', consent_source:'SYNTHETIC_TEST',
      is_preferred:false, quiet_hours_json:'{}', updated_at:iso, updated_by:actor});
    const dispatchId = runId + '_DISPATCH';
    put('PromotionDispatches', dispatchId, {campaign_id:campaignId,
      dispatch_name:'Synthetic in-app dispatch', channel:'IN_APP',
      audience_snapshot_json:JSON.stringify([crm.customerId]),
      scheduled_at:iso, started_at:iso, completed_at:iso,
      dispatch_status:'COMPLETED', target_count:1, sent_count:1, failed_count:0, created_by:actor});
    put('PromotionDeliveryLogs', runId + '_PROMO_DELIVERY', {
      promotion_dispatch_id:dispatchId, campaign_id:campaignId,
      customer_id:crm.customerId, contact_id:crm.contactId, channel:'IN_APP',
      destination_snapshot:'Synthetic in-app inbox',
      message_template_code:'SYNTH_PROMO', message_snapshot:'Synthetic promotion notice',
      delivery_status:'SENT', attempt_number:1, sent_at:iso, operator_user_id:actor});
    const evaluationId = runId + '_PROMO_EVALUATION';
    put('PromotionOrderEvaluations', evaluationId, {campaign_id:campaignId,
      sales_order_id:orderId, customer_id:crm.customerId, evaluated_at:iso,
      evaluation_version:1, eligibility_status:'ELIGIBLE',
      matched_rule_codes_json:JSON.stringify([runId + '_MIN_ORDER']),
      benefits_snapshot_json:JSON.stringify([{benefit_id:benefitId,amount:10000}]),
      stacking_result_json:'{"status":"UNCONFIRMED"}',
      eligible_order_amount:subtotal, evidence_json:'{"synthetic":true}'});
    put('PromotionClaims', runId + '_PROMO_CLAIM', {campaign_id:campaignId,
      promotion_benefit_id:benefitId, promotion_evaluation_id:evaluationId,
      customer_id:crm.customerId, sales_order_id:orderId,
      claim_code:runId + '_CLAIM', claim_type:'DISCOUNT', claim_quantity:1,
      claim_value:10000, claim_status:'APPROVED', issued_at:iso, evidence_json:'{"synthetic":true}'});
    check('Promotion notice-to-campaign-to-claim and dispatch chain',
      MN_DB.all('PromotionClaims').some(x => x.promotion_evaluation_id === evaluationId) &&
      MN_DB.all('PromotionDeliveryLogs').some(x => x.promotion_dispatch_id === dispatchId));


      }
    } else if(stage==='AUDIT_RELATIONAL') {
      const r=mnAuditRelationalIntegrityReadOnly({maxFindings:100});
      state.auditResults.relational={success:r.success,readOnly:r.readOnly,findingCount:r.findingCount,
        checks:r.checks,findingsTruncated:r.findingsTruncated};
      check('Relational integrity audit',r.success && r.findingCount===0,JSON.stringify(r.checks));
    } else if(stage==='AUDIT_IDENTIFIERS') {
      const r=mnAuditIdentifierColumnsReadOnly({maxFindings:100});
      state.auditResults.identifiers={success:r.success,readOnly:r.readOnly,findingCount:r.findingCount,
        schemaTypeIssueCount:r.schemaTypeIssueCount,nonTextValueCount:r.nonTextValueCount,
        formatIssueCount:r.formatIssueCount,findingsTruncated:r.findingsTruncated};
      check('Identifier columns audit',r.success && r.findingCount===0,'findingCount='+r.findingCount);
      const n=mnRunKiotVietCustomerNormalizerTests();
      state.auditResults.kiotVietNormalizer={success:n.success,passedCount:n.passedCount,
        failureCount:n.failureCount,failures:(n.failures||[]).slice(0,10)};
      check('KiotViet customer normalizer unit tests',n.success);
    } else if(stage==='CLEANUP') {
      const auditSheet=ss.getSheetByName('AuditLogs');
      if(auditSheet && auditSheet.getLastRow()>1) {
        const auditData=auditSheet.getDataRange().getDisplayValues();
        for(let r=auditData.length-1;r>=1;r--)
          if(auditData[r].some(v=>String(v).indexOf(runId)>=0)) auditSheet.deleteRow(r+1);
      }
      const mainCustomers=MN_DB.all('Customers').filter(x=>String(x.customer_code||'').indexOf(runId)===0);
      const customerIds=mainCustomers.map(x=>String(x.customer_id));
      const related = {
        Customers:mainCustomers.map(x=>String(x.customer_id)),
        CustomerContacts:MN_DB.all('CustomerContacts').filter(x=>customerIds.indexOf(String(x.customer_id))>=0).map(x=>String(x.contact_id)),
        CustomerAddresses:MN_DB.all('CustomerAddresses').filter(x=>customerIds.indexOf(String(x.customer_id))>=0).map(x=>String(x.address_id)),
        SalesAssignments:MN_DB.all('SalesAssignments').filter(x=>customerIds.indexOf(String(x.customer_id))>=0).map(x=>String(x.assignment_id))
      };
      mnSyntheticStageTables_().forEach(table=>{
        try {
          const d=MN_SCHEMA.table(table), sh=ss.getSheetByName(table);
          if(!sh || sh.getLastRow()<2) return;
          const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0], pk=headers.indexOf(d.pk);
          if(pk<0) throw new Error('Missing PK '+d.pk);
          const extras=related[table]||[];
          for(let r=sh.getLastRow();r>=2;r--) {
            const v=String(sh.getRange(r,pk+1).getDisplayValue());
            if(v.indexOf(runId)===0 || extras.indexOf(v)>=0) sh.deleteRow(r);
          }
        } catch(e) { failures.push({test:'CLEANUP_'+table,detail:String(e&&e.message||e)}); }
      });
      SpreadsheetApp.flush();
      const result={success:failures.length===0,runId:runId,workbookName:ss.getName(),
        passedCount:passed.length,failureCount:failures.length,passed:passed,failures:failures,
        auditResults:state.auditResults,productionTouched:false,kiotVietWriteback:false,
        transactionJournalEvidenceRetained:true};
      if (failures.length===0) props.deleteProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');
      else { state.cleanupFailedAt=new Date().toISOString(); state.cleanupFailures=failures.slice(); save(); }
      Logger.log(JSON.stringify(result,null,2));
      return result;
    }
    state.stageResults = state.stageResults || {};
    state.stageResults[stage] = {
      success: failures.length === 0,
      passedCount: passed.length,
      failureCount: failures.length,
      completedAt: new Date().toISOString()
    };
    if (failures.length === 0) {
      state.activeStageJournal=null;
      if(state.completedStages.indexOf(stage)<0) state.completedStages.push(stage);
    } else {
      // A failed stage must never unlock the next stage.
      state.completedStages = state.completedStages.filter(x => order.indexOf(x) < stageIndex);
    }
    state.lastStage=stage; state.lastStageAt=new Date().toISOString();
    save();
    if (failures.length > 0) {
      const stageFailures=failures.slice();
      props.setProperty('MN_SYNTHETIC_LAST_FAILURE_V1',JSON.stringify({runId:runId,stage:stage,failedAt:new Date().toISOString(),failures:stageFailures}));
      state.failures=[]; save();
      const rollback=mnSyntheticRollbackActiveStage_(state,props);
      const failedOut={success:false,stage:stage,runId:runId,
        completedStages:(state.completedStages||[]).slice(),passedCount:passed.length,failureCount:stageFailures.length,
        passed:passed.slice(-10),failures:stageFailures.slice(-10),
        stageRollback:rollback,productionTouched:false,kiotVietWriteback:false};
      Logger.log(JSON.stringify(failedOut,null,2));
      return failedOut;
    }
    const out={success:true,stage:stage,runId:runId,
      completedStages:state.completedStages,passedCount:passed.length,failureCount:0,
      passed:passed.slice(-10),failures:[],
      nextStage:order[order.indexOf(stage)+1]||'CLEANUP',
      productionTouched:false,kiotVietWriteback:false};
    Logger.log(JSON.stringify(out,null,2));
    return out;
  } catch(e) {
    failures.push({test:'STAGE_'+stage+'_EXCEPTION',detail:String(e&&e.stack||e)});
    state.lastFailedStage=stage; state.lastError=String(e&&e.stack||e);
    const stageFailures=failures.slice();
    props.setProperty('MN_SYNTHETIC_LAST_FAILURE_V1',JSON.stringify({runId:runId,stage:stage,failedAt:new Date().toISOString(),failures:stageFailures}));
    save();
    let rollback=null;
    if(stage!=='CLEANUP') {
      state.failures=[]; save();
      rollback=mnSyntheticRollbackActiveStage_(state,props);
    }
    const out={success:false,stage:stage,runId:runId,completedStages:(state.completedStages||[]).slice(),
      failureCount:stageFailures.length,failures:stageFailures.slice(-5),
      autoRollback:rollback,
      recovery:rollback && rollback.success ? 'Chặng lỗi đã tự thu hồi; các chặng trước được giữ nguyên. Sau khi sửa mã, chạy lại đúng chặng '+stage+'.' : 'Thu hồi chặng chưa hoàn tất; không chạy tiếp, cần xử lý rollbackFailures.'};
    Logger.log(JSON.stringify(out,null,2));
    return out;
  }
}

function mnSyntheticFoundation(){return mnRunSyntheticBusinessFlowStage('FOUNDATION');}
function mnSyntheticOperations(){return mnRunSyntheticBusinessFlowStage('OPERATIONS');}
function mnSyntheticFinance(){return mnRunSyntheticBusinessFlowStage('FINANCE');}
function mnSyntheticAuditRelational(){return mnRunSyntheticBusinessFlowStage('AUDIT_RELATIONAL');}
function mnSyntheticAuditIdentifiers(){return mnRunSyntheticBusinessFlowStage('AUDIT_IDENTIFIERS');}
function mnSyntheticCleanup(){return mnRunSyntheticBusinessFlowStage('CLEANUP');}

/** Cleanup a known orphaned synthetic run after a hard timeout. */
function mnSyntheticCleanupRun(runId) {
  return mnRunSyntheticBusinessFlowStage('CLEANUP', runId);
}

/** Recover a stage interrupted by a hard Apps Script timeout, then rerun that same stage. */
function mnSyntheticRollbackInterruptedStage() {
  const props=PropertiesService.getScriptProperties();
  const raw=props.getProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');
  if(!raw) return {success:false,reason:'Không có phiên kiểm thử đang lưu.'};
  const state=JSON.parse(raw);
  if(!state.activeStageJournal) return {success:false,reason:'Không có stage journal dở dang.'};
  return mnSyntheticRollbackActiveStage_(state,props);
}


/**
 * Remove all synthetic fixtures from the isolated TEST workbook, then start a fresh
 * FOUNDATION stage. Deletes rows by primary-key prefix and recursively follows declared
 * foreign keys so CRM-generated child rows are also removed. TransactionJournal is retained.
 */
function mnSyntheticResetAndStart() {
  mnRegisterAllSchemas();
  const ss = mnDb_();
  mnAssert_(ss.getName().indexOf('TEST_MN_PPTANSAIGON_DB_') === 0,
    'TỪ CHỐI: reset chỉ được chạy trên workbook TEST_MN_PPTANSAIGON_DB_.');

  const prefix = 'SYNTH_MN_';
  const names = MN_SCHEMA.names();
  const snapshots = {};
  const doomed = {};
  const doomedRefs = {};
  let scannedRows = 0;

  // Read each business table once; do not use MN_DB.all() repeatedly.
  names.forEach(table => {
    const def = MN_SCHEMA.table(table);
    const sh = ss.getSheetByName(table);
    if (!sh || sh.getLastRow() < 2) {
      snapshots[table] = {sheet:sh, def:def, rows:[]};
      doomed[table] = {};
      doomedRefs[table] = {};
      return;
    }
    const values = sh.getDataRange().getValues();
    const headers = values[0].map(v => String(v));
    const index = {};
    headers.forEach((h,i) => { index[h] = i; });
    mnAssert_(index[def.pk] !== undefined, 'Thiếu cột PK khi reset: ' + table + '.' + def.pk);
    const rows = [];
    for (let r=1; r<values.length; r++) {
      const obj = {};
      headers.forEach((h,i) => { obj[h] = values[r][i]; });
      rows.push({sheetRow:r+1, values:values[r], obj:obj});
    }
    scannedRows += rows.length;
    snapshots[table] = {sheet:sh, def:def, rows:rows, index:index};
    doomed[table] = {};
    doomedRefs[table] = {};
    rows.forEach(rec => {
      const pk = String(rec.obj[def.pk] == null ? '' : rec.obj[def.pk]);
      if (pk.indexOf(prefix) === 0) doomed[table][pk] = true;
    });
  });

  // Propagate the delete set through every declared FK until no dependent rows remain.
  let changed = true;
  while (changed) {
    changed = false;
    names.forEach(table => {
      const snap = snapshots[table];
      const fks = snap.def.foreignKeys || [];
      fks.forEach(fk => {
        const parentRows = snapshots[fk.table];
        if (!parentRows) return;
        const parentDef = parentRows.def;
        const parentIndex = parentRows.index || {};
        const parentHasRef = parentIndex[fk.ref] !== undefined ||
          (parentRows.rows.length > 0 && Object.prototype.hasOwnProperty.call(parentRows.rows[0].obj, fk.ref));
        if (!parentHasRef || !fk.column) return;
        const refSet = doomedRefs[fk.table];
        parentRows.rows.forEach(parent => {
          const parentPk = String(parent.obj[parentDef.pk] == null ? '' : parent.obj[parentDef.pk]);
          if (doomed[fk.table][parentPk]) {
            const refValue = String(parent.obj[fk.ref] == null ? '' : parent.obj[fk.ref]);
            if (refValue) refSet[refValue] = true;
          }
        });
        const childIndex = (snap.index || {})[fk.column];
        const childHasColumn = childIndex !== undefined ||
          (snap.rows.length > 0 && Object.prototype.hasOwnProperty.call(snap.rows[0].obj, fk.column));
        if (!childHasColumn) return;
        snap.rows.forEach(child => {
          const childPk = String(child.obj[snap.def.pk] == null ? '' : child.obj[snap.def.pk]);
          const fkValue = String(child.obj[fk.column] == null ? '' : child.obj[fk.column]);
          if (!doomed[table][childPk] && fkValue && refSet[fkValue]) {
            doomed[table][childPk] = true;
            changed = true;
          }
        });
      });
    });
  }

  function deleteRowGroups(sheet, rowNumbers) {
    if (!sheet || !rowNumbers.length) return 0;
    rowNumbers.sort((a,b) => b-a);
    let deleted = 0, end = rowNumbers[0], count = 1;
    for (let i=1; i<rowNumbers.length; i++) {
      if (rowNumbers[i] === end-1) { end = rowNumbers[i]; count++; }
      else {
        sheet.deleteRows(end, count); deleted += count;
        end = rowNumbers[i]; count = 1;
      }
    }
    sheet.deleteRows(end, count); deleted += count;
    return deleted;
  }

  const deletedByTable = {};
  let deletedBusinessRows = 0;
  names.forEach(table => {
    const snap = snapshots[table];
    const pk = snap.def.pk;
    const rowsToDelete = snap.rows.filter(rec =>
      !!doomed[table][String(rec.obj[pk] == null ? '' : rec.obj[pk])]
    ).map(rec => rec.sheetRow);
    if (rowsToDelete.length) {
      const n = deleteRowGroups(snap.sheet, rowsToDelete);
      deletedByTable[table] = n;
      deletedBusinessRows += n;
    }
  });

  // Remove synthetic audit entries, but intentionally retain TransactionJournal evidence.
  let deletedAuditRows = 0;
  const audit = ss.getSheetByName('AuditLogs');
  if (audit && audit.getLastRow() > 1) {
    const data = audit.getDataRange().getDisplayValues();
    const rows = [];
    for (let r=1; r<data.length; r++) {
      if (data[r].some(v => String(v).indexOf(prefix) >= 0)) rows.push(r+1);
    }
    deletedAuditRows = deleteRowGroups(audit, rows);
  }

  SpreadsheetApp.flush();
  PropertiesService.getScriptProperties().deleteProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');

  const reset = {
    success:true, workbookName:ss.getName(), prefix:prefix,
    scannedTables:names.length, scannedRows:scannedRows,
    deletedBusinessRows:deletedBusinessRows, deletedAuditRows:deletedAuditRows,
    deletedByTable:deletedByTable, transactionJournalRetained:true
  };
  Logger.log('SYNTHETIC_RESET ' + JSON.stringify(reset));

  // Begin a new session only after the old synthetic rows have been removed.
  const foundation = mnSyntheticFoundation();
  const result = {success:!!foundation.success, reset:reset, foundation:foundation};
  Logger.log('SYNTHETIC_RESET_AND_START ' + JSON.stringify(result));
  return result;
}


/** Print rollback result explicitly in the Apps Script execution log. */
function mnSyntheticRollbackInterruptedStageAndLog() {
  const result=mnSyntheticRollbackInterruptedStage();
  Logger.log('SYNTHETIC_INTERRUPTED_STAGE_ROLLBACK '+JSON.stringify(result));
  return result;
}

/** Read-only status of the currently persisted synthetic test session. */
function mnSyntheticGetStageRecoveryStatus() {
  const raw=PropertiesService.getScriptProperties().getProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');
  if(!raw) return {success:false,reason:'Không có phiên kiểm thử đang lưu.'};
  const state=JSON.parse(raw);
  const journal=state.activeStageJournal||null;
  return {success:true,runId:state.runId||null,completedStages:state.completedStages||[],
    activeStage:journal?journal.stage:null,rollbackFailed:!!state.rollbackFailed,
    rollbackFailures:state.rollbackFailures||[],pendingCreatedCount:journal?(journal.created||[]).length:0,
    pendingUpdatedCount:journal?Object.keys(journal.updated||{}).length:0,
    workbookName:state.workbookName||null};
}

function mnSyntheticGetStageRecoveryStatusAndLog() {
  const result=mnSyntheticGetStageRecoveryStatus();
  Logger.log('SYNTHETIC_STAGE_RECOVERY_STATUS '+JSON.stringify(result));
  return result;
}
