"use strict";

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
