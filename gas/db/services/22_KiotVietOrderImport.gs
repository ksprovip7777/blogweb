/**
 * KiotViet detailed-order export importer – Backend 2 only.
 *
 * Exact 39-column mapping is locked to the verified XLSX header order
 * A:AM. Ownership scope is Chi nhánh xử lý = MN_PPTANSAIGON.
 * This importer writes source archive tables only; it never creates CRM
 * customers, internal SalesOrders, inventory, receipts or customer debt.
 *
 * Import is stage -> inspect -> explicit commit. Re-import unchanged payload
 * updates last-seen metadata without creating a new version.
 */

const MN_KV_ORDER_SOURCE_HEADERS = Object.freeze([
  'Chi nhánh xử lý','Chi nhánh tạo','Mã đặt hàng','Mã hóa đơn','Thời gian',
  'Thời gian tạo','Mã khách hàng','Tên khách hàng','Điện thoại',
  'Địa chỉ (Khách hàng)','Khu vực (Khách hàng)','Phường/Xã (Khách hàng)',
  'Người nhận đặt','Kênh bán','Người tạo','Ghi chú','Tổng tiền hàng',
  'Giảm giá phiếu đặt','Khách cần trả','Khách đã trả','Tiền mặt','Thẻ','ĐVT',
  'Chuyển khoản','Ví','Điểm','Thời gian giao hàng','Trạng thái','Mã hàng',
  'Mã vạch','Tên hàng','Thương hiệu','Ghi chú hàng hóa','Số lượng',
  'Đơn giá','Giảm giá %','Giảm giá','Giá bán','Thành tiền'
]);

function mnKvOrderRawText_(value) {
  if (value===null || value===undefined) return '';
  return value instanceof Date ? value.toISOString() : String(value);
}

function mnKvOrderDecimal_(value,label,allowBlank) {
  if (value===null || value===undefined || String(value).trim()==='') {
    mnAssert_(allowBlank!==false,'Thiếu '+label+'.');
    return '';
  }
  if (typeof value==='number') {
    mnAssert_(Number.isFinite(value),label+' không hợp lệ.');
    return value;
  }
  let s=String(value).trim().replace(/\s/g,'').replace(/[^0-9,\.\-]/g,'');
  const comma=s.lastIndexOf(','), dot=s.lastIndexOf('.');
  if (comma>=0 && dot>=0) {
    if (comma>dot) s=s.replace(/\./g,'').replace(',','.');
    else s=s.replace(/,/g,'');
  } else if (comma>=0) {
    const decimals=s.length-comma-1;
    s=decimals>0 && decimals<=2 ? s.replace(',','.') : s.replace(/,/g,'');
  } else if (dot>=0) {
    const decimals=s.length-dot-1;
    if (decimals===3) s=s.replace(/\./g,'');
  }
  const n=Number(s);
  mnAssert_(Number.isFinite(n),label+' không hợp lệ: '+value);
  return n;
}

function mnKvOrderMoney_(value,label,allowBlank) {
  const n=mnKvOrderDecimal_(value,label,allowBlank);
  if (n==='') return '';
  const rounded=Math.round(n);
  mnAssert_(Number.isSafeInteger(rounded) && rounded>=0,label+' phải là số tiền không âm trong phạm vi an toàn.');
  return rounded;
}

function mnKvOrderInteger_(value,label,allowBlank) {
  const n=mnKvOrderDecimal_(value,label,allowBlank);
  if (n==='') return '';
  mnAssert_(Number.isSafeInteger(n),label+' phải là số nguyên.');
  return n;
}

function mnKvNormalizeOrderRow_(raw) {
  const handling=mnKvOrderRawText_(raw['Chi nhánh xử lý']);
  const orderCode=mnKvOrderRawText_(raw['Mã đặt hàng']);
  mnAssert_(handling.trim(),'Thiếu Chi nhánh xử lý; không thể xác định NPP sở hữu đơn nguồn.');
  mnAssert_(orderCode.trim(),'Thiếu Mã đặt hàng.');
  const header={
    kv_order_code:orderCode,kv_invoice_code:mnKvOrderRawText_(raw['Mã hóa đơn']),
    kv_order_time:mnKvOrderRawText_(raw['Thời gian']),
    kv_created_at:mnKvOrderRawText_(raw['Thời gian tạo']),
    kv_delivery_time:mnKvOrderRawText_(raw['Thời gian giao hàng']),
    kv_order_status:mnKvOrderRawText_(raw['Trạng thái']),
    kv_handling_branch:handling,
    kv_created_branch:mnKvOrderRawText_(raw['Chi nhánh tạo']),
    kv_customer_code:mnKvOrderRawText_(raw['Mã khách hàng']),
    kv_customer_name:mnKvOrderRawText_(raw['Tên khách hàng']),
    kv_customer_phone:mnKvOrderRawText_(raw['Điện thoại']),
    kv_customer_address:mnKvOrderRawText_(raw['Địa chỉ (Khách hàng)']),
    kv_customer_area:mnKvOrderRawText_(raw['Khu vực (Khách hàng)']),
    kv_customer_ward:mnKvOrderRawText_(raw['Phường/Xã (Khách hàng)']),
    kv_receiver_name:mnKvOrderRawText_(raw['Người nhận đặt']),
    kv_sales_channel:mnKvOrderRawText_(raw['Kênh bán']),
    kv_creator_name:mnKvOrderRawText_(raw['Người tạo']),
    kv_order_note:mnKvOrderRawText_(raw['Ghi chú']),
    kv_order_subtotal:mnKvOrderMoney_(raw['Tổng tiền hàng'],'Tổng tiền hàng',true),
    kv_order_discount_amt:mnKvOrderMoney_(raw['Giảm giá phiếu đặt'],'Giảm giá phiếu đặt',true),
    kv_amount_due:mnKvOrderMoney_(raw['Khách cần trả'],'Khách cần trả',true),
    kv_amount_paid:mnKvOrderMoney_(raw['Khách đã trả'],'Khách đã trả',true),
    kv_pay_cash:mnKvOrderMoney_(raw['Tiền mặt'],'Tiền mặt',true),
    kv_pay_card:mnKvOrderMoney_(raw['Thẻ'],'Thẻ',true),
    kv_pay_transfer:mnKvOrderMoney_(raw['Chuyển khoản'],'Chuyển khoản',true),
    kv_pay_wallet:mnKvOrderMoney_(raw['Ví'],'Ví',true),
    kv_pay_points:mnKvOrderInteger_(raw['Điểm'],'Điểm loyalty',true)
  };
  const item={
    kv_sku_code:mnKvOrderRawText_(raw['Mã hàng']),
    kv_barcode:mnKvOrderRawText_(raw['Mã vạch']),
    kv_product_name:mnKvOrderRawText_(raw['Tên hàng']),
    kv_brand_name:mnKvOrderRawText_(raw['Thương hiệu']),
    kv_uom:mnKvOrderRawText_(raw['ĐVT']),
    kv_item_note:mnKvOrderRawText_(raw['Ghi chú hàng hóa']),
    kv_qty:mnKvOrderDecimal_(raw['Số lượng'],'Số lượng',false),
    kv_unit_price:mnKvOrderDecimal_(raw['Đơn giá'],'Đơn giá',true),
    kv_item_discount_pct:mnKvOrderDecimal_(raw['Giảm giá %'],'Giảm giá %',true),
    kv_item_discount_amt:mnKvOrderMoney_(raw['Giảm giá'],'Giảm giá dòng',true),
    kv_sell_price:mnKvOrderDecimal_(raw['Giá bán'],'Giá bán',true),
    kv_line_total:mnKvOrderMoney_(raw['Thành tiền'],'Thành tiền',true)
  };
  mnAssert_(item.kv_qty>0,'Số lượng phải lớn hơn 0.');
  ['kv_unit_price','kv_sell_price'].forEach(key=>{
    if(item[key]!=='') mnAssert_(item[key]>=0,key+' không được âm.');
  });
  mnAssert_(item.kv_sku_code || item.kv_barcode || String(item.kv_product_name).trim(),
    'Dòng hàng thiếu SKU, barcode và tên hàng; không thể định danh.');
  if (item.kv_item_discount_pct!=='') {
    mnAssert_(item.kv_item_discount_pct>=0 && item.kv_item_discount_pct<=100,
      'Giảm giá % phải nằm trong khoảng 0–100.');
  }
  if (header.kv_pay_points!=='') mnAssert_(header.kv_pay_points>=0,'Điểm loyalty không được âm.');
  return {source_scope_code:'MN_PPTANSAIGON',source_order_id:orderCode,header,item};
}

function mnKvOrderBaseIdentity_(item) {
  const unit=mnKvNormalizeText_(item.kv_uom);
  if (item.kv_sku_code) return 'SKU:'+String(item.kv_sku_code).trim().toUpperCase()+'|UOM:'+unit;
  if (item.kv_barcode) return 'BAR:'+String(item.kv_barcode).trim().toUpperCase()+'|UOM:'+unit;
  return 'NAME:'+mnKvNormalizeText_(item.kv_product_name)+'|UOM:'+unit;
}

function mnKvOrderExistingBaseIdentity_(row) {
  let barcode='';
  try { barcode=mnKvOrderRawText_(JSON.parse(row.raw_item_json||'{}')['Mã vạch']); } catch(e) {}
  const item={
    kv_sku_code:row.source_sku,kv_barcode:barcode,
    kv_product_name:row.source_product_name,kv_uom:row.source_unit
  };
  return mnKvOrderBaseIdentity_(item);
}

function mnKvOrderEnsureVersion_(table,entityId,payload,payloadHash,batchId,sourceFileId,actorId) {
  const isOrder=table==='KVSourceOrderVersions';
  const fkField=isOrder?'kv_order_id':'kv_item_id';
  const versions=MN_DB.all(table).filter(row=>String(row[fkField])===String(entityId));
  const existingForBatch=versions.find(row=>
    String(row.payload_hash)===String(payloadHash) &&
    String(row.import_batch_id)===String(batchId)
  );
  if (existingForBatch) return existingForBatch;
  const versionNumber=versions.reduce((max,row)=>Math.max(max,Number(row.version_number)||0),0)+1;
  const versionId=String(entityId)+':V'+versionNumber;
  const existingById=MN_DB.byId(table,versionId);
  if (existingById) return existingById;
  const row=isOrder?{
    version_id:versionId,kv_order_id:String(entityId),version_number:versionNumber,
    payload_json:JSON.stringify(payload),payload_hash:payloadHash,captured_at:mnNow_(),
    change_type:versions.length?'UPDATE':'FIRST_IMPORT',import_batch_id:String(batchId),
    source_file_id:sourceFileId||'',captured_by:actorId||''
  }:{
    item_version_id:versionId,kv_item_id:String(entityId),version_number:versionNumber,
    payload_json:JSON.stringify(payload),payload_hash:payloadHash,captured_at:mnNow_(),
    change_type:versions.length?'UPDATE':'FIRST_IMPORT',import_batch_id:String(batchId),
    source_file_id:sourceFileId||''
  };
  return MN_DB.insertUnlocked_(table,row,actorId||null).data;
}

function mnKvOrderPlanItems_(orderCode,kvOrderId,newRows,existingRows) {
  const oldGroups={},newGroups={};
  existingRows.forEach(row=>{
    const key=mnKvOrderExistingBaseIdentity_(row);
    (oldGroups[key]||(oldGroups[key]=[])).push(row);
  });
  newRows.forEach(entry=>{
    const key=mnKvOrderBaseIdentity_(entry.item);
    entry.baseKey=key;
    entry.payloadHash=mnKvHash_(entry.item);
    (newGroups[key]||(newGroups[key]=[])).push(entry);
  });
  const plans=[];
  const allKeys=new Set(Object.keys(oldGroups).concat(Object.keys(newGroups)));
  allKeys.forEach(key=>{
    const olds=(oldGroups[key]||[]).slice();
    const news=(newGroups[key]||[]).slice();
    const matchedOld=new Set(),matchedNew=new Set();
    const oldHashCounts={},newHashCounts={};
    olds.forEach(row=>oldHashCounts[row.payload_hash]=(oldHashCounts[row.payload_hash]||0)+1);
    news.forEach(entry=>newHashCounts[entry.payloadHash]=(newHashCounts[entry.payloadHash]||0)+1);
    Object.keys(newHashCounts).forEach(hash=>{
      if (newHashCounts[hash]>1 && (oldHashCounts[hash]||0)>0) {
        throw new Error('Dòng hàng trùng fingerprint không thể đối chiếu an toàn trong đơn '+orderCode+'.');
      }
    });
    news.forEach(entry=>{
      const candidates=olds.filter(row=>!matchedOld.has(String(row.kv_item_id)) &&
        String(row.payload_hash)===String(entry.payloadHash));
      if (candidates.length===1) {
        const old=candidates[0];
        matchedOld.add(String(old.kv_item_id));matchedNew.add(entry);
        plans.push({existing:old,entry:entry,sourceItemId:old.source_item_id});
      }
    });
    const oldRemain=olds.filter(row=>!matchedOld.has(String(row.kv_item_id)));
    const newRemain=news.filter(entry=>!matchedNew.has(entry));
    if (oldRemain.length===1 && newRemain.length===1) {
      plans.push({existing:oldRemain[0],entry:newRemain[0],sourceItemId:oldRemain[0].source_item_id});
      return;
    }
    if (oldRemain.length===0 && newRemain.length>0) {
      const sorted=newRemain.slice().sort((a,b)=>a.payloadHash.localeCompare(b.payloadHash));
      const seen=new Set();
      sorted.forEach((entry,index)=>{
        mnAssert_(!seen.has(entry.payloadHash),
          'Có nhiều dòng hàng giống hệt nhau trong đơn '+orderCode+'; cần đối soát định danh thủ công.');
        seen.add(entry.payloadHash);
        const sourceItemId='FP1-'+mnKvHash_({
          order_code:orderCode,base_key:key,payload_hash:entry.payloadHash,ordinal:index+1
        }).slice(0,32).toUpperCase();
        plans.push({existing:null,entry:entry,sourceItemId:sourceItemId});
      });
      return;
    }
    if (oldRemain.length===0 && newRemain.length===0) return;
    if (oldRemain.length>0 && newRemain.length===0) {
      throw new Error('Đơn '+orderCode+' có dòng nguồn đã biến mất khỏi file mới; cần đối soát trước khi cập nhật.');
    }
    throw new Error('Đơn '+orderCode+' có nhiều dòng cùng định danh sản phẩm nhưng không ghép được duy nhất; cần đối soát thủ công.');
  });
  plans.forEach(plan=>{
    if (!plan.existing) return;
    const committed=MN_DB.all('InboundReservations').filter(row=>
      String(row.kv_item_id)===String(plan.existing.kv_item_id) &&
      !['RELEASED','CANCELLED'].includes(String(row.reservation_status))
    ).reduce((sum,row)=>sum+Number(row.quantity_committed),0);
    mnAssert_(Number(plan.entry.item.kv_qty)>=committed,
      'Số lượng dòng KiotViet mới thấp hơn lượng đã cam kết hàng chờ về; cần đối soát trước khi cập nhật.');
  });
  return plans;
}

function mnKvOrderClassifyNote_(rawNote) {
  const low = String(rawNote || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  if (!low) return { category: '', entities: {}, version: 'v1.0', confidence: 0 };
  const tags = [];
  if (/\b(vo|be|hu|bu|den bu|doi tra|tra 1 hop)\b/.test(low)) tags.push('BREAKAGE');
  if (/\b(km|khuyen mai|chiet khau|tem cao|voucher)\b/.test(low)) tags.push('PROMOTION');
  if (/\b(tang|qua tang|t\/k)\b/.test(low)) tags.push('GIFT');
  if (/\b(vat|hoa don|xuat hd|mst)\b/.test(low)) tags.push('VAT');
  if (/\b(giao|kho|chanh|nha xe|dia chi|gui)\b/.test(low)) tags.push('DELIVERY');
  if (/\b(ck|chuyen khoan|tien mat|dat coc|coc)\b/.test(low)) tags.push('PAYMENT');
  const phoneM = String(rawNote || '').match(/\b(0\d{8,10})\b/);
  return {
    category: tags.length ? tags[0] : 'GENERAL',
    entities: { tags: tags, phones: phoneM ? [phoneM[1]] : [] },
    version: 'v1.0',
    confidence: tags.length ? 0.85 : 0.4
  };
}

function mnKvOrderCreateNoteReviews_(kvOrderId,plannedItems,header,actorId) {
  const orderNote=String(header.kv_order_note||'');
  if (orderNote.trim()) {
    const noteId=String(kvOrderId)+':ORDER_NOTE:'+mnKvHash_(orderNote).slice(0,20);
    if (!MN_DB.byId('KVNoteReviews',noteId)) {
      const cls=mnKvOrderClassifyNote_(orderNote);
      const previous=MN_DB.all('KVNoteReviews').filter(row=>
        String(row.kv_order_id)===String(kvOrderId) && row.note_scope==='ORDER_NOTE'
      ).slice(-1)[0];
      MN_DB.insertUnlocked_('KVNoteReviews',{
        note_review_id:noteId,kv_order_id:String(kvOrderId),kv_item_id:'',
        note_scope:'ORDER_NOTE',raw_note_text:orderNote,
        suggested_category:cls.category,suggested_entities_json:JSON.stringify(cls.entities),
        classifier_version:cls.version,confidence_score:cls.confidence,
        review_status:'PENDING',reviewed_by:'',reviewed_at:'',
        review_note:'',approved_action_json:'',applied_at:'',
        applied_reference_type:'',applied_reference_id:'',
        supersedes_review_id:previous?previous.note_review_id:''
      },actorId||null);
    }
  }
  plannedItems.forEach(plan=>{
    const note=String(plan.entry.item.kv_item_note||'');
    if (!note.trim()) return;
    const itemId=plan.existing?plan.existing.kv_item_id:
      (MN_DB.all('KVSourceItems').find(row=>
        String(row.kv_order_id)===String(kvOrderId) &&
        String(row.source_item_id)===String(plan.sourceItemId)
      )||{}).kv_item_id;
    if (!itemId) return;
    const noteId=String(itemId)+':ITEM_NOTE:'+mnKvHash_(note).slice(0,20);
    if (!MN_DB.byId('KVNoteReviews',noteId)) {
      const cls=mnKvOrderClassifyNote_(note);
      const previous=MN_DB.all('KVNoteReviews').filter(row=>
        String(row.kv_item_id)===String(itemId) && row.note_scope==='ITEM_NOTE'
      ).slice(-1)[0];
      MN_DB.insertUnlocked_('KVNoteReviews',{
        note_review_id:noteId,kv_order_id:String(kvOrderId),kv_item_id:String(itemId),
        note_scope:'ITEM_NOTE',raw_note_text:note,
        suggested_category:cls.category,suggested_entities_json:JSON.stringify(cls.entities),
        classifier_version:cls.version,confidence_score:cls.confidence,
        review_status:'PENDING',reviewed_by:'',reviewed_at:'',
        review_note:'',approved_action_json:'',applied_at:'',
        applied_reference_type:'',applied_reference_id:'',
        supersedes_review_id:previous?previous.note_review_id:''
      },actorId||null);
    }
  });
}

function mnKvOrderCommitGroup_(orderCode,entries,batchId,sourceFileId,actorId) {
  const first=entries[0].normalized;
  const header=first.header;
  const headerHash=mnKvHash_(header);
  entries.forEach(entry=>{
    mnAssert_(mnKvHash_(entry.normalized.header)===headerHash,
      'Các dòng cùng đơn '+orderCode+' có thông tin header không đồng nhất.');
  });
  const current=MN_DB.all('KVSourceOrders').find(row=>
    String(row.source_system)==='KIOTVIET' &&
    String(row.source_scope_code)==='MN_PPTANSAIGON' &&
    String(row.source_order_id)===String(orderCode)
  );
  const kvOrderId=current?String(current.kv_order_id):mnId_();
  const existingItems=current?MN_DB.all('KVSourceItems').filter(row=>
    String(row.kv_order_id)===kvOrderId
  ):[];
  const planned=mnKvOrderPlanItems_(orderCode,kvOrderId,entries,existingItems);
  const canonicalItems=planned.map(plan=>({
    source_item_id:plan.sourceItemId,item:plan.entry.item
  })).sort((a,b)=>a.source_item_id.localeCompare(b.source_item_id));
  const orderPayload={header:header,items:canonicalItems};
  const orderHash=mnKvHash_(orderPayload);
  const now=mnNow_();
  let orderRow=current;
  if (!orderRow) {
    orderRow=MN_DB.insertUnlocked_('KVSourceOrders',{
      kv_order_id:kvOrderId,source_system:'KIOTVIET',
      source_scope_code:'MN_PPTANSAIGON',source_order_id:String(orderCode),
      source_order_code:String(orderCode),current_version_id:'',
      source_created_at:'',source_updated_at:'',
      source_status:header.kv_order_status,
      source_customer_id:header.kv_customer_code,
      source_customer_name:header.kv_customer_name,
      source_total_amount:header.kv_amount_due,
      source_paid_amount:header.kv_amount_paid,
      current_payload_json:JSON.stringify(orderPayload),
      current_payload_hash:orderHash,first_imported_at:now,last_imported_at:now,
      last_seen_batch_id:String(batchId),source_file_id:sourceFileId||'',
      source_row_number:Math.min.apply(null,entries.map(e=>e.sourceRowNumber))
    },actorId||null).data;
  }
  const currentVersion=orderRow.current_version_id
    ?MN_DB.byId('KVSourceOrderVersions',orderRow.current_version_id):null;
  let orderVersion=currentVersion && currentVersion.payload_hash===orderHash
    ?currentVersion:null;
  if (!orderVersion) {
    orderVersion=mnKvOrderEnsureVersion_(
      'KVSourceOrderVersions',kvOrderId,orderPayload,orderHash,batchId,sourceFileId,actorId
    );
  }

  const committedPlans=[];
  planned.forEach(plan=>{
    const item=plan.entry.item;
    const raw=plan.entry.raw;
    const payload={item:item,raw:raw};
    const payloadHash=plan.entry.payloadHash;
    let row=plan.existing;
    if (!row) {
      row=MN_DB.all('KVSourceItems').find(existing=>
        String(existing.kv_order_id)===kvOrderId &&
        String(existing.source_item_id)===String(plan.sourceItemId)
      )||null;
    }
    if (!row) {
      const kvItemId=mnId_();
      row=MN_DB.insertUnlocked_('KVSourceItems',{
        kv_item_id:kvItemId,kv_order_id:kvOrderId,
        source_item_id:String(plan.sourceItemId),source_line_id_raw:'',
        identity_method:'FINGERPRINT',
        identity_confidence:item.kv_sku_code||item.kv_barcode?1:0.75,
        source_product_id:'',source_sku:item.kv_sku_code,
        source_product_name:item.kv_product_name,
        source_quantity:item.kv_qty,source_unit:item.kv_uom,
        source_unit_price:item.kv_unit_price,source_sell_price:item.kv_sell_price,
        source_line_total:item.kv_line_total,
        raw_item_json:JSON.stringify(raw),payload_hash:payloadHash,
        source_file_id:sourceFileId||'',source_row_number:plan.entry.sourceRowNumber,
        order_line_uid:mnId_()
      },actorId||null).data;
    }
    const versions=MN_DB.all('KVSourceItemVersions').filter(v=>
      String(v.kv_item_id)===String(row.kv_item_id)
    );
    const currentItemVersion=versions.find(v=>String(v.payload_hash)===String(row.payload_hash));
    if (String(row.payload_hash)!==String(payloadHash) || !currentItemVersion) {
      mnKvOrderEnsureVersion_(
        'KVSourceItemVersions',row.kv_item_id,payload,payloadHash,batchId,sourceFileId,actorId
      );
    }
    const changes={
      source_product_id:'',source_sku:item.kv_sku_code,
      source_product_name:item.kv_product_name,
      source_quantity:item.kv_qty,source_unit:item.kv_uom,
      source_unit_price:item.kv_unit_price,source_sell_price:item.kv_sell_price,
      source_line_total:item.kv_line_total,raw_item_json:JSON.stringify(raw),
      payload_hash:payloadHash,source_file_id:sourceFileId||'',
      source_row_number:plan.entry.sourceRowNumber
    };
    if (Object.keys(changes).some(key=>String(row[key]??'')!==String(changes[key]??''))) {
      row=MN_DB.updateUnlocked_('KVSourceItems',row.kv_item_id,changes,actorId,
        'Refresh current KiotViet source item; versions are immutable').data;
    }
    plan.committedKvItemId=row.kv_item_id;
    committedPlans.push(plan);
  });

  const pointer=orderVersion.version_id;
  const batchVersion=MN_DB.all('KVSourceOrderVersions').find(v=>
    String(v.kv_order_id)===String(kvOrderId) && String(v.import_batch_id)===String(batchId)
  );
  const action=batchVersion
    ?(String(batchVersion.change_type)==='FIRST_IMPORT'?'CREATED':'CHANGED')
    :'UNCHANGED';
  const orderChanges={
    current_version_id:pointer,current_payload_json:JSON.stringify(orderPayload),
    current_payload_hash:orderHash,source_status:header.kv_order_status,
    source_customer_id:header.kv_customer_code,
    source_customer_name:header.kv_customer_name,
    source_total_amount:header.kv_amount_due,
    source_paid_amount:header.kv_amount_paid,
    last_imported_at:now,last_seen_batch_id:String(batchId),
    source_file_id:sourceFileId||'',
    source_row_number:Math.min.apply(null,entries.map(e=>e.sourceRowNumber))
  };
  if (current) {
    orderRow=MN_DB.updateUnlocked_('KVSourceOrders',kvOrderId,orderChanges,actorId,
      'Refresh KiotViet source order; immutable versions preserved').data;
  } else {
    orderRow=MN_DB.updateUnlocked_('KVSourceOrders',kvOrderId,orderChanges,actorId,
      'Set first source order version').data;
  }
  mnKvOrderCreateNoteReviews_(kvOrderId,committedPlans,header,actorId);
  return {
    kvOrderId:kvOrderId,orderCode:orderCode,
    action:action,
    itemCount:planned.length,versionId:pointer
  };
}

/** Start a detailed-order import batch and source-file metadata. */
function mnKvStartOrderImport(options,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.STAGE');
  mnRegisterAllSchemas();
  options=options||{};
  const now=mnNow_(),batchId=mnId_();
  MN_DB.insert('KVImportBatches',{
    import_batch_id:batchId,source_system:'KIOTVIET',
    source_branch_code:'MN_PPTANSAIGON',source_scope_code:'MN_PPTANSAIGON',
    import_method:options.importMethod||'FILE',started_at:now,
    total_records:0,success_count:0,unchanged_count:0,changed_count:0,error_count:0,
    batch_status:'STAGING',error_details_json:'{}',initiated_by:principal.userId,
    source_timezone:options.sourceTimezone||''
  },principal.userId);
  let sourceFileId='';
  if (options.sourceFileName && options.fileHashSha256) {
    sourceFileId=mnId_();
    MN_DB.insert('KVSourceFiles',{
      source_file_id:sourceFileId,import_batch_id:batchId,
      source_file_name:String(options.sourceFileName),file_format:options.fileFormat||'XLSX',
      storage_provider:options.storageProvider||'',storage_file_id:options.storageFileId||'',
      file_url:options.fileUrl||'',file_size_bytes:options.fileSizeBytes||'',
      file_hash_sha256:String(options.fileHashSha256),source_sheet_name:options.sheetName||'',
      header_row_number:options.headerRowNumber||1,
      first_data_row_number:options.firstDataRowNumber||2,
      last_data_row_number:options.lastDataRowNumber||'',
      row_count:options.rowCount||0,captured_at:now,captured_by:principal.userId
    },principal.userId);
  }
  return {success:true,batchId:batchId,sourceFileId:sourceFileId};
}

/** Stage rows after enforcing exact A:AM header position mapping. */
function mnKvStageOrderRows(batchId,rawRows,options,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.STAGE');
  mnRegisterAllSchemas();
  options=options||{};
  mnAssert_(Array.isArray(rawRows)&&rawRows.length>0,'rawRows phải có ít nhất một dòng.');
  MN_KV_ORDER_SOURCE_HEADERS.forEach(header=>
    mnAssert_(Object.prototype.hasOwnProperty.call(rawRows[0],header),
      'File đơn hàng thiếu header: '+header)
  );
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch && batch.source_scope_code==='MN_PPTANSAIGON','Import batch không tồn tại hoặc sai scope.');
  const sh=mnKvEnsureStagingSheet_();
  const sourceFileId=String(options.sourceFileId||'');
  const staged=[],groupRows={};
  let filtered=0,invalid=0,ready=0;
  rawRows.forEach((raw,index)=>{
    const orderCode=mnKvOrderRawText_(raw['Mã đặt hàng']);
    const branch=mnKvOrderRawText_(raw['Chi nhánh xử lý']);
    let status='READY',error='',normalized={};
    if (!branch.trim()) {
      status='ERROR';error='Thiếu Chi nhánh xử lý; không thể xác định NPP sở hữu đơn nguồn.';invalid++;
    } else if (branch.trim()!=='MN_PPTANSAIGON') {
      status='FILTERED';filtered++;
    } else {
      try {
        normalized=mnKvNormalizeOrderRow_(raw);
        ready++;
      } catch(e) {
        status='ERROR';error=String(e.message||e);invalid++;
      }
    }
    const rowNumber=Number(raw.__source_row_number||((Number(options.firstDataRowNumber)||2)+index));
    const stageId=mnId_();
    staged.push({
      values:[
        stageId,batchId,sourceFileId,'ORDER_ITEM',
        branch.trim()==='MN_PPTANSAIGON'?'MN_PPTANSAIGON':'',
        branch.trim(),orderCode,rowNumber,JSON.stringify(raw),
        status==='READY'?JSON.stringify(normalized):'',
        status==='READY'?mnKvHash_(normalized):'',
        status,error,'','','',mnNow_(),''
      ],
      orderCode:orderCode
    });
    if (orderCode) (groupRows[orderCode]||(groupRows[orderCode]=[])).push(staged.length-1);
  });
  // Never import only a subset of an order if any of its lines are invalid.
  Object.keys(groupRows).forEach(code=>{
    const indexes=groupRows[code];
    const hasError=indexes.some(i=>staged[i].values[11]==='ERROR');
    const hasReady=indexes.some(i=>staged[i].values[11]==='READY');
    const hasFiltered=indexes.some(i=>staged[i].values[11]==='FILTERED');
    if (hasError || (hasReady&&hasFiltered)) {
      indexes.forEach(i=>{
        if (staged[i].values[11]==='READY') {
          staged[i].values[11]='ERROR';
          staged[i].values[12]=hasFiltered
            ?'Đơn nguồn có dòng thuộc nhiều Chi nhánh xử lý; cần đối soát toàn bộ đơn.'
            :'Một dòng của cùng đơn nguồn không hợp lệ; không import một phần đơn.';
          staged[i].values[9]='';staged[i].values[10]='';
          invalid++;ready--;
        }
      });
    }
  });
  if (staged.length) {
    const start=Math.max(2,sh.getLastRow()+1);
    sh.getRange(start,1,staged.length,MN_KV_STAGE.HEADERS.length)
      .setValues(staged.map(row=>row.values));
  }
  MN_DB.update('KVImportBatches',batchId,{
    total_records:rawRows.length,batch_status:'STAGED',
    error_details_json:JSON.stringify({
      filtered_out_of_scope:filtered,stage_invalid_count:invalid,
      ready_count:ready
    })
  },principal.userId,'Stage detailed KiotViet order rows');
  return {success:ready>0&&invalid===0,batchId,inputCount:rawRows.length,
    stagedCount:staged.length,readyCount:ready,
    filteredOutOfScope:filtered,invalidCount:invalid,sourceFileId:sourceFileId};
}

/** Read-only pre-commit audit. */
function mnKvInspectOrderImportBatch(batchId,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.AUDIT');
  mnRegisterAllSchemas();
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch,'Không tìm thấy import batch.');
  const sh=mnKvEnsureStagingSheet_(),last=sh.getLastRow();
  const rows=last>1?sh.getRange(2,1,last-1,MN_KV_STAGE.HEADERS.length).getValues():[];
  const ix={};MN_KV_STAGE.HEADERS.forEach((h,i)=>ix[h]=i);
  const selected=rows.filter(row=>String(row[ix.import_batch_id])===String(batchId)&&
    row[ix.entity_type]==='ORDER_ITEM');
  const counts={READY:0,ERROR:0,COMMITTED:0,FILTERED:0,OTHER:0};
  const groups={};const issues=[];let hashValid=0;
  selected.forEach((row,index)=>{
    const status=String(row[ix.stage_status]||'');
    if (Object.prototype.hasOwnProperty.call(counts,status)) counts[status]++;
    else counts.OTHER++;
    const code=String(row[ix.source_key]||'');
    if (code) (groups[code]||(groups[code]=[])).push(status);
    if (status==='READY'||status==='COMMITTED') {
      if (String(row[ix.source_scope_code])!=='MN_PPTANSAIGON' ||
          String(row[ix.source_branch_code])!=='MN_PPTANSAIGON') {
        issues.push({row:index+2,code:'SCOPE_MISMATCH',sourceOrderCode:code});
      }
      try {
        const payload=JSON.parse(String(row[ix.normalized_json]||''));
        if (mnKvHash_(payload)!==String(row[ix.payload_hash]||'')) {
          issues.push({row:index+2,code:'PAYLOAD_HASH_MISMATCH',sourceOrderCode:code});
        } else hashValid++;
        if (payload.source_scope_code!=='MN_PPTANSAIGON' ||
            payload.source_order_id!==code ||
            String(payload.header.kv_handling_branch||'').trim()!=='MN_PPTANSAIGON') {
          issues.push({row:index+2,code:'NORMALIZED_SCOPE_OR_KEY_MISMATCH',sourceOrderCode:code});
        }
      } catch(e) {
        issues.push({row:index+2,code:'INVALID_NORMALIZED_JSON',message:String(e.message||e)});
      }
    }
  });
  Object.keys(groups).forEach(code=>{
    const statuses=groups[code];
    if (statuses.includes('READY')&&statuses.includes('FILTERED')) {
      issues.push({code:'MIXED_HANDLING_BRANCH',sourceOrderCode:code});
    }
  });
  const validRows=counts.READY+counts.COMMITTED;
  return {
    success:selected.length>0 && validRows>0 && counts.ERROR===0 &&
      issues.length===0 && hashValid===validRows,
    batchId:batchId,batchStatus:batch.batch_status,
    stagedCount:selected.length,statusCounts:counts,
    hashValidCount:hashValid,issues:issues
  };
}

function mnKvProcessOrderBatch_(batchId,principal) {
  const sh=mnKvEnsureStagingSheet_(),last=sh.getLastRow();
  const ix={};MN_KV_STAGE.HEADERS.forEach((h,i)=>ix[h]=i);
  const rows=last>1?sh.getRange(2,1,last-1,MN_KV_STAGE.HEADERS.length).getValues():[];
  const selected=[];
  rows.forEach((row,index)=>{
    if (String(row[ix.import_batch_id])!==String(batchId) ||
        row[ix.entity_type]!=='ORDER_ITEM' || row[ix.stage_status]!=='READY') return;
    const normalized=JSON.parse(String(row[ix.normalized_json]||'{}'));
    selected.push({
      sheetRow:index+2,stageId:String(row[ix.stage_id]),
      sourceFileId:String(row[ix.source_file_id]||''),
      sourceRowNumber:Number(row[ix.source_row_number]),
      sourceOrderCode:String(row[ix.source_key]||''),
      raw:JSON.parse(String(row[ix.raw_json]||'{}')),
      normalized:normalized,
      item:normalized.item||null
    });
  });
  const groups={};
  selected.forEach(entry=>(groups[entry.sourceOrderCode]||(groups[entry.sourceOrderCode]=[])).push(entry));
  let created=0,changed=0,unchanged=0,errors=0,processed=0;
  const recoverable=[];
  Object.keys(groups).forEach(orderCode=>{
    const entries=groups[orderCode];
    const fileId=entries[0].sourceFileId;
    try {
      const result=MN_DB.withLock(()=>mnKvOrderCommitGroup_(
        orderCode,entries,batchId,fileId,principal.userId
      ));
      const status=result.action;
      if (status==='CREATED') created++;
      else if (status==='CHANGED') changed++;
      else unchanged++;
      entries.forEach(entry=>{
        sh.getRange(entry.sheetRow,ix.stage_status+1).setValue('COMMITTED');
        sh.getRange(entry.sheetRow,ix.result_entity_id+1).setValue(result.kvOrderId);
        sh.getRange(entry.sheetRow,ix.result_action+1).setValue(status);
        sh.getRange(entry.sheetRow,ix.processed_at+1).setValue(mnNow_());
      });
      processed++;
    } catch(e) {
      errors++;
      const message=String(e.message||e);
      const isPreflight=/header không đồng nhất|fingerprint|biến mất|định danh sản phẩm|thiếu SKU|Số lượng phải|Giảm giá %|Chi nhánh xử lý|Mã đặt hàng/i.test(message);
      entries.forEach(entry=>{
        sh.getRange(entry.sheetRow,ix.error_message+1).setValue(message);
        if (isPreflight) sh.getRange(entry.sheetRow,ix.stage_status+1).setValue('ERROR');
      });
      if (!isPreflight) recoverable.push({orderCode:orderCode,message:message});
    }
  });
  const allRows=sh.getLastRow()>1
    ?sh.getRange(2,1,sh.getLastRow()-1,MN_KV_STAGE.HEADERS.length).getValues():[];
  const batchRows=allRows.filter(row=>String(row[ix.import_batch_id])===String(batchId)&&
    row[ix.entity_type]==='ORDER_ITEM');
  const readyLeft=batchRows.filter(row=>row[ix.stage_status]==='READY').length;
  const errorCount=batchRows.filter(row=>row[ix.stage_status]==='ERROR').length;
  const committedCount=batchRows.filter(row=>row[ix.stage_status]==='COMMITTED').length;
  const filteredCount=batchRows.filter(row=>row[ix.stage_status]==='FILTERED').length;
  const finalStatus=readyLeft>0?'PROCESSING_ERROR':(errorCount>0?'COMPLETED_WITH_ERRORS':'COMPLETED');
  MN_DB.update('KVImportBatches',batchId,{
    completed_at:readyLeft>0?'':mnNow_(),
    success_count:committedCount,unchanged_count:unchanged,
    changed_count:changed,error_count:errorCount+readyLeft,
    batch_status:finalStatus,
    error_details_json:JSON.stringify({
      created:created,changed:changed,unchanged:unchanged,
      errors:errorCount+readyLeft,readyForRetry:readyLeft,
      filteredOutOfScope:filteredCount,recoverableErrors:recoverable
    })
  },principal.userId,'Complete KiotViet order import processing');
  return {
    success:readyLeft===0&&errorCount===0,batchId:batchId,
    processedOrders:processed,created:created,changed:changed,
    unchanged:unchanged,errorCount:errorCount+readyLeft,
    filteredOutOfScope:filteredCount,status:finalStatus,
    recoverableErrors:recoverable
  };
}

/** Explicit commit gate; retry is allowed for PROCESSING_ERROR batches. */
function mnKvCommitOrderImportBatch(batchId,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.COMMIT');
  mnRegisterAllSchemas();
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch && ['STAGED','PROCESSING_ERROR'].includes(String(batch.batch_status)),
    'Batch không ở trạng thái có thể commit/retry.');
  const audit=mnKvInspectOrderImportBatch(batchId,principal);
  mnAssert_(audit.success,'Staging chưa đạt điều kiện commit: '+JSON.stringify(audit));
  return mnKvProcessOrderBatch_(batchId,principal);
}

/**
 * XLSX entry point. Requires Advanced Google Service Drive API v3.
 * Default is stage-only. options.commit=true is the explicit commit request.
 */
function mnKvImportOrderXlsx(fileId,options,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.STAGE');
  mnRegisterAllSchemas();
  options=options||{};
  mnAssert_(fileId,'Thiếu Drive file ID của XLSX nguồn.');
  mnAssert_(typeof Drive!=='undefined'&&Drive.Files&&Drive.Files.create,
    'Cần bật Advanced Google Service: Drive API v3.');
  const original=DriveApp.getFileById(fileId),blob=original.getBlob(),bytes=blob.getBytes();
  const fileHash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes)
    .map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
  let convertedId='';
  try {
    const converted=Drive.Files.create({
      name:'TMP_KV_ORDER_IMPORT_'+Date.now()+'_'+original.getName(),
      mimeType:'application/vnd.google-apps.spreadsheet'
    },blob,{fields:'id,name'});
    convertedId=converted.id;
    const book=SpreadsheetApp.openById(convertedId);
    const sheet=options.sheetName?book.getSheetByName(options.sheetName):book.getSheets()[0];
    mnAssert_(sheet,'Không tìm thấy sheet đơn hàng trong XLSX.');
    const values=sheet.getDataRange().getDisplayValues();
    const headerRow=Number(options.headerRowNumber||1);
    mnAssert_(headerRow>=1&&headerRow<=values.length,'Vị trí header không hợp lệ.');
    const headers=values[headerRow-1].map(value=>String(value));
    mnAssert_(headers.length===MN_KV_ORDER_SOURCE_HEADERS.length &&
      MN_KV_ORDER_SOURCE_HEADERS.every((header,index)=>headers[index]===header),
      'Header/position không khớp mapping đã xác minh A:AM. Không tự đoán mapping mới.');
    const rows=[];
    for(let i=headerRow;i<values.length;i++) {
      const cells=values[i];
      if (!cells.some(value=>String(value).trim()!=='')) continue;
      const raw={};
      headers.forEach((header,index)=>raw[header]=cells[index]);
      Object.defineProperty(raw,'__source_row_number',{value:i+1,enumerable:false});
      rows.push(raw);
    }
    const started=mnKvStartOrderImport({
      actorId:principal.userId,importMethod:'FILE',
      sourceFileName:original.getName(),fileFormat:'XLSX',
      fileHashSha256:fileHash,storageProvider:'GOOGLE_DRIVE',
      storageFileId:fileId,fileUrl:original.getUrl(),fileSizeBytes:bytes.length,
      sheetName:sheet.getName(),headerRowNumber:headerRow,
      firstDataRowNumber:headerRow+1,lastDataRowNumber:values.length,rowCount:rows.length,
      sourceTimezone:book.getSpreadsheetTimeZone()
    },principal);
    const staged=mnKvStageOrderRows(started.batchId,rows,{
      sourceFileId:started.sourceFileId,firstDataRowNumber:headerRow+1
    },principal);
    const processing=options.commit===true
      ?mnKvCommitOrderImportBatch(started.batchId,principal):null;
    return {
      success:processing?processing.success:staged.success,
      stageOnly:!processing,batchId:started.batchId,
      sourceFileId:started.sourceFileId,fileName:original.getName(),
      sheetName:sheet.getName(),staging:staged,processing:processing
    };
  } finally {
    if (convertedId) {
      try { Drive.Files.delete(convertedId); } catch(cleanupError) {}
    }
  }
}
