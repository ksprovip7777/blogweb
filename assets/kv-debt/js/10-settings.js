"use strict";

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
