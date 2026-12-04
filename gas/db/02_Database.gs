/**
 * Layer 2: Google Sheets repository adapter.
 * Business services must use this API, never SpreadsheetApp directly.
 *
 * Note: Sheets has no native transaction/foreign key/unique constraints.
 * This adapter validates under ScriptLock and writes a recovery journal.
 */
const MN_DB = {
  _cache: {},
  _pkCache: {},
  _rowIndexCache: {},
  _headerCache: {},
  _sheetCache: {},
  _cacheDbId: '',
  _journalRows: {},

  _ensureCacheScope_() {
    const id = mnDbId_();
    if (this._cacheDbId !== id) {
      this._cache = {};
      this._pkCache = {};
      this._rowIndexCache = {};
      this._headerCache = {};
      this._sheetCache = {};
      this._journalRows = {};
      this._cacheDbId = id;
    }
  },

  clearDataCache(table) {
    if (table) {
      delete this._cache[table];
      delete this._pkCache[table];
      delete this._rowIndexCache[table];
      return;
    }
    this._cache = {};
    this._pkCache = {};
    this._rowIndexCache = {};
  },

  clearCache(table) {
    if (table) {
      this.clearDataCache(table);
      return;
    }
    this._cache = {};
    this._pkCache = {};
    this._rowIndexCache = {};
    this._headerCache = {};
    this._sheetCache = {};
    this._journalRows = {};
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

  all(table) {
    this._ensureCacheScope_();
    if (!this._cache[table]) {
      const sh = this.sheet(table), headers = this.headers(table);
      const d = MN_SCHEMA._tables[table] || null;
      const pkColIdx = d ? headers.indexOf(d.pk) : -1;
      const rowIdx = Object.create(null);
      const lastRow = sh.getLastRow();
      if (lastRow <= 1) {
        this._cache[table] = [];
      } else {
        const raw = sh.getRange(2, 1, lastRow - 1, headers.length).getValues();
        const rows = [];
        for (let i = 0; i < raw.length; i++) {
          const r = raw[i];
          if (!r.some(v => v !== '' && v !== null)) continue;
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
    }
    return this._cache[table].map(r => Object.assign({}, r));
  },

  /** Bounded read page for archive/export jobs; offset counts physical data rows. */
  page(table, offset, limit) {
    const sh=this.sheet(table),headers=this.headers(table);
    const totalRows=Math.max(0,sh.getLastRow()-1);
    const start=Math.max(0,Math.floor(Number(offset)||0));
    const size=Math.max(1,Math.min(2000,Math.floor(Number(limit)||1000)));
    const count=Math.max(0,Math.min(size,totalRows-start));
    if(!count) return {rows:[],offset:start,nextOffset:start,totalRows,hasMore:false};
    const values=sh.getRange(start+2,1,count,headers.length).getValues();
    const rows=values.filter(r=>r.some(v=>v!==''&&v!==null)).map(r=>{
      const o={};headers.forEach((h,i)=>o[h]=r[i]);return o;
    });
    const nextOffset=start+count;
    return {rows,offset:start,nextOffset,totalRows,hasMore:nextOffset<totalRows};
  },

  byId(table, id) {
    if (id === '' || id === null || id === undefined) return null;
    this._ensureCacheScope_();
    const d = MN_SCHEMA.table(table);
    if (!this._cache[table]) this.all(table);
    if (!this._pkCache[table]) {
      const idx = Object.create(null);
      const rows = this._cache[table];
      for (let i = 0; i < rows.length; i++) {
        idx[String(rows[i][d.pk])] = rows[i];
      }
      this._pkCache[table] = idx;
    }
    const hit = this._pkCache[table][String(id)];
    return hit ? Object.assign({}, hit) : null;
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
      const duplicate = existingRows.some(old => {
        if (excludeId !== undefined && excludeId !== null && String(old[d.pk]) === String(excludeId)) return false;
        return old[rule.activeColumn] === rule.activeValue &&
          rule.columns.every(f => String(old[f] ?? '') === String(row[f] ?? ''));
      });
      mnAssert_(!duplicate, 'Vi phạm UNIQUE ACTIVE ' + table + ': ' + rule.columns.join(' + '));
    });

    const foreignRowsCache = {};
    (d.foreignKeys || []).forEach(fk => {
      const value = row[fk.column];
      if (value === '' || value === null || value === undefined) {
        mnAssert_(fk.nullable, 'Thiếu FK: ' + table + '.' + fk.column);
        return;
      }
      const parentDef = MN_SCHEMA.table(fk.table);
      if (!foreignRowsCache[fk.table]) foreignRowsCache[fk.table] = this.all(fk.table);
      mnAssert_(foreignRowsCache[fk.table].some(p => String(p[fk.ref]) === String(value)),
        'FK không tồn tại: ' + table + '.' + fk.column + ' → ' + fk.table + '.' + fk.ref);
      mnAssert_(parentDef.columns.some(c => c.name === fk.ref), 'FK đích không có trong schema.');
    });
    if (typeof d.validate === 'function') d.validate(row, this);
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

  /**
   * Force identifier/text columns to Plain text in contiguous spans before writing.
   * Reduces per-cell RPC overhead while preserving non-text column number formats.
   */
  formatTextColumns_(table, rowNumber) {
    const d = MN_SCHEMA.table(table), sh = this.sheet(table);
    const cols = d.columns;
    const isText = col => ['ID', 'TEXT', 'URL', 'JSON'].includes(col.type);
    let start = 0;
    while (start < cols.length) {
      if (!isText(cols[start])) { start++; continue; }
      let end = start + 1;
      while (end < cols.length && isText(cols[end])) end++;
      sh.getRange(rowNumber, start + 1, 1, end - start).setNumberFormat('@');
      start = end;
    }
  },

  /**
   * Execute a compound domain operation under the ScriptLock.
   * Clears only row-data caches upon acquiring the lock (keeping Spreadsheet
   * connection, sheet handles, and row-1 headers warm across lock acquisitions).
   * Call only insertUnlocked_/updateUnlocked_ from inside this callback.
   */
  withLock(callback) {
    return mnWithLock_(() => {
      this.clearDataCache();
      return callback();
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
    if (physicalRowNumber >= 2) this._rowIndexCache[table][pkKey] = physicalRowNumber;
    if ((table === 'Roles' || table === 'Permissions' || table === 'RolePermissions') &&
        typeof mnAuthzInvalidateCatalogCache_ === 'function') {
      mnAuthzInvalidateCatalogCache_();
    }
    if ((table === 'Categories' || table === 'Units' || table === 'Products' ||
         table === 'PriceLists' || table === 'PriceListItems' ||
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
    const headers = this.headers(table);
    mnAssert_(headers.length === cols.length && headers.every((h, i) => h === cols[i]),
      'Header không khớp schema tại ' + table + '. Cần migration, không tự ghi lệch cột.', 'INTERNAL_ERROR');

    const journalId = this.journalStart_('INSERT', table, row[d.pk], row);
    const targetSheet = this.sheet(table);
    const targetRow = targetSheet.getLastRow() + 1;
    if (targetRow > targetSheet.getMaxRows()) {
      targetSheet.insertRowsAfter(targetSheet.getMaxRows(), targetRow - targetSheet.getMaxRows());
    }
    this.formatTextColumns_(table, targetRow);
    targetSheet.getRange(targetRow, 1, 1, headers.length)
      .setValues([headers.map(h => row[h] === undefined ? '' : row[h])]);
    this._cacheUpsertRow_(table, d.pk, row, targetRow);
    this.journalFinish_(journalId, 'COMMITTED');

    const result = {success:true,id:row[d.pk],data:row};
    if (requestKey) this.idempotencyPut_(requestKey,result);
    this.audit_(actorId,table,row[d.pk],'INSERT',null,row);
    return result;
  },

  updateUnlocked_(table, id, changes, actorId, reason) {
    const d = MN_SCHEMA.table(table);
    mnAssert_(!d.appendOnly,'Bảng append-only không cho update: '+table, 'CONFLICT');
    const sh=this.sheet(table),headers=this.headers(table);
    const old=this.byId(table,id);
    mnAssert_(old,'Không tìm thấy '+table+' ID='+id, 'NOT_FOUND');
    const next=Object.assign({},old,changes||{});
    next[d.pk]=old[d.pk];
    if(headers.includes('updated_at')) next.updated_at=mnNow_();
    if(headers.includes('updated_by') && actorId) next.updated_by=actorId;
    this.normalizeTextColumns_(table,next);
    this.validate(table,next,id);
    const pkIndex=headers.indexOf(d.pk);
    const lastRow=sh.getLastRow();
    let physicalRow=-1;
    const hintRow=this._rowIndexCache[table]?this._rowIndexCache[table][String(id)]:0;
    if(hintRow>=2&&hintRow<=lastRow){
      if(String(sh.getRange(hintRow,pkIndex+1).getValue())===String(id)) physicalRow=hintRow;
    }
    if(physicalRow<0&&lastRow>=2){
      const pkCol=sh.getRange(2,pkIndex+1,lastRow-1,1).getValues();
      const idx=pkCol.findIndex(r=>String(r[0])===String(id));
      if(idx>=0) physicalRow=idx+2;
    }
    mnAssert_(physicalRow>=2,'Không xác định được dòng dữ liệu cần cập nhật.', 'NOT_FOUND');
    const journalId=this.journalStart_('UPDATE',table,id,{before:old,after:next});
    this.formatTextColumns_(table,physicalRow);
    sh.getRange(physicalRow,1,1,headers.length).setValues([headers.map(h=>next[h]??'')]);
    this._cacheUpsertRow_(table,d.pk,next,physicalRow);
    this.journalFinish_(journalId,'COMMITTED');
    this.audit_(actorId,table,id,'UPDATE',old,next,reason);
    return {success:true,id,data:next};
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

  journalStart_(operation, table, entityId, payload) {
    const sh = this.infra(MN.INFRA.TX_JOURNAL), id = mnId_();
    const targetRow = sh.getLastRow() + 1;
    sh.appendRow([id, operation, table, String(entityId), 'PREPARED',
      JSON.stringify(payload), mnNow_(), '']);
    this._journalRows[id] = targetRow;
    return id;
  },

  journalFinish_(id, status) {
    const sh = this.infra(MN.INFRA.TX_JOURNAL);
    const hintRow = this._journalRows[id];
    let rowNumber = -1;
    if (hintRow && hintRow >= 2 && hintRow <= sh.getLastRow()) {
      const checkId = sh.getRange(hintRow, 1).getValue();
      if (String(checkId) === String(id)) rowNumber = hintRow;
    }
    if (rowNumber < 0) {
      const rows = sh.getRange(2, 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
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
    delete this._journalRows[id];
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
    const entityDef = MN_SCHEMA._tables[entityType];
    const moduleCode = entityDef ? entityDef.module : d.module;
    const row = {
      audit_log_id: mnId_(), actor_user_id: actorId || '',
      module_code: moduleCode, entity_type: entityType, entity_id: String(entityId),
      action_code: action, before_json: before ? JSON.stringify(before) : '',
      after_json: after ? JSON.stringify(after) : '',
      occurred_at: mnNow_(), reason: reason || ''
    };
    const headers = this.headers('AuditLogs');
    const targetRow = sh.getLastRow() + 1;
    if (targetRow > sh.getMaxRows()) {
      sh.insertRowsAfter(sh.getMaxRows(), targetRow - sh.getMaxRows());
    }
    this.formatTextColumns_('AuditLogs', targetRow);
    sh.getRange(targetRow, 1, 1, headers.length)
      .setValues([headers.map(h => row[h] ?? '')]);
    this._cacheUpsertRow_('AuditLogs', d.pk, row, targetRow);
  }
};
