/**
 * Backend 2 period-partitioned JSON archive to a private Google Drive folder.
 * One table per run; each continuation exports bounded pages to avoid the
 * single-call memory/runtime cliff. This is an archive, not a transactional
 * point-in-time backup and no automatic restore is provided.
 *
 * Script Properties required:
 *   MN_SNAPSHOT_FOLDER_ID = private Drive folder ID, accessible to the GAS owner.
 */
const MN_SNAPSHOT = Object.freeze({
  PAGE_SIZE:2000,
  MAX_PAGES_PER_CALL:3,
  PROPERTY_PREFIX:'MN_SNAPSHOT_RUN_'
});

function mnSnapshotRequireAdmin_(principal) {
  mnAuthzRequirePermission_(principal,'SYSTEM_SETTING.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được xuất snapshot dữ liệu.');
}

function mnSnapshotPeriodRange_(period,anchorDate) {
  period=String(period||'').toUpperCase();
  const allowed=['WEEK','MONTH','QUARTER','MASTER'];
  mnAssert_(allowed.includes(period),'Kỳ snapshot phải là WEEK, MONTH, QUARTER hoặc MASTER.');
  if(period==='MASTER') return {period:'MASTER',start:'',endExclusive:''};
  const anchor=anchorDate?new Date(anchorDate):new Date();
  mnAssert_(!isNaN(anchor.getTime()),'Ngày neo snapshot không hợp lệ.');
  const dayText=Utilities.formatDate(anchor,MN.DEFAULT_TIMEZONE,'yyyy-MM-dd');
  const parts=dayText.split('-').map(Number);
  let start=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]));
  if(period==='WEEK') {
    const weekday=start.getUTCDay();
    start.setUTCDate(start.getUTCDate()-(weekday===0?6:weekday-1));
  } else if(period==='MONTH') {
    start=new Date(Date.UTC(parts[0],parts[1]-1,1));
  } else {
    const quarterStart=Math.floor((parts[1]-1)/3)*3;
    start=new Date(Date.UTC(parts[0],quarterStart,1));
  }
  const end=new Date(start.getTime());
  if(period==='WEEK') end.setUTCDate(end.getUTCDate()+7);
  else if(period==='MONTH') end.setUTCMonth(end.getUTCMonth()+1);
  else end.setUTCMonth(end.getUTCMonth()+3);
  const fmt=d=>d.toISOString().slice(0,10);
  return {period,start:fmt(start),endExclusive:fmt(end)};
}

function mnSnapshotResolveDateField_(tableName) {
  const preferred={
    SalesOrders:'order_date',SalesOrderEvents:'event_at',
    KVImportBatches:'started_at',KVSourceFiles:'captured_at',
    KVSourceOrders:'last_imported_at',KVSourceItems:'last_imported_at',
    KVSourceOrderVersions:'imported_at',KVSourceItemVersions:'imported_at',
    KVSourceCustomers:'last_seen_at',KVSourceCustomerVersions:'imported_at',
    KVNoteReviews:'reviewed_at',StockMovements:'movement_at',
    AllocationEvents:'event_at',StockReceipts:'created_at',
    ShipmentEvents:'event_at',DeliveryProofs:'captured_at',
    DriverLocationLogs:'recorded_at',Receipts:'received_at',
    ReceiptAllocations:'allocated_at',PaymentEvents:'event_at',
    CustomerLedger:'entry_at',SupplierLedger:'entry_at',
    VATRequests:'requested_at',PointTransactions:'transaction_at',
    RewardRedemptions:'redeemed_at',AuditLogs:'occurred_at',
    PromotionNotices:'received_at',PromotionWindows:'starts_at',
    PromotionDispatches:'scheduled_at',PromotionDeliveryLogs:'sent_at',
    PromotionOrderEvaluations:'evaluated_at',PromotionClaims:'issued_at',
    LoyaltyPrograms:'valid_from'
  };
  const schema=MN_SCHEMA.table(tableName);
  const columns=schema.columns.map(c=>c.name);
  if(preferred[tableName]&&columns.includes(preferred[tableName])) return preferred[tableName];
  const candidates=['created_at','updated_at','occurred_at','event_at','order_date','received_at',
    'entry_at','movement_at','captured_at','recorded_at','issued_at','uploaded_at',
    'started_at','requested_at','valid_from','scheduled_at','sent_at','evaluated_at',
    'redeemed_at','granted_at','assigned_at','reviewed_at','last_imported_at'];
  return candidates.find(name=>columns.includes(name))||'';
}

function mnSnapshotDateText_(value) {
  if(value===null||value===undefined||value==='') return '';
  if(value instanceof Date && !isNaN(value.getTime()))
    return Utilities.formatDate(value,MN.DEFAULT_TIMEZONE,'yyyy-MM-dd');
  const raw=String(value).trim();
  const match=raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if(match) return match[1];
  const date=new Date(raw);
  return isNaN(date.getTime())?'':Utilities.formatDate(date,MN.DEFAULT_TIMEZONE,'yyyy-MM-dd');
}

function mnSnapshotFolder_() {
  const id=PropertiesService.getScriptProperties().getProperty('MN_SNAPSHOT_FOLDER_ID');
  mnAssert_(!!id,'Thiếu Script Property MN_SNAPSHOT_FOLDER_ID.');
  const folder=DriveApp.getFolderById(id);
  mnAssert_(folder.getSharingAccess()===DriveApp.Access.PRIVATE,
    'Thư mục snapshot phải ở chế độ PRIVATE, không chia sẻ công khai/toàn miền.');
  mnAssert_(folder.getEditors().length===0&&folder.getViewers().length===0,
    'Thư mục snapshot không được chia sẻ trực tiếp với tài khoản khác.');
  return folder;
}

function mnSnapshotRedactRows_(tableName,rows) {
  const blocked=tableName==='Users'?['password_hash','password_salt']:[];
  if(!blocked.length) return rows;
  return rows.map(row=>{
    const copy={...row};
    blocked.forEach(field=>delete copy[field]);
    return copy;
  });
}

function mnSnapshotPersistFile_(file,actorId) {
  const fileName=file.getName();
  const fileId='SNPFILE-'+mnOrderHash_(fileName).slice(0,28).toUpperCase();
  const existing=MN_DB.byId('Files',fileId);
  if(existing) {
    mnAssert_(String(existing.storage_file_id)===String(file.getId()),
      'File metadata snapshot trùng ID nhưng khác file Drive.');
    return existing;
  }
  return MN_DB.insert('Files',{
    file_id:fileId,file_name:fileName,mime_type:'application/json',
    storage_provider:'GOOGLE_DRIVE',storage_file_id:file.getId(),
    file_url:file.getUrl(),file_size_bytes:file.getSize(),
    uploaded_by:actorId,uploaded_at:mnNow_()
  },actorId).data;
}

function mnSnapshotCreateTableExport_(input,principal) {
  mnSnapshotRequireAdmin_(principal);
  input=input||{};
  const tableName=mnCatalogText_(input.table_name,'tên bảng');
  const schema=MN_SCHEMA.table(tableName);
  const periodInfo=mnSnapshotPeriodRange_(input.period,input.anchor_date);
  const dateField=mnSnapshotResolveDateField_(tableName);
  mnAssert_(periodInfo.period==='MASTER'||!!dateField,
    'Bảng không có cột thời gian phù hợp; chỉ được xuất theo kỳ MASTER.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const snapshotId='SNP-'+mnOrderHash_({
    table:tableName,period:periodInfo.period,start:periodInfo.start,
    end:periodInfo.endExclusive,key:key
  }).slice(0,28).toUpperCase();
  const props=PropertiesService.getScriptProperties();
  const propertyKey=MN_SNAPSHOT.PROPERTY_PREFIX+snapshotId;
  const old=props.getProperty(propertyKey);
  if(old) {
    const state=JSON.parse(old);
    mnAssert_(state.tableName===tableName&&state.period===periodInfo.period,
      'Snapshot ID đã tồn tại với cấu hình khác.');
    return {success:true,recovered:true,snapshotId,status:state.status,
      offset:state.offset,partCount:state.partCount,exportedRows:state.exportedRows};
  }
  const first=MN_DB.page(tableName,0,1);
  const state={
    snapshotId,tableName,period:periodInfo.period,
    periodStart:periodInfo.start,periodEndExclusive:periodInfo.endExclusive,
    dateField:dateField,columns:schema.columns.map(c=>c.name),
    sourceRowsAtStart:first.totalRows,offset:0,partCount:0,
    scannedRows:0,exportedRows:0,status:'RUNNING',
    startedAt:mnNow_(),completedAt:'',manifestFileId:''
  };
  props.setProperty(propertyKey,JSON.stringify(state));
  return {success:true,snapshotId,status:'RUNNING',
    tableName,period:state.period,periodStart:state.periodStart,
    periodEndExclusive:state.periodEndExclusive,dateField:dateField,
    sourceRowsAtStart:state.sourceRowsAtStart};
}

function mnSnapshotContinueTableExport_(snapshotId,principal) {
  mnSnapshotRequireAdmin_(principal);
  const id=mnCatalogText_(snapshotId,'snapshot_id');
  const props=PropertiesService.getScriptProperties();
  const propertyKey=MN_SNAPSHOT.PROPERTY_PREFIX+id;
  const raw=props.getProperty(propertyKey);
  mnAssert_(!!raw,'Không tìm thấy snapshot run.');
  const state=JSON.parse(raw);
  if(state.status==='COMPLETED') return {
    success:true,completed:true,snapshotId:id,partCount:state.partCount,
    scannedRows:state.scannedRows,exportedRows:state.exportedRows,
    manifestFileId:state.manifestFileId
  };
  const folder=mnSnapshotFolder_();
  let pages=0;
  while(pages<MN_SNAPSHOT.MAX_PAGES_PER_CALL && state.offset<state.sourceRowsAtStart) {
    const page=MN_DB.page(state.tableName,state.offset,MN_SNAPSHOT.PAGE_SIZE);
    if(!page.rows.length && page.nextOffset===state.offset) break;
    const selected=state.period==='MASTER'?page.rows:page.rows.filter(row=>{
      const dateText=mnSnapshotDateText_(row[state.dateField]);
      return dateText && dateText>=state.periodStart && dateText<state.periodEndExclusive;
    });
    state.scannedRows+=page.rows.length;
    if(selected.length) {
      const nextPart=state.partCount+1;
      const partName='MN_SNAPSHOT_'+state.period+'_'+(state.periodStart||'ALL')+'_'
        +state.tableName+'_'+id+'_PART_'+String(nextPart).padStart(4,'0')+'.json';
      const payload={
        snapshot_id:id,table_name:state.tableName,period:state.period,
        period_start:state.periodStart,period_end_exclusive:state.periodEndExclusive,
        date_field:state.dateField,part_number:nextPart,
        source_offset:state.offset,exported_at:mnNow_(),
        redacted_columns:state.tableName==='Users'?['password_hash','password_salt']:[],
        rows:mnSnapshotRedactRows_(state.tableName,selected)
      };
      const existingFiles=folder.getFilesByName(partName);
      let file=existingFiles.hasNext()?existingFiles.next():
        folder.createFile(partName,JSON.stringify(payload),'application/json');
      mnSnapshotPersistFile_(file,principal.userId);
      state.partCount=nextPart;
      state.exportedRows+=selected.length;
    }
    state.offset=page.nextOffset;
    props.setProperty(propertyKey,JSON.stringify(state));
    pages++;
  }
  if(state.offset>=state.sourceRowsAtStart) {
    const parts=[];
    for(let n=1;n<=state.partCount;n++) {
      const partName='MN_SNAPSHOT_'+state.period+'_'+(state.periodStart||'ALL')+'_'
        +state.tableName+'_'+id+'_PART_'+String(n).padStart(4,'0')+'.json';
      const files=folder.getFilesByName(partName);
      mnAssert_(files.hasNext(),'Thiếu tệp snapshot part '+n+'.');
      const file=files.next();
      parts.push({part_number:n,file_id:file.getId(),file_name:partName,
        file_url:file.getUrl(),file_size_bytes:file.getSize()});
    }
    const manifestName='MN_SNAPSHOT_'+state.period+'_'+(state.periodStart||'ALL')+'_'
      +state.tableName+'_'+id+'_MANIFEST.json';
    const manifest={
      snapshot_id:id,table_name:state.tableName,period:state.period,
      period_start:state.periodStart,period_end_exclusive:state.periodEndExclusive,
      date_field:state.dateField,columns:state.columns,
      source_rows_at_start:state.sourceRowsAtStart,scanned_rows:state.scannedRows,
      exported_rows:state.exportedRows,part_count:state.partCount,
      started_at:state.startedAt,completed_at:mnNow_(),
      redacted_columns:state.tableName==='Users'?['password_hash','password_salt']:[],
      consistency:'BEST_EFFORT_PAGED_READ_NOT_ACID',parts:parts
    };
    const existingManifest=folder.getFilesByName(manifestName);
    const manifestFile=existingManifest.hasNext()?existingManifest.next():
      folder.createFile(manifestName,JSON.stringify(manifest),'application/json');
    const metadata=mnSnapshotPersistFile_(manifestFile,principal.userId);
    state.status='COMPLETED';state.completedAt=manifest.completed_at;
    state.manifestFileId=metadata.file_id;
  }
  props.setProperty(propertyKey,JSON.stringify(state));
  return {success:true,completed:state.status==='COMPLETED',snapshotId:id,
    tableName:state.tableName,period:state.period,offset:state.offset,
    sourceRowsAtStart:state.sourceRowsAtStart,scannedRows:state.scannedRows,
    exportedRows:state.exportedRows,partCount:state.partCount,
    manifestFileId:state.manifestFileId};
}

function mnSnapshotGetStatus_(snapshotId,principal) {
  mnSnapshotRequireAdmin_(principal);
  const raw=PropertiesService.getScriptProperties().getProperty(
    MN_SNAPSHOT.PROPERTY_PREFIX+mnCatalogText_(snapshotId,'snapshot_id')
  );
  mnAssert_(!!raw,'Không tìm thấy snapshot run.');
  const state=JSON.parse(raw);
  return {success:true,snapshotId:state.snapshotId,tableName:state.tableName,
    period:state.period,periodStart:state.periodStart,
    periodEndExclusive:state.periodEndExclusive,status:state.status,
    sourceRowsAtStart:state.sourceRowsAtStart,scannedRows:state.scannedRows,
    exportedRows:state.exportedRows,partCount:state.partCount,
    startedAt:state.startedAt,completedAt:state.completedAt,
    manifestFileId:state.manifestFileId};
}
