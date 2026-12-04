# THIẾT KẾ NGHIỆP VỤ: ĐƠN NGUỒN KIOTVIET VÀ PHÂN BỔ CHO NHIỀU KHÁCH HÀNG NPP

> Trạng thái: **Đề xuất thiết kế đã thống nhất về nguyên tắc – chưa triển khai mã chạy**.  
> Phạm vi: KV Debt & VAT V2.5, nhánh `feature/blogger-cdn-assets`.  
> An toàn: Không thay đổi `test.gs` gốc, không ghi dữ liệu thật, không đồng bộ ngược sang KiotViet.

## 1. Mục tiêu

Một đơn hàng nhập từ KiotViet có thể là đơn nguồn của NPP. NPP có thể bán hàng từ đơn nguồn đó cho một hoặc nhiều khách hàng. Hệ thống phải:

- Giữ nguyên đơn nguồn KiotViet và dữ liệu gốc để đối chiếu.
- Cho phép tạo nhiều đơn bán nội bộ từ một đơn nguồn.
- Mỗi đơn bán nội bộ thuộc đúng một NPP và một khách hàng thực tế.
- Theo dõi giá KiotViet và giá bán nội bộ song song.
- Theo dõi công nợ công ty–NPP độc lập với công nợ NPP–khách hàng.
- Truy ngược từ đơn bán về đơn nguồn và từ đơn nguồn đến tất cả đơn bán.
- Chống phân bổ vượt số lượng, nhập trùng, ghi đè và mất lịch sử.
- Không gửi dữ liệu khách hàng, giá bán, thanh toán hay công nợ nội bộ ngược sang KiotViet.

## 2. Thuật ngữ và ba cấp nghiệp vụ

| Đối tượng | Ý nghĩa | Quan hệ |
|---|---|---|
| Đơn nguồn KiotViet | Đơn công ty bán/cấp cho NPP, nhập một chiều từ KiotViet | Một đơn nguồn có nhiều dòng hàng |
| Đơn bán NPP | Giao dịch NPP bán lại cho khách hàng thực tế | Một đơn bán thuộc một NPP và một khách hàng |
| Bản ghi phân bổ | Liên kết số lượng của một dòng đơn nguồn với một dòng đơn bán | Một dòng nguồn có thể phân bổ cho nhiều dòng bán |

**Không tạo bản sao đơn nguồn cho từng khách.** Đơn nguồn vẫn tồn tại một lần. Các đơn bán nội bộ là giao dịch riêng, có mã đơn riêng.

## 3. Sơ đồ quan hệ

```text
KiotViet (chỉ đọc/nhập vào)
       |
       v
ĐƠN NGUỒN KV-00125 (NPP A)
       |                         |
       | phân bổ 60 thùng        | phân bổ 40 thùng
       v                         v
ĐƠN BÁN NB-0001              ĐƠN BÁN NB-0002
Khách hàng A                 Khách hàng B
60 thùng                     40 thùng
Giá bán A                    Giá bán B
Công nợ khách A              Công nợ khách B

Sổ công nợ Công ty ↔ NPP A: độc lập
Sổ công nợ NPP A ↔ Khách A/B: độc lập
```

Một đơn bán có thể nhận hàng từ nhiều đơn nguồn nếu nghiệp vụ cho phép. Khi đó từng dòng hàng phải có các bản ghi phân bổ nguồn riêng.

## 4. Phân biệt hai quan hệ công nợ

### 4.1 Công ty – NPP

Ghi nhận nghĩa vụ thanh toán của NPP đối với công ty theo đơn nguồn và chứng từ liên quan. Số tiền KiotViet được lưu thành dữ liệu tham khảo/đối chiếu theo đúng ý nghĩa của file xuất; chỉ nghiệp vụ công nợ nội bộ được xác nhận mới quyết định số dư chính thức.

### 4.2 NPP – khách hàng

Mỗi đơn bán nội bộ có khách hàng thực tế, giá bán riêng, khoản đã thu và số còn phải thu riêng. Không lấy `KhachDaTraKV` để tự động ghi nhận khách hàng của NPP đã thanh toán.

**Cấm cộng gộp hai sổ công nợ.** Báo cáo tổng hợp có thể trình bày cạnh nhau nhưng phải giữ nhãn quan hệ và chủ thể rõ ràng.

## 5. Mô hình dữ liệu đề xuất

Đây là thiết kế logic; tên sheet/cột cuối cùng phải được đối chiếu với toàn bộ mã nguồn, dữ liệu thực tế và quy tắc hiện hữu trước khi migration.

### 5.1 Mở rộng `DonHang_Header`

Giữ các cột hiện tại để tương thích. Đề xuất bổ sung:

| Cột | Mục đích |
|---|---|
| `LoaiDon` | `DON_NGUON_KV` hoặc `DON_BAN_NPP` |
| `DonNguonID` | ID nội bộ của đơn nguồn; đơn bán có thể trỏ về nguồn chính nếu chỉ có một nguồn |
| `NPP_ID` | Mã NPP sở hữu/được ghi nhận cho đơn |
| `KhachHangID` | ID khách hàng nội bộ; chỉ dùng cho đơn bán NPP |
| `NguonTaoDon` | `KIOTVIET_IMPORT`, `NPP_CREATE` hoặc nguồn được phê duyệt |
| `TrangThaiPhanBo` | Trạng thái tổng hợp phân bổ của đơn nguồn |
| `DonViTienTe` | Quy ước tiền tệ nếu hệ thống hỗ trợ nhiều loại tiền trong tương lai |

Đơn nguồn không bắt buộc phải có `KhachHangID` thực tế của khách lẻ. Thông tin khách đại diện KiotViet chỉ là metadata nguồn, không được tự động tạo danh mục khách hàng NPP.

### 5.2 Mở rộng `DonHang_Items`

Giữ `DonGia` cũ trong giai đoạn tương thích, không tự ý đổi nghĩa trên dữ liệu cũ. Đề xuất bổ sung:

| Cột | Mục đích |
|---|---|
| `DonGiaKV` | Đơn giá nguồn KiotViet |
| `ThanhTienKV` | Thành tiền nguồn KiotViet |
| `DonGiaBan` | Đơn giá bán nội bộ trên đơn bán NPP |
| `ThanhTienBan` | Thành tiền nội bộ theo số lượng bán/giao theo quy tắc được chốt |
| `MaHangNoiBo` | Mã hàng nội bộ nếu khác mã hàng KiotViet |
| `NguonGiaBan` | Người dùng, bảng giá NPP hoặc quy tắc giá được phê duyệt |

Không thay đổi giá nguồn khi người dùng sửa giá bán nội bộ. Không tự động ghi đè giá bán đã xác nhận khi nhập lại file KiotViet.

### 5.3 Bảng mới `DonHang_PhanBo`

Mỗi dòng là một liên kết phân bổ giữa dòng hàng nguồn và dòng hàng bán.

| Cột | Mục đích |
|---|---|
| `PhanBoID` | ID duy nhất của bản ghi |
| `DonNguonItemID` | Khóa dòng hàng nguồn |
| `DonBanItemID` | Khóa dòng hàng bán |
| `DonNguonID` | Mã đơn nguồn |
| `DonBanID` | Mã đơn bán |
| `NPP_ID` | NPP thực hiện |
| `SoLuongPhanBo` | Số lượng phân bổ |
| `DonViTinh` | Đơn vị tính tại thời điểm phân bổ |
| `TrangThai` | Trạng thái phân bổ/hoàn trả |
| `CreatedAt`, `CreatedBy` | Dấu vết tạo |
| `UpdatedAt`, `UpdatedBy` | Dấu vết cập nhật |
| `GhiChu` | Lý do/ghi chú |

Dùng ID dòng hàng ổn định, không chỉ dùng tên hàng. Nếu một mã hàng xuất hiện hai dòng trong cùng đơn, mỗi dòng phải có khóa riêng.

### 5.4 Danh mục khách hàng NPP

Bổ sung hoặc chuẩn hóa danh mục khách hàng nội bộ theo các nguyên tắc:

- Mỗi khách hàng có ID nội bộ bất biến.
- Mỗi bản ghi có `NPP_ID` sở hữu.
- Không dùng tên/số điện thoại làm khóa duy nhất.
- Không nhập hàng loạt khách hàng từ file danh sách KiotViet.
- Khách hàng đại diện KiotViet không được đồng nhất với khách hàng thật của NPP.
- Quy tắc một khách thuộc một hay nhiều NPP cần được chốt riêng; mặc định thiết kế an toàn là mỗi hồ sơ khách hàng thuộc một NPP, có thể tạo hồ sơ liên kết riêng nếu phát sinh dùng chung.

### 5.5 Tách sổ thanh toán

Không dùng một trường `MaDonHang` chung để nhập nhằng quan hệ thu/chi. Khi triển khai cần bổ sung phân loại chủ thể công nợ, ví dụ:

- `CONG_TY_NPP`: công nợ công ty với NPP.
- `NPP_KHACH_HANG`: công nợ NPP với khách hàng.

Mỗi chứng từ thanh toán phải xác định rõ bên trả, bên nhận, loại quan hệ và đơn/sổ được phân bổ. Cần rà soát `ChungTu_ThanhToan` và `PhanBo_ThanhToan` trước khi quyết định tách sheet hay mở rộng cột; không được tái sử dụng dữ liệu thanh toán cũ theo suy đoán.

## 6. Quy tắc số lượng và phân bổ

Với từng dòng hàng nguồn:

`SoLuongConCoThePhanBo = SoLuongNguon - TongSoLuongPhanBoHieuLuc`

Điều kiện bắt buộc:

1. Tổng phân bổ hiệu lực không vượt số lượng nguồn được phép phân bổ.
2. Có thể phân bổ một phần; phần còn lại tiếp tục hiển thị là chưa phân bổ.
3. Một dòng nguồn được chia cho nhiều đơn bán.
4. Một dòng bán có thể được hợp thành từ nhiều nguồn nếu cùng mã hàng/đơn vị tương thích và vẫn giữ từng liên kết nguồn.
5. Không tự động dùng số lượng đặt làm số lượng thực nhận nếu quy trình giao/nhận chưa xác nhận.
6. Không xóa bản ghi phân bổ đã xác nhận; điều chỉnh bằng giao dịch đảo/hoàn trả có nhật ký.
7. Trả hàng phải chỉ rõ trả về nguồn nào và điều chỉnh số lượng/công nợ theo nghiệp vụ được duyệt.
8. Cấm phân bổ vượt, âm số lượng hoặc trộn đơn vị tính không quy đổi được.

Cần chốt rõ “số lượng có thể phân bổ” căn cứ theo số lượng đặt, số lượng công ty giao hay số lượng NPP xác nhận nhận. Đề xuất mặc định là **số lượng NPP đã xác nhận nhận**, không phải chỉ số lượng đặt trên KiotViet.

## 7. Quy tắc giá

Giữ song song hai hệ giá:

- `DonGiaKV`, `ThanhTienKV`: dữ liệu gốc nhập từ KiotViet, chỉ cập nhật theo chính sách đồng bộ nguồn và có lịch sử thay đổi.
- `DonGiaBan`, `ThanhTienBan`: giá bán nội bộ trên từng đơn bán NPP, do NPP/người có quyền nhập hoặc chọn bảng giá.
- Chênh lệch đơn giá = giá bán nội bộ trừ giá KiotViet.
- Chênh lệch thành tiền được tính trên cùng cơ sở số lượng và quy tắc chiết khấu/thuế đã thống nhất; không so sánh hai tổng tiền khác phạm vi mà không ghi rõ.

Giá bán cần được lưu tại dòng đơn bán để lịch sử đơn không thay đổi khi bảng giá NPP được cập nhật sau này. Giá bán đã xác nhận không bị nhập KiotViet ghi đè.

## 8. Quy tắc nhập KiotViet một chiều

### 8.1. Xác định NPP sở hữu đơn nguồn

Đã được người dùng xác nhận: giá trị `MN_PPTANSAIGON` trong cột `Chi nhánh xử lý` là **mã NPP sở hữu đơn hàng**, đồng thời là chủ thể chịu trách nhiệm quản lý và đối soát công nợ với công ty. Trong dữ liệu mẫu, `Chi nhánh tạo` cũng mang giá trị này; tuy nhiên, khóa định danh NPP được chốt theo `Chi nhánh xử lý` vì đây là trường đã được xác nhận.

Quy tắc triển khai:
- Chuẩn hóa `Chi nhánh xử lý` thành `NPP_ID` của đơn nguồn; lưu nguyên giá trị nguồn để đối chiếu.
- Không suy ra NPP từ tên khách hàng, mã khách hàng, số điện thoại hoặc người nhận đặt.
- Nếu thiếu mã chi nhánh xử lý, mã không ánh xạ được hoặc ánh xạ mơ hồ, đưa đơn vào trạng thái chờ đối soát; không tự gán NPP mặc định.
- Mã NPP xác định chủ thể công nợ **Công ty ↔ NPP**. Nó không biến khách hàng đại diện trên KiotViet thành khách hàng nội bộ của NPP.
- Việc nhập vẫn chỉ một chiều từ KiotViet vào hệ thống; tuyệt đối không ghi ngược thay đổi sang KiotViet.

1. Nhập file vào vùng tiếp nhận/tạm.
2. Lưu batch ID, tên file, thời điểm, người nhập, fingerprint file và số dòng.
3. Chuẩn hóa mã đơn, mã hàng, số lượng, giá, tổng tiền và trạng thái.
4. Upsert đơn nguồn theo khóa KiotViet ổn định; không dùng tên khách hàng để ghép.
5. Ghi dữ liệu gốc và lịch sử thay đổi nguồn.
6. Nếu đơn nguồn đã có phân bổ hoặc đã có nghiệp vụ tài chính, thay đổi từ KiotViet phải tạo cảnh báo đối chiếu, không âm thầm ghi đè.
7. Chống nhập lại cùng file và cùng đơn; xử lý retry phải idempotent.
8. Không tạo/sửa khách hàng NPP, giá bán nội bộ, thanh toán NPP–khách hàng hoặc công nợ nội bộ từ file KiotViet.
9. Không có API/trigger/luồng gửi dữ liệu ngược sang KiotViet trong phạm vi này.

## 9. Trạng thái hiển thị đề xuất

Đơn nguồn:

- `CHUA_PHAN_BO`
- `PHAN_BO_MOT_PHAN`
- `DA_PHAN_BO_HET`
- `CAN_DOI_SOAT`
- `NGUON_BI_THAY_DOI`
- `NGUON_BI_HUY_CAN_XU_LY`

Đơn bán nội bộ:

- `NHAP`
- `CHO_XAC_NHAN`
- `DA_XAC_NHAN`
- `DANG_GIAO`
- `GIAO_MOT_PHAN`
- `DA_GIAO`
- `HOAN_MOT_PHAN`
- `DA_HUY`

Tên trạng thái cuối cùng phải ánh xạ tương thích với trạng thái hiện hữu trước khi triển khai.

## 10. Giao diện người dùng đề xuất

### Màn hình đơn nguồn

Hiển thị mã đơn KV, NPP, ngày, trạng thái nguồn, tổng số lượng, số lượng đã nhận, đã phân bổ và còn khả dụng. Bên dưới là từng dòng hàng, giá KV và danh sách các đơn bán liên kết.

### Thao tác “Tạo đơn bán từ nguồn”

- Chọn khách hàng thuộc NPP đang đăng nhập.
- Chọn mặt hàng và số lượng khả dụng.
- Nhập/chọn giá bán nội bộ.
- Hiển thị giá KV, giá bán, chênh lệch.
- Xem trước tổng tiền và cảnh báo số lượng.
- Xác nhận tạo đơn bán và bản ghi phân bổ trong cùng một thao tác nguyên tử/được khóa.

### Màn hình đơn bán

Hiển thị khách hàng, NPP, giá bán, thanh toán và công nợ khách hàng. Có liên kết “Xem đơn nguồn” để truy vết. Không hiển thị công nợ công ty–NPP như thể đó là công nợ của khách.

### Báo cáo

Báo cáo theo NPP, đơn nguồn, khách hàng, sản phẩm và kỳ: số lượng nguồn, đã nhận, đã phân bổ, còn lại, doanh thu bán nội bộ, chênh lệch giá, công nợ công ty–NPP và công nợ NPP–khách hàng ở hai khu vực riêng.

## 11. Những phần mã hiện tại cần rà soát trước khi code

| File hiện tại | Tác động cần kiểm tra |
|---|---|
| `00_Config.gs` | Schema/header mới, tên sheet mới, hằng số trạng thái |
| `03_Database.gs` | Tạo/đọc/ghi bảng mới, khóa và cập nhật nguyên tử |
| `04_ApiGateway.gs` | Action API tạo đơn bán, xem phân bổ, hoàn trả |
| `05_Orders.gs` | Tách đơn nguồn và đơn bán, giao hàng, tổng hợp |
| `06_Payments.gs` | Phân biệt hai sổ công nợ và thanh toán |
| `09_Import.gs` | Chỉ nhập đơn nguồn, bảo toàn giá KV, không ghi đè dữ liệu nội bộ |
| Frontend JS | Màn hình nguồn, tạo đơn bán, khách hàng và giá nội bộ |
| Frontend CSS/theme | Hiển thị trạng thái, bảng phân bổ, liên kết cha-con |

Không nên viết tính năng phân bổ trực tiếp vào hàm import hiện tại. Import chỉ tạo/cập nhật đơn nguồn. Tạo đơn bán và phân bổ phải là nghiệp vụ riêng.

## 12. Rủi ro đã nhận diện trong mã nguồn tách module hiện tại

Hàm `importKiotVietOrders_` hiện đang gán khi tạo đơn mới:

- `TongTienThucTe = TongTienKV`
- `TienKhachDaTra = KhachDaTraKV)
- `TienConThieu = TongTienKV - KhachDaTraKV`
- Giá dòng hàng nhập vào cột `DonGia`.

Với nguyên tắc mới, đây là các điểm phải thay đổi trong giai đoạn triển khai: dữ liệu KV giữ nguyên ở trường nguồn; không tự khởi tạo công nợ NPP–khách hàng từ thanh toán KV; giá bán nội bộ phải thuộc đơn bán NPP. Tuy nhiên, không được sửa nóng các trường này trước khi rà soát toàn bộ luồng dashboard, giao hàng, VAT, bàn giao và thanh toán đang đọc chúng.

## 13. Lộ trình triển khai an toàn

### Giai đoạn A – khảo sát và chốt quy tắc
- Kiểm kê toàn bộ nơi đọc/ghi các cột giá, tiền, khách hàng, mã đơn.
- Đọc hai file Excel KiotViet thực tế để lập bản đồ cột.
- Chốt chủ thể của đơn nguồn: công ty hay NPP; cách xác nhận NPP nhận hàng.
- Chốt trả hàng, hủy đơn, đổi hàng, chiết khấu, thuế và đơn vị tính.
- Chốt quyền xem/sửa theo NPP.

### Giai đoạn B – migration tương thích
- Sao lưu và tạo sheet mới trên môi trường thử nghiệm.
- Thêm cột mới theo kiểu additive; không xóa/đổi tên cột cũ.
- Gán loại đơn cho dữ liệu cũ bằng quy tắc được xác nhận, không suy đoán.
- Tạo kiểm tra đối chiếu trước/sau migration và phương án rollback.

### Giai đoạn C – backend
- Viết dịch vụ tạo đơn bán từ nguồn.
- Viết dịch vụ phân bổ/đảo phân bổ/hoàn trả có khóa và chống trùng.
- Tách sổ thanh toán theo quan hệ công nợ.
- Điều chỉnh import để chỉ cập nhật trường nguồn KV.
- Thêm audit log và kiểm tra quyền NPP.

### Giai đoạn D – frontend và báo cáo
- Màn hình đơn nguồn và danh sách đơn con.
- Màn hình tạo đơn bán từ nguồn.
- Màn hình giá KV/giá bán/chênh lệch.
- Báo cáo hai cấp công nợ riêng biệt.

### Giai đoạn E – nghiệm thu
- Kiểm thử trên bản sao Sheets/Drive và GAS staging.
- So sánh số dư, tổng tiền, số lượng và lịch sử trước/sau.
- Chỉ triển khai production sau khi người dùng duyệt kết quả.

## 14. Bộ ca kiểm thử bắt buộc

1. Một đơn nguồn 100 thùng chia 60/40 cho hai khách; tổng phân bổ bằng 100.
2. Chia 30/20, còn 50 chưa phân bổ; tiếp tục phân bổ sau.
3. Thử phân bổ 101/100; hệ thống từ chối và không ghi dở dang.
4. Một dòng nguồn chia cho nhiều khách; truy vết đủ từng dòng.
5. Một đơn bán lấy hàng từ hai đơn nguồn; truy vết được cả hai.
6. Hai khách có giá bán khác nhau; giá KV không đổi.
7. Nhập lại cùng file; không tạo đơn, dòng hàng hoặc thanh toán trùng.
8. File KV thay đổi giá/số lượng sau khi đã phân bổ; tạo cảnh báo, không ghi đè đơn bán.
9. Khách A thanh toán; công nợ khách B và công nợ công ty–NPP không thay đổi.
10. NPP thanh toán cho công ty; công nợ khách A/B không thay đổi.
11. Hoàn trả một phần; số lượng khả dụng và công nợ được điều chỉnh đúng, có lịch sử.
12. Hủy đơn nguồn đã phân bổ; chặn hủy tự động và yêu cầu xử lý các đơn con.
13. Người dùng NPP A cố truy cập khách/đơn của NPP B; bị từ chối ở backend.
14. Hai thao tác phân bổ đồng thời; không thể vượt số lượng nguồn.
15. Lỗi giữa chừng; giao dịch không để lại phân bổ một nửa hoặc có cơ chế phục hồi đối soát.

## 15. Điều kiện nghiệm thu

- Đơn nguồn KV được lưu một lần, nhập một chiều.
- Một đơn nguồn liên kết được nhiều đơn bán.
- Mọi đơn bán có NPP và khách hàng nội bộ hợp lệ.
- Tổng phân bổ không vượt lượng khả dụng.
- Giá KV và giá bán nội bộ độc lập.
- Công nợ công ty–NPP và NPP–khách hàng tách biệt.
- Nhập lại không nhân đôi dữ liệu.
- Không mất dấu lịch sử khi đổi giá, sửa nguồn, hoàn trả hoặc hủy.
- Phân quyền NPP được kiểm tra ở backend.
- Không có bất kỳ luồng đồng bộ ngược sang KiotViet.
- Frontend và backend cùng vượt qua bộ kiểm thử staging.
- Có backup, rollback và biên bản nghiệm thu.

---

**Kết luận:** Đây là bản thiết kế nghiệp vụ và kỹ thuật làm chuẩn cho bước phát triển tiếp theo. Nó chưa phải tính năng đã chạy. Không triển khai hoặc thay đổi dữ liệu thật cho đến khi hoàn tất khảo sát file Excel, mapping dữ liệu cũ và kiểm thử staging.
