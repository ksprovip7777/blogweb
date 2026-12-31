# PROJECT BRAIN — NỀN TẢNG MN_PPTANSAIGON (LOTUSGLASS)

> **Mục đích:** Đây là **bộ não sống (Institutional Memory)** của dự án `MN_PPTANSAIGON`. Mọi kỹ sư mới nhận bàn giao hoặc mọi mô hình AI (Antigravity, Claude, Gemini, Codex, Cursor…) **PHẢI đọc tệp này trước khi sửa mã nguồn** và **PHẢI cập nhật lại mục Bài học rút ra / Trạng thái** sau mỗi sự cố thực tế, quyết định kiến trúc hoặc nâng cấp lớn.

---

## 1. Tổng quan Kiến trúc & Phạm vi Hệ thống

Hệ thống vận hành phân phối ly thủy tinh **MN_PPTANSAIGON** theo mô hình 3 lớp tách biệt hoàn toàn:

1. **Lớp Giao diện Blogger 2 Cổng Độc Lập (Static HTML/XML + jsDelivr CDN):**
   - **Cổng Khách hàng (Công khai + Chuẩn SEO / AI SEO):** `theme-customer.xml` (`data-portal-mode="customer"`).
   - **Cổng Vận hành Nội bộ (5 vai trò, chặn index tuyệt đối):** `theme-internal.xml` (`data-portal-mode="staff"`).
   - **Client SDK & UI:** `api.js` (đồng bộ 1:1 với `assets/js/api.js`), `assets/mn-platform/mn-portal.js` (**POS KiotViet + quản trị nội bộ**), `assets/mn-platform/mn-portal.css`.
   - Mọi tệp tĩnh trên Blogger được ghim theo **commit SHA 40 ký tự** qua `https://cdn.jsdelivr.net/gh/ksprovip7777/blogweb@<SHA>/...` để tránh cache cũ và đảm bảo rollback tức thì.
2. **Lớp Proxy & Bảo vệ Biên (Cloudflare Workers):**
   - Mã nguồn: `workers/backend2-proxy.js` (kèm `workers/package.json` đặt `"type": "module"`).
   - Biến môi trường runtime (**Workers & Pages → Settings → Variables and Secrets**):
     - `BACKEND2_GAS_URL` (hoặc bí danh `GAS_WEBAPP_URL`): URL Web App `/exec` của Backend 2 GAS.
     - `ALLOWED_ORIGINS` (hoặc bí danh `ALLOWED_ORIGIN`): danh sách origin thuần ngăn cách bằng dấu phẩy `,` (VD: `https://lythuytinhvietnam.blogspot.com`).
     - `UPSTREAM_TIMEOUT_MS` *(tùy chọn, 5000–30000ms, mặc định 25000ms)*.
3. **Lớp Backend 2 & Cơ sở dữ liệu Google Sheets (Google Apps Script V8):**
   - Nguồn sự thật duy nhất (Source of Truth): thư mục `gas/db/` (37 tệp) + `gas/MN_PPTANSAIGON_TEST_RUNNERS.gs` (1 tệp) → gộp tất định bằng `scripts/build_gas_bundle.py` ra `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs` (**38 tệp nguồn, 0 hàm trùng lặp**).
   - Cơ sở dữ liệu: **81 bảng nghiệp vụ** + **4 bảng hạ tầng** (`_SchemaMigrations`, `_Idempotency`, `_TransactionJournal`, `_SchemaRegistry`), **235 ràng buộc khóa ngoại (FK)**, **157 API Gateway routes** (`5 auth + 4 public + 148 business/admin`).
   - 6 vai trò chuẩn RBAC: `CUSTOMER`, `SALES`, `WAREHOUSE_DISPATCH`, `DRIVER`, `ACCOUNTANT`, `ADMIN` (85 quyền, 161 liên kết vai trò–quyền).

---

## 2. Ranh giới Bất Khả Xâm Phạm (Non-Negotiable Rules)

1. **Backend 1 (`gas/src/`) và `test.gs` ĐÓNG BĂNG TUYỆT ĐỐI:** Không sửa, không gộp, không xóa, không nhúng vào bundle Backend 2.
2. **Ứng dụng Legacy KV Debt (`theme.xml`, `assets/kv-debt/`) giữ nguyên trạng:** Không làm ảnh hưởng tới vận hành cũ.
3. **Phạm vi đơn NPP (`MN_PPTANSAIGON`):** KiotViet chỉ đồng bộ **1 chiều đi vào (inbound-only)**; tuyệt đối không ghi ngược KiotViet.
4. **Tách biệt sổ công nợ:** `CustomerLedger` (công nợ khách hàng) và `SupplierLedger` (công nợ nhà cung cấp/hãng) luôn tách rời hoàn toàn.
5. **Quy trình Git & An toàn dữ liệu:**
   - Chỉ làm việc và đẩy fast-forward lên nhánh `feature/blogger-cdn-assets`.
   - **Không merge vào `main`**, **không force-push**, **không commit mật khẩu, session token, bootstrap secret hay URL `/exec` production** vào repo.
6. **Kiểm chứng bắt buộc trước mọi commit:** Chạy `npm run check` (build bundle + kiểm tra hợp đồng 117 routes / frontend actions / 3 XML themes / SHA-256 + chạy toàn bộ bộ test tự động Node.js).

---

## 3. Sổ Bài Học Thực Chiến (Lessons Learned — KHÔNG ĐƯỢC LẶP LẠI)

### Bài học #1 — Giới hạn 6 phút của Google Apps Script khi tạo 78 bảng (`mnCreateBusinessTables`)
- **Sự cố thực tế:** Tạo mới + định dạng + filter + bảo vệ cho toàn bộ 78 tab Google Sheets liên tiếp phát sinh >1.200 lệnh RPC tới Sheets, chạm trần 6 phút của GAS (`Exceeded maximum execution time`). Bản cũ còn format lại cả các tab đã tạo trước đó.
- **Giải pháp đã áp dụng (`gas/db/04_BusinessTables.gs`):** Đọc danh sách sheet 1 lần (`ss.getSheets()`), bỏ qua định dạng lại các tab đã khớp header, và tự tạm dừng an toàn ở mốc **4 phút** (`maxDurationMs = 240000`) trả về `completed: false, remainingCount` để chạy nối tiếp.
- **Kết quả đo thực tế trên GAS TEST:** Xác minh đủ 78/78 bảng chỉ mất **53 giây** (`elapsedMs: 53485`).

### Bài học #2 — Ghi từng dòng lẻ trong vòng lặp gây timeout trên GAS (`mnSeedAuthorizationCatalog_`)
- **Sự cố thực tế:** Seed 6 vai trò + 77 quyền + 140 liên kết = 223 dòng bằng 223 lệnh `MN_DB.insert()` lẻ (mỗi lệnh lại khóa lock + đọc lại bảng + ghi journal + ghi `AuditLogs`) tốn >2.000 RPC và bị ngắt đúng phút thứ 6.
- **Giải pháp đã áp dụng (`gas/db/services/19_AuthorizationSeed.gs`):** Dùng `mnAuthzBatchAppend_()` ghi lô 1 lần bằng `setValues()` cho từng bảng dưới 1 lock duy nhất và 1 dòng audit tổng hợp, vẫn giữ nguyên tính idempotent (bảo toàn grant đã thu hồi).
- **Kết quả đo thực tế trên GAS TEST:** Giảm từ **>360 giây (timeout)** xuống còn **4,08 giây (`elapsedMs: 4084`)** — nhanh hơn **~90 lần**.
- **Nguyên tắc thiết kế rút ra:** Mọi tác vụ khởi tạo/nhập liệu nhiều dòng trên GAS **phải ghi theo lô (`setValues`)**, không gọi `MN_DB.insert()` từng dòng lẻ trong vòng lặp lớn.

### Bài học #3 — Hàm có đuôi `_` bị Google Apps Script Editor ẩn khỏi danh sách Run
- **Sự cố thực tế:** Người vận hành không tìm thấy `mnSeedAuthorizationCatalog_` và `mnAuthBootstrapFirstAdmin_` trong dropdown Run của GAS Editor.
- **Nguyên nhân:** Quy ước của GAS ẩn mọi hàm kết thúc bằng `_` khỏi Run dropdown.
- **Giải pháp đã áp dụng:**
  - Cung cấp hàm public `mnSeedAuthorizationCatalogAndLog()` trong `gas/MN_PPTANSAIGON_TEST_RUNNERS.gs` cho bước nạp phân quyền.
  - Cố ý giữ `mnAuthBootstrapFirstAdmin_(input)` ở dạng private (không public, không qua API Gateway) để đảm bảo bảo mật: chạy 1 lần duy nhất qua hàm wrapper tạm đọc `MN_AUTH_BOOTSTRAP_SECRET` (>= 32 ký tự) trên workbook có tên bắt đầu `TEST_MN_PPTANSAIGON_DB_`, chạy xong tự xóa secret và xóa wrapper tạm.

### Bài học #4 — `Utilities.computeHmacSha256Signature` × 10.000 vòng làm Đăng nhập/Đăng ký quá thời gian chờ
- **Sự cố thực tế:** Đăng nhập và đăng ký khách hàng bị treo và báo lỗi `Backend 2 phản hồi quá thời gian chờ` (timeout 15 giây tại `api.js`).
- **Nguyên nhân gốc:** Trong Google Apps Script V8, mỗi lần gọi `Utilities.computeHmacSha256Signature()` đi qua cầu nối V8 ↔ Java (~1,2–2ms/lần). Vòng lặp PBKDF2 **10.000 lần** tốn **12–20 giây** chỉ riêng cho việc băm mật khẩu, cộng thêm cold-start và đọc/ghi Sheets vượt quá `timeoutMs: 15000` của `api.js`.
- **Giải pháp đã áp dụng (`gas/db/services/16_AuthenticationService.gs`, `api.js`, `assets/js/api.js`):**
  - Cài đặt thuật toán **Pure-JS V8 PBKDF2-HMAC-SHA256** tối ưu với `Uint32Array` và precompute trước trạng thái SHA-256 của `ipad`/`opad` (giảm số lần nén từ 40.000 xuống 20.000, chỉ gọi `Utilities.newBlob` đúng 2 lần thay vì 10.000 lần).
  - **Tương thích 100% từng bit** với mật khẩu đã tạo trước đó (được chứng minh bằng test đối chiếu trực tiếp với `crypto.pbkdf2Sync(..., 10000, 32, 'sha256')` của Node.js cho cả ASCII, tiếng Việt UTF-8 và khóa >64 byte).
  - Giảm thời gian băm mật khẩu trên GAS từ **~15.000ms xuống ~20–50ms** (nhanh hơn **~300–500 lần**).
  - Memoize `MN_AUTH_PASSWORD_PEPPER_V1` trong bộ nhớ phiên để tránh đọc lặp `PropertiesService`.
  - Nâng `MN_BACKEND2_API.timeoutMs` trong `api.js` từ `15000ms` → `28000ms` (cao hơn timeout upstream `25000ms` của Worker để tránh client tự hủy sớm lúc GAS cold-start).

### Bài học #5 — Giảm thiểu Sheets RPC trên mọi API Request (`MN_DB` + RBAC `CacheService`)
- **Vấn đề:** Mỗi API POST từng đọc lặp `Roles`, `Permissions`, `RolePermissions` (3 bảng gần như tĩnh), đồng thời `MN_DB.withLock()` xóa trắng cả `_sheetCache`, `_headerCache` và đóng lại `SpreadsheetApp.openById()`, còn `MN_DB.updateUnlocked_()` quét lại toàn bộ bảng nhiều cột.
- **Giải pháp đã áp dụng (`gas/db/02_Database.gs`, `gas/db/services/17_AuthorizationService.gs`):**
  - Cache danh mục RBAC (`Roles`, `Permissions`, `RolePermissions`) vào `CacheService.getScriptCache()` (TTL 5 phút), **tự động hủy cache tức thì** mỗi khi `Roles`/`Permissions`/`RolePermissions` được ghi hoặc chạy seed; vẫn đọc trực tiếp `Users`, `Customers`, `UserRoles` để việc khóa tài khoản / thu hồi vai trò có hiệu lực ngay lập tức (**giảm ~60% số lượt đọc Sheets mỗi request**).
  - Tách `clearDataCache()` khỏi `clearCache()` để `withLock()` giữ ấm kết nối `SpreadsheetApp.openById()`, handle sheet (kể cả `_TransactionJournal`, `_Idempotency`) và dòng tiêu đề.
  - Bổ sung `_rowIndexCache` giúp `updateUnlocked_()` định vị dòng vật lý **O(1)** (chỉ kiểm tra 1 ô PK) và **write-through cache** cập nhật bản ghi tại chỗ khi `insert`/`update`/`audit`.

### Bài học #6 — Lỗi CORS `403 ORIGIN_NOT_ALLOWED` trên Cloudflare Worker
- **Sự cố thực tế:** Gọi trực tiếp Worker URL trả `READY`, nhưng gọi từ Blogger báo `403 CORS Missing Allow Origin` với `configuredOriginCount: 0`.
- **Nguyên nhân:** Giá trị biến `ALLOWED_ORIGINS` dán dính định dạng Markdown (`[https://...](https://...)`), hoặc thừa dấu `/` cuối, hoặc khai báo sai mục (Build variables thay vì Runtime Variables and Secrets) / quên bấm Deploy.
- **Giải pháp đã áp dụng (`workers/backend2-proxy.js`):**
  - Chuẩn hóa mọi mục trong `ALLOWED_ORIGINS` / `ALLOWED_ORIGIN` bằng `new URL(...).origin.toLowerCase()` (tự xử lý `/` cuối, path, hoa/thường, dấu ngoặc kép, ngăn cách `,`/`;`/xuống dòng) mà vẫn chặn tuyệt đối wildcard `*`.
  - Trả JSON chẩn đoán rõ `receivedOrigin`, `configuredOriginCount` và `hint` khi trả 403.
- **Quy tắc cấu hình:** Luôn chạy `location.origin` trong DevTools Console của trang Blogger và dán **đúng URL thuần** (không có `[...]`) vào **Workers & Pages → Settings → Variables and Secrets → `ALLOWED_ORIGINS`** rồi bấm **Deploy**.

### Bài học #7 — Lệch SHA-256 Bundle giữa Windows (CRLF) và Linux GitHub Actions (LF)
- **Sự cố thực tế:** Đẩy từ Windows xong thì bot GitHub Actions tạo thêm commit `build: regenerate Backend 2 TEST bundle` vì hàm băm đọc raw bytes (`\r\n` vs `\n`).
- **Giải pháp đã áp dụng (`scripts/build_gas_bundle.py`, `scripts/validate_backend2_contract.py`):** Chuẩn hóa `.replace(b"\r\n", b"\n")` khi tính SHA-256 và xuất bundle với `newline="\n"`.

### Bài học #8 — Chuẩn hóa Theme Blogger Không Cần Code + SEO Truyền Thống & AI SEO (GEO/AEO)
- **Vấn đề trước đây:** `theme-customer.xml` và `theme-internal.xml` chỉ là khung trống 23 dòng, không dùng được **Chủ đề → Tùy chỉnh (Theme Designer)**, không kéo-thả được widget trong **Bố cục (Layout)**, không có bài viết Blog SEO và thiếu Structured Data cho Google & AI Search.
- **Giải pháp đã áp dụng (`theme-customer.xml`, `theme-internal.xml`):**
  - **Không cần code:** Định nghĩa đầy đủ `<b:skin>` Variables (màu thương hiệu, nền, chữ, viền, font, độ rộng, bo góc) ánh xạ trực tiếp sang `--mn-*` của `mn-portal.css` + hệ thống `<b:section showaddelement="yes">` (Thanh thông báo, Header/Logo, PageList Menu, Hero Trang chủ, Blog Bài viết SEO, Khối FAQ/Entity, Footer 3 cột) + `<b:template-skin>` hiển thị gọn gàng trong trình quản trị Bố cục Blogger.
  - **SEO Truyền thống (`theme-customer.xml`):** Dynamic `<title>` & `<meta description>`, `<link rel="canonical">`, `noindex, follow` cho trang tìm kiếm/lưu trữ, Open Graph + Twitter Card, `preconnect` CDN, `defer` script (tối ưu Core Web Vitals), ảnh `resizeImage(..., 640, "16:9")` + `loading="lazy"`.
  - **AI SEO / GEO / AEO (`theme-customer.xml`):** JSON-LD `@graph` kết nối thực thể (`WholesaleStore` + `Organization` `#organization`, `WebSite` + `SearchAction` `#website`, `WebPage` + `speakable` `#webpage`, `FAQPage` `#faq`, và `BlogPosting` động cho từng bài viết), khối FAQ `<details>/<summary>` sửa trực tiếp trong Layout, và `<noscript>` ngữ nghĩa cho crawler không chạy JS.
  - **Bảo vệ Cổng Nội bộ (`theme-internal.xml`):** Khóa cứng `noindex, nofollow, noarchive, nosnippet, noimageindex` kèm chặn rõ `googlebot`, `GPTBot`, `CCBot`, `PerplexityBot`, `ClaudeBot` + `Referrer-Policy: no-referrer`.

### Bài học #9 — Thiết kế Sàn TMĐT Thủy tinh gia dụng Lotus Glass tối ưu cho Khách hàng lớn tuổi
- **Tệp khách hàng mục tiêu:** Phần lớn là người lớn tuổi, mắt kém, không rành công nghệ, thao tác gõ bàn phím điện thoại chậm và dễ nhầm.
- **Chuẩn UX đã tích hợp vào `theme-customer.xml`, `mn-portal.js`, `mn-portal.css`:**
  1. **Giảm tối đa thao tác gõ phím (Zero-Typing / Tap-First):** Thanh **8 ô danh mục hình to** kiểu Shopee (`Ly uống nước`, `Ly trà & Cà phê`, `Bình & Ca nước`, `Chén & Tô`, `Dĩa thủy tinh`, `Hộp thực phẩm`, `Bộ quà tặng`, `Đặt hàng ngay`), nút lọc nhanh theo loại sản phẩm, **tìm kiếm bằng giọng nói tiếng Việt (`🎤 Nói` — Web Speech API `vi-VN`)**, và cụm nút **`−` / `+` to `44×44px`** trong giỏ hàng thay vì bắt gõ số.
  2. **Chỉnh cỡ chữ 1 chạm (`Vừa / Lớn / Rất lớn`):** Lưu `localStorage` (`mn_font_size_v1`), tự phóng to đồng bộ cả giao diện Blogger lẫn `#mn-platform-root`.
  3. **Hỗ trợ tức thì khi khách ngại thao tác:** Thanh đáy cố định trên điện thoại (`🏠 Trang chủ · 🛍️ Đặt hàng · 📞 Gọi ngay · 💬 Zalo`) sửa số điện thoại/Zalo ngay trong Blogger Layout (`HTML7`) không cần sửa code.
  4. **Đầy đủ chuẩn Blogger Post + Page:** Tách giao diện rõ ràng cho Trang chủ (`isHomepage`), Bài viết sản phẩm (`isPost`), Trang tĩnh (`isPage`: Giới thiệu, Hướng dẫn mua hàng, Chính sách đổi bể vỡ, Liên hệ), Danh mục Nhãn (`isLabelSearch`), Tìm kiếm (`isSearch`) và 404 thân thiện (`isError`).
  5. **Hòa quyện bản sắc `lotusglass.vn` + bố cục 5 khu vực của `lotusglass.blogspot.com`:**
     - Trang chủ hiển thị tuần tự: **Hero Slider 3 slide (thuần JS, không dùng jQuery/Owl)** → **Khu 1: Danh mục Catalogue** (4 nhóm lớn `Đồ uống`, `Đồ dùng bàn ăn`, `Đồ chứa / Trang trí`, `Bộ sản phẩm` đồng đều tỉ lệ 4:3 + 6 nút chạm nhanh) → **Khu 2: Sản phẩm mới** (nhãn `Sản phẩm mới`) → **Khu 3: Sản phẩm bán chạy** (nhãn `Bán chạy`) → **Khu 4: Sản phẩm đang khuyến mãi** (nhãn `Khuyến mãi`) → **Cổng Đặt Hàng Backend 2** → **Khu 5: Tin tức (bài đăng Blogger 3 cột)** → **FAQ/AI SEO** → **Footer 4 cột tối `#232323`** + cụm nút liên hệ nổi Desktop & thanh đáy Mobile (`0981 500 400`, `hieu.vq@phaleviettiep.com`).
     - Cơ chế nạp 3 kệ sản phẩm trang chủ dùng Vanilla JS gọi Blogger Public Feed (`/feeds/posts/summary/-/Nhãn?alt=json`) an toàn XSS, không bao giờ dính lỗi `thumb is not defined` hay xung đột jQuery/Bootstrap như theme cũ. Khi đăng bài Blogger chỉ cần gắn đúng nhãn (`Sản phẩm mới`, `Bán chạy`, `Khuyến mãi`) là sản phẩm tự lên kệ No-Code!

### Bài học #10 — Tránh lỗi `InvalidVariableException` trong `<b:skin>` của Blogger & Mô-đun hóa No-Code
- **Sự cố thực tế:** Khi dán `theme-customer.xml` vào Blogger, trình biên dịch skin của Blogger báo `com.google.blogger.b2.layouts.framework.skin.InvalidVariableException: The skin variables could not be parsed as they are not well-formed`.
- **Nguyên nhân gốc:** Trình phân tích XML ngoài của tệp theme bỏ qua nội dung bên trong `<b:skin><![CDATA[...]]></b:skin>`, nhưng máy chủ Blogger **tách riêng các thẻ `<Group>`/`<Variable>` ra bọc vào `<SkinVariables>...</SkinVariables>` và parse XML nghiêm ngặt**. Ký tự `&` chưa escape (`&amp;`) trong `description="Màu nền thẻ & khung sản phẩm"` và `description="Kiểu chữ & Bố cục..."` làm vỡ XML ngay lập tức; đồng thời `type="font"` chuẩn Blogger nên dùng `normal normal <size>px <family>` thay vì số `400`.
- **Giải pháp triệt để đã áp dụng:**
  1. Sửa toàn bộ `<Group>`/`<Variable>` trong `theme-customer.xml` và `theme-internal.xml` (loại bỏ `&` thô, dùng chuẩn `normal normal 16px Arial, Helvetica, sans-serif`, bổ sung nhóm màu nút Gọi/Zalo/Nhãn).
  2. Tích hợp **trình giả lập kiểm tra `<SkinVariables>` của Blogger ngay trong `scripts/validate_backend2_contract.py`** → `npm run check` và GitHub Actions CI tự động bắt lỗi `InvalidVariableException` trước khi đẩy code, không bao giờ tái diễn.
  3. Nâng cấp kiến trúc No-Code mở rộng: tách `Blog1` thành các `<b:includable>` tái sử dụng (`mnBreadcrumb`, `mnPostCard`, `mnPostSchema`), bổ sung khe cắm mở rộng `mn-before-portal` & `mn-after-blog`, và thêm widget ẩn `HTML8`/`HTML3` (`mn-system-config`) cho phép đổi URL Worker ngay trong Blogger **Bố cục (Layout)** mà không cần sửa HTML/XML.

### Bài học #11 — Hiển thị Đúng Dữ Liệu Thật Từ Database Trên Trang Chủ Công Khai (`mnPublicStorefront`) & Chuẩn Blogger Từ Kiểm Toán
- **Yêu cầu cốt lõi:** Trang chủ phải phản ánh **chính xác 100% dữ liệu trong Database Backend 2** (`Categories`, `Products`, `Units`, bảng giá `RETAIL` công khai, tổng lượt bán từ `SalesOrderItems` không hủy, và `PromotionCampaigns` đang trong khung giờ `ACTIVE`) ngay cả khi khách chưa đăng nhập — tuyệt đối không cứng hóa dữ liệu mẫu hay tách rời Blogger Label khỏi kho dữ liệu thật.
- **Giải pháp kiến trúc đã triển khai (`06_ApiGateway.gs`, `20_CatalogPricingService.gs`, `02_Database.gs`, `workers/backend2-proxy.js`, `api.js`, `theme-customer.xml`, `mn-portal.js`):**
  1. Thêm route công khai chỉ-đọc **`mnPublicStorefront`** (hỗ trợ cả `GET ?action=storefront` — không cần preflight `OPTIONS` — lẫn `POST mnPublicStorefront`, tổng **105 routes: 5 auth + 1 public + 99 business/admin**).
  2. **An toàn tuyệt đối:** Chỉ xuất DTO công khai (`Categories`, `Products`, giá niêm yết `RETAIL`, tổng `soldCount` tổng hợp, `PromotionCampaigns` đang hoạt động) — tuyệt đối không lộ PII, đơn hàng, giá sỉ/VIP riêng hay tồn kho nội bộ.
  3. **Cache thông minh 3 phút (`CacheService`):** Lượt tải tiếp theo đạt **0 lượt đọc Google Sheets**, và `MN_DB._cacheUpsertRow_()` tự động hủy cache tức thì mỗi khi Admin tạo/sửa `Categories`, `Units`, `Products`, `PriceLists`, `PriceListItems`, `PromotionCampaigns`, `PromotionWindows`.
  4. **Áp dụng kiến thức chuẩn Blogger từ kho kiểm toán (`E:\Project\Aloading\giaodienblog`):**
     - Chuẩn hóa toàn bộ `<b:section id="...">` sang **chỉ gồm chữ cái và chữ số** (không dấu gạch ngang `-`) và tự động kiểm tra trong `validate_backend2_contract.py`.
     - Áp dụng `noindex, follow` + canonical về trang chủ cho trang tìm kiếm/nhãn/lưu trữ để tránh loãng SEO; thêm `prefers-reduced-motion`, modal xem chi tiết thông số kỹ thuật sản phẩm dùng **100% delegated click (`data-mn-act`) không có inline `onclick`**, thời gian đọc ước tính và nút chia sẻ bài viết.
     - Cho phép khách chưa đăng nhập bấm **`+ Giỏ hàng`** ngay trên thẻ sản phẩm hoặc Modal thông số (đồng bộ thẳng vào `mn-portal.js` qua `mn:external-cart-add`) trước khi đăng nhập SĐT để chốt đơn.

### Bài học #12 — Đa ngôn ngữ VI (mặc định) / EN / ZH-TW & SEO 3 ngôn ngữ chuẩn Blogger (Nghiên cứu & Nâng cấp từ `2falive`)
- **Bài toán thực tế:** Người vận hành Lotus Glass đăng bài viết, tạo trang tĩnh và nhập sản phẩm **100% bằng Tiếng Việt**, nhưng website bán hàng cần phục vụ song song khách Việt (mặc định), khách nói Tiếng Anh và khách nói Tiếng Trung — đồng thời phải **chuẩn SEO quốc tế cho cả 3 ngôn ngữ** (không bị lỗi cloaking, không trùng lặp nội dung, không rò rỉ nhãn kỹ thuật `auto-i18n` / `i18n-*`).
- **Kiến trúc 3 tầng đã triển khai (tiến hóa từ `2falive` trong `E:\Project\Aloading\giaodienblog`):**
  1. **Tầng Database Storefront tự động dịch (`20_CatalogPricingService.gs`, `06_ApiGateway.gs`, `workers/backend2-proxy.js`):**
     - `GET ?action=storefront&lang=vi|en|zh-TW` (và `POST mnPublicStorefront` kèm `filters.lang`): mặc định `vi` không tốn chi phí dịch; khi gọi `en` hoặc `zh-TW`, ưu tiên bản dịch chỉnh tay trong `specifications_json.i18n[lang]` nếu có, còn lại tự động gom chuỗi tiếng Việt theo batch (`<= 2.200` ký tự/lần gọi `LanguageApp.translate`) và cache từng chuỗi 6 giờ + cache payload storefront theo từng ngôn ngữ trong `CacheService`. Mọi ghi mới/cập nhật danh mục/sản phẩm/giá/khuyến mãi tự hủy sạch cache cả 3 ngôn ngữ.
  2. **Tầng Giao diện & SEO 3 ngôn ngữ (`theme-customer.xml`, `mn-portal.js`):**
     - Thanh chuyển ngôn ngữ 1 chạm (`🇻🇳 VI | 🇬🇧 EN | 🇹🇼 中文`) đặt cạnh nút cỡ chữ ở đầu trang, mặc định `vi`, đồng bộ hai chiều với `mn-portal.js` qua sự kiện `mn:lang-changed` (riêng Cổng Nội Bộ `staff` giữ nguyên 100% Tiếng Việt).
     - **Chuẩn SEO đa ngôn ngữ Blogger:**
       - Khai báo `og:locale` + `og:locale:alternate` (`vi_VN`, `en_US`, `zh_TW`), `Organization.contactPoint.availableLanguage`, `WebSite.inLanguage`, và `BlogPosting.inLanguage` tự động khớp nhãn `i18n-en` / `i18n-zh-TW` / `vi-VN` bằng biểu thức Blogger v3.
       - Tự nhận diện ngôn ngữ bài viết/trang qua `detectPostLanguage()` (khớp pathname trong `.auto-i18n-language-nav`, nhãn `i18n-*`, hoặc marker trang `MN-I18N-PAGE`), gắn `lang` & `data-post-lang` lên `<article>`, và tự đồng bộ `<link rel="alternate" hreflang="vi|en|zh-TW|x-default">` vào `<head>`.
       - Ẩn triệt để nhãn kỹ thuật (`auto-i18n`, `i18n-*`, `id-*`) bằng cả CSS và `hideTechnicalLabels()` trên **mọi view**; bài viết trên lưới Tin tức lọc phía client (HTML gốc giữ đủ 3 ngôn ngữ cho crawler, tuyệt đối không cloaking, không `noindex` bài dịch).
       - Test tự động `tests/frontend-and-themes.test.js` kiểm tra **100% key `data-i18n`** tồn tại đầy đủ ở cả 3 bộ từ điển `vi` / `en` / `zh`.
  3. **Tầng Tự động dịch Bài viết & Trang tĩnh Blogger (`gas/MN_BLOGGER_I18N_AUTO_TRANSLATE.gs` + `gas/MN_BLOGGER_I18N_APPSSCRIPT.json`):**
     - Script GAS độc lập (tách khỏi Backend 2 Web App để không phải xin thêm OAuth Blogger trên hệ thống vận hành), nâng cấp so với `2falive`: dịch tự động **cả Bài viết (`/posts`) LẪN Trang tĩnh (`/pages`)**, bảo vệ tên thương hiệu (`Lotus Glass`, `MN_PPTANSAIGON`, `Zalo`, `VAT`, `0981 500 400`), không ghi đè bài đã chỉnh tay, và gắn thanh điều hướng `rel="alternate" hreflang` 2 chiều cho cả 3 bản.

### Bài học #13 — Lỗi Race Condition tạo trùng User (`SpreadsheetApp.flush()`) & Tăng tốc luồng xử lý dữ liệu GAS / Portal
- **Sự cố thực tế trên môi trường TEST (`Users`):**
  1. Tạo nhân viên `STAFF` (`0938141966` / `hieuvq.viettiep@gmail.com`) phát sinh **2 dòng trùng nhau** cách nhau 1,7 giây (`feb47c47...` lúc `03:18:51.723Z` và `17197e2c...` lúc `03:18:53.430Z`).
  2. Mỗi lệnh `MN_DB.update` / `MN_DB.insert` đơn lẻ mất tới **~3 giây** (VD: `Admin TEST` cập nhật `last_login_at` từ `03:17:19.883Z` đến `03:17:22.944Z` = **3.061ms**).
- **Nguyên nhân gốc đã xác định:**
  1. `mnAuthCreateStaffUser_` (`16_AuthenticationService.gs`) kiểm tra trùng ngoài lock, không bọc `MN_DB.withLock()`, không có `idempotency_key`, và chèn `Users` + `UserRoles` ở các lock rời nhau.
  2. `MN_DB.withLock()` (`02_Database.gs`) nhả `ScriptLock` **mà không gọi `SpreadsheetApp.flush()`**: trong GAS, `setValues()` bị đệm lại tới khi kết thúc script hoặc có lệnh đọc ép flush, nên request đến sau kịp lấy lock và đọc bảng `Users` cũ trước khi dòng vừa ghi được flush xuống Google Sheets. Đồng thời `Users` trong `00_Platform.gs` trước đây chỉ khai báo `UK('username')`, chưa khóa `UK('phone')` và `UK('email')`.
  3. Mỗi thao tác `MN_DB.insert`/`update` phát sinh **~20–24 RPC Google Sheets**: `formatTextColumns_` lặp `setNumberFormat('@')` 3–5 lần cho cả bảng đích lẫn `AuditLogs` (dù bảng đã định dạng `@` sẵn từ `04_BusinessTables.gs`), `journalStart_`/`idempotencyPut_` dùng `appendRow()` (ép flush đồng bộ), `journalFinish_` gọi `getLastRow()` + `getValue()` + 2 lần `setValue()`, `updateUnlocked_` gọi thêm `getLastRow()` + `getValue()` dù `_rowIndexCache` vừa đọc trong cùng lock, `doPost` gọi `MN_DB.clearCache()` xóa cả kết nối/header ấm, và `mnDbId_()` đọc `PropertiesService` lặp lại hàng chục lần mỗi request.
  4. Các thao tác nhiều dòng (`mnOrderCreateDraft_`, `mnOrderConfirm_`, `mnOrderCancel_`, `mnCrmCreateCustomer`, `mnCrmAddCustomerAddressForPrincipal_`, `mnKvProcessCustomerBatch`) lặp `MN_DB.insert`/`update` rời rạc từng dòng; phía Frontend (`mn-portal.js`) gọi `mnBackend2Health()` nối tiếp `mnAuthMe`, gọi lại `mnAuthMe` sau khi login/register đã trả đủ `user`, và báo giá giỏ hàng tuần tự `2N + 1` request.
- **Giải pháp triệt để đã triển khai:**
  1. **An toàn đồng thời & chống trùng:** Bắt buộc `SpreadsheetApp.flush()` trước khi nhả `ScriptLock` khi có ghi (`_dirtyInLock` trong `MN_DB.withLock()`); bọc `mnAuthCreateStaffUser_` trong 1 lock duy nhất với kiểm tra trùng chuẩn hóa SĐT/email (`CONFLICT`), `idempotency_key`, bù trừ nếu gán `UserRoles` lỗi; bổ sung `UK('phone')` và `UK('email')` (nullable SQL-like) vào `00_Platform.gs`; khóa form (`dataset.submitting`), nút (`dataset.busy`) và gắn `idempotency_key` ở `mn-portal.js`.
  2. **Giảm mạnh RPC trên `MN_DB` (`00_Config.gs`, `02_Database.gs`, `06_ApiGateway.gs`):** Memoize `mnDbId_()`, dùng `MN_DB.beginRequest_()` giữ ấm Spreadsheet/Sheet/Header giữa các request; kiểm tra định dạng `@` tại dòng 2 đúng 1 lần (`_formattedMaxRows`); thay `appendRow`/`setValue` lẻ bằng `setValues` có bộ đếm hàng trong lock để GAS tự gộp lô rồi flush 1 lần; cung cấp `MN_DB.batchInsertUnlocked_()` và `MN_DB.batchUpdateUnlocked_()` (dùng cho `UserRoles`, `SalesOrderItems`, `CustomerAddresses`, `StockReceiptItems`, `ShipmentItems`); rút gọn `AuditLogs` của `Users` bằng cách che `[REDACTED]` cho `password_hash`/`password_salt`.
  3. **Tăng tốc Auth/Catalog/Portal (`16_AuthenticationService.gs`, `17_AuthorizationService.gs`, `mn-portal.js`):** Cache phiên đọc qua `CacheService` (vẫn hủy tức thì khi logout/hết hạn), đặt cooldown 600s cho `mnAuthPruneExpiredSessions_`, kiểm tra catalog `CUSTOMER` từ `mnAuthzLoadCatalog_()`, bỏ qua `mnAuthzEnsureCustomerRole_` nếu khách đã có role `CUSTOMER` hoạt động; song song hóa `init()`, `mnCheckoutQuote()`, `mnStaffOrderQuote()`, `mnStaffSelectCustomer()`, `renderStaffInventoryTab()` và bỏ gọi `mnAuthMe` dư thừa sau login/register.

### Bài học #14 — Nâng cấp Cổng Nội Bộ chuẩn POS KiotViet & Xóa bỏ nhập tay UUID (`117 routes`)
- **Nhu cầu vận hành:** Phân tích luồng POS KiotViet (`sale/#/`) cho thấy nhân sự cần lên nhiều đơn song song, tìm nhanh không dấu theo tên/SKU/SĐT bằng phím tắt (`F1`/`F3`/`F4`/`F8`/`F9`/`Enter`), báo giá toàn đơn trong 1 lượt gọi, xem tồn kho khả dụng trực tiếp khi chọn món, và thao tác **Thêm / Sửa / Bật-Ngừng** toàn bộ danh mục, nhân sự, khách hàng, phiếu thu, hóa đơn VAT, vận đơn và khuyến mãi bằng modal/dropdown thay vì copy-paste UUID.
- **Lưu ý lược đồ đã phát hiện:** Bảng `Customers` **không có cột `phone`** (`phone` lưu ở `CustomerContacts` và `Users`), đồng thời một số hàm nội bộ cũ từng kiểm tra `principal.userType === 'STAFF'` (vô tình chặn `ADMIN`). Đã sửa triệt để ở `18_CRMAccessService.gs` (join `CustomerContacts`/`Users` và hỗ trợ cập nhật `phone`/`email` ngay trong `mnCrmUpdateCustomer`) và `20_CatalogPricingService.gs` (`['ADMIN', 'STAFF'].includes(principal.userType)`).
- **12 route Backend 2 bổ sung (`06_ApiGateway.gs` → 117 routes = 5 auth + 1 public + 111 business):**
  - Nhân sự & CRM: `mnAuthListStaff` (che mật khẩu), `mnAuthUpdateStaff`, `mnAuthSetStaffStatus` (chống tự khóa và khóa ADMIN cuối cùng), `mnCrmUpdateCustomer`, `mnCrmUpdateCustomerAddress`.
  - POS & Danh mục: `mnCatalogQuoteOrder` (báo giá trọn đơn gồm sản phẩm + VAT + phí giao trong 1 request — dùng cho cả Khách hàng & POS), `mnCatalogGetAdminWorkspace`, `mnCatalogUpdatePriceListItem`.
  - Tồn kho, Vận tải, Kế toán & Khuyến mãi: `mnInventoryGetStaffWorkspace`, `mnDeliveryListStaffResources`, `mnFinanceGetStaffWorkspace`, `mnPromotionGetAdminWorkspace` (kèm mở rộng tìm kiếm `mnOrderList` theo tên khách, SĐT và ghi chú).
- **Nâng cấp UI (`assets/mn-platform/mn-portal.js`, `assets/mn-platform/mn-portal.css`):** Tab `📊 Tổng quan` (báo cáo doanh số ngày, hàng sắp hết tồn, đơn chờ duyệt), Workspace POS chia 2 cột kèm multi-tab lưu `localStorage` (`mn_staff_pos_tabs_v1`), Mẫu đơn POS (`mn_staff_pos_presets_v1`), Dán nhanh SKU+SL từ Excel, chip ngày giao thông minh, điều hướng phím tắt `F1`/`F3`/`F4`/`F8`/`F9`/`Alt+Q`/`Alt+S`/`↑/↓/Enter`, chế độ Thêm nhanh / Nhập SL trước, thao tác đơn hàng loạt (Duyệt/Xuất CSV/In nhiều phiếu/Nhân bản sang POS), lọc ngày, Công cụ Nhập/Sửa bảng giá hàng loạt (`-X%`/`+X%`/Làm tròn 1.000đ/Excel), xuất Excel `.csv` UTF-8 BOM ở mọi bảng chính, modal thêm/sửa tức thời, dải KPI tổng quan, sub-tab gọn gàng và in phiếu `@media print` (`npm run check` vượt toàn bộ 17/17 test).

### Bài học #15 — Hoàn thiện Bàn giao Phiếu Công Nợ 2 Chiều (Thủ kho Giao nhanh + Sale Tự nhận) & Liên kết Chặt Đơn hàng (`81 bảng`, `157 routes`)
- **Nhu cầu vận hành:** Kế thừa ý tưởng bàn giao phiếu nợ từ Legacy KV Debt nhưng tách biệt hoàn toàn với Backend 1 đóng băng; tối ưu theo thực tế vận hành kho (thủ kho ít dùng phần mềm, hay giao phiếu giấy trực tiếp cho Sale) và đảm bảo liên kết chặt chẽ giữa **Đơn hàng (`SalesOrders`) ↔ Chuyến giao (`Shipments`) ↔ Phiếu nợ bàn giao (`DebtHandoverSlips`) ↔ Phiếu thu (`Receipts`) ↔ Sổ công nợ (`CustomerLedger`)**.
- **Kiến trúc dữ liệu & RBAC (`07_FinanceLoyalty.gs`, `19_AuthorizationSeed.gs`, `21_SalesOrderService.gs`, `25_FinanceLoyaltyService.gs`, `29_MediaDriveService.gs`, `32_DebtHandoverService.gs`):**
  1. Bổ sung 3 bảng chuẩn hóa trong module `FINANCE_LOYALTY`: `DebtHandoverBatches` (đợt bàn giao, hỗ trợ `source_type` gồm `INTERNAL_ORDERS`, `IMPORT_EXCEL`, `MANUAL`, `MIXED`, `SALES_SELF_CLAIM`), `DebtHandoverSlips` (chi tiết phiếu công nợ gắn tùy chọn `SalesOrders`/`Customers`/`Receipts`/`Files`), `DebtHandoverEvents` (`appendOnly: true` — nhật ký nhận phiếu, chăm sóc, hẹn trả, thu tiền, đối soát, đồng bộ/hủy đơn) → tổng **81 bảng nghiệp vụ, 235 FK**.
  2. Bổ sung 8 quyền `DEBT_HANDOVER.*` (gồm `DEBT_HANDOVER.SELF_CLAIM` cho `SALES`/`ADMIN`, và cấp `DEBT_HANDOVER.READ` + `DEBT_HANDOVER.CREATE` cho `WAREHOUSE_DISPATCH` — không cấp quyền xác nhận tiền/đối soát) → tổng **85 quyền, 161 grants** và 8 route Gateway (`mnDebtHandoverGetWorkspace`, `mnDebtHandoverCreateBatch`, `mnDebtHandoverRespond`, `mnDebtHandoverLogFollowUp`, `mnDebtHandoverSubmitCollection`, `mnDebtHandoverConfirmCollection`, `mnDebtHandoverReconcileSlip`, `mnDebtHandoverManageBatch` → tổng **157 routes**).
  3. **Hai luồng bàn giao linh hoạt sát thực tế kho:**
     - **Luồng 1 — Thủ kho / Kế toán / Admin phân giao:** Tạo đợt từ đơn nội bộ còn nợ (tự join `ShipmentItems`/`Shipments`/`Users` để điền sẵn `deliverer_name`, `delivery_date`, `shipmentCode`) hoặc dán Excel/CSV; phiếu khởi tạo ở `PENDING_ACCEPT`, Sale có thể nhận lẻ, nhận cả đợt hoặc chọn nhiều phiếu (`ACCEPT_SLIPS`).
     - **Luồng 2 — Sale tự khai báo nhận phiếu từ Thủ kho (`self_claim: true`, `DEBT_HANDOVER.SELF_CLAIM`):** Khi thủ kho giao giấy trực tiếp không nhập máy, Sale tự chọn đơn hàng thuộc phạm vi của chính mình (khóa chặt bằng `mnAuthzRequireOrderScope_`), chọn tên thủ kho giao + chụp ảnh phiếu giấy lên Drive (`proof_file_id`/`proof_url`), phiếu vào thẳng `ACCEPTED` (`source_type = 'SALES_SELF_CLAIM'`, đợt `IN_PROGRESS`) để theo dõi/thu tiền ngay và tự gửi `Notification` (`DEBT_HANDOVER_SELF_CLAIMED`) cho Thủ kho + Kế toán/Admin đối chiếu.
  4. **Liên kết đơn hàng & bảo toàn công nợ 2 chiều:**
     - `mnOrderGetDetail_` (nhân viên) trả về `debtHandoverSlips` liên kết trực tiếp để tra cứu và thao tác nhanh ngay trên Chi tiết đơn hàng (ẩn hoàn toàn với tài khoản Khách hàng).
     - `mnOrderCancel_` **chặn hủy đơn** nếu đơn có phiếu nợ đã thu (`collected_amount > 0`) hoặc đang chờ duyệt thu (`pending_collection_amount > 0`), và **tự động hủy phiếu nợ chưa thu** (`mnDebtHandoverCancelByOrderUnlocked_`), tính lại tổng đợt và gửi thông báo cho Sale.
     - Khi Sale báo thu (`COLLECTION_SUBMITTED`) → tự tạo `Receipts` trạng thái `PENDING`; khi Kế toán xác nhận (`CONFIRM`), giao dịch nguyên tử trong 1 lock xác nhận `Receipts`, tạo `ReceiptAllocations`, ghi `CustomerLedger` (`CREDIT`), cập nhật `SalesOrders.paid_amount_cache`/`payment_status` và đồng bộ trạng thái phiếu/đợt. Phân bổ/đảo phân bổ trực tiếp tại `Kế toán & VAT` cũng đồng bộ ngược chính xác cho cả đơn đã cọc trước bàn giao lẫn phiếu có điều chỉnh chênh lệch.
  5. **Giao diện Cổng Nội Bộ nâng cấp trọn bộ (`mn-portal.js`, `mn-portal.css`):** Tab `📋 Công nợ & Bàn giao` cho `ADMIN`, `ACCOUNTANT`, `SALES`, `WAREHOUSE_DISPATCH` với badge đếm sống (`#mn-nav-debt-badge`), chế độ xem **Thẻ Mobile (`📱 Thẻ`) / Bảng (`📋 Bảng`)** tự động theo màn hình `<768px`, tìm kiếm tại chỗ không ngắt bộ gõ Tiếng Việt (IME-safe), tích chọn hàng loạt `ACCEPT_SLIPS`, modal `📅 Đổi hạn` (`UPDATE_DUE_DATE` cho cả phiếu và toàn đợt), tự gắn `proof_file_id` khi tải ảnh Drive, màn hình Thủ kho 3 bước siêu gọn + lọc đơn đã giao, nút mở thẳng phiếu nợ 1 chạm trên thông báo `DEBT_*` ở tab Vận hành, gọi nhanh `tel:`, copy nhắc nợ Zalo, in **Biên bản bàn giao 2 bên** và xuất CSV.
  6. **Cập nhật môi trường TEST sau deploy bundle mới:** Chạy `mnCreateBusinessTables()` (tự tạo thêm 3 tab mới không ảnh hưởng 78 tab cũ; dịch vụ cũng có cơ chế tự khởi tạo an toàn nếu thiếu tab) và `mnSeedAuthorizationCatalogAndLog()` (nạp idempotent 8 quyền + 21 grants mới).

### Bài học #16 — Chuẩn hóa Design System 3 Tầng (`ui-ux-pro-max`), WCAG 2.2 AA+, Khung Ảnh Thủy Tinh `1:1` & Three.js r185
- **Vấn đề phát hiện khi kiểm toán đối chiếu bộ quy tắc `ui-ux-pro-max` (`194` reasoning rules, `141` UX guidelines, `52` quy tắc `threejs.csv`):**
  1. Màu nhấn cam cũ (`#ec5f1a` trên `theme-customer.xml` và `#f97316` trên `mn-portal.css`) chỉ đạt tương phản `4.08:1` và `2.80:1` trên nền trắng, trượt chuẩn WCAG AA `4.5:1` đối với khách hàng lớn tuổi; nút cỡ chữ và chuyển ngôn ngữ chỉ cao `32px` (`< 44px`).
  2. `.mn-product-image` trong `mn-portal.css` từng dùng `aspect-ratio: 4 / 3` + `object-fit: cover` (và `.mn-shop-media img` dùng `object-fit: cover`), làm cắt mất 25% miệng và đế ly khi hiển thị bộ `6,614` ảnh chuẩn studio `1:1` (`1200×1200` nền `#FFFFFF`).
  3. `theme-internal.xml` thiếu nạp Google Fonts `Plus Jakarta Sans`, bảng dữ liệu POS/Kế toán thiếu `position: sticky` cho `<thead>`, thiếu `tabular-nums`, dùng `z-index: 9999`, và modal thiếu bẫy focus + `aria-labelledby`.
  4. Gian hàng 3D (`tools/build_3d_showroom_top20.py`) từng dùng `three@0.169.0`, `THREE.Clock`/`PCFSoftShadowMap` đã deprecated, không dừng render khi ẩn tab, không `dispose()` geometry/material khi hot-swap `.glb`, và 2 sidebar cố định che kín màn hình `<820px`.
- **Giải pháp đã triển khai & khóa tự động trong CI (`validate_backend2_contract.py` + `frontend-and-themes.test.js`):**
  1. Cài đặt bộ 7 kỹ năng chuẩn vào `.agents/skills/`, xuất `docs/brand-guidelines.md`, `design-system/lotus-glass/MASTER.md` + 4 surface overrides, và tệp token 3 tầng `assets/mn-platform/mn-tokens.json` (tự động kiểm tra tương phản WCAG AA `>= 4.5:1` trong `npm run validate`, nâng `--mn-accent-strong` lên `#c2410c` đạt `5.68:1`).
  2. Chuyển toàn bộ khung ảnh sản phẩm thủy tinh sang `1:1` + `#ffffff` + `object-fit: contain`, nâng vùng chạm thanh công cụ người lớn tuổi lên `44×44px`, bổ sung vùng thông báo giỏ hàng `aria-live="polite"`, chuẩn hóa tự động khoảng trắng/dấu gạch khi nhập SĐT, thay Emoji điều hướng bằng inline SVG `mnIcon()`, thêm chế độ bảng POS `Thoáng / Gọn` (`mn_staff_density_v1`), `tabular-nums`, `sticky <th>` và biểu đồ Bullet KPI ở tab `Tổng quan`.
  3. Nâng cấp Gian hàng 3D lên `three@0.185.1`, `THREE.Timer`, `PCFShadowMap`, `setAnimationLoop` tự nghỉ khi ẩn tab, `disposeObject3D` chống rò rỉ VRAM, lon đối chứng kích thước thật `330ml` (`66×115mm`) và ngăn kéo đáy 3 chế độ trên điện thoại; nâng cấp `REVIEW_BOARD.html` với `IntersectionObserver`, phím tắt `←/→/Ctrl+S/Esc` & gán hàng loạt `Shift+Click`; bổ sung `tools/build_marketing_banners.py` và `tools/build_b2b_deck.py` (Chart.js 4.4.1).

### Bài học #17 — Kiểm toán Thực Chiến Đa Thiết Bị Trên `lythuytinhvietnam.blogspot.com` (`1440×900` PC · `768×1024` Tablet · `375×812` Mobile)
- **Các lỗi thực tế phát hiện qua phiên duyệt trực tiếp trên trình duyệt:**
  1. **Lỗi Runtime chặn mở ngăn kéo Giỏ hàng:** `renderCartDrawer()` trong `theme-customer.xml` gọi nhầm `displayPrice(p, uo.unitPrice)` thay vì `effectiveDisplayPrice(...)`, ném `Uncaught ReferenceError: displayPrice is not defined` khiến nút `🛒 Giỏ hàng` trên Header không mở được drawer khi giỏ có sản phẩm đa ĐVT.
  2. **Tràn ngang `3.18×` bảng Giỏ hàng & lỗi giãn Checkbox trên Mobile `375×812`:** Bảng giỏ hàng khách lẻ 5 cột rộng `974px` trong khung `306px` che khuất cột SL/Giá/Xóa; bộ chọn `.mn-auth-grid input` áp `width: 100%; min-height: 40px` lên cả `input[type="checkbox"]` làm giãn ô `"Xe tải nhỏ tiếp cận được"`, và `label { display: grid }` đẩy dấu `*` bắt buộc xuống dòng riêng.
  3. **Chiếm dụng chiều cao màn hình & nhiễu thông tin thẻ sản phẩm:** Quy tắc `@media (max-width: 520px)` từng thu nhỏ `.mn-font-btn`/`.mn-lang-btn` xuống `28px`; 10/21 danh mục trống `0 sản phẩm` kéo dài khu Catalogue hơn `4.239px` trên điện thoại; thẻ sản phẩm cao `605px` chứa chip ĐVT trùng giá và nút `So sánh` va chạm thanh đáy `.mn-mobile-bar`; chuyển nhanh `VI/EN/中文` bị đua bất đồng bộ và sót chuỗi bộ lọc `#mn-sf-toolbar`.
- **Giải pháp triệt để đã khóa bằng Unit Test (`frontend-and-themes.test.js`):**
  1. Sửa `effectiveDisplayPrice` trong `renderCartDrawer()`, bổ sung bộ đếm tuần tự `sfReqSeq` chống race condition khi chuyển ngôn ngữ, và dịch 100% nhãn `#mn-sf-toolbar`, ĐVT (`Cái/Bộ/Hộp/Lố/Thùng`), quy cách thùng & thanh so sánh sang `VI / EN / 中文`.
  2. Chuyển bảng giỏ hàng Guest & Member sang `.mn-cart-responsive-table` (tự xếp dạng thẻ Mobile `0px` tràn ngang dưới `768px`), tách `input:not([type="checkbox"]):not([type="radio"])`, đổi `label` sang `flex-wrap` giữ dấu `*` cùng hàng, và ẩn thuật ngữ kỹ thuật nội bộ (`Backend 2 · READY`, `Nội bộ / Admin`) khỏi giao diện khách mua lẻ.
  3. Lọc ưu tiên danh mục có hàng + nút thu gọn `8` danh mục đầu, rút gọn thẻ sản phẩm sang lưới `2` cột chuẩn TMĐT trên điện thoại `350px+` (tự chuyển `1` cột khi khách bật cỡ chữ `Rất lớn`), đưa nút `♡` lên góc ảnh, lọc bỏ chip ĐVT trùng hệ số, ghim thanh `Số lượng + Thêm vào giỏ` dính đáy Modal (`.mn-modal-sticky-cta`), và chuẩn hóa điểm gãy Tablet/Mobile tại `768px`.

### Bài học #18 — Vá 5 Lỗi Hợp Đồng Liên Tầng (GAS Gateway / Cloudflare Worker / Media CacheService / Python CLI)
- **Các lỗi ẩn phát hiện khi đối chiếu xuyên suốt `gas/db/` ↔ `workers/backend2-proxy.js` ↔ `tools/*.py`:**
  1. **Trần body cứng `65.536` ký tự trong `06_ApiGateway.gs`:** Worker đã nới lên `512 KB` cho bulk admin, nhưng `doPost(e)` trên GAS vẫn chặn cứng `MAX_BODY_CHARS: 65536` trước khi parse JSON, làm vỡ `mnCatalogBulkUpsert` (các batch 150–212 KB) và upload ảnh `mnMediaSaveDriveAsset`.
  2. **Lệch danh sách `BULK_ADMIN_ACTIONS` ở `workers/backend2-proxy.js`:** Chứa 2 action không tồn tại (`mnKvImportCustomers`, `mnKvProcessCustomerBatch`) và thiếu 5 action bulk thật (`mnCrmBulkCreateCustomers`, `mnKvStageCustomerRows`, `mnKvStageOrderRows`, `mnKvImportCustomerXlsx`, `mnKvImportOrderXlsx`).
  3. **Lỗi hoa/thường khi xóa Edge Cache (`purgeStorefrontEdgeCache`):** `buildStorefrontCacheKey` lưu key chữ thường (`zh-tw`), nhưng `purgeStorefrontEdgeCache` xóa key trộn hoa/thường (`zh-TW`, `zh-CN`, `zh-Hant`, `zh-Hans`) nên cache bản dịch không bị xóa khi sửa sản phẩm/khuyến mãi/media.
  4. **Sai tên trường xác thực trong script Python:** `tools/import_priced_catalog.py` và `tools/publish_media_cdn.py` gửi `token` thay vì `sessionToken` như `06_ApiGateway.gs` yêu cầu (`mnAuthzResolvePrincipal_(body.sessionToken)`), khiến `--execute` và `--mode gas-drive` sẽ thất bại xác thực khi chạy live.
  5. **Vượt trần `100 KB`/value của GAS `CacheService`:** `publish_media_cdn.py` từng cắt mảnh `135 KB` raw (~`180 KB` base64) vượt trần cứng `100 KB` của `CacheService.put()` khi `total_chunks > 1`, và `29_MediaDriveService.gs` thiếu chốt chặn kích thước mảnh; đồng thời CI workflow thiếu theo dõi `assets/mn-platform/**/*.json` (`mn-tokens.json`).
- **Giải pháp triệt để đã khóa bằng test & validator:**
  1. `06_ApiGateway.gs`: thêm `BULK_MAX_BODY_CHARS: 524288` và `BULK_ACTIONS` (9 action), kiểm tra `512 KB` trước `JSON.parse` và áp trần `64 KB` / `512 KB` theo đúng `action`; `29_MediaDriveService.gs`: thêm chốt `MN_MEDIA_MAX_CHUNK_B64_CHARS = 95000`.
  2. `workers/backend2-proxy.js`: đồng bộ 1:1 `BULK_ADMIN_ACTIONS` với `MN_API.BULK_ACTIONS` và chuẩn hóa `.toLowerCase()` + khử trùng trong `purgeStorefrontEdgeCache`.
  3. `tools/import_priced_catalog.py` & `tools/publish_media_cdn.py`: đổi sang `sessionToken`; `publish_media_cdn.py` gửi single-shot khi `<= 340 KB` raw (`~453 KB` base64, bỏ qua `CacheService`) và cắt mảnh `60 KB` raw (`~80 KB` base64) khi lớn hơn.
  4. `scripts/validate_backend2_contract.py` khóa cứng parity 1:1 `BULK_ACTIONS == BULK_ADMIN_ACTIONS`; `.github/workflows/build-gas-bundle.yml` thêm `assets/mn-platform/**/*.json`; `tests/helpers/gas-runtime.js` mô phỏng trần `100 KB` của `CacheService`; bổ sung test trong `auth-rbac-security.test.js`, `worker-proxy.test.js`, và `tools/test_pipeline_contracts.py`.

### Bài học #19 — Hoàn thiện Luồng Quản Lý Công Nợ, Nhập Nhanh & Tải/Xem Nhiều Ảnh Chứng Từ
- **Mục tiêu thực tế:** Cho phép chủ/kế toán/Sale nhập ngay phiếu công nợ giấy kèm **nhiều ảnh chứng từ** (tải nhiều file, chụp camera điện thoại, kéo thả, dán `Ctrl+V`), xem lightbox toàn màn hình và theo dõi gom theo từng khách hàng trước khi đối soát.
- **Nâng cấp đã triển khai:**
  1. **Ảnh chứng từ xem được đa thiết bị (`29_MediaDriveService.gs`):** Giữ thư mục `proofs/` ở chế độ riêng tư (không duyệt thư mục), nhưng bật `ANYONE_WITH_LINK / VIEW` trên từng tệp chứng từ khi tải lên (`make_public !== false`), bổ sung quyền `DEBT_HANDOVER.TRACK` vào `canProof` để Sale/KT đều tải ảnh được; Frontend thêm `proofFallbackUrl()` tự chuyển qua Worker `?action=media&id=...` khi link `lh3` lỗi.
  2. **Mở rộng dịch vụ công nợ (`32_DebtHandoverService.gs`):** Hỗ trợ `auto_accept: true` (vào thẳng `ACCEPTED`/`IN_PROGRESS`), tự sinh mã phiếu `CN-YYMMDD-NN-XXXX` khi để trống, gắn ảnh riêng từng phiếu + mảng `extra_proofs` (tới 10 ảnh/lần); `mnDebtHandoverLogFollowUp_` hỗ trợ `attach_proof_only: true` + `set_as_primary_proof: true` (cho phép Admin/KT đính ảnh cả trên phiếu `PENDING_ACCEPT`); `mnDebtHandoverGetWorkspace_` trả thêm `proofGallery`, `proofCount`, `summary.missingProofSlips` và `customerSummaries`.
  3. **Giao diện Cổng Nội Bộ (`mn-portal.js`, `mn-portal.css`):** Nút **`📷 + Nhập nhanh phiếu & Ảnh`**, modal **`🖼 Hồ sơ ảnh chứng từ`** (lightbox Next/Prev + thumbnail rail + form tải thêm nhiều ảnh + chip ghi chú nhanh + `Ctrl+V`/drag-drop), lọc **`📷 Chưa có ảnh`**, subtab **`👥 Theo khách`** tổng hợp nợ/đã thu/quá hạn/ảnh chứng từ, và chip hẹn ngày nhanh trong modal Theo dõi.

### Bài học #20 — Quét Ảnh Danh Sách Bàn Giao & Đơn KiotViet Tự Nhập Công Nợ (Hybrid Gemini Vision + Tesseract.js BBox)
- **Thực tế vận hành:** Mỗi đợt bàn giao thường gửi kèm ảnh bảng Excel/Zalo (`Ngày | Khách | Mã số đơn | Tiền | Sale ở dòng đầu | Ngày bàn giao ở dòng đầu`) và ảnh chụp chi tiết đơn KiotViet trên điện thoại (`DH067158`, SĐT, SKU `VTC...`, tổng tiền, trạng thái tiền mặt).
- **Kiến trúc Hybrid 2 lớp (`06_ApiGateway.gs` → 158 routes, `32_DebtHandoverService.gs`, `workers/backend2-proxy.js`, `mn-portal.js`):**
  1. **Lớp AI (chính xác nhất):** Route `mnDebtHandoverScanImage` (nằm trong `BULK_ACTIONS`/`BULK_ADMIN_ACTIONS` 512 KB) gọi Gemini Vision (`MN_GEMINI_API_KEY` trong Script Properties, gửi qua header `x-goog-api-key`, tuyệt đối không đặt trong URL; model mặc định `gemini-2.5-flash`). Tự fill-down Sale & ngày bàn giao từ dòng đầu, khớp `matchedSalesUserId` và làm giàu SĐT khách hàng.
  2. **Lớp trình duyệt (0 cấu hình, fallback tự động):** Nếu chưa gắn `MN_GEMINI_API_KEY` hoặc Gemini lỗi, backend trả `fallbackToClientOcr: true` để trình duyệt nạp lười `Tesseract.js@5` (`vie+eng`), tiền xử lý `<canvas>` phóng `2.5×` + grayscale + tăng tương phản, nhóm từ theo tọa độ `bbox` để giữ nguyên cột Excel, và phân tích cả 2 dạng (`HANDOVER_TABLE` & `KIOTVIET_ORDER`).
  3. **Smart Merge & Khớp mã rút gọn:** `mergeScannedDebtRows` tự động gộp ảnh đơn `DH067158` vào đúng dòng `67158` trong bảng danh sách (bổ sung SĐT, ghi chú SKU và gắn ảnh chứng từ riêng cho dòng đó, không tạo trùng). Phía Backend `mnDebtHandoverCreateBatch_` cũng tự khớp `67158` ↔ `SalesOrders.order_code = DH067158` qua `ordersByShortNum`.

### Bài học #21 — Phân tích Toàn bộ 5 Tệp KiotViet Gốc (`30/12/2026`), Phân Trang Công Nợ Máy Chủ & Phân Loại Ghi Chú
- **Phát hiện thực tế khi kiểm toán `data/Kiotviet/` (`578` KH, `2.453` đơn / `5.084` dòng hàng, `312` SP, `3` bảng giá):**
  1. **Trần cắt âm thầm `350` phiếu của `mnDebtHandoverGetWorkspace_`:** nếu nạp `2.395+` phiếu công nợ từ KiotViet mà không phân trang phía máy chủ, UI sẽ mất trắng >2.000 phiếu và lệch tổng.
  2. **Mã khách `{DEL}` & thiếu trong `DanhSachKhachHang`:** `65` mã `{DEL}` (`221` đơn, tự khôi phục `44/65` mã sống) và `16` mã ngoài danh sách; `1` SĐT trùng `0903199945` (`KHTSG048` / `SG6092`); `2` mã rác `SP000001`/`SP000002` (`a123`); `24` SKU hợp lệ chưa có trong Master V6 và `17` SKU V6 thiếu giá nay có giá từ `BangGia`; `161` ảnh `lh3.googleusercontent.com/d/...` sẵn.
  3. **Đối soát lệch số trên ảnh Excel bàn giao mẫu:** `DH067292` (Excel `Trần Dương | 2.770.200đ` vs KiotViet `CH Cô Bảy | 2.045.687đ`) và `DH067293` (Excel `2.683.000đ` vs KiotViet `2.346.957đ`).
- **Nâng cấp đã triển khai:**
  1. `32_DebtHandoverService.gs`: bổ sung lọc & phân trang phía máy chủ (`query`, `status`, `batchId`, `salesUserId`, `dateFrom`, `dateTo`, `page`, `limit` mặc định `350`, tối đa `1.000`, trả `pagination` trong khi `summary`/`batches`/`salesSummaries`/`customerSummaries` luôn tính trên **100%** phiếu), nâng `batches` `120 → 200`, và tự khử hậu tố `{DEL}` khi khớp `customer_code`.
  2. `22_KiotVietOrderImport.gs`: bổ sung `mnKvOrderClassifyNote_()` tự gắn nhãn `BREAKAGE` / `PROMOTION` / `GIFT` / `VAT` / `DELIVERY` / `PAYMENT` + trích SĐT khi tạo `KVNoteReviews`.
  3. `mn-portal.js`: hiển thị đúng KPI/pill tổng từ `ws.summary` khi phân trang, thêm nút `← Trước / Sau →`, `🔍 Lọc toàn bộ trên máy chủ` và `Xem thêm khách hàng` (giới hạn DOM ban đầu `100` dòng).
  4. Bộ công cụ Python `tools/process_kiotviet_exports.py` & `tools/import_kiotviet_debt_batches.py` (nạp resumable theo `--scope dec2026|completed|customers|all`, **bỏ qua 100% `Khách đã trả` / nợ KiotViet — mặc định toàn bộ phiếu là chưa thu tiền `paid = 0`**).

---

## 4. Trạng thái Môi trường TEST & Hướng dẫn Bàn giao

### Đã xác nhận hoàn tất trên môi trường mã nguồn & đối chiếu live
- **Mã nguồn Backend 2 hiện tại (nhánh `feature/blogger-cdn-assets`):** **81 bảng nghiệp vụ** (+ 4 bảng hạ tầng), **235 FK**, **6 roles / 85 permissions / 161 grants**, **158 API Gateway routes** (`5 auth + 4 public + 149 business/admin`), **42 tệp nguồn** gộp vào `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs` (0 hàm trùng, SHA-256 kiểm chứng).
- **Trạng thái môi trường TEST thực tế (kiểm tra lần cuối):**
  - Trước đây workbook TEST đã có 78 bảng, 6 roles / 77 permissions / 140 grants, bootstrap xong `ADMIN` đầu tiên (`0981500400`).
  - **Quan sát live mới nhất trên `https://lotusglass.ksprovip7777.workers.dev/?action=health` (và `?action=storefront&lang=vi`):** hiện đang trả `502 BACKEND2_UPSTREAM_INVALID_RESPONSE` (GAS upstream trả trang HTML lỗi/đăng nhập hoặc deployment URL `/exec` cũ không còn hợp lệ). Cần kiểm tra lại deployment Web App GAS TEST (`Anyone` access) và biến `BACKEND2_GAS_URL` trên Worker.
- **Checklist Go-Live bắt buộc theo đúng thứ tự:**
  1. **Deploy GAS Backend 2:** Dán bản `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs` mới nhất vào GAS TEST → **Deploy → Manage deployments → Edit → New version** (access: *Anyone*), chạy `mnCreateBusinessTables()` (bổ sung đủ 81 bảng nếu thiếu 3 bảng `DebtHandover*`) và `mnSeedAuthorizationCatalogAndLog()` (nạp idempotent 85 permissions / 161 grants).
  2. **Deploy Cloudflare Worker:** Cập nhật mã nguồn `workers/backend2-proxy.js` mới nhất lên Worker `lotusglass.ksprovip7777.workers.dev`, xác minh `BACKEND2_GAS_URL` (URL `/exec` mới) và `ALLOWED_ORIGINS` (đủ origin của cả blog Khách hàng lẫn blog Nội bộ, chuỗi thuần không có `[...]`). Xác nhận `GET /?action=health` trả `200 READY`.
  3. **Commit & ghim SHA CDN mới cho 2 Theme Blogger:** Sau khi commit toàn bộ thay đổi trên `feature/blogger-cdn-assets` (gồm Bài học #16, #17, #18), lấy SHA 40 ký tự mới nhất, cập nhật pin `cdn.jsdelivr.net/gh/ksprovip7777/blogweb@<SHA>/...` trong `theme-customer.xml` và `theme-internal.xml`, commit ghim SHA và push lên `feature/blogger-cdn-assets` (**không merge `main`**).
  4. **Cập nhật Blogger:** Dán `theme-customer.xml` và `theme-internal.xml` đã ghim SHA mới vào 2 blog Blogger tương ứng.
  5. **Đẩy ảnh chuẩn & danh mục 330 SKU có giá:** Chạy `python tools/lotus_cli.py publish-cdn --mode gas-drive --only-priced` (hoặc `--mode static-base` cho R2) rồi `python tools/lotus_cli.py push-catalog --delta --execute`.
  6. Nếu bảng `Users` trên Google Sheet TEST còn dòng nhân viên trùng cũ, đối chiếu `UserRoles` rồi dọn trước khi chạy `mnAuditRelationalIntegrityReadOnlyAndLog()`.

### Gợi ý tối ưu AI SEO (GEO/AEO) vận hành hàng ngày trên Blogger (Không cần code)
1. **Trang tĩnh giới thiệu nguồn trích dẫn chuẩn AI:** Vào Blogger → **Trang → Trang mới**, tạo trang *Giới thiệu & Bảng năng lực cung cấp MN_PPTANSAIGON* (ghi rõ: tên pháp nhân/thương hiệu, danh mục sản phẩm chính, quy cách đóng gói, khu vực giao hàng TP.HCM/Miền Nam, chính sách VAT, thông tin liên hệ NAP nhất quán) rồi gắn vào widget **Menu điều hướng (PageList1)**.
2. **Tùy biến giao diện:** Vào **Chủ đề → Tùy chỉnh → Nâng cao** để đổi màu chủ đạo, font chữ, độ bo góc mà không sửa XML.
3. **Sửa nội dung banner, thông báo, FAQ, Footer:** Vào **Bố cục (Layout)** → bấm biểu tượng bút chì trên từng khối (`Thông báo trên cùng`, `Menu điều hướng`, `Tóm tắt thương hiệu & FAQ`, `Footer Cột 1–3`) để cập nhật trực tiếp.
4. **Viết bài chuẩn AEO/GEO:** Mỗi bài viết trên Blogger nên điền **Mô tả tìm kiếm (Search Description)**, mở đầu bằng đoạn tóm tắt trả lời trực diện 40–60 từ, dùng tiêu đề `H2/H3` dạng câu hỏi, bảng thông số rõ ràng (dung tích ml, đường kính, chất liệu, quy cách thùng) và gắn nhãn (Label) nhất quán.

---

## 5. Lệnh Kiểm chứng Bắt buộc cho Kỹ sư & AI Tiếp quản

```bash
# Chạy toàn bộ: build GAS bundle -> kiểm tra hợp đồng & XML -> chạy toàn bộ test tự động
npm run check

# Chạy riêng từng bước
npm run build:bundle
npm run validate
npm test
```

> **Quy tắc cập nhật Brain:** Bất cứ khi nào phát hiện lỗi thực tế trên GAS/Cloudflare/Blogger, thay đổi schema, thêm route/action, hoặc thay đổi quy trình deploy, hãy bổ sung ngay 1 mục mới vào **Mục 3 (Sổ Bài Học Thực Chiến)** và cập nhật **Mục 4 (Trạng thái)** của tệp `PROJECT-BRAIN.md` này trước khi kết thúc phiên làm việc.
