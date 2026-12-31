/**
 * MN_PPTANSAIGON – Inventory, inbound commitments and allocation service.
 * Backend 2 only. Physical stock is derived from append-only StockMovements.
 * InboundReservations are commitments, never stock. A confirmed receipt adds
 * accepted quantity only, then converts matching inbound commitments into
 * Allocations + StockReservations under the ScriptLock.
 *
 * Google Sheets compound writes are serialized and recoverable, not ACID.
 */

function mnInventoryRequire_(principal,permission) {
  mnAuthzRequirePermission_(principal,permission);
  return principal;
}

function mnInventoryQty_(value,label,allowZero) {
  mnAssert_(value!=='' && value!==null && value!==undefined,label+' không được để trống.');
  const n=Number(value);
  mnAssert_(Number.isFinite(n) && (allowZero?n>=0:n>0),label+' không hợp lệ.');
  return n;
}

function mnInventoryAcceptedQty_(item) {
  return Number(item.quantity_received)-Number(item.quantity_damaged)-Number(item.quantity_rejected);
}

function mnInventoryGetOnHand_(warehouseId,productId) {
  return MN_DB.all('StockMovements').filter(row=>
    String(row.warehouse_id)===String(warehouseId) &&
    String(row.product_id)===String(productId)
  ).reduce((sum,row)=>sum+Number(row.quantity_change||0),0);
}

function mnInventoryGetReserved_(warehouseId,productId) {
  const receiptItems=MN_DB.all('StockReceiptItems');
  const receipts=MN_DB.all('StockReceipts');
  const receiptById={};receipts.forEach(row=>receiptById[String(row.receipt_id)]=row);
  const receiptItemById={};receiptItems.forEach(row=>receiptItemById[String(row.receipt_item_id)]=row);
  const allocations=MN_DB.all('Allocations').filter(row=>{
    const receiptItem=receiptItemById[String(row.receipt_item_id)];
    const receipt=receiptItem?receiptById[String(receiptItem.receipt_id)]:null;
    return receipt && String(receipt.warehouse_id)===String(warehouseId) &&
      String(receiptItem.product_id)===String(productId);
  });
  const allocatedOutstanding=allocations.reduce((sum,row)=>
    sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0
  );
  // Include any legacy/manual reservation not backed by an Allocation row;
  // allocation-backed reservations are mirrors and must not be double-counted.
  const allocationReservationIds=new Set(MN_DB.all('Allocations').map(a=>String(a.allocation_id)+':SR'));
  const standalone=MN_DB.all('StockReservations').filter(row=>
    String(row.warehouse_id)===String(warehouseId) &&
    String(row.product_id)===String(productId) &&
    !allocationReservationIds.has(String(row.stock_reservation_id))
  ).reduce((sum,row)=>
    sum+Math.max(0,Number(row.quantity_reserved)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0
  );
  return allocatedOutstanding+standalone;
}

function mnInventoryAllocationEvent_(allocationId,eventType,quantityChange,before,after,actorId,reason,referenceType,referenceId,eventSuffix) {
  const eventId=String(allocationId)+':'+String(eventType)+(eventSuffix?':'+String(eventSuffix):'');
  const existing=MN_DB.byId('AllocationEvents',eventId);
  if (existing) {
    mnAssert_(String(existing.allocation_id)===String(allocationId) &&
      String(existing.event_type)===String(eventType),
      'Allocation event ID đã tồn tại nhưng không khớp.');
    return existing;
  }
  return MN_DB.insertUnlocked_('AllocationEvents',{
    allocation_event_id:eventId,allocation_id:String(allocationId),
    event_type:String(eventType),quantity_change:Number(quantityChange),
    quantity_before:Number(before),quantity_after:Number(after),
    reference_type:referenceType||'',reference_id:referenceId||'',
    reason:String(reason||''),event_at:mnNow_(),event_by:actorId||'',
    event_payload_json:''
  },actorId||null).data;
}

function mnInventorySyncStockReservation_(allocation,actorId) {
  const reservationId=String(allocation.allocation_id)+':SR';
  const receiptItem=MN_DB.byId('StockReceiptItems',allocation.receipt_item_id);
  const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
  mnAssert_(receiptItem&&receipt,'Allocation không có phiếu nhập nguồn hợp lệ.');
  const status=['RELEASED','REVERSED'].includes(String(allocation.allocation_status))?'RELEASED':
    (allocation.allocation_status==='FULFILLED'?'FULFILLED':
      (allocation.allocation_status==='PARTIAL'?'PARTIAL':'ACTIVE'));
  let reservation=MN_DB.byId('StockReservations',reservationId);
  if (!reservation) {
    reservation=MN_DB.insertUnlocked_('StockReservations',{
      stock_reservation_id:reservationId,warehouse_id:receipt.warehouse_id,
      product_id:receiptItem.product_id,order_item_id:allocation.order_item_id,
      quantity_reserved:Number(allocation.quantity_allocated),
      quantity_fulfilled:Number(allocation.quantity_fulfilled||0),
      quantity_released:Number(allocation.quantity_released||0),
      reserved_at:allocation.allocated_at,reserved_by:allocation.allocated_by||'',
      released_at:status==='RELEASED'?mnNow_():'',
      reservation_status:status
    },actorId||null).data;
  } else {
    mnAssert_(String(reservation.warehouse_id)===String(receipt.warehouse_id) &&
      String(reservation.product_id)===String(receiptItem.product_id) &&
      String(reservation.order_item_id)===String(allocation.order_item_id) &&
      Number(reservation.quantity_reserved)===Number(allocation.quantity_allocated),
      'StockReservation mirror không khớp Allocation.');
    const changes={
      quantity_fulfilled:Number(allocation.quantity_fulfilled||0),
      quantity_released:Number(allocation.quantity_released||0),
      reservation_status:status,
      released_at:status==='RELEASED'?(reservation.released_at||mnNow_()):''
    };
    if (Object.keys(changes).some(k=>String(reservation[k]??'')!==String(changes[k]??''))) {
      reservation=MN_DB.updateUnlocked_('StockReservations',reservationId,changes,actorId,
        'Synchronize allocation reservation mirror').data;
    }
  }
  return reservation;
}

function mnInventoryEnsureAllocationArtifacts_(allocation,actorId,eventType,referenceType,referenceId,reason) {
  const reservation=mnInventorySyncStockReservation_(allocation,actorId);
  mnInventoryAllocationEvent_(
    allocation.allocation_id,eventType,
    Number(allocation.quantity_allocated),0,Number(allocation.quantity_allocated),
    actorId,reason,referenceType,referenceId
  );
  return reservation;
}

/**
 * Caller must hold MN_DB.withLock(). Stock movement is written first, then an
 * append-only allocation event acts as a recoverable operation marker, then
 * Allocation and StockReservation mirrors are updated.
 */
function mnInventoryIssueShipmentItemUnlocked_(shipment,shipmentItem,actorId) {
  const orderItem=MN_DB.byId('SalesOrderItems',shipmentItem.order_item_id);
  mnAssert_(orderItem&&String(orderItem.sales_order_id)===String(shipmentItem.sales_order_id),
    'ShipmentItem không khớp SalesOrderItem.');
  const allocations=MN_DB.all('Allocations').filter(row=>
    String(row.order_item_id)===String(orderItem.order_item_id)
  ).map(row=>{
    const receiptItem=MN_DB.byId('StockReceiptItems',row.receipt_item_id);
    const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
    return {allocation:row,receiptItem:receiptItem,receipt:receipt};
  }).filter(x=>x.receipt && x.receiptItem &&
    String(x.receipt.warehouse_id)===String(shipment.warehouse_id))
    .sort((a,b)=>String(a.receipt.received_at||a.receipt.created_at)
      .localeCompare(String(b.receipt.received_at||b.receipt.created_at)));

  const shipmentPrefix=String(shipmentItem.shipment_item_id)+':ISSUE:';
  const existingMovements=MN_DB.all('StockMovements').filter(row=>
    String(row.reference_type)==='SHIPMENT_ITEM' &&
    String(row.reference_id)===String(shipmentItem.shipment_item_id) &&
    String(row.movement_id).startsWith(shipmentPrefix)
  );
  let issuedAlready=existingMovements.reduce((sum,row)=>sum-Math.min(0,Number(row.quantity_change)),0);
  const remainingToIssue=Math.max(0,Number(shipmentItem.quantity_loaded)-issuedAlready);
  const available=allocations.reduce((sum,x)=>sum+Math.max(0,
    Number(x.allocation.quantity_allocated)-Number(x.allocation.quantity_fulfilled||0)-
    Number(x.allocation.quantity_released||0)),0);
  mnAssert_(available>=remainingToIssue,
    'Tồn đã phân bổ không đủ để xuất kho cho chuyến giao.');

  let remaining=Number(shipmentItem.quantity_loaded);
  allocations.forEach(entry=>{
    if (remaining<=0) return;
    const allocation=MN_DB.byId('Allocations',entry.allocation.allocation_id);
    const outstanding=Math.max(0,Number(allocation.quantity_allocated)-
      Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
    const movementId=shipmentPrefix+String(allocation.allocation_id);
    const existing=MN_DB.byId('StockMovements',movementId);
    let issueQty=0;
    if (existing) {
      issueQty=-Number(existing.quantity_change);
      mnAssert_(String(existing.reference_id)===String(shipmentItem.shipment_item_id) &&
        String(existing.reference_type)==='SHIPMENT_ITEM' && issueQty>0,
        'StockMovement xuất kho đã tồn tại nhưng không khớp.');
    } else {
      issueQty=Math.min(remaining,outstanding);
      if (issueQty<=0) return;
      const before=mnInventoryGetOnHand_(shipment.warehouse_id,entry.receiptItem.product_id);
      MN_DB.insertUnlocked_('StockMovements',{
        movement_id:movementId,warehouse_id:shipment.warehouse_id,
        product_id:entry.receiptItem.product_id,movement_type:'ISSUE',
        quantity_change:-issueQty,quantity_before:before,
        quantity_after:before-issueQty,reference_type:'SHIPMENT_ITEM',
        reference_id:shipmentItem.shipment_item_id,movement_at:mnNow_(),
        performed_by:actorId,reason:'Xuất kho giao hàng '+shipment.shipment_code
      },actorId);
    }

    const eventId=String(allocation.allocation_id)+':FULFILL:'+String(shipmentItem.shipment_item_id);
    const event=MN_DB.byId('AllocationEvents',eventId);
    const currentOutstanding=Math.max(0,Number(allocation.quantity_allocated)-
      Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
    if (!event) {
      const after=currentOutstanding-issueQty;
      mnAssert_(after>=0,'Số lượng xuất vượt phân bổ.');
      mnInventoryAllocationEvent_(allocation.allocation_id,'FULFILL',-issueQty,
        currentOutstanding,after,actorId,'Xuất kho cho chuyến giao',
        'SHIPMENT_ITEM',shipmentItem.shipment_item_id,shipmentItem.shipment_item_id);
    } else {
      mnAssert_(Number(event.quantity_change)===-issueQty &&
        Number(event.quantity_after)===Number(event.quantity_before)-issueQty,
        'AllocationEvent xuất kho không khớp StockMovement.');
      mnAssert_(currentOutstanding===Number(event.quantity_before) ||
        currentOutstanding===Number(event.quantity_after),
        'Allocation đã thay đổi ngoài event xuất kho; cần đối soát.');
    }
    if (currentOutstanding===Number(event?event.quantity_before:currentOutstanding)) {
      const newFulfilled=Number(allocation.quantity_fulfilled||0)+issueQty;
      const released=Number(allocation.quantity_released||0);
      const outstandingAfter=Number(allocation.quantity_allocated)-newFulfilled-released;
      const nextStatus=outstandingAfter<=0?(released>0?'RELEASED':'FULFILLED'):
        (newFulfilled>0?'PARTIAL':'RESERVED');
      const updated=MN_DB.updateUnlocked_('Allocations',allocation.allocation_id,{
        quantity_fulfilled:newFulfilled,allocation_status:nextStatus
      },actorId,'Fulfill allocation for shipment').data;
      mnInventorySyncStockReservation_(updated,actorId);
    } else {
      mnInventorySyncStockReservation_(allocation,actorId);
    }
    remaining-=issueQty;
    issuedAlready+=issueQty;
  });
  mnAssert_(remaining<=0,'Không thể hoàn tất xuất kho; còn thiếu '+remaining+' đơn vị.');
  return {success:true,shipmentItemId:shipmentItem.shipment_item_id,
    issuedQuantity:issuedAlready};
}

/** Caller must hold MN_DB.withLock(); returns failed-delivery goods to warehouse. */
function mnInventoryReturnShipmentItemUnlocked_(shipment,shipmentItem,quantity,keyHash,actorId) {
  let remaining=Number(quantity);
  if (remaining<=0) return 0;
  const issuePrefix=String(shipmentItem.shipment_item_id)+':ISSUE:';
  const issues=MN_DB.all('StockMovements').filter(row=>
    String(row.reference_type)==='SHIPMENT_ITEM' &&
    String(row.reference_id)===String(shipmentItem.shipment_item_id) &&
    String(row.movement_id).startsWith(issuePrefix)
  );
  const returns=MN_DB.all('StockMovements').filter(row=>
    String(row.reference_type)==='SHIPMENT_ITEM_RETURN' &&
    String(row.reference_id)===String(shipmentItem.shipment_item_id)
  );
  const returnedByAllocation={};
  returns.forEach(row=>{
    const allocationId=String(row.movement_id).split(':').slice(-1)[0];
    returnedByAllocation[allocationId]=(returnedByAllocation[allocationId]||0)+Number(row.quantity_change);
  });
  issues.slice().reverse().forEach(issue=>{
    if (remaining<=0) return;
    const allocationId=String(issue.movement_id).slice(issuePrefix.length);
    const issueQty=-Number(issue.quantity_change);
    const returnId=String(shipmentItem.shipment_item_id)+':RETURN:'+String(keyHash)+':'+allocationId;
    let movement=MN_DB.byId('StockMovements',returnId);
    const alreadyReturned=Math.max(0,Number(returnedByAllocation[allocationId]||0)-
      (movement?Number(movement.quantity_change):0));
    const availableReturn=Math.max(0,issueQty-alreadyReturned);
    const qty=movement?Number(movement.quantity_change):Math.min(remaining,availableReturn);
    if (qty<=0) return;
    if (!movement) {
      mnAssert_(qty<=availableReturn,'Số lượng trả vượt số đã xuất trong chuyến.');
      const before=mnInventoryGetOnHand_(shipment.warehouse_id,issue.product_id);
      movement=MN_DB.insertUnlocked_('StockMovements',{
        movement_id:returnId,warehouse_id:shipment.warehouse_id,
        product_id:issue.product_id,movement_type:'RETURN',
        quantity_change:qty,quantity_before:before,quantity_after:before+qty,
        reference_type:'SHIPMENT_ITEM_RETURN',
        reference_id:shipmentItem.shipment_item_id,movement_at:mnNow_(),
        performed_by:actorId,reason:'Hàng giao thất bại được trả về kho'
      },actorId).data;
    } else {
      mnAssert_(Number(movement.quantity_change)===qty &&
        qty<=availableReturn,'StockMovement trả hàng đã tồn tại nhưng không khớp.');
    }
    const allocation=MN_DB.byId('Allocations',allocationId);
    mnAssert_(allocation,'Không tìm thấy Allocation của hàng trả về.');
    const eventSuffix=String(shipmentItem.shipment_item_id)+':'+String(keyHash);
    const eventId=String(allocationId)+':REVERSE:'+eventSuffix;
    const event=MN_DB.byId('AllocationEvents',eventId);
    const currentOutstanding=Math.max(0,Number(allocation.quantity_allocated)-
      Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
    if (!event) {
      mnAssert_(Number(allocation.quantity_fulfilled)>=qty,
        'Số lượng trả vượt số lượng đã xuất của Allocation.');
      mnInventoryAllocationEvent_(allocationId,'REVERSE',qty,currentOutstanding,
        currentOutstanding+qty,actorId,'Nhập lại hàng giao thất bại',
        'SHIPMENT_ITEM_RETURN',shipmentItem.shipment_item_id,eventSuffix);
    } else {
      mnAssert_(Number(event.quantity_change)===qty &&
        Number(event.quantity_after)===Number(event.quantity_before)+qty,
        'AllocationEvent trả hàng không khớp.');
      mnAssert_(currentOutstanding===Number(event.quantity_before) ||
        currentOutstanding===Number(event.quantity_after),
        'Allocation đã thay đổi ngoài event trả hàng; cần đối soát.');
    }
    if (currentOutstanding===Number(event?event.quantity_before:currentOutstanding)) {
      mnAssert_(Number(allocation.quantity_fulfilled)>=qty,
        'Số lượng trả vượt số lượng đã xuất của Allocation.');
      const newFulfilled=Number(allocation.quantity_fulfilled)-qty;
      const released=Number(allocation.quantity_released||0);
      const outstandingAfter=Number(allocation.quantity_allocated)-newFulfilled-released;
      const nextStatus=outstandingAfter<=0?(released>0?'RELEASED':'FULFILLED'):
        (newFulfilled>0?'PARTIAL':'RESERVED');
      const updated=MN_DB.updateUnlocked_('Allocations',allocationId,{
        quantity_fulfilled:newFulfilled,allocation_status:nextStatus
      },actorId,'Reverse failed shipment quantity').data;
      mnInventorySyncStockReservation_(updated,actorId);
    } else {
      mnInventorySyncStockReservation_(allocation,actorId);
    }
    remaining-=qty;
  });
  mnAssert_(remaining<=0,'Không đủ số lượng xuất trước đó để ghi nhận hàng trả về.');
  return Number(quantity);
}

function mnInventoryCreateWarehouse_(input,principal) {
  mnInventoryRequire_(principal,'WAREHOUSE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được tạo kho.');
  input=input||{};
  const latitude=input.latitude===''||input.latitude==null?'':Number(input.latitude);
  const longitude=input.longitude===''||input.longitude==null?'':Number(input.longitude);
  if (latitude!=='') mnAssert_(Number.isFinite(latitude)&&latitude>=-90&&latitude<=90,'Latitude không hợp lệ.');
  if (longitude!=='') mnAssert_(Number.isFinite(longitude)&&longitude>=-180&&longitude<=180,'Longitude không hợp lệ.');
  if (input.manager_user_id) {
    const manager=MN_DB.byId('Users',input.manager_user_id);
    mnAssert_(manager&&String(manager.status)==='ACTIVE' &&
      ['STAFF','ADMIN'].includes(String(manager.user_type)),'Quản lý kho phải là nhân viên đang hoạt động.');
  }
  return MN_DB.insert('Warehouses',{
    warehouse_id:mnId_(),warehouse_code:mnCatalogText_(input.warehouse_code,'mã kho').toUpperCase(),
    warehouse_name:mnCatalogText_(input.warehouse_name,'tên kho'),
    address_text:mnCatalogText_(input.address_text,'địa chỉ kho'),
    latitude:latitude,longitude:longitude,
    manager_user_id:input.manager_user_id||'',status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId);
}

function mnInventoryListWarehouses_(principal) {
  mnInventoryRequire_(principal,'WAREHOUSE.READ');
  return {
    success:true,
    items:MN_DB.all('Warehouses').filter(row=>String(row.status)==='ACTIVE')
      .map(row=>({
        warehouseId:row.warehouse_id,warehouseCode:row.warehouse_code,
        warehouseName:row.warehouse_name,address:row.address_text,
        managerUserId:row.manager_user_id
      }))
  };
}

function mnInventorySetWarehouseStatus_(warehouseId,status,reason,principal) {
  mnInventoryRequire_(principal,'WAREHOUSE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được đổi trạng thái kho.');
  mnAssert_(['ACTIVE','INACTIVE'].includes(String(status)),'Trạng thái kho không hợp lệ.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do thay đổi kho.');
  const warehouse=MN_DB.byId('Warehouses',warehouseId);
  mnAssert_(warehouse,'Không tìm thấy kho.');
  if (status==='INACTIVE') {
    const physicalStock=MN_DB.all('Products').some(product=>mnInventoryGetOnHand_(warehouseId,product.product_id)>0);
    mnAssert_(!physicalStock,'Không thể ngừng kho khi còn tồn vật lý; cần điều chuyển/xử lý tồn trước.');
    const activeReservations=MN_DB.all('StockReservations').some(row=>
      String(row.warehouse_id)===String(warehouseId) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status)) &&
      Number(row.quantity_reserved)>Number(row.quantity_fulfilled||0)+Number(row.quantity_released||0)
    );
    mnAssert_(!activeReservations,'Không thể ngừng kho khi còn tồn đã giữ chỗ.');
  }
  return MN_DB.update('Warehouses',warehouseId,{status:String(status)},principal.userId,String(reason).trim());
}

function mnInventorySourceItemMatches_(sourceItem,product,unit) {
  const sku=String(sourceItem.source_sku||'').trim().toUpperCase();
  const barcode=String((JSON.parse(sourceItem.raw_item_json||'{}'))['Mã vạch']||'').trim();
  const productSku=String(product.sku||'').trim().toUpperCase();
  const productBarcode=String(product.barcode||'').trim();
  mnAssert_((sku && sku===productSku) || (barcode && productBarcode && barcode===productBarcode),
    'SKU/barcode KiotViet chưa khớp duy nhất với sản phẩm nội bộ; cần hoàn thiện mapping trước khi nhập kho.');
  const sourceUnit=mnKvNormalizeText_(sourceItem.source_unit);
  mnAssert_(sourceUnit && (
    sourceUnit===mnKvNormalizeText_(unit.unit_code) ||
    sourceUnit===mnKvNormalizeText_(unit.unit_name)
  ),'Đơn vị nguồn chưa khớp đơn vị nội bộ; chưa có quy đổi đơn vị tự động.');
}

/**
 * Create a draft receipt. Same idempotency key + same payload resumes missing
 * receipt-item rows. Header notes carry only a reserved internal metadata JSON.
 */
function mnInventoryCreateStockReceipt_(input,principal) {
  mnInventoryRequire_(principal,'STOCK_RECEIPT.CREATE');
  input=input||{};
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  mnAssert_(Array.isArray(input.items)&&input.items.length>0&&input.items.length<=200,
    'Phiếu nhập phải có từ 1 đến 200 dòng.');
  const warehouse=MN_DB.byId('Warehouses',mnCatalogText_(input.warehouse_id,'kho'));
  mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE','Kho không hoạt động.');
  const sourceType=mnCatalogText_(input.source_type,'loại nguồn').toUpperCase();
  mnAssert_(['KV_ORDER','PURCHASE','RETURN'].includes(sourceType),
    'Phiếu điều chỉnh tồn phải đi qua quy trình yêu cầu/duyệt riêng; không tạo bằng phiếu nhập thường.');
  const sourceReferenceId=String(input.source_reference_id||'');
  let sourceOrder=null;
  if (sourceType==='KV_ORDER') {
    sourceOrder=MN_DB.byId('KVSourceOrders',sourceReferenceId);
    mnAssert_(sourceOrder&&String(sourceOrder.source_scope_code)==='MN_PPTANSAIGON',
      'Đơn nguồn KiotViet không tồn tại hoặc sai phạm vi.');
  }
  const itemPayload=input.items.map((raw,index)=>{
    const product=MN_DB.byId('Products',mnCatalogText_(raw.product_id,'sản phẩm dòng '+(index+1)));
    const unit=MN_DB.byId('Units',mnCatalogText_(raw.unit_id,'đơn vị dòng '+(index+1)));
    mnAssert_(mnCatalogActive_(product)&&mnCatalogActive_(unit),'Sản phẩm hoặc đơn vị không hoạt động.');
    const sourceKvItemId=String(raw.source_kv_item_id||'');
    let sourceItem=null;
    if (sourceType==='KV_ORDER') {
      mnAssert_(sourceKvItemId,'Phiếu nhập từ KiotViet phải liên kết từng dòng nguồn.');
      sourceItem=MN_DB.byId('KVSourceItems',sourceKvItemId);
      mnAssert_(sourceItem&&String(sourceItem.kv_order_id)===String(sourceOrder.kv_order_id),
        'Dòng nguồn KiotViet không thuộc đơn nguồn đã chọn.');
      mnInventorySourceItemMatches_(sourceItem,product,unit);
    }
    const expectedInput=raw.quantity_expected==null||raw.quantity_expected===''?
      (sourceItem?sourceItem.source_quantity:''):raw.quantity_expected;
    const expected=mnInventoryQty_(expectedInput,'Số lượng dự kiến',true);
    const received=mnInventoryQty_(raw.quantity_received,'Số lượng thực nhận',true);
    const damaged=raw.quantity_damaged==null||raw.quantity_damaged===''?0:mnInventoryQty_(raw.quantity_damaged,'Số lượng hỏng',true);
    const rejected=raw.quantity_rejected==null||raw.quantity_rejected===''?0:mnInventoryQty_(raw.quantity_rejected,'Số lượng từ chối',true);
    mnAssert_(damaged+rejected<=received,'Số lượng hỏng/từ chối vượt số lượng thực nhận.');
    if (received>expected) mnAssert_(String(raw.notes||'').trim(),
      'Nhận vượt số lượng dự kiến phải ghi rõ lý do tại ghi chú dòng.');
    if (sourceType!=='KV_ORDER') {
      mnAssert_(!sourceKvItemId,'Chỉ phiếu KV_ORDER mới được gắn source_kv_item_id.');
    }
    return {
      product_id:product.product_id,source_kv_item_id:sourceKvItemId,
      quantity_expected:expected,quantity_received:received,
      quantity_damaged:damaged,quantity_rejected:rejected,
      unit_id:unit.unit_id,notes:String(raw.notes||'')
    };
  });
  const canonical={
    warehouse_id:warehouse.warehouse_id,source_type:sourceType,
    source_reference_id:sourceReferenceId,items:itemPayload,
    user_note:String(input.notes||'')
  };
  const keyHash=mnOrderHash_(key),requestHash=mnOrderHash_(canonical);
  const receiptCode='RCV-'+keyHash.slice(0,24).toUpperCase();
  const metaNotes=JSON.stringify({
    _mn_receipt_meta:{key_hash:keyHash,request_hash:requestHash,version:1},
    user_note:String(input.notes||'')
  });
  return MN_DB.withLock(()=>{
    let receipt=MN_DB.all('StockReceipts').find(row=>String(row.receipt_code)===receiptCode);
    const wasExisting=!!receipt;
    const alreadyReceived=receipt && String(receipt.receipt_status)==='RECEIVED';
    if (receipt) {
      let saved;
      try { saved=JSON.parse(receipt.notes||'{}'); } catch(e) { saved={}; }
      mnAssert_(saved._mn_receipt_meta &&
        saved._mn_receipt_meta.key_hash===keyHash &&
        saved._mn_receipt_meta.request_hash===requestHash,
        'Idempotency key phiếu nhập đã được dùng cho nội dung khác.');
      mnAssert_(['DRAFT','RECEIVED'].includes(String(receipt.receipt_status)),
        'Phiếu nhập không ở trạng thái có thể phục hồi.');
    } else {
      const receiptId=mnId_();
      receipt=MN_DB.insertUnlocked_('StockReceipts',{
        receipt_id:receiptId,receipt_code:receiptCode,
        warehouse_id:warehouse.warehouse_id,source_type:sourceType,
        source_reference_id:sourceReferenceId,
        received_at:'',received_by:'',checked_by:'',
        receipt_status:'DRAFT',notes:metaNotes,
        created_at:mnNow_(),created_by:principal.userId,
        updated_at:mnNow_(),updated_by:principal.userId
      },principal.userId).data;
    }
    const receiptItems=[];
    const missingItems=[];
    itemPayload.forEach((item,index)=>{
      const itemId=String(receipt.receipt_id)+'-I'+String(index+1).padStart(3,'0');
      const existing=MN_DB.byId('StockReceiptItems',itemId);
      const row=Object.assign({receipt_item_id:itemId,receipt_id:receipt.receipt_id},item);
      if (existing) {
        mnAssert_(String(existing.receipt_id)===String(receipt.receipt_id) &&
          String(existing.product_id)===String(row.product_id) &&
          String(existing.source_kv_item_id||'')===String(row.source_kv_item_id||'') &&
          String(existing.unit_id)===String(row.unit_id) &&
          Number(existing.quantity_received)===Number(row.quantity_received) &&
          Number(existing.quantity_expected)===Number(row.quantity_expected) &&
          Number(existing.quantity_damaged)===Number(row.quantity_damaged) &&
          Number(existing.quantity_rejected)===Number(row.quantity_rejected),
          'Dòng phiếu nhập hiện có không khớp payload; dừng phục hồi.');
        receiptItems.push(existing);
      } else {
        mnAssert_(!alreadyReceived,'Phiếu đã xác nhận nhưng thiếu dòng chi tiết; cần đối soát thủ công.');
        missingItems.push(row);
      }
    });
    if (missingItems.length) {
      MN_DB.batchInsertUnlocked_('StockReceiptItems',missingItems,principal.userId)
        .forEach(res=>receiptItems.push(res.data));
    }
    const storedCount=MN_DB.all('StockReceiptItems').filter(row=>String(row.receipt_id)===String(receipt.receipt_id)).length;
    mnAssert_(storedCount===itemPayload.length,'Số dòng phiếu nhập không khớp payload; cần đối soát.');
    return {success:true,recovered:wasExisting,receiptId:receipt.receipt_id,
      receiptCode:receipt.receipt_code,itemCount:receiptItems.length,status:receipt.receipt_status};
  });
}

function mnInventoryValidateInboundForReceipt_(receiptItem) {
  if (!receiptItem.source_kv_item_id) return;
  const sourceItem=MN_DB.byId('KVSourceItems',receiptItem.source_kv_item_id);
  const product=MN_DB.byId('Products',receiptItem.product_id);
  const unit=MN_DB.byId('Units',receiptItem.unit_id);
  mnAssert_(sourceItem&&product&&unit,'Thiếu dữ liệu đối chiếu dòng nguồn khi xác nhận nhập kho.');
  mnInventorySourceItemMatches_(sourceItem,product,unit);
  const inbound=MN_DB.all('InboundReservations').filter(row=>
    String(row.kv_item_id)===String(receiptItem.source_kv_item_id) &&
    ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
  );
  inbound.forEach(row=>{
    const orderItem=MN_DB.byId('SalesOrderItems',row.order_item_id);
    mnAssert_(orderItem&&String(orderItem.product_id)===String(receiptItem.product_id),
      'Sản phẩm phiếu nhập không khớp đơn bán đã giữ chỗ hàng chờ về.');
  });
}

function mnInventoryEnsureInboundAllocation_(inbound,receiptItem,quantity,actorId) {
  const allocationId='INB-'+mnOrderHash_({
    inbound_reservation_id:inbound.inbound_reservation_id,
    receipt_item_id:receiptItem.receipt_item_id
  }).slice(0,28).toUpperCase();
  let allocation=MN_DB.byId('Allocations',allocationId);
  if (!allocation && quantity>0) {
    allocation=MN_DB.insertUnlocked_('Allocations',{
      allocation_id:allocationId,receipt_item_id:receiptItem.receipt_item_id,
      order_item_id:inbound.order_item_id,quantity_allocated:quantity,
      quantity_fulfilled:0,quantity_released:0,
      allocation_status:'RESERVED',allocated_at:mnNow_(),
      allocated_by:actorId,notes:'INBOUND_RESERVATION:'+inbound.inbound_reservation_id
    },actorId).data;
  }
  if (allocation) {
    mnAssert_(String(allocation.receipt_item_id)===String(receiptItem.receipt_item_id) &&
      String(allocation.order_item_id)===String(inbound.order_item_id),
      'Allocation ID inbound đã tồn tại nhưng liên kết sai.');
    mnInventoryEnsureAllocationArtifacts_(allocation,actorId,'RECEIVE',
      'INBOUND_RESERVATION',inbound.inbound_reservation_id,
      'Tự động chuyển hàng chờ về thành hàng thực nhận');
  }
  return allocation;
}

function mnInventoryAutoConvertInboundForReceipt_(receiptItem,actorId) {
  if (!receiptItem.source_kv_item_id) return [];
  const accepted=mnInventoryAcceptedQty_(receiptItem);
  if (accepted<=0) return [];
  const rows=MN_DB.all('InboundReservations').filter(row=>
    String(row.kv_item_id)===String(receiptItem.source_kv_item_id) &&
    ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
  ).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
  const converted=[];
  rows.forEach(inbound=>{
    let allocations=MN_DB.all('Allocations').filter(row=>
      String(row.notes||'')==='INBOUND_RESERVATION:'+String(inbound.inbound_reservation_id)
    );
    allocations.filter(row=>String(row.receipt_item_id)===String(receiptItem.receipt_item_id))
      .forEach(row=>mnInventoryEnsureAllocationArtifacts_(row,actorId,'RECEIVE',
        'INBOUND_RESERVATION',inbound.inbound_reservation_id,
        'Repair automatic inbound-to-stock allocation'));
    const alreadyLinked=allocations.reduce((sum,row)=>sum+Number(row.quantity_allocated),0);
    if (Number(inbound.quantity_received_linked)!==alreadyLinked) {
      MN_DB.updateUnlocked_('InboundReservations',inbound.inbound_reservation_id,{
        quantity_received_linked:alreadyLinked,
        reservation_status:alreadyLinked>=Number(inbound.quantity_committed)?'CONVERTED':
          (alreadyLinked>0?'PARTIAL':'ACTIVE')
      },actorId,'Repair inbound reservation received-linked quantity');
      inbound.quantity_received_linked=alreadyLinked;
    }
    const pending=Math.max(0,Number(inbound.quantity_committed)-alreadyLinked);
    if (pending<=0) {
      if (Number(inbound.quantity_received_linked)!==alreadyLinked) {
        MN_DB.updateUnlocked_('InboundReservations',inbound.inbound_reservation_id,{
          quantity_received_linked:alreadyLinked,
          reservation_status:alreadyLinked>=Number(inbound.quantity_committed)?'CONVERTED':'PARTIAL'
        },actorId,'Repair inbound reservation linked quantity');
      }
      return;
    }
    const allocatedFromReceipt=MN_DB.all('Allocations').filter(row=>
      String(row.receipt_item_id)===String(receiptItem.receipt_item_id)
    ).reduce((sum,row)=>sum+Number(row.quantity_allocated)-Number(row.quantity_released||0),0);
    const available=Math.max(0,accepted-allocatedFromReceipt);
    const quantity=Math.min(pending,available);
    if (quantity<=0) return;
    const allocation=mnInventoryEnsureInboundAllocation_(inbound,receiptItem,quantity,actorId);
    const totalLinked=alreadyLinked+Number(allocation.quantity_allocated);
    MN_DB.updateUnlocked_('InboundReservations',inbound.inbound_reservation_id,{
      quantity_received_linked:totalLinked,
      reservation_status:totalLinked>=Number(inbound.quantity_committed)?'CONVERTED':'PARTIAL'
    },actorId,'Convert received KV goods into physical allocation');
    converted.push({inboundReservationId:inbound.inbound_reservation_id,
      allocationId:allocation.allocation_id,quantity:Number(allocation.quantity_allocated)});
  });
  return converted;
}

function mnInventoryRefreshOrderFulfillment_(orderId,actorId) {
  const items=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
  if (!items.length) return 'CONFIRMED';
  const currentOrder=MN_DB.byId('SalesOrders',orderId);
  if (!currentOrder) return 'CONFIRMED';
  if (['CANCELLED','DELIVERED'].includes(String(currentOrder.fulfillment_status))) {
    return String(currentOrder.fulfillment_status);
  }
  if (String(currentOrder.delivery_status)==='DELIVERED') return 'DELIVERED';
  if (['PLANNED','IN_TRANSIT','PARTIAL'].includes(String(currentOrder.delivery_status))) {
    return String(currentOrder.fulfillment_status);
  }
  if (String(currentOrder.fulfillment_status)==='DRAFT') return 'DRAFT';
  let anyAllocated=false,anyInbound=false,allAllocated=true;
  items.forEach(item=>{
    const target=Math.max(0,Number(item.quantity_confirmed)-Number(item.quantity_delivered||0)-Number(item.quantity_returned||0));
    const allocations=MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===String(item.order_item_id));
    const allocated=allocations.reduce((sum,row)=>
      sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0
    );
    const inbound=MN_DB.all('InboundReservations').filter(row=>
      String(row.order_item_id)===String(item.order_item_id) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_committed)-Number(row.quantity_received_linked||0)),0);
    if (allocated>0) anyAllocated=true;
    if (inbound>0) anyInbound=true;
    if (allocated<target) allAllocated=false;
  });
  const next=allAllocated?'ALLOCATED':
    (anyAllocated?'PARTIALLY_ALLOCATED':(anyInbound?'WAITING_INBOUND':'CONFIRMED'));
  const order=MN_DB.byId('SalesOrders',orderId);
  if (order && String(order.fulfillment_status)!==next) {
    MN_DB.updateUnlocked_('SalesOrders',orderId,{fulfillment_status:next},actorId,
      'Refresh fulfillment status from stock allocations and inbound commitments');
  }
  return next;
}

/** Confirm receipt and append stock movements; inbound commitments auto-convert. */
function mnInventoryConfirmStockReceipt_(receiptId,reason,principal) {
  mnInventoryRequire_(principal,'STOCK_RECEIPT.CONFIRM');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được xác nhận phiếu nhập.');
  const note=String(reason||'').trim();
  return MN_DB.withLock(()=>{
    const receipt=MN_DB.byId('StockReceipts',receiptId);
    mnAssert_(receipt,'Không tìm thấy phiếu nhập.');
    mnAssert_(String(receipt.source_type)!=='ADJUSTMENT',
      'Phiếu điều chỉnh cũ không được xác nhận qua luồng nhập kho; dùng StockAdjustmentRequests.');
    mnAssert_(['DRAFT','RECEIVED'].includes(String(receipt.receipt_status)),
      'Phiếu nhập không ở trạng thái có thể xác nhận.');
    const warehouse=MN_DB.byId('Warehouses',receipt.warehouse_id);
    mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE','Kho đã ngừng hoạt động.');
    const items=MN_DB.all('StockReceiptItems').filter(row=>String(row.receipt_id)===String(receiptId));
    mnAssert_(items.length>0,'Phiếu nhập không có dòng hàng.');
    items.forEach(mnInventoryValidateInboundForReceipt_);
    const affectedOrders=new Set();
    items.forEach(item=>{
      const accepted=mnInventoryAcceptedQty_(item);
      if (accepted>0) {
        const movementId=String(item.receipt_item_id)+':RECEIPT';
        const existing=MN_DB.byId('StockMovements',movementId);
        if (existing) {
          mnAssert_(String(existing.reference_id)===String(item.receipt_item_id) &&
            Number(existing.quantity_change)===accepted,
            'StockMovement đã tồn tại nhưng không khớp dòng phiếu nhập.');
        } else {
          const before=mnInventoryGetOnHand_(receipt.warehouse_id,item.product_id);
          MN_DB.insertUnlocked_('StockMovements',{
            movement_id:movementId,warehouse_id:receipt.warehouse_id,
            product_id:item.product_id,movement_type:'RECEIPT',
            quantity_change:accepted,quantity_before:before,
            quantity_after:before+accepted,reference_type:'STOCK_RECEIPT_ITEM',
            reference_id:item.receipt_item_id,movement_at:mnNow_(),
            performed_by:principal.userId,reason:note||'Xác nhận phiếu nhập'
          },principal.userId);
        }
        mnInventoryAutoConvertInboundForReceipt_(item,principal.userId);
        if (item.source_kv_item_id) {
          MN_DB.all('InboundReservations').filter(row=>String(row.kv_item_id)===String(item.source_kv_item_id))
            .forEach(inbound=>{
              const orderItem=MN_DB.byId('SalesOrderItems',inbound.order_item_id);
              if (orderItem) affectedOrders.add(String(orderItem.sales_order_id));
            });
        }
      }
    });
    if (String(receipt.receipt_status)==='DRAFT') {
      MN_DB.updateUnlocked_('StockReceipts',receiptId,{
        receipt_status:'RECEIVED',received_at:mnNow_(),
        received_by:principal.userId,checked_by:principal.userId
      },principal.userId,note||'Confirm stock receipt');
    }
    affectedOrders.forEach(orderId=>mnInventoryRefreshOrderFulfillment_(orderId,principal.userId));
    return {success:true,receiptId:receiptId,status:'RECEIVED',
      acceptedQuantity:items.reduce((sum,item)=>sum+mnInventoryAcceptedQty_(item),0),
      movements:items.filter(item=>mnInventoryAcceptedQty_(item)>0).length,
      convertedInboundOrders:Array.from(affectedOrders)};
  });
}

function mnInventoryGetStockBalance_(warehouseId,productId,principal) {
  mnInventoryRequire_(principal,'INVENTORY.READ');
  const warehouse=MN_DB.byId('Warehouses',warehouseId);
  const product=MN_DB.byId('Products',productId);
  mnAssert_(warehouse&&product,'Không tìm thấy kho hoặc sản phẩm.');
  const onHand=mnInventoryGetOnHand_(warehouseId,productId);
  const reserved=mnInventoryGetReserved_(warehouseId,productId);
  return {success:true,warehouseId,productId,onHand:onHand,reserved:reserved,
    available:onHand-reserved};
}

function mnInventoryGetProductAvailability_(productId,principal) {
  mnInventoryRequire_(principal,'INVENTORY.READ');
  const product=MN_DB.byId('Products',productId);
  mnAssert_(product,'Không tìm thấy sản phẩm.');
  return {
    success:true,productId:productId,sku:product.sku,
    warehouses:MN_DB.all('Warehouses').filter(row=>String(row.status)==='ACTIVE').map(warehouse=>{
      const onHand=mnInventoryGetOnHand_(warehouse.warehouse_id,productId);
      const reserved=mnInventoryGetReserved_(warehouse.warehouse_id,productId);
      return {warehouseId:warehouse.warehouse_id,warehouseCode:warehouse.warehouse_code,
        warehouseName:warehouse.warehouse_name,onHand:onHand,reserved:reserved,
        available:onHand-reserved};
    })
  };
}

/** Create a commitment against a KiotViet source line; it is not physical stock. */
function mnInventoryCreateInboundReservation_(input,principal) {
  mnInventoryRequire_(principal,'ALLOCATION.CREATE');
  input=input||{};
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const kvItem=MN_DB.byId('KVSourceItems',mnCatalogText_(input.kv_item_id,'dòng nguồn KiotViet'));
  const orderItem=MN_DB.byId('SalesOrderItems',mnCatalogText_(input.order_item_id,'dòng đơn bán'));
  mnAssert_(kvItem&&orderItem,'Không tìm thấy dòng nguồn hoặc dòng đơn bán.');
  const sourceOrder=MN_DB.byId('KVSourceOrders',kvItem.kv_order_id);
  mnAssert_(sourceOrder&&String(sourceOrder.source_scope_code)==='MN_PPTANSAIGON',
    'Dòng nguồn không thuộc phạm vi MN_PPTANSAIGON.');
  const order=MN_DB.byId('SalesOrders',orderItem.sales_order_id);
  mnAuthzRequireOrderScope_(principal,order.sales_order_id);
  mnAssert_(['CONFIRMED','WAITING_INBOUND','PARTIALLY_ALLOCATED','ALLOCATED'].includes(String(order.fulfillment_status)),
    'Chỉ tạo cam kết hàng chờ về cho đơn đã xác nhận.');
  const product=MN_DB.byId('Products',orderItem.product_id);
  const unit=MN_DB.byId('Units',orderItem.unit_id);
  mnAssert_(product&&unit,'Thiếu sản phẩm hoặc đơn vị nội bộ.');
  mnInventorySourceItemMatches_(kvItem,product,unit);
  const quantity=mnInventoryQty_(input.quantity_committed,'Số lượng cam kết',false);
  const keyHash=mnOrderHash_(key);
  const requestHash=mnOrderHash_({kv_item_id:kvItem.kv_item_id,order_item_id:orderItem.order_item_id,quantity:quantity});
  const id='INB-'+mnOrderHash_({key_hash:keyHash,request_hash:requestHash}).slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const idemKey='INBOUND_RESERVE:'+keyHash;
    const idem=MN_DB.idempotencyGet_(idemKey);
    if (idem) {
      mnAssert_(idem.result.requestHash===requestHash,'idempotency_key đã dùng cho cam kết khác.');
      return Object.assign({replayed:true},idem.result);
    }
    const existingByKey=MN_DB.all('InboundReservations').find(row=>{
      try { return JSON.parse(row.reason||'{}')._mn_idempotency.key_hash===keyHash; }
      catch(e) { return false; }
    });
    if (existingByKey) {
      const meta=JSON.parse(existingByKey.reason||'{}')._mn_idempotency;
      mnAssert_(meta.request_hash===requestHash && String(existingByKey.inbound_reservation_id)===id,
        'idempotency_key đã được dùng cho cam kết hàng chờ về khác.');
      const replayStatus=mnInventoryRefreshOrderFulfillment_(order.sales_order_id,principal.userId);
      const replay={success:true,inboundReservationId:id,orderId:order.sales_order_id,
        quantityCommitted:quantity,fulfillmentStatus:replayStatus,requestHash:requestHash};
      MN_DB.idempotencyPut_(idemKey,replay);
      return Object.assign({replayed:true},replay);
    }
    const existingReservation=MN_DB.byId('InboundReservations',id);
    if (existingReservation) {
      mnAssert_(String(existingReservation.kv_item_id)===String(kvItem.kv_item_id) &&
        String(existingReservation.order_item_id)===String(orderItem.order_item_id) &&
        Number(existingReservation.quantity_committed)===quantity,
        'Inbound reservation idempotent hiện có không khớp nội dung.');
      const existingStatus=mnInventoryRefreshOrderFulfillment_(order.sales_order_id,principal.userId);
      const replay={success:true,inboundReservationId:id,orderId:order.sales_order_id,
        quantityCommitted:quantity,fulfillmentStatus:existingStatus,requestHash:requestHash};
      MN_DB.idempotencyPut_(idemKey,replay);
      return Object.assign({replayed:true},replay);
    }
    const sourceCommitted=MN_DB.all('InboundReservations').filter(row=>
      String(row.kv_item_id)===String(kvItem.kv_item_id) &&
      !['RELEASED','CANCELLED'].includes(String(row.reservation_status))
    ).reduce((sum,row)=>sum+Number(row.quantity_committed),0);
    mnAssert_(sourceCommitted+quantity<=Number(kvItem.source_quantity),
      'Tổng cam kết vượt số lượng của dòng nguồn KiotViet.');
    const allocated=MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===String(orderItem.order_item_id))
      .reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0);
    const inboundPending=MN_DB.all('InboundReservations').filter(row=>
      String(row.order_item_id)===String(orderItem.order_item_id) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_committed)-Number(row.quantity_received_linked||0)),0);
    const target=Math.max(0,Number(orderItem.quantity_confirmed)-Number(orderItem.quantity_delivered||0)-Number(orderItem.quantity_returned||0));
    mnAssert_(allocated+inboundPending+quantity<=target,
      'Cam kết hàng chờ về vượt số lượng đơn còn cần giao.');
    const row=MN_DB.insertUnlocked_('InboundReservations',{
      inbound_reservation_id:id,kv_item_id:kvItem.kv_item_id,
      order_item_id:orderItem.order_item_id,quantity_committed:quantity,
      quantity_received_linked:0,reservation_status:'ACTIVE',
      created_at:mnNow_(),created_by:principal.userId,released_at:'',
      reason:JSON.stringify({_mn_idempotency:{key_hash:keyHash,request_hash:requestHash},
        user_reason:String(input.reason||'')})
    },principal.userId).data;
    const status=mnInventoryRefreshOrderFulfillment_(order.sales_order_id,principal.userId);
    const result={success:true,inboundReservationId:row.inbound_reservation_id,
      orderId:order.sales_order_id,quantityCommitted:quantity,fulfillmentStatus:status,
      requestHash:requestHash};
    MN_DB.idempotencyPut_(idemKey,result);
    return result;
  });
}

/**
 * Allocate received stock to confirmed order lines, FIFO by receipt date.
 * Same idempotency key resumes missing AllocationEvents/StockReservations.
 */
function mnInventoryAllocateOrder_(orderId,warehouseId,idempotencyKey,principal) {
  mnInventoryRequire_(principal,'ALLOCATION.CREATE');
  const key=mnCatalogText_(idempotencyKey,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng.');
  mnAuthzRequireOrderScope_(principal,orderId);
  mnAssert_(['CONFIRMED','WAITING_INBOUND','PARTIALLY_ALLOCATED','ALLOCATED'].includes(String(order.fulfillment_status)),
    'Đơn chưa ở trạng thái có thể phân bổ.');
  const warehouse=MN_DB.byId('Warehouses',warehouseId);
  mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE','Kho không hoạt động.');
  const keyHash=mnOrderHash_(key);
  const requestHash=mnOrderHash_({order_id:orderId,warehouse_id:warehouseId});
  const idemKey='ALLOCATE_ORDER:'+keyHash;
  return MN_DB.withLock(()=>{
    const idem=MN_DB.idempotencyGet_(idemKey);
    if (idem) {
      mnAssert_(idem.result.requestHash===requestHash,'idempotency_key đã dùng cho thao tác phân bổ khác.');
      return Object.assign({replayed:true},idem.result);
    }
    // Repair artifacts for any Allocation rows already written by an interrupted attempt.
    const keyAllocations=MN_DB.all('Allocations').filter(row=>
      String(row.notes||'').startsWith('ORDER_ALLOC|'+keyHash+'|')
    );
    keyAllocations.forEach(row=>{
      mnAssert_(String(row.notes)==='ORDER_ALLOC|'+keyHash+'|'+requestHash,
        'idempotency_key đã được dùng cho một đơn/kho khác.');
      const item=MN_DB.byId('SalesOrderItems',row.order_item_id);
      const receiptItem=MN_DB.byId('StockReceiptItems',row.receipt_item_id);
      const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
      mnAssert_(item&&String(item.sales_order_id)===String(orderId) && receipt &&
        String(receipt.warehouse_id)===String(warehouseId),
        'Allocation cũ không khớp phạm vi yêu cầu idempotent.');
      mnInventoryEnsureAllocationArtifacts_(row,principal.userId,'ALLOCATE',
        'SALES_ORDER',orderId,'Resume interrupted order allocation');
    });
    const orderItems=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
    orderItems.forEach(orderItem=>{
      const target=Math.max(0,Number(orderItem.quantity_confirmed)-Number(orderItem.quantity_delivered||0)-Number(orderItem.quantity_returned||0));
      const allocations=MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===String(orderItem.order_item_id));
      const physicalOutstanding=allocations.reduce((sum,row)=>
        sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0
      );
      const inboundPending=MN_DB.all('InboundReservations').filter(row=>
        String(row.order_item_id)===String(orderItem.order_item_id) &&
        ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
      ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_committed)-Number(row.quantity_received_linked||0)),0);
      let need=Math.max(0,target-physicalOutstanding-inboundPending);
      if (need<=0) return;
      const receipts=MN_DB.all('StockReceiptItems').filter(item=>
        String(item.product_id)===String(orderItem.product_id)
      ).map(item=>({item:item,receipt:MN_DB.byId('StockReceipts',item.receipt_id)}))
        .filter(x=>x.receipt && String(x.receipt.warehouse_id)===String(warehouseId) &&
          String(x.receipt.receipt_status)==='RECEIVED')
        .sort((a,b)=>String(a.receipt.received_at||a.receipt.created_at)
          .localeCompare(String(b.receipt.received_at||b.receipt.created_at)));
      receipts.forEach(candidate=>{
        if (need<=0) return;
        const receiptItem=candidate.item;
        const accepted=mnInventoryAcceptedQty_(receiptItem);
        const consumed=MN_DB.all('Allocations').filter(row=>
          String(row.receipt_item_id)===String(receiptItem.receipt_item_id)
        ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_released||0)),0);
        const available=Math.max(0,accepted-consumed);
        const quantity=Math.min(need,available);
        if (quantity<=0) return;
        const allocationId='ALC-'+mnOrderHash_({
          key_hash:keyHash,receipt_item_id:receiptItem.receipt_item_id,
          order_item_id:orderItem.order_item_id
        }).slice(0,28).toUpperCase();
        let allocation=MN_DB.byId('Allocations',allocationId);
        if (!allocation) {
          allocation=MN_DB.insertUnlocked_('Allocations',{
            allocation_id:allocationId,receipt_item_id:receiptItem.receipt_item_id,
            order_item_id:orderItem.order_item_id,quantity_allocated:quantity,
            quantity_fulfilled:0,quantity_released:0,allocation_status:'RESERVED',
            allocated_at:mnNow_(),allocated_by:principal.userId,
            notes:'ORDER_ALLOC|'+keyHash+'|'+requestHash
          },principal.userId).data;
        } else {
          mnAssert_(Number(allocation.quantity_allocated)===quantity,
            'Allocation idempotent hiện có không khớp số lượng dự kiến.');
        }
        mnInventoryEnsureAllocationArtifacts_(allocation,principal.userId,'ALLOCATE',
          'SALES_ORDER',orderId,'Phân bổ tồn thực nhận cho đơn bán');
        need-=Number(allocation.quantity_allocated);
      });
    });
    const allocatedNow=MN_DB.all('Allocations').filter(row=>
      String(row.notes||'')==='ORDER_ALLOC|'+keyHash+'|'+requestHash
    ).reduce((sum,row)=>sum+Number(row.quantity_allocated),0);
    const remainingTotal=orderItems.reduce((sum,item)=>{
      const target=Math.max(0,Number(item.quantity_confirmed)-Number(item.quantity_delivered||0)-Number(item.quantity_returned||0));
      const allocations=MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===String(item.order_item_id));
      const physical=allocations.reduce((n,row)=>n+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0);
      const inbound=MN_DB.all('InboundReservations').filter(row=>String(row.order_item_id)===String(item.order_item_id) &&
        ['ACTIVE','PARTIAL'].includes(String(row.reservation_status)))
        .reduce((n,row)=>n+Math.max(0,Number(row.quantity_committed)-Number(row.quantity_received_linked||0)),0);
      return sum+Math.max(0,target-physical-inbound);
    },0);
    const status=mnInventoryRefreshOrderFulfillment_(orderId,principal.userId);
    const result={success:true,orderId:orderId,warehouseId:warehouseId,
      allocatedQuantity:allocatedNow,remainingUnallocated:remainingTotal,
      fulfillmentStatus:status,requestHash:requestHash};
    MN_DB.idempotencyPut_(idemKey,result);
    return result;
  });
}

/** Release unfulfilled physical allocations and outstanding inbound commitments before order cancellation. */
function mnInventoryReleaseOrderReservations_(orderId,reason,principal) {
  mnInventoryRequire_(principal,'ALLOCATION.RELEASE');
  mnAuthzRequireOrderScope_(principal,orderId);
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do giải phóng giữ chỗ.');
  return MN_DB.withLock(()=>{
    const items=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
    const itemIds=new Set(items.map(row=>String(row.order_item_id)));
    let allocationCount=0,reservationCount=0,inboundCount=0,releasedQuantity=0;
    // Mark inbound commitments released first. A retry then cannot auto-convert
    // a receipt into an order allocation while the release is being recovered.

    const allocations=MN_DB.all('Allocations').filter(row=>itemIds.has(String(row.order_item_id)));
    allocations.forEach(allocation=>{
      const outstanding=Math.max(0,Number(allocation.quantity_allocated)-
        Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
      if (outstanding>0) {
        MN_DB.updateUnlocked_('Allocations',allocation.allocation_id,{
          quantity_released:Number(allocation.quantity_released||0)+outstanding,
          allocation_status:'RELEASED'
        },principal.userId,String(reason).trim());
        allocationCount++;releasedQuantity+=outstanding;
      }
      const releasedTotal=Number(allocation.quantity_released||0)+outstanding;
      const allocationEventType=String(allocation.notes||'').startsWith('INBOUND_RESERVATION:')?'RECEIVE':'ALLOCATE';
      if (!MN_DB.byId('AllocationEvents',String(allocation.allocation_id)+':'+allocationEventType)) {
        mnInventoryAllocationEvent_(allocation.allocation_id,allocationEventType,
          Number(allocation.quantity_allocated),0,Number(allocation.quantity_allocated),
          principal.userId,'Repair missing allocation event before release',
          'SALES_ORDER',orderId);
      }
      if (releasedTotal>0 && !MN_DB.byId('AllocationEvents',String(allocation.allocation_id)+':RELEASE')) {
        mnInventoryAllocationEvent_(allocation.allocation_id,'RELEASE',-releasedTotal,
          Number(allocation.quantity_allocated)-Number(allocation.quantity_fulfilled||0),
          Number(allocation.quantity_allocated)-Number(allocation.quantity_fulfilled||0)-releasedTotal,
          principal.userId,String(reason).trim(),'SALES_ORDER',orderId);
      }
      const reservationId=String(allocation.allocation_id)+':SR';
      const reservation=MN_DB.byId('StockReservations',reservationId);
      if (reservation) {
        const desiredReleased=Number(allocation.quantity_released||0)+outstanding;
        const desiredStatus=allocation.allocation_status==='FULFILLED'?'FULFILLED':'RELEASED';
        if (Number(reservation.quantity_released||0)!==desiredReleased ||
            String(reservation.reservation_status)!==desiredStatus) {
          MN_DB.updateUnlocked_('StockReservations',reservationId,{
            quantity_fulfilled:Number(allocation.quantity_fulfilled||0),
            quantity_released:desiredReleased,
            reservation_status:desiredStatus,
            released_at:desiredStatus==='RELEASED'?(reservation.released_at||mnNow_()):reservation.released_at
          },principal.userId,String(reason).trim());
          reservationCount++;
        }
      } else if (allocation.quantity_allocated>0) {
        const receiptItem=MN_DB.byId('StockReceiptItems',allocation.receipt_item_id);
        const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
        mnAssert_(receiptItem&&receipt,'Allocation thiếu phiếu nhập nguồn; cần đối soát.');
        MN_DB.insertUnlocked_('StockReservations',{
          stock_reservation_id:reservationId,warehouse_id:receipt.warehouse_id,
          product_id:receiptItem.product_id,order_item_id:allocation.order_item_id,
          quantity_reserved:Number(allocation.quantity_allocated),
          quantity_fulfilled:Number(allocation.quantity_fulfilled||0),
          quantity_released:releasedTotal,
          reserved_at:allocation.allocated_at,reserved_by:allocation.allocated_by||'',
          released_at:allocation.allocation_status==='FULFILLED'?'':mnNow_(),
          reservation_status:allocation.allocation_status==='FULFILLED'?'FULFILLED':'RELEASED'
        },principal.userId);
        reservationCount++;
      }
    });
    const stockReservations=MN_DB.all('StockReservations').filter(row=>
      itemIds.has(String(row.order_item_id)) &&
      !allocations.some(a=>String(a.allocation_id)+':SR'===String(row.stock_reservation_id))
    );
    stockReservations.forEach(reservation=>{
      const outstanding=Math.max(0,Number(reservation.quantity_reserved)-
        Number(reservation.quantity_fulfilled||0)-Number(reservation.quantity_released||0));
      if (outstanding<=0) return;
      MN_DB.updateUnlocked_('StockReservations',reservation.stock_reservation_id,{
        quantity_released:Number(reservation.quantity_released||0)+outstanding,
        reservation_status:'RELEASED',released_at:mnNow_()
      },principal.userId,String(reason).trim());
      reservationCount++;releasedQuantity+=outstanding;
    });
    MN_DB.all('InboundReservations').filter(row=>
      itemIds.has(String(row.order_item_id)) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    ).forEach(inbound=>{
      MN_DB.updateUnlocked_('InboundReservations',inbound.inbound_reservation_id,{
        reservation_status:'RELEASED',released_at:mnNow_(),
        reason:String(reason).trim()
      },principal.userId,String(reason).trim());
      inboundCount++;
    });
    const status=mnInventoryRefreshOrderFulfillment_(orderId,principal.userId);
    return {success:true,orderId:orderId,allocationsReleased:allocationCount,
      stockReservationsReleased:reservationCount,inboundReservationsReleased:inboundCount,
      quantityReleased:releasedQuantity,fulfillmentStatus:status};
  });
}


/** Warehouse requests an adjustment; Admin must approve it separately. */
function mnInventoryRequestStockAdjustment_(input,principal) {
  mnInventoryRequire_(principal,'STOCK_ADJUSTMENT.REQUEST');
  input=input||{};
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const warehouse=MN_DB.byId('Warehouses',mnCatalogText_(input.warehouse_id,'kho'));
  const product=MN_DB.byId('Products',mnCatalogText_(input.product_id,'sản phẩm'));
  const unit=MN_DB.byId('Units',mnCatalogText_(input.unit_id,'đơn vị'));
  mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE'&&
    mnCatalogActive_(product)&&mnCatalogActive_(unit),'Kho/sản phẩm/đơn vị không hoạt động.');
  mnAssert_(String(product.unit_id)===String(unit.unit_id),
    'Điều chỉnh tồn phải dùng đơn vị tồn kho cơ sở của sản phẩm.');
  const quantityChange=Number(input.quantity_change);
  mnAssert_(Number.isFinite(quantityChange)&&quantityChange!==0,
    'quantity_change phải là số khác 0.');
  const reason=mnCatalogText_(input.reason,'lý do điều chỉnh');
  const keyHash=mnOrderHash_(key);
  const requestHash=mnOrderHash_({
    warehouse_id:warehouse.warehouse_id,product_id:product.product_id,
    unit_id:unit.unit_id,quantity_change:quantityChange,reason:reason
  });
  const code='ADJ-'+keyHash.slice(0,24).toUpperCase();
  return MN_DB.withLock(()=>{
    const existing=MN_DB.all('StockAdjustmentRequests').find(row=>String(row.adjustment_code)===code);
    if (existing) {
      mnAssert_(String(existing.warehouse_id)===String(warehouse.warehouse_id) &&
        String(existing.product_id)===String(product.product_id) &&
        String(existing.unit_id)===String(unit.unit_id) &&
        Number(existing.quantity_change)===quantityChange &&
        String(existing.reason)===reason,
        'idempotency_key đã được dùng cho yêu cầu điều chỉnh khác.');
      return {success:true,recovered:true,adjustmentRequestId:existing.adjustment_request_id,
        adjustmentCode:existing.adjustment_code,status:existing.request_status};
    }
    const row=MN_DB.insertUnlocked_('StockAdjustmentRequests',{
      adjustment_request_id:mnId_(),adjustment_code:code,
      warehouse_id:warehouse.warehouse_id,product_id:product.product_id,
      unit_id:unit.unit_id,quantity_change:quantityChange,reason:reason,
      request_status:'REQUESTED',requested_by:principal.userId,
      requested_at:mnNow_(),reviewed_by:'',reviewed_at:'',
      review_note:'',applied_movement_id:'',applied_at:''
    },principal.userId).data;
    return {success:true,adjustmentRequestId:row.adjustment_request_id,
      adjustmentCode:row.adjustment_code,status:row.request_status};
  });
}

/** Two-person approval; negative adjustments cannot reduce stock below reserved quantity. */
function mnInventoryReviewStockAdjustment_(adjustmentRequestId,decision,reviewNote,principal) {
  mnInventoryRequire_(principal,'STOCK_ADJUSTMENT.APPROVE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được duyệt điều chỉnh tồn.');
  decision=String(decision||'').toUpperCase();
  mnAssert_(['APPROVE','REJECT'].includes(decision),'Quyết định duyệt không hợp lệ.');
  return MN_DB.withLock(()=>{
    let request=MN_DB.byId('StockAdjustmentRequests',adjustmentRequestId);
    mnAssert_(request,'Không tìm thấy yêu cầu điều chỉnh tồn.');
    if (request.request_status==='APPLIED') {
      return {success:true,unchanged:true,adjustmentRequestId:adjustmentRequestId,
        status:'APPLIED',movementId:request.applied_movement_id};
    }
    if (request.request_status==='REJECTED') {
      mnAssert_(decision==='REJECT','Yêu cầu đã bị từ chối; không thể duyệt lại trực tiếp.');
      return {success:true,unchanged:true,adjustmentRequestId:adjustmentRequestId,status:'REJECTED'};
    }
    mnAssert_(['REQUESTED','APPROVED'].includes(String(request.request_status)),
      'Trạng thái yêu cầu không cho phép duyệt.');
    mnAssert_(String(request.requested_by)!==String(principal.userId),
      'Người tạo yêu cầu không được tự duyệt điều chỉnh.');
    if (decision==='REJECT') {
      mnAssert_(request.request_status==='REQUESTED','Không thể từ chối sau khi đã phê duyệt.');
      MN_DB.updateUnlocked_('StockAdjustmentRequests',adjustmentRequestId,{
        request_status:'REJECTED',reviewed_by:principal.userId,
        reviewed_at:mnNow_(),review_note:String(reviewNote||'').trim()
      },principal.userId,'Reject stock adjustment');
      return {success:true,adjustmentRequestId:adjustmentRequestId,status:'REJECTED'};
    }
    if (request.request_status==='APPROVED') {
      mnAssert_(String(request.reviewed_by)===String(principal.userId),
        'Yêu cầu đã được Admin khác duyệt; người duyệt ban đầu phải hoàn tất hoặc xử lý đối soát.');
    }
    const warehouse=MN_DB.byId('Warehouses',request.warehouse_id);
    const product=MN_DB.byId('Products',request.product_id);
    mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE'&&mnCatalogActive_(product),
      'Kho hoặc sản phẩm không còn hoạt động.');
    const movementId=String(adjustmentRequestId)+':APPLY';
    let movement=MN_DB.byId('StockMovements',movementId);
    if (!movement) {
      const before=mnInventoryGetOnHand_(request.warehouse_id,request.product_id);
      const reserved=mnInventoryGetReserved_(request.warehouse_id,request.product_id);
      const after=before+Number(request.quantity_change);
      mnAssert_(after>=0,'Điều chỉnh sẽ làm tồn kho âm.');
      mnAssert_(after>=reserved,'Không thể giảm tồn thấp hơn lượng đã giữ chỗ/phân bổ.');
      if (request.request_status==='REQUESTED') {
        request=MN_DB.updateUnlocked_('StockAdjustmentRequests',adjustmentRequestId,{
          request_status:'APPROVED',reviewed_by:principal.userId,
          reviewed_at:mnNow_(),review_note:String(reviewNote||'').trim()
        },principal.userId,'Approve stock adjustment').data;
      }
      movement=MN_DB.insertUnlocked_('StockMovements',{
        movement_id:movementId,warehouse_id:request.warehouse_id,
        product_id:request.product_id,movement_type:'ADJUSTMENT',
        quantity_change:Number(request.quantity_change),
        quantity_before:before,quantity_after:after,
        reference_type:'STOCK_ADJUSTMENT_REQUEST',
        reference_id:adjustmentRequestId,movement_at:mnNow_(),
        performed_by:principal.userId,reason:request.reason
      },principal.userId).data;
    } else {
      mnAssert_(String(movement.reference_id)===String(adjustmentRequestId) &&
        Number(movement.quantity_change)===Number(request.quantity_change),
        'StockMovement điều chỉnh đã tồn tại nhưng không khớp yêu cầu.');
    }
    MN_DB.updateUnlocked_('StockAdjustmentRequests',adjustmentRequestId,{
      request_status:'APPLIED',reviewed_by:request.reviewed_by||principal.userId,
      reviewed_at:request.reviewed_at||mnNow_(),
      review_note:request.review_note||String(reviewNote||'').trim(),
      applied_movement_id:movementId,applied_at:mnNow_()
    },principal.userId,'Apply approved stock adjustment');
    return {success:true,adjustmentRequestId:adjustmentRequestId,
      status:'APPLIED',movementId:movementId,
      quantityChange:Number(request.quantity_change)};
  });
}

function mnInventoryGetStaffWorkspace_(principal) {
  mnInventoryRequire_(principal,'INVENTORY.READ');
  const isAdmin=mnAuthzHasRole_(principal,'ADMIN');
  const isWarehouse=mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH');
  const isSales=mnAuthzHasRole_(principal,'SALES');
  mnAssert_(isAdmin||isWarehouse||isSales,
    'Chỉ nhân sự nội bộ được xem dữ liệu tồn kho.');
  const usersById={};
  MN_DB.all('Users').forEach(u=>{usersById[String(u.user_id)]=u;});
  const productsById={};
  MN_DB.all('Products').forEach(p=>{productsById[String(p.product_id)]=p;});
  const unitsById={};
  MN_DB.all('Units').forEach(u=>{unitsById[String(u.unit_id)]=u;});
  const warehousesRaw=MN_DB.all('Warehouses').slice().sort((a,b)=>
    String(a.warehouse_code||'').localeCompare(String(b.warehouse_code||''))
  );
  const warehousesById={};
  const warehouses=warehousesRaw.map(row=>{
    warehousesById[String(row.warehouse_id)]=row;
    const mgr=usersById[String(row.manager_user_id)]||{};
    return {
      warehouseId:row.warehouse_id,warehouseCode:row.warehouse_code,
      warehouseName:row.warehouse_name||row.warehouse_code,
      address:row.address_text||'',
      latitude:row.latitude===''||row.latitude==null?'':Number(row.latitude),
      longitude:row.longitude===''||row.longitude==null?'':Number(row.longitude),
      managerUserId:row.manager_user_id||'',
      managerName:mgr.full_name||mgr.username||'',status:row.status||'INACTIVE',
      createdAt:row.created_at||'',updatedAt:row.updated_at||''
    };
  });

  // Compute O(M+A) stock balance summary across warehouses & products.
  const onHandMap={};
  const reservedMap={};
  MN_DB.all('StockMovements').forEach(m=>{
    const key=String(m.warehouse_id)+'|'+String(m.product_id);
    onHandMap[key]=(onHandMap[key]||0)+Number(m.quantity_change||0);
  });
  const receiptItems=MN_DB.all('StockReceiptItems');
  const receiptsRaw=MN_DB.all('StockReceipts');
  const receiptById={};
  receiptsRaw.forEach(r=>{receiptById[String(r.receipt_id)]=r;});
  const receiptItemById={};
  const itemsByReceiptId={};
  receiptItems.forEach(it=>{
    receiptItemById[String(it.receipt_item_id)]=it;
    const rid=String(it.receipt_id);
    if(!itemsByReceiptId[rid]) itemsByReceiptId[rid]=[];
    itemsByReceiptId[rid].push(it);
  });
  const allocResIds=new Set();
  MN_DB.all('Allocations').forEach(a=>{
    allocResIds.add(String(a.allocation_id)+':SR');
    const ri=receiptItemById[String(a.receipt_item_id)];
    const rc=ri?receiptById[String(ri.receipt_id)]:null;
    if(!rc) return;
    const out=Math.max(0,Number(a.quantity_allocated||0)-Number(a.quantity_fulfilled||0)-Number(a.quantity_released||0));
    if(out<=0) return;
    const key=String(rc.warehouse_id)+'|'+String(ri.product_id);
    reservedMap[key]=(reservedMap[key]||0)+out;
  });
  MN_DB.all('StockReservations').forEach(sr=>{
    if(allocResIds.has(String(sr.stock_reservation_id))) return;
    const out=Math.max(0,Number(sr.quantity_reserved||0)-Number(sr.quantity_fulfilled||0)-Number(sr.quantity_released||0));
    if(out<=0) return;
    const key=String(sr.warehouse_id)+'|'+String(sr.product_id);
    reservedMap[key]=(reservedMap[key]||0)+out;
  });

  const keySet=new Set(Object.keys(onHandMap).concat(Object.keys(reservedMap)));
  const balances=[];
  const productTotals={};
  keySet.forEach(k=>{
    const sep=k.indexOf('|');
    const wid=k.slice(0,sep),pid=k.slice(sep+1);
    const onHand=onHandMap[k]||0,reserved=reservedMap[k]||0;
    const available=onHand-reserved;
    if(!onHand&&!reserved) return;
    const wh=warehousesById[wid]||{},pr=productsById[pid]||{};
    balances.push({
      warehouseId:wid,warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
      productId:pid,sku:pr.sku||'',productName:pr.product_name||'',
      onHand,reserved,available
    });
    if(!productTotals[pid]) productTotals[pid]={onHand:0,reserved:0,available:0};
    productTotals[pid].onHand+=onHand;
    productTotals[pid].reserved+=reserved;
    productTotals[pid].available+=available;
  });
  balances.sort((a,b)=>String(a.warehouseCode).localeCompare(String(b.warehouseCode))||String(a.sku).localeCompare(String(b.sku)));

  const canManageOps=isAdmin||isWarehouse;
  const receipts=canManageOps?receiptsRaw.slice().sort((a,b)=>
    Date.parse(b.created_at||b.received_at||0)-Date.parse(a.created_at||a.received_at||0)
  ).slice(0,80).map(r=>{
    const wh=warehousesById[String(r.warehouse_id)]||{};
    const recUser=usersById[String(r.received_by)]||{};
    const chkUser=usersById[String(r.checked_by)]||{};
    const rItems=itemsByReceiptId[String(r.receipt_id)]||[];
    let userNote='';
    try {
      const parsed=JSON.parse(r.notes||'{}');
      userNote=parsed&&parsed.user_note!=null?String(parsed.user_note):String(r.notes||'');
    } catch(e) { userNote=String(r.notes||''); }
    return {
      receiptId:r.receipt_id,receiptCode:r.receipt_code,
      warehouseId:r.warehouse_id,warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
      sourceType:r.source_type,sourceReferenceId:r.source_reference_id||'',
      receiptStatus:r.receipt_status,receivedAt:r.received_at||'',createdAt:r.created_at||'',
      updatedAt:r.updated_at||'',
      receivedByName:recUser.full_name||recUser.username||'',
      checkedByName:chkUser.full_name||chkUser.username||'',
      notes:userNote,itemCount:rItems.length,
      totalReceived:rItems.reduce((s,it)=>s+Number(it.quantity_received||0),0),
      items:rItems.map(it=>{
        const pr=productsById[String(it.product_id)]||{};
        const un=unitsById[String(it.unit_id)]||{};
        return {
          receiptItemId:it.receipt_item_id,productId:it.product_id,
          sku:pr.sku||'',productName:pr.product_name||'',
          unitId:it.unit_id,unitCode:un.unit_code||'',unitName:un.unit_name||'',
          quantityExpected:Number(it.quantity_expected||0),
          quantityReceived:Number(it.quantity_received||0),
          quantityDamaged:Number(it.quantity_damaged||0),
          quantityRejected:Number(it.quantity_rejected||0),
          notes:it.notes||''
        };
      })
    };
  }):[];

  const adjustments=canManageOps?MN_DB.all('StockAdjustmentRequests').slice().sort((a,b)=>
    Date.parse(b.requested_at||0)-Date.parse(a.requested_at||0)
  ).slice(0,80).map(adj=>{
    const wh=warehousesById[String(adj.warehouse_id)]||{};
    const pr=productsById[String(adj.product_id)]||{};
    const un=unitsById[String(adj.unit_id)]||{};
    const reqBy=usersById[String(adj.requested_by)]||{};
    const revBy=usersById[String(adj.reviewed_by)]||{};
    return {
      adjustmentRequestId:adj.adjustment_request_id,adjustmentCode:adj.adjustment_code,
      warehouseId:adj.warehouse_id,warehouseName:wh.warehouse_name||wh.warehouse_code||'',
      productId:adj.product_id,sku:pr.sku||'',productName:pr.product_name||'',
      unitId:adj.unit_id,unitName:un.unit_name||un.unit_code||'',
      quantityChange:Number(adj.quantity_change||0),reason:adj.reason||'',
      requestStatus:adj.request_status,requestedBy:adj.requested_by||'',
      requestedByName:reqBy.full_name||reqBy.username||'',
      requestedAt:adj.requested_at||'',reviewedByName:revBy.full_name||revBy.username||'',
      reviewedAt:adj.reviewed_at||'',reviewNote:adj.review_note||''
    };
  }):[];

  const movements=canManageOps?MN_DB.all('StockMovements').slice().sort((a,b)=>
    Date.parse(b.movement_at||0)-Date.parse(a.movement_at||0)
  ).slice(0,80).map(m=>{
    const wh=warehousesById[String(m.warehouse_id)]||{};
    const pr=productsById[String(m.product_id)]||{};
    const actor=usersById[String(m.performed_by)]||{};
    return {
      movementId:m.movement_id,warehouseId:m.warehouse_id,
      warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
      productId:m.product_id,sku:pr.sku||'',productName:pr.product_name||'',
      movementType:m.movement_type,quantityChange:Number(m.quantity_change||0),
      quantityBefore:Number(m.quantity_before||0),quantityAfter:Number(m.quantity_after||0),
      referenceType:m.reference_type||'',referenceId:m.reference_id||'',
      movementAt:m.movement_at||'',performedByName:actor.full_name||actor.username||'',
      reason:m.reason||''
    };
  }):[];

  let reservations=[];
  if(canManageOps) {
    const orderItemsById={},ordersById={};
    MN_DB.all('SalesOrderItems').forEach(oi=>{orderItemsById[String(oi.order_item_id)]=oi;});
    MN_DB.all('SalesOrders').forEach(o=>{ordersById[String(o.sales_order_id)]=o;});
    MN_DB.all('Allocations').forEach(a=>{
      const ri=receiptItemById[String(a.receipt_item_id)]||{};
      const rc=ri.receipt_id?(receiptById[String(ri.receipt_id)]||{}):{};
      const wh=rc.warehouse_id?(warehousesById[String(rc.warehouse_id)]||{}):{};
      const oi=orderItemsById[String(a.order_item_id)]||{};
      const o=oi.sales_order_id?(ordersById[String(oi.sales_order_id)]||{}):{};
      const pr=ri.product_id?(productsById[String(ri.product_id)]||{}):{};
      const tot=Number(a.quantity_allocated||0),ful=Number(a.quantity_fulfilled||0),rel=Number(a.quantity_released||0);
      reservations.push({
        type:'ALLOCATION',id:a.allocation_id,status:a.allocation_status,
        warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
        receiptCode:rc.receipt_code||'',orderId:o.sales_order_id||'',orderCode:o.order_code||'',
        sku:pr.sku||oi.sku_snapshot||'',productName:pr.product_name||oi.product_name_snapshot||'',
        quantityTotal:tot,quantityFulfilled:ful,quantityReleased:rel,
        remaining:Math.max(0,tot-ful-rel),timestamp:a.allocated_at||'',notes:a.notes||''
      });
    });
    MN_DB.all('StockReservations').forEach(sr=>{
      if(allocResIds.has(String(sr.stock_reservation_id))) return;
      const wh=warehousesById[String(sr.warehouse_id)]||{};
      const oi=orderItemsById[String(sr.order_item_id)]||{};
      const o=oi.sales_order_id?(ordersById[String(oi.sales_order_id)]||{}):{};
      const pr=productsById[String(sr.product_id)]||{};
      const tot=Number(sr.quantity_reserved||0),ful=Number(sr.quantity_fulfilled||0),rel=Number(sr.quantity_released||0);
      reservations.push({
        type:'STOCK_RESERVATION',id:sr.stock_reservation_id,status:sr.reservation_status,
        warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
        receiptCode:'',orderId:o.sales_order_id||'',orderCode:o.order_code||'',
        sku:pr.sku||oi.sku_snapshot||'',productName:pr.product_name||oi.product_name_snapshot||'',
        quantityTotal:tot,quantityFulfilled:ful,quantityReleased:rel,
        remaining:Math.max(0,tot-ful-rel),timestamp:sr.reserved_at||'',notes:''
      });
    });
    MN_DB.all('InboundReservations').forEach(ir=>{
      const oi=orderItemsById[String(ir.order_item_id)]||{};
      const o=oi.sales_order_id?(ordersById[String(oi.sales_order_id)]||{}):{};
      const pr=oi.product_id?(productsById[String(oi.product_id)]||{}):{};
      const tot=Number(ir.quantity_committed||0),ful=Number(ir.quantity_received_linked||0);
      reservations.push({
        type:'INBOUND',id:ir.inbound_reservation_id,status:ir.reservation_status,
        warehouseCode:'INBOUND',warehouseName:'KV:' + String(ir.kv_item_id||'').slice(0,12),
        receiptCode:'',orderId:o.sales_order_id||'',orderCode:o.order_code||'',
        sku:pr.sku||oi.sku_snapshot||'',productName:pr.product_name||oi.product_name_snapshot||'',
        quantityTotal:tot,quantityFulfilled:ful,quantityReleased:0,
        remaining:Math.max(0,tot-ful),timestamp:ir.created_at||'',notes:ir.reason||''
      });
    });
    reservations.sort((a,b)=>Date.parse(b.timestamp||0)-Date.parse(a.timestamp||0));
    reservations=reservations.slice(0,120);
  }

  let kvSourceItems=[],openOrderItems=[];
  if(canManageOps) {
    const kvOrdersById={};
    MN_DB.all('KVSourceOrders').forEach(ko=>{kvOrdersById[String(ko.kv_order_id)]=ko;});
    const inbByKvItem={},inbByOrderItem={},allocByOrderItem={};
    MN_DB.all('InboundReservations').forEach(ir=>{
      if(['RELEASED','CANCELLED'].includes(String(ir.reservation_status))) return;
      const comm=Number(ir.quantity_committed||0),rcv=Number(ir.quantity_received_linked||0);
      inbByKvItem[String(ir.kv_item_id)]=(inbByKvItem[String(ir.kv_item_id)]||0)+comm;
      if(['ACTIVE','PARTIAL'].includes(String(ir.reservation_status))) {
        inbByOrderItem[String(ir.order_item_id)]=(inbByOrderItem[String(ir.order_item_id)]||0)+Math.max(0,comm-rcv);
      }
    });
    MN_DB.all('Allocations').forEach(a=>{
      const rem=Math.max(0,Number(a.quantity_allocated||0)-Number(a.quantity_fulfilled||0)-Number(a.quantity_released||0));
      allocByOrderItem[String(a.order_item_id)]=(allocByOrderItem[String(a.order_item_id)]||0)+rem;
    });
    const kvOrdMap={},oiOrdMap={};
    MN_DB.all('SalesOrders').forEach(o=>{oiOrdMap[String(o.sales_order_id)]=o;});
    MN_DB.all('KVSourceItems').forEach(ki=>{
      const ko=kvOrdersById[String(ki.kv_order_id)]||{};
      if(String(ko.source_scope_code)!=='MN_PPTANSAIGON') return;
      const available=Math.max(0,Number(ki.source_quantity||0)-(inbByKvItem[String(ki.kv_item_id)]||0));
      if(available<=0) return;
      kvOrdMap[String(ki.kv_item_id)]={
        kvItemId:ki.kv_item_id,kvOrderId:ki.kv_order_id,
        sourceOrderCode:ko.source_order_code||ko.source_order_id||'',
        sourceCustomerName:ko.source_customer_name||'',
        sourceSku:ki.source_sku||'',sourceProductName:ki.source_product_name||'',
        sourceUnit:ki.source_unit||'',sourceQuantity:Number(ki.source_quantity||0),
        availableQty:available
      };
    });
    kvSourceItems=Object.values(kvOrdMap).slice(0,150);
    MN_DB.all('SalesOrderItems').forEach(oi=>{
      const o=oiOrdMap[String(oi.sales_order_id)]||{};
      if(!['CONFIRMED','WAITING_INBOUND','PARTIALLY_ALLOCATED','ALLOCATED'].includes(String(o.fulfillment_status))) return;
      const pr=productsById[String(oi.product_id)]||{};
      const target=Math.max(0,Number(oi.quantity_confirmed||0)-Number(oi.quantity_delivered||0)-Number(oi.quantity_returned||0));
      const committed=(allocByOrderItem[String(oi.order_item_id)]||0)+(inbByOrderItem[String(oi.order_item_id)]||0);
      const remainingToCommit=Math.max(0,target-committed);
      if(remainingToCommit<=0) return;
      openOrderItems.push({
        orderItemId:oi.order_item_id,orderId:oi.sales_order_id,
        orderCode:o.order_code||oi.sales_order_id,
        productId:oi.product_id,sku:pr.sku||oi.sku_snapshot||'',
        productName:pr.product_name||oi.product_name_snapshot||'',
        unitCode:oi.unit_snapshot||'',quantityConfirmed:Number(oi.quantity_confirmed||0),
        remainingToCommit:remainingToCommit
      });
    });
    openOrderItems=openOrderItems.slice(0,150);
  }

  return {success:true,warehouses,balances,productTotals,receipts,adjustments,movements,reservations,kvSourceItems,openOrderItems};
}
