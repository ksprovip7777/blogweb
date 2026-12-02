# GAS Backend Architecture

## Mục tiêu

Chuẩn hóa backend KV Debt & VAT V2.5 theo hướng module hóa, dễ bảo trì và nâng cấp từng nghiệp vụ, đồng thời giữ nguyên hành vi của phiên bản đang chạy.

## Trạng thái hiện tại

- Baseline: `test.gs` tại nhánh `feature/blogger-cdn-assets`.
- SHA blob baseline: `4b6acfdce866c5d2517a37c723d27e55af484760`.
- Kích thước: 2.762 dòng, 75 hàm function declaration.
- Cấu hình toàn cục: `CONFIG`, `SCHEMAS`; cache toàn cục: `__KV_SHEET_CACHE`, `__KV_HEADER_CACHE`, `__KV_FOLDER_CACHE`; cấu hình snapshot: `KV_SNAPSHOT`.
- Chưa thay đổi logic backend, API, schema Sheets, Drive hoặc cơ chế xác thực trong giai đoạn kiểm kê.
- `test.gs` tiếp tục là baseline nguyên bản; chưa xóa hoặc ghi đè.

## Nguyên tắc kiến trúc

1. **Behavior-first**: trước tiên giữ nguyên hành vi; tối ưu/refactor nghiệp vụ là các thay đổi riêng có kiểm thử.
2. **API compatibility**: giữ nguyên `doGet`, `doPost`, tên action, payload, response và endpoint GAS.
3. **Data compatibility**: không tự ý đổi tên sheet, cột, schema, định dạng ngày/tiền, ID hoặc dữ liệu hiện có.
4. **Security compatibility**: không thay đổi auth/permission trong đợt tách file; `AUTH_MODE: LEGACY_COMPAT` cần một đợt audit riêng.
5. **Explicit dependencies**: mỗi module có trách nhiệm và hợp đồng rõ ràng; tránh phụ thuộc ngầm vào thứ tự file.
6. **Rollback**: giữ baseline và mỗi giai đoạn có commit riêng.
7. **Small changes**: tách module trước, thay đổi logic sau; không kết hợp hai loại thay đổi trong cùng một commit.

## Cấu trúc đích đề xuất

Các file nguồn GAS nên nằm trong một thư mục nguồn riêng, không trộn với frontend:

```text
gas/
  README.md
  MODULE-MAP.md
  src/
    00_Config.gs
    01_Core.gs
    02_Security.gs
    03_Database.gs
    04_ApiGateway.gs
    05_Orders.gs
    06_Payments.gs
    07_Handover.gs
    08_VAT.gs
    09_Import.gs
    10_Snapshots.gs
    11_Maintenance.gs
    12_Application.gs
  tests/
    ...
```

Đây là **cấu trúc nguồn dự kiến**, chưa phải cấu hình triển khai. Trước khi tạo/cấu hình clasp hoặc đồng bộ với Apps Script cần xác nhận cách triển khai đang dùng và đảm bảo chỉ thư mục nguồn được push, không đẩy đồng thời baseline `test.gs` gây trùng hàm.

## Phân lớp và trách nhiệm

| Module | Trách nhiệm |
|---|---|
| 00 Config | CONFIG, SCHEMAS, snapshot settings, feature flags |
| 01 Core | chuẩn hóa ID, tiền, ngày giờ, chuỗi, lỗi, response helpers |
| 02 Security | xác thực, phân quyền, kiểm tra quyền/action; giữ nguyên hành vi hiện tại |
| 03 Database | Sheets repositories, schema access, batch read/write, cache, idempotency, audit persistence |
| 04 API Gateway | doGet/doPost, parse request, validate, dispatch, JSON/JSONP response |
| 05 Orders | đọc chi tiết đơn, dashboard/read model, cập nhật giao hàng và thông tin đơn |
| 06 Payments | thanh toán đơn, phân bổ thanh toán nhiều đơn, tính số đã thanh toán |
| 07 Handover | nhập phiếu bàn giao và đối soát phiếu nợ |
| 08 VAT | hồ sơ pháp nhân, yêu cầu VAT, kế toán xử lý, đánh dấu cần đối soát |
| 09 Import | nhập KiotViet, upload bằng chứng, idempotent upload, queue/chunk/retry/trigger |
| 10 Snapshots | tạo/đọc snapshot JSON, manifest, phân kỳ, prune và refresh |
| 11 Maintenance | health check, repair legacy data, backup, tác vụ bảo trì |
| 12 Application | setup, orchestration, trigger registration và wiring tương thích |

## Quy tắc kỹ thuật GAS

- GAS project dùng chung global execution environment; các file `.gs` không phải ES modules.
- Không dùng `import/export` hay giả định thứ tự file trong editor quyết định thứ tự thực thi.
- Tránh thêm `const`/`let` cấp cao nhất trùng tên giữa các file.
- Trong giai đoạn tách file đầu tiên, ưu tiên giữ tên hàm hiện có để không phá dispatcher và trigger; chưa đổi toàn bộ sang namespace.
- Các hàm private có hậu tố `_` được giữ tên trong giai đoạn tương thích.
- Sau khi chia file, kiểm tra toàn bộ identifier toàn cục, function trùng tên, cú pháp và danh sách entry points.
- Chỉ chuyển sang namespace/service object trong một giai đoạn refactor riêng, có adapter giữ API cũ.

## Kế hoạch triển khai

### Phase A — Inventory (hoàn thành)
- Đã kiểm kê 2.762 dòng và 75 function declarations.
- Đã lập bản đồ module và global declarations trong `MODULE-MAP.md`.

### Phase B — Mechanical split (đã tạo source modules; chờ nghiệm thu đầy đủ)
- Đã tạo 13 file nguồn trong `gas/src/`.
- Đã phân bổ đủ 75/75 hàm; không có hàm thiếu, thừa hoặc trùng tên giữa các module.
- Đã gom toàn bộ global declarations vào `00_Config.gs`; không có khai báo global trùng tên.
- Cú pháp từng file và bundle ghép 13 file đều parse thành công bằng JavaScript parser.
- `test.gs` vẫn nguyên vẹn làm baseline.
- Chưa đồng bộ lên Apps Script, chưa chạy runtime test trên GAS và chưa xác nhận quy trình clasp/deploy.
- Lập bản đồ hàm, biến toàn cục, vùng nghiệp vụ và điểm vào.
- Chốt ranh giới module, phụ thuộc và rủi ro.
- Không thay đổi code runtime.

### Phase B — Mechanical split (hoàn tất phần tách nguồn; còn bước kiểm chứng nội dung)
- Tách code theo ranh giới đã kiểm tra, giữ nguyên tên hàm và entry points.
- Kiểm tra danh sách hàm: 75/75, không thiếu hoặc trùng.
- Kiểm tra cú pháp từng file và bundle: đạt.
- Đã đối chiếu thân cả 75/75 hàm với baseline; nội dung khớp hoàn toàn sau khi chuẩn hóa whitespace.
- Không chỉnh thuật toán hoặc format dữ liệu.

### Phase C — Compatibility & tests
- Kiểm tra syntax từng file và toàn bộ source bundle.
- Kiểm tra action API GET/POST, trigger, import queue, retry, idempotency, snapshots, Sheets/Drive.
- Chạy test trên Apps Script deployment thử nghiệm và bản sao dữ liệu, không dùng dữ liệu production cho thử nghiệm phá hủy.

### Phase D — Incremental modernization
- Tách repository/data access và service contracts rõ hơn.
- Thêm kiểm thử tự động, logging có cấu trúc và quan sát lỗi.
- Audit bảo mật riêng; không coi việc chia file là đã giải quyết vấn đề bảo mật.
- Tối ưu hiệu năng chỉ sau khi có baseline đo lường.

## Điều kiện nghiệm thu trước khi triển khai

- Không mất hoặc đổi tên bất kỳ action API nào.
- Không thay đổi cấu trúc Sheets/Drive hoặc dữ liệu.
- Không thay đổi auth behavior ngoài một thay đổi được duyệt riêng.
- Tất cả 75 hàm baseline được bảo toàn hoặc có mapping tương đương được phê duyệt.
- Không có identifier toàn cục trùng lặp ngoài các alias có chủ đích.
- Trigger và web app entry points hoạt động trong deployment thử nghiệm.
- Có hướng dẫn rollback rõ ràng về baseline.
