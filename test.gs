/**
 * CẤU HÌNH HỆ THỐNG
 */
const CONFIG = {
  ROOT_FOLDER_NAME: "KV_QuanLy_CongNo_HoaDon_VAT",
  SHEET_NAMES: {
    HEADER: "DonHang_Header",
    ITEMS: "DonHang_Items",
    PAYMENTS: "ChungTu_ThanhToan",
    TAX_PROFILES: "DanhMuc_PhapNhanVAT",
    VAT_REQUESTS: "YeuCau_XuatHoaDon",
    LOG_ORDER: "LichSu_BienDong_Don",
    LOG_ITEM: "LichSu_BienDong_MatHang",
    HANDOVER: "BanGiao_PhieuNo"
  }
};

/**
 * KHỞI TẠO CẤU TRÚC SHEET VÀ THƯ MỤC DRIVE
 */
function setupSystem() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rootFolder = getOrCreateFolder_(DriveApp.getRootFolder(), CONFIG.ROOT_FOLDER_NAME);
  PropertiesService.getScriptProperties().setProperty("ROOT_FOLDER_ID", rootFolder.getId());

  const schemas = {
    [CONFIG.SHEET_NAMES.HEADER]: [
      "MaDonHang", "MaHoaDon", "NgayDat", "NgayCapNhatKV", "MaKhachHang", "TenKhachHang",
      "DienThoai", "DiaChi", "NguoiBan", "KenhBan", "TrangThaiKV", "GhiChuKV",
      "TongTienKV", "KhachDaTraKV", "TongTienThucTe", "TienKhachDaTra", "TienConThieu",
      "HinhThucThanhToan", "TrangThaiGiaoHang", "DaXacNhanThucTe", "CanDoiSoatLai",
      "YeuCauXuatHD", "TrangThaiXuatHD", "LinkAnhHoaDonGiao", "LinkHoaDonVAT",
      "GhiChuGiaoHang", "LanCapNhatCuoi"
    ],
    [CONFIG.SHEET_NAMES.ITEMS]: [
      "RowKey", "MaDonHang", "MaHang", "TenHang", "DVT",
      "SoLuongDat", "SoLuongThucGiao", "SoLuongChuaGiao",
      "DonGia", "ThanhTienKV", "ThanhTienThucTe", "TrangThaiMon", "GhiChuHangHoa"
    ],
    [CONFIG.SHEET_NAMES.PAYMENTS]: [
      "MaGiaoDich", "MaDonHang", "NgayThanhToan", "SoTien", "PhuongThuc",
      "LinkAnhChungTu", "GhiChu", "NguoiThu"
    ],
    [CONFIG.SHEET_NAMES.TAX_PROFILES]: [
      "ID_PhapNhan", "MaKhachHang", "LoaiDoiTuong", "MaSoThue_CCCD",
      "TenDonVi", "DiaChiHoaDon", "EmailNhanHD", "NguoiLienHe", "GhiChu", "NgayTao"
    ],
    [CONFIG.SHEET_NAMES.VAT_REQUESTS]: [
      "MaYeuCau", "MaDonHang", "ID_PhapNhan", "LoaiDoiTuong", "MaSoThue_CCCD",
      "TenDonVi", "DiaChiHoaDon", "EmailNhanHD", "GiaTriXuatVAT",
      "TrangThai", "LyDoTuChoi", "SoHoaDonVAT", "KyHieuHD", "NgayXuatHD",
      "LinkFileHD_Drive", "LinkChungTuThanhToan", "NgayTao", "NguoiYeuCau", "KetoanXuLy"
    ],
    [CONFIG.SHEET_NAMES.LOG_ORDER]: [
      "LogID", "ThoiGianGhi", "NguonCapNhat", "MaDonHang", "MaHoaDon",
      "TruongThayDoi", "GiaTriCu", "GiaTriMoi", "ChenhLech", "LinkBangChung", "NguoiThaoTac"
    ],
    [CONFIG.SHEET_NAMES.LOG_ITEM]: [
      "LogID", "ThoiGianGhi", "NguonCapNhat", "MaDonHang", "MaHang", "TenHang",
      "LoaiBienDong", "SL_Cu", "SL_Moi", "ThanhTien_Cu", "ThanhTien_Moi",
      "LinkAnhXacNhan", "NguoiThaoTac"
    ],
    [CONFIG.SHEET_NAMES.HANDOVER]: [
      "MaBanGiao", "NgayPhieu", "MaPhieu", "KhachHang", "SoTienNPP",
      "SoTienThucTe", "ChenhLech", "TrangThaiDoiSoat", "LyDoDieuChinh",
      "LinkChungTuDrive", "NguoiGiao", "NgayGiao", "NguoiDoiSoat", "NgayDoiSoat"
    ]
  };

  Object.keys(schemas).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
    }
    if (sh.getLastRow() === 0) {
      sh.appendRow(schemas[name]);
      sh.setFrozenRows(1);
    }
  });

  return { success: true, rootFolderId: rootFolder.getId() };
}

/**
 * ENTRY POINT GET & POST
 */
function doGet(e) {
  const params = (e && e.parameter) || {};
  const action = params.action || "ping";
  try {
    let result;
    if (action === "ping") {
      result = { success: true, message: "GAS API ready", time: new Date().toISOString() };
    } else if (action === "getDashboard") {
      result = getDashboardData_(params.q || "", params.filter || "ALL", params.batchCode || "");
    } else if (action === "getOrderDetail") {
      result = getOrderDetail_(params.orderId || "");
    } else {
      result = { success: false, error: "Unknown GET action: " + action };
    }
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ success: false, error: err.message });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const body = JSON.parse(raw);
    const action = body.action || "";
    let result;

    if (action === "importOrders") {
      result = importKiotVietOrders_(
        body.rows || [],
        body.sourceLabel || "Manual_KiotViet_Import",
        body.user || "Admin",
        Boolean(body.skipInitialLog)
      );
    } else if (action === "saveDeliveryAndPayment") {
      result = saveDeliveryAndPayment_(body);
    } else if (action === "saveTaxProfile") {
      result = saveTaxProfile_(body);
    } else if (action === "createVatRequest") {
      result = createVatRequest_(body);
    } else if (action === "accountantUpdateVat") {
      result = accountantUpdateVat_(body);
    } else if (action === "clearNeedRecheck") {
      result = clearNeedRecheck_(body);
    } else if (action === "importHandoverDebtSlips") {
      result = importHandoverDebtSlips_(body.items || [], body.user || "Admin");
    } else if (action === "reconcileHandoverSlip") {
      result = reconcileHandoverSlip_(body);
    } else if (action === "applyMultiOrderPayment") {
      result = applyMultiOrderPayment_(body);
    } else {
      result = { success: false, error: "Unknown POST action: " + action };
    }

    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ success: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

/**
 * 1. ĐỐI SOÁT PHIẾU NỢ DO CHỦ NPP BÀN GIAO
 */
function importHandoverDebtSlips_(items, user) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error("Danh sách phiếu nợ bàn giao trống.");
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CONFIG.SHEET_NAMES.HANDOVER);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.SHEET_NAMES.HANDOVER);
    sh.appendRow([
      "MaBanGiao", "NgayPhieu", "MaPhieu", "KhachHang", "SoTienNPP",
      "SoTienThucTe", "ChenhLech", "TrangThaiDoiSoat", "LyDoDieuChinh",
      "LinkChungTuDrive", "NguoiGiao", "NgayGiao", "NguoiDoiSoat", "NgayDoiSoat"
    ]);
    sh.setFrozenRows(1);
  }

  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  const data = lastRow > 1 ? sh.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];

  const keyToIndex = {};
  data.forEach((r, idx) => {
    const batch = String(r[0] || "").trim();
    const slip = String(r[2] || "").trim();
    if (batch && slip) {
      keyToIndex[batch + "__" + slip] = idx;
    }
  });

  const toAppend = [];
  let added = 0;
  let updated = 0;
  let hasUpdate = false;

  items.forEach(it => {
    if (!it || typeof it !== "object") return;

    const batchCode = String(it.batchCode || "BAN_GIAO_TUAN").trim();
    const slipCode = String(it.slipCode || "").trim();
    if (!batchCode || !slipCode) return;

    const amountNPP = toNumber_(it.amountNPP);
    const normDate = it.date ? (normalizeDateTime_(it.date) || String(it.date).trim()) : "";
    const normDelivDate = it.deliveryDate
      ? (normalizeDateTime_(it.deliveryDate) || String(it.deliveryDate).trim())
      : "";
    const k = batchCode + "__" + slipCode;

    if (Object.prototype.hasOwnProperty.call(keyToIndex, k)) {
      const idx = keyToIndex[k];
      const curRow = data[idx];
      const curActual = (curRow[5] !== "" && curRow[5] !== null && curRow[5] !== undefined)
        ? toNumber_(curRow[5])
        : amountNPP;

      curRow[1] = normDate || curRow[1] || "";
      curRow[3] = String(it.customerName || curRow[3] || "").trim();
      curRow[4] = amountNPP;
      curRow[6] = curActual - amountNPP;
      curRow[10] = String(it.deliverer || curRow[10] || "").trim();
      curRow[11] = normDelivDate || curRow[11] || "";

      hasUpdate = true;
      updated++;
    } else {
      toAppend.push([
        batchCode,
        normDate,
        slipCode,
        String(it.customerName || "").trim(),
        amountNPP,
        amountNPP,
        0,
        "ChuaDoiSoat",
        "",
        "",
        String(it.deliverer || "").trim(),
        normDelivDate,
        "",
        ""
      ]);
      added++;
    }
  });

  if (hasUpdate && data.length > 0) {
    sh.getRange(2, 1, data.length, lastCol).setValues(data);
  }

  if (toAppend.length > 0) {
    sh.getRange(sh.getLastRow() + 1, 1, toAppend.length, toAppend[0].length).setValues(toAppend);
  }

  return {
    success: true,
    added: added,
    updated: updated,
    syncedAt: nowStr,
    user: user || "Admin"
  };
}
function applyMultiOrderPayment_(payload) {
  const allocations = Array.isArray(payload.allocations) ? payload.allocations : [];
  const validAllocs = allocations
    .map(a => ({
      orderId: String(a.orderId || "").trim(),
      amount: toNumber_(a.amount)
    }))
    .filter(a => a.orderId && a.amount > 0);

  if (!validAllocs.length) {
    throw new Error("Vui lòng chọn ít nhất 1 đơn hàng/hóa đơn và số tiền phân bổ > 0.");
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  const shPayments = ss.getSheetByName(CONFIG.SHEET_NAMES.PAYMENTS);
  const shLogOrder = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ORDER);

  let shAlloc = ss.getSheetByName("PhanBo_ThanhToan");
  if (!shAlloc) {
    shAlloc = ss.insertSheet("PhanBo_ThanhToan");
    shAlloc.appendRow([
      "MaPhanBo", "MaGiaoDich", "MaDonHang", "MaHoaDon",
      "SoTienPhanBo", "PhuongThuc", "LinkAnhChungTu", "NgayPhanBo", "NguoiThaoTac"
    ]);
    shAlloc.setFrozenRows(1);
  }

  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  const user = String(payload.user || "Admin");
  const method = String(payload.method || "ChuyenKhoan");
  const note = String(payload.note || "");
  const txId = "PAY_MULTI_" + Utilities.getUuid().slice(0, 8);

  // 1. Lưu 1 ảnh chứng từ chung lên Google Drive
  let proofUrl = "";
  if (payload.proofFile && payload.proofFile.base64) {
    const folder = getOrderSubFolder_(
      txId,
      String(payload.customerCode || "MULTI"),
      String(payload.customerName || "ThanhToanNhieuDon"),
      "02_ChungTu_ThanhToan"
    );
    proofUrl = saveBase64File_(
      folder,
      payload.proofFile.fileName || (txId + "_" + Date.now() + ".jpg"),
      payload.proofFile.mimeType || "image/jpeg",
      payload.proofFile.base64
    );
  }

  const sumAllocated = validAllocs.reduce((acc, x) => acc + x.amount, 0);
  const totalReceiptAmount = toNumber_(payload.totalAmount) > 0 ? toNumber_(payload.totalAmount) : sumAllocated;
  const orderCodesList = validAllocs.map(x => x.orderId).join(", ");

  // 2. Ghi chứng từ tổng vào ChungTu_ThanhToan
  shPayments.appendRow([
    txId,
    orderCodesList,
    nowStr,
    totalReceiptAmount,
    method,
    proofUrl,
    (note ? note + " | " : "") + "Phân bổ " + validAllocs.length + " đơn: " + orderCodesList,
    user
  ]);

  // 3. Đọc DonHang_Header theo mảng để cập nhật nhanh nhiều đơn
  const numHeaderCols = shHeader.getLastColumn();
  const headerLastRow = shHeader.getLastRow();
  const headerGrid = headerLastRow > 1 ? shHeader.getRange(2, 1, headerLastRow - 1, numHeaderCols).getValues() : [];
  const orderRowMap = {};
  headerGrid.forEach((row, idx) => {
    const oId = String(row[0] || "").trim();
    const hId = String(row[1] || "").trim();
    if (oId) orderRowMap[oId] = idx;
    if (hId) orderRowMap[hId] = idx;
  });

  const allocRowsToAppend = [];
  const logRowsToAppend = [];
  let headerDirty = false;
  const processedOrders = [];

  validAllocs.forEach(al => {
    const hIdx = orderRowMap[al.orderId];
    if (hIdx === undefined) {
      throw new Error("Không tìm thấy đơn hàng/hóa đơn: " + al.orderId);
    }

    const hRow = headerGrid[hIdx];
    const canonicalOrderId = String(hRow[0] || al.orderId).trim();
    const invoiceId = String(hRow[1] || "").trim();
    const oldPaid = toNumber_(hRow[15]);
    const totalActual = toNumber_(hRow[14]);
    const newPaid = oldPaid + al.amount;
    const newDebt = totalActual - newPaid;

    hRow[15] = newPaid;
    hRow[16] = newDebt;
    hRow[17] = method;
    hRow[20] = false;
    hRow[26] = nowStr;
    headerDirty = true;

    allocRowsToAppend.push([
      "PB_" + Utilities.getUuid().slice(0, 8),
      txId,
      canonicalOrderId,
      invoiceId,
      al.amount,
      method,
      proofUrl,
      nowStr,
      user
    ]);

    logRowsToAppend.push([
      "LOG_" + Utilities.getUuid().slice(0, 8),
      nowStr,
      "ThanhToan_NhieuHoaDon",
      canonicalOrderId,
      invoiceId,
      "TienKhachDaTra (" + txId + ")",
      oldPaid,
      newPaid,
      al.amount,
      proofUrl,
      user
    ]);

    processedOrders.push({
      orderId: canonicalOrderId,
      invoiceId: invoiceId,
      allocatedAmount: al.amount,
      newPaid: newPaid,
      newDebt: newDebt
    });
  });

  if (headerDirty && headerGrid.length > 0) {
    shHeader.getRange(2, 1, headerGrid.length, numHeaderCols).setValues(headerGrid);
  }
  if (allocRowsToAppend.length > 0) {
    shAlloc.getRange(shAlloc.getLastRow() + 1, 1, allocRowsToAppend.length, allocRowsToAppend[0].length).setValues(allocRowsToAppend);
  }
  if (logRowsToAppend.length > 0) {
    shLogOrder.getRange(shLogOrder.getLastRow() + 1, 1, logRowsToAppend.length, logRowsToAppend[0].length).setValues(logRowsToAppend);
  }

  return {
    success: true,
    txId: txId,
    totalReceiptAmount: totalReceiptAmount,
    sumAllocated: sumAllocated,
    proofUrl: proofUrl,
    processedCount: processedOrders.length,
    processedOrders: processedOrders
  };
}
function reconcileHandoverSlip_(payload) {
  const batchCode = String(payload.batchCode || "").trim();
  const slipCode = String(payload.slipCode || "").trim();
  if (!slipCode) throw new Error("Thiếu mã phiếu nợ.");

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(CONFIG.SHEET_NAMES.HANDOVER);
  if (!sh || sh.getLastRow() < 2) throw new Error("Chưa có dữ liệu bảng BanGiao_PhieuNo.");

  const numRows = sh.getLastRow() - 1;
  const numCols = sh.getLastColumn();
  const grid = sh.getRange(2, 1, numRows, numCols).getValues();

  let targetRowNum = -1;
  let rowData = null;
  for (let i = 0; i < grid.length; i++) {
    const sameSlip = String(grid[i][2] || "").trim() === slipCode;
    const sameBatch = !batchCode || String(grid[i][0] || "").trim() === batchCode;
    if (sameSlip && sameBatch) {
      targetRowNum = i + 2;
      rowData = grid[i];
      break;
    }
  }
  if (targetRowNum === -1) throw new Error("Không tìm thấy phiếu " + slipCode);

  const amountNPP = toNumber_(rowData[4]);
  const actualAmount = payload.actualAmount !== undefined && payload.actualAmount !== ""
    ? toNumber_(payload.actualAmount)
    : amountNPP;
  const diff = actualAmount - amountNPP;
  const reason = String(payload.reason || "").trim();
  const status = diff !== 0 || reason ? "DaDieuChinh" : "DaKhop";

  let proofUrl = String(rowData[9] || "");
  if (payload.proofFile && payload.proofFile.base64) {
    const folder = getOrderSubFolder_(
      "PHIEU_" + slipCode,
      batchCode || "BAN_GIAO",
      String(rowData[3] || "KhachHang"),
      "04_ChungTu_DoiSoat_PhieuNo"
    );
    proofUrl = saveBase64File_(
      folder,
      payload.proofFile.fileName || ("PhieuNo_" + slipCode + "_" + Date.now() + ".jpg"),
      payload.proofFile.mimeType || "image/jpeg",
      payload.proofFile.base64
    );
  }

  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  const checker = String(payload.user || "Admin");

  sh.getRange(targetRowNum, 6).setValue(actualAmount);
  sh.getRange(targetRowNum, 7).setValue(diff);
  sh.getRange(targetRowNum, 8).setValue(status);
  sh.getRange(targetRowNum, 9).setValue(reason);
  if (proofUrl) sh.getRange(targetRowNum, 10).setValue(proofUrl);
  sh.getRange(targetRowNum, 13).setValue(checker);
  sh.getRange(targetRowNum, 14).setValue(nowStr);

  // Đồng bộ công nợ thực tế sang DonHang_Header nếu tìm thấy mã đơn tương ứng
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  if (shHeader && shHeader.getLastRow() > 1) {
    const hVals = shHeader.getRange(2, 1, shHeader.getLastRow() - 1, shHeader.getLastColumn()).getValues();
    for (let j = 0; j < hVals.length; j++) {
      const hOrderId = String(hVals[j][0] || "").trim();
      const hInvId = String(hVals[j][1] || "").trim();
      if (hOrderId === slipCode || hInvId === slipCode || hOrderId.endsWith(slipCode)) {
        const hRowNum = j + 2;
        const paidNow = toNumber_(hVals[j][15]);
        shHeader.getRange(hRowNum, 15).setValue(actualAmount);
        shHeader.getRange(hRowNum, 17).setValue(actualAmount - paidNow);
        shHeader.getRange(hRowNum, 20).setValue(true);
        shHeader.getRange(hRowNum, 27).setValue(nowStr);
        break;
      }
    }
  }

  const shLogOrder = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ORDER);
  if (shLogOrder && diff !== 0) {
    shLogOrder.appendRow([
      "LOG_" + Utilities.getUuid().slice(0, 8),
      nowStr,
      "DoiSoat_PhieuNo_NPP",
      slipCode,
      "",
      "SoTienPhieuNo",
      amountNPP,
      actualAmount,
      diff,
      proofUrl,
      checker
    ]);
  }

  return {
    success: true,
    slipCode: slipCode,
    amountNPP: amountNPP,
    actualAmount: actualAmount,
    diff: diff,
    status: status,
    proofUrl: proofUrl
  };
}

/**
 * 2. NHẬP DỮ LIỆU KIOTVIET & GHI LOG SỰ KHÁC BIỆT (DIFF ENGINE)
 */
function importKiotVietOrders_(rows, sourceLabel, user, skipInitialLog) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { success: false, error: "Không có dữ liệu dòng hàng để nhập." };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  const shItems = ss.getSheetByName(CONFIG.SHEET_NAMES.ITEMS);
  const shLogOrder = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ITEM);

  const grouped = {};
  rows.forEach(r => {
    const orderId = String(r["Mã đặt hàng"] || r.orderId || r["Mã hóa đơn"] || "").trim();
    if (!orderId) return;

    if (!grouped[orderId]) {
      const totalKV = toNumber_(
        r["Khách cần trả"] !== undefined && r["Khách cần trả"] !== ""
          ? r["Khách cần trả"]
          : (r["Tổng tiền hàng"] !== undefined && r["Tổng tiền hàng"] !== "" ? r["Tổng tiền hàng"] : r.totalKV)
      );
      const paidKV = toNumber_(r["Khách đã trả"] !== undefined ? r["Khách đã trả"] : r.paidKV);
      const cashKV = toNumber_(r["Tiền mặt"]);
      const transferKV = toNumber_(r["Chuyển khoản"]);

      let paymentMethodInit = "ChuaThanhToan";
      if (cashKV > 0 && transferKV > 0) paymentMethodInit = "KetHop";
      else if (transferKV > 0) paymentMethodInit = "ChuyenKhoan";
      else if (cashKV > 0 || paidKV > 0) paymentMethodInit = "TienMat";

      grouped[orderId] = {
        orderId: orderId,
        invoiceId: String(r["Mã hóa đơn"] || r.invoiceId || "").trim(),
        orderDate: normalizeDateTime_(r["Thời gian"] || r.orderDate),
        modifiedDate: normalizeDateTime_(r["Ngày cập nhật"] || r["Thời gian tạo"] || r["Thời gian"]),
        customerCode: String(r["Mã khách hàng"] || r.customerCode || "").trim(),
        customerName: String(r["Tên khách hàng"] || r.customerName || "").trim(),
        phone: cleanPhonePlain_(r["Điện thoại"] || r.phone),
        address: String(r["Địa chỉ (Khách hàng)"] || r.address || "").trim(),
        seller: String(r["Người nhận đặt"] || r["Người tạo"] || r.seller || "").trim(),
        channel: String(r["Kênh bán"] || r.channel || "Bán trực tiếp").trim(),
        statusKV: String(r["Trạng thái"] || r.statusKV || "").trim(),
        noteKV: String(r["Ghi chú"] || r.noteKV || "").trim(),
        totalKV: totalKV,
        paidKV: paidKV,
        paymentMethodInit: paymentMethodInit,
        items: []
      };
    }

    const sku = String(r["Mã hàng"] || r.sku || "").trim();
    const itemName = String(r["Tên hàng"] || r.itemName || "").trim();
    const qty = toNumber_(r["Số lượng"] || r.qty);
    const unitPrice = toNumber_(
      r["Giá bán"] !== undefined && r["Giá bán"] !== "" ? r["Giá bán"] : (r["Đơn giá"] || r.unitPrice)
    );
    const lineTotal = toNumber_(
      r["Thành tiền"] !== undefined && r["Thành tiền"] !== "" ? r["Thành tiền"] : (r.lineTotal || qty * unitPrice)
    );
    const unit = String(r["ĐVT"] || r.unit || "Chiếc").trim();
    const itemNote = String(r["Ghi chú hàng hóa"] || r.itemNote || "").trim();

    if (sku || itemName) {
      grouped[orderId].items.push({
        rowKey: orderId + "__" + (sku || itemName),
        sku: sku,
        itemName: itemName,
        unit: unit,
        qty: qty,
        unitPrice: unitPrice,
        lineTotal: lineTotal,
        itemNote: itemNote
      });
    }
  });

  const numHeaderCols = shHeader.getLastColumn();
  const headerLastRow = shHeader.getLastRow();
  const headerGrid = headerLastRow > 1 ? shHeader.getRange(2, 1, headerLastRow - 1, numHeaderCols).getValues() : [];
  const headerIndexMap = {};
  headerGrid.forEach((row, idx) => {
    const key = String(row[0] || "").trim();
    if (key) headerIndexMap[key] = idx;
  });

  const numItemCols = shItems.getLastColumn();
  const itemLastRow = shItems.getLastRow();
  const itemGrid = itemLastRow > 1 ? shItems.getRange(2, 1, itemLastRow - 1, numItemCols).getValues() : [];
  const itemIndexMap = {};
  itemGrid.forEach((row, idx) => {
    const key = String(row[0] || "").trim();
    if (key) itemIndexMap[key] = idx;
  });

  const newHeaderRows = [];
  const newItemRows = [];
  const newOrderLogs = [];
  const newItemLogs = [];

  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  let createdCount = 0;
  let updatedCount = 0;

  Object.keys(grouped).forEach(orderId => {
    const g = grouped[orderId];
    const existingIdx = headerIndexMap[orderId];

    if (existingIdx === undefined) {
      const tienConThieu = g.totalKV - g.paidKV;
      const isCompletedKV = g.statusKV.toLowerCase().indexOf("hoàn thành") !== -1;
      newHeaderRows.push([
        g.orderId,
        g.invoiceId,
        g.orderDate,
        g.modifiedDate,
        g.customerCode,
        g.customerName,
        g.phone ? "'" + g.phone : "",
        g.address,
        g.seller,
        g.channel,
        g.statusKV,
        g.noteKV,
        g.totalKV,
        g.paidKV,
        g.totalKV,
        g.paidKV,
        tienConThieu,
        g.paymentMethodInit,
        isCompletedKV ? "DaGiaoDu" : "ChuaGiao",
        false,
        false,
        false,
        "0_ChuaYeuCau",
        "",
        "",
        parseNoteHints_(g.noteKV),
        nowStr
      ]);
      headerIndexMap[orderId] = headerGrid.length + newHeaderRows.length - 1;
      createdCount++;

      if (!skipInitialLog) {
        newOrderLogs.push([
          "LOG_" + Utilities.getUuid().slice(0, 8),
          nowStr,
          sourceLabel,
          g.orderId,
          g.invoiceId,
          "TAO_DON_MOI",
          "",
          g.statusKV + " | Cần trả: " + g.totalKV + " | Đã trả: " + g.paidKV,
          g.totalKV,
          "",
          user
        ]);
      }

      g.items.forEach(it => {
        if (itemIndexMap[it.rowKey] === undefined) {
          newItemRows.push([
            it.rowKey,
            g.orderId,
            it.sku,
            it.itemName,
            it.unit,
            it.qty,
            0,
            it.qty,
            it.unitPrice,
            it.lineTotal,
            it.lineTotal,
            "ChuaGiao",
            it.itemNote
          ]);
          itemIndexMap[it.rowKey] = itemGrid.length + newItemRows.length - 1;
        }
      });
    } else {
      const oldRow = headerGrid[existingIdx];
      const oldInvoice = String(oldRow[1] || "");
      const oldStatusKV = String(oldRow[10] || "");
      const oldNoteKV = String(oldRow[11] || "");
      const oldTotalKV = toNumber_(oldRow[12]);
      const oldPaidKV = toNumber_(oldRow[13]);
      const daXacNhanThucTe = Boolean(oldRow[19]);

      const checks = [
        { field: "MaHoaDon", oldVal: oldInvoice, newVal: g.invoiceId, diff: "" },
        { field: "TrangThaiKV", oldVal: oldStatusKV, newVal: g.statusKV, diff: "" },
        { field: "GhiChuKV", oldVal: oldNoteKV, newVal: g.noteKV, diff: "" },
        { field: "TongTienKV", oldVal: oldTotalKV, newVal: g.totalKV, diff: g.totalKV - oldTotalKV },
        { field: "KhachDaTraKV", oldVal: oldPaidKV, newVal: g.paidKV, diff: g.paidKV - oldPaidKV }
      ];

      let orderChanged = false;
      checks.forEach(c => {
        if (String(c.oldVal) !== String(c.newVal)) {
          orderChanged = true;
          newOrderLogs.push([
            "LOG_" + Utilities.getUuid().slice(0, 8),
            nowStr,
            sourceLabel,
            g.orderId,
            g.invoiceId || oldInvoice,
            c.field,
            c.oldVal,
            c.newVal,
            c.diff,
            "",
            user
          ]);
        }
      });

      if (g.orderDate) oldRow[2] = g.orderDate;
      if (g.modifiedDate) oldRow[3] = g.modifiedDate;
      if (g.phone) oldRow[6] = "'" + g.phone;
      oldRow[1] = g.invoiceId || oldInvoice;
      oldRow[10] = g.statusKV;
      oldRow[11] = g.noteKV;
      oldRow[12] = g.totalKV;
      oldRow[13] = g.paidKV;
      oldRow[26] = nowStr;

      if (!daXacNhanThucTe) {
        const currentPaidActual = toNumber_(oldRow[15]);
        const newActualPaid = Math.max(currentPaidActual, g.paidKV);
        oldRow[14] = g.totalKV;
        oldRow[15] = newActualPaid;
        oldRow[16] = g.totalKV - newActualPaid;
        if (newActualPaid > 0 && String(oldRow[17]) === "ChuaThanhToan") {
          oldRow[17] = g.paymentMethodInit;
        }
      } else if (orderChanged) {
        oldRow[20] = true;
      }

      g.items.forEach(it => {
        const iIdx = itemIndexMap[it.rowKey];
        if (iIdx === undefined) {
          newItemRows.push([
            it.rowKey,
            g.orderId,
            it.sku,
            it.itemName,
            it.unit,
            it.qty,
            0,
            it.qty,
            it.unitPrice,
            it.lineTotal,
            it.lineTotal,
            "ChuaGiao",
            it.itemNote
          ]);
          itemIndexMap[it.rowKey] = itemGrid.length + newItemRows.length - 1;
          newItemLogs.push([
            "LOG_" + Utilities.getUuid().slice(0, 8),
            nowStr,
            sourceLabel,
            g.orderId,
            it.sku,
            it.itemName,
            "THEM_MAT_HANG",
            0,
            it.qty,
            0,
            it.lineTotal,
            "",
            user
          ]);
        } else {
          const iData = itemGrid[iIdx];
          const oldQtyDat = toNumber_(iData[5]);
          const oldDelivered = toNumber_(iData[6]);
          const oldLineKV = toNumber_(iData[9]);

          if (oldQtyDat !== it.qty || oldLineKV !== it.lineTotal) {
            newItemLogs.push([
              "LOG_" + Utilities.getUuid().slice(0, 8),
              nowStr,
              sourceLabel,
              g.orderId,
              it.sku,
              it.itemName,
              "SUA_DON_DAT_KV",
              oldQtyDat,
              it.qty,
              oldLineKV,
              it.lineTotal,
              "",
              user
            ]);
          }

          iData[5] = it.qty;
          iData[7] = Math.max(0, it.qty - oldDelivered);
          iData[8] = it.unitPrice;
          iData[9] = it.lineTotal;
          if (!daXacNhanThucTe) {
            iData[10] = it.qty * it.unitPrice;
          }
          if (it.itemNote) {
            iData[12] = it.itemNote;
          }
        }
      });

      if (orderChanged) updatedCount++;
    }
  });

  if (headerGrid.length > 0) {
    shHeader.getRange(2, 1, headerGrid.length, numHeaderCols).setValues(headerGrid);
  }
  if (newHeaderRows.length > 0) {
    shHeader.getRange(shHeader.getLastRow() + 1, 1, newHeaderRows.length, numHeaderCols).setValues(newHeaderRows);
  }

  if (itemGrid.length > 0) {
    shItems.getRange(2, 1, itemGrid.length, numItemCols).setValues(itemGrid);
  }
  if (newItemRows.length > 0) {
    shItems.getRange(shItems.getLastRow() + 1, 1, newItemRows.length, numItemCols).setValues(newItemRows);
  }

  if (newOrderLogs.length > 0) {
    shLogOrder.getRange(shLogOrder.getLastRow() + 1, 1, newOrderLogs.length, newOrderLogs[0].length).setValues(newOrderLogs);
  }
  if (newItemLogs.length > 0) {
    shLogItem.getRange(shLogItem.getLastRow() + 1, 1, newItemLogs.length, newItemLogs[0].length).setValues(newItemLogs);
  }

  return {
    success: true,
    createdOrders: createdCount,
    updatedOrders: updatedCount,
    diffLogsRecorded: newOrderLogs.length + newItemLogs.length
  };
}

/**
 * 3. LƯU GIAO HÀNG THỰC TẾ, ẢNH HÓA ĐƠN GIAO, THANH TOÁN & CÔNG NỢ
 */
function saveDeliveryAndPayment_(payload) {
  const orderId = String(payload.orderId || "").trim();
  if (!orderId) throw new Error("Thiếu mã đơn hàng.");

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  const shItems = ss.getSheetByName(CONFIG.SHEET_NAMES.ITEMS);
  const shPayments = ss.getSheetByName(CONFIG.SHEET_NAMES.PAYMENTS);
  const shLogOrder = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ITEM);

  const hRow = findRowByKey_(shHeader, 1, orderId);
  if (!hRow) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const headerData = shHeader.getRange(hRow, 1, 1, shHeader.getLastColumn()).getValues()[0];
  const customerCode = String(headerData[4] || "KH");
  const customerName = String(headerData[5] || "KhachLe");
  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  const user = payload.user || "GiaoNhan";

  let deliveryPhotoUrl = String(headerData[23] || "");
  if (payload.deliveryPhoto && payload.deliveryPhoto.base64) {
    const folder = getOrderSubFolder_(orderId, customerCode, customerName, "01_HoaDonGiao_KyNhan");
    deliveryPhotoUrl = saveBase64File_(
      folder,
      payload.deliveryPhoto.fileName || (orderId + "_HoaDonGiao_" + Date.now() + ".jpg"),
      payload.deliveryPhoto.mimeType || "image/jpeg",
      payload.deliveryPhoto.base64
    );
  }

  let paymentProofUrl = "";
  if (payload.paymentProof && payload.paymentProof.base64) {
    const folder = getOrderSubFolder_(orderId, customerCode, customerName, "02_ChungTu_ThanhToan");
    paymentProofUrl = saveBase64File_(
      folder,
      payload.paymentProof.fileName || (orderId + "_ChungTu_" + Date.now() + ".jpg"),
      payload.paymentProof.mimeType || "image/jpeg",
      payload.paymentProof.base64
    );
  }

  let tongTienThucGiao = 0;
  let allDelivered = true;
  let anyDelivered = false;

  const updatedItemsMap = {};
  (payload.items || []).forEach(it => {
    updatedItemsMap[String(it.rowKey)] = it;
  });

  const itemLastRow = shItems.getLastRow();
  if (itemLastRow > 1) {
    const allItemRows = shItems.getRange(2, 1, itemLastRow - 1, shItems.getLastColumn()).getValues();
    for (let i = 0; i < allItemRows.length; i++) {
      const rKey = String(allItemRows[i][0]);
      if (String(allItemRows[i][1]) === orderId) {
        const sheetRow = i + 2;
        const qtyDat = toNumber_(allItemRows[i][5]);
        const unitPrice = toNumber_(allItemRows[i][8]);
        const oldDelivered = toNumber_(allItemRows[i][6]);
        const oldLineActual = toNumber_(allItemRows[i][10]);

        const patch = updatedItemsMap[rKey];
        const newDelivered = patch ? toNumber_(patch.deliveredQty) : oldDelivered;
        const itemNote = patch && patch.note !== undefined ? String(patch.note) : String(allItemRows[i][12] || "");
        const chuaGiao = Math.max(0, qtyDat - newDelivered);
        const thanhTienThuc = newDelivered * unitPrice;

        let itemStatus = "ChuaGiao";
        if (newDelivered <= 0) {
          itemStatus = "ChuaGiao";
          allDelivered = false;
        } else if (newDelivered < qtyDat) {
          itemStatus = "GiaoMotPhan";
          anyDelivered = true;
          allDelivered = false;
        } else {
          itemStatus = "DaGiaoDu";
          anyDelivered = true;
        }

        if (oldDelivered !== newDelivered || oldLineActual !== thanhTienThuc) {
          shLogItem.appendRow([
            "LOG_" + Utilities.getUuid().slice(0, 8),
            nowStr,
            "Anh_XacNhan_GiaoHang",
            orderId,
            allItemRows[i][2],
            allItemRows[i][3],
            "CAP_NHAT_THUC_GIAO",
            oldDelivered,
            newDelivered,
            oldLineActual,
            thanhTienThuc,
            deliveryPhotoUrl,
            user
          ]);
        }

        shItems.getRange(sheetRow, 7).setValue(newDelivered);
        shItems.getRange(sheetRow, 8).setValue(chuaGiao);
        shItems.getRange(sheetRow, 11).setValue(thanhTienThuc);
        shItems.getRange(sheetRow, 12).setValue(itemStatus);
        shItems.getRange(sheetRow, 13).setValue(itemNote);

        tongTienThucGiao += thanhTienThuc;
      }
    }
  }

  const finalTotalActual =
    payload.overrideTotalActual !== undefined && payload.overrideTotalActual !== "" && payload.overrideTotalActual !== null
      ? toNumber_(payload.overrideTotalActual)
      : tongTienThucGiao;

  const payAmount = toNumber_(payload.paymentAmount);
  const payMethod = String(payload.paymentMethod || "TienMat");
  if (payAmount > 0) {
    const txId = "PAY_" + Utilities.getUuid().slice(0, 8);
    shPayments.appendRow([
      txId,
      orderId,
      nowStr,
      payAmount,
      payMethod,
      paymentProofUrl,
      String(payload.paymentNote || ""),
      user
    ]);
  }

  let sumPayments = 0;
  const pLastRow = shPayments.getLastRow();
  if (pLastRow > 1) {
    const pRows = shPayments.getRange(2, 1, pLastRow - 1, 4).getValues();
    pRows.forEach(pr => {
      if (String(pr[1]) === orderId) sumPayments += toNumber_(pr[3]);
    });
  }
  const totalPaidActual = sumPayments > 0 ? sumPayments : toNumber_(headerData[15]);
  const tienConThieu = finalTotalActual - totalPaidActual;

  let deliveryStatus = "ChuaGiao";
  if (allDelivered && anyDelivered) deliveryStatus = "DaGiaoDu";
  else if (anyDelivered) deliveryStatus = "GiaoMotPhan";

  const yeuCauVAT = Boolean(payload.requireVat);
  const noteDelivery = String(payload.deliveryNote || "");

  const oldTotalActual = toNumber_(headerData[14]);
  const oldPaidActual = toNumber_(headerData[15]);
  if (
    oldTotalActual !== finalTotalActual ||
    oldPaidActual !== totalPaidActual ||
    String(headerData[18]) !== deliveryStatus ||
    Boolean(headerData[20]) === true
  ) {
    shLogOrder.appendRow([
      "LOG_" + Utilities.getUuid().slice(0, 8),
      nowStr,
      "Anh_XacNhan_GiaoHang",
      orderId,
      String(headerData[1] || ""),
      "DOI_SOAT_THUC_TE",
      "Thực giao:" + oldTotalActual + " | Đã trả:" + oldPaidActual,
      "Thực giao:" + finalTotalActual + " | Đã trả:" + totalPaidActual + " | Thiếu:" + tienConThieu,
      finalTotalActual - oldTotalActual,
      deliveryPhotoUrl || paymentProofUrl,
      user
    ]);
  }

  shHeader.getRange(hRow, 15).setValue(finalTotalActual);
  shHeader.getRange(hRow, 16).setValue(totalPaidActual);
  shHeader.getRange(hRow, 17).setValue(tienConThieu);
  shHeader.getRange(hRow, 18).setValue(payMethod);
  shHeader.getRange(hRow, 19).setValue(deliveryStatus);
  shHeader.getRange(hRow, 20).setValue(true);
  shHeader.getRange(hRow, 21).setValue(false);
  shHeader.getRange(hRow, 22).setValue(yeuCauVAT);
  if (yeuCauVAT && String(headerData[22]) === "0_ChuaYeuCau") {
    shHeader.getRange(hRow, 23).setValue("1_ChoXuat");
  }
  if (deliveryPhotoUrl) shHeader.getRange(hRow, 24).setValue(deliveryPhotoUrl);
  shHeader.getRange(hRow, 26).setValue(noteDelivery);
  shHeader.getRange(hRow, 27).setValue(nowStr);

  return {
    success: true,
    orderId: orderId,
    totalActual: finalTotalActual,
    totalPaid: totalPaidActual,
    debtRemaining: tienConThieu,
    deliveryPhotoUrl: deliveryPhotoUrl,
    paymentProofUrl: paymentProofUrl
  };
}

/**
 * XÁC NHẬN ĐÃ ĐỐI SOÁT XONG KHI PHIẾU TẠM THAY ĐỔI
 */
function clearNeedRecheck_(payload) {
  const orderId = String(payload.orderId || "").trim();
  if (!orderId) throw new Error("Thiếu mã đơn hàng.");
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  const shLogOrder = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ORDER);
  const hRow = findRowByKey_(shHeader, 1, orderId);
  if (!hRow) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  const inv = String(shHeader.getRange(hRow, 2).getValue() || "");
  shHeader.getRange(hRow, 21).setValue(false);
  shHeader.getRange(hRow, 27).setValue(nowStr);

  shLogOrder.appendRow([
    "LOG_" + Utilities.getUuid().slice(0, 8),
    nowStr,
    "XacNhan_DoiSoat",
    orderId,
    inv,
    "CanDoiSoatLai",
    "TRUE",
    "FALSE",
    "",
    "",
    String(payload.user || "Admin")
  ]);

  return { success: true, orderId: orderId };
}

/**
 * 4. LƯU PHÁP NHÂN THUẾ (NHIỀU CÔNG TY/HỘ KD/CCCD CHO 1 KHÁCH)
 */
function saveTaxProfile_(payload) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(CONFIG.SHEET_NAMES.TAX_PROFILES);
  const customerId = String(payload.customerId || "").trim();
  const taxCode = String(payload.taxCode || "").trim();
  const companyName = String(payload.companyName || "").trim();
  const address = String(payload.address || "").trim();
  const email = String(payload.email || "").trim();
  const entityType = String(
    payload.entityType || (taxCode.replace(/\D/g, "").length === 12 ? "CaNhan_CCCD" : "DoanhNghiep")
  );

  if (!taxCode || !companyName || !address) {
    throw new Error("Vui lòng nhập đầy đủ MST/CCCD, Tên đơn vị/cá nhân và Địa chỉ hóa đơn.");
  }

  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][1]).trim() === customerId && String(rows[i][3]).trim() === taxCode) {
      const rowNum = i + 1;
      const id = String(rows[i][0]);
      sh.getRange(rowNum, 3).setValue(entityType);
      sh.getRange(rowNum, 5).setValue(companyName);
      sh.getRange(rowNum, 6).setValue(address);
      sh.getRange(rowNum, 7).setValue(email);
      sh.getRange(rowNum, 8).setValue(String(payload.contactName || rows[i][7] || ""));
      sh.getRange(rowNum, 9).setValue(String(payload.note || rows[i][8] || ""));
      return { success: true, taxProfileId: id, updated: true };
    }
  }

  const newId = "PN_" + Utilities.getUuid().slice(0, 8);
  sh.appendRow([
    newId,
    customerId,
    entityType,
    "'" + taxCode,
    companyName,
    address,
    email,
    String(payload.contactName || ""),
    String(payload.note || ""),
    Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss")
  ]);

  return { success: true, taxProfileId: newId, created: true };
}

/**
 * 5. TẠO LỆNH YÊU CẦU KẾ TOÁN XUẤT HÓA ĐƠN VAT
 */
function createVatRequest_(payload) {
  const orderId = String(payload.orderId || "").trim();
  if (!orderId) throw new Error("Thiếu mã đơn hàng.");

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  const shReq = ss.getSheetByName(CONFIG.SHEET_NAMES.VAT_REQUESTS);

  const hRow = findRowByKey_(shHeader, 1, orderId);
  if (!hRow) throw new Error("Không tìm thấy đơn hàng: " + orderId);

  const hData = shHeader.getRange(hRow, 1, 1, shHeader.getLastColumn()).getValues()[0];
  const customerCode = String(hData[4] || "KH");
  const customerName = String(hData[5] || "KhachLe");

  const profRes = saveTaxProfile_({
    customerId: customerCode,
    entityType: payload.entityType,
    taxCode: payload.taxCode,
    companyName: payload.companyName,
    address: payload.address,
    email: payload.email,
    contactName: payload.contactName,
    note: payload.taxNote
  });

  let proofUrl = String(payload.paymentProofUrl || "");
  if (payload.paymentProof && payload.paymentProof.base64) {
    const folder = getOrderSubFolder_(orderId, customerCode, customerName, "02_ChungTu_ThanhToan");
    proofUrl = saveBase64File_(
      folder,
      payload.paymentProof.fileName || (orderId + "_VAT_Proof_" + Date.now() + ".jpg"),
      payload.paymentProof.mimeType || "image/jpeg",
      payload.paymentProof.base64
    );
  }

  const reqId = "REQ_" + orderId + "_" + Utilities.formatDate(new Date(), "GMT+7", "yyyyMMddHHmmss");
  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  const vatAmount = toNumber_(
    payload.vatAmount !== undefined && payload.vatAmount !== "" ? payload.vatAmount : hData[14]
  );

  shReq.appendRow([
    reqId,
    orderId,
    profRes.taxProfileId,
    String(payload.entityType || ""),
    "'" + String(payload.taxCode || ""),
    String(payload.companyName || ""),
    String(payload.address || ""),
    String(payload.email || ""),
    vatAmount,
    "1_ChoXuat",
    "",
    "",
    "",
    "",
    "",
    proofUrl,
    nowStr,
    String(payload.user || "Sales"),
    ""
  ]);

  shHeader.getRange(hRow, 22).setValue(true);
  shHeader.getRange(hRow, 23).setValue("1_ChoXuat");
  shHeader.getRange(hRow, 27).setValue(nowStr);

  return { success: true, reqId: reqId, taxProfileId: profRes.taxProfileId, proofUrl: proofUrl };
}

/**
 * 6. KẾ TOÁN CẬP NHẬT HÓA ĐƠN ĐÃ XUẤT HOẶC TỪ CHỐI
 */
function accountantUpdateVat_(payload) {
  const reqId = String(payload.reqId || "").trim();
  if (!reqId) throw new Error("Thiếu mã yêu cầu xuất hóa đơn.");

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shReq = ss.getSheetByName(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);

  const reqRow = findRowByKey_(shReq, 1, reqId);
  if (!reqRow) throw new Error("Không tìm thấy yêu cầu: " + reqId);

  const reqData = shReq.getRange(reqRow, 1, 1, shReq.getLastColumn()).getValues()[0];
  const orderId = String(reqData[1]);
  const hRow = findRowByKey_(shHeader, 1, orderId);
  const hData = hRow ? shHeader.getRange(hRow, 1, 1, shHeader.getLastColumn()).getValues()[0] : null;
  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");

  const status = String(payload.status || "2_DaXuat");
  const accountantName = String(payload.accountantName || "KeToan");

  if (status === "3_TuChoi_SuaLai") {
    shReq.getRange(reqRow, 10).setValue("3_TuChoi_SuaLai");
    shReq.getRange(reqRow, 11).setValue(String(payload.rejectReason || "Sai thông tin xuất hóa đơn"));
    shReq.getRange(reqRow, 19).setValue(accountantName);
    if (hRow) {
      shHeader.getRange(hRow, 23).setValue("3_TuChoi_SuaLai");
      shHeader.getRange(hRow, 27).setValue(nowStr);
    }
    return { success: true, reqId: reqId, status: status };
  }

  let vatFileUrl = String(reqData[14] || "");
  if (payload.vatFile && payload.vatFile.base64) {
    const custCode = hData ? String(hData[4] || "KH") : "KH";
    const custName = hData ? String(hData[5] || "KhachLe") : "KhachLe";
    const folder = getOrderSubFolder_(orderId, custCode, custName, "03_HoaDonDienTu_VAT");
    vatFileUrl = saveBase64File_(
      folder,
      payload.vatFile.fileName || (orderId + "_VAT_" + (payload.invoiceNumber || Date.now()) + ".pdf"),
      payload.vatFile.mimeType || "application/pdf",
      payload.vatFile.base64
    );
  }

  shReq.getRange(reqRow, 10).setValue("2_DaXuat");
  shReq.getRange(reqRow, 11).setValue("");
  shReq.getRange(reqRow, 12).setValue(String(payload.invoiceNumber || ""));
  shReq.getRange(reqRow, 13).setValue(String(payload.invoiceSerial || ""));
  shReq.getRange(reqRow, 14).setValue(String(payload.invoiceDate || nowStr));
  shReq.getRange(reqRow, 15).setValue(vatFileUrl);
  shReq.getRange(reqRow, 19).setValue(accountantName);

  if (hRow) {
    shHeader.getRange(hRow, 23).setValue("2_DaXuat");
    if (vatFileUrl) shHeader.getRange(hRow, 25).setValue(vatFileUrl);
    shHeader.getRange(hRow, 27).setValue(nowStr);
  }

  return { success: true, reqId: reqId, status: "2_DaXuat", vatFileUrl: vatFileUrl };
}

/**
 * 7. TRUY VẤN DASHBOARD, CÔNG NỢ & DANH SÁCH BÀN GIAO
 */
function getDashboardData_(query, filterMode, batchFilter) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  const shVatReq = ss.getSheetByName(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const shHandover = ss.getSheetByName(CONFIG.SHEET_NAMES.HANDOVER);

  const hRows = shHeader.getDataRange().getValues();
  const q = String(query || "").trim().toLowerCase();

  let orders = [];
  let stats = {
    totalOrders: 0,
    totalActualRevenue: 0,
    totalPaid: 0,
    totalDebt: 0,
    pendingVatCount: 0,
    recheckFlagCount: 0,
    handoverTotal: 0,
    handoverPending: 0
  };

  for (let i = 1; i < hRows.length; i++) {
    const r = hRows[i];
    if (!r[0]) continue;

    const obj = {
      orderId: String(r[0]),
      invoiceId: String(r[1] || ""),
      orderDate: String(r[2] || ""),
      modifiedDate: String(r[3] || ""),
      customerCode: String(r[4] || ""),
      customerName: String(r[5] || ""),
      phone: cleanPhonePlain_(r[6]),
      address: String(r[7] || ""),
      seller: String(r[8] || ""),
      channel: String(r[9] || ""),
      statusKV: String(r[10] || ""),
      noteKV: String(r[11] || ""),
      totalKV: toNumber_(r[12]),
      paidKV: toNumber_(r[13]),
      totalActual: toNumber_(r[14]),
      totalPaid: toNumber_(r[15]),
      debtRemaining: toNumber_(r[16]),
      paymentMethod: String(r[17] || ""),
      deliveryStatus: String(r[18] || "ChuaGiao"),
      confirmedActual: Boolean(r[19]),
      needRecheck: Boolean(r[20]),
      requireVat: Boolean(r[21]),
      vatStatus: String(r[22] || "0_ChuaYeuCau"),
      deliveryPhotoUrl: String(r[23] || ""),
      vatFileUrl: String(r[24] || ""),
      deliveryNote: String(r[25] || ""),
      lastUpdated: String(r[26] || "")
    };

    stats.totalOrders++;
    stats.totalActualRevenue += obj.totalActual;
    stats.totalPaid += obj.totalPaid;
    if (obj.debtRemaining > 0) stats.totalDebt += obj.debtRemaining;
    if (obj.vatStatus === "1_ChoXuat") stats.pendingVatCount++;
    if (obj.needRecheck) stats.recheckFlagCount++;

    let passFilter = true;
    if (filterMode === "DEBT") passFilter = obj.debtRemaining > 0;
    else if (filterMode === "VAT_PENDING") passFilter = obj.vatStatus === "1_ChoXuat";
    else if (filterMode === "NEED_RECHECK") passFilter = obj.needRecheck === true;
    else if (filterMode === "PARTIAL_DELIVERY") {
      passFilter = obj.deliveryStatus === "GiaoMotPhan" || obj.deliveryStatus === "ChuaGiao";
    }

    let passSearch = true;
    if (q) {
      passSearch =
        obj.orderId.toLowerCase().indexOf(q) !== -1 ||
        obj.invoiceId.toLowerCase().indexOf(q) !== -1 ||
        obj.customerName.toLowerCase().indexOf(q) !== -1 ||
        obj.customerCode.toLowerCase().indexOf(q) !== -1 ||
        obj.phone.toLowerCase().indexOf(q) !== -1;
    }

    if (passFilter && passSearch) {
      orders.push(obj);
    }
  }

  // Danh sách yêu cầu VAT
  const vatRows = shVatReq.getDataRange().getValues();
  const vatRequests = [];
  for (let i = 1; i < vatRows.length; i++) {
    const vr = vatRows[i];
    if (!vr[0]) continue;
    vatRequests.push({
      reqId: String(vr[0]),
      orderId: String(vr[1]),
      taxProfileId: String(vr[2]),
      entityType: String(vr[3]),
      taxCode: cleanPhonePlain_(vr[4]),
      companyName: String(vr[5]),
      address: String(vr[6]),
      email: String(vr[7]),
      vatAmount: toNumber_(vr[8]),
      status: String(vr[9]),
      rejectReason: String(vr[10] || ""),
      invoiceNumber: String(vr[11] || ""),
      invoiceSerial: String(vr[12] || ""),
      invoiceDate: String(vr[13] || ""),
      vatFileUrl: String(vr[14] || ""),
      paymentProofUrl: String(vr[15] || ""),
      createdAt: String(vr[16] || ""),
      requestedBy: String(vr[17] || ""),
      accountant: String(vr[18] || "")
    });
  }

  // Danh sách phiếu bàn giao
  const handovers = [];
  if (shHandover && shHandover.getLastRow() > 1) {
    const hoRows = shHandover.getRange(2, 1, shHandover.getLastRow() - 1, shHandover.getLastColumn()).getValues();
    hoRows.forEach(hr => {
      if (!hr[0] && !hr[2]) return;
      const bCode = String(hr[0] || "").trim();
      const status = String(hr[7] || "ChuaDoiSoat");
      stats.handoverTotal++;
      if (status === "ChuaDoiSoat") stats.handoverPending++;

      if (!batchFilter || bCode === batchFilter) {
        handovers.push({
          batchCode: bCode,
          date: String(hr[1] || ""),
          slipCode: String(hr[2] || ""),
          customerName: String(hr[3] || ""),
          amountNPP: toNumber_(hr[4]),
          actualAmount: toNumber_(hr[5]),
          diff: toNumber_(hr[6]),
          status: status,
          reason: String(hr[8] || ""),
          proofUrl: String(hr[9] || ""),
          deliverer: String(hr[10] || ""),
          deliveryDate: String(hr[11] || "")
        });
      }
    });
  }

  return {
    success: true,
    stats: stats,
    orders: orders.slice(0, 200),
    vatRequests: vatRequests.reverse(),
    handovers: handovers.reverse()
  };
}

function getOrderDetail_(orderId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  const shItems = ss.getSheetByName(CONFIG.SHEET_NAMES.ITEMS);
  const shPayments = ss.getSheetByName(CONFIG.SHEET_NAMES.PAYMENTS);
  const shProfiles = ss.getSheetByName(CONFIG.SHEET_NAMES.TAX_PROFILES);
  const shVatReq = ss.getSheetByName(CONFIG.SHEET_NAMES.VAT_REQUESTS);
  const shLogOrder = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = ss.getSheetByName(CONFIG.SHEET_NAMES.LOG_ITEM);

  const hRow = findRowByKey_(shHeader, 1, orderId);
  if (!hRow) throw new Error("Không tìm thấy đơn: " + orderId);
  const r = shHeader.getRange(hRow, 1, 1, shHeader.getLastColumn()).getValues()[0];

  const order = {
    orderId: String(r[0]),
    invoiceId: String(r[1] || ""),
    orderDate: String(r[2] || ""),
    modifiedDate: String(r[3] || ""),
    customerCode: String(r[4] || ""),
    customerName: String(r[5] || ""),
    phone: cleanPhonePlain_(r[6]),
    address: String(r[7] || ""),
    seller: String(r[8] || ""),
    channel: String(r[9] || ""),
    statusKV: String(r[10] || ""),
    noteKV: String(r[11] || ""),
    totalKV: toNumber_(r[12]),
    paidKV: toNumber_(r[13]),
    totalActual: toNumber_(r[14]),
    totalPaid: toNumber_(r[15]),
    debtRemaining: toNumber_(r[16]),
    paymentMethod: String(r[17] || ""),
    deliveryStatus: String(r[18] || "ChuaGiao"),
    confirmedActual: Boolean(r[19]),
    needRecheck: Boolean(r[20]),
    requireVat: Boolean(r[21]),
    vatStatus: String(r[22] || "0_ChuaYeuCau"),
    deliveryPhotoUrl: String(r[23] || ""),
    vatFileUrl: String(r[24] || ""),
    deliveryNote: String(r[25] || ""),
    lastUpdated: String(r[26] || "")
  };

  const items = [];
  if (shItems.getLastRow() > 1) {
    shItems.getRange(2, 1, shItems.getLastRow() - 1, shItems.getLastColumn()).getValues().forEach(row => {
      if (String(row[1]) === orderId) {
        items.push({
          rowKey: String(row[0]),
          orderId: String(row[1]),
          sku: String(row[2]),
          itemName: String(row[3]),
          unit: String(row[4]),
          orderedQty: toNumber_(row[5]),
          deliveredQty: toNumber_(row[6]),
          undeliveredQty: toNumber_(row[7]),
          unitPrice: toNumber_(row[8]),
          totalKV: toNumber_(row[9]),
          totalActual: toNumber_(row[10]),
          itemStatus: String(row[11]),
          note: String(row[12] || "")
        });
      }
    });
  }

  const payments = [];
  if (shPayments.getLastRow() > 1) {
    shPayments.getRange(2, 1, shPayments.getLastRow() - 1, shPayments.getLastColumn()).getValues().forEach(row => {
      if (String(row[1]) === orderId) {
        payments.push({
          txId: String(row[0]),
          date: String(row[2]),
          amount: toNumber_(row[3]),
          method: String(row[4]),
          proofUrl: String(row[5] || ""),
          note: String(row[6] || ""),
          collector: String(row[7] || "")
        });
      }
    });
  }

  const taxProfiles = [];
  if (shProfiles.getLastRow() > 1) {
    shProfiles.getRange(2, 1, shProfiles.getLastRow() - 1, shProfiles.getLastColumn()).getValues().forEach(row => {
      if (!order.customerCode || String(row[1]) === order.customerCode) {
        taxProfiles.push({
          id: String(row[0]),
          customerCode: String(row[1]),
          entityType: String(row[2]),
          taxCode: cleanPhonePlain_(row[3]),
          companyName: String(row[4]),
          address: String(row[5]),
          email: String(row[6] || ""),
          contactName: String(row[7] || ""),
          note: String(row[8] || "")
        });
      }
    });
  }

  const vatRequests = [];
  if (shVatReq.getLastRow() > 1) {
    shVatReq.getRange(2, 1, shVatReq.getLastRow() - 1, shVatReq.getLastColumn()).getValues().forEach(row => {
      if (String(row[1]) === orderId) {
        vatRequests.push({
          reqId: String(row[0]),
          taxCode: cleanPhonePlain_(row[4]),
          companyName: String(row[5]),
          address: String(row[6]),
          vatAmount: toNumber_(row[8]),
          status: String(row[9]),
          rejectReason: String(row[10] || ""),
          invoiceNumber: String(row[11] || ""),
          invoiceSerial: String(row[12] || ""),
          vatFileUrl: String(row[14] || ""),
          paymentProofUrl: String(row[15] || ""),
          createdAt: String(row[16] || "")
        });
      }
    });
  }

  const logs = [];
  if (shLogOrder.getLastRow() > 1) {
    shLogOrder.getRange(2, 1, shLogOrder.getLastRow() - 1, shLogOrder.getLastColumn()).getValues().forEach(row => {
      if (String(row[3]) === orderId) {
        logs.push({
          time: String(row[1]),
          source: String(row[2]),
          type: "DON",
          target: String(row[5]),
          oldVal: String(row[6]),
          newVal: String(row[7]),
          diff: String(row[8]),
          proofUrl: String(row[9] || ""),
          user: String(row[10] || "")
        });
      }
    });
  }
  if (shLogItem.getLastRow() > 1) {
    shLogItem.getRange(2, 1, shLogItem.getLastRow() - 1, shLogItem.getLastColumn()).getValues().forEach(row => {
      if (String(row[3]) === orderId) {
        logs.push({
          time: String(row[1]),
          source: String(row[2]),
          type: "MAT_HANG",
          target: String(row[4]) + " - " + String(row[5]),
          oldVal: "SL:" + row[7] + " | Tiền:" + row[9],
          newVal: "SL:" + row[8] + " | Tiền:" + row[10],
          diff: String(row[6]),
          proofUrl: String(row[11] || ""),
          user: String(row[12] || "")
        });
      }
    });
  }

  return {
    success: true,
    order: order,
    items: items,
    payments: payments,
    taxProfiles: taxProfiles,
    vatRequests: vatRequests,
    logs: logs.reverse()
  };
}

/**
 * 8. HÀM CHUẨN HÓA DỮ LIỆU & DRIVE HELPER
 */
function normalizeDateTime_(val) {
  if (!val) return "";
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, "GMT+7", "yyyy-MM-dd HH:mm:ss");
  }
  const str = String(val).trim();
  if (!str) return "";

  const vnMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
  if (vnMatch) {
    const d = new Date(
      Number(vnMatch[3]),
      Number(vnMatch[2]) - 1,
      Number(vnMatch[1]),
      Number(vnMatch[4] || 0),
      Number(vnMatch[5] || 0),
      Number(vnMatch[6] || 0)
    );
    if (!isNaN(d.getTime())) {
      return Utilities.formatDate(d, "GMT+7", "yyyy-MM-dd HH:mm:ss");
    }
  }

  const rawNum = Number(str.replace(/\./g, "").replace(",", "."));
  if (!isNaN(rawNum) && rawNum > 20000 && rawNum < 70000) {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const d = new Date(excelEpoch.getTime() + rawNum * 86400000);
    return Utilities.formatDate(d, "GMT+7", "yyyy-MM-dd HH:mm:ss");
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, "GMT+7", "yyyy-MM-dd HH:mm:ss");
  }

  return str;
}

function cleanPhonePlain_(p) {
  if (p === null || p === undefined || p === "") return "";
  let s = String(p).trim();
  if (s.startsWith("'")) s = s.slice(1);
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, "");
  s = s.replace(/[^0-9]/g, "");
  if (!s) return "";
  if (s.length === 9 && !s.startsWith("0")) {
    s = "0" + s;
  }
  return s;
}

function parseNoteHints_(note) {
  const txt = String(note || "");
  const hints = [];
  const voucherMatch = txt.match(/voucher\s*([0-9]+(?:[.,][0-9]+)?\s*[k|tr|l]?)/i);
  if (voucherMatch) hints.push("Voucher: " + voucherMatch[1]);
  const remainMatch = txt.match(/còn\s*([0-9]+(?:[.,][0-9]+)?\s*(?:tr|k|đ)?)/i);
  if (remainMatch) hints.push("Ghi chú còn: " + remainMatch[1]);
  if (/bù|bể|vỡ|trả hàng|thiếu/i.test(txt)) hints.push("Có phát sinh bù/trả/thiếu");
  return hints.join(" | ");
}

function getOrderSubFolder_(orderId, customerCode, customerName, subFolderName) {
  const props = PropertiesService.getScriptProperties();
  let rootId = props.getProperty("ROOT_FOLDER_ID");
  const rootFolder = rootId
    ? DriveApp.getFolderById(rootId)
    : getOrCreateFolder_(DriveApp.getRootFolder(), CONFIG.ROOT_FOLDER_NAME);
  if (!rootId) props.setProperty("ROOT_FOLDER_ID", rootFolder.getId());

  const monthFolder = getOrCreateFolder_(rootFolder, Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM"));
  const safeCust = sanitizeName_(customerCode + "_" + customerName);
  const orderFolder = getOrCreateFolder_(monthFolder, sanitizeName_(orderId + "_" + safeCust));
  return getOrCreateFolder_(orderFolder, subFolderName);
}

function getOrCreateFolder_(parent, name) {
  const iter = parent.getFoldersByName(name);
  return iter.hasNext() ? iter.next() : parent.createFolder(name);
}

function saveBase64File_(folder, fileName, mimeType, base64Data) {
  const cleanBase64 = base64Data.indexOf(",") !== -1 ? base64Data.split(",")[1] : base64Data;
  const bytes = Utilities.base64Decode(cleanBase64);
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function findRowByKey_(sheet, colIndex, key) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const values = sheet.getRange(2, colIndex, lastRow - 1, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === String(key).trim()) {
      return i + 2;
    }
  }
  return null;
}

function toNumber_(v) {
  if (typeof v === "number") return isNaN(v) ? 0 : v;
  if (!v) return 0;
  const cleaned = String(v).replace(/[^0-9.-]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

function sanitizeName_(str) {
  return String(str || "ITEM").replace(/[\\/:*?"<>|]/g, "_").trim().slice(0, 80);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * DỌN DẸP SỬA LẠI ĐỊNH DẠNG DỮ LIỆU CŨ TRÊN SHEET
 */
function repairLegacySheetData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shHeader = ss.getSheetByName(CONFIG.SHEET_NAMES.HEADER);
  if (!shHeader || shHeader.getLastRow() < 2) return { success: true, fixedCells: 0 };

  const numRows = shHeader.getLastRow() - 1;
  const numCols = shHeader.getLastColumn();
  const grid = shHeader.getRange(2, 1, numRows, numCols).getValues();
  let fixedCount = 0;

  for (let i = 0; i < grid.length; i++) {
    const row = grid[i];
    if (!row[0]) continue;

    // Sửa cột NgayDat (2) và NgayCapNhatKV (3)
    [2, 3].forEach(colIdx => {
      const val = row[colIdx];
      if (val !== "" && val !== null && val !== undefined) {
        const str = String(val).trim();
        const dotCount = (str.match(/\./g) || []).length;
        if (dotCount >= 2 && /^[0-9.]+$/.test(str)) {
          row[colIdx] = "";
          fixedCount++;
        } else {
          const normDt = normalizeDateTime_(val);
          if (normDt && normDt !== str) {
            row[colIdx] = normDt;
            fixedCount++;
          }
        }
      }
    });

    // Sửa cột DienThoai (6)
    if (row[6] !== "" && row[6] !== null && row[6] !== undefined) {
      const cleanP = cleanPhonePlain_(row[6]);
      if (cleanP) {
        row[6] = "'" + cleanP;
        fixedCount++;
      }
    }
  }

  shHeader.getRange(2, 1, numRows, numCols).setValues(grid);
  shHeader.getRange(2, 7, numRows, 1).setNumberFormat("@");

  return { success: true, fixedCells: fixedCount };
}
