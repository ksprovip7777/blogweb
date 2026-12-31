# KV Debt – kiến trúc tài nguyên modular

## Mục tiêu

Tách giao diện và logic ứng dụng thành các phần nhỏ theo trách nhiệm để sửa lỗi, mở rộng và kiểm thử độc lập hơn. Các thay đổi hiện tại là tái cấu trúc, không chủ đích thay đổi nghiệp vụ.

## Cấu trúc CSS

Các file được nạp theo đúng thứ tự trong `theme.xml`:

| Thứ tự | File | Trách nhiệm |
|---|---|---|
| 00 | `css/00-foundation.css` | Design tokens, reset, app shell |
| 01 | `css/01-components.css` | Card, input, button, KPI, filter |
| 02 | `css/02-navigation.css` | Điều hướng mobile, quantity controls |
| 03 | `css/03-feedback-import.css` | Toast, loading, import progress, responsive |

## Cấu trúc JavaScript

Các file được nạp bằng classic script có thuộc tính `defer`. Trình duyệt thực thi các script defer theo thứ tự tài liệu; không đổi thứ tự nếu chưa rà soát phụ thuộc.

| Thứ tự | File | Trách nhiệm / phụ thuộc chính |
|---|---|---|
| 00 | `js/00-core.js` | Cấu hình GAS, state dùng chung, helper, GET API |
| 01 | `js/01-cache-search.js` | IndexedDB dashboard cache, offline search; dùng state/core |
| 02 | `js/02-api-client.js` | POST API; dùng helper fetch/core |
| 03 | `js/03-import-storage.js` | Import queue IndexedDB, XLSX worker, encode file, upload evidence; dùng apiPost |
| 04 | `js/04-dashboard.js` | Dashboard, KPI, filter, order list; dùng state/cache/API |
| 05 | `js/05-order-detail.js` | Chi tiết đơn, giao hàng, thanh toán, hồ sơ VAT; dùng helper/API |
| 06 | `js/06-multi-payment.js` | Phân bổ thanh toán nhiều đơn; dùng state/API/upload |
| 07 | `js/07-handover.js` | Import và đối soát phiếu nợ; dùng state/API/upload |
| 08 | `js/08-vat.js` | Quy trình yêu cầu VAT/kế toán; dùng state/API/upload |
| 09 | `js/09-import.js` | Điều phối import theo chunk và khôi phục; dùng import storage/API |
| 10 | `js/10-settings.js` | Settings, snapshot controls, network listeners, public `window.KV`, startup |

### Quy tắc runtime

- Đây là các classic script độc lập, không phải ES modules. Không thêm `type="module"` nếu chưa chuyển đổi kiến trúc import/export.
- Các script chia sẻ global lexical scope; không khai báo trùng tên `const`/`let` ở cấp cao nhất.
- Mỗi file giữ `"use strict"`; các biến và hàm chia sẻ được khai báo ở top-level.
- Giữ nguyên thứ tự số trong `theme.xml`. Không dùng `async`.
- `defer` bảo đảm parser không bị chặn và thứ tự các script defer được giữ nguyên.
- Các script khởi tạo ứng dụng cuối cùng nằm trong `10-settings.js`, đăng ký listener `DOMContentLoaded`.

## Bản tương thích và rollback

- `js/app.js` là bản JavaScript đơn khối ban đầu, giữ lại làm bản đối chiếu/rollback; theme hiện không tải file này.
- `css/app.css` là bản CSS đơn khối ban đầu, giữ lại làm bản đối chiếu/rollback; theme hiện không tải file này.
- Không xóa hai bản này cho đến khi hoàn tất kiểm thử Blogger và xác nhận bản modular ổn định.
- `test.html` vẫn là bản standalone/reference và chưa được chuyển sang module list mới.

## CDN và phát hành

Theme dùng jsDelivr với commit SHA cố định để mọi file trong cùng một đợt phát hành được tải từ một revision bất biến. Các URL hiện tại được ghim vào:

`17bbff7542fe406ea2745b522122b30b03f9cd90`

Khi phát hành:
1. Commit đầy đủ các file CSS/JS.
2. Chọn commit SHA chứa toàn bộ tài nguyên.
3. Cập nhật tất cả URL CDN trong `theme.xml` sang cùng SHA.
4. Kiểm tra thứ tự nạp, console, giao diện và luồng nghiệp vụ trên blog thử nghiệm.
5. Chỉ sau khi nghiệm thu mới hợp nhất vào `main`.

## Phạm vi kiểm thử bắt buộc

- Tải dashboard, lọc và tìm kiếm offline/online.
- Mở chi tiết đơn, cập nhật giao hàng và thanh toán.
- Upload chứng từ và ảnh giao nhận.
- Thanh toán nhiều đơn và phân bổ.
- Import/đối soát phiếu nợ.
- Tạo và cập nhật yêu cầu VAT.
- Import Excel theo chunk, retry và khôi phục sau reload.
- Lưu cấu hình GAS, chọn kỳ snapshot và trạng thái mạng.
- Kiểm tra mobile, tablet, desktop và blog không có dữ liệu.

## Giới hạn xác minh hiện tại

Đã kiểm tra cú pháp JavaScript riêng từng file và toàn bộ chuỗi JavaScript ghép lại. Đây chưa phải kiểm thử trình duyệt/Blogger; các luồng thao tác, tương thích XML Blogger và hành vi runtime vẫn cần kiểm thử thực tế.
