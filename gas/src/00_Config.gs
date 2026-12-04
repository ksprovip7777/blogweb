/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Cấu hình hệ thống.
 * Mục đích: Chứa thông số vận hành, tên trang tính, giới hạn xử lý và cấu trúc cột.
 * Lưu ý quan trọng: Đổi tên trang tính hoặc cột có thể làm nhiều chức năng ngừng hoạt động.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Cấu hình hệ thống.
 * Mục đích: Chứa thông số vận hành, tên trang tính, giới hạn xử lý và cấu trúc cột.
 * Lưu ý quan trọng: Đổi tên trang tính hoặc cột có thể làm nhiều chức năng ngừng hoạt động.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * HƯỚNG DẪN ĐỌC FILE DÀNH CHO NGƯỜI MỚI
 * Tên phần: Cấu hình hệ thống.
 * File này làm gì: Chứa các thông số vận hành như tên trang tính, giới hạn xử lý và cấu trúc cột. Đây là nơi định nghĩa hệ thống dùng những bảng dữ liệu nào.
 * Khi nào cần mở: Điều chỉnh thông số có tài liệu hướng dẫn; không tự đổi tên sheet/cột.
 * CẢNH BÁO: Chỉ thay đổi khi đã hiểu ảnh hưởng đến toàn bộ dữ liệu. Đổi tên trang tính hoặc cột có thể làm nhiều chức năng ngừng hoạt động.
 * Quy tắc an toàn: Đây là mã nguồn backend đang được tách từ test.gs để dễ quản lý.
 * Không dán riêng file này vào một dự án GAS đang chạy và không xóa test.gs gốc.
 * Trước khi đưa thay đổi lên hệ thống thật, cần kiểm tra toàn bộ 13 file cùng nhau
 * trên một dự án Google Apps Script thử nghiệm và bản sao dữ liệu.
 * Nếu không hiểu một dòng mã, hãy giữ nguyên và hỏi người phụ trách trước khi sửa.
 */

/**
 * KV Debt & VAT V2.5 — 00_Config
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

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
