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
  }
};
function mnRegisterFinanceLoyaltySchema_(){
  MN_SCHEMA.registerModule('FINANCE_LOYALTY','1.0.0',MN_SCHEMA_FINANCE_LOYALTY);
}
