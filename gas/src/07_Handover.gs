/**
 * KV Debt & VAT V2.5 — 07_Handover
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function importHandoverDebtSlips_(items, user) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error("Danh sách phiếu bàn giao trống.");
  }

  const sh = getSheet_(CONFIG.SHEET_NAMES.HANDOVER);
  const existing = readObjects_(sh);
  const index = {};
  existing.forEach(x => {
    const k = String(x.MaBanGiao || "").trim() + "__" + String(x.MaPhieu || "").trim();
    if (k !== "__") index[k] = x;
  });

  const now = nowString_();
  const toAppend = [];
  let added = 0;
  let updated = 0;

  items.forEach(it => {
    if (!it || typeof it !== "object") return;
    const batchCode = String(it.batchCode || it.MaBanGiao || "BAN_GIAO_TUAN").trim();
    const slipCode = String(it.slipCode || it.MaPhieu || "").trim();
    if (!batchCode || !slipCode) return;

    const amountNPP = toNumber_(it.amountNPP || it.SoTienNPP);
    const normDate = normalizeDateTime_(it.date || it.NgayPhieu);
    const normDelivDate = normalizeDateTime_(it.deliveryDate || it.NgayGiao);
    const k = batchCode + "__" + slipCode;

    const old = index[k];
    if (old) {
      const curActual = old.SoTienThucTe !== "" && old.SoTienThucTe !== null
        ? toNumber_(old.SoTienThucTe)
        : amountNPP;

      updateObjectRow_(sh, old.__row, {
        NgayPhieu: normDate || old.NgayPhieu,
        KhachHang: String(it.customerName || it.KhachHang || old.KhachHang || "").trim(),
        SoTienNPP: amountNPP,
        ChenhLech: roundMoney_(curActual - amountNPP),
        NguoiGiao: String(it.deliverer || it.NguoiGiao || old.NguoiGiao || "").trim(),
        NgayGiao: normDelivDate || old.NgayGiao
      });
      updated++;
    } else {
      toAppend.push([
        batchCode, normDate, slipCode,
        String(it.customerName || it.KhachHang || "").trim(),
        amountNPP,
        amountNPP, // Mặc định ban đầu khớp
        0,
        "ChuaDoiSoat",
        "", "",
        String(it.deliverer || it.NguoiGiao || user || "").trim(),
        normDelivDate, "", ""
      ]);
      added++;
    }
  });

  if (toAppend.length > 0) appendRows_(sh, toAppend);

  auditLog_("IMPORT_HANDOVER", "BATCH", user, "SUCCESS", JSON.stringify({ added, updated }));

  return { success: true, added, updated, syncedAt: now, user };
}

function reconcileHandoverSlip_(payload) {
  const slipCode = requiredString_(payload.slipCode || payload.MaPhieu, "Thiếu mã phiếu bàn giao.");
  const batchCode = String(payload.batchCode || payload.MaBanGiao || "").trim();
  const sh = getSheet_(CONFIG.SHEET_NAMES.HANDOVER);
  const rows = readObjects_(sh);

  const slip = rows.find(x =>
    String(x.MaPhieu || "").trim() === slipCode &&
    (!batchCode || String(x.MaBanGiao || "").trim() === batchCode)
  );

  if (!slip) throw new Error("Không tìm thấy phiếu bàn giao: " + slipCode);

  const amountNPP = toNumber_(slip.SoTienNPP);
  const actualAmount = payload.actualAmount !== undefined && payload.actualAmount !== ""
    ? assertNonNegative_(payload.actualAmount, "Số tiền thực tế")
    : amountNPP;
  const diff = roundMoney_(actualAmount - amountNPP);
  const reason = String(payload.reason || payload.LyDoDieuChinh || "").trim();
  const status = diff !== 0 || reason ? "DaDieuChinh" : "DaKhop";

  let proofUrl = String(slip.LinkChungTuDrive || "");
  if (payload.proofFile) {
    proofUrl = resolveUploadedFileUrl_(
      payload.proofFile, "04_ChungTu_DoiSoat_PhieuNo",
      `PHIEU_${slipCode}_${sanitizeName_(slip.KhachHang || "KH")}`
    ) || proofUrl;
  }

  const now = nowString_();
  const user = String(payload.user || "Admin").trim();

  updateObjectRow_(sh, slip.__row, {
    SoTienThucTe: actualAmount,
    ChenhLech: diff,
    TrangThaiDoiSoat: status,
    LyDoDieuChinh: reason,
    LinkChungTuDrive: proofUrl,
    NguoiDoiSoat: user,
    NgayDoiSoat: now
  });

  // Tự động đồng bộ số tiền thực tế sang đơn hàng tương ứng nếu khớp mã
  const order = getOrderHeader_(slipCode);
  if (order) {
    const paidNow = toNumber_(order.TienKhachDaTra);
    updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.HEADER), order.__row, {
      TongTienThucTe: actualAmount,
      TienConThieu: roundMoney_(actualAmount - paidNow),
      DaXacNhanThucTe: true,
      LanCapNhatCuoi: now
    });
  }

  if (diff !== 0) {
    writeOrderLog_(slipCode, "SoTienPhieuNo", amountNPP, actualAmount, user, "RECONCILE_HANDOVER", proofUrl);
  }

  auditLog_("RECONCILE_HANDOVER", slipCode, user, "SUCCESS", JSON.stringify({ amountNPP, actualAmount, diff, reason }));

  return { success: true, slipCode, amountNPP, actualAmount, diff, status, proofUrl };
}


/**
 * ============================================================
 * VERSIONED JSON SNAPSHOT ENGINE
 * Google Sheets remains the source of truth. Drive stores private,
 * immutable monthly shards; latest.json is switched only after a
 * complete build. A dirty marker prevents publishing a snapshot if
 * a business write occurred while the build was running.
 * ============================================================
 */
const KV_SNAPSHOT = Object.freeze({
  ROOT_FOLDER: "JSON_SNAPSHOTS",
  MANIFEST_FILE: "latest.json",
  SHARD_SIZE: 500,
  READ_BLOCK: 1000,
  DATASETS: [
    { key: "ORDERS", sheet: "DonHang_Header", dateField: "NgayDat" },
    { key: "PAYMENTS", sheet: "ChungTu_ThanhToan", dateField: "NgayThanhToan" },
    { key: "VAT_REQUESTS", sheet: "YeuCau_XuatHoaDon", dateField: "NgayTao" },
    { key: "HANDOVERS", sheet: "BanGiao_PhieuNo", dateField: "NgayPhieu" }
  ]
});
