"use strict";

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
