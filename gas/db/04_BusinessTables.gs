/**
 * Generate and validate the 62 business tabs from the registered schema.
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
 * This function writes to the configured/active workbook. Do not run on
 * a production workbook until the isolated test workbook is approved.
 */
function mnCreateBusinessTables() {
  mnRegisterAllSchemas();
  return mnWithLock_(() => {
    const ss = mnDb_();
    const created = [], verified = [];
    MN_SCHEMA.names().forEach(tableName => {
      const d = MN_SCHEMA.table(tableName);
      const headers = d.columns.map(c => c.name);
      let sh = ss.getSheetByName(tableName);

      if (!sh) {
        sh = ss.insertSheet(tableName);
        mnEnsureBusinessSheetGrid_(sh,headers.length);
        sh.getRange(1,1,1,headers.length).setValues([headers]);
        created.push(tableName);
      } else if (sh.getLastRow() === 0 && sh.getLastColumn() === 0) {
        mnEnsureBusinessSheetGrid_(sh,headers.length);
        sh.getRange(1,1,1,headers.length).setValues([headers]);
        created.push(tableName);
      } else {
        const actual = sh.getLastColumn()
          ? sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0]
          : [];
        mnAssert_(actual.length===headers.length && headers.every((h,i)=>actual[i]===h),
          'Header không khớp schema tại '+tableName+'. Không ghi đè tab hiện hữu; cần rà soát/migration riêng.');
        verified.push(tableName);
      }

      sh.setFrozenRows(1);
      sh.getRange(1,1,1,headers.length).setFontWeight('bold');
      if (!sh.getFilter()) {
        sh.getRange(1,1,Math.max(2,sh.getMaxRows()),headers.length).createFilter();
      }
      mnApplyBusinessTableFormatting_(sh,d);
    });
    SpreadsheetApp.flush();
    return {
      success:true,
      totalTables:MN_SCHEMA.names().length,
      createdCount:created.length,
      verifiedCount:verified.length,
      created:created,
      verified:verified
    };
  });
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
