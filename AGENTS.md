# AGENTS.md — Hướng dẫn Cho Mọi AI Agent & Kỹ sư Tiếp quản Dự án MN_PPTANSAIGON

> **ĐỌC ĐẦU TIÊN:** Trước khi phân tích, sửa mã nguồn hoặc đề xuất thay đổi, hãy đọc [PROJECT-BRAIN.md](./PROJECT-BRAIN.md) để nắm đầy đủ kiến trúc, ranh giới bất khả xâm phạm và sổ bài học thực chiến (tránh lặp lại các lỗi GAS/CORS/SHA-256/PBKDF2/Blogger đã từng gặp).

## 1. Quy tắc Bắt buộc (Hard Constraints)

1. **KHÔNG ĐỤNG Backend 1 (`gas/src/`) và `test.gs`:** Tuyệt đối đóng băng (read-only). Không sửa, không xóa, không gộp vào `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs`.
2. **KHÔNG LÀM HỎNG Legacy KV Debt (`theme.xml`, `assets/kv-debt/`):** Giữ nguyên khả năng vận hành độc lập.
3. **KHÔNG MERGE `main`, KHÔNG FORCE-PUSH, KHÔNG COMMIT SECRETS:** Chỉ làm việc trên nhánh `feature/blogger-cdn-assets`; không lưu mật khẩu, token, bootstrap secret hay URL `/exec` thật vào mã nguồn.
4. **Mọi thay đổi Backend 2 phải sửa ở `gas/db/` (hoặc `gas/MN_PPTANSAIGON_TEST_RUNNERS.gs`):** Không sửa tay trực tiếp `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs` — luôn sinh lại qua `npm run build:bundle`.
5. **Đồng bộ `api.js` và `assets/js/api.js`:** Hai tệp này phải giống hệt nhau từng byte (được kiểm tra tự động bởi `scripts/validate_backend2_contract.py`).
6. **Ghim commit SHA 40 ký tự trong `theme-customer.xml` & `theme-internal.xml`:** Mỗi khi `api.js`, `assets/mn-platform/mn-portal.js` hoặc `assets/mn-platform/mn-portal.css` thay đổi, phải commit mã nguồn trước rồi ghim chính xác commit SHA đó vào cả 2 tệp theme Blogger.

## 2. Những Bẫy Thực Tế Cần Tránh (Chi tiết tại `PROJECT-BRAIN.md`)

- **GAS 6-minute timeout:** Không ghi từng dòng lẻ trong vòng lặp lớn bằng `MN_DB.insert()`; dùng ghi lô `setValues()` và cơ chế dừng an toàn theo mốc thời gian cho tác vụ hàng loạt.
- **GAS V8 ↔ Java bridge overhead:** Không lặp hàng nghìn lần `Utilities.computeHmacSha256Signature` (gây chậm 15–20 giây); giữ nguyên cài đặt Pure-JS V8 PBKDF2-HMAC-SHA256 trong `16_AuthenticationService.gs`.
- **GAS Run dropdown:** Hàm có đuôi `_` bị ẩn khỏi dropdown Run; chỉ expose hàm public an toàn qua `gas/MN_PPTANSAIGON_TEST_RUNNERS.gs` và giữ `mnAuthBootstrapFirstAdmin_` ở dạng private.
- **Windows CRLF vs Linux CI LF:** Luôn giữ chuẩn hóa `\r\n → \n` khi tính SHA-256 trong `scripts/build_gas_bundle.py` và `scripts/validate_backend2_contract.py`.
- **Cloudflare Worker CORS:** Luôn giữ fail-closed (không mở wildcard `*`), chuẩn hóa `ALLOWED_ORIGINS` và giữ thông điệp chẩn đoán `receivedOrigin` / `configuredOriginCount`.

## 3. Kiểm chứng Bắt buộc & Cập nhật Brain

Trước khi commit và bàn giao:
1. Chạy `npm run check` và đảm bảo thoát mã `0` (0 lỗi hợp đồng, 0 hàm trùng, 100% test đạt).
2. Viết commit message rõ ràng bằng **tiếng Việt**.
3. Cập nhật [PROJECT-BRAIN.md](./PROJECT-BRAIN.md) nếu phát hiện bài học thực chiến mới hoặc thay đổi kiến trúc/vận hành.
