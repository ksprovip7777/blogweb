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
