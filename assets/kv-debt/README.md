# KV Debt – tách CSS/JavaScript khỏi Blogger theme

## Cấu trúc

- `assets/kv-debt/css/app.css`: stylesheet được tách nguyên trạng từ `<b:skin>` của theme.
- `assets/kv-debt/js/app.js`: ứng dụng JavaScript được tách nguyên trạng từ script nội tuyến của theme.
- `theme.xml`: giữ cấu trúc Blogger, thư viện bên thứ ba và cấu hình; tải CSS/JS từ jsDelivr.

## Cách tải trong theme

Các URL trong `theme.xml` hiện được ghim vào commit chứa hai tài nguyên:

- `https://cdn.jsdelivr.net/gh/ksprovip7777/blogweb@2e6ae343161cef52b81fd0239a677b8f07094159/assets/kv-debt/css/app.css`
- `https://cdn.jsdelivr.net/gh/ksprovip7777/blogweb@2e6ae343161cef52b81fd0239a677b8f07094159/assets/kv-debt/js/app.js`

Ghim theo commit SHA giúp theme không tự thay đổi khi có commit mới trên nhánh.

## Quy trình cập nhật

1. Sửa CSS trong `assets/kv-debt/css/app.css` hoặc JavaScript trong `assets/kv-debt/js/app.js`.
2. Commit các tài nguyên.
3. Lấy commit SHA mới nhất đã chứa đầy đủ cả hai tài nguyên.
4. Cập nhật hai URL CDN trong `theme.xml` sang cùng SHA đó.
5. Kiểm tra theme trên blog thử nghiệm trước khi phát hành.

Không dùng `@main` hoặc tên nhánh cho bản phát hành ổn định vì nội dung có thể thay đổi và cache CDN có thể giữ bản cũ.

## Phạm vi và tương thích

- Đây là tài nguyên của ứng dụng **KV Debt & VAT V2.5**; không dùng CSS/JS Lotus Glass trong theme này vì đó là một ứng dụng khác.
- Các thư viện Bootstrap, Bootstrap Icons, XLSX và browser-image-compression vẫn được tải riêng như trước.
- `test.html` được giữ nguyên làm bản standalone/reference ở giai đoạn này.
- Backend GAS, endpoint, Google Sheets và Drive không bị thay đổi.
- Khi thử nghiệm, cần kiểm tra giao diện, thao tác nhập liệu, upload, import Excel, thanh toán và các chức năng GAS trên một blog thử nghiệm.

## Ghi chú cache

jsDelivr phân phối file tĩnh qua CDN. Dùng commit SHA làm phiên bản URL là cách cache-busting có kiểm soát: mỗi lần phát hành tài nguyên mới sẽ có URL mới.
