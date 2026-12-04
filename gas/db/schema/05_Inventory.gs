/**
 * MN_PPTANSAIGON – Inbound commitments, physical inventory and allocations
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.6
 * InboundReservations are NOT stock. Only accepted StockReceiptItems create physical movements.
 */
const MN_SCHEMA_INVENTORY = {
  InboundReservations: {
    pk:'inbound_reservation_id',
    columns:[
      C('inbound_reservation_id','ID',true),C('kv_item_id','ID',true),
      C('order_item_id','ID',true),C('quantity_committed','DECIMAL',true),
      C('quantity_received_linked','DECIMAL',true,{default:0}),
      C('reservation_status','TEXT',true,{enum:['ACTIVE','PARTIAL','CONVERTED','RELEASED','CANCELLED']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('released_at','TS',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('kv_item_id','KVSourceItems','kv_item_id'),
      FK('order_item_id','SalesOrderItems','order_item_id'),
      FK('created_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_committed>0,'quantity_committed phải lớn hơn 0.');
      mnAssert_(row.quantity_received_linked>=0 && row.quantity_received_linked<=row.quantity_committed,
        'Số lượng nhận liên kết phải từ 0 đến quantity_committed.');
    }
  },
  Allocations: {
    pk:'allocation_id',
    columns:[
      C('allocation_id','ID',true),C('receipt_item_id','ID',true),C('order_item_id','ID',true),
      C('quantity_allocated','DECIMAL',true),C('quantity_fulfilled','DECIMAL',true,{default:0}),
      C('quantity_released','DECIMAL',true,{default:0}),
      C('allocation_status','TEXT',true,{enum:['RESERVED','PARTIAL','FULFILLED','RELEASED','REVERSED']}),
      C('allocated_at','TS',true),C('allocated_by','ID',false),C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('receipt_item_id','StockReceiptItems','receipt_item_id'),
      FK('order_item_id','SalesOrderItems','order_item_id'),
      FK('allocated_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_allocated>0,'quantity_allocated phải lớn hơn 0.');
      mnAssert_(row.quantity_fulfilled>=0 && row.quantity_released>=0,
        'Số lượng fulfilled/released không được âm.');
      mnAssert_(row.quantity_fulfilled+row.quantity_released<=row.quantity_allocated,
        'Tổng fulfilled và released không được vượt lượng đã phân bổ.');
    }
  },
  AllocationEvents: {
    pk:'allocation_event_id',
    appendOnly:true,
    columns:[
      C('allocation_event_id','ID',true),C('allocation_id','ID',true),
      C('event_type','TEXT',true,{enum:['ALLOCATE','RECEIVE','FULFILL','RELEASE','REVERSE','ADJUST']}),
      C('quantity_change','DECIMAL',true),C('quantity_before','DECIMAL',true),
      C('quantity_after','DECIMAL',true),C('reference_type','TEXT',false),
      C('reference_id','ID',false),C('reason','TEXT',false),
      C('event_at','TS',true),C('event_by','ID',false),C('event_payload_json','JSON',false)
    ],
    foreignKeys:[
      FK('allocation_id','Allocations','allocation_id'),
      FK('event_by','Users','user_id',true)
    ]
  },
  Warehouses: {
    pk:'warehouse_id',
    columns:[
      C('warehouse_id','ID',true),C('warehouse_code','TEXT',true),
      C('warehouse_name','TEXT',true),C('address_text','TEXT',true),
      C('latitude','DECIMAL',false),C('longitude','DECIMAL',false),
      C('manager_user_id','ID',false),C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('warehouse_code')],
    foreignKeys:[
      FK('manager_user_id','Users','user_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  StockReceipts: {
    pk:'receipt_id',
    columns:[
      C('receipt_id','ID',true),C('receipt_code','TEXT',true),
      C('warehouse_id','ID',true),
      C('source_type','TEXT',true,{enum:['KV_ORDER','PURCHASE','RETURN','ADJUSTMENT']}),
      C('source_reference_id','TEXT',false),C('received_at','TS',false),
      C('received_by','ID',false),C('checked_by','ID',false),
      C('receipt_status','TEXT',true),C('notes','TEXT',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('receipt_code')],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),
      FK('received_by','Users','user_id',true),FK('checked_by','Users','user_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  StockReceiptItems: {
    pk:'receipt_item_id',
    columns:[
      C('receipt_item_id','ID',true),C('receipt_id','ID',true),
      C('product_id','ID',true),C('source_kv_item_id','ID',false),
      C('quantity_expected','DECIMAL',true),C('quantity_received','DECIMAL',true),
      C('quantity_damaged','DECIMAL',true),C('quantity_rejected','DECIMAL',true),
      C('unit_id','ID',true),C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('receipt_id','StockReceipts','receipt_id'),FK('product_id','Products','product_id'),
      FK('source_kv_item_id','KVSourceItems','kv_item_id',true),FK('unit_id','Units','unit_id')
    ],
    validate:function(row){
      ['quantity_expected','quantity_received','quantity_damaged','quantity_rejected'].forEach(k=>{
        mnAssert_(row[k]>=0,'Số lượng nhập không được âm: '+k);
      });
      mnAssert_(row.quantity_damaged+row.quantity_rejected<=row.quantity_received,
        'Số lượng hỏng/từ chối không được vượt số lượng thực nhận.');
    }
  },
  StockMovements: {
    pk:'movement_id',
    appendOnly:true,
    columns:[
      C('movement_id','ID',true),C('warehouse_id','ID',true),C('product_id','ID',true),
      C('movement_type','TEXT',true,{enum:['RECEIPT','ISSUE','RETURN','DAMAGE','ADJUSTMENT']}),
      C('quantity_change','DECIMAL',true),C('quantity_before','DECIMAL',true),
      C('quantity_after','DECIMAL',true),C('reference_type','TEXT',true),
      C('reference_id','ID',true),C('movement_at','TS',true),
      C('performed_by','ID',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),FK('product_id','Products','product_id'),
      FK('performed_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_after===row.quantity_before+row.quantity_change,
        'quantity_after phải bằng quantity_before + quantity_change.');
    }
  },

  StockAdjustmentRequests: {
    pk:'adjustment_request_id',
    columns:[
      C('adjustment_request_id','ID',true),C('adjustment_code','TEXT',true),
      C('warehouse_id','ID',true),C('product_id','ID',true),C('unit_id','ID',true),
      C('quantity_change','DECIMAL',true),C('reason','TEXT',true),
      C('request_status','TEXT',true,{enum:['REQUESTED','APPROVED','REJECTED','APPLIED']}),
      C('requested_by','ID',true),C('requested_at','TS',true),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),
      C('review_note','TEXT',false),C('applied_movement_id','ID',false),
      C('applied_at','TS',false)
    ],
    unique:[UK('adjustment_code')],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),
      FK('product_id','Products','product_id'),FK('unit_id','Units','unit_id'),
      FK('requested_by','Users','user_id'),
      FK('reviewed_by','Users','user_id',true),
      FK('applied_movement_id','StockMovements','movement_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_change!==0,'quantity_change của điều chỉnh tồn không được bằng 0.');
      if(row.request_status==='APPLIED')
        mnAssert_(!!row.applied_movement_id,'Điều chỉnh APPLIED phải có StockMovement.');
      if(row.request_status==='REJECTED')
        mnAssert_(!!row.reviewed_by && !!row.reviewed_at,'Điều chỉnh REJECTED phải có người duyệt và thời gian.');
    }
  },
  StockReservations: {
    pk:'stock_reservation_id',
    columns:[
      C('stock_reservation_id','ID',true),C('warehouse_id','ID',true),
      C('product_id','ID',true),C('order_item_id','ID',true),
      C('quantity_reserved','DECIMAL',true),C('quantity_fulfilled','DECIMAL',true,{default:0}),
      C('quantity_released','DECIMAL',true,{default:0}),C('reserved_at','TS',true),
      C('reserved_by','ID',false),C('released_at','TS',false),
      C('reservation_status','TEXT',true,{enum:['ACTIVE','PARTIAL','RELEASED','FULFILLED']})
    ],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),FK('product_id','Products','product_id'),
      FK('order_item_id','SalesOrderItems','order_item_id'),FK('reserved_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_reserved>0,'quantity_reserved phải lớn hơn 0.');
      mnAssert_(row.quantity_fulfilled>=0 && row.quantity_released>=0,
        'Số lượng fulfilled/released không được âm.');
      mnAssert_(row.quantity_fulfilled+row.quantity_released<=row.quantity_reserved,
        'Tổng fulfilled và released không được vượt lượng giữ chỗ.');
    }
  }
};
function mnRegisterInventorySchema_(){ MN_SCHEMA.registerModule('INVENTORY','1.0.0',MN_SCHEMA_INVENTORY); }
