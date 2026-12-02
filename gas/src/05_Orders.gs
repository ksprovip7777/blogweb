/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Quản lý đơn hàng và dữ liệu tổng quan.
 * Mục đích: Xử lý thông tin đơn hàng, giao hàng và dữ liệu bảng điều khiển.
 * Lưu ý quan trọng: Không thay đổi quy tắc tính công nợ hoặc trạng thái đơn nếu chưa kiểm thử.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Quản lý đơn hàng và dữ liệu tổng quan.
 * Mục đích: Xử lý thông tin đơn hàng, giao hàng và dữ liệu tổng quan hiển thị trên bảng điều khiển.
 * Lưu ý quan trọng: Không thay đổi quy tắc tính công nợ hoặc trạng thái đơn nếu chưa kiểm thử.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * HƯỚNG DẪN ĐỌC FILE DÀNH CHO NGƯỜI MỚI
 * Tên phần: Quản lý đơn hàng và dữ liệu tổng quan.
 * File này làm gì: Xử lý thông tin đơn hàng, thông tin giao hàng và dữ liệu tổng quan hiển thị trên bảng điều khiển.
 * Khi nào cần mở: Kiểm tra số dư, trạng thái và dữ liệu hiển thị sau mỗi thay đổi.
 * CẢNH BÁO: Không thay đổi quy tắc tính công nợ hay cách cập nhật trạng thái đơn nếu chưa kiểm thử với dữ liệu mẫu.
 * Quy tắc an toàn: Đây là mã nguồn backend đang được tách từ test.gs để dễ quản lý.
 * Không dán riêng file này vào một dự án GAS đang chạy và không xóa test.gs gốc.
 * Trước khi đưa thay đổi lên hệ thống thật, cần kiểm tra toàn bộ 13 file cùng nhau
 * trên một dự án Google Apps Script thử nghiệm và bản sao dữ liệu.
 * Nếu không hiểu một dòng mã, hãy giữ nguyên và hỏi người phụ trách trước khi sửa.
 */

/**
 * KV Debt & VAT V2.5 — 05_Orders
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function saveDeliveryAndPayment_(payload) {
  const orderId = requiredString_(payload.orderId, "Thiếu mã đơn hàng.");
  const shHeader = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const shItems = getSheet_(CONFIG.SHEET_NAMES.ITEMS);
  const shPayments = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const shLogOrder = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM);

  const order = getOrderHeader_(orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const now = nowString_();
  const user = String(payload.user || "GiaoNhan").trim();
  const customerCode = String(order.MaKhachHang || "KH");
  const customerName = String(order.TenKhachHang || "KhachLe");

  let deliveryPhotoUrl = String(order.LinkAnhHoaDonGiao || "");
  if (payload.deliveryPhoto) {
    deliveryPhotoUrl = resolveUploadedFileUrl_(
      payload.deliveryPhoto, "01_HoaDonGiao_KyNhan",
      `${orderId}_${customerCode}_${customerName}`
    ) || deliveryPhotoUrl;
  }

  let paymentProofUrl = "";
  if (payload.paymentProof) {
    paymentProofUrl = resolveUploadedFileUrl_(
      payload.paymentProof, "02_ChungTu_ThanhToan",
      `${orderId}_${customerCode}_${customerName}`
    );
  }

  const items = getOrderItems_(orderId);
  const itemPatches = [];
  const itemLogRows = [];
  const updatedItemsMap = {};
  (payload.items || []).forEach(it => {
    const key = String(it.rowKey || it.RowKey || it.MaHang || "").trim();
    if (key) updatedItemsMap[key] = it;
  });

  let sumCalculatedActual = 0;
  let allDelivered = true;
  let anyDelivered = false;

  items.forEach(it => {
    const qtyDat = toNumber_(it.SoLuongDat);
    const unitPrice = toNumber_(it.DonGia);
    const oldDeliv = toNumber_(it.SoLuongThucGiao);
    const oldLineActual = toNumber_(it.ThanhTienThucTe);

    const match = updatedItemsMap[it.RowKey] || updatedItemsMap[it.MaHang];
    const newDeliv = match && match.deliveredQty !== undefined
      ? assertNonNegative_(match.deliveredQty, "SL giao món " + it.MaHang)
      : oldDeliv;
    const itemNote = match && match.note !== undefined ? String(match.note) : String(it.GhiChuHangHoa || "");

    const chuaGiao = Math.max(0, qtyDat - newDeliv);
    const lineTotal = roundMoney_(newDeliv * unitPrice);

    let itemStatus = "ChuaGiao";
    if (newDeliv <= 0) {
      itemStatus = "ChuaGiao";
      allDelivered = false;
    } else if (newDeliv < qtyDat) {
      itemStatus = "GiaoMotPhan";
      anyDelivered = true;
      allDelivered = false;
    } else {
      itemStatus = "DaGiaoDu";
      anyDelivered = true;
    }

    if (oldDeliv !== newDeliv || oldLineActual !== lineTotal) {
      itemLogRows.push([
        newId_("ITEMLOG"), now, "DELIVERY", orderId,
        it.MaHang || "", it.TenHang || "", "CHANGE_DELIVERY",
        oldDeliv, newDeliv, roundMoney_(oldDeliv * unitPrice), lineTotal,
        deliveryPhotoUrl || "", user || "SYSTEM"
      ]);
    }
    itemPatches.push({ rowNumber: it.__row, values: {
      SoLuongThucGiao: newDeliv, SoLuongChuaGiao: chuaGiao,
      ThanhTienThucTe: lineTotal, TrangThaiMon: itemStatus, GhiChuHangHoa: itemNote
    }});

    sumCalculatedActual += lineTotal;
  });

  updateObjectRows_(shItems, itemPatches);
  if (itemLogRows.length) appendRows_(shLogItem, itemLogRows);

  const finalTotalActual = payload.overrideTotalActual !== undefined &&
    payload.overrideTotalActual !== "" && payload.overrideTotalActual !== null
      ? assertNonNegative_(payload.overrideTotalActual, "Tổng tiền thực tế")
      : roundMoney_(sumCalculatedActual);

  const payAmount = toNumber_(payload.paymentAmount);
  const payMethod = String(payload.paymentMethod || "TienMat").trim();
  if (payAmount > 0) {
    const txId = newId_("PAY");
    appendRows_(shPayments, [[
      txId, orderId, now, payAmount, payMethod,
      paymentProofUrl, String(payload.paymentNote || ""), user
    ]]);
  }

  const totalPaidActual = roundMoney_(getPaidAmount_(orderId));
  const debtRemaining = roundMoney_(finalTotalActual - totalPaidActual);

  let deliveryStatus = "ChuaGiao";
  if (allDelivered && anyDelivered) deliveryStatus = "DaGiaoDu";
  else if (anyDelivered) deliveryStatus = "GiaoMotPhan";

  const requireVat = Boolean(payload.requireVat);
  const deliveryNote = String(payload.deliveryNote || "");

  const oldTotalActual = toNumber_(order.TongTienThucTe);
  const oldPaidActual = toNumber_(order.TienKhachDaTra);

  if (oldTotalActual !== finalTotalActual || oldPaidActual !== totalPaidActual || String(order.TrangThaiGiaoHang) !== deliveryStatus) {
    writeOrderLog_(
      orderId, "TongTienThucTe", oldTotalActual, finalTotalActual,
      user, "DELIVERY", deliveryPhotoUrl || paymentProofUrl
    );
  }

  const patchHeader = {
    TongTienThucTe: finalTotalActual,
    TienKhachDaTra: totalPaidActual,
    TienConThieu: debtRemaining,
    HinhThucThanhToan: payMethod,
    TrangThaiGiaoHang: deliveryStatus,
    DaXacNhanThucTe: true,
    CanDoiSoatLai: false,
    YeuCauXuatHD: requireVat,
    GhiChuGiaoHang: deliveryNote,
    LanCapNhatCuoi: now
  };
  if (deliveryPhotoUrl) patchHeader.LinkAnhHoaDonGiao = deliveryPhotoUrl;
  if (requireVat && String(order.TrangThaiXuatHD) === "0_ChuaYeuCau") {
    patchHeader.TrangThaiXuatHD = "1_ChoXuat";
  }

  updateObjectRow_(shHeader, order.__row, patchHeader);

  auditLog_("SAVE_DELIVERY_PAYMENT", orderId, user, "SUCCESS", JSON.stringify({
    totalActual: finalTotalActual, totalPaid: totalPaidActual, debtRemaining: debtRemaining
  }));

  return {
    success: true,
    orderId: orderId,
    totalActual: finalTotalActual,
    totalPaid: totalPaidActual,
    debtRemaining: debtRemaining,
    deliveryPhotoUrl: deliveryPhotoUrl,
    paymentProofUrl: paymentProofUrl
  };
}

/**
 * ============================================================
 * 5. BUSINESS LOGIC: MULTI ORDER SPLIT PAYMENT
 * ============================================================
 */

function getDashboardData_(query, filter, batchCode, offset, pageSize) {
  const cache = CacheService.getScriptCache();
  const version = PropertiesService.getScriptProperties().getProperty("KV_DASH_CACHE_VERSION") || "1";
  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
  const safeLimit = Math.min(CONFIG.MAX_SEARCH_RESULTS, Math.max(1, Math.floor(Number(pageSize) || CONFIG.DEFAULT_PAGE_SIZE)));
  const cacheInput = [version, String(query || "").trim().toLowerCase(), String(filter || "ALL"), String(batchCode || "").trim(), safeOffset, safeLimit].join("|");
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, cacheInput);
  const cacheKey = "KV_DASH_" + Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, "");
  try {
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (err) { console.warn("Dashboard cache read skipped:", err); }
  const result = buildDashboardData_(query, filter, batchCode, safeOffset, safeLimit);
  result.dataVersion = version;
  result.generatedAt = Date.now();
  try {
    const json = JSON.stringify(result);
    if (json.length <= 90000) cache.put(cacheKey, json, CONFIG.DASH_CACHE_TTL);
  } catch (err) { console.warn("Dashboard cache write skipped:", err); }
  return result;
}

function buildDashboardData_(query, filter, batchCode, offset, pageSize) {
  const shHeader = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const shVat = getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const shHandover = getSheet_(CONFIG.SHEET_NAMES.HANDOVER);

  const orders = readObjects_(shHeader);
  const vatRequests = readObjects_(shVat);
  const handovers = readObjects_(shHandover);

  const q = normalizeSearchText_(query);

  let stats = {
    totalOrders: 0,
    totalActualRevenue: 0,
    totalPaid: 0,
    totalDebt: 0,
    pendingVatCount: 0,
    recheckFlagCount: 0,
    handoverTotal: handovers.length,
    handoverPending: 0
  };

  handovers.forEach(h => {
    if (h.TrangThaiDoiSoat === "ChuaDoiSoat" || h.TrangThaiDoiSoat === "CHO_DOI_SOAT") {
      stats.handoverPending++;
    }
  });

  const normalized = orders.map(o => {
    const actual = toNumber_(o.TongTienThucTe);
    const paid = toNumber_(o.TienKhachDaTra);
    const debt = roundMoney_(actual - paid);
    const needRecheck = o.CanDoiSoatLai === true || String(o.CanDoiSoatLai).toLowerCase() === "true";
    const requireVat = o.YeuCauXuatHD === true || String(o.YeuCauXuatHD).toLowerCase() === "true";

    stats.totalOrders++;
    stats.totalActualRevenue = roundMoney_(stats.totalActualRevenue + actual);
    stats.totalPaid = roundMoney_(stats.totalPaid + paid);
    if (debt > 0) stats.totalDebt = roundMoney_(stats.totalDebt + debt);
    if (String(o.TrangThaiXuatHD) === "1_ChoXuat") stats.pendingVatCount++;
    if (needRecheck) stats.recheckFlagCount++;

    return {
      orderId: String(o.MaDonHang || ""),
      invoiceId: String(o.MaHoaDon || ""),
      orderDate: String(o.NgayDat || ""),
      modifiedDate: String(o.NgayCapNhatKV || ""),
      customerCode: String(o.MaKhachHang || ""),
      customerName: String(o.TenKhachHang || ""),
      phone: cleanPhonePlain_(o.DienThoai),
      address: String(o.DiaChi || ""),
      seller: String(o.NguoiBan || ""),
      channel: String(o.KenhBan || ""),
      statusKV: String(o.TrangThaiKV || ""),
      noteKV: String(o.GhiChuKV || ""),
      totalKV: toNumber_(o.TongTienKV),
      paidKV: toNumber_(o.KhachDaTraKV),
      totalActual: actual,
      totalPaid: paid,
      debtRemaining: debt,
      paymentMethod: String(o.HinhThucThanhToan || ""),
      deliveryStatus: String(o.TrangThaiGiaoHang || "ChuaGiao"),
      confirmedActual: Boolean(o.DaXacNhanThucTe),
      needRecheck: needRecheck,
      requireVat: requireVat,
      vatStatus: String(o.TrangThaiXuatHD || "0_ChuaYeuCau"),
      deliveryPhotoUrl: String(o.LinkAnhHoaDonGiao || ""),
      vatFileUrl: String(o.LinkHoaDonVAT || ""),
      deliveryNote: String(o.GhiChuGiaoHang || ""),
      lastUpdated: String(o.LanCapNhatCuoi || "")
    };
  });

  let filtered = normalized;
  if (q) {
    filtered = filtered.filter(o => normalizeSearchText_([
      o.orderId, o.invoiceId, o.customerName, o.customerCode, o.phone
    ].join(" ")).includes(q));
  }

  switch (String(filter || "ALL")) {
    case "DEBT":
      filtered = filtered.filter(o => o.debtRemaining > 0);
      break;
    case "PARTIAL_DELIVERY":
      filtered = filtered.filter(o => ["GiaoMotPhan", "ChuaGiao"].includes(o.deliveryStatus));
      break;
    case "NEED_RECHECK":
      filtered = filtered.filter(o => o.needRecheck);
      break;
    case "VAT_PENDING":
      filtered = filtered.filter(o => o.vatStatus === "1_ChoXuat");
      break;
  }

  const vatList = vatRequests.map(v => ({
    reqId: String(v.MaYeuCau || ""),
    orderId: String(v.MaDonHang || ""),
    taxProfileId: String(v.ID_PhapNhan || ""),
    entityType: String(v.LoaiDoiTuong || ""),
    taxCode: cleanPhonePlain_(v.MaSoThue_CCCD),
    companyName: String(v.TenDonVi || ""),
    address: String(v.DiaChiHoaDon || ""),
    email: String(v.EmailNhanHD || ""),
    vatAmount: toNumber_(v.GiaTriXuatVAT),
    status: String(v.TrangThai || ""),
    rejectReason: String(v.LyDoTuChoi || ""),
    invoiceNumber: String(v.SoHoaDonVAT || ""),
    invoiceSerial: String(v.KyHieuHD || ""),
    invoiceDate: String(v.NgayXuatHD || ""),
    vatFileUrl: String(v.LinkFileHD_Drive || ""),
    paymentProofUrl: String(v.LinkChungTuThanhToan || ""),
    createdAt: String(v.NgayTao || ""),
    requestedBy: String(v.NguoiYeuCau || ""),
    accountant: String(v.KetoanXuLy || "")
  }));

  const filteredHandovers = handovers
    .filter(h => !batchCode || String(h.MaBanGiao || "").trim() === String(batchCode).trim())
    .map(h => ({
      batchCode: String(h.MaBanGiao || ""),
      date: String(h.NgayPhieu || ""),
      slipCode: String(h.MaPhieu || ""),
      customerName: String(h.KhachHang || ""),
      amountNPP: toNumber_(h.SoTienNPP),
      actualAmount: toNumber_(h.SoTienThucTe),
      diff: toNumber_(h.ChenhLech),
      status: String(h.TrangThaiDoiSoat || "ChuaDoiSoat"),
      reason: String(h.LyDoDieuChinh || ""),
      proofUrl: String(h.LinkChungTuDrive || ""),
      deliverer: String(h.NguoiGiao || ""),
      deliveryDate: String(h.NgayGiao || "")
    }));

  return {
    success: true,
    stats: stats,
    orders: filtered.slice(offset, offset + pageSize),
    pagination: {
      offset: offset,
      limit: pageSize,
      total: filtered.length,
      hasMore: offset + pageSize < filtered.length,
      nextOffset: Math.min(offset + pageSize, filtered.length)
    },
    vatRequests: vatList.reverse(),
    handovers: filteredHandovers.reverse()
  };
}

function getOrderDetail_(orderId) {
  const normId = normalizeOrderId_(orderId);
  const order = getOrderHeader_(normId);
  if (!order) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const items = getOrderItems_(normId);
  const shPay = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const shVat = getSheet_(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const shProfiles = getSheet_(CONFIG.SHEET_NAMES.TAX_PROFILES);
  const shLogOrder = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM);

  const payments = readObjects_(shPay)
    .filter(x => normalizeOrderId_(x.MaDonHang).includes(normId))
    .map(p => ({
      txId: String(p.MaGiaoDich || ""),
      date: String(p.NgayThanhToan || ""),
      amount: toNumber_(p.SoTien),
      method: String(p.PhuongThuc || ""),
      proofUrl: String(p.LinkAnhChungTu || ""),
      note: String(p.GhiChu || ""),
      collector: String(p.NguoiThu || "")
    }));

  const vatRequests = readObjects_(shVat)
    .filter(x => normalizeOrderId_(x.MaDonHang) === normId)
    .map(v => ({
      reqId: String(v.MaYeuCau || ""),
      taxCode: cleanPhonePlain_(v.MaSoThue_CCCD),
      companyName: String(v.TenDonVi || ""),
      address: String(v.DiaChiHoaDon || ""),
      vatAmount: toNumber_(v.GiaTriXuatVAT),
      status: String(v.TrangThai || ""),
      rejectReason: String(v.LyDoTuChoi || ""),
      invoiceNumber: String(v.SoHoaDonVAT || ""),
      invoiceSerial: String(v.KyHieuHD || ""),
      vatFileUrl: String(v.LinkFileHD_Drive || ""),
      paymentProofUrl: String(v.LinkChungTuThanhToan || ""),
      createdAt: String(v.NgayTao || "")
    }));

  const taxProfiles = readObjects_(shProfiles)
    .filter(x => !order.MaKhachHang || String(x.MaKhachHang || "").trim() === String(order.MaKhachHang || "").trim())
    .map(p => ({
      id: String(p.ID_PhapNhan || ""),
      customerCode: String(p.MaKhachHang || ""),
      entityType: String(p.LoaiDoiTuong || ""),
      taxCode: cleanPhonePlain_(p.MaSoThue_CCCD),
      companyName: String(p.TenDonVi || ""),
      address: String(p.DiaChiHoaDon || ""),
      email: String(p.EmailNhanHD || ""),
      contactName: String(p.NguoiLienHe || ""),
      note: String(p.GhiChu || "")
    }));

  const logs = [];
  readObjects_(shLogOrder)
    .filter(x => normalizeOrderId_(x.MaDonHang) === normId)
    .forEach(l => {
      logs.push({
        time: String(l.ThoiGianGhi || ""),
        source: String(l.NguonCapNhat || ""),
        type: "DON",
        target: String(l.TruongThayDoi || ""),
        oldVal: String(l.GiaTriCu || ""),
        newVal: String(l.GiaTriMoi || ""),
        diff: String(l.ChenhLech || ""),
        proofUrl: String(l.LinkBangChung || ""),
        user: String(l.NguoiThaoTac || "")
      });
    });

  readObjects_(shLogItem)
    .filter(x => normalizeOrderId_(x.MaDonHang) === normId)
    .forEach(l => {
      logs.push({
        time: String(l.ThoiGianGhi || ""),
        source: String(l.NguonCapNhat || ""),
        type: "MAT_HANG",
        target: `${l.MaHang} - ${l.TenHang}`,
        oldVal: `SL: ${l.SL_Cu} | Tiền: ${l.ThanhTien_Cu}`,
        newVal: `SL: ${l.SL_Moi} | Tiền: ${l.ThanhTien_Moi}`,
        diff: String(l.LoaiBienDong || ""),
        proofUrl: String(l.LinkAnhXacNhan || ""),
        user: String(l.NguoiThaoTac || "")
      });
    });

  const actualTotal = toNumber_(order.TongTienThucTe);
  const alreadyPaid = toNumber_(order.TienKhachDaTra);
  const debtRemaining = roundMoney_(actualTotal - alreadyPaid);

  return {
    success: true,
    order: {
      orderId: String(order.MaDonHang || ""),
      invoiceId: String(order.MaHoaDon || ""),
      orderDate: String(order.NgayDat || ""),
      modifiedDate: String(order.NgayCapNhatKV || ""),
      customerCode: String(order.MaKhachHang || ""),
      customerName: String(order.TenKhachHang || ""),
      phone: cleanPhonePlain_(order.DienThoai),
      address: String(order.DiaChi || ""),
      seller: String(order.NguoiBan || ""),
      channel: String(order.KenhBan || ""),
      statusKV: String(order.TrangThaiKV || ""),
      noteKV: String(order.GhiChuKV || ""),
      totalKV: toNumber_(order.TongTienKV),
      paidKV: toNumber_(order.KhachDaTraKV),
      totalActual: actualTotal,
      totalPaid: alreadyPaid,
      debtRemaining: debtRemaining,
      paymentMethod: String(order.HinhThucThanhToan || ""),
      deliveryStatus: String(order.TrangThaiGiaoHang || "ChuaGiao"),
      confirmedActual: Boolean(order.DaXacNhanThucTe),
      needRecheck: order.CanDoiSoatLai === true || String(order.CanDoiSoatLai).toLowerCase() === "true",
      requireVat: order.YeuCauXuatHD === true || String(order.YeuCauXuatHD).toLowerCase() === "true",
      vatStatus: String(order.TrangThaiXuatHD || "0_ChuaYeuCau"),
      deliveryPhotoUrl: String(order.LinkAnhHoaDonGiao || ""),
      vatFileUrl: String(order.LinkHoaDonVAT || ""),
      deliveryNote: String(order.GhiChuGiaoHang || ""),
      lastUpdated: String(order.LanCapNhatCuoi || "")
    },
    items: items.map(it => ({
      rowKey: String(it.RowKey || ""),
      orderId: String(it.MaDonHang || ""),
      sku: String(it.MaHang || ""),
      itemName: String(it.TenHang || ""),
      unit: String(it.DVT || ""),
      orderedQty: toNumber_(it.SoLuongDat),
      deliveredQty: toNumber_(it.SoLuongThucGiao),
      undeliveredQty: toNumber_(it.SoLuongChuaGiao),
      unitPrice: toNumber_(it.DonGia),
      totalKV: toNumber_(it.ThanhTienKV),
      totalActual: toNumber_(it.ThanhTienThucTe),
      itemStatus: String(it.TrangThaiMon || "ChuaGiao"),
      note: String(it.GhiChuHangHoa || "")
    })),
    taxProfiles: taxProfiles,
    payments: payments,
    vatRequests: vatRequests,
    logs: logs.sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")))
  };
}

/**
 * ============================================================
 * 9. DRIVE, IDEMPOTENCY, AUDIT & DATA UTILS
 * ============================================================
 */
