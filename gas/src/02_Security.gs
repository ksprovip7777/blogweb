/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Kiểm tra dữ liệu và quyền truy cập.
 * Mục đích: Kiểm tra dữ liệu đầu vào và điều kiện được phép thực hiện.
 * Lưu ý quan trọng: Không xóa bước kiểm tra quyền hoặc xác thực. Thay đổi bảo mật phải được duyệt riêng.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Kiểm tra dữ liệu và quyền truy cập.
 * Mục đích: Kiểm tra dữ liệu đầu vào và điều kiện được phép thực hiện.
 * Lưu ý quan trọng: Không xóa bước kiểm tra quyền hoặc xác thực. Thay đổi bảo mật phải được duyệt riêng.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * HƯỚNG DẪN ĐỌC FILE DÀNH CHO NGƯỜI MỚI
 * Tên phần: Kiểm tra dữ liệu và quyền truy cập.
 * File này làm gì: Kiểm tra dữ liệu đầu vào và điều kiện được phép thực hiện. Không tự ý nới lỏng kiểm tra hoặc bỏ qua bước xác thực.
 * Khi nào cần mở: Chỉ người phụ trách kỹ thuật được chỉnh; mọi thay đổi cần kiểm tra quyền và các trường hợp bị từ chối.
 * CẢNH BÁO: Không xóa bước kiểm tra quyền hoặc xác thực. Thay đổi bảo mật phải được duyệt và kiểm thử riêng.
 * Quy tắc an toàn: Đây là mã nguồn backend đang được tách từ test.gs để dễ quản lý.
 * Không dán riêng file này vào một dự án GAS đang chạy và không xóa test.gs gốc.
 * Trước khi đưa thay đổi lên hệ thống thật, cần kiểm tra toàn bộ 13 file cùng nhau
 * trên một dự án Google Apps Script thử nghiệm và bản sao dữ liệu.
 * Nếu không hiểu một dòng mã, hãy giữ nguyên và hỏi người phụ trách trước khi sửa.
 */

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
