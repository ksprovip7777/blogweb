/**
 * MN_PPTANSAIGON – Internal sales order schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.4
 * Order snapshots preserve the price, tax, delivery and recipient terms at order time.
 */
const MN_SCHEMA_SALES_ORDERS = {
  SalesOrders: {
    pk:'sales_order_id',
    columns:[
      C('sales_order_id','ID',true),C('order_code','TEXT',true),
      C('customer_id','ID',true),C('sales_user_id','ID',false),
      C('created_by','ID',true),C('address_id','ID',false),
      C('order_source','TEXT',true,{enum:['WEBSITE','SALES','NPP_DIRECT','INTERNAL']}),
      C('order_date','TS',true),C('requested_delivery_at','TS',false),C('confirmed_at','TS',false),
      C('recipient_snapshot_json','JSON',true),C('pricing_snapshot_json','JSON',true),
      C('tax_snapshot_json','JSON',true),C('delivery_fee_snapshot_json','JSON',false),
      C('subtotal','MONEY',true),C('discount_amount','MONEY',true),C('tax_amount','MONEY',true),
      C('delivery_fee','MONEY',true),C('grand_total','MONEY',true),C('paid_amount_cache','MONEY',true),
      C('payment_status','TEXT',true),C('fulfillment_status','TEXT',true),C('delivery_status','TEXT',true),
      C('customer_note','TEXT',false),C('internal_note','TEXT',false),
      C('cancelled_at','TS',false),C('cancelled_by','ID',false),C('cancel_reason','TEXT',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('order_code')],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),FK('sales_user_id','Users','user_id',true),
      FK('created_by','Users','user_id'),FK('address_id','CustomerAddresses','address_id',true),
      FK('cancelled_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ],
    validate:function(row,db){
      ['subtotal','discount_amount','tax_amount','delivery_fee','grand_total','paid_amount_cache'].forEach(k=>{
        mnAssert_(row[k]>=0,'Giá trị tiền không được âm: SalesOrders.'+k);
      });
      const addr=row.address_id ? db.byId('CustomerAddresses',row.address_id) : null;
      if(row.address_id) mnAssert_(addr && String(addr.customer_id)===String(row.customer_id),
        'Địa chỉ giao hàng phải thuộc đúng khách hàng.');
    }
  },
  SalesOrderItems: {
    pk:'order_item_id',
    columns:[
      C('order_item_id','ID',true),C('sales_order_id','ID',true),
      C('product_id','ID',false),C('sku_snapshot','TEXT',true),
      C('product_name_snapshot','TEXT',true),C('unit_id','ID',false),C('unit_snapshot','TEXT',true),
      C('quantity_ordered','DECIMAL',true),C('quantity_confirmed','DECIMAL',true),
      C('quantity_delivered','DECIMAL',true),C('quantity_returned','DECIMAL',true),
      C('unit_price','MONEY',true),C('discount_amount','MONEY',true),
      C('tax_rate','DECIMAL',true),C('tax_amount','MONEY',true),C('line_total','MONEY',true),
      C('kv_reference_sku','TEXT',false),C('line_status','TEXT',true)
    ],
    foreignKeys:[
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('product_id','Products','product_id',true),FK('unit_id','Units','unit_id',true)
    ],
    validate:function(row){
      ['quantity_ordered','quantity_confirmed','quantity_delivered','quantity_returned'].forEach(k=>{
        mnAssert_(row[k]>=0,'Số lượng không được âm: SalesOrderItems.'+k);
      });
      mnAssert_(row.quantity_delivered<=row.quantity_confirmed,
        'Số lượng giao không được vượt số lượng đã xác nhận.');
      mnAssert_(row.quantity_returned<=row.quantity_delivered,
        'Số lượng trả không được vượt số lượng đã giao.');
      ['unit_price','discount_amount','tax_amount','line_total'].forEach(k=>{
        mnAssert_(row[k]>=0,'Giá trị tiền không được âm: SalesOrderItems.'+k);
      });
    }
  },
  SalesOrderEvents: {
    pk:'order_event_id',
    appendOnly:true,
    columns:[
      C('order_event_id','ID',true),C('sales_order_id','ID',true),
      C('event_type','TEXT',true),C('old_value_json','JSON',false),
      C('new_value_json','JSON',false),C('event_at','TS',true),
      C('event_by','ID',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('event_by','Users','user_id',true)
    ]
  }
};
function mnRegisterSalesOrdersSchema_(){ MN_SCHEMA.registerModule('SALES_ORDERS','1.0.0',MN_SCHEMA_SALES_ORDERS); }
