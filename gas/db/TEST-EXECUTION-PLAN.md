# KẾ HOẠCH KIỂM THỬ TỔNG THỂ – BACKEND 2 / MN_PPTANSAIGON

> Phạm vi: workbook TEST và dữ liệu giả. Không chạy trên production. Không nạp hoặc gọi mã từ `gas/src/` (Backend 1).

## 1. Trạng thái trước khi chạy

- Source nằm trên nhánh `feature/blogger-cdn-assets`.
- Schema hiện tại: 78 bảng nghiệp vụ, 220 FK.
- API Gateway: 97 POST actions (5 auth + 92 business/admin).
- Bộ synthetic test 25 ca đã đạt 25/25 và đã cleanup. **Không chạy lại bộ 25 ca này.**
- Static syntax và một số mock tests đã đạt; chưa thay thế Apps Script runtime, Drive runtime, Cloudflare proxy hoặc browser E2E.
- Workbook TEST hiện hữu từng có 76 bảng; cần bổ sung `ShipmentEvents` và `LoyaltyPrograms`.

## 2. Chuẩn bị an toàn

1. Tạo bản sao workbook TEST trước khi cập nhật schema.
2. Tạo một Apps Script project TEST độc lập và chỉ nạp một file `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs` mới nhất. Không nạp thêm các file modular riêng lẻ để tránh khai báo trùng. Bundle được tạo tự động từ toàn bộ mã `.gs` trong `gas/db/` và `gas/MN_PPTANSAIGON_TEST_RUNNERS.gs`; Backend 1 `gas/src/` bị loại trừ.
3. Đặt Script Properties:
   - `MN_DB_SPREADSHEET_ID`: ID workbook TEST.
   - `MN_AUTH_PASSWORD_PEPPER_V1`: secret ngẫu nhiên riêng, tối thiểu 32 ký tự. Không lưu trong Sheet hoặc source control.
   - `MN_SNAPSHOT_FOLDER_ID`: ID thư mục Drive riêng tư dành cho snapshot. Thư mục phải PRIVATE và không có người xem/chỉnh sửa được chia sẻ trực tiếp.
4. Dùng tài khoản Google có quyền sở hữu workbook TEST và thư mục snapshot.
5. Không dùng thông tin đăng nhập thật của khách hàng/nhân viên.

Trước khi nạp, xác nhận GitHub Actions **Build Backend 2 GAS bundle** đã SUCCESS và bundle có đủ marker `gas/db/06_ApiGateway.gs`, `services/16_AuthenticationService.gs` đến `services/28_SnapshotArchiveService.gs`. Mã nguồn modular vẫn là nơi phát triển; không sửa bundle bằng tay.\n\n## 3. Đồng bộ schema vào workbook TEST

Chạy theo đúng thứ tự trong Apps Script editor:

1. `mnRunMigrations()`
2. `mnRegisterAllSchemas()` — kỳ vọng 78 schema và 220 FK.
3. `mnPlanBusinessTables()` — xác nhận chỉ thiếu hai tab `ShipmentEvents`, `LoyaltyPrograms`; không được có header mismatch ngoài dự kiến.
4. `mnCreateBusinessTables()` — chỉ trên workbook TEST.
5. `mnValidateBusinessTableHeaders()`
6. `mnValidateBusinessTablePresentation()`
7. `mnRunSchemaStaticTests()`
8. `mnRunKiotVietCustomerNormalizerTests()`

Dừng nếu có bất kỳ lỗi schema, header, PK, FK, unique hoặc kiểu dữ liệu nào. Không sửa trực tiếp header thủ công để làm cho test xanh; cần sửa schema/migration trước.

## 4. Seed phân quyền và bootstrap Admin đầu tiên

1. Chạy `mnSeedAuthorizationCatalog_()`. Kỳ vọng 6 roles, 77 permissions, 140 grants. Chạy lần hai để xác nhận `grantsCreated=0`; seed không tự gán ADMIN.
2. Tạo Script Property `MN_AUTH_BOOTSTRAP_SECRET` bằng chuỗi ngẫu nhiên tối thiểu 32 ký tự.
3. Làm theo mục **Bootstrap Admin đầu tiên trên TEST** trong `services/AUTHENTICATION-MVP-RUNBOOK.md`: thêm wrapper tạm, chạy `mnAuthBootstrapFirstAdmin_()`, sau đó xóa wrapper. Hàm có kiểm tra tên workbook TEST và không được gọi qua API.
4. Đăng nhập bằng `mnAuthStaffLogin`; xác nhận userType ADMIN và roleCodes có ADMIN.
5. Admin tạo các tài khoản nhân viên test qua `mnAuthCreateStaff`:
   - 2 tài khoản SALES
   - 2 tài khoản DRIVER
   - 1 tài khoản WAREHOUSE_DISPATCH
   - 1 tài khoản ACCOUNTANT
6. Đăng nhập thử ít nhất một tài khoản mỗi role. Xác nhận `mnAuthMe` trả đúng userType/roleCodes và role do server lưu, không lấy từ payload trình duyệt.

## 5. Kiểm thử xác thực và phạm vi dữ liệu

Dùng số điện thoại/email giả:

- Đăng ký CUSTOMER thành công; xác nhận tạo đúng một Users + Customers + role CUSTOMER.
- Đăng ký trùng số điện thoại hoặc email phải bị từ chối.
- Đăng nhập sai mật khẩu, session hết hạn/đã revoke, user DISABLED phải bị từ chối.
- Khách A không đọc/sửa hồ sơ, địa chỉ, đơn hàng hoặc công nợ của khách B.
- SALES chỉ thao tác khách được phân công và đơn hàng trong phạm vi.
- DRIVER chỉ xem/cập nhật chuyến được phân công.
- ACCOUNTANT không được thao tác cấu hình người dùng/role hoặc kho.
- WAREHOUSE_DISPATCH không được tự cấp role ADMIN.
- Gửi userId, actorId, roleCode hoặc sales owner giả trong request không được làm thay đổi principal phía server.
- Logout phải revoke session; request sử dụng token cũ phải bị từ chối.

## 6. Kiểm thử nghiệp vụ theo thứ tự phụ thuộc

### A. CRM và địa chỉ
- Tạo/cập nhật hồ sơ; bổ sung email sau đăng ký.
- Thêm nhiều địa chỉ, đặt địa chỉ mặc định, đổi địa chỉ mặc định.
- Gửi lại cùng idempotency key/payload phải không tạo địa chỉ trùng; cùng key nhưng payload khác phải bị từ chối.
- Khách khác không được đọc hoặc đặt mặc định địa chỉ này.

### B. Catalog, Pricing, VAT, Delivery Fee
- Admin tạo Category, Unit, Product, PriceList, PriceListItem.
- Tạo TaxRule theo customer_type và/hoặc product; kiểm tra priority, valid_from/valid_to, tax_included và tỷ lệ thuế.
- Tạo DeliveryFeeRule theo delivery_type, zone, distance range, base/per-km/min fee/free-shipping threshold.
- Quote giá/VAT/phí giao ở các biên hiệu lực; kiểm tra không có rule thì báo lỗi rõ ràng, không tự dùng giá/thuế/phí mặc định.
- Rule có `surcharge_json` không được tính thiếu; hiện service chủ động từ chối rule có phụ phí chưa được định nghĩa.

### C. Đơn hàng
- Khách tạo đơn nháp bằng địa chỉ của chính mình, sản phẩm hợp lệ và idempotency key.
- Kiểm tra snapshot tên/địa chỉ/giá/VAT/phí giao và tổng dòng; kiểm tra `kv_line_total` không bị tính lại khi nhập dữ liệu nguồn.
- Gửi lại cùng key/payload không tạo đơn thứ hai; cùng key khác payload phải bị từ chối.
- Xác nhận đơn, hủy đơn; kiểm tra OrderEvents và CustomerLedger/reversal theo thiết kế.

### D. KiotViet inbound-only
- Dùng file Excel KiotViet test đã xác nhận mapping. Stage → inspect/audit → commit.
- Kiểm tra chỉ nhận dữ liệu thuộc `MN_PPTANSAIGON`; NPP khác phải bị lọc.
- Payload không đổi: không tạo version mới; chỉ cập nhật last-seen/canonical repair.
- Payload thay đổi: tạo version mới và giữ version cũ bất biến.
- Kiểm tra cột Z `Điểm` là `kv_pay_points`; không coi là VND.
- Kiểm tra tuyệt đối không có API/writeback sang KiotViet.

### E. Kho và phân bổ
- Tạo Warehouse, StockReceipt; xác nhận nhận hàng tạo stock movement và tăng tồn thực.
- Tạo inbound reservation cho hàng chờ về; xác nhận chưa được tính là tồn vật lý.
- Allocate order theo FIFO; kiểm tra không phân bổ vượt tồn.
- Nhận hàng thực tế: inbound reservation phù hợp tự chuyển sang phân bổ/giữ chỗ thực.
- Kiểm tra yêu cầu điều chỉnh tồn cần người duyệt độc lập; người yêu cầu không tự duyệt chính mình.

### F. Giao hàng
- Tạo Vehicle, lập Shipment, gán Driver, kiểm tra giới hạn tải trọng.
- Dispatch chỉ xuất kho phần đã phân bổ.
- Driver chỉ đọc/cập nhật chuyến được giao; ghi nhận proof/GPS.
- Giao thiếu/thất bại: chỉ nhập kho số lượng trả về được xác nhận.
- Đóng/hủy chuyến và kiểm tra ShipmentEvents, tồn kho, trạng thái đơn.

### G. Finance và Loyalty
- Tạo/confirm Receipt, allocate và reverse allocation; kiểm tra CustomerLedger.
- Post/reverse SupplierLedger thủ công; bảo đảm không trộn SupplierLedger với CustomerLedger.
- Tạo/review VAT request, cập nhật metadata e-invoice.
- Điều chỉnh/đổi loyalty; khách chỉ xem số dư của chính mình; không tự cấp điểm.
- Không coi `kv_pay_points` là điểm loyalty nội bộ.

### H. Promotion và Snapshot
- Tạo source notice/campaign/window/rule/benefit, review/approve và ghi evaluation.
- Không tự suy diễn thể lệ nguồn hoặc tự gửi thông báo khi chưa có provider.
- Bắt đầu snapshot cho một bảng nhỏ theo WEEK/MONTH/QUARTER; gọi continue đến COMPLETED.
- Kiểm tra manifest, part count, row count, file metadata và quyền riêng tư thư mục Drive.
- Với bảng Users, xác nhận JSON không có `password_hash` hoặc `password_salt`.
- MASTER là export phân trang best-effort, không phải ACID backup; hiện chưa có restore.

## 7. Kiểm tra cuối lượt

Chạy read-only:

1. `mnValidateBusinessTableHeaders()`
2. `mnValidateBusinessTablePresentation()`
3. `mnAuditRelationalIntegrityReadOnly()`
4. `mnAuditIdentifierColumnsReadOnly()`

Kỳ vọng: không có duplicate PK, unique violation, required value missing, FK orphan, header mismatch hoặc identifier bị lưu kiểu số. Lưu kết quả JSON cùng thời điểm chạy và workbook ID TEST.

## 8. Kiểm thử Gateway / trình duyệt

- Tạo Web App TEST riêng của Backend 2; xác nhận GET `?action=health` trả `backend=BACKEND_2`, `apiVersion=v1`, `status=READY`.
- POST các action auth và business tới đúng URL Web App TEST.
- Nếu đi qua Cloudflare Worker, cấu hình upstream sang URL TEST mới; Worker phải xử lý OPTIONS/preflight và CORS, forward POST JSON, không log session/password. Không mặc định Worker hiện tại đã trỏ Backend 2.
- `api.js` hiện vẫn chứa URL Worker cũ. Chỉ đổi URL trong môi trường TEST sau khi upstream Worker đã được xác minh; không thay URL production.
- Thử browser E2E trên Blogger TEST: customer register/login/restore/logout, address, create order; staff login/logout; Admin tạo staff.
- Chưa có UI quản trị đầy đủ cho tất cả domain; có thể kiểm tra các API bằng REST client trong giai đoạn này.

## 9. Tiêu chí dừng và nghiệm thu

Dừng ngay khi có lỗi permission/scope, sai số tiền, sai VAT/phí giao, phân bổ vượt tồn, cross-NPP data leak, ghi ngược KiotViet, duplicate ledger hoặc snapshot lộ thông tin xác thực.

Không merge `main`, không deploy production, không kết nối workbook production nếu chưa có phê duyệt riêng. Bộ 25 synthetic tests đã đạt trước đó không chạy lại; chỉ chạy các bước schema refresh, seed, bootstrap, domain/API runtime và audit nêu trên.
