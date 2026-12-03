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

  /**
   * Execute a compound domain operation under the ScriptLock.
   * Call only insertUnlocked_/updateUnlocked_ from inside this callback;
   * calling insert()/update() here would acquire the same lock recursively.
   * This prevents concurrent over-allocation but does not provide ACID rollback.
   */
  withLock(callback) {
    return mnWithLock_(callback);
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

    const result = {success:true,id:row[d.pk],data:row};
    if (requestKey) this.idempotencyPut_(requestKey,result);
    this.audit_(actorId,table,row[d.pk],'INSERT',null,row);
    return result;
  },

  updateUnlocked_(table, id, changes, actorId, reason) {
    const d = MN_SCHEMA.table(table);
    mnAssert_(!d.appendOnly,'Bảng append-only không cho update: '+table);
    const sh=this.sheet(table),headers=this.headers(table);
    const old=this.byId(table,id);
    mnAssert_(old,'Không tìm thấy '+table+' ID='+id);
    const next=Object.assign({},old,changes||{});
    next[d.pk]=old[d.pk];
    if(headers.includes('updated_at')) next.updated_at=mnNow_();
    if(headers.includes('updated_by') && actorId) next.updated_by=actorId;
    this.normalizeTextColumns_(table,next);
    this.validate(table,next,id);
    const values=sh.getRange(2,1,Math.max(0,sh.getLastRow()-1),headers.length).getValues();
    const pkIndex=headers.indexOf(d.pk);
    const index=values.findIndex(row=>String(row[pkIndex])===String(id));
    mnAssert_(index>=0,'Không xác định được dòng dữ liệu cần cập nhật.');
    const journalId=this.journalStart_('UPDATE',table,id,{before:old,after:next});
    this.formatTextColumns_(table,index+2);
    sh.getRange(index+2,1,1,headers.length).setValues([headers.map(h=>next[h]??'')]);
    this.journalFinish_(journalId,'COMMITTED');
    this.audit_(actorId,table,id,'UPDATE',old,next,reason);
    return {success:true,id,data:next};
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
