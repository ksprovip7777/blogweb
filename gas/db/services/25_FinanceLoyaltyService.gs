/**
 * MN_PPTANSAIGON – Customer finance, receipts, VAT requests and loyalty.
 * CustomerLedger is only for final customers; SupplierLedger remains separate.
 * Balance convention: DEBIT increases receivable (positive balance_effect);
 * CREDIT reduces receivable (negative balance_effect).
 * KiotViet kv_pay_points are source payment metadata, never loyalty points.
 */

function mnFinanceRequire_(principal, permission) {
  mnAuthzRequirePermission_(principal,permission);
  return principal;
}

function mnFinanceMoney_(value,label,allowZero) {
  const n=Number(value);
  mnAssert_(Number.isSafeInteger(n) && n>=(allowZero?0:1),
    label+' phải là số nguyên VND hợp lệ.');
  return n;
}

function mnFinanceCustomerBalance_(customerId) {
  return MN_DB.all('CustomerLedger').filter(row=>String(row.customer_id)===String(customerId))
    .reduce((sum,row)=>sum+Number(row.balance_effect||0),0);
}

function mnFinancePostOrderDebitUnlocked_(orderId,actorId) {
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng để ghi nhận công nợ.');
  const entryId='ORDER:'+String(orderId)+':DEBIT';
  const existing=MN_DB.byId('CustomerLedger',entryId);
  if(existing) {
    mnAssert_(String(existing.customer_id)===String(order.customer_id) &&
      Number(existing.amount)===Number(order.grand_total) &&
      Number(existing.balance_effect)===Number(order.grand_total),
      'Bút toán công nợ đơn hàng đã tồn tại nhưng không khớp.');
    return {success:true,existing:true,entryId};
  }
  return MN_DB.insertUnlocked_('CustomerLedger',{
    customer_ledger_id:entryId,customer_id:order.customer_id,
    sales_order_id:orderId,receipt_id:'',entry_type:'DEBIT',
    amount:Number(order.grand_total),balance_effect:Number(order.grand_total),
    entry_at:mnNow_(),reference_type:'SALES_ORDER',
    reference_id:String(orderId),description:'Ghi nhận phải thu đơn '+order.order_code,
    created_by:actorId||''
  },actorId||null);
}

function mnFinancePostOrderDebit_(orderId,actorId) {
  return MN_DB.withLock(()=>mnFinancePostOrderDebitUnlocked_(orderId,actorId));
}

/** Create a receipt in PENDING state; it does not reduce receivables until allocated. */
function mnFinanceCreateReceipt_(input,principal) {
  mnFinanceRequire_(principal,'RECEIPT.CREATE');
  input=input||{};
  const customerId=mnCatalogText_(input.customer_id,'khách hàng');
  if(!mnAuthzHasRole_(principal,'ADMIN')&&!mnAuthzHasRole_(principal,'ACCOUNTANT'))
    mnAuthzRequireCustomerScope_(principal,customerId);
  const customer=MN_DB.byId('Customers',customerId);
  mnAssert_(customer&&String(customer.status)==='ACTIVE','Khách hàng không hoạt động.');
  const amount=mnFinanceMoney_(input.amount,'Số tiền thu',false);
  const method=mnCatalogText_(input.payment_method,'phương thức thanh toán').toUpperCase();
  const allowed=['CASH','BANK_TRANSFER','CARD','E_WALLET','OTHER'];
  mnAssert_(allowed.includes(method),'Phương thức thanh toán không hợp lệ.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const receiptId='RCT-'+mnOrderHash_({key:key,customer_id:customerId}).slice(0,28).toUpperCase();
  const existing=MN_DB.byId('Receipts',receiptId);
  if(existing) {
    mnAssert_(String(existing.customer_id)===customerId&&Number(existing.amount)===amount&&
      String(existing.payment_method)===method,
      'Idempotency key phiếu thu đã được dùng cho yêu cầu khác.');
    return {success:true,recovered:true,receiptId,receiptCode:existing.receipt_code,status:existing.receipt_status};
  }
  const code='PT-'+receiptId.slice(-12);
  return MN_DB.insert('Receipts',{
    receipt_id:receiptId,receipt_code:code,customer_id:customerId,
    received_by:principal.userId,received_at:mnNow_(),payment_method:method,
    amount:amount,transaction_reference:String(input.transaction_reference||''),
    receipt_status:'PENDING',notes:String(input.notes||'')
  },principal.userId);
}

/** Confirm money received; idempotent event. Allocation is a separate explicit action. */
function mnFinanceConfirmReceipt_(receiptId,reason,principal) {
  mnFinanceRequire_(principal,'RECEIPT.CONFIRM');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được xác nhận phiếu thu.');
  return MN_DB.withLock(()=>{
    const receipt=MN_DB.byId('Receipts',receiptId);
    mnAssert_(receipt,'Không tìm thấy phiếu thu.');
    if(receipt.receipt_status==='CONFIRMED') {
      const confirmedEventId=String(receiptId)+':CONFIRMED';
      if(!MN_DB.byId('PaymentEvents',confirmedEventId)) MN_DB.insertUnlocked_('PaymentEvents',{
        payment_event_id:confirmedEventId,receipt_id:receiptId,event_type:'CONFIRMED',
        amount_change:Number(receipt.amount),old_value_json:JSON.stringify({receipt_status:'PENDING'}),
        new_value_json:JSON.stringify({receipt_status:'CONFIRMED'}),
        event_at:mnNow_(),event_by:principal.userId,reason:String(reason||'Recovery confirmation event')
      },principal.userId);
      return {success:true,recovered:true,receiptId,status:'CONFIRMED'};
    }
    mnAssert_(receipt.receipt_status==='PENDING','Phiếu thu không ở trạng thái PENDING.');
    MN_DB.updateUnlocked_('Receipts',receiptId,{receipt_status:'CONFIRMED'},principal.userId,
      String(reason||'Confirm receipt'));
    const eventId=String(receiptId)+':CONFIRMED';
    if(!MN_DB.byId('PaymentEvents',eventId)) MN_DB.insertUnlocked_('PaymentEvents',{
      payment_event_id:eventId,receipt_id:receiptId,event_type:'CONFIRMED',
      amount_change:Number(receipt.amount),old_value_json:JSON.stringify({receipt_status:'PENDING'}),
      new_value_json:JSON.stringify({receipt_status:'CONFIRMED'}),
      event_at:mnNow_(),event_by:principal.userId,reason:String(reason||'')
    },principal.userId);
    return {success:true,receiptId,status:'CONFIRMED'};
  });
}

/**
 * Allocate confirmed receipt funds to a same-customer confirmed order.
 * Stable allocation ID provides retry safety. An allocation never exceeds
 * receipt remainder or the order's outstanding receivable.
 */
function mnFinanceAllocateReceipt_(input,principal) {
  mnFinanceRequire_(principal,'PAYMENT.ALLOCATE');
  input=input||{};
  const receiptId=mnCatalogText_(input.receipt_id,'phiếu thu');
  const orderId=mnCatalogText_(input.sales_order_id,'đơn hàng');
  const amount=mnFinanceMoney_(input.allocated_amount,'Số tiền phân bổ',false);
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const allocationId='RCA-'+mnOrderHash_({receipt_id:receiptId,order_id:orderId,key:key}).slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const receipt=MN_DB.byId('Receipts',receiptId);
    const order=MN_DB.byId('SalesOrders',orderId);
    mnAssert_(receipt&&order,'Không tìm thấy phiếu thu hoặc đơn hàng.');
    if(!mnAuthzHasRole_(principal,'ADMIN')&&!mnAuthzHasRole_(principal,'ACCOUNTANT')) {
      mnAuthzRequireCustomerScope_(principal,receipt.customer_id);
      mnAuthzRequireOrderScope_(principal,orderId);
    }
    mnAssert_(String(receipt.customer_id)===String(order.customer_id),
      'Phiếu thu và đơn hàng phải thuộc cùng khách hàng.');
    mnAssert_(receipt.receipt_status==='CONFIRMED','Chỉ phân bổ phiếu thu đã xác nhận.');
    mnAssert_(['CONFIRMED','WAITING_INBOUND','ALLOCATED','PARTIALLY_ALLOCATED','IN_TRANSIT','PARTIALLY_DELIVERED','DELIVERY_EXCEPTION','DELIVERED'].includes(String(order.fulfillment_status)),
      'Chỉ phân bổ tiền vào đơn đã xác nhận và chưa bị hủy.');
    const existing=MN_DB.byId('ReceiptAllocations',allocationId);
    if(existing) {
      mnAssert_(Number(existing.allocated_amount)===amount&&String(existing.receipt_id)===receiptId&&
        String(existing.sales_order_id)===orderId,'Allocation ID đã tồn tại nhưng không khớp.');
    }
    const receiptAllocated=MN_DB.all('ReceiptAllocations').filter(row=>
      String(row.receipt_id)===receiptId&&String(row.status)!=='REVERSED'
    ).reduce((sum,row)=>sum+Number(row.allocated_amount||0),0);
    const orderAllocated=MN_DB.all('ReceiptAllocations').filter(row=>
      String(row.sales_order_id)===orderId&&String(row.status)!=='REVERSED'
    ).reduce((sum,row)=>sum+Number(row.allocated_amount||0),0);
    mnAssert_(receiptAllocated+(existing?0:amount)<=Number(receipt.amount),
      'Số phân bổ vượt số tiền còn lại của phiếu thu.');
    mnAssert_(orderAllocated+(existing?0:amount)<=Number(order.grand_total),
      'Số phân bổ vượt tổng giá trị đơn hàng.');
    if(!existing) MN_DB.insertUnlocked_('ReceiptAllocations',{
      receipt_allocation_id:allocationId,receipt_id:receiptId,
      sales_order_id:orderId,allocated_amount:amount,
      allocated_at:mnNow_(),allocated_by:principal.userId,status:'ACTIVE'
    },principal.userId);
    const ledgerId='RECEIPT:'+allocationId+':CREDIT';
    if(!MN_DB.byId('CustomerLedger',ledgerId)) MN_DB.insertUnlocked_('CustomerLedger',{
      customer_ledger_id:ledgerId,customer_id:order.customer_id,
      sales_order_id:orderId,receipt_id:receiptId,entry_type:'CREDIT',
      amount:amount,balance_effect:-amount,entry_at:mnNow_(),
      reference_type:'RECEIPT_ALLOCATION',reference_id:allocationId,
      description:'Phân bổ phiếu thu '+receipt.receipt_code,created_by:principal.userId
    },principal.userId);
    const paid=orderAllocated+(existing?0:amount);
    MN_DB.updateUnlocked_('SalesOrders',orderId,{
      paid_amount_cache:paid,
      payment_status:paid>=Number(order.grand_total)?'PAID':(paid>0?'PARTIAL':'UNPAID')
    },principal.userId,'Allocate receipt '+receipt.receipt_code);
    if(typeof mnDebtHandoverSyncOrderUnlocked_==='function') {
      mnDebtHandoverSyncOrderUnlocked_(orderId,principal.userId,'Đồng bộ từ phân bổ phiếu thu '+receipt.receipt_code,receiptId);
    }
    return {success:true,recovered:!!existing,allocationId,amount,paidAmount:paid,
      paymentStatus:paid>=Number(order.grand_total)?'PAID':'PARTIAL',
      customerReceivableBalance:mnFinanceCustomerBalance_(order.customer_id)};
  });
}

/**
 * Reverse one receipt allocation without deleting the receipt or original
 * ledger credit. The reversal restores the unallocated receipt balance.
 */
function mnFinanceReverseReceiptAllocation_(allocationId,reason,principal) {
  mnFinanceRequire_(principal,'PAYMENT.REVERSE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được đảo phân bổ thanh toán.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do đảo phân bổ.');
  return MN_DB.withLock(()=>{
    const allocation=MN_DB.byId('ReceiptAllocations',allocationId);
    mnAssert_(allocation,'Không tìm thấy phân bổ phiếu thu.');
    const receipt=MN_DB.byId('Receipts',allocation.receipt_id);
    const order=MN_DB.byId('SalesOrders',allocation.sales_order_id);
    mnAssert_(receipt&&order,'Phiếu thu hoặc đơn hàng liên quan không tồn tại.');
    mnAssert_(String(receipt.customer_id)===String(order.customer_id),
      'Phiếu thu và đơn hàng không cùng khách hàng.');
    const amount=Number(allocation.allocated_amount);
    const wasReversed=String(allocation.status)==='REVERSED';
    const ledgerId='RECEIPT:'+String(allocationId)+':REVERSAL';
    const eventId=String(allocationId)+':REVERSED';
    if(!wasReversed) {
      MN_DB.updateUnlocked_('ReceiptAllocations',allocationId,{status:'REVERSED'},
        principal.userId,String(reason).trim());
    }
    if(!MN_DB.byId('CustomerLedger',ledgerId)) MN_DB.insertUnlocked_('CustomerLedger',{
      customer_ledger_id:ledgerId,customer_id:order.customer_id,
      sales_order_id:order.sales_order_id,receipt_id:receipt.receipt_id,
      entry_type:'REVERSAL',amount:amount,balance_effect:amount,
      entry_at:mnNow_(),reference_type:'RECEIPT_ALLOCATION_REVERSAL',
      reference_id:String(allocationId),description:'Đảo phân bổ phiếu thu '+receipt.receipt_code,
      created_by:principal.userId
    },principal.userId);
    if(!MN_DB.byId('PaymentEvents',eventId)) MN_DB.insertUnlocked_('PaymentEvents',{
      payment_event_id:eventId,receipt_id:receipt.receipt_id,event_type:'REVERSED',
      amount_change:-amount,
      old_value_json:JSON.stringify({allocation_status:'ACTIVE'}),
      new_value_json:JSON.stringify({allocation_status:'REVERSED',allocation_id:allocationId}),
      event_at:mnNow_(),event_by:principal.userId,reason:String(reason).trim()
    },principal.userId);
    const paid=MN_DB.all('ReceiptAllocations').filter(row=>
      String(row.sales_order_id)===String(order.sales_order_id)&&String(row.status)==='ACTIVE'
    ).reduce((sum,row)=>sum+Number(row.allocated_amount||0),0);
    MN_DB.updateUnlocked_('SalesOrders',order.sales_order_id,{
      paid_amount_cache:paid,
      payment_status:paid>=Number(order.grand_total)?'PAID':(paid>0?'PARTIAL':'UNPAID')
    },principal.userId,'Refresh paid amount after allocation reversal');
    if(typeof mnDebtHandoverSyncOrderUnlocked_==='function') {
      mnDebtHandoverSyncOrderUnlocked_(order.sales_order_id,principal.userId,'Đồng bộ sau đảo phân bổ phiếu thu '+receipt.receipt_code,null);
    }
    return {success:true,recovered:wasReversed,
      allocationId,amount,paidAmount:paid,
      paymentStatus:paid>=Number(order.grand_total)?'PAID':(paid>0?'PARTIAL':'UNPAID')};
  });
}

/** Reverse the single order-debit entry after all other order financial events are neutralized. */
function mnFinanceReverseOrderDebitUnlocked_(orderId,actorId,reason) {
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng để đảo công nợ.');
  const entries=MN_DB.all('CustomerLedger').filter(row=>String(row.sales_order_id)===String(orderId));
  const debits=entries.filter(row=>row.entry_type==='DEBIT'&&
    row.reference_type==='SALES_ORDER'&&String(row.reference_id)===String(orderId));
  if(!debits.length) {
    mnAssert_(!entries.length,'Đơn có bút toán công nợ nhưng thiếu bút toán phải thu gốc.');
    return {success:true,unchanged:true,orderId};
  }
  mnAssert_(debits.length===1&&Number(debits[0].balance_effect)>0,
    'Bút toán phải thu đơn hàng không duy nhất hoặc không hợp lệ.');
  const debit=debits[0];
  const invalidEntries=entries.filter(row=>{
    if(row.entry_type==='DEBIT') return !(row.reference_type==='SALES_ORDER'&&String(row.reference_id)===String(orderId));
    if(row.entry_type==='CREDIT') return row.reference_type!=='RECEIPT_ALLOCATION';
    if(row.entry_type==='REVERSAL') return !['RECEIPT_ALLOCATION_REVERSAL','ORDER_CANCEL'].includes(String(row.reference_type));
    return true;
  });
  mnAssert_(!invalidEntries.length,'Đơn có bút toán công nợ ngoài luồng hủy chuẩn; cần kế toán đối soát thủ công.');
  const reversalId='ORDER:'+String(orderId)+':REVERSAL';
  const existing=MN_DB.byId('CustomerLedger',reversalId);
  if(existing) {
    mnAssert_(Number(existing.amount)===Number(debit.amount)&&
      Number(existing.balance_effect)===-Number(debit.balance_effect),
      'Bút toán đảo công nợ đã tồn tại nhưng không khớp.');
    return {success:true,recovered:true,orderId,reversalId};
  }
  const netBefore=entries.reduce((sum,row)=>sum+Number(row.balance_effect||0),0);
  mnAssert_(netBefore===Number(debit.balance_effect),
    'Công nợ đơn hàng chưa được trung hòa; cần đảo các khoản thu/điều chỉnh trước khi hủy.');
  return MN_DB.insertUnlocked_('CustomerLedger',{
    customer_ledger_id:reversalId,customer_id:order.customer_id,
    sales_order_id:orderId,receipt_id:'',entry_type:'REVERSAL',
    amount:Number(debit.amount),balance_effect:-Number(debit.balance_effect),
    entry_at:mnNow_(),reference_type:'ORDER_CANCEL',reference_id:String(orderId),
    description:'Đảo phải thu do hủy đơn '+order.order_code+': '+String(reason||''),
    created_by:actorId||''
  },actorId||null);
}

function mnFinanceReverseOrderDebit_(orderId,actorId,reason) {
  return MN_DB.withLock(()=>mnFinanceReverseOrderDebitUnlocked_(orderId,actorId,reason));
}

/** SupplierLedger is NPP ↔ upstream company only; never mix with CustomerLedger. */
function mnFinancePostSupplierLedgerEntry_(input,principal) {
  mnFinanceRequire_(principal,'SUPPLIER_LEDGER.POST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được ghi sổ công nợ công ty.');
  input=input||{};
  const counterparty=mnCatalogText_(input.counterparty_code,'mã đối tác');
  const type=String(input.entry_type||'').toUpperCase();
  mnAssert_(['DEBIT','CREDIT','ADJUSTMENT'].includes(type),'Loại bút toán công nợ công ty không hợp lệ.');
  const amount=mnFinanceMoney_(input.amount,'Số tiền bút toán',false);
  const reason=mnCatalogText_(input.reason,'lý do bút toán');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key không hợp lệ.');
  let effect=type==='DEBIT'?amount:-amount;
  if(type==='ADJUSTMENT'){
    effect=Number(input.balance_effect);
    mnAssert_(Number.isSafeInteger(effect)&&effect!==0&&Math.abs(effect)===amount,
      'Điều chỉnh phải có balance_effect khác 0 và trị tuyệt đối bằng amount.');
  }
  const kvOrderId=String(input.kv_order_id||'');
  if(kvOrderId){
    const kvOrder=MN_DB.byId('KVSourceOrders',kvOrderId);
    mnAssert_(kvOrder&&kvOrder.source_scope_code==='MN_PPTANSAIGON',
      'Chỉ tham chiếu đơn nguồn thuộc MN_PPTANSAIGON.');
  }
  const id='SUP-'+mnOrderHash_({key:key}).slice(0,28).toUpperCase();
  const existing=MN_DB.byId('SupplierLedger',id);
  if(existing){
    mnAssert_(String(existing.counterparty_code)===counterparty&&
      String(existing.entry_type)===type&&Number(existing.amount)===amount&&
      Number(existing.balance_effect)===effect&&String(existing.kv_order_id||'')===kvOrderId,
      'Idempotency key sổ công ty đã được dùng cho nội dung khác.');
    return {success:true,recovered:true,supplierLedgerId:id};
  }
  return MN_DB.insert('SupplierLedger',{
    supplier_ledger_id:id,counterparty_code:counterparty,kv_order_id:kvOrderId,
    entry_type:type,amount:amount,balance_effect:effect,entry_at:mnNow_(),
    reference_code:String(input.reference_code||key),
    description:reason,created_by:principal.userId
  },principal.userId);
}

function mnFinanceReverseSupplierLedgerEntry_(entryId,reason,principal) {
  mnFinanceRequire_(principal,'SUPPLIER_LEDGER.POST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được đảo công nợ công ty.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do đảo bút toán.');
  const original=MN_DB.byId('SupplierLedger',entryId);
  mnAssert_(original,'Không tìm thấy bút toán công nợ công ty.');
  mnAssert_(String(original.entry_type)!=='REVERSAL','Không đảo một bút toán đảo; cần điều chỉnh mới nếu có sai lệch.');
  const reversalId='SUP-REV-'+mnOrderHash_(entryId).slice(0,24).toUpperCase();
  const existing=MN_DB.byId('SupplierLedger',reversalId);
  if(existing){
    mnAssert_(Number(existing.balance_effect)===-Number(original.balance_effect),
      'Bút toán đảo đã tồn tại nhưng không khớp.');
    return {success:true,recovered:true,reversalId};
  }
  return MN_DB.insert('SupplierLedger',{
    supplier_ledger_id:reversalId,counterparty_code:original.counterparty_code,
    kv_order_id:original.kv_order_id||'',entry_type:'REVERSAL',
    amount:Number(original.amount),balance_effect:-Number(original.balance_effect),
    entry_at:mnNow_(),reference_code:'REV:'+String(entryId),
    description:'Đảo bút toán '+entryId+': '+String(reason).trim(),
    created_by:principal.userId
  },principal.userId);
}

function mnFinanceGetSupplierLedger_(counterpartyCode,principal) {
  mnFinanceRequire_(principal,'SUPPLIER_LEDGER.READ');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được xem sổ công nợ công ty.');
  const code=mnCatalogText_(counterpartyCode,'mã đối tác');
  const entries=MN_DB.all('SupplierLedger').filter(row=>String(row.counterparty_code)===code)
    .sort((a,b)=>String(a.entry_at).localeCompare(String(b.entry_at)));
  return {success:true,counterpartyCode:code,entries,
    balance:entries.reduce((sum,row)=>sum+Number(row.balance_effect||0),0)};
}

function mnFinanceGetCustomerLedger_(customerId,principal) {
  mnFinanceRequire_(principal,'CUSTOMER_LEDGER.READ');
  if(!mnAuthzHasRole_(principal,'ADMIN')&&!mnAuthzHasRole_(principal,'ACCOUNTANT'))
    mnAuthzRequireCustomerScope_(principal,customerId);
  const rows=MN_DB.all('CustomerLedger').filter(row=>String(row.customer_id)===String(customerId))
    .sort((a,b)=>String(a.entry_at).localeCompare(String(b.entry_at)));
  return {success:true,customerId,entries:rows,balance:rows.reduce((sum,row)=>sum+Number(row.balance_effect||0),0)};
}

function mnFinanceCreateVatRequest_(input,principal) {
  mnFinanceRequire_(principal,'VAT_REQUEST.CREATE');
  input=input||{};
  const order=MN_DB.byId('SalesOrders',mnCatalogText_(input.sales_order_id,'đơn hàng'));
  mnAssert_(order,'Không tìm thấy đơn hàng.');
  mnAuthzRequireOrderScope_(principal,order.sales_order_id);
  if(principal.userType==='CUSTOMER')
    mnAssert_(String(order.customer_id)===String(principal.customerId),'Không có quyền yêu cầu hóa đơn cho đơn này.');
  const customer=MN_DB.byId('Customers',order.customer_id);
  const taxName=mnCatalogText_(input.tax_name,'tên đơn vị/cá nhân xuất hóa đơn');
  const taxCode=mnCatalogText_(input.tax_code,'mã số thuế');
  const taxAddress=mnCatalogText_(input.tax_address,'địa chỉ xuất hóa đơn');
  const taxEmail=mnCatalogText_(input.tax_email,'email nhận hóa đơn');
  mnAssert_(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(taxEmail),'Email nhận hóa đơn không hợp lệ.');
  const existing=MN_DB.all('VATRequests').find(row=>
    String(row.sales_order_id)===String(order.sales_order_id)&&
    !['REJECTED','CANCELLED'].includes(String(row.request_status))
  );
  if(existing) return {success:true,existing:true,vatRequestId:existing.vat_request_id,status:existing.request_status};
  const id=mnId_();
  return MN_DB.insert('VATRequests',{
    vat_request_id:id,request_code:'VAT-'+id.slice(0,12).toUpperCase(),
    sales_order_id:order.sales_order_id,customer_id:customer.customer_id,
    requested_by:principal.userId,requested_at:mnNow_(),
    tax_name:taxName,tax_code:taxCode,tax_address:taxAddress,tax_email:taxEmail,
    invoice_amount:Number(order.grand_total),request_status:'PENDING',
    reviewed_by:'',reviewed_at:'',rejection_reason:''
  },principal.userId);
}

function mnFinanceReviewVatRequest_(requestId,decision,note,principal) {
  mnFinanceRequire_(principal,'VAT_REQUEST.REVIEW');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được duyệt yêu cầu VAT.');
  decision=String(decision||'').toUpperCase();
  mnAssert_(['APPROVE','REJECT'].includes(decision),'Quyết định VAT không hợp lệ.');
  const request=MN_DB.byId('VATRequests',requestId);
  mnAssert_(request,'Không tìm thấy yêu cầu VAT.');
  mnAssert_(request.request_status==='PENDING','Yêu cầu VAT không còn ở trạng thái PENDING.');
  if(decision==='REJECT') mnAssert_(String(note||'').trim(),'Từ chối VAT phải ghi lý do.');
  return MN_DB.update('VATRequests',requestId,{
    request_status:decision==='APPROVE'?'APPROVED':'REJECTED',
    reviewed_by:principal.userId,reviewed_at:mnNow_(),
    rejection_reason:decision==='REJECT'?String(note).trim():''
  },principal.userId,String(note||'Review VAT request'));
}

/** Register invoice metadata only; actual e-invoice issuance requires a provider integration. */
function mnFinanceRecordEInvoice_(input,principal) {
  mnFinanceRequire_(principal,'EINVOICE.UPDATE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được cập nhật hóa đơn điện tử.');
  input=input||{};
  const request=MN_DB.byId('VATRequests',mnCatalogText_(input.vat_request_id,'yêu cầu VAT'));
  mnAssert_(request&&request.request_status==='APPROVED','Chỉ ghi nhận hóa đơn cho yêu cầu VAT đã duyệt.');
  const existing=MN_DB.all('EInvoices').find(row=>String(row.vat_request_id)===String(request.vat_request_id));
  const patch={
    provider_code:mnCatalogText_(input.provider_code,'nhà cung cấp hóa đơn'),
    provider_invoice_id:String(input.provider_invoice_id||''),
    invoice_number:String(input.invoice_number||''),
    invoice_series:String(input.invoice_series||''),
    issued_at:input.issued_at||'',
    invoice_amount:Number(request.invoice_amount),
    invoice_status:mnCatalogText_(input.invoice_status,'trạng thái hóa đơn').toUpperCase(),
    invoice_url:String(input.invoice_url||''),sent_to_email_at:input.sent_to_email_at||''
  };
  mnAssert_(['PENDING','ISSUED','CANCELLED','ERROR'].includes(patch.invoice_status),
    'Trạng thái hóa đơn điện tử không hợp lệ.');
  if(existing) return MN_DB.update('EInvoices',existing.e_invoice_id,patch,principal.userId,'Update e-invoice metadata');
  return MN_DB.insert('EInvoices',{
    e_invoice_id:mnId_(),vat_request_id:request.vat_request_id,
    created_by:principal.userId,...patch
  },principal.userId);
}

/** Loyalty points are independent of KiotViet's kv_pay_points source field. */
function mnFinanceGetLoyaltyBalance_(customerId,principal) {
  mnFinanceRequire_(principal,'LOYALTY.READ_OWN');
  mnAuthzRequireCustomerScope_(principal,customerId);
  const allTx=MN_DB.all('PointTransactions').filter(row=>String(row.customer_id)===String(customerId));
  const balance=allTx.reduce((sum,row)=>sum+Number(row.points_change||0),0);
  const transactions=allTx.slice().sort((a,b)=>Date.parse(b.transaction_at||0)-Date.parse(a.transaction_at||0))
    .slice(0,50).map(tx=>({
      transactionId:tx.point_transaction_id,transactionType:tx.transaction_type,
      pointsChange:Number(tx.points_change||0),pointsBefore:Number(tx.points_before||0),
      pointsAfter:Number(tx.points_after||0),salesOrderId:tx.sales_order_id||'',
      eligibleAmount:tx.eligible_amount===''||tx.eligible_amount==null?'':Number(tx.eligible_amount),
      referenceId:tx.reference_id||'',
      transactionAt:tx.transaction_at||'',reason:tx.reason||''
    }));
  const rewardById={};
  const now=Date.now();
  const rewards=[];
  MN_DB.all('RewardCatalog').forEach(r=>{
    rewardById[String(r.reward_id)]=r;
    if(String(r.status)==='ACTIVE' && mnCatalogEffective_(r.valid_from,r.valid_to,now)) {
      rewards.push({
        rewardId:r.reward_id,rewardCode:r.reward_code,rewardName:r.reward_name,
        rewardType:r.reward_type,pointsRequired:Number(r.points_required||0),
        rewardValue:Number(r.reward_value||0),
        stockQuantity:r.stock_quantity===''||r.stock_quantity==null?null:Number(r.stock_quantity),
        validFrom:r.valid_from||'',validTo:r.valid_to||''
      });
    }
  });
  const redemptions=MN_DB.all('RewardRedemptions').filter(rd=>String(rd.customer_id)===String(customerId))
    .sort((a,b)=>Date.parse(b.redeemed_at||0)-Date.parse(a.redeemed_at||0)).slice(0,30).map(rd=>{
      const rw=rewardById[String(rd.reward_id)]||{};
      return {
        redemptionId:rd.redemption_id,redemptionCode:rd.redemption_code,
        rewardId:rd.reward_id,rewardCode:rw.reward_code||'',rewardName:rw.reward_name||rd.reward_id,
        pointsUsed:Number(rd.points_used||0),rewardValue:Number(rd.reward_value||0),
        redeemedAt:rd.redeemed_at||'',status:rd.redemption_status,notes:rd.notes||''
      };
    });
  return {success:true,customerId,balance,transactions,redemptions,rewards};
}

function mnFinanceAdjustLoyalty_(input,principal) {
  mnFinanceRequire_(principal,'LOYALTY.ADJUST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được điều chỉnh điểm loyalty.');
  input=input||{};
  const customerId=mnCatalogText_(input.customer_id,'khách hàng');
  const customer=MN_DB.byId('Customers',customerId);
  mnAssert_(customer&&String(customer.status)==='ACTIVE','Khách hàng không hoạt động.');
  const change=Number(input.points_change);
  mnAssert_(Number.isSafeInteger(change)&&change!==0,'Điểm điều chỉnh phải là số nguyên khác 0.');
  const reason=mnCatalogText_(input.reason,'lý do điều chỉnh');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key không hợp lệ.');
  const id='PTS-'+mnOrderHash_({customer_id:customerId,key:key}).slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const existing=MN_DB.byId('PointTransactions',id);
    if(existing) {
      mnAssert_(Number(existing.points_change)===change,'Idempotency key điểm đã dùng cho yêu cầu khác.');
      return {success:true,recovered:true,transactionId:id,balance:existing.points_after};
    }
    const balance=mnFinanceGetLoyaltyBalance_(customerId,principal).balance;
    const after=balance+change;
    mnAssert_(after>=0,'Không thể điều chỉnh làm số dư điểm âm.');
    MN_DB.insertUnlocked_('PointTransactions',{
      point_transaction_id:id,customer_id:customerId,sales_order_id:'',
      transaction_type:'ADJUSTMENT',points_change:change,
      points_before:balance,points_after:after,eligible_amount:'',
      transaction_at:mnNow_(),reference_id:key,reason:reason
    },principal.userId);
    return {success:true,transactionId:id,balanceBefore:balance,balanceAfter:after};
  });
}

function mnFinanceRedeemReward_(input,principal) {
  mnFinanceRequire_(principal,'LOYALTY.REDEEM');
  input=input||{};
  const customerId=principal.userType==='CUSTOMER'
    ? String(principal.customerId) : mnCatalogText_(input.customer_id,'khách hàng');
  mnAuthzRequireCustomerScope_(principal,customerId);
  const reward=MN_DB.byId('RewardCatalog',mnCatalogText_(input.reward_id,'quà tặng'));
  mnAssert_(reward&&String(reward.status)==='ACTIVE','Quà tặng không hoạt động.');
  mnAssert_(mnCatalogEffective_(reward.valid_from,reward.valid_to,mnNow_()),'Quà tặng ngoài thời hạn đổi.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key không hợp lệ.');
  const id='RDM-'+mnOrderHash_({customer_id:customerId,reward_id:reward.reward_id,key:key}).slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const old=MN_DB.byId('RewardRedemptions',id);
    const pointId=id+':REDEEM';
    if(old) {
      const prior=MN_DB.byId('PointTransactions',pointId);
      if(!prior) {
        const recoverBalance=mnFinanceGetLoyaltyBalance_(customerId,principal).balance;
        mnAssert_(recoverBalance>=Number(old.points_used),'Không đủ điểm để hoàn tất đổi quà dở dang.');
        MN_DB.insertUnlocked_('PointTransactions',{
          point_transaction_id:pointId,customer_id:customerId,sales_order_id:'',
          transaction_type:'REDEEM',points_change:-Number(old.points_used),
          points_before:recoverBalance,points_after:recoverBalance-Number(old.points_used),
          eligible_amount:'',transaction_at:mnNow_(),reference_id:id,
          reason:'Khôi phục đổi quà '+reward.reward_code
        },principal.userId);
      }
      return {success:true,recovered:true,redemptionId:id,status:old.redemption_status,
        balance:mnFinanceGetLoyaltyBalance_(customerId,principal).balance};
    }
    const balance=mnFinanceGetLoyaltyBalance_(customerId,principal).balance;
    const points=Number(reward.points_required);
    mnAssert_(balance>=points,'Số dư điểm không đủ để đổi quà.');
    const stock=reward.stock_quantity===''||reward.stock_quantity==null?null:Number(reward.stock_quantity);
    mnAssert_(stock===null,
      'Quà có tồn hữu hạn cần quy trình giữ chỗ kho quà riêng; tạm thời chưa cho phép đổi tự động.');
    const after=balance-points;
    MN_DB.insertUnlocked_('RewardRedemptions',{
      redemption_id:id,redemption_code:'RDM-'+id.slice(-12),
      customer_id:customerId,reward_id:reward.reward_id,
      points_used:points,reward_value:Number(reward.reward_value),
      redeemed_at:mnNow_(),processed_by:principal.userId,
      redemption_status:'PENDING',notes:String(input.notes||'')
    },principal.userId);
    MN_DB.insertUnlocked_('PointTransactions',{
      point_transaction_id:pointId,customer_id:customerId,sales_order_id:'',
      transaction_type:'REDEEM',points_change:-points,
      points_before:balance,points_after:after,eligible_amount:'',
      transaction_at:mnNow_(),reference_id:id,reason:'Đổi quà '+reward.reward_code
    },principal.userId);
    return {success:true,redemptionId:id,pointsUsed:points,balanceAfter:after,status:'PENDING'};
  });
}

function mnFinanceGetStaffWorkspace_(principal) {
  mnFinanceRequire_(principal,'RECEIPT.READ');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được xem không gian tài chính.');
  const customersById={};
  MN_DB.all('Customers').forEach(c=>{customersById[String(c.customer_id)]=c;});
  const ordersById={};
  const openOrders=[];
  MN_DB.all('SalesOrders').forEach(o=>{
    ordersById[String(o.sales_order_id)]=o;
    if(!['DRAFT','CANCELLED'].includes(String(o.fulfillment_status)) && String(o.payment_status)!=='PAID') {
      const cust=customersById[String(o.customer_id)]||{};
      const grand=Number(o.grand_total||0),paid=Number(o.paid_amount_cache||0);
      openOrders.push({
        orderId:o.sales_order_id,orderCode:o.order_code,
        customerId:o.customer_id,customerName:cust.customer_name||'',
        grandTotal:grand,paidAmount:paid,
        remainingAmount:Math.max(0,grand-paid),
        paymentStatus:o.payment_status||'UNPAID',
        fulfillmentStatus:o.fulfillment_status||''
      });
    }
  });
  openOrders.sort((a,b)=>b.remainingAmount-a.remainingAmount||String(b.orderCode).localeCompare(String(a.orderCode)));

  const activeAllocByReceipt={};
  const allocRows=MN_DB.all('ReceiptAllocations').slice();
  allocRows.forEach(a=>{
    if(String(a.status)==='ACTIVE') {
      const rid=String(a.receipt_id);
      activeAllocByReceipt[rid]=(activeAllocByReceipt[rid]||0)+Number(a.allocated_amount||0);
    }
  });

  const usersById={};
  MN_DB.all('Users').forEach(u=>{usersById[String(u.user_id)]=u;});
  const receiptsRaw=MN_DB.all('Receipts').slice();
  const receiptsById={};
  receiptsRaw.forEach(r=>{receiptsById[String(r.receipt_id)]=r;});

  const receipts=receiptsRaw.sort((a,b)=>
    Date.parse(b.received_at||0)-Date.parse(a.received_at||0)
  ).slice(0,100).map(r=>{
    const cust=customersById[String(r.customer_id)]||{};
    const recBy=usersById[String(r.received_by)]||{};
    const amt=Number(r.amount||0),alloc=activeAllocByReceipt[String(r.receipt_id)]||0;
    return {
      receiptId:r.receipt_id,receiptCode:r.receipt_code,
      customerId:r.customer_id,customerName:cust.customer_name||'',
      customerCode:cust.customer_code||'',paymentMethod:r.payment_method,
      amount:amt,allocatedAmount:alloc,remainingAmount:Math.max(0,amt-alloc),
      receiptStatus:r.receipt_status,receivedAt:r.received_at||'',
      receivedByName:recBy.full_name||recBy.username||'',
      transactionReference:r.transaction_reference||'',notes:r.notes||'',
      createdAt:r.created_at||''
    };
  });

  const allocations=allocRows.sort((a,b)=>
    Date.parse(b.allocated_at||0)-Date.parse(a.allocated_at||0)
  ).slice(0,100).map(a=>{
    const r=receiptsById[String(a.receipt_id)]||{};
    const o=ordersById[String(a.sales_order_id)]||{};
    const cust=customersById[String(o.customer_id||r.customer_id)]||{};
    return {
      allocationId:a.receipt_allocation_id,receiptId:a.receipt_id,
      receiptCode:r.receipt_code||'',orderId:a.sales_order_id,
      orderCode:o.order_code||'',customerId:o.customer_id||r.customer_id||'',
      customerName:cust.customer_name||'',allocatedAmount:Number(a.allocated_amount||0),
      allocatedAt:a.allocated_at||'',status:a.status||'ACTIVE'
    };
  });

  const einvoiceByVatId={};
  MN_DB.all('EInvoices').forEach(ev=>{einvoiceByVatId[String(ev.vat_request_id)]=ev;});
  const vatRequests=MN_DB.all('VATRequests').slice().sort((a,b)=>
    Date.parse(b.requested_at||0)-Date.parse(a.requested_at||0)
  ).slice(0,100).map(v=>{
    const o=ordersById[String(v.sales_order_id)]||{};
    const cust=customersById[String(v.customer_id)]||{};
    const reqBy=usersById[String(v.requested_by)]||{};
    const revBy=usersById[String(v.reviewed_by)]||{};
    const ev=einvoiceByVatId[String(v.vat_request_id)]||null;
    return {
      vatRequestId:v.vat_request_id,requestCode:v.request_code,
      salesOrderId:v.sales_order_id,orderCode:o.order_code||'',
      customerId:v.customer_id,customerName:cust.customer_name||'',
      taxName:v.tax_name,taxCode:v.tax_code,taxAddress:v.tax_address,taxEmail:v.tax_email,
      invoiceAmount:Number(v.invoice_amount||0),requestStatus:v.request_status,
      requestedAt:v.requested_at||'',requestedByName:reqBy.full_name||reqBy.username||'',
      reviewedAt:v.reviewed_at||'',reviewedByName:revBy.full_name||revBy.username||'',
      rejectionReason:v.rejection_reason||'',
      eInvoice:ev?{
        eInvoiceId:ev.e_invoice_id,providerCode:ev.provider_code,
        providerInvoiceId:ev.provider_invoice_id||'',
        invoiceNumber:ev.invoice_number,invoiceSeries:ev.invoice_series,
        invoiceAmount:Number(ev.invoice_amount||0),
        invoiceStatus:ev.invoice_status,invoiceUrl:ev.invoice_url||'',
        issuedAt:ev.issued_at||'',sentToEmailAt:ev.sent_to_email_at||''
      }:null
    };
  });

  const supMap={};
  const supEntries=MN_DB.all('SupplierLedger').slice().sort((a,b)=>
    Date.parse(b.entry_at||0)-Date.parse(a.entry_at||0)
  );
  supEntries.forEach(s=>{
    const cp=String(s.counterparty_code||'');
    if(!supMap[cp]) supMap[cp]={counterpartyCode:cp,balance:0,entryCount:0};
    supMap[cp].balance+=Number(s.balance_effect||0);
    supMap[cp].entryCount+=1;
  });

  const rewards=MN_DB.all('RewardCatalog').map(r=>({
    rewardId:r.reward_id,rewardCode:r.reward_code,rewardName:r.reward_name,
    rewardType:r.reward_type||'',pointsRequired:Number(r.points_required||0),
    rewardValue:Number(r.reward_value||0),
    stockQuantity:r.stock_quantity===''||r.stock_quantity==null?'':Number(r.stock_quantity),
    validFrom:r.valid_from||'',validTo:r.valid_to||'',status:r.status
  }));
  const loyaltyPrograms=MN_DB.all('LoyaltyPrograms').map(lp=>({
    loyaltyProgramId:lp.loyalty_program_id,programCode:lp.program_code||'',
    programName:lp.program_name||'',programIssuer:lp.program_issuer||'',
    currencyBasis:lp.currency_basis||'VND',
    baseAmountPerPoint:lp.base_amount_per_point===''||lp.base_amount_per_point==null?'':Number(lp.base_amount_per_point),
    basePointsPerUnit:lp.base_points_per_unit===''||lp.base_points_per_unit==null?'':Number(lp.base_points_per_unit),
    qualifyingEvent:lp.qualifying_event||'',
    requiresSuccessfulDelivery:lp.requires_successful_delivery===true,
    requiresFullPayment:lp.requires_full_payment===true,
    validFrom:lp.valid_from||'',validTo:lp.valid_to||'',
    programStatus:lp.program_status||'',notes:lp.notes||''
  }));
  const tierRules=MN_DB.all('CustomerTierRules').map(r=>({
    tierRuleId:r.tier_rule_id,tierCode:r.tier_code||'',tierName:r.tier_name||'',
    minPurchaseAmount:Number(r.min_purchase_amount||0),
    evaluationPeriod:r.evaluation_period||'',status:r.status||''
  }));

  const _custMap={},_rewardMap={};
  MN_DB.all('Customers').forEach(c=>{_custMap[String(c.customer_id)]=c;});
  MN_DB.all('RewardCatalog').forEach(r=>{_rewardMap[String(r.reward_id)]=r;});
  const redemptions=MN_DB.all('RewardRedemptions').slice().sort((a,b)=>
    Date.parse(b.redeemed_at||0)-Date.parse(a.redeemed_at||0)
  ).slice(0,100).map(rd=>{
    const c=_custMap[String(rd.customer_id)]||{};
    const rw=_rewardMap[String(rd.reward_id)]||{};
    return {
      redemptionId:rd.redemption_id,redemptionCode:rd.redemption_code||'',
      customerId:rd.customer_id,customerName:c.customer_name||'',customerCode:c.customer_code||'',
      rewardId:rd.reward_id,rewardCode:rw.reward_code||'',rewardName:rw.reward_name||'',
      pointsUsed:Number(rd.points_used||0),rewardValue:Number(rd.reward_value||0),
      redeemedAt:rd.redeemed_at||'',redemptionStatus:rd.redemption_status||'',
      notes:rd.notes||''
    };
  });

  return {
    success:true,receipts,allocations,vatRequests,
    openOrders:openOrders.slice(0,150),
    supplierSummaries:Object.values(supMap),
    supplierEntries:supEntries.slice(0,80),
    rewards,loyaltyPrograms,tierRules,redemptions
  };
}

function mnFinanceSaveReward_(input,principal) {
  mnFinanceRequire_(principal,'LOYALTY.ADJUST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được quản lý danh mục quà tặng.');
  input=input||{};
  const code=mnCatalogText_(input.reward_code||input.rewardCode,'mã quà tặng').toUpperCase();
  const name=mnCatalogText_(input.reward_name||input.rewardName,'tên quà tặng');
  const rewardType=String(input.reward_type||input.rewardType||'VOUCHER').trim().toUpperCase();
  mnAssert_(['GIFT','VOUCHER','DISCOUNT'].includes(rewardType),'Loại quà phải là GIFT, VOUCHER hoặc DISCOUNT.');
  const pointsReq=Math.floor(Number(input.points_required!=null?input.points_required:input.pointsRequired));
  mnAssert_(Number.isFinite(pointsReq)&&pointsReq>0,'Điểm quy đổi phải lớn hơn 0.');
  const rewardVal=Number(input.reward_value!=null?input.reward_value:input.rewardValue||0);
  mnAssert_(Number.isFinite(rewardVal)&&rewardVal>=0,'Giá trị quà không được âm.');
  const stockRaw=input.stock_quantity!==undefined?input.stock_quantity:input.stockQuantity;
  const stock=(stockRaw===''||stockRaw===null||stockRaw===undefined)?'':Math.floor(Number(stockRaw));
  if(stock!=='') mnAssert_(Number.isFinite(stock)&&stock>=0,'Tồn quà không được âm.');
  const validFrom=String(input.valid_from||input.validFrom||mnNow_()).trim();
  const validTo=String(input.valid_to||input.validTo||'').trim();
  const status=String(input.status||'ACTIVE').trim().toUpperCase();
  mnAssert_(['ACTIVE','INACTIVE'].includes(status),'Trạng thái quà phải là ACTIVE hoặc INACTIVE.');

  return MN_DB.withLock(()=>{
    const id=String(input.reward_id||input.rewardId||'').trim();
    const existing=id
      ?MN_DB.byId('RewardCatalog',id)
      :MN_DB.all('RewardCatalog').find(r=>String(r.reward_code).toUpperCase()===code);
    if(existing) {
      const updated=MN_DB.updateUnlocked_('RewardCatalog',existing.reward_id,{
        reward_code:code,reward_name:name,reward_type:rewardType,
        points_required:pointsReq,reward_value:rewardVal,stock_quantity:stock,
        valid_from:existing.valid_from||validFrom,valid_to:validTo,status:status
      },principal.userId,String(input.reason||'Cập nhật quà tặng Loyalty')).data;
      return {success:true,rewardId:updated.reward_id,rewardCode:updated.reward_code,status:updated.status};
    }
    const created=MN_DB.insertUnlocked_('RewardCatalog',{
      reward_id:mnId_(),reward_code:code,reward_name:name,reward_type:rewardType,
      points_required:pointsReq,reward_value:rewardVal,stock_quantity:stock,
      valid_from:validFrom,valid_to:validTo,status:status
    },principal.userId).data;
    return {success:true,rewardId:created.reward_id,rewardCode:created.reward_code,status:created.status};
  });
}

function mnFinanceReviewRedemption_(redemptionId,decision,notes,principal) {
  mnFinanceRequire_(principal,'LOYALTY.ADJUST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được xử lý đổi quà.');
  const nextStatus=String(decision||'').trim().toUpperCase();
  mnAssert_(['APPROVED','FULFILLED','REJECTED','CANCELLED'].includes(nextStatus),
    'Trạng thái đổi quà phải là APPROVED, FULFILLED, REJECTED hoặc CANCELLED.');
  return MN_DB.withLock(()=>{
    const rd=MN_DB.byId('RewardRedemptions',mnCatalogText_(redemptionId,'mã yêu cầu đổi quà'));
    mnAssert_(rd,'Không tìm thấy yêu cầu đổi quà.');
    const cur=String(rd.redemption_status||'PENDING');
    if(cur===nextStatus) return {success:true,unchanged:true,redemptionId:rd.redemption_id,status:cur};
    mnAssert_(['PENDING','APPROVED'].includes(cur),'Yêu cầu đổi quà đã đóng, không thể đổi trạng thái.');
    MN_DB.updateUnlocked_('RewardRedemptions',rd.redemption_id,{
      redemption_status:nextStatus,
      processed_by:principal.userId,
      notes:[rd.notes,String(notes||'').trim()].filter(Boolean).join(' · ')
    },principal.userId,'Xử lý đổi quà Loyalty -> '+nextStatus);
    if(['REJECTED','CANCELLED'].includes(nextStatus)) {
      const refundId=rd.redemption_id+':REFUND';
      if(!MN_DB.byId('PointTransactions',refundId)) {
        const balance=mnFinanceGetLoyaltyBalance_(rd.customer_id,principal).balance;
        const pts=Number(rd.points_used||0);
        MN_DB.insertUnlocked_('PointTransactions',{
          point_transaction_id:refundId,customer_id:rd.customer_id,sales_order_id:'',
          transaction_type:'ADJUSTMENT',points_change:pts,
          points_before:balance,points_after:balance+pts,eligible_amount:'',
          transaction_at:mnNow_(),reference_id:rd.redemption_id,
          reason:'Hoàn điểm do '+nextStatus+' đổi quà '+rd.redemption_code
        },principal.userId);
      }
    }
    return {success:true,redemptionId:rd.redemption_id,status:nextStatus};
  });
}

function mnFinanceSaveLoyaltyProgram_(input,principal) {
  mnFinanceRequire_(principal,'LOYALTY.ADJUST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình chương trình Loyalty.');
  input=input||{};
  const code=mnCatalogText_(input.program_code||input.programCode,'mã chương trình').toUpperCase();
  const name=mnCatalogText_(input.program_name||input.programName,'tên chương trình');
  const issuer=String(input.program_issuer||input.programIssuer||'NPP_INTERNAL').trim().toUpperCase();
  mnAssert_(['NPP_INTERNAL','PLVT_COMPANY','OTHER'].includes(issuer),'Đơn vị phát hành không hợp lệ.');
  const baseAmtRaw=input.base_amount_per_point!==undefined?input.base_amount_per_point:input.baseAmountPerPoint;
  const baseAmt=(baseAmtRaw===''||baseAmtRaw===null||baseAmtRaw===undefined)?'':Number(baseAmtRaw);
  if(baseAmt!=='') mnAssert_(Number.isFinite(baseAmt)&&baseAmt>0,'Mức tiền quy đổi phải > 0.');
  const basePtsRaw=input.base_points_per_unit!==undefined?input.base_points_per_unit:input.basePointsPerUnit;
  const basePts=(basePtsRaw===''||basePtsRaw===null||basePtsRaw===undefined)?'':Number(basePtsRaw);
  const status=String(input.program_status||input.programStatus||'ACTIVE').trim().toUpperCase();
  mnAssert_(['DRAFT','ACTIVE','SUSPENDED','ENDED','NEEDS_OFFICIAL_RULES'].includes(status),'Trạng thái CT không hợp lệ.');
  const validFrom=String(input.valid_from||input.validFrom||mnNow_()).trim();
  const validTo=String(input.valid_to||input.validTo||'').trim();

  return MN_DB.withLock(()=>{
    const id=String(input.loyalty_program_id||input.loyaltyProgramId||'').trim();
    const existing=id
      ?MN_DB.byId('LoyaltyPrograms',id)
      :MN_DB.all('LoyaltyPrograms').find(p=>String(p.program_code).toUpperCase()===code);
    const patch={
      program_code:code,program_name:name,program_issuer:issuer,
      currency_basis:String(input.currency_basis||'VND').trim().toUpperCase()||'VND',
      base_amount_per_point:baseAmt,base_points_per_unit:basePts,
      calculation_formula_json:String(input.calculation_formula_json||'{}'),
      qualifying_event:String(input.qualifying_event||'DELIVERED_AND_FULLY_PAID').trim(),
      requires_successful_delivery:input.requires_successful_delivery!==false&&input.requires_successful_delivery!=='false',
      requires_full_payment:input.requires_full_payment!==false&&input.requires_full_payment!=='false',
      return_reversal_policy_json:String(input.return_reversal_policy_json||'{}'),
      valid_from:existing?(existing.valid_from||validFrom):validFrom,
      valid_to:validTo,program_status:status,
      source_notice_id:String(input.source_notice_id||'').trim(),
      notes:String(input.notes||'').trim()
    };
    if(existing) {
      const updated=MN_DB.updateUnlocked_('LoyaltyPrograms',existing.loyalty_program_id,patch,principal.userId,'Cập nhật chương trình Loyalty').data;
      return {success:true,loyaltyProgramId:updated.loyalty_program_id,programCode:updated.program_code,status:updated.program_status};
    }
    const created=MN_DB.insertUnlocked_('LoyaltyPrograms',Object.assign({loyalty_program_id:mnId_()},patch),principal.userId).data;
    return {success:true,loyaltyProgramId:created.loyalty_program_id,programCode:created.program_code,status:created.program_status};
  });
}
