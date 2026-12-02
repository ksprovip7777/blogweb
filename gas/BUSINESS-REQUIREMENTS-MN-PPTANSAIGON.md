# ĐẶC TẢ NGHIỆP VỤ TỔNG THỂ
## Hệ thống quản lý kinh doanh và bán hàng MN_PPTANSAIGON

> Phiên bản 1.0 – Bản tổng hợp yêu cầu nghiệp vụ  
> Trạng thái: Tài liệu nền để rà soát và chốt nghiệp vụ; chưa phải xác nhận triển khai production.  
> Phạm vi: Duy nhất NPP MN_PPTANSAIGON trên nền Blogger + Google Apps Script (GAS).  
> An toàn: KiotViet chỉ đồng bộ vào hệ thống; không tự động ghi ngược. Không thay đổi dữ liệu thật hoặc triển khai production khi chưa được duyệt.

---

## 1. Mục tiêu và phạm vi

Xây dựng hệ thống quản lý độc lập cho duy nhất NPP MN_PPTANSAIGON, quản lý khách hàng, nhân sự, đơn bán, giá bán, kho, giao hàng, thu tiền, công nợ khách hàng, hóa đơn VAT, chăm sóc khách hàng và website thương mại điện tử.

KiotViet là nguồn tiếp nhận đơn đặt hàng của NPP từ công ty theo chiều vào. Các nghiệp vụ bán lại cho khách hàng thực tế do hệ thống nội bộ quản lý riêng.

Trong phạm vi:
- Quản trị người dùng, nhân sự, vai trò, phân quyền và nhật ký.
- Danh mục khách hàng, Sales phụ trách, sản phẩm, bảng giá và khuyến mãi.
- Website bán hàng đồ thủy tinh gia dụng.
- Đơn website, đơn do Sales tạo, đơn trực tiếp của NPP và đơn nguồn KiotViet.
- Phân bổ hàng, quản lý kho, soạn hàng, giao hàng và tài xế.
- Thu tiền, công nợ khách hàng, đối soát và hóa đơn VAT.
- Tài khoản khách hàng, email khôi phục, địa chỉ, GPS, lịch sử mua, điểm và hạng thành viên.
- Báo cáo doanh thu, Sales, kho, giao hàng, công nợ và đối soát.

Ngoài phạm vi mặc định:
- Không quản lý/phân phối hàng cho NPP khác.
- Không biến khách hàng/đại diện trên KiotViet thành danh mục khách hàng thật.
- Không đồng bộ đơn bán, giá bán, khách hàng, thanh toán hoặc công nợ nội bộ ngược lên KiotViet.
- Không tự xác nhận chấm công/thưởng/phạt thay cho quy định công ty.
- Không tự phát hành VAT khi chưa có tích hợp hợp lệ và phê duyệt kế toán.

## 2. Tổ chức và người dùng

NPP MN_PPTANSAIGON là đơn vị duy nhất trong phạm vi. Nhân sự ban đầu:

| Vai trò | Số lượng | Trách nhiệm |
|---|---:|---|
| Chủ NPP / Admin | 1 | Quản trị, cấu hình, duyệt, phân công, báo cáo |
| Sales | 2 | Khách hàng được giao, tạo đơn, chăm sóc, thu hồi công nợ |
| Thủ kho / Điều phối | 1 | Kiểm hàng, xác nhận thực xuất, soạn hàng, điều phối |
| Tài xế | 2 | Giao hàng, cập nhật trạng thái, chứng từ, thu hộ |
| Kế toán VAT | 1 | Tiếp nhận yêu cầu, phát hành và đối soát hóa đơn |

Số lượng nhân sự và vai trò phải cấu hình thay đổi được.

Nhóm khách hàng gồm đại lý, khách sỉ, khách lẻ, cộng tác viên, HORECA và khách website chưa phân loại. Đây là nhóm khách hàng, không phải các NPP.

### 2.1. Quy tắc sở hữu khách hàng của Sales

- Mỗi khách hàng đang hoạt động thuộc một Sales phụ trách chính hoặc trạng thái chưa phân công.
- Khách thuộc Sales A đặt website thì đơn mặc định thuộc Sales A; tương tự Sales B.
- Khách mới chưa có Sales nằm trong hàng chờ NPP trực tiếp. NPP/Admin quyết định giao Sales.
- Thay đổi Sales phụ trách phải có quyền, lý do, người thực hiện, thời điểm và lịch sử.
- Không chuyển đơn thực tế của Sales A sang Sales B để tạo thành tích.
- Mỗi đơn lưu riêng người tạo, kênh tạo, Sales owner tại thời điểm tạo và Sales được ghi nhận.

## 3. Tài khoản khách hàng, email và bảo mật

### 3.1. Đăng ký và đăng nhập

Số điện thoại là thông tin đăng nhập chính; khách nhập mật khẩu hai lần khi đăng ký. Mỗi khách có ID nội bộ bất biến; số điện thoại không phải khóa dữ liệu duy nhất.

Khuyến nghị xác minh OTP số điện thoại khi đăng ký lần đầu và khi đổi số. Hệ thống kiểm tra trùng số điện thoại; trường hợp trùng phải xác minh/liên kết, không tự gộp theo tên. Mật khẩu phải được băm an toàn, không lưu dạng đọc được.

### 3.2. Email và chức năng quên mật khẩu

Bổ sung email vào hồ sơ khách hàng để khôi phục quyền truy cập và nhận thông báo.

- Email có thể nhập khi đăng ký hoặc bổ sung trong hồ sơ cá nhân.
- Email dùng khôi phục phải được xác minh bằng liên kết hoặc mã xác minh gửi đến email.
- Khách có thể đăng ký bằng số điện thoại trước; hệ thống khuyến khích bổ sung và xác minh email để có kênh khôi phục thứ hai.
- Màn hình “Quên mật khẩu” cho phép nhập email hoặc số điện thoại đã xác minh.
- Hệ thống gửi liên kết/mã đặt lại có thời hạn và chỉ sử dụng một lần; khách tự tạo mật khẩu mới và xác nhận lại.
- **Không có chức năng xem, tìm lại hoặc gửi mật khẩu cũ.** Mật khẩu được lưu dạng băm nên hệ thống chỉ có thể đặt lại mật khẩu.
- Nếu chưa có email xác minh, khách dùng OTP điện thoại hoặc quy trình hỗ trợ có xác minh danh tính.
- Không tiết lộ tài khoản/email/số điện thoại có tồn tại hay không qua thông báo công khai; giới hạn số lần yêu cầu, thời gian gửi lại và ghi log chống lạm dụng.
- Sau khi đổi mật khẩu, thông báo cho khách qua kênh đã xác minh; có thể kết thúc các phiên đăng nhập cũ.
- Email không thay thế số điện thoại đăng nhập chính trong phiên bản đầu.

### 3.3. Email thông báo

Có thể gửi email xác nhận đơn, thay đổi trạng thái giao hàng, yêu cầu VAT, hóa đơn đã phát hành, đặt lại mật khẩu và thay đổi thông tin bảo mật. Không gửi mật khẩu hoặc dữ liệu nhạy cảm không cần thiết qua email.

## 4. Website thương mại điện tử

Website có trải nghiệm mua sắm tiện dụng tương tự sàn thương mại điện tử, nhưng sử dụng thương hiệu, giao diện và hình ảnh riêng; không sao chép nhãn hiệu/tài sản độc quyền của Shopee.

Danh mục dự kiến:
- Ly/cốc uống nước; ly cà phê, trà, bia, cocktail.
- Bình nước, bình rót, bình trà, ấm thủy tinh.
- Chén, tô, đĩa, đồ bàn ăn.
- Hũ/lọ, hộp bảo quản thực phẩm.
- Bộ sản phẩm gia dụng.
- Sản phẩm nhà hàng, khách sạn, quán cà phê (HORECA).
- Combo, khuyến mãi và sản phẩm theo mùa.

Tính năng:
- Tìm kiếm tên, SKU, mã vạch; lọc nhóm hàng, dung tích, kích thước, chất liệu, thương hiệu, giá.
- Sắp xếp phổ biến, mới nhất, giá tăng/giảm.
- Chi tiết sản phẩm có nhiều ảnh, mô tả, thông số, quy cách đóng gói và tình trạng hàng.
- Giỏ hàng, mua ngay, yêu thích, đánh giá, combo/khuyến mãi.
- Đặt hàng, lịch sử đơn, theo dõi giao hàng.
- Gửi yêu cầu sửa, hủy hoặc trả hàng theo trạng thái và quy trình duyệt.

Mọi đơn thuộc một hệ thống dữ liệu trung tâm, phân biệt kênh:
- WEBSITE: khách tự đặt.
- SALES: Sales tạo hộ khách.
- NPP_DIRECT: khách chưa phân công hoặc đơn NPP tiếp nhận trực tiếp.
- INTERNAL: điều chỉnh/nghiệp vụ nội bộ có kiểm soát.

Đơn website của khách đã có Sales tự động gán cho Sales đó và gửi thông báo trong hệ thống/email. Khách chưa phân công thuộc hàng chờ NPP trực tiếp.

## 5. Hồ sơ khách, địa chỉ và quy trình đặt hàng

Khách quản lý hồ sơ, số điện thoại, email, nhóm khách, thông tin xuất hóa đơn, lịch sử mua, điểm, hạng thành viên và Sales phụ trách.

Cho phép lưu nhiều địa chỉ giao hàng. Mỗi địa chỉ gồm người nhận, điện thoại, địa chỉ đầy đủ, tỉnh/thành, phường/xã, ghi chú giao nhận, khung giờ, hướng dẫn vào kho/bãi/đỗ xe và tọa độ GPS.

Khách có thể cấp quyền định vị hoặc ghim vị trí trên bản đồ. Lưu latitude/longitude theo từng địa chỉ sau khi khách xác nhận. Địa chỉ chữ vẫn bắt buộc; GPS chỉ hỗ trợ định vị giao hàng, không theo dõi khách liên tục. Chỉ nhân sự có nhiệm vụ mới được xem dữ liệu địa chỉ/GPS.

Trước khi gửi đơn, yêu cầu đủ:
- Người nhận và số điện thoại hợp lệ.
- Địa chỉ giao hàng đầy đủ đã chọn.
- Tọa độ GPS hoặc xác nhận vị trí trên bản đồ theo cấu hình.
- Sản phẩm, số lượng và giá đã xác nhận.
- Phương thức thanh toán, thời gian/ghi chú giao hàng nếu có.
- Thông tin VAT nếu khách yêu cầu hóa đơn.

Khách gửi yêu cầu sửa/hủy/trả; không tự sửa đơn đã khóa hoặc đang soạn/giao. Đơn đã xác nhận/soạn/xuất kho phải được người có quyền duyệt. Trả hàng phải ghi lý do, mặt hàng, số lượng, tình trạng, ảnh/chứng từ nếu cần và tác động tồn kho/công nợ. Không xóa lịch sử giao dịch.

## 6. Nhóm khách, bảng giá và hạng thành viên

Giá được xác định theo nhóm khách đã được NPP xác minh, không dựa trên việc khách tự khai nhóm.

| Nhóm | Quy tắc |
|---|---|
| Khách vãng lai/chưa đăng nhập | Giá công khai |
| Thành viên chưa xác nhận nhóm | Giá thành viên theo cấu hình |
| Khách lẻ đã xác minh | Bảng giá khách lẻ |
| Khách sỉ đã xác minh | Bảng giá sỉ; mặc định dự kiến thấp hơn giá lẻ 2%, cấu hình được |
| Đại lý/HORECA/Cộng tác viên | Bảng giá/chính sách riêng do Admin cấu hình |

Giá chốt lưu trên từng dòng đơn; đổi bảng giá không làm đổi đơn đã xác nhận.

Khách đăng ký chưa phân loại có thể được nâng lên khách lẻ khi tổng giá trị mua đủ điều kiện đạt ngưỡng Admin cấu hình. Cần cấu hình ngưỡng, kỳ tính, đơn hợp lệ, xử lý trả/hủy, thời điểm xét, quyền lợi và điều kiện duy trì/hạ hạng. Chưa ấn định ngưỡng tiền.

## 7. Điểm thưởng

- 100.000 đồng = 1 điểm.
- Tính trên tiền hàng thuần sau giảm giá, không gồm VAT và phí vận chuyển.
- Khách đăng ký/đăng nhập được tích điểm với đơn website và đơn Sales tạo nếu liên kết đúng hồ sơ.
- Sales có thể tìm khách bằng số điện thoại đã xác minh để gắn đơn vào hồ sơ.
- Chống cộng điểm trùng theo mã đơn/sự kiện đủ điều kiện.
- Đề xuất cộng điểm chính thức sau khi giao thành công; có thể chờ thanh toán đủ theo chính sách NPP. Đơn hủy/trả phải thu hồi hoặc điều chỉnh điểm.
- Điểm và hạng khách là hai cơ chế riêng.
- Đổi quà cuối năm cần cấu hình quà, số điểm, thời gian, tồn quà, điều kiện và người duyệt.

## 8. Đơn nguồn KiotViet, phân bổ và hai sổ công nợ

KiotViet chỉ đồng bộ đơn hàng vào. Hệ thống nội bộ quản lý khách hàng thật, nhóm khách, giá bán, đơn bán, thu tiền và công nợ khách hàng riêng. MN_PPTANSAIGON là NPP duy nhất người dùng quản lý. Thông tin khách/đại diện trong file KiotViet chỉ là metadata nguồn, không tự tạo khách nội bộ.

Phải phân biệt:
1. Đơn nguồn KiotViet: đơn NPP đặt/mua từ công ty.
2. Đơn bán nội bộ: NPP bán cho khách thật.
3. Đơn website: một kênh tạo đơn bán nội bộ.
4. Đơn bổ sung/tái nhập kho: nghiệp vụ mua/dự trữ, không phải doanh thu bán khách.
5. Báo cáo/phiếu đề xuất gửi công ty: dữ liệu chuẩn bị để người có quyền thao tác thủ công; không mặc định đồng bộ API ra ngoài.

Một đơn nguồn có thể phân bổ cho nhiều đơn bán; một đơn bán có thể nhận hàng từ nhiều đơn nguồn. Phân bổ ở cấp dòng hàng bằng ID ổn định, không chỉ dựa tên sản phẩm.

Theo dõi riêng số lượng đặt, công ty giao, NPP xác nhận nhận, đã phân bổ, đã xuất giao, trả/hỏng và còn lại. Đề xuất mặc định chỉ phân bổ theo số lượng NPP xác nhận nhận; cần chốt nếu muốn giữ chỗ theo số lượng đặt trước khi nhận. Cho phép phân bổ một phần; không vượt lượng khả dụng. Không xóa lịch sử; hủy/đảo/hoàn trả phải có giao dịch điều chỉnh. Thay đổi đơn nguồn sau khi phân bổ phải tạo cảnh báo, không ghi đè đơn bán.

Giá:
- DonGiaKV, ThanhTienKV: giá trị nguồn KiotViet.
- DonGiaBan, ThanhTienBan: giá bán nội bộ.
- Nhập lại KiotViet không được ghi đè giá bán đã xác nhận.

Hai quan hệ công nợ phải độc lập:
- Công ty ↔ NPP: nghĩa vụ NPP với công ty theo đơn nguồn/chứng từ.
- NPP ↔ khách hàng: tiền khách thực tế phải trả NPP theo đơn bán nội bộ.

Thanh toán/khách đã trả trên KiotViet không tự động có nghĩa khách hàng của NPP đã thanh toán. Mọi khoản thu nội bộ phải ghi rõ người nộp/nhận, phương thức, thời điểm, chứng từ và sổ công nợ được phân bổ.

## 9. Sales và chỉ tiêu công ty

Sales tìm khách, tạo/cập nhật hồ sơ, tạo đơn bán thực tế, chăm sóc, theo dõi đơn, thu hồi công nợ theo quyền và gửi yêu cầu VAT.

Khách thuộc Sales A đặt website thì đơn thuộc Sales A; khách thuộc Sales B thì đơn thuộc Sales B. Khách chưa phân công thuộc NPP trực tiếp cho đến khi NPP giao Sales. Hệ thống gửi thông báo trong ứng dụng và email cho Sales phụ trách.

Theo chính sách công ty người dùng mô tả:
- Mỗi Sales làm việc cần tối thiểu 3 đơn và 10 thùng ly/cốc thủy tinh mỗi ngày.
- Hai Sales cùng làm tương ứng tối thiểu 6 đơn và 20 thùng.
- Ngày nghỉ/được duyệt nghỉ không tính là ngày làm việc theo lịch đã xác nhận.
- Theo dõi đơn, thùng thực tế, phần thiếu và backlog riêng từng Sales.
- Đơn/khách Sales A không chuyển sang Sales B để tạo thành tích; không tạo đơn giả, nhân đôi, sửa ngày hoặc ghi nhận giao dịch không có thật.
- Có thể gom đơn thực tế hợp lệ thành báo cáo/đề xuất đặt hàng gửi công ty, truy ngược được từng đơn khách nguồn.
- Backlog phải giữ đúng Sales sở hữu; khi đủ điều kiện thì đề xuất đẩy thành đợt đặt hàng, không tự ghi nhận thành tích cho ngày quá khứ.
- Báo cáo tách ngày phát sinh thực tế, ngày gom/đặt công ty và ngày công ty công nhận.

Trước tự động hóa cần xác nhận công ty có cho phép gom backlog ngày trước và tính công nhận vào ngày gửi đơn hay không; đơn gửi KiotViet phải tách theo Sales hay được tổng hợp cấp NPP. Trước khi chốt, hệ thống chỉ báo cáo/đề xuất minh bạch, không tự chấm công.

## 10. Kho, giao hàng và tài xế

Có thể cấu hình một hoặc nhiều kho; không giả định số kho khi chưa khảo sát. Theo dõi tồn, hàng giữ chỗ, hàng khả dụng, hàng lỗi/hỏng và hàng chờ kiểm. Thủ kho xác nhận lượng đáp ứng, soạn, xuất và thực giao; ghi nhận thiếu, vỡ, lỗi, đổi và trả. Điều phối gom đơn theo khu vực, thời gian và tải trọng xe; hỗ trợ tối ưu tuyến.

Tài xế xem chuyến/đơn được giao, mở bản đồ, cập nhật đã nhận hàng/đang giao/giao đủ/giao một phần/khách vắng/từ chối/thất bại. Ghi nhận tiền thu hộ, phương thức, thời điểm, chữ ký/xác nhận công nợ, ảnh phiếu giao hàng. Chia sẻ GPS chỉ trong thời gian nhiệm vụ khi tài xế cấp quyền, có mục đích và thời hạn; không theo dõi ngoài phạm vi cho phép.

### 10.1. Giao hàng hỏa tốc

- Khách chọn yêu cầu hỏa tốc.
- Phí ước tính khởi tạo khoảng 5.000 đồng/km, Admin cấu hình được.
- Tính theo tuyến đường giao thông, không dùng đường chim bay.
- Tìm kho gần nhất có đủ hàng khả dụng; nếu không đủ, xét kho tiếp theo hoặc báo không đáp ứng.
- Hiển thị phí ước tính trước khi khách xác nhận.
- Mức tối thiểu, phụ phí, khu vực, thời gian và phí cuối cùng phải cấu hình/được điều phối xác nhận. 5.000 đồng/km chưa phải cam kết giá cuối cùng.

## 11. Kế toán, thu tiền và VAT

Mỗi đơn bán có tổng tiền, giảm giá, VAT, phí giao, đã thu và còn phải thu theo quy tắc rõ. Hỗ trợ tiền mặt, chuyển khoản và phương thức cấu hình. Sales/tài xế chỉ ghi nhận thu trong phạm vi quyền; kế toán xác nhận tiền thực tế về tài khoản và đối soát. Phiếu thu/điều chỉnh không được xóa, phải có lịch sử.

Khách yêu cầu VAT khi đặt hoặc sau giao theo chính sách. QR trên phiếu giao dẫn tới biểu mẫu yêu cầu VAT gắn với đúng đơn bằng token bảo mật; QR không để lộ dữ liệu cá nhân. Sales có thể tạo yêu cầu hộ khách. Kế toán nhận hàng chờ, kiểm tra pháp nhân/mã số thuế/địa chỉ/email, phát hành qua nhà cung cấp hóa đơn điện tử hợp lệ và gửi email. Theo dõi trạng thái yêu cầu, bổ sung, duyệt, phát hành, gửi, điều chỉnh/thay thế/hủy. Thuế suất cấu hình theo mặt hàng và quy định; không áp một mức 8% cho mọi hàng.

## 12. Phân quyền và nhật ký

Phân quyền theo vai trò và hành động, kiểm tra tại backend GAS chứ không chỉ ẩn nút giao diện. Quyền có thể bật/tắt/cấp riêng:
- Xem/tạo/sửa khách hàng; phân công Sales.
- Xem/tạo/sửa/duyệt đơn.
- Xem giá KV, giá vốn, giá bán.
- Xác nhận nhập/xuất kho, điều chỉnh tồn.
- Phân công chuyến, xem GPS tài xế.
- Ghi nhận/duyệt phiếu thu, điều chỉnh công nợ.
- Xử lý VAT.
- Xem báo cáo Sales, lợi nhuận và công nợ.
- Quản lý tài khoản, vai trò, cấu hình và nhật ký.

Mọi thay đổi quan trọng ghi người thao tác, thời điểm, dữ liệu trước/sau, lý do và nguồn thao tác.

## 13. Báo cáo

Báo cáo tối thiểu: tổng quan NPP; hiệu quả Sales và backlog; khách hàng/nhóm/hạng/điểm; sản phẩm bán chạy và tồn; kho khả dụng; chuyến giao và tỷ lệ giao; công nợ khách hàng/tuổi nợ; công nợ Công ty–NPP; VAT; đối soát đơn KiotViet và lỗi nhập.

## 14. Nguyên tắc dữ liệu và kỹ thuật

- Một nguồn dữ liệu chuẩn cho khách, đơn bán, tồn, giao hàng và công nợ nội bộ.
- Mỗi thực thể có ID ổn định; không dùng tên/số điện thoại làm khóa duy nhất.
- Lưu nguồn tạo, thời điểm, người tạo và lịch sử cập nhật.
- Nhập KiotViet có batch ID, chống trùng/idempotent và vùng chờ đối soát.
- Tách trường nguồn KiotViet và dữ liệu nội bộ, không dùng một cột cho hai ý nghĩa.
- Phân trang, truy vấn theo kỳ và cache phù hợp dữ liệu lớn; có thể chia snapshot tra cứu theo tuần/tháng/quý nhưng dữ liệu gốc phải truy xuất xuyên kỳ.
- Blogger là giao diện; GAS là lớp nghiệp vụ/API; Google Sheets/Drive hoặc kho lưu trữ được chọn là nơi lưu dữ liệu theo thiết kế được duyệt.
- Không đưa khóa bí mật/token vào frontend công khai.
- Sao lưu, phục hồi, staging và kiểm thử trước production.

## 15. Quyết định đã ghi nhận và nội dung chờ chốt

### 15.1. Đã ghi nhận
- Chỉ quản lý NPP MN_PPTANSAIGON.
- KiotViet chỉ đồng bộ một chiều vào.
- Khách thật, giá bán, đơn bán, thu tiền và công nợ khách do hệ thống nội bộ quản lý.
- Mỗi khách thuộc một Sales hoặc chưa phân công; website tự gán theo Sales owner.
- Website chuyên đồ thủy tinh gia dụng.
- Khách quản lý nhiều địa chỉ, GPS, lịch sử đơn, yêu cầu sửa/hủy/trả và thông tin VAT.
- Phí hỏa tốc khởi tạo khoảng 5.000 đồng/km theo tuyến đường từ kho có hàng.
- Nâng hạng khách lẻ theo tổng giá trị mua đủ điều kiện.
- 100.000 đồng = 1 điểm, tính tiền hàng sau giảm giá, không gồm VAT/vận chuyển.
- Mỗi Sales làm việc: 3 đơn và 10 thùng; hai Sales: 6 đơn và 20 thùng.
- Email được bổ sung để xác minh/khôi phục; hệ thống đặt lại mật khẩu, không truy xuất mật khẩu cũ.

### 15.2. Cần xác nhận trước tự động hóa
1. Email bắt buộc ngay lúc đăng ký hay bổ sung sau? Đề xuất: cho đăng ký bằng điện thoại trước, yêu cầu xác minh email trong hồ sơ; OTP điện thoại là phương án dự phòng.
2. Có cho phép giữ chỗ/phân bổ theo số lượng đã đặt trước khi xác nhận nhận hàng không? Đề xuất: chỉ phân bổ theo số lượng thực nhận.
3. Điểm được cộng khi giao thành công, thanh toán đủ hay kết hợp? Đề xuất: ghi nhận chính thức sau giao thành công, có thể chờ thanh toán theo chính sách.
4. Công ty có cho gom backlog ngày trước và tính công nhận vào ngày gửi đơn không?
5. Đơn gửi lên KiotViet cần tách từng Sales hay tổng hợp cấp NPP?
6. Danh sách kho, tồn ban đầu, tọa độ kho, phương tiện và tải trọng xe thực tế.
7. Ngưỡng doanh số lên hạng, kỳ xét và chính sách duy trì/hạ hạng.
8. Chính sách đổi điểm cuối năm, VAT, phí giao tối thiểu và phụ phí hỏa tốc.

## 16. Lộ trình thực hiện

1. Chốt nghiệp vụ; khảo sát Sheets, GAS, frontend và file KiotViet; chuẩn hóa từ điển dữ liệu, trạng thái và sơ đồ luồng.
2. Nền tảng quản trị: tài khoản, vai trò, phân quyền, nhật ký, khách hàng, Sales owner, sản phẩm, bảng giá, email/OTP/đặt lại mật khẩu.
3. Đơn hàng và KiotViet: đơn bán/website, nhập nguồn một chiều, phân bổ, giá song song và hai sổ công nợ.
4. Kho và giao nhận: xác nhận nhận hàng, tồn, soạn, điều phối, tài xế, bằng chứng giao, hỏa tốc.
5. Kế toán và khách hàng: thu tiền, công nợ, VAT, điểm thưởng, hạng và đổi quà.
6. Báo cáo, staging, kiểm thử phân quyền/dữ liệu trùng/đồng thời/hoàn trả/khôi phục, đối chiếu và nghiệm thu.
7. Chỉ triển khai production sau khi người dùng duyệt.

## 17. Tiêu chí nghiệm thu nghiệp vụ

- Mỗi khách có ID và Sales owner rõ ràng hoặc chưa phân công.
- Đơn website của khách hiện hữu thuộc đúng Sales và gửi thông báo.
- Khách mới không tự ý được gán Sales.
- Backend chặn truy cập vượt quyền.
- Khách quản lý nhiều địa chỉ và GPS.
- Có quy trình đặt lại mật khẩu qua email xác minh hoặc OTP; không có chức năng xem mật khẩu cũ.
- Giá KV không ghi đè giá bán nội bộ.
- Hai sổ công nợ không trộn lẫn.
- Phân bổ không vượt lượng khả dụng; có lịch sử đảo/hoàn trả.
- Tài xế chỉ chia sẻ vị trí trong phạm vi cho phép.
- Phí hỏa tốc theo tuyến đường từ kho đủ hàng và minh bạch.
- Điểm tính đúng trên tiền hàng sau giảm giá, không gồm VAT/vận chuyển.
- KPI phản ánh giao dịch thực, không tạo đơn giả hoặc chuyển Sales để làm đẹp số.
- Có backup, rollback, staging và biên bản nghiệm thu.

---

**Kết luận:** Đây là chuẩn nghiệp vụ tổng thể ở giai đoạn phân tích. Các mục đã ghi nhận làm cơ sở thiết kế; mục chờ xác nhận phải được chốt trước tự động hóa. Tài liệu không đồng nghĩa tính năng đã được lập trình, kiểm thử hoặc triển khai.
