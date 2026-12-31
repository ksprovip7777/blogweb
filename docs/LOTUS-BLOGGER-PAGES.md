# Hướng dẫn bổ sung & đồng bộ các Trang Tĩnh chuẩn Lotus Glass trên Blogger

Khi kiểm tra `https://lythuytinhvietnam.blogspot.com/feeds/pages/default?alt=json`:
- **Đã có:** `chinh-sach-doi-tra` (`/p/chinh-sach-doi-tra.html`)
- **Còn thiếu 4 trang chuẩn theo mẫu Lotus Glass (`lotusglass.vn`):**
  1. **Giới thiệu** (`/p/gioi-thieu.html`)
  2. **Chính sách bảo mật** (`/p/chinh-sach-bao-mat.html`)
  3. **Điều khoản dịch vụ** (`/p/dieu-khoan-dich-vu.html`)
  4. **Liên hệ** (`/p/lien-he.html`)
- *(Khuyến nghị thêm)*: Hai trang test cũ (`phongtor` — `/p/phongtor.html` và `volamchi` — `/p/volamchi.html`) nên **Chuyển về bản nháp** hoặc **Xóa** trong Blogger Admin → **Trang (Pages)** để tránh ảnh hưởng SEO & điều hướng.
- Lưu ý: Đường dẫn **Tìm kiếm** (`/search`) đã hoạt động sẵn theo chuẩn Blogger (`/search?q=...`).

---

## Cách tạo nhanh trong Blogger Admin (`lythuytinhvietnam.blogspot.com`)

1. Mở **Blogger → Trang (Pages) → + Trang mới**.
2. Chuyển trình soạn thảo sang chế độ **Chế độ xem HTML (`<>`)** (nút góc trên bên trái).
3. Nhập **Tiêu đề** và dán đúng đoạn HTML tương ứng bên dưới.
4. Ở cột phải **Đường dẫn cố định (Permalink) → Đường dẫn cố định tùy chỉnh**, gõ đúng slug (`gioi-thieu`, `chinh-sach-bao-mat`, `dieu-khoan-dich-vu`, `lien-he`) để Blogger tạo URL chính xác `/p/<slug>.html` khớp với Footer và Menu trong `theme-customer.xml`.
5. Bấm **Xuất bản (Publish)**.
6. Sau khi cập nhật `theme-customer.xml`, nếu các Widget Footer/Topbar từng chỉnh sửa tay trước đó trong **Bố cục (Layout)**, hãy kiểm tra nhanh widget `HTML1` (Topbar), `HTML3` (Giới thiệu), `HTML4` (Liên kết), `HTML5` (Thông tin Công ty), `HTML7` (Thanh đáy Mobile), `HTML9` (Fanpage) để bảo đảm đã dùng Hotline `1800 6639`, Mail `cskh@phaleviettiep.com`, MST `0500501364`.

---

## 1. Trang Giới thiệu (`/p/gioi-thieu.html`)
- **Tiêu đề:** `Giới thiệu`
- **Permalink tùy chỉnh:** `gioi-thieu`

```html
<!-- MN-I18N-PAGE:lang=vi -->
<div class="mn-page-content">
  <p><strong>Trang mua sắm trực tuyến của thương hiệu thủy tinh gia dụng Lotus Glass — trực thuộc Công ty TNHH Thủy tinh Pha lê Việt Tiệp.</strong></p>

  <h3>Về Thương Hiệu Lotus Glass</h3>
  <p>Được thành lập từ năm 2008 với dây chuyền công nghệ Cộng hòa Czech hiện đại, Lotus Glass mang đến các dòng sản phẩm thủy tinh gia dụng an toàn sức khỏe, độ trong suốt cao và bền đẹp lâu dài cho mọi gia đình Việt và doanh nghiệp:</p>
  <ul>
    <li><strong>Đồ uống thủy tinh:</strong> Ly uống nước, ly trà &amp; cà phê, cốc bia, ly rượu vang/pha lê.</li>
    <li><strong>Đồ dùng bàn ăn:</strong> Chén, tô, đĩa và bộ bàn ăn thủy tinh cao cấp.</li>
    <li><strong>Đồ chứa &amp; trang trí:</strong> Bình nước, bình ngâm, hũ hộp bảo quản thực phẩm, lọ hoa trang trí.</li>
    <li><strong>Quà tặng doanh nghiệp:</strong> Bộ sản phẩm in ấn logo, đóng hộp quà sang trọng và hỗ trợ xuất hóa đơn VAT điện tử đầy đủ.</li>
  </ul>

  <h3>Thông Tin Pháp Nhân Chính Thức</h3>
  <ul>
    <li><strong>Đơn vị chủ quản:</strong> Công ty TNHH Thủy tinh Pha lê Việt Tiệp</li>
    <li><strong>Mã số thuế (MST):</strong> 0500501364</li>
    <li><strong>Địa chỉ:</strong> Thôn Phương Quế, Xã Liên Phương, H. Thường Tín, TP. Hà Nội</li>
    <li><strong>Hotline miễn phí / hỗ trợ đặt hàng:</strong> <a href="tel:18006639">1800 6639</a></li>
    <li><strong>Email CSKH:</strong> <a href="mailto:cskh@phaleviettiep.com">cskh@phaleviettiep.com</a></li>
    <li><strong>Zalo OA:</strong> Thủy tinh pha lê Việt Tiệp</li>
  </ul>
</div>
```

---

## 2. Trang Chính sách đổi trả (`/p/chinh-sach-doi-tra.html`)
*(Blogger đã có URL `/p/chinh-sach-doi-tra.html`; nếu cần chuẩn hóa nội dung đồng nhất Hotline `1800 6639` & Email `cskh@phaleviettiep.com`, có thể cập nhật nội dung dưới đây)*:

```html
<!-- MN-I18N-PAGE:lang=vi -->
<div class="mn-page-content">
  <p>Công ty TNHH Thủy tinh Pha lê Việt Tiệp (thương hiệu <strong>Lotus Glass</strong>) cam kết bảo vệ tối đa quyền lợi khách hàng khi mua sắm các mặt hàng thủy tinh dễ vỡ.</p>

  <h3>1. Cam Kết Đổi Mới 100% Khi Bể Vỡ Do Vận Chuyển</h3>
  <ul>
    <li>Mọi đơn hàng đều được đóng gói chống sốc nhiều lớp trước khi xuất kho.</li>
    <li>Nếu sản phẩm bị nứt, mẻ hoặc bể vỡ khi giao tới tay Quý khách, vui lòng chụp ảnh/quay video lúc mở kiện và liên hệ ngay Hotline <a href="tel:18006639">1800 6639</a> hoặc Zalo OA <strong>Thủy tinh pha lê Việt Tiệp</strong> trong vòng <strong>48 giờ</strong> kể từ khi nhận hàng.</li>
    <li>Lotus Glass hỗ trợ đổi mới 100% miễn phí hoặc bù hàng theo đúng số lượng hư hại.</li>
  </ul>

  <h3>2. Điều Kiện Đổi Trả Hàng Lỗi Kỹ Thuật Hoặc Giao Nhầm</h3>
  <ul>
    <li>Sản phẩm còn nguyên tem nhãn, vỏ hộp ban đầu và chưa qua sử dụng (trừ lỗi phát sinh ngay khi kiểm tra nhận hàng).</li>
    <li>Có mã đơn hàng hoặc số điện thoại đặt hàng trên hệ thống Lotus Glass.</li>
  </ul>

  <h3>3. Liên Hệ Tiếp Nhận Yêu Cầu Đổi Trả</h3>
  <p>Hotline: <a href="tel:18006639">1800 6639</a> · Email: <a href="mailto:cskh@phaleviettiep.com">cskh@phaleviettiep.com</a> · Zalo OA: <strong>Thủy tinh pha lê Việt Tiệp</strong>.</p>
</div>
```

---

## 3. Trang Chính sách bảo mật (`/p/chinh-sach-bao-mat.html`)
- **Tiêu đề:** `Chính sách bảo mật`
- **Permalink tùy chỉnh:** `chinh-sach-bao-mat`

```html
<!-- MN-I18N-PAGE:lang=vi -->
<div class="mn-page-content">
  <p>Công ty TNHH Thủy tinh Pha lê Việt Tiệp (<strong>Lotus Glass</strong>) tôn trọng và cam kết bảo mật thông tin cá nhân của Quý khách hàng theo quy định pháp luật hiện hành.</p>

  <h3>1. Mục Đích &amp; Phạm Vi Thu Thập Thông Tin</h3>
  <p>Khi Quý khách đăng ký tài khoản hoặc đặt hàng trên website, hệ thống chỉ thu thập các thông tin cần thiết để xử lý đơn hàng và xuất hóa đơn VAT điện tử (nếu yêu cầu), bao gồm: Họ tên, Số điện thoại, Email, Địa chỉ giao nhận và Thông tin xuất hóa đơn doanh nghiệp (Tên đơn vị, Mã số thuế, Địa chỉ thuế).</p>

  <h3>2. Phạm Vi Sử Dụng &amp; Lưu Trữ</h3>
  <ul>
    <li>Xác nhận đơn hàng, báo giá chính xác theo nhóm khách hàng (bán lẻ / bán sỉ / đại lý) và giao hàng tận nơi.</li>
    <li>Hỗ trợ bảo hành, đổi mới bể vỡ khi giao vận, tích điểm khách hàng thân thiết và chăm sóc sau bán.</li>
    <li>Không mua bán, trao đổi hoặc chia sẻ dữ liệu khách hàng cho bên thứ ba ngoài mục đích giao nhận hàng hóa và thực hiện nghĩa vụ pháp lý.</li>
  </ul>

  <h3>3. Quyền Kiểm Tra &amp; Chỉnh Sửa Thông Tin Cá Nhân</h3>
  <p>Quý khách có thể tự cập nhật Họ tên, Email và Địa chỉ giao hàng trực tiếp trong mục <strong>Tài khoản khách hàng → Hồ sơ / Địa chỉ</strong>, hoặc liên hệ <a href="mailto:cskh@phaleviettiep.com">cskh@phaleviettiep.com</a> / Hotline <a href="tel:18006639">1800 6639</a> để được hỗ trợ.</p>
</div>
```

---

## 4. Trang Điều khoản dịch vụ (`/p/dieu-khoan-dich-vu.html`)
- **Tiêu đề:** `Điều khoản dịch vụ`
- **Permalink tùy chỉnh:** `dieu-khoan-dich-vu`

```html
<!-- MN-I18N-PAGE:lang=vi -->
<div class="mn-page-content">
  <p>Khi truy cập và đặt hàng trên trang mua sắm trực tuyến của <strong>Lotus Glass — Công ty TNHH Thủy tinh Pha lê Việt Tiệp</strong>, Quý khách đồng ý tuân thủ các điều khoản sử dụng dưới đây.</p>

  <h3>1. Tài Khoản &amp; Bảo Mật Đăng Nhập</h3>
  <ul>
    <li>Khách hàng sử dụng số điện thoại hợp lệ để đăng nhập, xem báo giá và theo dõi đơn hàng.</li>
    <li>Quý khách vui lòng bảo mật mật khẩu tài khoản và thông báo ngay cho bộ phận CSKH nếu phát hiện truy cập trái phép.</li>
  </ul>

  <h3>2. Báo Giá, Đặt Hàng &amp; Hóa Đơn VAT</h3>
  <ul>
    <li>Đơn giá bán lẻ/bán sỉ, chiết khấu khuyến mãi, thuế VAT và phí giao hàng được hệ thống máy chủ tính toán minh bạch tại bước xác nhận báo giá trước khi tạo đơn chính thức.</li>
    <li>Khách hàng doanh nghiệp có thể gửi yêu cầu xuất hóa đơn VAT điện tử trực tiếp trên từng đơn hàng đã xác nhận.</li>
  </ul>

  <h3>3. Thông Tin Doanh Nghiệp Chủ Quản</h3>
  <p>Công ty TNHH Thủy tinh Pha lê Việt Tiệp · MST: <strong>0500501364</strong> · Địa chỉ: Thôn Phương Quế, Xã Liên Phương, H. Thường Tín, TP. Hà Nội · Hotline: <a href="tel:18006639">1800 6639</a> · Email: <a href="mailto:cskh@phaleviettiep.com">cskh@phaleviettiep.com</a>.</p>
</div>
```

---

## 5. Trang Liên hệ (`/p/lien-he.html`)
- **Tiêu đề:** `Liên hệ`
- **Permalink tùy chỉnh:** `lien-he`

```html
<!-- MN-I18N-PAGE:lang=vi -->
<div class="mn-page-content">
  <h3>Công Ty TNHH Thủy Tinh Pha Lê Việt Tiệp — Thương Hiệu Lotus Glass</h3>
  <ul>
    <li><strong>Địa chỉ:</strong> Thôn Phương Quế, Xã Liên Phương, H. Thường Tín, TP. Hà Nội</li>
    <li><strong>Hotline CSKH &amp; Đặt hàng:</strong> <a href="tel:18006639">1800 6639</a></li>
    <li><strong>Mã số thuế (MST):</strong> 0500501364</li>
    <li><strong>Email:</strong> <a href="mailto:cskh@phaleviettiep.com">cskh@phaleviettiep.com</a></li>
    <li id="zalo-oa"><strong>Zalo OA:</strong> Thủy tinh pha lê Việt Tiệp</li>
    <li id="fanpage"><strong>Fanpage:</strong> Thủy tinh Pha lê Việt Tiệp — Lotus Glass</li>
  </ul>

  <h3>Hỗ Trợ Đặt Hàng Nhanh &amp; Hợp Tác Sỉ / Quà Tặng Doanh Nghiệp</h3>
  <p>Quý khách hàng lẻ, khách sỉ đại lý, nhà hàng — khách sạn (HORECA) hoặc doanh nghiệp cần đặt bộ quà tặng in logo &amp; xuất hóa đơn VAT vui lòng gọi trực tiếp Hotline <a href="tel:18006639">1800 6639</a> hoặc nhắn qua Email <a href="mailto:cskh@phaleviettiep.com">cskh@phaleviettiep.com</a>.</p>
</div>
```
