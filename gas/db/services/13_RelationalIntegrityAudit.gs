/**
 * Read-only relational integrity audit for the 78 business tables.
 *
 * Checks:
 * - exact schema/header alignment before reading a table;
 * - missing primary keys and duplicate primary keys;
 * - missing required values;
 * - duplicate declared UNIQUE and UNIQUE ACTIVE keys;
 * - orphaned / missing foreign-key references.
 *
 * This function never writes, repairs, deletes, formats, or creates versions.
 * Empty values in a UNIQUE tuple are skipped (SQL-style nullable uniqueness).
 */

function mnAuditRelationalIntegrityReadOnly(options) {
  mnRegisterAllSchemas();
  options = options || {};
  const ss = mnDb_();
  const maxFindings = Math.max(1, Number(options.maxFindings) || 1000);
  const findings = [];
  const tableStats = [];
  const rowsByTable = {};
  const defsByTable = {};
  let scannedTables = 0;
  let scannedRows = 0;
  let missingPkCount = 0;
  let duplicatePkCount = 0;
  let missingRequiredCount = 0;
  let duplicateUniqueCount = 0;
  let duplicateUniqueActiveCount = 0;
  let missingFkCount = 0;
  let orphanFkCount = 0;
  let headerIssueCount = 0;

  function add(item) {
    if (findings.length < maxFindings) findings.push(item);
  }
  function isEmpty(value) {
    return value === '' || value === null || value === undefined;
  }
  function keyOf(values) {
    return JSON.stringify(values.map(v => isEmpty(v) ? '' : String(v)));
  }

  // Load and validate every table once. Tables with mismatched headers are
  // excluded from relationship checks to avoid interpreting wrong columns.
  MN_SCHEMA.names().forEach(tableName => {
    const def = MN_SCHEMA.table(tableName);
    defsByTable[tableName] = def;
    const sh = ss.getSheetByName(tableName);
    if (!sh) {
      headerIssueCount++;
      add({table:tableName, issueCode:'TABLE_MISSING'});
      return;
    }
    const actualHeaders = sh.getLastColumn()
      ? sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0]
      : [];
    const expectedHeaders = def.columns.map(c => c.name);
    if (actualHeaders.length !== expectedHeaders.length ||
        !expectedHeaders.every((h, i) => actualHeaders[i] === h)) {
      headerIssueCount++;
      add({table:tableName, issueCode:'HEADER_SCHEMA_MISMATCH',
        expected:expectedHeaders, actual:actualHeaders});
      return;
    }
    const rows = MN_DB.all(tableName);
    rowsByTable[tableName] = rows;
    scannedTables++;
    scannedRows += rows.length;
  });

  // Build primary-key indexes first so FK checks are independent of table order.
  const pkIndexes = {};
  Object.keys(rowsByTable).forEach(tableName => {
    const def = defsByTable[tableName];
    const rows = rowsByTable[tableName];
    const seen = new Map();
    pkIndexes[tableName] = new Set();
    let tableMissingPk = 0;
    let tableDuplicatePk = 0;
    rows.forEach((row, index) => {
      const value = row[def.pk];
      if (isEmpty(value)) {
        tableMissingPk++;
        missingPkCount++;
        add({table:tableName, row:index + 2, column:def.pk,
          issueCode:'PRIMARY_KEY_MISSING'});
        return;
      }
      const key = String(value);
      if (seen.has(key)) {
        tableDuplicatePk++;
        duplicatePkCount++;
        add({table:tableName, row:index + 2, column:def.pk,
          issueCode:'PRIMARY_KEY_DUPLICATE', value:key,
          firstRow:seen.get(key) + 2});
      } else {
        seen.set(key, index);
        pkIndexes[tableName].add(key);
      }
    });
    tableStats.push({table:tableName, rowCount:rows.length,
      missingPrimaryKeys:tableMissingPk, duplicatePrimaryKeys:tableDuplicatePk,
      duplicateUnique:0, duplicateUniqueActive:0, missingForeignKeys:0,
      orphanForeignKeys:0, missingRequired:0});
  });

  const statsByTable = {};
  tableStats.forEach(s => statsByTable[s.table] = s);

  // Required-field checks and declared uniqueness checks.
  Object.keys(rowsByTable).forEach(tableName => {
    const def = defsByTable[tableName];
    const rows = rowsByTable[tableName];
    const stats = statsByTable[tableName];
    const columns = def.columns;

    rows.forEach((row, index) => {
      columns.forEach(column => {
        if (column.required && isEmpty(row[column.name])) {
          missingRequiredCount++;
          stats.missingRequired++;
          add({table:tableName, row:index + 2, column:column.name,
            issueCode:'REQUIRED_VALUE_MISSING'});
        }
      });
    });

    (def.unique || []).forEach(fields => {
      const seen = new Map();
      rows.forEach((row, index) => {
        const values = fields.map(field => row[field]);
        if (values.some(isEmpty)) return;
        const key = keyOf(values);
        if (seen.has(key)) {
          duplicateUniqueCount++;
          stats.duplicateUnique++;
          add({table:tableName, row:index + 2, columns:fields,
            issueCode:'UNIQUE_DUPLICATE', firstRow:seen.get(key) + 2});
        } else {
          seen.set(key, index);
        }
      });
    });

    (def.uniqueActive || []).forEach(rule => {
      const seen = new Map();
      rows.forEach((row, index) => {
        if (row[rule.activeColumn] !== rule.activeValue) return;
        const values = rule.columns.map(field => row[field]);
        if (values.some(isEmpty)) return;
        const key = keyOf(values);
        if (seen.has(key)) {
          duplicateUniqueActiveCount++;
          stats.duplicateUniqueActive++;
          add({table:tableName, row:index + 2, columns:rule.columns,
            activeColumn:rule.activeColumn, activeValue:rule.activeValue,
            issueCode:'UNIQUE_ACTIVE_DUPLICATE', firstRow:seen.get(key) + 2});
        } else {
          seen.set(key, index);
        }
      });
    });
  });

  // Check all declared foreign keys against the target table's primary key or
  // declared reference column. No inferred/polymorphic references are guessed.
  Object.keys(rowsByTable).forEach(tableName => {
    const def = defsByTable[tableName];
    const rows = rowsByTable[tableName];
    const stats = statsByTable[tableName];
    (def.foreignKeys || []).forEach(fk => {
      const targetRows = rowsByTable[fk.table];
      if (!targetRows) {
        headerIssueCount++;
        add({table:tableName, column:fk.column, targetTable:fk.table,
          issueCode:'FK_TARGET_TABLE_UNAVAILABLE'});
        return;
      }
      const targetValues = new Set(targetRows
        .map(row => row[fk.ref])
        .filter(value => !isEmpty(value))
        .map(value => String(value)));
      rows.forEach((row, index) => {
        const value = row[fk.column];
        if (isEmpty(value)) {
          if (!fk.nullable) {
            missingFkCount++;
            stats.missingForeignKeys++;
            add({table:tableName, row:index + 2, column:fk.column,
              targetTable:fk.table, targetColumn:fk.ref,
              issueCode:'REQUIRED_FOREIGN_KEY_MISSING'});
          }
          return;
        }
        if (!targetValues.has(String(value))) {
          orphanFkCount++;
          stats.orphanForeignKeys++;
          add({table:tableName, row:index + 2, column:fk.column,
            value:String(value), targetTable:fk.table, targetColumn:fk.ref,
            issueCode:'FOREIGN_KEY_ORPHAN'});
        }
      });
    });
  });

  const totalIssueCount = headerIssueCount + missingPkCount + duplicatePkCount +
    missingRequiredCount + duplicateUniqueCount + duplicateUniqueActiveCount +
    missingFkCount + orphanFkCount;

  return {
    success:totalIssueCount === 0,
    readOnly:true,
    totalSchemaTables:MN_SCHEMA.names().length,
    scannedTables:scannedTables,
    scannedRows:scannedRows,
    checks:{
      primaryKeyMissing:missingPkCount,
      primaryKeyDuplicate:duplicatePkCount,
      requiredValueMissing:missingRequiredCount,
      uniqueDuplicate:duplicateUniqueCount,
      uniqueActiveDuplicate:duplicateUniqueActiveCount,
      requiredForeignKeyMissing:missingFkCount,
      foreignKeyOrphan:orphanFkCount,
      tableOrHeaderIssue:headerIssueCount
    },
    findingCount:totalIssueCount,
    findingsTruncated:totalIssueCount > findings.length,
    findings:findings,
    tableSummary:tableStats
  };
}

/**
 * Compact Apps Script runner. Logs aggregate checks and only tables that
 * contain data, avoiding Apps Script execution-log truncation.
 * The full result remains available from mnAuditRelationalIntegrityReadOnly().
 */
function mnAuditRelationalIntegrityReadOnlyAndLog() {
  const result = mnAuditRelationalIntegrityReadOnly({maxFindings:1000});
  const populatedTables = result.tableSummary
    .filter(item => item.rowCount > 0)
    .map(item => ({table:item.table, rowCount:item.rowCount}));
  const compact = {
    success:result.success,
    readOnly:result.readOnly,
    totalSchemaTables:result.totalSchemaTables,
    scannedTables:result.scannedTables,
    scannedRows:result.scannedRows,
    populatedTableCount:populatedTables.length,
    emptyTableCount:result.totalSchemaTables - populatedTables.length,
    populatedTables:populatedTables,
    checks:result.checks,
    findingCount:result.findingCount,
    findingsTruncated:result.findingsTruncated,
    findings:result.findings
  };
  Logger.log(JSON.stringify(compact, null, 2));
  return compact;
}
