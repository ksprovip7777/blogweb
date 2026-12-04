/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Quản lý hồ sơ và yêu cầu hóa đơn VAT.
 * Mục đích: Quản lý thông tin pháp nhân, yêu cầu hóa đơn và thao tác của kế toán.
 * Lưu ý quan trọng: Không thay đổi trạng thái yêu cầu VAT hoặc quyền kế toán khi chưa kiểm thử.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Quản lý hồ sơ và yêu cầu hóa đơn VAT.
 * Mục đích: Quản lý thông tin pháp nhân, yêu cầu hóa đơn VAT và thao tác của kế toán.
 * Lưu ý quan trọng: Không thay đổi trạng thái yêu cầu VAT hoặc quyền kế toán khi chưa kiểm thử.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * HƯỚNG DẪN ĐỌC FILE DÀNH CHO NGƯỜI MỚI
 * Tên phần: Quản lý hồ sơ và yêu cầu hóa đơn VAT.
 * File này làm gì: Quản lý thông tin pháp nhân, yêu cầu hóa đơn VAT và các thao tác xử lý của kế toán.
 * Khi nào cần mở: Thử với hồ sơ mẫu và kiểm tra toàn bộ trạng thái yêu cầu.
 * CẢNH BÁO: Không thay đổi trạng thái yêu cầu VAT hoặc quyền thao tác của kế toán khi chưa kiểm thử đầy đủ.
 * Quy tắc an toàn: Đây là mã nguồn backend đang được tách từ test.gs để dễ quản lý.
 * Không dán riêng file này vào một dự án GAS đang chạy và không xóa test.gs gốc.
 * Trước khi đưa thay đổi lên hệ thống thật, cần kiểm tra toàn bộ 13 file cùng nhau
 * trên một dự án Google Apps Script thử nghiệm và bản sao dữ liệu.
 * Nếu không hiểu một dòng mã, hãy giữ nguyên và hỏi người phụ trách trước khi sửa.
 */

/**
 * KV Debt & VAT V2.5 — 08_VAT
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function saveTaxProfile_(payload) {
  const customerId = String(payload.customerId || payload.customerCode || payload.MaKhachHang || "").trim();
  const taxCode = cleanPhonePlain_(payload.taxCode || payload.MaSoThue_CCCD);
  const companyName = requiredString_(payload.companyName || payload.TenDonVi, "Thiếu tên pháp nhân.");
  const address = requiredString_(payload.address || payload.DiaChiHoaDon, "Thiếu địa chỉ hóa đơn.");
  const email = String(payload.email || payload.EmailNhanHD || "").trim();
  const entityType = String(
    payload.entityType || payload.LoaiDoiTuong || (taxCode.length === 12 ? "CaNhan_CCCD" : "DoanhNghiep")
  ).trim();

  if (!taxCode) throw new Error("Thiếu MST hoặc số CCCD.");

  const sh = getSheet_(CONFIG.SHEET_NAMES.TAX_PROFILES);
  const list = readObjects_(sh);
  const existing = list.find(x =>
    cleanPhonePlain_(x.MaSoThue_CCCD) === taxCode &&
    (!customerId || String(x.MaKhachHang || "").trim() === customerId)
  );

  const profileData = {
    ID_PhapNhan: existing ? existing.ID_PhapNhan : newId_("TAX"),
    MaKhachHang: customerId,
    LoaiDoiTuong: entityType,
    MaSoThue_CCCD: "'" + taxCode,
    TenDonVi: companyName,
    DiaChiHoaDon: address,
    EmailNhanHD: email,
    NguoiLienHe: String(payload.contactName || payload.NguoiLienHe || ""),
    GhiChu: String(payload.note || payload.taxNote || payload.GhiChu || ""),
    NgayTao: existing ? existing.NgayTao : nowString_()
  };

  if (existing) {
    updateObjectRow_(sh, existing.__row, profileData);
  } else {
    appendRows_(sh, [rowFromObject_(profileData, sh)]);
  }

  auditLog_("SAVE_TAX_PROFILE", profileData.ID_PhapNhan, payload.user || "User", "SUCCESS", JSON.stringify(profileData));

  return { success: true, taxProfileId: profileData.ID_PhapNhan, profile: profileData };
}

function createVatRequest_(payload) {
  const orderId = requiredString_(payload.orderId || payload.MaDonHang, "Thiếu mã đơn hàng.");
  const order = getOrderHeader_(orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const customerCode = String(order.MaKhachHang || "KH");
  const customerName = String(order.TenKhachHang || "KhachLe");

  const profRes = saveTaxProfile_({
    customerId: customerCode,
    entityType: payload.entityType,
    taxCode: payload.taxCode,
    companyName: payload.companyName,
    address: payload.address,
    email: payload.email,
    contactName: payload.contactName,
    taxNote: payload.taxNote
  });

  let proofUrl = String(payload.paymentProofUrl || "");
  if (payload.paymentProof && payload.paymentProof.base64) {
    const uploadRes = saveBase64File_(
      payload.paymentProof,
      "02_ChungTu_ThanhToan",
      `${orderId}_VAT_Proof`
    );
    proofUrl = uploadRes.url;
  }

  const vatAmount = assertPositiveMoney_(
    payload.vatAmount !== undefined && payload.vatAmount !== "" ? payload.vatAmount : order.TongTienThucTe,
    "Giá trị xuất VAT"
  );

  const shReq = getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const reqId = "REQ_" + orderId + "_" + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyyMMddHHmmss");
  const now = nowString_();
  const user = String(payload.user || "Sales").trim();

  const reqObj = {
    MaYeuCau: reqId,
    MaDonHang: orderId,
    ID_PhapNhan: profRes.taxProfileId,
    LoaiDoiTuong: String(payload.entityType || ""),
    MaSoThue_CCCD: "'" + cleanPhonePlain_(payload.taxCode),
    TenDonVi: String(payload.companyName || ""),
    DiaChiHoaDon: String(payload.address || ""),
    EmailNhanHD: String(payload.email || ""),
    GiaTriXuatVAT: vatAmount,
    TrangThai: "1_ChoXuat",
    LyDoTuChoi: "",
    SoHoaDonVAT: "",
    KyHieuHD: "",
    NgayXuatHD: "",
    LinkFileHD_Drive: "",
    LinkChungTuThanhToan: proofUrl,
    NgayTao: now,
    NguoiYeuCau: user,
    KetoanXuLy: ""
  };

  appendRows_(shReq, [rowFromObject_(reqObj, shReq)]);

  updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, {
    YeuCauXuatHD: true,
    TrangThaiXuatHD: "1_ChoXuat",
    LanCapNhatCuoi: now
  });

  auditLog_("CREATE_VAT_REQUEST", reqId, user, "SUCCESS", JSON.stringify({ orderId, vatAmount }));

  return { success: true, reqId, taxProfileId: profRes.taxProfileId, proofUrl };
}

function accountantUpdateVat_(payload) {
  const reqId = requiredString_(payload.reqId || payload.requestId || payload.MaYeuCau, "Thiếu mã yêu cầu VAT.");
  const status = String(payload.status || "2_DaXuat").trim();
  const accountantName = String(payload.accountantName || payload.user || "KeToan").trim();
  const now = nowString_();

  const shReq = getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const req = findObjectByField_(shReq, "MaYeuCau", reqId);
  if (!req) throw new Error("Không tìm thấy yêu cầu VAT: " + reqId);

  const orderId = String(req.MaDonHang || "").trim();
  const order = getOrderHeader_(orderId);

  if (status === "3_TuChoi_SuaLai") {
    const reason = requiredString_(payload.reason || payload.rejectReason || payload.LyDoTuChoi, "Nhập lý do từ chối.");
    updateObjectRow_(shReq, req.__row, {
      TrangThai: status,
      LyDoTuChoi: reason,
      KetoanXuLy: accountantName
    });
    if (order) {
      updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, {
        TrangThaiXuatHD: status,
        LanCapNhatCuoi: now
      });
    }
    return { success: true, reqId, status };
  }

  // Xuất thành công (2_DaXuat)
  const invNumber = requiredString_(payload.invoiceNumber || payload.SoHoaDonVAT, "Thiếu số hóa đơn.");
  const invSerial = requiredString_(payload.invoiceSerial || payload.KyHieuHD, "Thiếu ký hiệu hóa đơn.");
  const invDate = normalizeDateTime_(payload.invoiceDate || payload.NgayXuatHD) || now;

  let vatFileUrl = String(req.LinkFileHD_Drive || "");
  if (payload.vatFile) {
    vatFileUrl = resolveUploadedFileUrl_(
      payload.vatFile, "03_HoaDonDienTu_VAT",
      `${orderId}_VAT_${invNumber}`
    ) || vatFileUrl;
  }

  updateObjectRow_(shReq, req.__row, {
    TrangThai: "2_DaXuat",
    SoHoaDonVAT: invNumber,
    KyHieuHD: invSerial,
    NgayXuatHD: invDate,
    LinkFileHD_Drive: vatFileUrl,
    LyDoTuChoi: "",
    KetoanXuLy: accountantName
  });

  if (order) {
    const patch = { TrangThaiXuatHD: "2_DaXuat", LanCapNhatCuoi: now };
    if (vatFileUrl) patch.LinkHoaDonVAT = vatFileUrl;
    updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, patch);
  }

  auditLog_("ACCOUNTANT_UPDATE_VAT", reqId, accountantName, "SUCCESS", JSON.stringify({ invNumber, invSerial, vatFileUrl }));

  return { success: true, reqId, status: "2_DaXuat", vatFileUrl };
}

function clearNeedRecheck_(payload) {
  const orderId = requiredString_(payload.orderId || payload.MaDonHang, "Thiếu mã đơn hàng.");
  const order = getOrderHeader_(orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const now = nowString_();
  const user = String(payload.user || "Admin").trim();

  updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, {
    CanDoiSoatLai: false,
    LanCapNhatCuoi: now
  });

  writeOrderLog_(orderId, "CanDoiSoatLai", true, false, user, "CLEAR_RECHECK", "");
  auditLog_("CLEAR_NEED_RECHECK", orderId, user, "SUCCESS", "Đã xác nhận đối soát");

  return { success: true, orderId };
}

/**
 * ============================================================
 * 7. BUSINESS LOGIC: HANDOVER DEBT SLIPS (BAN GIAO NPP)
 * ============================================================
 */
