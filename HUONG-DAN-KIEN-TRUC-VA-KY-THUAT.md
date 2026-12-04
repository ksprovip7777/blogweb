# HƯỚNG DẪN KIẾN TRÚC & KỸ THUẬT – NỀN TẢNG MN_PPTANSAIGON

## 1. Tổng quan kiến trúc

Hệ thống **MN_PPTANSAIGON** vận hành theo mô hình serverless chi phí tối ưu trên hai cổng Blogger tách biệt, proxy Cloudflare Worker và Backend 2 Google Apps Script:

```text
[Blogger Khách hàng]                 [Blogger Nội bộ]
  theme-customer.xml                   theme-internal.xml
  (data-portal-mode="customer")        (data-portal-mode="staff")
         |                                     |
         v                                     v
[Cloudflare Worker Proxy A]          [Cloudflare Worker Proxy B]
  workers/backend2-proxy.js            workers/backend2-proxy.js
  (CORS origin-lock, timeout 504,      (CORS origin-lock, timeout 504,
   JSON guard 502, X-Request-Id)        JSON guard 502, X-Request-Id)
          \                                   /
           +----------------+----------------+
                            |
                            v
     [Google Apps Script Backend 2 Web App (/exec)]
       gas/MN_PPTANSAIGON_TEST_BUNDLE.gs (sinh từ gas/db/)
       - 06_ApiGateway.gs (104 action POST, mã lỗi có cấu trúc)
       - 16_AuthenticationService.gs (PBKDF2, chống brute-force, dọn phiên)
       - 17_AuthorizationService.gs (RBAC + phạm vi bản ghi)
       - 10..28 Domain Services (CRM, Danh mục, Đơn hàng, KiotViet, Kho,
                                 Giao vận, Kế toán, Khuyến mãi, Snapshot)
       - 02_Database.gs (Adapter Google Sheets có cache theo request)
                            |
                            v
     [Google Sheets DB (78 bảng, 220 FK) + Drive Snapshot riêng tư]
```

### Ranh giới bảo toàn (đóng băng)
- `gas/src/` (Backend 1) và `test.gs`: **Đóng băng chỉ để tham khảo lịch sử**, tuyệt đối loại trừ khỏi bundle Backend 2.
- `theme.xml` và `assets/kv-debt/`: Ứng dụng KV Debt V2.5 cũ, giữ nguyên độc lập.

---

## 2. Các nâng cấp kỹ thuật & sửa lỗi đã tích hợp trên nền `feature/blogger-cdn-assets`

### Backend 2 (`gas/db/`)
- **Chuẩn hóa mã lỗi (`00_Config.gs`, `06_ApiGateway.gs`, `17_AuthorizationService.gs`)**: Bổ sung `mnFail_(code, message)` và mã lỗi ngữ nghĩa (`UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION_ERROR`, `CONFLICT`, `NOT_FOUND`, `RATE_LIMITED`, `INTERNAL_ERROR`), đồng thời che toàn bộ lỗi runtime nội bộ, stack trace và dữ liệu nhạy cảm.
- **Tối ưu hiệu năng & cache `MN_DB` (`02_Database.gs`)**:
  - Thêm cache đọc theo phiên gọi (`_cache`, `_pkCache`, `_headerCache`, `_sheetCache`) trả về bản sao nông, tự động xóa cache khi vào `doPost`, khi lấy khóa `withLock()` và theo từng bảng sau khi ghi.
  - Gộp `formatTextColumns_()` theo dải cột liên tiếp thay vì gọi RPC từng ô; khử trùng lặp giữa `insert`/`insertUnlocked_` và `update`/`updateUnlocked_`; tối ưu `journalFinish_()` theo gợi ý dòng O(1).
  - Sửa lỗi `AuditLogs.module_code` luôn ghi `'PLATFORM'` thành ghi đúng module của bảng bị thay đổi (`CRM`, `CATALOG`, `SALES_ORDERS`, `INVENTORY`,...).
- **Bảo mật xác thực (`16_AuthenticationService.gs`)**:
  - Thêm giới hạn đăng nhập sai và khóa tạm 15 phút theo số điện thoại qua `CacheService`.
  - Bọc `mnAuthRegisterCustomer_()` trong `MN_DB.withLock()` kèm cơ chế bù trừ nếu lỗi giữa chừng.
  - Kiểm tra vai trò nhân viên trước khi tạo phiên và tự động dọn phiên hết hạn (`mnAuthPruneExpiredSessions_`) tránh tràn hạn mức 500 KB của `PropertiesService`.
- **Sửa lỗi nghiệp vụ & bundle**:
  - `24_DeliveryService.gs`: Sửa `driver.userId` → `driver.user_id` trong `mnDeliveryAssignDriver_`.
  - `25_FinanceLoyaltyService.gs`: Xóa kiểm tra phạm vi trùng lặp và cho phép phân bổ phiếu thu vào đơn đang xử lý/đang giao (`WAITING_INBOUND`, `IN_TRANSIT`, `PARTIALLY_DELIVERED`, `DELIVERY_EXCEPTION`).
  - `28_SnapshotArchiveService.gs`: Sửa cột ngày snapshot của `AuditLogs` từ `event_at` sang `occurred_at`.
  - `MN_PPTANSAIGON_TEST_RUNNERS.gs`: Gỡ 2 hàm khai báo trùng tên với `05_SchemaTests.gs`.

### Cloudflare Worker & Frontend
- **Cloudflare Worker (`workers/backend2-proxy.js`)**: Bổ sung timeout upstream (`504`), kiểm tra phản hồi JSON hợp lệ từ GAS (`502` nếu GAS trả về trang lỗi HTML), giới hạn kích thước theo byte UTF-8, bắt buộc JSON object có `action`, gắn `X-Request-Id` và security headers (`nosniff`, `no-referrer`, `DENY`).
- **Trình khách API (`api.js` & `assets/js/api.js`)**: Khắc phục lỗ hổng XSS trong `showError()`/`showSuccess()`, tắt tự động ping Worker cũ trên trang có `#mn-platform-root`, truyền `error.code`/`requestId`, đồng bộ `assets/js/api.js` với `api.js`.

---

## 3. Lệnh xây dựng, kiểm định & kiểm thử cục bộ

Yêu cầu Python 3.10+ và Node.js 20+ (không cần cài gói npm ngoài):

```bash
# Đóng gói bundle Backend 2 (chặn trùng hàm top-level và chặn Backend 1)
npm run build:bundle

# Kiểm định 104 route Gateway, action frontend, SHA-256 bundle, đồng bộ api.js và XML 3 theme
npm run validate

# Chạy bộ kiểm thử tự động (mô phỏng GAS runtime + Worker proxy + Frontend/XML)
npm test

# Chạy toàn bộ quy trình kiểm tra
npm run check
```
