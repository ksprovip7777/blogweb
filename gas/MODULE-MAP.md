# BẢN ĐỒ BACKEND GAS – TÌM ĐÚNG FILE, ĐÚNG CHỨC NĂNG

Tài liệu này giống như mục lục của một cuốn sổ lớn. Khi muốn tìm một chức năng, hãy tra bảng dưới đây trước, sau đó mở file tương ứng trong [gas/src](./src).

> **Quyết định kiến trúc cập nhật 03/12/2026:** Tài liệu này chỉ mô tả **Backend 1 — mã legacy trong `gas/src/` — để tra cứu/tham khảo lịch sử**. Backend 1 được đóng băng: không sửa, không bổ sung tính năng, không tích hợp vào luồng chạy của Backend 2. Nền tảng phát triển chính thức là **Backend 2 trong `gas/db/`** (schema registry, 76 bảng và các service `MN_*`). Mọi chức năng cần kế thừa từ Backend 1 phải được thiết kế và triển khai lại theo mô hình dữ liệu, API và domain service của Backend 2. Xem [Architecture & Gap Register](./ARCHITECTURE-UNIFICATION-AND-GAP-REGISTER.md) và [RBAC Authorization Matrix](./db/AUTHORIZATION-MATRIX-MN-PPTANSAIGON.md).

## 1. Tổng quan nhanh

Bộ backend được chia thành 13 file. Mỗi file có ghi chú tiếng Việt ngay đầu file.

| Số | Tên file | Có thể hiểu là |
|---:|---|---|
| 00 | `00_Config.gs` | Bảng cài đặt và quy ước dữ liệu |
| 01 | `01_Core.gs` | Hộp công cụ dùng chung |
| 02 | `02_Security.gs` | Kiểm tra và bảo vệ |
| 03 | `03_Database.gs` | Bộ phận lưu trữ dữ liệu |
| 04 | `04_ApiGateway.gs` | Quầy tiếp nhận yêu cầu website |
| 05 | `05_Orders.gs` | Xử lý đơn hàng |
| 06 | `06_Payments.gs` | Xử lý thanh toán |
| 07 | `07_Handover.gs` | Bàn giao và đối soát |
| 08 | `08_VAT.gs` | Hồ sơ và yêu cầu VAT |
| 09 | `09_Import.gs` | Nhập dữ liệu và hàng đợi |
| 10 | `10_Snapshots.gs` | Bản dữ liệu nhanh theo kỳ |
| 11 | `11_Maintenance.gs` | Bảo trì và sao lưu |
| 12 | `12_Application.gs` | Khởi động và điều phối |

## 2. Muốn sửa chức năng nào thì tìm ở đâu?

| Bạn muốn tìm... | Mở file này | Lưu ý trước khi sửa |
|---|---|---|
| Tên sheet, tên cột, giới hạn dữ liệu | `00_Config.gs` | Đổi tên có thể làm mất kết nối với dữ liệu hiện tại. |
| Chuẩn hóa mã đơn, tiền, ngày giờ | `01_Core.gs` | Một thay đổi nhỏ có thể ảnh hưởng nhiều chức năng. |
| Kiểm tra dữ liệu/action | `02_Security.gs` và `04_ApiGateway.gs` | Không bỏ qua xác thực hoặc kiểm tra quyền. |
| Đọc/ghi Google Sheets | `03_Database.gs` | Phải giữ đúng cấu trúc bảng hiện hành. |
| Nhận yêu cầu từ website | `04_ApiGateway.gs` | Phải giữ tương thích với frontend Blogger. |
| Đơn hàng và bảng tổng quan | `05_Orders.gs` | Kiểm tra số dư và trạng thái sau khi thay đổi. |
| Thanh toán một hoặc nhiều đơn | `06_Payments.gs` và một phần `05_Orders.gs` | Đây là nhóm chức năng nhạy cảm về tiền. |
| Phiếu bàn giao công nợ | `07_Handover.gs` | Cần đối chiếu mã phiếu và tổng tiền. |
| Yêu cầu hóa đơn VAT | `08_VAT.gs` | Cần thử các trạng thái của quy trình kế toán. |
| Nhập Excel, upload, xử lý theo lô | `09_Import.gs` | Cần thử chống nhập trùng và khôi phục khi gián đoạn. |
| Dữ liệu snapshot tuần/tháng/quý | `10_Snapshots.gs` | Kiểm tra website có đang đọc đúng đường dẫn và kỳ dữ liệu. |
| Sửa dữ liệu cũ, kiểm tra hệ thống, backup | `11_Maintenance.gs` | Không chạy thử trên dữ liệu thật. |
| Khởi tạo hoặc cài đặt hệ thống | `12_Application.gs` | Cẩn thận với trigger và thao tác thiết lập lặp. |

## 3. Các hàm quan trọng – giải thích bằng ngôn ngữ thông thường

Tên hàm là tên kỹ thuật trong mã nguồn. Người không lập trình chỉ cần nhận biết tên và ý nghĩa, không cần tự gọi hoặc chạy chúng.

### Cửa tiếp nhận website – `04_ApiGateway.gs`

| Tên hàm | Ý nghĩa |
|---|---|
| `doGet` | Tiếp nhận yêu cầu đọc dữ liệu từ website. |
| `doPost` | Tiếp nhận yêu cầu ghi/cập nhật dữ liệu từ website. |
| `dispatchPostAction_` | Chọn đúng chức năng để xử lý dựa trên yêu cầu website gửi lên. |
| `validateActionPayload_` | Kiểm tra dữ liệu yêu cầu có đúng định dạng cần thiết không. |
| `jsonResponse_`, `jsonpOrJsonResponse_` | Đóng gói kết quả trả về cho website. |

**Lưu ý:** Đây là hợp đồng kết nối giữa website và GAS. Đổi tên thao tác hoặc định dạng dữ liệu có thể khiến website không dùng được backend.

### Nhập dữ liệu – `09_Import.gs`

| Tên hàm | Ý nghĩa |
|---|---|
| `installImportQueueTrigger_` | Cài lịch tự động xử lý hàng đợi nhập dữ liệu. |
| `enqueueImportChunk_` | Đưa một phần dữ liệu vào hàng đợi. |
| `retryImportBatch_` | Yêu cầu thử xử lý lại một lô bị lỗi. |
| `getImportBatchStatus_` | Xem tình trạng một lô nhập. |
| `processImportQueue` | Lấy công việc trong hàng đợi để xử lý. |
| `importKiotVietOrders_` | Nhập/cập nhật đơn hàng từ dữ liệu KiotViet. |
| `processIdempotentUploadRequest_` | Kiểm soát yêu cầu tải tệp để tránh xử lý lặp. |
| `uploadEvidence_` | Tải tệp minh chứng lên nơi lưu trữ. |

**Lưu ý:** Không chạy lại lô nhập thật chỉ vì không thấy kết quả ngay. Hãy kiểm tra trạng thái lô và nhật ký trước.

### Đơn hàng và thanh toán – `05_Orders.gs`, `06_Payments.gs`

| Tên hàm | File | Ý nghĩa |
|---|---|---|
| `saveDeliveryAndPayment_` | Orders | Lưu thông tin giao hàng và phần thanh toán liên quan. |
| `getDashboardData_`, `buildDashboardData_` | Orders | Lấy và tổng hợp dữ liệu cho màn hình tổng quan. |
| `getOrderDetail_` | Orders | Lấy thông tin chi tiết một đơn. |
| `applyMultiOrderPayment_` | Payments | Phân bổ một khoản thanh toán cho nhiều đơn. |
| `getPaidAmount_` | Payments | Tính/tìm tổng số tiền đã thanh toán của đơn. |

**Lưu ý quan trọng:** `saveDeliveryAndPayment_` đang kết hợp thao tác giao hàng và thanh toán. Chưa tách nhỏ hàm này trong đợt đầu để tránh làm thay đổi quy tắc nghiệp vụ.

### VAT – `08_VAT.gs`

| Tên hàm | Ý nghĩa |
|---|---|
| `saveTaxProfile_` | Lưu thông tin hồ sơ thuế/pháp nhân. |
| `createVatRequest_` | Tạo yêu cầu hóa đơn VAT. |
| `accountantUpdateVat_` | Cập nhật xử lý từ phía kế toán. |
| `clearNeedRecheck_` | Xóa trạng thái cần kiểm tra lại khi đủ điều kiện. |

### Bàn giao – `07_Handover.gs`

| Tên hàm | Ý nghĩa |
|---|---|
| `importHandoverDebtSlips_` | Nhập phiếu bàn giao công nợ. |
| `reconcileHandoverSlip_` | Đối chiếu phiếu bàn giao với dữ liệu hiện có. |

### Snapshot – `10_Snapshots.gs`

| Tên hàm | Ý nghĩa |
|---|---|
| `installSnapshotRefreshTrigger_` | Cài lịch tự động làm mới snapshot. |
| `buildJsonSnapshots` | Tạo các tệp snapshot JSON. |
| `pruneSnapshotVersions_` | Dọn các phiên bản snapshot cũ theo quy tắc. |
| `refreshJsonSnapshotsIfDirty` | Làm mới snapshot khi dữ liệu có thay đổi cần cập nhật. |
| `getSnapshotManifest_` | Đọc danh mục các snapshot đang có. |
| `readSnapshotRecords_` | Đọc các bản ghi từ snapshot. |
| `snapshotPeriodRange_` | Xác định khoảng thời gian của một kỳ snapshot. |
| `getSnapshotDashboard_` | Lấy dữ liệu dashboard từ snapshot. |

### Lưu trữ – `03_Database.gs`

Một số hàm tiêu biểu:

- `getSS_`, `getSheet_`: mở bảng tính và trang tính.
- `getHeaderMap_`: đọc vị trí các cột theo tên tiêu đề.
- `readObjects_`, `readSheetData_`: đọc dữ liệu.
- `appendRows_`: thêm các dòng mới.
- `updateObjectRow_`, `updateObjectRows_`: cập nhật dữ liệu hiện có.
- `findObjectByField_`: tìm dữ liệu theo một trường.
- `auditLog_`, `writeOrderLog_`, `writeItemLog_`: ghi lại lịch sử thao tác.
- `processIdempotentRequest_`: hạn chế xử lý một yêu cầu lặp lại nhiều lần.

## 4. Sơ đồ phụ thuộc – các phần gọi nhau như thế nào?

Sơ đồ khái quát:

```text
Website Blogger
      |
      v
04_ApiGateway.gs  (nhận yêu cầu)
      |
      v
Các phần nghiệp vụ
  |       |        |
  v       v        v
Orders  Payments  VAT / Import / Handover
  |       |        |
  +-------+--------+
          |
          v
03_Database.gs  (đọc/ghi Sheets và Drive)
          |
          v
Google Sheets / Google Drive
```

Các file `01_Core.gs`, `00_Config.gs` được nhiều phần sử dụng. File `12_Application.gs` phụ trách khởi tạo và kết nối các thao tác thiết lập.

Đây là sơ đồ giúp hình dung, không phải danh sách đầy đủ mọi lời gọi hàm trong mã nguồn.

## 5. Thiết kế nghiệp vụ mới đang chờ triển khai

Đã có tài liệu [Thiết kế đơn nguồn KiotViet và phân bổ cho nhiều khách hàng NPP](./ORDER-SPLITTING-DESIGN.md). Tài liệu mô tả cách một đơn nguồn chia cho nhiều đơn bán, giữ giá KiotViet và giá bán nội bộ, đồng thời tách công nợ công ty–NPP khỏi công nợ NPP–khách hàng. Đây mới là thiết kế; chưa có mã chạy, chưa migration và chưa triển khai.

## 6. Các điểm cần đặc biệt thận trọng

1. `saveDeliveryAndPayment_` vừa liên quan giao hàng vừa liên quan thanh toán.
2. `importKiotVietOrders_` là hàm nhập lớn, chứa nhiều quy tắc ghép và cập nhật dữ liệu; không tách nhỏ tùy tiện.
3. `dispatchPostAction_` là nơi kết nối tên thao tác frontend với backend.
4. `processIdempotentRequest_` và `processIdempotentUploadRequest_` giúp tránh xử lý trùng; không được bỏ qua.
5. `KV_SNAPSHOT` là cấu hình snapshot; thay đổi có thể ảnh hưởng dữ liệu website đang đọc.
6. `setupSystem` và các hàm cài trigger có thể tạo thay đổi vận hành; không chạy lặp trên hệ thống thật.

## 6. Thông tin kỹ thuật cho người phụ trách triển khai

- Baseline ban đầu: `test.gs`, 2.762 dòng, 75 khai báo hàm.
- Các hàm được phân bổ vào 13 module; đã đối chiếu 75/75 thân hàm và không phát hiện khác biệt sau khi chuẩn hóa khoảng trắng.
- Các file GAS cùng dùng chung môi trường toàn cục; chia file không tự tạo vùng riêng biệt.
- Các hàm entry point và tên hàm cũ được giữ nguyên trong giai đoạn mechanical split.
- `test.gs` phải được giữ ngoài bộ 13 file chạy cùng nhau để tránh khai báo lặp.
- Chưa xác nhận cấu hình clasp hoặc quy trình đóng gói; thư mục GitHub hiện là nguồn tổ chức mã, không phải bằng chứng đã triển khai lên GAS.

## 7. Quy tắc dành cho người đề xuất thay đổi

Khi muốn cải tiến một chức năng, hãy cung cấp 4 thông tin:

1. **Đang ở đâu?** Ví dụ: màn hình thanh toán hoặc nhập dữ liệu.
2. **Hiện tượng gì?** Mô tả lỗi hoặc bất tiện đang gặp.
3. **Muốn kết quả ra sao?** Nêu kết quả mong đợi bằng ngôn ngữ thông thường.
4. **Có ảnh hưởng dữ liệu thật không?** Ví dụ: có ghi tiền, thay đổi công nợ, nhập đơn hoặc xóa dữ liệu không.

Người phụ trách kỹ thuật sẽ xác định file, hàm và kiểm thử cần thiết. Người dùng không cần tự sửa mã để gửi yêu cầu cải tiến.

## 8. Bản đồ Backend 2 – nền tảng phát triển chính thức

Backend 2 nằm trong [`gas/db/`](./db/README.md), độc lập với Backend 1 và là nơi duy nhất được phép phát triển chức năng mới.

| Thành phần | File | Vai trò |
|---|---|---|
| Cấu hình | `db/00_Config.gs` | Hằng số nền tảng, cấu hình DB và tiện ích chung |
| Schema registry | `db/01_SchemaRegistry.gs`, `db/schema/*.gs` | Định nghĩa và kiểm tra 78 bảng nghiệp vụ |
| Sheets repository | `db/02_Database.gs` | Adapter đọc/ghi Google Sheets qua `MN_DB` |
| Migration | `db/03_Migrations.gs` | Quản lý thay đổi cấu trúc dữ liệu |
| Tạo bảng / kiểm thử schema | `db/04_BusinessTables.gs`, `db/05_SchemaTests.gs` | Khởi tạo và nghiệm thu workbook TEST |
| API Gateway độc lập | `db/06_ApiGateway.gs` | Entry point `doGet/doPost`, health và route registry Backend 2 |
| KiotViet import | `db/services/10_KiotVietImport.gs` | Nhập nguồn một chiều, staging, versioning và đối soát |
| CRM | `db/services/11_CRMService.gs` | Hồ sơ khách hàng và phân công Sales |
| Authentication | `db/services/16_AuthenticationService.gs` | Đăng ký/đăng nhập khách hàng, đăng nhập nhân viên và quản lý session |
| Authorization | `db/services/17_AuthorizationService.gs`, `19_AuthorizationSeed.gs` | Principal, RBAC, record scope và seed quyền idempotent |
| CRM access | `db/services/18_CRMAccessService.gs` | Wrapper CRM kiểm tra quyền và actor context |
| Catalog/Pricing/VAT/Delivery Fee | `db/services/20_CatalogPricingService.gs` | Danh mục, sản phẩm, bảng giá, tính VAT và phí giao |
| Sales Orders | `db/services/21_SalesOrderService.gs` | Tạo đơn nháp idempotent, snapshot giá/thuế/phí, xác nhận/hủy và lịch sử đơn |
| KiotViet source order import | `db/services/22_KiotVietOrderImport.gs` | Nhập XLSX 39 cột theo scope, staging/audit/commit, version đơn và dòng nguồn |
| Inventory | `db/services/23_InventoryService.gs`, `db/schema/05_Inventory.gs` | Phiếu nhập, tồn vật lý, inbound commitments, allocations, stock reservations và điều chỉnh hai người duyệt |
| Delivery | `db/services/24_DeliveryService.gs`, `db/schema/06_Delivery.gs` | Phương tiện, chuyến giao, xuất kho theo allocation, giao/thất bại/hoàn hàng, proof, GPS và event history |
| Kiểm toán dữ liệu | `db/services/12_DataIntegrityAudit.gs`, `13_RelationalIntegrityAudit.gs` | Kiểm tra định danh và quan hệ dữ liệu |

Gateway Backend 2 hiện có allowlist 97 POST actions (5 auth + 91 business/admin), middleware session/principal và các domain route cho CRM/address, catalog/pricing/VAT/fee, orders, KiotViet import, inventory, delivery, finance, promotions và snapshot export. Đây là source-level implementation; Apps Script runtime, proxy CORS/upstream và Blogger E2E vẫn chưa được nghiệm thu. Xem [API Gateway Security Baseline](./API-GATEWAY-SECURITY-BASELINE.md).


---

## 4. Backend 2 – nền tảng đang phát triển chính thức

Backend 2 nằm trong `gas/db/`. Backend 1 ở `gas/src/` chỉ đọc tham khảo và đã đóng băng. Không thêm route mới vào Backend 1, không gọi hàm Backend 1 từ Backend 2.

| Nhóm | File chính | Vai trò |
|---|---|---|
| API Gateway | `gas/db/06_ApiGateway.gs` | Health, allowlist 97 action, session middleware, dispatch API độc lập |
| Schema registry | `gas/db/01_SchemaRegistry.gs`, `gas/db/schema/` | 78 bảng, 10 module, PK/UNIQUE/FK |
| Repository | `gas/db/02_Database.gs` | Sheets adapter, ScriptLock, journal, idempotency, audit |
| Authentication | `services/16_AuthenticationService.gs` | Đăng ký/đăng nhập CUSTOMER và STAFF/ADMIN, session, cập nhật hồ sơ/email |
| Authorization | `services/17_AuthorizationService.gs`, `19_AuthorizationSeed.gs` | RBAC, role/permission, record-scope |
| CRM / KiotViet customer | `services/11_CRMService.gs`, `18_CRMAccessService.gs`, `26_KiotVietCustomerAccessService.gs` | Hồ sơ khách, địa chỉ giao hàng, Sales owner, import khách nguồn |
| Catalog / Pricing / VAT / Delivery Fee | `services/20_CatalogPricingService.gs` | Danh mục, bảng giá, tính VAT và phí giao theo cấu hình |
| Sales Orders | `services/21_SalesOrderService.gs` | Đơn nội bộ, snapshot, xác nhận/hủy |
| KiotViet order import | `services/22_KiotVietOrderImport.gs` | Import đơn nguồn một chiều, stage/audit/commit |
| Inventory / Allocation | `services/23_InventoryService.gs` | Nhập kho, tồn thực, hàng chờ về, phân bổ và điều chỉnh |
| Delivery | `services/24_DeliveryService.gs` | Chuyến giao, xuất/hoàn kho, tài xế, proof, GPS |
| Finance / Loyalty | `services/25_FinanceLoyaltyService.gs` | Phiếu thu, phân bổ/đảo, CustomerLedger, SupplierLedger thủ công, VAT, loyalty |
| Promotions | `services/27_PromotionService.gs` | Thông báo nguồn, chiến dịch, rule/benefit đã xác minh, đối soát |
| Snapshot archive | `services/28_SnapshotArchiveService.gs`, `02_Database.gs` | Xuất JSON phân trang theo tuần/tháng/quý hoặc MASTER lên Drive riêng tư |
| Data quality | `services/12_DataIntegrityAudit.gs`, `13_RelationalIntegrityAudit.gs` | Kiểm tra dữ liệu và quan hệ |

### Trạng thái xác minh

- Schema registry chạy tĩnh: 78 bảng, 220 FK; schema static tests 0 lỗi.
- Cú pháp Gateway và service files đã kiểm tra; không trùng tên hàm cấp cao trong các service đã kiểm tra.
- Bộ synthetic business flow trước đó đạt 25/25 và đã cleanup; không chạy lại nếu không có lý do mới.
- Chưa chạy Apps Script runtime với source mới nhất, chưa deploy Web App TEST, chưa xác minh Cloudflare/Blogger E2E.
- Workbook TEST ban đầu có 76 tab; source hiện có 78 bảng. Cần thêm hai tab `ShipmentEvents` và `LoyaltyPrograms` trên TEST trước khi runtime test.
- Chưa merge main, chưa deploy production. Không thay đổi Backend 1.
