/**
 * MN_PPTANSAIGON – Delivery, shipment, proof and assigned-driver GPS service.
 * Backend 2 only. No Backend 1 dependencies.
 * Shipment quantities are bounded by confirmed order quantities and existing
 * active shipment loads. Google Sheets writes are recoverable, not ACID.
 */

function mnDeliveryRequire_(principal, permission) {
  mnAuthzRequirePermission_(principal, permission);
  return principal;
}

function mnDeliveryActive_(row) {
  return !!row && String(row.status) === 'ACTIVE';
}

function mnDeliveryQty_(value, label, allowZero) {
  const n = Number(value);
  mnAssert_(Number.isFinite(n) && n >= (allowZero ? 0 : Number.EPSILON),
    label + ' không hợp lệ.');
  return n;
}


function mnDeliveryAppendEvent_(eventId,shipmentId,shipmentItemId,eventType,payload,actorId,reason,oldValue,newValue) {
  const existing=MN_DB.byId('ShipmentEvents',eventId);
  if(existing){
    mnAssert_(String(existing.shipment_id)===String(shipmentId) &&
      String(existing.shipment_item_id||'')===String(shipmentItemId||'') &&
      String(existing.event_type)===String(eventType),
      'ShipmentEvent ID đã tồn tại nhưng định danh không khớp.');
    return existing;
  }
  return MN_DB.insertUnlocked_('ShipmentEvents',{
    shipment_event_id:String(eventId),shipment_id:String(shipmentId),
    shipment_item_id:shipmentItemId||'',event_type:String(eventType),
    old_value_json:oldValue?JSON.stringify(oldValue):'',
    new_value_json:newValue?JSON.stringify(newValue):'',
    event_payload_json:JSON.stringify(payload||{}),event_at:mnNow_(),
    event_by:actorId||'',reason:String(reason||'')
  },actorId||null).data;
}

function mnDeliveryAppendOrderEvent_(orderId,eventId,eventType,oldValue,newValue,actorId,reason) {
  const existing=MN_DB.byId('SalesOrderEvents',eventId);
  if(existing){
    mnAssert_(String(existing.sales_order_id)===String(orderId) &&
      String(existing.event_type)===String(eventType),
      'SalesOrderEvent ID đã tồn tại nhưng định danh không khớp.');
    return existing;
  }
  return MN_DB.insertUnlocked_('SalesOrderEvents',{
    order_event_id:String(eventId),sales_order_id:String(orderId),
    event_type:String(eventType),old_value_json:JSON.stringify(oldValue||{}),
    new_value_json:JSON.stringify(newValue||{}),event_at:mnNow_(),
    event_by:actorId||'',reason:String(reason||'')
  },actorId||null).data;
}

function mnDeliveryDriver_(userId) {
  const user = MN_DB.byId('Users', userId);
  mnAssert_(user && String(user.status) === 'ACTIVE' &&
    ['STAFF','ADMIN'].includes(String(user.user_type)),
    'Tài khoản tài xế không hoạt động.');
  const roleIds = MN_DB.all('UserRoles').filter(row =>
    String(row.user_id) === String(userId) && String(row.status) === 'ACTIVE' && !row.revoked_at
  ).map(row => String(row.role_id));
  const allowed = MN_DB.all('Roles').some(row =>
    roleIds.includes(String(row.role_id)) && String(row.role_code) === 'DRIVER' &&
    String(row.status) === 'ACTIVE'
  );
  mnAssert_(allowed, 'Người được phân công phải có vai trò DRIVER.');
  return user;
}

function mnDeliveryCreateVehicle_(input, principal) {
  mnDeliveryRequire_(principal, 'WAREHOUSE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),
    'Chỉ Admin được quản lý phương tiện.');
  input = input || {};
  const capacity = Number(input.payload_capacity_kg);
  mnAssert_(Number.isFinite(capacity) && capacity > 0, 'Tải trọng xe phải lớn hơn 0.');
  const volume = input.volume_capacity_m3 === '' || input.volume_capacity_m3 == null
    ? '' : Number(input.volume_capacity_m3);
  if (volume !== '') mnAssert_(Number.isFinite(volume) && volume > 0,'Thể tích xe không hợp lệ.');
  return MN_DB.insert('Vehicles',{
    vehicle_id:mnId_(),vehicle_code:mnCatalogText_(input.vehicle_code,'mã xe').toUpperCase(),
    license_plate:String(input.license_plate||'').trim(),
    vehicle_type:mnCatalogText_(input.vehicle_type,'loại xe').toUpperCase(),
    payload_capacity_kg:capacity,volume_capacity_m3:volume,
    status:'ACTIVE',notes:String(input.notes||''),
    created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId);
}

/**
 * Plan a shipment. One order line may only be loaded up to its confirmed,
 * not-yet-delivered quantity minus quantities already loaded on active trips.
 * This service does not silently consume or create stock reservations.
 */
function mnDeliveryPlanShipment_(input, principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.PLAN');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN') ||
    mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được lập chuyến.');
  input=input||{};
  mnAssert_(Array.isArray(input.items) && input.items.length>0 && input.items.length<=100,
    'Chuyến giao phải có từ 1 đến 100 dòng hàng.');
  const warehouse=MN_DB.byId('Warehouses',mnCatalogText_(input.warehouse_id,'kho'));
  const vehicle=MN_DB.byId('Vehicles',mnCatalogText_(input.vehicle_id,'phương tiện'));
  const driver=mnDeliveryDriver_(mnCatalogText_(input.driver_user_id,'tài xế'));
  mnAssert_(warehouse && String(warehouse.status)==='ACTIVE','Kho không hoạt động.');
  mnAssert_(mnDeliveryActive_(vehicle),'Phương tiện không hoạt động.');
  const idempotencyKey=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(idempotencyKey.length>=8&&idempotencyKey.length<=128,
    'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const route = input.route_json ? mnCatalogJson_(input.route_json,'Lộ trình') : '';
  const requestPayload={warehouse_id:String(input.warehouse_id),vehicle_id:String(input.vehicle_id),
    driver_user_id:String(input.driver_user_id),route_json:route,planned_departure_at:String(input.planned_departure_at||''),
    planned_return_at:String(input.planned_return_at||''),items:input.items.map(row=>({
      order_item_id:String(row.order_item_id),quantity_loaded:Number(row.quantity_loaded),notes:String(row.notes||'')
    }))};
  const requestHash=mnOrderHash_(requestPayload);
  const shipmentId='SHP-'+mnOrderHash_(idempotencyKey).slice(0,28).toUpperCase();
  const shipmentCode='SHP-'+mnOrderHash_(idempotencyKey).slice(0,12).toUpperCase();
  const existingAtStart=MN_DB.byId('Shipments',shipmentId);
  if(existingAtStart && String(existingAtStart.shipment_status)!=='PLANNED'){
    let saved={};try{saved=JSON.parse(existingAtStart.route_json||'{}');}catch(e){}
    mnAssert_(saved.request_hash===requestHash,'Idempotency key chuyến giao đã được dùng cho yêu cầu khác.');
    const oldItems=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===shipmentId);
    mnAssert_(oldItems.length===requestPayload.items.length && requestPayload.items.every(row=>
      oldItems.some(item=>String(item.order_item_id)===String(row.order_item_id) &&
        Number(item.quantity_loaded)===Number(row.quantity_loaded))),
      'Chuyến đã rời PLANNED nhưng chi tiết không khớp; cần đối soát.');
    return {success:true,recovered:true,shipmentId:existingAtStart.shipment_id,
      shipmentCode:existingAtStart.shipment_code,itemCount:oldItems.length,
      totalWeightKg:existingAtStart.total_weight_kg,status:existingAtStart.shipment_status};
  }
  const seen=new Set();
  const prepared=[];
  let totalWeight=0,totalVolume=0,hasVolume=true;
  input.items.forEach((raw,index)=>{
    const orderItem=MN_DB.byId('SalesOrderItems',mnCatalogText_(raw.order_item_id,'dòng đơn '+(index+1)));
    mnAssert_(orderItem,'Không tìm thấy dòng đơn hàng.');
    const order=MN_DB.byId('SalesOrders',orderItem.sales_order_id);
    mnAssert_(order && ['CONFIRMED','ALLOCATED','PARTIALLY_ALLOCATED','PARTIALLY_DELIVERED','IN_TRANSIT','DELIVERY_EXCEPTION'].includes(String(order.fulfillment_status)),
      'Chỉ lập chuyến từ đơn đã xác nhận và chưa hoàn tất.');
    mnAuthzRequireOrderScope_(principal,order.sales_order_id);
    const id=String(orderItem.order_item_id);
    mnAssert_(!seen.has(id),'Một dòng đơn không được lặp trong cùng chuyến.');
    seen.add(id);
    const quantity=mnDeliveryQty_(raw.quantity_loaded,'Số lượng xếp',false);
    const remaining=Number(orderItem.quantity_confirmed)-Number(orderItem.quantity_delivered||0)-
      Number(orderItem.quantity_returned||0);
    const alreadyLoaded=MN_DB.all('ShipmentItems').filter(row =>
      String(row.order_item_id)===id && String(row.shipment_id)!==shipmentId &&
      ['PLANNED','LOADED','IN_TRANSIT','PARTIAL','FAILED'].includes(String(
        (MN_DB.byId('Shipments',row.shipment_id)||{}).shipment_status
      ))
    ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_loaded||0)-
      Number(row.quantity_delivered||0)-Number(row.quantity_returned||0)),0);
    mnAssert_(quantity<=remaining-alreadyLoaded,
      'Số lượng xếp vượt số lượng còn phải giao của dòng '+id+'.');
    let allocatedAtWarehouse=0;
    MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===id).forEach(allocation=>{
      const receiptItem=MN_DB.byId('StockReceiptItems',allocation.receipt_item_id);
      const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
      if(receipt&&String(receipt.warehouse_id)===String(warehouse.warehouse_id)){
        allocatedAtWarehouse+=Math.max(0,Number(allocation.quantity_allocated)-
          Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
      }
    });
    const plannedAtWarehouse=MN_DB.all('ShipmentItems').filter(row=>
      String(row.order_item_id)===id && String(row.shipment_id)!==shipmentId &&
      ['PLANNED'].includes(String((MN_DB.byId('Shipments',row.shipment_id)||{}).shipment_status)) &&
      String((MN_DB.byId('Shipments',row.shipment_id)||{}).warehouse_id)===String(warehouse.warehouse_id)
    ).reduce((sum,row)=>sum+Number(row.quantity_loaded||0),0);
    mnAssert_(quantity<=allocatedAtWarehouse-plannedAtWarehouse,
      'Số lượng xếp vượt hàng đã phân bổ thực tế tại kho '+String(warehouse.warehouse_code)+'.');
    const product=orderItem.product_id?MN_DB.byId('Products',orderItem.product_id):null;
    mnAssert_(product && product.weight_gram!=='' && product.weight_gram!=null &&
      Number.isFinite(Number(product.weight_gram)) && Number(product.weight_gram)>0,
      'Thiếu khối lượng chuẩn của sản phẩm '+String(orderItem.sku_snapshot)+'; không thể xác nhận tải trọng chuyến.');
    const weight=Number(product.weight_gram)*quantity/1000;
    totalWeight+=weight;
    if(product.volume_ml===''||product.volume_ml==null||product.volume_ml===undefined)hasVolume=false;
    else {
      mnAssert_(Number.isFinite(Number(product.volume_ml))&&Number(product.volume_ml)>0,
        'Thể tích sản phẩm không hợp lệ: '+String(product.sku));
      totalVolume+=Number(product.volume_ml)*quantity/1000000;
    }
    prepared.push({
      shipment_item_id:shipmentId+'-I'+String(index+1).padStart(3,'0'),
      shipment_id:shipmentId,sales_order_id:order.sales_order_id,
      order_item_id:id,quantity_loaded:quantity,quantity_delivered:0,
      quantity_failed:0,quantity_returned:0,delivery_status:'LOADED',notes:String(raw.notes||'')
    });
  });
  mnAssert_(totalWeight<=Number(vehicle.payload_capacity_kg),
    'Tổng khối lượng vượt tải trọng phương tiện.');
  if(vehicle.volume_capacity_m3!==''&&vehicle.volume_capacity_m3!=null){
    mnAssert_(hasVolume,'Xe có giới hạn thể tích nhưng sản phẩm còn thiếu volume_ml.');
    mnAssert_(totalVolume<=Number(vehicle.volume_capacity_m3),
      'Tổng thể tích hàng vượt sức chứa phương tiện.');
  }
  return MN_DB.withLock(()=>{
    const existingShipment=MN_DB.byId('Shipments',shipmentId);
    if(existingShipment) {
      let savedMeta={};
      try { savedMeta=JSON.parse(String(existingShipment.route_json||'{}')); } catch(e) {}
      mnAssert_(savedMeta.request_hash===requestHash,
        'Idempotency key chuyến giao đã được dùng cho yêu cầu khác.');
      const savedItems=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===shipmentId);
      if(String(existingShipment.shipment_status)!=='PLANNED'){
        mnAssert_(savedItems.length===prepared.length &&
          prepared.every(row=>savedItems.some(item=>
            String(item.order_item_id)===String(row.order_item_id) &&
            Number(item.quantity_loaded)===Number(row.quantity_loaded))),
          'Chuyến đã rời PLANNED nhưng chi tiết không khớp; cần đối soát, không tự bổ sung.');
        return {success:true,recovered:true,shipmentId:existingShipment.shipment_id,
          shipmentCode:existingShipment.shipment_code,itemCount:savedItems.length,
          totalWeightKg:existingShipment.total_weight_kg,status:existingShipment.shipment_status};
      }
      prepared.forEach(row=>{
        const old=savedItems.find(item=>String(item.order_item_id)===String(row.order_item_id));
        if(old) mnAssert_(Number(old.quantity_loaded)===Number(row.quantity_loaded),
          'Dòng chuyến hiện có không khớp payload; dừng phục hồi.');
        else MN_DB.insertUnlocked_('ShipmentItems',row,principal.userId);
      });
      mnAssert_(MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===shipmentId).length===prepared.length,
        'Số dòng chuyến đã lưu không khớp payload.');
      mnDeliveryAppendEvent_(shipmentId+':CREATED',shipmentId,'','CREATED',
        {request_hash:requestHash,shipment_code:shipmentCode,item_count:prepared.length,
          driver_user_id:driver.user_id,vehicle_id:vehicle.vehicle_id},
        principal.userId,'Recover planned shipment');
      const orderIds=new Set(prepared.map(row=>row.sales_order_id));
      orderIds.forEach(orderId=>{
        const order=MN_DB.byId('SalesOrders',orderId);
        const oldStatus=order.delivery_status;
        if(oldStatus!=='PLANNED'){
          MN_DB.updateUnlocked_('SalesOrders',orderId,{delivery_status:'PLANNED',
            updated_at:mnNow_(),updated_by:principal.userId},
            principal.userId,'Recover planned shipment '+shipmentCode);
        }
        mnDeliveryAppendOrderEvent_(orderId,orderId+':SHIPMENT_PLANNED:'+shipmentId,
          'SHIPMENT_PLANNED',{delivery_status:oldStatus},
          {delivery_status:'PLANNED',shipment_id:shipmentId},principal.userId,'Lập chuyến giao');
      });
      return {success:true,recovered:true,shipmentId,shipmentCode,
        itemCount:prepared.length,totalWeightKg:totalWeight,status:existingShipment.shipment_status};
    }
    const activeTrips=MN_DB.all('Shipments').filter(row=>
      (String(row.shipment_status)==='PLANNED' ||
        (['IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status)))) &&
      (String(row.driver_user_id)===String(driver.user_id)||String(row.vehicle_id)===String(vehicle.vehicle_id))
    );
    mnAssert_(!activeTrips.length,'Tài xế hoặc phương tiện đang có chuyến chưa hoàn tất.');
    prepared.forEach(row=>{
      const orderItem=MN_DB.byId('SalesOrderItems',row.order_item_id);
      const remaining=Number(orderItem.quantity_confirmed)-Number(orderItem.quantity_delivered||0)-Number(orderItem.quantity_returned||0);
      const alreadyLoaded=MN_DB.all('ShipmentItems').filter(item=>String(item.order_item_id)===String(row.order_item_id))
        .reduce((sum,item)=>{
          const trip=MN_DB.byId('Shipments',item.shipment_id);
          return sum+(['PLANNED','IN_TRANSIT','PARTIAL'].includes(String(trip&&trip.shipment_status))?Number(item.quantity_loaded):0);
        },0);
      mnAssert_(Number(row.quantity_loaded)<=remaining-alreadyLoaded,
        'Số lượng xếp vượt phần còn lại do có chuyến khác vừa được lập.');
    });
    const shipment=MN_DB.insertUnlocked_('Shipments',{
      shipment_id:shipmentId,shipment_code:shipmentCode,
      warehouse_id:warehouse.warehouse_id,vehicle_id:vehicle.vehicle_id,
      driver_user_id:driver.user_id,
      planned_departure_at:input.planned_departure_at||'',
      actual_departure_at:'',planned_return_at:input.planned_return_at||'',
      actual_return_at:'',total_weight_kg:totalWeight,
      route_json:JSON.stringify({request_hash:requestHash,route:route?JSON.parse(route):null}),shipment_status:'PLANNED',
      gps_share_started_at:'',gps_share_ended_at:'',created_by:principal.userId
    },principal.userId).data;
    if (prepared.length) {
      MN_DB.batchInsertUnlocked_('ShipmentItems',prepared,principal.userId);
    }
    mnDeliveryAppendEvent_(shipmentId+':CREATED',shipmentId,'','CREATED',
      {request_hash:requestHash,shipment_code:shipmentCode,item_count:prepared.length,
        driver_user_id:driver.user_id,vehicle_id:vehicle.vehicle_id},
      principal.userId,'Create shipment');
    const orders=new Set(prepared.map(row=>row.sales_order_id));
    orders.forEach(orderId=>{
      const order=MN_DB.byId('SalesOrders',orderId);
      const oldStatus=order.delivery_status;
      MN_DB.updateUnlocked_('SalesOrders',orderId,{
        delivery_status:'PLANNED',updated_at:mnNow_(),updated_by:principal.userId
      },principal.userId,'Shipment planned '+shipmentCode);
      mnDeliveryAppendOrderEvent_(orderId,orderId+':SHIPMENT_PLANNED:'+shipmentId,
        'SHIPMENT_PLANNED',{delivery_status:oldStatus},
        {delivery_status:'PLANNED',shipment_id:shipmentId},principal.userId,'Lập chuyến giao');
    });
    return {success:true,shipmentId:shipment.shipment_id,shipmentCode,
      itemCount:prepared.length,totalWeightKg:totalWeight,status:shipment.shipment_status};
  });
}

function mnDeliveryDispatchShipment_(shipmentId, principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.DISPATCH');
  mnAuthzRequireShipmentScope_(principal,shipmentId);
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN') ||
    mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được xuất chuyến.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAssert_(shipment,'Không tìm thấy chuyến giao.');
    if (shipment.shipment_status==='IN_TRANSIT') {
      const existingItems=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
      existingItems.forEach(item=>{
        if(['PLANNED','LOADED'].includes(String(item.delivery_status)))
          MN_DB.updateUnlocked_('ShipmentItems',item.shipment_item_id,{delivery_status:'IN_TRANSIT'},
            principal.userId,'Repair dispatched shipment item status');
      });
      mnDeliveryAppendEvent_(String(shipmentId)+':DISPATCHED',shipmentId,'',
        'DISPATCHED',{status:'IN_TRANSIT',item_count:existingItems.length},
        principal.userId,'Repair dispatch event');
      new Set(existingItems.map(row=>String(row.sales_order_id))).forEach(orderId=>{
        const order=MN_DB.byId('SalesOrders',orderId);
        if(order && ['PLANNED','NOT_SCHEDULED'].includes(String(order.delivery_status))){
          const old={delivery_status:order.delivery_status,fulfillment_status:order.fulfillment_status};
          MN_DB.updateUnlocked_('SalesOrders',orderId,{delivery_status:'IN_TRANSIT',
            fulfillment_status:'IN_TRANSIT',updated_at:mnNow_(),updated_by:principal.userId},
            principal.userId,'Repair dispatched order status');
          mnDeliveryAppendOrderEvent_(orderId,orderId+':SHIPMENT_DISPATCHED:'+shipmentId,
            'SHIPMENT_DISPATCHED',old,{delivery_status:'IN_TRANSIT',fulfillment_status:'IN_TRANSIT',shipment_id:shipmentId},
            principal.userId,'Repair dispatch order event');
        }
      });
      return {success:true,unchanged:true,shipmentId,status:'IN_TRANSIT'};
    }
    mnAssert_(shipment.shipment_status==='PLANNED','Chuyến không ở trạng thái PLANNED.');
    mnDeliveryDriver_(shipment.driver_user_id);
    mnAssert_(mnDeliveryActive_(MN_DB.byId('Vehicles',shipment.vehicle_id)),
      'Phương tiện không còn hoạt động.');
    mnAssert_(Number(shipment.total_weight_kg)<=Number((MN_DB.byId('Vehicles',shipment.vehicle_id)||{}).payload_capacity_kg),
      'Tải trọng phương tiện hiện tại không còn đáp ứng chuyến.');
    const items=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
    mnAssert_(items.length>0,'Chuyến chưa có hàng.');
    // Issue allocated physical stock before the truck departs. The inventory
    // helper is idempotent and repairs partial movement/allocation writes.
    items.forEach(item=>{
      mnInventoryIssueShipmentItemUnlocked_(shipment,item,principal.userId);
      if(String(item.delivery_status)!=='IN_TRANSIT')
        MN_DB.updateUnlocked_('ShipmentItems',item.shipment_item_id,{delivery_status:'IN_TRANSIT'},
          principal.userId,'Dispatch shipment item');
    });
    const now=mnNow_();
    MN_DB.updateUnlocked_('Shipments',shipmentId,{
      shipment_status:'IN_TRANSIT',actual_departure_at:shipment.actual_departure_at||now,
      gps_share_started_at:'',gps_share_ended_at:''
    },principal.userId,'Dispatch shipment');
    mnDeliveryAppendEvent_(String(shipmentId)+':DISPATCHED',shipmentId,'',
      'DISPATCHED',{status:'IN_TRANSIT',item_count:items.length},
      principal.userId,'Xuất kho và khởi hành chuyến giao');
    new Set(items.map(row=>String(row.sales_order_id))).forEach(orderId=>{
      const order=MN_DB.byId('SalesOrders',orderId);
      const old={delivery_status:order.delivery_status,fulfillment_status:order.fulfillment_status};
      MN_DB.updateUnlocked_('SalesOrders',orderId,{
        delivery_status:'IN_TRANSIT',fulfillment_status:'IN_TRANSIT',
        updated_at:now,updated_by:principal.userId
      },principal.userId,'Shipment departed');
      mnDeliveryAppendOrderEvent_(orderId,orderId+':SHIPMENT_DISPATCHED:'+shipmentId,
        'SHIPMENT_DISPATCHED',old,
        {delivery_status:'IN_TRANSIT',fulfillment_status:'IN_TRANSIT',shipment_id:shipmentId},
        principal.userId,'Xuất kho và khởi hành chuyến giao');
    });
    return {success:true,shipmentId,status:'IN_TRANSIT',itemCount:items.length,departureAt:now};
  });
}

/** Driver can update only their assigned shipment item and never beyond loaded qty. */
function mnDeliveryUpdateItem_(shipmentItemId, input, principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.UPDATE_DELIVERY');
  input=input||{};
  const item=MN_DB.byId('ShipmentItems',shipmentItemId);
  mnAssert_(item,'Không tìm thấy dòng chuyến giao.');
  const shipment=MN_DB.byId('Shipments',item.shipment_id);
  mnAssert_(shipment,'Không tìm thấy chuyến giao.');
  mnAuthzRequireShipmentScope_(principal,shipment.shipment_id);
  if (mnAuthzHasRole_(principal,'DRIVER'))
    mnAssert_(String(shipment.driver_user_id)===String(principal.userId),
      'Tài xế chỉ được cập nhật chuyến được phân công.');
  mnAssert_(['IN_TRANSIT','PARTIAL','FAILED','DELIVERED','RETURNED'].includes(String(shipment.shipment_status)),
    'Chuyến chưa khởi hành hoặc đã hủy.');
  const delivered=mnDeliveryQty_(input.quantity_delivered,'Số lượng giao thành công',true);
  const failed=mnDeliveryQty_(input.quantity_failed,'Số lượng giao thất bại',true);
  const returned=mnDeliveryQty_(input.quantity_returned,'Số lượng trả về',true);
  mnAssert_(delivered+failed<=Number(item.quantity_loaded),
    'Giao thành công và thất bại vượt số lượng đã xếp.');
  mnAssert_(returned<=failed,'Số lượng trả về kho không được vượt số lượng giao thất bại.');
  const note=String(input.notes||'');
  const outcomeHash=mnOrderHash_({
    shipment_item_id:shipmentItemId,quantity_delivered:delivered,
    quantity_failed:failed,quantity_returned:returned,notes:note
  });
  return MN_DB.withLock(()=>{
    const currentShipment=MN_DB.byId('Shipments',shipment.shipment_id);
    mnAssert_(currentShipment,'Không tìm thấy chuyến giao.');
    const currentEvent=MN_DB.byId('ShipmentEvents',String(shipmentItemId)+':OUTCOME:'+outcomeHash);
    mnAuthzRequireShipmentScope_(principal,shipment.shipment_id);
    if(mnAuthzHasRole_(principal,'DRIVER'))
      mnAssert_(String(currentShipment.driver_user_id)===String(principal.userId),
        'Tài xế không còn được phân công cho chuyến này.');
    mnAssert_((['IN_TRANSIT','PARTIAL','FAILED'].includes(String(currentShipment.shipment_status))) || !!currentEvent,
      'Chuyến đã đóng; không thể ghi kết quả mới.');
    const current=MN_DB.byId('ShipmentItems',shipmentItemId);
    mnAssert_(Number(current.quantity_delivered||0)<=delivered &&
      Number(current.quantity_failed||0)<=failed &&
      Number(current.quantity_returned||0)<=returned,
      'Không cho phép giảm số lượng giao/thất bại/trả đã ghi nhận; cần quy trình điều chỉnh riêng.');
    const returnDelta=returned-Number(current.quantity_returned||0);
    mnDeliveryAppendEvent_(String(shipmentItemId)+':OUTCOME:'+outcomeHash,
      shipment.shipment_id,shipmentItemId,'DELIVERY_OUTCOME',{
        quantity_delivered:delivered,quantity_failed:failed,
        quantity_returned:returned,notes:note
      },principal.userId,'Cập nhật kết quả giao hàng');
    if(returnDelta>0) mnInventoryReturnShipmentItemUnlocked_(shipment,current,returnDelta,
      mnOrderHash_({shipment_item_id:shipmentItemId,returned_total:returned}),principal.userId);

    const itemStatus=delivered>=Number(item.quantity_loaded)?'DELIVERED':
      (delivered+failed>=Number(item.quantity_loaded)
        ?(returned>=failed?(delivered>0?'PARTIAL':'RETURNED'):'FAILED')
        :(delivered>0||failed>0?'PARTIAL':'IN_TRANSIT'));
    MN_DB.updateUnlocked_('ShipmentItems',shipmentItemId,{
      quantity_delivered:delivered,quantity_failed:failed,
      quantity_returned:returned,delivery_status:itemStatus,notes:note
    },principal.userId,'Update delivery result');

    const orderItem=MN_DB.byId('SalesOrderItems',item.order_item_id);
    const deliveredAcrossShipments=MN_DB.all('ShipmentItems').filter(row=>
      String(row.order_item_id)===String(orderItem.order_item_id)
    ).reduce((sum,row)=>sum+Number(row.quantity_delivered||0),0);
    mnAssert_(deliveredAcrossShipments<=Number(orderItem.quantity_confirmed),
      'Tổng giao thành công vượt số lượng xác nhận của đơn.');
    const lineStatus=deliveredAcrossShipments>=Number(orderItem.quantity_confirmed)
      ?'DELIVERED':(deliveredAcrossShipments>0?'PARTIAL':
        (failed>0?'DELIVERY_FAILED':'CONFIRMED'));
    if(Number(orderItem.quantity_delivered||0)!==deliveredAcrossShipments ||
      String(orderItem.line_status)!==lineStatus){
      MN_DB.updateUnlocked_('SalesOrderItems',orderItem.order_item_id,{
        quantity_delivered:deliveredAcrossShipments,line_status:lineStatus
      },principal.userId,'Aggregate delivered quantity across shipments');
    }

    const shipmentItems=MN_DB.all('ShipmentItems').filter(row=>
      String(row.shipment_id)===String(shipment.shipment_id));
    const allOutcomeComplete=shipmentItems.every(row=>
      Number(row.quantity_delivered)+Number(row.quantity_failed)>=Number(row.quantity_loaded));
    const allReturned=shipmentItems.every(row=>
      Number(row.quantity_returned)>=Number(row.quantity_failed));
    const allDelivered=shipmentItems.every(row=>
      Number(row.quantity_delivered)>=Number(row.quantity_loaded));
    const anyDone=shipmentItems.some(row=>
      Number(row.quantity_delivered)>0||Number(row.quantity_failed)>0);
    const nextShipmentStatus=allDelivered?'DELIVERED':
      (allOutcomeComplete?(allReturned?
        (shipmentItems.some(row=>Number(row.quantity_delivered)>0)?'PARTIAL':'RETURNED'):'FAILED')
        :(anyDone?'PARTIAL':'IN_TRANSIT'));
    const closeGps=allOutcomeComplete&&allReturned;
    const oldShipmentStatus=shipment.shipment_status;
    if(oldShipmentStatus!==nextShipmentStatus || (closeGps&&!shipment.gps_share_ended_at)){
      const now=mnNow_();
      MN_DB.updateUnlocked_('Shipments',shipment.shipment_id,{
        shipment_status:nextShipmentStatus,
        actual_return_at:closeGps?(shipment.actual_return_at||now):shipment.actual_return_at,
        gps_share_ended_at:closeGps?(shipment.gps_share_ended_at||now):shipment.gps_share_ended_at
      },principal.userId,'Refresh shipment status from delivery results');
      mnDeliveryAppendEvent_(String(shipment.shipment_id)+':STATUS:'+outcomeHash,
        shipment.shipment_id,'','STATUS_CHANGED',
        {old_status:oldShipmentStatus,new_status:nextShipmentStatus,gps_closed:closeGps},
        principal.userId,'Refresh shipment status',
        {shipment_status:oldShipmentStatus},{shipment_status:nextShipmentStatus});
    }

    const orderItems=MN_DB.all('SalesOrderItems').filter(row=>
      String(row.sales_order_id)===String(item.sales_order_id));
    const orderShipments=MN_DB.all('ShipmentItems').filter(row=>
      String(row.sales_order_id)===String(item.sales_order_id));
    const totalConfirmed=orderItems.reduce((sum,row)=>sum+Number(row.quantity_confirmed),0);
    const totalDelivered=orderItems.reduce((sum,row)=>sum+Number(row.quantity_delivered||0),0);
    const pendingFailure=orderShipments.some(row=>
      Number(row.quantity_failed)>Number(row.quantity_returned));
    const anyFailure=orderShipments.some(row=>Number(row.quantity_failed)>0);
    const activeShipmentItems=orderShipments.filter(row=>{
      const parent=MN_DB.byId('Shipments',row.shipment_id);
      return parent && ['PLANNED','IN_TRANSIT','PARTIAL','FAILED'].includes(String(parent.shipment_status)) &&
        Number(row.quantity_loaded)-Number(row.quantity_delivered||0)-Number(row.quantity_returned||0)>0;
    });
    let orderDeliveryStatus='NOT_SCHEDULED';
    if(totalConfirmed>0&&totalDelivered>=totalConfirmed)orderDeliveryStatus='DELIVERED';
    else if(totalDelivered>0)orderDeliveryStatus='PARTIAL';
    else if(pendingFailure)orderDeliveryStatus='FAILED';
    else if(activeShipmentItems.some(row=>['IN_TRANSIT','PARTIAL','FAILED'].includes(
      String((MN_DB.byId('Shipments',row.shipment_id)||{}).shipment_status))))orderDeliveryStatus='IN_TRANSIT';
    else if(activeShipmentItems.length)orderDeliveryStatus='PLANNED';
    else if(anyFailure)orderDeliveryStatus='FAILED';
    const order=MN_DB.byId('SalesOrders',item.sales_order_id);
    const oldOrder={delivery_status:order.delivery_status,fulfillment_status:order.fulfillment_status};
    let orderFulfillmentStatus=String(order.fulfillment_status||'');
    if(orderDeliveryStatus==='DELIVERED')orderFulfillmentStatus='DELIVERED';
    else if(pendingFailure)orderFulfillmentStatus='DELIVERY_EXCEPTION';
    else if(totalDelivered>0)orderFulfillmentStatus='PARTIALLY_DELIVERED';
    else if(orderDeliveryStatus==='FAILED'){
      // Set delivery_status first so Inventory recomputes against reopened stock
      // allocations after failed goods have been returned to the warehouse.
      if(String(order.delivery_status)!=='FAILED'){
        MN_DB.updateUnlocked_('SalesOrders',item.sales_order_id,{
          delivery_status:'FAILED',updated_at:mnNow_(),updated_by:principal.userId
        },principal.userId,'Mark delivery attempt failed');
      }
      orderFulfillmentStatus=mnInventoryRefreshOrderFulfillment_(item.sales_order_id,principal.userId);
    }
    if(oldOrder.delivery_status!==orderDeliveryStatus ||
      oldOrder.fulfillment_status!==orderFulfillmentStatus){
      const nextOrder={delivery_status:orderDeliveryStatus,fulfillment_status:orderFulfillmentStatus};
      MN_DB.updateUnlocked_('SalesOrders',item.sales_order_id,{
        delivery_status:orderDeliveryStatus,fulfillment_status:orderFulfillmentStatus,
        updated_at:mnNow_(),updated_by:principal.userId
      },principal.userId,'Refresh order delivery status');
      mnDeliveryAppendOrderEvent_(item.sales_order_id,
        item.sales_order_id+':DELIVERY_STATUS:'+outcomeHash,
        'DELIVERY_STATUS_CHANGED',oldOrder,nextOrder,principal.userId,
        'Refresh order delivery status from shipment result');
    }
    return {success:true,shipmentItemId:shipmentItemId,
      deliveryStatus:itemStatus,shipmentStatus:nextShipmentStatus,
      quantityDelivered:delivered,quantityFailed:failed,quantityReturned:returned,
      orderDeliveryStatus:orderDeliveryStatus};
  });
}

function mnDeliveryAddProof_(input, principal) {
  mnDeliveryRequire_(principal,'DELIVERY_PROOF.CREATE');
  input=input||{};
  const item=MN_DB.byId('ShipmentItems',mnCatalogText_(input.shipment_item_id,'dòng chuyến giao'));
  mnAssert_(item,'Không tìm thấy dòng chuyến giao.');
  const shipment=MN_DB.byId('Shipments',item.shipment_id);
  mnAuthzRequireShipmentScope_(principal,shipment.shipment_id);
  if(mnAuthzHasRole_(principal,'DRIVER'))
    mnAssert_(String(shipment.driver_user_id)===String(principal.userId),
      'Tài xế chỉ được tải bằng chứng cho chuyến được phân công.');
  mnAssert_(String(shipment.shipment_status)!=='CANCELLED','Không tạo bằng chứng cho chuyến đã hủy.');
  const type=mnCatalogText_(input.proof_type,'loại bằng chứng').toUpperCase();
  mnAssert_(['PHOTO','SIGNATURE','GPS','CASH_CONFIRMATION','CREDIT_ACKNOWLEDGEMENT'].includes(type),
    'Loại bằng chứng không hợp lệ.');
  const fileId=String(input.file_id||'');
  if(['PHOTO','SIGNATURE'].includes(type))mnAssert_(fileId,'Ảnh/chữ ký phải có file_id.');
  if(fileId)mnAssert_(MN_DB.byId('Files',fileId),'Không tìm thấy tệp bằng chứng.');
  const lat=input.latitude==null||input.latitude===''?'':Number(input.latitude);
  const lng=input.longitude==null||input.longitude===''?'':Number(input.longitude);
  if(lat!=='')mnAssert_(Number.isFinite(lat)&&lat>=-90&&lat<=90,'Latitude không hợp lệ.');
  if(lng!=='')mnAssert_(Number.isFinite(lng)&&lng>=-180&&lng<=180,'Longitude không hợp lệ.');
  mnAssert_((lat===''&&lng==='')||(lat!==''&&lng!==''),'Latitude/longitude phải đi cùng nhau.');
  if(type==='GPS')mnAssert_(lat!==''&&lng!=='','Bằng chứng GPS phải có tọa độ.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const payload={
    shipment_item_id:item.shipment_item_id,proof_type:type,file_id:fileId,
    latitude:lat,longitude:lng,
    customer_confirmed_by:String(input.customer_confirmed_by||''),
    note:String(input.note||'')
  };
  const proofId='PRF-'+mnOrderHash_({key_hash:mnOrderHash_(key),payload:payload})
    .slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const currentShipment=MN_DB.byId('Shipments',shipment.shipment_id);
    mnAssert_(String(currentShipment.shipment_status)!=='CANCELLED',
      'Không tạo bằng chứng cho chuyến đã hủy.');
    if(mnAuthzHasRole_(principal,'DRIVER'))
      mnAssert_(String(currentShipment.driver_user_id)===String(principal.userId),
        'Tài xế không còn được phân công cho chuyến này.');
    const existing=MN_DB.byId('DeliveryProofs',proofId);
    if(existing){
      mnAssert_(String(existing.shipment_item_id)===String(item.shipment_item_id) &&
        String(existing.proof_type)===type && String(existing.file_id||'')===fileId &&
        String(existing.note||'')===payload.note,
        'Proof idempotent đã tồn tại nhưng payload không khớp.');
      return {success:true,recovered:true,proofId:proofId};
    }
    MN_DB.insertUnlocked_('DeliveryProofs',{
      proof_id:proofId,shipment_item_id:item.shipment_item_id,proof_type:type,
      file_id:fileId,latitude:lat,longitude:lng,
      captured_at:mnNow_(),captured_by:principal.userId,
      customer_confirmed_by:payload.customer_confirmed_by,note:payload.note
    },principal.userId);
    mnDeliveryAppendEvent_(String(shipment.shipment_id)+':PROOF:'+proofId,
      shipment.shipment_id,item.shipment_item_id,'PROOF_CAPTURED',
      {proof_id:proofId,proof_type:type,file_id:fileId},
      principal.userId,'Capture delivery proof');
    return {success:true,proofId:proofId};
  });
}

function mnDeliveryRecordDriverLocation_(input, principal) {
  mnDeliveryRequire_(principal,'DRIVER_GPS.WRITE_ASSIGNED');
  mnAssert_(mnAuthzHasRole_(principal,'DRIVER'),'Chỉ tài xế được ghi nhận GPS.');
  input=input||{};
  const shipmentId=mnCatalogText_(input.shipment_id,'chuyến giao');
  const latitude=Number(input.latitude),longitude=Number(input.longitude);
  const accuracy=input.accuracy_m==null||input.accuracy_m===''?'':Number(input.accuracy_m);
  mnAssert_(Number.isFinite(latitude)&&latitude>=-90&&latitude<=90,'Latitude không hợp lệ.');
  mnAssert_(Number.isFinite(longitude)&&longitude>=-180&&longitude<=180,'Longitude không hợp lệ.');
  if(accuracy!=='')mnAssert_(Number.isFinite(accuracy)&&accuracy>=0,'Độ chính xác GPS không hợp lệ.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAssert_(shipment&&String(shipment.driver_user_id)===String(principal.userId),
      'Chỉ được ghi GPS cho chuyến được phân công.');
    mnAuthzRequireShipmentScope_(principal,shipmentId);
    mnAssert_(['IN_TRANSIT','PARTIAL','FAILED'].includes(String(shipment.shipment_status)) &&
      !!shipment.gps_share_started_at && !shipment.gps_share_ended_at,
      'GPS chỉ được ghi trong cửa sổ chia sẻ của chuyến đang hoạt động.');
    const previous=MN_DB.all('DriverLocationLogs').filter(row=>
      String(row.shipment_id)===String(shipmentId)&&String(row.driver_user_id)===String(principal.userId)
    ).sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at))[0];
    if(previous){
      const elapsed=Date.now()-Date.parse(previous.recorded_at);
      mnAssert_(Number.isFinite(elapsed)&&elapsed>=10000,'Vị trí vừa được ghi nhận; vui lòng đợi ít nhất 10 giây.');
    }
    const row=MN_DB.insertUnlocked_('DriverLocationLogs',{
      location_log_id:mnId_(),shipment_id:shipment.shipment_id,
      driver_user_id:principal.userId,latitude:latitude,longitude:longitude,
      accuracy_m:accuracy,recorded_at:mnNow_()
    },principal.userId).data;
    return {success:true,locationLogId:row.location_log_id,recordedAt:row.recorded_at};
  });
}

function mnDeliveryAssignDriver_(shipmentId,driverUserId,vehicleId,reason,principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.ASSIGN_DRIVER');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được phân công tài xế.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do phân công.');
  const driver=mnDeliveryDriver_(driverUserId);
  const vehicle=MN_DB.byId('Vehicles',vehicleId);
  mnAssert_(mnDeliveryActive_(vehicle),'Phương tiện không hoạt động.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    if(shipment&&String(shipment.shipment_status)==='CANCELLED')
      return {success:true,unchanged:true,shipmentId:shipmentId,status:'CANCELLED'};
    mnAssert_(shipment&&String(shipment.shipment_status)==='PLANNED',
      'Chỉ được đổi tài xế/phương tiện khi chuyến còn PLANNED.');
    mnAssert_(Number(shipment.total_weight_kg)<=Number(vehicle.payload_capacity_kg),
      'Phương tiện mới không đủ tải trọng.');
    const otherTrips=MN_DB.all('Shipments').filter(row=>
      String(row.shipment_id)!==String(shipmentId) &&
      (String(row.shipment_status)==='PLANNED' ||
        (['IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status)) && !row.gps_share_ended_at)) &&
      (String(row.driver_user_id)===String(driver.user_id) ||
       String(row.vehicle_id)===String(vehicle.vehicle_id))
    );
    mnAssert_(!otherTrips.length,'Tài xế hoặc phương tiện đang có chuyến chưa hoàn tất.');
    const old={driver_user_id:shipment.driver_user_id,vehicle_id:shipment.vehicle_id};
    const next={driver_user_id:driver.user_id,vehicle_id:vehicle.vehicle_id};
    if(old.driver_user_id===next.driver_user_id&&old.vehicle_id===next.vehicle_id)
      return {success:true,unchanged:true,shipmentId:shipmentId};
    MN_DB.updateUnlocked_('Shipments',shipmentId,next,principal.userId,String(reason).trim());
    const suffix=mnOrderHash_(next).slice(0,20);
    mnDeliveryAppendEvent_(String(shipmentId)+':ASSIGNED:'+suffix,shipmentId,'',
      'ASSIGNED',{old:old,new:next},principal.userId,String(reason).trim(),old,next);
    return {success:true,shipmentId:shipmentId,driverUserId:driver.user_id,vehicleId:vehicle.vehicle_id};
  });
}

function mnDeliverySetVehicleStatus_(vehicleId,status,reason,principal) {
  mnDeliveryRequire_(principal,'WAREHOUSE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được đổi trạng thái phương tiện.');
  mnAssert_(['ACTIVE','INACTIVE','MAINTENANCE'].includes(String(status)),
    'Trạng thái phương tiện không hợp lệ.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do.');
  const vehicle=MN_DB.byId('Vehicles',vehicleId);
  mnAssert_(vehicle,'Không tìm thấy phương tiện.');
  if(status!=='ACTIVE'){
    const active=MN_DB.all('Shipments').some(row=>
      String(row.vehicle_id)===String(vehicleId) &&
      (String(row.shipment_status)==='PLANNED' ||
        (['IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status)) && !row.gps_share_ended_at))
    );
    mnAssert_(!active,'Phương tiện còn chuyến giao đang mở.');
  }
  return MN_DB.update('Vehicles',vehicleId,{status:String(status)},principal.userId,String(reason).trim());
}

function mnDeliveryRefreshOrderAfterShipment_(orderId,eventSuffix,reason,actorId) {
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng.');
  const orderItems=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
  const totalConfirmed=orderItems.reduce((sum,row)=>sum+Number(row.quantity_confirmed),0);
  const totalDelivered=orderItems.reduce((sum,row)=>sum+Number(row.quantity_delivered||0),0);
  const shipments=MN_DB.all('Shipments');
  const byId={};shipments.forEach(row=>byId[String(row.shipment_id)]=row);
  const items=MN_DB.all('ShipmentItems').filter(row=>String(row.sales_order_id)===String(orderId));
  const active=items.filter(row=>{
    const parent=byId[String(row.shipment_id)];
    return parent&&['PLANNED','IN_TRANSIT','PARTIAL','FAILED'].includes(String(parent.shipment_status)) &&
      Number(row.quantity_loaded)-Number(row.quantity_delivered||0)-Number(row.quantity_returned||0)>0;
  });
  const pendingFailure=items.some(row=>Number(row.quantity_failed)>Number(row.quantity_returned));
  const anyFailure=items.some(row=>Number(row.quantity_failed)>0);
  let deliveryStatus='NOT_SCHEDULED';
  if(totalConfirmed>0&&totalDelivered>=totalConfirmed)deliveryStatus='DELIVERED';
  else if(totalDelivered>0)deliveryStatus='PARTIAL';
  else if(pendingFailure)deliveryStatus='FAILED';
  else if(active.some(row=>String(byId[String(row.shipment_id)].shipment_status)==='IN_TRANSIT' ||
    ['PARTIAL','FAILED'].includes(String(byId[String(row.shipment_id)].shipment_status))))deliveryStatus='IN_TRANSIT';
  else if(active.length)deliveryStatus='PLANNED';
  else if(anyFailure)deliveryStatus='FAILED';
  let fulfillmentStatus=order.fulfillment_status;
  if(deliveryStatus==='DELIVERED')fulfillmentStatus='DELIVERED';
  else if(pendingFailure)fulfillmentStatus='DELIVERY_EXCEPTION';
  else if(totalDelivered>0)fulfillmentStatus='PARTIALLY_DELIVERED';
  else if(deliveryStatus==='IN_TRANSIT')fulfillmentStatus='IN_TRANSIT';
  const old={delivery_status:order.delivery_status,fulfillment_status:order.fulfillment_status};
  if(deliveryStatus==='FAILED'&&!pendingFailure){
    if(String(order.delivery_status)!=='FAILED'){
      MN_DB.updateUnlocked_('SalesOrders',orderId,{delivery_status:'FAILED'},actorId,reason);
    }
    fulfillmentStatus=mnInventoryRefreshOrderFulfillment_(orderId,actorId);
  }
  const next={delivery_status:deliveryStatus,fulfillment_status:fulfillmentStatus};
  if(old.delivery_status!==next.delivery_status||old.fulfillment_status!==next.fulfillment_status){
    MN_DB.updateUnlocked_('SalesOrders',orderId,{
      delivery_status:deliveryStatus,fulfillment_status:fulfillmentStatus,
      updated_at:mnNow_(),updated_by:actorId
    },actorId,reason);
    mnDeliveryAppendOrderEvent_(orderId,orderId+':DELIVERY_STATUS:'+String(eventSuffix),
      'DELIVERY_STATUS_CHANGED',old,next,actorId,reason);
  }
  return next;
}

function mnDeliveryCancelShipment_(shipmentId,reason,principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.PLAN');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được hủy chuyến.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do hủy chuyến.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    if(shipment&&String(shipment.shipment_status)==='CANCELLED')
      return {success:true,unchanged:true,shipmentId:shipmentId,status:'CANCELLED'};
    mnAssert_(shipment&&String(shipment.shipment_status)==='PLANNED',
      'Chỉ được hủy chuyến chưa xuất kho.');
    const items=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
    mnAssert_(!MN_DB.all('StockMovements').some(row=>
      String(row.reference_type)==='SHIPMENT_ITEM' &&
      items.some(item=>String(item.shipment_item_id)===String(row.reference_id))
    ),'Chuyến đã xuất kho; phải xử lý hoàn hàng thay vì hủy.');
    MN_DB.updateUnlocked_('Shipments',shipmentId,{
      shipment_status:'CANCELLED',gps_share_ended_at:''
    },principal.userId,String(reason).trim());
    if (items.length) {
      MN_DB.batchUpdateUnlocked_('ShipmentItems',items.map(item=>({
        id:item.shipment_item_id,
        changes:{delivery_status:'CANCELLED'}
      })),principal.userId,'Cancel planned shipment item');
    }
    mnDeliveryAppendEvent_(String(shipmentId)+':CANCELLED',shipmentId,'',
      'CANCELLED',{reason:String(reason).trim()},principal.userId,String(reason).trim());
    const orderIds=Array.from(new Set(items.map(row=>String(row.sales_order_id))));
    const orderStatuses=orderIds.map(orderId=>({
      orderId:orderId,status:mnDeliveryRefreshOrderAfterShipment_(orderId,
        String(shipmentId)+':CANCEL',String(reason).trim(),principal.userId)
    }));
    return {success:true,shipmentId:shipmentId,status:'CANCELLED',orders:orderStatuses};
  });
}

function mnDeliveryCloseShipment_(shipmentId,reason,principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.UPDATE_DELIVERY');
  mnAuthzRequireShipmentScope_(principal,shipmentId);
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do đóng chuyến.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAuthzRequireShipmentScope_(principal,shipmentId);
    if(shipment&&['DELIVERED','PARTIAL','RETURNED'].includes(String(shipment.shipment_status)) && shipment.gps_share_ended_at)
      return {success:true,unchanged:true,shipmentId:shipmentId,status:shipment.shipment_status};
    mnAssert_(shipment&&['IN_TRANSIT','PARTIAL','FAILED'].includes(String(shipment.shipment_status)),
      'Chuyến không ở trạng thái có thể đóng.');
    const items=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
    mnAssert_(items.length>0,'Chuyến không có dòng hàng.');
    mnAssert_(items.every(row=>
      Number(row.quantity_delivered)+Number(row.quantity_failed)>=Number(row.quantity_loaded) &&
      Number(row.quantity_returned)>=Number(row.quantity_failed)
    ),'Chưa hoàn tất giao/thất bại hoặc chưa trả đủ hàng thất bại về kho.');
    const allDelivered=items.every(row=>Number(row.quantity_delivered)>=Number(row.quantity_loaded));
    const anyDelivered=items.some(row=>Number(row.quantity_delivered)>0);
    const status=allDelivered?'DELIVERED':(anyDelivered?'PARTIAL':'RETURNED');
    const now=mnNow_();
    MN_DB.updateUnlocked_('Shipments',shipmentId,{
      shipment_status:status,actual_return_at:shipment.actual_return_at||now,
      gps_share_ended_at:shipment.gps_share_ended_at||now
    },principal.userId,String(reason).trim());
    mnDeliveryAppendEvent_(String(shipmentId)+':CLOSED',shipmentId,'',
      'CLOSED',{status:status},principal.userId,String(reason).trim(),
      {shipment_status:shipment.shipment_status},{shipment_status:status});
    const orderIds=Array.from(new Set(items.map(row=>String(row.sales_order_id))));
    const orders=orderIds.map(orderId=>({
      orderId:orderId,status:mnDeliveryRefreshOrderAfterShipment_(orderId,
        String(shipmentId)+':CLOSE',String(reason).trim(),principal.userId)
    }));
    return {success:true,shipmentId:shipmentId,status:status,gpsShareEndedAt:now,orders:orders};
  });
}


function mnDeliveryListMyShipments_(principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.READ');
  mnAssert_(mnAuthzHasRole_(principal,'DRIVER'),'Danh sách này chỉ dành cho tài xế.');
  const items=MN_DB.all('Shipments').filter(row=>
    String(row.driver_user_id)===String(principal.userId) &&
    (String(row.shipment_status)==='PLANNED' ||
      (['IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status)) && !row.gps_share_ended_at))
  );
  return {success:true,items:items};
}

function mnDeliveryGetShipment_(shipmentId, principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.READ');
  mnAuthzRequireShipmentScope_(principal,shipmentId);
  const shipment=MN_DB.byId('Shipments',shipmentId);
  mnAssert_(shipment,'Không tìm thấy chuyến giao.');
  const rawItems=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
  if(mnAuthzHasRole_(principal,'DRIVER'))
    mnAssert_(String(shipment.driver_user_id)===String(principal.userId),
      'Tài xế chỉ được xem chuyến được phân công.');
  const orderCodeById={};
  const items=rawItems.map(row=>{
    const oi=MN_DB.byId('SalesOrderItems',row.order_item_id)||{};
    const sid=String(row.sales_order_id||'');
    if(sid && orderCodeById[sid]===undefined){
      const o=MN_DB.byId('SalesOrders',sid);
      orderCodeById[sid]=o?String(o.order_code||''):'';
    }
    const pr=oi.product_id?(MN_DB.byId('Products',oi.product_id)||{}):{};
    return Object.assign({},row,{
      orderCode:orderCodeById[sid]||'',
      productId:oi.product_id||'',
      sku:oi.sku_snapshot||pr.sku||'',
      productName:oi.product_name_snapshot||pr.product_name||'',
      unit:oi.unit_snapshot||'',
      weightGram:pr.weight_gram===''||pr.weight_gram==null?'':Number(pr.weight_gram)
    });
  });
  const itemIds=new Set(items.map(row=>String(row.shipment_item_id)));
  const orderIds=[...new Set(items.map(row=>String(row.sales_order_id)))];
  const orders=orderIds.map(orderId=>{
    const order=MN_DB.byId('SalesOrders',orderId);
    if(!order) return null;
    let recipient={};
    try { recipient=JSON.parse(String(order.recipient_snapshot_json||'{}')); } catch(e) {}
    return {
      sales_order_id:order.sales_order_id,order_code:order.order_code,
      requested_delivery_at:order.requested_delivery_at,
      delivery_status:order.delivery_status,customer_note:order.customer_note,
      recipient:{
        recipient_name:recipient.recipient_name||'',
        recipient_phone:recipient.recipient_phone||'',
        province:recipient.province||'',district:recipient.district||'',
        ward:recipient.ward||'',address_line:recipient.address_line||'',
        access_instructions:recipient.access_instructions||'',
        truck_access:recipient.truck_access||'',
        parking_notes:recipient.parking_notes||'',
        delivery_time_note:recipient.delivery_time_note||'',
        fragile_handling_note:recipient.fragile_handling_note||''
      }
    };
  }).filter(Boolean);
  const latestLocations=MN_DB.all('DriverLocationLogs').filter(row=>String(row.shipment_id)===String(shipmentId))
    .sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at)).slice(0,50)
    .map(row=>({latitude:row.latitude,longitude:row.longitude,accuracy_m:row.accuracy_m,recorded_at:row.recorded_at}));
  const filesById={};
  MN_DB.all('Files').forEach(f=>{filesById[String(f.file_id)]=f;});
  const usersById={};
  MN_DB.all('Users').forEach(u=>{usersById[String(u.user_id)]=u;});
  const proofs=MN_DB.all('DeliveryProofs').filter(row=>itemIds.has(String(row.shipment_item_id))).map(pr=>{
    const f=pr.file_id?(filesById[String(pr.file_id)]||{}):{};
    const u=pr.captured_by?(usersById[String(pr.captured_by)]||{}):{};
    return Object.assign({},pr,{
      fileUrl:f.file_url||(f.storage_file_id?'https://drive.google.com/uc?id='+encodeURIComponent(f.storage_file_id):(pr.file_id?'https://drive.google.com/uc?id='+encodeURIComponent(pr.file_id):'')),
      fileName:f.file_name||'',
      capturedByName:u.full_name||u.username||''
    });
  });
  return {success:true,shipment:shipment,items:items,orders:orders,
    proofs:proofs,
    events:MN_DB.all('ShipmentEvents').filter(row=>String(row.shipment_id)===String(shipmentId)),
    latestLocations:latestLocations};
}


/** Driver explicitly opens a GPS sharing window after starting the delivery shift. */
function mnDeliveryStartGpsShare_(shipmentId,principal) {
  mnDeliveryRequire_(principal,'DRIVER_GPS.WRITE_ASSIGNED');
  mnAssert_(mnAuthzHasRole_(principal,'DRIVER'),'Chỉ tài xế được bắt đầu chia sẻ GPS.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAssert_(shipment&&String(shipment.driver_user_id)===String(principal.userId),
      'Chỉ được bắt đầu GPS cho chuyến được phân công.');
    mnAuthzRequireShipmentScope_(principal,shipmentId);
    mnAssert_(['IN_TRANSIT','PARTIAL','FAILED'].includes(String(shipment.shipment_status)),
      'Chỉ bắt đầu chia sẻ GPS khi chuyến đã được xuất phát.');
    if(shipment.gps_share_started_at&&!shipment.gps_share_ended_at)
      return {success:true,unchanged:true,shipmentId,gpsSharing:true,startedAt:shipment.gps_share_started_at};
    const now=mnNow_();
    MN_DB.updateUnlocked_('Shipments',shipmentId,{gps_share_started_at:now,gps_share_ended_at:''},
      principal.userId,'Driver started GPS sharing');
    const suffix=mnOrderHash_({shipmentId,startedAt:now}).slice(0,16);
    mnDeliveryAppendEvent_(String(shipmentId)+':GPS_STARTED:'+suffix,shipmentId,'',
      'GPS_SHARE_STARTED',{startedAt:now},principal.userId,'Tài xế bắt đầu ca chia sẻ vị trí');
    return {success:true,shipmentId,gpsSharing:true,startedAt:now};
  });
}

/** Driver closes only the GPS window; the delivery trip remains operational. */
function mnDeliveryStopGpsShare_(shipmentId,principal) {
  mnDeliveryRequire_(principal,'DRIVER_GPS.WRITE_ASSIGNED');
  mnAssert_(mnAuthzHasRole_(principal,'DRIVER'),'Chỉ tài xế được kết thúc chia sẻ GPS.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAssert_(shipment&&String(shipment.driver_user_id)===String(principal.userId),
      'Chỉ được kết thúc GPS cho chuyến được phân công.');
    mnAuthzRequireShipmentScope_(principal,shipmentId);
    mnAssert_(shipment.gps_share_started_at&&!shipment.gps_share_ended_at,
      'Chuyến hiện không có phiên chia sẻ GPS đang hoạt động.');
    const now=mnNow_();
    MN_DB.updateUnlocked_('Shipments',shipmentId,{gps_share_ended_at:now},
      principal.userId,'Driver stopped GPS sharing');
    const suffix=mnOrderHash_({shipmentId,endedAt:now}).slice(0,16);
    mnDeliveryAppendEvent_(String(shipmentId)+':GPS_STOPPED:'+suffix,shipmentId,'',
      'GPS_SHARE_STOPPED',{endedAt:now},principal.userId,'Tài xế kết thúc ca chia sẻ vị trí');
    return {success:true,shipmentId,gpsSharing:false,endedAt:now};
  });
}



/** Internal dispatcher view of active shipments; never available to customers or drivers. */
/**
 * Safe dispatch planning data for Admin/Warehouse. Only returns active
 * resources and order lines with unissued physical allocations at each warehouse.
 */
function mnDeliveryGetPlanningBoard_(principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.PLAN');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được lập chuyến.');
  const warehouses=MN_DB.all('Warehouses').filter(x=>String(x.status)==='ACTIVE')
    .map(x=>({warehouseId:x.warehouse_id,warehouseCode:x.warehouse_code,warehouseName:x.warehouse_name||x.warehouse_code}));
  const vehicles=MN_DB.all('Vehicles').filter(x=>String(x.status)==='ACTIVE')
    .map(x=>({vehicleId:x.vehicle_id,vehicleCode:x.vehicle_code,licensePlate:x.license_plate||'',
      vehicleType:x.vehicle_type,payloadCapacityKg:Number(x.payload_capacity_kg),
      volumeCapacityM3:x.volume_capacity_m3===''?'':Number(x.volume_capacity_m3)}));
  const driverRoleIds=new Set(MN_DB.all('Roles').filter(x=>String(x.role_code)==='DRIVER'&&String(x.status)==='ACTIVE')
    .map(x=>String(x.role_id)));
  const driverIds=new Set(MN_DB.all('UserRoles').filter(x=>driverRoleIds.has(String(x.role_id))&&
    String(x.status)==='ACTIVE'&&!x.revoked_at).map(x=>String(x.user_id)));
  const drivers=MN_DB.all('Users').filter(x=>driverIds.has(String(x.user_id))&&
    String(x.status)==='ACTIVE'&&['STAFF','ADMIN'].includes(String(x.user_type)))
    .map(x=>({userId:x.user_id,fullName:x.full_name,phone:x.phone||''}));
  const planned=MN_DB.all('ShipmentItems').filter(x=>{
    const sh=MN_DB.byId('Shipments',x.shipment_id);
    return sh&&String(sh.shipment_status)==='PLANNED';
  });
  const allocations=MN_DB.all('Allocations');
  const orders=MN_DB.all('SalesOrders');
  const customers=MN_DB.all('Customers');
  const lines=[];
  warehouses.forEach(wh=>{
    MN_DB.all('SalesOrderItems').forEach(item=>{
      const order=orders.find(x=>String(x.sales_order_id)===String(item.sales_order_id));
      if(!order||!['CONFIRMED','ALLOCATED','PARTIALLY_ALLOCATED','PARTIALLY_DELIVERED','IN_TRANSIT','DELIVERY_EXCEPTION'].includes(String(order.fulfillment_status))) return;
      const remaining=Math.max(0,Number(item.quantity_confirmed||0)-Number(item.quantity_delivered||0)-Number(item.quantity_returned||0));
      if(!remaining) return;
      let allocated=0;
      allocations.filter(a=>String(a.order_item_id)===String(item.order_item_id)).forEach(a=>{
        const receiptItem=MN_DB.byId('StockReceiptItems',a.receipt_item_id);
        const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
        if(receipt&&String(receipt.warehouse_id)===String(wh.warehouseId))
          allocated+=Math.max(0,Number(a.quantity_allocated||0)-Number(a.quantity_fulfilled||0)-Number(a.quantity_released||0));
      });
      const alreadyPlanned=planned.filter(x=>String(x.order_item_id)===String(item.order_item_id)&&
        String((MN_DB.byId('Shipments',x.shipment_id)||{}).warehouse_id)===String(wh.warehouseId))
        .reduce((n,x)=>n+Math.max(0,Number(x.quantity_loaded||0)-Number(x.quantity_delivered||0)-Number(x.quantity_returned||0)),0);
      const available=Math.min(remaining,Math.max(0,allocated-alreadyPlanned));
      if(!available) return;
      const product=MN_DB.byId('Products',item.product_id)||{};
      const customer=customers.find(x=>String(x.customer_id)===String(order.customer_id))||{};
      lines.push({warehouseId:wh.warehouseId,orderItemId:item.order_item_id,
        orderId:order.sales_order_id,orderCode:order.order_code,customerName:customer.customer_name||'',
        productName:item.product_name_snapshot||product.product_name||item.sku_snapshot,
        sku:item.sku_snapshot,quantityAvailable:available,weightGram:Number(product.weight_gram||0),
        volumeMl:Number(product.volume_ml||0)});
    });
  });
  lines.sort((a,b)=>String(a.orderCode).localeCompare(String(b.orderCode))||String(a.sku).localeCompare(String(b.sku)));
  return {success:true,warehouses,vehicles,drivers,lines};
}

function mnDeliveryListOperationalShipments_(principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.READ');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được xem danh sách vận hành chuyến.');
  const rows=MN_DB.all('Shipments').filter(row=>
    ['PLANNED','IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status))
  ).sort((a,b)=>Date.parse(a.planned_departure_at||a.created_at||0)-
    Date.parse(b.planned_departure_at||b.created_at||0));
  return {success:true,items:rows.map(row=>({
    shipmentId:row.shipment_id,shipmentCode:row.shipment_code,
    shipmentStatus:row.shipment_status,driverUserId:row.driver_user_id,
    vehicleId:row.vehicle_id,gpsSharing:!!row.gps_share_started_at&&!row.gps_share_ended_at,
    gpsStartedAt:row.gps_share_started_at||'',gpsEndedAt:row.gps_share_ended_at||''
  }))};
}

function mnDeliveryListStaffResources_(principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.READ');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được xem danh mục xe và tài xế.');
  const vehicles=MN_DB.all('Vehicles').slice().sort((a,b)=>
    String(a.vehicle_code||'').localeCompare(String(b.vehicle_code||''))
  ).map(x=>({
    vehicleId:x.vehicle_id,vehicleCode:x.vehicle_code,
    licensePlate:x.license_plate||'',vehicleType:x.vehicle_type,
    payloadCapacityKg:Number(x.payload_capacity_kg||0),
    volumeCapacityM3:x.volume_capacity_m3===''?'':Number(x.volume_capacity_m3),
    status:x.status||'INACTIVE',notes:x.notes||''
  }));
  const driverRoleIds=new Set(MN_DB.all('Roles').filter(x=>
    String(x.role_code)==='DRIVER'&&String(x.status)==='ACTIVE'
  ).map(x=>String(x.role_id)));
  const driverIds=new Set(MN_DB.all('UserRoles').filter(x=>
    driverRoleIds.has(String(x.role_id))&&String(x.status)==='ACTIVE'&&!x.revoked_at
  ).map(x=>String(x.user_id)));
  const usersById={};
  MN_DB.all('Users').forEach(u=>{usersById[String(u.user_id)]=u;});
  const drivers=MN_DB.all('Users').filter(x=>
    driverIds.has(String(x.user_id))&&['STAFF','ADMIN'].includes(String(x.user_type))
  ).map(x=>({
    userId:x.user_id,username:x.username||'',fullName:x.full_name||'',
    phone:x.phone||'',status:x.status||'INACTIVE'
  }));
  const vehicleById={};
  vehicles.forEach(v=>{vehicleById[String(v.vehicleId)]=v;});
  const whById={};
  MN_DB.all('Warehouses').forEach(w=>{whById[String(w.warehouse_id)]=w;});
  const itemCounts={};
  MN_DB.all('ShipmentItems').forEach(it=>{
    const sid=String(it.shipment_id);
    itemCounts[sid]=(itemCounts[sid]||0)+1;
  });
  const shipments=MN_DB.all('Shipments').slice().sort((a,b)=>
    Date.parse(b.created_at||b.planned_departure_at||0)-Date.parse(a.created_at||a.planned_departure_at||0)
  ).slice(0,60).map(row=>{
    const v=vehicleById[String(row.vehicle_id)]||{};
    const d=usersById[String(row.driver_user_id)]||{};
    const w=whById[String(row.warehouse_id)]||{};
    return {
      shipmentId:row.shipment_id,shipmentCode:row.shipment_code,
      warehouseId:row.warehouse_id||'',warehouseName:w.warehouse_name||w.warehouse_code||'',
      shipmentStatus:row.shipment_status,driverUserId:row.driver_user_id||'',
      driverName:d.full_name||'',driverPhone:d.phone||'',
      vehicleId:row.vehicle_id||'',vehicleCode:v.vehicleCode||'',licensePlate:v.licensePlate||'',
      plannedDepartureAt:row.planned_departure_at||'',actualDepartureAt:row.actual_departure_at||'',
      plannedReturnAt:row.planned_return_at||'',actualReturnAt:row.actual_return_at||'',
      totalWeightKg:Number(row.total_weight_kg||0),routeJson:row.route_json||'',
      gpsSharing:!!row.gps_share_started_at&&!row.gps_share_ended_at,
      gpsShareStartedAt:row.gps_share_started_at||'',gpsShareEndedAt:row.gps_share_ended_at||'',
      itemCount:itemCounts[String(row.shipment_id)]||0
    };
  });
  return {success:true,vehicles,drivers,shipments};
}

