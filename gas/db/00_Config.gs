/**
 * MN_PPTANSAIGON DATABASE PLATFORM
 * Google Apps Script V8
 * Layer 0: configuration and stable platform constants.
 *
 * Do not edit existing schema versions in place.
 * Add a new migration when changing deployed structures.
 */
const MN = Object.freeze({
  APP_CODE: 'MN_PPTANSAIGON',
  PLATFORM_VERSION: '1.0.0',
  DEFAULT_TIMEZONE: 'Asia/Ho_Chi_Minh',
  HEADER_ROW: 1,
  LOCK_TIMEOUT_MS: 30000,
  PROPERTY_DB_ID: 'MN_DB_SPREADSHEET_ID',
  PROPERTY_SCHEMA_VERSION: 'MN_DB_SCHEMA_VERSION',
  INFRA: Object.freeze({
    MIGRATIONS: '_SchemaMigrations',
    IDEMPOTENCY: '_Idempotency',
    TX_JOURNAL: '_TransactionJournal',
    SCHEMA_REGISTRY: '_SchemaRegistry'
  })
});

function mnNow_() {
  return new Date().toISOString();
}

function mnId_() {
  return Utilities.getUuid().replace(/-/g, '').toLowerCase();
}

function mnFail_(code, message) {
  const err = new Error(message || 'Điều kiện nghiệp vụ không hợp lệ.');
  err.isMnAppError = true;
  err.mnCode = String(code || 'VALIDATION_ERROR');
  return err;
}

function mnAssert_(condition, message, code) {
  if (!condition) throw mnFail_(code || 'VALIDATION_ERROR', message || 'Điều kiện nghiệp vụ không hợp lệ.');
}

const MN_DB_CONN_ = { id: '', ss: null, resolved: false };

function mnDbId_(forceRefresh) {
  if (!forceRefresh && MN_DB_CONN_.resolved && MN_DB_CONN_.id) return MN_DB_CONN_.id;
  const id = PropertiesService.getScriptProperties().getProperty(MN.PROPERTY_DB_ID);
  if (id) {
    if (MN_DB_CONN_.id !== id) {
      MN_DB_CONN_.id = id;
      MN_DB_CONN_.ss = null;
    }
    MN_DB_CONN_.resolved = true;
    return id;
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  mnAssert_(active, 'Chưa cấu hình Spreadsheet dữ liệu.', 'INTERNAL_ERROR');
  const activeId = active.getId();
  if (MN_DB_CONN_.id !== activeId) {
    MN_DB_CONN_.id = activeId;
    MN_DB_CONN_.ss = active;
  }
  MN_DB_CONN_.resolved = true;
  return activeId;
}

function mnDb_() {
  const id = mnDbId_();
  if (MN_DB_CONN_.ss && MN_DB_CONN_.id === id) return MN_DB_CONN_.ss;
  const ss = SpreadsheetApp.openById(id);
  MN_DB_CONN_.id = id;
  MN_DB_CONN_.ss = ss;
  return ss;
}

function mnDbResetConnection_() {
  MN_DB_CONN_.id = '';
  MN_DB_CONN_.ss = null;
  MN_DB_CONN_.resolved = false;
}

function mnWithLock_(callback) {
  const lock = LockService.getScriptLock();
  lock.waitLock(MN.LOCK_TIMEOUT_MS);
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}
