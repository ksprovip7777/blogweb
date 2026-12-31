/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Làm việc với Google Sheets và Google Drive.
 * Mục đích: Đọc ghi dữ liệu, làm việc với tệp, ghi nhật ký và chống xử lý lặp.
 * Lưu ý quan trọng: Không đổi tên sheet, cột, cách lưu dữ liệu hoặc cơ chế chống ghi trùng tùy tiện.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Làm việc với Google Sheets và Google Drive.
 * Mục đích: Đọc, ghi và tìm dữ liệu trong Google Sheets; làm việc với tệp trên Google Drive; ghi nhật ký và chống xử lý lặp.
 * Lưu ý quan trọng: Không đổi tên sheet, cột, cách lưu dữ liệu hoặc cơ chế chống ghi trùng tùy tiện.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * HƯỚNG DẪN ĐỌC FILE DÀNH CHO NGƯỜI MỚI
 * Tên phần: Làm việc với Google Sheets và Google Drive.
 * File này làm gì: Đọc, ghi và tìm dữ liệu trong Google Sheets; làm việc với thư mục, tệp trên Google Drive; ghi nhật ký và chống xử lý lặp.
 * Khi nào cần mở: Kiểm tra kỹ mọi thao tác đọc/ghi, số dòng cập nhật và dữ liệu mẫu trước khi áp dụng.
 * CẢNH BÁO: Không đổi tên sheet, cột, cách lưu dữ liệu hoặc cơ chế chống ghi trùng nếu chưa có kế hoạch chuyển đổi dữ liệu.
 * Quy tắc an toàn: Đây là mã nguồn backend đang được tách từ test.gs để dễ quản lý.
 * Không dán riêng file này vào một dự án GAS đang chạy và không xóa test.gs gốc.
 * Trước khi đưa thay đổi lên hệ thống thật, cần kiểm tra toàn bộ 13 file cùng nhau
 * trên một dự án Google Apps Script thử nghiệm và bản sao dữ liệu.
 * Nếu không hiểu một dòng mã, hãy giữ nguyên và hỏi người phụ trách trước khi sửa.
 */

/**
 * KV Debt & VAT V2.5 — 03_Database
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function getSS_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Không thể kết nối Google Spreadsheet.");
  return ss;
}

function getSheet_(name) {
  if (__KV_SHEET_CACHE[name]) return __KV_SHEET_CACHE[name];
  const sh = getSS_().getSheetByName(name);
  if (!sh) throw new Error("Không tìm thấy Sheet: " + name);
  __KV_SHEET_CACHE[name] = sh;
  return sh;
}

function getHeaderMap_(sheet) {
  const cacheKey = sheet.getSheetId();
  if (__KV_HEADER_CACHE[cacheKey]) return __KV_HEADER_CACHE[cacheKey];
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) throw new Error("Sheet chưa có header: " + sheet.getName());
  const headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  const map = {};
  headers.forEach((h, i) => {
    const key = String(h || "").trim();
    if (key) map[key] = i;
  });
  __KV_HEADER_CACHE[cacheKey] = map;
  return map;
}

function objectFromRow_(row, map) {
  const obj = {};
  Object.keys(map).forEach(key => {
    obj[key] = row[map[key]];
  });
  return obj;
}

function rowFromObject_(obj, sheet) {
  const map = getHeaderMap_(sheet);
  const row = new Array(sheet.getLastColumn()).fill("");
  Object.keys(obj).forEach(key => {
    if (map[key] !== undefined) row[map[key]] = obj[key];
  });
  return row;
}

function readObjects_(sheet) {
  const rows = readSheetData_(sheet);
  const map = getHeaderMap_(sheet);
  return rows.map((row, i) => {
    const obj = objectFromRow_(row, map);
    obj.__row = i + 2;
    return obj;
  });
}

function updateObjectRow_(sheet, rowNumber, obj) {
  updateObjectRows_(sheet, [{ rowNumber: rowNumber, values: obj }]);
}

function updateObjectRows_(sheet, patches) {
  if (!patches || !patches.length) return;
  const map = getHeaderMap_(sheet), lastCol = sheet.getLastColumn();
  const valid = patches
    .filter(p => p && Number(p.rowNumber) >= 2 && p.values)
    .sort((a, b) => Number(a.rowNumber) - Number(b.rowNumber));
  if (!valid.length || lastCol < 1) return;

  // Chia thành các đoạn liên tiếp; tránh ghi lại hàng nghìn dòng trung gian
  // nếu các mặt hàng của một đơn nằm rải rác trong bảng.
  let group = [];
  const flush = () => {
    if (!group.length) return;
    const firstRow = Number(group[0].rowNumber);
    const lastRow = Number(group[group.length - 1].rowNumber);
    const range = sheet.getRange(firstRow, 1, lastRow - firstRow + 1, lastCol);
    const grid = range.getValues();
    group.forEach(p => {
      const row = grid[Number(p.rowNumber) - firstRow];
      Object.keys(p.values).forEach(key => { if (map[key] !== undefined) row[map[key]] = p.values[key]; });
    });
    range.setValues(grid);
    group = [];
  };
  valid.forEach(p => {
    if (group.length && Number(p.rowNumber) > Number(group[group.length - 1].rowNumber) + 1) flush();
    group.push(p);
  });
  flush();
}

function findObjectByField_(sheet, field, value) {
  const objects = readObjects_(sheet);
  const target = String(value || "").trim();
  return objects.find(x => String(x[field] || "").trim() === target) || null;
}

function readSheetData_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
}

function appendRows_(sheet, rows) {
  if (!rows || !rows.length) return;
  const startRow = sheet.getLastRow() + 1;
  const numCols = rows[0].length;
  sheet.getRange(startRow, 1, rows.length, numCols).setValues(rows);
}

function getOrderHeader_(orderId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  return findObjectByField_(sh, "MaDonHang", normalizeOrderId_(orderId));
}

function getOrderItems_(orderId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.ITEMS);
  return readObjects_(sh).filter(x => normalizeOrderId_(x.MaDonHang) === normalizeOrderId_(orderId));
}

function writeOrderLog_(orderId, field, oldValue, newValue, actor, source, evidence) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);
  appendRows_(sh, [[
    newId_("LOG"), nowString_(), source || "KV_DEBT_V2", orderId, "",
    field, String(oldValue ?? ""), String(newValue ?? ""),
    roundMoney_(toNumber_(newValue) - toNumber_(oldValue)),
    evidence || "", actor || "SYSTEM"
  ]]);
}

function writeItemLog_(orderId, item, oldQty, newQty, actor, evidence) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM);
  appendRows_(sh, [[
    newId_("ITEMLOG"), nowString_(), "DELIVERY", orderId,
    item.MaHang || "", item.TenHang || "", "CHANGE_DELIVERY",
    oldQty, newQty,
    roundMoney_(oldQty * toNumber_(item.DonGia)),
    roundMoney_(newQty * toNumber_(item.DonGia)),
    evidence || "", actor || "SYSTEM"
  ]]);
}

function auditLog_(action, targetId, actor, result, details) {
  try {
    const ss = getSS_();
    let sh = ss.getSheetByName(CONFIG.SHEET_NAMES.AUDIT);
    if (!sh) {
      sh = ss.insertSheet(CONFIG.SHEET_NAMES.AUDIT);
      sh.appendRow(SCHEMAS.KV_Audit);
      sh.setFrozenRows(1);
    }
    sh.appendRow([
      "AUDIT_" + Utilities.getUuid(),
      nowString_(),
      String(action || ""),
      String(targetId || ""),
      String(actor || "SYSTEM"),
      String(result || ""),
      String(details || "")
    ]);
  } catch (err) {
    console.error("AUDIT ERROR:", err);
  }
}

function processIdempotentRequest_(body, handler) {
  const requestId = String(body.requestId || body.idempotencyKey || "").trim();
  if (!requestId) return handler();
  if (requestId.length > 150) throw new Error("Request ID không hợp lệ.");

  const sh = getSheet_(CONFIG.SHEET_NAMES.IDEMPOTENCY);
  const existing = findObjectByField_(sh, "RequestID", requestId);

  if (existing) {
    if (existing.Action !== body.action) throw new Error("Request ID đã được dùng cho action khác.");
    if (existing.Status === "SUCCESS") return JSON.parse(existing.ResultJSON || "{}");
    if (existing.Status === "PROCESSING") throw new Error("Giao dịch đang được xử lý. Vui lòng thử lại sau.");
  }

  const rec = {
    RequestID: requestId,
    Action: body.action,
    Status: "PROCESSING",
    CreatedAt: nowString_(),
    ResultJSON: "{}"
  };
  if (existing) updateObjectRow_(sh, existing.__row, rec);
  else appendRows_(sh, [rowFromObject_(rec, sh)]);

  try {
    const res = handler();
    rec.Status = "SUCCESS";
    rec.ResultJSON = JSON.stringify(res || {});
    updateObjectRow_(sh, findObjectByField_(sh, "RequestID", requestId).__row, rec);
    return res;
  } catch (err) {
    rec.Status = "FAILED";
    rec.ResultJSON = JSON.stringify({ error: safeErrorMessage_(err) });
    updateObjectRow_(sh, findObjectByField_(sh, "RequestID", requestId).__row, rec);
    throw err;
  }
}

/**
 * ============================================================
 * 10. DRIVE UTILS & DATA SANITIZERS
 * ============================================================
 */

function getOrCreateFolder_(parent, folderName) {
  const key = parent.getId() + "::" + String(folderName);
  const cachedId = __KV_FOLDER_CACHE[key];
  if (cachedId) {
    try { return DriveApp.getFolderById(cachedId); } catch (_) { delete __KV_FOLDER_CACHE[key]; }
  }
  const folders = parent.getFoldersByName(folderName);
  const folder = folders.hasNext() ? folders.next() : parent.createFolder(folderName);
  __KV_FOLDER_CACHE[key] = folder.getId();
  return folder;
}

function getRootFolder_() {
  const id = PropertiesService.getScriptProperties().getProperty("ROOT_FOLDER_ID");
  if (id) {
    try {
      return DriveApp.getFolderById(id);
    } catch (_) {}
  }
  const folder = getOrCreateFolder_(DriveApp.getRootFolder(), CONFIG.ROOT_FOLDER_NAME);
  PropertiesService.getScriptProperties().setProperty("ROOT_FOLDER_ID", folder.getId());
  return folder;
}

function getOrderSubFolder_(category, referenceId, subFolder) {
  const root = getRootFolder_();
  const monthStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyy-MM");
  const monthFolder = getOrCreateFolder_(root, monthStr);
  const catFolder = getOrCreateFolder_(monthFolder, sanitizeName_(category || "ChungTu"));
  const refFolder = getOrCreateFolder_(catFolder, sanitizeName_(referenceId || "Chung"));
  return subFolder ? getOrCreateFolder_(refFolder, sanitizeName_(subFolder)) : refFolder;
}

function saveBase64File_(fileData, category, referenceId) {
  if (!fileData || typeof fileData !== "object") throw new Error("Dữ liệu file không hợp lệ.");
  const fileName = sanitizeName_(fileData.fileName || "chung-tu");
  const mimeType = String(fileData.mimeType || "application/octet-stream").toLowerCase();
  const base64 = String(fileData.base64 || "").replace(/^data:[^;]+;base64,/, "").trim();
  if (!base64) throw new Error("File không có dữ liệu base64.");

  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!allowedTypes.includes(mimeType)) throw new Error("Định dạng file không hỗ trợ: " + mimeType);
  if (base64.length > Math.ceil(CONFIG.MAX_FILE_SIZE * 1.4)) throw new Error("Dung lượng file vượt quá 10MB.");

  let bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (_) {
    throw new Error("Không thể giải mã base64 file.");
  }
  if (!bytes.length) throw new Error("File giải mã ra 0 bytes.");

  if (bytes.length > CONFIG.MAX_FILE_SIZE) throw new Error("Dung lượng file giải mã vượt quá 10MB.");

  const folder = getOrderSubFolder_(category, referenceId);
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  auditLog_("UPLOAD_FILE", file.getId(), "SYSTEM", "SUCCESS", JSON.stringify({ fileName, mimeType, size: bytes.length, category }));

  return {
    fileId: file.getId(),
    fileName: file.getName(),
    mimeType: mimeType,
    size: bytes.length,
    url: file.getUrl()
  };
}
