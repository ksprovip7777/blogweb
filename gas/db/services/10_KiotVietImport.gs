/**
 * KiotViet one-way import service.
 * Initial production-ready slice: 35-column customer export -> staging ->
 * branch filter -> canonical normalization -> SHA-256 comparison -> versions
 * -> CRM link suggestions/review.
 *
 * Input rows must be objects keyed by the exact XLSX header names.
 * For XLSX, parse using display values so phone numbers keep leading zeroes.
 */

const MN_KV_STAGE = Object.freeze({
  SHEET:'_KVStaging',
  HEADERS:[
    'stage_id','import_batch_id','source_file_id','entity_type','source_scope_code',
    'source_branch_code','source_key','source_row_number','raw_json',
    'normalized_json','payload_hash','stage_status','error_message',
    'result_entity_id','result_action','created_at','processed_at'
  ]
});

const MN_KV_CUSTOMER_SOURCE_HEADERS = Object.freeze([
  'Loại khách','Chi nhánh tạo','Mã khách hàng','Tên khách hàng','Điện thoại',
  'Địa chỉ','Khu vực giao hàng','Phường/Xã','Ngày sinh','Giới tính','Email',
  'Facebook','Nhóm khách hàng','Ghi chú','Tên người mua (xuất HĐ)',
  'Tên công ty (xuất HĐ)','Địa chỉ chi tiết (xuất HĐ)',
  'Tỉnh/Thành phố (xuất HĐ)','Phường/Xã (xuất HĐ)','MST (xuất HĐ)',
  'Số CCCD/CMND (xuất HĐ)','Số hộ chiếu (xuất HĐ)','MSĐVCQHVNS (xuất HĐ)',
  'Email (xuất HĐ)','SĐT (xuất HĐ)','Ngân hàng (xuất HĐ)',
  'Số TK ngân hàng (xuất HĐ)','Người phụ trách','Người tạo','Ngày tạo',
  'Ngày giao dịch cuối','Nợ cần thu hiện tại','Tổng bán',
  'Tổng bán trừ trả hàng','Trạng thái'
]);

function mnKvEnsureStagingSheet_() {
  const ss=mnDb_();
  let sh=ss.getSheetByName(MN_KV_STAGE.SHEET);
  if(!sh){
    sh=ss.insertSheet(MN_KV_STAGE.SHEET);
    sh.getRange(1,1,1,MN_KV_STAGE.HEADERS.length).setValues([MN_KV_STAGE.HEADERS]);
    sh.setFrozenRows(1);
    sh.hideSheet();
  } else {
    const actual=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
    mnAssert_(actual.length===MN_KV_STAGE.HEADERS.length&&
      MN_KV_STAGE.HEADERS.every((h,i)=>actual[i]===h),
      'Header _KVStaging không đúng. Không tự sửa staging đang có dữ liệu.');
  }
  return sh;
}

/**
 * XLSX entry point. Requires Apps Script Advanced Google Service: Drive API v3.
 * The uploaded original is never modified; a temporary converted copy is trashed.
 */
function mnKvImportCustomerXlsx(fileId,options) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  options=options||{};
  mnAssert_(!!fileId,'Thiếu Drive file ID của XLSX nguồn.');
  mnAssert_(typeof Drive!=='undefined'&&Drive.Files&&Drive.Files.create,
    'Cần bật Advanced Google Service: Drive API v3 trong Apps Script.');
  const original=DriveApp.getFileById(fileId),blob=original.getBlob();
  const bytes=blob.getBytes();
  const fileHash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes)
    .map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
  let convertedId='';
  try{
    const converted=Drive.Files.create({
      name:'TMP_KV_IMPORT_'+Date.now()+'_'+original.getName(),
      mimeType:'application/vnd.google-apps.spreadsheet'
    },blob,{fields:'id,name'});
    convertedId=converted.id;
    const convertedBook=SpreadsheetApp.openById(convertedId);
    const sourceSheet=options.sheetName
      ? convertedBook.getSheetByName(options.sheetName)
      : convertedBook.getSheets()[0];
    mnAssert_(sourceSheet,'Không tìm thấy sheet nguồn trong XLSX.');
    const values=sourceSheet.getDataRange().getDisplayValues();
    const headerRow=Number(options.headerRowNumber||1);
    mnAssert_(headerRow>=1&&headerRow<=values.length,'Vị trí header không hợp lệ.');
    const headers=values[headerRow-1].map(h=>String(h).trim());
    mnAssert_(headers.some(Boolean),'Không tìm thấy header trong file nguồn.');
    const nonEmptyHeaders=headers.filter(h=>h!=='');
    mnAssert_(new Set(nonEmptyHeaders).size===nonEmptyHeaders.length,
      'File nguồn có header trùng; cần xử lý mapping trước import.');
    const rows=[];
    for(let i=headerRow;i<values.length;i++){
      const cells=values[i];
      if(!cells.some(v=>String(v).trim()!==''))continue;
      const row={};
      headers.forEach((h,j)=>{if(h!=='')row[h]=cells[j];});
      // Keep the original XLSX row number without polluting the source payload/hash.
      Object.defineProperty(row,'__source_row_number',{value:i+1,enumerable:false});
      rows.push(row);
    }
    const started=mnKvStartCustomerImport({
      actorId:options.actorId||null,importMethod:'FILE',
      sourceFileName:original.getName(),fileFormat:'XLSX',
      fileHashSha256:fileHash,storageProvider:'GOOGLE_DRIVE',
      storageFileId:fileId,fileUrl:original.getUrl(),
      fileSizeBytes:bytes.length,sheetName:sourceSheet.getName(),
      headerRowNumber:headerRow,firstDataRowNumber:headerRow+1,
      lastDataRowNumber:values.length,rowCount:rows.length
    });
    const staged=mnKvStageCustomerRows(started.batchId,rows,{
      actorId:options.actorId||null,sourceFileId:started.sourceFileId,
      firstDataRowNumber:headerRow+1
    });
    // Safe default: import only stages data. Commit must be explicitly requested.
    const processed=options.commit===true
      ?mnKvCommitCustomerImportBatch(started.batchId,options.actorId||null)
      :null;
    return {success:processed?processed.errors===0:staged.success,
      stageOnly:!processed,batchId:started.batchId,
      sourceFileId:started.sourceFileId,fileName:original.getName(),
      sheetName:sourceSheet.getName(),staging:staged,processing:processed};
  } finally {
    if(convertedId){
      try{Drive.Files.delete(convertedId);}catch(cleanupError){}
    }
  }
}

/** Convenience runner: set Script Property MN_KV_IMPORT_FILE_ID to the Drive XLSX file ID. */
/**
 * Read-only pre-commit audit for one customer import batch.
 * Verifies scope, stage states, duplicate source keys and canonical payload hashes.
 */
function mnKvInspectCustomerImportBatch(batchId) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  mnAssert_(!!batchId,'Thiếu import batch ID.');
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch,'Không tìm thấy import batch.');
  const sh=mnKvEnsureStagingSheet_(),last=sh.getLastRow();
  const rows=last>1?sh.getRange(2,1,last-1,MN_KV_STAGE.HEADERS.length).getValues():[];
  const idx={};MN_KV_STAGE.HEADERS.forEach((h,i)=>idx[h]=i);
  const selected=rows.filter(r=>String(r[idx.import_batch_id])===String(batchId)&&r[idx.entity_type]==='CUSTOMER');
  const counts={READY:0,ERROR:0,COMMITTED:0,other:0};
  const seen=new Set(),issues=[];
  let hashValid=0;
  selected.forEach((r,n)=>{
    const status=String(r[idx.stage_status]||'');
    if(Object.prototype.hasOwnProperty.call(counts,status))counts[status]++;
    else counts.other++;
    if(String(r[idx.source_scope_code])!=='MN_PPTANSAIGON'||
       String(r[idx.source_branch_code])!=='MN_PPTANSAIGON'){
      issues.push({row:n+2,code:'SCOPE_MISMATCH'});
    }
    if(status==='READY'){
      try{
        const payload=JSON.parse(String(r[idx.normalized_json]||''));
        const key=String(payload.source_customer_code||'');
        if(!key)issues.push({row:n+2,code:'MISSING_SOURCE_KEY'});
        if(seen.has(key))issues.push({row:n+2,code:'DUPLICATE_SOURCE_KEY',sourceKey:key});
        seen.add(key);
        if(mnKvHash_(payload)!==String(r[idx.payload_hash]||'')){
          issues.push({row:n+2,code:'PAYLOAD_HASH_MISMATCH',sourceKey:key});
        }else hashValid++;
        if(payload.source_scope_code!=='MN_PPTANSAIGON'||
           payload.source_created_branch!=='MN_PPTANSAIGON'){
          issues.push({row:n+2,code:'PAYLOAD_SCOPE_MISMATCH',sourceKey:key});
        }
      }catch(e){
        issues.push({row:n+2,code:'INVALID_NORMALIZED_JSON',message:String(e.message||e)});
      }
    }
  });
  return {
    success:selected.length>0&&counts.READY===selected.length&&issues.length===0&&hashValid===counts.READY,
    batchId:batchId,batchStatus:batch.batch_status,stagedCount:selected.length,
    statusCounts:counts,hashValidCount:hashValid,issues:issues
  };
}

/**
 * Repairs source_phone in already committed customer rows from their immutable
 * normalized staging payload. Does not create/update source versions or hashes.
 * Run only after an Admin has reviewed the batch and confirmed it is the source.
 */
function mnKvRepairCustomerPhonesFromCommittedBatch(batchId,actorId) {
  mnRegisterAllSchemas();
  mnAssert_(!!batchId,'Thiếu import batch ID.');
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch && batch.batch_status==='COMPLETED',
    'Chỉ sửa batch COMPLETED; trạng thái hiện tại: '+(batch&&batch.batch_status));
  const sh=mnKvEnsureStagingSheet_(),last=sh.getLastRow();
  const rows=last>1?sh.getRange(2,1,last-1,MN_KV_STAGE.HEADERS.length).getValues():[];
  const ix={};MN_KV_STAGE.HEADERS.forEach((h,i)=>ix[h]=i);
  const selected=rows.filter(r=>String(r[ix.import_batch_id])===String(batchId)&&
    r[ix.entity_type]==='CUSTOMER'&&r[ix.stage_status]==='COMMITTED');
  mnAssert_(selected.length>0,'Không có dòng CUSTOMER COMMITTED trong batch.');
  let repaired=0,unchanged=0;
  const issues=[];
  selected.forEach((r)=>{
    try{
      const payload=JSON.parse(String(r[ix.normalized_json]||''));
      const hash=String(r[ix.payload_hash]||'');
      mnAssert_(!!payload.source_customer_code&&mnKvHash_(payload)===hash,
        'Payload staging không hợp lệ hoặc hash không khớp.');
      mnAssert_(payload.source_scope_code==='MN_PPTANSAIGON'&&
        payload.source_created_branch==='MN_PPTANSAIGON','Sai scope nguồn.');
      const current=MN_DB.all('KVSourceCustomers').find(x=>
        x.source_system==='KIOTVIET'&&x.source_scope_code==='MN_PPTANSAIGON'&&
        String(x.source_customer_code)===String(payload.source_customer_code));
      mnAssert_(current,'Không tìm thấy bản ghi nguồn: '+payload.source_customer_code);
      mnAssert_(String(current.current_payload_hash)===hash,
        'Hash hiện tại khác payload staging; từ chối ghi đè: '+payload.source_customer_code);
      const phone=String(payload.source_phone||'');
      if(typeof current.source_phone==='string'&&current.source_phone===phone){
        unchanged++;
      }else{
        MN_DB.update('KVSourceCustomers',current.kv_customer_id,
          {source_phone:phone},actorId||null,
          'Repair source phone from verified committed KiotViet staging payload; no new version');
        repaired++;
      }
    }catch(e){
      issues.push({sourceCode:String(r[ix.source_key]||''),message:String(e.message||e)});
    }
  });
  return {success:issues.length===0,batchId:batchId,selectedCount:selected.length,
    repaired:repaired,alreadyCanonical:unchanged,issueCount:issues.length,issues:issues,
    createsVersion:false};
}

/**
 * Explicit commit gate. A batch is committed only after an Admin reviews staging.
 * This prevents a successful parse from silently writing source records.
 */
function mnKvCommitCustomerImportBatch(batchId,actorId) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  mnAssert_(!!batchId,'Thiếu import batch ID.');
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch,'Không tìm thấy import batch.');
  mnAssert_(batch.batch_status==='STAGED',
    'Chỉ batch ở trạng thái STAGED mới được commit; trạng thái hiện tại: '+batch.batch_status);
  const audit=mnKvInspectCustomerImportBatch(batchId);
  mnAssert_(audit.success,
    'Staging chưa đạt điều kiện commit. Kiểm tra audit: '+JSON.stringify(audit));
  return mnKvProcessCustomerBatch(batchId,actorId||null);
}

function mnKvImportCustomerXlsxFromProperty() {
  const fileId=PropertiesService.getScriptProperties().getProperty('MN_KV_IMPORT_FILE_ID');
  mnAssert_(!!fileId,'Hãy đặt Script Property MN_KV_IMPORT_FILE_ID bằng Drive file ID của file XLSX.');
  const result=mnKvImportCustomerXlsx(fileId,{});
  Logger.log(JSON.stringify(result));
  return result;
}

function mnKvStartCustomerImport(options) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  options=options||{};
  const now=mnNow_(),batchId=mnId_();
  const batch=MN_DB.insert('KVImportBatches',{
    import_batch_id:batchId,source_system:'KIOTVIET',
    source_branch_code:'MN_PPTANSAIGON',source_scope_code:'MN_PPTANSAIGON',
    import_method:options.importMethod||'FILE',started_at:now,
    total_records:0,success_count:0,unchanged_count:0,changed_count:0,error_count:0,
    batch_status:'STAGING',error_details_json:'{}'
  },options.actorId||null);
  let sourceFileId='';
  if(options.sourceFileName&&options.fileHashSha256){
    sourceFileId=mnId_();
    MN_DB.insert('KVSourceFiles',{
      source_file_id:sourceFileId,import_batch_id:batchId,
      source_file_name:String(options.sourceFileName),file_format:options.fileFormat||'XLSX',
      storage_provider:options.storageProvider||'',storage_file_id:options.storageFileId||'',
      file_url:options.fileUrl||'',file_size_bytes:options.fileSizeBytes||'',
      file_hash_sha256:String(options.fileHashSha256),source_sheet_name:options.sheetName||'',
      header_row_number:options.headerRowNumber||1,first_data_row_number:options.firstDataRowNumber||2,
      last_data_row_number:options.lastDataRowNumber||'',row_count:options.rowCount||0,
      captured_at:now,captured_by:options.actorId||''
    },options.actorId||null);
  }
  return {success:true,batchId:batchId,sourceFileId:sourceFileId};
}

function mnKvStageCustomerRows(batchId,rawRows,options) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  options=options||{};
  mnAssert_(Array.isArray(rawRows)&&rawRows.length>0,'rawRows phải có ít nhất một dòng dữ liệu.');
  const missingHeaders=MN_KV_CUSTOMER_SOURCE_HEADERS.filter(h=>!Object.prototype.hasOwnProperty.call(rawRows[0],h));
  mnAssert_(missingHeaders.length===0,'File khách KiotViet thiếu header bắt buộc: '+missingHeaders.join(', '));
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch,'Không tìm thấy KVImportBatches: '+batchId);
  mnAssert_(batch.source_scope_code==='MN_PPTANSAIGON','Import batch sai scope.');
  const sh=mnKvEnsureStagingSheet_(),sourceFileId=options.sourceFileId||'';
  let accepted=0,filtered=0,invalid=0;
  const staged=[],seenSourceCodes=new Set();
  rawRows.forEach((raw,index)=>{
    const branch=mnKvRawText_(raw['Chi nhánh tạo']);
    if(branch!=='MN_PPTANSAIGON'){filtered++;return;}
    let normalized={},hash='',status='READY',error='',sourceKey='';
    try{
      normalized=mnKvNormalizeCustomerRow_(raw);
      sourceKey=normalized.source_customer_code;
      mnAssert_(!seenSourceCodes.has(sourceKey),
        'Mã khách hàng bị lặp trong cùng file nguồn: '+sourceKey);
      seenSourceCodes.add(sourceKey);
      hash=mnKvHash_(normalized);
    }catch(e){status='ERROR';error=String(e.message||e);invalid++;}
    staged.push([
      mnId_(),batchId,sourceFileId,'CUSTOMER','MN_PPTANSAIGON',branch,sourceKey,
      Number(raw.__source_row_number||((Number(options.firstDataRowNumber)||2)+index)),
      JSON.stringify(raw),status==='READY'?JSON.stringify(normalized):'',
      hash,status,error,'','',mnNow_(),''
    ]);
    if(status==='READY')accepted++;
  });
  if(staged.length){
    const start=Math.max(2,sh.getLastRow()+1);
    sh.getRange(start,1,staged.length,MN_KV_STAGE.HEADERS.length).setValues(staged);
  }
  MN_DB.update('KVImportBatches',batchId,{
    total_records:rawRows.length,
    batch_status:'STAGED',
    error_details_json:JSON.stringify({scope_filtered_count:filtered,stage_invalid_count:invalid})
  },options.actorId||null,'Stage customer rows');
  return {success:true,batchId:batchId,inputCount:rawRows.length,stagedCount:staged.length,
    readyCount:accepted,filteredOutOfScope:filtered,invalidCount:invalid,sourceFileId:sourceFileId};
}

function mnKvNormalizeCustomerRow_(raw) {
  const branch=mnKvRawText_(raw['Chi nhánh tạo']);
  mnAssert_(branch==='MN_PPTANSAIGON','Dòng khách không thuộc chi nhánh tạo MN_PPTANSAIGON.');
  const code=mnKvRawText_(raw['Mã khách hàng']);
  const name=mnKvRawText_(raw['Tên khách hàng']);
  mnAssert_(!!code,'Thiếu Mã khách hàng.');
  mnAssert_(!!name,'Thiếu Tên khách hàng.');
  const invoice={
    buyer_name:mnKvRawText_(raw['Tên người mua (xuất HĐ)']),
    company_name:mnKvRawText_(raw['Tên công ty (xuất HĐ)']),
    address:mnKvRawText_(raw['Địa chỉ chi tiết (xuất HĐ)']),
    province:mnKvRawText_(raw['Tỉnh/Thành phố (xuất HĐ)']),
    ward:mnKvRawText_(raw['Phường/Xã (xuất HĐ)']),
    tax_code:mnKvRawText_(raw['MST (xuất HĐ)']),
    national_id:mnKvRawText_(raw['Số CCCD/CMND (xuất HĐ)']),
    passport_number:mnKvRawText_(raw['Số hộ chiếu (xuất HĐ)']),
    budget_unit_code:mnKvRawText_(raw['MSĐVCQHVNS (xuất HĐ)']),
    email:mnKvRawText_(raw['Email (xuất HĐ)']),
    phone:mnKvRawText_(raw['SĐT (xuất HĐ)']),
    bank_name:mnKvRawText_(raw['Ngân hàng (xuất HĐ)']),
    bank_account_number:mnKvRawText_(raw['Số TK ngân hàng (xuất HĐ)'])
  };
  const payload={
    source_system:'KIOTVIET',source_scope_code:'MN_PPTANSAIGON',
    source_customer_code:code,source_customer_type:mnKvRawText_(raw['Loại khách']),
    source_created_branch:branch,source_customer_name:name,
    source_phone:mnKvRawText_(raw['Điện thoại']),source_address:mnKvRawText_(raw['Địa chỉ']),
    source_delivery_area:mnKvRawText_(raw['Khu vực giao hàng']),
    source_ward:mnKvRawText_(raw['Phường/Xã']),source_birth_date:mnKvRawText_(raw['Ngày sinh']),
    source_gender:mnKvRawText_(raw['Giới tính']),source_email:mnKvRawText_(raw['Email']),
    source_facebook:mnKvRawText_(raw['Facebook']),source_customer_group:mnKvRawText_(raw['Nhóm khách hàng']),
    source_note:mnKvRawText_(raw['Ghi chú']),source_invoice_data_json:JSON.stringify(invoice),
    source_assigned_staff_name:mnKvRawText_(raw['Người phụ trách']),
    source_creator_name:mnKvRawText_(raw['Người tạo']),
    source_created_at_raw:mnKvRawText_(raw['Ngày tạo']),
    source_last_transaction_at_raw:mnKvRawText_(raw['Ngày giao dịch cuối']),
    source_current_receivable:mnKvMoney_(raw['Nợ cần thu hiện tại']),
    source_total_sales:mnKvMoney_(raw['Tổng bán']),
    source_net_sales_after_returns:mnKvMoney_(raw['Tổng bán trừ trả hàng']),
    source_status:mnKvRawText_(raw['Trạng thái']),
    raw_source:mnKvStableObject_(raw)
  };
  return payload;
}

function mnKvProcessCustomerBatch(batchId,actorId) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  const sh=mnKvEnsureStagingSheet_(),last=sh.getLastRow();
  mnAssert_(last>1,'Không có dòng staging để xử lý.');
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch,'Không tìm thấy batch.');
  const rows=sh.getRange(2,1,last-1,MN_KV_STAGE.HEADERS.length).getValues();
  const index={};MN_KV_STAGE.HEADERS.forEach((h,i)=>index[h]=i);
  let created=0,changed=0,unchanged=0,errors=0,processed=0;
  MN_DB.update('KVImportBatches',batchId,{batch_status:'PROCESSING'},actorId||null,'Start import processing');
  rows.forEach((r,i)=>{
    if(String(r[index.import_batch_id])!==String(batchId)||
       r[index.entity_type]!=='CUSTOMER'||r[index.stage_status]!=='READY')return;
    const sheetRow=i+2;
    try{
      const payload=JSON.parse(r[index.normalized_json]);
      const hash=String(r[index.payload_hash]);
      const sourceCode=String(payload.source_customer_code);
      const sourceFileId=r[index.source_file_id]||'';
      const commitResult=MN_DB.withLock(()=>{
        let current=MN_DB.all('KVSourceCustomers').find(x=>
          x.source_system==='KIOTVIET'&&x.source_scope_code==='MN_PPTANSAIGON'&&
          String(x.source_customer_code)===sourceCode);
        const now=mnNow_();
        if(!current){
          const kvCustomerId=mnId_();
          const base={
            kv_customer_id:kvCustomerId,source_system:'KIOTVIET',
            source_scope_code:'MN_PPTANSAIGON',source_customer_id:'',
            source_customer_code:sourceCode,source_customer_type:payload.source_customer_type,
            source_created_branch:payload.source_created_branch,
            source_customer_name:payload.source_customer_name,source_phone:payload.source_phone,
            source_address:payload.source_address,source_delivery_area:payload.source_delivery_area,
            source_ward:payload.source_ward,source_birth_date:payload.source_birth_date,
            source_gender:payload.source_gender,source_email:payload.source_email,
            source_facebook:payload.source_facebook,source_customer_group:payload.source_customer_group,
            source_note:payload.source_note,source_invoice_data_json:payload.source_invoice_data_json,
            source_assigned_staff_name:payload.source_assigned_staff_name,
            source_creator_name:payload.source_creator_name,source_created_at_raw:payload.source_created_at_raw,
            source_last_transaction_at_raw:payload.source_last_transaction_at_raw,
            source_current_receivable:payload.source_current_receivable,
            source_total_sales:payload.source_total_sales,
            source_net_sales_after_returns:payload.source_net_sales_after_returns,
            source_status:payload.source_status,current_payload_json:JSON.stringify(payload),
            current_payload_hash:hash,current_version_id:'',first_imported_at:now,last_imported_at:now,
            last_seen_batch_id:batchId,source_file_id:sourceFileId,source_row_number:r[index.source_row_number]
          };
          MN_DB.insertUnlocked_('KVSourceCustomers',base,actorId||null);
          const versionId=mnKvAppendCustomerVersionUnlocked_(kvCustomerId,1,payload,hash,batchId,sourceFileId,'FIRST_IMPORT',actorId);
          MN_DB.updateUnlocked_('KVSourceCustomers',kvCustomerId,{current_version_id:versionId},actorId||null,'Set first source version');
          return {entityId:kvCustomerId,action:'CREATED'};
        }
        if(String(current.current_payload_hash)===hash){
          const versions=MN_DB.all('KVSourceCustomerVersions').filter(v=>
            String(v.kv_customer_id)===String(current.kv_customer_id));
          let linkedVersion=current.current_version_id;
          if(!linkedVersion){
            const latest=versions.sort((a,b)=>Number(b.version_number)-Number(a.version_number))[0];
            linkedVersion=latest&&String(latest.payload_hash)===hash
              ?latest.version_id
              :mnKvAppendCustomerVersionUnlocked_(current.kv_customer_id,versions.length?Math.max.apply(null,versions.map(v=>Number(v.version_number)||0))+1:1,
                payload,hash,batchId,sourceFileId,versions.length?'UPDATE':'FIRST_IMPORT',actorId);
          }
          // Re-apply canonical source fields even when the hash is unchanged.
          // This repairs legacy cell types (e.g. numeric phone / Date in TEXT columns)
          // without creating a new source version.
          const canonicalRepair={};
          Object.keys(payload).forEach(k=>{if(k!=='raw_source')canonicalRepair[k]=payload[k];});
          Object.assign(canonicalRepair,{
            current_version_id:linkedVersion,
            current_payload_json:JSON.stringify(payload),current_payload_hash:hash,
            last_imported_at:now,last_seen_batch_id:batchId,
            source_file_id:sourceFileId||current.source_file_id,
            source_row_number:r[index.source_row_number]
          });
          MN_DB.updateUnlocked_('KVSourceCustomers',current.kv_customer_id,canonicalRepair,
            actorId||null,'Unchanged source payload seen again / canonical type repair');
          return {entityId:current.kv_customer_id,action:'UNCHANGED'};
        }
        const versions=MN_DB.all('KVSourceCustomerVersions').filter(v=>
          String(v.kv_customer_id)===String(current.kv_customer_id));
        const latest=versions.sort((a,b)=>Number(b.version_number)-Number(a.version_number))[0];
        const nextVersion=versions.reduce((m,v)=>Math.max(m,Number(v.version_number)||0),0)+1;
        const versionId=latest&&String(latest.payload_hash)===hash
          ?latest.version_id
          :mnKvAppendCustomerVersionUnlocked_(current.kv_customer_id,nextVersion,payload,hash,batchId,sourceFileId,'UPDATE',actorId);
        const changes={};
        Object.keys(payload).forEach(k=>{if(k!=='raw_source')changes[k]=payload[k];});
        Object.assign(changes,{
          source_customer_code:sourceCode,source_invoice_data_json:payload.source_invoice_data_json,
          current_payload_json:JSON.stringify(payload),current_payload_hash:hash,
          current_version_id:versionId,last_imported_at:now,last_seen_batch_id:batchId,
          source_file_id:sourceFileId||current.source_file_id,
          source_row_number:r[index.source_row_number]
        });
        MN_DB.updateUnlocked_('KVSourceCustomers',current.kv_customer_id,changes,actorId||null,'Source payload changed');
        return {entityId:current.kv_customer_id,action:'CHANGED'};
      });
      if(commitResult.action==='CREATED') created++;
      else if(commitResult.action==='UNCHANGED') unchanged++;
      else changed++;
      r[index.result_entity_id]=commitResult.entityId;r[index.result_action]=commitResult.action;
      r[index.stage_status]='COMMITTED';r[index.processed_at]=mnNow_();processed++;
    }catch(e){
      r[index.stage_status]='ERROR';r[index.error_message]=String(e.message||e);
      r[index.processed_at]=mnNow_();errors++;
    }
    sh.getRange(sheetRow,1,1,MN_KV_STAGE.HEADERS.length).setValues([r]);
  });
  const allRows=sh.getRange(2,1,Math.max(0,sh.getLastRow()-1),MN_KV_STAGE.HEADERS.length).getValues();
  const batchRows=allRows.filter(r=>String(r[index.import_batch_id])===String(batchId)&&r[index.entity_type]==='CUSTOMER');
  const committed=batchRows.filter(r=>r[index.stage_status]==='COMMITTED');
  const createdTotal=committed.filter(r=>r[index.result_action]==='CREATED').length;
  const changedTotal=committed.filter(r=>r[index.result_action]==='CHANGED').length;
  const unchangedTotal=committed.filter(r=>r[index.result_action]==='UNCHANGED').length;
  const stageErrors=batchRows.filter(r=>r[index.stage_status]==='ERROR'&&!r[index.normalized_json]).length;
  const processingErrors=batchRows.filter(r=>r[index.stage_status]==='ERROR'&&!!r[index.normalized_json]).length;
  const filtered=Number(JSON.parse(batch.error_details_json||'{}').scope_filtered_count||0);
  const totalErrors=stageErrors+processingErrors;
  const finalStatus=totalErrors?'COMPLETED_WITH_ERRORS':'COMPLETED';
  MN_DB.update('KVImportBatches',batchId,{
    completed_at:mnNow_(),success_count:committed.length,
    unchanged_count:unchangedTotal,changed_count:createdTotal+changedTotal,
    error_count:totalErrors,batch_status:finalStatus,
    error_details_json:JSON.stringify({scope_filtered_count:filtered,
      processing_errors:processingErrors,stage_errors:stageErrors,
      created_records:createdTotal,updated_records:changedTotal})
  },actorId||null,'Complete customer import batch');
  return {success:totalErrors===0,batchId:batchId,processed:committed.length,
    created:createdTotal,changed:changedTotal,unchanged:unchangedTotal,
    errors:totalErrors,filteredOutOfScope:filtered,status:finalStatus};
}

function mnKvAppendCustomerVersionUnlocked_(kvCustomerId,versionNumber,payload,hash,batchId,sourceFileId,changeType,actorId) {
  const existing=MN_DB.all('KVSourceCustomerVersions').find(v=>
    String(v.kv_customer_id)===String(kvCustomerId)&&Number(v.version_number)===Number(versionNumber));
  if(existing){
    mnAssert_(String(existing.payload_hash)===String(hash),
      'Version đã tồn tại nhưng hash khác; cần đối soát journal trước khi tiếp tục.');
    return existing.version_id;
  }
  const id=mnId_();
  MN_DB.insertUnlocked_('KVSourceCustomerVersions',{
    version_id:id,kv_customer_id:kvCustomerId,version_number:versionNumber,
    payload_json:JSON.stringify(payload),payload_hash:hash,captured_at:mnNow_(),
    change_type:changeType,import_batch_id:batchId,source_file_id:sourceFileId||'',
    captured_by:actorId||''
  },actorId||null);
  return id;
}

function mnKvAppendCustomerVersion_(kvCustomerId,versionNumber,payload,hash,batchId,sourceFileId,changeType,actorId) {
  return MN_DB.withLock(()=>mnKvAppendCustomerVersionUnlocked_(
    kvCustomerId,versionNumber,payload,hash,batchId,sourceFileId,changeType,actorId
  ));
}

/** Requeue failed processing rows after an Admin has reviewed their error. */
function mnKvRetryFailedStageRows(batchId) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  const sh=mnKvEnsureStagingSheet_(),last=sh.getLastRow();
  if(last<=1)return {success:true,requeued:0};
  const rows=sh.getRange(2,1,last-1,MN_KV_STAGE.HEADERS.length).getValues();
  const index={};MN_KV_STAGE.HEADERS.forEach((h,i)=>index[h]=i);
  let count=0;
  rows.forEach((r,i)=>{
    if(String(r[index.import_batch_id])===String(batchId)&&
       r[index.entity_type]==='CUSTOMER'&&r[index.stage_status]==='ERROR'&&
       r[index.normalized_json]){
      r[index.stage_status]='READY';r[index.error_message]='';
      sh.getRange(i+2,1,1,MN_KV_STAGE.HEADERS.length).setValues([r]);count++;
    }
  });
  return {success:true,requeued:count};
}

function mnKvSuggestCustomerMatches(kvCustomerId) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  const source=MN_DB.byId('KVSourceCustomers',kvCustomerId);
  mnAssert_(source,'Không tìm thấy khách hàng nguồn.');
  const invoice=JSON.parse(source.source_invoice_data_json||'{}');
  const sourcePhone=mnKvNormalizePhone_(source.source_phone||invoice.phone||'');
  const tax=mnKvNormalizeCode_(invoice.tax_code||'');
  const name=mnKvNormalizeText_(source.source_customer_name);
  const address=mnKvNormalizeText_(source.source_address);
  const scored=[],customers=MN_DB.all('Customers');
  const allContacts=MN_DB.all('CustomerContacts'),allAddresses=MN_DB.all('CustomerAddresses');
  customers.forEach(customer=>{
    let score=0,method='OTHER',reasons=[];
    if(tax&&mnKvNormalizeCode_(customer.tax_code||'')===tax){score=1;method='TAX_CODE';reasons.push('MST khớp');}
    const contacts=allContacts.filter(c=>String(c.customer_id)===String(customer.customer_id));
    if(sourcePhone&&contacts.some(c=>mnKvNormalizePhone_(c.phone)===sourcePhone)&&score<0.98){
      score=0.95;method='PHONE';reasons.push('Số điện thoại khớp');
    }
    const addresses=allAddresses.filter(a=>String(a.customer_id)===String(customer.customer_id));
    const addressMatch=address&&addresses.some(a=>mnKvNormalizeText_(a.address_line)===address);
    if(name&&mnKvNormalizeText_(customer.customer_name)===name){
      if(addressMatch&&score<0.9){score=0.9;method='NAME_ADDRESS';reasons.push('Tên và địa chỉ khớp');}
      else if(score<0.65){score=0.65;method='OTHER';reasons.push('Tên khớp; cần xác minh thêm');}
    }
    if(score>0)scored.push({customerId:customer.customer_id,customerCode:customer.customer_code,
      customerName:customer.customer_name,score:score,matchMethod:method,reasons:reasons});
  });
  scored.sort((a,b)=>b.score-a.score);
  return {sourceCustomerId:kvCustomerId,candidates:scored.slice(0,20)};
}

function mnKvCreatePendingCustomerLink(kvCustomerId,customerId,matchMethod,confidence,actorId) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  const existing=MN_DB.all('KVCustomerLinks').find(x=>
    String(x.kv_customer_id)===String(kvCustomerId)&&
    String(x.customer_id)===String(customerId)&&
    ['PENDING','APPROVED'].includes(x.link_status));
  if(existing)return {success:true,existing:true,linkId:existing.customer_link_id,status:existing.link_status};
  const result=MN_DB.insert('KVCustomerLinks',{
    customer_link_id:mnId_(),kv_customer_id:kvCustomerId,customer_id:customerId,
    link_status:'PENDING',match_method:matchMethod||'MANUAL',
    match_confidence:confidence===''||confidence===null?null:Number(confidence),
    review_note:'',reviewed_by:'',reviewed_at:'',created_at:mnNow_(),
    created_by:actorId||'',revoked_at:'',revoked_by:''
  },actorId||null);
  return {success:true,linkId:result.id,status:'PENDING'};
}

/**
 * Caller must enforce the server-side CRM_LINK_REVIEW permission before calling.
 * APPROVED links require reviewer identity and timestamp; no CRM data is merged.
 */
function mnKvReviewCustomerLink(linkId,decision,reviewerId,note) {
  // Public entry point: make schema registry available before MN_DB access.
  mnRegisterAllSchemas();
  mnAssert_(['APPROVED','REJECTED','REVOKED'].includes(decision),'Quyết định liên kết không hợp lệ.');
  mnAssert_(!!reviewerId,'Thiếu người duyệt.');
  const link=MN_DB.byId('KVCustomerLinks',linkId);
  mnAssert_(link,'Không tìm thấy liên kết khách hàng.');
  mnAssert_(link.link_status==='PENDING'||decision==='REVOKED',
    'Chỉ liên kết PENDING mới được duyệt/từ chối.');
  const changes={link_status:decision,reviewed_by:reviewerId,reviewed_at:mnNow_(),review_note:note||''};
  if(decision==='REVOKED'){changes.revoked_at=mnNow_();changes.revoked_by=reviewerId;}
  return MN_DB.update('KVCustomerLinks',linkId,changes,reviewerId,'Review KiotViet customer link');
}

function mnKvRawText_(value) {
  if(value===null||value===undefined)return '';
  if(value instanceof Date)return value.toISOString();
  return String(value).trim();
}

function mnKvMoney_(value) {
  if(value===null||value===undefined||value==='')return '';
  if(typeof value==='number')return Math.round(value);
  const digits=String(value).replace(/[^0-9-]/g,'');
  if(!digits||digits==='-')return '';
  const amount=Number(digits);
  mnAssert_(Number.isSafeInteger(amount),'Giá trị tiền nguồn vượt phạm vi an toàn.');
  return amount;
}

function mnKvStableObject_(value) {
  if(Array.isArray(value))return value.map(mnKvStableObject_);
  if(value&&typeof value==='object'){
    const out={};
    Object.keys(value).sort().forEach(k=>out[k]=mnKvStableObject_(value[k]));
    return out;
  }
  return value;
}

function mnKvHash_(value) {
  const json=JSON.stringify(mnKvStableObject_(value));
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,json)
    .map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}

function mnKvNormalizePhone_(value) {
  return String(value||'').replace(/[^0-9+]/g,'');
}

function mnKvNormalizeCode_(value) {
  return String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
}

function mnKvNormalizeText_(value) {
  return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
