/**
 * ============================================================
 * KV DEBT & VAT BACKEND CORE - ENTERPRISE EDITION V2.5
 * File: Code.gs
 * Timezone: Asia/Ho_Chi_Minh
 * Database: Google Sheets (Indexed Batch Read/Write)
 * Storage: Google Drive (Structured Folders)
 * ============================================================
 */

const CONFIG = Object.freeze({
  VERSION: "2.5.0",
  TIMEZONE: "Asia/Ho_Chi_Minh",
  ROOT_FOLDER_NAME: "KV_QuanLy_CongNo_HoaDon_VAT",

  MAX_IMPORT_ROWS: 600,
  MAX_MULTI_PAYMENT_ORDERS: 80,
  MAX_FILE_SIZE: 10 * 1024 * 1024, // 10MB
  MAX_SEARCH_RESULTS: 200,
  DEFAULT_PAGE_SIZE: 100,
  LOCK_TIMEOUT: 30000,
  DASH_CACHE_TTL: 20,
  IMPORT_QUEUE_MAX_ROWS: 250,
  IMPORT_QUEUE_MAX_ATTEMPTS: 3,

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
    IMPORT_QUEUE: "KV_ImportQueue",
    AUDIT: "KV_Audit"
  },

  AUTH_MODE: "LEGACY_COMPAT"
});

var __KV_SHEET_CACHE = Object.create(null);
var __KV_HEADER_CACHE = Object.create(null);
var __KV_FOLDER_CACHE = Object.create(null);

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

  KV_ImportQueue: [
    "BatchID", "JobID", "ChunkIndex", "TotalChunks", "Status",
    "FileID", "RowsCount", "CreatedAt", "UpdatedAt", "Attempts",
    "CreatedOrders", "UpdatedOrders", "Error", "User", "SourceLabel", "NextRetryAt"
  ],

  KV_Audit: [
    "AuditID", "Timestamp", "Action",
    "TargetID", "Actor", "Result",
    "Details"
  ]
});

/**
 * ============================================================
 * 1. INITIALIZATION & SCHEMA SETUP
 * ============================================================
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
function doGet(e) {
  const params = (e && e.parameter) || {};
  const action = String(params.action || "ping").trim();

  try {
    let result;
    switch (action) {
      case "ping":
        result = {
          success: true,
          message: "KV Debt & VAT API V2.5 Ready",
          version: CONFIG.VERSION,
          serverTime: Date.now()
        };
        break;

      case "getDashboard":
        result = getDashboardData_(params.q || "", params.filter || "ALL", params.batchCode || "", params.offset || 0, params.limit || CONFIG.DEFAULT_PAGE_SIZE);
        break;

      case "getSnapshotManifest":
        result = getSnapshotManifest_();
        break;

      case "getSnapshotDashboard":
        result = getSnapshotDashboard_(
          params.periodType || "MONTH",
          requiredString_(params.period || params.month, "Thiếu kỳ tra cứu."),
          params.q || "", params.offset || 0, params.limit || CONFIG.DEFAULT_PAGE_SIZE
        );
        break;

      case "getOrderDetail":
        result = getOrderDetail_(requiredString_(params.orderId, "Thiếu mã đơn hàng."));
        break;

      case "health":
        result = getSystemHealth_();
        break;

      case "getImportBatchStatus":
        result = getImportBatchStatus_(requiredString_(params.batchId, "Thiếu mã import batch."));
        break;

      default:
        throw new Error("Không hỗ trợ GET action: " + action);
    }
    return jsonpOrJsonResponse_(result, params.callback);
  } catch (err) {
    console.error("GET API ERROR:", err.stack || err);
    return jsonpOrJsonResponse_({
  success: false,
  error: safeErrorMessage_(err)
}, params.callback);
  }
}

function doPost(e) {
  let lock = null;
  try {
    const raw = e && e.postData ? e.postData.contents : "";
    if (!raw) throw new Error("Request body trống.");
    if (raw.length > 15 * 1024 * 1024) throw new Error("Dung lượng payload vượt ngưỡng cho phép.");

    let body;
    try { body = JSON.parse(raw); }
    catch (err) { throw new Error("JSON payload không hợp lệ."); }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Request body không phải là một object.");
    }
    const action = requiredString_(body.action, "Thiếu action trong body.");
    validateActionPayload_(action, body);

    // Upload dùng khóa ngắn chỉ để đăng ký idempotency; truyền file lên Drive ngoài khóa.
    if (action === "uploadEvidence") {
      return jsonResponse_(processIdempotentUploadRequest_(body));
    }
    lock = LockService.getScriptLock();
    lock.waitLock(CONFIG.LOCK_TIMEOUT);
    const result = processIdempotentRequest_(body, function() {
      return dispatchPostAction_(body);
    });
    PropertiesService.getScriptProperties().setProperty("KV_DASH_CACHE_VERSION", String(Date.now()));
    PropertiesService.getScriptProperties().setProperty("KV_SNAPSHOT_DIRTY_AT", String(Date.now()));
    return jsonResponse_(result);
  } catch (err) {
    console.error("POST ERROR:", err.stack || err);
    return jsonResponse_({ success: false, error: safeErrorMessage_(err) });
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}

function dispatchPostAction_(body) {
  switch (body.action) {
    case "uploadEvidence":
      return uploadEvidence_(body);

    case "retryImportBatch":
      return retryImportBatch_(body);

    case "enqueueImportChunk":
      return enqueueImportChunk_(body);

    case "importOrders":
      return importKiotVietOrders_(
        body.rows || [],
        body.sourceLabel || "Manual_KiotViet_Import",
        body.user || "Admin",
        Boolean(body.skipInitialLog)
      );

    case "saveDeliveryAndPayment":
      return saveDeliveryAndPayment_(body);

    case "applyMultiOrderPayment":
      return applyMultiOrderPayment_(body);

    case "saveTaxProfile":
      return saveTaxProfile_(body);

    case "createVatRequest":
      return createVatRequest_(body);

    case "accountantUpdateVat":
      return accountantUpdateVat_(body);

    case "clearNeedRecheck":
      return clearNeedRecheck_(body);

    case "importHandoverDebtSlips":
      return importHandoverDebtSlips_(body.items || [], body.user || "Admin");

    case "reconcileHandoverSlip":
      return reconcileHandoverSlip_(body);

    default:
      throw new Error("Action không được hỗ trợ: " + body.action);
  }
}


/**
 * ============================================================
 * BACKGROUND IMPORT QUEUE
 * Each browser chunk is persisted as a Drive JSON file, then
 * processed by a single time-driven trigger. Sheets remains source
 * of truth; job checkpoints live in KV_ImportQueue.
 * ============================================================
 */
function installImportQueueTrigger_() {
  const triggers = ScriptApp.getProjectTriggers();
  const workers = triggers.filter(t => t.getHandlerFunction() === "processImportQueue");
  // Chỉ duy trì một worker trigger để tránh chạy trùng và tiêu hao quota.
  workers.slice(1).forEach(t => ScriptApp.deleteTrigger(t));
  if (!workers.length) {
    ScriptApp.newTrigger("processImportQueue").timeBased().everyMinutes(1).create();
  }
}

function enqueueImportChunk_(body) {
  const rows = body.rows;
  if (!Array.isArray(rows) || !rows.length) throw new Error("Lô import không có dữ liệu.");
  if (rows.length > CONFIG.IMPORT_QUEUE_MAX_ROWS) {
    throw new Error("Mỗi lô hàng đợi tối đa " + CONFIG.IMPORT_QUEUE_MAX_ROWS + " dòng.");
  }

  const batchId = requiredString_(body.batchId, "Thiếu Batch ID.");
  const chunkIndex = Number(body.chunkIndex);
  const totalChunks = Number(body.totalChunks);
  if (batchId.length > 100 || !Number.isInteger(chunkIndex) || chunkIndex < 0 ||
      !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 10000 ||
      chunkIndex >= totalChunks) {
    throw new Error("Thông tin lô import không hợp lệ.");
  }

  // Chống tạo job/file trùng khi client mất phản hồi HTTP rồi gửi lại.
  // doPost giữ ScriptLock trong lúc dispatch nên thao tác kiểm tra + tạo job là tuần tự.
  const sh = getSheet_(CONFIG.SHEET_NAMES.IMPORT_QUEUE);
  const jobs = readObjects_(sh);
  const existing = jobs.find(j =>
    String(j.BatchID) === batchId && Number(j.ChunkIndex) === chunkIndex
  );
  if (existing) {
    if (Number(existing.TotalChunks) !== totalChunks ||
        Number(existing.RowsCount) !== rows.length) {
      throw new Error("Chunk ID đã tồn tại nhưng metadata không khớp. Không ghi đè dữ liệu đã nhận.");
    }
    return {
      success: true, queued: true, duplicate: true,
      batchId: batchId, jobId: String(existing.JobID),
      chunkIndex: chunkIndex, rows: rows.length, status: String(existing.Status)
    };
  }

  const payload = {
    batchId: batchId,
    chunkIndex: chunkIndex,
    totalChunks: totalChunks,
    rows: rows,
    sourceLabel: String(body.sourceLabel || "KiotViet_Import_V2").substring(0, 120),
    user: String(body.user || "Admin").substring(0, 120),
    skipInitialLog: Boolean(body.skipInitialLog)
  };
  const payloadJson = JSON.stringify(payload);
  if (payloadJson.length > 8 * 1024 * 1024) {
    throw new Error("Chunk dữ liệu quá lớn (trên 8MB). Hãy giảm số dòng mỗi lô.");
  }

  const jobId = newId_("IMP");
  const folder = getOrCreateFolder_(getRootFolder_(), "IMPORT_QUEUE");
  const file = folder.createFile(
    "IMPORT_" + batchId + "_" + chunkIndex + ".json",
    payloadJson,
    MimeType.PLAIN_TEXT
  );
  const now = nowString_();
  const rec = {
    BatchID: batchId,
    JobID: jobId,
    ChunkIndex: chunkIndex,
    TotalChunks: totalChunks,
    Status: "QUEUED",
    FileID: file.getId(),
    RowsCount: rows.length,
    CreatedAt: now,
    UpdatedAt: now,
    Attempts: 0,
    CreatedOrders: 0,
    UpdatedOrders: 0,
    Error: "",
    User: payload.user,
    SourceLabel: payload.sourceLabel,
    NextRetryAt: ""
  };
  try {
    appendRows_(sh, [rowFromObject_(rec, sh)]);
  } catch (err) {
    // Giữ payload để đối chiếu nếu thao tác ghi Sheets có kết quả không rõ.
    console.error("IMPORT QUEUE REGISTER ERROR:", jobId, err.stack || err);
    throw err;
  }
  return {
    success: true, queued: true, duplicate: false,
    batchId: batchId, jobId: jobId, chunkIndex: chunkIndex, rows: rows.length
  };
}

function retryImportBatch_(body) {
  const batchId = requiredString_(body.batchId, "Thiếu Batch ID.");
  const sh = getSheet_(CONFIG.SHEET_NAMES.IMPORT_QUEUE);
  const jobs = readObjects_(sh).filter(x => String(x.BatchID) === batchId);
  if (!jobs.length) throw new Error("Không tìm thấy batch import.");
  let reset = 0;
  jobs.forEach(job => {
    if (job.Status === "FAILED" || job.Status === "RETRY_WAIT") {
      updateObjectRow_(sh, job.__row, {
        Status: "QUEUED", Attempts: 0, UpdatedAt: nowString_(),
        Error: "", NextRetryAt: ""
      });
      reset++;
    }
  });
  return { success: true, batchId: batchId, requeuedChunks: reset };
}

function getImportBatchStatus_(batchId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.IMPORT_QUEUE);
  const jobs = readObjects_(sh).filter(x => String(x.BatchID) === String(batchId));
  if (!jobs.length) return { success: false, error: "Không tìm thấy batch import." };
  const counts = { QUEUED: 0, PROCESSING: 0, COMPLETED: 0, RETRY_WAIT: 0, FAILED: 0 };
  let createdOrders = 0, updatedOrders = 0, rows = 0;
  jobs.forEach(j => {
    counts[j.Status] = (counts[j.Status] || 0) + 1;
    createdOrders += toNumber_(j.CreatedOrders);
    updatedOrders += toNumber_(j.UpdatedOrders);
    rows += toNumber_(j.RowsCount);
  });
  return {
    success: true, batchId: batchId, totalChunks: jobs.length,
    totalRows: rows, counts: counts,
    completedChunks: counts.COMPLETED || 0,
    failedChunks: counts.FAILED || 0,
    pendingChunks: (counts.QUEUED || 0) + (counts.PROCESSING || 0) + (counts.RETRY_WAIT || 0),
    createdOrders: createdOrders, updatedOrders: updatedOrders,
    status: counts.FAILED ? "FAILED" : ((counts.COMPLETED === jobs.length) ? "COMPLETED" : "PROCESSING"),
    jobs: jobs.map(j => ({
      chunkIndex: Number(j.ChunkIndex), status: j.Status,
      rows: Number(j.RowsCount), error: j.Error || ""
    }))
  };
}

/**
 * Trigger worker: one chunk per invocation to stay well below GAS runtime.
 * A stale PROCESSING job is safe to replay because importOrders is an upsert
 * keyed by order ID and item RowKey.
 */
function processImportQueue() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return { skipped: true, reason: "LOCKED" };

  const startedAt = Date.now();
  const deadline = startedAt + 4 * 60 * 1000; // Chừa biên an toàn trước giới hạn runtime GAS.
  const maxJobsPerRun = 20;
  let processed = 0, completed = 0, retried = 0, failed = 0;
  let cacheChanged = false;

  try {
    const sh = getSheet_(CONFIG.SHEET_NAMES.IMPORT_QUEUE);
    const jobs = readObjects_(sh);
    for (let i = 0; i < jobs.length; i++) {
      if (Date.now() >= deadline || processed >= maxJobsPerRun) break;
      const job = jobs[i];
      const now = Date.now();
      let eligible = job.Status === "QUEUED";
      if (job.Status === "RETRY_WAIT") {
        const retryAt = job.NextRetryAt ? new Date(job.NextRetryAt).getTime() : 0;
        eligible = !retryAt || !Number.isFinite(retryAt) || retryAt <= now;
      } else if (job.Status === "PROCESSING") {
        const updated = new Date(job.UpdatedAt).getTime();
        eligible = !Number.isFinite(updated) || now - updated > 10 * 60 * 1000;
      }
      if (!eligible) continue;

      const row = job.__row;
      const attempts = toNumber_(job.Attempts) + 1;
      updateObjectRow_(sh, row, {
        Status: "PROCESSING", Attempts: attempts,
        UpdatedAt: nowString_(), Error: ""
      });
      processed++;

      try {
        const file = DriveApp.getFileById(String(job.FileID));
        const payload = JSON.parse(file.getBlob().getDataAsString("UTF-8"));
        const result = importKiotVietOrders_(
          payload.rows || [],
          payload.sourceLabel || job.SourceLabel || "KiotViet_Import_V2",
          payload.user || job.User || "Admin",
          Boolean(payload.skipInitialLog)
        );
        if (!result || result.success !== true) {
          throw new Error((result && result.error) || "Import chunk thất bại.");
        }

        updateObjectRow_(sh, row, {
          Status: "COMPLETED", UpdatedAt: nowString_(),
          CreatedOrders: toNumber_(result.createdOrders),
          UpdatedOrders: toNumber_(result.updatedOrders),
          Error: "", NextRetryAt: ""
        });
        try { file.setTrashed(true); }
        catch (cleanupErr) { console.warn("Queue payload cleanup:", cleanupErr); }
        completed++;
        cacheChanged = true;
      } catch (err) {
        const message = safeErrorMessage_(err);
        const shouldRetry = attempts < CONFIG.IMPORT_QUEUE_MAX_ATTEMPTS;
        const next = shouldRetry ? new Date(Date.now() + Math.pow(2, attempts) * 60000) : null;
        updateObjectRow_(sh, row, {
          Status: shouldRetry ? "RETRY_WAIT" : "FAILED",
          UpdatedAt: nowString_(), Error: message,
          NextRetryAt: next ? next.toISOString() : ""
        });
        if (shouldRetry) retried++; else failed++;
        console.error("IMPORT QUEUE JOB ERROR:", job.JobID, err.stack || err);
      }
    }

    if (cacheChanged) {
      PropertiesService.getScriptProperties().setProperty("KV_DASH_CACHE_VERSION", String(Date.now()));
      PropertiesService.getScriptProperties().setProperty("KV_SNAPSHOT_DIRTY_AT", String(Date.now()));
    }
    return {
      success: true, processed: processed, completed: completed,
      retryWait: retried, failed: failed,
      elapsedMs: Date.now() - startedAt,
      remainingJobs: readObjects_(sh).filter(j =>
        j.Status === "QUEUED" || j.Status === "RETRY_WAIT" || j.Status === "PROCESSING"
      ).length
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ============================================================
 * 3. BUSINESS LOGIC: IMPORT ORDERS FROM KIOTVIET
 * ============================================================
 */
function importKiotVietOrders_(rows, sourceLabel, user, skipInitialLog) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { success: false, error: "Danh sách dòng hàng rỗng." };
  }

  const shHeader = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const shItems = getSheet_(CONFIG.SHEET_NAMES.ITEMS);
  const shLogOrder = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM);

  const headerGrid = readSheetData_(shHeader);
  const headerMap = getHeaderMap_(shHeader);
  const orderRowIndex = {};
  headerGrid.forEach((row, idx) => {
    const id = normalizeOrderId_(row[headerMap["MaDonHang"]]);
    if (id) orderRowIndex[id] = { rowIdx: idx, data: row };
  });

  const itemGrid = readSheetData_(shItems);
  const itemMap = getHeaderMap_(shItems);
  const itemRowIndex = {};
  itemGrid.forEach((row, idx) => {
    const rKey = String(row[itemMap["RowKey"]] || "").trim();
    if (rKey) itemRowIndex[rKey] = { rowIdx: idx, data: row };
  });

  const grouped = {};
  rows.forEach(r => {
    if (!r) return;
    const orderId = normalizeOrderId_(
      r["Mã đặt hàng"] || r.orderId || r["Mã hóa đơn"] || r.invoiceId || ""
    );
    if (!orderId) return;

    if (!grouped[orderId]) {
      const totalKV = toNumber_(
        r["Khách cần trả"] !== undefined && r["Khách cần trả"] !== ""
          ? r["Khách cần trả"]
          : (r["Tổng tiền hàng"] !== undefined && r["Tổng tiền hàng"] !== "" ? r["Tổng tiền hàng"] : r.totalKV)
      );
      const paidKV = toNumber_(r["Khách đã trả"] !== undefined ? r["Khách đã trả"] : r.paidKV);
      const cashKV = toNumber_(r["Tiền mặt"]);
      const transferKV = toNumber_(r["Chuyển khoản"]);

      let paymentMethodInit = "ChuaThanhToan";
      if (cashKV > 0 && transferKV > 0) paymentMethodInit = "KetHop";
      else if (transferKV > 0) paymentMethodInit = "ChuyenKhoan";
      else if (cashKV > 0 || paidKV > 0) paymentMethodInit = "TienMat";

      grouped[orderId] = {
        orderId: orderId,
        invoiceId: String(r["Mã hóa đơn"] || r.invoiceId || "").trim(),
        orderDate: normalizeDateTime_(r["Thời gian"] || r.orderDate),
        modifiedDate: normalizeDateTime_(r["Ngày cập nhật"] || r["Thời gian tạo"] || r["Thời gian"]),
        customerCode: String(r["Mã khách hàng"] || r.customerCode || "").trim(),
        customerName: String(r["Tên khách hàng"] || r.customerName || "").trim(),
        phone: cleanPhonePlain_(r["Điện thoại"] || r.phone),
        address: String(r["Địa chỉ (Khách hàng)"] || r.address || "").trim(),
        seller: String(r["Người nhận đặt"] || r["Người tạo"] || r.seller || "").trim(),
        channel: String(r["Kênh bán"] || r.channel || "Bán trực tiếp").trim(),
        statusKV: String(r["Trạng thái"] || r.statusKV || "").trim(),
        noteKV: String(r["Ghi chú"] || r.noteKV || "").trim(),
        totalKV: totalKV,
        paidKV: paidKV,
        paymentMethodInit: paymentMethodInit,
        items: []
      };
    }

    const sku = String(r["Mã hàng"] || r.sku || "").trim();
    const itemName = String(r["Tên hàng"] || r.itemName || "").trim();
    const qty = toNumber_(r["Số lượng"] || r.qty);
    const unitPrice = toNumber_(
      r["Giá bán"] !== undefined && r["Giá bán"] !== "" ? r["Giá bán"] : (r["Đơn giá"] || r.unitPrice)
    );
    const lineTotal = toNumber_(
      r["Thành tiền"] !== undefined && r["Thành tiền"] !== "" ? r["Thành tiền"] : (r.lineTotal || qty * unitPrice)
    );
    const unit = String(r["ĐVT"] || r.unit || "Chiếc").trim();
    const itemNote = String(r["Ghi chú hàng hóa"] || r.itemNote || "").trim();

    if (sku || itemName) {
      grouped[orderId].items.push({
        rowKey: orderId + "__" + (sku || itemName),
        sku: sku,
        itemName: itemName,
        unit: unit,
        qty: qty,
        unitPrice: unitPrice,
        lineTotal: lineTotal,
        itemNote: itemNote
      });
    }
  });

  const newHeaders = [];
  const newItems = [];
  const headerPatches = [];
  const itemPatches = [];
  const orderLogs = [];
  const itemLogs = [];
  const now = nowString_();

  let createdOrders = 0;
  let updatedOrders = 0;
  let headerGridDirty = false;
  let itemGridDirty = false;

  Object.keys(grouped).forEach(orderId => {
    const g = grouped[orderId];
    const existing = orderRowIndex[orderId];

    if (!existing) {
      const tienConThieu = roundMoney_(g.totalKV - g.paidKV);
      const isCompleted = g.statusKV.toLowerCase().includes("hoàn thành");

      const headerObj = {
        MaDonHang: g.orderId,
        MaHoaDon: g.invoiceId,
        NgayDat: g.orderDate,
        NgayCapNhatKV: g.modifiedDate,
        MaKhachHang: g.customerCode,
        TenKhachHang: g.customerName,
        DienThoai: g.phone ? "'" + g.phone : "",
        DiaChi: g.address,
        NguoiBan: g.seller,
        KenhBan: g.channel,
        TrangThaiKV: g.statusKV,
        GhiChuKV: g.noteKV,
        TongTienKV: g.totalKV,
        KhachDaTraKV: g.paidKV,
        TongTienThucTe: g.totalKV,
        TienKhachDaTra: g.paidKV,
        TienConThieu: tienConThieu,
        HinhThucThanhToan: g.paymentMethodInit,
        TrangThaiGiaoHang: isCompleted ? "DaGiaoDu" : "ChuaGiao",
        DaXacNhanThucTe: false,
        CanDoiSoatLai: false,
        YeuCauXuatHD: false,
        TrangThaiXuatHD: "0_ChuaYeuCau",
        LinkAnhHoaDonGiao: "",
        LinkHoaDonVAT: "",
        GhiChuGiaoHang: parseNoteHints_(g.noteKV),
        LanCapNhatCuoi: now
      };

      newHeaders.push(rowFromObject_(headerObj, shHeader));
      createdOrders++;

      if (!skipInitialLog) {
        orderLogs.push([
          newId_("LOG"), now, sourceLabel, g.orderId, g.invoiceId,
          "TAO_DON_MOI", "", `${g.statusKV} | Cần trả: ${g.totalKV} | Đã trả: ${g.paidKV}`,
          g.totalKV, "", user
        ]);
      }

      g.items.forEach(it => {
        newItems.push([
          it.rowKey, g.orderId, it.sku, it.itemName, it.unit,
          it.qty, 0, it.qty, it.unitPrice, it.lineTotal, it.lineTotal,
          "ChuaGiao", it.itemNote
        ]);
      });
    } else {
      const r = existing.data;
      const oldInvoice = String(r[headerMap["MaHoaDon"]] || "");
      const oldStatusKV = String(r[headerMap["TrangThaiKV"]] || "");
      const oldNoteKV = String(r[headerMap["GhiChuKV"]] || "");
      const oldTotalKV = toNumber_(r[headerMap["TongTienKV"]]);
      const oldPaidKV = toNumber_(r[headerMap["KhachDaTraKV"]]);
      const daXacNhanThucTe = Boolean(r[headerMap["DaXacNhanThucTe"]]);

      const diffChecks = [
        { field: "MaHoaDon", oldVal: oldInvoice, newVal: g.invoiceId, diff: "" },
        { field: "TrangThaiKV", oldVal: oldStatusKV, newVal: g.statusKV, diff: "" },
        { field: "GhiChuKV", oldVal: oldNoteKV, newVal: g.noteKV, diff: "" },
        { field: "TongTienKV", oldVal: oldTotalKV, newVal: g.totalKV, diff: roundMoney_(g.totalKV - oldTotalKV) },
        { field: "KhachDaTraKV", oldVal: oldPaidKV, newVal: g.paidKV, diff: roundMoney_(g.paidKV - oldPaidKV) }
      ];

      let orderModified = false;
      diffChecks.forEach(c => {
        if (String(c.oldVal) !== String(c.newVal)) {
          orderModified = true;
          orderLogs.push([
            newId_("LOG"), now, sourceLabel, g.orderId, g.invoiceId || oldInvoice,
            c.field, c.oldVal, c.newVal, c.diff, "", user
          ]);
        }
      });

      if (g.orderDate) r[headerMap["NgayDat"]] = g.orderDate;
      if (g.modifiedDate) r[headerMap["NgayCapNhatKV"]] = g.modifiedDate;
      if (g.phone) r[headerMap["DienThoai"]] = "'" + g.phone;
      r[headerMap["MaHoaDon"]] = g.invoiceId || oldInvoice;
      r[headerMap["TrangThaiKV"]] = g.statusKV;
      r[headerMap["GhiChuKV"]] = g.noteKV;
      r[headerMap["TongTienKV"]] = g.totalKV;
      r[headerMap["KhachDaTraKV"]] = g.paidKV;
      r[headerMap["LanCapNhatCuoi"]] = now;
      headerGridDirty = true;

      if (!daXacNhanThucTe) {
        const curPaid = toNumber_(r[headerMap["TienKhachDaTra"]]);
        const newPaid = Math.max(curPaid, g.paidKV);
        r[headerMap["TongTienThucTe"]] = g.totalKV;
        r[headerMap["TienKhachDaTra"]] = newPaid;
        r[headerMap["TienConThieu"]] = roundMoney_(g.totalKV - newPaid);
        if (newPaid > 0 && String(r[headerMap["HinhThucThanhToan"]]) === "ChuaThanhToan") {
          r[headerMap["HinhThucThanhToan"]] = g.paymentMethodInit;
        }
      } else if (orderModified) {
        r[headerMap["CanDoiSoatLai"]] = true;
      }

      g.items.forEach(it => {
        const itExisting = itemRowIndex[it.rowKey];
        if (!itExisting) {
          newItems.push([
            it.rowKey, g.orderId, it.sku, it.itemName, it.unit,
            it.qty, 0, it.qty, it.unitPrice, it.lineTotal, it.lineTotal,
            "ChuaGiao", it.itemNote
          ]);
          itemLogs.push([
            newId_("ITEMLOG"), now, sourceLabel, g.orderId, it.sku, it.itemName,
            "THEM_MAT_HANG", 0, it.qty, 0, it.lineTotal, "", user
          ]);
        } else {
          const ir = itExisting.data;
          const oldQtyDat = toNumber_(ir[itemMap["SoLuongDat"]]);
          const oldDeliv = toNumber_(ir[itemMap["SoLuongThucGiao"]]);
          const oldLineKV = toNumber_(ir[itemMap["ThanhTienKV"]]);

          if (oldQtyDat !== it.qty || oldLineKV !== it.lineTotal) {
            itemLogs.push([
              newId_("ITEMLOG"), now, sourceLabel, g.orderId, it.sku, it.itemName,
              "SUA_DON_DAT_KV", oldQtyDat, it.qty, oldLineKV, it.lineTotal, "", user
            ]);
          }

          ir[itemMap["SoLuongDat"]] = it.qty;
          ir[itemMap["SoLuongChuaGiao"]] = Math.max(0, it.qty - oldDeliv);
          ir[itemMap["DonGia"]] = it.unitPrice;
          ir[itemMap["ThanhTienKV"]] = it.lineTotal;
          if (!daXacNhanThucTe) {
            ir[itemMap["ThanhTienThucTe"]] = roundMoney_(it.qty * it.unitPrice);
          }
          if (it.itemNote) {
            ir[itemMap["GhiChuHangHoa"]] = it.itemNote;
          }
          itemPatches.push({ rowNumber: itExisting.rowIdx + 2, values: objectFromRow_(ir, itemMap) });
          itemGridDirty = true;
        }
      });

      headerPatches.push({ rowNumber: existing.rowIdx + 2, values: objectFromRow_(r, headerMap) });
      if (orderModified) updatedOrders++;
    }
  });

  if (headerPatches.length) updateObjectRows_(shHeader, headerPatches);
  if (newHeaders.length > 0) {
    appendRows_(shHeader, newHeaders);
  }

  if (itemPatches.length) updateObjectRows_(shItems, itemPatches);
  if (newItems.length > 0) {
    appendRows_(shItems, newItems);
  }

  if (orderLogs.length > 0) appendRows_(shLogOrder, orderLogs);
  if (itemLogs.length > 0) appendRows_(shLogItem, itemLogs);

  auditLog_("IMPORT_ORDERS", sourceLabel, user, "SUCCESS", JSON.stringify({
    totalRows: rows.length, createdOrders, updatedOrders,
    diffLogs: orderLogs.length + itemLogs.length
  }));

  return {
    success: true,
    createdOrders: createdOrders,
    updatedOrders: updatedOrders,
    diffLogsRecorded: orderLogs.length + itemLogs.length
  };
}

/**
 * ============================================================
 * 4. BUSINESS LOGIC: SAVE DELIVERY, INDIVIDUAL PAYMENT & FILES
 * ============================================================
 */


function processIdempotentUploadRequest_(body) {
  const requestId = String(body.requestId || body.idempotencyKey || "").trim();
  if (!requestId) return uploadEvidence_(body);
  if (requestId.length > 150) throw new Error("Request ID không hợp lệ.");

  const lock = LockService.getScriptLock();
  let rowNumber = 0;
  lock.waitLock(CONFIG.LOCK_TIMEOUT);
  try {
    const sh = getSheet_(CONFIG.SHEET_NAMES.IDEMPOTENCY);
    const existing = findObjectByField_(sh, "RequestID", requestId);
    if (existing) {
      if (existing.Action !== body.action) throw new Error("Request ID đã được dùng cho action khác.");
      if (existing.Status === "SUCCESS") return JSON.parse(existing.ResultJSON || "{}");
      if (existing.Status === "PROCESSING") {
        const age = Date.now() - new Date(existing.CreatedAt).getTime();
        if (Number.isFinite(age) && age < 10 * 60 * 1000) {
          throw new Error("File đang được upload. Vui lòng đợi hoặc kiểm tra lại.");
        }
      }
      rowNumber = existing.__row;
      updateObjectRow_(sh, rowNumber, {
        RequestID: requestId, Action: body.action, Status: "PROCESSING",
        CreatedAt: nowString_(), ResultJSON: "{}"
      });
    } else {
      const rec = { RequestID: requestId, Action: body.action, Status: "PROCESSING", CreatedAt: nowString_(), ResultJSON: "{}" };
      appendRows_(sh, [rowFromObject_(rec, sh)]);
      rowNumber = sh.getLastRow();
    }
  } finally {
    lock.releaseLock();
  }

  try {
    const result = uploadEvidence_(body);
    lock.waitLock(CONFIG.LOCK_TIMEOUT);
    try {
      updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.IDEMPOTENCY), rowNumber, {
        RequestID: requestId, Action: body.action, Status: "SUCCESS",
        CreatedAt: nowString_(), ResultJSON: JSON.stringify(result || {})
      });
    } finally { lock.releaseLock(); }
    return result;
  } catch (err) {
    lock.waitLock(CONFIG.LOCK_TIMEOUT);
    try {
      updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.IDEMPOTENCY), rowNumber, {
        RequestID: requestId, Action: body.action, Status: "FAILED",
        CreatedAt: nowString_(), ResultJSON: JSON.stringify({ error: safeErrorMessage_(err) })
      });
    } finally { lock.releaseLock(); }
    throw err;
  }
}

function uploadEvidence_(body) {
  const fileData = body.file;
  const category = requiredString_(body.category, "Thiếu loại chứng từ.");
  const referenceId = requiredString_(body.referenceId, "Thiếu mã tham chiếu.");
  const allowed = [
    "01_HoaDonGiao_KyNhan", "02_ChungTu_ThanhToan",
    "03_HoaDonDienTu_VAT", "04_ChungTu_DoiSoat_PhieuNo"
  ];
  if (!allowed.includes(category)) throw new Error("Loại chứng từ không được hỗ trợ.");
  const result = saveBase64File_(fileData, category, referenceId);
  return { success: true, uploadedFile: result };
}

function resolveUploadedFileUrl_(fileData, category, referenceId) {
  if (!fileData) return "";
  if (fileData.fileId) {
    const file = DriveApp.getFileById(String(fileData.fileId));
    return file.getUrl();
  }
  if (fileData.base64) {
    return saveBase64File_(fileData, category, referenceId).url;
  }
  return "";
}

function saveDeliveryAndPayment_(payload) {
  const orderId = requiredString_(payload.orderId, "Thiếu mã đơn hàng.");
  const shHeader = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const shItems = getSheet_(CONFIG.SHEET_NAMES.ITEMS);
  const shPayments = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const shLogOrder = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM);

  const order = getOrderHeader_(orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const now = nowString_();
  const user = String(payload.user || "GiaoNhan").trim();
  const customerCode = String(order.MaKhachHang || "KH");
  const customerName = String(order.TenKhachHang || "KhachLe");

  let deliveryPhotoUrl = String(order.LinkAnhHoaDonGiao || "");
  if (payload.deliveryPhoto) {
    deliveryPhotoUrl = resolveUploadedFileUrl_(
      payload.deliveryPhoto, "01_HoaDonGiao_KyNhan",
      `${orderId}_${customerCode}_${customerName}`
    ) || deliveryPhotoUrl;
  }

  let paymentProofUrl = "";
  if (payload.paymentProof) {
    paymentProofUrl = resolveUploadedFileUrl_(
      payload.paymentProof, "02_ChungTu_ThanhToan",
      `${orderId}_${customerCode}_${customerName}`
    );
  }

  const items = getOrderItems_(orderId);
  const itemPatches = [];
  const itemLogRows = [];
  const updatedItemsMap = {};
  (payload.items || []).forEach(it => {
    const key = String(it.rowKey || it.RowKey || it.MaHang || "").trim();
    if (key) updatedItemsMap[key] = it;
  });

  let sumCalculatedActual = 0;
  let allDelivered = true;
  let anyDelivered = false;

  items.forEach(it => {
    const qtyDat = toNumber_(it.SoLuongDat);
    const unitPrice = toNumber_(it.DonGia);
    const oldDeliv = toNumber_(it.SoLuongThucGiao);
    const oldLineActual = toNumber_(it.ThanhTienThucTe);

    const match = updatedItemsMap[it.RowKey] || updatedItemsMap[it.MaHang];
    const newDeliv = match && match.deliveredQty !== undefined
      ? assertNonNegative_(match.deliveredQty, "SL giao món " + it.MaHang)
      : oldDeliv;
    const itemNote = match && match.note !== undefined ? String(match.note) : String(it.GhiChuHangHoa || "");

    const chuaGiao = Math.max(0, qtyDat - newDeliv);
    const lineTotal = roundMoney_(newDeliv * unitPrice);

    let itemStatus = "ChuaGiao";
    if (newDeliv <= 0) {
      itemStatus = "ChuaGiao";
      allDelivered = false;
    } else if (newDeliv < qtyDat) {
      itemStatus = "GiaoMotPhan";
      anyDelivered = true;
      allDelivered = false;
    } else {
      itemStatus = "DaGiaoDu";
      anyDelivered = true;
    }

    if (oldDeliv !== newDeliv || oldLineActual !== lineTotal) {
      itemLogRows.push([
        newId_("ITEMLOG"), now, "DELIVERY", orderId,
        it.MaHang || "", it.TenHang || "", "CHANGE_DELIVERY",
        oldDeliv, newDeliv, roundMoney_(oldDeliv * unitPrice), lineTotal,
        deliveryPhotoUrl || "", user || "SYSTEM"
      ]);
    }
    itemPatches.push({ rowNumber: it.__row, values: {
      SoLuongThucGiao: newDeliv, SoLuongChuaGiao: chuaGiao,
      ThanhTienThucTe: lineTotal, TrangThaiMon: itemStatus, GhiChuHangHoa: itemNote
    }});

    sumCalculatedActual += lineTotal;
  });

  updateObjectRows_(shItems, itemPatches);
  if (itemLogRows.length) appendRows_(shLogItem, itemLogRows);

  const finalTotalActual = payload.overrideTotalActual !== undefined &&
    payload.overrideTotalActual !== "" && payload.overrideTotalActual !== null
      ? assertNonNegative_(payload.overrideTotalActual, "Tổng tiền thực tế")
      : roundMoney_(sumCalculatedActual);

  const payAmount = toNumber_(payload.paymentAmount);
  const payMethod = String(payload.paymentMethod || "TienMat").trim();
  if (payAmount > 0) {
    const txId = newId_("PAY");
    appendRows_(shPayments, [[
      txId, orderId, now, payAmount, payMethod,
      paymentProofUrl, String(payload.paymentNote || ""), user
    ]]);
  }

  const totalPaidActual = roundMoney_(getPaidAmount_(orderId));
  const debtRemaining = roundMoney_(finalTotalActual - totalPaidActual);

  let deliveryStatus = "ChuaGiao";
  if (allDelivered && anyDelivered) deliveryStatus = "DaGiaoDu";
  else if (anyDelivered) deliveryStatus = "GiaoMotPhan";

  const requireVat = Boolean(payload.requireVat);
  const deliveryNote = String(payload.deliveryNote || "");

  const oldTotalActual = toNumber_(order.TongTienThucTe);
  const oldPaidActual = toNumber_(order.TienKhachDaTra);

  if (oldTotalActual !== finalTotalActual || oldPaidActual !== totalPaidActual || String(order.TrangThaiGiaoHang) !== deliveryStatus) {
    writeOrderLog_(
      orderId, "TongTienThucTe", oldTotalActual, finalTotalActual,
      user, "DELIVERY", deliveryPhotoUrl || paymentProofUrl
    );
  }

  const patchHeader = {
    TongTienThucTe: finalTotalActual,
    TienKhachDaTra: totalPaidActual,
    TienConThieu: debtRemaining,
    HinhThucThanhToan: payMethod,
    TrangThaiGiaoHang: deliveryStatus,
    DaXacNhanThucTe: true,
    CanDoiSoatLai: false,
    YeuCauXuatHD: requireVat,
    GhiChuGiaoHang: deliveryNote,
    LanCapNhatCuoi: now
  };
  if (deliveryPhotoUrl) patchHeader.LinkAnhHoaDonGiao = deliveryPhotoUrl;
  if (requireVat && String(order.TrangThaiXuatHD) === "0_ChuaYeuCau") {
    patchHeader.TrangThaiXuatHD = "1_ChoXuat";
  }

  updateObjectRow_(shHeader, order.__row, patchHeader);

  auditLog_("SAVE_DELIVERY_PAYMENT", orderId, user, "SUCCESS", JSON.stringify({
    totalActual: finalTotalActual, totalPaid: totalPaidActual, debtRemaining: debtRemaining
  }));

  return {
    success: true,
    orderId: orderId,
    totalActual: finalTotalActual,
    totalPaid: totalPaidActual,
    debtRemaining: debtRemaining,
    deliveryPhotoUrl: deliveryPhotoUrl,
    paymentProofUrl: paymentProofUrl
  };
}

/**
 * ============================================================
 * 5. BUSINESS LOGIC: MULTI ORDER SPLIT PAYMENT
 * ============================================================
 */
function applyMultiOrderPayment_(payload) {
  const allocations = Array.isArray(payload.allocations) ? payload.allocations : [];
  const validAllocs = allocations
    .map(a => ({
      orderId: normalizeOrderId_(a.orderId || a.MaDonHang),
      amount: toNumber_(a.amount || a.SoTien)
    }))
    .filter(a => a.orderId && a.amount > 0);

  if (!validAllocs.length) {
    throw new Error("Vui lòng chọn ít nhất 1 đơn hàng/hóa đơn và nhập số tiền phân bổ > 0.");
  }
  if (validAllocs.length > CONFIG.MAX_MULTI_PAYMENT_ORDERS) {
    throw new Error(`Vượt giới hạn ${CONFIG.MAX_MULTI_PAYMENT_ORDERS} đơn thanh toán đồng thời.`);
  }

  const shHeader = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const shPayments = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const shAlloc = getSheet_(CONFIG.SHEET_NAMES.ALLOCATIONS);
  const shLogOrder = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);

  const now = nowString_();
  const user = String(payload.user || "Admin").trim();
  const method = String(payload.method || payload.paymentMethod || "ChuyenKhoan").trim();
  const note = String(payload.note || payload.paymentNote || "");
  const txId = newId_("PAY_MULTI");

  let proofUrl = "";
  if (payload.proofFile) {
    proofUrl = resolveUploadedFileUrl_(
      payload.proofFile, "02_ChungTu_ThanhToan",
      `${txId}_${sanitizeName_(payload.customerCode || "MULTI")}`
    );
  }

  const sumAllocated = roundMoney_(validAllocs.reduce((s, x) => s + x.amount, 0));
  const totalReceipt = toNumber_(payload.totalAmount) > 0 ? toNumber_(payload.totalAmount) : sumAllocated;
  const orderCodesStr = validAllocs.map(x => x.orderId).join(", ");

  appendRows_(shPayments, [[
    txId, orderCodesStr, now, totalReceipt, method, proofUrl,
    (note ? note + " | " : "") + `Phân bổ ${validAllocs.length} đơn: ${orderCodesStr}`, user
  ]]);

  const headerGrid = readSheetData_(shHeader);
  const headerMap = getHeaderMap_(shHeader);
  const orderRowMap = {};
  headerGrid.forEach((row, idx) => {
    const oId = normalizeOrderId_(row[headerMap["MaDonHang"]]);
    const hId = normalizeOrderId_(row[headerMap["MaHoaDon"]]);
    if (oId) orderRowMap[oId] = { rowIdx: idx, row: row };
    if (hId) orderRowMap[hId] = { rowIdx: idx, row: row };
  });

  const allocRows = [];
  const logRows = [];
  const processedOrders = [];

  validAllocs.forEach((al, i) => {
    const found = orderRowMap[al.orderId];
    if (!found) throw new Error("Không tìm thấy đơn hàng/hóa đơn: " + al.orderId);

    const r = found.row;
    const canonicId = String(r[headerMap["MaDonHang"]] || al.orderId).trim();
    const invId = String(r[headerMap["MaHoaDon"]] || "").trim();
    const oldPaid = toNumber_(r[headerMap["TienKhachDaTra"]]);
    const totalActual = toNumber_(r[headerMap["TongTienThucTe"]]);
    const newPaid = roundMoney_(oldPaid + al.amount);
    const newDebt = roundMoney_(totalActual - newPaid);

    r[headerMap["TienKhachDaTra"]] = newPaid;
    r[headerMap["TienConThieu"]] = newDebt;
    r[headerMap["HinhThucThanhToan"]] = method;
    r[headerMap["CanDoiSoatLai"]] = false;
    r[headerMap["LanCapNhatCuoi"]] = now;

    allocRows.push([
      `${newId_("PB")}_${i + 1}`, txId, canonicId, invId,
      al.amount, method, proofUrl, now, user
    ]);

    logRows.push([
      newId_("LOG"), now, "ThanhToan_NhieuHoaDon", canonicId, invId,
      `TienKhachDaTra (${txId})`, oldPaid, newPaid, al.amount, proofUrl, user
    ]);

    processedOrders.push({
      orderId: canonicId,
      invoiceId: invId,
      allocatedAmount: al.amount,
      newPaid: newPaid,
      newDebt: newDebt
    });
  });

  if (headerGrid.length > 0) {
    shHeader.getRange(2, 1, headerGrid.length, headerGrid[0].length).setValues(headerGrid);
  }
  if (allocRows.length > 0) appendRows_(shAlloc, allocRows);
  if (logRows.length > 0) appendRows_(shLogOrder, logRows);

  auditLog_("MULTI_ORDER_PAYMENT", txId, user, "SUCCESS", JSON.stringify({
    totalReceipt, sumAllocated, count: processedOrders.length
  }));

  return {
    success: true,
    txId: txId,
    totalReceiptAmount: totalReceipt,
    sumAllocated: sumAllocated,
    proofUrl: proofUrl,
    processedCount: processedOrders.length,
    processedOrders: processedOrders
  };
}

/**
 * ============================================================
 * 6. BUSINESS LOGIC: TAX PROFILES & VAT INVOICING WORKFLOW
 * ============================================================
 */
function saveTaxProfile_(payload) {
  const customerId = String(payload.customerId || payload.customerCode || payload.MaKhachHang || "").trim();
  const taxCode = cleanPhonePlain_(payload.taxCode || payload.MaSoThue_CCCD);
  const companyName = requiredString_(payload.companyName || payload.TenDonVi, "Thiếu tên pháp nhân.");
  const address = requiredString_(payload.address || payload.DiaChiHoaDon, "Thiếu địa chỉ hóa đơn.");
  const email = String(payload.email || payload.EmailNhanHD || "").trim();
  const entityType = String(
    payload.entityType || payload.LoaiDoiTuong || (taxCode.length === 12 ? "CaNhan_CCCD" : "DoanhNghiep")
  ).trim();

  if (!taxCode) throw new Error("Thiếu MST hoặc số CCCD.");

  const sh = getSheet_(CONFIG.SHEET_NAMES.TAX_PROFILES);
  const list = readObjects_(sh);
  const existing = list.find(x =>
    cleanPhonePlain_(x.MaSoThue_CCCD) === taxCode &&
    (!customerId || String(x.MaKhachHang || "").trim() === customerId)
  );

  const profileData = {
    ID_PhapNhan: existing ? existing.ID_PhapNhan : newId_("TAX"),
    MaKhachHang: customerId,
    LoaiDoiTuong: entityType,
    MaSoThue_CCCD: "'" + taxCode,
    TenDonVi: companyName,
    DiaChiHoaDon: address,
    EmailNhanHD: email,
    NguoiLienHe: String(payload.contactName || payload.NguoiLienHe || ""),
    GhiChu: String(payload.note || payload.taxNote || payload.GhiChu || ""),
    NgayTao: existing ? existing.NgayTao : nowString_()
  };

  if (existing) {
    updateObjectRow_(sh, existing.__row, profileData);
  } else {
    appendRows_(sh, [rowFromObject_(profileData, sh)]);
  }

  auditLog_("SAVE_TAX_PROFILE", profileData.ID_PhapNhan, payload.user || "User", "SUCCESS", JSON.stringify(profileData));

  return { success: true, taxProfileId: profileData.ID_PhapNhan, profile: profileData };
}

function createVatRequest_(payload) {
  const orderId = requiredString_(payload.orderId || payload.MaDonHang, "Thiếu mã đơn hàng.");
  const order = getOrderHeader_(orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const customerCode = String(order.MaKhachHang || "KH");
  const customerName = String(order.TenKhachHang || "KhachLe");

  const profRes = saveTaxProfile_({
    customerId: customerCode,
    entityType: payload.entityType,
    taxCode: payload.taxCode,
    companyName: payload.companyName,
    address: payload.address,
    email: payload.email,
    contactName: payload.contactName,
    taxNote: payload.taxNote
  });

  let proofUrl = String(payload.paymentProofUrl || "");
  if (payload.paymentProof && payload.paymentProof.base64) {
    const uploadRes = saveBase64File_(
      payload.paymentProof,
      "02_ChungTu_ThanhToan",
      `${orderId}_VAT_Proof`
    );
    proofUrl = uploadRes.url;
  }

  const vatAmount = assertPositiveMoney_(
    payload.vatAmount !== undefined && payload.vatAmount !== "" ? payload.vatAmount : order.TongTienThucTe,
    "Giá trị xuất VAT"
  );

  const shReq = getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const reqId = "REQ_" + orderId + "_" + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyyMMddHHmmss");
  const now = nowString_();
  const user = String(payload.user || "Sales").trim();

  const reqObj = {
    MaYeuCau: reqId,
    MaDonHang: orderId,
    ID_PhapNhan: profRes.taxProfileId,
    LoaiDoiTuong: String(payload.entityType || ""),
    MaSoThue_CCCD: "'" + cleanPhonePlain_(payload.taxCode),
    TenDonVi: String(payload.companyName || ""),
    DiaChiHoaDon: String(payload.address || ""),
    EmailNhanHD: String(payload.email || ""),
    GiaTriXuatVAT: vatAmount,
    TrangThai: "1_ChoXuat",
    LyDoTuChoi: "",
    SoHoaDonVAT: "",
    KyHieuHD: "",
    NgayXuatHD: "",
    LinkFileHD_Drive: "",
    LinkChungTuThanhToan: proofUrl,
    NgayTao: now,
    NguoiYeuCau: user,
    KetoanXuLy: ""
  };

  appendRows_(shReq, [rowFromObject_(reqObj, shReq)]);

  updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, {
    YeuCauXuatHD: true,
    TrangThaiXuatHD: "1_ChoXuat",
    LanCapNhatCuoi: now
  });

  auditLog_("CREATE_VAT_REQUEST", reqId, user, "SUCCESS", JSON.stringify({ orderId, vatAmount }));

  return { success: true, reqId, taxProfileId: profRes.taxProfileId, proofUrl };
}

function accountantUpdateVat_(payload) {
  const reqId = requiredString_(payload.reqId || payload.requestId || payload.MaYeuCau, "Thiếu mã yêu cầu VAT.");
  const status = String(payload.status || "2_DaXuat").trim();
  const accountantName = String(payload.accountantName || payload.user || "KeToan").trim();
  const now = nowString_();

  const shReq = getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const req = findObjectByField_(shReq, "MaYeuCau", reqId);
  if (!req) throw new Error("Không tìm thấy yêu cầu VAT: " + reqId);

  const orderId = String(req.MaDonHang || "").trim();
  const order = getOrderHeader_(orderId);

  if (status === "3_TuChoi_SuaLai") {
    const reason = requiredString_(payload.reason || payload.rejectReason || payload.LyDoTuChoi, "Nhập lý do từ chối.");
    updateObjectRow_(shReq, req.__row, {
      TrangThai: status,
      LyDoTuChoi: reason,
      KetoanXuLy: accountantName
    });
    if (order) {
      updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, {
        TrangThaiXuatHD: status,
        LanCapNhatCuoi: now
      });
    }
    return { success: true, reqId, status };
  }

  // Xuất thành công (2_DaXuat)
  const invNumber = requiredString_(payload.invoiceNumber || payload.SoHoaDonVAT, "Thiếu số hóa đơn.");
  const invSerial = requiredString_(payload.invoiceSerial || payload.KyHieuHD, "Thiếu ký hiệu hóa đơn.");
  const invDate = normalizeDateTime_(payload.invoiceDate || payload.NgayXuatHD) || now;

  let vatFileUrl = String(req.LinkFileHD_Drive || "");
  if (payload.vatFile) {
    vatFileUrl = resolveUploadedFileUrl_(
      payload.vatFile, "03_HoaDonDienTu_VAT",
      `${orderId}_VAT_${invNumber}`
    ) || vatFileUrl;
  }

  updateObjectRow_(shReq, req.__row, {
    TrangThai: "2_DaXuat",
    SoHoaDonVAT: invNumber,
    KyHieuHD: invSerial,
    NgayXuatHD: invDate,
    LinkFileHD_Drive: vatFileUrl,
    LyDoTuChoi: "",
    KetoanXuLy: accountantName
  });

  if (order) {
    const patch = { TrangThaiXuatHD: "2_DaXuat", LanCapNhatCuoi: now };
    if (vatFileUrl) patch.LinkHoaDonVAT = vatFileUrl;
    updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, patch);
  }

  auditLog_("ACCOUNTANT_UPDATE_VAT", reqId, accountantName, "SUCCESS", JSON.stringify({ invNumber, invSerial, vatFileUrl }));

  return { success: true, reqId, status: "2_DaXuat", vatFileUrl };
}

function clearNeedRecheck_(payload) {
  const orderId = requiredString_(payload.orderId || payload.MaDonHang, "Thiếu mã đơn hàng.");
  const order = getOrderHeader_(orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const now = nowString_();
  const user = String(payload.user || "Admin").trim();

  updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, {
    CanDoiSoatLai: false,
    LanCapNhatCuoi: now
  });

  writeOrderLog_(orderId, "CanDoiSoatLai", true, false, user, "CLEAR_RECHECK", "");
  auditLog_("CLEAR_NEED_RECHECK", orderId, user, "SUCCESS", "Đã xác nhận đối soát");

  return { success: true, orderId };
}

/**
 * ============================================================
 * 7. BUSINESS LOGIC: HANDOVER DEBT SLIPS (BAN GIAO NPP)
 * ============================================================
 */
function importHandoverDebtSlips_(items, user) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error("Danh sách phiếu bàn giao trống.");
  }

  const sh = getSheet_(CONFIG.SHEET_NAMES.HANDOVER);
  const existing = readObjects_(sh);
  const index = {};
  existing.forEach(x => {
    const k = String(x.MaBanGiao || "").trim() + "__" + String(x.MaPhieu || "").trim();
    if (k !== "__") index[k] = x;
  });

  const now = nowString_();
  const toAppend = [];
  let added = 0;
  let updated = 0;

  items.forEach(it => {
    if (!it || typeof it !== "object") return;
    const batchCode = String(it.batchCode || it.MaBanGiao || "BAN_GIAO_TUAN").trim();
    const slipCode = String(it.slipCode || it.MaPhieu || "").trim();
    if (!batchCode || !slipCode) return;

    const amountNPP = toNumber_(it.amountNPP || it.SoTienNPP);
    const normDate = normalizeDateTime_(it.date || it.NgayPhieu);
    const normDelivDate = normalizeDateTime_(it.deliveryDate || it.NgayGiao);
    const k = batchCode + "__" + slipCode;

    const old = index[k];
    if (old) {
      const curActual = old.SoTienThucTe !== "" && old.SoTienThucTe !== null
        ? toNumber_(old.SoTienThucTe)
        : amountNPP;

      updateObjectRow_(sh, old.__row, {
        NgayPhieu: normDate || old.NgayPhieu,
        KhachHang: String(it.customerName || it.KhachHang || old.KhachHang || "").trim(),
        SoTienNPP: amountNPP,
        ChenhLech: roundMoney_(curActual - amountNPP),
        NguoiGiao: String(it.deliverer || it.NguoiGiao || old.NguoiGiao || "").trim(),
        NgayGiao: normDelivDate || old.NgayGiao
      });
      updated++;
    } else {
      toAppend.push([
        batchCode, normDate, slipCode,
        String(it.customerName || it.KhachHang || "").trim(),
        amountNPP,
        amountNPP, // Mặc định ban đầu khớp
        0,
        "ChuaDoiSoat",
        "", "",
        String(it.deliverer || it.NguoiGiao || user || "").trim(),
        normDelivDate, "", ""
      ]);
      added++;
    }
  });

  if (toAppend.length > 0) appendRows_(sh, toAppend);

  auditLog_("IMPORT_HANDOVER", "BATCH", user, "SUCCESS", JSON.stringify({ added, updated }));

  return { success: true, added, updated, syncedAt: now, user };
}

function reconcileHandoverSlip_(payload) {
  const slipCode = requiredString_(payload.slipCode || payload.MaPhieu, "Thiếu mã phiếu bàn giao.");
  const batchCode = String(payload.batchCode || payload.MaBanGiao || "").trim();
  const sh = getSheet_(CONFIG.SHEET_NAMES.HANDOVER);
  const rows = readObjects_(sh);

  const slip = rows.find(x =>
    String(x.MaPhieu || "").trim() === slipCode &&
    (!batchCode || String(x.MaBanGiao || "").trim() === batchCode)
  );

  if (!slip) throw new Error("Không tìm thấy phiếu bàn giao: " + slipCode);

  const amountNPP = toNumber_(slip.SoTienNPP);
  const actualAmount = payload.actualAmount !== undefined && payload.actualAmount !== ""
    ? assertNonNegative_(payload.actualAmount, "Số tiền thực tế")
    : amountNPP;
  const diff = roundMoney_(actualAmount - amountNPP);
  const reason = String(payload.reason || payload.LyDoDieuChinh || "").trim();
  const status = diff !== 0 || reason ? "DaDieuChinh" : "DaKhop";

  let proofUrl = String(slip.LinkChungTuDrive || "");
  if (payload.proofFile) {
    proofUrl = resolveUploadedFileUrl_(
      payload.proofFile, "04_ChungTu_DoiSoat_PhieuNo",
      `PHIEU_${slipCode}_${sanitizeName_(slip.KhachHang || "KH")}`
    ) || proofUrl;
  }

  const now = nowString_();
  const user = String(payload.user || "Admin").trim();

  updateObjectRow_(sh, slip.__row, {
    SoTienThucTe: actualAmount,
    ChenhLech: diff,
    TrangThaiDoiSoat: status,
    LyDoDieuChinh: reason,
    LinkChungTuDrive: proofUrl,
    NguoiDoiSoat: user,
    NgayDoiSoat: now
  });

  // Tự động đồng bộ số tiền thực tế sang đơn hàng tương ứng nếu khớp mã
  const order = getOrderHeader_(slipCode);
  if (order) {
    const paidNow = toNumber_(order.TienKhachDaTra);
    updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, {
      TongTienThucTe: actualAmount,
      TienConThieu: roundMoney_(actualAmount - paidNow),
      DaXacNhanThucTe: true,
      LanCapNhatCuoi: now
    });
  }

  if (diff !== 0) {
    writeOrderLog_(slipCode, "SoTienPhieuNo", amountNPP, actualAmount, user, "RECONCILE_HANDOVER", proofUrl);
  }

  auditLog_("RECONCILE_HANDOVER", slipCode, user, "SUCCESS", JSON.stringify({ amountNPP, actualAmount, diff, reason }));

  return { success: true, slipCode, amountNPP, actualAmount, diff, status, proofUrl };
}


/**
 * ============================================================
 * VERSIONED JSON SNAPSHOT ENGINE
 * Google Sheets remains the source of truth. Drive stores private,
 * immutable monthly shards; latest.json is switched only after a
 * complete build. A dirty marker prevents publishing a snapshot if
 * a business write occurred while the build was running.
 * ============================================================
 */
const KV_SNAPSHOT = Object.freeze({
  ROOT_FOLDER: "JSON_SNAPSHOTS",
  MANIFEST_FILE: "latest.json",
  SHARD_SIZE: 500,
  READ_BLOCK: 1000,
  DATASETS: [
    { key: "ORDERS", sheet: "DonHang_Header", dateField: "NgayDat" },
    { key: "PAYMENTS", sheet: "ChungTu_ThanhToan", dateField: "NgayThanhToan" },
    { key: "VAT_REQUESTS", sheet: "YeuCau_XuatHoaDon", dateField: "NgayTao" },
    { key: "HANDOVERS", sheet: "BanGiao_PhieuNo", dateField: "NgayPhieu" }
  ]
});

function installSnapshotRefreshTrigger_() {
  const triggers = ScriptApp.getProjectTriggers();
  const matches = triggers.filter(t => t.getHandlerFunction() === "refreshJsonSnapshotsIfDirty");
  matches.slice(1).forEach(t => ScriptApp.deleteTrigger(t));
  if (!matches.length) {
    ScriptApp.newTrigger("refreshJsonSnapshotsIfDirty").timeBased().everyHours(6).create();
  }
}

/** Run manually after deployment to create the first snapshot. */
function buildJsonSnapshots() {
  const props = PropertiesService.getScriptProperties();
  const dirtyAtStart = props.getProperty("KV_SNAPSHOT_DIRTY_AT") || "0";
  const startedAt = Date.now();
  const version = Utilities.formatDate(new Date(startedAt), CONFIG.TIMEZONE, "yyyyMMdd_HHmmss") + "_" + Utilities.getUuid().slice(0, 8);
  const root = getOrCreateFolder_(getRootFolder_(), KV_SNAPSHOT.ROOT_FOLDER);
  const versionFolder = root.createFolder("snapshot_" + version);
  const manifest = {
    success: true, schemaVersion: 1, appVersion: CONFIG.VERSION,
    snapshotVersion: version, generatedAt: new Date(startedAt).toISOString(),
    timezone: CONFIG.TIMEZONE, partition: "MONTH",
    shardSize: KV_SNAPSHOT.SHARD_SIZE, datasets: {}, totalRecords: 0
  };

  KV_SNAPSHOT.DATASETS.forEach(dataset => {
    const sheet = getSS_().getSheetByName(dataset.sheet);
    if (!sheet || sheet.getLastRow() < 2) {
      manifest.datasets[dataset.key] = { total: 0, shards: [] };
      return;
    }
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(String);
    const dateIndex = headers.indexOf(dataset.dateField);
    const periodBuffers = Object.create(null);
    const periodShardCounts = Object.create(null);
    const entries = [];
    let datasetTotal = 0;

    function flushPeriod(period) {
      const records = periodBuffers[period];
      if (!records || !records.length) return;
      const shardNo = (periodShardCounts[period] || 0) + 1;
      periodShardCounts[period] = shardNo;
      const json = JSON.stringify({ schemaVersion: 1, dataset: dataset.key, period: period, shard: shardNo, records: records });
      const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, json, Utilities.Charset.UTF_8);
      const checksum = Utilities.base64Encode(digest);
      const parts = period.split("-");
      const yearFolder = getOrCreateFolder_(versionFolder, dataset.key);
      const yFolder = getOrCreateFolder_(yearFolder, parts[0] || "undated");
      const mFolder = getOrCreateFolder_(yFolder, parts[1] || "00");
      const file = mFolder.createFile(
        dataset.key.toLowerCase() + "_" + period + "_" + String(shardNo).padStart(4, "0") + ".json",
        json, MimeType.JSON
      );
      entries.push({ period: period, shard: shardNo, fileId: file.getId(), fileName: file.getName(), count: records.length, bytes: json.length, checksum: checksum });
      periodBuffers[period] = [];
    }

    for (let start = 2; start <= lastRow; start += KV_SNAPSHOT.READ_BLOCK) {
      const count = Math.min(KV_SNAPSHOT.READ_BLOCK, lastRow - start + 1);
      const values = sheet.getRange(start, 1, count, lastCol).getValues();
      values.forEach(row => {
        if (row.every(v => v === "" || v === null)) return;
        const normalizedDate = dateIndex >= 0 ? normalizeDateTime_(row[dateIndex]) : "";
        const dateMatch = String(normalizedDate || "").match(/^(\d{4})-(\d{2})/);
        const period = dateMatch ? dateMatch[1] + "-" + dateMatch[2] : "undated";
        const record = {};
        headers.forEach((header, i) => {
          const value = row[i];
          record[header] = value instanceof Date && !isNaN(value.getTime())
            ? Utilities.formatDate(value, CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm:ss")
            : value;
        });
        if (!periodBuffers[period]) periodBuffers[period] = [];
        periodBuffers[period].push(record);
        datasetTotal++;
        if (periodBuffers[period].length >= KV_SNAPSHOT.SHARD_SIZE) flushPeriod(period);
      });
    }
    Object.keys(periodBuffers).forEach(flushPeriod);
    manifest.datasets[dataset.key] = {
      total: datasetTotal,
      shards: entries.sort((a, b) => a.period.localeCompare(b.period) || a.shard - b.shard)
    };
    manifest.totalRecords += datasetTotal;
  });

  manifest.completedAt = new Date().toISOString();
  manifest.sourceDirtyAtStart = dirtyAtStart;
  const manifestJson = JSON.stringify(manifest);
  versionFolder.createFile("manifest.json", manifestJson, MimeType.JSON);

  const publishLock = LockService.getScriptLock();
  if (!publishLock.tryLock(5000)) {
    return { success: false, published: false, snapshotVersion: version, reason: "PUBLISH_LOCK_BUSY", message: "Hệ thống đang ghi dữ liệu. Hãy chạy tạo snapshot lại sau." };
  }
  try {
    const dirtyAtPublish = props.getProperty("KV_SNAPSHOT_DIRTY_AT") || "0";
    if (dirtyAtPublish !== dirtyAtStart) {
      return { success: false, published: false, snapshotVersion: version, reason: "SOURCE_CHANGED_DURING_BUILD", message: "Dữ liệu nguồn thay đổi trong lúc tạo snapshot. Hãy chạy tạo lại." };
    }

    const pointer = root.getFilesByName(KV_SNAPSHOT.MANIFEST_FILE);
    if (pointer.hasNext()) pointer.next().setContent(manifestJson);
    else root.createFile(KV_SNAPSHOT.MANIFEST_FILE, manifestJson, MimeType.JSON);

    props.setProperty("KV_SNAPSHOT_VERSION", version);
    props.setProperty("KV_SNAPSHOT_BUILT_AT", String(Date.now()));
    if (dirtyAtPublish === dirtyAtStart) props.deleteProperty("KV_SNAPSHOT_DIRTY_AT");
  } finally {
    publishLock.releaseLock();
  }
  pruneSnapshotVersions_(root, version, 3);

  auditLog_("BUILD_JSON_SNAPSHOT", version, "SYSTEM", "SUCCESS", JSON.stringify({ totalRecords: manifest.totalRecords, datasets: Object.keys(manifest.datasets) }));
  return { success: true, published: true, snapshotVersion: version, totalRecords: manifest.totalRecords, datasets: manifest.datasets, generatedAt: manifest.generatedAt };
}

function pruneSnapshotVersions_(root, keepVersion, keepCount) {
  const folders = [];
  const iterator = root.getFolders();
  while (iterator.hasNext()) {
    const folder = iterator.next();
    if (folder.getName().indexOf("snapshot_") === 0) {
      folders.push({ folder: folder, created: folder.getDateCreated().getTime(), name: folder.getName() });
    }
  }
  folders.sort((a, b) => b.created - a.created);
  folders.slice(Math.max(1, keepCount)).forEach(entry => {
    if (entry.name !== "snapshot_" + keepVersion) entry.folder.setTrashed(true);
  });
}

function refreshJsonSnapshotsIfDirty() {
  const dirtyAt = PropertiesService.getScriptProperties().getProperty("KV_SNAPSHOT_DIRTY_AT");
  if (!dirtyAt) return { success: true, skipped: true, reason: "CLEAN" };
  return buildJsonSnapshots();
}

function getSnapshotManifest_() {
  const root = getOrCreateFolder_(getRootFolder_(), KV_SNAPSHOT.ROOT_FOLDER);
  const files = root.getFilesByName(KV_SNAPSHOT.MANIFEST_FILE);
  if (!files.hasNext()) return { success: false, ready: false, error: "Chưa có snapshot. Hãy chạy buildJsonSnapshots() trong Apps Script." };
  const manifest = JSON.parse(files.next().getBlob().getDataAsString("UTF-8"));
  return {
    success: true, ready: true, snapshotVersion: manifest.snapshotVersion,
    generatedAt: manifest.generatedAt, partition: manifest.partition,
    totalRecords: manifest.totalRecords, datasets: manifest.datasets
  };
}

function readSnapshotRecords_(manifest, datasetKey, month) {
  const dataset = manifest.datasets && manifest.datasets[datasetKey];
  if (!dataset) return [];
  const shards = (dataset.shards || []).filter(x => x.period === month);
  const records = [];
  shards.forEach(shard => {
    const file = DriveApp.getFileById(shard.fileId);
    const json = file.getBlob().getDataAsString("UTF-8");
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, json, Utilities.Charset.UTF_8);
    const checksum = Utilities.base64Encode(digest);
    if (checksum !== shard.checksum) throw new Error("Checksum snapshot không khớp: " + shard.fileName);
    const payload = JSON.parse(json);
    if (!payload || !Array.isArray(payload.records) || payload.records.length !== Number(shard.count)) {
      throw new Error("Snapshot shard không hợp lệ: " + shard.fileName);
    }
    records.push.apply(records, payload.records);
  });
  return records;
}


function snapshotPeriodRange_(periodType, value) {
  const type = String(periodType || "MONTH").toUpperCase();
  const raw = String(value || "").trim();
  let start, end;
  if (type === "MONTH") {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) throw new Error("Tháng không hợp lệ. Dùng YYYY-MM.");
    start = raw + "-01";
    const d = new Date(Date.UTC(Number(raw.slice(0, 4)), Number(raw.slice(5, 7)), 0));
    end = d.toISOString().slice(0, 10);
  } else if (type === "QUARTER") {
    const m = raw.match(/^(\d{4})-Q([1-4])$/i);
    if (!m) throw new Error("Quý không hợp lệ. Ví dụ: 2026-Q1.");
    const year = Number(m[1]), q = Number(m[2]);
    const firstMonth = (q - 1) * 3 + 1;
    start = m[1] + "-" + String(firstMonth).padStart(2, "0") + "-01";
    const d = new Date(Date.UTC(year, firstMonth + 2, 0));
    end = d.toISOString().slice(0, 10);
  } else if (type === "WEEK") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new Error("Ngày chọn tuần không hợp lệ. Dùng YYYY-MM-DD.");
    const d = new Date(raw + "T00:00:00Z");
    if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) throw new Error("Ngày chọn tuần không hợp lệ.");
    const day = (d.getUTCDay() + 6) % 7;
    const monday = new Date(d.getTime() - day * 86400000);
    const sunday = new Date(monday.getTime() + 6 * 86400000);
    start = monday.toISOString().slice(0, 10);
    end = sunday.toISOString().slice(0, 10);
  } else {
    throw new Error("Loại kỳ tra cứu không được hỗ trợ.");
  }
  const months = [];
  const cursor = new Date(start.slice(0, 7) + "-01T00:00:00Z");
  const last = end.slice(0, 7);
  while (cursor.toISOString().slice(0, 7) <= last) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return { type: type, value: raw, start: start, end: end, months: months, label: type === "MONTH" ? raw : (type === "QUARTER" ? raw.toUpperCase() : start + " → " + end) };
}

function readSnapshotRangeRecords_(manifest, datasetKey, range, dateField) {
  let records = [];
  range.months.forEach(month => {
    records = records.concat(readSnapshotRecords_(manifest, datasetKey, month));
  });
  return records.filter(record => {
    const normalized = normalizeDateTime_(record[dateField]);
    const date = String(normalized || "").slice(0, 10);
    return date >= range.start && date <= range.end;
  });
}

function getSnapshotDashboard_(periodType, periodValue, query, offset, pageSize) {
  const range = snapshotPeriodRange_(periodType, periodValue);
  const root = getOrCreateFolder_(getRootFolder_(), KV_SNAPSHOT.ROOT_FOLDER);
  const files = root.getFilesByName(KV_SNAPSHOT.MANIFEST_FILE);
  if (!files.hasNext()) throw new Error("Chưa có JSON snapshot. Hãy chạy buildJsonSnapshots() trong Apps Script.");
  const manifest = JSON.parse(files.next().getBlob().getDataAsString("UTF-8"));
  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
  const safeLimit = Math.min(CONFIG.MAX_SEARCH_RESULTS, Math.max(1, Math.floor(Number(pageSize) || CONFIG.DEFAULT_PAGE_SIZE)));
  const q = normalizeSearchText_(query);

  const rawOrders = readSnapshotRangeRecords_(manifest, "ORDERS", range, "NgayDat");
  const normalized = rawOrders.map(o => {
    const actual = toNumber_(o.TongTienThucTe);
    const paid = toNumber_(o.TienKhachDaTra);
    const debt = roundMoney_(actual - paid);
    const needRecheck = o.CanDoiSoatLai === true || String(o.CanDoiSoatLai).toLowerCase() === "true";
    const requireVat = o.YeuCauXuatHD === true || String(o.YeuCauXuatHD).toLowerCase() === "true";
    return {
      orderId: String(o.MaDonHang || ""), invoiceId: String(o.MaHoaDon || ""),
      orderDate: String(normalizeDateTime_(o.NgayDat) || ""), modifiedDate: String(normalizeDateTime_(o.NgayCapNhatKV) || ""),
      customerCode: String(o.MaKhachHang || ""), customerName: String(o.TenKhachHang || ""),
      phone: cleanPhonePlain_(o.DienThoai), address: String(o.DiaChi || ""),
      seller: String(o.NguoiBan || ""), channel: String(o.KenhBan || ""),
      statusKV: String(o.TrangThaiKV || ""), noteKV: String(o.GhiChuKV || ""),
      totalKV: toNumber_(o.TongTienKV), paidKV: toNumber_(o.KhachDaTraKV),
      totalActual: actual, totalPaid: paid, debtRemaining: debt,
      paymentMethod: String(o.HinhThucThanhToan || ""), deliveryStatus: String(o.TrangThaiGiaoHang || "ChuaGiao"),
      confirmedActual: Boolean(o.DaXacNhanThucTe), needRecheck: needRecheck, requireVat: requireVat,
      vatStatus: String(o.TrangThaiXuatHD || "0_ChuaYeuCau"),
      deliveryPhotoUrl: String(o.LinkAnhHoaDonGiao || ""), vatFileUrl: String(o.LinkHoaDonVAT || ""),
      deliveryNote: String(o.GhiChuGiaoHang || ""), lastUpdated: String(o.LanCapNhatCuoi || "")
    };
  });
  const filtered = q ? normalized.filter(o => normalizeSearchText_([o.orderId, o.invoiceId, o.customerName, o.customerCode, o.phone].join(" ")).includes(q)) : normalized;

  const stats = { totalOrders: normalized.length, totalActualRevenue: 0, totalPaid: 0, totalDebt: 0, pendingVatCount: 0, recheckFlagCount: 0, handoverTotal: 0, handoverPending: 0 };
  normalized.forEach(o => {
    stats.totalActualRevenue = roundMoney_(stats.totalActualRevenue + o.totalActual);
    stats.totalPaid = roundMoney_(stats.totalPaid + o.totalPaid);
    if (o.debtRemaining > 0) stats.totalDebt = roundMoney_(stats.totalDebt + o.debtRemaining);
    if (o.vatStatus === "1_ChoXuat") stats.pendingVatCount++;
    if (o.needRecheck) stats.recheckFlagCount++;
  });

  const vatRaw = readSnapshotRangeRecords_(manifest, "VAT_REQUESTS", range, "NgayTao");
  const vatRequests = vatRaw.map(v => ({
    reqId: String(v.MaYeuCau || ""), orderId: String(v.MaDonHang || ""), taxProfileId: String(v.ID_PhapNhan || ""),
    entityType: String(v.LoaiDoiTuong || ""), taxCode: cleanPhonePlain_(v.MaSoThue_CCCD),
    companyName: String(v.TenDonVi || ""), address: String(v.DiaChiHoaDon || ""), email: String(v.EmailNhanHD || ""),
    vatAmount: toNumber_(v.GiaTriXuatVAT), status: String(v.TrangThai || ""), rejectReason: String(v.LyDoTuChoi || ""),
    invoiceNumber: String(v.SoHoaDonVAT || ""), invoiceSerial: String(v.KyHieuHD || ""),
    invoiceDate: String(normalizeDateTime_(v.NgayXuatHD) || ""), vatFileUrl: String(v.LinkFileHD_Drive || ""),
    paymentProofUrl: String(v.LinkChungTuThanhToan || ""), createdAt: String(normalizeDateTime_(v.NgayTao) || ""),
    requestedBy: String(v.NguoiYeuCau || ""), accountant: String(v.KetoanXuLy || "")
  })).reverse();

  const handoverRaw = readSnapshotRangeRecords_(manifest, "HANDOVERS", range, "NgayPhieu");
  const handovers = handoverRaw.map(h => ({
    batchCode: String(h.MaBanGiao || ""), date: String(normalizeDateTime_(h.NgayPhieu) || ""),
    slipCode: String(h.MaPhieu || ""), customerName: String(h.KhachHang || ""),
    amountNPP: toNumber_(h.SoTienNPP), actualAmount: toNumber_(h.SoTienThucTe), diff: toNumber_(h.ChenhLech),
    status: String(h.TrangThaiDoiSoat || "ChuaDoiSoat"), reason: String(h.LyDoDieuChinh || ""),
    proofUrl: String(h.LinkChungTuDrive || ""), deliverer: String(h.NguoiGiao || ""),
    deliveryDate: String(normalizeDateTime_(h.NgayGiao) || "")
  })).reverse();
  stats.handoverTotal = handovers.length;
  stats.handoverPending = handovers.filter(h => h.status === "ChuaDoiSoat" || h.status === "CHO_DOI_SOAT").length;

  return {
    success: true, source: "GOOGLE_DRIVE_JSON_SNAPSHOT", snapshotVersion: manifest.snapshotVersion,
    generatedAt: manifest.generatedAt, selectedPeriod: range.label, periodType: range.type,
    periodStart: range.start, periodEnd: range.end, stats: stats,
    orders: filtered.slice(safeOffset, safeOffset + safeLimit),
    pagination: { offset: safeOffset, limit: safeLimit, total: filtered.length, hasMore: safeOffset + safeLimit < filtered.length, nextOffset: Math.min(safeOffset + safeLimit, filtered.length) },
    vatRequests: vatRequests, handovers: handovers
  };
}

/**
 * ============================================================
 * 8. DASHBOARD & ORDER DETAIL AGGREGATION
 * ============================================================
 */
function normalizeSearchText_(value) {
  return String(value === null || value === undefined ? "" : value)
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\\s+/g, " ")
    .trim();
}

function getDashboardData_(query, filter, batchCode, offset, pageSize) {
  const cache = CacheService.getScriptCache();
  const version = PropertiesService.getScriptProperties().getProperty("KV_DASH_CACHE_VERSION") || "1";
  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
  const safeLimit = Math.min(CONFIG.MAX_SEARCH_RESULTS, Math.max(1, Math.floor(Number(pageSize) || CONFIG.DEFAULT_PAGE_SIZE)));
  const cacheInput = [version, String(query || "").trim().toLowerCase(), String(filter || "ALL"), String(batchCode || "").trim(), safeOffset, safeLimit].join("|");
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, cacheInput);
  const cacheKey = "KV_DASH_" + Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, "");
  try {
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (err) { console.warn("Dashboard cache read skipped:", err); }
  const result = buildDashboardData_(query, filter, batchCode, safeOffset, safeLimit);
  result.dataVersion = version;
  result.generatedAt = Date.now();
  try {
    const json = JSON.stringify(result);
    if (json.length <= 90000) cache.put(cacheKey, json, CONFIG.DASH_CACHE_TTL);
  } catch (err) { console.warn("Dashboard cache write skipped:", err); }
  return result;
}

function buildDashboardData_(query, filter, batchCode, offset, pageSize) {
  const shHeader = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const shVat = getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const shHandover = getSheet_(CONFIG.SHEET_NAMES.HANDOVER);

  const orders = readObjects_(shHeader);
  const vatRequests = readObjects_(shVat);
  const handovers = readObjects_(shHandover);

  const q = normalizeSearchText_(query);

  let stats = {
    totalOrders: 0,
    totalActualRevenue: 0,
    totalPaid: 0,
    totalDebt: 0,
    pendingVatCount: 0,
    recheckFlagCount: 0,
    handoverTotal: handovers.length,
    handoverPending: 0
  };

  handovers.forEach(h => {
    if (h.TrangThaiDoiSoat === "ChuaDoiSoat" || h.TrangThaiDoiSoat === "CHO_DOI_SOAT") {
      stats.handoverPending++;
    }
  });

  const normalized = orders.map(o => {
    const actual = toNumber_(o.TongTienThucTe);
    const paid = toNumber_(o.TienKhachDaTra);
    const debt = roundMoney_(actual - paid);
    const needRecheck = o.CanDoiSoatLai === true || String(o.CanDoiSoatLai).toLowerCase() === "true";
    const requireVat = o.YeuCauXuatHD === true || String(o.YeuCauXuatHD).toLowerCase() === "true";

    stats.totalOrders++;
    stats.totalActualRevenue = roundMoney_(stats.totalActualRevenue + actual);
    stats.totalPaid = roundMoney_(stats.totalPaid + paid);
    if (debt > 0) stats.totalDebt = roundMoney_(stats.totalDebt + debt);
    if (String(o.TrangThaiXuatHD) === "1_ChoXuat") stats.pendingVatCount++;
    if (needRecheck) stats.recheckFlagCount++;

    return {
      orderId: String(o.MaDonHang || ""),
      invoiceId: String(o.MaHoaDon || ""),
      orderDate: String(o.NgayDat || ""),
      modifiedDate: String(o.NgayCapNhatKV || ""),
      customerCode: String(o.MaKhachHang || ""),
      customerName: String(o.TenKhachHang || ""),
      phone: cleanPhonePlain_(o.DienThoai),
      address: String(o.DiaChi || ""),
      seller: String(o.NguoiBan || ""),
      channel: String(o.KenhBan || ""),
      statusKV: String(o.TrangThaiKV || ""),
      noteKV: String(o.GhiChuKV || ""),
      totalKV: toNumber_(o.TongTienKV),
      paidKV: toNumber_(o.KhachDaTraKV),
      totalActual: actual,
      totalPaid: paid,
      debtRemaining: debt,
      paymentMethod: String(o.HinhThucThanhToan || ""),
      deliveryStatus: String(o.TrangThaiGiaoHang || "ChuaGiao"),
      confirmedActual: Boolean(o.DaXacNhanThucTe),
      needRecheck: needRecheck,
      requireVat: requireVat,
      vatStatus: String(o.TrangThaiXuatHD || "0_ChuaYeuCau"),
      deliveryPhotoUrl: String(o.LinkAnhHoaDonGiao || ""),
      vatFileUrl: String(o.LinkHoaDonVAT || ""),
      deliveryNote: String(o.GhiChuGiaoHang || ""),
      lastUpdated: String(o.LanCapNhatCuoi || "")
    };
  });

  let filtered = normalized;
  if (q) {
    filtered = filtered.filter(o => normalizeSearchText_([
      o.orderId, o.invoiceId, o.customerName, o.customerCode, o.phone
    ].join(" ")).includes(q));
  }

  switch (String(filter || "ALL")) {
    case "DEBT":
      filtered = filtered.filter(o => o.debtRemaining > 0);
      break;
    case "PARTIAL_DELIVERY":
      filtered = filtered.filter(o => ["GiaoMotPhan", "ChuaGiao"].includes(o.deliveryStatus));
      break;
    case "NEED_RECHECK":
      filtered = filtered.filter(o => o.needRecheck);
      break;
    case "VAT_PENDING":
      filtered = filtered.filter(o => o.vatStatus === "1_ChoXuat");
      break;
  }

  const vatList = vatRequests.map(v => ({
    reqId: String(v.MaYeuCau || ""),
    orderId: String(v.MaDonHang || ""),
    taxProfileId: String(v.ID_PhapNhan || ""),
    entityType: String(v.LoaiDoiTuong || ""),
    taxCode: cleanPhonePlain_(v.MaSoThue_CCCD),
    companyName: String(v.TenDonVi || ""),
    address: String(v.DiaChiHoaDon || ""),
    email: String(v.EmailNhanHD || ""),
    vatAmount: toNumber_(v.GiaTriXuatVAT),
    status: String(v.TrangThai || ""),
    rejectReason: String(v.LyDoTuChoi || ""),
    invoiceNumber: String(v.SoHoaDonVAT || ""),
    invoiceSerial: String(v.KyHieuHD || ""),
    invoiceDate: String(v.NgayXuatHD || ""),
    vatFileUrl: String(v.LinkFileHD_Drive || ""),
    paymentProofUrl: String(v.LinkChungTuThanhToan || ""),
    createdAt: String(v.NgayTao || ""),
    requestedBy: String(v.NguoiYeuCau || ""),
    accountant: String(v.KetoanXuLy || "")
  }));

  const filteredHandovers = handovers
    .filter(h => !batchCode || String(h.MaBanGiao || "").trim() === String(batchCode).trim())
    .map(h => ({
      batchCode: String(h.MaBanGiao || ""),
      date: String(h.NgayPhieu || ""),
      slipCode: String(h.MaPhieu || ""),
      customerName: String(h.KhachHang || ""),
      amountNPP: toNumber_(h.SoTienNPP),
      actualAmount: toNumber_(h.SoTienThucTe),
      diff: toNumber_(h.ChenhLech),
      status: String(h.TrangThaiDoiSoat || "ChuaDoiSoat"),
      reason: String(h.LyDoDieuChinh || ""),
      proofUrl: String(h.LinkChungTuDrive || ""),
      deliverer: String(h.NguoiGiao || ""),
      deliveryDate: String(h.NgayGiao || "")
    }));

  return {
    success: true,
    stats: stats,
    orders: filtered.slice(offset, offset + pageSize),
    pagination: {
      offset: offset,
      limit: pageSize,
      total: filtered.length,
      hasMore: offset + pageSize < filtered.length,
      nextOffset: Math.min(offset + pageSize, filtered.length)
    },
    vatRequests: vatList.reverse(),
    handovers: filteredHandovers.reverse()
  };
}

function getOrderDetail_(orderId) {
  const normId = normalizeOrderId_(orderId);
  const order = getOrderHeader_(normId);
  if (!order) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const items = getOrderItems_(normId);
  const shPay = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const shVat = getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const shProfiles = getSheet_(CONFIG.SHEET_NAMES.TAX_PROFILES);
  const shLogOrder = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM);

  const payments = readObjects_(shPay)
    .filter(x => normalizeOrderId_(x.MaDonHang).includes(normId))
    .map(p => ({
      txId: String(p.MaGiaoDich || ""),
      date: String(p.NgayThanhToan || ""),
      amount: toNumber_(p.SoTien),
      method: String(p.PhuongThuc || ""),
      proofUrl: String(p.LinkAnhChungTu || ""),
      note: String(p.GhiChu || ""),
      collector: String(p.NguoiThu || "")
    }));

  const vatRequests = readObjects_(shVat)
    .filter(x => normalizeOrderId_(x.MaDonHang) === normId)
    .map(v => ({
      reqId: String(v.MaYeuCau || ""),
      taxCode: cleanPhonePlain_(v.MaSoThue_CCCD),
      companyName: String(v.TenDonVi || ""),
      address: String(v.DiaChiHoaDon || ""),
      vatAmount: toNumber_(v.GiaTriXuatVAT),
      status: String(v.TrangThai || ""),
      rejectReason: String(v.LyDoTuChoi || ""),
      invoiceNumber: String(v.SoHoaDonVAT || ""),
      invoiceSerial: String(v.KyHieuHD || ""),
      vatFileUrl: String(v.LinkFileHD_Drive || ""),
      paymentProofUrl: String(v.LinkChungTuThanhToan || ""),
      createdAt: String(v.NgayTao || "")
    }));

  const taxProfiles = readObjects_(shProfiles)
    .filter(x => !order.MaKhachHang || String(x.MaKhachHang || "").trim() === String(order.MaKhachHang || "").trim())
    .map(p => ({
      id: String(p.ID_PhapNhan || ""),
      customerCode: String(p.MaKhachHang || ""),
      entityType: String(p.LoaiDoiTuong || ""),
      taxCode: cleanPhonePlain_(p.MaSoThue_CCCD),
      companyName: String(p.TenDonVi || ""),
      address: String(p.DiaChiHoaDon || ""),
      email: String(p.EmailNhanHD || ""),
      contactName: String(p.NguoiLienHe || ""),
      note: String(p.GhiChu || "")
    }));

  const logs = [];
  readObjects_(shLogOrder)
    .filter(x => normalizeOrderId_(x.MaDonHang) === normId)
    .forEach(l => {
      logs.push({
        time: String(l.ThoiGianGhi || ""),
        source: String(l.NguonCapNhat || ""),
        type: "DON",
        target: String(l.TruongThayDoi || ""),
        oldVal: String(l.GiaTriCu || ""),
        newVal: String(l.GiaTriMoi || ""),
        diff: String(l.ChenhLech || ""),
        proofUrl: String(l.LinkBangChung || ""),
        user: String(l.NguoiThaoTac || "")
      });
    });

  readObjects_(shLogItem)
    .filter(x => normalizeOrderId_(x.MaDonHang) === normId)
    .forEach(l => {
      logs.push({
        time: String(l.ThoiGianGhi || ""),
        source: String(l.NguonCapNhat || ""),
        type: "MAT_HANG",
        target: `${l.MaHang} - ${l.TenHang}`,
        oldVal: `SL: ${l.SL_Cu} | Tiền: ${l.ThanhTien_Cu}`,
        newVal: `SL: ${l.SL_Moi} | Tiền: ${l.ThanhTien_Moi}`,
        diff: String(l.LoaiBienDong || ""),
        proofUrl: String(l.LinkAnhXacNhan || ""),
        user: String(l.NguoiThaoTac || "")
      });
    });

  const actualTotal = toNumber_(order.TongTienThucTe);
  const alreadyPaid = toNumber_(order.TienKhachDaTra);
  const debtRemaining = roundMoney_(actualTotal - alreadyPaid);

  return {
    success: true,
    order: {
      orderId: String(order.MaDonHang || ""),
      invoiceId: String(order.MaHoaDon || ""),
      orderDate: String(order.NgayDat || ""),
      modifiedDate: String(order.NgayCapNhatKV || ""),
      customerCode: String(order.MaKhachHang || ""),
      customerName: String(order.TenKhachHang || ""),
      phone: cleanPhonePlain_(order.DienThoai),
      address: String(order.DiaChi || ""),
      seller: String(order.NguoiBan || ""),
      channel: String(order.KenhBan || ""),
      statusKV: String(order.TrangThaiKV || ""),
      noteKV: String(order.GhiChuKV || ""),
      totalKV: toNumber_(order.TongTienKV),
      paidKV: toNumber_(order.KhachDaTraKV),
      totalActual: actualTotal,
      totalPaid: alreadyPaid,
      debtRemaining: debtRemaining,
      paymentMethod: String(order.HinhThucThanhToan || ""),
      deliveryStatus: String(order.TrangThaiGiaoHang || "ChuaGiao"),
      confirmedActual: Boolean(order.DaXacNhanThucTe),
      needRecheck: order.CanDoiSoatLai === true || String(order.CanDoiSoatLai).toLowerCase() === "true",
      requireVat: order.YeuCauXuatHD === true || String(order.YeuCauXuatHD).toLowerCase() === "true",
      vatStatus: String(order.TrangThaiXuatHD || "0_ChuaYeuCau"),
      deliveryPhotoUrl: String(order.LinkAnhHoaDonGiao || ""),
      vatFileUrl: String(order.LinkHoaDonVAT || ""),
      deliveryNote: String(order.GhiChuGiaoHang || ""),
      lastUpdated: String(order.LanCapNhatCuoi || "")
    },
    items: items.map(it => ({
      rowKey: String(it.RowKey || ""),
      orderId: String(it.MaDonHang || ""),
      sku: String(it.MaHang || ""),
      itemName: String(it.TenHang || ""),
      unit: String(it.DVT || ""),
      orderedQty: toNumber_(it.SoLuongDat),
      deliveredQty: toNumber_(it.SoLuongThucGiao),
      undeliveredQty: toNumber_(it.SoLuongChuaGiao),
      unitPrice: toNumber_(it.DonGia),
      totalKV: toNumber_(it.ThanhTienKV),
      totalActual: toNumber_(it.ThanhTienThucTe),
      itemStatus: String(it.TrangThaiMon || "ChuaGiao"),
      note: String(it.GhiChuHangHoa || "")
    })),
    taxProfiles: taxProfiles,
    payments: payments,
    vatRequests: vatRequests,
    logs: logs.sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")))
  };
}

/**
 * ============================================================
 * 9. DRIVE, IDEMPOTENCY, AUDIT & DATA UTILS
 * ============================================================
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

function getPaidAmount_(orderId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const norm = normalizeOrderId_(orderId);
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return 0;
  const map = getHeaderMap_(sh);
  const orderCol = map["MaDonHang"], amountCol = map["SoTien"];
  if (orderCol === undefined || amountCol === undefined) return 0;
  const width = Math.abs(amountCol - orderCol) + 1;
  const startCol = Math.min(orderCol, amountCol) + 1;
  const values = sh.getRange(2, startCol, lastRow - 1, width).getValues();
  let total = 0;
  values.forEach(row => {
    const id = String(row[orderCol - (startCol - 1)] || "").trim();
    if (normalizeOrderId_(id) === norm) total += toNumber_(row[amountCol - (startCol - 1)]);
  });
  return roundMoney_(total);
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

function newId_(prefix) {
  return prefix + "_" + Utilities.getUuid().replace(/-/g, "").substring(0, 16).toUpperCase();
}

function normalizeOrderId_(value) {
  return String(value === undefined || value === null ? "" : value).trim();
}

function toNumber_(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "string") {
    let s = value.trim().replace(/[₫đ\s]/gi, "");
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d+,\d+$/.test(s)) s = s.replace(",", ".");
    s = s.replace(/[^0-9.-]/g, "");
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function roundMoney_(value) {
  return Math.round((toNumber_(value) + Number.EPSILON) * 100) / 100;
}

function assertPositiveMoney_(value, label) {
  const n = toNumber_(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(label + " phải lớn hơn 0.");
  return roundMoney_(n);
}

function assertNonNegative_(value, label) {
  const n = toNumber_(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(label + " không được âm.");
  return roundMoney_(n);
}

function requiredString_(value, message) {
  const result = String(value === undefined || value === null ? "" : value).trim();
  if (!result) throw new Error(message || "Thiếu dữ liệu bắt buộc.");
  return result;
}

function safeErrorMessage_(err) {
  return err && err.message ? String(err.message).slice(0, 1000) : "Có lỗi xảy ra khi xử lý.";
}

function nowString_() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm:ss");
}

function normalizeDateTime_(value) {
  if (!value) return "";
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm:ss");
  }
  const s = String(value).trim();
  if (!s) return "";

  const vn = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
  if (vn) {
    const d = new Date(
      Number(vn[3]), Number(vn[2]) - 1, Number(vn[1]),
      Number(vn[4] || 0), Number(vn[5] || 0), Number(vn[6] || 0)
    );
    if (!isNaN(d.getTime())) return Utilities.formatDate(d, CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm:ss");
  }

  const excelNumber = Number(s.replace(/\./g, "").replace(",", "."));
  if (Number.isFinite(excelNumber) && excelNumber > 20000 && excelNumber < 70000) {
    const d = new Date(Date.UTC(1899, 11, 30) + excelNumber * 86400000);
    return Utilities.formatDate(d, CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm:ss");
  }

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) return Utilities.formatDate(parsed, CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm:ss");

  return s;
}

function cleanPhonePlain_(phone) {
  if (phone === null || phone === undefined || phone === "") return "";
  let s = String(phone).trim();
  if (s.startsWith("'")) s = s.substring(1);
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, "");
  s = s.replace(/\D/g, "");
  if (s.length === 9 && !s.startsWith("0")) s = "0" + s;
  return s;
}

function parseNoteHints_(note) {
  const txt = String(note || "");
  const hints = [];
  const voucherMatch = txt.match(/voucher\s*([0-9]+(?:[.,][0-9]+)?\s*[k|tr|l]?)/i);
  if (voucherMatch) hints.push("Voucher: " + voucherMatch[1]);
  const remainMatch = txt.match(/còn\s*([0-9]+(?:[.,][0-9]+)?\s*(?:tr|k|đ)?)/i);
  if (remainMatch) hints.push("Ghi chú còn: " + remainMatch[1]);
  if (/bù|bể|vỡ|trả hàng|thiếu/i.test(txt)) hints.push("Có phát sinh bù/trả/thiếu");
  return hints.join(" | ");
}

function sanitizeName_(value) {
  return String(value || "ITEM").replace(/[\\/:*?"<>|]/g, "_").trim().slice(0, 80);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function validateActionPayload_(action, body) {
  const supported = [
    "importOrders", "enqueueImportChunk", "uploadEvidence", "retryImportBatch", "saveDeliveryAndPayment", "saveTaxProfile",
    "createVatRequest", "accountantUpdateVat", "clearNeedRecheck",
    "importHandoverDebtSlips", "reconcileHandoverSlip", "applyMultiOrderPayment"
  ];
  if (!supported.includes(action)) throw new Error("Action không được hỗ trợ: " + action);
}

/**
 * ============================================================
 * 11. REPAIR & HEALTH TOOLS (Chạy khi cần dọn dẹp hoặc kiểm tra)
 * ============================================================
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
function jsonpOrJsonResponse_(obj, callback) {
  if (!callback) {
    return jsonResponse_(obj);
  }

  var cb = String(callback).trim();

  if (!/^[A-Za-z_$][0-9A-Za-z_$]*$/.test(cb)) {
    return jsonResponse_({
      success: false,
      error: "JSONP callback không hợp lệ."
    });
  }

  return ContentService
    .createTextOutput(
      cb + "(" + JSON.stringify(obj) + ");"
    )
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}
