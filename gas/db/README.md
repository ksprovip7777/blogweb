# MN_PPTANSAIGON – GAS database platform

## Trạng thái
Nền tảng kiến trúc ban đầu, chưa phải bản production và chưa bao gồm toàn bộ 62 schema nghiệp vụ.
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
11. `schema/99_Bootstrap.gs` – đăng ký schema theo thứ tự tường minh
12. Các file schema module còn lại theo Data Dictionary
6. Các file service nghiệp vụ (CRM, Catalog, Orders, KiotViet, Inventory, Delivery, Finance, Loyalty...)

Apps Script gom các file .gs vào cùng project; thứ tự file không phải thứ tự thực thi. Các hàm và const cấp cao phải có tên duy nhất.

## Khởi tạo hiện tại
1. Tạo Google Sheets mới `MN_PPTANSAIGON_DB`.
2. Mở Extensions → Apps Script.
3. Thêm bốn file nền tảng ở thư mục này.
4. Thêm lần lượt các file trong `schema/` theo danh sách phía trên; Apps Script cho phép đặt tên file khác nhau nhưng phải giữ nguyên nội dung.
5. Chạy `mnRunMigrations()` một lần và cấp quyền.
6. Kiểm tra 4 tab hạ tầng bắt đầu bằng dấu gạch dưới đã được tạo/ẩn.
7. Chưa chạy `mnCreateBusinessTables()` vì hàm tạo header cho 62 bảng chưa được xây dựng/duyệt.

Chưa chạy `setupDatabase()` từ đoạn mã thử nghiệm cũ. Không cài đồng thời bộ `00_Core.gs` cũ và bộ modular này vì trùng hàm/const và khác kiến trúc.

## Quy tắc kiến trúc
- Không viết nghiệp vụ gọi SpreadsheetApp trực tiếp; dùng repository adapter `MN_DB`.
- Mỗi module tự đăng ký schema bằng `MN_SCHEMA.registerModule(moduleCode, version, definitions)`.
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
- Các schema module đã khai báo hiện tại: 45/62 bảng; 17 bảng còn lại chưa được định nghĩa.
- Hàm tạo tab nghiệp vụ từ schema và quy trình seed dữ liệu chuẩn.
- Đăng nhập an toàn, OTP, phân quyền server-side.
- Nghiệp vụ tính giá/VAT/phí giao.
- Bộ schema KiotViet đã khai báo; nhưng dịch vụ import, kiểm tra hash và xử lý batch chưa được viết.
- Schema tồn kho/giữ chỗ/phân bổ đã khai báo; logic khóa đồng thời, tính tồn khả dụng và ghi movement vẫn chưa được triển khai.
- Schema giao hàng đã khai báo; logic điều phối chuyến, giới hạn tải trọng thực tế, bằng chứng giao và chính sách lưu GPS chưa được triển khai.
- Công nợ, VAT, loyalty, KPI và hệ thống.
- Kiểm thử đồng thời, khôi phục và kiểm thử dữ liệu thật.

## Bảo mật
Workbook DB chỉ Admin được truy cập trực tiếp. Không chia sẻ workbook cho Sales, kế toán, kho, tài xế hoặc khách hàng. Frontend phải gọi GAS endpoint có xác thực và kiểm tra quyền server-side. Không lưu mật khẩu rõ, token hoặc secret trong Sheets. Script Properties chỉ dùng cho cấu hình bí mật phù hợp; không phải kho bí mật chuyên dụng cho mọi loại dữ liệu.
