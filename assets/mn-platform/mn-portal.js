/**
 * MN_PPTANSAIGON – Backend 2 Customer & Internal Operations Portal
 *
 * Mounts at #mn-platform-root in `customer` or `staff` mode.
 * Covers the complete operational lifecycle across all 6 roles:
 *   CUSTOMER, SALES, WAREHOUSE_DISPATCH, DRIVER, ACCOUNTANT, ADMIN
 *
 * Security invariants:
 * - Customer and staff sessions stay isolated via separate localStorage keys in api.js.
 * - All rendered values are escaped; image URLs only allow http/https.
 * - Pricing, VAT, delivery fees, RBAC, and record scopes are enforced server-side.
 * - Expired sessions (UNAUTHORIZED) automatically clear local tokens and return to login.
 */
(function () {
  'use strict';

  const ROOT_ID = 'mn-platform-root';
  const CART_KEY = 'mn_customer_cart_v1';
  const LANG_KEY = 'mn_lang_v1';

  const PORTAL_I18N = {
    vi: {
      locale: 'vi-VN',
      storeTitle: 'Cửa hàng trực tuyến',
      storeDesc: 'Mua sắm, báo giá trực tuyến và theo dõi đơn hàng của bạn',
      checkingConn: 'Đang kiểm tra kết nối…',
      customerAccess: 'TÀI KHOẢN KHÁCH HÀNG',
      customerTitle: 'Tài khoản khách hàng',
      phone: 'Số điện thoại',
      password: 'Mật khẩu',
      loginBtn: 'Đăng nhập',
      registerSummary: 'Chưa có tài khoản? Đăng ký ngay',
      fullName: 'Họ tên',
      emailOpt: 'Email (không bắt buộc)',
      pwdMin: 'Mật khẩu (tối thiểu 8 ký tự)',
      createAccount: 'Tạo tài khoản',
      asideDesc: 'Lưu địa chỉ giao hàng, nhận báo giá chính xác theo bảng giá, theo dõi tiến trình giao vận và yêu cầu hóa đơn VAT.',
      customerKicker: 'KHÁCH HÀNG',
      hello: 'Xin chào, ',
      guest: 'Quý khách',
      logout: 'Đăng xuất',
      tabCatalog: 'Sản phẩm',
      tabPromotions: 'Ưu đãi',
      tabCart: 'Giỏ hàng',
      tabOrders: 'Đơn hàng',
      tabPoints: 'Điểm thưởng',
      tabAddresses: 'Địa chỉ',
      tabProfile: 'Hồ sơ',
      loading: 'Đang tải…',
      loadingData: 'Đang tải dữ liệu…',
      processing: 'Đang xử lý…',
      catalogHeading: 'Danh mục Thủy Tinh Gia Dụng Lotus Glass',
      catalogSub: 'sản phẩm chính hãng · Chạm nhóm sản phẩm hoặc bấm 🎤 để nói',
      searchPh: 'Gõ không dấu (vd: coc quai, binh) hoặc bấm 🎤…',
      voiceBtn: '🎤 Nói',
      voiceTitle: 'Tìm bằng giọng nói',
      sortDefault: 'Sắp xếp: Mặc định',
      sortAsc: 'Tên sản phẩm: A → Z',
      sortDesc: 'Tên sản phẩm: Z → A',
      showing: 'Hiển thị',
      productsUnit: 'sản phẩm',
      emptySearch: 'Không tìm thấy sản phẩm phù hợp. Cô/Chú thử bấm nút "Tất cả" hoặc tìm bằng từ ngắn hơn.',
      priceAuto: 'Giá tính tự động theo bảng giá áp dụng',
      addCart: '+ Thêm vào giỏ',
      loadMore: 'Xem thêm sản phẩm',
      remainingSuffix: 'sản phẩm còn lại',
      promoHeading: 'Ưu đãi đang diễn ra',
      promoActive: 'Đang diễn ra',
      promoEmpty: 'Hiện chưa có chương trình khuyến mãi đang áp dụng.',
      cartHeading: 'Giỏ hàng',
      colProduct: 'Sản phẩm',
      colQty: 'Số lượng',
      remove: 'Xóa',
      cartHint: 'Giá, VAT và phí giao hàng sẽ được máy chủ tính chính xác ở bước tiếp theo.',
      checkoutStart: 'Tiếp tục đặt hàng',
      cartEmpty: 'Giỏ hàng đang trống.',
      ordersHeading: 'Lịch sử đơn hàng',
      colOrderCode: 'Mã đơn',
      colOrderDate: 'Ngày đặt',
      colStatus: 'Trạng thái',
      colPayment: 'Thanh toán',
      colTotal: 'Tổng tiền',
      ordersEmpty: 'Bạn chưa có đơn hàng nào.',
      sessionExpired: 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.',
      cartLoginHint: 'sản phẩm. Vui lòng đăng nhập bằng số điện thoại bên dưới để xem báo giá và đặt hàng.',
      addedToCartPrefix: 'Đã thêm',
      addedToCartQty: 'SL',
      addedToCartSuffix: 'vào giỏ hàng.',
      quickAll: 'Tất cả',
      quickCups: '🥃 Ly / Cốc',
      quickTea: '☕ Trà & Cà phê',
      quickBeer: '🍺 Bia & Rượu',
      quickPitcher: '🏺 Bình nước',
      quickJar: '🍱 Hũ / Hộp',
      quickBowl: '🥣 Chén / Tô / Đĩa',
      quickVase: '💐 Lọ hoa',
      quickGift: '🎁 Bộ quà tặng'
    },
    en: {
      locale: 'en-US',
      storeTitle: 'Online Storefront',
      storeDesc: 'Shop Lotus Glass glassware, get live server quotes and track orders',
      checkingConn: 'Checking connection…',
      customerAccess: 'CUSTOMER ACCESS',
      customerTitle: 'Customer Account',
      phone: 'Phone number',
      password: 'Password',
      loginBtn: 'Sign in',
      registerSummary: 'New here? Create an account',
      fullName: 'Full name',
      emailOpt: 'Email (optional)',
      pwdMin: 'Password (min 8 characters)',
      createAccount: 'Create account',
      asideDesc: 'Save delivery addresses, receive verified price-list quotes, track deliveries, and request e-VAT invoices.',
      customerKicker: 'CUSTOMER',
      hello: 'Welcome, ',
      guest: 'Valued Customer',
      logout: 'Sign out',
      tabCatalog: 'Products',
      tabPromotions: 'Promotions',
      tabCart: 'Cart',
      tabOrders: 'Orders',
      tabPoints: 'Rewards',
      tabAddresses: 'Addresses',
      tabProfile: 'Profile',
      loading: 'Loading…',
      loadingData: 'Loading data…',
      processing: 'Processing…',
      catalogHeading: 'Lotus Glass Household Glassware Catalog',
      catalogSub: 'authentic items · Tap a category or press 🎤 to speak',
      searchPh: 'Search glassware (e.g., mug, pitcher, vase) or tap 🎤…',
      voiceBtn: '🎤 Speak',
      voiceTitle: 'Voice search',
      sortDefault: 'Sort: Default',
      sortAsc: 'Name: A → Z',
      sortDesc: 'Name: Z → A',
      showing: 'Showing',
      productsUnit: 'products',
      emptySearch: 'No matching products found. Try "All" or a shorter keyword.',
      priceAuto: 'Live pricing calculated automatically by active price list',
      addCart: '+ Add to cart',
      loadMore: 'Load more products',
      remainingSuffix: 'more products',
      promoHeading: 'Active Promotions',
      promoActive: 'Active',
      promoEmpty: 'No active promotional campaigns right now.',
      cartHeading: 'Shopping Cart',
      colProduct: 'Product',
      colQty: 'Quantity',
      remove: 'Remove',
      cartHint: 'Prices, VAT, and delivery fees are verified by the server at checkout.',
      checkoutStart: 'Proceed to checkout',
      cartEmpty: 'Your cart is empty.',
      ordersHeading: 'Order History',
      colOrderCode: 'Order #',
      colOrderDate: 'Date',
      colStatus: 'Status',
      colPayment: 'Payment',
      colTotal: 'Total',
      ordersEmpty: 'You have no orders yet.',
      sessionExpired: 'Your session has expired. Please sign in again.',
      cartLoginHint: 'item(s) in cart. Please sign in with your phone number below for live quotes and checkout.',
      addedToCartPrefix: 'Added',
      addedToCartQty: 'Qty',
      addedToCartSuffix: 'to cart.',
      quickAll: 'All',
      quickCups: '🥃 Cups & Tumblers',
      quickTea: '☕ Tea & Coffee',
      quickBeer: '🍺 Beer & Wine',
      quickPitcher: '🏺 Pitchers',
      quickJar: '🍱 Jars & Containers',
      quickBowl: '🥣 Bowls & Plates',
      quickVase: '💐 Vases',
      quickGift: '🎁 Gift Sets'
    },
    zh: {
      locale: 'zh-TW',
      storeTitle: '線上官方商店',
      storeDesc: '選購 Lotus Glass 玻璃器皿、即時報價並追蹤訂單進度',
      checkingConn: '正在檢查連線…',
      customerAccess: '會員登入',
      customerTitle: '會員帳號',
      phone: '手機號碼',
      password: '密碼',
      loginBtn: '登入',
      registerSummary: '還沒有帳號？立即註冊',
      fullName: '姓名',
      emailOpt: '電子郵件（選填）',
      pwdMin: '密碼（至少 8 個字元）',
      createAccount: '建立帳號',
      asideDesc: '儲存收件地址、依價目表取得精準報價、追蹤物流進度並申請電子增值稅發票。',
      customerKicker: '尊貴會員',
      hello: '您好，',
      guest: '貴賓',
      logout: '登出',
      tabCatalog: '商品目錄',
      tabPromotions: '優惠活動',
      tabCart: '購物車',
      tabOrders: '我的訂單',
      tabPoints: '會員點數',
      tabAddresses: '收件地址',
      tabProfile: '個人資料',
      loading: '載入中…',
      loadingData: '正在載入資料…',
      processing: '處理中…',
      catalogHeading: 'Lotus Glass 家用玻璃商品目錄',
      catalogSub: '款正品 · 點選分類或按 🎤 語音搜尋',
      searchPh: '輸入商品關鍵字或按 🎤 語音搜尋…',
      voiceBtn: '🎤 語音',
      voiceTitle: '語音搜尋',
      sortDefault: '排序：預設',
      sortAsc: '名稱：A → Z',
      sortDesc: '名稱：Z → A',
      showing: '顯示',
      productsUnit: '項商品',
      emptySearch: '找不到符合的商品。請點擊「全部」或嘗試較短的關鍵字。',
      priceAuto: '價格由系統依適用價目表自動計算',
      addCart: '+ 加入購物車',
      loadMore: '載入更多商品',
      remainingSuffix: '項商品',
      promoHeading: '進行中的優惠活動',
      promoActive: '進行中',
      promoEmpty: '目前尚無進行中的促銷活動。',
      cartHeading: '購物車',
      colProduct: '商品',
      colQty: '數量',
      remove: '移除',
      cartHint: '價格、增值稅與運費將於結帳步驟由伺服器精準計算。',
      checkoutStart: '前往結帳',
      cartEmpty: '購物車目前是空的。',
      ordersHeading: '訂單紀錄',
      colOrderCode: '訂單編號',
      colOrderDate: '下單日期',
      colStatus: '狀態',
      colPayment: '付款狀態',
      colTotal: '總金額',
      ordersEmpty: '您目前沒有任何訂單。',
      sessionExpired: '登入階段已過期，請重新登入。',
      cartLoginHint: '件商品。請於下方使用手機號碼登入以查看報價並結帳。',
      addedToCartPrefix: '已加入',
      addedToCartQty: '數量',
      addedToCartSuffix: '至購物車。',
      quickAll: '全部',
      quickCups: '🥃 水杯 / 玻璃杯',
      quickTea: '☕ 茶具與咖啡杯',
      quickBeer: '🍺 啤酒與酒杯',
      quickPitcher: '🏺 玻璃水壺',
      quickJar: '🍱 密封罐 / 保鮮盒',
      quickBowl: '🥣 碗盤餐具',
      quickVase: '💐 玻璃花瓶',
      quickGift: '🎁 禮盒組'
    }
  };

  function normalizePortalLang(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'en' || s === 'en-us' || s === 'en-gb') return 'en';
    if (s === 'zh' || s === 'zh-tw' || s === 'zh-cn' || s === 'zh-hant' || s === 'zh-hans') return 'zh';
    return 'vi';
  }

  function currentPortalLang() {
    if (portalMode() === 'staff') return 'vi';
    if (typeof window !== 'undefined' && window.MN_CURRENT_LANG) {
      return normalizePortalLang(window.MN_CURRENT_LANG);
    }
    try {
      const stored = localStorage.getItem(LANG_KEY);
      if (stored) return normalizePortalLang(stored);
    } catch (_) {}
    return 'vi';
  }

  function t(key) {
    const lang = currentPortalLang();
    const dict = PORTAL_I18N[lang] || PORTAL_I18N.vi;
    return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : (PORTAL_I18N.vi[key] || key);
  }

  const $ = (selector, root = document) => root.querySelector(selector);
  const host = () => document.getElementById(ROOT_ID);
  const portalMode = () => String((host() && host().dataset.portalMode) || 'customer').toLowerCase();

  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  const safeImageUrl = url => {
    const raw = String(url || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : '';
    } catch (_) {
      return '';
    }
  };

  const money = value => new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND'
  }).format(Number(value) || 0);

  const shortDate = value => {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return new Intl.DateTimeFormat(t('locale'), {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit'
    }).format(d);
  };

  const genKey = prefix => {
    const rand = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    return String(prefix || 'MN') + '-' + Date.now().toString(36).toUpperCase() + '-' + rand.toUpperCase();
  };

  function statusBadge(status) {
    const s = String(status || '—').toUpperCase();
    let tone = 'neutral';
    if (['ACTIVE', 'CONFIRMED', 'DELIVERED', 'PAID', 'READY', 'ALLOCATED', 'APPROVED', 'RECEIVED', 'ISSUED', 'COMPLETED'].includes(s)) tone = 'ok';
    else if (['PENDING', 'DRAFT', 'PLANNED', 'IN_TRANSIT', 'PARTIAL', 'PARTIALLY_ALLOCATED', 'PARTIALLY_DELIVERED', 'WAITING_INBOUND', 'RUNNING', 'SCHEDULED'].includes(s)) tone = 'warn';
    else if (['CANCELLED', 'FAILED', 'REJECTED', 'DELIVERY_EXCEPTION', 'UNPAID', 'RETURNED', 'REVERSED', 'ERROR', 'SUSPENDED'].includes(s)) tone = 'bad';
    return '<span class="mn-badge mn-badge-' + tone + '">' + esc(s) + '</span>';
  }

  let mnDriverGpsWatchId = null;
  let mnDriverGpsLastSentAt = 0;

  const state = {
    view: 'customer',
    customer: null,
    staff: null,
    activeCustomerTab: 'catalog',
    activeStaffTab: 'orders',
    products: [],
    catalogQuery: '',
    catalogSort: 'default',
    catalogVisible: 24,
    cart: [],
    checkout: null,
    checkoutKey: '',
    staffCustomer: null,
    staffOrderItems: [],
    staffOrderQuote: null,
    staffOrderKey: '',
    staffOrderFilter: '',
    staffOrderSearch: '',
    currentShipmentId: '',
    currentOrderId: '',
    warehousesCache: [],
    lastReceiptId: '',
    lastAdjustmentId: '',
    lastFinanceReceiptId: '',
    lastFinanceAllocationId: '',
    lastSupplierEntryId: '',
    lastVatRequestId: '',
    lastNoticeId: '',
    lastCampaignId: '',
    lastRuleId: '',
    lastSnapshotId: ''
  };

  function loadCart() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      state.cart = Array.isArray(parsed)
        ? parsed.filter(x => x && x.productId && Number(x.quantity) > 0)
        : [];
    } catch (_) {
      state.cart = [];
    }
  }

  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (_) {}
  }

  function cartCount() {
    return state.cart.reduce((sum, x) => sum + (Number(x.quantity) || 0), 0);
  }

  function removeAccents(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }

  function refreshCartBadge() {
    const c = cartCount();
    const el = $('#mn-cart-badge');
    if (el) el.textContent = String(c);
    try { window.dispatchEvent(new CustomEvent('mn:cart-updated', { detail: { count: c } })); } catch (_) {}
  }

  function renderCatalogGridOnly() {
    const grid = $('#mn-product-grid');
    const info = $('#mn-catalog-info');
    const moreWrap = $('#mn-loadmore-wrap');
    if (!grid) return;

    const q = removeAccents((state.catalogQuery || '').trim());
    let list = state.products.map((x, idx) => ({ x, idx })).filter(item => {
      if (!q) return true;
      const hay = removeAccents([item.x.productName, item.x.sku, item.x.brand, item.x.material, item.x.categoryName].filter(Boolean).join(' '));
      return hay.includes(q);
    });

    if (state.catalogSort === 'name_asc') {
      list.sort((a, b) => String(a.x.productName || '').localeCompare(String(b.x.productName || ''), 'vi'));
    } else if (state.catalogSort === 'name_desc') {
      list.sort((a, b) => String(b.x.productName || '').localeCompare(String(a.x.productName || ''), 'vi'));
    }

    const total = list.length;
    const shown = Math.min(state.catalogVisible, total);
    if (info) {
      info.innerHTML = esc(t('showing')) + ' <strong>' + shown + '</strong> / <strong>' + total + '</strong> ' + esc(t('productsUnit'));
    }

    if (!total) {
      grid.innerHTML = '<p class="mn-empty">' + esc(t('emptySearch')) + '</p>';
      if (moreWrap) moreWrap.hidden = true;
      return;
    }

    grid.innerHTML = list.slice(0, shown).map(({ x, idx }) => {
      const img = safeImageUrl(x.mainImageUrl);
      const specs = [x.brand, x.material].filter(Boolean).map(s => '<span class="mn-spec-tag">' + esc(s) + '</span>').join('');
      return '<article class="mn-product"><div class="mn-product-image">' +
        (img ? '<img loading="lazy" decoding="async" src="' + esc(img) + '" alt="' + esc(x.productName) + '">' : '<span>Lotus Glass</span>') +
        '</div><div class="mn-product-body">' +
          '<div class="mn-product-meta"><span class="mn-sku-pill">' + esc(x.sku || 'LOTUS') + '</span></div>' +
          '<h4>' + esc(x.productName) + '</h4>' +
          (specs ? '<div class="mn-spec-row">' + specs + '</div>' : '') +
          '<span class="mn-muted">' + esc(t('priceAuto')) + '</span>' +
          '<button type="button" class="mn-btn mn-primary mn-add-cart" data-action="add-cart" data-index="' + idx + '">' + esc(t('addCart')) + '</button>' +
        '</div></article>';
    }).join('');

    if (moreWrap) {
      if (total > shown) {
        moreWrap.hidden = false;
        const btn = $('#mn-loadmore-btn');
        if (btn) btn.textContent = t('loadMore') + ' (' + (total - shown) + ' ' + t('remainingSuffix') + ')';
      } else {
        moreWrap.hidden = true;
      }
    }
  }

  let toastTimer = null;
  function note(message, isError) {
    const el = $('#mn-toast');
    if (!el) return;
    el.textContent = String(message || '');
    el.hidden = false;
    el.className = 'mn-toast ' + (isError ? 'mn-toast-error' : 'mn-toast-success');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, isError ? 7500 : 4500);
  }

  function btnBusy(btn, busy) {
    if (!btn) return;
    if (busy) {
      btn.dataset.old = btn.textContent;
      btn.disabled = true;
      btn.textContent = t('processing');
    } else {
      btn.disabled = false;
      if (btn.dataset.old) btn.textContent = btn.dataset.old;
    }
  }

  function handleUnauthorized(err) {
    if (!err || err.code !== 'UNAUTHORIZED') return false;
    stopGpsWatcherLocal();
    if (state.view === 'staff') {
      if (typeof clearStaffSession_ === 'function') clearStaffSession_();
      state.staff = null;
    } else {
      if (typeof clearCustomerSession_ === 'function') clearCustomerSession_();
      state.customer = null;
    }
    render();
    note(t('sessionExpired'), true);
    return true;
  }

  async function task(btn, fn) {
    btnBusy(btn, true);
    try {
      await fn();
    } catch (err) {
      if (!handleUnauthorized(err)) {
        note((err && err.message) || 'Có lỗi xảy ra.', true);
      }
    } finally {
      btnBusy(btn, false);
    }
  }

  function stopGpsWatcherLocal() {
    if (mnDriverGpsWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(mnDriverGpsWatchId);
    }
    mnDriverGpsWatchId = null;
  }

  function staffRoles() {
    const u = (state.staff && state.staff.user) || {};
    return Array.isArray(u.roleCodes) ? u.roleCodes : [];
  }

  function staffHasRole(roleCode) {
    const u = (state.staff && state.staff.user) || {};
    if (roleCode === 'ADMIN' && u.userType === 'ADMIN') return true;
    return staffRoles().includes(roleCode);
  }

  function defaultStaffTab() {
    if (staffHasRole('ADMIN') || staffHasRole('SALES')) return 'orders';
    if (staffHasRole('WAREHOUSE_DISPATCH')) return 'inventory';
    if (staffHasRole('DRIVER')) return 'shipments';
    if (staffHasRole('ACCOUNTANT')) return 'finance';
    return 'orders';
  }

  // ==================== SHELL & AUTH ====================

  function shell() {
    const mode = portalMode();
    state.view = mode === 'staff' ? 'staff' : 'customer';
    const isStaff = state.view === 'staff';
    host().innerHTML =
      '<section class="mn-shell">' +
        '<header class="mn-head">' +
          '<div>' +
            '<span class="mn-kicker">MN · PPTANSAIGON</span>' +
            '<h1 id="mn-shell-title">' + esc(isStaff ? 'Cổng vận hành nội bộ' : t('storeTitle')) + '</h1>' +
            '<p id="mn-shell-desc">' + esc(isStaff
              ? 'Quản trị đơn hàng, kho, giao vận, công nợ, hóa đơn VAT và hệ thống'
              : t('storeDesc')) + '</p>' +
          '</div>' +
          '<span id="mn-api-status" class="mn-status" role="status">' + esc(isStaff ? 'Đang kiểm tra kết nối…' : t('checkingConn')) + '</span>' +
        '</header>' +
        '<div id="mn-toast" class="mn-toast" role="alert" hidden></div>' +
        '<main id="mn-view"></main>' +
        '<footer class="mn-foot">MN_PPTANSAIGON · Backend 2</footer>' +
      '</section>';

    host().addEventListener('click', onClick);
    host().addEventListener('submit', onSubmit);
    host().addEventListener('input', onInput);
    host().addEventListener('change', onChange);
  }

  function renderAuth(isStaff) {
    return (
      '<div class="mn-auth-grid">' +
        '<section class="mn-panel">' +
          '<span class="mn-kicker">' + esc(isStaff ? 'STAFF ACCESS' : t('customerAccess')) + '</span>' +
          '<h2>' + esc(isStaff ? 'Đăng nhập nhân viên / Quản trị' : t('customerTitle')) + '</h2>' +
          '<form data-form="' + (isStaff ? 'staff-login' : 'customer-login') + '">' +
            '<label>' + esc(isStaff ? 'Số điện thoại' : t('phone')) + '<input name="phone" inputmode="tel" required autocomplete="username" placeholder="09xx xxx xxx"></label>' +
            '<label>' + esc(isStaff ? 'Mật khẩu' : t('password')) + '<input name="password" type="password" required autocomplete="current-password"></label>' +
            '<button class="mn-btn mn-primary" type="submit">' + esc(isStaff ? 'Đăng nhập' : t('loginBtn')) + '</button>' +
          '</form>' +
          (isStaff
            ? '<p class="mn-muted mn-mt">Tài khoản nhân viên do Admin cấp và phân quyền trên máy chủ Backend 2.</p>'
            : '<details class="mn-register-box"><summary>' + esc(t('registerSummary')) + '</summary>' +
                '<form data-form="register">' +
                  '<label>' + esc(t('fullName')) + '<input name="fullName" minlength="2" maxlength="120" required></label>' +
                  '<label>' + esc(t('phone')) + '<input name="phone" inputmode="tel" required></label>' +
                  '<label>' + esc(t('emailOpt')) + '<input name="email" type="email"></label>' +
                  '<label>' + esc(t('pwdMin')) + '<input name="password" type="password" minlength="8" maxlength="128" required autocomplete="new-password"></label>' +
                  '<button class="mn-btn mn-primary" type="submit">' + esc(t('createAccount')) + '</button>' +
                '</form></details>') +
        '</section>' +
        '<aside class="mn-panel mn-aside">' +
          '<h3>' + esc(isStaff ? 'Quyền và bảo mật' : t('customerTitle')) + '</h3>' +
          '<p>' + esc(isStaff
            ? 'Mọi nghiệp vụ đều được kiểm tra phiên đăng nhập, phân quyền RBAC và phạm vi dữ liệu ngay tại Backend 2.'
            : t('asideDesc')) + '</p>' +
        '</aside>' +
      '</div>'
    );
  }

  function renderCustomerHome() {
    const u = (state.customer && state.customer.user) || {};
    return (
      '<section class="mn-welcome">' +
        '<div>' +
          '<span class="mn-kicker">' + esc(t('customerKicker')) + '</span>' +
          '<h2>' + esc(t('hello')) + esc(u.fullName || t('guest')) + '</h2>' +
          '<p>' + esc(u.phone || '') + (u.email ? ' · ' + esc(u.email) : '') + '</p>' +
        '</div>' +
        '<button type="button" class="mn-btn mn-outline" data-action="logout-customer">' + esc(t('logout')) + '</button>' +
      '</section>' +
      '<nav class="mn-subtabs" aria-label="Menu khách hàng">' +
        '<button type="button" data-customer="catalog">' + esc(t('tabCatalog')) + '</button>' +
        '<button type="button" data-customer="promotions">' + esc(t('tabPromotions')) + '</button>' +
        '<button type="button" data-customer="cart">' + esc(t('tabCart')) + ' <span id="mn-cart-badge" class="mn-pill">' + cartCount() + '</span></button>' +
        '<button type="button" data-customer="orders">' + esc(t('tabOrders')) + '</button>' +
        '<button type="button" data-customer="points">' + esc(t('tabPoints')) + '</button>' +
        '<button type="button" data-customer="addresses">' + esc(t('tabAddresses')) + '</button>' +
        '<button type="button" data-customer="profile">' + esc(t('tabProfile')) + '</button>' +
      '</nav>' +
      '<section id="mn-customer-panel" class="mn-panel">' + esc(t('loading')) + '</section>'
    );
  }

  function renderStaffHome() {
    const u = (state.staff && state.staff.user) || {};
    const roleText = staffRoles().join(', ') || u.userType || 'STAFF';
    const isAdmin = staffHasRole('ADMIN');
    const isSales = staffHasRole('SALES');
    const isWh = staffHasRole('WAREHOUSE_DISPATCH');
    const isDriver = staffHasRole('DRIVER');
    const isAcc = staffHasRole('ACCOUNTANT');

    let nav = '';
    if (isAdmin || isSales || isWh) nav += '<button type="button" data-staff="orders">Đơn hàng</button>';
    if (isAdmin || isSales) nav += '<button type="button" data-staff="create-order">Lên đơn &amp; CRM</button>';
    if (isAdmin || isWh || isSales) nav += '<button type="button" data-staff="inventory">Kho &amp; Phân bổ</button>';
    if (isAdmin || isWh || isDriver) nav += '<button type="button" data-staff="shipments">Giao vận</button>';
    if (isAdmin || isAcc) nav += '<button type="button" data-staff="finance">Kế toán &amp; VAT</button>';
    if (isAdmin) {
      nav += '<button type="button" data-staff="catalog-admin">Danh mục &amp; Giá</button>';
      nav += '<button type="button" data-staff="users">Quản trị hệ thống</button>';
    }

    return (
      '<section class="mn-welcome">' +
        '<div>' +
          '<span class="mn-kicker">STAFF WORKSPACE</span>' +
          '<h2>' + esc(u.fullName || 'Nhân viên') + '</h2>' +
          '<p>' + esc(u.phone || '') + ' · ' + esc(roleText) + '</p>' +
        '</div>' +
        '<button type="button" class="mn-btn mn-outline" data-action="logout-staff">Đăng xuất</button>' +
      '</section>' +
      '<nav class="mn-subtabs" aria-label="Menu nội bộ">' + nav + '</nav>' +
      '<section id="mn-staff-panel" class="mn-panel">Đang tải…</section>'
    );
  }

  function render() {
    const viewEl = $('#mn-view');
    if (!viewEl) return;
    if (state.view === 'staff') {
      viewEl.innerHTML = state.staff ? renderStaffHome() : renderAuth(true);
      if (state.staff) loadStaff(state.activeStaffTab || defaultStaffTab());
    } else {
      viewEl.innerHTML = state.customer ? renderCustomerHome() : renderAuth(false);
      if (state.customer) loadCustomer(state.activeCustomerTab || 'catalog');
    }
  }

  // ==================== CUSTOMER PORTAL ====================

  async function loadCustomer(tab) {
    state.activeCustomerTab = tab;
    const p = $('#mn-customer-panel');
    if (!p) return;
    if (tab === 'catalog') {
      p.innerHTML = '<div class="mn-skeleton-grid"><div class="mn-skeleton"></div><div class="mn-skeleton"></div><div class="mn-skeleton"></div><div class="mn-skeleton"></div></div>';
    } else {
      p.innerHTML = '<div class="mn-loading">Đang tải dữ liệu…</div>';
    }
    document.querySelectorAll('[data-customer]').forEach(x => x.classList.toggle('active', x.dataset.customer === tab));

    try {
      if (tab === 'catalog') {
        const r = await mnBackend2Request('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } });
        state.products = r.items || [];
        state.catalogVisible = 24;
        const quickCats = [
          { label: t('quickAll'), q: '' },
          { label: t('quickCups'), q: 'Ly' },
          { label: t('quickTea'), q: 'Tra' },
          { label: t('quickBeer'), q: 'Bia' },
          { label: t('quickPitcher'), q: 'Binh' },
          { label: t('quickJar'), q: 'Hop' },
          { label: t('quickBowl'), q: 'Chen' },
          { label: t('quickVase'), q: 'Hoa' },
          { label: t('quickGift'), q: 'Bo' }
        ];
        p.innerHTML =
          '<div class="mn-panel-title"><div><h3>' + esc(t('catalogHeading')) + '</h3><p>' + Number(r.total || 0) + ' ' + esc(t('catalogSub')) + '</p></div>' +
          '<div class="mn-search-wrap">' +
            '<input id="mn-search" class="mn-search" type="search" value="' + esc(state.catalogQuery || '') + '" placeholder="' + esc(t('searchPh')) + '">' +
            '<button type="button" class="mn-btn mn-outline mn-voice-btn" data-action="voice-search" title="' + esc(t('voiceTitle')) + '">' + esc(t('voiceBtn')) + '</button>' +
          '</div></div>' +
          '<div class="mn-quick-chips" role="group" aria-label="Lọc nhanh loại thủy tinh">' +
            quickCats.map((item, idx) =>
              '<button type="button" class="mn-chip-btn' + ((state.catalogQuery || '') === item.q && (idx === 0 || item.q) ? ' active' : '') + '" data-action="quick-cat" data-query="' + esc(item.q) + '">' + esc(item.label) + '</button>'
            ).join('') +
          '</div>' +
          '<div class="mn-catalog-toolbar">' +
            '<div id="mn-catalog-info" class="mn-muted"></div>' +
            '<select id="mn-catalog-sort" class="mn-sort-select" aria-label="Sắp xếp sản phẩm">' +
              '<option value="default"' + (state.catalogSort === 'default' ? ' selected' : '') + '>' + esc(t('sortDefault')) + '</option>' +
              '<option value="name_asc"' + (state.catalogSort === 'name_asc' ? ' selected' : '') + '>' + esc(t('sortAsc')) + '</option>' +
              '<option value="name_desc"' + (state.catalogSort === 'name_desc' ? ' selected' : '') + '>' + esc(t('sortDesc')) + '</option>' +
            '</select>' +
          '</div>' +
          '<div id="mn-product-grid" class="mn-product-grid"></div>' +
          '<div id="mn-loadmore-wrap" class="mn-loadmore-wrap" hidden><button id="mn-loadmore-btn" type="button" class="mn-btn mn-outline" data-action="catalog-loadmore">' + esc(t('loadMore')) + '</button></div>';
        renderCatalogGridOnly();
      } else if (tab === 'promotions') {
        const r = await mnBackend2Request('mnPromotionListCustomerCampaigns', { filters: { limit: 50, offset: 0 } });
        const a = r.items || [];
        p.innerHTML = '<h3>' + esc(t('promoHeading')) + '</h3>' + (a.length
          ? '<div class="mn-promo-grid">' + a.map(x =>
              '<article class="mn-address"><span class="mn-pill">' + esc(t('promoActive')) + '</span><h4>' + esc(x.campaignName) + '</h4>' +
              '<p>' + esc(x.description || '') + '</p><small>' + esc(shortDate(x.startsAt)) + ' – ' + esc(shortDate(x.endsAt)) + '</small></article>'
            ).join('') + '</div>'
          : '<p class="mn-empty">' + esc(t('promoEmpty')) + '</p>');
      } else if (tab === 'cart') {
        const rows = state.cart;
        p.innerHTML = '<h3>' + esc(t('cartHeading')) + ' (' + cartCount() + ')</h3>' + (rows.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>' + esc(t('colProduct')) + '</th><th>SKU</th><th>' + esc(t('colQty')) + '</th><th></th></tr></thead><tbody>' +
            rows.map((x, i) =>
              '<tr><td><strong>' + esc(x.productName) + '</strong></td><td>' + esc(x.sku || '') + '</td>' +
              '<td><div class="mn-qty-stepper">' +
                '<button type="button" class="mn-qty-btn" data-action="cart-dec" data-index="' + i + '" aria-label="Giảm số lượng">−</button>' +
                '<input class="mn-cart-qty" type="number" inputmode="numeric" min="1" max="999" value="' + Number(x.quantity) + '" data-index="' + i + '">' +
                '<button type="button" class="mn-qty-btn" data-action="cart-inc" data-index="' + i + '" aria-label="Tăng số lượng">+</button>' +
              '</div></td>' +
              '<td><button type="button" class="mn-link" data-action="remove-cart" data-index="' + i + '">' + esc(t('remove')) + '</button></td></tr>'
            ).join('') + '</tbody></table></div>' +
            '<p class="mn-muted mn-mt-sm">' + esc(t('cartHint')) + '</p>' +
            '<button type="button" class="mn-btn mn-primary mn-mt-sm" data-action="checkout-start">' + esc(t('checkoutStart')) + '</button>'
          : '<p class="mn-empty">' + esc(t('cartEmpty')) + '</p>');
      } else if (tab === 'checkout') {
        const ar = await listCustomerAddresses();
        const addresses = ar.items || [];
        if (!addresses.length) {
          p.innerHTML = '<p class="mn-empty">Bạn cần thêm địa chỉ giao hàng trước khi đặt hàng.</p><button type="button" class="mn-btn mn-outline" data-customer="addresses">Quản lý địa chỉ</button>';
          return;
        }
        const selected = addresses.find(x => x.is_default) || addresses[0];
        const opts = await mnBackend2Request('mnCatalogListCustomerDeliveryOptions', { input: { address_id: selected.address_id } });
        const types = opts.items || [];
        p.innerHTML =
          '<h3>Thông tin giao hàng</h3>' +
          '<form class="mn-form-grid" data-form="checkout-quote">' +
            '<label>Địa chỉ nhận hàng<select name="address_id" required>' +
              addresses.map(x => '<option value="' + esc(x.address_id) + '"' + (x.address_id === selected.address_id ? ' selected' : '') + '>' +
                esc(x.recipient_name + ' · ' + [x.address_line, x.district, x.province].filter(Boolean).join(', ')) + '</option>').join('') +
            '</select></label>' +
            '<label>Hình thức giao hàng<select name="delivery_type" required>' +
              types.map(x => '<option value="' + esc(x.deliveryType) + '">' + esc(x.deliveryType) + '</option>').join('') +
            '</select></label>' +
            '<label>Thời gian mong muốn<input type="datetime-local" name="requested_delivery_at"></label>' +
            '<label class="mn-span-2">Ghi chú đơn hàng<textarea name="customer_note" rows="2"></textarea></label>' +
            '<button class="mn-btn mn-primary" type="submit"' + (!types.length ? ' disabled' : '') + '>Tính báo giá từ máy chủ</button>' +
          '</form>' +
          (!types.length ? '<p class="mn-error mn-mt-sm">Chưa có quy tắc phí giao cho địa chỉ này. Vui lòng liên hệ cửa hàng.</p>' : '');
      } else if (tab === 'orders') {
        const r = await listMyOrders({ limit: 50, offset: 0 });
        const a = r.items || [];
        p.innerHTML = '<h3>' + esc(t('ordersHeading')) + ' (' + Number(r.total || 0) + ')</h3>' + (a.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>' + esc(t('colOrderCode')) + '</th><th>' + esc(t('colOrderDate')) + '</th><th>' + esc(t('colStatus')) + '</th><th>' + esc(t('colPayment')) + '</th><th>' + esc(t('colTotal')) + '</th></tr></thead><tbody>' +
            a.map(x =>
              '<tr><td><button type="button" class="mn-link" data-action="customer-order-detail" data-id="' + esc(x.sales_order_id) + '">' + esc(x.order_code) + '</button></td>' +
              '<td>' + esc(shortDate(x.order_date)) + '</td>' +
              '<td>' + statusBadge(x.fulfillment_status) + ' ' + statusBadge(x.delivery_status) + '</td>' +
              '<td>' + statusBadge(x.payment_status) + '</td>' +
              '<td><strong>' + money(x.grand_total) + '</strong></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">' + esc(t('ordersEmpty')) + '</p>');
      } else if (tab === 'points') {
        const r = await mnBackend2Request('mnFinanceGetLoyaltyBalance', {});
        p.innerHTML =
          '<h3>Điểm tích lũy</h3>' +
          '<div class="mn-address"><span class="mn-kicker">SỐ DƯ HIỆN TẠI</span>' +
          '<h2 class="mn-kpi-num">' + Number(r.balance || 0).toLocaleString('vi-VN') + ' điểm</h2>' +
          '<p class="mn-muted">Điểm tích lũy nội bộ MN_PPTANSAIGON.</p></div>';
      } else if (tab === 'addresses') {
        const r = await listCustomerAddresses();
        const a = r.items || [];
        p.innerHTML =
          '<h3>Địa chỉ giao hàng (' + a.length + ')</h3>' +
          '<div class="mn-address-list">' + a.map(x =>
            '<article class="mn-address"><strong>' + esc(x.recipient_name) + ' · ' + esc(x.recipient_phone) + '</strong>' +
            '<p>' + esc([x.address_line, x.ward, x.district, x.province].filter(Boolean).join(', ')) + '</p>' +
            (x.is_default ? '<span class="mn-pill">Mặc định</span>' : '<button type="button" class="mn-link" data-action="default-address" data-id="' + esc(x.address_id) + '">Đặt mặc định</button>') +
            '</article>'
          ).join('') + '</div>' +
          '<form class="mn-form-grid" data-form="address">' +
            '<label>Người nhận<input name="recipient_name" required></label>' +
            '<label>Điện thoại<input name="recipient_phone" inputmode="tel" required></label>' +
            '<label>Tỉnh / Thành phố<input name="province" required></label>' +
            '<label>Quận / Huyện<input name="district"></label>' +
            '<label>Phường / Xã<input name="ward"></label>' +
            '<label class="mn-span-2">Địa chỉ chi tiết<input name="address_line" required></label>' +
            '<label class="mn-span-2">Ghi chú giao hàng<input name="access_instructions"></label>' +
            '<button class="mn-btn mn-primary" type="submit">Lưu địa chỉ</button>' +
          '</form>';
      } else if (tab === 'profile') {
        const u = (state.customer && state.customer.user) || {};
        p.innerHTML =
          '<h3>Thông tin tài khoản</h3>' +
          '<p class="mn-muted">Số điện thoại đăng nhập: <strong>' + esc(u.phone || '') + '</strong></p>' +
          '<form class="mn-form-grid" data-form="customer-profile">' +
            '<label>Họ tên<input name="full_name" value="' + esc(u.fullName || '') + '" minlength="2" maxlength="120" required></label>' +
            '<label>Email (không bắt buộc)<input name="email" type="email" value="' + esc(u.email || '') + '"></label>' +
            '<button class="mn-btn mn-primary" type="submit">Cập nhật hồ sơ</button>' +
          '</form>';
      }
    } catch (err) {
      if (!handleUnauthorized(err)) p.innerHTML = '<div class="mn-error">' + esc(err.message) + '</div>';
    }
  }

  async function mnLoadCustomerOrderDetail(orderId) {
    const r = await mnBackend2Request('mnOrderGetDetail', { orderId });
    const o = r.order || {}, items = r.items || [], events = r.events || [];
    const labels = {
      CREATED: 'Đơn hàng được tạo',
      CONFIRMED: 'Cửa hàng xác nhận',
      CANCELLED: 'Đơn hàng đã hủy',
      ALLOCATED: 'Đã phân bổ hàng',
      SHIPPED: 'Đã xuất kho giao vận',
      DELIVERED: 'Đã giao hàng'
    };
    const p = $('#mn-customer-panel');
    p.innerHTML =
      '<button type="button" class="mn-link" data-customer="orders">← Quay lại đơn hàng</button>' +
      '<h3>Đơn hàng ' + esc(o.order_code || '') + '</h3>' +
      '<div class="mn-address">' +
        '<p>Ngày đặt: ' + esc(shortDate(o.order_date)) + '</p>' +
        '<p>Trạng thái: ' + statusBadge(o.fulfillment_status) + ' ' + statusBadge(o.delivery_status) + ' · Thanh toán: ' + statusBadge(o.payment_status) + '</p>' +
        '<p>Tạm tính: ' + money(o.subtotal) + ' · VAT: ' + money(o.tax_amount) + ' · Phí giao: ' + money(o.delivery_fee) + '</p>' +
        '<p><strong>Tổng cộng: ' + money(o.grand_total) + '</strong> (Đã thanh toán: ' + money(o.paid_amount_cache) + ')</p>' +
      '</div>' +
      '<h4 class="mn-mt">Sản phẩm</h4>' +
      '<div class="mn-table-wrap"><table><thead><tr><th>SKU</th><th>Sản phẩm</th><th>SL</th><th>Đơn giá</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>' +
      items.map(x => '<tr><td>' + esc(x.sku_snapshot) + '</td><td>' + esc(x.product_name_snapshot) + '</td><td>' + Number(x.quantity_ordered) + '</td><td>' + money(x.unit_price) + '</td><td>' + Number(x.tax_rate || 0) + '%</td><td><strong>' + money(x.line_total) + '</strong></td></tr>').join('') +
      '</tbody></table></div>' +
      '<h4 class="mn-mt">Tiến trình đơn hàng</h4>' +
      (events.length
        ? '<div class="mn-address-list">' + events.map(x => '<article class="mn-address"><strong>' + esc(labels[x.eventType] || x.eventType) + '</strong><p>' + esc(shortDate(x.eventAt)) + '</p></article>').join('') + '</div>'
        : '<p class="mn-muted">Chưa có sự kiện tiến trình.</p>') +
      '<details class="mn-register-box"><summary>Yêu cầu xuất hóa đơn VAT cho đơn này</summary>' +
        '<form class="mn-form-grid" data-form="customer-vat-request">' +
          '<input type="hidden" name="sales_order_id" value="' + esc(orderId) + '">' +
          '<label>Tên công ty / cá nhân xuất HĐ<input name="tax_name" required></label>' +
          '<label>Mã số thuế<input name="tax_code" required></label>' +
          '<label class="mn-span-2">Địa chỉ xuất hóa đơn<input name="tax_address" required></label>' +
          '<label class="mn-span-2">Email nhận hóa đơn điện tử<input name="tax_email" type="email" required></label>' +
          '<button class="mn-btn mn-primary" type="submit">Gửi yêu cầu VAT</button>' +
        '</form>' +
      '</details>';
  }

  async function mnCheckoutQuote(data, panel) {
    const cart = state.cart.slice();
    if (!cart.length) throw new Error('Giỏ hàng đang trống.');
    let subtotal = 0, taxTotal = 0, merchandiseTotal = 0;
    const lines = [];
    for (const item of cart) {
      const unitId = item.unitId || (state.products.find(p => p.productId === item.productId) || {}).unitId;
      const price = await mnBackend2Request('mnCatalogQuotePrice', {
        input: { product_id: item.productId, unit_id: unitId, quantity: Number(item.quantity) }
      });
      const gross = Math.round(Number(price.unitPrice) * Number(item.quantity));
      const tax = await mnBackend2Request('mnCatalogQuoteTax', {
        input: { product_id: item.productId, amount: gross }
      });
      const net = tax.taxIncluded ? gross - Number(tax.taxAmount) : gross;
      const taxAmount = Number(tax.taxAmount);
      subtotal += net;
      taxTotal += taxAmount;
      merchandiseTotal += net + taxAmount;
      lines.push({
        productId: item.productId,
        unitId: price.unitId,
        quantity: Number(item.quantity),
        productName: price.productName,
        sku: price.sku,
        unitCode: price.unitCode,
        unitPrice: Number(price.unitPrice),
        taxAmount,
        taxRate: Number(tax.taxRatePercent),
        lineTotal: net + taxAmount
      });
    }
    const delivery = await mnBackend2Request('mnCatalogQuoteDeliveryFee', {
      input: { address_id: data.address_id, delivery_type: data.delivery_type, merchandise_subtotal: subtotal }
    });
    const fee = Number(delivery.deliveryFee);
    const grand = merchandiseTotal + fee;
    state.checkout = { form: data, lines, subtotal, taxTotal, merchandiseTotal, deliveryFee: fee, grandTotal: grand };
    state.checkoutKey = genKey('WEB');

    panel.innerHTML =
      '<h3>Xác nhận báo giá từ máy chủ</h3>' +
      '<div class="mn-table-wrap"><table><thead><tr><th>Sản phẩm</th><th>SL</th><th>Đơn giá</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>' +
      lines.map(x => '<tr><td>' + esc(x.productName) + ' <small>' + esc(x.sku) + '</small></td><td>' + x.quantity + '</td><td>' + money(x.unitPrice) + '</td><td>' + money(x.taxAmount) + ' (' + x.taxRate + '%)</td><td><strong>' + money(x.lineTotal) + '</strong></td></tr>').join('') +
      '</tbody></table></div>' +
      '<div class="mn-address mn-mt-sm">' +
        '<p>Tạm tính: <strong>' + money(subtotal) + '</strong> · VAT: <strong>' + money(taxTotal) + '</strong> · Phí giao: <strong>' + money(fee) + '</strong></p>' +
        '<h2 class="mn-kpi-num">Tổng thanh toán: ' + money(grand) + '</h2>' +
        '<small>Hình thức giao: ' + esc(data.delivery_type) + '</small>' +
      '</div>' +
      '<div class="mn-actions-row">' +
        '<button type="button" class="mn-btn mn-primary" data-action="checkout-place">Xác nhận đặt hàng</button>' +
        '<button type="button" class="mn-btn mn-outline" data-customer="checkout">Sửa thông tin</button>' +
      '</div>';
  }

  async function mnCheckoutPlace() {
    const quote = state.checkout;
    if (!quote) throw new Error('Vui lòng báo giá lại đơn hàng.');
    const data = quote.form;
    const key = state.checkoutKey || genKey('WEB');
    state.checkoutKey = key;
    const result = await mnBackend2Request('mnOrderCreateDraft', {
      input: {
        idempotency_key: key,
        address_id: data.address_id,
        delivery_type: data.delivery_type,
        requested_delivery_at: data.requested_delivery_at || '',
        customer_note: data.customer_note || '',
        items: quote.lines.map(x => ({ product_id: x.productId, unit_id: x.unitId, quantity: x.quantity }))
      }
    });
    state.cart = [];
    state.checkout = null;
    state.checkoutKey = '';
    saveCart();
    refreshCartBadge();
    note('Đã tạo đơn ' + result.orderCode + '. Đơn đang chờ cửa hàng xác nhận.');
    await loadCustomer('orders');
  }

  // ==================== STAFF PORTAL ====================

  async function ensureWarehouses() {
    try {
      const r = await mnBackend2StaffRequest('mnInventoryListWarehouses');
      state.warehousesCache = r.items || [];
    } catch (_) {
      state.warehousesCache = [];
    }
    return state.warehousesCache;
  }

  async function loadStaff(tab) {
    state.activeStaffTab = tab;
    const p = $('#mn-staff-panel');
    if (!p) return;
    p.innerHTML = '<div class="mn-loading">Đang tải dữ liệu…</div>';
    document.querySelectorAll('[data-staff]').forEach(x => x.classList.toggle('active', x.dataset.staff === tab));

    try {
      if (tab === 'orders') {
        await renderStaffOrdersTab(p);
      } else if (tab === 'create-order') {
        await renderStaffCreateOrderTab(p);
      } else if (tab === 'inventory') {
        await renderStaffInventoryTab(p);
      } else if (tab === 'shipments') {
        await renderStaffShipmentsTab(p);
      } else if (tab === 'finance') {
        await renderStaffFinanceTab(p);
      } else if (tab === 'catalog-admin') {
        await renderStaffCatalogAdminTab(p);
      } else if (tab === 'users') {
        await renderStaffAdminTab(p);
      }
    } catch (err) {
      if (!handleUnauthorized(err)) p.innerHTML = '<div class="mn-error">' + esc(err.message) + '</div>';
    }
  }

  // --- Staff Tab 1: Orders (List + Detail + Confirm + Cancel + Allocate) ---

  async function renderStaffOrdersTab(p) {
    const filters = { limit: 50, offset: 0 };
    if (state.staffOrderFilter) filters.fulfillment_status = state.staffOrderFilter;
    if (state.staffOrderSearch) filters.search = state.staffOrderSearch;
    const r = await mnBackend2StaffRequest('mnOrderList', { filters });
    const a = r.items || [];
    p.innerHTML =
      '<div class="mn-panel-title">' +
        '<div><h3>Quản lý đơn hàng (' + Number(r.total || 0) + ')</h3><p>Bấm mã đơn để xem chi tiết, xác nhận, hủy hoặc phân bổ kho</p></div>' +
        '<div class="mn-filter-bar">' +
          '<select id="mn-staff-order-status">' +
            '<option value="">Tất cả trạng thái</option>' +
            ['DRAFT', 'CONFIRMED', 'WAITING_INBOUND', 'PARTIALLY_ALLOCATED', 'ALLOCATED', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'].map(s =>
              '<option value="' + s + '"' + (state.staffOrderFilter === s ? ' selected' : '') + '>' + s + '</option>'
            ).join('') +
          '</select>' +
          '<input id="mn-staff-order-search" class="mn-search" type="search" value="' + esc(state.staffOrderSearch) + '" placeholder="Tìm mã đơn ORD-…">' +
          '<button type="button" class="mn-btn mn-outline" data-action="staff-filter-orders">Lọc</button>' +
        '</div>' +
      '</div>' +
      (a.length
        ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã đơn</th><th>Ngày</th><th>Hoàn tất</th><th>Thanh toán</th><th>Giao</th><th>Tổng tiền</th><th>Thao tác</th></tr></thead><tbody>' +
          a.map(x =>
            '<tr>' +
              '<td><button type="button" class="mn-link" data-action="staff-order-detail" data-id="' + esc(x.sales_order_id) + '">' + esc(x.order_code) + '</button></td>' +
              '<td>' + esc(shortDate(x.order_date)) + '</td>' +
              '<td>' + statusBadge(x.fulfillment_status) + '</td>' +
              '<td>' + statusBadge(x.payment_status) + '</td>' +
              '<td>' + statusBadge(x.delivery_status) + '</td>' +
              '<td><strong>' + money(x.grand_total) + '</strong></td>' +
              '<td><button type="button" class="mn-link" data-action="staff-order-detail" data-id="' + esc(x.sales_order_id) + '">Xử lý</button></td>' +
            '</tr>'
          ).join('') + '</tbody></table></div>'
        : '<p class="mn-empty">Không có đơn hàng trong phạm vi được cấp.</p>');
  }

  async function mnLoadStaffOrderDetail(orderId) {
    state.currentOrderId = orderId;
    const p = $('#mn-staff-panel');
    const r = await mnBackend2StaffRequest('mnOrderGetDetail', { orderId });
    const o = r.order || {}, items = r.items || [];
    let recipient = {};
    try { recipient = JSON.parse(o.recipient_snapshot_json || '{}'); } catch (_) {}
    const whs = (staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH')) ? await ensureWarehouses() : [];

    const canConfirm = (staffHasRole('ADMIN') || staffHasRole('SALES')) && String(o.fulfillment_status) === 'DRAFT';
    const canCancel = (staffHasRole('ADMIN') || staffHasRole('SALES')) && ['DRAFT', 'CONFIRMED'].includes(String(o.fulfillment_status));
    const canAllocate = (staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH')) && ['CONFIRMED', 'WAITING_INBOUND', 'PARTIALLY_ALLOCATED'].includes(String(o.fulfillment_status));
    const canRelease = (staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH')) && ['PARTIALLY_ALLOCATED', 'ALLOCATED', 'WAITING_INBOUND'].includes(String(o.fulfillment_status));

    p.innerHTML =
      '<button type="button" class="mn-link" data-staff="orders">← Quay lại danh sách đơn</button>' +
      '<h3>Đơn hàng ' + esc(o.order_code) + '</h3>' +
      '<div class="mn-address">' +
        '<p><strong>ID đơn:</strong> <code>' + esc(o.sales_order_id) + '</code> · <strong>Khách hàng ID:</strong> <code>' + esc(o.customer_id) + '</code></p>' +
        '<p>Ngày đặt: ' + esc(shortDate(o.order_date)) + ' · Nguồn: ' + esc(o.order_source || '') + '</p>' +
        '<p>Hoàn tất: ' + statusBadge(o.fulfillment_status) + ' · Thanh toán: ' + statusBadge(o.payment_status) + ' · Giao vận: ' + statusBadge(o.delivery_status) + '</p>' +
        '<p>Tạm tính: ' + money(o.subtotal) + ' · VAT: ' + money(o.tax_amount) + ' · Phí giao: ' + money(o.delivery_fee) + ' · <strong>Tổng: ' + money(o.grand_total) + '</strong> (Đã thu: ' + money(o.paid_amount_cache) + ')</p>' +
        (recipient.recipient_name ? '<p>Người nhận: ' + esc(recipient.recipient_name) + ' · ' + esc(recipient.recipient_phone || '') + ' — ' + esc([recipient.address_line, recipient.ward, recipient.district, recipient.province].filter(Boolean).join(', ')) + '</p>' : '') +
        (o.customer_note ? '<p>Ghi chú khách: ' + esc(o.customer_note) + '</p>' : '') +
        (o.internal_note ? '<p>Ghi chú nội bộ: ' + esc(o.internal_note) + '</p>' : '') +
      '</div>' +
      '<div class="mn-actions-row">' +
        (canConfirm ? '<button type="button" class="mn-btn mn-primary" data-action="staff-order-confirm" data-id="' + esc(o.sales_order_id) + '">✓ Xác nhận đơn hàng</button>' : '') +
        (canCancel ? '<button type="button" class="mn-btn mn-danger" data-action="staff-order-cancel" data-id="' + esc(o.sales_order_id) + '">✕ Hủy đơn hàng</button>' : '') +
        (canRelease ? '<button type="button" class="mn-btn mn-outline" data-action="staff-order-release" data-id="' + esc(o.sales_order_id) + '">Giải phóng giữ chỗ kho</button>' : '') +
      '</div>' +
      (canAllocate
        ? '<form class="mn-form-grid" data-form="order-allocate-stock">' +
            '<h4 class="mn-span-2">Phân bổ tồn kho FIFO cho đơn hàng</h4>' +
            '<input type="hidden" name="orderId" value="' + esc(o.sales_order_id) + '">' +
            '<label>Chọn kho xuất hàng<select name="warehouseId" required>' +
              whs.map(w => '<option value="' + esc(w.warehouseId) + '">' + esc(w.warehouseCode + ' · ' + w.warehouseName) + '</option>').join('') +
            '</select></label>' +
            '<button class="mn-btn mn-primary" type="submit"' + (!whs.length ? ' disabled' : '') + '>Phân bổ hàng từ kho</button>' +
          '</form>'
        : '') +
      '<h4 class="mn-mt">Chi tiết dòng hàng (' + items.length + ')</h4>' +
      '<div class="mn-table-wrap"><table><thead><tr><th>SKU</th><th>Sản phẩm</th><th>Đặt</th><th>Xác nhận</th><th>Đã giao</th><th>Đơn giá</th><th>VAT</th><th>Thành tiền</th><th>Trạng thái</th></tr></thead><tbody>' +
      items.map(x =>
        '<tr><td>' + esc(x.sku_snapshot) + '</td><td>' + esc(x.product_name_snapshot) + ' (' + esc(x.unit_snapshot) + ')</td>' +
        '<td>' + Number(x.quantity_ordered) + '</td><td>' + Number(x.quantity_confirmed || 0) + '</td><td>' + Number(x.quantity_delivered || 0) + '</td>' +
        '<td>' + money(x.unit_price) + '</td><td>' + Number(x.tax_rate || 0) + '%</td><td><strong>' + money(x.line_total) + '</strong></td>' +
        '<td>' + statusBadge(x.line_status) + '</td></tr>'
      ).join('') + '</tbody></table></div>';
  }

  // --- Staff Tab 2: Create Order (Multi-line) & CRM ---

  async function renderStaffCreateOrderTab(p) {
    state.staffCustomer = null;
    state.staffOrderItems = [];
    state.staffOrderQuote = null;
    state.staffOrderKey = '';
    const isAdmin = staffHasRole('ADMIN');
    p.innerHTML =
      '<h3>Lên đơn đặt hàng &amp; CRM</h3>' +
      '<div class="mn-panel-grid">' +
        '<form class="mn-form-grid" data-form="staff-customer-search">' +
          '<h4 class="mn-span-2">1. Tìm khách hàng để lên đơn</h4>' +
          '<label class="mn-span-2">Tên, mã khách hoặc số điện thoại<input name="query" minlength="2" required placeholder="Nhập ít nhất 2 ký tự…"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tìm khách hàng</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="crm-create-customer">' +
          '<h4 class="mn-span-2">Hoặc tạo khách hàng nội bộ mới</h4>' +
          '<label>Tên khách hàng<input name="customer_name" required></label>' +
          '<label>Nhóm khách<select name="customer_type"><option value="RETAIL">RETAIL (Lẻ)</option><option value="WHOLESALE">WHOLESALE (Sỉ)</option><option value="AGENT">AGENT (Đại lý)</option><option value="HORECA">HORECA</option><option value="COLLABORATOR">COLLABORATOR</option><option value="MEMBER">MEMBER</option></select></label>' +
          '<label>Số điện thoại liên hệ<input name="contact_phone" inputmode="tel" required></label>' +
          '<label>Tỉnh / Thành phố<input name="province" required></label>' +
          '<label>Quận / Huyện<input name="district"></label>' +
          '<label>Địa chỉ giao chi tiết<input name="address_line" required></label>' +
          '<button class="mn-btn mn-outline" type="submit">Tạo khách hàng</button>' +
        '</form>' +
      '</div>' +
      (isAdmin
        ? '<details class="mn-register-box"><summary>Gán Sales phụ trách khách hàng (Admin)</summary>' +
            '<form class="mn-form-grid" data-form="crm-assign-sales">' +
              '<label>Customer ID<input name="customerId" required></label>' +
              '<label>Sales User ID<input name="salesUserId" required></label>' +
              '<label class="mn-span-2">Lý do phân công (bắt buộc)<input name="reason" required></label>' +
              '<button class="mn-btn mn-outline" type="submit">Gán Sales</button>' +
            '</form></details>'
        : '') +
      '<div id="mn-staff-customer-results" class="mn-mt"></div>';
  }

  async function mnStaffSelectCustomer(customerId) {
    const result = await mnBackend2StaffRequest('mnCrmListCustomerAddresses', { customerId });
    const addresses = result.items || [];
    const productResult = await mnBackend2StaffRequest('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } });
    state.products = productResult.items || [];
    state.staffCustomer = (window.__mnStaffCustomerResults || []).find(x => x.customerId === customerId) || { customerId };
    state.staffOrderItems = [];
    state.staffOrderQuote = null;
    const options = addresses.length
      ? await mnBackend2StaffRequest('mnCatalogListCustomerDeliveryOptions', { input: { customer_id: customerId, address_id: addresses[0].address_id } })
      : { items: [] };
    state.staffCustomerAddresses = addresses;
    state.staffCustomerDeliveryOptions = options.items || [];
    renderStaffOrderBuilder();
  }

  function renderStaffOrderBuilder() {
    const panel = $('#mn-staff-panel');
    const c = state.staffCustomer || {};
    const addresses = state.staffCustomerAddresses || [];
    const types = state.staffCustomerDeliveryOptions || [];
    if (!addresses.length) {
      panel.innerHTML =
        '<button type="button" class="mn-link" data-staff="create-order">← Quay lại tìm khách</button>' +
        '<p class="mn-empty">Khách hàng chưa có địa chỉ giao hàng. Thêm địa chỉ nhanh bên dưới:</p>' +
        '<form class="mn-form-grid" data-form="staff-add-customer-address">' +
          '<input type="hidden" name="customer_id" value="' + esc(c.customerId) + '">' +
          '<label>Người nhận<input name="recipient_name" value="' + esc(c.customerName || '') + '" required></label>' +
          '<label>Điện thoại<input name="recipient_phone" value="' + esc(c.phone || '') + '" required></label>' +
          '<label>Tỉnh / Thành<input name="province" required></label>' +
          '<label>Quận / Huyện<input name="district"></label>' +
          '<label class="mn-span-2">Địa chỉ chi tiết<input name="address_line" required></label>' +
          '<button class="mn-btn mn-primary" type="submit">Lưu địa chỉ &amp; tiếp tục</button>' +
        '</form>';
      return;
    }

    panel.innerHTML =
      '<button type="button" class="mn-link" data-staff="create-order">← Chọn khách khác</button>' +
      '<h3>Lên đơn nhiều dòng · ' + esc(c.customerName || c.customerCode || c.customerId) + '</h3>' +
      '<form class="mn-form-grid" data-form="staff-add-order-line">' +
        '<label>Chọn sản phẩm<select name="product_id" required>' +
          state.products.map(x => '<option value="' + esc(x.productId) + '">' + esc(x.sku + ' · ' + x.productName) + '</option>').join('') +
        '</select></label>' +
        '<label>Số lượng<input type="number" name="quantity" min="0.001" step="0.001" value="1" required></label>' +
        '<button class="mn-btn mn-outline" type="submit"' + (!state.products.length ? ' disabled' : '') + '>+ Thêm dòng hàng</button>' +
      '</form>' +
      (state.staffOrderItems.length
        ? '<div class="mn-table-wrap mn-mt"><table><thead><tr><th>SKU</th><th>Sản phẩm</th><th>Số lượng</th><th></th></tr></thead><tbody>' +
          state.staffOrderItems.map((it, idx) =>
            '<tr><td>' + esc(it.sku) + '</td><td>' + esc(it.productName) + '</td><td>' + Number(it.quantity) + '</td>' +
            '<td><button type="button" class="mn-link" data-action="staff-remove-line" data-index="' + idx + '">Xóa</button></td></tr>'
          ).join('') + '</tbody></table></div>'
        : '<p class="mn-muted mn-mt">Chưa có dòng hàng nào. Thêm ít nhất 1 sản phẩm để báo giá.</p>') +
      '<form class="mn-form-grid" data-form="staff-order-quote">' +
        '<input type="hidden" name="customer_id" value="' + esc(c.customerId) + '">' +
        '<label>Địa chỉ giao hàng<select name="address_id" required>' +
          addresses.map(x => '<option value="' + esc(x.address_id) + '">' + esc(x.recipient_name + ' · ' + [x.address_line, x.district, x.province].filter(Boolean).join(', ')) + '</option>').join('') +
        '</select></label>' +
        '<label>Hình thức giao<select name="delivery_type" required>' +
          types.map(x => '<option value="' + esc(x.deliveryType) + '">' + esc(x.deliveryType) + '</option>').join('') +
        '</select></label>' +
        '<label>Thời gian giao mong muốn<input type="datetime-local" name="requested_delivery_at"></label>' +
        '<label class="mn-span-2">Ghi chú nội bộ<textarea name="internal_note" rows="2"></textarea></label>' +
        '<label class="mn-span-2">Ghi chú khách hàng<textarea name="customer_note" rows="2"></textarea></label>' +
        '<button class="mn-btn mn-primary" type="submit"' + (!state.staffOrderItems.length || !types.length ? ' disabled' : '') + '>Báo giá toàn bộ đơn hàng</button>' +
      '</form>' +
      '<div id="mn-staff-quote-preview" class="mn-mt"></div>';
  }

  async function mnStaffOrderQuote(data) {
    if (!state.staffOrderItems.length) throw new Error('Vui lòng thêm ít nhất 1 dòng sản phẩm.');
    let subtotal = 0, taxTotal = 0, merchandiseTotal = 0;
    const lines = [];
    for (const item of state.staffOrderItems) {
      const price = await mnBackend2StaffRequest('mnCatalogQuotePrice', {
        input: { customer_id: data.customer_id, product_id: item.productId, unit_id: item.unitId, quantity: Number(item.quantity) }
      });
      const gross = Math.round(Number(price.unitPrice) * Number(item.quantity));
      const tax = await mnBackend2StaffRequest('mnCatalogQuoteTax', {
        input: { customer_id: data.customer_id, product_id: item.productId, amount: gross }
      });
      const net = tax.taxIncluded ? gross - Number(tax.taxAmount) : gross;
      const taxAmount = Number(tax.taxAmount);
      subtotal += net;
      taxTotal += taxAmount;
      merchandiseTotal += net + taxAmount;
      lines.push({
        productId: item.productId,
        unitId: price.unitId,
        sku: price.sku,
        productName: price.productName,
        quantity: Number(item.quantity),
        unitPrice: Number(price.unitPrice),
        taxRate: Number(tax.taxRatePercent),
        taxAmount,
        lineTotal: net + taxAmount
      });
    }
    const delivery = await mnBackend2StaffRequest('mnCatalogQuoteDeliveryFee', {
      input: { customer_id: data.customer_id, address_id: data.address_id, delivery_type: data.delivery_type, merchandise_subtotal: subtotal }
    });
    const fee = Number(delivery.deliveryFee);
    const grand = merchandiseTotal + fee;
    state.staffOrderQuote = { data, lines, subtotal, taxTotal, deliveryFee: fee, grandTotal: grand };
    state.staffOrderKey = genKey('STAFF');

    const box = $('#mn-staff-quote-preview');
    box.innerHTML =
      '<div class="mn-quote-box">' +
        '<h4>Kết quả báo giá từ máy chủ</h4>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Sản phẩm</th><th>SL</th><th>Đơn giá</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>' +
        lines.map(x => '<tr><td>' + esc(x.productName) + ' <small>' + esc(x.sku) + '</small></td><td>' + x.quantity + '</td><td>' + money(x.unitPrice) + '</td><td>' + money(x.taxAmount) + ' (' + x.taxRate + '%)</td><td><strong>' + money(x.lineTotal) + '</strong></td></tr>').join('') +
        '</tbody></table></div>' +
        '<p class="mn-mt-sm">Tạm tính: <strong>' + money(subtotal) + '</strong> · VAT: <strong>' + money(taxTotal) + '</strong> · Phí giao: <strong>' + money(fee) + '</strong></p>' +
        '<h3 class="mn-kpi-num">Tổng dự kiến: ' + money(grand) + '</h3>' +
        '<button type="button" class="mn-btn mn-primary" data-action="staff-order-place">Lưu đơn nháp</button>' +
      '</div>';
  }

  async function mnStaffOrderPlace() {
    const saved = state.staffOrderQuote;
    if (!saved) throw new Error('Vui lòng báo giá trước khi lưu đơn.');
    const d = saved.data;
    const key = state.staffOrderKey || genKey('STAFF');
    state.staffOrderKey = key;
    const result = await mnBackend2StaffRequest('mnOrderCreateDraft', {
      input: {
        idempotency_key: key,
        customer_id: d.customer_id,
        address_id: d.address_id,
        delivery_type: d.delivery_type,
        requested_delivery_at: d.requested_delivery_at || '',
        customer_note: d.customer_note || '',
        internal_note: d.internal_note || '',
        order_source: staffHasRole('SALES') ? 'SALES' : 'INTERNAL',
        items: saved.lines.map(x => ({ product_id: x.productId, unit_id: x.unitId, quantity: x.quantity }))
      }
    });
    state.staffOrderItems = [];
    state.staffOrderQuote = null;
    state.staffOrderKey = '';
    note('Đã tạo đơn nháp ' + result.orderCode + '.');
    await mnLoadStaffOrderDetail(result.orderId);
  }

  // --- Staff Tab 3: Inventory & Allocation (P0 NEW) ---

  async function renderStaffInventoryTab(p) {
    const whs = await ensureWarehouses();
    let products = [];
    try {
      const pr = await mnBackend2StaffRequest('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } });
      products = pr.items || [];
      state.products = products;
    } catch (_) {}
    const canManageStock = staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH');
    const isAdmin = staffHasRole('ADMIN');

    p.innerHTML =
      '<h3>Kho hàng &amp; Phân bổ tồn</h3>' +
      '<div class="mn-address-list">' + (whs.length
        ? whs.map(w => '<article class="mn-address"><span class="mn-kicker">' + esc(w.warehouseCode) + '</span><h4>' + esc(w.warehouseName) + '</h4><p>' + esc(w.address || '') + '</p><small>ID: <code>' + esc(w.warehouseId) + '</code></small></article>').join('')
        : '<p class="mn-empty">Chưa có kho hoạt động. Admin hãy tạo kho ở tab Quản trị hệ thống.</p>') + '</div>' +
      '<div class="mn-panel-grid">' +
        '<form class="mn-form-grid" data-form="inventory-check-balance">' +
          '<h4 class="mn-span-2">Tra cứu tồn kho &amp; khả dụng</h4>' +
          '<label>Kho<select name="warehouseId"><option value="">Tất cả kho</option>' +
            whs.map(w => '<option value="' + esc(w.warehouseId) + '">' + esc(w.warehouseCode + ' · ' + w.warehouseName) + '</option>').join('') +
          '</select></label>' +
          '<label>Sản phẩm<select name="productId" required>' +
            products.map(x => '<option value="' + esc(x.productId) + '">' + esc(x.sku + ' · ' + x.productName) + '</option>').join('') +
          '</select></label>' +
          '<button class="mn-btn mn-outline" type="submit"' + (!products.length ? ' disabled' : '') + '>Xem tồn kho</button>' +
          '<div id="mn-inv-balance-result" class="mn-span-2"></div>' +
        '</form>' +
        (canManageStock
          ? '<form class="mn-form-grid" data-form="inventory-create-receipt">' +
              '<h4 class="mn-span-2">1. Tạo phiếu nhập kho (DRAFT)</h4>' +
              '<label>Kho nhập<select name="warehouse_id" required>' +
                whs.map(w => '<option value="' + esc(w.warehouseId) + '">' + esc(w.warehouseCode + ' · ' + w.warehouseName) + '</option>').join('') +
              '</select></label>' +
              '<label>Nguồn nhập<select name="source_type"><option value="PURCHASE">PURCHASE (Mua hàng)</option><option value="RETURN">RETURN (Hàng trả)</option></select></label>' +
              '<label>Sản phẩm<select name="product_id" required>' +
                products.map(x => '<option value="' + esc(x.productId) + '">' + esc(x.sku + ' · ' + x.productName) + '</option>').join('') +
              '</select></label>' +
              '<label>SL dự kiến<input name="quantity_expected" type="number" min="0" step="0.001" value="10" required></label>' +
              '<label>SL thực nhận<input name="quantity_received" type="number" min="0" step="0.001" value="10" required></label>' +
              '<label>SL hỏng / từ chối<input name="quantity_damaged" type="number" min="0" step="0.001" value="0"></label>' +
              '<label class="mn-span-2">Ghi chú nhập kho<input name="notes" placeholder="Lý do nếu nhận vượt dự kiến…"></label>' +
              '<button class="mn-btn mn-primary" type="submit"' + (!whs.length || !products.length ? ' disabled' : '') + '>Tạo phiếu nhập</button>' +
            '</form>'
          : '') +
      '</div>' +
      (canManageStock
        ? '<div class="mn-panel-grid mn-mt">' +
            '<form class="mn-form-grid" data-form="inventory-confirm-receipt">' +
              '<h4 class="mn-span-2">2. Xác nhận nhập kho (Tạo StockMovement tăng tồn)</h4>' +
              '<label>Receipt ID<input name="receiptId" value="' + esc(state.lastReceiptId) + '" required placeholder="ID phiếu nhập vừa tạo"></label>' +
              '<label>Ghi chú kiểm đếm<input name="reason" value="Đã kiểm đếm đủ hàng thực nhận"></label>' +
              '<button class="mn-btn mn-primary" type="submit">Xác nhận nhập kho</button>' +
            '</form>' +
            '<form class="mn-form-grid" data-form="inventory-request-adjustment">' +
              '<h4 class="mn-span-2">Yêu cầu điều chỉnh tồn kho (2 người duyệt)</h4>' +
              '<label>Kho<select name="warehouse_id" required>' + whs.map(w => '<option value="' + esc(w.warehouseId) + '">' + esc(w.warehouseCode) + '</option>').join('') + '</select></label>' +
              '<label>Sản phẩm<select name="product_id" required>' + products.map(x => '<option value="' + esc(x.productId) + '">' + esc(x.sku + ' · ' + x.productName) + '</option>').join('') + '</select></label>' +
              '<label>Số lượng thay đổi (+/-)<input name="quantity_change" type="number" step="0.001" required></label>' +
              '<label>Lý do điều chỉnh (bắt buộc)<input name="reason" required></label>' +
              '<button class="mn-btn mn-outline" type="submit">Gửi yêu cầu điều chỉnh</button>' +
            '</form>' +
          '</div>'
        : '') +
      (isAdmin
        ? '<form class="mn-form-grid mn-mt" data-form="inventory-review-adjustment">' +
            '<h4 class="mn-span-2">Duyệt yêu cầu điều chỉnh tồn (Admin độc lập)</h4>' +
            '<label>Adjustment Request ID<input name="adjustmentRequestId" value="' + esc(state.lastAdjustmentId) + '" required></label>' +
            '<label>Quyết định<select name="decision"><option value="APPROVE">APPROVE (Duyệt)</option><option value="REJECT">REJECT (Từ chối)</option></select></label>' +
            '<label class="mn-span-2">Ghi chú duyệt<input name="reviewNote" required></label>' +
            '<button class="mn-btn mn-primary" type="submit">Lưu quyết định duyệt</button>' +
          '</form>'
        : '');
  }

  // --- Staff Tab 4: Shipments (Plan + Dispatch + Reassign + Cancel + Close + GPS + Outcome + Proof) ---

  async function renderStaffShipmentsTab(p) {
    const isDriver = staffHasRole('DRIVER');
    const canOps = staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH');
    const r = (isDriver && !canOps)
      ? await mnBackend2StaffRequest('mnDeliveryListMyShipments')
      : await mnBackend2StaffRequest('mnDeliveryListOperationalShipments');
    const a = r.items || [];

    p.innerHTML =
      '<div class="mn-panel-title">' +
        '<div><h3>' + (isDriver && !canOps ? 'Chuyến giao được phân công' : 'Điều phối &amp; Theo dõi giao vận') + '</h3>' +
        '<p>' + (isDriver && !canOps
          ? 'Chỉ bật chia sẻ GPS khi bắt đầu ca giao; bấm chi tiết để cập nhật kết quả và bằng chứng giao hàng.'
          : 'Lập chuyến → Xuất kho khởi hành → Theo dõi GPS &amp; kết quả → Đóng chuyến.') + '</p></div>' +
        (canOps ? '<button type="button" class="mn-btn mn-primary" data-action="shipment-plan-open">+ Lập chuyến giao mới</button>' : '') +
      '</div>' +
      (a.length
        ? '<div class="mn-address-list">' + a.map(x => {
            const id = x.shipmentId || x.shipment_id;
            const code = x.shipmentCode || x.shipment_code || id;
            const st = String(x.shipmentStatus || x.shipment_status || '');
            const gpsOn = x.gpsSharing !== undefined ? !!x.gpsSharing : (!!x.gps_share_started_at && !x.gps_share_ended_at);
            return (
              '<article class="mn-address">' +
                '<strong>' + esc(code) + '</strong> ' + statusBadge(st) +
                '<p>GPS: ' + (gpsOn ? 'Đang chia sẻ' : 'Đang tắt') + '</p>' +
                '<div class="mn-actions-row">' +
                  '<button type="button" class="mn-btn mn-outline" data-action="shipment-track" data-id="' + esc(id) + '">Chi tiết / Xử lý</button>' +
                  (canOps && st === 'PLANNED'
                    ? '<button type="button" class="mn-btn mn-primary" data-action="shipment-dispatch" data-id="' + esc(id) + '">Xuất kho &amp; Khởi hành</button>'
                    : '') +
                  (isDriver && ['IN_TRANSIT', 'PARTIAL', 'FAILED'].includes(st)
                    ? (gpsOn
                        ? '<button type="button" class="mn-btn mn-outline" data-action="gps-stop" data-id="' + esc(id) + '">Tắt GPS</button>'
                        : '<button type="button" class="mn-btn mn-primary" data-action="gps-start" data-id="' + esc(id) + '">Bật GPS</button>')
                    : '') +
                '</div>' +
              '</article>'
            );
          }).join('') + '</div>'
        : '<p class="mn-empty">Chưa có chuyến giao đang hoạt động.</p>');
  }

  async function mnLoadPlanningBoard() {
    const p = $('#mn-staff-panel');
    p.innerHTML = '<div class="mn-loading">Đang tải dữ liệu lập chuyến…</div>';
    const r = await mnBackend2StaffRequest('mnDeliveryGetPlanningBoard');
    const wh = r.warehouses || [], vehicles = r.vehicles || [], drivers = r.drivers || [], lines = r.lines || [];
    if (!wh.length || !vehicles.length || !drivers.length || !lines.length) {
      p.innerHTML =
        '<button type="button" class="mn-link" data-staff="shipments">← Quay lại giao vận</button>' +
        '<h3>Lập chuyến giao</h3>' +
        '<p class="mn-empty">Chưa đủ dữ liệu lập chuyến. Cần: Kho hoạt động (' + wh.length + '), Xe hoạt động (' + vehicles.length + '), Tài xế hoạt động (' + drivers.length + '), và Dòng đơn đã phân bổ hàng (' + lines.length + ').</p>' +
        '<p class="mn-muted">Gợi ý: Vào tab <strong>Kho &amp; Phân bổ</strong> để nhập kho, rồi vào <strong>Đơn hàng → Xác nhận → Phân bổ kho</strong> trước khi lập chuyến.</p>';
      return;
    }
    p.innerHTML =
      '<button type="button" class="mn-link" data-staff="shipments">← Quay lại giao vận</button>' +
      '<h3>Lập chuyến giao mới</h3>' +
      '<form class="mn-form-grid" data-form="shipment-plan">' +
        '<label class="mn-span-2">Dòng đơn đã phân bổ tại kho<select name="order_item_id" required>' +
          lines.map(x => '<option value="' + esc(x.orderItemId) + '" data-warehouse="' + esc(x.warehouseId) + '" data-available="' + Number(x.quantityAvailable) + '">' +
            esc(x.orderCode + ' · ' + x.customerName + ' · ' + x.sku + ' · ' + x.productName + ' (sẵn sàng: ' + x.quantityAvailable + ')') + '</option>').join('') +
        '</select></label>' +
        '<input type="hidden" name="warehouse_id" value="' + esc(lines[0].warehouseId) + '">' +
        '<label>Số lượng xếp xe<input name="quantity_loaded" type="number" min="0.001" step="0.001" max="' + Number(lines[0].quantityAvailable) + '" value="' + Number(lines[0].quantityAvailable) + '" required></label>' +
        '<label>Tài xế<select name="driver_user_id" required>' + drivers.map(x => '<option value="' + esc(x.userId) + '">' + esc(x.fullName + ' · ' + x.phone) + '</option>').join('') + '</select></label>' +
        '<label>Phương tiện<select name="vehicle_id" required>' + vehicles.map(x => '<option value="' + esc(x.vehicleId) + '">' + esc(x.vehicleCode + ' · ' + x.licensePlate + ' · ' + x.payloadCapacityKg + ' kg') + '</option>').join('') + '</select></label>' +
        '<label>Giờ dự kiến xuất phát<input name="planned_departure_at" type="datetime-local"></label>' +
        '<button class="mn-btn mn-primary" type="submit">Lập chuyến (PLANNED)</button>' +
      '</form>';
    const form = p.querySelector('[data-form="shipment-plan"]');
    form.querySelector('[name="order_item_id"]').addEventListener('change', e => {
      const opt = e.target.selectedOptions[0];
      const qty = form.querySelector('[name="quantity_loaded"]');
      form.querySelector('[name="warehouse_id"]').value = opt.dataset.warehouse;
      qty.max = opt.dataset.available;
      qty.value = opt.dataset.available;
    });
  }

  async function mnLoadShipmentTracking(shipmentId) {
    state.currentShipmentId = shipmentId;
    const r = await mnBackend2StaffRequest('mnDeliveryGetShipment', { shipmentId });
    const s = r.shipment || {}, locations = r.latestLocations || [], events = r.events || [], orders = r.orders || [], items = r.items || [], proofs = r.proofs || [];
    const latest = locations[0];
    const p = $('#mn-staff-panel');
    const canOps = staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH');
    const isDriver = staffHasRole('DRIVER');
    const st = String(s.shipment_status || '');
    const gpsOn = !!s.gps_share_started_at && !s.gps_share_ended_at;
    const mapLink = latest ? 'https://maps.google.com/?q=' + encodeURIComponent(Number(latest.latitude) + ',' + Number(latest.longitude)) : '';

    p.innerHTML =
      '<div class="mn-actions-row">' +
        '<button type="button" class="mn-link" data-staff="shipments">← Danh sách chuyến</button>' +
        '<button type="button" class="mn-link" data-action="shipment-refresh" data-id="' + esc(shipmentId) + '">↻ Làm mới</button>' +
      '</div>' +
      '<h3>Chuyến giao ' + esc(s.shipment_code || s.shipment_id) + ' ' + statusBadge(st) + '</h3>' +
      '<div class="mn-address">' +
        '<p>Khối lượng: <strong>' + Number(s.total_weight_kg || 0) + ' kg</strong> · Khởi hành thực tế: ' + esc(shortDate(s.actual_departure_at)) + '</p>' +
        '<p>Chia sẻ GPS: ' + (gpsOn ? '<strong>Đang bật</strong>' : 'Đang tắt') + '</p>' +
        (latest
          ? '<p>Vị trí mới nhất: ' + esc(latest.latitude) + ', ' + esc(latest.longitude) + ' (' + esc(shortDate(latest.recorded_at)) + ' · sai số ' + esc(latest.accuracy_m || '—') + 'm) — <a href="' + mapLink + '" target="_blank" rel="noopener noreferrer">Mở Google Maps</a></p>'
          : '<p class="mn-muted">Chưa có tọa độ GPS nào được ghi nhận.</p>') +
      '</div>' +
      '<div class="mn-actions-row">' +
        (canOps && st === 'PLANNED' ? '<button type="button" class="mn-btn mn-primary" data-action="shipment-dispatch" data-id="' + esc(shipmentId) + '">Xuất kho &amp; Khởi hành</button>' : '') +
        (canOps && st === 'PLANNED' ? '<button type="button" class="mn-btn mn-danger" data-action="shipment-cancel" data-id="' + esc(shipmentId) + '">Hủy chuyến</button>' : '') +
        (['IN_TRANSIT', 'PARTIAL', 'FAILED'].includes(st) ? '<button type="button" class="mn-btn mn-primary" data-action="shipment-close" data-id="' + esc(shipmentId) + '">Đóng chuyến giao</button>' : '') +
        (isDriver && ['IN_TRANSIT', 'PARTIAL', 'FAILED'].includes(st)
          ? (gpsOn
              ? '<button type="button" class="mn-btn mn-outline" data-action="gps-stop" data-id="' + esc(shipmentId) + '">Kết thúc chia sẻ GPS</button>'
              : '<button type="button" class="mn-btn mn-primary" data-action="gps-start" data-id="' + esc(shipmentId) + '">Bắt đầu chia sẻ GPS</button>')
          : '') +
      '</div>' +
      '<h4 class="mn-mt">Dòng hàng &amp; Cập nhật kết quả giao (' + items.length + ')</h4>' +
      '<div class="mn-address-list">' + items.map(x =>
        '<article class="mn-address">' +
          '<strong>Dòng: ' + esc(x.order_item_id) + '</strong> ' + statusBadge(x.delivery_status) +
          '<p>Xếp: ' + Number(x.quantity_loaded || 0) + ' · Đã giao: ' + Number(x.quantity_delivered || 0) + ' · Thất bại: ' + Number(x.quantity_failed || 0) + ' · Trả kho: ' + Number(x.quantity_returned || 0) + '</p>' +
          (['IN_TRANSIT', 'PARTIAL', 'FAILED'].includes(st)
            ? '<form class="mn-form-grid" data-form="delivery-outcome">' +
                '<input type="hidden" name="shipment_item_id" value="' + esc(x.shipment_item_id) + '">' +
                '<label>Giao thành công<input type="number" min="0" step="0.001" name="quantity_delivered" value="' + Number(x.quantity_delivered || 0) + '" required></label>' +
                '<label>Giao thất bại<input type="number" min="0" step="0.001" name="quantity_failed" value="' + Number(x.quantity_failed || 0) + '" required></label>' +
                '<label>Trả về kho<input type="number" min="0" step="0.001" name="quantity_returned" value="' + Number(x.quantity_returned || 0) + '" required></label>' +
                '<label>Ghi chú<input name="notes" value="' + esc(x.notes || '') + '"></label>' +
                '<button class="mn-btn mn-outline" type="submit">Lưu kết quả giao</button>' +
              '</form>' +
              '<details class="mn-register-box"><summary>Ghi nhận bằng chứng giao hàng</summary>' +
                '<form class="mn-form-grid" data-form="delivery-add-proof">' +
                  '<input type="hidden" name="shipment_item_id" value="' + esc(x.shipment_item_id) + '">' +
                  '<label>Loại bằng chứng<select name="proof_type"><option value="CASH_CONFIRMATION">CASH_CONFIRMATION</option><option value="CREDIT_ACKNOWLEDGEMENT">CREDIT_ACKNOWLEDGEMENT</option><option value="GPS">GPS</option></select></label>' +
                  '<label>Người nhận ký xác nhận<input name="customer_confirmed_by"></label>' +
                  '<label>Latitude (nếu GPS)<input name="latitude" type="number" step="any"></label>' +
                  '<label>Longitude (nếu GPS)<input name="longitude" type="number" step="any"></label>' +
                  '<label class="mn-span-2">Ghi chú bằng chứng<input name="note"></label>' +
                  '<button class="mn-btn mn-outline" type="submit">Lưu bằng chứng</button>' +
                '</form></details>'
            : '') +
        '</article>'
      ).join('') + '</div>' +
      '<h4 class="mn-mt">Điểm giao (' + orders.length + ')</h4>' +
      '<div class="mn-address-list">' + orders.map(x =>
        '<article class="mn-address"><strong>' + esc(x.order_code) + '</strong>' +
        '<p>' + esc(x.recipient.recipient_name) + ' · ' + esc(x.recipient.recipient_phone) + '</p>' +
        '<p>' + esc([x.recipient.address_line, x.recipient.ward, x.recipient.district, x.recipient.province].filter(Boolean).join(', ')) + '</p></article>'
      ).join('') + '</div>' +
      (proofs.length
        ? '<h4 class="mn-mt">Bằng chứng đã ghi nhận (' + proofs.length + ')</h4><div class="mn-address-list">' +
          proofs.map(pr => '<article class="mn-address"><strong>' + esc(pr.proof_type) + '</strong><p>' + esc(shortDate(pr.captured_at)) + ' · ' + esc(pr.customer_confirmed_by || '') + '</p><p>' + esc(pr.note || '') + '</p></article>').join('') + '</div>'
        : '') +
      '<h4 class="mn-mt">Lịch sử sự kiện chuyến (' + events.length + ')</h4>' +
      '<div class="mn-address-list">' + events.slice().sort((a, b) => Date.parse(a.event_at) - Date.parse(b.event_at)).map(x =>
        '<article class="mn-address"><strong>' + esc(x.event_type) + '</strong><p>' + esc(shortDate(x.event_at)) + '</p></article>'
      ).join('') + '</div>';
  }

  async function mnStartDriverGps(shipmentId) {
    if (!navigator.geolocation) throw new Error('Trình duyệt không hỗ trợ định vị GPS.');
    stopGpsWatcherLocal();
    await mnBackend2StaffRequest('mnDeliveryStartGpsShare', { shipmentId });
    mnDriverGpsLastSentAt = 0;
    mnDriverGpsWatchId = navigator.geolocation.watchPosition(async pos => {
      if (Date.now() - mnDriverGpsLastSentAt < 15000) return;
      mnDriverGpsLastSentAt = Date.now();
      try {
        await mnBackend2StaffRequest('mnDeliveryRecordDriverLocation', {
          input: {
            shipment_id: shipmentId,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy_m: pos.coords.accuracy
          }
        });
      } catch (err) {
        note('Không gửi được vị trí: ' + err.message, true);
      }
    }, async err => {
      note('Không lấy được vị trí GPS: ' + err.message, true);
      stopGpsWatcherLocal();
      try { await mnBackend2StaffRequest('mnDeliveryStopGpsShare', { shipmentId }); } catch (_) {}
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    note('Đã bật chia sẻ vị trí GPS cho chuyến giao.');
    if (state.currentShipmentId === shipmentId) await mnLoadShipmentTracking(shipmentId);
    else await loadStaff('shipments');
  }

  async function mnStopDriverGps(shipmentId) {
    stopGpsWatcherLocal();
    await mnBackend2StaffRequest('mnDeliveryStopGpsShare', { shipmentId });
    note('Đã tắt chia sẻ vị trí GPS.');
    if (state.currentShipmentId === shipmentId) await mnLoadShipmentTracking(shipmentId);
    else await loadStaff('shipments');
  }

  // --- Staff Tab 5: Finance, Receipts, Allocations, SupplierLedger, VAT & Loyalty (P0 COMPLETE) ---

  async function renderStaffFinanceTab(p) {
    const isAdmin = staffHasRole('ADMIN');
    p.innerHTML =
      '<h3>Kế toán, Công nợ &amp; Hóa đơn VAT</h3>' +
      '<div class="mn-panel-grid">' +
        '<form class="mn-form-grid" data-form="finance-customer-search">' +
          '<h4 class="mn-span-2">Tra cứu công nợ Khách hàng</h4>' +
          '<label class="mn-span-2">Tìm khách hàng<input name="query" minlength="2" required placeholder="Tên, mã hoặc số điện thoại"></label>' +
          '<button class="mn-btn mn-outline" type="submit">Tra cứu khách hàng</button>' +
          '<div id="mn-finance-customer-results" class="mn-span-2"></div>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="finance-supplier-search">' +
          '<h4 class="mn-span-2">Tra cứu công nợ Nhà cung cấp</h4>' +
          '<label class="mn-span-2">Mã đối tác (VD: LOTUS_HQ)<input name="counterparty_code" required></label>' +
          '<button class="mn-btn mn-outline" type="submit">Tra cứu sổ công ty</button>' +
        '</form>' +
      '</div>' +
      '<div id="mn-finance-ledger-result" class="mn-mt"></div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="finance-create-receipt">' +
          '<h4 class="mn-span-2">1. Tạo phiếu thu (PENDING)</h4>' +
          '<label>Customer ID<input name="customer_id" required></label>' +
          '<label>Số tiền (VND)<input name="amount" type="number" min="1" step="1" required></label>' +
          '<label>Phương thức<select name="payment_method"><option value="BANK_TRANSFER">BANK_TRANSFER</option><option value="CASH">CASH</option><option value="CARD">CARD</option><option value="E_WALLET">E_WALLET</option><option value="OTHER">OTHER</option></select></label>' +
          '<label>Mã giao dịch / UNC<input name="transaction_reference"></label>' +
          '<label class="mn-span-2">Ghi chú<input name="notes"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo phiếu thu</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="finance-confirm-receipt">' +
          '<h4 class="mn-span-2">2. Xác nhận tiền đã về (CONFIRMED)</h4>' +
          '<label>Receipt ID<input name="receiptId" value="' + esc(state.lastFinanceReceiptId) + '" required></label>' +
          '<label>Lý do / đối chiếu sao kê<input name="reason" value="Khớp sao kê ngân hàng"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Xác nhận phiếu thu</button>' +
        '</form>' +
      '</div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="finance-allocate-receipt">' +
          '<h4 class="mn-span-2">3. Phân bổ phiếu thu vào đơn hàng</h4>' +
          '<label>Receipt ID<input name="receipt_id" value="' + esc(state.lastFinanceReceiptId) + '" required></label>' +
          '<label>Sales Order ID<input name="sales_order_id" value="' + esc(state.currentOrderId) + '" required></label>' +
          '<label>Số tiền phân bổ (VND)<input name="allocated_amount" type="number" min="1" step="1" required></label>' +
          '<button class="mn-btn mn-primary" type="submit">Phân bổ thanh toán</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="finance-reverse-allocation">' +
          '<h4 class="mn-span-2">Đảo phân bổ thanh toán</h4>' +
          '<label>Allocation ID<input name="allocationId" value="' + esc(state.lastFinanceAllocationId) + '" required></label>' +
          '<label>Lý do đảo (bắt buộc)<input name="reason" required></label>' +
          '<button class="mn-btn mn-danger" type="submit">Đảo phân bổ</button>' +
        '</form>' +
      '</div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="finance-supplier-post">' +
          '<h4 class="mn-span-2">Ghi sổ công nợ Nhà cung cấp (SupplierLedger)</h4>' +
          '<label>Mã đối tác<input name="counterparty_code" required placeholder="LOTUS_HQ"></label>' +
          '<label>Loại bút toán<select name="entry_type"><option value="DEBIT">DEBIT (Tăng nợ)</option><option value="CREDIT">CREDIT (Thanh toán)</option></select></label>' +
          '<label>Số tiền (VND)<input name="amount" type="number" min="1" step="1" required></label>' +
          '<label>Mã chứng từ<input name="reference_code"></label>' +
          '<label class="mn-span-2">Diễn giải (bắt buộc)<input name="reason" required></label>' +
          '<button class="mn-btn mn-outline" type="submit">Ghi bút toán NCC</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="finance-vat-review">' +
          '<h4 class="mn-span-2">Duyệt yêu cầu VAT &amp; Ghi hóa đơn điện tử</h4>' +
          '<label>VAT Request ID<input name="requestId" value="' + esc(state.lastVatRequestId) + '" required></label>' +
          '<label>Quyết định<select name="decision"><option value="APPROVE">APPROVE (Duyệt)</option><option value="REJECT">REJECT (Từ chối)</option></select></label>' +
          '<label class="mn-span-2">Ghi chú / Lý do từ chối<input name="note"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Lưu duyệt VAT</button>' +
        '</form>' +
      '</div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="finance-record-einvoice">' +
          '<h4 class="mn-span-2">Cập nhật thông tin Hóa đơn điện tử</h4>' +
          '<label>VAT Request ID<input name="vat_request_id" value="' + esc(state.lastVatRequestId) + '" required></label>' +
          '<label>Nhà cung cấp HĐĐT<input name="provider_code" value="MISA" required></label>' +
          '<label>Số hóa đơn<input name="invoice_number" required></label>' +
          '<label>Ký hiệu hóa đơn<input name="invoice_series" required></label>' +
          '<label>Trạng thái<select name="invoice_status"><option value="ISSUED">ISSUED</option><option value="PENDING">PENDING</option><option value="CANCELLED">CANCELLED</option><option value="ERROR">ERROR</option></select></label>' +
          '<label>Link file HĐĐT<input name="invoice_url" type="url"></label>' +
          '<button class="mn-btn mn-outline" type="submit">Ghi nhận HĐĐT</button>' +
        '</form>' +
        (isAdmin
          ? '<form class="mn-form-grid" data-form="finance-adjust-loyalty">' +
              '<h4 class="mn-span-2">Điều chỉnh điểm Loyalty (Admin)</h4>' +
              '<label>Customer ID<input name="customer_id" required></label>' +
              '<label>Điểm thay đổi (+/-)<input name="points_change" type="number" step="1" required></label>' +
              '<label class="mn-span-2">Lý do điều chỉnh<input name="reason" required></label>' +
              '<button class="mn-btn mn-outline" type="submit">Cập nhật điểm</button>' +
            '</form>'
          : '') +
      '</div>';
  }

  async function mnLoadCustomerLedger(customerId) {
    const r = await mnBackend2StaffRequest('mnFinanceGetCustomerLedger', { customerId });
    const p = $('#mn-finance-ledger-result'), entries = r.entries || [];
    p.innerHTML =
      '<h4>Sổ công nợ khách hàng (<code>' + esc(customerId) + '</code>)</h4>' +
      '<div class="mn-address"><h2 class="mn-kpi-num">' + money(r.balance) + '</h2><small>Số dư công nợ phải thu hiện tại</small></div>' +
      (entries.length
        ? '<div class="mn-table-wrap mn-mt-sm"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Tham chiếu</th><th>Số tiền</th><th>Ảnh hưởng</th><th>Diễn giải</th></tr></thead><tbody>' +
          entries.map(x => '<tr><td>' + esc(shortDate(x.entry_at)) + '</td><td>' + statusBadge(x.entry_type) + '</td><td>' + esc(x.reference_type) + ' · ' + esc(x.reference_id) + '</td><td>' + money(x.amount) + '</td><td>' + money(x.balance_effect) + '</td><td>' + esc(x.description) + '</td></tr>').join('') +
          '</tbody></table></div>'
        : '<p class="mn-empty">Chưa có bút toán công nợ.</p>');
  }

  // --- Staff Tab 6: Catalog, Pricing, VAT & Delivery Fee Admin (P1 NEW) ---

  async function renderStaffCatalogAdminTab(p) {
    p.innerHTML =
      '<h3>Quản trị Danh mục, Bảng giá, VAT &amp; Phí giao (Admin)</h3>' +
      '<p class="mn-muted">Thiết lập đầy đủ dữ liệu nền để khách hàng và Sales có thể báo giá và tạo đơn.</p>' +
      '<div class="mn-panel-grid">' +
        '<form class="mn-form-grid" data-form="catalog-create-category">' +
          '<h4 class="mn-span-2">1. Tạo Danh mục</h4>' +
          '<label>Mã danh mục<input name="category_code" required placeholder="CUP"></label>' +
          '<label>Tên danh mục<input name="category_name" required placeholder="Ly thủy tinh"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo danh mục</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="catalog-create-unit">' +
          '<h4 class="mn-span-2">2. Tạo Đơn vị tính</h4>' +
          '<label>Mã đơn vị<input name="unit_code" required placeholder="BOX"></label>' +
          '<label>Tên đơn vị<input name="unit_name" required placeholder="Thùng"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo đơn vị</button>' +
        '</form>' +
      '</div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="catalog-create-product">' +
          '<h4 class="mn-span-2">3. Tạo Sản phẩm</h4>' +
          '<label>SKU<input name="sku" required placeholder="LG-350"></label>' +
          '<label>Tên sản phẩm<input name="product_name" required></label>' +
          '<label>Category ID<input name="category_id" required></label>' +
          '<label>Unit ID<input name="unit_id" required></label>' +
          '<label>Thương hiệu<input name="brand" value="Lotus Glass"></label>' +
          '<label>Khối lượng (gram, bắt buộc để xếp xe)<input name="weight_gram" type="number" min="1" required></label>' +
          '<label>Thể tích (ml)<input name="volume_ml" type="number" min="0"></label>' +
          '<label>Ảnh đại diện (HTTPS URL)<input name="main_image_url" type="url"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo sản phẩm</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="catalog-create-pricelist">' +
          '<h4 class="mn-span-2">4. Tạo Bảng giá</h4>' +
          '<label>Mã bảng giá<input name="price_list_code" required placeholder="PL-RETAIL"></label>' +
          '<label>Tên bảng giá<input name="price_list_name" required></label>' +
          '<label>Nhóm khách<select name="customer_type"><option value="">Tất cả</option><option value="RETAIL">RETAIL</option><option value="WHOLESALE">WHOLESALE</option><option value="AGENT">AGENT</option><option value="HORECA">HORECA</option></select></label>' +
          '<label>Hiệu lực từ (ISO)<input name="valid_from" value="2026-01-01T00:00:00Z" required></label>' +
          '<label>Độ ưu tiên<input name="priority" type="number" value="10"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo bảng giá</button>' +
        '</form>' +
      '</div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="catalog-create-pricelist-item">' +
          '<h4 class="mn-span-2">5. Gán đơn giá sản phẩm</h4>' +
          '<label>Price List ID<input name="price_list_id" required></label>' +
          '<label>Product ID<input name="product_id" required></label>' +
          '<label>Unit ID<input name="unit_id" required></label>' +
          '<label>Đơn giá (VND nguyên)<input name="unit_price" type="number" min="0" step="1" required></label>' +
          '<label>SL tối thiểu<input name="min_quantity" type="number" min="1" value="1"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Lưu đơn giá</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="catalog-create-tax-rule">' +
          '<h4 class="mn-span-2">6. Tạo Quy tắc VAT</h4>' +
          '<label>Tên quy tắc<input name="rule_name" required placeholder="VAT 8%"></label>' +
          '<label>Nhóm khách<select name="customer_type"><option value="RETAIL">RETAIL</option><option value="WHOLESALE">WHOLESALE</option><option value="AGENT">AGENT</option><option value="HORECA">HORECA</option></select></label>' +
          '<label>Thuế suất (% — VD: 8)<input name="tax_rate" type="number" min="0" max="100" step="0.1" value="8" required></label>' +
          '<label>Hiệu lực từ (ISO)<input name="valid_from" value="2026-01-01T00:00:00Z" required></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo quy tắc VAT</button>' +
        '</form>' +
      '</div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="catalog-set-zone-map">' +
          '<h4 class="mn-span-2">7. Cấu hình Bản đồ vùng giao</h4>' +
          '<label>Tỉnh / Thành<input name="province" required placeholder="TP.HCM"></label>' +
          '<label>Quận / Huyện (tùy chọn)<input name="district" placeholder="Quận 6"></label>' +
          '<label>Mã vùng<input name="zone_code" required placeholder="HCM_INNER"></label>' +
          '<button class="mn-btn mn-outline" type="submit">Lưu bản đồ vùng</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="catalog-create-fee-rule">' +
          '<h4 class="mn-span-2">8. Tạo Quy tắc Phí giao hàng</h4>' +
          '<label>Tên quy tắc<input name="rule_name" required placeholder="Giao nội thành"></label>' +
          '<label>Loại giao<select name="delivery_type"><option value="STANDARD">STANDARD</option><option value="EXPRESS">EXPRESS</option><option value="PICKUP">PICKUP</option></select></label>' +
          '<label>Mã vùng (để trống = toàn quốc)<input name="zone_code" placeholder="HCM_INNER"></label>' +
          '<label>Phí cơ bản (VND)<input name="base_fee" type="number" min="0" step="1" value="30000" required></label>' +
          '<label>Ngưỡng miễn phí (VND)<input name="free_shipping_threshold" type="number" min="0" step="1" value="2000000"></label>' +
          '<label>Hiệu lực từ (ISO)<input name="valid_from" value="2026-01-01T00:00:00Z" required></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo quy tắc phí giao</button>' +
        '</form>' +
      '</div>' +
      '<div id="mn-catalog-last-id" class="mn-muted mn-mt"></div>';
  }

  // --- Staff Tab 7: Admin System (Staff, Roles, Warehouses, Vehicles, Promotions, Snapshots) ---

  async function renderStaffAdminTab(p) {
    p.innerHTML =
      '<h3>Quản trị nhân sự, kho, xe &amp; sao lưu (Admin)</h3>' +
      '<div class="mn-panel-grid">' +
        '<form class="mn-form-grid" data-form="staff-create">' +
          '<h4 class="mn-span-2">Tạo tài khoản nhân viên</h4>' +
          '<label>Họ tên<input name="fullName" minlength="2" maxlength="120" required></label>' +
          '<label>Điện thoại<input name="phone" inputmode="tel" required></label>' +
          '<label>Email<input name="email" type="email"></label>' +
          '<label>Mật khẩu tạm (≥12 ký tự)<input name="password" type="password" minlength="12" required></label>' +
          '<label>Vai trò<select name="roleCode"><option value="SALES">Sales</option><option value="DRIVER">Tài xế</option><option value="WAREHOUSE_DISPATCH">Kho / Điều phối</option><option value="ACCOUNTANT">Kế toán</option></select></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo nhân viên</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="staff-role-change">' +
          '<h4 class="mn-span-2">Gán / Thu hồi vai trò nhân viên</h4>' +
          '<label>User ID<input name="userId" required></label>' +
          '<label>Vai trò<select name="roleCode"><option value="SALES">SALES</option><option value="DRIVER">DRIVER</option><option value="WAREHOUSE_DISPATCH">WAREHOUSE_DISPATCH</option><option value="ACCOUNTANT">ACCOUNTANT</option><option value="ADMIN">ADMIN</option></select></label>' +
          '<label>Hành động<select name="mode"><option value="assign">Gán vai trò</option><option value="revoke">Thu hồi vai trò</option></select></label>' +
          '<label>Lý do kiểm toán<input name="reason" required></label>' +
          '<button class="mn-btn mn-outline" type="submit">Cập nhật vai trò</button>' +
        '</form>' +
      '</div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="warehouse-create">' +
          '<h4 class="mn-span-2">Thêm kho hàng</h4>' +
          '<label>Mã kho<input name="warehouse_code" required></label>' +
          '<label>Tên kho<input name="warehouse_name" required></label>' +
          '<label class="mn-span-2">Địa chỉ kho<input name="address_text" required></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo kho</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="vehicle-create">' +
          '<h4 class="mn-span-2">Thêm phương tiện</h4>' +
          '<label>Mã xe<input name="vehicle_code" required></label>' +
          '<label>Biển số<input name="license_plate"></label>' +
          '<label>Loại xe<input name="vehicle_type" value="TRUCK" required></label>' +
          '<label>Tải trọng (kg)<input name="payload_capacity_kg" type="number" min="1" step="0.1" required></label>' +
          '<label>Thể tích (m³)<input name="volume_capacity_m3" type="number" min="0.1" step="0.1"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Tạo xe</button>' +
        '</form>' +
      '</div>' +
      '<div class="mn-panel-grid mn-mt">' +
        '<form class="mn-form-grid" data-form="snapshot-start">' +
          '<h4 class="mn-span-2">Xuất Snapshot JSON lên Drive riêng tư</h4>' +
          '<label>Tên bảng<input name="table_name" value="SalesOrders" required></label>' +
          '<label>Kỳ xuất<select name="period"><option value="MONTH">MONTH</option><option value="WEEK">WEEK</option><option value="QUARTER">QUARTER</option><option value="MASTER">MASTER</option></select></label>' +
          '<button class="mn-btn mn-outline" type="submit">Bắt đầu xuất Snapshot</button>' +
        '</form>' +
        '<form class="mn-form-grid" data-form="snapshot-continue">' +
          '<h4 class="mn-span-2">Tiếp tục / Xem trạng thái Snapshot</h4>' +
          '<label class="mn-span-2">Snapshot ID<input name="snapshotId" value="' + esc(state.lastSnapshotId) + '" required></label>' +
          '<button class="mn-btn mn-primary" type="submit">Chạy tiếp batch Snapshot</button>' +
        '</form>' +
      '</div>';
  }

  // ==================== CLICK / SUBMIT / INPUT HANDLERS ====================

  async function onClick(e) {
    const ct = e.target.closest('[data-customer]');
    if (ct) { loadCustomer(ct.dataset.customer); return; }

    const st = e.target.closest('[data-staff]');
    if (st) { loadStaff(st.dataset.staff); return; }

    const a = e.target.closest('[data-action]');
    if (!a) return;
    const act = a.dataset.action;

    if (act === 'add-cart') {
      const x = state.products[Number(a.dataset.index)];
      if (x) {
        const old = state.cart.find(z => z.productId === x.productId);
        if (old) old.quantity = Math.min(999, Number(old.quantity) + 1);
        else state.cart.push({ productId: x.productId, productName: x.productName, sku: x.sku, unitId: x.unitId, quantity: 1 });
        saveCart();
        refreshCartBadge();
        note('Đã thêm "' + x.productName + '" vào giỏ.');
      }
      return;
    }
    if (act === 'remove-cart') {
      state.cart.splice(Number(a.dataset.index), 1);
      saveCart();
      refreshCartBadge();
      loadCustomer('cart');
      return;
    }
    if (act === 'cart-dec' || act === 'cart-inc') {
      const idx = Number(a.dataset.index);
      if (state.cart[idx]) {
        const delta = act === 'cart-inc' ? 1 : -1;
        state.cart[idx].quantity = Math.max(1, Math.min(999, Number(state.cart[idx].quantity || 1) + delta));
        saveCart();
        refreshCartBadge();
        loadCustomer('cart');
      }
      return;
    }
    if (act === 'catalog-loadmore') {
      state.catalogVisible += 24;
      renderCatalogGridOnly();
      return;
    }
    if (act === 'quick-cat') {
      const q = String(a.dataset.query || '');
      state.catalogQuery = q;
      state.catalogVisible = 24;
      const input = $('#mn-search');
      if (input) input.value = q;
      document.querySelectorAll('.mn-chip-btn').forEach(btn => btn.classList.toggle('active', btn === a));
      renderCatalogGridOnly();
      return;
    }
    if (act === 'voice-search') {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        note('Trình duyệt này chưa hỗ trợ tìm kiếm giọng nói. Cô/Chú có thể bấm vào các nút danh mục bên dưới.', true);
        return;
      }
      const rec = new SR();
      rec.lang = t('locale');
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      a.textContent = '🔴 …';
      rec.onresult = ev => {
        const spoken = (ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript) || '';
        const input = $('#mn-search');
        if (input && spoken) {
          input.value = spoken.trim();
          input.dispatchEvent(new Event('input', { bubbles: true }));
          note('"' + spoken.trim() + '"');
        }
      };
      rec.onerror = () => note(t('emptySearch'), true);
      rec.onend = () => { a.textContent = t('voiceBtn'); };
      rec.start();
      return;
    }
    if (act === 'checkout-start') { loadCustomer('checkout'); return; }
    if (act === 'checkout-place') { await task(a, mnCheckoutPlace); return; }
    if (act === 'customer-order-detail') { await task(a, () => mnLoadCustomerOrderDetail(a.dataset.id)); return; }
    if (act === 'logout-customer') {
      await task(a, async () => { await logoutCustomer(); state.customer = null; render(); note('Đã đăng xuất.'); });
      return;
    }
    if (act === 'logout-staff') {
      await task(a, async () => { stopGpsWatcherLocal(); await logoutStaff(); state.staff = null; render(); note('Đã đăng xuất.'); });
      return;
    }
    if (act === 'default-address') {
      await task(a, async () => { await setDefaultCustomerAddress(a.dataset.id); await loadCustomer('addresses'); note('Đã cập nhật địa chỉ mặc định.'); });
      return;
    }

    // Staff actions
    if (act === 'staff-filter-orders') {
      state.staffOrderFilter = ($('#mn-staff-order-status') && $('#mn-staff-order-status').value) || '';
      state.staffOrderSearch = (($('#mn-staff-order-search') && $('#mn-staff-order-search').value) || '').trim();
      await loadStaff('orders');
      return;
    }
    if (act === 'staff-order-detail') { await task(a, () => mnLoadStaffOrderDetail(a.dataset.id)); return; }
    if (act === 'staff-order-confirm') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOrderConfirm', { orderId: a.dataset.id, reason: 'Xác nhận đơn từ cổng nội bộ' });
        note('Đã xác nhận đơn hàng và ghi nhận công nợ.');
        await mnLoadStaffOrderDetail(a.dataset.id);
      });
      return;
    }
    if (act === 'staff-order-cancel') {
      const reason = window.prompt('Nhập lý do hủy đơn hàng (bắt buộc):');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOrderCancel', { orderId: a.dataset.id, reason: reason.trim() });
        note('Đã hủy đơn hàng.');
        await mnLoadStaffOrderDetail(a.dataset.id);
      });
      return;
    }
    if (act === 'staff-order-release') {
      const reason = window.prompt('Nhập lý do giải phóng giữ chỗ tồn kho:');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnInventoryReleaseOrderReservations', { orderId: a.dataset.id, reason: reason.trim() });
        note('Đã giải phóng giữ chỗ tồn kho của đơn hàng.');
        await mnLoadStaffOrderDetail(a.dataset.id);
      });
      return;
    }
    if (act === 'staff-select-customer') { await task(a, () => mnStaffSelectCustomer(a.dataset.id)); return; }
    if (act === 'staff-remove-line') {
      state.staffOrderItems.splice(Number(a.dataset.index), 1);
      state.staffOrderQuote = null;
      renderStaffOrderBuilder();
      return;
    }
    if (act === 'staff-order-place') { await task(a, mnStaffOrderPlace); return; }
    if (act === 'shipment-plan-open') { await task(a, mnLoadPlanningBoard); return; }
    if (act === 'shipment-track' || act === 'shipment-refresh') { await task(a, () => mnLoadShipmentTracking(a.dataset.id)); return; }
    if (act === 'shipment-dispatch') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnDeliveryDispatchShipment', { shipmentId: a.dataset.id });
        note('Đã xuất kho và khởi hành chuyến giao (IN_TRANSIT).');
        if (state.currentShipmentId === a.dataset.id) await mnLoadShipmentTracking(a.dataset.id);
        else await loadStaff('shipments');
      });
      return;
    }
    if (act === 'shipment-cancel') {
      const reason = window.prompt('Nhập lý do hủy chuyến giao (bắt buộc):');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnDeliveryCancelShipment', { shipmentId: a.dataset.id, reason: reason.trim() });
        note('Đã hủy chuyến giao.');
        await loadStaff('shipments');
      });
      return;
    }
    if (act === 'shipment-close') {
      const reason = window.prompt('Nhập ghi chú đóng chuyến giao:', 'Hoàn tất đối soát chuyến giao');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnDeliveryCloseShipment', { shipmentId: a.dataset.id, reason: reason.trim() });
        note('Đã đóng chuyến giao.');
        await mnLoadShipmentTracking(a.dataset.id);
      });
      return;
    }
    if (act === 'gps-start') { await task(a, () => mnStartDriverGps(a.dataset.id)); return; }
    if (act === 'gps-stop') { await task(a, () => mnStopDriverGps(a.dataset.id)); return; }
    if (act === 'finance-customer-ledger') { await task(a, () => mnLoadCustomerLedger(a.dataset.id)); return; }
  }

  async function onSubmit(e) {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const b = $('button[type="submit"], button:not([type])', f);
    const d = Object.fromEntries(new FormData(f).entries());

    await task(b, async () => {
      const ft = f.dataset.form;

      // Auth & Profile
      if (ft === 'customer-login') {
        await loginCustomer(d.phone, d.password);
        state.customer = await getCurrentCustomerSession();
        render();
        note('Đăng nhập thành công.');
      } else if (ft === 'register') {
        await registerCustomer(d);
        state.customer = await getCurrentCustomerSession();
        render();
        note('Đăng ký thành công.');
      } else if (ft === 'staff-login') {
        await loginStaff(d.phone, d.password);
        state.staff = await getCurrentStaffSession();
        state.view = 'staff';
        state.activeStaffTab = defaultStaffTab();
        render();
        note('Đăng nhập nhân viên thành công.');
      } else if (ft === 'customer-profile') {
        const res = await mnBackend2Request('mnAuthUpdateProfile', { input: { full_name: d.full_name, email: d.email } });
        if (res.user && state.customer) state.customer.user = res.user;
        render();
        await loadCustomer('profile');
        note('Đã cập nhật hồ sơ cá nhân.');
      } else if (ft === 'address') {
        await addCustomerAddress({ ...d, idempotency_key: genKey('ADDR') });
        f.reset();
        await loadCustomer('addresses');
        note('Đã lưu địa chỉ.');
      } else if (ft === 'checkout-quote') {
        await mnCheckoutQuote(d, $('#mn-customer-panel'));
      } else if (ft === 'customer-vat-request') {
        const res = await mnBackend2Request('mnFinanceCreateVatRequest', { input: d });
        note('Đã gửi yêu cầu xuất hóa đơn VAT (ID: ' + (res.id || res.vatRequestId || '') + ').');
        f.reset();
      }

      // CRM & Multi-line Staff Order
      else if (ft === 'staff-customer-search') {
        const r = await mnBackend2StaffRequest('mnCrmSearchCustomers', { filters: { query: d.query, limit: 20, offset: 0 } });
        window.__mnStaffCustomerResults = r.items || [];
        const target = $('#mn-staff-customer-results');
        target.innerHTML = (r.items || []).map(x =>
          '<article class="mn-address"><strong>' + esc(x.customerName) + '</strong>' +
          '<p>' + esc(x.customerCode || '') + ' · ' + esc(x.phone || '') + ' · ' + esc(x.customerType || '') + ' · ID: <code>' + esc(x.customerId) + '</code></p>' +
          '<button type="button" class="mn-btn mn-outline" data-action="staff-select-customer" data-id="' + esc(x.customerId) + '">Chọn lên đơn</button></article>'
        ).join('') || '<p class="mn-empty">Không tìm thấy khách hàng trong phạm vi được phân quyền.</p>';
      } else if (ft === 'crm-create-customer') {
        const res = await mnBackend2StaffRequest('mnCrmCreateCustomer', {
          input: {
            customer_name: d.customer_name,
            customer_type: d.customer_type,
            contact: { phone: d.contact_phone, contact_name: d.customer_name },
            address: {
              recipient_name: d.customer_name,
              recipient_phone: d.contact_phone,
              province: d.province,
              district: d.district || '',
              address_line: d.address_line
            }
          }
        });
        f.reset();
        note('Đã tạo khách hàng ' + res.customerCode + ' (ID: ' + res.customerId + ').');
      } else if (ft === 'crm-assign-sales') {
        await mnBackend2StaffRequest('mnCrmAssignSalesOwner', {
          customerId: d.customerId.trim(),
          salesUserId: d.salesUserId.trim(),
          reason: d.reason.trim()
        });
        f.reset();
        note('Đã gán Sales phụ trách khách hàng.');
      } else if (ft === 'staff-add-customer-address') {
        await mnBackend2StaffRequest('mnCrmAddCustomerAddress', { input: { ...d, idempotency_key: genKey('ADDR') } });
        note('Đã lưu địa chỉ khách hàng.');
        await mnStaffSelectCustomer(d.customer_id);
      } else if (ft === 'staff-add-order-line') {
        const prod = state.products.find(x => x.productId === d.product_id);
        if (!prod) throw new Error('Không tìm thấy sản phẩm.');
        const qty = Number(d.quantity);
        const existing = state.staffOrderItems.find(x => x.productId === prod.productId);
        if (existing) existing.quantity = Number(existing.quantity) + qty;
        else state.staffOrderItems.push({ productId: prod.productId, unitId: prod.unitId, sku: prod.sku, productName: prod.productName, quantity: qty });
        state.staffOrderQuote = null;
        renderStaffOrderBuilder();
      } else if (ft === 'staff-order-quote') {
        await mnStaffOrderQuote(d);
      } else if (ft === 'order-allocate-stock') {
        await mnBackend2StaffRequest('mnInventoryAllocateOrder', {
          orderId: d.orderId,
          warehouseId: d.warehouseId,
          idempotencyKey: genKey('ALLOC')
        });
        note('Đã phân bổ tồn kho FIFO cho đơn hàng.');
        await mnLoadStaffOrderDetail(d.orderId);
      }

      // Inventory
      else if (ft === 'inventory-check-balance') {
        const target = $('#mn-inv-balance-result');
        if (d.warehouseId) {
          const r = await mnBackend2StaffRequest('mnInventoryGetStockBalance', { warehouseId: d.warehouseId, productId: d.productId });
          target.innerHTML = '<div class="mn-address"><strong>Tồn thực:</strong> ' + Number(r.onHand) + ' · <strong>Đã giữ chỗ:</strong> ' + Number(r.reserved) + ' · <strong>Khả dụng:</strong> ' + Number(r.available) + '</div>';
        } else {
          const r = await mnBackend2StaffRequest('mnInventoryGetProductAvailability', { productId: d.productId });
          target.innerHTML = (r.warehouses || []).map(w =>
            '<div class="mn-address"><strong>' + esc(w.warehouseCode + ' · ' + w.warehouseName) + ':</strong> Tồn ' + Number(w.onHand) + ' · Giữ chỗ ' + Number(w.reserved) + ' · Khả dụng ' + Number(w.available) + '</div>'
          ).join('') || '<p class="mn-muted">Chưa có dữ liệu tồn kho.</p>';
        }
      } else if (ft === 'inventory-create-receipt') {
        const prod = state.products.find(x => x.productId === d.product_id);
        if (!prod) throw new Error('Không tìm thấy sản phẩm.');
        const res = await mnBackend2StaffRequest('mnInventoryCreateStockReceipt', {
          input: {
            idempotency_key: genKey('RCV'),
            warehouse_id: d.warehouse_id,
            source_type: d.source_type,
            notes: d.notes || '',
            items: [{
              product_id: prod.productId,
              unit_id: prod.unitId,
              quantity_expected: Number(d.quantity_expected),
              quantity_received: Number(d.quantity_received),
              quantity_damaged: Number(d.quantity_damaged || 0),
              quantity_rejected: 0,
              notes: d.notes || ''
            }]
          }
        });
        state.lastReceiptId = res.receiptId;
        note('Đã tạo phiếu nhập ' + res.receiptCode + ' (ID: ' + res.receiptId + '). Bấm Xác nhận nhập kho để tăng tồn.');
        await loadStaff('inventory');
      } else if (ft === 'inventory-confirm-receipt') {
        const res = await mnBackend2StaffRequest('mnInventoryConfirmStockReceipt', {
          receiptId: d.receiptId.trim(),
          reason: d.reason || 'Xác nhận nhập kho'
        });
        note('Đã xác nhận nhập kho ' + res.acceptedQuantity + ' đơn vị thực nhận.');
      } else if (ft === 'inventory-request-adjustment') {
        const prod = state.products.find(x => x.productId === d.product_id);
        if (!prod) throw new Error('Không tìm thấy sản phẩm.');
        const res = await mnBackend2StaffRequest('mnInventoryRequestStockAdjustment', {
          input: {
            idempotency_key: genKey('ADJ'),
            warehouse_id: d.warehouse_id,
            product_id: prod.productId,
            unit_id: prod.unitId,
            quantity_change: Number(d.quantity_change),
            reason: d.reason
          }
        });
        state.lastAdjustmentId = res.adjustmentRequestId || res.id || '';
        f.reset();
        note('Đã gửi yêu cầu điều chỉnh tồn (ID: ' + state.lastAdjustmentId + ').');
      } else if (ft === 'inventory-review-adjustment') {
        await mnBackend2StaffRequest('mnInventoryReviewStockAdjustment', {
          adjustmentRequestId: d.adjustmentRequestId.trim(),
          decision: d.decision,
          reviewNote: d.reviewNote.trim()
        });
        note('Đã lưu quyết định duyệt điều chỉnh tồn.');
      }

      // Delivery
      else if (ft === 'shipment-plan') {
        const result = await mnBackend2StaffRequest('mnDeliveryPlanShipment', {
          input: {
            warehouse_id: d.warehouse_id,
            vehicle_id: d.vehicle_id,
            driver_user_id: d.driver_user_id,
            planned_departure_at: d.planned_departure_at || '',
            idempotency_key: genKey('PLAN'),
            items: [{ order_item_id: d.order_item_id, quantity_loaded: Number(d.quantity_loaded) }]
          }
        });
        note('Đã lập chuyến ' + result.shipmentCode + ' (PLANNED). Bấm Xuất kho & Khởi hành khi xe chạy.');
        await mnLoadShipmentTracking(result.shipmentId);
      } else if (ft === 'delivery-outcome') {
        await mnBackend2StaffRequest('mnDeliveryUpdateItem', {
          shipmentItemId: d.shipment_item_id,
          input: {
            quantity_delivered: Number(d.quantity_delivered),
            quantity_failed: Number(d.quantity_failed),
            quantity_returned: Number(d.quantity_returned),
            notes: d.notes || ''
          }
        });
        note('Đã cập nhật kết quả giao hàng.');
        if (state.currentShipmentId) await mnLoadShipmentTracking(state.currentShipmentId);
      } else if (ft === 'delivery-add-proof') {
        await mnBackend2StaffRequest('mnDeliveryAddProof', {
          input: {
            idempotency_key: genKey('PRF'),
            shipment_item_id: d.shipment_item_id,
            proof_type: d.proof_type,
            customer_confirmed_by: d.customer_confirmed_by || '',
            latitude: d.latitude === '' ? '' : Number(d.latitude),
            longitude: d.longitude === '' ? '' : Number(d.longitude),
            note: d.note || ''
          }
        });
        note('Đã ghi nhận bằng chứng giao hàng.');
        if (state.currentShipmentId) await mnLoadShipmentTracking(state.currentShipmentId);
      }

      // Finance & VAT
      else if (ft === 'finance-customer-search') {
        const r = await mnBackend2StaffRequest('mnCrmSearchCustomers', { filters: { query: d.query, limit: 20, offset: 0 } });
        const t = $('#mn-finance-customer-results');
        t.innerHTML = (r.items || []).map(x =>
          '<article class="mn-address"><strong>' + esc(x.customerName) + '</strong>' +
          '<p>' + esc(x.customerCode || '') + ' · ' + esc(x.phone || '') + ' · ID: <code>' + esc(x.customerId) + '</code></p>' +
          '<button type="button" class="mn-link" data-action="finance-customer-ledger" data-id="' + esc(x.customerId) + '">Xem công nợ</button></article>'
        ).join('') || '<p class="mn-empty">Không tìm thấy khách hàng.</p>';
      } else if (ft === 'finance-supplier-search') {
        const r = await mnBackend2StaffRequest('mnFinanceGetSupplierLedger', { counterpartyCode: d.counterparty_code });
        const t = $('#mn-finance-ledger-result');
        t.innerHTML = '<h4>Sổ công nợ Nhà cung cấp (' + esc(r.counterpartyCode) + ')</h4>' +
          '<div class="mn-address"><h2 class="mn-kpi-num">' + money(r.balance) + '</h2><small>Số dư công nợ NCC</small></div>' +
          (r.entries || []).map(x => '<article class="mn-address"><strong>' + esc(x.entry_type) + ' · ' + money(x.amount) + '</strong><p>' + esc(shortDate(x.entry_at)) + ' · ' + esc(x.reference_code || '') + '</p><p>' + esc(x.description || '') + '</p></article>').join('');
      } else if (ft === 'finance-create-receipt') {
        const res = await mnBackend2StaffRequest('mnFinanceCreateReceipt', {
          input: {
            idempotency_key: genKey('RCT'),
            customer_id: d.customer_id.trim(),
            amount: Number(d.amount),
            payment_method: d.payment_method,
            transaction_reference: d.transaction_reference || '',
            notes: d.notes || ''
          }
        });
        state.lastFinanceReceiptId = res.id || res.receiptId || '';
        note('Đã tạo phiếu thu PENDING (ID: ' + state.lastFinanceReceiptId + ').');
        await loadStaff('finance');
      } else if (ft === 'finance-confirm-receipt') {
        await mnBackend2StaffRequest('mnFinanceConfirmReceipt', { receiptId: d.receiptId.trim(), reason: d.reason || 'Xác nhận phiếu thu' });
        state.lastFinanceReceiptId = d.receiptId.trim();
        note('Đã xác nhận phiếu thu (CONFIRMED).');
      } else if (ft === 'finance-allocate-receipt') {
        const res = await mnBackend2StaffRequest('mnFinanceAllocateReceipt', {
          input: {
            idempotency_key: genKey('RCA'),
            receipt_id: d.receipt_id.trim(),
            sales_order_id: d.sales_order_id.trim(),
            allocated_amount: Number(d.allocated_amount)
          }
        });
        state.lastFinanceAllocationId = res.allocationId || '';
        note('Đã phân bổ ' + money(res.amount) + ' · Trạng thái thanh toán đơn: ' + res.paymentStatus + ' (Allocation ID: ' + state.lastFinanceAllocationId + ').');
      } else if (ft === 'finance-reverse-allocation') {
        await mnBackend2StaffRequest('mnFinanceReverseReceiptAllocation', { allocationId: d.allocationId.trim(), reason: d.reason.trim() });
        note('Đã đảo phân bổ thanh toán.');
      } else if (ft === 'finance-supplier-post') {
        const res = await mnBackend2StaffRequest('mnFinancePostSupplierLedgerEntry', {
          input: {
            idempotency_key: genKey('SUP'),
            counterparty_code: d.counterparty_code.trim(),
            entry_type: d.entry_type,
            amount: Number(d.amount),
            reference_code: d.reference_code || '',
            reason: d.reason.trim()
          }
        });
        state.lastSupplierEntryId = res.id || res.supplierLedgerId || '';
        f.reset();
        note('Đã ghi bút toán công nợ NCC (ID: ' + state.lastSupplierEntryId + ').');
      } else if (ft === 'finance-vat-review') {
        await mnBackend2StaffRequest('mnFinanceReviewVatRequest', {
          requestId: d.requestId.trim(),
          decision: d.decision,
          note: d.note || ''
        });
        state.lastVatRequestId = d.requestId.trim();
        note('Đã lưu kết quả duyệt VAT: ' + d.decision + '.');
      } else if (ft === 'finance-record-einvoice') {
        await mnBackend2StaffRequest('mnFinanceRecordEInvoice', {
          input: {
            vat_request_id: d.vat_request_id.trim(),
            provider_code: d.provider_code.trim(),
            invoice_number: d.invoice_number.trim(),
            invoice_series: d.invoice_series.trim(),
            invoice_status: d.invoice_status,
            invoice_url: d.invoice_url || '',
            issued_at: new Date().toISOString()
          }
        });
        note('Đã cập nhật thông tin hóa đơn điện tử.');
      } else if (ft === 'finance-adjust-loyalty') {
        await mnBackend2StaffRequest('mnFinanceAdjustLoyalty', {
          input: {
            idempotency_key: genKey('LOY'),
            customer_id: d.customer_id.trim(),
            points_change: Number(d.points_change),
            reason: d.reason.trim()
          }
        });
        f.reset();
        note('Đã điều chỉnh điểm loyalty.');
      }

      // Catalog Admin
      else if (ft === 'catalog-create-category') {
        const res = await mnBackend2StaffRequest('mnCatalogCreateCategory', { input: d });
        f.reset();
        note('Đã tạo danh mục (ID: ' + res.id + ').');
        if ($('#mn-catalog-last-id')) $('#mn-catalog-last-id').textContent = 'Category ID mới nhất: ' + res.id;
      } else if (ft === 'catalog-create-unit') {
        const res = await mnBackend2StaffRequest('mnCatalogCreateUnit', { input: d });
        f.reset();
        note('Đã tạo đơn vị (ID: ' + res.id + ').');
        if ($('#mn-catalog-last-id')) $('#mn-catalog-last-id').textContent = 'Unit ID mới nhất: ' + res.id;
      } else if (ft === 'catalog-create-product') {
        const res = await mnBackend2StaffRequest('mnCatalogCreateProduct', {
          input: {
            sku: d.sku,
            product_name: d.product_name,
            category_id: d.category_id.trim(),
            unit_id: d.unit_id.trim(),
            brand: d.brand || '',
            weight_gram: Number(d.weight_gram),
            volume_ml: d.volume_ml === '' ? '' : Number(d.volume_ml),
            main_image_url: d.main_image_url || ''
          }
        });
        f.reset();
        note('Đã tạo sản phẩm (ID: ' + res.id + ').');
        if ($('#mn-catalog-last-id')) $('#mn-catalog-last-id').textContent = 'Product ID mới nhất: ' + res.id;
      } else if (ft === 'catalog-create-pricelist') {
        const res = await mnBackend2StaffRequest('mnCatalogCreatePriceList', {
          input: { ...d, priority: Number(d.priority || 0) }
        });
        f.reset();
        note('Đã tạo bảng giá (ID: ' + res.id + ').');
        if ($('#mn-catalog-last-id')) $('#mn-catalog-last-id').textContent = 'Price List ID mới nhất: ' + res.id;
      } else if (ft === 'catalog-create-pricelist-item') {
        const res = await mnBackend2StaffRequest('mnCatalogCreatePriceListItem', {
          input: {
            price_list_id: d.price_list_id.trim(),
            product_id: d.product_id.trim(),
            unit_id: d.unit_id.trim(),
            unit_price: Number(d.unit_price),
            min_quantity: d.min_quantity === '' ? '' : Number(d.min_quantity)
          }
        });
        f.reset();
        note('Đã lưu đơn giá sản phẩm (ID: ' + res.id + ').');
      } else if (ft === 'catalog-create-tax-rule') {
        const res = await mnBackend2StaffRequest('mnCatalogCreateTaxRule', {
          input: {
            rule_name: d.rule_name,
            customer_type: d.customer_type,
            tax_rate: Number(d.tax_rate),
            tax_included: false,
            valid_from: d.valid_from
          }
        });
        f.reset();
        note('Đã tạo quy tắc VAT (ID: ' + res.id + ').');
      } else if (ft === 'catalog-set-zone-map') {
        await mnBackend2StaffRequest('mnCatalogSetDeliveryZoneMap', {
          rules: [{ province: d.province, district: d.district || '', zone_code: d.zone_code }]
        });
        note('Đã cập nhật bản đồ vùng giao hàng.');
      } else if (ft === 'catalog-create-fee-rule') {
        const res = await mnBackend2StaffRequest('mnCatalogCreateDeliveryFeeRule', {
          input: {
            rule_name: d.rule_name,
            delivery_type: d.delivery_type,
            zone_code: d.zone_code || '',
            base_fee: Number(d.base_fee),
            free_shipping_threshold: d.free_shipping_threshold === '' ? '' : Number(d.free_shipping_threshold),
            valid_from: d.valid_from
          }
        });
        f.reset();
        note('Đã tạo quy tắc phí giao (ID: ' + res.id + ').');
      }

      // Admin System
      else if (ft === 'staff-create') {
        const res = await createStaffUser({ ...d, roleCodes: [d.roleCode] });
        f.reset();
        note('Đã tạo tài khoản nhân viên (User ID: ' + (res.userId || '') + ').');
      } else if (ft === 'staff-role-change') {
        if (d.mode === 'revoke') {
          await revokeStaffRole(d.userId.trim(), d.roleCode, d.reason.trim());
          note('Đã thu hồi vai trò ' + d.roleCode + '.');
        } else {
          await assignStaffRole(d.userId.trim(), d.roleCode, d.reason.trim());
          note('Đã gán vai trò ' + d.roleCode + '.');
        }
        f.reset();
      } else if (ft === 'warehouse-create') {
        const res = await mnBackend2StaffRequest('mnInventoryCreateWarehouse', { input: d });
        f.reset();
        note('Đã tạo kho hàng (ID: ' + res.id + ').');
      } else if (ft === 'vehicle-create') {
        const res = await mnBackend2StaffRequest('mnDeliveryCreateVehicle', {
          input: {
            vehicle_code: d.vehicle_code,
            license_plate: d.license_plate,
            vehicle_type: d.vehicle_type,
            payload_capacity_kg: Number(d.payload_capacity_kg),
            volume_capacity_m3: d.volume_capacity_m3 === '' ? '' : Number(d.volume_capacity_m3)
          }
        });
        f.reset();
        note('Đã tạo phương tiện (ID: ' + res.id + ').');
      } else if (ft === 'snapshot-start') {
        const res = await mnBackend2StaffRequest('mnSnapshotStartTableExport', {
          input: { table_name: d.table_name.trim(), period: d.period, idempotency_key: genKey('SNP') }
        });
        state.lastSnapshotId = res.snapshotId || '';
        note('Đã khởi tạo Snapshot ' + state.lastSnapshotId + '. Bấm Chạy tiếp batch Snapshot để hoàn tất.');
        await loadStaff('users');
      } else if (ft === 'snapshot-continue') {
        const res = await mnBackend2StaffRequest('mnSnapshotContinueTableExport', { snapshotId: d.snapshotId.trim() });
        note(res.completed
          ? 'Snapshot hoàn tất! Đã xuất ' + res.exportedRows + ' dòng (' + res.partCount + ' phần).'
          : 'Đang xuất tiếp… đã quét ' + res.scannedRows + ' dòng, bấm chạy tiếp cho tới khi hoàn tất.');
      }
    });
  }

  function onInput(e) {
    if (e.target.id === 'mn-search') {
      state.catalogQuery = e.target.value;
      state.catalogVisible = 24;
      renderCatalogGridOnly();
    }
  }

  function onChange(e) {
    if (e.target.id === 'mn-catalog-sort') {
      state.catalogSort = e.target.value || 'default';
      state.catalogVisible = 24;
      renderCatalogGridOnly();
      return;
    }
    if (e.target.name === 'address_id' && e.target.closest('form[data-form="checkout-quote"]')) {
      (async () => {
        const r = await mnBackend2Request('mnCatalogListCustomerDeliveryOptions', { input: { address_id: e.target.value } });
        const s = e.target.form.querySelector('[name="delivery_type"]');
        s.innerHTML = (r.items || []).map(x => '<option value="' + esc(x.deliveryType) + '">' + esc(x.deliveryType) + '</option>').join('');
        s.disabled = !(r.items || []).length;
      })().catch(err => note(err.message, true));
      return;
    }
    if (e.target.classList.contains('mn-cart-qty')) {
      const i = Number(e.target.dataset.index);
      const q = Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1)));
      e.target.value = String(q);
      if (state.cart[i]) state.cart[i].quantity = q;
      saveCart();
      refreshCartBadge();
    }
  }

  async function init() {
    if (!host()) return;
    loadCart();
    shell();
    refreshCartBadge();
    try {
      const h = await mnBackend2Health();
      $('#mn-api-status').textContent = 'Backend 2 · ' + h.status;
      $('#mn-api-status').classList.add('is-ready');
    } catch (err) {
      $('#mn-api-status').textContent = 'Chưa kết nối TEST';
      $('#mn-api-status').title = (err && err.message) || '';
      $('#mn-api-status').classList.add('is-offline');
    }

    if (portalMode() === 'staff') {
      try {
        const s = await getCurrentStaffSession();
        state.staff = s && s.authenticated ? s : null;
        state.activeStaffTab = defaultStaffTab();
      } catch (_) {
        state.staff = null;
      }
    } else {
      try {
        const c = await getCurrentCustomerSession();
        state.customer = c && c.authenticated ? c : null;
      } catch (_) {
        state.customer = null;
      }
    }
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  window.addEventListener('mn:filter-catalog', ev => {
    const q = String((ev && ev.detail && ev.detail.query) || '').trim();
    state.catalogQuery = q;
    state.catalogVisible = 24;
    const input = $('#mn-search');
    if (input) {
      input.value = q;
      renderCatalogGridOnly();
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      const root = host();
      if (root) root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  window.addEventListener('mn:open-cart', () => {
    loadCart();
    refreshCartBadge();
    const root = host();
    if (root) root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (state.view === 'customer' && state.customer) {
      loadCustomer('cart');
    } else {
      note(t('cartHeading') + ': ' + cartCount() + ' ' + t('cartLoginHint'));
    }
  });

  window.addEventListener('mn:external-cart-add', ev => {
    const item = ev && ev.detail;
    if (!item || !item.productId) return;
    loadCart();
    const qty = Math.max(1, Math.min(999, Math.floor(Number(item.quantity) || 1)));
    const old = state.cart.find(z => z.productId === item.productId);
    if (old) old.quantity = Math.min(999, Number(old.quantity) + qty);
    else state.cart.push({
      productId: String(item.productId),
      productName: String(item.productName || ''),
      sku: String(item.sku || ''),
      unitId: String(item.unitId || ''),
      quantity: qty
    });
    saveCart();
    refreshCartBadge();
    note(t('addedToCartPrefix') + ' "' + (item.productName || t('tabCatalog')) + '" (' + t('addedToCartQty') + ': ' + qty + ') ' + t('addedToCartSuffix'));
    if (state.view === 'customer' && state.customer && state.activeCustomerTab === 'cart') {
      loadCustomer('cart');
    }
  });

  window.addEventListener('mn:lang-changed', () => {
    if (state.view !== 'customer' || !host()) return;
    const titleEl = $('#mn-shell-title');
    const descEl = $('#mn-shell-desc');
    if (titleEl) titleEl.textContent = t('storeTitle');
    if (descEl) descEl.textContent = t('storeDesc');
    render();
  });
})();
