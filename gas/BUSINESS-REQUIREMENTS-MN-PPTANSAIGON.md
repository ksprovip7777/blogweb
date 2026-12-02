# ĐẶC TẢ NGHIỆP VỤ TỔNG THỂ
## Hệ thống quản lý kinh doanh và bán hàng MN_PPTANSAIGON

> **Phiên bản:** 2.0  
> **Trạng thái:** Đã cập nhật theo các quyết định nghiệp vụ người dùng duyệt ngày 02/12/2026; làm căn cứ thiết kế chi tiết, chưa phải xác nhận triển khai production.  
> **Phạm vi:** Duy nhất NPP MN_PPTANSAIGON trên nền Blogger + Google Apps Script (GAS).  
> **Nguyên tắc an toàn:** KiotViet chỉ đồng bộ một chiều vào hệ thống. Không sửa GAS production, Google Sheets thật, không merge `main`, không triển khai production khi chưa được duyệt riêng.

---

## 0. Quy ước đọc tài liệu

- **ĐÃ CHỐT:** Quyết định nghiệp vụ đã được người dùng xác nhận.
- **ĐÃ XÁC NHẬN HIỆN TRẠNG:** Thông tin hoạt động thực tế do người dùng cung cấp.
- **ADMIN CẤU HÌNH:** Có chức năng cấu hình nhưng chưa ấn định giá trị cụ thể.
- **CHỜ CẤU HÌNH/KHẢO SÁT:** Cần dữ liệu đầu vào trước khi vận hành; không tự suy đoán.
- Tài liệu mô tả hành vi mong muốn. Nội dung chưa được code, runtime test hay nghiệm thu kỹ thuật không được xem là đã hoạt động.

## 1. Mục tiêu, phạm vi và nguyên tắc vận hành

Xây dựng hệ thống quản trị độc lập cho duy nhất NPP `MN_PPTANSAIGON`, bao gồm khách hàng thật, Sales phụ trách, sản phẩm, giá bán nội bộ, đơn bán, kho, giao hàng, thu tiền, công nợ khách hàng, hóa đơn VAT, điểm thưởng và website thương mại điện tử.

KiotViet là nguồn tiếp nhận đơn đặt hàng NPP gửi công ty theo chiều **KiotViet → hệ thống nội bộ**. Hệ thống nội bộ quản lý hoạt động bán lại cho khách thực tế và không phụ thuộc danh sách khách hàng/giá bán/công nợ đại diện trên KiotViet.

### 1.1. Trong phạm vi

- Người dùng, nhân sự, vai trò, quyền chi tiết, nhật ký thao tác.
- CRM khách hàng, nhóm khách, Sales owner và lịch sử phân công.
- Danh mục hàng hóa, SKU/mã vạch, quy cách, trọng lượng, bảng giá.
- Website bán hàng đồ thủy tinh gia dụng.
- Đơn website, đơn do Sales tạo, đơn trực tiếp NPP và đơn nguồn KiotViet.
- Giữ chỗ, hàng chờ về, hàng thực nhận, phân bổ, xuất kho, đổi trả.
- Điều phối xe, giao hàng, chứng từ giao nhận, thu hộ.
- Thu tiền, công nợ khách hàng, công nợ NPP với công ty và đối soát.
- VAT, yêu cầu hóa đơn, điểm thưởng, hạng khách hàng và đổi thưởng.
- Báo cáo vận hành, doanh số, KPI, kho, giao hàng, công nợ.

### 1.2. Ngoài phạm vi mặc định

- Không quản lý hoặc phân phối hàng cho NPP khác.
- Không biến khách/đại diện trong dữ liệu KiotViet thành khách hàng thật trong CRM.
- Không gửi ngược đơn, khách, giá, thanh toán hoặc công nợ nội bộ lên KiotViet.
- Không tự động xác nhận chấm công, tiền lương hoặc quyền lợi công ty.
- Không tự phát hành hóa đơn nếu chưa có nhà cung cấp hóa đơn điện tử, thông tin pháp lý và phê duyệt kế toán phù hợp.
- Không tự tạo dữ liệu giao dịch giả để đạt KPI.

## 2. Tổ chức, nhân sự và nhóm khách hàng

### 2.1. Nhân sự hiện tại

| Vai trò | Số lượng hiện tại | Phạm vi công việc |
|---|---:|---|
| Chủ NPP / Admin | 1 | Quản trị, cấu hình, duyệt, phân quyền, báo cáo |
| Sales | 2 | Tìm/chăm sóc khách, tạo đơn, theo dõi và thu hồi công nợ |
| Thủ kho / Điều phối | 1 | Nhận hàng, kiểm kho, soạn hàng, xuất hàng, điều phối xe |
| Tài xế | 2 | Giao hàng, cập nhật kết quả, chứng từ và thu hộ |
| Kế toán VAT | 1 | Tiếp nhận yêu cầu, kiểm tra và phát hành hóa đơn |

Số lượng người dùng và vai trò phải cấu hình mở rộng được; không hard-code số lượng nhân sự vào nghiệp vụ.

### 2.2. Nhóm khách hàng

Các nhóm gồm: đại lý, bán sỉ, bán lẻ, cộng tác viên, HORECA, thành viên chưa phân loại và khách website mới. Đây là **nhóm khách hàng**, không phải các NPP.

### 2.3. Sở hữu khách hàng bởi Sales

- Mỗi khách hàng có một mã ID nội bộ ổn định và một Sales phụ trách chính, hoặc trạng thái chưa phân công.
- Đơn của khách thuộc Sales A mặc định ghi nhận cho Sales A; tương tự Sales B.
- Khách mới từ website chưa có Sales thuộc kênh NPP trực tiếp/hàng chờ Admin.
- Admin/NPP quyết định phân công Sales cho khách chưa có người phụ trách.
- Đổi Sales owner phải có quyền, lý do, người thực hiện, thời điểm và lịch sử trước/sau.
- Không chuyển khách hoặc đơn thực tế của Sales này sang Sales khác để thao túng KPI.
- Mỗi đơn lưu riêng: người tạo, kênh tạo, customer owner tại thời điểm tạo, Sales owner được ghi nhận và lịch sử điều chỉnh.

## 3. Tài khoản, đăng nhập, email và bảo mật khách hàng

### 3.1. Đăng ký và đăng nhập — ĐÃ CHỐT

- Đăng ký bằng số điện thoại và mật khẩu; khách nhập mật khẩu hai lần để xác nhận.
- Email **không bắt buộc** khi đăng ký.
- Sau đăng ký/đăng nhập, khách có thể bổ sung email trong hồ sơ.
- Khuyến khích khách xác minh email để có kênh khôi phục mật khẩu.
- OTP điện thoại được khuyến nghị khi đăng ký lần đầu và khi đổi số điện thoại.
- Số điện thoại là thông tin đăng nhập chính ở phiên bản đầu; email không thay thế số điện thoại đăng nhập.
- Mỗi khách có ID nội bộ bất biến; số điện thoại không phải khóa duy nhất. Khi trùng số phải xác minh/liên kết có kiểm soát, không tự gộp theo tên.

### 3.2. Khôi phục mật khẩu

- Khách yêu cầu đặt lại qua email đã xác minh; nếu chưa có email xác minh thì sử dụng OTP điện thoại hoặc quy trình hỗ trợ xác minh danh tính.
- Mã/liên kết đặt lại phải có thời hạn, dùng một lần, giới hạn số lần yêu cầu và gửi lại.
- Không có chức năng xem, truy xuất hoặc gửi mật khẩu cũ. Hệ thống chỉ cho phép đặt mật khẩu mới.
- Không tiết lộ công khai tài khoản/số điện thoại/email có tồn tại hay không.
- Có thể kết thúc các phiên cũ sau khi đổi mật khẩu; gửi thông báo bảo mật qua kênh đã xác minh.
- Mật khẩu phải được băm bằng phương pháp an toàn; không lưu dạng rõ.

### 3.3. Email hệ thống

Có thể gửi xác nhận đơn, cập nhật trạng thái, yêu cầu VAT, hóa đơn, khôi phục mật khẩu và thông báo bảo mật. Không gửi mật khẩu hoặc dữ liệu nhạy cảm không cần thiết qua email.

## 4. Website thương mại điện tử

Website có trải nghiệm mua sắm hiện đại tương tự sàn thương mại điện tử nhưng sử dụng thương hiệu, nội dung, thiết kế và hình ảnh riêng; không sao chép tài sản thương hiệu độc quyền của nền tảng khác.

### 4.1. Danh mục sản phẩm

- Ly/cốc uống nước; ly cà phê, trà, bia, cocktail.
- Bình nước, bình rót, bình trà, ấm thủy tinh.
- Chén, tô, đĩa và đồ bàn ăn.
- Hũ/lọ, hộp bảo quản thực phẩm.
- Bộ sản phẩm gia dụng, combo.
- Sản phẩm nhà hàng, khách sạn, quán cà phê (HORECA).
- Hàng khuyến mãi và sản phẩm theo mùa.

### 4.2. Chức năng mua sắm

- Tìm kiếm theo tên, SKU, mã vạch.
- Lọc theo danh mục, dung tích, kích thước, chất liệu, thương hiệu và giá.
- Sắp xếp theo phổ biến, mới nhất, giá tăng/giảm.
- Trang chi tiết nhiều ảnh, thông số, quy cách đóng gói, trọng lượng và trạng thái hàng.
- Giỏ hàng, mua ngay, yêu thích, đánh giá, combo/khuyến mãi.
- Đặt hàng, lịch sử mua, theo dõi giao hàng.
- Gửi yêu cầu sửa/hủy/trả theo trạng thái và quy trình duyệt.

### 4.3. Kênh tạo đơn

Tất cả đơn thuộc một hệ thống dữ liệu trung tâm, có trường kênh:
- `WEBSITE`: khách tự đặt.
- `SALES`: Sales tạo hộ khách.
- `NPP_DIRECT`: NPP tiếp nhận trực tiếp/khách chưa phân công.
- `INTERNAL`: điều chỉnh hoặc nghiệp vụ nội bộ có kiểm soát.

Đơn website của khách đã có Sales tự động gán đúng Sales owner và gửi thông báo trong hệ thống/email. Khách mới chưa phân công được đưa vào hàng chờ Admin/NPP.

## 5. Hồ sơ khách, địa chỉ và checkout

- Hồ sơ khách gồm ID, tên, điện thoại, email và trạng thái xác minh, nhóm khách, Sales owner, thông tin VAT, lịch sử mua, điểm và hạng.
- Khách được quản lý nhiều địa chỉ giao hàng.
- Mỗi địa chỉ có người nhận, điện thoại, địa chỉ hành chính đầy đủ, hướng dẫn giao nhận, khung giờ, ghi chú xe/đường vào/bãi đỗ và tọa độ GPS.
- Khách có thể cấp quyền định vị hoặc ghim vị trí trên bản đồ; lưu tọa độ sau khi khách xác nhận. Không theo dõi vị trí khách liên tục.
- Trước khi gửi đơn phải có người nhận, số liên hệ, địa chỉ đầy đủ, vị trí giao hàng theo chính sách, hàng hóa/số lượng/giá đã xác nhận và phương thức thanh toán. Thông tin VAT chỉ bắt buộc khi khách yêu cầu xuất hóa đơn.
- Khách gửi yêu cầu sửa/hủy/trả; không tự sửa đơn đã khóa, đang soạn hoặc đã xuất. Nhân sự có quyền duyệt theo trạng thái.
- Đổi trả phải lưu lý do, dòng hàng, số lượng, tình trạng, chứng từ/ảnh nếu cần và tác động đến tồn kho, công nợ, điểm. Không xóa lịch sử.

## 6. Nhóm khách, bảng giá và nâng hạng

### 6.1. Giá theo nhóm

| Nhóm | Chính sách |
|---|---|
| Khách vãng lai/chưa đăng nhập | Giá công khai |
| Thành viên chưa xác minh nhóm | Giá thành viên theo cấu hình |
| Khách lẻ đã xác minh | Bảng giá khách lẻ |
| Khách sỉ đã xác minh | Bảng giá sỉ; mặc định định hướng thấp hơn giá lẻ 2%, Admin cấu hình |
| Đại lý/HORECA/Cộng tác viên | Bảng giá/chính sách riêng do Admin cấu hình |

- Khách phải được xác minh trong hồ sơ nội bộ trước khi hưởng giá theo nhóm.
- Không dùng dữ liệu khách đại diện/masked trong KiotViet làm căn cứ tự động phân hạng khách thật.
- Giá được chốt tại dòng đơn; thay đổi bảng giá không làm thay đổi đơn đã xác nhận.

### 6.2. Nâng hạng khách lẻ — ĐÃ CHỐT

- Điều kiện nâng hạng dựa trên tổng giá trị mua hàng tích lũy đủ điều kiện.
- **Admin tự cấu hình ngưỡng**, hiện chưa ấn định số tiền.
- Các tham số như kỳ tính, loại đơn được tính, xử lý hủy/trả, thời điểm xét, quyền lợi và điều kiện duy trì/hạ hạng phải cấu hình trước khi vận hành.
- Điểm thưởng và hạng khách hàng là hai cơ chế riêng.

## 7. Điểm thưởng và đổi điểm

### 7.1. Cách tính điểm — ĐÃ CHỐT

- Tỷ lệ: **100.000 đồng = 1 điểm**.
- Cơ sở: giá trị hàng hóa thuần sau giảm giá, không gồm VAT và phí vận chuyển.
- Áp dụng cho khách đã đăng ký/đăng nhập đối với đơn website và đơn Sales tạo khi liên kết đúng hồ sơ khách.
- Sales có thể tra cứu khách bằng số điện thoại đã xác minh để liên kết đơn.
- Quy tắc làm tròn, phần lẻ và cách xử lý đơn nhiều lần thanh toán phải được định nghĩa trong cấu hình/thiết kế chi tiết; không tự ý làm tròn gây tăng điểm.

### 7.2. Thời điểm cộng điểm — ĐÃ CHỐT PHƯƠNG ÁN D

Chỉ cộng điểm khi **đồng thời**:
1. Đơn hàng đã giao thành công.
2. Đơn hàng đã thanh toán đủ.

Các trường hợp:
- Giao thành công nhưng còn nợ: chưa cộng.
- Đã thanh toán nhưng chưa giao: chưa cộng.
- Đã giao và thanh toán đủ: đủ điều kiện cộng.
- Trả hàng sau khi cộng: thu hồi/điều chỉnh điểm tương ứng, lưu lịch sử.
- Mỗi đơn/sự kiện chỉ được cộng một lần; phải có khóa chống cộng trùng.

### 7.3. Đổi điểm cuối năm — ĐÃ CHỐT PHƯƠNG ÁN C

Khách có thể đổi điểm lấy:
- Quà tặng/sản phẩm.
- Voucher.
- Giảm giá đơn hàng.

Admin cấu hình danh mục, tỷ lệ quy đổi, số điểm, tồn quà, thời hạn, điều kiện, giới hạn và người duyệt. Sổ điểm phải có phát sinh cộng, sử dụng, hoàn/thu hồi và số dư; không sửa trực tiếp số dư mà bỏ qua lịch sử giao dịch.

## 8. Đơn nguồn KiotViet, phân bổ hàng và công nợ

### 8.1. Chiều đồng bộ và ranh giới dữ liệu

- KiotViet chỉ đồng bộ **một chiều vào hệ thống nội bộ**.
- Không có luồng tự động ghi ngược từ hệ thống nội bộ sang KiotViet trong phạm vi đã duyệt.
- Có thể tạo báo cáo/phiếu đặt hàng để người dùng thao tác thủ công trên KiotViet.
- Khách hàng thật, nhóm khách, Sales owner, giá bán, đơn bán, thu tiền và công nợ khách thuộc hệ thống nội bộ.
- Thông tin khách/đại diện trong KiotViet chỉ là dữ liệu nguồn/tham chiếu, không tự tạo hồ sơ khách nội bộ.

### 8.2. Các loại chứng từ phải tách biệt

1. **Đơn nguồn KiotViet:** đơn NPP đặt/mua hàng từ công ty.
2. **Đơn bán nội bộ:** đơn NPP bán cho khách hàng thật.
3. **Đơn website:** kênh phát sinh của đơn bán nội bộ, không phải một loại công nợ riêng.
4. **Đơn mua/bổ sung dự trữ:** nghiệp vụ bổ sung hàng cho kho, không phải doanh thu bán khách.
5. **Báo cáo/phiếu đề xuất đặt công ty:** dữ liệu được tổng hợp để người có quyền thao tác thủ công; không mặc định là giao dịch đã gửi lên KiotViet.

### 8.3. Quan hệ nguồn và phân bổ

- Một đơn nguồn KiotViet có thể phân bổ cho nhiều đơn bán nội bộ/khách thật.
- Một đơn bán nội bộ có thể nhận hàng từ nhiều đơn nguồn.
- Phân bổ ở cấp dòng hàng bằng ID dòng hàng ổn định; không chỉ dựa vào tên sản phẩm.
- Lưu số lượng đặt, số lượng công ty giao, số lượng NPP xác nhận nhận, số lượng giữ chỗ, số lượng đã phân bổ, đã xuất, trả/hỏng và còn lại.
- Cho phép phân bổ một phần và tiếp tục phân bổ sau.
- Không phân bổ vượt số lượng còn được phép giữ chỗ/khả dụng theo trạng thái.
- Không xóa lịch sử phân bổ; hủy, đảo, hoàn trả phải tạo giao dịch điều chỉnh có lý do, người thao tác và thời điểm.
- Điều chỉnh đơn nguồn sau khi đã có phân bổ phải tạo cảnh báo/luồng xử lý, không âm thầm ghi đè đơn bán.

### 8.4. Giữ chỗ hàng theo đơn đã đặt — ĐÃ CHỐT PHƯƠNG ÁN C

Hệ thống được giữ chỗ theo số lượng hàng đã đặt công ty, kể cả khi NPP chưa nhận thực tế, nhưng phải tách rõ:

- **Hàng chờ về/đã giữ chỗ:** đã đặt công ty và gắn với nhu cầu/đơn bán, chưa được kho xác nhận nhận.
- **Hàng thực nhận:** kho đã kiểm đếm và xác nhận nhận thực tế.
- **Hàng khả dụng để xuất:** hàng thực nhận còn lại sau khi trừ giữ chỗ, xuất kho và các trạng thái không thể bán.

Khi kho xác nhận nhận hàng, hệ thống tự động chuyển số lượng tương ứng từ hàng chờ về sang hàng thực nhận và thực hiện phân bổ/ưu tiên cho đơn đã giữ chỗ theo quy tắc. Không được xuất giao hàng còn ở trạng thái chờ về. Nếu công ty giao thiếu, giao thừa, giao nhiều đợt, hủy hoặc điều chỉnh thì cập nhật chênh lệch và lưu lịch sử. Giữ chỗ không được làm tăng tồn kho vật lý.

### 8.5. Giá nguồn và giá bán

- `DonGiaKV`, `ThanhTienKV`: giá trị gốc lấy từ KiotViet.
- `DonGiaBan`, `ThanhTienBan`: giá bán nội bộ đã xác nhận.
- Có thể lưu chênh lệch và lý do điều chỉnh.
- Nhập lại/đồng bộ KiotViet không được ghi đè giá bán nội bộ đã xác nhận.
- Không dùng giá nguồn làm giá bán cho khách nếu chưa qua chính sách giá nội bộ.

### 8.6. Hai sổ công nợ độc lập

1. **Công ty ↔ MN_PPTANSAIGON:** nghĩa vụ thanh toán của NPP theo đơn nguồn và chứng từ công ty.
2. **MN_PPTANSAIGON ↔ khách hàng:** khoản khách thực tế phải trả theo đơn bán nội bộ.

Không gộp hai sổ. Thanh toán/thu tiền thể hiện trên KiotViet không tự động xác nhận khách hàng nội bộ đã trả NPP. Mọi khoản thu nội bộ phải có đơn/công nợ được phân bổ, người nộp/nhận, số tiền, phương thức, thời điểm và chứng từ. Kế toán xác nhận tiền thực nhận theo quyền.

## 9. Sales, backlog và KPI công ty

### 9.1. Định mức người dùng cung cấp

Theo chính sách công ty được người dùng mô tả:
- Mỗi Sales làm việc cần tối thiểu **3 đơn và 10 thùng ly/cốc thủy tinh trong ngày**.
- Hai Sales cùng làm việc tương ứng tổng tối thiểu **6 đơn và 20 thùng**.
- Định mức tổng NPP phụ thuộc số Sales thực tế được xếp làm việc trong ngày.
- Ngày nghỉ/không làm việc được xử lý theo lịch làm việc, ngày nghỉ đã duyệt và quy định áp dụng.

Đây là yêu cầu/diễn giải chính sách do người dùng cung cấp; hệ thống phải lưu nguồn và không tự tuyên bố công ty đã xác nhận nếu chưa có văn bản đối chiếu.

### 9.2. Quyền sở hữu và tính trung thực dữ liệu

- Đơn/khách Sales A không chuyển sang Sales B để đạt định mức.
- Không tạo đơn giả, nhân đôi, sửa ngày phát sinh hoặc ghi nhận giao dịch không có thật.
- Đơn website của khách đã có Sales được tính theo Sales owner hợp lệ.
- Khách chưa phân công thuộc kênh NPP trực tiếp cho đến khi được phân công có lịch sử.
- Đơn nguồn, đơn bán thực tế, đơn website và đơn dự trữ phải được phân biệt.

### 9.3. Gom đơn dự phòng và ngày tính KPI — ĐÃ CHỐT PHƯƠNG ÁN A

- Đơn hàng thực tế được tích lũy vào backlog/kho dự phòng riêng theo từng Sales.
- Khi backlog đủ điều kiện và được gửi thành đợt đặt hàng lên công ty, KPI theo quy tắc đã chốt được ghi nhận vào **ngày gửi đơn**.
- Không hồi tố KPI về những ngày đơn phát sinh.
- Lưu riêng ngày phát sinh từng đơn, ngày gom đủ điều kiện, ngày lập báo cáo/phiếu và ngày gửi/ghi nhận.
- Báo cáo phải thể hiện rõ sản lượng thực tế theo ngày và đợt gom gửi công ty.
- Định mức phải tính theo số Sales thực tế làm việc trong ngày, không mặc định luôn có hai Sales.

### 9.4. Cách lập báo cáo/đơn gửi công ty — ĐÃ CHỐT PHƯƠNG ÁN C

- Nội bộ luôn quản lý riêng đơn, sản lượng và backlog theo từng Sales.
- Hỗ trợ xuất báo cáo/phiếu đặt hàng riêng cho từng Sales.
- Hỗ trợ tổng hợp thành một đơn NPP `MN_PPTANSAIGON` khi công ty yêu cầu.
- Mỗi dòng báo cáo/đề xuất phải truy ngược được đến đơn thực tế, dòng hàng và Sales phụ trách.
- Hình thức xuất riêng hay gộp là định dạng báo cáo/phiếu phục vụ thao tác thủ công trên KiotViet; không có nghĩa hệ thống tự gửi API ngược.
- Việc công ty chấp nhận cơ chế backlog/KPI và định dạng gửi phải được đối chiếu chính sách thực tế. Trong khi chưa xác nhận, hệ thống chỉ cung cấp báo cáo minh bạch, không tự chấm công hay cam kết quyền lợi.

## 10. Kho, tồn kho, phương tiện và giao hàng

### 10.1. Hiện trạng kho — ĐÃ XÁC NHẬN

- Hiện tại có **01 kho**.
- Địa chỉ người dùng cung cấp: **9A Đường số 6, Cần Giuộc, Tây Ninh (Khu công nghiệp Long Hậu)**.
- Tồn kho ban đầu hiện tại: **chưa có tồn kho (0)**.
- Không tạo số tồn giả định hoặc nhập số dư không có chứng từ.
- Khi bắt đầu nhận hàng, phiếu nhận/nhập và số lượng thực tế được kho xác nhận tạo phát sinh tồn.
- Hệ thống thiết kế có khả năng mở rộng nhiều kho, nhưng giai đoạn đầu chỉ cấu hình một kho.
- Địa chỉ hành chính và ghim GPS chính xác cần xác minh trên bản đồ trước khi tính tuyến/phí giao; giữ nguyên địa chỉ do người dùng cung cấp, không tự sửa địa danh.

### 10.2. Phương tiện — ĐÃ XÁC NHẬN

| Phương tiện | Số lượng | Tải trọng người dùng cung cấp |
|---|---:|---:|
| Xe bán tải | 1 | 800 kg |
| Xe tải | 1 | 1.700 kg |

Có hai tài xế theo cơ cấu hiện tại. Tải trọng là giới hạn kg theo thông tin người dùng cung cấp; số thùng tối đa phải tính từ trọng lượng/đóng gói thực tế của từng SKU, không quy đổi cố định khi chưa có dữ liệu. Cần cấu hình thông tin xe, kích thước thùng xe (nếu cần), tài xế, giấy tờ và trạng thái hoạt động.

### 10.3. Quản lý kho

- Theo dõi tồn vật lý, hàng chờ về, hàng giữ chỗ, hàng khả dụng, hàng đang soạn, hàng đã xuất, hàng lỗi/hỏng và hàng trả.
- Phiếu nhận hàng ghi nguồn, đơn nguồn, SKU, số lượng đặt/giao/nhận, chênh lệch, tình trạng, người nhận và thời gian.
- Thủ kho xác nhận thực nhận; chỉ số lượng được xác nhận mới tăng tồn vật lý.
- Phiếu xuất gắn đơn bán, dòng phân bổ, kho, người soạn/duyệt, số lượng thực xuất và thời gian.
- Kiểm kê/điều chỉnh tồn phải có quyền, lý do và lịch sử; không sửa số dư trực tiếp không chứng từ.
- Hàng vỡ/hỏng/đổi trả có trạng thái riêng và chỉ nhập lại hàng khả dụng sau kiểm tra.

### 10.4. Điều phối và giao hàng

- Hệ thống đề xuất xe theo tổng trọng lượng hàng, tải trọng, khu vực và lịch chuyến.
- Không vượt tải trọng cấu hình; đơn quá tải được chia chuyến/xe hoặc báo cần điều phối thủ công.
- Tài xế xem danh sách chuyến được giao, mở bản đồ, cập nhật đã nhận hàng/đang giao/giao đủ/giao một phần/khách vắng/từ chối/thất bại.
- Ghi nhận số lượng giao thực tế, hàng thiếu/hỏng, tiền thu hộ, phương thức, thời điểm, chữ ký/xác nhận công nợ và ảnh phiếu giao.
- Chia sẻ GPS chỉ trong thời gian nhiệm vụ khi tài xế được thông báo/cấp quyền; không theo dõi ngoài phạm vi công việc.

### 10.5. Phí giao hàng — ĐÃ CHỐT PHƯƠNG ÁN A

- **Admin tự cấu hình toàn bộ chính sách phí giao hàng.**
- Không cố định mức 5.000 đồng/km trong nghiệp vụ đã duyệt.
- Có thể cấu hình phí theo khu vực, khoảng cách, giá trị đơn, loại dịch vụ, khung giờ, tải trọng, phụ phí, mức tối thiểu/tối đa và điều kiện miễn phí.
- Hỗ trợ giao thường, giao nhanh và giao theo lịch hẹn; quy tắc và mức phí của từng loại do Admin thiết lập.
- Nếu tính theo khoảng cách, dùng tuyến đường phù hợp thay vì đường chim bay; điểm xuất phát dựa trên kho đáp ứng đủ hàng.
- Hiển thị phí ước tính trước khi khách xác nhận; lưu phí áp dụng tại thời điểm đặt đơn để không bị thay đổi hồi tố khi Admin đổi bảng phí.
- Có thể yêu cầu điều phối xác nhận phí cuối cùng trong trường hợp đặc biệt.

## 11. Kế toán, thu tiền và VAT

### 11.1. Thu tiền và công nợ

- Đơn bán lưu tổng tiền hàng, giảm giá, VAT, phí giao, đã thu và còn phải thu.
- Hỗ trợ tiền mặt, chuyển khoản và phương thức do Admin cấu hình.
- Sales/tài xế chỉ được ghi nhận thu trong phạm vi quyền; kế toán xác nhận tiền thực nhận/đối soát.
- Phiếu thu, hoàn tiền, điều chỉnh công nợ có mã chứng từ, người thực hiện, thời điểm, lý do và lịch sử.
- Không dùng trạng thái thanh toán từ KiotViet để tự động đánh dấu công nợ khách nội bộ đã thu.

### 11.2. Nguyên tắc giá và VAT — ĐÃ CHỐT PHƯƠNG ÁN C

- Admin cấu hình cách thể hiện giá đã bao gồm VAT hoặc chưa bao gồm VAT theo nhóm khách hàng hoặc sản phẩm.
- Thuế suất cấu hình theo sản phẩm/nhóm hàng và quy định pháp luật có hiệu lực; không mặc định toàn bộ hàng chịu một mức thuế.
- Hệ thống tính/bóc tách VAT nhất quán trên báo giá, đơn hàng, chứng từ và dữ liệu yêu cầu hóa đơn.
- Lưu cấu hình và thuế suất áp dụng tại thời điểm giao dịch để thay đổi sau này không làm sai dữ liệu lịch sử.
- Kế toán kiểm tra thông tin trước khi phát hành hóa đơn qua nhà cung cấp hóa đơn điện tử hợp lệ.

### 11.3. Quy trình yêu cầu hóa đơn VAT

- Khách có thể yêu cầu khi đặt hàng hoặc sau giao theo thời hạn/chính sách được cấu hình.
- QR trên phiếu giao/đơn hàng dẫn tới biểu mẫu yêu cầu VAT gắn đúng đơn bằng token bảo mật; QR không để lộ dữ liệu cá nhân.
- Sales có thể tạo yêu cầu thay khách.
- Kế toán nhận hàng chờ, kiểm tra tên đơn vị, mã số thuế, địa chỉ, email và dữ liệu cần thiết.
- Theo dõi trạng thái: mới tạo, chờ bổ sung, đã kiểm tra, chờ phát hành, đã phát hành, đã gửi, điều chỉnh/thay thế/hủy.
- Gửi hóa đơn điện tử tới email khách theo quy trình hợp lệ; lưu mã hóa đơn, nhà cung cấp, thời gian và trạng thái gửi.
- Không tự phát hành khi chưa cấu hình tích hợp, chứng thư/quyền và quy trình kế toán hợp lệ.

## 12. Phân quyền và nhật ký kiểm toán

Phân quyền theo vai trò và hành động; kiểm tra tại backend GAS, không chỉ ẩn nút giao diện. Admin có thể bật/tắt hoặc cấp quyền chi tiết theo người dùng.

Nhóm quyền tối thiểu:
- Xem/tạo/sửa khách hàng; phân công Sales.
- Xem/tạo/sửa/duyệt đơn; điều chỉnh giá/chiết khấu.
- Xem giá nguồn, giá vốn, giá bán.
- Xác nhận nhận hàng, xuất kho, kiểm kê và điều chỉnh tồn.
- Phân công chuyến, xem vị trí tài xế theo nhiệm vụ.
- Ghi nhận/duyệt phiếu thu, hoàn tiền và điều chỉnh công nợ.
- Xử lý yêu cầu VAT.
- Xem báo cáo Sales, lợi nhuận, kho và công nợ.
- Quản lý người dùng, vai trò, cấu hình, điểm thưởng, bảng giá và nhật ký.

Mọi thay đổi quan trọng phải ghi người thao tác, thời điểm, nguồn thao tác, đối tượng, dữ liệu trước/sau và lý do. Dữ liệu nhạy cảm chỉ hiển thị theo quyền cần thiết.

## 13. Báo cáo và màn hình quản trị

Báo cáo tối thiểu:
- Tổng quan NPP: đơn, doanh thu, tiền đã thu, công nợ, hàng chờ về, tồn thực tế.
- Sales: khách được giao, đơn thực tế, sản lượng, backlog, ngày gửi báo cáo, chỉ tiêu theo lịch làm việc.
- Khách hàng: nhóm, hạng, doanh số tích lũy, điểm, công nợ và lịch sử mua.
- Sản phẩm: bán chạy, giá KV/giá bán, biên lệch, quy cách và trọng lượng.
- Kho: hàng chờ về, giữ chỗ, thực nhận, khả dụng, đang soạn, đã xuất, hỏng/trả.
- Giao hàng: chuyến, tải trọng, tỷ lệ giao thành công, thu hộ và chứng từ.
- Công nợ khách hàng và tuổi nợ.
- Công nợ công ty–NPP và đối chiếu đơn nguồn.
- VAT: yêu cầu, hóa đơn đã phát hành, đang chờ, điều chỉnh.
- KiotViet: batch nhập, đơn/dòng mới, trùng, lỗi, chênh lệch và lịch sử xử lý.

## 14. Mô hình dữ liệu logic và quy tắc liên kết

Đây là mô hình logic định hướng; tên bảng/cột vật lý sẽ được chốt ở tài liệu Data Dictionary và thiết kế Sheets/JSON sau.

| Nhóm thực thể | Thực thể logic | Mục đích và liên kết chính |
|---|---|---|
| Tài khoản | Users, Roles, Permissions, UserRole | Đăng nhập, vai trò và quyền |
| CRM | Customers, CustomerContacts, CustomerAddresses | Hồ sơ khách, liên hệ, nhiều địa chỉ/GPS |
| Sales | SalesAssignments, WorkSchedules, LeaveRecords | Sales owner, lịch làm và nghỉ |
| Catalog | Products, ProductVariants, Units, Categories | SKU, quy cách, trọng lượng, đơn vị |
| Giá | PriceLists, PriceRules, CustomerPriceAssignments | Giá theo nhóm/khách/sản phẩm |
| Đơn bán | SalesOrders, SalesOrderItems, OrderStatusHistory | Đơn nội bộ và các dòng hàng |
| Nguồn KV | KVImportBatches, KVSourceOrders, KVSourceItems | Batch nhập, đơn/dòng nguồn duy nhất |
| Phân bổ | Allocations, AllocationEvents | Liên kết dòng nguồn với dòng đơn bán; giữ chỗ/đảo |
| Kho | Warehouses, StockReceipts, StockReceiptItems, StockMovements | Kho, nhận hàng và biến động tồn |
| Soạn/giao | PickLists, Shipments, ShipmentItems, DeliveryProofs | Soạn hàng, chuyến, giao thực tế, chứng từ |
| Xe | Vehicles, Drivers, VehicleAssignments | Xe, tải trọng, tài xế và phân công |
| Tài chính | Receipts, ReceiptAllocations, CustomerLedger | Tiền khách trả và công nợ nội bộ |
| Công ty | SupplierLedger, SupplierPayments | Công nợ NPP với công ty, độc lập sổ khách |
| Thuế | TaxRules, VATRequests, EInvoices | Cấu hình VAT và quy trình hóa đơn |
| Loyalty | PointTransactions, RewardCatalog, RewardRedemptions | Sổ điểm, quà và đổi thưởng |
| Giao hàng | DeliveryFeeRules, DeliveryQuotes | Quy tắc phí và phí chốt theo đơn |
| Kiểm toán | AuditLogs, Notifications, Attachments | Nhật ký, thông báo, chứng từ |

### 14.1. Khóa và tính toàn vẹn

- Mọi thực thể có ID ổn định, không dùng tên hoặc số điện thoại làm khóa chính.
- SKU/product ID và source item ID phải ổn định; tên sản phẩm chỉ là thuộc tính hiển thị.
- Mỗi đơn nguồn KV có một định danh nguồn duy nhất; nhập lại phải idempotent, không tạo đơn/dòng trùng.
- Quan hệ nhiều-nhiều giữa đơn nguồn và đơn bán được thể hiện qua Allocation records ở cấp dòng.
- Một đơn bán thuộc một khách nội bộ; mỗi khách có tối đa một Sales owner chính tại một thời điểm.
- Mỗi thay đổi trạng thái quan trọng có event/history thay vì ghi đè mất dấu.
- Số dư kho, công nợ và điểm phải có thể đối chiếu từ các giao dịch phát sinh; không chỉ lưu số dư cuối mà thiếu sổ giao dịch.
- Giá, VAT, phí giao và chính sách được chụp/lưu tại thời điểm giao dịch để giữ lịch sử.

### 14.2. Trạng thái logic tối thiểu

**Đơn bán:** Nháp → Chờ xác nhận → Đã xác nhận → Chờ hàng/Chờ phân bổ → Đã phân bổ một phần/đủ → Đang soạn → Đã xuất kho → Đang giao → Giao một phần/Thành công/Thất bại → Hoàn tất; có nhánh Hủy/Yêu cầu trả/Đang trả/Đã trả.

**Đơn nguồn:** Nhập mới → Đã đối soát → Đã đặt/Chờ công ty giao → Giao một phần/Đủ → NPP nhận một phần/đủ → Hoàn tất/Điều chỉnh/Hủy.

**Hàng:** Chờ về/đã giữ chỗ; thực nhận; khả dụng; đã giữ chỗ từ tồn thực; đang soạn; đã xuất; lỗi/hỏng; chờ kiểm tra trả hàng. Các trạng thái phải có số lượng và nguồn phát sinh, không cộng trùng.

**Thanh toán:** Chưa thu → Thu một phần → Đã thu đủ; có các giao dịch hoàn/đảo/điều chỉnh riêng.

Trạng thái chi tiết và chuyển trạng thái hợp lệ phải được đặc tả thành state machine trước khi code.

## 15. Nguyên tắc kỹ thuật, lưu trữ và an toàn

- Blogger là giao diện; GAS là lớp API/nghiệp vụ; Google Sheets/Drive và các tệp JSON/snapshot là lớp lưu trữ theo thiết kế được duyệt.
- Không để khóa bí mật/token trong frontend công khai.
- Phân quyền phải được kiểm tra ở server cho mọi API nhạy cảm.
- KiotViet import có batch ID, kiểm tra trùng, idempotency, vùng lỗi/chờ đối soát và khả năng chạy lại an toàn.
- Tách trường dữ liệu nguồn và dữ liệu nội bộ; không dùng một cột cho hai ý nghĩa.
- Hỗ trợ phân trang, truy vấn theo kỳ, cache và IndexedDB phù hợp dữ liệu lớn; snapshot tuần/tháng/quý chỉ là lớp đọc/tăng tốc, dữ liệu gốc phải truy vấn xuyên kỳ và có thể đối soát.
- Có backup, quy trình phục hồi, staging, log lỗi và rollback.
- Thay đổi schema phải có phiên bản/migration; không phá dữ liệu cũ.
- Tách môi trường phát triển, kiểm thử và production.
- GAS không tự đọc thư mục GitHub như nhiều file module độc lập nếu chưa có quy trình build/clasp phù hợp; cần kiểm chứng quy trình đóng gói trước khi triển khai.
- Không nạp đồng thời file GAS tổng hợp và các module chứa cùng function gây trùng khai báo.
- Không tuyên bố runtime test hoặc tích hợp thành công nếu chưa thực sự kiểm thử.

## 16. Danh sách quyết định đã chốt và tham số còn chờ

### 16.1. Các quyết định đã chốt

| # | Nội dung | Quyết định |
|---:|---|---|
| 1 | Email đăng ký | Email tùy chọn, bổ sung sau đăng ký; khuyến khích xác minh |
| 2 | Phân bổ hàng | Giữ chỗ theo hàng đã đặt; tách hàng chờ về và hàng thực nhận; tự chuyển trạng thái khi nhận |
| 3 | Cộng điểm | Chỉ khi giao thành công **và** thanh toán đủ |
| 4 | Backlog/KPI | Tích lũy theo Sales; KPI tính vào ngày gửi, không hồi tố |
| 5 | Báo cáo KiotViet | Nội bộ quản lý theo Sales; hỗ trợ xuất riêng hoặc gộp theo yêu cầu công ty |
| 6 | Kho ban đầu | Một kho; tồn ban đầu bằng 0/chưa có tồn |
| 7 | Nâng hạng khách lẻ | Ngưỡng doanh số do Admin cấu hình, chưa chốt số tiền |
| 8 | Đổi điểm | Kết hợp quà, voucher và giảm giá; Admin cấu hình |
| 9 | Giá/VAT | Admin cấu hình giá gồm/chưa gồm VAT theo nhóm khách hoặc sản phẩm |
| 10 | Phí giao hàng | Admin tự cấu hình toàn bộ chính sách |

### 16.2. Hiện trạng đã xác nhận

- Chỉ quản lý `MN_PPTANSAIGON`.
- Nhân sự hiện tại: 1 Admin, 2 Sales, 2 tài xế, 1 thủ kho/điều phối, 1 kế toán VAT.
- Một kho tại địa chỉ người dùng cung cấp: 9A Đường số 6, Cần Giuộc, Tây Ninh (Khu công nghiệp Long Hậu); cần xác minh ghim GPS/địa chỉ hành chính khi cấu hình bản đồ.
- Tồn kho hiện tại: 0/chưa có tồn.
- Một xe bán tải tải trọng 800 kg và một xe tải tải trọng 1.700 kg.
- Hai sổ công nợ tách biệt.
- KiotViet chỉ đồng bộ một chiều vào.

### 16.3. Tham số cần cấu hình/khảo sát, không phải quyết định còn bỏ ngỏ

1. Ngưỡng doanh số nâng hạng, kỳ tính, điều kiện duy trì/hạ hạng.
2. Danh mục quà/voucher, tỷ lệ quy đổi, hạn dùng và quy tắc điểm lẻ.
3. Bảng thuế suất và thiết lập giá gồm/chưa gồm VAT hợp lệ theo từng mặt hàng/nhóm khách.
4. Bảng phí giao hàng, khu vực, khoảng cách, miễn phí, phụ phí và quy trình xác nhận phí.
5. Danh mục SKU, đơn vị, quy cách đóng thùng, trọng lượng từng sản phẩm.
6. Lịch làm việc/nghỉ phép Sales và cách đối chiếu chính sách KPI với công ty.
7. Ghim GPS kho và xác nhận địa chỉ giao nhận chính xác.
8. Thông số xe chi tiết, lịch hoạt động và phân công tài xế.
9. Nhà cung cấp hóa đơn điện tử, email gửi, thông tin pháp nhân và cấu hình tích hợp.
10. Danh sách người dùng, tài khoản và ma trận quyền.
11. Phương thức thanh toán, quy trình đối soát tiền và thời hạn yêu cầu VAT/đổi trả.
12. Quy trình nhận hàng, xử lý giao thiếu/thừa, hàng vỡ/hỏng và hàng trả.

## 17. Lộ trình triển khai đề xuất

1. **Nghiệm thu nghiệp vụ:** xác nhận tài liệu v2.0, từ điển thuật ngữ, sơ đồ quy trình và các giả định.
2. **Khảo sát dữ liệu:** kiểm tra Sheets/GAS/frontend hiện có, mẫu dữ liệu KiotViet, danh mục sản phẩm và yêu cầu lưu trữ.
3. **Data Dictionary & schema:** định nghĩa trường, kiểu dữ liệu, ID, ràng buộc, chỉ mục, trạng thái, event và quan hệ.
4. **Nền tảng:** tài khoản, vai trò, phân quyền, audit log, CRM, Sales owner, catalog, bảng giá và email/OTP.
5. **Đơn hàng & KiotViet:** nhập nguồn một chiều, chống trùng, đơn bán, giữ chỗ, phân bổ, giá song song và hai sổ công nợ.
6. **Kho & giao nhận:** nhận hàng, tồn, soạn, xuất, xe, điều phối, tài xế, chứng từ và phí giao.
7. **Kế toán & khách hàng:** thu tiền, công nợ, VAT, điểm, hạng và đổi thưởng.
8. **Báo cáo & website hoàn thiện:** KPI, backlog, dashboard, tối ưu tìm kiếm và hiệu năng.
9. **Kiểm thử staging:** phân quyền, dữ liệu trùng, đồng thời, giao thiếu, trả hàng, đảo phân bổ, tính điểm, VAT, đối soát, backup/restore.
10. **Nghiệm thu và triển khai:** chỉ thực hiện sau khi người dùng duyệt riêng từng giai đoạn và xác nhận môi trường production.

## 18. Tiêu chí nghiệm thu tổng thể

- Khách có ID ổn định, thông tin xác minh và Sales owner hoặc trạng thái chưa phân công.
- Đơn website của khách hiện hữu tự gán đúng Sales; khách mới vào hàng chờ Admin.
- Đăng ký không bắt buộc email; có luồng bổ sung/xác minh email và khôi phục an toàn.
- Backend chặn truy cập vượt quyền.
- Khách quản lý nhiều địa chỉ và tọa độ giao hàng.
- Đơn nguồn KiotViet không tạo trùng khi nhập lại; không ghi đè giá bán nội bộ.
- Không nhập khách KiotViet thành khách thật tự động.
- Đơn nguồn có thể phân bổ nhiều đơn bán và ngược lại ở cấp dòng hàng, có audit.
- Hàng chờ về không bị tính vào tồn vật lý/khả dụng; không thể xuất trước khi nhận.
- Khi nhận hàng, chuyển trạng thái giữ chỗ chính xác; giao thiếu/thừa có lịch sử.
- Hai sổ công nợ không trộn lẫn; thanh toán KiotViet không tự ghi nhận khách nội bộ đã trả.
- Backlog tách theo Sales; KPI ghi nhận ngày gửi theo quy tắc đã duyệt, không hồi tố và không làm giả giao dịch.
- Hỗ trợ báo cáo riêng theo Sales hoặc tổng hợp NPP, truy xuất về đơn nguồn.
- Tồn kho đầu kỳ không bị tạo giả; xe không vượt tải trọng đã cấu hình.
- Tài xế chỉ chia sẻ GPS trong phạm vi nhiệm vụ và quyền cho phép.
- Phí giao hàng tuân thủ cấu hình Admin và lưu mức phí tại thời điểm đặt.
- Giá/VAT áp dụng đúng cấu hình và lưu lịch sử; kế toán kiểm tra trước phát hành.
- Điểm chỉ cộng khi giao thành công và thanh toán đủ; không cộng trùng; trả hàng có điều chỉnh.
- Đổi điểm hỗ trợ quà/voucher/giảm giá theo cấu hình.
- Có nhật ký, backup, rollback, staging và biên bản nghiệm thu.

---

**Kết luận:** Phiên bản 2.0 đã hợp nhất các quyết định đã duyệt ngày 02/12/2026 với phạm vi và nguyên tắc đã thống nhất trước đó. Đây là tài liệu chuẩn để chuyển sang Data Dictionary, sơ đồ quy trình và thiết kế kỹ thuật. Tài liệu không đồng nghĩa tính năng đã được lập trình, runtime test hoặc triển khai production.
