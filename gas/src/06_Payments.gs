/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Ghi nhận và phân bổ thanh toán.
 * Mục đích: Xử lý tiền khách thanh toán và chia một khoản thanh toán cho nhiều đơn.
 * Lưu ý quan trọng: Ghi nhận thanh toán ảnh hưởng trực tiếp đến số tiền còn nợ. Luôn thử trên dữ liệu mẫu.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Ghi nhận và phân bổ thanh toán.
 * Mục đích: Xử lý việc ghi nhận tiền khách thanh toán và chia một khoản thanh toán cho nhiều đơn.
 * Lưu ý quan trọng: Ghi nhận thanh toán ảnh hưởng trực tiếp đến số tiền còn nợ. Luôn thử trên dữ liệu mẫu.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * HƯỚNG DẪN ĐỌC FILE DÀNH CHO NGƯỜI MỚI
 * Tên phần: Ghi nhận và phân bổ thanh toán.
 * File này làm gì: Xử lý việc ghi nhận tiền khách thanh toán và chia một khoản thanh toán cho nhiều đơn hàng.
 * Khi nào cần mở: Đối chiếu tổng tiền trước và sau thao tác; bảo đảm không ghi nhận trùng.
 * CẢNH BÁO: Đặc biệt cẩn thận: ghi nhận thanh toán ảnh hưởng trực tiếp đến số tiền còn nợ. Luôn thử trên bản sao dữ liệu.
 * Quy tắc an toàn: Đây là mã nguồn backend đang được tách từ test.gs để dễ quản lý.
 * Không dán riêng file này vào một dự án GAS đang chạy và không xóa test.gs gốc.
 * Trước khi đưa thay đổi lên hệ thống thật, cần kiểm tra toàn bộ 13 file cùng nhau
 * trên một dự án Google Apps Script thử nghiệm và bản sao dữ liệu.
 * Nếu không hiểu một dòng mã, hãy giữ nguyên và hỏi người phụ trách trước khi sửa.
 */

/**
 * KV Debt & VAT V2.5 — 06_Payments
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function applyMultiOrderPayment_(payload) {
  const allocations = Array.isArray(payload.allocations) ? payload.allocations : [];
  const validAllocs = allocations
    .map(a => ({
      orderId: normalizeOrderId_(a.orderId || a.MaDonHang),
      amount: toNumber_(a.amount || a.SoTien)
    }))
    .filter(a => a.orderId && a.amount > 0);

  if (!validAllocs.length) {
    throw new Error("Vui lòng chọn ít nhất 1 đơn hàng/hóa đơn và nhập số tiền phân bổ > 0.");
  }
  if (validAllocs.length > CONFIG.MAX_MULTI_PAYMENT_ORDERS) {
    throw new Error(`Vượt giới hạn ${CONFIG.MAX_MULTI_PAYMENT_ORDERS} đơn thanh toán đồng thời.`);
  }

  const shHeader = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const shPayments = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const shAlloc = getSheet_(CONFIG.SHEET_NAMES.ALLOCATIONS);
  const shLogOrder = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);

  const now = nowString_();
  const user = String(payload.user || "Admin").trim();
  const method = String(payload.method || payload.paymentMethod || "ChuyenKhoan").trim();
  const note = String(payload.note || payload.paymentNote || "");
  const txId = newId_("PAY_MULTI");

  let proofUrl = "";
  if (payload.proofFile) {
    proofUrl = resolveUploadedFileUrl_(
      payload.proofFile, "02_ChungTu_ThanhToan",
      `${txId}_${sanitizeName_(payload.customerCode || "MULTI")}`
    );
  }

  const sumAllocated = roundMoney_(validAllocs.reduce((s, x) => s + x.amount, 0));
  const totalReceipt = toNumber_(payload.totalAmount) > 0 ? toNumber_(payload.totalAmount) : sumAllocated;
  const orderCodesStr = validAllocs.map(x => x.orderId).join(", ");

  appendRows_(shPayments, [[
    txId, orderCodesStr, now, totalReceipt, method, proofUrl,
    (note ? note + " | " : "") + `Phân bổ ${validAllocs.length} đơn: ${orderCodesStr}`, user
  ]]);

  const headerGrid = readSheetData_(shHeader);
  const headerMap = getHeaderMap_(shHeader);
  const orderRowMap = {};
  headerGrid.forEach((row, idx) => {
    const oId = normalizeOrderId_(row[headerMap["MaDonHang"]]);
    const hId = normalizeOrderId_(row[headerMap["MaHoaDon"]]);
    if (oId) orderRowMap[oId] = { rowIdx: idx, row: row };
    if (hId) orderRowMap[hId] = { rowIdx: idx, row: row };
  });

  const allocRows = [];
  const logRows = [];
  const processedOrders = [];

  validAllocs.forEach((al, i) => {
    const found = orderRowMap[al.orderId];
    if (!found) throw new Error("Không tìm thấy đơn hàng/hóa đơn: " + al.orderId);

    const r = found.row;
    const canonicId = String(r[headerMap["MaDonHang"]] || al.orderId).trim();
    const invId = String(r[headerMap["MaHoaDon"]] || "").trim();
    const oldPaid = toNumber_(r[headerMap["TienKhachDaTra"]]);
    const totalActual = toNumber_(r[headerMap["TongTienThucTe"]]);
    const newPaid = roundMoney_(oldPaid + al.amount);
    const newDebt = roundMoney_(totalActual - newPaid);

    r[headerMap["TienKhachDaTra"]] = newPaid;
    r[headerMap["TienConThieu"]] = newDebt;
    r[headerMap["HinhThucThanhToan"]] = method;
    r[headerMap["CanDoiSoatLai"]] = false;
    r[headerMap["LanCapNhatCuoi"]] = now;

    allocRows.push([
      `${newId_("PB")}_${i + 1}`, txId, canonicId, invId,
      al.amount, method, proofUrl, now, user
    ]);

    logRows.push([
      newId_("LOG"), now, "ThanhToan_NhieuHoaDon", canonicId, invId,
      `TienKhachDaTra (${txId})`, oldPaid, newPaid, al.amount, proofUrl, user
    ]);

    processedOrders.push({
      orderId: canonicId,
      invoiceId: invId,
      allocatedAmount: al.amount,
      newPaid: newPaid,
      newDebt: newDebt
    });
  });

  if (headerGrid.length > 0) {
    shHeader.getRange(2, 1, headerGrid.length, headerGrid[0].length).setValues(headerGrid);
  }
  if (allocRows.length > 0) appendRows_(shAlloc, allocRows);
  if (logRows.length > 0) appendRows_(shLogOrder, logRows);

  auditLog_("MULTI_ORDER_PAYMENT", txId, user, "SUCCESS", JSON.stringify({
    totalReceipt, sumAllocated, count: processedOrders.length
  }));

  return {
    success: true,
    txId: txId,
    totalReceiptAmount: totalReceipt,
    sumAllocated: sumAllocated,
    proofUrl: proofUrl,
    processedCount: processedOrders.length,
    processedOrders: processedOrders
  };
}

/**
 * ============================================================
 * 6. BUSINESS LOGIC: TAX PROFILES & VAT INVOICING WORKFLOW
 * ============================================================
 */

function getPaidAmount_(orderId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.PAYMENTS);
  const norm = normalizeOrderId_(orderId);
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return 0;
  const map = getHeaderMap_(sh);
  const orderCol = map["MaDonHang"], amountCol = map["SoTien"];
  if (orderCol === undefined || amountCol === undefined) return 0;
  const width = Math.abs(amountCol - orderCol) + 1;
  const startCol = Math.min(orderCol, amountCol) + 1;
  const values = sh.getRange(2, startCol, lastRow - 1, width).getValues();
  let total = 0;
  values.forEach(row => {
    const id = String(row[orderCol - (startCol - 1)] || "").trim();
    if (normalizeOrderId_(id) === norm) total += toNumber_(row[amountCol - (startCol - 1)]);
  });
  return roundMoney_(total);
}
