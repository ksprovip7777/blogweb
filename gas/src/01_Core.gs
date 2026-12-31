/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Các hàm nền tảng dùng chung.
 * Mục đích: Chứa thao tác chuẩn hóa mã đơn, số tiền, ngày tháng và thông báo lỗi.
 * Lưu ý quan trọng: Không thay đổi cách tính tiền, chuẩn hóa mã hoặc ngày tháng nếu chưa kiểm thử.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Các hàm nền tảng dùng chung.
 * Mục đích: Chứa các thao tác nhỏ được nhiều phần dùng chung như chuẩn hóa mã đơn, số tiền, ngày tháng và thông báo lỗi.
 * Lưu ý quan trọng: Không thay đổi cách tính tiền, chuẩn hóa mã hoặc ngày tháng nếu chưa kiểm thử.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * HƯỚNG DẪN ĐỌC FILE DÀNH CHO NGƯỜI MỚI
 * Tên phần: Các hàm nền tảng dùng chung.
 * File này làm gì: Chứa các thao tác nhỏ được nhiều phần khác dùng chung, ví dụ chuẩn hóa mã đơn, số tiền, ngày tháng và thông báo lỗi.
 * Khi nào cần mở: Thêm hoặc sửa tiện ích dùng chung sau khi kiểm tra mọi nơi đang gọi hàm đó.
 * CẢNH BÁO: Không thay đổi cách tính tiền, chuẩn hóa mã hoặc ngày tháng nếu chưa có kiểm thử đối chiếu.
 * Quy tắc an toàn: Đây là mã nguồn backend đang được tách từ test.gs để dễ quản lý.
 * Không dán riêng file này vào một dự án GAS đang chạy và không xóa test.gs gốc.
 * Trước khi đưa thay đổi lên hệ thống thật, cần kiểm tra toàn bộ 13 file cùng nhau
 * trên một dự án Google Apps Script thử nghiệm và bản sao dữ liệu.
 * Nếu không hiểu một dòng mã, hãy giữ nguyên và hỏi người phụ trách trước khi sửa.
 */

/**
 * KV Debt & VAT V2.5 — 01_Core
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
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
