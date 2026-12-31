/**
 * Generate and validate the 78 business tabs from the registered schema.
 *
 * IMPORTANT:
 * - This file does not create a spreadsheet; it only adds tabs to mnDb_().
 * - Run first against a new, isolated test workbook.
 * - Existing non-empty tabs are never overwritten or reordered.
 */

function mnPlanBusinessTables() {
  mnRegisterAllSchemas();
  const ss = mnDb_();
  const create = [], verify = [], mismatch = [];
  MN_SCHEMA.names().forEach(tableName => {
    const d = MN_SCHEMA.table(tableName);
    const expected = d.columns.map(c => c.name);
    const sh = ss.getSheetByName(tableName);
    if (!sh || (sh.getLastRow() === 0 && sh.getLastColumn() === 0)) {
      create.push({table:tableName, columns:expected.length});
      return;
    }
    const actual = sh.getLastColumn()
      ? sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0]
      : [];
    if (actual.length === expected.length && expected.every((h,i)=>actual[i]===h)) {
      verify.push(tableName);
    } else {
      mismatch.push({
        table:tableName,
        expected:expected,
        actual:actual
      });
    }
  });
  return {
    success:mismatch.length===0,
    totalTables:MN_SCHEMA.names().length,
    createCount:create.length,
    verifyCount:verify.length,
    mismatchCount:mismatch.length,
    create:create,
    verify:verify,
    mismatch:mismatch
  };
}

/**
 * Creates missing business tabs and headers; verifies existing tabs.
 * Resumable under GAS 6-minute limit: skips heavy formatting on already-verified
 * tabs (unless options.reformatExisting === true) and stops cleanly before the
 * time budget expires so running again continues from the remaining tabs.
 * This function writes to the configured/active workbook. Do not run on
 * a production workbook until the isolated test workbook is approved.
 */
function mnCreateBusinessTables(options) {
  options = options || {};
  const startedAt = Date.now();
  const maxDurationMs = Math.max(30000, Number(options.maxDurationMs) || 240000);
  const reformatExisting = options.reformatExisting === true;
  mnRegisterAllSchemas();
  return mnWithLock_(() => {
    const ss = mnDb_();
    const sheetMap = {};
    ss.getSheets().forEach(s => { sheetMap[s.getName()] = s; });
    const names = MN_SCHEMA.names();
    const created = [], verified = [], remaining = [];
    let timedOut = false;

    for (let i = 0; i < names.length; i++) {
      const tableName = names[i];
      if (timedOut) {
        remaining.push(tableName);
        continue;
      }
      if (i > 0 && (Date.now() - startedAt) >= maxDurationMs) {
        timedOut = true;
        remaining.push(tableName);
        continue;
      }

      const d = MN_SCHEMA.table(tableName);
      const headers = d.columns.map(c => c.name);
      let sh = sheetMap[tableName] || null;
      let isNewTab = false;

      if (!sh) {
        sh = ss.insertSheet(tableName);
        sheetMap[tableName] = sh;
        mnEnsureBusinessSheetGrid_(sh,headers.length);
        sh.getRange(1,1,1,headers.length).setValues([headers]);
        created.push(tableName);
        isNewTab = true;
      } else if (sh.getLastRow() === 0 && sh.getLastColumn() === 0) {
        mnEnsureBusinessSheetGrid_(sh,headers.length);
        sh.getRange(1,1,1,headers.length).setValues([headers]);
        created.push(tableName);
        isNewTab = true;
      } else {
        const actual = sh.getLastColumn()
          ? sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0]
          : [];
        mnAssert_(actual.length===headers.length && headers.every((h,idx)=>actual[idx]===h),
          'Header không khớp schema tại '+tableName+'. Không ghi đè tab hiện hữu; cần rà soát/migration riêng.');
        verified.push(tableName);
      }

      if (isNewTab || reformatExisting) {
        sh.setFrozenRows(1);
        sh.getRange(1,1,1,headers.length).setFontWeight('bold');
        if (!sh.getFilter()) {
          sh.getRange(1,1,Math.max(2,sh.getMaxRows()),headers.length).createFilter();
        }
        mnApplyBusinessTableFormatting_(sh,d);
        mnProtectTechnicalTable_(sh,tableName);
      }
    }

    SpreadsheetApp.flush();
    const completed = remaining.length === 0;
    const summary = {
      success:true,
      completed:completed,
      totalTables:names.length,
      createdCount:created.length,
      verifiedCount:verified.length,
      remainingCount:remaining.length,
      elapsedMs:Date.now() - startedAt,
      created:created,
      verified:verified,
      remaining:remaining,
      message:completed
        ? 'Đã hoàn tất toàn bộ ' + names.length + ' bảng nghiệp vụ.'
        : 'Tạm dừng an toàn trước giới hạn 6 phút của GAS. Còn ' + remaining.length + ' bảng; hãy bấm Run mnCreateBusinessTables lại để chạy tiếp.'
    };
    Logger.log(JSON.stringify({
      completed:summary.completed,
      totalTables:summary.totalTables,
      createdCount:summary.createdCount,
      verifiedCount:summary.verifiedCount,
      remainingCount:summary.remainingCount,
      elapsedMs:summary.elapsedMs,
      message:summary.message
    }, null, 2));
    return summary;
  });
}

/**
 * Reapply schema-driven number formats and dropdowns to all existing business tabs.
 * Safe for data: formatting only; does not rewrite cell values.
 */
function mnRefreshBusinessTableFormatting() {
  mnRegisterAllSchemas();
  const ss=mnDb_(),missing=[],formatted=[];
  MN_SCHEMA.names().forEach(name=>{
    const d=MN_SCHEMA.table(name),sh=ss.getSheetByName(name);
    if(!sh){missing.push(name);return;}
    mnApplyBusinessTableFormatting_(sh,d);
    formatted.push(name);
  });
  SpreadsheetApp.flush();
  return {success:missing.length===0,formattedCount:formatted.length,
    missingCount:missing.length,formatted:formatted,missing:missing};
}

/** Checks that every business tab exists and its header matches the schema. */
function mnValidateBusinessTableHeaders() {
  mnRegisterAllSchemas();
  const ss = mnDb_(), missing = [], mismatch = [];
  MN_SCHEMA.names().forEach(tableName => {
    const d = MN_SCHEMA.table(tableName);
    const expected = d.columns.map(c=>c.name);
    const sh = ss.getSheetByName(tableName);
    if (!sh) {
      missing.push(tableName);
      return;
    }
    const actual = sh.getLastColumn()
      ? sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0]
      : [];
    if (actual.length!==expected.length || !expected.every((h,i)=>actual[i]===h)) {
      mismatch.push({table:tableName,expected:expected,actual:actual});
    }
  });
  return {
    success:missing.length===0 && mismatch.length===0,
    totalTables:MN_SCHEMA.names().length,
    validCount:MN_SCHEMA.names().length-missing.length-mismatch.length,
    missing:missing,
    mismatch:mismatch
  };
}


/** Expand a new/empty tab when its schema is wider than Sheets' default grid. */
function mnEnsureBusinessSheetGrid_(sheet,requiredColumns) {
  const currentColumns = sheet.getMaxColumns();
  if (currentColumns < requiredColumns) {
    sheet.insertColumnsAfter(currentColumns,requiredColumns-currentColumns);
  }
  if (sheet.getMaxRows() < 2) sheet.insertRowsAfter(sheet.getMaxRows(),2-sheet.getMaxRows());
}

/** Applies type formats and enum dropdowns in contiguous column groups. */
function mnApplyBusinessTableFormatting_(sheet, definition) {
  const rowCount = Math.max(1,sheet.getMaxRows()-1);
  const columns = definition.columns;
  const formatByType = {
    ID:'@', TEXT:'@', URL:'@', JSON:'@',
    INT:'0', MONEY:'#,##0;[Red]-#,##0',
    DECIMAL:'0.########', DATE:'yyyy-mm-dd',
    TS:'yyyy-mm-dd"T"hh:mm:ss', BOOL:'General'
  };

  let start = 0;
  while (start < columns.length) {
    const type = columns[start].type;
    let end = start + 1;
    while (end < columns.length && columns[end].type === type) end++;
    const fmt = formatByType[type] || 'General';
    sheet.getRange(2,start+1,rowCount,end-start).setNumberFormat(fmt);
    start = end;
  }

  columns.forEach((column,index) => {
    if (!column.enum || !column.enum.length) return;
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(column.enum,true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2,index+1,rowCount,1).setDataValidation(rule);
  });
}


/** Protect append-only/source-history tabs from accidental manual edits. */
function mnProtectTechnicalTable_(sheet,tableName) {
  const d=MN_SCHEMA.table(tableName);
  const protectedNames=[
    'KVSourceOrders','KVSourceItems','KVSourceOrderVersions','KVSourceItemVersions',
    'KVSourceCustomers','KVSourceCustomerVersions','KVCustomerLinks',
    'KVImportBatches','KVSourceFiles','AuditLogs','CustomerLedger','SupplierLedger',
    'PointTransactions','StockMovements','DriverLocationLogs','PromotionDeliveryLogs'
  ];
  if(!d.appendOnly && !protectedNames.includes(tableName)) return;
  const existing=sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET)
    .filter(p=>p.getDescription()==='MN_SYSTEM_PROTECTED:'+tableName);
  if(existing.length) return;
  const p=sheet.protect().setDescription('MN_SYSTEM_PROTECTED:'+tableName);
  p.setWarningOnly(true);
}

/** Validate all 78 business headers, column formats and enum dropdown rules. */
function mnValidateBusinessTablePresentation() {
  mnRegisterAllSchemas();
  const ss=mnDb_(),issues=[];
  MN_SCHEMA.names().forEach(name=>{
    const d=MN_SCHEMA.table(name),sh=ss.getSheetByName(name);
    if(!sh){issues.push({table:name,issue:'MISSING_TAB'});return;}
    const headers=d.columns.map(c=>c.name);
    const actual=sh.getLastColumn()?sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0]:[];
    if(actual.length!==headers.length||!headers.every((h,i)=>actual[i]===h)){
      issues.push({table:name,issue:'HEADER_MISMATCH'});return;
    }
    d.columns.forEach((c,i)=>{
      const cell=sh.getRange(2,i+1);
      const fmt=cell.getNumberFormat();
      if(c.enum&&c.enum.length){
        const dv=cell.getDataValidation();
        if(!dv||dv.getCriteriaType()!==SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST){
          issues.push({table:name,column:c.name,issue:'ENUM_DROPDOWN_MISSING'});
        } else {
          const values=dv.getCriteriaValues()[0]||[];
          if(c.enum.some(v=>!values.includes(v)))issues.push({table:name,column:c.name,issue:'ENUM_VALUES_MISMATCH'});
        }
      }
      const expectedFormat={
        ID:'@',TEXT:'@',URL:'@',JSON:'@',INT:'0',
        MONEY:'#,##0;[Red]-#,##0',DECIMAL:'0.########',
        DATE:'yyyy-mm-dd',TS:'yyyy-mm-dd"T"hh:mm:ss'
      }[c.type];
      if(expectedFormat&&fmt!==expectedFormat)
        issues.push({table:name,column:c.name,issue:'FORMAT_MISMATCH',expected:expectedFormat,actual:fmt});
    });
  });
  return {success:issues.length===0,totalTables:MN_SCHEMA.names().length,issueCount:issues.length,issues};
}
