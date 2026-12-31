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
  _tzCache: '',
  _journalRows: {},
  _dirtyInLock: false,
  _inLock: false,
  _pendingInvalidationTables: null,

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
      this._tzCache = '';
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
          if (d) this._normalizeDateFieldsInRow_(d, o);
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

  /** Read-only snapshot reference without per-row cloning. Callers MUST NOT mutate returned rows. */
  allReadOnly(table) {
    return this._allRaw_(table);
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
    const d = MN_SCHEMA._tables[table] || null;
    const rows = values.filter(r => r.some(v => v !== '' && v !== null)).map(r => {
      const o = {};
      for (let i = 0; i < headers.length; i++) o[headers[i]] = r[i];
      if (d) this._normalizeDateFieldsInRow_(d, o);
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
  _dateTimeZone_() {
    if (this._tzCache) return this._tzCache;
    try {
      const ss = mnDb_();
      if (ss && typeof ss.getSpreadsheetTimeZone === 'function') {
        const tz = ss.getSpreadsheetTimeZone();
        if (tz) { this._tzCache = tz; return tz; }
      }
    } catch (_) {}
    try {
      if (typeof Session !== 'undefined' && typeof Session.getScriptTimeZone === 'function') {
        const tz = Session.getScriptTimeZone();
        if (tz) { this._tzCache = tz; return tz; }
      }
    } catch (_) {}
    this._tzCache = MN.DEFAULT_TIMEZONE || 'Asia/Ho_Chi_Minh';
    return this._tzCache;
  },

  _normalizeDateCell_(value) {
    if (value === null || value === undefined || value === '') return value;
    if (typeof value === 'string') {
      const s = value.trim();
      if (!s) return '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const ms = Date.parse(s);
      if (!isNaN(ms)) {
        const d = new Date(ms);
        return typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function'
          ? Utilities.formatDate(d, this._dateTimeZone_(), 'yyyy-MM-dd')
          : s.slice(0, 10);
      }
      return s;
    }
    if (value instanceof Date && !isNaN(value.getTime())) {
      return typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function'
        ? Utilities.formatDate(value, this._dateTimeZone_(), 'yyyy-MM-dd')
        : value.toISOString().slice(0, 10);
    }
    return value;
  },

  _normalizeDateFieldsInRow_(d, row) {
    if (!d || !row) return;
    const cols = d.columns;
    for (let i = 0; i < cols.length; i++) {
      const col = cols[i];
      if (col.type !== 'DATE') continue;
      const v = row[col.name];
      if (v === '' || v === null || v === undefined) continue;
      row[col.name] = this._normalizeDateCell_(v);
    }
  },

  normalizeTextColumns_(table, row) {
    const d = MN_SCHEMA.table(table);
    d.columns.forEach(column => {
      const value = row[column.name];
      if (value === null || value === undefined || value === '') return;
      if (column.type === 'DATE') {
        row[column.name] = this._normalizeDateCell_(value);
        return;
      }
      if (!['ID', 'TEXT', 'URL'].includes(column.type)) return;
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
    const isText = col => ['ID', 'TEXT', 'URL', 'JSON', 'DATE'].includes(col.type);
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
  _uniqueKey_(row, fields, treatEmptyAsBlank) {
    const vals = new Array(fields.length);
    for (let i = 0; i < fields.length; i++) {
      const v = row[fields[i]];
      if (!treatEmptyAsBlank && (v === '' || v === null || v === undefined)) return null;
      vals[i] = String(v ?? '');
    }
    return JSON.stringify(vals);
  },

  _buildUniqueIndexes_(d, rows) {
    const uniqueRules = d.unique || [];
    const uniqueActiveRules = d.uniqueActive || [];
    const uniqueSets = uniqueRules.map(fields => {
      const set = new Set();
      for (let i = 0; i < rows.length; i++) {
        const k = this._uniqueKey_(rows[i], fields, false);
        if (k !== null) set.add(k);
      }
      return set;
    });
    const uniqueActiveSets = uniqueActiveRules.map(rule => {
      const set = new Set();
      for (let i = 0; i < rows.length; i++) {
        if (rows[i][rule.activeColumn] !== rule.activeValue) continue;
        const k = this._uniqueKey_(rows[i], rule.columns, true);
        if (k !== null) set.add(k);
      }
      return set;
    });
    return { uniqueRules, uniqueSets, uniqueActiveRules, uniqueActiveSets };
  },

  _checkForeignKeysAndValidate_(table, d, row) {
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

  _notifyTableChanged_(table) {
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
    if (typeof mnDebtHandoverInvalidateForTable_ === 'function') {
      mnDebtHandoverInvalidateForTable_(table);
    }
  },

  _flushInvalidations_() {
    const pending = this._pendingInvalidationTables;
    this._pendingInvalidationTables = null;
    if (!pending || !pending.size) return;
    pending.forEach(t => this._notifyTableChanged_(t));
  },

  withLock(callback) {
    return mnWithLock_(() => {
      this.clearDataCache();
      this._dirtyInLock = false;
      this._inLock = true;
      this._pendingInvalidationTables = new Set();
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
        this._inLock = false;
        if (succeeded) {
          this._flushInvalidations_();
        } else {
          this._pendingInvalidationTables = null;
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
    if (this._inLock && this._pendingInvalidationTables) {
      this._pendingInvalidationTables.add(table);
    } else {
      this._notifyTableChanged_(table);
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
    const stagedPkSet = new Set();
    const uIdx = this._buildUniqueIndexes_(d, existingRows);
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

      const pkStr = String(row[d.pk]);
      mnAssert_(!pkMap[pkStr] && !stagedPkSet.has(pkStr),
        'Vi phạm PRIMARY KEY ' + table + ': ' + d.pk + '=' + row[d.pk]);

      for (let u = 0; u < uIdx.uniqueRules.length; u++) {
        const key = this._uniqueKey_(row, uIdx.uniqueRules[u], false);
        if (key !== null) {
          mnAssert_(!uIdx.uniqueSets[u].has(key),
            'Vi phạm UNIQUE ' + table + ': ' + uIdx.uniqueRules[u].join(' + '));
        }
      }
      for (let u = 0; u < uIdx.uniqueActiveRules.length; u++) {
        const rule = uIdx.uniqueActiveRules[u];
        if (row[rule.activeColumn] !== rule.activeValue) continue;
        const key = this._uniqueKey_(row, rule.columns, true);
        if (key !== null) {
          mnAssert_(!uIdx.uniqueActiveSets[u].has(key),
            'Vi phạm UNIQUE ACTIVE ' + table + ': ' + rule.columns.join(' + '));
        }
      }
      this._checkForeignKeysAndValidate_(table, d, row);

      stagedPkSet.add(pkStr);
      for (let u = 0; u < uIdx.uniqueRules.length; u++) {
        const key = this._uniqueKey_(row, uIdx.uniqueRules[u], false);
        if (key !== null) uIdx.uniqueSets[u].add(key);
      }
      for (let u = 0; u < uIdx.uniqueActiveRules.length; u++) {
        const rule = uIdx.uniqueActiveRules[u];
        if (row[rule.activeColumn] === rule.activeValue) {
          const key = this._uniqueKey_(row, rule.columns, true);
          if (key !== null) uIdx.uniqueActiveSets[u].add(key);
        }
      }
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
    const uIdx = this._buildUniqueIndexes_(d, baseRows);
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

      // Maintain unique indexes incrementally in O(1) per row.
      const removedUnique = [];
      for (let u = 0; u < uIdx.uniqueRules.length; u++) {
        const oldKey = this._uniqueKey_(old, uIdx.uniqueRules[u], false);
        if (oldKey !== null && uIdx.uniqueSets[u].delete(oldKey)) {
          removedUnique.push([u, oldKey]);
        }
        const newKey = this._uniqueKey_(next, uIdx.uniqueRules[u], false);
        if (newKey !== null && uIdx.uniqueSets[u].has(newKey)) {
          for (let r = 0; r < removedUnique.length; r++) uIdx.uniqueSets[removedUnique[r][0]].add(removedUnique[r][1]);
          mnAssert_(false, 'Vi phạm UNIQUE ' + table + ': ' + uIdx.uniqueRules[u].join(' + '));
        }
      }
      const removedActive = [];
      for (let u = 0; u < uIdx.uniqueActiveRules.length; u++) {
        const rule = uIdx.uniqueActiveRules[u];
        if (old[rule.activeColumn] === rule.activeValue) {
          const oldKey = this._uniqueKey_(old, rule.columns, true);
          if (oldKey !== null && uIdx.uniqueActiveSets[u].delete(oldKey)) {
            removedActive.push([u, oldKey]);
          }
        }
        if (next[rule.activeColumn] === rule.activeValue) {
          const newKey = this._uniqueKey_(next, rule.columns, true);
          if (newKey !== null && uIdx.uniqueActiveSets[u].has(newKey)) {
            for (let r = 0; r < removedUnique.length; r++) uIdx.uniqueSets[removedUnique[r][0]].add(removedUnique[r][1]);
            for (let r = 0; r < removedActive.length; r++) uIdx.uniqueActiveSets[removedActive[r][0]].add(removedActive[r][1]);
            mnAssert_(false, 'Vi phạm UNIQUE ACTIVE ' + table + ': ' + rule.columns.join(' + '));
          }
        }
      }
      this._checkForeignKeysAndValidate_(table, d, next);

      for (let u = 0; u < uIdx.uniqueRules.length; u++) {
        const newKey = this._uniqueKey_(next, uIdx.uniqueRules[u], false);
        if (newKey !== null) uIdx.uniqueSets[u].add(newKey);
      }
      for (let u = 0; u < uIdx.uniqueActiveRules.length; u++) {
        const rule = uIdx.uniqueActiveRules[u];
        if (next[rule.activeColumn] === rule.activeValue) {
          const newKey = this._uniqueKey_(next, rule.columns, true);
          if (newKey !== null) uIdx.uniqueActiveSets[u].add(newKey);
        }
      }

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

    // Coalesce contiguous physical rows into single range setValues() RPCs.
    const latestByRow = Object.create(null);
    for (let i = 0; i < stagedList.length; i++) {
      latestByRow[stagedList[i].physicalRow] = stagedList[i];
    }
    const sortedRows = Object.keys(latestByRow).map(Number).sort((a, b) => a - b);
    let runStart = 0;
    while (runStart < sortedRows.length) {
      let runEnd = runStart;
      while (runEnd + 1 < sortedRows.length && sortedRows[runEnd + 1] === sortedRows[runEnd] + 1) {
        runEnd++;
      }
      const startPhysical = sortedRows[runStart];
      const runMatrix = [];
      for (let k = runStart; k <= runEnd; k++) {
        const nextRow = latestByRow[sortedRows[k]].next;
        runMatrix.push(headers.map(h => nextRow[h] ?? ''));
      }
      sh.getRange(startPhysical, 1, runMatrix.length, headers.length).setValues(runMatrix);
      runStart = runEnd + 1;
    }

    for (let i = 0; i < stagedList.length; i++) {
      const item = stagedList[i];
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
