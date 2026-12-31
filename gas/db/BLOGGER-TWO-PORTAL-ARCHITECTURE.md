# KIẾN TRÚC HAI BLOGGER – MN_PPTANSAIGON

## Nguyên tắc triển khai

MN_PPTANSAIGON sử dụng hai Blogger độc lập, hai theme XML độc lập và một Backend 2 dùng chung. Hai website không chia sẻ giao diện hoặc phiên đăng nhập; dữ liệu nghiệp vụ vẫn nằm trong cùng workbook Backend 2.

| Thành phần | Blogger Khách hàng | Blogger Nội bộ |
|---|---|---|
| Theme | `theme-customer.xml` | `theme-internal.xml` |
| Portal mode | `customer` | `staff` |
| Đăng nhập | Số điện thoại + mật khẩu | Tài khoản nhân viên |
| Phiên trình duyệt | `mn_customer_session_v1` | `mn_staff_session_v1` |
| Worker URL | Worker riêng theo origin khách hàng | Worker riêng theo origin nội bộ |
| Backend / workbook | Backend 2 dùng chung | Backend 2 dùng chung |

Theme `theme.xml` hiện hữu được giữ nguyên cho ứng dụng KV Debt V2.5 tham chiếu; không dùng theme này làm theme của hai Blogger mới.

## Blogger Khách hàng

Đã có trong portal hiện tại:
- Đăng ký bằng số điện thoại, họ tên và mật khẩu; email không bắt buộc.
- Đăng nhập, khôi phục phiên trên cùng trình duyệt và đăng xuất.
- Danh mục sản phẩm đang hoạt động, tìm kiếm cục bộ trong tập kết quả tải về.
- Thêm/xóa sản phẩm trong giỏ và sửa số lượng; giỏ lưu cục bộ trên thiết bị.
- Thêm địa chỉ giao hàng, xem địa chỉ và đặt địa chỉ mặc định.
- Xem lịch sử đơn hàng thuộc tài khoản.

Chưa hoàn thiện:
- Báo giá theo khách hàng, bảng giá, VAT và phí giao hàng; tạo đơn và xác nhận đơn.
- Trang chi tiết đơn, timeline giao hàng và thông báo thay đổi trạng thái.
- Số dư điểm loyalty hiện tại đã có màn hình đọc; lịch sử cộng/trừ/đổi điểm và đổi quà vẫn chưa có màn hình.
- Khu vực chiến dịch khuyến mãi: đã có màn hình và API riêng chỉ trả về chiến dịch ACTIVE có khung thời gian ACTIVE đang hiệu lực; chỉ role CUSTOMER gọi được và chỉ trả các trường hiển thị an toàn. Sản phẩm mới/bán chạy vẫn cần API phân loại và tổng hợp riêng.
- Phân trang và tìm kiếm máy chủ cho danh mục lớn; hiện tại chỉ tải tối đa 100 sản phẩm rồi lọc phía trình duyệt.

Giỏ hàng hiện chỉ là bản nháp cục bộ; nút tiếp tục đặt hàng được khóa có chủ đích cho tới khi hoàn thiện quy trình quote → kiểm tra tồn/giữ chỗ → tạo đơn idempotent.

## Blogger Nội bộ

Đã có trong portal hiện tại:
- Đăng nhập nhân viên/Admin bằng tài khoản được cấp.
- Xem đơn hàng qua endpoint có kiểm tra phạm vi quyền ở Backend 2.
- Tài xế xem chuyến được phân công.
- Admin tạo tài khoản Sales, Driver, Warehouse/Dispatcher và Accountant.

Chưa hoàn thiện:
- Sales/Admin đã có màn hình lên đơn một dòng hàng: tìm khách hàng trong phạm vi được phân quyền, chọn địa chỉ, sản phẩm, số lượng, xem báo giá máy chủ và lưu đơn DRAFT. Chưa có giỏ nhiều dòng và tìm kiếm/phân trang nâng cao.
- Sales/Admin đã có tìm kiếm khách hàng theo phạm vi được phân quyền, chọn địa chỉ/sản phẩm/số lượng, xem báo giá máy chủ và tạo đơn DRAFT một dòng. Chưa có giỏ nhiều dòng.
- Chi tiết đơn, cập nhật/chỉnh sửa có kiểm soát trạng thái, lý do và audit trail.
- Quy trình duyệt đơn, giữ chỗ hàng đã đặt, hàng chờ về và hàng thực nhận.
- Điều phối chuyến, phân công tài xế/phương tiện, xem bản đồ vị trí và nhật ký hành trình.
- Tài xế chủ động bắt đầu/kết thúc phiên chia sẻ GPS từ Blogger Nội bộ; trình duyệt dùng Geolocation API và gửi vị trí tối đa khoảng một lần mỗi 15 giây. Backend kiểm tra tài xế được phân công, chuyến đang hoạt động, cửa sổ chia sẻ và giới hạn tối thiểu 10 giây giữa các lần ghi. Dừng GPS không kết thúc chuyến giao và không chặn cập nhật kết quả giao.
- Admin/Kho-Điều phối có danh sách chuyến vận hành, xem vị trí mới nhất và lịch sử sự kiện; tọa độ chỉ trả về qua API chi tiết chuyến đã kiểm tra quyền. Có thể mở tọa độ mới nhất trên Google Maps và làm mới thủ công; chưa có bản đồ nhúng tự cập nhật.
- Màn hình chi tiết chuyến đã có biểu mẫu ghi kết quả giao thành công/thất bại/trả kho cho từng dòng hàng, được Backend kiểm tra số lượng và quyền.
- Kế toán đã có tra cứu sổ công nợ khách hàng và nhà cung cấp theo quyền ACCOUNTANT; phiếu thu, xác nhận/phân bổ thanh toán, yêu cầu VAT, hóa đơn và báo cáo vẫn cần màn hình.
- Màn hình kho, quản trị danh mục/giá, loyalty, khuyến mãi và báo cáo.
- Admin quản lý danh mục, giá, VAT, phí giao hàng, kho, nhân sự và phân quyền.

## Cấu hình an toàn

Mỗi theme có biến `window.MN_BACKEND2_API_URL` riêng. Chỉ thay URL placeholder sau khi tạo và kiểm tra hai Worker TEST riêng, mỗi Worker chỉ cho phép origin Blogger tương ứng. Cả hai Worker phải proxy tới cùng Backend 2 TEST Web App; tuyệt đối không trỏ về Backend 1 hoặc Worker KV Debt cũ.

Không đặt GAS URL production, token, mật khẩu hoặc bí mật trong theme. Không đưa URL TEST vào theme production.

## Quyền và ranh giới bảo mật

- Ẩn giao diện không phải là kiểm soát quyền. Mọi API nghiệp vụ phải xác minh session, permission, role và record scope ở Backend 2.
- Hai key phiên localStorage tách biệt; không có cơ chế chia sẻ phiên giữa hai Blogger.
- Tài khoản nhân viên chỉ do Admin tạo/cấp quyền; người dùng trình duyệt không được tự khai báo vai trò.
- Backend 1 `gas/src/` vẫn đóng băng và không được nhập vào Backend 2.

## Cách nạp theme

1. Tạo Blogger Khách hàng và Blogger Nội bộ riêng.
2. Nạp `theme-customer.xml` vào Blogger Khách hàng.
3. Nạp `theme-internal.xml` vào Blogger Nội bộ.
4. Tạo hai Worker TEST với allowlist origin tương ứng, cùng trỏ tới Backend 2 TEST.
5. Thay URL placeholder trong theme bằng đúng Worker URL tương ứng.
6. Chỉ kiểm thử sau khi GAS TEST Web App, workbook TEST và hai Worker TEST đã sẵn sàng.

Chưa triển khai production, chưa merge main và chưa thực hiện kiểm thử trình duyệt/GAS/Cloudflare end-to-end.
