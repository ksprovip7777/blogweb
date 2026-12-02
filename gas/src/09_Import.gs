/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Nhập dữ liệu, tải tệp và hàng đợi.
 * Mục đích: Nhập dữ liệu từ tệp, lưu hàng đợi, thử lại khi lỗi và tải tệp minh chứng.
 * Lưu ý quan trọng: Không chạy lại lô nhập thật tùy tiện; có thể gây nhập trùng dữ liệu.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Nhập dữ liệu, tải tệp và hàng đợi xử lý.
 * Mục đích: Nhập dữ liệu từ tệp, chia công việc, lưu hàng đợi, thử lại khi lỗi và tải tệp minh chứng.
 * Lưu ý quan trọng: Không chạy lại lô nhập thật tùy tiện; có thể gây nhập trùng dữ liệu.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/*
 * HƯỚNG DẪN ĐỌC FILE DÀNH CHO NGƯỜI MỚI
 * Tên phần: Nhập dữ liệu, tải tệp và hàng đợi xử lý.
 * File này làm gì: Nhập dữ liệu từ tệp, chia công việc thành từng phần, lưu hàng đợi, thử lại khi lỗi và tải tệp minh chứng lên Drive.
 * Khi nào cần mở: Thử tệp nhỏ, tệp lỗi, tệp trùng và trường hợp chạy lại sau gián đoạn.
 * CẢNH BÁO: Không chạy lại một lô nhập thật tùy tiện. Cơ chế chống trùng và hàng đợi rất quan trọng để tránh nhập lặp.
 * Quy tắc an toàn: Đây là mã nguồn backend đang được tách từ test.gs để dễ quản lý.
 * Không dán riêng file này vào một dự án GAS đang chạy và không xóa test.gs gốc.
 * Trước khi đưa thay đổi lên hệ thống thật, cần kiểm tra toàn bộ 13 file cùng nhau
 * trên một dự án Google Apps Script thử nghiệm và bản sao dữ liệu.
 * Nếu không hiểu một dòng mã, hãy giữ nguyên và hỏi người phụ trách trước khi sửa.
 */

/**
 * KV Debt & VAT V2.5 — 09_Import
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function installImportQueueTrigger_() {
  const triggers = ScriptApp.getProjectTriggers();
  const workers = triggers.filter(t => t.getHandlerFunction() === "processImportQueue");
  // Chỉ duy trì một worker trigger để tránh chạy trùng và tiêu hao quota.
  workers.slice(1).forEach(t => ScriptApp.deleteTrigger(t));
  if (!workers.length) {
    ScriptApp.newTrigger("processImportQueue").timeBased().everyMinutes(1).create();
  }
}

function enqueueImportChunk_(body) {
  const rows = body.rows;
  if (!Array.isArray(rows) || !rows.length) throw new Error("Lô import không có dữ liệu.");
  if (rows.length > CONFIG.IMPORT_QUEUE_MAX_ROWS) {
    throw new Error("Mỗi lô hàng đợi tối đa " + CONFIG.IMPORT_QUEUE_MAX_ROWS + " dòng.");
  }

  const batchId = requiredString_(body.batchId, "Thiếu Batch ID.");
  const chunkIndex = Number(body.chunkIndex);
  const totalChunks = Number(body.totalChunks);
  if (batchId.length > 100 || !Number.isInteger(chunkIndex) || chunkIndex < 0 ||
      !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 10000 ||
      chunkIndex >= totalChunks) {
    throw new Error("Thông tin lô import không hợp lệ.");
  }

  // Chống tạo job/file trùng khi client mất phản hồi HTTP rồi gửi lại.
  // doPost giữ ScriptLock trong lúc dispatch nên thao tác kiểm tra + tạo job là tuần tự.
  const sh = getSheet_(CONFIG.SHEET_NAMES.IMPORT_QUEUE);
  const jobs = readObjects_(sh);
  const existing = jobs.find(j =>
    String(j.BatchID) === batchId && Number(j.ChunkIndex) === chunkIndex
  );
  if (existing) {
    if (Number(existing.TotalChunks) !== totalChunks ||
        Number(existing.RowsCount) !== rows.length) {
      throw new Error("Chunk ID đã tồn tại nhưng metadata không khớp. Không ghi đè dữ liệu đã nhận.");
    }
    return {
      success: true, queued: true, duplicate: true,
      batchId: batchId, jobId: String(existing.JobID),
      chunkIndex: chunkIndex, rows: rows.length, status: String(existing.Status)
    };
  }

  const payload = {
    batchId: batchId,
    chunkIndex: chunkIndex,
    totalChunks: totalChunks,
    rows: rows,
    sourceLabel: String(body.sourceLabel || "KiotViet_Import_V2").substring(0, 120),
    user: String(body.user || "Admin").substring(0, 120),
    skipInitialLog: Boolean(body.skipInitialLog)
  };
  const payloadJson = JSON.stringify(payload);
  if (payloadJson.length > 8 * 1024 * 1024) {
    throw new Error("Chunk dữ liệu quá lớn (trên 8MB). Hãy giảm số dòng mỗi lô.");
  }

  const jobId = newId_("IMP");
  const folder = getOrCreateFolder_(getRootFolder_(), "IMPORT_QUEUE");
  const file = folder.createFile(
    "IMPORT_" + batchId + "_" + chunkIndex + ".json",
    payloadJson,
    MimeType.PLAIN_TEXT
  );
  const now = nowString_();
  const rec = {
    BatchID: batchId,
    JobID: jobId,
    ChunkIndex: chunkIndex,
    TotalChunks: totalChunks,
    Status: "QUEUED",
    FileID: file.getId(),
    RowsCount: rows.length,
    CreatedAt: now,
    UpdatedAt: now,
    Attempts: 0,
    CreatedOrders: 0,
    UpdatedOrders: 0,
    Error: "",
    User: payload.user,
    SourceLabel: payload.sourceLabel,
    NextRetryAt: ""
  };
  try {
    appendRows_(sh, [rowFromObject_(rec, sh)]);
  } catch (err) {
    // Giữ payload để đối chiếu nếu thao tác ghi Sheets có kết quả không rõ.
    console.error("IMPORT QUEUE REGISTER ERROR:", jobId, err.stack || err);
    throw err;
  }
  return {
    success: true, queued: true, duplicate: false,
    batchId: batchId, jobId: jobId, chunkIndex: chunkIndex, rows: rows.length
  };
}

function retryImportBatch_(body) {
  const batchId = requiredString_(body.batchId, "Thiếu Batch ID.");
  const sh = getSheet_(CONFIG.SHEET_NAMES.IMPORT_QUEUE);
  const jobs = readObjects_(sh).filter(x => String(x.BatchID) === batchId);
  if (!jobs.length) throw new Error("Không tìm thấy batch import.");
  let reset = 0;
  jobs.forEach(job => {
    if (job.Status === "FAILED" || job.Status === "RETRY_WAIT") {
      updateObjectRow_(sh, job.__row, {
        Status: "QUEUED", Attempts: 0, UpdatedAt: nowString_(),
        Error: "", NextRetryAt: ""
      });
      reset++;
    }
  });
  return { success: true, batchId: batchId, requeuedChunks: reset };
}

function getImportBatchStatus_(batchId) {
  const sh = getSheet_(CONFIG.SHEET_NAMES.IMPORT_QUEUE);
  const jobs = readObjects_(sh).filter(x => String(x.BatchID) === String(batchId));
  if (!jobs.length) return { success: false, error: "Không tìm thấy batch import." };
  const counts = { QUEUED: 0, PROCESSING: 0, COMPLETED: 0, RETRY_WAIT: 0, FAILED: 0 };
  let createdOrders = 0, updatedOrders = 0, rows = 0;
  jobs.forEach(j => {
    counts[j.Status] = (counts[j.Status] || 0) + 1;
    createdOrders += toNumber_(j.CreatedOrders);
    updatedOrders += toNumber_(j.UpdatedOrders);
    rows += toNumber_(j.RowsCount);
  });
  return {
    success: true, batchId: batchId, totalChunks: jobs.length,
    totalRows: rows, counts: counts,
    completedChunks: counts.COMPLETED || 0,
    failedChunks: counts.FAILED || 0,
    pendingChunks: (counts.QUEUED || 0) + (counts.PROCESSING || 0) + (counts.RETRY_WAIT || 0),
    createdOrders: createdOrders, updatedOrders: updatedOrders,
    status: counts.FAILED ? "FAILED" : ((counts.COMPLETED === jobs.length) ? "COMPLETED" : "PROCESSING"),
    jobs: jobs.map(j => ({
      chunkIndex: Number(j.ChunkIndex), status: j.Status,
      rows: Number(j.RowsCount), error: j.Error || ""
    }))
  };
}

/**
 * Trigger worker: one chunk per invocation to stay well below GAS runtime.
 * A stale PROCESSING job is safe to replay because importOrders is an upsert
 * keyed by order ID and item RowKey.
 */

function processImportQueue() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return { skipped: true, reason: "LOCKED" };

  const startedAt = Date.now();
  const deadline = startedAt + 4 * 60 * 1000; // Chừa biên an toàn trước giới hạn runtime GAS.
  const maxJobsPerRun = 20;
  let processed = 0, completed = 0, retried = 0, failed = 0;
  let cacheChanged = false;

  try {
    const sh = getSheet_(CONFIG.SHEET_NAMES.IMPORT_QUEUE);
    const jobs = readObjects_(sh);
    for (let i = 0; i < jobs.length; i++) {
      if (Date.now() >= deadline || processed >= maxJobsPerRun) break;
      const job = jobs[i];
      const now = Date.now();
      let eligible = job.Status === "QUEUED";
      if (job.Status === "RETRY_WAIT") {
        const retryAt = job.NextRetryAt ? new Date(job.NextRetryAt).getTime() : 0;
        eligible = !retryAt || !Number.isFinite(retryAt) || retryAt <= now;
      } else if (job.Status === "PROCESSING") {
        const updated = new Date(job.UpdatedAt).getTime();
        eligible = !Number.isFinite(updated) || now - updated > 10 * 60 * 1000;
      }
      if (!eligible) continue;

      const row = job.__row;
      const attempts = toNumber_(job.Attempts) + 1;
      updateObjectRow_(sh, row, {
        Status: "PROCESSING", Attempts: attempts,
        UpdatedAt: nowString_(), Error: ""
      });
      processed++;

      try {
        const file = DriveApp.getFileById(String(job.FileID));
        const payload = JSON.parse(file.getBlob().getDataAsString("UTF-8"));
        const result = importKiotVietOrders_(
          payload.rows || [],
          payload.sourceLabel || job.SourceLabel || "KiotViet_Import_V2",
          payload.user || job.User || "Admin",
          Boolean(payload.skipInitialLog)
        );
        if (!result || result.success !== true) {
          throw new Error((result && result.error) || "Import chunk thất bại.");
        }

        updateObjectRow_(sh, row, {
          Status: "COMPLETED", UpdatedAt: nowString_(),
          CreatedOrders: toNumber_(result.createdOrders),
          UpdatedOrders: toNumber_(result.updatedOrders),
          Error: "", NextRetryAt: ""
        });
        try { file.setTrashed(true); }
        catch (cleanupErr) { console.warn("Queue payload cleanup:", cleanupErr); }
        completed++;
        cacheChanged = true;
      } catch (err) {
        const message = safeErrorMessage_(err);
        const shouldRetry = attempts < CONFIG.IMPORT_QUEUE_MAX_ATTEMPTS;
        const next = shouldRetry ? new Date(Date.now() + Math.pow(2, attempts) * 60000) : null;
        updateObjectRow_(sh, row, {
          Status: shouldRetry ? "RETRY_WAIT" : "FAILED",
          UpdatedAt: nowString_(), Error: message,
          NextRetryAt: next ? next.toISOString() : ""
        });
        if (shouldRetry) retried++; else failed++;
        console.error("IMPORT QUEUE JOB ERROR:", job.JobID, err.stack || err);
      }
    }

    if (cacheChanged) {
      PropertiesService.getScriptProperties().setProperty("KV_DASH_CACHE_VERSION", String(Date.now()));
      PropertiesService.getScriptProperties().setProperty("KV_SNAPSHOT_DIRTY_AT", String(Date.now()));
    }
    return {
      success: true, processed: processed, completed: completed,
      retryWait: retried, failed: failed,
      elapsedMs: Date.now() - startedAt,
      remainingJobs: readObjects_(sh).filter(j =>
        j.Status === "QUEUED" || j.Status === "RETRY_WAIT" || j.Status === "PROCESSING"
      ).length
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ============================================================
 * 3. BUSINESS LOGIC: IMPORT ORDERS FROM KIOTVIET
 * ============================================================
 */

function importKiotVietOrders_(rows, sourceLabel, user, skipInitialLog) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { success: false, error: "Danh sách dòng hàng rỗng." };
  }

  const shHeader = getSheet_(CONFIG.SHEET_NAMES.HEADER);
  const shItems = getSheet_(CONFIG.SHEET_NAMES.ITEMS);
  const shLogOrder = getSheet_(CONFIG.SHEET_NAMES.LOG_ORDER);
  const shLogItem = getSheet_(CONFIG.SHEET_NAMES.LOG_ITEM);

  const headerGrid = readSheetData_(shHeader);
  const headerMap = getHeaderMap_(shHeader);
  const orderRowIndex = {};
  headerGrid.forEach((row, idx) => {
    const id = normalizeOrderId_(row[headerMap["MaDonHang"]]);
    if (id) orderRowIndex[id] = { rowIdx: idx, data: row };
  });

  const itemGrid = readSheetData_(shItems);
  const itemMap = getHeaderMap_(shItems);
  const itemRowIndex = {};
  itemGrid.forEach((row, idx) => {
    const rKey = String(row[itemMap["RowKey"]] || "").trim();
    if (rKey) itemRowIndex[rKey] = { rowIdx: idx, data: row };
  });

  const grouped = {};
  rows.forEach(r => {
    if (!r) return;
    const orderId = normalizeOrderId_(
      r["Mã đặt hàng"] || r.orderId || r["Mã hóa đơn"] || r.invoiceId || ""
    );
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

  const newHeaders = [];
  const newItems = [];
  const headerPatches = [];
  const itemPatches = [];
  const orderLogs = [];
  const itemLogs = [];
  const now = nowString_();

  let createdOrders = 0;
  let updatedOrders = 0;
  let headerGridDirty = false;
  let itemGridDirty = false;

  Object.keys(grouped).forEach(orderId => {
    const g = grouped[orderId];
    const existing = orderRowIndex[orderId];

    if (!existing) {
      const tienConThieu = roundMoney_(g.totalKV - g.paidKV);
      const isCompleted = g.statusKV.toLowerCase().includes("hoàn thành");

      const headerObj = {
        MaDonHang: g.orderId,
        MaHoaDon: g.invoiceId,
        NgayDat: g.orderDate,
        NgayCapNhatKV: g.modifiedDate,
        MaKhachHang: g.customerCode,
        TenKhachHang: g.customerName,
        DienThoai: g.phone ? "'" + g.phone : "",
        DiaChi: g.address,
        NguoiBan: g.seller,
        KenhBan: g.channel,
        TrangThaiKV: g.statusKV,
        GhiChuKV: g.noteKV,
        TongTienKV: g.totalKV,
        KhachDaTraKV: g.paidKV,
        TongTienThucTe: g.totalKV,
        TienKhachDaTra: g.paidKV,
        TienConThieu: tienConThieu,
        HinhThucThanhToan: g.paymentMethodInit,
        TrangThaiGiaoHang: isCompleted ? "DaGiaoDu" : "ChuaGiao",
        DaXacNhanThucTe: false,
        CanDoiSoatLai: false,
        YeuCauXuatHD: false,
        TrangThaiXuatHD: "0_ChuaYeuCau",
        LinkAnhHoaDonGiao: "",
        LinkHoaDonVAT: "",
        GhiChuGiaoHang: parseNoteHints_(g.noteKV),
        LanCapNhatCuoi: now
      };

      newHeaders.push(rowFromObject_(headerObj, shHeader));
      createdOrders++;

      if (!skipInitialLog) {
        orderLogs.push([
          newId_("LOG"), now, sourceLabel, g.orderId, g.invoiceId,
          "TAO_DON_MOI", "", `${g.statusKV} | Cần trả: ${g.totalKV} | Đã trả: ${g.paidKV}`,
          g.totalKV, "", user
        ]);
      }

      g.items.forEach(it => {
        newItems.push([
          it.rowKey, g.orderId, it.sku, it.itemName, it.unit,
          it.qty, 0, it.qty, it.unitPrice, it.lineTotal, it.lineTotal,
          "ChuaGiao", it.itemNote
        ]);
      });
    } else {
      const r = existing.data;
      const oldInvoice = String(r[headerMap["MaHoaDon"]] || "");
      const oldStatusKV = String(r[headerMap["TrangThaiKV"]] || "");
      const oldNoteKV = String(r[headerMap["GhiChuKV"]] || "");
      const oldTotalKV = toNumber_(r[headerMap["TongTienKV"]]);
      const oldPaidKV = toNumber_(r[headerMap["KhachDaTraKV"]]);
      const daXacNhanThucTe = Boolean(r[headerMap["DaXacNhanThucTe"]]);

      const diffChecks = [
        { field: "MaHoaDon", oldVal: oldInvoice, newVal: g.invoiceId, diff: "" },
        { field: "TrangThaiKV", oldVal: oldStatusKV, newVal: g.statusKV, diff: "" },
        { field: "GhiChuKV", oldVal: oldNoteKV, newVal: g.noteKV, diff: "" },
        { field: "TongTienKV", oldVal: oldTotalKV, newVal: g.totalKV, diff: roundMoney_(g.totalKV - oldTotalKV) },
        { field: "KhachDaTraKV", oldVal: oldPaidKV, newVal: g.paidKV, diff: roundMoney_(g.paidKV - oldPaidKV) }
      ];

      let orderModified = false;
      diffChecks.forEach(c => {
        if (String(c.oldVal) !== String(c.newVal)) {
          orderModified = true;
          orderLogs.push([
            newId_("LOG"), now, sourceLabel, g.orderId, g.invoiceId || oldInvoice,
            c.field, c.oldVal, c.newVal, c.diff, "", user
          ]);
        }
      });

      if (g.orderDate) r[headerMap["NgayDat"]] = g.orderDate;
      if (g.modifiedDate) r[headerMap["NgayCapNhatKV"]] = g.modifiedDate;
      if (g.phone) r[headerMap["DienThoai"]] = "'" + g.phone;
      r[headerMap["MaHoaDon"]] = g.invoiceId || oldInvoice;
      r[headerMap["TrangThaiKV"]] = g.statusKV;
      r[headerMap["GhiChuKV"]] = g.noteKV;
      r[headerMap["TongTienKV"]] = g.totalKV;
      r[headerMap["KhachDaTraKV"]] = g.paidKV;
      r[headerMap["LanCapNhatCuoi"]] = now;
      headerGridDirty = true;

      if (!daXacNhanThucTe) {
        const curPaid = toNumber_(r[headerMap["TienKhachDaTra"]]);
        const newPaid = Math.max(curPaid, g.paidKV);
        r[headerMap["TongTienThucTe"]] = g.totalKV;
        r[headerMap["TienKhachDaTra"]] = newPaid;
        r[headerMap["TienConThieu"]] = roundMoney_(g.totalKV - newPaid);
        if (newPaid > 0 && String(r[headerMap["HinhThucThanhToan"]]) === "ChuaThanhToan") {
          r[headerMap["HinhThucThanhToan"]] = g.paymentMethodInit;
        }
      } else if (orderModified) {
        r[headerMap["CanDoiSoatLai"]] = true;
      }

      g.items.forEach(it => {
        const itExisting = itemRowIndex[it.rowKey];
        if (!itExisting) {
          newItems.push([
            it.rowKey, g.orderId, it.sku, it.itemName, it.unit,
            it.qty, 0, it.qty, it.unitPrice, it.lineTotal, it.lineTotal,
            "ChuaGiao", it.itemNote
          ]);
          itemLogs.push([
            newId_("ITEMLOG"), now, sourceLabel, g.orderId, it.sku, it.itemName,
            "THEM_MAT_HANG", 0, it.qty, 0, it.lineTotal, "", user
          ]);
        } else {
          const ir = itExisting.data;
          const oldQtyDat = toNumber_(ir[itemMap["SoLuongDat"]]);
          const oldDeliv = toNumber_(ir[itemMap["SoLuongThucGiao"]]);
          const oldLineKV = toNumber_(ir[itemMap["ThanhTienKV"]]);

          if (oldQtyDat !== it.qty || oldLineKV !== it.lineTotal) {
            itemLogs.push([
              newId_("ITEMLOG"), now, sourceLabel, g.orderId, it.sku, it.itemName,
              "SUA_DON_DAT_KV", oldQtyDat, it.qty, oldLineKV, it.lineTotal, "", user
            ]);
          }

          ir[itemMap["SoLuongDat"]] = it.qty;
          ir[itemMap["SoLuongChuaGiao"]] = Math.max(0, it.qty - oldDeliv);
          ir[itemMap["DonGia"]] = it.unitPrice;
          ir[itemMap["ThanhTienKV"]] = it.lineTotal;
          if (!daXacNhanThucTe) {
            ir[itemMap["ThanhTienThucTe"]] = roundMoney_(it.qty * it.unitPrice);
          }
          if (it.itemNote) {
            ir[itemMap["GhiChuHangHoa"]] = it.itemNote;
          }
          itemPatches.push({ rowNumber: itExisting.rowIdx + 2, values: objectFromRow_(ir, itemMap) });
          itemGridDirty = true;
        }
      });

      headerPatches.push({ rowNumber: existing.rowIdx + 2, values: objectFromRow_(r, headerMap) });
      if (orderModified) updatedOrders++;
    }
  });

  if (headerPatches.length) updateObjectRows_(shHeader, headerPatches);
  if (newHeaders.length > 0) {
    appendRows_(shHeader, newHeaders);
  }

  if (itemPatches.length) updateObjectRows_(shItems, itemPatches);
  if (newItems.length > 0) {
    appendRows_(shItems, newItems);
  }

  if (orderLogs.length > 0) appendRows_(shLogOrder, orderLogs);
  if (itemLogs.length > 0) appendRows_(shLogItem, itemLogs);

  auditLog_("IMPORT_ORDERS", sourceLabel, user, "SUCCESS", JSON.stringify({
    totalRows: rows.length, createdOrders, updatedOrders,
    diffLogs: orderLogs.length + itemLogs.length
  }));

  return {
    success: true,
    createdOrders: createdOrders,
    updatedOrders: updatedOrders,
    diffLogsRecorded: orderLogs.length + itemLogs.length
  };
}

/**
 * ============================================================
 * 4. BUSINESS LOGIC: SAVE DELIVERY, INDIVIDUAL PAYMENT & FILES
 * ============================================================
 */

function processIdempotentUploadRequest_(body) {
  const requestId = String(body.requestId || body.idempotencyKey || "").trim();
  if (!requestId) return uploadEvidence_(body);
  if (requestId.length > 150) throw new Error("Request ID không hợp lệ.");

  const lock = LockService.getScriptLock();
  let rowNumber = 0;
  lock.waitLock(CONFIG.LOCK_TIMEOUT);
  try {
    const sh = getSheet_(CONFIG.SHEET_NAMES.IDEMPOTENCY);
    const existing = findObjectByField_(sh, "RequestID", requestId);
    if (existing) {
      if (existing.Action !== body.action) throw new Error("Request ID đã được dùng cho action khác.");
      if (existing.Status === "SUCCESS") return JSON.parse(existing.ResultJSON || "{}");
      if (existing.Status === "PROCESSING") {
        const age = Date.now() - new Date(existing.CreatedAt).getTime();
        if (Number.isFinite(age) && age < 10 * 60 * 1000) {
          throw new Error("File đang được upload. Vui lòng đợi hoặc kiểm tra lại.");
        }
      }
      rowNumber = existing.__row;
      updateObjectRow_(sh, rowNumber, {
        RequestID: requestId, Action: body.action, Status: "PROCESSING",
        CreatedAt: nowString_(), ResultJSON: "{}"
      });
    } else {
      const rec = { RequestID: requestId, Action: body.action, Status: "PROCESSING", CreatedAt: nowString_(), ResultJSON: "{}" };
      appendRows_(sh, [rowFromObject_(rec, sh)]);
      rowNumber = sh.getLastRow();
    }
  } finally {
    lock.releaseLock();
  }

  try {
    const result = uploadEvidence_(body);
    lock.waitLock(CONFIG.LOCK_TIMEOUT);
    try {
      updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.IDEMPOTENCY), rowNumber, {
        RequestID: requestId, Action: body.action, Status: "SUCCESS",
        CreatedAt: nowString_(), ResultJSON: JSON.stringify(result || {})
      });
    } finally { lock.releaseLock(); }
    return result;
  } catch (err) {
    lock.waitLock(CONFIG.LOCK_TIMEOUT);
    try {
      updateObjectRow_(getSheet_(CONFIG.SHEET_NAMES.IDEMPOTENCY), rowNumber, {
        RequestID: requestId, Action: body.action, Status: "FAILED",
        CreatedAt: nowString_(), ResultJSON: JSON.stringify({ error: safeErrorMessage_(err) })
      });
    } finally { lock.releaseLock(); }
    throw err;
  }
}

function uploadEvidence_(body) {
  const fileData = body.file;
  const category = requiredString_(body.category, "Thiếu loại chứng từ.");
  const referenceId = requiredString_(body.referenceId, "Thiếu mã tham chiếu.");
  const allowed = [
    "01_HoaDonGiao_KyNhan", "02_ChungTu_ThanhToan",
    "03_HoaDonDienTu_VAT", "04_ChungTu_DoiSoat_PhieuNo"
  ];
  if (!allowed.includes(category)) throw new Error("Loại chứng từ không được hỗ trợ.");
  const result = saveBase64File_(fileData, category, referenceId);
  return { success: true, uploadedFile: result };
}

function resolveUploadedFileUrl_(fileData, category, referenceId) {
  if (!fileData) return "";
  if (fileData.fileId) {
    const file = DriveApp.getFileById(String(fileData.fileId));
    return file.getUrl();
  }
  if (fileData.base64) {
    return saveBase64File_(fileData, category, referenceId).url;
  }
  return "";
}
