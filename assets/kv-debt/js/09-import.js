"use strict";

  async function parseExcelFile(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const btn = document.getElementById("btnStartImport");
    btn.disabled = true;
    setImportQueueUI("ĐANG PHÂN TÍCH", "Đang đọc " + file.name, 0, "Excel được phân tích trong Web Worker để hạn chế treo giao diện.");
    try {
      const buffer = await file.arrayBuffer();
      const raw = await parseWorkbookOffMainThread(buffer);
      state.parsedImportRows = normalizeImportRows(raw);
      if (!state.parsedImportRows.length) throw new Error("File không có dòng dữ liệu.");
      const meta = {
        batchId: makeImportId(), rows: state.parsedImportRows,
        fileName: file.name, createdAt: Date.now(), enqueuedIndexes: [],
        sourceLabel: document.getElementById("importSourceLabel").value.trim() || "KiotViet_Import_V2"
      };
      await importDBPut(meta);
      state.pendingImportMeta = meta;
      document.getElementById("importParseSummary").textContent =
        "Đã đọc " + state.parsedImportRows.length.toLocaleString("vi-VN") + " dòng từ " + file.name + ". Đã lưu an toàn trong bộ nhớ trình duyệt.";
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-cloud-arrow-up me-1"></i>Bắt đầu xử lý nền';
      setImportQueueUI("SẴN SÀNG", state.parsedImportRows.length.toLocaleString("vi-VN") + " dòng đã lưu cục bộ", 0, "Bấm bắt đầu để bàn giao các lô cho Google Apps Script.");
      toast("Đã phân tích và lưu dữ liệu import.", "success");
    } catch (err) {
      toast("Lỗi đọc file: " + err.message, "danger");
      setImportQueueUI("LỖI", err.message, 0, "Kiểm tra file Excel/CSV rồi thử lại.");
    }
  }

  async function restorePendingImport() {
    try {
      const meta = await importDBGet();
      if (!meta || !Array.isArray(meta.rows) || !meta.rows.length) return;
      state.pendingImportMeta = meta;
      state.parsedImportRows = meta.rows;
      document.getElementById("importParseSummary").textContent =
        "Đã khôi phục " + meta.rows.length.toLocaleString("vi-VN") + " dòng từ tác vụ " + meta.fileName + ".";
      document.getElementById("btnStartImport").disabled = false;
      document.getElementById("btnStartImport").innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Tiếp tục import';
      setImportQueueUI("ĐÃ KHÔI PHỤC", "Tác vụ " + meta.batchId, 0, "Các lô đã bàn giao sẽ tiếp tục xử lý ở GAS; bấm tiếp tục để gửi các lô còn thiếu và theo dõi.");
    } catch (err) {
      console.warn("Không thể khôi phục import cục bộ:", err);
    }
  }

  const waitImport = ms => new Promise(resolve => setTimeout(resolve, ms));

  async function startImportBatch() {
    const meta = state.pendingImportMeta || await importDBGet();
    const rows = state.parsedImportRows.length ? state.parsedImportRows : (meta && meta.rows) || [];
    if (!rows.length) return toast("Vui lòng chọn file import trước.", "warning");
    const batchMeta = meta || {
      batchId: makeImportId(), rows: rows, fileName: "Import",
      createdAt: Date.now(), enqueuedIndexes: [],
      sourceLabel: document.getElementById("importSourceLabel").value.trim() || "KiotViet_Import_V2"
    };
    const selectedChunkSize = Math.min(250, Math.max(25, number(document.getElementById("importChunkSize").value) || 150));
    let chunkSize = Number(batchMeta.chunkSize) || selectedChunkSize;
    // Tự giảm số dòng/lô nếu từng dòng có nhiều cột hoặc nội dung dài.
    // Mục tiêu giữ payload mỗi request quanh 1.5MB, thấp hơn đáng kể ngưỡng backend.
    if (!Number(batchMeta.chunkSize)) {
      const sample = rows.slice(0, Math.min(20, rows.length));
      const avgBytes = Math.max(1, Math.ceil(sample.reduce((n, row) =>
        n + new Blob([JSON.stringify(row)]).size, 0) / Math.max(1, sample.length)));
      chunkSize = Math.max(1, Math.min(selectedChunkSize, Math.floor((1.5 * 1024 * 1024) / avgBytes)));
    }
    const totalChunks = Number(batchMeta.totalChunks) || Math.ceil(rows.length / chunkSize);
    batchMeta.enqueuedIndexes = batchMeta.enqueuedIndexes || [];
    batchMeta.sourceLabel = document.getElementById("importSourceLabel").value.trim() || batchMeta.sourceLabel || "KiotViet_Import_V2";
    batchMeta.chunkSize = chunkSize;
    batchMeta.totalChunks = totalChunks;
    await importDBPut(batchMeta);
    state.pendingImportMeta = batchMeta;
    const btn = document.getElementById("btnStartImport");
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Đang bàn giao...';
    document.getElementById("importProgressBox").style.display = "block";
    const progBar = document.getElementById("importProgressBar");
    const progStage = document.getElementById("importProgressStage");
    const progPct = document.getElementById("importProgressPct");

    try {
      for (let i = 0; i < totalChunks; i++) {
        if (batchMeta.enqueuedIndexes.includes(i)) continue;
        const batch = rows.slice(i * chunkSize, (i + 1) * chunkSize);
        progStage.textContent = "Đang bàn giao lô " + (i + 1) + " / " + totalChunks;
        const pct = Math.round((batchMeta.enqueuedIndexes.length / totalChunks) * 100);
        progPct.textContent = pct + "%";
        progBar.style.width = pct + "%";
        setImportQueueUI("ĐANG GỬI", "Đã bàn giao " + batchMeta.enqueuedIndexes.length + "/" + totalChunks + " lô", pct,
          "GAS sẽ xử lý nền sau khi nhận từng lô. Có thể tiếp tục gửi nếu mạng bị ngắt.");
        const res = await apiPost({
          action: "enqueueImportChunk", batchId: batchMeta.batchId,
          chunkIndex: i, totalChunks: totalChunks, rows: batch,
          sourceLabel: batchMeta.sourceLabel, skipInitialLog: rows.length > 800,
          requestId: "IMPQ_" + batchMeta.batchId + "_" + i
        });
        if (!res || !res.success) throw new Error((res && res.error) || ("Không thể bàn giao lô " + (i + 1)));
        batchMeta.enqueuedIndexes.push(i);
        await importDBPut(batchMeta);
      }

      await apiPost({ action: "retryImportBatch", batchId: batchMeta.batchId, requestId: "RETRY_" + batchMeta.batchId + "_" + Date.now() });
      setImportQueueUI("ĐÃ BÀN GIAO", totalChunks + " lô đang chờ GAS xử lý", 0,
        "Bạn có thể đóng trang. Trigger GAS sẽ tiếp tục xử lý độc lập với trình duyệt.");
      toast("Đã bàn giao toàn bộ " + totalChunks + " lô cho GAS. Đang theo dõi kết quả...", "success");
      let finished = false;
      const monitorStartedAt = Date.now();
      let pollDelay = 5000;
      while (!finished) {
        if (Date.now() - monitorStartedAt > 4 * 60 * 60 * 1000) {
          throw new Error("Đã hết thời gian theo dõi phiên này. Tác vụ vẫn nằm trong hàng đợi GAS; hãy mở lại và bấm Tiếp tục import để xem trạng thái.");
        }
        const status = await apiGet({ action: "getImportBatchStatus", batchId: batchMeta.batchId });
        if (!status || !status.success) throw new Error((status && status.error) || "Không đọc được trạng thái import.");
        const done = Number(status.completedChunks || 0);
        const failed = Number(status.failedChunks || 0);
        const pct = Math.round((done / totalChunks) * 100);
        setImportQueueUI(failed ? "CÓ LỖI" : (done === totalChunks ? "HOÀN TẤT" : "GAS ĐANG XỬ LÝ"),
          "Hoàn tất " + done + "/" + totalChunks + " lô · Tạo " + status.createdOrders + " đơn · Cập nhật " + status.updatedOrders + " đơn",
          pct, failed ? "Có lô lỗi. Dữ liệu cục bộ được giữ lại để kiểm tra và xử lý lại." : "Tiến độ được cập nhật từ hàng đợi GAS, không phụ thuộc tab trình duyệt.");
        progStage.textContent = "GAS xử lý " + done + " / " + totalChunks + " lô";
        progPct.textContent = pct + "%";
        progBar.style.width = pct + "%";
        if (failed) throw new Error("Có " + failed + " lô import thất bại. Mã tác vụ: " + batchMeta.batchId);
        if (done === totalChunks) {
          finished = true;
          toast("Import hoàn tất! Tạo mới: " + status.createdOrders + ", cập nhật: " + status.updatedOrders + ".", "success");
          await importDBClear();
          state.pendingImportMeta = null;
          state.parsedImportRows = [];
          document.getElementById("importFileInput").value = "";
          document.getElementById("importParseSummary").textContent = "Đã hoàn tất và đồng bộ thành công.";
          btn.innerHTML = '<i class="bi bi-cloud-upload me-1"></i>Bắt đầu xử lý nền';
          setImportQueueUI("HOÀN TẤT", "Đã xử lý " + status.totalRows + " dòng", 100, "Tác vụ đã hoàn tất; dữ liệu được ghi vào Google Sheets.");
          await load();
          switchTab("orders", document.querySelector('.bottom-nav [data-tab="orders"]'));
        } else {
          await waitImport(pollDelay);
          pollDelay = Math.min(30000, Math.round(pollDelay * 1.4));
        }
      }
    } catch (err) {
      toast("Import đang tạm dừng: " + err.message, "danger");
      setImportQueueUI("TẠM DỪNG / CẦN KIỂM TRA", err.message, 0,
        "Dữ liệu vẫn được giữ trong IndexedDB. Bấm Tiếp tục import để khôi phục.");
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Tiếp tục import';
    }
  }

  /* ============================================================
     9. CÀI ĐẶT
     ============================================================ */
