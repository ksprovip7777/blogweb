# HƯỚNG DẪN GAS – DÀNH CHO NGƯỜI MỚI BẮT ĐẦU

> Tài liệu này được viết cho cả người không chuyên lập trình. Bạn không cần hiểu hết mã nguồn để biết dự án gồm những phần nào, file nào phụ trách việc gì và cách phối hợp an toàn với người hỗ trợ kỹ thuật.

## 1. Đọc phần này trước – dự án đang ở trạng thái nào?

Dự án đang chuẩn hóa backend Google Apps Script (GAS) của ứng dụng KV Debt & VAT V2.5.

- Mã nguồn gốc đang được giữ tại file `test.gs` ở thư mục gốc repository.
- Bản chia nhỏ được đặt trong thư mục `gas/src/`, gồm 13 file.
- Bản chia nhỏ được tạo để dễ đọc, dễ tìm và dễ bảo trì.
- Đã kiểm tra cú pháp từng file và toàn bộ 13 file khi ghép lại.
- Đã đối chiếu 75/75 hàm với bản gốc; nội dung thân hàm khớp sau khi chuẩn hóa khoảng trắng.
- **Chưa triển khai 13 file này lên Google Apps Script đang sử dụng.**
- **Chưa kiểm thử thực tế với Google Sheets, Google Drive, trigger hoặc dữ liệu đang vận hành.**

Nói đơn giản: chúng ta đã sắp xếp lại bản thiết kế và chia tài liệu thành từng ngăn rõ ràng, nhưng chưa thay bản đang chạy. Không cần vội đưa mã mới lên hệ thống thật.

## 2. Các khái niệm thường gặp – giải thích dễ hiểu

| Từ ngữ | Hiểu đơn giản |
|---|---|
| GAS / Google Apps Script | Nơi chạy chương trình tự động của Google, có thể làm việc với Sheets và Drive. |
| Backend | Phần xử lý phía máy chủ: lưu đơn, tính toán, kiểm tra quyền và trả dữ liệu cho website. |
| Frontend | Phần người dùng nhìn thấy và thao tác trên website Blogger. |
| API | Cách website gửi yêu cầu cho backend, ví dụ yêu cầu xem đơn hoặc ghi nhận thanh toán. |
| Module | Một file phụ trách một nhóm việc cụ thể, giống như một ngăn hồ sơ riêng. |
| Google Sheets | Nơi lưu các bảng dữ liệu của ứng dụng. |
| Google Drive | Nơi lưu tệp, hình ảnh, minh chứng và một số dữ liệu xuất ra. |
| Trigger | Lịch hoặc sự kiện tự động gọi chương trình, ví dụ xử lý hàng đợi định kỳ. |
| Snapshot | Bản chụp dữ liệu tại một thời điểm/kỳ, giúp website đọc nhanh mà không phải tính lại toàn bộ. |
| Deploy / Triển khai | Đưa phiên bản mã đã kiểm tra vào môi trường chạy thực tế. |
| Rollback | Quay về phiên bản trước nếu phiên bản mới gặp lỗi. |

## 3. Mỗi file phụ trách việc gì?

Mở thư mục [gas/src](./src) để xem 13 file. Mỗi file đều có ghi chú tiếng Việt ở ngay đầu file.

| File | Nhiệm vụ dễ hiểu | Khi nào cần quan tâm? |
|---|---|---|
| `00_Config.gs` | Bảng cài đặt: tên sheet, cột dữ liệu, giới hạn và cấu hình. | Khi đổi cấu hình hoặc thêm bảng dữ liệu. |
| `01_Core.gs` | Hộp công cụ dùng chung: chuẩn hóa mã, tiền, ngày tháng. | Khi nhiều chức năng cùng cần một quy tắc xử lý. |
| `02_Security.gs` | Người gác cổng: kiểm tra dữ liệu và điều kiện được phép thao tác. | Khi xem xét quyền truy cập hoặc kiểm tra dữ liệu đầu vào. |
| `03_Database.gs` | Nhân viên lưu trữ: đọc/ghi Sheets, Drive và nhật ký. | Khi thay đổi cách lưu hoặc tìm dữ liệu. |
| `04_ApiGateway.gs` | Quầy tiếp nhận: nhận yêu cầu từ website và chuyển đúng nơi. | Khi website có thêm hoặc thay đổi thao tác. |
| `05_Orders.gs` | Bộ phận đơn hàng và bảng tổng quan. | Khi cải tiến đơn hàng, giao hàng hoặc dashboard. |
| `06_Payments.gs` | Bộ phận thanh toán và phân bổ tiền. | Khi cải tiến ghi nhận hoặc chia khoản thanh toán. |
| `07_Handover.gs` | Bộ phận nhập và đối soát phiếu bàn giao. | Khi thay đổi quy trình bàn giao công nợ. |
| `08_VAT.gs` | Bộ phận hồ sơ và yêu cầu hóa đơn VAT. | Khi thay đổi quy trình VAT/kế toán. |
| `09_Import.gs` | Bộ phận nhập tệp, hàng đợi và tải minh chứng. | Khi cải tiến nhập Excel hoặc xử lý dữ liệu lớn. |
| `10_Snapshots.gs` | Bộ phận tạo và tra cứu bản dữ liệu nhanh theo kỳ. | Khi thay đổi snapshot tuần/tháng/quý. |
| `11_Maintenance.gs` | Bộ phận kiểm tra, sửa dữ liệu cũ và sao lưu. | Khi bảo trì hoặc xử lý sự cố. |
| `12_Application.gs` | Người điều phối khởi động và kết nối các bộ phận. | Khi thay đổi cách khởi tạo hoặc thiết lập hệ thống. |

## 4. Sơ đồ luồng hoạt động dễ hình dung

1. Người dùng thao tác trên website Blogger.
2. Website gửi yêu cầu qua API đến GAS.
3. File `04_ApiGateway.gs` tiếp nhận và chuyển yêu cầu.
4. Phần nghiệp vụ tương ứng xử lý: đơn hàng, thanh toán, VAT, nhập dữ liệu...
5. Khi cần đọc/ghi, phần nghiệp vụ sử dụng `03_Database.gs`.
6. GAS trả kết quả về website để hiển thị.

Ví dụ: khi người dùng ghi nhận thanh toán, website gửi yêu cầu; cổng API chuyển tới phần thanh toán; phần thanh toán kiểm tra dữ liệu và cập nhật bảng thông qua lớp lưu trữ; sau đó kết quả được trả về website.

## 5. Những điều tuyệt đối không tự ý làm

Nếu không có người phụ trách kỹ thuật hướng dẫn, vui lòng không:

- Xóa file `test.gs` gốc.
- Xóa hoặc đổi tên các file trong `gas/src/`.
- Đổi tên các hàm `doGet`, `doPost` hoặc tên thao tác API.
- Đổi tên Google Sheet, tên tab, tên cột hoặc thứ tự dữ liệu.
- Thay đổi cách tính công nợ, tiền đã thanh toán hoặc số còn nợ.
- Tắt kiểm tra quyền, xác thực hoặc cơ chế chống ghi dữ liệu trùng.
- Chạy chức năng sửa chữa, nhập lại dữ liệu hoặc tạo trigger trên hệ thống thật chỉ để thử.
- Dán đồng thời mã trong `test.gs` và 13 file mới vào cùng một dự án GAS. Việc này có thể gây trùng hàm và lỗi chương trình.

**Nếu chỉ muốn đọc mã:** mở file trên GitHub và đọc phần ghi chú tiếng Việt đầu file. Không cần bấm chạy bất kỳ hàm nào.

## 6. Cách xem và tìm đúng file trên GitHub

1. Mở [thư mục gas/src](./src).
2. Chọn file có tên gần với chức năng cần tìm, theo bảng ở mục 3.
3. Đọc phần ghi chú tiếng Việt ở đầu file.
4. Nếu chỉ muốn xem, không cần chỉnh sửa gì.
5. Nếu muốn đề xuất thay đổi, ghi lại: muốn thay đổi chức năng nào, hiện tượng đang gặp, kết quả mong muốn. Gửi thông tin đó cho người phụ trách kỹ thuật.

## 7. Quy trình triển khai – chỉ thực hiện sau khi có bản thử nghiệm

### Vì sao không thể chỉ tải thư mục này lên GAS?

Thư mục `gas/src/` là cách chúng ta sắp xếp mã trên GitHub. Google Apps Script không tự đọc thư mục GitHub này. Muốn đưa mã vào GAS phải có bước đồng bộ phù hợp, ví dụ quy trình clasp hoặc quy trình đóng gói/triển khai riêng.

Ngoài ra, dự án hiện chưa xác nhận có cấu hình clasp hay quy trình đồng bộ nào đang được sử dụng. Vì vậy **không được tự chạy lệnh push hoặc ghi đè dự án GAS đang hoạt động**.

### Các bước an toàn sẽ thực hiện khi chuẩn bị triển khai

1. **Xác định đúng dự án GAS:** tìm dự án đang gắn với ứng dụng, không tạo nhầm hoặc ghi đè.
2. **Sao lưu:** tạo bản sao mã nguồn và bản sao dữ liệu thử nghiệm. Không thử nghiệm trên dữ liệu thật.
3. **Tạo môi trường thử nghiệm riêng:** môi trường này dùng bản sao Sheets/Drive, không ghi vào dữ liệu đang vận hành.
4. **Chọn cách đồng bộ:** người phụ trách kỹ thuật xác nhận clasp hoặc cách đóng gói tương thích với cấu trúc repository.
5. **Đưa đủ 13 file vào môi trường thử nghiệm:** không đưa kèm `test.gs` gốc vào cùng bộ chạy vì các hàm sẽ bị khai báo lặp.
6. **Kiểm tra chức năng:** thử xem dữ liệu, tạo/cập nhật đơn mẫu, thanh toán mẫu, VAT mẫu, nhập tệp nhỏ, snapshot và trigger.
7. **Đối chiếu kết quả:** so sánh dữ liệu trước/sau, kiểm tra không mất dữ liệu và không phát sinh ghi trùng.
8. **Chỉ triển khai thật sau khi nghiệm thu:** phải có người chịu trách nhiệm xác nhận và phương án quay lui.

### Danh sách kiểm tra trước khi cho phép triển khai

- [ ] Đã xác định đúng dự án GAS.
- [ ] Đã sao lưu mã và dữ liệu.
- [ ] Đã có môi trường thử nghiệm riêng.
- [ ] Đã xác nhận quy trình đồng bộ/đóng gói.
- [ ] Không nạp đồng thời `test.gs` và các module mới.
- [ ] Các thao tác API cũ vẫn hoạt động.
- [ ] Đọc/ghi Sheets và Drive đúng.
- [ ] Thanh toán, VAT, bàn giao và nhập dữ liệu đã thử thành công.
- [ ] Trigger không bị tạo trùng.
- [ ] Có phương án rollback và người chịu trách nhiệm.

## 8. Nếu có lỗi thì xử lý thế nào?

1. Dừng thao tác đang gây lỗi; không thử bấm lại liên tục, nhất là thao tác thanh toán và nhập dữ liệu.
2. Ghi lại thời điểm, thao tác vừa thực hiện và thông báo lỗi hiển thị.
3. Không xóa dữ liệu hoặc sửa trực tiếp Google Sheets để che lỗi.
4. Báo người phụ trách kỹ thuật kiểm tra nhật ký và xác định phạm vi ảnh hưởng.
5. Chỉ khôi phục từ bản sao lưu theo quy trình đã xác nhận.

## 9. Tài liệu đi kèm

- [Đặc tả nghiệp vụ tổng thể MN_PPTANSAIGON](./BUSINESS-REQUIREMENTS-MN-PPTANSAIGON.md): phạm vi hệ thống, khách hàng, Sales, website, email khôi phục mật khẩu, kho, giao hàng, công nợ, VAT và lộ trình.

- [Thiết kế đơn nguồn KiotViet và phân bổ cho nhiều khách hàng NPP](./ORDER-SPLITTING-DESIGN.md): mô hình đơn nguồn–đơn bán, phân bổ hàng, hai hệ giá, hai sổ công nợ và lộ trình kiểm thử.



- [Bản đồ module và danh sách hàm](./MODULE-MAP.md): dùng khi cần biết hàm nằm ở đâu.
- [Mã nguồn GAS chia module](./src): 13 file backend.
- [Mã nguồn gốc test.gs](../test.gs): bản đối chiếu/rollback, không xóa.
- [Nhánh làm việc trên GitHub](https://github.com/ksprovip7777/blogweb/tree/feature/blogger-cdn-assets).

- [Data Dictionary Google Sheets → GAS → Supabase](./DATA-DICTIONARY-MN-PPTANSAIGON.md): từ điển dữ liệu, cột, kiểu dữ liệu, khóa, quan hệ và thứ tự triển khai cho MN_PPTANSAIGON.

## 10. Trạng thái nghiệm thu hiện tại

| Hạng mục | Trạng thái |
|---|---|
| Kiểm kê mã nguồn gốc | Hoàn thành |
| Chia thành 13 file | Hoàn thành |
| Đối chiếu 75/75 hàm | Hoàn thành |
| Kiểm tra cú pháp từng file và bundle | Hoàn thành |
| Ghi chú tiếng Việt đầu mỗi file | Đã bổ sung |
| Hướng dẫn cho người mới | Đã bổ sung |
| Xác nhận quy trình clasp/đóng gói | Chưa thực hiện |
| Kiểm thử trên GAS thử nghiệm | Chưa thực hiện |
| Triển khai lên hệ thống thật | Chưa thực hiện |

**Kết luận:** Bản chia module hiện là bộ mã nguồn đã được tổ chức và kiểm tra tĩnh. Chưa được xem là bản thay thế an toàn cho hệ thống đang chạy cho đến khi hoàn tất đồng bộ và kiểm thử thực tế.
