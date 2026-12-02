/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Kiểm tra, sửa chữa và sao lưu.
 * Mục đích: Kiểm tra tình trạng hệ thống, sửa dữ liệu cũ và tạo bản sao lưu.
 * Lưu ý quan trọng: Các thao tác sửa chữa và sao lưu có thể tác động nhiều dữ liệu.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/**
 * KV Debt & VAT V2.5 — 11_Maintenance
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function repairLegacySheetData() {
  const ss = getSS_();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  if (!shHeader || shHeader.getLastRow() < 2) return { success: true, fixedCells: 0 };

  const numRows = shHeader.getLastRow() - 1;
  const numCols = shHeader.getLastColumn();
  const grid = shHeader.getRange(2, 1, numRows, numCols).getValues();
  let fixedCount = 0;

  for (let i = 0; i < grid.length; i++) {
    const row = grid[i];
    if (!row[0]) continue;

    [2, 3].forEach(colIdx => {
      const val = row[colIdx];
      if (val !== "" && val !== null && val !== undefined) {
        const str = String(val).trim();
        const dotCount = (str.match(/\./g) || []).length;
        if (dotCount >= 2 && /^[0-9.]+$/.test(str)) {
          row[colIdx] = "";
          fixedCount++;
        } else {
          const normDt = normalizeDateTime_(val);
          if (normDt && normDt !== str) {
            row[colIdx] = normDt;
            fixedCount++;
          }
        }
      }
    });

    if (row[6] !== "" && row[6] !== null && row[6] !== undefined) {
      const cleanP = cleanPhonePlain_(row[6]);
      if (cleanP) {
        row[6] = "'" + cleanP;
        fixedCount++;
      }
    }
  }

  shHeader.getRange(2, 1, numRows, numCols).setValues(grid);
  shHeader.getRange(2, 7, numRows, 1).setNumberFormat("@");

  return { success: true, fixedCells: fixedCount };
}

function getSystemHealth_() {
  const ss = getSS_();
  const sheetStats = {};
  Object.keys(SCHEMAS).forEach(name => {
    const sh = ss.getSheetByName(name);
    sheetStats[name] = sh ? { rows: Math.max(0, sh.getLastRow() - 1), columns: sh.getLastColumn() } : null;
  });

  return {
    success: true,
    version: CONFIG.VERSION,
    timestamp: nowString_(),
    spreadsheetId: ss.getId(),
    sheets: sheetStats
  };
}

function createDatabaseBackup() {
  const ss = getSS_();
  const root = getRootFolder_();
  const backupName = "KV_DEBT_BACKUP_" + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyyMMdd_HHmmss");
  const backup = DriveApp.getFileById(ss.getId()).makeCopy(backupName, root);

  auditLog_("CREATE_DATABASE_BACKUP", backup.getId(), "ADMIN", "SUCCESS", backupName);

  return {
    success: true,
    backupId: backup.getId(),
    backupName: backup.getName(),
    url: backup.getUrl()
  };
}
