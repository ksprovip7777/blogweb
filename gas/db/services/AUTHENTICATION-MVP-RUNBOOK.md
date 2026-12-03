# HƯỚNG DẪN XÁC THỰC KHÁCH HÀNG – MVP

## Phạm vi
- Đăng ký: họ tên, số điện thoại, mật khẩu; email không bắt buộc.
- Đăng nhập: số điện thoại + mật khẩu.
- Tự ghi nhớ phiên trên thiết bị trong 30 ngày; khách không phải sao chép/nhập mã.
- Đăng xuất thu hồi phiên hiện tại.
- Không có OTP, khôi phục mật khẩu, giới hạn thiết bị hoặc quản trị phiên ở MVP.

## Mã nguồn
- `gas/db/services/16_AuthenticationService.gs` – customer register/login, staff login, session lifecycle.
- `gas/db/services/17_AuthorizationService.gs` – resolve principal, RBAC permission checks and customer/order/shipment record-scope predicates.
- Cổng độc lập Backend 2: `gas/db/06_ApiGateway.gs` (route registry auth actions including `mnAuthStaffLogin`). Không sử dụng gateway Backend 1.
- Frontend: `api.js`, `auth-modals.js`, `lotus-utils.js`; có `loginStaff()`, `getCurrentStaffSession()`, `logoutStaff()`, `createStaffUser()` và role helpers tách session nhân viên khỏi session khách.

## Chuẩn bị phân quyền trước khi mở đăng ký khách hàng
1. Trong workbook TEST, chạy `mnRegisterAllSchemas()`.
2. Chạy `mnSeedAuthorizationCatalog_()` một lần; kiểm tra 6 roles, 77 permissions và 140 role-permission grants.
3. Không có tài khoản nào tự động được gán ADMIN. Để tạo Admin đầu tiên, dùng bootstrap một lần ở bước bên dưới; sau đó Admin phân vai trò cho nhân viên bằng `mnAuthzAssignRoleToUser_()`.
4. Đăng ký khách hàng sẽ tự gán role CUSTOMER tối thiểu. Đăng nhập khách hàng có thể sửa assignment bị thiếu, nhưng không tự khôi phục role đã bị Admin thu hồi.

## Bootstrap Admin đầu tiên trên TEST

Bootstrap chỉ chạy trong Apps Script editor và hàm không được expose qua API. Bắt buộc workbook có tên bắt đầu `TEST_MN_PPTANSAIGON_DB_`.

1. Trong Script Properties, tạo `MN_AUTH_BOOTSTRAP_SECRET` bằng chuỗi ngẫu nhiên tối thiểu 32 ký tự; không lưu secret trong Sheets.
2. Tạm thêm wrapper dưới đây vào một file `.gs`, thay thông tin mẫu bằng tài khoản Admin TEST riêng:

```javascript
function RUN_FIRST_ADMIN_TEST_ONLY() {
  const props = PropertiesService.getScriptProperties();
  return mnAuthBootstrapFirstAdmin_({
    bootstrapSecret: props.getProperty('MN_AUTH_BOOTSTRAP_SECRET'),
    phone: '0900000001',
    fullName: 'Admin TEST',
    email: '',
    password: 'THAY_BANG_MAT_KHAU_TEST_DAI_IT_NHAT_12_KY_TU'
  });
}
```

3. Chạy `RUN_FIRST_ADMIN_TEST_ONLY()` đúng một lần. Hàm kiểm tra chưa có Admin hoạt động, không nâng quyền số điện thoại đã tồn tại, tạo user + role ADMIN và tự xóa bootstrap secret sau khi thành công.
4. Xóa wrapper tạm khỏi Apps Script. Đăng nhập qua `mnAuthStaffLogin`; sau đó tạo các tài khoản STAFF và gán role bằng chức năng Admin.
5. Không chạy bootstrap trên production. Hàm có chặn tên workbook TEST ở phía server.

## Tạo và đăng nhập nhân viên
Sau khi đã bootstrap Admin đầu tiên, Admin tạo tài khoản nhân viên qua `mnAuthCreateStaff` (hoặc helper `createStaffUser()` trong `api.js`). Chỉ cho phép role `SALES`, `WAREHOUSE_DISPATCH`, `DRIVER`, `ACCOUNTANT`; không thể tự tạo Admin qua route này. Ví dụ POST body:

```json
{"action":"mnAuthCreateStaff","sessionToken":"<admin-session>","input":{"phone":"0900000002","fullName":"Sales TEST 1","email":"","password":"MatKhauTestDai!123","roleCodes":["SALES"]}}
```

Nhân viên/Admin phải có `Users.user_type` là `STAFF` hoặc `ADMIN`, `status=ACTIVE`, mật khẩu đã băm theo cùng cơ chế và ít nhất một `UserRoles`/`Roles` đang hoạt động. Admin có thể phân/thu hồi role bằng `mnAuthzAssignRole` / `mnAuthzRevokeRole`; API không nhận role từ payload đăng nhập.

```json
{"action":"mnAuthStaffLogin","phone":"0900000001","password":"matkhau"}
```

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
1. Tạo Apps Script project TEST độc lập, thêm toàn bộ file nền tảng, schema, services của `gas/db/` và `06_ApiGateway.gs`. Không thêm bất kỳ file nào từ `gas/src/`.
2. Xác nhận cấu hình `MN_DB_SPREADSHEET_ID` trỏ tới workbook TEST đã nghiệm thu.
3. Cấp quyền Apps Script cần thiết và kiểm tra `mnRegisterAllSchemas()`.
4. Triển khai Web App TEST của Backend 2; gọi GET `?action=health` và xác nhận phản hồi có `backend=BACKEND_2`. Nếu dùng Cloudflare proxy, cấu hình proxy trỏ tới URL TEST này.
5. Thử đăng ký bằng số điện thoại test, gọi `mnAuthMe`, đăng xuất, đăng nhập lại; xác nhận user và customer được tạo đúng một lần.
6. Thử đăng ký trùng số điện thoại và mật khẩu sai; phải nhận thông báo lỗi, không tạo thêm hồ sơ.
7. Chỉ sau khi kiểm thử thành công trên workbook TEST mới xem xét triển khai.

## Giới hạn cần biết
- Google Sheets không có transaction ACID. Nếu tạo User thành công nhưng tạo Customer lỗi, có thể cần rà soát hồ sơ User mồ côi trước khi thử lại.
- Chưa có rate limit/khóa tạm khi nhập sai mật khẩu; không dùng công khai quy mô lớn trước khi bổ sung.
- localStorage tiện lợi nhưng có thể bị đọc nếu trang có lỗ hổng XSS. Chỉ dùng HTTPS và không đưa script không tin cậy vào trang.
- Source hiện có 96 POST routes; business routes resolve session/principal và service kiểm tra permission/record scope. Seed chưa được chạy trong workbook TEST cho tới khi người vận hành thực hiện bước chuẩn bị. Đăng nhập nhân viên chỉ chấp nhận tài khoản đã được phân quyền trước.
- Chưa có kiểm thử runtime Apps Script/proxy trong lần commit này. Chưa bật production. Bootstrap Admin và toàn bộ bước dưới đây chỉ dành cho workbook TEST.
