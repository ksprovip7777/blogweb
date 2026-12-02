"use strict";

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
