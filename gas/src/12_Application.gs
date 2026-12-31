/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Khởi tạo hệ thống và kết nối các phần backend.
 * Mục đích: Khởi tạo hệ thống và kết nối các phần backend.
 * Lưu ý quan trọng: Không tạo trigger lặp đi lặp lại trên hệ thống thật.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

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
