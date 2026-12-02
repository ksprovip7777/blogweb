"use strict";

  const IMPORT_DB_NAME = "KV_DEBT_IMPORT_QUEUE";
  const IMPORT_DB_STORE = "pending";
  function openImportDB() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("Trình duyệt không hỗ trợ IndexedDB."));
      const req = indexedDB.open(IMPORT_DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(IMPORT_DB_STORE)) req.result.createObjectStore(IMPORT_DB_STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Không mở được IndexedDB."));
    });
  }
  async function importDBPut(value) {
    const db = await openImportDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IMPORT_DB_STORE, "readwrite");
      tx.objectStore(IMPORT_DB_STORE).put(value, "active");
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }
  async function importDBGet() {
    const db = await openImportDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction(IMPORT_DB_STORE, "readonly").objectStore(IMPORT_DB_STORE).get("active");
      req.onsuccess = () => { const value = req.result || null; db.close(); resolve(value); };
      req.onerror = () => { db.close(); reject(req.error); };
    });
  }
  async function importDBClear() {
    const db = await openImportDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IMPORT_DB_STORE, "readwrite");
      tx.objectStore(IMPORT_DB_STORE).delete("active");
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }
  function makeImportId() {
    return (crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, "") : ("IMP" + Date.now() + Math.random().toString(36).slice(2, 10));
  }
  function setImportQueueUI(status, detail, pct, hint) {
    const el = id => document.getElementById(id);
    if (el("importQueueStatus")) el("importQueueStatus").textContent = status || "";
    if (el("importQueueDetail")) el("importQueueDetail").textContent = detail || "";
    if (el("importQueuePct")) el("importQueuePct").textContent = Math.max(0, Math.min(100, pct || 0)) + "%";
    if (el("importQueueProgress")) el("importQueueProgress").style.width = Math.max(0, Math.min(100, pct || 0)) + "%";
    if (el("importQueueHint") && hint) el("importQueueHint").textContent = hint;
  }
  function normalizeImportRows(raw) {
    return raw.map(r => {
      let phone = String(r["Điện thoại"] || "").replace(/\\D/g, "");
      if (phone.length === 9 && !phone.startsWith("0")) phone = "0" + phone;
      return {
        "Mã đặt hàng": r["Mã đặt hàng"] || "", "Mã hóa đơn": r["Mã hóa đơn"] || "",
        "Thời gian": r["Thời gian"] || "", "Thời gian tạo": r["Thời gian tạo"] || "",
        "Ngày cập nhật": r["Ngày cập nhật"] || "", "Mã khách hàng": r["Mã khách hàng"] || "",
        "Tên khách hàng": r["Tên khách hàng"] || "", "Điện thoại": phone,
        "Địa chỉ (Khách hàng)": r["Địa chỉ (Khách hàng)"] || "",
        "Người nhận đặt": r["Người nhận đặt"] || "", "Người tạo": r["Người tạo"] || "",
        "Kênh bán": r["Kênh bán"] || "Bán trực tiếp", "Trạng thái": r["Trạng thái"] || "",
        "Ghi chú": r["Ghi chú"] || "",
        "Khách cần trả": r["Khách cần trả"] || r["Tổng tiền hàng"] || "",
        "Khách đã trả": r["Khách đã trả"] || "", "Tiền mặt": r["Tiền mặt"] || "",
        "Chuyển khoản": r["Chuyển khoản"] || "", "Mã hàng": r["Mã hàng"] || "",
        "Tên hàng": r["Tên hàng"] || "", "ĐVT": r["ĐVT"] || "Chiếc",
        "Số lượng": r["Số lượng"] || 0, "Giá bán": r["Giá bán"] || r["Đơn giá"] || "",
        "Thành tiền": r["Thành tiền"] || "", "Ghi chú hàng hóa": r["Ghi chú hàng hóa"] || ""
      };
    });
  }
  async function parseWorkbookOffMainThread(buffer) {
    if (typeof Worker === "undefined" || typeof Blob === "undefined") {
      const wb = XLSX.read(new Uint8Array(buffer), { type: "array", cellDates: true });
      return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
    }
    const workerSource = `
      importScripts("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js");
      self.onmessage = function(e) {
        try {
          const wb = XLSX.read(new Uint8Array(e.data), { type: "array", cellDates: true });
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
          self.postMessage({ ok: true, rows: rows });
        } catch (err) { self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) }); }
      };
    `;
    const url = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
    const worker = new Worker(url);
    try {
      return await new Promise((resolve, reject) => {
        worker.onmessage = e => e.data && e.data.ok ? resolve(e.data.rows) : reject(new Error((e.data && e.data.error) || "Không phân tích được Excel."));
        worker.onerror = e => reject(new Error(e.message || "Excel Worker gặp lỗi."));
        worker.postMessage(buffer, [buffer]);
      });
    } finally { worker.terminate(); URL.revokeObjectURL(url); }
  }

  async function encodeFile(input) {
    const file = input && input.files ? input.files[0] : null;
    if (!file) return null;

    let f = file;
    if (file.type.startsWith("image/") && typeof imageCompression === "function") {
      try {
        f = await imageCompression(file, { maxSizeMB: 0.5, maxWidthOrHeight: 1600, useWebWorker: true });
      } catch (_) {}
    }

    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(f);
    });

    return {
      fileName: f.name,
      mimeType: f.type || "application/octet-stream",
      size: f.size || 0,
      lastModified: file.lastModified || 0,
      base64: base64
    };
  }


  async function uploadEvidence(fileData, category, referenceId) {
    if (!fileData) return null;
    if (Number(fileData.size || 0) > 10 * 1024 * 1024) throw new Error("File sau nén vượt giới hạn 10MB.");
    const key = [category, referenceId, fileData.fileName, fileData.size, fileData.lastModified].join("|");
    let digest = "";
    try {
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
      digest = Array.from(new Uint8Array(bytes)).map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
    } catch (_) {
      let hash = 2166136261;
      for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
      digest = (hash >>> 0).toString(16);
    }
    const res = await apiPost({
      action: "uploadEvidence", file: fileData, category: category,
      referenceId: referenceId, requestId: "UPLOAD_" + digest
    });
    if (!res || !res.success || !res.uploadedFile) throw new Error((res && res.error) || "Upload chứng từ thất bại.");
    return { fileId: res.uploadedFile.fileId, fileName: res.uploadedFile.fileName, mimeType: res.uploadedFile.mimeType, size: res.uploadedFile.size };
  }

  /* ============================================================
     1. TẢI DỮ LIỆU DASHBOARD & RENDER KPI
     ============================================================ */
