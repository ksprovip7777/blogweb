/**
 * MN_PPTANSAIGON TEST BUNDLE
 * Generated from branch feature/blogger-cdn-assets.
 * Paste this entire file into a NEW standalone Google Apps Script project.
 * Do not combine with legacy prototype files or duplicate modular files.
 */


/* ================= SOURCE: gas/db/00_Config.gs ================= */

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



/* ================= SOURCE: gas/db/01_SchemaRegistry.gs ================= */

/**
 * Layer 1: schema registry.
 * Each business module registers its own schema descriptors.
 *
 * Supported types: ID, TEXT, INT, DECIMAL, MONEY, BOOL, DATE, TS, JSON, URL.
 * MONEY is stored as integer VND. IDs and all business codes are TEXT.
 */
const MN_SCHEMA = {
  _modules: {},
  _tables: {},

  registerModule(moduleCode, version, definitions) {
    mnAssert_(moduleCode && version && definitions, 'Schema module thiếu thông tin.');
    mnAssert_(!this._modules[moduleCode], 'Schema module đã đăng ký: ' + moduleCode);
    Object.keys(definitions).forEach(tableName => {
      mnAssert_(!this._tables[tableName], 'Tên bảng bị đăng ký trùng: ' + tableName);
      const d = definitions[tableName];
      mnAssert_(d && d.pk && Array.isArray(d.columns), 'Schema không hợp lệ: ' + tableName);
      mnAssert_(d.columns.some(c => c.name === d.pk), 'PK không nằm trong columns: ' + tableName);
      const seen = {};
      d.columns.forEach(c => {
        mnAssert_(!seen[c.name], 'Cột trùng trong ' + tableName + ': ' + c.name);
        seen[c.name] = true;
        mnAssert_(['ID','TEXT','INT','DECIMAL','MONEY','BOOL','DATE','TS','JSON','URL'].includes(c.type),
          'Kiểu dữ liệu không hỗ trợ: ' + c.type + ' (' + tableName + '.' + c.name + ')');
      });
      this._tables[tableName] = Object.assign({table: tableName, module: moduleCode}, d);
    });
    this._modules[moduleCode] = {version, tables: Object.keys(definitions)};
  },

  table(name) {
    const d = this._tables[name];
    mnAssert_(d, 'Bảng chưa được đăng ký schema: ' + name);
    return d;
  },

  validateAll() {
    const names = this.names();
    let foreignKeyCount = 0;
    names.forEach(tableName => {
      const d = this.table(tableName);
      const columns = d.columns.map(c => c.name);
      (d.unique || []).forEach(fields => {
        fields.forEach(field => mnAssert_(columns.includes(field),
          'UNIQUE tham chiếu cột không tồn tại: ' + tableName + '.' + field));
      });
      (d.uniqueActive || []).forEach(rule => {
        mnAssert_(columns.includes(rule.activeColumn),
          'uniqueActive thiếu activeColumn: ' + tableName + '.' + rule.activeColumn);
        rule.columns.forEach(field => mnAssert_(columns.includes(field),
          'uniqueActive tham chiếu cột không tồn tại: ' + tableName + '.' + field));
      });
      (d.foreignKeys || []).forEach(fk => {
        foreignKeyCount++;
        mnAssert_(columns.includes(fk.column),
          'FK source column không tồn tại: ' + tableName + '.' + fk.column);
        mnAssert_(!!this._tables[fk.table],
          'FK target table chưa đăng ký: ' + tableName + '.' + fk.column + ' → ' + fk.table);
        const target = this.table(fk.table);
        mnAssert_(target.columns.some(c => c.name === fk.ref),
          'FK target column không tồn tại: ' + fk.table + '.' + fk.ref);
        if (!fk.nullable) {
          const sourceColumn = d.columns.find(c => c.name === fk.column);
          mnAssert_(sourceColumn.required,
            'FK bắt buộc phải có cột required: ' + tableName + '.' + fk.column);
        }
      });
    });
    return {valid:true, tableCount:names.length, foreignKeyCount};
  },

  names() { return Object.keys(this._tables); },
  modules() { return JSON.parse(JSON.stringify(this._modules)); },

  exportRegistry() {
    const out = {};
    this.names().forEach(n => out[n] = this._tables[n]);
    return out;
  }
};

/** Helper keeps schema declarations concise and consistent. */
function C(name, type, required, extra) {
  return Object.assign({name, type, required: !!required}, extra || {});
}
function FK(column, table, ref, nullable) {
  return {column, table, ref: ref || 'id', nullable: !!nullable};
}
function UK() {
  return Array.prototype.slice.call(arguments);
}



/* ================= SOURCE: gas/db/02_Database.gs ================= */

/**
 * Layer 2: Google Sheets repository adapter.
 * Business services must use this API, never SpreadsheetApp directly.
 *
 * Note: Sheets has no native transaction/foreign key/unique constraints.
 * This adapter validates under ScriptLock and writes a recovery journal.
 */
const MN_DB = {
  sheet(table) {
    const sh = mnDb_().getSheetByName(table);
    mnAssert_(sh, 'Thiếu tab dữ liệu: ' + table);
    return sh;
  },

  headers(table) {
    const sh = this.sheet(table);
    mnAssert_(sh.getLastColumn() > 0, 'Bảng chưa có header: ' + table);
    return sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
  },

  all(table) {
    const sh = this.sheet(table), headers = this.headers(table);
    if (sh.getLastRow() <= 1) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).getValues()
      .filter(r => r.some(v => v !== '' && v !== null))
      .map(r => {
        const o = {};
        headers.forEach((h, i) => o[h] = r[i]);
        return o;
      });
  },

  byId(table, id) {
    const d = MN_SCHEMA.table(table);
    return this.all(table).find(r => String(r[d.pk]) === String(id)) || null;
  },

  validate(table, row, excludeId) {
    const d = MN_SCHEMA.table(table);
    const allowed = d.columns.map(c => c.name);
    Object.keys(row).forEach(k => mnAssert_(allowed.includes(k), 'Cột không có trong schema: ' + table + '.' + k));

    d.columns.forEach(c => {
      const v = row[c.name];
      const empty = v === '' || v === null || v === undefined;
      if (empty && c.default !== undefined) row[c.name] = c.default;
      const value = row[c.name];
      const isEmpty = value === '' || value === null || value === undefined;
      if (c.required) mnAssert_(!isEmpty, 'Thiếu trường bắt buộc: ' + table + '.' + c.name);
      if (isEmpty) return;

      const numeric = typeof value === 'number' && Number.isFinite(value);
      switch (c.type) {
        case 'ID': case 'TEXT': case 'URL':
          mnAssert_(typeof value === 'string', 'Sai kiểu TEXT/ID/URL: ' + table + '.' + c.name);
          break;
        case 'INT':
          mnAssert_(numeric && Number.isInteger(value), 'Sai kiểu INT: ' + table + '.' + c.name);
          break;
        case 'MONEY':
          mnAssert_(numeric && Number.isInteger(value), 'MONEY phải là số nguyên VND: ' + table + '.' + c.name);
          break;
        case 'DECIMAL':
          mnAssert_(numeric, 'Sai kiểu DECIMAL: ' + table + '.' + c.name);
          break;
        case 'BOOL':
          mnAssert_(typeof value === 'boolean', 'Sai kiểu BOOL: ' + table + '.' + c.name);
          break;
        case 'DATE':
          mnAssert_(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
            'DATE phải có dạng YYYY-MM-DD: ' + table + '.' + c.name);
          break;
        case 'TS':
          mnAssert_((value instanceof Date && !isNaN(value.getTime())) ||
            (typeof value === 'string' && !isNaN(Date.parse(value))),
            'TS phải là ISO timestamp hợp lệ: ' + table + '.' + c.name);
          break;
        case 'JSON':
          mnAssert_(typeof value === 'string', 'JSON phải được lưu dưới dạng chuỗi JSON: ' + table + '.' + c.name);
          try { JSON.parse(value); } catch (e) {
            throw new Error('JSON không hợp lệ: ' + table + '.' + c.name);
          }
          break;
      }
      if (c.enum) mnAssert_(c.enum.includes(value),
        'Giá trị không thuộc enum ' + table + '.' + c.name + ': ' + value);
    });

    // Read the current table once for PK and in-table UNIQUE checks. This also
    // keeps all checks in this validation pass on one consistent snapshot.
    const existingRows = this.all(table);
    const pkValue = row[d.pk];
    const duplicatePk = existingRows.some(old =>
      !(excludeId !== undefined && excludeId !== null && String(old[d.pk]) === String(excludeId)) &&
      String(old[d.pk]) === String(pkValue)
    );
    mnAssert_(!duplicatePk, 'Vi phạm PRIMARY KEY ' + table + ': ' + d.pk + '=' + pkValue);

    (d.unique || []).forEach(fields => {
      // SQL-like nullable UNIQUE semantics: a tuple containing any blank value is not constrained.
      if (fields.some(f => row[f] === '' || row[f] === null || row[f] === undefined)) return;
      const duplicate = existingRows.some(old => {
        if (excludeId !== undefined && excludeId !== null && String(old[d.pk]) === String(excludeId)) return false;
        if (fields.some(f => old[f] === '' || old[f] === null || old[f] === undefined)) return false;
        return fields.every(f => String(old[f]) === String(row[f]));
      });
      mnAssert_(!duplicate, 'Vi phạm UNIQUE ' + table + ': ' + fields.join(' + '));
    });

    (d.uniqueActive || []).forEach(rule => {
      if (row[rule.activeColumn] !== rule.activeValue) return;
      const duplicate = this.all(table).some(old => {
        if (excludeId && String(old[d.pk]) === String(excludeId)) return false;
        return old[rule.activeColumn] === rule.activeValue &&
          rule.columns.every(f => String(old[f] ?? '') === String(row[f] ?? ''));
      });
      mnAssert_(!duplicate, 'Vi phạm UNIQUE ACTIVE ' + table + ': ' + rule.columns.join(' + '));
    });

    (d.foreignKeys || []).forEach(fk => {
      const value = row[fk.column];
      if (value === '' || value === null || value === undefined) {
        mnAssert_(fk.nullable, 'Thiếu FK: ' + table + '.' + fk.column);
        return;
      }
      const parentDef = MN_SCHEMA.table(fk.table);
      mnAssert_(this.all(fk.table).some(p => String(p[fk.ref]) === String(value)),
        'FK không tồn tại: ' + table + '.' + fk.column + ' → ' + fk.table + '.' + fk.ref);
      mnAssert_(parentDef.columns.some(c => c.name === fk.ref), 'FK đích không có trong schema.');
    });
    if (typeof d.validate === 'function') d.validate(row, this);
    return true;
  },

  insert(table, input, actorId, requestKey) {
    return mnWithLock_(() => {
      const d = MN_SCHEMA.table(table);
      const idem = requestKey ? this.idempotencyGet_(requestKey) : null;
      if (idem) return idem.result;

      const now = mnNow_(), row = Object.assign({}, input || {});
      row[d.pk] = row[d.pk] || mnId_();
      const cols = d.columns.map(c => c.name);
      if (cols.includes('created_at') && !row.created_at) row.created_at = now;
      if (cols.includes('updated_at')) row.updated_at = now;
      if (cols.includes('created_by') && actorId && !row.created_by) row.created_by = actorId;
      if (cols.includes('updated_by') && actorId) row.updated_by = actorId;

      this.normalizeTextColumns_(table, row);
      this.validate(table, row);
      const headers = this.headers(table);
      mnAssert_(headers.length === cols.length && headers.every((h, i) => h === cols[i]),
        'Header không khớp schema tại ' + table + '. Cần migration, không tự ghi lệch cột.');

      const journalId = this.journalStart_('INSERT', table, row[d.pk], row);
      const targetSheet = this.sheet(table);
      const targetRow = targetSheet.getLastRow() + 1;
      if (targetRow > targetSheet.getMaxRows()) {
        targetSheet.insertRowsAfter(targetSheet.getMaxRows(), targetRow - targetSheet.getMaxRows());
      }
      this.formatTextColumns_(table, targetRow);
      targetSheet.getRange(targetRow, 1, 1, headers.length)
        .setValues([headers.map(h => row[h] === undefined ? '' : row[h])]);
      this.journalFinish_(journalId, 'COMMITTED');

      const result = {success: true, id: row[d.pk], data: row};
      if (requestKey) this.idempotencyPut_(requestKey, result);
      this.audit_(actorId, table, row[d.pk], 'INSERT', null, row);
      return result;
    });
  },

  update(table, id, changes, actorId, reason) {
    return mnWithLock_(() => {
      const d = MN_SCHEMA.table(table);
      mnAssert_(!d.appendOnly, 'Bảng append-only không cho update: ' + table);
      const sh = this.sheet(table), headers = this.headers(table);
      const old = this.byId(table, id);
      mnAssert_(old, 'Không tìm thấy ' + table + ' ID=' + id);
      const next = Object.assign({}, old, changes || {});
      next[d.pk] = old[d.pk];
      if (headers.includes('updated_at')) next.updated_at = mnNow_();
      if (headers.includes('updated_by') && actorId) next.updated_by = actorId;
      this.normalizeTextColumns_(table, next);
      this.validate(table, next, id);

      const values = sh.getRange(2, 1, Math.max(0, sh.getLastRow() - 1), headers.length).getValues();
      const pkIndex = headers.indexOf(d.pk);
      const index = values.findIndex(r => String(r[pkIndex]) === String(id));
      mnAssert_(index >= 0, 'Không xác định được dòng dữ liệu cần cập nhật.');

      const journalId = this.journalStart_('UPDATE', table, id, {before: old, after: next});
      this.formatTextColumns_(table, index + 2);
      sh.getRange(index + 2, 1, 1, headers.length).setValues([headers.map(h => next[h] ?? '')]);
      this.journalFinish_(journalId, 'COMMITTED');
      this.audit_(actorId, table, id, 'UPDATE', old, next, reason);
      return {success: true, id, data: next};
    });
  },

  /**
   * Canonicalize legacy values in schema-declared text columns before validation.
   * Numeric-looking identifiers become strings; Date objects become explicit
   * local-time text rather than causing an otherwise valid repair to fail.
   */
  normalizeTextColumns_(table, row) {
    const d = MN_SCHEMA.table(table);
    d.columns.forEach(column => {
      if (!['ID', 'TEXT', 'URL'].includes(column.type)) return;
      const value = row[column.name];
      if (value === null || value === undefined || value === '') return;
      if (value instanceof Date && !isNaN(value.getTime())) {
        row[column.name] = Utilities.formatDate(
          value, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss"
        );
      } else if (typeof value === 'number' || typeof value === 'boolean') {
        row[column.name] = String(value);
      }
    });
  },

  /**
   * Force identifier/text columns to Plain text before writing values.
   * This prevents Sheets from coercing numeric-looking strings (e.g. phone
   * numbers beginning with 0) into numbers and stripping leading zeroes.
   */
  formatTextColumns_(table, rowNumber) {
    const d = MN_SCHEMA.table(table), sh = this.sheet(table);
    d.columns.forEach((column, index) => {
      if (['ID', 'TEXT', 'URL', 'JSON'].includes(column.type)) {
        sh.getRange(rowNumber, index + 1).setNumberFormat('@');
      }
    });
  },

  /** Infrastructure tables are append/update controlled internally. */
  infra(name) {
    const sh = mnDb_().getSheetByName(name);
    mnAssert_(sh, 'Thiếu infrastructure tab: ' + name);
    return sh;
  },

  journalStart_(operation, table, entityId, payload) {
    const sh = this.infra(MN.INFRA.TX_JOURNAL), id = mnId_();
    sh.appendRow([id, operation, table, String(entityId), 'PREPARED',
      JSON.stringify(payload), mnNow_(), '']);
    return id;
  },

  journalFinish_(id, status) {
    const sh = this.infra(MN.INFRA.TX_JOURNAL);
    const rows = sh.getRange(2, 1, Math.max(0, sh.getLastRow() - 1), 8).getValues();
    const i = rows.findIndex(r => String(r[0]) === String(id));
    mnAssert_(i >= 0, 'Không tìm thấy transaction journal: ' + id);
    sh.getRange(i + 2, 5).setValue(status);
    sh.getRange(i + 2, 8).setValue(mnNow_());
  },

  idempotencyGet_(key) {
    const sh = this.infra(MN.INFRA.IDEMPOTENCY);
    if (sh.getLastRow() <= 1) return null;
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
    const r = rows.find(x => String(x[0]) === String(key));
    return r ? {success: true, replayed: true, result: JSON.parse(r[2])} : null;
  },

  idempotencyPut_(key, result) {
    this.infra(MN.INFRA.IDEMPOTENCY).appendRow([key, 'DONE', JSON.stringify(result), mnNow_()]);
  },

  audit_(actorId, entityType, entityId, action, before, after, reason) {
    if (!MN_SCHEMA._tables.AuditLogs) return;
    const d = MN_SCHEMA.table('AuditLogs'), sh = this.sheet('AuditLogs');
    const row = {
      audit_log_id: mnId_(), actor_user_id: actorId || '',
      module_code: d.module, entity_type: entityType, entity_id: String(entityId),
      action_code: action, before_json: before ? JSON.stringify(before) : '',
      after_json: after ? JSON.stringify(after) : '',
      occurred_at: mnNow_(), reason: reason || ''
    };
    const headers = this.headers('AuditLogs');
    const targetRow = sh.getLastRow() + 1;
    if (targetRow > sh.getMaxRows()) {
      sh.insertRowsAfter(sh.getMaxRows(), targetRow - sh.getMaxRows());
    }
    // Audit log identifiers and codes must be Plain text before writing.
    d.columns.forEach((column, index) => {
      if (['ID','TEXT','URL','JSON'].includes(column.type)) {
        sh.getRange(targetRow, index + 1).setNumberFormat('@');
      }
    });
    sh.getRange(targetRow, 1, 1, headers.length)
      .setValues([headers.map(h => row[h] ?? '')]);
  }
};



/* ================= SOURCE: gas/db/03_Migrations.gs ================= */

/**
 * Layer 3: safe, additive migrations.
 * Never rename/drop/reorder a deployed column automatically.
 * Destructive changes require a separate reviewed migration and backup.
 */
const MN_MIGRATIONS = [
  {
    id: '20261203_001_platform_infrastructure',
    version: '1.0.0',
    description: 'Create migration, idempotency, transaction journal and registry tabs',
    up: function() {
      const defs = [
        [MN.INFRA.MIGRATIONS, ['migration_id','version','description','applied_at','checksum']],
        [MN.INFRA.IDEMPOTENCY, ['request_key','status','result_json','created_at']],
        [MN.INFRA.TX_JOURNAL, ['journal_id','operation','table_name','entity_id','status','payload_json','started_at','finished_at']],
        [MN.INFRA.SCHEMA_REGISTRY, ['table_name','module_code','module_version','schema_json','registered_at']]
      ];
      defs.forEach(([name, headers]) => {
        let sh = mnDb_().getSheetByName(name);
        if (!sh) sh = mnDb_().insertSheet(name);
        if (sh.getLastRow() === 0) sh.getRange(1,1,1,headers.length).setValues([headers]);
        else {
          const existing = sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
          mnAssert_(headers.every((h,i) => existing[i] === h),
            'Cấu trúc infrastructure tab đã khác dự kiến: ' + name);
        }
        sh.setFrozenRows(1);
        sh.hideSheet();
      });
    }
  }
];

function mnRunMigrations() {
  mnRegisterAllSchemas();
  return mnWithLock_(() => {
    const ss = mnDb_();
    let ledger = ss.getSheetByName(MN.INFRA.MIGRATIONS);
    if (!ledger) {
      ledger = ss.insertSheet(MN.INFRA.MIGRATIONS);
      ledger.appendRow(['migration_id','version','description','applied_at','checksum']);
    }
    const applied = ledger.getLastRow() > 1
      ? ledger.getRange(2,1,ledger.getLastRow()-1,5).getValues().map(r => String(r[0]))
      : [];
    const done = [];
    MN_MIGRATIONS.forEach(m => {
      if (applied.includes(m.id)) return;
      m.up();
      const checksum = Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        m.id + '|' + m.version + '|' + m.description
      ).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
      ledger.appendRow([m.id,m.version,m.description,mnNow_(),checksum]);
      done.push(m.id);
    });
    PropertiesService.getScriptProperties().setProperty(
      MN.PROPERTY_SCHEMA_VERSION, MN.PLATFORM_VERSION
    );
    return {success:true, applied:done, currentVersion:MN.PLATFORM_VERSION};
  });
}

/**
 * Additive schema migration helper.
 * Adds only missing columns at the far right; does not reorder or delete.
 * Existing data is preserved. Review the resulting schema before use.
 */
function mnAdditiveColumns(tableName, newColumns) {
  return mnWithLock_(() => {
    const d = MN_SCHEMA.table(tableName);
    const sh = mnDb_().getSheetByName(tableName);
    mnAssert_(sh, 'Không tìm thấy tab ' + tableName);
    const existing = sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
    const missing = newColumns.filter(c => !existing.includes(c.name));
    if (!missing.length) return {success:true, added:[]};
    const expected = d.columns.map(c => c.name);
    const proposed = existing.concat(missing.map(c => c.name));
    mnAssert_(expected.every((c,i) => proposed[i] === c),
      'Schema mới không tương thích thứ tự cột hiện tại. Cần migration chuyên biệt.');
    sh.getRange(1,existing.length+1,1,missing.length)
      .setValues([missing.map(c => c.name)]);
    return {success:true, added:missing.map(c => c.name)};
  });
}


/**
 * Persist registered schema metadata for inspection and migration review.
 * Call only after all schema module files have loaded/registered.
 */
function mnPersistSchemaRegistry() {
  return mnWithLock_(() => {
    const sh = mnDb_().getSheetByName(MN.INFRA.SCHEMA_REGISTRY);
    mnAssert_(sh, 'Chạy mnRunMigrations() trước.');
    const existing = sh.getLastRow() > 1
      ? sh.getRange(2,1,sh.getLastRow()-1,5).getValues()
      : [];
    const byName = {};
    existing.forEach((r,i) => byName[String(r[0])] = i + 2);

    MN_SCHEMA.names().forEach(tableName => {
      const d = MN_SCHEMA.table(tableName);
      const row = [
        tableName, d.module, MN_SCHEMA._modules[d.module].version,
        JSON.stringify(d), mnNow_()
      ];
      if (byName[tableName]) {
        // Keep history of prior schema versions by appending, not overwriting.
        sh.appendRow(row);
      } else {
        sh.appendRow(row);
      }
    });
    return {success:true, registeredTables:MN_SCHEMA.names().length};
  });
}



/* ================= SOURCE: gas/db/schema/00_Platform.gs ================= */

/**
 * MN_PPTANSAIGON – Platform schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.1
 * Additive schema module; do not rename deployed fields in place.
 */
const MN_SCHEMA_PLATFORM = {
  Users: {
    pk: 'user_id',
    columns: [
      C('user_id','ID',true), C('username','TEXT',true), C('phone','TEXT',false),
      C('email','TEXT',false), C('password_hash','TEXT',true), C('password_salt','TEXT',false),
      C('user_type','TEXT',true,{enum:['ADMIN','STAFF','CUSTOMER']}),
      C('full_name','TEXT',true), C('avatar_url','URL',false),
      C('phone_verified_at','TS',false), C('email_verified_at','TS',false),
      C('last_login_at','TS',false),
      C('status','TEXT',true,{enum:['PENDING','ACTIVE','LOCKED','DISABLED']}),
      C('created_at','TS',true), C('created_by','ID',false),
      C('updated_at','TS',true), C('updated_by','ID',false)
    ],
    unique:[UK('username')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  Roles: {
    pk:'role_id',
    columns:[
      C('role_id','ID',true),C('role_code','TEXT',true),C('role_name','TEXT',true),
      C('description','TEXT',false),C('is_system_role','BOOL',true),
      C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('role_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  Permissions: {
    pk:'permission_id',
    columns:[
      C('permission_id','ID',true),C('permission_code','TEXT',true),
      C('module_code','TEXT',true),C('action_code','TEXT',true),
      C('description','TEXT',false),
      C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('permission_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  UserRoles: {
    pk:'user_role_id',
    columns:[
      C('user_role_id','ID',true),C('user_id','ID',true),C('role_id','ID',true),
      C('assigned_at','TS',true),C('assigned_by','ID',false),
      C('revoked_at','TS',false),C('revoked_by','ID',false),
      C('status','TEXT',true,{enum:['ACTIVE','REVOKED']})
    ],
    foreignKeys:[
      FK('user_id','Users','user_id'),FK('role_id','Roles','role_id'),
      FK('assigned_by','Users','user_id',true),FK('revoked_by','Users','user_id',true)
    ],
    uniqueActive:[{columns:['user_id','role_id'],activeColumn:'status',activeValue:'ACTIVE'}]
  },
  RolePermissions: {
    pk:'role_permission_id',
    columns:[
      C('role_permission_id','ID',true),C('role_id','ID',true),C('permission_id','ID',true),
      C('granted_at','TS',true),C('granted_by','ID',false),
      C('status','TEXT',true,{enum:['ACTIVE','REVOKED']})
    ],
    foreignKeys:[
      FK('role_id','Roles','role_id'),FK('permission_id','Permissions','permission_id'),
      FK('granted_by','Users','user_id',true)
    ],
    uniqueActive:[{columns:['role_id','permission_id'],activeColumn:'status',activeValue:'ACTIVE'}]
  },
  SystemSettings: {
    pk:'setting_id',
    columns:[
      C('setting_id','ID',true),C('setting_key','TEXT',true),C('setting_value','JSON',true),
      C('setting_group','TEXT',true),C('description','TEXT',false),
      C('updated_by','ID',false),C('updated_at','TS',true),C('version','INT',true)
    ],
    unique:[UK('setting_key')],
    foreignKeys:[FK('updated_by','Users','user_id',true)]
  }
};
function mnRegisterPlatformSchema_(){ MN_SCHEMA.registerModule('PLATFORM','1.0.0',MN_SCHEMA_PLATFORM); }



/* ================= SOURCE: gas/db/schema/01_CRM.gs ================= */

/**
 * MN_PPTANSAIGON – CRM schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.2
 */
const MN_SCHEMA_CRM = {
  Customers: {
    pk:'customer_id',
    columns:[
      C('customer_id','ID',true),C('customer_code','TEXT',true),C('customer_name','TEXT',true),
      C('customer_type','TEXT',true,{enum:['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER']}),
      C('user_id','ID',false),C('tax_code','TEXT',false),C('company_name','TEXT',false),
      C('default_address_id','ID',false),C('customer_source','TEXT',true,{enum:['WEBSITE','SALES','ADMIN','IMPORT']}),
      C('tier_code','TEXT',false),C('tier_approved_at','TS',false),
      C('total_eligible_purchase','MONEY',true,{default:0}),
      C('status','TEXT',true,{enum:['ACTIVE','INACTIVE','BLOCKED']}),
      C('notes','TEXT',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('customer_code')],
    foreignKeys:[
      FK('user_id','Users','user_id',true),
      FK('default_address_id','CustomerAddresses','address_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ],
    validate:function(row,db){
      if(!row.default_address_id) return;
      const a=db.byId('CustomerAddresses',row.default_address_id);
      mnAssert_(a && String(a.customer_id)===String(row.customer_id),
        'Địa chỉ mặc định phải thuộc đúng hồ sơ khách hàng.');
    }
  },
  CustomerContacts: {
    pk:'contact_id',
    columns:[
      C('contact_id','ID',true),C('customer_id','ID',true),C('contact_name','TEXT',true),
      C('phone','TEXT',true),C('email','TEXT',false),C('contact_role','TEXT',false),
      C('is_primary','BOOL',true),C('verified_at','TS',false),
      C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  CustomerAddresses: {
    pk:'address_id',
    columns:[
      C('address_id','ID',true),C('customer_id','ID',true),C('recipient_name','TEXT',true),
      C('recipient_phone','TEXT',true),C('province','TEXT',true),C('district','TEXT',false),
      C('ward','TEXT',false),C('address_line','TEXT',true),C('latitude','DECIMAL',false),
      C('longitude','DECIMAL',false),C('access_instructions','TEXT',false),
      C('truck_access','BOOL',false),C('parking_notes','TEXT',false),
      C('delivery_time_note','TEXT',false),C('fragile_handling_note','TEXT',false),
      C('is_default','BOOL',true),C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  SalesAssignments: {
    pk:'assignment_id',
    columns:[
      C('assignment_id','ID',true),C('customer_id','ID',true),C('sales_user_id','ID',true),
      C('assigned_at','TS',true),C('assigned_by','ID',false),C('ended_at','TS',false),
      C('ended_by','ID',false),C('reason','TEXT',true),C('is_current','BOOL',true)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),FK('sales_user_id','Users','user_id'),
      FK('assigned_by','Users','user_id',true),FK('ended_by','Users','user_id',true)
    ],
    uniqueActive:[{columns:['customer_id'],activeColumn:'is_current',activeValue:true}]
  },
  CustomerTierRules: {
    pk:'tier_rule_id',
    columns:[
      C('tier_rule_id','ID',true),C('tier_code','TEXT',true),C('tier_name','TEXT',true),
      C('min_purchase_amount','MONEY',true),C('evaluation_period','TEXT',true),
      C('benefits_json','JSON',false),C('retention_rules_json','JSON',false),
      C('downgrade_rules_json','JSON',false),C('valid_from','TS',true),
      C('valid_to','TS',false),C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  }
};
function mnRegisterCrmSchema_(){ MN_SCHEMA.registerModule('CRM','1.0.0',MN_SCHEMA_CRM); }



/* ================= SOURCE: gas/db/schema/02_Catalog.gs ================= */

/**
 * MN_PPTANSAIGON – Catalog, pricing, tax and delivery-fee schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.3
 * VAT and delivery policies remain admin-configurable; no hard-coded tax/fee rates.
 */
const MN_SCHEMA_CATALOG = {
  Categories: {
    pk:'category_id',
    columns:[
      C('category_id','ID',true),C('category_code','TEXT',true),C('category_name','TEXT',true),
      C('parent_category_id','ID',false),C('description','TEXT',false),
      C('sort_order','INT',true),C('image_url','URL',false),
      C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('category_code')],
    foreignKeys:[
      FK('parent_category_id','Categories','category_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  Units: {
    pk:'unit_id',
    columns:[
      C('unit_id','ID',true),C('unit_code','TEXT',true),C('unit_name','TEXT',true),
      C('description','TEXT',false),C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('unit_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  Products: {
    pk:'product_id',
    columns:[
      C('product_id','ID',true),C('sku','TEXT',true),C('barcode','TEXT',false),
      C('product_name','TEXT',true),C('category_id','ID',true),C('unit_id','ID',true),
      C('brand','TEXT',false),C('material','TEXT',false),C('volume_ml','DECIMAL',false),
      C('length_mm','DECIMAL',false),C('width_mm','DECIMAL',false),C('height_mm','DECIMAL',false),
      C('weight_gram','DECIMAL',false),C('carton_quantity','DECIMAL',false),
      C('carton_weight_kg','DECIMAL',false),C('description','TEXT',false),
      C('specifications_json','JSON',false),C('main_image_url','URL',false),
      C('gallery_json','JSON',false),C('is_featured','BOOL',true),
      C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('sku')],
    foreignKeys:[
      FK('category_id','Categories','category_id'),FK('unit_id','Units','unit_id'),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  PriceLists: {
    pk:'price_list_id',
    columns:[
      C('price_list_id','ID',true),C('price_list_code','TEXT',true),
      C('price_list_name','TEXT',true),C('customer_type','TEXT',false),
      C('currency','TEXT',true,{default:'VND'}),C('valid_from','TS',true),
      C('valid_to','TS',false),C('priority','INT',true),C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('price_list_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  PriceListItems: {
    pk:'price_item_id',
    columns:[
      C('price_item_id','ID',true),C('price_list_id','ID',true),
      C('product_id','ID',true),C('unit_id','ID',true),C('unit_price','MONEY',true),
      C('min_quantity','DECIMAL',false),C('max_quantity','DECIMAL',false),
      C('valid_from','TS',false),C('valid_to','TS',false),C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[
      FK('price_list_id','PriceLists','price_list_id'),
      FK('product_id','Products','product_id'),FK('unit_id','Units','unit_id'),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ],
    validate:function(row){
      if(row.min_quantity!=='' && row.min_quantity!==null && row.min_quantity!==undefined &&
         row.max_quantity!=='' && row.max_quantity!==null && row.max_quantity!==undefined)
        mnAssert_(row.min_quantity<=row.max_quantity,'min_quantity không được lớn hơn max_quantity.');
      if(row.valid_from && row.valid_to)
        mnAssert_(Date.parse(row.valid_from)<=Date.parse(row.valid_to),'Khoảng hiệu lực giá không hợp lệ.');
    }
  },
  TaxRules: {
    pk:'tax_rule_id',
    columns:[
      C('tax_rule_id','ID',true),C('rule_name','TEXT',true),C('customer_type','TEXT',false),
      C('product_id','ID',false),C('tax_rate','DECIMAL',true),C('tax_included','BOOL',true),
      C('priority','INT',true),C('valid_from','TS',true),C('valid_to','TS',false),
      C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[
      FK('product_id','Products','product_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.tax_rate>=0,'tax_rate không được âm.');
      if(row.valid_to) mnAssert_(Date.parse(row.valid_from)<=Date.parse(row.valid_to),'Khoảng hiệu lực VAT không hợp lệ.');
      mnAssert_(!!row.customer_type || !!row.product_id,
        'TaxRules phải áp dụng theo customer_type hoặc product_id (hoặc cả hai).');
    }
  },
  DeliveryFeeRules: {
    pk:'fee_rule_id',
    columns:[
      C('fee_rule_id','ID',true),C('rule_name','TEXT',true),C('delivery_type','TEXT',true),
      C('zone_code','TEXT',false),C('min_distance_km','DECIMAL',false),
      C('max_distance_km','DECIMAL',false),C('base_fee','MONEY',true),
      C('fee_per_km','MONEY',false),C('min_fee','MONEY',false),
      C('free_shipping_threshold','MONEY',false),C('surcharge_json','JSON',false),
      C('priority','INT',true),C('valid_from','TS',true),C('valid_to','TS',false),
      C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)],
    validate:function(row){
      if(row.min_distance_km!=='' && row.min_distance_km!==null && row.min_distance_km!==undefined &&
         row.max_distance_km!=='' && row.max_distance_km!==null && row.max_distance_km!==undefined)
        mnAssert_(row.min_distance_km<=row.max_distance_km,'Khoảng cách tối thiểu không được lớn hơn tối đa.');
      if(row.valid_to) mnAssert_(Date.parse(row.valid_from)<=Date.parse(row.valid_to),'Khoảng hiệu lực phí giao không hợp lệ.');
    }
  }
};
function mnRegisterCatalogSchema_(){ MN_SCHEMA.registerModule('CATALOG','1.0.0',MN_SCHEMA_CATALOG); }



/* ================= SOURCE: gas/db/schema/03_SalesOrders.gs ================= */

/**
 * MN_PPTANSAIGON – Internal sales order schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.4
 * Order snapshots preserve the price, tax, delivery and recipient terms at order time.
 */
const MN_SCHEMA_SALES_ORDERS = {
  SalesOrders: {
    pk:'sales_order_id',
    columns:[
      C('sales_order_id','ID',true),C('order_code','TEXT',true),
      C('customer_id','ID',true),C('sales_user_id','ID',false),
      C('created_by','ID',true),C('address_id','ID',false),
      C('order_source','TEXT',true,{enum:['WEBSITE','SALES','NPP_DIRECT','INTERNAL']}),
      C('order_date','TS',true),C('requested_delivery_at','TS',false),C('confirmed_at','TS',false),
      C('recipient_snapshot_json','JSON',true),C('pricing_snapshot_json','JSON',true),
      C('tax_snapshot_json','JSON',true),C('delivery_fee_snapshot_json','JSON',false),
      C('subtotal','MONEY',true),C('discount_amount','MONEY',true),C('tax_amount','MONEY',true),
      C('delivery_fee','MONEY',true),C('grand_total','MONEY',true),C('paid_amount_cache','MONEY',true),
      C('payment_status','TEXT',true),C('fulfillment_status','TEXT',true),C('delivery_status','TEXT',true),
      C('customer_note','TEXT',false),C('internal_note','TEXT',false),
      C('cancelled_at','TS',false),C('cancelled_by','ID',false),C('cancel_reason','TEXT',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('order_code')],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),FK('sales_user_id','Users','user_id',true),
      FK('created_by','Users','user_id'),FK('address_id','CustomerAddresses','address_id',true),
      FK('cancelled_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ],
    validate:function(row,db){
      ['subtotal','discount_amount','tax_amount','delivery_fee','grand_total','paid_amount_cache'].forEach(k=>{
        mnAssert_(row[k]>=0,'Giá trị tiền không được âm: SalesOrders.'+k);
      });
      const addr=row.address_id ? db.byId('CustomerAddresses',row.address_id) : null;
      if(row.address_id) mnAssert_(addr && String(addr.customer_id)===String(row.customer_id),
        'Địa chỉ giao hàng phải thuộc đúng khách hàng.');
    }
  },
  SalesOrderItems: {
    pk:'order_item_id',
    columns:[
      C('order_item_id','ID',true),C('sales_order_id','ID',true),
      C('product_id','ID',false),C('sku_snapshot','TEXT',true),
      C('product_name_snapshot','TEXT',true),C('unit_id','ID',false),C('unit_snapshot','TEXT',true),
      C('quantity_ordered','DECIMAL',true),C('quantity_confirmed','DECIMAL',true),
      C('quantity_delivered','DECIMAL',true),C('quantity_returned','DECIMAL',true),
      C('unit_price','MONEY',true),C('discount_amount','MONEY',true),
      C('tax_rate','DECIMAL',true),C('tax_amount','MONEY',true),C('line_total','MONEY',true),
      C('kv_reference_sku','TEXT',false),C('line_status','TEXT',true)
    ],
    foreignKeys:[
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('product_id','Products','product_id',true),FK('unit_id','Units','unit_id',true)
    ],
    validate:function(row){
      ['quantity_ordered','quantity_confirmed','quantity_delivered','quantity_returned'].forEach(k=>{
        mnAssert_(row[k]>=0,'Số lượng không được âm: SalesOrderItems.'+k);
      });
      mnAssert_(row.quantity_delivered<=row.quantity_confirmed,
        'Số lượng giao không được vượt số lượng đã xác nhận.');
      mnAssert_(row.quantity_returned<=row.quantity_delivered,
        'Số lượng trả không được vượt số lượng đã giao.');
      ['unit_price','discount_amount','tax_amount','line_total'].forEach(k=>{
        mnAssert_(row[k]>=0,'Giá trị tiền không được âm: SalesOrderItems.'+k);
      });
    }
  },
  SalesOrderEvents: {
    pk:'order_event_id',
    appendOnly:true,
    columns:[
      C('order_event_id','ID',true),C('sales_order_id','ID',true),
      C('event_type','TEXT',true),C('old_value_json','JSON',false),
      C('new_value_json','JSON',false),C('event_at','TS',true),
      C('event_by','ID',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('event_by','Users','user_id',true)
    ]
  }
};
function mnRegisterSalesOrdersSchema_(){ MN_SCHEMA.registerModule('SALES_ORDERS','1.0.0',MN_SCHEMA_SALES_ORDERS); }



/* ================= SOURCE: gas/db/schema/04_KiotViet.gs ================= */

/**
 * MN_PPTANSAIGON – KiotViet source archive and review schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.5
 * Import is one-way. Source values are preserved; internal CRM/pricing/debt are not overwritten.
 */
const MN_SCHEMA_KIOTVIET = {
  KVImportBatches: {
    pk:'import_batch_id',
    columns:[
      C('import_batch_id','ID',true),C('source_system','TEXT',true,{default:'KIOTVIET'}),
      C('source_branch_code','TEXT',false),C('source_scope_code','TEXT',true,{default:'MN_PPTANSAIGON'}),
      C('import_method','TEXT',true,{enum:['API','FILE','MANUAL']}),
      C('started_at','TS',true),C('completed_at','TS',false),C('source_timezone','TEXT',false),
      C('total_records','INT',true),C('success_count','INT',true),C('unchanged_count','INT',true),
      C('changed_count','INT',true),C('error_count','INT',true),
      C('batch_status','TEXT',true),C('error_details_json','JSON',false),
      C('initiated_by','ID',false)
    ],
    foreignKeys:[FK('initiated_by','Users','user_id',true)],
    validate:function(row){
      mnAssert_(row.source_scope_code==='MN_PPTANSAIGON','Chỉ được import scope MN_PPTANSAIGON.');
      ['total_records','success_count','unchanged_count','changed_count','error_count'].forEach(k=>{
        mnAssert_(row[k]>=0,'Bộ đếm import không được âm: '+k);
      });
    }
  },
  KVSourceFiles: {
    pk:'source_file_id',
    columns:[
      C('source_file_id','ID',true),C('import_batch_id','ID',true),
      C('source_file_name','TEXT',true),
      C('file_format','TEXT',true,{enum:['XLSX','CSV','JSON','API_PAYLOAD']}),
      C('storage_provider','TEXT',false),C('storage_file_id','TEXT',false),
      C('file_url','URL',false),C('file_size_bytes','INT',false),
      C('file_hash_sha256','TEXT',true),C('source_sheet_name','TEXT',false),
      C('header_row_number','INT',false),C('first_data_row_number','INT',false),
      C('last_data_row_number','INT',false),C('row_count','INT',true),
      C('captured_at','TS',true),C('captured_by','ID',false)
    ],
    foreignKeys:[
      FK('import_batch_id','KVImportBatches','import_batch_id'),
      FK('captured_by','Users','user_id',true)
    ]
  },
  KVSourceOrders: {
    pk:'kv_order_id',
    columns:[
      C('kv_order_id','ID',true),C('source_system','TEXT',true),
      C('source_scope_code','TEXT',true),C('source_order_id','TEXT',true),
      C('source_order_code','TEXT',false),C('current_version_id','ID',false),
      C('source_created_at','TS',false),C('source_updated_at','TS',false),
      C('source_status','TEXT',false),C('source_customer_id','TEXT',false),
      C('source_customer_name','TEXT',false),C('source_total_amount','MONEY',false),
      C('source_paid_amount','MONEY',false),C('current_payload_json','JSON',true),
      C('current_payload_hash','TEXT',true),C('first_imported_at','TS',true),
      C('last_imported_at','TS',true),C('last_seen_batch_id','ID',false),
      C('source_file_id','ID',false),C('source_row_number','INT',false)
    ],
    unique:[UK('source_system','source_scope_code','source_order_id')],
    foreignKeys:[
      FK('current_version_id','KVSourceOrderVersions','version_id',true),
      FK('last_seen_batch_id','KVImportBatches','import_batch_id',true),
      FK('source_file_id','KVSourceFiles','source_file_id',true)
    ],
    validate:function(row,db){
      mnAssert_(row.source_scope_code==='MN_PPTANSAIGON','Chỉ được lưu đơn thuộc scope MN_PPTANSAIGON.');
      if(row.current_version_id){
        const v=db.byId('KVSourceOrderVersions',row.current_version_id);
        mnAssert_(v && String(v.kv_order_id)===String(row.kv_order_id),
          'current_version_id phải thuộc đúng KVSourceOrders record.');
      }
    }
  },
  KVSourceItems: {
    pk:'kv_item_id',
    columns:[
      C('kv_item_id','ID',true),C('kv_order_id','ID',true),C('source_item_id','TEXT',true),
      C('source_line_id_raw','TEXT',false),
      C('identity_method','TEXT',true,{enum:['SOURCE_ID','FINGERPRINT','MANUAL_MATCH']}),
      C('identity_confidence','DECIMAL',false),C('source_product_id','TEXT',false),
      C('source_sku','TEXT',false),C('source_product_name','TEXT',false),
      C('source_quantity','DECIMAL',true),C('source_unit','TEXT',false),
      C('source_unit_price','DECIMAL',false),C('source_sell_price','DECIMAL',false),
      C('source_line_total','MONEY',false),C('raw_item_json','JSON',true),
      C('payload_hash','TEXT',true),C('source_file_id','ID',false),
      C('source_row_number','INT',false),C('order_line_uid','ID',true)
    ],
    unique:[UK('kv_order_id','source_item_id'),UK('order_line_uid')],
    foreignKeys:[
      FK('kv_order_id','KVSourceOrders','kv_order_id'),
      FK('source_file_id','KVSourceFiles','source_file_id',true)
    ]
  },
  KVSourceOrderVersions: {
    pk:'version_id',
    appendOnly:true,
    columns:[
      C('version_id','ID',true),C('kv_order_id','ID',true),C('version_number','INT',true),
      C('payload_json','JSON',true),C('payload_hash','TEXT',true),C('captured_at','TS',true),
      C('change_type','TEXT',true,{enum:['FIRST_IMPORT','UPDATE']}),
      C('import_batch_id','ID',true),C('source_file_id','ID',false),C('captured_by','ID',false)
    ],
    unique:[UK('kv_order_id','version_number')],
    foreignKeys:[
      FK('kv_order_id','KVSourceOrders','kv_order_id'),
      FK('import_batch_id','KVImportBatches','import_batch_id'),
      FK('source_file_id','KVSourceFiles','source_file_id',true),
      FK('captured_by','Users','user_id',true)
    ]
  },
  KVSourceItemVersions: {
    pk:'item_version_id',
    appendOnly:true,
    columns:[
      C('item_version_id','ID',true),C('kv_item_id','ID',true),C('version_number','INT',true),
      C('payload_json','JSON',true),C('payload_hash','TEXT',true),C('captured_at','TS',true),
      C('change_type','TEXT',true,{enum:['FIRST_IMPORT','UPDATE']}),
      C('import_batch_id','ID',true),C('source_file_id','ID',false)
    ],
    unique:[UK('kv_item_id','version_number')],
    foreignKeys:[
      FK('kv_item_id','KVSourceItems','kv_item_id'),
      FK('import_batch_id','KVImportBatches','import_batch_id'),
      FK('source_file_id','KVSourceFiles','source_file_id',true)
    ]
  },
  KVSourceCustomers: {
    pk:'kv_customer_id',
    columns:[
      C('kv_customer_id','ID',true),C('source_system','TEXT',true,{default:'KIOTVIET'}),
      C('source_scope_code','TEXT',true,{default:'MN_PPTANSAIGON'}),
      C('source_customer_id','TEXT',false),C('source_customer_code','TEXT',true),
      C('source_customer_type','TEXT',false),C('source_created_branch','TEXT',false),
      C('source_customer_name','TEXT',true),C('source_phone','TEXT',false),
      C('source_address','TEXT',false),C('source_delivery_area','TEXT',false),
      C('source_ward','TEXT',false),C('source_birth_date','TEXT',false),
      C('source_gender','TEXT',false),C('source_email','TEXT',false),
      C('source_facebook','TEXT',false),C('source_customer_group','TEXT',false),
      C('source_note','TEXT',false),C('source_invoice_data_json','JSON',false),
      C('source_assigned_staff_name','TEXT',false),C('source_creator_name','TEXT',false),
      C('source_created_at_raw','TEXT',false),C('source_last_transaction_at_raw','TEXT',false),
      C('source_current_receivable','MONEY',false),C('source_total_sales','MONEY',false),
      C('source_net_sales_after_returns','MONEY',false),C('source_status','TEXT',false),
      C('current_payload_json','JSON',true),C('current_payload_hash','TEXT',true),
      C('current_version_id','ID',false),C('first_imported_at','TS',true),
      C('last_imported_at','TS',true),C('last_seen_batch_id','ID',false),
      C('source_file_id','ID',false),C('source_row_number','INT',false)
    ],
    unique:[UK('source_system','source_scope_code','source_customer_code')],
    foreignKeys:[
      FK('current_version_id','KVSourceCustomerVersions','version_id',true),
      FK('last_seen_batch_id','KVImportBatches','import_batch_id',true),
      FK('source_file_id','KVSourceFiles','source_file_id',true)
    ],
    validate:function(row,db){
      mnAssert_(row.source_scope_code==='MN_PPTANSAIGON','Chỉ được lưu khách thuộc scope MN_PPTANSAIGON.');
      if(row.source_created_branch)
        mnAssert_(row.source_created_branch==='MN_PPTANSAIGON',
          'Chi nhánh tạo của khách nguồn không thuộc MN_PPTANSAIGON.');
      if(row.current_version_id){
        const v=db.byId('KVSourceCustomerVersions',row.current_version_id);
        mnAssert_(v && String(v.kv_customer_id)===String(row.kv_customer_id),
          'current_version_id phải thuộc đúng KVSourceCustomers record.');
      }
    }
  },
  KVSourceCustomerVersions: {
    pk:'version_id',
    appendOnly:true,
    columns:[
      C('version_id','ID',true),C('kv_customer_id','ID',true),
      C('version_number','INT',true),C('payload_json','JSON',true),
      C('payload_hash','TEXT',true),C('captured_at','TS',true),
      C('change_type','TEXT',true,{enum:['FIRST_IMPORT','UPDATE']}),
      C('import_batch_id','ID',true),C('source_file_id','ID',false),
      C('captured_by','ID',false)
    ],
    unique:[UK('kv_customer_id','version_number')],
    foreignKeys:[
      FK('kv_customer_id','KVSourceCustomers','kv_customer_id'),
      FK('import_batch_id','KVImportBatches','import_batch_id'),
      FK('source_file_id','KVSourceFiles','source_file_id',true),
      FK('captured_by','Users','user_id',true)
    ]
  },
  KVCustomerLinks: {
    pk:'customer_link_id',
    columns:[
      C('customer_link_id','ID',true),C('kv_customer_id','ID',true),
      C('customer_id','ID',true),C('link_status','TEXT',true,{enum:['PENDING','APPROVED','REJECTED','REVOKED']}),
      C('match_method','TEXT',true,{enum:['MANUAL','PHONE','TAX_CODE','NAME_ADDRESS','OTHER']}),
      C('match_confidence','DECIMAL',false),C('review_note','TEXT',false),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('revoked_at','TS',false),C('revoked_by','ID',false)
    ],
    foreignKeys:[
      FK('kv_customer_id','KVSourceCustomers','kv_customer_id'),
      FK('customer_id','Customers','customer_id'),
      FK('reviewed_by','Users','user_id',true),
      FK('created_by','Users','user_id',true),
      FK('revoked_by','Users','user_id',true)
    ],
    uniqueActive:[{columns:['kv_customer_id'],activeColumn:'link_status',activeValue:'APPROVED'}],
    validate:function(row,db){
      if(row.match_confidence!=='' && row.match_confidence!==null && row.match_confidence!==undefined)
        mnAssert_(row.match_confidence>=0 && row.match_confidence<=1,'match_confidence phải trong khoảng 0–1.');
      if(row.link_status==='APPROVED')
        mnAssert_(!!row.reviewed_by && !!row.reviewed_at,'Liên kết được duyệt phải có người duyệt và thời điểm duyệt.');
    }
  },
  KVFieldMappings: {
    pk:'field_mapping_id',
    columns:[
      C('field_mapping_id','ID',true),C('source_system','TEXT',true),
      C('source_scope_code','TEXT',true),C('source_header_exact','TEXT',true),
      C('source_column_position','INT',true),C('target_field','TEXT',true),
      C('target_data_type','TEXT',true),C('created_by','ID',false),
      C('updated_by','ID',false),C('transform_rule','TEXT',false),
      C('validation_rule','TEXT',false),C('is_required','BOOL',true),
      C('valid_from','TS',true),C('valid_to','TS',false),
      C('mapping_status','TEXT',true,{enum:['DRAFT','VERIFIED','RETIRED']})
    ],
    foreignKeys:[
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  KVNoteReviews: {
    pk:'note_review_id',
    columns:[
      C('note_review_id','ID',true),C('kv_order_id','ID',true),C('kv_item_id','ID',false),
      C('note_scope','TEXT',true,{enum:['ORDER_NOTE','ITEM_NOTE']}),
      C('raw_note_text','TEXT',true),C('suggested_category','TEXT',false),
      C('suggested_entities_json','JSON',false),C('classifier_version','TEXT',false),
      C('confidence_score','DECIMAL',false),
      C('review_status','TEXT',true,{enum:['PENDING','APPROVED','REJECTED','NEEDS_CLARIFICATION']}),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),C('review_note','TEXT',false),
      C('approved_action_json','JSON',false),C('applied_at','TS',false),
      C('applied_reference_type','TEXT',false),C('applied_reference_id','TEXT',false),
      C('supersedes_review_id','ID',false)
    ],
    foreignKeys:[
      FK('kv_order_id','KVSourceOrders','kv_order_id'),
      FK('kv_item_id','KVSourceItems','kv_item_id',true),
      FK('reviewed_by','Users','user_id',true),
      FK('supersedes_review_id','KVNoteReviews','note_review_id',true)
    ],
    validate:function(row){
      if(row.note_scope==='ORDER_NOTE') mnAssert_(!row.kv_item_id,'ORDER_NOTE không được gắn kv_item_id.');
      if(row.note_scope==='ITEM_NOTE') mnAssert_(!!row.kv_item_id,'ITEM_NOTE bắt buộc có kv_item_id.');
      if(row.confidence_score!=='' && row.confidence_score!==null && row.confidence_score!==undefined)
        mnAssert_(row.confidence_score>=0 && row.confidence_score<=1,'confidence_score phải trong khoảng 0–1.');
    }
  }
};
function mnRegisterKiotVietSchema_(){ MN_SCHEMA.registerModule('KIOTVIET','1.0.0',MN_SCHEMA_KIOTVIET); }



/* ================= SOURCE: gas/db/schema/05_Inventory.gs ================= */

/**
 * MN_PPTANSAIGON – Inbound commitments, physical inventory and allocations
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.6
 * InboundReservations are NOT stock. Only accepted StockReceiptItems create physical movements.
 */
const MN_SCHEMA_INVENTORY = {
  InboundReservations: {
    pk:'inbound_reservation_id',
    columns:[
      C('inbound_reservation_id','ID',true),C('kv_item_id','ID',true),
      C('order_item_id','ID',true),C('quantity_committed','DECIMAL',true),
      C('quantity_received_linked','DECIMAL',true,{default:0}),
      C('reservation_status','TEXT',true,{enum:['ACTIVE','PARTIAL','CONVERTED','RELEASED','CANCELLED']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('released_at','TS',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('kv_item_id','KVSourceItems','kv_item_id'),
      FK('order_item_id','SalesOrderItems','order_item_id'),
      FK('created_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_committed>0,'quantity_committed phải lớn hơn 0.');
      mnAssert_(row.quantity_received_linked>=0 && row.quantity_received_linked<=row.quantity_committed,
        'Số lượng nhận liên kết phải từ 0 đến quantity_committed.');
    }
  },
  Allocations: {
    pk:'allocation_id',
    columns:[
      C('allocation_id','ID',true),C('receipt_item_id','ID',true),C('order_item_id','ID',true),
      C('quantity_allocated','DECIMAL',true),C('quantity_fulfilled','DECIMAL',true,{default:0}),
      C('quantity_released','DECIMAL',true,{default:0}),
      C('allocation_status','TEXT',true,{enum:['RESERVED','PARTIAL','FULFILLED','RELEASED','REVERSED']}),
      C('allocated_at','TS',true),C('allocated_by','ID',false),C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('receipt_item_id','StockReceiptItems','receipt_item_id'),
      FK('order_item_id','SalesOrderItems','order_item_id'),
      FK('allocated_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_allocated>0,'quantity_allocated phải lớn hơn 0.');
      mnAssert_(row.quantity_fulfilled>=0 && row.quantity_released>=0,
        'Số lượng fulfilled/released không được âm.');
      mnAssert_(row.quantity_fulfilled+row.quantity_released<=row.quantity_allocated,
        'Tổng fulfilled và released không được vượt lượng đã phân bổ.');
    }
  },
  AllocationEvents: {
    pk:'allocation_event_id',
    appendOnly:true,
    columns:[
      C('allocation_event_id','ID',true),C('allocation_id','ID',true),
      C('event_type','TEXT',true,{enum:['ALLOCATE','RECEIVE','FULFILL','RELEASE','REVERSE','ADJUST']}),
      C('quantity_change','DECIMAL',true),C('quantity_before','DECIMAL',true),
      C('quantity_after','DECIMAL',true),C('reference_type','TEXT',false),
      C('reference_id','ID',false),C('reason','TEXT',false),
      C('event_at','TS',true),C('event_by','ID',false),C('event_payload_json','JSON',false)
    ],
    foreignKeys:[
      FK('allocation_id','Allocations','allocation_id'),
      FK('event_by','Users','user_id',true)
    ]
  },
  Warehouses: {
    pk:'warehouse_id',
    columns:[
      C('warehouse_id','ID',true),C('warehouse_code','TEXT',true),
      C('warehouse_name','TEXT',true),C('address_text','TEXT',true),
      C('latitude','DECIMAL',false),C('longitude','DECIMAL',false),
      C('manager_user_id','ID',false),C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('warehouse_code')],
    foreignKeys:[
      FK('manager_user_id','Users','user_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  StockReceipts: {
    pk:'receipt_id',
    columns:[
      C('receipt_id','ID',true),C('receipt_code','TEXT',true),
      C('warehouse_id','ID',true),
      C('source_type','TEXT',true,{enum:['KV_ORDER','PURCHASE','RETURN','ADJUSTMENT']}),
      C('source_reference_id','TEXT',false),C('received_at','TS',false),
      C('received_by','ID',false),C('checked_by','ID',false),
      C('receipt_status','TEXT',true),C('notes','TEXT',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('receipt_code')],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),
      FK('received_by','Users','user_id',true),FK('checked_by','Users','user_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  StockReceiptItems: {
    pk:'receipt_item_id',
    columns:[
      C('receipt_item_id','ID',true),C('receipt_id','ID',true),
      C('product_id','ID',true),C('source_kv_item_id','ID',false),
      C('quantity_expected','DECIMAL',true),C('quantity_received','DECIMAL',true),
      C('quantity_damaged','DECIMAL',true),C('quantity_rejected','DECIMAL',true),
      C('unit_id','ID',true),C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('receipt_id','StockReceipts','receipt_id'),FK('product_id','Products','product_id'),
      FK('source_kv_item_id','KVSourceItems','kv_item_id',true),FK('unit_id','Units','unit_id')
    ],
    validate:function(row){
      ['quantity_expected','quantity_received','quantity_damaged','quantity_rejected'].forEach(k=>{
        mnAssert_(row[k]>=0,'Số lượng nhập không được âm: '+k);
      });
      mnAssert_(row.quantity_damaged+row.quantity_rejected<=row.quantity_received,
        'Số lượng hỏng/từ chối không được vượt số lượng thực nhận.');
    }
  },
  StockMovements: {
    pk:'movement_id',
    appendOnly:true,
    columns:[
      C('movement_id','ID',true),C('warehouse_id','ID',true),C('product_id','ID',true),
      C('movement_type','TEXT',true,{enum:['RECEIPT','ISSUE','RETURN','DAMAGE','ADJUSTMENT']}),
      C('quantity_change','DECIMAL',true),C('quantity_before','DECIMAL',true),
      C('quantity_after','DECIMAL',true),C('reference_type','TEXT',true),
      C('reference_id','ID',true),C('movement_at','TS',true),
      C('performed_by','ID',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),FK('product_id','Products','product_id'),
      FK('performed_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_after===row.quantity_before+row.quantity_change,
        'quantity_after phải bằng quantity_before + quantity_change.');
    }
  },
  StockReservations: {
    pk:'stock_reservation_id',
    columns:[
      C('stock_reservation_id','ID',true),C('warehouse_id','ID',true),
      C('product_id','ID',true),C('order_item_id','ID',true),
      C('quantity_reserved','DECIMAL',true),C('quantity_fulfilled','DECIMAL',true,{default:0}),
      C('quantity_released','DECIMAL',true,{default:0}),C('reserved_at','TS',true),
      C('reserved_by','ID',false),C('released_at','TS',false),
      C('reservation_status','TEXT',true,{enum:['ACTIVE','PARTIAL','RELEASED','FULFILLED']})
    ],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),FK('product_id','Products','product_id'),
      FK('order_item_id','SalesOrderItems','order_item_id'),FK('reserved_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_reserved>0,'quantity_reserved phải lớn hơn 0.');
      mnAssert_(row.quantity_fulfilled>=0 && row.quantity_released>=0,
        'Số lượng fulfilled/released không được âm.');
      mnAssert_(row.quantity_fulfilled+row.quantity_released<=row.quantity_reserved,
        'Tổng fulfilled và released không được vượt lượng giữ chỗ.');
    }
  }
};
function mnRegisterInventorySchema_(){ MN_SCHEMA.registerModule('INVENTORY','1.0.0',MN_SCHEMA_INVENTORY); }



/* ================= SOURCE: gas/db/schema/06_Delivery.gs ================= */

/**
 * MN_PPTANSAIGON – Vehicle, shipment, proof-of-delivery and driver GPS schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.7
 * GPS collection is limited to an active, authorized delivery task.
 */
const MN_SCHEMA_DELIVERY = {
  Vehicles: {
    pk:'vehicle_id',
    columns:[
      C('vehicle_id','ID',true),C('vehicle_code','TEXT',true),C('license_plate','TEXT',false),
      C('vehicle_type','TEXT',true),C('payload_capacity_kg','DECIMAL',true),
      C('volume_capacity_m3','DECIMAL',false),C('status','TEXT',true),C('notes','TEXT',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('vehicle_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)],
    validate:function(row){
      mnAssert_(row.payload_capacity_kg>0,'Tải trọng phương tiện phải lớn hơn 0.');
      if(row.volume_capacity_m3!=='' && row.volume_capacity_m3!==null && row.volume_capacity_m3!==undefined)
        mnAssert_(row.volume_capacity_m3>0,'Thể tích phương tiện phải lớn hơn 0.');
    }
  },
  Shipments: {
    pk:'shipment_id',
    columns:[
      C('shipment_id','ID',true),C('shipment_code','TEXT',true),C('warehouse_id','ID',true),
      C('vehicle_id','ID',true),C('driver_user_id','ID',true),
      C('planned_departure_at','TS',false),C('actual_departure_at','TS',false),
      C('planned_return_at','TS',false),C('actual_return_at','TS',false),
      C('total_weight_kg','DECIMAL',true),C('route_json','JSON',false),
      C('shipment_status','TEXT',true),C('gps_share_started_at','TS',false),
      C('gps_share_ended_at','TS',false),C('created_by','ID',true)
    ],
    unique:[UK('shipment_code')],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),FK('vehicle_id','Vehicles','vehicle_id'),
      FK('driver_user_id','Users','user_id'),FK('created_by','Users','user_id')
    ],
    validate:function(row){
      mnAssert_(row.total_weight_kg>=0,'Tổng khối lượng chuyến giao không được âm.');
      if(row.gps_share_started_at && row.gps_share_ended_at)
        mnAssert_(Date.parse(row.gps_share_started_at)<=Date.parse(row.gps_share_ended_at),
          'Khoảng thời gian chia sẻ GPS không hợp lệ.');
    }
  },
  ShipmentItems: {
    pk:'shipment_item_id',
    columns:[
      C('shipment_item_id','ID',true),C('shipment_id','ID',true),
      C('sales_order_id','ID',true),C('order_item_id','ID',true),
      C('quantity_loaded','DECIMAL',true),C('quantity_delivered','DECIMAL',true),
      C('quantity_failed','DECIMAL',true),C('quantity_returned','DECIMAL',true),
      C('delivery_status','TEXT',true),C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('shipment_id','Shipments','shipment_id'),
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('order_item_id','SalesOrderItems','order_item_id')
    ],
    validate:function(row){
      ['quantity_loaded','quantity_delivered','quantity_failed','quantity_returned'].forEach(k=>{
        mnAssert_(row[k]>=0,'Số lượng giao không được âm: '+k);
      });
      mnAssert_(row.quantity_delivered+row.quantity_failed<=row.quantity_loaded,
        'Giao thành công + giao thất bại không được vượt số lượng đã xếp.');
      mnAssert_(row.quantity_returned<=row.quantity_loaded,
        'Số lượng trả về không được vượt số lượng đã xếp.');
    }
  },
  DeliveryProofs: {
    pk:'proof_id',
    appendOnly:true,
    columns:[
      C('proof_id','ID',true),C('shipment_item_id','ID',true),
      C('proof_type','TEXT',true,{enum:['PHOTO','SIGNATURE','GPS','CASH_CONFIRMATION','CREDIT_ACKNOWLEDGEMENT']}),
      C('file_id','ID',false),C('latitude','DECIMAL',false),C('longitude','DECIMAL',false),
      C('captured_at','TS',true),C('captured_by','ID',false),
      C('customer_confirmed_by','TEXT',false),C('note','TEXT',false)
    ],
    foreignKeys:[
      FK('shipment_item_id','ShipmentItems','shipment_item_id'),
      FK('file_id','Files','file_id',true),FK('captured_by','Users','user_id',true)
    ]
  },
  DriverLocationLogs: {
    pk:'location_log_id',
    appendOnly:true,
    columns:[
      C('location_log_id','ID',true),C('shipment_id','ID',true),
      C('driver_user_id','ID',true),C('latitude','DECIMAL',true),
      C('longitude','DECIMAL',true),C('accuracy_m','DECIMAL',false),
      C('recorded_at','TS',true)
    ],
    foreignKeys:[
      FK('shipment_id','Shipments','shipment_id'),FK('driver_user_id','Users','user_id')
    ],
    validate:function(row){
      mnAssert_(row.latitude>=-90 && row.latitude<=90,'Latitude ngoài phạm vi hợp lệ.');
      mnAssert_(row.longitude>=-180 && row.longitude<=180,'Longitude ngoài phạm vi hợp lệ.');
      if(row.accuracy_m!=='' && row.accuracy_m!==null && row.accuracy_m!==undefined)
        mnAssert_(row.accuracy_m>=0,'accuracy_m không được âm.');
    }
  }
};
function mnRegisterDeliverySchema_(){ MN_SCHEMA.registerModule('DELIVERY','1.0.0',MN_SCHEMA_DELIVERY); }



/* ================= SOURCE: gas/db/schema/07_FinanceLoyalty.gs ================= */

/**
 * MN_PPTANSAIGON – Finance, VAT and loyalty schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.8
 * CustomerLedger and SupplierLedger are strictly separate.
 */
const MN_SCHEMA_FINANCE_LOYALTY = {
  Receipts: {
    pk:'receipt_id',
    columns:[
      C('receipt_id','ID',true),C('receipt_code','TEXT',true),C('customer_id','ID',true),
      C('received_by','ID',true),C('received_at','TS',true),C('payment_method','TEXT',true),
      C('amount','MONEY',true),C('transaction_reference','TEXT',false),
      C('receipt_status','TEXT',true),C('notes','TEXT',false)
    ],
    unique:[UK('receipt_code')],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('received_by','Users','user_id')
    ],
    validate:function(row){
      mnAssert_(row.amount>0,'Số tiền phiếu thu phải lớn hơn 0.');
    }
  },
  ReceiptAllocations: {
    pk:'receipt_allocation_id',
    columns:[
      C('receipt_allocation_id','ID',true),C('receipt_id','ID',true),
      C('sales_order_id','ID',true),C('allocated_amount','MONEY',true),
      C('allocated_at','TS',true),C('allocated_by','ID',false),C('status','TEXT',true)
    ],
    foreignKeys:[
      FK('receipt_id','Receipts','receipt_id'),
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('allocated_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.allocated_amount>0,'Số tiền phân bổ phải lớn hơn 0.');
    }
  },
  PaymentEvents: {
    pk:'payment_event_id',
    appendOnly:true,
    columns:[
      C('payment_event_id','ID',true),C('receipt_id','ID',true),
      C('event_type','TEXT',true,{enum:['RECEIVED','CONFIRMED','REVERSED','REFUNDED','ADJUSTED']}),
      C('amount_change','MONEY',true),C('old_value_json','JSON',false),
      C('new_value_json','JSON',false),C('event_at','TS',true),
      C('event_by','ID',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('receipt_id','Receipts','receipt_id'),
      FK('event_by','Users','user_id',true)
    ]
  },
  CustomerLedger: {
    pk:'customer_ledger_id',
    appendOnly:true,
    columns:[
      C('customer_ledger_id','ID',true),C('customer_id','ID',true),
      C('sales_order_id','ID',false),C('receipt_id','ID',false),
      C('entry_type','TEXT',true,{enum:['DEBIT','CREDIT','ADJUSTMENT','REVERSAL']}),
      C('amount','MONEY',true),C('balance_effect','MONEY',true),
      C('entry_at','TS',true),C('reference_type','TEXT',false),
      C('reference_id','TEXT',false),C('description','TEXT',false),C('created_by','ID',false)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true),
      FK('receipt_id','Receipts','receipt_id',true),
      FK('created_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.amount>=0,'Amount không được âm; dùng balance_effect có dấu.');
    }
  },
  SupplierLedger: {
    pk:'supplier_ledger_id',
    appendOnly:true,
    columns:[
      C('supplier_ledger_id','ID',true),C('counterparty_code','TEXT',true),
      C('kv_order_id','ID',false),C('entry_type','TEXT',true),
      C('amount','MONEY',true),C('balance_effect','MONEY',true),
      C('entry_at','TS',true),C('reference_code','TEXT',false),
      C('description','TEXT',false),C('created_by','ID',false)
    ],
    foreignKeys:[
      FK('kv_order_id','KVSourceOrders','kv_order_id',true),
      FK('created_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.amount>=0,'Amount không được âm; dùng balance_effect có dấu.');
    }
  },
  VATRequests: {
    pk:'vat_request_id',
    columns:[
      C('vat_request_id','ID',true),C('request_code','TEXT',true),
      C('sales_order_id','ID',true),C('customer_id','ID',true),
      C('requested_by','ID',false),C('requested_at','TS',true),
      C('tax_name','TEXT',true),C('tax_code','TEXT',true),
      C('tax_address','TEXT',true),C('tax_email','TEXT',true),
      C('invoice_amount','MONEY',true),C('request_status','TEXT',true),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),
      C('rejection_reason','TEXT',false)
    ],
    unique:[UK('request_code')],
    foreignKeys:[
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('customer_id','Customers','customer_id'),
      FK('requested_by','Users','user_id',true),
      FK('reviewed_by','Users','user_id',true)
    ]
  },
  EInvoices: {
    pk:'e_invoice_id',
    columns:[
      C('e_invoice_id','ID',true),C('vat_request_id','ID',true),
      C('provider_code','TEXT',true),C('provider_invoice_id','TEXT',false),
      C('invoice_number','TEXT',false),C('invoice_series','TEXT',false),
      C('issued_at','TS',false),C('invoice_amount','MONEY',true),
      C('invoice_status','TEXT',true),C('invoice_url','URL',false),
      C('sent_to_email_at','TS',false),C('created_by','ID',false)
    ],
    foreignKeys:[
      FK('vat_request_id','VATRequests','vat_request_id'),
      FK('created_by','Users','user_id',true)
    ]
  },
  PointTransactions: {
    pk:'point_transaction_id',
    appendOnly:true,
    columns:[
      C('point_transaction_id','ID',true),C('customer_id','ID',true),
      C('sales_order_id','ID',false),
      C('transaction_type','TEXT',true,{enum:['EARN','REDEEM','EXPIRE','REVERSAL','ADJUSTMENT']}),
      C('points_change','INT',true),C('points_before','INT',true),
      C('points_after','INT',true),C('eligible_amount','MONEY',false),
      C('transaction_at','TS',true),C('reference_id','TEXT',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true)
    ],
    validate:function(row){
      mnAssert_(row.points_before>=0 && row.points_after>=0,'Số dư điểm không được âm.');
      mnAssert_(row.points_after-row.points_before===row.points_change,
        'points_after phải bằng points_before + points_change.');
    }
  },
  RewardCatalog: {
    pk:'reward_id',
    columns:[
      C('reward_id','ID',true),C('reward_code','TEXT',true),C('reward_name','TEXT',true),
      C('reward_type','TEXT',true,{enum:['GIFT','VOUCHER','DISCOUNT']}),
      C('points_required','INT',true),C('reward_value','MONEY',true),
      C('stock_quantity','INT',false),C('valid_from','TS',true),
      C('valid_to','TS',false),C('status','TEXT',true)
    ],
    unique:[UK('reward_code')],
    validate:function(row){
      mnAssert_(row.points_required>0,'Điểm đổi thưởng phải lớn hơn 0.');
      if(row.stock_quantity!=='' && row.stock_quantity!==null && row.stock_quantity!==undefined)
        mnAssert_(row.stock_quantity>=0,'Tồn quà không được âm.');
    }
  },
  RewardRedemptions: {
    pk:'redemption_id',
    columns:[
      C('redemption_id','ID',true),C('redemption_code','TEXT',true),
      C('customer_id','ID',true),C('reward_id','ID',true),
      C('points_used','INT',true),C('reward_value','MONEY',true),
      C('redeemed_at','TS',true),C('processed_by','ID',false),
      C('redemption_status','TEXT',true),C('notes','TEXT',false)
    ],
    unique:[UK('redemption_code')],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('reward_id','RewardCatalog','reward_id'),
      FK('processed_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.points_used>0,'Điểm sử dụng phải lớn hơn 0.');
    }
  }
};
function mnRegisterFinanceLoyaltySchema_(){
  MN_SCHEMA.registerModule('FINANCE_LOYALTY','1.0.0',MN_SCHEMA_FINANCE_LOYALTY);
}



/* ================= SOURCE: gas/db/schema/08_Operations.gs ================= */

/**
 * MN_PPTANSAIGON – KPI, audit, notification and file metadata schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.9
 */
const MN_SCHEMA_OPERATIONS = {
  WorkSchedules: {
    pk:'schedule_id',
    columns:[
      C('schedule_id','ID',true),C('user_id','ID',true),C('work_date','DATE',true),
      C('shift_code','TEXT',false),C('is_working_day','BOOL',true),
      C('start_time','TEXT',false),C('end_time','TEXT',false),
      C('approved_by','ID',false),C('schedule_status','TEXT',true),C('notes','TEXT',false)
    ],
    unique:[UK('user_id','work_date','shift_code')],
    foreignKeys:[
      FK('user_id','Users','user_id'),
      FK('approved_by','Users','user_id',true)
    ],
    validate:function(row){
      if(row.start_time && row.end_time)
        mnAssert_(row.start_time<row.end_time,'Giờ kết thúc ca phải sau giờ bắt đầu.');
    }
  },
  SalesBacklog: {
    pk:'backlog_id',
    columns:[
      C('backlog_id','ID',true),C('sales_order_id','ID',true),
      C('sales_user_id','ID',true),C('eligible_quantity','DECIMAL',true),
      C('eligible_cartons','DECIMAL',true),C('backlog_status','TEXT',true),
      C('eligible_at','TS',true),C('submitted_at','TS',false),
      C('submission_batch_id','ID',false)
    ],
    unique:[UK('sales_order_id')],
    foreignKeys:[
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('sales_user_id','Users','user_id'),
      FK('submission_batch_id','SubmissionBatches','submission_batch_id',true)
    ],
    validate:function(row){
      mnAssert_(row.eligible_quantity>=0 && row.eligible_cartons>=0,
        'Số lượng backlog không được âm.');
    }
  },
  SubmissionBatches: {
    pk:'submission_batch_id',
    columns:[
      C('submission_batch_id','ID',true),C('batch_code','TEXT',true),
      C('submission_date','DATE',true),C('sales_user_id','ID',false),
      C('submission_mode','TEXT',true,{enum:['INDIVIDUAL','CONSOLIDATED']}),
      C('total_orders','INT',true),C('total_cartons','DECIMAL',true),
      C('total_quantity','DECIMAL',true),C('created_by','ID',true),
      C('approved_by','ID',false),C('submitted_at','TS',false),
      C('batch_status','TEXT',true),C('export_file_url','URL',false),C('notes','TEXT',false)
    ],
    unique:[UK('batch_code')],
    foreignKeys:[
      FK('sales_user_id','Users','user_id',true),
      FK('created_by','Users','user_id'),
      FK('approved_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.total_orders>=0 && row.total_cartons>=0 && row.total_quantity>=0,
        'Tổng hợp đợt gửi không được âm.');
      if(row.submission_mode==='INDIVIDUAL')
        mnAssert_(!!row.sales_user_id,'Batch INDIVIDUAL phải có Sales owner.');
    }
  },
  SubmissionBatchItems: {
    pk:'submission_item_id',
    columns:[
      C('submission_item_id','ID',true),C('submission_batch_id','ID',true),
      C('sales_order_id','ID',true),C('sales_user_id','ID',true),
      C('quantity_submitted','DECIMAL',true),C('cartons_submitted','DECIMAL',true),
      C('created_at','TS',true)
    ],
    foreignKeys:[
      FK('submission_batch_id','SubmissionBatches','submission_batch_id'),
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('sales_user_id','Users','user_id')
    ],
    validate:function(row){
      mnAssert_(row.quantity_submitted>=0 && row.cartons_submitted>=0,
        'Số lượng gửi không được âm.');
    }
  },
  AuditLogs: {
    pk:'audit_log_id',
    appendOnly:true,
    columns:[
      C('audit_log_id','ID',true),C('actor_user_id','ID',false),
      C('module_code','TEXT',true),C('entity_type','TEXT',true),
      C('entity_id','TEXT',true),C('action_code','TEXT',true),
      C('before_json','JSON',false),C('after_json','JSON',false),
      C('ip_address','TEXT',false),C('user_agent','TEXT',false),
      C('occurred_at','TS',true),C('reason','TEXT',false)
    ],
    foreignKeys:[FK('actor_user_id','Users','user_id',true)]
  },
  Notifications: {
    pk:'notification_id',
    columns:[
      C('notification_id','ID',true),C('user_id','ID',true),
      C('notification_type','TEXT',true),C('title','TEXT',true),
      C('message','TEXT',true),C('entity_type','TEXT',false),
      C('entity_id','TEXT',false),C('created_at','TS',true),
      C('read_at','TS',false),C('notification_status','TEXT',true)
    ],
    foreignKeys:[FK('user_id','Users','user_id')]
  },
  Files: {
    pk:'file_id',
    columns:[
      C('file_id','ID',true),C('file_name','TEXT',true),C('mime_type','TEXT',true),
      C('storage_provider','TEXT',true),C('storage_file_id','TEXT',true),
      C('file_url','URL',false),C('file_size_bytes','INT',false),
      C('uploaded_by','ID',false),C('uploaded_at','TS',true)
    ],
    foreignKeys:[FK('uploaded_by','Users','user_id',true)],
    validate:function(row){
      if(row.file_size_bytes!=='' && row.file_size_bytes!==null && row.file_size_bytes!==undefined)
        mnAssert_(row.file_size_bytes>=0,'Dung lượng tệp không được âm.');
    }
  }
};
function mnRegisterOperationsSchema_(){
  MN_SCHEMA.registerModule('OPERATIONS','1.0.0',MN_SCHEMA_OPERATIONS);
}



/* ================= SOURCE: gas/db/schema/09_Promotions.gs ================= */

/**
 * MN_PPTANSAIGON – Company promotion notices, campaign engine and customer outreach.
 * Source: supplied PLVT/Lotus Glass promotion notice summaries, 2026.
 * Missing official rules remain configurable/UNCONFIRMED; never infer point formulas.
 */
const MN_SCHEMA_PROMOTIONS = {
  PromotionNotices: {
    pk:'notice_id',
    appendOnly:true,
    columns:[
      C('notice_id','ID',true),C('notice_code','TEXT',true),C('notice_version','INT',true),
      C('issuer_name','TEXT',true),C('brand_name','TEXT',false),
      C('notice_title','TEXT',true),C('notice_date','DATE',false),
      C('received_at','TS',true),C('source_file_id','ID',false),
      C('source_checksum','TEXT',true),C('source_format','TEXT',true),
      C('transcription_text','TEXT',false),C('review_status','TEXT',true,
        {enum:['RECEIVED','TRANSCRIBED','NEEDS_REVIEW','APPROVED','SUPERSEDED','REJECTED']}),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),C('review_notes','TEXT',false)
    ],
    unique:[UK('notice_code','notice_version')],
    foreignKeys:[
      FK('source_file_id','Files','file_id',true),
      FK('reviewed_by','Users','user_id',true)
    ]
  },
  PromotionCampaigns: {
    pk:'campaign_id',
    columns:[
      C('campaign_id','ID',true),C('notice_id','ID',true),
      C('campaign_code','TEXT',true),C('campaign_version','INT',true),C('campaign_name','TEXT',true),
      C('campaign_type','TEXT',true,{enum:['MEGA_LIVE','FLASH_SALE','HORECA','ORDER_BUNDLE','SEASONAL','LOYALTY_MULTIPLIER','OTHER']}),
      C('issuer_program_code','TEXT',false),C('campaign_description','TEXT',false),
      C('audience_summary','TEXT',false),C('stacking_mode','TEXT',true,
        {enum:['EXCLUSIVE','ALLOW_LIST_ONLY','ALLOW_ALL','UNCONFIRMED']}),
      C('campaign_priority','INT',true),C('campaign_status','TEXT',true,
        {enum:['DRAFT','REVIEW','APPROVED','SCHEDULED','ACTIVE','ENDED','SUSPENDED','CANCELLED']}),
      C('source_rule_completeness','TEXT',true,
        {enum:['COMPLETE','PARTIAL','MISSING_REFERENCES']}),
      C('admin_notes','TEXT',false),C('approved_by','ID',false),C('approved_at','TS',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('campaign_code','campaign_version')],
    foreignKeys:[
      FK('notice_id','PromotionNotices','notice_id'),
      FK('approved_by','Users','user_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  PromotionWindows: {
    pk:'promotion_window_id',
    columns:[
      C('promotion_window_id','ID',true),C('campaign_id','ID',true),
      C('window_type','TEXT',true,{enum:['ORDER','PAYMENT','DELIVERY','LIVE_EVENT','CLAIM','REDEMPTION']}),
      C('starts_at','TS',true),C('ends_at','TS',true),
      C('timezone','TEXT',true,{default:'Asia/Ho_Chi_Minh'}),
      C('deadline_note','TEXT',false),C('source_reference','TEXT',false),
      C('is_hard_deadline','BOOL',true),C('window_status','TEXT',true)
    ],
    foreignKeys:[FK('campaign_id','PromotionCampaigns','campaign_id')],
    validate:function(row){
      mnAssert_(Date.parse(row.starts_at)<=Date.parse(row.ends_at),
        'Thời điểm kết thúc phải sau thời điểm bắt đầu.');
    }
  },
  PromotionRules: {
    pk:'promotion_rule_id',
    columns:[
      C('promotion_rule_id','ID',true),C('campaign_id','ID',true),
      C('rule_code','TEXT',true),C('rule_name','TEXT',true),
      C('rule_type','TEXT',true,{enum:['MIN_ORDER','PRODUCT_QUANTITY','BUNDLE','TIERED_GIFT','VOUCHER','PERCENT_DISCOUNT','FIXED_DISCOUNT','LIVE_PARTICIPATION','LOTTERY','POINT_MULTIPLIER','PRICE_OVERRIDE','CUSTOM']}),
      C('rule_group','TEXT',true),C('priority','INT',true),
      C('conditions_json','JSON',true),C('calculation_json','JSON',false),
      C('max_uses_per_customer','INT',false),C('max_uses_total','INT',false),
      C('requires_manual_confirmation','BOOL',true),
      C('rule_status','TEXT',true,{enum:['DRAFT','ACTIVE','PAUSED','ENDED','UNCONFIRMED']}),
      C('source_clause','TEXT',false),C('created_at','TS',true),C('created_by','ID',false)
    ],
    unique:[UK('campaign_id','rule_code')],
    foreignKeys:[
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('created_by','Users','user_id',true)
    ]
  },
  PromotionRuleProducts: {
    pk:'promotion_rule_product_id',
    columns:[
      C('promotion_rule_product_id','ID',true),C('promotion_rule_id','ID',true),
      C('product_id','ID',false),C('source_sku','TEXT',false),
      C('source_product_label','TEXT',false),C('product_group_code','TEXT',false),
      C('match_mode','TEXT',true,{enum:['EXACT_SKU','INTERNAL_PRODUCT','PRODUCT_GROUP','SOURCE_LABEL']}),
      C('quantity_unit','TEXT',false),C('min_quantity','DECIMAL',false),
      C('max_quantity','DECIMAL',false),C('is_gift_eligible','BOOL',true),
      C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('promotion_rule_id','PromotionRules','promotion_rule_id'),
      FK('product_id','Products','product_id',true)
    ],
    validate:function(row){
      mnAssert_(!!row.source_sku || !!row.product_id || !!row.product_group_code || !!row.source_product_label,
        'Phải xác định SKU, sản phẩm, nhóm hoặc nhãn hàng nguồn.');
      if(row.min_quantity!=='' && row.max_quantity!=='' &&
         row.min_quantity!==null && row.max_quantity!==null &&
         row.min_quantity!==undefined && row.max_quantity!==undefined)
        mnAssert_(row.min_quantity<=row.max_quantity,'Số lượng tối thiểu không được lớn hơn tối đa.');
    }
  },
  PromotionBenefits: {
    pk:'promotion_benefit_id',
    columns:[
      C('promotion_benefit_id','ID',true),C('promotion_rule_id','ID',true),
      C('benefit_type','TEXT',true,{enum:['FREE_GOODS','FIXED_VOUCHER','PERCENT_VOUCHER','DIRECT_DISCOUNT','PRICE_OVERRIDE','POINT_MULTIPLIER','LOTTERY_ENTRY','LIVE_GIFT','OTHER']}),
      C('benefit_value','DECIMAL',false),C('benefit_amount','MONEY',false),
      C('gift_product_id','ID',false),C('gift_source_sku','TEXT',false),
      C('gift_quantity','DECIMAL',false),C('gift_unit','TEXT',false),
      C('voucher_code_prefix','TEXT',false),C('benefit_cap','MONEY',false),
      C('benefit_conditions_json','JSON',false),C('fulfillment_method','TEXT',true),
      C('source_wording','TEXT',false),C('is_confirmed','BOOL',true)
    ],
    foreignKeys:[
      FK('promotion_rule_id','PromotionRules','promotion_rule_id'),
      FK('gift_product_id','Products','product_id',true)
    ]
  },
  PromotionStackingRules: {
    pk:'stacking_rule_id',
    columns:[
      C('stacking_rule_id','ID',true),C('campaign_id','ID',true),
      C('other_campaign_code','TEXT',true),
      C('compatibility','TEXT',true,{enum:['ALLOW','DENY','ALLOW_WITH_LIMIT','UNCONFIRMED']}),
      C('limit_json','JSON',false),C('precedence','INT',true),
      C('source_clause','TEXT',false),C('review_status','TEXT',true)
    ],
    unique:[UK('campaign_id','other_campaign_code')],
    foreignKeys:[FK('campaign_id','PromotionCampaigns','campaign_id')]
  },
  PromotionAudienceRules: {
    pk:'audience_rule_id',
    columns:[
      C('audience_rule_id','ID',true),C('campaign_id','ID',true),
      C('audience_type','TEXT',true,{enum:['ALL_CUSTOMERS','CUSTOMER_TYPE','CUSTOMER_TIER','LOYALTY_MEMBER','HORECA','CUSTOMER_LIST','CUSTOM_RULE']}),
      C('customer_type','TEXT',false),C('tier_code','TEXT',false),
      C('issuer_member_program','TEXT',false),C('include_customer_ids_json','JSON',false),
      C('exclude_customer_ids_json','JSON',false),C('conditions_json','JSON',false),
      C('source_wording','TEXT',false),C('is_confirmed','BOOL',true)
    ],
    foreignKeys:[FK('campaign_id','PromotionCampaigns','campaign_id')]
  },
  CustomerChannelPreferences: {
    pk:'channel_preference_id',
    columns:[
      C('channel_preference_id','ID',true),C('customer_id','ID',true),
      C('contact_id','ID',false),C('channel','TEXT',true,
        {enum:['WEBSITE','IN_APP','ZALO','SMS','EMAIL','PHONE']}),
      C('consent_status','TEXT',true,{enum:['UNKNOWN','OPTED_IN','OPTED_OUT','RESTRICTED']}),
      C('consent_source','TEXT',false),C('consent_at','TS',false),
      C('revoked_at','TS',false),C('is_preferred','BOOL',true),
      C('quiet_hours_json','JSON',false),C('daily_frequency_cap','INT',false),
      C('weekly_frequency_cap','INT',false),C('last_contacted_at','TS',false),
      C('notes','TEXT',false),C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('customer_id','contact_id','channel')],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('contact_id','CustomerContacts','contact_id',true),
      FK('updated_by','Users','user_id',true)
    ],
    validate:function(row){
      if(row.consent_status==='OPTED_IN')
        mnAssert_(!!row.consent_at,'OPTED_IN phải có thời điểm và nguồn đồng ý.');
      if(row.daily_frequency_cap!==undefined && row.daily_frequency_cap!=='' && row.daily_frequency_cap!==null)
        mnAssert_(row.daily_frequency_cap>=0,'Giới hạn gửi mỗi ngày không được âm.');
      if(row.weekly_frequency_cap!==undefined && row.weekly_frequency_cap!=='' && row.weekly_frequency_cap!==null)
        mnAssert_(row.weekly_frequency_cap>=0,'Giới hạn gửi mỗi tuần không được âm.');
    }
  },
  PromotionDispatches: {
    pk:'promotion_dispatch_id',
    columns:[
      C('promotion_dispatch_id','ID',true),C('campaign_id','ID',true),
      C('dispatch_name','TEXT',true),C('channel','TEXT',true,
        {enum:['WEBSITE','IN_APP','ZALO','SMS','EMAIL','PHONE','SALES_TASK','MANUAL_EXPORT']}),
      C('audience_snapshot_json','JSON',true),C('scheduled_at','TS',false),
      C('started_at','TS',false),C('completed_at','TS',false),
      C('dispatch_status','TEXT',true,
        {enum:['DRAFT','SCHEDULED','READY','RUNNING','COMPLETED','PARTIAL','FAILED','CANCELLED']}),
      C('target_count','INT',true),C('sent_count','INT',true),
      C('failed_count','INT',true),C('created_by','ID',false)
    ],
    foreignKeys:[
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('created_by','Users','user_id',true)
    ]
  },
  PromotionDeliveryLogs: {
    pk:'promotion_delivery_id',
    appendOnly:true,
    columns:[
      C('promotion_delivery_id','ID',true),C('promotion_dispatch_id','ID',true),
      C('campaign_id','ID',true),C('customer_id','ID',true),
      C('contact_id','ID',false),C('channel','TEXT',true),
      C('destination_snapshot','TEXT',false),C('message_template_code','TEXT',false),
      C('message_snapshot','TEXT',true),C('delivery_status','TEXT',true,
        {enum:['QUEUED','SENT','DELIVERED','READ','FAILED','SKIPPED','MANUAL_CONFIRMED']}),
      C('provider_message_id','TEXT',false),C('attempt_number','INT',true),
      C('sent_at','TS',false),C('delivered_at','TS',false),C('read_at','TS',false),
      C('failure_reason','TEXT',false),C('operator_user_id','ID',false)
    ],
    foreignKeys:[
      FK('promotion_dispatch_id','PromotionDispatches','promotion_dispatch_id'),
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('customer_id','Customers','customer_id'),
      FK('contact_id','CustomerContacts','contact_id',true),
      FK('operator_user_id','Users','user_id',true)
    ]
  },
  PromotionOrderEvaluations: {
    pk:'promotion_evaluation_id',
    appendOnly:true,
    columns:[
      C('promotion_evaluation_id','ID',true),C('campaign_id','ID',true),
      C('sales_order_id','ID',false),C('kv_order_id','ID',false),
      C('customer_id','ID',true),C('evaluated_at','TS',true),
      C('evaluation_version','INT',true),C('eligibility_status','TEXT',true,
        {enum:['ELIGIBLE','INELIGIBLE','PARTIAL','NEEDS_REVIEW','PENDING_SOURCE_CONFIRMATION']}),
      C('matched_rule_codes_json','JSON',false),C('benefits_snapshot_json','JSON',false),
      C('stacking_result_json','JSON',false),C('eligible_order_amount','MONEY',false),
      C('qualified_quantity_json','JSON',false),C('evidence_json','JSON',false),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),C('review_notes','TEXT',false)
    ],
    foreignKeys:[
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true),
      FK('kv_order_id','KVSourceOrders','kv_order_id',true),
      FK('customer_id','Customers','customer_id'),
      FK('reviewed_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(!!row.sales_order_id || !!row.kv_order_id,
        'Đối soát khuyến mãi phải gắn đơn nội bộ hoặc đơn KiotViet.');
    }
  },
  PromotionClaims: {
    pk:'promotion_claim_id',
    columns:[
      C('promotion_claim_id','ID',true),C('campaign_id','ID',true),
      C('promotion_benefit_id','ID',true),C('promotion_evaluation_id','ID',false),
      C('customer_id','ID',true),C('sales_order_id','ID',false),
      C('claim_code','TEXT',false),C('claim_type','TEXT',true),
      C('claim_quantity','DECIMAL',true),C('claim_value','MONEY',false),
      C('claim_status','TEXT',true,
        {enum:['PENDING','RESERVED','APPROVED','FULFILLED','REJECTED','EXPIRED','REVERSED']}),
      C('issued_at','TS',false),C('fulfilled_at','TS',false),
      C('fulfilled_by','ID',false),C('evidence_json','JSON',false),C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('promotion_benefit_id','PromotionBenefits','promotion_benefit_id'),
      FK('promotion_evaluation_id','PromotionOrderEvaluations','promotion_evaluation_id',true),
      FK('customer_id','Customers','customer_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true),
      FK('fulfilled_by','Users','user_id',true)
    ]
  },
  LoyaltyPrograms: {
    pk:'loyalty_program_id',
    columns:[
      C('loyalty_program_id','ID',true),C('program_code','TEXT',true),
      C('program_name','TEXT',true),C('program_issuer','TEXT',true,
        {enum:['NPP_INTERNAL','PLVT_COMPANY','OTHER']}),
      C('currency_basis','TEXT',true),C('base_amount_per_point','MONEY',false),
      C('base_points_per_unit','DECIMAL',false),C('calculation_formula_json','JSON',false),
      C('qualifying_event','TEXT',true),
      C('requires_successful_delivery','BOOL',true),
      C('requires_full_payment','BOOL',true),
      C('return_reversal_policy_json','JSON',false),
      C('valid_from','TS',true),C('valid_to','TS',false),
      C('program_status','TEXT',true,{enum:['DRAFT','ACTIVE','SUSPENDED','ENDED','NEEDS_OFFICIAL_RULES']}),
      C('source_notice_id','ID',false),C('notes','TEXT',false)
    ],
    unique:[UK('program_code')],
    foreignKeys:[FK('source_notice_id','PromotionNotices','notice_id',true)],
    validate:function(row){
      if(row.base_amount_per_point!=='' && row.base_amount_per_point!==null &&
         row.base_amount_per_point!==undefined)
        mnAssert_(row.base_amount_per_point>0,'Mức tiền quy đổi điểm phải lớn hơn 0.');
      if(row.valid_to)
        mnAssert_(Date.parse(row.valid_from)<=Date.parse(row.valid_to),'Khoảng hiệu lực loyalty không hợp lệ.');
    }
  }
};
function mnRegisterPromotionsSchema_(){
  MN_SCHEMA.registerModule('PROMOTIONS','1.0.0',MN_SCHEMA_PROMOTIONS);
}



/* ================= SOURCE: gas/db/schema/99_Bootstrap.gs ================= */

/**
 * Explicit schema bootstrap.
 * Avoid relying on Apps Script file evaluation order for cross-file registration.
 * Run mnRegisterAllSchemas() once after adding/updating schema modules.
 */
let MN_SCHEMAS_REGISTERED = false;

function mnRegisterAllSchemas() {
  if (MN_SCHEMAS_REGISTERED) {
    return {success:true, alreadyRegistered:true, tableCount:MN_SCHEMA.names().length};
  }

  mnRegisterPlatformSchema_();
  mnRegisterCrmSchema_();
  mnRegisterCatalogSchema_();
  mnRegisterSalesOrdersSchema_();
  mnRegisterKiotVietSchema_();
  mnRegisterInventorySchema_();
  mnRegisterDeliverySchema_();
  mnRegisterFinanceLoyaltySchema_();
  mnRegisterOperationsSchema_();
  mnRegisterPromotionsSchema_();

  const validation = MN_SCHEMA.validateAll();
  const expected = 76;
  const actual = MN_SCHEMA.names().length;
  mnAssert_(actual === expected,
    'Số bảng schema chưa đúng. Mong đợi ' + expected + ', hiện có ' + actual + '.');
  MN_SCHEMAS_REGISTERED = true;
  return {success:true, alreadyRegistered:false, tableCount:actual, validation, modules:MN_SCHEMA.modules()};
}



/* ================= SOURCE: gas/db/04_BusinessTables.gs ================= */

/**
 * Generate and validate the 76 business tabs from the registered schema.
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
      mnProtectTechnicalTable_(sh,tableName);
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

/** Validate all 76 business headers, column formats and enum dropdown rules. */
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



/* ================= SOURCE: gas/db/05_SchemaTests.gs ================= */

/**
 * Schema test suite for the isolated MN_PPTANSAIGON Google Sheets workbook.
 * Read-only checks except mnRunIsolatedWorkbookAcceptance(), which creates a
 * new TEST_ spreadsheet and initializes it.
 */

function mnRunSchemaStaticTests() {
  mnRegisterAllSchemas();
  const failures=[],names=MN_SCHEMA.names(),expected=76;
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
  return {success:true,spreadsheetId:ss.getId(),spreadsheetUrl:ss.getUrl(),spreadsheetName:ss.getName(),previousDatabaseSaved:!!current};
}

function mnRestorePreviousDatabaseWorkbook() {
  const props=PropertiesService.getScriptProperties();
  const previous=props.getProperty('MN_PREVIOUS_DB_SPREADSHEET_ID');
  if(previous)props.setProperty(MN.PROPERTY_DB_ID,previous);
  else props.deleteProperty(MN.PROPERTY_DB_ID);
  props.deleteProperty('MN_PREVIOUS_DB_SPREADSHEET_ID');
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



/* ================= SOURCE: gas/db/services/10_KiotVietImport.gs ================= */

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
      let current=MN_DB.all('KVSourceCustomers').find(x=>
        x.source_system==='KIOTVIET'&&x.source_scope_code==='MN_PPTANSAIGON'&&
        String(x.source_customer_code)===sourceCode);
      const now=mnNow_(),sourceFileId=r[index.source_file_id]||'';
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
        MN_DB.insert('KVSourceCustomers',base,actorId||null);
        const versionId=mnKvAppendCustomerVersion_(kvCustomerId,1,payload,hash,batchId,sourceFileId,'FIRST_IMPORT',actorId);
        MN_DB.update('KVSourceCustomers',kvCustomerId,{current_version_id:versionId},actorId||null,'Set first source version');
        current=MN_DB.byId('KVSourceCustomers',kvCustomerId);created++;
        r[index.result_entity_id]=kvCustomerId;r[index.result_action]='CREATED';
      }else if(String(current.current_payload_hash)===hash){
        const versions=MN_DB.all('KVSourceCustomerVersions').filter(v=>
          String(v.kv_customer_id)===String(current.kv_customer_id));
        let linkedVersion=current.current_version_id;
        if(!linkedVersion){
          const latest=versions.sort((a,b)=>Number(b.version_number)-Number(a.version_number))[0];
          linkedVersion=latest&&String(latest.payload_hash)===hash
            ?latest.version_id
            :mnKvAppendCustomerVersion_(current.kv_customer_id,versions.length?Math.max.apply(null,versions.map(v=>Number(v.version_number)||0))+1:1,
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
        MN_DB.update('KVSourceCustomers',current.kv_customer_id,canonicalRepair,
          actorId||null,'Unchanged source payload seen again / canonical type repair');
        unchanged++;r[index.result_entity_id]=current.kv_customer_id;r[index.result_action]='UNCHANGED';
      }else{
        const versions=MN_DB.all('KVSourceCustomerVersions').filter(v=>
          String(v.kv_customer_id)===String(current.kv_customer_id));
        const latest=versions.sort((a,b)=>Number(b.version_number)-Number(a.version_number))[0];
        const nextVersion=versions.reduce((m,v)=>Math.max(m,Number(v.version_number)||0),0)+1;
        const versionId=latest&&String(latest.payload_hash)===hash
          ?latest.version_id
          :mnKvAppendCustomerVersion_(current.kv_customer_id,nextVersion,payload,hash,batchId,sourceFileId,'UPDATE',actorId);
        const changes={};
        Object.keys(payload).forEach(k=>{if(k!=='raw_source')changes[k]=payload[k];});
        Object.assign(changes,{
          source_customer_code:sourceCode,source_invoice_data_json:payload.source_invoice_data_json,
          current_payload_json:JSON.stringify(payload),current_payload_hash:hash,
          current_version_id:versionId,last_imported_at:now,last_seen_batch_id:batchId,
          source_file_id:sourceFileId||current.source_file_id,
          source_row_number:r[index.source_row_number]
        });
        MN_DB.update('KVSourceCustomers',current.kv_customer_id,changes,actorId||null,'Source payload changed');
        changed++;r[index.result_entity_id]=current.kv_customer_id;r[index.result_action]='CHANGED';
      }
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

function mnKvAppendCustomerVersion_(kvCustomerId,versionNumber,payload,hash,batchId,sourceFileId,changeType,actorId) {
  const existing=MN_DB.all('KVSourceCustomerVersions').find(v=>
    String(v.kv_customer_id)===String(kvCustomerId)&&Number(v.version_number)===Number(versionNumber));
  if(existing){
    mnAssert_(String(existing.payload_hash)===String(hash),
      'Version đã tồn tại nhưng hash khác; cần đối soát journal trước khi tiếp tục.');
    return existing.version_id;
  }
  const id=mnId_();
  MN_DB.insert('KVSourceCustomerVersions',{
    version_id:id,kv_customer_id:kvCustomerId,version_number:versionNumber,
    payload_json:JSON.stringify(payload),payload_hash:hash,captured_at:mnNow_(),
    change_type:changeType,import_batch_id:batchId,source_file_id:sourceFileId||'',
    captured_by:actorId||''
  },actorId||null);
  return id;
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



/* ================= SOURCE: gas/db/services/11_CRMService.gs ================= */

/**
 * Internal CRM service.
 * Source KiotViet records remain reference-only until a reviewer approves a link.
 */

function mnCrmCreateCustomer(input,actorId) {
  input=input||{};
  mnAssert_(String(input.customer_name||'').trim(),'Thiếu tên khách hàng.');
  mnAssert_(['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER'].includes(input.customer_type),
    'Loại khách nội bộ không hợp lệ.');
  const source=input.customer_source||'SALES';
  mnAssert_(['WEBSITE','SALES','ADMIN','IMPORT'].includes(source),'Nguồn tạo khách không hợp lệ.');
  const customerId=mnId_(),now=mnNow_();
  const code=input.customer_code||('CUS-'+Utilities.formatDate(new Date(),MN.DEFAULT_TIMEZONE,'yyMMdd')+'-'+customerId.slice(0,8).toUpperCase());
  const customer=MN_DB.insert('Customers',{
    customer_id:customerId,customer_code:code,customer_name:String(input.customer_name).trim(),
    customer_type:input.customer_type,user_id:input.user_id||'',
    tax_code:input.tax_code||'',company_name:input.company_name||'',
    default_address_id:'',customer_source:source,tier_code:'',
    tier_approved_at:'',total_eligible_purchase:0,status:'ACTIVE',
    notes:input.notes||'',created_at:now,created_by:actorId||'',
    updated_at:now,updated_by:actorId||''
  },actorId||null);
  let contactId='',addressId='';
  if(input.contact&&input.contact.phone){
    contactId=mnId_();
    MN_DB.insert('CustomerContacts',{
      contact_id:contactId,customer_id:customerId,
      contact_name:input.contact.contact_name||input.customer_name,
      phone:String(input.contact.phone),email:input.contact.email||'',
      contact_role:input.contact.contact_role||'',
      is_primary:input.contact.is_primary!==false,verified_at:'',
      status:'ACTIVE',created_at:now,created_by:actorId||'',
      updated_at:now,updated_by:actorId||''
    },actorId||null);
  }
  if(input.address&&input.address.address_line&&input.address.province){
    mnAssert_(!!(input.address.recipient_phone||(input.contact&&input.contact.phone)),
      'Địa chỉ giao hàng cần có số điện thoại người nhận.');
    addressId=mnId_();
    MN_DB.insert('CustomerAddresses',{
      address_id:addressId,customer_id:customerId,
      recipient_name:input.address.recipient_name||input.customer_name,
      recipient_phone:input.address.recipient_phone||(input.contact&&input.contact.phone)||'',
      province:String(input.address.province),district:input.address.district||'',
      ward:input.address.ward||'',address_line:String(input.address.address_line),
      latitude:input.address.latitude==null?'':Number(input.address.latitude),
      longitude:input.address.longitude==null?'':Number(input.address.longitude),
      access_instructions:input.address.access_instructions||'',
      truck_access:input.address.truck_access==null?'':Boolean(input.address.truck_access),
      parking_notes:input.address.parking_notes||'',
      delivery_time_note:input.address.delivery_time_note||'',
      fragile_handling_note:input.address.fragile_handling_note||'',
      is_default:true,status:'ACTIVE',created_at:now,created_by:actorId||'',
      updated_at:now,updated_by:actorId||''
    },actorId||null);
    MN_DB.update('Customers',customerId,{default_address_id:addressId},actorId||null,'Set default customer address');
  }
  if(input.salesUserId){
    mnCrmAssignSalesOwner(customerId,input.salesUserId,actorId,'Initial customer assignment');
  }
  return {success:true,customerId:customerId,customerCode:code,contactId:contactId,addressId:addressId};
}

function mnCrmAssignSalesOwner(customerId,salesUserId,actorId,reason) {
  mnAssert_(!!reason,'Bắt buộc ghi lý do phân công Sales.');
  const current=MN_DB.all('SalesAssignments').find(a=>
    String(a.customer_id)===String(customerId)&&a.is_current===true);
  if(current&&String(current.sales_user_id)===String(salesUserId))
    return {success:true,unchanged:true,assignmentId:current.assignment_id};
  if(current){
    MN_DB.update('SalesAssignments',current.assignment_id,{
      is_current:false,ended_at:mnNow_(),ended_by:actorId||''
    },actorId||null,'End previous Sales assignment');
  }
  const id=mnId_();
  MN_DB.insert('SalesAssignments',{
    assignment_id:id,customer_id:customerId,sales_user_id:salesUserId,
    assigned_at:mnNow_(),assigned_by:actorId||'',ended_at:'',ended_by:'',
    reason:String(reason),is_current:true
  },actorId||null);
  return {success:true,assignmentId:id};
}

function mnCrmFindPossibleDuplicates(input) {
  input=input||{};
  const phone=mnKvNormalizePhone_(input.phone||'');
  const tax=mnKvNormalizeCode_(input.tax_code||'');
  const name=mnKvNormalizeText_(input.customer_name||'');
  const address=mnKvNormalizeText_(input.address_line||'');
  const customers=MN_DB.all('Customers');
  const contacts=MN_DB.all('CustomerContacts');
  const addresses=MN_DB.all('CustomerAddresses');
  const matches=[];
  customers.forEach(c=>{
    const cs=contacts.filter(x=>String(x.customer_id)===String(c.customer_id));
    const as=addresses.filter(x=>String(x.customer_id)===String(c.customer_id));
    const phoneMatch=phone&&cs.some(x=>mnKvNormalizePhone_(x.phone)===phone);
    const taxMatch=tax&&mnKvNormalizeCode_(c.tax_code||'')===tax;
    const nameMatch=name&&mnKvNormalizeText_(c.customer_name)===name;
    const addressMatch=address&&as.some(x=>mnKvNormalizeText_(x.address_line)===address);
    const reasons=[];
    if(taxMatch)reasons.push('MST khớp');
    if(phoneMatch)reasons.push('Điện thoại khớp');
    if(nameMatch)reasons.push('Tên khách khớp');
    if(addressMatch)reasons.push('Địa chỉ khớp');
    if(reasons.length)matches.push({
      customerId:c.customer_id,customerCode:c.customer_code,
      customerName:c.customer_name,reasons:reasons
    });
  });
  return matches;
}



/* ================= SOURCE: gas/db/services/12_DataIntegrityAudit.gs ================= */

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


/* ================= SOURCE: gas/db/services/13_RelationalIntegrityAudit.gs ================= */

/**
 * Read-only relational integrity audit for the 76 business tables.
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


/* ================= SOURCE: gas/MN_PPTANSAIGON_TEST_RUNNERS.gs ================= */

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

function mnRunIsolatedWorkbookAcceptanceAndLog() {
  var result = mnRunIsolatedWorkbookAcceptance();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function mnRunWorkbookSchemaTestsAndLog() {
  var result = mnRunWorkbookSchemaTests();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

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



/* READ-ONLY IDENTIFIER INTEGRITY AUDIT (mirrored from gas/db/services/12_DataIntegrityAudit.gs) */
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

/* SYNTHETIC BUSINESS FLOW TESTS: gas/db/services/14_SyntheticBusinessFlowTests.gs */
/**
 * Controlled synthetic cross-module business-flow test.
 *
 * SAFETY:
 * - Refuses to run unless the configured workbook name starts TEST_MN_PPTANSAIGON_DB_.
 * - Uses synthetic IDs/codes only; never imports or writes to KiotViet.
 * - Deletes only rows created by this run from business tables in finally.
 * - Keeps AuditLogs and transaction-journal evidence.
 *
 * This is a repository/schema integration simulation. Order, stock, delivery,
 * payment, loyalty and promotion orchestration services are not yet present;
 * those parts are persisted through MN_DB and checked against schema invariants.
 */
function mnRunSyntheticBusinessFlowTests() {
  mnRegisterAllSchemas();
  const ss = mnDb_();
  mnAssert_(ss.getName().indexOf('TEST_MN_PPTANSAIGON_DB_') === 0,
    'TỪ CHỐI: chỉ được chạy trên workbook TEST_MN_PPTANSAIGON_DB_.');

  const runId = 'SYNTH_MN_' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyyyMMdd_HHmmss') +
    '_' + mnId_().replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
  const now = new Date();
  const iso = now.toISOString();
  const date = Utilities.formatDate(now, MN.DEFAULT_TIMEZONE, 'yyyy-MM-dd');
  const idsByTable = {};
  const passed = [];
  const failures = [];
  const cleanupIssues = [];
  const actor = runId + '_ADMIN';

  function remember(table, id) {
    if (!idsByTable[table]) idsByTable[table] = [];
    if (idsByTable[table].indexOf(String(id)) < 0) idsByTable[table].push(String(id));
  }
  function put(table, id, fields, writeActor) {
    const def = MN_SCHEMA.table(table);
    const row = Object.assign({}, fields || {});
    row[def.pk] = id;
    const effectiveActor = arguments.length >= 4 ? writeActor : actor;
    const result = MN_DB.insert(table, row, effectiveActor);
    remember(table, result.id);
    return result.data;
  }
  function check(name, condition, detail) {
    if (condition) passed.push(name);
    else failures.push({test:name, detail:detail || 'Assertion failed'});
  }
  function expectReject(name, fn, expectedText) {
    try {
      fn();
      failures.push({test:name, detail:'Expected rejection but operation succeeded.'});
    } catch (e) {
      const message = String(e && e.message || e);
      if (!expectedText || message.indexOf(expectedText) >= 0) passed.push(name);
      else failures.push({test:name, detail:'Rejected for unexpected reason: ' + message});
    }
  }
  function trackCrmCustomer(customerId) {
    remember('Customers', customerId);
    MN_DB.all('CustomerContacts').filter(x => String(x.customer_id) === String(customerId))
      .forEach(x => remember('CustomerContacts', x.contact_id));
    MN_DB.all('CustomerAddresses').filter(x => String(x.customer_id) === String(customerId))
      .forEach(x => remember('CustomerAddresses', x.address_id));
    MN_DB.all('SalesAssignments').filter(x => String(x.customer_id) === String(customerId))
      .forEach(x => remember('SalesAssignments', x.assignment_id));
  }
  function cleanup() {
    // Remove only this run's audit rows first so synthetic user FKs can be safely cleaned.
    try {
      const auditSheet = ss.getSheetByName('AuditLogs');
      if (auditSheet && auditSheet.getLastRow() > 1) {
        const auditHeaders = auditSheet.getRange(1, 1, 1, auditSheet.getLastColumn()).getDisplayValues()[0];
        const actorIndex = auditHeaders.indexOf('actor_user_id');
        if (actorIndex >= 0) {
          for (let r = auditSheet.getLastRow(); r >= 2; r--) {
            const actorValue = auditSheet.getRange(r, actorIndex + 1).getDisplayValue();
            if (String(actorValue).indexOf(runId) === 0) auditSheet.deleteRow(r);
          }
        }
      }
    } catch (e) {
      cleanupIssues.push({table:'AuditLogs', error:String(e && e.message || e)});
    }
    // Discover service-generated CRM identifiers by this run's unique customer codes.
    const customerCodes = [runId + '_CUS_MAIN'];
    MN_DB.all('Customers').filter(x => customerCodes.indexOf(String(x.customer_code)) >= 0)
      .forEach(x => trackCrmCustomer(x.customer_id));

    Object.keys(idsByTable).reverse().forEach(table => {
      try {
        const def = MN_SCHEMA.table(table);
        const sh = ss.getSheetByName(table);
        if (!sh || sh.getLastRow() < 2) return;
        const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
        const pkIndex = headers.indexOf(def.pk);
        if (pkIndex < 0) throw new Error('Không tìm thấy PK ' + table + '.' + def.pk);
        const wanted = new Set(idsByTable[table].map(String));
        for (let r = sh.getLastRow(); r >= 2; r--) {
          const value = sh.getRange(r, pkIndex + 1).getDisplayValue();
          if (wanted.has(String(value))) sh.deleteRow(r);
        }
      } catch (e) {
        cleanupIssues.push({table:table, error:String(e && e.message || e)});
      }
    });
    // Verify no synthetic primary keys or the generated CRM customer code remain.
    MN_SCHEMA.names().forEach(table => {
      try {
        const def = MN_SCHEMA.table(table);
        const leftovers = MN_DB.all(table).filter(row =>
          String(row[def.pk] || '').indexOf(runId) === 0 ||
          (table === 'Customers' && String(row.customer_code || '') === runId + '_CUS_MAIN'));
        if (leftovers.length) cleanupIssues.push({table:table,
          error:'Synthetic rows remain after cleanup: ' + leftovers.length});
      } catch (e) {
        cleanupIssues.push({table:table, error:'Cleanup verification: ' + String(e && e.message || e)});
      }
    });
    SpreadsheetApp.flush();
  }

  try {
    // 1. Identity, role and permission foundation.
    put('Users', actor, {
      username:runId + '_admin', password_hash:'SYNTHETIC_ONLY_NOT_A_CREDENTIAL',
      user_type:'ADMIN', full_name:'Synthetic Test Admin', status:'ACTIVE',
      created_by:'', created_at:iso, updated_at:iso
    }, null);
    const salesId = runId + '_SALES';
    const driverId = runId + '_DRIVER';
    const warehouseId = runId + '_WAREHOUSE_USER';
    [salesId, driverId, warehouseId].forEach((id, i) => put('Users', id, {
      username:runId + '_user_' + i, password_hash:'SYNTHETIC_ONLY_NOT_A_CREDENTIAL',
      user_type:'STAFF', full_name:['Synthetic Sales','Synthetic Driver','Synthetic Warehouse'][i],
      phone:'0900000000' + (i + 1), status:'ACTIVE', created_at:iso, updated_at:iso
    }));
    const roleId = runId + '_ROLE_SALES';
    put('Roles', roleId, {role_code:runId + '_ROLE_SALES', role_name:'Synthetic Sales',
      is_system_role:false, status:'ACTIVE', created_at:iso, updated_at:iso});
    const permissionId = runId + '_PERM_ORDER_READ';
    put('Permissions', permissionId, {permission_code:runId + '_ORDER_READ',
      module_code:'ORDERS', action_code:'READ', status:'ACTIVE', created_at:iso, updated_at:iso});
    put('UserRoles', runId + '_USER_ROLE', {user_id:salesId, role_id:roleId,
      assigned_at:iso, assigned_by:actor, status:'ACTIVE'});
    put('RolePermissions', runId + '_ROLE_PERMISSION', {role_id:roleId,
      permission_id:permissionId, granted_at:iso, granted_by:actor, status:'ACTIVE'});
    check('RBAC user-role-permission links', 
      MN_DB.all('UserRoles').some(x => x.user_role_id === runId + '_USER_ROLE') &&
      MN_DB.all('RolePermissions').some(x => x.role_permission_id === runId + '_ROLE_PERMISSION'));

    // 2. CRM: create customer through the implemented CRM service.
    const crmTrackedTables=['SalesAssignments','CustomerAddresses','CustomerContacts','Customers'];
    const crmBefore={};
    crmTrackedTables.forEach(t=>{const d=MN_SCHEMA.table(t);crmBefore[t]={};MN_DB.all(t).forEach(x=>{crmBefore[t][String(x[d.pk])]=true;});});
    const crm = mnCrmCreateCustomer({
      customer_code:runId + '_CUS_MAIN',
      customer_name:'Synthetic Test Customer',
      customer_type:'RETAIL',
      customer_source:'SALES',
      tax_code:'012345678901',
      contact:{contact_name:'Synthetic Receiver', phone:'0901234567', is_primary:true},
      address:{recipient_name:'Synthetic Receiver', recipient_phone:'0901234567',
        province:'TP Hồ Chí Minh', district:'Quận 1', ward:'Phường Bến Nghé',
        address_line:'100 Đường Kiểm Thử', truck_access:true},
      salesUserId:salesId
    }, actor);
    trackCrmCustomer(crm.customerId);
    const customer = MN_DB.byId('Customers', crm.customerId);
    const address = MN_DB.byId('CustomerAddresses', crm.addressId);
    check('CRM customer/contact/address/default-address', !!customer && !!address &&
      String(address.customer_id) === String(customer.customer_id) &&
      String(customer.default_address_id) === String(address.address_id));
    check('CRM Sales owner assignment', MN_DB.all('SalesAssignments').some(x =>
      String(x.customer_id) === String(crm.customerId) && x.is_current === true &&
      String(x.sales_user_id) === salesId));

    const otherCustomerId = runId + '_CUS_OTHER';
    put('Customers', otherCustomerId, {customer_code:runId + '_CUS_OTHER',
      customer_name:'Synthetic Other Customer', customer_type:'RETAIL',
      customer_source:'ADMIN', total_eligible_purchase:0, status:'ACTIVE',
      created_at:iso, updated_at:iso});
    const otherAddressId = runId + '_ADDR_OTHER';
    put('CustomerAddresses', otherAddressId, {customer_id:otherCustomerId,
      recipient_name:'Other Receiver', recipient_phone:'0907654321',
      province:'TP Hồ Chí Minh', district:'Quận 3', ward:'Phường 7',
      address_line:'200 Đường Kiểm Thử', is_default:true, status:'ACTIVE',
      created_at:iso, updated_at:iso});
    check('No unintended KV link exists for this internal customer',
      !MN_DB.all('KVCustomerLinks').some(x => String(x.customer_id) === String(crm.customerId)));

    // 3. Product, unit, customer price, configurable VAT and delivery fee.
    const categoryId = runId + '_CATEGORY';
    const unitId = runId + '_UNIT';
    const productId = runId + '_PRODUCT';
    put('Categories', categoryId, {category_code:runId + '_CAT', category_name:'Synthetic Glassware',
      sort_order:1, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('Units', unitId, {unit_code:runId + '_PCS', unit_name:'Cái',
      status:'ACTIVE', created_at:iso, updated_at:iso});
    put('Products', productId, {sku:runId + '_SKU_001', barcode:runId + '_BARCODE',
      product_name:'Synthetic Glass Cup', category_id:categoryId, unit_id:unitId,
      is_featured:false, status:'ACTIVE', created_at:iso, updated_at:iso});
    const priceListId = runId + '_PRICE_LIST';
    put('PriceLists', priceListId, {price_list_code:runId + '_RETAIL',
      price_list_name:'Synthetic Retail Price', customer_type:'RETAIL', currency:'VND',
      valid_from:iso, priority:1, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('PriceListItems', runId + '_PRICE_ITEM', {price_list_id:priceListId,
      product_id:productId, unit_id:unitId, unit_price:100000, min_quantity:1,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    put('TaxRules', runId + '_TAX', {rule_name:'Synthetic configurable VAT',
      customer_type:'RETAIL', tax_rate:0.1, tax_included:false, priority:1,
      valid_from:iso, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('DeliveryFeeRules', runId + '_DELIVERY_FEE', {rule_name:'Synthetic configured delivery',
      delivery_type:'STANDARD', zone_code:'SYNTH', min_distance_km:0, max_distance_km:100,
      base_fee:20000, fee_per_km:0, min_fee:20000, priority:1, valid_from:iso,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    check('Catalog + price + VAT + delivery configuration',
      !!MN_DB.byId('Products', productId) &&
      MN_DB.all('PriceListItems').some(x => x.price_item_id === runId + '_PRICE_ITEM') &&
      MN_DB.all('TaxRules').some(x => x.tax_rule_id === runId + '_TAX') &&
      MN_DB.all('DeliveryFeeRules').some(x => x.fee_rule_id === runId + '_DELIVERY_FEE'));

    // 4. KiotViet inbound-only source archive: batch -> file -> source order -> version -> line.
    const batchId = runId + '_KV_BATCH';
    const sourceFileId = runId + '_KV_FILE';
    const kvOrderId = runId + '_KV_ORDER';
    const kvVersionId = runId + '_KV_ORDER_VERSION';
    const kvItemId = runId + '_KV_ITEM';
    const kvCustomerId = runId + '_KV_CUSTOMER';
    const kvCustomerVersionId = runId + '_KV_CUSTOMER_VERSION';
    put('KVImportBatches', batchId, {source_system:'KIOTVIET',
      source_branch_code:'MN_PPTANSAIGON', source_scope_code:'MN_PPTANSAIGON',
      import_method:'MANUAL', started_at:iso, completed_at:iso,
      total_records:2, success_count:2, unchanged_count:0, changed_count:2,
      error_count:0, batch_status:'COMPLETED', error_details_json:'{}'});
    put('KVSourceFiles', sourceFileId, {import_batch_id:batchId,
      source_file_name:runId + '_source.xlsx', file_format:'XLSX',
      file_hash_sha256:'a'.repeat(64), row_count:2, captured_at:iso});
    const sourceOrderPayload = {source_system:'KIOTVIET', source_scope_code:'MN_PPTANSAIGON',
      source_order_id:runId + '_SOURCE_ORDER', source_total_amount:900000};
    put('KVSourceOrders', kvOrderId, {source_system:'KIOTVIET',
      source_scope_code:'MN_PPTANSAIGON', source_order_id:runId + '_SOURCE_ORDER',
      source_order_code:runId + '_KV_CODE', source_total_amount:900000,
      source_paid_amount:0, current_payload_json:JSON.stringify(sourceOrderPayload),
      current_payload_hash:mnKvHash_(sourceOrderPayload), first_imported_at:iso,
      last_imported_at:iso, last_seen_batch_id:batchId, source_file_id:sourceFileId,
      source_row_number:2});
    put('KVSourceOrderVersions', kvVersionId, {kv_order_id:kvOrderId, version_number:1,
      payload_json:JSON.stringify(sourceOrderPayload), payload_hash:mnKvHash_(sourceOrderPayload),
      captured_at:iso, change_type:'FIRST_IMPORT', import_batch_id:batchId,
      source_file_id:sourceFileId});
    updateTracked('KVSourceOrders', kvOrderId, {current_version_id:kvVersionId}, actor,
      'Synthetic source version link');
    put('KVSourceItems', kvItemId, {kv_order_id:kvOrderId,
      source_item_id:runId + '_SOURCE_LINE_1', identity_method:'SOURCE_ID',
      identity_confidence:1, source_sku:runId + '_SKU_001',
      source_product_name:'Synthetic Glass Cup', source_quantity:10, source_unit:'Cái',
      source_unit_price:90000, source_sell_price:90000, source_line_total:900000,
      raw_item_json:'{"synthetic":true}', payload_hash:mnKvHash_({line:runId}),
      source_file_id:sourceFileId, source_row_number:2, order_line_uid:runId + '_LINE_UID'});
    const kvCustomerPayload = {source_scope_code:'MN_PPTANSAIGON',
      source_created_branch:'MN_PPTANSAIGON', source_customer_code:runId + '_KV_CUS',
      source_customer_name:'Synthetic KV Customer', source_phone:'0901111222'};
    put('KVSourceCustomers', kvCustomerId, {source_system:'KIOTVIET',
      source_scope_code:'MN_PPTANSAIGON', source_customer_code:runId + '_KV_CUS',
      source_created_branch:'MN_PPTANSAIGON', source_customer_name:'Synthetic KV Customer',
      source_phone:'0901111222', current_payload_json:JSON.stringify(kvCustomerPayload),
      current_payload_hash:mnKvHash_(kvCustomerPayload), first_imported_at:iso,
      last_imported_at:iso, last_seen_batch_id:batchId, source_file_id:sourceFileId,
      source_row_number:3});
    put('KVSourceCustomerVersions', kvCustomerVersionId, {kv_customer_id:kvCustomerId,
      version_number:1, payload_json:JSON.stringify(kvCustomerPayload),
      payload_hash:mnKvHash_(kvCustomerPayload), captured_at:iso,
      change_type:'FIRST_IMPORT', import_batch_id:batchId, source_file_id:sourceFileId});
    updateTracked('KVSourceCustomers', kvCustomerId, {current_version_id:kvCustomerVersionId},
      actor, 'Synthetic source customer version link');
    check('KiotViet source archive/version/scope',
      MN_DB.byId('KVSourceOrders', kvOrderId).current_version_id === kvVersionId &&
      MN_DB.byId('KVSourceCustomers', kvCustomerId).current_version_id === kvCustomerVersionId &&
      MN_DB.byId('KVSourceOrders', kvOrderId).source_scope_code === 'MN_PPTANSAIGON');
    check('KiotViet source customer is not auto-created/linked as internal CRM',
      !MN_DB.all('Customers').some(x => String(x.customer_code) === runId + '_KV_CUS') &&
      !MN_DB.all('KVCustomerLinks').some(x => String(x.kv_customer_id) === kvCustomerId));
    expectReject('KiotViet rejects other branch/scope', () => put('KVImportBatches',
      runId + '_KV_BAD_SCOPE', {source_system:'KIOTVIET', source_scope_code:'OTHER_BRANCH',
        import_method:'MANUAL', started_at:iso, total_records:0, success_count:0,
        unchanged_count:0, changed_count:0, error_count:0, batch_status:'COMPLETED'}),
      'Chỉ được import scope MN_PPTANSAIGON');

    // 5. Internal sales order with immutable pricing/tax/recipient snapshots.
    const orderId = runId + '_ORDER';
    const orderItemId = runId + '_ORDER_ITEM';
    const subtotal = 1000000, taxAmount = 100000, deliveryFee = 20000;
    const grandTotal = subtotal + taxAmount + deliveryFee;
    const orderRow = {order_code:runId + '_ORDER_CODE', customer_id:crm.customerId,
      sales_user_id:salesId, created_by:actor, address_id:crm.addressId,
      order_source:'SALES', order_date:iso, confirmed_at:iso,
      recipient_snapshot_json:JSON.stringify({name:'Synthetic Receiver',phone:'0901234567',
        address:'100 Đường Kiểm Thử, Quận 1, TP Hồ Chí Minh'}),
      pricing_snapshot_json:JSON.stringify({price_list_id:priceListId,unit_price:100000,
        quantity:10,subtotal:subtotal,discount:0}),
      tax_snapshot_json:JSON.stringify({tax_rule_id:runId + '_TAX',rate:0.1,
        tax_included:false,tax_amount:taxAmount}),
      delivery_fee_snapshot_json:JSON.stringify({fee_rule_id:runId + '_DELIVERY_FEE',
        delivery_fee:deliveryFee}), subtotal:subtotal, discount_amount:0,
      tax_amount:taxAmount, delivery_fee:deliveryFee, grand_total:grandTotal,
      paid_amount_cache:0, payment_status:'UNPAID', fulfillment_status:'PENDING',
      delivery_status:'PENDING', updated_at:iso};
    put('SalesOrders', orderId, orderRow);
    put('SalesOrderItems', orderItemId, {sales_order_id:orderId, product_id:productId,
      sku_snapshot:runId + '_SKU_001', product_name_snapshot:'Synthetic Glass Cup',
      unit_id:unitId, unit_snapshot:'Cái', quantity_ordered:10, quantity_confirmed:10,
      quantity_delivered:0, quantity_returned:0, unit_price:100000,
      discount_amount:0, tax_rate:0.1, tax_amount:taxAmount, line_total:subtotal + taxAmount,
      kv_reference_sku:runId + '_SKU_001', line_status:'CONFIRMED'});
    put('SalesOrderEvents', runId + '_ORDER_CREATED_EVENT', {sales_order_id:orderId,
      event_type:'CREATED', new_value_json:JSON.stringify({order_code:runId + '_ORDER_CODE'}),
      event_at:iso, event_by:actor, reason:'Synthetic E2E test'});
    expectReject('Order rejects another customer address', () => put('SalesOrders',
      runId + '_ORDER_BAD_ADDRESS', Object.assign({}, orderRow, {
        order_code:runId + '_ORDER_BAD_ADDRESS', customer_id:crm.customerId,
        address_id:otherAddressId
      })), 'Địa chỉ giao hàng phải thuộc đúng khách hàng');
    expectReject('Order item rejects over-delivery', () => MN_DB.update('SalesOrderItems',
      orderItemId, {quantity_delivered:11}, actor, 'Negative synthetic test'),
      'Số lượng giao không được vượt số lượng đã xác nhận');
    expectReject('Sales rejects duplicate active Sales owner', () => put('SalesAssignments',
      runId + '_DUP_ASSIGNMENT', {customer_id:crm.customerId, sales_user_id:driverId,
        assigned_at:iso, reason:'Invalid duplicate current assignment', is_current:true}),
      'UNIQUE ACTIVE');

    // 6. Inbound reservation is not physical stock; receipt creates accepted stock.
    const warehouse = runId + '_WAREHOUSE';
    const stockReceipt = runId + '_STOCK_RECEIPT';
    const stockReceiptItem = runId + '_STOCK_RECEIPT_ITEM';
    put('Warehouses', warehouse, {warehouse_code:runId + '_WH',
      warehouse_name:'Synthetic Test Warehouse', address_text:'Synthetic address',
      manager_user_id:warehouseId, status:'ACTIVE', created_at:iso, updated_at:iso});
    const inboundReservation = runId + '_INBOUND_RESERVATION';
    put('InboundReservations', inboundReservation, {kv_item_id:kvItemId,
      order_item_id:orderItemId, quantity_committed:10, quantity_received_linked:0,
      reservation_status:'ACTIVE', created_at:iso, created_by:warehouseId,
      reason:'Synthetic order-linked inbound reservation'});
    check('Inbound reservation does not increase physical stock',
      !MN_DB.all('StockMovements').some(x => String(x.product_id) === productId));
    put('StockReceipts', stockReceipt, {receipt_code:runId + '_RECEIPT',
      warehouse_id:warehouse, source_type:'KV_ORDER', source_reference_id:kvOrderId,
      received_at:iso, received_by:warehouseId, checked_by:actor,
      receipt_status:'ACCEPTED', created_at:iso, updated_at:iso});
    put('StockReceiptItems', stockReceiptItem, {receipt_id:stockReceipt,
      product_id:productId, source_kv_item_id:kvItemId, quantity_expected:10,
      quantity_received:10, quantity_damaged:0, quantity_rejected:0, unit_id:unitId});
    put('StockMovements', runId + '_STOCK_RECEIPT_MOVEMENT', {warehouse_id:warehouse,
      product_id:productId, movement_type:'RECEIPT', quantity_change:10,
      quantity_before:0, quantity_after:10, reference_type:'STOCK_RECEIPT',
      reference_id:stockReceiptItem, movement_at:iso, performed_by:warehouseId,
      reason:'Accepted synthetic receipt'});
    updateTracked('InboundReservations', inboundReservation, {
      quantity_received_linked:10, reservation_status:'CONVERTED'
    }, warehouseId, 'Synthetic receipt conversion');
    check('Receipt converts inbound commitment into physical stock',
      MN_DB.byId('InboundReservations', inboundReservation).reservation_status === 'CONVERTED' &&
      MN_DB.all('StockMovements').some(x => x.reference_id === stockReceiptItem &&
        x.quantity_change === 10 && x.quantity_after === 10));
    expectReject('Stock movement rejects inconsistent balance', () => put('StockMovements',
      runId + '_BAD_STOCK_MOVEMENT', {warehouse_id:warehouse, product_id:productId,
        movement_type:'RECEIPT', quantity_change:10, quantity_before:0, quantity_after:9,
        reference_type:'TEST', reference_id:stockReceiptItem, movement_at:iso}),
      'quantity_after phải bằng');

    // 7. Allocate accepted stock and prepare a delivery trip.
    const allocationId = runId + '_ALLOCATION';
    put('Allocations', allocationId, {receipt_item_id:stockReceiptItem,
      order_item_id:orderItemId, quantity_allocated:10, quantity_fulfilled:0,
      quantity_released:0, allocation_status:'RESERVED', allocated_at:iso,
      allocated_by:warehouseId, notes:'Synthetic allocation'});
    put('AllocationEvents', runId + '_ALLOC_EVENT', {allocation_id:allocationId,
      event_type:'ALLOCATE', quantity_change:10, quantity_before:0, quantity_after:10,
      reference_type:'ORDER_ITEM', reference_id:orderItemId, event_at:iso,
      event_by:warehouseId, event_payload_json:'{"synthetic":true}'});
    put('StockReservations', runId + '_STOCK_RESERVATION', {warehouse_id:warehouse,
      product_id:productId, order_item_id:orderItemId, quantity_reserved:10,
      quantity_fulfilled:0, quantity_released:0, reserved_at:iso,
      reserved_by:warehouseId, reservation_status:'ACTIVE'});
    const vehicleId = runId + '_VEHICLE';
    put('Vehicles', vehicleId, {vehicle_code:runId + '_VAN',
      vehicle_type:'VAN', payload_capacity_kg:1000, volume_capacity_m3:10,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    const shipmentId = runId + '_SHIPMENT';
    const shipmentItemId = runId + '_SHIPMENT_ITEM';
    put('Shipments', shipmentId, {shipment_code:runId + '_SHIP_CODE',
      warehouse_id:warehouse, vehicle_id:vehicleId, driver_user_id:driverId,
      planned_departure_at:iso, total_weight_kg:50,
      route_json:JSON.stringify([{order_id:orderId}]), shipment_status:'IN_TRANSIT',
      gps_share_started_at:iso, created_by:actor});
    put('ShipmentItems', shipmentItemId, {shipment_id:shipmentId,
      sales_order_id:orderId, order_item_id:orderItemId,
      quantity_loaded:10, quantity_delivered:0, quantity_failed:0,
      quantity_returned:0, delivery_status:'IN_TRANSIT'});
    const fileId = runId + '_POD_FILE';
    put('Files', fileId, {file_name:runId + '_proof.jpg', mime_type:'image/jpeg',
      storage_provider:'SYNTHETIC_TEST', storage_file_id:runId + '_BLOB',
      file_size_bytes:128, uploaded_by:driverId, uploaded_at:iso});
    put('DeliveryProofs', runId + '_POD', {shipment_item_id:shipmentItemId,
      proof_type:'SIGNATURE', file_id:fileId, captured_at:iso, captured_by:driverId,
      customer_confirmed_by:'Synthetic Receiver', note:'Synthetic proof'});
    put('DriverLocationLogs', runId + '_GPS', {shipment_id:shipmentId,
      driver_user_id:driverId, latitude:10.7769, longitude:106.7009,
      accuracy_m:8, recorded_at:iso});
    check('Allocation and delivery records linked to same order line',
      MN_DB.byId('Allocations', allocationId).order_item_id === orderItemId &&
      MN_DB.byId('ShipmentItems', shipmentItemId).order_item_id === orderItemId &&
      MN_DB.byId('DeliveryProofs', runId + '_POD').shipment_item_id === shipmentItemId);

    // 8. Successful delivery, payment allocation, independent ledgers and loyalty.
    updateTracked('ShipmentItems', shipmentItemId, {quantity_delivered:10,
      delivery_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    updateTracked('SalesOrderItems', orderItemId, {quantity_delivered:10,
      line_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    updateTracked('Allocations', allocationId, {quantity_fulfilled:10,
      allocation_status:'FULFILLED'}, warehouseId, 'Synthetic fulfillment');
    updateTracked('StockReservations', runId + '_STOCK_RESERVATION', {
      quantity_fulfilled:10, reservation_status:'FULFILLED'
    }, warehouseId, 'Synthetic fulfillment');
    updateTracked('SalesOrders', orderId, {fulfillment_status:'FULFILLED',
      delivery_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    put('SalesOrderEvents', runId + '_ORDER_DELIVERED_EVENT', {sales_order_id:orderId,
      event_type:'DELIVERED', new_value_json:'{"delivery_status":"DELIVERED"}',
      event_at:iso, event_by:driverId, reason:'Synthetic proof-of-delivery'});
    check('Delivery quantities reconcile to confirmed order quantity',
      MN_DB.byId('SalesOrderItems', orderItemId).quantity_delivered === 10 &&
      MN_DB.byId('ShipmentItems', shipmentItemId).quantity_delivered === 10);

    const receiptId = runId + '_CUSTOMER_RECEIPT';
    put('Receipts', receiptId, {receipt_code:runId + '_PAYMENT',
      customer_id:crm.customerId, received_by:actor, received_at:iso,
      payment_method:'BANK_TRANSFER', amount:grandTotal,
      transaction_reference:runId + '_BANK_REF', receipt_status:'CONFIRMED'});
    put('ReceiptAllocations', runId + '_RECEIPT_ALLOCATION', {receipt_id:receiptId,
      sales_order_id:orderId, allocated_amount:grandTotal, allocated_at:iso,
      allocated_by:actor, status:'ALLOCATED'});
    put('PaymentEvents', runId + '_PAYMENT_EVENT', {receipt_id:receiptId,
      event_type:'CONFIRMED', amount_change:grandTotal,
      new_value_json:JSON.stringify({status:'CONFIRMED',amount:grandTotal}),
      event_at:iso, event_by:actor, reason:'Synthetic payment confirmation'});
    updateTracked('SalesOrders', orderId, {paid_amount_cache:grandTotal,
      payment_status:'PAID'}, actor, 'Synthetic full payment');
    put('CustomerLedger', runId + '_CUSTOMER_DEBIT', {customer_id:crm.customerId,
      sales_order_id:orderId, entry_type:'DEBIT', amount:grandTotal,
      balance_effect:grandTotal, entry_at:iso, reference_type:'SALES_ORDER',
      reference_id:orderId, description:'Synthetic sale', created_by:actor});
    put('CustomerLedger', runId + '_CUSTOMER_CREDIT', {customer_id:crm.customerId,
      sales_order_id:orderId, receipt_id:receiptId, entry_type:'CREDIT',
      amount:grandTotal, balance_effect:-grandTotal, entry_at:iso,
      reference_type:'RECEIPT', reference_id:receiptId,
      description:'Synthetic full payment', created_by:actor});
    put('SupplierLedger', runId + '_SUPPLIER_DEBIT', {counterparty_code:'MN_COMPANY',
      kv_order_id:kvOrderId, entry_type:'DEBIT', amount:900000,
      balance_effect:900000, entry_at:iso, reference_code:runId + '_KV_CODE',
      description:'Synthetic company payable', created_by:actor});
    check('Customer and supplier ledgers remain separate',
      MN_DB.all('CustomerLedger').filter(x => String(x.customer_id) === String(crm.customerId) &&
        String(x.sales_order_id || '') === orderId).length === 2 &&
      MN_DB.all('SupplierLedger').some(x => x.kv_order_id === kvOrderId) &&
      !MN_SCHEMA.table('CustomerLedger').columns.some(c => c.name === 'kv_order_id'));

    const eligibleAmount = subtotal - 0;
    const earnedPoints = Math.floor(eligibleAmount / 100000);
    check('Loyalty gate: delivery and full payment both satisfied',
      MN_DB.byId('SalesOrders', orderId).delivery_status === 'DELIVERED' &&
      MN_DB.byId('SalesOrders', orderId).payment_status === 'PAID' &&
      earnedPoints === 10);
    put('LoyaltyPrograms', runId + '_LOYALTY_PROGRAM', {
      program_code:runId + '_LOYALTY', program_name:'Synthetic 100k per point',
      program_issuer:'NPP_INTERNAL', currency_basis:'VND', base_amount_per_point:100000,
      qualifying_event:'DELIVERED_AND_FULLY_PAID',
      requires_successful_delivery:true, requires_full_payment:true,
      valid_from:iso, program_status:'ACTIVE'
    });
    put('PointTransactions', runId + '_POINT_EARN', {customer_id:crm.customerId,
      sales_order_id:orderId, transaction_type:'EARN', points_change:earnedPoints,
      points_before:0, points_after:earnedPoints, eligible_amount:eligibleAmount,
      transaction_at:iso, reference_id:orderId, reason:'Synthetic eligible order'});
    put('RewardCatalog', runId + '_REWARD', {reward_code:runId + '_REWARD_CODE',
      reward_name:'Synthetic Voucher', reward_type:'VOUCHER', points_required:5,
      reward_value:50000, stock_quantity:10, valid_from:iso, status:'ACTIVE'});
    put('RewardRedemptions', runId + '_REDEMPTION', {redemption_code:runId + '_REDEEM',
      customer_id:crm.customerId, reward_id:runId + '_REWARD', points_used:5,
      reward_value:50000, redeemed_at:iso, processed_by:actor,
      redemption_status:'APPROVED', notes:'Synthetic redemption'});
    put('PointTransactions', runId + '_POINT_REDEEM', {customer_id:crm.customerId,
      sales_order_id:orderId, transaction_type:'REDEEM', points_change:-5,
      points_before:10, points_after:5, transaction_at:iso,
      reference_id:runId + '_REDEEM', reason:'Synthetic reward redemption'});
    expectReject('Loyalty rejects inconsistent point balance', () => put('PointTransactions',
      runId + '_BAD_POINTS', {customer_id:crm.customerId, sales_order_id:orderId,
        transaction_type:'EARN', points_change:10, points_before:0, points_after:9,
        transaction_at:iso}), 'points_after phải bằng');

    // 9. VAT request, invoice metadata, operational backlog and notifications.
    const vatRequestId = runId + '_VAT_REQUEST';
    put('VATRequests', vatRequestId, {request_code:runId + '_VAT',
      sales_order_id:orderId, customer_id:crm.customerId, requested_by:actor,
      requested_at:iso, tax_name:'Synthetic Test Customer',
      tax_code:'012345678901', tax_address:'100 Đường Kiểm Thử, TP Hồ Chí Minh',
      tax_email:'synthetic@example.invalid', invoice_amount:grandTotal,
      request_status:'APPROVED', reviewed_by:actor, reviewed_at:iso});
    put('EInvoices', runId + '_EINVOICE', {vat_request_id:vatRequestId,
      provider_code:'SYNTHETIC_TEST', provider_invoice_id:runId + '_PROVIDER',
      invoice_number:runId + '_INV', issued_at:iso, invoice_amount:grandTotal,
      invoice_status:'ISSUED', created_by:actor});
    put('WorkSchedules', runId + '_WORK_SCHEDULE', {user_id:salesId,
      work_date:date, shift_code:'DAY', is_working_day:true,
      start_time:'08:00', end_time:'17:00', approved_by:actor,
      schedule_status:'APPROVED', notes:'Synthetic test schedule'});
    put('SubmissionBatches', runId + '_SUBMISSION_BATCH', {
      batch_code:runId + '_SUBMIT', submission_date:date, sales_user_id:salesId,
      submission_mode:'INDIVIDUAL', total_orders:1, total_cartons:1,
      total_quantity:10, created_by:actor, approved_by:actor,
      submitted_at:iso, batch_status:'APPROVED', notes:'Synthetic backlog submission'});
    put('SalesBacklog', runId + '_BACKLOG', {sales_order_id:orderId,
      sales_user_id:salesId, eligible_quantity:10, eligible_cartons:1,
      backlog_status:'SUBMITTED', eligible_at:iso, submitted_at:iso,
      submission_batch_id:runId + '_SUBMISSION_BATCH'});
    put('SubmissionBatchItems', runId + '_SUBMISSION_ITEM', {
      submission_batch_id:runId + '_SUBMISSION_BATCH', sales_order_id:orderId,
      sales_user_id:salesId, quantity_submitted:10, cartons_submitted:1,
      created_at:iso});
    put('Notifications', runId + '_NOTIFICATION', {user_id:salesId,
      notification_type:'ORDER_DELIVERED', title:'Synthetic order delivered',
      message:'Synthetic test notification', entity_type:'SalesOrder',
      entity_id:orderId, created_at:iso, notification_status:'UNREAD'});
    check('VAT, invoice, backlog, submission and notification links',
      MN_DB.all('EInvoices').some(x => x.vat_request_id === vatRequestId) &&
      MN_DB.all('SalesBacklog').some(x => x.sales_order_id === orderId) &&
      MN_DB.all('Notifications').some(x => x.entity_id === orderId));

    // 10. Promotion lifecycle: notice -> campaign/rule -> evaluation/claim -> dispatch.
    const noticeId = runId + '_PROMO_NOTICE';
    const campaignId = runId + '_CAMPAIGN';
    const ruleId = runId + '_PROMO_RULE';
    const benefitId = runId + '_PROMO_BENEFIT';
    put('PromotionNotices', noticeId, {notice_code:runId + '_NOTICE',
      notice_version:1, issuer_name:'Synthetic Issuer', brand_name:'Synthetic Brand',
      notice_title:'Synthetic test promotion', received_at:iso, review_status:'RECEIVED',
      source_checksum:runId + '_CHECKSUM', source_format:'SYNTHETIC',
      transcription_text:'Synthetic-only test'});
    put('PromotionCampaigns', campaignId, {notice_id:noticeId,
      campaign_code:runId + '_CAMPAIGN_CODE', campaign_version:1,
      campaign_name:'Synthetic Campaign', campaign_type:'OTHER', stacking_mode:'UNCONFIRMED',
      campaign_priority:1, campaign_status:'DRAFT', source_rule_completeness:'PARTIAL',
      created_at:iso, created_by:actor, updated_at:iso});
    put('PromotionWindows', runId + '_PROMO_WINDOW', {campaign_id:campaignId,
      window_type:'ORDER', starts_at:iso, ends_at:new Date(now.getTime()+86400000).toISOString(),
      is_hard_deadline:true, window_status:'ACTIVE'});
    put('PromotionRules', ruleId, {campaign_id:campaignId,
      rule_code:runId + '_MIN_ORDER', rule_name:'Synthetic minimum order',
      rule_type:'MIN_ORDER', rule_group:'SYNTHETIC', priority:1,
      conditions_json:'{"minimum_amount":100000}', calculation_json:'{}',
      requires_manual_confirmation:true, rule_status:'DRAFT',
      created_at:iso, created_by:actor});
    put('PromotionRuleProducts', runId + '_PROMO_PRODUCT', {
      promotion_rule_id:ruleId, product_id:productId, source_sku:runId + '_SKU_001',
      match_mode:'INTERNAL_PRODUCT', min_quantity:1, is_gift_eligible:false});
    put('PromotionBenefits', benefitId, {promotion_rule_id:ruleId,
      benefit_type:'DIRECT_DISCOUNT', benefit_amount:10000,
      fulfillment_method:'ORDER_DISCOUNT', is_confirmed:true,
      source_wording:'Synthetic test benefit'});
    put('PromotionStackingRules', runId + '_STACKING', {campaign_id:campaignId,
      other_campaign_code:'SYNTH_OTHER', compatibility:'UNCONFIRMED',
      precedence:1, review_status:'PENDING'});
    put('PromotionAudienceRules', runId + '_AUDIENCE', {campaign_id:campaignId,
      audience_type:'CUSTOMER_TYPE', customer_type:'RETAIL',
      include_customer_ids_json:JSON.stringify([crm.customerId]),
      exclude_customer_ids_json:'[]', is_confirmed:true});
    put('CustomerChannelPreferences', runId + '_CHANNEL_PREF', {
      customer_id:crm.customerId, contact_id:crm.contactId, channel:'IN_APP',
      consent_status:'UNKNOWN', consent_source:'SYNTHETIC_TEST',
      is_preferred:false, quiet_hours_json:'{}', updated_at:iso, updated_by:actor});
    const dispatchId = runId + '_DISPATCH';
    put('PromotionDispatches', dispatchId, {campaign_id:campaignId,
      dispatch_name:'Synthetic in-app dispatch', channel:'IN_APP',
      audience_snapshot_json:JSON.stringify([crm.customerId]),
      scheduled_at:iso, started_at:iso, completed_at:iso,
      dispatch_status:'COMPLETED', dispatch_status:'COMPLETED', target_count:1, sent_count:1, failed_count:0, created_by:actor});
    put('PromotionDeliveryLogs', runId + '_PROMO_DELIVERY', {
      promotion_dispatch_id:dispatchId, campaign_id:campaignId,
      customer_id:crm.customerId, contact_id:crm.contactId, channel:'IN_APP',
      destination_snapshot:'Synthetic in-app inbox',
      message_template_code:'SYNTH_PROMO', message_snapshot:'Synthetic promotion notice',
      delivery_status:'SENT', attempt_number:1, sent_at:iso, operator_user_id:actor});
    const evaluationId = runId + '_PROMO_EVALUATION';
    put('PromotionOrderEvaluations', evaluationId, {campaign_id:campaignId,
      sales_order_id:orderId, customer_id:crm.customerId, evaluated_at:iso,
      evaluation_version:1, eligibility_status:'ELIGIBLE',
      matched_rule_codes_json:JSON.stringify([runId + '_MIN_ORDER']),
      benefits_snapshot_json:JSON.stringify([{benefit_id:benefitId,amount:10000}]),
      stacking_result_json:'{"status":"UNCONFIRMED"}',
      eligible_order_amount:subtotal, evidence_json:'{"synthetic":true}'});
    put('PromotionClaims', runId + '_PROMO_CLAIM', {campaign_id:campaignId,
      promotion_benefit_id:benefitId, promotion_evaluation_id:evaluationId,
      customer_id:crm.customerId, sales_order_id:orderId,
      claim_code:runId + '_CLAIM', claim_type:'DISCOUNT', claim_quantity:1,
      claim_value:10000, claim_status:'APPROVED', issued_at:iso, evidence_json:'{"synthetic":true}'});
    check('Promotion notice-to-campaign-to-claim and dispatch chain',
      MN_DB.all('PromotionClaims').some(x => x.promotion_evaluation_id === evaluationId) &&
      MN_DB.all('PromotionDeliveryLogs').some(x => x.promotion_dispatch_id === dispatchId));

    // 11. Final relational audit while fixtures still exist.
    const relational = mnAuditRelationalIntegrityReadOnly({maxFindings:100});
    check('Relational integrity audit passes with synthetic fixtures',
      relational.success && relational.findingCount === 0,
      JSON.stringify(relational.checks));
    const identifier = mnAuditIdentifierColumnsReadOnly({maxFindings:100});
    check('Identifier columns remain TEXT/Plain text with synthetic fixtures',
      identifier.success && identifier.findingCount === 0,
      'identifier findings=' + identifier.findingCount);
    check('KiotViet normalizer unit tests',
      mnRunKiotVietCustomerNormalizerTests().success);

  } catch (e) {
    failures.push({test:'UNEXPECTED_EXCEPTION', detail:String(e && e.stack || e)});
  } finally {
    cleanup();
  }

  const serviceCoverage = {
    exercisedServices:['MN_DB.insert/update/validation/journal/audit',
      'mnCrmCreateCustomer','mnCrmAssignSalesOwner',
      'mnRunKiotVietCustomerNormalizerTests',
      'mnAuditRelationalIntegrityReadOnly','mnAuditIdentifierColumnsReadOnly'],
    simulatedByRepositoryFixtures:['catalog/pricing/tax/delivery-fee snapshots',
      'internal sales order and order events',
      'KiotViet source order/item/customer archive and versions',
      'inbound reservation/receipt/stock movement/allocation',
      'shipment/proof/GPS',
      'receipt/payment allocation/customer ledger/supplier ledger',
      'loyalty earn/redeem',
      'VAT/e-invoice',
      'sales backlog/submission/notification',
      'promotion notice/campaign/rules/benefits/evaluation/claim/dispatch'],
    implementationGap:'Order, stock, allocation, shipment, payment, ledger, loyalty, VAT, backlog and promotion orchestration services are not yet implemented in this repository. Their rows are created through MN_DB in this synthetic test; this validates schema, FKs and declared invariants, not the future UI/API workflow or authorization end-to-end.'
  };
  const result = {
    success:failures.length===0 && cleanupIssues.length===0,
    testRunId:runId,
    workbookName:ss.getName(),
    syntheticOnly:true,
    productionTouched:false,
    kiotVietWriteback:false,
    businessRowsCleaned:cleanupIssues.length===0,
    syntheticAuditRowsPurged:true,
    transactionJournalEvidenceRetained:true,
    passedCount:passed.length,
    failureCount:failures.length,
    cleanupIssueCount:cleanupIssues.length,
    passed:passed,
    failures:failures,
    cleanupIssues:cleanupIssues,
    serviceCoverage:serviceCoverage
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/** Editor-friendly one-click runner; the detailed result is compact enough for Logs. */
function mnRunSyntheticBusinessFlowTestsAndLog() {
  return mnRunSyntheticBusinessFlowTests();
}


/* ================= SOURCE: gas/db/services/15_SyntheticBusinessFlowStages.gs ================= */

/**
 * Resumable synthetic business-flow test. Each stage is a separate GAS execution.
 * Only TEST_MN_PPTANSAIGON_DB_ workbooks are accepted. No KV writeback or external messages.
 * TransactionJournal is intentionally retained; synthetic business rows and AuditLogs are cleaned.
 */
function mnSyntheticStageTables_() { return ["Customers","CustomerContacts","CustomerAddresses","SalesAssignments","Users","Roles","Permissions","UserRoles","RolePermissions","Categories","Units","Products","PriceLists","PriceListItems","TaxRules","DeliveryFeeRules","KVImportBatches","KVSourceFiles","KVSourceOrders","KVSourceOrderVersions","KVSourceItems","KVSourceCustomers","KVSourceCustomerVersions","SalesOrders","SalesOrderItems","SalesOrderEvents","Warehouses","InboundReservations","StockReceipts","StockReceiptItems","StockMovements","Allocations","AllocationEvents","StockReservations","Vehicles","Shipments","ShipmentItems","Files","DeliveryProofs","DriverLocationLogs","Receipts","ReceiptAllocations","PaymentEvents","CustomerLedger","SupplierLedger","LoyaltyPrograms","PointTransactions","RewardCatalog","RewardRedemptions","VATRequests","EInvoices","WorkSchedules","SubmissionBatches","SalesBacklog","SubmissionBatchItems","Notifications","PromotionNotices","PromotionCampaigns","PromotionWindows","PromotionRules","PromotionRuleProducts","PromotionBenefits","PromotionStackingRules","PromotionAudienceRules","CustomerChannelPreferences","PromotionDispatches","PromotionDeliveryLogs","PromotionOrderEvaluations","PromotionClaims"]; }


/** Roll back only the failed synthetic stage; preserve earlier completed stages. */
function mnSyntheticRollbackActiveStage_(state, props) {
  const journal=state.activeStageJournal;
  if(!journal || !journal.stage) return {success:false,reason:'Không có stage journal; từ chối rollback mù.'};
  const ss=mnDb_(), failures=[], entityIds={};
  // Remove rows created by this stage, in reverse insertion order.
  (journal.created||[]).slice().reverse().forEach(item=>{
    entityIds[String(item.id)]=true;
    try {
      const def=MN_SCHEMA.table(item.table), sh=ss.getSheetByName(item.table);
      if(!sh || sh.getLastRow()<2) return;
      const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
      const ix=headers.indexOf(def.pk);
      if(ix<0) throw new Error('Missing PK '+item.table+'.'+def.pk);
      for(let r=sh.getLastRow();r>=2;r--) if(String(sh.getRange(r,ix+1).getDisplayValue())===String(item.id)) {
        sh.deleteRow(r); entityIds[String(item.id)]=true; break;
      }
    } catch(e) { failures.push({table:item.table,id:item.id,error:String(e&&e.message||e)}); }
  });
  // Restore pre-stage snapshots for rows updated by this stage.
  Object.keys(journal.updated||{}).reverse().forEach(key=>{
    const item=journal.updated[key];
    try {
      const def=MN_SCHEMA.table(item.table), old=item.row||{}, id=old[def.pk];
      if(id===undefined || id===null) throw new Error('Snapshot thiếu PK');
      entityIds[String(id)]=true;
      const sh=ss.getSheetByName(item.table);
      if(!sh || sh.getLastRow()<2) throw new Error('Không tìm thấy bảng hoặc dữ liệu để khôi phục');
      const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
      const pkIndex=headers.indexOf(def.pk);
      if(pkIndex<0) throw new Error('Thiếu PK '+item.table+'.'+def.pk);
      let rowNumber=0;
      for(let r=sh.getLastRow();r>=2;r--) {
        if(String(sh.getRange(r,pkIndex+1).getDisplayValue())===String(id)) { rowNumber=r; break; }
      }
      if(!rowNumber) throw new Error('Không tìm thấy bản ghi cần khôi phục: '+id);
      const current=sh.getRange(rowNumber,1,1,headers.length).getValues()[0];
      const restored=current.slice();
      headers.forEach((name,i)=>{
        if(Object.prototype.hasOwnProperty.call(old,name)) restored[i]=old[name];
      });
      // Restore the raw pre-stage row directly. MN_DB.update is intentionally avoided:
      // its FK/audit validation can reject a valid snapshot when rollback actor is absent.
      sh.getRange(rowNumber,1,1,headers.length).setValues([restored]);
      entityIds[String(id)]=true;
    } catch(e) { failures.push({table:item.table,id:key,error:String(e&&e.message||e)}); }
  });
  // Remove audit rows tied to entities created/changed by the failed stage; keep TransactionJournal.
  try {
    const sh=ss.getSheetByName('AuditLogs');
    if(sh && sh.getLastRow()>1) {
      const values=sh.getDataRange().getDisplayValues(), headers=values[0];
      const ix=headers.indexOf('entity_id');
      if(ix>=0) for(let r=values.length-1;r>=1;r--) if(entityIds[String(values[r][ix])]) sh.deleteRow(r+1);
    }
  } catch(e) { failures.push({table:'AuditLogs',error:String(e&&e.message||e)}); }
  SpreadsheetApp.flush();
  const result={success:failures.length===0,stage:journal.stage,createdCount:(journal.created||[]).length,
    restoredCount:Object.keys(journal.updated||{}).length,failures:failures,earlierStagesPreserved:true,
    transactionJournalEvidenceRetained:true};
  if(result.success) {
    state.activeStageJournal=null;
    state.rollbackFailed=false; state.rollbackFailures=[];
    state.completedStages=(state.completedStages||[]).filter(x=>x!==journal.stage);
    state.failures=[]; state.lastStageRollbackAt=new Date().toISOString();
    props.setProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1',JSON.stringify(state));
  } else {
    state.rollbackFailed=true; state.rollbackFailures=failures;
    props.setProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1',JSON.stringify(state));
  }
  return result;
}

function mnRunSyntheticBusinessFlowStage(stageName, cleanupRunId) {
  const orderedStages = ['FOUNDATION','OPERATIONS','FINANCE','AUDIT_RELATIONAL','AUDIT_IDENTIFIERS'];
  const allowed = orderedStages.concat(['CLEANUP']);
  const stage = String(stageName || '').toUpperCase();
  mnAssert_(allowed.indexOf(stage) >= 0, 'Stage không hợp lệ. Chọn: ' + allowed.join(', '));
  mnRegisterAllSchemas();
  const ss = mnDb_();
  mnAssert_(ss.getName().indexOf('TEST_MN_PPTANSAIGON_DB_') === 0,
    'TỪ CHỐI: chỉ được chạy trên workbook TEST_MN_PPTANSAIGON_DB_.');
  const props = PropertiesService.getScriptProperties();
  let state = {};
  const raw = props.getProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');
  if (raw) { try { state = JSON.parse(raw) || {}; } catch (e) { throw new Error('State kiểm thử hỏng; không tự ghi đè.'); } }
  const order = orderedStages;
  const stageIndex = order.indexOf(stage);
  if (stage === 'CLEANUP' && !state.runId && cleanupRunId) {
    mnAssert_(/^SYNTH_MN_[A-Za-z0-9_]+$/.test(String(cleanupRunId)),
      'Mã phiên cleanup không hợp lệ; chỉ chấp nhận tiền tố SYNTH_MN_.');
    state = {runId:String(cleanupRunId), workbookName:ss.getName(),
      completedStages:[], passed:[], failures:[], auditResults:{}};
  } else if (stage === 'FOUNDATION') {
    if (state.runId) throw new Error('Đã có phiên ' + state.runId + '. Hãy CLEANUP trước khi tạo phiên mới.');
    const now = new Date();
    state = {
      runId:'SYNTH_MN_' + Utilities.formatDate(now, MN.DEFAULT_TIMEZONE, 'yyyyMMdd_HHmmss') +
        '_' + mnId_().replace(/[^A-Za-z0-9]/g, '').slice(0,8).toUpperCase(),
      iso:now.toISOString(),
      date:Utilities.formatDate(now, MN.DEFAULT_TIMEZONE, 'yyyy-MM-dd'),
      workbookName:ss.getName(), completedStages:[], passed:[], failures:[],
      auditResults:{}, startedAt:now.toISOString()
    };
  } else {
    mnAssert_(!!state.runId, 'Chưa có phiên kiểm thử. Hãy chạy FOUNDATION trước hoặc truyền runId cho CLEANUP.');
    if (cleanupRunId && String(cleanupRunId) !== String(state.runId))
      throw new Error('runId cleanup không khớp phiên đang lưu; từ chối xóa nhầm dữ liệu.');
    if (stage !== 'CLEANUP') {
      const expected = order.slice(0, stageIndex);
      expected.forEach(x => mnAssert_(state.completedStages.indexOf(x) >= 0,
        'Chưa hoàn thành chặng ' + x + '. Phải chạy tuần tự.'));
    }
    mnAssert_(state.workbookName === ss.getName(), 'Phiên kiểm thử thuộc workbook khác.');
  }
  if(stage==='CLEANUP' && !cleanupRunId && (state.rollbackFailed || state.activeStageJournal))
    throw new Error('Không thể CLEANUP mặc định khi stage trước chưa rollback sạch. Hãy khôi phục stage hoặc dùng mnSyntheticCleanupRun(runId) nếu chủ động hủy toàn bộ phiên.');
  if (stage === 'CLEANUP') state.failures = [];
  const runId=state.runId, iso=state.iso, date=state.date, actor=runId+'_ADMIN';
  const now = new Date(iso || new Date().toISOString());
  const salesId=runId+'_SALES', driverId=runId+'_DRIVER', warehouseId=runId+'_WAREHOUSE_USER';
  const crmCustomer=MN_DB.all('Customers').find(x => String(x.customer_code) === runId+'_CUS_MAIN');
  const crm = crmCustomer ? {
    customerId:crmCustomer.customer_id,
    addressId:crmCustomer.default_address_id,
    contactId:(MN_DB.all('CustomerContacts').find(x => String(x.customer_id)===String(crmCustomer.customer_id) && x.is_primary===true) ||
      MN_DB.all('CustomerContacts').find(x => String(x.customer_id)===String(crmCustomer.customer_id)) || {}).contact_id
  } : null;
  const productId=runId+'_PRODUCT', unitId=runId+'_UNIT', categoryId=runId+'_CATEGORY';
  const priceListId=runId+'_PRICE_LIST', orderId=runId+'_ORDER', orderItemId=runId+'_ORDER_ITEM';
  const kvOrderId=runId+'_KV_ORDER', kvItemId=runId+'_KV_ITEM';
  const subtotal=1000000, taxAmount=100000, deliveryFee=20000, grandTotal=subtotal+taxAmount+deliveryFee;
  const warehouse=runId+'_WAREHOUSE', stockReceipt=runId+'_STOCK_RECEIPT';
  const stockReceiptItem=runId+'_STOCK_RECEIPT_ITEM', inboundReservation=runId+'_INBOUND_RESERVATION';
  const allocationId=runId+'_ALLOCATION', shipmentId=runId+'_SHIPMENT', shipmentItemId=runId+'_SHIPMENT_ITEM';
  const passed=state.passed, failures=state.failures;
  function save(){ props.setProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1', JSON.stringify(state)); }
  if(state.rollbackFailed && stage!=='CLEANUP')
    throw new Error('Rollback chặng trước chưa hoàn tất; không được chạy tiếp. Hãy kiểm tra state và xử lý cleanup.');
  if(stage!=='CLEANUP' && state.activeStageJournal)
    throw new Error('Phát hiện stage journal dở dang của '+state.activeStageJournal.stage+'. Hãy chạy mnSyntheticRollbackInterruptedStage() trước khi chạy lại.');
  if(stage!=='CLEANUP') { state.activeStageJournal={stage:stage,created:[],updated:{}}; save(); }
  function put(table,id,fields,writeActor) {
    const def=MN_SCHEMA.table(table), row=Object.assign({},fields||{});
    row[def.pk]=id;
    const effectiveActor=arguments.length>=4?writeActor:actor;
    const schemaNames=def.columns.map(col=>col.name);
    if(schemaNames.indexOf('created_at')>=0 && !row.created_at) row.created_at=iso;
    if(schemaNames.indexOf('updated_at')>=0 && !row.updated_at) row.updated_at=iso;
    if(schemaNames.indexOf('created_by')>=0 && effectiveActor && !row.created_by) row.created_by=effectiveActor;
    if(schemaNames.indexOf('updated_by')>=0 && effectiveActor && !row.updated_by) row.updated_by=effectiveActor;
    // Fixture preflight: required columns and enum domains are checked against the live schema.
    def.columns.forEach(col => {
      let value=row[col.name];
      let empty=value===undefined || value===null || value==='';
      if(empty && col.default!==undefined) { row[col.name]=col.default; value=col.default; empty=false; }
      if(col.required) mnAssert_(!empty,'FIXTURE_PREFLIGHT '+table+'.'+col.name+' is required');
      if(empty) return;
      const numeric=typeof value==='number' && Number.isFinite(value);
      if(['ID','TEXT','URL'].includes(col.type)) mnAssert_(typeof value==='string','FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be text');
      if(['INT','MONEY'].includes(col.type)) mnAssert_(numeric && Number.isInteger(value),'FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be integer');
      if(col.type==='DECIMAL') mnAssert_(numeric,'FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be numeric');
      if(col.type==='BOOL') mnAssert_(typeof value==='boolean','FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be boolean');
      if(col.type==='DATE') mnAssert_(typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value),'FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be YYYY-MM-DD');
      if(col.type==='TS') mnAssert_((value instanceof Date && !isNaN(value.getTime())) || (typeof value==='string' && !isNaN(Date.parse(value))),'FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be timestamp');
      if(col.type==='JSON') { mnAssert_(typeof value==='string','FIXTURE_PREFLIGHT '+table+'.'+col.name+' must be JSON text'); try { JSON.parse(value); } catch(e) { throw new Error('FIXTURE_PREFLIGHT '+table+'.'+col.name+' invalid JSON'); } }
      if(Array.isArray(col.enum)) mnAssert_(col.enum.indexOf(value)>=0,'FIXTURE_PREFLIGHT '+table+'.'+col.name+' invalid enum: '+value);
    });
    const existing=MN_DB.byId(table,id);
    mnAssert_(!existing,'FIXTURE_ID_COLLISION '+table+'.'+def.pk+'='+id+' already exists; refusing to journal/delete a pre-existing row.');
    const journal=state.activeStageJournal;
    if(journal) { journal.created.push({table:table,id:id}); save(); }
    const result=MN_DB.insert(table,row,effectiveActor);
    return result.data;
  }
  function updateTracked(table,id,patch,writeActor,reason) {
    const journal=state.activeStageJournal;
    if(journal) {
      const key=table+'::'+String(id);
      if(!journal.updated[key]) {
        const before=MN_DB.byId(table,id);
        if(before) { journal.updated[key]={table:table,row:before}; save(); }
      }
    }
    return MN_DB.update(table,id,patch,writeActor,reason);
  }
  function check(name,condition,detail) {
    if(condition) passed.push(name); else failures.push({test:name,detail:detail||'Assertion failed'});
  }
  function expectReject(name,fn,expectedText) {
    try { fn(); failures.push({test:name,detail:'Expected rejection but operation succeeded.'}); }
    catch(e) { const msg=String(e&&e.message||e);
      if(!expectedText || msg.indexOf(expectedText)>=0) passed.push(name);
      else failures.push({test:name,detail:'Rejected for unexpected reason: '+msg}); }
  }
  // Persist the run ID before the first fixture write so a hard timeout is recoverable.
  if (stage === 'FOUNDATION') save();
  try {
    if(stage==='FOUNDATION') {
      {
    // 1. Identity, role and permission foundation.
    put('Users', actor, {
      username:runId + '_admin', password_hash:'SYNTHETIC_ONLY_NOT_A_CREDENTIAL',
      user_type:'ADMIN', full_name:'Synthetic Test Admin', status:'ACTIVE',
      created_by:'', created_at:iso, updated_at:iso
    }, null);
    const salesId = runId + '_SALES';
    const driverId = runId + '_DRIVER';
    const warehouseId = runId + '_WAREHOUSE_USER';
    [salesId, driverId, warehouseId].forEach((id, i) => put('Users', id, {
      username:runId + '_user_' + i, password_hash:'SYNTHETIC_ONLY_NOT_A_CREDENTIAL',
      user_type:'STAFF', full_name:['Synthetic Sales','Synthetic Driver','Synthetic Warehouse'][i],
      phone:'0900000000' + (i + 1), status:'ACTIVE', created_at:iso, updated_at:iso
    }));
    const roleId = runId + '_ROLE_SALES';
    put('Roles', roleId, {role_code:runId + '_ROLE_SALES', role_name:'Synthetic Sales',
      is_system_role:false, status:'ACTIVE', created_at:iso, updated_at:iso});
    const permissionId = runId + '_PERM_ORDER_READ';
    put('Permissions', permissionId, {permission_code:runId + '_ORDER_READ',
      module_code:'ORDERS', action_code:'READ', status:'ACTIVE', created_at:iso, updated_at:iso});
    put('UserRoles', runId + '_USER_ROLE', {user_id:salesId, role_id:roleId,
      assigned_at:iso, assigned_by:actor, status:'ACTIVE'});
    put('RolePermissions', runId + '_ROLE_PERMISSION', {role_id:roleId,
      permission_id:permissionId, granted_at:iso, granted_by:actor, status:'ACTIVE'});
    check('RBAC user-role-permission links', 
      MN_DB.all('UserRoles').some(x => x.user_role_id === runId + '_USER_ROLE') &&
      MN_DB.all('RolePermissions').some(x => x.role_permission_id === runId + '_ROLE_PERMISSION'));

    // 2. CRM: create customer through the implemented CRM service.
    // Record CRM side effects even if the service throws halfway through its multi-row write.
    // The service creates parent first, then children; rollback reverses this journal to delete children first.
    const crmTrackedTables=['Customers','CustomerContacts','CustomerAddresses','SalesAssignments'];
    const crmBefore={};
    crmTrackedTables.forEach(t=>{const d=MN_SCHEMA.table(t);crmBefore[t]={};MN_DB.all(t).forEach(x=>{crmBefore[t][String(x[d.pk])]=true;});});
    let crm;
    try {
      crm = mnCrmCreateCustomer({
      customer_code:runId + '_CUS_MAIN',
      customer_name:'Synthetic Test Customer',
      customer_type:'RETAIL',
      customer_source:'SALES',
      tax_code:'012345678901',
      contact:{contact_name:'Synthetic Receiver', phone:'0901234567', is_primary:true},
      address:{recipient_name:'Synthetic Receiver', recipient_phone:'0901234567',
        province:'TP Hồ Chí Minh', district:'Quận 1', ward:'Phường Bến Nghé',
        address_line:'100 Đường Kiểm Thử', truck_access:true},
      salesUserId:salesId
      }, actor);
    } finally {
      crmTrackedTables.forEach(t=>{const d=MN_SCHEMA.table(t);MN_DB.all(t).forEach(x=>{const id=String(x[d.pk]);if(!crmBefore[t][id] && state.activeStageJournal && !state.activeStageJournal.created.some(y=>y.table===t&&String(y.id)===id)){state.activeStageJournal.created.push({table:t,id:id});}});});
      save();
    }
    const customer = MN_DB.byId('Customers', crm.customerId);
    const address = MN_DB.byId('CustomerAddresses', crm.addressId);
    check('CRM customer/contact/address/default-address', !!customer && !!address &&
      String(address.customer_id) === String(customer.customer_id) &&
      String(customer.default_address_id) === String(address.address_id));
    check('CRM Sales owner assignment', MN_DB.all('SalesAssignments').some(x =>
      String(x.customer_id) === String(crm.customerId) && x.is_current === true &&
      String(x.sales_user_id) === salesId));

    const otherCustomerId = runId + '_CUS_OTHER';
    put('Customers', otherCustomerId, {customer_code:runId + '_CUS_OTHER',
      customer_name:'Synthetic Other Customer', customer_type:'RETAIL',
      customer_source:'ADMIN', total_eligible_purchase:0, status:'ACTIVE',
      created_at:iso, updated_at:iso});
    const otherAddressId = runId + '_ADDR_OTHER';
    put('CustomerAddresses', otherAddressId, {customer_id:otherCustomerId,
      recipient_name:'Other Receiver', recipient_phone:'0907654321',
      province:'TP Hồ Chí Minh', district:'Quận 3', ward:'Phường 7',
      address_line:'200 Đường Kiểm Thử', is_default:true, status:'ACTIVE',
      created_at:iso, updated_at:iso});
    check('No unintended KV link exists for this internal customer',
      !MN_DB.all('KVCustomerLinks').some(x => String(x.customer_id) === String(crm.customerId)));

    // 3. Product, unit, customer price, configurable VAT and delivery fee.
    const categoryId = runId + '_CATEGORY';
    const unitId = runId + '_UNIT';
    const productId = runId + '_PRODUCT';
    put('Categories', categoryId, {category_code:runId + '_CAT', category_name:'Synthetic Glassware',
      sort_order:1, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('Units', unitId, {unit_code:runId + '_PCS', unit_name:'Cái',
      status:'ACTIVE', created_at:iso, updated_at:iso});
    put('Products', productId, {sku:runId + '_SKU_001', barcode:runId + '_BARCODE',
      product_name:'Synthetic Glass Cup', category_id:categoryId, unit_id:unitId,
      is_featured:false, status:'ACTIVE', created_at:iso, updated_at:iso});
    const priceListId = runId + '_PRICE_LIST';
    put('PriceLists', priceListId, {price_list_code:runId + '_RETAIL',
      price_list_name:'Synthetic Retail Price', customer_type:'RETAIL', currency:'VND',
      valid_from:iso, priority:1, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('PriceListItems', runId + '_PRICE_ITEM', {price_list_id:priceListId,
      product_id:productId, unit_id:unitId, unit_price:100000, min_quantity:1,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    put('TaxRules', runId + '_TAX', {rule_name:'Synthetic configurable VAT',
      customer_type:'RETAIL', tax_rate:0.1, tax_included:false, priority:1,
      valid_from:iso, status:'ACTIVE', created_at:iso, updated_at:iso});
    put('DeliveryFeeRules', runId + '_DELIVERY_FEE', {rule_name:'Synthetic configured delivery',
      delivery_type:'STANDARD', zone_code:'SYNTH', min_distance_km:0, max_distance_km:100,
      base_fee:20000, fee_per_km:0, min_fee:20000, priority:1, valid_from:iso,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    check('Catalog + price + VAT + delivery configuration',
      !!MN_DB.byId('Products', productId) &&
      MN_DB.all('PriceListItems').some(x => x.price_item_id === runId + '_PRICE_ITEM') &&
      MN_DB.all('TaxRules').some(x => x.tax_rule_id === runId + '_TAX') &&
      MN_DB.all('DeliveryFeeRules').some(x => x.fee_rule_id === runId + '_DELIVERY_FEE'));


      }
    } else if(stage==='OPERATIONS') {
      mnAssert_(!!crm && !!crm.addressId, 'Thiếu CRM foundation; không chạy OPERATIONS.');
      {
    // 4. KiotViet inbound-only source archive: batch -> file -> source order -> version -> line.
    const batchId = runId + '_KV_BATCH';
    const sourceFileId = runId + '_KV_FILE';
    const kvOrderId = runId + '_KV_ORDER';
    const kvVersionId = runId + '_KV_ORDER_VERSION';
    const kvItemId = runId + '_KV_ITEM';
    const kvCustomerId = runId + '_KV_CUSTOMER';
    const kvCustomerVersionId = runId + '_KV_CUSTOMER_VERSION';
    put('KVImportBatches', batchId, {source_system:'KIOTVIET',
      source_branch_code:'MN_PPTANSAIGON', source_scope_code:'MN_PPTANSAIGON',
      import_method:'MANUAL', started_at:iso, completed_at:iso,
      total_records:2, success_count:2, unchanged_count:0, changed_count:2,
      error_count:0, batch_status:'COMPLETED', error_details_json:'{}'});
    put('KVSourceFiles', sourceFileId, {import_batch_id:batchId,
      source_file_name:runId + '_source.xlsx', file_format:'XLSX',
      file_hash_sha256:'a'.repeat(64), row_count:2, captured_at:iso});
    const sourceOrderPayload = {source_system:'KIOTVIET', source_scope_code:'MN_PPTANSAIGON',
      source_order_id:runId + '_SOURCE_ORDER', source_total_amount:900000};
    put('KVSourceOrders', kvOrderId, {source_system:'KIOTVIET',
      source_scope_code:'MN_PPTANSAIGON', source_order_id:runId + '_SOURCE_ORDER',
      source_order_code:runId + '_KV_CODE', source_total_amount:900000,
      source_paid_amount:0, current_payload_json:JSON.stringify(sourceOrderPayload),
      current_payload_hash:mnKvHash_(sourceOrderPayload), first_imported_at:iso,
      last_imported_at:iso, last_seen_batch_id:batchId, source_file_id:sourceFileId,
      source_row_number:2});
    put('KVSourceOrderVersions', kvVersionId, {kv_order_id:kvOrderId, version_number:1,
      payload_json:JSON.stringify(sourceOrderPayload), payload_hash:mnKvHash_(sourceOrderPayload),
      captured_at:iso, change_type:'FIRST_IMPORT', import_batch_id:batchId,
      source_file_id:sourceFileId});
    updateTracked('KVSourceOrders', kvOrderId, {current_version_id:kvVersionId}, actor,
      'Synthetic source version link');
    put('KVSourceItems', kvItemId, {kv_order_id:kvOrderId,
      source_item_id:runId + '_SOURCE_LINE_1', identity_method:'SOURCE_ID',
      identity_confidence:1, source_sku:runId + '_SKU_001',
      source_product_name:'Synthetic Glass Cup', source_quantity:10, source_unit:'Cái',
      source_unit_price:90000, source_sell_price:90000, source_line_total:900000,
      raw_item_json:'{"synthetic":true}', payload_hash:mnKvHash_({line:runId}),
      source_file_id:sourceFileId, source_row_number:2, order_line_uid:runId + '_LINE_UID'});
    const kvCustomerPayload = {source_scope_code:'MN_PPTANSAIGON',
      source_created_branch:'MN_PPTANSAIGON', source_customer_code:runId + '_KV_CUS',
      source_customer_name:'Synthetic KV Customer', source_phone:'0901111222'};
    put('KVSourceCustomers', kvCustomerId, {source_system:'KIOTVIET',
      source_scope_code:'MN_PPTANSAIGON', source_customer_code:runId + '_KV_CUS',
      source_created_branch:'MN_PPTANSAIGON', source_customer_name:'Synthetic KV Customer',
      source_phone:'0901111222', current_payload_json:JSON.stringify(kvCustomerPayload),
      current_payload_hash:mnKvHash_(kvCustomerPayload), first_imported_at:iso,
      last_imported_at:iso, last_seen_batch_id:batchId, source_file_id:sourceFileId,
      source_row_number:3});
    put('KVSourceCustomerVersions', kvCustomerVersionId, {kv_customer_id:kvCustomerId,
      version_number:1, payload_json:JSON.stringify(kvCustomerPayload),
      payload_hash:mnKvHash_(kvCustomerPayload), captured_at:iso,
      change_type:'FIRST_IMPORT', import_batch_id:batchId, source_file_id:sourceFileId});
    updateTracked('KVSourceCustomers', kvCustomerId, {current_version_id:kvCustomerVersionId},
      actor, 'Synthetic source customer version link');
    check('KiotViet source archive/version/scope',
      MN_DB.byId('KVSourceOrders', kvOrderId).current_version_id === kvVersionId &&
      MN_DB.byId('KVSourceCustomers', kvCustomerId).current_version_id === kvCustomerVersionId &&
      MN_DB.byId('KVSourceOrders', kvOrderId).source_scope_code === 'MN_PPTANSAIGON');
    check('KiotViet source customer is not auto-created/linked as internal CRM',
      !MN_DB.all('Customers').some(x => String(x.customer_code) === runId + '_KV_CUS') &&
      !MN_DB.all('KVCustomerLinks').some(x => String(x.kv_customer_id) === kvCustomerId));
    expectReject('KiotViet rejects other branch/scope', () => put('KVImportBatches',
      runId + '_KV_BAD_SCOPE', {source_system:'KIOTVIET', source_scope_code:'OTHER_BRANCH',
        import_method:'MANUAL', started_at:iso, total_records:0, success_count:0,
        unchanged_count:0, changed_count:0, error_count:0, batch_status:'COMPLETED'}),
      'Chỉ được import scope MN_PPTANSAIGON');

    // 5. Internal sales order with immutable pricing/tax/recipient snapshots.
    const otherAddressId = runId + '_ADDR_OTHER';
    const orderId = runId + '_ORDER';
    const orderItemId = runId + '_ORDER_ITEM';
    const subtotal = 1000000, taxAmount = 100000, deliveryFee = 20000;
    const grandTotal = subtotal + taxAmount + deliveryFee;
    const orderRow = {order_code:runId + '_ORDER_CODE', customer_id:crm.customerId,
      sales_user_id:salesId, created_by:actor, address_id:crm.addressId,
      order_source:'SALES', order_date:iso, confirmed_at:iso,
      recipient_snapshot_json:JSON.stringify({name:'Synthetic Receiver',phone:'0901234567',
        address:'100 Đường Kiểm Thử, Quận 1, TP Hồ Chí Minh'}),
      pricing_snapshot_json:JSON.stringify({price_list_id:priceListId,unit_price:100000,
        quantity:10,subtotal:subtotal,discount:0}),
      tax_snapshot_json:JSON.stringify({tax_rule_id:runId + '_TAX',rate:0.1,
        tax_included:false,tax_amount:taxAmount}),
      delivery_fee_snapshot_json:JSON.stringify({fee_rule_id:runId + '_DELIVERY_FEE',
        delivery_fee:deliveryFee}), subtotal:subtotal, discount_amount:0,
      tax_amount:taxAmount, delivery_fee:deliveryFee, grand_total:grandTotal,
      paid_amount_cache:0, payment_status:'UNPAID', fulfillment_status:'PENDING',
      delivery_status:'PENDING', updated_at:iso};
    put('SalesOrders', orderId, orderRow);
    put('SalesOrderItems', orderItemId, {sales_order_id:orderId, product_id:productId,
      sku_snapshot:runId + '_SKU_001', product_name_snapshot:'Synthetic Glass Cup',
      unit_id:unitId, unit_snapshot:'Cái', quantity_ordered:10, quantity_confirmed:10,
      quantity_delivered:0, quantity_returned:0, unit_price:100000,
      discount_amount:0, tax_rate:0.1, tax_amount:taxAmount, line_total:subtotal + taxAmount,
      kv_reference_sku:runId + '_SKU_001', line_status:'CONFIRMED'});
    put('SalesOrderEvents', runId + '_ORDER_CREATED_EVENT', {sales_order_id:orderId,
      event_type:'CREATED', new_value_json:JSON.stringify({order_code:runId + '_ORDER_CODE'}),
      event_at:iso, event_by:actor, reason:'Synthetic E2E test'});
    expectReject('Order rejects another customer address', () => put('SalesOrders',
      runId + '_ORDER_BAD_ADDRESS', Object.assign({}, orderRow, {
        order_code:runId + '_ORDER_BAD_ADDRESS', customer_id:crm.customerId,
        address_id:otherAddressId
      })), 'Địa chỉ giao hàng phải thuộc đúng khách hàng');
    expectReject('Order item rejects over-delivery', () => MN_DB.update('SalesOrderItems',
      orderItemId, {quantity_delivered:11}, actor, 'Negative synthetic test'),
      'Số lượng giao không được vượt số lượng đã xác nhận');
    expectReject('Sales rejects duplicate active Sales owner', () => put('SalesAssignments',
      runId + '_DUP_ASSIGNMENT', {customer_id:crm.customerId, sales_user_id:driverId,
        assigned_at:iso, reason:'Invalid duplicate current assignment', is_current:true}),
      'UNIQUE ACTIVE');

    // 6. Inbound reservation is not physical stock; receipt creates accepted stock.
    const warehouse = runId + '_WAREHOUSE';
    const stockReceipt = runId + '_STOCK_RECEIPT';
    const stockReceiptItem = runId + '_STOCK_RECEIPT_ITEM';
    put('Warehouses', warehouse, {warehouse_code:runId + '_WH',
      warehouse_name:'Synthetic Test Warehouse', address_text:'Synthetic address',
      manager_user_id:warehouseId, status:'ACTIVE', created_at:iso, updated_at:iso});
    const inboundReservation = runId + '_INBOUND_RESERVATION';
    put('InboundReservations', inboundReservation, {kv_item_id:kvItemId,
      order_item_id:orderItemId, quantity_committed:10, quantity_received_linked:0,
      reservation_status:'ACTIVE', created_at:iso, created_by:warehouseId,
      reason:'Synthetic order-linked inbound reservation'});
    check('Inbound reservation does not increase physical stock',
      !MN_DB.all('StockMovements').some(x => String(x.product_id) === productId));
    put('StockReceipts', stockReceipt, {receipt_code:runId + '_RECEIPT',
      warehouse_id:warehouse, source_type:'KV_ORDER', source_reference_id:kvOrderId,
      received_at:iso, received_by:warehouseId, checked_by:actor,
      receipt_status:'ACCEPTED', created_at:iso, updated_at:iso});
    put('StockReceiptItems', stockReceiptItem, {receipt_id:stockReceipt,
      product_id:productId, source_kv_item_id:kvItemId, quantity_expected:10,
      quantity_received:10, quantity_damaged:0, quantity_rejected:0, unit_id:unitId});
    put('StockMovements', runId + '_STOCK_RECEIPT_MOVEMENT', {warehouse_id:warehouse,
      product_id:productId, movement_type:'RECEIPT', quantity_change:10,
      quantity_before:0, quantity_after:10, reference_type:'STOCK_RECEIPT',
      reference_id:stockReceiptItem, movement_at:iso, performed_by:warehouseId,
      reason:'Accepted synthetic receipt'});
    updateTracked('InboundReservations', inboundReservation, {
      quantity_received_linked:10, reservation_status:'CONVERTED'
    }, warehouseId, 'Synthetic receipt conversion');
    check('Receipt converts inbound commitment into physical stock',
      MN_DB.byId('InboundReservations', inboundReservation).reservation_status === 'CONVERTED' &&
      MN_DB.all('StockMovements').some(x => x.reference_id === stockReceiptItem &&
        x.quantity_change === 10 && x.quantity_after === 10));
    expectReject('Stock movement rejects inconsistent balance', () => put('StockMovements',
      runId + '_BAD_STOCK_MOVEMENT', {warehouse_id:warehouse, product_id:productId,
        movement_type:'RECEIPT', quantity_change:10, quantity_before:0, quantity_after:9,
        reference_type:'TEST', reference_id:stockReceiptItem, movement_at:iso}),
      'quantity_after phải bằng');

    // 7. Allocate accepted stock and prepare a delivery trip.
    const allocationId = runId + '_ALLOCATION';
    put('Allocations', allocationId, {receipt_item_id:stockReceiptItem,
      order_item_id:orderItemId, quantity_allocated:10, quantity_fulfilled:0,
      quantity_released:0, allocation_status:'RESERVED', allocated_at:iso,
      allocated_by:warehouseId, notes:'Synthetic allocation'});
    put('AllocationEvents', runId + '_ALLOC_EVENT', {allocation_id:allocationId,
      event_type:'ALLOCATE', quantity_change:10, quantity_before:0, quantity_after:10,
      reference_type:'ORDER_ITEM', reference_id:orderItemId, event_at:iso,
      event_by:warehouseId, event_payload_json:'{"synthetic":true}'});
    put('StockReservations', runId + '_STOCK_RESERVATION', {warehouse_id:warehouse,
      product_id:productId, order_item_id:orderItemId, quantity_reserved:10,
      quantity_fulfilled:0, quantity_released:0, reserved_at:iso,
      reserved_by:warehouseId, reservation_status:'ACTIVE'});
    const vehicleId = runId + '_VEHICLE';
    put('Vehicles', vehicleId, {vehicle_code:runId + '_VAN',
      vehicle_type:'VAN', payload_capacity_kg:1000, volume_capacity_m3:10,
      status:'ACTIVE', created_at:iso, updated_at:iso});
    const shipmentId = runId + '_SHIPMENT';
    const shipmentItemId = runId + '_SHIPMENT_ITEM';
    put('Shipments', shipmentId, {shipment_code:runId + '_SHIP_CODE',
      warehouse_id:warehouse, vehicle_id:vehicleId, driver_user_id:driverId,
      planned_departure_at:iso, total_weight_kg:50,
      route_json:JSON.stringify([{order_id:orderId}]), shipment_status:'IN_TRANSIT',
      gps_share_started_at:iso, created_by:actor});
    put('ShipmentItems', shipmentItemId, {shipment_id:shipmentId,
      sales_order_id:orderId, order_item_id:orderItemId,
      quantity_loaded:10, quantity_delivered:0, quantity_failed:0,
      quantity_returned:0, delivery_status:'IN_TRANSIT'});
    const fileId = runId + '_POD_FILE';
    put('Files', fileId, {file_name:runId + '_proof.jpg', mime_type:'image/jpeg',
      storage_provider:'SYNTHETIC_TEST', storage_file_id:runId + '_BLOB',
      file_size_bytes:128, uploaded_by:driverId, uploaded_at:iso});
    put('DeliveryProofs', runId + '_POD', {shipment_item_id:shipmentItemId,
      proof_type:'SIGNATURE', file_id:fileId, captured_at:iso, captured_by:driverId,
      customer_confirmed_by:'Synthetic Receiver', note:'Synthetic proof'});
    put('DriverLocationLogs', runId + '_GPS', {shipment_id:shipmentId,
      driver_user_id:driverId, latitude:10.7769, longitude:106.7009,
      accuracy_m:8, recorded_at:iso});
    check('Allocation and delivery records linked to same order line',
      MN_DB.byId('Allocations', allocationId).order_item_id === orderItemId &&
      MN_DB.byId('ShipmentItems', shipmentItemId).order_item_id === orderItemId &&
      MN_DB.byId('DeliveryProofs', runId + '_POD').shipment_item_id === shipmentItemId);


      }
    } else if(stage==='FINANCE') {
      mnAssert_(!!crm && !!MN_DB.byId('SalesOrders',orderId) && !!MN_DB.byId('ShipmentItems',shipmentItemId),
        'Thiếu dữ liệu OPERATIONS; không chạy FINANCE.');
      {
    // 8. Successful delivery, payment allocation, independent ledgers and loyalty.
    updateTracked('ShipmentItems', shipmentItemId, {quantity_delivered:10,
      delivery_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    updateTracked('SalesOrderItems', orderItemId, {quantity_delivered:10,
      line_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    updateTracked('Allocations', allocationId, {quantity_fulfilled:10,
      allocation_status:'FULFILLED'}, warehouseId, 'Synthetic fulfillment');
    updateTracked('StockReservations', runId + '_STOCK_RESERVATION', {
      quantity_fulfilled:10, reservation_status:'FULFILLED'
    }, warehouseId, 'Synthetic fulfillment');
    updateTracked('SalesOrders', orderId, {fulfillment_status:'FULFILLED',
      delivery_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    put('SalesOrderEvents', runId + '_ORDER_DELIVERED_EVENT', {sales_order_id:orderId,
      event_type:'DELIVERED', new_value_json:'{"delivery_status":"DELIVERED"}',
      event_at:iso, event_by:driverId, reason:'Synthetic proof-of-delivery'});
    check('Delivery quantities reconcile to confirmed order quantity',
      MN_DB.byId('SalesOrderItems', orderItemId).quantity_delivered === 10 &&
      MN_DB.byId('ShipmentItems', shipmentItemId).quantity_delivered === 10);

    const receiptId = runId + '_CUSTOMER_RECEIPT';
    put('Receipts', receiptId, {receipt_code:runId + '_PAYMENT',
      customer_id:crm.customerId, received_by:actor, received_at:iso,
      payment_method:'BANK_TRANSFER', amount:grandTotal,
      transaction_reference:runId + '_BANK_REF', receipt_status:'CONFIRMED'});
    put('ReceiptAllocations', runId + '_RECEIPT_ALLOCATION', {receipt_id:receiptId,
      sales_order_id:orderId, allocated_amount:grandTotal, allocated_at:iso,
      allocated_by:actor, status:'ALLOCATED'});
    put('PaymentEvents', runId + '_PAYMENT_EVENT', {receipt_id:receiptId,
      event_type:'CONFIRMED', amount_change:grandTotal,
      new_value_json:JSON.stringify({status:'CONFIRMED',amount:grandTotal}),
      event_at:iso, event_by:actor, reason:'Synthetic payment confirmation'});
    updateTracked('SalesOrders', orderId, {paid_amount_cache:grandTotal,
      payment_status:'PAID'}, actor, 'Synthetic full payment');
    put('CustomerLedger', runId + '_CUSTOMER_DEBIT', {customer_id:crm.customerId,
      sales_order_id:orderId, entry_type:'DEBIT', amount:grandTotal,
      balance_effect:grandTotal, entry_at:iso, reference_type:'SALES_ORDER',
      reference_id:orderId, description:'Synthetic sale', created_by:actor});
    put('CustomerLedger', runId + '_CUSTOMER_CREDIT', {customer_id:crm.customerId,
      sales_order_id:orderId, receipt_id:receiptId, entry_type:'CREDIT',
      amount:grandTotal, balance_effect:-grandTotal, entry_at:iso,
      reference_type:'RECEIPT', reference_id:receiptId,
      description:'Synthetic full payment', created_by:actor});
    put('SupplierLedger', runId + '_SUPPLIER_DEBIT', {counterparty_code:'MN_COMPANY',
      kv_order_id:kvOrderId, entry_type:'DEBIT', amount:900000,
      balance_effect:900000, entry_at:iso, reference_code:runId + '_KV_CODE',
      description:'Synthetic company payable', created_by:actor});
    check('Customer and supplier ledgers remain separate',
      MN_DB.all('CustomerLedger').filter(x => String(x.customer_id) === String(crm.customerId) &&
        String(x.sales_order_id || '') === orderId).length === 2 &&
      MN_DB.all('SupplierLedger').some(x => x.kv_order_id === kvOrderId) &&
      !MN_SCHEMA.table('CustomerLedger').columns.some(c => c.name === 'kv_order_id'));

    const eligibleAmount = subtotal - 0;
    const earnedPoints = Math.floor(eligibleAmount / 100000);
    check('Loyalty gate: delivery and full payment both satisfied',
      MN_DB.byId('SalesOrders', orderId).delivery_status === 'DELIVERED' &&
      MN_DB.byId('SalesOrders', orderId).payment_status === 'PAID' &&
      earnedPoints === 10);
    put('LoyaltyPrograms', runId + '_LOYALTY_PROGRAM', {
      program_code:runId + '_LOYALTY', program_name:'Synthetic 100k per point',
      program_issuer:'NPP_INTERNAL', currency_basis:'VND', base_amount_per_point:100000,
      qualifying_event:'DELIVERED_AND_FULLY_PAID',
      requires_successful_delivery:true, requires_full_payment:true,
      valid_from:iso, program_status:'ACTIVE'
    });
    put('PointTransactions', runId + '_POINT_EARN', {customer_id:crm.customerId,
      sales_order_id:orderId, transaction_type:'EARN', points_change:earnedPoints,
      points_before:0, points_after:earnedPoints, eligible_amount:eligibleAmount,
      transaction_at:iso, reference_id:orderId, reason:'Synthetic eligible order'});
    put('RewardCatalog', runId + '_REWARD', {reward_code:runId + '_REWARD_CODE',
      reward_name:'Synthetic Voucher', reward_type:'VOUCHER', points_required:5,
      reward_value:50000, stock_quantity:10, valid_from:iso, status:'ACTIVE'});
    put('RewardRedemptions', runId + '_REDEMPTION', {redemption_code:runId + '_REDEEM',
      customer_id:crm.customerId, reward_id:runId + '_REWARD', points_used:5,
      reward_value:50000, redeemed_at:iso, processed_by:actor,
      redemption_status:'APPROVED', notes:'Synthetic redemption'});
    put('PointTransactions', runId + '_POINT_REDEEM', {customer_id:crm.customerId,
      sales_order_id:orderId, transaction_type:'REDEEM', points_change:-5,
      points_before:10, points_after:5, transaction_at:iso,
      reference_id:runId + '_REDEEM', reason:'Synthetic reward redemption'});
    expectReject('Loyalty rejects inconsistent point balance', () => put('PointTransactions',
      runId + '_BAD_POINTS', {customer_id:crm.customerId, sales_order_id:orderId,
        transaction_type:'EARN', points_change:10, points_before:0, points_after:9,
        transaction_at:iso}), 'points_after phải bằng');

    // 9. VAT request, invoice metadata, operational backlog and notifications.
    const vatRequestId = runId + '_VAT_REQUEST';
    put('VATRequests', vatRequestId, {request_code:runId + '_VAT',
      sales_order_id:orderId, customer_id:crm.customerId, requested_by:actor,
      requested_at:iso, tax_name:'Synthetic Test Customer',
      tax_code:'012345678901', tax_address:'100 Đường Kiểm Thử, TP Hồ Chí Minh',
      tax_email:'synthetic@example.invalid', invoice_amount:grandTotal,
      request_status:'APPROVED', reviewed_by:actor, reviewed_at:iso});
    put('EInvoices', runId + '_EINVOICE', {vat_request_id:vatRequestId,
      provider_code:'SYNTHETIC_TEST', provider_invoice_id:runId + '_PROVIDER',
      invoice_number:runId + '_INV', issued_at:iso, invoice_amount:grandTotal,
      invoice_status:'ISSUED', created_by:actor});
    put('WorkSchedules', runId + '_WORK_SCHEDULE', {user_id:salesId,
      work_date:date, shift_code:'DAY', is_working_day:true,
      start_time:'08:00', end_time:'17:00', approved_by:actor,
      schedule_status:'APPROVED', notes:'Synthetic test schedule'});
    put('SubmissionBatches', runId + '_SUBMISSION_BATCH', {
      batch_code:runId + '_SUBMIT', submission_date:date, sales_user_id:salesId,
      submission_mode:'INDIVIDUAL', total_orders:1, total_cartons:1,
      total_quantity:10, created_by:actor, approved_by:actor,
      submitted_at:iso, batch_status:'APPROVED', notes:'Synthetic backlog submission'});
    put('SalesBacklog', runId + '_BACKLOG', {sales_order_id:orderId,
      sales_user_id:salesId, eligible_quantity:10, eligible_cartons:1,
      backlog_status:'SUBMITTED', eligible_at:iso, submitted_at:iso,
      submission_batch_id:runId + '_SUBMISSION_BATCH'});
    put('SubmissionBatchItems', runId + '_SUBMISSION_ITEM', {
      submission_batch_id:runId + '_SUBMISSION_BATCH', sales_order_id:orderId,
      sales_user_id:salesId, quantity_submitted:10, cartons_submitted:1,
      created_at:iso});
    put('Notifications', runId + '_NOTIFICATION', {user_id:salesId,
      notification_type:'ORDER_DELIVERED', title:'Synthetic order delivered',
      message:'Synthetic test notification', entity_type:'SalesOrder',
      entity_id:orderId, created_at:iso, notification_status:'UNREAD'});
    check('VAT, invoice, backlog, submission and notification links',
      MN_DB.all('EInvoices').some(x => x.vat_request_id === vatRequestId) &&
      MN_DB.all('SalesBacklog').some(x => x.sales_order_id === orderId) &&
      MN_DB.all('Notifications').some(x => x.entity_id === orderId));

    // 10. Promotion lifecycle: notice -> campaign/rule -> evaluation/claim -> dispatch.
    const noticeId = runId + '_PROMO_NOTICE';
    const campaignId = runId + '_CAMPAIGN';
    const ruleId = runId + '_PROMO_RULE';
    const benefitId = runId + '_PROMO_BENEFIT';
    put('PromotionNotices', noticeId, {notice_code:runId + '_NOTICE',
      notice_version:1, issuer_name:'Synthetic Issuer', brand_name:'Synthetic Brand',
      notice_title:'Synthetic test promotion', received_at:iso, review_status:'RECEIVED',
      source_checksum:runId + '_CHECKSUM', source_format:'SYNTHETIC',
      transcription_text:'Synthetic-only test'});
    put('PromotionCampaigns', campaignId, {notice_id:noticeId,
      campaign_code:runId + '_CAMPAIGN_CODE', campaign_version:1,
      campaign_name:'Synthetic Campaign', campaign_type:'OTHER', stacking_mode:'UNCONFIRMED',
      campaign_priority:1, campaign_status:'DRAFT', source_rule_completeness:'PARTIAL',
      created_at:iso, created_by:actor, updated_at:iso});
    put('PromotionWindows', runId + '_PROMO_WINDOW', {campaign_id:campaignId,
      window_type:'ORDER', starts_at:iso, ends_at:new Date(now.getTime()+86400000).toISOString(),
      is_hard_deadline:true, window_status:'ACTIVE'});
    put('PromotionRules', ruleId, {campaign_id:campaignId,
      rule_code:runId + '_MIN_ORDER', rule_name:'Synthetic minimum order',
      rule_type:'MIN_ORDER', rule_group:'SYNTHETIC', priority:1,
      conditions_json:'{"minimum_amount":100000}', calculation_json:'{}',
      requires_manual_confirmation:true, rule_status:'DRAFT',
      created_at:iso, created_by:actor});
    put('PromotionRuleProducts', runId + '_PROMO_PRODUCT', {
      promotion_rule_id:ruleId, product_id:productId, source_sku:runId + '_SKU_001',
      match_mode:'INTERNAL_PRODUCT', min_quantity:1, is_gift_eligible:false});
    put('PromotionBenefits', benefitId, {promotion_rule_id:ruleId,
      benefit_type:'DIRECT_DISCOUNT', benefit_amount:10000,
      fulfillment_method:'ORDER_DISCOUNT', is_confirmed:true,
      source_wording:'Synthetic test benefit'});
    put('PromotionStackingRules', runId + '_STACKING', {campaign_id:campaignId,
      other_campaign_code:'SYNTH_OTHER', compatibility:'UNCONFIRMED',
      precedence:1, review_status:'PENDING'});
    put('PromotionAudienceRules', runId + '_AUDIENCE', {campaign_id:campaignId,
      audience_type:'CUSTOMER_TYPE', customer_type:'RETAIL',
      include_customer_ids_json:JSON.stringify([crm.customerId]),
      exclude_customer_ids_json:'[]', is_confirmed:true});
    put('CustomerChannelPreferences', runId + '_CHANNEL_PREF', {
      customer_id:crm.customerId, contact_id:crm.contactId, channel:'IN_APP',
      consent_status:'UNKNOWN', consent_source:'SYNTHETIC_TEST',
      is_preferred:false, quiet_hours_json:'{}', updated_at:iso, updated_by:actor});
    const dispatchId = runId + '_DISPATCH';
    put('PromotionDispatches', dispatchId, {campaign_id:campaignId,
      dispatch_name:'Synthetic in-app dispatch', channel:'IN_APP',
      audience_snapshot_json:JSON.stringify([crm.customerId]),
      scheduled_at:iso, started_at:iso, completed_at:iso,
      dispatch_status:'COMPLETED', target_count:1, sent_count:1, failed_count:0, created_by:actor});
    put('PromotionDeliveryLogs', runId + '_PROMO_DELIVERY', {
      promotion_dispatch_id:dispatchId, campaign_id:campaignId,
      customer_id:crm.customerId, contact_id:crm.contactId, channel:'IN_APP',
      destination_snapshot:'Synthetic in-app inbox',
      message_template_code:'SYNTH_PROMO', message_snapshot:'Synthetic promotion notice',
      delivery_status:'SENT', attempt_number:1, sent_at:iso, operator_user_id:actor});
    const evaluationId = runId + '_PROMO_EVALUATION';
    put('PromotionOrderEvaluations', evaluationId, {campaign_id:campaignId,
      sales_order_id:orderId, customer_id:crm.customerId, evaluated_at:iso,
      evaluation_version:1, eligibility_status:'ELIGIBLE',
      matched_rule_codes_json:JSON.stringify([runId + '_MIN_ORDER']),
      benefits_snapshot_json:JSON.stringify([{benefit_id:benefitId,amount:10000}]),
      stacking_result_json:'{"status":"UNCONFIRMED"}',
      eligible_order_amount:subtotal, evidence_json:'{"synthetic":true}'});
    put('PromotionClaims', runId + '_PROMO_CLAIM', {campaign_id:campaignId,
      promotion_benefit_id:benefitId, promotion_evaluation_id:evaluationId,
      customer_id:crm.customerId, sales_order_id:orderId,
      claim_code:runId + '_CLAIM', claim_type:'DISCOUNT', claim_quantity:1,
      claim_value:10000, claim_status:'APPROVED', issued_at:iso, evidence_json:'{"synthetic":true}'});
    check('Promotion notice-to-campaign-to-claim and dispatch chain',
      MN_DB.all('PromotionClaims').some(x => x.promotion_evaluation_id === evaluationId) &&
      MN_DB.all('PromotionDeliveryLogs').some(x => x.promotion_dispatch_id === dispatchId));


      }
    } else if(stage==='AUDIT_RELATIONAL') {
      const r=mnAuditRelationalIntegrityReadOnly({maxFindings:100});
      state.auditResults.relational={success:r.success,readOnly:r.readOnly,findingCount:r.findingCount,
        checks:r.checks,findingsTruncated:r.findingsTruncated};
      check('Relational integrity audit',r.success && r.findingCount===0,JSON.stringify(r.checks));
    } else if(stage==='AUDIT_IDENTIFIERS') {
      const r=mnAuditIdentifierColumnsReadOnly({maxFindings:100});
      state.auditResults.identifiers={success:r.success,readOnly:r.readOnly,findingCount:r.findingCount,
        schemaTypeIssueCount:r.schemaTypeIssueCount,nonTextValueCount:r.nonTextValueCount,
        formatIssueCount:r.formatIssueCount,findingsTruncated:r.findingsTruncated};
      check('Identifier columns audit',r.success && r.findingCount===0,'findingCount='+r.findingCount);
      const n=mnRunKiotVietCustomerNormalizerTests();
      state.auditResults.kiotVietNormalizer={success:n.success,passedCount:n.passedCount,
        failureCount:n.failureCount,failures:(n.failures||[]).slice(0,10)};
      check('KiotViet customer normalizer unit tests',n.success);
    } else if(stage==='CLEANUP') {
      const auditSheet=ss.getSheetByName('AuditLogs');
      if(auditSheet && auditSheet.getLastRow()>1) {
        const auditData=auditSheet.getDataRange().getDisplayValues();
        for(let r=auditData.length-1;r>=1;r--)
          if(auditData[r].some(v=>String(v).indexOf(runId)>=0)) auditSheet.deleteRow(r+1);
      }
      const mainCustomers=MN_DB.all('Customers').filter(x=>String(x.customer_code||'').indexOf(runId)===0);
      const customerIds=mainCustomers.map(x=>String(x.customer_id));
      const related = {
        Customers:mainCustomers.map(x=>String(x.customer_id)),
        CustomerContacts:MN_DB.all('CustomerContacts').filter(x=>customerIds.indexOf(String(x.customer_id))>=0).map(x=>String(x.contact_id)),
        CustomerAddresses:MN_DB.all('CustomerAddresses').filter(x=>customerIds.indexOf(String(x.customer_id))>=0).map(x=>String(x.address_id)),
        SalesAssignments:MN_DB.all('SalesAssignments').filter(x=>customerIds.indexOf(String(x.customer_id))>=0).map(x=>String(x.assignment_id))
      };
      mnSyntheticStageTables_().forEach(table=>{
        try {
          const d=MN_SCHEMA.table(table), sh=ss.getSheetByName(table);
          if(!sh || sh.getLastRow()<2) return;
          const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0], pk=headers.indexOf(d.pk);
          if(pk<0) throw new Error('Missing PK '+d.pk);
          const extras=related[table]||[];
          for(let r=sh.getLastRow();r>=2;r--) {
            const v=String(sh.getRange(r,pk+1).getDisplayValue());
            if(v.indexOf(runId)===0 || extras.indexOf(v)>=0) sh.deleteRow(r);
          }
        } catch(e) { failures.push({test:'CLEANUP_'+table,detail:String(e&&e.message||e)}); }
      });
      SpreadsheetApp.flush();
      const result={success:failures.length===0,runId:runId,workbookName:ss.getName(),
        passedCount:passed.length,failureCount:failures.length,passed:passed,failures:failures,
        auditResults:state.auditResults,productionTouched:false,kiotVietWriteback:false,
        transactionJournalEvidenceRetained:true};
      if (failures.length===0) props.deleteProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');
      else { state.cleanupFailedAt=new Date().toISOString(); state.cleanupFailures=failures.slice(); save(); }
      Logger.log(JSON.stringify(result,null,2));
      return result;
    }
    state.stageResults = state.stageResults || {};
    state.stageResults[stage] = {
      success: failures.length === 0,
      passedCount: passed.length,
      failureCount: failures.length,
      completedAt: new Date().toISOString()
    };
    if (failures.length === 0) {
      state.activeStageJournal=null;
      if(state.completedStages.indexOf(stage)<0) state.completedStages.push(stage);
    } else {
      // A failed stage must never unlock the next stage.
      state.completedStages = state.completedStages.filter(x => order.indexOf(x) < stageIndex);
    }
    state.lastStage=stage; state.lastStageAt=new Date().toISOString();
    save();
    if (failures.length > 0) {
      const stageFailures=failures.slice();
      props.setProperty('MN_SYNTHETIC_LAST_FAILURE_V1',JSON.stringify({runId:runId,stage:stage,failedAt:new Date().toISOString(),failures:stageFailures}));
      state.failures=[]; save();
      const rollback=mnSyntheticRollbackActiveStage_(state,props);
      const failedOut={success:false,stage:stage,runId:runId,
        completedStages:(state.completedStages||[]).slice(),passedCount:passed.length,failureCount:stageFailures.length,
        passed:passed.slice(-10),failures:stageFailures.slice(-10),
        stageRollback:rollback,productionTouched:false,kiotVietWriteback:false};
      Logger.log(JSON.stringify(failedOut,null,2));
      return failedOut;
    }
    const out={success:true,stage:stage,runId:runId,
      completedStages:state.completedStages,passedCount:passed.length,failureCount:0,
      passed:passed.slice(-10),failures:[],
      nextStage:order[order.indexOf(stage)+1]||'CLEANUP',
      productionTouched:false,kiotVietWriteback:false};
    Logger.log(JSON.stringify(out,null,2));
    return out;
  } catch(e) {
    failures.push({test:'STAGE_'+stage+'_EXCEPTION',detail:String(e&&e.stack||e)});
    state.lastFailedStage=stage; state.lastError=String(e&&e.stack||e);
    const stageFailures=failures.slice();
    props.setProperty('MN_SYNTHETIC_LAST_FAILURE_V1',JSON.stringify({runId:runId,stage:stage,failedAt:new Date().toISOString(),failures:stageFailures}));
    save();
    let rollback=null;
    if(stage!=='CLEANUP') {
      state.failures=[]; save();
      rollback=mnSyntheticRollbackActiveStage_(state,props);
    }
    const out={success:false,stage:stage,runId:runId,completedStages:(state.completedStages||[]).slice(),
      failureCount:stageFailures.length,failures:stageFailures.slice(-5),
      autoRollback:rollback,
      recovery:rollback && rollback.success ? 'Chặng lỗi đã tự thu hồi; các chặng trước được giữ nguyên. Sau khi sửa mã, chạy lại đúng chặng '+stage+'.' : 'Thu hồi chặng chưa hoàn tất; không chạy tiếp, cần xử lý rollbackFailures.'};
    Logger.log(JSON.stringify(out,null,2));
    return out;
  }
}

function mnSyntheticFoundation(){return mnRunSyntheticBusinessFlowStage('FOUNDATION');}
function mnSyntheticOperations(){return mnRunSyntheticBusinessFlowStage('OPERATIONS');}
function mnSyntheticFinance(){return mnRunSyntheticBusinessFlowStage('FINANCE');}
function mnSyntheticAuditRelational(){return mnRunSyntheticBusinessFlowStage('AUDIT_RELATIONAL');}
function mnSyntheticAuditIdentifiers(){return mnRunSyntheticBusinessFlowStage('AUDIT_IDENTIFIERS');}
function mnSyntheticCleanup(){return mnRunSyntheticBusinessFlowStage('CLEANUP');}

/** Cleanup a known orphaned synthetic run after a hard timeout. */
function mnSyntheticCleanupRun(runId) {
  return mnRunSyntheticBusinessFlowStage('CLEANUP', runId);
}

/** Recover a stage interrupted by a hard Apps Script timeout, then rerun that same stage. */
function mnSyntheticRollbackInterruptedStage() {
  const props=PropertiesService.getScriptProperties();
  const raw=props.getProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');
  if(!raw) return {success:false,reason:'Không có phiên kiểm thử đang lưu.'};
  const state=JSON.parse(raw);
  if(!state.activeStageJournal) return {success:false,reason:'Không có stage journal dở dang.'};
  return mnSyntheticRollbackActiveStage_(state,props);
}


/**
 * Remove all synthetic fixtures from the isolated TEST workbook, then start a fresh
 * FOUNDATION stage. Deletes rows by primary-key prefix and recursively follows declared
 * foreign keys so CRM-generated child rows are also removed. TransactionJournal is retained.
 */
function mnSyntheticResetAndStart() {
  mnRegisterAllSchemas();
  const ss = mnDb_();
  mnAssert_(ss.getName().indexOf('TEST_MN_PPTANSAIGON_DB_') === 0,
    'TỪ CHỐI: reset chỉ được chạy trên workbook TEST_MN_PPTANSAIGON_DB_.');

  const prefix = 'SYNTH_MN_';
  const names = MN_SCHEMA.names();
  const snapshots = {};
  const doomed = {};
  const doomedRefs = {};
  let scannedRows = 0;

  // Read each business table once; do not use MN_DB.all() repeatedly.
  names.forEach(table => {
    const def = MN_SCHEMA.table(table);
    const sh = ss.getSheetByName(table);
    if (!sh || sh.getLastRow() < 2) {
      snapshots[table] = {sheet:sh, def:def, rows:[]};
      doomed[table] = {};
      doomedRefs[table] = {};
      return;
    }
    const values = sh.getDataRange().getValues();
    const headers = values[0].map(v => String(v));
    const index = {};
    headers.forEach((h,i) => { index[h] = i; });
    mnAssert_(index[def.pk] !== undefined, 'Thiếu cột PK khi reset: ' + table + '.' + def.pk);
    const rows = [];
    for (let r=1; r<values.length; r++) {
      const obj = {};
      headers.forEach((h,i) => { obj[h] = values[r][i]; });
      rows.push({sheetRow:r+1, values:values[r], obj:obj});
    }
    scannedRows += rows.length;
    snapshots[table] = {sheet:sh, def:def, rows:rows, index:index};
    doomed[table] = {};
    doomedRefs[table] = {};
    rows.forEach(rec => {
      const pk = String(rec.obj[def.pk] == null ? '' : rec.obj[def.pk]);
      if (pk.indexOf(prefix) === 0) doomed[table][pk] = true;
    });
  });

  // Propagate the delete set through every declared FK until no dependent rows remain.
  let changed = true;
  while (changed) {
    changed = false;
    names.forEach(table => {
      const snap = snapshots[table];
      const fks = snap.def.foreignKeys || [];
      fks.forEach(fk => {
        const parentRows = snapshots[fk.table];
        if (!parentRows) return;
        const parentDef = parentRows.def;
        const parentIndex = parentRows.index || {};
        const parentHasRef = parentIndex[fk.ref] !== undefined ||
          (parentRows.rows.length > 0 && Object.prototype.hasOwnProperty.call(parentRows.rows[0].obj, fk.ref));
        if (!parentHasRef || !fk.column) return;
        const refSet = doomedRefs[fk.table];
        parentRows.rows.forEach(parent => {
          const parentPk = String(parent.obj[parentDef.pk] == null ? '' : parent.obj[parentDef.pk]);
          if (doomed[fk.table][parentPk]) {
            const refValue = String(parent.obj[fk.ref] == null ? '' : parent.obj[fk.ref]);
            if (refValue) refSet[refValue] = true;
          }
        });
        const childIndex = (snap.index || {})[fk.column];
        const childHasColumn = childIndex !== undefined ||
          (snap.rows.length > 0 && Object.prototype.hasOwnProperty.call(snap.rows[0].obj, fk.column));
        if (!childHasColumn) return;
        snap.rows.forEach(child => {
          const childPk = String(child.obj[snap.def.pk] == null ? '' : child.obj[snap.def.pk]);
          const fkValue = String(child.obj[fk.column] == null ? '' : child.obj[fk.column]);
          if (!doomed[table][childPk] && fkValue && refSet[fkValue]) {
            doomed[table][childPk] = true;
            changed = true;
          }
        });
      });
    });
  }

  function deleteRowGroups(sheet, rowNumbers) {
    if (!sheet || !rowNumbers.length) return 0;
    rowNumbers.sort((a,b) => b-a);
    let deleted = 0, end = rowNumbers[0], count = 1;
    for (let i=1; i<rowNumbers.length; i++) {
      if (rowNumbers[i] === end-1) { end = rowNumbers[i]; count++; }
      else {
        sheet.deleteRows(end, count); deleted += count;
        end = rowNumbers[i]; count = 1;
      }
    }
    sheet.deleteRows(end, count); deleted += count;
    return deleted;
  }

  const deletedByTable = {};
  let deletedBusinessRows = 0;
  names.forEach(table => {
    const snap = snapshots[table];
    const pk = snap.def.pk;
    const rowsToDelete = snap.rows.filter(rec =>
      !!doomed[table][String(rec.obj[pk] == null ? '' : rec.obj[pk])]
    ).map(rec => rec.sheetRow);
    if (rowsToDelete.length) {
      const n = deleteRowGroups(snap.sheet, rowsToDelete);
      deletedByTable[table] = n;
      deletedBusinessRows += n;
    }
  });

  // Remove synthetic audit entries, but intentionally retain TransactionJournal evidence.
  let deletedAuditRows = 0;
  const audit = ss.getSheetByName('AuditLogs');
  if (audit && audit.getLastRow() > 1) {
    const data = audit.getDataRange().getDisplayValues();
    const rows = [];
    for (let r=1; r<data.length; r++) {
      if (data[r].some(v => String(v).indexOf(prefix) >= 0)) rows.push(r+1);
    }
    deletedAuditRows = deleteRowGroups(audit, rows);
  }

  SpreadsheetApp.flush();
  PropertiesService.getScriptProperties().deleteProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');

  const reset = {
    success:true, workbookName:ss.getName(), prefix:prefix,
    scannedTables:names.length, scannedRows:scannedRows,
    deletedBusinessRows:deletedBusinessRows, deletedAuditRows:deletedAuditRows,
    deletedByTable:deletedByTable, transactionJournalRetained:true
  };
  Logger.log('SYNTHETIC_RESET ' + JSON.stringify(reset));

  // Begin a new session only after the old synthetic rows have been removed.
  const foundation = mnSyntheticFoundation();
  const result = {success:!!foundation.success, reset:reset, foundation:foundation};
  Logger.log('SYNTHETIC_RESET_AND_START ' + JSON.stringify(result));
  return result;
}


/** Print rollback result explicitly in the Apps Script execution log. */
function mnSyntheticRollbackInterruptedStageAndLog() {
  const result=mnSyntheticRollbackInterruptedStage();
  Logger.log('SYNTHETIC_INTERRUPTED_STAGE_ROLLBACK '+JSON.stringify(result));
  return result;
}

/** Read-only status of the currently persisted synthetic test session. */
function mnSyntheticGetStageRecoveryStatus() {
  const raw=PropertiesService.getScriptProperties().getProperty('MN_SYNTHETIC_BUSINESS_FLOW_STAGE_V1');
  if(!raw) return {success:false,reason:'Không có phiên kiểm thử đang lưu.'};
  const state=JSON.parse(raw);
  const journal=state.activeStageJournal||null;
  return {success:true,runId:state.runId||null,completedStages:state.completedStages||[],
    activeStage:journal?journal.stage:null,rollbackFailed:!!state.rollbackFailed,
    rollbackFailures:state.rollbackFailures||[],pendingCreatedCount:journal?(journal.created||[]).length:0,
    pendingUpdatedCount:journal?Object.keys(journal.updated||{}).length:0,
    workbookName:state.workbookName||null};
}

function mnSyntheticGetStageRecoveryStatusAndLog() {
  const result=mnSyntheticGetStageRecoveryStatus();
  Logger.log('SYNTHETIC_STAGE_RECOVERY_STATUS '+JSON.stringify(result));
  return result;
}
