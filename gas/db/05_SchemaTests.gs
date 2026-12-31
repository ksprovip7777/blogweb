/**
 * Schema test suite for the isolated MN_PPTANSAIGON Google Sheets workbook.
 * Read-only checks except mnRunIsolatedWorkbookAcceptance(), which creates a
 * new TEST_ spreadsheet and initializes it.
 */

function mnRunSchemaStaticTests() {
  mnRegisterAllSchemas();
  const failures=[],names=MN_SCHEMA.names(),expected=81;
  if(names.length!==expected)failures.push('EXPECTED_TABLE_COUNT_'+expected+'_GOT_'+names.length);
  const seen={};
  names.forEach(name=>{
    const d=MN_SCHEMA.table(name),columnNames=d.columns.map(c=>c.name);
    if(seen[name])failures.push('DUPLICATE_TABLE:'+name);
    seen[name]=true;
    if(!d.pk||!columnNames.includes(d.pk))failures.push('PK_MISSING:'+name);
    if(new Set(columnNames).size!==columnNames.length)failures.push('DUPLICATE_COLUMN:'+name);
    d.columns.forEach(c=>{
      if(!['ID','TEXT','INT','DECIMAL','MONEY','BOOL','DATE','TS','JSON','URL'].includes(c.type))
        failures.push('UNSUPPORTED_TYPE:'+name+'.'+c.name+':'+c.type);
      if(c.enum&&(!Array.isArray(c.enum)||!c.enum.length))
        failures.push('INVALID_ENUM:'+name+'.'+c.name);
    });
    (d.unique||[]).forEach(fields=>fields.forEach(field=>{
      if(!columnNames.includes(field))failures.push('UNIQUE_FIELD_MISSING:'+name+'.'+field);
    }));
    (d.uniqueActive||[]).forEach(rule=>{
      if(!columnNames.includes(rule.activeColumn))failures.push('UNIQUE_ACTIVE_COLUMN_MISSING:'+name+'.'+rule.activeColumn);
      rule.columns.forEach(field=>{if(!columnNames.includes(field))failures.push('UNIQUE_ACTIVE_FIELD_MISSING:'+name+'.'+field);});
    });
    (d.foreignKeys||[]).forEach(fk=>{
      if(!columnNames.includes(fk.column))failures.push('FK_SOURCE_MISSING:'+name+'.'+fk.column);
      const parent=MN_SCHEMA.table(fk.table);
      if(!parent.columns.some(c=>c.name===fk.ref))failures.push('FK_TARGET_MISSING:'+name+'.'+fk.table+'.'+fk.ref);
    });
  });
  const promotionExpected=[
    'PromotionNotices','PromotionCampaigns','PromotionWindows','PromotionRules',
    'PromotionRuleProducts','PromotionBenefits','PromotionStackingRules',
    'PromotionAudienceRules','CustomerChannelPreferences','PromotionDispatches',
    'PromotionDeliveryLogs','PromotionOrderEvaluations','PromotionClaims','LoyaltyPrograms'
  ];
  promotionExpected.forEach(n=>{if(!seen[n])failures.push('PROMOTION_TABLE_MISSING:'+n);});
  ['KVSourceCustomers','KVSourceCustomerVersions','KVCustomerLinks'].forEach(n=>{
    if(!seen[n])failures.push('KV_CUSTOMER_TABLE_MISSING:'+n);
  });
  ['DebtHandoverBatches','DebtHandoverSlips','DebtHandoverEvents'].forEach(n=>{
    if(!seen[n])failures.push('DEBT_HANDOVER_TABLE_MISSING:'+n);
  });
  return {success:failures.length===0,totalTables:names.length,expectedTables:expected,failureCount:failures.length,failures};
}

function mnRunKiotVietCustomerNormalizerTests() {
  const row={};
  MN_KV_CUSTOMER_SOURCE_HEADERS.forEach(h=>row[h]='');
  row['Chi nhánh tạo']='MN_PPTANSAIGON';
  row['Mã khách hàng']='KH-000123';
  row['Tên khách hàng']='Khách thử nghiệm';
  row['Điện thoại']='0886468660';
  row['MST (xuất HĐ)']='0123456789';
  row['Nợ cần thu hiện tại']='1.234.567';
  row['Ngày tạo']='2026-11-26 10:20:30';
  const normalized=mnKvNormalizeCustomerRow_(row);
  const checks={
    headerCount:MN_KV_CUSTOMER_SOURCE_HEADERS.length===35,
    phoneLeadingZero:normalized.source_phone==='0886468660',
    customerCodeText:normalized.source_customer_code==='KH-000123',
    moneyThousands:normalized.source_current_receivable===1234567,
    invoiceTaxCode:JSON.parse(normalized.source_invoice_data_json).tax_code==='0123456789',
    branchScope:normalized.source_scope_code==='MN_PPTANSAIGON',
    stableHash:mnKvHash_(normalized)===mnKvHash_(mnKvStableObject_(normalized))
  };
  let rejectsOtherBranch=false;
  try{
    const other=Object.assign({},row,{'Chi nhánh tạo':'OTHER_BRANCH'});
    mnKvNormalizeCustomerRow_(other);
  }catch(e){rejectsOtherBranch=true;}
  checks.rejectsOtherBranch=rejectsOtherBranch;
  const failures=Object.keys(checks).filter(k=>!checks[k]);
  return {success:failures.length===0,checks:checks,failures:failures};
}

function mnRunWorkbookSchemaTests() {
  const staticResult=mnRunSchemaStaticTests();
  const headerResult=mnValidateBusinessTableHeaders();
  const presentationResult=mnValidateBusinessTablePresentation();
  const kvNormalizerResult=mnRunKiotVietCustomerNormalizerTests();
  return {
    success:staticResult.success&&headerResult.success&&presentationResult.success&&kvNormalizerResult.success,
    static:staticResult,
    headers:headerResult,
    presentation:presentationResult,
    kiotVietNormalizer:kvNormalizerResult
  };
}

/**
 * Create a separate test workbook, remember the prior DB ID, and switch the
 * Script Property to the test workbook. No production workbook is modified.
 */
function mnCreateIsolatedTestWorkbook() {
  const props=PropertiesService.getScriptProperties();
  const current=props.getProperty(MN.PROPERTY_DB_ID)||'';
  const stamp=Utilities.formatDate(new Date(),MN.DEFAULT_TIMEZONE,'yyyyMMdd_HHmmss');
  const ss=SpreadsheetApp.create('TEST_MN_PPTANSAIGON_DB_'+stamp);
  const defaultSheets=ss.getSheets();
  if(defaultSheets.length===1&&defaultSheets[0].getLastRow()===0&&defaultSheets[0].getLastColumn()===0){
    ss.deleteSheet(defaultSheets[0]);
  }
  if(current)props.setProperty('MN_PREVIOUS_DB_SPREADSHEET_ID',current);
  else props.deleteProperty('MN_PREVIOUS_DB_SPREADSHEET_ID');
  props.setProperty(MN.PROPERTY_DB_ID,ss.getId());
  if(typeof MN_DB!=='undefined'&&MN_DB&&typeof MN_DB.clearCache==='function') MN_DB.clearCache();
  else if(typeof mnDbResetConnection_==='function') mnDbResetConnection_();
  return {success:true,spreadsheetId:ss.getId(),spreadsheetUrl:ss.getUrl(),spreadsheetName:ss.getName(),previousDatabaseSaved:!!current};
}

function mnRestorePreviousDatabaseWorkbook() {
  const props=PropertiesService.getScriptProperties();
  const previous=props.getProperty('MN_PREVIOUS_DB_SPREADSHEET_ID');
  if(previous)props.setProperty(MN.PROPERTY_DB_ID,previous);
  else props.deleteProperty(MN.PROPERTY_DB_ID);
  props.deleteProperty('MN_PREVIOUS_DB_SPREADSHEET_ID');
  if(typeof MN_DB!=='undefined'&&MN_DB&&typeof MN_DB.clearCache==='function') MN_DB.clearCache();
  else if(typeof mnDbResetConnection_==='function') mnDbResetConnection_();
  return {success:true,restored:!!previous,databaseId:previous||'ACTIVE_SPREADSHEET'};
}

/** Full acceptance run. Run only after mnCreateIsolatedTestWorkbook(). */
function mnRunIsolatedWorkbookAcceptance() {
  const ss=mnDb_();
  mnAssert_(ss.getName().indexOf('TEST_MN_PPTANSAIGON_DB_')===0,
    'Từ chối chạy: workbook hiện tại không có tiền tố TEST_MN_PPTANSAIGON_DB_.');
  const migrations=mnRunMigrations();
  const creation=mnCreateBusinessTables();
  const tests=mnRunWorkbookSchemaTests();
  return {
    success:migrations.success&&creation.success&&tests.success,
    spreadsheetId:ss.getId(),spreadsheetUrl:ss.getUrl(),
    infrastructureTabs:4,businessTabs:tests.static.totalTables,
    migrations:migrations,creation:creation,tests:tests
  };
}

/** Editor-friendly wrappers: write full JSON reports to the execution log. */
function mnRunIsolatedWorkbookAcceptanceAndLog() {
  const result=mnRunIsolatedWorkbookAcceptance();
  Logger.log(JSON.stringify(result,null,2));
  return result;
}

function mnRunWorkbookSchemaTestsAndLog() {
  const result=mnRunWorkbookSchemaTests();
  Logger.log(JSON.stringify(result,null,2));
  return result;
}

function mnRestorePreviousDatabaseWorkbookAndLog() {
  const result=mnRestorePreviousDatabaseWorkbook();
  Logger.log(JSON.stringify(result,null,2));
  return result;
}
