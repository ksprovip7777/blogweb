# MN_PPTANSAIGON – GAS database platform

## Trạng thái
Đã khai báo 77/77 schema nghiệp vụ trên nhánh phát triển; chưa phải bản production và chưa chạy kiểm thử runtime trên Apps Script.
Mục tiêu: Google Sheets adapter hiện tại, có thể thay bằng Supabase adapter sau này.

## Thứ tự file GAS
1. `00_Config.gs`
2. `01_SchemaRegistry.gs`
3. `02_Database.gs`
4. `03_Migrations.gs`
5. `schema/00_Platform.gs` – Users, Roles, Permissions, UserRoles, RolePermissions, SystemSettings
6. `schema/01_CRM.gs` – Customers, CustomerContacts, CustomerAddresses, SalesAssignments, CustomerTierRules
7. `schema/02_Catalog.gs` – Categories, Units, Products, PriceLists, PriceListItems, TaxRules, DeliveryFeeRules
8. `schema/03_SalesOrders.gs` – SalesOrders, SalesOrderItems, SalesOrderEvents
9. `schema/04_KiotViet.gs` – 11 bảng nhập nguồn, versioning, mapping, duyệt ghi chú và đối chiếu khách hàng
10. `schema/05_Inventory.gs` – 8 bảng hàng chờ về, nhập kho, tồn thực và phân bổ
11. `schema/06_Delivery.gs` – 5 bảng phương tiện, chuyến giao, bằng chứng và GPS
12. `schema/07_FinanceLoyalty.gs` – 10 bảng thu tiền, công nợ, VAT và loyalty
13. `schema/08_Operations.gs` – 7 bảng KPI, audit, thông báo và tệp
14. `schema/09_Promotions.gs` – 14 bảng thông báo, campaign, quy tắc ưu đãi, gửi tin và đối soát
15. `schema/99_Bootstrap.gs` – đăng ký schema theo thứ tự tường minh
16. `04_BusinessTables.gs` – lập kế hoạch, tạo tab nghiệp vụ từ schema và kiểm tra header
17. `05_SchemaTests.gs` – kiểm thử static, header, kiểu dữ liệu, dropdown và nghiệm thu workbook riêng
18. `services/10_KiotVietImport.gs` – staging, lọc chi nhánh, chuẩn hóa, hash, version khách nguồn và duyệt liên kết CRM
19. `services/11_CRMService.gs` – tạo hồ sơ CRM, quản lý contact/địa chỉ và lịch sử Sales owner
20. `services/16_AuthenticationService.gs` – đăng ký/đăng nhập khách hàng, đăng nhập STAFF/ADMIN có role hoạt động, PBKDF2, phiên 30 ngày
21. `services/17_AuthorizationService.gs` – phân giải principal từ session, RBAC mặc định từ chối và kiểm tra phạm vi CRM/đơn hàng/chuyến giao
22. `services/18_CRMAccessService.gs` – wrapper CRM lấy actor từ principal, kiểm tra quyền tạo khách và phân công đúng nhân viên Sales
23. `services/19_AuthorizationSeed.gs` – seed idempotent 6 role, permission catalogue và role-permission baseline; không tự gán user vào role
24. `services/20_CatalogPricingService.gs` – danh mục, sản phẩm, bảng giá theo nhóm khách/số lượng/thời hạn, VAT và phí giao có snapshot báo giá
25. `services/21_SalesOrderService.gs` – tạo đơn nháp idempotent, snapshot giá/VAT/phí giao, xác nhận/hủy có kiểm tra giữ chỗ và lịch sử sự kiện
26. `services/22_KiotVietOrderImport.gs` – import XLSX chi tiết đơn KiotViet 39 cột A:AM, stage/audit/commit, version hóa đơn nguồn và dòng hàng; chỉ lưu kho nguồn, không tạo đơn bán nội bộ
27. `services/23_InventoryService.gs` – kho, phiếu nhập, tồn vật lý, giữ chỗ, hàng chờ về, tự chuyển thành phân bổ khi nhận hàng và điều chỉnh tồn hai người duyệt
28. Các file service nghiệp vụ còn lại (Delivery, Finance, Loyalty...)

Apps Script gom các file .gs vào cùng project; thứ tự file không phải thứ tự thực thi. Các hàm và const cấp cao phải có tên duy nhất.

## Khởi tạo hiện tại
1. Tạo Google Sheets mới `MN_PPTANSAIGON_DB`.
2. Mở Extensions → Apps Script.
3. Thêm bốn file nền tảng ở thư mục này.
4. Thêm lần lượt các file trong `schema/` theo danh sách phía trên (bao gồm `09_Promotions.gs`); Apps Script cho phép đặt tên file khác nhau nhưng phải giữ nguyên nội dung.
5. Chạy `mnRunMigrations()` một lần và cấp quyền.
6. Kiểm tra 4 tab hạ tầng bắt đầu bằng dấu gạch dưới đã được tạo/ẩn.
7. Chạy `mnPlanBusinessTables()` để xem trước tab cần tạo và tab có header không khớp.
8. Chỉ trên workbook thử nghiệm riêng: chạy `mnCreateBusinessTables()` để tạo 76 tab và header; sau đó chạy `mnValidateBusinessTableHeaders()` để nghiệm thu. Không chạy trên workbook production.

Chưa chạy `setupDatabase()` từ đoạn mã thử nghiệm cũ. Không cài đồng thời bộ `00_Core.gs` cũ và bộ modular này vì trùng hàm/const và khác kiến trúc.

## Quy tắc kiến trúc
- Không viết nghiệp vụ gọi SpreadsheetApp trực tiếp; dùng repository adapter `MN_DB`.
- Mỗi module tự đăng ký schema bằng `MN_SCHEMA.registerModule(moduleCode, version, definitions)`. `mnRegisterAllSchemas()` gọi `MN_SCHEMA.validateAll()` để rà PK, cột, UNIQUE, uniqueActive và toàn bộ FK sau khi đăng ký đủ module.
- Mọi thay đổi cấu trúc đã triển khai phải có migration mới.
- Migration mặc định chỉ được bổ sung cột/tab; không tự xóa, đổi tên hoặc đổi thứ tự cột.
- ID không dùng số dòng.
- Tiền VND là số nguyên; mã, SKU, barcode, điện thoại luôn là TEXT.
- FK, unique và quy tắc cross-row phải được xác minh ở GAS.
- Các thao tác ghi đồng thời phải giữ LockService.
- Event, audit, ledger và snapshot lịch sử là append-only; sửa sai bằng reversal/adjustment.
- KiotViet chỉ đồng bộ một chiều vào hệ thống.
- Google Sheets không có transaction thực. Journal hỗ trợ phát hiện/đối soát thao tác dở dang, không được quảng cáo như transaction ACID.

## Những việc chưa được bật
- Đã khai báo đủ 76/76 schema nghiệp vụ trong các module hiện tại. Đây mới là định nghĩa cấu trúc; chưa tạo workbook thử nghiệm và chưa chạy kiểm thử runtime trên Apps Script.
- Bộ tạo 76 tab, kiểm tra header/định dạng/dropdown và bộ test static đã có mã; chưa chạy runtime. Chỉ chạy nghiệm thu trong workbook TEST riêng.
- Có service import danh sách khách KiotViet theo staging, scope, chuẩn hóa, hash, version và duyệt liên kết CRM. Đã có entry point đọc XLSX qua Drive API v3, chuyển đổi bản tạm và đưa khách vào staging; importer đơn hàng/dòng hàng còn phải hoàn thiện.
- Có service CRM cơ bản và wrapper truy cập yêu cầu principal/quyền; wrapper loại bỏ user_id/salesUserId do client truyền vào và xác minh Sales đích có role SALES hoạt động. CRM aggregate vẫn ghi nhiều bước, chưa có transaction/compensation hoàn chỉnh, chưa có giao diện quản trị và chưa kiểm thử runtime.
- Xác thực Backend 2 có đăng ký/đăng nhập khách hàng, đăng nhập STAFF/ADMIN yêu cầu role đang hoạt động, và service RBAC/record-scope nền tảng. Đã có hàm seed idempotent role/permission baseline và helper gán/thu hồi role; phải chạy seed trong workbook TEST trước khi mở đăng ký khách hàng. Đăng ký tự gán role CUSTOMER tối thiểu; không tự gán ADMIN. Nhân viên cần được Admin gán role rõ ràng. Chưa có giao diện quản trị nhân viên, rate limit/khóa đăng nhập, OTP/khôi phục mật khẩu hoặc kiểm thử runtime GAS/proxy. Chưa bật route nghiệp vụ được bảo vệ.
- Đã có Inventory service ở mức domain: quản lý kho, phiếu nhập stage idempotent, chỉ cộng tồn theo số thực nhận trừ hỏng/từ chối, StockMovements append-only, tính tồn khả dụng sau giữ chỗ, phân bổ FIFO theo phiếu nhập, tạo cam kết hàng chờ về từ dòng KV và tự chuyển thành Allocation/StockReservation khi nhận hàng. Giải phóng inbound/stock trước khi hủy đơn. Điều chỉnh tồn có request/approval hai người, không cho giảm dưới lượng đã giữ. Chưa có API routes, giao diện, luồng xuất kho theo shipment và kiểm thử GAS runtime.
- Đã có importer đơn nguồn KiotViet: mapping cố định đúng 39 header A:AM đã xác minh; lọc chủ sở hữu theo `Chi nhánh xử lý = MN_PPTANSAIGON`; lưu riêng nguồn, giữ raw, fingerprint dòng có kiểm soát, chống nhập trùng, chỉ tạo version khi payload thay đổi, ghi review cho ghi chú; staging/audit/commit tách biệt và hỗ trợ retry. Không tự tạo Customer CRM, SalesOrders nội bộ, thanh toán hoặc công nợ. Dòng bị xóa/đổi định danh mơ hồ bị chặn để đối soát, không âm thầm xóa.
- Đã có service Orders ở mức domain: tạo đơn nháp từ hồ sơ khách/địa chỉ hợp lệ, tính lại giá/VAT/phí giao phía server, snapshot dòng hàng và quy tắc áp dụng, xác nhận/hủy theo trạng thái, lưu SalesOrderEvents; tạo đơn yêu cầu idempotency_key và có cơ chế retry phục hồi các dòng thiếu. Chưa có chỉnh sửa dòng đơn nháp, chiết khấu, API routes, kiểm thử GAS runtime. Hủy đơn bị chặn nếu đã có inbound/stock reservation, allocation hoặc shipment; cần Inventory/Delivery Service xử lý giải phóng/đảo trước.
- Đã có service Catalog/Pricing/VAT/Delivery Fee ở mức domain: tạo/cập nhật danh mục/sản phẩm, tạo bảng giá và bậc giá không chồng lấn, chọn giá theo nhóm khách/ưu tiên/thời hạn/số lượng, chọn VAT theo độ đặc hiệu sản phẩm/nhóm khách và ưu tiên, tính phí giao theo loại/zone/khoảng cách/ngưỡng miễn phí. Chưa có API route nghiệp vụ, giao diện quản trị hoặc kiểm thử GAS runtime. `tax_rate` hiện được triển khai theo đơn vị phần trăm (8 = 8%), cần Admin xác nhận chính sách nhập liệu trước khi seed rule thật. Nhóm khách và vùng giao được suy ra từ hồ sơ CRM/địa chỉ; vùng giao dùng `SystemSettings.DELIVERY_ZONE_MAP`, không nhận `zone_code` từ client. Khoảng cách phải do backend tính tuyến cung cấp. `surcharge_json` chưa được tính; quy tắc có phụ phí bị từ chối để tránh tính thiếu.
- Đã có service import danh sách khách KiotViet: staging → lọc Chi nhánh tạo → chuẩn hóa 35 cột → SHA-256 → version khi thay đổi → gợi ý/liên kết CRM chờ duyệt. Parser XLSX trực tiếp, import đơn/hàng và kiểm thử file thực tế còn ở bước tiếp.
- Schema tồn kho/giữ chỗ/phân bổ đã khai báo; logic khóa đồng thời, tính tồn khả dụng và ghi movement vẫn chưa được triển khai.
- Schema giao hàng đã khai báo; logic điều phối chuyến, giới hạn tải trọng thực tế, bằng chứng giao và chính sách lưu GPS chưa được triển khai.
- Công nợ, VAT, loyalty, KPI và hệ thống.
- Kiểm thử đồng thời, khôi phục và kiểm thử dữ liệu thật.

## Bảo mật
Workbook DB chỉ Admin được truy cập trực tiếp. Không chia sẻ workbook cho Sales, kế toán, kho, tài xế hoặc khách hàng. Frontend phải gọi GAS endpoint có xác thực và kiểm tra quyền server-side. Không lưu mật khẩu rõ, token hoặc secret trong Sheets. Script Properties chỉ dùng cho cấu hình bí mật phù hợp; không phải kho bí mật chuyên dụng cho mọi loại dữ liệu.


## Phân hệ khuyến mãi PLVT/Lotus Glass

- Nhận thông báo gốc vào `PromotionNotices`, lưu file và checksum; bản điều chỉnh tạo version mới.
- Tách mỗi chương trình và các khoảng đặt hàng/thanh toán/giao/live thành bản ghi riêng.
- Mỗi rule phải có nguồn điều khoản, mức độ xác minh, nhóm SKU, đối tượng, lợi ích và chính sách cộng dồn.
- Không kích hoạt tự động khi thể lệ thiếu, mâu thuẫn hoặc chỉ dẫn chiếu tài liệu chưa nhận.
- Dùng `PromotionDispatches` và `PromotionDeliveryLogs` để lập lịch gửi, theo dõi theo từng khách và từng kênh; nếu chưa tích hợp API, Sales gửi thủ công và xác nhận log.
- Dùng `PromotionOrderEvaluations` để đối soát đơn nội bộ/đơn KiotViet; `PromotionClaims` để theo dõi quà/voucher đã cấp và đã thực hiện.
- Tách chương trình tích lũy PLVT khỏi loyalty nội bộ NPP. Không suy diễn công thức điểm công ty khi chưa có thể lệ.
- Thời điểm gửi gợi ý: ngay khi chương trình được Admin duyệt; nhắc trước hạn đặt, hạn thanh toán, hạn giao; gửi theo nhóm khách phù hợp. Lịch nhắc cần cấu hình và giới hạn tần suất để tránh spam.


## API Gateway độc lập – Backend 2

- Entry point riêng: `06_ApiGateway.gs` trong thư mục `gas/db/`; đây là nơi định nghĩa `doGet(e)` và `doPost(e)` cho một Apps Script Web App độc lập.
- Route registry hiện chỉ bật bốn action khách hàng: `mnAuthRegister`, `mnAuthLogin`, `mnAuthMe`, `mnAuthLogout`. GET `?action=health` trả trạng thái dịch vụ không chứa dữ liệu nhạy cảm.
- Gateway từ chối JSON sai, body rỗng/quá giới hạn và action không được đăng ký; phản hồi JSON có `requestId`. Không ghi request body vào log.
- Gateway gọi trực tiếp `mnAuthDispatch_()` trong Backend 2. Không gọi, import hoặc phụ thuộc `gas/src/`.
- Đã có primitive RBAC/record-scope trong `services/17_AuthorizationService.gs`, nhưng chưa có seed role/permission, chưa có route nghiệp vụ gọi middleware và chưa phải RBAC đã nghiệm thu. Chưa bật các route CRM, đơn hàng, kho, tài chính hoặc route quản trị.
- Apps Script project triển khai Backend 2 phải chứa toàn bộ file nền tảng, schema, service và `06_ApiGateway.gs`; không đưa bất kỳ file nào từ `gas/src/` vào project đó. Đặt Script Property `MN_DB_SPREADSHEET_ID` trỏ tới workbook TEST.
- Nếu cần kết nối Blogger qua Cloudflare Worker, Worker phải xử lý CORS/preflight và chỉ forward tới URL Web App TEST của Backend 2. Không dựa vào URL fallback cũ để kết luận API đã tương thích.

### Trình tự kiểm thử độc lập
1. Tạo một Apps Script project TEST mới, chỉ nạp mã từ `gas/db/` (bao gồm schema và services); tuyệt đối không nạp `gas/src/`.
2. Cấu hình `MN_DB_SPREADSHEET_ID` tới workbook TEST đã nghiệm thu.
3. Chạy đăng ký schema/migrations và kiểm tra header trước khi bật Web App.
4. Deploy Web App chỉ trong môi trường TEST; xác nhận GET health.
5. Gọi lần lượt đăng ký, khôi phục phiên, đăng xuất, đăng nhập; thử JSON lỗi, action lạ, số điện thoại trùng và mật khẩu sai.
6. Kiểm tra requestId, không có password/session token trong log, và dữ liệu chỉ ghi vào workbook TEST.
7. Chỉ kết nối Blogger/Cloudflare sau khi hợp đồng request/response được kiểm tra end-to-end. Không deploy production hoặc merge main trong bước này.
