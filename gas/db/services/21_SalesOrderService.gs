/**
 * MN_PPTANSAIGON – internal Sales Order domain service (Backend 2).
 *
 * Create is recoverable rather than ACID: the order header stores the complete
 * immutable item/price/tax/delivery snapshots. Deterministic child IDs allow a
 * retry with the same idempotency key to resume missing item/event writes.
 * Never describe Google Sheets multi-row writes as a database transaction.
 */

function mnOrderHash_(value) {
  const bytes=Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(value)
  );
  return bytes.map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}

function mnOrderMoney_(value,label) {
  mnAssert_(Number.isFinite(value) && Number.isInteger(value) && value>=0,
    label+' phải là số nguyên VND không âm.');
  return value;
}

function mnOrderEventUnlocked_(orderId,eventType,actorId,reason,oldValue,newValue) {
  const eventId=String(orderId)+':'+String(eventType);
  const existing=MN_DB.byId('SalesOrderEvents',eventId);
  if (existing) {
    mnAssert_(String(existing.sales_order_id)===String(orderId) &&
      String(existing.event_type)===String(eventType),
      'Event ID đã tồn tại nhưng không khớp nội dung đơn hàng.');
    return {success:true,existing:true,eventId};
  }
  return MN_DB.insertUnlocked_('SalesOrderEvents',{
    order_event_id:eventId,sales_order_id:String(orderId),
    event_type:String(eventType),
    old_value_json:oldValue===undefined?'':JSON.stringify(oldValue),
    new_value_json:newValue===undefined?'':JSON.stringify(newValue),
    event_at:mnNow_(),event_by:actorId||'',reason:String(reason||'')
  },actorId||null);
}

function mnOrderEvent_(orderId,eventType,actorId,reason,oldValue,newValue) {
  return MN_DB.withLock(()=>mnOrderEventUnlocked_(orderId,eventType,actorId,reason,oldValue,newValue));
}

function mnOrderResolveSalesOwner_(customerId,inputSalesUserId,principal) {
  if (principal.userType==='STAFF' && mnAuthzHasRole_(principal,'SALES')) {
    return principal.userId;
  }
  // Customers cannot choose or spoof the internal Sales owner; use the current
  // assignment recorded by CRM. Only Admin may explicitly override the owner.
  let targetId=principal.userType==='CUSTOMER'?'':String(inputSalesUserId||'');
  if (!targetId) {
    const current=MN_DB.all('SalesAssignments').find(row=>
      String(row.customer_id)===String(customerId) && row.is_current===true
    );
    targetId=current?String(current.sales_user_id):'';
  }
  if (!targetId) return '';
  const target=MN_DB.byId('Users',targetId);
  mnAssert_(target && String(target.status)==='ACTIVE' && String(target.user_type)==='STAFF',
    'Sales phụ trách không hoạt động.');
  const roleIds=MN_DB.all('UserRoles').filter(row=>
    String(row.user_id)===targetId && String(row.status)==='ACTIVE' && !row.revoked_at
  ).map(row=>String(row.role_id));
  const hasSales=MN_DB.all('Roles').some(role=>
    roleIds.includes(String(role.role_id)) && String(role.role_code)==='SALES' &&
    String(role.status)==='ACTIVE'
  );
  mnAssert_(hasSales,'Người phụ trách phải có vai trò SALES đang hoạt động.');
  return targetId;
}

function mnOrderBuildDraft_(input,principal,orderId,orderCode,requestHash,keyHash) {
  const customer=mnCatalogResolveCustomer_(input,principal);
  const isCounterPickup=String(input.delivery_type||'').trim().toUpperCase()==='COUNTER_PICKUP' && !String(input.address_id||'').trim();
  const addressId=isCounterPickup ? '' : mnCatalogText_(input.address_id,'địa chỉ giao hàng');
  const address=isCounterPickup ? null : MN_DB.byId('CustomerAddresses',addressId);
  if (!isCounterPickup) {
    mnAssert_(address && String(address.customer_id)===String(customer.customer_id) &&
      String(address.status)==='ACTIVE','Địa chỉ giao hàng không thuộc khách hàng hoặc không hoạt động.');
  }

  mnAssert_(Array.isArray(input.items) && input.items.length>0 && input.items.length<=100,
    'Đơn hàng phải có từ 1 đến 100 dòng hàng.');
  const builtItems=[];
  const priceQuotes=[];
  const taxQuotes=[];
  let subtotal=0,taxTotal=0,lineTotal=0;
  input.items.forEach((raw,index)=>{
    const quantity=Number(raw.quantity);
    mnAssert_(Number.isFinite(quantity) && quantity>0,'Số lượng dòng '+(index+1)+' phải lớn hơn 0.');
    const price=mnCatalogQuotePrice_({
      customer_id:customer.customer_id,product_id:raw.product_id,
      unit_id:raw.unit_id,quantity:quantity
    },principal);
    priceQuotes.push(price);
    const gross=mnOrderMoney_(Math.round(price.unitPrice*quantity),'Thành tiền dòng '+(index+1));
    const tax=mnCatalogQuoteTax_({
      customer_id:customer.customer_id,product_id:price.productId,amount:gross
    },principal);
    taxQuotes.push(tax);
    const net=tax.taxIncluded?gross-tax.taxAmount:gross;
    const finalLine=net+tax.taxAmount;
    subtotal+=net;
    taxTotal+=tax.taxAmount;
    lineTotal+=finalLine;
    builtItems.push({
      order_item_id:String(orderId)+'-I'+String(index+1).padStart(3,'0'),
      sales_order_id:String(orderId),product_id:price.productId,
      sku_snapshot:price.sku,product_name_snapshot:price.productName,
      unit_id:price.unitId,unit_snapshot:price.unitCode,
      quantity_ordered:quantity,quantity_confirmed:0,
      quantity_delivered:0,quantity_returned:0,
      unit_price:price.unitPrice,discount_amount:0,
      tax_rate:tax.taxRatePercent,tax_amount:tax.taxAmount,
      line_total:finalLine,kv_reference_sku:'',
      line_status:'DRAFT'
    });
  });

  const delivery=mnCatalogQuoteDeliveryFee_({
    customer_id:customer.customer_id,address_id:address?address.address_id:'',
    delivery_type:input.delivery_type,
    merchandise_subtotal:subtotal
    // distance_km is intentionally omitted. A later trusted route provider may
    // supply it internally; never accept a browser-supplied distance at commit.
  },principal);
  const deliveryFee=mnOrderMoney_(delivery.deliveryFee,'Phí giao hàng');
  subtotal=mnOrderMoney_(subtotal,'Tạm tính');
  taxTotal=mnOrderMoney_(taxTotal,'Tổng VAT');
  lineTotal=mnOrderMoney_(lineTotal,'Tổng dòng hàng');
  const grandTotal=mnOrderMoney_(lineTotal+deliveryFee,'Tổng thanh toán');
  const now=mnNow_();
  const salesOwner=mnOrderResolveSalesOwner_(customer.customer_id,input.sales_user_id,principal);
  const primaryContact=address ? null : MN_DB.all('CustomerContacts').find(c=>String(c.customer_id)===String(customer.customer_id)&&c.is_primary);
  const recipient=address ? {
    customer_id:customer.customer_id,customer_code:customer.customer_code,
    customer_name:customer.customer_name,address_id:address.address_id,
    recipient_name:address.recipient_name,recipient_phone:address.recipient_phone,
    province:address.province,district:address.district,ward:address.ward,
    address_line:address.address_line,latitude:address.latitude,longitude:address.longitude,
    access_instructions:address.access_instructions,truck_access:address.truck_access,
    parking_notes:address.parking_notes,delivery_time_note:address.delivery_time_note,
    fragile_handling_note:address.fragile_handling_note
  } : {
    customer_id:customer.customer_id,customer_code:customer.customer_code,
    customer_name:customer.customer_name,address_id:'',
    recipient_name:primaryContact?primaryContact.contact_name:customer.customer_name,
    recipient_phone:primaryContact?primaryContact.phone:'',
    province:'',district:'',ward:'',
    address_line:'Nhận tại kho / Bán tại quầy (MN_PPTANSAIGON)',
    latitude:'',longitude:'',access_instructions:'Nhận hàng trực tiếp tại kho/quầy',
    truck_access:true,parking_notes:'',delivery_time_note:'',fragile_handling_note:''
  };
  const pricingSnapshot={
    version:1,idempotency_key_hash:keyHash,request_hash:requestHash,
    currency:'VND',calculated_at:now,
    lines:builtItems.map((item,index)=>({
      order_item_id:item.order_item_id,product_id:item.product_id,sku:item.sku_snapshot,
      product_name:item.product_name_snapshot,unit_id:item.unit_id,unit:item.unit_snapshot,
      quantity:item.quantity_ordered,unit_price:item.unit_price,
      unit_factor:priceQuotes[index].unitFactor||1,
      base_unit_code:priceQuotes[index].baseUnitCode||item.unit_snapshot,
      base_equivalent_quantity:Math.round((Number(item.quantity_ordered)||0)*(Number(priceQuotes[index].unitFactor)||1)*1000)/1000,
      derived_from_unit_code:priceQuotes[index].derivedFromUnitCode||'',
      price_line_total:Math.round(item.unit_price*item.quantity_ordered),
      price_list_id:priceQuotes[index].priceListId,
      price_item_id:priceQuotes[index].priceItemId,
      kv_reference_sku:item.kv_reference_sku,
      tax_rule_id:taxQuotes[index].taxRuleId,
      tax_rate_percent:taxQuotes[index].taxRatePercent,
      tax_included:taxQuotes[index].taxIncluded,
      tax_amount:taxQuotes[index].taxAmount,
      line_total:item.line_total
    })),
    subtotal:subtotal,discount_amount:0,tax_amount:taxTotal,
    merchandise_total_including_tax:lineTotal,delivery_fee:deliveryFee,
    grand_total:grandTotal
  };
  const taxSnapshot={
    version:1,calculated_at:now,
    lines:builtItems.map((item,index)=>({
      order_item_id:item.order_item_id,product_id:item.product_id,
      tax_rule_id:taxQuotes[index].taxRuleId,
      tax_rate_percent:taxQuotes[index].taxRatePercent,
      tax_included:taxQuotes[index].taxIncluded,
      tax_amount:taxQuotes[index].taxAmount
    })),
    tax_total:taxTotal
  };
  const deliverySnapshot=Object.assign({},delivery,{
    customer_address_id:address?address.address_id:'',
    zone_source:address?'SYSTEM_SETTINGS_DELIVERY_ZONE_MAP':'COUNTER_PICKUP',
    distance_source:'NOT_APPLIED_NO_TRUSTED_ROUTE_DISTANCE'
  });
  return {
    order:{
      sales_order_id:String(orderId),order_code:orderCode,
      customer_id:customer.customer_id,sales_user_id:salesOwner,
      created_by:principal.userId,address_id:address?address.address_id:'',
      order_source:principal.userType==='CUSTOMER'?'WEBSITE':
        (mnAuthzHasRole_(principal,'SALES')?'SALES':String(input.order_source||'INTERNAL')),
      order_date:now,requested_delivery_at:input.requested_delivery_at||'',
      confirmed_at:'',recipient_snapshot_json:JSON.stringify(recipient),
      pricing_snapshot_json:JSON.stringify(pricingSnapshot),
      tax_snapshot_json:JSON.stringify(taxSnapshot),
      delivery_fee_snapshot_json:JSON.stringify(deliverySnapshot),
      subtotal:subtotal,discount_amount:0,tax_amount:taxTotal,
      delivery_fee:deliveryFee,grand_total:grandTotal,paid_amount_cache:0,
      payment_status:'UNPAID',fulfillment_status:'DRAFT',
      delivery_status:'NOT_SCHEDULED',
      customer_note:String(input.customer_note||''),
      internal_note:principal.userType==='CUSTOMER'?'':String(input.internal_note||''),
      cancelled_at:'',cancelled_by:'',cancel_reason:'',
      updated_at:now,updated_by:principal.userId
    },
    items:builtItems,
    recipient:recipient
  };
}

/**
 * Required input.idempotency_key (8–128 chars). Same key + same payload resumes
 * a partially completed write; same key + different payload is rejected.
 */
function mnOrderCreateDraft_(input,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.CREATE');
  input=input||{};
  const idempotencyKey=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(idempotencyKey.length>=8 && idempotencyKey.length<=128,
    'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const customer=mnCatalogResolveCustomer_(input,principal);
  const isSales=principal.userType==='STAFF' && mnAuthzHasRole_(principal,'SALES');
  const effectiveSource=principal.userType==='CUSTOMER'?'WEBSITE':
    (isSales?'SALES':String(input.order_source||'INTERNAL'));
  mnAssert_(['WEBSITE','SALES','NPP_DIRECT','INTERNAL'].includes(effectiveSource),
    'Nguồn tạo đơn không hợp lệ.');
  const effectiveSalesOwner=isSales?principal.userId:
    (principal.userType==='CUSTOMER'?'':String(input.sales_user_id||''));
  const normalizedRequest={
    customer_id:customer.customer_id,address_id:String(input.address_id||''),
    delivery_type:String(input.delivery_type||'').toUpperCase(),
    requested_delivery_at:String(input.requested_delivery_at||''),
    customer_note:String(input.customer_note||''),
    order_source:effectiveSource,
    sales_user_id:effectiveSalesOwner,
    internal_note:principal.userType==='CUSTOMER'?'':String(input.internal_note||''),
    items:(Array.isArray(input.items)?input.items:[]).map(item=>({
      product_id:String(item.product_id||''),unit_id:String(item.unit_id||''),
      quantity:Number(item.quantity),kv_reference_sku:String(item.kv_reference_sku||'')
    }))
  };
  const keyHash=mnOrderHash_(idempotencyKey);
  mnAssert_(Array.isArray(input.items),'Danh sách dòng hàng không hợp lệ.');
  const requestHash=mnOrderHash_(normalizedRequest);
  const orderCode='ORD-'+keyHash.slice(0,24).toUpperCase();
  return MN_DB.withLock(()=>{
    let order=MN_DB.all('SalesOrders').find(row=>String(row.order_code)===orderCode);
    const wasExisting=!!order;
    let itemRows=[];
    if (order) {
      const saved=JSON.parse(order.pricing_snapshot_json);
      mnAssert_(saved.idempotency_key_hash===keyHash && saved.request_hash===requestHash,
        'Idempotency key đã được dùng cho một yêu cầu khác.');
      const savedTax=JSON.parse(order.tax_snapshot_json);
      mnAssert_(Array.isArray(saved.lines) && Array.isArray(savedTax.lines) &&
        saved.lines.length===savedTax.lines.length,'Snapshot đơn hàng không đầy đủ; cần đối soát thủ công.');
      saved.lines.forEach((line,index)=>mnAssert_(
        String(line.order_item_id)===String(savedTax.lines[index].order_item_id),
        'Snapshot dòng hàng và VAT không đồng bộ; cần đối soát thủ công.'
      ));
      itemRows=saved.lines.map((line,index)=>({
        order_item_id:line.order_item_id,sales_order_id:order.sales_order_id,
        product_id:line.product_id,sku_snapshot:line.sku,
        product_name_snapshot:line.product_name,unit_id:line.unit_id,
        unit_snapshot:line.unit,quantity_ordered:line.quantity,
        quantity_confirmed:0,quantity_delivered:0,quantity_returned:0,
        unit_price:line.unit_price,discount_amount:0,
        tax_rate:Number(savedTax.lines[index].tax_rate_percent),
        tax_amount:Number(savedTax.lines[index].tax_amount),
        line_total:line.line_total,kv_reference_sku:String(line.kv_reference_sku||''),line_status:'DRAFT'
      }));
    } else {
      const orderId=mnId_();
      const built=mnOrderBuildDraft_(Object.assign({},input,{customer_id:customer.customer_id}),
        principal,orderId,orderCode,requestHash,keyHash);
      order=built.order;
      itemRows=built.items;
      MN_DB.insertUnlocked_('SalesOrders',order,principal.userId);
    }

    // Recover missing child rows using deterministic IDs stored in the header snapshot.
    const missingItems=[];
    itemRows.forEach(item=>{
      const existingItem=MN_DB.byId('SalesOrderItems',item.order_item_id);
      if (existingItem) {
        mnAssert_(String(existingItem.sales_order_id)===String(order.sales_order_id) &&
          String(existingItem.product_id)===String(item.product_id) &&
          Number(existingItem.quantity_ordered)===Number(item.quantity_ordered) &&
          Number(existingItem.unit_price)===Number(item.unit_price) &&
          Number(existingItem.line_total)===Number(item.line_total),
          'Dòng đơn hiện có không khớp snapshot; dừng phục hồi để bảo toàn dữ liệu.');
      } else {
        missingItems.push(item);
      }
    });
    if (missingItems.length) {
      MN_DB.batchInsertUnlocked_('SalesOrderItems',missingItems,principal.userId);
    }
    mnOrderEventUnlocked_(order.sales_order_id,'CREATED',principal.userId,'Tạo đơn hàng',null,{
      order_code:order.order_code,grand_total:order.grand_total
    });
    return {
      success:true,recovered:wasExisting,
      orderId:order.sales_order_id,orderCode:order.order_code,
      itemCount:itemRows.length,grandTotal:order.grand_total,
      fulfillmentStatus:order.fulfillment_status
    };
  });
}

/** Scoped, paginated order list for customer, Sales, warehouse/dispatcher and Admin. */
function mnOrderList_(filters,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.READ');
  filters=filters||{};
  const isAdmin=mnAuthzHasRole_(principal,'ADMIN');
  const isSales=mnAuthzHasRole_(principal,'SALES');
  const isWarehouse=mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH');
  let rows=MN_DB.all('SalesOrders');
  if(principal.userType==='CUSTOMER') {
    rows=rows.filter(row=>String(row.customer_id)===String(principal.customerId));
  } else if(isSales) {
    const assigned=new Set(MN_DB.all('SalesAssignments').filter(row=>
      String(row.sales_user_id)===String(principal.userId)&&row.is_current===true
    ).map(row=>String(row.customer_id)));
    rows=rows.filter(row=>String(row.sales_user_id||'')===String(principal.userId)||
      assigned.has(String(row.customer_id)));
  } else if(!isAdmin&&!isWarehouse) {
    rows=[];
  }
  const fulfillment=String(filters.fulfillment_status||'').toUpperCase();
  const payment=String(filters.payment_status||'').toUpperCase();
  const delivery=String(filters.delivery_status||'').toUpperCase();
  const search=String(filters.search||'').trim().toUpperCase();
  const from=filters.from_date?Date.parse(filters.from_date):-Infinity;
  const to=filters.to_date?Date.parse(filters.to_date+'T23:59:59') : Infinity;
  if(filters.from_date) mnAssert_(Number.isFinite(from),'from_date không hợp lệ.');
  if(filters.to_date) mnAssert_(Number.isFinite(to),'to_date không hợp lệ.');
  rows=rows.filter(row=>{
    if(fulfillment&&String(row.fulfillment_status)!==fulfillment) return false;
    if(payment&&String(row.payment_status)!==payment) return false;
    if(delivery&&String(row.delivery_status)!==delivery) return false;
    if(search) {
      const hay=[row.order_code,row.customer_note,row.internal_note,row.recipient_snapshot_json,row.pricing_snapshot_json]
        .join(' ').toUpperCase();
      if(!hay.includes(search)) return false;
    }
    const time=Date.parse(row.order_date);
    if(Number.isFinite(from)&&time<from) return false;
    if(Number.isFinite(to)&&time>to) return false;
    return true;
  }).sort((a,b)=>Date.parse(b.order_date)-Date.parse(a.order_date));
  const total=rows.length;
  const offset=Math.max(0,Math.floor(Number(filters.offset)||0));
  const limit=Math.min(100,Math.max(1,Math.floor(Number(filters.limit)||20)));
  const items=rows.slice(offset,offset+limit).map(row=>{
    let recipient={};
    let pricing={};
    try { if(row.recipient_snapshot_json) recipient=JSON.parse(row.recipient_snapshot_json); } catch(_) {}
    try { if(row.pricing_snapshot_json) pricing=JSON.parse(row.pricing_snapshot_json); } catch(_) {}
    const summary={
      sales_order_id:row.sales_order_id,order_code:row.order_code,
      order_source:row.order_source||'',
      order_date:row.order_date,requested_delivery_at:row.requested_delivery_at,
      confirmed_at:row.confirmed_at||'',
      cancelled_at:row.cancelled_at||'',cancel_reason:row.cancel_reason||'',
      updated_at:row.updated_at||'',
      subtotal:row.subtotal,discount_amount:row.discount_amount,
      tax_amount:row.tax_amount,delivery_fee:row.delivery_fee,
      grand_total:row.grand_total,paid_amount_cache:row.paid_amount_cache,
      payment_status:row.payment_status,fulfillment_status:row.fulfillment_status,
      delivery_status:row.delivery_status,customer_note:row.customer_note,
      customer_name:recipient.customer_name||recipient.recipient_name||'',
      recipient_phone:recipient.recipient_phone||'',
      item_count:Array.isArray(pricing.lines)?pricing.lines.length:0
    };
    if(principal.userType!=='CUSTOMER') {
      summary.customer_id=row.customer_id;
      summary.sales_user_id=row.sales_user_id;
      if(mnAuthzHasPermission_(principal,'ORDER.INTERNAL_NOTE'))
        summary.internal_note=row.internal_note;
    }
    return summary;
  });
  return {success:true,total,offset,limit,items};
}

function mnOrderGetDetail_(orderId,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.READ');
  mnAuthzRequireOrderScope_(principal,orderId);
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng.');
  const created=MN_DB.byId('SalesOrderEvents',String(orderId)+':CREATED');
  mnAssert_(created,'Đơn hàng đang được hoàn tất; vui lòng thử lại sau.');
  const items=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
  const rawEvents=MN_DB.all('SalesOrderEvents').filter(row=>String(row.sales_order_id)===String(orderId))
    .sort((a,b)=>Date.parse(a.event_at)-Date.parse(b.event_at));
  const vatRow=MN_DB.all('VATRequests').filter(row=>String(row.sales_order_id)===String(orderId))
    .sort((a,b)=>Date.parse(b.requested_at||0)-Date.parse(a.requested_at||0))[0]||null;
  const einv=vatRow?(MN_DB.all('EInvoices').find(ev=>String(ev.vat_request_id)===String(vatRow.vat_request_id))||null):null;
  const vatRequest=vatRow?{
    vatRequestId:vatRow.vat_request_id,requestCode:vatRow.request_code,
    taxName:vatRow.tax_name,taxCode:vatRow.tax_code,taxAddress:vatRow.tax_address,taxEmail:vatRow.tax_email,
    invoiceAmount:Number(vatRow.invoice_amount||0),requestStatus:vatRow.request_status,
    requestedAt:vatRow.requested_at||'',rejectionReason:vatRow.rejection_reason||'',
    eInvoice:einv?{
      eInvoiceId:einv.e_invoice_id,providerCode:einv.provider_code,
      invoiceNumber:einv.invoice_number,invoiceSeries:einv.invoice_series,
      invoiceStatus:einv.invoice_status,invoiceUrl:einv.invoice_url||'',issuedAt:einv.issued_at||''
    }:null
  }:null;
  const shipmentItems=MN_DB.all('ShipmentItems').filter(si=>String(si.sales_order_id)===String(orderId));
  const seenShipments={};
  const shipments=[];
  shipmentItems.forEach(si=>{
    const sid=String(si.shipment_id);
    if(seenShipments[sid]) return;
    seenShipments[sid]=true;
    const sh=MN_DB.byId('Shipments',sid);
    if(!sh) return;
    const veh=sh.vehicle_id?MN_DB.byId('Vehicles',sh.vehicle_id):null;
    const drv=sh.driver_user_id?MN_DB.byId('Users',sh.driver_user_id):null;
    shipments.push(principal.userType==='CUSTOMER'?{
      shipmentCode:sh.shipment_code,shipmentStatus:sh.shipment_status,
      plannedDepartureAt:sh.planned_departure_at||'',actualDepartureAt:sh.actual_departure_at||''
    }:{
      shipmentId:sh.shipment_id,shipmentCode:sh.shipment_code,shipmentStatus:sh.shipment_status,
      driverName:drv?drv.full_name:'',driverPhone:drv?drv.phone:'',
      vehicleCode:veh?veh.vehicle_code:'',licensePlate:veh?veh.license_plate:'',
      plannedDepartureAt:sh.planned_departure_at||'',actualDepartureAt:sh.actual_departure_at||''
    });
  });
  if (principal.userType==='CUSTOMER') {
    const publicOrder={
      order_code:order.order_code,order_source:order.order_source||'',
      order_date:order.order_date,
      requested_delivery_at:order.requested_delivery_at,
      confirmed_at:order.confirmed_at||'',
      cancelled_at:order.cancelled_at||'',cancel_reason:order.cancel_reason||'',
      recipient_snapshot_json:order.recipient_snapshot_json,
      delivery_fee_snapshot_json:order.delivery_fee_snapshot_json||'',
      subtotal:order.subtotal,discount_amount:order.discount_amount,
      tax_amount:order.tax_amount,delivery_fee:order.delivery_fee,
      grand_total:order.grand_total,paid_amount_cache:order.paid_amount_cache,
      payment_status:order.payment_status,fulfillment_status:order.fulfillment_status,
      delivery_status:order.delivery_status,customer_note:order.customer_note
    };
    const publicItems=items.map(row=>({
      sku_snapshot:row.sku_snapshot,product_name_snapshot:row.product_name_snapshot,
      unit_snapshot:row.unit_snapshot,quantity_ordered:row.quantity_ordered,
      quantity_confirmed:row.quantity_confirmed,quantity_delivered:row.quantity_delivered,
      quantity_returned:row.quantity_returned,unit_price:row.unit_price,
      discount_amount:row.discount_amount,tax_rate:row.tax_rate,
      tax_amount:row.tax_amount,line_total:row.line_total,line_status:row.line_status
    }));
    const publicEvents=rawEvents.map(row=>({eventType:row.event_type,eventAt:row.event_at}));
    return {success:true,order:publicOrder,items:publicItems,events:publicEvents,vatRequest:vatRequest,shipments:shipments};
  }
  const itemById={};
  items.forEach(it=>{itemById[String(it.order_item_id)]=it;});
  const allocations=MN_DB.all('Allocations').filter(a=>!!itemById[String(a.order_item_id)]).map(a=>{
    const it=itemById[String(a.order_item_id)]||{};
    const ri=MN_DB.byId('StockReceiptItems',a.receipt_item_id);
    const rc=ri?MN_DB.byId('StockReceipts',ri.receipt_id):null;
    const wh=rc?MN_DB.byId('Warehouses',rc.warehouse_id):null;
    return {
      allocationId:a.allocation_id,orderItemId:a.order_item_id,
      sku:it.sku_snapshot||'',productName:it.product_name_snapshot||'',
      warehouseCode:wh?wh.warehouse_code:'',warehouseName:wh?wh.warehouse_name:'',
      receiptCode:rc?rc.receipt_code:'',
      quantityAllocated:Number(a.quantity_allocated||0),
      quantityFulfilled:Number(a.quantity_fulfilled||0),
      quantityReleased:Number(a.quantity_released||0),
      allocationStatus:a.allocation_status
    };
  });
  const receiptAllocations=MN_DB.all('ReceiptAllocations').filter(ra=>String(ra.sales_order_id)===String(orderId)).map(ra=>{
    const rct=MN_DB.byId('Receipts',ra.receipt_id);
    return {
      allocationId:ra.receipt_allocation_id,receiptId:ra.receipt_id,
      receiptCode:rct?rct.receipt_code:'',paymentMethod:rct?rct.payment_method:'',
      allocatedAmount:Number(ra.allocated_amount||0),
      allocatedAt:ra.allocated_at||'',status:ra.status
    };
  });
  const actorUsersById={};
  MN_DB.all('Users').forEach(u=>{actorUsersById[String(u.user_id)]=u;});
  let debtHandoverSlips=[];
  if (typeof mnDebtHandoverTablesExist_==='function' && mnDebtHandoverTablesExist_()) {
    const batchMap={};
    MN_DB.all('DebtHandoverBatches').forEach(b=>{batchMap[String(b.handover_batch_id)]=b;});
    debtHandoverSlips=MN_DB.all('DebtHandoverSlips')
      .filter(s=>String(s.sales_order_id||'')===String(orderId))
      .sort((a,b)=>Date.parse(b.created_at||0)-Date.parse(a.created_at||0))
      .map(s=>{
        const b=batchMap[String(s.handover_batch_id)]||{};
        const su=actorUsersById[String(s.assigned_sales_user_id)]||{};
        const ho=actorUsersById[String(b.handed_over_by)]||{};
        return {
          handoverSlipId:s.handover_slip_id,
          handoverBatchId:s.handover_batch_id,
          batchCode:b.batch_code||'',
          batchTitle:b.batch_title||'',
          sourceType:b.source_type||'',
          handedOverByName:ho.full_name||ho.username||'',
          slipCode:s.slip_code,
          assignedSalesUserId:s.assigned_sales_user_id,
          assignedSalesName:su.full_name||su.username||'',
          assignedAmount:Number(s.assigned_amount||0),
          actualAmount:Number(s.actual_amount||0),
          collectedAmount:Number(s.collected_amount||0),
          pendingCollectionAmount:Number(s.pending_collection_amount||0),
          remainingAmount:Number(s.remaining_amount||0),
          slipStatus:s.slip_status,
          dueDate:s.due_date||b.due_date||'',
          promisedPaymentDate:s.promised_payment_date||'',
          lastContactNote:s.last_contact_note||''
        };
      });
  }
  return {
    success:true,order:order,items:items,
    events:rawEvents.map(row=>{
      const actor=actorUsersById[String(row.actor_user_id)]||{};
      return {
        eventType:row.event_type,eventAt:row.event_at,reason:row.reason||'',
        actorUserId:row.actor_user_id||'',actorName:actor.full_name||actor.username||'',
        oldValueJson:row.old_value_json||'',newValueJson:row.new_value_json||''
      };
    }),
    allocations:allocations,shipments:shipments,receiptAllocations:receiptAllocations,
    debtHandoverSlips:debtHandoverSlips,vatRequest:vatRequest
  };
}

function mnOrderConfirm_(orderId,reason,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.CONFIRM');
  mnAuthzRequireOrderScope_(principal,orderId);
  return MN_DB.withLock(()=>{
    const order=MN_DB.byId('SalesOrders',orderId);
    mnAssert_(order,'Không tìm thấy đơn hàng.');
    mnAssert_(['DRAFT','CONFIRMED'].includes(String(order.fulfillment_status)),
      'Chỉ xác nhận được đơn ở trạng thái DRAFT hoặc CONFIRMED.');
    mnAssert_(!!MN_DB.byId('SalesOrderEvents',String(orderId)+':CREATED'),
      'Đơn hàng chưa hoàn tất khởi tạo.');
    const items=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
    mnAssert_(items.length>0,'Đơn hàng không có dòng hàng.');
    if (String(order.fulfillment_status)==='DRAFT') {
      MN_DB.updateUnlocked_('SalesOrders',orderId,{
        fulfillment_status:'CONFIRMED',confirmed_at:mnNow_()
      },principal.userId,String(reason||'Confirm order'));
    }
    const itemUpdates=items.filter(item=>String(item.line_status)!=='CONFIRMED').map(item=>({
      id:item.order_item_id,
      changes:{quantity_confirmed:Number(item.quantity_ordered),line_status:'CONFIRMED'}
    }));
    if (itemUpdates.length) {
      MN_DB.batchUpdateUnlocked_('SalesOrderItems',itemUpdates,principal.userId,'Confirm order item');
    }
    mnOrderEventUnlocked_(orderId,'CONFIRMED',principal.userId,String(reason||'Xác nhận đơn hàng'),{
      fulfillment_status:'DRAFT'
    },{fulfillment_status:'CONFIRMED'});
    // Recoverable append-only receivable entry; deterministic ID prevents duplicates
    // when a prior Sheets write partially completed and the caller retries.
    mnFinancePostOrderDebitUnlocked_(orderId,principal.userId);
    return {success:true,orderId,fulfillmentStatus:'CONFIRMED',confirmedItems:items.length};
  });
}

function mnOrderCancel_(orderId,reason,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.CANCEL');
  mnAuthzRequireOrderScope_(principal,orderId);
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do hủy đơn.');
  return MN_DB.withLock(()=>{
    const order=MN_DB.byId('SalesOrders',orderId);
    mnAssert_(order,'Không tìm thấy đơn hàng.');
    mnAssert_(String(order.fulfillment_status)!=='DELIVERED',
      'Không thể hủy đơn đã giao; phải xử lý trả hàng/đảo nghiệp vụ.');
    const orderItems=MN_DB.all('SalesOrderItems').filter(item=>String(item.sales_order_id)===String(orderId));
    const orderItemIds=new Set(orderItems.map(item=>String(item.order_item_id)));
    const activeReservations=MN_DB.all('StockReservations').filter(row=>
      orderItemIds.has(String(row.order_item_id)) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    );
    const activeInbound=MN_DB.all('InboundReservations').filter(row=>
      orderItemIds.has(String(row.order_item_id)) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    );
    const allocations=MN_DB.all('Allocations').filter(row=>orderItemIds.has(String(row.order_item_id)));
    const activeAllocations=allocations.filter(row=>
      ['RESERVED','PARTIAL'].includes(String(row.allocation_status))
    );
    const fulfilledAllocations=allocations.filter(row=>Number(row.quantity_fulfilled||0)>0 ||
      String(row.allocation_status)==='FULFILLED');
    const shipmentItems=MN_DB.all('ShipmentItems').filter(row=>String(row.sales_order_id)===String(orderId));
    const blockingShipmentItems=shipmentItems.filter(item=>{
      const shipment=MN_DB.byId('Shipments',item.shipment_id);
      if(shipment&&shipment.shipment_status==='CANCELLED') return false;
      return !(shipment&&shipment.shipment_status==='RETURNED' &&
        Number(item.quantity_delivered||0)===0 &&
        Number(item.quantity_failed||0)===Number(item.quantity_returned||0));
    });
    const receiptAllocations=MN_DB.all('ReceiptAllocations').filter(row=>
      String(row.sales_order_id)===String(orderId) && String(row.status)==='ACTIVE' &&
      Number(row.allocated_amount||0)>0
    );
    const vatRequests=MN_DB.all('VATRequests').filter(row=>
      String(row.sales_order_id)===String(orderId) &&
      !['REJECTED','CANCELLED'].includes(String(row.request_status))
    );
    const pointTransactions=MN_DB.all('PointTransactions').filter(row=>String(row.sales_order_id)===String(orderId));
    const blockingDebtSlips=(typeof mnDebtHandoverTablesExist_==='function' && mnDebtHandoverTablesExist_())
      ? MN_DB.all('DebtHandoverSlips').filter(row=>
          String(row.sales_order_id||'')===String(orderId) &&
          !['CANCELLED','RETURNED'].includes(String(row.slip_status)) &&
          (Number(row.collected_amount||0)>0 || Number(row.pending_collection_amount||0)>0)
        )
      : [];
    mnAssert_(!blockingDebtSlips.length,
      'Đơn hàng có phiếu bàn giao công nợ đã thu tiền hoặc đang chờ Kế toán duyệt; cần xử lý đảo/từ chối phiếu công nợ trước khi hủy đơn.');
    mnAssert_(!activeReservations.length && !activeInbound.length && !activeAllocations.length &&
      !fulfilledAllocations.length && !blockingShipmentItems.length && !receiptAllocations.length &&
      !vatRequests.length && !pointTransactions.length &&
      !['PLANNED','IN_TRANSIT','PARTIAL','DELIVERED'].includes(String(order.delivery_status)),
      'Đơn còn giữ chỗ, phân bổ, giao hàng, khoản thu đang phân bổ, VAT hoặc điểm chưa được xử lý đảo.');
    const alreadyCancelled=String(order.fulfillment_status)==='CANCELLED';
    mnAssert_(alreadyCancelled || ['DRAFT','CONFIRMED'].includes(String(order.fulfillment_status)),
      'Trạng thái đơn hiện tại không cho phép hủy trực tiếp.');
    // Reverse the original receivable only after payment allocations and all
    // other order-side commitments have been neutralized.
    mnFinanceReverseOrderDebitUnlocked_(orderId,principal.userId,String(reason).trim());
    if (!alreadyCancelled) {
      MN_DB.updateUnlocked_('SalesOrders',orderId,{
        fulfillment_status:'CANCELLED',cancelled_at:mnNow_(),
        cancelled_by:principal.userId,cancel_reason:String(reason).trim()
      },principal.userId,String(reason).trim());
    }
    const itemUpdates=orderItems.filter(item=>String(item.line_status)!=='CANCELLED').map(item=>({
      id:item.order_item_id,
      changes:{line_status:'CANCELLED'}
    }));
    if (itemUpdates.length) {
      MN_DB.batchUpdateUnlocked_('SalesOrderItems',itemUpdates,
        principal.userId,'Cancel order item: '+String(reason).trim());
    }
    mnOrderEventUnlocked_(orderId,'CANCELLED',principal.userId,String(reason).trim(),
      {fulfillment_status:order.fulfillment_status},{fulfillment_status:'CANCELLED'});
    if (typeof mnDebtHandoverCancelByOrderUnlocked_==='function') {
      mnDebtHandoverCancelByOrderUnlocked_(orderId,principal.userId,String(reason).trim());
    }
    return {success:true,recovered:alreadyCancelled,orderId,fulfillmentStatus:'CANCELLED',cancelledItems:orderItems.length};
  });
}

const MN_GUEST_WEB_ACTOR_ID = 'MN_GUEST_WEB_ACTOR';

function mnOrderEnsureGuestActorUnlocked_() {
  const existing = MN_DB.byId('Users', MN_GUEST_WEB_ACTOR_ID);
  if (existing && String(existing.status) === 'ACTIVE') return existing;
  const now = mnNow_();
  if (!existing) {
    MN_DB.insertUnlocked_('Users', {
      user_id: MN_GUEST_WEB_ACTOR_ID,
      username: '__mn_guest_web_actor__',
      phone: '',
      email: '',
      password_hash: 'DISABLED_SYSTEM_GUEST_ACTOR',
      password_salt: '',
      user_type: 'CUSTOMER',
      full_name: 'Khách đặt nhanh Website (Guest)',
      avatar_url: '',
      phone_verified_at: '',
      email_verified_at: '',
      last_login_at: '',
      status: 'ACTIVE',
      created_at: now,
      created_by: '',
      updated_at: now,
      updated_by: ''
    }, null);
    return MN_DB.byId('Users', MN_GUEST_WEB_ACTOR_ID);
  }
  return MN_DB.updateUnlocked_('Users', MN_GUEST_WEB_ACTOR_ID, { status: 'ACTIVE', updated_at: now }, null, 'Reactivate system guest actor');
}

function mnOrderResolveOrCreateGuestCustomerUnlocked_(recipientName, phone, email, actorId) {
  const now = mnNow_();
  const matchedContact = MN_DB.all('CustomerContacts').find(cc => {
    if (String(cc.status) !== 'ACTIVE') return false;
    if (mnAuthNormalizePhone_(cc.phone || '') !== phone) return false;
    const cust = MN_DB.byId('Customers', cc.customer_id);
    return cust && String(cust.status) === 'ACTIVE' && !cust.user_id &&
      String(cust.customer_type) === 'RETAIL' && String(cust.customer_source) === 'WEBSITE';
  });
  if (matchedContact) {
    const existingCust = MN_DB.byId('Customers', matchedContact.customer_id);
    if (email && !matchedContact.email) {
      MN_DB.updateUnlocked_('CustomerContacts', matchedContact.contact_id, { email: email, updated_at: now, updated_by: actorId }, actorId, 'Update guest contact email');
    }
    return existingCust;
  }
  const customerId = mnId_();
  const code = 'GST-' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyMMdd') + '-' + customerId.slice(0, 8).toUpperCase();
  const registeredExists = MN_DB.all('Users').some(u =>
    String(u.user_id) !== MN_GUEST_WEB_ACTOR_ID && mnAuthNormalizePhone_(u.phone || u.username) === phone
  );
  MN_DB.insertUnlocked_('Customers', {
    customer_id: customerId,
    customer_code: code,
    customer_name: recipientName,
    customer_type: 'RETAIL',
    user_id: '',
    tax_code: '',
    company_name: '',
    default_address_id: '',
    customer_source: 'WEBSITE',
    tier_code: '',
    tier_approved_at: '',
    total_eligible_purchase: 0,
    status: 'ACTIVE',
    notes: registeredExists ? 'Khách đặt không đăng nhập (SĐT trùng tài khoản Website)' : 'Khách đặt hàng nhanh không đăng nhập (Guest)',
    created_at: now,
    created_by: actorId,
    updated_at: now,
    updated_by: actorId
  }, actorId);
  MN_DB.insertUnlocked_('CustomerContacts', {
    contact_id: mnId_(),
    customer_id: customerId,
    contact_name: recipientName,
    phone: phone,
    email: email,
    contact_role: 'GUEST',
    is_primary: true,
    verified_at: '',
    status: 'ACTIVE',
    created_at: now,
    created_by: actorId,
    updated_at: now,
    updated_by: actorId
  }, actorId);
  return MN_DB.byId('Customers', customerId);
}

function mnOrderPlaceGuestOrder_(input) {
  mnRegisterAllSchemas();
  input = input || {};
  const idempotencyKey = mnCatalogText_(input.idempotency_key, 'idempotency_key');
  mnAssert_(idempotencyKey.length >= 8 && idempotencyKey.length <= 128, 'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const recipientName = String(input.recipient_name || '').trim();
  mnAssert_(recipientName.length >= 2 && recipientName.length <= 120, 'Vui lòng nhập đầy đủ họ tên người nhận (tối thiểu 2 ký tự).');
  const rawPhone = mnAuthNormalizePhone_(input.recipient_phone || '');
  mnAssert_(/^(0(?:3|5|7|8|9)\d{8}|02\d{8,9})$/.test(rawPhone),
    'Số điện thoại người nhận chưa đúng định dạng Việt Nam (10 số bắt đầu 03/05/07/08/09 hoặc số bàn 02).');
  const email = String(input.email || '').trim().toLowerCase();
  mnAssert_(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Email không hợp lệ.');

  const deliveryType = mnCatalogText_(input.delivery_type || 'STANDARD', 'hình thức giao hàng').toUpperCase();
  const isCounterPickup = deliveryType === 'COUNTER_PICKUP';

  const lat = input.latitude === '' || input.latitude == null ? '' : Number(input.latitude);
  const lng = input.longitude === '' || input.longitude == null ? '' : Number(input.longitude);
  mnAssert_((lat === '' && lng === '') || (lat !== '' && lng !== ''), 'Tọa độ vĩ độ và kinh độ GPS phải đi cùng nhau.');
  if (lat !== '') {
    mnAssert_(Number.isFinite(lat) && lat >= -90 && lat <= 90, 'Vĩ độ GPS không hợp lệ.');
    mnAssert_(Number.isFinite(lng) && lng >= -180 && lng <= 180, 'Kinh độ GPS không hợp lệ.');
    mnAssert_(!(lat === 0 && lng === 0), 'Tọa độ GPS (0, 0) không hợp lệ.');
  }

  let province = '', district = '', ward = '', addressLine = '';
  if (!isCounterPickup) {
    province = String(input.province || '').trim();
    district = String(input.district || '').trim();
    ward = String(input.ward || '').trim();
    addressLine = String(input.address_line || '').trim();
    mnAssert_(province.length >= 2, 'Vui lòng nhập đầy đủ Tỉnh / Thành phố giao hàng.');
    mnAssert_(district.length >= 2, 'Vui lòng nhập đầy đủ Quận / Huyện giao hàng.');
    mnAssert_(ward.length >= 2, 'Vui lòng nhập đầy đủ Phường / Xã giao hàng.');
    mnAssert_(addressLine.length >= 5, 'Vui lòng nhập địa chỉ chi tiết (số nhà, tên đường tối thiểu 5 ký tự).');
    mnAssert_((lat !== '' && lng !== '') || input.manual_address_confirmed === true,
      'Vui lòng bấm lấy tọa độ vị trí GPS (hoặc đánh dấu xác nhận địa chỉ thủ công) để giao hàng chính xác.');
  }

  mnAssert_(Array.isArray(input.items) && input.items.length > 0 && input.items.length <= 100,
    'Đơn hàng phải có từ 1 đến 100 dòng sản phẩm.');

  const keyHash = mnOrderHash_(idempotencyKey);
  const normalizedRequest = {
    recipient_name: recipientName,
    recipient_phone: rawPhone,
    email: email,
    delivery_type: deliveryType,
    province: province,
    district: district,
    ward: ward,
    address_line: addressLine,
    latitude: lat,
    longitude: lng,
    requested_delivery_at: String(input.requested_delivery_at || ''),
    customer_note: String(input.customer_note || ''),
    items: input.items.map(item => ({
      product_id: String((item && item.product_id) || ''),
      unit_id: String((item && item.unit_id) || ''),
      quantity: Number(item && item.quantity)
    }))
  };
  const requestHash = mnOrderHash_(normalizedRequest);
  const orderCode = 'ORD-G' + keyHash.slice(0, 23).toUpperCase();

  // Compute authoritative RETAIL quote before writing to guarantee fail-fast validation
  const guestQuote = mnCatalogQuoteGuestOrder_({
    delivery_type: deliveryType,
    province: province,
    district: district,
    ward: ward,
    address_line: addressLine,
    items: normalizedRequest.items
  });

  const subtotal = mnOrderMoney_(guestQuote.subtotal, 'Tạm tính');
  const taxTotal = mnOrderMoney_(guestQuote.taxTotal, 'Tổng VAT');
  const lineTotal = mnOrderMoney_(guestQuote.merchandiseTotal, 'Tổng dòng hàng');
  const deliveryFee = mnOrderMoney_(guestQuote.deliveryFee, 'Phí giao hàng');
  const grandTotal = mnOrderMoney_(guestQuote.grandTotal, 'Tổng thanh toán');

  const cache = (typeof CacheService !== 'undefined' && CacheService.getScriptCache) ? CacheService.getScriptCache() : null;
  const burstKey = 'MN_GUEST_BURST_' + mnOrderHash_(rawPhone).slice(0, 20);

  const outcome = MN_DB.withLock(() => {
    const actor = mnOrderEnsureGuestActorUnlocked_();
    let order = MN_DB.all('SalesOrders').find(row => String(row.order_code) === orderCode);
    const wasExisting = !!order;
    let itemRows = [];
    let resolvedCustomer = null;
    let savedAddr = null;

    if (order) {
      const saved = JSON.parse(order.pricing_snapshot_json);
      mnAssert_(saved.idempotency_key_hash === keyHash && saved.request_hash === requestHash,
        'Idempotency key đã được dùng cho một đơn hàng khác.', 'CONFLICT');
      const savedTax = JSON.parse(order.tax_snapshot_json);
      itemRows = saved.lines.map((line, index) => ({
        order_item_id: line.order_item_id,
        sales_order_id: order.sales_order_id,
        product_id: line.product_id,
        sku_snapshot: line.sku,
        product_name_snapshot: line.product_name,
        unit_id: line.unit_id,
        unit_snapshot: line.unit,
        quantity_ordered: line.quantity,
        quantity_confirmed: 0,
        quantity_delivered: 0,
        quantity_returned: 0,
        unit_price: line.unit_price,
        discount_amount: 0,
        tax_rate: Number(savedTax.lines[index].tax_rate_percent),
        tax_amount: Number(savedTax.lines[index].tax_amount),
        line_total: line.line_total,
        kv_reference_sku: '',
        line_status: 'DRAFT'
      }));
      resolvedCustomer = MN_DB.byId('Customers', order.customer_id);
    } else {
      if (cache) {
        const curCount = Number(cache.get(burstKey) || 0);
        mnAssert_(curCount < 25, 'Số điện thoại này vừa gửi quá nhiều đơn liên tiếp; vui lòng thử lại sau ít phút.', 'RATE_LIMITED');
        cache.put(burstKey, String(curCount + 1), 900);
      }

      const now = mnNow_();
      const orderId = mnId_();
      resolvedCustomer = mnOrderResolveOrCreateGuestCustomerUnlocked_(recipientName, rawPhone, email, actor.user_id);

      if (!isCounterPickup) {
        const addressId = 'ADDR-G' + mnOrderHash_({ customer_id: resolvedCustomer.customer_id, key: keyHash }).slice(0, 26).toUpperCase();
        savedAddr = MN_DB.byId('CustomerAddresses', addressId);
        if (!savedAddr) {
          const isFirstAddr = !resolvedCustomer.default_address_id;
          MN_DB.insertUnlocked_('CustomerAddresses', {
            address_id: addressId,
            customer_id: resolvedCustomer.customer_id,
            recipient_name: recipientName,
            recipient_phone: rawPhone,
            province: province,
            district: district,
            ward: ward,
            address_line: addressLine,
            latitude: lat,
            longitude: lng,
            access_instructions: String(input.access_instructions || '').trim(),
            truck_access: input.truck_access === true,
            parking_notes: String(input.parking_notes || '').trim(),
            delivery_time_note: String(input.delivery_time_note || '').trim(),
            fragile_handling_note: String(input.fragile_handling_note || '').trim(),
            is_default: isFirstAddr,
            status: 'ACTIVE',
            created_at: now,
            created_by: actor.user_id,
            updated_at: now,
            updated_by: actor.user_id
          }, actor.user_id);
          if (isFirstAddr) {
            MN_DB.updateUnlocked_('Customers', resolvedCustomer.customer_id, { default_address_id: addressId, updated_at: now, updated_by: actor.user_id }, actor.user_id, 'Set initial guest delivery address');
          }
          savedAddr = MN_DB.byId('CustomerAddresses', addressId);
        }
      }

      itemRows = guestQuote.lines.map((ql, index) => ({
        order_item_id: String(orderId) + '-I' + String(index + 1).padStart(3, '0'),
        sales_order_id: String(orderId),
        product_id: ql.productId,
        sku_snapshot: ql.sku,
        product_name_snapshot: ql.productName,
        unit_id: ql.unitId,
        unit_snapshot: ql.unitCode,
        quantity_ordered: ql.quantity,
        quantity_confirmed: 0,
        quantity_delivered: 0,
        quantity_returned: 0,
        unit_price: ql.unitPrice,
        discount_amount: 0,
        tax_rate: ql.taxRate,
        tax_amount: ql.taxAmount,
        line_total: ql.lineTotal,
        kv_reference_sku: '',
        line_status: 'DRAFT'
      }));

      const recipientSnap = {
        is_guest: true,
        customer_id: resolvedCustomer.customer_id,
        customer_code: resolvedCustomer.customer_code,
        customer_name: recipientName,
        address_id: savedAddr ? savedAddr.address_id : '',
        recipient_name: recipientName,
        recipient_phone: rawPhone,
        recipient_email: email,
        province: isCounterPickup ? '' : province,
        district: isCounterPickup ? '' : district,
        ward: isCounterPickup ? '' : ward,
        address_line: isCounterPickup ? 'Nhận tại kho / Bán tại quầy (MN_PPTANSAIGON)' : addressLine,
        latitude: lat,
        longitude: lng,
        gps_accuracy_m: input.gps_accuracy_m != null && input.gps_accuracy_m !== '' ? Number(input.gps_accuracy_m) : '',
        geocode_provider: String(input.geocode_provider || '').trim(),
        access_instructions: String(input.access_instructions || '').trim(),
        truck_access: input.truck_access === true,
        parking_notes: String(input.parking_notes || '').trim(),
        delivery_time_note: String(input.delivery_time_note || '').trim(),
        fragile_handling_note: String(input.fragile_handling_note || '').trim()
      };

      const pricingSnapshot = {
        version: 1,
        is_guest: true,
        idempotency_key_hash: keyHash,
        request_hash: requestHash,
        currency: 'VND',
        calculated_at: now,
        lines: itemRows.map((it, idx) => ({
          order_item_id: it.order_item_id,
          product_id: it.product_id,
          sku: it.sku_snapshot,
          product_name: it.product_name_snapshot,
          unit_id: it.unit_id,
          unit: it.unit_snapshot,
          quantity: it.quantity_ordered,
          unit_price: it.unit_price,
          unit_factor: guestQuote.lines[idx].unitFactor || 1,
          base_unit_code: guestQuote.lines[idx].baseUnitCode || it.unit_snapshot,
          base_equivalent_quantity: Math.round((Number(it.quantity_ordered) || 0) * (Number(guestQuote.lines[idx].unitFactor) || 1) * 1000) / 1000,
          derived_from_unit_code: guestQuote.lines[idx].derivedFromUnitCode || '',
          price_line_total: Math.round(it.unit_price * it.quantity_ordered),
          price_list_id: guestQuote.lines[idx].priceListId,
          price_item_id: guestQuote.lines[idx].priceItemId,
          kv_reference_sku: '',
          tax_rule_id: guestQuote.lines[idx].taxRuleId,
          tax_rate_percent: guestQuote.lines[idx].taxRate,
          tax_included: guestQuote.lines[idx].taxIncluded,
          tax_amount: guestQuote.lines[idx].taxAmount,
          line_total: it.line_total
        })),
        subtotal: subtotal,
        discount_amount: 0,
        tax_amount: taxTotal,
        merchandise_total_including_tax: lineTotal,
        delivery_fee: deliveryFee,
        grand_total: grandTotal
      };

      const taxSnapshot = {
        version: 1,
        tax_rule_pending: !!guestQuote.taxRulePending,
        calculated_at: now,
        lines: itemRows.map((it, idx) => ({
          order_item_id: it.order_item_id,
          product_id: it.product_id,
          tax_rule_id: guestQuote.lines[idx].taxRuleId,
          tax_rate_percent: guestQuote.lines[idx].taxRate,
          tax_included: guestQuote.lines[idx].taxIncluded,
          tax_amount: guestQuote.lines[idx].taxAmount
        })),
        tax_total: taxTotal
      };

      const deliverySnapshot = Object.assign({}, guestQuote.delivery || {}, {
        customer_address_id: savedAddr ? savedAddr.address_id : '',
        zone_source: isCounterPickup ? 'COUNTER_PICKUP' : 'SYSTEM_SETTINGS_DELIVERY_ZONE_MAP',
        distance_source: lat !== '' ? 'GPS_COORDS_RECORDED_AWAITING_ROUTE' : 'NOT_APPLIED_NO_TRUSTED_ROUTE_DISTANCE'
      });

      order = {
        sales_order_id: String(orderId),
        order_code: orderCode,
        customer_id: resolvedCustomer.customer_id,
        sales_user_id: '',
        created_by: actor.user_id,
        address_id: savedAddr ? savedAddr.address_id : '',
        order_source: 'WEBSITE',
        order_date: now,
        requested_delivery_at: String(input.requested_delivery_at || ''),
        confirmed_at: '',
        recipient_snapshot_json: JSON.stringify(recipientSnap),
        pricing_snapshot_json: JSON.stringify(pricingSnapshot),
        tax_snapshot_json: JSON.stringify(taxSnapshot),
        delivery_fee_snapshot_json: JSON.stringify(deliverySnapshot),
        subtotal: subtotal,
        discount_amount: 0,
        tax_amount: taxTotal,
        delivery_fee: deliveryFee,
        grand_total: grandTotal,
        paid_amount_cache: 0,
        payment_status: 'UNPAID',
        fulfillment_status: 'DRAFT',
        delivery_status: 'NOT_SCHEDULED',
        customer_note: String(input.customer_note || ''),
        internal_note: '[GUEST WEB]' + (lat !== '' ? ' GPS: ' + lat + ',' + lng : ' Không có GPS (KH tự xác nhận)'),
        cancelled_at: '',
        cancelled_by: '',
        cancel_reason: '',
        updated_at: now,
        updated_by: actor.user_id
      };
      MN_DB.insertUnlocked_('SalesOrders', order, actor.user_id);
    }

    const missingItems = itemRows.filter(it => !MN_DB.byId('SalesOrderItems', it.order_item_id));
    if (missingItems.length) MN_DB.batchInsertUnlocked_('SalesOrderItems', missingItems, actor.user_id);
    mnOrderEventUnlocked_(order.sales_order_id, 'CREATED', actor.user_id, 'Khách đặt nhanh không đăng nhập (Guest)', null, {
      order_code: order.order_code,
      grand_total: order.grand_total,
      is_guest: true
    });

    let recSummary = {};
    try { recSummary = JSON.parse(order.recipient_snapshot_json || '{}'); } catch (_) {}
    return {
      success: true,
      recovered: wasExisting,
      isGuest: true,
      orderId: order.sales_order_id,
      orderCode: order.order_code,
      customerCode: resolvedCustomer ? resolvedCustomer.customer_code : '',
      itemCount: itemRows.length,
      subtotal: Number(order.subtotal || 0),
      taxTotal: Number(order.tax_amount || 0),
      deliveryFee: Number(order.delivery_fee || 0),
      grandTotal: Number(order.grand_total || 0),
      fulfillmentStatus: order.fulfillment_status,
      deliveryType: deliveryType,
      deliveryRuleName: guestQuote.deliveryRuleName || '',
      taxRulePending: !!guestQuote.taxRulePending,
      deliveryRulePending: !!guestQuote.deliveryRulePending,
      recipientSummary: {
        recipientName: recSummary.recipient_name || recipientName,
        recipientPhone: recSummary.recipient_phone || rawPhone,
        addressLine: recSummary.address_line || addressLine,
        ward: recSummary.ward || ward,
        district: recSummary.district || district,
        province: recSummary.province || province,
        latitude: recSummary.latitude !== undefined ? recSummary.latitude : lat,
        longitude: recSummary.longitude !== undefined ? recSummary.longitude : lng
      }
    };
  });

  if (!outcome.recovered) mnCatalogInvalidateStorefrontCache_();
  return outcome;
}
