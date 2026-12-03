# HƯỚNG DẪN XÁC THỰC KHÁCH HÀNG – MVP

## Phạm vi
- Đăng ký: họ tên, số điện thoại, mật khẩu; email không bắt buộc.
- Đăng nhập: số điện thoại + mật khẩu.
- Tự ghi nhớ phiên trên thiết bị trong 30 ngày; khách không phải sao chép/nhập mã.
- Đăng xuất thu hồi phiên hiện tại.
- Không có OTP, khôi phục mật khẩu, giới hạn thiết bị hoặc quản trị phiên ở MVP.

## Mã nguồn
- `gas/db/services/16_AuthenticationService.gs`
- Cổng POST hiện tại: `gas/src/04_ApiGateway.gs` (định tuyến bốn action MN Auth trước legacy lock).
- Frontend: `api.js`, `auth-modals.js`, `lotus-utils.js`.

## API POST
Đăng ký:
```json
{"action":"mnAuthRegister","fullName":"Nguyen Van A","phone":"0900000000","email":"","password":"matkhau"}
```

Đăng nhập:
```json
{"action":"mnAuthLogin","phone":"0900000000","password":"matkhau"}
```

Khôi phục phiên:
```json
{"action":"mnAuthMe","sessionToken":"<gia-tri-duoc-trinh-duyet-tu-dong-luu>"}
```

Đăng xuất:
```json
{"action":"mnAuthLogout","sessionToken":"<gia-tri-duoc-trinh-duyet-tu-dong-luu>"}
```

## Cách lưu
- `Users.password_hash`: PBKDF2-HMAC-SHA256, 10.000 vòng.
- `Users.password_salt`: salt riêng của tài khoản.
- Pepper được khởi tạo một lần trong Script Properties, không nằm trong Sheets.
- Session token ngẫu nhiên 256-bit; chỉ hash token được lưu server-side trong Script Properties.
- Trình duyệt lưu token tự động trong localStorage dưới key `mn_customer_session_v1`. Người dùng không nhìn thấy hay nhập token.
- Thời hạn phiên 30 ngày.

## Cài đặt và kiểm thử
1. Thêm toàn bộ file nền tảng `gas/db` và schema vào cùng Apps Script project với `gas/src` đang cung cấp API; không tạo một project chỉ có riêng service này.
2. Xác nhận cấu hình `MN_DB_SPREADSHEET_ID` trỏ tới workbook TEST đã nghiệm thu.
3. Cấp quyền Apps Script cần thiết và kiểm tra `mnRegisterAllSchemas()`.
4. Triển khai một phiên bản Web App thử nghiệm; cấu hình Cloudflare proxy trỏ đúng endpoint thử nghiệm.
5. Thử đăng ký bằng số điện thoại test, gọi `mnAuthMe`, đăng xuất, đăng nhập lại; xác nhận user và customer được tạo đúng một lần.
6. Thử đăng ký trùng số điện thoại và mật khẩu sai; phải nhận thông báo lỗi, không tạo thêm hồ sơ.
7. Chỉ sau khi kiểm thử thành công trên workbook TEST mới xem xét triển khai.

## Giới hạn cần biết
- Google Sheets không có transaction ACID. Nếu tạo User thành công nhưng tạo Customer lỗi, có thể cần rà soát hồ sơ User mồ côi trước khi thử lại.
- Chưa có rate limit/khóa tạm khi nhập sai mật khẩu; không dùng công khai quy mô lớn trước khi bổ sung.
- localStorage tiện lợi nhưng có thể bị đọc nếu trang có lỗ hổng XSS. Chỉ dùng HTTPS và không đưa script không tin cậy vào trang.
- Chưa có kiểm thử runtime Apps Script/proxy trong lần commit này. Chưa bật production.
