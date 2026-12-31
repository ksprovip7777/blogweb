"use strict";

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
