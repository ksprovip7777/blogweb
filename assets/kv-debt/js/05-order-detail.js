"use strict";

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
