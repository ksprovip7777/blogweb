# BLOGGER XML MASTER ENGINEERING HANDBOOK
### Cẩm Nang Kiến Trúc Template, Đặc Tả Kỹ Thuật & Tương Tác Serverless Backend (Layout v2 / v3)
*Tài liệu chuẩn mực dành cho Kỹ sư Phát triển Web, Template Architects và Mô hình AI*

---

## MỤC LỤC TỔNG QUAN

1. [CHƯƠNG 1: GIẢI PHẪU CƠ CHẾ PARSER XML & KHUNG SƯỜN NỀN TẢNG](#chương-1-giải-phẫu-cơ-chế-parser-xml--khung-sườn-nền-tảng)
2. [CHƯƠNG 2: NGỮ CẢNH TRANG VÀ HỆ THỐNG BIẾN TOÀN CỤC (`data:view.*`, `data:blog.*`)](#chương-2-ngữ-cảnh-trang-và-hệ-thống-biến-toàn-cục-dataview-datablog)
3. [CHƯƠNG 3: TOÁN TỬ, BIỂU THỨC VÀ LOGIC RẼ NHÁNH SERVER-SIDE](#chương-3-toán-tử-biểu-thức-và-logic-rẽ-nhánh-server-side)
4. [CHƯƠNG 4: BỐ CỤC, TIỆN ÍCH & THÀNH PHẦN TÁI SỬ DỤNG (`<b:section>`, `<b:widget>`, `<b:includable>`)](#chương-4-bố-cục-tiện-ích--thành-phần-tái-sử-dụng-bsection-bwidget-bincludable)
5. [CHƯƠNG 5: CẤU TRÚC CHI TIẾT BÀI ĐĂNG, BÌNH LUẬN & FEEDS API](#chương-5-cấu-trúc-chi-tiết-bài-đăng-bình-luận--feeds-api)
6. [CHƯƠNG 6: TẠO KIỂU GIAO DIỆN & TỐI ƯU CORE WEB VITALS TRÊN BLOGGER](#chương-6-tạo-kiểu-giao-diện--tối-ưu-core-web-vitals-trên-blogger)
7. [CHƯƠNG 7: SEO NÂNG CAO, RICH RESULTS (JSON-LD) & CHỐNG LẶP NỘI DUNG](#chương-7-seo-nâng-cao-rich-results-json-ld--chống-lặp-nội-dung)
8. [CHƯƠNG 8: KIẾN TRÚC ĐA NGÔN NGỮ (I18N) & BẢO VỆ NỘI DUNG CHUYÊN SÂU](#chương-8-kiến-trúc-đa-ngôn-ngữ-i18n--bảo-vệ-nội-dung-chuyên-sâu)
9. [CHƯƠNG 9: KẾT NỐI HAI CHIỀU BLOGGER FRONTEND & BACKEND GOOGLE APPS SCRIPT](#chương-9-kết-nối-hai-chiều-blogger-frontend--backend-google-apps-script)
10. [CHƯƠNG 10: BLUEPRINT THEME HOÀN CHỈNH & CHECKLIST KIỂM ĐỊNH (QA)](#chương-10-blueprint-theme-hoàn-chỉnh--checklist-kiểm-định-qa)

---

## CHƯƠNG 1: GIẢI PHẪU CƠ CHẾ PARSER XML & KHUNG SƯỜN NỀN TẢNG

Blogger không sử dụng parser HTML lỏng lẻo của trình duyệt để xử lý mã nguồn giao diện. Khi bạn bấm **Lưu chủ đề**, tệp của bạn được đẩy qua một **trình phân tích cú pháp XML nghiêm ngặt (Strict XML 1.0 & XHTML Compiler)** chạy trên cụm máy chủ của Google. Bất kỳ một vi phạm cú pháp nhỏ nào cũng sẽ khiến trình biên dịch từ chối tệp với các thông báo lỗi kinh điển như `Error parsing XML, line X, column Y`.

### 1.1 Khai Báo Đầu Tệp Chuẩn Layout v3 / Widget v2

Mỗi tệp template bắt buộc phải mở đầu bằng định danh XML và `DOCTYPE` chuẩn HTML5, theo sau bởi 4 namespace nền tảng.

```xml
<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE html>
<html b:css='false'
      b:defaultwidgetversion='2'
      b:js='false'
      b:layoutsVersion='3'
      b:responsive='true'
      expr:dir='data:blog.languageDirection'
      expr:lang='data:blog.locale'
      xmlns='http://www.w3.org/1999/xhtml'
      xmlns:b='http://www.google.com/2005/gml/b'
      xmlns:data='http://www.google.com/2005/gml/data'
      xmlns:expr='http://www.google.com/2005/gml/expr'>
<head>
  <meta charset='UTF-8'/>
  <meta content='width=device-width, initial-scale=1.0' name='viewport'/>
  <!-- Phần còn lại của Head -->
</head>
<body>
  <!-- Nội dung Body -->
</body>
</html>
```

### 1.2 Bảng Đặc Tả Thuộc Tính Thẻ `<html>`

| Thuộc tính | Kiểu giá trị | Vai trò kỹ thuật & Ý nghĩa kiến trúc |
| :--- | :--- | :--- |
| `xmlns` | `http://www.w3.org/1999/xhtml` | Thiết lập namespace mặc định là XHTML, yêu cầu mọi thẻ HTML5 thông thường phải tuân thủ đóng mở hợp lệ. |
| `xmlns:b` | `http://www.google.com/2005/gml/b` | Khai báo bộ thẻ lệnh điều khiển logic của Blogger (`<b:if>`, `<b:section>`, `<b:widget>`, `<b:includable>`,...). |
| `xmlns:data` | `http://www.google.com/2005/gml/data` | Khai báo namespace truy xuất dữ liệu động (`<data:blog.title/>`, `<data:post.body/>`). |
| `xmlns:expr` | `http://www.google.com/2005/gml/expr` | Kích hoạt tiền tố tính toán biểu thức động cho các thuộc tính (`expr:href`, `expr:class`, `expr:data-*`). |
| `b:layoutsVersion` | `'3'` | Kích hoạt phiên bản bố cục hiện đại nhất (Layout v3). Bắt buộc để sử dụng `<b:template-skin>`, thẻ `<b:defaultmarkups>` và loại bỏ mã HTML cũ. |
| `b:defaultwidgetversion`| `'2'` | Đặt phiên bản cấu trúc dữ liệu của các widget bên trong blog sang Version 2 (hỗ trợ `data:view.*`, threaded comments hiện đại, JSON API). |
| `b:css` | `'false'` | Ngăn Blogger tự động nhúng gói CSS mặc định (`widget_css_bundle.css`), loại bỏ 100% rác CSS chặn dựng hình (render-blocking). |
| `b:js` | `'false'` | Ngăn Blogger tự động nạp gói script nặng nề `widgets.js` ở cuối trang (Lưu ý: cần kiểm soát lại widget bình luận hoặc tự viết script thay thế). |
| `b:responsive` | `'true'` | Thông báo cho hệ thống Blogger rằng theme đã được tối ưu hóa giao diện đa thiết bị, vô hiệu hóa giao diện di động cổ điển (`?m=1`). |

### 1.3 Quy Tắc Thoát Ký Tự (Escaping) & Vùng Dữ Liệu Thô (CDATA)

Trong môi trường XML:
1. **Các ký tự bắt buộc thoát ngoài CDATA:**
   * `&` $\rightarrow$ `&amp;`
   * `<` $\rightarrow$ `&lt;`
   * `>` $\rightarrow$ `&gt;`
   * `"` $\rightarrow$ `&quot;` (đặc biệt khi viết bên trong thuộc tính gán bằng nháy đơn `expr:attr='...'`)
   * `'` $\rightarrow$ `&#39;`
2. **Quy tắc CDATA:**
   * Trong `<b:skin>`: Luôn bọc toàn bộ mã CSS trong `<![CDATA[ ... ]]>`.
   * Trong `<script>`: Khuyến nghị bọc mã JavaScript trong `//<![CDATA[ ... //]]>`.
   * **Ngoại lệ nguy hiểm:** Các thẻ lấy dữ liệu Blogger động (`<data:.../>`) đặt **bên trong** khối `<![CDATA[ ... ]]>` sẽ **KHÔNG ĐƯỢC PHÂN TÍCH**. Do đó, nếu cần truyền biến máy chủ vào JS, hãy in biến vào thuộc tính `data-*` của thẻ HTML hoặc tạo biến JavaScript ngoài CDATA.

---

## CHƯƠNG 2: NGỮ CẢNH TRANG VÀ HỆ THỐNG BIẾN TOÀN CỤC (`data:view.*`, `data:blog.*`)

Trong thế hệ Layout v3, Blogger giới thiệu đối tượng `data:view` toàn cục, giúp lập trình viên xác định chính xác ngữ cảnh trang đang duyệt mà không cần xử lý so sánh chuỗi URL phức tạp như ở thế hệ Layout v1.

### 2.1 Bảng Phân Loại Ngữ Cảnh Trang `data:view.*`

| Biến logic | Kiểu | Trả về `true` khi | Ứng dụng thực tế |
| :--- | :--- | :--- | :--- |
| `data:view.isHomepage` | Boolean | Trang chủ (`/`) | Hiển thị Hero Banner, Slider, Workspace 2FA. |
| `data:view.isSingleItem` | Boolean | Bài viết đơn (`.html`) HOẶC trang tĩnh (`/p/...`) | Bố cục bài đọc toàn trang, ẩn danh sách trích đoạn. |
| `data:view.isPost` | Boolean | Bài viết blog đơn lẻ (Post) | Hiển thị Ngày cập nhật, Tác giả, Bình luận, Box Bio. |
| `data:view.isPage` | Boolean | Trang tĩnh (Static Page dạng `/p/about.html`) | Hiển thị điều khoản, chính sách, trang liên hệ không bình luận. |
| `data:view.isMultipleItems`| Boolean | Danh sách nhiều bài (Trang chủ, Nhãn, Tìm kiếm, Lưu trữ)| Hiển thị lưới bài viết (`.posts-grid`), phân trang. |
| `data:view.isSearch` | Boolean | Bất kỳ trang nào có chứa đường dẫn `/search` | Đổi thẻ `<meta name='robots' content='noindex, follow'/>`. |
| `data:view.isLabelSearch` | Boolean | Đang lọc theo nhãn (`/search/label/...`) | Hiển thị thanh dẫn: `Chuyên mục: [Tên nhãn]`. |
| `data:view.isArchive` | Boolean | Trang lưu trữ theo tháng/năm (`/2026/11/...`) | Quản lý điều hướng bài cũ theo dòng thời gian. |
| `data:view.isError` | Boolean | Trang lỗi không tìm thấy tài nguyên (Mã lỗi 404) | Xuất khối giao diện lỗi 404 kèm nút quay về trang chủ. |
| `data:view.isPreview` | Boolean | Quản trị viên đang xem trước bài viết từ Dashboard | Tắt các mã theo dõi Analytics, quảng cáo AdSense. |
| `data:view.isLayoutMode` | Boolean | Đang tải trong giao diện chỉnh sửa Bố cục (Layout) | Tránh thực thi script người dùng, tối ưu thẻ khung. |

### 2.2 Các Biến Dữ Liệu Kèm Theo Của `data:view`

* `data:view.search.query`: Trả về từ khóa tìm kiếm (lấy từ tham số `?q=`). Luôn dùng với `.escaped` khi in ra thuộc tính `value` của input: `expr:value='data:view.search.query.escaped'`.
* `data:view.search.label`: Trả về tên nhãn đang được lọc.
* `data:view.title`: Tiêu đề ngữ cảnh do Blogger tổng hợp dựa trên loại trang.
* `data:view.description`: Mô tả ngữ cảnh của trang hiện tại.
* `data:view.featuredImage`: URL ảnh đại diện của bài viết hoặc trang hiện tại.

### 2.3 Bảng Tra Cứu Biến Toàn Cục `data:blog.*`

| Tên biến | Kiểu | Mô tả kỹ thuật |
| :--- | :--- | :--- |
| `data:blog.title` | String | Tiêu đề chung của website cấu hình trong Cài đặt. |
| `data:blog.pageName` | String | Tên riêng của bài viết/trang hiện tại (rỗng ở trang chủ). |
| `data:blog.canonicalUrl` | URL | URL chuẩn hóa loại bỏ hoàn toàn các tham số theo dõi hoặc `?m=1`. |
| `data:blog.canonicalHomepageUrl` | URL | URL trang chủ chuẩn hóa không chứa gạch chéo thừa (`https://domain.com/`). |
| `data:blog.metaDescription` | String | Nội dung thẻ mô tả tìm kiếm cấu hình cho bài hoặc trang chủ. |
| `data:blog.locale` | String | Mã ngôn ngữ cấu hình trong blog (ví dụ: `vi`, `en`, `zh-TW`). |
| `data:blog.languageDirection` | String | Hướng đọc văn bản: `'ltr'` (trái sang phải) hoặc `'rtl'` (phải sang trái). |
| `data:blog.searchUrl` | URL | Đường dẫn gốc phục vụ tìm kiếm bài viết (`https://domain.com/search`). |
| `data:blog.analyticsAccountNumber`| String | Mã theo dõi Google Analytics cấu hình trong cài đặt Blogger. |
| `data:blog.adsenseClientId` | String | Mã nhà xuất bản AdSense gắn kết (`ca-pub-XXXXXXXXXXXXXXXX`). |

---

## CHƯƠNG 3: TOÁN TỬ, BIỂU THỨC VÀ LOGIC RẼ NHÁNH SERVER-SIDE

Blogger cung cấp một công cụ tính toán biểu thức nội tại mạnh mẽ. Toàn bộ logic này được tính toán **phía máy chủ Google** trước khi HTML được trả về cho trình duyệt.

### 3.1 Cú Pháp Rẽ Nhánh Điều Kiện

#### Cấu trúc `<b:if>`, `<b:elseif>`, `<b:else/>`
```xml
<b:if cond='data:view.isHomepage'>
  <!-- Chỉ xuất hiện tại trang chủ -->
  <section class='hero-banner'>Chào mừng đến với trang chủ</section>
<b:elseif cond='data:view.isPost and not data:view.isError'/>
  <!-- Chỉ xuất hiện khi đọc bài viết và không bị lỗi -->
  <article class='full-post'><data:post.body/></article>
<b:else/>
  <!-- Áp dụng cho các trường hợp còn lại -->
  <div class='default-view'>Danh sách nội dung</div>
</b:if>
```

#### Cấu trúc Chuyển Mạch `<b:switch>`
```xml
<b:switch var='data:post.format'>
  <b:case value='video'/>
    <span class='badge-video'>Video Post</span>
  <b:case value='audio'/>
    <span class='badge-audio'>Podcast Post</span>
  <b:default/>
    <span class='badge-standard'>Standard Article</span>
</b:switch>
```

### 3.2 Bảng Toán Tử và Hàm Tính Toán Trong `cond` và `expr:*`

| Toán tử | Cú pháp trong XML | Ví dụ minh họa |
| :--- | :--- | :--- |
| Bằng / Khác | `==`, `!=` | `cond='data:blog.pageType == "item"'` |
| So sánh thứ tự | `&lt;`, `&gt;`, `&lt;=`, `&gt;=` | `cond='data:post.numberOfComments &gt; 0'` |
| Logic VÀ | `and` hoặc `&amp;&amp;` | `cond='data:view.isPost and data:post.allowComments'` |
| Logic HOẶC | `or` hoặc `\|\|` | `cond='data:view.isSearch or data:view.isArchive'` |
| Phủ định | `not` hoặc `!` | `cond='not data:posts.empty'` |
| Toán tử Elvis | `?:` | `expr:height='data:cmtHeight ?: "90px"'` *(lấy giá trị sau nếu trước rỗng)* |
| Toán tử 3 ngôi | `? :` | `expr:class='data:view.isPost ? "post-page" : "list-page"'` |
| Kiểm tra tập hợp | `.empty`, `.notEmpty` | `cond='data:post.labels.notEmpty'` |
| Lọc Lambda | `filter` | `values='data:posts filter (p =&gt; p.labels any (l =&gt; l.name == "Security"))'` |

### 3.3 Khởi Tạo Biến Cục Bộ Với `<b:with>`

Thẻ `<b:with>` cho phép gán một biểu thức phức tạp vào một biến trung gian để tái sử dụng nhiều lần và tránh vượt ngưỡng 40 token trên một dòng:

```xml
<b:with value='resizeImage(data:post.featuredImage, 1200, "1200:630")' var='heroOgImage'>
  <meta expr:content='data:heroOgImage' property='og:image'/>
  <meta expr:content='data:heroOgImage' name='twitter:image'/>
</b:with>
```

---

## CHƯƠNG 4: BỐ CỤC, TIỆN ÍCH & THÀNH PHẦN TÁI SỬ DỤNG (`<b:section>`, `<b:widget>`, `<b:includable>`)

Cấu trúc cây phân cấp của một Theme Blogger chuẩn tuân thủ nguyên tắc:
`Document ➔ <b:section> ➔ <b:widget> ➔ <b:includable id='main'> ➔ <b:include>`

### 4.1 Khối Bố Cục `<b:section>`

`<b:section>` đại diện cho các phân khu quản lý trong màn hình **Bố cục (Layout)**. Khi render ra HTML thực tế, Blogger sẽ đổi thẻ này thành thẻ `<div class='...' id='...'>`.

*   **Các thuộc tính hợp lệ:**
    *   `id` (Bắt buộc): Chuỗi chữ cái, số, gạch ngang không trùng lặp toàn trang (ví dụ: `header-sec`, `main-content`).
    *   `name` (Khuyên dùng): Tên tiếng Việt hiển thị trong Dashboard (ví dụ: `Thanh bên chính`).
    *   `class` (Khuyên dùng): Tên class CSS phục vụ dựng layout (`header`, `main`, `sidebar`, `footer`).
    *   `maxwidgets`: Số lượng widget tối đa được phép kéo thả vào (nếu là `1`, dashboard không cho thêm widget thứ hai).
    *   `showaddelement`: `'yes'` hoặc `'no'`. Nếu `'no'`, nút "+ Thêm tiện ích" sẽ bị ẩn.

### 4.2 Tiện Ích `<b:widget>`

`<b:widget>` là đơn vị tương tác độc lập. Mọi widget phải nằm bên trong `<b:section>`.

*   **Các loại Widget phổ biến (`type`):**
    *   `Blog`: Khối hiển thị danh sách và nội dung bài viết cốt lõi (Bắt buộc phải có đúng 1 widget `Blog1` trên trang).
    *   `Header`: Tiêu đề và mô tả website.
    *   `PageList`: Menu liên kết danh sách các trang tĩnh.
    *   `LinkList`: Danh sách liên kết thủ công do người dùng quản trị.
    *   `Label`: Danh sách hoặc đám mây chuyên mục (nhãn bài viết).
    *   `BlogSearch`: Khung tìm kiếm tích hợp sẵn.
    *   `HTML`: Khối mã HTML/JavaScript tự do của người dùng.

### 4.3 Kỹ Thuật Đóng Gói Với `<b:includable>` và `<b:include>`

Một widget bắt buộc phải chứa một `<b:includable id='main'>`. Để chia nhỏ các đoạn mã thành các module dễ bảo trì, hãy định nghĩa các `<b:includable>` phụ và gọi chúng bằng `<b:include>`.

```xml
<b:widget id='Blog1' locked='true' title='Bài viết chính' type='Blog' version='2'>
  <!-- Module điểm vào chính -->
  <b:includable id='main'>
    <b:loop values='data:posts' var='post'>
      <article class='post-entry'>
        <b:include data='post' name='postThumbnail'/>
        <h2 class='post-title'><a expr:href='data:post.url'><data:post.title/></a></h2>
        <b:include data='post' name='postAuthorMeta'/>
      </article>
    </b:loop>
  </b:includable>

  <!-- Module tái sử dụng: Ảnh thu nhỏ -->
  <b:includable id='postThumbnail' var='p'>
    <b:if cond='data:p.featuredImage'>
      <div class='thumb-wrap'>
        <img expr:alt='data:p.title' expr:src='resizeImage(data:p.featuredImage, 600, "16:9")' loading='lazy'/>
      </div>
    </b:if>
  </b:includable>

  <!-- Module tái sử dụng: Thông tin tác giả -->
  <b:includable id='postAuthorMeta' var='postItem'>
    <div class='meta-author'>
      <span>Tác giả: <strong><data:postItem.author.name/></strong></span>
    </div>
  </b:includable>
</b:widget>
```

---

## CHƯƠNG 5: CẤU TRÚC CHI TIẾT BÀI ĐĂNG, BÌNH LUẬN & FEEDS API

### 5.1 Bảng Tra Cứu Dữ Liệu Đối Tượng `data:post.*`

Trong vòng lặp `data:posts` hoặc tại trang xem bài viết đơn, đối tượng `data:post` mang đầy đủ thông tin:

| Tên biến | Kiểu dữ liệu | Ý nghĩa kỹ thuật |
| :--- | :--- | :--- |
| `data:post.id` | String | Mã số định danh ID duy nhất của bài viết trên hệ thống Google Blogger. |
| `data:post.title` | String | Tiêu đề bài viết. Luôn đi kèm `.jsonEscaped` nếu in trong Schema JSON-LD. |
| `data:post.url` | URL | Đường dẫn liên kết trực tiếp tới bài viết. |
| `data:post.url.canonical` | URL | Đường dẫn chuẩn của bài viết (loại bỏ tham số theo dõi chiến dịch). |
| `data:post.body` | HTML | Toàn bộ mã HTML nội dung bài viết do người dùng soạn thảo. |
| `data:post.featuredImage` | URL | Đường dẫn ảnh đại diện chính được chọn cho bài viết. |
| `data:post.date.iso8601` | String (ISO) | Thời gian đăng bài theo định dạng chuẩn ISO-8601 (dùng cho thẻ `<time datetime='...'>`). |
| `data:post.lastUpdated.iso8601`| String (ISO) | Thời gian cập nhật bài gần nhất theo định dạng ISO-8601. |
| `data:post.labels` | Array | Mảng chứa danh sách các nhãn gán cho bài (`.name`, `.url`, `.isLast`). |
| `data:post.allowComments` | Boolean | Trạng thái cho phép độc giả gửi bình luận mới hay không. |
| `data:post.numberOfComments` | Number | Tổng số lượng bình luận hiện có dưới bài viết. |

### 5.2 Xử Lý Trích Đoạn Bài Viết Nâng Cao Bằng `snippet`

Thay vì hiển thị toàn bộ nội dung dài ở trang chủ, hãy cắt chuỗi ngắn chuẩn xác bằng hàm `snippet`:

```xml
<p class='post-excerpt'>
  <b:eval expr='snippet(data:post.body, { length: 150, links: false, linebreaks: false, ellipsis: true })'/>
</p>
```

### 5.3 Vượt Giới Hạn 150 Bài Viết Bằng Feeds JSON API

Mặc định, Blogger hạn chế mỗi yêu cầu đọc RSS/Atom Feed tối đa **150 bài viết** (ngay cả khi truyền `max-results=9999`). Để xây dựng các tính năng như Tìm kiếm tức thì toàn trang (Instant Search), Sơ đồ bài viết (HTML Sitemap) hoặc nạp bài liên quan, lập trình viên cần triển khai kỹ thuật **phân trang song song / tuần tự** dựa trên tham số `start-index`:

```javascript
/**
 * Thuật toán tải toàn bộ bài viết không giới hạn số lượng từ Blogger Feed
 */
async function fetchAllBloggerPosts(blogUrl) {
  const base = blogUrl.replace(/\/+$/, "");
  // Bước 1: Lấy tổng số bài viết hiện có
  const initRes = await fetch(`${base}/feeds/posts/summary?alt=json&max-results=0`);
  const initJson = await initRes.json();
  const totalPosts = parseInt(initJson.feed.openSearch$totalResults.$t, 10);
  
  const postList = [];
  const batchSize = 150;
  const promises = [];

  // Bước 2: Tạo mảng các request nhảy bước 150
  for (let startIndex = 1; startIndex <= totalPosts; startIndex += batchSize) {
    const reqUrl = `${base}/feeds/posts/summary?alt=json&start-index=${startIndex}&max-results=${batchSize}`;
    promises.push(fetch(reqUrl).then(res => res.json()));
  }

  // Bước 3: Đợi toàn bộ các trang phản hồi và tổng hợp mảng
  const results = await Promise.all(promises);
  results.forEach(data => {
    if (data.feed && data.feed.entry) {
      data.feed.entry.forEach(entry => {
        postList.push({
          title: entry.title.$t,
          url: entry.link.find(l => l.rel === 'alternate').href,
          labels: entry.category ? entry.category.map(c => c.term) : []
        });
      });
    }
  });

  return postList;
}
```

---

## CHƯƠNG 6: TẠO KIỂU GIAO DIỆN & TỐI ƯU CORE WEB VITALS TRÊN BLOGGER

### 6.1 Cơ Chế `<b:skin>` Và `<b:template-skin>`

*   **`<b:skin>`:** Bắt buộc phải có đúng một khối trong thẻ `<head>`. Chứa CSS của người dùng và các biến Theme Designer:
    ```xml
    <b:skin><![CDATA[
      /*
      <Group description="Theme Colors" selector="body">
        <Variable name="primary.color" description="Primary Accent" type="color" default="#38bdf8" value="#38bdf8"/>
      </Group>
      */
      :root {
        --primary: $(primary.color);
        --bg: #0b1120;
      }
      body { background: var(--bg); color: #fff; }
    ]]></b:skin>
    ```
*   **`<b:template-skin>`:** Chỉ phục vụ trang quản trị Bố cục trong Blogger Admin để hiển thị khung kéo thả tiện ích rõ ràng:
    ```xml
    <b:template-skin>
      <b:variable default='1140px' name='content.width' type='length'/>
      <![CDATA[
        body#layout .container { max-width: $(content.width); margin: auto; }
        body#layout .main-grid { display: flex; gap: 20px; }
      ]]>
    </b:template-skin>
    ```

### 6.2 Giải Pháp Cho CSS Hiện Đại (@layer, @container, CSS Nesting)

Trình phân tích nội bộ của Blogger trong `<b:skin>` có thể báo lỗi cú pháp khi gặp CSS Nesting hoặc các hàm toán học phức tạp. Giải pháp chuyên nghiệp:
1. Giữ thẻ `<b:skin><![CDATA[ /* Core reset */ ]]></b:skin>` nhỏ gọn.
2. Đặt toàn bộ CSS kiến trúc hiện đại vào thẻ `<style>` tiêu chuẩn có bọc comment CDATA an toàn:
   ```xml
   <style>/*<![CDATA[*/
     @layer base, components, utilities;
     @layer components {
       .post-card {
         background: var(--surface);
         & .post-title { font-size: 1.25rem; }
       }
     }
   /*]]>*/</style>
   ```

### 6.3 Tối Ưu Chỉ Số Core Web Vitals (LCP, CLS, INP)

1. **Khắc phục CLS (Cumulative Layout Shift):**
   * Mọi hình ảnh phải được xác định tỉ lệ qua CSS:
     ```css
     .post-thumb { aspect-ratio: 16 / 9; overflow: hidden; background: #1e293b; }
     .post-thumb img { width: 100%; height: 100%; object-fit: cover; }
     ```
   * Ẩn tuyệt đối các khối quảng cáo rỗng bằng luật:
     ```css
     .ad-zone:empty { display: none; margin: 0; }
     ```
2. **Tối ưu LCP (Largest Contentful Paint):**
   * Sử dụng hàm `resizeImage` để yêu cầu CDN của Google tạo kích thước ảnh chính xác:
     ```xml
     <img expr:src='resizeImage(data:post.featuredImage, 720, "16:9")'
          expr:alt='data:post.title'
          loading='lazy'/>
     ```
   * Không đặt `loading='lazy'` lên bài viết đầu tiên trên cùng màn hình (Above-the-fold).
3. **Tối ưu INP (Interaction to Next Paint):**
   * Bổ sung cờ `{ passive: true }` cho mọi event listener giám sát cuộn hoặc chạm (`scroll`, `touchstart`).
   * Tách nhỏ các tác vụ JavaScript dài thông qua `requestIdleCallback` hoặc `setTimeout(..., 0)`.

---

## CHƯƠNG 7: SEO NÂNG CAO, RICH RESULTS (JSON-LD) & CHỐNG LẶP NỘI DUNG

### 7.1 Cấu Trúc Khối SEO Động Trong `<head>`

Thiết lập cấu hình phân luồng thẻ tìm kiếm động chính xác theo từng trạng thái trang:

```xml
<!-- TIÊU ĐỀ ĐỘNG CHUẨN SEO -->
<b:if cond='data:view.isHomepage'>
  <title><data:blog.title/> &#8211; Khẩu hiệu mô tả giá trị chính</title>
<b:elseif cond='data:view.isError'/>
  <title>404: Không tìm thấy trang &#8211; <data:blog.title/></title>
<b:else/>
  <title><data:blog.pageName/> &#8211; <data:blog.title/></title>
</b:if>

<!-- CANONICAL & ROBOTS CÂN CHỈNH CHỐNG PHẠT INDEX LẶP -->
<link expr:href='data:blog.canonicalUrl' rel='canonical'/>
<b:if cond='data:view.isSearch or data:view.isArchive or data:view.isError'>
  <!-- Chặn tuyệt đối Google index trang tìm kiếm nội bộ và trang lưu trữ tháng -->
  <meta content='noindex, follow' name='robots'/>
<b:else/>
  <meta content='index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1' name='robots'/>
</b:if>

<!-- OPEN GRAPH & TWITTER CARDS -->
<meta expr:content='data:blog.title' property='og:site_name'/>
<meta expr:content='data:blog.canonicalUrl' property='og:url'/>
<b:if cond='data:view.isSingleItem'>
  <meta content='article' property='og:type'/>
  <meta expr:content='data:blog.pageName' property='og:title'/>
<b:else/>
  <meta content='website' property='og:type'/>
  <meta expr:content='data:blog.title' property='og:title'/>
</b:if>
<b:if cond='data:view.featuredImage'>
  <meta expr:content='data:view.featuredImage' property='og:image'/>
  <meta content='summary_large_image' name='twitter:card'/>
<b:else/>
  <meta content='summary' name='twitter:card'/>
</b:if>
```

### 7.2 Khối Dữ Liệu Có Cấu Trúc JSON-LD An Toàn Tuyệt Đối

Khi in biến chuỗi vào khối `<script type='application/ld+json'>`, **luôn dùng `.jsonEscaped`** và thay dấu ngoặc kép JSON bằng `&quot;`:

```xml
<b:if cond='data:view.isPost'>
  <script type='application/ld+json'>
  {
    &quot;@context&quot;: &quot;https://schema.org&quot;,
    &quot;@type&quot;: &quot;BlogPosting&quot;,
    &quot;mainEntityOfPage&quot;: {
      &quot;@type&quot;: &quot;WebPage&quot;,
      &quot;@id&quot;: &quot;<data:post.url.canonical/>&quot;
    },
    &quot;headline&quot;: &quot;<data:post.title.jsonEscaped/>&quot;,
    &quot;datePublished&quot;: &quot;<data:post.date.iso8601/>&quot;,
    &quot;dateModified&quot;: &quot;<data:post.lastUpdated.iso8601/>&quot;,
    &quot;author&quot;: {
      &quot;@type&quot;: &quot;Person&quot;,
      &quot;name&quot;: &quot;<data:post.author.name.jsonEscaped/>&quot;
    },
    &quot;publisher&quot;: {
      &quot;@type&quot;: &quot;Organization&quot;,
      &quot;name&quot;: &quot;<data:blog.title.jsonEscaped/>&quot;
    }
  }
  </script>
</b:if>
```

---

## CHƯƠNG 8: KIẾN TRÚC ĐA NGÔN NGỮ (I18N) & BẢO VỆ NỘI DUNG CHUYÊN SÂU

### 8.1 Kiến Trúc Tách Bài Đa Ngôn Ngữ Bằng Label Hệ Thống

Blogger không hỗ trợ thư mục con vật lý dạng `/en/` hay `/zh/`. Để triển khai đa ngôn ngữ tối ưu cho SEO:
1. **Quy ước nhãn ngôn ngữ:**
   * Bài tiếng Anh gắn nhãn: `i18n-en`
   * Bài tiếng Trung gắn nhãn: `i18n-zh-tw`
   * Bài tiếng Việt (gốc): Không gắn nhãn ngôn ngữ hoặc gắn `i18n-vi`
2. **Bộ lọc tự động trên giao diện (Frontend JavaScript):**
   Trình duyệt đọc thuộc tính `lang` đã chọn và tự động ẩn các thẻ bài không tương thích:

```javascript
function applyLanguageFilter(targetLang) {
  const norm = (targetLang === 'zh-TW' || targetLang === 'zh') ? 'zh' : targetLang;
  document.querySelectorAll('.post-card').forEach(card => {
    const labelsEl = card.querySelector('.post-i18n-labels');
    const labels = labelsEl ? Array.from(labelsEl.querySelectorAll('span')).map(s => s.textContent.trim().toLowerCase()) : [];
    
    const isEn = labels.includes('i18n-en');
    const isZh = labels.includes('i18n-zh-tw');
    
    let visible = false;
    if (norm === 'en') visible = isEn;
    else if (norm === 'zh') visible = isZh;
    else visible = (!isEn && !isZh); // Tiếng Việt mặc định

    card.hidden = !visible;
  });
}
```

### 8.2 Cơ Chế Single-Page Multi-Language Tabs Cho Trang Tĩnh

Để một trang tĩnh (`/p/privacy-policy.html`) tự động đổi nội dung cả 3 thứ tiếng mà không cần tạo 3 trang riêng:
Bọc nội dung bài đăng trong các thẻ `<div data-lang='...'>` và điều khiển qua CSS:

```html
<style>
  [data-lang] { display: none; }
  html[lang="vi"] [data-lang="vi"],
  html[lang="en"] [data-lang="en"],
  html[lang="zh-TW"] [data-lang="zh-TW"],
  html[lang="zh"] [data-lang="zh-TW"] { display: block; }
</style>

<div data-lang="vi">
  <h2>Chính Sách Bảo Mật</h2>
  <p>Nội dung tiếng Việt...</p>
</div>

<div data-lang="en">
  <h2>Privacy Policy</h2>
  <p>English content...</p>
</div>

<div data-lang="zh-TW">
  <h2>隱私權政策</h2>
  <p>繁體中文內容...</p>
</div>
```

### 8.3 Kỹ Thuật Bảo Vệ Nội Dung: Zero-Width Watermarking & Honeypot

Để truy vết hành vi cào bài tự động của bot và gắn nguồn bản quyền thông minh khi người dùng copy văn bản:

```javascript
// Bộ nhúng vân tay ký tự tàng hình (Zero-Width Characters)
function injectCanarySignature(text, traceId) {
  const bytes = new TextEncoder().encode(traceId);
  let binary = "";
  for (let b of bytes) binary += b.toString(2).padStart(8, '0');
  
  // 0 -> Zero-Width Space (\u200B), 1 -> Zero-Width Non-Joiner (\u200C)
  const invisibleToken = binary.split('').map(b => b === '1' ? '\u200C' : '\u200B').join('') + '\uFEFF';
  return text + invisibleToken;
}

// Bắt sự kiện sao chép đơn nhất, bỏ qua form input
document.addEventListener('copy', function(e) {
  const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
  if (activeTag === 'input' || activeTag === 'textarea') return;

  const sel = window.getSelection();
  if (!sel || sel.toString().trim().length < 60) return;

  const pageUrl = window.location.href.split('?')[0];
  const traceId = window._VUANGIUMT_TRACE_ID || "2FA-Live";
  const protectedText = injectCanarySignature(sel.toString(), `${traceId}|${pageUrl}`);
  
  const attribution = `\n\n----------------------------------------\nNguồn bài viết: ${document.title}\nBản quyền: ${traceId}\nLiên kết: ${pageUrl}`;
  
  if (e.clipboardData) {
    e.clipboardData.setData('text/plain', protectedText + attribution);
    e.preventDefault();
  }
});
```

---

## CHƯƠNG 9: KẾT NỐI HAI CHIỀU BLOGGER FRONTEND & BACKEND GOOGLE APPS SCRIPT

Mô hình kiến trúc **Blogger (Frontend) + Google Apps Script (Backend) + Google Sheets/Drive (Database)** là giải pháp toàn vẹn cho phép vận hành hệ thống động với chi phí máy chủ bằng **0 VNĐ**.

```
[Blogger XML Frontend]
   |
   |-- 1. fetch(URL, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}})
   v
[Google Apps Script (Web App /exec)]
   |
   |-- 2. LockService.getScriptLock() (Chống Race Condition)
   |-- 3. Xác thực AUTH_TOKEN / Turnstile CAPTCHA
   |-- 4. Băm Checksum SHA-256 đối chiếu
   v
[Google Sheets / Google Drive] (Lưu trữ Ciphertext)
```

### 9.1 Bẻ Khóa Giới Hạn CORS & Chuyển Hướng 302 Của GAS

*   **Vấn đề:** GAS Web App (`/exec`) không hỗ trợ xử lý preflight HTTP `OPTIONS`. Gửi `POST` với `application/json` sẽ bị trình duyệt chặn lập tức với lỗi `405 Method Not Allowed`.
*   **Giải pháp cốt tử:** Ở client, luôn đặt header `Content-Type: text/plain;charset=utf-8` (thuộc nhóm CORS-safelisted). Ở GAS, parse chuỗi qua `JSON.parse(e.postData.contents)`. Luôn đặt `redirect: 'follow'` trên lệnh `fetch`.

```javascript
// Giao thức kết nối chuẩn phía Blogger Frontend
async function sendToGasBackend(endpointUrl, payload) {
  const response = await fetch(endpointUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return response.json();
}
```

### 9.2 Mã Nguồn Mẫu Google Apps Script Backend Hoàn Chỉnh (`Code.gs`)

Dưới đây là backend hoàn chỉnh hỗ trợ chống ghi đè đồng thời (`LockService`), kiểm tra tính toàn vẹn (SHA-256 Checksum), bẻ nhỏ phân mảnh dữ liệu vượt ngưỡng 50.000 ký tự của Google Sheets, và trả về thời gian chuẩn (`serverTime`):

```javascript
/**
 * BACKEND SERVERLESS GOOGLE APPS SCRIPT CHO BLOGGER
 */
const CONFIG = {
  AUTH_TOKEN: 'YOUR_SECURE_TOKEN_HERE',
  SHEET_NAME: 'VaultData',
  CHUNK_SIZE: 45000 // Giới hạn cell của Google Sheets là 50,000 ký tự
};

function doGet(e) { return handleRequest(e); }
function doPost(e) { return handleRequest(e); }

function handleRequest(e) {
  const lock = LockService.getScriptLock();
  // Khóa script tối đa 10 giây để chống race condition khi nhiều người ghi cùng lúc
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'busy', message: 'Hệ thống đang phục vụ yêu cầu khác.' });
  }

  try {
    let params = (e && e.parameter) ? e.parameter : {};
    let body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
    
    const token = body.token || params.token;
    const action = body.action || params.action;

    // 1. Xác thực bảo mật Token
    if (token !== CONFIG.AUTH_TOKEN) {
      return jsonOut({ status: 'error', message: 'Unauthorized: Sai khóa xác thực API.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(CONFIG.SHEET_NAME);
      sheet.appendRow(['ChunkID', 'Payload', 'Version', 'UpdatedAt', 'Checksum']);
    }

    const serverTime = Date.now();

    // 2. Tác vụ kiểm tra trạng thái & lấy phiên bản
    if (action === 'ping') {
      const meta = getMetadata(sheet);
      return jsonOut({ status: 'success', version: meta.version, serverTime: serverTime });
    }

    // 3. Tác vụ đọc dữ liệu kho mã hóa
    if (action === 'get_vault') {
      const fullData = readFullPayload(sheet);
      return jsonOut({ status: 'success', data: fullData, serverTime: serverTime });
    }

    // 4. Tác vụ lưu kho an toàn với kiểm tra checksum và version
    if (action === 'save_vault') {
      const payload = String(body.payload || '');
      const clientVer = Number(body.version) || 0;
      const clientChecksum = String(body.checksum || '');

      const currentMeta = getMetadata(sheet);
      if (currentMeta.version > clientVer && !body.force) {
        return jsonOut({
          status: 'conflict',
          message: 'Dữ liệu trên máy chủ đã có bản mới hơn.',
          serverVersion: currentMeta.version
        });
      }

      // Kiểm tra tính toàn vẹn Checksum SHA-256
      const computedChecksum = computeSha256(payload);
      if (clientChecksum && clientChecksum !== computedChecksum) {
        return jsonOut({ status: 'error', message: 'Checksum không khớp! Dữ liệu có thể bị lỗi trên đường truyền.' });
      }

      // Lưu trữ phân mảnh
      saveChunkedPayload(sheet, payload, clientVer + 1, computedChecksum);
      return jsonOut({ status: 'success', version: clientVer + 1, serverTime: serverTime });
    }

    return jsonOut({ status: 'error', message: 'Hành động không hợp lệ.' });

  } catch (err) {
    return jsonOut({ status: 'error', message: 'GAS Error: ' + err.toString() });
  } finally {
    lock.releaseLock();
  }
}

function getMetadata(sheet) {
  if (sheet.getLastRow() < 2) return { version: 0, checksum: '' };
  const row = sheet.getRange(2, 3, 1, 3).getValues()[0];
  return { version: Number(row[0]) || 0, checksum: String(row[2]) || '' };
}

function readFullPayload(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { payload: '', version: 0 };
  const rows = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
  rows.sort((a, b) => Number(a[0]) - Number(b[0]));
  let fullPayload = '';
  for (let r of rows) fullPayload += String(r[1] || '');
  return { payload: fullPayload, version: Number(rows[0][2]) || 0 };
}

function saveChunkedPayload(sheet, text, nextVersion, checksum) {
  const chunks = [];
  for (let i = 0; i < text.length; i += CONFIG.CHUNK_SIZE) {
    chunks.push(text.substring(i, i + CONFIG.CHUNK_SIZE));
  }
  if (!chunks.length) chunks.push('');
  
  const now = new Date().toISOString();
  const rows = chunks.map((chunk, idx) => [idx, chunk, nextVersion, now, checksum]);

  // Xóa dữ liệu cũ và ghi mới toàn bộ mảng trong 1 lệnh duy nhất
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, 5).clearContent();
  sheet.getRange(2, 1, rows.length, 5).setValues(rows);
}

function computeSha256(str) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8);
  return digest.map(b => (b < 0 ? b + 256 : b).toString(16).padStart(2, '0')).join('');
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
```

---

## CHƯƠNG 10: BLUEPRINT THEME HOÀN CHỈNH & CHECKLIST KIỂM ĐỊNH (QA)

### 10.1 Khung Xương Master Theme Đạt Chuẩn Công Nghiệp

Khung xương dưới đây tích hợp đầy đủ mọi tiêu chí: tắt gói rác `b:css='false'`, SEO động đa ngữ, chặn flash dark mode, bẫy chống bot, và hệ thống widget v2 tinh giản:

```xml
<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE html>
<html b:css='false'
      b:defaultwidgetversion='2'
      b:js='false'
      b:layoutsVersion='3'
      b:responsive='true'
      expr:dir='data:blog.languageDirection'
      expr:lang='data:blog.locale'
      xmlns='http://www.w3.org/1999/xhtml'
      xmlns:b='http://www.google.com/2005/gml/b'
      xmlns:data='http://www.google.com/2005/gml/data'
      xmlns:expr='http://www.google.com/2005/gml/expr'>
<head>
  <meta charset='UTF-8'/>
  <meta content='width=device-width, initial-scale=1.0' name='viewport'/>
  <meta content='strict-origin-when-cross-origin' name='referrer'/>

  <!-- DYNAMIC TITLE & SEO -->
  <b:if cond='data:view.isHomepage'>
    <title><data:blog.title/> &#8211; Professional Security Suite</title>
  <b:elseif cond='data:view.isError'/>
    <title>404: Không Tìm Thấy Trang &#8211; <data:blog.title/></title>
  <b:else/>
    <title><data:blog.pageName/> &#8211; <data:blog.title/></title>
  </b:if>

  <link expr:href='data:blog.canonicalUrl' rel='canonical'/>
  <b:if cond='data:view.isSearch or data:view.isArchive or data:view.isError'>
    <meta content='noindex, follow' name='robots'/>
  <b:else/>
    <meta content='index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1' name='robots'/>
  </b:if>

  <!-- CHỐNG CHỚP GIAO DIỆN (THEME FLASH PREVENTER) -->
  <script>//<![CDATA[
    (function(){
      try {
        var t = localStorage.getItem('v2fa_theme');
        if (t === 'light') document.documentElement.setAttribute('data-theme', 'light');
        var l = localStorage.getItem('v2fa_lang') || 'vi';
        document.documentElement.setAttribute('lang', l);
      } catch(e){}
    })();
  //]]></script>

  <!-- STYLING CƠ BẢN -->
  <b:skin><![CDATA[
    :root {
      --bg: #0b1120;
      --surface: #111827;
      --border: #26334d;
      --text: #f8fafc;
      --primary: #38bdf8;
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
    }
    [data-theme="light"] {
      --bg: #f8fafc;
      --surface: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --primary: #0284c7;
    }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: var(--bg); color: var(--text); font-family: var(--font-sans); line-height: 1.6; }
    .container { max-width: 1140px; margin: 0 auto; padding: 0 16px; }
    .site-header { background: var(--surface); border-bottom: 1px solid var(--border); padding: 12px 0; }
    .main-grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 24px; padding: 24px 0; }
    .posts-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
    .post-card, .article-box { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 20px; }
    .post-thumb { aspect-ratio: 16/9; overflow: hidden; border-radius: 8px; margin-bottom: 12px; }
    .post-thumb img { width: 100%; height: 100%; object-fit: cover; }
    @media (max-width: 860px) { .main-grid { grid-template-columns: 1fr; } }
  ]]></b:skin>

  <b:template-skin>
    <![CDATA[
      body#layout .container { max-width: 1140px; }
    ]]>
  </b:template-skin>
</head>

<body>
  <!-- HEADER SECTION -->
  <header class='site-header'>
    <div class='container' style='display:flex; justify-content:space-between; align-items:center;'>
      <a expr:href='data:blog.homepageUrl' style='font-size:1.2rem; font-weight:800; color:var(--text); text-decoration:none;'>
        <data:blog.title/>
      </a>
      <b:section id='header-nav' maxwidgets='1' name='Menu Điều Hướng' showaddelement='yes'>
        <b:widget id='PageList1' locked='false' title='Menu' type='PageList' version='2' visible='true'>
          <b:includable id='main'>
            <nav>
              <ul style='list-style:none; display:flex; gap:16px;'>
                <b:loop values='data:links' var='link'>
                  <li><a expr:href='data:link.href' style='color:var(--text); text-decoration:none;'><data:link.title/></a></li>
                </b:loop>
              </ul>
            </nav>
          </b:includable>
        </b:widget>
      </b:section>
    </div>
  </header>

  <!-- BODY CONTENT -->
  <div class='container main-grid'>
    <main class='content-area'>
      <b:section id='main-feed' maxwidgets='1' name='Luồng Bài Viết' showaddelement='no'>
        <b:widget id='Blog1' locked='true' title='Bài đăng' type='Blog' version='2' visible='true'>
          <b:includable id='main'>
            <!-- 404 VIEW -->
            <b:if cond='data:view.isError'>
              <div class='article-box' style='text-align:center;'>
                <h1>404 &#8211; Trang Không Tồn Tại</h1>
                <p>Nội dung này có thể đã bị xóa hoặc thay đổi liên kết.</p>
                <a expr:href='data:blog.homepageUrl' style='color:var(--primary);'>Quay về Trang Chủ</a>
              </div>

            <!-- SINGLE POST / PAGE VIEW -->
            <b:elseif cond='data:view.isSingleItem'/>
              <b:loop values='data:posts' var='post'>
                <article class='article-box'>
                  <h1 style='margin-bottom:12px;'><data:post.title/></h1>
                  <div class='article-content'><data:post.body/></div>
                </article>
              </b:loop>

            <!-- FEED / ARCHIVE VIEW -->
            <b:else/>
              <div class='posts-grid'>
                <b:loop values='data:posts' var='post'>
                  <article class='post-card'>
                    <b:if cond='data:post.featuredImage'>
                      <div class='post-thumb'>
                        <img expr:alt='data:post.title' expr:src='resizeImage(data:post.featuredImage, 600, "16:9")' loading='lazy'/>
                      </div>
                    </b:if>
                    <h2><a expr:href='data:post.url' style='color:var(--text); text-decoration:none;'><data:post.title/></a></h2>
                    <p style='color:#94a3b8; font-size:14px; margin-top:8px;'>
                      <b:eval expr='snippet(data:post.body, { length: 120, links: false, linebreaks: false })'/>
                    </p>
                  </article>
                </b:loop>
              </div>
            </b:if>
          </b:includable>
        </b:widget>
      </b:section>
    </main>

    <!-- SIDEBAR -->
    <aside class='sidebar-area'>
      <b:section id='sidebar-widgets' name='Thanh Bên' showaddelement='yes'>
        <b:widget id='Label1' locked='false' title='Chuyên Mục' type='Label' version='2' visible='true'>
          <b:includable id='main'>
            <div class='article-box'>
              <h3>Chuyên Mục</h3>
              <ul style='list-style:none; margin-top:10px;'>
                <b:loop values='data:labels' var='label'>
                  <li style='padding:4px 0;'><a expr:href='data:label.url' style='color:var(--primary); text-decoration:none;'><data:label.name/></a></li>
                </b:loop>
              </ul>
            </div>
          </b:includable>
        </b:widget>
      </b:section>
    </aside>
  </div>

  <!-- FOOTER -->
  <footer style='border-top:1px solid var(--border); padding:24px 0; text-align:center; color:#64748b; font-size:13px;'>
    <div class='container'>
      <p>&#169; <data:blog.title/> &#8212; Powered by VuangIuMT Architecture.</p>
    </div>
  </footer>
</body>
</html>
```

---

### 10.2 Quy Trình Kiểm Thử 10 Điểm Trước Khi Go-Live (QA Checklist)

Trước khi công bố template ra môi trường hoạt động chính thức, bạn bắt buộc phải kiểm tra đạt đủ 10 tiêu chuẩn sau:

1. [ ] **Tính Hợp Lệ Của Parser:** Lưu theme vào mục *Chủ đề -> Chỉnh sửa HTML* thành công, không gặp bất kỳ lỗi thẻ chưa đóng (`<br/>`, `<input/>`, `<meta/>`) hay lỗi ký tự `&` đứng trần ngoài CDATA.
2. [ ] **Kiểm Tra Trình Quản Lý Bố Cục (Layout Admin):** Mở tab *Bố cục* trên Blogger Dashboard, các khung section xuất hiện đầy đủ, không bị treo giao diện, thêm bớt được tiện ích.
3. [ ] **Thẻ Robot Tự Động:** Kiểm tra mã nguồn trang tìm kiếm (`/search?q=test`) để đảm bảo thẻ `<meta content='noindex, follow' name='robots'/>` đã kích hoạt, tránh bị Google phạt lặp nội dung.
4. [ ] **Khả Năng Hiển Thị Dữ Liệu Có Cấu Trúc (Rich Results Test):** Dán link bài viết vào công cụ *Google Rich Results Test*, kiểm tra Schema `BlogPosting` hoặc `WebApplication` hợp lệ 100%, không báo lỗi thiếu trường bắt buộc.
5. [ ] **Kiểm Thử Màn Hình Di Động (Mobile 360px):** Không có thanh cuộn ngang trang (`overflow-x`), bảng biểu có thanh trượt cảm ứng (`overflow-x: auto`), chữ không bị tràn khung.
6. [ ] **Tối Ưu Điểm LCP & CLS:** Mọi thẻ ảnh đều có khóa khung tỉ lệ `aspect-ratio`, ảnh đại diện trên trang chủ được cắt gọn gàng qua `resizeImage(..., "16:9")`.
7. [ ] **Xác Thực Đa Ngôn Ngữ (i18n):** Chuyển đổi qua lại giữa các ngôn ngữ trên header, kiểm tra các chuỗi tĩnh, tiêu đề bài viết và các thẻ nhãn chuyển đổi đồng bộ 100%.
8. [ ] **Kiểm Tra Bản Quyền & Copy:** Thử chọn một đoạn văn bản trên bài viết và bấm `Ctrl + C`, dán vào Notepad để xác nhận nguồn và mã định danh bài viết đã được tiêm tự động mà không làm ảnh hưởng đến thao tác copy trong các ô nhập (`input`, `textarea`).
9. [ ] **Bảo Mật Bộ Nhớ Trình Duyệt:** Mở tab ẩn danh (Incognito) để kiểm tra: chức năng `localStorage` có được bọc trong khối `try...catch` an toàn không bị văng Exception.
10. [ ] **Thông Suốt Kết Nối Backend GAS:** Thử lưu một bản ghi hoặc bấm đồng bộ Cloud, xác nhận lệnh `fetch` trả về mã `200` với chuỗi JSON `status: 'success'` và không vấp phải lỗi `405 Method Not Allowed` hay lỗi CORS.


---

# PHỤ LỤC TRIỂN KHAI — KV DEBT & VAT V2.5 (IMPORT NỀN)

> Phụ lục vận hành cho ứng dụng tại `test.html`, Blogger `theme.xml` và Google Apps Script `test.gs`. Kiến trúc sử dụng dịch vụ Google sẵn có; không yêu cầu máy chủ, database hay dịch vụ trả phí bổ sung.

## 1. Kiến trúc runtime

- **Blogger / trình duyệt:** giao diện responsive, đọc Excel trong Web Worker, chuẩn hóa dữ liệu và lưu tác vụ đang import trong IndexedDB.
- **Google Apps Script:** API nhận chunk, kiểm tra idempotency và điều phối worker.
- **Google Drive:** lưu payload JSON của từng chunk để worker có thể tiếp tục sau khi người dùng đóng trình duyệt.
- **Google Sheets:** dữ liệu nghiệp vụ, bảng `KV_ImportQueue` theo dõi trạng thái, bảng `KV_Idempotency` chống xử lý request trùng.
- **Time-driven trigger:** `processImportQueue` chạy mỗi phút; mỗi lượt worker xử lý nhiều chunk trong ngân sách thời gian khoảng 4 phút, tối đa 20 chunk, rồi nhường lượt tiếp theo.

IndexedDB chỉ giúp khôi phục thao tác gửi từ trình duyệt. Sau khi server xác nhận đã nhận chunk, tiến trình thực thi nằm ở GAS/Drive/Sheets và không cần tab trình duyệt mở. Nếu người dùng đóng tab trước khi server xác nhận, mở lại ứng dụng và chọn **Tiếp tục import**; request chunk dùng khóa ổn định theo batch/chunk để tránh enqueue trùng.

## 2. Cập nhật frontend và theme

1. Lấy phiên bản mới nhất từ nhánh `main`.
2. Nếu dùng trang HTML độc lập, cập nhật nội dung `test.html` theo hosting hiện tại.
3. Nếu dùng Blogger, vào **Chủ đề → Chỉnh sửa HTML**, sao lưu theme hiện tại rồi thay bằng nội dung `theme.xml`.
4. Không chỉnh sửa thủ công URL GAS nếu chưa xác nhận URL Web App đang hoạt động. Có thể cấu hình URL trong phần Cài đặt của ứng dụng.

## 3. Cập nhật Apps Script

1. Mở Apps Script project đang gắn với Google Sheets dữ liệu.
2. Sao lưu mã hiện tại; thay nội dung file backend bằng `test.gs` (có thể đặt tên file trong Apps Script là `Code.gs`).
3. Kiểm tra cấu hình Spreadsheet ID / Script Properties nếu dự án hiện tại đang dùng cấu hình riêng; không xóa các khóa cấu hình đang có.
4. Chạy thủ công hàm **`setupSystem()`** một lần bằng đúng tài khoản sở hữu dữ liệu và cấp quyền Google Sheets, Drive, Trigger khi được hỏi.
5. Xác nhận có các sheet `KV_ImportQueue`, `KV_Idempotency`, các sheet nghiệp vụ và chỉ có một trigger thời gian cho hàm `processImportQueue`.
6. Vào **Deploy → Manage deployments → Edit → New version → Deploy**. Cập nhật deployment hiện có để giữ nguyên Web App URL nếu cấu hình hiện tại cho phép.
7. Kiểm tra GET `?action=ping` và `?action=health` trước khi import dữ liệu thật.

Không chạy `setupSystem()` bằng tài khoản Google khác với tài khoản có quyền truy cập Spreadsheet/Drive sản xuất. Trigger cài đặt chạy dưới quyền tài khoản đã tạo trigger.

## 4. Nguyên tắc an toàn của hàng đợi

- Mỗi chunk được nhận diện bằng cặp `BatchID + ChunkIndex`; gửi lại cùng chunk không tạo thêm job.
- Request POST có `requestId` ổn định; server kiểm tra bảng idempotency trước khi chạy action.
- Payload chunk được lưu ở Drive, không nhét dữ liệu lớn vào Script Properties.
- Mỗi chunk tối đa 250 dòng và payload JSON tối đa 8MB; frontend tự giảm kích thước chunk theo dung lượng mẫu.
- Worker dùng ScriptLock để tránh hai lượt ghi đồng thời vào dữ liệu nghiệp vụ.
- Job lỗi tạm thời được chuyển `RETRY_WAIT` theo backoff; lỗi quá số lần cho phép thành `FAILED`.
- Không xóa thủ công file payload Drive của job chưa `COMPLETED` hoặc `FAILED`.
- Không xóa các sheet `KV_ImportQueue` và `KV_Idempotency` khi còn tác vụ chưa hoàn tất.
- Chỉ đánh dấu hoàn tất khi trạng thái từ server báo đủ chunk `COMPLETED`.

## 5. Kiểm thử nghiệm thu trước vận hành

Thực hiện bằng bản sao dữ liệu hoặc tập dữ liệu thử; không dùng ngay dữ liệu công nợ thật.

1. Import file nhỏ (dưới 500 dòng), đối chiếu số đơn tạo mới/cập nhật và tổng số dòng.
2. Import file trung bình/lớn; xác nhận worker xử lý nhiều chunk trong mỗi lượt và trạng thái tiến triển.
3. Ngắt mạng ngay sau khi gửi chunk, kết nối lại và bấm **Tiếp tục import**; kiểm tra không có job trùng theo BatchID/ChunkIndex.
4. Đóng tab sau khi server đã nhận hết chunk; chờ trigger xử lý, mở lại ứng dụng và xác nhận trạng thái.
5. Cố ý tạo một chunk lỗi; xác nhận `RETRY_WAIT`, backoff và trạng thái `FAILED` sau số lần retry.
6. Gửi cùng requestId hai lần; xác nhận server trả lại kết quả idempotent, không tạo thêm dữ liệu.
7. Upload hai chứng từ trong một thao tác; xác nhận cả hai file Drive được lưu và liên kết đúng đơn.
8. Kiểm tra dashboard sau import, đối chiếu Sheets và thử tải lại trang trên desktop/mobile.

## 6. Giới hạn và giám sát

- Tốc độ thực tế phụ thuộc quota Apps Script, thời gian đọc/ghi Sheets, dung lượng file, số dòng và quyền Drive; không cam kết một tỷ lệ tăng tốc cố định khi chưa benchmark trên dữ liệu thực.
- Trigger thời gian không phải hệ thống realtime; việc bắt đầu job có thể trễ theo lịch chạy của Google.
- Nếu trigger bị xóa hoặc tài khoản tạo trigger mất quyền, job vẫn nằm trong Sheets/Drive nhưng sẽ không tự chạy. Cài lại bằng `setupSystem()`.
- Nếu phiên trình duyệt hết thời gian theo dõi, job server vẫn tiếp tục; mở lại ứng dụng và bấm tiếp tục để truy vấn trạng thái.
- Theo dõi **Apps Script → Executions**, **Triggers**, sheet `KV_ImportQueue`, dung lượng Drive và quota Sheets/Apps Script.

## 7. Rollback

Nếu phát hiện lỗi sau cập nhật, khôi phục phiên bản GitHub trước đó của `test.html`, `theme.xml`, `test.gs`; sau đó Deploy một phiên bản GAS mới từ mã đã khôi phục. Không xóa dữ liệu queue hoặc payload Drive trong quá trình rollback. Các job đã nhận cần được đối chiếu trạng thái trước khi tiếp tục xử lý.


---

## Phụ lục triển khai tối ưu hiệu năng và offline (bản chuẩn bị kiểm thử)

### Đã có trong mã nguồn
- API `getDashboard` hỗ trợ `offset` / `limit`, mặc định 100 bản ghi/trang và giới hạn tối đa 200 bản ghi/trang.
- Response phân trang gồm `total`, `hasMore`, `nextOffset`, `limit`; đồng thời trả `dataVersion` và `generatedAt`.
- Cache Dashboard phía GAS được phân biệt theo phiên bản dữ liệu, từ khóa, bộ lọc và trang.
- Tìm kiếm phía GAS chuẩn hóa chữ thường, dấu tiếng Việt và khoảng trắng.
- Frontend tải trang tiếp theo từ GAS thay vì chỉ tăng số thẻ đang hiển thị.
- Cache dashboard phía trình duyệt sử dụng IndexedDB; localStorage chỉ còn là fallback giới hạn cho một phần dữ liệu.
- Cache IndexedDB giữ tối đa khoảng 8 truy vấn dashboard gần nhất; cache có thể bị trình duyệt xóa theo chính sách dung lượng.
- Khi mất mạng, ứng dụng có thể mở dashboard đã lưu và lọc cục bộ phần đơn hàng đã cache bằng Web Worker (có fallback chạy trên main thread nếu Worker không khả dụng).
- Khi có mạng trở lại, ứng dụng tự yêu cầu tải dashboard mới từ GAS.
- Mã JavaScript ứng dụng trong `theme.xml` được đồng bộ với `test.html`.

### Giới hạn hiện tại cần hiểu đúng
- Phân trang hiện giới hạn dữ liệu trả về và số DOM được render, nhưng backend vẫn đọc/lọc dữ liệu Sheet để tính kết quả. Đây chưa phải tìm kiếm index-backed O(1) và chưa bảo đảm tìm kiếm tức thì khi Sheet có 100.000+ dòng.
- Offline search chỉ tìm trong tập đơn hàng đã lưu trên thiết bị (thường là trang đầu hoặc các trang người dùng đã tải thêm), không phải toàn bộ 100.000 dòng.
- Chưa triển khai snapshot JSON đầy đủ, đồng bộ tăng dần theo từng bản ghi, tombstone cho bản ghi bị xóa, hoặc đồng bộ hai chiều các thay đổi nghiệp vụ offline.
- Chưa triển khai Service Worker/offline app shell. Khi mất mạng hoàn toàn, các thư viện CDN hoặc tài nguyên chưa cache vẫn có thể không tải được.
- Worker import hiện vẫn dùng ScriptLock toàn cục trong suốt lượt xử lý. Chưa thay bằng lease/claim lock ngắn vì cần kiểm thử cạnh tranh và phục hồi job trước khi thay đổi cơ chế an toàn dữ liệu.
- Cache trên trình duyệt chứa dữ liệu đơn hàng có thông tin khách hàng. Không sử dụng trên thiết bị công cộng/dùng chung; cần xóa dữ liệu trang web khi bàn giao thiết bị. Cơ chế xác thực và phân quyền backend vẫn là hạng mục riêng chưa được giải quyết trong đợt này.

### Triển khai kiểm thử
1. Sao lưu phiên bản Apps Script và dữ liệu Spreadsheet trước khi thay thế mã.
2. Sao chép toàn bộ `test.gs` từ nhánh `main` vào dự án Google Apps Script.
3. Chạy hàm setup hiện có nếu đây là lần cài mới; không chạy setup tùy tiện trên dữ liệu đang vận hành nếu chưa sao lưu.
4. Deploy Web App thành phiên bản mới theo đúng quyền truy cập đang sử dụng. Không thay URL GAS đã cấu hình trong frontend.
5. Cập nhật Blogger bằng nội dung `theme.xml` mới.
6. Mở ứng dụng, tải dashboard online, chuyển offline và kiểm tra cache; bật mạng lại và kiểm tra tự làm mới.
7. Kiểm tra tìm kiếm có dấu/không dấu, phân trang, bộ lọc, mở chi tiết đơn, cập nhật giao nhận/thanh toán/VAT và import nền.
8. So sánh số liệu KPI và một số đơn mẫu với Google Sheets trước khi nghiệm thu.

### Tiêu chí nghiệm thu đề nghị
- Không mất hoặc nhân đôi đơn khi chuyển trang.
- Kết quả tìm kiếm tiếng Việt có dấu/không dấu tương đương.
- Không báo thao tác nghiệp vụ thành công nếu máy chủ chưa xác nhận.
- Dữ liệu offline hiển thị rõ là bản lưu cũ; khi online phải tải lại từ máy chủ.
- Cache IndexedDB bị xóa vẫn có thể tải lại dữ liệu từ GAS.
- Các chức năng import, giao nhận, thu tiền, đối soát và VAT giữ nguyên kết quả nghiệp vụ.
- Đo thời gian tải trang đầu, tìm kiếm, tải trang tiếp theo và thời gian GAS thực thi trên bộ dữ liệu thật; không suy diễn hiệu năng từ kiểm tra cú pháp.


---

## PHỤ LỤC — JSON SNAPSHOT THEO THÁNG / QUÝ / TUẦN

### Kiến trúc đã bổ sung trong mã nguồn

- Google Sheets vẫn là nguồn dữ liệu gốc.
- GAS tạo snapshot JSON bất biến theo phiên bản trong thư mục Drive `JSON_SNAPSHOTS/snapshot_<version>`.
- Dữ liệu được phân vùng theo tháng nghiệp vụ:
  - `ORDERS`: `DonHang_Header.NgayDat`
  - `PAYMENTS`: `ChungTu_ThanhToan.NgayThanhToan`
  - `VAT_REQUESTS`: `YeuCau_XuatHoaDon.NgayTao`
  - `HANDOVERS`: `BanGiao_PhieuNo.NgayPhieu`
- Mỗi shard tối đa 500 bản ghi; khi một tháng có nhiều dữ liệu, tháng đó có nhiều shard.
- Manifest lưu file ID, số bản ghi, kích thước và SHA-256 checksum của từng shard; checksum được xác minh khi đọc.
- Chỉ giữ tối đa ba phiên bản snapshot gần nhất sau khi publish thành công.
- `latest.json` chỉ được cập nhật sau khi hoàn thành snapshot. Nếu phát hiện nghiệp vụ ghi dữ liệu trong khi build, snapshot staging không được publish.
- Frontend có thể tra cứu snapshot theo tháng, quý hoặc tuần. Quý đọc tối đa ba phân vùng tháng; tuần đọc một hoặc hai phân vùng tháng giao với tuần rồi lọc từ thứ Hai đến Chủ nhật.
- Khi không chọn kỳ snapshot, ứng dụng vẫn sử dụng API dashboard hiện tại như trước.
- POST nghiệp vụ và worker import đánh dấu snapshot dirty. Trigger 6 giờ kiểm tra cờ dirty và tạo lại snapshot; đây là đồng bộ định kỳ, không phải realtime.
- Snapshot Drive được tạo bằng quyền mặc định riêng tư; frontend chỉ đọc qua GAS, không cần công khai file Drive.

### Triển khai lần đầu

1. Cập nhật `test.gs` lên Apps Script và lưu mã.
2. Cập nhật deployment Web App bằng **Deploy → Manage deployments → Edit → New version → Deploy**, giữ nguyên URL nếu deployment hiện tại cho phép.
3. Chạy `setupSystem()` một lần nếu cần cài trigger snapshot. Không chạy lại tùy tiện trên hệ thống sản xuất nếu chưa sao lưu.
4. Trong Apps Script, chọn hàm `buildJsonSnapshots` và chạy thủ công lần đầu; cấp quyền Google Drive/Sheets khi được hỏi.
5. Chờ hàm hoàn tất. Kiểm tra Drive có `JSON_SNAPSHOTS/latest.json` và thư mục `snapshot_<version>`.
6. Gọi endpoint `?action=getSnapshotManifest` để xác nhận `ready: true`.
7. Cập nhật Blogger bằng `theme.xml` mới. Hoặc dùng `test.html` trên môi trường HTML độc lập.
8. Chọn tháng, quý hoặc một ngày thuộc tuần trong bộ chọn Snapshot rồi bấm **Tra cứu**.

### Kiểm thử đề nghị

- Tạo snapshot trên bản sao dữ liệu trước, không thử lần đầu trên dữ liệu sản xuất.
- Đối chiếu số bản ghi theo từng tháng giữa manifest và Google Sheets.
- Chọn tháng có dữ liệu, kiểm tra tìm kiếm có dấu/không dấu, phân trang, KPI, VAT và bàn giao.
- Chọn quý, xác nhận kết quả bằng tổng hợp ba tháng.
- Chọn một ngày bất kỳ, xác nhận tuần được tính từ thứ Hai đến Chủ nhật.
- Tạo một thay đổi nghiệp vụ sau snapshot; xác nhận cờ dirty được đặt và trigger refresh sẽ tạo phiên bản mới.
- Thử xóa quyền đọc một shard hoặc tạo file lỗi trên bản sao để xác nhận API báo lỗi thay vì trả dữ liệu không đầy đủ.

### Giới hạn cần biết

- Snapshot hiện được tạo lại toàn bộ theo phiên bản, chưa phải incremental sync theo từng bản ghi. Trigger chạy mỗi 6 giờ nên độ trễ tối đa phụ thuộc lịch trigger và quota Google.
- Thay đổi trực tiếp trong Google Sheets ngoài các API GAS của ứng dụng không tự động đánh dấu dirty. Cần chạy `buildJsonSnapshots()` thủ công sau chỉnh sửa trực tiếp, hoặc bổ sung cơ chế đối soát/onEdit phù hợp.
- Snapshot orders được phân vùng theo ngày đặt đơn; VAT theo ngày tạo yêu cầu; thanh toán theo ngày thanh toán; bàn giao theo ngày phiếu. Đây là các trục thời gian khác nhau có chủ ý.
- Các bản ghi không có ngày hợp lệ được lưu vào phân vùng `undated` và không xuất hiện trong truy vấn tháng/quý/tuần.
- API snapshot vẫn cần được bảo vệ bằng xác thực/phân quyền phù hợp. Mã hiện tại còn chế độ tương thích cũ; không xem việc file Drive ở chế độ riêng tư là thay thế cho xác thực API.
- Snapshot chỉ tối ưu dashboard theo kỳ. Chi tiết đơn hàng và một số nghiệp vụ vẫn đọc Google Sheets trực tiếp.
- Chưa có kiểm thử quota/thời gian thực tế trên 100.000 dòng; cần đo thời gian build, dung lượng Drive, số shard và thời gian tải theo tháng trước khi nghiệm thu.
