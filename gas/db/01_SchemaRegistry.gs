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
