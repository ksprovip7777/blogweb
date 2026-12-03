/**
 * MN_PPTANSAIGON – Vehicle, shipment, proof-of-delivery and driver GPS schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.7
 * GPS collection is limited to an active, authorized delivery task.
 */
const MN_SCHEMA_DELIVERY = {
  Vehicles: {
    pk:'vehicle_id',
    columns:[
      C('vehicle_id','ID',true),C('vehicle_code','TEXT',true),C('license_plate','TEXT',false),
      C('vehicle_type','TEXT',true),C('payload_capacity_kg','DECIMAL',true),
      C('volume_capacity_m3','DECIMAL',false),C('status','TEXT',true),C('notes','TEXT',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('vehicle_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)],
    validate:function(row){
      mnAssert_(row.payload_capacity_kg>0,'Tải trọng phương tiện phải lớn hơn 0.');
      if(row.volume_capacity_m3!=='' && row.volume_capacity_m3!==null && row.volume_capacity_m3!==undefined)
        mnAssert_(row.volume_capacity_m3>0,'Thể tích phương tiện phải lớn hơn 0.');
    }
  },
  Shipments: {
    pk:'shipment_id',
    columns:[
      C('shipment_id','ID',true),C('shipment_code','TEXT',true),C('warehouse_id','ID',true),
      C('vehicle_id','ID',true),C('driver_user_id','ID',true),
      C('planned_departure_at','TS',false),C('actual_departure_at','TS',false),
      C('planned_return_at','TS',false),C('actual_return_at','TS',false),
      C('total_weight_kg','DECIMAL',true),C('route_json','JSON',false),
      C('shipment_status','TEXT',true),C('gps_share_started_at','TS',false),
      C('gps_share_ended_at','TS',false),C('created_by','ID',true)
    ],
    unique:[UK('shipment_code')],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),FK('vehicle_id','Vehicles','vehicle_id'),
      FK('driver_user_id','Users','user_id'),FK('created_by','Users','user_id')
    ],
    validate:function(row){
      mnAssert_(row.total_weight_kg>=0,'Tổng khối lượng chuyến giao không được âm.');
      if(row.gps_share_started_at && row.gps_share_ended_at)
        mnAssert_(Date.parse(row.gps_share_started_at)<=Date.parse(row.gps_share_ended_at),
          'Khoảng thời gian chia sẻ GPS không hợp lệ.');
    }
  },
  ShipmentItems: {
    pk:'shipment_item_id',
    columns:[
      C('shipment_item_id','ID',true),C('shipment_id','ID',true),
      C('sales_order_id','ID',true),C('order_item_id','ID',true),
      C('quantity_loaded','DECIMAL',true),C('quantity_delivered','DECIMAL',true),
      C('quantity_failed','DECIMAL',true),C('quantity_returned','DECIMAL',true),
      C('delivery_status','TEXT',true),C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('shipment_id','Shipments','shipment_id'),
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('order_item_id','SalesOrderItems','order_item_id')
    ],
    validate:function(row){
      ['quantity_loaded','quantity_delivered','quantity_failed','quantity_returned'].forEach(k=>{
        mnAssert_(row[k]>=0,'Số lượng giao không được âm: '+k);
      });
      mnAssert_(row.quantity_delivered+row.quantity_failed<=row.quantity_loaded,
        'Giao thành công + giao thất bại không được vượt số lượng đã xếp.');
      mnAssert_(row.quantity_returned<=row.quantity_loaded,
        'Số lượng trả về không được vượt số lượng đã xếp.');
    }
  },
  ShipmentEvents: {
    pk:'shipment_event_id',
    appendOnly:true,
    columns:[
      C('shipment_event_id','ID',true),C('shipment_id','ID',true),
      C('shipment_item_id','ID',false),C('event_type','TEXT',true),
      C('old_value_json','JSON',false),C('new_value_json','JSON',false),
      C('event_payload_json','JSON',false),C('event_at','TS',true),
      C('event_by','ID',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('shipment_id','Shipments','shipment_id'),
      FK('shipment_item_id','ShipmentItems','shipment_item_id',true),
      FK('event_by','Users','user_id',true)
    ]
  },
  DeliveryProofs: {
    pk:'proof_id',
    appendOnly:true,
    columns:[
      C('proof_id','ID',true),C('shipment_item_id','ID',true),
      C('proof_type','TEXT',true,{enum:['PHOTO','SIGNATURE','GPS','CASH_CONFIRMATION','CREDIT_ACKNOWLEDGEMENT']}),
      C('file_id','ID',false),C('latitude','DECIMAL',false),C('longitude','DECIMAL',false),
      C('captured_at','TS',true),C('captured_by','ID',false),
      C('customer_confirmed_by','TEXT',false),C('note','TEXT',false)
    ],
    foreignKeys:[
      FK('shipment_item_id','ShipmentItems','shipment_item_id'),
      FK('file_id','Files','file_id',true),FK('captured_by','Users','user_id',true)
    ]
  },
  DriverLocationLogs: {
    pk:'location_log_id',
    appendOnly:true,
    columns:[
      C('location_log_id','ID',true),C('shipment_id','ID',true),
      C('driver_user_id','ID',true),C('latitude','DECIMAL',true),
      C('longitude','DECIMAL',true),C('accuracy_m','DECIMAL',false),
      C('recorded_at','TS',true)
    ],
    foreignKeys:[
      FK('shipment_id','Shipments','shipment_id'),FK('driver_user_id','Users','user_id')
    ],
    validate:function(row){
      mnAssert_(row.latitude>=-90 && row.latitude<=90,'Latitude ngoài phạm vi hợp lệ.');
      mnAssert_(row.longitude>=-180 && row.longitude<=180,'Longitude ngoài phạm vi hợp lệ.');
      if(row.accuracy_m!=='' && row.accuracy_m!==null && row.accuracy_m!==undefined)
        mnAssert_(row.accuracy_m>=0,'accuracy_m không được âm.');
    }
  }
};
function mnRegisterDeliverySchema_(){ MN_SCHEMA.registerModule('DELIVERY','1.0.0',MN_SCHEMA_DELIVERY); }
