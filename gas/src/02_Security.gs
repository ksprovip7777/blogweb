/**
 * KV Debt & VAT V2.5 — 02_Security
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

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
