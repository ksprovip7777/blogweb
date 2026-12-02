/**
 * KV Debt & VAT V2.5 — 04_ApiGateway
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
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

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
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
