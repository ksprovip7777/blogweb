"use strict";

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
