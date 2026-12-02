
/**
 * ============================================================
 * KV DEBT APP V2
 * FILE: test.gs
 * PART 1/4 - CORE, CONFIG, API, DATABASE, VALIDATION
 * ============================================================
 *
 * Timezone: Asia/Ho_Chi_Minh
 * Database: Google Sheets
 * Storage: Google Drive
 *
 * IMPORTANT:
 * - Preserve legacy sheet names and column positions.
 * - Do not delete existing business data.
 * - Frontend compatibility is maintained.
 * - Authentication must be completed together with frontend.
 */

const CONFIG = Object.freeze({
  VERSION: "2.0.0",
  TIMEZONE: "Asia/Ho_Chi_Minh",

  ROOT_FOLDER_NAME: "KV_QuanLy_CongNo_HoaDon_VAT",

  MAX_IMPORT_ROWS: 600,
  MAX_MULTI_PAYMENT_ORDERS: 80,
  MAX_FILE_SIZE: 5 * 1024 * 1024,
  MAX_SEARCH_RESULTS: 200,
  LOCK_TIMEOUT: 30000,

  SHEET_NAMES: {
    HEADER: "DonHang_Header",
    ITEMS: "DonHang_Items",
    PAYMENTS: "ChungTu_ThanhToan",
    TAX_PROFILES: "DanhMuc_PhapNhanVAT",
    VAT_REQUESTS: "YeuCau_XuatHoaDon",
    LOG_ORDER: "LichSu_BienDong_Don",
    LOG_ITEM: "LichSu_BienDong_MatHang",
    HANDOVER: "BanGiao_PhieuNo",

    ALLOCATIONS: "PhanBo_ThanhToan",
    IDEMPOTENCY: "KV_Idempotency",
    AUDIT: "KV_Audit"
  },

  // Chế độ tương thích frontend cũ.
  // Không được coi payload.user là danh tính đã xác thực.
  AUTH_MODE: "LEGACY_COMPAT"
});

const SCHEMAS = Object.freeze({
  DonHang_Header: [
    "MaDonHang", "MaHoaDon", "NgayDat", "NgayCapNhatKV",
    "MaKhachHang", "TenKhachHang", "DienThoai", "DiaChi",
    "NguoiBan", "KenhBan", "TrangThaiKV", "GhiChuKV",
    "TongTienKV", "KhachDaTraKV", "TongTienThucTe",
    "TienKhachDaTra", "TienConThieu", "HinhThucThanhToan",
    "TrangThaiGiaoHang", "DaXacNhanThucTe", "CanDoiSoatLai",
    "YeuCauXuatHD", "TrangThaiXuatHD",
    "LinkAnhHoaDonGiao", "LinkHoaDonVAT",
    "GhiChuGiaoHang", "LanCapNhatCuoi"
  ],

  DonHang_Items: [
    "RowKey", "MaDonHang", "MaHang", "TenHang", "DVT",
    "SoLuongDat", "SoLuongThucGiao", "SoLuongChuaGiao",
    "DonGia", "ThanhTienKV", "ThanhTienThucTe",
    "TrangThaiMon", "GhiChuHangHoa"
  ],

  ChungTu_ThanhToan: [
    "MaGiaoDich", "MaDonHang", "NgayThanhToan",
    "SoTien", "PhuongThuc", "LinkAnhChungTu",
    "GhiChu", "NguoiThu"
  ],

  DanhMuc_PhapNhanVAT: [
    "ID_PhapNhan", "MaKhachHang", "LoaiDoiTuong",
    "MaSoThue_CCCD", "TenDonVi", "DiaChiHoaDon",
    "EmailNhanHD", "NguoiLienHe", "GhiChu", "NgayTao"
  ],

  YeuCau_XuatHoaDon: [
    "MaYeuCau", "MaDonHang", "ID_PhapNhan",
    "LoaiDoiTuong", "MaSoThue_CCCD", "TenDonVi",
    "DiaChiHoaDon", "EmailNhanHD", "GiaTriXuatVAT",
    "TrangThai", "LyDoTuChoi", "SoHoaDonVAT",
    "KyHieuHD", "NgayXuatHD", "LinkFileHD_Drive",
    "LinkChungTuThanhToan", "NgayTao",
    "NguoiYeuCau", "KetoanXuLy"
  ],

  LichSu_BienDong_Don: [
    "LogID", "ThoiGianGhi", "NguonCapNhat",
    "MaDonHang", "MaHoaDon", "TruongThayDoi",
    "GiaTriCu", "GiaTriMoi", "ChenhLech",
    "LinkBangChung", "NguoiThaoTac"
  ],

  LichSu_BienDong_MatHang: [
    "LogID", "ThoiGianGhi", "NguonCapNhat",
    "MaDonHang", "MaHang", "TenHang",
    "LoaiBienDong", "SL_Cu", "SL_Moi",
    "ThanhTien_Cu", "ThanhTien_Moi",
    "LinkAnhXacNhan", "NguoiThaoTac"
  ],

  BanGiao_PhieuNo: [
    "MaBanGiao", "NgayPhieu", "MaPhieu",
    "KhachHang", "SoTienNPP", "SoTienThucTe",
    "ChenhLech", "TrangThaiDoiSoat",
    "LyDoDieuChinh", "LinkChungTuDrive",
    "NguoiGiao", "NgayGiao", "NguoiDoiSoat",
    "NgayDoiSoat"
  ],

  PhanBo_ThanhToan: [
    "MaPhanBo", "MaGiaoDich", "MaDonHang",
    "MaHoaDon", "SoTienPhanBo", "PhuongThuc",
    "LinkAnhChungTu", "NgayPhanBo", "NguoiThaoTac"
  ],

  KV_Idempotency: [
    "RequestID", "Action", "Status",
    "CreatedAt", "ResultJSON"
  ],

  KV_Audit: [
    "AuditID", "Timestamp", "Action",
    "TargetID", "Actor", "Result",
    "Details"
  ]
});

/**
 * ============================================================
 * 1. INITIALIZATION
 * ============================================================
 */

function setupSystem() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  if (!ss) {
    throw new Error("Không tìm thấy Google Spreadsheet.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(CONFIG.LOCK_TIMEOUT);

  try {
    const root = getOrCreateFolder_(
      DriveApp.getRootFolder(),
      CONFIG.ROOT_FOLDER_NAME
    );

    PropertiesService.getScriptProperties()
      .setProperty("ROOT_FOLDER_ID", root.getId());

    const created = [];
    const checked = [];

    Object.keys(SCHEMAS).forEach(name => {
      let sh = ss.getSheetByName(name);

      if (!sh) {
        sh = ss.insertSheet(name);
        sh.getRange(1, 1, 1, SCHEMAS[name].length)
          .setValues([SCHEMAS[name]]);

        sh.setFrozenRows(1);
        created.push(name);
      } else {
        if (sh.getLastRow() === 0) {
          sh.getRange(1, 1, 1, SCHEMAS[name].length)
            .setValues([SCHEMAS[name]]);

          sh.setFrozenRows(1);
        }

        // Không ghi đè header hoặc dữ liệu cũ.
        checked.push(name);
      }
    });

    auditLog_(
      "SYSTEM_SETUP",
      "SYSTEM",
      "SYSTEM",
      "SUCCESS",
      JSON.stringify({ created, checked })
    );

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
 * Kiểm tra cấu trúc Sheet mà không thay đổi dữ liệu.
 */
function validateSystemStructure() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const result = [];

  Object.keys(SCHEMAS).forEach(name => {
    const sh = ss.getSheetByName(name);

    if (!sh) {
      result.push({
        sheet: name,
        exists: false,
        valid: false
      });
      return;
    }

    const expected = SCHEMAS[name];
    const actual = sh.getRange(
      1, 1, 1, Math.max(sh.getLastColumn(), expected.length)
    ).getValues()[0];

    const mismatches = [];

    expected.forEach((header, index) => {
      if (String(actual[index] || "").trim() !== header) {
        mismatches.push({
          column: index + 1,
          expected: header,
          actual: actual[index] || ""
        });
      }
    });

    result.push({
      sheet: name,
      exists: true,
      valid: mismatches.length === 0,
      mismatches: mismatches
    });
  });

  return {
    success: result.every(x => x.valid),
    sheets: result
  };
}

/**
 * ============================================================
 * 2. API ENTRY POINT
 * ============================================================
 */

function doGet(e) {
  const params = (e && e.parameter) || {};
  const action = String(params.action || "ping").trim();

  try {
    let result;

    switch (action) {
      case "ping":
        result = {
          success: true,
          message: "KV Debt API V2 ready",
          version: CONFIG.VERSION,
          time: new Date().toISOString()
        };
        break;

      case "getDashboard":
        result = getDashboardData_(
          params.q || "",
          params.filter || "ALL",
          params.batchCode || ""
        );
        break;

      case "getOrderDetail":
        result = getOrderDetail_(
          requiredString_(params.orderId, "Thiếu mã đơn hàng.")
        );
        break;

      default:
        throw new Error("Unknown GET action: " + action);
    }

    return jsonResponse_(result);

  } catch (err) {
    console.error("GET API ERROR:", err.stack || err);

    return jsonResponse_({
      success: false,
      error: safeErrorMessage_(err)
    });
  }
}

/**
 * ============================================================
 * REPLACE doPost() IN PART 1 WITH THIS VERSION
 * ============================================================
 */

function doPost(e) {
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(CONFIG.LOCK_TIMEOUT);

    const raw = e && e.postData
      ? e.postData.contents
      : "";

    if (!raw) {
      throw new Error("Request body trống.");
    }

    if (raw.length > 10 * 1024 * 1024) {
      throw new Error("Request vượt dung lượng.");
    }

    let body;

    try {
      body = JSON.parse(raw);
    } catch (err) {
      throw new Error("JSON không hợp lệ.");
    }

    if (!body || typeof body !== "object" ||
        Array.isArray(body)) {
      throw new Error("Request không hợp lệ.");
    }

    const action = requiredString_(
      body.action,
      "Thiếu action."
    );

    validateActionPayload_(action, body);

    const result = processIdempotentRequest_(
      body,
      function() {
        return dispatchPostAction_(body);
      }
    );

    return jsonResponse_(result);

  } catch (err) {
    console.error("POST ERROR:", err.stack || err);

    return jsonResponse_({
      success: false,
      error: safeErrorMessage_(err)
    });

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}

/**
 * ============================================================
 * 3. INPUT VALIDATION
 * ============================================================
 */

function validateActionPayload_(action, body) {
  const supported = [
    "importOrders",
    "saveDeliveryAndPayment",
    "saveTaxProfile",
    "createVatRequest",
    "accountantUpdateVat",
    "clearNeedRecheck",
    "importHandoverDebtSlips",
    "reconcileHandoverSlip",
    "applyMultiOrderPayment"
  ];

  if (supported.indexOf(action) === -1) {
    throw new Error("Action không được hỗ trợ.");
  }

  if (body.user && String(body.user).length > 150) {
    throw new Error("Tên người thao tác quá dài.");
  }

  if (action === "importOrders") {
    if (!Array.isArray(body.rows)) {
      throw new Error("Dữ liệu nhập phải là một mảng.");
    }

    if (body.rows.length > CONFIG.MAX_IMPORT_ROWS) {
      throw new Error(
        "Mỗi request tối đa " + CONFIG.MAX_IMPORT_ROWS + " dòng."
      );
    }
  }

  if (action === "applyMultiOrderPayment") {
    if (!Array.isArray(body.allocations)) {
      throw new Error("Thiếu danh sách phân bổ thanh toán.");
    }

    if (body.allocations.length > CONFIG.MAX_MULTI_PAYMENT_ORDERS) {
      throw new Error("Vượt giới hạn số hóa đơn thanh toán.");
    }
  }

  if (action === "saveDeliveryAndPayment") {
    requiredString_(body.orderId, "Thiếu mã đơn hàng.");

    if (body.items !== undefined && !Array.isArray(body.items)) {
      throw new Error("Danh sách mặt hàng không hợp lệ.");
    }

    if (body.items && body.items.length > 500) {
      throw new Error("Danh sách mặt hàng vượt giới hạn.");
    }
  }

  if (action === "importHandoverDebtSlips") {
    if (!Array.isArray(body.items)) {
      throw new Error("Danh sách phiếu bàn giao không hợp lệ.");
    }

    if (body.items.length > 1000) {
      throw new Error("Số lượng phiếu bàn giao vượt giới hạn.");
    }
  }
}

function requiredString_(value, message) {
  const result = String(value === undefined || value === null ? "" : value)
    .trim();

  if (!result) {
    throw new Error(message || "Thiếu dữ liệu bắt buộc.");
  }

  return result;
}

function safeErrorMessage_(err) {
  return err && err.message
    ? String(err.message).slice(0, 1000)
    : "Có lỗi xảy ra khi xử lý yêu cầu.";
}

/**
 * ============================================================
 * 4. DATABASE CORE
 * ============================================================
 */

function getSS_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  if (!ss) {
    throw new Error("Không thể truy cập Spreadsheet.");
  }

  return ss;
}

function getSheet_(name) {
  const sh = getSS_().getSheetByName(name);

  if (!sh) {
    throw new Error("Không tìm thấy Sheet: " + name);
  }

  return sh;
}

function readSheetData_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) {
    return [];
  }

  return sheet.getRange(
    2,
    1,
    sheet.getLastRow() - 1,
    sheet.getLastColumn()
  ).getValues();
}

function appendRows_(sheet, rows) {
  if (!rows || !rows.length) return;

  const startRow = sheet.getLastRow() + 1;
  const numCols = rows[0].length;

  rows.forEach((row, index) => {
    if (row.length !== numCols) {
      throw new Error("Dữ liệu ghi Sheet không đồng nhất.");
    }
  });

  sheet.getRange(
    startRow,
    1,
    rows.length,
    numCols
  ).setValues(rows);
}

function findRowByKey_(sheet, colIndex, key) {
  if (!sheet || sheet.getLastRow() < 2) return null;

  const target = String(key || "").trim();

  const values = sheet.getRange(
    2,
    colIndex,
    sheet.getLastRow() - 1,
    1
  ).getDisplayValues();

  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === target) {
      return i + 2;
    }
  }

  return null;
}

/**
 * ============================================================
 * 5. AUDIT CORE
 * ============================================================
 */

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

/**
 * ============================================================
 * 6. DATE, NUMBER, STRING HELPERS
 * ============================================================
 */

function nowString_() {
  return Utilities.formatDate(
    new Date(),
    CONFIG.TIMEZONE,
    "yyyy-MM-dd HH:mm:ss"
  );
}

function toNumber_(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (value === null || value === undefined || value === "") {
    return 0;
  }

  if (typeof value === "string") {
    let s = value.trim();

    if (!s) return 0;

    // Hỗ trợ định dạng tiền Việt Nam.
    s = s.replace(/[₫đ\s]/gi, "");

    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else if (/^-?\d+,\d+$/.test(s)) {
      s = s.replace(",", ".");
    }

    s = s.replace(/[^0-9.-]/g, "");

    const n = Number(s);

    return Number.isFinite(n) ? n : 0;
  }

  return 0;
}

function roundMoney_(value) {
  return Math.round((toNumber_(value) + Number.EPSILON) * 100) / 100;
}

function normalizeDateTime_(value) {
  if (!value) return "";

  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(
      value,
      CONFIG.TIMEZONE,
      "yyyy-MM-dd HH:mm:ss"
    );
  }

  const s = String(value).trim();
  if (!s) return "";

  const vn = s.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/
  );

  if (vn) {
    const d = new Date(
      Number(vn[3]),
      Number(vn[2]) - 1,
      Number(vn[1]),
      Number(vn[4] || 0),
      Number(vn[5] || 0),
      Number(vn[6] || 0)
    );

    if (!isNaN(d.getTime())) {
      return Utilities.formatDate(
        d,
        CONFIG.TIMEZONE,
        "yyyy-MM-dd HH:mm:ss"
      );
    }
  }

  const excelNumber = Number(s);

  if (
    Number.isFinite(excelNumber) &&
    excelNumber > 20000 &&
    excelNumber < 70000
  ) {
    const d = new Date(
      Date.UTC(1899, 11, 30) + excelNumber * 86400000
    );

    return Utilities.formatDate(
      d,
      CONFIG.TIMEZONE,
      "yyyy-MM-dd HH:mm:ss"
    );
  }

  const parsed = new Date(s);

  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(
      parsed,
      CONFIG.TIMEZONE,
      "yyyy-MM-dd HH:mm:ss"
    );
  }

  return s;
}

function cleanPhonePlain_(phone) {
  if (phone === null || phone === undefined || phone === "") {
    return "";
  }

  let s = String(phone).trim();

  if (s.startsWith("'")) s = s.substring(1);

  if (/^\d+\.0+$/.test(s)) {
    s = s.replace(/\.0+$/, "");
  }

  s = s.replace(/\D/g, "");

  if (s.length === 9 && !s.startsWith("0")) {
    s = "0" + s;
  }

  return s;
}

function sanitizeName_(value) {
  return String(value || "ITEM")
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim()
    .slice(0, 80);
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}


/**
 * ============================================================
 * KV DEBT APP V2
 * PART 2/4
 * IMPORT - DELIVERY - PAYMENT
 * ============================================================
 */

/**
 * ------------------------------------------------------------
 * DATABASE HELPERS
 * ------------------------------------------------------------
 */

function getHeaderMap_(sheet) {
  const lastCol = sheet.getLastColumn();

  if (lastCol < 1) {
    throw new Error("Sheet chưa có header: " + sheet.getName());
  }

  const headers = sheet.getRange(1, 1, 1, lastCol)
    .getDisplayValues()[0];

  const map = {};

  headers.forEach((h, i) => {
    const key = String(h || "").trim();
    if (key) map[key] = i;
  });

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
    if (map[key] !== undefined) {
      row[map[key]] = obj[key];
    }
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
  const map = getHeaderMap_(sheet);
  const range = sheet.getRange(
    rowNumber, 1, 1, sheet.getLastColumn()
  );

  const row = range.getValues()[0];

  Object.keys(obj).forEach(key => {
    if (map[key] !== undefined) {
      row[map[key]] = obj[key];
    }
  });

  range.setValues([row]);
}

function findObjectByField_(sheet, field, value) {
  const objects = readObjects_(sheet);
  const target = String(value || "").trim();

  return objects.find(x =>
    String(x[field] || "").trim() === target
  ) || null;
}

function newId_(prefix) {
  return prefix + "_" + Utilities.getUuid().replace(/-/g, "")
    .substring(0, 20).toUpperCase();
}

function normalizeOrderId_(value) {
  return String(value || "").trim();
}

function getOrderItems_(orderId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.ITEMS);

  return readObjects_(sh).filter(x =>
    normalizeOrderId_(x.MaDonHang) === normalizeOrderId_(orderId)
  );
}

function getOrderHeader_(orderId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.HEADER);

  return findObjectByField_(
    sh,
    "MaDonHang",
    normalizeOrderId_(orderId)
  );
}

function getPaidAmount_(orderId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);

  return readObjects_(sh)
    .filter(x =>
      normalizeOrderId_(x.MaDonHang) === normalizeOrderId_(orderId)
    )
    .reduce((sum, x) => sum + toNumber_(x.SoTien), 0);
}

function getActualTotal_(orderId) {
  return getOrderItems_(orderId)
    .reduce((sum, item) =>
      sum + roundMoney_(
        toNumber_(item.SoLuongThucGiao) *
        toNumber_(item.DonGia)
      ), 0);
}

function getRemainingDebt_(orderId) {
  const total = getActualTotal_(orderId);
  const paid = getPaidAmount_(orderId);

  return roundMoney_(total - paid);
}

function assertPositiveMoney_(value, label) {
  const n = toNumber_(value);

  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(label + " phải lớn hơn 0.");
  }

  return roundMoney_(n);
}

function assertNonNegative_(value, label) {
  const n = toNumber_(value);

  if (!Number.isFinite(n) || n < 0) {
    throw new Error(label + " không được âm.");
  }

  return n;
}

function writeOrderLog_(
  orderId,
  field,
  oldValue,
  newValue,
  actor,
  source,
  evidence
) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);

  appendRows_(sh, [[
    newId_("LOG"),
    nowString_(),
    source || "KV_DEBT_V2",
    orderId,
    "",
    field,
    String(oldValue === null ? "" : oldValue),
    String(newValue === null ? "" : newValue),
    roundMoney_(toNumber_(newValue) - toNumber_(oldValue)),
    evidence || "",
    actor || "SYSTEM"
  ]]);
}

function writeItemLog_(
  orderId,
  item,
  oldQty,
  newQty,
  actor,
  evidence
) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM);

  appendRows_(sh, [[
    newId_("ITEMLOG"),
    nowString_(),
    "DELIVERY",
    orderId,
    item.MaHang || "",
    item.TenHang || "",
    "CHANGE_DELIVERY",
    oldQty,
    newQty,
    roundMoney_(oldQty * toNumber_(item.DonGia)),
    roundMoney_(newQty * toNumber_(item.DonGia)),
    evidence || "",
    actor || "SYSTEM"
  ]]);
}

/**
 * ------------------------------------------------------------
 * IMPORT KIOTVIET
 * ------------------------------------------------------------
 *
 * Supports object rows and legacy normalized row arrays.
 * The exact mapping should be adjusted after verifying
 * the actual frontend parser.
 */

function importKiotVietOrders_(rows, sourceLabel, user, skipInitialLog) {
  if (!Array.isArray(rows)) {
    throw new Error("Danh sách đơn hàng không hợp lệ.");
  }

  if (rows.length > CONFIG.MAX_IMPORT_ROWS) {
    throw new Error("Vượt số dòng import cho phép.");
  }

  const headerSheet = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const itemSheet = getSheet_(CONFIG.SHEET_NAMES.ITEMS);

  const headerMap = getHeaderMap_(headerSheet);
  const itemMap = getHeaderMap_(itemSheet);

  const requiredHeader = ["MaDonHang"];
  requiredHeader.forEach(key => {
    if (headerMap[key] === undefined) {
      throw new Error("Thiếu cột " + key);
    }
  });

  const existingOrders = readObjects_(headerSheet);
  const existingItems = readObjects_(itemSheet);

  const orderIndex = {};
  existingOrders.forEach(o => {
    orderIndex[normalizeOrderId_(o.MaDonHang)] = o;
  });

  const itemIndex = {};
  existingItems.forEach(item => {
    const key = normalizeOrderId_(item.MaDonHang) +
      "|" + String(item.MaHang || "");
    if (!itemIndex[key]) itemIndex[key] = item;
  });

  const newHeaders = [];
  const updates = [];
  const newItems = [];
  const itemUpdates = [];

  let skipped = 0;

  rows.forEach((raw, index) => {
    if (!raw) {
      skipped++;
      return;
    }

    const data = Array.isArray(raw)
      ? importArrayToObject_(raw)
      : raw;

    const orderId = normalizeOrderId_(
      data.MaDonHang ||
      data.maDonHang ||
      data.orderId ||
      data.OrderCode ||
      data.MaHD ||
      data.maHD
    );

    if (!orderId) {
      skipped++;
      return;
    }

    const now = nowString_();

    const customer = {
      MaDonHang: orderId,
      MaHoaDon: data.MaHoaDon || data.maHoaDon || data.invoiceCode || "",
      NgayDat: normalizeDateTime_(
        data.NgayDat || data.ngayDat || data.createdDate || ""
      ),
      NgayCapNhatKV: now,
      MaKhachHang: data.MaKhachHang || data.customerCode || "",
      TenKhachHang: data.TenKhachHang || data.customerName || "",
      DienThoai: cleanPhonePlain_(
        data.DienThoai || data.phone || data.mobile || ""
      ),
      DiaChi: data.DiaChi || data.address || "",
      NguoiBan: data.NguoiBan || data.seller || "",
      KenhBan: data.KenhBan || data.channel || "",
      TrangThaiKV: data.TrangThaiKV || data.status || "",
      GhiChuKV: data.GhiChuKV || data.note || "",
      TongTienKV: toNumber_(
        data.TongTienKV || data.total || data.totalAmount || 0
      ),
      KhachDaTraKV: toNumber_(
        data.KhachDaTraKV || data.paid || data.paidAmount || 0
      )
    };

    const old = orderIndex[orderId];

    if (old) {
      const oldTotal = toNumber_(old.TongTienKV);
      const newTotal = customer.TongTienKV;

      if (oldTotal !== newTotal) {
        writeOrderLog_(
          orderId,
          "TongTienKV",
          oldTotal,
          newTotal,
          user,
          sourceLabel
        );
      }

      const preserved = {
        TongTienThucTe: old.TongTienThucTe,
        TienKhachDaTra: old.TienKhachDaTra,
        TienConThieu: old.TienConThieu,
        TrangThaiGiaoHang: old.TrangThaiGiaoHang,
        DaXacNhanThucTe: old.DaXacNhanThucTe,
        CanDoiSoatLai: old.CanDoiSoatLai,
        YeuCauXuatHD: old.YeuCauXuatHD,
        TrangThaiXuatHD: old.TrangThaiXuatHD,
        LinkAnhHoaDonGiao: old.LinkAnhHoaDonGiao,
        LinkHoaDonVAT: old.LinkHoaDonVAT,
        GhiChuGiaoHang: old.GhiChuGiaoHang
      };

      Object.assign(customer, preserved);

      updates.push({
        row: old.__row,
        data: customer
      });

    } else {
      customer.TongTienThucTe = 0;
      customer.TienKhachDaTra = 0;
      customer.TienConThieu = 0;
      customer.TrangThaiGiaoHang = "ChuaGiao";
      customer.DaXacNhanThucTe = false;
      customer.CanDoiSoatLai = false;
      customer.YeuCauXuatHD = false;
      customer.TrangThaiXuatHD = "";
      customer.LinkAnhHoaDonGiao = "";
      customer.LinkHoaDonVAT = "";
      customer.GhiChuGiaoHang = "";

      newHeaders.push(customer);
    }

    const items = Array.isArray(data.items)
      ? data.items
      : Array.isArray(data.HangHoa)
        ? data.HangHoa
        : [];

    items.forEach((item, itemIndexNumber) => {
      const code = String(
        item.MaHang || item.maHang ||
        item.productCode || item.code ||
        ("ITEM_" + itemIndexNumber)
      ).trim();

      const itemData = {
        RowKey: orderId + "_" + code,
        MaDonHang: orderId,
        MaHang: code,
        TenHang: item.TenHang || item.tenHang ||
          item.productName || item.name || "",
        DVT: item.DVT || item.unit || "",
        SoLuongDat: toNumber_(
          item.SoLuongDat || item.quantity || item.qty || 0
        ),
        DonGia: toNumber_(
          item.DonGia || item.price || item.unitPrice || 0
        ),
        ThanhTienKV: toNumber_(
          item.ThanhTienKV || item.total ||
          item.subTotal || 0
        ),
        TrangThaiMon: "NORMAL",
        GhiChuHangHoa: item.GhiChuHangHoa || item.note || ""
      };

      const itemKey = orderId + "|" + code;
      const existing = itemIndex[itemKey];

      if (existing) {
        itemData.SoLuongThucGiao = existing.SoLuongThucGiao;
        itemData.SoLuongChuaGiao = Math.max(
          0,
          itemData.SoLuongDat - toNumber_(existing.SoLuongThucGiao)
        );

        itemUpdates.push({
          row: existing.__row,
          data: itemData
        });
      } else {
        itemData.SoLuongThucGiao = 0;
        itemData.SoLuongChuaGiao = itemData.SoLuongDat;
        newItems.push(itemData);
      }
    });
  });

  // Ghi header theo lô.
  if (newHeaders.length) {
    appendRows_(
      headerSheet,
      newHeaders.map(x => rowFromObject_(x, headerSheet))
    );
  }

  updates.forEach(x =>
    updateObjectRow_(headerSheet, x.row, x.data)
  );

  if (newItems.length) {
    appendRows_(
      itemSheet,
      newItems.map(x => rowFromObject_(x, itemSheet))
    );
  }

  itemUpdates.forEach(x =>
    updateObjectRow_(itemSheet, x.row, x.data)
  );

  auditLog_(
    "IMPORT_ORDERS",
    sourceLabel,
    user,
    "SUCCESS",
    JSON.stringify({
      received: rows.length,
      inserted: newHeaders.length,
      updated: updates.length,
      newItems: newItems.length,
      updatedItems: itemUpdates.length,
      skipped: skipped
    })
  );

  return {
    success: true,
    received: rows.length,
    inserted: newHeaders.length,
    updated: updates.length,
    newItems: newItems.length,
    updatedItems: itemUpdates.length,
    skipped: skipped
  };
}

function importArrayToObject_(row) {
  return {
    MaDonHang: row[0],
    MaHoaDon: row[1],
    NgayDat: row[2],
    TenKhachHang: row[3],
    DienThoai: row[4],
    DiaChi: row[5],
    TongTienKV: row[6],
    KhachDaTraKV: row[7],
    items: row[8] || []
  };
}

/**
 * ------------------------------------------------------------
 * DELIVERY AND SINGLE PAYMENT
 * ------------------------------------------------------------
 */

function saveDeliveryAndPayment_(body) {
  const orderId = requiredString_(
    body.orderId,
    "Thiếu mã đơn hàng."
  );

  const orderSheet = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const itemSheet = getSheet_(CONFIG.SHEET_NAMES.ITEMS);
  const paymentSheet = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);

  const order = getOrderHeader_(orderId);

  if (!order) {
    throw new Error("Không tìm thấy đơn hàng " + orderId);
  }

  const items = getOrderItems_(orderId);
  const submittedItems = Array.isArray(body.items)
    ? body.items
    : [];

  const itemIndex = {};

  items.forEach(item => {
    itemIndex[String(item.MaHang)] = item;
  });

  const proposed = [];
  const seen = {};

  submittedItems.forEach(input => {
    const code = String(
      input.MaHang || input.maHang || input.code || ""
    ).trim();

    if (!code) {
      throw new Error("Mặt hàng thiếu mã hàng.");
    }

    if (seen[code]) {
      throw new Error("Mặt hàng bị gửi lặp: " + code);
    }

    seen[code] = true;

    const current = itemIndex[code];

    if (!current) {
      throw new Error("Mặt hàng không thuộc đơn: " + code);
    }

    const qty = assertNonNegative_(
      input.SoLuongThucGiao !== undefined
        ? input.SoLuongThucGiao
        : input.quantity,
      "Số lượng giao"
    );

    const ordered = toNumber_(current.SoLuongDat);

    if (qty > ordered) {
      throw new Error(
        "Số lượng giao vượt số lượng đặt: " + code
      );
    }

    proposed.push({
      current: current,
      qty: qty,
      note: String(
        input.GhiChuHangHoa || input.note || ""
      )
    });
  });

  // Không cho phép bỏ sót item khi client gửi danh sách đầy đủ.
  if (submittedItems.length && proposed.length !== items.length) {
    throw new Error(
      "Danh sách giao hàng không khớp số lượng mặt hàng của đơn."
    );
  }

  const actualTotal = roundMoney_(
    proposed.length
      ? proposed.reduce((sum, x) =>
          sum + roundMoney_(
            x.qty * toNumber_(x.current.DonGia)
          ), 0)
      : items.reduce((sum, x) =>
          sum + roundMoney_(
            toNumber_(x.SoLuongThucGiao) *
            toNumber_(x.DonGia)
          ), 0)
  );

  const existingPaid = getPaidAmount_(orderId);

  const payNow = assertNonNegative_(
    body.payNow !== undefined ? body.payNow : 0,
    "Số tiền thu"
  );

  const remainingBefore = roundMoney_(
    actualTotal - existingPaid
  );

  if (payNow > remainingBefore) {
    throw new Error(
      "Số tiền thu vượt công nợ còn lại: " + remainingBefore
    );
  }

  const paymentMethod = String(
    body.paymentMethod || body.phuongThuc || ""
  );

  if (payNow > 0 && !paymentMethod) {
    throw new Error("Chưa chọn phương thức thanh toán.");
  }

  // Xác thực xong toàn bộ trước khi ghi.
  proposed.forEach(x => {
    const oldQty = toNumber_(x.current.SoLuongThucGiao);

    updateObjectRow_(
      itemSheet,
      x.current.__row,
      {
        SoLuongThucGiao: x.qty,
        SoLuongChuaGiao: Math.max(
          0,
          toNumber_(x.current.SoLuongDat) - x.qty
        ),
        TrangThaiMon: x.qty === 0
          ? "NOT_DELIVERED"
          : x.qty >= toNumber_(x.current.SoLuongDat)
            ? "DELIVERED"
            : "PARTIAL",
        GhiChuHangHoa: x.note
      }
    );

    if (oldQty !== x.qty) {
      writeItemLog_(
        orderId,
        x.current,
        oldQty,
        x.qty,
        body.user,
        body.deliveryImage || ""
      );
    }
  });

  if (payNow > 0) {
    const paymentId = newId_("PAYMENT");

    appendRows_(paymentSheet, [[
      paymentId,
      orderId,
      nowString_(),
      payNow,
      paymentMethod,
      body.paymentImage || "",
      body.paymentNote || "",
      body.user || "SYSTEM"
    ]]);
  }

  const paidAfter = roundMoney_(
    existingPaid + payNow
  );

  const debtAfter = roundMoney_(
    actualTotal - paidAfter
  );

  let deliveryStatus = "ChuaGiao";

  if (proposed.length) {
    const allZero = proposed.every(x => x.qty === 0);
    const allFull = proposed.every(x =>
      x.qty >= toNumber_(x.current.SoLuongDat)
    );

    deliveryStatus = allZero
      ? "ChuaGiao"
      : allFull
        ? "DaGiaoDu"
        : "GiaoMotPhan";
  }

  const previousTotal = toNumber_(order.TongTienThucTe);
  const previousPaid = toNumber_(order.TienKhachDaTra);

  updateObjectRow_(
    orderSheet,
    order.__row,
    {
      TongTienThucTe: actualTotal,
      TienKhachDaTra: paidAfter,
      TienConThieu: debtAfter,
      TrangThaiGiaoHang: deliveryStatus,
      DaXacNhanThucTe: true,
      LinkAnhHoaDonGiao: body.deliveryImage || "",
      GhiChuGiaoHang: body.note || "",
      LanCapNhatCuoi: nowString_()
    }
  );

  if (previousTotal !== actualTotal) {
    writeOrderLog_(
      orderId,
      "TongTienThucTe",
      previousTotal,
      actualTotal,
      body.user,
      "DELIVERY",
      body.deliveryImage || ""
    );
  }

  if (previousPaid !== paidAfter) {
    writeOrderLog_(
      orderId,
      "TienKhachDaTra",
      previousPaid,
      paidAfter,
      body.user,
      "PAYMENT",
      body.paymentImage || ""
    );
  }

  auditLog_(
    "SAVE_DELIVERY_PAYMENT",
    orderId,
    body.user,
    "SUCCESS",
    JSON.stringify({
      actualTotal: actualTotal,
      paid: paidAfter,
      remaining: debtAfter,
      payNow: payNow
    })
  );

  return {
    success: true,
    orderId: orderId,
    totalActual: actualTotal,
    alreadyPaid: paidAfter,
    debtRemaining: debtAfter,
    deliveryStatus: deliveryStatus
  };
}

/**
 * ------------------------------------------------------------
 * MULTI ORDER PAYMENT
 * ------------------------------------------------------------
 */

function applyMultiOrderPayment_(body) {
  const allocations = body.allocations;

  if (!Array.isArray(allocations) || !allocations.length) {
    throw new Error("Không có hóa đơn được phân bổ.");
  }

  if (allocations.length > CONFIG.MAX_MULTI_PAYMENT_ORDERS) {
    throw new Error("Vượt giới hạn 80 hóa đơn.");
  }

  const paymentTotal = assertPositiveMoney_(
    body.totalAmount ||
    body.amount ||
    allocations.reduce((sum, x) =>
      sum + toNumber_(x.amount), 0),
    "Tổng tiền chứng từ"
  );

  const paymentMethod = String(
    body.paymentMethod || body.phuongThuc || ""
  ).trim();

  if (!paymentMethod) {
    throw new Error("Chưa chọn phương thức thanh toán.");
  }

  const seen = {};
  const validated = [];

  let allocationTotal = 0;

  // Giai đoạn 1: chỉ kiểm tra, chưa ghi dữ liệu.
  allocations.forEach(input => {
    const orderId = normalizeOrderId_(
      input.orderId || input.MaDonHang
    );

    if (!orderId) {
      throw new Error("Có phân bổ thiếu mã đơn.");
    }

    if (seen[orderId]) {
      throw new Error("Mã đơn bị phân bổ lặp: " + orderId);
    }

    seen[orderId] = true;

    const amount = assertPositiveMoney_(
      input.amount || input.SoTien,
      "Số tiền phân bổ"
    );

    const order = getOrderHeader_(orderId);

    if (!order) {
      throw new Error("Không tìm thấy đơn " + orderId);
    }

    const remaining = getRemainingDebt_(orderId);

    if (remaining <= 0) {
      throw new Error("Đơn hàng đã hết công nợ: " + orderId);
    }

    if (amount > remaining) {
      throw new Error(
        "Phân bổ vượt công nợ đơn " + orderId +
        ". Còn nợ: " + remaining
      );
    }

    allocationTotal = roundMoney_(
      allocationTotal + amount
    );

    validated.push({
      orderId: orderId,
      order: order,
      amount: amount,
      remainingBefore: remaining
    });
  });

  if (allocationTotal !== paymentTotal) {
    throw new Error(
      "Tổng phân bổ (" + allocationTotal +
      ") không bằng tổng chứng từ (" + paymentTotal + ")."
    );
  }

  const paymentId = newId_("PAYMENT");
  const allocationIdPrefix = newId_("ALLOC");

  const paymentSheet = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const allocationSheet = getSheet_(
    CONFIG.SHEET_NAMES.ALLOCATIONS
  );

  // Giai đoạn 2: chuẩn bị toàn bộ dữ liệu.
  const paymentRows = [];
  const allocationRows = [];
  const orderUpdates = [];

  validated.forEach((x, i) => {
    paymentRows.push([
      paymentId + "_" + (i + 1),
      x.orderId,
      nowString_(),
      x.amount,
      paymentMethod,
      body.paymentImage || "",
      body.note || "Thu gộp",
      body.user || "SYSTEM"
    ]);

    allocationRows.push([
      allocationIdPrefix + "_" + (i + 1),
      paymentId,
      x.orderId,
      x.order.MaHoaDon || "",
      x.amount,
      paymentMethod,
      body.paymentImage || "",
      nowString_(),
      body.user || "SYSTEM"
    ]);

    orderUpdates.push({
      order: x.order,
      total: getActualTotal_(x.orderId),
      paid: roundMoney_(
        getPaidAmount_(x.orderId) + x.amount
      )
    });
  });

  // Giai đoạn 3: ghi dữ liệu.
  // Google Sheets không hỗ trợ transaction rollback thực sự.
  // Do đó cần kiểm thử và sao lưu trước khi chạy production.
  appendRows_(paymentSheet, paymentRows);
  appendRows_(allocationSheet, allocationRows);

  const orderSheet = getSheet_(CONFIG.SHEET_NAMES.HEADER);

  orderUpdates.forEach(x => {
    const debt = roundMoney_(x.total - x.paid);

    updateObjectRow_(
      orderSheet,
      x.order.__row,
      {
        TongTienThucTe: x.total,
        TienKhachDaTra: x.paid,
        TienConThieu: debt,
        LanCapNhatCuoi: nowString_()
      }
    );

    writeOrderLog_(
      x.order.MaDonHang,
      "TienKhachDaTra",
      toNumber_(x.order.TienKhachDaTra),
      x.paid,
      body.user,
      "MULTI_PAYMENT",
      body.paymentImage || ""
    );
  });

  auditLog_(
    "MULTI_ORDER_PAYMENT",
    paymentId,
    body.user,
    "SUCCESS",
    JSON.stringify({
      total: paymentTotal,
      orders: validated.length,
      allocations: validated
    })
  );

  return {
    success: true,
    paymentId: paymentId,
    totalAmount: paymentTotal,
    processedOrders: validated.length,
    allocations: validated.map(x => ({
      orderId: x.orderId,
      amount: x.amount,
      remainingBefore: x.remainingBefore
    }))
  };
}



/**
 * ============================================================
 * KV DEBT APP V2
 * PART 3/4
 * VAT - HANDOVER - DASHBOARD - ORDER DETAIL
 * ============================================================
 */

/**
 * ------------------------------------------------------------
 * TAX PROFILE
 * ------------------------------------------------------------
 */

function saveTaxProfile_(body) {
  const customerCode = String(
    body.customerCode || body.MaKhachHang || ""
  ).trim();

  const name = requiredString_(
    body.companyName || body.TenDonVi,
    "Thiếu tên pháp nhân."
  );

  const taxCode = String(
    body.taxCode || body.MaSoThue_CCCD || ""
  ).trim();

  const type = String(
    body.entityType || body.LoaiDoiTuong || ""
  ).trim();

  const allowedTypes = [
    "DoanhNghiep",
    "HoKinhDoanh",
    "CaNhan_CCCD"
  ];

  if (allowedTypes.indexOf(type) === -1) {
    throw new Error("Loại pháp nhân không hợp lệ.");
  }

  if (!taxCode) {
    throw new Error("Thiếu mã số thuế hoặc CCCD.");
  }

  if (taxCode.length > 30) {
    throw new Error("Mã số thuế/CCCD không hợp lệ.");
  }

  const sheet = getSheet_(
    CONFIG.SHEET_NAMES.TAX_PROFILES
  );

  const existing = readObjects_(sheet).find(x =>
    String(x.MaKhachHang || "") === customerCode &&
    String(x.MaSoThue_CCCD || "") === taxCode
  );

  const data = {
    ID_PhapNhan: existing
      ? existing.ID_PhapNhan
      : newId_("TAX"),

    MaKhachHang: customerCode,
    LoaiDoiTuong: type,
    MaSoThue_CCCD: taxCode,
    TenDonVi: name,
    DiaChiHoaDon: String(
      body.address || body.DiaChiHoaDon || ""
    ),
    EmailNhanHD: String(
      body.email || body.EmailNhanHD || ""
    ),
    NguoiLienHe: String(
      body.contact || body.NguoiLienHe || ""
    ),
    GhiChu: String(body.note || body.GhiChu || ""),
    NgayTao: existing
      ? existing.NgayTao
      : nowString_()
  };

  if (existing) {
    updateObjectRow_(
      sheet,
      existing.__row,
      data
    );
  } else {
    appendRows_(
      sheet,
      [rowFromObject_(data, sheet)]
    );
  }

  auditLog_(
    "SAVE_TAX_PROFILE",
    data.ID_PhapNhan,
    body.user,
    "SUCCESS",
    JSON.stringify(data)
  );

  return {
    success: true,
    taxProfile: data
  };
}

/**
 * ------------------------------------------------------------
 * CREATE VAT REQUEST
 * ------------------------------------------------------------
 */

function createVatRequest_(body) {
  const orderId = requiredString_(
    body.orderId || body.MaDonHang,
    "Thiếu mã đơn hàng."
  );

  const order = getOrderHeader_(orderId);

  if (!order) {
    throw new Error("Không tìm thấy đơn hàng.");
  }

  const amount = assertPositiveMoney_(
    body.vatAmount ||
    body.GiaTriXuatVAT ||
    order.TongTienThucTe,
    "Giá trị xuất VAT"
  );

  const maxAmount = toNumber_(order.TongTienThucTe);

  if (amount > maxAmount) {
    throw new Error(
      "Giá trị VAT vượt giá trị thực giao."
    );
  }

  const sheet = getSheet_(
    CONFIG.SHEET_NAMES.VAT_REQUESTS
  );

  const pending = readObjects_(sheet).find(x =>
    String(x.MaDonHang) === orderId &&
    ["1_ChoXuat", "0_ChoDuyet"].includes(
      String(x.TrangThai)
    )
  );

  if (pending) {
    throw new Error(
      "Đơn hàng đã có yêu cầu VAT đang chờ xử lý: " +
      pending.MaYeuCau
    );
  }

  const request = {
    MaYeuCau: newId_("VAT"),
    MaDonHang: orderId,
    ID_PhapNhan: body.taxProfileId || body.ID_PhapNhan || "",
    LoaiDoiTuong: body.entityType || body.LoaiDoiTuong || "",
    MaSoThue_CCCD: body.taxCode || body.MaSoThue_CCCD || "",
    TenDonVi: body.companyName || body.TenDonVi || "",
    DiaChiHoaDon: body.address || body.DiaChiHoaDon || "",
    EmailNhanHD: body.email || body.EmailNhanHD || "",
    GiaTriXuatVAT: amount,
    TrangThai: "1_ChoXuat",
    LyDoTuChoi: "",
    SoHoaDonVAT: "",
    KyHieuHD: "",
    NgayXuatHD: "",
    LinkFileHD_Drive: "",
    LinkChungTuThanhToan: body.paymentEvidence || "",
    NgayTao: nowString_(),
    NguoiYeuCau: body.user || "SYSTEM",
    KetoanXuLy: ""
  };

  if (!request.TenDonVi || !request.MaSoThue_CCCD) {
    throw new Error("Thiếu thông tin pháp nhân xuất VAT.");
  }

  appendRows_(
    sheet,
    [rowFromObject_(request, sheet)]
  );

  const orderSheet = getSheet_(
    CONFIG.SHEET_NAMES.HEADER
  );

  updateObjectRow_(
    orderSheet,
    order.__row,
    {
      YeuCauXuatHD: true,
      TrangThaiXuatHD: "1_ChoXuat",
      LanCapNhatCuoi: nowString_()
    }
  );

  auditLog_(
    "CREATE_VAT_REQUEST",
    request.MaYeuCau,
    body.user,
    "SUCCESS",
    JSON.stringify({
      orderId: orderId,
      amount: amount
    })
  );

  return {
    success: true,
    request: request
  };
}

/**
 * ------------------------------------------------------------
 * ACCOUNTANT UPDATE VAT
 * ------------------------------------------------------------
 */

function accountantUpdateVat_(body) {
  const requestId = requiredString_(
    body.requestId || body.MaYeuCau,
    "Thiếu mã yêu cầu VAT."
  );

  const status = String(
    body.status || body.TrangThai || ""
  ).trim();

  const allowedStatuses = [
    "2_DaXuat",
    "3_TuChoi_SuaLai"
  ];

  if (!allowedStatuses.includes(status)) {
    throw new Error("Trạng thái VAT không hợp lệ.");
  }

  const sheet = getSheet_(
    CONFIG.SHEET_NAMES.VAT_REQUESTS
  );

  const request = findObjectByField_(
    sheet,
    "MaYeuCau",
    requestId
  );

  if (!request) {
    throw new Error("Không tìm thấy yêu cầu VAT.");
  }

  if (request.TrangThai === "2_DaXuat") {
    throw new Error("Yêu cầu đã xuất hóa đơn, không thể sửa.");
  }

  if (status === "2_DaXuat") {
    const invoiceNo = requiredString_(
      body.invoiceNumber || body.SoHoaDonVAT,
      "Thiếu số hóa đơn VAT."
    );

    const symbol = requiredString_(
      body.invoiceSymbol || body.KyHieuHD,
      "Thiếu ký hiệu hóa đơn."
    );

    const invoiceDate = normalizeDateTime_(
      body.invoiceDate || body.NgayXuatHD
    );

    if (!invoiceDate) {
      throw new Error("Thiếu ngày xuất hóa đơn.");
    }

    const duplicate = readObjects_(sheet).find(x =>
      String(x.MaYeuCau) !== requestId &&
      String(x.SoHoaDonVAT) === invoiceNo &&
      String(x.KyHieuHD) === symbol
    );

    if (duplicate) {
      throw new Error("Số hóa đơn và ký hiệu đã tồn tại.");
    }

    updateObjectRow_(
      sheet,
      request.__row,
      {
        TrangThai: status,
        SoHoaDonVAT: invoiceNo,
        KyHieuHD: symbol,
        NgayXuatHD: invoiceDate,
        LinkFileHD_Drive: body.invoiceFile || "",
        LyDoTuChoi: "",
        KetoanXuLy: body.user || "ACCOUNTANT"
      }
    );

  } else {
    const reason = requiredString_(
      body.reason || body.LyDoTuChoi,
      "Cần nhập lý do từ chối."
    );

    updateObjectRow_(
      sheet,
      request.__row,
      {
        TrangThai: status,
        LyDoTuChoi: reason,
        KetoanXuLy: body.user || "ACCOUNTANT"
      }
    );
  }

  const order = getOrderHeader_(request.MaDonHang);

  if (order) {
    updateObjectRow_(
      getSheet_(CONFIG.SHEET_NAMES.HEADER),
      order.__row,
      {
        TrangThaiXuatHD: status,
        LinkHoaDonVAT: status === "2_DaXuat"
          ? (body.invoiceFile || "")
          : "",
        LanCapNhatCuoi: nowString_()
      }
    );
  }

  auditLog_(
    "ACCOUNTANT_UPDATE_VAT",
    requestId,
    body.user,
    "SUCCESS",
    JSON.stringify({
      status: status,
      reason: body.reason || ""
    })
  );

  return {
    success: true,
    requestId: requestId,
    status: status
  };
}

/**
 * ------------------------------------------------------------
 * CLEAR NEED RECHECK
 * ------------------------------------------------------------
 */

function clearNeedRecheck_(body) {
  const orderId = requiredString_(
    body.orderId || body.MaDonHang,
    "Thiếu mã đơn hàng."
  );

  const order = getOrderHeader_(orderId);

  if (!order) {
    throw new Error("Không tìm thấy đơn hàng.");
  }

  if (!body.reason && !body.confirmed) {
    throw new Error(
      "Cần có lý do hoặc xác nhận xử lý đối soát."
    );
  }

  updateObjectRow_(
    getSheet_(CONFIG.SHEET_NAMES.HEADER),
    order.__row,
    {
      CanDoiSoatLai: false,
      LanCapNhatCuoi: nowString_()
    }
  );

  writeOrderLog_(
    orderId,
    "CanDoiSoatLai",
    true,
    false,
    body.user,
    "CLEAR_RECHECK",
    body.evidence || ""
  );

  auditLog_(
    "CLEAR_NEED_RECHECK",
    orderId,
    body.user,
    "SUCCESS",
    body.reason || ""
  );

  return {
    success: true,
    orderId: orderId
  };
}

/**
 * ------------------------------------------------------------
 * HANDOVER IMPORT
 * ------------------------------------------------------------
 */

function importHandoverDebtSlips_(items, user) {
  if (!Array.isArray(items)) {
    throw new Error("Dữ liệu phiếu bàn giao không hợp lệ.");
  }

  const sheet = getSheet_(
    CONFIG.SHEET_NAMES.HANDOVER
  );

  const existing = readObjects_(sheet);
  const index = {};

  existing.forEach(x => {
    const key = String(x.MaPhieu || "").trim();
    if (key) index[key] = x;
  });

  const prepared = [];
  const seen = {};

  items.forEach(input => {
    const slipCode = requiredString_(
      input.MaPhieu || input.slipCode || input.maPhieu,
      "Phiếu thiếu mã phiếu."
    );

    const batchCode = String(
      input.MaBanGiao || input.batchCode || ""
    ).trim();

    const uniqueKey = batchCode + "|" + slipCode;

    if (seen[uniqueKey]) {
      throw new Error("Phiếu bị lặp trong dữ liệu nhập.");
    }

    seen[uniqueKey] = true;

    const amount = assertPositiveMoney_(
      input.SoTienNPP || input.amount,
      "Số tiền phiếu"
    );

    const old = index[slipCode];

    if (old) {
      if (roundMoney_(old.SoTienNPP) !== amount) {
        throw new Error(
          "Mã phiếu đã tồn tại với số tiền khác: " + slipCode
        );
      }
    }

    prepared.push({
      MaBanGiao: batchCode || newId_("BATCH"),
      NgayPhieu: normalizeDateTime_(
        input.NgayPhieu || input.slipDate
      ),
      MaPhieu: slipCode,
      KhachHang: String(
        input.KhachHang || input.customerName || ""
      ),
      SoTienNPP: amount,
      SoTienThucTe: "",
      ChenhLech: "",
      TrangThaiDoiSoat: "CHO_DOI_SOAT",
      LyDoDieuChinh: "",
      LinkChungTuDrive: "",
      NguoiGiao: String(
        input.NguoiGiao || input.deliveredBy || user || ""
      ),
      NgayGiao: normalizeDateTime_(
        input.NgayGiao || input.deliveryDate
      ),
      NguoiDoiSoat: "",
      NgayDoiSoat: ""
    });
  });

  if (prepared.length) {
    appendRows_(
      sheet,
      prepared.map(x => rowFromObject_(x, sheet))
    );
  }

  auditLog_(
    "IMPORT_HANDOVER",
    "HANDOVER",
    user,
    "SUCCESS",
    JSON.stringify({
      received: items.length,
      inserted: prepared.length,
      skipped: items.length - prepared.length
    })
  );

  return {
    success: true,
    received: items.length,
    inserted: prepared.length,
    skipped: items.length - prepared.length
  };
}

/**
 * ------------------------------------------------------------
 * HANDOVER RECONCILIATION
 * ------------------------------------------------------------
 */

function reconcileHandoverSlip_(body) {
  const slipCode = requiredString_(
    body.slipCode || body.MaPhieu,
    "Thiếu mã phiếu."
  );

  const sheet = getSheet_(
    CONFIG.SHEET_NAMES.HANDOVER
  );

  const slip = findObjectByField_(
    sheet,
    "MaPhieu",
    slipCode
  );

  if (!slip) {
    throw new Error("Không tìm thấy phiếu bàn giao.");
  }

  if (slip.TrangThaiDoiSoat === "DA_DOI_SOAT") {
    throw new Error("Phiếu đã được đối soát.");
  }

  const actual = assertNonNegative_(
    body.actualAmount !== undefined
      ? body.actualAmount
      : body.SoTienThucTe,
    "Số tiền thực tế"
  );

  const expected = toNumber_(slip.SoTienNPP);
  const difference = roundMoney_(actual - expected);

  const reason = String(
    body.reason || body.LyDoDieuChinh || ""
  ).trim();

  if (difference !== 0 && !reason) {
    throw new Error(
      "Có chênh lệch, cần ghi rõ lý do điều chỉnh."
    );
  }

  updateObjectRow_(
    sheet,
    slip.__row,
    {
      SoTienThucTe: actual,
      ChenhLech: difference,
      TrangThaiDoiSoat: "DA_DOI_SOAT",
      LyDoDieuChinh: reason,
      LinkChungTuDrive: body.evidence || body.fileUrl || "",
      NguoiDoiSoat: body.user || "SYSTEM",
      NgayDoiSoat: nowString_()
    }
  );

  auditLog_(
    "RECONCILE_HANDOVER",
    slipCode,
    body.user,
    "SUCCESS",
    JSON.stringify({
      expected: expected,
      actual: actual,
      difference: difference,
      reason: reason
    })
  );

  return {
    success: true,
    slipCode: slipCode,
    expected: expected,
    actual: actual,
    difference: difference,
    status: "DA_DOI_SOAT"
  };
}

/**
 * ------------------------------------------------------------
 * DASHBOARD
 * ------------------------------------------------------------
 */

function getDashboardData_(query, filter, batchCode) {
  const headerSheet = getSheet_(
    CONFIG.SHEET_NAMES.HEADER
  );

  const paymentSheet = getSheet_(
    CONFIG.SHEET_NAMES.PAYMENTS
  );

  const vatSheet = getSheet_(
    CONFIG.SHEET_NAMES.VAT_REQUESTS
  );

  const handoverSheet = getSheet_(
    CONFIG.SHEET_NAMES.HANDOVER
  );

  const orders = readObjects_(headerSheet);
  const payments = readObjects_(paymentSheet);
  const vatRequests = readObjects_(vatSheet);
  const handovers = readObjects_(handoverSheet);

  const paymentTotals = {};

  payments.forEach(p => {
    const id = normalizeOrderId_(p.MaDonHang);

    paymentTotals[id] = roundMoney_(
      (paymentTotals[id] || 0) + toNumber_(p.SoTien)
    );
  });

  const vatByOrder = {};

  vatRequests.forEach(v => {
    vatByOrder[v.MaDonHang] = v;
  });

  const itemTotals = {};
  const allItems = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.ITEMS)
  );

  allItems.forEach(item => {
    const id = normalizeOrderId_(item.MaDonHang);

    itemTotals[id] = roundMoney_(
      (itemTotals[id] || 0) +
      toNumber_(item.SoLuongThucGiao) *
      toNumber_(item.DonGia)
    );
  });

  const normalized = orders.map(o => {
    const id = normalizeOrderId_(o.MaDonHang);

    const actual = roundMoney_(
      itemTotals[id] || toNumber_(o.TongTienThucTe)
    );

    const paid = roundMoney_(
      paymentTotals[id] !== undefined
        ? paymentTotals[id]
        : toNumber_(o.TienKhachDaTra)
    );

    const debt = roundMoney_(actual - paid);

    const vat = vatByOrder[id] || {};

    return Object.assign({}, o, {
      totalActual: actual,
      alreadyPaid: paid,
      debtRemaining: debt,
      vatStatus: vat.TrangThai || o.TrangThaiXuatHD || "",
      vatRequest: vat
    });
  });

  let filtered = normalized;

  const q = String(query || "").trim().toLowerCase();

  if (q) {
    filtered = filtered.filter(o => [
      o.MaDonHang,
      o.MaHoaDon,
      o.TenKhachHang,
      o.DienThoai,
      o.DiaChi
    ].join(" ").toLowerCase().includes(q));
  }

  switch (String(filter || "ALL")) {
    case "DEBT":
      filtered = filtered.filter(o => o.debtRemaining > 0);
      break;

    case "PARTIAL_DELIVERY":
      filtered = filtered.filter(o =>
        ["GiaoMotPhan", "ChuaGiao"].includes(
          String(o.TrangThaiGiaoHang)
        )
      );
      break;

    case "NEED_RECHECK":
      filtered = filtered.filter(o =>
        o.CanDoiSoatLai === true ||
        String(o.CanDoiSoatLai).toLowerCase() === "true"
      );
      break;

    case "VAT_PENDING":
      filtered = filtered.filter(o =>
        o.vatStatus === "1_ChoXuat"
      );
      break;
  }

  const totalActual = normalized.reduce(
    (sum, x) => sum + x.totalActual, 0
  );

  const totalPaid = normalized.reduce(
    (sum, x) => sum + x.alreadyPaid, 0
  );

  const totalDebt = normalized.reduce(
    (sum, x) => sum + x.debtRemaining, 0
  );

  const pendingVat = vatRequests.filter(x =>
    x.TrangThai === "1_ChoXuat"
  ).length;

  const pendingHandover = handovers.filter(x =>
    x.TrangThaiDoiSoat !== "DA_DOI_SOAT"
  ).length;

  const stats = {
    totalOrders: normalized.length,
    totalActual: roundMoney_(totalActual),
    totalPaid: roundMoney_(totalPaid),
    totalDebt: roundMoney_(totalDebt),
    pendingVat: pendingVat,
    pendingHandover: pendingHandover,
    deliveredOrders: normalized.filter(x =>
      x.TrangThaiGiaoHang === "DaGiaoDu"
    ).length
  };

  // Không trả quá nhiều đơn cho một lần tải.
  const limitedOrders = filtered.slice(
    0,
    CONFIG.MAX_SEARCH_RESULTS
  );

  const filteredHandovers = batchCode
    ? handovers.filter(x =>
        String(x.MaBanGiao) === String(batchCode)
      )
    : handovers;

  return {
    success: true,
    orders: limitedOrders,
    vatRequests: vatRequests,
    handovers: filteredHandovers,
    stats: stats
  };
}

/**
 * ------------------------------------------------------------
 * ORDER DETAIL
 * ------------------------------------------------------------
 */

function getOrderDetail_(orderId) {
  const order = getOrderHeader_(orderId);

  if (!order) {
    throw new Error("Không tìm thấy đơn hàng.");
  }

  const items = getOrderItems_(orderId);

  const payments = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.PAYMENTS)
  ).filter(x =>
    normalizeOrderId_(x.MaDonHang) === orderId
  );

  const vatRequests = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS)
  ).filter(x =>
    normalizeOrderId_(x.MaDonHang) === orderId
  );

  const logs = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER)
  ).filter(x =>
    normalizeOrderId_(x.MaDonHang) === orderId
  );

  const itemLogs = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM)
  ).filter(x =>
    normalizeOrderId_(x.MaDonHang) === orderId
  );

  const taxProfiles = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.TAX_PROFILES)
  ).filter(x =>
    !x.MaKhachHang ||
    String(x.MaKhachHang) === String(order.MaKhachHang)
  );

  const actualTotal = roundMoney_(
    items.reduce((sum, item) =>
      sum + toNumber_(item.SoLuongThucGiao) *
      toNumber_(item.DonGia), 0)
  );

  const alreadyPaid = roundMoney_(
    payments.reduce((sum, payment) =>
      sum + toNumber_(payment.SoTien), 0)
  );

  const debtRemaining = roundMoney_(
    actualTotal - alreadyPaid
  );

  return {
    success: true,

    order: Object.assign({}, order, {
      totalActual: actualTotal,
      alreadyPaid: alreadyPaid,
      debtRemaining: debtRemaining
    }),

    items: items,
    taxProfiles: taxProfiles,
    payments: payments,
    vatRequests: vatRequests,

    logs: logs.concat(itemLogs).sort((a, b) =>
      String(b.ThoiGianGhi || "")
        .localeCompare(String(a.ThoiGianGhi || ""))
    )
  };
}

/**
 * ============================================================
 * KV DEBT APP V2
 * PART 4/4
 * DRIVE - IDEMPOTENCY - AUDIT - SYSTEM HEALTH
 * ============================================================
 */

/**
 * ------------------------------------------------------------
 * GOOGLE DRIVE
 * ------------------------------------------------------------
 */

function getOrCreateFolder_(parent, folderName) {
  const folders = parent.getFoldersByName(folderName);

  if (folders.hasNext()) {
    return folders.next();
  }

  return parent.createFolder(folderName);
}

function getRootFolder_() {
  const id = PropertiesService.getScriptProperties()
    .getProperty("ROOT_FOLDER_ID");

  if (id) {
    try {
      return DriveApp.getFolderById(id);
    } catch (err) {
      console.warn("Root folder ID invalid. Recreating.");
    }
  }

  const folder = getOrCreateFolder_(
    DriveApp.getRootFolder(),
    CONFIG.ROOT_FOLDER_NAME
  );

  PropertiesService.getScriptProperties()
    .setProperty("ROOT_FOLDER_ID", folder.getId());

  return folder;
}

function saveBase64File_(fileData, category, referenceId) {
  if (!fileData || typeof fileData !== "object") {
    throw new Error("Dữ liệu file không hợp lệ.");
  }

  const fileName = sanitizeName_(
    fileData.fileName || "chung-tu"
  );

  const mimeType = String(
    fileData.mimeType || "application/octet-stream"
  ).toLowerCase();

  const base64 = String(fileData.base64 || "")
    .replace(/^data:[^;]+;base64,/, "")
    .trim();

  if (!base64) {
    throw new Error("File không có dữ liệu.");
  }

  const allowedMimeTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf"
  ];

  if (!allowedMimeTypes.includes(mimeType)) {
    throw new Error("Định dạng file không được hỗ trợ.");
  }

  // Kiểm tra dung lượng base64 trước khi giải mã.
  if (base64.length > Math.ceil(CONFIG.MAX_FILE_SIZE * 1.4)) {
    throw new Error("File vượt quá dung lượng cho phép.");
  }

  let bytes;

  try {
    bytes = Utilities.base64Decode(base64);
  } catch (err) {
    throw new Error("Không thể giải mã file.");
  }

  if (bytes.length > CONFIG.MAX_FILE_SIZE) {
    throw new Error("Dung lượng file tối đa là 5MB.");
  }

  if (!bytes.length) {
    throw new Error("File rỗng.");
  }

  const folder = getOrCreateFolder_(
    getRootFolder_(),
    sanitizeName_(category || "ChungTu")
  );

  const refFolder = getOrCreateFolder_(
    folder,
    sanitizeName_(referenceId || "KhongPhanLoai")
  );

  const blob = Utilities.newBlob(
    bytes,
    mimeType,
    fileName
  );

  const file = refFolder.createFile(blob);

  // Không bật ANYONE_WITH_LINK.
  // Quyền truy cập tuân theo quyền của thư mục và file.
  auditLog_(
    "UPLOAD_FILE",
    file.getId(),
    "SYSTEM",
    "SUCCESS",
    JSON.stringify({
      fileName: fileName,
      mimeType: mimeType,
      size: bytes.length,
      category: category
    })
  );

  return {
    fileId: file.getId(),
    fileName: file.getName(),
    mimeType: mimeType,
    size: bytes.length,
    url: file.getUrl(),
    downloadUrl: "https://drive.google.com/uc?id=" +
      encodeURIComponent(file.getId())
  };
}

function deleteDriveFile_(fileId) {
  const id = requiredString_(
    fileId,
    "Thiếu ID file."
  );

  const file = DriveApp.getFileById(id);

  // Đưa vào thùng rác thay vì xóa vĩnh viễn.
  file.setTrashed(true);

  auditLog_(
    "TRASH_DRIVE_FILE",
    id,
    "SYSTEM",
    "SUCCESS",
    ""
  );

  return {
    success: true,
    fileId: id
  };
}

/**
 * ------------------------------------------------------------
 * IDEMPOTENCY
 * ------------------------------------------------------------
 *
 * Caller must supply requestId for reliable retry protection.
 * Do not generate a new requestId when retrying the same
 * business transaction.
 */

function getIdempotencyRecord_(requestId) {
  const sheet = getSheet_(
    CONFIG.SHEET_NAMES.IDEMPOTENCY
  );

  return findObjectByField_(
    sheet,
    "RequestID",
    requestId
  );
}

function saveIdempotencyRecord_(
  requestId,
  action,
  status,
  result
) {
  const sheet = getSheet_(
    CONFIG.SHEET_NAMES.IDEMPOTENCY
  );

  const old = getIdempotencyRecord_(requestId);

  const data = {
    RequestID: requestId,
    Action: action,
    Status: status,
    CreatedAt: nowString_(),
    ResultJSON: JSON.stringify(result || {})
  };

  if (old) {
    updateObjectRow_(
      sheet,
      old.__row,
      data
    );
  } else {
    appendRows_(
      sheet,
      [rowFromObject_(data, sheet)]
    );
  }
}

function processIdempotentRequest_(body, handler) {
  const requestId = String(
    body.requestId || body.idempotencyKey || ""
  ).trim();

  // Frontend cũ chưa bắt buộc gửi requestId.
  // Không giả lập chống trùng khi chưa có khóa ổn định.
  if (!requestId) {
    return handler();
  }

  if (requestId.length > 150) {
    throw new Error("Request ID không hợp lệ.");
  }

  const existing = getIdempotencyRecord_(requestId);

  if (existing) {
    if (existing.Action !== body.action) {
      throw new Error(
        "Request ID đã được sử dụng cho action khác."
      );
    }

    if (existing.Status === "SUCCESS") {
      return JSON.parse(existing.ResultJSON || "{}");
    }

    if (existing.Status === "PROCESSING") {
      throw new Error(
        "Giao dịch đang được xử lý. Vui lòng kiểm tra trạng thái."
      );
    }
  }

  saveIdempotencyRecord_(
    requestId,
    body.action,
    "PROCESSING",
    {}
  );

  try {
    const result = handler();

    saveIdempotencyRecord_(
      requestId,
      body.action,
      "SUCCESS",
      result
    );

    return result;

  } catch (err) {
    saveIdempotencyRecord_(
      requestId,
      body.action,
      "FAILED",
      {
        error: safeErrorMessage_(err)
      }
    );

    throw err;
  }
}

/**
 * ------------------------------------------------------------
 * POST ACTION DISPATCH
 * ------------------------------------------------------------
 */

function dispatchPostAction_(body) {
  switch (body.action) {

    case "importOrders":
      return importKiotVietOrders_(
        body.rows || [],
        body.sourceLabel || "Manual_KiotViet_Import",
        body.user || "Admin",
        Boolean(body.skipInitialLog)
      );

    case "saveDeliveryAndPayment":
      return saveDeliveryAndPayment_(body);

    case "saveTaxProfile":
      return saveTaxProfile_(body);

    case "createVatRequest":
      return createVatRequest_(body);

    case "accountantUpdateVat":
      return accountantUpdateVat_(body);

    case "clearNeedRecheck":
      return clearNeedRecheck_(body);

    case "importHandoverDebtSlips":
      return importHandoverDebtSlips_(
        body.items || [],
        body.user || "Admin"
      );

    case "reconcileHandoverSlip":
      return reconcileHandoverSlip_(body);

    case "applyMultiOrderPayment":
      return applyMultiOrderPayment_(body);

    default:
      throw new Error("Action không được hỗ trợ.");
  }
}



/**
 * ------------------------------------------------------------
 * DATA INTEGRITY CHECK
 * ------------------------------------------------------------
 */

function validateDebtIntegrity_() {
  const orders = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.HEADER)
  );

  const payments = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.PAYMENTS)
  );

  const items = readObjects_(
    getSheet_(CONFIG.SHEET_NAMES.ITEMS)
  );

  const issues = [];

  const orderIds = {};

  orders.forEach(order => {
    const id = normalizeOrderId_(order.MaDonHang);

    if (!id) {
      issues.push({
        type: "EMPTY_ORDER_ID",
        row: order.__row
      });
      return;
    }

    if (orderIds[id]) {
      issues.push({
        type: "DUPLICATE_ORDER_ID",
        orderId: id,
        rows: [orderIds[id], order.__row]
      });
    }

    orderIds[id] = order.__row;
  });

  const paymentTotals = {};

  payments.forEach(payment => {
    const id = normalizeOrderId_(payment.MaDonHang);
    const amount = toNumber_(payment.SoTien);

    if (!orderIds[id]) {
      issues.push({
        type: "PAYMENT_ORDER_NOT_FOUND",
        paymentId: payment.MaGiaoDich,
        orderId: id
      });
    }

    if (amount < 0) {
      issues.push({
        type: "NEGATIVE_PAYMENT",
        paymentId: payment.MaGiaoDich,
        amount: amount
      });
    }

    paymentTotals[id] = roundMoney_(
      (paymentTotals[id] || 0) + amount
    );
  });

  const itemTotals = {};

  items.forEach(item => {
    const id = normalizeOrderId_(item.MaDonHang);

    if (!orderIds[id]) {
      issues.push({
        type: "ITEM_ORDER_NOT_FOUND",
        itemId: item.RowKey,
        orderId: id
      });
    }

    const ordered = toNumber_(item.SoLuongDat);
    const delivered = toNumber_(item.SoLuongThucGiao);

    if (delivered < 0 || delivered > ordered) {
      issues.push({
        type: "INVALID_DELIVERY_QUANTITY",
        itemId: item.RowKey,
        ordered: ordered,
        delivered: delivered
      });
    }

    itemTotals[id] = roundMoney_(
      (itemTotals[id] || 0) +
      delivered * toNumber_(item.DonGia)
    );
  });

  orders.forEach(order => {
    const id = normalizeOrderId_(order.MaDonHang);

    const calculatedTotal = roundMoney_(
      itemTotals[id] || 0
    );

    const calculatedPaid = roundMoney_(
      paymentTotals[id] || 0
    );

    const calculatedDebt = roundMoney_(
      calculatedTotal - calculatedPaid
    );

    const storedDebt = toNumber_(order.TienConThieu);

    if (
      Math.abs(calculatedDebt - storedDebt) > 1
    ) {
      issues.push({
        type: "DEBT_MISMATCH",
        orderId: id,
        calculated: calculatedDebt,
        stored: storedDebt
      });
    }
  });

  return {
    success: issues.length === 0,
    totalOrders: orders.length,
    totalPayments: payments.length,
    totalItems: items.length,
    issueCount: issues.length,
    issues: issues.slice(0, 500)
  };
}

/**
 * ------------------------------------------------------------
 * SYSTEM HEALTH
 * ------------------------------------------------------------
 */

function getSystemHealth_() {
  const structure = validateSystemStructure();

  const ss = getSS_();

  const sheetStats = {};

  Object.keys(SCHEMAS).forEach(name => {
    const sh = ss.getSheetByName(name);

    sheetStats[name] = sh
      ? {
          rows: Math.max(0, sh.getLastRow() - 1),
          columns: sh.getLastColumn()
        }
      : null;
  });

  return {
    success: structure.success,
    version: CONFIG.VERSION,
    timestamp: nowString_(),
    timezone: CONFIG.TIMEZONE,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    structure: structure,
    sheets: sheetStats
  };
}

/**
 * ------------------------------------------------------------
 * MANUAL ADMIN TOOLS
 * ------------------------------------------------------------
 */

function runSystemHealthCheck() {
  const result = getSystemHealth_();

  Logger.log(JSON.stringify(result, null, 2));

  return result;
}

function runDebtIntegrityCheck() {
  const result = validateDebtIntegrity_();

  Logger.log(JSON.stringify(result, null, 2));

  auditLog_(
    "DEBT_INTEGRITY_CHECK",
    "SYSTEM",
    "ADMIN",
    result.success ? "SUCCESS" : "WARNING",
    JSON.stringify({
      issueCount: result.issueCount
    })
  );

  return result;
}

function createDatabaseBackup() {
  const ss = getSS_();

  const root = getRootFolder_();

  const backupName =
    "KV_DEBT_BACKUP_" +
    Utilities.formatDate(
      new Date(),
      CONFIG.TIMEZONE,
      "yyyyMMdd_HHmmss"
    );

  const backup = DriveApp.getFileById(ss.getId())
    .makeCopy(backupName, root);

  auditLog_(
    "CREATE_DATABASE_BACKUP",
    backup.getId(),
    "ADMIN",
    "SUCCESS",
    backupName
  );

  return {
    success: true,
    backupId: backup.getId(),
    backupName: backup.getName(),
    url: backup.getUrl()
  };
}
