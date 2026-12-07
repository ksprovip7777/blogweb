/**
 * MN_PPTANSAIGON TEST BUNDLE
 * GENERATED FILE — DO NOT EDIT BY HAND.
 * Source of truth: all Google Apps Script files under gas/db.
 * Includes TEST runners from gas/MN_PPTANSAIGON_TEST_RUNNERS.gs.
 * Backend 1 (gas/src/) is intentionally excluded.
 * Generated deterministically by scripts/build_gas_bundle.py.
 * Paste this entire file into a NEW standalone Google Apps Script project.
 * Source SHA-256: 7edc171923d584d5b30dfbb84f31085361c0ad6f84fe6c05ba295c9d1f458cd2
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
 * This adapter validates under ScriptLock, writes a recovery journal, and
 * flushes pending Sheets writes before releasing the lock.
 */
const MN_DB = {
  _cache: {},
  _pkCache: {},
  _rowIndexCache: {},
  _headerCache: {},
  _sheetCache: {},
  _lastRowCache: {},
  _maxRowsCache: {},
  _formattedMaxRows: {},
  _idempotencyCache: null,
  _fkSetCache: {},
  _cacheDbId: '',
  _journalRows: {},
  _dirtyInLock: false,

  _ensureCacheScope_() {
    const id = mnDbId_();
    if (this._cacheDbId !== id) {
      this._cache = {};
      this._pkCache = {};
      this._rowIndexCache = {};
      this._headerCache = {};
      this._sheetCache = {};
      this._lastRowCache = {};
      this._maxRowsCache = {};
      this._formattedMaxRows = {};
      this._idempotencyCache = null;
      this._fkSetCache = {};
      this._journalRows = {};
      this._dirtyInLock = false;
      this._cacheDbId = id;
    }
  },

  beginRequest_() {
    mnDbId_(true);
    this._ensureCacheScope_();
    this.clearDataCache();
  },

  _clearFkSetsForTable_(table) {
    const prefix = String(table) + ':';
    Object.keys(this._fkSetCache).forEach(k => {
      if (k.indexOf(prefix) === 0) delete this._fkSetCache[k];
    });
  },

  clearDataCache(table) {
    if (table) {
      delete this._cache[table];
      delete this._pkCache[table];
      delete this._rowIndexCache[table];
      delete this._lastRowCache[table];
      this._clearFkSetsForTable_(table);
      return;
    }
    this._cache = {};
    this._pkCache = {};
    this._rowIndexCache = {};
    this._lastRowCache = {};
    this._idempotencyCache = null;
    this._fkSetCache = {};
    this._journalRows = {};
  },

  clearCache(table) {
    if (table) {
      this.clearDataCache(table);
      return;
    }
    this.clearDataCache();
    this._headerCache = {};
    this._sheetCache = {};
    this._maxRowsCache = {};
    this._formattedMaxRows = {};
    this._dirtyInLock = false;
    this._cacheDbId = '';
    if (typeof mnDbResetConnection_ === 'function') mnDbResetConnection_();
  },

  sheet(table) {
    this._ensureCacheScope_();
    if (this._sheetCache[table]) return this._sheetCache[table];
    const sh = mnDb_().getSheetByName(table);
    mnAssert_(sh, 'Thiếu tab dữ liệu: ' + table, 'INTERNAL_ERROR');
    this._sheetCache[table] = sh;
    return sh;
  },

  headers(table) {
    this._ensureCacheScope_();
    if (this._headerCache[table]) return this._headerCache[table].slice();
    const sh = this.sheet(table);
    mnAssert_(sh.getLastColumn() > 0, 'Bảng chưa có header: ' + table, 'INTERNAL_ERROR');
    const hdrs = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
    this._headerCache[table] = hdrs;
    return hdrs.slice();
  },

  _headersRef_(table) {
    this._ensureCacheScope_();
    if (this._headerCache[table]) return this._headerCache[table];
    const sh = this.sheet(table);
    mnAssert_(sh.getLastColumn() > 0, 'Bảng chưa có header: ' + table, 'INTERNAL_ERROR');
    const hdrs = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
    this._headerCache[table] = hdrs;
    return hdrs;
  },

  _allRaw_(table) {
    this._ensureCacheScope_();
    if (!this._cache[table]) {
      const sh = this.sheet(table), headers = this._headersRef_(table);
      const d = MN_SCHEMA._tables[table] || null;
      const pkColIdx = d ? headers.indexOf(d.pk) : -1;
      const rowIdx = Object.create(null);
      const lastRow = sh.getLastRow();
      this._lastRowCache[table] = lastRow;
      if (lastRow <= 1) {
        this._cache[table] = [];
      } else {
        const raw = sh.getRange(2, 1, lastRow - 1, headers.length).getValues();
        const rows = [];
        for (let i = 0; i < raw.length; i++) {
          const r = raw[i];
          let hasData = false;
          for (let c = 0; c < r.length; c++) {
            if (r[c] !== '' && r[c] !== null) { hasData = true; break; }
          }
          if (!hasData) continue;
          const o = {};
          for (let c = 0; c < headers.length; c++) o[headers[c]] = r[c];
          rows.push(o);
          if (pkColIdx >= 0 && r[pkColIdx] !== '' && r[pkColIdx] !== null) {
            rowIdx[String(r[pkColIdx])] = i + 2;
          }
        }
        this._cache[table] = rows;
      }
      this._rowIndexCache[table] = rowIdx;
      delete this._pkCache[table];
      this._clearFkSetsForTable_(table);
    }
    return this._cache[table];
  },

  all(table) {
    return this._allRaw_(table).map(r => Object.assign({}, r));
  },

  /** Bounded read page for archive/export jobs; offset counts physical data rows. */
  page(table, offset, limit) {
    const sh = this.sheet(table), headers = this._headersRef_(table);
    const totalRows = Math.max(0, sh.getLastRow() - 1);
    const start = Math.max(0, Math.floor(Number(offset) || 0));
    const size = Math.max(1, Math.min(2000, Math.floor(Number(limit) || 1000)));
    const count = Math.max(0, Math.min(size, totalRows - start));
    if (!count) return { rows: [], offset: start, nextOffset: start, totalRows, hasMore: false };
    const values = sh.getRange(start + 2, 1, count, headers.length).getValues();
    const rows = values.filter(r => r.some(v => v !== '' && v !== null)).map(r => {
      const o = {};
      for (let i = 0; i < headers.length; i++) o[headers[i]] = r[i];
      return o;
    });
    const nextOffset = start + count;
    return { rows, offset: start, nextOffset, totalRows, hasMore: nextOffset < totalRows };
  },

  _ensurePkCache_(table) {
    this._ensureCacheScope_();
    const d = MN_SCHEMA.table(table);
    const rows = this._allRaw_(table);
    if (!this._pkCache[table]) {
      const idx = Object.create(null);
      for (let i = 0; i < rows.length; i++) {
        idx[String(rows[i][d.pk])] = rows[i];
      }
      this._pkCache[table] = idx;
    }
    return this._pkCache[table];
  },

  byId(table, id) {
    if (id === '' || id === null || id === undefined) return null;
    const hit = this._ensurePkCache_(table)[String(id)];
    return hit ? Object.assign({}, hit) : null;
  },

  _pkSet_(table, refCol) {
    const cacheKey = table + ':' + refCol;
    if (this._fkSetCache[cacheKey]) return this._fkSetCache[cacheKey];
    const d = MN_SCHEMA.table(table);
    if (refCol === d.pk) {
      const pkMap = this._ensurePkCache_(table);
      const set = new Set(Object.keys(pkMap));
      this._fkSetCache[cacheKey] = set;
      return set;
    }
    const rows = this._allRaw_(table);
    const set = new Set();
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i][refCol];
      if (v !== '' && v !== null && v !== undefined) set.add(String(v));
    }
    this._fkSetCache[cacheKey] = set;
    return set;
  },

  _validateRowValues_(table, d, row) {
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
  },

  _validateRowRelations_(table, d, row, excludeId, existingRows, pkMap, extraRows) {
    const pkValue = row[d.pk];
    const pkStr = String(pkValue);
    const hasExclude = excludeId !== undefined && excludeId !== null;
    const excludeStr = hasExclude ? String(excludeId) : '';

    if (pkMap) {
      const pkHit = pkMap[pkStr];
      if (pkHit && !(hasExclude && String(pkHit[d.pk]) === excludeStr)) {
        mnAssert_(false, 'Vi phạm PRIMARY KEY ' + table + ': ' + d.pk + '=' + pkValue);
      }
    } else {
      const duplicatePk = existingRows.some(old =>
        !(hasExclude && String(old[d.pk]) === excludeStr) &&
        String(old[d.pk]) === pkStr
      );
      mnAssert_(!duplicatePk, 'Vi phạm PRIMARY KEY ' + table + ': ' + d.pk + '=' + pkValue);
    }
    if (extraRows && extraRows.length) {
      const dupExtraPk = extraRows.some(old =>
        !(hasExclude && String(old[d.pk]) === excludeStr) &&
        String(old[d.pk]) === pkStr
      );
      mnAssert_(!dupExtraPk, 'Vi phạm PRIMARY KEY ' + table + ': ' + d.pk + '=' + pkValue);
    }

    const matchExistingOrExtra = predicate =>
      existingRows.some(predicate) || (extraRows && extraRows.length ? extraRows.some(predicate) : false);

    (d.unique || []).forEach(fields => {
      // SQL-like nullable UNIQUE semantics: a tuple containing any blank value is not constrained.
      if (fields.some(f => row[f] === '' || row[f] === null || row[f] === undefined)) return;
      const duplicate = matchExistingOrExtra(old => {
        if (hasExclude && String(old[d.pk]) === excludeStr) return false;
        if (fields.some(f => old[f] === '' || old[f] === null || old[f] === undefined)) return false;
        return fields.every(f => String(old[f]) === String(row[f]));
      });
      mnAssert_(!duplicate, 'Vi phạm UNIQUE ' + table + ': ' + fields.join(' + '));
    });

    (d.uniqueActive || []).forEach(rule => {
      if (row[rule.activeColumn] !== rule.activeValue) return;
      const duplicate = matchExistingOrExtra(old => {
        if (hasExclude && String(old[d.pk]) === excludeStr) return false;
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
      mnAssert_(parentDef.columns.some(c => c.name === fk.ref), 'FK đích không có trong schema.');
      const targetSet = this._pkSet_(fk.table, fk.ref);
      mnAssert_(targetSet.has(String(value)),
        'FK không tồn tại: ' + table + '.' + fk.column + ' → ' + fk.table + '.' + fk.ref);
    });
    if (typeof d.validate === 'function') d.validate(row, this);
  },

  validate(table, row, excludeId, extraRows) {
    const d = MN_SCHEMA.table(table);
    this._validateRowValues_(table, d, row);
    // Read the current table once for PK and in-table UNIQUE checks. This also
    // keeps all checks in this validation pass on one consistent snapshot.
    const existingRows = this._allRaw_(table);
    const pkMap = this._ensurePkCache_(table);
    this._validateRowRelations_(table, d, row, excludeId, existingRows, pkMap, extraRows);
    return true;
  },

  insert(table, input, actorId, requestKey) {
    return this.withLock(() => this.insertUnlocked_(table, input, actorId, requestKey));
  },

  update(table, id, changes, actorId, reason) {
    return this.withLock(() => this.updateUnlocked_(table, id, changes, actorId, reason));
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

  _sheetMaxRows_(cacheKey, sh) {
    if (this._maxRowsCache[cacheKey] !== undefined) return this._maxRowsCache[cacheKey];
    const maxRows = sh.getMaxRows();
    this._maxRowsCache[cacheKey] = maxRows;
    return maxRows;
  },

  _tableLastRow_(table, sh) {
    if (this._lastRowCache[table] !== undefined) return this._lastRowCache[table];
    const lastRow = sh.getLastRow();
    this._lastRowCache[table] = lastRow;
    return lastRow;
  },

  _applyTextSpans_(sh, cols, isText, startRow, numRows) {
    if (numRows <= 0) return;
    let start = 0;
    while (start < cols.length) {
      if (!isText(cols[start])) { start++; continue; }
      let end = start + 1;
      while (end < cols.length && isText(cols[end])) end++;
      sh.getRange(startRow, start + 1, numRows, end - start).setNumberFormat('@');
      start = end;
    }
  },

  _ensureSheetCapacityAndFormat_(table, startRow, numRows) {
    const d = MN_SCHEMA.table(table), sh = this.sheet(table);
    const cols = d.columns;
    const isText = col => ['ID', 'TEXT', 'URL', 'JSON'].includes(col.type);
    const neededLastRow = startRow + numRows - 1;
    let maxRows = this._sheetMaxRows_(table, sh);

    if (neededLastRow > maxRows) {
      const growBy = Math.max(200, neededLastRow - maxRows);
      sh.insertRowsAfter(maxRows, growBy);
      const newMaxRows = maxRows + growBy;
      this._maxRowsCache[table] = newMaxRows;
      this._applyTextSpans_(sh, cols, isText, maxRows + 1, growBy);
      if (this._formattedMaxRows[table] && this._formattedMaxRows[table] >= maxRows) {
        this._formattedMaxRows[table] = newMaxRows;
      }
      maxRows = newMaxRows;
    }

    if ((this._formattedMaxRows[table] || 0) >= neededLastRow) return;

    if (!this._formattedMaxRows[table]) {
      const probe = sh.getRange(2, 1, 1, cols.length);
      if (typeof probe.getNumberFormats === 'function') {
        const fmts = probe.getNumberFormats()[0];
        let allTextOk = true;
        for (let i = 0; i < cols.length; i++) {
          if (isText(cols[i]) && fmts[i] !== '@') {
            allTextOk = false;
            break;
          }
        }
        if (allTextOk) {
          this._formattedMaxRows[table] = maxRows;
          if (neededLastRow <= maxRows) return;
        }
      }
    }

    const formatFrom = Math.max(2, (this._formattedMaxRows[table] || 1) + 1);
    const formatCount = Math.max(numRows, maxRows - formatFrom + 1);
    this._applyTextSpans_(sh, cols, isText, formatFrom, formatCount);
    this._formattedMaxRows[table] = Math.max(maxRows, formatFrom + formatCount - 1);
  },

  /**
   * Ensure identifier/text columns in target row(s) are Plain text (@).
   * Pre-formatted business tabs are verified once per session to avoid repeated RPCs.
   */
  formatTextColumns_(table, rowNumber) {
    this._ensureTextFormat_(table, rowNumber, 1);
  },

  _ensureTextFormat_(table, startRow, numRows) {
    this._ensureSheetCapacityAndFormat_(table, startRow, numRows);
  },

  /**
   * Execute a compound domain operation under the ScriptLock.
   * Clears only row-data caches upon acquiring the lock (keeping Spreadsheet
   * connection, sheet handles, and row-1 headers warm across lock acquisitions),
   * and flushes pending SpreadsheetApp writes before releasing the lock.
   */
  withLock(callback) {
    return mnWithLock_(() => {
      this.clearDataCache();
      this._dirtyInLock = false;
      let succeeded = false;
      try {
        const res = callback();
        succeeded = true;
        return res;
      } finally {
        if (this._dirtyInLock) {
          SpreadsheetApp.flush();
          this._dirtyInLock = false;
        }
        if (!succeeded) {
          this.clearDataCache();
        }
      }
    });
  },

  _cacheUpsertRow_(table, pkName, row, physicalRowNumber) {
    const pkKey = String(row[pkName]);
    const copy = Object.assign({}, row);
    if (this._cache[table]) {
      const existingIdx = this._cache[table].findIndex(r => String(r[pkName]) === pkKey);
      if (existingIdx >= 0) this._cache[table][existingIdx] = copy;
      else this._cache[table].push(copy);
    }
    if (this._pkCache[table]) {
      this._pkCache[table][pkKey] = copy;
    }
    if (!this._rowIndexCache[table]) this._rowIndexCache[table] = Object.create(null);
    if (physicalRowNumber >= 2) {
      this._rowIndexCache[table][pkKey] = physicalRowNumber;
      if (this._lastRowCache[table] === undefined || physicalRowNumber > this._lastRowCache[table]) {
        this._lastRowCache[table] = physicalRowNumber;
      }
    }
    this._clearFkSetsForTable_(table);
    if ((table === 'Roles' || table === 'Permissions' || table === 'RolePermissions') &&
        typeof mnAuthzInvalidateCatalogCache_ === 'function') {
      mnAuthzInvalidateCatalogCache_();
    }
    if ((table === 'Categories' || table === 'Units' || table === 'Products' ||
         table === 'PriceLists' || table === 'PriceListItems' || table === 'TaxRules' ||
         table === 'PromotionCampaigns' || table === 'PromotionWindows') &&
        typeof mnCatalogInvalidateStorefrontCache_ === 'function') {
      mnCatalogInvalidateStorefrontCache_();
    }
  },

  insertUnlocked_(table, input, actorId, requestKey) {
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
    const headers = this._headersRef_(table);
    mnAssert_(headers.length === cols.length && headers.every((h, i) => h === cols[i]),
      'Header không khớp schema tại ' + table + '. Cần migration, không tự ghi lệch cột.', 'INTERNAL_ERROR');

    const journalId = this.journalStart_('INSERT', table, row[d.pk], row);
    const targetSheet = this.sheet(table);
    const targetRow = Math.max(1, this._tableLastRow_(table, targetSheet)) + 1;
    this._ensureSheetCapacityAndFormat_(table, targetRow, 1);
    targetSheet.getRange(targetRow, 1, 1, headers.length)
      .setValues([headers.map(h => row[h] === undefined ? '' : row[h])]);
    this._dirtyInLock = true;
    this._cacheUpsertRow_(table, d.pk, row, targetRow);
    this.journalFinish_(journalId, 'COMMITTED');

    const result = { success: true, id: row[d.pk], data: row };
    if (requestKey) this.idempotencyPut_(requestKey, result);
    this.audit_(actorId, table, row[d.pk], 'INSERT', null, row);
    return result;
  },

  /**
   * Batch insert multiple validated rows into one table inside an active withLock().
   * Reduces N individual sheet/journal/audit writes into contiguous setValues() calls.
   */
  batchInsertUnlocked_(table, inputs, actorId) {
    if (!Array.isArray(inputs) || !inputs.length) return [];
    if (inputs.length === 1) return [this.insertUnlocked_(table, inputs[0], actorId)];

    const d = MN_SCHEMA.table(table);
    const cols = d.columns.map(c => c.name);
    const headers = this._headersRef_(table);
    mnAssert_(headers.length === cols.length && headers.every((h, i) => h === cols[i]),
      'Header không khớp schema tại ' + table + '. Cần migration, không tự ghi lệch cột.', 'INTERNAL_ERROR');

    const now = mnNow_();
    const hasCreatedAt = cols.includes('created_at');
    const hasUpdatedAt = cols.includes('updated_at');
    const hasCreatedBy = cols.includes('created_by');
    const hasUpdatedBy = cols.includes('updated_by');

    const existingRows = this._allRaw_(table);
    const pkMap = this._ensurePkCache_(table);
    const prepared = [];
    for (let i = 0; i < inputs.length; i++) {
      const row = Object.assign({}, inputs[i] || {});
      row[d.pk] = row[d.pk] || mnId_();
      if (hasCreatedAt && !row.created_at) row.created_at = now;
      if (hasUpdatedAt) row.updated_at = now;
      if (hasCreatedBy && actorId && !row.created_by) row.created_by = actorId;
      if (hasUpdatedBy && actorId) row.updated_by = actorId;
      this.normalizeTextColumns_(table, row);
      this._validateRowValues_(table, d, row);
      this._validateRowRelations_(table, d, row, null, existingRows, pkMap, prepared);
      prepared.push(row);
    }

    const journalEntries = prepared.map(row => ({
      operation: 'INSERT',
      table: table,
      entityId: row[d.pk],
      payload: row
    }));
    const journalBatch = this._journalBatchStart_(journalEntries);

    const targetSheet = this.sheet(table);
    const startRow = Math.max(1, this._tableLastRow_(table, targetSheet)) + 1;
    this._ensureSheetCapacityAndFormat_(table, startRow, prepared.length);
    const matrix = prepared.map(row => headers.map(h => row[h] === undefined ? '' : row[h]));
    targetSheet.getRange(startRow, 1, prepared.length, headers.length).setValues(matrix);
    this._dirtyInLock = true;

    for (let i = 0; i < prepared.length; i++) {
      this._cacheUpsertRow_(table, d.pk, prepared[i], startRow + i);
    }
    this._journalBatchFinish_(journalBatch, 'COMMITTED');
    this._auditBatch_(prepared.map(row => ({
      actorId,
      entityType: table,
      entityId: row[d.pk],
      action: 'INSERT',
      before: null,
      after: row,
      reason: ''
    })));
    return prepared.map(row => ({ success: true, id: row[d.pk], data: row }));
  },

  updateUnlocked_(table, id, changes, actorId, reason) {
    const d = MN_SCHEMA.table(table);
    mnAssert_(!d.appendOnly, 'Bảng append-only không cho update: ' + table, 'CONFLICT');
    const sh = this.sheet(table), headers = this._headersRef_(table);
    const old = this.byId(table, id);
    mnAssert_(old, 'Không tìm thấy ' + table + ' ID=' + id, 'NOT_FOUND');
    const next = Object.assign({}, old, changes || {});
    next[d.pk] = old[d.pk];
    if (headers.includes('updated_at')) next.updated_at = mnNow_();
    if (headers.includes('updated_by') && actorId) next.updated_by = actorId;
    this.normalizeTextColumns_(table, next);
    this.validate(table, next, id);

    const pkIndex = headers.indexOf(d.pk);
    let physicalRow = -1;
    const hintRow = this._rowIndexCache[table] ? this._rowIndexCache[table][String(id)] : 0;
    if (hintRow >= 2 && this._cache[table]) {
      physicalRow = hintRow;
    } else {
      const lastRow = this._tableLastRow_(table, sh);
      if (hintRow >= 2 && hintRow <= lastRow) {
        if (String(sh.getRange(hintRow, pkIndex + 1).getValue()) === String(id)) physicalRow = hintRow;
      }
      if (physicalRow < 0 && lastRow >= 2) {
        const pkCol = sh.getRange(2, pkIndex + 1, lastRow - 1, 1).getValues();
        const idx = pkCol.findIndex(r => String(r[0]) === String(id));
        if (idx >= 0) physicalRow = idx + 2;
      }
    }
    mnAssert_(physicalRow >= 2, 'Không xác định được dòng dữ liệu cần cập nhật.', 'NOT_FOUND');
    const journalId = this.journalStart_('UPDATE', table, id, { before: old, after: next });
    this._ensureSheetCapacityAndFormat_(table, physicalRow, 1);
    sh.getRange(physicalRow, 1, 1, headers.length).setValues([headers.map(h => next[h] ?? '')]);
    this._dirtyInLock = true;
    this._cacheUpsertRow_(table, d.pk, next, physicalRow);
    this.journalFinish_(journalId, 'COMMITTED');
    this.audit_(actorId, table, id, 'UPDATE', old, next, reason);
    return { success: true, id, data: next };
  },

  /**
   * Batch update multiple rows in one table inside an active withLock().
   * Each entry is { id, changes, reason? }.
   */
  batchUpdateUnlocked_(table, updates, actorId, defaultReason) {
    if (!Array.isArray(updates) || !updates.length) return [];
    if (updates.length === 1) {
      const u = updates[0];
      return [this.updateUnlocked_(table, u.id, u.changes, actorId, u.reason !== undefined ? u.reason : defaultReason)];
    }
    const d = MN_SCHEMA.table(table);
    mnAssert_(!d.appendOnly, 'Bảng append-only không cho update: ' + table, 'CONFLICT');
    const sh = this.sheet(table), headers = this._headersRef_(table);
    const hasUpdatedAt = headers.includes('updated_at');
    const hasUpdatedBy = headers.includes('updated_by');
    const now = mnNow_();

    const baseRows = this._allRaw_(table);
    const pkMap = this._ensurePkCache_(table);
    const stagedMap = Object.create(null);
    const stagedList = [];
    let maxPhysicalRow = 2;

    for (let i = 0; i < updates.length; i++) {
      const entry = updates[i] || {};
      const idStr = String(entry.id);
      const base = stagedMap[idStr] || pkMap[idStr];
      mnAssert_(base, 'Không tìm thấy ' + table + ' ID=' + entry.id, 'NOT_FOUND');
      const old = Object.assign({}, base);
      const next = Object.assign({}, old, entry.changes || {});
      next[d.pk] = old[d.pk];
      if (hasUpdatedAt) next.updated_at = now;
      if (hasUpdatedBy && actorId) next.updated_by = actorId;
      this.normalizeTextColumns_(table, next);
      this._validateRowValues_(table, d, next);

      // Build current snapshot reflecting earlier staged updates in this batch.
      const effectiveRows = baseRows.map(r => stagedMap[String(r[d.pk])] || r);
      const effectivePkMap = Object.assign(Object.create(null), pkMap, stagedMap);
      this._validateRowRelations_(table, d, next, old[d.pk], effectiveRows, effectivePkMap, null);

      const physicalRow = this._rowIndexCache[table] ? this._rowIndexCache[table][idStr] : 0;
      mnAssert_(physicalRow >= 2, 'Không xác định được dòng dữ liệu cần cập nhật.', 'NOT_FOUND');
      if (physicalRow > maxPhysicalRow) maxPhysicalRow = physicalRow;
      stagedMap[idStr] = next;
      stagedList.push({
        id: entry.id,
        old,
        next,
        physicalRow,
        reason: entry.reason !== undefined ? entry.reason : (defaultReason || '')
      });
    }

    const journalBatch = this._journalBatchStart_(stagedList.map(item => ({
      operation: 'UPDATE',
      table: table,
      entityId: item.id,
      payload: { before: item.old, after: item.next }
    })));
    this._ensureSheetCapacityAndFormat_(table, maxPhysicalRow, 1);

    for (let i = 0; i < stagedList.length; i++) {
      const item = stagedList[i];
      sh.getRange(item.physicalRow, 1, 1, headers.length)
        .setValues([headers.map(h => item.next[h] ?? '')]);
      this._cacheUpsertRow_(table, d.pk, item.next, item.physicalRow);
    }
    this._dirtyInLock = true;
    this._journalBatchFinish_(journalBatch, 'COMMITTED');
    this._auditBatch_(stagedList.map(item => ({
      actorId,
      entityType: table,
      entityId: item.id,
      action: 'UPDATE',
      before: item.old,
      after: item.next,
      reason: item.reason
    })));
    return stagedList.map(item => ({ success: true, id: item.id, data: item.next }));
  },

  /** Infrastructure tables are append/update controlled internally. */
  infra(name) {
    this._ensureCacheScope_();
    const cacheKey = '__INFRA__:' + name;
    if (this._sheetCache[cacheKey]) return this._sheetCache[cacheKey];
    const sh = mnDb_().getSheetByName(name);
    mnAssert_(sh, 'Thiếu infrastructure tab: ' + name, 'INTERNAL_ERROR');
    this._sheetCache[cacheKey] = sh;
    return sh;
  },

  _infraReserveRows_(name, sh, count) {
    const cacheKey = '__INFRA__:' + name;
    const prev = this._lastRowCache[cacheKey];
    const lastRow = prev !== undefined ? prev : Math.max(1, sh.getLastRow());
    const startRow = lastRow + 1;
    const neededLastRow = startRow + count - 1;
    const maxRows = this._sheetMaxRows_(cacheKey, sh);
    if (neededLastRow > maxRows) {
      const growBy = Math.max(200, neededLastRow - maxRows);
      sh.insertRowsAfter(maxRows, growBy);
      this._maxRowsCache[cacheKey] = maxRows + growBy;
    }
    this._lastRowCache[cacheKey] = neededLastRow;
    return startRow;
  },

  journalStart_(operation, table, entityId, payload) {
    const sh = this.infra(MN.INFRA.TX_JOURNAL), id = mnId_();
    const targetRow = this._infraReserveRows_(MN.INFRA.TX_JOURNAL, sh, 1);
    const payloadJson = JSON.stringify(payload);
    const startedAt = mnNow_();
    sh.getRange(targetRow, 1, 1, 8).setValues([[
      id, operation, table, String(entityId), 'PREPARED', payloadJson, startedAt, ''
    ]]);
    this._dirtyInLock = true;
    this._journalRows[id] = { row: targetRow, payloadJson, startedAt };
    return id;
  },

  journalFinish_(id, status) {
    const sh = this.infra(MN.INFRA.TX_JOURNAL);
    const hint = this._journalRows[id];
    if (hint && typeof hint === 'object' && hint.row >= 2) {
      sh.getRange(hint.row, 5, 1, 4).setValues([[status, hint.payloadJson, hint.startedAt, mnNow_()]]);
      this._dirtyInLock = true;
      delete this._journalRows[id];
      return;
    }
    let rowNumber = -1;
    const lastRow = sh.getLastRow();
    if (typeof hint === 'number' && hint >= 2 && hint <= lastRow) {
      if (String(sh.getRange(hint, 1).getValue()) === String(id)) rowNumber = hint;
    }
    if (rowNumber < 0 && lastRow >= 2) {
      const rows = sh.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = rows.length - 1; i >= 0; i--) {
        if (String(rows[i][0]) === String(id)) {
          rowNumber = i + 2;
          break;
        }
      }
    }
    mnAssert_(rowNumber >= 2, 'Không tìm thấy transaction journal: ' + id, 'INTERNAL_ERROR');
    sh.getRange(rowNumber, 5).setValue(status);
    sh.getRange(rowNumber, 8).setValue(mnNow_());
    this._dirtyInLock = true;
    delete this._journalRows[id];
  },

  _journalBatchStart_(entries) {
    if (!entries.length) return null;
    const sh = this.infra(MN.INFRA.TX_JOURNAL);
    const startRow = this._infraReserveRows_(MN.INFRA.TX_JOURNAL, sh, entries.length);
    const startedAt = mnNow_();
    const matrix = [];
    const payloadJsons = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const payloadJson = JSON.stringify(e.payload);
      payloadJsons.push(payloadJson);
      matrix.push([
        mnId_(), e.operation, e.table, String(e.entityId), 'PREPARED',
        payloadJson, startedAt, ''
      ]);
    }
    sh.getRange(startRow, 1, entries.length, 8).setValues(matrix);
    this._dirtyInLock = true;
    return { startRow, count: entries.length, payloadJsons, startedAt };
  },

  _journalBatchFinish_(batch, status) {
    if (!batch || !batch.count) return;
    const sh = this.infra(MN.INFRA.TX_JOURNAL);
    const finishedAt = mnNow_();
    const matrix = [];
    for (let i = 0; i < batch.count; i++) {
      matrix.push([status, batch.payloadJsons[i], batch.startedAt, finishedAt]);
    }
    sh.getRange(batch.startRow, 5, batch.count, 4).setValues(matrix);
    this._dirtyInLock = true;
  },

  idempotencyGet_(key) {
    if (!key) return null;
    if (!this._idempotencyCache) {
      const sh = this.infra(MN.INFRA.IDEMPOTENCY);
      const lastRow = sh.getLastRow();
      this._lastRowCache['__INFRA__:' + MN.INFRA.IDEMPOTENCY] = lastRow;
      const map = Object.create(null);
      if (lastRow > 1) {
        const rows = sh.getRange(2, 1, lastRow - 1, 4).getValues();
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          if (r[0] !== '' && r[0] !== null) map[String(r[0])] = r[2];
        }
      }
      this._idempotencyCache = map;
    }
    const raw = this._idempotencyCache[String(key)];
    return raw ? { success: true, replayed: true, result: JSON.parse(raw) } : null;
  },

  idempotencyPut_(key, result) {
    const sh = this.infra(MN.INFRA.IDEMPOTENCY);
    const targetRow = this._infraReserveRows_(MN.INFRA.IDEMPOTENCY, sh, 1);
    const serialized = JSON.stringify(result);
    sh.getRange(targetRow, 1, 1, 4).setValues([[String(key), 'DONE', serialized, mnNow_()]]);
    if (this._idempotencyCache) this._idempotencyCache[String(key)] = serialized;
    this._dirtyInLock = true;
  },

  _redactAuditPayload_(entityType, obj) {
    if (!obj) return '';
    if (entityType === 'Users' && (obj.password_hash !== undefined || obj.password_salt !== undefined)) {
      const sanitized = Object.assign({}, obj);
      if (sanitized.password_hash !== undefined) sanitized.password_hash = '[REDACTED]';
      if (sanitized.password_salt !== undefined) sanitized.password_salt = '[REDACTED]';
      return JSON.stringify(sanitized);
    }
    return JSON.stringify(obj);
  },

  audit_(actorId, entityType, entityId, action, before, after, reason) {
    if (!MN_SCHEMA._tables.AuditLogs) return;
    const d = MN_SCHEMA.table('AuditLogs'), sh = this.sheet('AuditLogs');
    const entityDef = MN_SCHEMA._tables[entityType];
    const moduleCode = entityDef ? entityDef.module : d.module;
    const row = {
      audit_log_id: mnId_(), actor_user_id: actorId || '',
      module_code: moduleCode, entity_type: entityType, entity_id: String(entityId),
      action_code: action,
      before_json: this._redactAuditPayload_(entityType, before),
      after_json: this._redactAuditPayload_(entityType, after),
      occurred_at: mnNow_(), reason: reason || ''
    };
    const headers = this._headersRef_('AuditLogs');
    const targetRow = Math.max(1, this._tableLastRow_('AuditLogs', sh)) + 1;
    this._ensureSheetCapacityAndFormat_('AuditLogs', targetRow, 1);
    sh.getRange(targetRow, 1, 1, headers.length)
      .setValues([headers.map(h => row[h] ?? '')]);
    this._dirtyInLock = true;
    this._cacheUpsertRow_('AuditLogs', d.pk, row, targetRow);
  },

  _auditBatch_(entries) {
    if (!entries || !entries.length || !MN_SCHEMA._tables.AuditLogs) return;
    const d = MN_SCHEMA.table('AuditLogs'), sh = this.sheet('AuditLogs');
    const headers = this._headersRef_('AuditLogs');
    const now = mnNow_();
    const startRow = Math.max(1, this._tableLastRow_('AuditLogs', sh)) + 1;
    this._ensureSheetCapacityAndFormat_('AuditLogs', startRow, entries.length);
    const rows = [];
    const matrix = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const entityDef = MN_SCHEMA._tables[e.entityType];
      const moduleCode = entityDef ? entityDef.module : d.module;
      const row = {
        audit_log_id: mnId_(), actor_user_id: e.actorId || '',
        module_code: moduleCode, entity_type: e.entityType, entity_id: String(e.entityId),
        action_code: e.action,
        before_json: this._redactAuditPayload_(e.entityType, e.before),
        after_json: this._redactAuditPayload_(e.entityType, e.after),
        occurred_at: now, reason: e.reason || ''
      };
      rows.push(row);
      matrix.push(headers.map(h => row[h] ?? ''));
    }
    sh.getRange(startRow, 1, rows.length, headers.length).setValues(matrix);
    this._dirtyInLock = true;
    for (let i = 0; i < rows.length; i++) {
      this._cacheUpsertRow_('AuditLogs', d.pk, rows[i], startRow + i);
    }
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
    unique:[UK('username'),UK('phone'),UK('email')],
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

  StockAdjustmentRequests: {
    pk:'adjustment_request_id',
    columns:[
      C('adjustment_request_id','ID',true),C('adjustment_code','TEXT',true),
      C('warehouse_id','ID',true),C('product_id','ID',true),C('unit_id','ID',true),
      C('quantity_change','DECIMAL',true),C('reason','TEXT',true),
      C('request_status','TEXT',true,{enum:['REQUESTED','APPROVED','REJECTED','APPLIED']}),
      C('requested_by','ID',true),C('requested_at','TS',true),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),
      C('review_note','TEXT',false),C('applied_movement_id','ID',false),
      C('applied_at','TS',false)
    ],
    unique:[UK('adjustment_code')],
    foreignKeys:[
      FK('warehouse_id','Warehouses','warehouse_id'),
      FK('product_id','Products','product_id'),FK('unit_id','Units','unit_id'),
      FK('requested_by','Users','user_id'),
      FK('reviewed_by','Users','user_id',true),
      FK('applied_movement_id','StockMovements','movement_id',true)
    ],
    validate:function(row){
      mnAssert_(row.quantity_change!==0,'quantity_change của điều chỉnh tồn không được bằng 0.');
      if(row.request_status==='APPLIED')
        mnAssert_(!!row.applied_movement_id,'Điều chỉnh APPLIED phải có StockMovement.');
      if(row.request_status==='REJECTED')
        mnAssert_(!!row.reviewed_by && !!row.reviewed_at,'Điều chỉnh REJECTED phải có người duyệt và thời gian.');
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
  ShipmentEvents: {
    pk:'shipment_event_id',
    appendOnly:true,
    columns:[
      C('shipment_event_id','ID',true),C('shipment_id','ID',true),
      C('shipment_item_id','ID',false),C('event_type','TEXT',true),
      C('old_value_json','JSON',false),C('new_value_json','JSON',false),
      C('event_payload_json','JSON',false),C('event_at','TS',true),
      C('event_by','ID',false),C('reason','TEXT',false)
    ],
    foreignKeys:[
      FK('shipment_id','Shipments','shipment_id'),
      FK('shipment_item_id','ShipmentItems','shipment_item_id',true),
      FK('event_by','Users','user_id',true)
    ]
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
      if(row.min_quantity!==undefined && row.min_quantity!=='' && row.min_quantity!==null &&
         row.max_quantity!==undefined && row.max_quantity!=='' && row.max_quantity!==null)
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
  const expected = 78;
  const actual = MN_SCHEMA.names().length;
  mnAssert_(actual === expected,
    'Số bảng schema chưa đúng. Mong đợi ' + expected + ', hiện có ' + actual + '.');
  MN_SCHEMAS_REGISTERED = true;
  return {success:true, alreadyRegistered:false, tableCount:actual, validation, modules:MN_SCHEMA.modules()};
}

/* ================= SOURCE: gas/db/04_BusinessTables.gs ================= */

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

/* ================= SOURCE: gas/db/05_SchemaTests.gs ================= */

/**
 * Schema test suite for the isolated MN_PPTANSAIGON Google Sheets workbook.
 * Read-only checks except mnRunIsolatedWorkbookAcceptance(), which creates a
 * new TEST_ spreadsheet and initializes it.
 */

function mnRunSchemaStaticTests() {
  mnRegisterAllSchemas();
  const failures=[],names=MN_SCHEMA.names(),expected=78;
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

/* ================= SOURCE: gas/db/06_ApiGateway.gs ================= */

/**
 * MN_PPTANSAIGON – Backend 2 independent Web App entry point.
 * Only this gateway is deployed with gas/db; gas/src (Backend 1) is excluded.
 * All non-auth routes resolve a server-side session and derive the actor from it.
 */
const MN_API = Object.freeze({
  VERSION:'v1',
  MAX_BODY_CHARS:65536,
  ACTIONS:Object.freeze({
    mnAuthRegister:{method:'POST',handler:'AUTH'},
    mnAuthLogin:{method:'POST',handler:'AUTH'},
    mnAuthStaffLogin:{method:'POST',handler:'AUTH'},
    mnAuthMe:{method:'POST',handler:'AUTH'},
    mnAuthUpdateProfile:{method:'POST',handler:'BUSINESS'},
    mnAuthCreateStaff:{method:'POST',handler:'BUSINESS'},
    mnAuthListStaff:{method:'POST',handler:'BUSINESS'},
    mnAuthUpdateStaff:{method:'POST',handler:'BUSINESS'},
    mnAuthSetStaffStatus:{method:'POST',handler:'BUSINESS'},
    mnAuthChangePassword:{method:'POST',handler:'BUSINESS'},
    mnAuthLogout:{method:'POST',handler:'AUTH'},

    mnCrmCreateCustomer:{method:'POST',handler:'BUSINESS'},
    mnCrmUpdateCustomer:{method:'POST',handler:'BUSINESS'},
    mnCrmAssignSalesOwner:{method:'POST',handler:'BUSINESS'},
    mnCrmAddCustomerAddress:{method:'POST',handler:'BUSINESS'},
    mnCrmUpdateCustomerAddress:{method:'POST',handler:'BUSINESS'},
    mnCrmListCustomerAddresses:{method:'POST',handler:'BUSINESS'},
    mnCrmSearchCustomers:{method:'POST',handler:'BUSINESS'},
    mnCrmSetDefaultCustomerAddress:{method:'POST',handler:'BUSINESS'},
    mnKvImportCustomerXlsx:{method:'POST',handler:'BUSINESS'},
    mnKvInspectCustomerImport:{method:'POST',handler:'BUSINESS'},
    mnKvCommitCustomerImport:{method:'POST',handler:'BUSINESS'},
    mnKvReviewCustomerLink:{method:'POST',handler:'BUSINESS'},
    mnKvSuggestCustomerMatches:{method:'POST',handler:'BUSINESS'},
    mnKvStartCustomerImport:{method:'POST',handler:'BUSINESS'},
    mnKvStageCustomerRows:{method:'POST',handler:'BUSINESS'},
    mnKvCreateCustomerLink:{method:'POST',handler:'BUSINESS'},
    mnKvGetWorkspace:{method:'POST',handler:'BUSINESS'},
    mnKvReviewNote:{method:'POST',handler:'BUSINESS'},
    mnKvStartOrderImport:{method:'POST',handler:'BUSINESS'},
    mnKvStageOrderRows:{method:'POST',handler:'BUSINESS'},
    mnKvInspectOrderImport:{method:'POST',handler:'BUSINESS'},
    mnKvCommitOrderImport:{method:'POST',handler:'BUSINESS'},
    mnKvImportOrderXlsx:{method:'POST',handler:'BUSINESS'},

    mnCatalogListProducts:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateCategory:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateUnit:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateProduct:{method:'POST',handler:'BUSINESS'},
    mnCatalogUpdateCategory:{method:'POST',handler:'BUSINESS'},
    mnCatalogUpdateUnit:{method:'POST',handler:'BUSINESS'},
    mnCatalogUpdateProduct:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreatePriceList:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreatePriceListItem:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateTaxRule:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateDeliveryFeeRule:{method:'POST',handler:'BUSINESS'},
    mnCatalogSetDeliveryZoneMap:{method:'POST',handler:'BUSINESS'},
    mnCatalogQuotePrice:{method:'POST',handler:'BUSINESS'},
    mnCatalogQuoteTax:{method:'POST',handler:'BUSINESS'},
    mnCatalogQuoteDeliveryFee:{method:'POST',handler:'BUSINESS'},
    mnCatalogQuoteOrder:{method:'POST',handler:'BUSINESS'},
    mnCatalogGetAdminWorkspace:{method:'POST',handler:'BUSINESS'},
    mnCatalogUpdatePriceListItem:{method:'POST',handler:'BUSINESS'},
    mnCatalogListCustomerDeliveryOptions:{method:'POST',handler:'BUSINESS'},
    mnCatalogSetupProductPackaging:{method:'POST',handler:'BUSINESS'},
    mnCatalogSaveCustomerUnitPref:{method:'POST',handler:'BUSINESS'},
    mnCatalogGetCustomerUnitPreference:{method:'POST',handler:'BUSINESS'},
    mnCatalogSetStatus:{method:'POST',handler:'BUSINESS'},
    mnPublicStorefront:{method:'POST',handler:'PUBLIC'},
    mnPublicReverseGeocode:{method:'POST',handler:'PUBLIC'},
    mnPublicQuoteGuestOrder:{method:'POST',handler:'PUBLIC'},
    mnPublicPlaceGuestOrder:{method:'POST',handler:'PUBLIC'},

    mnOrderCreateDraft:{method:'POST',handler:'BUSINESS'},
    mnOrderGetDetail:{method:'POST',handler:'BUSINESS'},
    mnOrderList:{method:'POST',handler:'BUSINESS'},
    mnOrderConfirm:{method:'POST',handler:'BUSINESS'},
    mnOrderCancel:{method:'POST',handler:'BUSINESS'},

    mnInventoryCreateWarehouse:{method:'POST',handler:'BUSINESS'},
    mnInventoryListWarehouses:{method:'POST',handler:'BUSINESS'},
    mnInventorySetWarehouseStatus:{method:'POST',handler:'BUSINESS'},
    mnInventoryCreateStockReceipt:{method:'POST',handler:'BUSINESS'},
    mnInventoryConfirmStockReceipt:{method:'POST',handler:'BUSINESS'},
    mnInventoryGetStockBalance:{method:'POST',handler:'BUSINESS'},
    mnInventoryGetProductAvailability:{method:'POST',handler:'BUSINESS'},
    mnInventoryCreateInboundReservation:{method:'POST',handler:'BUSINESS'},
    mnInventoryAllocateOrder:{method:'POST',handler:'BUSINESS'},
    mnInventoryReleaseOrderReservations:{method:'POST',handler:'BUSINESS'},
    mnInventoryRequestStockAdjustment:{method:'POST',handler:'BUSINESS'},
    mnInventoryReviewStockAdjustment:{method:'POST',handler:'BUSINESS'},
    mnInventoryGetStaffWorkspace:{method:'POST',handler:'BUSINESS'},

    mnDeliveryCreateVehicle:{method:'POST',handler:'BUSINESS'},
    mnDeliveryPlanShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryDispatchShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryUpdateItem:{method:'POST',handler:'BUSINESS'},
    mnDeliveryAddProof:{method:'POST',handler:'BUSINESS'},
    mnDeliveryRecordDriverLocation:{method:'POST',handler:'BUSINESS'},
    mnDeliveryStartGpsShare:{method:'POST',handler:'BUSINESS'},
    mnDeliveryStopGpsShare:{method:'POST',handler:'BUSINESS'},
    mnDeliveryGetShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryListMyShipments:{method:'POST',handler:'BUSINESS'},
    mnDeliveryListOperationalShipments:{method:'POST',handler:'BUSINESS'},
    mnDeliveryGetPlanningBoard:{method:'POST',handler:'BUSINESS'},
    mnDeliveryAssignDriver:{method:'POST',handler:'BUSINESS'},
    mnDeliverySetVehicleStatus:{method:'POST',handler:'BUSINESS'},
    mnDeliveryCancelShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryCloseShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryListStaffResources:{method:'POST',handler:'BUSINESS'},

    mnFinanceCreateReceipt:{method:'POST',handler:'BUSINESS'},
    mnFinanceConfirmReceipt:{method:'POST',handler:'BUSINESS'},
    mnFinanceAllocateReceipt:{method:'POST',handler:'BUSINESS'},
    mnFinanceReverseReceiptAllocation:{method:'POST',handler:'BUSINESS'},
    mnFinancePostSupplierLedgerEntry:{method:'POST',handler:'BUSINESS'},
    mnFinanceReverseSupplierLedgerEntry:{method:'POST',handler:'BUSINESS'},
    mnFinanceGetSupplierLedger:{method:'POST',handler:'BUSINESS'},
    mnFinanceGetCustomerLedger:{method:'POST',handler:'BUSINESS'},
    mnFinanceCreateVatRequest:{method:'POST',handler:'BUSINESS'},
    mnFinanceReviewVatRequest:{method:'POST',handler:'BUSINESS'},
    mnFinanceRecordEInvoice:{method:'POST',handler:'BUSINESS'},
    mnFinanceGetLoyaltyBalance:{method:'POST',handler:'BUSINESS'},
    mnFinanceAdjustLoyalty:{method:'POST',handler:'BUSINESS'},
    mnFinanceRedeemReward:{method:'POST',handler:'BUSINESS'},
    mnFinanceGetStaffWorkspace:{method:'POST',handler:'BUSINESS'},

    mnAuthzAssignRole:{method:'POST',handler:'BUSINESS'},
    mnAuthzRevokeRole:{method:'POST',handler:'BUSINESS'},

    mnPromotionCreateNotice:{method:'POST',handler:'BUSINESS'},
    mnPromotionReviewNotice:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateCampaign:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateWindow:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateRule:{method:'POST',handler:'BUSINESS'},
    mnPromotionReviewRule:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateBenefit:{method:'POST',handler:'BUSINESS'},
    mnPromotionApproveCampaign:{method:'POST',handler:'BUSINESS'},
    mnPromotionSetCampaignStatus:{method:'POST',handler:'BUSINESS'},
    mnPromotionRecordEvaluation:{method:'POST',handler:'BUSINESS'},
    mnPromotionListCampaigns:{method:'POST',handler:'BUSINESS'},
    mnPromotionListCustomerCampaigns:{method:'POST',handler:'BUSINESS'},
    mnPromotionGetAdminWorkspace:{method:'POST',handler:'BUSINESS'},
    mnSnapshotStartTableExport:{method:'POST',handler:'BUSINESS'},
    mnSnapshotContinueTableExport:{method:'POST',handler:'BUSINESS'},
    mnSnapshotGetStatus:{method:'POST',handler:'BUSINESS'},
    mnCatalogBulkUpsert:{method:'POST',handler:'BUSINESS'},
    mnCrmBulkCreateCustomers:{method:'POST',handler:'BUSINESS'},
    mnMediaList:{method:'POST',handler:'BUSINESS'},
    mnMediaSaveDriveAsset:{method:'POST',handler:'BUSINESS'},
    mnMediaBindToEntity:{method:'POST',handler:'BUSINESS'},
    mnMediaExportManifest:{method:'POST',handler:'BUSINESS'},
    mnCrmSaveTierRule:{method:'POST',handler:'BUSINESS'},
    mnFinanceSaveReward:{method:'POST',handler:'BUSINESS'},
    mnFinanceReviewRedemption:{method:'POST',handler:'BUSINESS'},
    mnFinanceSaveLoyaltyProgram:{method:'POST',handler:'BUSINESS'},
    mnPromotionAddRuleProduct:{method:'POST',handler:'BUSINESS'},
    mnPromotionAddStackingRule:{method:'POST',handler:'BUSINESS'},
    mnPromotionAddAudienceRule:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateDispatch:{method:'POST',handler:'BUSINESS'},
    mnPromotionSaveClaim:{method:'POST',handler:'BUSINESS'},
    mnOpsGetWorkspace:{method:'POST',handler:'BUSINESS'},
    mnOpsSaveWorkSchedule:{method:'POST',handler:'BUSINESS'},
    mnOpsManageBacklogBatch:{method:'POST',handler:'BUSINESS'},
    mnOpsMarkNotificationRead:{method:'POST',handler:'BUSINESS'},
    mnOpsSaveSystemSetting:{method:'POST',handler:'BUSINESS'}
  })
});

/** Public, non-sensitive health and read-only storefront endpoints. */
function doGet(e) {
  const action=String((e&&e.parameter&&e.parameter.action)||'health');
  if(action==='health') {
    return mnApiJson_({
      success:true,service:MN.APP_CODE,backend:'BACKEND_2',
      apiVersion:MN_API.VERSION,status:'READY'
    });
  }
  if(action==='storefront') {
    const requestId=mnId_();
    try {
      if (typeof MN_DB !== 'undefined' && MN_DB && typeof MN_DB.beginRequest_ === 'function') MN_DB.beginRequest_();
      else if (typeof MN_DB !== 'undefined' && MN_DB && typeof MN_DB.clearCache === 'function') MN_DB.clearCache();
      mnRegisterAllSchemas();
      const lang = String((e&&e.parameter&&e.parameter.lang)||'vi');
      const res=mnCatalogGetPublicStorefront_({ lang: lang });
      res.requestId=requestId;
      return mnApiJson_(res);
    } catch(error) {
      const publicError=mnApiPublicError_(error);
      return mnApiJson_(mnApiFailure_(publicError.code,publicError.message,requestId));
    }
  }
  return mnApiJson_(mnApiFailure_(
    'ROUTE_NOT_FOUND','API route không tồn tại.',mnId_()
  ));
}

function mnApiPublicDispatch_(body) {
  mnRegisterAllSchemas();
  const action=String(body.action||'');
  if(action==='mnPublicStorefront') {
    const filters = Object.assign({}, body.filters || {});
    if (body.lang && !filters.lang) filters.lang = body.lang;
    return mnCatalogGetPublicStorefront_(filters);
  }
  if(action==='mnPublicReverseGeocode') {
    return mnCatalogReverseGeocode_(body.input&&typeof body.input==='object'?body.input:body);
  }
  if(action==='mnPublicQuoteGuestOrder') {
    return mnCatalogQuoteGuestOrder_(body.input&&typeof body.input==='object'?body.input:body);
  }
  if(action==='mnPublicPlaceGuestOrder') {
    return mnOrderPlaceGuestOrder_(body.input&&typeof body.input==='object'?body.input:body);
  }
  throw mnFail_('ROUTE_NOT_FOUND','API action công khai không được hỗ trợ.');
}

/** Independent POST dispatcher for Backend 2. */
function doPost(e) {
  const requestId=mnId_();
  if (typeof MN_DB !== 'undefined' && MN_DB && typeof MN_DB.beginRequest_ === 'function') {
    MN_DB.beginRequest_();
  } else if (typeof MN_DB !== 'undefined' && MN_DB && typeof MN_DB.clearCache === 'function') {
    MN_DB.clearCache();
  }
  try {
    const raw=e&&e.postData?String(e.postData.contents||''):'';
    mnAssert_(raw.length>0,'Request body không được để trống.','VALIDATION_ERROR');
    mnAssert_(raw.length<=MN_API.MAX_BODY_CHARS,'Request body vượt giới hạn cho phép.','VALIDATION_ERROR');
    let body;
    try { body=JSON.parse(raw); }
    catch(parseError) {
      return mnApiJson_(mnApiFailure_('INVALID_JSON','Request body phải là JSON hợp lệ.',requestId));
    }
    mnAssert_(body&&typeof body==='object'&&!Array.isArray(body),
      'Request body phải là một JSON object.','VALIDATION_ERROR');
    const action=String(body.action||'');
    const route=MN_API.ACTIONS[action];
    if(!route||route.method!=='POST')
      return mnApiJson_(mnApiFailure_('ROUTE_NOT_FOUND','API action không được hỗ trợ.',requestId));
    let result;
    if(route.handler==='AUTH') result=mnAuthDispatch_(body);
    else if(route.handler==='PUBLIC') result=mnApiPublicDispatch_(body);
    else if(route.handler==='BUSINESS') result=mnApiBusinessDispatch_(body);
    else throw mnFail_('INTERNAL_ERROR','API handler chưa được triển khai.');
    if(result&&typeof result==='object') {
      result.requestId=requestId;
      return mnApiJson_(result);
    }
    return mnApiJson_({success:true,data:result,requestId:requestId});
  } catch(error) {
    const publicError=mnApiPublicError_(error);
    return mnApiJson_(mnApiFailure_(publicError.code,publicError.message,requestId));
  }
}

/** All business routes require a live server-side session. */
function mnApiBusinessDispatch_(body) {
  mnRegisterAllSchemas();
  const principal=mnAuthzResolvePrincipal_(body.sessionToken);
  mnAuthzRequirePrincipal_(principal);
  const input=body.input&&typeof body.input==='object'?body.input:{};
  switch(String(body.action||'')) {
    case 'mnAuthUpdateProfile':
      return mnAuthUpdateProfile_(input,principal);
    case 'mnAuthCreateStaff':
      return mnAuthCreateStaffUser_(input,principal);
    case 'mnAuthListStaff':
      return mnAuthListStaff_(body.filters,principal);
    case 'mnAuthUpdateStaff':
      return mnAuthUpdateStaff_(body.userId,body.changes,body.reason,principal);
    case 'mnAuthSetStaffStatus':
      return mnAuthSetStaffStatus_(body.userId,body.status,body.reason,principal);
    case 'mnAuthChangePassword':
      return mnAuthChangePassword_(input,principal);
    case 'mnCrmCreateCustomer':
      return mnCrmCreateCustomerForPrincipal_(input,principal);
    case 'mnCrmUpdateCustomer':
      return mnCrmUpdateCustomerForPrincipal_(body.customerId,body.changes,body.reason,principal);
    case 'mnCrmAssignSalesOwner':
      return mnCrmAssignSalesOwnerForPrincipal_(body.customerId,body.salesUserId,body.reason,principal);
    case 'mnCrmAddCustomerAddress':
      return mnCrmAddCustomerAddressForPrincipal_(input,principal);
    case 'mnCrmUpdateCustomerAddress':
      return mnCrmUpdateCustomerAddressForPrincipal_(body.addressId,body.changes,body.reason,principal);
    case 'mnCrmListCustomerAddresses':
      return mnCrmListCustomerAddressesForPrincipal_(body.customerId,principal);
    case 'mnCrmSearchCustomers':
      return mnCrmSearchCustomersForPrincipal_(body.filters,principal);
    case 'mnCrmSetDefaultCustomerAddress':
      return mnCrmSetDefaultCustomerAddressForPrincipal_(body.addressId,principal);

    case 'mnKvImportCustomerXlsx':
      return mnKvImportCustomerXlsxForPrincipal_(body.fileId,body.options,principal);
    case 'mnKvInspectCustomerImport':
      return mnKvInspectCustomerImportForPrincipal_(body.batchId,principal);
    case 'mnKvCommitCustomerImport':
      return mnKvCommitCustomerImportForPrincipal_(body.batchId,principal);
    case 'mnKvReviewCustomerLink':
      return mnKvReviewCustomerLinkForPrincipal_(body.linkId,body.decision,body.note,principal);
    case 'mnKvSuggestCustomerMatches':
      return mnKvSuggestCustomerMatchesForPrincipal_(body.kvCustomerId,principal);
    case 'mnKvStartOrderImport':
      return mnKvStartOrderImport(body.options,principal);
    case 'mnKvStageOrderRows':
      return mnKvStageOrderRows(body.batchId,body.rows,body.options,principal);
    case 'mnKvInspectOrderImport':
      return mnKvInspectOrderImportBatch(body.batchId,principal);
    case 'mnKvCommitOrderImport':
      return mnKvCommitOrderImportBatch(body.batchId,principal);
    case 'mnKvImportOrderXlsx':
      return mnKvImportOrderXlsx(body.fileId,body.options,principal);
    case 'mnKvStartCustomerImport':
      return mnKvStartCustomerImportForPrincipal_(body.options,principal);
    case 'mnKvStageCustomerRows':
      return mnKvStageCustomerRowsForPrincipal_(body.batchId,body.rows,body.options,principal);
    case 'mnKvCreateCustomerLink':
      return mnKvCreateCustomerLinkForPrincipal_(body.kvCustomerId,body.customerId,body.matchMethod,body.confidence,principal);
    case 'mnKvGetWorkspace':
      return mnKvGetWorkspaceForPrincipal_(body.filters,principal);
    case 'mnKvReviewNote':
      return mnKvReviewNoteForPrincipal_(body.noteReviewId,body.decision,body.reviewNote,principal);

    case 'mnCatalogListProducts':
      return mnCatalogListProducts_(body.filters,principal);
    case 'mnCatalogCreateCategory':
      return mnCatalogCreateCategory_(input,principal);
    case 'mnCatalogCreateUnit':
      return mnCatalogCreateUnit_(input,principal);
    case 'mnCatalogCreateProduct':
      return mnCatalogCreateProduct_(input,principal);
    case 'mnCatalogUpdateCategory':
      return mnCatalogUpdateCategory_(body.categoryId,body.changes,body.reason,principal);
    case 'mnCatalogUpdateUnit':
      return mnCatalogUpdateUnit_(body.unitId,body.changes,body.reason,principal);
    case 'mnCatalogUpdateProduct':
      return mnCatalogUpdateProduct_(body.productId,body.changes,body.reason,principal);
    case 'mnCatalogCreatePriceList':
      return mnCatalogCreatePriceList_(input,principal);
    case 'mnCatalogCreatePriceListItem':
      return mnCatalogCreatePriceListItem_(input,principal);
    case 'mnCatalogCreateTaxRule':
      return mnCatalogCreateTaxRule_(input,principal);
    case 'mnCatalogCreateDeliveryFeeRule':
      return mnCatalogCreateDeliveryFeeRule_(input,principal);
    case 'mnCatalogSetDeliveryZoneMap':
      return mnCatalogSetDeliveryZoneMap_(body.rules,principal);
    case 'mnCatalogQuotePrice':
      return mnCatalogQuotePrice_(input,principal);
    case 'mnCatalogQuoteTax':
      return mnCatalogQuoteTax_(input,principal);
    case 'mnCatalogQuoteDeliveryFee':
      return mnCatalogQuoteDeliveryFee_(input,principal);
    case 'mnCatalogQuoteOrder':
      return mnCatalogQuoteOrder_(input,principal);
    case 'mnCatalogGetAdminWorkspace':
      return mnCatalogGetAdminWorkspace_(principal);
    case 'mnCatalogUpdatePriceListItem':
      return mnCatalogUpdatePriceListItem_(body.priceItemId,body.changes,body.reason,principal);
    case 'mnCatalogListCustomerDeliveryOptions':
      return mnCatalogListCustomerDeliveryOptions_(input,principal);
    case 'mnCatalogSetupProductPackaging':
      return mnCatalogSetupProductPackaging_(input,principal);
    case 'mnCatalogSaveCustomerUnitPref':
      return mnCatalogSaveCustomerUnitPref_(input,principal);
    case 'mnCatalogGetCustomerUnitPreference':
      return mnCatalogGetCustomerUnitPreference_(input,principal);
    case 'mnCatalogSetStatus':
      return mnCatalogSetStatus_(body.table,body.id,body.status,body.reason,principal);

    case 'mnOrderCreateDraft':
      return mnOrderCreateDraft_(input,principal);
    case 'mnOrderGetDetail':
      return mnOrderGetDetail_(body.orderId,principal);
    case 'mnOrderList':
      return mnOrderList_(body.filters,principal);
    case 'mnOrderConfirm':
      return mnOrderConfirm_(body.orderId,body.reason,principal);
    case 'mnOrderCancel':
      return mnOrderCancel_(body.orderId,body.reason,principal);

    case 'mnInventoryCreateWarehouse':
      return mnInventoryCreateWarehouse_(input,principal);
    case 'mnInventoryListWarehouses':
      return mnInventoryListWarehouses_(principal);
    case 'mnInventorySetWarehouseStatus':
      return mnInventorySetWarehouseStatus_(body.warehouseId,body.status,body.reason,principal);
    case 'mnInventoryCreateStockReceipt':
      return mnInventoryCreateStockReceipt_(input,principal);
    case 'mnInventoryConfirmStockReceipt':
      return mnInventoryConfirmStockReceipt_(body.receiptId,body.reason,principal);
    case 'mnInventoryGetStockBalance':
      return mnInventoryGetStockBalance_(body.warehouseId,body.productId,principal);
    case 'mnInventoryGetProductAvailability':
      return mnInventoryGetProductAvailability_(body.productId,principal);
    case 'mnInventoryCreateInboundReservation':
      return mnInventoryCreateInboundReservation_(input,principal);
    case 'mnInventoryAllocateOrder':
      return mnInventoryAllocateOrder_(body.orderId,body.warehouseId,body.idempotencyKey,principal);
    case 'mnInventoryReleaseOrderReservations':
      return mnInventoryReleaseOrderReservations_(body.orderId,body.reason,principal);
    case 'mnInventoryRequestStockAdjustment':
      return mnInventoryRequestStockAdjustment_(input,principal);
    case 'mnInventoryReviewStockAdjustment':
      return mnInventoryReviewStockAdjustment_(body.adjustmentRequestId,body.decision,body.reviewNote,principal);
    case 'mnInventoryGetStaffWorkspace':
      return mnInventoryGetStaffWorkspace_(principal);

    case 'mnDeliveryCreateVehicle':
      return mnDeliveryCreateVehicle_(input,principal);
    case 'mnDeliveryPlanShipment':
      return mnDeliveryPlanShipment_(input,principal);
    case 'mnDeliveryDispatchShipment':
      return mnDeliveryDispatchShipment_(body.shipmentId,principal);
    case 'mnDeliveryUpdateItem':
      return mnDeliveryUpdateItem_(body.shipmentItemId,input,principal);
    case 'mnDeliveryAddProof':
      return mnDeliveryAddProof_(input,principal);
    case 'mnDeliveryRecordDriverLocation':
      return mnDeliveryRecordDriverLocation_(input,principal);
    case 'mnDeliveryStartGpsShare':
      return mnDeliveryStartGpsShare_(body.shipmentId,principal);
    case 'mnDeliveryStopGpsShare':
      return mnDeliveryStopGpsShare_(body.shipmentId,principal);
    case 'mnDeliveryGetShipment':
      return mnDeliveryGetShipment_(body.shipmentId,principal);
    case 'mnDeliveryListMyShipments':
      return mnDeliveryListMyShipments_(principal);
    case 'mnDeliveryListOperationalShipments':
      return mnDeliveryListOperationalShipments_(principal);
    case 'mnDeliveryGetPlanningBoard':
      return mnDeliveryGetPlanningBoard_(principal);
    case 'mnDeliveryAssignDriver':
      return mnDeliveryAssignDriver_(body.shipmentId,body.driverUserId,body.vehicleId,body.reason,principal);
    case 'mnDeliverySetVehicleStatus':
      return mnDeliverySetVehicleStatus_(body.vehicleId,body.status,body.reason,principal);
    case 'mnDeliveryCancelShipment':
      return mnDeliveryCancelShipment_(body.shipmentId,body.reason,principal);
    case 'mnDeliveryCloseShipment':
      return mnDeliveryCloseShipment_(body.shipmentId,body.reason,principal);
    case 'mnDeliveryListStaffResources':
      return mnDeliveryListStaffResources_(principal);

    case 'mnFinanceCreateReceipt':
      return mnFinanceCreateReceipt_(input,principal);
    case 'mnFinanceConfirmReceipt':
      return mnFinanceConfirmReceipt_(body.receiptId,body.reason,principal);
    case 'mnFinanceAllocateReceipt':
      return mnFinanceAllocateReceipt_(input,principal);
    case 'mnFinanceReverseReceiptAllocation':
      return mnFinanceReverseReceiptAllocation_(body.allocationId,body.reason,principal);
    case 'mnFinancePostSupplierLedgerEntry':
      return mnFinancePostSupplierLedgerEntry_(input,principal);
    case 'mnFinanceReverseSupplierLedgerEntry':
      return mnFinanceReverseSupplierLedgerEntry_(body.entryId,body.reason,principal);
    case 'mnFinanceGetSupplierLedger':
      return mnFinanceGetSupplierLedger_(body.counterpartyCode,principal);
    case 'mnFinanceGetCustomerLedger':
      return mnFinanceGetCustomerLedger_(body.customerId,principal);
    case 'mnFinanceCreateVatRequest':
      return mnFinanceCreateVatRequest_(input,principal);
    case 'mnFinanceReviewVatRequest':
      return mnFinanceReviewVatRequest_(body.requestId,body.decision,body.note,principal);
    case 'mnFinanceRecordEInvoice':
      return mnFinanceRecordEInvoice_(input,principal);
    case 'mnFinanceGetLoyaltyBalance':
      return mnFinanceGetLoyaltyBalance_(body.customerId||principal.customerId,principal);
    case 'mnFinanceAdjustLoyalty':
      return mnFinanceAdjustLoyalty_(input,principal);
    case 'mnFinanceRedeemReward':
      return mnFinanceRedeemReward_(input,principal);
    case 'mnFinanceGetStaffWorkspace':
      return mnFinanceGetStaffWorkspace_(principal);

    case 'mnAuthzAssignRole':
      return mnAuthzAssignRoleToUser_(body.userId,body.roleCode,body.reason,principal);
    case 'mnAuthzRevokeRole':
      return mnAuthzRevokeRoleFromUser_(body.userId,body.roleCode,body.reason,principal);

    case 'mnPromotionCreateNotice':
      return mnPromotionCreateNotice_(input,principal);
    case 'mnPromotionReviewNotice':
      return mnPromotionReviewNotice_(body.noticeId,body.decision,body.note,principal);
    case 'mnPromotionCreateCampaign':
      return mnPromotionCreateCampaign_(input,principal);
    case 'mnPromotionCreateWindow':
      return mnPromotionCreateWindow_(input,principal);
    case 'mnPromotionCreateRule':
      return mnPromotionCreateRule_(input,principal);
    case 'mnPromotionReviewRule':
      return mnPromotionReviewRule_(body.ruleId,body.decision,principal);
    case 'mnPromotionCreateBenefit':
      return mnPromotionCreateBenefit_(input,principal);
    case 'mnPromotionApproveCampaign':
      return mnPromotionApproveCampaign_(body.campaignId,principal);
    case 'mnPromotionSetCampaignStatus':
      return mnPromotionSetCampaignStatus_(body.campaignId,body.status,body.reason,principal);
    case 'mnPromotionRecordEvaluation':
      return mnPromotionRecordEvaluation_(input,principal);
    case 'mnPromotionListCampaigns':
      return mnPromotionListCampaigns_(body.filters,principal);
    case 'mnPromotionListCustomerCampaigns':
      return mnPromotionListCustomerCampaigns_(body.filters,principal);
    case 'mnPromotionGetAdminWorkspace':
      return mnPromotionGetAdminWorkspace_(principal);
    case 'mnSnapshotStartTableExport':
      return mnSnapshotCreateTableExport_(input,principal);
    case 'mnSnapshotContinueTableExport':
      return mnSnapshotContinueTableExport_(body.snapshotId,principal);
    case 'mnSnapshotGetStatus':
      return mnSnapshotGetStatus_(body.snapshotId,principal);
    case 'mnCatalogBulkUpsert':
      return mnCatalogBulkUpsert_(input,principal);
    case 'mnCrmBulkCreateCustomers':
      return mnCrmBulkCreateCustomers_(input,principal);
    case 'mnMediaList':
      return mnMediaList_(body.filters,principal);
    case 'mnMediaSaveDriveAsset':
      return mnMediaSaveDriveAsset_(input,principal);
    case 'mnMediaBindToEntity':
      return mnMediaBindToEntity_(input,principal);
    case 'mnMediaExportManifest':
      return mnMediaExportManifest_(body.filters,principal);
    case 'mnCrmSaveTierRule':
      return mnCrmSaveTierRule_(input,principal);
    case 'mnFinanceSaveReward':
      return mnFinanceSaveReward_(input,principal);
    case 'mnFinanceReviewRedemption':
      return mnFinanceReviewRedemption_(body.redemptionId,body.decision,body.notes,principal);
    case 'mnFinanceSaveLoyaltyProgram':
      return mnFinanceSaveLoyaltyProgram_(input,principal);
    case 'mnPromotionAddRuleProduct':
      return mnPromotionAddRuleProduct_(input,principal);
    case 'mnPromotionAddStackingRule':
      return mnPromotionAddStackingRule_(input,principal);
    case 'mnPromotionAddAudienceRule':
      return mnPromotionAddAudienceRule_(input,principal);
    case 'mnPromotionCreateDispatch':
      return mnPromotionCreateDispatch_(input,principal);
    case 'mnPromotionSaveClaim':
      return mnPromotionSaveClaim_(input,principal);
    case 'mnOpsGetWorkspace':
      return mnOpsGetWorkspace_(principal);
    case 'mnOpsSaveWorkSchedule':
      return mnOpsSaveWorkSchedule_(input,principal);
    case 'mnOpsManageBacklogBatch':
      return mnOpsManageBacklogBatch_(input,principal);
    case 'mnOpsMarkNotificationRead':
      return mnOpsMarkNotificationRead_(body.notificationId,body.markAll,principal);
    case 'mnOpsSaveSystemSetting':
      return mnOpsSaveSystemSetting_(input,principal);
    default:
      throw new Error('API action không được hỗ trợ.');
  }
}

function mnApiFailure_(code,message,requestId) {
  return {success:false,code:code,message:message,requestId:requestId};
}

function mnApiJson_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Never echo secrets, tokens, source rows or raw internal exception details. */
function mnApiPublicError_(error) {
  const fallback = {
    code: 'INTERNAL_ERROR',
    message: 'Hệ thống chưa thể xử lý yêu cầu. Vui lòng thử lại sau.'
  };
  if (!error || !error.isMnAppError) {
    const legacyMsg = mnApiPublicErrorMessage_(error);
    if (legacyMsg !== fallback.message) {
      return { code: 'REQUEST_REJECTED', message: legacyMsg };
    }
    return fallback;
  }
  const code = String(error.mnCode || 'REQUEST_REJECTED');
  if (code === 'INTERNAL_ERROR') return fallback;
  const rawMessage = String(error.message || '').trim();
  if (!rawMessage || rawMessage.length > 240 || /[a-f0-9]{48,}/i.test(rawMessage)) {
    return { code: code, message: fallback.message };
  }
  return { code: code, message: rawMessage };
}

function mnApiPublicErrorMessage_(error) {
  const message=String(error&&error.message?error.message:'');
  const publicMessages=[
    'Số điện thoại chưa hợp lệ.','Vui lòng nhập họ tên.',
    'Mật khẩu cần có ít nhất 6 ký tự.',
    'Số điện thoại này đã có tài khoản. Vui lòng đăng nhập.',
    'Vui lòng nhập số điện thoại và mật khẩu.',
    'Số điện thoại hoặc mật khẩu không đúng.',
    'Tài khoản chưa được phân quyền hoạt động.',
    'Tài khoản khách hàng chưa được kích hoạt.'
  ];
  if(publicMessages.includes(message)) return message;
  if(message==='Request body không được để trống.'||
    message==='Request body phải là một JSON object.'||
    message==='Request body vượt giới hạn cho phép.') return message;
  return 'Hệ thống chưa thể xử lý yêu cầu. Vui lòng thử lại sau.';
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
      const sourceFileId=r[index.source_file_id]||'';
      const commitResult=MN_DB.withLock(()=>{
        let current=MN_DB.all('KVSourceCustomers').find(x=>
          x.source_system==='KIOTVIET'&&x.source_scope_code==='MN_PPTANSAIGON'&&
          String(x.source_customer_code)===sourceCode);
        const now=mnNow_();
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
          MN_DB.insertUnlocked_('KVSourceCustomers',base,actorId||null);
          const versionId=mnKvAppendCustomerVersionUnlocked_(kvCustomerId,1,payload,hash,batchId,sourceFileId,'FIRST_IMPORT',actorId);
          MN_DB.updateUnlocked_('KVSourceCustomers',kvCustomerId,{current_version_id:versionId},actorId||null,'Set first source version');
          return {entityId:kvCustomerId,action:'CREATED'};
        }
        if(String(current.current_payload_hash)===hash){
          const versions=MN_DB.all('KVSourceCustomerVersions').filter(v=>
            String(v.kv_customer_id)===String(current.kv_customer_id));
          let linkedVersion=current.current_version_id;
          if(!linkedVersion){
            const latest=versions.sort((a,b)=>Number(b.version_number)-Number(a.version_number))[0];
            linkedVersion=latest&&String(latest.payload_hash)===hash
              ?latest.version_id
              :mnKvAppendCustomerVersionUnlocked_(current.kv_customer_id,versions.length?Math.max.apply(null,versions.map(v=>Number(v.version_number)||0))+1:1,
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
          MN_DB.updateUnlocked_('KVSourceCustomers',current.kv_customer_id,canonicalRepair,
            actorId||null,'Unchanged source payload seen again / canonical type repair');
          return {entityId:current.kv_customer_id,action:'UNCHANGED'};
        }
        const versions=MN_DB.all('KVSourceCustomerVersions').filter(v=>
          String(v.kv_customer_id)===String(current.kv_customer_id));
        const latest=versions.sort((a,b)=>Number(b.version_number)-Number(a.version_number))[0];
        const nextVersion=versions.reduce((m,v)=>Math.max(m,Number(v.version_number)||0),0)+1;
        const versionId=latest&&String(latest.payload_hash)===hash
          ?latest.version_id
          :mnKvAppendCustomerVersionUnlocked_(current.kv_customer_id,nextVersion,payload,hash,batchId,sourceFileId,'UPDATE',actorId);
        const changes={};
        Object.keys(payload).forEach(k=>{if(k!=='raw_source')changes[k]=payload[k];});
        Object.assign(changes,{
          source_customer_code:sourceCode,source_invoice_data_json:payload.source_invoice_data_json,
          current_payload_json:JSON.stringify(payload),current_payload_hash:hash,
          current_version_id:versionId,last_imported_at:now,last_seen_batch_id:batchId,
          source_file_id:sourceFileId||current.source_file_id,
          source_row_number:r[index.source_row_number]
        });
        MN_DB.updateUnlocked_('KVSourceCustomers',current.kv_customer_id,changes,actorId||null,'Source payload changed');
        return {entityId:current.kv_customer_id,action:'CHANGED'};
      });
      if(commitResult.action==='CREATED') created++;
      else if(commitResult.action==='UNCHANGED') unchanged++;
      else changed++;
      r[index.result_entity_id]=commitResult.entityId;r[index.result_action]=commitResult.action;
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

function mnKvAppendCustomerVersionUnlocked_(kvCustomerId,versionNumber,payload,hash,batchId,sourceFileId,changeType,actorId) {
  const existing=MN_DB.all('KVSourceCustomerVersions').find(v=>
    String(v.kv_customer_id)===String(kvCustomerId)&&Number(v.version_number)===Number(versionNumber));
  if(existing){
    mnAssert_(String(existing.payload_hash)===String(hash),
      'Version đã tồn tại nhưng hash khác; cần đối soát journal trước khi tiếp tục.');
    return existing.version_id;
  }
  const id=mnId_();
  MN_DB.insertUnlocked_('KVSourceCustomerVersions',{
    version_id:id,kv_customer_id:kvCustomerId,version_number:versionNumber,
    payload_json:JSON.stringify(payload),payload_hash:hash,captured_at:mnNow_(),
    change_type:changeType,import_batch_id:batchId,source_file_id:sourceFileId||'',
    captured_by:actorId||''
  },actorId||null);
  return id;
}

function mnKvAppendCustomerVersion_(kvCustomerId,versionNumber,payload,hash,batchId,sourceFileId,changeType,actorId) {
  return MN_DB.withLock(()=>mnKvAppendCustomerVersionUnlocked_(
    kvCustomerId,versionNumber,payload,hash,batchId,sourceFileId,changeType,actorId
  ));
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
  if(input.address&&input.address.address_line&&input.address.province){
    mnAssert_(!!(input.address.recipient_phone||(input.contact&&input.contact.phone)),
      'Địa chỉ giao hàng cần có số điện thoại người nhận.');
  }
  return MN_DB.withLock(()=>{
    const customerId=mnId_(),now=mnNow_();
    const code=input.customer_code||('CUS-'+Utilities.formatDate(new Date(),MN.DEFAULT_TIMEZONE,'yyMMdd')+'-'+customerId.slice(0,8).toUpperCase());
    MN_DB.insertUnlocked_('Customers',{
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
      MN_DB.insertUnlocked_('CustomerContacts',{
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
      addressId=mnId_();
      MN_DB.insertUnlocked_('CustomerAddresses',{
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
      MN_DB.updateUnlocked_('Customers',customerId,{default_address_id:addressId},actorId||null,'Set default customer address');
    }
    if(input.salesUserId){
      mnCrmAssignSalesOwnerUnlocked_(customerId,input.salesUserId,actorId,'Initial customer assignment');
    }
    return {success:true,customerId:customerId,customerCode:code,contactId:contactId,addressId:addressId};
  });
}

function mnCrmAssignSalesOwnerUnlocked_(customerId,salesUserId,actorId,reason) {
  mnAssert_(!!reason,'Bắt buộc ghi lý do phân công Sales.');
  const current=MN_DB.all('SalesAssignments').find(a=>
    String(a.customer_id)===String(customerId)&&a.is_current===true);
  if(current&&String(current.sales_user_id)===String(salesUserId))
    return {success:true,unchanged:true,assignmentId:current.assignment_id};
  if(current){
    MN_DB.updateUnlocked_('SalesAssignments',current.assignment_id,{
      is_current:false,ended_at:mnNow_(),ended_by:actorId||''
    },actorId||null,'End previous Sales assignment');
  }
  const id=mnId_();
  MN_DB.insertUnlocked_('SalesAssignments',{
    assignment_id:id,customer_id:customerId,sales_user_id:salesUserId,
    assigned_at:mnNow_(),assigned_by:actorId||'',ended_at:'',ended_by:'',
    reason:String(reason),is_current:true
  },actorId||null);
  return {success:true,assignmentId:id};
}

function mnCrmAssignSalesOwner(customerId,salesUserId,actorId,reason) {
  mnAssert_(!!reason,'Bắt buộc ghi lý do phân công Sales.');
  return MN_DB.withLock(()=>mnCrmAssignSalesOwnerUnlocked_(customerId,salesUserId,actorId,reason));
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

/* ================= SOURCE: gas/db/services/14_SyntheticBusinessFlowTests.gs ================= */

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
    MN_DB.update('KVSourceOrders', kvOrderId, {current_version_id:kvVersionId}, actor,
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
    MN_DB.update('KVSourceCustomers', kvCustomerId, {current_version_id:kvCustomerVersionId},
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
    MN_DB.update('InboundReservations', inboundReservation, {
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
    MN_DB.update('ShipmentItems', shipmentItemId, {quantity_delivered:10,
      delivery_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    MN_DB.update('SalesOrderItems', orderItemId, {quantity_delivered:10,
      line_status:'DELIVERED'}, driverId, 'Synthetic successful delivery');
    MN_DB.update('Allocations', allocationId, {quantity_fulfilled:10,
      allocation_status:'FULFILLED'}, warehouseId, 'Synthetic fulfillment');
    MN_DB.update('StockReservations', runId + '_STOCK_RESERVATION', {
      quantity_fulfilled:10, reservation_status:'FULFILLED'
    }, warehouseId, 'Synthetic fulfillment');
    MN_DB.update('SalesOrders', orderId, {fulfillment_status:'FULFILLED',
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
    MN_DB.update('SalesOrders', orderId, {paid_amount_cache:grandTotal,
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
      currency_basis:'VND', base_amount_per_point:100000,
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
      notice_title:'Synthetic test promotion', received_at:iso,
      source_checksum:runId + '_CHECKSUM', source_format:'SYNTHETIC',
      transcription_text:'Synthetic-only test'});
    put('PromotionCampaigns', campaignId, {notice_id:noticeId,
      campaign_code:runId + '_CAMPAIGN_CODE', campaign_version:1,
      campaign_name:'Synthetic Campaign', campaign_type:'OTHER',
      campaign_priority:1, created_at:iso, created_by:actor, updated_at:iso});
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
      customer_id:crm.customerId, contact_id:crm.contactId,
      consent_status:'UNKNOWN', consent_source:'SYNTHETIC_TEST',
      is_preferred:false, quiet_hours_json:'{}', updated_at:iso, updated_by:actor});
    const dispatchId = runId + '_DISPATCH';
    put('PromotionDispatches', dispatchId, {campaign_id:campaignId,
      dispatch_name:'Synthetic in-app dispatch',
      audience_snapshot_json:JSON.stringify([crm.customerId]),
      scheduled_at:iso, started_at:iso, completed_at:iso,
      target_count:1, sent_count:1, failed_count:0, created_by:actor});
    put('PromotionDeliveryLogs', runId + '_PROMO_DELIVERY', {
      promotion_dispatch_id:dispatchId, campaign_id:campaignId,
      customer_id:crm.customerId, contact_id:crm.contactId, channel:'IN_APP',
      destination_snapshot:'Synthetic in-app inbox',
      message_template_code:'SYNTH_PROMO', message_snapshot:'Synthetic promotion notice',
      attempt_number:1, sent_at:iso, operator_user_id:actor});
    const evaluationId = runId + '_PROMO_EVALUATION';
    put('PromotionOrderEvaluations', evaluationId, {campaign_id:campaignId,
      sales_order_id:orderId, customer_id:crm.customerId, evaluated_at:iso,
      evaluation_version:1, matched_rule_codes_json:JSON.stringify([runId + '_MIN_ORDER']),
      benefits_snapshot_json:JSON.stringify([{benefit_id:benefitId,amount:10000}]),
      stacking_result_json:'{"status":"UNCONFIRMED"}',
      eligible_order_amount:subtotal, evidence_json:'{"synthetic":true}'});
    put('PromotionClaims', runId + '_PROMO_CLAIM', {campaign_id:campaignId,
      promotion_benefit_id:benefitId, promotion_evaluation_id:evaluationId,
      customer_id:crm.customerId, sales_order_id:orderId,
      claim_code:runId + '_CLAIM', claim_type:'DISCOUNT', claim_quantity:1,
      claim_value:10000, issued_at:iso, evidence_json:'{"synthetic":true}'});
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

/* ================= SOURCE: gas/db/services/16_AuthenticationService.gs ================= */

/**
 * MN_PPTANSAIGON – Minimal customer authentication (MVP).
 * Browser stores the opaque session value automatically; customers never handle it.
 * Passwords use PBKDF2-HMAC-SHA256 with per-user salt and a Script Properties pepper.
 * Sessions are stored server-side as hashes only and expire after 30 days.
 */
const MN_AUTH = Object.freeze({
  SESSION_DAYS: 30,
  SESSION_CACHE_TTL_SEC: 21600,
  PBKDF2_ITERATIONS: 10000,
  PEPPER_PROPERTY: 'MN_AUTH_PASSWORD_PEPPER_V1',
  SESSION_PREFIX: 'MN_AUTH_SESSION_',
  RATE_PREFIX: 'MN_AUTH_FAIL_',
  PRUNE_COOLDOWN_KEY: 'MN_AUTH_PRUNE_COOLDOWN_V1',
  PRUNE_COOLDOWN_SEC: 600,
  MAX_FAILED_ATTEMPTS: 5,
  LOCKOUT_SECONDS: 900,
  MAX_PRUNE_PER_CREATE: 25
});

function mnAuthRateKey_(scope, phone) {
  return MN_AUTH.RATE_PREFIX + String(scope || 'LOGIN') + '_' + mnAuthSha256Hex_(String(phone || '')).slice(0, 24);
}

function mnAuthGetCache_() {
  return (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function')
    ? CacheService.getScriptCache()
    : null;
}

function mnAuthCheckRateLimit_(scope, phone) {
  const cache = mnAuthGetCache_();
  if (!cache || !phone) return false;
  const raw = cache.get(mnAuthRateKey_(scope, phone));
  if (!raw) return false;
  let state;
  try { state = JSON.parse(raw); } catch (_) { return false; }
  if (state && Number(state.count || 0) >= MN_AUTH.MAX_FAILED_ATTEMPTS &&
      Number(state.lockedUntil || 0) > Date.now()) {
    throw mnFail_('RATE_LIMITED', 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  }
  return true;
}

function mnAuthRecordLoginFailure_(scope, phone) {
  const cache = mnAuthGetCache_();
  if (!cache || !phone) return;
  const key = mnAuthRateKey_(scope, phone);
  let state = { count: 0, lockedUntil: 0 };
  const raw = cache.get(key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') state = parsed;
    } catch (_) {}
  }
  state.count = Number(state.count || 0) + 1;
  if (state.count >= MN_AUTH.MAX_FAILED_ATTEMPTS) {
    state.lockedUntil = Date.now() + MN_AUTH.LOCKOUT_SECONDS * 1000;
  }
  cache.put(key, JSON.stringify(state), MN_AUTH.LOCKOUT_SECONDS);
}

function mnAuthClearLoginFailures_(scope, phone) {
  const cache = mnAuthGetCache_();
  if (!cache || !phone) return;
  cache.remove(mnAuthRateKey_(scope, phone));
}

function mnAuthPruneExpiredSessions_(maxPrune) {
  const cache = mnAuthGetCache_();
  if (cache && cache.get(MN_AUTH.PRUNE_COOLDOWN_KEY)) return 0;
  const props = PropertiesService.getScriptProperties();
  if (typeof props.getProperties !== 'function') return 0;
  const all = props.getProperties();
  const limit = Math.max(1, Number(maxPrune) || MN_AUTH.MAX_PRUNE_PER_CREATE);
  const now = Date.now();
  let pruned = 0;
  const keys = Object.keys(all);
  for (let i = 0; i < keys.length && pruned < limit; i++) {
    const k = keys[i];
    if (k.indexOf(MN_AUTH.SESSION_PREFIX) !== 0) continue;
    let data = null;
    try { data = JSON.parse(all[k]); } catch (_) { data = null; }
    if (!data || !data.userId || !data.expiresAt || Date.parse(data.expiresAt) <= now) {
      props.deleteProperty(k);
      if (cache) { try { cache.remove(k); } catch (_) {} }
      pruned++;
    }
  }
  if (cache) {
    try { cache.put(MN_AUTH.PRUNE_COOLDOWN_KEY, '1', MN_AUTH.PRUNE_COOLDOWN_SEC); } catch (_) {}
  }
  return pruned;
}

function mnAuthDispatch_(body) {
  const action = String(body.action || '');
  if (action === 'mnAuthRegister') return mnAuthRegisterCustomer_(body);
  if (action === 'mnAuthLogin') return mnAuthLoginCustomer_(body);
  if (action === 'mnAuthStaffLogin') return mnAuthLoginStaff_(body);
  if (action === 'mnAuthMe') return mnAuthGetCurrentUser_(body.sessionToken);
  if (action === 'mnAuthLogout') return mnAuthLogout_(body.sessionToken);
  throw new Error('Thao tác xác thực không được hỗ trợ.');
}

function mnAuthRegisterCustomer_(input) {
  input = input || {};
  const phone = mnAuthNormalizePhone_(input.phone);
  const fullName = String(input.fullName || '').trim();
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');
  mnAssert_(phone.length >= 9 && phone.length <= 15 && /^\+?[0-9]+$/.test(phone), 'Số điện thoại chưa hợp lệ.');
  mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email không hợp lệ.');
  mnAssert_(fullName.length >= 2 && fullName.length <= 120, 'Vui lòng nhập họ tên.');
  mnAssert_(password.length >= 6 && password.length <= 128, 'Mật khẩu cần có ít nhất 6 ký tự.');

  const rawIdemKey = input.idempotency_key === undefined || input.idempotency_key === null
    ? '' : String(input.idempotency_key).trim();
  if (rawIdemKey) {
    mnAssert_(rawIdemKey.length >= 8 && rawIdemKey.length <= 128, 'idempotency_key phải dài từ 8 đến 128 ký tự.');
  }
  const requestHash = rawIdemKey
    ? mnAuthSha256Hex_(JSON.stringify({ phone: phone, fullName: fullName, email: email }))
    : '';
  const idemStorageKey = rawIdemKey ? ('REGISTER_CUST:' + mnAuthSha256Hex_(rawIdemKey)) : '';

  mnRegisterAllSchemas();
  const salt = mnAuthRandomSalt_(), hash = mnAuthPasswordHash_(password, salt);
  const created = MN_DB.withLock(() => {
    if (idemStorageKey) {
      const idem = MN_DB.idempotencyGet_(idemStorageKey);
      if (idem && idem.result) {
        mnAssert_(idem.result.requestHash === requestHash,
          'idempotency_key đã được dùng cho yêu cầu đăng ký khác.', 'CONFLICT');
        return { userId: idem.result.userId, customerId: idem.result.customerId, replayed: true };
      }
    }
    const users = MN_DB.all('Users');
    const existing = users.find(u => mnAuthNormalizePhone_(u.phone || u.username) === phone);
    mnAssert_(!existing, 'Số điện thoại này đã có tài khoản. Vui lòng đăng nhập.', 'CONFLICT');
    const duplicateEmail = email && users.find(u => String(u.email || '').trim().toLowerCase() === email);
    mnAssert_(!duplicateEmail, 'Email đã được sử dụng bởi tài khoản khác.', 'CONFLICT');
    mnAuthzAssertCustomerRoleCatalogReady_();
    const userId = mnId_(), customerId = mnId_(), now = mnNow_();
    MN_DB.insertUnlocked_('Users', {
        user_id:userId, username:phone, phone:phone, email:email,
        password_hash:hash, password_salt:salt, user_type:'CUSTOMER', full_name:fullName,
        avatar_url:'', phone_verified_at:'', email_verified_at:'', last_login_at:now,
        status:'ACTIVE', created_at:now, created_by:'', updated_at:now, updated_by:''
      }, null);
    try {
      const customerCode = 'CUS-' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyMMdd') +
          '-' + customerId.slice(0,8).toUpperCase();
      MN_DB.insertUnlocked_('Customers', {
          customer_id:customerId, customer_code:customerCode, customer_name:fullName,
          customer_type:'RETAIL', user_id:userId, tax_code:'', company_name:'',
          default_address_id:'', customer_source:'WEBSITE', tier_code:'', tier_approved_at:'',
          total_eligible_purchase:0, status:'ACTIVE', notes:'', created_at:now,
          created_by:'', updated_at:now, updated_by:''
        }, null);
      mnAuthzEnsureCustomerRoleUnlocked_(userId);
    } catch (childError) {
      // Best-effort compensation: neutralize the orphan user row so the phone is not permanently stuck.
      try {
        MN_DB.updateUnlocked_('Users', userId, {
          status:'DISABLED', username:'FAILED_' + userId, phone:'', email:''
        }, null, 'Compensate failed customer registration');
      } catch (_) {}
      throw childError;
    }
    if (idemStorageKey) {
      MN_DB.idempotencyPut_(idemStorageKey, { requestHash, userId, customerId });
    }
    return { userId, customerId };
  });
  const session = mnAuthCreateSession_(created.userId);
  return {success:true,message:'Đăng ký thành công.',sessionToken:session.token,
    expiresAt:session.expiresAt,user:{userId:created.userId,customerId:created.customerId,
    fullName:fullName,phone:phone,email:String(input.email||'').trim(),userType:'CUSTOMER'}};
}


/**
 * Staff/Admin login. Staff identities must be provisioned by an authorized
 * administrator and have at least one active role assignment before login.
 * No role or permission is inferred from client-supplied fields.
 */
function mnAuthLoginStaff_(input) {
  input = input || {};
  const phone = mnAuthNormalizePhone_(input.phone);
  const password = String(input.password || '');
  mnAssert_(phone && password, 'Vui lòng nhập số điện thoại và mật khẩu.');
  const hasFailureState = mnAuthCheckRateLimit_('STAFF', phone);

  mnRegisterAllSchemas();
  const user = MN_DB.all('Users').find(row =>
    mnAuthNormalizePhone_(row.phone || row.username) === phone &&
    ['STAFF', 'ADMIN'].includes(String(row.user_type))
  );
  if (!user || String(user.status) !== 'ACTIVE') {
    mnAuthRecordLoginFailure_('STAFF', phone);
    throw mnFail_('UNAUTHORIZED', 'Số điện thoại hoặc mật khẩu không đúng.');
  }

  const actual = mnAuthPasswordHash_(password, String(user.password_salt || ''));
  if (!mnAuthConstantTimeEqual_(actual, String(user.password_hash || ''))) {
    mnAuthRecordLoginFailure_('STAFF', phone);
    throw mnFail_('UNAUTHORIZED', 'Số điện thoại hoặc mật khẩu không đúng.');
  }

  const roleCodes = mnAuthzGetUserActiveRoleCodes_(user.user_id);
  mnAssert_(roleCodes.length > 0, 'Tài khoản chưa được phân quyền hoạt động.', 'FORBIDDEN');

  if (hasFailureState) mnAuthClearLoginFailures_('STAFF', phone);
  const now = mnNow_();
  MN_DB.update('Users', user.user_id, {last_login_at:now}, null, 'Staff login');
  const session = mnAuthCreateSession_(user.user_id);
  return {
    success:true,
    message:'Đăng nhập thành công.',
    sessionToken:session.token,
    expiresAt:session.expiresAt,
    user:{
      userId:user.user_id,
      fullName:user.full_name,
      phone:user.phone,
      email:user.email||'',
      userType:user.user_type,
      roleCodes:roleCodes
    }
  };
}

function mnAuthLoginCustomer_(input) {
  input = input || {};
  const phone = mnAuthNormalizePhone_(input.phone), password = String(input.password || '');
  mnAssert_(phone && password, 'Vui lòng nhập số điện thoại và mật khẩu.');
  const hasFailureState = mnAuthCheckRateLimit_('CUSTOMER', phone);
  mnRegisterAllSchemas();
  const user = MN_DB.all('Users').find(u =>
      String(u.user_id) !== 'MN_GUEST_WEB_ACTOR' &&
      mnAuthNormalizePhone_(u.phone || u.username) === phone && String(u.user_type) === 'CUSTOMER');
  if (!user || user.status !== 'ACTIVE') {
    mnAuthRecordLoginFailure_('CUSTOMER', phone);
    throw mnFail_('UNAUTHORIZED', 'Số điện thoại hoặc mật khẩu không đúng.');
  }
  const actual = mnAuthPasswordHash_(password, String(user.password_salt || ''));
  if (!mnAuthConstantTimeEqual_(actual, String(user.password_hash || ''))) {
    mnAuthRecordLoginFailure_('CUSTOMER', phone);
    throw mnFail_('UNAUTHORIZED', 'Số điện thoại hoặc mật khẩu không đúng.');
  }
  const customer = MN_DB.all('Customers').find(c => String(c.user_id) === String(user.user_id));
  mnAssert_(customer && customer.status === 'ACTIVE', 'Tài khoản khách hàng chưa được kích hoạt.', 'FORBIDDEN');
  if (hasFailureState) mnAuthClearLoginFailures_('CUSTOMER', phone);
  const custRole = mnAuthzAssertCustomerRoleCatalogReady_();
  const hasActiveCustRole = MN_DB.all('UserRoles').some(row =>
    String(row.user_id) === String(user.user_id) &&
    String(row.role_id) === String(custRole.role_id) &&
    String(row.status) === 'ACTIVE' && !row.revoked_at
  );
  if (!hasActiveCustRole) {
    mnAuthzEnsureCustomerRole_(user.user_id);
  }
  const now = mnNow_();
  MN_DB.update('Users', user.user_id, {last_login_at:now}, null, 'Customer login');
  const session = mnAuthCreateSession_(user.user_id);
  return {success:true,message:'Đăng nhập thành công.',sessionToken:session.token,
    expiresAt:session.expiresAt,user:{
      userId:user.user_id,customerId:customer.customer_id,
      customerCode:customer.customer_code||'',customerType:customer.customer_type||'RETAIL',
      tierCode:customer.tier_code||'',tierApprovedAt:customer.tier_approved_at||'',
      totalEligiblePurchase:Number(customer.total_eligible_purchase||0),
      taxCode:customer.tax_code||'',companyName:customer.company_name||'',
      fullName:user.full_name,phone:user.phone,email:user.email||'',userType:'CUSTOMER',
      phoneVerifiedAt:user.phone_verified_at||'',emailVerifiedAt:user.email_verified_at||'',
      lastLoginAt:now,createdAt:user.created_at||''
    }};
}

function mnAuthGetCurrentUser_(token) {
  const session = mnAuthReadSession_(token);
  if (!session) return {success:false,authenticated:false,message:'Phiên đăng nhập đã hết hạn.'};
  mnRegisterAllSchemas();
  const user = MN_DB.byId('Users', session.userId);
  if (!user || user.status !== 'ACTIVE') {
    mnAuthDeleteSession_(token);
    return {success:false,authenticated:false,message:'Tài khoản không còn hoạt động.'};
  }
  if (user.user_type === 'CUSTOMER') {
    const customer = MN_DB.all('Customers').find(c => String(c.user_id) === String(user.user_id));
    if (!customer || customer.status !== 'ACTIVE') {
      mnAuthDeleteSession_(token);
      return {success:false,authenticated:false,message:'Hồ sơ khách hàng không còn hoạt động.'};
    }
    return {success:true,authenticated:true,user:{
      userId:user.user_id,customerId:customer.customer_id,
      customerCode:customer.customer_code||'',customerType:customer.customer_type||'RETAIL',
      tierCode:customer.tier_code||'',tierApprovedAt:customer.tier_approved_at||'',
      totalEligiblePurchase:Number(customer.total_eligible_purchase||0),
      taxCode:customer.tax_code||'',companyName:customer.company_name||'',
      fullName:user.full_name,phone:user.phone,email:user.email||'',userType:'CUSTOMER',
      phoneVerifiedAt:user.phone_verified_at||'',emailVerifiedAt:user.email_verified_at||'',
      lastLoginAt:user.last_login_at||'',createdAt:user.created_at||''
    }};
  }
  if (['STAFF','ADMIN'].includes(String(user.user_type))) {
    const principal=mnAuthzResolvePrincipal_(token);
    if (!principal || !principal.roleCodes.length) {
      mnAuthDeleteSession_(token);
      return {success:false,authenticated:false,message:'Tài khoản chưa được phân quyền hoạt động.'};
    }
    return {success:true,authenticated:true,user:{userId:user.user_id,
      fullName:user.full_name,phone:user.phone,email:user.email||'',userType:user.user_type,
      roleCodes:principal.roleCodes}};
  }
  mnAuthDeleteSession_(token);
  return {success:false,authenticated:false,message:'Loại tài khoản không hợp lệ.'};
}

/**
 * One-time first-admin bootstrap. This function is deliberately NOT exposed
 * through the API Gateway. Run only from the Apps Script editor in TEST.
 * Script Properties required: MN_AUTH_BOOTSTRAP_SECRET (random >= 32 chars).
 * A temporary wrapper may pass the secret and credentials to this function.
 */
function mnAuthBootstrapFirstAdmin_(input) {
  input=input||{};
  const props=PropertiesService.getScriptProperties();
  const expected=String(props.getProperty('MN_AUTH_BOOTSTRAP_SECRET')||'');
  mnAssert_(expected.length>=32&&String(input.bootstrapSecret||'')===expected,
    'Bootstrap secret không hợp lệ hoặc chưa được cấu hình.');
  const workbook=SpreadsheetApp.openById(mnDbId_());
  mnAssert_(String(workbook.getName()).startsWith('TEST_MN_PPTANSAIGON_DB_'),
    'Bootstrap ADMIN chỉ được phép chạy trên workbook TEST_MN_PPTANSAIGON_DB_.');
  mnRegisterAllSchemas();
  const adminRole=MN_DB.all('Roles').find(row=>
    String(row.role_code)==='ADMIN'&&String(row.status)==='ACTIVE'
  );
  mnAssert_(adminRole,'Chưa seed role ADMIN hoặc role không hoạt động.');
  const activeAdmin=MN_DB.all('UserRoles').some(row=>
    String(row.role_id)===String(adminRole.role_id)&&String(row.status)==='ACTIVE'&&!row.revoked_at
  );
  mnAssert_(!activeAdmin,'Đã có ADMIN đang hoạt động; bootstrap lần đầu bị khóa.');

  const phone=mnAuthNormalizePhone_(input.phone);
  const fullName=String(input.fullName||'').trim();
  const email=String(input.email||'').trim().toLowerCase();
  const password=String(input.password||'');
  mnAssert_(phone.length>=9&&phone.length<=15&&/^\+?[0-9]+$/.test(phone),
    'Số điện thoại chưa hợp lệ.');
  mnAssert_(fullName.length>=2&&fullName.length<=120,'Họ tên phải từ 2 đến 120 ký tự.');
  mnAssert_(password.length>=12&&password.length<=128,'Mật khẩu Admin đầu tiên phải từ 12 đến 128 ký tự.');
  mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email không hợp lệ.');
  let userId=String(props.getProperty('MN_AUTH_BOOTSTRAP_USER_ID')||'');
  let user=userId?MN_DB.byId('Users',userId):null;
  const duplicateEmail=email&&MN_DB.all('Users').find(row=>
    String(row.user_id)!==userId&&String(row.email||'').trim().toLowerCase()===email
  );
  mnAssert_(!duplicateEmail,'Email đã được sử dụng bởi tài khoản khác.');
  if(user) {
    mnAssert_(String(user.user_type)==='ADMIN'&&String(user.status)==='ACTIVE'&&
      mnAuthNormalizePhone_(user.phone||user.username)===phone,
      'Bootstrap recovery không khớp tài khoản Admin đã tạo.');
  } else {
    const duplicatePhone=MN_DB.all('Users').find(row=>
      mnAuthNormalizePhone_(row.phone||row.username)===phone
    );
    mnAssert_(!duplicatePhone,'Số điện thoại đã tồn tại; không tự nâng quyền tài khoản có sẵn.');
    userId=userId||mnId_();
    props.setProperty('MN_AUTH_BOOTSTRAP_USER_ID',userId);
    const now=mnNow_(),salt=mnAuthRandomSalt_();
    const result=MN_DB.insert('Users',{
      user_id:userId,username:phone,phone:phone,email:email,
      password_hash:mnAuthPasswordHash_(password,salt),password_salt:salt,
      user_type:'ADMIN',full_name:fullName,avatar_url:'',
      phone_verified_at:'',email_verified_at:'',last_login_at:'',
      status:'ACTIVE',created_at:now,created_by:'',
      updated_at:now,updated_by:''
    },null);
    user=result.data;
  }

  const assignments=MN_DB.all('UserRoles').filter(row=>
    String(row.user_id)===userId&&String(row.role_id)===String(adminRole.role_id)
  );
  mnAssert_(!assignments.some(row=>String(row.status)==='REVOKED'||!!row.revoked_at),
    'Assignment ADMIN đã bị thu hồi; không tự khôi phục.');
  if(!assignments.some(row=>String(row.status)==='ACTIVE'&&!row.revoked_at)) {
    MN_DB.insert('UserRoles',{
      user_role_id:mnId_(),user_id:userId,role_id:adminRole.role_id,
      assigned_at:mnNow_(),assigned_by:'',revoked_at:'',revoked_by:'',status:'ACTIVE'
    },null);
  }
  props.deleteProperty('MN_AUTH_BOOTSTRAP_SECRET');
  props.deleteProperty('MN_AUTH_BOOTSTRAP_USER_ID');
  return {success:true,userId:userId,phone:phone,roleCode:'ADMIN',
    message:'Đã bootstrap ADMIN đầu tiên. Hãy xóa hàm wrapper tạm và đăng nhập qua API TEST.'};
}

/** Admin-only staff provisioning; never accepts ADMIN as a self-service role. */
function mnAuthCreateStaffUser_(input,principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal,'USER.CREATE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được tạo tài khoản nhân viên.');
  input=input||{};
  const phone=mnAuthNormalizePhone_(input.phone);
  const fullName=String(input.fullName||'').trim();
  const email=String(input.email||'').trim().toLowerCase();
  const password=String(input.password||'');
  const roleCodes=Array.isArray(input.roleCodes)?
    Array.from(new Set(input.roleCodes.map(code=>String(code||'').trim().toUpperCase()).filter(Boolean))):[];
  const allowedRoles=['SALES','WAREHOUSE_DISPATCH','DRIVER','ACCOUNTANT'];
  mnAssert_(phone.length>=9&&phone.length<=15&&/^\+?[0-9]+$/.test(phone),
    'Số điện thoại chưa hợp lệ.');
  mnAssert_(fullName.length>=2&&fullName.length<=120,'Họ tên phải từ 2 đến 120 ký tự.');
  mnAssert_(password.length>=12&&password.length<=128,'Mật khẩu nhân viên phải từ 12 đến 128 ký tự.');
  mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email không hợp lệ.');
  mnAssert_(roleCodes.length>0&&roleCodes.every(code=>allowedRoles.includes(code)),
    'Chọn ít nhất một vai trò nhân viên hợp lệ; ADMIN chỉ được bootstrap/phân quyền riêng.');

  const rawIdemKey=input.idempotency_key===undefined||input.idempotency_key===null
    ?'':String(input.idempotency_key).trim();
  if(rawIdemKey) {
    mnAssert_(rawIdemKey.length>=8&&rawIdemKey.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  }
  const requestHash=rawIdemKey
    ?mnAuthSha256Hex_(JSON.stringify({phone:phone,fullName:fullName,email:email,roleCodes:roleCodes.slice().sort()}))
    :'';
  const idemStorageKey=rawIdemKey?('CREATE_STAFF:'+mnAuthSha256Hex_(rawIdemKey)):'';

  const salt=mnAuthRandomSalt_();
  const passwordHash=mnAuthPasswordHash_(password,salt);

  mnRegisterAllSchemas();
  return MN_DB.withLock(()=>{
    if(idemStorageKey) {
      const idem=MN_DB.idempotencyGet_(idemStorageKey);
      if(idem&&idem.result) {
        mnAssert_(idem.result.requestHash===requestHash,
          'idempotency_key đã được sử dụng cho yêu cầu tạo nhân viên khác.','CONFLICT');
        const replayed=Object.assign({},idem.result,{replayed:true});
        delete replayed.requestHash;
        return replayed;
      }
    }

    const users=MN_DB.all('Users');
    mnAssert_(!users.some(row=>
      mnAuthNormalizePhone_(row.phone||row.username)===phone
    ),'Số điện thoại đã được đăng ký.','CONFLICT');
    mnAssert_(!email||!users.some(row=>
      String(row.email||'').trim().toLowerCase()===email
    ),'Email đã được sử dụng bởi tài khoản khác.','CONFLICT');

    const roles=MN_DB.all('Roles');
    const selected=roleCodes.map(code=>{
      const role=roles.find(row=>String(row.role_code)===code&&String(row.status)==='ACTIVE');
      mnAssert_(role,'Vai trò không tồn tại hoặc không hoạt động: '+code);
      return role;
    });

    const userId=mnId_(),now=mnNow_();
    MN_DB.insertUnlocked_('Users',{
      user_id:userId,username:phone,phone:phone,email:email,
      password_hash:passwordHash,password_salt:salt,
      user_type:'STAFF',full_name:fullName,avatar_url:'',
      phone_verified_at:'',email_verified_at:'',last_login_at:'',
      status:'ACTIVE',created_at:now,created_by:principal.userId,
      updated_at:now,updated_by:principal.userId
    },principal.userId);

    const assigned=[];
    try {
      const roleRows=selected.map(role=>{
        assigned.push(String(role.role_code));
        return {
          user_role_id:mnId_(),user_id:userId,role_id:role.role_id,
          assigned_at:now,assigned_by:principal.userId,
          revoked_at:'',revoked_by:'',status:'ACTIVE'
        };
      });
      MN_DB.batchInsertUnlocked_('UserRoles',roleRows,principal.userId);
    } catch(childError) {
      try {
        MN_DB.updateUnlocked_('Users',userId,{
          status:'DISABLED',username:'FAILED_'+userId,phone:'',email:''
        },principal.userId,'Compensate failed staff creation');
      } catch(_) {}
      throw childError;
    }

    const out={success:true,userId:userId,userType:'STAFF',phone:phone,
      fullName:fullName,email:email,roleCodes:assigned};
    if(idemStorageKey) {
      MN_DB.idempotencyPut_(idemStorageKey,Object.assign({requestHash:requestHash},out));
    }
    return out;
  });
}

/** Allow a signed-in customer to add/update optional email after registration. */
function mnAuthUpdateProfile_(input,principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(principal.userType==='CUSTOMER',
    'Chỉ khách hàng được cập nhật hồ sơ cá nhân qua luồng này.');
  input=input||{};
  const user=MN_DB.byId('Users',principal.userId);
  const customer=MN_DB.byId('Customers',principal.customerId);
  mnAssert_(user&&customer&&String(user.status)==='ACTIVE'&&String(customer.status)==='ACTIVE',
    'Hồ sơ tài khoản không hoạt động.');
  const userChanges={};
  const customerChanges={};
  if(input.full_name!==undefined) {
    const name=String(input.full_name||'').trim();
    mnAssert_(name.length>=2&&name.length<=120,'Họ tên phải từ 2 đến 120 ký tự.');
    userChanges.full_name=name;
    customerChanges.customer_name=name;
  }
  if(input.email!==undefined) {
    const email=String(input.email||'').trim().toLowerCase();
    mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      'Email không hợp lệ.');
    const duplicateEmail=email&&MN_DB.all('Users').find(row=>
      String(row.user_id)!==String(user.user_id)&&
      String(row.email||'').trim().toLowerCase()===email
    );
    mnAssert_(!duplicateEmail,'Email đã được sử dụng bởi tài khoản khác.');
    userChanges.email=email;
  }
  mnAssert_(Object.keys(userChanges).length>0,'Không có thông tin hồ sơ cần cập nhật.');
  if(Object.keys(userChanges).length)
    MN_DB.update('Users',user.user_id,userChanges,principal.userId,'Customer profile update');
  if(Object.keys(customerChanges).length)
    MN_DB.update('Customers',customer.customer_id,customerChanges,principal.userId,'Customer profile update');
  const refreshed=MN_DB.byId('Users',user.user_id);
  return {success:true,user:{userId:refreshed.user_id,customerId:customer.customer_id,
    fullName:refreshed.full_name,phone:refreshed.phone,email:refreshed.email||'',
    userType:'CUSTOMER'}};
}

function mnAuthLogout_(token) {
  mnAuthDeleteSession_(token);
  return {success:true,message:'Đã đăng xuất.'};
}

function mnAuthCreateSession_(userId) {
  try { mnAuthPruneExpiredSessions_(MN_AUTH.MAX_PRUNE_PER_CREATE); } catch (_) {}
  const token = mnAuthSha256Hex_(Utilities.getUuid() + '|' + Utilities.getUuid());
  const expiresAt = new Date(Date.now() + MN_AUTH.SESSION_DAYS * 86400000).toISOString();
  const key = MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token);
  const serialized = JSON.stringify({userId:String(userId),expiresAt:expiresAt});
  PropertiesService.getScriptProperties().setProperty(key, serialized);
  const cache = mnAuthGetCache_();
  if (cache) { try { cache.put(key, serialized, MN_AUTH.SESSION_CACHE_TTL_SEC); } catch (_) {} }
  return {token:token,expiresAt:expiresAt};
}

function mnAuthReadSession_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const key = MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token);
  const cache = mnAuthGetCache_();
  let raw = null;
  let fromCache = false;
  if (cache) {
    try {
      raw = cache.get(key);
      fromCache = !!raw;
    } catch (_) {}
  }
  if (!raw) raw = PropertiesService.getScriptProperties().getProperty(key);
  if (!raw) return null;
  let data;
  try { data = JSON.parse(raw); } catch (e) { return null; }
  const expMs = data && data.expiresAt ? Date.parse(data.expiresAt) : NaN;
  if (!data || !data.userId || !Number.isFinite(expMs) || expMs <= Date.now()) {
    PropertiesService.getScriptProperties().deleteProperty(key);
    if (cache) { try { cache.remove(key); } catch (_) {} }
    return null;
  }
  if (cache && !fromCache) {
    const ttl = Math.max(1, Math.min(MN_AUTH.SESSION_CACHE_TTL_SEC, Math.floor((expMs - Date.now()) / 1000)));
    try { cache.put(key, raw, ttl); } catch (_) {}
  }
  return data;
}

function mnAuthDeleteSession_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(token)) return;
  const key = MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token);
  PropertiesService.getScriptProperties().deleteProperty(key);
  const cache = mnAuthGetCache_();
  if (cache) { try { cache.remove(key); } catch (_) {} }
}

function mnAuthNormalizePhone_(value) {
  let phone = String(value || '').trim().replace(/[\s().-]/g,'');
  if (phone.indexOf('+84') === 0) phone = '0' + phone.slice(3);
  else if (phone.indexOf('84') === 0 && phone.length === 11) phone = '0' + phone.slice(2);
  return phone;
}
function mnAuthRandomSalt_() {
  return mnAuthSha256Hex_(Utilities.getUuid() + '|' + Utilities.getUuid());
}
let MN_AUTH_PEPPER_MEMO_ = '';
let MN_AUTH_PEPPER_DB_ID_ = '';

function mnAuthPepper_() {
  let dbId = '';
  try { dbId = typeof mnDbId_ === 'function' ? String(mnDbId_() || '') : ''; } catch (_) { dbId = ''; }
  if (MN_AUTH_PEPPER_MEMO_ && MN_AUTH_PEPPER_DB_ID_ === dbId) return MN_AUTH_PEPPER_MEMO_;
  const props = PropertiesService.getScriptProperties();
  let pepper = props.getProperty(MN_AUTH.PEPPER_PROPERTY);
  if (!pepper) {
    pepper = mnWithLock_(() => {
      let existing = props.getProperty(MN_AUTH.PEPPER_PROPERTY);
      if (!existing) {
        existing = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
        props.setProperty(MN_AUTH.PEPPER_PROPERTY, existing);
      }
      return existing;
    });
  }
  MN_AUTH_PEPPER_MEMO_ = pepper;
  MN_AUTH_PEPPER_DB_ID_ = dbId;
  return pepper;
}

const MN_SHA256_K_ = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);

function mnSha256Compress_(state, blockBytes, offset, w) {
  for (let i = 0; i < 16; i++) {
    const j = offset + (i << 2);
    w[i] = ((blockBytes[j] << 24) | (blockBytes[j + 1] << 16) | (blockBytes[j + 2] << 8) | blockBytes[j + 3]) >>> 0;
  }
  for (let i = 16; i < 64; i++) {
    const w15 = w[i - 15], w2 = w[i - 2];
    const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
    const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
  }
  let a = state[0], b = state[1], c = state[2], d = state[3];
  let e = state[4], f = state[5], g = state[6], h = state[7];
  const K = MN_SHA256_K_;
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0;
    d = c; c = b; b = a; a = (t1 + t2) >>> 0;
  }
  state[0] = (state[0] + a) >>> 0; state[1] = (state[1] + b) >>> 0;
  state[2] = (state[2] + c) >>> 0; state[3] = (state[3] + d) >>> 0;
  state[4] = (state[4] + e) >>> 0; state[5] = (state[5] + f) >>> 0;
  state[6] = (state[6] + g) >>> 0; state[7] = (state[7] + h) >>> 0;
}

function mnSha256Bytes_(bytes, initState, extraPrefixBytes, w) {
  const state = new Uint32Array(initState || [
    0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
    0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
  ]);
  const work = w || new Uint32Array(64);
  const len = bytes.length;
  const totalBitsHi = Math.floor(((len + (extraPrefixBytes || 0)) * 8) / 0x100000000);
  const totalBitsLo = ((len + (extraPrefixBytes || 0)) * 8) >>> 0;
  const paddedLen = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes, 0);
  buf[len] = 0x80;
  buf[paddedLen - 8] = (totalBitsHi >>> 24) & 255;
  buf[paddedLen - 7] = (totalBitsHi >>> 16) & 255;
  buf[paddedLen - 6] = (totalBitsHi >>> 8) & 255;
  buf[paddedLen - 5] = totalBitsHi & 255;
  buf[paddedLen - 4] = (totalBitsLo >>> 24) & 255;
  buf[paddedLen - 3] = (totalBitsLo >>> 16) & 255;
  buf[paddedLen - 2] = (totalBitsLo >>> 8) & 255;
  buf[paddedLen - 1] = totalBitsLo & 255;
  for (let off = 0; off < paddedLen; off += 64) {
    mnSha256Compress_(state, buf, off, work);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const v = state[i];
    out[i << 2] = (v >>> 24) & 255;
    out[(i << 2) + 1] = (v >>> 16) & 255;
    out[(i << 2) + 2] = (v >>> 8) & 255;
    out[(i << 2) + 3] = v & 255;
  }
  return out;
}

function mnUtf8Bytes_(str) {
  const signed = Utilities.newBlob(String(str)).getBytes();
  const out = new Uint8Array(signed.length);
  for (let i = 0; i < signed.length; i++) out[i] = signed[i] & 255;
  return out;
}

/**
 * Pure-JS V8 PBKDF2-HMAC-SHA256 (10,000 iterations, one 32-byte block).
 * Bit-for-bit identical to RFC 2898 / Utilities.computeHmacSha256Signature loop,
 * while avoiding 10,000 V8-to-Java GAS bridge calls (~20ms vs ~15,000ms).
 */
function mnAuthPasswordHash_(password, salt) {
  const w = new Uint32Array(64);
  let keyBytes = mnUtf8Bytes_(String(password) + mnAuthPepper_());
  if (keyBytes.length > 64) keyBytes = mnSha256Bytes_(keyBytes, null, 0, w);

  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const kb = i < keyBytes.length ? keyBytes[i] : 0;
    ipad[i] = kb ^ 0x36;
    opad[i] = kb ^ 0x5c;
  }

  const ipadState = new Uint32Array([
    0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
    0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
  ]);
  const opadState = new Uint32Array(ipadState);
  mnSha256Compress_(ipadState, ipad, 0, w);
  mnSha256Compress_(opadState, opad, 0, w);

  const saltBytes = mnUtf8Bytes_(String(salt));
  const block0 = new Uint8Array(saltBytes.length + 4);
  block0.set(saltBytes, 0);
  block0[saltBytes.length + 3] = 1;

  // U1 = HMAC(key, salt || INT(1))
  let u = mnSha256Bytes_(mnSha256Bytes_(block0, ipadState, 64, w), opadState, 64, w);
  const result = new Uint8Array(u);

  // Reusable 64-byte padded buffer for 32-byte message blocks (64 + 32 = 96 bytes = 768 bits = 0x300)
  const msgBlock = new Uint8Array(64);
  msgBlock[32] = 0x80;
  msgBlock[62] = 0x03;
  msgBlock[63] = 0x00;
  const st = new Uint32Array(8);

  for (let iter = 1; iter < MN_AUTH.PBKDF2_ITERATIONS; iter++) {
    // Inner hash: SHA256(ipad || u)
    msgBlock.set(u, 0);
    st.set(ipadState);
    mnSha256Compress_(st, msgBlock, 0, w);
    for (let i = 0; i < 8; i++) {
      const v = st[i];
      msgBlock[i << 2] = (v >>> 24) & 255;
      msgBlock[(i << 2) + 1] = (v >>> 16) & 255;
      msgBlock[(i << 2) + 2] = (v >>> 8) & 255;
      msgBlock[(i << 2) + 3] = v & 255;
    }
    // Outer hash: SHA256(opad || inner)
    st.set(opadState);
    mnSha256Compress_(st, msgBlock, 0, w);
    for (let i = 0; i < 8; i++) {
      const v = st[i];
      const o = i << 2;
      const b0 = (v >>> 24) & 255;
      const b1 = (v >>> 16) & 255;
      const b2 = (v >>> 8) & 255;
      const b3 = v & 255;
      u[o] = b0; u[o + 1] = b1; u[o + 2] = b2; u[o + 3] = b3;
      result[o] ^= b0; result[o + 1] ^= b1; result[o + 2] ^= b2; result[o + 3] ^= b3;
    }
  }

  let hex = '';
  for (let i = 0; i < 32; i++) {
    hex += (result[i] < 16 ? '0' : '') + result[i].toString(16);
  }
  return hex;
}
function mnAuthSha256Hex_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value))
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function mnAuthConstantTimeEqual_(a,b) {
  a=String(a || ''); b=String(b || '');
  let diff=a.length ^ b.length;
  const n=Math.max(a.length,b.length);
  for(let i=0;i<n;i++) diff |= (a.charCodeAt(i % (a.length || 1)) || 0) ^
    (b.charCodeAt(i % (b.length || 1)) || 0);
  return diff===0;
}

/** Admin-only staff directory read; never returns password_hash or password_salt. */
function mnAuthListStaff_(filters, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'USER.READ');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được xem danh sách nhân sự.');
  filters = filters || {};
  const query = String(filters.query || '').trim().toLocaleLowerCase('vi');
  const statusFilter = String(filters.status || '').trim().toUpperCase();
  const roleFilter = String(filters.roleCode || '').trim().toUpperCase();
  const catalog = mnAuthzLoadCatalog_();

  const rolesByUser = {};
  MN_DB.all('UserRoles').forEach(ur => {
    if (String(ur.status) !== 'ACTIVE' || ur.revoked_at) return;
    const role = catalog.roleById[String(ur.role_id)];
    if (!role) return;
    const uid = String(ur.user_id);
    if (!rolesByUser[uid]) rolesByUser[uid] = [];
    if (!rolesByUser[uid].includes(role.role_code)) rolesByUser[uid].push(role.role_code);
  });

  const rows = MN_DB.all('Users').filter(u =>
    ['ADMIN', 'STAFF'].includes(String(u.user_type))
  ).map(u => {
    const uid = String(u.user_id);
    return {
      userId: uid,
      username: String(u.username || ''),
      phone: String(u.phone || ''),
      email: String(u.email || ''),
      userType: String(u.user_type || ''),
      fullName: String(u.full_name || ''),
      status: String(u.status || ''),
      roleCodes: rolesByUser[uid] || [],
      lastLoginAt: String(u.last_login_at || ''),
      createdAt: String(u.created_at || ''),
      updatedAt: String(u.updated_at || '')
    };
  }).filter(item => {
    if (statusFilter && item.status !== statusFilter) return false;
    if (roleFilter && !item.roleCodes.includes(roleFilter)) return false;
    if (query) {
      const hay = [item.fullName, item.phone, item.email, item.username, item.userId].join(' ').toLocaleLowerCase('vi');
      if (!hay.includes(query)) return false;
    }
    return true;
  }).sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0) ||
    a.fullName.localeCompare(b.fullName, 'vi'));

  return { success: true, total: rows.length, items: rows };
}

/** Admin-only update of staff/admin display profile & contact details. */
function mnAuthUpdateStaff_(userId, changes, reason, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'USER.UPDATE');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được cập nhật tài khoản nhân sự.');
  mnAssert_(String(reason || '').trim(), 'Bắt buộc ghi lý do cập nhật tài khoản.');
  changes = changes || {};
  const allowed = ['full_name', 'phone', 'email'];
  Object.keys(changes).forEach(k => mnAssert_(allowed.includes(k), 'Không được phép cập nhật trường Users.' + k));

  return MN_DB.withLock(() => {
    const target = MN_DB.byId('Users', userId);
    mnAssert_(target && ['ADMIN', 'STAFF'].includes(String(target.user_type)),
      'Không tìm thấy tài khoản nhân sự cần cập nhật.', 'NOT_FOUND');

    const users = MN_DB.all('Users');
    const patch = {};

    if (changes.full_name !== undefined) {
      const name = String(changes.full_name || '').trim();
      mnAssert_(name.length >= 2 && name.length <= 120, 'Họ tên phải từ 2 đến 120 ký tự.');
      patch.full_name = name;
    }
    if (changes.phone !== undefined) {
      const phone = mnAuthNormalizePhone_(changes.phone);
      mnAssert_(phone.length >= 9 && phone.length <= 15 && /^\+?[0-9]+$/.test(phone),
        'Số điện thoại chưa hợp lệ.');
      const dupPhone = users.find(row =>
        String(row.user_id) !== String(userId) &&
        mnAuthNormalizePhone_(row.phone || row.username) === phone
      );
      mnAssert_(!dupPhone, 'Số điện thoại đã được đăng ký bởi tài khoản khác.', 'CONFLICT');
      patch.phone = phone;
      patch.username = phone;
    }
    if (changes.email !== undefined) {
      const email = String(changes.email || '').trim().toLowerCase();
      mnAssert_(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Email không hợp lệ.');
      const dupEmail = email && users.find(row =>
        String(row.user_id) !== String(userId) &&
        String(row.email || '').trim().toLowerCase() === email
      );
      mnAssert_(!dupEmail, 'Email đã được sử dụng bởi tài khoản khác.', 'CONFLICT');
      patch.email = email;
    }

    mnAssert_(Object.keys(patch).length > 0, 'Không có thông tin cần cập nhật.');
    const updated = MN_DB.updateUnlocked_('Users', userId, patch, principal.userId, String(reason).trim()).data;
    return {
      success: true,
      user: {
        userId: updated.user_id,
        fullName: updated.full_name,
        phone: updated.phone,
        email: updated.email || '',
        userType: updated.user_type,
        status: updated.status
      }
    };
  });
}

/** Admin-only status toggle (ACTIVE / LOCKED / DISABLED); protects against self-lockout and last-admin lockout. */
function mnAuthSetStaffStatus_(userId, nextStatus, reason, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'USER.DISABLE');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được thay đổi trạng thái tài khoản.');
  nextStatus = String(nextStatus || '').trim().toUpperCase();
  mnAssert_(['ACTIVE', 'LOCKED', 'DISABLED'].includes(nextStatus), 'Trạng thái tài khoản không hợp lệ.');
  mnAssert_(String(reason || '').trim(), 'Bắt buộc ghi lý do thay đổi trạng thái tài khoản.');

  return MN_DB.withLock(() => {
    const target = MN_DB.byId('Users', userId);
    mnAssert_(target && ['ADMIN', 'STAFF'].includes(String(target.user_type)),
      'Không tìm thấy tài khoản nhân sự.', 'NOT_FOUND');
    if (String(target.status) === nextStatus) {
      return { success: true, unchanged: true, userId: String(userId), status: nextStatus };
    }
    if (nextStatus !== 'ACTIVE') {
      mnAssert_(String(userId) !== String(principal.userId),
        'Không thể tự khóa hoặc vô hiệu hóa tài khoản đang đăng nhập.', 'CONFLICT');
      const activeAdmins = MN_DB.all('Users').filter(u =>
        String(u.user_type) === 'ADMIN' && String(u.status) === 'ACTIVE' && String(u.user_id) !== String(userId)
      );
      if (String(target.user_type) === 'ADMIN') {
        mnAssert_(activeAdmins.length > 0, 'Không thể khóa tài khoản ADMIN hoạt động cuối cùng.', 'CONFLICT');
      }
    }
    MN_DB.updateUnlocked_('Users', userId, { status: nextStatus }, principal.userId, String(reason).trim());
    return { success: true, userId: String(userId), status: nextStatus };
  });
}

function mnAuthChangePassword_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  input = input || {};
  const currentPassword = String(input.currentPassword || input.current_password || '');
  const newPassword = String(input.newPassword || input.new_password || '');
  mnAssert_(currentPassword.length > 0, 'Vui lòng nhập mật khẩu hiện tại.');
  const minLen = principal.userType === 'CUSTOMER' ? 8 : 12;
  mnAssert_(newPassword.length >= minLen && newPassword.length <= 128,
    'Mật khẩu mới phải dài từ ' + minLen + ' đến 128 ký tự.');
  mnAssert_(newPassword !== currentPassword, 'Mật khẩu mới phải khác mật khẩu hiện tại.');

  return MN_DB.withLock(() => {
    const user = MN_DB.byId('Users', principal.userId);
    mnAssert_(user && String(user.status) === 'ACTIVE', 'Tài khoản không hoạt động.', 'UNAUTHORIZED');
    const expected = String(user.password_hash || '');
    const actual = mnAuthPasswordHash_(currentPassword, String(user.password_salt || ''));
    mnAssert_(mnAuthConstantTimeEqual_(actual, expected), 'Mật khẩu hiện tại không đúng.', 'UNAUTHORIZED');
    const nextSalt = mnAuthRandomSalt_();
    const nextHash = mnAuthPasswordHash_(newPassword, nextSalt);
    MN_DB.updateUnlocked_('Users', principal.userId, {
      password_hash: nextHash,
      password_salt: nextSalt,
      updated_at: mnNow_(),
      updated_by: principal.userId
    }, principal.userId, 'User changed own password');
    return { success: true, userId: String(principal.userId), changedAt: mnNow_() };
  });
}

/* ================= SOURCE: gas/db/services/17_AuthorizationService.gs ================= */

/**
 * MN_PPTANSAIGON – centralized authorization primitives (Backend 2 only).
 *
 * This module deliberately does not seed roles or permissions and does not
 * expose routes. All grants must be provisioned/reviewed explicitly.
 * Authentication establishes the principal; this module enforces RBAC and
 * record scope as two separate checks. Never pass a client-supplied actor ID.
 */

const MN_AUTHZ_CATALOG_CACHE_TTL_SEC = 300;

function mnAuthzCatalogCacheKey_() {
  return 'MN_AUTHZ_CATALOG_V1_' + (typeof mnDbId_ === 'function' ? mnDbId_() : 'DEFAULT');
}

function mnAuthzInvalidateCatalogCache_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      CacheService.getScriptCache().remove(mnAuthzCatalogCacheKey_());
    }
  } catch (e) {}
}

/**
 * Load active Roles, Permissions, and RolePermissions with 5-minute ScriptCache
 * backing (automatically invalidated on seed or writes to those 3 catalog tables).
 * Users, Customers, and UserRoles remain uncached so account/role revocations
 * take effect immediately.
 */
function mnAuthzLoadCatalog_() {
  const key = mnAuthzCatalogCacheKey_();
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const raw = CacheService.getScriptCache().get(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.roleById && parsed.permsByRoleId) return parsed;
      }
    }
  } catch (e) {}

  const roleById = {};
  MN_DB.all('Roles').forEach(row => {
    if (String(row.status) === 'ACTIVE') {
      roleById[String(row.role_id)] = {
        role_id: String(row.role_id),
        role_code: String(row.role_code)
      };
    }
  });

  const permCodeById = {};
  MN_DB.all('Permissions').forEach(row => {
    if (String(row.status) === 'ACTIVE') {
      permCodeById[String(row.permission_id)] = String(row.permission_code);
    }
  });

  const permsByRoleId = {};
  MN_DB.all('RolePermissions').forEach(row => {
    if (String(row.status) !== 'ACTIVE') return;
    const rid = String(row.role_id);
    const pcode = permCodeById[String(row.permission_id)];
    if (!roleById[rid] || !pcode) return;
    if (!permsByRoleId[rid]) permsByRoleId[rid] = [];
    permsByRoleId[rid].push(pcode);
  });

  const catalog = { roleById: roleById, permsByRoleId: permsByRoleId };
  try {
    if (Object.keys(roleById).length > 0 && typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const serialized = JSON.stringify(catalog);
      if (serialized.length < 95000) {
        CacheService.getScriptCache().put(key, serialized, MN_AUTHZ_CATALOG_CACHE_TTL_SEC);
      }
    }
  } catch (e) {}
  return catalog;
}

function mnAuthzResolvePrincipal_(sessionToken) {
  const session = mnAuthReadSession_(sessionToken);
  if (!session) return null;

  const user = MN_DB.byId('Users', session.userId);
  if (!user || String(user.status) !== 'ACTIVE') {
    mnAuthDeleteSession_(sessionToken);
    return null;
  }

  let customer = null;
  if (String(user.user_type) === 'CUSTOMER') {
    customer = MN_DB.all('Customers').find(row =>
      String(row.user_id) === String(user.user_id) && String(row.status) === 'ACTIVE'
    ) || null;
    if (!customer) {
      mnAuthDeleteSession_(sessionToken);
      return null;
    }
  }

  const activeAssignments = MN_DB.all('UserRoles').filter(row =>
    String(row.user_id) === String(user.user_id) && String(row.status) === 'ACTIVE' &&
    !row.revoked_at
  );
  const catalog = mnAuthzLoadCatalog_();

  const roles = activeAssignments
    .map(row => catalog.roleById[String(row.role_id)])
    .filter(Boolean);
  const roleIds = roles.map(row => String(row.role_id));
  const roleCodes = roles.map(row => String(row.role_code));

  const permissions = [];
  roleIds.forEach(rid => {
    const list = catalog.permsByRoleId[rid] || [];
    for (let i = 0; i < list.length; i++) permissions.push(list[i]);
  });

  return Object.freeze({
    userId: String(user.user_id),
    userType: String(user.user_type),
    fullName: String(user.full_name || ''),
    customerId: customer ? String(customer.customer_id) : '',
    roleIds: Object.freeze(roleIds),
    roleCodes: Object.freeze(Array.from(new Set(roleCodes))),
    permissionCodes: Object.freeze(Array.from(new Set(permissions))),
    authenticatedAt: new Date().toISOString()
  });
}

function mnAuthzGetUserActiveRoleCodes_(userId) {
  const activeAssignments = MN_DB.all('UserRoles').filter(row =>
    String(row.user_id) === String(userId) && String(row.status) === 'ACTIVE' &&
    !row.revoked_at
  );
  if (!activeAssignments.length) return [];
  const catalog = mnAuthzLoadCatalog_();
  return Array.from(new Set(
    activeAssignments
      .map(row => catalog.roleById[String(row.role_id)])
      .filter(Boolean)
      .map(row => String(row.role_code))
  ));
}

function mnAuthzRequirePrincipal_(principal) {
  mnAssert_(principal && principal.userId, 'Yêu cầu đăng nhập hợp lệ.', 'UNAUTHORIZED');
  return principal;
}

function mnAuthzHasRole_(principal, roleCode) {
  return !!principal && Array.isArray(principal.roleCodes) &&
    principal.roleCodes.includes(String(roleCode));
}

function mnAuthzHasPermission_(principal, permissionCode) {
  return !!principal && Array.isArray(principal.permissionCodes) &&
    principal.permissionCodes.includes(String(permissionCode));
}

function mnAuthzRequireRole_(principal, roleCode) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzHasRole_(principal, roleCode), 'Bạn không có vai trò được phép thực hiện thao tác này.', 'FORBIDDEN');
  return principal;
}

function mnAuthzRequirePermission_(principal, permissionCode) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzHasPermission_(principal, permissionCode),
    'Bạn không có quyền thực hiện thao tác này.', 'FORBIDDEN');
  return principal;
}

/**
 * Customer scope is intentionally narrow:
 * - ADMIN: all customer records.
 * - SALES: only customers with a current assignment to this Sales user.
 * - CUSTOMER: only the linked customer profile.
 * Operational/finance roles do not gain general CRM access from their role.
 */
function mnAuthzCanAccessCustomer_(principal, customerId) {
  if (!principal || !customerId) return false;
  if (mnAuthzHasRole_(principal, 'ADMIN')) return true;

  if (principal.userType === 'CUSTOMER') {
    return String(principal.customerId) === String(customerId);
  }

  if (mnAuthzHasRole_(principal, 'SALES')) {
    return MN_DB.all('SalesAssignments').some(row =>
      String(row.customer_id) === String(customerId) &&
      String(row.sales_user_id) === String(principal.userId) &&
      row.is_current === true
    );
  }
  return false;
}

function mnAuthzRequireCustomerScope_(principal, customerId) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzCanAccessCustomer_(principal, customerId),
    'Bạn không được phép truy cập hồ sơ khách hàng này.', 'FORBIDDEN');
  return true;
}

/**
 * Order scope:
 * - ADMIN: all orders.
 * - CUSTOMER: own customer orders only.
 * - SALES: assigned order owner or current customer assignment.
 * - WAREHOUSE_DISPATCH: operational order scope for fulfillment.
 * Permission must still be checked separately for the requested operation.
 */
function mnAuthzCanAccessOrder_(principal, orderId) {
  if (!principal || !orderId) return false;
  const order = MN_DB.byId('SalesOrders', orderId);
  if (!order) return false;

  if (mnAuthzHasRole_(principal, 'ADMIN')) return true;
  if (principal.userType === 'CUSTOMER') {
    return String(order.customer_id) === String(principal.customerId);
  }
  if (mnAuthzHasRole_(principal, 'SALES')) {
    if (String(order.sales_user_id || '') === String(principal.userId)) return true;
    return mnAuthzCanAccessCustomer_(principal, order.customer_id);
  }
  return mnAuthzHasRole_(principal, 'WAREHOUSE_DISPATCH');
}

function mnAuthzRequireOrderScope_(principal, orderId) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzCanAccessOrder_(principal, orderId),
    'Bạn không được phép truy cập đơn hàng này.', 'FORBIDDEN');
  return true;
}

/**
 * Shipment scope:
 * - ADMIN and WAREHOUSE_DISPATCH: all shipments in this single-NPP workspace.
 * - DRIVER: only shipments assigned to the authenticated driver.
 * Other roles must not gain shipment access through a broad customer scope.
 */
function mnAuthzCanAccessShipment_(principal, shipmentId) {
  if (!principal || !shipmentId) return false;
  const shipment = MN_DB.byId('Shipments', shipmentId);
  if (!shipment) return false;
  if (mnAuthzHasRole_(principal, 'ADMIN') ||
      mnAuthzHasRole_(principal, 'WAREHOUSE_DISPATCH')) return true;
  if (mnAuthzHasRole_(principal, 'DRIVER')) {
    return String(shipment.driver_user_id) === String(principal.userId);
  }
  return false;
}

function mnAuthzRequireShipmentScope_(principal, shipmentId) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzCanAccessShipment_(principal, shipmentId),
    'Bạn không được phép truy cập chuyến giao này.', 'FORBIDDEN');
  return true;
}

/**
 * Helper for API handlers: resolve a trusted principal, then require the
 * declared permission. Record-scope checks remain explicit in each handler.
 */
function mnAuthzRequireRequest_(body, permissionCode) {
  body = body || {};
  const principal = mnAuthzResolvePrincipal_(body.sessionToken);
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, permissionCode);
  return principal;
}


/**
 * Customer accounts receive only the baseline CUSTOMER role.
 * Missing assignment may be repaired; an explicit revoked assignment is never
 * silently restored. Authorization catalogue must be seeded before registration.
 */

function mnAuthzAssertCustomerRoleCatalogReady_() {
  const catalog = mnAuthzLoadCatalog_();
  const role = Object.keys(catalog.roleById).map(id => catalog.roleById[id]).find(r =>
    String(r.role_code) === 'CUSTOMER'
  );
  mnAssert_(role, 'Danh mục phân quyền chưa được khởi tạo. Admin cần chạy mnSeedAuthorizationCatalog_().');
  const granted = catalog.permsByRoleId[String(role.role_id)] || [];
  const required = ['PRODUCT.READ', 'PRICE.READ', 'ORDER.CREATE', 'LOYALTY.READ_OWN'];
  mnAssert_(required.every(code => granted.includes(code)),
    'Vai trò CUSTOMER thiếu quyền nền tảng; Admin cần kiểm tra seed phân quyền.');
  return role;
}

function mnAuthzEnsureCustomerRoleUnlocked_(userId) {
  const user=MN_DB.byId('Users',userId);
  mnAssert_(user && String(user.user_type)==='CUSTOMER' && String(user.status)==='ACTIVE',
    'Tài khoản khách hàng không hợp lệ.');
  const customer=MN_DB.all('Customers').find(row=>
    String(row.user_id)===String(userId) && String(row.status)==='ACTIVE'
  );
  mnAssert_(customer,'Tài khoản chưa có hồ sơ khách hàng hoạt động.');
  const role=mnAuthzAssertCustomerRoleCatalogReady_();
  const assignments=MN_DB.all('UserRoles').filter(row=>
    String(row.user_id)===String(userId) && String(row.role_id)===String(role.role_id)
  );
  if (assignments.some(row=>String(row.status)==='ACTIVE' && !row.revoked_at)) {
    return {success:true,unchanged:true,roleCode:'CUSTOMER'};
  }
  mnAssert_(!assignments.some(row=>String(row.status)==='REVOKED' || row.revoked_at),
    'Vai trò CUSTOMER đã bị thu hồi; cần Admin xem xét cấp lại.', 'FORBIDDEN');
  MN_DB.insertUnlocked_('UserRoles',{
    user_role_id:mnId_(),user_id:String(userId),role_id:String(role.role_id),
    assigned_at:mnNow_(),assigned_by:'',revoked_at:'',revoked_by:'',status:'ACTIVE'
  },null);
  return {success:true,assigned:true,roleCode:'CUSTOMER'};
}

function mnAuthzEnsureCustomerRole_(userId) {
  return MN_DB.withLock(() => mnAuthzEnsureCustomerRoleUnlocked_(userId));
}

/** Admin-controlled staff/customer role assignment; never trusts client role IDs. */
function mnAuthzAssignRoleToUser_(userId,roleCode,reason,principal) {
  mnAuthzRequirePermission_(principal,'ROLE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được phân vai trò.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do phân quyền.');
  const user=MN_DB.byId('Users',userId);
  const role=MN_DB.all('Roles').find(row=>
    String(row.role_code)===String(roleCode) && String(row.status)==='ACTIVE'
  );
  mnAssert_(user && String(user.status)==='ACTIVE','Người dùng không hoạt động.');
  mnAssert_(role,'Vai trò không tồn tại hoặc không hoạt động.');
  if (String(user.user_type)==='CUSTOMER') {
    mnAssert_(String(role.role_code)==='CUSTOMER','Không được gán vai trò nhân viên cho tài khoản khách hàng.');
  } else {
    mnAssert_(String(role.role_code)!=='CUSTOMER','Không được gán vai trò CUSTOMER cho tài khoản nhân viên.');
  }
  const active=MN_DB.all('UserRoles').find(row=>
    String(row.user_id)===String(userId) && String(row.role_id)===String(role.role_id) &&
    String(row.status)==='ACTIVE' && !row.revoked_at
  );
  if (active) return {success:true,unchanged:true,userRoleId:active.user_role_id};
  const result=MN_DB.insert('UserRoles',{
    user_role_id:mnId_(),user_id:String(userId),role_id:String(role.role_id),
    assigned_at:mnNow_(),assigned_by:principal.userId,
    revoked_at:'',revoked_by:'',status:'ACTIVE'
  },principal.userId);
  return {success:true,userRoleId:result.id,roleCode:String(roleCode)};
}

function mnAuthzRevokeRoleFromUser_(userId,roleCode,reason,principal) {
  mnAuthzRequirePermission_(principal,'ROLE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được thu hồi vai trò.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do thu hồi vai trò.');
  const role=MN_DB.all('Roles').find(row=>String(row.role_code)===String(roleCode));
  mnAssert_(role,'Không tìm thấy vai trò.');
  const assignment=MN_DB.all('UserRoles').find(row=>
    String(row.user_id)===String(userId) && String(row.role_id)===String(role.role_id) &&
    String(row.status)==='ACTIVE' && !row.revoked_at
  );
  if (!assignment) return {success:true,unchanged:true};
  if (String(roleCode)==='ADMIN') {
    const activeAdminRoleIds=MN_DB.all('Roles').filter(row=>
      String(row.role_code)==='ADMIN' && String(row.status)==='ACTIVE'
    ).map(row=>String(row.role_id));
    const adminCount=MN_DB.all('UserRoles').filter(row=>
      activeAdminRoleIds.includes(String(row.role_id)) &&
      String(row.status)==='ACTIVE' && !row.revoked_at
    ).length;
    mnAssert_(adminCount>1,'Không thể thu hồi Admin cuối cùng của hệ thống.');
  }
  MN_DB.update('UserRoles',assignment.user_role_id,{
    status:'REVOKED',revoked_at:mnNow_(),revoked_by:principal.userId
  },principal.userId,String(reason).trim());
  return {success:true,revoked:true,userRoleId:assignment.user_role_id};
}

/* ================= SOURCE: gas/db/services/18_CRMAccessService.gs ================= */

/**
 * CRM service boundary adapters.
 *
 * These wrappers are the only supported entry points for API handlers:
 * the actor is derived from the verified principal, never from request JSON.
 * The lower-level legacy-style helpers remain internal implementation details
 * until they are refactored into transactional/recoverable operations.
 */

function mnCrmCreateCustomerForPrincipal_(input, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.CREATE');
  input = Object.assign({}, input || {});

  // A caller cannot link an arbitrary login account or assign a Sales owner
  // by supplying user_id / salesUserId in the request.
  delete input.user_id;
  if (!input.contact && (input.phone || input.email)) {
    input.contact = {
      phone: String(input.phone || '').trim(),
      email: String(input.email || '').trim(),
      contact_name: String(input.customer_name || '').trim()
    };
  }
  const requestedSalesUserId=String(input.salesUserId||'');
  delete input.salesUserId;
  if (mnAuthzHasRole_(principal,'SALES')) {
    input.salesUserId=principal.userId;
  } else if (mnAuthzHasRole_(principal,'ADMIN') && requestedSalesUserId) {
    const target=MN_DB.byId('Users',requestedSalesUserId);
    mnAssert_(target && String(target.status)==='ACTIVE' && String(target.user_type)==='STAFF',
      'Nhân viên Sales được chọn không hoạt động.');
    const roleIds=MN_DB.all('UserRoles').filter(row=>
      String(row.user_id)===requestedSalesUserId && String(row.status)==='ACTIVE' && !row.revoked_at
    ).map(row=>String(row.role_id));
    mnAssert_(MN_DB.all('Roles').some(role=>roleIds.includes(String(role.role_id)) &&
      String(role.role_code)==='SALES' && String(role.status)==='ACTIVE'),
      'Tài khoản được chọn chưa có vai trò SALES đang hoạt động.');
    input.salesUserId=requestedSalesUserId;
  }

  const result = mnCrmCreateCustomer(input, principal.userId);
  return result;
}

function mnCrmAssignSalesOwnerForPrincipal_(customerId, salesUserId, reason, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.ASSIGN_SALES');
  mnAssert_(!!String(reason || '').trim(), 'Bắt buộc ghi lý do phân công Sales.');

  const customer = MN_DB.byId('Customers', customerId);
  mnAssert_(customer && String(customer.status) === 'ACTIVE',
    'Không tìm thấy khách hàng đang hoạt động.');

  const target = MN_DB.byId('Users', salesUserId);
  mnAssert_(target && String(target.status) === 'ACTIVE' &&
    String(target.user_type) === 'STAFF',
    'Nhân viên Sales được chọn không hoạt động.');

  const targetRoleIds = MN_DB.all('UserRoles')
    .filter(row => String(row.user_id) === String(target.user_id) &&
      String(row.status) === 'ACTIVE' && !row.revoked_at)
    .map(row => String(row.role_id));
  const isSales = MN_DB.all('Roles').some(role =>
    targetRoleIds.includes(String(role.role_id)) &&
    String(role.role_code) === 'SALES' && String(role.status) === 'ACTIVE'
  );
  mnAssert_(isSales, 'Tài khoản được chọn chưa có vai trò SALES đang hoạt động.');

  return mnCrmAssignSalesOwner(
    customerId, salesUserId, principal.userId, String(reason).trim()
  );
}



/** Add a delivery address for the authenticated customer or an assigned customer. */
function mnCrmAddCustomerAddressForPrincipal_(input,principal) {
  mnAuthzRequirePrincipal_(principal);
  input=input||{};
  let customerId='';
  if(principal.userType==='CUSTOMER') {
    mnAuthzRequirePermission_(principal,'ORDER.CREATE');
    customerId=String(principal.customerId);
  } else {
    mnAuthzRequirePermission_(principal,'CUSTOMER_ADDRESS.MANAGE');
    customerId=mnCatalogText_(input.customer_id,'khách hàng');
  }
  mnAuthzRequireCustomerScope_(principal,customerId);
  const customer=MN_DB.byId('Customers',customerId);
  mnAssert_(customer&&String(customer.status)==='ACTIVE','Khách hàng không hoạt động.');
  const recipientName=mnCatalogText_(input.recipient_name||customer.customer_name,'tên người nhận');
  const linkedUser=customer.user_id?MN_DB.byId('Users',customer.user_id):null;
  const phone=mnAuthNormalizePhone_(input.recipient_phone||(linkedUser&&linkedUser.phone)||'');
  mnAssert_(/^0\d{9,10}$/.test(phone),'Số điện thoại người nhận không hợp lệ.');
  const province=mnCatalogText_(input.province,'tỉnh/thành');
  const addressLine=mnCatalogText_(input.address_line,'địa chỉ chi tiết');
  const district=String(input.district||'').trim(),ward=String(input.ward||'').trim();
  const lat=input.latitude==null||input.latitude===''?'':Number(input.latitude);
  const lng=input.longitude==null||input.longitude===''?'':Number(input.longitude);
  mnAssert_((lat===''&&lng==='')||(lat!==''&&lng!==''),'Latitude/longitude phải đi cùng nhau.');
  if(lat!=='') mnAssert_(Number.isFinite(lat)&&lat>=-90&&lat<=90,'Latitude không hợp lệ.');
  if(lng!=='') mnAssert_(Number.isFinite(lng)&&lng>=-180&&lng<=180,'Longitude không hợp lệ.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key không hợp lệ.');
  const addressId='ADDR-'+mnOrderHash_({customer_id:customerId,key:key}).slice(0,28).toUpperCase();
  const payload={
    customer_id:customerId,recipient_name:recipientName,recipient_phone:phone,
    province,district,ward,address_line:addressLine,latitude:lat,longitude:lng,
    access_instructions:String(input.access_instructions||''),
    truck_access:input.truck_access===true,
    parking_notes:String(input.parking_notes||''),
    delivery_time_note:String(input.delivery_time_note||''),
    fragile_handling_note:String(input.fragile_handling_note||'')
  };
  return MN_DB.withLock(()=>{
    const existing=MN_DB.byId('CustomerAddresses',addressId);
    if(existing) {
      mnAssert_(String(existing.status)==='ACTIVE','Địa chỉ đã ngừng hoạt động; không tự khôi phục bằng idempotency key.');
      Object.keys(payload).forEach(k=>mnAssert_(String(existing[k]??'')===String(payload[k]??''),
        'Idempotency key địa chỉ đã được dùng cho payload khác.'));
    }
    const allAddrs=MN_DB.all('CustomerAddresses');
    const hasDefault=allAddrs.some(row=>
      String(row.customer_id)===customerId&&row.status==='ACTIVE'&&row.is_default===true&&
      String(row.address_id)!==addressId
    );
    const makeDefault=input.is_default===true||!hasDefault;
    const now=mnNow_();
    if(!existing) MN_DB.insertUnlocked_('CustomerAddresses',{
      address_id:addressId,...payload,is_default:makeDefault,status:'ACTIVE',
      created_at:now,created_by:principal.userId,
      updated_at:now,updated_by:principal.userId
    },principal.userId);
    if(makeDefault) {
      const addrUpdates=allAddrs.filter(row=>
        String(row.customer_id)===customerId&&String(row.address_id)!==addressId&&row.is_default===true
      ).map(row=>({id:row.address_id,changes:{is_default:false},reason:'Set another address as default'}));
      if(existing && existing.is_default!==true) {
        addrUpdates.push({
          id:addressId,
          changes:{is_default:true,updated_at:now,updated_by:principal.userId},
          reason:'Set default delivery address'
        });
      }
      if(addrUpdates.length) MN_DB.batchUpdateUnlocked_('CustomerAddresses',addrUpdates,principal.userId,'Set default delivery address');
      MN_DB.updateUnlocked_('Customers',customerId,{default_address_id:addressId,updated_at:now,updated_by:principal.userId},
        principal.userId,'Set default delivery address');
    }
    return {success:true,addressId,customerId,isDefault:makeDefault,recovered:!!existing};
  });
}

function mnCrmListCustomerAddressesForPrincipal_(requestedCustomerId,principal) {
  mnAuthzRequirePrincipal_(principal);
  let customerId='';
  if(principal.userType==='CUSTOMER') {
    mnAuthzRequirePermission_(principal,'ORDER.CREATE');
    customerId=String(principal.customerId);
  } else {
    mnAuthzRequirePermission_(principal,'CUSTOMER.READ');
    customerId=mnCatalogText_(requestedCustomerId,'khách hàng');
  }
  mnAuthzRequireCustomerScope_(principal,customerId);
  const items=MN_DB.all('CustomerAddresses').filter(row=>
    String(row.customer_id)===customerId&&String(row.status)==='ACTIVE'
  ).sort((a,b)=>Number(!!b.is_default)-Number(!!a.is_default));
  return {success:true,customerId,items};
}

function mnCrmSetDefaultCustomerAddressForPrincipal_(addressId,principal) {
  mnAuthzRequirePrincipal_(principal);
  let customerId='';
  if(principal.userType==='CUSTOMER') {
    mnAuthzRequirePermission_(principal,'ORDER.CREATE');
    customerId=String(principal.customerId);
  } else {
    mnAuthzRequirePermission_(principal,'CUSTOMER_ADDRESS.MANAGE');
  }
  const address=MN_DB.byId('CustomerAddresses',addressId);
  mnAssert_(address&&String(address.status)==='ACTIVE','Địa chỉ không hoạt động.');
  if(!customerId) customerId=String(address.customer_id);
  mnAuthzRequireCustomerScope_(principal,customerId);
  mnAssert_(String(address.customer_id)===customerId,'Địa chỉ không thuộc khách hàng.');
  return MN_DB.withLock(()=>{
    const now=mnNow_();
    const addrUpdates=MN_DB.all('CustomerAddresses').filter(row=>
      String(row.customer_id)===customerId&&String(row.address_id)!==String(addressId)&&row.is_default===true
    ).map(row=>({id:row.address_id,changes:{is_default:false},reason:'Change default delivery address'}));
    addrUpdates.push({
      id:addressId,
      changes:{is_default:true,updated_at:now,updated_by:principal.userId},
      reason:'Set default delivery address'
    });
    MN_DB.batchUpdateUnlocked_('CustomerAddresses',addrUpdates,principal.userId,'Set default delivery address');
    MN_DB.updateUnlocked_('Customers',customerId,{default_address_id:addressId,updated_at:now,updated_by:principal.userId},
      principal.userId,'Set default delivery address');
    return {success:true,customerId,addressId};
  });
}


/** Search customers within scope; joins CustomerContacts & Users so phone search works accurately. */
function mnCrmSearchCustomersForPrincipal_(filters,principal) {
  mnAuthzRequirePermission_(principal,'CUSTOMER.READ');
  mnAssert_(['ADMIN','STAFF'].includes(principal.userType),'Chức năng chỉ dành cho nhân viên nội bộ.');
  filters=filters||{};
  const query=String(filters.query||'').trim().toLocaleLowerCase('vi');
  const includeInactive=filters.includeInactive===true && mnAuthzHasRole_(principal,'ADMIN');

  const phoneByCustomer={};
  const emailByCustomer={};
  MN_DB.all('CustomerContacts').forEach(ct=>{
    if(String(ct.status)!=='ACTIVE') return;
    const cid=String(ct.customer_id);
    if(!phoneByCustomer[cid] || ct.is_primary===true) {
      if(ct.phone) phoneByCustomer[cid]=String(ct.phone);
      if(ct.email) emailByCustomer[cid]=String(ct.email);
    }
  });
  const usersById={};
  MN_DB.all('Users').forEach(u=>{ usersById[String(u.user_id)]=u; });
  const salesByCustomer={};
  MN_DB.all('SalesAssignments').forEach(sa=>{
    if(sa.is_current===true) salesByCustomer[String(sa.customer_id)]=String(sa.sales_user_id);
  });
  const addrById={};
  const fallbackAddrByCustomer={};
  MN_DB.all('CustomerAddresses').forEach(ad=>{
    if(String(ad.status)!=='ACTIVE') return;
    addrById[String(ad.address_id)]=ad;
    const cid=String(ad.customer_id);
    if(!fallbackAddrByCustomer[cid] || ad.is_default===true) fallbackAddrByCustomer[cid]=ad;
  });

  const primaryContactByCustomer={};
  const contactCountByCustomer={};
  MN_DB.all('CustomerContacts').forEach(ct=>{
    if(String(ct.status||'ACTIVE')!=='ACTIVE') return;
    const cid=String(ct.customer_id);
    contactCountByCustomer[cid]=(contactCountByCustomer[cid]||0)+1;
    if(!primaryContactByCustomer[cid] || ct.is_primary===true) primaryContactByCustomer[cid]=ct;
  });

  const rows=MN_DB.all('Customers').filter(row=>{
    if(!includeInactive && String(row.status)!=='ACTIVE') return false;
    if(!(mnAuthzCanAccessCustomer_(principal,row.customer_id)||mnAuthzHasRole_(principal,'ACCOUNTANT'))) return false;
    if(!query) return true;
    const cid=String(row.customer_id);
    const linked=row.user_id?usersById[String(row.user_id)]:null;
    const phone=phoneByCustomer[cid]||(linked&&linked.phone)||'';
    const email=emailByCustomer[cid]||(linked&&linked.email)||'';
    return [
      row.customer_code,row.customer_name,phone,email,row.tax_code,row.company_name
    ].some(value=>String(value||'').toLocaleLowerCase('vi').includes(query));
  }).sort((a,b)=>String(a.customer_name).localeCompare(String(b.customer_name),'vi'));
  const offset=Math.max(0,Math.floor(Number(filters.offset)||0));
  const limit=Math.min(500,Math.max(1,Math.floor(Number(filters.limit)||25)));
  const unitPrefByCust={};
  MN_DB.all('SystemSettings').forEach(ss=>{
    const sk=String(ss.setting_key||'');
    if(!sk.startsWith('UNIT_PREF_')) return;
    const cid=sk.slice(10);
    try {
      const parsed=JSON.parse(String(ss.setting_value||'{}'));
      unitPrefByCust[cid]=String(parsed.preferredUnitCode||'').trim().toUpperCase();
    } catch(_){}
  });
  return {success:true,total:rows.length,offset,limit,tierRules:MN_DB.all('CustomerTierRules').map(r=>({
    tierRuleId:String(r.tier_rule_id||''),tierCode:String(r.tier_code||''),tierName:String(r.tier_name||''),
    minPurchaseAmount:Number(r.min_purchase_amount||0),evaluationPeriod:String(r.evaluation_period||''),
    benefitsJson:String(r.benefits_json||''),retentionRulesJson:String(r.retention_rules_json||''),
    downgradeRulesJson:String(r.downgrade_rules_json||''),validFrom:String(r.valid_from||''),
    validTo:String(r.valid_to||''),status:String(r.status||'')
  })),items:rows.slice(offset,offset+limit).map(row=>{
    const cid=String(row.customer_id);
    const linked=row.user_id?usersById[String(row.user_id)]:null;
    const defAddr=(row.default_address_id && addrById[String(row.default_address_id)]) || fallbackAddrByCustomer[cid] || null;
    const pContact=primaryContactByCustomer[cid]||null;
    return {
      customerId:cid,customerCode:row.customer_code,
      customerName:row.customer_name,
      preferredUnitCode:unitPrefByCust[cid]||'',
      phone:phoneByCustomer[cid]||(linked&&linked.phone)||'',
      email:emailByCustomer[cid]||(linked&&linked.email)||'',
      customerType:row.customer_type,
      customerSource:row.customer_source||'',
      taxCode:row.tax_code||'',
      companyName:row.company_name||'',
      notes:row.notes||'',
      tierCode:row.tier_code||'',
      tierApprovedAt:row.tier_approved_at||'',
      totalEligiblePurchase:Number(row.total_eligible_purchase||0),
      defaultAddressId:row.default_address_id||'',
      province:defAddr?String(defAddr.province||''):'',
      district:defAddr?String(defAddr.district||''):'',
      ward:defAddr?String(defAddr.ward||''):'',
      addressLine:defAddr?String(defAddr.address_line||''):'',
      latitude:defAddr&&defAddr.latitude!==''&&defAddr.latitude!=null?Number(defAddr.latitude):'',
      longitude:defAddr&&defAddr.longitude!==''&&defAddr.longitude!=null?Number(defAddr.longitude):'',
      accessInstructions:defAddr?String(defAddr.access_instructions||''):'',
      truckAccess:defAddr?String(defAddr.truck_access||''):'',
      parkingNotes:defAddr?String(defAddr.parking_notes||''):'',
      deliveryTimeNote:defAddr?String(defAddr.delivery_time_note||''):'',
      fragileHandlingNote:defAddr?String(defAddr.fragile_handling_note||''):'',
      contactName:pContact?String(pContact.contact_name||''):'',
      contactRole:pContact?String(pContact.contact_role||''):'',
      contactVerifiedAt:pContact?String(pContact.verified_at||''):'',
      contactCount:contactCountByCustomer[cid]||0,
      status:row.status,
      createdAt:row.created_at||'',
      updatedAt:row.updated_at||'',
      salesUserId:salesByCustomer[cid]||'',
      salesUserName:(salesByCustomer[cid]&&usersById[salesByCustomer[cid]]?usersById[salesByCustomer[cid]].full_name:'')||''
    };
  })};
}

function mnCrmUpdateCustomerForPrincipal_(customerId,changes,reason,principal) {
  mnAuthzRequirePermission_(principal,'CUSTOMER.UPDATE');
  mnAuthzRequireCustomerScope_(principal,customerId);
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật khách hàng.');
  changes=changes||{};
  const allowed=['customer_name','customer_type','tax_code','company_name','notes','status','phone','email'];
  Object.keys(changes).forEach(k=>mnAssert_(allowed.includes(k),'Không được phép cập nhật Customers.'+k));
  return MN_DB.withLock(()=>{
    const existing=MN_DB.byId('Customers',customerId);
    mnAssert_(existing,'Không tìm thấy khách hàng.','NOT_FOUND');
    const patch={};
    if(changes.customer_name!==undefined) {
      const name=String(changes.customer_name||'').trim();
      mnAssert_(name.length>=2&&name.length<=120,'Tên khách hàng không hợp lệ.');
      patch.customer_name=name;
    }
    if(changes.customer_type!==undefined) {
      const ct=String(changes.customer_type||'').trim().toUpperCase();
      mnAssert_(['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER'].includes(ct),
        'Loại khách hàng không hợp lệ.');
      patch.customer_type=ct;
    }
    if(changes.tax_code!==undefined) patch.tax_code=String(changes.tax_code||'').trim();
    if(changes.company_name!==undefined) patch.company_name=String(changes.company_name||'').trim();
    if(changes.notes!==undefined) patch.notes=String(changes.notes||'').trim();
    if(changes.status!==undefined) {
      const st=String(changes.status||'').trim().toUpperCase();
      mnAssert_(['ACTIVE','INACTIVE'].includes(st),'Trạng thái khách hàng chỉ cho phép ACTIVE hoặc INACTIVE.');
      patch.status=st;
    }
    const hasContactChange=changes.phone!==undefined||changes.email!==undefined;
    mnAssert_(Object.keys(patch).length>0||hasContactChange,'Không có thông tin cần cập nhật.');
    let updated=existing;
    if(Object.keys(patch).length>0) {
      updated=MN_DB.updateUnlocked_('Customers',customerId,patch,principal.userId,String(reason).trim()).data;
    }
    if(hasContactChange) {
      const contacts=MN_DB.all('CustomerContacts').filter(ct=>
        String(ct.customer_id)===String(customerId)&&String(ct.status)==='ACTIVE'
      );
      const primary=contacts.find(ct=>ct.is_primary===true)||contacts[0]||null;
      const contactPatch={updated_at:mnNow_(),updated_by:principal.userId};
      if(changes.phone!==undefined) {
        const phone=mnAuthNormalizePhone_(changes.phone);
        mnAssert_(!phone||/^0\d{8,11}$/.test(phone),'Số điện thoại liên hệ không hợp lệ.');
        contactPatch.phone=phone;
      }
      if(changes.email!==undefined) {
        const email=String(changes.email||'').trim().toLowerCase();
        mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email liên hệ không hợp lệ.');
        contactPatch.email=email;
      }
      if(primary) {
        MN_DB.updateUnlocked_('CustomerContacts',primary.contact_id,contactPatch,principal.userId,String(reason).trim());
      } else {
        MN_DB.insertUnlocked_('CustomerContacts',{
          contact_id:mnId_(),customer_id:customerId,
          contact_name:updated.customer_name,
          phone:contactPatch.phone||'',email:contactPatch.email||'',
          contact_role:'',is_primary:true,verified_at:'',
          status:'ACTIVE',created_at:mnNow_(),created_by:principal.userId,
          updated_at:mnNow_(),updated_by:principal.userId
        },principal.userId);
      }
    }
    return {success:true,customerId:updated.customer_id,status:updated.status,customerName:updated.customer_name,customerType:updated.customer_type};
  });
}

function mnCrmUpdateCustomerAddressForPrincipal_(addressId,changes,reason,principal) {
  mnAuthzRequirePrincipal_(principal);
  if(principal.userType==='CUSTOMER') mnAuthzRequirePermission_(principal,'ORDER.CREATE');
  else mnAuthzRequirePermission_(principal,'CUSTOMER_ADDRESS.MANAGE');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật địa chỉ.');
  changes=changes||{};
  const allowed=['recipient_name','recipient_phone','province','district','ward','address_line','latitude','longitude','access_instructions','truck_access','parking_notes','delivery_time_note','fragile_handling_note','status'];
  Object.keys(changes).forEach(k=>mnAssert_(allowed.includes(k),'Không được phép cập nhật CustomerAddresses.'+k));
  return MN_DB.withLock(()=>{
    const addr=MN_DB.byId('CustomerAddresses',addressId);
    mnAssert_(addr,'Không tìm thấy địa chỉ giao hàng.','NOT_FOUND');
    mnAuthzRequireCustomerScope_(principal,addr.customer_id);
    const patch={};
    if(changes.recipient_name!==undefined) patch.recipient_name=mnCatalogText_(changes.recipient_name,'tên người nhận');
    if(changes.recipient_phone!==undefined) {
      const phone=mnAuthNormalizePhone_(changes.recipient_phone);
      mnAssert_(/^0\d{9,10}$/.test(phone),'Số điện thoại người nhận không hợp lệ.');
      patch.recipient_phone=phone;
    }
    if(changes.province!==undefined) patch.province=mnCatalogText_(changes.province,'tỉnh/thành');
    if(changes.district!==undefined) patch.district=String(changes.district||'').trim();
    if(changes.ward!==undefined) patch.ward=String(changes.ward||'').trim();
    if(changes.address_line!==undefined) patch.address_line=mnCatalogText_(changes.address_line,'địa chỉ chi tiết');
    const effLat=changes.latitude!==undefined?(changes.latitude==null||changes.latitude===''?'':Number(changes.latitude)):(addr.latitude===''||addr.latitude==null?'':Number(addr.latitude));
    const effLng=changes.longitude!==undefined?(changes.longitude==null||changes.longitude===''?'':Number(changes.longitude)):(addr.longitude===''||addr.longitude==null?'':Number(addr.longitude));
    if(changes.latitude!==undefined||changes.longitude!==undefined) {
      mnAssert_((effLat===''&&effLng==='')||(effLat!==''&&effLng!==''),'Latitude/longitude phải đi cùng nhau.');
      if(effLat!=='') mnAssert_(Number.isFinite(effLat)&&effLat>=-90&&effLat<=90,'Latitude không hợp lệ.');
      if(effLng!=='') mnAssert_(Number.isFinite(effLng)&&effLng>=-180&&effLng<=180,'Longitude không hợp lệ.');
      if(changes.latitude!==undefined) patch.latitude=effLat;
      if(changes.longitude!==undefined) patch.longitude=effLng;
    }
    if(changes.access_instructions!==undefined) patch.access_instructions=String(changes.access_instructions||'').trim();
    if(changes.truck_access!==undefined) patch.truck_access=(changes.truck_access===''||changes.truck_access===null)?'':Boolean(changes.truck_access===true||changes.truck_access==='true');
    if(changes.parking_notes!==undefined) patch.parking_notes=String(changes.parking_notes||'').trim();
    if(changes.delivery_time_note!==undefined) patch.delivery_time_note=String(changes.delivery_time_note||'').trim();
    if(changes.fragile_handling_note!==undefined) patch.fragile_handling_note=String(changes.fragile_handling_note||'').trim();
    if(changes.status!==undefined) {
      const st=String(changes.status||'').trim().toUpperCase();
      mnAssert_(['ACTIVE','INACTIVE'].includes(st),'Trạng thái địa chỉ không hợp lệ.');
      patch.status=st;
      if(st==='INACTIVE') patch.is_default=false;
    }
    mnAssert_(Object.keys(patch).length>0,'Không có thông tin địa chỉ cần cập nhật.');
    const updated=MN_DB.updateUnlocked_('CustomerAddresses',addressId,patch,principal.userId,String(reason).trim()).data;
    if(patch.status==='INACTIVE' && addr.is_default===true) {
      const fallback=MN_DB.all('CustomerAddresses').find(row=>
        String(row.customer_id)===String(addr.customer_id) &&
        String(row.address_id)!==String(addressId) &&
        String(row.status)==='ACTIVE'
      );
      if(fallback) {
        MN_DB.updateUnlocked_('CustomerAddresses',fallback.address_id,{is_default:true},principal.userId,'Promote fallback default address');
        MN_DB.updateUnlocked_('Customers',addr.customer_id,{default_address_id:fallback.address_id},principal.userId,'Update fallback default address');
      } else {
        MN_DB.updateUnlocked_('Customers',addr.customer_id,{default_address_id:''},principal.userId,'Clear default address');
      }
    }
    return {success:true,addressId:updated.address_id,customerId:updated.customer_id,status:updated.status};
  });
}

/**
 * Atomic batch creation for tightly linked Customers + Contacts + Addresses + SalesAssignments
 * in a single locked Google Sheets batch write pass.
 */
function mnCrmBulkCreateCustomers_(input, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.CREATE');
  input = input || {};
  const rows = Array.isArray(input.rows) ? input.rows : [];
  mnAssert_(rows.length > 0 && rows.length <= 200, 'Danh sách nhập khách hàng phải từ 1 đến 200 dòng.');
  const skipDuplicates = input.skipDuplicates !== false;
  const defaultType = String(input.default_customer_type || 'RETAIL').trim().toUpperCase();
  const isSalesOnly = principal.userType === 'STAFF' && mnAuthzHasRole_(principal, 'SALES') && !mnAuthzHasPermission_(principal, 'CUSTOMER.ASSIGN_SALES');
  const defaultSalesUserId = isSalesOnly ? principal.userId : String(input.default_sales_user_id || '').trim();
  const allowedTypes = ['AGENT', 'WHOLESALE', 'RETAIL', 'COLLABORATOR', 'HORECA', 'MEMBER'];

  return MN_DB.withLock(() => {
    const now = mnNow_();
    const existingCustomers = MN_DB.all('Customers');
    const existingContacts = MN_DB.all('CustomerContacts');
    const seenPhones = new Set(existingContacts.map(c => mnKvNormalizePhone_(c.phone || '')).filter(Boolean));
    const seenTax = new Set(existingCustomers.map(c => mnKvNormalizeCode_(c.tax_code || '')).filter(Boolean));
    const seenCodes = new Set(existingCustomers.map(c => String(c.customer_code || '').trim().toUpperCase()).filter(Boolean));

    const customers = [];
    const contacts = [];
    const addresses = [];
    const assignments = [];
    const defaultAddressUpdates = [];
    const createdItems = [];
    const skipped = [];

    const validSalesIds = new Set(
      MN_DB.all('Users').filter(u => String(u.status) === 'ACTIVE' && String(u.user_type) === 'STAFF').map(u => String(u.user_id))
    );

    rows.forEach((raw, idx) => {
      const name = String(raw.customer_name || raw.name || '').trim();
      const phone = String(raw.phone || (raw.contact && raw.contact.phone) || raw.recipient_phone || '').trim();
      const cType = String(raw.customer_type || defaultType).trim().toUpperCase();
      if (!name) {
        skipped.push({ row: idx + 1, reason: 'Thiếu tên khách hàng' });
        return;
      }
      mnAssert_(allowedTypes.includes(cType), 'Dòng ' + (idx + 1) + ': nhóm khách không hợp lệ (' + cType + ').');
      const normPhone = mnKvNormalizePhone_(phone);
      const normTax = mnKvNormalizeCode_(raw.tax_code || '');
      if (skipDuplicates && ((normPhone && seenPhones.has(normPhone)) || (normTax && seenTax.has(normTax)))) {
        skipped.push({ row: idx + 1, customerName: name, phone, reason: 'Trùng SĐT hoặc MST đã có' });
        return;
      }

      const customerId = mnId_();
      const customCode = String(raw.customer_code || '').trim().toUpperCase();
      let code = customCode || ('CUS-' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyMMdd') + '-' + customerId.slice(0, 8).toUpperCase());
      mnAssert_(!seenCodes.has(code), 'Dòng ' + (idx + 1) + ': trùng mã khách hàng ' + code);
      seenCodes.add(code);
      if (normPhone) seenPhones.add(normPhone);
      if (normTax) seenTax.add(normTax);

      let addressId = '';
      const addrLine = String(raw.address_line || (raw.address && raw.address.address_line) || '').trim();
      const province = String(raw.province || (raw.address && raw.address.province) || '').trim();
      if (addrLine && province) {
        const recPhone = String(raw.recipient_phone || (raw.address && raw.address.recipient_phone) || phone).trim();
        mnAssert_(!!recPhone, 'Dòng ' + (idx + 1) + ' (' + name + '): địa chỉ giao cần có SĐT nhận hàng.');
        addressId = mnId_();
        addresses.push({
          address_id: addressId,
          customer_id: customerId,
          recipient_name: String(raw.recipient_name || name).trim(),
          recipient_phone: recPhone,
          province: province,
          district: String(raw.district || ''),
          ward: String(raw.ward || ''),
          address_line: addrLine,
          latitude: '',
          longitude: '',
          access_instructions: String(raw.access_instructions || ''),
          truck_access: raw.truck_access === true || String(raw.truck_access).toUpperCase() === 'TRUE' ? true : '',
          parking_notes: String(raw.parking_notes || ''),
          delivery_time_note: String(raw.delivery_time_note || ''),
          fragile_handling_note: String(raw.fragile_handling_note || ''),
          is_default: true,
          status: 'ACTIVE',
          created_at: now,
          created_by: principal.userId,
          updated_at: now,
          updated_by: principal.userId
        });
        defaultAddressUpdates.push({ id: customerId, changes: { default_address_id: addressId } });
      }

      customers.push({
        customer_id: customerId,
        customer_code: code,
        customer_name: name,
        customer_type: cType,
        user_id: '',
        tax_code: String(raw.tax_code || ''),
        company_name: String(raw.company_name || ''),
        default_address_id: '',
        customer_source: principal.userType === 'STAFF' && !isSalesOnly ? 'IMPORT' : 'SALES',
        tier_code: '',
        tier_approved_at: '',
        total_eligible_purchase: 0,
        status: 'ACTIVE',
        notes: String(raw.notes || ''),
        created_at: now,
        created_by: principal.userId,
        updated_at: now,
        updated_by: principal.userId
      });

      if (phone) {
        contacts.push({
          contact_id: mnId_(),
          customer_id: customerId,
          contact_name: String(raw.contact_name || name).trim(),
          phone: phone,
          email: String(raw.email || (raw.contact && raw.contact.email) || '').trim(),
          contact_role: String(raw.contact_role || ''),
          is_primary: true,
          verified_at: '',
          status: 'ACTIVE',
          created_at: now,
          created_by: principal.userId,
          updated_at: now,
          updated_by: principal.userId
        });
      }

      const targetSales = isSalesOnly ? principal.userId : String(raw.sales_user_id || raw.salesUserId || defaultSalesUserId || '').trim();
      if (targetSales) {
        if (!isSalesOnly && targetSales !== principal.userId) {
          mnAuthzRequirePermission_(principal, 'CUSTOMER.ASSIGN_SALES');
        }
        mnAssert_(validSalesIds.has(targetSales), 'Dòng ' + (idx + 1) + ': nhân viên Sales phụ trách không tồn tại hoặc đã khóa.');
        assignments.push({
          assignment_id: mnId_(),
          customer_id: customerId,
          sales_user_id: targetSales,
          assigned_at: now,
          assigned_by: principal.userId,
          ended_at: '',
          ended_by: '',
          reason: 'Bulk customer import assignment',
          is_current: true
        });
      }

      createdItems.push({ customerId, customerCode: code, customerName: name, addressId });
    });

    if (customers.length) MN_DB.batchInsertUnlocked_('Customers', customers, principal.userId);
    if (contacts.length) MN_DB.batchInsertUnlocked_('CustomerContacts', contacts, principal.userId);
    if (addresses.length) MN_DB.batchInsertUnlocked_('CustomerAddresses', addresses, principal.userId);
    if (assignments.length) MN_DB.batchInsertUnlocked_('SalesAssignments', assignments, principal.userId);
    if (defaultAddressUpdates.length) MN_DB.batchUpdateUnlocked_('Customers', defaultAddressUpdates, principal.userId, 'Set default customer addresses');

    return {
      success: true,
      created: createdItems.length,
      skippedCount: skipped.length,
      skipped: skipped,
      items: createdItems
    };
  });
}

function mnCrmSaveTierRule_(input, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.UPDATE');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được cấu hình quy tắc hạng khách hàng.');
  input = input || {};
  const tierCode = mnCatalogText_(input.tier_code || input.tierCode, 'mã hạng').toUpperCase();
  const tierName = mnCatalogText_(input.tier_name || input.tierName, 'tên hạng');
  const minPurchase = Number(input.min_purchase_amount != null ? input.min_purchase_amount : input.minPurchaseAmount);
  mnAssert_(Number.isFinite(minPurchase) && minPurchase >= 0, 'Doanh số tối thiểu phải là số không âm.');
  const evalPeriod = mnCatalogText_(input.evaluation_period || input.evaluationPeriod || 'YEARLY', 'kỳ xét hạng').toUpperCase();
  const status = String(input.status || 'ACTIVE').trim().toUpperCase();
  mnAssert_(['ACTIVE', 'INACTIVE'].includes(status), 'Trạng thái quy tắc hạng phải là ACTIVE hoặc INACTIVE.');
  const validFrom = String(input.valid_from || input.validFrom || mnNow_()).trim();
  const validTo = String(input.valid_to || input.validTo || '').trim();
  const benefitsJson = typeof input.benefits_json === 'string' && input.benefits_json.trim()
    ? input.benefits_json.trim() : JSON.stringify(input.benefits || {});

  return MN_DB.withLock(() => {
    const now = mnNow_();
    const ruleId = String(input.tier_rule_id || input.tierRuleId || '').trim();
    const existing = ruleId
      ? MN_DB.byId('CustomerTierRules', ruleId)
      : MN_DB.all('CustomerTierRules').find(r => String(r.tier_code).toUpperCase() === tierCode);
    if (existing) {
      const updated = MN_DB.updateUnlocked_('CustomerTierRules', existing.tier_rule_id, {
        tier_code: tierCode, tier_name: tierName, min_purchase_amount: minPurchase,
        evaluation_period: evalPeriod, benefits_json: benefitsJson,
        valid_from: existing.valid_from || validFrom, valid_to: validTo,
        status: status, updated_at: now, updated_by: principal.userId
      }, principal.userId, String(input.reason || 'Cập nhật quy tắc hạng khách hàng')).data;
      return { success: true, tierRuleId: updated.tier_rule_id, tierCode: updated.tier_code, status: updated.status };
    }
    const created = MN_DB.insertUnlocked_('CustomerTierRules', {
      tier_rule_id: mnId_(), tier_code: tierCode, tier_name: tierName,
      min_purchase_amount: minPurchase, evaluation_period: evalPeriod,
      benefits_json: benefitsJson, retention_rules_json: '{}', downgrade_rules_json: '{}',
      valid_from: validFrom, valid_to: validTo, status: status,
      created_at: now, created_by: principal.userId, updated_at: now, updated_by: principal.userId
    }, principal.userId).data;
    return { success: true, tierRuleId: created.tier_rule_id, tierCode: created.tier_code, status: created.status };
  });
}

/* ================= SOURCE: gas/db/services/19_AuthorizationSeed.gs ================= */

/**
 * Idempotent role/permission catalogue seed for Backend 2.
 *
 * This seeds role definitions, permission definitions and the reviewed
 * baseline role-to-permission grants. It DOES NOT assign any user to a role.
 * In particular, it never grants ADMIN to the first user automatically.
 *
 * Run only in the isolated TEST workbook first. Existing revoked grants are
 * intentionally preserved and are not silently re-enabled by this seed.
 */

const MN_AUTHZ_SEED = Object.freeze({
  roles: [
    {code:'ADMIN',name:'Quản trị hệ thống',description:'Toàn quyền trong phạm vi MN_PPTANSAIGON'},
    {code:'SALES',name:'Kinh doanh',description:'Khách hàng được phân công và đơn hàng liên quan'},
    {code:'WAREHOUSE_DISPATCH',name:'Kho / Điều phối',description:'Nhập kho, tồn, phân bổ và điều phối giao hàng'},
    {code:'DRIVER',name:'Tài xế',description:'Chuyến giao được phân công và bằng chứng giao hàng'},
    {code:'ACCOUNTANT',name:'Kế toán',description:'Thu tiền, phân bổ thanh toán, công nợ và VAT'},
    {code:'CUSTOMER',name:'Khách hàng',description:'Hồ sơ, đơn hàng và quyền lợi của chính khách hàng'}
  ],
  permissions: [
    'USER.READ','USER.CREATE','USER.UPDATE','USER.DISABLE',
    'WAREHOUSE.READ','WAREHOUSE.MANAGE',
    'ROLE.READ','ROLE.MANAGE','PERMISSION.READ','PERMISSION.MANAGE',
    'SYSTEM_SETTING.READ','SYSTEM_SETTING.MANAGE','AUDIT.READ',
    'CUSTOMER.READ','CUSTOMER.CREATE','CUSTOMER.UPDATE','CUSTOMER.ASSIGN_SALES',
    'CUSTOMER.EXPORT','CUSTOMER_LINK.REVIEW','CUSTOMER_ADDRESS.MANAGE',
    'PRODUCT.READ','PRODUCT.MANAGE','PRICE.READ','PRICE.MANAGE',
    'TAX_RULE.READ','TAX_RULE.MANAGE','DELIVERY_FEE.READ','DELIVERY_FEE.MANAGE',
    'ORDER.READ','ORDER.CREATE','ORDER.UPDATE_DRAFT','ORDER.CONFIRM','ORDER.CANCEL',
    'ORDER.PRICE_OVERRIDE','ORDER.DISCOUNT_OVERRIDE','ORDER.INTERNAL_NOTE',
    'KV_IMPORT.STAGE','KV_IMPORT.AUDIT','KV_IMPORT.COMMIT','KV_SOURCE.READ',
    'KV_CUSTOMER_LINK.REVIEW',
    'INVENTORY.READ','STOCK_RECEIPT.CREATE','STOCK_RECEIPT.CONFIRM',
    'STOCK_ADJUSTMENT.REQUEST','STOCK_ADJUSTMENT.APPROVE',
    'ALLOCATION.CREATE','ALLOCATION.RELEASE','ALLOCATION.READ',
    'SHIPMENT.READ','SHIPMENT.PLAN','SHIPMENT.ASSIGN_DRIVER','SHIPMENT.DISPATCH',
    'SHIPMENT.UPDATE_DELIVERY','DELIVERY_PROOF.CREATE','DRIVER_GPS.WRITE_ASSIGNED',
    'RECEIPT.READ','RECEIPT.CREATE','RECEIPT.CONFIRM','PAYMENT.ALLOCATE',
    'PAYMENT.REVERSE','CUSTOMER_LEDGER.READ','SUPPLIER_LEDGER.READ','SUPPLIER_LEDGER.POST',
    'VAT_REQUEST.CREATE','VAT_REQUEST.REVIEW','EINVOICE.UPDATE',
    'LOYALTY.READ_OWN','LOYALTY.ADJUST','LOYALTY.REDEEM',
    'PROMOTION.READ','PROMOTION.MANAGE','PROMOTION.DISPATCH',
    'REPORT.SALES.READ','REPORT.INVENTORY.READ','REPORT.FINANCE.READ','REPORT.KPI.READ'
  ],
  grants: {
    ADMIN: '*',
    SALES: [
      'CUSTOMER.READ','CUSTOMER.CREATE','CUSTOMER.UPDATE','CUSTOMER_ADDRESS.MANAGE',
      'PRODUCT.READ','PRICE.READ','ORDER.READ','ORDER.CREATE','ORDER.UPDATE_DRAFT',
      'ORDER.CONFIRM','ORDER.CANCEL','ORDER.INTERNAL_NOTE','INVENTORY.READ','WAREHOUSE.READ',
      'ALLOCATION.READ','SHIPMENT.READ','VAT_REQUEST.CREATE','PROMOTION.READ',
      'REPORT.SALES.READ','REPORT.KPI.READ'
    ],
    WAREHOUSE_DISPATCH: [
      'PRODUCT.READ','INVENTORY.READ','WAREHOUSE.READ','STOCK_RECEIPT.CREATE','STOCK_RECEIPT.CONFIRM',
      'STOCK_ADJUSTMENT.REQUEST','ALLOCATION.CREATE','ALLOCATION.RELEASE',
      'ALLOCATION.READ','SHIPMENT.READ','SHIPMENT.PLAN','SHIPMENT.ASSIGN_DRIVER',
      'SHIPMENT.DISPATCH','SHIPMENT.UPDATE_DELIVERY','DELIVERY_PROOF.CREATE',
      'REPORT.INVENTORY.READ','REPORT.KPI.READ'
    ],
    DRIVER: [
      'SHIPMENT.READ','SHIPMENT.UPDATE_DELIVERY','DELIVERY_PROOF.CREATE',
      'DRIVER_GPS.WRITE_ASSIGNED'
    ],
    ACCOUNTANT: [
      'CUSTOMER.READ','PRODUCT.READ','PRICE.READ','RECEIPT.READ','RECEIPT.CREATE',
      'RECEIPT.CONFIRM','PAYMENT.ALLOCATE','PAYMENT.REVERSE',
      'CUSTOMER_LEDGER.READ','SUPPLIER_LEDGER.READ','SUPPLIER_LEDGER.POST','VAT_REQUEST.REVIEW',
      'EINVOICE.UPDATE','REPORT.FINANCE.READ','REPORT.KPI.READ'
    ],
    CUSTOMER: [
      'PRODUCT.READ','PRICE.READ','ORDER.READ','ORDER.CREATE',
      'LOYALTY.READ_OWN','LOYALTY.REDEEM','VAT_REQUEST.CREATE'
    ]
  }
});

function mnAuthzBatchAppend_(table, rows) {
  if (!rows || !rows.length) return 0;
  const d = MN_SCHEMA.table(table);
  const cols = d.columns.map(c => c.name);
  const headers = MN_DB.headers(table);
  mnAssert_(headers.length === cols.length && headers.every((h, i) => h === cols[i]),
    'Header không khớp schema tại ' + table + '. Cần migration, không tự ghi lệch cột.', 'INTERNAL_ERROR');

  rows.forEach(row => MN_DB.normalizeTextColumns_(table, row));
  const sh = MN_DB.sheet(table);
  const startRow = sh.getLastRow() + 1;
  const neededLastRow = startRow + rows.length - 1;
  if (neededLastRow > sh.getMaxRows()) {
    sh.insertRowsAfter(sh.getMaxRows(), neededLastRow - sh.getMaxRows());
  }

  const isText = col => ['ID', 'TEXT', 'URL', 'JSON'].includes(col.type);
  let start = 0;
  while (start < d.columns.length) {
    if (!isText(d.columns[start])) { start++; continue; }
    let end = start + 1;
    while (end < d.columns.length && isText(d.columns[end])) end++;
    sh.getRange(startRow, start + 1, rows.length, end - start).setNumberFormat('@');
    start = end;
  }

  const matrix = rows.map(row => headers.map(h => row[h] === undefined ? '' : row[h]));
  sh.getRange(startRow, 1, rows.length, headers.length).setValues(matrix);
  MN_DB.clearCache(table);
  return rows.length;
}

function mnSeedAuthorizationCatalog_(actorUserId) {
  const startedAt = Date.now();
  mnRegisterAllSchemas();
  return MN_DB.withLock(() => {
    if (actorUserId) {
      const actor = MN_DB.byId('Users', actorUserId);
      mnAssert_(actor && String(actor.status) === 'ACTIVE',
        'Người thực hiện seed không phải tài khoản đang hoạt động.');
    }

    const now = mnNow_();
    const roleRows = MN_DB.all('Roles');
    const roleByCode = {};
    roleRows.forEach(item => { roleByCode[String(item.role_code)] = item; });

    const rolesToInsert = [];
    MN_AUTHZ_SEED.roles.forEach(def => {
      let row = roleByCode[def.code];
      if (!row) {
        row = {
          role_id:mnId_(),role_code:def.code,role_name:def.name,
          description:def.description,is_system_role:true,status:'ACTIVE',
          created_at:now,created_by:actorUserId || '',
          updated_at:now,updated_by:actorUserId || ''
        };
        rolesToInsert.push(row);
        roleByCode[def.code] = row;
      }
      mnAssert_(String(row.status) === 'ACTIVE',
        'Role đã tồn tại nhưng đang INACTIVE: ' + def.code);
    });
    mnAuthzBatchAppend_('Roles', rolesToInsert);

    const permissionRows = MN_DB.all('Permissions');
    const permissionByCode = {};
    permissionRows.forEach(item => { permissionByCode[String(item.permission_code)] = item; });

    const permissionsToInsert = [];
    MN_AUTHZ_SEED.permissions.forEach(code => {
      let row = permissionByCode[code];
      if (!row) {
        const split = code.split('.');
        row = {
          permission_id:mnId_(),permission_code:code,
          module_code:split[0],action_code:split.slice(1).join('.'),
          description:'Permission: ' + code,status:'ACTIVE',
          created_at:now,created_by:actorUserId || '',
          updated_at:now,updated_by:actorUserId || ''
        };
        permissionsToInsert.push(row);
        permissionByCode[code] = row;
      }
      mnAssert_(String(row.status) === 'ACTIVE',
        'Permission đã tồn tại nhưng đang INACTIVE: ' + code);
    });
    mnAuthzBatchAppend_('Permissions', permissionsToInsert);

    const existingGrants = MN_DB.all('RolePermissions');
    const grantKeySet = {};
    existingGrants.forEach(item => {
      grantKeySet[String(item.role_id) + '::' + String(item.permission_id)] = true;
    });

    const grantsToInsert = [];
    let grantsPreserved = 0;
    Object.keys(MN_AUTHZ_SEED.grants).forEach(roleCode => {
      const role = roleByCode[roleCode];
      const codes = MN_AUTHZ_SEED.grants[roleCode] === '*'
        ? MN_AUTHZ_SEED.permissions
        : MN_AUTHZ_SEED.grants[roleCode];

      codes.forEach(permissionCode => {
        const permission = permissionByCode[permissionCode];
        const key = String(role.role_id) + '::' + String(permission.permission_id);
        if (grantKeySet[key]) {
          // Preserve revoked grants; never silently restore an explicit revocation.
          grantsPreserved++;
          return;
        }
        grantKeySet[key] = true;
        grantsToInsert.push({
          role_permission_id:mnId_(),role_id:role.role_id,
          permission_id:permission.permission_id,granted_at:now,
          granted_by:actorUserId || '',status:'ACTIVE'
        });
      });
    });
    const grantsCreated = mnAuthzBatchAppend_('RolePermissions', grantsToInsert);

    if (rolesToInsert.length || permissionsToInsert.length || grantsCreated) {
      if (typeof mnAuthzInvalidateCatalogCache_ === 'function') {
        mnAuthzInvalidateCatalogCache_();
      }
      MN_DB.audit_(actorUserId || null, 'RolePermissions', 'AUTHZ_CATALOG_SEED', 'SEED', null, {
        rolesCreated: rolesToInsert.length,
        permissionsCreated: permissionsToInsert.length,
        grantsCreated: grantsCreated
      });
    }
    SpreadsheetApp.flush();

    return {
      success:true,
      roles:MN_AUTHZ_SEED.roles.length,
      permissions:MN_AUTHZ_SEED.permissions.length,
      rolesCreated:rolesToInsert.length,
      permissionsCreated:permissionsToInsert.length,
      grantsCreated:grantsCreated,
      existingOrRevokedGrantsPreserved:grantsPreserved,
      usersAssigned:0,
      elapsedMs:Date.now() - startedAt
    };
  });
}

/* ================= SOURCE: gas/db/services/20_CatalogPricingService.gs ================= */

/**
 * MN_PPTANSAIGON – Catalog, Pricing, VAT and Delivery Fee domain service.
 * Backend 2 only. All reads/writes go through MN_DB.
 *
 * Money is integer VND. tax_rate is expressed in percentage points:
 * 8 means 8%, 0 means exempt. This convention is explicit in quote snapshots.
 * Delivery surcharge_json is not interpreted until its schema is formally defined.
 */

function mnCatalogRequire_(principal, permission) {
  mnAuthzRequirePermission_(principal, permission);
  return principal;
}

function mnCatalogRequireAny_(principal, permissions) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(permissions.some(code=>mnAuthzHasPermission_(principal,code)),
    'Bạn không có quyền thực hiện thao tác này.');
  return principal;
}

function mnCatalogText_(value, label) {
  const out = String(value == null ? '' : value).trim();
  mnAssert_(out, 'Thiếu ' + label + '.');
  return out;
}

function mnCatalogMoney_(value, label, allowZero) {
  mnAssert_(value !== '' && value !== null && value !== undefined, label + ' không được để trống.');
  const n = Number(value);
  mnAssert_(Number.isFinite(n) && Number.isInteger(n) &&
    (allowZero ? n >= 0 : n > 0), label + ' phải là số nguyên VND hợp lệ.');
  return n;
}

function mnCatalogDateMs_(value, fallback) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = typeof value === 'number'
    ? value
    : (value instanceof Date ? value.getTime() : Date.parse(value));
  mnAssert_(Number.isFinite(n), 'Ngày hiệu lực không hợp lệ.');
  return n;
}

function mnCatalogActive_(row) {
  return !!row && String(row.status) === 'ACTIVE';
}

function mnCatalogJson_(value, label) {
  if (value === '' || value === null || value === undefined) return '';
  if (typeof value === 'string') {
    JSON.parse(value);
    return value;
  }
  mnAssert_(typeof value === 'object', label + ' phải là JSON.');
  return JSON.stringify(value);
}

function mnCatalogEffective_(from, to, at) {
  const t = mnCatalogDateMs_(at, Date.now());
  return mnCatalogDateMs_(from, -Infinity) <= t &&
    t <= mnCatalogDateMs_(to, Infinity);
}

function mnCatalogRangeOverlap_(a1, a2, b1, b2) {
  return mnCatalogDateMs_(a1, -Infinity) <= mnCatalogDateMs_(b2, Infinity) &&
    mnCatalogDateMs_(b1, -Infinity) <= mnCatalogDateMs_(a2, Infinity);
}

function mnCatalogQuantityOverlap_(a, b) {
  const amin = a.min_quantity === '' || a.min_quantity == null ? -Infinity : Number(a.min_quantity);
  const amax = a.max_quantity === '' || a.max_quantity == null ? Infinity : Number(a.max_quantity);
  const bmin = b.min_quantity === '' || b.min_quantity == null ? -Infinity : Number(b.min_quantity);
  const bmax = b.max_quantity === '' || b.max_quantity == null ? Infinity : Number(b.max_quantity);
  return amin <= bmax && bmin <= amax;
}


function mnCatalogResolveCustomer_(input, principal) {
  input=input||{};
  let customerId=String(input.customer_id||'');
  if (principal.userType==='CUSTOMER') {
    mnAssert_(!customerId || customerId===String(principal.customerId),
      'Không được báo giá cho hồ sơ khách hàng khác.');
    customerId=String(principal.customerId);
  }
  mnAssert_(customerId,'Thiếu customer_id để xác định chính sách giá/VAT.');
  mnAuthzRequireCustomerScope_(principal,customerId);
  const customer=MN_DB.byId('Customers',customerId);
  mnAssert_(customer && String(customer.status)==='ACTIVE','Hồ sơ khách hàng không hoạt động.');
  return customer;
}

function mnCatalogNormalizeZonePart_(value) {
  return String(value||'').trim().toLocaleUpperCase('vi');
}

function mnCatalogNormalizeProvinceCanon_(value) {
  const s = String(value || '').trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
    .replace(/^(THANH PHO|TINH|TP)\s+/, '').trim();
  if (!s || s === 'HCM' || s === 'TP HCM' || s === 'TPHCM' || s === 'HO CHI MINH' || s === 'SAI GON' || s === 'SAIGON') {
    return s ? 'HCM' : '';
  }
  if (s === 'HN' || s === 'HA NOI' || s === 'HANOI') return 'HA NOI';
  if (s === 'DN' || s === 'DA NANG') return 'DA NANG';
  if (s === 'HP' || s === 'HAI PHONG') return 'HAI PHONG';
  if (s === 'CT' || s === 'CAN THO') return 'CAN THO';
  return s;
}

function mnCatalogProvinceMatches_(ruleProv, addrProv) {
  const r = mnCatalogNormalizeZonePart_(ruleProv);
  const a = mnCatalogNormalizeZonePart_(addrProv);
  if (!r || !a) return false;
  if (r === a) return true;
  return mnCatalogNormalizeProvinceCanon_(r) === mnCatalogNormalizeProvinceCanon_(a);
}

/**
 * Admin-maintained delivery-zone mapping.
 * Input: [{province, district?, ward?, zone_code}].
 * More-specific address rules win; equal-specificity conflicts are rejected.
 */
function mnCatalogSetDeliveryZoneMap_(rules, principal) {
  mnCatalogRequire_(principal,'DELIVERY_FEE.MANAGE');
  mnAssert_(Array.isArray(rules) && rules.length>0,'Danh sách vùng giao hàng không hợp lệ.');
  const normalized=rules.map((rule,index)=>{
    const province=mnCatalogText_(rule.province,'tỉnh/thành tại dòng '+(index+1));
    const zoneCode=mnCatalogText_(rule.zone_code,'mã vùng tại dòng '+(index+1)).toUpperCase();
    return {
      province:mnCatalogNormalizeZonePart_(province),
      district:mnCatalogNormalizeZonePart_(rule.district),
      ward:mnCatalogNormalizeZonePart_(rule.ward),
      zone_code:zoneCode
    };
  });
  const keys=new Set();
  normalized.forEach(rule=>{
    const key=[rule.province,rule.district,rule.ward].join('|');
    mnAssert_(!keys.has(key),'Bản đồ vùng giao có địa chỉ trùng: '+key);
    keys.add(key);
  });
  const existing=MN_DB.all('SystemSettings').find(row=>row.setting_key==='DELIVERY_ZONE_MAP');
  const value=JSON.stringify({version:1,rules:normalized});
  if (existing) {
    return MN_DB.update('SystemSettings',existing.setting_id,{
      setting_value:value,setting_group:'DELIVERY',
      description:'Bản đồ địa chỉ sang vùng phí giao hàng',
      version:Number(existing.version||0)+1,updated_by:principal.userId
    },principal.userId,'Update delivery zone map');
  }
  return MN_DB.insert('SystemSettings',{
    setting_id:mnId_(),setting_key:'DELIVERY_ZONE_MAP',setting_value:value,
    setting_group:'DELIVERY',description:'Bản đồ địa chỉ sang vùng phí giao hàng',
    updated_by:principal.userId,updated_at:mnNow_(),version:1
  },principal.userId);
}

function mnCatalogResolveDeliveryZone_(address) {
  const setting=MN_DB.all('SystemSettings').find(row=>row.setting_key==='DELIVERY_ZONE_MAP');
  if (!setting) return '';
  const config=JSON.parse(setting.setting_value);
  const province=mnCatalogNormalizeZonePart_(address.province);
  const district=mnCatalogNormalizeZonePart_(address.district);
  const ward=mnCatalogNormalizeZonePart_(address.ward);
  const matches=(config.rules||[]).filter(rule=>
    mnCatalogProvinceMatches_(rule.province, province) &&
    (!rule.district || rule.district===district) &&
    (!rule.ward || rule.ward===ward)
  );
  if (!matches.length) return '';
  matches.sort((a,b)=>
    Number(!!b.ward)-Number(!!a.ward) ||
    Number(!!b.district)-Number(!!a.district)
  );
  const best=matches[0];
  const specificity=Number(!!best.ward)+Number(!!best.district);
  const tied=matches.filter(rule=>
    Number(!!rule.ward)+Number(!!rule.district)===specificity
  );
  mnAssert_(new Set(tied.map(rule=>rule.zone_code)).size===1,
    'Bản đồ vùng giao có quy tắc đồng hạng xung đột; Admin cần rà soát.');
  return best.zone_code;
}

function mnCatalogNormalizeMediaUrl_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return typeof mnMediaNormalizeUrl_ === 'function' ? mnMediaNormalizeUrl_(s) : s;
}

function mnCatalogNormalizeGalleryJson_(raw) {
  const valid = mnCatalogJson_(raw, 'Thư viện ảnh');
  if (!valid) return '';
  try {
    const arr = JSON.parse(valid);
    if (Array.isArray(arr)) {
      return JSON.stringify(arr.map(item => {
        if (typeof item === 'string') return mnCatalogNormalizeMediaUrl_(item);
        if (item && typeof item === 'object' && item.url) {
          return Object.assign({}, item, { url: mnCatalogNormalizeMediaUrl_(item.url) });
        }
        return item;
      }));
    }
  } catch (_) {}
  return valid;
}

function mnCatalogCreateCategory_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  input = input || {};
  const code = mnCatalogText_(input.category_code, 'mã danh mục').toUpperCase();
  const name = mnCatalogText_(input.category_name, 'tên danh mục');
  if (input.parent_category_id) {
    const parent = MN_DB.byId('Categories', input.parent_category_id);
    mnAssert_(mnCatalogActive_(parent), 'Danh mục cha không tồn tại hoặc không hoạt động.');
  }
  return MN_DB.insert('Categories', {
    category_id:mnId_(),category_code:code,category_name:name,
    parent_category_id:input.parent_category_id || '',
    description:String(input.description || ''),sort_order:Number.isInteger(Number(input.sort_order)) ? Number(input.sort_order) : 0,
    image_url:mnCatalogNormalizeMediaUrl_(input.image_url || ''),status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreateUnit_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  input = input || {};
  return MN_DB.insert('Units', {
    unit_id:mnId_(),unit_code:mnCatalogText_(input.unit_code, 'mã đơn vị').toUpperCase(),
    unit_name:mnCatalogText_(input.unit_name, 'tên đơn vị'),
    description:String(input.description || ''),status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreateProduct_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  input = input || {};
  const category = MN_DB.byId('Categories', mnCatalogText_(input.category_id, 'danh mục'));
  const unit = MN_DB.byId('Units', mnCatalogText_(input.unit_id, 'đơn vị tính'));
  mnAssert_(mnCatalogActive_(category), 'Danh mục không hoạt động.');
  mnAssert_(mnCatalogActive_(unit), 'Đơn vị tính không hoạt động.');
  const row = {
    product_id:mnId_(),sku:mnCatalogText_(input.sku, 'SKU').toUpperCase(),
    barcode:String(input.barcode || ''),product_name:mnCatalogText_(input.product_name, 'tên sản phẩm'),
    category_id:category.category_id,unit_id:unit.unit_id,
    brand:String(input.brand || ''),material:String(input.material || ''),
    volume_ml:input.volume_ml === '' || input.volume_ml == null ? '' : Number(input.volume_ml),
    length_mm:input.length_mm === '' || input.length_mm == null ? '' : Number(input.length_mm),
    width_mm:input.width_mm === '' || input.width_mm == null ? '' : Number(input.width_mm),
    height_mm:input.height_mm === '' || input.height_mm == null ? '' : Number(input.height_mm),
    weight_gram:input.weight_gram === '' || input.weight_gram == null ? '' : Number(input.weight_gram),
    carton_quantity:input.carton_quantity === '' || input.carton_quantity == null ? '' : Number(input.carton_quantity),
    carton_weight_kg:input.carton_weight_kg === '' || input.carton_weight_kg == null ? '' : Number(input.carton_weight_kg),
    description:String(input.description || ''),
    specifications_json:mnCatalogJson_(input.specifications_json, 'Thông số sản phẩm'),
    main_image_url:mnCatalogNormalizeMediaUrl_(input.main_image_url || ''),
    gallery_json:mnCatalogNormalizeGalleryJson_(input.gallery_json),
    is_featured:input.is_featured === true,status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  };
  ['volume_ml','length_mm','width_mm','height_mm','weight_gram','carton_quantity','carton_weight_kg'].forEach(k=>{
    if (row[k] !== '') mnAssert_(Number.isFinite(row[k]) && row[k] >= 0, k + ' không hợp lệ.');
  });
  return MN_DB.insert('Products', row, principal.userId);
}

function mnCatalogCreatePriceList_(input, principal) {
  mnCatalogRequire_(principal, 'PRICE.MANAGE');
  input = input || {};
  if (input.customer_type) mnAssert_(['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER'].includes(String(input.customer_type)),
    'Nhóm khách hàng của bảng giá không hợp lệ.');
  const currency=String(input.currency||'VND').toUpperCase();
  mnAssert_(currency==='VND','Giai đoạn hiện tại chỉ hỗ trợ bảng giá VND.');
  const from = mnCatalogText_(input.valid_from, 'ngày bắt đầu bảng giá');
  mnCatalogDateMs_(from, null);
  if (input.valid_to) mnAssert_(mnCatalogDateMs_(input.valid_to, null) >= mnCatalogDateMs_(from, null),
    'Ngày kết thúc bảng giá phải sau ngày bắt đầu.');
  return MN_DB.insert('PriceLists', {
    price_list_id:mnId_(),price_list_code:mnCatalogText_(input.price_list_code, 'mã bảng giá').toUpperCase(),
    price_list_name:mnCatalogText_(input.price_list_name, 'tên bảng giá'),
    customer_type:String(input.customer_type || ''),currency:currency,
    valid_from:from,valid_to:input.valid_to || '',
    priority:Number.isInteger(Number(input.priority)) ? Number(input.priority) : 0,
    status:'ACTIVE',created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreatePriceListItem_(input, principal) {
  mnCatalogRequire_(principal, 'PRICE.MANAGE');
  input = input || {};
  const list = MN_DB.byId('PriceLists', mnCatalogText_(input.price_list_id, 'bảng giá'));
  const product = MN_DB.byId('Products', mnCatalogText_(input.product_id, 'sản phẩm'));
  const unit = MN_DB.byId('Units', mnCatalogText_(input.unit_id, 'đơn vị'));
  mnAssert_(mnCatalogActive_(list), 'Bảng giá không hoạt động.');
  mnAssert_(mnCatalogActive_(product), 'Sản phẩm không hoạt động.');
  mnAssert_(mnCatalogActive_(unit), 'Đơn vị không hoạt động.');
  const min = input.min_quantity === '' || input.min_quantity == null ? '' : Number(input.min_quantity);
  const max = input.max_quantity === '' || input.max_quantity == null ? '' : Number(input.max_quantity);
  if (min !== '') mnAssert_(Number.isFinite(min) && min > 0, 'Số lượng tối thiểu phải lớn hơn 0.');
  if (max !== '') mnAssert_(Number.isFinite(max) && max > 0, 'Số lượng tối đa phải lớn hơn 0.');
  if (min !== '' && max !== '') mnAssert_(min <= max, 'Số lượng tối thiểu không được lớn hơn tối đa.');
  const from = input.valid_from || list.valid_from;
  const to = input.valid_to || list.valid_to || '';
  mnAssert_(mnCatalogDateMs_(from, null) >= mnCatalogDateMs_(list.valid_from, null),
    'Ngày hiệu lực chi tiết giá không được trước bảng giá.');
  if (list.valid_to && to) mnAssert_(mnCatalogDateMs_(to, null) <= mnCatalogDateMs_(list.valid_to, null),
    'Ngày kết thúc chi tiết giá vượt thời hạn bảng giá.');
  const candidate = {min_quantity:min,max_quantity:max,valid_from:from,valid_to:to};
  const conflicts = MN_DB.all('PriceListItems').filter(old =>
    String(old.price_list_id) === String(list.price_list_id) &&
    String(old.product_id) === String(product.product_id) &&
    String(old.unit_id) === String(unit.unit_id) &&
    String(old.status) === 'ACTIVE' &&
    mnCatalogQuantityOverlap_(old,candidate) &&
    mnCatalogRangeOverlap_(old.valid_from || list.valid_from,old.valid_to || list.valid_to,
      candidate.valid_from,candidate.valid_to)
  );
  mnAssert_(!conflicts.length, 'Khoảng số lượng/thời gian bị chồng lấn với một mức giá đang hoạt động.');
  return MN_DB.insert('PriceListItems', {
    price_item_id:mnId_(),price_list_id:list.price_list_id,
    product_id:product.product_id,unit_id:unit.unit_id,
    unit_price:mnCatalogMoney_(input.unit_price,'Đơn giá',true),
    min_quantity:min,max_quantity:max,valid_from:from,valid_to:to,
    status:'ACTIVE',created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreateTaxRule_(input, principal) {
  mnCatalogRequire_(principal, 'TAX_RULE.MANAGE');
  input = input || {};
  mnAssert_(input.customer_type || input.product_id,
    'Quy tắc VAT phải có customer_type hoặc product_id.');
  if (input.customer_type) mnAssert_(['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER'].includes(String(input.customer_type)),
    'Nhóm khách hàng của quy tắc VAT không hợp lệ.');
  if (input.product_id) {
    const product = MN_DB.byId('Products', input.product_id);
    mnAssert_(mnCatalogActive_(product), 'Sản phẩm áp dụng VAT không hoạt động.');
  }
  mnAssert_(input.tax_rate !== '' && input.tax_rate !== null && input.tax_rate !== undefined,
    'Phải cấu hình thuế suất VAT.');
  const rate = Number(input.tax_rate);
  mnAssert_(Number.isFinite(rate) && rate >= 0 && rate <= 100,
    'tax_rate phải từ 0 đến 100 (đơn vị phần trăm).');
  const from = mnCatalogText_(input.valid_from, 'ngày bắt đầu VAT');
  mnCatalogDateMs_(from, null);
  if (input.valid_to) mnAssert_(mnCatalogDateMs_(input.valid_to,null) >= mnCatalogDateMs_(from,null),
    'Ngày kết thúc VAT phải sau ngày bắt đầu.');
  return MN_DB.insert('TaxRules', {
    tax_rule_id:mnId_(),rule_name:mnCatalogText_(input.rule_name,'tên quy tắc VAT'),
    customer_type:String(input.customer_type || ''),product_id:input.product_id || '',
    tax_rate:rate,tax_included:input.tax_included === true,
    priority:Number.isInteger(Number(input.priority)) ? Number(input.priority) : 0,
    valid_from:from,valid_to:input.valid_to || '',status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreateDeliveryFeeRule_(input, principal) {
  mnCatalogRequire_(principal, 'DELIVERY_FEE.MANAGE');
  input = input || {};
  const from = mnCatalogText_(input.valid_from, 'ngày bắt đầu phí giao');
  mnCatalogDateMs_(from,null);
  if (input.valid_to) mnAssert_(mnCatalogDateMs_(input.valid_to,null) >= mnCatalogDateMs_(from,null),
    'Ngày kết thúc phí giao phải sau ngày bắt đầu.');
  const minDistance = input.min_distance_km === '' || input.min_distance_km == null ? '' : Number(input.min_distance_km);
  const maxDistance = input.max_distance_km === '' || input.max_distance_km == null ? '' : Number(input.max_distance_km);
  if (minDistance !== '') mnAssert_(Number.isFinite(minDistance) && minDistance >= 0,'Khoảng cách tối thiểu không hợp lệ.');
  if (maxDistance !== '') mnAssert_(Number.isFinite(maxDistance) && maxDistance >= 0,'Khoảng cách tối đa không hợp lệ.');
  if (minDistance !== '' && maxDistance !== '') mnAssert_(minDistance <= maxDistance,'Khoảng cách tối thiểu vượt tối đa.');
  const feePerKm = input.fee_per_km === '' || input.fee_per_km == null ? '' : mnCatalogMoney_(input.fee_per_km,'Phí mỗi km',true);
  const minFee = input.min_fee === '' || input.min_fee == null ? '' : mnCatalogMoney_(input.min_fee,'Phí tối thiểu',true);
  const freeThreshold = input.free_shipping_threshold === '' || input.free_shipping_threshold == null
    ? '' : mnCatalogMoney_(input.free_shipping_threshold,'Ngưỡng miễn phí giao',true);
  const surcharge = mnCatalogJson_(input.surcharge_json,'Phụ phí');
  mnAssert_(!surcharge, 'Chưa thể tạo quy tắc có surcharge_json: cần chốt cấu trúc phụ phí trước khi tính.');
  return MN_DB.insert('DeliveryFeeRules', {
    fee_rule_id:mnId_(),rule_name:mnCatalogText_(input.rule_name,'tên quy tắc phí giao'),
    delivery_type:mnCatalogText_(input.delivery_type,'loại giao hàng').toUpperCase(),
    zone_code:String(input.zone_code || '').toUpperCase(),
    min_distance_km:minDistance,max_distance_km:maxDistance,
    base_fee:mnCatalogMoney_(input.base_fee,'Phí cơ bản',true),
    fee_per_km:feePerKm,min_fee:minFee,free_shipping_threshold:freeThreshold,
    surcharge_json:'',priority:Number.isInteger(Number(input.priority)) ? Number(input.priority) : 0,
    valid_from:from,valid_to:input.valid_to || '',status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogQuotePriceForType_(input, customerType) {
  input = input || {};
  const product = MN_DB.byId('Products', mnCatalogText_(input.product_id,'sản phẩm'));
  const unit = MN_DB.byId('Units', mnCatalogText_(input.unit_id,'đơn vị'));
  mnAssert_(mnCatalogActive_(product) && mnCatalogActive_(unit),'Sản phẩm hoặc đơn vị không hoạt động.');
  const qty = Number(input.quantity);
  mnAssert_(Number.isFinite(qty) && qty > 0,'Số lượng phải lớn hơn 0.');
  const at = input.at || mnNow_();
  const cType = String(customerType || 'RETAIL');
  const lists = MN_DB.all('PriceLists').filter(list =>
    mnCatalogActive_(list) && list.currency === 'VND' &&
    (!list.customer_type || String(list.customer_type) === cType) &&
    mnCatalogEffective_(list.valid_from,list.valid_to,at)
  );
  const reqMeta = mnCatalogUnitFactorForProduct_(product, unit, null);
  const candidates = [];
  const allProductItems = [];
  lists.forEach(list => {
    MN_DB.all('PriceListItems').forEach(item => {
      if (String(item.price_list_id) !== String(list.price_list_id) ||
          String(item.product_id) !== String(product.product_id) ||
          !mnCatalogActive_(item) ||
          !mnCatalogEffective_(item.valid_from || list.valid_from,item.valid_to || list.valid_to,at)) return;
      allProductItems.push({ list, item });
      if (String(item.unit_id) !== String(unit.unit_id)) return;
      const min = item.min_quantity === '' || item.min_quantity == null ? -Infinity : Number(item.min_quantity);
      const max = item.max_quantity === '' || item.max_quantity == null ? Infinity : Number(item.max_quantity);
      if (qty >= min && qty <= max) candidates.push({list,item,
        customerSpecific:!!list.customer_type,priority:Number(list.priority)||0,
        from:mnCatalogDateMs_(item.valid_from || list.valid_from,-Infinity)});
    });
  });

  if (candidates.length) {
    candidates.sort((a,b)=>
      Number(b.customerSpecific)-Number(a.customerSpecific) ||
      b.priority-a.priority || b.from-a.from
    );
    const top=candidates[0];
    const ties=candidates.filter(x=>Number(x.customerSpecific)===Number(top.customerSpecific) &&
      x.priority===top.priority && x.from===top.from);
    mnAssert_(ties.length===1,'Có nhiều bảng giá đồng hạng cùng phù hợp; cần Admin xử lý xung đột trước khi báo giá.');
    return {
      success:true,productId:product.product_id,sku:product.sku,productName:product.product_name,
      unitId:unit.unit_id,unitCode:unit.unit_code,quantity:qty,
      unitPrice:Number(top.item.unit_price),unitFactor:reqMeta.factor,
      baseUnitCode:reqMeta.baseUnitCode,derivedFromUnitCode:'',currency:'VND',
      priceListId:top.list.price_list_id,priceListCode:top.list.price_list_code,
      priceItemId:top.item.price_item_id,validAt:at,
      selection:{customerSpecific:top.customerSpecific,priority:top.priority}
    };
  }

  // Derived fallback across packaging hierarchy (CAI / HOP / LO / THUNG) when no direct row exists for requested unit_id
  const unitsById = {};
  MN_DB.all('Units').filter(mnCatalogActive_).forEach(u => { unitsById[String(u.unit_id)] = u; });
  const derivedExact = [];
  const derivedBase = [];
  if (reqMeta.pieceFactor > 0) {
    allProductItems.forEach(({ list, item }) => {
      const srcUnit = unitsById[String(item.unit_id)];
      if (!srcUnit) return;
      const srcMeta = mnCatalogUnitFactorForProduct_(product, srcUnit, unitsById);
      if (!(srcMeta.pieceFactor > 0)) return;
      const ratio = reqMeta.pieceFactor / srcMeta.pieceFactor;
      const eqQty = qty * ratio;
      const min = item.min_quantity === '' || item.min_quantity == null ? -Infinity : Number(item.min_quantity);
      const max = item.max_quantity === '' || item.max_quantity == null ? Infinity : Number(item.max_quantity);
      const entry = {
        list, item, srcUnit, ratio,
        derivedPrice: Math.round(Number(item.unit_price) * ratio),
        customerSpecific: !!list.customer_type,
        priority: Number(list.priority) || 0,
        from: mnCatalogDateMs_(item.valid_from || list.valid_from, -Infinity)
      };
      if (eqQty >= min && eqQty <= max) derivedExact.push(entry);
      else if (min <= 1) derivedBase.push(entry);
    });
  }
  const derivedPool = derivedExact.length ? derivedExact : derivedBase;
  mnAssert_(derivedPool.length,'Không tìm thấy mức giá có hiệu lực cho sản phẩm/số lượng/nhóm khách.');
  derivedPool.sort((a,b)=>
    Number(b.customerSpecific)-Number(a.customerSpecific) ||
    b.priority-a.priority || b.from-a.from
  );
  const dTop=derivedPool[0];
  const dTies=derivedPool.filter(x=>Number(x.customerSpecific)===Number(dTop.customerSpecific) &&
    x.priority===dTop.priority && x.from===dTop.from);
  mnAssert_(dTies.length===1,'Có nhiều bảng giá đồng hạng cùng phù hợp; cần Admin xử lý xung đột trước khi báo giá.');
  return {
    success:true,productId:product.product_id,sku:product.sku,productName:product.product_name,
    unitId:unit.unit_id,unitCode:unit.unit_code,quantity:qty,
    unitPrice:dTop.derivedPrice,unitFactor:reqMeta.factor,
    baseUnitCode:reqMeta.baseUnitCode,derivedFromUnitCode:String(dTop.srcUnit.unit_code || ''),
    currency:'VND',priceListId:dTop.list.price_list_id,priceListCode:dTop.list.price_list_code,
    priceItemId:dTop.item.price_item_id,validAt:at,
    selection:{customerSpecific:dTop.customerSpecific,priority:dTop.priority,derived:true}
  };
}

function mnCatalogQuotePrice_(input, principal) {
  mnCatalogRequire_(principal, 'PRICE.READ');
  input = input || {};
  const customer = mnCatalogResolveCustomer_(input, principal);
  return mnCatalogQuotePriceForType_(input, String(customer.customer_type || ''));
}

function mnCatalogQuoteTaxForType_(productId, customerType, amount, at, allowEmptyTable) {
  const base=mnCatalogMoney_(amount,'Giá trị tính VAT',true);
  const pId=String(productId||'');
  const cType=String(customerType||'RETAIL');
  const activeTaxRules = MN_DB.all('TaxRules').filter(mnCatalogActive_);
  const matches=activeTaxRules.filter(rule =>
    (!rule.product_id || String(rule.product_id)===pId) &&
    (!rule.customer_type || String(rule.customer_type)===cType) &&
    mnCatalogEffective_(rule.valid_from,rule.valid_to,at)
  );
  if (!matches.length && allowEmptyTable === true && activeTaxRules.length === 0) {
    return {
      success:true,taxRuleId:'',ruleName:'Chưa cấu hình quy tắc VAT (tạm 0%)',
      taxRatePercent:0,taxIncluded:false,
      taxableAmount:base,taxAmount:0,
      totalAmount:base,taxRulePending:true,validAt:at
    };
  }
  mnAssert_(matches.length,'Không có quy tắc VAT phù hợp; không tự suy đoán thuế suất.');
  matches.sort((a,b)=>
    Number(!!b.product_id)-Number(!!a.product_id) ||
    Number(!!b.customer_type)-Number(!!a.customer_type) ||
    (Number(b.priority)||0)-(Number(a.priority)||0) ||
    mnCatalogDateMs_(b.valid_from,-Infinity)-mnCatalogDateMs_(a.valid_from,-Infinity)
  );
  const best=matches[0];
  const tied=matches.filter(r=>
    Number(!!r.product_id)===Number(!!best.product_id) &&
    Number(!!r.customer_type)===Number(!!best.customer_type) &&
    (Number(r.priority)||0)===(Number(best.priority)||0) &&
    mnCatalogDateMs_(r.valid_from,-Infinity)===mnCatalogDateMs_(best.valid_from,-Infinity)
  );
  mnAssert_(tied.length===1,'Có nhiều quy tắc VAT đồng hạng cùng phù hợp; cần Admin xử lý xung đột.');
  const rate=Number(best.tax_rate);
  const tax=best.tax_included
    ? Math.round(base*rate/(100+rate))
    : Math.round(base*rate/100);
  return {
    success:true,taxRuleId:best.tax_rule_id,ruleName:best.rule_name,
    taxRatePercent:rate,taxIncluded:best.tax_included,
    taxableAmount:base,taxAmount:tax,
    totalAmount:best.tax_included?base:base+tax,taxRulePending:false,validAt:at
  };
}

function mnCatalogQuoteTax_(input, principal) {
  mnCatalogRequireAny_(principal, ['TAX_RULE.READ','ORDER.CREATE']);
  input=input||{};
  const customer=mnCatalogResolveCustomer_(input,principal);
  const at=input.at||mnNow_();
  return mnCatalogQuoteTaxForType_(input.product_id, String(customer.customer_type||''), input.amount, at, false);
}

function mnCatalogQuoteDeliveryForAddressObj_(address, deliveryType, subtotal, distanceKm, at, allowEmptyTable) {
  const dType=mnCatalogText_(deliveryType,'loại giao hàng').toUpperCase();
  const moneySubtotal=mnCatalogMoney_(subtotal,'Tổng tiền hàng',true);
  if (dType==='COUNTER_PICKUP' && (!address || !address.province)) {
    return {
      success:true,feeRuleId:'',ruleName:'Nhận tại kho / Bán tại quầy',
      deliveryType:'COUNTER_PICKUP',zoneCode:'COUNTER',
      distanceKm:null,merchandiseSubtotal:moneySubtotal,
      baseFee:0,feePerKm:0,minFee:0,
      freeShippingThreshold:0,feeBeforeFreeShipping:0,
      deliveryFee:0,freeShipping:true,deliveryRulePending:false,validAt:at
    };
  }
  const zone=address ? mnCatalogResolveDeliveryZone_(address) : '';
  const distance=distanceKm === '' || distanceKm == null ? null : Number(distanceKm);
  if (distance !== null) mnAssert_(Number.isFinite(distance)&&distance>=0,'Khoảng cách giao hàng không hợp lệ.');
  const activeRules=MN_DB.all('DeliveryFeeRules').filter(mnCatalogActive_);
  const matches=activeRules.filter(rule=>
    String(rule.delivery_type).toUpperCase()===dType &&
    (!rule.zone_code || String(rule.zone_code).toUpperCase()===zone) &&
    (rule.min_distance_km==='' || rule.min_distance_km==null || (distance!==null && distance>=Number(rule.min_distance_km))) &&
    (rule.max_distance_km==='' || rule.max_distance_km==null || (distance!==null && distance<=Number(rule.max_distance_km))) &&
    mnCatalogEffective_(rule.valid_from,rule.valid_to,at)
  );
  if (!matches.length && allowEmptyTable === true && activeRules.length === 0) {
    return {
      success:true,feeRuleId:'',ruleName:'Chờ xác nhận phí giao theo địa chỉ & GPS',
      deliveryType:dType,zoneCode:zone,
      distanceKm:distance,merchandiseSubtotal:moneySubtotal,
      baseFee:0,feePerKm:0,minFee:null,
      freeShippingThreshold:null,feeBeforeFreeShipping:0,
      deliveryFee:0,freeShipping:false,deliveryRulePending:true,validAt:at
    };
  }
  mnAssert_(matches.length,'Không tìm thấy quy tắc phí giao phù hợp.');
  matches.sort((a,b)=>
    Number(!!b.zone_code)-Number(!!a.zone_code) ||
    (Number(b.priority)||0)-(Number(a.priority)||0) ||
    (Number(b.min_distance_km)||0)-(Number(a.min_distance_km)||0)
  );
  const best=matches[0];
  if (best.fee_per_km !== '' && best.fee_per_km != null) {
    mnAssert_(distance !== null, 'Quy tắc tính phí theo km yêu cầu distance_km.');
  }
  const tied=matches.filter(r=>
    Number(!!r.zone_code)===Number(!!best.zone_code) &&
    (Number(r.priority)||0)===(Number(best.priority)||0) &&
    (Number(r.min_distance_km)||0)===(Number(best.min_distance_km)||0)
  );
  mnAssert_(tied.length===1,'Có nhiều quy tắc phí giao đồng hạng cùng phù hợp; cần Admin xử lý xung đột.');
  mnAssert_(!best.surcharge_json,'Quy tắc có phụ phí chưa được hỗ trợ; không tự tính thiếu phụ phí.');
  const freeThreshold=best.free_shipping_threshold===''||best.free_shipping_threshold==null
    ? null:Number(best.free_shipping_threshold);
  let fee=Number(best.base_fee);
  if (distance!==null && best.fee_per_km!=='' && best.fee_per_km!=null)
    fee += distance*Number(best.fee_per_km);
  if (best.min_fee!=='' && best.min_fee!=null) fee=Math.max(fee,Number(best.min_fee));
  fee=Math.round(fee);
  const free=freeThreshold!==null && moneySubtotal>=freeThreshold;
  return {
    success:true,feeRuleId:best.fee_rule_id,ruleName:best.rule_name,
    deliveryType:best.delivery_type,zoneCode:best.zone_code||'',
    distanceKm:distance,merchandiseSubtotal:moneySubtotal,
    baseFee:Number(best.base_fee),feePerKm:best.fee_per_km===''?0:Number(best.fee_per_km),
    minFee:best.min_fee===''?null:Number(best.min_fee),
    freeShippingThreshold:freeThreshold,feeBeforeFreeShipping:fee,
    deliveryFee:free?0:fee,freeShipping:free,deliveryRulePending:false,validAt:at
  };
}

function mnCatalogQuoteDeliveryFee_(input, principal) {
  mnCatalogRequireAny_(principal, ['DELIVERY_FEE.READ','ORDER.CREATE']);
  input=input||{};
  const deliveryType=mnCatalogText_(input.delivery_type,'loại giao hàng').toUpperCase();
  const customer=mnCatalogResolveCustomer_(input,principal);
  const subtotal=mnCatalogMoney_(input.merchandise_subtotal,'Tổng tiền hàng',true);
  const at=input.at||mnNow_();
  if (deliveryType==='COUNTER_PICKUP' && !String(input.address_id||'').trim()) {
    return mnCatalogQuoteDeliveryForAddressObj_(null, 'COUNTER_PICKUP', subtotal, null, at, false);
  }
  const addressId=mnCatalogText_(input.address_id,'địa chỉ giao hàng');
  const address=MN_DB.byId('CustomerAddresses',addressId);
  mnAssert_(address && String(address.customer_id)===String(customer.customer_id) && String(address.status)==='ACTIVE',
    'Địa chỉ giao hàng không thuộc khách hàng hoặc không hoạt động.');
  return mnCatalogQuoteDeliveryForAddressObj_(address, deliveryType, subtotal, input.distance_km, at, false);
}


const MN_PUBLIC_STOREFRONT_CACHE_TTL_SEC = 180;
const MN_PUBLIC_I18N_TEXT_CACHE_TTL_SEC = 21600;
const MN_PUBLIC_SUPPORTED_LANGS = Object.freeze(['vi', 'en', 'zh-TW', 'zh-CN']);

function mnCatalogNormalizeLang_(rawLang) {
  const s = String(rawLang || '').trim();
  if (!s) return 'vi';
  const low = s.toLowerCase();
  if (low === 'vi' || low === 'vi-vn' || low === 'vn') return 'vi';
  if (low === 'en' || low === 'en-us' || low === 'en-gb') return 'en';
  if (low === 'zh-cn' || low === 'zh-hans' || low === 'zh-sg') return 'zh-CN';
  if (low === 'zh' || low === 'zh-tw' || low === 'zh-hant' || low === 'zh-hk') return 'zh-TW';
  return 'vi';
}

function mnCatalogStorefrontCacheKey_(lang) {
  let dbId = 'DEFAULT';
  try { dbId = typeof mnDbId_ === 'function' ? String(mnDbId_() || 'DEFAULT') : 'DEFAULT'; } catch (_) {}
  const normLang = mnCatalogNormalizeLang_(lang);
  return 'MN_PUBLIC_STOREFRONT_V3_' + dbId + '_' + normLang;
}

function mnCatalogInvalidateStorefrontCache_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const cache = CacheService.getScriptCache();
      const keys = MN_PUBLIC_SUPPORTED_LANGS.map(l => mnCatalogStorefrontCacheKey_(l));
      if (typeof cache.removeAll === 'function') cache.removeAll(keys);
      else keys.forEach(k => cache.remove(k));
    }
  } catch (_) {}
}

function mnCatalogTextCacheKey_(targetLang, text) {
  const str = String(text || '');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return 'MN_I18N_T2_' + targetLang + '_' + str.length + '_' + h.toString(36);
}

function mnCatalogParseI18nOverride_(rawJson, targetLang) {
  if (!rawJson) return null;
  try {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (!parsed || typeof parsed !== 'object' || !parsed.i18n || typeof parsed.i18n !== 'object') return null;
    const bag = parsed.i18n;
    const shortCode = targetLang.indexOf('zh') === 0 ? 'zh' : targetLang;
    const entry = bag[targetLang] || bag[targetLang.toLowerCase()] || bag[shortCode] || null;
    return (entry && typeof entry === 'object') ? entry : null;
  } catch (_) {
    return null;
  }
}

/**
 * Translates an array of unique Vietnamese strings into targetLang via LanguageApp,
 * backed by per-string ScriptCache (6h) and batched chunk calls for speed.
 * Always falls back safely to original Vietnamese if LanguageApp is unavailable or rate-limited.
 */
const MN_PUBLIC_I18N_GLOSSARY = Object.freeze({
  'cái': { en: 'pc', 'zh-TW': '個', 'zh-CN': '个' },
  'chiếc': { en: 'pc', 'zh-TW': '只', 'zh-CN': '只' },
  'bộ': { en: 'set', 'zh-TW': '組', 'zh-CN': '套' },
  'bộ 6': { en: 'Set of 6', 'zh-TW': '6入組', 'zh-CN': '6件套' },
  'bộ 12': { en: 'Set of 12', 'zh-TW': '12入組', 'zh-CN': '12件套' },
  'thùng': { en: 'carton', 'zh-TW': '箱', 'zh-CN': '箱' },
  'hộp': { en: 'box', 'zh-TW': '盒', 'zh-CN': '盒' },
  'lốc': { en: 'pack', 'zh-TW': '組', 'zh-CN': '组' },
  'cặp': { en: 'pair', 'zh-TW': '對', 'zh-CN': '对' },
  'chén': { en: 'bowl', 'zh-TW': '小碗', 'zh-CN': '小碗' },
  'tô': { en: 'bowl', 'zh-TW': '大碗', 'zh-CN': '大碗' },
  'bát': { en: 'bowl', 'zh-TW': '飯碗', 'zh-CN': '饭碗' },
  'dĩa': { en: 'plate', 'zh-TW': '盤子', 'zh-CN': '盘子' },
  'đĩa': { en: 'plate', 'zh-TW': '盤子', 'zh-CN': '盘子' },
  'bình': { en: 'pitcher', 'zh-TW': '水壺', 'zh-CN': '水壶' },
  'hũ': { en: 'jar', 'zh-TW': '儲物罐', 'zh-CN': '储物罐' },
  'lọ': { en: 'vase', 'zh-TW': '花瓶', 'zh-CN': '花瓶' },
  'ly quai': { en: 'handled mug', 'zh-TW': '帶柄玻璃杯', 'zh-CN': '带柄玻璃杯' },
  'ly rượu': { en: 'wine glass', 'zh-TW': '酒杯', 'zh-CN': '酒杯' },
  'thủy tinh': { en: 'Glass', 'zh-TW': '玻璃', 'zh-CN': '玻璃' },
  'thủy tinh cao cấp': { en: 'Crystal-Clear Glassware', 'zh-TW': '高級玻璃', 'zh-CN': '高级玻璃' },
  'thủy tinh chịu nhiệt': { en: 'Heat-Resistant Glass', 'zh-TW': '耐熱玻璃', 'zh-CN': '耐热玻璃' },
  'pha lê': { en: 'Crystal Glass', 'zh-TW': '水晶玻璃', 'zh-CN': '水晶玻璃' }
});

function mnCatalogTranslateBatch_(texts, targetLang) {
  const map = {};
  const unique = [];
  const seen = {};
  (texts || []).forEach(t => {
    const s = String(t || '').trim();
    if (!s || seen[s]) return;
    seen[s] = true;
    const gloss = MN_PUBLIC_I18N_GLOSSARY[s.toLowerCase()];
    if (gloss && (gloss[targetLang] || gloss.en)) {
      map[s] = gloss[targetLang] || gloss.en;
      return;
    }
    if (/^\s*[\d.,+\-/*×xX\s]+(ml|mm|cm|g|kg|l)?\s*$/i.test(s) || /^[A-Z0-9_-]{2,20}$/.test(s)) {
      map[s] = s;
      return;
    }
    unique.push(s);
  });
  if (!unique.length || targetLang === 'vi') return { map: map, status: 'SOURCE' };

  const cache = (typeof CacheService !== 'undefined' && CacheService.getScriptCache)
    ? CacheService.getScriptCache() : null;
  const uncached = [];

  if (cache) {
    try {
      const keyByText = {};
      const keys = [];
      unique.forEach(s => {
        const k = mnCatalogTextCacheKey_(targetLang, s);
        keyByText[s] = k;
        keys.push(k);
      });
      if (typeof cache.getAll === 'function') {
        const hits = cache.getAll(keys) || {};
        unique.forEach(s => {
          const v = hits[keyByText[s]];
          if (typeof v === 'string' && v.length) map[s] = v;
          else uncached.push(s);
        });
      } else {
        unique.forEach(s => {
          const v = cache.get(keyByText[s]);
          if (typeof v === 'string' && v.length) map[s] = v;
          else uncached.push(s);
        });
      }
    } catch (_) {
      unique.forEach(s => { if (!map[s]) uncached.push(s); });
    }
  } else {
    unique.forEach(s => uncached.push(s));
  }

  if (!uncached.length) return { map: map, status: 'CACHED' };
  if (typeof LanguageApp === 'undefined' || typeof LanguageApp.translate !== 'function') {
    return { map: map, status: 'FALLBACK' };
  }

  const SEP = '\n[[MN_I18N_SEP_91]]\n';
  const MAX_CHUNK_CHARS = 2200;
  const chunks = [];
  let cur = [];
  let curLen = 0;
  uncached.forEach(s => {
    const addLen = s.length + SEP.length;
    if (cur.length && (curLen + addLen) > MAX_CHUNK_CHARS) {
      chunks.push(cur);
      cur = [s];
      curLen = s.length;
    } else {
      cur.push(s);
      curLen += addLen;
    }
  });
  if (cur.length) chunks.push(cur);

  let translatedCount = 0;
  let failedCount = 0;
  const toCache = {};

  chunks.forEach(batch => {
    try {
      const joined = batch.join(SEP);
      const out = String(LanguageApp.translate(joined, 'vi', targetLang) || '');
      const parts = out.split(/\s*\[\[\s*MN_I18N_SEP_91\s*\]\]\s*/);
      if (parts.length === batch.length) {
        for (let i = 0; i < batch.length; i++) {
          const tr = String(parts[i] || '').trim();
          if (tr) {
            map[batch[i]] = tr;
            toCache[mnCatalogTextCacheKey_(targetLang, batch[i])] = tr;
            translatedCount++;
          }
        }
      } else {
        batch.forEach(item => {
          try {
            const single = String(LanguageApp.translate(item, 'vi', targetLang) || '').trim();
            if (single) {
              map[item] = single;
              toCache[mnCatalogTextCacheKey_(targetLang, item)] = single;
              translatedCount++;
            }
          } catch (_) { failedCount++; }
        });
      }
    } catch (_) {
      failedCount += batch.length;
    }
  });

  if (cache && Object.keys(toCache).length) {
    try {
      if (typeof cache.putAll === 'function') cache.putAll(toCache, MN_PUBLIC_I18N_TEXT_CACHE_TTL_SEC);
      else Object.keys(toCache).forEach(k => cache.put(k, toCache[k], MN_PUBLIC_I18N_TEXT_CACHE_TTL_SEC));
    } catch (_) {}
  }

  const status = failedCount === 0
    ? 'LIVE'
    : (translatedCount > 0 ? 'PARTIAL' : 'FALLBACK');
  return { map: map, status: status };
}

function mnCatalogLocalizeStorefront_(payload, targetLang, productSpecsById) {
  if (targetLang === 'vi') {
    payload.language = 'vi';
    payload.availableLanguages = ['vi', 'en', 'zh-TW'];
    payload.translationStatus = 'SOURCE';
    return payload;
  }

  const textsToTranslate = [];
  const productOverrides = {};
  const allProducts = [];
  const seenProd = {};
  const collectProduct = p => {
    if (!p || seenProd[p.productId]) return;
    seenProd[p.productId] = true;
    allProducts.push(p);
    const ov = mnCatalogParseI18nOverride_(productSpecsById[p.productId], targetLang);
    if (ov) productOverrides[p.productId] = ov;
    if (!(ov && ov.productName) && p.productName) textsToTranslate.push(p.productName);
    if (!(ov && ov.description) && p.description) textsToTranslate.push(p.description);
    if (!(ov && ov.material) && p.material) textsToTranslate.push(p.material);
    if (!(ov && ov.unitName) && p.unitName) textsToTranslate.push(p.unitName);
    if (!(ov && ov.categoryName) && p.categoryName) textsToTranslate.push(p.categoryName);
  };

  (payload.products || []).forEach(collectProduct);
  (payload.newProducts || []).forEach(collectProduct);
  (payload.bestSellers || []).forEach(collectProduct);
  (payload.categories || []).forEach(c => {
    if (c.categoryName) textsToTranslate.push(c.categoryName);
    if (c.description) textsToTranslate.push(c.description);
  });
  (payload.promotions || []).forEach(pr => {
    if (pr.campaignName) textsToTranslate.push(pr.campaignName);
    if (pr.description) textsToTranslate.push(pr.description);
  });

  const tr = mnCatalogTranslateBatch_(textsToTranslate, targetLang);
  const pick = (src, overrideVal) => {
    if (overrideVal && String(overrideVal).trim()) return String(overrideVal).trim();
    const key = String(src || '').trim();
    return (key && tr.map[key]) ? tr.map[key] : String(src || '');
  };

  const applyProduct = p => {
    const ov = productOverrides[p.productId] || {};
    const nextTiers = Array.isArray(p.priceTiers) ? p.priceTiers.map(tier => Object.assign({}, tier, {
      unitName: pick(tier.unitName)
    })) : [];
    return Object.assign({}, p, {
      productName: pick(p.productName, ov.productName || ov.name),
      categoryName: pick(p.categoryName, ov.categoryName),
      unitName: pick(p.unitName, ov.unitName),
      material: pick(p.material, ov.material),
      description: pick(p.description, ov.description),
      priceTiers: nextTiers
    });
  };

  payload.categories = (payload.categories || []).map(c => Object.assign({}, c, {
    categoryName: pick(c.categoryName),
    description: pick(c.description)
  }));
  payload.products = (payload.products || []).map(applyProduct);
  payload.newProducts = (payload.newProducts || []).map(applyProduct);
  payload.bestSellers = (payload.bestSellers || []).map(applyProduct);
  payload.promotions = (payload.promotions || []).map(pr => Object.assign({}, pr, {
    campaignName: pick(pr.campaignName),
    description: pick(pr.description)
  }));
  payload.language = targetLang;
  payload.availableLanguages = ['vi', 'en', 'zh-TW'];
  payload.translationStatus = tr.status;
  return payload;
}

/**
 * Public, read-only storefront feed built directly from live Backend 2 tables:
 * Categories, Units, Products, public/RETAIL PriceLists/PriceListItems,
 * aggregated SalesOrderItems sold counts (zero PII), and active PromotionCampaigns.
 * Supports Vietnamese (default) plus auto-translated English / Chinese cached per language.
 */
function mnCatalogGetPublicStorefront_(filters) {
  filters = filters || {};
  const targetLang = mnCatalogNormalizeLang_(filters.lang || filters.language || 'vi');
  const cacheKey = mnCatalogStorefrontCacheKey_(targetLang);
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const cached = CacheService.getScriptCache().get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.success === true && Array.isArray(parsed.categories)) return parsed;
      }
    }
  } catch (_) {}

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const activeCategories = MN_DB.all('Categories')
    .filter(mnCatalogActive_)
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) ||
      String(a.category_name || '').localeCompare(String(b.category_name || ''), 'vi'));

  const categoryById = {};
  activeCategories.forEach(c => { categoryById[String(c.category_id)] = c; });

  const unitById = {};
  MN_DB.all('Units').filter(mnCatalogActive_).forEach(u => { unitById[String(u.unit_id)] = u; });

  // Public display prices: only ACTIVE effective PriceLists with blank or RETAIL customer_type
  const publicPriceLists = MN_DB.all('PriceLists').filter(pl =>
    mnCatalogActive_(pl) &&
    (!pl.customer_type || String(pl.customer_type).trim().toUpperCase() === 'RETAIL') &&
    mnCatalogEffective_(pl.valid_from, pl.valid_to, nowIso)
  ).sort((a, b) =>
    Number(String(b.customer_type || '').toUpperCase() === 'RETAIL') - Number(String(a.customer_type || '').toUpperCase() === 'RETAIL') ||
    (Number(b.priority) || 0) - (Number(a.priority) || 0)
  );
  const publicPriceListPriority = {};
  publicPriceLists.forEach((pl, idx) => { publicPriceListPriority[String(pl.price_list_id)] = idx; });

  const publicPriceByProduct = {};
  const publicTiersByProduct = {};
  if (publicPriceLists.length) {
    MN_DB.all('PriceListItems').forEach(item => {
      if (!mnCatalogActive_(item)) return;
      const listRank = publicPriceListPriority[String(item.price_list_id)];
      if (listRank === undefined) return;
      if (!mnCatalogEffective_(item.valid_from, item.valid_to, nowIso)) return;
      const minQty = item.min_quantity === '' || item.min_quantity == null ? 1 : Number(item.min_quantity);
      const maxQty = item.max_quantity === '' || item.max_quantity == null ? null : Number(item.max_quantity);
      const price = Number(item.unit_price);
      if (!Number.isFinite(price) || price <= 0) return;
      const pid = String(item.product_id);
      const pl = publicPriceLists[listRank] || {};
      const u = unitById[String(item.unit_id)] || {};
      if (!publicTiersByProduct[pid]) publicTiersByProduct[pid] = [];
      publicTiersByProduct[pid].push({
        rank: listRank,
        minQuantity: minQty,
        maxQuantity: maxQty,
        unitPrice: price,
        unitId: String(item.unit_id || ''),
        unitCode: String(u.unit_code || ''),
        unitName: String(u.unit_name || ''),
        priceListCode: String(pl.price_list_code || '')
      });
      if (minQty > 1) return;
      const prev = publicPriceByProduct[pid];
      if (!prev || listRank < prev.rank || (listRank === prev.rank && price < prev.price)) {
        publicPriceByProduct[pid] = { rank: listRank, price: price };
      }
    });
  }

  // Public default RETAIL tax rates per product (so customer VAT preview matches TaxRules)
  let defaultRetailTax = { rate: 0, included: false, rank: -1 };
  const productRetailTaxById = {};
  MN_DB.all('TaxRules').forEach(tr => {
    if (!mnCatalogActive_(tr) || !mnCatalogEffective_(tr.valid_from, tr.valid_to, nowIso)) return;
    const cType = String(tr.customer_type || '').trim().toUpperCase();
    if (cType && cType !== 'RETAIL') return;
    const score = (cType === 'RETAIL' ? 1000 : 0) + (Number(tr.priority) || 0);
    const entry = { rate: Number(tr.tax_rate || 0), included: tr.tax_included === true, rank: score };
    if (tr.product_id) {
      const pid = String(tr.product_id);
      if (!productRetailTaxById[pid] || score > productRetailTaxById[pid].rank) {
        productRetailTaxById[pid] = entry;
      }
    } else if (score > defaultRetailTax.rank) {
      defaultRetailTax = entry;
    }
  });

  // Aggregated sold quantity per product across non-cancelled orders (no PII exposed)
  const validOrderIds = new Set();
  MN_DB.all('SalesOrders').forEach(o => {
    if (String(o.fulfillment_status || '').toUpperCase() !== 'CANCELLED') {
      validOrderIds.add(String(o.sales_order_id));
    }
  });
  const soldByProduct = {};
  if (validOrderIds.size > 0) {
    MN_DB.all('SalesOrderItems').forEach(line => {
      if (!validOrderIds.has(String(line.sales_order_id))) return;
      const pid = String(line.product_id);
      const qty = Number(line.quantity_ordered) || 0;
      if (qty > 0) soldByProduct[pid] = (soldByProduct[pid] || 0) + qty;
    });
  }

  const productCountByCat = {};
  const firstProdImgByCat = {};
  const productSpecsById = {};
  const activeProducts = MN_DB.all('Products')
    .filter(p => mnCatalogActive_(p) && !!categoryById[String(p.category_id)] && !!unitById[String(p.unit_id)])
    .map(row => {
      const cat = categoryById[String(row.category_id)];
      const unit = unitById[String(row.unit_id)];
      const cid = String(row.category_id);
      const pid = String(row.product_id);
      productCountByCat[cid] = (productCountByCat[cid] || 0) + 1;
      if (!firstProdImgByCat[cid] && row.main_image_url) firstProdImgByCat[cid] = String(row.main_image_url);
      if (row.specifications_json) productSpecsById[pid] = row.specifications_json;
      const priceEntry = publicPriceByProduct[pid];
      const bestTierRank = publicTiersByProduct[pid] && publicTiersByProduct[pid].length
        ? Math.min.apply(null, publicTiersByProduct[pid].map(t => t.rank))
        : 0;
      const seenTierKey = {};
      const priceTiers = (publicTiersByProduct[pid] || [])
        .filter(t => t.rank === bestTierRank)
        .sort((a, b) => a.minQuantity - b.minQuantity || a.unitPrice - b.unitPrice)
        .filter(t => {
          const tk = t.minQuantity + '|' + String(t.maxQuantity == null ? '' : t.maxQuantity) + '|' + t.unitId;
          if (seenTierKey[tk]) return false;
          seenTierKey[tk] = true;
          return true;
        })
        .slice(0, 6)
        .map(t => ({
          minQuantity: t.minQuantity,
          maxQuantity: t.maxQuantity,
          unitPrice: t.unitPrice,
          unitCode: t.unitCode,
          unitName: t.unitName,
          priceListCode: t.priceListCode
        }));
      let galleryImages = [];
      if (row.gallery_json) {
        try {
          const parsedGal = JSON.parse(String(row.gallery_json));
          if (Array.isArray(parsedGal)) {
            galleryImages = parsedGal.map(u => String(u || '').trim()).filter(Boolean).slice(0, 8);
          }
        } catch (_) {
          galleryImages = String(row.gallery_json).split(/[\r\n,;]+/).map(u => u.trim()).filter(Boolean).slice(0, 8);
        }
      }
      let publicSpecs = {};
      if (row.specifications_json) {
        try {
          const parsedSp = JSON.parse(String(row.specifications_json));
          if (parsedSp && typeof parsedSp === 'object' && !Array.isArray(parsedSp)) {
            Object.keys(parsedSp).forEach(k => {
              if (k === 'i18n') return;
              const v = parsedSp[k];
              if (v !== '' && v !== null && v !== undefined && typeof v !== 'object') {
                publicSpecs[k] = v;
              }
            });
          }
        } catch (_) {}
      }
      const taxCfg = productRetailTaxById[pid] || defaultRetailTax;
      const unitBundle = mnCatalogBuildProductUnitOptions_(row, publicTiersByProduct[pid] || [], unitById);
      const fallbackPubPrice = unitBundle.basePrice || (unitBundle.unitOptions[0] ? unitBundle.unitOptions[0].unitPrice : null);
      return {
        productId: String(row.product_id),
        sku: String(row.sku || ''),
        barcode: String(row.barcode || ''),
        productName: String(row.product_name || ''),
        categoryId: cid,
        categoryCode: cat ? String(cat.category_code || '') : '',
        categoryName: cat ? String(cat.category_name || '') : '',
        unitId: String(row.unit_id),
        unitCode: unit ? String(unit.unit_code || '') : '',
        unitName: unit ? String(unit.unit_name || '') : '',
        brand: String(row.brand || ''),
        material: String(row.material || ''),
        volumeMl: row.volume_ml === '' || row.volume_ml == null ? null : Number(row.volume_ml),
        lengthMm: row.length_mm === '' || row.length_mm == null ? null : Number(row.length_mm),
        widthMm: row.width_mm === '' || row.width_mm == null ? null : Number(row.width_mm),
        heightMm: row.height_mm === '' || row.height_mm == null ? null : Number(row.height_mm),
        weightGram: row.weight_gram === '' || row.weight_gram == null ? null : Number(row.weight_gram),
        cartonQuantity: row.carton_quantity === '' || row.carton_quantity == null ? null : Number(row.carton_quantity),
        cartonWeightKg: row.carton_weight_kg === '' || row.carton_weight_kg == null ? null : Number(row.carton_weight_kg),
        description: String(row.description || ''),
        specifications: publicSpecs,
        packaging: unitBundle.packaging,
        unitOptions: unitBundle.unitOptions,
        mainImageUrl: String(row.main_image_url || ''),
        galleryImages: galleryImages,
        isFeatured: row.is_featured === true,
        publicUnitPrice: priceEntry ? priceEntry.price : fallbackPubPrice,
        priceTiers: priceTiers,
        taxRate: Number(taxCfg.rate || 0),
        taxIncluded: taxCfg.included === true,
        soldCount: soldByProduct[String(row.product_id)] || 0,
        createdAt: String(row.created_at || '')
      };
    });

  const childCatsByParent = {};
  activeCategories.forEach(c => {
    const pid = String(c.parent_category_id || '');
    if (!pid) return;
    if (!childCatsByParent[pid]) childCatsByParent[pid] = [];
    childCatsByParent[pid].push(String(c.category_id));
  });
  const catMetaCache = {};
  const resolveCatRollup = (cid, seen) => {
    if (catMetaCache[cid]) return catMetaCache[cid];
    const visited = seen || new Set();
    if (visited.has(cid)) return { count: 0, image: '' };
    visited.add(cid);
    const c = categoryById[cid];
    let count = productCountByCat[cid] || 0;
    let img = (c && c.image_url) ? String(c.image_url) : (firstProdImgByCat[cid] || '');
    (childCatsByParent[cid] || []).forEach(childId => {
      const sub = resolveCatRollup(childId, visited);
      count += sub.count;
      if (!img && sub.image) img = sub.image;
    });
    const out = { count: count, image: img };
    catMetaCache[cid] = out;
    return out;
  };

  const categories = activeCategories.map(c => {
    const rollup = resolveCatRollup(String(c.category_id));
    return {
      categoryId: String(c.category_id),
      categoryCode: String(c.category_code || ''),
      categoryName: String(c.category_name || ''),
      parentCategoryId: String(c.parent_category_id || ''),
      description: String(c.description || ''),
      imageUrl: rollup.image,
      sortOrder: Number(c.sort_order) || 0,
      productCount: rollup.count
    };
  });

  const newProducts = activeProducts.slice().sort((a, b) =>
    (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) ||
    a.productName.localeCompare(b.productName, 'vi')
  ).slice(0, 8);

  const bestSellers = activeProducts.slice().sort((a, b) =>
    (b.soldCount - a.soldCount) ||
    (Number(b.isFeatured) - Number(a.isFeatured)) ||
    (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
  ).slice(0, 8);

  // Active promotional campaigns currently within an active time window
  const activeWindows = MN_DB.all('PromotionWindows').filter(w =>
    String(w.window_status) === 'ACTIVE' &&
    Number.isFinite(Date.parse(w.starts_at)) &&
    Number.isFinite(Date.parse(w.ends_at)) &&
    Date.parse(w.starts_at) <= now && now <= Date.parse(w.ends_at)
  );
  const activeCampaignIds = new Set(activeWindows.map(w => String(w.campaign_id)));
  const promotions = MN_DB.all('PromotionCampaigns').filter(c =>
    String(c.campaign_status) === 'ACTIVE' && activeCampaignIds.has(String(c.campaign_id))
  ).sort((a, b) =>
    (Number(b.campaign_priority) || 0) - (Number(a.campaign_priority) || 0) ||
    String(a.campaign_name || '').localeCompare(String(b.campaign_name || ''), 'vi')
  ).slice(0, 12).map(c => {
    const wins = activeWindows.filter(w => String(w.campaign_id) === String(c.campaign_id))
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    return {
      campaignId: String(c.campaign_id),
      campaignCode: String(c.campaign_code || ''),
      campaignName: String(c.campaign_name || ''),
      campaignType: String(c.campaign_type || ''),
      description: String(c.campaign_description || ''),
      audienceSummary: String(c.audience_summary || ''),
      stackingMode: String(c.stacking_mode || ''),
      priority: Number(c.campaign_priority) || 0,
      startsAt: wins[0] ? String(wins[0].starts_at || '') : '',
      endsAt: wins.length ? String(wins[wins.length - 1].ends_at || '') : '',
      deadlineNote: wins[0] ? String(wins[0].deadline_note || '') : ''
    };
  });

  const payload = mnCatalogLocalizeStorefront_({
    success: true,
    generatedAt: new Date(now).toISOString(),
    stats: {
      totalCategories: categories.length,
      totalProducts: activeProducts.length,
      totalActivePromotions: promotions.length
    },
    categories: categories,
    newProducts: newProducts,
    bestSellers: bestSellers,
    promotions: promotions,
    products: activeProducts.slice(0, 100)
  }, targetLang, productSpecsById);

  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache &&
        payload.translationStatus !== 'FALLBACK') {
      const serialized = JSON.stringify(payload);
      if (serialized.length < 95000) {
        CacheService.getScriptCache().put(cacheKey, serialized, MN_PUBLIC_STOREFRONT_CACHE_TTL_SEC);
      }
    }
  } catch (_) {}

  return payload;
}

/** Read-only product catalogue query for authenticated callers. */
function mnCatalogListProducts_(filters, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.READ');
  filters = filters || {};
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 50));
  const query = String(filters.query || '').trim().toLocaleLowerCase('vi');
  const categoryId = String(filters.category_id || '');
  const categoriesById={};
  MN_DB.all('Categories').forEach(c=>{categoriesById[String(c.category_id)]=c;});
  const unitsById={};
  const activeUnitsById={};
  MN_DB.all('Units').forEach(u=>{
    unitsById[String(u.unit_id)]=u;
    if (mnCatalogActive_(u)) activeUnitsById[String(u.unit_id)] = u;
  });
  const rows = MN_DB.all('Products').filter(row => {
    if (String(row.status) !== 'ACTIVE') return false;
    if (categoryId && String(row.category_id) !== categoryId) return false;
    if (filters.featured && row.is_featured !== true) return false;
    if (!query) return true;
    const cat = categoriesById[String(row.category_id)];
    return [row.sku, row.product_name, row.brand, row.material, cat ? cat.category_name : '']
      .some(v => String(v || '').toLocaleLowerCase('vi').includes(query));
  });
  rows.sort((a,b)=>String(a.product_name).localeCompare(String(b.product_name),'vi'));
  const offset = Math.max(0, Number(filters.offset) || 0);
  const nowIso = new Date().toISOString();
  const targetCustomerId = principal.userType === 'CUSTOMER' && principal.customerId
    ? String(principal.customerId)
    : (filters.customer_id ? String(filters.customer_id) : '');
  let custRec = null;
  if (targetCustomerId) {
    mnAuthzRequireCustomerScope_(principal, targetCustomerId);
    custRec = MN_DB.byId('Customers', targetCustomerId);
  }
  const customerUnitPref = custRec && mnCatalogActive_(custRec) ? mnCatalogComputeCustomerUnitPreference_(custRec.customer_id) : null;
  const prefCanon = customerUnitPref ? String(customerUnitPref.effectiveUnitCode || '') : '';
  const targetCType = custRec ? String(custRec.customer_type || 'RETAIL').trim().toUpperCase() : 'RETAIL';
  const effPls = MN_DB.all('PriceLists').filter(pl =>
    mnCatalogActive_(pl) &&
    (!pl.customer_type || String(pl.customer_type).trim().toUpperCase() === targetCType || String(pl.customer_type).trim().toUpperCase() === 'RETAIL') &&
    mnCatalogEffective_(pl.valid_from, pl.valid_to, nowIso)
  ).sort((a, b) =>
    Number(String(b.customer_type || '').toUpperCase() === targetCType) - Number(String(a.customer_type || '').toUpperCase() === targetCType) ||
    (Number(b.priority) || 0) - (Number(a.priority) || 0)
  );
  const plRankById = {};
  effPls.forEach((pl, i) => { plRankById[String(pl.price_list_id)] = { rank: i, code: String(pl.price_list_code || '') }; });
  const refByProd = {};
  const tiersByProd = {};
  MN_DB.all('PriceListItems').forEach(it => {
    if (!mnCatalogActive_(it) || !mnCatalogEffective_(it.valid_from, it.valid_to, nowIso)) return;
    const plMeta = plRankById[String(it.price_list_id)];
    if (!plMeta) return;
    const price = Number(it.unit_price);
    if (!Number.isFinite(price) || price <= 0) return;
    const minQ = it.min_quantity === '' || it.min_quantity == null ? 1 : Number(it.min_quantity);
    const maxQ = it.max_quantity === '' || it.max_quantity == null ? null : Number(it.max_quantity);
    const pid = String(it.product_id);
    const u = unitsById[String(it.unit_id)] || {};
    if (!tiersByProd[pid]) tiersByProd[pid] = [];
    tiersByProd[pid].push({
      rank: plMeta.rank, minQuantity: minQ, maxQuantity: maxQ, unitPrice: price,
      unitId: String(it.unit_id || ''), unitCode: String(u.unit_code || ''),
      unitName: String(u.unit_name || ''), priceListCode: plMeta.code
    });
    if (minQ <= 1 && (!refByProd[pid] || plMeta.rank < refByProd[pid].rank)) {
      refByProd[pid] = { rank: plMeta.rank, price: price };
    }
  });
  return {
    success:true,total:rows.length,offset,limit,
    preferredUnitCode:prefCanon,
    customerUnitPreference:customerUnitPref,
    items:rows.slice(offset,offset+limit).map(row=>{
      const cat = categoriesById[String(row.category_id)];
      const unit = unitsById[String(row.unit_id)];
      const pid = String(row.product_id);
      const rawTiers = tiersByProd[pid] || [];
      const winRank = rawTiers.length ? Math.min.apply(null, rawTiers.map(t => t.rank)) : 0;
      const priceTiers = rawTiers.filter(t => t.rank === winRank)
        .sort((a, b) => a.minQuantity - b.minQuantity || a.unitPrice - b.unitPrice)
        .slice(0, 6)
        .map(t => ({ minQuantity: t.minQuantity, maxQuantity: t.maxQuantity, unitPrice: t.unitPrice, unitCode: t.unitCode, unitName: t.unitName, priceListCode: t.priceListCode }));
      const unitBundle = mnCatalogBuildProductUnitOptions_(row, rawTiers, activeUnitsById);
      const prefOpt = prefCanon
        ? (unitBundle.unitOptions.find(o => o.canonicalCode === prefCanon) || unitBundle.unitOptions.find(o => o.isDefault) || unitBundle.unitOptions[0] || null)
        : (unitBundle.unitOptions.find(o => o.isDefault) || unitBundle.unitOptions[0] || null);
      return {
        productId:row.product_id,sku:row.sku,barcode:row.barcode,
        productName:row.product_name,categoryId:row.category_id,
        categoryCode:cat ? String(cat.category_code || '') : '',
        categoryName:cat ? String(cat.category_name || '') : '',
        categoryDescription:cat ? String(cat.description || '') : '',
        unitId:row.unit_id,
        unitCode:unit ? String(unit.unit_code || '') : '',
        unitName:unit ? String(unit.unit_name || '') : '',
        brand:row.brand,material:row.material,volumeMl:row.volume_ml,
        lengthMm:row.length_mm,widthMm:row.width_mm,heightMm:row.height_mm,
        weightGram:row.weight_gram,cartonQuantity:row.carton_quantity,
        cartonWeightKg:row.carton_weight_kg,description:row.description||'',
        specificationsJson:row.specifications_json||'',
        packaging:unitBundle.packaging,
        unitOptions:unitBundle.unitOptions,
        preferredUnitOption:prefOpt,
        mainImageUrl:row.main_image_url,galleryJson:row.gallery_json||'',
        isFeatured:row.is_featured,createdAt:row.created_at||'',
        refPrice:refByProd[pid]?refByProd[pid].price:(unitBundle.basePrice||null),
        priceTiers:priceTiers
      };
    })
  };
}

/** Status changes are soft-deletes and always retain the historical row. */
function mnCatalogSetStatus_(table, id, status, reason, principal) {
  const permissions = {
    Categories:'PRODUCT.MANAGE',Units:'PRODUCT.MANAGE',Products:'PRODUCT.MANAGE',
    PriceLists:'PRICE.MANAGE',PriceListItems:'PRICE.MANAGE',
    TaxRules:'TAX_RULE.MANAGE',DeliveryFeeRules:'DELIVERY_FEE.MANAGE'
  };
  mnAssert_(Object.prototype.hasOwnProperty.call(permissions,table),'Bảng không được phép đổi trạng thái.');
  mnCatalogRequire_(principal,permissions[table]);
  mnAssert_(['ACTIVE','INACTIVE'].includes(String(status)),'Trạng thái không hợp lệ.');
  mnAssert_(String(reason || '').trim(),'Bắt buộc ghi lý do thay đổi trạng thái.');
  const current=MN_DB.byId(table,id);
  mnAssert_(current,'Không tìm thấy bản ghi cần cập nhật.');
  if (String(current.status)===String(status)) return {success:true,unchanged:true,id};
  if (String(status)==='INACTIVE') {
    if (table==='Categories') {
      mnAssert_(!MN_DB.all('Products').some(row=>
        String(row.category_id)===String(id) && String(row.status)==='ACTIVE'),
        'Không thể ngừng danh mục khi còn sản phẩm hoạt động.');
      mnAssert_(!MN_DB.all('Categories').some(row=>
        String(row.parent_category_id)===String(id) && String(row.status)==='ACTIVE'),
        'Không thể ngừng danh mục khi còn danh mục con hoạt động.');
    }
    if (table==='Units') mnAssert_(!MN_DB.all('Products').some(row=>
      String(row.unit_id)===String(id) && String(row.status)==='ACTIVE'),
      'Không thể ngừng đơn vị khi còn sản phẩm hoạt động.');
  }
  if (String(status)==='ACTIVE') {
    if (table==='Categories' && current.parent_category_id) {
      mnAssert_(mnCatalogActive_(MN_DB.byId('Categories',current.parent_category_id)),
        'Không thể kích hoạt danh mục con khi danh mục cha không hoạt động.');
    }
    if (table==='Products') {
      mnAssert_(mnCatalogActive_(MN_DB.byId('Categories',current.category_id)) &&
        mnCatalogActive_(MN_DB.byId('Units',current.unit_id)),
        'Không thể kích hoạt sản phẩm khi danh mục hoặc đơn vị không hoạt động.');
    }
    if (table==='PriceListItems') {
      const list=MN_DB.byId('PriceLists',current.price_list_id);
      mnAssert_(mnCatalogActive_(list) &&
        mnCatalogActive_(MN_DB.byId('Products',current.product_id)) &&
        mnCatalogActive_(MN_DB.byId('Units',current.unit_id)),
        'Không thể kích hoạt mức giá khi bảng giá/sản phẩm/đơn vị không hoạt động.');
      const conflicts=MN_DB.all('PriceListItems').filter(row=>
        String(row.price_item_id)!==String(id) &&
        String(row.price_list_id)===String(current.price_list_id) &&
        String(row.product_id)===String(current.product_id) &&
        String(row.unit_id)===String(current.unit_id) &&
        String(row.status)==='ACTIVE' &&
        mnCatalogQuantityOverlap_(row,current) &&
        mnCatalogRangeOverlap_(row.valid_from||list.valid_from,row.valid_to||list.valid_to,
          current.valid_from||list.valid_from,current.valid_to||list.valid_to)
      );
      mnAssert_(!conflicts.length,'Không thể kích hoạt vì mức giá bị chồng lấn.');
    }
    if (table==='TaxRules' && current.product_id) {
      mnAssert_(mnCatalogActive_(MN_DB.byId('Products',current.product_id)),
        'Không thể kích hoạt VAT rule cho sản phẩm không hoạt động.');
    }
    if (table==='DeliveryFeeRules') mnAssert_(!current.surcharge_json,
      'Quy tắc có surcharge_json chưa được hỗ trợ tính phí.');
  }
  return MN_DB.update(table,id,{status:String(status)},principal.userId,String(reason).trim());
}


/** Update mutable product attributes; SKU remains an immutable business key. */
function mnCatalogUpdateProduct_(productId, changes, reason, principal) {
  mnCatalogRequire_(principal,'PRODUCT.MANAGE');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật sản phẩm.');
  const old=MN_DB.byId('Products',productId);
  mnAssert_(mnCatalogActive_(old),'Không tìm thấy sản phẩm đang hoạt động.');
  changes=changes||{};
  const allowed=[
    'product_name','barcode','category_id','unit_id','brand','material',
    'volume_ml','length_mm','width_mm','height_mm','weight_gram',
    'carton_quantity','carton_weight_kg','description','specifications_json',
    'main_image_url','gallery_json','is_featured'
  ];
  Object.keys(changes).forEach(key=>mnAssert_(allowed.includes(key),'Không được phép cập nhật trường Products.'+key));
  const patch=Object.assign({},changes);
  if (patch.product_name !== undefined) patch.product_name=mnCatalogText_(patch.product_name,'tên sản phẩm');
  if (patch.category_id !== undefined) {
    const category=MN_DB.byId('Categories',patch.category_id);
    mnAssert_(mnCatalogActive_(category),'Danh mục mới không hoạt động.');
  }
  if (patch.unit_id !== undefined) {
    const unit=MN_DB.byId('Units',patch.unit_id);
    mnAssert_(mnCatalogActive_(unit),'Đơn vị mới không hoạt động.');
  }
  ['volume_ml','length_mm','width_mm','height_mm','weight_gram','carton_quantity','carton_weight_kg'].forEach(key=>{
    if (patch[key] === undefined || patch[key] === '') return;
    patch[key]=Number(patch[key]);
    mnAssert_(Number.isFinite(patch[key]) && patch[key]>=0,key+' không hợp lệ.');
  });
  if (patch.specifications_json !== undefined) patch.specifications_json=mnCatalogJson_(patch.specifications_json,'Thông số sản phẩm');
  if (patch.main_image_url !== undefined) patch.main_image_url=mnCatalogNormalizeMediaUrl_(patch.main_image_url);
  if (patch.gallery_json !== undefined) patch.gallery_json=mnCatalogNormalizeGalleryJson_(patch.gallery_json);
  if (patch.is_featured !== undefined) mnAssert_(typeof patch.is_featured==='boolean','is_featured phải là TRUE/FALSE.');
  mnAssert_(Object.keys(patch).length>0,'Không có trường nào cần cập nhật.');
  return MN_DB.update('Products',productId,patch,principal.userId,String(reason).trim());
}

/** Update display fields while keeping category/unit codes stable. */
function mnCatalogUpdateCategory_(categoryId, changes, reason, principal) {
  mnCatalogRequire_(principal,'PRODUCT.MANAGE');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật danh mục.');
  const old=MN_DB.byId('Categories',categoryId);
  mnAssert_(mnCatalogActive_(old),'Không tìm thấy danh mục đang hoạt động.');
  changes=changes||{};
  const allowed=['category_name','parent_category_id','description','sort_order','image_url'];
  Object.keys(changes).forEach(k=>mnAssert_(allowed.includes(k),'Không được phép cập nhật Categories.'+k));
  const patch=Object.assign({},changes);
  if (patch.category_name!==undefined) patch.category_name=mnCatalogText_(patch.category_name,'tên danh mục');
  if (patch.parent_category_id!==undefined && patch.parent_category_id!=='') {
    let parentId=String(patch.parent_category_id);
    const visited=new Set([String(categoryId)]);
    while (parentId) {
      mnAssert_(!visited.has(parentId),'Không thể tạo vòng lặp phân cấp danh mục.');
      visited.add(parentId);
      const parent=MN_DB.byId('Categories',parentId);
      mnAssert_(mnCatalogActive_(parent),'Danh mục cha không hoạt động.');
      parentId=String(parent.parent_category_id||'');
    }
  }
  if (patch.sort_order!==undefined) {
    patch.sort_order=Number(patch.sort_order);
    mnAssert_(Number.isInteger(patch.sort_order),'sort_order phải là số nguyên.');
  }
  if (patch.image_url!==undefined) patch.image_url=mnCatalogNormalizeMediaUrl_(patch.image_url);
  mnAssert_(Object.keys(patch).length>0,'Không có trường nào cần cập nhật.');
  return MN_DB.update('Categories',categoryId,patch,principal.userId,String(reason).trim());
}

function mnCatalogUpdateUnit_(unitId, changes, reason, principal) {
  mnCatalogRequire_(principal,'PRODUCT.MANAGE');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật đơn vị.');
  const old=MN_DB.byId('Units',unitId);
  mnAssert_(mnCatalogActive_(old),'Không tìm thấy đơn vị đang hoạt động.');
  changes=changes||{};
  const allowed=['unit_name','description'];
  Object.keys(changes).forEach(k=>mnAssert_(allowed.includes(k),'Không được phép cập nhật Units.'+k));
  const patch=Object.assign({},changes);
  if (patch.unit_name!==undefined) patch.unit_name=mnCatalogText_(patch.unit_name,'tên đơn vị');
  mnAssert_(Object.keys(patch).length>0,'Không có trường nào cần cập nhật.');
  return MN_DB.update('Units',unitId,patch,principal.userId,String(reason).trim());
}


/**
 * Customer-safe delivery choices for one of the customer's active addresses.
 * Returns distinct delivery types only; pricing remains server-calculated.
 */
function mnCatalogListCustomerDeliveryOptions_(input,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.CREATE');
  input=input||{};
  const customer=mnCatalogResolveCustomer_(input,principal);
  if (!String(input.address_id||'').trim()) {
    return {success:true,zoneCode:'COUNTER',items:[{deliveryType:'COUNTER_PICKUP'}]};
  }
  const addressId=mnCatalogText_(input.address_id,'địa chỉ giao hàng');
  const address=MN_DB.byId('CustomerAddresses',addressId);
  mnAssert_(address && String(address.customer_id)===String(customer.customer_id) &&
    String(address.status)==='ACTIVE','Địa chỉ giao hàng không thuộc khách hàng hoặc không hoạt động.');
  const zone=mnCatalogResolveDeliveryZone_(address);
  const now=Date.now();
  const rows=MN_DB.all('DeliveryFeeRules').filter(rule=>
    mnCatalogActive_(rule) &&
    (!rule.zone_code || String(rule.zone_code).toUpperCase()===zone) &&
    mnCatalogEffective_(rule.valid_from,rule.valid_to,now)
  );
  const types=[...new Set(rows.map(row=>String(row.delivery_type||'').trim().toUpperCase()).filter(Boolean))].sort();
  return {success:true,zoneCode:zone,items:types.map(type=>({deliveryType:type}))};
}

/** Single-request batch quote for customer checkout and Staff POS. */
function mnCatalogQuoteOrder_(input, principal) {
  mnCatalogRequireAny_(principal, ['PRICE.READ', 'ORDER.CREATE']);
  input = input || {};
  const customer = mnCatalogResolveCustomer_(input, principal);
  mnAssert_(Array.isArray(input.items) && input.items.length > 0 && input.items.length <= 100,
    'Đơn hàng cần từ 1 đến 100 dòng sản phẩm để báo giá.');
  const at = input.at || mnNow_();
  let subtotal = 0, taxTotal = 0, merchandiseTotal = 0;
  const lines = input.items.map((raw, index) => {
    const qty = Number(raw && raw.quantity);
    mnAssert_(Number.isFinite(qty) && qty > 0, 'Số lượng dòng ' + (index + 1) + ' phải lớn hơn 0.');
    const price = mnCatalogQuotePrice_({
      customer_id: customer.customer_id,
      product_id: raw.product_id,
      unit_id: raw.unit_id,
      quantity: qty,
      at: at
    }, principal);
    const gross = Math.round(Number(price.unitPrice) * qty);
    const tax = mnCatalogQuoteTax_({
      customer_id: customer.customer_id,
      product_id: price.productId,
      amount: gross,
      at: at
    }, principal);
    const net = tax.taxIncluded ? gross - Number(tax.taxAmount) : gross;
    const taxAmount = Number(tax.taxAmount);
    const lineTotal = net + taxAmount;
    subtotal += net;
    taxTotal += taxAmount;
    merchandiseTotal += lineTotal;
    return {
      productId: price.productId,
      unitId: price.unitId,
      sku: price.sku,
      productName: price.productName,
      unitCode: price.unitCode,
      quantity: qty,
      unitPrice: Number(price.unitPrice),
      priceListId: price.priceListId,
      priceListCode: price.priceListCode,
      taxRate: Number(tax.taxRatePercent),
      taxIncluded: !!tax.taxIncluded,
      taxAmount: taxAmount,
      lineTotal: lineTotal
    };
  });

  let delivery = null;
  let deliveryFee = 0;
  if (String(input.delivery_type || '').toUpperCase() === 'COUNTER_PICKUP' || (input.address_id && input.delivery_type)) {
    delivery = mnCatalogQuoteDeliveryFee_({
      customer_id: customer.customer_id,
      address_id: input.address_id || '',
      delivery_type: input.delivery_type,
      merchandise_subtotal: subtotal,
      at: at
    }, principal);
    deliveryFee = Number(delivery.deliveryFee || 0);
  }
  return {
    success: true,
    customerId: customer.customer_id,
    customerType: customer.customer_type,
    lines: lines,
    subtotal: subtotal,
    taxTotal: taxTotal,
    merchandiseTotal: merchandiseTotal,
    deliveryFee: deliveryFee,
    grandTotal: merchandiseTotal + deliveryFee,
    delivery: delivery
  };
}

/** Consolidated catalog/pricing/rules read endpoint for Staff POS & Catalog Admin. */
function mnCatalogGetAdminWorkspace_(principal) {
  mnAuthzRequirePrincipal_(principal);
  mnCatalogRequire_(principal, 'PRODUCT.READ');
  mnAssert_(['ADMIN', 'STAFF'].includes(principal.userType), 'Chỉ nhân viên nội bộ được truy cập.');
  const canManage = mnAuthzHasPermission_(principal, 'PRODUCT.MANAGE') || mnAuthzHasRole_(principal, 'ADMIN');
  const canPrice = mnAuthzHasPermission_(principal, 'PRICE.READ') || mnAuthzHasRole_(principal, 'ADMIN');
  const isAdmin = mnAuthzHasRole_(principal, 'ADMIN');

  const categories = MN_DB.all('Categories')
    .filter(c => canManage || mnCatalogActive_(c))
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) ||
      String(a.category_name || '').localeCompare(String(b.category_name || ''), 'vi'))
    .map(c => ({
      categoryId: String(c.category_id), categoryCode: String(c.category_code || ''),
      categoryName: String(c.category_name || ''), parentCategoryId: String(c.parent_category_id || ''),
      description: String(c.description || ''), sortOrder: Number(c.sort_order) || 0,
      imageUrl: String(c.image_url || ''), status: String(c.status || ''),
      createdAt: String(c.created_at || ''), updatedAt: String(c.updated_at || '')
    }));

  const units = MN_DB.all('Units')
    .filter(u => canManage || mnCatalogActive_(u))
    .sort((a, b) => String(a.unit_name || '').localeCompare(String(b.unit_name || ''), 'vi'))
    .map(u => ({
      unitId: String(u.unit_id), unitCode: String(u.unit_code || ''),
      unitName: String(u.unit_name || ''), description: String(u.description || ''),
      status: String(u.status || ''), createdAt: String(u.created_at || '')
    }));

  const priceLists = canPrice ? MN_DB.all('PriceLists').map(pl => ({
    priceListId: String(pl.price_list_id), priceListCode: String(pl.price_list_code || ''),
    priceListName: String(pl.price_list_name || ''), customerType: String(pl.customer_type || ''),
    currency: String(pl.currency || 'VND'), validFrom: String(pl.valid_from || ''),
    validTo: String(pl.valid_to || ''), priority: Number(pl.priority) || 0, status: String(pl.status || '')
  })) : [];

  const priceListItems = canPrice ? MN_DB.all('PriceListItems').map(it => ({
    priceItemId: String(it.price_item_id), priceListId: String(it.price_list_id),
    productId: String(it.product_id), unitId: String(it.unit_id),
    unitPrice: Number(it.unit_price || 0),
    minQuantity: it.min_quantity === '' || it.min_quantity == null ? '' : Number(it.min_quantity),
    maxQuantity: it.max_quantity === '' || it.max_quantity == null ? '' : Number(it.max_quantity),
    validFrom: String(it.valid_from || ''), validTo: String(it.valid_to || ''), status: String(it.status || '')
  })) : [];

  // Map a quick reference retail/base price per product for POS display
  const refPriceByProduct = {};
  if (canPrice) {
    const activePlRank = {};
    priceLists.filter(pl => pl.status === 'ACTIVE').sort((a, b) =>
      Number(!b.customerType || b.customerType === 'RETAIL') - Number(!a.customerType || a.customerType === 'RETAIL') ||
      b.priority - a.priority
    ).forEach((pl, i) => { activePlRank[pl.priceListId] = i; });
    priceListItems.filter(it => it.status === 'ACTIVE' && activePlRank[it.priceListId] !== undefined).forEach(it => {
      const rank = activePlRank[it.priceListId];
      const prev = refPriceByProduct[it.productId];
      if (!prev || rank < prev.rank) refPriceByProduct[it.productId] = { rank, price: it.unitPrice };
    });
  }

  const wsUnitById = {};
  const wsActiveUnitById = {};
  units.forEach(u => {
    wsUnitById[u.unitId] = { unit_id: u.unitId, unit_code: u.unitCode, unit_name: u.unitName, status: u.status };
    if (u.status === 'ACTIVE') wsActiveUnitById[u.unitId] = wsUnitById[u.unitId];
  });
  const wsPlRank = {};
  const wsPlCodeById = {};
  priceLists.forEach((pl, idx) => { wsPlCodeById[pl.priceListId] = pl.priceListCode; });
  priceLists.filter(pl => pl.status === 'ACTIVE').sort((a, b) =>
    Number(!b.customerType || b.customerType === 'RETAIL') - Number(!a.customerType || a.customerType === 'RETAIL') ||
    b.priority - a.priority
  ).forEach((pl, i) => { wsPlRank[pl.priceListId] = i; });
  const wsTiersByProduct = {};
  if (canPrice) {
    priceListItems.filter(it => it.status === 'ACTIVE' && wsPlRank[it.priceListId] !== undefined).forEach(it => {
      const u = wsUnitById[it.unitId] || {};
      if (!wsTiersByProduct[it.productId]) wsTiersByProduct[it.productId] = [];
      wsTiersByProduct[it.productId].push({
        rank: wsPlRank[it.priceListId],
        minQuantity: it.minQuantity === '' ? 1 : Number(it.minQuantity),
        maxQuantity: it.maxQuantity === '' ? null : Number(it.maxQuantity),
        unitPrice: it.unitPrice,
        unitId: it.unitId,
        unitCode: String(u.unit_code || ''),
        unitName: String(u.unit_name || ''),
        priceListCode: String(wsPlCodeById[it.priceListId] || '')
      });
    });
  }

  const products = MN_DB.all('Products')
    .filter(p => canManage || mnCatalogActive_(p))
    .sort((a, b) => String(a.product_name || '').localeCompare(String(b.product_name || ''), 'vi'))
    .map(p => {
      const unitBundle = mnCatalogBuildProductUnitOptions_(p, wsTiersByProduct[String(p.product_id)] || [], wsActiveUnitById);
      return {
        productId: String(p.product_id), sku: String(p.sku || ''), barcode: String(p.barcode || ''),
        productName: String(p.product_name || ''), categoryId: String(p.category_id || ''),
        unitId: String(p.unit_id || ''), brand: String(p.brand || ''), material: String(p.material || ''),
        volumeMl: p.volume_ml === '' || p.volume_ml == null ? '' : Number(p.volume_ml),
        lengthMm: p.length_mm === '' || p.length_mm == null ? '' : Number(p.length_mm),
        widthMm: p.width_mm === '' || p.width_mm == null ? '' : Number(p.width_mm),
        heightMm: p.height_mm === '' || p.height_mm == null ? '' : Number(p.height_mm),
        weightGram: p.weight_gram === '' || p.weight_gram == null ? '' : Number(p.weight_gram),
        cartonQuantity: p.carton_quantity === '' || p.carton_quantity == null ? '' : Number(p.carton_quantity),
        cartonWeightKg: p.carton_weight_kg === '' || p.carton_weight_kg == null ? '' : Number(p.carton_weight_kg),
        description: String(p.description || ''),
        specificationsJson: String(p.specifications_json || ''),
        packaging: unitBundle.packaging,
        unitOptions: unitBundle.unitOptions,
        mainImageUrl: String(p.main_image_url || ''),
        galleryJson: String(p.gallery_json || ''),
        isFeatured: p.is_featured === true, status: String(p.status || ''),
        createdAt: String(p.created_at || ''), updatedAt: String(p.updated_at || ''),
        refPrice: refPriceByProduct[String(p.product_id)] ? refPriceByProduct[String(p.product_id)].price : (unitBundle.basePrice || null)
      };
    });

  let taxRules = [], deliveryFeeRules = [], zoneMap = [], tierRules = [], systemSettings = [];
  if (isAdmin) {
    taxRules = MN_DB.all('TaxRules').map(t => ({
      taxRuleId: String(t.tax_rule_id), ruleName: String(t.rule_name || ''),
      customerType: String(t.customer_type || ''), productId: String(t.product_id || ''),
      taxRate: Number(t.tax_rate || 0), taxIncluded: t.tax_included === true,
      priority: Number(t.priority) || 0, validFrom: String(t.valid_from || ''),
      validTo: String(t.valid_to || ''), status: String(t.status || '')
    }));
    deliveryFeeRules = MN_DB.all('DeliveryFeeRules').map(f => ({
      feeRuleId: String(f.fee_rule_id), ruleName: String(f.rule_name || ''),
      deliveryType: String(f.delivery_type || ''), zoneCode: String(f.zone_code || ''),
      minDistanceKm: f.min_distance_km === '' || f.min_distance_km == null ? '' : Number(f.min_distance_km),
      maxDistanceKm: f.max_distance_km === '' || f.max_distance_km == null ? '' : Number(f.max_distance_km),
      baseFee: Number(f.base_fee || 0),
      feePerKm: f.fee_per_km === '' || f.fee_per_km == null ? '' : Number(f.fee_per_km),
      minFee: f.min_fee === '' || f.min_fee == null ? '' : Number(f.min_fee),
      freeShippingThreshold: f.free_shipping_threshold === '' || f.free_shipping_threshold == null ? '' : Number(f.free_shipping_threshold),
      surchargeJson: String(f.surcharge_json || ''),
      priority: Number(f.priority) || 0,
      validFrom: String(f.valid_from || ''), validTo: String(f.valid_to || ''), status: String(f.status || '')
    }));
    const zmSetting = MN_DB.all('SystemSettings').find(r => r.setting_key === 'DELIVERY_ZONE_MAP');
    if (zmSetting && zmSetting.setting_value) {
      try { zoneMap = (JSON.parse(zmSetting.setting_value).rules || []); } catch (_) { zoneMap = []; }
    }
    tierRules = MN_DB.all('CustomerTierRules').map(r => ({
      tierRuleId: String(r.tier_rule_id || ''), tierCode: String(r.tier_code || ''),
      tierName: String(r.tier_name || ''), minPurchaseAmount: Number(r.min_purchase_amount || 0),
      evaluationPeriod: String(r.evaluation_period || ''), benefitsJson: String(r.benefits_json || ''),
      retentionRulesJson: String(r.retention_rules_json || ''), downgradeRulesJson: String(r.downgrade_rules_json || ''),
      validFrom: String(r.valid_from || ''), validTo: String(r.valid_to || ''), status: String(r.status || '')
    }));
    systemSettings = MN_DB.all('SystemSettings')
      .filter(s => !/SECRET|PEPPER|TOKEN|PASSWORD|PRIVATE|HASH|SALT/i.test(String(s.setting_key || '')))
      .map(s => ({
        settingKey: String(s.setting_key || ''),
        settingGroup: String(s.setting_group || ''),
        valueType: String(s.value_type || ''),
        settingValue: String(s.setting_value || ''),
        description: String(s.description || ''),
        isEditable: s.is_editable === true,
        updatedAt: String(s.updated_at || '')
      }));
  }

  return {
    success: true,
    categories,
    units,
    products,
    priceLists,
    priceListItems,
    taxRules,
    deliveryFeeRules,
    zoneMap,
    tierRules,
    systemSettings
  };
}

function mnCatalogUpdatePriceListItem_(priceItemId, changes, reason, principal) {
  mnCatalogRequire_(principal, 'PRICE.MANAGE');
  mnAssert_(String(reason || '').trim(), 'Bắt buộc ghi lý do cập nhật đơn giá.');
  const old = MN_DB.byId('PriceListItems', priceItemId);
  mnAssert_(old, 'Không tìm thấy dòng đơn giá.', 'NOT_FOUND');
  const list = MN_DB.byId('PriceLists', old.price_list_id);
  mnAssert_(mnCatalogActive_(list), 'Bảng giá không hoạt động.');
  changes = changes || {};
  const allowed = ['unit_price', 'min_quantity', 'max_quantity', 'valid_from', 'valid_to'];
  Object.keys(changes).forEach(k => mnAssert_(allowed.includes(k), 'Không được phép cập nhật PriceListItems.' + k));
  const patch = {};
  if (changes.unit_price !== undefined) patch.unit_price = mnCatalogMoney_(changes.unit_price, 'Đơn giá', true);
  if (changes.min_quantity !== undefined) {
    patch.min_quantity = changes.min_quantity === '' || changes.min_quantity == null ? '' : Number(changes.min_quantity);
    if (patch.min_quantity !== '') mnAssert_(Number.isFinite(patch.min_quantity) && patch.min_quantity > 0, 'Số lượng tối thiểu phải lớn hơn 0.');
  }
  if (changes.max_quantity !== undefined) {
    patch.max_quantity = changes.max_quantity === '' || changes.max_quantity == null ? '' : Number(changes.max_quantity);
    if (patch.max_quantity !== '') mnAssert_(Number.isFinite(patch.max_quantity) && patch.max_quantity > 0, 'Số lượng tối đa phải lớn hơn 0.');
  }
  const effMin = patch.min_quantity !== undefined ? patch.min_quantity : old.min_quantity;
  const effMax = patch.max_quantity !== undefined ? patch.max_quantity : old.max_quantity;
  if (effMin !== '' && effMax !== '' && effMin != null && effMax != null) {
    mnAssert_(Number(effMin) <= Number(effMax), 'Số lượng tối thiểu không được lớn hơn tối đa.');
  }
  if (changes.valid_from !== undefined) patch.valid_from = changes.valid_from || list.valid_from;
  if (changes.valid_to !== undefined) patch.valid_to = changes.valid_to || '';
  const effFrom = patch.valid_from !== undefined ? patch.valid_from : (old.valid_from || list.valid_from);
  const effTo = patch.valid_to !== undefined ? patch.valid_to : (old.valid_to || list.valid_to || '');
  mnAssert_(mnCatalogDateMs_(effFrom, null) >= mnCatalogDateMs_(list.valid_from, null),
    'Ngày hiệu lực chi tiết giá không được trước bảng giá.');
  if (list.valid_to && effTo) {
    mnAssert_(mnCatalogDateMs_(effTo, null) <= mnCatalogDateMs_(list.valid_to, null),
      'Ngày kết thúc chi tiết giá vượt thời hạn bảng giá.');
  }
  if (String(old.status) === 'ACTIVE') {
    const candidate = { min_quantity: effMin, max_quantity: effMax, valid_from: effFrom, valid_to: effTo };
    const conflicts = MN_DB.all('PriceListItems').filter(row =>
      String(row.price_item_id) !== String(priceItemId) &&
      String(row.price_list_id) === String(old.price_list_id) &&
      String(row.product_id) === String(old.product_id) &&
      String(row.unit_id) === String(old.unit_id) &&
      String(row.status) === 'ACTIVE' &&
      mnCatalogQuantityOverlap_(row, candidate) &&
      mnCatalogRangeOverlap_(row.valid_from || list.valid_from, row.valid_to || list.valid_to,
        candidate.valid_from, candidate.valid_to)
    );
    mnAssert_(!conflicts.length, 'Khoảng số lượng/thời gian bị chồng lấn với một mức giá đang hoạt động.');
  }
  mnAssert_(Object.keys(patch).length > 0, 'Không có trường nào cần cập nhật.');
  return MN_DB.update('PriceListItems', priceItemId, patch, principal.userId, String(reason).trim());
}

/**
 * High-speed atomic bulk upsert for tightly linked catalog & pricing records:
 *   entity_type: 'CATEGORIES' | 'UNITS' | 'PRODUCTS' | 'PRICES'
 * Runs under a single MN_DB.withLock() using batchInsertUnlocked_ / batchUpdateUnlocked_
 * and auto-normalizes Google Drive image links into responsive CDN URLs.
 */
function mnCatalogBulkUpsert_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  input = input || {};
  const entityType = String(input.entity_type || '').trim().toUpperCase();
  mnAssert_(['CATEGORIES', 'UNITS', 'PRODUCTS', 'PRICES'].includes(entityType),
    'entity_type nhập hàng loạt phải là CATEGORIES, UNITS, PRODUCTS hoặc PRICES.');
  if (entityType === 'PRICES') mnCatalogRequire_(principal, 'PRICE.MANAGE');
  else mnCatalogRequire_(principal, 'PRODUCT.MANAGE');

  const rows = Array.isArray(input.rows) ? input.rows : [];
  mnAssert_(rows.length > 0 && rows.length <= 300, 'Số dòng nhập hàng loạt phải từ 1 đến 300.');
  const reason = String(input.reason || ('Bulk upsert ' + entityType)).trim();

  return MN_DB.withLock(() => {
    const now = mnNow_();
    let created = 0, updated = 0, linkedPrices = 0;
    const skipped = [];
    const results = [];

    if (entityType === 'CATEGORIES') {
      const existingCats = MN_DB.all('Categories');
      const byCode = {};
      const byId = {};
      existingCats.forEach(c => {
        byCode[String(c.category_code || '').trim().toUpperCase()] = c;
        byId[String(c.category_id)] = c;
      });

      const staged = [];
      rows.forEach((raw, idx) => {
        const code = String(raw.category_code || raw.code || '').trim().toUpperCase();
        const name = String(raw.category_name || raw.name || '').trim();
        if (!code || !name) {
          skipped.push({ row: idx + 1, reason: 'Thiếu mã hoặc tên danh mục' });
          return;
        }
        const ex = byCode[code];
        const categoryId = ex ? ex.category_id : mnId_();
        const sortOrder = (raw.sort_order !== '' && raw.sort_order != null && Number.isInteger(Number(raw.sort_order)))
          ? Number(raw.sort_order)
          : (ex ? Number(ex.sort_order || 0) : 0);
        const parentRaw = String(raw.parent_category_id || raw.parent_code || '').trim();
        const item = {
          row: idx + 1, code, name, existing: ex || null, categoryId,
          parentRaw: ['NULL', 'NONE', '-', '—'].includes(parentRaw.toUpperCase()) ? '' : parentRaw,
          description: raw.description != null ? String(raw.description) : (ex ? String(ex.description || '') : ''),
          image_url: raw.image_url !== undefined ? mnCatalogNormalizeMediaUrl_(raw.image_url) : (ex ? String(ex.image_url || '') : ''),
          sort_order: sortOrder,
          status: ['ACTIVE', 'INACTIVE'].includes(String(raw.status || '').toUpperCase()) ? String(raw.status).toUpperCase() : (ex ? ex.status : 'ACTIVE')
        };
        staged.push(item);
      });

      let pending = staged.slice();
      let guard = 0;
      while (pending.length && guard < 12) {
        guard++;
        const nextPending = [];
        const waveInserts = [];
        const waveUpdates = [];
        const resolvedThisWave = [];

        pending.forEach(item => {
          let parentId = '';
          if (item.parentRaw) {
            const par = byId[item.parentRaw] || byCode[item.parentRaw.toUpperCase()];
            if (!par) {
              nextPending.push(item);
              return;
            }
            mnAssert_(String(par.status) === 'ACTIVE',
              'Dòng ' + item.row + ' (' + item.code + '): danh mục cha "' + item.parentRaw + '" không hoạt động.');
            mnAssert_(String(par.category_id) !== String(item.categoryId),
              'Danh mục ' + item.code + ' không thể chọn chính nó làm danh mục cha.');
            parentId = par.category_id;
          }
          if (item.existing) {
            waveUpdates.push({
              id: item.existing.category_id,
              changes: {
                category_name: item.name,
                parent_category_id: parentId,
                description: item.description,
                image_url: item.image_url,
                sort_order: item.sort_order,
                status: item.status
              }
            });
            updated++;
          } else {
            const rec = {
              category_id: item.categoryId,
              category_code: item.code,
              category_name: item.name,
              parent_category_id: parentId,
              description: item.description,
              sort_order: item.sort_order,
              image_url: item.image_url,
              status: item.status,
              created_at: now,
              created_by: principal.userId,
              updated_at: now,
              updated_by: principal.userId
            };
            waveInserts.push(rec);
            created++;
          }
          resolvedThisWave.push(item);
          results.push({ categoryId: item.categoryId, categoryCode: item.code, action: item.existing ? 'UPDATED' : 'CREATED' });
        });

        mnAssert_(resolvedThisWave.length > 0,
          'Không tìm thấy danh mục cha cho: ' + nextPending.map(x => x.code + ' (' + x.parentRaw + ')').slice(0, 4).join(', '));
        if (waveInserts.length) MN_DB.batchInsertUnlocked_('Categories', waveInserts, principal.userId);
        if (waveUpdates.length) MN_DB.batchUpdateUnlocked_('Categories', waveUpdates, principal.userId, reason);
        resolvedThisWave.forEach(item => {
          const obj = { category_id: item.categoryId, category_code: item.code, category_name: item.name, status: item.status };
          byCode[item.code] = obj;
          byId[String(item.categoryId)] = obj;
        });
        pending = nextPending;
      }
      mnAssert_(!pending.length, 'Cây danh mục quá sâu (>12 cấp) hoặc bị vòng lặp.');
    } else if (entityType === 'UNITS') {
      const byCode = {};
      MN_DB.all('Units').forEach(u => { byCode[String(u.unit_code || '').trim().toUpperCase()] = u; });
      const inserts = [];
      const updates = [];
      rows.forEach((raw, idx) => {
        const code = String(raw.unit_code || raw.code || '').trim().toUpperCase();
        const name = String(raw.unit_name || raw.name || '').trim();
        if (!code || !name) {
          skipped.push({ row: idx + 1, reason: 'Thiếu mã hoặc tên đơn vị' });
          return;
        }
        const ex = byCode[code];
        if (ex) {
          updates.push({
            id: ex.unit_id,
            changes: {
              unit_name: name,
              description: raw.description != null ? String(raw.description) : String(ex.description || '')
            }
          });
          updated++;
          results.push({ unitId: ex.unit_id, unitCode: code, action: 'UPDATED' });
        } else {
          const unitId = mnId_();
          const rowObj = {
            unit_id: unitId,
            unit_code: code,
            unit_name: name,
            description: String(raw.description || ''),
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          inserts.push(rowObj);
          byCode[code] = rowObj;
          created++;
          results.push({ unitId: unitId, unitCode: code, action: 'CREATED' });
        }
      });
      if (inserts.length) MN_DB.batchInsertUnlocked_('Units', inserts, principal.userId);
      if (updates.length) MN_DB.batchUpdateUnlocked_('Units', updates, principal.userId, reason);
    } else if (entityType === 'PRODUCTS') {
      const cats = MN_DB.all('Categories').filter(mnCatalogActive_);
      const units = MN_DB.all('Units').filter(mnCatalogActive_);
      const pls = MN_DB.all('PriceLists').filter(mnCatalogActive_);
      const catByKey = {};
      cats.forEach(c => {
        catByKey[String(c.category_id)] = c;
        catByKey[String(c.category_code || '').trim().toUpperCase()] = c;
      });
      const unitByKey = {};
      units.forEach(u => {
        unitByKey[String(u.unit_id)] = u;
        unitByKey[String(u.unit_code || '').trim().toUpperCase()] = u;
      });
      const plByKey = {};
      pls.forEach(l => {
        plByKey[String(l.price_list_id)] = l;
        plByKey[String(l.price_list_code || '').trim().toUpperCase()] = l;
      });
      const prodBySku = {};
      MN_DB.all('Products').forEach(p => { prodBySku[String(p.sku || '').trim().toUpperCase()] = p; });

      const defCatKey = String(input.default_category_id || '').trim();
      const defUnitKey = String(input.default_unit_id || '').trim();
      const defPlKey = String(input.default_price_list_id || '').trim();
      const multiUnitPriceKeys = ['price_cai', 'price_hop', 'price_lo', 'price_thung', 'gia_cai', 'gia_hop', 'gia_lo', 'gia_thung'];
      const hasInlinePrices = rows.some(r =>
        (r.unit_price !== undefined && r.unit_price !== '') ||
        multiUnitPriceKeys.some(k => r[k] !== undefined && r[k] !== '')
      );
      if (hasInlinePrices) {
        mnCatalogRequire_(principal, 'PRICE.MANAGE');
        if (rows.some(r => multiUnitPriceKeys.some(k => r[k] !== undefined && r[k] !== ''))) {
          mnCatalogEnsureStandardUnitsUnlocked_(unitByKey, principal.userId, now);
        }
        if (!pls.length) {
          const defPlId = mnId_();
          const defPlObj = {
            price_list_id: defPlId,
            price_list_code: 'PL-RETAIL',
            price_list_name: 'Bảng giá bán lẻ mặc định',
            customer_type: '',
            currency: 'VND',
            valid_from: now,
            valid_to: '',
            priority: 1,
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          MN_DB.batchInsertUnlocked_('PriceLists', [defPlObj], principal.userId);
          pls.push(defPlObj);
          plByKey[defPlId] = defPlObj;
          plByKey['PL-RETAIL'] = defPlObj;
        }
      }

      const prodInserts = [];
      const prodUpdates = [];
      const priceRequests = [];

      rows.forEach((raw, idx) => {
        const sku = String(raw.sku || raw.code || '').trim().toUpperCase();
        const name = String(raw.product_name || raw.name || '').trim();
        if (!sku || !name) {
          skipped.push({ row: idx + 1, reason: 'Thiếu SKU hoặc tên sản phẩm' });
          return;
        }
        const ex = prodBySku[sku];
        const catKey = String(raw.category_id || raw.category_code || defCatKey || '').trim();
        const unitKey = String(raw.unit_id || raw.unit_code || defUnitKey || '').trim();
        const cat = (catKey && (catByKey[catKey] || catByKey[catKey.toUpperCase()])) || (ex ? catByKey[String(ex.category_id)] : null);
        const unit = (unitKey && (unitByKey[unitKey] || unitByKey[unitKey.toUpperCase()])) || (ex ? unitByKey[String(ex.unit_id)] : null);
        if (!cat || !unit) {
          skipped.push({ row: idx + 1, sku, reason: !cat ? ('Không tìm thấy danh mục "' + catKey + '"') : ('Không tìm thấy ĐVT "' + unitKey + '"') });
          return;
        }

        const numField = (key, fallbackVal) => {
          if (raw[key] === undefined) return fallbackVal;
          if (raw[key] === '' || raw[key] == null) return '';
          const n = Number(raw[key]);
          mnAssert_(Number.isFinite(n) && n >= 0, 'Dòng ' + (idx + 1) + ' (' + sku + '): ' + key + ' không hợp lệ.');
          return n;
        };

        const mainImg = raw.main_image_url !== undefined
          ? mnCatalogNormalizeMediaUrl_(raw.main_image_url)
          : (ex ? String(ex.main_image_url || '') : '');
        const galJson = raw.gallery_json !== undefined
          ? mnCatalogNormalizeGalleryJson_(raw.gallery_json)
          : (ex ? String(ex.gallery_json || '') : '');
        const rawSpecInput = raw.specifications_json !== undefined
          ? mnCatalogJson_(raw.specifications_json, 'Thông số sản phẩm')
          : (ex ? String(ex.specifications_json || '') : '');
        const mergedBulkPack = mnCatalogMergePackagingIntoSpec_(rawSpecInput, {
          pack_spec: raw.pack_spec !== undefined ? raw.pack_spec : raw.quy_cach,
          pieces_per_box: raw.pieces_per_box,
          boxes_per_carton: raw.boxes_per_carton,
          pieces_per_carton: raw.pieces_per_carton !== undefined ? raw.pieces_per_carton : raw.carton_quantity,
          pieces_per_dozen: raw.pieces_per_dozen
        });
        const specJson = mergedBulkPack.specJson;
        const autoCartonQty = raw.carton_quantity !== undefined && raw.carton_quantity !== ''
          ? numField('carton_quantity', '')
          : (mergedBulkPack.piecesPerCarton || (ex ? ex.carton_quantity : ''));
        const isFeatured = raw.is_featured !== undefined
          ? (raw.is_featured === true || String(raw.is_featured).toUpperCase() === 'TRUE' || String(raw.is_featured) === '1')
          : (ex ? ex.is_featured === true : false);

        const productId = ex ? ex.product_id : mnId_();
        if (ex) {
          prodUpdates.push({
            id: productId,
            changes: {
              product_name: name,
              barcode: raw.barcode !== undefined ? String(raw.barcode || '') : String(ex.barcode || ''),
              category_id: cat.category_id,
              unit_id: unit.unit_id,
              brand: raw.brand !== undefined ? String(raw.brand || '') : String(ex.brand || ''),
              material: raw.material !== undefined ? String(raw.material || '') : String(ex.material || ''),
              volume_ml: numField('volume_ml', ex.volume_ml),
              length_mm: numField('length_mm', ex.length_mm),
              width_mm: numField('width_mm', ex.width_mm),
              height_mm: numField('height_mm', ex.height_mm),
              weight_gram: numField('weight_gram', ex.weight_gram),
              carton_quantity: autoCartonQty,
              carton_weight_kg: numField('carton_weight_kg', ex.carton_weight_kg),
              description: raw.description !== undefined ? String(raw.description || '') : String(ex.description || ''),
              specifications_json: specJson,
              main_image_url: mainImg,
              gallery_json: galJson,
              is_featured: isFeatured
            }
          });
          updated++;
        } else {
          const rowObj = {
            product_id: productId,
            sku: sku,
            barcode: String(raw.barcode || ''),
            product_name: name,
            category_id: cat.category_id,
            unit_id: unit.unit_id,
            brand: String(raw.brand || ''),
            material: String(raw.material || ''),
            volume_ml: numField('volume_ml', ''),
            length_mm: numField('length_mm', ''),
            width_mm: numField('width_mm', ''),
            height_mm: numField('height_mm', ''),
            weight_gram: numField('weight_gram', ''),
            carton_quantity: autoCartonQty,
            carton_weight_kg: numField('carton_weight_kg', ''),
            description: String(raw.description || ''),
            specifications_json: specJson,
            main_image_url: mainImg,
            gallery_json: galJson,
            is_featured: isFeatured,
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          prodInserts.push(rowObj);
          prodBySku[sku] = rowObj;
          created++;
        }

        const plKey = String(raw.price_list_id || raw.price_list_code || defPlKey || '').trim();
        const targetPl = plByKey[plKey] || plByKey[plKey.toUpperCase()] || pls[0];
        if (targetPl && raw.unit_price !== undefined && raw.unit_price !== '') {
          const unitPrice = mnCatalogMoney_(raw.unit_price, 'Đơn giá dòng ' + (idx + 1), true);
          priceRequests.push({
            price_list_id: targetPl.price_list_id,
            product_id: productId,
            unit_id: unit.unit_id,
            unit_price: unitPrice,
            min_quantity: raw.min_quantity === '' || raw.min_quantity == null ? 1 : Number(raw.min_quantity),
            max_quantity: raw.max_quantity === '' || raw.max_quantity == null ? '' : Number(raw.max_quantity)
          });
        }
        if (targetPl) {
          [['CAI', ['price_cai', 'gia_cai']], ['HOP', ['price_hop', 'gia_hop']], ['LO', ['price_lo', 'gia_lo']], ['THUNG', ['price_thung', 'gia_thung']]].forEach(([uCode, keys]) => {
            const kFound = keys.find(k => raw[k] !== undefined && raw[k] !== '');
            const uRow = kFound ? unitByKey[uCode] : null;
            if (kFound && uRow) {
              priceRequests.push({
                price_list_id: targetPl.price_list_id,
                product_id: productId,
                unit_id: uRow.unit_id,
                unit_price: mnCatalogMoney_(raw[kFound], 'Đơn giá ' + uCode + ' dòng ' + (idx + 1), true),
                min_quantity: 1,
                max_quantity: ''
              });
            }
          });
        }
        results.push({ productId: productId, sku: sku, action: ex ? 'UPDATED' : 'CREATED' });
      });

      if (prodInserts.length) MN_DB.batchInsertUnlocked_('Products', prodInserts, principal.userId);
      if (prodUpdates.length) MN_DB.batchUpdateUnlocked_('Products', prodUpdates, principal.userId, reason);

      if (priceRequests.length) {
        const allPlItems = MN_DB.all('PriceListItems');
        const priceInserts = [];
        const priceUpdates = [];
        priceRequests.forEach(req => {
          const match = allPlItems.find(it =>
            String(it.price_list_id) === String(req.price_list_id) &&
            String(it.product_id) === String(req.product_id) &&
            String(it.unit_id) === String(req.unit_id) &&
            String(it.status) === 'ACTIVE' &&
            Number(it.min_quantity === '' ? 1 : it.min_quantity) === Number(req.min_quantity) &&
            String(it.max_quantity == null ? '' : it.max_quantity) === String(req.max_quantity)
          );
          if (match) {
            priceUpdates.push({ id: match.price_item_id, changes: { unit_price: req.unit_price } });
          } else {
            const pliId = mnId_();
            const rowObj = {
              price_item_id: pliId,
              price_list_id: req.price_list_id,
              product_id: req.product_id,
              unit_id: req.unit_id,
              unit_price: req.unit_price,
              min_quantity: req.min_quantity,
              max_quantity: req.max_quantity,
              valid_from: '',
              valid_to: '',
              status: 'ACTIVE',
              created_at: now,
              created_by: principal.userId,
              updated_at: now,
              updated_by: principal.userId
            };
            priceInserts.push(rowObj);
            allPlItems.push(rowObj);
          }
          linkedPrices++;
        });
        if (priceInserts.length) MN_DB.batchInsertUnlocked_('PriceListItems', priceInserts, principal.userId);
        if (priceUpdates.length) MN_DB.batchUpdateUnlocked_('PriceListItems', priceUpdates, principal.userId, reason);
      }
    } else if (entityType === 'PRICES') {
      const pls = MN_DB.all('PriceLists').filter(mnCatalogActive_);
      const plByKey = {};
      pls.forEach(l => {
        plByKey[String(l.price_list_id)] = l;
        plByKey[String(l.price_list_code || '').trim().toUpperCase()] = l;
      });
      const defPlKey = String(input.price_list_id || input.price_list_code || input.default_price_list_id || '').trim();
      const prodByKey = {};
      MN_DB.all('Products').filter(mnCatalogActive_).forEach(p => {
        prodByKey[String(p.product_id)] = p;
        prodByKey[String(p.sku || '').trim().toUpperCase()] = p;
      });
      const unitByKey = {};
      MN_DB.all('Units').filter(mnCatalogActive_).forEach(u => {
        unitByKey[String(u.unit_id)] = u;
        unitByKey[String(u.unit_code || '').trim().toUpperCase()] = u;
      });

      const allPlItems = MN_DB.all('PriceListItems').slice();
      const priceInserts = [];
      const priceUpdates = [];

      rows.forEach((raw, idx) => {
        const plKey = String(raw.price_list_id || raw.price_list_code || defPlKey || '').trim();
        const list = plByKey[plKey] || plByKey[plKey.toUpperCase()];
        mnAssert_(list, 'Dòng ' + (idx + 1) + ': không tìm thấy bảng giá "' + plKey + '".');
        const pKey = String(raw.product_id || raw.sku || raw.code || '').trim();
        const prod = prodByKey[pKey] || prodByKey[pKey.toUpperCase()];
        if (!prod) {
          skipped.push({ row: idx + 1, sku: pKey, reason: 'Không tìm thấy sản phẩm' });
          return;
        }
        const uKey = String(raw.unit_id || raw.unit_code || prod.unit_id || '').trim();
        const unit = unitByKey[uKey] || unitByKey[uKey.toUpperCase()];
        mnAssert_(unit, 'Dòng ' + (idx + 1) + ' (' + prod.sku + '): ĐVT không hợp lệ.');

        const unitPrice = mnCatalogMoney_(raw.unit_price !== undefined ? raw.unit_price : raw.value, 'Đơn giá ' + prod.sku, true);
        const minQty = raw.min_quantity === '' || raw.min_quantity == null ? 1 : Number(raw.min_quantity);
        const maxQty = raw.max_quantity === '' || raw.max_quantity == null ? '' : Number(raw.max_quantity);
        mnAssert_(Number.isFinite(minQty) && minQty >= 1, 'min_quantity không hợp lệ tại ' + prod.sku);
        if (maxQty !== '') mnAssert_(Number.isFinite(maxQty) && maxQty >= minQty, 'max_quantity phải >= min_quantity tại ' + prod.sku);

        const validFrom = String(raw.valid_from || '');
        const validTo = String(raw.valid_to || '');
        const existing = allPlItems.find(it =>
          String(it.price_list_id) === String(list.price_list_id) &&
          String(it.product_id) === String(prod.product_id) &&
          String(it.unit_id) === String(unit.unit_id) &&
          String(it.status) === 'ACTIVE' &&
          Number(it.min_quantity === '' ? 1 : it.min_quantity) === minQty &&
          String(it.max_quantity == null ? '' : it.max_quantity) === String(maxQty)
        );
        if (existing) {
          priceUpdates.push({
            id: existing.price_item_id,
            changes: { unit_price: unitPrice, valid_from: validFrom || existing.valid_from || '', valid_to: validTo || existing.valid_to || '' }
          });
          updated++;
          results.push({ priceItemId: existing.price_item_id, sku: prod.sku, action: 'UPDATED' });
        } else {
          const cand = {
            price_list_id: list.price_list_id, product_id: prod.product_id, unit_id: unit.unit_id,
            min_quantity: minQty, max_quantity: maxQty, valid_from: validFrom, valid_to: validTo
          };
          const conflicts = allPlItems.filter(row =>
            String(row.price_list_id) === String(list.price_list_id) &&
            String(row.product_id) === String(prod.product_id) &&
            String(row.unit_id) === String(unit.unit_id) &&
            String(row.status) === 'ACTIVE' &&
            mnCatalogQuantityOverlap_(row, cand) &&
            mnCatalogRangeOverlap_(row.valid_from || list.valid_from, row.valid_to || list.valid_to,
              validFrom || list.valid_from, validTo || list.valid_to)
          );
          mnAssert_(!conflicts.length, 'Dòng ' + (idx + 1) + ' (' + prod.sku + '): khoảng SL/thời gian bị chồng lấn.');
          const pliId = mnId_();
          const rowObj = {
            price_item_id: pliId,
            price_list_id: list.price_list_id,
            product_id: prod.product_id,
            unit_id: unit.unit_id,
            unit_price: unitPrice,
            min_quantity: minQty,
            max_quantity: maxQty,
            valid_from: validFrom,
            valid_to: validTo,
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          priceInserts.push(rowObj);
          allPlItems.push(rowObj);
          created++;
          results.push({ priceItemId: pliId, sku: prod.sku, action: 'CREATED' });
        }
      });

      if (priceInserts.length) MN_DB.batchInsertUnlocked_('PriceListItems', priceInserts, principal.userId);
      if (priceUpdates.length) MN_DB.batchUpdateUnlocked_('PriceListItems', priceUpdates, principal.userId, reason);
    }

    mnCatalogInvalidateStorefrontCache_();
    return {
      success: true,
      entityType: entityType,
      created: created,
      updated: updated,
      linkedPrices: linkedPrices,
      skippedCount: skipped.length,
      skipped: skipped,
      items: results
    };
  });
}


/** Canonicalizes packaging unit codes / Vietnamese labels into CAI, HOP, LO, THUNG, or upper raw. */
function mnCatalogNormalizeUnitCode_(raw) {
  const s = String(raw || '').trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9]+/g, '');
  if (!s) return '';
  if (['CAI', 'CHIEC', 'LY', 'COC', 'CHAI', 'PC', 'PCS', 'PIECE', 'UNIT'].includes(s)) return 'CAI';
  if (['HOP', 'BOX', 'PACK', 'H'].includes(s)) return 'HOP';
  if (['LO', 'TA', 'DOZ', 'DOZEN'].includes(s)) return 'LO';
  if (['THUNG', 'CTN', 'CARTON', 'THG', 'T'].includes(s)) return 'THUNG';
  return s;
}

/** Parses packaging specs like "6 x 12 = 72", "12x18=216", "1 hộp 6 cái, 1 thùng 12 hộp", "1 lố = 12 cái". */
function mnCatalogParsePackSpecText_(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return null;
  const out = {};
  const mTri = txt.match(/(\d+(?:[.,]\d+)?)\s*[xX*×]\s*(\d+(?:[.,]\d+)?)(?:\s*=\s*(\d+(?:[.,]\d+)?))?/);
  if (mTri) {
    const a = Number(String(mTri[1]).replace(',', '.'));
    const b = Number(String(mTri[2]).replace(',', '.'));
    const c = mTri[3] ? Number(String(mTri[3]).replace(',', '.')) : (a * b);
    if (Number.isFinite(a) && a > 0) out.piecesPerBox = Math.round(a * 1000) / 1000;
    if (Number.isFinite(b) && b > 0) out.boxesPerCarton = Math.round(b * 1000) / 1000;
    if (Number.isFinite(c) && c > 0) out.piecesPerCarton = Math.round(c * 1000) / 1000;
    if (out.piecesPerBox && out.boxesPerCarton && out.piecesPerCarton) {
      out.formula = out.piecesPerBox + ' × ' + out.boxesPerCarton + ' = ' + out.piecesPerCarton;
    }
    return out;
  }
  const mDoz = txt.match(/1\s*(?:l[oố]|doz)\s*[=:]?\s*(\d+)/i);
  if (mDoz && Number(mDoz[1]) > 0) out.piecesPerDozen = Number(mDoz[1]);
  const mBox = txt.match(/1\s*h[oộ]p\s*[=:]?\s*(\d+)\s*(?:c[aá]i|ly|chi[eế]c)/i);
  if (mBox && Number(mBox[1]) > 0) out.piecesPerBox = Number(mBox[1]);
  const mCtnBox = txt.match(/1\s*th[uù]ng\s*[=:]?\s*(\d+)\s*h[oộ]p/i);
  if (mCtnBox && Number(mCtnBox[1]) > 0) out.boxesPerCarton = Number(mCtnBox[1]);
  const mCtnPcs = txt.match(/(\d+)\s*(?:c[aá]i|ly|chi[eế]c)\s*(?:1\s*th[uù]ng|\/\s*th[uù]ng)/i) ||
                    txt.match(/1\s*th[uù]ng\s*[=:]?\s*(\d+)\s*(?:c[aá]i|ly|chi[eế]c)/i);
  if (mCtnPcs && Number(mCtnPcs[1]) > 0) out.piecesPerCarton = Number(mCtnPcs[1]);
  if (!out.piecesPerCarton && out.piecesPerBox && out.boxesPerCarton) {
    out.piecesPerCarton = out.piecesPerBox * out.boxesPerCarton;
  }
  if (out.piecesPerBox && out.boxesPerCarton && out.piecesPerCarton) {
    out.formula = out.piecesPerBox + ' × ' + out.boxesPerCarton + ' = ' + out.piecesPerCarton;
  } else if (out.piecesPerCarton) {
    out.formula = '1 Thùng = ' + out.piecesPerCarton + ' Cái';
  }
  return Object.keys(out).length ? out : null;
}

/** Merges packaging input / pack_spec into existing specifications_json while preserving custom & i18n keys. */
function mnCatalogMergePackagingIntoSpec_(rawSpecJson, pkgInput) {
  let obj = {};
  if (rawSpecJson) {
    try {
      const parsed = typeof rawSpecJson === 'string' ? JSON.parse(rawSpecJson) : rawSpecJson;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = Object.assign({}, parsed);
    } catch (_) {}
  }
  const srcPkg = (obj.packaging && typeof obj.packaging === 'object') ? obj.packaging : {};
  const parsedSpec = mnCatalogParsePackSpecText_(pkgInput && (pkgInput.pack_spec || pkgInput.formula || pkgInput.quy_cach));
  const pickPos = (v, fallback) => {
    if (v === '' || v === null || v === undefined) return fallback;
    const n = Number(v);
    mnAssert_(Number.isFinite(n) && n > 0, 'Hệ số quy cách đóng gói phải lớn hơn 0.');
    return Math.round(n * 1000) / 1000;
  };
  const piecesPerBox = pickPos(pkgInput && (pkgInput.pieces_per_box !== undefined ? pkgInput.pieces_per_box : pkgInput.piecesPerBox),
    (parsedSpec && parsedSpec.piecesPerBox) || Number(srcPkg.pieces_per_box || srcPkg.piecesPerBox) || null);
  const boxesPerCarton = pickPos(pkgInput && (pkgInput.boxes_per_carton !== undefined ? pkgInput.boxes_per_carton : pkgInput.boxesPerCarton),
    (parsedSpec && parsedSpec.boxesPerCarton) || Number(srcPkg.boxes_per_carton || srcPkg.boxesPerCarton) || null);
  let piecesPerCarton = pickPos(pkgInput && (pkgInput.pieces_per_carton !== undefined ? pkgInput.pieces_per_carton : pkgInput.piecesPerCarton),
    (parsedSpec && parsedSpec.piecesPerCarton) || Number(srcPkg.pieces_per_carton || srcPkg.piecesPerCarton) || null);
  if (!piecesPerCarton && piecesPerBox && boxesPerCarton) {
    piecesPerCarton = Math.round(piecesPerBox * boxesPerCarton * 1000) / 1000;
  }
  const piecesPerDozen = pickPos(pkgInput && (pkgInput.pieces_per_dozen !== undefined ? pkgInput.pieces_per_dozen : pkgInput.piecesPerDozen),
    (parsedSpec && parsedSpec.piecesPerDozen) || Number(srcPkg.pieces_per_dozen || srcPkg.piecesPerDozen) || 12);

  const hasAny = !!(piecesPerBox || boxesPerCarton || piecesPerCarton);
  let formula = '';
  if (piecesPerBox && boxesPerCarton && piecesPerCarton) {
    formula = piecesPerBox + ' × ' + boxesPerCarton + ' = ' + piecesPerCarton;
  } else if (parsedSpec && parsedSpec.formula) {
    formula = parsedSpec.formula;
  } else if (piecesPerCarton) {
    formula = piecesPerCarton + ' cái / thùng';
  }
  if (hasAny) {
    obj.packaging = {
      pieces_per_box: piecesPerBox || '',
      boxes_per_carton: boxesPerCarton || '',
      pieces_per_carton: piecesPerCarton || '',
      pieces_per_dozen: piecesPerDozen || 12,
      formula: formula
    };
    if (formula) obj.quy_cach = formula;
  }
  return {
    specJson: Object.keys(obj).length ? JSON.stringify(obj) : String(rawSpecJson || ''),
    packaging: hasAny ? obj.packaging : null,
    piecesPerCarton: piecesPerCarton || ''
  };
}

function mnCatalogParsePackagingFromProduct_(product, baseUnitCode) {
  let specs = {};
  if (product && product.specifications_json) {
    try {
      const p = typeof product.specifications_json === 'string'
        ? JSON.parse(product.specifications_json)
        : product.specifications_json;
      if (p && typeof p === 'object' && !Array.isArray(p)) specs = p;
    } catch (_) {}
  }
  const nested = (specs.packaging && typeof specs.packaging === 'object') ? specs.packaging : {};
  const fromText = mnCatalogParsePackSpecText_(
    specs.pack_spec || specs.quy_cach || specs.packaging_formula ||
    (typeof specs.packaging === 'string' ? specs.packaging : '') || ''
  ) || {};
  const rawPpb = Number(nested.pieces_per_box || nested.piecesPerBox || fromText.piecesPerBox || 0);
  const rawBpc = Number(nested.boxes_per_carton || nested.boxesPerCarton || fromText.boxesPerCarton || 0);
  const rawPpd = Number(nested.pieces_per_dozen || nested.piecesPerDozen || fromText.piecesPerDozen || 12);
  let rawPpc = Number(nested.pieces_per_carton || nested.piecesPerCarton || fromText.piecesPerCarton || (product && product.carton_quantity) || 0);
  if (!(rawPpc > 0) && rawPpb > 0 && rawBpc > 0) rawPpc = Math.round(rawPpb * rawBpc * 1000) / 1000;

  const piecesPerBox = rawPpb > 0 ? rawPpb : null;
  const boxesPerCarton = rawBpc > 0 ? rawBpc : null;
  const piecesPerCarton = rawPpc > 0 ? rawPpc : null;
  const piecesPerDozen = rawPpd > 0 ? rawPpd : 12;
  const hasPackaging = !!(piecesPerBox || boxesPerCarton || piecesPerCarton);
  let formula = String(nested.formula || nested.pack_spec || fromText.formula || specs.quy_cach || '').trim();
  if (!formula && piecesPerBox && boxesPerCarton && piecesPerCarton) {
    formula = piecesPerBox + ' × ' + boxesPerCarton + ' = ' + piecesPerCarton;
  } else if (!formula && piecesPerCarton) {
    formula = piecesPerCarton + ' cái / thùng';
  }
  const baseCanon = mnCatalogNormalizeUnitCode_(baseUnitCode) || 'CAI';
  const pieceFactors = { CAI: 1 };
  if (piecesPerBox) pieceFactors.HOP = piecesPerBox;
  if (piecesPerDozen) pieceFactors.LO = piecesPerDozen;
  if (piecesPerCarton) pieceFactors.THUNG = piecesPerCarton;

  return {
    hasPackaging: hasPackaging,
    piecesPerBox: piecesPerBox,
    boxesPerCarton: boxesPerCarton,
    piecesPerCarton: piecesPerCarton,
    piecesPerDozen: piecesPerDozen,
    formula: formula,
    baseCanonical: baseCanon,
    pieceFactors: pieceFactors
  };
}

function mnCatalogUnitFactorForProduct_(product, unit, unitsById) {
  const baseId = String((product && product.unit_id) || '');
  const baseUnit = (unitsById && unitsById[baseId]) || (baseId ? MN_DB.byId('Units', baseId) : null);
  const baseCode = baseUnit ? String(baseUnit.unit_code || '') : '';
  const pack = mnCatalogParsePackagingFromProduct_(product, baseCode);
  const reqCanon = mnCatalogNormalizeUnitCode_(unit && (unit.unit_code || unit.unit_name));
  const baseCanon = pack.baseCanonical || 'CAI';
  const sameUnit = unit && baseId && String(unit.unit_id) === baseId;
  const reqPiece = (reqCanon && pack.pieceFactors[reqCanon]) ? pack.pieceFactors[reqCanon] : (sameUnit ? 1 : 0);
  const basePiece = pack.pieceFactors[baseCanon] || 1;
  const factor = sameUnit ? 1 : (reqPiece > 0 && basePiece > 0 ? Math.round((reqPiece / basePiece) * 10000) / 10000 : 0);
  return {
    factor: factor,
    pieceFactor: reqPiece,
    canonicalCode: reqCanon,
    baseUnitCode: baseCode || baseCanon,
    baseUnitId: baseId,
    packaging: pack
  };
}

function mnCatalogBuildProductUnitOptions_(product, rawProductTiers, activeUnitsById) {
  const baseUnit = (activeUnitsById && activeUnitsById[String(product.unit_id)]) || MN_DB.byId('Units', product.unit_id);
  const baseCode = baseUnit ? String(baseUnit.unit_code || '') : '';
  const pack = mnCatalogParsePackagingFromProduct_(product, baseCode);

  const explicitByUnit = {};
  const sortedTiers = (rawProductTiers || []).slice().sort((a, b) =>
    a.rank - b.rank ||
    Number(a.minQuantity > 1) - Number(b.minQuantity > 1) ||
    a.minQuantity - b.minQuantity ||
    a.unitPrice - b.unitPrice
  );
  let anchorTier = null;
  sortedTiers.forEach(t => {
    const uid = String(t.unitId || '');
    if (!uid) return;
    if (!explicitByUnit[uid]) explicitByUnit[uid] = t;
    if (!anchorTier && t.minQuantity <= 1) anchorTier = t;
  });
  if (!anchorTier && sortedTiers.length) anchorTier = sortedTiers[0];
  if (explicitByUnit[String(product.unit_id)] && explicitByUnit[String(product.unit_id)].minQuantity <= 1) {
    anchorTier = explicitByUnit[String(product.unit_id)];
  }
  const anchorUnit = anchorTier ? ((activeUnitsById && activeUnitsById[String(anchorTier.unitId)]) || { unit_id: anchorTier.unitId, unit_code: anchorTier.unitCode, unit_name: anchorTier.unitName }) : null;
  const anchorMeta = anchorUnit ? mnCatalogUnitFactorForProduct_(product, anchorUnit, activeUnitsById) : null;

  const candidateIds = new Set();
  if (product.unit_id && activeUnitsById && activeUnitsById[String(product.unit_id)]) {
    candidateIds.add(String(product.unit_id));
  }
  Object.keys(explicitByUnit).forEach(uid => candidateIds.add(uid));

  const allowAutoPack = pack.hasPackaging || pack.baseCanonical === 'CAI';
  if (allowAutoPack && activeUnitsById) {
    Object.keys(activeUnitsById).forEach(uid => {
      const u = activeUnitsById[uid];
      const canon = mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name);
      if (!canon || !['CAI', 'HOP', 'LO', 'THUNG'].includes(canon)) return;
      if (canon === 'LO' && !pack.hasPackaging && pack.baseCanonical !== 'CAI') return;
      if (pack.pieceFactors[canon] > 0) candidateIds.add(uid);
    });
  }

  const unitOptions = [];
  const seenCanon = new Set();
  candidateIds.forEach(uid => {
    const u = (activeUnitsById && activeUnitsById[uid]) || MN_DB.byId('Units', uid);
    if (!u || String(u.status) !== 'ACTIVE') return;
    const meta = mnCatalogUnitFactorForProduct_(product, u, activeUnitsById);
    const canon = meta.canonicalCode || String(u.unit_code || '').toUpperCase();
    const explicit = explicitByUnit[uid];
    if (seenCanon.has(canon) && !explicit && String(uid) !== String(product.unit_id)) return;
    seenCanon.add(canon);
    let unitPrice = explicit ? Number(explicit.unitPrice) : null;
    let isDerived = false;
    let derivedFromUnitCode = '';
    if (unitPrice === null && anchorTier && anchorMeta && anchorMeta.pieceFactor > 0 && meta.pieceFactor > 0) {
      unitPrice = Math.round(Number(anchorTier.unitPrice) * (meta.pieceFactor / anchorMeta.pieceFactor));
      isDerived = true;
      derivedFromUnitCode = String(anchorTier.unitCode || anchorMeta.canonicalCode || '');
    }
    const pieceLabel = meta.pieceFactor > 1 ? (' (' + meta.pieceFactor + ' ' + (pack.baseCanonical === 'CAI' ? 'Cái' : (baseUnit ? baseUnit.unit_name : 'ĐV')) + ')') : '';
    unitOptions.push({
      unitId: String(u.unit_id),
      unitCode: String(u.unit_code || ''),
      unitName: String(u.unit_name || ''),
      canonicalCode: canon,
      factor: meta.factor,
      pieceFactor: meta.pieceFactor,
      isDefault: String(u.unit_id) === String(product.unit_id),
      isDerived: isDerived,
      derivedFromUnitCode: derivedFromUnitCode,
      unitPrice: unitPrice,
      label: String(u.unit_name || u.unit_code || '') + pieceLabel
    });
  });
  unitOptions.sort((a, b) =>
    (a.pieceFactor || 999999) - (b.pieceFactor || 999999) ||
    Number(b.isDefault) - Number(a.isDefault)
  );
  const defOpt = unitOptions.find(o => o.isDefault) || unitOptions[0] || null;
  return {
    packaging: {
      formula: pack.formula,
      piecesPerBox: pack.piecesPerBox,
      boxesPerCarton: pack.boxesPerCarton,
      piecesPerCarton: pack.piecesPerCarton,
      piecesPerDozen: pack.piecesPerDozen
    },
    unitOptions: unitOptions,
    basePrice: defOpt && defOpt.unitPrice != null ? defOpt.unitPrice : (anchorTier ? anchorTier.unitPrice : null)
  };
}

/** Ensures CAI / HOP / LO / THUNG active rows exist inside an open write lock. */
function mnCatalogEnsureStandardUnitsUnlocked_(unitByKey, actorId, now) {
  const defs = [
    { code: 'CAI', name: 'Cái', desc: 'Đơn vị lẻ cơ bản (1 cái/ly)' },
    { code: 'HOP', name: 'Hộp', desc: 'Đơn vị hộp quy chuẩn' },
    { code: 'LO', name: 'Lố', desc: '1 Lố = 12 cái' },
    { code: 'THUNG', name: 'Thùng', desc: 'Đơn vị thùng carton quy chuẩn' }
  ];
  const allUnits = MN_DB.all('Units');
  const inserts = [];
  const resolved = {};
  defs.forEach(d => {
    let found = allUnits.find(u => mnCatalogActive_(u) && mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name) === d.code);
    if (!found) {
      found = {
        unit_id: mnId_(),
        unit_code: d.code,
        unit_name: d.name,
        description: d.desc,
        status: 'ACTIVE',
        created_at: now,
        created_by: actorId,
        updated_at: now,
        updated_by: actorId
      };
      inserts.push(found);
      allUnits.push(found);
    }
    resolved[d.code] = found;
    if (unitByKey) {
      unitByKey[String(found.unit_id)] = found;
      unitByKey[d.code] = found;
      unitByKey[String(found.unit_code || '').toUpperCase()] = found;
    }
  });
  if (inserts.length) MN_DB.batchInsertUnlocked_('Units', inserts, actorId);
  return resolved;
}

/** Atomic 1-call setup of Product packaging (e.g. 6 x 12 = 72) and multi-unit prices (CAI/HOP/LO/THUNG). */
function mnCatalogSetupProductPackaging_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  mnCatalogRequire_(principal, 'PRICE.MANAGE');
  input = input || {};
  const productId = mnCatalogText_(input.product_id, 'sản phẩm');
  const reason = String(input.reason || 'Thiết lập quy cách đóng gói và bảng giá đa ĐVT').trim();
  const now = mnNow_();

  return MN_DB.withLock(() => {
    const prod = MN_DB.byId('Products', productId);
    mnAssert_(mnCatalogActive_(prod), 'Không tìm thấy sản phẩm đang hoạt động.');

    const merged = mnCatalogMergePackagingIntoSpec_(prod.specifications_json, input);
    const prodPatch = { specifications_json: merged.specJson };
    if (merged.piecesPerCarton) prodPatch.carton_quantity = merged.piecesPerCarton;
    MN_DB.updateUnlocked_('Products', prod.product_id, prodPatch, principal.userId, reason);

    const stdUnits = mnCatalogEnsureStandardUnitsUnlocked_(null, principal.userId, now);
    const priceInputs = [];
    if (Array.isArray(input.items)) {
      input.items.forEach(it => { if (it && it.unit_price > 0) priceInputs.push(it); });
    }
    if (input.prices && typeof input.prices === 'object') {
      Object.keys(input.prices).forEach(k => {
        const val = input.prices[k];
        if (val === '' || val === null || val === undefined) return;
        const canon = mnCatalogNormalizeUnitCode_(k);
        const uRow = MN_DB.byId('Units', k) || stdUnits[canon] ||
          MN_DB.all('Units').find(u => mnCatalogActive_(u) && mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name) === canon);
        mnAssert_(uRow, 'Không tìm thấy đơn vị tính: ' + k);
        priceInputs.push({
          unit_id: uRow.unit_id,
          unit_price: val,
          min_quantity: 1,
          max_quantity: ''
        });
      });
    }

    let createdPrices = 0, updatedPrices = 0;
    let targetPl = null;
    if (priceInputs.length) {
      if (input.price_list_id) {
        targetPl = MN_DB.byId('PriceLists', input.price_list_id);
        mnAssert_(mnCatalogActive_(targetPl), 'Bảng giá không hoạt động.');
      } else {
        const activePls = MN_DB.all('PriceLists').filter(mnCatalogActive_).sort((a, b) =>
          Number(!b.customer_type || String(b.customer_type).toUpperCase() === 'RETAIL') -
          Number(!a.customer_type || String(a.customer_type).toUpperCase() === 'RETAIL') ||
          (Number(b.priority) || 0) - (Number(a.priority) || 0)
        );
        targetPl = activePls[0] || null;
        if (!targetPl) {
          targetPl = {
            price_list_id: mnId_(),
            price_list_code: 'PL-RETAIL',
            price_list_name: 'Bảng giá bán lẻ mặc định',
            customer_type: '',
            currency: 'VND',
            valid_from: now,
            valid_to: '',
            priority: 1,
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          MN_DB.batchInsertUnlocked_('PriceLists', [targetPl], principal.userId);
        }
      }

      const allItems = MN_DB.all('PriceListItems');
      const inserts = [];
      const updates = [];
      priceInputs.forEach((pi, idx) => {
        const u = pi.unit_id ? MN_DB.byId('Units', pi.unit_id) : stdUnits[mnCatalogNormalizeUnitCode_(pi.unit_code)];
        mnAssert_(mnCatalogActive_(u), 'Đơn vị dòng ' + (idx + 1) + ' không hoạt động.');
        const price = mnCatalogMoney_(pi.unit_price, 'Đơn giá ' + u.unit_name, false);
        const minQ = pi.min_quantity === '' || pi.min_quantity == null ? 1 : Number(pi.min_quantity);
        const maxQ = pi.max_quantity === '' || pi.max_quantity == null ? '' : Number(pi.max_quantity);
        const exItem = allItems.find(row =>
          String(row.price_list_id) === String(targetPl.price_list_id) &&
          String(row.product_id) === String(prod.product_id) &&
          String(row.unit_id) === String(u.unit_id) &&
          String(row.status) === 'ACTIVE' &&
          Number(row.min_quantity === '' ? 1 : row.min_quantity) === minQ &&
          String(row.max_quantity == null ? '' : row.max_quantity) === String(maxQ)
        );
        if (exItem) {
          updates.push({ id: exItem.price_item_id, changes: { unit_price: price } });
          updatedPrices++;
        } else {
          const newItem = {
            price_item_id: mnId_(),
            price_list_id: targetPl.price_list_id,
            product_id: prod.product_id,
            unit_id: u.unit_id,
            unit_price: price,
            min_quantity: minQ,
            max_quantity: maxQ,
            valid_from: targetPl.valid_from || now,
            valid_to: targetPl.valid_to || '',
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          inserts.push(newItem);
          allItems.push(newItem);
          createdPrices++;
        }
      });
      if (inserts.length) MN_DB.batchInsertUnlocked_('PriceListItems', inserts, principal.userId);
      if (updates.length) MN_DB.batchUpdateUnlocked_('PriceListItems', updates, principal.userId, reason);
    }

    mnCatalogInvalidateStorefrontCache_();
    return {
      success: true,
      productId: prod.product_id,
      sku: prod.sku,
      priceListId: targetPl ? targetPl.price_list_id : '',
      packaging: merged.packaging,
      cartonQuantity: merged.piecesPerCarton || prod.carton_quantity || '',
      createdPrices: createdPrices,
      updatedPrices: updatedPrices
    };
  });
}

/** Computes smart preferred unit for a customer from SalesOrders + linked KiotViet orders + SystemSettings override. */
function mnCatalogComputeCustomerUnitPreference_(customerId) {
  const cid = String(customerId || '').trim();
  const cust = cid ? MN_DB.byId('Customers', cid) : null;
  if (!cust) return null;

  const unitsById = {};
  const activeUnitByCanon = {};
  MN_DB.all('Units').filter(mnCatalogActive_).forEach(u => {
    unitsById[String(u.unit_id)] = u;
    const canon = mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name);
    if (canon && !activeUnitByCanon[canon]) activeUnitByCanon[canon] = u;
  });

  const settingKey = 'UNIT_PREF_' + cid;
  const settingRow = MN_DB.all('SystemSettings').find(r => r.setting_key === settingKey);
  let manualCfg = { mode: 'AUTO', preferredUnitCode: '', preferredUnitId: '', note: '', updatedAt: '' };
  if (settingRow && settingRow.setting_value) {
    try {
      const p = JSON.parse(String(settingRow.setting_value));
      manualCfg = {
        mode: String(p.mode || 'AUTO').toUpperCase() === 'MANUAL' ? 'MANUAL' : 'AUTO',
        preferredUnitCode: mnCatalogNormalizeUnitCode_(p.preferredUnitCode || ''),
        preferredUnitId: String(p.preferredUnitId || ''),
        note: String(p.note || ''),
        updatedAt: String(settingRow.updated_at || '')
      };
    } catch (_) {}
  }

  const statsByCanon = {};
  const nowMs = Date.now();
  const recordUsage = (canonRaw, qtyVal, orderKey, dateIso) => {
    const canon = mnCatalogNormalizeUnitCode_(canonRaw);
    if (!canon) return;
    if (!statsByCanon[canon]) {
      statsByCanon[canon] = { unitCode: canon, orders: new Set(), lineCount: 0, totalQty: 0, weightedScore: 0, lastAt: '' };
    }
    const bucket = statsByCanon[canon];
    if (orderKey) bucket.orders.add(orderKey);
    bucket.lineCount += 1;
    bucket.totalQty += Number(qtyVal) || 0;
    const ageDays = Math.max(0, (nowMs - mnCatalogDateMs_(dateIso, nowMs)) / 86400000);
    const weight = 1 + Math.max(0, 1 - ageDays / 180) * 0.5;
    bucket.weightedScore += weight;
    if (dateIso && (!bucket.lastAt || String(dateIso) > bucket.lastAt)) bucket.lastAt = String(dateIso);
  };

  // 1) Backend 2 SalesOrders
  const custOrders = {};
  MN_DB.all('SalesOrders').forEach(o => {
    if (String(o.customer_id) !== cid) return;
    if (String(o.fulfillment_status || '').toUpperCase() === 'CANCELLED') return;
    custOrders[String(o.sales_order_id)] = o;
  });
  MN_DB.all('SalesOrderItems').forEach(it => {
    const o = custOrders[String(it.sales_order_id)];
    if (!o) return;
    const u = it.unit_id ? unitsById[String(it.unit_id)] : null;
    recordUsage(it.unit_snapshot || (u && (u.unit_code || u.unit_name)) || '', it.quantity_ordered, 'SO:' + o.sales_order_id, o.order_date || o.created_at);
  });

  // 2) Linked KiotViet historical orders (APPROVED links)
  const linkedSrcCustomerKeys = new Set();
  MN_DB.all('KVCustomerLinks').forEach(lk => {
    if (String(lk.customer_id) !== cid || String(lk.link_status) !== 'APPROVED') return;
    const kc = MN_DB.byId('KVSourceCustomers', lk.kv_customer_id);
    if (!kc) return;
    if (kc.source_customer_id) linkedSrcCustomerKeys.add(String(kc.source_customer_id).trim());
    if (kc.source_customer_code) linkedSrcCustomerKeys.add(String(kc.source_customer_code).trim());
  });
  if (linkedSrcCustomerKeys.size) {
    const kvOrderMap = {};
    MN_DB.all('KVSourceOrders').forEach(ko => {
      const scid = String(ko.source_customer_id || '').trim();
      if (!linkedSrcCustomerKeys.has(scid)) return;
      const st = String(ko.source_status || '').toUpperCase();
      if (st.includes('CANCEL') || st.includes('HUY') || st.includes('HỦY')) return;
      kvOrderMap[String(ko.kv_order_id)] = ko;
    });
    MN_DB.all('KVSourceItems').forEach(ki => {
      const ko = kvOrderMap[String(ki.kv_order_id)];
      if (!ko) return;
      recordUsage(ki.source_unit || '', ki.source_quantity, 'KV:' + ko.kv_order_id, ko.source_created_at || ko.last_imported_at);
    });
  }

  const totalScore = Object.keys(statsByCanon).reduce((s, k) => s + statsByCanon[k].weightedScore, 0);
  const allOrderKeys = new Set();
  let totalLines = 0;
  const packPriority = { THUNG: 4, LO: 3, HOP: 2, CAI: 1 };
  const breakdown = Object.keys(statsByCanon).map(k => {
    const b = statsByCanon[k];
    b.orders.forEach(ok => allOrderKeys.add(ok));
    totalLines += b.lineCount;
    const uRow = activeUnitByCanon[k];
    return {
      unitCode: k,
      unitId: uRow ? String(uRow.unit_id) : '',
      unitName: uRow ? String(uRow.unit_name) : ({ CAI: 'Cái', HOP: 'Hộp', LO: 'Lố', THUNG: 'Thùng' }[k] || k),
      orderCount: b.orders.size,
      lineCount: b.lineCount,
      totalQuantity: Math.round(b.totalQty * 1000) / 1000,
      sharePercent: totalScore > 0 ? Math.round((b.weightedScore / totalScore) * 100) : 0,
      score: Math.round(b.weightedScore * 100) / 100,
      lastOrderedAt: b.lastAt
    };
  }).sort((a, b) =>
    b.score - a.score ||
    b.orderCount - a.orderCount ||
    (packPriority[b.unitCode] || 0) - (packPriority[a.unitCode] || 0)
  );

  const detected = breakdown[0] || null;
  const detectedUnitCode = detected ? detected.unitCode : '';
  const topShare = detected ? detected.sharePercent : 0;
  const confidence = !detected ? 'NONE' : ((totalLines >= 2 && topShare >= 50) ? 'HIGH' : 'MEDIUM');

  const cType = String(cust.customer_type || '').trim().toUpperCase();
  const typeDefaultCode = ['WHOLESALE', 'AGENT'].includes(cType) ? 'THUNG' : (cType === 'HORECA' ? 'HOP' : 'CAI');

  let effectiveUnitCode = '';
  let source = 'CUSTOMER_TYPE_DEFAULT';
  if (manualCfg.mode === 'MANUAL' && manualCfg.preferredUnitCode) {
    effectiveUnitCode = manualCfg.preferredUnitCode;
    source = 'MANUAL';
  } else if (detectedUnitCode) {
    effectiveUnitCode = detectedUnitCode;
    source = 'HISTORY_AUTO';
  } else {
    effectiveUnitCode = typeDefaultCode;
    source = 'CUSTOMER_TYPE_DEFAULT';
  }

  const effUnit = (manualCfg.mode === 'MANUAL' && manualCfg.preferredUnitId && unitsById[manualCfg.preferredUnitId]) ||
    activeUnitByCanon[effectiveUnitCode] || null;
  const labelMap = { CAI: 'Cái / Ly', HOP: 'Hộp', LO: 'Lố (12 Cái)', THUNG: 'Thùng' };

  return {
    success: true,
    customerId: String(cust.customer_id),
    customerCode: String(cust.customer_code || ''),
    customerName: String(cust.customer_name || ''),
    customerType: cType,
    mode: manualCfg.mode,
    manualUnitCode: manualCfg.preferredUnitCode,
    manualUnitId: manualCfg.preferredUnitId,
    detectedUnitCode: detectedUnitCode,
    detectedUnitName: detected ? detected.unitName : '',
    detectedSharePercent: topShare,
    confidence: confidence,
    effectiveUnitCode: effectiveUnitCode,
    effectiveUnitId: effUnit ? String(effUnit.unit_id) : '',
    effectiveUnitLabel: effUnit ? String(effUnit.unit_name) : (labelMap[effectiveUnitCode] || effectiveUnitCode),
    source: source,
    totalOrders: allOrderKeys.size,
    totalLines: totalLines,
    breakdown: breakdown,
    note: manualCfg.note,
    updatedAt: manualCfg.updatedAt
  };
}

function mnCatalogGetCustomerUnitPreference_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  if (principal.userType !== 'CUSTOMER') {
    mnCatalogRequireAny_(principal, ['CUSTOMER.READ', 'PRODUCT.READ', 'ORDER.READ', 'ORDER.CREATE']);
  }
  const customer = mnCatalogResolveCustomer_(input || {}, principal);
  return mnCatalogComputeCustomerUnitPreference_(customer.customer_id);
}

function mnCatalogSaveCustomerUnitPref_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  if (principal.userType !== 'CUSTOMER') {
    mnCatalogRequireAny_(principal, ['CUSTOMER.MANAGE', 'PRICE.MANAGE', 'ORDER.CREATE']);
  }
  input = input || {};
  const customer = mnCatalogResolveCustomer_(input, principal);
  const mode = String(input.mode || (input.preferred_unit_code || input.preferred_unit_id ? 'MANUAL' : 'AUTO')).trim().toUpperCase();
  mnAssert_(['AUTO', 'MANUAL'].includes(mode), 'Chế độ ĐVT ưu tiên phải là AUTO hoặc MANUAL.');

  let prefCode = mnCatalogNormalizeUnitCode_(input.preferred_unit_code || '');
  let prefUnitId = String(input.preferred_unit_id || '').trim();
  if (prefUnitId) {
    const u = MN_DB.byId('Units', prefUnitId);
    mnAssert_(mnCatalogActive_(u), 'Đơn vị tính ưu tiên không hoạt động.');
    if (!prefCode) prefCode = mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name);
  } else if (prefCode) {
    const foundU = MN_DB.all('Units').find(u => mnCatalogActive_(u) && mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name) === prefCode);
    if (foundU) prefUnitId = String(foundU.unit_id);
  }
  if (mode === 'MANUAL') {
    mnAssert_(!!prefCode, 'Vui lòng chọn đơn vị hiển thị ưa thích khi bật chế độ cố định.');
  }

  const settingKey = 'UNIT_PREF_' + customer.customer_id;
  const payloadStr = JSON.stringify({
    mode: mode,
    preferredUnitCode: mode === 'AUTO' ? '' : prefCode,
    preferredUnitId: mode === 'AUTO' ? '' : prefUnitId,
    note: String(input.note || '').trim().slice(0, 200)
  });

  MN_DB.withLock(() => {
    const existing = MN_DB.all('SystemSettings').find(r => r.setting_key === settingKey);
    if (existing) {
      MN_DB.updateUnlocked_('SystemSettings', existing.setting_id, {
        setting_value: payloadStr,
        setting_group: 'PRICING',
        description: 'Ưu tiên ĐVT hiển thị của khách ' + (customer.customer_code || customer.customer_id),
        version: Number(existing.version || 0) + 1
      }, principal.userId, String(input.reason || 'Cập nhật ĐVT ưu tiên khách hàng'));
    } else {
      MN_DB.insertUnlocked_('SystemSettings', {
        setting_id: mnId_(),
        setting_key: settingKey,
        setting_value: payloadStr,
        setting_group: 'PRICING',
        description: 'Ưu tiên ĐVT hiển thị của khách ' + (customer.customer_code || customer.customer_id),
        updated_by: principal.userId,
        updated_at: mnNow_(),
        version: 1
      }, principal.userId);
    }
  });

  return mnCatalogComputeCustomerUnitPreference_(customer.customer_id);
}

function mnCatalogListAvailableDeliveryTypesForZone_(zone, at) {
  const z = String(zone || '').trim().toUpperCase();
  const nowTs = at || mnNow_();
  const rules = MN_DB.all('DeliveryFeeRules').filter(rule =>
    mnCatalogActive_(rule) &&
    (!rule.zone_code || String(rule.zone_code).toUpperCase() === z) &&
    mnCatalogEffective_(rule.valid_from, rule.valid_to, nowTs)
  );
  const types = [...new Set(rules.map(r => String(r.delivery_type || '').trim().toUpperCase()).filter(Boolean))].sort();
  if (!types.includes('STANDARD') && MN_DB.all('DeliveryFeeRules').filter(mnCatalogActive_).length === 0) {
    types.unshift('STANDARD');
  }
  if (!types.includes('COUNTER_PICKUP')) types.push('COUNTER_PICKUP');
  return types.map(tp => ({ deliveryType: tp }));
}

function mnCatalogNormalizeProvinceLabel_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const canon = mnCatalogNormalizeProvinceCanon_(s);
  if (canon === 'HCM') return 'TP. Hồ Chí Minh';
  if (canon === 'HA NOI') return 'Hà Nội';
  if (canon === 'DA NANG') return 'Đà Nẵng';
  if (canon === 'HAI PHONG') return 'Hải Phòng';
  if (canon === 'CAN THO') return 'Cần Thơ';
  return s.replace(/^Tỉnh\s+/i, '').trim();
}

function mnCatalogParseNominatimAddress_(json) {
  if (!json || typeof json !== 'object' || json.error) return null;
  const addr = json.address && typeof json.address === 'object' ? json.address : {};
  const provinceRaw = addr.state || addr.province || (addr.city && !addr.state ? addr.city : '') || '';
  const province = mnCatalogNormalizeProvinceLabel_(provinceRaw);
  let district = String(addr.city_district || addr.district || addr.county || addr.town || addr.municipality || '').trim();
  if (!district && addr.city && addr.state && addr.city !== addr.state) district = String(addr.city).trim();
  let ward = String(addr.suburb || addr.quarter || addr.neighbourhood || addr.village || addr.hamlet || '').trim();
  if (ward && district && ward.toLowerCase() === district.toLowerCase()) {
    ward = String(addr.quarter || addr.neighbourhood || addr.hamlet || '').trim();
  }
  const roadParts = [
    addr.house_number,
    addr.road || addr.pedestrian || addr.residential || addr.footway || addr.path,
    addr.building || addr.amenity || addr.shop || addr.office
  ].filter(Boolean).map(v => String(v).trim());
  let addressLine = roadParts.join(' ').trim();
  if (!addressLine && json.display_name) {
    const skipSet = new Set([provinceRaw, province, district, ward, addr.country, addr.postcode]
      .filter(Boolean).map(v => String(v).trim().toLowerCase()));
    const segs = String(json.display_name).split(',').map(x => x.trim()).filter(x => x && !skipSet.has(x.toLowerCase()));
    addressLine = segs.slice(0, 2).join(', ');
  }
  return {
    province: province,
    district: district,
    ward: ward,
    address_line: addressLine,
    formattedAddress: String(json.display_name || [addressLine, ward, district, province].filter(Boolean).join(', ')),
    provider: 'NOMINATIM_OSM'
  };
}

function mnCatalogParseBigDataCloudAddress_(json) {
  if (!json || typeof json !== 'object' || !json.principalSubdivision) return null;
  const province = mnCatalogNormalizeProvinceLabel_(json.principalSubdivision || '');
  let district = String(json.city || '').trim();
  if (district && province && district.toLowerCase() === province.toLowerCase()) district = '';
  let ward = String(json.locality || '').trim();
  const adm = (json.localityInfo && Array.isArray(json.localityInfo.administrative))
    ? json.localityInfo.administrative.slice().sort((a, b) => (Number(a.adminLevel) || 0) - (Number(b.adminLevel) || 0))
    : [];
  if (!district) {
    const dNode = adm.find(a => Number(a.adminLevel) === 6 || /Quận|Huyện|Thị xã|Thành phố/i.test(String(a.name || '')));
    if (dNode && dNode.name && dNode.name !== province) district = String(dNode.name).trim();
  }
  if (!ward || ward === district) {
    const wNode = adm.find(a => Number(a.adminLevel) >= 8 || /Phường|Xã|Thị trấn/i.test(String(a.name || '')));
    if (wNode && wNode.name) ward = String(wNode.name).trim();
  }
  const formatted = [ward, district, province].filter(Boolean).join(', ');
  return {
    province: province,
    district: district,
    ward: ward,
    address_line: '',
    formattedAddress: formatted,
    provider: 'BIGDATACLOUD'
  };
}

function mnCatalogParseGoogleGeocodeAddress_(json) {
  if (!json || json.status !== 'OK' || !Array.isArray(json.results) || !json.results.length) return null;
  const first = json.results[0];
  const comps = Array.isArray(first.address_components) ? first.address_components : [];
  const pick = type => {
    const c = comps.find(x => Array.isArray(x.types) && x.types.includes(type));
    return c ? String(c.long_name || '').trim() : '';
  };
  const province = mnCatalogNormalizeProvinceLabel_(pick('administrative_area_level_1'));
  const district = pick('administrative_area_level_2') || pick('locality');
  const ward = pick('administrative_area_level_3') || pick('sublocality_level_1') || pick('sublocality');
  const streetNum = pick('street_number');
  const route = pick('route');
  const addressLine = [streetNum, route].filter(Boolean).join(' ') || String(first.formatted_address || '').split(',')[0].trim();
  return {
    province: province,
    district: district,
    ward: ward,
    address_line: addressLine,
    formattedAddress: String(first.formatted_address || ''),
    provider: 'GOOGLE_MAPS'
  };
}

function mnCatalogReverseGeocode_(input) {
  input = input || {};
  const lat = Number(input.latitude);
  const lng = Number(input.longitude);
  mnAssert_(Number.isFinite(lat) && lat >= -90 && lat <= 90, 'Vĩ độ (latitude) không hợp lệ.');
  mnAssert_(Number.isFinite(lng) && lng >= -180 && lng <= 180, 'Kinh độ (longitude) không hợp lệ.');
  mnAssert_(!(lat === 0 && lng === 0), 'Tọa độ vị trí không hợp lệ.');

  const roundLat = lat.toFixed(4);
  const roundLng = lng.toFixed(4);
  const cacheKey = 'MN_REVGEO_V1_' + roundLat + '_' + roundLng;
  let geo = null;

  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const rawCached = CacheService.getScriptCache().get(cacheKey);
      if (rawCached) {
        const parsedCache = JSON.parse(rawCached);
        if (parsedCache && parsedCache.province) geo = parsedCache;
      }
    }
  } catch (_) {}

  if (!geo && typeof UrlFetchApp !== 'undefined' && UrlFetchApp && typeof UrlFetchApp.fetch === 'function') {
    const gKey = (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties)
      ? String(PropertiesService.getScriptProperties().getProperty('MN_GOOGLE_MAPS_GEOCODE_KEY') || '').trim()
      : '';
    if (gKey) {
      try {
        const respG = UrlFetchApp.fetch(
          'https://maps.googleapis.com/maps/api/geocode/json?latlng=' + encodeURIComponent(lat + ',' + lng) +
            '&language=vi&key=' + encodeURIComponent(gKey),
          { muteHttpExceptions: true }
        );
        if (respG && respG.getResponseCode() === 200) {
          geo = mnCatalogParseGoogleGeocodeAddress_(JSON.parse(respG.getContentText()));
        }
      } catch (_) {}
    }
    if (!geo) {
      try {
        const respNom = UrlFetchApp.fetch(
          'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + encodeURIComponent(String(lat)) +
            '&lon=' + encodeURIComponent(String(lng)) + '&zoom=18&addressdetails=1&accept-language=vi',
          { headers: { 'User-Agent': 'MN-PPTANSAIGON-LotusGlass/2.0' }, muteHttpExceptions: true }
        );
        if (respNom && respNom.getResponseCode() === 200) {
          geo = mnCatalogParseNominatimAddress_(JSON.parse(respNom.getContentText()));
        }
      } catch (_) {}
    }
    if (!geo) {
      try {
        const respBdc = UrlFetchApp.fetch(
          'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + encodeURIComponent(String(lat)) +
            '&longitude=' + encodeURIComponent(String(lng)) + '&localityLanguage=vi',
          { muteHttpExceptions: true }
        );
        if (respBdc && respBdc.getResponseCode() === 200) {
          geo = mnCatalogParseBigDataCloudAddress_(JSON.parse(respBdc.getContentText()));
        }
      } catch (_) {}
    }
    if (geo && geo.province) {
      try {
        if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
          CacheService.getScriptCache().put(cacheKey, JSON.stringify(geo), 3600);
        }
      } catch (_) {}
    }
  }

  const suggested = geo || {
    province: '',
    district: '',
    ward: '',
    address_line: '',
    formattedAddress: '',
    provider: 'CLIENT_FALLBACK_REQUIRED'
  };
  const deliveryZone = suggested.province ? mnCatalogResolveDeliveryZone_(suggested) : '';
  const availableDeliveryTypes = mnCatalogListAvailableDeliveryTypesForZone_(deliveryZone, mnNow_());
  return {
    success: true,
    exact: Boolean(geo && geo.province),
    latitude: lat,
    longitude: lng,
    provider: suggested.provider,
    suggested: {
      province: suggested.province,
      district: suggested.district,
      ward: suggested.ward,
      address_line: suggested.address_line,
      formattedAddress: suggested.formattedAddress
    },
    deliveryZone: deliveryZone,
    availableDeliveryTypes: availableDeliveryTypes
  };
}

function mnCatalogQuoteGuestOrder_(input) {
  input = input || {};
  mnAssert_(Array.isArray(input.items) && input.items.length > 0 && input.items.length <= 100,
    'Đơn hàng cần từ 1 đến 100 dòng sản phẩm để báo giá.');
  const at = mnNow_();
  let subtotal = 0, taxTotal = 0, merchandiseTotal = 0, taxRulePending = false;
  const lines = input.items.map((raw, index) => {
    const qty = Number(raw && raw.quantity);
    mnAssert_(Number.isFinite(qty) && qty > 0, 'Số lượng dòng ' + (index + 1) + ' phải lớn hơn 0.');
    const price = mnCatalogQuotePriceForType_({
      product_id: raw.product_id,
      unit_id: raw.unit_id,
      quantity: qty,
      at: at
    }, 'RETAIL');
    const gross = Math.round(Number(price.unitPrice) * qty);
    const tax = mnCatalogQuoteTaxForType_(price.productId, 'RETAIL', gross, at, true);
    if (tax.taxRulePending) taxRulePending = true;
    const net = tax.taxIncluded ? gross - Number(tax.taxAmount) : gross;
    const taxAmount = Number(tax.taxAmount);
    const lineTotal = net + taxAmount;
    subtotal += net;
    taxTotal += taxAmount;
    merchandiseTotal += lineTotal;
    return {
      productId: price.productId,
      unitId: price.unitId,
      sku: price.sku,
      productName: price.productName,
      unitCode: price.unitCode,
      quantity: qty,
      unitPrice: Number(price.unitPrice),
      unitFactor: Number(price.unitFactor || 1),
      baseUnitCode: price.baseUnitCode || price.unitCode,
      derivedFromUnitCode: price.derivedFromUnitCode || '',
      priceListId: price.priceListId,
      priceListCode: price.priceListCode,
      priceItemId: price.priceItemId,
      taxRuleId: tax.taxRuleId,
      taxRate: Number(tax.taxRatePercent),
      taxIncluded: !!tax.taxIncluded,
      taxAmount: taxAmount,
      lineTotal: lineTotal
    };
  });

  const dType = String(input.delivery_type || 'STANDARD').trim().toUpperCase();
  const addrLike = {
    province: String(input.province || '').trim(),
    district: String(input.district || '').trim(),
    ward: String(input.ward || '').trim(),
    address_line: String(input.address_line || '').trim()
  };
  let delivery = null;
  let deliveryFee = 0;
  let deliveryZone = addrLike.province ? mnCatalogResolveDeliveryZone_(addrLike) : '';
  if (dType === 'COUNTER_PICKUP') {
    delivery = mnCatalogQuoteDeliveryForAddressObj_(null, 'COUNTER_PICKUP', subtotal, null, at, true);
  } else if (addrLike.province) {
    delivery = mnCatalogQuoteDeliveryForAddressObj_(addrLike, dType, subtotal, null, at, true);
    deliveryFee = Number(delivery.deliveryFee || 0);
  }
  const availableDeliveryTypes = mnCatalogListAvailableDeliveryTypesForZone_(deliveryZone, at);
  return {
    success: true,
    isGuest: true,
    customerType: 'RETAIL',
    lines: lines,
    subtotal: subtotal,
    taxTotal: taxTotal,
    merchandiseTotal: merchandiseTotal,
    deliveryFee: deliveryFee,
    grandTotal: merchandiseTotal + deliveryFee,
    deliveryZone: deliveryZone,
    delivery: delivery,
    deliveryRuleName: delivery ? delivery.ruleName : '',
    taxRulePending: taxRulePending,
    deliveryRulePending: Boolean(delivery && delivery.deliveryRulePending),
    availableDeliveryTypes: availableDeliveryTypes
  };
}

/* ================= SOURCE: gas/db/services/21_SalesOrderService.gs ================= */

/**
 * MN_PPTANSAIGON – internal Sales Order domain service (Backend 2).
 *
 * Create is recoverable rather than ACID: the order header stores the complete
 * immutable item/price/tax/delivery snapshots. Deterministic child IDs allow a
 * retry with the same idempotency key to resume missing item/event writes.
 * Never describe Google Sheets multi-row writes as a database transaction.
 */

function mnOrderHash_(value) {
  const bytes=Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(value)
  );
  return bytes.map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}

function mnOrderMoney_(value,label) {
  mnAssert_(Number.isFinite(value) && Number.isInteger(value) && value>=0,
    label+' phải là số nguyên VND không âm.');
  return value;
}

function mnOrderEventUnlocked_(orderId,eventType,actorId,reason,oldValue,newValue) {
  const eventId=String(orderId)+':'+String(eventType);
  const existing=MN_DB.byId('SalesOrderEvents',eventId);
  if (existing) {
    mnAssert_(String(existing.sales_order_id)===String(orderId) &&
      String(existing.event_type)===String(eventType),
      'Event ID đã tồn tại nhưng không khớp nội dung đơn hàng.');
    return {success:true,existing:true,eventId};
  }
  return MN_DB.insertUnlocked_('SalesOrderEvents',{
    order_event_id:eventId,sales_order_id:String(orderId),
    event_type:String(eventType),
    old_value_json:oldValue===undefined?'':JSON.stringify(oldValue),
    new_value_json:newValue===undefined?'':JSON.stringify(newValue),
    event_at:mnNow_(),event_by:actorId||'',reason:String(reason||'')
  },actorId||null);
}

function mnOrderEvent_(orderId,eventType,actorId,reason,oldValue,newValue) {
  return MN_DB.withLock(()=>mnOrderEventUnlocked_(orderId,eventType,actorId,reason,oldValue,newValue));
}

function mnOrderResolveSalesOwner_(customerId,inputSalesUserId,principal) {
  if (principal.userType==='STAFF' && mnAuthzHasRole_(principal,'SALES')) {
    return principal.userId;
  }
  // Customers cannot choose or spoof the internal Sales owner; use the current
  // assignment recorded by CRM. Only Admin may explicitly override the owner.
  let targetId=principal.userType==='CUSTOMER'?'':String(inputSalesUserId||'');
  if (!targetId) {
    const current=MN_DB.all('SalesAssignments').find(row=>
      String(row.customer_id)===String(customerId) && row.is_current===true
    );
    targetId=current?String(current.sales_user_id):'';
  }
  if (!targetId) return '';
  const target=MN_DB.byId('Users',targetId);
  mnAssert_(target && String(target.status)==='ACTIVE' && String(target.user_type)==='STAFF',
    'Sales phụ trách không hoạt động.');
  const roleIds=MN_DB.all('UserRoles').filter(row=>
    String(row.user_id)===targetId && String(row.status)==='ACTIVE' && !row.revoked_at
  ).map(row=>String(row.role_id));
  const hasSales=MN_DB.all('Roles').some(role=>
    roleIds.includes(String(role.role_id)) && String(role.role_code)==='SALES' &&
    String(role.status)==='ACTIVE'
  );
  mnAssert_(hasSales,'Người phụ trách phải có vai trò SALES đang hoạt động.');
  return targetId;
}

function mnOrderBuildDraft_(input,principal,orderId,orderCode,requestHash,keyHash) {
  const customer=mnCatalogResolveCustomer_(input,principal);
  const isCounterPickup=String(input.delivery_type||'').trim().toUpperCase()==='COUNTER_PICKUP' && !String(input.address_id||'').trim();
  const addressId=isCounterPickup ? '' : mnCatalogText_(input.address_id,'địa chỉ giao hàng');
  const address=isCounterPickup ? null : MN_DB.byId('CustomerAddresses',addressId);
  if (!isCounterPickup) {
    mnAssert_(address && String(address.customer_id)===String(customer.customer_id) &&
      String(address.status)==='ACTIVE','Địa chỉ giao hàng không thuộc khách hàng hoặc không hoạt động.');
  }

  mnAssert_(Array.isArray(input.items) && input.items.length>0 && input.items.length<=100,
    'Đơn hàng phải có từ 1 đến 100 dòng hàng.');
  const builtItems=[];
  const priceQuotes=[];
  const taxQuotes=[];
  let subtotal=0,taxTotal=0,lineTotal=0;
  input.items.forEach((raw,index)=>{
    const quantity=Number(raw.quantity);
    mnAssert_(Number.isFinite(quantity) && quantity>0,'Số lượng dòng '+(index+1)+' phải lớn hơn 0.');
    const price=mnCatalogQuotePrice_({
      customer_id:customer.customer_id,product_id:raw.product_id,
      unit_id:raw.unit_id,quantity:quantity
    },principal);
    priceQuotes.push(price);
    const gross=mnOrderMoney_(Math.round(price.unitPrice*quantity),'Thành tiền dòng '+(index+1));
    const tax=mnCatalogQuoteTax_({
      customer_id:customer.customer_id,product_id:price.productId,amount:gross
    },principal);
    taxQuotes.push(tax);
    const net=tax.taxIncluded?gross-tax.taxAmount:gross;
    const finalLine=net+tax.taxAmount;
    subtotal+=net;
    taxTotal+=tax.taxAmount;
    lineTotal+=finalLine;
    builtItems.push({
      order_item_id:String(orderId)+'-I'+String(index+1).padStart(3,'0'),
      sales_order_id:String(orderId),product_id:price.productId,
      sku_snapshot:price.sku,product_name_snapshot:price.productName,
      unit_id:price.unitId,unit_snapshot:price.unitCode,
      quantity_ordered:quantity,quantity_confirmed:0,
      quantity_delivered:0,quantity_returned:0,
      unit_price:price.unitPrice,discount_amount:0,
      tax_rate:tax.taxRatePercent,tax_amount:tax.taxAmount,
      line_total:finalLine,kv_reference_sku:'',
      line_status:'DRAFT'
    });
  });

  const delivery=mnCatalogQuoteDeliveryFee_({
    customer_id:customer.customer_id,address_id:address?address.address_id:'',
    delivery_type:input.delivery_type,
    merchandise_subtotal:subtotal
    // distance_km is intentionally omitted. A later trusted route provider may
    // supply it internally; never accept a browser-supplied distance at commit.
  },principal);
  const deliveryFee=mnOrderMoney_(delivery.deliveryFee,'Phí giao hàng');
  subtotal=mnOrderMoney_(subtotal,'Tạm tính');
  taxTotal=mnOrderMoney_(taxTotal,'Tổng VAT');
  lineTotal=mnOrderMoney_(lineTotal,'Tổng dòng hàng');
  const grandTotal=mnOrderMoney_(lineTotal+deliveryFee,'Tổng thanh toán');
  const now=mnNow_();
  const salesOwner=mnOrderResolveSalesOwner_(customer.customer_id,input.sales_user_id,principal);
  const primaryContact=address ? null : MN_DB.all('CustomerContacts').find(c=>String(c.customer_id)===String(customer.customer_id)&&c.is_primary);
  const recipient=address ? {
    customer_id:customer.customer_id,customer_code:customer.customer_code,
    customer_name:customer.customer_name,address_id:address.address_id,
    recipient_name:address.recipient_name,recipient_phone:address.recipient_phone,
    province:address.province,district:address.district,ward:address.ward,
    address_line:address.address_line,latitude:address.latitude,longitude:address.longitude,
    access_instructions:address.access_instructions,truck_access:address.truck_access,
    parking_notes:address.parking_notes,delivery_time_note:address.delivery_time_note,
    fragile_handling_note:address.fragile_handling_note
  } : {
    customer_id:customer.customer_id,customer_code:customer.customer_code,
    customer_name:customer.customer_name,address_id:'',
    recipient_name:primaryContact?primaryContact.contact_name:customer.customer_name,
    recipient_phone:primaryContact?primaryContact.phone:'',
    province:'',district:'',ward:'',
    address_line:'Nhận tại kho / Bán tại quầy (MN_PPTANSAIGON)',
    latitude:'',longitude:'',access_instructions:'Nhận hàng trực tiếp tại kho/quầy',
    truck_access:true,parking_notes:'',delivery_time_note:'',fragile_handling_note:''
  };
  const pricingSnapshot={
    version:1,idempotency_key_hash:keyHash,request_hash:requestHash,
    currency:'VND',calculated_at:now,
    lines:builtItems.map((item,index)=>({
      order_item_id:item.order_item_id,product_id:item.product_id,sku:item.sku_snapshot,
      product_name:item.product_name_snapshot,unit_id:item.unit_id,unit:item.unit_snapshot,
      quantity:item.quantity_ordered,unit_price:item.unit_price,
      unit_factor:priceQuotes[index].unitFactor||1,
      base_unit_code:priceQuotes[index].baseUnitCode||item.unit_snapshot,
      base_equivalent_quantity:Math.round((Number(item.quantity_ordered)||0)*(Number(priceQuotes[index].unitFactor)||1)*1000)/1000,
      derived_from_unit_code:priceQuotes[index].derivedFromUnitCode||'',
      price_line_total:Math.round(item.unit_price*item.quantity_ordered),
      price_list_id:priceQuotes[index].priceListId,
      price_item_id:priceQuotes[index].priceItemId,
      kv_reference_sku:item.kv_reference_sku,
      tax_rule_id:taxQuotes[index].taxRuleId,
      tax_rate_percent:taxQuotes[index].taxRatePercent,
      tax_included:taxQuotes[index].taxIncluded,
      tax_amount:taxQuotes[index].taxAmount,
      line_total:item.line_total
    })),
    subtotal:subtotal,discount_amount:0,tax_amount:taxTotal,
    merchandise_total_including_tax:lineTotal,delivery_fee:deliveryFee,
    grand_total:grandTotal
  };
  const taxSnapshot={
    version:1,calculated_at:now,
    lines:builtItems.map((item,index)=>({
      order_item_id:item.order_item_id,product_id:item.product_id,
      tax_rule_id:taxQuotes[index].taxRuleId,
      tax_rate_percent:taxQuotes[index].taxRatePercent,
      tax_included:taxQuotes[index].taxIncluded,
      tax_amount:taxQuotes[index].taxAmount
    })),
    tax_total:taxTotal
  };
  const deliverySnapshot=Object.assign({},delivery,{
    customer_address_id:address?address.address_id:'',
    zone_source:address?'SYSTEM_SETTINGS_DELIVERY_ZONE_MAP':'COUNTER_PICKUP',
    distance_source:'NOT_APPLIED_NO_TRUSTED_ROUTE_DISTANCE'
  });
  return {
    order:{
      sales_order_id:String(orderId),order_code:orderCode,
      customer_id:customer.customer_id,sales_user_id:salesOwner,
      created_by:principal.userId,address_id:address?address.address_id:'',
      order_source:principal.userType==='CUSTOMER'?'WEBSITE':
        (mnAuthzHasRole_(principal,'SALES')?'SALES':String(input.order_source||'INTERNAL')),
      order_date:now,requested_delivery_at:input.requested_delivery_at||'',
      confirmed_at:'',recipient_snapshot_json:JSON.stringify(recipient),
      pricing_snapshot_json:JSON.stringify(pricingSnapshot),
      tax_snapshot_json:JSON.stringify(taxSnapshot),
      delivery_fee_snapshot_json:JSON.stringify(deliverySnapshot),
      subtotal:subtotal,discount_amount:0,tax_amount:taxTotal,
      delivery_fee:deliveryFee,grand_total:grandTotal,paid_amount_cache:0,
      payment_status:'UNPAID',fulfillment_status:'DRAFT',
      delivery_status:'NOT_SCHEDULED',
      customer_note:String(input.customer_note||''),
      internal_note:principal.userType==='CUSTOMER'?'':String(input.internal_note||''),
      cancelled_at:'',cancelled_by:'',cancel_reason:'',
      updated_at:now,updated_by:principal.userId
    },
    items:builtItems,
    recipient:recipient
  };
}

/**
 * Required input.idempotency_key (8–128 chars). Same key + same payload resumes
 * a partially completed write; same key + different payload is rejected.
 */
function mnOrderCreateDraft_(input,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.CREATE');
  input=input||{};
  const idempotencyKey=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(idempotencyKey.length>=8 && idempotencyKey.length<=128,
    'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const customer=mnCatalogResolveCustomer_(input,principal);
  const isSales=principal.userType==='STAFF' && mnAuthzHasRole_(principal,'SALES');
  const effectiveSource=principal.userType==='CUSTOMER'?'WEBSITE':
    (isSales?'SALES':String(input.order_source||'INTERNAL'));
  mnAssert_(['WEBSITE','SALES','NPP_DIRECT','INTERNAL'].includes(effectiveSource),
    'Nguồn tạo đơn không hợp lệ.');
  const effectiveSalesOwner=isSales?principal.userId:
    (principal.userType==='CUSTOMER'?'':String(input.sales_user_id||''));
  const normalizedRequest={
    customer_id:customer.customer_id,address_id:String(input.address_id||''),
    delivery_type:String(input.delivery_type||'').toUpperCase(),
    requested_delivery_at:String(input.requested_delivery_at||''),
    customer_note:String(input.customer_note||''),
    order_source:effectiveSource,
    sales_user_id:effectiveSalesOwner,
    internal_note:principal.userType==='CUSTOMER'?'':String(input.internal_note||''),
    items:(Array.isArray(input.items)?input.items:[]).map(item=>({
      product_id:String(item.product_id||''),unit_id:String(item.unit_id||''),
      quantity:Number(item.quantity),kv_reference_sku:String(item.kv_reference_sku||'')
    }))
  };
  const keyHash=mnOrderHash_(idempotencyKey);
  mnAssert_(Array.isArray(input.items),'Danh sách dòng hàng không hợp lệ.');
  const requestHash=mnOrderHash_(normalizedRequest);
  const orderCode='ORD-'+keyHash.slice(0,24).toUpperCase();
  return MN_DB.withLock(()=>{
    let order=MN_DB.all('SalesOrders').find(row=>String(row.order_code)===orderCode);
    const wasExisting=!!order;
    let itemRows=[];
    if (order) {
      const saved=JSON.parse(order.pricing_snapshot_json);
      mnAssert_(saved.idempotency_key_hash===keyHash && saved.request_hash===requestHash,
        'Idempotency key đã được dùng cho một yêu cầu khác.');
      const savedTax=JSON.parse(order.tax_snapshot_json);
      mnAssert_(Array.isArray(saved.lines) && Array.isArray(savedTax.lines) &&
        saved.lines.length===savedTax.lines.length,'Snapshot đơn hàng không đầy đủ; cần đối soát thủ công.');
      saved.lines.forEach((line,index)=>mnAssert_(
        String(line.order_item_id)===String(savedTax.lines[index].order_item_id),
        'Snapshot dòng hàng và VAT không đồng bộ; cần đối soát thủ công.'
      ));
      itemRows=saved.lines.map((line,index)=>({
        order_item_id:line.order_item_id,sales_order_id:order.sales_order_id,
        product_id:line.product_id,sku_snapshot:line.sku,
        product_name_snapshot:line.product_name,unit_id:line.unit_id,
        unit_snapshot:line.unit,quantity_ordered:line.quantity,
        quantity_confirmed:0,quantity_delivered:0,quantity_returned:0,
        unit_price:line.unit_price,discount_amount:0,
        tax_rate:Number(savedTax.lines[index].tax_rate_percent),
        tax_amount:Number(savedTax.lines[index].tax_amount),
        line_total:line.line_total,kv_reference_sku:String(line.kv_reference_sku||''),line_status:'DRAFT'
      }));
    } else {
      const orderId=mnId_();
      const built=mnOrderBuildDraft_(Object.assign({},input,{customer_id:customer.customer_id}),
        principal,orderId,orderCode,requestHash,keyHash);
      order=built.order;
      itemRows=built.items;
      MN_DB.insertUnlocked_('SalesOrders',order,principal.userId);
    }

    // Recover missing child rows using deterministic IDs stored in the header snapshot.
    const missingItems=[];
    itemRows.forEach(item=>{
      const existingItem=MN_DB.byId('SalesOrderItems',item.order_item_id);
      if (existingItem) {
        mnAssert_(String(existingItem.sales_order_id)===String(order.sales_order_id) &&
          String(existingItem.product_id)===String(item.product_id) &&
          Number(existingItem.quantity_ordered)===Number(item.quantity_ordered) &&
          Number(existingItem.unit_price)===Number(item.unit_price) &&
          Number(existingItem.line_total)===Number(item.line_total),
          'Dòng đơn hiện có không khớp snapshot; dừng phục hồi để bảo toàn dữ liệu.');
      } else {
        missingItems.push(item);
      }
    });
    if (missingItems.length) {
      MN_DB.batchInsertUnlocked_('SalesOrderItems',missingItems,principal.userId);
    }
    mnOrderEventUnlocked_(order.sales_order_id,'CREATED',principal.userId,'Tạo đơn hàng',null,{
      order_code:order.order_code,grand_total:order.grand_total
    });
    return {
      success:true,recovered:wasExisting,
      orderId:order.sales_order_id,orderCode:order.order_code,
      itemCount:itemRows.length,grandTotal:order.grand_total,
      fulfillmentStatus:order.fulfillment_status
    };
  });
}

/** Scoped, paginated order list for customer, Sales, warehouse/dispatcher and Admin. */
function mnOrderList_(filters,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.READ');
  filters=filters||{};
  const isAdmin=mnAuthzHasRole_(principal,'ADMIN');
  const isSales=mnAuthzHasRole_(principal,'SALES');
  const isWarehouse=mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH');
  let rows=MN_DB.all('SalesOrders');
  if(principal.userType==='CUSTOMER') {
    rows=rows.filter(row=>String(row.customer_id)===String(principal.customerId));
  } else if(isSales) {
    const assigned=new Set(MN_DB.all('SalesAssignments').filter(row=>
      String(row.sales_user_id)===String(principal.userId)&&row.is_current===true
    ).map(row=>String(row.customer_id)));
    rows=rows.filter(row=>String(row.sales_user_id||'')===String(principal.userId)||
      assigned.has(String(row.customer_id)));
  } else if(!isAdmin&&!isWarehouse) {
    rows=[];
  }
  const fulfillment=String(filters.fulfillment_status||'').toUpperCase();
  const payment=String(filters.payment_status||'').toUpperCase();
  const delivery=String(filters.delivery_status||'').toUpperCase();
  const search=String(filters.search||'').trim().toUpperCase();
  const from=filters.from_date?Date.parse(filters.from_date):-Infinity;
  const to=filters.to_date?Date.parse(filters.to_date+'T23:59:59') : Infinity;
  if(filters.from_date) mnAssert_(Number.isFinite(from),'from_date không hợp lệ.');
  if(filters.to_date) mnAssert_(Number.isFinite(to),'to_date không hợp lệ.');
  rows=rows.filter(row=>{
    if(fulfillment&&String(row.fulfillment_status)!==fulfillment) return false;
    if(payment&&String(row.payment_status)!==payment) return false;
    if(delivery&&String(row.delivery_status)!==delivery) return false;
    if(search) {
      const hay=[row.order_code,row.customer_note,row.internal_note,row.recipient_snapshot_json,row.pricing_snapshot_json]
        .join(' ').toUpperCase();
      if(!hay.includes(search)) return false;
    }
    const time=Date.parse(row.order_date);
    if(Number.isFinite(from)&&time<from) return false;
    if(Number.isFinite(to)&&time>to) return false;
    return true;
  }).sort((a,b)=>Date.parse(b.order_date)-Date.parse(a.order_date));
  const total=rows.length;
  const offset=Math.max(0,Math.floor(Number(filters.offset)||0));
  const limit=Math.min(100,Math.max(1,Math.floor(Number(filters.limit)||20)));
  const items=rows.slice(offset,offset+limit).map(row=>{
    let recipient={};
    let pricing={};
    try { if(row.recipient_snapshot_json) recipient=JSON.parse(row.recipient_snapshot_json); } catch(_) {}
    try { if(row.pricing_snapshot_json) pricing=JSON.parse(row.pricing_snapshot_json); } catch(_) {}
    const summary={
      sales_order_id:row.sales_order_id,order_code:row.order_code,
      order_source:row.order_source||'',
      order_date:row.order_date,requested_delivery_at:row.requested_delivery_at,
      confirmed_at:row.confirmed_at||'',
      cancelled_at:row.cancelled_at||'',cancel_reason:row.cancel_reason||'',
      updated_at:row.updated_at||'',
      subtotal:row.subtotal,discount_amount:row.discount_amount,
      tax_amount:row.tax_amount,delivery_fee:row.delivery_fee,
      grand_total:row.grand_total,paid_amount_cache:row.paid_amount_cache,
      payment_status:row.payment_status,fulfillment_status:row.fulfillment_status,
      delivery_status:row.delivery_status,customer_note:row.customer_note,
      customer_name:recipient.customer_name||recipient.recipient_name||'',
      recipient_phone:recipient.recipient_phone||'',
      item_count:Array.isArray(pricing.lines)?pricing.lines.length:0
    };
    if(principal.userType!=='CUSTOMER') {
      summary.customer_id=row.customer_id;
      summary.sales_user_id=row.sales_user_id;
      if(mnAuthzHasPermission_(principal,'ORDER.INTERNAL_NOTE'))
        summary.internal_note=row.internal_note;
    }
    return summary;
  });
  return {success:true,total,offset,limit,items};
}

function mnOrderGetDetail_(orderId,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.READ');
  mnAuthzRequireOrderScope_(principal,orderId);
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng.');
  const created=MN_DB.byId('SalesOrderEvents',String(orderId)+':CREATED');
  mnAssert_(created,'Đơn hàng đang được hoàn tất; vui lòng thử lại sau.');
  const items=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
  const rawEvents=MN_DB.all('SalesOrderEvents').filter(row=>String(row.sales_order_id)===String(orderId))
    .sort((a,b)=>Date.parse(a.event_at)-Date.parse(b.event_at));
  const vatRow=MN_DB.all('VATRequests').filter(row=>String(row.sales_order_id)===String(orderId))
    .sort((a,b)=>Date.parse(b.requested_at||0)-Date.parse(a.requested_at||0))[0]||null;
  const einv=vatRow?(MN_DB.all('EInvoices').find(ev=>String(ev.vat_request_id)===String(vatRow.vat_request_id))||null):null;
  const vatRequest=vatRow?{
    vatRequestId:vatRow.vat_request_id,requestCode:vatRow.request_code,
    taxName:vatRow.tax_name,taxCode:vatRow.tax_code,taxAddress:vatRow.tax_address,taxEmail:vatRow.tax_email,
    invoiceAmount:Number(vatRow.invoice_amount||0),requestStatus:vatRow.request_status,
    requestedAt:vatRow.requested_at||'',rejectionReason:vatRow.rejection_reason||'',
    eInvoice:einv?{
      eInvoiceId:einv.e_invoice_id,providerCode:einv.provider_code,
      invoiceNumber:einv.invoice_number,invoiceSeries:einv.invoice_series,
      invoiceStatus:einv.invoice_status,invoiceUrl:einv.invoice_url||'',issuedAt:einv.issued_at||''
    }:null
  }:null;
  const shipmentItems=MN_DB.all('ShipmentItems').filter(si=>String(si.sales_order_id)===String(orderId));
  const seenShipments={};
  const shipments=[];
  shipmentItems.forEach(si=>{
    const sid=String(si.shipment_id);
    if(seenShipments[sid]) return;
    seenShipments[sid]=true;
    const sh=MN_DB.byId('Shipments',sid);
    if(!sh) return;
    const veh=sh.vehicle_id?MN_DB.byId('Vehicles',sh.vehicle_id):null;
    const drv=sh.driver_user_id?MN_DB.byId('Users',sh.driver_user_id):null;
    shipments.push(principal.userType==='CUSTOMER'?{
      shipmentCode:sh.shipment_code,shipmentStatus:sh.shipment_status,
      plannedDepartureAt:sh.planned_departure_at||'',actualDepartureAt:sh.actual_departure_at||''
    }:{
      shipmentId:sh.shipment_id,shipmentCode:sh.shipment_code,shipmentStatus:sh.shipment_status,
      driverName:drv?drv.full_name:'',driverPhone:drv?drv.phone:'',
      vehicleCode:veh?veh.vehicle_code:'',licensePlate:veh?veh.license_plate:'',
      plannedDepartureAt:sh.planned_departure_at||'',actualDepartureAt:sh.actual_departure_at||''
    });
  });
  if (principal.userType==='CUSTOMER') {
    const publicOrder={
      order_code:order.order_code,order_source:order.order_source||'',
      order_date:order.order_date,
      requested_delivery_at:order.requested_delivery_at,
      confirmed_at:order.confirmed_at||'',
      cancelled_at:order.cancelled_at||'',cancel_reason:order.cancel_reason||'',
      recipient_snapshot_json:order.recipient_snapshot_json,
      delivery_fee_snapshot_json:order.delivery_fee_snapshot_json||'',
      subtotal:order.subtotal,discount_amount:order.discount_amount,
      tax_amount:order.tax_amount,delivery_fee:order.delivery_fee,
      grand_total:order.grand_total,paid_amount_cache:order.paid_amount_cache,
      payment_status:order.payment_status,fulfillment_status:order.fulfillment_status,
      delivery_status:order.delivery_status,customer_note:order.customer_note
    };
    const publicItems=items.map(row=>({
      sku_snapshot:row.sku_snapshot,product_name_snapshot:row.product_name_snapshot,
      unit_snapshot:row.unit_snapshot,quantity_ordered:row.quantity_ordered,
      quantity_confirmed:row.quantity_confirmed,quantity_delivered:row.quantity_delivered,
      quantity_returned:row.quantity_returned,unit_price:row.unit_price,
      discount_amount:row.discount_amount,tax_rate:row.tax_rate,
      tax_amount:row.tax_amount,line_total:row.line_total,line_status:row.line_status
    }));
    const publicEvents=rawEvents.map(row=>({eventType:row.event_type,eventAt:row.event_at}));
    return {success:true,order:publicOrder,items:publicItems,events:publicEvents,vatRequest:vatRequest,shipments:shipments};
  }
  const itemById={};
  items.forEach(it=>{itemById[String(it.order_item_id)]=it;});
  const allocations=MN_DB.all('Allocations').filter(a=>!!itemById[String(a.order_item_id)]).map(a=>{
    const it=itemById[String(a.order_item_id)]||{};
    const ri=MN_DB.byId('StockReceiptItems',a.receipt_item_id);
    const rc=ri?MN_DB.byId('StockReceipts',ri.receipt_id):null;
    const wh=rc?MN_DB.byId('Warehouses',rc.warehouse_id):null;
    return {
      allocationId:a.allocation_id,orderItemId:a.order_item_id,
      sku:it.sku_snapshot||'',productName:it.product_name_snapshot||'',
      warehouseCode:wh?wh.warehouse_code:'',warehouseName:wh?wh.warehouse_name:'',
      receiptCode:rc?rc.receipt_code:'',
      quantityAllocated:Number(a.quantity_allocated||0),
      quantityFulfilled:Number(a.quantity_fulfilled||0),
      quantityReleased:Number(a.quantity_released||0),
      allocationStatus:a.allocation_status
    };
  });
  const receiptAllocations=MN_DB.all('ReceiptAllocations').filter(ra=>String(ra.sales_order_id)===String(orderId)).map(ra=>{
    const rct=MN_DB.byId('Receipts',ra.receipt_id);
    return {
      allocationId:ra.receipt_allocation_id,receiptId:ra.receipt_id,
      receiptCode:rct?rct.receipt_code:'',paymentMethod:rct?rct.payment_method:'',
      allocatedAmount:Number(ra.allocated_amount||0),
      allocatedAt:ra.allocated_at||'',status:ra.status
    };
  });
  const actorUsersById={};
  MN_DB.all('Users').forEach(u=>{actorUsersById[String(u.user_id)]=u;});
  return {
    success:true,order:order,items:items,
    events:rawEvents.map(row=>{
      const actor=actorUsersById[String(row.actor_user_id)]||{};
      return {
        eventType:row.event_type,eventAt:row.event_at,reason:row.reason||'',
        actorUserId:row.actor_user_id||'',actorName:actor.full_name||actor.username||'',
        oldValueJson:row.old_value_json||'',newValueJson:row.new_value_json||''
      };
    }),
    allocations:allocations,shipments:shipments,receiptAllocations:receiptAllocations,vatRequest:vatRequest
  };
}

function mnOrderConfirm_(orderId,reason,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.CONFIRM');
  mnAuthzRequireOrderScope_(principal,orderId);
  return MN_DB.withLock(()=>{
    const order=MN_DB.byId('SalesOrders',orderId);
    mnAssert_(order,'Không tìm thấy đơn hàng.');
    mnAssert_(['DRAFT','CONFIRMED'].includes(String(order.fulfillment_status)),
      'Chỉ xác nhận được đơn ở trạng thái DRAFT hoặc CONFIRMED.');
    mnAssert_(!!MN_DB.byId('SalesOrderEvents',String(orderId)+':CREATED'),
      'Đơn hàng chưa hoàn tất khởi tạo.');
    const items=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
    mnAssert_(items.length>0,'Đơn hàng không có dòng hàng.');
    if (String(order.fulfillment_status)==='DRAFT') {
      MN_DB.updateUnlocked_('SalesOrders',orderId,{
        fulfillment_status:'CONFIRMED',confirmed_at:mnNow_()
      },principal.userId,String(reason||'Confirm order'));
    }
    const itemUpdates=items.filter(item=>String(item.line_status)!=='CONFIRMED').map(item=>({
      id:item.order_item_id,
      changes:{quantity_confirmed:Number(item.quantity_ordered),line_status:'CONFIRMED'}
    }));
    if (itemUpdates.length) {
      MN_DB.batchUpdateUnlocked_('SalesOrderItems',itemUpdates,principal.userId,'Confirm order item');
    }
    mnOrderEventUnlocked_(orderId,'CONFIRMED',principal.userId,String(reason||'Xác nhận đơn hàng'),{
      fulfillment_status:'DRAFT'
    },{fulfillment_status:'CONFIRMED'});
    // Recoverable append-only receivable entry; deterministic ID prevents duplicates
    // when a prior Sheets write partially completed and the caller retries.
    mnFinancePostOrderDebitUnlocked_(orderId,principal.userId);
    return {success:true,orderId,fulfillmentStatus:'CONFIRMED',confirmedItems:items.length};
  });
}

function mnOrderCancel_(orderId,reason,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.CANCEL');
  mnAuthzRequireOrderScope_(principal,orderId);
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do hủy đơn.');
  return MN_DB.withLock(()=>{
    const order=MN_DB.byId('SalesOrders',orderId);
    mnAssert_(order,'Không tìm thấy đơn hàng.');
    mnAssert_(String(order.fulfillment_status)!=='DELIVERED',
      'Không thể hủy đơn đã giao; phải xử lý trả hàng/đảo nghiệp vụ.');
    const orderItems=MN_DB.all('SalesOrderItems').filter(item=>String(item.sales_order_id)===String(orderId));
    const orderItemIds=new Set(orderItems.map(item=>String(item.order_item_id)));
    const activeReservations=MN_DB.all('StockReservations').filter(row=>
      orderItemIds.has(String(row.order_item_id)) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    );
    const activeInbound=MN_DB.all('InboundReservations').filter(row=>
      orderItemIds.has(String(row.order_item_id)) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    );
    const allocations=MN_DB.all('Allocations').filter(row=>orderItemIds.has(String(row.order_item_id)));
    const activeAllocations=allocations.filter(row=>
      ['RESERVED','PARTIAL'].includes(String(row.allocation_status))
    );
    const fulfilledAllocations=allocations.filter(row=>Number(row.quantity_fulfilled||0)>0 ||
      String(row.allocation_status)==='FULFILLED');
    const shipmentItems=MN_DB.all('ShipmentItems').filter(row=>String(row.sales_order_id)===String(orderId));
    const blockingShipmentItems=shipmentItems.filter(item=>{
      const shipment=MN_DB.byId('Shipments',item.shipment_id);
      if(shipment&&shipment.shipment_status==='CANCELLED') return false;
      return !(shipment&&shipment.shipment_status==='RETURNED' &&
        Number(item.quantity_delivered||0)===0 &&
        Number(item.quantity_failed||0)===Number(item.quantity_returned||0));
    });
    const receiptAllocations=MN_DB.all('ReceiptAllocations').filter(row=>
      String(row.sales_order_id)===String(orderId) && String(row.status)==='ACTIVE' &&
      Number(row.allocated_amount||0)>0
    );
    const vatRequests=MN_DB.all('VATRequests').filter(row=>
      String(row.sales_order_id)===String(orderId) &&
      !['REJECTED','CANCELLED'].includes(String(row.request_status))
    );
    const pointTransactions=MN_DB.all('PointTransactions').filter(row=>String(row.sales_order_id)===String(orderId));
    mnAssert_(!activeReservations.length && !activeInbound.length && !activeAllocations.length &&
      !fulfilledAllocations.length && !blockingShipmentItems.length && !receiptAllocations.length &&
      !vatRequests.length && !pointTransactions.length &&
      !['PLANNED','IN_TRANSIT','PARTIAL','DELIVERED'].includes(String(order.delivery_status)),
      'Đơn còn giữ chỗ, phân bổ, giao hàng, khoản thu đang phân bổ, VAT hoặc điểm chưa được xử lý đảo.');
    const alreadyCancelled=String(order.fulfillment_status)==='CANCELLED';
    mnAssert_(alreadyCancelled || ['DRAFT','CONFIRMED'].includes(String(order.fulfillment_status)),
      'Trạng thái đơn hiện tại không cho phép hủy trực tiếp.');
    // Reverse the original receivable only after payment allocations and all
    // other order-side commitments have been neutralized.
    mnFinanceReverseOrderDebitUnlocked_(orderId,principal.userId,String(reason).trim());
    if (!alreadyCancelled) {
      MN_DB.updateUnlocked_('SalesOrders',orderId,{
        fulfillment_status:'CANCELLED',cancelled_at:mnNow_(),
        cancelled_by:principal.userId,cancel_reason:String(reason).trim()
      },principal.userId,String(reason).trim());
    }
    const itemUpdates=orderItems.filter(item=>String(item.line_status)!=='CANCELLED').map(item=>({
      id:item.order_item_id,
      changes:{line_status:'CANCELLED'}
    }));
    if (itemUpdates.length) {
      MN_DB.batchUpdateUnlocked_('SalesOrderItems',itemUpdates,
        principal.userId,'Cancel order item: '+String(reason).trim());
    }
    mnOrderEventUnlocked_(orderId,'CANCELLED',principal.userId,String(reason).trim(),
      {fulfillment_status:order.fulfillment_status},{fulfillment_status:'CANCELLED'});
    return {success:true,recovered:alreadyCancelled,orderId,fulfillmentStatus:'CANCELLED',cancelledItems:orderItems.length};
  });
}

const MN_GUEST_WEB_ACTOR_ID = 'MN_GUEST_WEB_ACTOR';

function mnOrderEnsureGuestActorUnlocked_() {
  const existing = MN_DB.byId('Users', MN_GUEST_WEB_ACTOR_ID);
  if (existing && String(existing.status) === 'ACTIVE') return existing;
  const now = mnNow_();
  if (!existing) {
    MN_DB.insertUnlocked_('Users', {
      user_id: MN_GUEST_WEB_ACTOR_ID,
      username: '__mn_guest_web_actor__',
      phone: '',
      email: '',
      password_hash: 'DISABLED_SYSTEM_GUEST_ACTOR',
      password_salt: '',
      user_type: 'CUSTOMER',
      full_name: 'Khách đặt nhanh Website (Guest)',
      avatar_url: '',
      phone_verified_at: '',
      email_verified_at: '',
      last_login_at: '',
      status: 'ACTIVE',
      created_at: now,
      created_by: '',
      updated_at: now,
      updated_by: ''
    }, null);
    return MN_DB.byId('Users', MN_GUEST_WEB_ACTOR_ID);
  }
  return MN_DB.updateUnlocked_('Users', MN_GUEST_WEB_ACTOR_ID, { status: 'ACTIVE', updated_at: now }, null, 'Reactivate system guest actor');
}

function mnOrderResolveOrCreateGuestCustomerUnlocked_(recipientName, phone, email, actorId) {
  const now = mnNow_();
  const matchedContact = MN_DB.all('CustomerContacts').find(cc => {
    if (String(cc.status) !== 'ACTIVE') return false;
    if (mnAuthNormalizePhone_(cc.phone || '') !== phone) return false;
    const cust = MN_DB.byId('Customers', cc.customer_id);
    return cust && String(cust.status) === 'ACTIVE' && !cust.user_id &&
      String(cust.customer_type) === 'RETAIL' && String(cust.customer_source) === 'WEBSITE';
  });
  if (matchedContact) {
    const existingCust = MN_DB.byId('Customers', matchedContact.customer_id);
    if (email && !matchedContact.email) {
      MN_DB.updateUnlocked_('CustomerContacts', matchedContact.contact_id, { email: email, updated_at: now, updated_by: actorId }, actorId, 'Update guest contact email');
    }
    return existingCust;
  }
  const customerId = mnId_();
  const code = 'GST-' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyMMdd') + '-' + customerId.slice(0, 8).toUpperCase();
  const registeredExists = MN_DB.all('Users').some(u =>
    String(u.user_id) !== MN_GUEST_WEB_ACTOR_ID && mnAuthNormalizePhone_(u.phone || u.username) === phone
  );
  MN_DB.insertUnlocked_('Customers', {
    customer_id: customerId,
    customer_code: code,
    customer_name: recipientName,
    customer_type: 'RETAIL',
    user_id: '',
    tax_code: '',
    company_name: '',
    default_address_id: '',
    customer_source: 'WEBSITE',
    tier_code: '',
    tier_approved_at: '',
    total_eligible_purchase: 0,
    status: 'ACTIVE',
    notes: registeredExists ? 'Khách đặt không đăng nhập (SĐT trùng tài khoản Website)' : 'Khách đặt hàng nhanh không đăng nhập (Guest)',
    created_at: now,
    created_by: actorId,
    updated_at: now,
    updated_by: actorId
  }, actorId);
  MN_DB.insertUnlocked_('CustomerContacts', {
    contact_id: mnId_(),
    customer_id: customerId,
    contact_name: recipientName,
    phone: phone,
    email: email,
    contact_role: 'GUEST',
    is_primary: true,
    verified_at: '',
    status: 'ACTIVE',
    created_at: now,
    created_by: actorId,
    updated_at: now,
    updated_by: actorId
  }, actorId);
  return MN_DB.byId('Customers', customerId);
}

function mnOrderPlaceGuestOrder_(input) {
  mnRegisterAllSchemas();
  input = input || {};
  const idempotencyKey = mnCatalogText_(input.idempotency_key, 'idempotency_key');
  mnAssert_(idempotencyKey.length >= 8 && idempotencyKey.length <= 128, 'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const recipientName = String(input.recipient_name || '').trim();
  mnAssert_(recipientName.length >= 2 && recipientName.length <= 120, 'Vui lòng nhập đầy đủ họ tên người nhận (tối thiểu 2 ký tự).');
  const rawPhone = mnAuthNormalizePhone_(input.recipient_phone || '');
  mnAssert_(/^(0(?:3|5|7|8|9)\d{8}|02\d{8,9})$/.test(rawPhone),
    'Số điện thoại người nhận chưa đúng định dạng Việt Nam (10 số bắt đầu 03/05/07/08/09 hoặc số bàn 02).');
  const email = String(input.email || '').trim().toLowerCase();
  mnAssert_(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Email không hợp lệ.');

  const deliveryType = mnCatalogText_(input.delivery_type || 'STANDARD', 'hình thức giao hàng').toUpperCase();
  const isCounterPickup = deliveryType === 'COUNTER_PICKUP';

  const lat = input.latitude === '' || input.latitude == null ? '' : Number(input.latitude);
  const lng = input.longitude === '' || input.longitude == null ? '' : Number(input.longitude);
  mnAssert_((lat === '' && lng === '') || (lat !== '' && lng !== ''), 'Tọa độ vĩ độ và kinh độ GPS phải đi cùng nhau.');
  if (lat !== '') {
    mnAssert_(Number.isFinite(lat) && lat >= -90 && lat <= 90, 'Vĩ độ GPS không hợp lệ.');
    mnAssert_(Number.isFinite(lng) && lng >= -180 && lng <= 180, 'Kinh độ GPS không hợp lệ.');
    mnAssert_(!(lat === 0 && lng === 0), 'Tọa độ GPS (0, 0) không hợp lệ.');
  }

  let province = '', district = '', ward = '', addressLine = '';
  if (!isCounterPickup) {
    province = String(input.province || '').trim();
    district = String(input.district || '').trim();
    ward = String(input.ward || '').trim();
    addressLine = String(input.address_line || '').trim();
    mnAssert_(province.length >= 2, 'Vui lòng nhập đầy đủ Tỉnh / Thành phố giao hàng.');
    mnAssert_(district.length >= 2, 'Vui lòng nhập đầy đủ Quận / Huyện giao hàng.');
    mnAssert_(ward.length >= 2, 'Vui lòng nhập đầy đủ Phường / Xã giao hàng.');
    mnAssert_(addressLine.length >= 5, 'Vui lòng nhập địa chỉ chi tiết (số nhà, tên đường tối thiểu 5 ký tự).');
    mnAssert_((lat !== '' && lng !== '') || input.manual_address_confirmed === true,
      'Vui lòng bấm lấy tọa độ vị trí GPS (hoặc đánh dấu xác nhận địa chỉ thủ công) để giao hàng chính xác.');
  }

  mnAssert_(Array.isArray(input.items) && input.items.length > 0 && input.items.length <= 100,
    'Đơn hàng phải có từ 1 đến 100 dòng sản phẩm.');

  const keyHash = mnOrderHash_(idempotencyKey);
  const normalizedRequest = {
    recipient_name: recipientName,
    recipient_phone: rawPhone,
    email: email,
    delivery_type: deliveryType,
    province: province,
    district: district,
    ward: ward,
    address_line: addressLine,
    latitude: lat,
    longitude: lng,
    requested_delivery_at: String(input.requested_delivery_at || ''),
    customer_note: String(input.customer_note || ''),
    items: input.items.map(item => ({
      product_id: String((item && item.product_id) || ''),
      unit_id: String((item && item.unit_id) || ''),
      quantity: Number(item && item.quantity)
    }))
  };
  const requestHash = mnOrderHash_(normalizedRequest);
  const orderCode = 'ORD-G' + keyHash.slice(0, 23).toUpperCase();

  // Compute authoritative RETAIL quote before writing to guarantee fail-fast validation
  const guestQuote = mnCatalogQuoteGuestOrder_({
    delivery_type: deliveryType,
    province: province,
    district: district,
    ward: ward,
    address_line: addressLine,
    items: normalizedRequest.items
  });

  const subtotal = mnOrderMoney_(guestQuote.subtotal, 'Tạm tính');
  const taxTotal = mnOrderMoney_(guestQuote.taxTotal, 'Tổng VAT');
  const lineTotal = mnOrderMoney_(guestQuote.merchandiseTotal, 'Tổng dòng hàng');
  const deliveryFee = mnOrderMoney_(guestQuote.deliveryFee, 'Phí giao hàng');
  const grandTotal = mnOrderMoney_(guestQuote.grandTotal, 'Tổng thanh toán');

  const cache = (typeof CacheService !== 'undefined' && CacheService.getScriptCache) ? CacheService.getScriptCache() : null;
  const burstKey = 'MN_GUEST_BURST_' + mnOrderHash_(rawPhone).slice(0, 20);

  const outcome = MN_DB.withLock(() => {
    const actor = mnOrderEnsureGuestActorUnlocked_();
    let order = MN_DB.all('SalesOrders').find(row => String(row.order_code) === orderCode);
    const wasExisting = !!order;
    let itemRows = [];
    let resolvedCustomer = null;
    let savedAddr = null;

    if (order) {
      const saved = JSON.parse(order.pricing_snapshot_json);
      mnAssert_(saved.idempotency_key_hash === keyHash && saved.request_hash === requestHash,
        'Idempotency key đã được dùng cho một đơn hàng khác.', 'CONFLICT');
      const savedTax = JSON.parse(order.tax_snapshot_json);
      itemRows = saved.lines.map((line, index) => ({
        order_item_id: line.order_item_id,
        sales_order_id: order.sales_order_id,
        product_id: line.product_id,
        sku_snapshot: line.sku,
        product_name_snapshot: line.product_name,
        unit_id: line.unit_id,
        unit_snapshot: line.unit,
        quantity_ordered: line.quantity,
        quantity_confirmed: 0,
        quantity_delivered: 0,
        quantity_returned: 0,
        unit_price: line.unit_price,
        discount_amount: 0,
        tax_rate: Number(savedTax.lines[index].tax_rate_percent),
        tax_amount: Number(savedTax.lines[index].tax_amount),
        line_total: line.line_total,
        kv_reference_sku: '',
        line_status: 'DRAFT'
      }));
      resolvedCustomer = MN_DB.byId('Customers', order.customer_id);
    } else {
      if (cache) {
        const curCount = Number(cache.get(burstKey) || 0);
        mnAssert_(curCount < 25, 'Số điện thoại này vừa gửi quá nhiều đơn liên tiếp; vui lòng thử lại sau ít phút.', 'RATE_LIMITED');
        cache.put(burstKey, String(curCount + 1), 900);
      }

      const now = mnNow_();
      const orderId = mnId_();
      resolvedCustomer = mnOrderResolveOrCreateGuestCustomerUnlocked_(recipientName, rawPhone, email, actor.user_id);

      if (!isCounterPickup) {
        const addressId = 'ADDR-G' + mnOrderHash_({ customer_id: resolvedCustomer.customer_id, key: keyHash }).slice(0, 26).toUpperCase();
        savedAddr = MN_DB.byId('CustomerAddresses', addressId);
        if (!savedAddr) {
          const isFirstAddr = !resolvedCustomer.default_address_id;
          MN_DB.insertUnlocked_('CustomerAddresses', {
            address_id: addressId,
            customer_id: resolvedCustomer.customer_id,
            recipient_name: recipientName,
            recipient_phone: rawPhone,
            province: province,
            district: district,
            ward: ward,
            address_line: addressLine,
            latitude: lat,
            longitude: lng,
            access_instructions: String(input.access_instructions || '').trim(),
            truck_access: input.truck_access === true,
            parking_notes: String(input.parking_notes || '').trim(),
            delivery_time_note: String(input.delivery_time_note || '').trim(),
            fragile_handling_note: String(input.fragile_handling_note || '').trim(),
            is_default: isFirstAddr,
            status: 'ACTIVE',
            created_at: now,
            created_by: actor.user_id,
            updated_at: now,
            updated_by: actor.user_id
          }, actor.user_id);
          if (isFirstAddr) {
            MN_DB.updateUnlocked_('Customers', resolvedCustomer.customer_id, { default_address_id: addressId, updated_at: now, updated_by: actor.user_id }, actor.user_id, 'Set initial guest delivery address');
          }
          savedAddr = MN_DB.byId('CustomerAddresses', addressId);
        }
      }

      itemRows = guestQuote.lines.map((ql, index) => ({
        order_item_id: String(orderId) + '-I' + String(index + 1).padStart(3, '0'),
        sales_order_id: String(orderId),
        product_id: ql.productId,
        sku_snapshot: ql.sku,
        product_name_snapshot: ql.productName,
        unit_id: ql.unitId,
        unit_snapshot: ql.unitCode,
        quantity_ordered: ql.quantity,
        quantity_confirmed: 0,
        quantity_delivered: 0,
        quantity_returned: 0,
        unit_price: ql.unitPrice,
        discount_amount: 0,
        tax_rate: ql.taxRate,
        tax_amount: ql.taxAmount,
        line_total: ql.lineTotal,
        kv_reference_sku: '',
        line_status: 'DRAFT'
      }));

      const recipientSnap = {
        is_guest: true,
        customer_id: resolvedCustomer.customer_id,
        customer_code: resolvedCustomer.customer_code,
        customer_name: recipientName,
        address_id: savedAddr ? savedAddr.address_id : '',
        recipient_name: recipientName,
        recipient_phone: rawPhone,
        recipient_email: email,
        province: isCounterPickup ? '' : province,
        district: isCounterPickup ? '' : district,
        ward: isCounterPickup ? '' : ward,
        address_line: isCounterPickup ? 'Nhận tại kho / Bán tại quầy (MN_PPTANSAIGON)' : addressLine,
        latitude: lat,
        longitude: lng,
        gps_accuracy_m: input.gps_accuracy_m != null && input.gps_accuracy_m !== '' ? Number(input.gps_accuracy_m) : '',
        geocode_provider: String(input.geocode_provider || '').trim(),
        access_instructions: String(input.access_instructions || '').trim(),
        truck_access: input.truck_access === true,
        parking_notes: String(input.parking_notes || '').trim(),
        delivery_time_note: String(input.delivery_time_note || '').trim(),
        fragile_handling_note: String(input.fragile_handling_note || '').trim()
      };

      const pricingSnapshot = {
        version: 1,
        is_guest: true,
        idempotency_key_hash: keyHash,
        request_hash: requestHash,
        currency: 'VND',
        calculated_at: now,
        lines: itemRows.map((it, idx) => ({
          order_item_id: it.order_item_id,
          product_id: it.product_id,
          sku: it.sku_snapshot,
          product_name: it.product_name_snapshot,
          unit_id: it.unit_id,
          unit: it.unit_snapshot,
          quantity: it.quantity_ordered,
          unit_price: it.unit_price,
          unit_factor: guestQuote.lines[idx].unitFactor || 1,
          base_unit_code: guestQuote.lines[idx].baseUnitCode || it.unit_snapshot,
          base_equivalent_quantity: Math.round((Number(it.quantity_ordered) || 0) * (Number(guestQuote.lines[idx].unitFactor) || 1) * 1000) / 1000,
          derived_from_unit_code: guestQuote.lines[idx].derivedFromUnitCode || '',
          price_line_total: Math.round(it.unit_price * it.quantity_ordered),
          price_list_id: guestQuote.lines[idx].priceListId,
          price_item_id: guestQuote.lines[idx].priceItemId,
          kv_reference_sku: '',
          tax_rule_id: guestQuote.lines[idx].taxRuleId,
          tax_rate_percent: guestQuote.lines[idx].taxRate,
          tax_included: guestQuote.lines[idx].taxIncluded,
          tax_amount: guestQuote.lines[idx].taxAmount,
          line_total: it.line_total
        })),
        subtotal: subtotal,
        discount_amount: 0,
        tax_amount: taxTotal,
        merchandise_total_including_tax: lineTotal,
        delivery_fee: deliveryFee,
        grand_total: grandTotal
      };

      const taxSnapshot = {
        version: 1,
        tax_rule_pending: !!guestQuote.taxRulePending,
        calculated_at: now,
        lines: itemRows.map((it, idx) => ({
          order_item_id: it.order_item_id,
          product_id: it.product_id,
          tax_rule_id: guestQuote.lines[idx].taxRuleId,
          tax_rate_percent: guestQuote.lines[idx].taxRate,
          tax_included: guestQuote.lines[idx].taxIncluded,
          tax_amount: guestQuote.lines[idx].taxAmount
        })),
        tax_total: taxTotal
      };

      const deliverySnapshot = Object.assign({}, guestQuote.delivery || {}, {
        customer_address_id: savedAddr ? savedAddr.address_id : '',
        zone_source: isCounterPickup ? 'COUNTER_PICKUP' : 'SYSTEM_SETTINGS_DELIVERY_ZONE_MAP',
        distance_source: lat !== '' ? 'GPS_COORDS_RECORDED_AWAITING_ROUTE' : 'NOT_APPLIED_NO_TRUSTED_ROUTE_DISTANCE'
      });

      order = {
        sales_order_id: String(orderId),
        order_code: orderCode,
        customer_id: resolvedCustomer.customer_id,
        sales_user_id: '',
        created_by: actor.user_id,
        address_id: savedAddr ? savedAddr.address_id : '',
        order_source: 'WEBSITE',
        order_date: now,
        requested_delivery_at: String(input.requested_delivery_at || ''),
        confirmed_at: '',
        recipient_snapshot_json: JSON.stringify(recipientSnap),
        pricing_snapshot_json: JSON.stringify(pricingSnapshot),
        tax_snapshot_json: JSON.stringify(taxSnapshot),
        delivery_fee_snapshot_json: JSON.stringify(deliverySnapshot),
        subtotal: subtotal,
        discount_amount: 0,
        tax_amount: taxTotal,
        delivery_fee: deliveryFee,
        grand_total: grandTotal,
        paid_amount_cache: 0,
        payment_status: 'UNPAID',
        fulfillment_status: 'DRAFT',
        delivery_status: 'NOT_SCHEDULED',
        customer_note: String(input.customer_note || ''),
        internal_note: '[GUEST WEB]' + (lat !== '' ? ' GPS: ' + lat + ',' + lng : ' Không có GPS (KH tự xác nhận)'),
        cancelled_at: '',
        cancelled_by: '',
        cancel_reason: '',
        updated_at: now,
        updated_by: actor.user_id
      };
      MN_DB.insertUnlocked_('SalesOrders', order, actor.user_id);
    }

    const missingItems = itemRows.filter(it => !MN_DB.byId('SalesOrderItems', it.order_item_id));
    if (missingItems.length) MN_DB.batchInsertUnlocked_('SalesOrderItems', missingItems, actor.user_id);
    mnOrderEventUnlocked_(order.sales_order_id, 'CREATED', actor.user_id, 'Khách đặt nhanh không đăng nhập (Guest)', null, {
      order_code: order.order_code,
      grand_total: order.grand_total,
      is_guest: true
    });

    let recSummary = {};
    try { recSummary = JSON.parse(order.recipient_snapshot_json || '{}'); } catch (_) {}
    return {
      success: true,
      recovered: wasExisting,
      isGuest: true,
      orderId: order.sales_order_id,
      orderCode: order.order_code,
      customerCode: resolvedCustomer ? resolvedCustomer.customer_code : '',
      itemCount: itemRows.length,
      subtotal: Number(order.subtotal || 0),
      taxTotal: Number(order.tax_amount || 0),
      deliveryFee: Number(order.delivery_fee || 0),
      grandTotal: Number(order.grand_total || 0),
      fulfillmentStatus: order.fulfillment_status,
      deliveryType: deliveryType,
      deliveryRuleName: guestQuote.deliveryRuleName || '',
      taxRulePending: !!guestQuote.taxRulePending,
      deliveryRulePending: !!guestQuote.deliveryRulePending,
      recipientSummary: {
        recipientName: recSummary.recipient_name || recipientName,
        recipientPhone: recSummary.recipient_phone || rawPhone,
        addressLine: recSummary.address_line || addressLine,
        ward: recSummary.ward || ward,
        district: recSummary.district || district,
        province: recSummary.province || province,
        latitude: recSummary.latitude !== undefined ? recSummary.latitude : lat,
        longitude: recSummary.longitude !== undefined ? recSummary.longitude : lng
      }
    };
  });

  if (!outcome.recovered) mnCatalogInvalidateStorefrontCache_();
  return outcome;
}

/* ================= SOURCE: gas/db/services/22_KiotVietOrderImport.gs ================= */

/**
 * KiotViet detailed-order export importer – Backend 2 only.
 *
 * Exact 39-column mapping is locked to the verified XLSX header order
 * A:AM. Ownership scope is Chi nhánh xử lý = MN_PPTANSAIGON.
 * This importer writes source archive tables only; it never creates CRM
 * customers, internal SalesOrders, inventory, receipts or customer debt.
 *
 * Import is stage -> inspect -> explicit commit. Re-import unchanged payload
 * updates last-seen metadata without creating a new version.
 */

const MN_KV_ORDER_SOURCE_HEADERS = Object.freeze([
  'Chi nhánh xử lý','Chi nhánh tạo','Mã đặt hàng','Mã hóa đơn','Thời gian',
  'Thời gian tạo','Mã khách hàng','Tên khách hàng','Điện thoại',
  'Địa chỉ (Khách hàng)','Khu vực (Khách hàng)','Phường/Xã (Khách hàng)',
  'Người nhận đặt','Kênh bán','Người tạo','Ghi chú','Tổng tiền hàng',
  'Giảm giá phiếu đặt','Khách cần trả','Khách đã trả','Tiền mặt','Thẻ','ĐVT',
  'Chuyển khoản','Ví','Điểm','Thời gian giao hàng','Trạng thái','Mã hàng',
  'Mã vạch','Tên hàng','Thương hiệu','Ghi chú hàng hóa','Số lượng',
  'Đơn giá','Giảm giá %','Giảm giá','Giá bán','Thành tiền'
]);

function mnKvOrderRawText_(value) {
  if (value===null || value===undefined) return '';
  return value instanceof Date ? value.toISOString() : String(value);
}

function mnKvOrderDecimal_(value,label,allowBlank) {
  if (value===null || value===undefined || String(value).trim()==='') {
    mnAssert_(allowBlank!==false,'Thiếu '+label+'.');
    return '';
  }
  if (typeof value==='number') {
    mnAssert_(Number.isFinite(value),label+' không hợp lệ.');
    return value;
  }
  let s=String(value).trim().replace(/\s/g,'').replace(/[^0-9,\.\-]/g,'');
  const comma=s.lastIndexOf(','), dot=s.lastIndexOf('.');
  if (comma>=0 && dot>=0) {
    if (comma>dot) s=s.replace(/\./g,'').replace(',','.');
    else s=s.replace(/,/g,'');
  } else if (comma>=0) {
    const decimals=s.length-comma-1;
    s=decimals>0 && decimals<=2 ? s.replace(',','.') : s.replace(/,/g,'');
  } else if (dot>=0) {
    const decimals=s.length-dot-1;
    if (decimals===3) s=s.replace(/\./g,'');
  }
  const n=Number(s);
  mnAssert_(Number.isFinite(n),label+' không hợp lệ: '+value);
  return n;
}

function mnKvOrderMoney_(value,label,allowBlank) {
  const n=mnKvOrderDecimal_(value,label,allowBlank);
  if (n==='') return '';
  const rounded=Math.round(n);
  mnAssert_(Number.isSafeInteger(rounded) && rounded>=0,label+' phải là số tiền không âm trong phạm vi an toàn.');
  return rounded;
}

function mnKvOrderInteger_(value,label,allowBlank) {
  const n=mnKvOrderDecimal_(value,label,allowBlank);
  if (n==='') return '';
  mnAssert_(Number.isSafeInteger(n),label+' phải là số nguyên.');
  return n;
}

function mnKvNormalizeOrderRow_(raw) {
  const handling=mnKvOrderRawText_(raw['Chi nhánh xử lý']);
  const orderCode=mnKvOrderRawText_(raw['Mã đặt hàng']);
  mnAssert_(handling.trim(),'Thiếu Chi nhánh xử lý; không thể xác định NPP sở hữu đơn nguồn.');
  mnAssert_(orderCode.trim(),'Thiếu Mã đặt hàng.');
  const header={
    kv_order_code:orderCode,kv_invoice_code:mnKvOrderRawText_(raw['Mã hóa đơn']),
    kv_order_time:mnKvOrderRawText_(raw['Thời gian']),
    kv_created_at:mnKvOrderRawText_(raw['Thời gian tạo']),
    kv_delivery_time:mnKvOrderRawText_(raw['Thời gian giao hàng']),
    kv_order_status:mnKvOrderRawText_(raw['Trạng thái']),
    kv_handling_branch:handling,
    kv_created_branch:mnKvOrderRawText_(raw['Chi nhánh tạo']),
    kv_customer_code:mnKvOrderRawText_(raw['Mã khách hàng']),
    kv_customer_name:mnKvOrderRawText_(raw['Tên khách hàng']),
    kv_customer_phone:mnKvOrderRawText_(raw['Điện thoại']),
    kv_customer_address:mnKvOrderRawText_(raw['Địa chỉ (Khách hàng)']),
    kv_customer_area:mnKvOrderRawText_(raw['Khu vực (Khách hàng)']),
    kv_customer_ward:mnKvOrderRawText_(raw['Phường/Xã (Khách hàng)']),
    kv_receiver_name:mnKvOrderRawText_(raw['Người nhận đặt']),
    kv_sales_channel:mnKvOrderRawText_(raw['Kênh bán']),
    kv_creator_name:mnKvOrderRawText_(raw['Người tạo']),
    kv_order_note:mnKvOrderRawText_(raw['Ghi chú']),
    kv_order_subtotal:mnKvOrderMoney_(raw['Tổng tiền hàng'],'Tổng tiền hàng',true),
    kv_order_discount_amt:mnKvOrderMoney_(raw['Giảm giá phiếu đặt'],'Giảm giá phiếu đặt',true),
    kv_amount_due:mnKvOrderMoney_(raw['Khách cần trả'],'Khách cần trả',true),
    kv_amount_paid:mnKvOrderMoney_(raw['Khách đã trả'],'Khách đã trả',true),
    kv_pay_cash:mnKvOrderMoney_(raw['Tiền mặt'],'Tiền mặt',true),
    kv_pay_card:mnKvOrderMoney_(raw['Thẻ'],'Thẻ',true),
    kv_pay_transfer:mnKvOrderMoney_(raw['Chuyển khoản'],'Chuyển khoản',true),
    kv_pay_wallet:mnKvOrderMoney_(raw['Ví'],'Ví',true),
    kv_pay_points:mnKvOrderInteger_(raw['Điểm'],'Điểm loyalty',true)
  };
  const item={
    kv_sku_code:mnKvOrderRawText_(raw['Mã hàng']),
    kv_barcode:mnKvOrderRawText_(raw['Mã vạch']),
    kv_product_name:mnKvOrderRawText_(raw['Tên hàng']),
    kv_brand_name:mnKvOrderRawText_(raw['Thương hiệu']),
    kv_uom:mnKvOrderRawText_(raw['ĐVT']),
    kv_item_note:mnKvOrderRawText_(raw['Ghi chú hàng hóa']),
    kv_qty:mnKvOrderDecimal_(raw['Số lượng'],'Số lượng',false),
    kv_unit_price:mnKvOrderDecimal_(raw['Đơn giá'],'Đơn giá',true),
    kv_item_discount_pct:mnKvOrderDecimal_(raw['Giảm giá %'],'Giảm giá %',true),
    kv_item_discount_amt:mnKvOrderMoney_(raw['Giảm giá'],'Giảm giá dòng',true),
    kv_sell_price:mnKvOrderDecimal_(raw['Giá bán'],'Giá bán',true),
    kv_line_total:mnKvOrderMoney_(raw['Thành tiền'],'Thành tiền',true)
  };
  mnAssert_(item.kv_qty>0,'Số lượng phải lớn hơn 0.');
  ['kv_unit_price','kv_sell_price'].forEach(key=>{
    if(item[key]!=='') mnAssert_(item[key]>=0,key+' không được âm.');
  });
  mnAssert_(item.kv_sku_code || item.kv_barcode || String(item.kv_product_name).trim(),
    'Dòng hàng thiếu SKU, barcode và tên hàng; không thể định danh.');
  if (item.kv_item_discount_pct!=='') {
    mnAssert_(item.kv_item_discount_pct>=0 && item.kv_item_discount_pct<=100,
      'Giảm giá % phải nằm trong khoảng 0–100.');
  }
  if (header.kv_pay_points!=='') mnAssert_(header.kv_pay_points>=0,'Điểm loyalty không được âm.');
  return {source_scope_code:'MN_PPTANSAIGON',source_order_id:orderCode,header,item};
}

function mnKvOrderBaseIdentity_(item) {
  const unit=mnKvNormalizeText_(item.kv_uom);
  if (item.kv_sku_code) return 'SKU:'+String(item.kv_sku_code).trim().toUpperCase()+'|UOM:'+unit;
  if (item.kv_barcode) return 'BAR:'+String(item.kv_barcode).trim().toUpperCase()+'|UOM:'+unit;
  return 'NAME:'+mnKvNormalizeText_(item.kv_product_name)+'|UOM:'+unit;
}

function mnKvOrderExistingBaseIdentity_(row) {
  let barcode='';
  try { barcode=mnKvOrderRawText_(JSON.parse(row.raw_item_json||'{}')['Mã vạch']); } catch(e) {}
  const item={
    kv_sku_code:row.source_sku,kv_barcode:barcode,
    kv_product_name:row.source_product_name,kv_uom:row.source_unit
  };
  return mnKvOrderBaseIdentity_(item);
}

function mnKvOrderEnsureVersion_(table,entityId,payload,payloadHash,batchId,sourceFileId,actorId) {
  const isOrder=table==='KVSourceOrderVersions';
  const fkField=isOrder?'kv_order_id':'kv_item_id';
  const versions=MN_DB.all(table).filter(row=>String(row[fkField])===String(entityId));
  const existingForBatch=versions.find(row=>
    String(row.payload_hash)===String(payloadHash) &&
    String(row.import_batch_id)===String(batchId)
  );
  if (existingForBatch) return existingForBatch;
  const versionNumber=versions.reduce((max,row)=>Math.max(max,Number(row.version_number)||0),0)+1;
  const versionId=String(entityId)+':V'+versionNumber;
  const existingById=MN_DB.byId(table,versionId);
  if (existingById) return existingById;
  const row=isOrder?{
    version_id:versionId,kv_order_id:String(entityId),version_number:versionNumber,
    payload_json:JSON.stringify(payload),payload_hash:payloadHash,captured_at:mnNow_(),
    change_type:versions.length?'UPDATE':'FIRST_IMPORT',import_batch_id:String(batchId),
    source_file_id:sourceFileId||'',captured_by:actorId||''
  }:{
    item_version_id:versionId,kv_item_id:String(entityId),version_number:versionNumber,
    payload_json:JSON.stringify(payload),payload_hash:payloadHash,captured_at:mnNow_(),
    change_type:versions.length?'UPDATE':'FIRST_IMPORT',import_batch_id:String(batchId),
    source_file_id:sourceFileId||''
  };
  return MN_DB.insertUnlocked_(table,row,actorId||null).data;
}

function mnKvOrderPlanItems_(orderCode,kvOrderId,newRows,existingRows) {
  const oldGroups={},newGroups={};
  existingRows.forEach(row=>{
    const key=mnKvOrderExistingBaseIdentity_(row);
    (oldGroups[key]||(oldGroups[key]=[])).push(row);
  });
  newRows.forEach(entry=>{
    const key=mnKvOrderBaseIdentity_(entry.item);
    entry.baseKey=key;
    entry.payloadHash=mnKvHash_(entry.item);
    (newGroups[key]||(newGroups[key]=[])).push(entry);
  });
  const plans=[];
  const allKeys=new Set(Object.keys(oldGroups).concat(Object.keys(newGroups)));
  allKeys.forEach(key=>{
    const olds=(oldGroups[key]||[]).slice();
    const news=(newGroups[key]||[]).slice();
    const matchedOld=new Set(),matchedNew=new Set();
    const oldHashCounts={},newHashCounts={};
    olds.forEach(row=>oldHashCounts[row.payload_hash]=(oldHashCounts[row.payload_hash]||0)+1);
    news.forEach(entry=>newHashCounts[entry.payloadHash]=(newHashCounts[entry.payloadHash]||0)+1);
    Object.keys(newHashCounts).forEach(hash=>{
      if (newHashCounts[hash]>1 && (oldHashCounts[hash]||0)>0) {
        throw new Error('Dòng hàng trùng fingerprint không thể đối chiếu an toàn trong đơn '+orderCode+'.');
      }
    });
    news.forEach(entry=>{
      const candidates=olds.filter(row=>!matchedOld.has(String(row.kv_item_id)) &&
        String(row.payload_hash)===String(entry.payloadHash));
      if (candidates.length===1) {
        const old=candidates[0];
        matchedOld.add(String(old.kv_item_id));matchedNew.add(entry);
        plans.push({existing:old,entry:entry,sourceItemId:old.source_item_id});
      }
    });
    const oldRemain=olds.filter(row=>!matchedOld.has(String(row.kv_item_id)));
    const newRemain=news.filter(entry=>!matchedNew.has(entry));
    if (oldRemain.length===1 && newRemain.length===1) {
      plans.push({existing:oldRemain[0],entry:newRemain[0],sourceItemId:oldRemain[0].source_item_id});
      return;
    }
    if (oldRemain.length===0 && newRemain.length>0) {
      const sorted=newRemain.slice().sort((a,b)=>a.payloadHash.localeCompare(b.payloadHash));
      const seen=new Set();
      sorted.forEach((entry,index)=>{
        mnAssert_(!seen.has(entry.payloadHash),
          'Có nhiều dòng hàng giống hệt nhau trong đơn '+orderCode+'; cần đối soát định danh thủ công.');
        seen.add(entry.payloadHash);
        const sourceItemId='FP1-'+mnKvHash_({
          order_code:orderCode,base_key:key,payload_hash:entry.payloadHash,ordinal:index+1
        }).slice(0,32).toUpperCase();
        plans.push({existing:null,entry:entry,sourceItemId:sourceItemId});
      });
      return;
    }
    if (oldRemain.length===0 && newRemain.length===0) return;
    if (oldRemain.length>0 && newRemain.length===0) {
      throw new Error('Đơn '+orderCode+' có dòng nguồn đã biến mất khỏi file mới; cần đối soát trước khi cập nhật.');
    }
    throw new Error('Đơn '+orderCode+' có nhiều dòng cùng định danh sản phẩm nhưng không ghép được duy nhất; cần đối soát thủ công.');
  });
  plans.forEach(plan=>{
    if (!plan.existing) return;
    const committed=MN_DB.all('InboundReservations').filter(row=>
      String(row.kv_item_id)===String(plan.existing.kv_item_id) &&
      !['RELEASED','CANCELLED'].includes(String(row.reservation_status))
    ).reduce((sum,row)=>sum+Number(row.quantity_committed),0);
    mnAssert_(Number(plan.entry.item.kv_qty)>=committed,
      'Số lượng dòng KiotViet mới thấp hơn lượng đã cam kết hàng chờ về; cần đối soát trước khi cập nhật.');
  });
  return plans;
}

function mnKvOrderCreateNoteReviews_(kvOrderId,plannedItems,header,actorId) {
  const orderNote=String(header.kv_order_note||'');
  if (orderNote.trim()) {
    const noteId=String(kvOrderId)+':ORDER_NOTE:'+mnKvHash_(orderNote).slice(0,20);
    if (!MN_DB.byId('KVNoteReviews',noteId)) {
      const previous=MN_DB.all('KVNoteReviews').filter(row=>
        String(row.kv_order_id)===String(kvOrderId) && row.note_scope==='ORDER_NOTE'
      ).slice(-1)[0];
      MN_DB.insertUnlocked_('KVNoteReviews',{
        note_review_id:noteId,kv_order_id:String(kvOrderId),kv_item_id:'',
        note_scope:'ORDER_NOTE',raw_note_text:orderNote,
        suggested_category:'',suggested_entities_json:'',
        classifier_version:'',confidence_score:'',
        review_status:'PENDING',reviewed_by:'',reviewed_at:'',
        review_note:'',approved_action_json:'',applied_at:'',
        applied_reference_type:'',applied_reference_id:'',
        supersedes_review_id:previous?previous.note_review_id:''
      },actorId||null);
    }
  }
  plannedItems.forEach(plan=>{
    const note=String(plan.entry.item.kv_item_note||'');
    if (!note.trim()) return;
    const itemId=plan.existing?plan.existing.kv_item_id:
      (MN_DB.all('KVSourceItems').find(row=>
        String(row.kv_order_id)===String(kvOrderId) &&
        String(row.source_item_id)===String(plan.sourceItemId)
      )||{}).kv_item_id;
    if (!itemId) return;
    const noteId=String(itemId)+':ITEM_NOTE:'+mnKvHash_(note).slice(0,20);
    if (!MN_DB.byId('KVNoteReviews',noteId)) {
      const previous=MN_DB.all('KVNoteReviews').filter(row=>
        String(row.kv_item_id)===String(itemId) && row.note_scope==='ITEM_NOTE'
      ).slice(-1)[0];
      MN_DB.insertUnlocked_('KVNoteReviews',{
        note_review_id:noteId,kv_order_id:String(kvOrderId),kv_item_id:String(itemId),
        note_scope:'ITEM_NOTE',raw_note_text:note,
        suggested_category:'',suggested_entities_json:'',
        classifier_version:'',confidence_score:'',
        review_status:'PENDING',reviewed_by:'',reviewed_at:'',
        review_note:'',approved_action_json:'',applied_at:'',
        applied_reference_type:'',applied_reference_id:'',
        supersedes_review_id:previous?previous.note_review_id:''
      },actorId||null);
    }
  });
}

function mnKvOrderCommitGroup_(orderCode,entries,batchId,sourceFileId,actorId) {
  const first=entries[0].normalized;
  const header=first.header;
  const headerHash=mnKvHash_(header);
  entries.forEach(entry=>{
    mnAssert_(mnKvHash_(entry.normalized.header)===headerHash,
      'Các dòng cùng đơn '+orderCode+' có thông tin header không đồng nhất.');
  });
  const current=MN_DB.all('KVSourceOrders').find(row=>
    String(row.source_system)==='KIOTVIET' &&
    String(row.source_scope_code)==='MN_PPTANSAIGON' &&
    String(row.source_order_id)===String(orderCode)
  );
  const kvOrderId=current?String(current.kv_order_id):mnId_();
  const existingItems=current?MN_DB.all('KVSourceItems').filter(row=>
    String(row.kv_order_id)===kvOrderId
  ):[];
  const planned=mnKvOrderPlanItems_(orderCode,kvOrderId,entries,existingItems);
  const canonicalItems=planned.map(plan=>({
    source_item_id:plan.sourceItemId,item:plan.entry.item
  })).sort((a,b)=>a.source_item_id.localeCompare(b.source_item_id));
  const orderPayload={header:header,items:canonicalItems};
  const orderHash=mnKvHash_(orderPayload);
  const now=mnNow_();
  let orderRow=current;
  if (!orderRow) {
    orderRow=MN_DB.insertUnlocked_('KVSourceOrders',{
      kv_order_id:kvOrderId,source_system:'KIOTVIET',
      source_scope_code:'MN_PPTANSAIGON',source_order_id:String(orderCode),
      source_order_code:String(orderCode),current_version_id:'',
      source_created_at:'',source_updated_at:'',
      source_status:header.kv_order_status,
      source_customer_id:header.kv_customer_code,
      source_customer_name:header.kv_customer_name,
      source_total_amount:header.kv_amount_due,
      source_paid_amount:header.kv_amount_paid,
      current_payload_json:JSON.stringify(orderPayload),
      current_payload_hash:orderHash,first_imported_at:now,last_imported_at:now,
      last_seen_batch_id:String(batchId),source_file_id:sourceFileId||'',
      source_row_number:Math.min.apply(null,entries.map(e=>e.sourceRowNumber))
    },actorId||null).data;
  }
  const currentVersion=orderRow.current_version_id
    ?MN_DB.byId('KVSourceOrderVersions',orderRow.current_version_id):null;
  let orderVersion=currentVersion && currentVersion.payload_hash===orderHash
    ?currentVersion:null;
  if (!orderVersion) {
    orderVersion=mnKvOrderEnsureVersion_(
      'KVSourceOrderVersions',kvOrderId,orderPayload,orderHash,batchId,sourceFileId,actorId
    );
  }

  const committedPlans=[];
  planned.forEach(plan=>{
    const item=plan.entry.item;
    const raw=plan.entry.raw;
    const payload={item:item,raw:raw};
    const payloadHash=plan.entry.payloadHash;
    let row=plan.existing;
    if (!row) {
      row=MN_DB.all('KVSourceItems').find(existing=>
        String(existing.kv_order_id)===kvOrderId &&
        String(existing.source_item_id)===String(plan.sourceItemId)
      )||null;
    }
    if (!row) {
      const kvItemId=mnId_();
      row=MN_DB.insertUnlocked_('KVSourceItems',{
        kv_item_id:kvItemId,kv_order_id:kvOrderId,
        source_item_id:String(plan.sourceItemId),source_line_id_raw:'',
        identity_method:'FINGERPRINT',
        identity_confidence:item.kv_sku_code||item.kv_barcode?1:0.75,
        source_product_id:'',source_sku:item.kv_sku_code,
        source_product_name:item.kv_product_name,
        source_quantity:item.kv_qty,source_unit:item.kv_uom,
        source_unit_price:item.kv_unit_price,source_sell_price:item.kv_sell_price,
        source_line_total:item.kv_line_total,
        raw_item_json:JSON.stringify(raw),payload_hash:payloadHash,
        source_file_id:sourceFileId||'',source_row_number:plan.entry.sourceRowNumber,
        order_line_uid:mnId_()
      },actorId||null).data;
    }
    const versions=MN_DB.all('KVSourceItemVersions').filter(v=>
      String(v.kv_item_id)===String(row.kv_item_id)
    );
    const currentItemVersion=versions.find(v=>String(v.payload_hash)===String(row.payload_hash));
    if (String(row.payload_hash)!==String(payloadHash) || !currentItemVersion) {
      mnKvOrderEnsureVersion_(
        'KVSourceItemVersions',row.kv_item_id,payload,payloadHash,batchId,sourceFileId,actorId
      );
    }
    const changes={
      source_product_id:'',source_sku:item.kv_sku_code,
      source_product_name:item.kv_product_name,
      source_quantity:item.kv_qty,source_unit:item.kv_uom,
      source_unit_price:item.kv_unit_price,source_sell_price:item.kv_sell_price,
      source_line_total:item.kv_line_total,raw_item_json:JSON.stringify(raw),
      payload_hash:payloadHash,source_file_id:sourceFileId||'',
      source_row_number:plan.entry.sourceRowNumber
    };
    if (Object.keys(changes).some(key=>String(row[key]??'')!==String(changes[key]??''))) {
      row=MN_DB.updateUnlocked_('KVSourceItems',row.kv_item_id,changes,actorId,
        'Refresh current KiotViet source item; versions are immutable').data;
    }
    plan.committedKvItemId=row.kv_item_id;
    committedPlans.push(plan);
  });

  const pointer=orderVersion.version_id;
  const batchVersion=MN_DB.all('KVSourceOrderVersions').find(v=>
    String(v.kv_order_id)===String(kvOrderId) && String(v.import_batch_id)===String(batchId)
  );
  const action=batchVersion
    ?(String(batchVersion.change_type)==='FIRST_IMPORT'?'CREATED':'CHANGED')
    :'UNCHANGED';
  const orderChanges={
    current_version_id:pointer,current_payload_json:JSON.stringify(orderPayload),
    current_payload_hash:orderHash,source_status:header.kv_order_status,
    source_customer_id:header.kv_customer_code,
    source_customer_name:header.kv_customer_name,
    source_total_amount:header.kv_amount_due,
    source_paid_amount:header.kv_amount_paid,
    last_imported_at:now,last_seen_batch_id:String(batchId),
    source_file_id:sourceFileId||'',
    source_row_number:Math.min.apply(null,entries.map(e=>e.sourceRowNumber))
  };
  if (current) {
    orderRow=MN_DB.updateUnlocked_('KVSourceOrders',kvOrderId,orderChanges,actorId,
      'Refresh KiotViet source order; immutable versions preserved').data;
  } else {
    orderRow=MN_DB.updateUnlocked_('KVSourceOrders',kvOrderId,orderChanges,actorId,
      'Set first source order version').data;
  }
  mnKvOrderCreateNoteReviews_(kvOrderId,committedPlans,header,actorId);
  return {
    kvOrderId:kvOrderId,orderCode:orderCode,
    action:action,
    itemCount:planned.length,versionId:pointer
  };
}

/** Start a detailed-order import batch and source-file metadata. */
function mnKvStartOrderImport(options,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.STAGE');
  mnRegisterAllSchemas();
  options=options||{};
  const now=mnNow_(),batchId=mnId_();
  MN_DB.insert('KVImportBatches',{
    import_batch_id:batchId,source_system:'KIOTVIET',
    source_branch_code:'MN_PPTANSAIGON',source_scope_code:'MN_PPTANSAIGON',
    import_method:options.importMethod||'FILE',started_at:now,
    total_records:0,success_count:0,unchanged_count:0,changed_count:0,error_count:0,
    batch_status:'STAGING',error_details_json:'{}',initiated_by:principal.userId,
    source_timezone:options.sourceTimezone||''
  },principal.userId);
  let sourceFileId='';
  if (options.sourceFileName && options.fileHashSha256) {
    sourceFileId=mnId_();
    MN_DB.insert('KVSourceFiles',{
      source_file_id:sourceFileId,import_batch_id:batchId,
      source_file_name:String(options.sourceFileName),file_format:options.fileFormat||'XLSX',
      storage_provider:options.storageProvider||'',storage_file_id:options.storageFileId||'',
      file_url:options.fileUrl||'',file_size_bytes:options.fileSizeBytes||'',
      file_hash_sha256:String(options.fileHashSha256),source_sheet_name:options.sheetName||'',
      header_row_number:options.headerRowNumber||1,
      first_data_row_number:options.firstDataRowNumber||2,
      last_data_row_number:options.lastDataRowNumber||'',
      row_count:options.rowCount||0,captured_at:now,captured_by:principal.userId
    },principal.userId);
  }
  return {success:true,batchId:batchId,sourceFileId:sourceFileId};
}

/** Stage rows after enforcing exact A:AM header position mapping. */
function mnKvStageOrderRows(batchId,rawRows,options,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.STAGE');
  mnRegisterAllSchemas();
  options=options||{};
  mnAssert_(Array.isArray(rawRows)&&rawRows.length>0,'rawRows phải có ít nhất một dòng.');
  MN_KV_ORDER_SOURCE_HEADERS.forEach(header=>
    mnAssert_(Object.prototype.hasOwnProperty.call(rawRows[0],header),
      'File đơn hàng thiếu header: '+header)
  );
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch && batch.source_scope_code==='MN_PPTANSAIGON','Import batch không tồn tại hoặc sai scope.');
  const sh=mnKvEnsureStagingSheet_();
  const sourceFileId=String(options.sourceFileId||'');
  const staged=[],groupRows={};
  let filtered=0,invalid=0,ready=0;
  rawRows.forEach((raw,index)=>{
    const orderCode=mnKvOrderRawText_(raw['Mã đặt hàng']);
    const branch=mnKvOrderRawText_(raw['Chi nhánh xử lý']);
    let status='READY',error='',normalized={};
    if (!branch.trim()) {
      status='ERROR';error='Thiếu Chi nhánh xử lý; không thể xác định NPP sở hữu đơn nguồn.';invalid++;
    } else if (branch.trim()!=='MN_PPTANSAIGON') {
      status='FILTERED';filtered++;
    } else {
      try {
        normalized=mnKvNormalizeOrderRow_(raw);
        ready++;
      } catch(e) {
        status='ERROR';error=String(e.message||e);invalid++;
      }
    }
    const rowNumber=Number(raw.__source_row_number||((Number(options.firstDataRowNumber)||2)+index));
    const stageId=mnId_();
    staged.push({
      values:[
        stageId,batchId,sourceFileId,'ORDER_ITEM',
        branch.trim()==='MN_PPTANSAIGON'?'MN_PPTANSAIGON':'',
        branch.trim(),orderCode,rowNumber,JSON.stringify(raw),
        status==='READY'?JSON.stringify(normalized):'',
        status==='READY'?mnKvHash_(normalized):'',
        status,error,'','','',mnNow_(),''
      ],
      orderCode:orderCode
    });
    if (orderCode) (groupRows[orderCode]||(groupRows[orderCode]=[])).push(staged.length-1);
  });
  // Never import only a subset of an order if any of its lines are invalid.
  Object.keys(groupRows).forEach(code=>{
    const indexes=groupRows[code];
    const hasError=indexes.some(i=>staged[i].values[11]==='ERROR');
    const hasReady=indexes.some(i=>staged[i].values[11]==='READY');
    const hasFiltered=indexes.some(i=>staged[i].values[11]==='FILTERED');
    if (hasError || (hasReady&&hasFiltered)) {
      indexes.forEach(i=>{
        if (staged[i].values[11]==='READY') {
          staged[i].values[11]='ERROR';
          staged[i].values[12]=hasFiltered
            ?'Đơn nguồn có dòng thuộc nhiều Chi nhánh xử lý; cần đối soát toàn bộ đơn.'
            :'Một dòng của cùng đơn nguồn không hợp lệ; không import một phần đơn.';
          staged[i].values[9]='';staged[i].values[10]='';
          invalid++;ready--;
        }
      });
    }
  });
  if (staged.length) {
    const start=Math.max(2,sh.getLastRow()+1);
    sh.getRange(start,1,staged.length,MN_KV_STAGE.HEADERS.length)
      .setValues(staged.map(row=>row.values));
  }
  MN_DB.update('KVImportBatches',batchId,{
    total_records:rawRows.length,batch_status:'STAGED',
    error_details_json:JSON.stringify({
      filtered_out_of_scope:filtered,stage_invalid_count:invalid,
      ready_count:ready
    })
  },principal.userId,'Stage detailed KiotViet order rows');
  return {success:ready>0&&invalid===0,batchId,inputCount:rawRows.length,
    stagedCount:staged.length,readyCount:ready,
    filteredOutOfScope:filtered,invalidCount:invalid,sourceFileId:sourceFileId};
}

/** Read-only pre-commit audit. */
function mnKvInspectOrderImportBatch(batchId,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.AUDIT');
  mnRegisterAllSchemas();
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch,'Không tìm thấy import batch.');
  const sh=mnKvEnsureStagingSheet_(),last=sh.getLastRow();
  const rows=last>1?sh.getRange(2,1,last-1,MN_KV_STAGE.HEADERS.length).getValues():[];
  const ix={};MN_KV_STAGE.HEADERS.forEach((h,i)=>ix[h]=i);
  const selected=rows.filter(row=>String(row[ix.import_batch_id])===String(batchId)&&
    row[ix.entity_type]==='ORDER_ITEM');
  const counts={READY:0,ERROR:0,COMMITTED:0,FILTERED:0,OTHER:0};
  const groups={};const issues=[];let hashValid=0;
  selected.forEach((row,index)=>{
    const status=String(row[ix.stage_status]||'');
    if (Object.prototype.hasOwnProperty.call(counts,status)) counts[status]++;
    else counts.OTHER++;
    const code=String(row[ix.source_key]||'');
    if (code) (groups[code]||(groups[code]=[])).push(status);
    if (status==='READY'||status==='COMMITTED') {
      if (String(row[ix.source_scope_code])!=='MN_PPTANSAIGON' ||
          String(row[ix.source_branch_code])!=='MN_PPTANSAIGON') {
        issues.push({row:index+2,code:'SCOPE_MISMATCH',sourceOrderCode:code});
      }
      try {
        const payload=JSON.parse(String(row[ix.normalized_json]||''));
        if (mnKvHash_(payload)!==String(row[ix.payload_hash]||'')) {
          issues.push({row:index+2,code:'PAYLOAD_HASH_MISMATCH',sourceOrderCode:code});
        } else hashValid++;
        if (payload.source_scope_code!=='MN_PPTANSAIGON' ||
            payload.source_order_id!==code ||
            String(payload.header.kv_handling_branch||'').trim()!=='MN_PPTANSAIGON') {
          issues.push({row:index+2,code:'NORMALIZED_SCOPE_OR_KEY_MISMATCH',sourceOrderCode:code});
        }
      } catch(e) {
        issues.push({row:index+2,code:'INVALID_NORMALIZED_JSON',message:String(e.message||e)});
      }
    }
  });
  Object.keys(groups).forEach(code=>{
    const statuses=groups[code];
    if (statuses.includes('READY')&&statuses.includes('FILTERED')) {
      issues.push({code:'MIXED_HANDLING_BRANCH',sourceOrderCode:code});
    }
  });
  const validRows=counts.READY+counts.COMMITTED;
  return {
    success:selected.length>0 && validRows>0 && counts.ERROR===0 &&
      issues.length===0 && hashValid===validRows,
    batchId:batchId,batchStatus:batch.batch_status,
    stagedCount:selected.length,statusCounts:counts,
    hashValidCount:hashValid,issues:issues
  };
}

function mnKvProcessOrderBatch_(batchId,principal) {
  const sh=mnKvEnsureStagingSheet_(),last=sh.getLastRow();
  const ix={};MN_KV_STAGE.HEADERS.forEach((h,i)=>ix[h]=i);
  const rows=last>1?sh.getRange(2,1,last-1,MN_KV_STAGE.HEADERS.length).getValues():[];
  const selected=[];
  rows.forEach((row,index)=>{
    if (String(row[ix.import_batch_id])!==String(batchId) ||
        row[ix.entity_type]!=='ORDER_ITEM' || row[ix.stage_status]!=='READY') return;
    const normalized=JSON.parse(String(row[ix.normalized_json]||'{}'));
    selected.push({
      sheetRow:index+2,stageId:String(row[ix.stage_id]),
      sourceFileId:String(row[ix.source_file_id]||''),
      sourceRowNumber:Number(row[ix.source_row_number]),
      sourceOrderCode:String(row[ix.source_key]||''),
      raw:JSON.parse(String(row[ix.raw_json]||'{}')),
      normalized:normalized,
      item:normalized.item||null
    });
  });
  const groups={};
  selected.forEach(entry=>(groups[entry.sourceOrderCode]||(groups[entry.sourceOrderCode]=[])).push(entry));
  let created=0,changed=0,unchanged=0,errors=0,processed=0;
  const recoverable=[];
  Object.keys(groups).forEach(orderCode=>{
    const entries=groups[orderCode];
    const fileId=entries[0].sourceFileId;
    try {
      const result=MN_DB.withLock(()=>mnKvOrderCommitGroup_(
        orderCode,entries,batchId,fileId,principal.userId
      ));
      const status=result.action;
      if (status==='CREATED') created++;
      else if (status==='CHANGED') changed++;
      else unchanged++;
      entries.forEach(entry=>{
        sh.getRange(entry.sheetRow,ix.stage_status+1).setValue('COMMITTED');
        sh.getRange(entry.sheetRow,ix.result_entity_id+1).setValue(result.kvOrderId);
        sh.getRange(entry.sheetRow,ix.result_action+1).setValue(status);
        sh.getRange(entry.sheetRow,ix.processed_at+1).setValue(mnNow_());
      });
      processed++;
    } catch(e) {
      errors++;
      const message=String(e.message||e);
      const isPreflight=/header không đồng nhất|fingerprint|biến mất|định danh sản phẩm|thiếu SKU|Số lượng phải|Giảm giá %|Chi nhánh xử lý|Mã đặt hàng/i.test(message);
      entries.forEach(entry=>{
        sh.getRange(entry.sheetRow,ix.error_message+1).setValue(message);
        if (isPreflight) sh.getRange(entry.sheetRow,ix.stage_status+1).setValue('ERROR');
      });
      if (!isPreflight) recoverable.push({orderCode:orderCode,message:message});
    }
  });
  const allRows=sh.getLastRow()>1
    ?sh.getRange(2,1,sh.getLastRow()-1,MN_KV_STAGE.HEADERS.length).getValues():[];
  const batchRows=allRows.filter(row=>String(row[ix.import_batch_id])===String(batchId)&&
    row[ix.entity_type]==='ORDER_ITEM');
  const readyLeft=batchRows.filter(row=>row[ix.stage_status]==='READY').length;
  const errorCount=batchRows.filter(row=>row[ix.stage_status]==='ERROR').length;
  const committedCount=batchRows.filter(row=>row[ix.stage_status]==='COMMITTED').length;
  const filteredCount=batchRows.filter(row=>row[ix.stage_status]==='FILTERED').length;
  const finalStatus=readyLeft>0?'PROCESSING_ERROR':(errorCount>0?'COMPLETED_WITH_ERRORS':'COMPLETED');
  MN_DB.update('KVImportBatches',batchId,{
    completed_at:readyLeft>0?'':mnNow_(),
    success_count:committedCount,unchanged_count:unchanged,
    changed_count:changed,error_count:errorCount+readyLeft,
    batch_status:finalStatus,
    error_details_json:JSON.stringify({
      created:created,changed:changed,unchanged:unchanged,
      errors:errorCount+readyLeft,readyForRetry:readyLeft,
      filteredOutOfScope:filteredCount,recoverableErrors:recoverable
    })
  },principal.userId,'Complete KiotViet order import processing');
  return {
    success:readyLeft===0&&errorCount===0,batchId:batchId,
    processedOrders:processed,created:created,changed:changed,
    unchanged:unchanged,errorCount:errorCount+readyLeft,
    filteredOutOfScope:filteredCount,status:finalStatus,
    recoverableErrors:recoverable
  };
}

/** Explicit commit gate; retry is allowed for PROCESSING_ERROR batches. */
function mnKvCommitOrderImportBatch(batchId,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.COMMIT');
  mnRegisterAllSchemas();
  const batch=MN_DB.byId('KVImportBatches',batchId);
  mnAssert_(batch && ['STAGED','PROCESSING_ERROR'].includes(String(batch.batch_status)),
    'Batch không ở trạng thái có thể commit/retry.');
  const audit=mnKvInspectOrderImportBatch(batchId,principal);
  mnAssert_(audit.success,'Staging chưa đạt điều kiện commit: '+JSON.stringify(audit));
  return mnKvProcessOrderBatch_(batchId,principal);
}

/**
 * XLSX entry point. Requires Advanced Google Service Drive API v3.
 * Default is stage-only. options.commit=true is the explicit commit request.
 */
function mnKvImportOrderXlsx(fileId,options,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.STAGE');
  mnRegisterAllSchemas();
  options=options||{};
  mnAssert_(fileId,'Thiếu Drive file ID của XLSX nguồn.');
  mnAssert_(typeof Drive!=='undefined'&&Drive.Files&&Drive.Files.create,
    'Cần bật Advanced Google Service: Drive API v3.');
  const original=DriveApp.getFileById(fileId),blob=original.getBlob(),bytes=blob.getBytes();
  const fileHash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes)
    .map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
  let convertedId='';
  try {
    const converted=Drive.Files.create({
      name:'TMP_KV_ORDER_IMPORT_'+Date.now()+'_'+original.getName(),
      mimeType:'application/vnd.google-apps.spreadsheet'
    },blob,{fields:'id,name'});
    convertedId=converted.id;
    const book=SpreadsheetApp.openById(convertedId);
    const sheet=options.sheetName?book.getSheetByName(options.sheetName):book.getSheets()[0];
    mnAssert_(sheet,'Không tìm thấy sheet đơn hàng trong XLSX.');
    const values=sheet.getDataRange().getDisplayValues();
    const headerRow=Number(options.headerRowNumber||1);
    mnAssert_(headerRow>=1&&headerRow<=values.length,'Vị trí header không hợp lệ.');
    const headers=values[headerRow-1].map(value=>String(value));
    mnAssert_(headers.length===MN_KV_ORDER_SOURCE_HEADERS.length &&
      MN_KV_ORDER_SOURCE_HEADERS.every((header,index)=>headers[index]===header),
      'Header/position không khớp mapping đã xác minh A:AM. Không tự đoán mapping mới.');
    const rows=[];
    for(let i=headerRow;i<values.length;i++) {
      const cells=values[i];
      if (!cells.some(value=>String(value).trim()!=='')) continue;
      const raw={};
      headers.forEach((header,index)=>raw[header]=cells[index]);
      Object.defineProperty(raw,'__source_row_number',{value:i+1,enumerable:false});
      rows.push(raw);
    }
    const started=mnKvStartOrderImport({
      actorId:principal.userId,importMethod:'FILE',
      sourceFileName:original.getName(),fileFormat:'XLSX',
      fileHashSha256:fileHash,storageProvider:'GOOGLE_DRIVE',
      storageFileId:fileId,fileUrl:original.getUrl(),fileSizeBytes:bytes.length,
      sheetName:sheet.getName(),headerRowNumber:headerRow,
      firstDataRowNumber:headerRow+1,lastDataRowNumber:values.length,rowCount:rows.length,
      sourceTimezone:book.getSpreadsheetTimeZone()
    },principal);
    const staged=mnKvStageOrderRows(started.batchId,rows,{
      sourceFileId:started.sourceFileId,firstDataRowNumber:headerRow+1
    },principal);
    const processing=options.commit===true
      ?mnKvCommitOrderImportBatch(started.batchId,principal):null;
    return {
      success:processing?processing.success:staged.success,
      stageOnly:!processing,batchId:started.batchId,
      sourceFileId:started.sourceFileId,fileName:original.getName(),
      sheetName:sheet.getName(),staging:staged,processing:processing
    };
  } finally {
    if (convertedId) {
      try { Drive.Files.delete(convertedId); } catch(cleanupError) {}
    }
  }
}

/* ================= SOURCE: gas/db/services/23_InventoryService.gs ================= */

/**
 * MN_PPTANSAIGON – Inventory, inbound commitments and allocation service.
 * Backend 2 only. Physical stock is derived from append-only StockMovements.
 * InboundReservations are commitments, never stock. A confirmed receipt adds
 * accepted quantity only, then converts matching inbound commitments into
 * Allocations + StockReservations under the ScriptLock.
 *
 * Google Sheets compound writes are serialized and recoverable, not ACID.
 */

function mnInventoryRequire_(principal,permission) {
  mnAuthzRequirePermission_(principal,permission);
  return principal;
}

function mnInventoryQty_(value,label,allowZero) {
  mnAssert_(value!=='' && value!==null && value!==undefined,label+' không được để trống.');
  const n=Number(value);
  mnAssert_(Number.isFinite(n) && (allowZero?n>=0:n>0),label+' không hợp lệ.');
  return n;
}

function mnInventoryAcceptedQty_(item) {
  return Number(item.quantity_received)-Number(item.quantity_damaged)-Number(item.quantity_rejected);
}

function mnInventoryGetOnHand_(warehouseId,productId) {
  return MN_DB.all('StockMovements').filter(row=>
    String(row.warehouse_id)===String(warehouseId) &&
    String(row.product_id)===String(productId)
  ).reduce((sum,row)=>sum+Number(row.quantity_change||0),0);
}

function mnInventoryGetReserved_(warehouseId,productId) {
  const receiptItems=MN_DB.all('StockReceiptItems');
  const receipts=MN_DB.all('StockReceipts');
  const receiptById={};receipts.forEach(row=>receiptById[String(row.receipt_id)]=row);
  const receiptItemById={};receiptItems.forEach(row=>receiptItemById[String(row.receipt_item_id)]=row);
  const allocations=MN_DB.all('Allocations').filter(row=>{
    const receiptItem=receiptItemById[String(row.receipt_item_id)];
    const receipt=receiptItem?receiptById[String(receiptItem.receipt_id)]:null;
    return receipt && String(receipt.warehouse_id)===String(warehouseId) &&
      String(receiptItem.product_id)===String(productId);
  });
  const allocatedOutstanding=allocations.reduce((sum,row)=>
    sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0
  );
  // Include any legacy/manual reservation not backed by an Allocation row;
  // allocation-backed reservations are mirrors and must not be double-counted.
  const allocationReservationIds=new Set(MN_DB.all('Allocations').map(a=>String(a.allocation_id)+':SR'));
  const standalone=MN_DB.all('StockReservations').filter(row=>
    String(row.warehouse_id)===String(warehouseId) &&
    String(row.product_id)===String(productId) &&
    !allocationReservationIds.has(String(row.stock_reservation_id))
  ).reduce((sum,row)=>
    sum+Math.max(0,Number(row.quantity_reserved)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0
  );
  return allocatedOutstanding+standalone;
}

function mnInventoryAllocationEvent_(allocationId,eventType,quantityChange,before,after,actorId,reason,referenceType,referenceId,eventSuffix) {
  const eventId=String(allocationId)+':'+String(eventType)+(eventSuffix?':'+String(eventSuffix):'');
  const existing=MN_DB.byId('AllocationEvents',eventId);
  if (existing) {
    mnAssert_(String(existing.allocation_id)===String(allocationId) &&
      String(existing.event_type)===String(eventType),
      'Allocation event ID đã tồn tại nhưng không khớp.');
    return existing;
  }
  return MN_DB.insertUnlocked_('AllocationEvents',{
    allocation_event_id:eventId,allocation_id:String(allocationId),
    event_type:String(eventType),quantity_change:Number(quantityChange),
    quantity_before:Number(before),quantity_after:Number(after),
    reference_type:referenceType||'',reference_id:referenceId||'',
    reason:String(reason||''),event_at:mnNow_(),event_by:actorId||'',
    event_payload_json:''
  },actorId||null).data;
}

function mnInventorySyncStockReservation_(allocation,actorId) {
  const reservationId=String(allocation.allocation_id)+':SR';
  const receiptItem=MN_DB.byId('StockReceiptItems',allocation.receipt_item_id);
  const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
  mnAssert_(receiptItem&&receipt,'Allocation không có phiếu nhập nguồn hợp lệ.');
  const status=['RELEASED','REVERSED'].includes(String(allocation.allocation_status))?'RELEASED':
    (allocation.allocation_status==='FULFILLED'?'FULFILLED':
      (allocation.allocation_status==='PARTIAL'?'PARTIAL':'ACTIVE'));
  let reservation=MN_DB.byId('StockReservations',reservationId);
  if (!reservation) {
    reservation=MN_DB.insertUnlocked_('StockReservations',{
      stock_reservation_id:reservationId,warehouse_id:receipt.warehouse_id,
      product_id:receiptItem.product_id,order_item_id:allocation.order_item_id,
      quantity_reserved:Number(allocation.quantity_allocated),
      quantity_fulfilled:Number(allocation.quantity_fulfilled||0),
      quantity_released:Number(allocation.quantity_released||0),
      reserved_at:allocation.allocated_at,reserved_by:allocation.allocated_by||'',
      released_at:status==='RELEASED'?mnNow_():'',
      reservation_status:status
    },actorId||null).data;
  } else {
    mnAssert_(String(reservation.warehouse_id)===String(receipt.warehouse_id) &&
      String(reservation.product_id)===String(receiptItem.product_id) &&
      String(reservation.order_item_id)===String(allocation.order_item_id) &&
      Number(reservation.quantity_reserved)===Number(allocation.quantity_allocated),
      'StockReservation mirror không khớp Allocation.');
    const changes={
      quantity_fulfilled:Number(allocation.quantity_fulfilled||0),
      quantity_released:Number(allocation.quantity_released||0),
      reservation_status:status,
      released_at:status==='RELEASED'?(reservation.released_at||mnNow_()):''
    };
    if (Object.keys(changes).some(k=>String(reservation[k]??'')!==String(changes[k]??''))) {
      reservation=MN_DB.updateUnlocked_('StockReservations',reservationId,changes,actorId,
        'Synchronize allocation reservation mirror').data;
    }
  }
  return reservation;
}

function mnInventoryEnsureAllocationArtifacts_(allocation,actorId,eventType,referenceType,referenceId,reason) {
  const reservation=mnInventorySyncStockReservation_(allocation,actorId);
  mnInventoryAllocationEvent_(
    allocation.allocation_id,eventType,
    Number(allocation.quantity_allocated),0,Number(allocation.quantity_allocated),
    actorId,reason,referenceType,referenceId
  );
  return reservation;
}

/**
 * Caller must hold MN_DB.withLock(). Stock movement is written first, then an
 * append-only allocation event acts as a recoverable operation marker, then
 * Allocation and StockReservation mirrors are updated.
 */
function mnInventoryIssueShipmentItemUnlocked_(shipment,shipmentItem,actorId) {
  const orderItem=MN_DB.byId('SalesOrderItems',shipmentItem.order_item_id);
  mnAssert_(orderItem&&String(orderItem.sales_order_id)===String(shipmentItem.sales_order_id),
    'ShipmentItem không khớp SalesOrderItem.');
  const allocations=MN_DB.all('Allocations').filter(row=>
    String(row.order_item_id)===String(orderItem.order_item_id)
  ).map(row=>{
    const receiptItem=MN_DB.byId('StockReceiptItems',row.receipt_item_id);
    const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
    return {allocation:row,receiptItem:receiptItem,receipt:receipt};
  }).filter(x=>x.receipt && x.receiptItem &&
    String(x.receipt.warehouse_id)===String(shipment.warehouse_id))
    .sort((a,b)=>String(a.receipt.received_at||a.receipt.created_at)
      .localeCompare(String(b.receipt.received_at||b.receipt.created_at)));

  const shipmentPrefix=String(shipmentItem.shipment_item_id)+':ISSUE:';
  const existingMovements=MN_DB.all('StockMovements').filter(row=>
    String(row.reference_type)==='SHIPMENT_ITEM' &&
    String(row.reference_id)===String(shipmentItem.shipment_item_id) &&
    String(row.movement_id).startsWith(shipmentPrefix)
  );
  let issuedAlready=existingMovements.reduce((sum,row)=>sum-Math.min(0,Number(row.quantity_change)),0);
  const remainingToIssue=Math.max(0,Number(shipmentItem.quantity_loaded)-issuedAlready);
  const available=allocations.reduce((sum,x)=>sum+Math.max(0,
    Number(x.allocation.quantity_allocated)-Number(x.allocation.quantity_fulfilled||0)-
    Number(x.allocation.quantity_released||0)),0);
  mnAssert_(available>=remainingToIssue,
    'Tồn đã phân bổ không đủ để xuất kho cho chuyến giao.');

  let remaining=Number(shipmentItem.quantity_loaded);
  allocations.forEach(entry=>{
    if (remaining<=0) return;
    const allocation=MN_DB.byId('Allocations',entry.allocation.allocation_id);
    const outstanding=Math.max(0,Number(allocation.quantity_allocated)-
      Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
    const movementId=shipmentPrefix+String(allocation.allocation_id);
    const existing=MN_DB.byId('StockMovements',movementId);
    let issueQty=0;
    if (existing) {
      issueQty=-Number(existing.quantity_change);
      mnAssert_(String(existing.reference_id)===String(shipmentItem.shipment_item_id) &&
        String(existing.reference_type)==='SHIPMENT_ITEM' && issueQty>0,
        'StockMovement xuất kho đã tồn tại nhưng không khớp.');
    } else {
      issueQty=Math.min(remaining,outstanding);
      if (issueQty<=0) return;
      const before=mnInventoryGetOnHand_(shipment.warehouse_id,entry.receiptItem.product_id);
      MN_DB.insertUnlocked_('StockMovements',{
        movement_id:movementId,warehouse_id:shipment.warehouse_id,
        product_id:entry.receiptItem.product_id,movement_type:'ISSUE',
        quantity_change:-issueQty,quantity_before:before,
        quantity_after:before-issueQty,reference_type:'SHIPMENT_ITEM',
        reference_id:shipmentItem.shipment_item_id,movement_at:mnNow_(),
        performed_by:actorId,reason:'Xuất kho giao hàng '+shipment.shipment_code
      },actorId);
    }

    const eventId=String(allocation.allocation_id)+':FULFILL:'+String(shipmentItem.shipment_item_id);
    const event=MN_DB.byId('AllocationEvents',eventId);
    const currentOutstanding=Math.max(0,Number(allocation.quantity_allocated)-
      Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
    if (!event) {
      const after=currentOutstanding-issueQty;
      mnAssert_(after>=0,'Số lượng xuất vượt phân bổ.');
      mnInventoryAllocationEvent_(allocation.allocation_id,'FULFILL',-issueQty,
        currentOutstanding,after,actorId,'Xuất kho cho chuyến giao',
        'SHIPMENT_ITEM',shipmentItem.shipment_item_id,shipmentItem.shipment_item_id);
    } else {
      mnAssert_(Number(event.quantity_change)===-issueQty &&
        Number(event.quantity_after)===Number(event.quantity_before)-issueQty,
        'AllocationEvent xuất kho không khớp StockMovement.');
      mnAssert_(currentOutstanding===Number(event.quantity_before) ||
        currentOutstanding===Number(event.quantity_after),
        'Allocation đã thay đổi ngoài event xuất kho; cần đối soát.');
    }
    if (currentOutstanding===Number(event?event.quantity_before:currentOutstanding)) {
      const newFulfilled=Number(allocation.quantity_fulfilled||0)+issueQty;
      const released=Number(allocation.quantity_released||0);
      const outstandingAfter=Number(allocation.quantity_allocated)-newFulfilled-released;
      const nextStatus=outstandingAfter<=0?(released>0?'RELEASED':'FULFILLED'):
        (newFulfilled>0?'PARTIAL':'RESERVED');
      const updated=MN_DB.updateUnlocked_('Allocations',allocation.allocation_id,{
        quantity_fulfilled:newFulfilled,allocation_status:nextStatus
      },actorId,'Fulfill allocation for shipment').data;
      mnInventorySyncStockReservation_(updated,actorId);
    } else {
      mnInventorySyncStockReservation_(allocation,actorId);
    }
    remaining-=issueQty;
    issuedAlready+=issueQty;
  });
  mnAssert_(remaining<=0,'Không thể hoàn tất xuất kho; còn thiếu '+remaining+' đơn vị.');
  return {success:true,shipmentItemId:shipmentItem.shipment_item_id,
    issuedQuantity:issuedAlready};
}

/** Caller must hold MN_DB.withLock(); returns failed-delivery goods to warehouse. */
function mnInventoryReturnShipmentItemUnlocked_(shipment,shipmentItem,quantity,keyHash,actorId) {
  let remaining=Number(quantity);
  if (remaining<=0) return 0;
  const issuePrefix=String(shipmentItem.shipment_item_id)+':ISSUE:';
  const issues=MN_DB.all('StockMovements').filter(row=>
    String(row.reference_type)==='SHIPMENT_ITEM' &&
    String(row.reference_id)===String(shipmentItem.shipment_item_id) &&
    String(row.movement_id).startsWith(issuePrefix)
  );
  const returns=MN_DB.all('StockMovements').filter(row=>
    String(row.reference_type)==='SHIPMENT_ITEM_RETURN' &&
    String(row.reference_id)===String(shipmentItem.shipment_item_id)
  );
  const returnedByAllocation={};
  returns.forEach(row=>{
    const allocationId=String(row.movement_id).split(':').slice(-1)[0];
    returnedByAllocation[allocationId]=(returnedByAllocation[allocationId]||0)+Number(row.quantity_change);
  });
  issues.slice().reverse().forEach(issue=>{
    if (remaining<=0) return;
    const allocationId=String(issue.movement_id).slice(issuePrefix.length);
    const issueQty=-Number(issue.quantity_change);
    const returnId=String(shipmentItem.shipment_item_id)+':RETURN:'+String(keyHash)+':'+allocationId;
    let movement=MN_DB.byId('StockMovements',returnId);
    const alreadyReturned=Math.max(0,Number(returnedByAllocation[allocationId]||0)-
      (movement?Number(movement.quantity_change):0));
    const availableReturn=Math.max(0,issueQty-alreadyReturned);
    const qty=movement?Number(movement.quantity_change):Math.min(remaining,availableReturn);
    if (qty<=0) return;
    if (!movement) {
      mnAssert_(qty<=availableReturn,'Số lượng trả vượt số đã xuất trong chuyến.');
      const before=mnInventoryGetOnHand_(shipment.warehouse_id,issue.product_id);
      movement=MN_DB.insertUnlocked_('StockMovements',{
        movement_id:returnId,warehouse_id:shipment.warehouse_id,
        product_id:issue.product_id,movement_type:'RETURN',
        quantity_change:qty,quantity_before:before,quantity_after:before+qty,
        reference_type:'SHIPMENT_ITEM_RETURN',
        reference_id:shipmentItem.shipment_item_id,movement_at:mnNow_(),
        performed_by:actorId,reason:'Hàng giao thất bại được trả về kho'
      },actorId).data;
    } else {
      mnAssert_(Number(movement.quantity_change)===qty &&
        qty<=availableReturn,'StockMovement trả hàng đã tồn tại nhưng không khớp.');
    }
    const allocation=MN_DB.byId('Allocations',allocationId);
    mnAssert_(allocation,'Không tìm thấy Allocation của hàng trả về.');
    const eventSuffix=String(shipmentItem.shipment_item_id)+':'+String(keyHash);
    const eventId=String(allocationId)+':REVERSE:'+eventSuffix;
    const event=MN_DB.byId('AllocationEvents',eventId);
    const currentOutstanding=Math.max(0,Number(allocation.quantity_allocated)-
      Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
    if (!event) {
      mnAssert_(Number(allocation.quantity_fulfilled)>=qty,
        'Số lượng trả vượt số lượng đã xuất của Allocation.');
      mnInventoryAllocationEvent_(allocationId,'REVERSE',qty,currentOutstanding,
        currentOutstanding+qty,actorId,'Nhập lại hàng giao thất bại',
        'SHIPMENT_ITEM_RETURN',shipmentItem.shipment_item_id,eventSuffix);
    } else {
      mnAssert_(Number(event.quantity_change)===qty &&
        Number(event.quantity_after)===Number(event.quantity_before)+qty,
        'AllocationEvent trả hàng không khớp.');
      mnAssert_(currentOutstanding===Number(event.quantity_before) ||
        currentOutstanding===Number(event.quantity_after),
        'Allocation đã thay đổi ngoài event trả hàng; cần đối soát.');
    }
    if (currentOutstanding===Number(event?event.quantity_before:currentOutstanding)) {
      mnAssert_(Number(allocation.quantity_fulfilled)>=qty,
        'Số lượng trả vượt số lượng đã xuất của Allocation.');
      const newFulfilled=Number(allocation.quantity_fulfilled)-qty;
      const released=Number(allocation.quantity_released||0);
      const outstandingAfter=Number(allocation.quantity_allocated)-newFulfilled-released;
      const nextStatus=outstandingAfter<=0?(released>0?'RELEASED':'FULFILLED'):
        (newFulfilled>0?'PARTIAL':'RESERVED');
      const updated=MN_DB.updateUnlocked_('Allocations',allocationId,{
        quantity_fulfilled:newFulfilled,allocation_status:nextStatus
      },actorId,'Reverse failed shipment quantity').data;
      mnInventorySyncStockReservation_(updated,actorId);
    } else {
      mnInventorySyncStockReservation_(allocation,actorId);
    }
    remaining-=qty;
  });
  mnAssert_(remaining<=0,'Không đủ số lượng xuất trước đó để ghi nhận hàng trả về.');
  return Number(quantity);
}

function mnInventoryCreateWarehouse_(input,principal) {
  mnInventoryRequire_(principal,'WAREHOUSE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được tạo kho.');
  input=input||{};
  const latitude=input.latitude===''||input.latitude==null?'':Number(input.latitude);
  const longitude=input.longitude===''||input.longitude==null?'':Number(input.longitude);
  if (latitude!=='') mnAssert_(Number.isFinite(latitude)&&latitude>=-90&&latitude<=90,'Latitude không hợp lệ.');
  if (longitude!=='') mnAssert_(Number.isFinite(longitude)&&longitude>=-180&&longitude<=180,'Longitude không hợp lệ.');
  if (input.manager_user_id) {
    const manager=MN_DB.byId('Users',input.manager_user_id);
    mnAssert_(manager&&String(manager.status)==='ACTIVE' &&
      ['STAFF','ADMIN'].includes(String(manager.user_type)),'Quản lý kho phải là nhân viên đang hoạt động.');
  }
  return MN_DB.insert('Warehouses',{
    warehouse_id:mnId_(),warehouse_code:mnCatalogText_(input.warehouse_code,'mã kho').toUpperCase(),
    warehouse_name:mnCatalogText_(input.warehouse_name,'tên kho'),
    address_text:mnCatalogText_(input.address_text,'địa chỉ kho'),
    latitude:latitude,longitude:longitude,
    manager_user_id:input.manager_user_id||'',status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId);
}

function mnInventoryListWarehouses_(principal) {
  mnInventoryRequire_(principal,'WAREHOUSE.READ');
  return {
    success:true,
    items:MN_DB.all('Warehouses').filter(row=>String(row.status)==='ACTIVE')
      .map(row=>({
        warehouseId:row.warehouse_id,warehouseCode:row.warehouse_code,
        warehouseName:row.warehouse_name,address:row.address_text,
        managerUserId:row.manager_user_id
      }))
  };
}

function mnInventorySetWarehouseStatus_(warehouseId,status,reason,principal) {
  mnInventoryRequire_(principal,'WAREHOUSE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được đổi trạng thái kho.');
  mnAssert_(['ACTIVE','INACTIVE'].includes(String(status)),'Trạng thái kho không hợp lệ.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do thay đổi kho.');
  const warehouse=MN_DB.byId('Warehouses',warehouseId);
  mnAssert_(warehouse,'Không tìm thấy kho.');
  if (status==='INACTIVE') {
    const physicalStock=MN_DB.all('Products').some(product=>mnInventoryGetOnHand_(warehouseId,product.product_id)>0);
    mnAssert_(!physicalStock,'Không thể ngừng kho khi còn tồn vật lý; cần điều chuyển/xử lý tồn trước.');
    const activeReservations=MN_DB.all('StockReservations').some(row=>
      String(row.warehouse_id)===String(warehouseId) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status)) &&
      Number(row.quantity_reserved)>Number(row.quantity_fulfilled||0)+Number(row.quantity_released||0)
    );
    mnAssert_(!activeReservations,'Không thể ngừng kho khi còn tồn đã giữ chỗ.');
  }
  return MN_DB.update('Warehouses',warehouseId,{status:String(status)},principal.userId,String(reason).trim());
}

function mnInventorySourceItemMatches_(sourceItem,product,unit) {
  const sku=String(sourceItem.source_sku||'').trim().toUpperCase();
  const barcode=String((JSON.parse(sourceItem.raw_item_json||'{}'))['Mã vạch']||'').trim();
  const productSku=String(product.sku||'').trim().toUpperCase();
  const productBarcode=String(product.barcode||'').trim();
  mnAssert_((sku && sku===productSku) || (barcode && productBarcode && barcode===productBarcode),
    'SKU/barcode KiotViet chưa khớp duy nhất với sản phẩm nội bộ; cần hoàn thiện mapping trước khi nhập kho.');
  const sourceUnit=mnKvNormalizeText_(sourceItem.source_unit);
  mnAssert_(sourceUnit && (
    sourceUnit===mnKvNormalizeText_(unit.unit_code) ||
    sourceUnit===mnKvNormalizeText_(unit.unit_name)
  ),'Đơn vị nguồn chưa khớp đơn vị nội bộ; chưa có quy đổi đơn vị tự động.');
}

/**
 * Create a draft receipt. Same idempotency key + same payload resumes missing
 * receipt-item rows. Header notes carry only a reserved internal metadata JSON.
 */
function mnInventoryCreateStockReceipt_(input,principal) {
  mnInventoryRequire_(principal,'STOCK_RECEIPT.CREATE');
  input=input||{};
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  mnAssert_(Array.isArray(input.items)&&input.items.length>0&&input.items.length<=200,
    'Phiếu nhập phải có từ 1 đến 200 dòng.');
  const warehouse=MN_DB.byId('Warehouses',mnCatalogText_(input.warehouse_id,'kho'));
  mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE','Kho không hoạt động.');
  const sourceType=mnCatalogText_(input.source_type,'loại nguồn').toUpperCase();
  mnAssert_(['KV_ORDER','PURCHASE','RETURN'].includes(sourceType),
    'Phiếu điều chỉnh tồn phải đi qua quy trình yêu cầu/duyệt riêng; không tạo bằng phiếu nhập thường.');
  const sourceReferenceId=String(input.source_reference_id||'');
  let sourceOrder=null;
  if (sourceType==='KV_ORDER') {
    sourceOrder=MN_DB.byId('KVSourceOrders',sourceReferenceId);
    mnAssert_(sourceOrder&&String(sourceOrder.source_scope_code)==='MN_PPTANSAIGON',
      'Đơn nguồn KiotViet không tồn tại hoặc sai phạm vi.');
  }
  const itemPayload=input.items.map((raw,index)=>{
    const product=MN_DB.byId('Products',mnCatalogText_(raw.product_id,'sản phẩm dòng '+(index+1)));
    const unit=MN_DB.byId('Units',mnCatalogText_(raw.unit_id,'đơn vị dòng '+(index+1)));
    mnAssert_(mnCatalogActive_(product)&&mnCatalogActive_(unit),'Sản phẩm hoặc đơn vị không hoạt động.');
    const sourceKvItemId=String(raw.source_kv_item_id||'');
    let sourceItem=null;
    if (sourceType==='KV_ORDER') {
      mnAssert_(sourceKvItemId,'Phiếu nhập từ KiotViet phải liên kết từng dòng nguồn.');
      sourceItem=MN_DB.byId('KVSourceItems',sourceKvItemId);
      mnAssert_(sourceItem&&String(sourceItem.kv_order_id)===String(sourceOrder.kv_order_id),
        'Dòng nguồn KiotViet không thuộc đơn nguồn đã chọn.');
      mnInventorySourceItemMatches_(sourceItem,product,unit);
    }
    const expectedInput=raw.quantity_expected==null||raw.quantity_expected===''?
      (sourceItem?sourceItem.source_quantity:''):raw.quantity_expected;
    const expected=mnInventoryQty_(expectedInput,'Số lượng dự kiến',true);
    const received=mnInventoryQty_(raw.quantity_received,'Số lượng thực nhận',true);
    const damaged=raw.quantity_damaged==null||raw.quantity_damaged===''?0:mnInventoryQty_(raw.quantity_damaged,'Số lượng hỏng',true);
    const rejected=raw.quantity_rejected==null||raw.quantity_rejected===''?0:mnInventoryQty_(raw.quantity_rejected,'Số lượng từ chối',true);
    mnAssert_(damaged+rejected<=received,'Số lượng hỏng/từ chối vượt số lượng thực nhận.');
    if (received>expected) mnAssert_(String(raw.notes||'').trim(),
      'Nhận vượt số lượng dự kiến phải ghi rõ lý do tại ghi chú dòng.');
    if (sourceType!=='KV_ORDER') {
      mnAssert_(!sourceKvItemId,'Chỉ phiếu KV_ORDER mới được gắn source_kv_item_id.');
    }
    return {
      product_id:product.product_id,source_kv_item_id:sourceKvItemId,
      quantity_expected:expected,quantity_received:received,
      quantity_damaged:damaged,quantity_rejected:rejected,
      unit_id:unit.unit_id,notes:String(raw.notes||'')
    };
  });
  const canonical={
    warehouse_id:warehouse.warehouse_id,source_type:sourceType,
    source_reference_id:sourceReferenceId,items:itemPayload,
    user_note:String(input.notes||'')
  };
  const keyHash=mnOrderHash_(key),requestHash=mnOrderHash_(canonical);
  const receiptCode='RCV-'+keyHash.slice(0,24).toUpperCase();
  const metaNotes=JSON.stringify({
    _mn_receipt_meta:{key_hash:keyHash,request_hash:requestHash,version:1},
    user_note:String(input.notes||'')
  });
  return MN_DB.withLock(()=>{
    let receipt=MN_DB.all('StockReceipts').find(row=>String(row.receipt_code)===receiptCode);
    const wasExisting=!!receipt;
    const alreadyReceived=receipt && String(receipt.receipt_status)==='RECEIVED';
    if (receipt) {
      let saved;
      try { saved=JSON.parse(receipt.notes||'{}'); } catch(e) { saved={}; }
      mnAssert_(saved._mn_receipt_meta &&
        saved._mn_receipt_meta.key_hash===keyHash &&
        saved._mn_receipt_meta.request_hash===requestHash,
        'Idempotency key phiếu nhập đã được dùng cho nội dung khác.');
      mnAssert_(['DRAFT','RECEIVED'].includes(String(receipt.receipt_status)),
        'Phiếu nhập không ở trạng thái có thể phục hồi.');
    } else {
      const receiptId=mnId_();
      receipt=MN_DB.insertUnlocked_('StockReceipts',{
        receipt_id:receiptId,receipt_code:receiptCode,
        warehouse_id:warehouse.warehouse_id,source_type:sourceType,
        source_reference_id:sourceReferenceId,
        received_at:'',received_by:'',checked_by:'',
        receipt_status:'DRAFT',notes:metaNotes,
        created_at:mnNow_(),created_by:principal.userId,
        updated_at:mnNow_(),updated_by:principal.userId
      },principal.userId).data;
    }
    const receiptItems=[];
    const missingItems=[];
    itemPayload.forEach((item,index)=>{
      const itemId=String(receipt.receipt_id)+'-I'+String(index+1).padStart(3,'0');
      const existing=MN_DB.byId('StockReceiptItems',itemId);
      const row=Object.assign({receipt_item_id:itemId,receipt_id:receipt.receipt_id},item);
      if (existing) {
        mnAssert_(String(existing.receipt_id)===String(receipt.receipt_id) &&
          String(existing.product_id)===String(row.product_id) &&
          String(existing.source_kv_item_id||'')===String(row.source_kv_item_id||'') &&
          String(existing.unit_id)===String(row.unit_id) &&
          Number(existing.quantity_received)===Number(row.quantity_received) &&
          Number(existing.quantity_expected)===Number(row.quantity_expected) &&
          Number(existing.quantity_damaged)===Number(row.quantity_damaged) &&
          Number(existing.quantity_rejected)===Number(row.quantity_rejected),
          'Dòng phiếu nhập hiện có không khớp payload; dừng phục hồi.');
        receiptItems.push(existing);
      } else {
        mnAssert_(!alreadyReceived,'Phiếu đã xác nhận nhưng thiếu dòng chi tiết; cần đối soát thủ công.');
        missingItems.push(row);
      }
    });
    if (missingItems.length) {
      MN_DB.batchInsertUnlocked_('StockReceiptItems',missingItems,principal.userId)
        .forEach(res=>receiptItems.push(res.data));
    }
    const storedCount=MN_DB.all('StockReceiptItems').filter(row=>String(row.receipt_id)===String(receipt.receipt_id)).length;
    mnAssert_(storedCount===itemPayload.length,'Số dòng phiếu nhập không khớp payload; cần đối soát.');
    return {success:true,recovered:wasExisting,receiptId:receipt.receipt_id,
      receiptCode:receipt.receipt_code,itemCount:receiptItems.length,status:receipt.receipt_status};
  });
}

function mnInventoryValidateInboundForReceipt_(receiptItem) {
  if (!receiptItem.source_kv_item_id) return;
  const sourceItem=MN_DB.byId('KVSourceItems',receiptItem.source_kv_item_id);
  const product=MN_DB.byId('Products',receiptItem.product_id);
  const unit=MN_DB.byId('Units',receiptItem.unit_id);
  mnAssert_(sourceItem&&product&&unit,'Thiếu dữ liệu đối chiếu dòng nguồn khi xác nhận nhập kho.');
  mnInventorySourceItemMatches_(sourceItem,product,unit);
  const inbound=MN_DB.all('InboundReservations').filter(row=>
    String(row.kv_item_id)===String(receiptItem.source_kv_item_id) &&
    ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
  );
  inbound.forEach(row=>{
    const orderItem=MN_DB.byId('SalesOrderItems',row.order_item_id);
    mnAssert_(orderItem&&String(orderItem.product_id)===String(receiptItem.product_id),
      'Sản phẩm phiếu nhập không khớp đơn bán đã giữ chỗ hàng chờ về.');
  });
}

function mnInventoryEnsureInboundAllocation_(inbound,receiptItem,quantity,actorId) {
  const allocationId='INB-'+mnOrderHash_({
    inbound_reservation_id:inbound.inbound_reservation_id,
    receipt_item_id:receiptItem.receipt_item_id
  }).slice(0,28).toUpperCase();
  let allocation=MN_DB.byId('Allocations',allocationId);
  if (!allocation && quantity>0) {
    allocation=MN_DB.insertUnlocked_('Allocations',{
      allocation_id:allocationId,receipt_item_id:receiptItem.receipt_item_id,
      order_item_id:inbound.order_item_id,quantity_allocated:quantity,
      quantity_fulfilled:0,quantity_released:0,
      allocation_status:'RESERVED',allocated_at:mnNow_(),
      allocated_by:actorId,notes:'INBOUND_RESERVATION:'+inbound.inbound_reservation_id
    },actorId).data;
  }
  if (allocation) {
    mnAssert_(String(allocation.receipt_item_id)===String(receiptItem.receipt_item_id) &&
      String(allocation.order_item_id)===String(inbound.order_item_id),
      'Allocation ID inbound đã tồn tại nhưng liên kết sai.');
    mnInventoryEnsureAllocationArtifacts_(allocation,actorId,'RECEIVE',
      'INBOUND_RESERVATION',inbound.inbound_reservation_id,
      'Tự động chuyển hàng chờ về thành hàng thực nhận');
  }
  return allocation;
}

function mnInventoryAutoConvertInboundForReceipt_(receiptItem,actorId) {
  if (!receiptItem.source_kv_item_id) return [];
  const accepted=mnInventoryAcceptedQty_(receiptItem);
  if (accepted<=0) return [];
  const rows=MN_DB.all('InboundReservations').filter(row=>
    String(row.kv_item_id)===String(receiptItem.source_kv_item_id) &&
    ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
  ).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
  const converted=[];
  rows.forEach(inbound=>{
    let allocations=MN_DB.all('Allocations').filter(row=>
      String(row.notes||'')==='INBOUND_RESERVATION:'+String(inbound.inbound_reservation_id)
    );
    allocations.filter(row=>String(row.receipt_item_id)===String(receiptItem.receipt_item_id))
      .forEach(row=>mnInventoryEnsureAllocationArtifacts_(row,actorId,'RECEIVE',
        'INBOUND_RESERVATION',inbound.inbound_reservation_id,
        'Repair automatic inbound-to-stock allocation'));
    const alreadyLinked=allocations.reduce((sum,row)=>sum+Number(row.quantity_allocated),0);
    if (Number(inbound.quantity_received_linked)!==alreadyLinked) {
      MN_DB.updateUnlocked_('InboundReservations',inbound.inbound_reservation_id,{
        quantity_received_linked:alreadyLinked,
        reservation_status:alreadyLinked>=Number(inbound.quantity_committed)?'CONVERTED':
          (alreadyLinked>0?'PARTIAL':'ACTIVE')
      },actorId,'Repair inbound reservation received-linked quantity');
      inbound.quantity_received_linked=alreadyLinked;
    }
    const pending=Math.max(0,Number(inbound.quantity_committed)-alreadyLinked);
    if (pending<=0) {
      if (Number(inbound.quantity_received_linked)!==alreadyLinked) {
        MN_DB.updateUnlocked_('InboundReservations',inbound.inbound_reservation_id,{
          quantity_received_linked:alreadyLinked,
          reservation_status:alreadyLinked>=Number(inbound.quantity_committed)?'CONVERTED':'PARTIAL'
        },actorId,'Repair inbound reservation linked quantity');
      }
      return;
    }
    const allocatedFromReceipt=MN_DB.all('Allocations').filter(row=>
      String(row.receipt_item_id)===String(receiptItem.receipt_item_id)
    ).reduce((sum,row)=>sum+Number(row.quantity_allocated)-Number(row.quantity_released||0),0);
    const available=Math.max(0,accepted-allocatedFromReceipt);
    const quantity=Math.min(pending,available);
    if (quantity<=0) return;
    const allocation=mnInventoryEnsureInboundAllocation_(inbound,receiptItem,quantity,actorId);
    const totalLinked=alreadyLinked+Number(allocation.quantity_allocated);
    MN_DB.updateUnlocked_('InboundReservations',inbound.inbound_reservation_id,{
      quantity_received_linked:totalLinked,
      reservation_status:totalLinked>=Number(inbound.quantity_committed)?'CONVERTED':'PARTIAL'
    },actorId,'Convert received KV goods into physical allocation');
    converted.push({inboundReservationId:inbound.inbound_reservation_id,
      allocationId:allocation.allocation_id,quantity:Number(allocation.quantity_allocated)});
  });
  return converted;
}

function mnInventoryRefreshOrderFulfillment_(orderId,actorId) {
  const items=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
  if (!items.length) return 'CONFIRMED';
  const currentOrder=MN_DB.byId('SalesOrders',orderId);
  if (!currentOrder) return 'CONFIRMED';
  if (['CANCELLED','DELIVERED'].includes(String(currentOrder.fulfillment_status))) {
    return String(currentOrder.fulfillment_status);
  }
  if (String(currentOrder.delivery_status)==='DELIVERED') return 'DELIVERED';
  if (['PLANNED','IN_TRANSIT','PARTIAL'].includes(String(currentOrder.delivery_status))) {
    return String(currentOrder.fulfillment_status);
  }
  if (String(currentOrder.fulfillment_status)==='DRAFT') return 'DRAFT';
  let anyAllocated=false,anyInbound=false,allAllocated=true;
  items.forEach(item=>{
    const target=Math.max(0,Number(item.quantity_confirmed)-Number(item.quantity_delivered||0)-Number(item.quantity_returned||0));
    const allocations=MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===String(item.order_item_id));
    const allocated=allocations.reduce((sum,row)=>
      sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0
    );
    const inbound=MN_DB.all('InboundReservations').filter(row=>
      String(row.order_item_id)===String(item.order_item_id) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_committed)-Number(row.quantity_received_linked||0)),0);
    if (allocated>0) anyAllocated=true;
    if (inbound>0) anyInbound=true;
    if (allocated<target) allAllocated=false;
  });
  const next=allAllocated?'ALLOCATED':
    (anyAllocated?'PARTIALLY_ALLOCATED':(anyInbound?'WAITING_INBOUND':'CONFIRMED'));
  const order=MN_DB.byId('SalesOrders',orderId);
  if (order && String(order.fulfillment_status)!==next) {
    MN_DB.updateUnlocked_('SalesOrders',orderId,{fulfillment_status:next},actorId,
      'Refresh fulfillment status from stock allocations and inbound commitments');
  }
  return next;
}

/** Confirm receipt and append stock movements; inbound commitments auto-convert. */
function mnInventoryConfirmStockReceipt_(receiptId,reason,principal) {
  mnInventoryRequire_(principal,'STOCK_RECEIPT.CONFIRM');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được xác nhận phiếu nhập.');
  const note=String(reason||'').trim();
  return MN_DB.withLock(()=>{
    const receipt=MN_DB.byId('StockReceipts',receiptId);
    mnAssert_(receipt,'Không tìm thấy phiếu nhập.');
    mnAssert_(String(receipt.source_type)!=='ADJUSTMENT',
      'Phiếu điều chỉnh cũ không được xác nhận qua luồng nhập kho; dùng StockAdjustmentRequests.');
    mnAssert_(['DRAFT','RECEIVED'].includes(String(receipt.receipt_status)),
      'Phiếu nhập không ở trạng thái có thể xác nhận.');
    const warehouse=MN_DB.byId('Warehouses',receipt.warehouse_id);
    mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE','Kho đã ngừng hoạt động.');
    const items=MN_DB.all('StockReceiptItems').filter(row=>String(row.receipt_id)===String(receiptId));
    mnAssert_(items.length>0,'Phiếu nhập không có dòng hàng.');
    items.forEach(mnInventoryValidateInboundForReceipt_);
    const affectedOrders=new Set();
    items.forEach(item=>{
      const accepted=mnInventoryAcceptedQty_(item);
      if (accepted>0) {
        const movementId=String(item.receipt_item_id)+':RECEIPT';
        const existing=MN_DB.byId('StockMovements',movementId);
        if (existing) {
          mnAssert_(String(existing.reference_id)===String(item.receipt_item_id) &&
            Number(existing.quantity_change)===accepted,
            'StockMovement đã tồn tại nhưng không khớp dòng phiếu nhập.');
        } else {
          const before=mnInventoryGetOnHand_(receipt.warehouse_id,item.product_id);
          MN_DB.insertUnlocked_('StockMovements',{
            movement_id:movementId,warehouse_id:receipt.warehouse_id,
            product_id:item.product_id,movement_type:'RECEIPT',
            quantity_change:accepted,quantity_before:before,
            quantity_after:before+accepted,reference_type:'STOCK_RECEIPT_ITEM',
            reference_id:item.receipt_item_id,movement_at:mnNow_(),
            performed_by:principal.userId,reason:note||'Xác nhận phiếu nhập'
          },principal.userId);
        }
        mnInventoryAutoConvertInboundForReceipt_(item,principal.userId);
        if (item.source_kv_item_id) {
          MN_DB.all('InboundReservations').filter(row=>String(row.kv_item_id)===String(item.source_kv_item_id))
            .forEach(inbound=>{
              const orderItem=MN_DB.byId('SalesOrderItems',inbound.order_item_id);
              if (orderItem) affectedOrders.add(String(orderItem.sales_order_id));
            });
        }
      }
    });
    if (String(receipt.receipt_status)==='DRAFT') {
      MN_DB.updateUnlocked_('StockReceipts',receiptId,{
        receipt_status:'RECEIVED',received_at:mnNow_(),
        received_by:principal.userId,checked_by:principal.userId
      },principal.userId,note||'Confirm stock receipt');
    }
    affectedOrders.forEach(orderId=>mnInventoryRefreshOrderFulfillment_(orderId,principal.userId));
    return {success:true,receiptId:receiptId,status:'RECEIVED',
      acceptedQuantity:items.reduce((sum,item)=>sum+mnInventoryAcceptedQty_(item),0),
      movements:items.filter(item=>mnInventoryAcceptedQty_(item)>0).length,
      convertedInboundOrders:Array.from(affectedOrders)};
  });
}

function mnInventoryGetStockBalance_(warehouseId,productId,principal) {
  mnInventoryRequire_(principal,'INVENTORY.READ');
  const warehouse=MN_DB.byId('Warehouses',warehouseId);
  const product=MN_DB.byId('Products',productId);
  mnAssert_(warehouse&&product,'Không tìm thấy kho hoặc sản phẩm.');
  const onHand=mnInventoryGetOnHand_(warehouseId,productId);
  const reserved=mnInventoryGetReserved_(warehouseId,productId);
  return {success:true,warehouseId,productId,onHand:onHand,reserved:reserved,
    available:onHand-reserved};
}

function mnInventoryGetProductAvailability_(productId,principal) {
  mnInventoryRequire_(principal,'INVENTORY.READ');
  const product=MN_DB.byId('Products',productId);
  mnAssert_(product,'Không tìm thấy sản phẩm.');
  return {
    success:true,productId:productId,sku:product.sku,
    warehouses:MN_DB.all('Warehouses').filter(row=>String(row.status)==='ACTIVE').map(warehouse=>{
      const onHand=mnInventoryGetOnHand_(warehouse.warehouse_id,productId);
      const reserved=mnInventoryGetReserved_(warehouse.warehouse_id,productId);
      return {warehouseId:warehouse.warehouse_id,warehouseCode:warehouse.warehouse_code,
        warehouseName:warehouse.warehouse_name,onHand:onHand,reserved:reserved,
        available:onHand-reserved};
    })
  };
}

/** Create a commitment against a KiotViet source line; it is not physical stock. */
function mnInventoryCreateInboundReservation_(input,principal) {
  mnInventoryRequire_(principal,'ALLOCATION.CREATE');
  input=input||{};
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const kvItem=MN_DB.byId('KVSourceItems',mnCatalogText_(input.kv_item_id,'dòng nguồn KiotViet'));
  const orderItem=MN_DB.byId('SalesOrderItems',mnCatalogText_(input.order_item_id,'dòng đơn bán'));
  mnAssert_(kvItem&&orderItem,'Không tìm thấy dòng nguồn hoặc dòng đơn bán.');
  const sourceOrder=MN_DB.byId('KVSourceOrders',kvItem.kv_order_id);
  mnAssert_(sourceOrder&&String(sourceOrder.source_scope_code)==='MN_PPTANSAIGON',
    'Dòng nguồn không thuộc phạm vi MN_PPTANSAIGON.');
  const order=MN_DB.byId('SalesOrders',orderItem.sales_order_id);
  mnAuthzRequireOrderScope_(principal,order.sales_order_id);
  mnAssert_(['CONFIRMED','WAITING_INBOUND','PARTIALLY_ALLOCATED','ALLOCATED'].includes(String(order.fulfillment_status)),
    'Chỉ tạo cam kết hàng chờ về cho đơn đã xác nhận.');
  const product=MN_DB.byId('Products',orderItem.product_id);
  const unit=MN_DB.byId('Units',orderItem.unit_id);
  mnAssert_(product&&unit,'Thiếu sản phẩm hoặc đơn vị nội bộ.');
  mnInventorySourceItemMatches_(kvItem,product,unit);
  const quantity=mnInventoryQty_(input.quantity_committed,'Số lượng cam kết',false);
  const keyHash=mnOrderHash_(key);
  const requestHash=mnOrderHash_({kv_item_id:kvItem.kv_item_id,order_item_id:orderItem.order_item_id,quantity:quantity});
  const id='INB-'+mnOrderHash_({key_hash:keyHash,request_hash:requestHash}).slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const idemKey='INBOUND_RESERVE:'+keyHash;
    const idem=MN_DB.idempotencyGet_(idemKey);
    if (idem) {
      mnAssert_(idem.result.requestHash===requestHash,'idempotency_key đã dùng cho cam kết khác.');
      return Object.assign({replayed:true},idem.result);
    }
    const existingByKey=MN_DB.all('InboundReservations').find(row=>{
      try { return JSON.parse(row.reason||'{}')._mn_idempotency.key_hash===keyHash; }
      catch(e) { return false; }
    });
    if (existingByKey) {
      const meta=JSON.parse(existingByKey.reason||'{}')._mn_idempotency;
      mnAssert_(meta.request_hash===requestHash && String(existingByKey.inbound_reservation_id)===id,
        'idempotency_key đã được dùng cho cam kết hàng chờ về khác.');
      const replayStatus=mnInventoryRefreshOrderFulfillment_(order.sales_order_id,principal.userId);
      const replay={success:true,inboundReservationId:id,orderId:order.sales_order_id,
        quantityCommitted:quantity,fulfillmentStatus:replayStatus,requestHash:requestHash};
      MN_DB.idempotencyPut_(idemKey,replay);
      return Object.assign({replayed:true},replay);
    }
    const existingReservation=MN_DB.byId('InboundReservations',id);
    if (existingReservation) {
      mnAssert_(String(existingReservation.kv_item_id)===String(kvItem.kv_item_id) &&
        String(existingReservation.order_item_id)===String(orderItem.order_item_id) &&
        Number(existingReservation.quantity_committed)===quantity,
        'Inbound reservation idempotent hiện có không khớp nội dung.');
      const existingStatus=mnInventoryRefreshOrderFulfillment_(order.sales_order_id,principal.userId);
      const replay={success:true,inboundReservationId:id,orderId:order.sales_order_id,
        quantityCommitted:quantity,fulfillmentStatus:existingStatus,requestHash:requestHash};
      MN_DB.idempotencyPut_(idemKey,replay);
      return Object.assign({replayed:true},replay);
    }
    const sourceCommitted=MN_DB.all('InboundReservations').filter(row=>
      String(row.kv_item_id)===String(kvItem.kv_item_id) &&
      !['RELEASED','CANCELLED'].includes(String(row.reservation_status))
    ).reduce((sum,row)=>sum+Number(row.quantity_committed),0);
    mnAssert_(sourceCommitted+quantity<=Number(kvItem.source_quantity),
      'Tổng cam kết vượt số lượng của dòng nguồn KiotViet.');
    const allocated=MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===String(orderItem.order_item_id))
      .reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0);
    const inboundPending=MN_DB.all('InboundReservations').filter(row=>
      String(row.order_item_id)===String(orderItem.order_item_id) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_committed)-Number(row.quantity_received_linked||0)),0);
    const target=Math.max(0,Number(orderItem.quantity_confirmed)-Number(orderItem.quantity_delivered||0)-Number(orderItem.quantity_returned||0));
    mnAssert_(allocated+inboundPending+quantity<=target,
      'Cam kết hàng chờ về vượt số lượng đơn còn cần giao.');
    const row=MN_DB.insertUnlocked_('InboundReservations',{
      inbound_reservation_id:id,kv_item_id:kvItem.kv_item_id,
      order_item_id:orderItem.order_item_id,quantity_committed:quantity,
      quantity_received_linked:0,reservation_status:'ACTIVE',
      created_at:mnNow_(),created_by:principal.userId,released_at:'',
      reason:JSON.stringify({_mn_idempotency:{key_hash:keyHash,request_hash:requestHash},
        user_reason:String(input.reason||'')})
    },principal.userId).data;
    const status=mnInventoryRefreshOrderFulfillment_(order.sales_order_id,principal.userId);
    const result={success:true,inboundReservationId:row.inbound_reservation_id,
      orderId:order.sales_order_id,quantityCommitted:quantity,fulfillmentStatus:status,
      requestHash:requestHash};
    MN_DB.idempotencyPut_(idemKey,result);
    return result;
  });
}

/**
 * Allocate received stock to confirmed order lines, FIFO by receipt date.
 * Same idempotency key resumes missing AllocationEvents/StockReservations.
 */
function mnInventoryAllocateOrder_(orderId,warehouseId,idempotencyKey,principal) {
  mnInventoryRequire_(principal,'ALLOCATION.CREATE');
  const key=mnCatalogText_(idempotencyKey,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng.');
  mnAuthzRequireOrderScope_(principal,orderId);
  mnAssert_(['CONFIRMED','WAITING_INBOUND','PARTIALLY_ALLOCATED','ALLOCATED'].includes(String(order.fulfillment_status)),
    'Đơn chưa ở trạng thái có thể phân bổ.');
  const warehouse=MN_DB.byId('Warehouses',warehouseId);
  mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE','Kho không hoạt động.');
  const keyHash=mnOrderHash_(key);
  const requestHash=mnOrderHash_({order_id:orderId,warehouse_id:warehouseId});
  const idemKey='ALLOCATE_ORDER:'+keyHash;
  return MN_DB.withLock(()=>{
    const idem=MN_DB.idempotencyGet_(idemKey);
    if (idem) {
      mnAssert_(idem.result.requestHash===requestHash,'idempotency_key đã dùng cho thao tác phân bổ khác.');
      return Object.assign({replayed:true},idem.result);
    }
    // Repair artifacts for any Allocation rows already written by an interrupted attempt.
    const keyAllocations=MN_DB.all('Allocations').filter(row=>
      String(row.notes||'').startsWith('ORDER_ALLOC|'+keyHash+'|')
    );
    keyAllocations.forEach(row=>{
      mnAssert_(String(row.notes)==='ORDER_ALLOC|'+keyHash+'|'+requestHash,
        'idempotency_key đã được dùng cho một đơn/kho khác.');
      const item=MN_DB.byId('SalesOrderItems',row.order_item_id);
      const receiptItem=MN_DB.byId('StockReceiptItems',row.receipt_item_id);
      const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
      mnAssert_(item&&String(item.sales_order_id)===String(orderId) && receipt &&
        String(receipt.warehouse_id)===String(warehouseId),
        'Allocation cũ không khớp phạm vi yêu cầu idempotent.');
      mnInventoryEnsureAllocationArtifacts_(row,principal.userId,'ALLOCATE',
        'SALES_ORDER',orderId,'Resume interrupted order allocation');
    });
    const orderItems=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
    orderItems.forEach(orderItem=>{
      const target=Math.max(0,Number(orderItem.quantity_confirmed)-Number(orderItem.quantity_delivered||0)-Number(orderItem.quantity_returned||0));
      const allocations=MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===String(orderItem.order_item_id));
      const physicalOutstanding=allocations.reduce((sum,row)=>
        sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0
      );
      const inboundPending=MN_DB.all('InboundReservations').filter(row=>
        String(row.order_item_id)===String(orderItem.order_item_id) &&
        ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
      ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_committed)-Number(row.quantity_received_linked||0)),0);
      let need=Math.max(0,target-physicalOutstanding-inboundPending);
      if (need<=0) return;
      const receipts=MN_DB.all('StockReceiptItems').filter(item=>
        String(item.product_id)===String(orderItem.product_id)
      ).map(item=>({item:item,receipt:MN_DB.byId('StockReceipts',item.receipt_id)}))
        .filter(x=>x.receipt && String(x.receipt.warehouse_id)===String(warehouseId) &&
          String(x.receipt.receipt_status)==='RECEIVED')
        .sort((a,b)=>String(a.receipt.received_at||a.receipt.created_at)
          .localeCompare(String(b.receipt.received_at||b.receipt.created_at)));
      receipts.forEach(candidate=>{
        if (need<=0) return;
        const receiptItem=candidate.item;
        const accepted=mnInventoryAcceptedQty_(receiptItem);
        const consumed=MN_DB.all('Allocations').filter(row=>
          String(row.receipt_item_id)===String(receiptItem.receipt_item_id)
        ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_released||0)),0);
        const available=Math.max(0,accepted-consumed);
        const quantity=Math.min(need,available);
        if (quantity<=0) return;
        const allocationId='ALC-'+mnOrderHash_({
          key_hash:keyHash,receipt_item_id:receiptItem.receipt_item_id,
          order_item_id:orderItem.order_item_id
        }).slice(0,28).toUpperCase();
        let allocation=MN_DB.byId('Allocations',allocationId);
        if (!allocation) {
          allocation=MN_DB.insertUnlocked_('Allocations',{
            allocation_id:allocationId,receipt_item_id:receiptItem.receipt_item_id,
            order_item_id:orderItem.order_item_id,quantity_allocated:quantity,
            quantity_fulfilled:0,quantity_released:0,allocation_status:'RESERVED',
            allocated_at:mnNow_(),allocated_by:principal.userId,
            notes:'ORDER_ALLOC|'+keyHash+'|'+requestHash
          },principal.userId).data;
        } else {
          mnAssert_(Number(allocation.quantity_allocated)===quantity,
            'Allocation idempotent hiện có không khớp số lượng dự kiến.');
        }
        mnInventoryEnsureAllocationArtifacts_(allocation,principal.userId,'ALLOCATE',
          'SALES_ORDER',orderId,'Phân bổ tồn thực nhận cho đơn bán');
        need-=Number(allocation.quantity_allocated);
      });
    });
    const allocatedNow=MN_DB.all('Allocations').filter(row=>
      String(row.notes||'')==='ORDER_ALLOC|'+keyHash+'|'+requestHash
    ).reduce((sum,row)=>sum+Number(row.quantity_allocated),0);
    const remainingTotal=orderItems.reduce((sum,item)=>{
      const target=Math.max(0,Number(item.quantity_confirmed)-Number(item.quantity_delivered||0)-Number(item.quantity_returned||0));
      const allocations=MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===String(item.order_item_id));
      const physical=allocations.reduce((n,row)=>n+Math.max(0,Number(row.quantity_allocated)-Number(row.quantity_fulfilled||0)-Number(row.quantity_released||0)),0);
      const inbound=MN_DB.all('InboundReservations').filter(row=>String(row.order_item_id)===String(item.order_item_id) &&
        ['ACTIVE','PARTIAL'].includes(String(row.reservation_status)))
        .reduce((n,row)=>n+Math.max(0,Number(row.quantity_committed)-Number(row.quantity_received_linked||0)),0);
      return sum+Math.max(0,target-physical-inbound);
    },0);
    const status=mnInventoryRefreshOrderFulfillment_(orderId,principal.userId);
    const result={success:true,orderId:orderId,warehouseId:warehouseId,
      allocatedQuantity:allocatedNow,remainingUnallocated:remainingTotal,
      fulfillmentStatus:status,requestHash:requestHash};
    MN_DB.idempotencyPut_(idemKey,result);
    return result;
  });
}

/** Release unfulfilled physical allocations and outstanding inbound commitments before order cancellation. */
function mnInventoryReleaseOrderReservations_(orderId,reason,principal) {
  mnInventoryRequire_(principal,'ALLOCATION.RELEASE');
  mnAuthzRequireOrderScope_(principal,orderId);
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do giải phóng giữ chỗ.');
  return MN_DB.withLock(()=>{
    const items=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
    const itemIds=new Set(items.map(row=>String(row.order_item_id)));
    let allocationCount=0,reservationCount=0,inboundCount=0,releasedQuantity=0;
    // Mark inbound commitments released first. A retry then cannot auto-convert
    // a receipt into an order allocation while the release is being recovered.

    const allocations=MN_DB.all('Allocations').filter(row=>itemIds.has(String(row.order_item_id)));
    allocations.forEach(allocation=>{
      const outstanding=Math.max(0,Number(allocation.quantity_allocated)-
        Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
      if (outstanding>0) {
        MN_DB.updateUnlocked_('Allocations',allocation.allocation_id,{
          quantity_released:Number(allocation.quantity_released||0)+outstanding,
          allocation_status:'RELEASED'
        },principal.userId,String(reason).trim());
        allocationCount++;releasedQuantity+=outstanding;
      }
      const releasedTotal=Number(allocation.quantity_released||0)+outstanding;
      const allocationEventType=String(allocation.notes||'').startsWith('INBOUND_RESERVATION:')?'RECEIVE':'ALLOCATE';
      if (!MN_DB.byId('AllocationEvents',String(allocation.allocation_id)+':'+allocationEventType)) {
        mnInventoryAllocationEvent_(allocation.allocation_id,allocationEventType,
          Number(allocation.quantity_allocated),0,Number(allocation.quantity_allocated),
          principal.userId,'Repair missing allocation event before release',
          'SALES_ORDER',orderId);
      }
      if (releasedTotal>0 && !MN_DB.byId('AllocationEvents',String(allocation.allocation_id)+':RELEASE')) {
        mnInventoryAllocationEvent_(allocation.allocation_id,'RELEASE',-releasedTotal,
          Number(allocation.quantity_allocated)-Number(allocation.quantity_fulfilled||0),
          Number(allocation.quantity_allocated)-Number(allocation.quantity_fulfilled||0)-releasedTotal,
          principal.userId,String(reason).trim(),'SALES_ORDER',orderId);
      }
      const reservationId=String(allocation.allocation_id)+':SR';
      const reservation=MN_DB.byId('StockReservations',reservationId);
      if (reservation) {
        const desiredReleased=Number(allocation.quantity_released||0)+outstanding;
        const desiredStatus=allocation.allocation_status==='FULFILLED'?'FULFILLED':'RELEASED';
        if (Number(reservation.quantity_released||0)!==desiredReleased ||
            String(reservation.reservation_status)!==desiredStatus) {
          MN_DB.updateUnlocked_('StockReservations',reservationId,{
            quantity_fulfilled:Number(allocation.quantity_fulfilled||0),
            quantity_released:desiredReleased,
            reservation_status:desiredStatus,
            released_at:desiredStatus==='RELEASED'?(reservation.released_at||mnNow_()):reservation.released_at
          },principal.userId,String(reason).trim());
          reservationCount++;
        }
      } else if (allocation.quantity_allocated>0) {
        const receiptItem=MN_DB.byId('StockReceiptItems',allocation.receipt_item_id);
        const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
        mnAssert_(receiptItem&&receipt,'Allocation thiếu phiếu nhập nguồn; cần đối soát.');
        MN_DB.insertUnlocked_('StockReservations',{
          stock_reservation_id:reservationId,warehouse_id:receipt.warehouse_id,
          product_id:receiptItem.product_id,order_item_id:allocation.order_item_id,
          quantity_reserved:Number(allocation.quantity_allocated),
          quantity_fulfilled:Number(allocation.quantity_fulfilled||0),
          quantity_released:releasedTotal,
          reserved_at:allocation.allocated_at,reserved_by:allocation.allocated_by||'',
          released_at:allocation.allocation_status==='FULFILLED'?'':mnNow_(),
          reservation_status:allocation.allocation_status==='FULFILLED'?'FULFILLED':'RELEASED'
        },principal.userId);
        reservationCount++;
      }
    });
    const stockReservations=MN_DB.all('StockReservations').filter(row=>
      itemIds.has(String(row.order_item_id)) &&
      !allocations.some(a=>String(a.allocation_id)+':SR'===String(row.stock_reservation_id))
    );
    stockReservations.forEach(reservation=>{
      const outstanding=Math.max(0,Number(reservation.quantity_reserved)-
        Number(reservation.quantity_fulfilled||0)-Number(reservation.quantity_released||0));
      if (outstanding<=0) return;
      MN_DB.updateUnlocked_('StockReservations',reservation.stock_reservation_id,{
        quantity_released:Number(reservation.quantity_released||0)+outstanding,
        reservation_status:'RELEASED',released_at:mnNow_()
      },principal.userId,String(reason).trim());
      reservationCount++;releasedQuantity+=outstanding;
    });
    MN_DB.all('InboundReservations').filter(row=>
      itemIds.has(String(row.order_item_id)) &&
      ['ACTIVE','PARTIAL'].includes(String(row.reservation_status))
    ).forEach(inbound=>{
      MN_DB.updateUnlocked_('InboundReservations',inbound.inbound_reservation_id,{
        reservation_status:'RELEASED',released_at:mnNow_(),
        reason:String(reason).trim()
      },principal.userId,String(reason).trim());
      inboundCount++;
    });
    const status=mnInventoryRefreshOrderFulfillment_(orderId,principal.userId);
    return {success:true,orderId:orderId,allocationsReleased:allocationCount,
      stockReservationsReleased:reservationCount,inboundReservationsReleased:inboundCount,
      quantityReleased:releasedQuantity,fulfillmentStatus:status};
  });
}


/** Warehouse requests an adjustment; Admin must approve it separately. */
function mnInventoryRequestStockAdjustment_(input,principal) {
  mnInventoryRequire_(principal,'STOCK_ADJUSTMENT.REQUEST');
  input=input||{};
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const warehouse=MN_DB.byId('Warehouses',mnCatalogText_(input.warehouse_id,'kho'));
  const product=MN_DB.byId('Products',mnCatalogText_(input.product_id,'sản phẩm'));
  const unit=MN_DB.byId('Units',mnCatalogText_(input.unit_id,'đơn vị'));
  mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE'&&
    mnCatalogActive_(product)&&mnCatalogActive_(unit),'Kho/sản phẩm/đơn vị không hoạt động.');
  mnAssert_(String(product.unit_id)===String(unit.unit_id),
    'Điều chỉnh tồn phải dùng đơn vị tồn kho cơ sở của sản phẩm.');
  const quantityChange=Number(input.quantity_change);
  mnAssert_(Number.isFinite(quantityChange)&&quantityChange!==0,
    'quantity_change phải là số khác 0.');
  const reason=mnCatalogText_(input.reason,'lý do điều chỉnh');
  const keyHash=mnOrderHash_(key);
  const requestHash=mnOrderHash_({
    warehouse_id:warehouse.warehouse_id,product_id:product.product_id,
    unit_id:unit.unit_id,quantity_change:quantityChange,reason:reason
  });
  const code='ADJ-'+keyHash.slice(0,24).toUpperCase();
  return MN_DB.withLock(()=>{
    const existing=MN_DB.all('StockAdjustmentRequests').find(row=>String(row.adjustment_code)===code);
    if (existing) {
      mnAssert_(String(existing.warehouse_id)===String(warehouse.warehouse_id) &&
        String(existing.product_id)===String(product.product_id) &&
        String(existing.unit_id)===String(unit.unit_id) &&
        Number(existing.quantity_change)===quantityChange &&
        String(existing.reason)===reason,
        'idempotency_key đã được dùng cho yêu cầu điều chỉnh khác.');
      return {success:true,recovered:true,adjustmentRequestId:existing.adjustment_request_id,
        adjustmentCode:existing.adjustment_code,status:existing.request_status};
    }
    const row=MN_DB.insertUnlocked_('StockAdjustmentRequests',{
      adjustment_request_id:mnId_(),adjustment_code:code,
      warehouse_id:warehouse.warehouse_id,product_id:product.product_id,
      unit_id:unit.unit_id,quantity_change:quantityChange,reason:reason,
      request_status:'REQUESTED',requested_by:principal.userId,
      requested_at:mnNow_(),reviewed_by:'',reviewed_at:'',
      review_note:'',applied_movement_id:'',applied_at:''
    },principal.userId).data;
    return {success:true,adjustmentRequestId:row.adjustment_request_id,
      adjustmentCode:row.adjustment_code,status:row.request_status};
  });
}

/** Two-person approval; negative adjustments cannot reduce stock below reserved quantity. */
function mnInventoryReviewStockAdjustment_(adjustmentRequestId,decision,reviewNote,principal) {
  mnInventoryRequire_(principal,'STOCK_ADJUSTMENT.APPROVE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được duyệt điều chỉnh tồn.');
  decision=String(decision||'').toUpperCase();
  mnAssert_(['APPROVE','REJECT'].includes(decision),'Quyết định duyệt không hợp lệ.');
  return MN_DB.withLock(()=>{
    let request=MN_DB.byId('StockAdjustmentRequests',adjustmentRequestId);
    mnAssert_(request,'Không tìm thấy yêu cầu điều chỉnh tồn.');
    if (request.request_status==='APPLIED') {
      return {success:true,unchanged:true,adjustmentRequestId:adjustmentRequestId,
        status:'APPLIED',movementId:request.applied_movement_id};
    }
    if (request.request_status==='REJECTED') {
      mnAssert_(decision==='REJECT','Yêu cầu đã bị từ chối; không thể duyệt lại trực tiếp.');
      return {success:true,unchanged:true,adjustmentRequestId:adjustmentRequestId,status:'REJECTED'};
    }
    mnAssert_(['REQUESTED','APPROVED'].includes(String(request.request_status)),
      'Trạng thái yêu cầu không cho phép duyệt.');
    mnAssert_(String(request.requested_by)!==String(principal.userId),
      'Người tạo yêu cầu không được tự duyệt điều chỉnh.');
    if (decision==='REJECT') {
      mnAssert_(request.request_status==='REQUESTED','Không thể từ chối sau khi đã phê duyệt.');
      MN_DB.updateUnlocked_('StockAdjustmentRequests',adjustmentRequestId,{
        request_status:'REJECTED',reviewed_by:principal.userId,
        reviewed_at:mnNow_(),review_note:String(reviewNote||'').trim()
      },principal.userId,'Reject stock adjustment');
      return {success:true,adjustmentRequestId:adjustmentRequestId,status:'REJECTED'};
    }
    if (request.request_status==='APPROVED') {
      mnAssert_(String(request.reviewed_by)===String(principal.userId),
        'Yêu cầu đã được Admin khác duyệt; người duyệt ban đầu phải hoàn tất hoặc xử lý đối soát.');
    }
    const warehouse=MN_DB.byId('Warehouses',request.warehouse_id);
    const product=MN_DB.byId('Products',request.product_id);
    mnAssert_(warehouse&&String(warehouse.status)==='ACTIVE'&&mnCatalogActive_(product),
      'Kho hoặc sản phẩm không còn hoạt động.');
    const movementId=String(adjustmentRequestId)+':APPLY';
    let movement=MN_DB.byId('StockMovements',movementId);
    if (!movement) {
      const before=mnInventoryGetOnHand_(request.warehouse_id,request.product_id);
      const reserved=mnInventoryGetReserved_(request.warehouse_id,request.product_id);
      const after=before+Number(request.quantity_change);
      mnAssert_(after>=0,'Điều chỉnh sẽ làm tồn kho âm.');
      mnAssert_(after>=reserved,'Không thể giảm tồn thấp hơn lượng đã giữ chỗ/phân bổ.');
      if (request.request_status==='REQUESTED') {
        request=MN_DB.updateUnlocked_('StockAdjustmentRequests',adjustmentRequestId,{
          request_status:'APPROVED',reviewed_by:principal.userId,
          reviewed_at:mnNow_(),review_note:String(reviewNote||'').trim()
        },principal.userId,'Approve stock adjustment').data;
      }
      movement=MN_DB.insertUnlocked_('StockMovements',{
        movement_id:movementId,warehouse_id:request.warehouse_id,
        product_id:request.product_id,movement_type:'ADJUSTMENT',
        quantity_change:Number(request.quantity_change),
        quantity_before:before,quantity_after:after,
        reference_type:'STOCK_ADJUSTMENT_REQUEST',
        reference_id:adjustmentRequestId,movement_at:mnNow_(),
        performed_by:principal.userId,reason:request.reason
      },principal.userId).data;
    } else {
      mnAssert_(String(movement.reference_id)===String(adjustmentRequestId) &&
        Number(movement.quantity_change)===Number(request.quantity_change),
        'StockMovement điều chỉnh đã tồn tại nhưng không khớp yêu cầu.');
    }
    MN_DB.updateUnlocked_('StockAdjustmentRequests',adjustmentRequestId,{
      request_status:'APPLIED',reviewed_by:request.reviewed_by||principal.userId,
      reviewed_at:request.reviewed_at||mnNow_(),
      review_note:request.review_note||String(reviewNote||'').trim(),
      applied_movement_id:movementId,applied_at:mnNow_()
    },principal.userId,'Apply approved stock adjustment');
    return {success:true,adjustmentRequestId:adjustmentRequestId,
      status:'APPLIED',movementId:movementId,
      quantityChange:Number(request.quantity_change)};
  });
}

function mnInventoryGetStaffWorkspace_(principal) {
  mnInventoryRequire_(principal,'INVENTORY.READ');
  const isAdmin=mnAuthzHasRole_(principal,'ADMIN');
  const isWarehouse=mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH');
  const isSales=mnAuthzHasRole_(principal,'SALES');
  mnAssert_(isAdmin||isWarehouse||isSales,
    'Chỉ nhân sự nội bộ được xem dữ liệu tồn kho.');
  const usersById={};
  MN_DB.all('Users').forEach(u=>{usersById[String(u.user_id)]=u;});
  const productsById={};
  MN_DB.all('Products').forEach(p=>{productsById[String(p.product_id)]=p;});
  const unitsById={};
  MN_DB.all('Units').forEach(u=>{unitsById[String(u.unit_id)]=u;});
  const warehousesRaw=MN_DB.all('Warehouses').slice().sort((a,b)=>
    String(a.warehouse_code||'').localeCompare(String(b.warehouse_code||''))
  );
  const warehousesById={};
  const warehouses=warehousesRaw.map(row=>{
    warehousesById[String(row.warehouse_id)]=row;
    const mgr=usersById[String(row.manager_user_id)]||{};
    return {
      warehouseId:row.warehouse_id,warehouseCode:row.warehouse_code,
      warehouseName:row.warehouse_name||row.warehouse_code,
      address:row.address_text||'',
      latitude:row.latitude===''||row.latitude==null?'':Number(row.latitude),
      longitude:row.longitude===''||row.longitude==null?'':Number(row.longitude),
      managerUserId:row.manager_user_id||'',
      managerName:mgr.full_name||mgr.username||'',status:row.status||'INACTIVE',
      createdAt:row.created_at||'',updatedAt:row.updated_at||''
    };
  });

  // Compute O(M+A) stock balance summary across warehouses & products.
  const onHandMap={};
  const reservedMap={};
  MN_DB.all('StockMovements').forEach(m=>{
    const key=String(m.warehouse_id)+'|'+String(m.product_id);
    onHandMap[key]=(onHandMap[key]||0)+Number(m.quantity_change||0);
  });
  const receiptItems=MN_DB.all('StockReceiptItems');
  const receiptsRaw=MN_DB.all('StockReceipts');
  const receiptById={};
  receiptsRaw.forEach(r=>{receiptById[String(r.receipt_id)]=r;});
  const receiptItemById={};
  const itemsByReceiptId={};
  receiptItems.forEach(it=>{
    receiptItemById[String(it.receipt_item_id)]=it;
    const rid=String(it.receipt_id);
    if(!itemsByReceiptId[rid]) itemsByReceiptId[rid]=[];
    itemsByReceiptId[rid].push(it);
  });
  const allocResIds=new Set();
  MN_DB.all('Allocations').forEach(a=>{
    allocResIds.add(String(a.allocation_id)+':SR');
    const ri=receiptItemById[String(a.receipt_item_id)];
    const rc=ri?receiptById[String(ri.receipt_id)]:null;
    if(!rc) return;
    const out=Math.max(0,Number(a.quantity_allocated||0)-Number(a.quantity_fulfilled||0)-Number(a.quantity_released||0));
    if(out<=0) return;
    const key=String(rc.warehouse_id)+'|'+String(ri.product_id);
    reservedMap[key]=(reservedMap[key]||0)+out;
  });
  MN_DB.all('StockReservations').forEach(sr=>{
    if(allocResIds.has(String(sr.stock_reservation_id))) return;
    const out=Math.max(0,Number(sr.quantity_reserved||0)-Number(sr.quantity_fulfilled||0)-Number(sr.quantity_released||0));
    if(out<=0) return;
    const key=String(sr.warehouse_id)+'|'+String(sr.product_id);
    reservedMap[key]=(reservedMap[key]||0)+out;
  });

  const keySet=new Set(Object.keys(onHandMap).concat(Object.keys(reservedMap)));
  const balances=[];
  const productTotals={};
  keySet.forEach(k=>{
    const sep=k.indexOf('|');
    const wid=k.slice(0,sep),pid=k.slice(sep+1);
    const onHand=onHandMap[k]||0,reserved=reservedMap[k]||0;
    const available=onHand-reserved;
    if(!onHand&&!reserved) return;
    const wh=warehousesById[wid]||{},pr=productsById[pid]||{};
    balances.push({
      warehouseId:wid,warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
      productId:pid,sku:pr.sku||'',productName:pr.product_name||'',
      onHand,reserved,available
    });
    if(!productTotals[pid]) productTotals[pid]={onHand:0,reserved:0,available:0};
    productTotals[pid].onHand+=onHand;
    productTotals[pid].reserved+=reserved;
    productTotals[pid].available+=available;
  });
  balances.sort((a,b)=>String(a.warehouseCode).localeCompare(String(b.warehouseCode))||String(a.sku).localeCompare(String(b.sku)));

  const canManageOps=isAdmin||isWarehouse;
  const receipts=canManageOps?receiptsRaw.slice().sort((a,b)=>
    Date.parse(b.created_at||b.received_at||0)-Date.parse(a.created_at||a.received_at||0)
  ).slice(0,80).map(r=>{
    const wh=warehousesById[String(r.warehouse_id)]||{};
    const recUser=usersById[String(r.received_by)]||{};
    const chkUser=usersById[String(r.checked_by)]||{};
    const rItems=itemsByReceiptId[String(r.receipt_id)]||[];
    let userNote='';
    try {
      const parsed=JSON.parse(r.notes||'{}');
      userNote=parsed&&parsed.user_note!=null?String(parsed.user_note):String(r.notes||'');
    } catch(e) { userNote=String(r.notes||''); }
    return {
      receiptId:r.receipt_id,receiptCode:r.receipt_code,
      warehouseId:r.warehouse_id,warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
      sourceType:r.source_type,sourceReferenceId:r.source_reference_id||'',
      receiptStatus:r.receipt_status,receivedAt:r.received_at||'',createdAt:r.created_at||'',
      updatedAt:r.updated_at||'',
      receivedByName:recUser.full_name||recUser.username||'',
      checkedByName:chkUser.full_name||chkUser.username||'',
      notes:userNote,itemCount:rItems.length,
      totalReceived:rItems.reduce((s,it)=>s+Number(it.quantity_received||0),0),
      items:rItems.map(it=>{
        const pr=productsById[String(it.product_id)]||{};
        const un=unitsById[String(it.unit_id)]||{};
        return {
          receiptItemId:it.receipt_item_id,productId:it.product_id,
          sku:pr.sku||'',productName:pr.product_name||'',
          unitId:it.unit_id,unitCode:un.unit_code||'',unitName:un.unit_name||'',
          quantityExpected:Number(it.quantity_expected||0),
          quantityReceived:Number(it.quantity_received||0),
          quantityDamaged:Number(it.quantity_damaged||0),
          quantityRejected:Number(it.quantity_rejected||0),
          notes:it.notes||''
        };
      })
    };
  }):[];

  const adjustments=canManageOps?MN_DB.all('StockAdjustmentRequests').slice().sort((a,b)=>
    Date.parse(b.requested_at||0)-Date.parse(a.requested_at||0)
  ).slice(0,80).map(adj=>{
    const wh=warehousesById[String(adj.warehouse_id)]||{};
    const pr=productsById[String(adj.product_id)]||{};
    const un=unitsById[String(adj.unit_id)]||{};
    const reqBy=usersById[String(adj.requested_by)]||{};
    const revBy=usersById[String(adj.reviewed_by)]||{};
    return {
      adjustmentRequestId:adj.adjustment_request_id,adjustmentCode:adj.adjustment_code,
      warehouseId:adj.warehouse_id,warehouseName:wh.warehouse_name||wh.warehouse_code||'',
      productId:adj.product_id,sku:pr.sku||'',productName:pr.product_name||'',
      unitId:adj.unit_id,unitName:un.unit_name||un.unit_code||'',
      quantityChange:Number(adj.quantity_change||0),reason:adj.reason||'',
      requestStatus:adj.request_status,requestedBy:adj.requested_by||'',
      requestedByName:reqBy.full_name||reqBy.username||'',
      requestedAt:adj.requested_at||'',reviewedByName:revBy.full_name||revBy.username||'',
      reviewedAt:adj.reviewed_at||'',reviewNote:adj.review_note||''
    };
  }):[];

  const movements=canManageOps?MN_DB.all('StockMovements').slice().sort((a,b)=>
    Date.parse(b.movement_at||0)-Date.parse(a.movement_at||0)
  ).slice(0,80).map(m=>{
    const wh=warehousesById[String(m.warehouse_id)]||{};
    const pr=productsById[String(m.product_id)]||{};
    const actor=usersById[String(m.performed_by)]||{};
    return {
      movementId:m.movement_id,warehouseId:m.warehouse_id,
      warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
      productId:m.product_id,sku:pr.sku||'',productName:pr.product_name||'',
      movementType:m.movement_type,quantityChange:Number(m.quantity_change||0),
      quantityBefore:Number(m.quantity_before||0),quantityAfter:Number(m.quantity_after||0),
      referenceType:m.reference_type||'',referenceId:m.reference_id||'',
      movementAt:m.movement_at||'',performedByName:actor.full_name||actor.username||'',
      reason:m.reason||''
    };
  }):[];

  let reservations=[];
  if(canManageOps) {
    const orderItemsById={},ordersById={};
    MN_DB.all('SalesOrderItems').forEach(oi=>{orderItemsById[String(oi.order_item_id)]=oi;});
    MN_DB.all('SalesOrders').forEach(o=>{ordersById[String(o.sales_order_id)]=o;});
    MN_DB.all('Allocations').forEach(a=>{
      const ri=receiptItemById[String(a.receipt_item_id)]||{};
      const rc=ri.receipt_id?(receiptById[String(ri.receipt_id)]||{}):{};
      const wh=rc.warehouse_id?(warehousesById[String(rc.warehouse_id)]||{}):{};
      const oi=orderItemsById[String(a.order_item_id)]||{};
      const o=oi.sales_order_id?(ordersById[String(oi.sales_order_id)]||{}):{};
      const pr=ri.product_id?(productsById[String(ri.product_id)]||{}):{};
      const tot=Number(a.quantity_allocated||0),ful=Number(a.quantity_fulfilled||0),rel=Number(a.quantity_released||0);
      reservations.push({
        type:'ALLOCATION',id:a.allocation_id,status:a.allocation_status,
        warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
        receiptCode:rc.receipt_code||'',orderId:o.sales_order_id||'',orderCode:o.order_code||'',
        sku:pr.sku||oi.sku_snapshot||'',productName:pr.product_name||oi.product_name_snapshot||'',
        quantityTotal:tot,quantityFulfilled:ful,quantityReleased:rel,
        remaining:Math.max(0,tot-ful-rel),timestamp:a.allocated_at||'',notes:a.notes||''
      });
    });
    MN_DB.all('StockReservations').forEach(sr=>{
      if(allocResIds.has(String(sr.stock_reservation_id))) return;
      const wh=warehousesById[String(sr.warehouse_id)]||{};
      const oi=orderItemsById[String(sr.order_item_id)]||{};
      const o=oi.sales_order_id?(ordersById[String(oi.sales_order_id)]||{}):{};
      const pr=productsById[String(sr.product_id)]||{};
      const tot=Number(sr.quantity_reserved||0),ful=Number(sr.quantity_fulfilled||0),rel=Number(sr.quantity_released||0);
      reservations.push({
        type:'STOCK_RESERVATION',id:sr.stock_reservation_id,status:sr.reservation_status,
        warehouseCode:wh.warehouse_code||'',warehouseName:wh.warehouse_name||'',
        receiptCode:'',orderId:o.sales_order_id||'',orderCode:o.order_code||'',
        sku:pr.sku||oi.sku_snapshot||'',productName:pr.product_name||oi.product_name_snapshot||'',
        quantityTotal:tot,quantityFulfilled:ful,quantityReleased:rel,
        remaining:Math.max(0,tot-ful-rel),timestamp:sr.reserved_at||'',notes:''
      });
    });
    MN_DB.all('InboundReservations').forEach(ir=>{
      const oi=orderItemsById[String(ir.order_item_id)]||{};
      const o=oi.sales_order_id?(ordersById[String(oi.sales_order_id)]||{}):{};
      const pr=oi.product_id?(productsById[String(oi.product_id)]||{}):{};
      const tot=Number(ir.quantity_committed||0),ful=Number(ir.quantity_received_linked||0);
      reservations.push({
        type:'INBOUND',id:ir.inbound_reservation_id,status:ir.reservation_status,
        warehouseCode:'INBOUND',warehouseName:'KV:' + String(ir.kv_item_id||'').slice(0,12),
        receiptCode:'',orderId:o.sales_order_id||'',orderCode:o.order_code||'',
        sku:pr.sku||oi.sku_snapshot||'',productName:pr.product_name||oi.product_name_snapshot||'',
        quantityTotal:tot,quantityFulfilled:ful,quantityReleased:0,
        remaining:Math.max(0,tot-ful),timestamp:ir.created_at||'',notes:ir.reason||''
      });
    });
    reservations.sort((a,b)=>Date.parse(b.timestamp||0)-Date.parse(a.timestamp||0));
    reservations=reservations.slice(0,120);
  }

  let kvSourceItems=[],openOrderItems=[];
  if(canManageOps) {
    const kvOrdersById={};
    MN_DB.all('KVSourceOrders').forEach(ko=>{kvOrdersById[String(ko.kv_order_id)]=ko;});
    const inbByKvItem={},inbByOrderItem={},allocByOrderItem={};
    MN_DB.all('InboundReservations').forEach(ir=>{
      if(['RELEASED','CANCELLED'].includes(String(ir.reservation_status))) return;
      const comm=Number(ir.quantity_committed||0),rcv=Number(ir.quantity_received_linked||0);
      inbByKvItem[String(ir.kv_item_id)]=(inbByKvItem[String(ir.kv_item_id)]||0)+comm;
      if(['ACTIVE','PARTIAL'].includes(String(ir.reservation_status))) {
        inbByOrderItem[String(ir.order_item_id)]=(inbByOrderItem[String(ir.order_item_id)]||0)+Math.max(0,comm-rcv);
      }
    });
    MN_DB.all('Allocations').forEach(a=>{
      const rem=Math.max(0,Number(a.quantity_allocated||0)-Number(a.quantity_fulfilled||0)-Number(a.quantity_released||0));
      allocByOrderItem[String(a.order_item_id)]=(allocByOrderItem[String(a.order_item_id)]||0)+rem;
    });
    const kvOrdMap={},oiOrdMap={};
    MN_DB.all('SalesOrders').forEach(o=>{oiOrdMap[String(o.sales_order_id)]=o;});
    MN_DB.all('KVSourceItems').forEach(ki=>{
      const ko=kvOrdersById[String(ki.kv_order_id)]||{};
      if(String(ko.source_scope_code)!=='MN_PPTANSAIGON') return;
      const available=Math.max(0,Number(ki.source_quantity||0)-(inbByKvItem[String(ki.kv_item_id)]||0));
      if(available<=0) return;
      kvOrdMap[String(ki.kv_item_id)]={
        kvItemId:ki.kv_item_id,kvOrderId:ki.kv_order_id,
        sourceOrderCode:ko.source_order_code||ko.source_order_id||'',
        sourceCustomerName:ko.source_customer_name||'',
        sourceSku:ki.source_sku||'',sourceProductName:ki.source_product_name||'',
        sourceUnit:ki.source_unit||'',sourceQuantity:Number(ki.source_quantity||0),
        availableQty:available
      };
    });
    kvSourceItems=Object.values(kvOrdMap).slice(0,150);
    MN_DB.all('SalesOrderItems').forEach(oi=>{
      const o=oiOrdMap[String(oi.sales_order_id)]||{};
      if(!['CONFIRMED','WAITING_INBOUND','PARTIALLY_ALLOCATED','ALLOCATED'].includes(String(o.fulfillment_status))) return;
      const pr=productsById[String(oi.product_id)]||{};
      const target=Math.max(0,Number(oi.quantity_confirmed||0)-Number(oi.quantity_delivered||0)-Number(oi.quantity_returned||0));
      const committed=(allocByOrderItem[String(oi.order_item_id)]||0)+(inbByOrderItem[String(oi.order_item_id)]||0);
      const remainingToCommit=Math.max(0,target-committed);
      if(remainingToCommit<=0) return;
      openOrderItems.push({
        orderItemId:oi.order_item_id,orderId:oi.sales_order_id,
        orderCode:o.order_code||oi.sales_order_id,
        productId:oi.product_id,sku:pr.sku||oi.sku_snapshot||'',
        productName:pr.product_name||oi.product_name_snapshot||'',
        unitCode:oi.unit_snapshot||'',quantityConfirmed:Number(oi.quantity_confirmed||0),
        remainingToCommit:remainingToCommit
      });
    });
    openOrderItems=openOrderItems.slice(0,150);
  }

  return {success:true,warehouses,balances,productTotals,receipts,adjustments,movements,reservations,kvSourceItems,openOrderItems};
}

/* ================= SOURCE: gas/db/services/24_DeliveryService.gs ================= */

/**
 * MN_PPTANSAIGON – Delivery, shipment, proof and assigned-driver GPS service.
 * Backend 2 only. No Backend 1 dependencies.
 * Shipment quantities are bounded by confirmed order quantities and existing
 * active shipment loads. Google Sheets writes are recoverable, not ACID.
 */

function mnDeliveryRequire_(principal, permission) {
  mnAuthzRequirePermission_(principal, permission);
  return principal;
}

function mnDeliveryActive_(row) {
  return !!row && String(row.status) === 'ACTIVE';
}

function mnDeliveryQty_(value, label, allowZero) {
  const n = Number(value);
  mnAssert_(Number.isFinite(n) && n >= (allowZero ? 0 : Number.EPSILON),
    label + ' không hợp lệ.');
  return n;
}


function mnDeliveryAppendEvent_(eventId,shipmentId,shipmentItemId,eventType,payload,actorId,reason,oldValue,newValue) {
  const existing=MN_DB.byId('ShipmentEvents',eventId);
  if(existing){
    mnAssert_(String(existing.shipment_id)===String(shipmentId) &&
      String(existing.shipment_item_id||'')===String(shipmentItemId||'') &&
      String(existing.event_type)===String(eventType),
      'ShipmentEvent ID đã tồn tại nhưng định danh không khớp.');
    return existing;
  }
  return MN_DB.insertUnlocked_('ShipmentEvents',{
    shipment_event_id:String(eventId),shipment_id:String(shipmentId),
    shipment_item_id:shipmentItemId||'',event_type:String(eventType),
    old_value_json:oldValue?JSON.stringify(oldValue):'',
    new_value_json:newValue?JSON.stringify(newValue):'',
    event_payload_json:JSON.stringify(payload||{}),event_at:mnNow_(),
    event_by:actorId||'',reason:String(reason||'')
  },actorId||null).data;
}

function mnDeliveryAppendOrderEvent_(orderId,eventId,eventType,oldValue,newValue,actorId,reason) {
  const existing=MN_DB.byId('SalesOrderEvents',eventId);
  if(existing){
    mnAssert_(String(existing.sales_order_id)===String(orderId) &&
      String(existing.event_type)===String(eventType),
      'SalesOrderEvent ID đã tồn tại nhưng định danh không khớp.');
    return existing;
  }
  return MN_DB.insertUnlocked_('SalesOrderEvents',{
    order_event_id:String(eventId),sales_order_id:String(orderId),
    event_type:String(eventType),old_value_json:JSON.stringify(oldValue||{}),
    new_value_json:JSON.stringify(newValue||{}),event_at:mnNow_(),
    event_by:actorId||'',reason:String(reason||'')
  },actorId||null).data;
}

function mnDeliveryDriver_(userId) {
  const user = MN_DB.byId('Users', userId);
  mnAssert_(user && String(user.status) === 'ACTIVE' &&
    ['STAFF','ADMIN'].includes(String(user.user_type)),
    'Tài khoản tài xế không hoạt động.');
  const roleIds = MN_DB.all('UserRoles').filter(row =>
    String(row.user_id) === String(userId) && String(row.status) === 'ACTIVE' && !row.revoked_at
  ).map(row => String(row.role_id));
  const allowed = MN_DB.all('Roles').some(row =>
    roleIds.includes(String(row.role_id)) && String(row.role_code) === 'DRIVER' &&
    String(row.status) === 'ACTIVE'
  );
  mnAssert_(allowed, 'Người được phân công phải có vai trò DRIVER.');
  return user;
}

function mnDeliveryCreateVehicle_(input, principal) {
  mnDeliveryRequire_(principal, 'WAREHOUSE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),
    'Chỉ Admin được quản lý phương tiện.');
  input = input || {};
  const capacity = Number(input.payload_capacity_kg);
  mnAssert_(Number.isFinite(capacity) && capacity > 0, 'Tải trọng xe phải lớn hơn 0.');
  const volume = input.volume_capacity_m3 === '' || input.volume_capacity_m3 == null
    ? '' : Number(input.volume_capacity_m3);
  if (volume !== '') mnAssert_(Number.isFinite(volume) && volume > 0,'Thể tích xe không hợp lệ.');
  return MN_DB.insert('Vehicles',{
    vehicle_id:mnId_(),vehicle_code:mnCatalogText_(input.vehicle_code,'mã xe').toUpperCase(),
    license_plate:String(input.license_plate||'').trim(),
    vehicle_type:mnCatalogText_(input.vehicle_type,'loại xe').toUpperCase(),
    payload_capacity_kg:capacity,volume_capacity_m3:volume,
    status:'ACTIVE',notes:String(input.notes||''),
    created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId);
}

/**
 * Plan a shipment. One order line may only be loaded up to its confirmed,
 * not-yet-delivered quantity minus quantities already loaded on active trips.
 * This service does not silently consume or create stock reservations.
 */
function mnDeliveryPlanShipment_(input, principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.PLAN');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN') ||
    mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được lập chuyến.');
  input=input||{};
  mnAssert_(Array.isArray(input.items) && input.items.length>0 && input.items.length<=100,
    'Chuyến giao phải có từ 1 đến 100 dòng hàng.');
  const warehouse=MN_DB.byId('Warehouses',mnCatalogText_(input.warehouse_id,'kho'));
  const vehicle=MN_DB.byId('Vehicles',mnCatalogText_(input.vehicle_id,'phương tiện'));
  const driver=mnDeliveryDriver_(mnCatalogText_(input.driver_user_id,'tài xế'));
  mnAssert_(warehouse && String(warehouse.status)==='ACTIVE','Kho không hoạt động.');
  mnAssert_(mnDeliveryActive_(vehicle),'Phương tiện không hoạt động.');
  const idempotencyKey=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(idempotencyKey.length>=8&&idempotencyKey.length<=128,
    'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const route = input.route_json ? mnCatalogJson_(input.route_json,'Lộ trình') : '';
  const requestPayload={warehouse_id:String(input.warehouse_id),vehicle_id:String(input.vehicle_id),
    driver_user_id:String(input.driver_user_id),route_json:route,planned_departure_at:String(input.planned_departure_at||''),
    planned_return_at:String(input.planned_return_at||''),items:input.items.map(row=>({
      order_item_id:String(row.order_item_id),quantity_loaded:Number(row.quantity_loaded),notes:String(row.notes||'')
    }))};
  const requestHash=mnOrderHash_(requestPayload);
  const shipmentId='SHP-'+mnOrderHash_(idempotencyKey).slice(0,28).toUpperCase();
  const shipmentCode='SHP-'+mnOrderHash_(idempotencyKey).slice(0,12).toUpperCase();
  const existingAtStart=MN_DB.byId('Shipments',shipmentId);
  if(existingAtStart && String(existingAtStart.shipment_status)!=='PLANNED'){
    let saved={};try{saved=JSON.parse(existingAtStart.route_json||'{}');}catch(e){}
    mnAssert_(saved.request_hash===requestHash,'Idempotency key chuyến giao đã được dùng cho yêu cầu khác.');
    const oldItems=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===shipmentId);
    mnAssert_(oldItems.length===requestPayload.items.length && requestPayload.items.every(row=>
      oldItems.some(item=>String(item.order_item_id)===String(row.order_item_id) &&
        Number(item.quantity_loaded)===Number(row.quantity_loaded))),
      'Chuyến đã rời PLANNED nhưng chi tiết không khớp; cần đối soát.');
    return {success:true,recovered:true,shipmentId:existingAtStart.shipment_id,
      shipmentCode:existingAtStart.shipment_code,itemCount:oldItems.length,
      totalWeightKg:existingAtStart.total_weight_kg,status:existingAtStart.shipment_status};
  }
  const seen=new Set();
  const prepared=[];
  let totalWeight=0,totalVolume=0,hasVolume=true;
  input.items.forEach((raw,index)=>{
    const orderItem=MN_DB.byId('SalesOrderItems',mnCatalogText_(raw.order_item_id,'dòng đơn '+(index+1)));
    mnAssert_(orderItem,'Không tìm thấy dòng đơn hàng.');
    const order=MN_DB.byId('SalesOrders',orderItem.sales_order_id);
    mnAssert_(order && ['CONFIRMED','ALLOCATED','PARTIALLY_ALLOCATED','PARTIALLY_DELIVERED','IN_TRANSIT','DELIVERY_EXCEPTION'].includes(String(order.fulfillment_status)),
      'Chỉ lập chuyến từ đơn đã xác nhận và chưa hoàn tất.');
    mnAuthzRequireOrderScope_(principal,order.sales_order_id);
    const id=String(orderItem.order_item_id);
    mnAssert_(!seen.has(id),'Một dòng đơn không được lặp trong cùng chuyến.');
    seen.add(id);
    const quantity=mnDeliveryQty_(raw.quantity_loaded,'Số lượng xếp',false);
    const remaining=Number(orderItem.quantity_confirmed)-Number(orderItem.quantity_delivered||0)-
      Number(orderItem.quantity_returned||0);
    const alreadyLoaded=MN_DB.all('ShipmentItems').filter(row =>
      String(row.order_item_id)===id && String(row.shipment_id)!==shipmentId &&
      ['PLANNED','LOADED','IN_TRANSIT','PARTIAL','FAILED'].includes(String(
        (MN_DB.byId('Shipments',row.shipment_id)||{}).shipment_status
      ))
    ).reduce((sum,row)=>sum+Math.max(0,Number(row.quantity_loaded||0)-
      Number(row.quantity_delivered||0)-Number(row.quantity_returned||0)),0);
    mnAssert_(quantity<=remaining-alreadyLoaded,
      'Số lượng xếp vượt số lượng còn phải giao của dòng '+id+'.');
    let allocatedAtWarehouse=0;
    MN_DB.all('Allocations').filter(row=>String(row.order_item_id)===id).forEach(allocation=>{
      const receiptItem=MN_DB.byId('StockReceiptItems',allocation.receipt_item_id);
      const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
      if(receipt&&String(receipt.warehouse_id)===String(warehouse.warehouse_id)){
        allocatedAtWarehouse+=Math.max(0,Number(allocation.quantity_allocated)-
          Number(allocation.quantity_fulfilled||0)-Number(allocation.quantity_released||0));
      }
    });
    const plannedAtWarehouse=MN_DB.all('ShipmentItems').filter(row=>
      String(row.order_item_id)===id && String(row.shipment_id)!==shipmentId &&
      ['PLANNED'].includes(String((MN_DB.byId('Shipments',row.shipment_id)||{}).shipment_status)) &&
      String((MN_DB.byId('Shipments',row.shipment_id)||{}).warehouse_id)===String(warehouse.warehouse_id)
    ).reduce((sum,row)=>sum+Number(row.quantity_loaded||0),0);
    mnAssert_(quantity<=allocatedAtWarehouse-plannedAtWarehouse,
      'Số lượng xếp vượt hàng đã phân bổ thực tế tại kho '+String(warehouse.warehouse_code)+'.');
    const product=orderItem.product_id?MN_DB.byId('Products',orderItem.product_id):null;
    mnAssert_(product && product.weight_gram!=='' && product.weight_gram!=null &&
      Number.isFinite(Number(product.weight_gram)) && Number(product.weight_gram)>0,
      'Thiếu khối lượng chuẩn của sản phẩm '+String(orderItem.sku_snapshot)+'; không thể xác nhận tải trọng chuyến.');
    const weight=Number(product.weight_gram)*quantity/1000;
    totalWeight+=weight;
    if(product.volume_ml===''||product.volume_ml==null||product.volume_ml===undefined)hasVolume=false;
    else {
      mnAssert_(Number.isFinite(Number(product.volume_ml))&&Number(product.volume_ml)>0,
        'Thể tích sản phẩm không hợp lệ: '+String(product.sku));
      totalVolume+=Number(product.volume_ml)*quantity/1000000;
    }
    prepared.push({
      shipment_item_id:shipmentId+'-I'+String(index+1).padStart(3,'0'),
      shipment_id:shipmentId,sales_order_id:order.sales_order_id,
      order_item_id:id,quantity_loaded:quantity,quantity_delivered:0,
      quantity_failed:0,quantity_returned:0,delivery_status:'LOADED',notes:String(raw.notes||'')
    });
  });
  mnAssert_(totalWeight<=Number(vehicle.payload_capacity_kg),
    'Tổng khối lượng vượt tải trọng phương tiện.');
  if(vehicle.volume_capacity_m3!==''&&vehicle.volume_capacity_m3!=null){
    mnAssert_(hasVolume,'Xe có giới hạn thể tích nhưng sản phẩm còn thiếu volume_ml.');
    mnAssert_(totalVolume<=Number(vehicle.volume_capacity_m3),
      'Tổng thể tích hàng vượt sức chứa phương tiện.');
  }
  return MN_DB.withLock(()=>{
    const existingShipment=MN_DB.byId('Shipments',shipmentId);
    if(existingShipment) {
      let savedMeta={};
      try { savedMeta=JSON.parse(String(existingShipment.route_json||'{}')); } catch(e) {}
      mnAssert_(savedMeta.request_hash===requestHash,
        'Idempotency key chuyến giao đã được dùng cho yêu cầu khác.');
      const savedItems=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===shipmentId);
      if(String(existingShipment.shipment_status)!=='PLANNED'){
        mnAssert_(savedItems.length===prepared.length &&
          prepared.every(row=>savedItems.some(item=>
            String(item.order_item_id)===String(row.order_item_id) &&
            Number(item.quantity_loaded)===Number(row.quantity_loaded))),
          'Chuyến đã rời PLANNED nhưng chi tiết không khớp; cần đối soát, không tự bổ sung.');
        return {success:true,recovered:true,shipmentId:existingShipment.shipment_id,
          shipmentCode:existingShipment.shipment_code,itemCount:savedItems.length,
          totalWeightKg:existingShipment.total_weight_kg,status:existingShipment.shipment_status};
      }
      prepared.forEach(row=>{
        const old=savedItems.find(item=>String(item.order_item_id)===String(row.order_item_id));
        if(old) mnAssert_(Number(old.quantity_loaded)===Number(row.quantity_loaded),
          'Dòng chuyến hiện có không khớp payload; dừng phục hồi.');
        else MN_DB.insertUnlocked_('ShipmentItems',row,principal.userId);
      });
      mnAssert_(MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===shipmentId).length===prepared.length,
        'Số dòng chuyến đã lưu không khớp payload.');
      mnDeliveryAppendEvent_(shipmentId+':CREATED',shipmentId,'','CREATED',
        {request_hash:requestHash,shipment_code:shipmentCode,item_count:prepared.length,
          driver_user_id:driver.user_id,vehicle_id:vehicle.vehicle_id},
        principal.userId,'Recover planned shipment');
      const orderIds=new Set(prepared.map(row=>row.sales_order_id));
      orderIds.forEach(orderId=>{
        const order=MN_DB.byId('SalesOrders',orderId);
        const oldStatus=order.delivery_status;
        if(oldStatus!=='PLANNED'){
          MN_DB.updateUnlocked_('SalesOrders',orderId,{delivery_status:'PLANNED',
            updated_at:mnNow_(),updated_by:principal.userId},
            principal.userId,'Recover planned shipment '+shipmentCode);
        }
        mnDeliveryAppendOrderEvent_(orderId,orderId+':SHIPMENT_PLANNED:'+shipmentId,
          'SHIPMENT_PLANNED',{delivery_status:oldStatus},
          {delivery_status:'PLANNED',shipment_id:shipmentId},principal.userId,'Lập chuyến giao');
      });
      return {success:true,recovered:true,shipmentId,shipmentCode,
        itemCount:prepared.length,totalWeightKg:totalWeight,status:existingShipment.shipment_status};
    }
    const activeTrips=MN_DB.all('Shipments').filter(row=>
      (String(row.shipment_status)==='PLANNED' ||
        (['IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status)))) &&
      (String(row.driver_user_id)===String(driver.user_id)||String(row.vehicle_id)===String(vehicle.vehicle_id))
    );
    mnAssert_(!activeTrips.length,'Tài xế hoặc phương tiện đang có chuyến chưa hoàn tất.');
    prepared.forEach(row=>{
      const orderItem=MN_DB.byId('SalesOrderItems',row.order_item_id);
      const remaining=Number(orderItem.quantity_confirmed)-Number(orderItem.quantity_delivered||0)-Number(orderItem.quantity_returned||0);
      const alreadyLoaded=MN_DB.all('ShipmentItems').filter(item=>String(item.order_item_id)===String(row.order_item_id))
        .reduce((sum,item)=>{
          const trip=MN_DB.byId('Shipments',item.shipment_id);
          return sum+(['PLANNED','IN_TRANSIT','PARTIAL'].includes(String(trip&&trip.shipment_status))?Number(item.quantity_loaded):0);
        },0);
      mnAssert_(Number(row.quantity_loaded)<=remaining-alreadyLoaded,
        'Số lượng xếp vượt phần còn lại do có chuyến khác vừa được lập.');
    });
    const shipment=MN_DB.insertUnlocked_('Shipments',{
      shipment_id:shipmentId,shipment_code:shipmentCode,
      warehouse_id:warehouse.warehouse_id,vehicle_id:vehicle.vehicle_id,
      driver_user_id:driver.user_id,
      planned_departure_at:input.planned_departure_at||'',
      actual_departure_at:'',planned_return_at:input.planned_return_at||'',
      actual_return_at:'',total_weight_kg:totalWeight,
      route_json:JSON.stringify({request_hash:requestHash,route:route?JSON.parse(route):null}),shipment_status:'PLANNED',
      gps_share_started_at:'',gps_share_ended_at:'',created_by:principal.userId
    },principal.userId).data;
    if (prepared.length) {
      MN_DB.batchInsertUnlocked_('ShipmentItems',prepared,principal.userId);
    }
    mnDeliveryAppendEvent_(shipmentId+':CREATED',shipmentId,'','CREATED',
      {request_hash:requestHash,shipment_code:shipmentCode,item_count:prepared.length,
        driver_user_id:driver.user_id,vehicle_id:vehicle.vehicle_id},
      principal.userId,'Create shipment');
    const orders=new Set(prepared.map(row=>row.sales_order_id));
    orders.forEach(orderId=>{
      const order=MN_DB.byId('SalesOrders',orderId);
      const oldStatus=order.delivery_status;
      MN_DB.updateUnlocked_('SalesOrders',orderId,{
        delivery_status:'PLANNED',updated_at:mnNow_(),updated_by:principal.userId
      },principal.userId,'Shipment planned '+shipmentCode);
      mnDeliveryAppendOrderEvent_(orderId,orderId+':SHIPMENT_PLANNED:'+shipmentId,
        'SHIPMENT_PLANNED',{delivery_status:oldStatus},
        {delivery_status:'PLANNED',shipment_id:shipmentId},principal.userId,'Lập chuyến giao');
    });
    return {success:true,shipmentId:shipment.shipment_id,shipmentCode,
      itemCount:prepared.length,totalWeightKg:totalWeight,status:shipment.shipment_status};
  });
}

function mnDeliveryDispatchShipment_(shipmentId, principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.DISPATCH');
  mnAuthzRequireShipmentScope_(principal,shipmentId);
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN') ||
    mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được xuất chuyến.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAssert_(shipment,'Không tìm thấy chuyến giao.');
    if (shipment.shipment_status==='IN_TRANSIT') {
      const existingItems=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
      existingItems.forEach(item=>{
        if(['PLANNED','LOADED'].includes(String(item.delivery_status)))
          MN_DB.updateUnlocked_('ShipmentItems',item.shipment_item_id,{delivery_status:'IN_TRANSIT'},
            principal.userId,'Repair dispatched shipment item status');
      });
      mnDeliveryAppendEvent_(String(shipmentId)+':DISPATCHED',shipmentId,'',
        'DISPATCHED',{status:'IN_TRANSIT',item_count:existingItems.length},
        principal.userId,'Repair dispatch event');
      new Set(existingItems.map(row=>String(row.sales_order_id))).forEach(orderId=>{
        const order=MN_DB.byId('SalesOrders',orderId);
        if(order && ['PLANNED','NOT_SCHEDULED'].includes(String(order.delivery_status))){
          const old={delivery_status:order.delivery_status,fulfillment_status:order.fulfillment_status};
          MN_DB.updateUnlocked_('SalesOrders',orderId,{delivery_status:'IN_TRANSIT',
            fulfillment_status:'IN_TRANSIT',updated_at:mnNow_(),updated_by:principal.userId},
            principal.userId,'Repair dispatched order status');
          mnDeliveryAppendOrderEvent_(orderId,orderId+':SHIPMENT_DISPATCHED:'+shipmentId,
            'SHIPMENT_DISPATCHED',old,{delivery_status:'IN_TRANSIT',fulfillment_status:'IN_TRANSIT',shipment_id:shipmentId},
            principal.userId,'Repair dispatch order event');
        }
      });
      return {success:true,unchanged:true,shipmentId,status:'IN_TRANSIT'};
    }
    mnAssert_(shipment.shipment_status==='PLANNED','Chuyến không ở trạng thái PLANNED.');
    mnDeliveryDriver_(shipment.driver_user_id);
    mnAssert_(mnDeliveryActive_(MN_DB.byId('Vehicles',shipment.vehicle_id)),
      'Phương tiện không còn hoạt động.');
    mnAssert_(Number(shipment.total_weight_kg)<=Number((MN_DB.byId('Vehicles',shipment.vehicle_id)||{}).payload_capacity_kg),
      'Tải trọng phương tiện hiện tại không còn đáp ứng chuyến.');
    const items=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
    mnAssert_(items.length>0,'Chuyến chưa có hàng.');
    // Issue allocated physical stock before the truck departs. The inventory
    // helper is idempotent and repairs partial movement/allocation writes.
    items.forEach(item=>{
      mnInventoryIssueShipmentItemUnlocked_(shipment,item,principal.userId);
      if(String(item.delivery_status)!=='IN_TRANSIT')
        MN_DB.updateUnlocked_('ShipmentItems',item.shipment_item_id,{delivery_status:'IN_TRANSIT'},
          principal.userId,'Dispatch shipment item');
    });
    const now=mnNow_();
    MN_DB.updateUnlocked_('Shipments',shipmentId,{
      shipment_status:'IN_TRANSIT',actual_departure_at:shipment.actual_departure_at||now,
      gps_share_started_at:'',gps_share_ended_at:''
    },principal.userId,'Dispatch shipment');
    mnDeliveryAppendEvent_(String(shipmentId)+':DISPATCHED',shipmentId,'',
      'DISPATCHED',{status:'IN_TRANSIT',item_count:items.length},
      principal.userId,'Xuất kho và khởi hành chuyến giao');
    new Set(items.map(row=>String(row.sales_order_id))).forEach(orderId=>{
      const order=MN_DB.byId('SalesOrders',orderId);
      const old={delivery_status:order.delivery_status,fulfillment_status:order.fulfillment_status};
      MN_DB.updateUnlocked_('SalesOrders',orderId,{
        delivery_status:'IN_TRANSIT',fulfillment_status:'IN_TRANSIT',
        updated_at:now,updated_by:principal.userId
      },principal.userId,'Shipment departed');
      mnDeliveryAppendOrderEvent_(orderId,orderId+':SHIPMENT_DISPATCHED:'+shipmentId,
        'SHIPMENT_DISPATCHED',old,
        {delivery_status:'IN_TRANSIT',fulfillment_status:'IN_TRANSIT',shipment_id:shipmentId},
        principal.userId,'Xuất kho và khởi hành chuyến giao');
    });
    return {success:true,shipmentId,status:'IN_TRANSIT',itemCount:items.length,departureAt:now};
  });
}

/** Driver can update only their assigned shipment item and never beyond loaded qty. */
function mnDeliveryUpdateItem_(shipmentItemId, input, principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.UPDATE_DELIVERY');
  input=input||{};
  const item=MN_DB.byId('ShipmentItems',shipmentItemId);
  mnAssert_(item,'Không tìm thấy dòng chuyến giao.');
  const shipment=MN_DB.byId('Shipments',item.shipment_id);
  mnAssert_(shipment,'Không tìm thấy chuyến giao.');
  mnAuthzRequireShipmentScope_(principal,shipment.shipment_id);
  if (mnAuthzHasRole_(principal,'DRIVER'))
    mnAssert_(String(shipment.driver_user_id)===String(principal.userId),
      'Tài xế chỉ được cập nhật chuyến được phân công.');
  mnAssert_(['IN_TRANSIT','PARTIAL','FAILED','DELIVERED','RETURNED'].includes(String(shipment.shipment_status)),
    'Chuyến chưa khởi hành hoặc đã hủy.');
  const delivered=mnDeliveryQty_(input.quantity_delivered,'Số lượng giao thành công',true);
  const failed=mnDeliveryQty_(input.quantity_failed,'Số lượng giao thất bại',true);
  const returned=mnDeliveryQty_(input.quantity_returned,'Số lượng trả về',true);
  mnAssert_(delivered+failed<=Number(item.quantity_loaded),
    'Giao thành công và thất bại vượt số lượng đã xếp.');
  mnAssert_(returned<=failed,'Số lượng trả về kho không được vượt số lượng giao thất bại.');
  const note=String(input.notes||'');
  const outcomeHash=mnOrderHash_({
    shipment_item_id:shipmentItemId,quantity_delivered:delivered,
    quantity_failed:failed,quantity_returned:returned,notes:note
  });
  return MN_DB.withLock(()=>{
    const currentShipment=MN_DB.byId('Shipments',shipment.shipment_id);
    mnAssert_(currentShipment,'Không tìm thấy chuyến giao.');
    const currentEvent=MN_DB.byId('ShipmentEvents',String(shipmentItemId)+':OUTCOME:'+outcomeHash);
    mnAuthzRequireShipmentScope_(principal,shipment.shipment_id);
    if(mnAuthzHasRole_(principal,'DRIVER'))
      mnAssert_(String(currentShipment.driver_user_id)===String(principal.userId),
        'Tài xế không còn được phân công cho chuyến này.');
    mnAssert_((['IN_TRANSIT','PARTIAL','FAILED'].includes(String(currentShipment.shipment_status))) || !!currentEvent,
      'Chuyến đã đóng; không thể ghi kết quả mới.');
    const current=MN_DB.byId('ShipmentItems',shipmentItemId);
    mnAssert_(Number(current.quantity_delivered||0)<=delivered &&
      Number(current.quantity_failed||0)<=failed &&
      Number(current.quantity_returned||0)<=returned,
      'Không cho phép giảm số lượng giao/thất bại/trả đã ghi nhận; cần quy trình điều chỉnh riêng.');
    const returnDelta=returned-Number(current.quantity_returned||0);
    mnDeliveryAppendEvent_(String(shipmentItemId)+':OUTCOME:'+outcomeHash,
      shipment.shipment_id,shipmentItemId,'DELIVERY_OUTCOME',{
        quantity_delivered:delivered,quantity_failed:failed,
        quantity_returned:returned,notes:note
      },principal.userId,'Cập nhật kết quả giao hàng');
    if(returnDelta>0) mnInventoryReturnShipmentItemUnlocked_(shipment,current,returnDelta,
      mnOrderHash_({shipment_item_id:shipmentItemId,returned_total:returned}),principal.userId);

    const itemStatus=delivered>=Number(item.quantity_loaded)?'DELIVERED':
      (delivered+failed>=Number(item.quantity_loaded)
        ?(returned>=failed?(delivered>0?'PARTIAL':'RETURNED'):'FAILED')
        :(delivered>0||failed>0?'PARTIAL':'IN_TRANSIT'));
    MN_DB.updateUnlocked_('ShipmentItems',shipmentItemId,{
      quantity_delivered:delivered,quantity_failed:failed,
      quantity_returned:returned,delivery_status:itemStatus,notes:note
    },principal.userId,'Update delivery result');

    const orderItem=MN_DB.byId('SalesOrderItems',item.order_item_id);
    const deliveredAcrossShipments=MN_DB.all('ShipmentItems').filter(row=>
      String(row.order_item_id)===String(orderItem.order_item_id)
    ).reduce((sum,row)=>sum+Number(row.quantity_delivered||0),0);
    mnAssert_(deliveredAcrossShipments<=Number(orderItem.quantity_confirmed),
      'Tổng giao thành công vượt số lượng xác nhận của đơn.');
    const lineStatus=deliveredAcrossShipments>=Number(orderItem.quantity_confirmed)
      ?'DELIVERED':(deliveredAcrossShipments>0?'PARTIAL':
        (failed>0?'DELIVERY_FAILED':'CONFIRMED'));
    if(Number(orderItem.quantity_delivered||0)!==deliveredAcrossShipments ||
      String(orderItem.line_status)!==lineStatus){
      MN_DB.updateUnlocked_('SalesOrderItems',orderItem.order_item_id,{
        quantity_delivered:deliveredAcrossShipments,line_status:lineStatus
      },principal.userId,'Aggregate delivered quantity across shipments');
    }

    const shipmentItems=MN_DB.all('ShipmentItems').filter(row=>
      String(row.shipment_id)===String(shipment.shipment_id));
    const allOutcomeComplete=shipmentItems.every(row=>
      Number(row.quantity_delivered)+Number(row.quantity_failed)>=Number(row.quantity_loaded));
    const allReturned=shipmentItems.every(row=>
      Number(row.quantity_returned)>=Number(row.quantity_failed));
    const allDelivered=shipmentItems.every(row=>
      Number(row.quantity_delivered)>=Number(row.quantity_loaded));
    const anyDone=shipmentItems.some(row=>
      Number(row.quantity_delivered)>0||Number(row.quantity_failed)>0);
    const nextShipmentStatus=allDelivered?'DELIVERED':
      (allOutcomeComplete?(allReturned?
        (shipmentItems.some(row=>Number(row.quantity_delivered)>0)?'PARTIAL':'RETURNED'):'FAILED')
        :(anyDone?'PARTIAL':'IN_TRANSIT'));
    const closeGps=allOutcomeComplete&&allReturned;
    const oldShipmentStatus=shipment.shipment_status;
    if(oldShipmentStatus!==nextShipmentStatus || (closeGps&&!shipment.gps_share_ended_at)){
      const now=mnNow_();
      MN_DB.updateUnlocked_('Shipments',shipment.shipment_id,{
        shipment_status:nextShipmentStatus,
        actual_return_at:closeGps?(shipment.actual_return_at||now):shipment.actual_return_at,
        gps_share_ended_at:closeGps?(shipment.gps_share_ended_at||now):shipment.gps_share_ended_at
      },principal.userId,'Refresh shipment status from delivery results');
      mnDeliveryAppendEvent_(String(shipment.shipment_id)+':STATUS:'+outcomeHash,
        shipment.shipment_id,'','STATUS_CHANGED',
        {old_status:oldShipmentStatus,new_status:nextShipmentStatus,gps_closed:closeGps},
        principal.userId,'Refresh shipment status',
        {shipment_status:oldShipmentStatus},{shipment_status:nextShipmentStatus});
    }

    const orderItems=MN_DB.all('SalesOrderItems').filter(row=>
      String(row.sales_order_id)===String(item.sales_order_id));
    const orderShipments=MN_DB.all('ShipmentItems').filter(row=>
      String(row.sales_order_id)===String(item.sales_order_id));
    const totalConfirmed=orderItems.reduce((sum,row)=>sum+Number(row.quantity_confirmed),0);
    const totalDelivered=orderItems.reduce((sum,row)=>sum+Number(row.quantity_delivered||0),0);
    const pendingFailure=orderShipments.some(row=>
      Number(row.quantity_failed)>Number(row.quantity_returned));
    const anyFailure=orderShipments.some(row=>Number(row.quantity_failed)>0);
    const activeShipmentItems=orderShipments.filter(row=>{
      const parent=MN_DB.byId('Shipments',row.shipment_id);
      return parent && ['PLANNED','IN_TRANSIT','PARTIAL','FAILED'].includes(String(parent.shipment_status)) &&
        Number(row.quantity_loaded)-Number(row.quantity_delivered||0)-Number(row.quantity_returned||0)>0;
    });
    let orderDeliveryStatus='NOT_SCHEDULED';
    if(totalConfirmed>0&&totalDelivered>=totalConfirmed)orderDeliveryStatus='DELIVERED';
    else if(totalDelivered>0)orderDeliveryStatus='PARTIAL';
    else if(pendingFailure)orderDeliveryStatus='FAILED';
    else if(activeShipmentItems.some(row=>['IN_TRANSIT','PARTIAL','FAILED'].includes(
      String((MN_DB.byId('Shipments',row.shipment_id)||{}).shipment_status))))orderDeliveryStatus='IN_TRANSIT';
    else if(activeShipmentItems.length)orderDeliveryStatus='PLANNED';
    else if(anyFailure)orderDeliveryStatus='FAILED';
    const order=MN_DB.byId('SalesOrders',item.sales_order_id);
    const oldOrder={delivery_status:order.delivery_status,fulfillment_status:order.fulfillment_status};
    let orderFulfillmentStatus=String(order.fulfillment_status||'');
    if(orderDeliveryStatus==='DELIVERED')orderFulfillmentStatus='DELIVERED';
    else if(pendingFailure)orderFulfillmentStatus='DELIVERY_EXCEPTION';
    else if(totalDelivered>0)orderFulfillmentStatus='PARTIALLY_DELIVERED';
    else if(orderDeliveryStatus==='FAILED'){
      // Set delivery_status first so Inventory recomputes against reopened stock
      // allocations after failed goods have been returned to the warehouse.
      if(String(order.delivery_status)!=='FAILED'){
        MN_DB.updateUnlocked_('SalesOrders',item.sales_order_id,{
          delivery_status:'FAILED',updated_at:mnNow_(),updated_by:principal.userId
        },principal.userId,'Mark delivery attempt failed');
      }
      orderFulfillmentStatus=mnInventoryRefreshOrderFulfillment_(item.sales_order_id,principal.userId);
    }
    if(oldOrder.delivery_status!==orderDeliveryStatus ||
      oldOrder.fulfillment_status!==orderFulfillmentStatus){
      const nextOrder={delivery_status:orderDeliveryStatus,fulfillment_status:orderFulfillmentStatus};
      MN_DB.updateUnlocked_('SalesOrders',item.sales_order_id,{
        delivery_status:orderDeliveryStatus,fulfillment_status:orderFulfillmentStatus,
        updated_at:mnNow_(),updated_by:principal.userId
      },principal.userId,'Refresh order delivery status');
      mnDeliveryAppendOrderEvent_(item.sales_order_id,
        item.sales_order_id+':DELIVERY_STATUS:'+outcomeHash,
        'DELIVERY_STATUS_CHANGED',oldOrder,nextOrder,principal.userId,
        'Refresh order delivery status from shipment result');
    }
    return {success:true,shipmentItemId:shipmentItemId,
      deliveryStatus:itemStatus,shipmentStatus:nextShipmentStatus,
      quantityDelivered:delivered,quantityFailed:failed,quantityReturned:returned,
      orderDeliveryStatus:orderDeliveryStatus};
  });
}

function mnDeliveryAddProof_(input, principal) {
  mnDeliveryRequire_(principal,'DELIVERY_PROOF.CREATE');
  input=input||{};
  const item=MN_DB.byId('ShipmentItems',mnCatalogText_(input.shipment_item_id,'dòng chuyến giao'));
  mnAssert_(item,'Không tìm thấy dòng chuyến giao.');
  const shipment=MN_DB.byId('Shipments',item.shipment_id);
  mnAuthzRequireShipmentScope_(principal,shipment.shipment_id);
  if(mnAuthzHasRole_(principal,'DRIVER'))
    mnAssert_(String(shipment.driver_user_id)===String(principal.userId),
      'Tài xế chỉ được tải bằng chứng cho chuyến được phân công.');
  mnAssert_(String(shipment.shipment_status)!=='CANCELLED','Không tạo bằng chứng cho chuyến đã hủy.');
  const type=mnCatalogText_(input.proof_type,'loại bằng chứng').toUpperCase();
  mnAssert_(['PHOTO','SIGNATURE','GPS','CASH_CONFIRMATION','CREDIT_ACKNOWLEDGEMENT'].includes(type),
    'Loại bằng chứng không hợp lệ.');
  const fileId=String(input.file_id||'');
  if(['PHOTO','SIGNATURE'].includes(type))mnAssert_(fileId,'Ảnh/chữ ký phải có file_id.');
  if(fileId)mnAssert_(MN_DB.byId('Files',fileId),'Không tìm thấy tệp bằng chứng.');
  const lat=input.latitude==null||input.latitude===''?'':Number(input.latitude);
  const lng=input.longitude==null||input.longitude===''?'':Number(input.longitude);
  if(lat!=='')mnAssert_(Number.isFinite(lat)&&lat>=-90&&lat<=90,'Latitude không hợp lệ.');
  if(lng!=='')mnAssert_(Number.isFinite(lng)&&lng>=-180&&lng<=180,'Longitude không hợp lệ.');
  mnAssert_((lat===''&&lng==='')||(lat!==''&&lng!==''),'Latitude/longitude phải đi cùng nhau.');
  if(type==='GPS')mnAssert_(lat!==''&&lng!=='','Bằng chứng GPS phải có tọa độ.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const payload={
    shipment_item_id:item.shipment_item_id,proof_type:type,file_id:fileId,
    latitude:lat,longitude:lng,
    customer_confirmed_by:String(input.customer_confirmed_by||''),
    note:String(input.note||'')
  };
  const proofId='PRF-'+mnOrderHash_({key_hash:mnOrderHash_(key),payload:payload})
    .slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const currentShipment=MN_DB.byId('Shipments',shipment.shipment_id);
    mnAssert_(String(currentShipment.shipment_status)!=='CANCELLED',
      'Không tạo bằng chứng cho chuyến đã hủy.');
    if(mnAuthzHasRole_(principal,'DRIVER'))
      mnAssert_(String(currentShipment.driver_user_id)===String(principal.userId),
        'Tài xế không còn được phân công cho chuyến này.');
    const existing=MN_DB.byId('DeliveryProofs',proofId);
    if(existing){
      mnAssert_(String(existing.shipment_item_id)===String(item.shipment_item_id) &&
        String(existing.proof_type)===type && String(existing.file_id||'')===fileId &&
        String(existing.note||'')===payload.note,
        'Proof idempotent đã tồn tại nhưng payload không khớp.');
      return {success:true,recovered:true,proofId:proofId};
    }
    MN_DB.insertUnlocked_('DeliveryProofs',{
      proof_id:proofId,shipment_item_id:item.shipment_item_id,proof_type:type,
      file_id:fileId,latitude:lat,longitude:lng,
      captured_at:mnNow_(),captured_by:principal.userId,
      customer_confirmed_by:payload.customer_confirmed_by,note:payload.note
    },principal.userId);
    mnDeliveryAppendEvent_(String(shipment.shipment_id)+':PROOF:'+proofId,
      shipment.shipment_id,item.shipment_item_id,'PROOF_CAPTURED',
      {proof_id:proofId,proof_type:type,file_id:fileId},
      principal.userId,'Capture delivery proof');
    return {success:true,proofId:proofId};
  });
}

function mnDeliveryRecordDriverLocation_(input, principal) {
  mnDeliveryRequire_(principal,'DRIVER_GPS.WRITE_ASSIGNED');
  mnAssert_(mnAuthzHasRole_(principal,'DRIVER'),'Chỉ tài xế được ghi nhận GPS.');
  input=input||{};
  const shipmentId=mnCatalogText_(input.shipment_id,'chuyến giao');
  const latitude=Number(input.latitude),longitude=Number(input.longitude);
  const accuracy=input.accuracy_m==null||input.accuracy_m===''?'':Number(input.accuracy_m);
  mnAssert_(Number.isFinite(latitude)&&latitude>=-90&&latitude<=90,'Latitude không hợp lệ.');
  mnAssert_(Number.isFinite(longitude)&&longitude>=-180&&longitude<=180,'Longitude không hợp lệ.');
  if(accuracy!=='')mnAssert_(Number.isFinite(accuracy)&&accuracy>=0,'Độ chính xác GPS không hợp lệ.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAssert_(shipment&&String(shipment.driver_user_id)===String(principal.userId),
      'Chỉ được ghi GPS cho chuyến được phân công.');
    mnAuthzRequireShipmentScope_(principal,shipmentId);
    mnAssert_(['IN_TRANSIT','PARTIAL','FAILED'].includes(String(shipment.shipment_status)) &&
      !!shipment.gps_share_started_at && !shipment.gps_share_ended_at,
      'GPS chỉ được ghi trong cửa sổ chia sẻ của chuyến đang hoạt động.');
    const previous=MN_DB.all('DriverLocationLogs').filter(row=>
      String(row.shipment_id)===String(shipmentId)&&String(row.driver_user_id)===String(principal.userId)
    ).sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at))[0];
    if(previous){
      const elapsed=Date.now()-Date.parse(previous.recorded_at);
      mnAssert_(Number.isFinite(elapsed)&&elapsed>=10000,'Vị trí vừa được ghi nhận; vui lòng đợi ít nhất 10 giây.');
    }
    const row=MN_DB.insertUnlocked_('DriverLocationLogs',{
      location_log_id:mnId_(),shipment_id:shipment.shipment_id,
      driver_user_id:principal.userId,latitude:latitude,longitude:longitude,
      accuracy_m:accuracy,recorded_at:mnNow_()
    },principal.userId).data;
    return {success:true,locationLogId:row.location_log_id,recordedAt:row.recorded_at};
  });
}

function mnDeliveryAssignDriver_(shipmentId,driverUserId,vehicleId,reason,principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.ASSIGN_DRIVER');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được phân công tài xế.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do phân công.');
  const driver=mnDeliveryDriver_(driverUserId);
  const vehicle=MN_DB.byId('Vehicles',vehicleId);
  mnAssert_(mnDeliveryActive_(vehicle),'Phương tiện không hoạt động.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    if(shipment&&String(shipment.shipment_status)==='CANCELLED')
      return {success:true,unchanged:true,shipmentId:shipmentId,status:'CANCELLED'};
    mnAssert_(shipment&&String(shipment.shipment_status)==='PLANNED',
      'Chỉ được đổi tài xế/phương tiện khi chuyến còn PLANNED.');
    mnAssert_(Number(shipment.total_weight_kg)<=Number(vehicle.payload_capacity_kg),
      'Phương tiện mới không đủ tải trọng.');
    const otherTrips=MN_DB.all('Shipments').filter(row=>
      String(row.shipment_id)!==String(shipmentId) &&
      (String(row.shipment_status)==='PLANNED' ||
        (['IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status)) && !row.gps_share_ended_at)) &&
      (String(row.driver_user_id)===String(driver.user_id) ||
       String(row.vehicle_id)===String(vehicle.vehicle_id))
    );
    mnAssert_(!otherTrips.length,'Tài xế hoặc phương tiện đang có chuyến chưa hoàn tất.');
    const old={driver_user_id:shipment.driver_user_id,vehicle_id:shipment.vehicle_id};
    const next={driver_user_id:driver.user_id,vehicle_id:vehicle.vehicle_id};
    if(old.driver_user_id===next.driver_user_id&&old.vehicle_id===next.vehicle_id)
      return {success:true,unchanged:true,shipmentId:shipmentId};
    MN_DB.updateUnlocked_('Shipments',shipmentId,next,principal.userId,String(reason).trim());
    const suffix=mnOrderHash_(next).slice(0,20);
    mnDeliveryAppendEvent_(String(shipmentId)+':ASSIGNED:'+suffix,shipmentId,'',
      'ASSIGNED',{old:old,new:next},principal.userId,String(reason).trim(),old,next);
    return {success:true,shipmentId:shipmentId,driverUserId:driver.user_id,vehicleId:vehicle.vehicle_id};
  });
}

function mnDeliverySetVehicleStatus_(vehicleId,status,reason,principal) {
  mnDeliveryRequire_(principal,'WAREHOUSE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được đổi trạng thái phương tiện.');
  mnAssert_(['ACTIVE','INACTIVE','MAINTENANCE'].includes(String(status)),
    'Trạng thái phương tiện không hợp lệ.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do.');
  const vehicle=MN_DB.byId('Vehicles',vehicleId);
  mnAssert_(vehicle,'Không tìm thấy phương tiện.');
  if(status!=='ACTIVE'){
    const active=MN_DB.all('Shipments').some(row=>
      String(row.vehicle_id)===String(vehicleId) &&
      (String(row.shipment_status)==='PLANNED' ||
        (['IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status)) && !row.gps_share_ended_at))
    );
    mnAssert_(!active,'Phương tiện còn chuyến giao đang mở.');
  }
  return MN_DB.update('Vehicles',vehicleId,{status:String(status)},principal.userId,String(reason).trim());
}

function mnDeliveryRefreshOrderAfterShipment_(orderId,eventSuffix,reason,actorId) {
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng.');
  const orderItems=MN_DB.all('SalesOrderItems').filter(row=>String(row.sales_order_id)===String(orderId));
  const totalConfirmed=orderItems.reduce((sum,row)=>sum+Number(row.quantity_confirmed),0);
  const totalDelivered=orderItems.reduce((sum,row)=>sum+Number(row.quantity_delivered||0),0);
  const shipments=MN_DB.all('Shipments');
  const byId={};shipments.forEach(row=>byId[String(row.shipment_id)]=row);
  const items=MN_DB.all('ShipmentItems').filter(row=>String(row.sales_order_id)===String(orderId));
  const active=items.filter(row=>{
    const parent=byId[String(row.shipment_id)];
    return parent&&['PLANNED','IN_TRANSIT','PARTIAL','FAILED'].includes(String(parent.shipment_status)) &&
      Number(row.quantity_loaded)-Number(row.quantity_delivered||0)-Number(row.quantity_returned||0)>0;
  });
  const pendingFailure=items.some(row=>Number(row.quantity_failed)>Number(row.quantity_returned));
  const anyFailure=items.some(row=>Number(row.quantity_failed)>0);
  let deliveryStatus='NOT_SCHEDULED';
  if(totalConfirmed>0&&totalDelivered>=totalConfirmed)deliveryStatus='DELIVERED';
  else if(totalDelivered>0)deliveryStatus='PARTIAL';
  else if(pendingFailure)deliveryStatus='FAILED';
  else if(active.some(row=>String(byId[String(row.shipment_id)].shipment_status)==='IN_TRANSIT' ||
    ['PARTIAL','FAILED'].includes(String(byId[String(row.shipment_id)].shipment_status))))deliveryStatus='IN_TRANSIT';
  else if(active.length)deliveryStatus='PLANNED';
  else if(anyFailure)deliveryStatus='FAILED';
  let fulfillmentStatus=order.fulfillment_status;
  if(deliveryStatus==='DELIVERED')fulfillmentStatus='DELIVERED';
  else if(pendingFailure)fulfillmentStatus='DELIVERY_EXCEPTION';
  else if(totalDelivered>0)fulfillmentStatus='PARTIALLY_DELIVERED';
  else if(deliveryStatus==='IN_TRANSIT')fulfillmentStatus='IN_TRANSIT';
  const old={delivery_status:order.delivery_status,fulfillment_status:order.fulfillment_status};
  if(deliveryStatus==='FAILED'&&!pendingFailure){
    if(String(order.delivery_status)!=='FAILED'){
      MN_DB.updateUnlocked_('SalesOrders',orderId,{delivery_status:'FAILED'},actorId,reason);
    }
    fulfillmentStatus=mnInventoryRefreshOrderFulfillment_(orderId,actorId);
  }
  const next={delivery_status:deliveryStatus,fulfillment_status:fulfillmentStatus};
  if(old.delivery_status!==next.delivery_status||old.fulfillment_status!==next.fulfillment_status){
    MN_DB.updateUnlocked_('SalesOrders',orderId,{
      delivery_status:deliveryStatus,fulfillment_status:fulfillmentStatus,
      updated_at:mnNow_(),updated_by:actorId
    },actorId,reason);
    mnDeliveryAppendOrderEvent_(orderId,orderId+':DELIVERY_STATUS:'+String(eventSuffix),
      'DELIVERY_STATUS_CHANGED',old,next,actorId,reason);
  }
  return next;
}

function mnDeliveryCancelShipment_(shipmentId,reason,principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.PLAN');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được hủy chuyến.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do hủy chuyến.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    if(shipment&&String(shipment.shipment_status)==='CANCELLED')
      return {success:true,unchanged:true,shipmentId:shipmentId,status:'CANCELLED'};
    mnAssert_(shipment&&String(shipment.shipment_status)==='PLANNED',
      'Chỉ được hủy chuyến chưa xuất kho.');
    const items=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
    mnAssert_(!MN_DB.all('StockMovements').some(row=>
      String(row.reference_type)==='SHIPMENT_ITEM' &&
      items.some(item=>String(item.shipment_item_id)===String(row.reference_id))
    ),'Chuyến đã xuất kho; phải xử lý hoàn hàng thay vì hủy.');
    MN_DB.updateUnlocked_('Shipments',shipmentId,{
      shipment_status:'CANCELLED',gps_share_ended_at:''
    },principal.userId,String(reason).trim());
    if (items.length) {
      MN_DB.batchUpdateUnlocked_('ShipmentItems',items.map(item=>({
        id:item.shipment_item_id,
        changes:{delivery_status:'CANCELLED'}
      })),principal.userId,'Cancel planned shipment item');
    }
    mnDeliveryAppendEvent_(String(shipmentId)+':CANCELLED',shipmentId,'',
      'CANCELLED',{reason:String(reason).trim()},principal.userId,String(reason).trim());
    const orderIds=Array.from(new Set(items.map(row=>String(row.sales_order_id))));
    const orderStatuses=orderIds.map(orderId=>({
      orderId:orderId,status:mnDeliveryRefreshOrderAfterShipment_(orderId,
        String(shipmentId)+':CANCEL',String(reason).trim(),principal.userId)
    }));
    return {success:true,shipmentId:shipmentId,status:'CANCELLED',orders:orderStatuses};
  });
}

function mnDeliveryCloseShipment_(shipmentId,reason,principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.UPDATE_DELIVERY');
  mnAuthzRequireShipmentScope_(principal,shipmentId);
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do đóng chuyến.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAuthzRequireShipmentScope_(principal,shipmentId);
    if(shipment&&['DELIVERED','PARTIAL','RETURNED'].includes(String(shipment.shipment_status)) && shipment.gps_share_ended_at)
      return {success:true,unchanged:true,shipmentId:shipmentId,status:shipment.shipment_status};
    mnAssert_(shipment&&['IN_TRANSIT','PARTIAL','FAILED'].includes(String(shipment.shipment_status)),
      'Chuyến không ở trạng thái có thể đóng.');
    const items=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
    mnAssert_(items.length>0,'Chuyến không có dòng hàng.');
    mnAssert_(items.every(row=>
      Number(row.quantity_delivered)+Number(row.quantity_failed)>=Number(row.quantity_loaded) &&
      Number(row.quantity_returned)>=Number(row.quantity_failed)
    ),'Chưa hoàn tất giao/thất bại hoặc chưa trả đủ hàng thất bại về kho.');
    const allDelivered=items.every(row=>Number(row.quantity_delivered)>=Number(row.quantity_loaded));
    const anyDelivered=items.some(row=>Number(row.quantity_delivered)>0);
    const status=allDelivered?'DELIVERED':(anyDelivered?'PARTIAL':'RETURNED');
    const now=mnNow_();
    MN_DB.updateUnlocked_('Shipments',shipmentId,{
      shipment_status:status,actual_return_at:shipment.actual_return_at||now,
      gps_share_ended_at:shipment.gps_share_ended_at||now
    },principal.userId,String(reason).trim());
    mnDeliveryAppendEvent_(String(shipmentId)+':CLOSED',shipmentId,'',
      'CLOSED',{status:status},principal.userId,String(reason).trim(),
      {shipment_status:shipment.shipment_status},{shipment_status:status});
    const orderIds=Array.from(new Set(items.map(row=>String(row.sales_order_id))));
    const orders=orderIds.map(orderId=>({
      orderId:orderId,status:mnDeliveryRefreshOrderAfterShipment_(orderId,
        String(shipmentId)+':CLOSE',String(reason).trim(),principal.userId)
    }));
    return {success:true,shipmentId:shipmentId,status:status,gpsShareEndedAt:now,orders:orders};
  });
}


function mnDeliveryListMyShipments_(principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.READ');
  mnAssert_(mnAuthzHasRole_(principal,'DRIVER'),'Danh sách này chỉ dành cho tài xế.');
  const items=MN_DB.all('Shipments').filter(row=>
    String(row.driver_user_id)===String(principal.userId) &&
    (String(row.shipment_status)==='PLANNED' ||
      (['IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status)) && !row.gps_share_ended_at))
  );
  return {success:true,items:items};
}

function mnDeliveryGetShipment_(shipmentId, principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.READ');
  mnAuthzRequireShipmentScope_(principal,shipmentId);
  const shipment=MN_DB.byId('Shipments',shipmentId);
  mnAssert_(shipment,'Không tìm thấy chuyến giao.');
  const rawItems=MN_DB.all('ShipmentItems').filter(row=>String(row.shipment_id)===String(shipmentId));
  if(mnAuthzHasRole_(principal,'DRIVER'))
    mnAssert_(String(shipment.driver_user_id)===String(principal.userId),
      'Tài xế chỉ được xem chuyến được phân công.');
  const orderCodeById={};
  const items=rawItems.map(row=>{
    const oi=MN_DB.byId('SalesOrderItems',row.order_item_id)||{};
    const sid=String(row.sales_order_id||'');
    if(sid && orderCodeById[sid]===undefined){
      const o=MN_DB.byId('SalesOrders',sid);
      orderCodeById[sid]=o?String(o.order_code||''):'';
    }
    const pr=oi.product_id?(MN_DB.byId('Products',oi.product_id)||{}):{};
    return Object.assign({},row,{
      orderCode:orderCodeById[sid]||'',
      productId:oi.product_id||'',
      sku:oi.sku_snapshot||pr.sku||'',
      productName:oi.product_name_snapshot||pr.product_name||'',
      unit:oi.unit_snapshot||'',
      weightGram:pr.weight_gram===''||pr.weight_gram==null?'':Number(pr.weight_gram)
    });
  });
  const itemIds=new Set(items.map(row=>String(row.shipment_item_id)));
  const orderIds=[...new Set(items.map(row=>String(row.sales_order_id)))];
  const orders=orderIds.map(orderId=>{
    const order=MN_DB.byId('SalesOrders',orderId);
    if(!order) return null;
    let recipient={};
    try { recipient=JSON.parse(String(order.recipient_snapshot_json||'{}')); } catch(e) {}
    return {
      sales_order_id:order.sales_order_id,order_code:order.order_code,
      requested_delivery_at:order.requested_delivery_at,
      delivery_status:order.delivery_status,customer_note:order.customer_note,
      recipient:{
        recipient_name:recipient.recipient_name||'',
        recipient_phone:recipient.recipient_phone||'',
        province:recipient.province||'',district:recipient.district||'',
        ward:recipient.ward||'',address_line:recipient.address_line||'',
        access_instructions:recipient.access_instructions||'',
        truck_access:recipient.truck_access||'',
        parking_notes:recipient.parking_notes||'',
        delivery_time_note:recipient.delivery_time_note||'',
        fragile_handling_note:recipient.fragile_handling_note||''
      }
    };
  }).filter(Boolean);
  const latestLocations=MN_DB.all('DriverLocationLogs').filter(row=>String(row.shipment_id)===String(shipmentId))
    .sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at)).slice(0,50)
    .map(row=>({latitude:row.latitude,longitude:row.longitude,accuracy_m:row.accuracy_m,recorded_at:row.recorded_at}));
  const filesById={};
  MN_DB.all('Files').forEach(f=>{filesById[String(f.file_id)]=f;});
  const usersById={};
  MN_DB.all('Users').forEach(u=>{usersById[String(u.user_id)]=u;});
  const proofs=MN_DB.all('DeliveryProofs').filter(row=>itemIds.has(String(row.shipment_item_id))).map(pr=>{
    const f=pr.file_id?(filesById[String(pr.file_id)]||{}):{};
    const u=pr.captured_by?(usersById[String(pr.captured_by)]||{}):{};
    return Object.assign({},pr,{
      fileUrl:f.file_url||(f.storage_file_id?'https://drive.google.com/uc?id='+encodeURIComponent(f.storage_file_id):(pr.file_id?'https://drive.google.com/uc?id='+encodeURIComponent(pr.file_id):'')),
      fileName:f.file_name||'',
      capturedByName:u.full_name||u.username||''
    });
  });
  return {success:true,shipment:shipment,items:items,orders:orders,
    proofs:proofs,
    events:MN_DB.all('ShipmentEvents').filter(row=>String(row.shipment_id)===String(shipmentId)),
    latestLocations:latestLocations};
}


/** Driver explicitly opens a GPS sharing window after starting the delivery shift. */
function mnDeliveryStartGpsShare_(shipmentId,principal) {
  mnDeliveryRequire_(principal,'DRIVER_GPS.WRITE_ASSIGNED');
  mnAssert_(mnAuthzHasRole_(principal,'DRIVER'),'Chỉ tài xế được bắt đầu chia sẻ GPS.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAssert_(shipment&&String(shipment.driver_user_id)===String(principal.userId),
      'Chỉ được bắt đầu GPS cho chuyến được phân công.');
    mnAuthzRequireShipmentScope_(principal,shipmentId);
    mnAssert_(['IN_TRANSIT','PARTIAL','FAILED'].includes(String(shipment.shipment_status)),
      'Chỉ bắt đầu chia sẻ GPS khi chuyến đã được xuất phát.');
    if(shipment.gps_share_started_at&&!shipment.gps_share_ended_at)
      return {success:true,unchanged:true,shipmentId,gpsSharing:true,startedAt:shipment.gps_share_started_at};
    const now=mnNow_();
    MN_DB.updateUnlocked_('Shipments',shipmentId,{gps_share_started_at:now,gps_share_ended_at:''},
      principal.userId,'Driver started GPS sharing');
    const suffix=mnOrderHash_({shipmentId,startedAt:now}).slice(0,16);
    mnDeliveryAppendEvent_(String(shipmentId)+':GPS_STARTED:'+suffix,shipmentId,'',
      'GPS_SHARE_STARTED',{startedAt:now},principal.userId,'Tài xế bắt đầu ca chia sẻ vị trí');
    return {success:true,shipmentId,gpsSharing:true,startedAt:now};
  });
}

/** Driver closes only the GPS window; the delivery trip remains operational. */
function mnDeliveryStopGpsShare_(shipmentId,principal) {
  mnDeliveryRequire_(principal,'DRIVER_GPS.WRITE_ASSIGNED');
  mnAssert_(mnAuthzHasRole_(principal,'DRIVER'),'Chỉ tài xế được kết thúc chia sẻ GPS.');
  return MN_DB.withLock(()=>{
    const shipment=MN_DB.byId('Shipments',shipmentId);
    mnAssert_(shipment&&String(shipment.driver_user_id)===String(principal.userId),
      'Chỉ được kết thúc GPS cho chuyến được phân công.');
    mnAuthzRequireShipmentScope_(principal,shipmentId);
    mnAssert_(shipment.gps_share_started_at&&!shipment.gps_share_ended_at,
      'Chuyến hiện không có phiên chia sẻ GPS đang hoạt động.');
    const now=mnNow_();
    MN_DB.updateUnlocked_('Shipments',shipmentId,{gps_share_ended_at:now},
      principal.userId,'Driver stopped GPS sharing');
    const suffix=mnOrderHash_({shipmentId,endedAt:now}).slice(0,16);
    mnDeliveryAppendEvent_(String(shipmentId)+':GPS_STOPPED:'+suffix,shipmentId,'',
      'GPS_SHARE_STOPPED',{endedAt:now},principal.userId,'Tài xế kết thúc ca chia sẻ vị trí');
    return {success:true,shipmentId,gpsSharing:false,endedAt:now};
  });
}



/** Internal dispatcher view of active shipments; never available to customers or drivers. */
/**
 * Safe dispatch planning data for Admin/Warehouse. Only returns active
 * resources and order lines with unissued physical allocations at each warehouse.
 */
function mnDeliveryGetPlanningBoard_(principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.PLAN');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được lập chuyến.');
  const warehouses=MN_DB.all('Warehouses').filter(x=>String(x.status)==='ACTIVE')
    .map(x=>({warehouseId:x.warehouse_id,warehouseCode:x.warehouse_code,warehouseName:x.warehouse_name||x.warehouse_code}));
  const vehicles=MN_DB.all('Vehicles').filter(x=>String(x.status)==='ACTIVE')
    .map(x=>({vehicleId:x.vehicle_id,vehicleCode:x.vehicle_code,licensePlate:x.license_plate||'',
      vehicleType:x.vehicle_type,payloadCapacityKg:Number(x.payload_capacity_kg),
      volumeCapacityM3:x.volume_capacity_m3===''?'':Number(x.volume_capacity_m3)}));
  const driverRoleIds=new Set(MN_DB.all('Roles').filter(x=>String(x.role_code)==='DRIVER'&&String(x.status)==='ACTIVE')
    .map(x=>String(x.role_id)));
  const driverIds=new Set(MN_DB.all('UserRoles').filter(x=>driverRoleIds.has(String(x.role_id))&&
    String(x.status)==='ACTIVE'&&!x.revoked_at).map(x=>String(x.user_id)));
  const drivers=MN_DB.all('Users').filter(x=>driverIds.has(String(x.user_id))&&
    String(x.status)==='ACTIVE'&&['STAFF','ADMIN'].includes(String(x.user_type)))
    .map(x=>({userId:x.user_id,fullName:x.full_name,phone:x.phone||''}));
  const planned=MN_DB.all('ShipmentItems').filter(x=>{
    const sh=MN_DB.byId('Shipments',x.shipment_id);
    return sh&&String(sh.shipment_status)==='PLANNED';
  });
  const allocations=MN_DB.all('Allocations');
  const orders=MN_DB.all('SalesOrders');
  const customers=MN_DB.all('Customers');
  const lines=[];
  warehouses.forEach(wh=>{
    MN_DB.all('SalesOrderItems').forEach(item=>{
      const order=orders.find(x=>String(x.sales_order_id)===String(item.sales_order_id));
      if(!order||!['CONFIRMED','ALLOCATED','PARTIALLY_ALLOCATED','PARTIALLY_DELIVERED','IN_TRANSIT','DELIVERY_EXCEPTION'].includes(String(order.fulfillment_status))) return;
      const remaining=Math.max(0,Number(item.quantity_confirmed||0)-Number(item.quantity_delivered||0)-Number(item.quantity_returned||0));
      if(!remaining) return;
      let allocated=0;
      allocations.filter(a=>String(a.order_item_id)===String(item.order_item_id)).forEach(a=>{
        const receiptItem=MN_DB.byId('StockReceiptItems',a.receipt_item_id);
        const receipt=receiptItem?MN_DB.byId('StockReceipts',receiptItem.receipt_id):null;
        if(receipt&&String(receipt.warehouse_id)===String(wh.warehouseId))
          allocated+=Math.max(0,Number(a.quantity_allocated||0)-Number(a.quantity_fulfilled||0)-Number(a.quantity_released||0));
      });
      const alreadyPlanned=planned.filter(x=>String(x.order_item_id)===String(item.order_item_id)&&
        String((MN_DB.byId('Shipments',x.shipment_id)||{}).warehouse_id)===String(wh.warehouseId))
        .reduce((n,x)=>n+Math.max(0,Number(x.quantity_loaded||0)-Number(x.quantity_delivered||0)-Number(x.quantity_returned||0)),0);
      const available=Math.min(remaining,Math.max(0,allocated-alreadyPlanned));
      if(!available) return;
      const product=MN_DB.byId('Products',item.product_id)||{};
      const customer=customers.find(x=>String(x.customer_id)===String(order.customer_id))||{};
      lines.push({warehouseId:wh.warehouseId,orderItemId:item.order_item_id,
        orderId:order.sales_order_id,orderCode:order.order_code,customerName:customer.customer_name||'',
        productName:item.product_name_snapshot||product.product_name||item.sku_snapshot,
        sku:item.sku_snapshot,quantityAvailable:available,weightGram:Number(product.weight_gram||0),
        volumeMl:Number(product.volume_ml||0)});
    });
  });
  lines.sort((a,b)=>String(a.orderCode).localeCompare(String(b.orderCode))||String(a.sku).localeCompare(String(b.sku)));
  return {success:true,warehouses,vehicles,drivers,lines};
}

function mnDeliveryListOperationalShipments_(principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.READ');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được xem danh sách vận hành chuyến.');
  const rows=MN_DB.all('Shipments').filter(row=>
    ['PLANNED','IN_TRANSIT','PARTIAL','FAILED'].includes(String(row.shipment_status))
  ).sort((a,b)=>Date.parse(a.planned_departure_at||a.created_at||0)-
    Date.parse(b.planned_departure_at||b.created_at||0));
  return {success:true,items:rows.map(row=>({
    shipmentId:row.shipment_id,shipmentCode:row.shipment_code,
    shipmentStatus:row.shipment_status,driverUserId:row.driver_user_id,
    vehicleId:row.vehicle_id,gpsSharing:!!row.gps_share_started_at&&!row.gps_share_ended_at,
    gpsStartedAt:row.gps_share_started_at||'',gpsEndedAt:row.gps_share_ended_at||''
  }))};
}

function mnDeliveryListStaffResources_(principal) {
  mnDeliveryRequire_(principal,'SHIPMENT.READ');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'WAREHOUSE_DISPATCH'),
    'Chỉ Admin/Kho-Điều phối được xem danh mục xe và tài xế.');
  const vehicles=MN_DB.all('Vehicles').slice().sort((a,b)=>
    String(a.vehicle_code||'').localeCompare(String(b.vehicle_code||''))
  ).map(x=>({
    vehicleId:x.vehicle_id,vehicleCode:x.vehicle_code,
    licensePlate:x.license_plate||'',vehicleType:x.vehicle_type,
    payloadCapacityKg:Number(x.payload_capacity_kg||0),
    volumeCapacityM3:x.volume_capacity_m3===''?'':Number(x.volume_capacity_m3),
    status:x.status||'INACTIVE',notes:x.notes||''
  }));
  const driverRoleIds=new Set(MN_DB.all('Roles').filter(x=>
    String(x.role_code)==='DRIVER'&&String(x.status)==='ACTIVE'
  ).map(x=>String(x.role_id)));
  const driverIds=new Set(MN_DB.all('UserRoles').filter(x=>
    driverRoleIds.has(String(x.role_id))&&String(x.status)==='ACTIVE'&&!x.revoked_at
  ).map(x=>String(x.user_id)));
  const usersById={};
  MN_DB.all('Users').forEach(u=>{usersById[String(u.user_id)]=u;});
  const drivers=MN_DB.all('Users').filter(x=>
    driverIds.has(String(x.user_id))&&['STAFF','ADMIN'].includes(String(x.user_type))
  ).map(x=>({
    userId:x.user_id,username:x.username||'',fullName:x.full_name||'',
    phone:x.phone||'',status:x.status||'INACTIVE'
  }));
  const vehicleById={};
  vehicles.forEach(v=>{vehicleById[String(v.vehicleId)]=v;});
  const whById={};
  MN_DB.all('Warehouses').forEach(w=>{whById[String(w.warehouse_id)]=w;});
  const itemCounts={};
  MN_DB.all('ShipmentItems').forEach(it=>{
    const sid=String(it.shipment_id);
    itemCounts[sid]=(itemCounts[sid]||0)+1;
  });
  const shipments=MN_DB.all('Shipments').slice().sort((a,b)=>
    Date.parse(b.created_at||b.planned_departure_at||0)-Date.parse(a.created_at||a.planned_departure_at||0)
  ).slice(0,60).map(row=>{
    const v=vehicleById[String(row.vehicle_id)]||{};
    const d=usersById[String(row.driver_user_id)]||{};
    const w=whById[String(row.warehouse_id)]||{};
    return {
      shipmentId:row.shipment_id,shipmentCode:row.shipment_code,
      warehouseId:row.warehouse_id||'',warehouseName:w.warehouse_name||w.warehouse_code||'',
      shipmentStatus:row.shipment_status,driverUserId:row.driver_user_id||'',
      driverName:d.full_name||'',driverPhone:d.phone||'',
      vehicleId:row.vehicle_id||'',vehicleCode:v.vehicleCode||'',licensePlate:v.licensePlate||'',
      plannedDepartureAt:row.planned_departure_at||'',actualDepartureAt:row.actual_departure_at||'',
      plannedReturnAt:row.planned_return_at||'',actualReturnAt:row.actual_return_at||'',
      totalWeightKg:Number(row.total_weight_kg||0),routeJson:row.route_json||'',
      gpsSharing:!!row.gps_share_started_at&&!row.gps_share_ended_at,
      gpsShareStartedAt:row.gps_share_started_at||'',gpsShareEndedAt:row.gps_share_ended_at||'',
      itemCount:itemCounts[String(row.shipment_id)]||0
    };
  });
  return {success:true,vehicles,drivers,shipments};
}

/* ================= SOURCE: gas/db/services/25_FinanceLoyaltyService.gs ================= */

/**
 * MN_PPTANSAIGON – Customer finance, receipts, VAT requests and loyalty.
 * CustomerLedger is only for final customers; SupplierLedger remains separate.
 * Balance convention: DEBIT increases receivable (positive balance_effect);
 * CREDIT reduces receivable (negative balance_effect).
 * KiotViet kv_pay_points are source payment metadata, never loyalty points.
 */

function mnFinanceRequire_(principal, permission) {
  mnAuthzRequirePermission_(principal,permission);
  return principal;
}

function mnFinanceMoney_(value,label,allowZero) {
  const n=Number(value);
  mnAssert_(Number.isSafeInteger(n) && n>=(allowZero?0:1),
    label+' phải là số nguyên VND hợp lệ.');
  return n;
}

function mnFinanceCustomerBalance_(customerId) {
  return MN_DB.all('CustomerLedger').filter(row=>String(row.customer_id)===String(customerId))
    .reduce((sum,row)=>sum+Number(row.balance_effect||0),0);
}

function mnFinancePostOrderDebitUnlocked_(orderId,actorId) {
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng để ghi nhận công nợ.');
  const entryId='ORDER:'+String(orderId)+':DEBIT';
  const existing=MN_DB.byId('CustomerLedger',entryId);
  if(existing) {
    mnAssert_(String(existing.customer_id)===String(order.customer_id) &&
      Number(existing.amount)===Number(order.grand_total) &&
      Number(existing.balance_effect)===Number(order.grand_total),
      'Bút toán công nợ đơn hàng đã tồn tại nhưng không khớp.');
    return {success:true,existing:true,entryId};
  }
  return MN_DB.insertUnlocked_('CustomerLedger',{
    customer_ledger_id:entryId,customer_id:order.customer_id,
    sales_order_id:orderId,receipt_id:'',entry_type:'DEBIT',
    amount:Number(order.grand_total),balance_effect:Number(order.grand_total),
    entry_at:mnNow_(),reference_type:'SALES_ORDER',
    reference_id:String(orderId),description:'Ghi nhận phải thu đơn '+order.order_code,
    created_by:actorId||''
  },actorId||null);
}

function mnFinancePostOrderDebit_(orderId,actorId) {
  return MN_DB.withLock(()=>mnFinancePostOrderDebitUnlocked_(orderId,actorId));
}

/** Create a receipt in PENDING state; it does not reduce receivables until allocated. */
function mnFinanceCreateReceipt_(input,principal) {
  mnFinanceRequire_(principal,'RECEIPT.CREATE');
  input=input||{};
  const customerId=mnCatalogText_(input.customer_id,'khách hàng');
  if(!mnAuthzHasRole_(principal,'ADMIN')&&!mnAuthzHasRole_(principal,'ACCOUNTANT'))
    mnAuthzRequireCustomerScope_(principal,customerId);
  const customer=MN_DB.byId('Customers',customerId);
  mnAssert_(customer&&String(customer.status)==='ACTIVE','Khách hàng không hoạt động.');
  const amount=mnFinanceMoney_(input.amount,'Số tiền thu',false);
  const method=mnCatalogText_(input.payment_method,'phương thức thanh toán').toUpperCase();
  const allowed=['CASH','BANK_TRANSFER','CARD','E_WALLET','OTHER'];
  mnAssert_(allowed.includes(method),'Phương thức thanh toán không hợp lệ.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const receiptId='RCT-'+mnOrderHash_({key:key,customer_id:customerId}).slice(0,28).toUpperCase();
  const existing=MN_DB.byId('Receipts',receiptId);
  if(existing) {
    mnAssert_(String(existing.customer_id)===customerId&&Number(existing.amount)===amount&&
      String(existing.payment_method)===method,
      'Idempotency key phiếu thu đã được dùng cho yêu cầu khác.');
    return {success:true,recovered:true,receiptId,receiptCode:existing.receipt_code,status:existing.receipt_status};
  }
  const code='PT-'+receiptId.slice(-12);
  return MN_DB.insert('Receipts',{
    receipt_id:receiptId,receipt_code:code,customer_id:customerId,
    received_by:principal.userId,received_at:mnNow_(),payment_method:method,
    amount:amount,transaction_reference:String(input.transaction_reference||''),
    receipt_status:'PENDING',notes:String(input.notes||'')
  },principal.userId);
}

/** Confirm money received; idempotent event. Allocation is a separate explicit action. */
function mnFinanceConfirmReceipt_(receiptId,reason,principal) {
  mnFinanceRequire_(principal,'RECEIPT.CONFIRM');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được xác nhận phiếu thu.');
  return MN_DB.withLock(()=>{
    const receipt=MN_DB.byId('Receipts',receiptId);
    mnAssert_(receipt,'Không tìm thấy phiếu thu.');
    if(receipt.receipt_status==='CONFIRMED') {
      const confirmedEventId=String(receiptId)+':CONFIRMED';
      if(!MN_DB.byId('PaymentEvents',confirmedEventId)) MN_DB.insertUnlocked_('PaymentEvents',{
        payment_event_id:confirmedEventId,receipt_id:receiptId,event_type:'CONFIRMED',
        amount_change:Number(receipt.amount),old_value_json:JSON.stringify({receipt_status:'PENDING'}),
        new_value_json:JSON.stringify({receipt_status:'CONFIRMED'}),
        event_at:mnNow_(),event_by:principal.userId,reason:String(reason||'Recovery confirmation event')
      },principal.userId);
      return {success:true,recovered:true,receiptId,status:'CONFIRMED'};
    }
    mnAssert_(receipt.receipt_status==='PENDING','Phiếu thu không ở trạng thái PENDING.');
    MN_DB.updateUnlocked_('Receipts',receiptId,{receipt_status:'CONFIRMED'},principal.userId,
      String(reason||'Confirm receipt'));
    const eventId=String(receiptId)+':CONFIRMED';
    if(!MN_DB.byId('PaymentEvents',eventId)) MN_DB.insertUnlocked_('PaymentEvents',{
      payment_event_id:eventId,receipt_id:receiptId,event_type:'CONFIRMED',
      amount_change:Number(receipt.amount),old_value_json:JSON.stringify({receipt_status:'PENDING'}),
      new_value_json:JSON.stringify({receipt_status:'CONFIRMED'}),
      event_at:mnNow_(),event_by:principal.userId,reason:String(reason||'')
    },principal.userId);
    return {success:true,receiptId,status:'CONFIRMED'};
  });
}

/**
 * Allocate confirmed receipt funds to a same-customer confirmed order.
 * Stable allocation ID provides retry safety. An allocation never exceeds
 * receipt remainder or the order's outstanding receivable.
 */
function mnFinanceAllocateReceipt_(input,principal) {
  mnFinanceRequire_(principal,'PAYMENT.ALLOCATE');
  input=input||{};
  const receiptId=mnCatalogText_(input.receipt_id,'phiếu thu');
  const orderId=mnCatalogText_(input.sales_order_id,'đơn hàng');
  const amount=mnFinanceMoney_(input.allocated_amount,'Số tiền phân bổ',false);
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  const allocationId='RCA-'+mnOrderHash_({receipt_id:receiptId,order_id:orderId,key:key}).slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const receipt=MN_DB.byId('Receipts',receiptId);
    const order=MN_DB.byId('SalesOrders',orderId);
    mnAssert_(receipt&&order,'Không tìm thấy phiếu thu hoặc đơn hàng.');
    if(!mnAuthzHasRole_(principal,'ADMIN')&&!mnAuthzHasRole_(principal,'ACCOUNTANT')) {
      mnAuthzRequireCustomerScope_(principal,receipt.customer_id);
      mnAuthzRequireOrderScope_(principal,orderId);
    }
    mnAssert_(String(receipt.customer_id)===String(order.customer_id),
      'Phiếu thu và đơn hàng phải thuộc cùng khách hàng.');
    mnAssert_(receipt.receipt_status==='CONFIRMED','Chỉ phân bổ phiếu thu đã xác nhận.');
    mnAssert_(['CONFIRMED','WAITING_INBOUND','ALLOCATED','PARTIALLY_ALLOCATED','IN_TRANSIT','PARTIALLY_DELIVERED','DELIVERY_EXCEPTION','DELIVERED'].includes(String(order.fulfillment_status)),
      'Chỉ phân bổ tiền vào đơn đã xác nhận và chưa bị hủy.');
    const existing=MN_DB.byId('ReceiptAllocations',allocationId);
    if(existing) {
      mnAssert_(Number(existing.allocated_amount)===amount&&String(existing.receipt_id)===receiptId&&
        String(existing.sales_order_id)===orderId,'Allocation ID đã tồn tại nhưng không khớp.');
    }
    const receiptAllocated=MN_DB.all('ReceiptAllocations').filter(row=>
      String(row.receipt_id)===receiptId&&String(row.status)!=='REVERSED'
    ).reduce((sum,row)=>sum+Number(row.allocated_amount||0),0);
    const orderAllocated=MN_DB.all('ReceiptAllocations').filter(row=>
      String(row.sales_order_id)===orderId&&String(row.status)!=='REVERSED'
    ).reduce((sum,row)=>sum+Number(row.allocated_amount||0),0);
    mnAssert_(receiptAllocated+(existing?0:amount)<=Number(receipt.amount),
      'Số phân bổ vượt số tiền còn lại của phiếu thu.');
    mnAssert_(orderAllocated+(existing?0:amount)<=Number(order.grand_total),
      'Số phân bổ vượt tổng giá trị đơn hàng.');
    if(!existing) MN_DB.insertUnlocked_('ReceiptAllocations',{
      receipt_allocation_id:allocationId,receipt_id:receiptId,
      sales_order_id:orderId,allocated_amount:amount,
      allocated_at:mnNow_(),allocated_by:principal.userId,status:'ACTIVE'
    },principal.userId);
    const ledgerId='RECEIPT:'+allocationId+':CREDIT';
    if(!MN_DB.byId('CustomerLedger',ledgerId)) MN_DB.insertUnlocked_('CustomerLedger',{
      customer_ledger_id:ledgerId,customer_id:order.customer_id,
      sales_order_id:orderId,receipt_id:receiptId,entry_type:'CREDIT',
      amount:amount,balance_effect:-amount,entry_at:mnNow_(),
      reference_type:'RECEIPT_ALLOCATION',reference_id:allocationId,
      description:'Phân bổ phiếu thu '+receipt.receipt_code,created_by:principal.userId
    },principal.userId);
    const paid=orderAllocated+(existing?0:amount);
    MN_DB.updateUnlocked_('SalesOrders',orderId,{
      paid_amount_cache:paid,
      payment_status:paid>=Number(order.grand_total)?'PAID':(paid>0?'PARTIAL':'UNPAID')
    },principal.userId,'Allocate receipt '+receipt.receipt_code);
    return {success:true,recovered:!!existing,allocationId,amount,paidAmount:paid,
      paymentStatus:paid>=Number(order.grand_total)?'PAID':'PARTIAL',
      customerReceivableBalance:mnFinanceCustomerBalance_(order.customer_id)};
  });
}

/**
 * Reverse one receipt allocation without deleting the receipt or original
 * ledger credit. The reversal restores the unallocated receipt balance.
 */
function mnFinanceReverseReceiptAllocation_(allocationId,reason,principal) {
  mnFinanceRequire_(principal,'PAYMENT.REVERSE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được đảo phân bổ thanh toán.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do đảo phân bổ.');
  return MN_DB.withLock(()=>{
    const allocation=MN_DB.byId('ReceiptAllocations',allocationId);
    mnAssert_(allocation,'Không tìm thấy phân bổ phiếu thu.');
    const receipt=MN_DB.byId('Receipts',allocation.receipt_id);
    const order=MN_DB.byId('SalesOrders',allocation.sales_order_id);
    mnAssert_(receipt&&order,'Phiếu thu hoặc đơn hàng liên quan không tồn tại.');
    mnAssert_(String(receipt.customer_id)===String(order.customer_id),
      'Phiếu thu và đơn hàng không cùng khách hàng.');
    const amount=Number(allocation.allocated_amount);
    const wasReversed=String(allocation.status)==='REVERSED';
    const ledgerId='RECEIPT:'+String(allocationId)+':REVERSAL';
    const eventId=String(allocationId)+':REVERSED';
    if(!wasReversed) {
      MN_DB.updateUnlocked_('ReceiptAllocations',allocationId,{status:'REVERSED'},
        principal.userId,String(reason).trim());
    }
    if(!MN_DB.byId('CustomerLedger',ledgerId)) MN_DB.insertUnlocked_('CustomerLedger',{
      customer_ledger_id:ledgerId,customer_id:order.customer_id,
      sales_order_id:order.sales_order_id,receipt_id:receipt.receipt_id,
      entry_type:'REVERSAL',amount:amount,balance_effect:amount,
      entry_at:mnNow_(),reference_type:'RECEIPT_ALLOCATION_REVERSAL',
      reference_id:String(allocationId),description:'Đảo phân bổ phiếu thu '+receipt.receipt_code,
      created_by:principal.userId
    },principal.userId);
    if(!MN_DB.byId('PaymentEvents',eventId)) MN_DB.insertUnlocked_('PaymentEvents',{
      payment_event_id:eventId,receipt_id:receipt.receipt_id,event_type:'REVERSED',
      amount_change:-amount,
      old_value_json:JSON.stringify({allocation_status:'ACTIVE'}),
      new_value_json:JSON.stringify({allocation_status:'REVERSED',allocation_id:allocationId}),
      event_at:mnNow_(),event_by:principal.userId,reason:String(reason).trim()
    },principal.userId);
    const paid=MN_DB.all('ReceiptAllocations').filter(row=>
      String(row.sales_order_id)===String(order.sales_order_id)&&String(row.status)==='ACTIVE'
    ).reduce((sum,row)=>sum+Number(row.allocated_amount||0),0);
    MN_DB.updateUnlocked_('SalesOrders',order.sales_order_id,{
      paid_amount_cache:paid,
      payment_status:paid>=Number(order.grand_total)?'PAID':(paid>0?'PARTIAL':'UNPAID')
    },principal.userId,'Refresh paid amount after allocation reversal');
    return {success:true,recovered:wasReversed,
      allocationId,amount,paidAmount:paid,
      paymentStatus:paid>=Number(order.grand_total)?'PAID':(paid>0?'PARTIAL':'UNPAID')};
  });
}

/** Reverse the single order-debit entry after all other order financial events are neutralized. */
function mnFinanceReverseOrderDebitUnlocked_(orderId,actorId,reason) {
  const order=MN_DB.byId('SalesOrders',orderId);
  mnAssert_(order,'Không tìm thấy đơn hàng để đảo công nợ.');
  const entries=MN_DB.all('CustomerLedger').filter(row=>String(row.sales_order_id)===String(orderId));
  const debits=entries.filter(row=>row.entry_type==='DEBIT'&&
    row.reference_type==='SALES_ORDER'&&String(row.reference_id)===String(orderId));
  if(!debits.length) {
    mnAssert_(!entries.length,'Đơn có bút toán công nợ nhưng thiếu bút toán phải thu gốc.');
    return {success:true,unchanged:true,orderId};
  }
  mnAssert_(debits.length===1&&Number(debits[0].balance_effect)>0,
    'Bút toán phải thu đơn hàng không duy nhất hoặc không hợp lệ.');
  const debit=debits[0];
  const invalidEntries=entries.filter(row=>{
    if(row.entry_type==='DEBIT') return !(row.reference_type==='SALES_ORDER'&&String(row.reference_id)===String(orderId));
    if(row.entry_type==='CREDIT') return row.reference_type!=='RECEIPT_ALLOCATION';
    if(row.entry_type==='REVERSAL') return !['RECEIPT_ALLOCATION_REVERSAL','ORDER_CANCEL'].includes(String(row.reference_type));
    return true;
  });
  mnAssert_(!invalidEntries.length,'Đơn có bút toán công nợ ngoài luồng hủy chuẩn; cần kế toán đối soát thủ công.');
  const reversalId='ORDER:'+String(orderId)+':REVERSAL';
  const existing=MN_DB.byId('CustomerLedger',reversalId);
  if(existing) {
    mnAssert_(Number(existing.amount)===Number(debit.amount)&&
      Number(existing.balance_effect)===-Number(debit.balance_effect),
      'Bút toán đảo công nợ đã tồn tại nhưng không khớp.');
    return {success:true,recovered:true,orderId,reversalId};
  }
  const netBefore=entries.reduce((sum,row)=>sum+Number(row.balance_effect||0),0);
  mnAssert_(netBefore===Number(debit.balance_effect),
    'Công nợ đơn hàng chưa được trung hòa; cần đảo các khoản thu/điều chỉnh trước khi hủy.');
  return MN_DB.insertUnlocked_('CustomerLedger',{
    customer_ledger_id:reversalId,customer_id:order.customer_id,
    sales_order_id:orderId,receipt_id:'',entry_type:'REVERSAL',
    amount:Number(debit.amount),balance_effect:-Number(debit.balance_effect),
    entry_at:mnNow_(),reference_type:'ORDER_CANCEL',reference_id:String(orderId),
    description:'Đảo phải thu do hủy đơn '+order.order_code+': '+String(reason||''),
    created_by:actorId||''
  },actorId||null);
}

function mnFinanceReverseOrderDebit_(orderId,actorId,reason) {
  return MN_DB.withLock(()=>mnFinanceReverseOrderDebitUnlocked_(orderId,actorId,reason));
}

/** SupplierLedger is NPP ↔ upstream company only; never mix with CustomerLedger. */
function mnFinancePostSupplierLedgerEntry_(input,principal) {
  mnFinanceRequire_(principal,'SUPPLIER_LEDGER.POST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được ghi sổ công nợ công ty.');
  input=input||{};
  const counterparty=mnCatalogText_(input.counterparty_code,'mã đối tác');
  const type=String(input.entry_type||'').toUpperCase();
  mnAssert_(['DEBIT','CREDIT','ADJUSTMENT'].includes(type),'Loại bút toán công nợ công ty không hợp lệ.');
  const amount=mnFinanceMoney_(input.amount,'Số tiền bút toán',false);
  const reason=mnCatalogText_(input.reason,'lý do bút toán');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key không hợp lệ.');
  let effect=type==='DEBIT'?amount:-amount;
  if(type==='ADJUSTMENT'){
    effect=Number(input.balance_effect);
    mnAssert_(Number.isSafeInteger(effect)&&effect!==0&&Math.abs(effect)===amount,
      'Điều chỉnh phải có balance_effect khác 0 và trị tuyệt đối bằng amount.');
  }
  const kvOrderId=String(input.kv_order_id||'');
  if(kvOrderId){
    const kvOrder=MN_DB.byId('KVSourceOrders',kvOrderId);
    mnAssert_(kvOrder&&kvOrder.source_scope_code==='MN_PPTANSAIGON',
      'Chỉ tham chiếu đơn nguồn thuộc MN_PPTANSAIGON.');
  }
  const id='SUP-'+mnOrderHash_({key:key}).slice(0,28).toUpperCase();
  const existing=MN_DB.byId('SupplierLedger',id);
  if(existing){
    mnAssert_(String(existing.counterparty_code)===counterparty&&
      String(existing.entry_type)===type&&Number(existing.amount)===amount&&
      Number(existing.balance_effect)===effect&&String(existing.kv_order_id||'')===kvOrderId,
      'Idempotency key sổ công ty đã được dùng cho nội dung khác.');
    return {success:true,recovered:true,supplierLedgerId:id};
  }
  return MN_DB.insert('SupplierLedger',{
    supplier_ledger_id:id,counterparty_code:counterparty,kv_order_id:kvOrderId,
    entry_type:type,amount:amount,balance_effect:effect,entry_at:mnNow_(),
    reference_code:String(input.reference_code||key),
    description:reason,created_by:principal.userId
  },principal.userId);
}

function mnFinanceReverseSupplierLedgerEntry_(entryId,reason,principal) {
  mnFinanceRequire_(principal,'SUPPLIER_LEDGER.POST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được đảo công nợ công ty.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do đảo bút toán.');
  const original=MN_DB.byId('SupplierLedger',entryId);
  mnAssert_(original,'Không tìm thấy bút toán công nợ công ty.');
  mnAssert_(String(original.entry_type)!=='REVERSAL','Không đảo một bút toán đảo; cần điều chỉnh mới nếu có sai lệch.');
  const reversalId='SUP-REV-'+mnOrderHash_(entryId).slice(0,24).toUpperCase();
  const existing=MN_DB.byId('SupplierLedger',reversalId);
  if(existing){
    mnAssert_(Number(existing.balance_effect)===-Number(original.balance_effect),
      'Bút toán đảo đã tồn tại nhưng không khớp.');
    return {success:true,recovered:true,reversalId};
  }
  return MN_DB.insert('SupplierLedger',{
    supplier_ledger_id:reversalId,counterparty_code:original.counterparty_code,
    kv_order_id:original.kv_order_id||'',entry_type:'REVERSAL',
    amount:Number(original.amount),balance_effect:-Number(original.balance_effect),
    entry_at:mnNow_(),reference_code:'REV:'+String(entryId),
    description:'Đảo bút toán '+entryId+': '+String(reason).trim(),
    created_by:principal.userId
  },principal.userId);
}

function mnFinanceGetSupplierLedger_(counterpartyCode,principal) {
  mnFinanceRequire_(principal,'SUPPLIER_LEDGER.READ');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được xem sổ công nợ công ty.');
  const code=mnCatalogText_(counterpartyCode,'mã đối tác');
  const entries=MN_DB.all('SupplierLedger').filter(row=>String(row.counterparty_code)===code)
    .sort((a,b)=>String(a.entry_at).localeCompare(String(b.entry_at)));
  return {success:true,counterpartyCode:code,entries,
    balance:entries.reduce((sum,row)=>sum+Number(row.balance_effect||0),0)};
}

function mnFinanceGetCustomerLedger_(customerId,principal) {
  mnFinanceRequire_(principal,'CUSTOMER_LEDGER.READ');
  if(!mnAuthzHasRole_(principal,'ADMIN')&&!mnAuthzHasRole_(principal,'ACCOUNTANT'))
    mnAuthzRequireCustomerScope_(principal,customerId);
  const rows=MN_DB.all('CustomerLedger').filter(row=>String(row.customer_id)===String(customerId))
    .sort((a,b)=>String(a.entry_at).localeCompare(String(b.entry_at)));
  return {success:true,customerId,entries:rows,balance:rows.reduce((sum,row)=>sum+Number(row.balance_effect||0),0)};
}

function mnFinanceCreateVatRequest_(input,principal) {
  mnFinanceRequire_(principal,'VAT_REQUEST.CREATE');
  input=input||{};
  const order=MN_DB.byId('SalesOrders',mnCatalogText_(input.sales_order_id,'đơn hàng'));
  mnAssert_(order,'Không tìm thấy đơn hàng.');
  mnAuthzRequireOrderScope_(principal,order.sales_order_id);
  if(principal.userType==='CUSTOMER')
    mnAssert_(String(order.customer_id)===String(principal.customerId),'Không có quyền yêu cầu hóa đơn cho đơn này.');
  const customer=MN_DB.byId('Customers',order.customer_id);
  const taxName=mnCatalogText_(input.tax_name,'tên đơn vị/cá nhân xuất hóa đơn');
  const taxCode=mnCatalogText_(input.tax_code,'mã số thuế');
  const taxAddress=mnCatalogText_(input.tax_address,'địa chỉ xuất hóa đơn');
  const taxEmail=mnCatalogText_(input.tax_email,'email nhận hóa đơn');
  mnAssert_(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(taxEmail),'Email nhận hóa đơn không hợp lệ.');
  const existing=MN_DB.all('VATRequests').find(row=>
    String(row.sales_order_id)===String(order.sales_order_id)&&
    !['REJECTED','CANCELLED'].includes(String(row.request_status))
  );
  if(existing) return {success:true,existing:true,vatRequestId:existing.vat_request_id,status:existing.request_status};
  const id=mnId_();
  return MN_DB.insert('VATRequests',{
    vat_request_id:id,request_code:'VAT-'+id.slice(0,12).toUpperCase(),
    sales_order_id:order.sales_order_id,customer_id:customer.customer_id,
    requested_by:principal.userId,requested_at:mnNow_(),
    tax_name:taxName,tax_code:taxCode,tax_address:taxAddress,tax_email:taxEmail,
    invoice_amount:Number(order.grand_total),request_status:'PENDING',
    reviewed_by:'',reviewed_at:'',rejection_reason:''
  },principal.userId);
}

function mnFinanceReviewVatRequest_(requestId,decision,note,principal) {
  mnFinanceRequire_(principal,'VAT_REQUEST.REVIEW');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được duyệt yêu cầu VAT.');
  decision=String(decision||'').toUpperCase();
  mnAssert_(['APPROVE','REJECT'].includes(decision),'Quyết định VAT không hợp lệ.');
  const request=MN_DB.byId('VATRequests',requestId);
  mnAssert_(request,'Không tìm thấy yêu cầu VAT.');
  mnAssert_(request.request_status==='PENDING','Yêu cầu VAT không còn ở trạng thái PENDING.');
  if(decision==='REJECT') mnAssert_(String(note||'').trim(),'Từ chối VAT phải ghi lý do.');
  return MN_DB.update('VATRequests',requestId,{
    request_status:decision==='APPROVE'?'APPROVED':'REJECTED',
    reviewed_by:principal.userId,reviewed_at:mnNow_(),
    rejection_reason:decision==='REJECT'?String(note).trim():''
  },principal.userId,String(note||'Review VAT request'));
}

/** Register invoice metadata only; actual e-invoice issuance requires a provider integration. */
function mnFinanceRecordEInvoice_(input,principal) {
  mnFinanceRequire_(principal,'EINVOICE.UPDATE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được cập nhật hóa đơn điện tử.');
  input=input||{};
  const request=MN_DB.byId('VATRequests',mnCatalogText_(input.vat_request_id,'yêu cầu VAT'));
  mnAssert_(request&&request.request_status==='APPROVED','Chỉ ghi nhận hóa đơn cho yêu cầu VAT đã duyệt.');
  const existing=MN_DB.all('EInvoices').find(row=>String(row.vat_request_id)===String(request.vat_request_id));
  const patch={
    provider_code:mnCatalogText_(input.provider_code,'nhà cung cấp hóa đơn'),
    provider_invoice_id:String(input.provider_invoice_id||''),
    invoice_number:String(input.invoice_number||''),
    invoice_series:String(input.invoice_series||''),
    issued_at:input.issued_at||'',
    invoice_amount:Number(request.invoice_amount),
    invoice_status:mnCatalogText_(input.invoice_status,'trạng thái hóa đơn').toUpperCase(),
    invoice_url:String(input.invoice_url||''),sent_to_email_at:input.sent_to_email_at||''
  };
  mnAssert_(['PENDING','ISSUED','CANCELLED','ERROR'].includes(patch.invoice_status),
    'Trạng thái hóa đơn điện tử không hợp lệ.');
  if(existing) return MN_DB.update('EInvoices',existing.e_invoice_id,patch,principal.userId,'Update e-invoice metadata');
  return MN_DB.insert('EInvoices',{
    e_invoice_id:mnId_(),vat_request_id:request.vat_request_id,
    created_by:principal.userId,...patch
  },principal.userId);
}

/** Loyalty points are independent of KiotViet's kv_pay_points source field. */
function mnFinanceGetLoyaltyBalance_(customerId,principal) {
  mnFinanceRequire_(principal,'LOYALTY.READ_OWN');
  mnAuthzRequireCustomerScope_(principal,customerId);
  const allTx=MN_DB.all('PointTransactions').filter(row=>String(row.customer_id)===String(customerId));
  const balance=allTx.reduce((sum,row)=>sum+Number(row.points_change||0),0);
  const transactions=allTx.slice().sort((a,b)=>Date.parse(b.transaction_at||0)-Date.parse(a.transaction_at||0))
    .slice(0,50).map(tx=>({
      transactionId:tx.point_transaction_id,transactionType:tx.transaction_type,
      pointsChange:Number(tx.points_change||0),pointsBefore:Number(tx.points_before||0),
      pointsAfter:Number(tx.points_after||0),salesOrderId:tx.sales_order_id||'',
      eligibleAmount:tx.eligible_amount===''||tx.eligible_amount==null?'':Number(tx.eligible_amount),
      referenceId:tx.reference_id||'',
      transactionAt:tx.transaction_at||'',reason:tx.reason||''
    }));
  const rewardById={};
  const now=Date.now();
  const rewards=[];
  MN_DB.all('RewardCatalog').forEach(r=>{
    rewardById[String(r.reward_id)]=r;
    if(String(r.status)==='ACTIVE' && mnCatalogEffective_(r.valid_from,r.valid_to,now)) {
      rewards.push({
        rewardId:r.reward_id,rewardCode:r.reward_code,rewardName:r.reward_name,
        rewardType:r.reward_type,pointsRequired:Number(r.points_required||0),
        rewardValue:Number(r.reward_value||0),
        stockQuantity:r.stock_quantity===''||r.stock_quantity==null?null:Number(r.stock_quantity),
        validFrom:r.valid_from||'',validTo:r.valid_to||''
      });
    }
  });
  const redemptions=MN_DB.all('RewardRedemptions').filter(rd=>String(rd.customer_id)===String(customerId))
    .sort((a,b)=>Date.parse(b.redeemed_at||0)-Date.parse(a.redeemed_at||0)).slice(0,30).map(rd=>{
      const rw=rewardById[String(rd.reward_id)]||{};
      return {
        redemptionId:rd.redemption_id,redemptionCode:rd.redemption_code,
        rewardId:rd.reward_id,rewardCode:rw.reward_code||'',rewardName:rw.reward_name||rd.reward_id,
        pointsUsed:Number(rd.points_used||0),rewardValue:Number(rd.reward_value||0),
        redeemedAt:rd.redeemed_at||'',status:rd.redemption_status,notes:rd.notes||''
      };
    });
  return {success:true,customerId,balance,transactions,redemptions,rewards};
}

function mnFinanceAdjustLoyalty_(input,principal) {
  mnFinanceRequire_(principal,'LOYALTY.ADJUST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được điều chỉnh điểm loyalty.');
  input=input||{};
  const customerId=mnCatalogText_(input.customer_id,'khách hàng');
  const customer=MN_DB.byId('Customers',customerId);
  mnAssert_(customer&&String(customer.status)==='ACTIVE','Khách hàng không hoạt động.');
  const change=Number(input.points_change);
  mnAssert_(Number.isSafeInteger(change)&&change!==0,'Điểm điều chỉnh phải là số nguyên khác 0.');
  const reason=mnCatalogText_(input.reason,'lý do điều chỉnh');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key không hợp lệ.');
  const id='PTS-'+mnOrderHash_({customer_id:customerId,key:key}).slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const existing=MN_DB.byId('PointTransactions',id);
    if(existing) {
      mnAssert_(Number(existing.points_change)===change,'Idempotency key điểm đã dùng cho yêu cầu khác.');
      return {success:true,recovered:true,transactionId:id,balance:existing.points_after};
    }
    const balance=mnFinanceGetLoyaltyBalance_(customerId,principal).balance;
    const after=balance+change;
    mnAssert_(after>=0,'Không thể điều chỉnh làm số dư điểm âm.');
    MN_DB.insertUnlocked_('PointTransactions',{
      point_transaction_id:id,customer_id:customerId,sales_order_id:'',
      transaction_type:'ADJUSTMENT',points_change:change,
      points_before:balance,points_after:after,eligible_amount:'',
      transaction_at:mnNow_(),reference_id:key,reason:reason
    },principal.userId);
    return {success:true,transactionId:id,balanceBefore:balance,balanceAfter:after};
  });
}

function mnFinanceRedeemReward_(input,principal) {
  mnFinanceRequire_(principal,'LOYALTY.REDEEM');
  input=input||{};
  const customerId=principal.userType==='CUSTOMER'
    ? String(principal.customerId) : mnCatalogText_(input.customer_id,'khách hàng');
  mnAuthzRequireCustomerScope_(principal,customerId);
  const reward=MN_DB.byId('RewardCatalog',mnCatalogText_(input.reward_id,'quà tặng'));
  mnAssert_(reward&&String(reward.status)==='ACTIVE','Quà tặng không hoạt động.');
  mnAssert_(mnCatalogEffective_(reward.valid_from,reward.valid_to,mnNow_()),'Quà tặng ngoài thời hạn đổi.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key không hợp lệ.');
  const id='RDM-'+mnOrderHash_({customer_id:customerId,reward_id:reward.reward_id,key:key}).slice(0,28).toUpperCase();
  return MN_DB.withLock(()=>{
    const old=MN_DB.byId('RewardRedemptions',id);
    const pointId=id+':REDEEM';
    if(old) {
      const prior=MN_DB.byId('PointTransactions',pointId);
      if(!prior) {
        const recoverBalance=mnFinanceGetLoyaltyBalance_(customerId,principal).balance;
        mnAssert_(recoverBalance>=Number(old.points_used),'Không đủ điểm để hoàn tất đổi quà dở dang.');
        MN_DB.insertUnlocked_('PointTransactions',{
          point_transaction_id:pointId,customer_id:customerId,sales_order_id:'',
          transaction_type:'REDEEM',points_change:-Number(old.points_used),
          points_before:recoverBalance,points_after:recoverBalance-Number(old.points_used),
          eligible_amount:'',transaction_at:mnNow_(),reference_id:id,
          reason:'Khôi phục đổi quà '+reward.reward_code
        },principal.userId);
      }
      return {success:true,recovered:true,redemptionId:id,status:old.redemption_status,
        balance:mnFinanceGetLoyaltyBalance_(customerId,principal).balance};
    }
    const balance=mnFinanceGetLoyaltyBalance_(customerId,principal).balance;
    const points=Number(reward.points_required);
    mnAssert_(balance>=points,'Số dư điểm không đủ để đổi quà.');
    const stock=reward.stock_quantity===''||reward.stock_quantity==null?null:Number(reward.stock_quantity);
    mnAssert_(stock===null,
      'Quà có tồn hữu hạn cần quy trình giữ chỗ kho quà riêng; tạm thời chưa cho phép đổi tự động.');
    const after=balance-points;
    MN_DB.insertUnlocked_('RewardRedemptions',{
      redemption_id:id,redemption_code:'RDM-'+id.slice(-12),
      customer_id:customerId,reward_id:reward.reward_id,
      points_used:points,reward_value:Number(reward.reward_value),
      redeemed_at:mnNow_(),processed_by:principal.userId,
      redemption_status:'PENDING',notes:String(input.notes||'')
    },principal.userId);
    MN_DB.insertUnlocked_('PointTransactions',{
      point_transaction_id:pointId,customer_id:customerId,sales_order_id:'',
      transaction_type:'REDEEM',points_change:-points,
      points_before:balance,points_after:after,eligible_amount:'',
      transaction_at:mnNow_(),reference_id:id,reason:'Đổi quà '+reward.reward_code
    },principal.userId);
    return {success:true,redemptionId:id,pointsUsed:points,balanceAfter:after,status:'PENDING'};
  });
}

function mnFinanceGetStaffWorkspace_(principal) {
  mnFinanceRequire_(principal,'RECEIPT.READ');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN')||mnAuthzHasRole_(principal,'ACCOUNTANT'),
    'Chỉ Admin/Kế toán được xem không gian tài chính.');
  const customersById={};
  MN_DB.all('Customers').forEach(c=>{customersById[String(c.customer_id)]=c;});
  const ordersById={};
  const openOrders=[];
  MN_DB.all('SalesOrders').forEach(o=>{
    ordersById[String(o.sales_order_id)]=o;
    if(!['DRAFT','CANCELLED'].includes(String(o.fulfillment_status)) && String(o.payment_status)!=='PAID') {
      const cust=customersById[String(o.customer_id)]||{};
      const grand=Number(o.grand_total||0),paid=Number(o.paid_amount_cache||0);
      openOrders.push({
        orderId:o.sales_order_id,orderCode:o.order_code,
        customerId:o.customer_id,customerName:cust.customer_name||'',
        grandTotal:grand,paidAmount:paid,
        remainingAmount:Math.max(0,grand-paid),
        paymentStatus:o.payment_status||'UNPAID',
        fulfillmentStatus:o.fulfillment_status||''
      });
    }
  });
  openOrders.sort((a,b)=>b.remainingAmount-a.remainingAmount||String(b.orderCode).localeCompare(String(a.orderCode)));

  const activeAllocByReceipt={};
  const allocRows=MN_DB.all('ReceiptAllocations').slice();
  allocRows.forEach(a=>{
    if(String(a.status)==='ACTIVE') {
      const rid=String(a.receipt_id);
      activeAllocByReceipt[rid]=(activeAllocByReceipt[rid]||0)+Number(a.allocated_amount||0);
    }
  });

  const usersById={};
  MN_DB.all('Users').forEach(u=>{usersById[String(u.user_id)]=u;});
  const receiptsRaw=MN_DB.all('Receipts').slice();
  const receiptsById={};
  receiptsRaw.forEach(r=>{receiptsById[String(r.receipt_id)]=r;});

  const receipts=receiptsRaw.sort((a,b)=>
    Date.parse(b.received_at||0)-Date.parse(a.received_at||0)
  ).slice(0,100).map(r=>{
    const cust=customersById[String(r.customer_id)]||{};
    const recBy=usersById[String(r.received_by)]||{};
    const amt=Number(r.amount||0),alloc=activeAllocByReceipt[String(r.receipt_id)]||0;
    return {
      receiptId:r.receipt_id,receiptCode:r.receipt_code,
      customerId:r.customer_id,customerName:cust.customer_name||'',
      customerCode:cust.customer_code||'',paymentMethod:r.payment_method,
      amount:amt,allocatedAmount:alloc,remainingAmount:Math.max(0,amt-alloc),
      receiptStatus:r.receipt_status,receivedAt:r.received_at||'',
      receivedByName:recBy.full_name||recBy.username||'',
      transactionReference:r.transaction_reference||'',notes:r.notes||'',
      createdAt:r.created_at||''
    };
  });

  const allocations=allocRows.sort((a,b)=>
    Date.parse(b.allocated_at||0)-Date.parse(a.allocated_at||0)
  ).slice(0,100).map(a=>{
    const r=receiptsById[String(a.receipt_id)]||{};
    const o=ordersById[String(a.sales_order_id)]||{};
    const cust=customersById[String(o.customer_id||r.customer_id)]||{};
    return {
      allocationId:a.receipt_allocation_id,receiptId:a.receipt_id,
      receiptCode:r.receipt_code||'',orderId:a.sales_order_id,
      orderCode:o.order_code||'',customerId:o.customer_id||r.customer_id||'',
      customerName:cust.customer_name||'',allocatedAmount:Number(a.allocated_amount||0),
      allocatedAt:a.allocated_at||'',status:a.status||'ACTIVE'
    };
  });

  const einvoiceByVatId={};
  MN_DB.all('EInvoices').forEach(ev=>{einvoiceByVatId[String(ev.vat_request_id)]=ev;});
  const vatRequests=MN_DB.all('VATRequests').slice().sort((a,b)=>
    Date.parse(b.requested_at||0)-Date.parse(a.requested_at||0)
  ).slice(0,100).map(v=>{
    const o=ordersById[String(v.sales_order_id)]||{};
    const cust=customersById[String(v.customer_id)]||{};
    const reqBy=usersById[String(v.requested_by)]||{};
    const revBy=usersById[String(v.reviewed_by)]||{};
    const ev=einvoiceByVatId[String(v.vat_request_id)]||null;
    return {
      vatRequestId:v.vat_request_id,requestCode:v.request_code,
      salesOrderId:v.sales_order_id,orderCode:o.order_code||'',
      customerId:v.customer_id,customerName:cust.customer_name||'',
      taxName:v.tax_name,taxCode:v.tax_code,taxAddress:v.tax_address,taxEmail:v.tax_email,
      invoiceAmount:Number(v.invoice_amount||0),requestStatus:v.request_status,
      requestedAt:v.requested_at||'',requestedByName:reqBy.full_name||reqBy.username||'',
      reviewedAt:v.reviewed_at||'',reviewedByName:revBy.full_name||revBy.username||'',
      rejectionReason:v.rejection_reason||'',
      eInvoice:ev?{
        eInvoiceId:ev.e_invoice_id,providerCode:ev.provider_code,
        providerInvoiceId:ev.provider_invoice_id||'',
        invoiceNumber:ev.invoice_number,invoiceSeries:ev.invoice_series,
        invoiceAmount:Number(ev.invoice_amount||0),
        invoiceStatus:ev.invoice_status,invoiceUrl:ev.invoice_url||'',
        issuedAt:ev.issued_at||'',sentToEmailAt:ev.sent_to_email_at||''
      }:null
    };
  });

  const supMap={};
  const supEntries=MN_DB.all('SupplierLedger').slice().sort((a,b)=>
    Date.parse(b.entry_at||0)-Date.parse(a.entry_at||0)
  );
  supEntries.forEach(s=>{
    const cp=String(s.counterparty_code||'');
    if(!supMap[cp]) supMap[cp]={counterpartyCode:cp,balance:0,entryCount:0};
    supMap[cp].balance+=Number(s.balance_effect||0);
    supMap[cp].entryCount+=1;
  });

  const rewards=MN_DB.all('RewardCatalog').map(r=>({
    rewardId:r.reward_id,rewardCode:r.reward_code,rewardName:r.reward_name,
    rewardType:r.reward_type||'',pointsRequired:Number(r.points_required||0),
    rewardValue:Number(r.reward_value||0),
    stockQuantity:r.stock_quantity===''||r.stock_quantity==null?'':Number(r.stock_quantity),
    validFrom:r.valid_from||'',validTo:r.valid_to||'',status:r.status
  }));
  const loyaltyPrograms=MN_DB.all('LoyaltyPrograms').map(lp=>({
    loyaltyProgramId:lp.loyalty_program_id,programCode:lp.program_code||'',
    programName:lp.program_name||'',programIssuer:lp.program_issuer||'',
    currencyBasis:lp.currency_basis||'VND',
    baseAmountPerPoint:lp.base_amount_per_point===''||lp.base_amount_per_point==null?'':Number(lp.base_amount_per_point),
    basePointsPerUnit:lp.base_points_per_unit===''||lp.base_points_per_unit==null?'':Number(lp.base_points_per_unit),
    qualifyingEvent:lp.qualifying_event||'',
    requiresSuccessfulDelivery:lp.requires_successful_delivery===true,
    requiresFullPayment:lp.requires_full_payment===true,
    validFrom:lp.valid_from||'',validTo:lp.valid_to||'',
    programStatus:lp.program_status||'',notes:lp.notes||''
  }));
  const tierRules=MN_DB.all('CustomerTierRules').map(r=>({
    tierRuleId:r.tier_rule_id,tierCode:r.tier_code||'',tierName:r.tier_name||'',
    minPurchaseAmount:Number(r.min_purchase_amount||0),
    evaluationPeriod:r.evaluation_period||'',status:r.status||''
  }));

  const _custMap={},_rewardMap={};
  MN_DB.all('Customers').forEach(c=>{_custMap[String(c.customer_id)]=c;});
  MN_DB.all('RewardCatalog').forEach(r=>{_rewardMap[String(r.reward_id)]=r;});
  const redemptions=MN_DB.all('RewardRedemptions').slice().sort((a,b)=>
    Date.parse(b.redeemed_at||0)-Date.parse(a.redeemed_at||0)
  ).slice(0,100).map(rd=>{
    const c=_custMap[String(rd.customer_id)]||{};
    const rw=_rewardMap[String(rd.reward_id)]||{};
    return {
      redemptionId:rd.redemption_id,redemptionCode:rd.redemption_code||'',
      customerId:rd.customer_id,customerName:c.customer_name||'',customerCode:c.customer_code||'',
      rewardId:rd.reward_id,rewardCode:rw.reward_code||'',rewardName:rw.reward_name||'',
      pointsUsed:Number(rd.points_used||0),rewardValue:Number(rd.reward_value||0),
      redeemedAt:rd.redeemed_at||'',redemptionStatus:rd.redemption_status||'',
      notes:rd.notes||''
    };
  });

  return {
    success:true,receipts,allocations,vatRequests,
    openOrders:openOrders.slice(0,150),
    supplierSummaries:Object.values(supMap),
    supplierEntries:supEntries.slice(0,80),
    rewards,loyaltyPrograms,tierRules,redemptions
  };
}

function mnFinanceSaveReward_(input,principal) {
  mnFinanceRequire_(principal,'LOYALTY.ADJUST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được quản lý danh mục quà tặng.');
  input=input||{};
  const code=mnCatalogText_(input.reward_code||input.rewardCode,'mã quà tặng').toUpperCase();
  const name=mnCatalogText_(input.reward_name||input.rewardName,'tên quà tặng');
  const rewardType=String(input.reward_type||input.rewardType||'VOUCHER').trim().toUpperCase();
  mnAssert_(['GIFT','VOUCHER','DISCOUNT'].includes(rewardType),'Loại quà phải là GIFT, VOUCHER hoặc DISCOUNT.');
  const pointsReq=Math.floor(Number(input.points_required!=null?input.points_required:input.pointsRequired));
  mnAssert_(Number.isFinite(pointsReq)&&pointsReq>0,'Điểm quy đổi phải lớn hơn 0.');
  const rewardVal=Number(input.reward_value!=null?input.reward_value:input.rewardValue||0);
  mnAssert_(Number.isFinite(rewardVal)&&rewardVal>=0,'Giá trị quà không được âm.');
  const stockRaw=input.stock_quantity!==undefined?input.stock_quantity:input.stockQuantity;
  const stock=(stockRaw===''||stockRaw===null||stockRaw===undefined)?'':Math.floor(Number(stockRaw));
  if(stock!=='') mnAssert_(Number.isFinite(stock)&&stock>=0,'Tồn quà không được âm.');
  const validFrom=String(input.valid_from||input.validFrom||mnNow_()).trim();
  const validTo=String(input.valid_to||input.validTo||'').trim();
  const status=String(input.status||'ACTIVE').trim().toUpperCase();
  mnAssert_(['ACTIVE','INACTIVE'].includes(status),'Trạng thái quà phải là ACTIVE hoặc INACTIVE.');

  return MN_DB.withLock(()=>{
    const id=String(input.reward_id||input.rewardId||'').trim();
    const existing=id
      ?MN_DB.byId('RewardCatalog',id)
      :MN_DB.all('RewardCatalog').find(r=>String(r.reward_code).toUpperCase()===code);
    if(existing) {
      const updated=MN_DB.updateUnlocked_('RewardCatalog',existing.reward_id,{
        reward_code:code,reward_name:name,reward_type:rewardType,
        points_required:pointsReq,reward_value:rewardVal,stock_quantity:stock,
        valid_from:existing.valid_from||validFrom,valid_to:validTo,status:status
      },principal.userId,String(input.reason||'Cập nhật quà tặng Loyalty')).data;
      return {success:true,rewardId:updated.reward_id,rewardCode:updated.reward_code,status:updated.status};
    }
    const created=MN_DB.insertUnlocked_('RewardCatalog',{
      reward_id:mnId_(),reward_code:code,reward_name:name,reward_type:rewardType,
      points_required:pointsReq,reward_value:rewardVal,stock_quantity:stock,
      valid_from:validFrom,valid_to:validTo,status:status
    },principal.userId).data;
    return {success:true,rewardId:created.reward_id,rewardCode:created.reward_code,status:created.status};
  });
}

function mnFinanceReviewRedemption_(redemptionId,decision,notes,principal) {
  mnFinanceRequire_(principal,'LOYALTY.ADJUST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được xử lý đổi quà.');
  const nextStatus=String(decision||'').trim().toUpperCase();
  mnAssert_(['APPROVED','FULFILLED','REJECTED','CANCELLED'].includes(nextStatus),
    'Trạng thái đổi quà phải là APPROVED, FULFILLED, REJECTED hoặc CANCELLED.');
  return MN_DB.withLock(()=>{
    const rd=MN_DB.byId('RewardRedemptions',mnCatalogText_(redemptionId,'mã yêu cầu đổi quà'));
    mnAssert_(rd,'Không tìm thấy yêu cầu đổi quà.');
    const cur=String(rd.redemption_status||'PENDING');
    if(cur===nextStatus) return {success:true,unchanged:true,redemptionId:rd.redemption_id,status:cur};
    mnAssert_(['PENDING','APPROVED'].includes(cur),'Yêu cầu đổi quà đã đóng, không thể đổi trạng thái.');
    MN_DB.updateUnlocked_('RewardRedemptions',rd.redemption_id,{
      redemption_status:nextStatus,
      processed_by:principal.userId,
      notes:[rd.notes,String(notes||'').trim()].filter(Boolean).join(' · ')
    },principal.userId,'Xử lý đổi quà Loyalty -> '+nextStatus);
    if(['REJECTED','CANCELLED'].includes(nextStatus)) {
      const refundId=rd.redemption_id+':REFUND';
      if(!MN_DB.byId('PointTransactions',refundId)) {
        const balance=mnFinanceGetLoyaltyBalance_(rd.customer_id,principal).balance;
        const pts=Number(rd.points_used||0);
        MN_DB.insertUnlocked_('PointTransactions',{
          point_transaction_id:refundId,customer_id:rd.customer_id,sales_order_id:'',
          transaction_type:'ADJUSTMENT',points_change:pts,
          points_before:balance,points_after:balance+pts,eligible_amount:'',
          transaction_at:mnNow_(),reference_id:rd.redemption_id,
          reason:'Hoàn điểm do '+nextStatus+' đổi quà '+rd.redemption_code
        },principal.userId);
      }
    }
    return {success:true,redemptionId:rd.redemption_id,status:nextStatus};
  });
}

function mnFinanceSaveLoyaltyProgram_(input,principal) {
  mnFinanceRequire_(principal,'LOYALTY.ADJUST');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình chương trình Loyalty.');
  input=input||{};
  const code=mnCatalogText_(input.program_code||input.programCode,'mã chương trình').toUpperCase();
  const name=mnCatalogText_(input.program_name||input.programName,'tên chương trình');
  const issuer=String(input.program_issuer||input.programIssuer||'NPP_INTERNAL').trim().toUpperCase();
  mnAssert_(['NPP_INTERNAL','PLVT_COMPANY','OTHER'].includes(issuer),'Đơn vị phát hành không hợp lệ.');
  const baseAmtRaw=input.base_amount_per_point!==undefined?input.base_amount_per_point:input.baseAmountPerPoint;
  const baseAmt=(baseAmtRaw===''||baseAmtRaw===null||baseAmtRaw===undefined)?'':Number(baseAmtRaw);
  if(baseAmt!=='') mnAssert_(Number.isFinite(baseAmt)&&baseAmt>0,'Mức tiền quy đổi phải > 0.');
  const basePtsRaw=input.base_points_per_unit!==undefined?input.base_points_per_unit:input.basePointsPerUnit;
  const basePts=(basePtsRaw===''||basePtsRaw===null||basePtsRaw===undefined)?'':Number(basePtsRaw);
  const status=String(input.program_status||input.programStatus||'ACTIVE').trim().toUpperCase();
  mnAssert_(['DRAFT','ACTIVE','SUSPENDED','ENDED','NEEDS_OFFICIAL_RULES'].includes(status),'Trạng thái CT không hợp lệ.');
  const validFrom=String(input.valid_from||input.validFrom||mnNow_()).trim();
  const validTo=String(input.valid_to||input.validTo||'').trim();

  return MN_DB.withLock(()=>{
    const id=String(input.loyalty_program_id||input.loyaltyProgramId||'').trim();
    const existing=id
      ?MN_DB.byId('LoyaltyPrograms',id)
      :MN_DB.all('LoyaltyPrograms').find(p=>String(p.program_code).toUpperCase()===code);
    const patch={
      program_code:code,program_name:name,program_issuer:issuer,
      currency_basis:String(input.currency_basis||'VND').trim().toUpperCase()||'VND',
      base_amount_per_point:baseAmt,base_points_per_unit:basePts,
      calculation_formula_json:String(input.calculation_formula_json||'{}'),
      qualifying_event:String(input.qualifying_event||'DELIVERED_AND_FULLY_PAID').trim(),
      requires_successful_delivery:input.requires_successful_delivery!==false&&input.requires_successful_delivery!=='false',
      requires_full_payment:input.requires_full_payment!==false&&input.requires_full_payment!=='false',
      return_reversal_policy_json:String(input.return_reversal_policy_json||'{}'),
      valid_from:existing?(existing.valid_from||validFrom):validFrom,
      valid_to:validTo,program_status:status,
      source_notice_id:String(input.source_notice_id||'').trim(),
      notes:String(input.notes||'').trim()
    };
    if(existing) {
      const updated=MN_DB.updateUnlocked_('LoyaltyPrograms',existing.loyalty_program_id,patch,principal.userId,'Cập nhật chương trình Loyalty').data;
      return {success:true,loyaltyProgramId:updated.loyalty_program_id,programCode:updated.program_code,status:updated.program_status};
    }
    const created=MN_DB.insertUnlocked_('LoyaltyPrograms',Object.assign({loyalty_program_id:mnId_()},patch),principal.userId).data;
    return {success:true,loyaltyProgramId:created.loyalty_program_id,programCode:created.program_code,status:created.program_status};
  });
}

/* ================= SOURCE: gas/db/services/26_KiotVietCustomerAccessService.gs ================= */

/**
 * Permission-checked API boundary for the KiotViet customer import helpers.
 * Never accept actor IDs from the browser; derive all actors from principal.
 * Customer import remains stage-only until a separate explicit commit action.
 */
function mnKvImportCustomerXlsxForPrincipal_(fileId,options,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.STAGE');
  options=Object.assign({},options||{});
  delete options.actorId;
  options.actorId=principal.userId;
  options.commit=false;
  return mnKvImportCustomerXlsx(fileId,options);
}

function mnKvInspectCustomerImportForPrincipal_(batchId,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.AUDIT');
  return mnKvInspectCustomerImportBatch(batchId);
}

function mnKvCommitCustomerImportForPrincipal_(batchId,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.COMMIT');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),
    'Chỉ Admin được commit dữ liệu khách hàng KiotViet.');
  const audit=mnKvInspectCustomerImportBatch(batchId);
  mnAssert_(audit.success,'Batch khách hàng chưa đạt điều kiện commit.');
  return mnKvCommitCustomerImportBatch(batchId,principal.userId);
}

function mnKvReviewCustomerLinkForPrincipal_(linkId,decision,note,principal) {
  mnAuthzRequirePermission_(principal,'KV_CUSTOMER_LINK.REVIEW');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),
    'Chỉ Admin được duyệt liên kết khách hàng nguồn.');
  return mnKvReviewCustomerLink(linkId,decision,principal.userId,String(note||''));
}

function mnKvSuggestCustomerMatchesForPrincipal_(kvCustomerId,principal) {
  mnAuthzRequirePermission_(principal,'KV_SOURCE.READ');
  return mnKvSuggestCustomerMatches(kvCustomerId);
}

/* ================= SOURCE: gas/db/services/27_PromotionService.gs ================= */

/**
 * MN_PPTANSAIGON – promotion notice and campaign governance.
 * Source wording is retained. No unknown promotion formula, stacking or point
 * conversion is inferred; unconfirmed rules are never auto-applied to orders.
 */

function mnPromotionRequire_(principal,permission) {
  mnAuthzRequirePermission_(principal,permission);
}

function mnPromotionCreateNotice_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được nhập thông báo khuyến mãi.');
  input=input||{};
  const checksum=mnCatalogText_(input.source_checksum,'checksum tệp nguồn');
  mnAssert_(/^[a-f0-9]{64}$/i.test(checksum),'Checksum nguồn phải là SHA-256 64 ký tự hex.');
  const noticeId=mnId_();
  const version=Number(input.notice_version||1);
  mnAssert_(Number.isInteger(version)&&version>0,'Phiên bản thông báo không hợp lệ.');
  if(input.source_file_id) mnAssert_(MN_DB.byId('Files',input.source_file_id),'Không tìm thấy tệp nguồn.');
  return MN_DB.insert('PromotionNotices',{
    notice_id:noticeId,notice_code:mnCatalogText_(input.notice_code,'mã thông báo'),
    notice_version:version,issuer_name:mnCatalogText_(input.issuer_name,'đơn vị ban hành'),
    brand_name:String(input.brand_name||''),notice_title:mnCatalogText_(input.notice_title,'tiêu đề thông báo'),
    notice_date:input.notice_date||'',received_at:mnNow_(),
    source_file_id:input.source_file_id||'',source_checksum:checksum.toLowerCase(),
    source_format:mnCatalogText_(input.source_format,'định dạng nguồn').toUpperCase(),
    transcription_text:String(input.transcription_text||''),
    review_status:'RECEIVED',reviewed_by:'',reviewed_at:'',review_notes:''
  },principal.userId);
}

function mnPromotionReviewNotice_(noticeId,decision,note,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được duyệt thông báo khuyến mãi.');
  decision=String(decision||'').toUpperCase();
  mnAssert_(['APPROVE','NEEDS_REVIEW','REJECT'].includes(decision),'Trạng thái rà soát không hợp lệ.');
  const notice=MN_DB.byId('PromotionNotices',noticeId);
  mnAssert_(notice,'Không tìm thấy thông báo khuyến mãi.');
  mnAssert_(['RECEIVED','TRANSCRIBED','NEEDS_REVIEW'].includes(String(notice.review_status)),
    'Thông báo không ở trạng thái có thể rà soát.');
  if(decision==='APPROVE') mnAssert_(String(notice.transcription_text||'').trim(),
    'Phải lưu nội dung trích xuất trước khi duyệt.');
  return MN_DB.update('PromotionNotices',noticeId,{
    review_status:decision==='APPROVE'?'APPROVED':(decision==='REJECT'?'REJECTED':'NEEDS_REVIEW'),
    reviewed_by:principal.userId,reviewed_at:mnNow_(),review_notes:String(note||'')
  },principal.userId,'Review promotion source notice');
}

function mnPromotionCreateCampaign_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được tạo chiến dịch.');
  input=input||{};
  const notice=MN_DB.byId('PromotionNotices',mnCatalogText_(input.notice_id,'thông báo nguồn'));
  mnAssert_(notice&&notice.review_status==='APPROVED',
    'Chỉ tạo chiến dịch từ thông báo nguồn đã được duyệt.');
  const type=String(input.campaign_type||'OTHER').toUpperCase();
  mnAssert_(['MEGA_LIVE','FLASH_SALE','HORECA','ORDER_BUNDLE','SEASONAL','LOYALTY_MULTIPLIER','OTHER'].includes(type),
    'Loại chiến dịch không hợp lệ.');
  const stacking=String(input.stacking_mode||'UNCONFIRMED').toUpperCase();
  mnAssert_(['EXCLUSIVE','ALLOW_LIST_ONLY','ALLOW_ALL','UNCONFIRMED'].includes(stacking),
    'Chính sách cộng dồn không hợp lệ.');
  const campaignVersion=Number(input.campaign_version||1);
  mnAssert_(Number.isInteger(campaignVersion)&&campaignVersion>0,'Phiên bản chiến dịch không hợp lệ.');
  const completeness=String(input.source_rule_completeness||'PARTIAL').toUpperCase();
  mnAssert_(['COMPLETE','PARTIAL','MISSING_REFERENCES'].includes(completeness),'Mức độ đầy đủ điều khoản không hợp lệ.');
  const id=mnId_();
  return MN_DB.insert('PromotionCampaigns',{
    campaign_id:id,notice_id:notice.notice_id,
    campaign_code:mnCatalogText_(input.campaign_code,'mã chiến dịch').toUpperCase(),
    campaign_version:campaignVersion,
    campaign_name:mnCatalogText_(input.campaign_name,'tên chiến dịch'),
    campaign_type:type,issuer_program_code:String(input.issuer_program_code||''),
    campaign_description:String(input.campaign_description||''),
    audience_summary:String(input.audience_summary||''),stacking_mode:stacking,
    campaign_priority:Number.isInteger(Number(input.campaign_priority))?Number(input.campaign_priority):0,
    campaign_status:'DRAFT',
    source_rule_completeness:completeness,
    admin_notes:String(input.admin_notes||''),approved_by:'',approved_at:'',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId);
}

function mnPromotionCreateWindow_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình thời hạn chiến dịch.');
  input=input||{};
  const campaign=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id,'chiến dịch'));
  mnAssert_(campaign&&['DRAFT','REVIEW'].includes(String(campaign.campaign_status)),
    'Chỉ cấu hình thời hạn cho chiến dịch DRAFT/REVIEW.');
  const start=mnCatalogDateMs_(input.starts_at,null),end=mnCatalogDateMs_(input.ends_at,null);
  mnAssert_(start<=end,'Thời điểm kết thúc phải sau thời điểm bắt đầu.');
  return MN_DB.insert('PromotionWindows',{
    promotion_window_id:mnId_(),campaign_id:campaign.campaign_id,
    window_type:mnCatalogText_(input.window_type,'loại thời hạn').toUpperCase(),
    starts_at:input.starts_at,ends_at:input.ends_at,
    timezone:String(input.timezone||'Asia/Ho_Chi_Minh'),
    deadline_note:String(input.deadline_note||''),
    source_reference:String(input.source_reference||''),
    is_hard_deadline:input.is_hard_deadline===true,window_status:'ACTIVE'
  },principal.userId);
}

function mnPromotionCreateRule_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình quy tắc chiến dịch.');
  input=input||{};
  const campaign=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id,'chiến dịch'));
  mnAssert_(campaign&&['DRAFT','REVIEW'].includes(String(campaign.campaign_status)),
    'Không thể thêm quy tắc cho chiến dịch đã duyệt/kích hoạt.');
  const conditions=mnCatalogJson_(input.conditions_json,'Điều kiện khuyến mãi');
  mnAssert_(conditions,'Điều kiện khuyến mãi là bắt buộc.');
  const calculation=mnCatalogJson_(input.calculation_json,'Công thức khuyến mãi');
  const type=String(input.rule_type||'CUSTOM').toUpperCase();
  mnAssert_(['MIN_ORDER','PRODUCT_QUANTITY','BUNDLE','TIERED_GIFT','VOUCHER',
    'PERCENT_DISCOUNT','FIXED_DISCOUNT','LIVE_PARTICIPATION','LOTTERY',
    'POINT_MULTIPLIER','PRICE_OVERRIDE','CUSTOM'].includes(type),'Loại quy tắc không hợp lệ.');
  return MN_DB.insert('PromotionRules',{
    promotion_rule_id:mnId_(),campaign_id:campaign.campaign_id,
    rule_code:mnCatalogText_(input.rule_code,'mã quy tắc'),
    rule_name:mnCatalogText_(input.rule_name,'tên quy tắc'),rule_type:type,
    rule_group:mnCatalogText_(input.rule_group,'nhóm quy tắc'),
    priority:Number.isInteger(Number(input.priority))?Number(input.priority):0,
    conditions_json:conditions,calculation_json:calculation,
    max_uses_per_customer:input.max_uses_per_customer==null||input.max_uses_per_customer===''?'':Number(input.max_uses_per_customer),
    max_uses_total:input.max_uses_total==null||input.max_uses_total===''?'':Number(input.max_uses_total),
    requires_manual_confirmation:input.requires_manual_confirmation!==false,
    rule_status:'UNCONFIRMED',source_clause:String(input.source_clause||''),
    created_at:mnNow_(),created_by:principal.userId
  },principal.userId);
}

function mnPromotionReviewRule_(ruleId,decision,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được xác nhận quy tắc khuyến mãi.');
  decision=String(decision||'').toUpperCase();
  mnAssert_(['CONFIRM','PAUSE','UNCONFIRM'].includes(decision),'Quyết định quy tắc không hợp lệ.');
  const rule=MN_DB.byId('PromotionRules',ruleId);
  mnAssert_(rule&&['DRAFT','UNCONFIRMED','ACTIVE','PAUSED'].includes(String(rule.rule_status)),
    'Quy tắc không ở trạng thái có thể rà soát.');
  const campaign=MN_DB.byId('PromotionCampaigns',rule.campaign_id);
  mnAssert_(campaign&&['DRAFT','REVIEW'].includes(String(campaign.campaign_status)),
    'Không sửa quy tắc sau khi chiến dịch đã duyệt.');
  if(decision==='CONFIRM') {
    mnAssert_(!!String(rule.source_clause||'').trim(),'Quy tắc phải dẫn chiếu điều khoản nguồn.');
    mnAssert_(!!rule.conditions_json&&!!rule.calculation_json,
      'Quy tắc cần đủ điều kiện và công thức cấu hình trước khi kích hoạt.');
    const benefits=MN_DB.all('PromotionBenefits').filter(row=>String(row.promotion_rule_id)===String(ruleId));
    mnAssert_(benefits.length>0&&benefits.every(row=>row.is_confirmed===true),
      'Mọi quyền lợi của quy tắc phải được xác nhận.');
    return MN_DB.update('PromotionRules',ruleId,{rule_status:'ACTIVE',requires_manual_confirmation:false},
      principal.userId,'Confirm source-backed promotion rule');
  }
  return MN_DB.update('PromotionRules',ruleId,{
    rule_status:decision==='PAUSE'?'PAUSED':'UNCONFIRMED',requires_manual_confirmation:true
  },principal.userId,'Change promotion rule review state');
}

function mnPromotionCreateBenefit_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình quyền lợi.');
  input=input||{};
  const rule=MN_DB.byId('PromotionRules',mnCatalogText_(input.promotion_rule_id,'quy tắc'));
  mnAssert_(rule&&['DRAFT','UNCONFIRMED'].includes(String(rule.rule_status)),
    'Chỉ bổ sung quyền lợi cho quy tắc chưa kích hoạt.');
  const type=String(input.benefit_type||'OTHER').toUpperCase();
  mnAssert_(['FREE_GOODS','FIXED_VOUCHER','PERCENT_VOUCHER','DIRECT_DISCOUNT',
    'PRICE_OVERRIDE','POINT_MULTIPLIER','LOTTERY_ENTRY','LIVE_GIFT','OTHER'].includes(type),
    'Loại quyền lợi không hợp lệ.');
  if(input.gift_product_id) mnAssert_(MN_DB.byId('Products',input.gift_product_id),'Không tìm thấy sản phẩm quà tặng.');
  const value=input.benefit_value==null||input.benefit_value===''?'':Number(input.benefit_value);
  if(value!=='') mnAssert_(Number.isFinite(value)&&value>=0,'Giá trị quyền lợi không hợp lệ.');
  const amount=input.benefit_amount==null||input.benefit_amount===''?'':mnFinanceMoney_(input.benefit_amount,'Giá trị tiền quyền lợi',true);
  return MN_DB.insert('PromotionBenefits',{
    promotion_benefit_id:mnId_(),promotion_rule_id:rule.promotion_rule_id,
    benefit_type:type,benefit_value:value,benefit_amount:amount,
    gift_product_id:input.gift_product_id||'',gift_source_sku:String(input.gift_source_sku||''),
    gift_quantity:input.gift_quantity==null||input.gift_quantity===''?'':Number(input.gift_quantity),
    gift_unit:String(input.gift_unit||''),voucher_code_prefix:String(input.voucher_code_prefix||''),
    benefit_cap:input.benefit_cap==null||input.benefit_cap===''?'':mnFinanceMoney_(input.benefit_cap,'Giới hạn quyền lợi',true),
    benefit_conditions_json:mnCatalogJson_(input.benefit_conditions_json,'Điều kiện quyền lợi'),
    fulfillment_method:mnCatalogText_(input.fulfillment_method,'cách thực hiện quyền lợi'),
    source_wording:String(input.source_wording||''),is_confirmed:input.is_confirmed===true
  },principal.userId);
}

/** Activation is blocked until every source rule and benefit is explicitly confirmed. */
function mnPromotionApproveCampaign_(campaignId,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được duyệt chiến dịch.');
  const campaign=MN_DB.byId('PromotionCampaigns',campaignId);
  mnAssert_(campaign&&['DRAFT','REVIEW'].includes(String(campaign.campaign_status)),
    'Chiến dịch không ở trạng thái có thể duyệt.');
  const notice=MN_DB.byId('PromotionNotices',campaign.notice_id);
  mnAssert_(notice&&notice.review_status==='APPROVED','Thông báo nguồn chưa được duyệt.');
  mnAssert_(campaign.source_rule_completeness==='COMPLETE'&&campaign.stacking_mode!=='UNCONFIRMED',
    'Thiếu điều khoản hoặc chính sách cộng dồn đã xác nhận.');
  const rules=MN_DB.all('PromotionRules').filter(row=>String(row.campaign_id)===String(campaignId));
  mnAssert_(rules.length>0,'Chiến dịch chưa có quy tắc.');
  rules.forEach(rule=>{
    mnAssert_(rule.rule_status==='ACTIVE'&&rule.requires_manual_confirmation===false,
      'Tất cả quy tắc phải được xác nhận và chuyển ACTIVE trước khi duyệt chiến dịch.');
    const benefits=MN_DB.all('PromotionBenefits').filter(row=>String(row.promotion_rule_id)===String(rule.promotion_rule_id));
    mnAssert_(benefits.length>0&&benefits.every(row=>row.is_confirmed===true),
      'Thiếu quyền lợi đã xác nhận cho quy tắc '+rule.rule_code+'.');
  });
  const windows=MN_DB.all('PromotionWindows').filter(row=>String(row.campaign_id)===String(campaignId)&&row.window_status==='ACTIVE');
  mnAssert_(windows.length>0,'Chiến dịch phải có ít nhất một khung thời gian hoạt động.');
  return MN_DB.update('PromotionCampaigns',campaignId,{
    campaign_status:'APPROVED',approved_by:principal.userId,approved_at:mnNow_(),
    updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId,'Approve promotion campaign');
}

/** Human-reviewed eligibility record; no unknown promotion formula is executed. */
function mnPromotionRecordEvaluation_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được ghi nhận kết quả đối soát khuyến mãi.');
  input=input||{};
  const campaign=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id,'chiến dịch'));
  mnAssert_(campaign&&['ACTIVE','ENDED'].includes(String(campaign.campaign_status)),
    'Chỉ đối soát chiến dịch đang hoặc đã kết thúc.');
  const customer=MN_DB.byId('Customers',mnCatalogText_(input.customer_id,'khách hàng'));
  mnAssert_(customer,'Không tìm thấy khách hàng.');
  const orderId=String(input.sales_order_id||''),kvOrderId=String(input.kv_order_id||'');
  mnAssert_(!!orderId||!!kvOrderId,'Đối soát phải gắn đơn nội bộ hoặc đơn KiotViet.');
  if(orderId) {
    const order=MN_DB.byId('SalesOrders',orderId);
    mnAssert_(order&&String(order.customer_id)===String(customer.customer_id),
      'Đơn nội bộ không thuộc khách hàng đang đối soát.');
  }
  if(kvOrderId) {
    const kvOrder=MN_DB.byId('KVSourceOrders',kvOrderId);
    mnAssert_(kvOrder&&kvOrder.source_scope_code==='MN_PPTANSAIGON',
      'Đơn KiotViet không tồn tại hoặc ngoài scope NPP.');
    const kvCustomer=MN_DB.all('KVSourceCustomers').find(row=>
      row.source_scope_code==='MN_PPTANSAIGON' &&
      String(row.source_customer_code)===String(kvOrder.source_customer_id));
    const approvedLink=kvCustomer&&MN_DB.all('KVCustomerLinks').find(row=>
      String(row.kv_customer_id)===String(kvCustomer.kv_customer_id) &&
      String(row.customer_id)===String(customer.customer_id) &&
      row.link_status==='APPROVED');
    if(!approvedLink) mnAssert_(['NEEDS_REVIEW','PENDING_SOURCE_CONFIRMATION'].includes(
      String(input.eligibility_status||'NEEDS_REVIEW').toUpperCase()),
      'Chưa có liên kết CRM được duyệt cho khách nguồn KiotViet; không thể kết luận đủ điều kiện.');
  }
  const status=String(input.eligibility_status||'NEEDS_REVIEW').toUpperCase();
  mnAssert_(['ELIGIBLE','INELIGIBLE','PARTIAL','NEEDS_REVIEW','PENDING_SOURCE_CONFIRMATION'].includes(status),
    'Trạng thái đối soát không hợp lệ.');
  const amount=input.eligible_order_amount==null||input.eligible_order_amount===''?'':mnFinanceMoney_(input.eligible_order_amount,'Giá trị đủ điều kiện',true);
  const evidence=mnCatalogJson_(input.evidence_json,'Bằng chứng');
  if(status==='ELIGIBLE') mnAssert_(!!evidence,'Kết luận ELIGIBLE phải có bằng chứng đối soát.');
  return MN_DB.insert('PromotionOrderEvaluations',{
    promotion_evaluation_id:mnId_(),campaign_id:campaign.campaign_id,
    sales_order_id:orderId,kv_order_id:kvOrderId,customer_id:customer.customer_id,
    evaluated_at:mnNow_(),evaluation_version:1,eligibility_status:status,
    matched_rule_codes_json:mnCatalogJson_(input.matched_rule_codes_json,'Mã quy tắc khớp'),
    benefits_snapshot_json:mnCatalogJson_(input.benefits_snapshot_json,'Snapshot quyền lợi'),
    stacking_result_json:mnCatalogJson_(input.stacking_result_json,'Kết quả cộng dồn'),
    eligible_order_amount:amount,
    qualified_quantity_json:mnCatalogJson_(input.qualified_quantity_json,'Số lượng đủ điều kiện'),
    evidence_json:evidence,
    reviewed_by:principal.userId,reviewed_at:mnNow_(),review_notes:String(input.review_notes||'')
  },principal.userId);
}

function mnPromotionSetCampaignStatus_(campaignId,nextStatus,reason,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được đổi trạng thái chiến dịch.');
  nextStatus=String(nextStatus||'').toUpperCase();
  mnAssert_(['SCHEDULED','ACTIVE','SUSPENDED','ENDED','CANCELLED'].includes(nextStatus),
    'Trạng thái chiến dịch không hợp lệ.');
  const campaign=MN_DB.byId('PromotionCampaigns',campaignId);
  mnAssert_(campaign,'Không tìm thấy chiến dịch.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do thay đổi chiến dịch.');
  const current=String(campaign.campaign_status);
  if(current===nextStatus) return {success:true,unchanged:true,campaignId,status:current};
  const allowed={
    APPROVED:['SCHEDULED','ACTIVE','CANCELLED'],
    SCHEDULED:['ACTIVE','SUSPENDED','CANCELLED','ENDED'],
    ACTIVE:['SUSPENDED','ENDED'],
    SUSPENDED:['ACTIVE','ENDED','CANCELLED']
  };
  mnAssert_((allowed[current]||[]).includes(nextStatus),
    'Không cho phép chuyển trạng thái chiến dịch '+current+' → '+nextStatus+'.');
  if(nextStatus==='ACTIVE') {
    mnAssert_(campaign.campaign_status==='APPROVED'||campaign.campaign_status==='SCHEDULED'||
      campaign.campaign_status==='SUSPENDED','Chiến dịch chưa được duyệt.');
    const now=Date.now();
    const windows=MN_DB.all('PromotionWindows').filter(row=>
      String(row.campaign_id)===String(campaignId)&&row.window_status==='ACTIVE'&&
      Date.parse(row.starts_at)<=now&&now<=Date.parse(row.ends_at));
    mnAssert_(windows.length>0,'Không có khung thời gian khuyến mãi đang hiệu lực.');
  }
  return MN_DB.update('PromotionCampaigns',campaignId,{
    campaign_status:nextStatus,updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId,String(reason).trim());
}

function mnPromotionListCampaigns_(filters,principal) {
  mnPromotionRequire_(principal,'PROMOTION.READ');
  filters=filters||{};
  const status=String(filters.status||'');
  const rows=MN_DB.all('PromotionCampaigns').filter(row=>!status||String(row.campaign_status)===status);
  rows.sort((a,b)=>Number(b.campaign_priority||0)-Number(a.campaign_priority||0)||
    String(a.campaign_name).localeCompare(String(b.campaign_name),'vi'));
  const offset=Math.max(0,Number(filters.offset)||0),limit=Math.min(100,Math.max(1,Number(filters.limit)||50));
  return {success:true,total:rows.length,offset,limit,items:rows.slice(offset,offset+limit)};
}


/**
 * Customer-safe campaign feed. Exposes only ACTIVE campaigns with an ACTIVE
 * time window containing the current server time; never returns admin/source fields.
 */
function mnPromotionListCustomerCampaigns_(filters,principal) {
  mnAuthzRequireRole_(principal,'CUSTOMER');
  filters=filters||{};
  const now=Date.now();
  const windows=MN_DB.all('PromotionWindows').filter(row=>
    String(row.window_status)==='ACTIVE' &&
    Number.isFinite(Date.parse(row.starts_at)) &&
    Number.isFinite(Date.parse(row.ends_at)) &&
    Date.parse(row.starts_at)<=now && now<=Date.parse(row.ends_at)
  );
  const activeIds=new Set(windows.map(row=>String(row.campaign_id)));
  const rows=MN_DB.all('PromotionCampaigns').filter(row=>
    String(row.campaign_status)==='ACTIVE' && activeIds.has(String(row.campaign_id))
  ).sort((a,b)=>Number(b.campaign_priority||0)-Number(a.campaign_priority||0)||
    String(a.campaign_name).localeCompare(String(b.campaign_name),'vi'));
  const offset=Math.max(0,Number(filters.offset)||0);
  const limit=Math.min(50,Math.max(1,Number(filters.limit)||20));
  const items=rows.slice(offset,offset+limit).map(row=>{
    const current=windows.filter(w=>String(w.campaign_id)===String(row.campaign_id));
    current.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
    return {
      campaignId:row.campaign_id,campaignCode:row.campaign_code,
      campaignName:row.campaign_name,campaignType:row.campaign_type,
      description:row.campaign_description,
      startsAt:current[0]&&current[0].starts_at||'',
      endsAt:current[current.length-1]&&current[current.length-1].ends_at||''
    };
  });
  return {success:true,total:rows.length,offset,limit,items};
}

function mnPromotionGetAdminWorkspace_(principal) {
  mnPromotionRequire_(principal,'PROMOTION.READ');
  const isAdmin=mnAuthzHasRole_(principal,'ADMIN');
  const isSales=mnAuthzHasRole_(principal,'SALES');
  mnAssert_(isAdmin||isSales,'Chỉ Admin/Kinh doanh được xem dữ liệu khuyến mãi.');
  const notices=isAdmin?MN_DB.all('PromotionNotices').slice().sort((a,b)=>
    Date.parse(b.received_at||0)-Date.parse(a.received_at||0)
  ).slice(0,60).map(n=>({
    noticeId:n.notice_id,noticeCode:n.notice_code,noticeVersion:Number(n.notice_version||1),
    issuerName:n.issuer_name,brandName:n.brand_name||'',noticeTitle:n.notice_title,
    noticeDate:n.notice_date||'',sourceFileId:n.source_file_id||'',
    sourceFormat:n.source_format,sourceChecksum:n.source_checksum||'',
    transcriptionText:n.transcription_text||'',reviewStatus:n.review_status,
    reviewNotes:n.review_notes||'',reviewedAt:n.reviewed_at||'',receivedAt:n.received_at||''
  })):[];
  const campaigns=MN_DB.all('PromotionCampaigns').filter(c=>
    isAdmin||['APPROVED','SCHEDULED','ACTIVE'].includes(String(c.campaign_status))
  ).slice().sort((a,b)=>
    Date.parse(b.updated_at||b.created_at||0)-Date.parse(a.updated_at||a.created_at||0)
  ).slice(0,80).map(c=>({
    campaignId:c.campaign_id,noticeId:c.notice_id,campaignCode:c.campaign_code,
    campaignVersion:Number(c.campaign_version||1),campaignName:c.campaign_name,
    campaignType:c.campaign_type,issuerProgramCode:c.issuer_program_code||'',
    campaignDescription:c.campaign_description||'',
    audienceSummary:c.audience_summary||'',stackingMode:c.stacking_mode,
    campaignPriority:Number(c.campaign_priority||0),campaignStatus:c.campaign_status,
    sourceRuleCompleteness:c.source_rule_completeness,adminNotes:c.admin_notes||'',
    approvedAt:c.approved_at||'',createdAt:c.created_at||'',updatedAt:c.updated_at||''
  }));
  const campIds=new Set(campaigns.map(c=>String(c.campaignId)));
  const windows=MN_DB.all('PromotionWindows').filter(w=>campIds.has(String(w.campaign_id))).map(w=>({
    windowId:w.promotion_window_id,campaignId:w.campaign_id,windowType:w.window_type,
    startsAt:w.starts_at,endsAt:w.ends_at,timezone:w.timezone,
    deadlineNote:w.deadline_note||'',sourceReference:w.source_reference||'',
    isHardDeadline:!!w.is_hard_deadline,windowStatus:w.window_status
  }));
  const rules=isAdmin?MN_DB.all('PromotionRules').filter(r=>campIds.has(String(r.campaign_id))).map(r=>({
    ruleId:r.promotion_rule_id,campaignId:r.campaign_id,ruleCode:r.rule_code,
    ruleName:r.rule_name,ruleType:r.rule_type,ruleGroup:r.rule_group,
    priority:Number(r.priority||0),ruleStatus:r.rule_status,
    conditionsJson:r.conditions_json||'',calculationJson:r.calculation_json||'',
    maxUsesPerCustomer:r.max_uses_per_customer===''||r.max_uses_per_customer==null?'':Number(r.max_uses_per_customer),
    maxUsesTotal:r.max_uses_total===''||r.max_uses_total==null?'':Number(r.max_uses_total),
    requiresManualConfirmation:r.requires_manual_confirmation!==false,
    sourceClause:r.source_clause||''
  })):[];
  const ruleIds=new Set(rules.map(r=>String(r.ruleId)));
  const benefits=isAdmin?MN_DB.all('PromotionBenefits').filter(b=>ruleIds.has(String(b.promotion_rule_id))).map(b=>({
    benefitId:b.promotion_benefit_id,ruleId:b.promotion_rule_id,benefitType:b.benefit_type,
    benefitValue:b.benefit_value,benefitAmount:b.benefit_amount,
    giftProductId:b.gift_product_id||'',giftSourceSku:b.gift_source_sku||'',
    giftQuantity:b.gift_quantity,giftUnit:b.gift_unit||'',
    voucherCodePrefix:b.voucher_code_prefix||'',
    benefitCap:b.benefit_cap===''||b.benefit_cap==null?'':Number(b.benefit_cap),
    fulfillmentMethod:b.fulfillment_method||'',sourceWording:b.source_wording||'',
    isConfirmed:b.is_confirmed===true
  })):[];
  const campById={};
  campaigns.forEach(c=>{campById[String(c.campaignId)]=c;});
  const custById={};
  const orderById={};
  if(isAdmin){
    MN_DB.all('Customers').forEach(c=>{custById[String(c.customer_id)]=c;});
    MN_DB.all('SalesOrders').forEach(o=>{orderById[String(o.sales_order_id)]=o;});
  }
  const evaluations=isAdmin?MN_DB.all('PromotionOrderEvaluations').slice().sort((a,b)=>
    Date.parse(b.evaluated_at||0)-Date.parse(a.evaluated_at||0)
  ).slice(0,50).map(ev=>{
    const camp=campById[String(ev.campaign_id)]||{};
    const cust=custById[String(ev.customer_id)]||{};
    const ord=ev.sales_order_id?(orderById[String(ev.sales_order_id)]||{}):{};
    return {
      evaluationId:ev.promotion_evaluation_id,campaignId:ev.campaign_id,
      campaignCode:camp.campaignCode||'',campaignName:camp.campaignName||'',
      salesOrderId:ev.sales_order_id||'',orderCode:ord.order_code||'',kvOrderId:ev.kv_order_id||'',
      customerId:ev.customer_id,customerName:cust.customer_name||'',
      eligibilityStatus:ev.eligibility_status,eligibleOrderAmount:ev.eligible_order_amount===''?'':Number(ev.eligible_order_amount),
      matchedRuleCodesJson:ev.matched_rule_codes_json||'',
      benefitsSnapshotJson:ev.benefits_snapshot_json||'',
      stackingResultJson:ev.stacking_result_json||'',
      qualifiedQuantityJson:ev.qualified_quantity_json||'',
      evidenceJson:ev.evidence_json||'',
      evaluatedAt:ev.evaluated_at||'',reviewedAt:ev.reviewed_at||'',reviewNotes:ev.review_notes||''
    };
  }):[];
  const ruleProducts=isAdmin?MN_DB.all('PromotionRuleProducts').filter(rp=>ruleIds.has(String(rp.promotion_rule_id))).map(rp=>({
    ruleProductId:rp.promotion_rule_product_id,ruleId:rp.promotion_rule_id,
    productId:rp.product_id||'',sourceSku:rp.source_sku||'',
    sourceProductLabel:rp.source_product_label||'',productGroupCode:rp.product_group_code||'',
    matchMode:rp.match_mode||'',quantityUnit:rp.quantity_unit||'',
    minQuantity:rp.min_quantity===''||rp.min_quantity==null?'':Number(rp.min_quantity),
    maxQuantity:rp.max_quantity===''||rp.max_quantity==null?'':Number(rp.max_quantity),
    isGiftEligible:rp.is_gift_eligible===true,notes:rp.notes||''
  })):[];
  const stackingRules=isAdmin?MN_DB.all('PromotionStackingRules').filter(sr=>campIds.has(String(sr.campaign_id))).map(sr=>({
    stackingRuleId:sr.stacking_rule_id,campaignId:sr.campaign_id,
    campaignCode:(campById[String(sr.campaign_id)]&&campById[String(sr.campaign_id)].campaignCode)||'',
    otherCampaignCode:sr.other_campaign_code||'',compatibility:sr.compatibility||'',
    limitJson:sr.limit_json||'',precedence:Number(sr.precedence||0),
    sourceClause:sr.source_clause||'',reviewStatus:sr.review_status||''
  })):[];
  const audienceRules=isAdmin?MN_DB.all('PromotionAudienceRules').filter(ar=>campIds.has(String(ar.campaign_id))).map(ar=>({
    audienceRuleId:ar.audience_rule_id,campaignId:ar.campaign_id,
    campaignCode:(campById[String(ar.campaign_id)]&&campById[String(ar.campaign_id)].campaignCode)||'',
    audienceType:ar.audience_type||'',customerType:ar.customer_type||'',tierCode:ar.tier_code||'',
    issuerMemberProgram:ar.issuer_member_program||'',conditionsJson:ar.conditions_json||'',
    sourceWording:ar.source_wording||'',isConfirmed:ar.is_confirmed===true
  })):[];
  const dispatches=isAdmin?MN_DB.all('PromotionDispatches').slice().sort((a,b)=>
    Date.parse(b.scheduled_at||b.started_at||0)-Date.parse(a.scheduled_at||a.started_at||0)
  ).slice(0,50).map(dp=>({
    dispatchId:dp.promotion_dispatch_id,campaignId:dp.campaign_id,
    campaignCode:(campById[String(dp.campaign_id)]&&campById[String(dp.campaign_id)].campaignCode)||'',
    dispatchName:dp.dispatch_name||'',channel:dp.channel||'',dispatchStatus:dp.dispatch_status||'',
    targetCount:Number(dp.target_count||0),sentCount:Number(dp.sent_count||0),failedCount:Number(dp.failed_count||0),
    scheduledAt:dp.scheduled_at||'',startedAt:dp.started_at||'',completedAt:dp.completed_at||''
  })):[];
  const claims=isAdmin?MN_DB.all('PromotionClaims').slice().sort((a,b)=>
    Date.parse(b.issued_at||b.fulfilled_at||0)-Date.parse(a.issued_at||a.fulfilled_at||0)
  ).slice(0,60).map(cl=>({
    claimId:cl.promotion_claim_id,campaignId:cl.campaign_id,
    campaignCode:(campById[String(cl.campaign_id)]&&campById[String(cl.campaign_id)].campaignCode)||'',
    benefitId:cl.promotion_benefit_id,customerId:cl.customer_id,
    customerName:(custById[String(cl.customer_id)]&&custById[String(cl.customer_id)].customer_name)||'',
    salesOrderId:cl.sales_order_id||'',
    orderCode:(cl.sales_order_id&&orderById[String(cl.sales_order_id)]&&orderById[String(cl.sales_order_id)].order_code)||'',
    claimCode:cl.claim_code||'',claimType:cl.claim_type||'',
    claimQuantity:Number(cl.claim_quantity||0),
    claimValue:cl.claim_value===''||cl.claim_value==null?'':Number(cl.claim_value),
    claimStatus:cl.claim_status||'',issuedAt:cl.issued_at||'',fulfilledAt:cl.fulfilled_at||'',notes:cl.notes||''
  })):[];
  const loyaltyPrograms=isAdmin?MN_DB.all('LoyaltyPrograms').map(lp=>({
    loyaltyProgramId:lp.loyalty_program_id,programCode:lp.program_code||'',
    programName:lp.program_name||'',programIssuer:lp.program_issuer||'',
    currencyBasis:lp.currency_basis||'VND',
    baseAmountPerPoint:lp.base_amount_per_point===''||lp.base_amount_per_point==null?'':Number(lp.base_amount_per_point),
    basePointsPerUnit:lp.base_points_per_unit===''||lp.base_points_per_unit==null?'':Number(lp.base_points_per_unit),
    qualifyingEvent:lp.qualifying_event||'',
    requiresSuccessfulDelivery:lp.requires_successful_delivery===true,
    requiresFullPayment:lp.requires_full_payment===true,
    validFrom:lp.valid_from||'',validTo:lp.valid_to||'',
    programStatus:lp.program_status||'',notes:lp.notes||''
  })):[];
  return {success:true,notices,campaigns,windows,rules,benefits,evaluations,ruleProducts,stackingRules,audienceRules,dispatches,claims,loyaltyPrograms};
}

function mnPromotionAddRuleProduct_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được gán sản phẩm áp dụng khuyến mãi.');
  input=input||{};
  const rule=MN_DB.byId('PromotionRules',mnCatalogText_(input.promotion_rule_id||input.ruleId,'quy tắc khuyến mãi'));
  mnAssert_(rule,'Không tìm thấy quy tắc khuyến mãi.');
  const matchMode=String(input.match_mode||'EXACT_SKU').trim().toUpperCase();
  mnAssert_(['EXACT_SKU','INTERNAL_PRODUCT','PRODUCT_GROUP','SOURCE_LABEL'].includes(matchMode),
    'match_mode không hợp lệ.');
  const productId=String(input.product_id||'').trim();
  let sourceSku=String(input.source_sku||'').trim().toUpperCase();
  if(productId) {
    const prod=MN_DB.byId('Products',productId);
    mnAssert_(prod,'Không tìm thấy sản phẩm.');
    if(!sourceSku) sourceSku=String(prod.sku||'');
  }
  const minQty=(input.min_quantity===''||input.min_quantity==null)?'':Number(input.min_quantity);
  const maxQty=(input.max_quantity===''||input.max_quantity==null)?'':Number(input.max_quantity);
  return MN_DB.insert('PromotionRuleProducts',{
    promotion_rule_product_id:mnId_(),
    promotion_rule_id:rule.promotion_rule_id,
    product_id:productId,
    source_sku:sourceSku,
    source_product_label:String(input.source_product_label||'').trim(),
    product_group_code:String(input.product_group_code||'').trim().toUpperCase(),
    match_mode:matchMode,
    quantity_unit:String(input.quantity_unit||'').trim().toUpperCase(),
    min_quantity:minQty,
    max_quantity:maxQty,
    is_gift_eligible:input.is_gift_eligible===true||input.is_gift_eligible==='true'||input.is_gift_eligible==='1',
    notes:String(input.notes||'').trim()
  },principal.userId);
}

function mnPromotionAddStackingRule_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình quy tắc cộng dồn khuyến mãi.');
  input=input||{};
  const camp=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id||input.campaignId,'chiến dịch'));
  mnAssert_(camp,'Không tìm thấy chiến dịch.');
  const compat=String(input.compatibility||'DENY').trim().toUpperCase();
  mnAssert_(['ALLOW','DENY','ALLOW_WITH_LIMIT','UNCONFIRMED'].includes(compat),'compatibility không hợp lệ.');
  return MN_DB.insert('PromotionStackingRules',{
    stacking_rule_id:mnId_(),
    campaign_id:camp.campaign_id,
    other_campaign_code:mnCatalogText_(input.other_campaign_code,'mã chiến dịch đối chiếu').toUpperCase(),
    compatibility:compat,
    limit_json:String(input.limit_json||'{}'),
    precedence:Math.floor(Number(input.precedence||1)),
    source_clause:String(input.source_clause||'').trim(),
    review_status:String(input.review_status||'APPROVED').trim().toUpperCase()
  },principal.userId);
}

function mnPromotionAddAudienceRule_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình đối tượng hưởng khuyến mãi.');
  input=input||{};
  const camp=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id||input.campaignId,'chiến dịch'));
  mnAssert_(camp,'Không tìm thấy chiến dịch.');
  const audType=String(input.audience_type||'ALL_CUSTOMERS').trim().toUpperCase();
  mnAssert_(['ALL_CUSTOMERS','CUSTOMER_TYPE','CUSTOMER_TIER','LOYALTY_MEMBER','HORECA','CUSTOMER_LIST','CUSTOM_RULE'].includes(audType),
    'audience_type không hợp lệ.');
  return MN_DB.insert('PromotionAudienceRules',{
    audience_rule_id:mnId_(),
    campaign_id:camp.campaign_id,
    audience_type:audType,
    customer_type:String(input.customer_type||'').trim().toUpperCase(),
    tier_code:String(input.tier_code||'').trim().toUpperCase(),
    issuer_member_program:String(input.issuer_member_program||'').trim(),
    include_customer_ids_json:String(input.include_customer_ids_json||'[]'),
    exclude_customer_ids_json:String(input.exclude_customer_ids_json||'[]'),
    conditions_json:String(input.conditions_json||'{}'),
    source_wording:String(input.source_wording||'').trim(),
    is_confirmed:input.is_confirmed!==false&&input.is_confirmed!=='false'
  },principal.userId);
}

function mnPromotionCreateDispatch_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.DISPATCH');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được tạo đợt gửi thông báo khuyến mãi.');
  input=input||{};
  const camp=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id||input.campaignId,'chiến dịch'));
  mnAssert_(camp,'Không tìm thấy chiến dịch.');
  const channel=String(input.channel||'IN_APP').trim().toUpperCase();
  mnAssert_(['WEBSITE','IN_APP','ZALO','SMS','EMAIL','PHONE','SALES_TASK','MANUAL_EXPORT'].includes(channel),
    'Kênh gửi không hợp lệ.');
  const customers=MN_DB.all('Customers').filter(c=>String(c.status)==='ACTIVE');
  const filterType=String(input.customer_type||'').trim().toUpperCase();
  const targets=filterType?customers.filter(c=>String(c.customer_type).toUpperCase()===filterType):customers;
  const limitedTargets=targets.slice(0,200);
  const dispatchId=mnId_(),now=mnNow_();
  const msg=String(input.message||camp.description||camp.campaign_name).trim();

  return MN_DB.withLock(()=>{
    let sent=0;
    const deliveryRows=[],notifRows=[];
    const contacts=MN_DB.all('CustomerContacts');
    limitedTargets.forEach(c=>{
      const primary=contacts.find(ct=>String(ct.customer_id)===String(c.customer_id)&&ct.is_primary)||null;
      deliveryRows.push({
        promotion_delivery_id:mnId_(),promotion_dispatch_id:dispatchId,
        campaign_id:camp.campaign_id,customer_id:c.customer_id,
        contact_id:primary?primary.contact_id:'',channel:channel,
        destination_snapshot:primary?String(primary.phone||primary.email||c.customer_name):c.customer_name,
        message_template_code:camp.campaign_code,message_snapshot:msg,
        delivery_status:channel==='IN_APP'?'SENT':'QUEUED',
        provider_message_id:'',attempt_number:1,sent_at:now,
        delivered_at:'',read_at:'',failure_reason:'',operator_user_id:principal.userId
      });
      if(channel==='IN_APP'&&c.user_id) {
        notifRows.push({
          notification_id:mnId_(),user_id:c.user_id,
          notification_type:'PROMOTION_CAMPAIGN',
          title:'Ưu đãi mới: '+camp.campaign_name,
          message:msg,entity_type:'PromotionCampaign',entity_id:camp.campaign_id,
          created_at:now,read_at:'',notification_status:'UNREAD'
        });
      }
      sent++;
    });
    const dispatch=MN_DB.insertUnlocked_('PromotionDispatches',{
      promotion_dispatch_id:dispatchId,campaign_id:camp.campaign_id,
      dispatch_name:mnCatalogText_(input.dispatch_name||('Đợt gửi '+camp.campaign_code),'tên đợt gửi'),
      channel:channel,
      audience_snapshot_json:JSON.stringify(limitedTargets.map(c=>c.customer_id)),
      scheduled_at:now,started_at:now,completed_at:now,
      dispatch_status:'COMPLETED',target_count:limitedTargets.length,
      sent_count:sent,failed_count:0,created_by:principal.userId
    },principal.userId).data;
    if(deliveryRows.length) MN_DB.batchInsertUnlocked_('PromotionDeliveryLogs',deliveryRows,principal.userId);
    if(notifRows.length) MN_DB.batchInsertUnlocked_('Notifications',notifRows,principal.userId);
    return {success:true,dispatchId:dispatch.promotion_dispatch_id,targetCount:limitedTargets.length,sentCount:sent};
  });
}

function mnPromotionSaveClaim_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được ghi nhận hoặc cập nhật quyền lợi khuyến mãi.');
  input=input||{};
  const now=mnNow_();
  return MN_DB.withLock(()=>{
    const claimId=String(input.promotion_claim_id||input.claimId||'').trim();
    if(claimId) {
      const existing=MN_DB.byId('PromotionClaims',claimId);
      mnAssert_(existing,'Không tìm thấy PromotionClaim.');
      const nextStatus=String(input.claim_status||input.status||'FULFILLED').trim().toUpperCase();
      mnAssert_(['PENDING','RESERVED','APPROVED','FULFILLED','REJECTED','EXPIRED','REVERSED'].includes(nextStatus),
        'Trạng thái claim không hợp lệ.');
      const updated=MN_DB.updateUnlocked_('PromotionClaims',claimId,{
        claim_status:nextStatus,
        fulfilled_at:nextStatus==='FULFILLED'?(existing.fulfilled_at||now):existing.fulfilled_at,
        fulfilled_by:nextStatus==='FULFILLED'?principal.userId:existing.fulfilled_by,
        notes:[existing.notes,String(input.notes||'').trim()].filter(Boolean).join(' · ')
      },principal.userId,'Update promotion claim status').data;
      return {success:true,claimId:updated.promotion_claim_id,claimStatus:updated.claim_status};
    }
    const camp=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id||input.campaignId,'chiến dịch'));
    const benefit=MN_DB.byId('PromotionBenefits',mnCatalogText_(input.promotion_benefit_id||input.benefitId,'quyền lợi'));
    const customer=MN_DB.byId('Customers',mnCatalogText_(input.customer_id||input.customerId,'khách hàng'));
    mnAssert_(camp&&benefit&&customer,'Thiếu chiến dịch, quyền lợi hoặc khách hàng hợp lệ.');
    const qty=Number(input.claim_quantity||1);
    mnAssert_(Number.isFinite(qty)&&qty>0,'Số lượng claim phải > 0.');
    const claimVal=input.claim_value===''||input.claim_value==null?'':Number(input.claim_value);
    const created=MN_DB.insertUnlocked_('PromotionClaims',{
      promotion_claim_id:mnId_(),campaign_id:camp.campaign_id,
      promotion_benefit_id:benefit.promotion_benefit_id,
      promotion_evaluation_id:String(input.promotion_evaluation_id||'').trim(),
      customer_id:customer.customer_id,
      sales_order_id:String(input.sales_order_id||'').trim(),
      claim_code:String(input.claim_code||('CLM-'+mnId_().slice(0,8).toUpperCase())).trim().toUpperCase(),
      claim_type:String(input.claim_type||benefit.benefit_type||'DISCOUNT').trim().toUpperCase(),
      claim_quantity:qty,claim_value:claimVal,
      claim_status:String(input.claim_status||'APPROVED').trim().toUpperCase(),
      issued_at:now,fulfilled_at:'',fulfilled_by:'',
      evidence_json:JSON.stringify({recordedBy:principal.userId}),
      notes:String(input.notes||'').trim()
    },principal.userId).data;
    return {success:true,claimId:created.promotion_claim_id,claimCode:created.claim_code,claimStatus:created.claim_status};
  });
}

/* ================= SOURCE: gas/db/services/28_SnapshotArchiveService.gs ================= */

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

/* ================= SOURCE: gas/db/services/29_MediaDriveService.gs ================= */

/**
 * MN_PPTANSAIGON - Standardized Google Drive Media Storage, Fast CDN URLs & Sync Manifest.
 * Stores product, category, promotion and delivery proof assets in structured Google Drive
 * folders backed by the canonical `Files` table (`storage_provider`, `storage_file_id`, `file_url`),
 * while rewriting Google Drive URLs to fast responsive `lh3.googleusercontent.com/d/{id}=w{W}-rw`
 * CDN endpoints ready for instant web loading and future R2/S3/marketplace sync.
 */

const MN_MEDIA_SETTING_KEY = 'MEDIA_DRIVE_CONFIG';
const MN_MEDIA_ALLOWED_MIMES = Object.freeze([
  'image/webp', 'image/jpeg', 'image/png', 'image/avif', 'image/gif'
]);
const MN_MEDIA_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MN_MEDIA_CHUNK_CACHE_TTL_SEC = 600;

function mnMediaExtractDriveId_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_-]{25,64}$/.test(s)) return s;
  let m = s.match(/\/file\/d\/([A-Za-z0-9_-]{15,80})/);
  if (m) return m[1];
  m = s.match(/\/d\/([A-Za-z0-9_-]{15,80})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([A-Za-z0-9_-]{15,80})/);
  if (m) return m[1];
  m = s.match(/^mn-media:\/\/drive\/([A-Za-z0-9_-]{15,80})/i);
  if (m) return m[1];
  return '';
}

function mnMediaCdnUrl_(rawOrId, width) {
  const w = Math.max(80, Math.min(2000, Math.floor(Number(width) || 1200)));
  const id = mnMediaExtractDriveId_(rawOrId);
  if (id) return 'https://lh3.googleusercontent.com/d/' + id + '=w' + w + '-rw';
  const s = String(rawOrId || '').trim();
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function mnMediaNormalizeUrl_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const id = mnMediaExtractDriveId_(s);
  return id ? ('https://lh3.googleusercontent.com/d/' + id + '=w1200') : s;
}

function mnMediaSlug_(raw, fallback) {
  const base = String(raw || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return base || String(fallback || 'asset');
}

function mnMediaMimeExt_(mime) {
  const m = String(mime || '').toLowerCase();
  if (m === 'image/webp') return 'webp';
  if (m === 'image/png') return 'png';
  if (m === 'image/avif') return 'avif';
  if (m === 'image/gif') return 'gif';
  return 'jpg';
}

function mnMediaGetConfig_() {
  const row = MN_DB.all('SystemSettings').find(r => r.setting_key === MN_MEDIA_SETTING_KEY);
  let cfg = {};
  if (row && row.setting_value) {
    try { cfg = JSON.parse(row.setting_value); } catch (_) { cfg = {}; }
  }
  let propFolder = '';
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties) {
      propFolder = String(PropertiesService.getScriptProperties().getProperty('MN_MEDIA_FOLDER_ID') || '');
    }
  } catch (_) {}
  return {
    rootFolderId: String(cfg.rootFolderId || propFolder || ''),
    rootFolderName: String(cfg.rootFolderName || 'LotusGlass_Media'),
    folders: Object.assign({ products: '', categories: '', promotions: '', proofs: '', manifests: '' }, cfg.folders || {}),
    cdnStrategy: 'GOOGLE_LH3_CDN',
    workerMediaAction: 'media',
    updatedAt: row ? String(row.updated_at || '') : ''
  };
}

function mnMediaSaveConfigUnlocked_(cfg, actorId) {
  const existing = MN_DB.all('SystemSettings').find(r => r.setting_key === MN_MEDIA_SETTING_KEY);
  const serialized = JSON.stringify(cfg);
  if (existing) {
    return MN_DB.updateUnlocked_('SystemSettings', existing.setting_id, {
      setting_value: serialized,
      setting_group: 'MEDIA',
      description: 'Cấu hình thư mục Google Drive và chuẩn CDN media đa nền tảng',
      version: Number(existing.version || 0) + 1
    }, actorId, 'Update Google Drive Media configuration').data;
  }
  return MN_DB.insertUnlocked_('SystemSettings', {
    setting_id: mnId_(),
    setting_key: MN_MEDIA_SETTING_KEY,
    setting_value: serialized,
    setting_group: 'MEDIA',
    description: 'Cấu hình thư mục Google Drive và chuẩn CDN media đa nền tảng',
    updated_by: actorId,
    updated_at: mnNow_(),
    version: 1
  }, actorId).data;
}

function mnMediaGetOrCreateSubfolder_(parentFolder, name, isPublic) {
  const cleanName = String(name || '').trim();
  let sub = null;
  if (typeof parentFolder.getFoldersByName === 'function') {
    const it = parentFolder.getFoldersByName(cleanName);
    if (it && it.hasNext()) sub = it.next();
  }
  if (!sub && typeof parentFolder.createFolder === 'function') {
    sub = parentFolder.createFolder(cleanName);
  }
  if (sub && isPublic && typeof sub.setSharing === 'function' &&
      typeof DriveApp !== 'undefined' && DriveApp.Access && DriveApp.Permission &&
      DriveApp.Access.ANYONE_WITH_LINK && DriveApp.Permission.VIEW) {
    try { sub.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (_) {}
  }
  return sub;
}

function mnMediaEnsureFolderTreeUnlocked_(requestedRootId, actorId) {
  mnAssert_(typeof DriveApp !== 'undefined', 'Google DriveApp chưa khả dụng trong môi trường này.');
  const cfg = mnMediaGetConfig_();
  const rootId = String(requestedRootId || cfg.rootFolderId || '').trim();
  let root = null;
  if (rootId) {
    root = DriveApp.getFolderById(rootId);
    mnAssert_(root, 'Không tìm thấy thư mục Google Drive với ID=' + rootId);
  } else if (typeof DriveApp.createFolder === 'function') {
    if (typeof DriveApp.getFoldersByName === 'function') {
      const it = DriveApp.getFoldersByName(cfg.rootFolderName);
      if (it && it.hasNext()) root = it.next();
    }
    if (!root) root = DriveApp.createFolder(cfg.rootFolderName);
  }
  mnAssert_(root, 'Vui lòng cấp MN_MEDIA_FOLDER_ID hoặc quyền tạo thư mục Drive.');
  const scopes = {
    products: mnMediaGetOrCreateSubfolder_(root, 'products', true),
    categories: mnMediaGetOrCreateSubfolder_(root, 'categories', true),
    promotions: mnMediaGetOrCreateSubfolder_(root, 'promotions', true),
    proofs: mnMediaGetOrCreateSubfolder_(root, 'proofs', false),
    manifests: mnMediaGetOrCreateSubfolder_(root, 'manifests', false)
  };
  const nextCfg = {
    rootFolderId: root.getId(),
    rootFolderName: typeof root.getName === 'function' ? root.getName() : cfg.rootFolderName,
    folders: {
      products: scopes.products ? scopes.products.getId() : '',
      categories: scopes.categories ? scopes.categories.getId() : '',
      promotions: scopes.promotions ? scopes.promotions.getId() : '',
      proofs: scopes.proofs ? scopes.proofs.getId() : '',
      manifests: scopes.manifests ? scopes.manifests.getId() : ''
    },
    cdnStrategy: 'GOOGLE_LH3_CDN',
    workerMediaAction: 'media'
  };
  mnMediaSaveConfigUnlocked_(nextCfg, actorId);
  return { root, scopes, config: nextCfg };
}

function mnMediaSafeJsonObj_(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return Object.assign({}, raw);
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function mnMediaBindSingleUnlocked_(fileRow, entityType, entityId, role, actorId, reason) {
  const type = String(entityType || '').toUpperCase();
  const bindRole = String(role || 'MAIN').toUpperCase();
  const url = String(fileRow.file_url || mnMediaNormalizeUrl_(fileRow.storage_file_id));
  if (type === 'PRODUCT') {
    const p = MN_DB.byId('Products', entityId);
    mnAssert_(p && String(p.status) === 'ACTIVE', 'Không tìm thấy sản phẩm đang hoạt động để gắn ảnh.');
    const specs = mnMediaSafeJsonObj_(p.specifications_json);
    const mediaList = Array.isArray(specs.media_assets) ? specs.media_assets.slice() : [];
    const assetEntry = {
      fileId: fileRow.file_id,
      provider: fileRow.storage_provider,
      storageFileId: fileRow.storage_file_id,
      logicalKey: fileRow.file_name,
      cdnUrl: url,
      role: bindRole
    };
    const existIdx = mediaList.findIndex(m => String(m.fileId) === String(fileRow.file_id) ||
      (bindRole === 'MAIN' && m.role === 'MAIN'));
    if (existIdx >= 0) mediaList[existIdx] = assetEntry;
    else mediaList.push(assetEntry);
    specs.media_assets = mediaList.slice(0, 24);

    let gallery = [];
    try { gallery = JSON.parse(p.gallery_json || '[]'); } catch (_) { gallery = []; }
    if (!Array.isArray(gallery)) gallery = [];

    const patch = { specifications_json: JSON.stringify(specs) };
    if (bindRole === 'MAIN') {
      patch.main_image_url = url;
    } else {
      if (!gallery.includes(url)) gallery.push(url);
      patch.gallery_json = JSON.stringify(gallery);
    }
    MN_DB.updateUnlocked_('Products', p.product_id, patch, actorId, reason || 'Bind Drive media asset');
    return { entityType: 'PRODUCT', entityId: p.product_id, code: p.sku, url, role: bindRole };
  }
  if (type === 'CATEGORY') {
    const c = MN_DB.byId('Categories', entityId);
    mnAssert_(c && String(c.status) === 'ACTIVE', 'Không tìm thấy danh mục đang hoạt động để gắn ảnh.');
    MN_DB.updateUnlocked_('Categories', c.category_id, { image_url: url }, actorId, reason || 'Bind category Drive image');
    return { entityType: 'CATEGORY', entityId: c.category_id, code: c.category_code, url, role: 'MAIN' };
  }
  mnAssert_(false, 'entity_type gắn ảnh chỉ hỗ trợ PRODUCT hoặc CATEGORY.');
}

function mnMediaList_(filters, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.READ');
  mnAssert_(['ADMIN', 'STAFF'].includes(principal.userType), 'Chỉ nhân viên nội bộ được xem thư viện ảnh.');
  filters = filters || {};
  const q = String(filters.query || '').trim().toLocaleLowerCase('vi');
  const scopeFilter = String(filters.scope || '').trim().toLowerCase();
  const unlinkedOnly = filters.unlinkedOnly === true;

  const products = MN_DB.all('Products');
  const categories = MN_DB.all('Categories');
  const boundByUrlOrId = {};
  const addBind = (urlOrId, ref) => {
    const val = String(urlOrId || '').trim();
    if (!val) return;
    if (!boundByUrlOrId[val]) boundByUrlOrId[val] = [];
    boundByUrlOrId[val].push(ref);
    const did = mnMediaExtractDriveId_(val);
    if (did) {
      if (!boundByUrlOrId[did]) boundByUrlOrId[did] = [];
      boundByUrlOrId[did].push(ref);
    }
  };

  const missingImageProducts = [];
  products.forEach(p => {
    if (p.main_image_url) addBind(p.main_image_url, { entityType: 'PRODUCT', entityId: p.product_id, code: p.sku, name: p.product_name, role: 'MAIN' });
    else if (String(p.status) === 'ACTIVE') {
      missingImageProducts.push({ productId: p.product_id, sku: p.sku, productName: p.product_name });
    }
    if (p.gallery_json) {
      try {
        const g = JSON.parse(p.gallery_json);
        if (Array.isArray(g)) g.forEach(u => addBind(u, { entityType: 'PRODUCT', entityId: p.product_id, code: p.sku, name: p.product_name, role: 'GALLERY' }));
      } catch (_) {}
    }
  });

  const missingImageCategories = [];
  categories.forEach(c => {
    if (c.image_url) addBind(c.image_url, { entityType: 'CATEGORY', entityId: c.category_id, code: c.category_code, name: c.category_name, role: 'MAIN' });
    else if (String(c.status) === 'ACTIVE') {
      missingImageCategories.push({ categoryId: c.category_id, categoryCode: c.category_code, categoryName: c.category_name });
    }
  });

  const allFiles = MN_DB.all('Files').filter(f =>
    String(f.mime_type || '').toLowerCase() !== 'application/json' || filters.includeAll === true
  );
  let totalBytes = 0;
  const items = [];
  allFiles.forEach(f => {
    totalBytes += Number(f.file_size_bytes || 0);
    const scope = String(f.file_name || '').split('/')[0] || 'general';
    if (scopeFilter && scope !== scopeFilter) return;
    const bindsMap = {};
    (boundByUrlOrId[String(f.file_url || '')] || []).concat(boundByUrlOrId[String(f.storage_file_id || '')] || []).forEach(b => {
      bindsMap[b.entityType + ':' + b.entityId + ':' + b.role] = b;
    });
    const boundEntities = Object.values(bindsMap);
    if (unlinkedOnly && boundEntities.length > 0) return;
    if (q && ![f.file_name, f.storage_file_id, boundEntities.map(b => b.code + ' ' + b.name).join(' ')]
      .some(v => String(v || '').toLocaleLowerCase('vi').includes(q))) return;
    items.push({
      fileId: f.file_id,
      fileName: f.file_name,
      scope: scope,
      mimeType: f.mime_type,
      storageProvider: f.storage_provider,
      storageFileId: f.storage_file_id,
      fileUrl: f.file_url || mnMediaNormalizeUrl_(f.storage_file_id),
      thumbUrl: mnMediaCdnUrl_(f.file_url || f.storage_file_id, 240),
      fileSizeBytes: f.file_size_bytes === '' || f.file_size_bytes == null ? 0 : Number(f.file_size_bytes),
      uploadedAt: f.uploaded_at || '',
      boundEntities: boundEntities
    });
  });

  items.sort((a, b) => Date.parse(b.uploadedAt || 0) - Date.parse(a.uploadedAt || 0));
  const limit = Math.min(200, Math.max(1, Number(filters.limit) || 120));
  return {
    success: true,
    config: mnMediaGetConfig_(),
    stats: {
      totalMedia: items.length,
      totalBytes: totalBytes,
      missingProductsCount: missingImageProducts.length,
      missingCategoriesCount: missingImageCategories.length
    },
    missingImageProducts: missingImageProducts.slice(0, 60),
    missingImageCategories: missingImageCategories.slice(0, 40),
    items: items.slice(0, limit)
  };
}

function mnMediaSaveDriveAsset_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  input = input || {};
  const mode = String(input.mode || 'LINK_DRIVE').toUpperCase();
  const scope = ['products', 'categories', 'promotions', 'proofs'].includes(String(input.scope || '').toLowerCase())
    ? String(input.scope).toLowerCase()
    : 'products';

  if (mode === 'CONFIGURE_FOLDER') {
    mnAuthzRequirePermission_(principal, 'SYSTEM_SETTING.MANAGE');
    mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được cấu hình thư mục Drive Media.');
    const provisioned = MN_DB.withLock(() => mnMediaEnsureFolderTreeUnlocked_(input.root_folder_id || '', principal.userId));
    return { success: true, config: provisioned.config };
  }

  if (scope === 'proofs') {
    if (!mnAuthzHasPermission_(principal, 'DELIVERY_PROOF.CREATE')) {
      mnAuthzRequirePermission_(principal, 'PRODUCT.MANAGE');
    }
  } else {
    mnAuthzRequirePermission_(principal, 'PRODUCT.MANAGE');
  }

  if (mode === 'UPLOAD') {
    const mime = String(input.mime_type || 'image/webp').toLowerCase();
    mnAssert_(MN_MEDIA_ALLOWED_MIMES.includes(mime), 'Định dạng ảnh chưa hỗ trợ; chỉ nhận WebP/JPG/PNG/AVIF/GIF.');
    const chunkIndex = Number.isInteger(Number(input.chunk_index)) ? Number(input.chunk_index) : 0;
    const totalChunks = Number.isInteger(Number(input.total_chunks)) ? Math.max(1, Number(input.total_chunks)) : 1;
    const uploadId = String(input.upload_id || ('UPL-' + mnId_().slice(0, 16))).replace(/[^A-Za-z0-9_-]/g, '');
    mnAssert_(uploadId.length >= 6, 'upload_id không hợp lệ.');
    const b64Part = String(input.base64_data || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    mnAssert_(b64Part.length > 0, 'Dữ liệu ảnh base64 không được để trống.');

    let fullBase64 = b64Part;
    if (totalChunks > 1) {
      mnAssert_(totalChunks <= 120, 'Ảnh vượt quá số mảnh tải lên cho phép.');
      mnAssert_(typeof CacheService !== 'undefined' && CacheService.getScriptCache, 'CacheService chưa sẵn sàng cho tải lên phân mảnh.');
      const cache = CacheService.getScriptCache();
      const keyOf = idx => 'MN_MEDIA_CH_' + principal.userId + '_' + uploadId + '_' + idx;
      cache.put(keyOf(chunkIndex), b64Part, MN_MEDIA_CHUNK_CACHE_TTL_SEC);
      if (chunkIndex < totalChunks - 1) {
        return { success: true, staged: true, uploadId, chunkIndex, totalChunks };
      }
      const parts = [];
      for (let i = 0; i < totalChunks; i++) {
        const piece = i === chunkIndex ? b64Part : cache.get(keyOf(i));
        mnAssert_(!!piece, 'Thiếu mảnh dữ liệu ảnh thứ ' + (i + 1) + '; vui lòng tải lại.');
        parts.push(piece);
      }
      fullBase64 = parts.join('');
    }

    const bytes = Utilities.base64Decode(fullBase64);
    mnAssert_(bytes.length > 0 && bytes.length <= MN_MEDIA_MAX_UPLOAD_BYTES, 'Kích thước ảnh sau giải mã phải <= 5 MB.');

    const subKey = mnMediaSlug_(input.sub_key || input.sku || '', scope === 'proofs' ? mnNow_().slice(0, 7) : 'general');
    const rawName = String(input.file_name || (subKey + '.' + mnMediaMimeExt_(mime)));
    const fileSlug = mnMediaSlug_(rawName.replace(/\.[^.]+$/, ''), subKey) + '.' + mnMediaMimeExt_(mime);
    const logicalKey = scope + '/' + subKey + '/' + fileSlug;
    const isPublic = scope !== 'proofs';

    return MN_DB.withLock(() => {
      const tree = mnMediaEnsureFolderTreeUnlocked_(input.root_folder_id || '', principal.userId);
      let targetFolder = tree.scopes[scope] || tree.root;
      if (subKey && subKey !== 'general') {
        targetFolder = mnMediaGetOrCreateSubfolder_(targetFolder, subKey, isPublic) || targetFolder;
      }
      const blob = Utilities.newBlob(bytes, mime, fileSlug);
      const driveFile = targetFolder.createFile(blob);
      if (isPublic && typeof driveFile.setSharing === 'function' &&
          DriveApp.Access && DriveApp.Permission && DriveApp.Access.ANYONE_WITH_LINK && DriveApp.Permission.VIEW) {
        try { driveFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (_) {}
      }
      const driveId = String(driveFile.getId());
      const cdnUrl = 'https://lh3.googleusercontent.com/d/' + driveId + '=w1200';
      const fileRow = MN_DB.insertUnlocked_('Files', {
        file_id: 'MED-' + mnOrderHash_({ driveId, logicalKey, ts: mnNow_() }).slice(0, 24).toUpperCase(),
        file_name: logicalKey,
        mime_type: mime,
        storage_provider: 'GOOGLE_DRIVE',
        storage_file_id: driveId,
        file_url: cdnUrl,
        file_size_bytes: bytes.length,
        uploaded_by: principal.userId,
        uploaded_at: mnNow_()
      }, principal.userId).data;

      let bound = null;
      if (input.bind_entity_type && input.bind_entity_id) {
        bound = mnMediaBindSingleUnlocked_(fileRow, input.bind_entity_type, input.bind_entity_id, input.bind_role || 'MAIN', principal.userId, 'Auto-bind uploaded Drive image');
        mnCatalogInvalidateStorefrontCache_();
      }
      return {
        success: true,
        file: fileRow,
        driveFileId: driveId,
        cdnUrl: cdnUrl,
        thumbUrl: mnMediaCdnUrl_(driveId, 360),
        bound: bound
      };
    });
  }

  // LINK_DRIVE: register an existing Google Drive link/ID or external HTTPS image URL
  const sourceUrl = mnCatalogText_(input.source_url || input.file_url || input.drive_id, 'liên kết hoặc Drive ID ảnh');
  const driveId = mnMediaExtractDriveId_(sourceUrl);
  const finalUrl = driveId ? ('https://lh3.googleusercontent.com/d/' + driveId + '=w1200') : sourceUrl;
  mnAssert_(/^https?:\/\//i.test(finalUrl), 'Liên kết ảnh phải là URL HTTPS hợp lệ hoặc Google Drive File ID.');

  let detectedName = String(input.file_name || '');
  let detectedMime = String(input.mime_type || 'image/webp').toLowerCase();
  let detectedBytes = Number(input.file_size_bytes || 0) || '';
  if (driveId && typeof DriveApp !== 'undefined' && typeof DriveApp.getFileById === 'function') {
    try {
      const df = DriveApp.getFileById(driveId);
      if (df) {
        if (!detectedName && typeof df.getName === 'function') detectedName = df.getName();
        if (typeof df.getMimeType === 'function' && df.getMimeType()) detectedMime = df.getMimeType();
        if (typeof df.getSize === 'function' && Number.isInteger(df.getSize())) detectedBytes = df.getSize();
        if (scope !== 'proofs' && input.make_public !== false && typeof df.setSharing === 'function' &&
            DriveApp.Access && DriveApp.Permission && DriveApp.Access.ANYONE_WITH_LINK) {
          df.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        }
      }
    } catch (_) {}
  }

  const subKey = mnMediaSlug_(input.sub_key || input.sku || '', 'linked');
  const slugName = mnMediaSlug_(detectedName || (driveId || 'img'), 'img');
  const ext = detectedMime.includes('png') ? 'png' : (detectedMime.includes('jpeg') ? 'jpg' : mnMediaMimeExt_(detectedMime));
  const logicalKey = scope + '/' + subKey + '/' + (slugName.endsWith('.' + ext) ? slugName : (slugName + '.' + ext));

  return MN_DB.withLock(() => {
    const existing = MN_DB.all('Files').find(f =>
      driveId ? String(f.storage_file_id) === driveId : String(f.file_url) === finalUrl
    );
    const fileRow = existing || MN_DB.insertUnlocked_('Files', {
      file_id: 'MED-' + mnOrderHash_({ storage: driveId || finalUrl }).slice(0, 24).toUpperCase(),
      file_name: logicalKey,
      mime_type: detectedMime || 'image/jpeg',
      storage_provider: driveId ? 'GOOGLE_DRIVE' : 'EXTERNAL_URL',
      storage_file_id: driveId || finalUrl,
      file_url: finalUrl,
      file_size_bytes: detectedBytes,
      uploaded_by: principal.userId,
      uploaded_at: mnNow_()
    }, principal.userId).data;

    let bound = null;
    if (input.bind_entity_type && input.bind_entity_id) {
      bound = mnMediaBindSingleUnlocked_(fileRow, input.bind_entity_type, input.bind_entity_id, input.bind_role || 'MAIN', principal.userId, 'Bind Drive link asset');
      mnCatalogInvalidateStorefrontCache_();
    }
    return {
      success: true,
      reused: !!existing,
      file: fileRow,
      driveFileId: driveId || '',
      cdnUrl: finalUrl,
      thumbUrl: mnMediaCdnUrl_(driveId || finalUrl, 360),
      bound: bound
    };
  });
}

function mnMediaBindToEntity_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  input = input || {};
  return MN_DB.withLock(() => {
    const results = [];
    if (input.autoMatchByFilename === true) {
      const prodsByCode = {};
      MN_DB.all('Products').filter(p => String(p.status) === 'ACTIVE').forEach(p => {
        prodsByCode[String(p.sku || '').trim().toUpperCase()] = p;
      });
      const catsByCode = {};
      MN_DB.all('Categories').filter(c => String(c.status) === 'ACTIVE').forEach(c => {
        catsByCode[String(c.category_code || '').trim().toUpperCase()] = c;
      });
      MN_DB.all('Files').filter(f => String(f.mime_type || '').startsWith('image/')).forEach(f => {
        const parts = String(f.file_name || '').split('/');
        const base = (parts[parts.length - 1] || '').replace(/\.[^.]+$/, '').toUpperCase();
        const sub = (parts.length > 1 ? parts[parts.length - 2] : '').toUpperCase();
        const prod = prodsByCode[sub] || prodsByCode[base] ||
          Object.keys(prodsByCode).map(k => prodsByCode[k]).find(p => base.indexOf(String(p.sku || '').toUpperCase()) === 0);
        if (prod && !prod.main_image_url) {
          results.push(mnMediaBindSingleUnlocked_(f, 'PRODUCT', prod.product_id, 'MAIN', principal.userId, 'Auto-match filename to SKU'));
          return;
        }
        const cat = catsByCode[sub] || catsByCode[base];
        if (cat && !cat.image_url) {
          results.push(mnMediaBindSingleUnlocked_(f, 'CATEGORY', cat.category_id, 'MAIN', principal.userId, 'Auto-match filename to Category'));
        }
      });
    } else {
      const bindings = Array.isArray(input.bindings) ? input.bindings : [];
      mnAssert_(bindings.length > 0 && bindings.length <= 200, 'Danh sách gắn ảnh phải từ 1 đến 200 mục.');
      bindings.forEach(b => {
        const f = MN_DB.byId('Files', mnCatalogText_(b.file_id, 'file_id'));
        mnAssert_(f, 'Không tìm thấy tệp media ID=' + b.file_id);
        results.push(mnMediaBindSingleUnlocked_(f, b.entity_type, b.entity_id, b.role || 'MAIN', principal.userId, b.reason || 'Bind Drive media'));
      });
    }
    if (results.length) mnCatalogInvalidateStorefrontCache_();
    return { success: true, matchedCount: results.length, bindings: results };
  });
}

function mnMediaExportManifest_(filters, principal) {
  const list = mnMediaList_(filters || {}, principal);
  return {
    success: true,
    schemaVersion: '1.0',
    appCode: MN.APP_CODE,
    exportedAt: mnNow_(),
    storageProvider: 'GOOGLE_DRIVE',
    cdnTemplates: {
      googleCdn: 'https://lh3.googleusercontent.com/d/{storageFileId}=w{width}-rw',
      workerProxy: '?action=media&id={storageFileId}&w={width}'
    },
    folderConfig: list.config,
    totalAssets: list.items.length,
    assets: list.items.map(it => ({
      fileId: it.fileId,
      logicalKey: it.fileName,
      scope: it.scope,
      mimeType: it.mimeType,
      bytes: it.fileSizeBytes,
      storageProvider: it.storageProvider,
      storageFileId: it.storageFileId,
      cdnUrl: it.fileUrl,
      uploadedAt: it.uploadedAt,
      boundEntities: it.boundEntities
    }))
  };
}

/* ================= SOURCE: gas/db/services/30_OperationsService.gs ================= */

/**
 * MN_PPTANSAIGON – Operations, Work Schedules, Sales Backlog, Notifications & Safe SystemSettings.
 */

function mnOpsIsStaffOrAdmin_(principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(
    ['ADMIN', 'STAFF'].includes(String(principal.userType || '').toUpperCase()),
    'Chỉ nhân sự nội bộ được truy cập nghiệp vụ vận hành.',
    'FORBIDDEN'
  );
}

function mnOpsGetWorkspace_(principal) {
  mnAuthzRequirePrincipal_(principal);
  const isStaff = ['ADMIN', 'STAFF'].includes(String(principal.userType || '').toUpperCase());
  const isAdmin = mnAuthzHasRole_(principal, 'ADMIN');

  const usersById = {};
  MN_DB.all('Users').forEach(u => { usersById[String(u.user_id)] = u; });

  const myNotifications = MN_DB.all('Notifications')
    .filter(n => String(n.user_id) === String(principal.userId))
    .sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))
    .slice(0, 60)
    .map(n => ({
      notificationId: n.notification_id,
      userId: n.user_id,
      notificationType: n.notification_type || '',
      title: n.title || '',
      message: n.message || '',
      entityType: n.entity_type || '',
      entityId: n.entity_id || '',
      createdAt: n.created_at || '',
      readAt: n.read_at || '',
      status: n.notification_status || 'UNREAD'
    }));
  const unreadCount = myNotifications.filter(n => n.status === 'UNREAD').length;

  if (!isStaff) {
    return {
      success: true,
      notifications: myNotifications,
      unreadCount: unreadCount,
      workSchedules: [],
      salesBacklog: [],
      submissionBatches: [],
      eligibleOrders: [],
      auditLogs: [],
      systemSettings: []
    };
  }

  const workSchedules = MN_DB.all('WorkSchedules')
    .filter(w => isAdmin || String(w.user_id) === String(principal.userId))
    .sort((a, b) => String(b.work_date || '').localeCompare(String(a.work_date || '')))
    .slice(0, 150)
    .map(w => {
      const u = usersById[String(w.user_id)] || {};
      const ap = w.approved_by ? (usersById[String(w.approved_by)] || {}) : {};
      return {
        scheduleId: w.schedule_id,
        userId: w.user_id,
        userName: u.full_name || u.username || '',
        workDate: w.work_date || '',
        shiftCode: w.shift_code || 'DAY',
        isWorkingDay: w.is_working_day === true,
        startTime: w.start_time || '',
        endTime: w.end_time || '',
        approvedBy: w.approved_by || '',
        approvedByName: ap.full_name || '',
        scheduleStatus: w.schedule_status || 'REQUESTED',
        notes: w.notes || ''
      };
    });

  const canReadBacklog = isAdmin || mnAuthzHasPermission_(principal, 'ORDER.READ') || mnAuthzHasPermission_(principal, 'REPORT.KPI.READ');
  let salesBacklog = [];
  let submissionBatches = [];
  let eligibleOrders = [];
  if (canReadBacklog) {
    const ordersById = {};
    MN_DB.all('SalesOrders').forEach(o => { ordersById[String(o.sales_order_id)] = o; });

    const prodsById = {};
    MN_DB.all('Products').forEach(p => { prodsById[String(p.product_id)] = p; });
    const itemsByOrder = {};
    MN_DB.all('SalesOrderItems').forEach(it => {
      const oid = String(it.sales_order_id);
      if (!itemsByOrder[oid]) itemsByOrder[oid] = [];
      itemsByOrder[oid].push(it);
    });

    const backlogByOrder = {};
    salesBacklog = MN_DB.all('SalesBacklog')
      .filter(b => isAdmin || String(b.sales_user_id) === String(principal.userId))
      .sort((a, b) => Date.parse(b.eligible_at || 0) - Date.parse(a.eligible_at || 0))
      .slice(0, 150)
      .map(b => {
        backlogByOrder[String(b.sales_order_id)] = b;
        const ord = ordersById[String(b.sales_order_id)] || {};
        const su = usersById[String(b.sales_user_id)] || {};
        return {
          backlogId: b.backlog_id,
          salesOrderId: b.sales_order_id,
          orderCode: ord.order_code || '',
          salesUserId: b.sales_user_id,
          salesUserName: su.full_name || su.username || '',
          eligibleQuantity: Number(b.eligible_quantity || 0),
          eligibleCartons: Number(b.eligible_cartons || 0),
          backlogStatus: b.backlog_status || '',
          eligibleAt: b.eligible_at || '',
          submittedAt: b.submitted_at || '',
          submissionBatchId: b.submission_batch_id || ''
        };
      });

    MN_DB.all('SalesBacklog').forEach(b => { backlogByOrder[String(b.sales_order_id)] = b; });

    MN_DB.all('SalesOrders').forEach(o => {
      if (String(o.delivery_status) !== 'DELIVERED') return;
      if (!isAdmin && String(o.sales_user_id || '') !== String(principal.userId)) return;
      const existing = backlogByOrder[String(o.sales_order_id)];
      if (existing && String(existing.backlog_status) !== 'PENDING') return;
      const lines = itemsByOrder[String(o.sales_order_id)] || [];
      let qty = 0, cartons = 0;
      lines.forEach(it => {
        const q = Number(it.quantity_delivered || it.quantity_confirmed || it.quantity_ordered || 0);
        const cq = Number((prodsById[String(it.product_id)] || {}).carton_quantity || 1);
        qty += q;
        cartons += cq > 0 ? Math.round((q / cq) * 100) / 100 : q;
      });
      if (qty <= 0) return;
      const su = usersById[String(o.sales_user_id || principal.userId)] || {};
      eligibleOrders.push({
        orderId: o.sales_order_id,
        orderCode: o.order_code || '',
        orderDate: o.order_date || '',
        salesUserId: o.sales_user_id || principal.userId,
        salesUserName: su.full_name || su.username || '',
        grandTotal: Number(o.grand_total || 0),
        eligibleQuantity: qty,
        eligibleCartons: Math.round(cartons * 100) / 100
      });
    });
    eligibleOrders = eligibleOrders.slice(0, 80);

    submissionBatches = MN_DB.all('SubmissionBatches')
      .filter(sb => isAdmin || String(sb.sales_user_id) === String(principal.userId) || String(sb.created_by) === String(principal.userId))
      .sort((a, b) => Date.parse(b.submitted_at || b.submission_date || 0) - Date.parse(a.submitted_at || a.submission_date || 0))
      .slice(0, 80)
      .map(sb => {
        const su = sb.sales_user_id ? (usersById[String(sb.sales_user_id)] || {}) : {};
        const ap = sb.approved_by ? (usersById[String(sb.approved_by)] || {}) : {};
        return {
          submissionBatchId: sb.submission_batch_id,
          batchCode: sb.batch_code || '',
          submissionDate: sb.submission_date || '',
          salesUserId: sb.sales_user_id || '',
          salesUserName: su.full_name || '',
          submissionMode: sb.submission_mode || 'INDIVIDUAL',
          totalOrders: Number(sb.total_orders || 0),
          totalCartons: Number(sb.total_cartons || 0),
          totalQuantity: Number(sb.total_quantity || 0),
          approvedByName: ap.full_name || '',
          submittedAt: sb.submitted_at || '',
          batchStatus: sb.batch_status || '',
          notes: sb.notes || ''
        };
      });
  }

  const auditLogs = (isAdmin || mnAuthzHasPermission_(principal, 'AUDIT.READ'))
    ? MN_DB.all('AuditLogs')
        .slice(-120)
        .reverse()
        .map(a => {
          const u = a.actor_user_id ? (usersById[String(a.actor_user_id)] || {}) : {};
          return {
            auditLogId: a.audit_log_id,
            actorName: u.full_name || u.username || a.actor_user_id || 'SYSTEM',
            moduleCode: a.module_code || '',
            entityType: a.entity_type || '',
            entityId: a.entity_id || '',
            actionCode: a.action_code || '',
            occurredAt: a.occurred_at || '',
            reason: a.reason || ''
          };
        })
    : [];

  const systemSettings = (isAdmin || mnAuthzHasPermission_(principal, 'SYSTEM_SETTING.READ'))
    ? MN_DB.all('SystemSettings')
        .filter(ss => !/(PEPPER|SECRET|PASSWORD|TOKEN|HASH|PRIVATE)/i.test(String(ss.setting_key || '')))
        .map(ss => ({
          settingId: ss.setting_id,
          settingKey: ss.setting_key || '',
          settingValue: ss.setting_value || '',
          settingGroup: ss.setting_group || '',
          description: ss.description || '',
          updatedAt: ss.updated_at || '',
          version: Number(ss.version || 1)
        }))
    : [];

  return {
    success: true,
    notifications: myNotifications,
    unreadCount: unreadCount,
    workSchedules: workSchedules,
    salesBacklog: salesBacklog,
    submissionBatches: submissionBatches,
    eligibleOrders: eligibleOrders,
    auditLogs: auditLogs,
    systemSettings: systemSettings
  };
}

function mnOpsSaveWorkSchedule_(input, principal) {
  mnOpsIsStaffOrAdmin_(principal);
  input = input || {};
  const isAdmin = mnAuthzHasRole_(principal, 'ADMIN');

  if (input.action === 'REVIEW' && input.scheduleId) {
    mnAssert_(isAdmin, 'Chỉ Admin được duyệt lịch làm việc.', 'FORBIDDEN');
    const decision = String(input.decision || input.schedule_status || '').trim().toUpperCase();
    mnAssert_(['APPROVED', 'REJECTED', 'CANCELLED'].includes(decision), 'Quyết định duyệt lịch không hợp lệ.');
    return MN_DB.withLock(() => {
      const row = MN_DB.byId('WorkSchedules', mnCatalogText_(input.scheduleId, 'lịch làm việc'));
      mnAssert_(row, 'Không tìm thấy lịch làm việc.');
      const updated = MN_DB.updateUnlocked_('WorkSchedules', row.schedule_id, {
        schedule_status: decision,
        approved_by: principal.userId,
        notes: [row.notes, String(input.notes || '').trim()].filter(Boolean).join(' · ')
      }, principal.userId, 'Duyệt lịch làm việc -> ' + decision).data;
      return { success: true, scheduleId: updated.schedule_id, status: updated.schedule_status };
    });
  }

  const targetUserId = isAdmin && input.user_id ? String(input.user_id).trim() : String(principal.userId);
  const targetUser = MN_DB.byId('Users', targetUserId);
  mnAssert_(targetUser && String(targetUser.status) === 'ACTIVE', 'Nhân sự không tồn tại hoặc đang khóa.');

  const workDate = mnCatalogText_(input.work_date || input.workDate, 'ngày làm việc').slice(0, 10);
  mnAssert_(/^\d{4}-\d{2}-\d{2}$/.test(workDate), 'Ngày làm việc phải theo định dạng YYYY-MM-DD.');
  const shiftCode = String(input.shift_code || input.shiftCode || 'DAY').trim().toUpperCase();
  const isWorking = input.is_working_day !== false && input.is_working_day !== 'false' && input.is_working_day !== '0';
  const startTime = String(input.start_time || (isWorking ? '08:00' : '')).trim();
  const endTime = String(input.end_time || (isWorking ? '17:00' : '')).trim();
  if (startTime && endTime) mnAssert_(startTime < endTime, 'Giờ kết thúc ca phải sau giờ bắt đầu.');

  return MN_DB.withLock(() => {
    const existing = MN_DB.all('WorkSchedules').find(w =>
      String(w.user_id) === targetUserId &&
      String(w.work_date).slice(0, 10) === workDate &&
      String(w.shift_code || 'DAY').toUpperCase() === shiftCode
    );
    const nextStatus = isAdmin ? String(input.schedule_status || 'APPROVED').trim().toUpperCase() : 'REQUESTED';
    mnAssert_(['REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(nextStatus), 'Trạng thái lịch không hợp lệ.');

    const patch = {
      user_id: targetUserId,
      work_date: workDate,
      shift_code: shiftCode,
      is_working_day: isWorking,
      start_time: startTime,
      end_time: endTime,
      approved_by: nextStatus === 'APPROVED' ? principal.userId : '',
      schedule_status: nextStatus,
      notes: String(input.notes || '').trim()
    };
    if (existing) {
      const updated = MN_DB.updateUnlocked_('WorkSchedules', existing.schedule_id, patch, principal.userId, 'Cập nhật lịch làm việc').data;
      return { success: true, scheduleId: updated.schedule_id, status: updated.schedule_status };
    }
    const created = MN_DB.insertUnlocked_('WorkSchedules', Object.assign({ schedule_id: mnId_() }, patch), principal.userId).data;
    return { success: true, scheduleId: created.schedule_id, status: created.schedule_status };
  });
}

function mnOpsManageBacklogBatch_(input, principal) {
  mnOpsIsStaffOrAdmin_(principal);
  mnAuthzRequirePermission_(principal, 'ORDER.READ');
  input = input || {};
  const isAdmin = mnAuthzHasRole_(principal, 'ADMIN');

  if (input.action === 'REVIEW' && input.submissionBatchId) {
    mnAssert_(isAdmin, 'Chỉ Admin được duyệt đợt nộp sản lượng Sales.', 'FORBIDDEN');
    const decision = String(input.decision || '').trim().toUpperCase();
    mnAssert_(['APPROVED', 'REJECTED'].includes(decision), 'Quyết định duyệt đợt phải là APPROVED hoặc REJECTED.');
    return MN_DB.withLock(() => {
      const batch = MN_DB.byId('SubmissionBatches', mnCatalogText_(input.submissionBatchId, 'đợt gửi sản lượng'));
      mnAssert_(batch, 'Không tìm thấy đợt gửi sản lượng.');
      MN_DB.updateUnlocked_('SubmissionBatches', batch.submission_batch_id, {
        batch_status: decision,
        approved_by: principal.userId,
        notes: [batch.notes, String(input.notes || '').trim()].filter(Boolean).join(' · ')
      }, principal.userId, 'Duyệt đợt nộp sản lượng -> ' + decision);
      MN_DB.all('SalesBacklog').filter(b => String(b.submission_batch_id) === String(batch.submission_batch_id)).forEach(b => {
        MN_DB.updateUnlocked_('SalesBacklog', b.backlog_id, {
          backlog_status: decision === 'APPROVED' ? 'APPROVED' : 'PENDING'
        }, principal.userId, 'Đồng bộ trạng thái backlog');
      });
      return { success: true, submissionBatchId: batch.submission_batch_id, status: decision };
    });
  }

  const orderIds = Array.isArray(input.orderIds)
    ? Array.from(new Set(input.orderIds.map(x => String(x || '').trim()).filter(Boolean)))
    : [];
  mnAssert_(orderIds.length > 0 && orderIds.length <= 100, 'Chọn từ 1 đến 100 đơn đã giao để nộp sản lượng.');

  return MN_DB.withLock(() => {
    const now = mnNow_();
    const today = Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyyy-MM-dd');
    const batchId = mnId_();
    const batchCode = 'SUB-' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyMMdd') + '-' + batchId.slice(0, 6).toUpperCase();
    const prodsById = {};
    MN_DB.all('Products').forEach(p => { prodsById[String(p.product_id)] = p; });
    const itemsAll = MN_DB.all('SalesOrderItems');
    const backlogsAll = MN_DB.all('SalesBacklog');
    const orderItems = {};
    itemsAll.forEach(it => {
      const oid = String(it.sales_order_id);
      if (!orderItems[oid]) orderItems[oid] = [];
      orderItems[oid].push(it);
    });

    const mode = String(input.submission_mode || 'INDIVIDUAL').trim().toUpperCase();
    mnAssert_(['INDIVIDUAL', 'CONSOLIDATED'].includes(mode), 'submission_mode phải là INDIVIDUAL hoặc CONSOLIDATED.');
    const ownerSalesId = mode === 'INDIVIDUAL'
      ? String(isAdmin && input.sales_user_id ? input.sales_user_id : principal.userId)
      : String(input.sales_user_id || '');

    let totalCartons = 0;
    let totalQuantity = 0;
    const itemRows = [];
    const newBacklogs = [];
    const updBacklogs = [];

    orderIds.forEach(oid => {
      const order = MN_DB.byId('SalesOrders', oid);
      mnAssert_(order && String(order.delivery_status) === 'DELIVERED', 'Đơn ' + oid + ' chưa giao thành công (DELIVERED).');
      const salesUid = String(order.sales_user_id || ownerSalesId || principal.userId);
      if (!isAdmin) {
        mnAssert_(salesUid === String(principal.userId), 'Bạn chỉ được nộp đơn thuộc phụ trách của mình.', 'FORBIDDEN');
      }
      const existingBl = backlogsAll.find(b => String(b.sales_order_id) === oid);
      if (existingBl) {
        mnAssert_(String(existingBl.backlog_status) === 'PENDING', 'Đơn ' + order.order_code + ' đã nộp sản lượng rồi.');
      }
      let qty = 0, cartons = 0;
      (orderItems[oid] || []).forEach(it => {
        const q = Number(it.quantity_delivered || it.quantity_confirmed || it.quantity_ordered || 0);
        const cq = Number((prodsById[String(it.product_id)] || {}).carton_quantity || 1);
        qty += q;
        cartons += cq > 0 ? (q / cq) : q;
      });
      cartons = Math.round(cartons * 100) / 100;
      totalQuantity += qty;
      totalCartons += cartons;

      itemRows.push({
        submission_item_id: mnId_(),
        submission_batch_id: batchId,
        sales_order_id: oid,
        sales_user_id: salesUid,
        quantity_submitted: qty,
        cartons_submitted: cartons,
        created_at: now
      });

      if (existingBl) {
        updBacklogs.push({
          id: existingBl.backlog_id,
          changes: {
            eligible_quantity: qty,
            eligible_cartons: cartons,
            backlog_status: 'SUBMITTED',
            submitted_at: now,
            submission_batch_id: batchId
          }
        });
      } else {
        newBacklogs.push({
          backlog_id: mnId_(),
          sales_order_id: oid,
          sales_user_id: salesUid,
          eligible_quantity: qty,
          eligible_cartons: cartons,
          backlog_status: 'SUBMITTED',
          eligible_at: order.updated_at || now,
          submitted_at: now,
          submission_batch_id: batchId
        });
      }
    });

    const batch = MN_DB.insertUnlocked_('SubmissionBatches', {
      submission_batch_id: batchId,
      batch_code: batchCode,
      submission_date: today,
      sales_user_id: ownerSalesId,
      submission_mode: mode,
      total_orders: orderIds.length,
      total_cartons: Math.round(totalCartons * 100) / 100,
      total_quantity: totalQuantity,
      created_by: principal.userId,
      approved_by: '',
      submitted_at: now,
      batch_status: 'SUBMITTED',
      export_file_url: '',
      notes: String(input.notes || '').trim()
    }, principal.userId).data;

    if (itemRows.length) MN_DB.batchInsertUnlocked_('SubmissionBatchItems', itemRows, principal.userId);
    if (newBacklogs.length) MN_DB.batchInsertUnlocked_('SalesBacklog', newBacklogs, principal.userId);
    updBacklogs.forEach(u => MN_DB.updateUnlocked_('SalesBacklog', u.id, u.changes, principal.userId, 'Link backlog to submission batch'));

    return {
      success: true,
      submissionBatchId: batch.submission_batch_id,
      batchCode: batch.batch_code,
      totalOrders: batch.total_orders,
      totalQuantity: batch.total_quantity,
      totalCartons: batch.total_cartons
    };
  });
}

function mnOpsMarkNotificationRead_(notificationId, markAll, principal) {
  mnAuthzRequirePrincipal_(principal);
  return MN_DB.withLock(() => {
    const now = mnNow_();
    let count = 0;
    if (markAll === true) {
      MN_DB.all('Notifications')
        .filter(n => String(n.user_id) === String(principal.userId) && String(n.notification_status) === 'UNREAD')
        .forEach(n => {
          MN_DB.updateUnlocked_('Notifications', n.notification_id, {
            notification_status: 'READ',
            read_at: now
          }, principal.userId, 'Mark all notifications read');
          count++;
        });
      return { success: true, markedCount: count };
    }
    const row = MN_DB.byId('Notifications', mnCatalogText_(notificationId, 'mã thông báo'));
    mnAssert_(row && String(row.user_id) === String(principal.userId), 'Không tìm thấy thông báo hợp lệ.', 'FORBIDDEN');
    if (String(row.notification_status) !== 'READ') {
      MN_DB.updateUnlocked_('Notifications', row.notification_id, {
        notification_status: 'READ',
        read_at: now
      }, principal.userId, 'Mark notification read');
      count = 1;
    }
    return { success: true, notificationId: row.notification_id, markedCount: count };
  });
}

function mnOpsSaveSystemSetting_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'SYSTEM_SETTING.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được sửa cấu hình hệ thống.', 'FORBIDDEN');
  input = input || {};
  const settingKey = mnCatalogText_(input.setting_key || input.settingKey, 'khóa cấu hình').toUpperCase();
  mnAssert_(
    !/(PEPPER|SECRET|PASSWORD|TOKEN|KEY_HASH|PRIVATE)/i.test(settingKey),
    'Không được chỉnh sửa khóa bảo mật qua API cấu hình công khai.',
    'FORBIDDEN'
  );
  const rawVal = input.setting_value !== undefined ? input.setting_value : input.settingValue;
  mnAssert_(rawVal !== undefined && rawVal !== null, 'Thiếu giá trị cấu hình.');
  let jsonVal = '';
  if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim();
    try {
      JSON.parse(trimmed);
      jsonVal = trimmed;
    } catch (_) {
      jsonVal = JSON.stringify(trimmed);
    }
  } else {
    jsonVal = JSON.stringify(rawVal);
  }
  const settingGroup = mnCatalogText_(input.setting_group || input.settingGroup || 'GENERAL', 'nhóm cấu hình').toUpperCase();
  const desc = String(input.description || '').trim();

  return MN_DB.withLock(() => {
    const now = mnNow_();
    const existing = MN_DB.all('SystemSettings').find(r => String(r.setting_key).toUpperCase() === settingKey);
    if (existing) {
      const updated = MN_DB.updateUnlocked_('SystemSettings', existing.setting_id, {
        setting_value: jsonVal,
        setting_group: settingGroup,
        description: desc || existing.description || '',
        updated_by: principal.userId,
        updated_at: now,
        version: Number(existing.version || 0) + 1
      }, principal.userId, 'Update SystemSetting ' + settingKey).data;
      if (typeof mnCatalogInvalidateStorefrontCache_ === 'function') mnCatalogInvalidateStorefrontCache_();
      return { success: true, settingId: updated.setting_id, settingKey: updated.setting_key, version: updated.version };
    }
    const created = MN_DB.insertUnlocked_('SystemSettings', {
      setting_id: mnId_(),
      setting_key: settingKey,
      setting_value: jsonVal,
      setting_group: settingGroup,
      description: desc,
      updated_by: principal.userId,
      updated_at: now,
      version: 1
    }, principal.userId).data;
    if (typeof mnCatalogInvalidateStorefrontCache_ === 'function') mnCatalogInvalidateStorefrontCache_();
    return { success: true, settingId: created.setting_id, settingKey: created.setting_key, version: created.version };
  });
}

/* ================= SOURCE: gas/db/services/31_KiotVietWorkspaceService.gs ================= */

/**
 * MN_PPTANSAIGON – KiotViet Sync Workspace, Customer JSON Staging, Links & Note Reviews.
 */

function mnKvStartCustomerImportForPrincipal_(options, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'KV_IMPORT.STAGE');
  const opts = Object.assign({}, options || {}, {
    actorId: principal.userId,
    importMethod: (options && options.importMethod) || 'MANUAL'
  });
  return mnKvStartCustomerImport(opts);
}

function mnKvStageCustomerRowsForPrincipal_(batchId, rawRows, options, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'KV_IMPORT.STAGE');
  mnAssert_(!!batchId, 'Thiếu batchId import khách hàng KiotViet.');
  mnAssert_(Array.isArray(rawRows) && rawRows.length > 0 && rawRows.length <= 200,
    'Dữ liệu staging mỗi lần phải từ 1 đến 200 dòng.');
  const opts = Object.assign({}, options || {}, { actorId: principal.userId });
  return mnKvStageCustomerRows(batchId, rawRows, opts);
}

function mnKvCreateCustomerLinkForPrincipal_(kvCustomerId, customerId, matchMethod, confidence, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'KV_CUSTOMER_LINK.REVIEW');
  const src = MN_DB.byId('KVSourceCustomers', mnCatalogText_(kvCustomerId, 'khách nguồn KiotViet'));
  mnAssert_(src && String(src.source_scope_code) === 'MN_PPTANSAIGON', 'Khách nguồn KiotViet không hợp lệ.');
  const crm = MN_DB.byId('Customers', mnCatalogText_(customerId, 'khách CRM nội bộ'));
  mnAssert_(crm, 'Không tìm thấy khách hàng CRM.');
  const method = String(matchMethod || 'MANUAL').trim().toUpperCase();
  mnAssert_(['MANUAL', 'PHONE', 'TAX_CODE', 'NAME_ADDRESS', 'OTHER'].includes(method), 'match_method không hợp lệ.');
  return mnKvCreatePendingCustomerLink(src.kv_customer_id, crm.customer_id, method, confidence, principal.userId);
}

function mnKvReviewNoteForPrincipal_(noteReviewId, decision, reviewNote, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'KV_SOURCE.READ');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN') || mnAuthzHasPermission_(principal, 'KV_IMPORT.AUDIT'),
    'Không đủ quyền duyệt ghi chú KiotViet.', 'FORBIDDEN');
  const nextStatus = String(decision || '').trim().toUpperCase();
  mnAssert_(['APPROVED', 'REJECTED', 'NEEDS_CLARIFICATION'].includes(nextStatus),
    'Trạng thái duyệt ghi chú phải là APPROVED, REJECTED hoặc NEEDS_CLARIFICATION.');
  return MN_DB.withLock(() => {
    const row = MN_DB.byId('KVNoteReviews', mnCatalogText_(noteReviewId, 'ghi chú KiotViet'));
    mnAssert_(row, 'Không tìm thấy KVNoteReviews.');
    const updated = MN_DB.updateUnlocked_('KVNoteReviews', row.note_review_id, {
      review_status: nextStatus,
      reviewed_by: principal.userId,
      reviewed_at: mnNow_(),
      review_note: String(reviewNote || '').trim()
    }, principal.userId, 'Review KiotViet note -> ' + nextStatus).data;
    return { success: true, noteReviewId: updated.note_review_id, reviewStatus: updated.review_status };
  });
}

function mnKvGetWorkspaceForPrincipal_(filters, principal) {
  mnAuthzRequirePrincipal_(principal);
  if (!mnAuthzHasRole_(principal, 'ADMIN')) {
    const ok = mnAuthzHasPermission_(principal, 'KV_SOURCE.READ') ||
      mnAuthzHasPermission_(principal, 'KV_IMPORT.AUDIT') ||
      mnAuthzHasPermission_(principal, 'KV_CUSTOMER_LINK.REVIEW');
    mnAssert_(ok, 'Bạn chưa được cấp quyền xem dữ liệu đồng bộ KiotViet.', 'FORBIDDEN');
  }

  const usersById = {};
  MN_DB.all('Users').forEach(u => { usersById[String(u.user_id)] = u; });

  const batches = MN_DB.all('KVImportBatches')
    .filter(b => String(b.source_scope_code) === 'MN_PPTANSAIGON')
    .sort((a, b) => Date.parse(b.started_at || 0) - Date.parse(a.started_at || 0))
    .slice(0, 40)
    .map(b => ({
      batchId: b.import_batch_id,
      importMethod: b.import_method || '',
      startedAt: b.started_at || '',
      completedAt: b.completed_at || '',
      totalRecords: Number(b.total_records || 0),
      successCount: Number(b.success_count || 0),
      changedCount: Number(b.changed_count || 0),
      unchangedCount: Number(b.unchanged_count || 0),
      errorCount: Number(b.error_count || 0),
      batchStatus: b.batch_status || '',
      errorDetailsJson: b.error_details_json || '',
      initiatedByName: (usersById[String(b.initiated_by)] || {}).full_name || ''
    }));

  const crmById = {};
  MN_DB.all('Customers').forEach(c => { crmById[String(c.customer_id)] = c; });
  const kvCustById = {};
  MN_DB.all('KVSourceCustomers').forEach(kc => { kvCustById[String(kc.kv_customer_id)] = kc; });

  const linksByKvCust = {};
  const customerLinks = MN_DB.all('KVCustomerLinks')
    .slice()
    .sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))
    .slice(0, 150)
    .map(lk => {
      const kc = kvCustById[String(lk.kv_customer_id)] || {};
      const crm = crmById[String(lk.customer_id)] || {};
      if (!linksByKvCust[String(lk.kv_customer_id)] || lk.link_status === 'APPROVED') {
        linksByKvCust[String(lk.kv_customer_id)] = lk.link_status;
      }
      return {
        linkId: lk.customer_link_id,
        kvCustomerId: lk.kv_customer_id,
        sourceCustomerCode: kc.source_customer_code || '',
        sourceCustomerName: kc.source_customer_name || '',
        sourcePhone: kc.source_phone || '',
        customerId: lk.customer_id,
        customerCode: crm.customer_code || '',
        customerName: crm.customer_name || '',
        linkStatus: lk.link_status || '',
        matchMethod: lk.match_method || '',
        matchConfidence: lk.match_confidence === '' || lk.match_confidence == null ? '' : Number(lk.match_confidence),
        reviewNote: lk.review_note || '',
        createdAt: lk.created_at || '',
        reviewedAt: lk.reviewed_at || ''
      };
    });

  const sourceCustomers = MN_DB.all('KVSourceCustomers')
    .filter(kc => String(kc.source_scope_code) === 'MN_PPTANSAIGON')
    .sort((a, b) => Date.parse(b.last_imported_at || 0) - Date.parse(a.last_imported_at || 0))
    .slice(0, 150)
    .map(kc => ({
      kvCustomerId: kc.kv_customer_id,
      sourceCustomerCode: kc.source_customer_code || '',
      sourceCustomerName: kc.source_customer_name || '',
      sourcePhone: kc.source_phone || '',
      sourceAddress: kc.source_address || '',
      sourceGroup: kc.source_customer_group || '',
      currentReceivable: Number(kc.source_current_receivable || 0),
      totalSales: Number(kc.source_total_sales || 0),
      sourceStatus: kc.source_status || '',
      lastImportedAt: kc.last_imported_at || '',
      linkStatus: linksByKvCust[String(kc.kv_customer_id)] || 'UNLINKED'
    }));

  const itemsCountByOrder = {};
  const inboundByItem = {};
  MN_DB.all('InboundReservations').forEach(ir => {
    if (['RELEASED', 'CANCELLED'].includes(String(ir.reservation_status))) return;
    inboundByItem[String(ir.kv_item_id)] = (inboundByItem[String(ir.kv_item_id)] || 0) + Number(ir.quantity_committed || 0);
  });
  const kvOrdersById = {};
  MN_DB.all('KVSourceOrders').forEach(ko => { kvOrdersById[String(ko.kv_order_id)] = ko; });
  MN_DB.all('KVSourceItems').forEach(ki => {
    itemsCountByOrder[String(ki.kv_order_id)] = (itemsCountByOrder[String(ki.kv_order_id)] || 0) + 1;
  });

  const sourceOrders = MN_DB.all('KVSourceOrders')
    .filter(ko => String(ko.source_scope_code) === 'MN_PPTANSAIGON')
    .sort((a, b) => Date.parse(b.last_imported_at || 0) - Date.parse(a.last_imported_at || 0))
    .slice(0, 150)
    .map(ko => ({
      kvOrderId: ko.kv_order_id,
      sourceOrderCode: ko.source_order_code || ko.source_order_id || '',
      sourceCreatedAt: ko.source_created_at || '',
      sourceStatus: ko.source_status || '',
      sourceCustomerId: ko.source_customer_id || '',
      sourceCustomerName: ko.source_customer_name || '',
      totalAmount: Number(ko.source_total_amount || 0),
      paidAmount: Number(ko.source_paid_amount || 0),
      itemCount: itemsCountByOrder[String(ko.kv_order_id)] || 0,
      lastImportedAt: ko.last_imported_at || ''
    }));

  const sourceItems = MN_DB.all('KVSourceItems')
    .filter(ki => kvOrdersById[String(ki.kv_order_id)] && String(kvOrdersById[String(ki.kv_order_id)].source_scope_code) === 'MN_PPTANSAIGON')
    .slice(-200)
    .reverse()
    .map(ki => {
      const ko = kvOrdersById[String(ki.kv_order_id)] || {};
      const qty = Number(ki.source_quantity || 0);
      const committed = inboundByItem[String(ki.kv_item_id)] || 0;
      return {
        kvItemId: ki.kv_item_id,
        kvOrderId: ki.kv_order_id,
        sourceOrderCode: ko.source_order_code || ko.source_order_id || '',
        sourceSku: ki.source_sku || '',
        sourceProductName: ki.source_product_name || '',
        sourceUnit: ki.source_unit || '',
        sourceQuantity: qty,
        committedQty: committed,
        availableInboundQty: Math.max(0, qty - committed),
        sourceLineTotal: Number(ki.source_line_total || 0)
      };
    });

  const noteReviews = MN_DB.all('KVNoteReviews')
    .slice(-100)
    .reverse()
    .map(nr => {
      const ko = kvOrdersById[String(nr.kv_order_id)] || {};
      return {
        noteReviewId: nr.note_review_id,
        kvOrderId: nr.kv_order_id,
        sourceOrderCode: ko.source_order_code || ko.source_order_id || '',
        kvItemId: nr.kv_item_id || '',
        noteScope: nr.note_scope || '',
        rawNoteText: nr.raw_note_text || '',
        suggestedCategory: nr.suggested_category || '',
        reviewStatus: nr.review_status || 'PENDING',
        reviewNote: nr.review_note || ''
      };
    });

  return {
    success: true,
    batches: batches,
    sourceCustomers: sourceCustomers,
    customerLinks: customerLinks,
    sourceOrders: sourceOrders,
    sourceItems: sourceItems,
    noteReviews: noteReviews,
    customerHeaders: Array.from(MN_KV_CUSTOMER_SOURCE_HEADERS),
    orderHeaders: Array.from(MN_KV_ORDER_SOURCE_HEADERS)
  };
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
