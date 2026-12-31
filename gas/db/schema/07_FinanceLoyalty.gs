/**
 * MN_PPTANSAIGON – Finance, VAT and loyalty schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.8
 * CustomerLedger and SupplierLedger are strictly separate.
 */
const MN_SCHEMA_FINANCE_LOYALTY = {
  Receipts: {
    pk:'receipt_id',
    columns:[
      C('receipt_id','ID',true),C('receipt_code','TEXT',true),C('customer_id','ID',true),
      C('received_by','ID',true),C('received_at','TS',true),C('payment_method','TEXT',true),
      C('amount','MONEY',true),C('transaction_reference','TEXT',false),
      C('receipt_status','TEXT',true),C('notes','TEXT',false)
    ],
    unique:[UK('receipt_code')],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('received_by','Users','user_id')
    ],
    validate:function(row){
      mnAssert_(row.amount>0,'Số tiền phiếu thu phải lớn hơn 0.');
    }
  },
  ReceiptAllocations: {
    pk:'receipt_allocation_id',
    columns:[
      C('receipt_allocation_id','ID',true),C('receipt_id','ID',true),
      C('sales_order_id','ID',true),C('allocated_amount','MONEY',true),
      C('allocated_at','TS',true),C('allocated_by','ID',false),C('status','TEXT',true)
    ],
    foreignKeys:[
      FK('receipt_id','Receipts','receipt_id'),
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('allocated_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.allocated_amount>0,'Số tiền phân bổ phải lớn hơn 0.');
    }
  },
  PaymentEvents: {
    pk:'payment_event_id',
    appendOnly:true,
    columns:[
      C('payment_event_id','ID',true),C('receipt_id','ID',true),
      C('event_type','TEXT',true,{enum:['RECEIVED','CONFIRMED','REVERSED','REFUNDED','ADJUSTED']}),
      C('amount_change','MONEY',true),C('old_value_json','JSON',false),
      C('new_value_json','JSON',false),C('event_at','TS',true),
      C('event_by','ID',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('receipt_id','Receipts','receipt_id'),
      FK('event_by','Users','user_id',true)
    ]
  },
  CustomerLedger: {
    pk:'customer_ledger_id',
    appendOnly:true,
    columns:[
      C('customer_ledger_id','ID',true),C('customer_id','ID',true),
      C('sales_order_id','ID',false),C('receipt_id','ID',false),
      C('entry_type','TEXT',true,{enum:['DEBIT','CREDIT','ADJUSTMENT','REVERSAL']}),
      C('amount','MONEY',true),C('balance_effect','MONEY',true),
      C('entry_at','TS',true),C('reference_type','TEXT',false),
      C('reference_id','TEXT',false),C('description','TEXT',false),C('created_by','ID',false)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true),
      FK('receipt_id','Receipts','receipt_id',true),
      FK('created_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.amount>=0,'Amount không được âm; dùng balance_effect có dấu.');
    }
  },
  SupplierLedger: {
    pk:'supplier_ledger_id',
    appendOnly:true,
    columns:[
      C('supplier_ledger_id','ID',true),C('counterparty_code','TEXT',true),
      C('kv_order_id','ID',false),C('entry_type','TEXT',true),
      C('amount','MONEY',true),C('balance_effect','MONEY',true),
      C('entry_at','TS',true),C('reference_code','TEXT',false),
      C('description','TEXT',false),C('created_by','ID',false)
    ],
    foreignKeys:[
      FK('kv_order_id','KVSourceOrders','kv_order_id',true),
      FK('created_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.amount>=0,'Amount không được âm; dùng balance_effect có dấu.');
    }
  },
  VATRequests: {
    pk:'vat_request_id',
    columns:[
      C('vat_request_id','ID',true),C('request_code','TEXT',true),
      C('sales_order_id','ID',true),C('customer_id','ID',true),
      C('requested_by','ID',false),C('requested_at','TS',true),
      C('tax_name','TEXT',true),C('tax_code','TEXT',true),
      C('tax_address','TEXT',true),C('tax_email','TEXT',true),
      C('invoice_amount','MONEY',true),C('request_status','TEXT',true),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),
      C('rejection_reason','TEXT',false)
    ],
    unique:[UK('request_code')],
    foreignKeys:[
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('customer_id','Customers','customer_id'),
      FK('requested_by','Users','user_id',true),
      FK('reviewed_by','Users','user_id',true)
    ]
  },
  EInvoices: {
    pk:'e_invoice_id',
    columns:[
      C('e_invoice_id','ID',true),C('vat_request_id','ID',true),
      C('provider_code','TEXT',true),C('provider_invoice_id','TEXT',false),
      C('invoice_number','TEXT',false),C('invoice_series','TEXT',false),
      C('issued_at','TS',false),C('invoice_amount','MONEY',true),
      C('invoice_status','TEXT',true),C('invoice_url','URL',false),
      C('sent_to_email_at','TS',false),C('created_by','ID',false)
    ],
    foreignKeys:[
      FK('vat_request_id','VATRequests','vat_request_id'),
      FK('created_by','Users','user_id',true)
    ]
  },
  PointTransactions: {
    pk:'point_transaction_id',
    appendOnly:true,
    columns:[
      C('point_transaction_id','ID',true),C('customer_id','ID',true),
      C('sales_order_id','ID',false),
      C('transaction_type','TEXT',true,{enum:['EARN','REDEEM','EXPIRE','REVERSAL','ADJUSTMENT']}),
      C('points_change','INT',true),C('points_before','INT',true),
      C('points_after','INT',true),C('eligible_amount','MONEY',false),
      C('transaction_at','TS',true),C('reference_id','TEXT',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true)
    ],
    validate:function(row){
      mnAssert_(row.points_before>=0 && row.points_after>=0,'Số dư điểm không được âm.');
      mnAssert_(row.points_after-row.points_before===row.points_change,
        'points_after phải bằng points_before + points_change.');
    }
  },
  RewardCatalog: {
    pk:'reward_id',
    columns:[
      C('reward_id','ID',true),C('reward_code','TEXT',true),C('reward_name','TEXT',true),
      C('reward_type','TEXT',true,{enum:['GIFT','VOUCHER','DISCOUNT']}),
      C('points_required','INT',true),C('reward_value','MONEY',true),
      C('stock_quantity','INT',false),C('valid_from','TS',true),
      C('valid_to','TS',false),C('status','TEXT',true)
    ],
    unique:[UK('reward_code')],
    validate:function(row){
      mnAssert_(row.points_required>0,'Điểm đổi thưởng phải lớn hơn 0.');
      if(row.stock_quantity!=='' && row.stock_quantity!==null && row.stock_quantity!==undefined)
        mnAssert_(row.stock_quantity>=0,'Tồn quà không được âm.');
    }
  },
  RewardRedemptions: {
    pk:'redemption_id',
    columns:[
      C('redemption_id','ID',true),C('redemption_code','TEXT',true),
      C('customer_id','ID',true),C('reward_id','ID',true),
      C('points_used','INT',true),C('reward_value','MONEY',true),
      C('redeemed_at','TS',true),C('processed_by','ID',false),
      C('redemption_status','TEXT',true),C('notes','TEXT',false)
    ],
    unique:[UK('redemption_code')],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('reward_id','RewardCatalog','reward_id'),
      FK('processed_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.points_used>0,'Điểm sử dụng phải lớn hơn 0.');
    }
  },
  DebtHandoverBatches: {
    pk:'handover_batch_id',
    columns:[
      C('handover_batch_id','ID',true),C('batch_code','TEXT',true),
      C('batch_title','TEXT',true),C('handover_date','DATE',true),
      C('due_date','DATE',false),C('handed_over_by','ID',true),
      C('assigned_sales_user_id','ID',true),
      C('source_type','TEXT',true,{enum:['INTERNAL_ORDERS','IMPORT_EXCEL','MANUAL','MIXED','SALES_SELF_CLAIM']}),
      C('total_slips','INT',true),C('accepted_slips','INT',true),
      C('settled_slips','INT',true),C('total_assigned_amount','MONEY',true),
      C('total_actual_amount','MONEY',true),C('total_collected_amount','MONEY',true),
      C('total_remaining_amount','MONEY',true),
      C('batch_status','TEXT',true,{enum:['PENDING_ACCEPT','IN_PROGRESS','PARTIAL_COLLECTED','DISPUTED','COMPLETED','CANCELLED']}),
      C('accepted_at','TS',false),C('completed_at','TS',false),
      C('notes','TEXT',false),C('created_at','TS',true),C('updated_at','TS',true)
    ],
    unique:[UK('batch_code')],
    foreignKeys:[
      FK('handed_over_by','Users','user_id'),
      FK('assigned_sales_user_id','Users','user_id')
    ],
    validate:function(row){
      ['total_slips','accepted_slips','settled_slips','total_assigned_amount',
        'total_actual_amount','total_collected_amount','total_remaining_amount'].forEach(k=>{
        mnAssert_(row[k]>=0,'Giá trị đợt bàn giao công nợ không được âm: '+k);
      });
    }
  },
  DebtHandoverSlips: {
    pk:'handover_slip_id',
    columns:[
      C('handover_slip_id','ID',true),C('handover_batch_id','ID',true),
      C('slip_code','TEXT',true),C('slip_date','DATE',false),
      C('delivery_date','DATE',false),C('due_date','DATE',false),
      C('sales_order_id','ID',false),C('customer_id','ID',false),
      C('customer_name','TEXT',true),C('customer_phone','TEXT',false),
      C('deliverer_name','TEXT',false),C('assigned_sales_user_id','ID',true),
      C('assigned_amount','MONEY',true),C('actual_amount','MONEY',true),
      C('discrepancy_amount','MONEY',true),C('collected_amount','MONEY',true),
      C('pending_collection_amount','MONEY',true),C('remaining_amount','MONEY',true),
      C('slip_status','TEXT',true,{enum:['PENDING_ACCEPT','ACCEPTED','IN_PROGRESS','PROMISED','PARTIAL_COLLECTED','COLLECTION_SUBMITTED','DISPUTED','SETTLED','RETURNED','CANCELLED']}),
      C('reconcile_status','TEXT',true,{enum:['UNRECONCILED','MATCHED','ADJUSTED','DISPUTED']}),
      C('discrepancy_reason','TEXT',false),C('proof_file_id','ID',false),
      C('proof_url','URL',false),C('pending_receipt_id','ID',false),
      C('pending_payment_method','TEXT',false),C('pending_transaction_ref','TEXT',false),
      C('accepted_at','TS',false),C('accepted_by','ID',false),
      C('reconciled_at','TS',false),C('reconciled_by','ID',false),
      C('promised_payment_date','DATE',false),C('next_follow_up_at','DATE',false),
      C('last_contacted_at','TS',false),C('last_contact_note','TEXT',false),
      C('follow_up_count','INT',true),C('notes','TEXT',false),
      C('created_at','TS',true),C('updated_at','TS',true)
    ],
    unique:[UK('handover_batch_id','slip_code')],
    foreignKeys:[
      FK('handover_batch_id','DebtHandoverBatches','handover_batch_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true),
      FK('customer_id','Customers','customer_id',true),
      FK('assigned_sales_user_id','Users','user_id'),
      FK('proof_file_id','Files','file_id',true),
      FK('pending_receipt_id','Receipts','receipt_id',true),
      FK('accepted_by','Users','user_id',true),
      FK('reconciled_by','Users','user_id',true)
    ],
    validate:function(row){
      ['assigned_amount','actual_amount','collected_amount',
        'pending_collection_amount','remaining_amount','follow_up_count'].forEach(k=>{
        mnAssert_(row[k]>=0,'Giá trị phiếu bàn giao công nợ không được âm: '+k);
      });
      mnAssert_(row.actual_amount-row.assigned_amount===row.discrepancy_amount,
        'discrepancy_amount phải bằng actual_amount - assigned_amount.');
      mnAssert_(row.collected_amount<=row.actual_amount,
        'Số tiền đã thu không được vượt số tiền thực tế của phiếu.');
      mnAssert_(row.pending_collection_amount<=row.remaining_amount,
        'Số tiền chờ xác nhận thu không được vượt số tiền còn lại.');
    }
  },
  DebtHandoverEvents: {
    pk:'handover_event_id',
    appendOnly:true,
    columns:[
      C('handover_event_id','ID',true),C('handover_batch_id','ID',true),
      C('handover_slip_id','ID',false),
      C('event_type','TEXT',true,{enum:['BATCH_CREATED','SLIP_ACCEPTED','BATCH_ACCEPTED','FOLLOW_UP','PROMISE_SET','COLLECTION_SUBMITTED','COLLECTION_CONFIRMED','COLLECTION_REJECTED','DISPUTED','RECONCILED','REASSIGNED','RETURNED','ORDER_SYNCED','CANCELLED']}),
      C('contact_channel','TEXT',false),C('amount','MONEY',false),
      C('promised_date','DATE',false),C('next_follow_up_at','DATE',false),
      C('proof_file_id','ID',false),C('proof_url','URL',false),
      C('receipt_id','ID',false),C('old_status','TEXT',false),
      C('new_status','TEXT',false),C('note','TEXT',false),
      C('event_at','TS',true),C('event_by','ID',false)
    ],
    foreignKeys:[
      FK('handover_batch_id','DebtHandoverBatches','handover_batch_id'),
      FK('handover_slip_id','DebtHandoverSlips','handover_slip_id',true),
      FK('proof_file_id','Files','file_id',true),
      FK('receipt_id','Receipts','receipt_id',true),
      FK('event_by','Users','user_id',true)
    ]
  }
};
function mnRegisterFinanceLoyaltySchema_(){
  MN_SCHEMA.registerModule('FINANCE_LOYALTY','1.0.0',MN_SCHEMA_FINANCE_LOYALTY);
}
