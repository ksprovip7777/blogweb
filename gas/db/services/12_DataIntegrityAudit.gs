/**
 * Read-only integrity audit for identifier-like columns across all business tables.
 *
 * Scans schema-declared ID columns and identifier-like TEXT columns.
 * It does not change values, formats, headers, or versions.
 *
 * Findings:
 * - IDENTIFIER_SCHEMA_TYPE_MISMATCH: identifier-like column declared as numeric/date/bool.
 * - IDENTIFIER_VALUE_NOT_TEXT: a non-empty identifier value is stored as Number/Boolean/Date.
 * - IDENTIFIER_FORMAT_NOT_PLAIN_TEXT: populated identifier cell is not formatted as Plain text.
 *
 * Important: a numeric value may already have lost leading zeroes. This audit detects
 * numeric storage but never guesses the missing digits.
 */
function mnAuditIdentifierColumnsReadOnly(options) {
  mnRegisterAllSchemas();
  options = options || {};
  const ss = mnDb_();
  const findings = [];
  const tableReports = [];
  const maxFindings = Math.max(1, Number(options.maxFindings) || 500);
  const identifierName = /(code|_id$|^id$|phone|mobile|tel|tax|mst|citizen|identity|cccd|cmnd|sku|account|bank|postal|zip|order_no|order_number|tracking|license|plate|card|barcode|serial|member_no|customer_no|product_no|invoice_no|waybill)/i;
  // Exclude semantic fields whose names contain identifier keywords but are not identifiers.
  const nonIdentifierName = /(^|_)(verified_at|tax_rate|tax_included|tax_snapshot_json|tax_amount|identity_confidence|matched_rule_codes_json)(_|$)/i;
  const textTypes = ['ID','TEXT','URL'];
  let scannedTables = 0, scannedRows = 0, scannedColumns = 0;
  let schemaTypeIssues = 0, nonTextValues = 0, formatIssues = 0;

  function addFinding(item) {
    if (findings.length < maxFindings) findings.push(item);
  }

  MN_SCHEMA.names().forEach(tableName => {
    const def = MN_SCHEMA.table(tableName);
    const sh = ss.getSheetByName(tableName);
    if (!sh) {
      addFinding({table:tableName, issueCode:'TABLE_MISSING'});
      return;
    }
    scannedTables++;
    const headers = sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
    const headerIndex = {};
    headers.forEach((h,i) => headerIndex[h] = i);
    const dataRows = Math.max(0, sh.getLastRow()-1);
    scannedRows += dataRows;
    const tableColumns = [];

    def.columns.forEach(column => {
      const isNamedIdentifier = identifierName.test(column.name) && !nonIdentifierName.test(column.name);
      const isIdentifier = column.type === 'ID' || (isNamedIdentifier && textTypes.includes(column.type));
      if (!isIdentifier) {
        if (isNamedIdentifier && !textTypes.includes(column.type)) {
          schemaTypeIssues++;
          addFinding({table:tableName,column:column.name,issueCode:'IDENTIFIER_SCHEMA_TYPE_MISMATCH',
            schemaType:column.type});
        }
        return;
      }
      const colIndex = headerIndex[column.name];
      if (colIndex === undefined) {
        addFinding({table:tableName,column:column.name,issueCode:'SCHEMA_COLUMN_MISSING'});
        return;
      }
      scannedColumns++;
      tableColumns.push(column.name);
      if (!dataRows) return;

      const range = sh.getRange(2,colIndex+1,dataRows,1);
      const values = range.getValues();
      const formats = range.getNumberFormats();
      let populated = 0, badType = 0, badFormat = 0;

      values.forEach((entry,i) => {
        const value = entry[0];
        if (value === '' || value === null || value === undefined) return;
        populated++;
        const valueType = value instanceof Date ? 'Date' : typeof value;
        if (valueType !== 'string') {
          badType++;
          nonTextValues++;
          addFinding({table:tableName,column:column.name,row:i+2,
            issueCode:'IDENTIFIER_VALUE_NOT_TEXT',schemaType:column.type,valueType:valueType});
        }
        if (formats[i][0] !== '@') {
          badFormat++;
          formatIssues++;
          addFinding({table:tableName,column:column.name,row:i+2,
            issueCode:'IDENTIFIER_FORMAT_NOT_PLAIN_TEXT',numberFormat:formats[i][0]});
        }
      });
      tableReports.push({table:tableName,column:column.name,populated:populated,
        nonTextValues:badType,formatIssues:badFormat});
    });

    // Also report identifier-like schema columns that are not ID/TEXT/URL above.
    // This catches future schema regressions without changing any declarations.
  });

  return {
    success: findings.length === 0 && schemaTypeIssues === 0 && nonTextValues === 0 && formatIssues === 0,
    readOnly: true,
    totalSchemaTables: MN_SCHEMA.names().length,
    scannedTables: scannedTables,
    scannedRows: scannedRows,
    scannedIdentifierColumns: scannedColumns,
    schemaTypeIssueCount: schemaTypeIssues,
    nonTextValueCount: nonTextValues,
    formatIssueCount: formatIssues,
    findingCount: schemaTypeIssues + nonTextValues + formatIssues + findings.filter(x =>
      ['TABLE_MISSING','SCHEMA_COLUMN_MISSING'].includes(x.issueCode)).length,
    findingsTruncated: (schemaTypeIssues + nonTextValues + formatIssues) > findings.length,
    findings: findings,
    columnSummary: tableReports
  };
}

/** Apps Script menu-runner: read-only identifier audit with a compact execution log. */
function mnAuditIdentifierColumnsReadOnlyAndLog() {
  const result = mnAuditIdentifierColumnsReadOnly({maxFindings:500});
  Logger.log(JSON.stringify(result,null,2));
  return result;
}
