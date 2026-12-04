/**
 * MN_PPTANSAIGON – post-commit read-only test runners.
 * These functions inspect data only; they do not insert, update, or delete rows.
 */

function mnLogSchemaRegistration() {
  var result = mnRegisterAllSchemas();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function mnCreateIsolatedTestWorkbookAndLog() {
  var result = mnCreateIsolatedTestWorkbook();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/**
 * Public runner for seeding the 6 roles, 77 permissions and 140 grants
 * directly from the Apps Script editor Run dropdown. Idempotent.
 */
function mnSeedAuthorizationCatalogAndLog() {
  var result = mnSeedAuthorizationCatalog_();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

// Note: mnRunIsolatedWorkbookAcceptanceAndLog() and mnRunWorkbookSchemaTestsAndLog()
// are already defined in gas/db/05_SchemaTests.gs and excluded here to avoid
// duplicate top-level declarations in the generated bundle.

/**
 * Read-only post-commit audit for a customer batch.
 * Checks staging commit state, scope, unique source codes, source rows,
 * canonical payload hashes, current-version links, and phone text types.
 *
 * Usage: mnKvAuditCommittedCustomersReadOnly('batch-id')
 */
function mnKvAuditCommittedCustomersReadOnly(batchId) {
  mnRegisterAllSchemas();
  mnAssert_(!!batchId, 'Cần truyền batchId để audit hậu commit.');

  var batch = MN_DB.byId('KVImportBatches', batchId);
  mnAssert_(!!batch, 'Không tìm thấy import batch: ' + batchId);

  var stagingSheet = mnKvEnsureStagingSheet_();
  var lastRow = stagingSheet.getLastRow();
  var stageValues = lastRow > 1
    ? stagingSheet.getRange(2, 1, lastRow - 1, MN_KV_STAGE.HEADERS.length).getValues()
    : [];
  var idx = {};
  MN_KV_STAGE.HEADERS.forEach(function(h, i) { idx[h] = i; });

  var selected = stageValues.filter(function(r) {
    return String(r[idx.import_batch_id]) === String(batchId) &&
      r[idx.entity_type] === 'CUSTOMER';
  });
  var committed = selected.filter(function(r) {
    return r[idx.stage_status] === 'COMMITTED';
  });

  var customers = MN_DB.all('KVSourceCustomers');
  var versions = MN_DB.all('KVSourceCustomerVersions');
  var issues = [];
  var seenCodes = {};
  var checked = 0;

  if (batch.source_scope_code !== 'MN_PPTANSAIGON') {
    issues.push({code:'BATCH_SCOPE_MISMATCH', actual:batch.source_scope_code});
  }
  if (batch.batch_status !== 'COMPLETED') {
    issues.push({code:'BATCH_NOT_COMPLETED', actual:batch.batch_status});
  }
  if (!selected.length) issues.push({code:'NO_CUSTOMER_STAGE_ROWS'});
  if (committed.length !== selected.length) {
    issues.push({
      code:'NOT_ALL_ROWS_COMMITTED',
      selected:selected.length,
      committed:committed.length
    });
  }

  committed.forEach(function(r, i) {
    var stageRowNumber = i + 2;
    var payload;
    try {
      payload = JSON.parse(String(r[idx.normalized_json] || ''));
    } catch (e) {
      issues.push({row:stageRowNumber, code:'INVALID_NORMALIZED_JSON'});
      return;
    }

    var code = String(payload.source_customer_code || '');
    if (!code) {
      issues.push({row:stageRowNumber, code:'MISSING_SOURCE_CUSTOMER_CODE'});
      return;
    }
    if (payload.source_scope_code !== 'MN_PPTANSAIGON' ||
        payload.source_created_branch !== 'MN_PPTANSAIGON' ||
        String(r[idx.source_scope_code]) !== 'MN_PPTANSAIGON' ||
        String(r[idx.source_branch_code]) !== 'MN_PPTANSAIGON') {
      issues.push({row:stageRowNumber, code:'CUSTOMER_SCOPE_MISMATCH', sourceCode:code});
    }
    if (seenCodes[code]) {
      issues.push({row:stageRowNumber, code:'DUPLICATE_SOURCE_CUSTOMER_CODE', sourceCode:code});
    }
    seenCodes[code] = true;

    var matches = customers.filter(function(c) {
      return c.source_system === 'KIOTVIET' &&
        c.source_scope_code === 'MN_PPTANSAIGON' &&
        String(c.source_customer_code) === code;
    });
    if (matches.length !== 1) {
      issues.push({
        row:stageRowNumber,
        code:matches.length ? 'DUPLICATE_SOURCE_CUSTOMER_RECORD' : 'SOURCE_CUSTOMER_NOT_FOUND',
        sourceCode:code,
        matchCount:matches.length
      });
      return;
    }

    var customer = matches[0];
    var payloadJson = JSON.stringify(mnKvStableObject_(payload));
    var calculatedHash = mnKvHash_(payload);
    if (calculatedHash !== String(r[idx.payload_hash] || '')) {
      issues.push({row:stageRowNumber, code:'STAGING_HASH_MISMATCH', sourceCode:code});
    }
    if (String(customer.current_payload_hash || '') !== calculatedHash) {
      issues.push({row:stageRowNumber, code:'CURRENT_PAYLOAD_HASH_MISMATCH', sourceCode:code});
    }
    try {
      var currentPayload = JSON.parse(String(customer.current_payload_json || ''));
      if (mnKvHash_(currentPayload) !== calculatedHash) {
        issues.push({row:stageRowNumber, code:'CURRENT_PAYLOAD_JSON_MISMATCH', sourceCode:code});
      }
    } catch (e) {
      issues.push({row:stageRowNumber, code:'INVALID_CURRENT_PAYLOAD_JSON', sourceCode:code});
    }

    if (String(customer.last_seen_batch_id || '') !== String(batchId)) {
      issues.push({row:stageRowNumber, code:'LAST_SEEN_BATCH_MISMATCH', sourceCode:code});
    }
    if (String(customer.source_phone == null ? '' : customer.source_phone) !==
        String(payload.source_phone == null ? '' : payload.source_phone)) {
      issues.push({row:stageRowNumber, code:'PHONE_VALUE_MISMATCH', sourceCode:code});
    }
    if (customer.source_phone !== '' && customer.source_phone != null &&
        typeof customer.source_phone !== 'string') {
      issues.push({
        row:stageRowNumber,
        code:'PHONE_NOT_TEXT',
        sourceCode:code,
        actualType:typeof customer.source_phone,
        storedValue:String(customer.source_phone)
      });
    }

    var linked = versions.filter(function(v) {
      return String(v.version_id) === String(customer.current_version_id);
    });
    if (!customer.current_version_id || linked.length !== 1) {
      issues.push({row:stageRowNumber, code:'CURRENT_VERSION_LINK_INVALID', sourceCode:code});
    } else {
      if (String(linked[0].kv_customer_id) !== String(customer.kv_customer_id)) {
        issues.push({row:stageRowNumber, code:'CURRENT_VERSION_OWNER_MISMATCH', sourceCode:code});
      }
      if (String(linked[0].payload_hash) !== calculatedHash) {
        issues.push({row:stageRowNumber, code:'CURRENT_VERSION_HASH_MISMATCH', sourceCode:code});
      }
    }

    checked++;
  });

  var result = {
    success: selected.length > 0 && committed.length === selected.length && issues.length === 0,
    readOnly: true,
    batchId: batchId,
    batchStatus: batch.batch_status,
    stagedCount: selected.length,
    committedCount: committed.length,
    checkedCustomerCount: checked,
    sourceCustomerCount: customers.filter(function(c) {
      return c.source_system === 'KIOTVIET' && c.source_scope_code === 'MN_PPTANSAIGON';
    }).length,
    issueCount: issues.length,
    issues: issues
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
