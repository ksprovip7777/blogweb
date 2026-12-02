/**
 * KV Debt & VAT V2.5 — 12_Application
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function setupSystem() {
  const ss = getSS_();
  const lock = LockService.getScriptLock();
  lock.waitLock(CONFIG.LOCK_TIMEOUT);

  try {
    const root = getOrCreateFolder_(DriveApp.getRootFolder(), CONFIG.ROOT_FOLDER_NAME);
    PropertiesService.getScriptProperties().setProperty("ROOT_FOLDER_ID", root.getId());

    const created = [];
    const checked = [];

    Object.keys(SCHEMAS).forEach(name => {
      let sh = ss.getSheetByName(name);
      if (!sh) {
        sh = ss.insertSheet(name);
        sh.getRange(1, 1, 1, SCHEMAS[name].length).setValues([SCHEMAS[name]]);
        sh.setFrozenRows(1);
        created.push(name);
      } else {
        if (sh.getLastRow() === 0) {
          sh.getRange(1, 1, 1, SCHEMAS[name].length).setValues([SCHEMAS[name]]);
          sh.setFrozenRows(1);
        }
        checked.push(name);
      }
    });

    installImportQueueTrigger_();
    installSnapshotRefreshTrigger_();
    auditLog_("SYSTEM_SETUP", "SYSTEM", "SYSTEM", "SUCCESS", JSON.stringify({ created, checked, importQueueTrigger: true, snapshotRefreshTrigger: true }));

    return {
      success: true,
      version: CONFIG.VERSION,
      createdSheets: created,
      checkedSheets: checked,
      rootFolderId: root.getId()
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ============================================================
 * 2. API ENTRY POINTS (doGet & doPost)
 * ============================================================
 */
