(function() {
  "use strict";

  const DEFAULT_GAS_URL = "https://script.google.com/macros/s/AKfycbwQw5yE0jAwnNUG4KrUMvX5i9tr9iCc5CZYWrx1MsNzJ2UXQKK2AqWRUp0h5o0ev4OhOg/exec";
  const KEY_URL = "KV_DEBT_GAS_URL";
  const KEY_USER = "KV_DEBT_USER_NAME";

  let searchDebounceTimer = null;
  let loadRequestSeq = 0;
  let state = {
    orders: [],
    vatRequests: [],
    handovers: [],
    stats: {},
    detail: null,
    filter: "ALL",
    handoverFilter: "ALL",
    currentSlip: null,
    selectedMultiIds: new Set(),
    parsedImportRows: [],
    pendingImportMeta: null,
    visibleOrderCount: 40,
    pagination: { offset: 0, limit: 100, total: 0, hasMore: false, nextOffset: 0 },
    currentQuery: "",
    localSearchIds: null,
    snapshotMonth: ""
  };

  const money = n => (Number(n) || 0).toLocaleString("vi-VN") + "đ";
  const number = n => Number(n) || 0;
  const esc = s => String(s === null || s === undefined ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  function gasUrl() {
    return (localStorage.getItem(KEY_URL) || "").trim() || DEFAULT_GAS_URL;
  }
  function user() {
    return (localStorage.getItem(KEY_USER) || "Võ Quang Hiếu").trim();
  }

  function showLoading(title, sub = "Vui lòng chờ trong giây lát...") {
    document.getElementById("kvLoadingTitle").textContent = title;
    document.getElementById("kvLoadingSub").textContent = sub;
    document.getElementById("kvLoadingMask").style.display = "flex";
  }
  function hideLoading() {
    document.getElementById("kvLoadingMask").style.display = "none";
  }

  function toast(msg, type = "info") {
    const box = document.getElementById("kvToastBox");
    if (!box) return;
    const el = document.createElement("div");
    el.className = `toast-pill ${type}`;
    el.innerHTML = `<span>${esc(msg)}</span><span style="cursor:pointer;margin-left:8px;" onclick="this.parentElement.remove()">✕</span>`;
    box.appendChild(el);
    setTimeout(() => { if (el.parentElement) el.remove(); }, 3800);
  }

  function modal(id) {
    const el = document.getElementById(id);
    if (el) bootstrap.Modal.getOrCreateInstance(el).show();
  }
  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) {
      const inst = bootstrap.Modal.getInstance(el);
      if (inst) inst.hide();
    }
  }

  async function fetchWithTimeout(url, options, timeoutMs = 60000) {
    if (typeof AbortController === "undefined") return fetch(url, options);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      if (err && err.name === "AbortError") throw new Error("Kết nối quá thời gian chờ. Dữ liệu import vẫn được giữ để tiếp tục an toàn.");
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function apiGet(params) {
    const url = gasUrl() + "?" + new URLSearchParams(params).toString();
    const res = await fetchWithTimeout(url, { method: "GET" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  }


  // IndexedDB dashboard cache: survives reloads and avoids localStorage quota limits.
  const DASH_DB_NAME = "KV_DEBT_LOCAL_CACHE";
  const DASH_DB_VERSION = 1;
  const DASH_STORE = "dashboards";
  function openDashboardDB() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("IndexedDB không được hỗ trợ."));
      const req = indexedDB.open(DASH_DB_NAME, DASH_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DASH_STORE)) db.createObjectStore(DASH_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Không mở được cache cục bộ."));
    });
  }
  async function dashboardCachePut(key, value) {
    const db = await openDashboardDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DASH_STORE, "readwrite");
      tx.objectStore(DASH_STORE).put({ savedAt: Date.now(), value }, key);
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }
  async function dashboardCacheGet(key) {
    const db = await openDashboardDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction(DASH_STORE, "readonly").objectStore(DASH_STORE).get(key);
      req.onsuccess = () => { const v = req.result || null; db.close(); resolve(v); };
      req.onerror = () => { db.close(); reject(req.error); };
    });
  }
  async function dashboardCachePrune(keepKey) {
    const db = await openDashboardDB();
    return new Promise((resolve) => {
      const tx = db.transaction(DASH_STORE, "readwrite");
      const store = tx.objectStore(DASH_STORE);
      const req = store.openCursor();
      const entries = [];
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) { entries.push({ key: cursor.key, savedAt: (cursor.value && cursor.value.savedAt) || 0 }); cursor.continue(); }
        else {
          entries.sort((a,b) => b.savedAt - a.savedAt);
          entries.slice(8).forEach(x => { if (x.key !== keepKey) store.delete(x.key); });
        }
      };
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); resolve(false); };
    });
  }
  async function saveDashboardCache(key, value) {
    try { await dashboardCachePut(key, value); await dashboardCachePrune(key); }
    catch (err) { console.warn("IndexedDB dashboard cache unavailable:", err); }
    // Small fallback only; avoid filling localStorage with large result sets.
    try {
      const compact = { savedAt: Date.now(), value: { orders: (value.orders || []).slice(0, 100), stats: value.stats || {}, vatRequests: (value.vatRequests || []).slice(0, 30), handovers: (value.handovers || []).slice(0, 30), pagination: value.pagination || null } };
      localStorage.setItem(key, JSON.stringify(compact));
    } catch (err) { /* quota is non-fatal; IndexedDB is primary */ }
  }
  async function readDashboardCache(key) {
    try {
      const v = await dashboardCacheGet(key);
      if (v && v.value) return v;
    } catch (err) { console.warn("IndexedDB dashboard cache read failed:", err); }
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (err) { return null; }
  }

  let localSearchWorker = null;
  function getLocalSearchWorker() {
    if (localSearchWorker) return localSearchWorker;
    if (!("Worker" in window) || !("Blob" in window) || !URL.createObjectURL) return null;
    const source = "self.onmessage=function(e){var d=e.data||{},q=String(d.q||'').toLocaleLowerCase('vi').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/đ/g,'d').trim();var ids=[];(d.orders||[]).forEach(function(o){var hay=[o.orderId,o.invoiceId,o.customerName,o.customerCode,o.phone].join(' ').toLocaleLowerCase('vi').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/đ/g,'d');if(!q||hay.indexOf(q)!==-1)ids.push(String(o.orderId));});self.postMessage({ids:ids});};";
    try {
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      localSearchWorker = new Worker(url);
      localSearchWorker._objectUrl = url;
      return localSearchWorker;
    } catch (err) { return null; }
  }
  function searchCachedOrdersOffline(query) {
    const worker = getLocalSearchWorker();
    const q = String(query || "").trim();
    if (!worker) {
      const norm = v => String(v || "").toLocaleLowerCase("vi").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/đ/g, "d");
      state.localSearchIds = state.orders.filter(o => norm([o.orderId,o.invoiceId,o.customerName,o.customerCode,o.phone].join(" ")).includes(norm(q))).map(o => String(o.orderId));
      renderOrders();
      return;
    }
    worker.onmessage = e => {
      state.localSearchIds = e.data.ids || [];
      renderOrders();
    };
    worker.postMessage({ orders: state.orders, q: q });
  }

  async function apiPost(payload) {
    const body = {
      ...payload,
      user: user(),
      requestId: payload.requestId || (crypto.randomUUID ? crypto.randomUUID() : "REQ_" + Date.now())
    };
    const timeoutMs = body.action === "uploadEvidence" ? 210000 :
      (body.action === "enqueueImportChunk" ? 120000 : 60000);
    const res = await fetchWithTimeout(gasUrl(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body)
    }, timeoutMs);
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  }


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
  async function load(silent = false) {
    const requestSeq = ++loadRequestSeq;
    const q = document.getElementById("kvSearchInput").value.trim();
    const periodType = (document.getElementById("kvSnapshotPeriodType") && document.getElementById("kvSnapshotPeriodType").value) || "MONTH";
    const period = (document.getElementById("kvSnapshotPeriod") && document.getElementById("kvSnapshotPeriod").value) || "";
    const snapshotKey = period ? periodType + ":" + period : "";
    const cacheKey = "kv-dashboard:" + snapshotKey + ":" + q.toLowerCase();
    if (!silent) showLoading("Đang đồng bộ dữ liệu...", "Kết nối Google Sheets & Google Drive");
    try {
      if (!navigator.onLine) throw new Error("OFFLINE");
      const res = snapshotKey
        ? await apiGet({ action: "getSnapshotDashboard", periodType, period, q, offset: 0, limit: 100 })
        : await apiGet({ action: "getDashboard", q, filter: "ALL", offset: 0, limit: 100 });
      if (requestSeq !== loadRequestSeq) return;
      if (!res || !res.success) throw new Error((res && res.error) || "Máy chủ phản hồi lỗi");
      state.orders = res.orders || []; state.localSearchIds = null; state.pagination = res.pagination || { offset: 0, limit: 100, total: state.orders.length, hasMore: false, nextOffset: state.orders.length }; state.currentQuery = q; state.snapshotMonth = snapshotKey; state.vatRequests = res.vatRequests || [];
      state.handovers = res.handovers || []; state.stats = res.stats || {};
      state.visibleOrderCount = 100;
      renderKPI(); renderOrders(); renderMultiPicker(); renderHandover(); renderVAT();
      await saveDashboardCache(cacheKey, res);
      document.getElementById("kvSyncStatusText").textContent = "Đồng bộ lúc " + new Date().toLocaleTimeString("vi-VN");
      if (!silent) toast("Đã tải " + state.orders.length + " đơn hàng thành công!", "success");
    } catch (err) {
      if (requestSeq !== loadRequestSeq) return;
      try {
        const cached = await readDashboardCache(cacheKey);
        if (!cached || !cached.value) throw new Error("Chưa có dữ liệu offline được lưu cho từ khóa này.");
        state.orders = cached.value.orders || []; state.localSearchIds = null; state.pagination = cached.value.pagination || { offset: 0, limit: 100, total: state.orders.length, hasMore: false, nextOffset: state.orders.length }; state.currentQuery = q; state.snapshotMonth = snapshotKey; state.vatRequests = cached.value.vatRequests || [];
        state.handovers = cached.value.handovers || []; state.stats = cached.value.stats || {};
        state.visibleOrderCount = 100;
        renderKPI(); renderOrders(); renderMultiPicker(); renderHandover(); renderVAT();
        const age = Math.max(0, Math.round((Date.now() - cached.savedAt) / 60000));
        document.getElementById("kvSyncStatusText").textContent = "Offline · dữ liệu lưu " + age + " phút trước";
        if (!silent) toast("Đang ngoại tuyến: hiển thị dữ liệu đã lưu trên thiết bị.", "warning");
      } catch (cacheErr) { if (!silent) toast("Lỗi tải dữ liệu: " + err.message, "danger"); }
    } finally { if (!silent) hideLoading(); }
  }

  function renderKPI() {
    const s = state.stats || {};
    document.getElementById("kpiRevenue").textContent = money(s.totalActualRevenue || s.totalActual || 0);
    document.getElementById("kpiPaid").textContent = money(s.totalPaid || 0);
    document.getElementById("kpiDebt").textContent = money(s.totalDebt || 0);
    document.getElementById("kpiPending").textContent = `${s.pendingVatCount || s.pendingVat || 0} / ${s.recheckFlagCount || 0}`;
  }

  /* ============================================================
     2. ĐIỀU HƯỚNG VÀ BỘ LỌC
     ============================================================ */
  function switchTab(name, btn) {
    ["orders", "multi", "handover", "vat", "import"].forEach(t => {
      const el = document.getElementById("tab-" + t);
      if (el) el.style.display = (t === name ? "block" : "none");
    });
    document.querySelectorAll(".bottom-nav .nav-btn").forEach(b => b.classList.remove("active"));
    if (btn) btn.classList.add("active");

    if (name === "multi") renderMultiPicker();
    if (name === "handover") renderHandover();
    if (name === "vat") renderVAT();
  }

  function setFilter(filterVal, chipEl) {
    state.filter = filterVal;
    document.querySelectorAll("#kvOrderFilterChips .chip").forEach(c => c.classList.remove("active"));
    if (chipEl) chipEl.classList.add("active");
    switchTab("orders", document.querySelector('.bottom-nav [data-tab="orders"]'));
    renderOrders();
  }

  function filterHandover(f, chipEl) {
    state.handoverFilter = f;
    document.querySelectorAll("#hoFilterChips .chip").forEach(c => c.classList.remove("active"));
    if (chipEl) chipEl.classList.add("active");
    renderHandover();
  }

  /* ============================================================
     3. DANH SÁCH ĐƠN HÀNG DẠNG THẺ (CARD VIEW)
     ============================================================ */
  function renderOrders() {
    const container = document.getElementById("kvOrdersContainer");
    let list = state.orders.slice();

    if (state.filter === "DEBT") list = list.filter(o => number(o.debtRemaining) > 0);
    if (state.filter === "PARTIAL_DELIVERY") list = list.filter(o => ["GiaoMotPhan", "ChuaGiao"].includes(o.deliveryStatus));
    if (state.filter === "NEED_RECHECK") list = list.filter(o => o.needRecheck);
    if (state.filter === "VAT_PENDING") list = list.filter(o => o.vatStatus === "1_ChoXuat");

    if (!list.length) {
      container.innerHTML = `<div class="app-card text-center text-muted py-5">Không có đơn hàng nào phù hợp với bộ lọc.</div>`;
      return;
    }

    const total = list.length;
    if (Array.isArray(state.localSearchIds)) list = list.filter(o => state.localSearchIds.includes(String(o.orderId)));
    const visible = list.slice(0, state.visibleOrderCount || 100);
    container.innerHTML = visible.map(o => `
      <div class="app-card clickable" onclick="KV.openOrder('${esc(o.orderId)}')">
        <div class="d-flex justify-content-between align-items-start mb-1">
          <div>
            <span class="fw-bold text-primary fs-6">${esc(o.orderId)}</span>
            ${o.invoiceId ? `<span class="badge bg-light text-dark border ms-1">${esc(o.invoiceId)}</span>` : ""}
            ${o.needRecheck ? `<span class="badge bg-danger ms-1">Đổi phiếu tạm</span>` : ""}
          </div>
          <div class="fw-bold fs-6 ${number(o.debtRemaining) > 0 ? "text-danger" : "text-success"}">
            ${number(o.debtRemaining) > 0 ? "Nợ: " + money(o.debtRemaining) : "Đã thu đủ"}
          </div>
        </div>

        <div class="d-flex justify-content-between small fw-semibold">
          <span>${esc(o.customerName)}</span>
          <span class="text-muted">${esc(o.orderDate ? o.orderDate.slice(0, 16) : "")}</span>
        </div>

        ${o.noteKV ? `<div class="small text-danger text-truncate mt-1"><i class="bi bi-sticky me-1"></i>${esc(o.noteKV)}</div>` : ""}

        <div class="d-flex justify-content-between align-items-center small text-muted pt-2 mt-2 border-top">
          <span>Thực: <b>${money(o.totalActual)}</b> | Đã trả: <b>${money(o.totalPaid)}</b></span>
          <div>
            <span class="badge ${o.deliveryStatus === "DaGiaoDu" ? "bg-success" : (o.deliveryStatus === "GiaoMotPhan" ? "bg-warning text-dark" : "bg-secondary")}">${esc(o.deliveryStatus)}</span>
            ${o.vatStatus === "2_DaXuat" ? `<span class="badge bg-success ms-1">VAT</span>` : (o.vatStatus === "1_ChoXuat" ? `<span class="badge bg-warning text-dark ms-1">Chờ VAT</span>` : "")}
          </div>
        </div>
      </div>
    `).join("") + ((total > visible.length || (state.pagination && state.pagination.hasMore)) ? '<div class="text-center py-2"><div class="small text-muted mb-2">Đang hiển thị ' + visible.length + ' / ' + total + ' đơn</div><button type="button" class="btn btn-outline-primary w-100" onclick="KV.loadMoreOrders()">Tải thêm 100 đơn</button></div>' : '<div class="small text-muted text-center py-2">Đã hiển thị ' + total + ' đơn</div>');
  }

  async function loadMoreOrders() {
    if (!state.pagination || !state.pagination.hasMore) return;
    if (!navigator.onLine) { toast("Đang offline: chỉ xem được dữ liệu đã lưu.", "warning"); return; }
    const button = document.querySelector("#kvOrdersContainer button[onclick*='loadMoreOrders']");
    if (button) { button.disabled = true; button.textContent = "Đang tải..."; }
    try {
      const p = state.pagination;
      const snapshotParts = String(state.snapshotMonth || "").split(":");
      const res = state.snapshotMonth
        ? await apiGet({ action: "getSnapshotDashboard", periodType: snapshotParts[0], period: snapshotParts.slice(1).join(":"), q: state.currentQuery || "", offset: p.nextOffset, limit: p.limit || 100 })
        : await apiGet({ action: "getDashboard", q: state.currentQuery || "", filter: "ALL", offset: p.nextOffset, limit: p.limit || 100 });
      if (!res || !res.success) throw new Error((res && res.error) || "Không tải được trang tiếp theo.");
      const existing = new Set(state.orders.map(o => String(o.orderId)));
      (res.orders || []).forEach(o => { if (!existing.has(String(o.orderId))) state.orders.push(o); });
      state.pagination = res.pagination || { offset: state.orders.length, limit: 100, total: state.orders.length, hasMore: false, nextOffset: state.orders.length };
      state.visibleOrderCount = state.orders.length;
      renderOrders();
      try {
        const cacheKey = "kv-dashboard:" + (state.snapshotMonth || "") + ":" + (state.currentQuery || "").toLowerCase();
        const cached = await readDashboardCache(cacheKey);
        if (cached && cached.value) { cached.value.orders = state.orders; cached.value.pagination = state.pagination; await saveDashboardCache(cacheKey, cached.value); }
      } catch (cacheError) { console.warn("Không cập nhật cache phân trang:", cacheError); }
    } catch (err) { toast("Không tải thêm được: " + err.message, "danger"); renderOrders(); }
  }

  /* ============================================================
     4. CHI TIẾT ĐƠN HÀNG (MODAL GIAO HÀNG, THANH TOÁN, VAT)
     ============================================================ */
  async function openOrder(orderId) {
    showLoading("Đang tải chi tiết đơn...", "Mã đơn: " + orderId);
    try {
      const res = await apiGet({ action: "getOrderDetail", orderId });
      if (!res || !res.success) throw new Error((res && res.error) || "Không thể tải chi tiết");

      state.detail = res;
      renderDetailModal();
      modal("orderModal");
    } catch (err) {
      toast("Lỗi mở đơn: " + err.message, "danger");
    } finally {
      hideLoading();
    }
  }

  function renderDetailModal() {
    const o = state.detail.order || {};
    const items = state.detail.items || [];
    const profiles = state.detail.taxProfiles || [];
    const payments = state.detail.payments || [];
    const vatReqs = state.detail.vatRequests || [];
    const logs = state.detail.logs || [];

    document.getElementById("orderModalTitle").textContent = `Đơn hàng #${o.orderId}${o.invoiceId ? " (" + o.invoiceId + ")" : ""}`;
    const modalBody = document.getElementById("orderModalBody");

    const recheckBanner = o.needRecheck ? `
      <div class="alert alert-warning d-flex justify-content-between align-items-center py-2 px-3 mb-2 small">
        <div><i class="bi bi-exclamation-triangle-fill me-1"></i><b>Phiếu tạm KiotViet đã đổi</b> sau khi bạn xác nhận giao hàng.</div>
        <button type="button" class="btn btn-warning btn-sm fw-bold py-1" onclick="KV.clearRecheck('${esc(o.orderId)}')">Xác nhận khớp</button>
      </div>
    ` : "";

    const itemsHtml = items.map((it, idx) => {
      const ordered = number(it.orderedQty);
      const delivered = number(it.deliveredQty);
      const chuaGiao = Math.max(0, ordered - delivered);
      const lineTotal = delivered * number(it.unitPrice);
      return `
        <div class="kv-item-row-card">
          <div class="d-flex justify-content-between align-items-start mb-1">
            <div style="flex:1;padding-right:6px;">
              <div class="fw-bold small">${esc(it.sku)} - ${esc(it.itemName)}</div>
              <div class="small text-muted">Đặt: <b>${ordered}</b> ${esc(it.unit || "Chiếc")} | Đơn giá: ${money(it.unitPrice)}</div>
            </div>
            <div class="qty-ctrl">
              <button type="button" class="qty-btn" onclick="KV.stepItemQty(${idx}, -1)">−</button>
              <input type="number" id="itemQty_${idx}" class="form-control form-control-sm text-center fw-bold" style="width:58px;" value="${delivered}" onchange="KV.recalculateTotals()">
              <button type="button" class="qty-btn text-primary" onclick="KV.stepItemQty(${idx}, 1)">+</button>
            </div>
          </div>
          <input type="text" id="itemNote_${idx}" class="form-control form-control-sm mt-1" value="${esc(it.note || "")}" placeholder="Ghi chú món (thiếu hàng, bù bể...)">
          <div class="d-flex justify-content-between align-items-center small mt-1 pt-1 border-top">
            <span class="text-muted">Chưa giao: <b id="itemChuaGiao_${idx}" class="${chuaGiao > 0 ? "text-warning" : "text-success"}">${chuaGiao}</b></span>
            <span class="fw-bold text-primary" id="itemLineTotal_${idx}">${money(lineTotal)}</span>
          </div>
        </div>
      `;
    }).join("");

    const profileOpts = [`<option value="">-- Chọn công ty đã lưu của khách --</option>`]
      .concat(profiles.map(p =>
        `<option value="${esc(p.id)}" data-type="${esc(p.entityType)}" data-tax="${esc(p.taxCode)}" data-name="${esc(p.companyName)}" data-addr="${esc(p.address)}" data-email="${esc(p.email)}">${esc(p.taxCode)} - ${esc(p.companyName)}</option>`
      )).join("");

    modalBody.innerHTML = `
      ${recheckBanner}
      <div class="p-2 bg-light border rounded mb-2 small">
        <div class="d-flex justify-content-between">
          <span class="fw-bold">${esc(o.customerName)} (${esc(o.customerCode)})</span>
          ${o.phone ? `<a href="tel:${esc(o.phone)}" class="fw-bold text-primary text-decoration-none"><i class="bi bi-telephone-fill me-1"></i>${esc(o.phone)}</a>` : ""}
        </div>
        <div class="text-muted text-truncate">${esc(o.address || "Không có địa chỉ")}</div>
        ${o.noteKV ? `<div class="text-danger fw-bold mt-1"><i class="bi bi-sticky me-1"></i>Ghi chú KV: ${esc(o.noteKV)}</div>` : ""}
      </div>

      <div class="d-flex justify-content-between align-items-center mb-2">
        <span class="fw-bold small">Mặt hàng thực giao (${items.length} món)</span>
        <button type="button" class="btn btn-sm btn-outline-success fw-bold py-1 px-2" onclick="KV.setDeliverAll()">
          <i class="bi bi-lightning-charge-fill me-1"></i>⚡ Giao đủ tất cả
        </button>
      </div>

      <div class="mb-3">${itemsHtml}</div>

      <!-- Khối thanh toán & công nợ -->
      <div class="p-3 bg-light border rounded mb-3">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span class="fw-bold">Tổng tiền thực giao:</span>
          <span class="fs-5 fw-bold text-primary" id="dTotalActual">${money(o.totalActual)}</span>
        </div>
        <div class="small text-muted mb-2">Đã thanh toán trước đó: <b class="text-success">${money(o.totalPaid)}</b></div>

        <div class="mb-2">
          <label class="form-label small fw-bold mb-1">Thu tiền đợt này (VNĐ)</label>
          <div class="input-group input-group-sm mb-1">
            <input type="number" id="dPayAmount" class="form-control fw-bold fs-6" value="0" oninput="KV.recalcDebtOnly()">
            <select id="dPayMethod" class="form-select" style="max-width:130px;">
              <option value="TienMat" ${o.paymentMethod === "TienMat" ? "selected" : ""}>Tiền mặt</option>
              <option value="ChuyenKhoan" ${o.paymentMethod === "ChuyenKhoan" ? "selected" : ""}>Chuyển khoản</option>
              <option value="KetHop" ${o.paymentMethod === "KetHop" ? "selected" : ""}>Kết hợp</option>
            </select>
          </div>

          <div class="d-flex flex-wrap gap-1 mt-1">
            <button type="button" class="kv-btn-quick-val" onclick="KV.quickPay('FULL')">Trả hết</button>
            <button type="button" class="kv-btn-quick-val" onclick="KV.quickPay('ZERO')">Khách nợ 100%</button>
            <button type="button" class="kv-btn-quick-val" onclick="KV.addQuickPay(500000)">+500k</button>
            <button type="button" class="kv-btn-quick-val" onclick="KV.addQuickPay(1000000)">+1tr</button>
            <button type="button" class="kv-btn-quick-val" onclick="KV.addQuickPay(2000000)">+2tr</button>
          </div>
        </div>

        <div class="d-flex justify-content-between align-items-center pt-2 border-top">
          <span class="fw-bold text-muted small">Công nợ còn thiếu:</span>
          <span class="fs-5 fw-bold text-danger" id="dDebtRemaining">${money(o.debtRemaining)}</span>
        </div>
      </div>

      <!-- Chụp ảnh hóa đơn giao & chứng từ -->
      <div class="row g-2 mb-3">
        <div class="col-6">
          <label class="kv-photo-drop-box w-100" for="dPhotoDelivery">
            <i class="bi bi-camera-fill fs-4 text-primary"></i>
            <div class="small fw-bold mt-1">Ảnh HĐ giao ký nhận</div>
            <input type="file" id="dPhotoDelivery" accept="image/*" capture="environment" style="display:none;" onchange="KV.previewFile(this, 'dDeliveryThumb')">
            <div id="dDeliveryThumb">
              ${o.deliveryPhotoUrl ? `<img src="${esc(o.deliveryPhotoUrl)}" class="kv-photo-preview">` : ""}
            </div>
          </label>
        </div>
        <div class="col-6">
          <label class="kv-photo-drop-box w-100" for="dPhotoPayment">
            <i class="bi bi-receipt fs-4 text-success"></i>
            <div class="small fw-bold mt-1">Ảnh chứng từ thu tiền</div>
            <input type="file" id="dPhotoPayment" accept="image/*,.pdf" capture="environment" style="display:none;" onchange="KV.previewFile(this, 'dPaymentThumb')">
            <div id="dPaymentThumb"></div>
          </label>
        </div>
      </div>

      <input type="text" id="dDeliveryNote" class="form-control form-control-sm mb-3" placeholder="Ghi chú giao hàng..." value="${esc(o.deliveryNote || "")}">

      <!-- Yêu cầu xuất VAT -->
      <div class="accordion mb-3">
        <div class="accordion-item border rounded">
          <h2 class="accordion-header">
            <button class="accordion-button collapsed py-2 small fw-bold" type="button" data-bs-toggle="collapse" data-bs-target="#vatBox">
              <i class="bi bi-file-earmark-text me-1 text-warning"></i>
              Yêu cầu xuất Hóa đơn VAT (${esc(o.vatStatus)})
            </button>
          </h2>
          <div id="vatBox" class="accordion-collapse collapse p-2 bg-light">
            <div class="form-check form-switch mb-2">
              <input class="form-check-input" type="checkbox" id="dVatRequired" ${o.requireVat ? "checked" : ""}>
              <label class="form-check-label small fw-bold" for="dVatRequired">Xuất hóa đơn VAT đơn này</label>
            </div>

            <select id="dVatProfileSel" class="form-select form-select-sm mb-2" onchange="KV.applyProfile(this)">
              ${profileOpts}
            </select>

            <div class="row g-2 mb-2">
              <div class="col-4">
                <select id="dVatEntityType" class="form-select form-select-sm">
                  <option value="DoanhNghiep">Doanh nghiệp</option>
                  <option value="HoKinhDoanh">Hộ KD</option>
                  <option value="CaNhan_CCCD">Cá nhân CCCD</option>
                </select>
              </div>
              <div class="col-4">
                <input type="text" id="dVatTaxCode" class="form-control form-control-sm" placeholder="MST / CCCD">
              </div>
              <div class="col-4">
                <input type="number" id="dVatAmount" class="form-control form-control-sm" value="${o.totalActual}" placeholder="Tiền VAT">
              </div>
            </div>

            <input type="text" id="dVatName" class="form-control form-control-sm mb-2" placeholder="Tên đơn vị / Cá nhân nhận hóa đơn">
            <input type="text" id="dVatAddr" class="form-control form-control-sm mb-2" placeholder="Địa chỉ thuế">
            <input type="email" id="dVatEmail" class="form-control form-control-sm mb-2" placeholder="Email nhận hóa đơn điện tử">

            <button type="button" class="btn btn-warning btn-sm w-100 fw-bold" onclick="KV.createVAT('${esc(o.orderId)}')">
              <i class="bi bi-send me-1"></i>Gửi yêu cầu xuất VAT cho Kế toán
            </button>
          </div>
        </div>
      </div>

      <!-- Sticky Save Button -->
      <div class="sticky-bar">
        <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Đóng</button>
        <button type="button" class="btn btn-success btn-sm flex-grow-1 fw-bold fs-6 py-2" onclick="KV.saveOrder('${esc(o.orderId)}')">
          <i class="bi bi-check-circle-fill me-1"></i>LƯU GIAO HÀNG &amp; CÔNG NỢ
        </button>
      </div>
    `;
  }

  function stepItemQty(idx, delta) {
    const inp = document.getElementById("itemQty_" + idx);
    if (!inp) return;
    let v = Math.max(0, number(inp.value) + delta);
    inp.value = v;
    recalculateTotals();
  }

  function recalculateTotals() {
    if (!state.detail) return;
    let sum = 0;
    state.detail.items.forEach((it, i) => {
      const inp = document.getElementById("itemQty_" + i);
      const val = Math.max(0, number(inp.value));
      const chuaGiao = Math.max(0, number(it.orderedQty) - val);
      const line = val * number(it.unitPrice);
      sum += line;

      const cgEl = document.getElementById("itemChuaGiao_" + i);
      if (cgEl) {
        cgEl.textContent = chuaGiao;
        cgEl.className = chuaGiao > 0 ? "text-warning" : "text-success";
      }
      const totEl = document.getElementById("itemLineTotal_" + i);
      if (totEl) totEl.textContent = money(line);
    });

    document.getElementById("dTotalActual").textContent = money(sum);
    const vatInp = document.getElementById("dVatAmount");
    if (vatInp) vatInp.value = sum;
    recalcDebtOnly();
  }

  function recalcDebtOnly() {
    const totalActualStr = document.getElementById("dTotalActual").textContent;
    const totalActual = number(totalActualStr.replace(/[^0-9.-]/g, ""));
    const alreadyPaid = number(state.detail?.order?.totalPaid);
    const payNow = number(document.getElementById("dPayAmount").value);
    const debt = totalActual - (alreadyPaid + payNow);
    const el = document.getElementById("dDebtRemaining");
    el.textContent = money(debt);
    el.className = `fs-5 fw-bold ${debt > 0 ? "text-danger" : "text-success"}`;
  }

  function setDeliverAll() {
    if (!state.detail) return;
    state.detail.items.forEach((it, i) => {
      const inp = document.getElementById("itemQty_" + i);
      if (inp) inp.value = it.orderedQty;
    });
    recalculateTotals();
    quickPay("FULL");
    toast("Đã chọn giao đủ toàn bộ mặt hàng!", "success");
  }

  function quickPay(mode) {
    const totalActualStr = document.getElementById("dTotalActual").textContent;
    const totalActual = number(totalActualStr.replace(/[^0-9.-]/g, ""));
    const alreadyPaid = number(state.detail?.order?.totalPaid);
    const payInp = document.getElementById("dPayAmount");
    if (mode === "FULL") payInp.value = Math.max(0, totalActual - alreadyPaid);
    else if (mode === "ZERO") payInp.value = 0;
    recalcDebtOnly();
  }

  function addQuickPay(amt) {
    const payInp = document.getElementById("dPayAmount");
    payInp.value = number(payInp.value) + amt;
    recalcDebtOnly();
  }

  function previewFile(input, boxId) {
    const box = document.getElementById(boxId);
    if (!box) return;
    box.innerHTML = "";
    if (input.files && input.files[0]) {
      const f = input.files[0];
      if (f.type.startsWith("image/")) {
        box.innerHTML = `<img src="${URL.createObjectURL(f)}" class="kv-photo-preview">`;
      } else {
        box.innerHTML = `<div class="small text-muted mt-1"><i class="bi bi-file-earmark-pdf me-1"></i>${esc(f.name)}</div>`;
      }
    }
  }

  function applyProfile(sel) {
    const opt = sel.options[sel.selectedIndex];
    if (!opt || !opt.value) return;
    if (opt.dataset.type) document.getElementById("dVatEntityType").value = opt.dataset.type;
    document.getElementById("dVatTaxCode").value = opt.dataset.tax || "";
    document.getElementById("dVatName").value = opt.dataset.name || "";
    document.getElementById("dVatAddr").value = opt.dataset.addr || "";
    document.getElementById("dVatEmail").value = opt.dataset.email || "";
  }

  async function saveOrder(orderId) {
    showLoading("Đang lưu đơn hàng...", "Nén ảnh chứng từ và cập nhật công nợ");
    try {
      const items = state.detail.items.map((it, i) => ({
        rowKey: it.rowKey,
        deliveredQty: number(document.getElementById("itemQty_" + i).value),
        note: document.getElementById("itemNote_" + i)?.value || ""
      }));

      const deliveryPhotoRaw = await encodeFile(document.getElementById("dPhotoDelivery"));
      const paymentProofRaw = await encodeFile(document.getElementById("dPhotoPayment"));
      const detailOrder = state.detail && state.detail.order ? state.detail.order : {};
      const uploadRef = `${orderId}_${detailOrder.customerCode || "KH"}_${detailOrder.customerName || "KhachLe"}`;
      // Hai chứng từ độc lập: tải song song để giảm thời gian chờ trên mạng.
      const [deliveryPhoto, paymentProof] = await Promise.all([
        uploadEvidence(deliveryPhotoRaw, "01_HoaDonGiao_KyNhan", uploadRef),
        uploadEvidence(paymentProofRaw, "02_ChungTu_ThanhToan", uploadRef)
      ]);
      const reqVatEl = document.getElementById("dVatRequired");

      const res = await apiPost({
        action: "saveDeliveryAndPayment",
        orderId: orderId,
        items: items,
        deliveryPhoto: deliveryPhoto,
        paymentProof: paymentProof,
        paymentAmount: number(document.getElementById("dPayAmount").value),
        paymentMethod: document.getElementById("dPayMethod").value,
        deliveryNote: document.getElementById("dDeliveryNote").value,
        requireVat: reqVatEl ? reqVatEl.checked : false
      });

      if (!res || !res.success) throw new Error((res && res.error) || "Lỗi lưu dữ liệu");
      closeModal("orderModal");
      toast("Đã lưu giao hàng & công nợ thành công!", "success");
      await load();
    } catch (err) {
      toast("Lỗi: " + err.message, "danger");
    } finally {
      hideLoading();
    }
  }

  async function clearRecheck(orderId) {
    showLoading("Đang xác nhận đối soát...");
    try {
      const res = await apiPost({ action: "clearNeedRecheck", orderId });
      if (!res || !res.success) throw new Error((res && res.error) || "Lỗi xác nhận");
      toast("Đã xác nhận khớp phiếu tạm!", "success");
      openOrder(orderId);
      load();
    } catch (err) {
      toast("Lỗi: " + err.message, "danger");
    } finally {
      hideLoading();
    }
  }

  async function createVAT(orderId) {
    showLoading("Đang gửi yêu cầu VAT...");
    try {
      const res = await apiPost({
        action: "createVatRequest",
        orderId: orderId,
        entityType: document.getElementById("dVatEntityType").value,
        taxCode: document.getElementById("dVatTaxCode").value.trim(),
        companyName: document.getElementById("dVatName").value.trim(),
        address: document.getElementById("dVatAddr").value.trim(),
        email: document.getElementById("dVatEmail").value.trim(),
        vatAmount: number(document.getElementById("dVatAmount").value)
      });
      if (!res || !res.success) throw new Error((res && res.error) || "Lỗi tạo yêu cầu");
      toast("Đã gửi yêu cầu VAT cho Kế toán!", "success");
      openOrder(orderId);
      load();
    } catch (err) {
      toast("Lỗi: " + err.message, "danger");
    } finally {
      hideLoading();
    }
  }

  /* ============================================================
     5. THU GỘP NHIỀU HÓA ĐƠN
     ============================================================ */
  function renderMultiPicker() {
    const picker = document.getElementById("mpOrderPicker");
    if (!picker) return;
    const orders = state.orders.filter(o => number(o.debtRemaining) > 0);
    if (!orders.length) {
      picker.innerHTML = `<div class="small text-muted text-center py-3">Không có đơn hàng nào còn nợ.</div>`;
      return;
    }
    picker.innerHTML = orders.map(o => `
      <div class="form-check small py-1 border-bottom">
        <input class="form-check-input mp-chk" type="checkbox" id="mp_${esc(o.orderId)}" value="${esc(o.orderId)}" ${state.selectedMultiIds.has(o.orderId) ? "checked" : ""} onchange="KV.toggleMultiOrder('${esc(o.orderId)}', this.checked)">
        <label class="form-check-label w-100 d-flex justify-content-between" for="mp_${esc(o.orderId)}">
          <span><b>${esc(o.orderId)}</b> — ${esc(o.customerName)}</span>
          <span class="text-danger fw-bold">${money(o.debtRemaining)}</span>
        </label>
      </div>
    `).join("");
  }

  function toggleMultiOrder(id, isChecked) {
    if (isChecked) state.selectedMultiIds.add(id);
    else state.selectedMultiIds.delete(id);
    autoAllocateMulti();
  }

  function autoAllocateMulti() {
    const box = document.getElementById("mpAllocationsList");
    if (!box) return;
    const totalReceipt = number(document.getElementById("mpTotalAmount").value);
    let remainingPool = totalReceipt;

    const chosen = Array.from(state.selectedMultiIds)
      .map(id => state.orders.find(o => o.orderId === id))
      .filter(Boolean);

    if (!chosen.length) {
      box.innerHTML = "";
      document.getElementById("mpAllocatedText").textContent = "0đ";
      return;
    }

    box.innerHTML = chosen.map(o => {
      const d = number(o.debtRemaining);
      let suggested = 0;
      if (totalReceipt > 0 && remainingPool > 0) {
        suggested = Math.min(d, remainingPool);
        remainingPool -= suggested;
      }
      return `
        <div class="d-flex justify-content-between align-items-center gap-2 mb-1 small bg-light p-2 rounded border">
          <div style="flex:1;">
            <b>${esc(o.orderId)}</b> — ${esc(o.customerName)}
            <div class="text-muted">Còn nợ: ${money(d)}</div>
          </div>
          <input type="number" class="form-control form-control-sm fw-bold mp-line-amt" data-order="${esc(o.orderId)}" style="width:125px;" value="${suggested}" oninput="KV.recalcMultiSum()">
        </div>
      `;
    }).join("");

    recalcMultiSum();
  }

  function recalcMultiSum() {
    let sum = 0;
    document.querySelectorAll(".mp-line-amt").forEach(inp => sum += number(inp.value));
    document.getElementById("mpAllocatedText").textContent = money(sum);

    const declared = number(document.getElementById("mpTotalAmount").value);
    const warnEl = document.getElementById("mpDiffWarning");
    if (declared > 0 && sum !== declared) {
      warnEl.textContent = `Lệch: ${money(sum - declared)}`;
    } else {
      warnEl.textContent = "";
    }
  }

  async function submitMultiPayment() {
    const allocations = [];
    document.querySelectorAll(".mp-line-amt").forEach(inp => {
      const amt = number(inp.value);
      if (amt > 0) allocations.push({ orderId: inp.dataset.order, amount: amt });
    });
    if (!allocations.length) return toast("Vui lòng phân bổ số tiền > 0 cho ít nhất 1 đơn!", "warning");

    showLoading("Đang đồng bộ thanh toán gộp...", `Ghi nhận ${allocations.length} hóa đơn`);
    try {
      const fileRaw = await encodeFile(document.getElementById("mpProofFile"));
      const file = await uploadEvidence(fileRaw, "02_ChungTu_ThanhToan", "MULTI_PAYMENT_" + allocations.map(x => x.orderId).join("_"));
      const totalAmt = number(document.getElementById("mpTotalAmount").value) || allocations.reduce((s, x) => s + x.amount, 0);

      const res = await apiPost({
        action: "applyMultiOrderPayment",
        totalAmount: totalAmt,
        paymentMethod: document.getElementById("mpPaymentMethod").value,
        note: document.getElementById("mpNote").value.trim(),
        proofFile: file,
        allocations: allocations
      });

      if (!res || !res.success) throw new Error((res && res.error) || "Lỗi đồng bộ");
      state.selectedMultiIds.clear();
      document.getElementById("mpTotalAmount").value = "";
      document.getElementById("mpNote").value = "";
      document.getElementById("mpAllocationsList").innerHTML = "";
      toast(`Đã đồng bộ thanh toán vào ${res.processedCount} hóa đơn!`, "success");
      await load();
      switchTab("orders", document.querySelector('.bottom-nav [data-tab="orders"]'));
    } catch (err) {
      toast("Lỗi: " + err.message, "danger");
    } finally {
      hideLoading();
    }
  }

  /* ============================================================
     6. BÀN GIAO PHIẾU NỢ NPP
     ============================================================ */
  function renderHandover() {
    const container = document.getElementById("hoListContainer");
    if (!container) return;
    let list = state.handovers.slice();

    if (state.handoverFilter !== "ALL") {
      list = list.filter(h => h.status === state.handoverFilter);
    }

    if (!list.length) {
      container.innerHTML = `<div class="app-card text-center text-muted py-4">Chưa có phiếu nợ bàn giao phù hợp.</div>`;
      return;
    }

    container.innerHTML = list.map(h => {
      const diff = number(h.diff);
      const isDiff = diff !== 0;
      return `
        <div class="app-card mb-2">
          <div class="d-flex justify-content-between align-items-start">
            <div>
              <span class="fw-bold text-primary fs-6">Phiếu #${esc(h.slipCode)}</span>
              <span class="badge ${h.status === "DaDieuChinh" ? "bg-danger" : (h.status === "DaKhop" ? "bg-success" : "bg-warning text-dark")} ms-1">${esc(h.status)}</span>
            </div>
            <div class="fw-bold fs-6 ${isDiff ? "text-danger" : "text-dark"}">
              TT: ${money(h.actualAmount)}
            </div>
          </div>
          <div class="d-flex justify-content-between small fw-semibold mt-1">
            <span>${esc(h.customerName)}</span>
            <span class="text-muted">${esc(h.date || "—")}</span>
          </div>
          <div class="small text-muted mt-1">
            NPP bàn giao: <b>${money(h.amountNPP)}</b> | Lệch: <b class="${isDiff ? "text-danger" : "text-success"}">${diff > 0 ? "+" : ""}${money(diff)}</b>
          </div>
          ${h.reason ? `<div class="small text-danger mt-1"><i class="bi bi-info-circle me-1"></i>Lý do: ${esc(h.reason)}</div>` : ""}
          <div class="d-flex justify-content-between align-items-center mt-2 pt-2 border-top">
            <div>
              ${h.proofUrl ? `<a href="${esc(h.proofUrl)}" target="_blank" class="small text-decoration-none"><i class="bi bi-paperclip me-1"></i>Xem chứng từ</a>` : `<span class="small text-muted">Chưa có chứng từ</span>`}
            </div>
            <button type="button" class="btn btn-warning btn-sm fw-bold py-1 px-2" onclick="KV.openReconcile('${esc(h.batchCode)}', '${esc(h.slipCode)}')">
              <i class="bi bi-pencil-square me-1"></i>Đối soát / Sửa tiền
            </button>
          </div>
        </div>
      `;
    }).join("");
  }

  async function importHandover() {
    const batch = document.getElementById("hoBatchCode").value.trim();
    const raw = document.getElementById("hoPasteArea").value.trim();
    if (!batch || !raw) return toast("Vui lòng điền mã đợt và dán danh sách phiếu!", "warning");

    const items = raw.split(/\r?\n/).map(line => {
      const p = line.includes("\t") ? line.split("\t") : line.split("|");
      return {
        batchCode: batch,
        date: (p[0] || "").trim(),
        customerName: (p[1] || "").trim(),
        slipCode: (p[2] || "").trim(),
        amountNPP: number(String(p[3] || "0").replace(/[^\d.-]/g, "")),
        deliverer: (p[4] || "").trim(),
        deliveryDate: (p[5] || "").trim()
      };
    }).filter(x => x.slipCode);

    if (!items.length) return toast("Không tìm thấy mã phiếu hợp lệ!", "danger");

    showLoading("Đang nạp danh sách bàn giao...", `Xử lý ${items.length} phiếu`);
    try {
      const res = await apiPost({ action: "importHandoverDebtSlips", items });
      if (!res || !res.success) throw new Error((res && res.error) || "Lỗi nạp phiếu");
      toast(`Đã nạp xong: ${res.added} mới, ${res.updated} cập nhật!`, "success");
      document.getElementById("hoPasteArea").value = "";
      await load();
    } catch (err) {
      toast("Lỗi: " + err.message, "danger");
    } finally {
      hideLoading();
    }
  }

  function openReconcile(batchCode, slipCode) {
    const h = state.handovers.find(x => x.batchCode === batchCode && x.slipCode === slipCode);
    if (!h) return toast("Không tìm thấy phiếu bàn giao!", "danger");
    state.currentSlip = h;

    document.getElementById("recModalTitle").textContent = `Đối soát phiếu #${h.slipCode}`;
    document.getElementById("recSummary").innerHTML = `
      <div><b>Khách hàng:</b> ${esc(h.customerName)} | <b>Ngày:</b> ${esc(h.date)}</div>
      <div><b>Tiền NPP giao:</b> <span class="text-primary fw-bold">${money(h.amountNPP)}</span></div>
    `;
    document.getElementById("recActualAmount").value = h.actualAmount || h.amountNPP;
    document.getElementById("recReason").value = h.reason || "";
    modal("reconcileModal");
  }

  async function submitReconcile() {
    if (!state.currentSlip) return;
    showLoading("Đang lưu đối soát & chứng từ...");
    try {
      const fileRaw = await encodeFile(document.getElementById("recProofFile"));
      const file = fileRaw ? await uploadEvidence(fileRaw, "04_ChungTu_DoiSoat_PhieuNo", "PHIEU_" + state.currentSlip.slipCode) : null;
      const res = await apiPost({
        action: "reconcileHandoverSlip",
        batchCode: state.currentSlip.batchCode,
        slipCode: state.currentSlip.slipCode,
        actualAmount: number(document.getElementById("recActualAmount").value),
        reason: document.getElementById("recReason").value.trim(),
        proofFile: file
      });
      if (!res || !res.success) throw new Error((res && res.error) || "Lỗi cập nhật phiếu");
      closeModal("reconcileModal");
      toast(`Đã đối soát phiếu #${res.slipCode} (Lệch: ${money(res.diff)})!`, "success");
      await load();
    } catch (err) {
      toast("Lỗi: " + err.message, "danger");
    } finally {
      hideLoading();
    }
  }

  /* ============================================================
     7. KẾ TOÁN XỬ LÝ VAT
     ============================================================ */
  function renderVAT() {
    const container = document.getElementById("vatQueueContainer");
    if (!container) return;
    const list = state.vatRequests || [];

    if (!list.length) {
      container.innerHTML = `<div class="app-card text-center text-muted py-4">Chưa có yêu cầu xuất VAT nào.</div>`;
      return;
    }

    container.innerHTML = list.map((v, idx) => `
      <div class="app-card mb-2">
        <div class="d-flex justify-content-between align-items-start">
          <div>
            <span class="fw-bold text-primary fs-6">${esc(v.orderId)}</span>
            <span class="badge ${v.status === "2_DaXuat" ? "bg-success" : (v.status === "3_TuChoi_SuaLai" ? "bg-danger" : "bg-warning text-dark")} ms-1">${esc(v.status)}</span>
          </div>
          <span class="fw-bold fs-6 text-danger">${money(v.vatAmount)}</span>
        </div>
        <div class="small fw-bold mt-1">${esc(v.companyName)}</div>
        <div class="small text-muted">MST: ${esc(v.taxCode)} | ${esc(v.address)}</div>
        ${v.rejectReason ? `<div class="small text-danger mt-1">Lý do từ chối: ${esc(v.rejectReason)}</div>` : ""}
        <div class="d-flex justify-content-between align-items-center mt-2 pt-2 border-top">
          <div>
            ${v.paymentProofUrl ? `<a href="${esc(v.paymentProofUrl)}" target="_blank" class="small me-2">Chứng từ</a>` : ""}
            ${v.vatFileUrl ? `<a href="${esc(v.vatFileUrl)}" target="_blank" class="small text-success fw-bold">File HĐ VAT</a>` : ""}
          </div>
          <button type="button" class="btn btn-sm btn-dark fw-bold py-1 px-3" onclick="KV.openAccVat(${idx})">Xử lý</button>
        </div>
      </div>
    `).join("");
  }

  function openAccVat(idx) {
    const v = state.vatRequests[idx];
    if (!v) return;
    document.getElementById("accReqId").value = v.reqId;
    document.getElementById("accInvoiceNumber").value = v.invoiceNumber || "";
    document.getElementById("accSymbol").value = v.invoiceSerial || "";
    document.getElementById("accDate").value = v.invoiceDate ? v.invoiceDate.slice(0, 10) : new Date().toISOString().slice(0, 10);
    document.getElementById("accReason").value = v.rejectReason || "";
    document.getElementById("accInfo").innerHTML = `
      <div><b>Đơn:</b> ${esc(v.orderId)} | <b>MST:</b> ${esc(v.taxCode)}</div>
      <div><b>Cty:</b> ${esc(v.companyName)} — <b>Tiền:</b> <span class="text-danger fw-bold">${money(v.vatAmount)}</span></div>
    `;
    toggleAccFields();
    modal("accountantModal");
  }

  function toggleAccFields() {
    const rejected = document.getElementById("accStatus").value === "3_TuChoi_SuaLai";
    document.getElementById("accSuccessBox").style.display = rejected ? "none" : "block";
    document.getElementById("accRejectBox").style.display = rejected ? "block" : "none";
  }

  async function submitVATDecision() {
    showLoading("Đang lưu quyết định VAT...");
    try {
      const status = document.getElementById("accStatus").value;
      const fileRaw = status === "2_DaXuat" ? await encodeFile(document.getElementById("accFile")) : null;
      const file = fileRaw ? await uploadEvidence(fileRaw, "03_HoaDonDienTu_VAT", "VAT_" + document.getElementById("accReqId").value) : null;

      const res = await apiPost({
        action: "accountantUpdateVat",
        reqId: document.getElementById("accReqId").value,
        status: status,
        invoiceNumber: document.getElementById("accInvoiceNumber").value.trim(),
        invoiceSerial: document.getElementById("accSymbol").value.trim(),
        invoiceDate: document.getElementById("accDate").value,
        vatFile: file,
        reason: document.getElementById("accReason").value.trim()
      });

      if (!res || !res.success) throw new Error((res && res.error) || "Lỗi cập nhật VAT");
      closeModal("accountantModal");
      toast("Đã cập nhật hóa đơn VAT thành công!", "success");
      await load();
    } catch (err) {
      toast("Lỗi: " + err.message, "danger");
    } finally {
      hideLoading();
    }
  }

  /* ============================================================
     8. IMPORT FILE EXCEL KIOTVIET THEO LÔ
     ============================================================ */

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
  function openSettings() {
    document.getElementById("cfgGasUrl").value = gasUrl();
    document.getElementById("cfgGasUser").value = user();
    modal("settingsModal");
  }

  function saveSettings() {
    const u = document.getElementById("cfgGasUrl").value.trim();
    const n = document.getElementById("cfgGasUser").value.trim();
    if (!u) return toast("Vui lòng điền GAS Web App URL!", "danger");
    localStorage.setItem(KEY_URL, u);
    localStorage.setItem(KEY_USER, n || "Võ Quang Hiếu");
    closeModal("settingsModal");
    toast("Đã lưu cấu hình kết nối!", "success");
    load();
  }

  function snapshotPeriodChanged() {
    const type = document.getElementById("kvSnapshotPeriodType").value;
    const input = document.getElementById("kvSnapshotPeriod");
    input.type = type === "MONTH" ? "month" : (type === "WEEK" ? "date" : "text");
    input.value = "";
    input.placeholder = type === "QUARTER" ? "2026-Q1" : "";
    input.setAttribute("aria-label", type === "MONTH" ? "Chọn tháng" : (type === "QUARTER" ? "Nhập quý dạng YYYY-Q1" : "Chọn một ngày thuộc tuần cần tra cứu"));
  }

  /* Public Namespace */
  window.KV = {
    load, loadMoreOrders, switchTab, setFilter, filterHandover, snapshotPeriodChanged,
    openOrder, stepItemQty, recalculateTotals, recalcDebtOnly,
    setDeliverAll, quickPay, addQuickPay, previewFile, applyProfile,
    saveOrder, clearRecheck, createVAT,
    toggleMultiOrder, autoAllocateMulti, recalcMultiSum, submitMultiPayment,
    importHandover, openReconcile, submitReconcile,
    openAccVat, toggleAccFields, submitVATDecision,
    parseExcelFile, startImportBatch,
    openSettings, saveSettings
  };

  function updateNetworkStatus() {
    const el = document.getElementById("kvNetworkStatus");
    if (!el) return;
    const online = navigator.onLine;
    el.textContent = online ? "Trực tuyến" : "Ngoại tuyến";
    el.classList.toggle("text-bg-success", online);
    el.classList.toggle("text-bg-warning", !online);
    el.title = online ? "Có kết nối mạng" : "Mất mạng; tác vụ đã lưu cục bộ sẽ được giữ lại";
  }

  window.addEventListener("online", () => { updateNetworkStatus(); load(true); });
  window.addEventListener("offline", updateNetworkStatus);

  document.addEventListener("DOMContentLoaded", () => {
    updateNetworkStatus();
    const searchBox = document.getElementById("kvSearchInput");
    if (searchBox) searchBox.addEventListener("input", () => { clearTimeout(searchDebounceTimer); searchDebounceTimer = setTimeout(() => { if (!navigator.onLine) searchCachedOrdersOffline(searchBox.value); else load(true); }, 250); });
    if (!localStorage.getItem(KEY_URL)) {
      localStorage.setItem(KEY_URL, DEFAULT_GAS_URL);
    }
    load();
    restorePendingImport();
  });
})();
