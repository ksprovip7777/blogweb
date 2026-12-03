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
