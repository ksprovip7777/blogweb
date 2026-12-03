# DATA DICTIONARY – MN_PPTANSAIGON
## Thiết kế dữ liệu Google Sheets → GAS → Supabase

> **Phiên bản:** 1.5-draft  
> **Ngày chuẩn hóa:** 03/12/2026  
> **Trạng thái:** Bản thiết kế chuẩn để rà soát; chưa tạo Google Sheets, chưa nhập dữ liệu, chưa triển khai GAS production.  
> **Repository/branch:** `ksprovip7777/blogweb` / `feature/blogger-cdn-assets`  
> **Phạm vi:** Một NPP `MN_PPTANSAIGON`.

---

## 1. Các quyết định nghiệp vụ đã khóa

| Mã | Quyết định | Quy tắc dữ liệu |
|---|---|---|
| DD-01 | Một file Google Sheets chính, nhiều tab | Mỗi tab là một bảng logic; tên/cột ổn định |
| DD-02 | KiotViet lưu nguyên bản | Lưu payload hiện hành và toàn bộ phiên bản thay đổi; import idempotent |
| DD-03 | Lịch sử đầy đủ | Sự kiện, điều chỉnh, đảo giao dịch được append-only |
| DD-04 | Điểm thưởng | Chỉ phát sinh khi giao thành công **và** thanh toán đủ |
| DD-05 | Hàng chờ về | Giữ cam kết riêng; không phải tồn kho vật lý/khả dụng |
| DD-06 | Phân bổ tồn thực | Chỉ phân bổ từ hàng đã nhận thực tế vào tồn kho |
| DD-07 | KiotViet một chiều | Chỉ KV → hệ thống; không có outbound sync |
| DD-08 | Hai sổ công nợ | Công ty ↔ NPP tách khỏi NPP ↔ khách hàng |
| DD-09 | Versioning KiotViet | Chỉ tạo version khi payload chuẩn hóa thay đổi; import không đổi chỉ cập nhật dấu vết nhập |
| DD-10 | Ghi chú KiotViet | Tự nhận diện và đề xuất; quản lý xác nhận trước khi ảnh hưởng nghiệp vụ |
| DD-11 | Khách hàng KiotViet là dữ liệu tham chiếu | Lưu nguyên bản theo scope MN_PPTANSAIGON; version chỉ tăng khi payload đổi; không tự ghi đè CRM nội bộ |
| DD-12 | Đối chiếu khách hàng nguồn với CRM | Liên kết qua KVCustomerLinks; chỉ liên kết APPROVED sau khi người có quyền duyệt; cho phép nhiều mã nguồn cùng quy về một hồ sơ CRM |

### 1.1. Phân biệt hai loại giữ chỗ

Đây là quy tắc quan trọng nhất của mô hình kho:

1. **InboundReservations**: cam kết hàng chờ về theo đơn nguồn KiotViet cho một dòng đơn bán. Không làm tăng tồn kho, không được xuất hàng.
2. **StockReservations**: giữ chỗ từ tồn kho thực nhận tại kho cho một dòng đơn bán. Chỉ loại này mới làm giảm lượng tồn thực có thể phân bổ cho đơn khác.

Khi hàng về, thủ kho xác nhận thực nhận bằng phiếu nhập. Hệ thống mới tạo/ghi nhận tồn vật lý, sau đó có thể chuyển nhu cầu từ cam kết hàng chờ về sang giữ chỗ tồn thực theo quy tắc và lịch sử. Không được cộng đồng thời hai loại giữ chỗ vào một số dư tồn.

---

## 2. Quy chuẩn đặt tên và kiểu dữ liệu

- Tên tab và cột dùng tiếng Anh `snake_case`, không dấu, không khoảng trắng.
- Tên hiển thị/nhãn tiếng Việt được đặt ở giao diện hoặc tài liệu; không đổi tên cột tùy tiện.
- Mỗi bảng có khóa chính ID dạng UUID/ULID do GAS tạo; tuyệt đối không dùng số dòng Sheets làm ID.
- ID là chuỗi; SKU, barcode, số điện thoại, mã đơn nguồn và mã số thuế là TEXT để giữ số 0 đầu.
- Ngày giờ lưu ISO-8601 UTC; ngày nghiệp vụ không có giờ dùng `YYYY-MM-DD`.
- Tiền VND lưu số nguyên; số lượng có thể là DECIMAL nếu đơn vị cho phép phần lẻ. Không dùng số dấu phẩy động nhị phân cho tiền trong tính toán nghiệp vụ.
- JSON lưu chuỗi JSON hợp lệ; không dùng JSON thay cho quan hệ có thể chuẩn hóa.
- Giá, VAT, phí giao, tên/SKU sản phẩm tại thời điểm bán phải được snapshot vào chứng từ.
- Mọi bảng giao dịch phải có mã chứng từ, thời điểm, tác nhân và trạng thái phù hợp.
- Các bảng lịch sử/event/ledger là append-only; sửa sai bằng reversal/adjustment event.

### 2.1. Ký hiệu trong từ điển

| Ký hiệu | Nghĩa |
|---|---|
| `ID` | Chuỗi UUID/ULID |
| `TEXT` | Chuỗi ký tự |
| `INT` | Số nguyên |
| `DECIMAL` | Số thập phân chính xác |
| `MONEY` | Số nguyên VND |
| `BOOL` | TRUE/FALSE |
| `DATE` | Ngày `YYYY-MM-DD` |
| `TS` | Timestamp ISO-8601 UTC |
| `JSON` | Chuỗi JSON |
| `URL` | URL/đường dẫn lưu trữ |
| `PK` | Khóa chính |
| `FK → Table.column` | Khóa ngoại |
| `UK` | Unique |
| `REQ` / `OPT` | Bắt buộc / tùy chọn |

### 2.2. Trường quản trị chuẩn

Áp dụng cho bảng dữ liệu chủ và bảng nghiệp vụ có thể cập nhật:

- `created_at: TS [REQ]`
- `created_by: ID [FK → Users.user_id, OPT]`
- `updated_at: TS [REQ]`
- `updated_by: ID [FK → Users.user_id, OPT]`
- `record_status: TEXT/ENUM [REQ]` nếu bảng cần bật/tắt/lưu trữ.

Không tự động thêm các cột này vào bảng event, audit, ledger hoặc snapshot bất biến. Các bảng đó có `occurred_at/event_at/captured_at` và `actor_user_id` riêng. Không tạo cột quản trị trùng nghĩa.

---

## 3. Danh mục tab và thứ tự triển khai

Dự kiến có **76 tab dữ liệu**. `README` và `DATA_DICTIONARY` là tài liệu hướng dẫn, không tính vào 77 bảng nghiệp vụ; nếu tạo thành tab riêng thì workbook có tối đa 78 tab. Có thể duy trì các tài liệu này trong repository để giảm tab không cần thiết.

| Đợt | Thứ tự | Tab | Mục đích |
|---|---:|---|---|
| Nền tảng | 01 | Users | Tài khoản |
| Nền tảng | 02 | Roles | Vai trò |
| Nền tảng | 03 | Permissions | Quyền |
| Nền tảng | 04 | UserRoles | Gán vai trò |
| Nền tảng | 05 | RolePermissions | Gán quyền cho vai trò |
| Nền tảng | 06 | SystemSettings | Cấu hình hệ thống |
| CRM | 07 | Customers | Hồ sơ khách |
| CRM | 08 | CustomerContacts | Liên hệ |
| CRM | 09 | CustomerAddresses | Địa chỉ |
| CRM | 10 | SalesAssignments | Lịch sử Sales owner |
| CRM | 11 | CustomerTierRules | Quy tắc hạng |
| Catalog | 12 | Categories | Danh mục |
| Catalog | 13 | Units | Đơn vị |
| Catalog | 14 | Products | Sản phẩm |
| Catalog | 15 | PriceLists | Bảng giá |
| Catalog | 16 | PriceListItems | Chi tiết giá |
| Catalog | 17 | TaxRules | Quy tắc VAT |
| Catalog | 18 | DeliveryFeeRules | Quy tắc phí giao |
| Đơn hàng | 19 | SalesOrders | Đơn bán nội bộ |
| Đơn hàng | 20 | SalesOrderItems | Dòng đơn |
| Đơn hàng | 21 | SalesOrderEvents | Lịch sử đơn |
| KiotViet | 22 | KVImportBatches | Đợt nhập |
| KiotViet | 23 | KVSourceFiles | Metadata file nguồn, hash và dòng dữ liệu |
| KiotViet | 24 | KVSourceItemVersions | Lịch sử thay đổi từng dòng hàng nguồn |
| KiotViet | 25 | KVFieldMappings | Ánh xạ trường nguồn sang schema chuẩn |
| KiotViet | 26 | KVNoteReviews | Nhận diện và duyệt ghi chú nghiệp vụ |
| KiotViet | 27 | KVSourceOrders | Đơn nguồn hiện hành |
| KiotViet | 28 | KVSourceItems | Dòng nguồn hiện hành |
| KiotViet | 29 | KVSourceOrderVersions | Phiên bản đơn nguồn |
| KiotViet | 30 | KVSourceCustomers | Hồ sơ khách hàng KiotViet nguyên bản, phạm vi MN_PPTANSAIGON |
| KiotViet | 31 | KVSourceCustomerVersions | Lịch sử phiên bản dữ liệu khách hàng nguồn |
| KiotViet | 32 | KVCustomerLinks | Liên kết đã rà soát giữa khách hàng nguồn và CRM nội bộ |
| Phân bổ | 33 | InboundReservations | Cam kết hàng chờ về |
| Phân bổ | 34 | Allocations | Liên kết hàng thực nhận với dòng đơn |
| Phân bổ | 35 | AllocationEvents | Lịch sử phân bổ |
| Kho | 36 | Warehouses | Kho |
| Kho | 37 | StockReceipts | Phiếu nhập |
| Kho | 38 | StockReceiptItems | Dòng nhập |
| Kho | 39 | StockMovements | Sổ biến động kho |
| Kho | 40 | StockReservations | Giữ chỗ tồn thực |
| Giao hàng | 41 | Vehicles | Phương tiện |
| Giao hàng | 42 | Shipments | Chuyến giao |
| Giao hàng | 43 | ShipmentItems | Dòng giao |
| Giao hàng | 44 | DeliveryProofs | Bằng chứng giao |
| Giao hàng | 45 | DriverLocationLogs | GPS theo nhiệm vụ |
| Tài chính | 46 | Receipts | Phiếu thu |
| Tài chính | 47 | ReceiptAllocations | Phân bổ tiền thu |
| Tài chính | 48 | PaymentEvents | Lịch sử thu/hoàn/đảo |
| Tài chính | 49 | CustomerLedger | Công nợ khách |
| Tài chính | 50 | SupplierLedger | Công nợ công ty |
| VAT | 51 | VATRequests | Yêu cầu hóa đơn |
| VAT | 52 | EInvoices | Hóa đơn điện tử |
| Loyalty | 53 | PointTransactions | Sổ điểm |
| Loyalty | 54 | RewardCatalog | Danh mục đổi thưởng |
| Loyalty | 55 | RewardRedemptions | Lịch sử đổi thưởng |
| KPI | 56 | WorkSchedules | Lịch làm |
| KPI | 57 | SalesBacklog | Đơn tích lũy |
| KPI | 58 | SubmissionBatches | Đợt gửi công ty |
| KPI | 59 | SubmissionBatchItems | Đơn thuộc đợt gửi |
| Hệ thống | 60 | AuditLogs | Nhật ký kiểm toán |
| Hệ thống | 61 | Notifications | Thông báo nội bộ |
| Hệ thống | 62 | Files | Metadata tệp |
| Khuyến mãi | 63 | PromotionNotices | Thông báo gốc và phiên bản văn bản công ty |
| Khuyến mãi | 64 | PromotionCampaigns | Chương trình khuyến mãi được cấu trúc hóa |
| Khuyến mãi | 65 | PromotionWindows | Hạn đặt, thanh toán, giao và sự kiện live |
| Khuyến mãi | 66 | PromotionRules | Điều kiện và cách tính ưu đãi |
| Khuyến mãi | 67 | PromotionRuleProducts | SKU/nhóm hàng áp dụng |
| Khuyến mãi | 68 | PromotionBenefits | Quà, voucher, giảm giá, điểm nhân đôi |
| Khuyến mãi | 69 | PromotionStackingRules | Ma trận cộng dồn/chặn cộng dồn |
| Khuyến mãi | 70 | PromotionAudienceRules | Đối tượng khách hàng |
| Khuyến mãi | 71 | PromotionDispatches | Đợt gửi thông báo theo kênh |
| Khuyến mãi | 72 | PromotionDeliveryLogs | Nhật ký gửi đến từng khách |
| Khuyến mãi | 73 | PromotionOrderEvaluations | Kết quả đối soát khuyến mãi theo đơn |
| Khuyến mãi | 74 | PromotionClaims | Quyền lợi/voucher/quà khách được nhận |
| Loyalty | 75 | LoyaltyPrograms | Cấu hình chương trình tích lũy theo đơn vị phát hành |
| CRM | 76 | CustomerChannelPreferences | Đồng ý và giới hạn liên hệ theo kênh của khách hàng |
| Hướng dẫn | — | README | Hướng dẫn sử dụng workbook |

**Lưu ý đếm:** danh mục hiện có 76 tab dữ liệu nghiệp vụ. README và DATA_DICTIONARY là tài liệu, không phải bảng nghiệp vụ.

---

## 4. Data Dictionary – định nghĩa cột

Trong các bảng dưới đây, cột quản trị chuẩn được thêm theo mục 2.2 khi phù hợp. Cột `status` là trạng thái nghiệp vụ; không đồng nhất với `record_status`.

### 4.1. Nền tảng, người dùng và phân quyền

#### Users
- `user_id: ID [PK]` – mã người dùng.
- `username: TEXT [UK, REQ]` – tên đăng nhập.
- `phone: TEXT [OPT]` – số điện thoại; unique có điều kiện nếu áp dụng.
- `email: TEXT [OPT]` – email; unique có điều kiện nếu áp dụng.
- `password_hash: TEXT [REQ]` – hash mật khẩu; tuyệt đối không lưu mật khẩu rõ.
- `password_salt: TEXT [OPT]` – salt nếu thuật toán yêu cầu.
- `user_type: TEXT [REQ]` – ADMIN/STAFF/CUSTOMER.
- `full_name: TEXT [REQ]`; `avatar_url: URL [OPT]`.
- `phone_verified_at: TS [OPT]`; `email_verified_at: TS [OPT]`.
- `last_login_at: TS [OPT]`; `status: TEXT [REQ]` – PENDING/ACTIVE/LOCKED/DISABLED.

#### Roles
- `role_id: ID [PK]`; `role_code: TEXT [UK, REQ]`; `role_name: TEXT [REQ]`.
- `description: TEXT [OPT]`; `is_system_role: BOOL [REQ]`; `status: TEXT [REQ]`.

#### Permissions
- `permission_id: ID [PK]`; `permission_code: TEXT [UK, REQ]`.
- `module_code: TEXT [REQ]`; `action_code: TEXT [REQ]` – VIEW/CREATE/UPDATE/DELETE/APPROVE/EXPORT.
- `description: TEXT [OPT]`; `status: TEXT [REQ]`.

#### UserRoles
- `user_role_id: ID [PK]`; `user_id: ID [FK → Users.user_id, REQ]`.
- `role_id: ID [FK → Roles.role_id, REQ]`; `assigned_at: TS [REQ]`.
- `assigned_by: ID [FK → Users.user_id, OPT]`; `revoked_at: TS [OPT]`.
- `revoked_by: ID [FK → Users.user_id, OPT]`; `status: TEXT [REQ]` – ACTIVE/REVOKED.

#### RolePermissions
- `role_permission_id: ID [PK]`; `role_id: ID [FK → Roles.role_id, REQ]`.
- `permission_id: ID [FK → Permissions.permission_id, REQ]`.
- `granted_at: TS [REQ]`; `granted_by: ID [FK → Users.user_id, OPT]`; `status: TEXT [REQ]`.
- Unique active pair: `role_id + permission_id`.

#### SystemSettings
- `setting_id: ID [PK]`; `setting_key: TEXT [UK, REQ]`.
- `setting_value: JSON [REQ]`; `setting_group: TEXT [REQ]`; `description: TEXT [OPT]`.
- `updated_by: ID [FK → Users.user_id, OPT]`; `updated_at: TS [REQ]`; `version: INT [REQ]`.
- Không lưu password, token, API secret ở tab này; secret phải ở Script Properties/secret store phù hợp.

### 4.2. CRM và khách hàng

#### Customers
- `customer_id: ID [PK]`; `customer_code: TEXT [UK, REQ]`; `customer_name: TEXT [REQ]`.
- `customer_type: TEXT [REQ]` – AGENT/WHOLESALE/RETAIL/COLLABORATOR/HORECA/MEMBER.
- `user_id: ID [FK → Users.user_id, OPT]`; `tax_code: TEXT [OPT]`; `company_name: TEXT [OPT]`.
- `default_address_id: ID [FK → CustomerAddresses.address_id, OPT]` – nullable; kiểm tra địa chỉ thuộc cùng customer.
- `customer_source: TEXT [REQ]` – WEBSITE/SALES/ADMIN/IMPORT.
- `tier_code: TEXT [OPT]`; `tier_approved_at: TS [OPT]`.
- `total_eligible_purchase: MONEY [REQ, default 0]` – cache tổng hợp, không phải sổ gốc.
- `status: TEXT [REQ]` – ACTIVE/INACTIVE/BLOCKED; `notes: TEXT [OPT]`.
- Unique có điều kiện: một user không gắn vào nhiều hồ sơ khách đang hoạt động, trừ luồng liên kết được Admin duyệt.

- Không lưu mã khách KiotViet làm PK hoặc customer_code nội bộ. Dữ liệu nguồn được lưu tại KVSourceCustomers; hồ sơ CRM chỉ được tạo/chỉnh sửa theo quy trình nội bộ.
- Một hồ sơ CRM có thể được liên kết với nhiều mã khách KiotViet thông qua KVCustomerLinks sau khi Admin/người được phân quyền duyệt. Không tự ghép chỉ vì trùng tên hoặc số điện thoại; dùng số điện thoại/MST/địa chỉ làm gợi ý đối chiếu, cần xác minh.
- Thông tin nguồn không được ghi đè lên tên, điện thoại, địa chỉ, nhóm khách, Sales owner, giá bán hoặc công nợ nội bộ.

#### CustomerContacts
- `contact_id: ID [PK]`; `customer_id: ID [FK → Customers.customer_id, REQ]`.
- `contact_name: TEXT [REQ]`; `phone: TEXT [REQ]`; `email: TEXT [OPT]`.
- `contact_role: TEXT [OPT]`; `is_primary: BOOL [REQ]`; `verified_at: TS [OPT]`; `status: TEXT [REQ]`.

#### CustomerAddresses
- `address_id: ID [PK]`; `customer_id: ID [FK → Customers.customer_id, REQ]`.
- `recipient_name: TEXT [REQ]`; `recipient_phone: TEXT [REQ]`.
- `province: TEXT [REQ]`; `district: TEXT [OPT]`; `ward: TEXT [OPT]`; `address_line: TEXT [REQ]`.
- `latitude: DECIMAL [OPT]`; `longitude: DECIMAL [OPT]`.
- `access_instructions: TEXT [OPT]`; `truck_access: BOOL [OPT]`; `parking_notes: TEXT [OPT]`.
- `delivery_time_note: TEXT [OPT]`; `fragile_handling_note: TEXT [OPT]`.
- `is_default: BOOL [REQ]`; `status: TEXT [REQ]`.
- Khi tạo đơn, chụp snapshot địa chỉ/người nhận vào đơn; không phụ thuộc địa chỉ có thể sửa sau này.

#### SalesAssignments
- `assignment_id: ID [PK]`; `customer_id: ID [FK → Customers.customer_id, REQ]`.
- `sales_user_id: ID [FK → Users.user_id, REQ]`; `assigned_at: TS [REQ]`; `assigned_by: ID [FK → Users.user_id, OPT]`.
- `ended_at: TS [OPT]`; `ended_by: ID [FK → Users.user_id, OPT]`; `reason: TEXT [REQ]`; `is_current: BOOL [REQ]`.
- Ràng buộc: mỗi customer tối đa một assignment hiện hành; lịch sử cũ không xóa.

#### CustomerTierRules
- `tier_rule_id: ID [PK]`; `tier_code: TEXT [REQ]`; `tier_name: TEXT [REQ]`.
- `min_purchase_amount: MONEY [REQ]`; `evaluation_period: TEXT [REQ]`.
- `benefits_json: JSON [OPT]`; `retention_rules_json: JSON [OPT]`; `downgrade_rules_json: JSON [OPT]`.
- `valid_from: TS [REQ]`; `valid_to: TS [OPT]`; `status: TEXT [REQ]`.

### 4.3. Danh mục, sản phẩm, giá và thuế

#### Categories
- `category_id: ID [PK]`; `category_code: TEXT [UK, REQ]`; `category_name: TEXT [REQ]`.
- `parent_category_id: ID [FK → Categories.category_id, OPT]`; `description: TEXT [OPT]`.
- `sort_order: INT [REQ]`; `image_url: URL [OPT]`; `status: TEXT [REQ]`.

#### Units
- `unit_id: ID [PK]`; `unit_code: TEXT [UK, REQ]`; `unit_name: TEXT [REQ]`.
- `description: TEXT [OPT]`; `status: TEXT [REQ]`.

#### Products
- `product_id: ID [PK]`; `sku: TEXT [UK, REQ]`; `barcode: TEXT [OPT]`; `product_name: TEXT [REQ]`.
- `category_id: ID [FK → Categories.category_id, REQ]`; `unit_id: ID [FK → Units.unit_id, REQ]`.
- `brand: TEXT [OPT]`; `material: TEXT [OPT]`; `volume_ml: DECIMAL [OPT]`.
- `length_mm: DECIMAL [OPT]`; `width_mm: DECIMAL [OPT]`; `height_mm: DECIMAL [OPT]`.
- `weight_gram: DECIMAL [OPT]`; `carton_quantity: DECIMAL [OPT]`; `carton_weight_kg: DECIMAL [OPT]`.
- `description: TEXT [OPT]`; `specifications_json: JSON [OPT]`; `main_image_url: URL [OPT]`; `gallery_json: JSON [OPT]`.
- `is_featured: BOOL [REQ]`; `status: TEXT [REQ]`.
- SKU là mã nội bộ; mapping với mã sản phẩm KiotViet phải lưu riêng ở bảng mapping nếu mã không đồng nhất, không tự ghép theo tên.

#### PriceLists
- `price_list_id: ID [PK]`; `price_list_code: TEXT [UK, REQ]`; `price_list_name: TEXT [REQ]`.
- `customer_type: TEXT [OPT]`; `currency: TEXT [REQ, default VND]`.
- `valid_from: TS [REQ]`; `valid_to: TS [OPT]`; `priority: INT [REQ]`; `status: TEXT [REQ]`.

#### PriceListItems
- `price_item_id: ID [PK]`; `price_list_id: ID [FK → PriceLists.price_list_id, REQ]`.
- `product_id: ID [FK → Products.product_id, REQ]`; `unit_id: ID [FK → Units.unit_id, REQ]`.
- `unit_price: MONEY [REQ]`; `min_quantity: DECIMAL [OPT]`; `max_quantity: DECIMAL [OPT]`.
- `valid_from: TS [OPT]`; `valid_to: TS [OPT]`; `status: TEXT [REQ]`.
- Kiểm tra không có hai mức giá cùng hiệu lực, cùng độ ưu tiên và cùng khoảng số lượng bị chồng lấn ngoài chủ ý.

#### TaxRules
- `tax_rule_id: ID [PK]`; `rule_name: TEXT [REQ]`; `customer_type: TEXT [OPT]`.
- `product_id: ID [FK → Products.product_id, OPT]`; `tax_rate: DECIMAL [REQ]`.
- `tax_included: BOOL [REQ]`; `priority: INT [REQ]`; `valid_from: TS [REQ]`; `valid_to: TS [OPT]`; `status: TEXT [REQ]`.
- `customer_type` chỉ nhận AGENT/WHOLESALE/RETAIL/COLLABORATOR/HORECA/MEMBER. Quy ước kỹ thuật hiện triển khai: `tax_rate` là điểm phần trăm, ví dụ `8` nghĩa là 8% (không nhập `0.08`). Miền hợp lệ 0–100.
- Chọn rule theo thứ tự: product-specific trước, sau đó customer_type-specific, `priority` giảm dần, `valid_from` mới nhất. Nếu nhiều rule cùng mức ưu tiên vẫn cùng khớp, hệ thống từ chối báo giá để Admin xử lý; không tự chọn ngẫu nhiên.
- Với `tax_included=true`, `amount` đầu vào là giá đã gồm VAT và phần thuế = round(amount × rate / (100 + rate)); với `false`, thuế = round(amount × rate / 100) và cộng vào tổng.

#### DeliveryFeeRules
- `fee_rule_id: ID [PK]`; `rule_name: TEXT [REQ]`; `delivery_type: TEXT [REQ]`.
- `zone_code: TEXT [OPT]`; `min_distance_km: DECIMAL [OPT]`; `max_distance_km: DECIMAL [OPT]`.
- `base_fee: MONEY [REQ]`; `fee_per_km: MONEY [OPT]`; `min_fee: MONEY [OPT]`.
- `free_shipping_threshold: MONEY [OPT]`; `surcharge_json: JSON [OPT]`; `priority: INT [REQ]`.
- `valid_from: TS [REQ]`; `valid_to: TS [OPT]`; `status: TEXT [REQ]`.
- Đơn hàng lưu phí cuối cùng và snapshot rule đã áp dụng.
- Công thức hiện hỗ trợ `base_fee + distance_km × fee_per_km`, áp dụng `min_fee`, sau đó xét `free_shipping_threshold` trên tổng tiền hàng trước VAT. Nếu có `fee_per_km` thì bắt buộc cung cấp khoảng cách.
- Vùng giao không nhận từ dữ liệu client; được suy ra từ địa chỉ khách qua cấu hình Admin `SystemSettings.DELIVERY_ZONE_MAP` (`province`, `district`, `ward` → `zone_code`). Quy tắc địa chỉ cụ thể hơn được ưu tiên; xung đột đồng hạng bị từ chối.
- Khoảng cách phải do backend đáng tin cậy cung cấp (ví dụ kết quả tính tuyến), không lấy trực tiếp từ trường người dùng tự nhập khi chốt đơn.
- `surcharge_json` hiện chưa có hợp đồng cấu trúc chính thức; không được tự diễn giải hoặc bỏ qua phụ phí. Rule có surcharge phải chờ triển khai schema phụ phí và test trước khi kích hoạt.

### 4.4. Đơn bán nội bộ

#### SalesOrders
- `sales_order_id: ID [PK]`; `order_code: TEXT [UK, REQ]`.
- `customer_id: ID [FK → Customers.customer_id, REQ]`; `sales_user_id: ID [FK → Users.user_id, OPT]`.
- `created_by: ID [FK → Users.user_id, REQ]`; `address_id: ID [FK → CustomerAddresses.address_id, OPT]`.
- `order_source: TEXT [REQ]` – WEBSITE/SALES/NPP_DIRECT/INTERNAL.
- `order_date: TS [REQ]`; `requested_delivery_at: TS [OPT]`; `confirmed_at: TS [OPT]`.
- `recipient_snapshot_json: JSON [REQ]`; `pricing_snapshot_json: JSON [REQ]`; `tax_snapshot_json: JSON [REQ]`; `delivery_fee_snapshot_json: JSON [OPT]`.
- `subtotal: MONEY [REQ]`; `discount_amount: MONEY [REQ]`; `tax_amount: MONEY [REQ]`.
- `delivery_fee: MONEY [REQ]`; `grand_total: MONEY [REQ]`; `paid_amount_cache: MONEY [REQ]`.
- `payment_status: TEXT [REQ]`; `fulfillment_status: TEXT [REQ]`; `delivery_status: TEXT [REQ]`.
- `customer_note: TEXT [OPT]`; `internal_note: TEXT [OPT]`.
- `cancelled_at: TS [OPT]`; `cancelled_by: ID [FK → Users.user_id, OPT]`; `cancel_reason: TEXT [OPT]`.
- `sales_user_id` là owner snapshot tại thời điểm đơn được ghi nhận; không tự đổi khi khách đổi Sales.
- `paid_amount_cache` là số tổng hợp, nguồn đối chiếu là Receipts/ReceiptAllocations/PaymentEvents.
- Trạng thái triển khai ban đầu của Backend 2: `fulfillment_status` = DRAFT → CONFIRMED → CANCELLED (chỉ cho phép hủy khi chưa có giữ chỗ/phân bổ/chuyến giao); `payment_status` khởi tạo UNPAID; `delivery_status` khởi tạo NOT_SCHEDULED. Các trạng thái PARTIAL/ALLOCATED/IN_TRANSIT/DELIVERED chỉ được bổ sung khi Inventory/Delivery Service có chuyển trạng thái và test tương ứng.
- Tạo đơn yêu cầu `idempotency_key`; mã đơn được tạo xác định từ hash khóa này. Snapshot giá/VAT/phí giao là căn cứ phục hồi thao tác ghi nhiều bảng khi GAS gián đoạn; đây là cơ chế phục hồi, không phải transaction ACID.

#### SalesOrderItems
- `order_item_id: ID [PK]`; `sales_order_id: ID [FK → SalesOrders.sales_order_id, REQ]`.
- `product_id: ID [FK → Products.product_id, OPT]`; `sku_snapshot: TEXT [REQ]`; `product_name_snapshot: TEXT [REQ]`.
- `unit_id: ID [FK → Units.unit_id, OPT]`; `unit_snapshot: TEXT [REQ]`.
- `quantity_ordered: DECIMAL [REQ]`; `quantity_confirmed: DECIMAL [REQ]`.
- `quantity_delivered: DECIMAL [REQ]`; `quantity_returned: DECIMAL [REQ]`.
- `unit_price: MONEY [REQ]`; `discount_amount: MONEY [REQ]`; `tax_rate: DECIMAL [REQ]`; `tax_amount: MONEY [REQ]`; `line_total: MONEY [REQ]`.
- `kv_reference_sku: TEXT [OPT]` – tham chiếu nếu đối chiếu nguồn; không phải FK nếu chưa có mapping.
- `line_status: TEXT [REQ]`.

#### SalesOrderEvents
- `order_event_id: ID [PK]`; `sales_order_id: ID [FK → SalesOrders.sales_order_id, REQ]`.
- `event_type: TEXT [REQ]`; `old_value_json: JSON [OPT]`; `new_value_json: JSON [OPT]`.
- `event_at: TS [REQ]`; `event_by: ID [FK → Users.user_id, OPT]`; `reason: TEXT [OPT]`.

### 4.5. KiotViet – dữ liệu nguồn bất biến theo phiên bản

#### KVImportBatches
- `import_batch_id: ID [PK]`; `source_system: TEXT [REQ, default KIOTVIET]`.
- `source_branch_code: TEXT [OPT]`; `source_scope_code: TEXT [REQ, default MN_PPTANSAIGON]`.
- `import_method: TEXT [REQ]` – API/FILE/MANUAL.
- `started_at: TS [REQ]`; `completed_at: TS [OPT]`; `source_timezone: TEXT [OPT]` – chỉ điền khi xác minh.
- `total_records: INT [REQ]`; `success_count: INT [REQ]`; `unchanged_count: INT [REQ]`; `changed_count: INT [REQ]`; `error_count: INT [REQ]`.
- `batch_status: TEXT [REQ]`; `error_details_json: JSON [OPT]`; `initiated_by: ID [FK → Users.user_id, OPT]`.

#### KVSourceFiles
- `source_file_id: ID [PK]`; `import_batch_id: ID [FK → KVImportBatches.import_batch_id, REQ]`.
- `source_file_name: TEXT [REQ]`; `file_format: TEXT [REQ]` – XLSX/CSV/JSON/API_PAYLOAD.
- `storage_provider: TEXT [OPT]`; `storage_file_id: TEXT [OPT]`; `file_url: URL [OPT]`.
- `file_size_bytes: INT [OPT]`; `file_hash_sha256: TEXT [REQ]`; `source_sheet_name: TEXT [OPT]`.
- `header_row_number: INT [OPT]`; `first_data_row_number: INT [OPT]`; `last_data_row_number: INT [OPT]`; `row_count: INT [REQ]`.
- `captured_at: TS [REQ]`; `captured_by: ID [FK → Users.user_id, OPT]`.
- Chỉ lưu metadata/tham chiếu storage; hash file không thay thế hash từng đơn/dòng.

#### KVSourceOrders
- `kv_order_id: ID [PK]`; `source_system: TEXT [REQ]`; `source_scope_code: TEXT [REQ]`.
- `source_order_id: TEXT [REQ]`; `source_order_code: TEXT [OPT]`.
- `current_version_id: ID [FK → KVSourceOrderVersions.version_id, OPT]`.
- `source_created_at: TS [OPT]`; `source_updated_at: TS [OPT]`; `source_status: TEXT [OPT]`.
- `source_customer_id: TEXT [OPT]`; `source_customer_name: TEXT [OPT]`.
- `source_total_amount: MONEY [OPT]`; `source_paid_amount: MONEY [OPT]`.
- `current_payload_json: JSON [REQ]`; `current_payload_hash: TEXT [REQ]` – hash payload chuẩn hóa ổn định.
- `first_imported_at: TS [REQ]`; `last_imported_at: TS [REQ]`; `last_seen_batch_id: ID [FK → KVImportBatches.import_batch_id, OPT]`.
- `source_file_id: ID [FK → KVSourceFiles.source_file_id, OPT]`; `source_row_number: INT [OPT]`.
- Unique composite: `source_system + source_scope_code + source_order_id`. Importer hiện map `source_total_amount` từ `kv_amount_due` (Khách cần trả), `source_paid_amount` từ `kv_amount_paid`; toàn bộ các trường tổng tiền khác vẫn được bảo toàn trong `current_payload_json`. Không dùng source customer làm hồ sơ CRM.
- Mã đơn nguồn lưu TEXT nguyên dạng, không parse theo độ dài/prefix. Thời gian đơn và thời gian tạo giữ riêng.

#### KVSourceItems
- `kv_item_id: ID [PK]`; `kv_order_id: ID [FK → KVSourceOrders.kv_order_id, REQ]`.
- `source_item_id: TEXT [REQ]` – identity ổn định nội bộ của dòng nguồn; ưu tiên ID dòng từ KV, nếu không có thì dùng fingerprint `FP1` có version thuật toán. Nếu nhiều dòng trùng fingerprint hoặc không ghép duy nhất được khi dữ liệu thay đổi, import bị chặn để đối soát thủ công.
- `source_line_id_raw: TEXT [OPT]` – ID dòng nguyên bản nếu nguồn có; `identity_method: TEXT [REQ]` – SOURCE_ID/FINGERPRINT/MANUAL_MATCH; `identity_confidence: DECIMAL [OPT]`.
- `source_product_id: TEXT [OPT]`; `source_sku: TEXT [OPT]`; `source_product_name: TEXT [OPT]`.
- `source_quantity: DECIMAL [REQ]`; `source_unit: TEXT [OPT]`; `source_unit_price: DECIMAL(18,2) [OPT]`; `source_sell_price: DECIMAL(18,2) [OPT]`; `source_line_total: MONEY [OPT]`.
- `raw_item_json: JSON [REQ]`; `payload_hash: TEXT [REQ]`; `source_file_id: ID [FK → KVSourceFiles.source_file_id, OPT]`; `source_row_number: INT [OPT]`.
- `order_line_uid: ID [UK, REQ]` – ID nội bộ bất biến, tái sử dụng khi nhận diện đúng dòng qua các lần nhập.
- Unique composite `kv_order_id + source_item_id` cho mọi dòng sau khi đã gán identity nội bộ ổn định. Nếu fingerprint không đủ phân biệt các dòng trùng SKU, đưa vào hàng chờ đối soát thủ công, không tự gộp.
- Không tính lại thành tiền nguồn từ Qty × đơn giá; giữ nguyên giá trị nguồn.

#### KVSourceOrderVersions
- `version_id: ID [PK]`; `kv_order_id: ID [FK → KVSourceOrders.kv_order_id, REQ]`.
- `version_number: INT [REQ]`; `payload_json: JSON [REQ]`; `payload_hash: TEXT [REQ]`.
- `captured_at: TS [REQ]`; `change_type: TEXT [REQ]` – FIRST_IMPORT/UPDATE.
- `import_batch_id: ID [FK → KVImportBatches.import_batch_id, REQ]`; `source_file_id: ID [FK → KVSourceFiles.source_file_id, OPT]`; `captured_by: ID [FK → Users.user_id, OPT]`.
- Unique composite: `kv_order_id + version_number`.
- Tạo version đầu ở lần import đầu; sau đó chỉ append khi hash payload chuẩn hóa thay đổi. Hash không đổi: cập nhật last_seen_batch_id/last_imported_at, không tạo version REIMPORT. Không xóa version cũ.

#### KVSourceItemVersions
- `item_version_id: ID [PK]`; `kv_item_id: ID [FK → KVSourceItems.kv_item_id, REQ]`.
- `version_number: INT [REQ]`; `payload_json: JSON [REQ]`; `payload_hash: TEXT [REQ]`.
- `captured_at: TS [REQ]`; `change_type: TEXT [REQ]` – FIRST_IMPORT/UPDATE.
- `import_batch_id: ID [FK → KVImportBatches.import_batch_id, REQ]`; `source_file_id: ID [FK → KVSourceFiles.source_file_id, OPT]`.
- Unique composite `kv_item_id + version_number`; chỉ tạo khi hash dòng thay đổi.


#### KVSourceCustomers
- `kv_customer_id: ID [PK]`; `source_system: TEXT [REQ, default KIOTVIET]`; `source_scope_code: TEXT [REQ, default MN_PPTANSAIGON]`.
- `source_customer_id: TEXT [OPT]` – ID khách hàng nguồn nếu file/API cung cấp; `source_customer_code: TEXT [REQ]` – mã khách hàng KiotViet, lưu TEXT nguyên dạng.
- `source_customer_type: TEXT [OPT]`; `source_created_branch: TEXT [OPT]`; `source_customer_name: TEXT [REQ]`; `source_phone: TEXT [OPT]`.
- `source_address: TEXT [OPT]`; `source_delivery_area: TEXT [OPT]`; `source_ward: TEXT [OPT]`; `source_birth_date: TEXT [OPT]`; `source_gender: TEXT [OPT]`.
- `source_email: TEXT [OPT]`; `source_facebook: TEXT [OPT]`; `source_customer_group: TEXT [OPT]`; `source_note: TEXT [OPT]`.
- `source_invoice_data_json: JSON [OPT]` – nhóm trường xuất hóa đơn (người mua, công ty, địa chỉ, tỉnh/phường, MST, CCCD/CMND, hộ chiếu, mã đơn vị quan hệ ngân sách, email, điện thoại, ngân hàng, số tài khoản); hạn chế quyền xem vì có dữ liệu cá nhân/nhạy cảm.
- `current_payload_json: JSON [REQ]`; `current_payload_hash: TEXT [REQ]`; `current_version_id: ID [FK → KVSourceCustomerVersions.version_id, OPT]`.
- `first_imported_at: TS [REQ]`; `last_imported_at: TS [REQ]`; `last_seen_batch_id: ID [FK → KVImportBatches.import_batch_id, OPT]`; `source_file_id: ID [FK → KVSourceFiles.source_file_id, OPT]`; `source_row_number: INT [OPT]`.
- Unique composite: `source_system + source_scope_code + source_customer_code`. Chỉ nhập khách thuộc scope `MN_PPTANSAIGON`; dữ liệu nguồn được bảo toàn, không cập nhật ngược KiotViet.
- Các số liệu nguồn như nợ hiện tại, tổng bán, tổng bán trừ trả hàng và trạng thái phải giữ trong payload gốc/field tham chiếu; không ghi vào CustomerLedger và không xem là sổ kế toán nội bộ.

**Mapping 35 cột trong file khách hàng mẫu**

File đã kiểm tra: `DanhSachKhachHang_KV26112026-185832-785.xlsx`; sheet `DanhSachKhachHang_KV26112026-18`; 6 dòng dữ liệu, 35 cột. Cả 6 dòng mẫu có `Chi nhánh tạo = MN_PPTANSAIGON`. Đây là profile của file mẫu, không phải khẳng định về mọi lần xuất sau này.

| # | Header nguồn nguyên văn | Trường chuẩn đích |
|---:|---|---|
| 1 | Loại khách | `source_customer_type` |
| 2 | Chi nhánh tạo | `source_created_branch` |
| 3 | Mã khách hàng | `source_customer_code` |
| 4 | Tên khách hàng | `source_customer_name` |
| 5 | Điện thoại | `source_phone` |
| 6 | Địa chỉ | `source_address` |
| 7 | Khu vực giao hàng | `source_delivery_area` |
| 8 | Phường/Xã | `source_ward` |
| 9 | Ngày sinh | `source_birth_date` |
| 10 | Giới tính | `source_gender` |
| 11 | Email | `source_email` |
| 12 | Facebook | `source_facebook` |
| 13 | Nhóm khách hàng | `source_customer_group` |
| 14 | Ghi chú | `source_note` |
| 15 | Tên người mua (xuất HĐ) | `source_invoice_data_json.buyer_name` |
| 16 | Tên công ty (xuất HĐ) | `source_invoice_data_json.company_name` |
| 17 | Địa chỉ chi tiết (xuất HĐ) | `source_invoice_data_json.address` |
| 18 | Tỉnh/Thành phố (xuất HĐ) | `source_invoice_data_json.province` |
| 19 | Phường/Xã (xuất HĐ) | `source_invoice_data_json.ward` |
| 20 | MST (xuất HĐ) | `source_invoice_data_json.tax_code` |
| 21 | Số CCCD/CMND (xuất HĐ) | `source_invoice_data_json.national_id` |
| 22 | Số hộ chiếu (xuất HĐ) | `source_invoice_data_json.passport_number` |
| 23 | MSĐVCQHVNS (xuất HĐ) | `source_invoice_data_json.budget_unit_code` |
| 24 | Email (xuất HĐ) | `source_invoice_data_json.email` |
| 25 | SĐT (xuất HĐ) | `source_invoice_data_json.phone` |
| 26 | Ngân hàng (xuất HĐ) | `source_invoice_data_json.bank_name` |
| 27 | Số TK ngân hàng (xuất HĐ) | `source_invoice_data_json.bank_account_number` |
| 28 | Người phụ trách | `source_assigned_staff_name` |
| 29 | Người tạo | `source_creator_name` |
| 30 | Ngày tạo | `source_created_at_raw` |
| 31 | Ngày giao dịch cuối | `source_last_transaction_at_raw` |
| 32 | Nợ cần thu hiện tại | `source_current_receivable` |
| 33 | Tổng bán | `source_total_sales` |
| 34 | Tổng bán trừ trả hàng | `source_net_sales_after_returns` |
| 35 | Trạng thái | `source_status` |

- Cột mã, điện thoại, MST, CCCD/CMND, hộ chiếu, mã đơn vị và số tài khoản ngân hàng phải được giữ dạng TEXT trong payload nguồn; không ép sang số.
- Hai trường ngày tạo/giao dịch cuối giữ raw trước; chỉ parse sang timestamp sau khi xác minh format và timezone.
- Các trường xuất hóa đơn được gom trong JSON để bảo toàn nhóm dữ liệu; giới hạn quyền xem và chỉ sử dụng khi có mục đích nghiệp vụ phù hợp.
- Số dư nợ và tổng bán là chỉ số tham chiếu từ KiotViet, không tự động ghi vào CustomerLedger hoặc thay thế công nợ nội bộ.

#### KVSourceCustomerVersions
- `version_id: ID [PK]`; `kv_customer_id: ID [FK → KVSourceCustomers.kv_customer_id, REQ]`; `version_number: INT [REQ]`.
- `payload_json: JSON [REQ]`; `payload_hash: TEXT [REQ]`; `captured_at: TS [REQ]`; `change_type: TEXT [REQ]` – FIRST_IMPORT/UPDATE.
- `import_batch_id: ID [FK → KVImportBatches.import_batch_id, REQ]`; `source_file_id: ID [FK → KVSourceFiles.source_file_id, OPT]`; `captured_by: ID [FK → Users.user_id, OPT]`.
- Unique composite: `kv_customer_id + version_number`. Chỉ append version đầu tiên khi import mới và các version tiếp theo khi payload chuẩn hóa thay đổi. Nếu hash không đổi, chỉ cập nhật last_seen_batch_id/last_imported_at; không tạo version mới.

#### KVCustomerLinks
- `customer_link_id: ID [PK]`; `kv_customer_id: ID [FK → KVSourceCustomers.kv_customer_id, REQ]`; `customer_id: ID [FK → Customers.customer_id, REQ]`.
- `link_status: TEXT [REQ]` – PENDING/APPROVED/REJECTED/REVOKED.
- `match_method: TEXT [REQ]` – MANUAL/PHONE/TAX_CODE/NAME_ADDRESS/OTHER; `match_confidence: DECIMAL [OPT]`; `review_note: TEXT [OPT]`.
- `reviewed_by: ID [FK → Users.user_id, OPT]`; `reviewed_at: TS [OPT]`; `created_at: TS [REQ]`; `created_by: ID [FK → Users.user_id, OPT]`; `revoked_at: TS [OPT]`; `revoked_by: ID [FK → Users.user_id, OPT]`.
- Mỗi bản ghi khách nguồn chỉ có tối đa một liên kết APPROVED tại một thời điểm; nhiều khách nguồn có thể liên kết cùng một hồ sơ CRM khi đã xác minh là cùng khách. Liên kết APPROVED bắt buộc có người duyệt và thời điểm duyệt.
- Tự động dò trùng chỉ tạo gợi ý/PENDING; không tự động hợp nhất hồ sơ CRM, không tự chuyển nhóm khách, giá, Sales owner hoặc công nợ.

#### KVFieldMappings
- `field_mapping_id: ID [PK]`; `source_system: TEXT [REQ]`; `source_scope_code: TEXT [REQ]`.
- `source_header_exact: TEXT [REQ]`; `source_column_position: INT [REQ]` – vị trí 1-based trong sheet, giúp phân biệt header trùng; `target_field: TEXT [REQ]`; `target_data_type: TEXT [REQ]`.
- `created_by: ID [FK → Users.user_id, OPT]`; `updated_by: ID [FK → Users.user_id, OPT]`.
- `transform_rule: TEXT [OPT]`; `validation_rule: TEXT [OPT]`; `is_required: BOOL [REQ]`.
- `valid_from: TS [REQ]`; `valid_to: TS [OPT]`; `mapping_status: TEXT [REQ]` – DRAFT/VERIFIED/RETIRED.
- Một source header chỉ có một mapping VERIFIED đang hiệu lực trong cùng source scope. Phải đối chiếu chính xác đủ 39 header thực tế; không đoán tên cột gốc.

**Danh mục 39 trường chuẩn đích (canonical fields)**

Các tên dưới đây là tên trường nội bộ đã chuẩn hóa, không khẳng định là tiêu đề cột nguyên văn trong file XLSX. Khi triển khai phải map từng header gốc vào một trường đích; header không rõ nghĩa phải để DRAFT và yêu cầu xác minh.

| # | Trường chuẩn | Kiểu dữ liệu | Quy tắc |
|---:|---|---|---|
| 1 | `kv_order_code` | TEXT | Mã đơn nguồn; giữ nguyên định dạng, không parse độ dài |
| 2 | `kv_invoice_code` | TEXT | Mã hóa đơn nguồn; hiện có thể trống |
| 3 | `kv_order_time` | TS/TEXT raw | Thời gian của đơn; giữ riêng với thời gian tạo |
| 4 | `kv_created_at` | TS/TEXT raw | Thời gian tạo bản ghi/phiếu theo nguồn |
| 5 | `kv_delivery_time` | TS/TEXT raw | Thời gian giao hàng; hiện có thể trống |
| 6 | `kv_order_status` | TEXT | Trạng thái nguồn, ví dụ Phiếu tạm |
| 7 | `kv_handling_branch` | TEXT | Chi nhánh xử lý |
| 8 | `kv_created_branch` | TEXT | Chi nhánh tạo |
| 9 | `kv_sales_channel` | TEXT | Kênh bán hàng |
| 10 | `kv_receiver_name` | TEXT | Tên người nhận |
| 11 | `kv_creator_name` | TEXT | Tên người tạo |
| 12 | `kv_customer_code` | TEXT | Mã khách hàng KV; chỉ tham chiếu nguồn |
| 13 | `kv_customer_name` | TEXT | Tên khách hàng KV; không tự tạo Customer nội bộ |
| 14 | `kv_customer_phone` | TEXT | Điện thoại dạng chuỗi; không tự thêm số 0 |
| 15 | `kv_customer_address` | TEXT | Địa chỉ khách theo nguồn |
| 16 | `kv_customer_area` | TEXT | Ánh xạ nguyên văn từ `Khu vực (Khách hàng)`; không tự suy thành tỉnh/quận |
| 17 | `kv_customer_ward` | TEXT | Phường/xã; có thể thiếu |
| 18 | `kv_sku_code` | TEXT | Mã SKU nguồn |
| 19 | `kv_barcode` | TEXT | Barcode; giữ số 0 đầu |
| 20 | `kv_product_name` | TEXT | Tên hàng raw; không trim trường nguồn |
| 21 | `kv_brand_name` | TEXT | Thương hiệu nguồn |
| 22 | `kv_uom` | TEXT | Đơn vị tính |
| 23 | `kv_item_note` | TEXT | Ghi chú dòng hàng raw |
| 24 | `kv_qty` | DECIMAL | Số lượng; hỗ trợ phần lẻ nếu nguồn có |
| 25 | `kv_unit_price` | DECIMAL(18,2) | Đơn giá nguồn; không tự đổi thành MONEY nguyên |
| 26 | `kv_sell_price` | DECIMAL(18,2) | Giá bán/giá áp dụng từ nguồn |
| 27 | `kv_item_discount_pct` | DECIMAL(9,4) | Tỷ lệ chiết khấu dòng |
| 28 | `kv_item_discount_amt` | MONEY | Tiền chiết khấu dòng |
| 29 | `kv_line_total` | MONEY | Thành tiền dòng; giữ đúng số nguồn, không tự tính lại |
| 30 | `kv_order_subtotal` | MONEY | Tổng tiền hàng cấp đơn |
| 31 | `kv_order_discount_amt` | MONEY | Chiết khấu cấp đơn |
| 32 | `kv_amount_due` | MONEY | Khách cần trả theo nguồn |
| 33 | `kv_amount_paid` | MONEY | Đã thanh toán theo nguồn; không ghi công nợ khách nội bộ |
| 34 | `kv_pay_cash` | MONEY | Thanh toán tiền mặt theo nguồn |
| 35 | `kv_pay_card` | MONEY | Thanh toán thẻ theo nguồn |
| 36 | `kv_pay_transfer` | MONEY | Thanh toán chuyển khoản theo nguồn |
| 37 | `kv_pay_wallet` | MONEY | Thanh toán ví theo nguồn |
| 38 | `kv_pay_points` | INT | Số điểm loyalty khách dùng để thanh toán theo dữ liệu KiotViet; là số lượng điểm, không phải số tiền VND |
| 39 | `kv_order_note` | TEXT | Ghi chú cấp đơn raw; đưa qua KVNoteReviews |

- `kv_order_time`, `kv_created_at`, `kv_delivery_time`: giữ chuỗi raw và giá trị parse riêng; chỉ chuẩn hóa sang timestamp khi xác định được múi giờ/định dạng nguồn.
- `kv_unit_price` và `kv_sell_price` là decimal hai chữ số theo nguồn; `kv_line_total` và các tổng tiền là MONEY VND nguyên theo giá trị nguồn. Không tính lại để ép khớp nếu có sai khác do làm tròn.
- 4 trường có thể trống trong workbook mẫu: `kv_invoice_code`, `kv_delivery_time`, `kv_barcode` và ghi chú hàng hóa phụ thuộc cột tương ứng; trường phường/xã cũng có thể thiếu. Trống không đồng nghĩa xóa trường khỏi schema.
- Tên hàng chuẩn hóa dùng tìm kiếm có thể trim khoảng trắng, nhưng `raw_item_json` và `kv_product_name` nguồn phải giữ nguyên để truy vết.

**Mapping chính thức 39 cột nguồn → 39 trường canonical**

| Cột | Header XLSX nguyên văn | Trường đích | Kiểu dữ liệu nguồn/đích | Có dữ liệu |
|---|---|---|---|---:|
| A | `Chi nhánh xử lý` | `kv_handling_branch` | TEXT | 9/9 |
| B | `Chi nhánh tạo` | `kv_created_branch` | TEXT | 9/9 |
| C | `Mã đặt hàng` | `kv_order_code` | TEXT | 9/9 |
| D | `Mã hóa đơn` | `kv_invoice_code` | TEXT | 0/9 |
| E | `Thời gian` | `kv_order_time` | DATETIME trong XLSX; giữ raw + parse | 9/9 |
| F | `Thời gian tạo` | `kv_created_at` | DATETIME trong XLSX; giữ raw + parse | 9/9 |
| G | `Mã khách hàng` | `kv_customer_code` | TEXT | 9/9 |
| H | `Tên khách hàng` | `kv_customer_name` | TEXT | 9/9 |
| I | `Điện thoại` | `kv_customer_phone` | TEXT | 9/9; giữ số 0 đầu |
| J | `Địa chỉ (Khách hàng)` | `kv_customer_address` | TEXT | 9/9 |
| K | `Khu vực (Khách hàng)` | `kv_customer_area` | TEXT | 9/9 |
| L | `Phường/Xã (Khách hàng)` | `kv_customer_ward` | TEXT | 5/9 |
| M | `Người nhận đặt` | `kv_receiver_name` | TEXT | 9/9 |
| N | `Kênh bán` | `kv_sales_channel` | TEXT | 9/9 |
| O | `Người tạo` | `kv_creator_name` | TEXT | 9/9 |
| P | `Ghi chú` | `kv_order_note` | TEXT | 7/9 |
| Q | `Tổng tiền hàng` | `kv_order_subtotal` | MONEY VND | 9/9 |
| R | `Giảm giá phiếu đặt` | `kv_order_discount_amt` | MONEY VND | 9/9 |
| S | `Khách cần trả` | `kv_amount_due` | MONEY VND | 9/9 |
| T | `Khách đã trả` | `kv_amount_paid` | MONEY VND | 9/9 |
| U | `Tiền mặt` | `kv_pay_cash` | MONEY VND | 9/9 |
| V | `Thẻ` | `kv_pay_card` | MONEY VND | 9/9 |
| W | `ĐVT` | `kv_uom` | TEXT | 9/9 |
| X | `Chuyển khoản` | `kv_pay_transfer` | MONEY VND | 9/9 |
| Y | `Ví` | `kv_pay_wallet` | MONEY VND | 9/9 |
| Z | `Điểm` | `kv_pay_points` | INT – số điểm loyalty đã dùng để thanh toán | 9/9 |
| AA | `Thời gian giao hàng` | `kv_delivery_time` | DATETIME/TEXT raw | 0/9 |
| AB | `Trạng thái` | `kv_order_status` | TEXT | 9/9 |
| AC | `Mã hàng` | `kv_sku_code` | TEXT | 9/9 |
| AD | `Mã vạch` | `kv_barcode` | TEXT | 0/9 |
| AE | `Tên hàng` | `kv_product_name` | TEXT raw; không trim | 9/9 |
| AF | `Thương hiệu` | `kv_brand_name` | TEXT | 9/9 |
| AG | `Ghi chú hàng hóa` | `kv_item_note` | TEXT | 0/9 |
| AH | `Số lượng` | `kv_qty` | DECIMAL | 9/9 |
| AI | `Đơn giá` | `kv_unit_price` | DECIMAL(18,2) | 9/9 |
| AJ | `Giảm giá %` | `kv_item_discount_pct` | DECIMAL(9,4) | 9/9 |
| AK | `Giảm giá` | `kv_item_discount_amt` | MONEY VND | 9/9 |
| AL | `Giá bán` | `kv_sell_price` | DECIMAL(18,2) | 9/9 |
| AM | `Thành tiền` | `kv_line_total` | MONEY VND | 9/9 |

Trạng thái mapping: **VERIFIED về header, vị trí cột, quan hệ nguồn → trường đích và ý nghĩa cột Z theo xác nhận của người quản lý**. Backend 2 importer `services/22_KiotVietOrderImport.gs` khóa chính xác 39 header theo vị trí A:AM; chỉ nhận đơn có `Chi nhánh xử lý` là `MN_PPTANSAIGON`; `Chi nhánh tạo` được lưu raw để đối chiếu, không dùng làm khóa sở hữu. Cột Z `Điểm` được xác định là số điểm loyalty khách dùng để thanh toán; kiểu đích `INT`. Khóa mapping phải lưu cả `source_header_exact` và `source_column_position` (1-based); không chỉ dựa vào tên header. Nếu KiotViet đổi header hoặc thứ tự cột ở lần xuất khác, tạo phiên bản mapping mới và đối soát trước khi import.

**Kết quả kiểm tra workbook mẫu**
- File: `DanhSachChiTietDatHang_KV01122026-090258-777.xlsx`; sheet `DanhSachChiTietDatHang_KV011220`; vùng dữ liệu A1:AM10; 39 header duy nhất, không có header trùng; 9 dòng chi tiết; 6 mã đặt hàng; không có công thức trong vùng dữ liệu.
- Cả 9 dòng thuộc chi nhánh xử lý và chi nhánh tạo `MN_PPTANSAIGON`; trạng thái quan sát được đều là `Phiếu tạm`. Đây chỉ là profile của file mẫu, không phải danh sách trạng thái hợp lệ đầy đủ.
- Phân bổ số dòng theo đơn: `DH066901` (1), `DH066900` (3), `DHO1796012411612` (1), `DH066899` (1), `DH066887` (2), `DH066886` (1). Mã đơn có độ dài/định dạng khác nhau; lưu TEXT nguyên dạng, không parse theo prefix hoặc độ dài.
- Tổng `Thành tiền` dòng khớp `Tổng tiền hàng` và `Khách cần trả` ở cả 6 đơn; chênh lệch bằng 0 trong mẫu. Đây là kiểm tra đối soát, không phải chỉ thị tính lại `kv_line_total` từ số lượng × đơn giá.
- Các cột hoàn toàn trống trong 9 dòng: D `Mã hóa đơn`, AA `Thời gian giao hàng`, AD `Mã vạch`, AG `Ghi chú hàng hóa`. Cột L `Phường/Xã (Khách hàng)` có dữ liệu 5/9 dòng; cột P `Ghi chú` có dữ liệu 7/9 dòng.
- **Đính chính kiểu dữ liệu điện thoại:** trong workbook vừa kiểm tra, cả 9 giá trị cột I đều là chuỗi văn bản (`str`) và giữ số 0 đầu (ví dụ `0886468660`, `0356133601`). Mapping `kv_customer_phone` là TEXT; không có bằng chứng trong workbook này rằng số 0 đầu đã bị mất. Quy tắc tổng quát vẫn là không tự thêm hoặc xóa số 0 khi chưa có nguồn xác minh.
- `Thời gian` và `Thời gian tạo` là hai cột datetime riêng. Chênh lệch quan sát từ 0,13 giây đến 355,64 giây; riêng mã `DHO1796012411612` chênh 355,64 giây. Không gộp hoặc ghi đè hai mốc.
- `Đơn giá` và `Giá bán` có giá trị nguyên hoặc thập phân, độ chính xác quan sát tối đa 2 chữ số; `Thành tiền` là số nguyên VND. Giữ đúng giá trị nguồn và kiểu canonical tương ứng.
- 9/9 giá trị `Tên hàng` có khoảng trắng ở cuối. Giữ nguyên `kv_product_name` và `raw_item_json`; chỉ tạo trường chuẩn hóa riêng phục vụ tìm kiếm.
- 7/9 dòng có nội dung ở cột `Ghi chú` (P), mapping vào `kv_order_note` và chuyển qua `KVNoteReviews` với `note_scope=ORDER_NOTE`. Cột `Ghi chú hàng hóa` (AG) hiện trống; nếu có dữ liệu ở file khác, mapping vào `kv_item_note` với `note_scope=ITEM_NOTE`. Không nhầm hai phạm vi ghi chú.
- Các cột thanh toán T–Z hiện đều bằng 0 trong mẫu; điều này không cho phép suy luận mọi đơn hàng tương lai đều chưa thanh toán. Theo xác nhận nghiệp vụ, cột Z `Điểm` là số điểm loyalty khách dùng để thanh toán, kiểu đích `INT`. Đây chỉ là dữ liệu thanh toán được KiotViet ghi nhận; không tự tạo bút toán trừ điểm trong `PointTransactions` nội bộ và không thay thế sổ điểm loyalty của hệ thống.
- `kv_customer_area` ánh xạ chính xác từ header `Khu vực (Khách hàng)`, không tự diễn giải thành tỉnh/quận. `kv_customer_ward` ánh xạ từ `Phường/Xã (Khách hàng)` và được phép null.
- Các giá trị datetime trong workbook được đọc là datetime Excel; khi nhập phải giữ giá trị raw và chỉ chuẩn hóa timestamp sau khi xác định múi giờ/ý nghĩa thời gian nguồn.

#### KVNoteReviews
- `note_review_id: ID [PK]`; `kv_order_id: ID [FK → KVSourceOrders.kv_order_id, REQ]`; `kv_item_id: ID [FK → KVSourceItems.kv_item_id, OPT]`.
- `note_scope: TEXT [REQ]` – ORDER_NOTE/ITEM_NOTE; `raw_note_text: TEXT [REQ]`.
- `suggested_category: TEXT [OPT]`; `suggested_entities_json: JSON [OPT]`; `classifier_version: TEXT [OPT]`; `confidence_score: DECIMAL [OPT]`.
- `review_status: TEXT [REQ]` – PENDING/APPROVED/REJECTED/NEEDS_CLARIFICATION.
- `reviewed_by: ID [FK → Users.user_id, OPT]`; `reviewed_at: TS [OPT]`; `review_note: TEXT [OPT]`.
- `approved_action_json: JSON [OPT]`; `applied_at: TS [OPT]`; `applied_reference_type: TEXT [OPT]`; `applied_reference_id: ID/TEXT [OPT]`.
- `supersedes_review_id: ID [FK → KVNoteReviews.note_review_id, OPT]`.
- Classifier chỉ tạo gợi ý. Chỉ APPROVED mới được chuyển thành lệnh nghiệp vụ; ghi chú đổi thì tạo review mới, không ghi đè quyết định cũ.

### 4.6. Cam kết hàng chờ về, phân bổ và tồn kho

#### InboundReservations
- `inbound_reservation_id: ID [PK]`; `kv_item_id: ID [FK → KVSourceItems.kv_item_id, REQ]`.
- `order_item_id: ID [FK → SalesOrderItems.order_item_id, REQ]`.
- `quantity_committed: DECIMAL [REQ]`; `quantity_received_linked: DECIMAL [REQ, default 0]`.
- `reservation_status: TEXT [REQ]` – ACTIVE/PARTIAL/CONVERTED/RELEASED/CANCELLED.
- `created_at: TS [REQ]`; `created_by: ID [FK → Users.user_id, OPT]`; `released_at: TS [OPT]`; `reason: TEXT [OPT]`.
- Chỉ biểu diễn cam kết hàng chờ về. Không được đưa vào tồn kho khả dụng hoặc shipment.

#### Allocations
- `allocation_id: ID [PK]`; `receipt_item_id: ID [FK → StockReceiptItems.receipt_item_id, REQ]`.
- `order_item_id: ID [FK → SalesOrderItems.order_item_id, REQ]`.
- `quantity_allocated: DECIMAL [REQ]`; `quantity_fulfilled: DECIMAL [REQ, default 0]`; `quantity_released: DECIMAL [REQ, default 0]`.
- `allocation_status: TEXT [REQ]` – RESERVED/PARTIAL/FULFILLED/RELEASED/REVERSED.
- `allocated_at: TS [REQ]`; `allocated_by: ID [FK → Users.user_id, OPT]`; `notes: TEXT [OPT]`.
- Chỉ liên kết tồn thực nhận qua receipt item. Không FK trực tiếp đến KVSourceItems để tránh nhầm hàng chờ về với tồn vật lý. Nguồn KiotViet truy vết qua StockReceiptItems.source_kv_item_id.

#### AllocationEvents
- `allocation_event_id: ID [PK]`; `allocation_id: ID [FK → Allocations.allocation_id, REQ]`.
- `event_type: TEXT [REQ]` – ALLOCATE/RECEIVE/FULFILL/RELEASE/REVERSE/ADJUST.
- `quantity_change: DECIMAL [REQ]`; `quantity_before: DECIMAL [REQ]`; `quantity_after: DECIMAL [REQ]`.
- `reference_type: TEXT [OPT]`; `reference_id: ID [OPT]`; `reason: TEXT [OPT]`.
- `event_at: TS [REQ]`; `event_by: ID [FK → Users.user_id, OPT]`; `event_payload_json: JSON [OPT]`.

#### Warehouses
- `warehouse_id: ID [PK]`; `warehouse_code: TEXT [UK, REQ]`; `warehouse_name: TEXT [REQ]`.
- `address_text: TEXT [REQ]`; `latitude: DECIMAL [OPT]`; `longitude: DECIMAL [OPT]`.
- `manager_user_id: ID [FK → Users.user_id, OPT]`; `status: TEXT [REQ]`.

#### StockReceipts
- `receipt_id: ID [PK]`; `receipt_code: TEXT [UK, REQ]`; `warehouse_id: ID [FK → Warehouses.warehouse_id, REQ]`.
- `source_type: TEXT [REQ]` – KV_ORDER/PURCHASE/RETURN/ADJUSTMENT.
- `source_reference_id: TEXT [OPT]`; `received_at: TS [OPT]`; `received_by: ID [FK → Users.user_id, OPT]`.
- `checked_by: ID [FK → Users.user_id, OPT]`; `receipt_status: TEXT [REQ]`; `notes: TEXT [OPT]`.

#### StockReceiptItems
- `receipt_item_id: ID [PK]`; `receipt_id: ID [FK → StockReceipts.receipt_id, REQ]`.
- `product_id: ID [FK → Products.product_id, REQ]`; `source_kv_item_id: ID [FK → KVSourceItems.kv_item_id, OPT]`.
- `quantity_expected: DECIMAL [REQ]`; `quantity_received: DECIMAL [REQ]`; `quantity_damaged: DECIMAL [REQ]`; `quantity_rejected: DECIMAL [REQ]`.
- `unit_id: ID [FK → Units.unit_id, REQ]`; `notes: TEXT [OPT]`.
- Chỉ quantity_received được chấp nhận sau xác nhận mới tạo movement tăng tồn; damaged/rejected không tăng tồn khả dụng.

#### StockMovements
- `movement_id: ID [PK]`; `warehouse_id: ID [FK → Warehouses.warehouse_id, REQ]`; `product_id: ID [FK → Products.product_id, REQ]`.
- `movement_type: TEXT [REQ]` – RECEIPT/ISSUE/RETURN/DAMAGE/ADJUSTMENT.
- `quantity_change: DECIMAL [REQ, signed]`; `quantity_before: DECIMAL [REQ]`; `quantity_after: DECIMAL [REQ]`.
- `reference_type: TEXT [REQ]`; `reference_id: ID [REQ]`; `movement_at: TS [REQ]`; `performed_by: ID [FK → Users.user_id, OPT]`; `reason: TEXT [OPT]`.
- Reserve/release không làm thay đổi tồn vật lý; không ghi movement giả cho cam kết hàng chờ về. Allocations là liên kết nguồn phiếu nhập → dòng đơn; StockReservations là mirror theo kho/sản phẩm/dòng đơn. Khi tính khả dụng, không cộng trùng hai bảng.

#### StockReservations
- `stock_reservation_id: ID [PK]`; `warehouse_id: ID [FK → Warehouses.warehouse_id, REQ]`.
- `product_id: ID [FK → Products.product_id, REQ]`; `order_item_id: ID [FK → SalesOrderItems.order_item_id, REQ]`.
- `quantity_reserved: DECIMAL [REQ]`; `quantity_fulfilled: DECIMAL [REQ, default 0]`; `quantity_released: DECIMAL [REQ, default 0]`.
- `reserved_at: TS [REQ]`; `reserved_by: ID [FK → Users.user_id, OPT]`; `released_at: TS [OPT]`.
- `reservation_status: TEXT [REQ]` – ACTIVE/PARTIAL/RELEASED/FULFILLED.
- Tổng giữ chỗ đang hiệu lực không được vượt tồn thực khả dụng tại thời điểm commit; thao tác phân bổ chạy dưới ScriptLock và dùng primitive write không khóa lồng nhau. Đây là tuần tự hóa ghi, không phải transaction ACID.

#### StockAdjustmentRequests
- `adjustment_request_id: ID [PK]`; `adjustment_code: TEXT [UK, REQ]`; `warehouse_id: ID [FK → Warehouses.warehouse_id, REQ]`.
- `product_id: ID [FK → Products.product_id, REQ]`; `unit_id: ID [FK → Units.unit_id, REQ]`; `quantity_change: DECIMAL [REQ, signed, non-zero]`.
- `reason: TEXT [REQ]`; `request_status: TEXT [REQ]` – REQUESTED/APPROVED/REJECTED/APPLIED.
- `requested_by: ID [FK → Users.user_id, REQ]`; `requested_at: TS [REQ]`; `reviewed_by: ID [FK → Users.user_id, OPT]`; `reviewed_at: TS [OPT]`.
- `review_note: TEXT [OPT]`; `applied_movement_id: ID [FK → StockMovements.movement_id, OPT]`; `applied_at: TS [OPT]`.
- Người tạo không được tự duyệt. Chỉ Admin duyệt; điều chỉnh âm không được làm tồn vật lý thấp hơn lượng đang giữ chỗ. Khi áp dụng mới tạo StockMovement ADJUSTMENT.

### 4.7. Phương tiện, chuyến giao và GPS

#### Vehicles
- `vehicle_id: ID [PK]`; `vehicle_code: TEXT [UK, REQ]`; `license_plate: TEXT [OPT]`.
- `vehicle_type: TEXT [REQ]`; `payload_capacity_kg: DECIMAL [REQ]`; `volume_capacity_m3: DECIMAL [OPT]`.
- `status: TEXT [REQ]`; `notes: TEXT [OPT]`.

#### Shipments
- `shipment_id: ID [PK]`; `shipment_code: TEXT [UK, REQ]`; `warehouse_id: ID [FK → Warehouses.warehouse_id, REQ]`.
- `vehicle_id: ID [FK → Vehicles.vehicle_id, REQ]`; `driver_user_id: ID [FK → Users.user_id, REQ]`.
- `planned_departure_at: TS [OPT]`; `actual_departure_at: TS [OPT]`; `planned_return_at: TS [OPT]`; `actual_return_at: TS [OPT]`.
- `total_weight_kg: DECIMAL [REQ]`; `route_json: JSON [OPT]`; `shipment_status: TEXT [REQ]`.
- `gps_share_started_at: TS [OPT]`; `gps_share_ended_at: TS [OPT]`; `created_by: ID [FK → Users.user_id, REQ]`.

#### ShipmentItems
- `shipment_item_id: ID [PK]`; `shipment_id: ID [FK → Shipments.shipment_id, REQ]`.
- `sales_order_id: ID [FK → SalesOrders.sales_order_id, REQ]`; `order_item_id: ID [FK → SalesOrderItems.order_item_id, REQ]`.
- `quantity_loaded: DECIMAL [REQ]`; `quantity_delivered: DECIMAL [REQ]`; `quantity_failed: DECIMAL [REQ]`; `quantity_returned: DECIMAL [REQ]`.
- `delivery_status: TEXT [REQ]`; `notes: TEXT [OPT]`.
- `quantity_returned` là phần con của `quantity_failed`, biểu diễn hàng thất bại đã thực sự trả về kho; không cộng vào `SalesOrderItems.quantity_returned` (đó là hàng khách trả sau bán).

#### ShipmentEvents
- `shipment_event_id: ID [PK]`; `shipment_id: ID [FK → Shipments.shipment_id, REQ]`; `shipment_item_id: ID [FK → ShipmentItems.shipment_item_id, OPT]`.
- `event_type: TEXT [REQ]`; `old_value_json: JSON [OPT]`; `new_value_json: JSON [OPT]`; `event_payload_json: JSON [OPT]`.
- `event_at: TS [REQ]`; `event_by: ID [FK → Users.user_id, OPT]`; `reason: TEXT [OPT]`.
- Append-only. Ghi nhận tạo chuyến, phân công, xuất kho/khởi hành, kết quả giao, bằng chứng, hủy và đóng chuyến.

#### DeliveryProofs
- `proof_id: ID [PK]`; `shipment_item_id: ID [FK → ShipmentItems.shipment_item_id, REQ]`.
- `proof_type: TEXT [REQ]` – PHOTO/SIGNATURE/GPS/CASH_CONFIRMATION/CREDIT_ACKNOWLEDGEMENT.
- `file_id: ID [FK → Files.file_id, OPT]`; `latitude: DECIMAL [OPT]`; `longitude: DECIMAL [OPT]`.
- `captured_at: TS [REQ]`; `captured_by: ID [FK → Users.user_id, OPT]`; `customer_confirmed_by: TEXT [OPT]`; `note: TEXT [OPT]`.

#### DriverLocationLogs
- `location_log_id: ID [PK]`; `shipment_id: ID [FK → Shipments.shipment_id, REQ]`.
- `driver_user_id: ID [FK → Users.user_id, REQ]`; `latitude: DECIMAL [REQ]`; `longitude: DECIMAL [REQ]`.
- `accuracy_m: DECIMAL [OPT]`; `recorded_at: TS [REQ]`.
- Chỉ thu trong thời gian chia sẻ được cho phép; áp dụng thời hạn lưu và quyền truy cập hạn chế.
- Delivery service chỉ xuất kho khi có Allocation/StockReservation đủ tại kho; dispatch tạo StockMovement ISSUE. Khi hàng giao thất bại được trả về, ghi StockMovement RETURN và mở lại phần Allocation tương ứng. GPS chỉ nhận từ tài xế đang được phân công trong cửa sổ chia sẻ.

### 4.8. Thu tiền, công nợ, VAT và loyalty

#### Receipts
- `receipt_id: ID [PK]`; `receipt_code: TEXT [UK, REQ]`; `customer_id: ID [FK → Customers.customer_id, REQ]`.
- `received_by: ID [FK → Users.user_id, REQ]`; `received_at: TS [REQ]`; `payment_method: TEXT [REQ]`.
- `amount: MONEY [REQ]`; `transaction_reference: TEXT [OPT]`; `receipt_status: TEXT [REQ]`; `notes: TEXT [OPT]`.

#### ReceiptAllocations
- `receipt_allocation_id: ID [PK]`; `receipt_id: ID [FK → Receipts.receipt_id, REQ]`.
- `sales_order_id: ID [FK → SalesOrders.sales_order_id, REQ]`; `allocated_amount: MONEY [REQ]`.
- `allocated_at: TS [REQ]`; `allocated_by: ID [FK → Users.user_id, OPT]`; `status: TEXT [REQ]`.

#### PaymentEvents
- `payment_event_id: ID [PK]`; `receipt_id: ID [FK → Receipts.receipt_id, REQ]`.
- `event_type: TEXT [REQ]` – RECEIVED/CONFIRMED/REVERSED/REFUNDED/ADJUSTED.
- `amount_change: MONEY [REQ]`; `old_value_json: JSON [OPT]`; `new_value_json: JSON [OPT]`.
- `event_at: TS [REQ]`; `event_by: ID [FK → Users.user_id, OPT]`; `reason: TEXT [OPT]`.

#### CustomerLedger
- `customer_ledger_id: ID [PK]`; `customer_id: ID [FK → Customers.customer_id, REQ]`.
- `sales_order_id: ID [FK → SalesOrders.sales_order_id, OPT]`; `receipt_id: ID [FK → Receipts.receipt_id, OPT]`.
- `entry_type: TEXT [REQ]` – DEBIT/CREDIT/ADJUSTMENT/REVERSAL.
- `amount: MONEY [REQ]`; `balance_effect: MONEY [REQ, signed]`; `entry_at: TS [REQ]`.
- `reference_type: TEXT [OPT]`; `reference_id: ID [OPT]`; `description: TEXT [OPT]`; `created_by: ID [FK → Users.user_id, OPT]`.

#### SupplierLedger
- `supplier_ledger_id: ID [PK]`; `counterparty_code: TEXT [REQ]`.
- `kv_order_id: ID [FK → KVSourceOrders.kv_order_id, OPT]`; `entry_type: TEXT [REQ]`.
- `amount: MONEY [REQ]`; `balance_effect: MONEY [REQ, signed]`; `entry_at: TS [REQ]`.
- `reference_code: TEXT [OPT]`; `description: TEXT [OPT]`; `created_by: ID [FK → Users.user_id, OPT]`.
- Chỉ ghi nhận nghĩa vụ/công nợ công ty–NPP đã được đối chiếu; không suy ra từ trạng thái thanh toán nguồn một cách mù quáng.

#### VATRequests
- `vat_request_id: ID [PK]`; `request_code: TEXT [UK, REQ]`.
- `sales_order_id: ID [FK → SalesOrders.sales_order_id, REQ]`; `customer_id: ID [FK → Customers.customer_id, REQ]`.
- `requested_by: ID [FK → Users.user_id, OPT]`; `requested_at: TS [REQ]`.
- `tax_name: TEXT [REQ]`; `tax_code: TEXT [REQ]`; `tax_address: TEXT [REQ]`; `tax_email: TEXT [REQ]`.
- `invoice_amount: MONEY [REQ]`; `request_status: TEXT [REQ]`.
- `reviewed_by: ID [FK → Users.user_id, OPT]`; `reviewed_at: TS [OPT]`; `rejection_reason: TEXT [OPT]`.

#### EInvoices
- `e_invoice_id: ID [PK]`; `vat_request_id: ID [FK → VATRequests.vat_request_id, REQ]`.
- `provider_code: TEXT [REQ]`; `provider_invoice_id: TEXT [OPT]`; `invoice_number: TEXT [OPT]`; `invoice_series: TEXT [OPT]`.
- `issued_at: TS [OPT]`; `invoice_amount: MONEY [REQ]`; `invoice_status: TEXT [REQ]`.
- `invoice_url: URL [OPT]`; `sent_to_email_at: TS [OPT]`; `created_by: ID [FK → Users.user_id, OPT]`.

#### PointTransactions
- `point_transaction_id: ID [PK]`; `customer_id: ID [FK → Customers.customer_id, REQ]`.
- `sales_order_id: ID [FK → SalesOrders.sales_order_id, OPT]`; `transaction_type: TEXT [REQ]` – EARN/REDEEM/EXPIRE/REVERSAL/ADJUSTMENT.
- `points_change: INT [REQ, signed]`; `points_before: INT [REQ]`; `points_after: INT [REQ]`.
- `eligible_amount: MONEY [OPT]`; `transaction_at: TS [REQ]`; `reference_id: ID [OPT]`; `reason: TEXT [OPT]`.
- Unique idempotency key theo `sales_order_id + transaction_type + earning_rule_version` cho sự kiện cộng điểm; một đơn không được cộng trùng.
- Chỉ tạo EARN khi giao thành công và đã thanh toán đủ; hoàn/trả sau đó tạo REVERSAL/ADJUSTMENT liên kết giao dịch gốc.

#### RewardCatalog
- `reward_id: ID [PK]`; `reward_code: TEXT [UK, REQ]`; `reward_name: TEXT [REQ]`.
- `reward_type: TEXT [REQ]` – GIFT/VOUCHER/DISCOUNT; `points_required: INT [REQ]`.
- `reward_value: MONEY [REQ]`; `stock_quantity: INT [OPT]`; `valid_from: TS [REQ]`; `valid_to: TS [OPT]`; `status: TEXT [REQ]`.

#### RewardRedemptions
- `redemption_id: ID [PK]`; `redemption_code: TEXT [UK, REQ]`.
- `customer_id: ID [FK → Customers.customer_id, REQ]`; `reward_id: ID [FK → RewardCatalog.reward_id, REQ]`.
- `points_used: INT [REQ]`; `reward_value: MONEY [REQ]`; `redeemed_at: TS [REQ]`.
- `processed_by: ID [FK → Users.user_id, OPT]`; `redemption_status: TEXT [REQ]`; `notes: TEXT [OPT]`.
- Đổi điểm phải tạo PointTransactions loại REDEEM trong cùng quy trình nghiệp vụ; không chỉ trừ số dư cache.

### 4.9. KPI, kiểm toán, thông báo và tệp

#### WorkSchedules
- `schedule_id: ID [PK]`; `user_id: ID [FK → Users.user_id, REQ]`; `work_date: DATE [REQ]`.
- `shift_code: TEXT [OPT]`; `is_working_day: BOOL [REQ]`; `start_time: TEXT [OPT]`; `end_time: TEXT [OPT]`.
- `approved_by: ID [FK → Users.user_id, OPT]`; `schedule_status: TEXT [REQ]`; `notes: TEXT [OPT]`.
- Unique theo `user_id + work_date + shift_code` theo quy tắc ca.

#### SalesBacklog
- `backlog_id: ID [PK]`; `sales_order_id: ID [FK → SalesOrders.sales_order_id, UK, REQ]`.
- `sales_user_id: ID [FK → Users.user_id, REQ]`; `eligible_quantity: DECIMAL [REQ]`; `eligible_cartons: DECIMAL [REQ]`.
- `backlog_status: TEXT [REQ]`; `eligible_at: TS [REQ]`; `submitted_at: TS [OPT]`.
- `submission_batch_id: ID [FK → SubmissionBatches.submission_batch_id, OPT]`.
- Một đơn thực tế chỉ có một backlog record hiện hành; thay đổi số lượng ghi event/audit, không tạo bản ghi backlog trùng.

#### SubmissionBatches
- `submission_batch_id: ID [PK]`; `batch_code: TEXT [UK, REQ]`; `submission_date: DATE [REQ]`.
- `sales_user_id: ID [FK → Users.user_id, OPT]`; `submission_mode: TEXT [REQ]` – INDIVIDUAL/CONSOLIDATED.
- `total_orders: INT [REQ]`; `total_cartons: DECIMAL [REQ]`; `total_quantity: DECIMAL [REQ]`.
- `created_by: ID [FK → Users.user_id, REQ]`; `approved_by: ID [FK → Users.user_id, OPT]`.
- `submitted_at: TS [OPT]`; `batch_status: TEXT [REQ]`; `export_file_url: URL [OPT]`; `notes: TEXT [OPT]`.

#### SubmissionBatchItems
- `submission_item_id: ID [PK]`; `submission_batch_id: ID [FK → SubmissionBatches.submission_batch_id, REQ]`.
- `sales_order_id: ID [FK → SalesOrders.sales_order_id, REQ]`; `sales_user_id: ID [FK → Users.user_id, REQ]`.
- `quantity_submitted: DECIMAL [REQ]`; `cartons_submitted: DECIMAL [REQ]`; `created_at: TS [REQ]`.
- Unique `sales_order_id` trong các batch đã SUBMITTED, trừ adjustment có phê duyệt riêng. Với batch consolidated vẫn lưu Sales gốc từng dòng.

#### AuditLogs
- `audit_log_id: ID [PK]`; `actor_user_id: ID [FK → Users.user_id, OPT]`.
- `module_code: TEXT [REQ]`; `entity_type: TEXT [REQ]`; `entity_id: ID/TEXT [REQ]`.
- `action_code: TEXT [REQ]`; `before_json: JSON [OPT]`; `after_json: JSON [OPT]`.
- `ip_address: TEXT [OPT]`; `user_agent: TEXT [OPT]`; `occurred_at: TS [REQ]`; `reason: TEXT [OPT]`.
- Append-only; hạn chế dữ liệu cá nhân/secret trong before/after payload.

#### Notifications
- `notification_id: ID [PK]`; `user_id: ID [FK → Users.user_id, REQ]`.
- `notification_type: TEXT [REQ]`; `title: TEXT [REQ]`; `message: TEXT [REQ]`.
- `entity_type: TEXT [OPT]`; `entity_id: ID/TEXT [OPT]`.
- `created_at: TS [REQ]`; `read_at: TS [OPT]`; `notification_status: TEXT [REQ]`.

#### Files
- `file_id: ID [PK]`; `file_name: TEXT [REQ]`; `mime_type: TEXT [REQ]`.
- `storage_provider: TEXT [REQ]`; `storage_file_id: TEXT [REQ]`; `file_url: URL [OPT]`.
- `file_size_bytes: INT [OPT]`; `uploaded_by: ID [FK → Users.user_id, OPT]`; `uploaded_at: TS [REQ]`.
- Sheets chỉ lưu metadata; ảnh/chữ ký/tài liệu lưu ở Drive hoặc storage phù hợp, có quyền truy cập hạn chế.

---


### 4.10. Thông báo khuyến mãi, tiếp cận khách hàng và đối soát quyền lợi

#### PromotionNotices
- `notice_id: ID [PK]`; `notice_code: TEXT [REQ]`; `notice_version: INT [REQ]`; unique `notice_code + notice_version`.
- `issuer_name: TEXT [REQ]`; `brand_name: TEXT [OPT]`; `notice_title: TEXT [REQ]`; `notice_date: DATE [OPT]`; `received_at: TS [REQ]`.
- `source_file_id: ID [FK → Files.file_id, OPT]`; `source_checksum: TEXT [REQ]`; `source_format: TEXT [REQ]`; `transcription_text: TEXT [OPT]`.
- `review_status: TEXT [REQ]` – RECEIVED/TRANSCRIBED/NEEDS_REVIEW/APPROVED/SUPERSEDED/REJECTED; reviewer, thời điểm và ghi chú.
- Bản gốc và phiên bản thông báo không bị ghi đè; thông báo điều chỉnh tạo version mới và đánh dấu bản cũ SUPERSEDED.

#### PromotionCampaigns
- `campaign_id: ID [PK]`; `notice_id: ID [FK → PromotionNotices.notice_id, REQ]`; `campaign_code: TEXT [REQ]`; `campaign_version: INT [REQ]`; unique `campaign_code + campaign_version`; `campaign_name: TEXT [REQ]`.
- `campaign_type: TEXT [REQ]` – MEGA_LIVE/FLASH_SALE/HORECA/ORDER_BUNDLE/SEASONAL/LOYALTY_MULTIPLIER/OTHER.
- Lưu đơn vị phát hành/chương trình thành viên, tóm tắt đối tượng, mô tả, độ ưu tiên, trạng thái và mức độ đầy đủ của thể lệ.
- `stacking_mode`: EXCLUSIVE/ALLOW_LIST_ONLY/ALLOW_ALL/UNCONFIRMED. Không suy diễn cộng dồn khi nguồn không nói rõ.
- Chỉ APPROVED mới được dùng để tính quyền lợi tự động; DRAFT/REVIEW không phát hành quyền lợi.

#### PromotionWindows
- Một campaign có nhiều cửa sổ độc lập: ORDER, PAYMENT, DELIVERY, LIVE_EVENT, CLAIM, REDEMPTION.
- `starts_at/ends_at: TS [REQ]`; `timezone: TEXT [REQ]` mặc định Asia/Ho_Chi_Minh; `is_hard_deadline: BOOL`; ghi chú và trích dẫn điều khoản nguồn.
- Không gộp hạn đặt hàng, hạn chuyển tiền và hạn giao thành một khoảng duy nhất.

#### PromotionRules
- `promotion_rule_id: ID [PK]`; `campaign_id: ID [FK]`; `rule_code`, `rule_name`, `rule_type`, `rule_group`, `priority`.
- `conditions_json: JSON [REQ]` chứa điều kiện min/max đơn, số lượng, số loại SKU, số đơn/khách, điều kiện tham gia live/comment/check-in, giới hạn và cách xét theo từng đơn hoặc tổng nhiều đơn.
- `calculation_json: JSON [OPT]` chứa bậc thưởng, tỷ lệ, số lượng tặng, cách làm tròn và trần quyền lợi. Thiếu thể lệ thì để UNCONFIRMED, không tự điền.
- `max_uses_per_customer`, `max_uses_total`, `requires_manual_confirmation`, `source_clause`.

#### PromotionRuleProducts
- Ánh xạ rule với `product_id`, `source_sku`, `source_product_label` hoặc `product_group_code`; `match_mode`: EXACT_SKU/INTERNAL_PRODUCT/PRODUCT_GROUP/SOURCE_LABEL.
- Giữ nguyên tên/mã hàng đúng theo thông báo; không tự đồng nhất mã gần giống nếu chưa có mapping SKU được duyệt.
- Hỗ trợ ngưỡng số lượng theo thùng/hộp và điều kiện cùng loại/cùng nhóm.

#### PromotionBenefits
- Các loại: FREE_GOODS, FIXED_VOUCHER, PERCENT_VOUCHER, DIRECT_DISCOUNT, PRICE_OVERRIDE, POINT_MULTIPLIER, LOTTERY_ENTRY, LIVE_GIFT, OTHER.
- Lưu riêng giá trị, tiền, SKU quà, số lượng, đơn vị, voucher, giới hạn, điều kiện, phương thức thực hiện và nguyên văn điều khoản.
- `is_confirmed: BOOL`; benefit chưa xác minh không tự động cộng vào đơn.

#### PromotionStackingRules
- Ma trận theo cặp `campaign_id + other_campaign_code`; ALLOW/DENY/ALLOW_WITH_LIMIT/UNCONFIRMED, mức ưu tiên, giới hạn và trích dẫn điều khoản.
- Quy tắc ưu tiên: chỉ áp dụng những cặp được nguồn xác nhận; thiếu dữ liệu thì NEEDS_REVIEW. Không dùng một cờ cộng dồn toàn hệ thống.

#### PromotionAudienceRules
- Xác định ALL_CUSTOMERS, CUSTOMER_TYPE, CUSTOMER_TIER, LOYALTY_MEMBER, HORECA, CUSTOMER_LIST hoặc CUSTOM_RULE.
- Hỗ trợ nhóm khách, hạng thành viên, chương trình thành viên do công ty phát hành, danh sách bao gồm/loại trừ và điều kiện bổ sung.
- Tên “VIP Lotus Glass”, “Thành viên Gắn kết Lotus Glass 2026” là membership của chương trình công ty, không mặc định đồng nhất với tier_code nội bộ của NPP.

#### CustomerChannelPreferences
- Một bản ghi theo khách + contact (nếu có) + channel; lưu WEBSITE/IN_APP/ZALO/SMS/EMAIL/PHONE.
- `consent_status`: UNKNOWN/OPTED_IN/OPTED_OUT/RESTRICTED; lưu nguồn, thời điểm đồng ý/thu hồi, kênh ưu tiên, khung giờ yên tĩnh, giới hạn tần suất ngày/tuần và lần liên hệ gần nhất.
- Không gửi chiến dịch chủ động qua kênh cần đồng ý nếu consent là UNKNOWN/OPTED_OUT/RESTRICTED. Thông báo trong tài khoản/website và tác vụ Sales tuân theo phân quyền và cài đặt hệ thống.
- OPTED_IN phải có bằng chứng consent_at và consent_source; việc từ chối phải được tôn trọng ngay ở lần gửi kế tiếp.

#### PromotionDispatches và PromotionDeliveryLogs
- Dispatch lưu campaign, kênh, snapshot đối tượng, lịch gửi, trạng thái và số lượng dự kiến/thành công/thất bại.
- Delivery log append-only theo từng khách, contact, kênh, đích gửi snapshot, nội dung snapshot, lần thử, mã nhà cung cấp, sent/delivered/read/failed và nhân viên xác nhận.
- Kênh gồm WEBSITE, IN_APP, ZALO, SMS, EMAIL, PHONE, SALES_TASK, MANUAL_EXPORT. Nếu chưa có kết nối API Zalo/SMS/email thì hệ thống tạo danh sách và nội dung cho Sales gửi thủ công, không giả lập trạng thái đã gửi.

#### PromotionOrderEvaluations
- Lưu kết quả đánh giá theo campaign và khách, gắn `sales_order_id` nội bộ hoặc `kv_order_id` nguồn; có thể lưu cả hai khi đã đối chiếu.
- Lưu snapshot rule khớp, số lượng/SKU đủ điều kiện, số tiền đủ điều kiện, stacking result, bằng chứng, phiên bản đánh giá và người duyệt.
- Kết quả: ELIGIBLE/INELIGIBLE/PARTIAL/NEEDS_REVIEW/PENDING_SOURCE_CONFIRMATION. Đánh giá mới append version, không xóa lịch sử.

#### PromotionClaims
- Theo dõi quyền lợi cụ thể khách được nhận: quà hàng, voucher, giảm giá, vé bốc thăm, quà live hoặc quyền lợi khác.
- Trạng thái PENDING/RESERVED/APPROVED/FULFILLED/REJECTED/EXPIRED/REVERSED; lưu số lượng, giá trị, thời điểm và bằng chứng thực hiện.
- Chặn cấp trùng theo campaign + khách + rule + đơn/đợt sử dụng; giới hạn mỗi khách và tổng chương trình được kiểm tra ở service nghiệp vụ.

#### LoyaltyPrograms
- Phân biệt `NPP_INTERNAL` với `PLVT_COMPANY` và đơn vị phát hành khác; không gộp số dư điểm hai chương trình.
- Lưu công thức quy đổi, đơn vị tính, sự kiện đủ điều kiện, yêu cầu giao thành công/thanh toán đủ, chính sách đảo điểm khi trả hàng và thời hạn.
- Quy tắc nội bộ đã chốt: 100.000 VND = 1 điểm; tính trên giá trị hàng sau giảm giá, không gồm VAT/phí giao; chỉ ghi điểm khi giao thành công và thanh toán đủ.
- Thông báo PLVT mô tả “nhân đôi giá trị tích lũy” nhưng ảnh/tóm tắt hiện có không nêu công thức quy đổi. Không được mặc định áp dụng công thức nội bộ 100.000 VND = 1 điểm cho chương trình PLVT; tạo cấu hình PLVT_COMPANY ở trạng thái NEEDS_OFFICIAL_RULES đến khi có thể lệ chính thức.

#### Quy tắc khởi tạo từ bộ thông báo PLVT/Lotus Glass đã tổng hợp
- Ghi nhận các mã/đợt: 15.MLT0726; 15.HRCTHU2026; 17.MLT0826; 18.FL190826; 19.MLT0926; 21.FL171026; Chốt Đơn Thần Tốc 12/11/2026; 20.HRC2026; Săn Deal Cực Chất 26/11/2026.
- Thông báo 06/10/2026 về CTKM Horeca và thể lệ chi tiết “Chương trình Gắn kết Lotus Glass 2026” đang thiếu; những điều khoản dẫn chiếu tới hai tài liệu này phải để trạng thái thiếu nguồn.
- Mốc hiệu lực theo bản tổng hợp nhận được ngày 03/12/2026: 20.HRC2026 còn hạn đặt đến 25/12/2026 và hạn giao đến 31/12/2026; Săn Deal 26/11 có hạn giao đến 03/12/2026; các chương trình tháng 7–11 còn lại đã kết thúc theo các mốc được cung cấp. Phải kiểm tra timezone và ngày trên văn bản gốc trước khi kích hoạt gửi.
- Quy định cộng dồn khác nhau theo chương trình: 15.MLT0726, 17.MLT0826, 18.FL190826, 19.MLT0926 và Chốt Đơn Thần Tốc ghi không cộng dồn; 21.FL171026 cho phép cộng với Horeca; Săn Deal 26/11 cho phép cộng với các CTKM khác. Cần xác minh lại đúng điều khoản/mã phiên bản trên bản gốc trước khi cấu hình chính thức.
- Các chương trình Mega Live có điều kiện tham gia live/comment/check-in; không tự cấp quà live chỉ dựa trên giá trị đơn. Cần bằng chứng tham gia hoặc xác nhận thủ công.
- Các điều kiện mua nhiều đơn, giới hạn đơn tối thiểu/tối đa, số loại hàng tối thiểu, số thùng/hộp và hàng tặng cùng loại phải được biểu diễn thành rule riêng, không suy ra từ tổng giá trị đơn đơn lẻ.
- Chương trình tích lũy x2 của PLVT là quyền lợi thuộc chương trình công ty; giữ tách biệt với điểm loyalty nội bộ NPP. Chưa có bảng quy đổi và thể lệ Singapore nên chưa được tính số điểm/điều kiện chuyến đi.

## 5. Ma trận quan hệ khóa ngoại

| Bảng con | Cột FK | Bảng cha | Quy tắc |
|---|---|---|---|
| UserRoles | user_id | Users | Người được gán vai trò |
| UserRoles | role_id | Roles | Vai trò được gán |
| UserRoles | assigned_by/revoked_by | Users | Người cấp/thu hồi |
| RolePermissions | role_id | Roles | Vai trò |
| RolePermissions | permission_id | Permissions | Quyền |
| SystemSettings | updated_by | Users | Người cập nhật |
| Customers | user_id | Users | Tài khoản khách |
| KVSourceCustomers | last_seen_batch_id/source_file_id | KVImportBatches/KVSourceFiles | Dấu vết import khách nguồn |
| KVSourceCustomers | current_version_id | KVSourceCustomerVersions | Version hiện hành; phải thuộc đúng khách nguồn |
| KVSourceCustomerVersions | kv_customer_id | KVSourceCustomers | Lịch sử khách nguồn |
| KVSourceCustomerVersions | import_batch_id/source_file_id/captured_by | KVImportBatches/KVSourceFiles/Users | Batch, file, người nhập |
| KVCustomerLinks | kv_customer_id | KVSourceCustomers | Khách nguồn được đối chiếu |
| KVCustomerLinks | customer_id | Customers | Hồ sơ CRM nội bộ |
| KVCustomerLinks | created_by/reviewed_by/revoked_by | Users | Người tạo/duyệt/thu hồi liên kết |
| Customers | default_address_id | CustomerAddresses | Địa chỉ mặc định; kiểm tra cùng customer |
| CustomerContacts | customer_id | Customers | Liên hệ thuộc khách |
| CustomerAddresses | customer_id | Customers | Địa chỉ thuộc khách |
| SalesAssignments | customer_id | Customers | Khách được phân công |
| SalesAssignments | sales_user_id/assigned_by/ended_by | Users | Sales/người thao tác |
| Categories | parent_category_id | Categories | Danh mục cha |
| Products | category_id | Categories | Danh mục |
| Products | unit_id | Units | Đơn vị cơ sở |
| PriceListItems | price_list_id | PriceLists | Bảng giá |
| PriceListItems | product_id | Products | Sản phẩm |
| PriceListItems | unit_id | Units | Đơn vị |
| TaxRules | product_id | Products | Quy tắc theo sản phẩm |
| SalesOrders | customer_id | Customers | Khách mua |
| SalesOrders | sales_user_id/created_by/cancelled_by | Users | Owner/người tạo/người hủy |
| SalesOrders | address_id | CustomerAddresses | Địa chỉ nguồn; đơn vẫn lưu snapshot |
| SalesOrderItems | sales_order_id | SalesOrders | Dòng thuộc đơn |
| SalesOrderItems | product_id | Products | Sản phẩm nếu còn mapping |
| SalesOrderItems | unit_id | Units | Đơn vị |
| SalesOrderEvents | sales_order_id | SalesOrders | Lịch sử đơn |
| KVSourceOrders | current_version_id | KVSourceOrderVersions | Phiên bản hiện hành |
| KVSourceOrders | last_seen_batch_id | KVImportBatches | Batch nhập gần nhất |
| KVSourceOrders | source_file_id | KVSourceFiles | File nguồn gần nhất |
| KVSourceFiles | import_batch_id | KVImportBatches | File thuộc batch |
| KVSourceFiles | captured_by | Users | Người lưu metadata file |
| KVSourceItems | source_file_id | KVSourceFiles | File chứa dòng nguồn |
| KVSourceItemVersions | kv_item_id | KVSourceItems | Phiên bản dòng nguồn |
| KVSourceItemVersions | import_batch_id | KVImportBatches | Batch tạo version dòng |
| KVSourceItemVersions | source_file_id | KVSourceFiles | File tạo version dòng |
| KVSourceOrderVersions | captured_by | Users | Người import thủ công nếu có |
| KVFieldMappings | created_by/updated_by | Users | Người quản lý mapping nếu có |
| KVNoteReviews | kv_order_id/kv_item_id | KVSourceOrders/KVSourceItems | Ghi chú nguồn được rà soát |
| KVNoteReviews | reviewed_by/supersedes_review_id | Users/KVNoteReviews | Người duyệt và bản review trước |
| KVSourceOrderVersions | kv_order_id | KVSourceOrders | Đơn nguồn |
| KVSourceOrderVersions | import_batch_id | KVImportBatches | Batch tạo version |
| KVSourceItems | kv_order_id | KVSourceOrders | Dòng nguồn |
| InboundReservations | kv_item_id | KVSourceItems | Hàng chờ về nguồn |
| InboundReservations | order_item_id | SalesOrderItems | Nhu cầu đơn bán |
| StockReceipts | warehouse_id | Warehouses | Kho nhận |
| StockReceiptItems | receipt_id | StockReceipts | Phiếu nhập |
| StockReceiptItems | product_id/unit_id | Products/Units | Hàng nhận |
| StockReceiptItems | source_kv_item_id | KVSourceItems | Nguồn KV nếu có |
| Allocations | receipt_item_id | StockReceiptItems | Hàng thực nhận |
| Allocations | order_item_id | SalesOrderItems | Dòng đơn được cấp |
| AllocationEvents | allocation_id | Allocations | Lịch sử phân bổ |
| StockMovements | warehouse_id/product_id | Warehouses/Products | Biến động |
| StockReservations | warehouse_id/product_id | Warehouses/Products | Giữ tồn thực |
| StockReservations | order_item_id | SalesOrderItems | Dòng đơn |
| Shipments | warehouse_id | Warehouses | Kho xuất |
| Shipments | vehicle_id | Vehicles | Xe |
| Shipments | driver_user_id/created_by | Users | Tài xế/người tạo |
| ShipmentItems | shipment_id | Shipments | Chuyến |
| ShipmentItems | sales_order_id/order_item_id | SalesOrders/SalesOrderItems | Đơn/dòng đơn |
| DeliveryProofs | shipment_item_id | ShipmentItems | Bằng chứng giao |
| DeliveryProofs | file_id | Files | Tệp |
| DriverLocationLogs | shipment_id | Shipments | Chuyến |
| DriverLocationLogs | driver_user_id | Users | Tài xế |
| Receipts | customer_id | Customers | Người trả |
| Receipts | received_by | Users | Người nhận tiền |
| ReceiptAllocations | receipt_id | Receipts | Phiếu thu |
| ReceiptAllocations | sales_order_id | SalesOrders | Đơn được thanh toán |
| PaymentEvents | receipt_id | Receipts | Lịch sử thanh toán |
| CustomerLedger | customer_id | Customers | Sổ khách |
| CustomerLedger | sales_order_id/receipt_id | SalesOrders/Receipts | Chứng từ |
| SupplierLedger | kv_order_id | KVSourceOrders | Đơn nguồn công ty |
| VATRequests | sales_order_id | SalesOrders | Đơn xuất VAT |
| VATRequests | customer_id | Customers | Khách yêu cầu |
| VATRequests | requested_by/reviewed_by | Users | Người yêu cầu/duyệt |
| EInvoices | vat_request_id | VATRequests | Yêu cầu VAT |
| PointTransactions | customer_id | Customers | Chủ điểm |
| PointTransactions | sales_order_id | SalesOrders | Đơn phát sinh |
| RewardRedemptions | customer_id | Customers | Khách đổi |
| RewardRedemptions | reward_id | RewardCatalog | Quà |
| WorkSchedules | user_id/approved_by | Users | Sales/người duyệt |
| SalesBacklog | sales_order_id | SalesOrders | Đơn tích lũy |
| SalesBacklog | sales_user_id | Users | Sales gốc |
| SalesBacklog | submission_batch_id | SubmissionBatches | Đợt gửi |
| SubmissionBatches | sales_user_id/created_by/approved_by | Users | Sales/người lập/duyệt |
| SubmissionBatchItems | submission_batch_id | SubmissionBatches | Đợt gửi |
| SubmissionBatchItems | sales_order_id | SalesOrders | Đơn gửi |
| SubmissionBatchItems | sales_user_id | Users | Sales gốc |
| AuditLogs | actor_user_id | Users | Người thao tác |
| Notifications | user_id | Users | Người nhận |
| Files | uploaded_by | Users | Người tải |
| CustomerChannelPreferences | customer_id/contact_id/updated_by | Customers/CustomerContacts/Users | Quyền liên hệ theo kênh |
| PromotionNotices | source_file_id/reviewed_by | Files/Users | Tệp gốc/người duyệt |
| PromotionCampaigns | notice_id/approved_by/created_by | PromotionNotices/Users | Thông báo gốc/người duyệt/người tạo |
| PromotionWindows | campaign_id | PromotionCampaigns | Các cửa sổ hiệu lực |
| PromotionRules | campaign_id/created_by | PromotionCampaigns/Users | Điều kiện chương trình |
| PromotionRuleProducts | promotion_rule_id/product_id | PromotionRules/Products | SKU/sản phẩm áp dụng |
| PromotionBenefits | promotion_rule_id/gift_product_id | PromotionRules/Products | Quyền lợi và hàng tặng |
| PromotionStackingRules | campaign_id | PromotionCampaigns | Quan hệ cộng dồn |
| PromotionAudienceRules | campaign_id | PromotionCampaigns | Đối tượng khách |
| PromotionDispatches | campaign_id/created_by | PromotionCampaigns/Users | Đợt gửi |
| PromotionDeliveryLogs | dispatch_id/campaign_id/customer_id/contact_id/operator_user_id | PromotionDispatches/PromotionCampaigns/Customers/CustomerContacts/Users | Nhật ký gửi từng khách |
| PromotionOrderEvaluations | campaign_id/sales_order_id/kv_order_id/customer_id/reviewed_by | PromotionCampaigns/SalesOrders/KVSourceOrders/Customers/Users | Đối soát quyền lợi |
| PromotionClaims | campaign_id/benefit_id/evaluation_id/customer_id/sales_order_id/fulfilled_by | PromotionCampaigns/PromotionBenefits/PromotionOrderEvaluations/Customers/SalesOrders/Users | Cấp và thực hiện quyền lợi |
| LoyaltyPrograms | source_notice_id | PromotionNotices | Nguồn thể lệ tích lũy |

**Ràng buộc tham chiếu bổ sung:** với các cột `reference_type + reference_id` hoặc `entity_type + entity_id`, đây là polymorphic reference nên không thể khai báo FK vật lý duy nhất. GAS phải kiểm tra bảng đích theo loại đối tượng. Không xem chúng là FK đã được bảo đảm tự động.

---

## 6. Ràng buộc UNIQUE, kiểm tra và tính nhất quán

1. PK mọi bảng: duy nhất, không rỗng.
2. `Users.username`, `Customers.customer_code`, `Products.sku`, mã chứng từ và mã cấu hình: unique trong phạm vi nghiệp vụ tương ứng.
3. KiotViet orders: unique composite `source_system + source_scope_code + source_order_id`; customers: unique composite `source_system + source_scope_code + source_customer_code`.
4. Dòng KiotViet: unique composite `kv_order_id + source_item_id`; source_item_id là identity ổn định nội bộ của từng dòng.
5. Phiên bản KV đơn: unique composite `kv_order_id + version_number`; version dòng: `kv_item_id + version_number`; version khách: `kv_customer_id + version_number`.
6. File nguồn: `file_hash_sha256` dùng phát hiện file trùng; không thay thế idempotency theo đơn/dòng và không bắt buộc unique toàn hệ thống.
7. Ghi chú: lưu nhiều lượt review; chỉ hành động đã duyệt mới được áp dụng.
8. Vai trò: không trùng cặp active `user_id + role_id`; quyền: không trùng cặp active `role_id + permission_id`.
9. Sales owner: tối đa một assignment hiện hành/customer. Mỗi KV source customer tối đa một link APPROVED tại một thời điểm; nhiều source customer có thể cùng link về một CRM customer nếu được xác minh.
10. Địa chỉ mặc định: tối đa một địa chỉ mặc định/customer.
11. Giá: không có khoảng hiệu lực và khoảng số lượng chồng lấn ngoài chủ ý ở cùng độ ưu tiên.
12. Số lượng: không âm, trừ movement/ledger có trường signed được định nghĩa rõ.
13. Phân bổ: tổng allocation active không vượt số lượng tồn thực khả dụng; inbound commitment không được cộng vào tồn.
14. Stock movement: không tạo tồn âm nếu không có quyền/quy trình điều chỉnh được duyệt.
15. Thanh toán: tổng phân bổ receipt không vượt số tiền receipt còn hiệu lực; tổng đã thu không vượt nghĩa vụ nếu không có quy trình thu thừa/đặt cọc.
16. Điểm: mỗi đơn chỉ có một sự kiện earn hợp lệ theo version chính sách; reversal tham chiếu giao dịch gốc.
17. KPI: đơn chỉ thuộc một Sales owner snapshot; một đơn không xuất hiện trong nhiều batch đã gửi trừ adjustment được duyệt.
18. Không hard-delete dữ liệu đã phát sinh giao dịch. Dùng status, reversal, cancellation và audit.
19. Kiểm tra customer_id của default_address_id phải khớp customer_id của Customers; đây là cross-row constraint GAS phải kiểm tra.
20. `KVSourceOrders.current_version_id` phải tham chiếu version thuộc chính `kv_order_id`; GAS kiểm tra cross-row. Quy tắc tương tự áp dụng cho `KVSourceCustomers.current_version_id` và `kv_customer_id`.
21. `KVNoteReviews.kv_item_id` nếu có phải thuộc đúng `kv_order_id` trên review; GAS kiểm tra cross-row.
22. `KVFieldMappings` unique theo `source_system + source_scope_code + source_column_position + valid_from`; không chỉ dựa vào header text vì có thể trùng tên cột.
23. Hash payload dùng canonical serialization; loại metadata lần import/file khỏi payload nghiệp vụ để cùng dữ liệu cho cùng hash.
24. Nếu một đơn có nhiều dòng cùng SKU, không gộp theo SKU/tên hàng; identity từng dòng phải được đối soát riêng.
25. `KVCustomerLinks` chỉ được APPROVED khi có reviewer và reviewed_at; tự động dò trùng chỉ tạo PENDING, không tự hợp nhất CRM.
26. Dữ liệu nguồn KiotViet không ghi đè tên/điện thoại/địa chỉ/nhóm khách/Sales owner/giá/công nợ trong CRM nội bộ.
27. Campaign chỉ được ACTIVE khi notice đã APPROVED, các window hợp lệ, rule và benefit áp dụng đã xác minh; tài liệu dẫn chiếu còn thiếu phải giữ NEEDS_REVIEW.
28. Stacking phải được kiểm tra theo cặp campaign; thiếu một cạnh trong ma trận cộng dồn không đồng nghĩa được phép cộng.
29. Một quyền lợi có giới hạn khách/đơn phải có idempotency key theo campaign + rule + customer + order/event để tránh cấp trùng khi import/retry.
30. Mỗi dispatch phải chụp snapshot audience và nội dung; delivery log không được thay đổi nội dung đã gửi. Gửi lại là attempt mới.
31. Không gửi marketing qua ZALO/SMS/EMAIL/PHONE nếu trạng thái đồng ý là UNKNOWN/OPTED_OUT/RESTRICTED; tuân thủ giới hạn tần suất và khung giờ khách đã cấu hình.

**Ghi chú triển khai:** Google Sheets không tự cưỡng chế FK/UNIQUE như RDBMS. Các ràng buộc trên phải được kiểm tra ở lớp GAS trước khi ghi, kèm audit log và cơ chế khóa/kiểm soát đồng thời phù hợp.

---

## 7. State machine và quy tắc nghiệp vụ dữ liệu

### 7.1. Đơn bán
`DRAFT → PENDING → CONFIRMED → PROCESSING → PARTIALLY_FULFILLED/FULFILLED → DELIVERED → COMPLETED`; có nhánh `CANCELLED`, `RETURN_REQUESTED`, `RETURNED`. Không được nhảy trạng thái nếu thiếu điều kiện và quyền.

### 7.2. Hàng chờ về và tồn thực
- Inbound reservation tạo cam kết từ dòng KV sang dòng đơn; không làm tăng tồn.
- Phiếu nhập ghi số lượng expected/received/damaged/rejected.
- Chỉ số lượng nhận hợp lệ mới tạo StockMovement RECEIPT.
- StockReservation chỉ giữ hàng trong tồn thực.
- Allocation ghi mối liên hệ giữa receipt item thực nhận và order item.
- Khi xuất giao, tạo movement ISSUE và cập nhật số đã fulfill; không xóa reservation/event.

### 7.3. KiotViet import
- Mỗi batch có trạng thái và số lượng xử lý; file nguồn có metadata, SHA-256, sheet, số dòng và thời điểm nhập.
- Giữ nguyên payload/file nguồn; chuẩn hóa ở cột riêng. Không sửa raw; có thể tạo tên hàng đã trim cho tìm kiếm.
- So sánh hash chuẩn hóa theo từng đơn và dòng. Hash không đổi: không tạo version, chỉ cập nhật dấu vết nhập gần nhất. Hash đổi: append version tương ứng.
- Chỉ tạo version khi dữ liệu thực sự thay đổi; đổi tên file/thời điểm nhập/số dòng không tự tạo version.
- Mã đơn nguồn lưu TEXT, không giả định độ dài/prefix; thời gian đơn và thời gian tạo giữ riêng.
- Giữ nguyên giá/đơn giá/chiết khấu/thành tiền nguồn; không tính lại thành tiền từ Qty × giá.
- Điện thoại nguồn lưu chuỗi nguyên trạng; không tự thêm số 0 đầu khi nguồn đã mất.
- Import chạy lại phải idempotent; lỗi một đơn không làm mất các đơn hợp lệ khác.
- Không tự động tạo Customers từ danh sách khách KV. Lưu khách nguồn tại KVSourceCustomers; Admin/người được phân quyền rà soát và tạo liên kết KVCustomerLinks trước khi dùng làm tham chiếu CRM. Không dùng payment fields KV để ghi công nợ khách nội bộ; không ghi ngược KV.

### 7.3.1. Quy tắc nhận diện ghi chú
- Phân loại riêng ghi chú dòng hàng và ghi chú cấp đơn; giữ raw text đầy đủ.
- Nhãn gợi ý có thể gồm VOUCHER/PROMOTION/RETURN_OR_EXCHANGE/COMPENSATION/DELIVERY_INSTRUCTION/OTHER.
- Lưu classifier version, độ tin cậy và nội dung nhận diện; không tự suy ra số lượng/giá trị nếu câu chữ không đủ rõ.
- Người quản lý xác nhận APPROVED/REJECTED/NEEDS_CLARIFICATION.
- Chỉ khi APPROVED backend mới tạo nghiệp vụ tương ứng; cần idempotency key, actor, timestamp và audit log.
- Nếu nội dung nguồn đổi, tạo review mới; không tự đảo nghiệp vụ đã phát sinh. Đảo cần thao tác riêng được duyệt.

### 7.4. Điểm thưởng
Chỉ tạo EARN khi cả hai điều kiện đúng: trạng thái giao hàng là DELIVERED/hoàn tất theo định nghĩa vận hành và số tiền đã thanh toán phân bổ đủ cho nghĩa vụ của đơn. Giao thành công nhưng còn nợ: chưa cộng. Đã trả đủ nhưng chưa giao: chưa cộng. Trả hàng/hoàn tiền sau cộng: tạo reversal/adjustment.


### 7.5. Hai sổ công nợ
- CustomerLedger chỉ phản ánh NPP ↔ khách.
- SupplierLedger chỉ phản ánh NPP ↔ công ty.
- Không tự động lấy KV paid amount để ghi có CustomerLedger.
- Mọi bút toán phải có chứng từ nguồn, người tạo và thời điểm; điều chỉnh có lý do.

### 7.6. Luồng thông báo và áp dụng khuyến mãi
1. **Tiếp nhận:** Admin/Sales tải ảnh/PDF/email công ty lên; tạo PromotionNotice với checksum, ngày nhận, đơn vị phát hành và version. Không sửa bản gốc.
2. **Bóc tách:** nhập từng chương trình, mã, nhóm khách, danh sách SKU, quà/chiết khấu, điều kiện đơn, hạn đặt/thanh toán/giao/live, điều kiện cộng dồn và điều khoản không đổi trả. Mỗi dữ kiện phải gắn nguồn điều khoản hoặc ảnh/trang tham chiếu.
3. **Rà soát:** hệ thống đánh dấu thiếu thông tin, ngày mâu thuẫn, mã SKU chưa mapping, điều kiện cộng dồn chưa rõ và tài liệu dẫn chiếu còn thiếu. Admin duyệt từng campaign/rule; không tự kích hoạt bản OCR chưa duyệt.
4. **Xác định khách:** audience được đối chiếu với CRM nội bộ và membership công ty. Ví dụ VIP Lotus Glass/Gắn kết 2026 không tự động đồng nghĩa với hạng khách nội bộ. Nếu chưa xác minh tư cách thành viên, thông báo chỉ mang tính giới thiệu, không khẳng định khách đủ điều kiện.
5. **Lập lịch gửi:** khi campaign APPROVED và sắp/đang hiệu lực, tạo dispatch theo kênh phù hợp. Mốc mặc định đề xuất: thông báo ngay khi duyệt; nhắc trước hạn đặt 3 ngày và 1 ngày; nhắc hạn chuyển tiền 1 ngày; nhắc hạn giao 1 ngày. Tất cả mốc là cấu hình được Admin duyệt, bỏ qua nếu ngoài khoảng hiệu lực hoặc đã kết thúc; tránh gửi lặp bằng dedupe key và giới hạn tần suất.
6. **Cá nhân hóa:** thông điệp nêu tên chương trình, nhóm hàng khách có thể quan tâm, điều kiện đơn, hạn đặt/thanh toán/giao, điều khoản cộng dồn, CTA liên hệ Sales/đặt hàng. Không gửi ưu đãi SKU không liên quan; không nêu khách chắc chắn được quà nếu còn điều kiện live, bốc thăm, hạn mức hoặc xác nhận.
7. **Gửi và theo dõi:** ưu tiên thông báo trên website/tài khoản khách; tiếp theo Zalo/SMS/email nếu có tích hợp và có căn cứ sử dụng kênh; Sales task/phone/manual export nếu chưa có API. Lưu log từng khách, trạng thái gửi/đọc/thất bại và nhân viên xử lý.
8. **Đối soát đơn:** khi đơn nội bộ hoặc đơn KiotViet được nhập, chạy PromotionOrderEvaluations theo đúng thời điểm đặt, thanh toán, giao, SKU, số lượng, giá trị, khách và stacking. Không chỉ dựa trên tổng tiền đơn nếu thể lệ yêu cầu mua đủ loại SKU hoặc tham gia live.
9. **Cấp quyền lợi:** tạo PromotionClaims; quà hàng/voucher/giảm giá phải có trạng thái cấp và bằng chứng. Trả hàng/hủy đơn/gian lận được xác nhận thì thực hiện reversal theo chính sách, không xóa lịch sử.
10. **Đo hiệu quả:** báo cáo khách đã tiếp cận, tỷ lệ gửi/đọc, đơn phát sinh, giá trị đơn đủ điều kiện, quyền lợi đã cấp/đã thực hiện, chi phí khuyến mãi và khách chưa chuyển đổi. Không ghi chi phí PLVT được công ty chi trả thành chi phí nội bộ nếu chưa có chứng từ/đối soát.

**Phân vai:** Admin duyệt nguồn, điều khoản, lịch gửi và cộng dồn; Sales rà soát khách mục tiêu, gửi thủ công khi cần và theo dõi phản hồi; kế toán/đối soát xác nhận giá trị voucher/chi phí/điểm công ty; kho xác nhận hàng quà thực xuất. Khách chỉ xem thông tin và quyền lợi thuộc hồ sơ của mình.
---

## 8. Thiết kế kỹ thuật riêng cho Google Sheets và GAS

Google Sheets không có FK, unique constraint, transaction hay row-level locking như PostgreSQL. Vì vậy:

- GAS là cổng đọc/ghi duy nhất; trình duyệt không gọi Sheets API trực tiếp.
- Tạo lớp repository/database adapter với các hàm CRUD/query theo bảng; nghiệp vụ không gọi SpreadsheetApp rải rác.
- Dùng LockService cho thao tác có nguy cơ tranh chấp: cấp mã, phân bổ hàng, giữ tồn, thu tiền, cộng điểm, gửi batch.
- Kiểm tra FK, unique, trạng thái và số lượng trong GAS trước khi ghi.
- Ghi event/audit cùng quy trình nghiệp vụ; với thao tác nhiều bảng phải có transaction giả lập: validate → lock → ghi các bản ghi → xác minh → commit marker; nếu lỗi phải rollback bù hoặc đánh dấu cần đối soát.
- Mỗi thao tác ghi quan trọng có `request_id/idempotency_key` để chống double-click/retry.
- Header row là dòng 1; không merge cell, không chèn dòng tiêu đề trước header.
- Không xóa dòng; đánh dấu status hoặc ghi reversal.
- Không lưu mật khẩu rõ, API token, ảnh nhị phân hoặc GPS vượt nhu cầu trong Sheets.
- Tệp ảnh/chữ ký lưu ngoài Sheets; chỉ lưu file ID/URL và quyền truy cập.
- Tạo cache/index/snapshot để đọc nhanh nhưng luôn có thể đối chiếu dữ liệu gốc.
- Có schema_version và migration log trước khi thay đổi tên/cột.

### 8.1. Cột kỹ thuật nên bổ sung trước khi code
Các bảng có thể được thêm `request_id`, `idempotency_key`, `schema_version` khi triển khai adapter. Không thêm đại trà nếu không cần; phải định nghĩa phạm vi unique và retention cho từng loại request.

---

## 9. Chỉ mục và truy vấn dự kiến

Google Sheets không có index database truyền thống. GAS cần tổ chức truy vấn theo khóa và có thể xây dựng index/cache:

- Customers: customer_id, customer_code, phone chuẩn hóa, customer_type, sales owner.
- SalesOrders: sales_order_id, order_code, customer_id, sales_user_id, order_date, fulfillment_status, payment_status.
- SalesOrderItems: sales_order_id, product_id, SKU snapshot.
- KVSourceOrders: source composite key, source_updated_at, payload_hash.
- KVSourceCustomers: source_system + source_scope_code + source_customer_code, source_phone (normalized search index only), source_customer_name.
- KVSourceCustomerVersions: kv_customer_id + version_number.
- KVCustomerLinks: kv_customer_id + link_status; customer_id + link_status.

- PromotionNotices: notice_code + notice_version + source_checksum.
- PromotionCampaigns: campaign_code + campaign_version + campaign_status.
- PromotionWindows: campaign_id + window_type + starts_at/ends_at.
- PromotionRuleProducts: promotion_rule_id + source_sku/product_group_code.
- PromotionAudienceRules: campaign_id + audience_type + customer_type/tier_code.
- PromotionDeliveryLogs: customer_id + campaign_id + channel + delivery_status + sent_at.
- PromotionOrderEvaluations: sales_order_id/kv_order_id + campaign_id + evaluation_version.
- PromotionClaims: campaign_id + customer_id + sales_order_id + claim_status.
- CustomerChannelPreferences: customer_id + contact_id + channel + consent_status.
- KVSourceItems: kv_order_id, source_item_id, source_sku, order_line_uid.
- KVSourceFiles: file_hash_sha256, import_batch_id, captured_at.
- KVSourceItemVersions: kv_item_id + version_number.
- KVNoteReviews: kv_order_id/kv_item_id, review_status, reviewed_at.
- KVFieldMappings: source_scope_code + source_header_exact + mapping_status.
- Allocations/Reservations: order_item_id, receipt_item_id, status.
- StockMovements: warehouse_id + product_id + movement_at.
- Receipts/Ledger: customer_id, sales_order_id, entry_at.
- Shipments: driver_user_id, shipment_status, planned_departure_at.
- PointTransactions: customer_id, sales_order_id, transaction_at.
- AuditLogs: entity_type + entity_id + occurred_at.

Không tải toàn bộ 76 tab vào trình duyệt. API phải phân trang, lọc ở server và trả đúng tập dữ liệu cần dùng.

---

## 10. Lộ trình tạo workbook và triển khai tab

### Đợt 0 – Chuẩn bị schema
1. Chốt tài liệu Data Dictionary.
2. Chốt enum/status và mã nghiệp vụ.
3. Chốt các unique key và FK.
4. Chốt timezone nghiệp vụ, quy tắc làm tròn tiền/số lượng.
5. Xác định dữ liệu nguồn KiotViet thực tế để map field, không đoán cấu trúc API.

### Đợt 1 – Nền tảng và CRM
Tạo Users → Roles → Permissions → UserRoles → RolePermissions → SystemSettings → Customers → Contacts → Addresses → SalesAssignments → CustomerTierRules.

Nghiệm thu: tài khoản, quyền server-side, hồ sơ khách, địa chỉ, Sales owner và lịch sử chuyển Sales.

### Đợt 2 – Catalog và đơn bán
Tạo Categories → Units → Products → PriceLists → PriceListItems → TaxRules → DeliveryFeeRules → SalesOrders → SalesOrderItems → SalesOrderEvents.

Nghiệm thu: SKU, bảng giá, snapshot giá/VAT/phí, đơn website/Sales/NPP trực tiếp.

### Đợt 3 – KiotViet và hàng chờ về
Tạo KVImportBatches → KVSourceFiles → KVSourceOrders → KVSourceItems → KVSourceOrderVersions → KVSourceItemVersions → KVSourceCustomers → KVSourceCustomerVersions → KVCustomerLinks → KVFieldMappings → KVNoteReviews → InboundReservations.

Nghiệm thu: import nguyên bản, versioning, hash, chống trùng, lọc đúng scope MN_PPTANSAIGON; khách nguồn chỉ được lưu tham chiếu, CRM chỉ liên kết sau duyệt, không ghi ngược.

### Đợt 4 – Nhận hàng và phân bổ tồn thực
Tạo Warehouses → StockReceipts → StockReceiptItems → StockMovements → StockReservations → Allocations → AllocationEvents.

Nghiệm thu: hàng chờ về không thành tồn; chỉ hàng nhận hợp lệ mới tăng tồn; phân bổ không vượt khả dụng; có lịch sử đảo.

### Đợt 5 – Giao nhận
Tạo Vehicles → Shipments → ShipmentItems → Files → DeliveryProofs → DriverLocationLogs.

Nghiệm thu: tải trọng, phân công, giao đủ/một phần/thất bại, bằng chứng và GPS có thời hạn.

### Đợt 6 – Tài chính và khách hàng
Tạo Receipts → ReceiptAllocations → PaymentEvents → CustomerLedger → SupplierLedger → VATRequests → EInvoices → PointTransactions → RewardCatalog → RewardRedemptions.

Nghiệm thu: hai sổ công nợ độc lập; thu/hoàn; VAT; điểm chỉ cộng khi giao thành công và thanh toán đủ.

### Đợt 7 – KPI và hệ thống
Tạo WorkSchedules → SalesBacklog → SubmissionBatches → SubmissionBatchItems → AuditLogs → Notifications.

Nghiệm thu: backlog theo Sales, ngày KPI là ngày gửi, riêng/gộp, audit và thông báo đúng người.

### Đợt 8 – Kiểm thử và chuyển đổi
- Kiểm thử FK, unique, import trùng, import thay đổi, chạy lại batch.
- Kiểm thử hai người cùng phân bổ/giữ hàng/thu tiền.
- Kiểm thử nhận thiếu, hàng hỏng, trả hàng, hủy đơn, đảo giao dịch.
- Kiểm thử điểm, công nợ, VAT, KPI và phân quyền.
- Backup/restore, migration test và đối chiếu tổng.
- Chỉ tạo dữ liệu thật/triển khai production khi được duyệt riêng.

---

## 11. Các điểm cần xác nhận từ dữ liệu thực tế trước khi code

1. Mẫu payload/export KiotViet thực tế: ID đơn, ID dòng, SKU, đơn vị, số lượng, giá, trạng thái, timestamp và cơ chế phân trang.
2. Quy tắc mapping SKU KiotViet ↔ SKU nội bộ.
3. Quy tắc tính thùng khi sản phẩm có nhiều quy cách/đơn vị.
4. Quy tắc tiền cọc/thu thừa/đơn nhiều lần thanh toán và thời điểm xác định “thanh toán đủ”.
5. Quy tắc giao một phần: điểm chỉ cộng khi đơn được xem là giao hoàn tất theo chính sách; nếu nhiều lần giao, cần xác định thời điểm đơn đạt điều kiện.
6. Quy trình hàng công ty giao thiếu/thừa và cách liên kết phiếu nhận với từng đơn nguồn.
7. Nhà cung cấp hóa đơn điện tử và thông tin tích hợp.
8. Địa chỉ/GPS kho chính xác và thông số xe thực tế.

---

## 12. Kiểm tra chất lượng thiết kế – kết quả rà soát

### Đã xử lý trong bản 1.1-draft
- Tách rõ hàng chờ về (`InboundReservations`) và giữ chỗ tồn thực (`StockReservations`).
- `Allocations` chỉ liên kết dòng hàng đã nhập kho thực tế với dòng đơn bán.
- Bổ sung `StockReceiptItems.source_kv_item_id` để truy nguyên từ hàng nhận về đơn nguồn.
- Tách payload hiện hành và lịch sử phiên bản KiotViet; dùng hash và version number.
- Chốt versioning theo thay đổi thực; import không đổi không tạo version mới.
- Bổ sung metadata file nguồn, lịch sử phiên bản từng dòng và ID dòng nội bộ bất biến.
- Bổ sung mapping header nguồn sang trường chuẩn; không suy đoán 39 header gốc.
- Bổ sung hàng đợi review ghi chú; classifier chỉ gợi ý, quản lý duyệt trước khi ảnh hưởng nghiệp vụ.
- Ghi nhận workbook: mã đơn khác độ dài; hai mốc thời gian riêng; tên hàng có trailing space; điện thoại trong file mẫu là TEXT và giữ số 0 đầu; đơn giá decimal và thành tiền giữ nguyên theo nguồn.
- Tách Sales owner snapshot trong đơn khỏi phân công hiện tại của khách.
- Bổ sung snapshot địa chỉ, giá, thuế và phí giao trên đơn.
- Bổ sung PaymentEvents và SalesOrderEvents để có lịch sử nghiệp vụ.
- Bổ sung RolePermissions, SubmissionBatchItems, Files và DriverLocationLogs.
- Không dùng KV customer/payment làm CRM hoặc công nợ khách nội bộ; bổ sung KVSourceCustomers/KVSourceCustomerVersions để lưu tham chiếu và KVCustomerLinks để duyệt liên kết sang CRM.
- Tách CustomerLedger và SupplierLedger.
- Chốt điều kiện cộng điểm giao thành công + thanh toán đủ.

### Các điểm còn phải kiểm chứng khi triển khai
- Google Sheets không enforce FK/unique/transaction; cần kiểm tra bằng GAS và LockService.
- Polymorphic references cần validator riêng.
- FK vòng Customers.default_address_id ↔ CustomerAddresses.customer_id cần kiểm tra cùng customer trong GAS.
- Cơ chế lưu nhiều phiên bản payload lớn cần giới hạn dung lượng ô Sheets; có thể lưu JSON lớn ở Drive và giữ file ID/hash trong tab.
- Dữ liệu dòng KiotViet cần source_item_id ổn định; nếu không có, phải thiết kế fingerprint/mapping và quy trình xử lý thay đổi.
- Quy tắc chuyển trạng thái chi tiết phải thành state machine trước khi viết code.

**Kết luận:** Đây là Data Dictionary bản 1.1-draft đã cập nhật quyết định versioning và review ghi chú KiotViet. Bản này là thiết kế, không phải workbook đã tạo, không phải dữ liệu đã nhập, không phải code đã triển khai hay kiểm thử runtime. Chỉ chuyển trạng thái sang bản 1.0 chính thức sau khi rà soát mẫu dữ liệu KiotViet và xác nhận các điểm nghiệp vụ còn cần cấu hình.

## 13. Thiết kế triển khai Google Sheets – bản thiết kế đề xuất

### 13.1. Nguyên tắc tổ chức

- Google Sheets là kho dữ liệu giai đoạn đầu; GAS là lớp backend duy nhất được phép ghi dữ liệu. Frontend Blogger chỉ gọi GAS API, không đọc/ghi Spreadsheet trực tiếp.
- Giữ 76 bảng nghiệp vụ theo Data Dictionary. Dòng 1 là header cố định; không merge, không chèn dòng tiêu đề phụ, không đổi tên header tùy tiện.
- Mỗi tab là một bảng dữ liệu, mỗi dòng là một bản ghi; không dùng màu nền, vị trí dòng hoặc công thức trình bày làm dữ liệu nghiệp vụ.
- Khóa chính ID phải là giá trị text bất biến do GAS cấp; không dùng số thứ tự dòng, số dòng Sheets hoặc công thức ROW() làm ID.
- Các cột mã, số điện thoại, SKU, barcode, mã đơn và ID luôn lưu dạng TEXT để giữ số 0 đầu và nguyên dạng nguồn.
- Ngày giờ lưu theo chuẩn ISO 8601 thống nhất; giữ thêm raw source value khi dữ liệu đến từ KiotViet. Chốt timezone nghiệp vụ trước khi chạy import tự động.
- Số tiền VND lưu số nguyên; đơn giá/giá có phần lẻ dùng số thập phân; số lượng/điểm lưu kiểu số phù hợp. Không định dạng hiển thị thay đổi giá trị gốc.
- Không xóa dòng lịch sử. Dùng status, reversal hoặc event để thể hiện hủy/điều chỉnh.
- Không đặt công thức volatile hoặc công thức liên-tab nặng trong bảng giao dịch. Tính toán và kiểm tra nghiệp vụ tại GAS; công thức chỉ dùng cho báo cáo nhẹ, không phải nguồn chân lý.

### 13.2. Cấu trúc file Google Drive

Đề xuất tạo một thư mục gốc riêng cho hệ thống, không trộn với file KiotViet gốc hoặc tài liệu cá nhân:

`MN_PPTANSAIGON_SYSTEM/`

Bên trong gồm:

1. `MN_PPTANSAIGON_DB` – workbook dữ liệu vận hành, chứa 76 tab theo danh mục. Đây là nguồn dữ liệu chuẩn cho CRM, catalog, đơn nội bộ, phân bổ, kho, giao hàng, tài chính, VAT, loyalty và KPI.
2. `MN_PPTANSAIGON_CONFIG` – workbook cấu hình triển khai và môi trường (ID workbook, schema version, feature flags, folder IDs, cấu hình batch). Không lưu bí mật/token dạng rõ trong sheet.
3. `MN_PPTANSAIGON_REPORTS` – workbook báo cáo/tổng hợp chỉ đọc, nhận dữ liệu tổng hợp từ GAS; không ghi ngược vào bảng nghiệp vụ.
4. `KV_RAW_ARCHIVE/YYYY/MM/` – thư mục Drive lưu file XLSX gốc và JSON payload/snapshot KiotViet theo tháng. Có thể gom quý nếu lượng file thấp; không nhét payload lớn vào một ô Sheets.
5. `BACKUP/YYYY/MM/DD/` – bản sao lưu định kỳ và bản xuất schema/metadata phục vụ khôi phục.

Trong giai đoạn đầu có thể triển khai DB workbook trước; hai workbook CONFIG và REPORTS có thể tạo sau khi có nhu cầu. Không cần tạo 76 workbook riêng lẻ.

### 13.3. Cách lưu dữ liệu KiotViet và phân vùng theo thời gian

- Dữ liệu hiện hành, khóa tra cứu và trạng thái import đặt trong các tab `KVImportBatches`, `KVSourceFiles`, `KVSourceOrders`, `KVSourceItems`, `KVSourceCustomers`, `KVSourceCustomerVersions`, `KVCustomerLinks`, `KVFieldMappings`, `KVNoteReviews`.
- Lịch sử phiên bản chi tiết được giữ theo nguyên tắc chỉ tạo version khi payload thực sự thay đổi. Không tạo version chỉ vì file được tải lại.
- File XLSX gốc, payload JSON lớn và snapshot bất biến lưu trong Drive theo `YYYY/MM` hoặc `YYYY/Qn`; Sheets chỉ giữ `file_id`, `file_url` nội bộ, SHA-256, source IDs, version, timestamp và metadata cần tra cứu.
- Tạo chỉ mục tháng/quý để tra cứu lịch sử. Không tạo tab mới mỗi tuần/tháng trong workbook chính; không nhân bản 76 tab theo kỳ.
- Nếu bảng lịch sử tăng lớn, tách riêng các bảng append-only như `KVSourceOrderVersions`, `KVSourceItemVersions`, `AuditLogs`, `DriverLocationLogs` sang workbook archive theo năm/quý ở một giai đoạn có migration rõ ràng. GAS repository adapter phải che giấu vị trí lưu vật lý để nghiệp vụ không phụ thuộc workbook ID.
- Không chia nhỏ dữ liệu hiện hành chỉ vì dự đoán. Chỉ archive khi có ngưỡng dung lượng/độ trễ được đo và có quy trình đối chiếu, backup, restore.

### 13.4. Quy ước cột và nhập liệu

- Header dùng đúng tên field trong Data Dictionary, viết `snake_case`, không dấu, không khoảng trắng; ví dụ `customer_id`, `created_at`, `kv_order_code`.
- Cột PK đặt đầu tiên; FK đặt gần PK liên quan; cột trạng thái và thời gian nghiệp vụ đặt ở nhóm cuối hoặc theo thứ tự schema.
- Bảng danh mục/cấu hình có thể có `record_status`, `created_at`, `created_by`, `updated_at`, `updated_by` theo mục 2.2. Bảng event, audit, ledger, snapshot giữ cấu trúc bất biến riêng, không thêm cột quản trị trùng nghĩa.
- Tạo dropdown validation cho enum và các trường nhập thủ công; validation trên giao diện chỉ hỗ trợ người dùng, GAS vẫn phải kiểm tra lại.
- Không cho người dùng sửa trực tiếp các tab kỹ thuật như KV versions, ledger, stock movements, audit logs. Bảo vệ sheet/range; cấp quyền theo vai trò và chỉ cho thao tác qua giao diện GAS.
- Dữ liệu import phải qua staging/validation trước khi commit. Một batch lỗi không được làm mất các bản ghi hợp lệ khác; ghi số dòng thành công/thất bại và lỗi theo từng dòng.
- Không dùng công thức VLOOKUP/IMPORTRANGE làm cơ chế FK hoặc đồng bộ nghiệp vụ.

### 13.5. Bảo vệ dữ liệu và vận hành

- **Quyền truy cập trực tiếp Google Drive/Sheets: chỉ Admin.** Chỉ tài khoản Admin được cấp quyền trực tiếp vào thư mục hệ thống và các workbook DB/CONFIG/REPORTS; không cấp quyền Viewer, Commenter hoặc Editor trực tiếp cho Sales, kế toán, thủ kho, tài xế hay nhân viên khác. Các vai trò này chỉ thao tác dữ liệu qua giao diện Blogger và GAS API theo quyền nghiệp vụ đã cấp. GAS là lớp trung gian kiểm tra danh tính, vai trò, quyền trên từng hành động và phạm vi dữ liệu trước khi đọc/ghi. Không chia sẻ link workbook cho nhân viên; không coi việc ẩn tab hoặc bảo vệ range là biện pháp phân quyền chính.
- Dùng GAS `LockService` khi cấp mã, phân bổ hàng, ghi nhận thu tiền, trừ/cộng điểm, nhận hàng và import.
- Mọi lệnh ghi quan trọng có `request_id`/idempotency key; lưu actor, timestamp, entity, action, kết quả và correlation ID trong audit.
- Không lưu mật khẩu, OTP, access token, refresh token hoặc dữ liệu thanh toán nhạy cảm trong Sheets. Chỉ lưu hash/metadata cần thiết theo thiết kế bảo mật.
- GPS chỉ lưu khi có nhiệm vụ, có thời hạn lưu và chính sách xóa/ẩn danh phù hợp.
- Thiết lập backup tự động, kiểm tra khôi phục định kỳ; backup phải có timestamp, schema version và checksum.
- Có cảnh báo dung lượng, số dòng, thời gian phản hồi API, quota GAS/Sheets và lỗi batch. Không đợi đến khi chạm giới hạn mới chuyển kiến trúc.

### 13.6. Lộ trình tạo workbook

1. Chốt thiết kế logic 76 tab, header, PK/FK, enum và trạng thái.
2. Tạo workbook DB trống với đúng header, freeze row 1, filter, định dạng cột và bảo vệ vùng kỹ thuật.
3. Tạo README và DATA_DICTIONARY tham chiếu tài liệu versioned trong GitHub.
4. Tạo GAS repository adapter đọc/ghi theo schema; kiểm tra FK, unique, idempotency và lock.
5. Seed danh mục tối thiểu: Users/Roles/Permissions, SystemSettings, Categories/Units, Warehouses, Vehicles, CustomerTierRules, TaxRules, DeliveryFeeRules.
6. Import thử file KiotViet vào staging, đối chiếu mapping 39 cột và chạy kiểm thử idempotent; chưa tự động hóa lịch chạy khi chưa duyệt.
7. Nghiệm thu từng đợt theo mục 10; chỉ nạp dữ liệu thật sau khi có phê duyệt riêng.

### 13.7. Ngưỡng cần xem xét chuyển sang Supabase

Không lấy một con số dòng đơn lẻ làm điều kiện duy nhất. Bắt đầu đánh giá chuyển khi xuất hiện một hoặc nhiều dấu hiệu: workbook tiến gần giới hạn 10 triệu ô; bảng lịch sử tăng nhanh; nhiều người ghi đồng thời gây lock/đụng độ; API thường xuyên chậm hoặc chạm quota; cần transaction/FK/unique thực; hoặc cần phân quyền truy vấn chi tiết. Khi chuyển, giữ nguyên canonical field names và ID; Supabase trở thành database, Sheets chỉ còn báo cáo/đối soát hoặc công cụ quản trị phụ.

**Trạng thái:** Data Dictionary 1.4-draft đã bổ sung chính sách khách hàng KiotViet tham chiếu, mapping 35 cột và phân hệ khuyến mãi/tiếp cận khách hàng theo thông báo PLVT/Lotus Glass. Đây vẫn là thiết kế triển khai Google Sheets đề xuất, chưa tạo workbook, chưa cấp quyền, chưa nhập dữ liệu thật và chưa kết nối GAS production.

---

## 14. Kiểm thử schema và import KiotViet – triển khai thử nghiệm

### 14.1. Workbook thử nghiệm
- Không chạy bộ tạo bảng trên workbook production.
- `mnCreateIsolatedTestWorkbook()` tạo một Google Sheets mới tên có tiền tố `TEST_MN_PPTANSAIGON_DB_`, lưu lại DB ID trước đó trong Script Properties và chuyển cấu hình DB sang workbook thử nghiệm.
- `mnRunIsolatedWorkbookAcceptance()` chỉ chạy khi tên workbook đang cấu hình có đúng tiền tố TEST; tạo 4 tab hạ tầng và 76 tab nghiệp vụ, sau đó kiểm tra schema, header, format và dropdown.
- `mnRestorePreviousDatabaseWorkbook()` khôi phục DB ID đã lưu trước khi kiểm thử.
- Không chia sẻ workbook thử nghiệm cho các vai trò khác; xóa workbook thử nghiệm chỉ sau khi đã lưu kết quả nghiệm thu cần thiết.

### 14.2. Bộ kiểm thử
- `mnRunSchemaStaticTests()`: số bảng, PK, cột trùng, kiểu dữ liệu hỗ trợ, enum, UNIQUE, uniqueActive và FK đích.
- `mnValidateBusinessTableHeaders()`: tab thiếu, header thiếu/thừa/sai thứ tự.
- `mnValidateBusinessTablePresentation()`: định dạng cột và dropdown enum.
- `mnRunKiotVietCustomerNormalizerTests()`: kiểm tra 35 header, số 0 đầu điện thoại, mã khách dạng TEXT, tiền, MST, hash ổn định và chặn chi nhánh ngoài scope.
- `mnRunWorkbookSchemaTests()`: tổng hợp kiểm thử schema, header, presentation và normalizer; không sửa dữ liệu nghiệp vụ.
- Các kiểm thử này chưa thay thế kiểm thử tải, cạnh tranh ghi đồng thời, khôi phục và kiểm thử dữ liệu thật.

### 14.3. Luồng import danh sách khách KiotViet hiện đã có mã
1. Tạo batch `KVImportBatches` và metadata file `KVSourceFiles`.
2. Đưa các dòng đã parse vào `_KVStaging`; staging là tab kỹ thuật ẩn, không nằm trong 76 bảng nghiệp vụ.
3. Lọc chính xác `Chi nhánh tạo = MN_PPTANSAIGON`; các chi nhánh khác không được ghi vào hồ sơ khách nguồn.
4. Chuẩn hóa theo đúng 35 header của file khách hàng; giữ số điện thoại/mã dưới dạng TEXT, giữ ngày nguồn ở dạng raw, gom trường xuất hóa đơn vào JSON và lưu cả raw row để truy nguyên.
5. Tính SHA-256 trên payload canonical ổn định.
6. Nếu khách chưa tồn tại: tạo `KVSourceCustomers` và version 1.
7. Nếu hash không đổi: chỉ cập nhật lần nhìn thấy gần nhất, batch và metadata file; không tạo version.
8. Nếu hash thay đổi: append `KVSourceCustomerVersions` và cập nhật snapshot hiện hành.
9. Dò trùng theo MST, điện thoại, tên/địa chỉ chỉ tạo gợi ý; liên kết CRM luôn ở trạng thái PENDING cho đến khi người có quyền duyệt.
10. Kết quả từng dòng và số liệu batch được lưu để xử lý lại/đối soát.

**Giới hạn hiện tại:** đã có entry point `mnKvImportCustomerXlsx(fileId, options)` để chuyển XLSX thành Google Sheets tạm bằng Advanced Google Service Drive API v3, đọc header và dữ liệu hiển thị, sau đó đưa vào staging. Cần bật Drive API v3 và kiểm thử với file thật trong workbook TEST. Import đơn hàng/dòng hàng KiotViet chưa được hoàn tất trong service này.

### 14.4. CRM nội bộ
- `mnCrmCreateCustomer()` tạo hồ sơ khách độc lập, có thể thêm contact, địa chỉ mặc định và Sales owner.
- `mnCrmFindPossibleDuplicates()` tìm hồ sơ có khả năng trùng; không tự hợp nhất.
- `mnCrmAssignSalesOwner()` lưu lịch sử phân công, kết thúc assignment hiện tại trước khi tạo assignment mới.
- `mnKvSuggestCustomerMatches()` gợi ý hồ sơ CRM phù hợp từ dữ liệu khách nguồn.
- `mnKvCreatePendingCustomerLink()` tạo liên kết PENDING; `mnKvReviewCustomerLink()` ghi nhận quyết định duyệt/từ chối/thu hồi.
- Endpoint gọi các hàm duyệt liên kết phải kiểm tra quyền server-side `CRM_LINK_REVIEW`; chưa coi việc ẩn tab hoặc nút giao diện là phân quyền.

### 14.5. Nguyên tắc nghiệm thu
- Cách chạy thử: upload XLSX vào Drive, đặt Script Property `MN_KV_IMPORT_FILE_ID` bằng file ID, chạy `mnKvImportCustomerXlsxFromProperty()` trong workbook TEST.
- Không ghi dữ liệu khách KiotViet vào `Customers` tự động.
- Không ghi đè tên, số điện thoại, địa chỉ, loại khách, tier, Sales owner, giá bán hoặc công nợ CRM nội bộ bằng dữ liệu nguồn.
- Không đưa số nợ/tổng bán từ KiotViet vào `CustomerLedger`.
- Mỗi lần import lại cùng payload phải không tạo version mới.
- Thay đổi đúng một trường nguồn phải tạo đúng một version mới.
- Dòng ngoài scope không được ghi vào `KVSourceCustomers`.
- Dữ liệu nguồn không bị thay đổi khi tạo hoặc duyệt liên kết CRM.
