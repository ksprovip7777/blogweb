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

function mnAssert_(condition, message) {
  if (!condition) throw new Error(message || 'Điều kiện nghiệp vụ không hợp lệ.');
}

function mnDbId_() {
  const id = PropertiesService.getScriptProperties().getProperty(MN.PROPERTY_DB_ID);
  if (id) return id;
  const active = SpreadsheetApp.getActiveSpreadsheet();
  mnAssert_(active, 'Chưa cấu hình Spreadsheet dữ liệu.');
  return active.getId();
}

function mnDb_() {
  return SpreadsheetApp.openById(mnDbId_());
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
