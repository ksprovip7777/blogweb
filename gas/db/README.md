# MN_PPTANSAIGON – Backend 2 / GAS database platform

## Trạng thái hiện tại

- Backend 2 tại `gas/db/` là nền tảng phát triển duy nhất. Backend 1 tại `gas/src/` đã đóng băng, chỉ đọc để tham khảo nghiệp vụ; không import, gọi hàm hoặc dùng dữ liệu Backend 1 trong Backend 2.
- Schema hiện có **78 bảng nghiệp vụ**, 10 module schema và 220 quan hệ FK đã qua kiểm tra đăng ký schema tĩnh.
- API Gateway Backend 2 có 97 action POST trong allowlist: 5 action xác thực và 92 action nghiệp vụ/quản trị. Tất cả route nghiệp vụ đều phân giải session server-side và gọi domain service có kiểm tra quyền/phạm vi.
- Đã chạy kiểm tra cú pháp JavaScript tĩnh cho Gateway và các service; kiểm tra schema registry tĩnh đạt 78/78 bảng, 220 FK, không phát hiện lỗi schema.
- Bộ kiểm thử nghiệp vụ tổng hợp 25 ca trước đó đã đạt 25/25 và đã cleanup fixture. Không chạy lại bộ 25 ca này.
- Các kiểm tra mới ở đây là kiểm tra mã nguồn/mô phỏng JavaScript, **không phải Apps Script runtime, không phải browser E2E và không phải chứng nhận bảo mật**.
- Workbook TEST trước đó được tạo khi schema có 76 bảng. Hai bảng bổ sung hiện tại là `ShipmentEvents` và `LoyaltyPrograms`; cần chạy `mnPlanBusinessTables()` rồi `mnCreateBusinessTables()` trên đúng workbook TEST để tạo bổ sung 2 tab và xác minh header. Không chạy thao tác này trên production.
- Chưa deploy Web App Backend 2, chưa xác minh Cloudflare Worker/Blogger gọi Gateway mới, chưa kết nối production và chưa merge main.

Mục tiêu lưu trữ giai đoạn đầu là Google Sheets + GAS với một writer. Thiết kế repository adapter cho phép thay lớp Sheets bằng Supabase khi quy mô/nhu cầu giao dịch vượt giới hạn phù hợp.

## Kế hoạch kiểm thử

Thực hiện theo thứ tự tại [TEST Execution Plan](./TEST-EXECUTION-PLAN.md); riêng xác thực và bootstrap Admin xem [Authentication MVP Runbook](./services/AUTHENTICATION-MVP-RUNBOOK.md). Không chạy lại 25 synthetic tests đã đạt.

## Danh mục file

### Nền tảng
1. `00_Config.gs` – cấu hình nền tảng, ID workbook, tên tab hạ tầng.
2. `01_SchemaRegistry.gs` – registry schema, kiểm tra PK/UNIQUE/FK.
3. `02_Database.gs` – repository adapter cho Google Sheets, khóa ghi, journal, idempotency và audit.
4. `03_Migrations.gs` – migration hạ tầng và hỗ trợ migration cộng thêm.
5. `04_BusinessTables.gs` – lập kế hoạch, tạo tab, định dạng, bảo vệ và kiểm tra header.
6. `05_SchemaTests.gs` – kiểm thử schema, header, định dạng và workbook TEST.
7. `06_ApiGateway.gs` – `doGet/doPost`, health, route allowlist, session middleware và dispatcher Backend 2.

### Schema modules – 78 bảng
- `schema/00_Platform.gs` – 6 bảng: Users, Roles, Permissions, UserRoles, RolePermissions, SystemSettings.
- `schema/01_CRM.gs` – 5 bảng: khách hàng, liên hệ, địa chỉ, phân công Sales, hạng khách.
- `schema/02_Catalog.gs` – 7 bảng: danh mục, đơn vị, sản phẩm, bảng giá, VAT, phí giao.
- `schema/03_SalesOrders.gs` – 3 bảng: đơn nội bộ, dòng đơn, sự kiện đơn.
- `schema/04_KiotViet.gs` – 11 bảng: batch/file nguồn, đơn/dòng nguồn, version, mapping, liên kết CRM, review.
- `schema/05_Inventory.gs` – 9 bảng: hàng cam kết chờ về, phân bổ, kho, phiếu nhập, movement, giữ chỗ và yêu cầu điều chỉnh.
- `schema/06_Delivery.gs` – 6 bảng: phương tiện, chuyến, dòng chuyến, ShipmentEvents, bằng chứng giao, GPS.
- `schema/07_FinanceLoyalty.gs` – 10 bảng: phiếu thu, phân bổ thu, payment events, CustomerLedger, SupplierLedger, VAT, hóa đơn, điểm và đổi quà.
- `schema/08_Operations.gs` – 7 bảng: lịch làm, backlog, batch gửi đơn, audit, thông báo, tệp.
- `schema/09_Promotions.gs` – 14 bảng: thông báo nguồn, chiến dịch, cửa sổ, rules, benefits, audience, dispatch, delivery log, evaluations, claims, LoyaltyPrograms.

### Domain services
- `services/10_KiotVietImport.gs` – nhập khách KiotViet stage/audit/commit, hash, version, gợi ý liên kết CRM.
- `services/11_CRMService.gs` + `18_CRMAccessService.gs` – CRM, tạo/liệt kê/đặt địa chỉ mặc định theo phạm vi, phân công Sales và wrapper lấy actor từ principal.
- `services/12_DataIntegrityAudit.gs`, `13_RelationalIntegrityAudit.gs` – audit dữ liệu và quan hệ.
- `services/14_SyntheticBusinessFlowTests.gs`, `15_SyntheticBusinessFlowStages.gs` – bộ kiểm thử tổng hợp theo giai đoạn; không chạy lại 25 ca đã đạt nếu không có lý do mới.
- `services/16_AuthenticationService.gs` – đăng ký/đăng nhập CUSTOMER, STAFF/ADMIN, bootstrap Admin TEST một lần, Admin tạo tài khoản STAFF, PBKDF2, phiên 30 ngày, cập nhật hồ sơ/email và logout.
- `services/17_AuthorizationService.gs` – principal, RBAC default-deny, role assignment/revoke và record-scope.
- `services/19_AuthorizationSeed.gs` – seed idempotent 6 role, 77 permissions, 140 grants; không tự gán ADMIN. Bootstrap Admin đầu tiên chỉ chạy thủ công trong workbook TEST qua `mnAuthBootstrapFirstAdmin_()`.
- `services/20_CatalogPricingService.gs` – danh mục/sản phẩm, bảng giá, VAT, vùng và phí giao.
- `services/21_SalesOrderService.gs` – tạo đơn nháp idempotent, danh sách đơn theo phạm vi, snapshot giá/VAT/phí giao, xác nhận/hủy và event; xác nhận đơn tạo bút toán phải thu.
- `services/22_KiotVietOrderImport.gs` – nhập đơn/dòng KiotViet đúng mapping 39 cột A:AM; inbound-only, không tạo đơn nội bộ hay ghi ngược KiotViet.
- `services/23_InventoryService.gs` – nhập kho, tồn thực, phân bổ FIFO, inbound reservation, chuyển hàng chờ về thành hàng thực nhận, điều chỉnh tồn hai người duyệt.
- `services/24_DeliveryService.gs` – lập chuyến idempotent, kiểm tra tải trọng, xuất kho khi dispatch, kết quả giao, hàng trả kho, bằng chứng và GPS theo chuyến tài xế.
- `services/25_FinanceLoyaltyService.gs` – phiếu thu, phân bổ/đảo phân bổ, CustomerLedger, SupplierLedger thủ công, yêu cầu VAT, metadata hóa đơn điện tử, điểm loyalty và đổi quà.
- `services/26_KiotVietCustomerAccessService.gs` – wrapper phân quyền cho import/audit/commit khách KiotViet; actor lấy từ session.
- `services/27_PromotionService.gs` – quản lý thông báo nguồn, chiến dịch, rule/benefit, duyệt và đối soát thủ công; không tự suy diễn thể lệ.
- `services/28_SnapshotArchiveService.gs` – xuất JSON theo tuần/tháng/quý hoặc MASTER thành các phần nhỏ lên thư mục Drive riêng tư; tiếp tục theo batch và manifest.

## Quy tắc nghiệp vụ đã chốt

- Chỉ quản lý phạm vi `MN_PPTANSAIGON`; tài khoản KiotViet có NPP khác không được kéo vào dữ liệu của NPP này.
- KiotViet chỉ đồng bộ vào; tuyệt đối không ghi ngược.
- Bản ghi snapshot nguồn KiotViet bất biến theo version. Chỉ tạo version khi payload thay đổi; payload không đổi chỉ cập nhật metadata lần thấy gần nhất và sửa kiểu canonical khi cần.
- CRM không tự ghép khách trùng. Gợi ý match chỉ để người có quyền duyệt.
- Số điện thoại, MST, mã khách, SKU và định danh luôn là TEXT; giữ số 0 đầu.
- Cột Z `Điểm` trong file khách KiotViet là `kv_pay_points` – điểm loyalty nguồn khách dùng thanh toán; không phải tiền VND và không được tự đổi thành điểm loyalty nội bộ.
- `kv_line_total` giữ nguyên theo nguồn; không tự tính lại quantity × price để ghi đè.
- `CustomerLedger` (NPP ↔ khách cuối) và `SupplierLedger` (NPP ↔ công ty/NPP nguồn) tách biệt.
- Giá, VAT và phí giao phải được cấu hình bởi Admin; không hard-code thuế suất hoặc phí giao. `tax_rate` đang dùng đơn vị phần trăm (8 = 8%).
- Phí giao có thể phụ thuộc loại giao, vùng, khoảng cách và ngưỡng miễn phí. `surcharge_json` hiện chưa có cấu trúc nghiệp vụ đã chốt nên service từ chối rule có phụ phí để tránh tính thiếu.
- Đơn nội bộ lưu snapshot người nhận, giá, VAT và phí giao tại thời điểm đặt. Google Sheets không có ACID; service dùng lock, ID ổn định, event và retry để giảm rủi ro ghi dở dang.
- Hàng đặt/chờ về không phải tồn vật lý. Chỉ hàng được xác nhận thực nhận mới tạo stock movement; sau đó mới tự chuyển phần inbound phù hợp thành allocation/stock reservation.
- Xuất kho khi dispatch chuyến chỉ lấy lượng đã phân bổ; hàng giao thất bại chỉ nhập lại kho khi có số lượng trả về được xác nhận.
- Chương trình loyalty nội bộ tách khỏi chương trình điểm PLVT công ty. Chưa tự tính điểm công ty khi chưa có thể lệ xác thực.

## Đóng gói và phát hành bundle TEST\n\n- Mã nguồn chuẩn duy nhất: `gas/db/`. File `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs` là artifact sinh tự động, không chỉnh sửa bằng tay.\n- Script tạo bundle: `scripts/build_gas_bundle.py`; workflow: `.github/workflows/build-gas-bundle.yml`. Khi các file Backend 2 thay đổi trên nhánh `feature/blogger-cdn-assets`, GitHub Actions ghép bundle và kiểm tra cú pháp JavaScript cho từng file nguồn cùng bundle.\n- Chỉ nạp bundle sau khi workflow **Build Backend 2 GAS bundle** có kết quả SUCCESS. Không nạp đồng thời bundle và các file `.gs` modular.\n- Backend 1 `gas/src/` luôn bị loại trừ.\n\n## Khởi tạo và cập nhật workbook TEST

1. Tạo hoặc chọn workbook TEST riêng; đặt Script Property `MN_DB_SPREADSHEET_ID` trỏ tới workbook đó; đặt `MN_AUTH_PASSWORD_PEPPER_V1` bằng secret ngẫu nhiên riêng trong Script Properties.
2. Apps Script project Backend 2 chỉ nạp một file `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs` mới nhất. Bundle được tạo tự động từ toàn bộ mã `.gs` trong `gas/db/` và `gas/MN_PPTANSAIGON_TEST_RUNNERS.gs`; tuyệt đối không nạp riêng các file modular cùng lúc và không đưa `gas/src/` vào bundle.
3. Tạo thư mục Google Drive snapshot riêng tư, không chia sẻ trực tiếp; đặt Script Property `MN_SNAPSHOT_FOLDER_ID` bằng ID thư mục.
4. Chạy `mnRunMigrations()` để tạo 4 tab hạ tầng.
5. Chạy `mnRegisterAllSchemas()`; kết quả mong đợi hiện tại là 78 bảng, 220 FK.
6. Chạy `mnPlanBusinessTables()` để xem tab cần tạo và tab header lệch.
7. Trên workbook TEST, chạy `mnCreateBusinessTables()`. Workbook cũ 76 bảng sẽ được bổ sung hai tab mới nếu không có mismatch: `ShipmentEvents`, `LoyaltyPrograms`.
8. Chạy `mnValidateBusinessTableHeaders()`, `mnValidateBusinessTablePresentation()`, `mnRunSchemaStaticTests()`.
9. Chỉ sau khi các kiểm tra trên đạt mới chạy các kiểm thử nghiệp vụ mới trong workbook TEST.

Không chạy `setupDatabase()` từ mã thử nghiệm cũ. Không cài đồng thời bộ `00_Core.gs` cũ với bộ modular này.

## Tình trạng triển khai và giới hạn còn lại

### Đã có mã nguồn và kiểm tra tĩnh
- API Gateway độc lập Backend 2 với 97 action; tất cả business action cần session và service permission/scope. Auth `mnAuthMe` hỗ trợ cả CUSTOMER và STAFF/ADMIN.
- CRM wrapper, customer profile/address APIs, customer import wrappers, import đơn KiotViet, Catalog/Pricing/VAT/Delivery Fee, Sales Orders, Inventory, Delivery, Finance/Loyalty, Promotion governance và snapshot archive.
- Kiểm tra cú pháp cho Gateway và service files: đạt; không trùng tên hàm cấp cao trong các service đã kiểm tra.
- Schema registry static: 78/78 bảng, 220 FK; schema static tests 0 lỗi.
- Bộ synthetic business flow cũ: 25/25 ca đạt và đã cleanup; không chạy lại bộ này.

### Chưa nghiệm thu runtime hoặc còn thiếu
- Chưa chạy source mới nhất trong Apps Script runtime. Cần cập nhật hai tab `ShipmentEvents` và `LoyaltyPrograms` vào workbook TEST cũ 76 bảng trước khi chạy runtime.
- Chưa deploy Web App TEST mới, chưa xác minh Cloudflare CORS/preflight/upstream và chưa kiểm thử Blogger E2E. Gateway không tự xử lý CORS; proxy cần xử lý OPTIONS.
- Chưa có giao diện quản trị đầy đủ cho user/role, catalog, bảng giá, VAT, phí giao, kho, điều phối, kế toán và promotions.
- CRM aggregate còn nhiều bước ghi; chưa có ACID/compensation đầy đủ.
- Không có rate limit/lockout đăng nhập, OTP, password reset hoặc UI quản lý thiết bị; localStorage session có rủi ro XSS cần hardening.
- Khoảng cách giao chưa nối với route provider đáng tin cậy; không nhận distance do trình duyệt tự khai báo trong tạo đơn.
- Không tính `surcharge_json`; rule có phụ phí bị từ chối. Đã có đảo phân bổ phiếu thu và đảo phải thu đơn khi hủy; chưa có refund/chargeback với nhà cung cấp thanh toán bên ngoài.
- SupplierLedger có service posting/reversal/read thủ công, chưa tự động đối soát từ KiotViet; không tự tạo bút toán NPP ↔ công ty từ dữ liệu đơn nguồn.
- Đổi quà loyalty chỉ cho phép quà không quản lý tồn hữu hạn; quà có stock hữu hạn bị chặn cho đến khi có quy trình giữ chỗ kho quà.
- Promotions chỉ có quản trị nguồn/campaign/rule và đối soát do người duyệt; chưa tự động tính eligibility, dispatch Zalo/SMS/email hoặc quản lý claim end-to-end.
- Snapshot/archive source đã có: xuất từng bảng theo tuần/tháng/quý/MASTER, phân trang 2.000 dòng, tối đa 3 trang mỗi lần gọi, ghi metadata vào Files và tạo manifest. Chưa chạy Drive/GAS runtime, chưa có restore và không phải snapshot ACID.
- Chưa có kiểm thử tải, đồng thời, proxy/browser, bảo mật chuyên sâu hoặc đối soát thực tế với dữ liệu production.

Chi tiết request/response envelope, session tách CUSTOMER/STAFF, quy tắc retry/idempotency và ranh giới Cloudflare/GAS được ghi tại [API Integration Contract](./API-INTEGRATION-CONTRACT.md). Giao diện Blogger Backend 2 và cách cấu hình Worker TEST được hướng dẫn tại [Blogger Portal TEST Runbook](./BLOGGER-PORTAL-TEST-RUNBOOK.md). Mã Worker và cấu hình Cloudflare được hướng dẫn tại [Backend 2 TEST Worker](../../workers/README-BACKEND2-TEST.md).\n\n## API Gateway và bảo mật

- Health: GET `?action=health`, không trả dữ liệu nhạy cảm.
- Business: POST action allowlist; xác thực session server-side, lấy actor từ principal, kiểm tra permission và record-scope trong service.
- Không tin `userId`, `actorId`, `role`, `isAdmin`, owner hoặc giá/phí do client tự gửi.
- Không log request body, password, session token, pepper hoặc thông tin thanh toán.
- Workbook chỉ Admin truy cập trực tiếp; không chia sẻ workbook DB cho Sales, kho, tài xế, kế toán hoặc khách hàng.
- Không có quyền/route ghi ngược KiotViet.
- Không merge main, không deploy production và không sửa Backend 1 nếu chưa có phê duyệt riêng.

## Trình tự kiểm thử runtime tiếp theo

1. Tải `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs` sau khi GitHub Actions tạo bundle thành công; nạp file duy nhất này vào Apps Script TEST độc lập, không nạp `gas/src/` hoặc các file modular riêng lẻ.
2. Trỏ `MN_DB_SPREADSHEET_ID` vào workbook TEST; xác minh 78 tab và 220 FK.
3. Chạy seed role/permission trong TEST; gán ADMIN rõ ràng bằng quy trình được kiểm soát, không tự gán tài khoản đầu tiên.
4. Kiểm thử register/login/session restore/logout CUSTOMER và STAFF.
5. Kiểm thử permission + record scope: khách A/B, Sales được/không được phân công, tài xế đúng/sai chuyến, Accountant và Warehouse.
6. Kiểm thử catalog/price/VAT/delivery fee, tạo đơn, xác nhận đơn, inbound, nhận kho, allocation, shipment dispatch, giao thất bại/trả kho, phiếu thu/phân bổ, VAT và promotion review.
7. Kiểm thử replay idempotency, lỗi giữa chừng, phục hồi, concurrent allocation/dispatch, nhật ký và đối soát.
8. Chỉ kết nối Cloudflare/Blogger TEST sau khi request/response contract đã xác minh. Production rollout và merge main là quyết định riêng.


## Hai Blogger tách biệt

- [Kiến trúc Blogger Khách hàng và Blogger Nội bộ](BLOGGER-TWO-PORTAL-ARCHITECTURE.md)
- Theme khách hàng: `../../theme-customer.xml`
- Theme nội bộ: `../../theme-internal.xml`
