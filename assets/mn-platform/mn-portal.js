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
      asideTitle: 'Quyền lợi thành viên',
      portalTabCustomer: '🛍️ Khách hàng',
      portalTabStaff: '🔐 Nội bộ / Admin',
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
      asideTitle: 'Member Benefits',
      portalTabCustomer: '🛍️ Customer',
      portalTabStaff: '🔐 Staff / Admin',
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
      asideTitle: '會員專屬權益',
      portalTabCustomer: '🛍️ 會員購買',
      portalTabStaff: '🔐 內部管理 / Admin',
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

  function extractDriveId(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^[A-Za-z0-9_-]{25,64}$/.test(s)) return s;
    const m = s.match(/\/file\/d\/([A-Za-z0-9_-]{15,80})/) ||
      s.match(/\/d\/([A-Za-z0-9_-]{15,80})/) ||
      s.match(/[?&]id=([A-Za-z0-9_-]{15,80})/);
    return m ? m[1] : '';
  }

  function fastImageUrl(raw, width = 800) {
    const s = String(raw || '').trim();
    const w = Math.max(80, Math.min(1600, Math.floor(Number(width) || 800)));
    const did = extractDriveId(s);
    if (did) return 'https://lh3.googleusercontent.com/d/' + did + '=w' + w + '-rw';
    if (!/^https?:\/\//i.test(s)) return '';
    if (/^https:\/\/lh3\.googleusercontent\.com\/d\/[A-Za-z0-9_-]+=/i.test(s)) {
      return s.replace(/=w\d+[^"'&\s]*/i, '=w' + w + '-rw');
    }
    return s;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('Không đọc được tệp ảnh từ thiết bị.'));
      fr.readAsDataURL(file);
    });
  }

  async function compressImageToWebp(file, maxPx = 1000) {
    const dataUrl = await readFileAsDataUrl(file);
    const rawMime = String(file.type || 'image/jpeg').toLowerCase();
    const rawB64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
    if (typeof Image === 'undefined' || typeof document === 'undefined' || rawMime === 'image/svg+xml' || rawMime === 'image/gif') {
      return { base64: rawB64, mimeType: rawMime === 'image/png' || rawMime === 'image/webp' || rawMime === 'image/gif' ? rawMime : 'image/jpeg' };
    }
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });
      const iw = img.naturalWidth || img.width || maxPx;
      const ih = img.naturalHeight || img.height || maxPx;
      const ratio = Math.min(1, maxPx / Math.max(iw, ih, 1));
      const w = Math.max(1, Math.round(iw * ratio));
      const h = Math.max(1, Math.round(ih * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return { base64: rawB64, mimeType: rawMime };
      ctx.drawImage(img, 0, 0, w, h);
      const outWebp = canvas.toDataURL('image/webp', 0.84);
      if (outWebp.startsWith('data:image/webp;base64,')) {
        let bestB64 = outWebp.slice('data:image/webp;base64,'.length);
        // Adaptive down-quality compression to stay safely inside single-shot Worker/GAS upload caps (~440KB b64)
        if (bestB64.length > 380000) {
          const q72 = canvas.toDataURL('image/webp', 0.72);
          if (q72.startsWith('data:image/webp;base64,')) bestB64 = q72.slice('data:image/webp;base64,'.length);
        }
        if (bestB64.length > 380000) {
          const q58 = canvas.toDataURL('image/webp', 0.58);
          if (q58.startsWith('data:image/webp;base64,')) bestB64 = q58.slice('data:image/webp;base64,'.length);
        }
        if (bestB64.length > 420000 && Math.max(w, h) > 900) {
          const sc = document.createElement('canvas');
          sc.width = Math.max(1, Math.round(w * 0.78));
          sc.height = Math.max(1, Math.round(h * 0.78));
          const sctx = sc.getContext('2d');
          if (sctx) {
            sctx.drawImage(canvas, 0, 0, sc.width, sc.height);
            const scaled = sc.toDataURL('image/webp', 0.65);
            if (scaled.startsWith('data:image/webp;base64,')) bestB64 = scaled.slice('data:image/webp;base64,'.length);
          }
        }
        return { base64: bestB64, mimeType: 'image/webp' };
      }
      let outJpg = canvas.toDataURL('image/jpeg', 0.86).replace(/^data:[^;]+;base64,/, '');
      if (outJpg.length > 380000) outJpg = canvas.toDataURL('image/jpeg', 0.70).replace(/^data:[^;]+;base64,/, '');
      if (outJpg.length > 380000) outJpg = canvas.toDataURL('image/jpeg', 0.56).replace(/^data:[^;]+;base64,/, '');
      return { base64: outJpg, mimeType: 'image/jpeg' };
    } catch (_) {
      return { base64: rawB64, mimeType: ['image/webp', 'image/png', 'image/jpeg', 'image/avif'].includes(rawMime) ? rawMime : 'image/jpeg' };
    }
  }

  async function uploadDriveMediaAsset(file, opts = {}) {
    if (!file) throw new Error('Vui lòng chọn tệp ảnh.');
    const prepared = await compressImageToWebp(file, opts.maxPx || 1000);
    const b64 = prepared.base64;
    // Send single-shot when <= 440KB base64 to bypass GAS CacheService and avoid multi-request timeouts
    const chunkSize = b64.length <= 440000 ? Math.max(1, b64.length) : 80000;
    const totalChunks = Math.max(1, Math.ceil(b64.length / chunkSize));
    const uploadId = genKey('MED').slice(0, 20);
    let lastRes = null;
    for (let i = 0; i < totalChunks; i++) {
      const slice = b64.slice(i * chunkSize, (i + 1) * chunkSize);
      lastRes = await mnBackend2StaffRequest('mnMediaSaveDriveAsset', {
        input: {
          mode: 'UPLOAD',
          scope: opts.scope || 'products',
          sub_key: opts.subKey || '',
          file_name: (file.name || ('img-' + uploadId)).replace(/\.[^.]+$/, ''),
          mime_type: prepared.mimeType,
          upload_id: uploadId,
          chunk_index: i,
          total_chunks: totalChunks,
          base64_data: slice,
          bind_entity_type: opts.bindEntityType || '',
          bind_entity_id: opts.bindEntityId || '',
          bind_role: opts.bindRole || 'MAIN'
        }
      });
    }
    invalidateStaffCaches(opts.scope === 'proofs' ? ['mediaWorkspace'] : ['mediaWorkspace', 'catalogWorkspace']);
    return lastRes;
  }

  const $ = (selector, root = document) => root.querySelector(selector);
  const host = () => document.getElementById(ROOT_ID);
  const hostPortalAttr = () => String((host() && host().dataset.portalMode) || 'customer').toLowerCase();
  const urlWantsStaffPortal = () => {
    try {
      const p = new URLSearchParams(window.location.search).get('portal') || new URLSearchParams(window.location.search).get('mode') || '';
      const v = p.trim().toLowerCase();
      return v === 'staff' || v === 'internal';
    } catch (_) {
      return false;
    }
  };
  const portalMode = () => {
    if (hostPortalAttr() === 'staff') return 'staff';
    if (state.forcedPortalMode === 'staff') return 'staff';
    if (state.forcedPortalMode === 'customer') return 'customer';
    return urlWantsStaffPortal() ? 'staff' : 'customer';
  };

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

  const MN_SVG_PATHS = {
    chart: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    orders: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    truck: '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
    clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>',
    wallet: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    density: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    scale: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M3 16l3-9 3 9a3 3 0 0 1-6 0z"/><path d="M15 16l3-9 3 9a3 3 0 0 1-6 0z"/>',
    arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    history: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    table: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="9" x2="9" y2="21"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
    banknote: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>'
  };

  function mnIcon(name, size) {
    const body = MN_SVG_PATHS[name];
    if (!body) return '';
    const sz = Number(size) || 15;
    return '<svg class="mn-ico" width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg> ';
  }

  function statusBadge(status) {
    const s = String(status || '—').toUpperCase();
    let tone = 'neutral';
    if (['ACTIVE', 'CONFIRMED', 'DELIVERED', 'PAID', 'READY', 'ALLOCATED', 'APPROVED', 'RECEIVED', 'ISSUED', 'COMPLETED', 'APPLIED', 'ELIGIBLE', 'ACCEPTED', 'SETTLED', 'MATCHED'].includes(s)) tone = 'ok';
    else if (['PENDING', 'DRAFT', 'PLANNED', 'IN_TRANSIT', 'PARTIAL', 'PARTIALLY_ALLOCATED', 'PARTIALLY_DELIVERED', 'WAITING_INBOUND', 'RUNNING', 'SCHEDULED', 'REQUESTED', 'REVIEW', 'NEEDS_REVIEW', 'UNCONFIRMED', 'PENDING_ACCEPT', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED', 'COLLECTION_SUBMITTED', 'ADJUSTED', 'UNRECONCILED', 'LOW'].includes(s)) tone = 'warn';
    else if (['CANCELLED', 'FAILED', 'REJECTED', 'DELIVERY_EXCEPTION', 'UNPAID', 'RETURNED', 'REVERSED', 'ERROR', 'SUSPENDED', 'LOCKED', 'DISABLED', 'INACTIVE', 'INELIGIBLE', 'DISPUTED', 'OVERDUE', 'OUT'].includes(s)) tone = 'bad';
    const ico = tone === 'ok' ? '✓ ' : (tone === 'warn' ? '● ' : (tone === 'bad' ? '✕ ' : ''));
    return '<span class="mn-badge mn-badge-' + tone + '"><span aria-hidden="true">' + ico + '</span>' + esc(s) + '</span>';
  }

  let mnDriverGpsWatchId = null;
  let mnDriverGpsLastSentAt = 0;
  const POS_STORAGE_KEY = 'mn_staff_pos_tabs_v1';
  const FRESH_TTL_MS = 60000;
  const STALE_TTL_MS = 300000;

  const state = {
    view: 'customer',
    forcedPortalMode: '',
    gasOutdatedWarning: false,
    modalSeq: 0,
    staffLoadSeq: 0,
    customerLoadSeq: 0,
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
    guestPanelMode: 'auto',
    guestAutoGpsDone: false,
    guestProductsLoaded: false,
    guestGpsStatus: '',
    guestGpsIsError: false,
    guestDraft: null,
    guestQuote: null,
    guestQuoteKey: '',
    guestLastReceipt: null,
    staffCustomer: null,
    staffOrderItems: [],
    staffOrderQuote: null,
    staffOrderKey: '',
    staffOrderFilter: '',
    staffOrderSearch: '',
    currentShipmentId: '',
    currentOrderId: '',
    warehousesCache: [],
    catalogWorkspace: null,
    invWorkspace: null,
    delResources: null,
    finWorkspace: null,
    debtWorkspace: null,
    promoWorkspace: null,
    mediaWorkspace: null,
    staffUsersCache: [],
    crmCustomersCache: [],
    crmTierRules: [],
    staffOrdersCache: null,
    overviewOrdersCache: null,
    driverShipmentsCache: null,
    custCatalogCache: null,
    custPromosCache: null,
    custOrdersCache: null,
    custPointsCache: null,
    custAddressesCache: null,
    kvWorkspace: null,
    opsWorkspace: null,
    cacheAt: {},
    inflight: {},
    staffPrefetched: false,
    customerPrefetched: false,
    staffSubTabs: { inv: 'balances', ship: 'trips', fin: 'receipts', debt: '', cat: 'products', sys: 'staff', kv: 'customers', ops: 'notifications' },
    debtSlipFilter: 'ALL',
    debtBatchFilter: '',
    debtSalesFilter: '',
    debtQuery: '',
    debtCustQuery: '',
    debtCustVisible: 100,
    debtSlipRenderCap: 80,
    debtQueryCache: {},
    debtSlipEventsCache: {},
    debtPage: 1,
    debtLimit: 250,
    debtViewMode: '',
    debtSelectedSlipIds: [],
    debtSelectedOrderIds: [],
    debtOrderSalesFilter: '',
    debtOrderQuery: '',
    debtOrderDeliveredOnly: false,
    debtModalPhotos: [],
    debtModalUploading: false,
    debtScanRows: [],
    debtScanMeta: { handoverDate: '', dueDate: '', salesUserId: '', salesNameHint: '', autoAccept: true, engine: '', batchProofs: [] },
    debtScanBusy: false,
    posTabs: [],
    activePosTabId: '',
    posEntryMode: 'fast',
    posPresetQty: 1,
    posProdQuery: '',
    posCustQuery: '',
    posCatFilter: '',
    posVolumeFilter: '',
    lastReceiptId: '',
    lastAdjustmentId: '',
    lastFinanceReceiptId: '',
    lastFinanceAllocationId: '',
    lastSupplierEntryId: '',
    lastVatRequestId: '',
    lastNoticeId: '',
    lastCampaignId: '',
    lastRuleId: '',
    lastSnapshotId: '',
    staffOrderDatePreset: '',
    staffOrderFromDate: '',
    staffOrderToDate: '',
    selectedOrderIds: [],
    lastOrdersList: [],
    posTemplates: null,
    adminFilters: { inv: '', prod: '', price: '', staff: '', crm: '', media: '' },
    mediaScopeFilter: '',
    mediaUnlinkedOnly: false,
    priceBatchListId: '',
    custUnitPref: null,
    custPublicCatsCache: null,
    custCatFilterId: '',
    cardUnitChoice: {}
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

  function prodSelectedUnitOption(prod) {
    const opts = Array.isArray(prod && prod.unitOptions) ? prod.unitOptions : [];
    const chosenId = prod && state.cardUnitChoice && state.cardUnitChoice[prod.productId];
    if (chosenId) {
      const m = opts.find(o => String(o.unitId) === String(chosenId));
      if (m) return m;
    }
    if (prod && prod.preferredUnitOption && prod.preferredUnitOption.unitId) {
      const m = opts.find(o => String(o.unitId) === String(prod.preferredUnitOption.unitId));
      if (m) return m;
    }
    const prefCode = state.custUnitPref && state.custUnitPref.effectiveUnitCode;
    if (prefCode) {
      const m = opts.find(o => o.canonicalCode === prefCode);
      if (m) return m;
    }
    return opts.find(o => o.isDefault) || opts[0] || {
      unitId: prod ? prod.unitId : '',
      unitCode: prod ? (prod.unitCode || '') : '',
      unitName: prod ? (prod.unitName || '') : '',
      factor: 1,
      pieceFactor: 1,
      unitPrice: prod ? prod.refPrice : null,
      isDerived: false
    };
  }

  function custDescendantCatIds(rootCatId) {
    const set = new Set();
    const cats = Array.isArray(state.custPublicCatsCache) ? state.custPublicCatsCache : [];
    const stack = [String(rootCatId || '')];
    while (stack.length) {
      const cur = stack.pop();
      if (!cur || set.has(cur)) continue;
      set.add(cur);
      cats.forEach(c => {
        if (String(c.parentCategoryId || '') === cur && !set.has(String(c.categoryId))) {
          stack.push(String(c.categoryId));
        }
      });
    }
    return set;
  }

  function renderCatalogGridOnly() {
    const grid = $('#mn-product-grid');
    const info = $('#mn-catalog-info');
    const moreWrap = $('#mn-loadmore-wrap');
    if (!grid) return;

    const allowedCats = state.custCatFilterId ? custDescendantCatIds(state.custCatFilterId) : null;
    const q = removeAccents((state.catalogQuery || '').trim());
    let list = state.products.map((x, idx) => ({ x, idx })).filter(item => {
      if (allowedCats && !allowedCats.has(String(item.x.categoryId))) return false;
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
      const img = fastImageUrl(x.mainImageUrl, 360) || safeImageUrl(x.mainImageUrl);
      const dims = (x.lengthMm || x.widthMm || x.heightMm) ? [x.lengthMm || '?', x.widthMm || '?', x.heightMm || '?'].join('×') + 'mm' : '';
      const packFormula = (x.packaging && x.packaging.formula) || (x.cartonQuantity ? Number(x.cartonQuantity) + ' ' + (x.unitName || 'đv') + '/thùng' : '');
      const specs = [
        x.brand,
        x.material,
        x.volumeMl ? Number(x.volumeMl) + 'ml' : '',
        dims,
        x.weightGram ? Number(x.weightGram) + 'g' : '',
        packFormula
      ].filter(Boolean).map(s => '<span class="mn-spec-tag">' + esc(s) + '</span>').join('');
      const unitOpts = Array.isArray(x.unitOptions) ? x.unitOptions : [];
      const activeOpt = prodSelectedUnitOption(x);
      const dispPrice = activeOpt && activeOpt.unitPrice != null ? activeOpt.unitPrice : x.refPrice;
      const hasTiers = Array.isArray(x.priceTiers) && x.priceTiers.length > 1;
      const unitPillsHtml = unitOpts.length > 1
        ? '<div class="mn-unit-pills" role="group" aria-label="Chọn đơn vị tính">' +
            unitOpts.map(uo => '<button type="button" class="mn-unit-chip' + (String(uo.unitId) === String(activeOpt.unitId) ? ' active' : '') + '" data-action="cust-pick-card-unit" data-id="' + esc(x.productId) + '" data-unit="' + esc(uo.unitId) + '" title="' + esc(uo.isDerived ? ('Quy đổi từ ' + uo.derivedFromUnitCode) : 'Giá niêm yết') + '">' + esc(uo.unitName) + (uo.pieceFactor > 1 ? ' (' + uo.pieceFactor + ')' : '') + '</button>').join('') +
          '</div>'
        : '';
      const priceHtml = dispPrice != null
        ? '<strong>' + money(dispPrice) + '</strong>' + (activeOpt.unitName ? ' <small>/' + esc(activeOpt.unitName) + '</small>' : '') +
          (activeOpt.isDerived ? ' <span class="mn-sku-pill" style="font-size:10px;">Quy đổi</span>' : '') +
          (x.cartonQuantity && activeOpt.canonicalCode !== 'THUNG' ? '<div class="mn-muted" style="font-size:11.5px;">~' + money(Math.round((Number(x.refPrice || dispPrice) / Math.max(1, Number(activeOpt.pieceFactor || 1))) * Number(x.cartonQuantity))) + '/thùng (' + Number(x.cartonQuantity) + ')</div>' : '') +
          (hasTiers ? '<div class="mn-muted" style="font-size:11.5px;color:var(--mn-primary);">Ưu đãi từ ' + money(x.priceTiers[x.priceTiers.length - 1].unitPrice) + ' (≥' + x.priceTiers[x.priceTiers.length - 1].minQuantity + ')</div>' : '')
        : '<span class="mn-muted">' + esc(t('priceAuto')) + '</span>';
      return '<article class="mn-product"><div class="mn-product-image" style="cursor:pointer;" data-action="cust-prod-detail" data-index="' + idx + '">' +
        (img ? '<img loading="lazy" decoding="async" width="240" height="240" src="' + esc(img) + '" alt="' + esc(x.productName) + '">' : '<span>Lotus Glass</span>') +
        '</div><div class="mn-product-body">' +
          '<div class="mn-product-meta"><span class="mn-sku-pill">' + esc(x.sku || 'LOTUS') + '</span>' + (x.barcode ? ' <small class="mn-muted">' + esc(x.barcode) + '</small>' : '') + '</div>' +
          '<h4>' + esc(x.productName) + '</h4>' +
          (specs ? '<div class="mn-spec-row">' + specs + '</div>' : '') +
          unitPillsHtml +
          '<div style="margin:6px 0 8px;">' + priceHtml + '</div>' +
          '<div class="mn-row-actions">' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cust-prod-detail" data-index="' + idx + '">Thông số</button>' +
            '<button type="button" class="mn-btn mn-primary mn-add-cart" data-action="add-cart" data-index="' + idx + '" data-unit="' + esc(activeOpt.unitId || x.unitId || '') + '">' + esc(t('addCart')) + '</button>' +
          '</div>' +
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
      btn.dataset.busy = '1';
      btn.dataset.old = btn.textContent;
      btn.disabled = true;
      btn.textContent = t('processing');
    } else {
      delete btn.dataset.busy;
      btn.disabled = false;
      if (btn.dataset.old) btn.textContent = btn.dataset.old;
    }
  }

  function handleUnauthorized(err, opts = {}) {
    if (!err || err.code !== 'UNAUTHORIZED') return false;
    if (opts && opts.allowExpired === false) return false;
    const hadSession = state.view === 'staff'
      ? Boolean(state.staff && state.staff.authenticated)
      : Boolean(state.customer && state.customer.authenticated);
    if (!hadSession) return false;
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

  async function task(btn, fn, opts = {}) {
    if (btn && btn.dataset.busy === '1') return;
    btnBusy(btn, true);
    try {
      await fn();
    } catch (err) {
      if (!handleUnauthorized(err, opts)) {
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

  const GUEST_DRAFT_KEY = 'mn_guest_checkout_draft_v1';
  const GUEST_ORDERS_KEY = 'mn_guest_recent_orders_v1';

  function loadGuestDraft() {
    if (state.guestDraft && typeof state.guestDraft === 'object') return state.guestDraft;
    try {
      const raw = JSON.parse(localStorage.getItem(GUEST_DRAFT_KEY) || '{}');
      state.guestDraft = raw && typeof raw === 'object' ? raw : {};
    } catch (_) { state.guestDraft = {}; }
    return state.guestDraft;
  }

  function saveGuestDraft(patch) {
    const cur = Object.assign({}, loadGuestDraft(), patch || {});
    state.guestDraft = cur;
    try { localStorage.setItem(GUEST_DRAFT_KEY, JSON.stringify(cur)); } catch (_) {}
    return cur;
  }

  function loadGuestRecentOrders() {
    try {
      const arr = JSON.parse(localStorage.getItem(GUEST_ORDERS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }

  function pushGuestRecentOrder(receipt) {
    if (!receipt || !receipt.orderCode) return;
    const list = loadGuestRecentOrders().filter(x => x.orderCode !== receipt.orderCode);
    list.unshift({
      orderCode: receipt.orderCode,
      grandTotal: Number(receipt.grandTotal || 0),
      deliveryType: receipt.deliveryType || '',
      createdAt: new Date().toISOString(),
      recipientSummary: receipt.recipientSummary || {}
    });
    try { localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify(list.slice(0, 10))); } catch (_) {}
  }

  function normalizeClientProvince(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const norm = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toUpperCase();
    if (/HO CHI MINH|TP\.?\s*HCM/.test(norm)) return 'TP. Hồ Chí Minh';
    if (/HA NOI/.test(norm)) return 'Hà Nội';
    if (/DA NANG/.test(norm)) return 'Đà Nẵng';
    if (/HAI PHONG/.test(norm)) return 'Hải Phòng';
    if (/CAN THO/.test(norm)) return 'Cần Thơ';
    return s.replace(/^Tỉnh\s+/i, '').trim();
  }

  async function reverseGeocodeWithFallback(lat, lng) {
    let srv = null;
    if (typeof mnBackend2ReverseGeocode === 'function') {
      srv = await mnBackend2ReverseGeocode(lat, lng).catch(() => null);
    } else {
      srv = await mnBackend2Call('mnPublicReverseGeocode', { input: { latitude: lat, longitude: lng } }).catch(() => null);
    }
    if (srv && srv.exact && srv.suggested && srv.suggested.province) return srv;

    let fallbackGeo = null;
    try {
      const rBdc = await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + encodeURIComponent(String(lat)) + '&longitude=' + encodeURIComponent(String(lng)) + '&localityLanguage=vi');
      if (rBdc && rBdc.ok) {
        const j = await rBdc.json();
        if (j && j.principalSubdivision) {
          const prov = normalizeClientProvince(j.principalSubdivision);
          let dist = String(j.city || '').trim();
          if (dist && prov && dist.toLowerCase() === prov.toLowerCase()) dist = '';
          let w = String(j.locality || '').trim();
          const adm = (j.localityInfo && Array.isArray(j.localityInfo.administrative))
            ? j.localityInfo.administrative.slice().sort((a, b) => (Number(a.adminLevel) || 0) - (Number(b.adminLevel) || 0))
            : [];
          if (!dist) {
            const dn = adm.find(a => Number(a.adminLevel) === 6 || /Quận|Huyện|Thị xã|Thành phố/i.test(String(a.name || '')));
            if (dn && dn.name && dn.name !== prov) dist = String(dn.name).trim();
          }
          if (!w || w === dist) {
            const wn = adm.find(a => Number(a.adminLevel) >= 8 || /Phường|Xã|Thị trấn/i.test(String(a.name || '')));
            if (wn && wn.name) w = String(wn.name).trim();
          }
          fallbackGeo = { province: prov, district: dist, ward: w, address_line: '', formattedAddress: [w, dist, prov].filter(Boolean).join(', '), provider: 'BIGDATACLOUD_CLIENT' };
        }
      }
    } catch (_) {}

    if (!fallbackGeo || !fallbackGeo.province || !fallbackGeo.address_line) {
      try {
        const rNom = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + encodeURIComponent(String(lat)) + '&lon=' + encodeURIComponent(String(lng)) + '&zoom=18&addressdetails=1&accept-language=vi');
        if (rNom && rNom.ok) {
          const jn = await rNom.json();
          const a = (jn && jn.address) || {};
          const prov = normalizeClientProvince(a.state || a.province || (!a.state ? a.city : '') || (fallbackGeo && fallbackGeo.province) || '');
          let dist = String(a.city_district || a.district || a.county || a.town || a.municipality || (fallbackGeo && fallbackGeo.district) || '').trim();
          let w = String(a.suburb || a.quarter || a.neighbourhood || a.village || a.hamlet || (fallbackGeo && fallbackGeo.ward) || '').trim();
          if (w && dist && w.toLowerCase() === dist.toLowerCase()) w = String(a.quarter || a.neighbourhood || a.hamlet || '').trim();
          const line = [a.house_number, a.road || a.pedestrian || a.residential || a.footway, a.building || a.amenity].filter(Boolean).join(' ').trim();
          if (prov || line) {
            fallbackGeo = {
              province: prov,
              district: dist,
              ward: w,
              address_line: line || (fallbackGeo && fallbackGeo.address_line) || '',
              formattedAddress: String(jn.display_name || [line, w, dist, prov].filter(Boolean).join(', ')),
              provider: 'NOMINATIM_CLIENT'
            };
          }
        }
      } catch (_) {}
    }

    if (fallbackGeo && fallbackGeo.province) {
      return Object.assign({}, srv || {}, {
        success: true,
        exact: true,
        latitude: lat,
        longitude: lng,
        provider: fallbackGeo.provider,
        suggested: fallbackGeo
      });
    }
    return srv || { success: true, exact: false, latitude: lat, longitude: lng, provider: 'GPS_ONLY', suggested: {} };
  }

  function applyGeoResultToForm(form, lat, lng, accuracyM, geo, opts = {}) {
    if (!form) return;
    const setVal = (name, val, highlight) => {
      const el = form.querySelector('[name="' + name + '"]');
      if (!el || val == null) return;
      el.value = String(val);
      if (highlight && String(val).trim()) {
        el.classList.add('mn-field-autofilled');
        el.dataset.autofilled = '1';
      }
    };
    setVal('latitude', Number(lat).toFixed(6), false);
    setVal('longitude', Number(lng).toFixed(6), false);
    setVal('gps_accuracy_m', accuracyM != null && Number.isFinite(Number(accuracyM)) ? Math.round(Number(accuracyM)) : '', false);
    setVal('geocode_provider', (geo && geo.provider) || 'BROWSER_GPS', false);

    const sug = (geo && geo.suggested) || {};
    if (sug.province) setVal('province', sug.province, true);
    if (sug.district) setVal('district', sug.district, true);
    if (sug.ward) setVal('ward', sug.ward, true);

    const lineInp = form.querySelector('[name="address_line"]');
    const curLine = lineInp ? String(lineInp.value || '').trim() : '';
    const lineWasAuto = !lineInp || lineInp.dataset.autofilled === '1';
    if (sug.address_line && (!opts.preserveManualLine || !curLine || lineWasAuto)) {
      setVal('address_line', sug.address_line, true);
    }

    const manualBox = form.querySelector('.mn-gps-manual-fallback');
    const manualChk = form.querySelector('[name="manual_address_confirmed"]');
    if (manualBox) manualBox.hidden = true;
    if (manualChk) manualChk.required = false;

    if (form.dataset.form === 'guest-checkout') {
      const delSel = form.querySelector('[name="delivery_type"]');
      const types = Array.isArray(geo && geo.availableDeliveryTypes) && geo.availableDeliveryTypes.length ? geo.availableDeliveryTypes : null;
      if (delSel && types) {
        const prev = delSel.value || 'STANDARD';
        delSel.innerHTML = types.map(x => {
          const code = String(x.deliveryType || 'STANDARD');
          const lbl = code === 'COUNTER_PICKUP' ? 'COUNTER_PICKUP (Nhận tại kho / 0đ)' : (code === 'EXPRESS' ? 'EXPRESS (Giao hỏa tốc)' : code + ' (Giao tận nơi)');
          return '<option value="' + esc(code) + '"' + (code === prev ? ' selected' : '') + '>' + esc(lbl) + '</option>';
        }).join('');
      }
      saveGuestDraft(Object.fromEntries(new FormData(form).entries()));
      state.guestQuote = null;
      state.guestQuoteKey = '';
      const qBox = $('#mn-guest-quote-box');
      if (qBox) qBox.innerHTML = '';
    }
  }

  async function captureGpsIntoForm(form, opts = {}) {
    if (!form) return;
    const statusEl = form.querySelector('.mn-gps-status');
    const btnEl = form.querySelector('[data-action="gps-fill-form"]');
    const setStatus = (html, isErr, isOk) => {
      if (form.dataset.form === 'guest-checkout') {
        state.guestGpsStatus = html;
        state.guestGpsIsError = !!isErr;
      }
      if (!statusEl) return;
      statusEl.innerHTML = html;
      statusEl.classList.toggle('is-error', !!isErr);
      statusEl.classList.toggle('is-ok', !!isOk && !isErr);
    };

    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      const m = 'Trình duyệt không hỗ trợ định vị GPS. Vui lòng nhập đầy đủ Tỉnh/Quận/Phường/Số nhà và tích xác nhận.';
      setStatus(esc(m), true, false);
      const mb = form.querySelector('.mn-gps-manual-fallback');
      if (mb) mb.hidden = false;
      return;
    }

    if (btnEl) btnBusy(btnEl, true);
    setStatus('⏳ Đang xin quyền định vị GPS &amp; tự đề xuất địa chỉ giao hàng…', false, false);
    try {
      const pos = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 60000
        });
      });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const acc = pos.coords.accuracy;
      const geo = await reverseGeocodeWithFallback(lat, lng);
      applyGeoResultToForm(form, lat, lng, acc, geo, opts);
      const mapUrl = 'https://maps.google.com/?q=' + encodeURIComponent(lat.toFixed(6) + ',' + lng.toFixed(6));
      const sug = (geo && geo.suggested) || {};
      const hasSug = Boolean(sug.province || sug.district || sug.ward || sug.address_line);
      const sugText = hasSug
        ? ('Đã đề xuất: <strong>' + esc(sug.formattedAddress || [sug.address_line, sug.ward, sug.district, sug.province].filter(Boolean).join(', ')) + '</strong>' +
           (geo && geo.deliveryZone ? ' · Vùng giao: <span class="mn-pill">' + esc(geo.deliveryZone) + '</span>' : '') +
           ' <small class="mn-muted">(Vui lòng kiểm tra lại số nhà nếu cần)</small>')
        : 'Đã ghi nhận tọa độ GPS, nhưng chưa tra được tên đường tự động — vui lòng điền/kiểm tra ô địa chỉ bên dưới.';
      setStatus(
        '✓ Tọa độ: <strong>' + lat.toFixed(5) + ', ' + lng.toFixed(5) + '</strong>' +
        (acc ? ' (±' + Math.round(acc) + 'm)' : '') +
        ' · <a href="' + mapUrl + '" target="_blank" rel="noopener noreferrer">Xem bản đồ</a><br>' + sugText,
        false,
        true
      );
      if (form.dataset.form === 'guest-checkout') saveGuestDraft({ _gpsMapsUrl: mapUrl });
    } catch (err) {
      const code = err && err.code;
      const msg = code === 1
        ? 'Trình duyệt chưa cấp quyền vị trí GPS. Vui lòng cho phép Vị trí trên thanh trình duyệt rồi bấm thử lại, hoặc nhập chính xác địa chỉ & tích xác nhận bên dưới.'
        : 'Không lấy được tọa độ GPS (' + ((err && err.message) || 'hết thời gian chờ') + '). Vui lòng thử lại hoặc nhập chính xác địa chỉ bên dưới.';
      setStatus('⚠️ ' + esc(msg), true, false);
      const mb = form.querySelector('.mn-gps-manual-fallback');
      if (mb) mb.hidden = false;
      if (!opts.silentPermissionDenied) note(msg, true);
    } finally {
      if (btnEl) btnBusy(btnEl, false);
    }
  }

  async function ensureGuestPublicCatalogLoaded() {
    if (state.products.length || state.guestProductsLoaded) return;
    state.guestProductsLoaded = true;
    try {
      const sf = await (typeof mnBackend2PublicStorefront === 'function'
        ? mnBackend2PublicStorefront()
        : mnBackend2Call('mnPublicStorefront', {}));
      if (sf && Array.isArray(sf.products)) {
        state.products = sf.products.map(p => ({
          productId: p.productId,
          sku: p.sku,
          barcode: p.barcode || '',
          productName: p.productName,
          categoryId: p.categoryId,
          categoryName: p.categoryName,
          unitId: p.unitId,
          unitName: p.unitName,
          refPrice: p.publicUnitPrice != null ? p.publicUnitPrice : null,
          weightGram: p.weightGram || 0,
          volumeMl: p.volumeMl || 0,
          material: p.material || '',
          cartonQuantity: p.cartonQuantity || '',
          packaging: p.packaging || null,
          unitOptions: Array.isArray(p.unitOptions) ? p.unitOptions : [],
          priceTiers: Array.isArray(p.priceTiers) ? p.priceTiers : []
        }));
        if (state.cart.length && !state.customer && state.view === 'customer') {
          render();
        }
      }
    } catch (_) {}
  }

  function refreshActiveCartView() {
    if (state.customer && state.view === 'customer') {
      return loadCustomer('cart', { keepCache: true, silentUpdate: true, silentRevalidate: true });
    }
    if (!state.customer && state.view === 'customer') {
      state.guestQuote = null;
      state.guestQuoteKey = '';
      render();
    }
    return Promise.resolve();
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

  const STAFF_DENSITY_KEY = 'mn_staff_density_v1';
  function loadStaffDensity() {
    try { return localStorage.getItem(STAFF_DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable'; }
    catch (_) { return 'comfortable'; }
  }

  let lastModalFocusEl = null;

  function openModal(title, html) {
    state.modalSeq += 1;
    const bd = $('#mn-modal-backdrop');
    const ttl = $('#mn-modal-title');
    const body = $('#mn-modal-body');
    if (!bd || !ttl || !body) return;
    if (document.activeElement && document.activeElement !== document.body) {
      lastModalFocusEl = document.activeElement;
    }
    ttl.textContent = String(title || '');
    body.innerHTML = html || '';
    bd.style.display = '';
    bd.hidden = false;
    const shell = host() && host().querySelector('.mn-shell');
    if (shell) shell.inert = true;
    try { if (document.body) document.body.style.overflow = 'hidden'; } catch (_) {}
    const firstInput = body.querySelector('input:not([type="hidden"]), select, textarea, button') || bd.querySelector('[data-action="modal-close"]');
    if (firstInput) setTimeout(() => { try { firstInput.focus(); } catch (_) {} }, 20);
  }

  function closeModal() {
    state.modalSeq += 1;
    const bd = $('#mn-modal-backdrop');
    const body = $('#mn-modal-body');
    if (bd) {
      bd.hidden = true;
      bd.style.display = 'none';
    }
    if (body) body.innerHTML = '';
    const shell = host() && host().querySelector('.mn-shell');
    if (shell) shell.inert = false;
    try { if (document.body) document.body.style.overflow = ''; } catch (_) {}
    if (lastModalFocusEl && typeof lastModalFocusEl.focus === 'function') {
      try { lastModalFocusEl.focus(); } catch (_) {}
      lastModalFocusEl = null;
    }
  }

  function triggerPrintHtml(html) {
    const area = $('#mn-print-area');
    if (!area) return;
    area.innerHTML = html;
    area.hidden = false;
    try { window.print(); } catch (_) {}
    setTimeout(() => { area.hidden = true; area.innerHTML = ''; }, 600);
  }

  function onKeyDown(e) {
    if (e.key === 'Tab') {
      const bd = $('#mn-modal-backdrop');
      if (bd && !bd.hidden) {
        const focusables = Array.from(bd.querySelectorAll('a[href], button:not(:disabled), input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'));
        if (focusables.length) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); return; }
          if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); return; }
        }
      }
    }
    if (e.key === 'Escape') {
      const bd = $('#mn-modal-backdrop');
      if (bd && !bd.hidden) { e.preventDefault(); closeModal(); }
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const bd = $('#mn-modal-backdrop');
      if (bd && !bd.hidden && bd.querySelector('.mn-debt-lightbox-stage')) {
        const navs = bd.querySelectorAll('.mn-lb-nav');
        if (navs.length >= 2) {
          e.preventDefault();
          (e.key === 'ArrowLeft' ? navs[0] : navs[1]).click();
          return;
        }
      }
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'mn-staff-order-search') {
      e.preventDefault();
      state.staffOrderSearch = e.target.value.trim();
      loadStaff('orders');
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'mn-debt-search') {
      const ws = state.debtWorkspace || {};
      const isServerPaged = !!(ws.pagination && !ws._fullActiveLoaded && Number((ws.summary || {}).totalSlips || 0) > (ws.slips || []).length);
      if (isServerPaged) {
        e.preventDefault();
        state.debtQuery = e.target.value || '';
        state.debtPage = 1;
        loadStaff('debt-handover', { forceRefresh: true });
      }
      return;
    }
    if (state.view !== 'staff' || !state.staff || state.activeStaffTab !== 'create-order') return;
    const bd = $('#mn-modal-backdrop');
    if (bd && !bd.hidden) return;
    if (e.altKey && (e.key === 'q' || e.key === 'Q')) {
      e.preventDefault();
      openPosQuickOrdersModal();
      return;
    }
    if (e.altKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      const btn = $('[data-action="pos-quote"]');
      if (btn && !btn.disabled) btn.click();
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') && e.target && (e.target.classList.contains('mn-pos-qty') || (e.target.dataset && e.target.dataset.posItemNote !== undefined))) {
      const isQty = e.target.classList.contains('mn-pos-qty');
      const selector = isQty ? '.mn-pos-qty' : '[data-pos-item-note]';
      const nodes = Array.from(document.querySelectorAll(selector));
      const curIdx = nodes.indexOf(e.target);
      if (curIdx >= 0 && nodes.length > 1) {
        const nextIdx = e.key === 'ArrowUp' ? Math.max(0, curIdx - 1) : Math.min(nodes.length - 1, curIdx + 1);
        if (nextIdx !== curIdx) {
          e.preventDefault();
          nodes[nextIdx].focus();
          if (typeof nodes[nextIdx].select === 'function') nodes[nextIdx].select();
          return;
        }
      }
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'mn-pos-prod-search') {
      e.preventDefault();
      const hits = filteredPosProducts();
      if (hits.length) {
        posAddProduct(hits[0].productId);
        state.posProdQuery = '';
        e.target.value = '';
        renderPosProdGridAndSuggest();
      } else {
        note('Không tìm thấy sản phẩm khớp "' + e.target.value.trim() + '".', true);
      }
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'mn-pos-cust-search') {
      e.preventDefault();
      const q = e.target.value.trim();
      mnBackend2StaffRequest('mnCrmSearchCustomers', { filters: { query: q, limit: 20, offset: 0, includeInactive: staffHasRole('ADMIN') } })
        .then(r => {
          const items = r.items || [];
          if (items.length === 1) {
            return posBindCustomer(activePosTab(), items[0]).then(() => renderPosCustArea());
          }
          const ids = new Set((state.crmCustomersCache || []).map(c => c.customerId));
          state.crmCustomersCache = (state.crmCustomersCache || []).concat(items.filter(c => !ids.has(c.customerId)));
          state.posCustQuery = q;
          renderPosCustSuggest();
        })
        .catch(err => note(err.message, true));
      return;
    }
    if (e.key === 'F1') {
      e.preventDefault();
      posAddDraftTab();
    } else if (e.key === 'F3') {
      e.preventDefault();
      const el = $('#mn-pos-prod-search');
      if (el) { el.focus(); el.select(); }
    } else if (e.key === 'F4') {
      e.preventDefault();
      const el = $('#mn-pos-cust-search');
      if (el) { el.focus(); el.select(); }
    } else if (e.key === 'F8') {
      e.preventDefault();
      const btn = $('[data-action="pos-quote"]');
      if (btn && !btn.disabled) btn.click();
    } else if (e.key === 'F9') {
      e.preventDefault();
      const btn = $('[data-action="pos-place"]');
      if (btn && !btn.disabled) btn.click();
    }
  }

  function shell() {
    const mode = portalMode();
    state.view = mode === 'staff' ? 'staff' : 'customer';
    const isStaff = state.view === 'staff';
    host().innerHTML =
      '<section class="mn-shell' + (isStaff ? ' mn-shell-staff' + (loadStaffDensity() === 'compact' ? ' is-compact' : '') : '') + '">' +
        '<header class="mn-head">' +
          '<div>' +
            '<span class="mn-kicker">MN · PPTANSAIGON</span>' +
            '<h1 id="mn-shell-title">' + esc(isStaff ? 'Cổng vận hành & Bán hàng nội bộ' : t('storeTitle')) + '</h1>' +
            '<p id="mn-shell-desc">' + esc(isStaff
              ? 'Bán hàng POS, quản trị đơn hàng, kho vận, công nợ, hóa đơn VAT và danh mục sản phẩm'
              : t('storeDesc')) + '</p>' +
          '</div>' +
          '<span id="mn-api-status" class="mn-status" role="status">' + esc(isStaff ? 'Đang kiểm tra kết nối…' : t('checkingConn')) + '</span>' +
        '</header>' +
        '<div id="mn-toast" class="mn-toast" role="alert" hidden></div>' +
        '<main id="mn-view"></main>' +
        '<footer class="mn-foot">' + esc(isStaff ? 'MN_PPTANSAIGON · Backend 2' : 'Lotus Glass · Thủy tinh Pha lê Việt Tiệp chính hãng') + '</footer>' +
      '</section>' +
      '<div id="mn-modal-backdrop" class="mn-modal-backdrop" hidden>' +
        '<div class="mn-modal-card" role="dialog" aria-modal="true" aria-labelledby="mn-modal-title">' +
          '<div class="mn-modal-head">' +
            '<h3 id="mn-modal-title"></h3>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="modal-close">✕ Đóng (Esc)</button>' +
          '</div>' +
          '<div id="mn-modal-body" class="mn-modal-body"></div>' +
        '</div>' +
      '</div>' +
      '<div id="mn-print-area" hidden></div>';

    host().addEventListener('click', onClick);
    host().addEventListener('submit', onSubmit);
    host().addEventListener('input', onInput);
    host().addEventListener('change', onChange);
    host().addEventListener('pointerenter', onTabIntent, true);
    host().addEventListener('focusin', onTabIntent, true);
    host().addEventListener('dragover', e => {
      const dz = e.target && e.target.closest && e.target.closest('#mn-media-dropzone, [data-debt-paste-zone="1"], [data-debt-scan-zone="1"]');
      if (dz) { e.preventDefault(); dz.classList.add('is-dragover'); }
    });
    host().addEventListener('dragleave', e => {
      const dz = e.target && e.target.closest && e.target.closest('#mn-media-dropzone, [data-debt-paste-zone="1"], [data-debt-scan-zone="1"]');
      if (dz) dz.classList.remove('is-dragover');
    });
    host().addEventListener('drop', e => {
      const sdz = e.target && e.target.closest && e.target.closest('[data-debt-scan-zone="1"]');
      if (sdz) {
        e.preventDefault();
        sdz.classList.remove('is-dragover');
        const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter(f => String(f.type || '').startsWith('image/'));
        if (!files.length) { note('Chỉ hỗ trợ kéo thả tệp ảnh.', true); return; }
        scanDebtImageFiles(files);
        return;
      }
      const ddz = e.target && e.target.closest && e.target.closest('[data-debt-paste-zone="1"]');
      if (ddz) {
        e.preventDefault();
        ddz.classList.remove('is-dragover');
        const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter(f => String(f.type || '').startsWith('image/'));
        if (!files.length) { note('Chỉ hỗ trợ kéo thả tệp ảnh.', true); return; }
        uploadDebtProofFiles(files, ddz.dataset.subkey || ('debt-' + localIsoDate()), '#mn-debt-modal-photo-strip', '#mn-debt-modal-upload-status');
        return;
      }
      const dz = e.target && e.target.closest && e.target.closest('#mn-media-dropzone');
      if (!dz) return;
      e.preventDefault();
      dz.classList.remove('is-dragover');
      const inp = $('#mn-media-file-input');
      if (inp && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        const scope = ($('#mn-media-upload-scope') && $('#mn-media-upload-scope').value) || 'products';
        const prodId = ($('#mn-media-upload-prod') && $('#mn-media-upload-prod').value) || '';
        const files = Array.from(e.dataTransfer.files).filter(f => String(f.type || '').startsWith('image/'));
        if (!files.length) { note('Chỉ hỗ trợ kéo thả tệp ảnh.', true); return; }
        (async () => {
          for (const f of files) {
            await uploadDriveMediaAsset(f, { scope, bindEntityType: prodId ? 'PRODUCT' : '', bindEntityId: prodId, bindRole: 'MAIN' });
          }
          note('Đã tải & nén WebP ' + files.length + ' ảnh lên Drive.');
          await loadStaff('catalog-admin');
        })().catch(err => note((err && err.message) || 'Lỗi kéo thả ảnh Drive', true));
      }
    });
    document.addEventListener('error', e => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG') return;
      const fb = img.dataset && img.dataset.fallbackSrc;
      if (fb && img.dataset.fallbackTried !== '1') {
        img.dataset.fallbackTried = '1';
        img.src = fb;
      }
    }, true);
    document.addEventListener('paste', e => {
      const bd = $('#mn-modal-backdrop');
      if (!bd || bd.hidden) return;
      const sz = bd.querySelector('[data-debt-scan-zone="1"]');
      const pz = bd.querySelector('[data-debt-paste-zone="1"]');
      if (!sz && !pz) return;
      const items = (e.clipboardData && e.clipboardData.items) || [];
      const files = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith('image/')) {
          const f = items[i].getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length) {
        e.preventDefault();
        if (sz) scanDebtImageFiles(files);
        else uploadDebtProofFiles(files, pz.dataset.subkey || ('debt-' + localIsoDate()), '#mn-debt-modal-photo-strip', '#mn-debt-modal-upload-status');
      }
    });
    document.addEventListener('keydown', onKeyDown);
  }

  function syncPortalShellMeta() {
    const isStaff = state.view === 'staff';
    const sh = $('.mn-shell', host() || document);
    if (sh) {
      sh.classList.toggle('mn-shell-staff', isStaff);
      sh.classList.toggle('is-compact', isStaff && loadStaffDensity() === 'compact');
    }
    const titleEl = $('#mn-shell-title');
    const descEl = $('#mn-shell-desc');
    if (titleEl) titleEl.textContent = isStaff ? 'Cổng vận hành & Bán hàng nội bộ' : t('storeTitle');
    if (descEl) {
      descEl.textContent = isStaff
        ? 'Bán hàng POS, quản trị đơn hàng, kho vận, công nợ, hóa đơn VAT và danh mục sản phẩm'
        : t('storeDesc');
    }
    if (hostPortalAttr() !== 'staff') {
      const focusStaff = urlWantsStaffPortal() && isStaff;
      if (document.documentElement) document.documentElement.classList.toggle('mn-portal-staff-focus', focusStaff);
      let dynRobots = document.querySelector('meta[data-mn-dyn-robots="1"]');
      if (isStaff) {
        if (!dynRobots && document.head) {
          dynRobots = document.createElement('meta');
          dynRobots.name = 'robots';
          dynRobots.content = 'noindex, nofollow';
          dynRobots.setAttribute('data-mn-dyn-robots', '1');
          document.head.appendChild(dynRobots);
        }
      } else if (dynRobots) {
        dynRobots.remove();
      }
    }
  }

  function buildGuestCartHtml() {
    const rows = state.cart;
    let estSum = 0, totalGrams = 0, totalCartons = 0;
    rows.forEach(x => {
      const prod = state.products.find(pr => pr.productId === x.productId) || {};
      const uOpt = (Array.isArray(prod.unitOptions) && prod.unitOptions.find(o => String(o.unitId) === String(x.unitId))) || null;
      const qty = Number(x.quantity || 0);
      const uPrice = uOpt && uOpt.unitPrice != null ? Number(uOpt.unitPrice) : (x.refPrice != null ? Number(x.refPrice) : (prod.refPrice != null ? Number(prod.refPrice) : null));
      const pFactor = Number((uOpt && uOpt.pieceFactor) || x.pieceFactor || 1);
      if (uPrice != null) estSum += Math.round(uPrice * qty);
      totalGrams += Number(prod.weightGram || 0) * qty * pFactor;
      if (prod.cartonQuantity && Number(prod.cartonQuantity) > 0) totalCartons += (qty * pFactor) / Number(prod.cartonQuantity);
    });
    const shipGoal = 500000;
    const shipPct = Math.min(100, Math.round((estSum / shipGoal) * 100));
    return (rows.length
      ? '<div class="mn-address" style="background:#f0fdfa;border-color:#ccfbf1;margin-bottom:10px;">' +
          '<strong>' + (estSum >= shipGoal ? '✓ Đạt ngưỡng ưu đãi vận chuyển (≥ 500.000đ)' : '🚚 Thêm ' + money(Math.max(0, shipGoal - estSum)) + ' để chạm mốc ưu đãi vận chuyển 500.000đ') + '</strong>' +
          '<div style="height:6px;background:#cbd5e1;border-radius:999px;overflow:hidden;margin-top:6px;"><div style="height:100%;width:' + shipPct + '%;background:#0f766e;"></div></div>' +
          (totalGrams > 0 || totalCartons > 0 ? '<p class="mn-muted" style="margin:6px 0 0;font-size:12.5px;">Quy đổi đóng gói: ' + (totalCartons > 0 ? (Math.round(totalCartons * 100) / 100) + ' thùng · ' : '') + (totalGrams > 0 ? '~' + (Math.round(totalGrams / 100) / 10) + ' kg' : '') + '</p>' : '') +
        '</div>' +
        '<div class="mn-table-wrap mn-cart-responsive-table"><table><thead><tr><th>Sản phẩm</th><th>SKU · ĐVT · Quy cách</th><th>SL</th><th>Đơn giá / Tạm tính</th><th></th></tr></thead><tbody>' +
        rows.map((x, i) => {
          const prod = state.products.find(pr => pr.productId === x.productId) || {};
          const unitOpts = Array.isArray(prod.unitOptions) ? prod.unitOptions : [];
          const uOpt = unitOpts.find(o => String(o.unitId) === String(x.unitId)) || null;
          const uPrice = uOpt && uOpt.unitPrice != null ? Number(uOpt.unitPrice) : (x.refPrice != null ? Number(x.refPrice) : (prod.refPrice != null ? Number(prod.refPrice) : null));
          const uLabel = (uOpt && uOpt.unitName) || x.unitName || prod.unitName || '';
          const cQty = prod.cartonQuantity || x.cartonQuantity;
          const unitSelHtml = unitOpts.length > 1
            ? '<select class="mn-cust-cart-unit" data-index="' + i + '" style="margin-top:4px;font-size:12px;padding:3px 6px;border-radius:6px;border:1px solid var(--mn-line);">' +
                unitOpts.map(uo => '<option value="' + esc(uo.unitId) + '"' + (String(uo.unitId) === String(x.unitId || prod.unitId) ? ' selected' : '') + '>' + esc(uo.label) + (uo.unitPrice != null ? ' · ' + money(uo.unitPrice) : '') + '</option>').join('') +
              '</select>'
            : (uLabel ? '<br><small class="mn-muted">ĐVT: ' + esc(uLabel) + '</small>' : '');
          return '<tr><td><strong>' + esc(x.productName) + '</strong></td>' +
            '<td>' + esc(x.sku || prod.sku || '') + ((prod.packaging && prod.packaging.formula) ? '<br><small class="mn-muted">' + esc(prod.packaging.formula) + '</small>' : (cQty ? '<br><small class="mn-muted">' + Number(cQty) + '/thùng</small>' : '')) + unitSelHtml + '</td>' +
            '<td><div class="mn-qty-stepper">' +
              '<button type="button" class="mn-qty-btn" data-action="cart-dec" data-index="' + i + '" aria-label="Giảm số lượng">−</button>' +
              '<input class="mn-cart-qty" type="number" inputmode="numeric" min="1" max="999" value="' + Number(x.quantity) + '" data-index="' + i + '">' +
              '<button type="button" class="mn-qty-btn" data-action="cart-inc" data-index="' + i + '" aria-label="Tăng số lượng">+</button>' +
              (cQty && Number(cQty) > 1 && (!uOpt || uOpt.canonicalCode === 'CAI') ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cart-add-carton" data-index="' + i + '" data-cq="' + Number(cQty) + '" title="Cộng 1 thùng">+' + Number(cQty) + '</button>' : '') +
            '</div></td>' +
            '<td>' + (uPrice != null ? money(uPrice) + '<br><strong>' + money(Math.round(uPrice * Number(x.quantity || 1))) + '</strong>' : '<small class="mn-muted">Báo giá máy chủ</small>') + '</td>' +
            '<td><button type="button" class="mn-link" data-action="remove-cart" data-index="' + i + '">Xóa</button></td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="mn-address"><p class="mn-muted" style="margin:0 0 8px;">Giỏ hàng hiện đang trống. Hãy chọn sản phẩm bên trên hoặc dán nhanh mã SKU bên dưới để đặt ngay không cần đăng nhập.</p>' +
        '<a class="mn-btn mn-primary mn-btn-sm" href="#section-catalogue">📂 Chọn sản phẩm từ Catalogue</a></div>') +
      '<details class="mn-register-box mn-mt-sm"><summary>⚡ Nhập nhanh nhiều mã SKU (dán từ Excel: Mã_SKU [Tab] Số_lượng)</summary>' +
        '<textarea id="mn-cust-bulk-sku" rows="3" placeholder="VTC223-1\t10\nVTC109-5T\t6"></textarea>' +
        '<div class="mn-row-actions mn-mt-sm"><button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="cust-bulk-sku-add">+ Thêm hàng loạt vào giỏ</button></div>' +
      '</details>';
  }

  function renderGuestQuoteHtml(q) {
    if (!q) return '';
    return '<div class="mn-address mn-mt-sm" style="border-color:#0f766e;background:#f8fafc;">' +
      '<h4 style="margin:0 0 8px;">📋 Báo giá chính thức từ máy chủ (Khách lẻ Website)</h4>' +
      '<div class="mn-table-wrap"><table><thead><tr><th>Sản phẩm</th><th>SL · ĐVT</th><th>Đơn giá</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>' +
      (q.lines || []).map(x =>
        '<tr><td><strong>' + esc(x.productName) + '</strong><br><small class="mn-muted">' + esc(x.sku) + '</small></td>' +
        '<td>' + Number(x.quantity) + ' ' + esc(x.unitCode || '') + '</td>' +
        '<td>' + money(x.unitPrice) + (x.priceListCode ? '<br><small class="mn-muted">' + esc(x.priceListCode) + '</small>' : '') + '</td>' +
        '<td>' + money(x.taxAmount) + ' (' + Number(x.taxRate || 0) + '%)</td>' +
        '<td><strong>' + money(x.lineTotal) + '</strong></td></tr>'
      ).join('') +
      '</tbody></table></div>' +
      '<p class="mn-mt-sm" style="margin-bottom:4px;">Tạm tính: <strong>' + money(q.subtotal || 0) + '</strong> · VAT: <strong>' + money(q.taxTotal || 0) + '</strong> · Phí giao: <strong>' + money(q.deliveryFee || 0) + '</strong>' +
        (q.deliveryZone ? ' <span class="mn-pill">' + esc(q.deliveryZone) + '</span>' : '') + '</p>' +
      (q.deliveryRulePending || q.taxRulePending ? '<p class="mn-muted" style="font-size:12.5px;margin:0 0 6px;">ℹ️ ' + esc([q.taxRulePending ? 'Thuế VAT sẽ được nhân viên xác nhận nếu xuất HĐĐT' : '', q.deliveryRulePending ? 'Phí giao chính xác sẽ được cửa hàng báo lại theo tọa độ GPS' : ''].filter(Boolean).join(' · ')) + '</p>' : '') +
      '<h3 style="margin:0;color:#0f766e;">Tổng thanh toán: ' + money(q.grandTotal || 0) + '</h3>' +
    '</div>';
  }

  function renderGuestCheckoutView() {
    const draft = loadGuestDraft();
    const rec = state.guestLastReceipt;
    const recent = loadGuestRecentOrders();
    const delType = String(draft.delivery_type || 'STANDARD').toUpperCase();
    const isCounter = delType === 'COUNTER_PICKUP';
    const hasCoords = draft.latitude !== '' && draft.latitude != null && draft.longitude !== '' && draft.longitude != null;
    const delTypes = [
      { deliveryType: 'STANDARD', label: 'Giao hàng tận nơi tiêu chuẩn' },
      { deliveryType: 'EXPRESS', label: 'Giao nhanh nội thành' },
      { deliveryType: 'COUNTER_PICKUP', label: 'Nhận trực tiếp tại kho (0đ phí giao)' }
    ];
    const receiptHtml = rec
      ? '<div id="mn-guest-receipt-box" class="mn-guest-receipt mn-mb">' +
          '<div class="mn-panel-title"><h3 style="margin:0;color:#065f46;">✅ Đặt hàng thành công! Mã đơn: ' + esc(rec.orderCode) + '</h3>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="guest-copy-receipt">📋 Copy gửi Zalo</button>' +
          '</div>' +
          '<p style="margin:0;">Người nhận: <strong>' + esc((rec.recipientSummary && rec.recipientSummary.recipientName) || '') + '</strong> · SĐT: <strong>' + esc((rec.recipientSummary && rec.recipientSummary.recipientPhone) || '') + '</strong></p>' +
          (rec.recipientSummary && rec.recipientSummary.addressLine
            ? '<p style="margin:0;">Giao tới: ' + esc([rec.recipientSummary.addressLine, rec.recipientSummary.ward, rec.recipientSummary.district, rec.recipientSummary.province].filter(Boolean).join(', ')) +
              (rec.recipientSummary.latitude !== '' && rec.recipientSummary.latitude != null
                ? ' · <a href="https://maps.google.com/?q=' + encodeURIComponent(rec.recipientSummary.latitude + ',' + rec.recipientSummary.longitude) + '" target="_blank" rel="noopener noreferrer">📍 GPS</a>' : '') + '</p>'
            : '') +
          '<p style="margin:0;">Số dòng hàng: <strong>' + Number(rec.itemCount || 0) + '</strong> · Tổng thanh toán: <strong style="font-size:16px;color:#0f766e;">' + money(rec.grandTotal || 0) + '</strong> · Trạng thái: ' + statusBadge(rec.fulfillmentStatus || 'DRAFT') + '</p>' +
        '</div>'
      : '';

    const formHtml = state.cart.length
      ? '<form id="mn-guest-checkout-form" class="mn-form-grid mn-mt" data-form="guest-checkout">' +
          '<h3 class="mn-span-2" style="margin:4px 0 0;">🚚 Thông tin nhận hàng bắt buộc (Không cần đăng nhập)</h3>' +
          '<input type="hidden" name="gps_accuracy_m" value="' + esc(draft.gps_accuracy_m || '') + '">' +
          '<input type="hidden" name="geocode_provider" value="' + esc(draft.geocode_provider || '') + '">' +
          '<label>Họ tên người nhận <span class="mn-req-star">*</span><input name="recipient_name" minlength="2" maxlength="120" required value="' + esc(draft.recipient_name || '') + '" placeholder="Nguyễn Văn A / Cô Tư…"></label>' +
          '<label>Số điện thoại nhận hàng <span class="mn-req-star">*</span><input name="recipient_phone" inputmode="tel" required value="' + esc(draft.recipient_phone || '') + '" placeholder="09xx xxx xxx"></label>' +
          '<label>Email xác nhận (tùy chọn)<input name="email" type="email" value="' + esc(draft.email || '') + '" placeholder="name@example.com"></label>' +
          '<label>Hình thức giao nhận <span class="mn-req-star">*</span><select name="delivery_type" required>' +
            delTypes.map(dt => '<option value="' + esc(dt.deliveryType) + '"' + (dt.deliveryType === delType ? ' selected' : '') + '>' + esc(dt.label) + '</option>').join('') +
          '</select></label>' +
          '<div class="mn-guest-delivery-fields mn-span-2 mn-form-grid"' + (isCounter ? ' hidden' : '') + '>' +
            '<div class="mn-gps-card">' +
              '<div class="mn-gps-card-head">' +
                '<strong>📍 Định vị GPS &amp; Tự động điền địa chỉ giao hàng</strong>' +
                '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="gps-fill-form">📍 Lấy vị trí GPS &amp; Tự điền địa chỉ</button>' +
              '</div>' +
              '<div class="mn-gps-status' + (state.guestGpsIsError ? ' is-error' : (hasCoords ? ' is-ok' : '')) + '">' +
                (state.guestGpsStatus || (hasCoords
                  ? ('✓ Đã lưu tọa độ GPS: <strong>' + esc(draft.latitude + ', ' + draft.longitude) + '</strong>' + (draft._gpsMapsUrl ? ' · <a href="' + esc(draft._gpsMapsUrl) + '" target="_blank" rel="noopener noreferrer">Xem bản đồ</a>' : ''))
                  : 'Bấm <strong>Lấy vị trí GPS &amp; Tự điền địa chỉ</strong> để xin tọa độ hiện tại và tự động đề xuất Tỉnh/Quận/Phường/Số nhà.')) +
              '</div>' +
            '</div>' +
            '<label>Tỉnh / Thành phố <span class="mn-req-star">*</span><input name="province" minlength="2"' + (isCounter ? '' : ' required') + ' value="' + esc(draft.province || '') + '" placeholder="VD: TP. Hồ Chí Minh"></label>' +
            '<label>Quận / Huyện <span class="mn-req-star">*</span><input name="district" minlength="2"' + (isCounter ? '' : ' required') + ' value="' + esc(draft.district || '') + '" placeholder="VD: Quận 6"></label>' +
            '<label>Phường / Xã <span class="mn-req-star">*</span><input name="ward" minlength="2"' + (isCounter ? '' : ' required') + ' value="' + esc(draft.ward || '') + '" placeholder="VD: Phường 1"></label>' +
            '<label>Địa chỉ chi tiết (Số nhà, tên đường) <span class="mn-req-star">*</span><input name="address_line" minlength="5"' + (isCounter ? '' : ' required') + ' value="' + esc(draft.address_line || '') + '" placeholder="VD: 136 Bãi Sậy (kiểm tra đúng số nhà sau khi GPS điền)"></label>' +
            '<label>Vĩ độ GPS (Latitude)<input name="latitude" type="number" step="any" value="' + esc(draft.latitude || '') + '" placeholder="Tự điền từ GPS"></label>' +
            '<label>Kinh độ GPS (Longitude)<input name="longitude" type="number" step="any" value="' + esc(draft.longitude || '') + '" placeholder="Tự điền từ GPS"></label>' +
            '<div class="mn-gps-manual-fallback mn-span-2"' + (hasCoords || isCounter ? ' hidden' : '') + ' style="padding:8px 10px;border-radius:8px;background:#fff7ed;border:1px solid #fed7aa;">' +
              '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;">' +
                '<input type="checkbox" name="manual_address_confirmed" value="1"' + (draft.manual_address_confirmed ? ' checked' : '') + '> ' +
                'Thiết bị chưa lấy được GPS — tôi xác nhận đã kiểm tra và nhập đầy đủ chính xác địa chỉ giao hàng <span class="mn-req-star">*</span>' +
              '</label>' +
            '</div>' +
            '<label>Khung giờ nhận hàng<input name="delivery_time_note" value="' + esc(draft.delivery_time_note || '') + '" placeholder="VD: 8h30–11h30 hoặc Giờ hành chính"></label>' +
            '<label>Chỉ dẫn giao / Hẻm / Điểm đỗ xe<input name="access_instructions" value="' + esc(draft.access_instructions || '') + '" placeholder="VD: Hẻm xe ba gác, cổng xanh…"></label>' +
            '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="truck_access" value="1"' + (draft.truck_access ? ' checked' : '') + '> Xe tải nhỏ tiếp cận được</label>' +
            '<label>Lưu ý hàng dễ vỡ<input name="fragile_handling_note" value="' + esc(draft.fragile_handling_note || '') + '" placeholder="VD: Đóng thùng xốp chống sốc"></label>' +
          '</div>' +
          '<label>Thời gian giao mong muốn<input type="datetime-local" name="requested_delivery_at" value="' + esc(draft.requested_delivery_at || '') + '"></label>' +
          '<label>Ghi chú đơn hàng<input name="customer_note" value="' + esc(draft.customer_note || '') + '" placeholder="Ghi chú xuất VAT hoặc dặn giao hàng…"></label>' +
          '<div id="mn-guest-quote-box" class="mn-span-2">' + renderGuestQuoteHtml(state.guestQuote) + '</div>' +
          '<div class="mn-actions-row mn-span-2">' +
            '<button class="mn-btn mn-outline" type="submit">🔍 Kiểm tra báo giá &amp; Phí giao</button>' +
            '<button class="mn-btn mn-primary" type="button" data-action="guest-place-order">✅ Xác nhận Đặt Hàng Ngay (Không cần đăng nhập)</button>' +
          '</div>' +
        '</form>'
      : '';

    const recentHtml = recent.length
      ? '<div class="mn-address mn-mt"><h4>📜 Đơn đặt gần đây trên thiết bị này (' + recent.length + ')</h4>' +
          recent.slice(0, 5).map(r =>
            '<p style="margin:4px 0;font-size:13px;"><strong>' + esc(r.orderCode) + '</strong> · ' + money(r.grandTotal) + ' · ' + esc((r.recipientSummary && r.recipientSummary.recipientName) || '') + ' · <small class="mn-muted">' + esc(shortDate(r.createdAt)) + '</small></p>'
          ).join('') +
        '</div>'
      : '';

    return receiptHtml + buildGuestCartHtml() + formHtml + recentHtml;
  }

  function renderAuth(isStaff) {
    const allowSwitch = hostPortalAttr() !== 'staff';
    if (!isStaff) {
      const showGuest = state.guestPanelMode === 'checkout' ||
        (state.guestPanelMode === 'auto' && (state.cart.length > 0 || !!state.guestLastReceipt));
      const switcher =
        '<div class="mn-auth-mode-switch" role="tablist" aria-label="Chọn hình thức mua hàng">' +
          '<button type="button" class="mn-auth-mode-btn' + (showGuest ? ' active' : '') + '" data-action="guest-panel-mode" data-mode="checkout">🛍️ Đặt hàng không cần đăng nhập <span class="mn-pill">' + cartCount() + '</span></button>' +
          '<button type="button" class="mn-auth-mode-btn' + (!showGuest ? ' active' : '') + '" data-action="guest-panel-mode" data-mode="auth">🔐 Đăng nhập / Thành viên</button>' +
          (allowSwitch && urlWantsStaffPortal() ? '<button type="button" class="mn-auth-mode-btn" data-action="switch-portal-mode" data-mode="staff">' + esc(t('portalTabStaff')) + '</button>' : '') +
        '</div>';
      if (showGuest) {
        return (
          '<section class="mn-panel">' +
            switcher +
            '<span class="mn-kicker">ĐẶT HÀNG NHANH · KHÔNG CẦN ĐĂNG NHẬP</span>' +
            '<h2>Giỏ hàng &amp; Đặt giao hàng trực tiếp</h2>' +
            renderGuestCheckoutView() +
            (allowSwitch && urlWantsStaffPortal() ? '<p class="mn-mt"><button type="button" class="mn-link" data-action="switch-portal-mode" data-mode="staff">' + esc(t('portalTabStaff')) + ' →</button></p>' : '') +
          '</section>'
        );
      }
      return (
        '<div class="mn-auth-grid">' +
          '<section class="mn-panel">' +
            switcher +
            '<span class="mn-kicker">' + esc(t('customerAccess')) + '</span>' +
            '<h2>' + esc(t('customerTitle')) + '</h2>' +
            '<form data-form="customer-login">' +
              '<label>' + esc(t('phone')) + '<input name="phone" inputmode="tel" required autocomplete="username" placeholder="09xx xxx xxx"></label>' +
              '<label>' + esc(t('password')) + '<input name="password" type="password" required autocomplete="current-password"></label>' +
              '<button class="mn-btn mn-primary" type="submit">' + esc(t('loginBtn')) + '</button>' +
            '</form>' +
            '<details class="mn-register-box"><summary>' + esc(t('registerSummary')) + '</summary>' +
              '<form data-form="register">' +
                '<label>' + esc(t('fullName')) + '<input name="fullName" minlength="2" maxlength="120" required></label>' +
                '<label>' + esc(t('phone')) + '<input name="phone" inputmode="tel" required></label>' +
                '<label>' + esc(t('emailOpt')) + '<input name="email" type="email"></label>' +
                '<label>' + esc(t('pwdMin')) + '<input name="password" type="password" minlength="8" maxlength="128" required autocomplete="new-password"></label>' +
                '<button class="mn-btn mn-primary" type="submit">' + esc(t('createAccount')) + '</button>' +
              '</form></details>' +
          '</section>' +
          '<aside class="mn-panel mn-aside">' +
            '<h3>🛍️ Mua nhanh không cần tài khoản</h3>' +
            '<p>Bạn có thể chọn sản phẩm, lấy tọa độ GPS để tự động điền địa chỉ giao hàng và gửi đơn ngay lập tức mà không cần đăng ký mật khẩu.</p>' +
            '<button type="button" class="mn-btn mn-outline" data-action="guest-panel-mode" data-mode="checkout">Mở giỏ hàng &amp; Đặt ngay →</button>' +
            '<h3 class="mn-mt">' + esc(t('asideTitle')) + '</h3>' +
            '<p>' + esc(t('asideDesc')) + '</p>' +
            (allowSwitch && urlWantsStaffPortal()
              ? '<p class="mn-mt"><button type="button" class="mn-link" data-action="switch-portal-mode" data-mode="staff">' + esc(t('portalTabStaff')) + ' →</button></p>'
              : '') +
          '</aside>' +
        '</div>'
      );
    }

    const switcherHtml = (allowSwitch && (isStaff || urlWantsStaffPortal()))
      ? '<div class="mn-auth-mode-switch" role="tablist" aria-label="Chọn cổng đăng nhập">' +
          '<button type="button" class="mn-auth-mode-btn' + (!isStaff ? ' active' : '') + '" data-action="switch-portal-mode" data-mode="customer">' + esc(t('portalTabCustomer')) + '</button>' +
          '<button type="button" class="mn-auth-mode-btn' + (isStaff ? ' active' : '') + '" data-action="switch-portal-mode" data-mode="staff">' + esc(t('portalTabStaff')) + '</button>' +
        '</div>'
      : '';
    return (
      '<div class="mn-auth-grid">' +
        '<section class="mn-panel">' +
          switcherHtml +
          '<span class="mn-kicker">STAFF ACCESS</span>' +
          '<h2>Đăng nhập nhân viên / Quản trị</h2>' +
          '<form data-form="staff-login">' +
            '<label>Số điện thoại<input name="phone" inputmode="tel" required autocomplete="username" placeholder="09xx xxx xxx"></label>' +
            '<label>Mật khẩu<input name="password" type="password" required autocomplete="current-password"></label>' +
            '<button class="mn-btn mn-primary" type="submit">Đăng nhập</button>' +
          '</form>' +
          '<p class="mn-muted mn-mt">Tài khoản nhân viên / Admin (VD: 0981500400) được phân quyền RBAC trên Backend 2.</p>' +
        '</section>' +
        '<aside class="mn-panel mn-aside">' +
          '<h3>Quyền và bảo mật</h3>' +
          '<p>Mọi nghiệp vụ đều được kiểm tra phiên đăng nhập, phân quyền RBAC và phạm vi dữ liệu ngay tại Backend 2.</p>' +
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
        '<div class="mn-sync-bar">' +
          '<span id="mn-sync-pill" class="mn-sync-pill" hidden></span>' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="force-refresh-tab" title="Tải dữ liệu mới nhất từ máy chủ">↻ Làm mới</button>' +
          '<button type="button" class="mn-btn mn-outline" data-action="logout-customer">' + esc(t('logout')) + '</button>' +
        '</div>' +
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
    if (isAdmin || isSales || isWh || isAcc) nav += '<button type="button" data-staff="overview">' + mnIcon('chart') + 'Tổng quan</button>';
    if (isAdmin || isSales) nav += '<button type="button" data-staff="create-order">' + mnIcon('zap') + 'Bán hàng POS</button>';
    if (isAdmin || isSales || isWh) nav += '<button type="button" data-staff="orders">' + mnIcon('orders') + 'Đơn hàng</button>';
    if (isAdmin || isWh || isSales) nav += '<button type="button" data-staff="inventory">' + mnIcon('box') + 'Kho &amp; Tồn</button>';
    if (isAdmin || isWh || isDriver) nav += '<button type="button" data-staff="shipments">' + mnIcon('truck') + 'Giao vận</button>';
    if (isAdmin || isAcc || isSales || isWh) nav += '<button type="button" data-staff="debt-handover">' + mnIcon('clipboard') + 'Công nợ &amp; Bàn giao <span id="mn-nav-debt-badge" class="mn-pill" hidden></span></button>';
    if (isAdmin || isAcc) nav += '<button type="button" data-staff="finance">' + mnIcon('wallet') + 'Kế toán &amp; VAT</button>';
    if (isAdmin || isSales || isWh || isDriver || isAcc) nav += '<button type="button" data-staff="operations">' + mnIcon('calendar') + 'Vận hành &amp; KPI</button>';
    if (isAdmin) {
      nav += '<button type="button" data-staff="catalog-admin">' + mnIcon('tag') + 'Danh mục, Giá &amp; KM</button>';
      nav += '<button type="button" data-staff="users">' + mnIcon('users') + 'Hệ thống &amp; CRM</button>';
    }
    const isCompact = loadStaffDensity() === 'compact';

    return (
      '<section class="mn-welcome">' +
        '<div>' +
          '<span class="mn-kicker">STAFF WORKSPACE</span>' +
          '<h2>' + esc(u.fullName || 'Nhân viên') + '</h2>' +
          '<p>' + esc(u.phone || '') + ' · ' + esc(roleText) + '</p>' +
        '</div>' +
        '<div class="mn-sync-bar">' +
          '<span id="mn-sync-pill" class="mn-sync-pill" hidden></span>' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="toggle-staff-density" aria-pressed="' + (isCompact ? 'true' : 'false') + '" title="Chuyển mật độ bảng Thoáng (44px) / Gọn (34px)">' + mnIcon('density') + (isCompact ? 'Bảng: Gọn' : 'Bảng: Thoáng') + '</button>' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="force-refresh-tab" title="Đồng bộ dữ liệu mới nhất">↻ Làm mới</button>' +
          '<button type="button" class="mn-btn mn-outline" data-action="logout-staff">Đăng xuất</button>' +
        '</div>' +
      '</section>' +
      '<nav class="mn-subtabs" aria-label="Menu nội bộ">' + nav + '</nav>' +
      '<section id="mn-staff-panel" class="mn-panel">Đang tải…</section>'
    );
  }

  function render() {
    const viewEl = $('#mn-view');
    if (!viewEl) return;
    syncPortalShellMeta();
    if (state.view === 'staff') {
      viewEl.innerHTML = state.staff ? renderStaffHome() : renderAuth(true);
      if (state.staff) loadStaff(state.activeStaffTab || defaultStaffTab());
    } else {
      viewEl.innerHTML = state.customer ? renderCustomerHome() : renderAuth(false);
      if (state.customer) {
        loadCustomer(state.activeCustomerTab || 'catalog');
      } else {
        const gf = $('#mn-guest-checkout-form');
        if (gf) {
          ensureGuestPublicCatalogLoaded();
          if (state.cart.length && !state.guestAutoGpsDone) {
            state.guestAutoGpsDone = true;
            const d = loadGuestDraft();
            const isCounter = String(d.delivery_type || 'STANDARD').toUpperCase() === 'COUNTER_PICKUP';
            if (!isCounter && (d.latitude == null || d.latitude === '') && navigator.geolocation) {
              setTimeout(() => {
                const liveForm = $('#mn-guest-checkout-form');
                if (liveForm) captureGpsIntoForm(liveForm, { silentPermissionDenied: true, preserveManualLine: true });
              }, 80);
            }
          }
        }
      }
    }
  }

  // ==================== CUSTOMER PORTAL ====================

  async function loadCustomer(tab, opts = {}) {
    if (!opts || !opts.preserveModal) closeModal();
    const seq = ++state.customerLoadSeq;
    const force = !!(opts && opts.forceRefresh);
    const keepCache = !!(opts && opts.keepCache);
    const silentUpdate = !!(opts && opts.silentUpdate);
    state.activeCustomerTab = tab;
    const p = $('#mn-customer-panel');
    if (!p) return;
    document.querySelectorAll('[data-customer]').forEach(x => x.classList.toggle('active', x.dataset.customer === tab));

    const tabKeyMap = {
      catalog: 'custCatalogCache',
      promotions: 'custPromosCache',
      orders: 'custOrdersCache',
      points: 'custPointsCache',
      addresses: 'custAddressesCache',
      checkout: 'custAddressesCache'
    };
    const cacheKey = tabKeyMap[tab] || '';
    const hasWarmCache = !force && (!cacheKey || Boolean(state.cacheAt[cacheKey]));
    const domSnap = (keepCache || silentUpdate) ? capturePanelScroll(p) : null;

    if (!hasWarmCache && !keepCache && !silentUpdate) {
      if (tab === 'catalog') {
        p.innerHTML = '<div class="mn-skeleton-grid"><div class="mn-skeleton"></div><div class="mn-skeleton"></div><div class="mn-skeleton"></div><div class="mn-skeleton"></div></div>';
      } else {
        p.innerHTML = '<div class="mn-loading">Đang tải dữ liệu…</div>';
      }
    }

    const fetchForCustTab = async isForce => {
      if (tab === 'catalog') {
        return coalescedFetch('custCatalogCache', isForce, async () => {
          const [r, sf] = await Promise.all([
            mnBackend2Request('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } }),
            (typeof mnBackend2PublicStorefront === 'function' ? mnBackend2PublicStorefront().catch(() => null) : Promise.resolve(null))
          ]);
          state.products = r.items || [];
          if (r && r.customerUnitPreference) state.custUnitPref = r.customerUnitPreference;
          if (sf && Array.isArray(sf.categories)) state.custPublicCatsCache = sf.categories;
          return r;
        });
      }
      if (tab === 'promotions') {
        return coalescedFetch('custPromosCache', isForce, () => mnBackend2Request('mnPromotionListCustomerCampaigns', { filters: { limit: 50, offset: 0 } }));
      }
      if (tab === 'orders') {
        return coalescedFetch('custOrdersCache', isForce, () => listMyOrders({ limit: 50, offset: 0 }));
      }
      if (tab === 'points') {
        return coalescedFetch('custPointsCache', isForce, () => mnBackend2Request('mnFinanceGetLoyaltyBalance', {}));
      }
      if (tab === 'addresses' || tab === 'checkout') {
        return coalescedFetch('custAddressesCache', isForce, () => listCustomerAddresses());
      }
      if (tab === 'profile' && (!state.custUnitPref || isForce)) {
        mnBackend2Request('mnCatalogGetCustomerUnitPreference', { input: {} })
          .then(up => { state.custUnitPref = up; const box = $('#mn-cust-profile-unit-box'); if (box) box.innerHTML = custUnitPrefCardHtml(up); })
          .catch(() => {});
      }
      return null;
    };

    try {
      const r = await fetchForCustTab(force);
      if (seq !== state.customerLoadSeq) return;
      if (tab === 'catalog') {
        state.products = (r && r.items) || state.products || [];
        if (r && r.customerUnitPreference) state.custUnitPref = r.customerUnitPreference;
        state.catalogVisible = 24;
        const dbCats = Array.isArray(state.custPublicCatsCache) && state.custPublicCatsCache.length
          ? state.custPublicCatsCache
          : Array.from(state.products.reduce((map, x) => {
              if (x.categoryId && !map.has(x.categoryId)) {
                map.set(x.categoryId, { categoryId: x.categoryId, categoryName: x.categoryName || x.categoryCode || x.categoryId, description: x.categoryDescription || '', imageUrl: '' });
              }
              return map;
            }, new Map()).values());
        const activeCatObj = state.custCatFilterId ? dbCats.find(c => String(c.categoryId) === String(state.custCatFilterId)) : null;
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
        const up = state.custUnitPref;
        const unitPrefBar =
          '<div class="mn-unit-pref-bar">' +
            '<span class="mn-muted" style="font-size:12.5px;">⭐ ĐVT hiển thị giá: ' +
              (up ? ('<strong>' + esc(up.effectiveUnitLabel || up.effectiveUnitCode) + '</strong> (' +
                (up.source === 'MANUAL' ? 'Đã ghim thủ công' : (up.source === 'HISTORY_AUTO' ? ('Tự động từ ' + up.totalOrders + ' đơn · ' + up.detectedSharePercent + '%') : 'Gợi ý theo nhóm khách')) +
              ')') : 'Mặc định theo sản phẩm') +
            '</span>' +
            '<div class="mn-chip-bar" style="margin:0;">' +
              [{ code: '', mode: 'AUTO', lbl: '🤖 Tự động' }, { code: 'CAI', mode: 'MANUAL', lbl: 'Cái' }, { code: 'HOP', mode: 'MANUAL', lbl: 'Hộp' }, { code: 'LO', mode: 'MANUAL', lbl: 'Lố (12)' }, { code: 'THUNG', mode: 'MANUAL', lbl: 'Thùng' }].map(b => {
                const isAct = up && (b.mode === 'AUTO' ? up.mode === 'AUTO' : (up.mode === 'MANUAL' && up.effectiveUnitCode === b.code));
                return '<button type="button" class="mn-chip-sm' + (isAct ? ' active' : '') + '" data-action="cust-set-unit-pref" data-mode="' + b.mode + '" data-code="' + b.code + '">' + esc(b.lbl) + '</button>';
              }).join('') +
            '</div>' +
          '</div>';
        p.innerHTML =
          '<div class="mn-panel-title"><div><h3>' + esc(t('catalogHeading')) + '</h3><p>' + Number((r && r.total) || state.products.length || 0) + ' ' + esc(t('catalogSub')) + '</p></div>' +
          '<div class="mn-search-wrap">' +
            '<input id="mn-search" class="mn-search" type="search" value="' + esc(state.catalogQuery || '') + '" placeholder="' + esc(t('searchPh')) + '">' +
            '<button type="button" class="mn-btn mn-outline mn-voice-btn" data-action="voice-search" title="' + esc(t('voiceTitle')) + '">' + esc(t('voiceBtn')) + '</button>' +
          '</div></div>' +
          (dbCats.length
            ? '<div class="mn-quick-chips" role="group" aria-label="Danh mục Admin">' +
                '<button type="button" class="mn-chip-btn' + (!state.custCatFilterId ? ' active' : '') + '" data-action="cust-filter-cat" data-id="">' + esc(t('quickAll')) + '</button>' +
                dbCats.map(c =>
                  '<button type="button" class="mn-chip-btn' + (String(state.custCatFilterId) === String(c.categoryId) ? ' active' : '') + '" data-action="cust-filter-cat" data-id="' + esc(c.categoryId) + '" title="' + esc(c.description || c.categoryName) + '">' + esc(c.categoryName) + (c.productCount != null ? ' (' + c.productCount + ')' : '') + '</button>'
                ).join('') +
              '</div>'
            : '<div class="mn-quick-chips" role="group" aria-label="Lọc nhanh loại thủy tinh">' +
                quickCats.map((item, idx) =>
                  '<button type="button" class="mn-chip-btn' + ((state.catalogQuery || '') === item.q && (idx === 0 || item.q) ? ' active' : '') + '" data-action="quick-cat" data-query="' + esc(item.q) + '">' + esc(item.label) + '</button>'
                ).join('') +
              '</div>') +
          (activeCatObj && activeCatObj.description
            ? '<div class="mn-cat-desc-banner">' +
                (activeCatObj.imageUrl ? '<img src="' + esc(fastImageUrl(activeCatObj.imageUrl, 120) || safeImageUrl(activeCatObj.imageUrl)) + '" alt="' + esc(activeCatObj.categoryName) + '">' : '') +
                '<div><strong>' + esc(activeCatObj.categoryName) + '</strong><p style="margin:2px 0 0;font-size:13px;">' + esc(activeCatObj.description) + '</p></div>' +
              '</div>'
            : '') +
          unitPrefBar +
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
        const a = (r && r.items) || [];
        p.innerHTML = '<h3>' + esc(t('promoHeading')) + ' (' + a.length + ')</h3>' + (a.length
          ? '<div class="mn-promo-grid">' + a.map(x =>
              '<article class="mn-address"><span class="mn-pill">' + esc(x.campaignCode || t('promoActive')) + ' · ' + esc(x.campaignType || '') + '</span><h4>' + esc(x.campaignName) + '</h4>' +
              '<p>' + esc(x.description || '') + '</p><small>' + esc(shortDate(x.startsAt)) + ' – ' + esc(shortDate(x.endsAt)) + '</small></article>'
            ).join('') + '</div>'
          : '<p class="mn-empty">' + esc(t('promoEmpty')) + '</p>');
      } else if (tab === 'cart') {
        const rows = state.cart;
        if (!state.products.length) await coalescedFetch('custCatalogCache', false, () => mnBackend2Request('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } })).then(cr => { state.products = (cr && cr.items) || []; }).catch(() => {});
        let estSum = 0, totalGrams = 0, totalCartons = 0;
        const tierTips = [];
        rows.forEach(x => {
          const prod = state.products.find(pr => pr.productId === x.productId) || {};
          const uOpt = (Array.isArray(prod.unitOptions) && prod.unitOptions.find(o => String(o.unitId) === String(x.unitId))) || null;
          const qty = Number(x.quantity || 0);
          const uPrice = uOpt && uOpt.unitPrice != null ? Number(uOpt.unitPrice) : (x.refPrice != null ? Number(x.refPrice) : (prod.refPrice != null ? Number(prod.refPrice) : null));
          const pFactor = Number((uOpt && uOpt.pieceFactor) || x.pieceFactor || 1);
          if (uPrice != null) estSum += Math.round(uPrice * qty);
          totalGrams += Number(prod.weightGram || 0) * qty * pFactor;
          if (prod.cartonQuantity && Number(prod.cartonQuantity) > 0) totalCartons += (qty * pFactor) / Number(prod.cartonQuantity);
          if (Array.isArray(prod.priceTiers) && prod.priceTiers.length > 1) {
            const nextTier = prod.priceTiers.find(tr => Number(tr.minQuantity) > qty);
            if (nextTier) {
              tierTips.push('Mua thêm ' + (Number(nextTier.minQuantity) - qty) + ' [' + (prod.sku || x.sku) + '] để được giá ' + money(nextTier.unitPrice));
            }
          }
        });
        let wishIds = [];
        try { wishIds = JSON.parse(localStorage.getItem('mn_wishlist_v1') || '[]'); } catch (_) { wishIds = []; }
        const wishProds = Array.isArray(wishIds) ? wishIds.map(id => state.products.find(pr => String(pr.productId) === String(id))).filter(Boolean) : [];
        const shipGoal = 500000;
        const shipPct = Math.min(100, Math.round((estSum / shipGoal) * 100));
        p.innerHTML = '<h3>' + esc(t('cartHeading')) + ' (' + cartCount() + ')</h3>' +
          (rows.length
            ? '<div class="mn-address" style="background:#f0fdfa;border-color:#ccfbf1;margin-bottom:10px;">' +
                '<strong>' + (estSum >= shipGoal ? '✓ Đạt ngưỡng ưu đãi vận chuyển (≥ 500.000đ)' : '🚚 Thêm ' + money(Math.max(0, shipGoal - estSum)) + ' để chạm mốc ưu đãi vận chuyển 500.000đ') + '</strong>' +
                '<div style="height:6px;background:#cbd5e1;border-radius:999px;overflow:hidden;margin-top:6px;"><div style="height:100%;width:' + shipPct + '%;background:#0f766e;"></div></div>' +
                (totalGrams > 0 || totalCartons > 0 ? '<p class="mn-muted" style="margin:6px 0 0;font-size:12.5px;">Quy đổi đóng gói: ' + (totalCartons > 0 ? (Math.round(totalCartons * 100) / 100) + ' thùng · ' : '') + (totalGrams > 0 ? '~' + (Math.round(totalGrams / 100) / 10) + ' kg' : '') + '</p>' : '') +
                (tierTips.length ? '<p style="margin:6px 0 0;font-size:12.5px;color:#0f766e;">💡 Gợi ý giá sỉ: ' + esc(tierTips.slice(0, 2).join(' · ')) + '</p>' : '') +
              '</div>' +
              '<div class="mn-table-wrap mn-cart-responsive-table"><table><thead><tr><th>' + esc(t('colProduct')) + '</th><th>SKU · ĐVT · Quy cách</th><th>' + esc(t('colQty')) + '</th><th>Đơn giá / Tạm tính</th><th></th></tr></thead><tbody>' +
              rows.map((x, i) => {
                const prod = state.products.find(pr => pr.productId === x.productId) || {};
                const unitOpts = Array.isArray(prod.unitOptions) ? prod.unitOptions : [];
                const uOpt = unitOpts.find(o => String(o.unitId) === String(x.unitId)) || null;
                const uPrice = uOpt && uOpt.unitPrice != null ? Number(uOpt.unitPrice) : (x.refPrice != null ? Number(x.refPrice) : (prod.refPrice != null ? Number(prod.refPrice) : null));
                const uLabel = (uOpt && uOpt.unitName) || x.unitName || prod.unitName || '';
                const cQty = prod.cartonQuantity || x.cartonQuantity;
                const unitSelHtml = unitOpts.length > 1
                  ? '<select class="mn-cust-cart-unit" data-index="' + i + '" style="margin-top:4px;font-size:12px;padding:3px 6px;border-radius:6px;border:1px solid var(--mn-line);">' +
                      unitOpts.map(uo => '<option value="' + esc(uo.unitId) + '"' + (String(uo.unitId) === String(x.unitId || prod.unitId) ? ' selected' : '') + '>' + esc(uo.label) + (uo.unitPrice != null ? ' · ' + money(uo.unitPrice) : '') + '</option>').join('') +
                    '</select>'
                  : (uLabel ? '<br><small class="mn-muted">ĐVT: ' + esc(uLabel) + '</small>' : '');
                return '<tr><td><strong>' + esc(x.productName) + '</strong>' +
                  (prod.volumeMl ? '<br><small class="mn-muted">' + prod.volumeMl + ' ml' + (prod.material ? ' · ' + esc(prod.material) : '') + '</small>' : '') + '</td>' +
                  '<td>' + esc(x.sku || prod.sku || '') + ((prod.packaging && prod.packaging.formula) ? '<br><small class="mn-muted">' + esc(prod.packaging.formula) + '</small>' : (cQty ? '<br><small class="mn-muted">' + Number(cQty) + '/thùng</small>' : '')) + unitSelHtml + '</td>' +
                  '<td><div class="mn-qty-stepper">' +
                    '<button type="button" class="mn-qty-btn" data-action="cart-dec" data-index="' + i + '" aria-label="Giảm số lượng">−</button>' +
                    '<input class="mn-cart-qty" type="number" inputmode="numeric" min="1" max="999" value="' + Number(x.quantity) + '" data-index="' + i + '">' +
                    '<button type="button" class="mn-qty-btn" data-action="cart-inc" data-index="' + i + '" aria-label="Tăng số lượng">+</button>' +
                    (cQty && Number(cQty) > 1 && (!uOpt || uOpt.canonicalCode === 'CAI') ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cart-add-carton" data-index="' + i + '" data-cq="' + Number(cQty) + '" title="Cộng 1 thùng">+' + Number(cQty) + '</button>' : '') +
                  '</div></td>' +
                  '<td>' + (uPrice != null ? money(uPrice) + (uLabel ? ' <small class="mn-muted">/' + esc(uLabel) + '</small>' : '') + '<br><strong>' + money(Math.round(uPrice * Number(x.quantity || 1))) + '</strong>' : '<small class="mn-muted">Báo giá khi đặt</small>') + '</td>' +
                  '<td><button type="button" class="mn-link" data-action="remove-cart" data-index="' + i + '">' + esc(t('remove')) + '</button></td></tr>';
              }).join('') + '</tbody></table></div>' +
              (estSum > 0 ? '<p class="mn-mt-sm"><strong>Tạm tính tham khảo: ' + money(estSum) + '</strong></p>' : '') +
              '<p class="mn-muted mn-mt-sm">' + esc(t('cartHint')) + '</p>' +
              '<div class="mn-actions-row mn-mt-sm">' +
                '<button type="button" class="mn-btn mn-primary" data-action="checkout-start">' + esc(t('checkoutStart')) + '</button>' +
                '<button type="button" class="mn-btn mn-outline" data-action="cust-copy-cart">📋 Copy đơn hàng</button>' +
              '</div>'
            : '<p class="mn-empty">' + esc(t('cartEmpty')) + '</p>') +
          '<details class="mn-register-box mn-mt"><summary>⚡ Nhập nhanh nhiều mã SKU (dán từ Excel: Mã_SKU [Tab] Số_lượng)</summary>' +
            '<textarea id="mn-cust-bulk-sku" rows="4" placeholder="VTC223-1\t10\nVTC805\t6"></textarea>' +
            '<div class="mn-row-actions mn-mt-sm"><button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="cust-bulk-sku-add">+ Thêm hàng loạt vào giỏ</button></div>' +
          '</details>' +
          (wishProds.length
            ? '<div class="mn-address mn-mt"><div class="mn-panel-title"><h4>❤️ Danh sách quan tâm / Đặt định kỳ (' + wishProds.length + ')</h4><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cust-add-all-wish">+ Thêm tất cả vào giỏ</button></div>' +
                '<div class="mn-chip-bar">' + wishProds.map(wp => '<button type="button" class="mn-chip-sm" data-action="cust-quick-add-id" data-id="' + esc(wp.productId) + '">+ ' + esc(wp.sku) + ' · ' + esc(wp.productName.slice(0, 28)) + '</button>').join('') + '</div></div>'
            : '');
      } else if (tab === 'checkout') {
        const addresses = (r && r.items) || [];
        const selected = addresses.find(x => x.is_default) || addresses[0] || null;
        let types = [];
        if (selected) {
          const opts = await mnBackend2Request('mnCatalogListCustomerDeliveryOptions', { input: { address_id: selected.address_id } }).catch(() => ({ items: [] }));
          types = (opts.items || []).concat([{ deliveryType: 'COUNTER_PICKUP' }]);
        } else {
          types = [{ deliveryType: 'COUNTER_PICKUP' }];
        }
        p.innerHTML =
          '<h3>Thông tin giao nhận hàng</h3>' +
          '<form class="mn-form-grid" data-form="checkout-quote">' +
            '<label>Địa chỉ nhận hàng<select name="address_id">' +
              addresses.map(x => '<option value="' + esc(x.address_id) + '"' + (selected && x.address_id === selected.address_id ? ' selected' : '') + '>' +
                esc(x.recipient_name + ' · ' + [x.address_line, x.district, x.province].filter(Boolean).join(', ')) + '</option>').join('') +
              '<option value=""' + (!selected ? ' selected' : '') + '>-- Nhận trực tiếp tại kho Lotus Glass (0đ) --</option>' +
            '</select></label>' +
            '<label>Hình thức giao hàng<select name="delivery_type" required>' +
              types.filter((v, i, arr) => arr.findIndex(z => z.deliveryType === v.deliveryType) === i).map(x => '<option value="' + esc(x.deliveryType) + '">' + esc(x.deliveryType === 'COUNTER_PICKUP' ? 'COUNTER_PICKUP (Nhận tại kho / 0đ)' : x.deliveryType) + '</option>').join('') +
            '</select></label>' +
            '<label>Thời gian mong muốn<input type="datetime-local" name="requested_delivery_at"></label>' +
            '<label class="mn-span-2">Ghi chú đơn hàng<textarea name="customer_note" rows="2"></textarea></label>' +
            '<button class="mn-btn mn-primary" type="submit"' + (!types.length ? ' disabled' : '') + '>Tính báo giá từ máy chủ</button>' +
          '</form>' +
          (!addresses.length
            ? '<details class="mn-register-box mn-mt"><summary>+ Hoặc thêm địa chỉ giao hàng tận nơi</summary>' +
                '<form class="mn-form-grid mn-mt-sm" data-form="address" data-checkout-after="1">' +
                  '<div class="mn-gps-card">' +
                    '<div class="mn-gps-card-head"><strong>📍 Tọa độ GPS &amp; Đề xuất địa chỉ tự động</strong>' +
                      '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="gps-fill-form">📍 Lấy vị trí GPS &amp; Tự điền</button>' +
                    '</div>' +
                    '<div class="mn-gps-status"></div>' +
                  '</div>' +
                  '<input type="hidden" name="gps_accuracy_m">' +
                  '<input type="hidden" name="geocode_provider">' +
                  '<label>Người nhận <span class="mn-req-star">*</span><input name="recipient_name" required></label>' +
                  '<label>Điện thoại <span class="mn-req-star">*</span><input name="recipient_phone" inputmode="tel" required></label>' +
                  '<label>Tỉnh / Thành phố <span class="mn-req-star">*</span><input name="province" required></label>' +
                  '<label>Quận / Huyện <span class="mn-req-star">*</span><input name="district" required></label>' +
                  '<label>Phường / Xã <span class="mn-req-star">*</span><input name="ward" required></label>' +
                  '<label>Địa chỉ chi tiết <span class="mn-req-star">*</span><input name="address_line" minlength="5" required></label>' +
                  '<label>Vĩ độ GPS<input name="latitude" type="number" step="any"></label>' +
                  '<label>Kinh độ GPS<input name="longitude" type="number" step="any"></label>' +
                  '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu địa chỉ &amp; Tiếp tục</button>' +
                '</form></details>'
            : '');
      } else if (tab === 'orders') {
        const a = (r && r.items) || [];
        p.innerHTML = '<h3>' + esc(t('ordersHeading')) + ' (' + Number(r.total || 0) + ')</h3>' + (a.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>' + esc(t('colOrderCode')) + '</th><th>' + esc(t('colOrderDate')) + ' · Nguồn</th><th>' + esc(t('colStatus')) + '</th><th>' + esc(t('colPayment')) + '</th><th>' + esc(t('colTotal')) + '</th><th>Thao tác</th></tr></thead><tbody>' +
            a.map(x =>
              '<tr><td><button type="button" class="mn-link" data-action="customer-order-detail" data-id="' + esc(x.sales_order_id) + '">' + esc(x.order_code) + '</button></td>' +
              '<td>' + esc(shortDate(x.order_date)) + (x.order_source ? '<br><small class="mn-muted">' + esc(x.order_source) + '</small>' : '') + (x.requested_delivery_at ? '<br><small>Hẹn: ' + esc(shortDate(x.requested_delivery_at)) + '</small>' : '') + '</td>' +
              '<td>' + statusBadge(x.fulfillment_status) + ' ' + statusBadge(x.delivery_status) + (x.cancel_reason ? '<br><small style="color:#b91c1c;">Hủy: ' + esc(x.cancel_reason) + '</small>' : '') + '</td>' +
              '<td>' + statusBadge(x.payment_status) + (Number(x.paid_amount_cache || 0) > 0 ? '<br><small>Đã trả: ' + money(x.paid_amount_cache) + '</small>' : '') + '</td>' +
              '<td><strong>' + money(x.grand_total) + '</strong></td>' +
              '<td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cust-reorder" data-id="' + esc(x.sales_order_id) + '">🔁 Mua lại</button></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">' + esc(t('ordersEmpty')) + '</p>');
      } else if (tab === 'points') {
        const u = (state.customer && state.customer.user) || {};
        const txs = (r && r.transactions) || [];
        const rewards = (r && r.rewards) || [];
        const redemptions = (r && r.redemptions) || [];
        const bal = Number((r && r.balance) || 0);
        p.innerHTML =
          '<h3>Điểm tích lũy &amp; Hạng thành viên</h3>' +
          '<div class="mn-address">' +
            '<div class="mn-meta-row">' +
              '<span class="mn-kicker">SỐ DƯ HIỆN TẠI</span>' +
              (u.tierCode ? '<span class="mn-badge-tier">Hạng: ' + esc(u.tierCode) + '</span>' : '') +
              (u.customerType ? '<span class="mn-sku-pill">' + esc(u.customerType) + '</span>' : '') +
            '</div>' +
            '<h2 class="mn-kpi-num">' + bal.toLocaleString('vi-VN') + ' điểm</h2>' +
            '<p class="mn-muted">Doanh số xét hạng tích lũy: <strong>' + money(u.totalEligiblePurchase || 0) + '</strong>' + (u.tierApprovedAt ? ' · Duyệt hạng: ' + esc(shortDate(u.tierApprovedAt)) : '') + '</p>' +
          '</div>' +
          '<h4 class="mn-mt">Danh mục quà tặng hiện có (' + rewards.length + ')</h4>' +
          (rewards.length
            ? '<div class="mn-address-list">' + rewards.map(rw =>
                '<article class="mn-address"><strong>' + esc(rw.rewardName) + ' (' + esc(rw.rewardCode) + ')</strong>' +
                '<p>Yêu cầu: <strong>' + Number(rw.pointsRequired || 0).toLocaleString('vi-VN') + ' điểm</strong> · Giá trị: ' + money(rw.rewardValue || 0) + ' · Loại: ' + esc(rw.rewardType) + (rw.stockQuantity != null ? ' · Tồn quà: ' + Number(rw.stockQuantity) : '') + '</p>' +
                (rw.validFrom || rw.validTo ? '<p class="mn-muted" style="font-size:12px;">Hiệu lực: ' + esc(shortDate(rw.validFrom)) + (rw.validTo ? ' → ' + esc(shortDate(rw.validTo)) : ' → Vô hạn') + '</p>' : '') +
                '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="cust-redeem-reward" data-id="' + esc(rw.rewardId) + '"' + (bal < Number(rw.pointsRequired || 0) || rw.stockQuantity !== null ? ' disabled title="' + (rw.stockQuantity !== null ? 'Quà tồn kho cần liên hệ NV đổi' : 'Chưa đủ điểm') + '"' : '') + '>Đổi quà ngay</button>' +
                '</article>'
              ).join('') + '</div>'
            : '<p class="mn-muted">Hiện chưa có quà tặng đang mở đổi.</p>') +
          '<h4 class="mn-mt">Lịch sử đổi quà (' + redemptions.length + ')</h4>' +
          (redemptions.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã đổi</th><th>Quà tặng</th><th>Điểm dùng · Giá trị</th><th>Ngày đổi · Ghi chú</th><th>Trạng thái</th></tr></thead><tbody>' +
              redemptions.map(rd =>
                '<tr><td><strong>' + esc(rd.redemptionCode) + '</strong></td><td>' + esc(rd.rewardName) + (rd.rewardCode ? ' <small>(' + esc(rd.rewardCode) + ')</small>' : '') + '</td><td>' + Number(rd.pointsUsed || 0) + ' đ<br><small>' + money(rd.rewardValue || 0) + '</small></td><td>' + esc(shortDate(rd.redeemedAt)) + (rd.notes ? '<br><small>' + esc(rd.notes) + '</small>' : '') + '</td><td>' + statusBadge(rd.status) + '</td></tr>'
              ).join('') + '</tbody></table></div>'
            : '<p class="mn-muted">Chưa có giao dịch đổi quà nào.</p>') +
          '<h4 class="mn-mt">Lịch sử điểm tích lũy (' + txs.length + ')</h4>' +
          (txs.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Thay đổi</th><th>Số dư sau</th><th>GT đơn · Tham chiếu</th><th>Lý do</th></tr></thead><tbody>' +
              txs.map(tx =>
                '<tr><td>' + esc(shortDate(tx.transactionAt)) + '</td><td>' + statusBadge(tx.transactionType) + '</td><td><strong>' + (tx.pointsChange > 0 ? '+' : '') + Number(tx.pointsChange) + '</strong></td><td>' + Number(tx.pointsAfter) + '</td><td>' + (tx.eligibleAmount !== '' && tx.eligibleAmount != null ? money(tx.eligibleAmount) : '—') + (tx.referenceId ? '<br><small>' + esc(tx.referenceId) + '</small>' : '') + '</td><td>' + esc(tx.reason || '—') + '</td></tr>'
              ).join('') + '</tbody></table></div>'
            : '<p class="mn-muted">Chưa có biến động điểm nào.</p>');
      } else if (tab === 'addresses') {
        const a = (r && r.items) || [];
        state.customerAddressesCache = a;
        p.innerHTML =
          '<h3>Địa chỉ giao hàng (' + a.length + ')</h3>' +
          '<div class="mn-address-list">' + a.map(x => {
            const notes = [
              x.truck_access === true ? 'Xe tải tiếp cận được' : '',
              x.delivery_time_note ? 'Giờ giao: ' + x.delivery_time_note : '',
              x.parking_notes ? 'Đỗ xe: ' + x.parking_notes : '',
              x.fragile_handling_note ? 'Hàng dễ vỡ: ' + x.fragile_handling_note : '',
              x.access_instructions ? 'Chỉ dẫn: ' + x.access_instructions : ''
            ].filter(Boolean);
            const hasCoords = x.latitude !== '' && x.latitude != null && x.longitude !== '' && x.longitude != null;
            const coordMap = hasCoords ? 'https://maps.google.com/?q=' + encodeURIComponent(x.latitude + ',' + x.longitude) : '';
            return '<article class="mn-address"><strong>' + esc(x.recipient_name) + ' · ' + esc(x.recipient_phone) + '</strong>' +
              '<p>' + esc([x.address_line, x.ward, x.district, x.province].filter(Boolean).join(', ')) + '</p>' +
              (hasCoords ? '<p style="font-size:12px;">📍 GPS: ' + esc(x.latitude + ', ' + x.longitude) + ' · <a href="' + coordMap + '" target="_blank" rel="noopener noreferrer">Bản đồ</a></p>' : '') +
              (notes.length ? '<p class="mn-muted" style="font-size:12.5px;">' + esc(notes.join(' · ')) + '</p>' : '') +
              '<div class="mn-row-actions">' +
                (x.is_default ? '<span class="mn-pill">Mặc định</span>' : '<button type="button" class="mn-link" data-action="default-address" data-id="' + esc(x.address_id) + '">Đặt mặc định</button>') +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cust-edit-addr-modal" data-id="' + esc(x.address_id) + '">Sửa</button>' +
              '</div></article>';
          }).join('') + '</div>' +
          '<form class="mn-form-grid" data-form="address">' +
            '<div class="mn-gps-card">' +
              '<div class="mn-gps-card-head"><strong>📍 Định vị GPS &amp; Tự động đề xuất địa chỉ</strong>' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="gps-fill-form">📍 Lấy vị trí GPS &amp; Tự điền</button>' +
              '</div>' +
              '<div class="mn-gps-status"></div>' +
            '</div>' +
            '<label>Người nhận<input name="recipient_name" required></label>' +
            '<label>Điện thoại<input name="recipient_phone" inputmode="tel" required></label>' +
            '<label>Tỉnh / Thành phố<input name="province" required></label>' +
            '<label>Quận / Huyện<input name="district"></label>' +
            '<label>Phường / Xã<input name="ward"></label>' +
            '<label>Địa chỉ chi tiết<input name="address_line" required></label>' +
            '<label>Vĩ độ GPS (Latitude, tùy chọn)<input name="latitude" type="number" step="any"></label>' +
            '<label>Kinh độ GPS (Longitude, tùy chọn)<input name="longitude" type="number" step="any"></label>' +
            '<label class="mn-span-2">Ghi chú giao hàng<input name="access_instructions"></label>' +
            '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="truck_access" value="1"> Xe tải nhỏ tiếp cận được</label>' +
            '<label>Khung giờ nhận hàng<input name="delivery_time_note" placeholder="VD: 8h30–11h30"></label>' +
            '<label>Điểm đỗ xe<input name="parking_notes"></label>' +
            '<label>Lưu ý hàng dễ vỡ<input name="fragile_handling_note"></label>' +
            '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu địa chỉ</button>' +
          '</form>';
      } else if (tab === 'profile') {
        const u = (state.customer && state.customer.user) || {};
        p.innerHTML =
          '<h3>Thông tin tài khoản &amp; Hồ sơ khách hàng</h3>' +
          '<div class="mn-address">' +
            '<div class="mn-meta-row">' +
              '<span>SĐT đăng nhập: <strong>' + esc(u.phone || '') + '</strong></span>' +
              (u.customerCode ? '<span>Mã KH: <strong>' + esc(u.customerCode) + '</strong></span>' : '') +
              (u.customerType ? '<span class="mn-sku-pill">' + esc(u.customerType) + '</span>' : '') +
              (u.tierCode ? '<span class="mn-badge-tier">Hạng: ' + esc(u.tierCode) + '</span>' : '') +
            '</div>' +
            '<div class="mn-meta-row">' +
              (u.companyName ? '<span>Đơn vị: <strong>' + esc(u.companyName) + '</strong></span>' : '') +
              (u.taxCode ? '<span>MST: <strong>' + esc(u.taxCode) + '</strong></span>' : '') +
              (u.totalEligiblePurchase != null ? '<span>Doanh số xét hạng: <strong>' + money(u.totalEligiblePurchase) + '</strong></span>' : '') +
            '</div>' +
            '<div class="mn-meta-row">' +
              (u.phoneVerifiedAt ? '<span>✓ Xác thực SĐT: ' + esc(shortDate(u.phoneVerifiedAt)) + '</span>' : '') +
              (u.emailVerifiedAt ? '<span>✓ Xác thực Email: ' + esc(shortDate(u.emailVerifiedAt)) + '</span>' : '') +
              (u.lastLoginAt ? '<span>Đăng nhập gần nhất: ' + esc(shortDate(u.lastLoginAt)) + '</span>' : '') +
              (u.createdAt ? '<span>Ngày tham gia: ' + esc(shortDate(u.createdAt)) + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<form class="mn-form-grid mn-mt-sm" data-form="customer-profile">' +
            '<label>Họ tên<input name="full_name" value="' + esc(u.fullName || '') + '" minlength="2" maxlength="120" required></label>' +
            '<label>Email (không bắt buộc)<input name="email" type="email" value="' + esc(u.email || '') + '"></label>' +
            '<button class="mn-btn mn-primary" type="submit">Cập nhật hồ sơ</button>' +
          '</form>' +
          '<div class="mn-address mn-mt" id="mn-cust-profile-unit-box">' + custUnitPrefCardHtml(state.custUnitPref) + '</div>' +
          '<details class="mn-register-box mn-mt"><summary>🔐 Đổi mật khẩu tài khoản</summary>' +
            '<form class="mn-form-grid mn-mt-sm" data-form="auth-change-password">' +
              '<label>Mật khẩu hiện tại<input name="current_password" type="password" required></label>' +
              '<label>Mật khẩu mới (≥ 8 ký tự)<input name="new_password" type="password" minlength="8" maxlength="128" required></label>' +
              '<button class="mn-btn mn-primary" type="submit">Đổi mật khẩu</button>' +
            '</form>' +
          '</details>' +
          '<div class="mn-address mn-mt" id="mn-cust-notif-box">' +
            '<div class="mn-panel-title"><h4>🔔 Thông báo của tôi</h4><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cust-load-notifs">Tải thông báo</button></div>' +
            '<div id="mn-cust-notif-list"><small class="mn-muted">Bấm "Tải thông báo" để xem các ưu đãi &amp; cập nhật mới nhất.</small></div>' +
          '</div>';
      }
      if (domSnap) restorePanelScroll(p, domSnap);
      if (cacheKey && hasWarmCache && !cacheFresh(cacheKey) && !opts.silentRevalidate) {
        setSyncPill('↻ Đồng bộ nền…', true);
        fetchForCustTab(true).then(() => {
          setSyncPill('✓ Đã đồng bộ', false);
          if (seq === state.customerLoadSeq && state.activeCustomerTab === tab && !userBusyTyping()) {
            loadCustomer(tab, { silentUpdate: true, silentRevalidate: true, keepCache: true, preserveModal: true });
          }
        }).catch(() => setSyncPill('', false));
      } else {
        setSyncPill('', false);
      }
      scheduleCustomerPrefetch();
    } catch (err) {
      setSyncPill('', false);
      if (seq === state.customerLoadSeq && !handleUnauthorized(err)) p.innerHTML = '<div class="mn-error">' + esc(err.message) + '</div>';
    }
  }

  function custUnitPrefCardHtml(up) {
    if (!up) return '<p class="mn-muted" style="margin:0;">Đang tải sở thích ĐVT từ lịch sử đơn hàng…</p>';
    const hist = Array.isArray(up.breakdown) && up.breakdown.length
      ? up.breakdown.map(b => esc(b.unitName) + ': <strong>' + b.sharePercent + '%</strong> (' + b.orderCount + ' đơn)').join(' · ')
      : 'Chưa có lịch sử đặt đơn — gợi ý theo nhóm khách (' + esc(up.customerType || 'RETAIL') + ')';
    return '<div class="mn-panel-title"><h4>📦 Đơn vị hiển thị giá ưa thích</h4><span class="mn-pill">' + esc(up.effectiveUnitLabel || up.effectiveUnitCode) + '</span></div>' +
      '<p class="mn-muted" style="font-size:12.5px;margin:4px 0 8px;">Phân tích lịch sử: ' + hist + '</p>' +
      '<form class="mn-form-grid" data-form="cust-save-unit-pref">' +
        '<label>Chế độ hiển thị<select name="mode"><option value="AUTO"' + (up.mode === 'AUTO' ? ' selected' : '') + '>🤖 Tự động học từ lịch sử đơn</option><option value="MANUAL"' + (up.mode === 'MANUAL' ? ' selected' : '') + '>📌 Ghim cố định 1 ĐVT</option></select></label>' +
        '<label>ĐVT ưu tiên (khi ghim)<select name="preferred_unit_code">' +
          [{ c: 'CAI', n: 'Cái / Ly (Lẻ)' }, { c: 'HOP', n: 'Hộp' }, { c: 'LO', n: 'Lố (12 Cái)' }, { c: 'THUNG', n: 'Thùng Carton' }].map(u => '<option value="' + u.c + '"' + (up.effectiveUnitCode === u.c ? ' selected' : '') + '>' + u.n + '</option>').join('') +
        '</select></label>' +
        '<button class="mn-btn mn-primary mn-btn-sm mn-span-2" type="submit">Lưu tùy chọn ĐVT</button>' +
      '</form>';
  }

  async function mnLoadCustomerOrderDetail(orderId) {
    const r = await mnBackend2Request('mnOrderGetDetail', { orderId });
    const o = r.order || {}, items = r.items || [], events = r.events || [], shipments = r.shipments || [], vat = r.vatRequest || null;
    let rec = {};
    try { rec = JSON.parse(o.recipient_snapshot_json || '{}'); } catch (_) {}
    const u = (state.customer && state.customer.user) || {};
    const labels = {
      CREATED: 'Đơn hàng được tạo',
      CONFIRMED: 'Cửa hàng xác nhận',
      CANCELLED: 'Đơn hàng đã hủy',
      ALLOCATED: 'Đã phân bổ hàng',
      SHIPPED: 'Đã xuất kho giao vận',
      DELIVERED: 'Đã giao hàng',
      DELIVERY_STATUS_CHANGED: 'Cập nhật trạng thái giao vận'
    };
    let feeSnap = {};
    try { if (o.delivery_fee_snapshot_json) feeSnap = JSON.parse(o.delivery_fee_snapshot_json); } catch (_) {}
    window.__mnLastCustOrder = { order: o, items, recipient: rec };
    const p = $('#mn-customer-panel');
    p.innerHTML =
      '<div class="mn-row-actions"><button type="button" class="mn-link" data-customer="orders">← Quay lại đơn hàng</button>' +
      '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="cust-reorder" data-id="' + esc(orderId) + '">🔁 Mua lại đơn này</button>' +
      '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="copy-cust-order" data-code="' + esc(o.order_code || '') + '">📋 Copy đơn hàng</button></div>' +
      '<h3>Đơn hàng ' + esc(o.order_code || '') + '</h3>' +
      '<div class="mn-address">' +
        '<p>Ngày đặt: ' + esc(shortDate(o.order_date)) + (o.order_source ? ' · Nguồn: ' + esc(o.order_source) : '') +
        (o.requested_delivery_at ? ' · Hẹn giao: ' + esc(shortDate(o.requested_delivery_at)) : '') +
        (o.confirmed_at ? ' · Xác nhận: ' + esc(shortDate(o.confirmed_at)) : '') + '</p>' +
        '<p>Trạng thái: ' + statusBadge(o.fulfillment_status) + ' ' + statusBadge(o.delivery_status) + ' · Thanh toán: ' + statusBadge(o.payment_status) + '</p>' +
        (o.cancelled_at || o.cancel_reason ? '<p style="color:#b91c1c;"><strong>Hủy đơn' + (o.cancelled_at ? ' (' + esc(shortDate(o.cancelled_at)) + ')' : '') + ':</strong> ' + esc(o.cancel_reason || '—') + '</p>' : '') +
        '<p>Tạm tính: ' + money(o.subtotal) + (Number(o.discount_amount || 0) > 0 ? ' · Chiết khấu: -' + money(o.discount_amount) : '') + ' · VAT: ' + money(o.tax_amount) + ' · Phí giao: ' + money(o.delivery_fee) + (feeSnap.ruleName ? ' <small>(' + esc(feeSnap.ruleName) + ')</small>' : '') + '</p>' +
        '<p><strong>Tổng cộng: ' + money(o.grand_total) + '</strong> (Đã thanh toán: ' + money(o.paid_amount_cache) + ')</p>' +
        (o.customer_note ? '<p class="mn-muted">Ghi chú: ' + esc(o.customer_note) + '</p>' : '') +
      '</div>' +
      '<h4 class="mn-mt">Sản phẩm (' + items.length + ')</h4>' +
      '<div class="mn-table-wrap"><table><thead><tr><th>SKU</th><th>Sản phẩm</th><th>Đặt / XN / Giao / Trả</th><th>Đơn giá · CK</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>' +
      items.map(x => '<tr><td>' + esc(x.sku_snapshot) + '</td><td>' + esc(x.product_name_snapshot) + (x.unit_snapshot ? ' <small>(' + esc(x.unit_snapshot) + ')</small>' : '') + '</td><td>' + Number(x.quantity_ordered) + ' / ' + Number(x.quantity_confirmed || 0) + ' / ' + Number(x.quantity_delivered || 0) + (Number(x.quantity_returned || 0) > 0 ? ' / Trả ' + Number(x.quantity_returned) : '') + '</td><td>' + money(x.unit_price) + (Number(x.discount_amount || 0) > 0 ? '<br><small>-' + money(x.discount_amount) + '</small>' : '') + '</td><td>' + Number(x.tax_rate || 0) + '%</td><td><strong>' + money(x.line_total) + '</strong></td></tr>').join('') +
      '</tbody></table></div>' +
      (shipments.length
        ? '<h4 class="mn-mt">Chuyến giao vận (' + shipments.length + ')</h4><div class="mn-address-list">' +
          shipments.map(s => '<article class="mn-address"><strong>' + esc(s.shipmentCode) + '</strong> ' + statusBadge(s.shipmentStatus) +
            '<p>Dự kiến: ' + esc(shortDate(s.plannedDepartureAt)) + (s.actualDepartureAt ? ' · Xuất kho: ' + esc(shortDate(s.actualDepartureAt)) : '') + '</p></article>').join('') + '</div>'
        : '') +
      '<h4 class="mn-mt">Tiến trình đơn hàng</h4>' +
      (events.length
        ? '<div class="mn-address-list">' + events.map(x => '<article class="mn-address"><strong>' + esc(labels[x.eventType] || x.eventType) + '</strong><p>' + esc(shortDate(x.eventAt)) + '</p></article>').join('') + '</div>'
        : '<p class="mn-muted">Chưa có sự kiện tiến trình.</p>') +
      '<h4 class="mn-mt">Hóa đơn VAT &amp; Hóa đơn điện tử</h4>' +
      (vat && vat.requestStatus !== 'REJECTED' && vat.requestStatus !== 'CANCELLED'
        ? '<div class="mn-address"><strong>' + esc(vat.requestCode) + '</strong> ' + statusBadge(vat.requestStatus) +
            '<p>' + esc(vat.taxName) + ' · MST: ' + esc(vat.taxCode) + '</p>' +
            '<p class="mn-muted">' + esc(vat.taxAddress) + ' · Email: ' + esc(vat.taxEmail) + '</p>' +
            (vat.eInvoice
              ? '<p>HĐĐT: <strong>' + esc(vat.eInvoice.invoiceSeries + ' / #' + vat.eInvoice.invoiceNumber) + '</strong> ' + statusBadge(vat.eInvoice.invoiceStatus) +
                (vat.eInvoice.invoiceUrl ? ' · <a href="' + esc(safeImageUrl(vat.eInvoice.invoiceUrl) || vat.eInvoice.invoiceUrl) + '" target="_blank" rel="noopener noreferrer">Tải hóa đơn điện tử</a>' : '') + '</p>'
              : '<p class="mn-muted">Đang chờ kế toán phát hành hóa đơn điện tử.</p>') +
          '</div>'
        : (String(o.fulfillment_status) !== 'CANCELLED'
          ? (vat && vat.requestStatus === 'REJECTED' ? '<p class="mn-error">Yêu cầu VAT trước đó bị từ chối: ' + esc(vat.rejectionReason) + '</p>' : '') +
            '<details class="mn-register-box" open><summary>Yêu cầu xuất hóa đơn VAT cho đơn này</summary>' +
              '<form class="mn-form-grid" data-form="customer-vat-request">' +
                '<input type="hidden" name="sales_order_id" value="' + esc(orderId) + '">' +
                '<label>Tên công ty / cá nhân xuất HĐ<input name="tax_name" required value="' + esc(u.companyName || rec.customer_name || u.fullName || '') + '"></label>' +
                '<label>Mã số thuế<input name="tax_code" required value="' + esc(u.taxCode || '') + '"></label>' +
                '<label class="mn-span-2">Địa chỉ xuất hóa đơn<input name="tax_address" required value="' + esc([rec.address_line, rec.ward, rec.district, rec.province].filter(Boolean).join(', ')) + '"></label>' +
                '<label class="mn-span-2">Email nhận hóa đơn điện tử<input name="tax_email" type="email" required value="' + esc(u.email || '') + '"></label>' +
                '<button class="mn-btn mn-primary" type="submit">Gửi yêu cầu VAT</button>' +
              '</form>' +
            '</details>'
          : '<p class="mn-muted">Đơn đã hủy; không xuất hóa đơn VAT.</p>'));
  }

  function normalizeVnPhoneClient(raw) {
    let digits = String(raw || '').trim().replace(/[\s().-]+/g, '');
    if (digits.startsWith('+84')) digits = '0' + digits.slice(3);
    else if (digits.startsWith('84') && digits.length >= 10) digits = '0' + digits.slice(2);
    return digits;
  }

  function collectAndValidateGuestForm(form, requireDeliveryVerification) {
    if (!form) throw new Error('Không tìm thấy biểu mẫu đặt hàng.');
    if (!state.cart.length) throw new Error('Giỏ hàng đang trống. Vui lòng thêm sản phẩm trước khi đặt.');
    const raw = Object.fromEntries(new FormData(form).entries());
    saveGuestDraft(Object.assign({}, raw, {
      truck_access: Boolean(form.querySelector('[name="truck_access"]') && form.querySelector('[name="truck_access"]').checked),
      manual_address_confirmed: Boolean(form.querySelector('[name="manual_address_confirmed"]') && form.querySelector('[name="manual_address_confirmed"]').checked)
    }));

    const dType = String(raw.delivery_type || 'STANDARD').trim().toUpperCase();
    const isCounter = dType === 'COUNTER_PICKUP';

    if (typeof form.checkValidity === 'function' && !form.checkValidity()) {
      form.reportValidity();
      throw new Error('Vui lòng điền đầy đủ các trường thông tin giao hàng bắt buộc (*).');
    }

    const rName = String(raw.recipient_name || '').trim();
    if (rName.length < 2) {
      const el = form.querySelector('[name="recipient_name"]');
      if (el) el.focus();
      throw new Error('Vui lòng nhập đầy đủ họ tên người nhận (tối thiểu 2 ký tự).');
    }
    const rPhone = normalizeVnPhoneClient(raw.recipient_phone || '');
    if (!/^(0(?:3|5|7|8|9)\d{8}|02\d{8,9})$/.test(rPhone)) {
      const el = form.querySelector('[name="recipient_phone"]');
      if (el) el.focus();
      throw new Error('Số điện thoại người nhận chưa đúng định dạng Việt Nam (VD: 09xx xxx xxx).');
    }
    const rEmail = String(raw.email || '').trim().toLowerCase();
    if (rEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rEmail)) {
      const el = form.querySelector('[name="email"]');
      if (el) el.focus();
      throw new Error('Email không đúng định dạng.');
    }

    const latRaw = String(raw.latitude || '').trim();
    const lngRaw = String(raw.longitude || '').trim();
    if ((latRaw && !lngRaw) || (!latRaw && lngRaw)) {
      throw new Error('Tọa độ vĩ độ và kinh độ GPS phải đi cùng nhau.');
    }
    const lat = latRaw ? Number(latRaw) : '';
    const lng = lngRaw ? Number(lngRaw) : '';
    if (lat !== '' && (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180 || (lat === 0 && lng === 0))) {
      throw new Error('Tọa độ GPS không hợp lệ.');
    }

    const prov = String(raw.province || '').trim();
    const dist = String(raw.district || '').trim();
    const ward = String(raw.ward || '').trim();
    const addrLine = String(raw.address_line || '').trim();
    const manualChk = form.querySelector('[name="manual_address_confirmed"]');
    const manualOk = !!(manualChk && manualChk.checked);

    if (!isCounter) {
      if (prov.length < 2) {
        const el = form.querySelector('[name="province"]'); if (el) el.focus();
        throw new Error('Vui lòng nhập đầy đủ Tỉnh / Thành phố giao hàng.');
      }
      if (dist.length < 2) {
        const el = form.querySelector('[name="district"]'); if (el) el.focus();
        throw new Error('Vui lòng nhập đầy đủ Quận / Huyện giao hàng.');
      }
      if (ward.length < 2) {
        const el = form.querySelector('[name="ward"]'); if (el) el.focus();
        throw new Error('Vui lòng nhập đầy đủ Phường / Xã giao hàng.');
      }
      if (addrLine.length < 5) {
        const el = form.querySelector('[name="address_line"]'); if (el) el.focus();
        throw new Error('Vui lòng nhập đầy đủ số nhà, tên đường giao hàng (tối thiểu 5 ký tự).');
      }
      if (requireDeliveryVerification && lat === '' && !manualOk) {
        const mb = form.querySelector('.mn-gps-manual-fallback');
        if (mb) mb.hidden = false;
        const btn = form.querySelector('[data-action="gps-fill-form"]');
        if (btn) btn.focus();
        throw new Error('Vui lòng bấm "Lấy vị trí GPS" (hoặc tích xác nhận đã nhập đúng địa chỉ nếu thiết bị không có GPS).');
      }
    }

    const items = state.cart.map(item => ({
      product_id: item.productId,
      unit_id: item.unitId || ((state.products.find(p => p.productId === item.productId) || {}).unitId) || '',
      quantity: Number(item.quantity)
    }));

    return {
      recipient_name: rName,
      recipient_phone: rPhone,
      email: rEmail,
      delivery_type: dType,
      province: isCounter ? '' : prov,
      district: isCounter ? '' : dist,
      ward: isCounter ? '' : ward,
      address_line: isCounter ? '' : addrLine,
      latitude: lat,
      longitude: lng,
      gps_accuracy_m: raw.gps_accuracy_m || '',
      geocode_provider: raw.geocode_provider || '',
      manual_address_confirmed: manualOk,
      delivery_time_note: String(raw.delivery_time_note || '').trim(),
      access_instructions: String(raw.access_instructions || '').trim(),
      fragile_handling_note: String(raw.fragile_handling_note || '').trim(),
      truck_access: Boolean(form.querySelector('[name="truck_access"]') && form.querySelector('[name="truck_access"]').checked),
      requested_delivery_at: String(raw.requested_delivery_at || '').trim(),
      customer_note: String(raw.customer_note || '').trim(),
      items
    };
  }

  async function mnGuestQuote(form) {
    const payload = collectAndValidateGuestForm(form, false);
    const q = await (typeof mnBackend2QuoteGuestOrder === 'function'
      ? mnBackend2QuoteGuestOrder(payload)
      : mnBackend2Call('mnPublicQuoteGuestOrder', { input: payload }));
    state.guestQuote = q;
    state.guestQuoteKey = genKey('GST');
    const qBox = $('#mn-guest-quote-box');
    if (qBox) qBox.innerHTML = renderGuestQuoteHtml(q);
    note('Đã tính báo giá máy chủ: Tổng ' + money(q.grandTotal || 0));
    return q;
  }

  async function mnGuestPlaceOrder(form) {
    const payload = collectAndValidateGuestForm(form, true);
    if (!state.guestQuote) {
      await mnGuestQuote(form);
    }
    const key = state.guestQuoteKey || genKey('GST');
    state.guestQuoteKey = key;
    const res = await (typeof mnBackend2PlaceGuestOrder === 'function'
      ? mnBackend2PlaceGuestOrder(Object.assign({}, payload, { idempotency_key: key }))
      : mnBackend2Call('mnPublicPlaceGuestOrder', { input: Object.assign({}, payload, { idempotency_key: key }) }));
    state.guestLastReceipt = res;
    pushGuestRecentOrder(res);
    state.cart = [];
    state.guestQuote = null;
    state.guestQuoteKey = '';
    saveCart();
    refreshCartBadge();
    window.dispatchEvent(new CustomEvent('mn:cart-sync-from-drawer'));
    render();
    note('Đã đặt đơn thành công: ' + res.orderCode + '!');
    return res;
  }

  async function mnCheckoutQuote(data, panel) {
    const cart = state.cart.slice();
    if (!cart.length) throw new Error('Giỏ hàng đang trống.');
    const items = cart.map(item => ({
      product_id: item.productId,
      unit_id: item.unitId || (state.products.find(p => p.productId === item.productId) || {}).unitId,
      quantity: Number(item.quantity)
    }));
    const q = await mnBackend2Request('mnCatalogQuoteOrder', {
      input: {
        address_id: data.address_id,
        delivery_type: data.delivery_type,
        items
      }
    });
    const lines = q.lines || [];
    const subtotal = Number(q.subtotal || 0);
    const discountTotal = Number(q.discountTotal || 0);
    const taxTotal = Number(q.taxTotal || 0);
    const merchandiseTotal = Number(q.merchandiseTotal || 0);
    const fee = Number(q.deliveryFee || 0);
    const grand = Number(q.grandTotal || (merchandiseTotal + fee));
    state.checkout = { form: data, lines, subtotal, discountTotal, taxTotal, merchandiseTotal, deliveryFee: fee, grandTotal: grand };
    state.checkoutKey = genKey('WEB');

    panel.innerHTML =
      '<h3>Xác nhận báo giá từ máy chủ</h3>' +
      '<div class="mn-table-wrap"><table><thead><tr><th>Sản phẩm</th><th>SL</th><th>Đơn giá · Bảng giá</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>' +
      lines.map(x => '<tr><td>' + esc(x.productName) + ' <small>' + esc(x.sku) + (x.unitName ? ' (' + esc(x.unitName) + ')' : '') + '</small></td><td>' + x.quantity + '</td><td>' + money(x.unitPrice) + (x.priceListCode ? '<br><small class="mn-muted">' + esc(x.priceListCode) + '</small>' : '') + '</td><td>' + money(x.taxAmount) + ' (' + x.taxRate + '%)</td><td><strong>' + money(x.lineTotal) + '</strong></td></tr>').join('') +
      '</tbody></table></div>' +
      '<div class="mn-address mn-mt-sm">' +
        '<p>Tạm tính: <strong>' + money(subtotal) + '</strong>' + (discountTotal > 0 ? ' · Chiết khấu: <strong>-' + money(discountTotal) + '</strong>' : '') + ' · VAT: <strong>' + money(taxTotal) + '</strong> · Phí giao: <strong>' + money(fee) + '</strong></p>' +
        '<h2 class="mn-kpi-num">Tổng thanh toán: ' + money(grand) + '</h2>' +
        '<small>Hình thức giao: ' + esc(data.delivery_type) + (q.deliveryRuleName ? ' · ' + esc(q.deliveryRuleName) : '') + '</small>' +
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
        address_id: data.address_id || '',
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
    invalidateCustomerCaches(['custOrdersCache', 'custPointsCache']);
    state.custUnitPref = null;
    note('Đã tạo đơn ' + result.orderCode + '. Đơn đang chờ cửa hàng xác nhận.');
    await softRefreshCustomer('orders', ['custOrdersCache', 'custPointsCache']);
  }

  // ==================== STAFF PORTAL ====================

  function kpiStrip(items) {
    return '<div class="mn-kpi-strip">' + (items || []).map(x =>
      '<div class="mn-kpi-card"><small>' + esc(x.label) + '</small><strong>' + esc(String(x.value)) + '</strong></div>'
    ).join('') + '</div>';
  }

  function subnavPills(group, active, tabs) {
    return '<div class="mn-subnav-pills">' + tabs.map(tb =>
      '<button type="button" class="' + (active === tb.id ? 'active' : '') + '" data-action="staff-subtab" data-group="' + esc(group) + '" data-subtab="' + esc(tb.id) + '">' + esc(tb.label) + '</button>'
    ).join('') + '</div>';
  }

  function optHtml(items, valKey, labelFn, selectedVal) {
    return (items || []).map(it => {
      const v = String(it[valKey] == null ? '' : it[valKey]);
      return '<option value="' + esc(v) + '"' + (String(selectedVal || '') === v ? ' selected' : '') + '>' + esc(labelFn(it)) + '</option>';
    }).join('');
  }

  function filterMatch(text, query) {
    const q = removeAccents((query || '').trim());
    if (!q) return true;
    return removeAccents(text).includes(q);
  }

  function custLabel(c) {
    if (!c) return '';
    return [c.customerName || c.customerCode || c.customerId, c.phone || '', c.customerType || ''].filter(Boolean).join(' · ');
  }

  function prodStockInfo(productId) {
    const map = (state.invWorkspace && state.invWorkspace.productTotals) || {};
    return map[String(productId)] || null;
  }

  function stockPillHtml(productId) {
    const info = prodStockInfo(productId);
    if (!info) return '<span class="mn-stock-pill">Chưa có tồn</span>';
    const avail = Number(info.available || 0);
    const cls = avail <= 0 ? ' is-out' : (avail <= 5 ? ' is-low' : '');
    return '<span class="mn-stock-pill' + cls + '">Tồn: ' + avail + '</span>';
  }

  function cacheFresh(key, ttlMs = FRESH_TTL_MS) {
    const ts = state.cacheAt && state.cacheAt[key];
    return Boolean(ts && (Date.now() - ts) < ttlMs);
  }

  function invalidateStaffCaches(keys) {
    (keys || []).forEach(k => {
      state[k] = k === 'staffUsersCache' || k === 'crmCustomersCache' || k === 'warehousesCache' ? [] : null;
      if (state.cacheAt) delete state.cacheAt[k];
    });
    if ((keys || []).includes('invWorkspace')) {
      state.warehousesCache = [];
      if (state.cacheAt) delete state.cacheAt.warehousesCache;
    }
  }

  function invalidateCustomerCaches(keys) {
    (keys || []).forEach(k => {
      state[k] = null;
      if (state.cacheAt) delete state.cacheAt[k];
    });
  }

  function resetAllPortalCaches() {
    invalidateStaffCaches([
      'warehousesCache', 'catalogWorkspace', 'invWorkspace', 'delResources',
      'finWorkspace', 'debtWorkspace', 'promoWorkspace', 'mediaWorkspace', 'staffUsersCache',
      'crmCustomersCache', 'staffOrdersCache', 'overviewOrdersCache', 'driverShipmentsCache'
    ]);
    invalidateCustomerCaches(['custCatalogCache', 'custPromosCache', 'custOrdersCache', 'custPointsCache', 'custAddressesCache', 'custPublicCatsCache']);
    state.custUnitPref = null;
    state.cardUnitChoice = {};
    state.inflight = {};
    state.debtQueryCache = {};
    state.debtSlipEventsCache = {};
    state.staffPrefetched = false;
    state.customerPrefetched = false;
  }

  function notifyStorefrontDirty() {
    try { localStorage.setItem('mn_sf_dirty_v1', String(Date.now())); } catch (_) {}
  }

  function capturePanelScroll(panelEl) {
    if (!panelEl) return null;
    const wraps = Array.from(panelEl.querySelectorAll('.mn-table-wrap')).map(el => ({ l: el.scrollLeft, t: el.scrollTop }));
    const active = document.activeElement;
    const keepFocus = active && panelEl.contains(active) && active.id ? {
      id: active.id,
      ss: typeof active.selectionStart === 'number' ? active.selectionStart : null,
      se: typeof active.selectionEnd === 'number' ? active.selectionEnd : null
    } : null;
    return {
      wx: typeof window !== 'undefined' ? (window.scrollX || 0) : 0,
      wy: typeof window !== 'undefined' ? (window.scrollY || 0) : 0,
      wraps,
      keepFocus
    };
  }

  function restorePanelScroll(panelEl, snap) {
    if (!panelEl || !snap) return;
    const curWraps = panelEl.querySelectorAll('.mn-table-wrap');
    snap.wraps.forEach((pos, idx) => {
      if (curWraps[idx]) {
        curWraps[idx].scrollLeft = pos.l;
        curWraps[idx].scrollTop = pos.t;
      }
    });
    if (snap.keepFocus && snap.keepFocus.id) {
      const el = document.getElementById(snap.keepFocus.id);
      if (el) {
        try {
          el.focus({ preventScroll: true });
          if (snap.keepFocus.ss !== null && typeof el.setSelectionRange === 'function') {
            el.setSelectionRange(snap.keepFocus.ss, snap.keepFocus.se);
          }
        } catch (_) {}
      }
    }
    try { window.scrollTo(snap.wx, snap.wy); } catch (_) {}
  }

  function refreshSingleTabCache(k) {
    if (k === 'catalogWorkspace') return ensureCatalogWorkspace(true);
    if (k === 'invWorkspace') return ensureInvWorkspace(true);
    if (k === 'crmCustomersCache') return ensureCrmCustomers(true);
    if (k === 'delResources') return ensureDelResources(true);
    if (k === 'driverShipmentsCache') return ensureDriverShipments(true);
    if (k === 'finWorkspace') return ensureFinWorkspace(true);
    if (k === 'debtWorkspace') return ensureDebtWorkspace(true);
    if (k === 'promoWorkspace') return ensurePromoWorkspace(true);
    if (k === 'mediaWorkspace') return ensureMediaWorkspace(true);
    if (k === 'staffUsersCache') return ensureStaffUsers(true);
    if (k === 'kvWorkspace') return ensureKvWorkspace(true);
    if (k === 'opsWorkspace') return ensureOpsWorkspace(true);
    if (k === 'overviewOrdersCache') return ensureOverviewOrders(true);
    if (k === 'staffOrdersCache') return ensureStaffDefaultOrders(true);
    return Promise.resolve();
  }

  async function softRefreshStaff(tab, cacheKeys, opts = {}) {
    const keys = Array.isArray(cacheKeys) ? cacheKeys : [];
    const custImpact = keys.filter(k => k.startsWith('cust') || ['catalogWorkspace', 'promoWorkspace', 'mediaWorkspace'].includes(k));
    if (custImpact.length) {
      invalidateCustomerCaches(custImpact.filter(k => k.startsWith('cust')).concat(keys.includes('catalogWorkspace') ? ['custCatalogCache', 'custPublicCatsCache'] : []));
      notifyStorefrontDirty();
    }
    if (typeof opts.optimistic === 'function') {
      try { opts.optimistic(); } catch (_) {}
      const pOpt = $('#mn-staff-panel');
      if (pOpt && state.activeStaffTab === tab) {
        const sOpt = capturePanelScroll(pOpt);
        await renderStaffTabBody(tab, pOpt, state.staffLoadSeq, false);
        restorePanelScroll(pOpt, sOpt);
      }
    }
    const fetchKeys = keys.filter(k => !k.startsWith('cust'));
    setSyncPill('↻ Đang đồng bộ…', true);
    try {
      await Promise.allSettled(fetchKeys.map(refreshSingleTabCache));
      if (state.activeStaffTab === tab) {
        await loadStaff(tab, { keepCache: true, silentRevalidate: true, preserveModal: true });
      }
      setSyncPill('✓ Đã đồng bộ', false);
    } catch (err) {
      setSyncPill('', false);
      throw err;
    }
  }

  async function softRefreshCustomer(tab, cacheKeys) {
    setSyncPill('↻ Đang đồng bộ…', true);
    const keys = Array.isArray(cacheKeys) ? cacheKeys : [];
    const tabKeyMap = {
      catalog: 'custCatalogCache',
      promotions: 'custPromosCache',
      orders: 'custOrdersCache',
      points: 'custPointsCache',
      addresses: 'custAddressesCache',
      checkout: 'custAddressesCache'
    };
    const activeKey = tabKeyMap[tab] || '';
    try {
      await Promise.allSettled(keys.map(k => {
        if (k === 'custCatalogCache') return coalescedFetch('custCatalogCache', true, () => mnBackend2Request('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } }).then(r => { state.products = r.items || []; if (r.customerUnitPreference) state.custUnitPref = r.customerUnitPreference; return r; }));
        if (k === 'custPromosCache') return coalescedFetch('custPromosCache', true, () => mnBackend2Request('mnPromotionListCustomerCampaigns', { filters: { limit: 50, offset: 0 } }));
        if (k === 'custOrdersCache') return coalescedFetch('custOrdersCache', true, () => listMyOrders({ limit: 50, offset: 0 }));
        if (k === 'custPointsCache') return coalescedFetch('custPointsCache', true, () => mnBackend2Request('mnFinanceGetLoyaltyBalance', {}));
        if (k === 'custAddressesCache') return coalescedFetch('custAddressesCache', true, () => listCustomerAddresses());
        return Promise.resolve();
      }));
      if (state.activeCustomerTab === tab && (!activeKey || keys.includes(activeKey))) {
        await loadCustomer(tab, { keepCache: true, silentUpdate: true, silentRevalidate: true, preserveModal: true });
      }
      setSyncPill('✓ Đã đồng bộ', false);
    } catch (err) {
      setSyncPill('', false);
      throw err;
    }
  }

  function setSyncPill(text, isSyncing) {
    const pill = $('#mn-sync-pill');
    if (!pill) return;
    if (!text) { pill.hidden = true; return; }
    pill.textContent = text;
    pill.classList.toggle('is-syncing', !!isSyncing);
    pill.hidden = false;
  }

  function userBusyTyping() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return false;
    return Boolean(host() && host().contains(el));
  }

  async function coalescedFetch(key, forceRefresh, fetcher) {
    if (!forceRefresh && state.cacheAt[key] && state[key] != null && cacheFresh(key, STALE_TTL_MS)) {
      return state[key];
    }
    if (!forceRefresh && state.inflight[key]) return state.inflight[key];
    const p = Promise.resolve().then(fetcher).then(res => {
      state[key] = res;
      state.cacheAt[key] = Date.now();
      delete state.inflight[key];
      return res;
    }, err => {
      delete state.inflight[key];
      throw err;
    });
    state.inflight[key] = p;
    return p;
  }

  async function runPrefetchQueue(tasks, concurrency = 3) {
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
      while (idx < tasks.length) {
        const fn = tasks[idx++];
        try { await fn(); } catch (_) {}
      }
    });
    await Promise.allSettled(workers);
  }

  async function ensureWarehouses(forceRefresh) {
    if (!forceRefresh && state.cacheAt.warehousesCache && Array.isArray(state.warehousesCache)) return state.warehousesCache;
    return coalescedFetch('warehousesCache', forceRefresh, async () => {
      try {
        const r = await mnBackend2StaffRequest('mnInventoryListWarehouses');
        return r.items || [];
      } catch (_) {
        return [];
      }
    });
  }

  function isLegacyGasErr(err) {
    if (!err) return false;
    return err.code === 'ROUTE_NOT_FOUND' || /API action không được hỗ trợ|chỉ dành cho nhân viên/i.test(String(err.message || ''));
  }

  function legacyWarnBannerHtml() {
    return state.gasOutdatedWarning
      ? '<div class="mn-warn-banner" role="alert"><strong>⚠️ Máy chủ GAS đang chạy bản bundle cũ:</strong> một số API mới (Workspace/Báo giá POS 123 routes hoặc quyền ADMIN CRM) chưa có trên bản deploy hiện tại. Vui lòng dán <code>gas/MN_PPTANSAIGON_TEST_BUNDLE.gs</code> vào Google Apps Script và bấm <strong>Deploy → New version</strong>.</div>'
      : '';
  }

  async function ensureCatalogWorkspace(forceRefresh) {
    return coalescedFetch('catalogWorkspace', forceRefresh, async () => {
      try {
        const r = await mnBackend2StaffRequest('mnCatalogGetAdminWorkspace');
        state.products = (r.products || []).filter(p => String(p.status) === 'ACTIVE');
        return r;
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        const pRes = await mnBackend2StaffRequest('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } }).catch(() => ({ items: [] }));
        const prods = pRes.items || [];
        const catMap = {};
        prods.forEach(pr => {
          if (pr.categoryId && !catMap[pr.categoryId]) {
            catMap[pr.categoryId] = { categoryId: pr.categoryId, categoryName: pr.categoryName || pr.categoryId, status: 'ACTIVE' };
          }
        });
        const r = {
          products: prods,
          categories: Object.values(catMap),
          units: [],
          priceLists: [],
          priceListItems: [],
          _legacyFallback: true
        };
        state.products = r.products;
        return r;
      }
    });
  }

  async function ensureInvWorkspace(forceRefresh) {
    return coalescedFetch('invWorkspace', forceRefresh, async () => {
      try {
        const r = await mnBackend2StaffRequest('mnInventoryGetStaffWorkspace');
        state.warehousesCache = (r.warehouses || []).filter(w => String(w.status) === 'ACTIVE');
        state.cacheAt.warehousesCache = Date.now();
        return r;
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        const whRes = await mnBackend2StaffRequest('mnInventoryListWarehouses', {}).catch(() => ({ items: [] }));
        const r = { warehouses: whRes.items || [], balances: [], productTotals: {}, receipts: [], adjustments: [], _legacyFallback: true };
        state.warehousesCache = (r.warehouses || []).filter(w => String(w.status || 'ACTIVE') === 'ACTIVE');
        state.cacheAt.warehousesCache = Date.now();
        return r;
      }
    });
  }

  async function ensureCrmCustomers(forceRefresh) {
    if (!forceRefresh && state.cacheAt.crmCustomersCache && Array.isArray(state.crmCustomersCache) && cacheFresh('crmCustomersCache', STALE_TTL_MS)) {
      return state.crmCustomersCache;
    }
    return coalescedFetch('crmCustomersCache', forceRefresh, async () => {
      try {
        const r = await mnBackend2StaffRequest('mnCrmSearchCustomers', { filters: { query: '', limit: 500, offset: 0, includeInactive: staffHasRole('ADMIN') } });
        state.crmTierRules = r.tierRules || [];
        return r.items || [];
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        return [];
      }
    });
  }

  async function ensureDelResources(forceRefresh) {
    return coalescedFetch('delResources', forceRefresh, async () => {
      try {
        return await mnBackend2StaffRequest('mnDeliveryListStaffResources');
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        const sRes = await mnBackend2StaffRequest('mnDeliveryListOperationalShipments').catch(() => ({ items: [] }));
        return { vehicles: [], drivers: [], shipments: sRes.items || [], _legacyFallback: true };
      }
    });
  }

  async function ensureDriverShipments(forceRefresh) {
    return coalescedFetch('driverShipmentsCache', forceRefresh, () => mnBackend2StaffRequest('mnDeliveryListMyShipments'));
  }

  async function ensureFinWorkspace(forceRefresh) {
    return coalescedFetch('finWorkspace', forceRefresh, async () => {
      try {
        return await mnBackend2StaffRequest('mnFinanceGetStaffWorkspace');
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        return { receipts: [], allocations: [], openOrders: [], vatRequests: [], eInvoices: [], supplierSummaries: [], supplierEntries: [], rewards: [], _legacyFallback: true };
      }
    });
  }

  function syncDebtNavBadge(ws) {
    const badge = $('#mn-nav-debt-badge');
    if (!badge) return;
    const d = ws || state.debtWorkspace;
    if (!d || !d.summary) { badge.hidden = true; return; }
    const s = d.summary;
    let count = 0;
    if (d.canManage) {
      count = Number(s.pendingSubmitSlips || 0) + Number(s.disputedSlips || 0);
    } else if (d.isWarehouseOnly) {
      count = (d.eligibleOrders || []).filter(o => !o.alreadyHandedOver && String(o.deliveryStatus) === 'DELIVERED').length;
    } else {
      count = Number(s.pendingAcceptSlips || 0) + Number(s.overdueSlips || 0);
    }
    badge.textContent = String(count);
    badge.hidden = count <= 0;
  }

  const DEBT_QUERY_CACHE_TTL_MS = 30000;
  let __mnDebtSearchTimer = null;
  let __mnDebtCustSearchTimer = null;

  function debtNormStr(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  }

  function ensureDebtSearchNorms(ws) {
    if (!ws) return ws;
    (ws.slips || []).forEach(s => {
      if (s && s._searchNorm === undefined) {
        s._searchNorm = debtNormStr([s.slipCode, s.batchCode, s.orderCode, s.customerName, s.customerPhone, s.assignedSalesName, s.delivererName, s.shipmentCode, s.lastContactNote, s.notes].join(' '));
      }
    });
    (ws.customerSummaries || []).forEach(c => {
      if (c && c._searchNorm === undefined) {
        c._searchNorm = debtNormStr([c.customerName, c.customerPhone].join(' '));
      }
    });
    return ws;
  }

  function isDebtBatchCancelled(ws, batchId) {
    if (!ws || !batchId) return false;
    const b = (ws.batches || []).find(x => String(x.handoverBatchId) === String(batchId));
    return !!(b && String(b.batchStatus) === 'CANCELLED');
  }

  function debtFilterNeedsServer(ws, opts) {
    opts = opts || {};
    if (opts.forceServer) return true;
    if (!ws || !ws._fullActiveLoaded) return true;
    const f = String(state.debtSlipFilter || 'ALL').toUpperCase();
    if ((f === 'RETURNED' || f === 'CANCELLED') && !ws._hasCancelledSlips) return true;
    if (state.debtBatchFilter && isDebtBatchCancelled(ws, state.debtBatchFilter) && !ws._hasCancelledSlips) return true;
    return false;
  }

  function recomputeDebtAggregatesLocal(ws) {
    if (!ws || !ws._fullActiveLoaded) return ws;
    const allSlips = ws.slips || [];
    const today = (ws.summary && ws.summary.today) || localIsoDate(new Date());
    const openStatuses = ['PENDING_ACCEPT', 'ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED', 'COLLECTION_SUBMITTED', 'DISPUTED'];
    const byBatch = {};
    let returnedCount = 0, cancelledCount = 0;

    allSlips.forEach(s => {
      const rem = Number(s.remainingAmount || 0);
      const isOpen = openStatuses.includes(String(s.slipStatus));
      s.overdueDays = (isOpen && rem > 0 && s.dueDate && s.dueDate < today)
        ? Math.max(0, Math.floor((Date.parse(today + 'T00:00:00Z') - Date.parse(s.dueDate + 'T00:00:00Z')) / 86400000))
        : 0;
      s.isOverdue = s.overdueDays > 0;
      s.isDueToday = isOpen && rem > 0 && (s.dueDate === today || s.promisedPaymentDate === today || s.nextFollowUpAt === today);
      s._searchNorm = debtNormStr([s.slipCode, s.batchCode, s.orderCode, s.customerName, s.customerPhone, s.assignedSalesName, s.delivererName, s.shipmentCode, s.lastContactNote, s.notes].join(' '));
      const bid = String(s.handoverBatchId || '');
      if (!byBatch[bid]) byBatch[bid] = [];
      byBatch[bid].push(s);
      if (s.slipStatus === 'RETURNED') returnedCount++;
      else if (s.slipStatus === 'CANCELLED') cancelledCount++;
    });

    const activeSlips = allSlips.filter(s => !['CANCELLED', 'RETURNED'].includes(s.slipStatus));
    const prevCancelledCount = ws._hasCancelledSlips ? cancelledCount : Number((ws.summary && ws.summary.cancelledSlips) || 0);
    const totalActualAmount = activeSlips.reduce((sum, s) => sum + Number(s.actualAmount || 0), 0);
    const totalCollectedAmount = activeSlips.reduce((sum, s) => sum + Number(s.collectedAmount || 0), 0);
    ws.summary = Object.assign({}, ws.summary || {}, {
      today,
      totalBatches: (ws.batches || []).filter(b => b.batchStatus !== 'CANCELLED').length,
      pendingAcceptBatches: (ws.batches || []).filter(b => Number(b.pendingAcceptSlips || 0) > 0 && b.batchStatus !== 'CANCELLED').length,
      totalSlips: activeSlips.length,
      pendingAcceptSlips: activeSlips.filter(s => s.slipStatus === 'PENDING_ACCEPT').length,
      trackingSlips: activeSlips.filter(s => ['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus)).length,
      pendingSubmitSlips: activeSlips.filter(s => s.slipStatus === 'COLLECTION_SUBMITTED').length,
      disputedSlips: activeSlips.filter(s => s.slipStatus === 'DISPUTED').length,
      settledSlips: activeSlips.filter(s => s.slipStatus === 'SETTLED').length,
      overdueSlips: activeSlips.filter(s => s.isOverdue).length,
      dueTodaySlips: activeSlips.filter(s => s.isDueToday).length,
      missingProofSlips: activeSlips.filter(s => !(Number(s.proofCount || 0) > 0 || s.proofUrl) && s.slipStatus !== 'SETTLED').length,
      returnedSlips: returnedCount,
      cancelledSlips: prevCancelledCount,
      returnedOrCancelledSlips: returnedCount + prevCancelledCount,
      totalAssignedAmount: activeSlips.reduce((sum, s) => sum + Number(s.assignedAmount || 0), 0),
      totalActualAmount,
      totalCollectedAmount,
      totalPendingSubmitAmount: activeSlips.reduce((sum, s) => sum + Number(s.pendingCollectionAmount || 0), 0),
      totalRemainingAmount: activeSlips.reduce((sum, s) => sum + Number(s.remainingAmount || 0), 0),
      overdueAmount: activeSlips.filter(s => s.isOverdue).reduce((sum, s) => sum + Number(s.remainingAmount || 0), 0),
      collectionRatePct: totalActualAmount > 0 ? Math.round((totalCollectedAmount / totalActualAmount) * 1000) / 10 : 0
    });

    // Update customer summaries
    const custAgg = {};
    activeSlips.forEach(s => {
      const cKey = s.customerId
        ? ('ID:' + String(s.customerId))
        : ('NM:' + String(s.customerName || '').trim().toLocaleLowerCase('vi') + '|' + String(s.customerPhone || '').replace(/\D/g, ''));
      if (!custAgg[cKey]) {
        custAgg[cKey] = {
          customerKey: cKey, customerId: s.customerId || '', customerName: s.customerName || '', customerPhone: s.customerPhone || '',
          totalSlips: 0, openSlips: 0, overdueSlips: 0, settledSlips: 0,
          totalActualAmount: 0, totalCollectedAmount: 0, totalPendingSubmitAmount: 0,
          totalRemainingAmount: 0, overdueAmount: 0, maxOverdueDays: 0,
          latestProofUrl: '', proofCount: 0, nextDueDate: '', collectionRatePct: 0
        };
      }
      const c = custAgg[cKey];
      if (!c.customerPhone && s.customerPhone) c.customerPhone = s.customerPhone;
      c.totalSlips += 1;
      if (s.slipStatus === 'SETTLED') c.settledSlips += 1;
      else c.openSlips += 1;
      if (s.isOverdue) {
        c.overdueSlips += 1;
        c.overdueAmount += Number(s.remainingAmount || 0);
        if (s.overdueDays > c.maxOverdueDays) c.maxOverdueDays = s.overdueDays;
      }
      c.totalActualAmount += Number(s.actualAmount || 0);
      c.totalCollectedAmount += Number(s.collectedAmount || 0);
      c.totalPendingSubmitAmount += Number(s.pendingCollectionAmount || 0);
      c.totalRemainingAmount += Number(s.remainingAmount || 0);
      c.proofCount += Number(s.proofCount || 0);
      if (!c.latestProofUrl && s.proofUrl) c.latestProofUrl = s.proofUrl;
      if (s.slipStatus !== 'SETTLED' && s.dueDate && (!c.nextDueDate || s.dueDate < c.nextDueDate)) c.nextDueDate = s.dueDate;
    });
    ws.customerSummaries = Object.values(custAgg).map(c => {
      c.collectionRatePct = c.totalActualAmount > 0 ? Math.round((c.totalCollectedAmount / c.totalActualAmount) * 1000) / 10 : 0;
      c._searchNorm = debtNormStr([c.customerName, c.customerPhone].join(' '));
      return c;
    }).sort((a, b) => (b.overdueAmount - a.overdueAmount) || (b.totalRemainingAmount - a.totalRemainingAmount) || (b.totalSlips - a.totalSlips));

    // Update sales summaries when present
    if (ws.canManage) {
      const bySales = {};
      (ws.salesSummaries || []).forEach(r => {
        bySales[r.salesUserId] = Object.assign({}, r, {
          totalSlips: 0, pendingAcceptSlips: 0, activeSlips: 0, overdueSlips: 0,
          pendingSubmitSlips: 0, disputedSlips: 0, settledSlips: 0,
          totalAssignedAmount: 0, totalActualAmount: 0, totalCollectedAmount: 0,
          totalPendingSubmitAmount: 0, totalRemainingAmount: 0, overdueAmount: 0, collectionRatePct: 0
        });
      });
      activeSlips.forEach(s => {
        const uid = String(s.assignedSalesUserId || '');
        if (!bySales[uid]) {
          bySales[uid] = {
            salesUserId: uid, salesUserName: s.assignedSalesName || uid, phone: '',
            totalSlips: 0, pendingAcceptSlips: 0, activeSlips: 0, overdueSlips: 0,
            pendingSubmitSlips: 0, disputedSlips: 0, settledSlips: 0,
            totalAssignedAmount: 0, totalActualAmount: 0, totalCollectedAmount: 0,
            totalPendingSubmitAmount: 0, totalRemainingAmount: 0, overdueAmount: 0, collectionRatePct: 0
          };
        }
        const row = bySales[uid];
        row.totalSlips += 1;
        if (s.slipStatus === 'PENDING_ACCEPT') row.pendingAcceptSlips += 1;
        if (['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus)) row.activeSlips += 1;
        if (s.slipStatus === 'COLLECTION_SUBMITTED') row.pendingSubmitSlips += 1;
        if (s.slipStatus === 'DISPUTED') row.disputedSlips += 1;
        if (s.slipStatus === 'SETTLED') row.settledSlips += 1;
        if (s.isOverdue) { row.overdueSlips += 1; row.overdueAmount += Number(s.remainingAmount || 0); }
        row.totalAssignedAmount += Number(s.assignedAmount || 0);
        row.totalActualAmount += Number(s.actualAmount || 0);
        row.totalCollectedAmount += Number(s.collectedAmount || 0);
        row.totalPendingSubmitAmount += Number(s.pendingCollectionAmount || 0);
        row.totalRemainingAmount += Number(s.remainingAmount || 0);
      });
      ws.salesSummaries = Object.values(bySales).map(r => {
        r.collectionRatePct = r.totalActualAmount > 0 ? Math.round((r.totalCollectedAmount / r.totalActualAmount) * 1000) / 10 : 0;
        return r;
      }).sort((a, b) => b.totalRemainingAmount - a.totalRemainingAmount || b.totalSlips - a.totalSlips);
    }

    // Update cached batch counters if not directly replaced by server delta
    (ws.batches || []).forEach(b => {
      const list = byBatch[String(b.handoverBatchId)];
      if (!list) return;
      const nonC = list.filter(s => s.slipStatus !== 'CANCELLED');
      const act = nonC.filter(s => s.slipStatus !== 'RETURNED');
      b.pendingAcceptSlips = nonC.filter(s => s.slipStatus === 'PENDING_ACCEPT').length;
      b.pendingConfirmSlips = nonC.filter(s => s.slipStatus === 'COLLECTION_SUBMITTED').length;
      b.disputedSlips = nonC.filter(s => s.slipStatus === 'DISPUTED').length;
      b.overdueSlips = act.filter(s => s.isOverdue).length;
    });
    return ws;
  }

  function applyDebtMutationDelta(res, opts = {}) {
    state.debtQueryCache = {};
    if (Array.isArray(opts.invalidate) && opts.invalidate.length) {
      invalidateStaffCaches(opts.invalidate);
    }
    const ws = state.debtWorkspace;
    const hasDelta = !!(res && (res.updatedSlip || (res.updatedSlips && res.updatedSlips.length) || res.updatedBatch || (res.updatedBatches && res.updatedBatches.length)));
    if (!ws || !hasDelta) {
      return softRefreshStaff('debt-handover', ['debtWorkspace'].concat(opts.invalidate || []));
    }
    // Merge updated slips
    const slipMap = {};
    (ws.slips || []).forEach(s => { slipMap[String(s.handoverSlipId)] = s; });
    const incomingSlips = [];
    if (Array.isArray(res.updatedSlips) && res.updatedSlips.length) incomingSlips.push(...res.updatedSlips);
    else if (res.updatedSlip) incomingSlips.push(res.updatedSlip);
    incomingSlips.forEach(s => {
      if (!s || !s.handoverSlipId) return;
      const sid = String(s.handoverSlipId);
      const prev = slipMap[sid];
      if (!ws._hasCancelledSlips && s.slipStatus === 'CANCELLED') {
        if (prev) delete slipMap[sid];
        return;
      }
      const merged = prev ? Object.assign({}, prev, s) : Object.assign({}, s);
      // Preserve existing proofGallery if incoming delta has fewer proofs than local
      if (prev && Array.isArray(prev.proofGallery) && prev.proofGallery.length > (Array.isArray(merged.proofGallery) ? merged.proofGallery.length : 0)) {
        merged.proofGallery = prev.proofGallery;
        merged.proofCount = prev.proofGallery.length;
      }
      delete merged._searchNorm;
      slipMap[sid] = merged;
    });
    ws.slips = Object.values(slipMap).sort((a, b) =>
      (Number(b.overdueDays || 0) - Number(a.overdueDays || 0)) ||
      (Number(!!b.isDueToday) - Number(!!a.isDueToday)) ||
      (Number(b.remainingAmount || 0) - Number(a.remainingAmount || 0)) ||
      (Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0))
    );

    // Merge updated batches
    const batchMap = {};
    (ws.batches || []).forEach(b => { batchMap[String(b.handoverBatchId)] = b; });
    const incomingBatches = [];
    if (Array.isArray(res.updatedBatches) && res.updatedBatches.length) incomingBatches.push(...res.updatedBatches);
    else if (res.updatedBatch) incomingBatches.push(res.updatedBatch);
    incomingBatches.forEach(b => {
      if (!b || !b.handoverBatchId) return;
      batchMap[String(b.handoverBatchId)] = b;
    });
    ws.batches = Object.values(batchMap).sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

    // Merge new events into local slip event cache (and attach proof images to gallery)
    if (Array.isArray(res.newEvents) && res.newEvents.length) {
      res.newEvents.forEach(ev => {
        if (ev.handoverSlipId && state.debtSlipEventsCache[ev.handoverSlipId]) {
          state.debtSlipEventsCache[ev.handoverSlipId].unshift(ev);
        }
        if (ev.handoverSlipId && ev.proofUrl && slipMap[ev.handoverSlipId]) {
          const sl = slipMap[ev.handoverSlipId];
          const g = Array.isArray(sl.proofGallery) ? sl.proofGallery.slice() : [];
          if (!g.some(x => x.url === ev.proofUrl)) {
            g.unshift({ url: ev.proofUrl, fileId: ev.proofFileId || '', eventType: ev.eventType, eventAt: ev.eventAt, eventByName: ev.eventByName, note: ev.note || '' });
            sl.proofGallery = g;
            sl.proofCount = g.length;
            if (!sl.proofUrl) sl.proofUrl = ev.proofUrl;
          }
        }
      });
    }

    recomputeDebtAggregatesLocal(ws);
    state.cacheAt.debtWorkspace = Date.now();
    syncDebtNavBadge(ws);
    if (state.activeStaffTab === 'debt-handover') rerenderDebtTabInPlace(true);

    // If full active list was NOT loaded (server paged >350 slips), silently revalidate in background
    if (!ws._fullActiveLoaded) {
      ensureDebtWorkspace(true).then(() => {
        if (state.activeStaffTab === 'debt-handover' && !userBusyTyping()) rerenderDebtTabInPlace(true);
      }).catch(() => {});
    }
    return Promise.resolve(ws);
  }

  function snapshotDebtWorkspaceLight() {
    const ws = state.debtWorkspace;
    if (!ws) return null;
    return {
      slips: (ws.slips || []).map(s => Object.assign({}, s)),
      batches: (ws.batches || []).map(b => Object.assign({}, b)),
      summary: Object.assign({}, ws.summary || {})
    };
  }

  function restoreDebtWorkspaceLight(snap) {
    if (!snap || !state.debtWorkspace) return;
    state.debtWorkspace.slips = snap.slips;
    state.debtWorkspace.batches = snap.batches;
    state.debtWorkspace.summary = snap.summary;
    recomputeDebtAggregatesLocal(state.debtWorkspace);
    syncDebtNavBadge(state.debtWorkspace);
    if (state.activeStaffTab === 'debt-handover') rerenderDebtTabInPlace(true);
  }

  function announceDebtStatus(msg) {
    const el = $('#mn-debt-live-status');
    if (!el) return;
    el.textContent = String(msg || '');
  }

  function debtHasActiveFilters() {
    return (
      (state.debtSlipFilter && state.debtSlipFilter !== 'ALL') ||
      !!state.debtBatchFilter ||
      !!state.debtSalesFilter ||
      !!String(state.debtQuery || '').trim()
    );
  }

  function syncDebtClearFiltersBtn() {
    const btn = $('#mn-debt-clear-btn');
    if (btn) btn.hidden = !debtHasActiveFilters();
  }

  async function applyDebtFilterChange(patch, opts) {
    opts = opts || {};
    const p = patch || {};
    if (Object.prototype.hasOwnProperty.call(p, 'query')) {
      clearTimeout(__mnDebtSearchTimer);
      __mnDebtSearchTimer = null;
      state.debtQuery = String(p.query || '');
    }
    if (Object.prototype.hasOwnProperty.call(p, 'filter')) state.debtSlipFilter = p.filter || 'ALL';
    if (Object.prototype.hasOwnProperty.call(p, 'batchId')) state.debtBatchFilter = p.batchId || '';
    if (Object.prototype.hasOwnProperty.call(p, 'salesId')) state.debtSalesFilter = p.salesId || '';
    if (p.subtab) state.staffSubTabs.debt = p.subtab;
    state.debtSlipRenderCap = 80;
    state.debtPage = 1;

    if (!debtFilterNeedsServer(state.debtWorkspace)) {
      rerenderDebtTabInPlace(opts.preserveScroll !== false);
    } else if (opts.keepCache) {
      await loadStaff('debt-handover', { keepCache: true });
    } else {
      await loadStaff('debt-handover', { forceRefresh: true });
    }
    syncDebtClearFiltersBtn();
    const shown = Array.isArray(window.__mnLastDebtFilteredSlips) ? window.__mnLastDebtFilteredSlips.length : 0;
    const q = String(state.debtQuery || '').trim();
    announceDebtStatus(
      opts.statusMessage ||
      ('Đang hiển thị ' + shown + ' phiếu công nợ' + (state.debtSlipFilter && state.debtSlipFilter !== 'ALL' ? (' · lọc ' + state.debtSlipFilter) : '') + (q ? (' · từ khóa "' + q + '"') : ''))
    );
  }

  async function resetDebtFilters() {
    clearTimeout(__mnDebtSearchTimer);
    __mnDebtSearchTimer = null;
    state.debtSlipFilter = 'ALL';
    state.debtBatchFilter = '';
    state.debtSalesFilter = '';
    state.debtQuery = '';
    state.debtPage = 1;
    state.debtSlipRenderCap = 80;

    const qEl = $('#mn-debt-search');
    if (qEl) qEl.value = '';
    const bEl = $('#mn-debt-batch-filter');
    if (bEl) bEl.value = '';
    const sEl = $('#mn-debt-sales-filter');
    if (sEl) sEl.value = '';
    syncDebtClearFiltersBtn();

    if (!debtFilterNeedsServer(state.debtWorkspace)) {
      rerenderDebtTabInPlace(false);
    } else {
      await loadStaff('debt-handover', { forceRefresh: true });
    }
    const shown = Array.isArray(window.__mnLastDebtFilteredSlips) ? window.__mnLastDebtFilteredSlips.length : 0;
    announceDebtStatus('Đã xóa toàn bộ bộ lọc công nợ · hiển thị ' + shown + ' phiếu');
  }

  function debtBuildTabsList(ws, isMgr, canDispatch, canSelfClaim, isWarehouseOnly) {
    const sum = ws.summary || {};
    const pendingVerifyCount = Number(sum.pendingSubmitSlips || 0) + Number(sum.disputedSlips || 0);
    const tabs = [];
    if (isWarehouseOnly) {
      const readyDelivCount = (ws.eligibleOrders || []).filter(o => !o.alreadyHandedOver).length;
      tabs.push({ id: 'handover', icon: 'plus', label: 'Giao phiếu cho Sale', count: readyDelivCount });
      tabs.push({ id: 'batches', icon: 'box', label: 'Đợt đã giao & Tự nhận', count: Number(sum.totalBatches || 0) });
      tabs.push({ id: 'slips', icon: 'orders', label: 'Tra cứu phiếu', count: Number(sum.totalSlips || 0) });
      tabs.push({ id: 'customers', icon: 'users', label: 'Theo khách', count: (ws.customerSummaries || []).length });
    } else {
      tabs.push({ id: 'slips', icon: 'orders', label: 'Phiếu nợ', count: Number(sum.totalSlips || 0) });
      tabs.push({ id: 'customers', icon: 'users', label: 'Theo khách', count: (ws.customerSummaries || []).length });
      if (canSelfClaim && !isMgr) tabs.push({ id: 'self-claim', icon: 'download', label: 'Tự nhận từ Thủ kho', count: null });
      tabs.push({ id: 'batches', icon: 'box', label: 'Đợt bàn giao', count: Number(sum.totalBatches || 0) });
      if (canDispatch) tabs.push({ id: 'handover', icon: 'plus', label: 'Tạo bàn giao mới', count: null });
      if (isMgr) {
        tabs.push({ id: 'reconcile', icon: 'scale', label: 'Chờ duyệt & Đối soát', count: pendingVerifyCount });
        tabs.push({ id: 'scoreboard', icon: 'chart', label: 'Hiệu suất theo Sale', count: null });
      }
    }
    return tabs;
  }

  function renderDebtSubnavHtml(active, tabs) {
    return '<div class="mn-subnav-pills" role="tablist" aria-label="Phân mục công nợ">' + tabs.map(tb => {
      const isActive = active === tb.id;
      return '<button type="button" role="tab" aria-selected="' + (isActive ? 'true' : 'false') + '" class="' + (isActive ? 'active' : '') + '" data-action="staff-subtab" data-group="debt" data-subtab="' + esc(tb.id) + '">' +
        (tb.icon ? mnIcon(tb.icon, 14) : '') +
        '<span>' + esc(tb.label) + '</span>' +
        (tb.count !== null && tb.count !== undefined ? '<span class="mn-debt-tab-count">' + Number(tb.count) + '</span>' : '') +
      '</button>';
    }).join('') + '</div>';
  }

  function renderDebtKpiGridHtml(sum) {
    const actual = Number(sum.totalActualAmount || 0);
    const collected = Number(sum.totalCollectedAmount || 0);
    const pending = Number(sum.totalPendingSubmitAmount || 0);
    const remaining = Number(sum.totalRemainingAmount || 0);
    const colPct = actual > 0 ? Math.min(100, Math.round((collected / actual) * 1000) / 10) : 0;
    const penPct = actual > 0 ? Math.min(100 - colPct, Math.round((pending / actual) * 1000) / 10) : 0;
    return '<div class="mn-debt-kpi-grid">' +
      '<div class="mn-debt-kpi-card">' +
        '<span class="mn-debt-kpi-label">' + mnIcon('bell', 13) + 'Chờ Sale nhận · Theo dõi</span>' +
        '<strong class="mn-debt-kpi-val">' + Number(sum.pendingAcceptSlips || 0) + ' / ' + Number(sum.trackingSlips || 0) + '</strong>' +
        '<span class="mn-debt-kpi-sub">' + Number(sum.totalSlips || 0) + ' phiếu đang quản lý · ' + Number(sum.totalBatches || 0) + ' đợt</span>' +
      '</div>' +
      '<div class="mn-debt-kpi-card is-danger">' +
        '<span class="mn-debt-kpi-label">' + mnIcon('wallet', 13) + 'Tổng còn phải thu</span>' +
        '<strong class="mn-debt-kpi-val">' + esc(money(remaining)) + '</strong>' +
        '<span class="mn-debt-kpi-sub">Quá hạn: ' + esc(money(sum.overdueAmount || 0)) + '</span>' +
      '</div>' +
      '<div class="mn-debt-kpi-card is-ok">' +
        '<span class="mn-debt-kpi-label">' + mnIcon('check', 13) + 'Đã thu xác nhận</span>' +
        '<strong class="mn-debt-kpi-val">' + esc(money(collected)) + '</strong>' +
        '<span class="mn-debt-kpi-sub">Tỷ lệ thu hồi: ' + colPct + '% (' + Number(sum.settledSlips || 0) + ' xong)</span>' +
      '</div>' +
      '<div class="mn-debt-kpi-card is-warn">' +
        '<span class="mn-debt-kpi-label">' + mnIcon('clock', 13) + 'Quá hạn · Hẹn hôm nay</span>' +
        '<strong class="mn-debt-kpi-val">' + Number(sum.overdueSlips || 0) + ' / ' + Number(sum.dueTodaySlips || 0) + '</strong>' +
        '<span class="mn-debt-kpi-sub">Thiếu ảnh CT: ' + Number(sum.missingProofSlips || 0) + ' phiếu</span>' +
      '</div>' +
      '<div class="mn-debt-kpi-card is-accent">' +
        '<span class="mn-debt-kpi-label">' + mnIcon('banknote', 13) + 'Chờ KT xác nhận thu</span>' +
        '<strong class="mn-debt-kpi-val">' + esc(money(pending)) + '</strong>' +
        '<span class="mn-debt-kpi-sub">' + Number(sum.pendingSubmitSlips || 0) + ' báo thu · ' + Number(sum.disputedSlips || 0) + ' báo lệch</span>' +
      '</div>' +
      '<div class="mn-debt-bullet-card">' +
        '<div class="mn-debt-bullet-head">' +
          '<span><strong>Tiến độ thu hồi toàn danh mục</strong></span>' +
          '<span>Đã thu <strong>' + colPct + '%</strong> · Chờ duyệt <strong>' + penPct + '%</strong> / Tổng ' + esc(money(actual)) + '</span>' +
        '</div>' +
        '<div class="mn-debt-bullet-track" role="img" aria-label="Tiến độ thu hồi ' + colPct + '% đã xác nhận, ' + penPct + '% chờ duyệt">' +
          '<span class="mn-debt-bullet-seg is-collected" style="width:' + colPct + '%;"></span>' +
          '<span class="mn-debt-bullet-seg is-pending" style="width:' + penPct + '%;"></span>' +
        '</div>' +
        '<div class="mn-debt-bullet-legend">' +
          '<span><i class="mn-debt-bullet-dot" style="background:var(--mn-primary);"></i>Đã xác nhận (' + esc(money(collected)) + ')</span>' +
          '<span><i class="mn-debt-bullet-dot" style="background:#d97706;"></i>Chờ KT duyệt (' + esc(money(pending)) + ')</span>' +
          '<span><i class="mn-debt-bullet-dot" style="background:#cbd5e1;"></i>Còn lại (' + esc(money(remaining)) + ')</span>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function debtRenderActiveBodyHtml(ws, sub, isMgr, canDispatch, canSelfClaim) {
    if (sub === 'customers') return renderDebtHandoverCustomersSubtab(ws);
    if (sub === 'batches') return renderDebtHandoverBatchesSubtab(ws, isMgr);
    if (sub === 'handover' && canDispatch) return renderDebtHandoverCreateSubtab(ws, false);
    if (sub === 'self-claim' && canSelfClaim) return renderDebtHandoverCreateSubtab(ws, true);
    if (sub === 'reconcile' && isMgr) return renderDebtHandoverReconcileSubtab(ws);
    if (sub === 'scoreboard' && isMgr) return renderDebtHandoverScoreboardSubtab(ws);
    return renderDebtHandoverSlipsSubtab(ws, isMgr);
  }

  function rerenderDebtTabInPlace(preserveScroll = true) {
    const ws = state.debtWorkspace;
    if (!ws) return;
    const p = $('#mn-staff-panel');
    if (!p || state.activeStaffTab !== 'debt-handover') return;
    const snap = preserveScroll ? capturePanelScroll(p) : null;
    const isMgr = !!ws.canManage;
    const canDispatch = !!ws.canDispatch;
    const canSelfClaim = !!ws.canSelfClaim;
    const isWarehouseOnly = !!ws.isWarehouseOnly;
    const sub = state.staffSubTabs.debt || (isWarehouseOnly ? 'handover' : 'slips');
    const sum = ws.summary || {};

    const kpiBox = $('#mn-debt-kpi-strip', p);
    const navBox = $('#mn-debt-subnav', p);
    const bodyBox = $('#mn-debt-body', p);
    if (!kpiBox || !navBox || !bodyBox) {
      p.innerHTML =
        '<section class="mn-debt-panel" aria-label="Quản lý và theo dõi công nợ">' +
          '<div id="mn-debt-kpi-strip"></div>' +
          '<div id="mn-debt-subnav" class="mn-debt-subnav-wrap"></div>' +
          '<span id="mn-debt-live-status" class="visually-hidden" role="status" aria-live="polite" aria-atomic="true"></span>' +
          '<div id="mn-debt-body"></div>' +
        '</section>';
    }
    const kEl = $('#mn-debt-kpi-strip', p);
    const nEl = $('#mn-debt-subnav', p);
    const bEl = $('#mn-debt-body', p);
    if (kEl) kEl.innerHTML = renderDebtKpiGridHtml(sum);
    if (nEl) {
      nEl.innerHTML = renderDebtSubnavHtml(sub, debtBuildTabsList(ws, isMgr, canDispatch, canSelfClaim, isWarehouseOnly));
      const activeTabEl = nEl.querySelector('[aria-selected="true"]');
      if (activeTabEl && typeof activeTabEl.scrollIntoView === 'function') {
        try { activeTabEl.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {}
      }
    }
    if (bEl) bEl.innerHTML = debtRenderActiveBodyHtml(ws, sub, isMgr, canDispatch, canSelfClaim);
    if (snap) restorePanelScroll(p, snap);
  }

  async function ensureDebtWorkspace(forceRefresh, opts = {}) {
    if (forceRefresh) state.debtQueryCache = {};
    const prevWs = state.debtWorkspace;
    const sub = state.staffSubTabs.debt || '';
    const needOrders = opts.includeEligibleOrders !== undefined
      ? !!opts.includeEligibleOrders
      : (sub === 'handover' || sub === 'self-claim' || (staffHasRole('WAREHOUSE_DISPATCH') && !staffHasRole('ADMIN') && !staffHasRole('ACCOUNTANT') && !staffHasRole('SALES')));
    const needCancelled = opts.includeCancelled !== undefined
      ? !!opts.includeCancelled
      : (state.debtSlipFilter === 'RETURNED' || state.debtSlipFilter === 'CANCELLED' || (prevWs && state.debtBatchFilter && isDebtBatchCancelled(prevWs, state.debtBatchFilter)));
    const hasWarmLookups = !!(prevWs && ((prevWs.salesUsers && prevWs.salesUsers.length) || (prevWs.warehouseUsers && prevWs.warehouseUsers.length)));
    const filters = {
      page: Number(state.debtPage) || 1,
      limit: Number(state.debtLimit) || 350,
      includeEvents: !!opts.includeEvents,
      includeEligibleOrders: needOrders,
      includeCancelled: needCancelled,
      includeLookups: !hasWarmLookups || !!forceRefresh
    };
    if (state.debtSlipFilter && state.debtSlipFilter !== 'ALL') filters.status = state.debtSlipFilter;
    if (state.debtBatchFilter) filters.batchId = state.debtBatchFilter;
    if (state.debtSalesFilter) filters.salesUserId = state.debtSalesFilter;
    if (String(state.debtQuery || '').trim() && (opts.serverQuery || !prevWs || !prevWs._fullActiveLoaded)) {
      filters.query = String(state.debtQuery).trim();
    }
    const qKey = JSON.stringify(filters);
    if (!forceRefresh && state.debtQueryCache && state.debtQueryCache[qKey] && (Date.now() - state.debtQueryCache[qKey].at) < DEBT_QUERY_CACHE_TTL_MS) {
      const hit = state.debtQueryCache[qKey].res;
      state.debtWorkspace = hit;
      syncDebtNavBadge(hit);
      return hit;
    }

    return coalescedFetch('debtWorkspace', forceRefresh, async () => {
      try {
        const res = await mnBackend2StaffRequest('mnDebtHandoverGetWorkspace', { filters });
        if (!filters.includeLookups && prevWs) {
          if ((!res.salesUsers || !res.salesUsers.length) && prevWs.salesUsers && prevWs.salesUsers.length) res.salesUsers = prevWs.salesUsers;
          if ((!res.warehouseUsers || !res.warehouseUsers.length) && prevWs.warehouseUsers && prevWs.warehouseUsers.length) res.warehouseUsers = prevWs.warehouseUsers;
        }
        if (!filters.includeEligibleOrders && prevWs && prevWs._hasEligibleOrders && (!res.eligibleOrders || !res.eligibleOrders.length)) {
          res.eligibleOrders = prevWs.eligibleOrders;
          res._hasEligibleOrders = true;
        } else {
          res._hasEligibleOrders = !!filters.includeEligibleOrders;
        }
        res._hasCancelledSlips = !!filters.includeCancelled;
        const isUnfilteredPage1 = !filters.status && !filters.batchId && !filters.salesUserId && !filters.query && Number((res.pagination && res.pagination.page) || 1) === 1 && !(res.pagination && res.pagination.hasMore);
        res._fullActiveLoaded = isUnfilteredPage1;
        ensureDebtSearchNorms(res);
        state.debtQueryCache[qKey] = { at: Date.now(), res };
        syncDebtNavBadge(res);
        return res;
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        return { canManage: false, canDispatch: false, canSelfClaim: false, summary: {}, pagination: { page: 1, limit: 350, totalMatched: 0, totalPages: 1, hasMore: false }, batches: [], slips: [], events: [], salesUsers: [], warehouseUsers: [], eligibleOrders: [], salesSummaries: [], customerSummaries: [], _legacyFallback: true };
      }
    });
  }

  async function ensurePromoWorkspace(forceRefresh) {
    return coalescedFetch('promoWorkspace', forceRefresh, async () => {
      try {
        return await mnBackend2StaffRequest('mnPromotionGetAdminWorkspace');
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        return { notices: [], campaigns: [], windows: [], rules: [], benefits: [], _legacyFallback: true };
      }
    });
  }

  async function ensureMediaWorkspace(forceRefresh) {
    return coalescedFetch('mediaWorkspace', forceRefresh, async () => {
      try {
        return await mnBackend2StaffRequest('mnMediaList', {
          filters: {
            scope: state.mediaScopeFilter || '',
            unlinkedOnly: !!state.mediaUnlinkedOnly,
            limit: 120
          }
        });
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        return { config: { rootFolderName: 'LotusGlass_Media', folders: {} }, stats: {}, missingImageProducts: [], missingImageCategories: [], items: [], _legacyFallback: true };
      }
    });
  }

  async function ensureStaffUsers(forceRefresh) {
    if (!forceRefresh && state.cacheAt.staffUsersCache && Array.isArray(state.staffUsersCache) && cacheFresh('staffUsersCache', STALE_TTL_MS)) {
      return state.staffUsersCache;
    }
    return coalescedFetch('staffUsersCache', forceRefresh, async () => {
      try {
        const r = await mnBackend2StaffRequest('mnAuthListStaff', { filters: {} });
        return r.items || [];
      } catch (err) {
        if (!isLegacyGasErr(err)) throw err;
        state.gasOutdatedWarning = true;
        const u = state.staff && state.staff.user;
        return u ? [{ userId: u.userId || '', fullName: u.fullName || '', phone: u.phone || '', email: u.email || '', userType: u.userType || 'ADMIN', status: 'ACTIVE', roleCodes: staffRoles() }] : [];
      }
    });
  }

  async function ensureKvWorkspace(forceRefresh) {
    return coalescedFetch('kvWorkspace', forceRefresh, () => mnBackend2StaffRequest('mnKvGetWorkspace', { filters: {} }));
  }

  async function ensureOpsWorkspace(forceRefresh) {
    return coalescedFetch('opsWorkspace', forceRefresh, () => mnBackend2StaffRequest('mnOpsGetWorkspace', {}));
  }

  async function ensureOverviewOrders(forceRefresh) {
    return coalescedFetch('overviewOrdersCache', forceRefresh, () => mnBackend2StaffRequest('mnOrderList', { filters: { limit: 100, offset: 0 } }));
  }

  async function ensureStaffDefaultOrders(forceRefresh) {
    return coalescedFetch('staffOrdersCache', forceRefresh, () => mnBackend2StaffRequest('mnOrderList', { filters: { limit: 80, offset: 0 } }));
  }

  function scheduleStaffPrefetch() {
    if (state.staffPrefetched || !state.staff) return;
    state.staffPrefetched = true;
    const tasks = [];
    const isAdmin = staffHasRole('ADMIN');
    const isSales = staffHasRole('SALES');
    const isWh = staffHasRole('WAREHOUSE_DISPATCH');
    const isDriver = staffHasRole('DRIVER');
    const isAcc = staffHasRole('ACCOUNTANT');

    if (isAdmin || isSales || isWh) tasks.push(() => ensureStaffDefaultOrders());
    if (isAdmin || isSales || isWh) tasks.push(() => ensureCatalogWorkspace());
    if (isAdmin || isWh || isSales) tasks.push(() => ensureInvWorkspace());
    if (isAdmin || isSales || isAcc) tasks.push(() => ensureCrmCustomers());
    if (isAdmin || isWh) tasks.push(() => ensureDelResources());
    else if (isDriver) tasks.push(() => ensureDriverShipments());
    if (isAdmin || isAcc) tasks.push(() => ensureFinWorkspace());
    if (isAdmin || isAcc || isSales || isWh) tasks.push(() => ensureDebtWorkspace());
    if (isAdmin) {
      tasks.push(() => ensureStaffUsers());
      tasks.push(() => ensurePromoWorkspace());
      tasks.push(() => ensureMediaWorkspace());
    }
    const runner = () => runPrefetchQueue(tasks, 3);
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(runner, { timeout: 900 });
    } else {
      setTimeout(runner, 160);
    }
  }

  function scheduleCustomerPrefetch() {
    if (state.customerPrefetched || !state.customer) return;
    state.customerPrefetched = true;
    const tasks = [
      () => coalescedFetch('custCatalogCache', false, async () => {
        const r = await mnBackend2Request('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } });
        state.products = r.items || [];
        return r;
      }),
      () => coalescedFetch('custPromosCache', false, () => mnBackend2Request('mnPromotionListCustomerCampaigns', { filters: { limit: 50, offset: 0 } })),
      () => coalescedFetch('custAddressesCache', false, () => listCustomerAddresses()),
      () => coalescedFetch('custOrdersCache', false, () => listMyOrders({ limit: 50, offset: 0 })),
      () => coalescedFetch('custPointsCache', false, () => mnBackend2Request('mnFinanceGetLoyaltyBalance', {}))
    ];
    const runner = () => runPrefetchQueue(tasks, 2);
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(runner, { timeout: 900 });
    } else {
      setTimeout(runner, 180);
    }
  }

  function prefetchStaffTab(tab) {
    if (!state.staff || !tab) return;
    if (tab === 'overview') {
      if (staffHasRole('ADMIN') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH')) ensureOverviewOrders().catch(() => {});
      if (staffHasRole('ADMIN') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH')) ensureInvWorkspace().catch(() => {});
      if (staffHasRole('ADMIN') || staffHasRole('ACCOUNTANT')) ensureFinWorkspace().catch(() => {});
      if (staffHasRole('ADMIN') || staffHasRole('ACCOUNTANT') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH')) ensureDebtWorkspace().catch(() => {});
    } else if (tab === 'orders') {
      ensureStaffDefaultOrders().catch(() => {});
    } else if (tab === 'create-order') {
      ensureCatalogWorkspace().catch(() => {});
      ensureInvWorkspace().catch(() => {});
      ensureCrmCustomers().catch(() => {});
    } else if (tab === 'inventory') {
      ensureInvWorkspace().catch(() => {});
      ensureCatalogWorkspace().catch(() => {});
    } else if (tab === 'shipments') {
      if (staffHasRole('DRIVER') && !(staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH'))) ensureDriverShipments().catch(() => {});
      else ensureDelResources().catch(() => {});
    } else if (tab === 'finance') {
      ensureFinWorkspace().catch(() => {});
      ensureCrmCustomers().catch(() => {});
    } else if (tab === 'debt-handover') {
      ensureDebtWorkspace().catch(() => {});
    } else if (tab === 'catalog-admin') {
      ensureCatalogWorkspace().catch(() => {});
      ensurePromoWorkspace().catch(() => {});
      ensureMediaWorkspace().catch(() => {});
    } else if (tab === 'users') {
      ensureStaffUsers().catch(() => {});
      ensureCrmCustomers().catch(() => {});
    }
  }

  function onTabIntent(e) {
    const tEl = e.target && e.target.closest && e.target.closest('[data-staff], [data-customer], [data-action="staff-subtab"]');
    if (!tEl) return;
    if (tEl.dataset.staff && state.staff) {
      prefetchStaffTab(tEl.dataset.staff);
      return;
    }
    if (tEl.dataset.customer && state.customer) {
      const ct = tEl.dataset.customer;
      if (ct === 'catalog') coalescedFetch('custCatalogCache', false, () => mnBackend2Request('mnCatalogListProducts', { filters: { limit: 100, offset: 0 } })).catch(() => {});
      else if (ct === 'promotions') coalescedFetch('custPromosCache', false, () => mnBackend2Request('mnPromotionListCustomerCampaigns', { filters: { limit: 50, offset: 0 } })).catch(() => {});
      else if (ct === 'orders') coalescedFetch('custOrdersCache', false, () => listMyOrders({ limit: 50, offset: 0 })).catch(() => {});
      else if (ct === 'points') coalescedFetch('custPointsCache', false, () => mnBackend2Request('mnFinanceGetLoyaltyBalance', {})).catch(() => {});
      else if (ct === 'addresses' || ct === 'checkout') coalescedFetch('custAddressesCache', false, () => listCustomerAddresses()).catch(() => {});
      return;
    }
    if (tEl.dataset.action === 'staff-subtab' && state.staff) {
      const sub = tEl.dataset.subtab;
      if (sub === 'media') ensureMediaWorkspace().catch(() => {});
      else if (sub === 'promotions') ensurePromoWorkspace().catch(() => {});
    }
  }

  function buildOrderPrintHtml(order, items, recipient) {
    const rec = recipient || {};
    const addrLine = [rec.address_line, rec.ward, rec.district, rec.province].filter(Boolean).join(', ');
    return (
      '<div>' +
        '<h2>PHIẾU ĐƠN HÀNG · ' + esc(order.order_code || 'TẠM TÍNH') + '</h2>' +
        '<p>Lotus Glass · PPTANSAIGON | Ngày: ' + esc(shortDate(order.order_date || new Date().toISOString())) + '</p>' +
        '<p><strong>Khách hàng:</strong> ' + esc(rec.customer_name || rec.recipient_name || order.customer_id || '') +
        (rec.recipient_phone ? ' · <strong>SĐT:</strong> ' + esc(rec.recipient_phone) : '') + '</p>' +
        (addrLine ? '<p><strong>Giao tới:</strong> ' + esc(addrLine) + '</p>' : '') +
        (order.customer_note ? '<p><strong>Ghi chú khách:</strong> ' + esc(order.customer_note) + '</p>' : '') +
        '<table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;margin:12px 0;">' +
          '<thead><tr><th>#</th><th>SKU</th><th>Sản phẩm</th><th>ĐVT</th><th>SL</th><th>Đơn giá</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>' +
          (items || []).map((it, idx) =>
            '<tr><td>' + (idx + 1) + '</td><td>' + esc(it.sku_snapshot || it.sku || '') + '</td><td>' + esc(it.product_name_snapshot || it.productName || '') + '</td>' +
            '<td>' + esc(it.unit_snapshot || it.unitCode || '') + '</td><td>' + Number(it.quantity_ordered || it.quantity || 0) + '</td>' +
            '<td>' + money(it.unit_price != null ? it.unit_price : it.unitPrice) + '</td>' +
            '<td>' + money(it.tax_amount != null ? it.tax_amount : it.taxAmount) + '</td>' +
            '<td><strong>' + money(it.line_total != null ? it.line_total : it.lineTotal) + '</strong></td></tr>'
          ).join('') +
        '</tbody></table>' +
        '<p>Tạm tính: <strong>' + money(order.subtotal) + '</strong> · VAT: <strong>' + money(order.tax_amount != null ? order.tax_amount : order.taxTotal) + '</strong> · Phí giao: <strong>' + money(order.delivery_fee != null ? order.delivery_fee : order.deliveryFee) + '</strong></p>' +
        '<h3>Tổng thanh toán: ' + money(order.grand_total != null ? order.grand_total : order.grandTotal) + '</h3>' +
      '</div>'
    );
  }

  function buildShipmentPrintHtml(s, items, orders) {
    return (
      '<div>' +
        '<h2>LỆNH GIAO HÀNG · ' + esc(s.shipment_code || s.shipment_id) + '</h2>' +
        '<p>Trạng thái: ' + esc(s.shipment_status) + ' · Khối lượng: ' + Number(s.total_weight_kg || 0) + ' kg · Khởi hành: ' + esc(shortDate(s.actual_departure_at || s.planned_departure_at)) + '</p>' +
        '<h4>Điểm giao hàng (' + (orders || []).length + ')</h4>' +
        '<ul>' + (orders || []).map(o => {
          const rec = o.recipient || {};
          const rules = [
            rec.truck_access === true ? 'Xe tải vào được' : '',
            rec.delivery_time_note ? 'Giờ giao: ' + rec.delivery_time_note : '',
            rec.parking_notes ? 'Đỗ xe: ' + rec.parking_notes : '',
            rec.fragile_handling_note ? 'Dễ vỡ: ' + rec.fragile_handling_note : '',
            rec.access_instructions ? 'Chỉ dẫn: ' + rec.access_instructions : ''
          ].filter(Boolean);
          return '<li><strong>' + esc(o.order_code) + '</strong> — ' + esc(rec.recipient_name || '') + ' (' + esc(rec.recipient_phone || '') + ') — ' +
            esc([rec.address_line, rec.ward, rec.district, rec.province].filter(Boolean).join(', ')) +
            (rules.length ? '<br><small>' + esc(rules.join(' · ')) + '</small>' : '') + '</li>';
        }).join('') + '</ul>' +
        '<table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;margin:12px 0;">' +
          '<thead><tr><th>#</th><th>Đơn hàng · Sản phẩm</th><th>ĐVT</th><th>SL xếp xe</th><th>Đã giao</th><th>Thất bại</th><th>Trả kho</th><th>Ký nhận</th></tr></thead><tbody>' +
          (items || []).map((it, idx) =>
            '<tr><td>' + (idx + 1) + '</td><td><strong>' + esc(it.sku || it.order_item_id) + '</strong>' + (it.productName ? ' · ' + esc(it.productName) : '') + (it.orderCode ? '<br><small>' + esc(it.orderCode) + '</small>' : '') + '</td><td>' + esc(it.unit || '—') + '</td><td>' + Number(it.quantity_loaded || 0) + '</td><td>' + Number(it.quantity_delivered || 0) + '</td><td>' + Number(it.quantity_failed || 0) + '</td><td>' + Number(it.quantity_returned || 0) + '</td><td style="width:120px;"></td></tr>'
          ).join('') +
        '</tbody></table>' +
      '</div>'
    );
  }

  const POS_PRESETS_KEY = 'mn_staff_pos_presets_v1';

  function localIsoDate(d) {
    const dt = d ? new Date(d) : new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function datePresetRange(preset) {
    const now = new Date();
    if (!preset || preset === 'all') return { from: '', to: '' };
    if (preset === 'today') {
      const s = localIsoDate(now);
      return { from: s, to: s };
    }
    if (preset === 'yesterday') {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const s = localIsoDate(y);
      return { from: s, to: s };
    }
    if (preset === 'last7') {
      const f = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      return { from: localIsoDate(f), to: localIsoDate(now) };
    }
    if (preset === 'month') {
      const f = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: localIsoDate(f), to: localIsoDate(now) };
    }
    return { from: '', to: '' };
  }

  const IMPORT_TEMPLATES = {
    categories: {
      filename: 'mau-nhap-danh-muc.csv',
      headers: ['category_code', 'category_name', 'parent_code', 'description', 'image_url', 'sort_order', 'status'],
      rows: [
        ['CTG-001', 'Đồ Uống', 'NULL', 'Bộ sưu tập ly thủy tinh gia dụng Lotus Glass', 'https://product.hstatic.net/200000605565/product/223_e6b5307d236f4a04bae3547fae4dd474_compact.png', 1, 'ACTIVE'],
        ['CTG-002', 'Cốc Giải Khát', 'CTG-001', 'Cốc thủy tinh thấp & cao cho nước, trà đá', 'https://product.hstatic.net/200000605565/product/403_d92432d7113c409e93ffd445e3b92ab6_compact.png', 1, 'ACTIVE']
      ]
    },
    units: {
      filename: 'mau-nhap-don-vi-tinh.csv',
      headers: ['unit_code', 'unit_name', 'description', 'status'],
      rows: [
        ['BO', 'Bộ', 'Đơn vị bộ sản phẩm Lotus Glass (6 hoặc 12 cái)', 'ACTIVE'],
        ['CAI', 'Cái', 'Đơn vị bán lẻ từng chiếc', 'ACTIVE'],
        ['THUNG', 'Thùng', 'Đơn vị đóng thùng tiêu chuẩn', 'ACTIVE']
      ]
    },
    products: {
      filename: 'mau-nhap-san-pham-full.csv',
      headers: ['sku', 'product_name', 'category_code', 'unit_code', 'unit_price', 'weight_gram', 'volume_ml', 'carton_quantity', 'main_image_url', 'brand', 'material', 'barcode', 'length_mm', 'width_mm', 'height_mm', 'carton_weight_kg', 'description', 'is_featured', 'status'],
      rows: [
        ['VTC223-1', 'Bộ 6 cốc uống nước thủy tinh Lotus Glass VTC223', 'CTG-003', 'BO', 87000, '', 260, '', 'https://product.hstatic.net/200000605565/product/223_e6b5307d236f4a04bae3547fae4dd474_compact.png', 'Lotus Glass', 'Thủy tinh cao cấp công nghệ CH Séc', '', 77, 77, 93, '', 'Bộ 6 cốc uống nước 260ml trong suốt bền đẹp', 'TRUE', 'ACTIVE'],
        ['VTC805', 'Bộ 6 cốc uống nước thủy tinh Lotus Glass VTC805', 'CTG-003', 'BO', 146000, '', 350, '', 'https://product.hstatic.net/200000605565/product/805_07e4616b5b944820935f8b305dbbffbd_compact.png', 'Lotus Glass', 'Thủy tinh cao cấp', '', 93, 93, 96, '', 'Cốc uống sinh tố, nước giải khát 350ml', 'TRUE', 'ACTIVE'],
        ['VTC403', 'Bộ 6 cốc nước giải khát 8 cạnh cao Lotus Glass VTC403', 'CTG-004', 'BO', 156000, '', 285, '', 'https://product.hstatic.net/200000605565/product/403_d92432d7113c409e93ffd445e3b92ab6_compact.png', 'Lotus Glass', 'Thủy tinh cao cấp', '', 74.5, 74.5, 124.5, '', 'Thiết kế 8 cạnh cao sang trọng 285ml', 'FALSE', 'ACTIVE'],
        ['VTC093', 'Bộ 6 cốc bia thủy tinh có quai Lotus Glass VTC093', 'CTG-005', 'BO', 179000, '', 335, '', 'https://product.hstatic.net/200000605565/product/vtc-93_2828d7e06f8d422c82bb514bb78b5ca9_compact.png', 'Lotus Glass', 'Thủy tinh cao cấp', '', 84, 84, 110.5, '', 'Ly quai uống bia 335ml hạn chế truyền nhiệt từ tay', 'FALSE', 'ACTIVE']
      ]
    },
    prices: {
      filename: 'mau-nhap-bang-gia-bac-thang.csv',
      headers: ['sku', 'unit_price', 'min_quantity', 'max_quantity', 'price_list_code', 'unit_code', 'product_name', 'valid_from', 'valid_to', 'status'],
      rows: [
        ['VTC223-1', 87000, 1, 9, 'PL-RETAIL', 'BO', 'Bộ 6 cốc uống nước thủy tinh Lotus Glass VTC223', '2026-01-01T00:00:00Z', '', 'ACTIVE'],
        ['VTC223-1', 82000, 10, '', 'PL-RETAIL', 'BO', 'Bộ 6 cốc uống nước thủy tinh Lotus Glass VTC223', '2026-01-01T00:00:00Z', '', 'ACTIVE'],
        ['VTC805', 146000, 1, '', 'PL-RETAIL', 'BO', 'Bộ 6 cốc uống nước thủy tinh Lotus Glass VTC805', '2026-01-01T00:00:00Z', '', 'ACTIVE']
      ]
    },
    customers: {
      filename: 'mau-nhap-khach-hang.csv',
      headers: ['customer_name', 'phone', 'customer_type', 'province', 'district', 'address_line', 'tax_code', 'company_name', 'email', 'notes', 'customer_code', 'ward'],
      rows: [
        ['Nhà hàng Á Đông', '0901234567', 'HORECA', 'TP.HCM', 'Quận 1', '88 Nguyễn Huệ', '0301234567', 'Công ty TNHH Ẩm thực Á Đông', 'ketoan@adong.vn', 'Giao giờ hành chính, thang máy hàng', '', 'Phường Bến Nghé'],
        ['Cửa hàng Gia Dụng Minh Tâm', '0912345678', 'WHOLESALE', 'TP.HCM', 'Quận 6', '136 Bãi Sậy', '', '', '', 'Khách sỉ lâu năm', '', 'Phường 1']
      ]
    },
    receipts: {
      filename: 'mau-nhap-kho-sku.csv',
      headers: ['sku', 'quantity_expected', 'quantity_received', 'quantity_damaged', 'quantity_rejected', 'notes'],
      rows: [
        ['VTC223-1', 20, 20, 0, 0, 'Đủ kiện nguyên seal'],
        ['VTC805', 10, 9, 1, 0, 'Vỡ 1 bộ khi vận chuyển']
      ]
    },
    media: {
      filename: 'mau-gan-link-anh-drive.csv',
      headers: ['source_url', 'sku_or_category_code', 'role'],
      rows: [
        ['https://drive.google.com/file/d/1DriveFileIdMau0002/view', 'VTC223-1', 'MAIN'],
        ['1DriveFileIdMau0003', 'VTC805', 'MAIN']
      ]
    },
    pos_items: {
      filename: 'mau-don-pos-sku.csv',
      headers: ['sku', 'quantity'],
      rows: [
        ['VTC223-1', 12],
        ['VTC805', 6]
      ]
    },
    debt_handover: {
      filename: 'mau-ban-giao-phieu-cong-no.csv',
      headers: ['slip_code', 'slip_date', 'customer_name', 'customer_phone', 'assigned_amount', 'due_date', 'deliverer_name', 'delivery_date', 'order_code', 'notes'],
      rows: [
        ['PN-2026-001', '2026-12-01', 'Nhà hàng Á Đông', '0901234567', 3500000, '2026-12-16', 'Tài xế Minh', '2026-12-01', '', 'Khách hẹn thanh toán giữa tháng'],
        ['PN-2026-002', '2026-12-02', 'Cửa hàng Gia Dụng Minh Tâm', '0912345678', 1850000, '2026-12-17', 'Tài xế Hùng', '2026-12-02', '', 'Đã ký phiếu nợ bản cứng']
      ]
    }
  };

  function ioTemplateBarHtml(tplKey, textareaId) {
    return '<div class="mn-io-toolbar mn-span-2">' +
      '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="download-import-template" data-tpl="' + esc(tplKey) + '">📥 Tải file mẫu (.csv)</button>' +
      '<label class="mn-btn mn-outline mn-btn-sm" style="cursor:pointer;">📂 Nạp tệp CSV / TSV từ máy<input type="file" accept=".csv,.tsv,.txt" class="mn-bulk-file-load" data-target-textarea="' + esc(textareaId) + '" style="display:none;"></label>' +
    '</div>';
  }

  /** RFC-4180 CSV + TSV/semicolon/pipe parser safe for quoted commas & multiline descriptions. */
  function parseSpreadsheetMatrix(raw) {
    const text = String(raw || '').replace(/^\uFEFF/, '');
    if (!text.trim()) return [];
    const firstLine = (text.split(/\r?\n/).find(l => l.trim()) || '');
    let delim = '\t';
    if (!firstLine.includes('\t')) {
      if (firstLine.includes(',')) delim = ',';
      else if (firstLine.includes(';')) delim = ';';
      else if (firstLine.includes('|')) delim = '|';
    }
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else inQuotes = false;
        } else {
          cell += ch;
        }
        continue;
      }
      if (ch === '"' && cell.trim() === '') {
        cell = '';
        inQuotes = true;
      } else if (ch === delim) {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell.trim());
        if (row.some(v => v !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    row.push(cell.trim());
    if (row.some(v => v !== '')) rows.push(row);
    return rows;
  }

  function exportCsvFile(filename, headers, rows) {
    const cell = v => {
      const s = String(v == null ? '' : v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [headers.map(cell).join(',')].concat((rows || []).map(r => r.map(cell).join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    note('Đã xuất tệp ' + filename + ' (' + (rows || []).length + ' dòng).');
  }

  function parseBulkPairs(raw, priceMode) {
    const out = [];
    parseSpreadsheetMatrix(raw).forEach(cols => {
      let parts = cols.filter(Boolean);
      if (parts.length < 2) {
        parts = String(cols[0] || '').trim().split(/\s+/).filter(Boolean);
      }
      if (parts.length < 2) return;
      const code = String(parts[0] || '').trim().toUpperCase();
      if (!code || ['SKU', 'MÃ HÀNG'].includes(code)) return;
      let numStr = String(parts[1] || parts[parts.length - 1] || '').replace(/[^\d.,-]/g, '');
      if (priceMode) {
        numStr = numStr.replace(/[.,]/g, '');
      } else if (numStr.includes(',') && !numStr.includes('.')) {
        numStr = numStr.replace(',', '.');
      } else {
        numStr = numStr.replace(/,/g, '');
      }
      const val = Number(numStr);
      if (code && Number.isFinite(val) && val >= (priceMode ? 0 : 0.001)) {
        out.push({ code, value: val });
      }
    });
    return out;
  }

  function loadPosTemplates() {
    if (Array.isArray(state.posTemplates)) return state.posTemplates;
    try {
      const parsed = JSON.parse(localStorage.getItem(POS_PRESETS_KEY) || '[]');
      state.posTemplates = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      state.posTemplates = [];
    }
    return state.posTemplates;
  }

  function savePosTemplates() {
    try { localStorage.setItem(POS_PRESETS_KEY, JSON.stringify((state.posTemplates || []).slice(0, 30))); } catch (_) {}
  }

  async function posCloneOrderToNewTab(orderId) {
    const [d] = await Promise.all([
      mnBackend2StaffRequest('mnOrderGetDetail', { orderId }),
      ensureCatalogWorkspace(),
      ensureCrmCustomers()
    ]);
    const o = d.order || {};
    state.activeStaffTab = 'create-order';
    document.querySelectorAll('[data-staff]').forEach(x => x.classList.toggle('active', x.dataset.staff === 'create-order'));
    posAddDraftTab();
    const tab = activePosTab();
    const cust = (state.crmCustomersCache || []).find(c => c.customerId === o.customer_id);
    if (cust) await posBindCustomer(tab, cust);
    tab.items = (d.items || []).map(it => ({
      productId: it.product_id, unitId: it.unit_id, sku: it.sku_snapshot,
      productName: it.product_name_snapshot, refPrice: it.unit_price, quantity: Number(it.quantity_ordered), note: ''
    }));
    tab.customer_note = o.customer_note || '';
    savePosTabs();
    closeModal();
    await loadStaff('create-order', { keepCache: true });
    note('Đã nhân bản đơn ' + o.order_code + ' sang tab POS mới.');
  }

  function staffTabCacheKeys(tab) {
    const subCat = state.staffSubTabs.cat || 'products';
    const isDriverOnly = staffHasRole('DRIVER') && !(staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH'));
    if (tab === 'overview') {
      const keys = [];
      if (staffHasRole('ADMIN') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH')) keys.push('overviewOrdersCache', 'invWorkspace');
      if (staffHasRole('ADMIN') || staffHasRole('ACCOUNTANT')) keys.push('finWorkspace');
      if (staffHasRole('ADMIN') || staffHasRole('ACCOUNTANT') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH')) keys.push('debtWorkspace');
      return keys;
    }
    if (tab === 'orders') {
      const noFilter = !state.staffOrderFilter && !state.staffOrderSearch && !state.staffOrderFromDate && !state.staffOrderToDate;
      return noFilter ? ['staffOrdersCache'] : [];
    }
    if (tab === 'create-order') return ['catalogWorkspace', 'invWorkspace', 'crmCustomersCache'];
    if (tab === 'inventory') return ['invWorkspace', 'catalogWorkspace'];
    if (tab === 'shipments') return [isDriverOnly ? 'driverShipmentsCache' : 'delResources'];
    if (tab === 'finance') return ['finWorkspace', 'crmCustomersCache'];
    if (tab === 'debt-handover') return ['debtWorkspace'];
    if (tab === 'catalog-admin') {
      const keys = ['catalogWorkspace'];
      if (subCat === 'promotions') keys.push('promoWorkspace');
      if (subCat === 'media') keys.push('mediaWorkspace');
      return keys;
    }
    if (tab === 'operations') return ['opsWorkspace'];
    if (tab === 'users') {
      const subSys = state.staffSubTabs.sys || 'staff';
      if (subSys === 'kiotviet') return ['kvWorkspace', 'crmCustomersCache'];
      if (subSys === 'snapshots') return ['staffUsersCache', 'crmCustomersCache', 'opsWorkspace'];
      return ['staffUsersCache', 'crmCustomersCache'];
    }
    return [];
  }

  async function renderStaffTabBody(tab, p, seq, forceFetch) {
    if (tab === 'overview') await renderStaffOverviewTab(p, seq, !forceFetch);
    else if (tab === 'orders') await renderStaffOrdersTab(p, seq, forceFetch);
    else if (tab === 'create-order') await renderStaffPosTab(p, seq, !forceFetch);
    else if (tab === 'inventory') await renderStaffInventoryTab(p, seq, !forceFetch);
    else if (tab === 'shipments') await renderStaffShipmentsTab(p, seq, !forceFetch);
    else if (tab === 'finance') await renderStaffFinanceTab(p, seq, !forceFetch);
    else if (tab === 'debt-handover') await renderStaffDebtHandoverTab(p, seq, !forceFetch);
    else if (tab === 'operations') await renderStaffOperationsTab(p, seq, !forceFetch);
    else if (tab === 'catalog-admin') await renderStaffCatalogAdminTab(p, seq, !forceFetch);
    else if (tab === 'users') await renderStaffAdminTab(p, seq, !forceFetch);
  }

  function staffSkeletonHtml() {
    return '<div class="mn-sk-grid">' +
      [1, 2, 3, 4].map(() => '<div class="mn-sk-card"><div class="mn-sk-line" style="width:45%;"></div><div class="mn-sk-line" style="height:26px;width:70%;"></div></div>').join('') +
      '</div><div class="mn-sk-card"><div class="mn-sk-line" style="width:90%;"></div><div class="mn-sk-line" style="width:75%;"></div><div class="mn-sk-line" style="width:82%;"></div></div>';
  }

  async function loadStaff(tab, opts = {}) {
    if (!opts || !opts.preserveModal) closeModal();
    const force = !!(opts && opts.forceRefresh);
    const keepCache = !!(opts && opts.keepCache);
    const seq = ++state.staffLoadSeq;
    state.activeStaffTab = tab;
    if (force) state.gasOutdatedWarning = false;
    const p = $('#mn-staff-panel');
    if (!p) return;

    const reqKeys = staffTabCacheKeys(tab);
    const allCached = !force && reqKeys.length > 0 && reqKeys.every(k => Boolean(state.cacheAt[k]));
    const anyStale = reqKeys.some(k => !cacheFresh(k, FRESH_TTL_MS));
    const domSnap = keepCache ? capturePanelScroll(p) : null;
    document.querySelectorAll('[data-staff]').forEach(x => x.classList.toggle('active', x.dataset.staff === tab));

    if (!allCached && !keepCache) {
      p.innerHTML = staffSkeletonHtml();
    }

    try {
      await renderStaffTabBody(tab, p, seq, force);
      if (domSnap && seq === state.staffLoadSeq) restorePanelScroll(p, domSnap);
      if (seq === state.staffLoadSeq && state.gasOutdatedWarning && !p.querySelector('.mn-warn-banner')) {
        p.insertAdjacentHTML('afterbegin', legacyWarnBannerHtml());
      }
      if (seq === state.staffLoadSeq && allCached && anyStale && !opts.silentRevalidate) {
        setSyncPill('↻ Đồng bộ nền…', true);
        Promise.allSettled(reqKeys.map(refreshSingleTabCache)).then(async () => {
          setSyncPill('✓ Đã đồng bộ', false);
          if (seq === state.staffLoadSeq && state.activeStaffTab === tab && !userBusyTyping()) {
            const bgSnap = capturePanelScroll(p);
            await renderStaffTabBody(tab, p, seq, false);
            if (seq === state.staffLoadSeq) restorePanelScroll(p, bgSnap);
          }
        }).catch(() => setSyncPill('', false));
      } else {
        setSyncPill('', false);
      }
      scheduleStaffPrefetch();
    } catch (err) {
      setSyncPill('', false);
      if (seq === state.staffLoadSeq && !handleUnauthorized(err)) p.innerHTML = '<div class="mn-error">' + esc(err.message) + '</div>';
    }
  }

  // ==================== STAFF TAB 0: OVERVIEW & REPORTS ====================

  async function renderStaffOverviewTab(p, seq = state.staffLoadSeq, keepCache = false) {
    const canOrders = staffHasRole('ADMIN') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH');
    const canInv = staffHasRole('ADMIN') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH');
    const canFin = staffHasRole('ADMIN') || staffHasRole('ACCOUNTANT');
    const canDebt = staffHasRole('ADMIN') || staffHasRole('ACCOUNTANT') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH');
    const todayStr = localIsoDate(new Date());

    const [ordRes, invRes, finRes, debtRes] = await Promise.allSettled([
      canOrders ? ensureOverviewOrders(!keepCache) : Promise.resolve({ items: [] }),
      canInv ? ensureInvWorkspace(!keepCache) : Promise.resolve(null),
      canFin ? ensureFinWorkspace(!keepCache) : Promise.resolve(null),
      canDebt ? ensureDebtWorkspace(!keepCache) : Promise.resolve(null)
    ]);
    if (seq !== state.staffLoadSeq) return;

    const orders = (ordRes.status === 'fulfilled' && ordRes.value && ordRes.value.items) || [];
    const inv = (invRes.status === 'fulfilled' && invRes.value) || null;
    const fin = (finRes.status === 'fulfilled' && finRes.value) || null;
    const debt = (debtRes.status === 'fulfilled' && debtRes.value) || null;
    const dSum = (debt && debt.summary) || {};

    const nonCancelled = orders.filter(o => o.fulfillment_status !== 'CANCELLED');
    const todayOrders = nonCancelled.filter(o => String(o.order_date || '').slice(0, 10) === todayStr);
    const todayRevenue = todayOrders.reduce((s, o) => s + Number(o.grand_total || 0), 0);
    const draftOrders = orders.filter(o => o.fulfillment_status === 'DRAFT');
    const lowStock = inv ? (inv.balances || []).filter(b => Number(b.available) <= 5) : [];
    const pendVat = fin ? (fin.vatRequests || []).filter(v => v.requestStatus === 'PENDING') : [];
    const unallocRcts = fin ? (fin.receipts || []).filter(r => r.receiptStatus === 'CONFIRMED' && Number(r.remainingAmount) > 0) : [];

    const byStatus = {};
    orders.forEach(o => {
      const k = o.fulfillment_status || 'UNKNOWN';
      if (!byStatus[k]) byStatus[k] = { count: 0, total: 0 };
      byStatus[k].count += 1;
      byStatus[k].total += Number(o.grand_total || 0);
    });
    window.__mnLastOverviewReport = { orders, byStatus, lowStock };

    const invBalances = inv ? (inv.balances || []) : [];
    const healthyStockPct = invBalances.length ? Math.round(((invBalances.length - lowStock.length) / invBalances.length) * 100) : 100;
    const orderConfirmPct = nonCancelled.length ? Math.round(((nonCancelled.length - draftOrders.length) / nonCancelled.length) * 100) : 100;
    const debtAssignedTotal = Number(dSum.totalAssignedAmount || 0);
    const debtCollectedPct = debtAssignedTotal > 0 ? Math.min(100, Math.round(((debtAssignedTotal - Number(dSum.totalRemainingAmount || 0)) / debtAssignedTotal) * 100)) : 100;

    p.innerHTML =
      kpiStrip([
        { label: 'Doanh số hôm nay (' + todayOrders.length + ' đơn)', value: money(todayRevenue) },
        { label: 'Đơn chờ duyệt (DRAFT)', value: draftOrders.length },
        { label: 'SKU sắp hết / âm tồn (≤5)', value: lowStock.length },
        { label: canFin ? 'VAT chờ duyệt · Phiếu dư' : 'Tổng đơn gần nhất', value: canFin ? (pendVat.length + ' VAT · ' + unallocRcts.length + ' PT') : orders.length }
      ]) +
      '<div class="mn-bullet-grid" role="region" aria-label="Chỉ số hiệu suất vận hành (Bullet KPIs)">' +
        '<div class="mn-bullet-card">' +
          '<div class="mn-bullet-head"><span>Tỷ lệ đơn đã duyệt xử lý</span><strong>' + orderConfirmPct + '%</strong></div>' +
          '<div class="mn-bullet-meta">' + (nonCancelled.length - draftOrders.length) + ' / ' + nonCancelled.length + ' đơn hợp lệ · Mục tiêu: 95%</div>' +
          '<div class="mn-bullet-track" role="progressbar" aria-valuenow="' + orderConfirmPct + '" aria-valuemin="0" aria-valuemax="100"><div class="mn-bullet-fill' + (orderConfirmPct < 80 ? ' is-warn' : '') + '" style="width:' + orderConfirmPct + '%"></div><span class="mn-bullet-marker" style="left:95%" title="Mục tiêu 95%"></span></div>' +
        '</div>' +
        (canInv ? '<div class="mn-bullet-card">' +
          '<div class="mn-bullet-head"><span>Độ phủ SKU đủ tồn an toàn (>5)</span><strong>' + healthyStockPct + '%</strong></div>' +
          '<div class="mn-bullet-meta">' + (invBalances.length - lowStock.length) + ' / ' + invBalances.length + ' dòng tồn · Cảnh báo: ' + lowStock.length + ' SKU</div>' +
          '<div class="mn-bullet-track" role="progressbar" aria-valuenow="' + healthyStockPct + '" aria-valuemin="0" aria-valuemax="100"><div class="mn-bullet-fill' + (healthyStockPct < 75 ? ' is-bad' : (healthyStockPct < 90 ? ' is-warn' : '')) + '" style="width:' + healthyStockPct + '%"></div><span class="mn-bullet-marker" style="left:90%" title="Ngưỡng an toàn 90%"></span></div>' +
        '</div>' : '') +
        (canDebt ? '<div class="mn-bullet-card">' +
          '<div class="mn-bullet-head"><span>Tiến độ thu hồi phiếu nợ bàn giao</span><strong>' + debtCollectedPct + '%</strong></div>' +
          '<div class="mn-bullet-meta">Còn phải thu: ' + money(dSum.totalRemainingAmount || 0) + ' · Quá hạn: ' + Number(dSum.overdueSlips || 0) + ' phiếu</div>' +
          '<div class="mn-bullet-track" role="progressbar" aria-valuenow="' + debtCollectedPct + '" aria-valuemin="0" aria-valuemax="100"><div class="mn-bullet-fill' + (Number(dSum.overdueSlips || 0) > 0 ? ' is-warn' : '') + '" style="width:' + debtCollectedPct + '%"></div><span class="mn-bullet-marker" style="left:85%" title="Mục tiêu thu hồi 85%"></span></div>' +
        '</div>' : '') +
      '</div>' +
      '<div class="mn-panel-title">' +
        '<div><h3>Tổng quan vận hành &amp; Báo cáo nhanh</h3><p>Theo dõi nhanh đơn cần duyệt, cảnh báo tồn kho và phân tích cuối ngày chuẩn KiotViet</p></div>' +
        '<div class="mn-actions-row">' +
          '<button type="button" class="mn-btn mn-outline" data-action="overview-export-csv">' + mnIcon('download') + 'Xuất báo cáo CSV</button>' +
          (canDebt ? '<button type="button" class="mn-btn mn-outline" data-staff="debt-handover">' + mnIcon('clipboard') + 'Phiếu nợ bàn giao' + (dSum.pendingAcceptSlips ? ' (' + dSum.pendingAcceptSlips + ' chờ nhận)' : '') + '</button>' : '') +
          (staffHasRole('ADMIN') || staffHasRole('SALES') ? '<button type="button" class="mn-btn mn-primary" data-staff="create-order">' + mnIcon('zap') + 'Mở POS bán hàng</button>' : '') +
        '</div>' +
      '</div>' +
      (canDebt && (dSum.totalSlips > 0 || dSum.pendingAcceptSlips > 0)
        ? '<div class="mn-debt-alert-banner mn-mb">' +
            '<div>' +
              '<strong>📋 Theo dõi Phiếu Công Nợ Bàn Giao' + (debt && debt.canManage ? ' (Toàn hệ thống)' : ' (Phụ trách của bạn)') + '</strong>' +
              '<div class="mn-meta-row">' +
                '<span>Chờ xác nhận nhận: <strong>' + Number(dSum.pendingAcceptSlips || 0) + ' phiếu</strong></span>' +
                '<span>Còn phải thu: <strong>' + money(dSum.totalRemainingAmount || 0) + '</strong></span>' +
                '<span>Quá hạn: <strong style="color:#b91c1c;">' + Number(dSum.overdueSlips || 0) + ' phiếu (' + money(dSum.overdueAmount || 0) + ')</strong></span>' +
                '<span>Hẹn thu hôm nay: <strong>' + Number(dSum.dueTodaySlips || 0) + '</strong></span>' +
                '<span>Chờ KT duyệt thu: <strong>' + Number(dSum.pendingSubmitSlips || 0) + '</strong></span>' +
              '</div>' +
            '</div>' +
            '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-staff="debt-handover">Mở quản lý phiếu nợ →</button>' +
          '</div>'
        : '') +
      '<div class="mn-panel-grid">' +
        '<div>' +
          '<h4>Đơn hàng chờ xác nhận (' + draftOrders.length + ')</h4>' +
          (draftOrders.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Tổng</th><th>Thao tác</th></tr></thead><tbody>' +
              draftOrders.slice(0, 12).map(o =>
                '<tr><td><button type="button" class="mn-link" data-action="staff-order-detail" data-id="' + esc(o.sales_order_id) + '">' + esc(o.order_code) + '</button></td>' +
                '<td>' + esc(o.customer_name || '—') + '</td><td><strong>' + money(o.grand_total) + '</strong></td>' +
                '<td><button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="overview-quick-confirm" data-id="' + esc(o.sales_order_id) + '">✓ Duyệt</button></td></tr>'
              ).join('') + '</tbody></table></div>'
            : '<p class="mn-muted">Không có đơn DRAFT chờ duyệt.</p>') +
        '</div>' +
        '<div>' +
          '<h4>Thống kê đơn hàng theo trạng thái</h4>' +
          '<div class="mn-table-wrap"><table><thead><tr><th>Trạng thái</th><th>Số đơn</th><th>Tổng giá trị</th></tr></thead><tbody>' +
          Object.keys(byStatus).map(k =>
            '<tr><td>' + statusBadge(k) + '</td><td>' + byStatus[k].count + '</td><td><strong>' + money(byStatus[k].total) + '</strong></td></tr>'
          ).join('') + '</tbody></table></div>' +
        '</div>' +
      '</div>' +
      (lowStock.length
        ? '<h4 class="mn-mt">Cảnh báo hàng sắp hết tồn tại kho (' + lowStock.length + ')</h4>' +
          '<div class="mn-table-wrap"><table><thead><tr><th>Kho</th><th>SKU</th><th>Sản phẩm</th><th>Tồn thực</th><th>Khả dụng</th></tr></thead><tbody>' +
          lowStock.slice(0, 20).map(b =>
            '<tr><td>' + esc(b.warehouseCode) + '</td><td><strong>' + esc(b.sku) + '</strong></td><td>' + esc(b.productName) + '</td><td>' + Number(b.onHand) + '</td><td>' + statusBadge(Number(b.available) <= 0 ? 'OUT' : 'LOW') + ' <strong>' + Number(b.available) + '</strong></td></tr>'
          ).join('') + '</tbody></table></div>'
        : '');
  }

  // ==================== STAFF TAB 1: ORDERS ====================

  async function renderStaffOrdersTab(p, seq = state.staffLoadSeq, forceFetch = false) {
    const filters = { limit: 80, offset: 0 };
    if (state.staffOrderFilter) filters.fulfillment_status = state.staffOrderFilter;
    if (state.staffOrderSearch) filters.search = state.staffOrderSearch;
    if (state.staffOrderFromDate) filters.from_date = state.staffOrderFromDate;
    if (state.staffOrderToDate) filters.to_date = state.staffOrderToDate;
    const isDefaultQuery = !filters.fulfillment_status && !filters.search && !filters.from_date && !filters.to_date;
    const r = isDefaultQuery
      ? await ensureStaffDefaultOrders(forceFetch)
      : await mnBackend2StaffRequest('mnOrderList', { filters });
    if (seq !== state.staffLoadSeq) return;
    const a = (r && r.items) || [];
    state.lastOrdersList = a;
    const validIds = new Set(a.map(x => String(x.sales_order_id)));
    state.selectedOrderIds = (state.selectedOrderIds || []).filter(id => validIds.has(String(id)));
    const selSet = new Set(state.selectedOrderIds);
    const draftCnt = a.filter(x => x.fulfillment_status === 'DRAFT').length;
    const transitCnt = a.filter(x => x.fulfillment_status === 'IN_TRANSIT').length;
    const activeSum = a.filter(x => x.fulfillment_status !== 'CANCELLED').reduce((s, x) => s + Number(x.grand_total || 0), 0);

    const statuses = ['', 'DRAFT', 'CONFIRMED', 'WAITING_INBOUND', 'PARTIALLY_ALLOCATED', 'ALLOCATED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];
    const datePills = [
      { id: '', label: 'Toàn thời gian' },
      { id: 'today', label: 'Hôm nay' },
      { id: 'yesterday', label: 'Hôm qua' },
      { id: 'last7', label: '7 ngày' },
      { id: 'month', label: 'Tháng này' }
    ];
    p.innerHTML =
      kpiStrip([
        { label: 'Tổng đơn theo bộ lọc', value: Number(r.total || a.length) },
        { label: 'Chờ xác nhận (DRAFT)', value: draftCnt },
        { label: 'Đang giao (IN_TRANSIT)', value: transitCnt },
        { label: 'Doanh số đang hiển thị', value: money(activeSum) }
      ]) +
      '<div class="mn-panel-title">' +
        '<div><h3>Quản lý đơn hàng (' + Number(r.total || 0) + ')</h3><p>Lọc theo thời gian, trạng thái, tìm theo mã/tên/SĐT, thao tác hàng loạt &amp; xuất Excel CSV</p></div>' +
        '<div class="mn-filter-bar">' +
          '<input id="mn-staff-order-from" type="date" value="' + esc(state.staffOrderFromDate) + '" title="Từ ngày">' +
          '<input id="mn-staff-order-to" type="date" value="' + esc(state.staffOrderToDate) + '" title="Đến ngày">' +
          '<input id="mn-staff-order-search" class="mn-search" type="search" value="' + esc(state.staffOrderSearch) + '" placeholder="Tìm mã đơn, tên khách, SĐT…">' +
          '<button type="button" class="mn-btn mn-outline" data-action="staff-filter-orders">Tìm</button>' +
          '<button type="button" class="mn-btn mn-outline" data-action="orders-export-csv">📥 Xuất CSV</button>' +
          (staffHasRole('ADMIN') || staffHasRole('SALES') ? '<button type="button" class="mn-btn mn-primary" data-staff="create-order">+ Tạo đơn POS</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="mn-chip-bar" style="margin-bottom:8px;">' +
        '<span style="font-size:12px;font-weight:700;color:var(--mn-muted);">Thời gian:</span>' +
        datePills.map(dp => '<button type="button" class="mn-chip-sm' + (state.staffOrderDatePreset === dp.id ? ' active' : '') + '" data-action="staff-order-date-pill" data-preset="' + esc(dp.id) + '">' + esc(dp.label) + '</button>').join('') +
      '</div>' +
      '<div class="mn-subnav-pills">' + statuses.map(s =>
        '<button type="button" class="' + (state.staffOrderFilter === s ? 'active' : '') + '" data-action="staff-order-status-pill" data-status="' + esc(s) + '">' + esc(s || 'Tất cả') + '</button>'
      ).join('') + '</div>' +
      (selSet.size
        ? '<div class="mn-bulk-bar">' +
            '<strong>Đã chọn ' + selSet.size + ' đơn hàng</strong>' +
            '<div class="mn-row-actions">' +
              ((staffHasRole('ADMIN') || staffHasRole('SALES')) ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="orders-bulk-confirm">✓ Duyệt các đơn DRAFT</button>' : '') +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="orders-bulk-export">📥 Xuất CSV đã chọn</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="orders-bulk-print">🖨 In các đơn đã chọn</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="orders-bulk-clear">Bỏ chọn</button>' +
            '</div>' +
          '</div>'
        : '') +
      (a.length
        ? '<div class="mn-table-wrap"><table><thead><tr><th><input type="checkbox" id="mn-orders-check-all"' + (a.length && selSet.size === a.length ? ' checked' : '') + '></th><th>Mã đơn · Nguồn</th><th>Khách hàng</th><th>Ngày đặt · Hẹn giao</th><th>SL</th><th>Hoàn tất · Giao vận</th><th>Thanh toán · Đã thu</th><th>Tổng tiền</th><th>Thao tác nhanh</th></tr></thead><tbody>' +
          a.map(x => {
            const canQConfirm = (staffHasRole('ADMIN') || staffHasRole('SALES')) && x.fulfillment_status === 'DRAFT';
            const canQCancel = (staffHasRole('ADMIN') || staffHasRole('SALES')) && ['DRAFT', 'CONFIRMED'].includes(String(x.fulfillment_status));
            const canCopy = staffHasRole('ADMIN') || staffHasRole('SALES');
            return (
              '<tr>' +
                '<td><input type="checkbox" class="mn-order-chk" value="' + esc(x.sales_order_id) + '"' + (selSet.has(String(x.sales_order_id)) ? ' checked' : '') + '></td>' +
                '<td><button type="button" class="mn-link" data-action="staff-order-detail" data-id="' + esc(x.sales_order_id) + '">' + esc(x.order_code) + '</button>' + (x.order_source ? '<br><small class="mn-muted">' + esc(x.order_source) + '</small>' : '') + '</td>' +
                '<td><strong>' + esc(x.customer_name || '—') + '</strong>' + (x.recipient_phone ? '<br><small>' + esc(x.recipient_phone) + '</small>' : '') + '</td>' +
                '<td>' + esc(shortDate(x.order_date)) + (x.requested_delivery_at ? '<br><small>Hẹn: ' + esc(shortDate(x.requested_delivery_at)) + '</small>' : '') + '</td>' +
                '<td>' + Number(x.item_count || 0) + '</td>' +
                '<td>' + statusBadge(x.fulfillment_status) + (x.delivery_status ? '<br>' + statusBadge(x.delivery_status) : '') + (x.cancel_reason ? '<br><small style="color:#b91c1c;">' + esc(x.cancel_reason) + '</small>' : '') + '</td>' +
                '<td>' + statusBadge(x.payment_status) + (Number(x.paid_amount_cache || 0) > 0 ? '<br><small>Thu: ' + money(x.paid_amount_cache) + '</small>' : '') + '</td>' +
                '<td><strong>' + money(x.grand_total) + '</strong></td>' +
                '<td><div class="mn-row-actions">' +
                  '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="staff-order-detail" data-id="' + esc(x.sales_order_id) + '">Chi tiết</button>' +
                  (canCopy ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="pos-copy-order" data-id="' + esc(x.sales_order_id) + '">Nhân bản</button>' : '') +
                  (canQConfirm ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="staff-order-confirm-list" data-id="' + esc(x.sales_order_id) + '">✓ Duyệt</button>' : '') +
                  (canQCancel ? '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="staff-order-cancel-list" data-id="' + esc(x.sales_order_id) + '">Hủy</button>' : '') +
                '</div></td>' +
              '</tr>'
            );
          }).join('') + '</tbody></table></div>'
        : '<p class="mn-empty">Không có đơn hàng phù hợp trong phạm vi được cấp.</p>');
  }

  async function mnLoadStaffOrderDetail(orderId) {
    state.currentOrderId = orderId;
    const p = $('#mn-staff-panel');
    const r = await mnBackend2StaffRequest('mnOrderGetDetail', { orderId });
    const o = r.order || {}, items = r.items || [], events = r.events || [], allocs = r.allocations || [], ships = r.shipments || [], rcAllocs = r.receiptAllocations || [], debtSlips = r.debtHandoverSlips || [], vat = r.vatRequest || null;
    const orderRemDebt = Math.max(0, Number(o.grand_total || 0) - Number(o.paid_amount_cache || 0));
    const hasOpenDebtSlip = debtSlips.some(s => !['CANCELLED', 'RETURNED', 'SETTLED'].includes(String(s.slipStatus)));
    const canHandoverThisOrder = !['DRAFT', 'CANCELLED'].includes(String(o.fulfillment_status)) && orderRemDebt > 0 && !hasOpenDebtSlip && (staffHasRole('ADMIN') || staffHasRole('ACCOUNTANT') || staffHasRole('WAREHOUSE_DISPATCH'));
    const canSelfClaimThisOrder = !['DRAFT', 'CANCELLED'].includes(String(o.fulfillment_status)) && orderRemDebt > 0 && !hasOpenDebtSlip && staffHasRole('SALES');
    let recipient = {}, feeSnap = {};
    try { recipient = JSON.parse(o.recipient_snapshot_json || '{}'); } catch (_) {}
    try { feeSnap = JSON.parse(o.delivery_fee_snapshot_json || '{}'); } catch (_) {}
    const whs = (staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH')) ? await ensureWarehouses() : [];

    const canConfirm = (staffHasRole('ADMIN') || staffHasRole('SALES')) && String(o.fulfillment_status) === 'DRAFT';
    const canCancel = (staffHasRole('ADMIN') || staffHasRole('SALES')) && ['DRAFT', 'CONFIRMED'].includes(String(o.fulfillment_status));
    const canAllocate = (staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH')) && ['CONFIRMED', 'WAITING_INBOUND', 'PARTIALLY_ALLOCATED'].includes(String(o.fulfillment_status));
    const canRelease = (staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH')) && ['PARTIALLY_ALLOCATED', 'ALLOCATED', 'WAITING_INBOUND'].includes(String(o.fulfillment_status));
    const canVatCreate = (staffHasRole('ADMIN') || staffHasRole('SALES')) && String(o.fulfillment_status) !== 'CANCELLED' && (!vat || vat.requestStatus === 'REJECTED' || vat.requestStatus === 'CANCELLED');

    window.__mnLastPrintOrder = { order: o, items, recipient };
    p.innerHTML =
      '<div class="mn-panel-title">' +
        '<div><button type="button" class="mn-link" data-staff="orders">← Danh sách đơn</button>' +
        '<h3>Đơn hàng ' + esc(o.order_code) + ' ' + statusBadge(o.fulfillment_status) + '</h3></div>' +
        '<div class="mn-actions-row">' +
          '<button type="button" class="mn-btn mn-outline" data-action="copy-staff-order">📋 Copy đơn (Zalo)</button>' +
          '<button type="button" class="mn-btn mn-outline" data-action="print-last-order">🖨 In phiếu</button>' +
          ((staffHasRole('ADMIN') || staffHasRole('SALES')) ? '<button type="button" class="mn-btn mn-outline" data-action="pos-copy-order" data-id="' + esc(o.sales_order_id) + '">📋 Nhân bản sang POS</button>' : '') +
          (canConfirm ? '<button type="button" class="mn-btn mn-primary" data-action="staff-order-confirm" data-id="' + esc(o.sales_order_id) + '">✓ Xác nhận đơn</button>' : '') +
          (canCancel ? '<button type="button" class="mn-btn mn-danger" data-action="staff-order-cancel" data-id="' + esc(o.sales_order_id) + '">✕ Hủy đơn</button>' : '') +
          (canRelease ? '<button type="button" class="mn-btn mn-outline" data-action="staff-order-release" data-id="' + esc(o.sales_order_id) + '">Giải phóng giữ chỗ</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="mn-address">' +
        '<p><strong>Khách hàng:</strong> ' + esc(recipient.customer_name || o.customer_id) + ' · <strong>Người nhận:</strong> ' + esc(recipient.recipient_name || '—') + ' (' + esc(recipient.recipient_phone || '') + ')</p>' +
        '<p><strong>Địa chỉ giao:</strong> ' + esc([recipient.address_line, recipient.ward, recipient.district, recipient.province].filter(Boolean).join(', ') || '—') + '</p>' +
        ([recipient.truck_access === true ? 'Xe tải tiếp cận được' : '', recipient.delivery_time_note, recipient.parking_notes, recipient.fragile_handling_note, recipient.access_instructions].filter(Boolean).length
          ? '<p><strong>Điều kiện giao:</strong> ' + esc([recipient.truck_access === true ? 'Xe tải tiếp cận được' : '', recipient.delivery_time_note, recipient.parking_notes, recipient.fragile_handling_note, recipient.access_instructions].filter(Boolean).join(' · ')) + '</p>'
          : '') +
        '<p>Ngày đặt: ' + esc(shortDate(o.order_date)) + ' · Nguồn: ' + esc(o.order_source || '') + (o.requested_delivery_at ? ' · Hẹn giao: ' + esc(shortDate(o.requested_delivery_at)) : '') + (o.confirmed_at ? ' · Xác nhận: ' + esc(shortDate(o.confirmed_at)) : '') + ' · TT: ' + statusBadge(o.payment_status) + ' · Giao: ' + statusBadge(o.delivery_status) + '</p>' +
        (o.cancelled_at || o.cancel_reason ? '<p style="color:#b91c1c;"><strong>Hủy đơn' + (o.cancelled_at ? ' (' + esc(shortDate(o.cancelled_at)) + ')' : '') + ':</strong> ' + esc(o.cancel_reason || '—') + '</p>' : '') +
        '<p>Tạm tính: ' + money(o.subtotal) + (Number(o.discount_amount || 0) > 0 ? ' · Chiết khấu: -' + money(o.discount_amount) : '') + ' · VAT: ' + money(o.tax_amount) + ' · Phí giao: ' + money(o.delivery_fee) + (feeSnap.ruleName ? ' <small>(' + esc(feeSnap.ruleName) + (feeSnap.zoneCode ? ' · ' + esc(feeSnap.zoneCode) : '') + ')</small>' : '') + ' · <strong>Tổng: ' + money(o.grand_total) + '</strong> (Đã thu: ' + money(o.paid_amount_cache) + ')</p>' +
        (o.customer_note ? '<p><strong>Ghi chú khách:</strong> ' + esc(o.customer_note) + '</p>' : '') +
        (o.internal_note ? '<p><strong>Ghi chú nội bộ:</strong> ' + esc(o.internal_note) + '</p>' : '') +
      '</div>' +
      (canAllocate
        ? '<form class="mn-form-grid mn-mt" data-form="order-allocate-stock">' +
            '<h4 class="mn-span-2">Phân bổ tồn kho FIFO cho đơn hàng</h4>' +
            '<input type="hidden" name="orderId" value="' + esc(o.sales_order_id) + '">' +
            '<label>Chọn kho xuất hàng<select name="warehouseId" required>' +
              optHtml(whs, 'warehouseId', w => w.warehouseCode + ' · ' + w.warehouseName) +
            '</select></label>' +
            '<button class="mn-btn mn-primary" type="submit"' + (!whs.length ? ' disabled' : '') + '>Phân bổ hàng từ kho</button>' +
          '</form>'
        : '') +
      '<h4 class="mn-mt">Chi tiết dòng hàng (' + items.length + ')</h4>' +
      '<div class="mn-table-wrap"><table><thead><tr><th>SKU · KV</th><th>Sản phẩm</th><th>Đặt / XN / Giao / Trả</th><th>Đơn giá · CK</th><th>VAT</th><th>Thành tiền</th><th>Trạng thái</th></tr></thead><tbody>' +
      items.map(x =>
        '<tr><td>' + esc(x.sku_snapshot) + (x.kv_reference_sku ? '<br><small class="mn-muted">KV: ' + esc(x.kv_reference_sku) + '</small>' : '') + '</td><td>' + esc(x.product_name_snapshot) + ' (' + esc(x.unit_snapshot) + ')</td>' +
        '<td>' + Number(x.quantity_ordered) + ' / ' + Number(x.quantity_confirmed || 0) + ' / ' + Number(x.quantity_delivered || 0) + (Number(x.quantity_returned || 0) > 0 ? ' / Trả ' + Number(x.quantity_returned) : '') + '</td>' +
        '<td>' + money(x.unit_price) + (Number(x.discount_amount || 0) > 0 ? '<br><small>-' + money(x.discount_amount) + '</small>' : '') + '</td><td>' + Number(x.tax_rate || 0) + '%</td><td><strong>' + money(x.line_total) + '</strong></td>' +
        '<td>' + statusBadge(x.line_status) + '</td></tr>'
      ).join('') + '</tbody></table></div>' +
      (allocs.length
        ? '<h4 class="mn-mt">Phân bổ tồn kho liên kết (' + allocs.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Kho</th><th>Phiếu nhập</th><th>Sản phẩm</th><th>Giữ chỗ</th><th>Đã xuất</th><th>Giải phóng</th><th>Trạng thái</th></tr></thead><tbody>' +
          allocs.map(al => '<tr><td>' + esc(al.warehouseCode + ' · ' + al.warehouseName) + '</td><td>' + esc(al.receiptCode) + '</td><td>' + esc(al.sku + ' · ' + al.productName) + '</td><td>' + Number(al.quantityAllocated) + '</td><td>' + Number(al.quantityFulfilled) + '</td><td>' + Number(al.quantityReleased) + '</td><td>' + statusBadge(al.allocationStatus) + '</td></tr>').join('') +
          '</tbody></table></div>'
        : '') +
      (ships.length
        ? '<h4 class="mn-mt">Chuyến giao vận (' + ships.length + ')</h4><div class="mn-address-list">' +
          ships.map(s => '<article class="mn-address"><strong><button type="button" class="mn-link" data-action="shipment-track" data-id="' + esc(s.shipmentId) + '">' + esc(s.shipmentCode) + '</button></strong> ' + statusBadge(s.shipmentStatus) +
            '<p>Xe: ' + esc(s.vehicleCode + (s.licensePlate ? ' (' + s.licensePlate + ')' : '')) + ' · Tài xế: ' + esc(s.driverName || '—') + (s.driverPhone ? ' (' + s.driverPhone + ')' : '') + '</p></article>').join('') +
          '</div>'
        : '') +
      (rcAllocs.length
        ? '<h4 class="mn-mt">Phiếu thu đã phân bổ (' + rcAllocs.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Mã phiếu thu</th><th>Phương thức</th><th>Số tiền</th><th>Ngày PB</th><th>Trạng thái</th></tr></thead><tbody>' +
          rcAllocs.map(ra => '<tr><td><strong>' + esc(ra.receiptCode) + '</strong></td><td>' + esc(ra.paymentMethod) + '</td><td><strong>' + money(ra.allocatedAmount) + '</strong></td><td>' + esc(shortDate(ra.allocatedAt)) + '</td><td>' + statusBadge(ra.status) + '</td></tr>').join('') +
          '</tbody></table></div>'
        : '') +
      '<h4 class="mn-mt">📋 Phiếu bàn giao công nợ liên kết (' + debtSlips.length + ')</h4>' +
      (debtSlips.length
        ? '<div class="mn-table-wrap"><table><thead><tr><th>Phiếu · Đợt</th><th>Sale giữ phiếu · Nguồn</th><th>Bàn giao · Đã thu · Còn</th><th>Hạn · Hẹn trả</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
          debtSlips.map(ds =>
            '<tr><td><strong>#' + esc(ds.slipCode) + '</strong><br><small>' + esc(ds.batchCode) + '</small></td>' +
            '<td><strong>' + esc(ds.assignedSalesName || '—') + '</strong>' + (ds.sourceType === 'SALES_SELF_CLAIM' ? '<br><span class="mn-debt-source-tag">📥 Sale tự nhận từ kho</span>' : '<br><small class="mn-muted">Giao bởi: ' + esc(ds.handedOverByName || '—') + '</small>') + '</td>' +
            '<td><small>Giao: ' + money(ds.actualAmount) + ' · Thu: ' + money(ds.collectedAmount) + '</small><br><strong>Còn: ' + money(ds.remainingAmount) + '</strong>' + (ds.pendingCollectionAmount > 0 ? '<br><small style="color:#b45309;">Chờ KT duyệt: ' + money(ds.pendingCollectionAmount) + '</small>' : '') + '</td>' +
            '<td><small>Hạn: ' + esc(ds.dueDate || '—') + '</small>' + (ds.promisedPaymentDate ? '<br><small style="color:#0f766e;">Hẹn trả: ' + esc(ds.promisedPaymentDate) + '</small>' : '') + (ds.lastContactNote ? '<br><small class="mn-muted">' + esc(ds.lastContactNote) + '</small>' : '') + '</td>' +
            '<td>' + statusBadge(ds.slipStatus) + '</td>' +
            '<td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-jump-from-order" data-batch-id="' + esc(ds.handoverBatchId) + '">Xem trong Công nợ →</button></td></tr>'
          ).join('') + '</tbody></table></div>'
        : '<div class="mn-row-actions">' +
            '<span class="mn-muted">' + (orderRemDebt > 0 ? 'Đơn còn công nợ ' + money(orderRemDebt) + ', chưa bàn giao phiếu.' : 'Đơn đã thanh toán đủ.') + '</span>' +
            (canSelfClaimThisOrder ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-claim-from-order" data-id="' + esc(o.sales_order_id) + '">📥 Tự nhận phiếu nợ từ Thủ kho</button>' : '') +
            (canHandoverThisOrder ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-handover-from-order" data-id="' + esc(o.sales_order_id) + '">📤 Bàn giao phiếu nợ cho Sale</button>' : '') +
          '</div>') +
      '<h4 class="mn-mt">Hóa đơn VAT &amp; HĐĐT</h4>' +
      (vat
        ? '<div class="mn-address"><strong>' + esc(vat.requestCode) + '</strong> ' + statusBadge(vat.requestStatus) +
            '<p>' + esc(vat.taxName) + ' · MST: ' + esc(vat.taxCode) + ' · ' + esc(vat.taxEmail) + '</p>' +
            (vat.eInvoice ? '<p>HĐĐT: ' + esc(vat.eInvoice.providerCode + ' · ' + vat.eInvoice.invoiceSeries + '/' + vat.eInvoice.invoiceNumber) + ' ' + statusBadge(vat.eInvoice.invoiceStatus) + '</p>' : '') +
          '</div>'
        : '<p class="mn-muted">Chưa có yêu cầu xuất hóa đơn VAT.</p>') +
      (canVatCreate
        ? '<details class="mn-register-box"><summary>+ Tạo yêu cầu VAT hộ khách cho đơn này</summary>' +
            '<form class="mn-form-grid" data-form="staff-vat-request">' +
              '<input type="hidden" name="sales_order_id" value="' + esc(o.sales_order_id) + '">' +
              '<label>Tên đơn vị xuất HĐ<input name="tax_name" required value="' + esc(recipient.customer_name || '') + '"></label>' +
              '<label>Mã số thuế<input name="tax_code" required></label>' +
              '<label class="mn-span-2">Địa chỉ xuất HĐ<input name="tax_address" required value="' + esc([recipient.address_line, recipient.ward, recipient.district, recipient.province].filter(Boolean).join(', ')) + '"></label>' +
              '<label class="mn-span-2">Email nhận HĐĐT<input name="tax_email" type="email" required></label>' +
              '<button class="mn-btn mn-primary" type="submit">Tạo yêu cầu VAT</button>' +
            '</form></details>'
        : '') +
      (events.length
        ? '<h4 class="mn-mt">Lịch sử sự kiện (' + events.length + ')</h4><div class="mn-address-list">' +
          events.map(ev => '<article class="mn-address"><strong>' + esc(ev.eventType) + '</strong><p>' + esc(shortDate(ev.eventAt)) + (ev.actorName ? ' · Bởi: ' + esc(ev.actorName) : '') + (ev.reason ? ' · ' + esc(ev.reason) : '') + '</p>' +
            (ev.oldValueJson || ev.newValueJson ? '<details><summary style="font-size:12px;cursor:pointer;">Dữ liệu thay đổi</summary><pre class="mn-json-pre">' + esc((ev.oldValueJson ? 'Cũ: ' + ev.oldValueJson + '\n' : '') + (ev.newValueJson ? 'Mới: ' + ev.newValueJson : '')) + '</pre></details>' : '') +
          '</article>').join('') +
          '</div>'
        : '');
  }

  // ==================== STAFF TAB 2: KIOTVIET-INSPIRED POS ====================

  function defaultPosDraft(num) {
    return {
      id: 'POS-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      label: 'Đơn #' + num,
      rightPane: 'catalog',
      customer: null,
      addresses: [],
      deliveryOptions: [],
      address_id: '',
      delivery_type: '',
      requested_delivery_at: '',
      customer_note: '',
      internal_note: '',
      confirmNow: true,
      items: [],
      quote: null,
      idemKey: ''
    };
  }

  function loadPosTabs() {
    if (state.posTabs && state.posTabs.length) return;
    try {
      const saved = JSON.parse(localStorage.getItem(POS_STORAGE_KEY) || 'null');
      if (saved && Array.isArray(saved.tabs) && saved.tabs.length) {
        state.posTabs = saved.tabs.slice(0, 8);
        state.activePosTabId = saved.activeId || state.posTabs[0].id;
        return;
      }
    } catch (_) {}
    const first = defaultPosDraft(1);
    state.posTabs = [first];
    state.activePosTabId = first.id;
  }

  function savePosTabs() {
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify({
        tabs: state.posTabs.slice(0, 8),
        activeId: state.activePosTabId
      }));
    } catch (_) {}
  }

  function activePosTab() {
    loadPosTabs();
    let tab = state.posTabs.find(t => t.id === state.activePosTabId);
    if (!tab) {
      tab = state.posTabs[0];
      state.activePosTabId = tab.id;
    }
    return tab;
  }

  function posAddDraftTab(presetCustomer) {
    loadPosTabs();
    const num = state.posTabs.length + 1;
    const tNew = defaultPosDraft(num);
    if (presetCustomer) tNew.customer = presetCustomer;
    state.posTabs.push(tNew);
    state.activePosTabId = tNew.id;
    savePosTabs();
    if ($('#mn-pos-shell')) renderPosShell();
  }

  function posCloseTab(tabId) {
    loadPosTabs();
    const target = state.posTabs.find(t => t.id === tabId);
    if (!target) return;
    if (target.items.length && !window.confirm('Tab "' + target.label + '" đang có ' + target.items.length + ' dòng hàng. Đóng tab này?')) return;
    state.posTabs = state.posTabs.filter(t => t.id !== tabId);
    if (!state.posTabs.length) state.posTabs.push(defaultPosDraft(1));
    if (state.activePosTabId === tabId) state.activePosTabId = state.posTabs[0].id;
    savePosTabs();
    renderPosShell();
  }

  async function posBindCustomer(tab, customerObj) {
    tab.customer = customerObj;
    tab.quote = null;
    const [res, unitRes] = await Promise.all([
      mnBackend2StaffRequest('mnCrmListCustomerAddresses', { customerId: customerObj.customerId }),
      mnBackend2StaffRequest('mnCatalogGetCustomerUnitPreference', { input: { customer_id: customerObj.customerId } }).catch(() => null)
    ]);
    tab.addresses = res.items || [];
    tab.unitPref = unitRes || null;
    const defAddr = tab.addresses.find(a => a.is_default) || tab.addresses[0] || null;
    tab.address_id = defAddr ? defAddr.address_id : '';
    if (tab.address_id) {
      const opt = await mnBackend2StaffRequest('mnCatalogListCustomerDeliveryOptions', {
        input: { customer_id: customerObj.customerId, address_id: tab.address_id }
      }).catch(() => ({ items: [] }));
      tab.deliveryOptions = (opt.items || []).concat([{ deliveryType: 'COUNTER_PICKUP' }]);
      tab.delivery_type = (tab.deliveryOptions[0] && tab.deliveryOptions[0].deliveryType) || 'COUNTER_PICKUP';
    } else {
      tab.deliveryOptions = [{ deliveryType: 'COUNTER_PICKUP' }];
      tab.delivery_type = 'COUNTER_PICKUP';
    }
    state.posCustQuery = '';
    savePosTabs();
  }

  function posPickUnitOptionForProduct(prod, tab, unitIdOverride) {
    const opts = Array.isArray(prod && prod.unitOptions) ? prod.unitOptions : [];
    if (unitIdOverride) {
      const byId = opts.find(o => String(o.unitId) === String(unitIdOverride));
      if (byId) return byId;
    }
    const prefCanon = tab && tab.unitPref ? String(tab.unitPref.effectiveUnitCode || '') : (tab && tab.customer && tab.customer.preferredUnitCode ? String(tab.customer.preferredUnitCode) : '');
    if (prefCanon) {
      const byPref = opts.find(o => o.canonicalCode === prefCanon);
      if (byPref) return byPref;
    }
    return opts.find(o => o.isDefault) || opts[0] || {
      unitId: prod.unitId, unitCode: prod.unitCode || '', unitName: prod.unitName || '',
      factor: 1, pieceFactor: 1, unitPrice: prod.refPrice
    };
  }

  function posAddProduct(productId, qtyOverride, unitIdOverride) {
    const prod = state.products.find(p => p.productId === productId);
    if (!prod) { note('Không tìm thấy sản phẩm.', true); return; }
    const tab = activePosTab();
    const qty = Number(qtyOverride || (state.posEntryMode === 'qty' ? state.posPresetQty : 1)) || 1;
    const safeQty = Math.max(0.001, qty);
    const chosenOpt = posPickUnitOptionForProduct(prod, tab, unitIdOverride);
    const unitId = String((chosenOpt && chosenOpt.unitId) || prod.unitId || '');
    const old = tab.items.find(it => it.productId === prod.productId && String(it.unitId || prod.unitId) === unitId);
    if (old) old.quantity = Math.round((Number(old.quantity) + safeQty) * 1000) / 1000;
    else tab.items.push({
      productId: prod.productId, unitId: unitId,
      unitName: (chosenOpt && chosenOpt.unitName) || prod.unitName || '',
      pieceFactor: Number((chosenOpt && chosenOpt.pieceFactor) || 1),
      sku: prod.sku,
      productName: prod.productName,
      refPrice: chosenOpt && chosenOpt.unitPrice != null ? chosenOpt.unitPrice : prod.refPrice,
      cartonQuantity: prod.cartonQuantity || '', volumeMl: prod.volumeMl || '',
      quantity: safeQty, note: ''
    });
    tab.quote = null;
    savePosTabs();
    renderPosCartAndSummary();
    renderPosBarTabs();
  }

  function filteredPosProducts() {
    const q = state.posProdQuery || '';
    return state.products.filter(pr => {
      if (state.posCatFilter && String(pr.categoryId) !== String(state.posCatFilter)) return false;
      if (state.posVolumeFilter) {
        const vol = Number(pr.volumeMl || 0);
        if (state.posVolumeFilter === 'lt300' && !(vol > 0 && vol < 300)) return false;
        if (state.posVolumeFilter === '300_600' && !(vol >= 300 && vol <= 600)) return false;
        if (state.posVolumeFilter === 'gt600' && !(vol > 600)) return false;
      }
      if (!q) return true;
      return filterMatch([pr.productName, pr.sku, pr.barcode, pr.brand, pr.material].filter(Boolean).join(' '), q);
    });
  }

  function renderPosBarTabs() {
    const hostEl = $('#mn-pos-tabs');
    if (!hostEl) return;
    loadPosTabs();
    hostEl.innerHTML = state.posTabs.map(tb =>
      '<div class="mn-order-tab' + (tb.id === state.activePosTabId ? ' active' : '') + '">' +
        '<button type="button" class="mn-link" style="color:inherit;text-decoration:none;font-weight:800;" data-action="pos-switch-tab" data-id="' + esc(tb.id) + '">' +
          esc(tb.label) + (tb.items.length ? ' (' + tb.items.length + ')' : '') +
        '</button>' +
        '<button type="button" class="mn-order-tab-close" data-action="pos-close-tab" data-id="' + esc(tb.id) + '" title="Đóng tab">×</button>' +
      '</div>'
    ).join('') +
    '<button type="button" class="mn-pos-ghost-btn" data-action="pos-new-tab" title="F1">+ Đơn mới (F1)</button>';
  }

  function renderPosCartAndSummary() {
    const tab = activePosTab();
    const cartEl = $('#mn-pos-cart-list');
    const sumEl = $('#mn-pos-summary-area');
    if (cartEl) {
      if (!tab.items.length) {
        cartEl.innerHTML = '<p class="mn-empty">Chưa có sản phẩm nào trong đơn. Gõ tìm kiếm (F3) hoặc chạm thẻ hàng bên phải để thêm nhanh.</p>';
      } else {
        cartEl.innerHTML = tab.items.map((it, idx) => {
          const quotedLine = tab.quote && tab.quote.lines && tab.quote.lines.find(l => l.productId === it.productId && (!l.unitId || String(l.unitId) === String(it.unitId)));
          const prMeta = state.products.find(p => p.productId === it.productId) || it;
          const unitOpts = Array.isArray(prMeta.unitOptions) ? prMeta.unitOptions : [];
          const activeOpt = unitOpts.find(o => String(o.unitId) === String(it.unitId)) || null;
          const unitP = quotedLine ? quotedLine.unitPrice : (activeOpt && activeOpt.unitPrice != null ? activeOpt.unitPrice : it.refPrice);
          const lineTotal = quotedLine ? quotedLine.lineTotal : (unitP != null ? Math.round(Number(unitP) * Number(it.quantity)) : null);
          const cQty = Number(prMeta.cartonQuantity || 0);
          const pFactor = Number((activeOpt && activeOpt.pieceFactor) || it.pieceFactor || 1);
          const totalPcs = Math.round(Number(it.quantity) * pFactor * 1000) / 1000;
          const cLabel = pFactor > 1
            ? (' = ' + totalPcs + ' Cái' + (cQty > 0 && pFactor !== cQty ? ' (≈' + (Math.round((totalPcs / cQty) * 100) / 100) + ' thùng)' : ''))
            : (cQty > 0 ? ' · ≈' + (Math.round((Number(it.quantity) / cQty) * 100) / 100) + ' thùng' : '');
          const unitSel = unitOpts.length > 1
            ? '<select class="mn-pos-unit-select" data-index="' + idx + '" style="margin-top:4px;font-size:12px;padding:3px 6px;border-radius:6px;border:1px solid var(--mn-line);max-width:190px;">' +
                unitOpts.map(uo => '<option value="' + esc(uo.unitId) + '"' + (String(uo.unitId) === String(it.unitId || prMeta.unitId) ? ' selected' : '') + '>' + esc(uo.label) + (uo.unitPrice != null ? ' · ' + money(uo.unitPrice) : '') + '</option>').join('') +
              '</select>'
            : (it.unitName ? '<span class="mn-sku-pill">' + esc(it.unitName) + '</span> ' : '');
          return (
            '<div class="mn-pos-cart-row">' +
              '<div><strong>' + esc(it.productName) + '</strong><div><span class="mn-sku-pill">' + esc(it.sku) + '</span> ' + stockPillHtml(it.productId) + (cLabel ? '<small class="mn-muted">' + esc(cLabel) + '</small>' : '') + (quotedLine && quotedLine.priceListCode ? ' <small class="mn-muted">[' + esc(quotedLine.priceListCode) + ']</small>' : '') + '</div><div>' + unitSel + '</div></div>' +
              '<div class="mn-qty-stepper-sm">' +
                '<button type="button" class="mn-qty-btn-sm" data-action="pos-qty-dec" data-index="' + idx + '">−</button>' +
                '<input type="number" class="mn-qty-input-sm mn-pos-qty" data-index="' + idx + '" min="0.001" step="1" value="' + Number(it.quantity) + '">' +
                '<button type="button" class="mn-qty-btn-sm" data-action="pos-qty-inc" data-index="' + idx + '">+</button>' +
              '</div>' +
              '<div style="text-align:right;"><div style="font-size:12px;color:var(--mn-muted);">' + (unitP != null ? money(unitP) + ((activeOpt && activeOpt.unitName) || it.unitName ? '/' + esc((activeOpt && activeOpt.unitName) || it.unitName) : '') : 'Theo bảng giá') + (quotedLine && Number(quotedLine.discountAmount || 0) > 0 ? ' (-' + money(quotedLine.discountAmount) + ')' : '') + '</div><strong>' + (lineTotal != null ? money(lineTotal) : '—') + '</strong></div>' +
              '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="pos-remove-item" data-index="' + idx + '" title="Xóa dòng">✕</button>' +
              '<input class="mn-pos-cart-row-note" data-pos-item-note="' + idx + '" value="' + esc(it.note || '') + '" placeholder="Ghi chú riêng dòng này (nếu có)…">' +
            '</div>'
          );
        }).join('');
      }
    }
    if (sumEl) {
      const q = tab.quote;
      const estMerch = tab.items.reduce((s, it) => s + (it.refPrice != null ? Math.round(Number(it.refPrice) * Number(it.quantity)) : 0), 0);
      const totalQty = tab.items.reduce((s, it) => s + Number(it.quantity || 0), 0);
      sumEl.innerHTML =
        '<div class="mn-pos-summary">' +
          '<div class="mn-pos-summary-line"><span>Tổng dòng / SL hàng:</span><strong>' + tab.items.length + ' dòng · ' + totalQty + '</strong></div>' +
          (q
            ? '<div class="mn-pos-summary-line"><span>Tạm tính (trước VAT):</span><strong>' + money(q.subtotal) + '</strong></div>' +
              (Number(q.discountTotal || 0) > 0 ? '<div class="mn-pos-summary-line"><span>Chiết khấu / Khuyến mãi:</span><strong>-' + money(q.discountTotal) + '</strong></div>' : '') +
              '<div class="mn-pos-summary-line"><span>VAT máy chủ:</span><strong>' + money(q.taxTotal) + '</strong></div>' +
              '<div class="mn-pos-summary-line"><span>Phí giao (' + esc(tab.delivery_type || '') + (q.deliveryRuleName ? ' · ' + q.deliveryRuleName : '') + '):</span><strong>' + money(q.deliveryFee) + '</strong></div>' +
              '<div class="mn-pos-summary-line mn-pos-summary-total"><span>Tổng thanh toán (chính thức):</span><span>' + money(q.grandTotal) + '</span></div>'
            : '<div class="mn-pos-summary-line"><span>Tạm tính tham khảo:</span><strong>' + money(estMerch) + '</strong></div>' +
              '<p class="mn-muted" style="margin:4px 0 0;font-size:12px;">Bấm <strong>Báo giá (F8)</strong> hoặc <strong>Đặt hàng (F9)</strong> để máy chủ tính giá sỉ/lẻ, VAT và phí ship chính xác.</p>') +
        '</div>';
    }
  }

  function renderPosProdGridAndSuggest() {
    const list = filteredPosProducts();
    const sug = $('#mn-pos-prod-suggest');
    if (sug) {
      const q = (state.posProdQuery || '').trim();
      if (q) {
        sug.innerHTML = list.slice(0, 6).map(pr =>
          '<button type="button" class="mn-suggest-item" data-action="pos-add-prod" data-id="' + esc(pr.productId) + '">' +
            '<span><strong>' + esc(pr.productName) + '</strong> <span class="mn-sku-pill">' + esc(pr.sku) + '</span> ' + stockPillHtml(pr.productId) + '</span>' +
            '<strong>' + (pr.refPrice != null ? money(pr.refPrice) : 'Theo bảng giá') + '</strong>' +
          '</button>'
        ).join('') || '<p class="mn-muted" style="font-size:12px;margin:4px 0;">Không có sản phẩm khớp "' + esc(q) + '".</p>';
      } else {
        sug.innerHTML = '';
      }
    }
    const grid = $('#mn-pos-prod-grid');
    if (grid) {
      grid.innerHTML = list.slice(0, 60).map(pr => {
        const img = safeImageUrl(pr.mainImageUrl);
        return (
          '<button type="button" class="mn-pos-prod-card" data-action="pos-add-prod" data-id="' + esc(pr.productId) + '">' +
            '<div class="mn-pos-prod-thumb">' + (img ? '<img loading="lazy" src="' + esc(img) + '" alt="' + esc(pr.productName) + '">' : '<span>' + esc(pr.sku || 'LOTUS') + '</span>') + '</div>' +
            '<div style="display:flex;justify-content:space-between;gap:4px;align-items:center;"><span class="mn-sku-pill">' + esc(pr.sku) + '</span>' + stockPillHtml(pr.productId) + '</div>' +
            '<div class="mn-pos-prod-title">' + esc(pr.productName) + '</div>' +
            '<div class="mn-muted" style="font-size:11px;">' + esc([pr.volumeMl ? pr.volumeMl + 'ml' : '', pr.cartonQuantity ? pr.cartonQuantity + '/thùng' : ''].filter(Boolean).join(' · ') || '') + '</div>' +
            '<strong style="font-size:13px;color:var(--mn-primary);">' + (pr.refPrice != null ? money(pr.refPrice) : 'Theo bảng giá') + '</strong>' +
          '</button>'
        );
      }).join('') || '<p class="mn-empty">Không có sản phẩm phù hợp bộ lọc.</p>';
    }
  }

  function renderPosCustSuggest() {
    const sug = $('#mn-pos-cust-suggest');
    if (!sug) return;
    const q = (state.posCustQuery || '').trim();
    if (!q) { sug.innerHTML = ''; return; }
    const hits = (state.crmCustomersCache || []).filter(c => filterMatch([c.customerName, c.customerCode, c.phone, c.taxCode].join(' '), q)).slice(0, 8);
    sug.innerHTML = hits.map(c =>
      '<button type="button" class="mn-suggest-item" data-action="pos-pick-cust" data-id="' + esc(c.customerId) + '">' +
        '<span><strong>' + esc(c.customerName) + '</strong> · ' + esc(c.phone || 'Chưa SĐT') + '</span>' +
        '<span class="mn-sku-pill">' + esc(c.customerType) + '</span>' +
      '</button>'
    ).join('') || '<p class="mn-muted" style="font-size:12px;">Không thấy trong danh sách tải sẵn — nhấn Enter để tìm trực tiếp trên máy chủ.</p>';
  }

  function renderPosCustArea() {
    const el = $('#mn-pos-cust-area');
    if (!el) return;
    const tab = activePosTab();
    const c = tab.customer;
    const up = tab.unitPref;
    const addrs = tab.addresses || [];
    const opts = tab.deliveryOptions || [];
    const upBadgeHtml = c ? (
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px;padding:6px 8px;background:#f0fdfa;border:1px solid #ccfbf1;border-radius:8px;font-size:12px;">' +
        '<span>⭐ ĐVT ưa thích: <strong>' + esc((up && up.effectiveUnitLabel) || (up && up.effectiveUnitCode) || c.preferredUnitCode || 'Cái') + '</strong>' +
          (up ? (up.source === 'MANUAL' ? ' (Ghim tay)' : (up.source === 'HISTORY_AUTO' ? ' · Tự động từ ' + up.totalOrders + ' đơn (' + up.detectedSharePercent + '%)' : ' · Theo nhóm ' + c.customerType)) : '') +
        '</span>' +
        '<select id="mn-pos-cust-unit-pref" data-cust-id="' + esc(c.customerId) + '" style="font-size:12px;padding:2px 6px;border-radius:6px;border:1px solid #99f6e4;background:#fff;">' +
          '<option value="AUTO"' + (!up || up.mode === 'AUTO' ? ' selected' : '') + '>🤖 Tự động</option>' +
          [{ k: 'CAI', n: 'Cái / Ly' }, { k: 'HOP', n: 'Hộp' }, { k: 'LO', n: 'Lố (12 Cái)' }, { k: 'THUNG', n: 'Thùng Carton' }].map(u =>
            '<option value="' + u.k + '"' + (up && up.mode === 'MANUAL' && up.effectiveUnitCode === u.k ? ' selected' : '') + '>' + u.n + '</option>'
          ).join('') +
        '</select>' +
        (tab.items.length ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="pos-apply-cust-unit">Đổi giỏ sang ĐVT này</button>' : '') +
      '</div>'
    ) : '';
    el.innerHTML =
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">' +
        '<input id="mn-pos-cust-search" class="mn-search" style="flex:1 1 200px;max-width:none;" type="search" value="' + esc(state.posCustQuery) + '" placeholder="Tìm khách hàng, SĐT, mã KH (F4)…">' +
        '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-modal-new">+ Khách mới</button>' +
      '</div>' +
      '<div id="mn-pos-cust-suggest" class="mn-suggest-list" style="margin-bottom:8px;"></div>' +
      (c
        ? '<div class="mn-address" style="margin:0 0 10px;padding:10px;">' +
            '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">' +
              '<div><strong>' + esc(c.customerName || c.customerCode) + '</strong> ' + statusBadge(c.customerType) + '<br><small>' + esc(c.phone || '—') + (c.customerCode ? ' · ' + esc(c.customerCode) : '') + '</small></div>' +
              '<div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-modal-edit" data-id="' + esc(c.customerId) + '">Sửa</button>' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="pos-add-addr-modal">+ Địa chỉ</button>' +
                '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="pos-clear-cust">Đổi</button>' +
              '</div>' +
            '</div>' +
            upBadgeHtml +
            '<div class="mn-form-grid" style="margin-top:8px;">' +
              '<label class="mn-span-2">Địa chỉ giao' +
                '<div style="display:flex;gap:6px;align-items:center;">' +
                  '<select id="mn-pos-address-select" style="flex:1;">' +
                    optHtml(addrs, 'address_id', a => a.recipient_name + ' · ' + [a.address_line, a.district, a.province].filter(Boolean).join(', '), tab.address_id) +
                    '<option value=""' + (!tab.address_id ? ' selected' : '') + '>-- Nhận tại kho / Bán tại quầy (0đ) --</option>' +
                  '</select>' +
                  (tab.address_id ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="pos-edit-addr-modal">Sửa ĐC</button>' : '') +
                '</div>' +
              '</label>' +
              '<label>Hình thức giao<select id="mn-pos-delivery-select">' +
                (opts.length ? optHtml(opts.filter((v, i, arr) => arr.findIndex(z => z.deliveryType === v.deliveryType) === i), 'deliveryType', d => d.deliveryType === 'COUNTER_PICKUP' ? 'COUNTER_PICKUP (Tại quầy / Kho)' : d.deliveryType, tab.delivery_type || 'COUNTER_PICKUP') : '<option value="COUNTER_PICKUP">COUNTER_PICKUP (Tại quầy / Kho)</option>') +
              '</select></label>' +
              '<label>Giờ giao dự kiến<input type="datetime-local" id="mn-pos-req-time" value="' + esc(tab.requested_delivery_at || '') + '">' +
                '<div class="mn-chip-bar">' +
                  '<button type="button" class="mn-chip-sm" data-action="pos-date-chip" data-offset="0" data-hour="16">Hôm nay 16h</button>' +
                  '<button type="button" class="mn-chip-sm" data-action="pos-date-chip" data-offset="1" data-hour="9">Mai 9h</button>' +
                  '<button type="button" class="mn-chip-sm" data-action="pos-date-chip" data-offset="2" data-hour="10">+2 ngày</button>' +
                  '<button type="button" class="mn-chip-sm" data-action="pos-date-chip" data-offset="clear">Xóa giờ</button>' +
                '</div>' +
              '</label>' +
            '</div>' +
          '</div>'
        : '<p class="mn-muted" style="font-size:12.5px;margin:0 0 8px;">Chưa chọn khách hàng. Gõ SĐT/tên ở ô F4 hoặc bấm <strong>+ Khách mới</strong>.</p>');
    renderPosCustSuggest();
  }

  function renderPosRightDetail() {
    const pane = $('#mn-pos-right-detail');
    if (!pane) return;
    const tab = activePosTab();
    const cats = (state.catalogWorkspace && state.catalogWorkspace.categories) || [];
    if (tab.rightPane === 'quote') {
      const q = tab.quote;
      pane.innerHTML = q
        ? '<h4 style="margin:6px 0;">Chi tiết báo giá từ máy chủ</h4>' +
          '<div class="mn-table-wrap"><table><thead><tr><th>SKU · Bảng giá</th><th>Sản phẩm</th><th>SL</th><th>Đơn giá · CK</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>' +
          (q.lines || []).map(l => '<tr><td>' + esc(l.sku) + (l.priceListCode ? '<br><small class="mn-muted">' + esc(l.priceListCode) + '</small>' : '') + '</td><td>' + esc(l.productName) + (l.unitName ? ' (' + esc(l.unitName) + ')' : '') + '</td><td>' + l.quantity + '</td><td>' + money(l.unitPrice) + (Number(l.discountAmount || 0) > 0 ? '<br><small>-' + money(l.discountAmount) + '</small>' : '') + '</td><td>' + l.taxRate + '%</td><td><strong>' + money(l.lineTotal) + '</strong></td></tr>').join('') +
          '</tbody></table></div>'
        : (tab.quoteError
            ? '<div class="mn-error mn-mt-sm"><strong>Không thể báo giá máy chủ:</strong> ' + esc(tab.quoteError) + '</div>'
            : '<p class="mn-empty">Chưa có kết quả báo giá máy chủ cho đơn hiện tại. Bấm <strong>Báo giá (F8)</strong> ở cột trái.</p>');
      return;
    }
    pane.innerHTML =
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">' +
        '<select id="mn-pos-cat-filter" style="flex:1;min-height:36px;padding:4px 8px;border-radius:8px;border:1px solid var(--mn-line);">' +
          '<option value="">Tất cả danh mục</option>' +
          optHtml(cats.filter(c => c.status === 'ACTIVE'), 'categoryId', c => c.categoryName, state.posCatFilter) +
        '</select>' +
        '<select id="mn-pos-vol-filter" style="min-height:36px;padding:4px 8px;border-radius:8px;border:1px solid var(--mn-line);">' +
          '<option value="">Mọi dung tích</option>' +
          '<option value="lt300"' + (state.posVolumeFilter === 'lt300' ? ' selected' : '') + '>Dưới 300ml</option>' +
          '<option value="300_600"' + (state.posVolumeFilter === '300_600' ? ' selected' : '') + '>300–600ml</option>' +
          '<option value="gt600"' + (state.posVolumeFilter === 'gt600' ? ' selected' : '') + '>Trên 600ml</option>' +
        '</select>' +
      '</div>' +
      '<div id="mn-pos-prod-grid" class="mn-pos-prod-grid"></div>';
    renderPosProdGridAndSuggest();
  }

  function renderPosShell() {
    const p = $('#mn-staff-panel');
    if (!p) return;
    const tab = activePosTab();
    const canConfirmNow = staffHasRole('ADMIN') || staffHasRole('SALES');
    p.innerHTML =
      '<div id="mn-pos-shell" class="mn-pos-shell">' +
        '<div class="mn-pos-bar">' +
          '<div id="mn-pos-tabs" class="mn-pos-tabs"></div>' +
          '<div class="mn-pos-bar-tools">' +
            '<div class="mn-pos-mode-switch" style="background:rgba(255,255,255,0.16);">' +
              '<button type="button" style="' + (state.posEntryMode === 'fast' ? 'background:#fff;color:var(--mn-primary);' : 'color:#fff;') + '" data-action="pos-entry-mode" data-mode="fast">⚡ Thêm nhanh</button>' +
              '<button type="button" style="' + (state.posEntryMode === 'qty' ? 'background:#fff;color:var(--mn-primary);' : 'color:#fff;') + '" data-action="pos-entry-mode" data-mode="qty">SL trước</button>' +
            '</div>' +
            (state.posEntryMode === 'qty' ? '<input id="mn-pos-preset-qty" class="mn-preset-qty" type="number" min="0.001" step="1" value="' + Number(state.posPresetQty || 1) + '">' : '') +
            '<button type="button" class="mn-pos-ghost-btn" data-action="pos-paste-excel-modal">📥 Dán Excel</button>' +
            '<button type="button" class="mn-pos-ghost-btn" data-action="pos-templates-modal">💾 Mẫu đơn</button>' +
            '<button type="button" class="mn-pos-ghost-btn" data-action="pos-quick-orders">📋 Xử lý đặt hàng</button>' +
            '<button type="button" class="mn-pos-ghost-btn" data-action="pos-hotkeys-help">⌨ Phím tắt</button>' +
          '</div>' +
        '</div>' +
        '<div class="mn-pos-workspace">' +
          '<div class="mn-pos-card">' +
            '<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;">' +
              '<input id="mn-pos-prod-search" class="mn-search" style="flex:1;max-width:none;" type="search" value="' + esc(state.posProdQuery) + '" placeholder="Tìm tên hàng, SKU, mã vạch (F3) · Enter để thêm nhanh…">' +
            '</div>' +
            '<div id="mn-pos-prod-suggest" class="mn-suggest-list" style="margin-bottom:10px;"></div>' +
            '<div id="mn-pos-cart-list" class="mn-pos-cart-list"></div>' +
            '<div class="mn-form-grid mn-mt-sm">' +
              '<label>Ghi chú khách hàng<input id="mn-pos-cust-note" value="' + esc(tab.customer_note || '') + '" placeholder="VD: Giao giờ hành chính, hàng dễ vỡ…"></label>' +
              '<label>Ghi chú nội bộ<input id="mn-pos-int-note" value="' + esc(tab.internal_note || '') + '" placeholder="Lưu ý cho kho/kế toán…"></label>' +
            '</div>' +
            '<div id="mn-pos-summary-area"></div>' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;">' +
              (canConfirmNow
                ? '<label style="display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:13px;cursor:pointer;"><input type="checkbox" id="mn-pos-confirm-now"' + (tab.confirmNow ? ' checked' : '') + '> Xác nhận đơn ngay (CONFIRMED)</label>'
                : '<span></span>') +
              '<div class="mn-actions-row" style="margin:0;">' +
                '<button type="button" class="mn-btn mn-outline" data-action="pos-quote">Báo giá (F8)</button>' +
                '<button type="button" class="mn-btn mn-outline" data-action="pos-copy-summary">📋 Copy (Zalo)</button>' +
                '<button type="button" class="mn-btn mn-outline" data-action="pos-print-draft">🖨 In</button>' +
                '<button type="button" class="mn-btn mn-primary" data-action="pos-place">' + (tab.confirmNow ? 'Đặt &amp; Xác nhận (F9)' : 'Lưu đơn nháp (F9)') + '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="mn-pos-card">' +
            '<div id="mn-pos-cust-area"></div>' +
            '<div class="mn-pos-mode-switch" style="margin-bottom:10px;">' +
              '<button type="button" class="' + (tab.rightPane !== 'quote' ? 'active' : '') + '" data-action="pos-right-pane" data-pane="catalog">🛍 Lưới sản phẩm</button>' +
              '<button type="button" class="' + (tab.rightPane === 'quote' ? 'active' : '') + '" data-action="pos-right-pane" data-pane="quote">⚡ Chi tiết báo giá</button>' +
            '</div>' +
            '<div id="mn-pos-right-detail"></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    renderPosBarTabs();
    renderPosCartAndSummary();
    renderPosCustArea();
    renderPosRightDetail();
  }

  async function renderStaffPosTab(p, seq = state.staffLoadSeq, keepCache = false) {
    loadPosTabs();
    await Promise.allSettled([
      ensureCatalogWorkspace(!keepCache),
      ensureInvWorkspace(!keepCache),
      ensureCrmCustomers(!keepCache)
    ]);
    if (seq !== state.staffLoadSeq) return;
    renderPosShell();
  }

  async function posRunQuote(tab) {
    if (!tab.customer || !tab.customer.customerId) throw new Error('Vui lòng chọn khách hàng (F4) trước khi báo giá.');
    const delType = String(tab.delivery_type || (!tab.address_id ? 'COUNTER_PICKUP' : '')).toUpperCase();
    if (!tab.address_id && delType !== 'COUNTER_PICKUP') throw new Error('Khách hàng chưa có địa chỉ giao hàng.');
    if (!delType) throw new Error('Vui lòng chọn hình thức giao hàng.');
    if (!tab.items.length) throw new Error('Vui lòng thêm ít nhất 1 sản phẩm (F3).');
    tab.delivery_type = delType;
    tab.quoteError = '';
    let q;
    try {
      q = await mnBackend2StaffRequest('mnCatalogQuoteOrder', {
        input: {
          customer_id: tab.customer.customerId,
          address_id: tab.address_id || '',
          delivery_type: delType,
          items: tab.items.map(it => ({ product_id: it.productId, unit_id: it.unitId, quantity: Number(it.quantity) }))
        }
      });
    } catch (err) {
      tab.quote = null;
      tab.quoteError = (err && err.message) || 'Không thể báo giá từ máy chủ.';
      tab.rightPane = 'quote';
      savePosTabs();
      renderPosCartAndSummary();
      renderPosRightDetail();
      throw err;
    }
    tab.quote = q;
    tab.quoteError = '';
    tab.idemKey = genKey('POS');
    savePosTabs();
    renderPosCartAndSummary();
    if (tab.rightPane === 'quote') renderPosRightDetail();
    return q;
  }

  async function posPlaceOrder(tab) {
    if (!tab.quote) await posRunQuote(tab);
    const key = tab.idemKey || genKey('POS');
    tab.idemKey = key;
    const itemNotes = tab.items.filter(it => String(it.note || '').trim()).map(it => '[' + it.sku + ': ' + it.note.trim() + ']');
    const mergedInternal = [tab.internal_note || '', itemNotes.join('; ')].filter(Boolean).join(' · ');
    const created = await mnBackend2StaffRequest('mnOrderCreateDraft', {
      input: {
        idempotency_key: key,
        customer_id: tab.customer.customerId,
        address_id: tab.address_id || '',
        delivery_type: tab.delivery_type,
        requested_delivery_at: tab.requested_delivery_at || '',
        customer_note: tab.customer_note || '',
        internal_note: mergedInternal,
        order_source: staffHasRole('SALES') ? 'SALES' : 'INTERNAL',
        items: tab.items.map(it => ({ product_id: it.productId, unit_id: it.unitId, quantity: Number(it.quantity) }))
      }
    });
    let finalMsg = 'Đã tạo đơn nháp ' + created.orderCode;
    if (tab.confirmNow && (staffHasRole('ADMIN') || staffHasRole('SALES'))) {
      await mnBackend2StaffRequest('mnOrderConfirm', { orderId: created.orderId, reason: 'Xác nhận ngay từ màn hình POS' });
      finalMsg = 'Đã tạo & xác nhận đơn ' + created.orderCode + '!';
    }
    invalidateStaffCaches(['invWorkspace', 'finWorkspace', 'staffOrdersCache', 'overviewOrdersCache']);
    const closedId = tab.id;
    state.posTabs = state.posTabs.filter(t => t.id !== closedId);
    if (!state.posTabs.length) state.posTabs.push(defaultPosDraft(1));
    state.activePosTabId = state.posTabs[0].id;
    savePosTabs();
    note(finalMsg);
    await mnLoadStaffOrderDetail(created.orderId);
  }

  async function openCustomerModal(cust) {
    const isEdit = !!(cust && cust.customerId);
    const types = ['RETAIL', 'WHOLESALE', 'AGENT', 'HORECA', 'COLLABORATOR', 'MEMBER'];
    let salesOpts = '';
    if (!isEdit && staffHasRole('ADMIN')) {
      try {
        await ensureStaffUsers();
        const sales = (state.staffUsersCache || []).filter(u => u.status === 'ACTIVE' && (u.roleCodes || []).includes('SALES'));
        if (sales.length) salesOpts = '<label>Sales phụ trách<select name="salesUserId"><option value="">-- Chưa gán --</option>' + optHtml(sales, 'userId', u => u.fullName + ' · ' + u.phone) + '</select></label>';
      } catch (_) {}
    }
    openModal(
      isEdit ? 'Sửa khách hàng: ' + (cust.customerName || '') : 'Tạo khách hàng mới',
      '<form class="mn-form-grid" data-form="' + (isEdit ? 'crm-edit-customer' : 'crm-create-customer') + '">' +
        (isEdit ? '<input type="hidden" name="customerId" value="' + esc(cust.customerId) + '">' : '') +
        '<label>Tên khách hàng<input name="customer_name" required value="' + esc(cust ? cust.customerName : '') + '"></label>' +
        '<label>Nhóm khách<select name="customer_type">' + types.map(tp => '<option value="' + tp + '"' + (cust && cust.customerType === tp ? ' selected' : '') + '>' + tp + '</option>').join('') + '</select></label>' +
        '<label>Số điện thoại<input name="contact_phone" inputmode="tel" ' + (isEdit ? '' : 'required ') + 'value="' + esc(cust ? (cust.phone || '') : '') + '"></label>' +
        '<label>Email<input name="email" type="email" value="' + esc(cust ? (cust.email || '') : '') + '"></label>' +
        '<label>Mã số thuế<input name="tax_code" value="' + esc(cust ? (cust.taxCode || '') : '') + '"></label>' +
        '<label>Tên công ty<input name="company_name" value="' + esc(cust ? (cust.companyName || '') : '') + '"></label>' +
        salesOpts +
        (isEdit
          ? '<div class="mn-span-2 mn-address" style="margin:0;padding:10px;background:#f8fafc;">' +
              '<div style="font-weight:700;font-size:12.5px;margin-bottom:6px;">📦 Sở thích ĐVT hiển thị giá (từ lịch sử đơn &amp; thiết lập)</div>' +
              '<div id="mn-crm-cust-unit-pref-box" class="mn-muted" style="font-size:12px;margin-bottom:6px;">Đang phân tích lịch sử đơn hàng…</div>' +
              '<div class="mn-form-grid">' +
                '<label>Chế độ<select name="unit_pref_mode"><option value="">-- Giữ nguyên hiện tại --</option><option value="AUTO">🤖 Tự động theo lịch sử đơn</option><option value="MANUAL">📌 Cố định 1 ĐVT</option></select></label>' +
                '<label>ĐVT ưu tiên (khi cố định)<select name="unit_pref_code"><option value="">-- Chọn --</option><option value="CAI"' + (cust.preferredUnitCode === 'CAI' ? ' selected' : '') + '>Cái / Ly (CAI)</option><option value="HOP"' + (cust.preferredUnitCode === 'HOP' ? ' selected' : '') + '>Hộp (HOP)</option><option value="LO"' + (cust.preferredUnitCode === 'LO' ? ' selected' : '') + '>Lố - 12 Cái (LO)</option><option value="THUNG"' + (cust.preferredUnitCode === 'THUNG' ? ' selected' : '') + '>Thùng (THUNG)</option></select></label>' +
              '</div>' +
            '</div>' +
            '<label class="mn-span-2">Ghi chú<input name="notes" value="' + esc(cust.notes || '') + '"></label>' +
            '<label class="mn-span-2">Lý do cập nhật (bắt buộc)<input name="reason" required value="Cập nhật hồ sơ khách hàng"></label>'
          : '<label>Tỉnh / Thành phố<input name="province" required value="TP.HCM"></label>' +
            '<label>Quận / Huyện<input name="district"></label>' +
            '<label>Phường / Xã<input name="ward"></label>' +
            '<label>Địa chỉ giao chi tiết<input name="address_line" required></label>' +
            '<label class="mn-span-2">Ghi chú khách hàng<input name="notes"></label>') +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">' + (isEdit ? 'Lưu thay đổi' : 'Tạo khách hàng &amp; Chọn vào đơn') + '</button>' +
      '</form>'
    );
    if (isEdit) {
      mnBackend2StaffRequest('mnCatalogGetCustomerUnitPreference', { input: { customer_id: cust.customerId } })
        .then(up => {
          const box = $('#mn-crm-cust-unit-pref-box');
          if (!box || !up) return;
          const hist = (up.breakdown && up.breakdown.length)
            ? up.breakdown.map(b => esc(b.unitName) + ': <strong>' + b.sharePercent + '%</strong> (' + b.orderCount + ' đơn)').join(' · ')
            : 'Chưa có lịch sử đặt đơn (đề xuất theo nhóm ' + esc(up.customerType || '') + ')';
          box.innerHTML = 'Đang áp dụng: <strong>' + esc(up.effectiveUnitLabel || up.effectiveUnitCode) + '</strong> (' + (up.source === 'MANUAL' ? 'Cố định' : (up.source === 'HISTORY_AUTO' ? 'Học tự động' : 'Mặc định nhóm')) + ')<br>Lịch sử: ' + hist;
          const mSel = document.querySelector('#mn-modal-body [name="unit_pref_mode"]');
          const cSel = document.querySelector('#mn-modal-body [name="unit_pref_code"]');
          if (mSel) mSel.value = up.mode || 'AUTO';
          if (cSel && up.effectiveUnitCode) cSel.value = up.effectiveUnitCode;
        }).catch(() => {});
    }
  }

  function openCustomerAddressModal(customerId, addr, customerMode) {
    const isEdit = !!(addr && addr.address_id);
    const c = (!customerMode && activePosTab().customer) || {};
    const formName = customerMode
      ? (isEdit ? 'customer-edit-address' : 'address')
      : (isEdit ? 'staff-edit-customer-address' : 'staff-add-customer-address');
    openModal(
      isEdit ? 'Sửa địa chỉ giao hàng' : 'Thêm địa chỉ giao hàng',
      '<form class="mn-form-grid" data-form="' + formName + '">' +
        '<input type="hidden" name="customer_id" value="' + esc(customerId || '') + '">' +
        (isEdit ? '<input type="hidden" name="address_id" value="' + esc(addr.address_id) + '">' : '') +
        '<div class="mn-gps-card">' +
          '<div class="mn-gps-card-head"><strong>📍 Tọa độ GPS &amp; Tự đề xuất địa chỉ</strong>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="gps-fill-form">📍 Lấy vị trí GPS &amp; Tự điền</button>' +
          '</div>' +
          '<div class="mn-gps-status"></div>' +
        '</div>' +
        '<label>Người nhận<input name="recipient_name" required value="' + esc(addr ? addr.recipient_name : (c.customerName || '')) + '"></label>' +
        '<label>SĐT nhận hàng<input name="recipient_phone" inputmode="tel" required value="' + esc(addr ? addr.recipient_phone : (c.phone || '')) + '"></label>' +
        '<label>Tỉnh / Thành phố<input name="province" required value="' + esc(addr ? addr.province : 'TP.HCM') + '"></label>' +
        '<label>Quận / Huyện<input name="district" value="' + esc(addr ? (addr.district || '') : '') + '"></label>' +
        '<label>Phường / Xã<input name="ward" value="' + esc(addr ? (addr.ward || '') : '') + '"></label>' +
        '<label>Địa chỉ chi tiết<input name="address_line" required value="' + esc(addr ? addr.address_line : '') + '"></label>' +
        '<label>Vĩ độ GPS (Latitude)<input name="latitude" type="number" step="any" value="' + esc(addr && addr.latitude !== '' && addr.latitude != null ? addr.latitude : '') + '"></label>' +
        '<label>Kinh độ GPS (Longitude)<input name="longitude" type="number" step="any" value="' + esc(addr && addr.longitude !== '' && addr.longitude != null ? addr.longitude : '') + '"></label>' +
        '<label class="mn-span-2">Chỉ dẫn giao hàng<input name="access_instructions" value="' + esc(addr ? (addr.access_instructions || '') : '') + '" placeholder="Hẻm/cổng/thang máy…"></label>' +
        '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="truck_access" value="1"' + (addr && addr.truck_access === true ? ' checked' : '') + '> Xe tải tiếp cận được</label>' +
        '<label>Khung giờ nhận hàng<input name="delivery_time_note" value="' + esc(addr ? (addr.delivery_time_note || '') : '') + '" placeholder="8h30–17h"></label>' +
        '<label>Ghi chú điểm đỗ xe<input name="parking_notes" value="' + esc(addr ? (addr.parking_notes || '') : '') + '"></label>' +
        '<label>Lưu ý hàng dễ vỡ<input name="fragile_handling_note" value="' + esc(addr ? (addr.fragile_handling_note || '') : '') + '"></label>' +
        (isEdit ? '<label class="mn-span-2">Lý do sửa địa chỉ<input name="reason" required value="Cập nhật địa chỉ giao"></label>' : '') +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">' + (isEdit ? 'Cập nhật địa chỉ' : 'Lưu địa chỉ') + '</button>' +
      '</form>'
    );
  }

  async function openPosQuickOrdersModal() {
    const reqTab = state.activeStaffTab;
    const reqSeq = state.modalSeq;
    const r = await mnBackend2StaffRequest('mnOrderList', { filters: { limit: 30, offset: 0 } });
    if (state.activeStaffTab !== reqTab || state.modalSeq !== reqSeq) return;
    const list = r.items || [];
    openModal('📋 Xử lý nhanh đơn đặt hàng (' + list.length + ' gần nhất)',
      (list.length
        ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Trạng thái</th><th>Tổng tiền</th><th>Thao tác</th></tr></thead><tbody>' +
          list.map(x =>
            '<tr><td><strong>' + esc(x.order_code) + '</strong><br><small>' + esc(shortDate(x.order_date)) + '</small></td>' +
            '<td>' + esc(x.customer_name || '—') + '<br><small>' + esc(x.recipient_phone || '') + '</small></td>' +
            '<td>' + statusBadge(x.fulfillment_status) + '</td>' +
            '<td><strong>' + money(x.grand_total) + '</strong></td>' +
            '<td><div class="mn-row-actions">' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="pos-clone-order" data-id="' + esc(x.sales_order_id) + '">Nạp POS</button>' +
              ((staffHasRole('ADMIN') || staffHasRole('SALES')) && x.fulfillment_status === 'DRAFT'
                ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="pos-quick-confirm" data-id="' + esc(x.sales_order_id) + '">✓ Duyệt</button>' : '') +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="staff-order-detail-modal" data-id="' + esc(x.sales_order_id) + '">Chi tiết</button>' +
            '</div></td></tr>'
          ).join('') + '</tbody></table></div>'
        : '<p class="mn-empty">Chưa có đơn hàng nào.</p>')
    );
  }

  // ==================== STAFF TAB 3: INVENTORY ====================

  async function renderStaffInventoryTab(p, seq = state.staffLoadSeq, keepCache = false) {
    const sub = state.staffSubTabs.inv || 'balances';
    const canManage = staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH');
    const isAdmin = staffHasRole('ADMIN');
    const [inv] = await Promise.all([
      ensureInvWorkspace(!keepCache),
      ensureCatalogWorkspace()
    ]);
    if (seq !== state.staffLoadSeq) return;
    const whs = inv.warehouses || [];
    const activeWhs = whs.filter(w => w.status === 'ACTIVE');
    const balances = inv.balances || [];
    const receipts = inv.receipts || [];
    const adjs = inv.adjustments || [];
    const movements = inv.movements || [];
    const reservations = inv.reservations || [];
    const products = state.products || [];
    const units = (state.catalogWorkspace && state.catalogWorkspace.units) || [];
    const actUnits = units.filter(u => u.status === 'ACTIVE');
    const pendAdj = adjs.filter(a => a.requestStatus === 'REQUESTED').length;
    const totalAvail = balances.reduce((s, b) => s + Number(b.available || 0), 0);

    let bodyHtml = '';
    if (sub === 'balances') {
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="inventory-check-balance">' +
            '<h4 class="mn-span-2">Tra cứu tồn chính xác theo kho / SKU</h4>' +
            '<label>Kho<select name="warehouseId"><option value="">Tất cả kho</option>' + optHtml(activeWhs, 'warehouseId', w => w.warehouseCode + ' · ' + w.warehouseName) + '</select></label>' +
            '<label>Sản phẩm<select name="productId" required>' + optHtml(products, 'productId', x => x.sku + ' · ' + x.productName) + '</select></label>' +
            '<button class="mn-btn mn-outline" type="submit"' + (!products.length ? ' disabled' : '') + '>Kiểm tra tức thời</button>' +
            '<div id="mn-inv-balance-result" class="mn-span-2"></div>' +
          '</form>' +
        '</div>' +
        '<div class="mn-panel-title">' +
          '<h4>Bảng tổng hợp tồn kho hiện có (' + balances.length + ' dòng)</h4>' +
          '<div class="mn-row-actions">' +
            '<input id="mn-inv-search" class="mn-inline-search" type="search" value="' + esc(state.adminFilters.inv || '') + '" placeholder="Lọc nhanh kho / SKU / sản phẩm…">' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="inv-export-csv">📥 Xuất CSV</button>' +
          '</div>' +
        '</div>' +
        (balances.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Kho</th><th>SKU</th><th>Sản phẩm</th><th>Tồn thực</th><th>Đang giữ</th><th>Khả dụng</th></tr></thead><tbody>' +
            balances.filter(b => filterMatch([b.warehouseCode, b.warehouseName, b.sku, b.productName].join(' '), state.adminFilters.inv)).map(b =>
              '<tr><td>' + esc(b.warehouseCode + ' · ' + b.warehouseName) + '</td><td>' + esc(b.sku) + '</td><td>' + esc(b.productName) + '</td>' +
              '<td>' + Number(b.onHand) + '</td><td>' + Number(b.reserved) + '</td><td><strong>' + Number(b.available) + '</strong></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có biến động tồn kho nào.</p>');
    } else if (sub === 'receipts' && canManage) {
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="inventory-create-receipt">' +
            '<h4 class="mn-span-2">Tạo phiếu nhập kho nhanh (1 dòng hoặc dán nhiều dòng Excel)</h4>' +
            '<label>Kho nhập<select name="warehouse_id" required>' + optHtml(activeWhs, 'warehouseId', w => w.warehouseCode + ' · ' + w.warehouseName) + '</select></label>' +
            '<label>Nguồn nhập<select name="source_type"><option value="PURCHASE">PURCHASE (Mua hàng)</option><option value="RETURN">RETURN (Hàng trả)</option></select></label>' +
            '<label>Sản phẩm (nhập lẻ 1 dòng)<select name="product_id">' + optHtml(products, 'productId', x => x.sku + ' · ' + x.productName) + '</select></label>' +
            '<label>Đơn vị tính<select name="unit_id"><option value="">Theo sản phẩm</option>' + optHtml(actUnits, 'unitId', u => u.unitCode + ' · ' + u.unitName) + '</select></label>' +
            '<label>SL dự kiến<input name="quantity_expected" type="number" min="0" step="0.001" value="10"></label>' +
            '<label>SL thực nhận<input name="quantity_received" type="number" min="0" step="0.001" value="10"></label>' +
            '<label>SL vỡ / hỏng<input name="quantity_damaged" type="number" min="0" step="0.001" value="0"></label>' +
            '<label>SL từ chối<input name="quantity_rejected" type="number" min="0" step="0.001" value="0"></label>' +
            '<label class="mn-span-2">Hoặc dán nhiều dòng Excel (<code>SKU &lt;Tab&gt; SL dự kiến &lt;Tab&gt; SL thực nhận &lt;Tab&gt; SL hỏng &lt;Tab&gt; SL từ chối</code>)' + ioTemplateBarHtml('receipts', 'mn-inv-bulk-lines') + '<textarea id="mn-inv-bulk-lines" name="raw_lines" class="mn-bulk-textarea" placeholder="LG-CUP-350\t20\t20\t0\t0\nLG-JUG-02\t10\t9\t1\t0"></textarea><div id="mn-inv-bulk-preview"></div></label>' +
            '<label>Ghi chú nhập kho<input name="notes" placeholder="Lý do nếu nhận vượt dự kiến…"></label>' +
            '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="confirm_now" value="1"> ✓ Xác nhận cộng tồn kho ngay</label>' +
            '<button class="mn-btn mn-primary mn-span-2" type="submit"' + (!activeWhs.length || !products.length ? ' disabled' : '') + '>Lưu phiếu nhập kho</button>' +
          '</form>' +
          '<form class="mn-form-grid" data-form="inventory-confirm-receipt">' +
            '<h4 class="mn-span-2">Xác nhận phiếu nhập bằng ID / Chọn từ bảng bên dưới</h4>' +
            '<label>Phiếu nhập<select name="receiptId" required>' +
              (receipts.filter(r => r.receiptStatus === 'DRAFT').length
                ? optHtml(receipts.filter(r => r.receiptStatus === 'DRAFT'), 'receiptId', r => r.receiptCode + ' · ' + r.warehouseCode + ' (' + r.totalReceived + ')', state.lastReceiptId)
                : '<option value="">Không có phiếu DRAFT nào</option>') +
            '</select></label>' +
            '<label>Ghi chú kiểm đếm<input name="reason" value="Đã kiểm đếm đủ hàng thực nhận"></label>' +
            '<button class="mn-btn mn-primary" type="submit"' + (!receipts.some(r => r.receiptStatus === 'DRAFT') ? ' disabled' : '') + '>Xác nhận nhập kho</button>' +
          '</form>' +
        '</div>' +
        '<div class="mn-panel-title mn-mt"><h4>Danh sách phiếu nhập kho (' + receipts.length + ')</h4>' +
          (receipts.length ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="inv-export-receipts-csv">📥 Xuất CSV phiếu nhập</button>' : '') +
        '</div>' +
        (receipts.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã phiếu · Nguồn</th><th>Kho</th><th>Dòng · SL nhận</th><th>Người nhận · Kiểm</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            receipts.map(rc =>
              '<tr><td><strong>' + esc(rc.receiptCode) + '</strong><br><small>' + esc(rc.sourceType) + (rc.sourceReferenceId ? ' · ' + esc(rc.sourceReferenceId) : '') + ' · ' + esc(shortDate(rc.createdAt)) + '</small></td>' +
              '<td>' + esc(rc.warehouseCode + ' · ' + rc.warehouseName) + '</td>' +
              '<td>' + rc.itemCount + ' dòng · <strong>' + Number(rc.totalReceived) + '</strong>' + (rc.notes ? '<br><small class="mn-muted">' + esc(rc.notes) + '</small>' : '') + '</td>' +
              '<td><small>' + esc([rc.receivedByName ? 'Nhận: ' + rc.receivedByName : '', rc.checkedByName ? 'Kiểm: ' + rc.checkedByName : ''].filter(Boolean).join(' · ') || '—') + '</small></td>' +
              '<td>' + statusBadge(rc.receiptStatus) + (rc.receivedAt ? '<br><small>' + esc(shortDate(rc.receivedAt)) + '</small>' : '') + '</td>' +
              '<td><div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="inv-receipt-detail-modal" data-id="' + esc(rc.receiptId) + '">Chi tiết dòng</button>' +
                (rc.receiptStatus === 'DRAFT' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="inv-confirm-receipt-row" data-id="' + esc(rc.receiptId) + '">✓ Xác nhận</button>' : '') +
              '</div></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có phiếu nhập nào.</p>');
    } else if (sub === 'reservations' && canManage) {
      const kvItems = inv.kvSourceItems || [];
      const openOIs = inv.openOrderItems || [];
      bodyHtml =
        '<form class="mn-form-grid mn-mb" data-form="inv-inbound-reserve">' +
          '<h4 class="mn-span-2">Cam kết hàng chờ về KiotViet → Dòng đơn hàng (InboundReservations)</h4>' +
          '<label>Dòng nguồn KiotViet còn trống<select name="kv_item_id" required>' +
            (kvItems.length ? optHtml(kvItems, 'kvItemId', k => (k.sourceOrderCode || '') + ' · ' + (k.sourceSku || k.sourceProductName) + ' (Còn ' + k.availableQty + ')') : '<option value="">Chưa có dòng nguồn KiotViet khả dụng</option>') +
          '</select></label>' +
          '<label>Dòng đơn nội bộ chờ hàng<select name="order_item_id" required>' +
            (openOIs.length ? optHtml(openOIs, 'orderItemId', o => o.orderCode + ' · ' + o.sku + ' (Thiếu ' + o.remainingToCommit + ')') : '<option value="">Không có đơn chờ hàng</option>') +
          '</select></label>' +
          '<label>Số lượng cam kết<input name="quantity_committed" type="number" min="0.001" step="0.001" required></label>' +
          '<label>Ghi chú cam kết<input name="reason" value="Cam kết giữ hàng KiotViet chờ nhập kho"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit"' + (!kvItems.length || !openOIs.length ? ' disabled' : '') + '>Tạo cam kết hàng chờ về</button>' +
        '</form>' +
        '<div class="mn-panel-title"><h4>Phân bổ &amp; Giữ chỗ tồn kho (Allocations · StockReservations · InboundReservations · ' + reservations.length + ')</h4></div>' +
        (reservations.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Loại</th><th>Đơn hàng · Phiếu nhập</th><th>Kho · SKU</th><th>Tổng / Xuất / Trả</th><th>Còn giữ</th><th>Trạng thái · Ghi chú</th></tr></thead><tbody>' +
            reservations.map(rs =>
              '<tr><td>' + statusBadge(rs.type) + '</td>' +
              '<td>' + (rs.orderId ? '<button type="button" class="mn-link" data-action="staff-order-detail" data-id="' + esc(rs.orderId) + '">' + esc(rs.orderCode || rs.orderId) + '</button>' : esc(rs.orderCode || '—')) + (rs.receiptCode ? '<br><small>' + esc(rs.receiptCode) + '</small>' : '') + '</td>' +
              '<td>' + esc(rs.warehouseCode + (rs.warehouseName ? ' · ' + rs.warehouseName : '')) + '<br><strong>' + esc(rs.sku) + '</strong> · ' + esc(rs.productName) + '</td>' +
              '<td>' + Number(rs.quantityTotal) + ' / ' + Number(rs.quantityFulfilled) + ' / ' + Number(rs.quantityReleased) + '</td>' +
              '<td><strong>' + Number(rs.remaining) + '</strong></td>' +
              '<td>' + statusBadge(rs.status) + '<br><small>' + esc(shortDate(rs.timestamp)) + (rs.notes ? ' · ' + esc(rs.notes) : '') + '</small></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có dòng phân bổ hoặc giữ chỗ tồn kho nào.</p>');
    } else if (sub === 'movements' && canManage) {
      bodyHtml =
        '<div class="mn-panel-title"><h4>Nhật ký biến động tồn kho (StockMovements · ' + movements.length + ' gần nhất)</h4>' +
          (movements.length ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="inv-export-movements-csv">📥 Xuất CSV nhật ký</button>' : '') +
        '</div>' +
        (movements.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Thời gian</th><th>Kho</th><th>SKU · Sản phẩm</th><th>Loại</th><th>Biến động</th><th>Trước → Sau</th><th>Tham chiếu · Người TH</th></tr></thead><tbody>' +
            movements.map(m =>
              '<tr><td>' + esc(shortDate(m.movementAt)) + '</td><td>' + esc(m.warehouseCode) + '</td>' +
              '<td><strong>' + esc(m.sku) + '</strong> · ' + esc(m.productName) + '</td>' +
              '<td>' + statusBadge(m.movementType) + '</td>' +
              '<td><strong>' + (m.quantityChange > 0 ? '+' : '') + Number(m.quantityChange) + '</strong></td>' +
              '<td>' + Number(m.quantityBefore) + ' → ' + Number(m.quantityAfter) + '</td>' +
              '<td><small>' + esc(m.referenceType) + (m.performedByName ? ' · ' + m.performedByName : '') + (m.reason ? ' · ' + m.reason : '') + '</small></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có lịch sử xuất nhập kho nào.</p>');
    } else if (sub === 'adjustments' && canManage) {
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="inventory-request-adjustment">' +
            '<h4 class="mn-span-2">Yêu cầu điều chỉnh tồn kho (2 người kiểm soát)</h4>' +
            '<label>Kho<select name="warehouse_id" required>' + optHtml(activeWhs, 'warehouseId', w => w.warehouseCode + ' · ' + w.warehouseName) + '</select></label>' +
            '<label>Sản phẩm<select name="product_id" required>' + optHtml(products, 'productId', x => x.sku + ' · ' + x.productName) + '</select></label>' +
            '<label>Số lượng thay đổi (+/-)<input name="quantity_change" type="number" step="0.001" required></label>' +
            '<label>Lý do điều chỉnh (bắt buộc)<input name="reason" required></label>' +
            '<button class="mn-btn mn-primary" type="submit">Gửi yêu cầu điều chỉnh</button>' +
          '</form>' +
        '</div>' +
        '<h4 class="mn-mt">Danh sách yêu cầu điều chỉnh (' + adjs.length + ')</h4>' +
        (adjs.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã YC</th><th>Kho · Sản phẩm</th><th>Thay đổi</th><th>Lý do &amp; Người tạo</th><th>Trạng thái</th><th>Duyệt (Admin)</th></tr></thead><tbody>' +
            adjs.map(adj =>
              '<tr><td>' + esc(adj.adjustmentCode) + '</td><td>' + esc(adj.warehouseName) + '<br><strong>' + esc(adj.sku + ' · ' + adj.productName) + '</strong></td>' +
              '<td><strong>' + (adj.quantityChange > 0 ? '+' : '') + Number(adj.quantityChange) + '</strong> ' + esc(adj.unitName) + '</td>' +
              '<td>' + esc(adj.reason) + '<br><small>Bởi: ' + esc(adj.requestedByName) + '</small></td>' +
              '<td>' + statusBadge(adj.requestStatus) + '</td>' +
              '<td>' + (isAdmin && ['REQUESTED', 'APPROVED'].includes(adj.requestStatus)
                ? '<div class="mn-row-actions"><button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="inv-adj-review" data-id="' + esc(adj.adjustmentRequestId) + '" data-decision="APPROVE">✓ Duyệt</button><button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="inv-adj-review" data-id="' + esc(adj.adjustmentRequestId) + '" data-decision="REJECT">✕ Từ chối</button></div>'
                : '<small>' + esc(adj.reviewedByName || '—') + (adj.reviewedAt ? '<br>' + esc(shortDate(adj.reviewedAt)) : '') + (adj.reviewNote ? '<br>' + esc(adj.reviewNote) : '') + '</small>') + '</td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có yêu cầu điều chỉnh tồn nào.</p>');
    } else {
      bodyHtml =
        '<div class="mn-panel-title"><h4>Danh mục Kho hàng (' + whs.length + ')</h4>' +
          (isAdmin ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="wh-create-modal">+ Thêm kho hàng</button>' : '') +
        '</div>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Mã kho</th><th>Tên kho</th><th>Địa chỉ · Tọa độ GPS</th><th>Quản lý kho · Ngày tạo</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
        whs.map(w => {
          const hasGeo = w.latitude !== '' && w.latitude != null && w.longitude !== '' && w.longitude != null;
          return '<tr><td><strong>' + esc(w.warehouseCode) + '</strong></td><td>' + esc(w.warehouseName) + '</td><td>' + esc(w.address || '—') +
            (hasGeo ? '<br><small>📍 ' + esc(w.latitude + ', ' + w.longitude) + ' · <a href="https://maps.google.com/?q=' + encodeURIComponent(w.latitude + ',' + w.longitude) + '" target="_blank" rel="noopener noreferrer">Maps</a></small>' : '') +
            '</td><td>' + esc(w.managerName || '—') + (w.createdAt ? '<br><small>' + esc(shortDate(w.createdAt)) + '</small>' : '') + '</td><td>' + statusBadge(w.status) + '</td>' +
            '<td>' + (isAdmin ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="wh-toggle-status" data-id="' + esc(w.warehouseId) + '" data-next="' + (w.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE') + '">' + (w.status === 'ACTIVE' ? 'Ngừng kho' : 'Kích hoạt') + '</button>' : '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    const tabs = [{ id: 'balances', label: 'Tồn kho SKU' }];
    if (canManage) {
      tabs.push({ id: 'receipts', label: 'Phiếu nhập kho' });
      tabs.push({ id: 'reservations', label: 'Giữ chỗ & Phân bổ (' + reservations.length + ')' });
      tabs.push({ id: 'movements', label: 'Nhật ký kho (' + movements.length + ')' });
      tabs.push({ id: 'adjustments', label: 'Điều chỉnh tồn (' + pendAdj + ')' });
    }
    tabs.push({ id: 'warehouses', label: 'Danh sách Kho' });

    p.innerHTML =
      kpiStrip([
        { label: 'Kho hoạt động', value: activeWhs.length + ' / ' + whs.length },
        { label: 'Dòng SKU có tồn', value: balances.length },
        { label: 'Tổng SL khả dụng', value: totalAvail },
        { label: 'Điều chỉnh chờ duyệt', value: pendAdj }
      ]) +
      subnavPills('inv', sub, tabs) +
      bodyHtml;
  }

  // ==================== STAFF TAB 4: SHIPMENTS ====================

  async function renderStaffShipmentsTab(p, seq = state.staffLoadSeq, keepCache = false) {
    const isDriver = staffHasRole('DRIVER');
    const canOps = staffHasRole('ADMIN') || staffHasRole('WAREHOUSE_DISPATCH');
    if (isDriver && !canOps) {
      const r = await ensureDriverShipments(!keepCache);
      if (seq !== state.staffLoadSeq) return;
      const a = r.items || [];
      p.innerHTML =
        '<div class="mn-panel-title"><div><h3>Chuyến giao được phân công</h3><p>Chỉ bật GPS khi bắt đầu ca giao; bấm chi tiết để cập nhật kết quả và bằng chứng.</p></div></div>' +
        (a.length
          ? '<div class="mn-address-list">' + a.map(x => {
              const id = x.shipmentId || x.shipment_id;
              const code = x.shipmentCode || x.shipment_code || id;
              const st = String(x.shipmentStatus || x.shipment_status || '');
              const gpsOn = x.gpsSharing !== undefined ? !!x.gpsSharing : (!!x.gps_share_started_at && !x.gps_share_ended_at);
              return (
                '<article class="mn-address"><strong>' + esc(code) + '</strong> ' + statusBadge(st) +
                '<p>GPS: ' + (gpsOn ? 'Đang chia sẻ' : 'Đang tắt') + '</p>' +
                '<div class="mn-actions-row">' +
                  '<button type="button" class="mn-btn mn-outline" data-action="shipment-track" data-id="' + esc(id) + '">Chi tiết / Xử lý</button>' +
                  (['IN_TRANSIT', 'PARTIAL', 'FAILED'].includes(st)
                    ? (gpsOn ? '<button type="button" class="mn-btn mn-outline" data-action="gps-stop" data-id="' + esc(id) + '">Tắt GPS</button>' : '<button type="button" class="mn-btn mn-primary" data-action="gps-start" data-id="' + esc(id) + '">Bật GPS</button>')
                    : '') +
                '</div></article>'
              );
            }).join('') + '</div>'
          : '<p class="mn-empty">Chưa có chuyến giao nào được phân công.</p>');
      return;
    }

    const sub = state.staffSubTabs.ship || 'trips';
    const res = await ensureDelResources(!keepCache);
    if (seq !== state.staffLoadSeq) return;
    const shipments = res.shipments || [];
    const vehicles = res.vehicles || [];
    const isAdmin = staffHasRole('ADMIN');

    p.innerHTML =
      kpiStrip([
        { label: 'Tổng chuyến hiển thị', value: shipments.length },
        { label: 'Chờ xuất kho (PLANNED)', value: shipments.filter(s => s.shipmentStatus === 'PLANNED').length },
        { label: 'Đang chạy (IN_TRANSIT)', value: shipments.filter(s => s.shipmentStatus === 'IN_TRANSIT').length },
        { label: 'Phương tiện hoạt động', value: vehicles.filter(v => v.status === 'ACTIVE').length + ' / ' + vehicles.length }
      ]) +
      '<div class="mn-panel-title">' +
        '<div><h3>Điều phối &amp; Vận tải</h3><p>Lập chuyến → Gán tài xế/xe → Xuất kho → Theo dõi &amp; Đóng chuyến</p></div>' +
        '<button type="button" class="mn-btn mn-primary" data-action="shipment-plan-open">+ Lập chuyến giao mới</button>' +
      '</div>' +
      subnavPills('ship', sub, [
        { id: 'trips', label: 'Danh sách chuyến giao' },
        { id: 'vehicles', label: 'Quản lý phương tiện & tài xế' }
      ]) +
      (sub === 'vehicles'
        ? '<div class="mn-panel-title"><h4>Phương tiện (' + vehicles.length + ')</h4>' +
            (isAdmin ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="veh-create-modal">+ Thêm xe mới</button>' : '') +
          '</div>' +
          '<div class="mn-table-wrap"><table><thead><tr><th>Mã xe</th><th>Biển số</th><th>Loại</th><th>Tải trọng · Thể tích · Ghi chú</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
          vehicles.map(v =>
            '<tr><td><strong>' + esc(v.vehicleCode) + '</strong></td><td>' + esc(v.licensePlate || '—') + '</td><td>' + esc(v.vehicleType) + '</td><td>' + Number(v.payloadCapacityKg) + ' kg' + (v.volumeCapacityM3 !== '' && v.volumeCapacityM3 != null ? ' · ' + Number(v.volumeCapacityM3) + ' m³' : '') + (v.notes ? '<br><small>' + esc(v.notes) + '</small>' : '') + '</td>' +
            '<td>' + statusBadge(v.status) + '</td>' +
            '<td>' + (isAdmin ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="veh-toggle-status" data-id="' + esc(v.vehicleId) + '" data-next="' + (v.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE') + '">' + (v.status === 'ACTIVE' ? 'Ngừng xe' : 'Kích hoạt') + '</button>' : '—') + '</td></tr>'
          ).join('') + '</tbody></table></div>'
        : (shipments.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã chuyến · Trọng lượng</th><th>Kho xuất · Lịch trình</th><th>Xe · Tài xế</th><th>SL dòng</th><th>GPS</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            shipments.map(x =>
              '<tr><td><button type="button" class="mn-link" data-action="shipment-track" data-id="' + esc(x.shipmentId) + '">' + esc(x.shipmentCode) + '</button><br><small>' + Number(x.totalWeightKg || 0) + ' kg</small></td>' +
              '<td>' + esc(x.warehouseName || '—') + '<br><small>' + esc(shortDate(x.actualDepartureAt || x.plannedDepartureAt)) + (x.plannedReturnAt ? ' → Về: ' + esc(shortDate(x.plannedReturnAt)) : '') + '</small></td>' +
              '<td><strong>' + esc(x.vehicleCode || '') + (x.licensePlate ? ' (' + x.licensePlate + ')' : '') + '</strong><br><small>' + esc(x.driverName || '—') + (x.driverPhone ? ' · ' + x.driverPhone : '') + '</small></td>' +
              '<td>' + Number(x.itemCount || 0) + '</td>' +
              '<td>' + (x.gpsSharing ? statusBadge('ACTIVE') : 'Tắt') + (x.gpsShareStartedAt ? '<br><small>' + esc(shortDate(x.gpsShareStartedAt)) + '</small>' : '') + '</td>' +
              '<td>' + statusBadge(x.shipmentStatus) + '</td>' +
              '<td><div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="shipment-track" data-id="' + esc(x.shipmentId) + '">Chi tiết</button>' +
                (x.shipmentStatus === 'PLANNED' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="shipment-dispatch" data-id="' + esc(x.shipmentId) + '">Xuất kho</button>' : '') +
                (['PLANNED', 'IN_TRANSIT'].includes(x.shipmentStatus) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="shipment-reassign-modal" data-id="' + esc(x.shipmentId) + '">Đổi tài xế/xe</button>' : '') +
              '</div></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có chuyến giao nào.</p>'));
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
        '<p class="mn-muted">Gợi ý: Vào tab <strong>Kho &amp; Tồn</strong> để nhập kho, rồi vào <strong>Đơn hàng → Chi tiết → Phân bổ kho</strong> trước khi lập chuyến.</p>';
      return;
    }
    const whsWithLines = wh.filter(w => lines.some(l => String(l.warehouseId) === String(w.warehouseId)));
    const initWhId = (whsWithLines[0] && whsWithLines[0].warehouseId) || wh[0].warehouseId;
    p.innerHTML =
      '<button type="button" class="mn-link" data-staff="shipments">← Quay lại giao vận</button>' +
      '<h3>Lập chuyến giao mới (chọn nhiều đơn cùng kho)</h3>' +
      '<form class="mn-form-grid" data-form="shipment-plan">' +
        '<label>Kho xuất hàng<select name="warehouse_id" required>' + optHtml(whsWithLines.length ? whsWithLines : wh, 'warehouseId', w => w.warehouseCode + ' · ' + w.warehouseName, initWhId) + '</select></label>' +
        '<label>Tài xế<select name="driver_user_id" required>' + optHtml(drivers, 'userId', x => x.fullName + ' · ' + x.phone) + '</select></label>' +
        '<label>Phương tiện<select name="vehicle_id" required>' + optHtml(vehicles, 'vehicleId', x => x.vehicleCode + ' · ' + (x.licensePlate || '—') + ' · ' + x.payloadCapacityKg + ' kg') + '</select></label>' +
        '<label>Giờ dự kiến xuất phát<input name="planned_departure_at" type="datetime-local"></label>' +
        '<label>Giờ dự kiến về<input name="planned_return_at" type="datetime-local"></label>' +
        '<div id="mn-plan-weight-summary" class="mn-address" style="margin:0;align-self:end;"></div>' +
        '<div class="mn-span-2 mn-table-wrap"><table><thead><tr><th>Chọn</th><th>Đơn hàng · Khách</th><th>SKU · Sản phẩm</th><th>Sẵn sàng</th><th>SL xếp xe</th><th>Khối lượng</th></tr></thead><tbody id="mn-plan-lines-body"></tbody></table></div>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">Lập chuyến (PLANNED)</button>' +
      '</form>';
    const form = p.querySelector('[data-form="shipment-plan"]');
    const vehMap = {};
    vehicles.forEach(v => { vehMap[String(v.vehicleId)] = Number(v.payloadCapacityKg || 0); });
    function updatePlanWeight() {
      const cap = vehMap[String(form.querySelector('[name="vehicle_id"]').value)] || 0;
      let totalKg = 0, count = 0;
      form.querySelectorAll('.mn-plan-chk:checked').forEach(chk => {
        const tr = chk.closest('tr');
        const q = Number((tr.querySelector('.mn-plan-qty') && tr.querySelector('.mn-plan-qty').value) || 0);
        const wg = Number(chk.dataset.weightGram || 0);
        totalKg += (wg * q) / 1000;
        count += 1;
      });
      const el = $('#mn-plan-weight-summary');
      const over = cap > 0 && totalKg > cap;
      if (el) el.innerHTML = '<strong>Đã chọn ' + count + ' dòng: ' + (Math.round(totalKg * 100) / 100) + ' kg</strong> / Tải trọng xe: ' + cap + ' kg' + (over ? ' <span class="mn-error" style="padding:2px 6px;">Vượt tải trọng!</span>' : '');
    }
    function renderPlanLines() {
      const whId = String(form.querySelector('[name="warehouse_id"]').value || '');
      const subLines = lines.filter(l => String(l.warehouseId) === whId);
      const tb = $('#mn-plan-lines-body');
      if (!tb) return;
      tb.innerHTML = subLines.map((x, idx) =>
        '<tr><td><input type="checkbox" class="mn-plan-chk" value="' + esc(x.orderItemId) + '" data-weight-gram="' + Number(x.weightGram || 0) + '"' + (idx === 0 ? ' checked' : '') + '></td>' +
        '<td><strong>' + esc(x.orderCode) + '</strong><br><small>' + esc(x.customerName) + '</small></td>' +
        '<td><strong>' + esc(x.sku) + '</strong> · ' + esc(x.productName) + '</td>' +
        '<td>' + Number(x.quantityAvailable) + '</td>' +
        '<td><input type="number" class="mn-plan-qty" min="0.001" step="0.001" max="' + Number(x.quantityAvailable) + '" value="' + Number(x.quantityAvailable) + '" style="width:92px;"></td>' +
        '<td><small>' + Number(x.weightGram || 0) + ' g/đv</small></td></tr>'
      ).join('');
      updatePlanWeight();
    }
    form.querySelector('[name="warehouse_id"]').addEventListener('change', renderPlanLines);
    form.querySelector('[name="vehicle_id"]').addEventListener('change', updatePlanWeight);
    form.addEventListener('change', ev => { if (ev.target.classList.contains('mn-plan-chk') || ev.target.classList.contains('mn-plan-qty')) updatePlanWeight(); });
    form.addEventListener('input', ev => { if (ev.target.classList.contains('mn-plan-qty')) updatePlanWeight(); });
    renderPlanLines();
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
    window.__mnLastPrintShipment = { s, items, orders };

    p.innerHTML =
      '<div class="mn-panel-title">' +
        '<div><button type="button" class="mn-link" data-staff="shipments">← Danh sách chuyến</button>' +
        '<h3>Chuyến giao ' + esc(s.shipment_code || s.shipment_id) + ' ' + statusBadge(st) + '</h3></div>' +
        '<div class="mn-actions-row">' +
          '<button type="button" class="mn-btn mn-outline" data-action="shipment-refresh" data-id="' + esc(shipmentId) + '">↻ Làm mới</button>' +
          '<button type="button" class="mn-btn mn-outline" data-action="print-last-shipment">🖨 Lệnh giao</button>' +
          (canOps && st === 'PLANNED' ? '<button type="button" class="mn-btn mn-primary" data-action="shipment-dispatch" data-id="' + esc(shipmentId) + '">Xuất kho &amp; Khởi hành</button>' : '') +
          (canOps && ['PLANNED', 'IN_TRANSIT'].includes(st) ? '<button type="button" class="mn-btn mn-outline" data-action="shipment-reassign-modal" data-id="' + esc(shipmentId) + '">Đổi tài xế/xe</button>' : '') +
          (canOps && st === 'PLANNED' ? '<button type="button" class="mn-btn mn-danger" data-action="shipment-cancel" data-id="' + esc(shipmentId) + '">Hủy chuyến</button>' : '') +
          (['IN_TRANSIT', 'PARTIAL', 'FAILED'].includes(st) ? '<button type="button" class="mn-btn mn-primary" data-action="shipment-close" data-id="' + esc(shipmentId) + '">Đóng chuyến</button>' : '') +
          (isDriver && ['IN_TRANSIT', 'PARTIAL', 'FAILED'].includes(st)
            ? (gpsOn ? '<button type="button" class="mn-btn mn-outline" data-action="gps-stop" data-id="' + esc(shipmentId) + '">Tắt GPS</button>' : '<button type="button" class="mn-btn mn-primary" data-action="gps-start" data-id="' + esc(shipmentId) + '">Bật GPS</button>')
            : '') +
        '</div>' +
      '</div>' +
      '<div class="mn-address">' +
        '<p>Khối lượng: <strong>' + Number(s.total_weight_kg || 0) + ' kg</strong> · KH xuất: ' + esc(shortDate(s.planned_departure_at)) + (s.actual_departure_at ? ' · Thực xuất: ' + esc(shortDate(s.actual_departure_at)) : '') + (s.planned_return_at ? ' · KH về: ' + esc(shortDate(s.planned_return_at)) : '') + (s.actual_return_at ? ' · Thực về: ' + esc(shortDate(s.actual_return_at)) : '') + '</p>' +
        '<p>GPS: ' + (gpsOn ? '<strong>Đang bật</strong>' : 'Đang tắt') + (s.gps_share_started_at ? ' (Mở: ' + esc(shortDate(s.gps_share_started_at)) + (s.gps_share_ended_at ? ' · Tắt: ' + esc(shortDate(s.gps_share_ended_at)) : '') + ')' : '') + (s.notes ? ' · Ghi chú: ' + esc(s.notes) : '') + '</p>' +
        (latest ? '<p>Vị trí mới nhất: ' + esc(latest.latitude) + ', ' + esc(latest.longitude) + (latest.accuracy_m != null && latest.accuracy_m !== '' ? ' (±' + Number(latest.accuracy_m) + 'm)' : '') + ' (' + esc(shortDate(latest.recorded_at)) + ') — <a href="' + mapLink + '" target="_blank" rel="noopener noreferrer">Mở Google Maps</a></p>' : '') +
        (s.route_json ? '<details><summary style="font-size:12px;cursor:pointer;">Tuyến lộ trình (route_json)</summary><pre class="mn-json-pre">' + esc(s.route_json) + '</pre></details>' : '') +
      '</div>' +
      '<h4 class="mn-mt">Dòng hàng &amp; Cập nhật kết quả giao (' + items.length + ')</h4>' +
      '<div class="mn-address-list">' + items.map(x =>
        '<article class="mn-address">' +
          '<strong>' + esc(x.sku || x.order_item_id) + (x.productName ? ' · ' + esc(x.productName) : '') + (x.unit ? ' (' + esc(x.unit) + ')' : '') + '</strong> ' + statusBadge(x.delivery_status) +
          (x.orderCode ? '<p><small>Đơn hàng: ' + esc(x.orderCode) + (x.weightGram ? ' · ' + Number(x.weightGram) + ' g/đv' : '') + '</small></p>' : '') +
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
              '<details class="mn-register-box"><summary>Ghi nhận bằng chứng giao hàng (Ảnh Drive / Chữ ký / Tiền mặt / GPS)</summary>' +
                '<form class="mn-form-grid" data-form="delivery-add-proof">' +
                  '<input type="hidden" name="shipment_item_id" value="' + esc(x.shipment_item_id) + '">' +
                  '<label>Loại bằng chứng<select name="proof_type"><option value="PHOTO">PHOTO (Ảnh giao hàng Drive)</option><option value="CASH_CONFIRMATION">CASH_CONFIRMATION</option><option value="CREDIT_ACKNOWLEDGEMENT">CREDIT_ACKNOWLEDGEMENT</option><option value="SIGNATURE">SIGNATURE (Ảnh chữ ký)</option><option value="GPS">GPS</option></select></label>' +
                  '<label>Tải ảnh chụp (nếu PHOTO/SIGNATURE)<input type="file" name="proof_file" accept="image/*" capture="environment"></label>' +
                  '<label>Người nhận ký xác nhận<input name="customer_confirmed_by"></label>' +
                  '<label>Hoặc File ID có sẵn (Files)<input name="file_id" placeholder="Tự động điền khi tải ảnh"></label>' +
                  '<label>Latitude (nếu GPS)<input name="latitude" type="number" step="any"></label>' +
                  '<label>Longitude (nếu GPS)<input name="longitude" type="number" step="any"></label>' +
                  '<label class="mn-span-2">Ghi chú bằng chứng<input name="note"></label>' +
                  '<button class="mn-btn mn-outline" type="submit">Lưu bằng chứng</button>' +
                '</form></details>'
            : '') +
        '</article>'
      ).join('') + '</div>' +
      '<h4 class="mn-mt">Điểm giao (' + orders.length + ')</h4>' +
      '<div class="mn-address-list">' + orders.map(x => {
        const rec = x.recipient || {};
        const notes = [
          rec.truck_access === true ? 'Xe tải vào được' : '',
          rec.delivery_time_note ? 'Giờ giao: ' + rec.delivery_time_note : '',
          rec.parking_notes ? 'Đỗ xe: ' + rec.parking_notes : '',
          rec.fragile_handling_note ? 'Hàng dễ vỡ: ' + rec.fragile_handling_note : '',
          rec.access_instructions ? 'Chỉ dẫn: ' + rec.access_instructions : '',
          x.customer_note ? 'Ghi chú đơn: ' + x.customer_note : ''
        ].filter(Boolean);
        return '<article class="mn-address"><strong>' + esc(x.order_code) + '</strong> ' + statusBadge(x.delivery_status) +
          (x.requested_delivery_at ? '<p><small>Hẹn giao: ' + esc(shortDate(x.requested_delivery_at)) + '</small></p>' : '') +
          '<p>' + esc(rec.recipient_name) + ' · ' + esc(rec.recipient_phone) + '</p>' +
          '<p>' + esc([rec.address_line, rec.ward, rec.district, rec.province].filter(Boolean).join(', ')) + '</p>' +
          (notes.length ? '<p class="mn-muted" style="font-size:12.5px;">' + esc(notes.join(' · ')) + '</p>' : '') +
        '</article>';
      }).join('') + '</div>' +
      (proofs.length
        ? '<h4 class="mn-mt">Bằng chứng đã ghi nhận (' + proofs.length + ')</h4><div class="mn-address-list">' +
          proofs.map(pr => {
            const pImg = pr.fileUrl ? (fastImageUrl(pr.fileUrl, 480) || safeImageUrl(pr.fileUrl)) : '';
            const hasCoords = pr.latitude !== '' && pr.latitude != null && pr.longitude !== '' && pr.longitude != null;
            return '<article class="mn-address"><strong>' + esc(pr.proof_type) + '</strong>' +
              '<p>' + esc(shortDate(pr.captured_at)) + (pr.capturedByName ? ' · Bởi: ' + esc(pr.capturedByName) : '') + (pr.customer_confirmed_by ? ' · Khách ký: ' + esc(pr.customer_confirmed_by) : '') + '</p>' +
              (pr.note ? '<p>' + esc(pr.note) + '</p>' : '') +
              (hasCoords ? '<p style="font-size:12px;">📍 GPS: ' + esc(pr.latitude + ', ' + pr.longitude) + ' · <a href="https://maps.google.com/?q=' + encodeURIComponent(pr.latitude + ',' + pr.longitude) + '" target="_blank" rel="noopener noreferrer">Xem bản đồ</a></p>' : '') +
              (pImg ? '<a href="' + esc(pImg) + '" target="_blank" rel="noopener noreferrer"><img class="mn-proof-thumb" loading="lazy" src="' + esc(pImg) + '" alt="Bằng chứng ' + esc(pr.proof_type) + '"></a>' : '') +
            '</article>';
          }).join('') + '</div>'
        : '') +
      (locations.length
        ? '<h4 class="mn-mt">Nhật ký tọa độ tài xế (' + locations.length + ' gần nhất)</h4><div class="mn-table-wrap"><table><thead><tr><th>Thời gian</th><th>Tọa độ (Lat, Lng)</th><th>Độ chính xác</th><th>Bản đồ</th></tr></thead><tbody>' +
          locations.slice(0, 15).map(loc =>
            '<tr><td>' + esc(shortDate(loc.recorded_at)) + '</td><td>' + esc(loc.latitude + ', ' + loc.longitude) + '</td><td>' + (loc.accuracy_m !== '' && loc.accuracy_m != null ? '±' + Number(loc.accuracy_m) + 'm' : '—') + '</td><td><a href="https://maps.google.com/?q=' + encodeURIComponent(loc.latitude + ',' + loc.longitude) + '" target="_blank" rel="noopener noreferrer">Google Maps</a></td></tr>'
          ).join('') + '</tbody></table></div>'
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
          input: { shipment_id: shipmentId, latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy_m: pos.coords.accuracy }
        });
      } catch (err) { note('Không gửi được vị trí: ' + err.message, true); }
    }, async err => {
      note('Không lấy được vị trí GPS: ' + err.message, true);
      stopGpsWatcherLocal();
      try { await mnBackend2StaffRequest('mnDeliveryStopGpsShare', { shipmentId }); } catch (_) {}
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    invalidateStaffCaches(['driverShipmentsCache', 'delResources']);
    note('Đã bật chia sẻ vị trí GPS.');
    if (state.currentShipmentId === shipmentId) await mnLoadShipmentTracking(shipmentId);
    else await softRefreshStaff('shipments', ['driverShipmentsCache', 'delResources']);
  }

  async function mnStopDriverGps(shipmentId) {
    stopGpsWatcherLocal();
    await mnBackend2StaffRequest('mnDeliveryStopGpsShare', { shipmentId });
    invalidateStaffCaches(['driverShipmentsCache', 'delResources']);
    note('Đã tắt chia sẻ vị trí GPS.');
    if (state.currentShipmentId === shipmentId) await mnLoadShipmentTracking(shipmentId);
    else await softRefreshStaff('shipments', ['driverShipmentsCache', 'delResources']);
  }

  // ==================== STAFF TAB 5: FINANCE & VAT ====================

  async function renderStaffFinanceTab(p, seq = state.staffLoadSeq, keepCache = false) {
    const sub = state.staffSubTabs.fin || 'receipts';
    const isAdmin = staffHasRole('ADMIN');
    const [fin, custs] = await Promise.all([ensureFinWorkspace(!keepCache), ensureCrmCustomers()]);
    if (seq !== state.staffLoadSeq) return;
    const receipts = fin.receipts || [], allocs = fin.allocations || [], vats = fin.vatRequests || [], openOrders = fin.openOrders || [], supSums = fin.supplierSummaries || [], supEntries = fin.supplierEntries || [];

    const pendRct = receipts.filter(r => r.receiptStatus === 'PENDING').length;
    const unallocAmt = receipts.filter(r => r.receiptStatus === 'CONFIRMED').reduce((s, r) => s + Number(r.remainingAmount || 0), 0);
    const totalDebtOpen = openOrders.reduce((s, o) => s + Number(o.remainingAmount || 0), 0);
    const pendVat = vats.filter(v => v.requestStatus === 'PENDING').length;

    let bodyHtml = '';
    if (sub === 'receipts') {
      bodyHtml =
        '<div class="mn-panel-title"><h4>Phiếu thu &amp; Phân bổ công nợ</h4>' +
          '<div class="mn-row-actions">' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-staff="debt-handover">📋 Bàn giao công nợ Sale →</button>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="fin-export-receipts-csv">📥 Xuất CSV phiếu thu</button>' +
            '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="fin-create-receipt-modal">+ Tạo phiếu thu mới</button>' +
          '</div>' +
        '</div>' +
        (receipts.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã phiếu</th><th>Khách hàng</th><th>Phương thức</th><th>Số tiền</th><th>Còn chưa phân bổ</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            receipts.map(r =>
              '<tr><td><strong>' + esc(r.receiptCode) + '</strong><br><small>' + esc(shortDate(r.receivedAt)) + (r.receivedByName ? ' · NV: ' + esc(r.receivedByName) : '') + '</small></td>' +
              '<td>' + esc(r.customerName || r.customerId) + (r.customerCode ? ' <small>(' + esc(r.customerCode) + ')</small>' : '') + (r.transactionReference ? '<br><small>UNC: ' + esc(r.transactionReference) + '</small>' : '') + (r.notes ? '<br><small class="mn-muted">' + esc(r.notes) + '</small>' : '') + '</td>' +
              '<td>' + esc(r.paymentMethod) + '</td><td><strong>' + money(r.amount) + '</strong></td><td>' + money(r.remainingAmount) + '</td>' +
              '<td>' + statusBadge(r.receiptStatus) + '</td>' +
              '<td><div class="mn-row-actions">' +
                (r.receiptStatus === 'PENDING' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="fin-confirm-receipt-row" data-id="' + esc(r.receiptId) + '">✓ Xác nhận tiền</button>' : '') +
                (r.receiptStatus === 'CONFIRMED' && r.remainingAmount > 0 ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="fin-allocate-modal" data-id="' + esc(r.receiptId) + '">Phân bổ đơn</button>' : '') +
              '</div></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có phiếu thu nào.</p>') +
        '<h4 class="mn-mt">Lịch sử phân bổ thanh toán (' + allocs.length + ')</h4>' +
        (allocs.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Phiếu thu</th><th>Đơn hàng</th><th>Khách hàng</th><th>Số tiền</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            allocs.map(al =>
              '<tr><td>' + esc(al.receiptCode) + '</td><td>' + esc(al.orderCode) + '</td><td>' + esc(al.customerName) + '</td>' +
              '<td><strong>' + money(al.allocatedAmount) + '</strong></td><td>' + statusBadge(al.status) + '</td>' +
              '<td>' + (al.status === 'ACTIVE' ? '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="fin-reverse-alloc-row" data-id="' + esc(al.allocationId) + '">Đảo phân bổ</button>' : '—') + '</td></tr>'
            ).join('') + '</tbody></table></div>'
          : '');
    } else if (sub === 'vat') {
      bodyHtml =
        '<div class="mn-panel-title"><h4>Yêu cầu xuất hóa đơn VAT &amp; Hóa đơn điện tử (' + vats.length + ')</h4>' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="fin-export-vat-csv">📥 Xuất CSV VAT</button>' +
        '</div>' +
        (vats.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã YC · Đơn</th><th>Thông tin xuất hóa đơn</th><th>Giá trị</th><th>Duyệt VAT</th><th>Hóa đơn điện tử</th><th>Thao tác</th></tr></thead><tbody>' +
            vats.map(v =>
              '<tr><td><strong>' + esc(v.requestCode) + '</strong><br><small>Đơn: ' + esc(v.orderCode) + '</small></td>' +
              '<td><strong>' + esc(v.taxName) + '</strong> (MST: ' + esc(v.taxCode) + ')<br><small>' + esc(v.taxAddress + ' · ' + v.taxEmail) + '</small></td>' +
              '<td><strong>' + money(v.invoiceAmount) + '</strong>' + (v.requestedAt ? '<br><small>YC: ' + esc(shortDate(v.requestedAt)) + (v.requestedByName ? ' (' + esc(v.requestedByName) + ')' : '') + '</small>' : '') + '</td>' +
              '<td>' + statusBadge(v.requestStatus) + (v.reviewedAt ? '<br><small>' + esc(v.reviewedByName || '') + ' · ' + esc(shortDate(v.reviewedAt)) + '</small>' : '') + (v.rejectionReason ? '<br><small>' + esc(v.rejectionReason) + '</small>' : '') + '</td>' +
              '<td>' + (v.eInvoice ? statusBadge(v.eInvoice.invoiceStatus) + '<br><small>' + esc(v.eInvoice.providerCode + ' ' + (v.eInvoice.invoiceSeries || '') + '#' + v.eInvoice.invoiceNumber) + (v.eInvoice.issuedAt ? ' · ' + esc(shortDate(v.eInvoice.issuedAt)) : '') + (v.eInvoice.invoiceUrl ? ' · <a href="' + esc(v.eInvoice.invoiceUrl) + '" target="_blank" rel="noopener noreferrer">Tải HĐĐT</a>' : '') + '</small>' : 'Chưa phát hành') + '</td>' +
              '<td><div class="mn-row-actions">' +
                (v.requestStatus === 'PENDING'
                  ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="fin-vat-row" data-id="' + esc(v.vatRequestId) + '" data-decision="APPROVE">✓ Duyệt</button>' +
                    '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="fin-vat-row" data-id="' + esc(v.vatRequestId) + '" data-decision="REJECT">✕ Từ chối</button>'
                  : '') +
                (v.requestStatus === 'APPROVED' ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="fin-einvoice-modal" data-id="' + esc(v.vatRequestId) + '">Ghi HĐĐT</button>' : '') +
              '</div></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có yêu cầu xuất hóa đơn VAT nào.</p>');
    } else if (sub === 'ledgers') {
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="finance-customer-ledger-pick">' +
            '<h4 class="mn-span-2">Sổ công nợ Khách hàng</h4>' +
            '<label class="mn-span-2">Chọn khách hàng<select name="customerId" required>' + optHtml(custs, 'customerId', custLabel) + '</select></label>' +
            '<button class="mn-btn mn-primary" type="submit"' + (!custs.length ? ' disabled' : '') + '>Xem sổ công nợ khách</button>' +
          '</form>' +
          '<form class="mn-form-grid" data-form="finance-supplier-post">' +
            '<h4 class="mn-span-2">Ghi sổ công nợ Nhà cung cấp (SupplierLedger)</h4>' +
            '<label>Mã đối tác<input name="counterparty_code" required value="LOTUS_HQ"></label>' +
            '<label>Loại bút toán<select name="entry_type"><option value="DEBIT">DEBIT (Tăng nợ)</option><option value="CREDIT">CREDIT (Thanh toán)</option></select></label>' +
            '<label>Số tiền (VND)<input name="amount" type="number" min="1" step="1" required></label>' +
            '<label>Mã chứng từ<input name="reference_code"></label>' +
            '<label class="mn-span-2">Diễn giải (bắt buộc)<input name="reason" required></label>' +
            '<button class="mn-btn mn-outline" type="submit">Ghi bút toán NCC</button>' +
          '</form>' +
        '</div>' +
        (supSums.length
          ? '<h4 class="mn-mt">Tổng hợp đối tác NCC (' + supSums.length + ')</h4><div class="mn-address-list">' +
            supSums.map(s => '<article class="mn-address"><strong>' + esc(s.counterpartyCode) + '</strong><h3 class="mn-kpi-num">' + money(s.balance) + '</h3><button type="button" class="mn-link" data-action="fin-supplier-view" data-code="' + esc(s.counterpartyCode) + '">Xem chi tiết bút toán</button></article>').join('') +
            '</div>'
          : '') +
        (supEntries.length
          ? '<div class="mn-table-wrap mn-mt"><table><thead><tr><th>Ngày</th><th>Đối tác</th><th>Loại</th><th>Số tiền</th><th>Diễn giải</th><th>Thao tác</th></tr></thead><tbody>' +
            supEntries.slice(0, 25).map(e =>
              '<tr><td>' + esc(shortDate(e.entry_at)) + '</td><td>' + esc(e.counterparty_code) + '</td><td>' + statusBadge(e.entry_type) + '</td>' +
              '<td><strong>' + money(e.amount) + '</strong></td><td>' + esc(e.description) + '</td>' +
              '<td>' + (e.entry_type !== 'REVERSAL' ? '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="fin-reverse-supplier" data-id="' + esc(e.supplier_ledger_id) + '">Đảo bút toán</button>' : '—') + '</td></tr>'
            ).join('') + '</tbody></table></div>'
          : '') +
        '<div id="mn-finance-ledger-result" class="mn-mt"></div>';
    } else {
      const rewards = fin.rewards || [];
      const programs = fin.loyaltyPrograms || [];
      const tiers = fin.tierRules || [];
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="finance-loyalty-lookup">' +
            '<h4 class="mn-span-2">Tra cứu điểm &amp; Lịch sử Loyalty khách hàng</h4>' +
            '<label class="mn-span-2">Chọn khách hàng<select name="customer_id" required>' + optHtml(custs, 'customerId', custLabel) + '</select></label>' +
            '<button class="mn-btn mn-outline" type="submit"' + (!custs.length ? ' disabled' : '') + '>Xem điểm &amp; Quà đã đổi</button>' +
          '</form>' +
          (isAdmin
            ? '<form class="mn-form-grid" data-form="finance-adjust-loyalty">' +
                '<h4 class="mn-span-2">Điều chỉnh điểm Loyalty khách hàng (Admin)</h4>' +
                '<label class="mn-span-2">Chọn khách hàng<select name="customer_id" required>' + optHtml(custs, 'customerId', custLabel) + '</select></label>' +
                '<label>Điểm thay đổi (+/-)<input name="points_change" type="number" step="1" required></label>' +
                '<label>Lý do điều chỉnh<input name="reason" required></label>' +
                '<button class="mn-btn mn-primary" type="submit"' + (!custs.length ? ' disabled' : '') + '>Cập nhật điểm</button>' +
              '</form>'
            : '<p class="mn-muted">Chỉ Admin có quyền điều chỉnh điểm thưởng.</p>') +
        '</div>' +
        '<div id="mn-finance-loyalty-result" class="mn-mt"></div>' +
        '<h4 class="mn-mt">Danh mục Quà tặng Loyalty (' + rewards.length + ')</h4>' +
        (rewards.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã</th><th>Tên quà · Loại</th><th>Điểm yêu cầu · Giá trị</th><th>Tồn quà</th><th>Hiệu lực</th><th>Trạng thái</th></tr></thead><tbody>' +
            rewards.map(rw => '<tr><td><strong>' + esc(rw.rewardCode) + '</strong></td><td>' + esc(rw.rewardName) + (rw.rewardType ? '<br><small>' + esc(rw.rewardType) + '</small>' : '') + '</td><td><strong>' + Number(rw.pointsRequired || 0) + ' điểm</strong><br><small>' + money(rw.rewardValue || 0) + '</small></td><td>' + (rw.stockQuantity !== '' && rw.stockQuantity != null ? Number(rw.stockQuantity) : 'Không giới hạn') + '</td><td><small>' + esc(shortDate(rw.validFrom)) + (rw.validTo ? ' → ' + esc(shortDate(rw.validTo)) : ' → Vô hạn') + '</small></td><td>' + statusBadge(rw.status) + '</td></tr>').join('') +
            '</tbody></table></div>'
          : '<p class="mn-muted">Chưa có quà tặng nào trong RewardCatalog.</p>') +
        (programs.length
          ? '<h4 class="mn-mt">Chương trình tích điểm (LoyaltyPrograms · ' + programs.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Mã · Tên CT</th><th>Đơn vị phát hành</th><th>Quy đổi</th><th>Điều kiện cộng điểm</th><th>Hiệu lực</th><th>Trạng thái</th></tr></thead><tbody>' +
            programs.map(lp => '<tr><td><strong>' + esc(lp.programCode) + '</strong> · ' + esc(lp.programName) + '</td><td>' + esc(lp.programIssuer) + '</td><td>' + (lp.baseAmountPerPoint !== '' ? money(lp.baseAmountPerPoint) + ' = 1đ' : '—') + (lp.basePointsPerUnit !== '' ? ' · ' + lp.basePointsPerUnit + 'đ/ĐV' : '') + '</td><td><small>' + esc(lp.qualifyingEvent) + (lp.requiresSuccessfulDelivery ? ' · Giao thành công' : '') + (lp.requiresFullPayment ? ' · TT đủ' : '') + '</small></td><td><small>' + esc(shortDate(lp.validFrom)) + (lp.validTo ? ' → ' + esc(shortDate(lp.validTo)) : '') + '</small></td><td>' + statusBadge(lp.programStatus) + '</td></tr>').join('') + '</tbody></table></div>'
          : '') +
        (tiers.length
          ? '<h4 class="mn-mt">Quy tắc Hạng Khách hàng (CustomerTierRules · ' + tiers.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Mã hạng</th><th>Tên hạng</th><th>Doanh số tối thiểu</th><th>Kỳ xét hạng</th><th>Trạng thái</th></tr></thead><tbody>' +
            tiers.map(tr => '<tr><td><span class="mn-badge-tier">' + esc(tr.tierCode) + '</span></td><td>' + esc(tr.tierName) + '</td><td><strong>' + money(tr.minPurchaseAmount) + '</strong></td><td>' + esc(tr.evaluationPeriod) + '</td><td>' + statusBadge(tr.status) + '</td></tr>').join('') + '</tbody></table></div>'
          : '');
      const redemptions = fin.redemptions || [];
      if (isAdmin) {
        bodyHtml += '<div class="mn-row-actions mn-mt">' +
          '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="fin-reward-modal">+ Thêm / Sửa Quà tặng</button>' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="fin-program-modal">+ Thêm / Sửa CT Loyalty</button>' +
        '</div>';
      }
      if (redemptions.length) {
        bodyHtml += '<h4 class="mn-mt">Yêu cầu đổi quà Khách hàng (RewardRedemptions · ' + redemptions.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Mã đổi · Ngày</th><th>Khách hàng · Quà</th><th>Điểm · Giá trị</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
          redemptions.map(rd =>
            '<tr><td><strong>' + esc(rd.redemptionCode) + '</strong><br><small>' + esc(shortDate(rd.redeemedAt)) + '</small></td>' +
            '<td>' + esc(rd.customerName) + '<br><small>' + esc(rd.rewardCode + ' · ' + rd.rewardName) + '</small></td>' +
            '<td><strong>' + Number(rd.pointsUsed) + '</strong> điểm<br><small>' + money(rd.rewardValue) + '</small></td>' +
            '<td>' + statusBadge(rd.redemptionStatus) + '</td>' +
            '<td><div class="mn-row-actions">' +
              (isAdmin && rd.redemptionStatus === 'PENDING' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="fin-review-redemption" data-id="' + esc(rd.redemptionId) + '" data-decision="APPROVED">Duyệt</button>' : '') +
              (isAdmin && ['PENDING', 'APPROVED'].includes(rd.redemptionStatus) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="fin-review-redemption" data-id="' + esc(rd.redemptionId) + '" data-decision="FULFILLED">Đã trao</button><button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="fin-review-redemption" data-id="' + esc(rd.redemptionId) + '" data-decision="REJECTED">Từ chối &amp; Hoàn điểm</button>' : '') +
            '</div></td></tr>'
          ).join('') + '</tbody></table></div>';
      }
    }

    p.innerHTML =
      kpiStrip([
        { label: 'Phiếu thu chờ duyệt', value: pendRct },
        { label: 'Tiền đã về chưa phân bổ', value: money(unallocAmt) },
        { label: 'Công nợ đơn chưa thu đủ', value: money(totalDebtOpen) },
        { label: 'Yêu cầu VAT chờ duyệt', value: pendVat }
      ]) +
      subnavPills('fin', sub, [
        { id: 'receipts', label: 'Phiếu thu & Phân bổ' },
        { id: 'vat', label: 'Hóa đơn VAT (' + pendVat + ')' },
        { id: 'ledgers', label: 'Sổ công nợ KH & NCC' },
        { id: 'loyalty', label: 'Điểm thưởng Loyalty' }
      ]) +
      bodyHtml;
  }

  async function mnLoadCustomerLedger(customerId) {
    const r = await mnBackend2StaffRequest('mnFinanceGetCustomerLedger', { customerId });
    const p = $('#mn-finance-ledger-result'), entries = r.entries || [];
    p.innerHTML =
      '<h4>Sổ công nợ khách hàng</h4>' +
      '<div class="mn-address"><h2 class="mn-kpi-num">' + money(r.balance) + '</h2><small>Số dư công nợ phải thu hiện tại</small></div>' +
      (entries.length
        ? '<div class="mn-table-wrap mn-mt-sm"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Tham chiếu</th><th>Số tiền</th><th>Ảnh hưởng</th><th>Diễn giải</th></tr></thead><tbody>' +
          entries.map(x => '<tr><td>' + esc(shortDate(x.entry_at)) + '</td><td>' + statusBadge(x.entry_type) + '</td><td>' + esc(x.reference_type) + ' · ' + esc(x.reference_id) + '</td><td>' + money(x.amount) + '</td><td>' + money(x.balance_effect) + '</td><td>' + esc(x.description) + '</td></tr>').join('') +
          '</tbody></table></div>'
        : '<p class="mn-empty">Chưa có bút toán công nợ.</p>');
  }

  // ==================== STAFF TAB 5B: DEBT HANDOVER & SALES TRACKING ====================

  function debtSlipStatusLabel(st) {
    const map = {
      PENDING_ACCEPT: 'Chờ Sale nhận',
      ACCEPTED: 'Sale đã nhận',
      IN_PROGRESS: 'Đang theo dõi',
      PROMISED: 'Khách hẹn trả',
      PARTIAL_COLLECTED: 'Thu một phần',
      COLLECTION_SUBMITTED: 'Chờ KT duyệt thu',
      DISPUTED: 'Báo chênh lệch',
      SETTLED: 'Đã tất toán',
      RETURNED: 'Đã thu hồi',
      CANCELLED: 'Đã hủy'
    };
    return map[String(st || '').toUpperCase()] || String(st || '—');
  }

  function debtEventLabel(tp) {
    const map = {
      BATCH_CREATED: 'Tạo đợt bàn giao',
      BATCH_ACCEPTED: 'Sale xác nhận nhận cả đợt',
      SLIP_ACCEPTED: 'Sale xác nhận nhận phiếu',
      FOLLOW_UP: 'Nhật ký theo dõi',
      PROMISE_SET: 'Khách hẹn ngày trả',
      COLLECTION_SUBMITTED: 'Sale báo thu tiền',
      COLLECTION_CONFIRMED: 'Kế toán xác nhận tiền về',
      COLLECTION_REJECTED: 'Kế toán từ chối khoản thu',
      DISPUTED: 'Báo chênh lệch / Khiếu nại',
      RECONCILED: 'Đối soát chốt số tiền',
      REASSIGNED: 'Chuyển giao Sale phụ trách',
      RETURNED: 'Thu hồi phiếu về Kế toán',
      ORDER_SYNCED: 'Đồng bộ từ phân bổ phiếu thu',
      CANCELLED: 'Hủy phiếu / đợt'
    };
    return map[String(tp || '').toUpperCase()] || String(tp || '—');
  }

  function buildZaloDebtReminderText(s) {
    const lines = [
      'Kính gửi Quý khách ' + (s.customerName || '') + ',',
      'NPP Lotus Glass (MN_PPTANSAIGON) xin phép nhắc nhẹ thông tin phiếu công nợ:',
      '- Mã phiếu: ' + (s.slipCode || '') + (s.orderCode && s.orderCode !== s.slipCode ? (' (Đơn ' + s.orderCode + ')') : ''),
      '- Ngày phiếu: ' + (s.slipDate || s.handoverDate || '—'),
      '- Số tiền còn phải thanh toán: ' + money(s.remainingAmount || 0)
    ];
    if (s.dueDate) lines.push('- Hạn thanh toán: ' + s.dueDate + (s.isOverdue ? (' (đã quá hạn ' + s.overdueDays + ' ngày)') : ''));
    lines.push('Quý khách vui lòng sắp xếp thanh toán hoặc phản hồi giúp em ngày dự kiến thanh toán ạ. Em cảm ơn Quý khách!');
    return lines.join('\n');
  }

  function buildDebtHandoverPrintHtml(batch, slips) {
    const list = (slips || []).filter(s => s.slipStatus !== 'CANCELLED');
    const totalAmt = list.reduce((sum, s) => sum + Number(s.actualAmount || s.assignedAmount || 0), 0);
    return (
      '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;padding:12px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f766e;padding-bottom:8px;margin-bottom:12px;">' +
          '<div><h2 style="margin:0;color:#0f766e;">LOTUS GLASS · MN_PPTANSAIGON</h2><div style="font-size:12px;color:#475569;">Biên bản bàn giao phiếu công nợ cho nhân viên Kinh doanh</div></div>' +
          '<div style="text-align:right;font-size:12px;"><strong>Mã đợt: ' + esc(batch.batchCode) + '</strong><br>Ngày bàn giao: ' + esc(batch.handoverDate || '—') + (batch.dueDate ? '<br>Hạn thu: ' + esc(batch.dueDate) : '') + '</div>' +
        '</div>' +
        '<h3 style="text-align:center;margin:8px 0 12px;">BIÊN BẢN BÀN GIAO DANH SÁCH PHIẾU CÔNG NỢ</h3>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;margin-bottom:12px;">' +
          '<div><strong>Bên bàn giao (NPP/KT):</strong> ' + esc(batch.handedOverByName || '—') + '</div>' +
          '<div><strong>Bên nhận bàn giao (Sale):</strong> ' + esc(batch.assignedSalesName || '—') + (batch.assignedSalesPhone ? ' · ' + esc(batch.assignedSalesPhone) : '') + '</div>' +
          '<div><strong>Tiêu đề đợt:</strong> ' + esc(batch.batchTitle || '—') + '</div>' +
          '<div><strong>Trạng thái đợt:</strong> ' + esc(batch.batchStatus || '—') + '</div>' +
        '</div>' +
        '<table style="width:100%;border-collapse:collapse;font-size:12px;">' +
          '<thead><tr style="background:#f1f5f9;">' +
            '<th style="border:1px solid #cbd5e1;padding:6px;">STT</th>' +
            '<th style="border:1px solid #cbd5e1;padding:6px;">Mã phiếu / Đơn</th>' +
            '<th style="border:1px solid #cbd5e1;padding:6px;">Ngày phiếu</th>' +
            '<th style="border:1px solid #cbd5e1;padding:6px;">Khách hàng &amp; SĐT</th>' +
            '<th style="border:1px solid #cbd5e1;padding:6px;text-align:right;">Số tiền bàn giao</th>' +
            '<th style="border:1px solid #cbd5e1;padding:6px;text-align:right;">Đã thu</th>' +
            '<th style="border:1px solid #cbd5e1;padding:6px;text-align:right;">Còn phải thu</th>' +
            '<th style="border:1px solid #cbd5e1;padding:6px;">Hạn thu · Ghi chú</th>' +
          '</tr></thead><tbody>' +
          list.map((s, idx) =>
            '<tr>' +
              '<td style="border:1px solid #cbd5e1;padding:6px;text-align:center;">' + (idx + 1) + '</td>' +
              '<td style="border:1px solid #cbd5e1;padding:6px;"><strong>' + esc(s.slipCode) + '</strong>' + (s.orderCode && s.orderCode !== s.slipCode ? '<br>' + esc(s.orderCode) : '') + '</td>' +
              '<td style="border:1px solid #cbd5e1;padding:6px;">' + esc(s.slipDate || '—') + '</td>' +
              '<td style="border:1px solid #cbd5e1;padding:6px;">' + esc(s.customerName) + (s.customerPhone ? '<br>' + esc(s.customerPhone) : '') + '</td>' +
              '<td style="border:1px solid #cbd5e1;padding:6px;text-align:right;"><strong>' + money(s.actualAmount) + '</strong></td>' +
              '<td style="border:1px solid #cbd5e1;padding:6px;text-align:right;">' + money(s.collectedAmount) + '</td>' +
              '<td style="border:1px solid #cbd5e1;padding:6px;text-align:right;"><strong>' + money(s.remainingAmount) + '</strong></td>' +
              '<td style="border:1px solid #cbd5e1;padding:6px;">' + esc(s.dueDate || '—') + (s.notes ? ' · ' + esc(s.notes) : '') + '</td>' +
            '</tr>'
          ).join('') +
          '</tbody><tfoot><tr style="background:#f8fafc;font-weight:bold;">' +
            '<td colspan="4" style="border:1px solid #cbd5e1;padding:7px;">TỔNG CỘNG (' + list.length + ' phiếu công nợ)</td>' +
            '<td style="border:1px solid #cbd5e1;padding:7px;text-align:right;">' + money(totalAmt) + '</td>' +
            '<td style="border:1px solid #cbd5e1;padding:7px;text-align:right;">' + money(list.reduce((s, x) => s + Number(x.collectedAmount || 0), 0)) + '</td>' +
            '<td style="border:1px solid #cbd5e1;padding:7px;text-align:right;">' + money(list.reduce((s, x) => s + Number(x.remainingAmount || 0), 0)) + '</td>' +
            '<td style="border:1px solid #cbd5e1;padding:7px;"></td>' +
          '</tr></tfoot></table>' +
        (batch.notes ? '<p style="font-size:12px;margin-top:8px;"><strong>Ghi chú đợt bàn giao:</strong> ' + esc(batch.notes) + '</p>' : '') +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:26px;text-align:center;font-size:13px;">' +
          '<div><strong>ĐẠI DIỆN BÊN GIAO (KẾ TOÁN / NPP)</strong><br><small>(Ký và ghi rõ họ tên)</small><div style="height:64px;"></div><div>' + esc(batch.handedOverByName || '') + '</div></div>' +
          '<div><strong>ĐẠI DIỆN BÊN NHẬN (NHÂN VIÊN SALE)</strong><br><small>(Đã kiểm đủ phiếu, ký xác nhận)</small><div style="height:64px;"></div><div>' + esc(batch.assignedSalesName || '') + '</div></div>' +
        '</div>' +
      '</div>'
    );
  }

  function filterDebtSlips(slips) {
    const f = state.debtSlipFilter || 'ALL';
    const bId = state.debtBatchFilter || '';
    const sId = state.debtSalesFilter || '';
    const q = String(state.debtQuery || '').trim();
    return (slips || []).filter(s => {
      if (bId && String(s.handoverBatchId) !== bId) return false;
      if (sId && String(s.assignedSalesUserId) !== sId) return false;
      if (f === 'PENDING_ACCEPT' && s.slipStatus !== 'PENDING_ACCEPT') return false;
      if (f === 'ACTIVE' && !['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus)) return false;
      if (f === 'OVERDUE' && !s.isOverdue) return false;
      if (f === 'DUE_TODAY' && !s.isDueToday) return false;
      if (f === 'NO_PROOF' && (Number(s.proofCount || 0) > 0 || s.proofUrl || ['SETTLED', 'CANCELLED', 'RETURNED'].includes(s.slipStatus))) return false;
      if (f === 'COLLECTION_SUBMITTED' && s.slipStatus !== 'COLLECTION_SUBMITTED') return false;
      if (f === 'DISPUTED' && s.slipStatus !== 'DISPUTED') return false;
      if (f === 'SETTLED' && s.slipStatus !== 'SETTLED') return false;
      if (f === 'RETURNED' && !['RETURNED', 'CANCELLED'].includes(s.slipStatus)) return false;
      if (q && !filterMatch([s.slipCode, s.batchCode, s.orderCode, s.customerName, s.customerPhone, s.assignedSalesName, s.lastContactNote, s.notes].join(' '), q)) return false;
      return true;
    });
  }

  function proofFallbackUrl(raw, width = 1200) {
    const did = extractDriveId(raw);
    const base = (typeof MN_BACKEND2_API !== 'undefined' && MN_BACKEND2_API.baseUrl) ? String(MN_BACKEND2_API.baseUrl).trim() : '';
    if (!did || !base) return '';
    try {
      const u = new URL(base);
      u.searchParams.set('action', 'media');
      u.searchParams.set('id', did);
      u.searchParams.set('w', String(Math.max(80, Math.min(2000, Math.floor(Number(width) || 1200)))));
      return u.toString();
    } catch (_) {
      return '';
    }
  }

  function proofDriveViewUrl(raw) {
    const did = extractDriveId(raw);
    return did ? ('https://drive.google.com/file/d/' + encodeURIComponent(did) + '/view') : '';
  }

  function renderProofThumbImg(rawUrl, width, cls, alt) {
    const safeRaw = safeImageUrl(rawUrl);
    if (!safeRaw) return '';
    const primary = fastImageUrl(safeRaw, width) || safeRaw;
    const fb = proofFallbackUrl(safeRaw, width);
    return '<img class="' + esc(cls || 'mn-proof-thumb') + '" src="' + esc(primary) + '"' +
      (fb && fb !== primary ? ' data-fallback-src="' + esc(fb) + '"' : '') +
      ' alt="' + esc(alt || 'Ảnh chứng từ công nợ') + '" loading="lazy">';
  }

  function renderDebtPhotoStrip(stripSel) {
    const box = $(stripSel || '#mn-debt-modal-photo-strip');
    if (!box) return;
    const photos = state.debtModalPhotos || [];
    if (!photos.length) {
      box.innerHTML = '<small class="mn-muted">Chưa có ảnh nào được chọn. Kéo thả, bấm chọn / chụp ảnh hoặc dán <b>Ctrl+V</b>.</small>';
      return;
    }
    box.innerHTML = photos.map((ph, idx) =>
      '<div class="mn-debt-photo-chip">' +
        renderProofThumbImg(ph.url, 220, 'mn-debt-photo-chip-img', ph.name || ('Ảnh ' + (idx + 1))) +
        '<button type="button" class="mn-debt-photo-rm" data-action="debt-remove-staged-photo" data-idx="' + idx + '" aria-label="Gỡ ảnh">✕</button>' +
        '<span class="mn-debt-photo-cap">' + (idx === 0 ? 'Ảnh chính' : ('#' + (idx + 1))) + '</span>' +
      '</div>'
    ).join('');
  }

  async function uploadDebtProofFiles(files, subKey, stripSel, statusSel) {
    const list = Array.from(files || []).filter(f => f && String(f.type || '').startsWith('image/'));
    if (!list.length) return;
    const stEl = $(statusSel || '#mn-debt-modal-upload-status');
    state.debtModalUploading = true;
    let done = 0;
    try {
      for (const f of list) {
        if (stEl) stEl.textContent = 'Đang nén & tải ảnh ' + (done + 1) + '/' + list.length + ' lên Google Drive…';
        const res = await uploadDriveMediaAsset(f, { scope: 'proofs', subKey: subKey || ('debt-' + localIsoDate()), maxPx: 1400 });
        const url = (res && res.cdnUrl) || '';
        const fid = (res && res.file && res.file.file_id) || '';
        if (url) {
          state.debtModalPhotos.push({ fileId: fid, url, name: f.name || ('proof-' + Date.now() + '.webp') });
          renderDebtPhotoStrip(stripSel);
        }
        done += 1;
      }
      if (stEl) stEl.textContent = '✓ Đã tải xong ' + done + ' ảnh lên Google Drive!';
      note('Đã tải ' + done + ' ảnh chứng từ lên Google Drive.');
    } catch (err) {
      if (stEl) stEl.textContent = '✕ Lỗi tải ảnh: ' + ((err && err.message) || 'Thử lại');
      note((err && err.message) || 'Lỗi tải ảnh chứng từ', true);
    } finally {
      state.debtModalUploading = false;
    }
  }

  function debtDropzoneHtml(subKey) {
    return (
      '<div class="mn-debt-dropzone" data-debt-paste-zone="1" data-subkey="' + esc(subKey) + '">' +
        '<div class="mn-debt-dropzone-head">' +
          '<strong>📷 Tải / Chụp ảnh phiếu công nợ &amp; chứng từ</strong>' +
          '<small class="mn-muted">Hỗ trợ nhiều ảnh · kéo thả · dán <b>Ctrl+V</b> · tự nén WebP lên Google Drive</small>' +
        '</div>' +
        '<div class="mn-row-actions">' +
          '<label class="mn-btn mn-primary mn-btn-sm" style="cursor:pointer;">🖼 Chọn nhiều ảnh<input type="file" accept="image/*" multiple class="mn-debt-multi-upload" data-subkey="' + esc(subKey) + '" hidden></label>' +
          '<label class="mn-btn mn-outline mn-btn-sm" style="cursor:pointer;">📸 Chụp từ Camera<input type="file" accept="image/*" capture="environment" class="mn-debt-multi-upload" data-subkey="' + esc(subKey) + '" hidden></label>' +
          '<span id="mn-debt-modal-upload-status" class="mn-muted" style="font-size:12px;"></span>' +
        '</div>' +
        '<div id="mn-debt-modal-photo-strip" class="mn-debt-photo-strip mn-mt-sm"></div>' +
      '</div>'
    );
  }

  function openDebtQuickEntryModal() {
    const ws = state.debtWorkspace || {};
    const isDispatch = !!ws.canDispatch;
    const isSelfClaim = !isDispatch && !!ws.canSelfClaim;
    const salesUsers = ws.salesUsers || [];
    const today = localIsoDate(new Date());
    const defaultDue = localIsoDate(new Date(Date.now() + 15 * 86400000));
    const myUserId = state.staff && state.staff.user ? String(state.staff.user.userId || '') : '';
    const defaultSalesId = (salesUsers.find(u => String(u.userId) === myUserId) || salesUsers[0] || {}).userId || '';

    const custMap = {};
    (ws.slips || []).forEach(s => {
      const nm = String(s.customerName || '').trim();
      if (nm && !custMap[nm.toLocaleLowerCase('vi')]) custMap[nm.toLocaleLowerCase('vi')] = { name: nm, phone: s.customerPhone || '' };
    });
    (state.crmCustomersCache || []).forEach(c => {
      const nm = String(c.customer_name || c.customerName || '').trim();
      if (nm && !custMap[nm.toLocaleLowerCase('vi')]) custMap[nm.toLocaleLowerCase('vi')] = { name: nm, phone: c.phone || '' };
    });
    const custList = Object.values(custMap).slice(0, 200);
    window.__mnDebtCustLookup = custMap;

    state.debtModalPhotos = [];
    openModal('📷 Nhập nhanh phiếu công nợ & Tải hình chứng từ',
      '<form class="mn-form-grid" data-form="debt-quick-create">' +
        '<input type="hidden" name="self_claim" value="' + (isSelfClaim ? '1' : '0') + '">' +
        '<datalist id="mn-debt-cust-datalist">' + custList.map(c => '<option value="' + esc(c.name) + '"></option>').join('') + '</datalist>' +
        '<label>Tên khách hàng <span class="mn-req-star">*</span><input id="mn-debt-quick-cust" name="customer_name" list="mn-debt-cust-datalist" required placeholder="Gõ tên khách / chọn từ gợi ý"></label>' +
        '<label>Số điện thoại<input id="mn-debt-quick-phone" name="customer_phone" type="tel" placeholder="VD: 0901234567"></label>' +
        '<label>Số tiền công nợ (VND) <span class="mn-req-star">*</span><input id="mn-debt-quick-amt" name="assigned_amount" type="number" min="1" step="1" required placeholder="VD: 2500000"><small id="mn-debt-quick-amt-fmt" class="mn-muted" style="color:#0f766e;font-weight:700;"></small></label>' +
        '<label>Mã phiếu giấy (bỏ trống tự sinh)<input name="slip_code" placeholder="VD: PN-261229-01"></label>' +
        '<label>Ngày phiếu<input name="slip_date" type="date" value="' + esc(today) + '" required></label>' +
        '<label>Hạn thanh toán<input id="mn-debt-quick-due" name="due_date" type="date" value="' + esc(defaultDue) + '">' +
          '<span class="mn-debt-quick-chips">' +
            '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-quick-due" data-days="7">+7 ngày</button>' +
            '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-quick-due" data-days="15">+15 ngày</button>' +
            '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-quick-due" data-days="30">+30 ngày</button>' +
          '</span>' +
        '</label>' +
        '<label>Người giao hàng / Thủ kho<input name="deliverer_name" placeholder="VD: Anh Hùng giao"></label>' +
        (isDispatch
          ? '<label>Nhân viên theo dõi<select name="assigned_sales_user_id" required>' +
              salesUsers.map(u => '<option value="' + esc(u.userId) + '"' + (String(u.userId) === String(defaultSalesId) ? ' selected' : '') + '>' + esc(u.fullName + (u.phone ? ' · ' + u.phone : '')) + '</option>').join('') +
            '</select></label>'
          : '<input type="hidden" name="assigned_sales_user_id" value="' + esc(myUserId) + '">') +
        '<div class="mn-span-2">' + debtDropzoneHtml('quick-' + today) + '</div>' +
        '<label class="mn-span-2">Ghi chú phiếu công nợ<textarea name="notes" rows="2" placeholder="VD: Phiếu giấy giao sáng nay, khách hẹn cuối tháng CK..."></textarea></label>' +
        (isDispatch ? '<label class="mn-span-2" style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="auto_accept" value="1" checked> Đưa vào danh sách theo dõi ngay (không chờ Sale bấm nhận)</label>' : '') +
        '<button class="mn-btn mn-primary mn-span-2" style="min-height:46px;font-size:15px;" type="submit">💾 Lưu phiếu công nợ &amp; Ảnh chứng từ</button>' +
      '</form>'
    );
    renderDebtPhotoStrip('#mn-debt-modal-photo-strip');
  }

  function openDebtProofGalleryModal(slipId, activeIdx = 0) {
    const ws = state.debtWorkspace || {};
    const slip = (ws.slips || []).find(s => String(s.handoverSlipId) === String(slipId));
    if (!slip) return;
    const gallery = Array.isArray(slip.proofGallery) && slip.proofGallery.length
      ? slip.proofGallery
      : (slip.proofUrl ? [{ url: slip.proofUrl, fileId: slip.proofFileId || '', eventType: 'SLIP_PROOF', eventAt: slip.updatedAt || '', eventByName: slip.assignedSalesName || '', note: 'Ảnh chứng từ' }] : []);
    const idx = Math.max(0, Math.min(Math.max(0, gallery.length - 1), Number(activeIdx) || 0));
    const cur = gallery[idx] || null;
    const driveView = cur ? proofDriveViewUrl(cur.url) : '';
    const canAttach = !!(ws.canTrack || ws.canManage || ws.canCollect);

    state.debtModalPhotos = [];
    const viewerHtml = cur
      ? '<div class="mn-debt-lightbox-stage">' +
          (gallery.length > 1 ? '<button type="button" class="mn-btn mn-outline mn-btn-sm mn-lb-nav" data-action="debt-proof-gallery" data-id="' + esc(slip.handoverSlipId) + '" data-idx="' + ((idx - 1 + gallery.length) % gallery.length) + '">◀</button>' : '') +
          '<div class="mn-debt-lightbox-frame">' + renderProofThumbImg(cur.url, 1400, 'mn-debt-lightbox-img', slip.slipCode) + '</div>' +
          (gallery.length > 1 ? '<button type="button" class="mn-btn mn-outline mn-btn-sm mn-lb-nav" data-action="debt-proof-gallery" data-id="' + esc(slip.handoverSlipId) + '" data-idx="' + ((idx + 1) % gallery.length) + '">▶</button>' : '') +
        '</div>' +
        '<div class="mn-actions-row mn-mt-sm" style="justify-content:space-between;">' +
          '<div style="font-size:12.5px;"><strong>' + esc(debtEventLabel(cur.eventType)) + '</strong> (' + (idx + 1) + '/' + gallery.length + ')<br>' +
            '<small class="mn-muted">' + esc(shortDate(cur.eventAt)) + ' · ' + esc(cur.eventByName || '') + (cur.note ? ' — ' + esc(cur.note) : '') + '</small></div>' +
          '<div class="mn-row-actions">' +
            '<a class="mn-btn mn-outline mn-btn-sm" href="' + esc(safeImageUrl(cur.url)) + '" target="_blank" rel="noopener noreferrer">↗ Mở ảnh gốc</a>' +
            (driveView ? '<a class="mn-btn mn-outline mn-btn-sm" href="' + esc(driveView) + '" target="_blank" rel="noopener noreferrer">📁 Google Drive</a>' : '') +
          '</div>' +
        '</div>' +
        (gallery.length > 1
          ? '<div class="mn-debt-lightbox-rail mn-mt-sm">' + gallery.map((g, gi) =>
              '<button type="button" class="mn-debt-rail-btn' + (gi === idx ? ' is-active' : '') + '" data-action="debt-proof-gallery" data-id="' + esc(slip.handoverSlipId) + '" data-idx="' + gi + '">' +
                renderProofThumbImg(g.url, 140, 'mn-debt-rail-img', 'Ảnh ' + (gi + 1)) +
              '</button>'
            ).join('') + '</div>'
          : '')
      : '<p class="mn-empty">Phiếu công nợ #' + esc(slip.slipCode) + ' chưa có ảnh chứng từ nào. Tải ảnh ngay bên dưới!</p>';

    const attachHtml = canAttach
      ? '<form class="mn-form-grid mn-mt" data-form="debt-attach-proofs" style="border-top:1px solid var(--mn-line);padding-top:12px;">' +
          '<input type="hidden" name="handover_slip_id" value="' + esc(slip.handoverSlipId) + '">' +
          '<div class="mn-span-2">' + debtDropzoneHtml('slip-' + slip.slipCode) + '</div>' +
          '<div class="mn-span-2 mn-debt-quick-chips">' +
            ['Ảnh phiếu nợ gốc', 'Bill chuyển khoản', 'Ảnh Zalo hẹn trả', 'Biên nhận đã ký'].map(txt =>
              '<button type="button" class="mn-debt-pill" data-action="debt-fill-note" data-target="mn-debt-attach-note" data-note="' + esc(txt) + '">' + esc(txt) + '</button>'
            ).join('') +
          '</div>' +
          '<label class="mn-span-2">Ghi chú ảnh chứng từ<input id="mn-debt-attach-note" name="note" placeholder="VD: Ảnh phiếu giấy bản gốc có chữ ký khách"></label>' +
          '<label class="mn-span-2" style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="set_as_primary_proof" value="1"' + (!gallery.length ? ' checked' : '') + '> Đặt ảnh đầu tiên làm ảnh đại diện phiếu</label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">💾 Lưu ảnh vào phiếu #' + esc(slip.slipCode) + '</button>' +
        '</form>'
      : '';

    openModal('🖼 Hồ sơ ảnh chứng từ · #' + slip.slipCode + ' (' + gallery.length + ' ảnh)',
      '<div class="mn-address mn-mb"><strong>' + esc(slip.customerName) + '</strong> · Còn thu: <strong style="color:#b91c1c;">' + money(slip.remainingAmount) + '</strong></div>' +
      viewerHtml + attachHtml
    );
    if (canAttach) renderDebtPhotoStrip('#mn-debt-modal-photo-strip');
    // Prefetch adjacent proof photos for instant lightbox navigation
    if (gallery.length > 1 && typeof Image !== 'undefined') {
      [(idx + 1) % gallery.length, (idx - 1 + gallery.length) % gallery.length].forEach(ni => {
        if (ni === idx) return;
        const rawUrl = safeImageUrl(gallery[ni] && gallery[ni].url);
        if (!rawUrl) return;
        const pre = new Image();
        pre.src = fastImageUrl(rawUrl, 1400) || rawUrl;
      });
    }
  }

  /* ==================== DEBT OCR HELPERS (PURE / TESTABLE) ==================== */
  function normalizeDebtCodeKey(code) {
    const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return '';
    const stripped = clean.replace(/^(?:DH|HD|PN)/, '').replace(/^0+/, '');
    return stripped || clean;
  }

  function matchSalesUserByHint(salesUsers, hint) {
    const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
    const h = norm(hint);
    if (!h) return '';
    const list = Array.isArray(salesUsers) ? salesUsers : [];
    const exact = list.find(u => norm(u.fullName) === h);
    if (exact) return String(exact.userId);
    const hit = list.find(u => {
      const fn = norm(u.fullName);
      return fn.split(/\s+/).includes(h) || fn.includes(h);
    });
    return hit ? String(hit.userId) : '';
  }

  function parseDebtOcrDate(raw) {
    const s = String(raw || '').trim().replace(/[Oo]/g, '0').replace(/[lI|]/g, '1');
    const iso = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (iso) {
      const y = Number(iso[1]), m = Number(iso[2]), d = Number(iso[3]);
      if (y >= 2020 && y <= 2035 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return iso[1] + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      }
    }
    const dmy = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmy) {
      const d = Number(dmy[1]), m = Number(dmy[2]), y = Number(dmy[3]);
      if (y >= 2020 && y <= 2035 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return dmy[3] + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      }
    }
    return '';
  }

  function parseDebtOcrAmount(raw) {
    const s = String(raw || '').trim().replace(/[Oo]/g, '0').replace(/[^\d.,\s]/g, '').trim();
    if (!s) return 0;
    const digitsOnly = s.replace(/[.,\s]/g, '');
    if (/^\d{4,11}$/.test(digitsOnly)) {
      if (/\.\d{2}$/.test(s) && !/,\d{3}/.test(s) && Number(digitsOnly) > 99999999) {
        return Math.round(Number(s.replace(/,/g, '')));
      }
      return Number(digitsOnly);
    }
    const n = Number(s.replace(/[^\d]/g, ''));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }

  function groupOcrWordsIntoLines(ocrWords) {
    const words = (Array.isArray(ocrWords) ? ocrWords : [])
      .filter(w => w && w.text && w.bbox && Number.isFinite(w.bbox.y0) && Number.isFinite(w.bbox.y1))
      .map(w => ({
        text: String(w.text).trim(),
        x0: Number(w.bbox.x0),
        x1: Number(w.bbox.x1),
        cy: (Number(w.bbox.y0) + Number(w.bbox.y1)) / 2,
        h: Math.max(8, Number(w.bbox.y1) - Number(w.bbox.y0))
      }))
      .filter(w => w.text.length > 0 && w.text !== '|' && w.text !== '│');
    if (!words.length) return [];
    const heights = words.map(w => w.h).sort((a, b) => a - b);
    const medH = heights[Math.floor(heights.length / 2)] || 16;
    const tolY = Math.max(6, medH * 0.55);
    words.sort((a, b) => (a.cy - b.cy) || (a.x0 - b.x0));

    const lines = [];
    words.forEach(w => {
      const last = lines[lines.length - 1];
      if (last && Math.abs(w.cy - last.cy) <= tolY) {
        last.words.push(w);
        last.cy = (last.cy * (last.words.length - 1) + w.cy) / last.words.length;
      } else {
        lines.push({ cy: w.cy, words: [w] });
      }
    });

    const gapThresh = Math.max(14, medH * 1.1);
    return lines.map(ln => {
      ln.words.sort((a, b) => a.x0 - b.x0);
      let out = '';
      ln.words.forEach((w, i) => {
        if (i > 0) {
          const gap = w.x0 - ln.words[i - 1].x1;
          out += gap >= gapThresh ? '\t' : ' ';
        }
        out += w.text;
      });
      return out.trim();
    }).filter(Boolean);
  }

  function parseDebtOcrRows(rawText, ocrWords) {
    const text = String(rawText || '').replace(/\r/g, '');
    const lines = (Array.isArray(ocrWords) && ocrWords.length)
      ? groupOcrWordsIntoLines(ocrWords)
      : text.split('\n').map(l => l.trim()).filter(Boolean);
    const flat = lines.join('\n');
    const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
    const flatFold = fold(flat);

    // Detector 1: KiotViet mobile order screenshot
    const isKiotViet = /\bDH0?\d{4,8}\b/i.test(flat) && (
      /khach can tra|tong tien hang|khach da tra|nguoi ban|chi nhanh|hoan thanh/.test(flatFold)
    );
    if (isKiotViet) {
      const codeM = flat.match(/\b(DH0?\d{4,8})\b/i);
      const orderCode = codeM ? codeM[1].toUpperCase() : '';
      const dateM = flat.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/);
      const slipDate = dateM ? parseDebtOcrDate(dateM[1]) : '';
      const phoneM = flat.match(/\b(0\d{8,10})\b/);
      const customerPhone = phoneM ? phoneM[1] : '';

      let customerName = '';
      for (let i = 0; i < lines.length; i++) {
        if (customerPhone && lines[i].includes(customerPhone) && i > 0) {
          const cand = lines[i - 1].replace(/[><›]/g, '').trim();
          if (cand && !/^\d{1,2}[\/.-]\d/.test(cand) && !/DH\d+/i.test(cand)) { customerName = cand; break; }
        }
      }

      const findAmountAfterLabel = re => {
        for (let i = 0; i < lines.length; i++) {
          const lf = fold(lines[i]);
          if (re.test(lf)) {
            const nums = lines[i].match(/\d{1,3}(?:[.,]\d{3})+|\b\d{5,9}\b/g);
            if (nums && nums.length) return parseDebtOcrAmount(nums[nums.length - 1]);
            if (i + 1 < lines.length) {
              const nextNums = lines[i + 1].match(/\d{1,3}(?:[.,]\d{3})+|\b\d{5,9}\b/g);
              if (nextNums && nextNums.length) return parseDebtOcrAmount(nextNums[0]);
            }
          }
        }
        return 0;
      };
      const assignedAmount = findAmountAfterLabel(/khach can tra/) || findAmountAfterLabel(/tong tien hang/) || 0;
      const paidAmount = findAmountAfterLabel(/khach da tra/) || 0;

      let paymentMethod = '';
      if (/chuyen khoan/.test(flatFold)) paymentMethod = 'Chuyển khoản';
      else if (/tien mat/.test(flatFold)) paymentMethod = 'Tiền mặt';

      let salesNameHint = '';
      for (let i = 0; i < lines.length; i++) {
        if (/nguoi ban/.test(fold(lines[i]))) {
          const rest = lines[i].replace(/.*ng[uư][oờ]i\s*b[aá]n\s*:?\s*/i, '').trim();
          if (rest && !/ng[uư][oờ]i\s*t[aạ]o/i.test(fold(rest))) { salesNameHint = rest; break; }
          if (i + 1 < lines.length) {
            const nxt = lines[i + 1].replace(/\s{2,}.*$/, '').split('\t')[0].trim();
            if (nxt && !/chi nhanh/i.test(fold(nxt))) { salesNameHint = nxt; break; }
          }
        }
      }

      const skuMatch = flat.match(/\b(VT[A-Z0-9./-]{3,})\b/i);
      const notesArr = [];
      if (skuMatch) notesArr.push('SKU: ' + skuMatch[1].toUpperCase());
      if (paidAmount > 0) notesArr.push('App ghi đã trả: ' + paidAmount.toLocaleString('vi-VN') + 'đ' + (paymentMethod ? ' (' + paymentMethod + ')' : ''));

      return {
        mode: 'KIOTVIET_ORDER',
        salesNameHint,
        handoverDate: '',
        rows: [{
          checked: true,
          slip_date: slipDate,
          customer_name: customerName,
          customer_phone: customerPhone,
          slip_code: orderCode,
          order_code: orderCode,
          assigned_amount: assignedAmount,
          paid_amount: paidAmount,
          payment_method: paymentMethod,
          due_date: '',
          deliverer_name: '',
          notes: notesArr.join(' · '),
          proof_file_id: '',
          proof_url: ''
        }]
      };
    }

    // Detector 2: Handover table (Excel / Zalo / paper list)
    const rows = [];
    let salesNameHint = '';
    let handoverDate = '';
    lines.forEach(rawLine => {
      const line = String(rawLine || '').replace(/[|│¦]+/g, '\t').replace(/\s+\t\s+/g, '\t').trim();
      if (!line) return;
      // Row pattern: leading date, customer name, 4-8 char slip code, VND amount, optional sales name, optional trailing date
      const m = line.match(/^(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2})[\t\s]+(.+?)[\t\s]+((?:DH|HD|PN)?0?\d{4,8})[\t\s]+(\d{1,3}(?:[.,]\d{3})+|\d{4,10})(?:[\t\s]+(.*))?$/i);
      if (!m) return;
      const slipDate = parseDebtOcrDate(m[1]);
      const customerName = m[2].replace(/\t+/g, ' ').replace(/\s{2,}/g, ' ').trim();
      const slipCode = m[3].trim().toUpperCase();
      const assignedAmount = parseDebtOcrAmount(m[4]);
      const tail = String(m[5] || '').trim();
      if (!customerName || assignedAmount <= 0) return;

      let rowSales = '';
      let rowHoDate = '';
      if (tail) {
        const dM = tail.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2})/);
        if (dM) rowHoDate = parseDebtOcrDate(dM[1]);
        rowSales = tail.replace(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2})/, '').replace(/\t+/g, ' ').trim();
      }
      if (rowSales && !salesNameHint) salesNameHint = rowSales;
      if (rowHoDate && !handoverDate) handoverDate = rowHoDate;

      rows.push({
        checked: true,
        slip_date: slipDate,
        customer_name: customerName,
        customer_phone: '',
        slip_code: slipCode,
        order_code: /^DH/i.test(slipCode) ? slipCode : '',
        assigned_amount: assignedAmount,
        due_date: '',
        deliverer_name: '',
        notes: '',
        proof_file_id: '',
        proof_url: ''
      });
    });

    return {
      mode: 'HANDOVER_TABLE',
      salesNameHint,
      handoverDate,
      rows
    };
  }

  function mergeScannedDebtRows(existingRows, incomingRows, proofObj, isBatchTable) {
    const out = (Array.isArray(existingRows) ? existingRows : []).map(r => Object.assign({}, r));
    const idxByKey = {};
    out.forEach((r, i) => {
      const k = normalizeDebtCodeKey(r.slip_code || r.order_code);
      if (k) idxByKey[k] = i;
    });
    let mergedCount = 0;
    let addedCount = 0;
    const attachProof = !!(proofObj && proofObj.url && !isBatchTable);

    (Array.isArray(incomingRows) ? incomingRows : []).forEach(inc => {
      const k = normalizeDebtCodeKey(inc.slip_code || inc.order_code);
      if (k && idxByKey[k] !== undefined) {
        const tgt = out[idxByKey[k]];
        if (!tgt.customer_phone && inc.customer_phone) tgt.customer_phone = inc.customer_phone;
        if (!tgt.customer_name && inc.customer_name) tgt.customer_name = inc.customer_name;
        if (!tgt.slip_date && inc.slip_date) tgt.slip_date = inc.slip_date;
        if (!tgt.order_code && inc.order_code) tgt.order_code = inc.order_code;
        if ((!tgt.assigned_amount || tgt.assigned_amount <= 0) && inc.assigned_amount > 0) tgt.assigned_amount = inc.assigned_amount;
        if (inc.notes && !String(tgt.notes || '').includes(inc.notes)) {
          tgt.notes = [tgt.notes, inc.notes].filter(Boolean).join(' · ');
        }
        if (attachProof) {
          tgt.proof_file_id = proofObj.fileId || tgt.proof_file_id || '';
          tgt.proof_url = proofObj.url || tgt.proof_url || '';
        }
        mergedCount += 1;
      } else {
        const copy = Object.assign({
          checked: true,
          slip_date: '',
          customer_name: '',
          customer_phone: '',
          slip_code: '',
          order_code: '',
          assigned_amount: 0,
          due_date: '',
          deliverer_name: '',
          notes: '',
          proof_file_id: '',
          proof_url: ''
        }, inc);
        if (attachProof) {
          copy.proof_file_id = proofObj.fileId || '';
          copy.proof_url = proofObj.url || '';
        }
        out.push(copy);
        if (k) idxByKey[k] = out.length - 1;
        addedCount += 1;
      }
    });
    return { rows: out, mergedCount, addedCount };
  }
  /* ==================== END DEBT OCR HELPERS ==================== */

  let __mnTesseractPromise = null;
  let __mnTesseractWorker = null;

  function ensureTesseractLoaded() {
    if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
      return Promise.resolve(window.Tesseract);
    }
    if (__mnTesseractPromise) return __mnTesseractPromise;
    __mnTesseractPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.async = true;
      s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('Không khởi tạo được Tesseract.js')));
      s.onerror = () => { __mnTesseractPromise = null; reject(new Error('Không tải được thư viện OCR Tesseract.js từ CDN')); };
      document.head.appendChild(s);
    });
    return __mnTesseractPromise;
  }

  async function preprocessImageForOcr(file) {
    const rawDataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
      fr.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Tệp không phải ảnh hợp lệ.'));
      el.src = rawDataUrl;
    });
    const iw = img.naturalWidth || img.width || 1000;
    const ih = img.naturalHeight || img.height || 800;

    // 1. Compressed JPEG for Gemini Vision (safely < 340KB raw / 450KB b64)
    const apiScale = Math.min(1, 1600 / Math.max(iw, ih, 1));
    const ac = document.createElement('canvas');
    ac.width = Math.max(1, Math.round(iw * apiScale));
    ac.height = Math.max(1, Math.round(ih * apiScale));
    const actx = ac.getContext('2d');
    actx.fillStyle = '#ffffff';
    actx.fillRect(0, 0, ac.width, ac.height);
    actx.drawImage(img, 0, 0, ac.width, ac.height);
    let apiDataUrl = ac.toDataURL('image/jpeg', 0.82);
    if (apiDataUrl.length > 420000) apiDataUrl = ac.toDataURL('image/jpeg', 0.65);

    // 2. Upscaled grayscale + contrast-stretched canvas for Tesseract BBox OCR
    const ocrScale = Math.min(2.5, 2400 / Math.max(iw, ih, 1));
    const oc = document.createElement('canvas');
    oc.width = Math.max(1, Math.round(iw * Math.max(1, ocrScale)));
    oc.height = Math.max(1, Math.round(ih * Math.max(1, ocrScale)));
    const octx = oc.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, oc.width, oc.height);
    octx.drawImage(img, 0, 0, oc.width, oc.height);
    try {
      const id = octx.getImageData(0, 0, oc.width, oc.height);
      const d = id.data;
      const factor = 1.45;
      for (let i = 0; i < d.length; i += 4) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const v = Math.max(0, Math.min(255, (gray - 128) * factor + 132));
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      octx.putImageData(id, 0, 0);
    } catch (_) {}

    return {
      apiBase64: apiDataUrl.replace(/^data:[^;]+;base64,/, ''),
      apiMime: 'image/jpeg',
      ocrDataUrl: oc.toDataURL('image/png')
    };
  }

  async function runClientDebtOcr(ocrDataUrl, onStatus) {
    if (onStatus) onStatus('Đang nạp bộ quét OCR tiếng Việt trên trình duyệt (lần đầu ~3–5s)…');
    const Tess = await ensureTesseractLoaded();
    if (!__mnTesseractWorker) {
      __mnTesseractWorker = await Tess.createWorker('vie+eng', 1, {
        logger: m => {
          if (onStatus && m && m.status === 'recognizing text') {
            onStatus('Đang quét chữ tiếng Việt… ' + Math.round((m.progress || 0) * 100) + '%');
          }
        }
      });
    }
    const res = await __mnTesseractWorker.recognize(ocrDataUrl);
    const data = (res && res.data) || {};
    return parseDebtOcrRows(data.text || '', data.words || []);
  }

  function updateDebtScanFooter() {
    const rows = state.debtScanRows || [];
    const picked = rows.filter(r => r.checked !== false && Number(r.assigned_amount || 0) > 0);
    const tot = picked.reduce((s, r) => s + Number(r.assigned_amount || 0), 0);
    const fEl = $('#mn-debt-scan-summary');
    if (fEl) fEl.innerHTML = 'Đã chọn: <strong>' + picked.length + '/' + rows.length + '</strong> phiếu · Tổng <strong>' + money(tot) + '</strong>';
    const bEl = $('#mn-debt-scan-commit-btn');
    if (bEl) bEl.textContent = '💾 Lưu đợt bàn giao (' + picked.length + ' phiếu)';
  }

  function renderDebtScanTableHtml() {
    const rows = state.debtScanRows || [];
    if (!rows.length) {
      return '<p class="mn-empty">Chưa có dòng dữ liệu nào. Kéo thả / chọn ảnh danh sách hoặc dán <b>Ctrl+V</b> ở khung trên để tự động quét!</p>';
    }
    return (
      '<div class="mn-debt-ocr-wrap"><table id="mn-debt-ocr-table" class="mn-debt-ocr-table"><thead><tr>' +
        '<th style="width:28px;">✓</th>' +
        '<th>Ngày phiếu</th>' +
        '<th>Khách hàng *</th>' +
        '<th>SĐT</th>' +
        '<th>Mã phiếu / Đơn</th>' +
        '<th style="text-align:right;">Số tiền VND *</th>' +
        '<th>Ghi chú / SKU</th>' +
        '<th style="width:52px;">Ảnh</th>' +
        '<th style="width:32px;"></th>' +
      '</tr></thead><tbody>' +
      rows.map((r, idx) =>
        '<tr class="' + (r.proof_url ? 'is-merged' : '') + '">' +
          '<td><input type="checkbox" class="mn-debt-ocr-chk" data-idx="' + idx + '"' + (r.checked !== false ? ' checked' : '') + '></td>' +
          '<td><input type="date" class="mn-debt-ocr-input" data-idx="' + idx + '" data-field="slip_date" value="' + esc(r.slip_date || '') + '"></td>' +
          '<td><input type="text" class="mn-debt-ocr-input" data-idx="' + idx + '" data-field="customer_name" value="' + esc(r.customer_name || '') + '" placeholder="Tên khách"></td>' +
          '<td><input type="tel" class="mn-debt-ocr-input" data-idx="' + idx + '" data-field="customer_phone" value="' + esc(r.customer_phone || '') + '" placeholder="09xx..."></td>' +
          '<td><input type="text" class="mn-debt-ocr-input" data-idx="' + idx + '" data-field="slip_code" value="' + esc(r.slip_code || '') + '" placeholder="Tự sinh"></td>' +
          '<td><input type="number" min="0" step="1" class="mn-debt-ocr-input mn-debt-ocr-num" data-idx="' + idx + '" data-field="assigned_amount" value="' + Number(r.assigned_amount || 0) + '"></td>' +
          '<td><input type="text" class="mn-debt-ocr-input" data-idx="' + idx + '" data-field="notes" value="' + esc(r.notes || '') + '" placeholder="Ghi chú..."></td>' +
          '<td style="text-align:center;">' + (r.proof_url ? '<a href="' + esc(safeImageUrl(r.proof_url)) + '" target="_blank" rel="noopener noreferrer" title="Xem ảnh đơn đã gộp">🖼</a>' : '<span class="mn-muted">—</span>') + '</td>' +
          '<td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-scan-rm-row" data-idx="' + idx + '" title="Xóa dòng">✕</button></td>' +
        '</tr>'
      ).join('') +
      '</tbody></table></div>'
    );
  }

  function renderDebtScanModalBody() {
    const ws = state.debtWorkspace || {};
    const salesUsers = ws.salesUsers || [];
    const isDispatch = !!ws.canDispatch;
    const meta = state.debtScanMeta || {};
    const today = localIsoDate(new Date());
    const hoDate = meta.handoverDate || today;
    const dueDate = meta.dueDate || localIsoDate(new Date(Date.now() + 15 * 86400000));
    const myUserId = state.staff && state.staff.user ? String(state.staff.user.userId || '') : '';
    const selSales = meta.salesUserId || (salesUsers.find(u => String(u.userId) === myUserId) || salesUsers[0] || {}).userId || '';
    const proofs = meta.batchProofs || [];
    const rows = state.debtScanRows || [];
    const picked = rows.filter(r => r.checked !== false && Number(r.assigned_amount || 0) > 0);
    const totalAmt = picked.reduce((s, r) => s + Number(r.assigned_amount || 0), 0);

    return (
      '<div class="mn-debt-dropzone" data-debt-scan-zone="1">' +
        '<div class="mn-debt-dropzone-head">' +
          '<strong>🤖 Kéo thả / Chọn / Chụp ảnh danh sách bàn giao hoặc đơn KiotViet</strong>' +
          '<small class="mn-muted">Tự động nhận diện bảng Excel Zalo &amp; màn hình đơn KiotViet (DH0xxxxx), tự gộp SĐT/ảnh theo mã đơn · hỗ trợ dán <b>Ctrl+V</b></small>' +
        '</div>' +
        '<div class="mn-row-actions">' +
          '<label class="mn-btn mn-primary mn-btn-sm" style="cursor:pointer;">🖼 Chọn nhiều ảnh để quét<input type="file" accept="image/*" multiple class="mn-debt-scan-upload" hidden></label>' +
          '<label class="mn-btn mn-outline mn-btn-sm" style="cursor:pointer;">📸 Chụp từ Camera<input type="file" accept="image/*" capture="environment" class="mn-debt-scan-upload" hidden></label>' +
          '<span id="mn-debt-scan-status" class="mn-muted" style="font-size:12.5px;">' + (meta.engine ? ('Nguồn quét: ' + esc(meta.engine)) : 'Sẵn sàng quét ảnh…') + '</span>' +
        '</div>' +
        (proofs.length
          ? '<div class="mn-debt-photo-strip mn-mt-sm">' + proofs.map((ph, i) =>
              '<a class="mn-debt-photo-chip" href="' + esc(safeImageUrl(ph.url)) + '" target="_blank" rel="noopener noreferrer" title="' + esc(ph.name || ('Ảnh ' + (i + 1))) + '">' +
                renderProofThumbImg(ph.url, 180, 'mn-debt-photo-chip-img', ph.name || 'Ảnh quét') +
                '<span class="mn-debt-photo-cap">' + esc(ph.kind === 'KIOTVIET_ORDER' ? 'Đơn KV' : 'Bảng') + '</span>' +
              '</a>'
            ).join('') + '</div>'
          : '') +
      '</div>' +
      '<div class="mn-form-grid mn-mt-sm">' +
        (isDispatch
          ? '<label>Sale nhận bàn giao' + (meta.salesNameHint ? ' <small style="color:#0f766e;">(quét được: "' + esc(meta.salesNameHint) + '")</small>' : '') +
              '<select id="mn-debt-scan-sales">' +
                salesUsers.map(u => '<option value="' + esc(u.userId) + '"' + (String(u.userId) === String(selSales) ? ' selected' : '') + '>' + esc(u.fullName + (u.phone ? ' · ' + u.phone : '')) + '</option>').join('') +
              '</select></label>'
          : '<input type="hidden" id="mn-debt-scan-sales" value="' + esc(myUserId) + '">') +
        '<label>Ngày bàn giao<input id="mn-debt-scan-hodate" type="date" value="' + esc(hoDate) + '"></label>' +
        '<label>Hạn thu mặc định<input id="mn-debt-scan-duedate" type="date" value="' + esc(dueDate) + '">' +
          '<span class="mn-debt-quick-chips">' +
            '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-scan-duedate" data-days="7">+7n</button>' +
            '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-scan-duedate" data-days="15">+15n</button>' +
            '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-scan-duedate" data-days="30">+30n</button>' +
          '</span>' +
        '</label>' +
        (isDispatch
          ? '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;align-self:end;padding-bottom:6px;"><input type="checkbox" id="mn-debt-scan-autoaccept"' + (meta.autoAccept !== false ? ' checked' : '') + '> Đưa vào theo dõi ngay</label>'
          : '') +
      '</div>' +
      '<div class="mn-panel-title mn-mt-sm">' +
        '<div><strong>Bảng rà soát &amp; chỉnh sửa trước khi lưu</strong><br><small class="mn-muted">Kiểm tra lại tên khách, mã phiếu và số tiền trước khi bấm Lưu.</small></div>' +
        '<div class="mn-row-actions">' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-scan-add-row">+ Thêm dòng</button>' +
          (rows.length ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-scan-clear">Xóa hết</button>' : '') +
        '</div>' +
      '</div>' +
      '<div id="mn-debt-scan-table-box">' + renderDebtScanTableHtml() + '</div>' +
      '<div class="mn-debt-ocr-foot mn-mt-sm">' +
        '<span id="mn-debt-scan-summary">Đã chọn: <strong>' + picked.length + '/' + rows.length + '</strong> phiếu · Tổng <strong>' + money(totalAmt) + '</strong></span>' +
        '<button type="button" id="mn-debt-scan-commit-btn" class="mn-btn mn-primary" style="min-height:44px;" data-action="debt-scan-commit">💾 Lưu đợt bàn giao (' + picked.length + ' phiếu)</button>' +
      '</div>'
    );
  }

  function openDebtScanModal(resetState) {
    if (resetState) {
      state.debtScanRows = [];
      state.debtScanMeta = {
        handoverDate: localIsoDate(new Date()),
        dueDate: localIsoDate(new Date(Date.now() + 15 * 86400000)),
        salesUserId: '',
        salesNameHint: '',
        autoAccept: true,
        engine: '',
        batchProofs: []
      };
    }
    openModal('🤖 Quét ảnh danh sách bàn giao & đơn KiotViet', renderDebtScanModalBody());
  }

  async function scanDebtImageFiles(files) {
    const list = Array.from(files || []).filter(f => f && String(f.type || '').startsWith('image/'));
    if (!list.length || state.debtScanBusy) return;
    state.debtScanBusy = true;
    const setStatus = txt => {
      const el = $('#mn-debt-scan-status');
      if (el) el.textContent = txt;
    };
    const ws = state.debtWorkspace || {};
    const salesUsers = ws.salesUsers || [];
    const today = localIsoDate(new Date());
    let totalAdded = 0, totalMerged = 0;

    try {
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        setStatus('(' + (i + 1) + '/' + list.length + ') Đang phân tích ảnh…');
        const prep = await preprocessImageForOcr(f);

        // 1. Scan first (no parallel lock contention with Drive upload)
        const scanRes = await mnBackend2StaffRequest('mnDebtHandoverScanImage', {
          input: { base64_data: prep.apiBase64, mime_type: prep.apiMime }
        }).catch(() => ({ success: true, engine: 'CLIENT_OCR_REQUIRED', fallbackToClientOcr: true }));

        let parsed = null;
        if (scanRes && scanRes.engine === 'GEMINI_VISION' && !scanRes.fallbackToClientOcr) {
          parsed = {
            mode: scanRes.mode || 'HANDOVER_TABLE',
            salesNameHint: scanRes.salesNameHint || '',
            matchedSalesUserId: scanRes.matchedSalesUserId || '',
            handoverDate: scanRes.handoverDate || '',
            rows: Array.isArray(scanRes.rows) ? scanRes.rows : []
          };
          state.debtScanMeta.engine = '✨ Gemini Vision AI (' + (scanRes.model || 'flash') + ')';
        } else {
          parsed = await runClientDebtOcr(prep.ocrDataUrl, setStatus);
          state.debtScanMeta.engine = '⚡ OCR tiếng Việt trên trình duyệt (Tesseract.js)';
        }

        // 2. Upload proof image after scan; never abort OCR results if Drive times out
        setStatus('(' + (i + 1) + '/' + list.length + ') Đang lưu ảnh gốc lên Google Drive…');
        let uploadFailed = false;
        const uploadRes = await uploadDriveMediaAsset(f, { scope: 'proofs', subKey: 'scan-' + today, maxPx: 1200 })
          .catch(() => { uploadFailed = true; return null; });

        const proofObj = {
          fileId: (uploadRes && uploadRes.file && uploadRes.file.file_id) || '',
          url: (uploadRes && uploadRes.cdnUrl) || '',
          name: f.name || ('scan-' + (i + 1) + '.jpg'),
          kind: parsed.mode
        };
        if (proofObj.url) {
          state.debtScanMeta.batchProofs.push(proofObj);
        } else if (uploadFailed) {
          note('Đã quét xong ảnh nhưng lưu Google Drive tạm quá thời gian chờ — vẫn giữ dữ liệu để bạn rà soát & lưu.', true);
        }

        const isBatchTable = parsed.mode === 'HANDOVER_TABLE' && parsed.rows.length > 1;

        if (parsed.salesNameHint && !state.debtScanMeta.salesNameHint) {
          state.debtScanMeta.salesNameHint = parsed.salesNameHint;
          state.debtScanMeta.salesUserId = parsed.matchedSalesUserId || matchSalesUserByHint(salesUsers, parsed.salesNameHint) || state.debtScanMeta.salesUserId;
        }
        if (parsed.handoverDate) {
          state.debtScanMeta.handoverDate = parsed.handoverDate;
        }

        const merged = mergeScannedDebtRows(state.debtScanRows, parsed.rows, proofObj, isBatchTable);
        state.debtScanRows = merged.rows;
        totalAdded += merged.addedCount;
        totalMerged += merged.mergedCount;
      }

      const body = $('#mn-modal-body');
      if (body && body.querySelector('[data-debt-scan-zone="1"]')) {
        body.innerHTML = renderDebtScanModalBody();
      }
      const msg = 'Quét xong ' + list.length + ' ảnh: thêm ' + totalAdded + ' phiếu' + (totalMerged ? (', tự gộp ' + totalMerged + ' phiếu trùng mã') : '') + '!';
      setStatus(msg);
      note(msg);
    } catch (err) {
      setStatus('✕ Lỗi quét ảnh: ' + ((err && err.message) || 'Thử lại'));
      note((err && err.message) || 'Lỗi quét ảnh công nợ', true);
    } finally {
      state.debtScanBusy = false;
    }
  }

  function renderDebtAgeBadge(s) {
    if (['SETTLED', 'RETURNED', 'CANCELLED'].includes(s.slipStatus)) return '';
    if (s.isOverdue) return '<span class="mn-debt-age-badge mn-debt-age-overdue">Quá hạn ' + s.overdueDays + ' ngày</span>';
    if (s.isDueToday) return '<span class="mn-debt-age-badge mn-debt-age-today">Đến hẹn hôm nay</span>';
    if (s.agingDays > 0) return '<span class="mn-debt-age-badge mn-debt-age-normal">Tuổi nợ ' + s.agingDays + ' ngày</span>';
    return '<span class="mn-debt-age-badge mn-debt-age-normal">Mới giao</span>';
  }

  function debtEffectiveViewMode() {
    if (state.debtViewMode === 'cards' || state.debtViewMode === 'table') return state.debtViewMode;
    try {
      if (typeof window !== 'undefined' && window.innerWidth && window.innerWidth < 768) return 'cards';
    } catch (_) {}
    return 'table';
  }

  function debtSearchTextOf(s) {
    if (!s) return '';
    if (s._searchNorm !== undefined) return s._searchNorm;
    return [s.slipCode, s.batchCode, s.orderCode, s.customerName, s.customerPhone, s.assignedSalesName, s.delivererName, s.shipmentCode, s.lastContactNote, s.notes].join(' ');
  }

  function renderDebtSlipsListMarkup(filtered, ws, isMgr, pendingIdsSet, selSlipSet, viewMode) {
    const cap = Math.max(40, Number(state.debtSlipRenderCap) || 80);
    const slice = filtered.slice(0, cap);
    const canOpenOrder = staffHasRole('ADMIN') || staffHasRole('SALES') || staffHasRole('WAREHOUSE_DISPATCH');
    const orderLinkHtml = s => {
      if (!s.salesOrderId) return '';
      const label = 'Đơn ' + esc(s.orderCode || s.salesOrderId.slice(0, 8)) + (s.orderDeliveryStatus ? ' · ' + esc(s.orderDeliveryStatus) : '');
      return canOpenOrder
        ? '<br><button type="button" class="mn-link" data-action="staff-order-detail" data-id="' + esc(s.salesOrderId) + '">' + label + '</button>'
        : '<br><small class="mn-muted">' + label + '</small>';
    };
    if (!filtered.length) return '<p class="mn-empty">Chưa có phiếu công nợ bàn giao nào khớp bộ lọc hiện tại.</p>';
    const body = viewMode === 'cards'
      ? '<div class="mn-debt-cards">' + slice.map(s => {
          const pct = s.actualAmount > 0 ? Math.min(100, Math.round((s.collectedAmount / s.actualAmount) * 100)) : 0;
          const cardCls = 'mn-debt-card' + (s.isOverdue ? ' is-overdue' : (s.slipStatus === 'PENDING_ACCEPT' ? ' is-pending-accept' : ''));
          const canPick = ws.canAccept && s.slipStatus === 'PENDING_ACCEPT';
          return '<article class="' + cardCls + '" data-debt-slip-item="1" data-slip-id="' + esc(s.handoverSlipId) + '">' +
            '<div class="mn-debt-card-head">' +
              '<div>' +
                (canPick ? '<label style="display:inline-flex;align-items:center;gap:5px;margin-right:6px;cursor:pointer;"><input type="checkbox" class="mn-debt-slip-chk" value="' + esc(s.handoverSlipId) + '"' + (selSlipSet.has(String(s.handoverSlipId)) ? ' checked' : '') + '></label>' : '') +
                '<strong>#' + esc(s.slipCode) + '</strong> ' + renderDebtAgeBadge(s) +
                (s.batchSourceType === 'SALES_SELF_CLAIM' ? ' <span class="mn-debt-source-tag">📥 Tự nhận từ kho</span>' : '') +
                '<div class="mn-muted" style="font-size:12px;">Đợt ' + esc(s.batchCode) + (s.slipDate ? ' · ' + esc(s.slipDate) : '') + (isMgr ? ' · Sale: ' + esc(s.assignedSalesName || '—') : '') + '</div>' +
                orderLinkHtml(s) +
              '</div>' +
              '<div>' + statusBadge(s.slipStatus) + '</div>' +
            '</div>' +
            '<div>' +
              '<strong style="font-size:15px;">' + esc(s.customerName) + '</strong>' +
              (s.customerPhone ? ' · <a class="mn-link" href="tel:' + esc(s.customerPhone.replace(/\s+/g, '')) + '">📞 ' + esc(s.customerPhone) + '</a>' : '') +
              (s.delivererName ? '<div class="mn-muted" style="font-size:12px;">🚚 Giao: ' + esc(s.delivererName) + (s.deliveryDate ? ' (' + esc(s.deliveryDate) + ')' : '') + (s.shipmentCode ? ' · ' + esc(s.shipmentCode) : '') + '</div>' : '') +
            '</div>' +
            '<div class="mn-debt-card-money">' +
              '<div><small class="mn-muted">Bàn giao</small><br><strong>' + money(s.actualAmount) + '</strong></div>' +
              '<div><small class="mn-muted">Đã thu</small><br><strong style="color:#047857;">' + money(s.collectedAmount) + '</strong></div>' +
              '<div><small class="mn-muted">Còn thu</small><br><strong style="color:' + (s.remainingAmount > 0 ? '#b91c1c' : '#047857') + ';">' + money(s.remainingAmount) + '</strong></div>' +
            '</div>' +
            '<div class="mn-debt-progress" title="Tiến độ thu hồi ' + pct + '%"><span style="width:' + pct + '%;"></span></div>' +
            '<div style="font-size:12.5px;">' +
              (s.dueDate ? '<span>Hạn thu: <strong>' + esc(s.dueDate) + '</strong></span>' : '') +
              (s.promisedPaymentDate ? ' · <span style="color:#0f766e;">🤝 Hẹn trả: <strong>' + esc(s.promisedPaymentDate) + '</strong></span>' : '') +
              (s.nextFollowUpAt ? ' · <span>⏰ Nhắc: <strong>' + esc(s.nextFollowUpAt) + '</strong></span>' : '') +
              (s.pendingCollectionAmount > 0 ? '<div style="color:#b45309;">⏳ Chờ KT duyệt: <strong>' + money(s.pendingCollectionAmount) + '</strong> (' + esc(s.pendingPaymentMethod || '') + ')</div>' : '') +
              (s.lastContactNote ? '<div class="mn-muted">' + esc(s.lastContactNote) + ' (' + s.followUpCount + ' lần)</div>' : '') +
              (s.discrepancyReason ? '<div style="color:#b91c1c;">⚠️ ' + esc(s.discrepancyReason) + '</div>' : '') +
            '</div>' +
            '<div class="mn-debt-card-actions">' +
              (s.customerPhone ? '<a class="mn-btn mn-outline mn-btn-sm" href="tel:' + esc(s.customerPhone.replace(/\s+/g, '')) + '">' + mnIcon('phone', 14) + 'Gọi</a>' : '') +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-copy-zalo" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('message', 14) + 'Zalo</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-proof-gallery" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon(Number(s.proofCount || 0) > 0 ? 'image' : 'camera', 14) + (Number(s.proofCount || 0) > 0 ? ('Ảnh (' + Number(s.proofCount) + ')') : '+ Ảnh') + '</button>' +
              renderDebtSlipActionsHtml(s, ws, isMgr) +
            '</div>' +
          '</article>';
        }).join('') + '</div>'
      : '<div class="mn-table-wrap" tabindex="0" role="region" aria-label="Danh sách phiếu công nợ bàn giao"><table class="mn-debt-table"><thead><tr>' +
          (ws.canAccept && pendingIdsSet.size > 0 ? '<th scope="col" style="width:30px;"><span class="visually-hidden">Chọn</span></th>' : '') +
          '<th scope="col">Phiếu · Đợt · Đơn</th>' +
          '<th scope="col">Khách hàng &amp; Liên hệ</th>' +
          '<th scope="col" style="text-align:right;">Công nợ (VND)</th>' +
          '<th scope="col">Hạn thu &amp; Theo dõi</th>' +
          '<th scope="col">Trạng thái</th>' +
          '<th scope="col">Thao tác</th>' +
        '</tr></thead><tbody>' +
        slice.map(s => {
          const pct = s.actualAmount > 0 ? Math.min(100, Math.round((s.collectedAmount / s.actualAmount) * 100)) : 0;
          const canPick = ws.canAccept && s.slipStatus === 'PENDING_ACCEPT';
          const rowCls = s.isOverdue ? ' class="is-overdue"' : (s.slipStatus === 'PENDING_ACCEPT' ? ' class="is-pending-accept"' : '');
          return '<tr' + rowCls + ' data-debt-slip-item="1" data-slip-id="' + esc(s.handoverSlipId) + '">' +
            (ws.canAccept && pendingIdsSet.size > 0
              ? '<td>' + (canPick ? '<input type="checkbox" class="mn-debt-slip-chk" aria-label="Chọn phiếu ' + esc(s.slipCode) + '" value="' + esc(s.handoverSlipId) + '"' + (selSlipSet.has(String(s.handoverSlipId)) ? ' checked' : '') + '>' : '') + '</td>'
              : '') +
            '<td class="mn-debt-col-slip">' +
              '<strong>#' + esc(s.slipCode) + '</strong>' +
              (s.batchSourceType === 'SALES_SELF_CLAIM' ? ' <span class="mn-debt-source-tag">Tự nhận</span>' : '') + '<br>' +
              '<small class="mn-muted">Đợt: ' + esc(s.batchCode) + (s.slipDate ? ' · ' + esc(s.slipDate) : '') + '</small>' +
              orderLinkHtml(s) +
              (s.delivererName ? '<br><small class="mn-muted">' + mnIcon('truck', 12) + esc(s.delivererName) + (s.shipmentCode ? ' · ' + esc(s.shipmentCode) : '') + '</small>' : '') +
              (isMgr ? '<br><small>Sale: <strong>' + esc(s.assignedSalesName || '—') + '</strong></small>' : '') +
            '</td>' +
            '<td class="mn-debt-col-cust">' +
              '<strong>' + esc(s.customerName) + '</strong>' +
              (s.customerPhone ? '<br><a class="mn-link" href="tel:' + esc(s.customerPhone.replace(/\s+/g, '')) + '">' + mnIcon('phone', 12) + esc(s.customerPhone) + '</a>' : '') +
              '<div class="mn-row-actions mn-mt-sm">' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-copy-zalo" data-id="' + esc(s.handoverSlipId) + '" aria-label="Copy tin nhắc Zalo cho ' + esc(s.customerName) + '">' + mnIcon('message', 13) + 'Zalo</button>' +
                (s.proofUrl
                  ? '<button type="button" class="mn-debt-thumb-btn" data-action="debt-proof-gallery" data-id="' + esc(s.handoverSlipId) + '" aria-label="Xem ' + Number(s.proofCount || 1) + ' ảnh chứng từ phiếu ' + esc(s.slipCode) + '">' +
                      renderProofThumbImg(s.proofUrl, 120, 'mn-debt-thumb-mini', s.slipCode) +
                      '<small style="padding-right:4px;font-weight:700;">' + Number(s.proofCount || 1) + '</small>' +
                    '</button>'
                  : '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-proof-gallery" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('camera', 13) + '+ Ảnh</button>') +
              '</div>' +
            '</td>' +
            '<td class="mn-debt-num-cell">' +
              '<small class="mn-muted">Giao: ' + money(s.assignedAmount) + (s.discrepancyAmount !== 0 ? ' · <span style="color:var(--mn-danger);">Lệch ' + (s.discrepancyAmount > 0 ? '+' : '') + money(s.discrepancyAmount) + '</span>' : '') + '</small><br>' +
              '<small>Đã thu: <strong style="color:var(--mn-ok);">' + money(s.collectedAmount) + '</strong></small><br>' +
              '<strong>Còn thu: <span style="color:' + (s.remainingAmount > 0 ? 'var(--mn-danger)' : 'var(--mn-ok)') + ';">' + money(s.remainingAmount) + '</span></strong>' +
              (s.pendingCollectionAmount > 0 ? '<br><small style="color:var(--mn-warn);">Chờ KT duyệt: <strong>' + money(s.pendingCollectionAmount) + '</strong> (' + esc(s.pendingPaymentMethod || '') + ')</small>' : '') +
              '<div class="mn-debt-progress" title="Tiến độ thu hồi ' + pct + '%"><span style="width:' + pct + '%;"></span></div>' +
            '</td>' +
            '<td class="mn-debt-col-due">' +
              (s.dueDate ? '<small>Hạn thu: <strong>' + esc(s.dueDate) + '</strong></small> ' : '') +
              renderDebtAgeBadge(s) +
              (s.promisedPaymentDate ? '<br><small style="color:var(--mn-primary);">Hẹn trả: <strong>' + esc(s.promisedPaymentDate) + '</strong></small>' : '') +
              (s.nextFollowUpAt ? '<br><small>Nhắc tiếp: <strong>' + esc(s.nextFollowUpAt) + '</strong></small>' : '') +
              (s.lastContactNote ? '<br><small class="mn-muted">' + esc(s.lastContactNote) + ' (' + s.followUpCount + ' lần)</small>' : '<br><small class="mn-muted">Chưa có nhật ký chăm sóc</small>') +
              (s.discrepancyReason ? '<br><small style="color:var(--mn-danger);">' + mnIcon('alert', 12) + esc(s.discrepancyReason) + '</small>' : '') +
            '</td>' +
            '<td class="mn-debt-col-status">' +
              statusBadge(s.slipStatus) +
              '<br><small class="mn-muted">' + esc(debtSlipStatusLabel(s.slipStatus)) + '</small>' +
              (s.reconcileStatus && s.reconcileStatus !== 'UNRECONCILED' ? '<br>' + statusBadge(s.reconcileStatus) : '') +
            '</td>' +
            '<td class="mn-debt-col-actions"><div class="mn-debt-actions-cell">' + renderDebtSlipActionsHtml(s, ws, isMgr) + '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';
    const moreBtn = filtered.length > slice.length
      ? '<div class="mn-actions-row mn-mt-sm" style="justify-content:center;"><button type="button" class="mn-btn mn-outline" data-action="debt-slip-more">Hiển thị thêm (+' + Math.min(80, filtered.length - slice.length) + ' / còn ' + (filtered.length - slice.length) + ' phiếu)</button></div>'
      : '';
    return body + moreBtn;
  }

  function applyDebtSlipDomSearch(query) {
    const qNorm = debtNormStr(query);
    const base = window.__mnDebtBaseSlips || [];
    const filtered = qNorm ? base.filter(s => debtSearchTextOf(s).includes(qNorm)) : base;
    window.__mnLastDebtFilteredSlips = filtered;
    const region = $('#mn-debt-list-region');
    if (region && state.debtWorkspace) {
      const ws = state.debtWorkspace;
      const isMgr = !!ws.canManage;
      const pendingIdsSet = new Set(base.filter(s => s.slipStatus === 'PENDING_ACCEPT').map(s => String(s.handoverSlipId)));
      const selSlipSet = new Set(state.debtSelectedSlipIds || []);
      region.innerHTML = renderDebtSlipsListMarkup(filtered, ws, isMgr, pendingIdsSet, selSlipSet, debtEffectiveViewMode());
    }
    const cntEl = $('#mn-debt-shown-count');
    if (cntEl) cntEl.textContent = String(filtered.length);
    const csvCntEl = $('#mn-debt-csv-count');
    if (csvCntEl) csvCntEl.textContent = String(filtered.length);
    syncDebtClearFiltersBtn();
    announceDebtStatus('Đang hiển thị ' + filtered.length + ' phiếu công nợ' + (qNorm ? (' khớp từ khóa "' + query + '"') : ''));
  }

  function applyDebtOrderPickerFilter() {
    const sf = state.debtOrderSalesFilter || '';
    const q = String(state.debtOrderQuery || '').trim();
    const delivOnly = !!state.debtOrderDeliveredOnly;
    document.querySelectorAll('.mn-debt-order-picker tbody tr').forEach(tr => {
      const salesOk = !sf || String(tr.dataset.salesId || '') === sf;
      const delivOk = !delivOnly || ['DELIVERED', 'PARTIAL', 'PARTIALLY_DELIVERED'].includes(String(tr.dataset.deliveryStatus || '').toUpperCase());
      tr.hidden = !(salesOk && delivOk && filterMatch(tr.textContent, q));
    });
  }

  function renderDebtSlipActionsHtml(s, ws, isMgr) {
    const canRespond = (ws.canAccept || isMgr) && s.slipStatus === 'PENDING_ACCEPT';
    const canTrackSlip = (ws.canTrack || isMgr) && ['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus);
    const canCollectSlip = (ws.canCollect || isMgr) && ['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus) && s.remainingAmount > 0;
    const canDisputeSlip = (ws.canAccept || isMgr) && ['PENDING_ACCEPT', 'ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus);
    const canConfirmPay = isMgr && ws.canReconcile && s.slipStatus === 'COLLECTION_SUBMITTED';
    const canReconcileSlip = isMgr && ws.canReconcile && !['RETURNED', 'CANCELLED'].includes(s.slipStatus) && s.slipStatus !== 'COLLECTION_SUBMITTED';
    const canEditDue = isMgr && !['SETTLED', 'RETURNED', 'CANCELLED'].includes(s.slipStatus);
    return (
      (canRespond ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-accept-slip" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('check', 13) + 'Nhận phiếu</button>' : '') +
      (canTrackSlip ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-followup-modal" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('phone', 13) + 'Theo dõi</button>' : '') +
      (canCollectSlip ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-collect-modal" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('banknote', 13) + 'Báo thu</button>' : '') +
      (canDisputeSlip ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-dispute-modal" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('alert', 13) + 'Báo lệch</button>' : '') +
      (canConfirmPay
        ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-confirm-collection" data-id="' + esc(s.handoverSlipId) + '" data-decision="CONFIRM">' + mnIcon('check', 13) + 'Duyệt thu</button>' +
          '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="debt-confirm-collection" data-id="' + esc(s.handoverSlipId) + '" data-decision="REJECT">' + mnIcon('x', 13) + 'Từ chối</button>'
        : '') +
      (canReconcileSlip ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-reconcile-modal" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('scale', 13) + 'Đối soát</button>' : '') +
      (canEditDue ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-due-modal" data-batch-id="' + esc(s.handoverBatchId) + '" data-slip-id="' + esc(s.handoverSlipId) + '" data-due="' + esc(s.dueDate || '') + '">' + mnIcon('calendar', 13) + 'Đổi hạn</button>' : '') +
      (isMgr && !['SETTLED', 'RETURNED', 'CANCELLED', 'COLLECTION_SUBMITTED'].includes(s.slipStatus)
        ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-reassign-modal" data-batch-id="' + esc(s.handoverBatchId) + '" data-slip-id="' + esc(s.handoverSlipId) + '">' + mnIcon('arrowRight', 13) + 'Chuyển Sale</button>'
        : '') +
      '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-slip-history-modal" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('history', 13) + 'Lịch sử</button>'
    );
  }

  function renderDebtHandoverSlipsSubtab(ws, isMgr) {
    const allSlips = ws.slips || [];
    const batches = ws.batches || [];
    const salesUsers = ws.salesUsers || [];
    const savedQuery = state.debtQuery || '';
    const qNorm = debtNormStr(savedQuery);
    const savedQ = state.debtQuery;
    state.debtQuery = '';
    const baseFiltered = filterDebtSlips(allSlips);
    state.debtQuery = savedQ;
    window.__mnDebtBaseSlips = baseFiltered;
    const filtered = qNorm ? baseFiltered.filter(s => debtSearchTextOf(s).includes(qNorm)) : baseFiltered;
    window.__mnLastDebtFilteredSlips = filtered;

    const pendingIdsSet = new Set(baseFiltered.filter(s => s.slipStatus === 'PENDING_ACCEPT').map(s => String(s.handoverSlipId)));
    state.debtSelectedSlipIds = (state.debtSelectedSlipIds || []).filter(id => pendingIdsSet.has(String(id)));
    const selSlipSet = new Set(state.debtSelectedSlipIds);

    const pg = ws.pagination || null;
    const sumRef = ws.summary || {};
    const isServerPaged = !!(pg && !ws._fullActiveLoaded && Number(sumRef.totalSlips || 0) > allSlips.length);
    const useSumCounts = !!(ws._fullActiveLoaded || isServerPaged);
    const cnt = {
      ALL: useSumCounts ? Number(sumRef.totalSlips || 0) : allSlips.filter(s => !['CANCELLED', 'RETURNED'].includes(s.slipStatus)).length,
      PENDING_ACCEPT: useSumCounts ? Number(sumRef.pendingAcceptSlips || 0) : allSlips.filter(s => s.slipStatus === 'PENDING_ACCEPT').length,
      ACTIVE: useSumCounts ? Number(sumRef.trackingSlips || 0) : allSlips.filter(s => ['ACCEPTED', 'IN_PROGRESS', 'PROMISED', 'PARTIAL_COLLECTED'].includes(s.slipStatus)).length,
      OVERDUE: useSumCounts ? Number(sumRef.overdueSlips || 0) : allSlips.filter(s => s.isOverdue).length,
      DUE_TODAY: useSumCounts ? Number(sumRef.dueTodaySlips || 0) : allSlips.filter(s => s.isDueToday).length,
      COLLECTION_SUBMITTED: useSumCounts ? Number(sumRef.pendingSubmitSlips || 0) : allSlips.filter(s => s.slipStatus === 'COLLECTION_SUBMITTED').length,
      DISPUTED: useSumCounts ? Number(sumRef.disputedSlips || 0) : allSlips.filter(s => s.slipStatus === 'DISPUTED').length,
      NO_PROOF: useSumCounts ? Number(sumRef.missingProofSlips || 0) : allSlips.filter(s => !(Number(s.proofCount || 0) > 0 || s.proofUrl) && !['SETTLED', 'CANCELLED', 'RETURNED'].includes(s.slipStatus)).length,
      SETTLED: useSumCounts ? Number(sumRef.settledSlips || 0) : allSlips.filter(s => s.slipStatus === 'SETTLED').length,
      RETURNED: sumRef.returnedOrCancelledSlips !== undefined ? Number(sumRef.returnedOrCancelledSlips) : allSlips.filter(s => ['RETURNED', 'CANCELLED'].includes(s.slipStatus)).length
    };
    const pendingBatches = batches.filter(b => b.pendingAcceptSlips > 0 && b.batchStatus !== 'CANCELLED');
    const viewMode = debtEffectiveViewMode();

    const pill = (id, label, count, danger) => {
      const isAct = state.debtSlipFilter === id;
      return '<button type="button" aria-pressed="' + (isAct ? 'true' : 'false') + '" class="mn-debt-pill' + (isAct ? ' active' : '') + (danger && count > 0 ? ' is-danger' : '') + '" data-action="debt-filter" data-filter="' + id + '">' +
        '<span>' + esc(label) + '</span><span>(' + count + ')</span>' +
      '</button>';
    };
    const hasActiveFilters = (state.debtSlipFilter && state.debtSlipFilter !== 'ALL') || !!state.debtBatchFilter || !!state.debtSalesFilter || !!String(savedQuery || '').trim();

    const acceptBanner = (ws.canAccept && cnt.PENDING_ACCEPT > 0)
      ? '<div class="mn-debt-alert-banner mn-mb">' +
          '<div><strong>🔔 Bạn có ' + cnt.PENDING_ACCEPT + ' phiếu công nợ đang chờ xác nhận nhận bàn giao</strong>' +
            '<div class="mn-meta-row">' +
              pendingBatches.slice(0, 4).map(b =>
                '<span>Đợt <strong>' + esc(b.batchCode) + '</strong>: ' + b.pendingAcceptSlips + ' phiếu · ' + money(b.totalRemainingAmount) +
                ' <button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-accept-batch" data-id="' + esc(b.handoverBatchId) + '">✓ Nhận cả đợt</button></span>'
              ).join('') +
            '</div>' +
          '</div>' +
        '</div>'
      : '';

    const bulkAcceptBar = (ws.canAccept && pendingIdsSet.size > 0)
      ? '<div class="mn-debt-bulk-bar" id="mn-debt-bulk-accept-bar"' + (selSlipSet.size ? '' : ' hidden') + '>' +
          '<span>Đã tích chọn <strong id="mn-debt-bulk-sel-count">' + selSlipSet.size + '</strong> phiếu chờ nhận</span>' +
          '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-accept-selected">✓ Xác nhận nhận các phiếu đã chọn</button>' +
        '</div>'
      : '';

    const listHtml = '<div id="mn-debt-list-region">' + renderDebtSlipsListMarkup(filtered, ws, isMgr, pendingIdsSet, selSlipSet, viewMode) + '</div>';

    return (
      acceptBanner +
      '<div class="mn-debt-toolbar">' +
        '<div class="mn-debt-toolbar-top">' +
          '<div><h4>' + (isMgr ? 'Toàn bộ phiếu công nợ đã bàn giao' : 'Danh sách phiếu công nợ Sale phụ trách') + ' (<span id="mn-debt-shown-count">' + filtered.length + '</span>)</h4>' +
            '<p>Theo dõi tiến độ thu hồi, lịch hẹn khách trả, gửi nhắc Zalo và nộp chứng từ thu tiền về Kế toán</p></div>' +
          '<div class="mn-row-actions">' +
            '<div class="mn-debt-seg" role="group" aria-label="Chế độ hiển thị danh sách phiếu">' +
              '<button type="button" aria-pressed="' + (viewMode === 'cards' ? 'true' : 'false') + '" class="' + (viewMode === 'cards' ? 'is-active' : '') + '" data-action="debt-view-mode" data-mode="cards">' + mnIcon('grid', 14) + 'Thẻ</button>' +
              '<button type="button" aria-pressed="' + (viewMode === 'table' ? 'true' : 'false') + '" class="' + (viewMode === 'table' ? 'is-active' : '') + '" data-action="debt-view-mode" data-mode="table">' + mnIcon('table', 14) + 'Bảng</button>' +
            '</div>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-export-csv">' + mnIcon('download', 14) + 'Xuất CSV (<span id="mn-debt-csv-count">' + filtered.length + '</span>)</button>' +
            ((ws.canDispatch || ws.canSelfClaim) ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-scan-modal">' + mnIcon('scan', 14) + 'Quét ảnh danh sách</button>' : '') +
            ((ws.canDispatch || ws.canSelfClaim) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-quick-entry-modal">' + mnIcon('camera', 14) + '+ Nhập nhanh &amp; Ảnh</button>' : '') +
            (ws.canSelfClaim && !ws.canDispatch ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="staff-subtab" data-group="debt" data-subtab="self-claim">' + mnIcon('download', 14) + 'Tự nhận từ Thủ kho</button>' : '') +
            (ws.canDispatch ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="staff-subtab" data-group="debt" data-subtab="handover">' + mnIcon('plus', 14) + 'Bàn giao theo đợt</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="mn-debt-filter-bar" role="group" aria-label="Lọc trạng thái phiếu công nợ">' +
          pill('ALL', 'Tất cả', cnt.ALL, false) +
          pill('PENDING_ACCEPT', 'Chờ nhận', cnt.PENDING_ACCEPT, true) +
          pill('ACTIVE', 'Đang theo dõi', cnt.ACTIVE, false) +
          pill('OVERDUE', 'Quá hạn', cnt.OVERDUE, true) +
          pill('DUE_TODAY', 'Hẹn hôm nay', cnt.DUE_TODAY, false) +
          pill('NO_PROOF', 'Chưa có ảnh', cnt.NO_PROOF, false) +
          pill('COLLECTION_SUBMITTED', 'Chờ KT duyệt', cnt.COLLECTION_SUBMITTED, false) +
          pill('DISPUTED', 'Lệch / Khiếu nại', cnt.DISPUTED, true) +
          pill('SETTLED', 'Đã thu đủ', cnt.SETTLED, false) +
          pill('RETURNED', 'Thu hồi / Hủy', cnt.RETURNED, false) +
        '</div>' +
        '<div class="mn-debt-search-row">' +
          '<div class="mn-debt-search-box">' +
            '<label for="mn-debt-search" class="visually-hidden">Tìm kiếm phiếu công nợ</label>' +
            mnIcon('search', 15) +
            '<input id="mn-debt-search" class="mn-search" type="search" aria-label="Tìm kiếm phiếu công nợ" value="' + esc(savedQuery) + '" placeholder="Tìm mã phiếu, mã đơn, tên khách, SĐT, tài xế, ghi chú…">' +
          '</div>' +
          '<label for="mn-debt-batch-filter" class="visually-hidden">Lọc theo đợt bàn giao</label>' +
          '<select id="mn-debt-batch-filter" style="max-width:240px;">' +
            '<option value="">Tất cả đợt bàn giao (' + batches.length + ')</option>' +
            batches.map(b => '<option value="' + esc(b.handoverBatchId) + '"' + (state.debtBatchFilter === b.handoverBatchId ? ' selected' : '') + '>' + esc(b.batchCode + ' · ' + b.assignedSalesName + ' (' + b.totalSlips + ')') + '</option>').join('') +
          '</select>' +
          (ws.canDispatch
            ? '<label for="mn-debt-sales-filter" class="visually-hidden">Lọc theo nhân viên Sale</label>' +
              '<select id="mn-debt-sales-filter" style="max-width:210px;">' +
                '<option value="">Tất cả Sale phụ trách</option>' +
                salesUsers.map(u => '<option value="' + esc(u.userId) + '"' + (state.debtSalesFilter === u.userId ? ' selected' : '') + '>' + esc(u.fullName) + '</option>').join('') +
              '</select>'
            : '') +
          '<button type="button" id="mn-debt-clear-btn" class="mn-debt-clear-btn" data-action="debt-clear-filters"' + (hasActiveFilters ? '' : ' hidden') + '>' + mnIcon('x', 13) + 'Xóa lọc</button>' +
        '</div>' +
      '</div>' +
      bulkAcceptBar +
      (isServerPaged ? '<div class="mn-debt-scan-banner mn-mb"><span>Đang hiển thị trang <strong>' + Number(pg.page || 1) + '/' + Number(pg.totalPages || 1) + '</strong> (' + allSlips.length + ' / <strong>' + Number(pg.totalMatched || sumRef.totalSlips || 0) + '</strong> phiếu)</span><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-server-search">' + mnIcon('search', 14) + 'Lọc toàn bộ trên máy chủ</button></div>' : '') +
      listHtml +
      (pg && Number(pg.totalPages || 1) > 1
        ? '<div class="mn-debt-ocr-foot mn-mt-sm">' +
            '<span>Trang <strong>' + Number(pg.page) + ' / ' + Number(pg.totalPages) + '</strong> · Tổng khớp <strong>' + Number(pg.totalMatched) + '</strong> phiếu</span>' +
            '<div class="mn-row-actions">' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-page-go" data-page="' + Math.max(1, Number(pg.page) - 1) + '"' + (Number(pg.page) <= 1 ? ' disabled' : '') + '>← Trước</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-page-go" data-page="' + Math.min(Number(pg.totalPages), Number(pg.page) + 1) + '"' + (!pg.hasMore ? ' disabled' : '') + '>Sau →</button>' +
            '</div>' +
          '</div>'
        : '')
    );
  }

  function renderDebtHandoverBatchesSubtab(ws, isMgr) {
    const batches = ws.batches || [];
    return (
      '<div class="mn-panel-title">' +
        '<div><h4>Danh sách đợt bàn giao phiếu công nợ (' + batches.length + ')</h4>' +
          '<p>Quản lý tiến độ tiếp nhận (Thủ kho/KT giao &amp; Sale tự nhận từ kho), in biên bản 2 bên và điều phối</p></div>' +
        '<div class="mn-row-actions">' +
          ((ws.canDispatch || ws.canSelfClaim) ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-scan-modal">' + mnIcon('scan', 14) + 'Quét ảnh danh sách</button>' : '') +
          ((ws.canDispatch || ws.canSelfClaim) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-quick-entry-modal">' + mnIcon('camera', 14) + '+ Nhập nhanh &amp; Ảnh</button>' : '') +
          (ws.canSelfClaim && !ws.canDispatch ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="staff-subtab" data-group="debt" data-subtab="self-claim">📥 Tự nhận từ Thủ kho</button>' : '') +
          (ws.canDispatch ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="staff-subtab" data-group="debt" data-subtab="handover">+ Tạo đợt bàn giao mới</button>' : '') +
        '</div>' +
      '</div>' +
      (batches.length
        ? '<div class="mn-table-wrap" tabindex="0" role="region" aria-label="Danh sách đợt bàn giao công nợ"><table class="mn-debt-table"><thead><tr>' +
            '<th scope="col">Mã đợt · Ngày · Nguồn</th>' +
            '<th scope="col">Sale nhận · Bên giao</th>' +
            '<th scope="col">Tiến độ phiếu</th>' +
            '<th scope="col" style="text-align:right;">Giá trị công nợ</th>' +
            '<th scope="col">Trạng thái</th>' +
            '<th scope="col">Thao tác</th>' +
          '</tr></thead><tbody>' +
          batches.map(b => {
            const pct = b.totalActualAmount > 0 ? Math.min(100, Math.round((b.totalCollectedAmount / b.totalActualAmount) * 100)) : 0;
            const isSelf = b.sourceType === 'SALES_SELF_CLAIM';
            return '<tr>' +
              '<td><strong>' + esc(b.batchCode) + '</strong> ' + (isSelf ? '<span class="mn-debt-source-tag">📥 Sale tự nhận từ kho</span>' : '') + '<br><small>' + esc(b.batchTitle) + '</small><br><small class="mn-muted">Giao: ' + esc(b.handoverDate) + (b.dueDate ? ' · Hạn: ' + esc(b.dueDate) : '') + ' · ' + esc(b.sourceType) + '</small></td>' +
              '<td><strong>' + esc(b.assignedSalesName || '—') + '</strong>' + (b.assignedSalesPhone ? '<br><small>' + esc(b.assignedSalesPhone) + '</small>' : '') + '<br><small class="mn-muted">Bên giao: ' + esc(b.handedOverByName || '—') + '</small></td>' +
              '<td><strong>' + b.settledSlips + '/' + b.totalSlips + '</strong> đã tất toán' +
                '<br><small>Đã nhận: ' + b.acceptedSlips + '/' + b.totalSlips + '</small>' +
                (b.pendingAcceptSlips ? '<br><small style="color:#b45309;">🔔 Chờ nhận: ' + b.pendingAcceptSlips + '</small>' : '') +
                (b.pendingConfirmSlips ? '<br><small style="color:#0369a1;">⏳ Chờ KT duyệt: ' + b.pendingConfirmSlips + '</small>' : '') +
                (b.overdueSlips ? '<br><small style="color:#b91c1c;">🔥 Quá hạn: ' + b.overdueSlips + '</small>' : '') +
              '</td>' +
              '<td><small>Bàn giao: ' + money(b.totalActualAmount) + '</small><br>' +
                '<small>Đã thu: <strong style="color:#047857;">' + money(b.totalCollectedAmount) + '</strong> (' + pct + '%)</small><br>' +
                '<strong>Còn thu: ' + money(b.totalRemainingAmount) + '</strong>' +
                '<div class="mn-debt-progress"><span style="width:' + pct + '%;"></span></div>' +
              '</td>' +
              '<td>' + statusBadge(b.batchStatus) + (b.notes ? '<br><small class="mn-muted">' + esc(b.notes) + '</small>' : '') + '</td>' +
              '<td><div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-view-batch-slips" data-id="' + esc(b.handoverBatchId) + '">👁 Xem phiếu</button>' +
                ((ws.canAccept || isMgr) && b.pendingAcceptSlips > 0 && b.batchStatus !== 'CANCELLED'
                  ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-accept-batch" data-id="' + esc(b.handoverBatchId) + '">✓ Nhận cả đợt</button>'
                  : '') +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-print-batch" data-id="' + esc(b.handoverBatchId) + '">🖨️ In biên bản</button>' +
                (isMgr && !['COMPLETED', 'CANCELLED'].includes(b.batchStatus)
                  ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-due-modal" data-batch-id="' + esc(b.handoverBatchId) + '" data-due="' + esc(b.dueDate || '') + '">📅 Đổi hạn</button>' +
                    '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-reassign-modal" data-batch-id="' + esc(b.handoverBatchId) + '">↪ Chuyển Sale</button>' +
                    (b.totalCollectedAmount === 0 && b.pendingConfirmSlips === 0
                      ? '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="debt-cancel-batch" data-id="' + esc(b.handoverBatchId) + '">✕ Hủy đợt</button>'
                      : '')
                  : '') +
              '</div></td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>'
        : '<p class="mn-empty">Chưa có đợt bàn giao phiếu công nợ nào.</p>')
    );
  }

  function renderDebtHandoverCreateSubtab(ws, selfClaimMode) {
    const isSelfClaim = !!selfClaimMode;
    const isSimpleWh = !isSelfClaim && !!ws.isWarehouseOnly;
    const salesUsers = ws.salesUsers || [];
    const warehouseUsers = ws.warehouseUsers || [];
    const orders = ws.eligibleOrders || [];
    const selSet = new Set(state.debtSelectedOrderIds || []);
    const sFilter = isSelfClaim ? '' : (state.debtOrderSalesFilter || '');
    const q = String(state.debtOrderQuery || '').trim();
    const delivOnly = !!state.debtOrderDeliveredOnly;
    const today = localIsoDate(new Date());
    const defaultDue = localIsoDate(new Date(Date.now() + 15 * 86400000));

    const visibleOrders = orders.filter(o => {
      if (sFilter && String(o.salesUserId) !== sFilter) return false;
      if (delivOnly && !['DELIVERED', 'PARTIAL', 'PARTIALLY_DELIVERED'].includes(String(o.deliveryStatus || '').toUpperCase())) return false;
      if (q && !filterMatch([o.orderCode, o.customerName, o.customerPhone, o.salesUserName, o.driverName, o.shipmentCode].join(' '), q)) return false;
      return true;
    });
    const selectedOrders = orders.filter(o => !o.alreadyHandedOver && selSet.has(String(o.orderId)));
    const selectedTotal = selectedOrders.reduce((s, o) => s + Number(o.remainingAmount || 0), 0);

    const headerBanner = isSelfClaim
      ? '<div class="mn-span-2 mn-debt-alert-banner is-ok">' +
          '<div><strong>📥 Sale tự khai báo nhận phiếu công nợ trực tiếp từ Thủ kho</strong>' +
            '<div style="font-size:13px;margin-top:3px;">Khi Thủ kho đưa xấp phiếu giấy trực tiếp cho bạn, chỉ cần tích chọn đúng đơn hàng còn nợ bạn vừa cầm và chụp ảnh xấp phiếu/biên nhận — phiếu sẽ vào thẳng danh sách theo dõi để gọi khách &amp; thu nợ ngay, đồng thời tự báo về Thủ kho &amp; Kế toán đối chiếu!</div>' +
          '</div>' +
        '</div>'
      : (isSimpleWh
          ? '<div class="mn-span-2 mn-debt-alert-banner is-ok">' +
              '<div><strong>📦 Giao nhanh phiếu công nợ cho Sale (Giao diện tối giản cho Thủ kho)</strong>' +
                '<div style="font-size:13px;margin-top:3px;">Chỉ 3 bước: <b>1. Chọn tên Sale</b> → <b>2. Tích chọn các đơn đã giao còn nợ</b> → <b>3. Bấm nút xanh Giao phiếu cho Sale</b>.</div>' +
              '</div>' +
            '</div>'
          : '<div class="mn-span-2 mn-panel-title"><div><h4>Tạo đợt bàn giao phiếu công nợ cho nhân viên Sale</h4>' +
              '<p>Chọn đơn hàng nội bộ đang còn công nợ (liên kết chặt với Giao vận &amp; Phiếu thu) và/hoặc dán danh sách phiếu nợ từ Excel/CSV</p></div></div>');

    const step1Html = isSelfClaim
      ? '<div class="mn-span-2 mn-debt-step-box mn-form-grid">' +
          '<div class="mn-span-2"><strong><span class="mn-debt-step-num">1</span>Thông tin nhận phiếu từ Thủ kho</strong></div>' +
          '<label>Thủ kho / Người giao phiếu trên hệ thống' +
            '<select name="handed_over_by">' +
              '<option value="">— Không chọn / Nhập tên thủ công bên cạnh —</option>' +
              warehouseUsers.map(u => '<option value="' + esc(u.userId) + '">' + esc(u.fullName + (u.phone ? ' · ' + u.phone : '') + ' (' + (u.roleCodes || []).join('/') + ')') + '</option>').join('') +
            '</select>' +
          '</label>' +
          '<label>Tên Thủ kho giao phiếu (nếu không dùng tài khoản)<input name="handed_over_by_name" placeholder="VD: Anh Hùng - Thủ kho Long Hậu"></label>' +
          '<label>Ngày nhận phiếu<input name="handover_date" type="date" value="' + esc(today) + '" required></label>' +
          '<label>Hạn thu dự kiến<input name="due_date" type="date" value="' + esc(defaultDue) + '"></label>' +
          '<label>Chụp / Tải ảnh xấp phiếu hoặc biên nhận có chữ ký Thủ kho (Drive)' +
            '<input type="file" accept="image/*" class="mn-inline-drive-upload" data-scope="proofs" data-subkey="handover-self-' + esc(today) + '" data-target-input="mn-debt-create-proof-url" data-target-file-id="mn-debt-create-proof-fid" data-preview="mn-debt-create-proof-prev">' +
          '</label>' +
          '<label>Ghi chú nhận phiếu<input name="notes" placeholder="VD: Đã nhận đủ 5 tờ phiếu nợ bản gốc tại kho sáng nay"></label>' +
          '<input type="hidden" id="mn-debt-create-proof-fid" name="proof_file_id" value="">' +
          '<input type="hidden" id="mn-debt-create-proof-url" name="proof_url" value="">' +
          '<img id="mn-debt-create-proof-prev" class="mn-proof-thumb mn-span-2" hidden alt="Ảnh biên nhận bàn giao">' +
        '</div>'
      : '<div class="mn-span-2 mn-debt-step-box mn-form-grid">' +
          '<div class="mn-span-2"><strong><span class="mn-debt-step-num">1</span>Chọn nhân viên Sale nhận phiếu công nợ</strong></div>' +
          '<label>Nhân viên Sale nhận bàn giao <span class="mn-req-star">*</span>' +
            '<select id="mn-debt-assign-sales" name="assigned_sales_user_id" required>' +
              optHtml(salesUsers, 'userId', u => u.fullName + (u.phone ? ' · ' + u.phone : '') + ' (' + (u.roleCodes || []).join('/') + ')') +
            '</select>' +
          '</label>' +
          '<label>Ngày bàn giao<input name="handover_date" type="date" value="' + esc(today) + '" required></label>' +
          '<label>Hạn thu mặc định<input name="due_date" type="date" value="' + esc(defaultDue) + '"></label>' +
          (isSimpleWh ? '' : '<label>Mã đợt bàn giao (để trống tự sinh)<input name="batch_code" placeholder="VD: BGCN-TUAN12"></label>') +
          (isSimpleWh ? '' : '<label>Tiêu đề đợt bàn giao<input name="batch_title" placeholder="VD: Bàn giao phiếu công nợ tuần này"></label>') +
          '<label>Ghi chú đợt bàn giao<input name="notes" placeholder="Lưu ý thu hồi công nợ..."></label>' +
          '<label class="mn-span-2">Chụp / Tải ảnh biên bản bàn giao (tùy chọn, lưu Drive)' +
            '<input type="file" accept="image/*" class="mn-inline-drive-upload" data-scope="proofs" data-subkey="handover-batch-' + esc(today) + '" data-target-input="mn-debt-create-proof-url" data-target-file-id="mn-debt-create-proof-fid" data-preview="mn-debt-create-proof-prev">' +
          '</label>' +
          '<input type="hidden" id="mn-debt-create-proof-fid" name="proof_file_id" value="">' +
          '<input type="hidden" id="mn-debt-create-proof-url" name="proof_url" value="">' +
          '<img id="mn-debt-create-proof-prev" class="mn-proof-thumb mn-span-2" hidden alt="Ảnh biên bản bàn giao">' +
        '</div>';

    const orderPickerHtml =
      '<div class="mn-span-2 mn-debt-step-box">' +
        '<div class="mn-panel-title">' +
          '<div><strong><span class="mn-debt-step-num">2</span>' + (isSelfClaim ? 'Chọn các Đơn hàng còn công nợ của bạn vừa nhận phiếu (' : 'Chọn Đơn hàng nội bộ còn công nợ (') + visibleOrders.filter(o => !o.alreadyHandedOver).length + ' đơn khả dụng)</strong></div>' +
          '<div class="mn-row-actions">' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-pick-sales-orders">✓ Chọn tất cả đơn đang lọc</button>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-clear-sales-orders">Bỏ chọn</button>' +
          '</div>' +
        '</div>' +
        '<div class="mn-actions-row mn-mb">' +
          '<input id="mn-debt-order-search" class="mn-search" type="search" value="' + esc(q) + '" placeholder="Lọc mã đơn, khách hàng, SĐT, tài xế…">' +
          (!isSelfClaim
            ? '<select id="mn-debt-order-sales-filter" style="max-width:220px;">' +
                '<option value="">Tất cả Sale phụ trách đơn</option>' +
                salesUsers.map(u => '<option value="' + esc(u.userId) + '"' + (sFilter === u.userId ? ' selected' : '') + '>' + esc(u.fullName) + '</option>').join('') +
              '</select>'
            : '') +
          '<label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;"><input type="checkbox" id="mn-debt-order-delivered-only"' + (delivOnly ? ' checked' : '') + '> Chỉ hiện đơn ĐÃ GIAO</label>' +
          '<span class="mn-muted">Đã chọn: <strong id="mn-debt-sel-count">' + selectedOrders.length + '</strong> đơn · <strong id="mn-debt-sel-total">' + money(selectedTotal) + '</strong></span>' +
        '</div>' +
        (visibleOrders.length
          ? '<div class="mn-debt-order-picker" tabindex="0" role="region" aria-label="Danh sách đơn hàng nội bộ còn công nợ"><table><thead><tr><th scope="col" style="width:34px;"><span class="visually-hidden">Chọn</span></th><th scope="col">Mã đơn · Giao vận</th><th scope="col">Khách hàng</th>' + (!isSelfClaim ? '<th scope="col">Sale đơn</th>' : '') + '<th scope="col">Tổng · Đã thu</th><th scope="col">Còn nợ</th><th scope="col">Tình trạng BG</th></tr></thead><tbody>' +
            visibleOrders.map(o =>
              '<tr data-sales-id="' + esc(o.salesUserId || '') + '" data-delivery-status="' + esc(o.deliveryStatus || '') + '">' +
                '<td><input type="checkbox" class="mn-debt-ord-chk" value="' + esc(o.orderId) + '"' +
                  (o.alreadyHandedOver ? ' disabled' : (selSet.has(String(o.orderId)) ? ' checked' : '')) + '></td>' +
                '<td><strong>' + esc(o.orderCode) + '</strong> ' + statusBadge(o.deliveryStatus || o.fulfillmentStatus) +
                  '<br><small>' + esc(o.orderDate) + (o.driverName ? ' · 🚚 ' + esc(o.driverName) : '') + (o.shipmentCode ? ' (' + esc(o.shipmentCode) + ')' : '') + '</small></td>' +
                '<td>' + esc(o.customerName) + (o.customerPhone ? '<br><small>' + esc(o.customerPhone) + '</small>' : '') + '</td>' +
                (!isSelfClaim ? '<td>' + esc(o.salesUserName || 'Chưa gán') + '</td>' : '') +
                '<td><small>' + money(o.grandTotal) + ' / ' + money(o.paidAmount) + '</small></td>' +
                '<td><strong style="color:#b91c1c;">' + money(o.remainingAmount) + '</strong></td>' +
                '<td>' + (o.alreadyHandedOver ? '<span class="mn-badge mn-badge-warn">Đang ở ' + esc(o.activeBatchCode || o.activeSlipCode) + '</span>' : '<span class="mn-badge mn-badge-ok">Sẵn sàng</span>') + '</td>' +
              '</tr>'
            ).join('') +
            '</tbody></table></div>'
          : '<p class="mn-muted">Không có đơn hàng nội bộ nào đang còn công nợ khớp bộ lọc.</p>') +
      '</div>';

    const manualPasteBody =
      '<div class="mn-row-actions mn-mb"><button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-scan-modal">🤖 Quét ảnh danh sách / đơn KiotViet tự nhập</button></div>' +
      ioTemplateBarHtml('debt_handover', 'mn-debt-bulk-text') +
      '<textarea id="mn-debt-bulk-text" name="manual_raw" class="mn-bulk-textarea" placeholder="Mẫu chuẩn: Mã phiếu | Ngày phiếu | Khách hàng | SĐT | Số tiền | Hạn thu | Người giao | Ngày giao | Mã đơn | Ghi chú&#10;Hoặc dán từ Excel cũ: Ngày | Khách hàng | Mã phiếu | Số tiền | Người giao | Ngày giao"></textarea>' +
      '<div id="mn-debt-bulk-preview" class="mn-mt-sm"></div>';

    const manualSectionHtml = isSimpleWh
      ? '<details class="mn-span-2 mn-register-box"><summary>+ Nhập thêm phiếu nợ giấy chưa có trên đơn nội bộ (Tùy chọn / Excel)</summary>' + manualPasteBody + '</details>'
      : '<div class="mn-span-2 mn-debt-step-box">' +
          '<h4 style="margin-top:0;"><span class="mn-debt-step-num">3</span>' + (isSelfClaim ? 'Hoặc nhập/dán thêm phiếu giấy chưa có mã đơn nội bộ (tùy chọn)' : 'Hoặc Dán / Nạp file CSV / Excel danh sách phiếu công nợ (10 cột mới hoặc 6 cột KV Debt cũ)') + '</h4>' +
          manualPasteBody +
        '</div>';

    const submitLabel = isSelfClaim
      ? '✓ Xác nhận đã nhận phiếu từ Thủ kho &amp; Đưa vào theo dõi ngay'
      : '📤 Tạo đợt bàn giao &amp; Gửi thông báo cho Sale';

    return (
      '<form class="mn-form-grid" data-form="debt-create-batch">' +
        '<input type="hidden" name="self_claim" value="' + (isSelfClaim ? '1' : '0') + '">' +
        headerBanner +
        step1Html +
        orderPickerHtml +
        manualSectionHtml +
        '<button class="mn-btn mn-primary mn-span-2" style="min-height:46px;font-size:15px;" type="submit"' + (!isSelfClaim && !salesUsers.length ? ' disabled' : '') + '>' + submitLabel + '</button>' +
      '</form>'
    );
  }

  function renderDebtHandoverReconcileSubtab(ws) {
    const slips = ws.slips || [];
    const submitted = slips.filter(s => s.slipStatus === 'COLLECTION_SUBMITTED');
    const disputed = slips.filter(s => s.slipStatus === 'DISPUTED');

    return (
      '<div class="mn-panel-title">' +
        '<div><h4>Khoản tiền Sale nộp chờ Kế toán xác nhận (' + submitted.length + ')</h4>' +
          '<p>Khi bấm Xác nhận, hệ thống tự động duyệt Phiếu thu, phân bổ vào Đơn hàng và ghi giảm Sổ công nợ khách hàng nguyên tử</p></div>' +
      '</div>' +
      (submitted.length
        ? '<div class="mn-table-wrap" tabindex="0" role="region" aria-label="Khoản tiền Sale nộp chờ Kế toán xác nhận"><table class="mn-debt-table"><thead><tr><th scope="col">Phiếu · Đợt</th><th scope="col">Khách hàng · Sale</th><th scope="col" style="text-align:right;">Khoản báo thu</th><th scope="col">Chứng từ</th><th scope="col">Thao tác</th></tr></thead><tbody>' +
          submitted.map(s =>
            '<tr>' +
              '<td><strong>#' + esc(s.slipCode) + '</strong><br><small>' + esc(s.batchCode) + (s.orderCode ? ' · Đơn ' + esc(s.orderCode) : '') + '</small></td>' +
              '<td><strong>' + esc(s.customerName) + '</strong><br><small>Sale: ' + esc(s.assignedSalesName) + '</small>' +
                (s.lastContactNote ? '<br><small class="mn-muted">' + esc(s.lastContactNote) + '</small>' : '') + '</td>' +
              '<td><strong style="color:#0f766e;font-size:15px;">' + money(s.pendingCollectionAmount) + '</strong><br>' +
                '<small>' + esc(s.pendingPaymentMethod || 'CASH') + (s.pendingTransactionRef ? ' · Ref: ' + esc(s.pendingTransactionRef) : '') + '</small><br>' +
                '<small class="mn-muted">Còn nợ phiếu trước duyệt: ' + money(s.remainingAmount) + '</small>' +
                (s.pendingReceiptId ? '<br><small class="mn-muted">Phiếu thu chờ: ' + esc(s.pendingReceiptId.slice(-12)) + '</small>' : '') +
              '</td>' +
              '<td>' +
                (s.proofUrl
                  ? '<a href="' + esc(s.proofUrl) + '" target="_blank" rel="noopener noreferrer"><img class="mn-proof-thumb" src="' + esc(fastImageUrl(s.proofUrl, 320) || s.proofUrl) + '" alt="Chứng từ thu nợ" loading="lazy"></a>'
                  : '<span class="mn-muted">Không có ảnh</span>') +
              '</td>' +
              '<td><div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-confirm-collection" data-id="' + esc(s.handoverSlipId) + '" data-decision="CONFIRM">✓ Xác nhận tiền về</button>' +
                '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="debt-confirm-collection" data-id="' + esc(s.handoverSlipId) + '" data-decision="REJECT">✕ Từ chối</button>' +
              '</div></td>' +
            '</tr>'
          ).join('') +
          '</tbody></table></div>'
        : '<p class="mn-empty">Không có khoản thu nào đang chờ Kế toán xác nhận.</p>') +

      '<h4 class="mn-mt">Phiếu Sale báo chênh lệch / Khiếu nại cần đối soát (' + disputed.length + ')</h4>' +
      (disputed.length
        ? '<div class="mn-table-wrap" tabindex="0" role="region" aria-label="Phiếu Sale báo chênh lệch cần đối soát"><table class="mn-debt-table"><thead><tr><th scope="col">Phiếu · Đợt</th><th scope="col">Khách hàng · Sale</th><th scope="col" style="text-align:right;">Số tiền NPP giao</th><th scope="col">Lý do chênh lệch</th><th scope="col">Chứng từ</th><th scope="col">Thao tác</th></tr></thead><tbody>' +
          disputed.map(s =>
            '<tr>' +
              '<td><strong>#' + esc(s.slipCode) + '</strong><br><small>' + esc(s.batchCode) + '</small></td>' +
              '<td><strong>' + esc(s.customerName) + '</strong><br><small>Sale: ' + esc(s.assignedSalesName) + '</small></td>' +
              '<td><strong>' + money(s.assignedAmount) + '</strong><br><small>Thực tế hiện tại: ' + money(s.actualAmount) + '</small></td>' +
              '<td style="color:#b91c1c;">' + esc(s.discrepancyReason || 'Chưa ghi lý do') + '</td>' +
              '<td>' + (s.proofUrl ? '<a class="mn-link" href="' + esc(s.proofUrl) + '" target="_blank" rel="noopener noreferrer">Xem chứng từ</a>' : '—') + '</td>' +
              '<td><div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-reconcile-modal" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('scale', 13) + 'Đối soát &amp; Chốt tiền</button>' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-slip-history-modal" data-id="' + esc(s.handoverSlipId) + '">' + mnIcon('history', 13) + 'Lịch sử</button>' +
              '</div></td>' +
            '</tr>'
          ).join('') +
          '</tbody></table></div>'
        : '<p class="mn-muted">Không có phiếu nào đang khiếu nại chênh lệch.</p>')
    );
  }

  function renderDebtHandoverScoreboardSubtab(ws) {
    const rows = ws.salesSummaries || [];
    return (
      '<div class="mn-panel-title">' +
        '<div><h4>Hiệu suất quản lý &amp; thu hồi công nợ theo Sale (' + rows.length + ')</h4>' +
          '<p>Theo dõi tổng công nợ đang giao, tỷ lệ thu hồi và tình trạng quá hạn của từng nhân sự Kinh doanh</p></div>' +
      '</div>' +
      (rows.length
        ? '<div class="mn-table-wrap" tabindex="0" role="region" aria-label="Hiệu suất thu hồi công nợ theo Sale"><table class="mn-debt-table"><thead><tr>' +
            '<th scope="col">Nhân viên Sale</th><th scope="col">Số phiếu</th><th scope="col">Chờ nhận · Quá hạn</th><th scope="col" style="text-align:right;">Tổng bàn giao</th><th scope="col" style="text-align:right;">Đã thu xác nhận</th><th scope="col" style="text-align:right;">Chờ KT duyệt</th><th scope="col" style="text-align:right;">Còn phải thu</th><th scope="col">Tỷ lệ thu hồi</th><th scope="col">Thao tác</th>' +
          '</tr></thead><tbody>' +
          rows.map(r =>
            '<tr>' +
              '<td><strong>' + esc(r.salesUserName) + '</strong>' + (r.phone ? '<br><small>' + esc(r.phone) + '</small>' : '') + '</td>' +
              '<td><strong>' + r.totalSlips + '</strong><br><small>Xong: ' + r.settledSlips + ' · Đang theo dõi: ' + r.activeSlips + '</small></td>' +
              '<td>' + (r.pendingAcceptSlips ? '<span class="mn-badge mn-badge-warn">Chờ nhận: ' + r.pendingAcceptSlips + '</span> ' : '') +
                (r.overdueSlips ? '<span class="mn-badge mn-badge-bad">Quá hạn: ' + r.overdueSlips + ' (' + money(r.overdueAmount) + ')</span>' : '<span class="mn-badge mn-badge-ok">Không quá hạn</span>') + '</td>' +
              '<td>' + money(r.totalActualAmount) + '</td>' +
              '<td style="color:#047857;"><strong>' + money(r.totalCollectedAmount) + '</strong></td>' +
              '<td>' + money(r.totalPendingSubmitAmount) + '</td>' +
              '<td><strong style="color:' + (r.totalRemainingAmount > 0 ? '#b91c1c' : '#047857') + ';">' + money(r.totalRemainingAmount) + '</strong></td>' +
              '<td><strong>' + r.collectionRatePct + '%</strong><div class="mn-debt-progress"><span style="width:' + Math.min(100, r.collectionRatePct) + '%;"></span></div></td>' +
              '<td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-view-sales-slips" data-id="' + esc(r.salesUserId) + '">Xem phiếu</button></td>' +
            '</tr>'
          ).join('') +
          '</tbody></table></div>'
        : '<p class="mn-empty">Chưa có dữ liệu hiệu suất công nợ theo Sale.</p>')
    );
  }

  function renderDebtCustomersRowsHtml(shownCust) {
    return shownCust.map(r =>
      '<tr data-debt-cust-row="1">' +
        '<td><strong>' + esc(r.customerName) + '</strong>' + (r.customerPhone ? '<br><a class="mn-link" href="tel:' + esc(r.customerPhone.replace(/\s+/g, '')) + '">📞 ' + esc(r.customerPhone) + '</a>' : '') + '</td>' +
        '<td><strong>' + r.totalSlips + '</strong><br><small>Mở: ' + r.openSlips + ' · Xong: ' + r.settledSlips + '</small></td>' +
        '<td>' + (r.overdueSlips ? '<span class="mn-badge mn-badge-bad">Quá hạn ' + r.overdueSlips + ' phiếu (' + r.maxOverdueDays + 'n)</span>' : '<span class="mn-badge mn-badge-ok">Đúng hạn</span>') + (r.nextDueDate ? '<br><small>Hạn kế: ' + esc(r.nextDueDate) + '</small>' : '') + '</td>' +
        '<td>' + money(r.totalActualAmount) + '</td>' +
        '<td style="color:#047857;"><strong>' + money(r.totalCollectedAmount) + '</strong><br><small>' + r.collectionRatePct + '%</small></td>' +
        '<td><strong style="color:' + (r.totalRemainingAmount > 0 ? '#b91c1c' : '#047857') + ';">' + money(r.totalRemainingAmount) + '</strong>' + (r.totalPendingSubmitAmount > 0 ? '<br><small style="color:#b45309;">Chờ duyệt: ' + money(r.totalPendingSubmitAmount) + '</small>' : '') + '</td>' +
        '<td>' + (r.latestProofUrl ? renderProofThumbImg(r.latestProofUrl, 100, 'mn-debt-thumb-mini', r.customerName) + '<small>' + Number(r.proofCount || 0) + ' ảnh</small>' : '<small class="mn-muted">Chưa có</small>') + '</td>' +
        '<td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-filter-customer" data-name="' + esc(r.customerName) + '">👁 Xem phiếu</button></td>' +
      '</tr>'
    ).join('');
  }

  function applyDebtCustomerSearch(query) {
    const ws = state.debtWorkspace || {};
    const rows = ws.customerSummaries || [];
    const cqNorm = debtNormStr(query);
    const filtered = cqNorm
      ? rows.filter(r => (r._searchNorm !== undefined ? r._searchNorm : debtNormStr(r.customerName + ' ' + r.customerPhone)).includes(cqNorm))
      : rows;
    const visCap = Number(state.debtCustVisible) || 100;
    const shownCust = cqNorm ? filtered : filtered.slice(0, visCap);
    const cntEl = $('#mn-debt-cust-count');
    if (cntEl) cntEl.textContent = filtered.length + ' / ' + rows.length;
    const tbody = $('#mn-debt-cust-tbody');
    if (tbody) {
      tbody.innerHTML = shownCust.length
        ? renderDebtCustomersRowsHtml(shownCust)
        : '<tr><td colspan="8" class="mn-empty">Không tìm thấy khách hàng nào khớp "' + esc(query) + '".</td></tr>';
    }
    const moreEl = $('#mn-debt-cust-more-wrap');
    if (moreEl) {
      moreEl.innerHTML = (!cqNorm && filtered.length > visCap)
        ? '<button type="button" class="mn-btn mn-outline" data-action="debt-cust-more">Xem thêm khách hàng (còn ' + (filtered.length - visCap) + ')</button>'
        : '';
    }
    announceDebtStatus('Đang hiển thị ' + filtered.length + ' khách hàng' + (cqNorm ? (' khớp "' + query + '"') : ''));
  }

  function renderDebtHandoverCustomersSubtab(ws) {
    const rows = ws.customerSummaries || [];
    const cq = String(state.debtCustQuery || '').trim();
    const cqNorm = debtNormStr(cq);
    const filtered = cqNorm
      ? rows.filter(r => (r._searchNorm !== undefined ? r._searchNorm : debtNormStr(r.customerName + ' ' + r.customerPhone)).includes(cqNorm))
      : rows;
    const visCap = Number(state.debtCustVisible) || 100;
    const shownCust = cqNorm ? filtered : filtered.slice(0, visCap);
    return (
      '<div class="mn-debt-toolbar">' +
        '<div class="mn-debt-toolbar-top">' +
          '<div><h4>Công nợ tổng hợp theo Khách hàng (<span id="mn-debt-cust-count">' + filtered.length + ' / ' + rows.length + '</span>)</h4>' +
            '<p>Tổng hợp toàn bộ phiếu nợ, số tiền đã thu/còn lại, hạn gần nhất và ảnh chứng từ theo từng khách hàng</p></div>' +
          '<div class="mn-row-actions">' +
            '<div class="mn-debt-search-box" style="flex:1 1 220px;min-width:0;">' +
              '<label for="mn-debt-cust-search" class="visually-hidden">Tìm khách hàng công nợ</label>' +
              mnIcon('search', 15) +
              '<input id="mn-debt-cust-search" class="mn-inline-search" type="search" aria-label="Tìm khách hàng công nợ" value="' + esc(cq) + '" placeholder="Tìm tên khách, SĐT…">' +
            '</div>' +
            ((ws.canDispatch || ws.canSelfClaim) ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="debt-scan-modal">' + mnIcon('scan', 14) + 'Quét ảnh danh sách</button>' : '') +
            ((ws.canDispatch || ws.canSelfClaim) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="debt-quick-entry-modal">' + mnIcon('camera', 14) + '+ Nhập nhanh &amp; Ảnh</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="mn-table-wrap" tabindex="0" role="region" aria-label="Công nợ tổng hợp theo khách hàng"><table class="mn-debt-table"><thead><tr>' +
        '<th scope="col">Khách hàng &amp; Liên hệ</th><th scope="col">Số phiếu</th><th scope="col">Quá hạn · Hạn gần nhất</th><th scope="col" style="text-align:right;">Tổng nợ</th><th scope="col" style="text-align:right;">Đã thu</th><th scope="col" style="text-align:right;">Còn phải thu</th><th scope="col">Ảnh CT</th><th scope="col">Thao tác</th>' +
      '</tr></thead><tbody id="mn-debt-cust-tbody">' +
      (shownCust.length
        ? renderDebtCustomersRowsHtml(shownCust)
        : '<tr><td colspan="8" class="mn-empty">Chưa có dữ liệu công nợ theo khách hàng khớp bộ lọc.</td></tr>') +
      '</tbody></table></div>' +
      '<div id="mn-debt-cust-more-wrap" class="mn-actions-row mn-mt-sm" style="justify-content:center;">' +
      (!cqNorm && filtered.length > visCap
        ? '<button type="button" class="mn-btn mn-outline" data-action="debt-cust-more">Xem thêm khách hàng (còn ' + (filtered.length - visCap) + ')</button>'
        : '') +
      '</div>'
    );
  }

  async function renderStaffDebtHandoverTab(p, seq = state.staffLoadSeq, keepCache = false) {
    const ws = await ensureDebtWorkspace(!keepCache);
    if (seq !== state.staffLoadSeq) return;
    syncDebtNavBadge(ws);

    const isMgr = !!ws.canManage;
    const canDispatch = !!ws.canDispatch;
    const canSelfClaim = !!ws.canSelfClaim;
    const isWarehouseOnly = !!ws.isWarehouseOnly;
    const defaultSub = isWarehouseOnly ? 'handover' : 'slips';
    const allowedSubs = isWarehouseOnly
      ? ['handover', 'batches', 'slips', 'customers']
      : (isMgr
          ? ['slips', 'customers', 'batches', 'handover', 'self-claim', 'reconcile', 'scoreboard']
          : (canSelfClaim ? ['slips', 'customers', 'self-claim', 'batches'] : ['slips', 'customers', 'batches']));

    let sub = state.staffSubTabs.debt || defaultSub;
    if (!allowedSubs.includes(sub)) sub = defaultSub;
    state.staffSubTabs.debt = sub;

    // Lazy-load eligibleOrders when entering handover / self-claim subtab
    if ((sub === 'handover' || sub === 'self-claim') && !ws._hasEligibleOrders && (canDispatch || canSelfClaim)) {
      const freshOrdWs = await ensureDebtWorkspace(true, { includeEligibleOrders: true });
      if (seq !== state.staffLoadSeq) return;
      state.debtWorkspace = freshOrdWs;
    }
    rerenderDebtTabInPlace(false);
  }

  // ==================== STAFF TAB 6: CATALOG, PRICING & PROMOTIONS ====================

  async function renderStaffCatalogAdminTab(p, seq = state.staffLoadSeq, keepCache = false) {
    const sub = state.staffSubTabs.cat || 'products';
    const [ws, promo, mediaWs] = await Promise.all([
      ensureCatalogWorkspace(!keepCache),
      sub === 'promotions' ? ensurePromoWorkspace(!keepCache) : Promise.resolve(state.promoWorkspace),
      sub === 'media' ? ensureMediaWorkspace(!keepCache) : Promise.resolve(state.mediaWorkspace)
    ]);
    if (seq !== state.staffLoadSeq) return;
    const cats = ws.categories || [], units = ws.units || [], prods = ws.products || [], pls = ws.priceLists || [], plItems = ws.priceListItems || [], taxes = ws.taxRules || [], fees = ws.deliveryFeeRules || [], zm = ws.zoneMap || [];
    const catById = {}; cats.forEach(c => { catById[c.categoryId] = c; });
    const unitById = {}; units.forEach(u => { unitById[u.unitId] = u; });
    const prodById = {}; prods.forEach(pr => { prodById[pr.productId] = pr; });
    const plById = {}; pls.forEach(pl => { plById[pl.priceListId] = pl; });

    let bodyHtml = '';
    if (sub === 'products') {
      const pq = state.adminFilters.prod || '';
      const fProds = prods.filter(pr => filterMatch([pr.sku, pr.barcode, pr.productName, pr.brand, pr.material].join(' '), pq));
      bodyHtml =
        '<div class="mn-panel-title"><h4>Sản phẩm (' + fProds.length + ' / ' + prods.length + ')</h4>' +
          '<div class="mn-row-actions">' +
            '<input id="mn-cat-prod-search" class="mn-inline-search" type="search" value="' + esc(pq) + '" placeholder="Tìm SKU, tên sản phẩm…">' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-bulk-product-modal">📥 Nhập SP + Giá + Ảnh (Excel)</button>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="staff-subtab" data-group="cat" data-subtab="media">🖼 Thư viện Drive</button>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-export-products-csv">📥 Xuất CSV</button>' +
            '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="cat-prod-modal">+ Thêm sản phẩm</button>' +
          '</div>' +
        '</div>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Ảnh · SKU · Tên sản phẩm</th><th>Danh mục · ĐVT</th><th>Thông số · Quy cách · Mô tả</th><th>Giá theo ĐVT</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
        fProds.map(pr => {
          const nextSt = pr.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
          const dims = (pr.lengthMm || pr.widthMm || pr.heightMm) ? [pr.lengthMm || '?', pr.widthMm || '?', pr.heightMm || '?'].join('×') + 'mm' : '';
          const packStr = pr.packaging && pr.packaging.formula ? pr.packaging.formula : '';
          const carton = (packStr || (pr.cartonQuantity ? pr.cartonQuantity + ' sp/thùng' : '')) + (pr.cartonWeightKg ? ' (' + pr.cartonWeightKg + 'kg)' : '');
          const thumb = fastImageUrl(pr.mainImageUrl, 120) || safeImageUrl(pr.mainImageUrl);
          const thumbHtml = thumb
            ? '<img class="mn-thumb-sm" loading="lazy" decoding="async" width="38" height="38" src="' + esc(thumb) + '" alt="' + esc(pr.sku) + '">'
            : '<span class="mn-thumb-fallback">NO IMG</span>';
          let galCnt = 0;
          if (pr.galleryJson) {
            try { const gArr = JSON.parse(pr.galleryJson); if (Array.isArray(gArr)) galCnt = gArr.filter(Boolean).length; } catch (_) { galCnt = pr.galleryJson.split(/[\r\n,;]+/).filter(s => s.trim()).length; }
          }
          const hasSpecs = Boolean(pr.specificationsJson && String(pr.specificationsJson).trim() && String(pr.specificationsJson).trim() !== '{}');
          const uOpts = Array.isArray(pr.unitOptions) ? pr.unitOptions.filter(o => o.unitPrice != null) : [];
          const unitPriceSummary = uOpts.length
            ? uOpts.map(o => '<div><strong>' + esc(o.unitName) + ':</strong> ' + money(o.unitPrice) + (o.isDerived ? ' <small class="mn-muted">(~)</small>' : '') + '</div>').join('')
            : (pr.refPrice != null ? '<strong>' + money(pr.refPrice) + '</strong>' : '<small class="mn-muted">Chưa gán</small>');
          return (
            '<tr><td><div class="mn-prod-cell">' + thumbHtml + '<div><strong>' + esc(pr.sku) + '</strong>' + (pr.barcode ? ' <small class="mn-muted">' + esc(pr.barcode) + '</small>' : '') + (pr.isFeatured ? ' <span class="mn-pill">Nổi bật</span>' : '') + (galCnt ? ' <span class="mn-sku-pill">+' + galCnt + ' ảnh</span>' : '') + (hasSpecs ? ' <span class="mn-sku-pill">JSON</span>' : '') + '<br><span>' + esc(pr.productName) + '</span></div></div></td>' +
            '<td>' + esc((catById[pr.categoryId] && catById[pr.categoryId].categoryName) || '—') + '<br><small>' + esc((unitById[pr.unitId] && unitById[pr.unitId].unitName) || '—') + '</small></td>' +
            '<td><small>' + ([pr.weightGram ? pr.weightGram + 'g' : '', pr.volumeMl ? pr.volumeMl + 'ml' : '', dims, carton, pr.brand, pr.material].filter(Boolean).join(' · ') || '—') + '</small>' + (pr.description ? '<br><small class="mn-muted">' + esc(String(pr.description).slice(0, 70)) + (String(pr.description).length > 70 ? '…' : '') + '</small>' : '') + '</td>' +
            '<td>' + unitPriceSummary + '</td>' +
            '<td>' + statusBadge(pr.status) + (pr.updatedAt ? '<br><small>' + esc(shortDate(pr.updatedAt)) + '</small>' : '') + '</td>' +
            '<td><div class="mn-row-actions">' +
              (pr.status === 'ACTIVE' ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-pack-price-modal" data-id="' + esc(pr.productId) + '">📦 Quy cách · Giá</button>' : '') +
              (pr.status === 'ACTIVE' ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-prod-modal" data-id="' + esc(pr.productId) + '">Sửa</button>' : '') +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-toggle-status" data-table="Products" data-id="' + esc(pr.productId) + '" data-next="' + nextSt + '">' + (nextSt === 'INACTIVE' ? 'Ngừng' : 'Kích hoạt') + '</button>' +
            '</div></td></tr>'
          );
        }).join('') + '</tbody></table></div>';
    } else if (sub === 'taxo') {
      const catTree = [];
      const visitedCats = new Set();
      function walkCatTree(parentId, depth) {
        cats.filter(c => String(c.parentCategoryId || '') === String(parentId || ''))
          .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0) || String(a.categoryName || '').localeCompare(String(b.categoryName || ''), 'vi'))
          .forEach(c => {
            if (visitedCats.has(String(c.categoryId))) return;
            visitedCats.add(String(c.categoryId));
            catTree.push({ c, depth });
            walkCatTree(c.categoryId, depth + 1);
          });
      }
      walkCatTree('', 0);
      cats.forEach(c => { if (!visitedCats.has(String(c.categoryId))) catTree.push({ c, depth: 0 }); });
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<div>' +
            '<div class="mn-panel-title"><h4>Danh mục (' + cats.length + ')</h4>' +
              '<div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-bulk-category-modal">📥 Nhập hàng loạt (Excel)</button>' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-export-categories-csv">📥 Xuất CSV</button>' +
                '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="cat-category-modal">+ Thêm danh mục</button>' +
              '</div>' +
            '</div>' +
            '<div class="mn-table-wrap"><table><thead><tr><th>Cây danh mục</th><th>Mô tả danh mục (đồng bộ Customer)</th><th>Cha · Thứ tự</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            catTree.map(({ c, depth }) => {
              const nextSt = c.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
              const par = c.parentCategoryId && catById[c.parentCategoryId];
              const indent = depth ? '<span class="mn-muted">' + '&nbsp;&nbsp;&nbsp;'.repeat(depth) + '↳ </span>' : '';
              return '<tr><td>' + indent + '<strong>' + esc(c.categoryCode) + '</strong> · ' + esc(c.categoryName) + (c.imageUrl ? ' <span title="Có ảnh">🖼</span>' : '') + '</td>' +
                '<td><small class="mn-muted" title="' + esc(c.description || '') + '">' + esc(c.description || '—') + '</small></td>' +
                '<td><small>' + (par ? esc(par.categoryCode) : 'Gốc') + ' · #' + Number(c.sortOrder || 0) + '</small></td>' +
                '<td>' + statusBadge(c.status) + '</td><td><div class="mn-row-actions">' +
                (c.status === 'ACTIVE' ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-category-modal" data-id="' + esc(c.categoryId) + '">Sửa</button>' : '') +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-toggle-status" data-table="Categories" data-id="' + esc(c.categoryId) + '" data-next="' + nextSt + '">' + (nextSt === 'INACTIVE' ? 'Ngừng' : 'Bật') + '</button>' +
              '</div></td></tr>';
            }).join('') + '</tbody></table></div>' +
          '</div>' +
          '<div>' +
            '<div class="mn-panel-title"><h4>Đơn vị tính (' + units.length + ')</h4>' +
              '<div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-bulk-unit-modal">📥 Nhập ĐVT (Excel)</button>' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-export-units-csv">📥 Xuất CSV</button>' +
                '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="cat-unit-modal">+ Thêm đơn vị</button>' +
              '</div>' +
            '</div>' +
            '<div class="mn-table-wrap"><table><thead><tr><th>Mã · Tên</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            units.map(u => {
              const nextSt = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
              return '<tr><td><strong>' + esc(u.unitCode) + '</strong> · ' + esc(u.unitName) + '</td><td>' + statusBadge(u.status) + '</td><td><div class="mn-row-actions">' +
                (u.status === 'ACTIVE' ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-unit-modal" data-id="' + esc(u.unitId) + '">Sửa</button>' : '') +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-toggle-status" data-table="Units" data-id="' + esc(u.unitId) + '" data-next="' + nextSt + '">' + (nextSt === 'INACTIVE' ? 'Ngừng' : 'Bật') + '</button>' +
              '</div></td></tr>';
            }).join('') + '</tbody></table></div>' +
          '</div>' +
        '</div>';
    } else if (sub === 'pricing') {
      const actPls = pls.filter(l => l.status === 'ACTIVE'), actProds = prods.filter(x => x.status === 'ACTIVE'), actUnits = units.filter(u => u.status === 'ACTIVE');
      const prq = state.adminFilters.price || '';
      const selPlId = state.priceBatchListId || (actPls[0] && actPls[0].priceListId) || '';
      const fItems = plItems.filter(it => {
        const pl = plById[it.priceListId] || {}, pr = prodById[it.productId] || {};
        return filterMatch([pl.priceListCode, pl.priceListName, pr.sku, pr.productName].join(' '), prq);
      });
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="catalog-create-pricelist">' +
            '<h4 class="mn-span-2">Tạo Bảng giá mới</h4>' +
            '<label>Mã bảng giá<input name="price_list_code" required placeholder="PL-RETAIL"></label>' +
            '<label>Tên bảng giá<input name="price_list_name" required></label>' +
            '<label>Nhóm khách<select name="customer_type"><option value="">Tất cả</option><option value="RETAIL">RETAIL</option><option value="WHOLESALE">WHOLESALE</option><option value="AGENT">AGENT</option><option value="HORECA">HORECA</option><option value="COLLABORATOR">COLLABORATOR</option><option value="MEMBER">MEMBER</option></select></label>' +
            '<label>Độ ưu tiên<input name="priority" type="number" value="10"></label>' +
            '<label>Hiệu lực từ (ISO)<input name="valid_from" value="2026-01-01T00:00:00Z" required></label>' +
            '<label>Hiệu lực đến (ISO)<input name="valid_to" placeholder="Để trống nếu vô thời hạn"></label>' +
            '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo bảng giá</button>' +
          '</form>' +
          '<form class="mn-form-grid" data-form="catalog-create-pricelist-item">' +
            '<h4 class="mn-span-2">Gán đơn giá mới theo bậc số lượng</h4>' +
            '<label>Bảng giá<select name="price_list_id" required>' + optHtml(actPls, 'priceListId', l => l.priceListCode + ' · ' + l.priceListName, selPlId) + '</select></label>' +
            '<label>Sản phẩm<select name="product_id" required>' + optHtml(actProds, 'productId', x => x.sku + ' · ' + x.productName) + '</select></label>' +
            '<label>Đơn vị<select name="unit_id" required>' + optHtml(actUnits, 'unitId', u => u.unitCode + ' · ' + u.unitName) + '</select></label>' +
            '<label>Đơn giá (VND)<input name="unit_price" type="number" min="0" step="1" required></label>' +
            '<label>SL tối thiểu<input name="min_quantity" type="number" min="1" step="0.001" value="1"></label>' +
            '<label>SL tối đa (trống = không giới hạn)<input name="max_quantity" type="number" min="1" step="0.001"></label>' +
            '<label>Từ ngày (ISO)<input name="valid_from" placeholder="Mặc định theo bảng giá"></label>' +
            '<label>Đến ngày (ISO)<input name="valid_to" placeholder="Mặc định theo bảng giá"></label>' +
            '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu đơn giá</button>' +
          '</form>' +
        '</div>' +
        '<h4 class="mn-mt">Bảng giá hiện có (' + pls.length + ')</h4>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Mã bảng giá</th><th>Tên bảng giá</th><th>Nhóm khách · Tiền tệ</th><th>Ưu tiên</th><th>Hiệu lực</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
        pls.map(pl => {
          const nextSt = pl.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
          return '<tr><td><strong>' + esc(pl.priceListCode) + '</strong></td><td>' + esc(pl.priceListName) + '</td><td>' + esc(pl.customerType || 'Tất cả') + ' · ' + esc(pl.currency || 'VND') + '</td><td>' + Number(pl.priority || 0) + '</td><td><small>' + esc(shortDate(pl.validFrom)) + (pl.validTo ? ' → ' + esc(shortDate(pl.validTo)) : ' → Vô hạn') + '</small></td><td>' + statusBadge(pl.status) + '</td><td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-toggle-status" data-table="PriceLists" data-id="' + esc(pl.priceListId) + '" data-next="' + nextSt + '">' + (nextSt === 'INACTIVE' ? 'Ngừng' : 'Bật') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="mn-panel-title mn-mt"><h4>Bảng chi tiết đơn giá (' + fItems.length + ' / ' + plItems.length + ')</h4>' +
          '<div class="mn-row-actions">' +
            '<input id="mn-cat-price-search" class="mn-inline-search" type="search" value="' + esc(prq) + '" placeholder="Lọc bảng giá / SKU / SP…">' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-pack-price-modal">📦 Cài giá Cái / Hộp / Lố / Thùng</button>' +
            '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="cat-bulk-price-modal">📥 Nhập / Sửa giá hàng loạt (Excel)</button>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-export-pricing-csv">📥 Xuất CSV</button>' +
          '</div>' +
        '</div>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Bảng giá</th><th>Sản phẩm</th><th>Khoảng SL · Hiệu lực</th><th>Đơn giá</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
        fItems.map(it => {
          const pl = plById[it.priceListId] || {}, pr = prodById[it.productId] || {}, un = unitById[it.unitId] || {};
          const nextSt = it.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
          return '<tr><td><strong>' + esc(pl.priceListCode || '') + '</strong></td><td>' +
            '<button type="button" class="mn-link" data-action="cat-prod-modal" data-id="' + esc(pr.productId || '') + '">' + esc((pr.sku || '') + ' · ' + (pr.productName || '')) + '</button> (' + esc(un.unitName || '') + ')</td>' +
            '<td>' + (it.minQuantity || 1) + (it.maxQuantity ? '–' + it.maxQuantity : '+') + (it.validFrom || it.validTo ? '<br><small>' + esc(shortDate(it.validFrom)) + '–' + esc(shortDate(it.validTo)) + '</small>' : '') + '</td><td><strong>' + money(it.unitPrice) + '</strong></td><td>' + statusBadge(it.status) + '</td>' +
            '<td><div class="mn-row-actions">' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-pli-edit-modal" data-id="' + esc(it.priceItemId) + '">Sửa giá</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-toggle-status" data-table="PriceListItems" data-id="' + esc(it.priceItemId) + '" data-next="' + nextSt + '">' + (nextSt === 'INACTIVE' ? 'Ngừng' : 'Bật') + '</button>' +
            '</div></td></tr>';
        }).join('') + '</tbody></table></div>';
    } else if (sub === 'rules') {
      const actProds = prods.filter(x => x.status === 'ACTIVE');
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="catalog-create-tax-rule">' +
            '<h4 class="mn-span-2">Tạo Quy tắc VAT</h4>' +
            '<label>Tên quy tắc<input name="rule_name" required placeholder="VAT 8%"></label>' +
            '<label>Nhóm khách<select name="customer_type"><option value="">Tất cả nhóm (chọn SP bên dưới)</option><option value="RETAIL" selected>RETAIL</option><option value="WHOLESALE">WHOLESALE</option><option value="AGENT">AGENT</option><option value="HORECA">HORECA</option><option value="COLLABORATOR">COLLABORATOR</option><option value="MEMBER">MEMBER</option></select></label>' +
            '<label>Sản phẩm riêng (tùy chọn)<select name="product_id"><option value="">Mọi sản phẩm</option>' + optHtml(actProds, 'productId', x => x.sku + ' · ' + x.productName) + '</select></label>' +
            '<label>Thuế suất (%)<input name="tax_rate" type="number" min="0" max="100" step="0.1" value="8" required></label>' +
            '<label>Độ ưu tiên<input name="priority" type="number" value="10"></label>' +
            '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="tax_included" value="1"> Giá niêm yết đã gồm VAT</label>' +
            '<label>Hiệu lực từ (ISO)<input name="valid_from" value="2026-01-01T00:00:00Z" required></label>' +
            '<label>Hiệu lực đến (ISO)<input name="valid_to" placeholder="Tùy chọn"></label>' +
            '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo VAT</button>' +
          '</form>' +
          '<form class="mn-form-grid" data-form="catalog-create-fee-rule">' +
            '<h4 class="mn-span-2">Tạo Quy tắc Phí giao</h4>' +
            '<label>Tên quy tắc<input name="rule_name" required placeholder="Giao nội thành"></label>' +
            '<label>Loại giao<select name="delivery_type"><option value="STANDARD">STANDARD</option><option value="EXPRESS">EXPRESS</option><option value="PICKUP">PICKUP</option></select></label>' +
            '<label>Mã vùng<input name="zone_code" placeholder="HCM_INNER"></label>' +
            '<label>Độ ưu tiên<input name="priority" type="number" value="10"></label>' +
            '<label>Phí cơ bản (VND)<input name="base_fee" type="number" min="0" step="1" value="30000" required></label>' +
            '<label>Phí/km (tùy chọn)<input name="fee_per_km" type="number" min="0" step="1"></label>' +
            '<label>Phí tối thiểu (VND)<input name="min_fee" type="number" min="0" step="1"></label>' +
            '<label>Miễn phí từ (VND)<input name="free_shipping_threshold" type="number" min="0" step="1" value="2000000"></label>' +
            '<label>Hiệu lực từ (ISO)<input name="valid_from" value="2026-01-01T00:00:00Z" required></label>' +
            '<label>Hiệu lực đến (ISO)<input name="valid_to" placeholder="Tùy chọn"></label>' +
            '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo phí giao</button>' +
          '</form>' +
        '</div>' +
        '<form class="mn-form-grid mn-mt" data-form="catalog-set-zone-map">' +
          '<h4 class="mn-span-2">Thêm / Cập nhật Bản đồ vùng giao (tự gộp vào bảng bên dưới, không ghi đè mất vùng cũ)</h4>' +
          '<label>Tỉnh / Thành<input name="province" required placeholder="TP.HCM"></label>' +
          '<label>Quận / Huyện<input name="district" placeholder="Quận 6"></label>' +
          '<label>Phường / Xã<input name="ward" placeholder="Tùy chọn"></label>' +
          '<label>Mã vùng<input name="zone_code" required placeholder="HCM_INNER"></label>' +
          '<button class="mn-btn mn-outline mn-span-2" type="submit">Lưu vào bản đồ vùng</button>' +
        '</form>' +
        '<h4 class="mn-mt">Bản đồ vùng giao hiện tại (' + zm.length + ')</h4>' +
        (zm.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Tỉnh / Thành</th><th>Quận / Huyện</th><th>Phường / Xã</th><th>Mã vùng</th><th>Thao tác</th></tr></thead><tbody>' +
            zm.map((r, idx) =>
              '<tr><td>' + esc(r.province) + '</td><td>' + esc(r.district || '—') + '</td><td>' + esc(r.ward || '—') + '</td><td><strong>' + esc(r.zone_code) + '</strong></td>' +
              '<td><button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="cat-zone-remove" data-index="' + idx + '">Xóa</button></td></tr>'
            ).join('') + '</tbody></table></div>'
          : '<p class="mn-muted">Chưa cấu hình bản đồ vùng giao nào.</p>') +
        '<h4 class="mn-mt">Quy tắc VAT (' + taxes.length + ') &amp; Phí giao (' + fees.length + ')</h4>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Loại</th><th>Quy tắc · Ưu tiên</th><th>Chi tiết · Hiệu lực</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
        taxes.map(t => {
          const nextSt = t.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
          const pr = t.productId && prodById[t.productId];
          return '<tr><td>VAT</td><td>' + esc(t.ruleName) + '<br><small>Prio #' + Number(t.priority || 0) + '</small></td><td>' + esc(t.customerType || 'Mọi nhóm') + (pr ? ' · ' + esc(pr.sku) : '') + ' · <strong>' + Number(t.taxRate) + '%</strong>' + (t.taxIncluded ? ' (Đã gồm VAT)' : '') + '<br><small>' + esc(shortDate(t.validFrom)) + (t.validTo ? ' → ' + esc(shortDate(t.validTo)) : ' → Vô hạn') + '</small></td><td>' + statusBadge(t.status) + '</td>' +
            '<td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-toggle-status" data-table="TaxRules" data-id="' + esc(t.taxRuleId) + '" data-next="' + nextSt + '">' + (nextSt === 'INACTIVE' ? 'Ngừng' : 'Bật') + '</button></td></tr>';
        }).concat(fees.map(f => {
          const nextSt = f.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
          const distStr = (f.minDistanceKm !== '' || f.maxDistanceKm !== '') ? (' · ' + (f.minDistanceKm !== '' ? f.minDistanceKm : 0) + '–' + (f.maxDistanceKm !== '' ? f.maxDistanceKm : '∞') + 'km') : '';
          return '<tr><td>Phí giao</td><td>' + esc(f.ruleName) + '<br><small>Prio #' + Number(f.priority || 0) + '</small></td><td>' + esc(f.deliveryType + ' · ' + (f.zoneCode || 'Toàn quốc')) + distStr + ' · Base <strong>' + money(f.baseFee) + '</strong>' + (f.feePerKm !== '' ? ' +' + money(f.feePerKm) + '/km' : '') + (f.minFee !== '' ? ' · Min ' + money(f.minFee) : '') + (f.freeShippingThreshold !== '' ? ' · Free từ ' + money(f.freeShippingThreshold) : '') + '<br><small>' + esc(shortDate(f.validFrom)) + (f.validTo ? ' → ' + esc(shortDate(f.validTo)) : ' → Vô hạn') + (f.surchargeJson ? ' · Phụ phí: ' + esc(f.surchargeJson) : '') + '</small></td><td>' + statusBadge(f.status) + '</td>' +
            '<td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-toggle-status" data-table="DeliveryFeeRules" data-id="' + esc(f.feeRuleId) + '" data-next="' + nextSt + '">' + (nextSt === 'INACTIVE' ? 'Ngừng' : 'Bật') + '</button></td></tr>';
        })).join('') + '</tbody></table></div>';
    } else if (sub === 'media') {
      const mw = mediaWs || { config: {}, stats: {}, missingImageProducts: [], missingImageCategories: [], items: [] };
      const mCfg = mw.config || {};
      const mItems = mw.items || [];
      const missP = mw.missingImageProducts || [];
      const missC = mw.missingImageCategories || [];
      const mq = state.adminFilters.media || '';
      const fMedia = mItems.filter(it => filterMatch([it.fileName, it.storageFileId, (it.boundEntities || []).map(b => b.code + ' ' + b.name).join(' ')].join(' '), mq));
      const scopes = ['', 'products', 'categories', 'promotions', 'proofs'];
      bodyHtml =
        '<div class="mn-address">' +
          '<div class="mn-panel-title"><h4>Kho Ảnh Google Drive · ' + esc(mCfg.rootFolderName || 'LotusGlass_Media') + '</h4>' +
            '<div class="mn-row-actions">' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="media-auto-match">⚡ Tự khớp tên tệp ↔ SKU / DM</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="media-export-manifest">📦 Xuất Manifest R2/S3 JSON</button>' +
            '</div>' +
          '</div>' +
          '<p style="font-size:12px;margin:4px 0 8px;">Root Drive ID: <code>' + esc(mCfg.rootFolderId || 'Chưa cấu hình (sẽ tự tạo thư mục LotusGlass_Media)') + '</code> · CDN chuẩn: <code>lh3.googleusercontent.com/d/{id}=w{W}-rw</code> · Thiếu ảnh: <strong>' + missP.length + ' SP</strong>, <strong>' + missC.length + ' DM</strong></p>' +
          (staffHasRole('ADMIN')
            ? '<form class="mn-form-grid" data-form="media-configure-folder">' +
                '<label>Root Folder ID (để trống = tự tạo LotusGlass_Media)<input name="root_folder_id" value="' + esc(mCfg.rootFolderId || '') + '" placeholder="Drive Folder ID…"></label>' +
                '<button class="mn-btn mn-outline" type="submit">Khởi tạo / Gắn cây thư mục Drive</button>' +
              '</form>'
            : '') +
        '</div>' +
        '<div class="mn-panel-grid mn-mt-sm">' +
          '<div class="mn-address">' +
            '<h4>Tải ảnh trực tiếp lên Drive (tự nén WebP siêu nhẹ)</h4>' +
            '<div class="mn-form-grid">' +
              '<label>Thư mục<select id="mn-media-upload-scope"><option value="products">products (Sản phẩm)</option><option value="categories">categories (Danh mục)</option><option value="promotions">promotions (Khuyến mãi)</option></select></label>' +
              '<label>Gắn vào SP (tùy chọn)<select id="mn-media-upload-prod"><option value="">-- Tự khớp theo tên tệp --</option>' + optHtml(prods.filter(x => x.status === 'ACTIVE'), 'productId', x => x.sku + ' · ' + x.productName) + '</select></label>' +
            '</div>' +
            '<label class="mn-dropzone mn-mt-sm" id="mn-media-dropzone" style="display:block;">' +
              '<strong>📤 Chọn hoặc kéo thả nhiều ảnh WebP / JPG / PNG vào đây</strong><br><small>Ảnh tự nén ≤1000px WebP &amp; chia mảnh an toàn qua Worker</small>' +
              '<input id="mn-media-file-input" type="file" accept="image/*" multiple style="display:none;">' +
            '</label>' +
          '</div>' +
          '<form class="mn-form-grid" data-form="media-batch-link">' +
            '<h4 class="mn-span-2">Đăng ký nhanh Link / File ID Google Drive có sẵn</h4>' +
            ioTemplateBarHtml('media', 'mn-media-link-text') +
            '<label class="mn-span-2">Dán danh sách (<code>Link_Drive_Hoặc_ID [&lt;Tab&gt; SKU_Hoặc_MãDM &lt;Tab&gt; MAIN|GALLERY]</code>)<textarea id="mn-media-link-text" name="raw" class="mn-bulk-textarea" required placeholder="https://drive.google.com/file/d/1ABC.../view\tLG-CUP-350\tMAIN"></textarea></label>' +
            '<label>Thư mục<select name="scope"><option value="products">products</option><option value="categories">categories</option><option value="promotions">promotions</option></select></label>' +
            '<button class="mn-btn mn-primary" type="submit">Đăng ký &amp; Chuẩn hóa CDN</button>' +
          '</form>' +
        '</div>' +
        (missP.length || missC.length
          ? '<details class="mn-register-box mn-mt-sm"><summary>⚠️ Danh sách thiếu ảnh (' + missP.length + ' SP · ' + missC.length + ' DM)</summary>' +
              '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">' +
                missP.slice(0, 30).map(mp => '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-prod-modal" data-id="' + esc(mp.productId) + '">' + esc(mp.sku + ' · ' + mp.productName) + '</button>').join('') +
                missC.slice(0, 20).map(mc => '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-category-modal" data-id="' + esc(mc.categoryId) + '">DM: ' + esc(mc.categoryCode) + '</button>').join('') +
              '</div></details>'
          : '') +
        '<div class="mn-panel-title mn-mt-sm">' +
          '<h4>Tài sản Media (' + fMedia.length + ' / ' + mItems.length + ')</h4>' +
          '<div class="mn-row-actions">' +
            scopes.map(sc => '<button type="button" class="mn-chip-sm' + (state.mediaScopeFilter === sc ? ' active' : '') + '" data-action="media-scope" data-scope="' + esc(sc) + '">' + (sc || 'Tất cả') + '</button>').join('') +
            '<button type="button" class="mn-chip-sm' + (state.mediaUnlinkedOnly ? ' active' : '') + '" data-action="media-unlinked-toggle">Chưa gắn SP</button>' +
            '<input id="mn-cat-media-search" class="mn-inline-search" type="search" value="' + esc(mq) + '" placeholder="Tìm tên tệp, SKU, Drive ID…">' +
          '</div>' +
        '</div>' +
        (fMedia.length
          ? '<div class="mn-media-grid">' + fMedia.map(it => {
              const binds = (it.boundEntities || []).map(b => '<span class="mn-sku-pill">' + esc(b.code + ' (' + b.role + ')') + '</span>').join(' ');
              const pUrl = fastImageUrl(it.fileUrl || it.storageFileId, 320) || safeImageUrl(it.fileUrl);
              return '<article class="mn-media-card">' +
                '<img class="mn-media-preview" loading="lazy" decoding="async" src="' + esc(pUrl) + '" alt="' + esc(it.fileName) + '">' +
                '<strong style="word-break:break-all;">' + esc(it.fileName) + '</strong>' +
                '<small class="mn-muted">' + esc(it.storageProvider) + (it.fileSizeBytes ? ' · ' + Math.round(it.fileSizeBytes / 1024) + ' KB' : '') + '</small>' +
                '<div>' + (binds || '<small class="mn-muted">Chưa gắn thực thể</small>') + '</div>' +
                '<div class="mn-row-actions">' +
                  '<select class="mn-media-bind-sel" style="max-width:110px;font-size:11px;min-height:28px;" data-file-id="' + esc(it.fileId) + '">' +
                    '<option value="">Gắn vào SP…</option>' +
                    prods.filter(x => x.status === 'ACTIVE').map(x => '<option value="PRODUCT:' + esc(x.productId) + '">' + esc(x.sku) + '</option>').join('') +
                    cats.filter(c => c.status === 'ACTIVE').map(c => '<option value="CATEGORY:' + esc(c.categoryId) + '">DM: ' + esc(c.categoryCode) + '</option>').join('') +
                  '</select>' +
                  '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="media-quick-bind" data-id="' + esc(it.fileId) + '">Gắn</button>' +
                '</div>' +
              '</article>';
            }).join('') + '</div>'
          : '<p class="mn-empty">Chưa có tệp ảnh nào trong kho Media Drive.</p>');
    } else {
      const notices = (promo && promo.notices) || [], camps = (promo && promo.campaigns) || [], windows = (promo && promo.windows) || [], rules = (promo && promo.rules) || [], benefits = (promo && promo.benefits) || [], evals = (promo && promo.evaluations) || [];
      const ruleProds = (promo && promo.ruleProducts) || [], stackRules = (promo && promo.stackingRules) || [], audRules = (promo && promo.audienceRules) || [], dispatches = (promo && promo.dispatches) || [], claims = (promo && promo.claims) || [], loyProgs = (promo && promo.loyaltyPrograms) || [];
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="promo-create-notice">' +
            '<h4 class="mn-span-2">1. Đăng ký thông báo nguồn khuyến mãi</h4>' +
            '<label>Mã thông báo<input name="notice_code" required placeholder="TB-2026-12"></label>' +
            '<label>Đơn vị ban hành<input name="issuer_name" required value="Lotus Glass HQ"></label>' +
            '<label>Thương hiệu<input name="brand_name" value="Lotus Glass"></label>' +
            '<label>Ngày ban hành<input name="notice_date" type="date"></label>' +
            '<label>Định dạng nguồn<select name="source_format"><option value="TEXT">TEXT</option><option value="PDF">PDF</option><option value="IMAGE">IMAGE</option><option value="EMAIL">EMAIL</option><option value="ZALO">ZALO</option></select></label>' +
            '<label>SHA-256 (tùy chọn, 64 hex)<input name="source_checksum" placeholder="Mặc định 000…"></label>' +
            '<label class="mn-span-2">Tiêu đề<input name="notice_title" required></label>' +
            '<label class="mn-span-2">Trích yếu điều khoản nguồn<textarea name="transcription_text" rows="2" required></textarea></label>' +
            '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo thông báo</button>' +
          '</form>' +
          '<form class="mn-form-grid" data-form="promo-create-campaign">' +
            '<h4 class="mn-span-2">2. Tạo Chiến dịch khuyến mãi (từ TB đã duyệt)</h4>' +
            '<label>Thông báo đã duyệt<select name="notice_id" required>' + optHtml(notices.filter(n => n.reviewStatus === 'APPROVED'), 'noticeId', n => n.noticeCode + ' · ' + n.noticeTitle) + '</select></label>' +
            '<label>Mã chiến dịch<input name="campaign_code" required placeholder="KM-2026"></label>' +
            '<label>Tên chiến dịch<input name="campaign_name" required></label>' +
            '<label>Loại<select name="campaign_type"><option value="SEASONAL">SEASONAL</option><option value="ORDER_BUNDLE">ORDER_BUNDLE</option><option value="HORECA">HORECA</option><option value="FLASH_SALE">FLASH_SALE</option><option value="MEGA_LIVE">MEGA_LIVE</option><option value="LOYALTY_MULTIPLIER">LOYALTY_MULTIPLIER</option><option value="OTHER">OTHER</option></select></label>' +
            '<label>Cộng dồn<select name="stacking_mode"><option value="EXCLUSIVE">EXCLUSIVE</option><option value="ALLOW_LIST_ONLY">ALLOW_LIST_ONLY</option><option value="ALLOW_ALL">ALLOW_ALL</option><option value="UNCONFIRMED">UNCONFIRMED</option></select></label>' +
            '<label>Hoàn thiện<select name="source_rule_completeness"><option value="COMPLETE">COMPLETE</option><option value="PARTIAL">PARTIAL</option><option value="MISSING_REFERENCES">MISSING_REFERENCES</option></select></label>' +
            '<label>Độ ưu tiên<input name="campaign_priority" type="number" value="10"></label>' +
            '<label>Đối tượng áp dụng<input name="audience_summary" placeholder="VD: Đại lý & HORECA"></label>' +
            '<label class="mn-span-2">Mô tả chiến dịch<input name="campaign_description"></label>' +
            '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo chiến dịch</button>' +
          '</form>' +
        '</div>' +
        '<h4 class="mn-mt">Thông báo nguồn (' + notices.length + ')</h4>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Mã (v) · Tiêu đề</th><th>Đơn vị · Brand · Định dạng</th><th>Trích yếu &amp; Ghi chú rà soát</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
        notices.map(n =>
          '<tr><td><strong>' + esc(n.noticeCode) + '</strong> (v' + Number(n.noticeVersion || 1) + ')<br>' + esc(n.noticeTitle) + '</td><td>' + esc(n.issuerName) + (n.brandName ? ' · ' + esc(n.brandName) : '') + '<br><small>' + esc(n.sourceFormat || '') + (n.noticeDate ? ' · ' + esc(n.noticeDate) : '') + (n.sourceFileId ? ' · File: ' + esc(n.sourceFileId) : '') + '</small></td>' +
          '<td>' + (n.transcriptionText ? '<details><summary style="font-size:12px;cursor:pointer;">Xem nội dung (' + n.transcriptionText.length + ' ký tự)</summary><p style="font-size:12px;margin:4px 0;">' + esc(n.transcriptionText) + '</p></details>' : '—') + (n.reviewNotes ? '<small class="mn-muted">Duyệt: ' + esc(n.reviewNotes) + (n.reviewedAt ? ' (' + esc(shortDate(n.reviewedAt)) + ')' : '') + '</small>' : '') + '</td>' +
          '<td>' + statusBadge(n.reviewStatus) + '</td>' +
          '<td>' + (['RECEIVED', 'TRANSCRIBED', 'NEEDS_REVIEW'].includes(n.reviewStatus)
            ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="promo-review-notice" data-id="' + esc(n.noticeId) + '" data-decision="APPROVE">✓ Duyệt TB</button> ' +
              '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="promo-review-notice" data-id="' + esc(n.noticeId) + '" data-decision="REJECT">Từ chối</button>'
            : '—') + '</td></tr>'
        ).join('') + '</tbody></table></div>' +
        '<h4 class="mn-mt">Chiến dịch khuyến mãi (' + camps.length + ')</h4>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Mã (v) · Tên · Đối tượng</th><th>Loại · Cộng dồn · Prio · Khung giờ</th><th>Hoàn thiện · Duyệt · Ghi chú</th><th>Trạng thái</th><th>Thao tác nhanh</th></tr></thead><tbody>' +
        camps.map(c => {
          const cWins = windows.filter(w => String(w.campaignId) === String(c.campaignId));
          return '<tr><td><strong>' + esc(c.campaignCode) + '</strong> (v' + Number(c.campaignVersion || 1) + ') · ' + esc(c.campaignName) + (c.audienceSummary ? '<br><small>' + esc(c.audienceSummary) + '</small>' : '') + (c.issuerProgramCode ? '<br><small>CT phát hành: ' + esc(c.issuerProgramCode) + '</small>' : '') + '</td>' +
            '<td>' + esc(c.campaignType) + ' · ' + esc(c.stackingMode) + ' · Prio #' + Number(c.campaignPriority || 0) + '<br><small>' + (cWins.length ? cWins.map(w => w.windowType + ' [' + esc(w.timezone || 'Asia/Ho_Chi_Minh') + ']: ' + shortDate(w.startsAt) + ' → ' + shortDate(w.endsAt) + (w.isHardDeadline ? ' (Hard)' : '') + (w.deadlineNote ? ' — ' + w.deadlineNote : '')).join('; ') : 'Chưa có khung giờ') + '</small></td>' +
            '<td>' + statusBadge(c.sourceRuleCompleteness || '') + (c.approvedAt ? '<br><small>Duyệt: ' + esc(shortDate(c.approvedAt)) + '</small>' : '') + (c.adminNotes ? '<br><small class="mn-muted">' + esc(c.adminNotes) + '</small>' : '') + '</td>' +
            '<td>' + statusBadge(c.campaignStatus) + '</td>' +
            '<td><div class="mn-row-actions">' +
              (['DRAFT', 'REVIEW'].includes(c.campaignStatus) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-window-modal" data-id="' + esc(c.campaignId) + '">+ Khung giờ</button>' : '') +
              (['DRAFT', 'REVIEW'].includes(c.campaignStatus) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-rule-modal" data-id="' + esc(c.campaignId) + '">+ Quy tắc</button>' : '') +
              (['DRAFT', 'REVIEW'].includes(c.campaignStatus) ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="promo-approve-camp" data-id="' + esc(c.campaignId) + '">✓ Duyệt CD</button>' : '') +
              (['APPROVED', 'SCHEDULED', 'SUSPENDED'].includes(c.campaignStatus) ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="promo-camp-status" data-id="' + esc(c.campaignId) + '" data-next="ACTIVE">Kích hoạt</button>' : '') +
              (c.campaignStatus === 'ACTIVE' ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-camp-status" data-id="' + esc(c.campaignId) + '" data-next="SUSPENDED">Tạm dừng</button>' : '') +
              (['ACTIVE', 'ENDED'].includes(c.campaignStatus) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-eval-modal" data-id="' + esc(c.campaignId) + '">Đối soát đơn</button>' : '') +
            '</div></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<h4 class="mn-mt">Quy tắc &amp; Quyền lợi chiến dịch (' + rules.length + ')</h4>' +
        (rules.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã · Tên · Nhóm · Prio</th><th>Loại · Giới hạn · JSON</th><th>Quyền lợi đã gắn</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            rules.map(rl => {
              const rBens = benefits.filter(b => String(b.ruleId) === String(rl.ruleId));
              const limitsStr = [rl.maxUsesPerCustomer !== '' ? 'Max/KH: ' + rl.maxUsesPerCustomer : '', rl.maxUsesTotal !== '' ? 'Max tổng: ' + rl.maxUsesTotal : ''].filter(Boolean).join(' · ');
              return '<tr><td><strong>' + esc(rl.ruleCode) + '</strong> · ' + esc(rl.ruleName) + '<br><small>Nhóm: ' + esc(rl.ruleGroup || '—') + ' · Prio #' + Number(rl.priority || 0) + '</small></td>' +
                '<td>' + esc(rl.ruleType) + (limitsStr ? ' · <small>' + esc(limitsStr) + '</small>' : '') + (rl.sourceClause ? '<br><small>' + esc(rl.sourceClause) + '</small>' : '') +
                  (rl.conditionsJson || rl.calculationJson ? '<details><summary style="font-size:11.5px;cursor:pointer;">JSON điều kiện &amp; công thức</summary><pre class="mn-json-pre">' + esc('Conditions: ' + (rl.conditionsJson || '{}') + '\nCalc: ' + (rl.calculationJson || '{}')) + '</pre></details>' : '') +
                '</td>' +
                '<td><small>' + (rBens.length ? rBens.map(b => b.benefitType + (b.benefitAmount ? ' ' + money(b.benefitAmount) : (b.benefitValue !== '' ? ' (' + b.benefitValue + ')' : '')) + (b.giftSourceSku ? ' [Quà: ' + b.giftSourceSku + ']' : '') + (b.benefitCap !== '' ? ' [Trần: ' + money(b.benefitCap) + ']' : '') + (b.sourceWording ? ' — ' + b.sourceWording : '')).join('; ') : 'Chưa có quyền lợi') + '</small></td>' +
                '<td>' + statusBadge(rl.ruleStatus) + '</td>' +
                '<td><div class="mn-row-actions">' +
                  (['DRAFT', 'UNCONFIRMED'].includes(rl.ruleStatus) ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-benefit-modal" data-id="' + esc(rl.ruleId) + '">+ Quyền lợi</button>' : '') +
                  (['DRAFT', 'UNCONFIRMED'].includes(rl.ruleStatus) ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="promo-review-rule" data-id="' + esc(rl.ruleId) + '" data-decision="CONFIRM">✓ Xác nhận QT</button>' : '') +
                '</div></td></tr>';
            }).join('') + '</tbody></table></div>'
          : '<p class="mn-muted">Chưa có quy tắc khuyến mãi nào.</p>') +
        '<h4 class="mn-mt">Lịch sử đối soát đơn hàng KM (' + evals.length + ')</h4>' +
        (evals.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Chiến dịch</th><th>Đơn hàng · Khách</th><th>GT đủ ĐK · Kết quả</th><th>Chi tiết khớp &amp; Bằng chứng JSON</th><th>Ngày ĐS · Duyệt</th></tr></thead><tbody>' +
            evals.map(ev => '<tr><td><strong>' + esc(ev.campaignCode) + '</strong> · ' + esc(ev.campaignName) + '</td><td>' + esc(ev.orderCode || ev.kvOrderId) + '<br><small>' + esc(ev.customerName) + '</small></td><td>' + (ev.eligibleOrderAmount !== '' ? money(ev.eligibleOrderAmount) + ' ' : '') + statusBadge(ev.eligibilityStatus) + '</td><td>' + (ev.matchedRuleCodesJson || ev.evidenceJson ? '<details><summary style="font-size:11.5px;cursor:pointer;">Rules / Evidence JSON</summary><pre class="mn-json-pre">' + esc('Matched: ' + (ev.matchedRuleCodesJson || '[]') + '\nBenefits: ' + (ev.benefitsSnapshotJson || '{}') + '\nStacking: ' + (ev.stackingResultJson || '{}') + '\nEvidence: ' + (ev.evidenceJson || '{}')) + '</pre></details>' : '—') + '</td><td>' + esc(shortDate(ev.evaluatedAt)) + (ev.reviewNotes ? '<br><small>' + esc(ev.reviewNotes) + '</small>' : '') + '</td></tr>').join('') +
            '</tbody></table></div>'
          : '<p class="mn-muted">Chưa có kết quả đối soát khuyến mãi nào.</p>') +
        (ruleProds.length ? '<h4 class="mn-mt">Sản phẩm trong Quy tắc KM (' + ruleProds.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>SKU / Nhóm / Nhãn</th><th>Kiểu khớp</th><th>SL áp dụng</th><th>Quà</th><th>Ghi chú</th></tr></thead><tbody>' + ruleProds.map(rp => '<tr><td><strong>' + esc(rp.sourceSku || rp.productGroupCode || rp.sourceProductLabel || rp.productId) + '</strong></td><td>' + esc(rp.matchMode) + '</td><td>' + (rp.minQuantity !== '' ? rp.minQuantity : '—') + ' .. ' + (rp.maxQuantity !== '' ? rp.maxQuantity : '∞') + ' ' + esc(rp.quantityUnit) + '</td><td>' + (rp.isGiftEligible ? 'Có' : 'Không') + '</td><td>' + esc(rp.notes || '—') + '</td></tr>').join('') + '</tbody></table></div>' : '') +
        (stackRules.length || audRules.length ? '<div class="mn-panel-grid mn-mt">' +
          (stackRules.length ? '<div><h4>Quy tắc cộng dồn (' + stackRules.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>CD</th><th>Với CD</th><th>Tương thích · Prio</th><th>Trạng thái</th></tr></thead><tbody>' + stackRules.map(sr => '<tr><td>' + esc(sr.campaignCode) + '</td><td>' + esc(sr.otherCampaignCode) + '</td><td>' + esc(sr.compatibility) + ' (#' + sr.precedence + ')</td><td>' + statusBadge(sr.reviewStatus) + '</td></tr>').join('') + '</tbody></table></div></div>' : '') +
          (audRules.length ? '<div><h4>Quy tắc đối tượng (' + audRules.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>CD</th><th>Loại</th><th>Nhóm · Hạng</th><th>Xác nhận</th></tr></thead><tbody>' + audRules.map(ar => '<tr><td>' + esc(ar.campaignCode) + '</td><td>' + esc(ar.audienceType) + '</td><td>' + esc([ar.customerType, ar.tierCode, ar.issuerMemberProgram].filter(Boolean).join(' · ') || '—') + '</td><td>' + (ar.isConfirmed ? '✓' : 'Chưa') + '</td></tr>').join('') + '</tbody></table></div></div>' : '') +
        '</div>' : '') +
        (claims.length || dispatches.length || loyProgs.length ? '<h4 class="mn-mt">Claim trả thưởng (' + claims.length + ') · Đợt gửi TB (' + dispatches.length + ') · Chương trình Loyalty (' + loyProgs.length + ')</h4>' +
          (claims.length ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã Claim</th><th>Chiến dịch · Khách · Đơn</th><th>Loại · SL · Giá trị</th><th>Trạng thái</th></tr></thead><tbody>' + claims.map(cl => '<tr><td><strong>' + esc(cl.claimCode || cl.claimId) + '</strong></td><td>' + esc(cl.campaignCode) + ' · ' + esc(cl.customerName) + (cl.orderCode ? ' (' + esc(cl.orderCode) + ')' : '') + '</td><td>' + esc(cl.claimType) + ' × ' + Number(cl.claimQuantity) + (cl.claimValue !== '' ? ' (' + money(cl.claimValue) + ')' : '') + '</td><td>' + statusBadge(cl.claimStatus) + '</td></tr>').join('') + '</tbody></table></div>' : '') +
          (dispatches.length ? '<div class="mn-table-wrap mn-mt-sm"><table><thead><tr><th>Đợt gửi</th><th>Chiến dịch · Kênh</th><th>Mục tiêu / Đã gửi / Lỗi</th><th>Trạng thái</th></tr></thead><tbody>' + dispatches.map(dp => '<tr><td><strong>' + esc(dp.dispatchName) + '</strong></td><td>' + esc(dp.campaignCode) + ' · ' + esc(dp.channel) + '</td><td>' + dp.targetCount + ' / ' + dp.sentCount + ' / ' + dp.failedCount + '</td><td>' + statusBadge(dp.dispatchStatus) + '</td></tr>').join('') + '</tbody></table></div>' : '')
        : '');
      bodyHtml +=
        '<div class="mn-row-actions mn-mt">' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-ruleprod-modal">+ Sản phẩm áp dụng QT</button>' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-stacking-modal">+ Quy tắc cộng dồn</button>' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-audience-modal">+ Đối tượng áp dụng</button>' +
          '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="promo-dispatch-modal">📣 Gửi thông báo chiến dịch</button>' +
          '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-claim-modal">🎁 Ghi nhận Claim trả thưởng</button>' +
        '</div>' +
        (claims.length
          ? '<div class="mn-row-actions mn-mt-sm">' + claims.slice(0, 8).map(cl =>
              ['PENDING', 'RESERVED', 'APPROVED'].includes(cl.claimStatus)
                ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="promo-claim-fulfill" data-id="' + esc(cl.claimId) + '">✓ Hoàn tất Claim ' + esc(cl.claimCode || cl.claimId.slice(0, 8)) + '</button>'
                : ''
            ).filter(Boolean).join('') + '</div>'
          : '');
    }

    p.innerHTML =
      kpiStrip([
        { label: 'Sản phẩm hoạt động', value: prods.filter(x => x.status === 'ACTIVE').length + ' / ' + prods.length },
        { label: 'Danh mục · Đơn vị', value: cats.length + ' · ' + units.length },
        { label: 'Bảng giá · Dòng giá', value: pls.length + ' · ' + plItems.length },
        { label: 'Quy tắc VAT & Ship', value: taxes.length + fees.length }
      ]) +
      subnavPills('cat', sub, [
        { id: 'products', label: 'Sản phẩm (' + prods.length + ')' },
        { id: 'taxo', label: 'Danh mục & Đơn vị' },
        { id: 'pricing', label: 'Bảng giá & Đơn giá' },
        { id: 'rules', label: 'VAT & Phí giao' },
        { id: 'media', label: '🖼 Ảnh Drive' },
        { id: 'promotions', label: 'Khuyến mãi' }
      ]) +
      bodyHtml;
  }

  // ==================== STAFF TAB 7: ADMIN SYSTEM & CRM ====================

  async function renderStaffAdminTab(p, seq = state.staffLoadSeq, keepCache = false) {
    const sub = state.staffSubTabs.sys || 'staff';
    const [staffList, crmList, catWs, kvWs, opsWs] = await Promise.all([
      ensureStaffUsers(!keepCache),
      ensureCrmCustomers(!keepCache),
      ensureCatalogWorkspace().catch(() => ({})),
      sub === 'kiotviet' ? ensureKvWorkspace(!keepCache) : Promise.resolve(state.kvWorkspace),
      sub === 'snapshots' ? ensureOpsWorkspace(!keepCache).catch(() => ({})) : Promise.resolve(state.opsWorkspace)
    ]);
    if (seq !== state.staffLoadSeq) return;
    const salesUsers = staffList.filter(u => u.status === 'ACTIVE' && (u.roleCodes || []).includes('SALES'));
    const tierRules = state.crmTierRules || [];
    const sysSettings = (opsWs && opsWs.systemSettings && opsWs.systemSettings.length ? opsWs.systemSettings : ((catWs && catWs.systemSettings) || []));

    let bodyHtml = '';
    if (sub === 'staff') {
      const sq = state.adminFilters.staff || '';
      const fStaff = staffList.filter(u => filterMatch([u.fullName, u.username, u.phone, u.email, (u.roleCodes || []).join(' ')].join(' '), sq));
      bodyHtml =
        '<div class="mn-panel-title"><h4>Tài khoản Nhân sự &amp; Admin (' + fStaff.length + ' / ' + staffList.length + ')</h4>' +
          '<div class="mn-row-actions">' +
            '<input id="mn-sys-staff-search" class="mn-inline-search" type="search" value="' + esc(sq) + '" placeholder="Tìm tên, username, SĐT, email, vai trò…">' +
            '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="sys-staff-create-modal">+ Tạo nhân viên mới</button>' +
          '</div>' +
        '</div>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Họ tên · Username · Loại</th><th>Điện thoại · Email</th><th>Vai trò đang bật</th><th>Đăng nhập cuối · Tạo</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
        fStaff.map(u => {
          const isAct = u.status === 'ACTIVE';
          return '<tr><td><strong>' + esc(u.fullName) + '</strong> ' + statusBadge(u.userType) + (u.username ? '<br><small>@' + esc(u.username) + '</small>' : '') + '</td>' +
            '<td>' + esc(u.phone) + (u.email ? '<br><small>' + esc(u.email) + '</small>' : '') + '</td>' +
            '<td>' + ((u.roleCodes || []).map(rc => '<span class="mn-sku-pill">' + esc(rc) + '</span>').join(' ') || '—') + '</td>' +
            '<td><small>' + (u.lastLoginAt ? 'Login: ' + esc(shortDate(u.lastLoginAt)) : 'Chưa login') + (u.createdAt ? '<br>Tạo: ' + esc(shortDate(u.createdAt)) : '') + '</small></td>' +
            '<td>' + statusBadge(u.status) + '</td>' +
            '<td><div class="mn-row-actions">' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="sys-staff-edit-modal" data-id="' + esc(u.userId) + '">Sửa</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="sys-staff-role-modal" data-id="' + esc(u.userId) + '">Vai trò</button>' +
              '<button type="button" class="mn-btn mn-' + (isAct ? 'danger' : 'primary') + ' mn-btn-sm" data-action="sys-staff-status" data-id="' + esc(u.userId) + '" data-next="' + (isAct ? 'LOCKED' : 'ACTIVE') + '">' + (isAct ? 'Khóa' : 'Mở khóa') + '</button>' +
            '</div></td></tr>';
        }).join('') + '</tbody></table></div>';
    } else if (sub === 'crm') {
      const cq = state.adminFilters.crm || '';
      const fCrm = crmList.filter(c => filterMatch([c.customerName, c.customerCode, c.companyName, c.phone, c.taxCode, c.customerType, c.tierCode, c.addressLine].join(' '), cq));
      bodyHtml =
        '<div class="mn-panel-title"><h4>Khách hàng CRM (' + fCrm.length + ' / ' + crmList.length + ')</h4>' +
          '<div class="mn-row-actions">' +
            '<input id="mn-sys-crm-search" class="mn-inline-search" type="search" value="' + esc(cq) + '" placeholder="Tìm tên, mã KH, công ty, SĐT, MST…">' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-tier-modal">+ Quy tắc Hạng</button>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-bulk-modal">📥 Nhập KH hàng loạt</button>' +
            '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-export-csv">📥 Xuất CSV</button>' +
            '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="crm-modal-new">+ Tạo khách hàng</button>' +
          '</div>' +
        '</div>' +
        '<div class="mn-table-wrap"><table><thead><tr><th>Mã · Tên · Công ty</th><th>Nhóm · Nguồn · Sales · MST</th><th>Hạng · Doanh số</th><th>Liên hệ · Địa chỉ mặc định</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
        fCrm.map(c => {
          const nextSt = c.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
          const fullAddr = [c.addressLine, c.ward, c.district, c.province].filter(Boolean).join(', ');
          return '<tr><td><strong>' + esc(c.customerName) + '</strong><br><small>' + esc(c.customerCode) + (c.companyName ? ' · ' + esc(c.companyName) : '') + '</small>' + (c.preferredUnitCode ? ' <span class="mn-sku-pill">ĐVT: ' + esc(c.preferredUnitCode) + '</span>' : '') + (c.notes ? '<br><small class="mn-muted">' + esc(c.notes) + '</small>' : '') + '</td>' +
            '<td>' + esc(c.customerType) + (c.customerSource ? ' <small>(' + esc(c.customerSource) + ')</small>' : '') + (c.salesUserName ? '<br><small>Sales: ' + esc(c.salesUserName) + '</small>' : '') + (c.taxCode ? '<br><small>MST: ' + esc(c.taxCode) + '</small>' : '') + '</td>' +
            '<td>' + (c.tierCode ? '<span class="mn-badge-tier">' + esc(c.tierCode) + '</span><br>' : '') + '<strong>' + money(c.totalEligiblePurchase || 0) + '</strong>' + (c.tierApprovedAt ? '<br><small>' + esc(shortDate(c.tierApprovedAt)) + '</small>' : '') + '</td>' +
            '<td>' + esc(c.phone || '—') + (c.email ? '<br><small>' + esc(c.email) + '</small>' : '') + (c.contactName ? '<br><small>LH: ' + esc(c.contactName) + (c.contactRole ? ' (' + esc(c.contactRole) + ')' : '') + '</small>' : '') + (fullAddr ? '<br><small class="mn-muted">' + esc(fullAddr) + '</small>' : '') + '</td>' +
            '<td>' + statusBadge(c.status) + '</td>' +
            '<td><div class="mn-row-actions">' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-detail-modal" data-id="' + esc(c.customerId) + '">Địa chỉ · Nợ</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-modal-edit" data-id="' + esc(c.customerId) + '">Sửa</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-assign-modal" data-id="' + esc(c.customerId) + '">Gán Sales</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-toggle-status" data-id="' + esc(c.customerId) + '" data-next="' + nextSt + '">' + (nextSt === 'INACTIVE' ? 'Ngừng' : 'Kích hoạt') + '</button>' +
            '</div></td></tr>';
        }).join('') + '</tbody></table></div>' +
        (tierRules.length
          ? '<h4 class="mn-mt">Bảng quy tắc Hạng thành viên (CustomerTierRules · ' + tierRules.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Hạng</th><th>Tên hạng</th><th>Doanh số tối thiểu</th><th>Kỳ xét</th><th>Trạng thái</th></tr></thead><tbody>' +
            tierRules.map(tr => '<tr><td><span class="mn-badge-tier">' + esc(tr.tierCode) + '</span></td><td>' + esc(tr.tierName) + '</td><td><strong>' + money(tr.minPurchaseAmount) + '</strong></td><td>' + esc(tr.evaluationPeriod) + '</td><td>' + statusBadge(tr.status) + '</td></tr>').join('') +
            '</tbody></table></div>'
          : '');
    } else if (sub === 'kiotviet') {
      const kv = kvWs || {};
      const kvSub = state.staffSubTabs.kv || 'customers';
      const batches = kv.batches || [], sCusts = kv.sourceCustomers || [], cLinks = kv.customerLinks || [], sOrds = kv.sourceOrders || [], notes = kv.noteReviews || [];
      let kvInner = '';
      if (kvSub === 'customers') {
        kvInner =
          '<div class="mn-panel-grid">' +
            '<form class="mn-form-grid" data-form="kv-import-cust-xlsx">' +
              '<h4 class="mn-span-2">Import Khách hàng KiotViet từ Google Drive (.xlsx)</h4>' +
              '<label class="mn-span-2">Google Drive File ID<input name="fileId" required placeholder="ID tệp XLSX 35 cột xuất từ KiotViet"></label>' +
              '<label style="display:flex;align-items:center;gap:8px;"><input type="checkbox" name="commit" value="1"> Commit luôn sau Staging</label>' +
              '<button class="mn-btn mn-primary" type="submit">Import Khách XLSX</button>' +
            '</form>' +
            '<form class="mn-form-grid" data-form="kv-paste-customers">' +
              '<h4 class="mn-span-2">Hoặc Dán CSV / TSV Khách KiotViet (35 cột chuẩn, tối đa 200 dòng/lần)</h4>' +
              '<label class="mn-span-2">Dữ liệu có dòng Header đầu tiên<textarea id="mn-kv-cust-paste" name="raw" rows="4" required placeholder="Loại khách\tChi nhánh tạo\tMã khách hàng..."></textarea></label>' +
              '<div class="mn-row-actions mn-span-2">' +
                '<button class="mn-btn mn-outline mn-btn-sm" type="button" data-action="kv-tpl-cust">📥 Tải Header CSV 35 cột</button>' +
                '<button class="mn-btn mn-primary" type="submit">Stage Khách hàng (JSON)</button>' +
              '</div>' +
            '</form>' +
          '</div>' +
          '<h4 class="mn-mt">Liên kết Khách nguồn KiotViet ↔ CRM nội bộ (' + cLinks.length + ')</h4>' +
          (cLinks.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Khách KiotViet</th><th>Khách CRM</th><th>Phương thức · Độ tin cậy</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
              cLinks.map(lk => '<tr><td><strong>' + esc(lk.sourceCustomerCode) + '</strong> · ' + esc(lk.sourceCustomerName) + '<br><small>' + esc(lk.sourcePhone) + '</small></td><td><strong>' + esc(lk.customerCode) + '</strong> · ' + esc(lk.customerName) + '</td><td>' + esc(lk.matchMethod) + (lk.matchConfidence !== '' ? ' (' + Math.round(Number(lk.matchConfidence) * 100) + '%)' : '') + '</td><td>' + statusBadge(lk.linkStatus) + '</td><td><div class="mn-row-actions">' +
                (lk.linkStatus === 'PENDING' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="kv-review-link" data-id="' + esc(lk.linkId) + '" data-decision="APPROVED">✓ Duyệt</button><button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="kv-review-link" data-id="' + esc(lk.linkId) + '" data-decision="REJECTED">Từ chối</button>' : '') +
                (lk.linkStatus === 'APPROVED' ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="kv-review-link" data-id="' + esc(lk.linkId) + '" data-decision="REVOKED">Thu hồi</button>' : '') +
              '</div></td></tr>').join('') + '</tbody></table></div>'
            : '<p class="mn-muted">Chưa có liên kết khách KiotViet nào.</p>') +
          '<h4 class="mn-mt">Kho Khách hàng nguồn KiotViet (' + sCusts.length + ')</h4>' +
          (sCusts.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã KV · Tên</th><th>SĐT · Nhóm · Địa chỉ</th><th>Tổng bán · Nợ nguồn</th><th>Liên kết CRM</th><th>Thao tác</th></tr></thead><tbody>' +
              sCusts.map(kc => '<tr><td><strong>' + esc(kc.sourceCustomerCode) + '</strong> · ' + esc(kc.sourceCustomerName) + '</td><td>' + esc(kc.sourcePhone || '—') + '<br><small>' + esc(kc.sourceGroup + ' · ' + kc.sourceAddress) + '</small></td><td>' + money(kc.totalSales) + '<br><small>Nợ: ' + money(kc.currentReceivable) + '</small></td><td>' + statusBadge(kc.linkStatus) + '</td><td><button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="kv-suggest-matches" data-id="' + esc(kc.kvCustomerId) + '">🔍 Tìm khớp CRM</button></td></tr>').join('') + '</tbody></table></div>'
            : '<p class="mn-empty">Chưa import khách hàng KiotViet.</p>');
      } else if (kvSub === 'orders') {
        kvInner =
          '<div class="mn-panel-grid">' +
            '<form class="mn-form-grid" data-form="kv-import-order-xlsx">' +
              '<h4 class="mn-span-2">Import Đơn đặt hàng KiotViet từ Drive (.xlsx, 39 cột A:AM)</h4>' +
              '<label class="mn-span-2">Google Drive File ID<input name="fileId" required placeholder="ID tệp XLSX đơn hàng KiotViet"></label>' +
              '<label style="display:flex;align-items:center;gap:8px;"><input type="checkbox" name="commit" value="1"> Commit luôn sau Staging</label>' +
              '<button class="mn-btn mn-primary" type="submit">Import Đơn XLSX</button>' +
            '</form>' +
            '<form class="mn-form-grid" data-form="kv-paste-orders">' +
              '<h4 class="mn-span-2">Hoặc Dán CSV / TSV Đơn hàng KiotViet (39 cột chuẩn)</h4>' +
              '<label class="mn-span-2">Dữ liệu có dòng Header đầu tiên<textarea id="mn-kv-order-paste" name="raw" rows="4" required placeholder="Chi nhánh xử lý\tChi nhánh tạo\tMã đặt hàng..."></textarea></label>' +
              '<div class="mn-row-actions mn-span-2">' +
                '<button class="mn-btn mn-outline mn-btn-sm" type="button" data-action="kv-tpl-order">📥 Tải Header CSV 39 cột</button>' +
                '<button class="mn-btn mn-primary" type="submit">Stage Đơn hàng (JSON)</button>' +
              '</div>' +
            '</form>' +
          '</div>' +
          '<h4 class="mn-mt">Đơn nguồn KiotViet đã lưu (' + sOrds.length + ')</h4>' +
          (sOrds.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã đặt KV</th><th>Khách nguồn</th><th>Ngày · Trạng thái</th><th>SL dòng · Tổng · Đã trả</th></tr></thead><tbody>' +
              sOrds.map(ko => '<tr><td><strong>' + esc(ko.sourceOrderCode) + '</strong></td><td>' + esc(ko.sourceCustomerName) + '</td><td>' + esc(shortDate(ko.sourceCreatedAt)) + ' ' + statusBadge(ko.sourceStatus) + '</td><td>' + Number(ko.itemCount) + ' dòng · <strong>' + money(ko.totalAmount) + '</strong> (Trả: ' + money(ko.paidAmount) + ')</td></tr>').join('') +
              '</tbody></table></div>'
            : '<p class="mn-empty">Chưa import đơn hàng nguồn KiotViet.</p>') +
          (notes.length
            ? '<h4 class="mn-mt">Duyệt ghi chú KiotViet (KVNoteReviews · ' + notes.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Đơn KV · Phạm vi</th><th>Nội dung ghi chú gốc</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
              notes.map(nr => '<tr><td><strong>' + esc(nr.sourceOrderCode) + '</strong><br><small>' + esc(nr.noteScope) + '</small></td><td>' + esc(nr.rawNoteText) + (nr.reviewNote ? '<br><small class="mn-muted">' + esc(nr.reviewNote) + '</small>' : '') + '</td><td>' + statusBadge(nr.reviewStatus) + '</td><td><div class="mn-row-actions">' +
                (nr.reviewStatus === 'PENDING' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="kv-review-note" data-id="' + esc(nr.noteReviewId) + '" data-decision="APPROVED">Duyệt</button><button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="kv-review-note" data-id="' + esc(nr.noteReviewId) + '" data-decision="REJECTED">Bỏ qua</button>' : '—') +
              '</div></td></tr>').join('') + '</tbody></table></div>'
            : '');
      } else {
        kvInner =
          '<h4>Lịch sử Batch Import KiotViet (' + batches.length + ')</h4>' +
          (batches.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Batch ID · Phương thức</th><th>Thời gian · Người chạy</th><th>Thống kê (Tổng / Mới / Đổi / Trùng / Lỗi)</th><th>Trạng thái</th><th>Kiểm &amp; Commit</th></tr></thead><tbody>' +
              batches.map(b => '<tr><td><code>' + esc(b.batchId.slice(0, 12)) + '…</code><br><small>' + esc(b.importMethod) + '</small></td><td>' + esc(shortDate(b.startedAt)) + (b.initiatedByName ? '<br><small>' + esc(b.initiatedByName) + '</small>' : '') + '</td><td>' + b.totalRecords + ' / ' + b.successCount + ' / ' + b.changedCount + ' / ' + b.unchangedCount + ' / ' + b.errorCount + '</td><td>' + statusBadge(b.batchStatus) + '</td><td><div class="mn-row-actions">' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="kv-inspect-batch" data-kind="customer" data-id="' + esc(b.batchId) + '">Audit KH</button>' +
                '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="kv-inspect-batch" data-kind="order" data-id="' + esc(b.batchId) + '">Audit Đơn</button>' +
                (b.batchStatus === 'STAGED' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="kv-commit-batch" data-kind="customer" data-id="' + esc(b.batchId) + '">Commit KH</button><button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="kv-commit-batch" data-kind="order" data-id="' + esc(b.batchId) + '">Commit Đơn</button>' : '') +
              '</div></td></tr>').join('') + '</tbody></table></div>'
            : '<p class="mn-empty">Chưa có phiên import KiotViet nào.</p>');
      }
      bodyHtml = subnavPills('kv', kvSub, [
        { id: 'customers', label: 'Khách KV & Liên kết CRM' },
        { id: 'orders', label: 'Đơn hàng KV & Ghi chú' },
        { id: 'batches', label: 'Nhật ký Batch (' + batches.length + ')' }
      ]) + kvInner;
    } else {
      const snapTables = [
        'Categories', 'Units', 'Products', 'PriceLists', 'PriceListItems', 'TaxRules', 'DeliveryFeeRules',
        'Customers', 'CustomerAddresses', 'CustomerContacts', 'SalesAssignments', 'CustomerTierRules', 'Users', 'SystemSettings',
        'SalesOrders', 'SalesOrderItems', 'SalesOrderEvents',
        'Warehouses', 'StockReceipts', 'StockReceiptItems', 'StockMovements', 'StockAdjustmentRequests', 'StockReservations', 'InboundReservations', 'Allocations', 'AllocationEvents',
        'Vehicles', 'Shipments', 'ShipmentItems', 'DeliveryProofs', 'DriverLocationLogs',
        'Receipts', 'ReceiptAllocations', 'CustomerLedger', 'SupplierLedger', 'VATRequests', 'EInvoices', 'PointTransactions', 'RewardCatalog', 'RewardRedemptions', 'LoyaltyPrograms',
        'PromotionNotices', 'PromotionCampaigns', 'PromotionWindows', 'PromotionRules', 'PromotionRuleProducts', 'PromotionBenefits', 'PromotionStackingRules', 'PromotionAudienceRules', 'PromotionDispatches', 'PromotionDeliveryLogs', 'PromotionOrderEvaluations', 'PromotionClaims', 'CustomerChannelPreferences',
        'WorkSchedules', 'SalesBacklog', 'SubmissionBatches', 'SubmissionBatchItems', 'KVSourceOrders', 'KVSourceCustomers', 'Notifications', 'Files', 'AuditLogs'
      ];
      const auditLogs = (opsWs && opsWs.auditLogs) || [];
      bodyHtml =
        '<div class="mn-panel-grid">' +
          '<form class="mn-form-grid" data-form="snapshot-start">' +
            '<h4 class="mn-span-2">Xuất Snapshot JSON lên Drive riêng tư</h4>' +
            '<label>Bảng dữ liệu (' + snapTables.length + ')<select name="table_name" required>' +
              snapTables.map(tb => '<option value="' + tb + '">' + tb + '</option>').join('') +
            '</select></label>' +
            '<label>Kỳ xuất<select name="period"><option value="MONTH">MONTH</option><option value="WEEK">WEEK</option><option value="QUARTER">QUARTER</option><option value="MASTER">MASTER</option></select></label>' +
            '<button class="mn-btn mn-primary" type="submit">Bắt đầu xuất Snapshot</button>' +
          '</form>' +
          '<form class="mn-form-grid" data-form="snapshot-continue">' +
            '<h4 class="mn-span-2">Tiếp tục / Kiểm tra Snapshot đang chạy</h4>' +
            '<label class="mn-span-2">Snapshot ID<input id="mn-snap-id-inp" name="snapshotId" value="' + esc(state.lastSnapshotId) + '" required></label>' +
            '<div class="mn-row-actions mn-span-2">' +
              '<button class="mn-btn mn-outline" type="submit">Chạy tiếp batch Snapshot</button>' +
              '<button class="mn-btn mn-outline" type="button" data-action="snapshot-check-status">🔍 Xem tiến độ</button>' +
            '</div>' +
          '</form>' +
        '</div>' +
        '<form class="mn-form-grid mn-mt" data-form="sys-setting-save">' +
          '<h4 class="mn-span-2">Thêm / Sửa Cấu hình hệ thống (SystemSettings)</h4>' +
          '<label>Khóa cấu hình (Key)<input name="setting_key" required placeholder="DELIVERY_ZONE_MAP hoặc HOTLINE"></label>' +
          '<label>Nhóm<input name="setting_group" value="GENERAL"></label>' +
          '<label class="mn-span-2">Giá trị (JSON hoặc chuỗi)<textarea name="setting_value" rows="2" required></textarea></label>' +
          '<label class="mn-span-2">Mô tả<input name="description"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Lưu cấu hình</button>' +
        '</form>' +
        (sysSettings.length
          ? '<h4 class="mn-mt">Cấu hình hệ thống công khai (SystemSettings · ' + sysSettings.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Key</th><th>Nhóm</th><th>Giá trị</th><th>Mô tả · Cập nhật</th></tr></thead><tbody>' +
            sysSettings.map(ss => '<tr><td><code>' + esc(ss.settingKey) + '</code></td><td>' + esc(ss.settingGroup) + ' (' + esc(ss.valueType || 'JSON') + ')</td><td><small>' + esc(String(ss.settingValue || '').slice(0, 120)) + (String(ss.settingValue || '').length > 120 ? '…' : '') + '</small></td><td>' + esc(ss.description || '—') + '<br><small>' + esc(shortDate(ss.updatedAt)) + '</small></td></tr>').join('') +
            '</tbody></table></div>'
          : '') +
        (auditLogs.length
          ? '<h4 class="mn-mt">Nhật ký kiểm toán hệ thống (AuditLogs · ' + auditLogs.length + ' mới nhất)</h4><div class="mn-table-wrap"><table><thead><tr><th>Thời gian · Tác nhân</th><th>Phân hệ · Đối tượng</th><th>Hành động · Lý do</th></tr></thead><tbody>' +
            auditLogs.slice(0, 40).map(al => '<tr><td>' + esc(shortDate(al.occurredAt)) + '<br><small>' + esc(al.actorName) + '</small></td><td>' + esc(al.moduleCode + ' · ' + al.entityType) + '<br><code>' + esc(String(al.entityId || '').slice(0, 14)) + '</code></td><td><strong>' + esc(al.actionCode) + '</strong>' + (al.reason ? '<br><small>' + esc(al.reason) + '</small>' : '') + '</td></tr>').join('') +
            '</tbody></table></div>'
          : '') +
        '<p class="mn-muted mn-mt">Sales đang hoạt động để phân công CRM: <strong>' + salesUsers.length + ' nhân sự</strong>.</p>';
    }

    p.innerHTML =
      kpiStrip([
        { label: 'Nhân sự hoạt động', value: staffList.filter(u => u.status === 'ACTIVE').length + ' / ' + staffList.length },
        { label: 'Sales hoạt động', value: salesUsers.length },
        { label: 'Khách hàng CRM', value: crmList.length },
        { label: 'Admin đang bật', value: staffList.filter(u => u.userType === 'ADMIN' && u.status === 'ACTIVE').length }
      ]) +
      subnavPills('sys', sub, [
        { id: 'staff', label: 'Nhân sự & Phân quyền' },
        { id: 'crm', label: 'Khách hàng CRM' },
        { id: 'kiotviet', label: '🔄 Đồng bộ KiotViet' },
        { id: 'snapshots', label: 'Sao lưu, Cấu hình & Audit' }
      ]) +
      bodyHtml;
  }

  async function renderStaffOperationsTab(p, seq = state.staffLoadSeq, keepCache = false) {
    const ops = await ensureOpsWorkspace(!keepCache);
    if (seq !== state.staffLoadSeq) return;
    const isAdmin = staffHasRole('ADMIN');
    const sub = state.staffSubTabs.ops || 'notifications';
    const notifs = ops.notifications || [], scheds = ops.workSchedules || [], backlog = ops.salesBacklog || [], batches = ops.submissionBatches || [], elig = ops.eligibleOrders || [];

    let bodyHtml = '';
    if (sub === 'notifications') {
      bodyHtml =
        '<div class="mn-panel-title"><h4>Hộp thư thông báo nội bộ (' + ops.unreadCount + ' chưa đọc)</h4>' +
          (ops.unreadCount > 0 ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="ops-read-all-notifs">✓ Đánh dấu tất cả đã đọc</button>' : '') +
        '</div>' +
        (notifs.length
          ? '<div class="mn-address-list">' + notifs.map(n =>
              '<article class="mn-address' + (n.status === 'UNREAD' ? ' mn-notif-unread' : '') + '">' +
                '<div class="mn-panel-title"><strong>' + esc(n.title) + '</strong>' + statusBadge(n.status) + '</div>' +
                '<p>' + esc(n.message) + '</p>' +
                '<div class="mn-panel-title"><small class="mn-muted">' + esc(shortDate(n.createdAt)) + (n.entityType ? ' · ' + esc(n.entityType) : '') + '</small>' +
                '<div class="mn-row-actions">' +
                  (/^DEBT_/i.test(String(n.notificationType || '')) ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="ops-open-debt-notif" data-id="' + esc(n.notificationId) + '" data-unread="' + (n.status === 'UNREAD' ? '1' : '0') + '">📋 Mở phiếu nợ →</button>' : '') +
                  (n.status === 'UNREAD' ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="ops-read-notif" data-id="' + esc(n.notificationId) + '">✓ Đã đọc</button>' : '') +
                '</div></div>' +
              '</article>'
            ).join('') + '</div>'
          : '<p class="mn-empty">Chưa có thông báo nào.</p>');
    } else if (sub === 'schedules') {
      bodyHtml =
        '<form class="mn-form-grid mn-mb" data-form="ops-save-schedule">' +
          '<h4 class="mn-span-2">Đăng ký / Sắp xếp Ca làm việc (WorkSchedules)</h4>' +
          '<label>Ngày làm việc<input name="work_date" type="date" required value="' + esc(localIsoDate()) + '"></label>' +
          '<label>Mã ca<select name="shift_code"><option value="DAY">DAY (Hành chính)</option><option value="MORNING">MORNING</option><option value="AFTERNOON">AFTERNOON</option><option value="OFF">OFF (Xin nghỉ)</option></select></label>' +
          '<label>Giờ bắt đầu<input name="start_time" type="time" value="08:00"></label>' +
          '<label>Giờ kết thúc<input name="end_time" type="time" value="17:00"></label>' +
          '<label class="mn-span-2">Ghi chú<input name="notes"></label>' +
          '<button class="mn-btn mn-primary" type="submit">Lưu lịch làm việc</button>' +
        '</form>' +
        (scheds.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Nhân sự · Ngày</th><th>Ca · Giờ</th><th>Ghi chú</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            scheds.map(w => '<tr><td><strong>' + esc(w.userName || w.userId) + '</strong><br><small>' + esc(w.workDate) + '</small></td><td>' + esc(w.shiftCode) + (w.startTime ? ' (' + esc(w.startTime) + '–' + esc(w.endTime) + ')' : '') + '</td><td>' + esc(w.notes || '—') + '</td><td>' + statusBadge(w.scheduleStatus) + '</td><td>' +
              (isAdmin && w.scheduleStatus === 'REQUESTED' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="ops-review-sched" data-id="' + esc(w.scheduleId) + '" data-decision="APPROVED">Duyệt</button> <button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="ops-review-sched" data-id="' + esc(w.scheduleId) + '" data-decision="REJECTED">Từ chối</button>' : '—') +
            '</td></tr>').join('') + '</tbody></table></div>'
          : '<p class="mn-empty">Chưa có lịch làm việc nào.</p>');
    } else if (sub === 'backlog') {
      bodyHtml =
        '<div class="mn-panel-title"><h4>Đơn đã giao đủ ĐK nộp sản lượng (' + elig.length + ')</h4>' +
          (elig.length ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="ops-submit-backlog-all">📤 Tạo đợt nộp sản lượng (' + elig.length + ' đơn)</button>' : '') +
        '</div>' +
        (elig.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Đơn hàng</th><th>Sales</th><th>SL · Thùng · Tiền</th></tr></thead><tbody>' +
            elig.map(o => '<tr><td><strong>' + esc(o.orderCode) + '</strong><br><small>' + esc(shortDate(o.orderDate)) + '</small></td><td>' + esc(o.salesUserName) + '</td><td><strong>' + o.eligibleQuantity + '</strong> sp · ' + o.eligibleCartons + ' thùng<br><small>' + money(o.grandTotal) + '</small></td></tr>').join('') +
            '</tbody></table></div>'
          : '<p class="mn-muted">Hiện chưa có đơn DELIVERED mới chờ nộp sản lượng.</p>') +
        '<h4 class="mn-mt">Các đợt nộp sản lượng Sales (SubmissionBatches · ' + batches.length + ')</h4>' +
        (batches.length
          ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã đợt · Ngày</th><th>Sales · Chế độ</th><th>Đơn · SL · Thùng</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>' +
            batches.map(sb => '<tr><td><strong>' + esc(sb.batchCode) + '</strong><br><small>' + esc(sb.submissionDate) + '</small></td><td>' + esc(sb.salesUserName || 'Tổng hợp') + '<br><small>' + esc(sb.submissionMode) + '</small></td><td>' + sb.totalOrders + ' đơn · ' + sb.totalQuantity + ' sp · ' + sb.totalCartons + ' th</td><td>' + statusBadge(sb.batchStatus) + '</td><td>' +
              (isAdmin && sb.batchStatus === 'SUBMITTED' ? '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="ops-review-batch" data-id="' + esc(sb.submissionBatchId) + '" data-decision="APPROVED">✓ Duyệt</button> <button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="ops-review-batch" data-id="' + esc(sb.submissionBatchId) + '" data-decision="REJECTED">Từ chối</button>' : '—') +
            '</td></tr>').join('') + '</tbody></table></div>'
          : '') +
        (backlog.length ? '<h4 class="mn-mt">Chi tiết SalesBacklog (' + backlog.length + ')</h4><div class="mn-table-wrap"><table><thead><tr><th>Đơn</th><th>Sales</th><th>SL · Thùng</th><th>Trạng thái</th></tr></thead><tbody>' + backlog.map(b => '<tr><td>' + esc(b.orderCode) + '</td><td>' + esc(b.salesUserName) + '</td><td>' + b.eligibleQuantity + ' · ' + b.eligibleCartons + '</td><td>' + statusBadge(b.backlogStatus) + '</td></tr>').join('') + '</tbody></table></div>' : '');
    } else {
      const u = (state.staff && state.staff.user) || {};
      bodyHtml =
        '<div class="mn-address">' +
          '<p><strong>' + esc(u.fullName || '') + '</strong> · ' + esc(u.phone || '') + (u.email ? ' · ' + esc(u.email) : '') + '</p>' +
        '</div>' +
        '<form class="mn-form-grid mn-mt" data-form="auth-change-password">' +
          '<h4 class="mn-span-2">🔐 Đổi mật khẩu tài khoản nội bộ</h4>' +
          '<label>Mật khẩu hiện tại<input name="current_password" type="password" required></label>' +
          '<label>Mật khẩu mới (≥ 12 ký tự)<input name="new_password" type="password" minlength="12" maxlength="128" required></label>' +
          '<button class="mn-btn mn-primary" type="submit">Cập nhật mật khẩu</button>' +
        '</form>';
    }

    p.innerHTML =
      kpiStrip([
        { label: 'Thông báo chưa đọc', value: ops.unreadCount || 0 },
        { label: 'Lịch làm việc', value: scheds.length },
        { label: 'Đơn chờ nộp KPI', value: elig.length },
        { label: 'Đợt nộp sản lượng', value: batches.length }
      ]) +
      subnavPills('ops', sub, [
        { id: 'notifications', label: '🔔 Thông báo (' + (ops.unreadCount || 0) + ')' },
        { id: 'schedules', label: '📅 Ca trực' },
        { id: 'backlog', label: '📊 Nộp sản lượng' },
        { id: 'security', label: '🔐 Đổi mật khẩu' }
      ]) +
      bodyHtml;
  }

  // ==================== MODAL HELPERS FOR CATALOG / FINANCE / SYSTEM ====================

  function openCatalogProductModal(prodId) {
    const ws = state.catalogWorkspace || {};
    const pr = prodId ? (ws.products || []).find(p => p.productId === prodId) : null;
    const isEdit = !!pr;
    const cats = (ws.categories || []).filter(c => c.status === 'ACTIVE');
    const units = (ws.units || []).filter(u => u.status === 'ACTIVE');
    const pkg = (pr && pr.packaging) || {};
    openModal(
      isEdit ? 'Sửa sản phẩm: ' + pr.sku : 'Thêm sản phẩm mới',
      '<form class="mn-form-grid" data-form="' + (isEdit ? 'catalog-edit-product' : 'catalog-create-product') + '">' +
        (isEdit ? '<input type="hidden" name="productId" value="' + esc(pr.productId) + '">' : '<label>SKU<input name="sku" required placeholder="LG-350"></label>') +
        '<label>Mã vạch (Barcode)<input name="barcode" value="' + esc(pr ? (pr.barcode || '') : '') + '"></label>' +
        '<label class="mn-span-2">Tên sản phẩm<input name="product_name" required value="' + esc(pr ? pr.productName : '') + '"></label>' +
        '<label>Danh mục<select name="category_id" required>' + optHtml(cats, 'categoryId', c => c.categoryCode + ' · ' + c.categoryName, pr && pr.categoryId) + '</select></label>' +
        '<label>Đơn vị tính gốc<select name="unit_id" required>' + optHtml(units, 'unitId', u => u.unitCode + ' · ' + u.unitName, pr && pr.unitId) + '</select></label>' +
        '<label>Thương hiệu<input name="brand" value="' + esc(pr ? (pr.brand || '') : 'Lotus Glass') + '"></label>' +
        '<label>Chất liệu<input name="material" value="' + esc(pr ? (pr.material || '') : 'Thủy tinh') + '"></label>' +
        '<label>Khối lượng (gram · vận tải)<input name="weight_gram" type="number" min="0" step="0.1" value="' + esc(pr ? (pr.weightGram === '' ? '' : pr.weightGram) : '') + '"></label>' +
        '<label>Thể tích (ml)<input name="volume_ml" type="number" min="0" step="0.1" value="' + esc(pr ? (pr.volumeMl === '' ? '' : pr.volumeMl) : '') + '"></label>' +
        '<label>Dài (mm)<input name="length_mm" type="number" min="0" step="0.1" value="' + esc(pr && pr.lengthMm !== '' && pr.lengthMm != null ? pr.lengthMm : '') + '"></label>' +
        '<label>Rộng (mm)<input name="width_mm" type="number" min="0" step="0.1" value="' + esc(pr && pr.widthMm !== '' && pr.widthMm != null ? pr.widthMm : '') + '"></label>' +
        '<label>Cao (mm)<input name="height_mm" type="number" min="0" step="0.1" value="' + esc(pr && pr.heightMm !== '' && pr.heightMm != null ? pr.heightMm : '') + '"></label>' +
        '<label>Quy cách: Cái / Hộp<input name="pieces_per_box" type="number" min="1" step="1" placeholder="VD: 6 hoặc 12" value="' + esc(pkg.piecesPerBox || '') + '"></label>' +
        '<label>Quy cách: Hộp / Thùng<input name="boxes_per_carton" type="number" min="1" step="1" placeholder="VD: 12 hoặc 18" value="' + esc(pkg.boxesPerCarton || '') + '"></label>' +
        '<label>Tổng Cái / Thùng (carton)<input name="carton_quantity" type="number" min="0" step="1" placeholder="VD: 72 hoặc 216" value="' + esc(pr && pr.cartonQuantity !== '' && pr.cartonQuantity != null ? pr.cartonQuantity : '') + '"></label>' +
        '<label>Cái / Lố (mặc định 12)<input name="pieces_per_dozen" type="number" min="1" step="1" value="' + esc(pkg.piecesPerDozen || 12) + '"></label>' +
        '<label>Trọng lượng thùng (kg)<input name="carton_weight_kg" type="number" min="0" step="0.01" value="' + esc(pr && pr.cartonWeightKg !== '' && pr.cartonWeightKg != null ? pr.cartonWeightKg : '') + '"></label>' +
        '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="is_featured" value="1"' + (pr && pr.isFeatured ? ' checked' : '') + '> Sản phẩm nổi bật</label>' +
        '<div class="mn-span-2"><label>Ảnh đại diện (URL / Google Drive ID)<input id="mn-prod-main-img" name="main_image_url" value="' + esc(pr ? (pr.mainImageUrl || '') : '') + '" placeholder="Link Google Drive hoặc URL ảnh…"></label>' +
          '<div class="mn-inline-upload">' +
            (pr && pr.mainImageUrl ? '<img id="mn-prod-main-prev" class="mn-thumb-sm" src="' + esc(fastImageUrl(pr.mainImageUrl, 160) || safeImageUrl(pr.mainImageUrl)) + '" alt="preview">' : '<img id="mn-prod-main-prev" class="mn-thumb-sm" hidden alt="preview">') +
            '<label class="mn-btn mn-outline mn-btn-sm" style="cursor:pointer;">📤 Tải ảnh chính lên Drive<input type="file" accept="image/*" class="mn-inline-drive-upload" data-target-input="mn-prod-main-img" data-preview="mn-prod-main-prev" data-scope="products" data-subkey="' + esc(pr ? pr.sku : 'new') + '" data-bind-type="' + (isEdit ? 'PRODUCT' : '') + '" data-bind-id="' + esc(isEdit ? pr.productId : '') + '" data-bind-role="MAIN" style="display:none;"></label>' +
            (isEdit ? '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="cat-pack-price-modal" data-id="' + esc(pr.productId) + '">📦 Cài giá Cái / Hộp / Lố / Thùng</button>' : '') +
          '</div></div>' +
        '<label class="mn-span-2">Mô tả sản phẩm<textarea name="description" rows="2">' + esc(pr ? (pr.description || '') : '') + '</textarea></label>' +
        '<div class="mn-span-2"><label>Thư viện ảnh (JSON array hoặc mỗi dòng 1 URL/Drive ID)<textarea id="mn-prod-gallery-input" name="gallery_json" rows="2">' + esc(pr ? (pr.galleryJson || '') : '') + '</textarea></label>' +
          '<div class="mn-inline-upload"><label class="mn-btn mn-outline mn-btn-sm" style="cursor:pointer;">🖼 + Tải thêm ảnh thư viện lên Drive<input type="file" accept="image/*" multiple class="mn-inline-drive-upload" data-append-textarea="mn-prod-gallery-input" data-scope="products" data-subkey="' + esc(pr ? pr.sku : 'gallery') + '" data-bind-type="' + (isEdit ? 'PRODUCT' : '') + '" data-bind-id="' + esc(isEdit ? pr.productId : '') + '" data-bind-role="GALLERY" style="display:none;"></label></div></div>' +
        '<label class="mn-span-2">Thông số mở rộng / Đa ngôn ngữ (JSON)<textarea name="specifications_json" rows="2" placeholder=\'{"i18n":{"en":{"productName":"..."}}}\'>' + esc(pr ? (pr.specificationsJson || '') : '') + '</textarea></label>' +
        (isEdit ? '<label class="mn-span-2">Lý do sửa sản phẩm<input name="reason" required value="Cập nhật thông tin sản phẩm"></label>' : '') +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">' + (isEdit ? 'Lưu thay đổi' : 'Tạo sản phẩm') + '</button>' +
      '</form>'
    );
  }

  function openCatalogPackagingPriceModal(prodId) {
    const ws = state.catalogWorkspace || {};
    const actProds = (ws.products || []).filter(p => p.status === 'ACTIVE');
    if (!actProds.length) { note('Chưa có sản phẩm hoạt động.', true); return; }
    const pr = (prodId && actProds.find(p => p.productId === prodId)) || actProds[0];
    const pkg = (pr && pr.packaging) || {};
    const actPls = (ws.priceLists || []).filter(l => l.status === 'ACTIVE');
    const selPlId = state.priceBatchListId || (actPls[0] && actPls[0].priceListId) || '';
    const uPriceMap = {};
    ((pr && pr.unitOptions) || []).forEach(o => {
      if (o.unitPrice != null && !o.isDerived) uPriceMap[o.canonicalCode] = o.unitPrice;
    });
    openModal('📦 Thiết lập Quy cách (6×12=72 / 12×18=216) & Giá đa ĐVT',
      '<p class="mn-muted" style="font-size:12.5px;">Chọn nhanh mẫu quy cách hoặc nhập tay Cái/Hộp × Hộp/Thùng; hệ thống tự tạo đủ 4 ĐVT chuẩn (Cái, Hộp, Lố=12, Thùng) và lưu bảng giá trong 1 lần.</p>' +
      '<div class="mn-chip-bar" style="margin-bottom:10px;">' +
        '<button type="button" class="mn-chip-sm" data-action="pack-preset" data-ppb="6" data-bpc="12" data-ppc="72">⚡ 6 × 12 = 72 (Hộp 6, Thùng 12 hộp)</button>' +
        '<button type="button" class="mn-chip-sm" data-action="pack-preset" data-ppb="12" data-bpc="18" data-ppc="216">⚡ 12 × 18 = 216 (Hộp 12, Thùng 18 hộp)</button>' +
        '<button type="button" class="mn-chip-sm" data-action="pack-preset" data-ppb="6" data-bpc="8" data-ppc="48">6 × 8 = 48</button>' +
        '<button type="button" class="mn-chip-sm" data-action="pack-preset" data-ppb="" data-bpc="" data-ppc="24">24 Cái/Thùng</button>' +
      '</div>' +
      '<form id="mn-pack-price-form" class="mn-form-grid" data-form="catalog-setup-packaging">' +
        '<label class="mn-span-2">Sản phẩm<select id="mn-pack-prod-sel" name="product_id" required>' + optHtml(actProds, 'productId', p => p.sku + ' · ' + p.productName, pr.productId) + '</select></label>' +
        '<label>Cái / 1 Hộp<input id="mn-pack-ppb" name="pieces_per_box" type="number" min="1" step="1" value="' + esc(pkg.piecesPerBox || 6) + '"></label>' +
        '<label>Hộp / 1 Thùng<input id="mn-pack-bpc" name="boxes_per_carton" type="number" min="1" step="1" value="' + esc(pkg.boxesPerCarton || 12) + '"></label>' +
        '<label>Tổng Cái / 1 Thùng<input id="mn-pack-ppc" name="pieces_per_carton" type="number" min="1" step="1" value="' + esc(pkg.piecesPerCarton || pr.cartonQuantity || 72) + '"></label>' +
        '<label>Cái / 1 Lố (Dozen)<input id="mn-pack-ppd" name="pieces_per_dozen" type="number" min="1" step="1" value="' + esc(pkg.piecesPerDozen || 12) + '"></label>' +
        '<label class="mn-span-2">Áp dụng cho Bảng giá<select name="price_list_id"><option value="">-- Bảng giá bán lẻ / tạo tự động (PL-RETAIL) --</option>' + optHtml(actPls, 'priceListId', l => l.priceListCode + ' · ' + l.priceListName, selPlId) + '</select></label>' +
        '<div class="mn-span-2 mn-address" style="margin:0;padding:10px;background:#f8fafc;">' +
          '<div class="mn-panel-title" style="margin-bottom:8px;"><strong>Đơn giá theo từng ĐVT (VND)</strong>' +
            '<div class="mn-row-actions">' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="pack-calc-prices" data-dir="from-cai">🧮 Nhân từ giá Cái</button>' +
              '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="pack-calc-prices" data-dir="from-thung">➗ Chia từ giá Thùng</button>' +
            '</div>' +
          '</div>' +
          '<div class="mn-form-grid">' +
            '<label>Giá 1 Cái (CAI)<input id="mn-pack-p-cai" name="price_CAI" type="number" min="0" step="100" value="' + esc(uPriceMap.CAI != null ? uPriceMap.CAI : (pr.refPrice || '')) + '"></label>' +
            '<label>Giá 1 Hộp (HOP)<input id="mn-pack-p-hop" name="price_HOP" type="number" min="0" step="100" value="' + esc(uPriceMap.HOP != null ? uPriceMap.HOP : '') + '"></label>' +
            '<label>Giá 1 Lố = 12 Cái (LO)<input id="mn-pack-p-lo" name="price_LO" type="number" min="0" step="100" value="' + esc(uPriceMap.LO != null ? uPriceMap.LO : '') + '"></label>' +
            '<label>Giá 1 Thùng (THUNG)<input id="mn-pack-p-thung" name="price_THUNG" type="number" min="0" step="100" value="' + esc(uPriceMap.THUNG != null ? uPriceMap.THUNG : '') + '"></label>' +
          '</div>' +
        '</div>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">💾 Lưu Quy cách &amp; Giá đa ĐVT (1 giao dịch)</button>' +
      '</form>'
    );
  }

  function openCatalogCategoryModal(catId) {
    const allCats = ((state.catalogWorkspace && state.catalogWorkspace.categories) || []);
    const c = catId ? allCats.find(x => x.categoryId === catId) : null;
    const isEdit = !!c;
    const excluded = new Set();
    if (c) {
      excluded.add(String(c.categoryId));
      let added = true;
      while (added) {
        added = false;
        allCats.forEach(item => {
          if (item.parentCategoryId && excluded.has(String(item.parentCategoryId)) && !excluded.has(String(item.categoryId))) {
            excluded.add(String(item.categoryId));
            added = true;
          }
        });
      }
    }
    const parentChoices = allCats.filter(x => x.status === 'ACTIVE' && !excluded.has(String(x.categoryId)));
    openModal(isEdit ? 'Sửa danh mục' : 'Thêm danh mục',
      '<form class="mn-form-grid" data-form="' + (isEdit ? 'catalog-edit-category' : 'catalog-create-category') + '">' +
        (isEdit ? '<input type="hidden" name="categoryId" value="' + esc(c.categoryId) + '">' : '<label>Mã danh mục<input name="category_code" required placeholder="CTG-001"></label>') +
        '<label>Tên danh mục<input name="category_name" required value="' + esc(c ? c.categoryName : '') + '"></label>' +
        '<label>Danh mục cha<select name="parent_category_id"><option value="">-- Danh mục gốc (NULL) --</option>' +
          optHtml(parentChoices, 'categoryId', x => x.categoryCode + ' · ' + x.categoryName, c ? (c.parentCategoryId || '') : '') +
        '</select></label>' +
        '<label>Thứ tự hiển thị<input name="sort_order" type="number" step="1" value="' + Number(c ? (c.sortOrder || 0) : 0) + '"></label>' +
        '<div class="mn-span-2"><label>Hình ảnh danh mục (URL / Google Drive ID)<input id="mn-cat-main-img" name="image_url" value="' + esc(c ? (c.imageUrl || '') : '') + '"></label>' +
          '<div class="mn-inline-upload">' +
            (c && c.imageUrl ? '<img id="mn-cat-main-prev" class="mn-thumb-sm" src="' + esc(fastImageUrl(c.imageUrl, 160) || safeImageUrl(c.imageUrl)) + '" alt="preview">' : '<img id="mn-cat-main-prev" class="mn-thumb-sm" hidden alt="preview">') +
            '<label class="mn-btn mn-outline mn-btn-sm" style="cursor:pointer;">📤 Tải ảnh danh mục lên Drive<input type="file" accept="image/*" class="mn-inline-drive-upload" data-target-input="mn-cat-main-img" data-preview="mn-cat-main-prev" data-scope="categories" data-subkey="' + esc(c ? c.categoryCode : 'cat') + '" data-bind-type="' + (isEdit ? 'CATEGORY' : '') + '" data-bind-id="' + esc(isEdit ? c.categoryId : '') + '" data-bind-role="MAIN" style="display:none;"></label>' +
          '</div></div>' +
        '<label class="mn-span-2">Mô tả<textarea name="description" rows="2">' + esc(c ? (c.description || '') : '') + '</textarea></label>' +
        (isEdit ? '<label class="mn-span-2">Lý do sửa<input name="reason" required value="Cập nhật danh mục"></label>' : '') +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">' + (isEdit ? 'Lưu danh mục' : 'Tạo danh mục') + '</button>' +
      '</form>'
    );
  }

  function splitSpreadsheetLine(line) {
    const m = parseSpreadsheetMatrix(line);
    return m[0] || [];
  }

  function summarizeBulkSkipped(res) {
    if (!res || !res.skippedCount) return '';
    const sample = Array.isArray(res.skipped) && res.skipped.length
      ? ' [' + res.skipped.slice(0, 3).map(s => 'Dòng ' + (s.row || '?') + (s.sku ? ' (' + s.sku + ')' : '') + ': ' + (s.reason || 'Lỗi')).join('; ') + (res.skipped.length > 3 ? '; …' : '') + ']'
      : '';
    return ' · Bỏ qua ' + res.skippedCount + ' dòng' + sample;
  }

  function showBulkSkippedInPreview(previewId, res) {
    const pv = previewId && $(previewId);
    if (!pv || !res || !Array.isArray(res.skipped) || !res.skipped.length) return;
    pv.innerHTML = '<div class="mn-error" style="padding:10px;border-radius:8px;font-size:12.5px;"><strong>Chi tiết dòng bị bỏ qua (' + res.skippedCount + '):</strong><br>' +
      res.skipped.slice(0, 8).map(s => '• Dòng ' + esc(s.row || '?') + (s.sku ? ' (<code>' + esc(s.sku) + '</code>)' : '') + ': ' + esc(s.reason || 'Không hợp lệ')).join('<br>') +
      (res.skipped.length > 8 ? '<br>…' : '') + '</div>';
  }

  function parseSpreadsheetNumber(v) {
    if (v === '' || v == null) return undefined;
    const raw = String(v).trim();
    if (!raw) return undefined;
    const cleaned = raw.replace(/[.,\s](?=\d{3}(?:\D|$))/g, '').replace(/[^0-9.-]/g, '');
    if (!cleaned) return undefined;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : undefined;
  }

  function parseBulkCategories(raw) {
    const rows = [];
    parseSpreadsheetMatrix(raw).forEach(cols => {
      const code = String(cols[0] || '').trim().toUpperCase();
      const name = String(cols[1] || '').trim();
      if (!code || !name) return;
      if (['MÃ DANH MỤC', 'CATEGORY_CODE', 'CODE'].includes(code) || ['TÊN DANH MỤC', 'CATEGORY_NAME'].includes(name.toUpperCase())) return;
      const parentRaw = String(cols[2] || '').trim();
      const parentCode = (!parentRaw || ['NULL', 'NONE', '-', '—'].includes(parentRaw.toUpperCase())) ? '' : parentRaw.toUpperCase();
      const description = cols[3] || '';
      let imageUrl = '', sortOrder = 0;
      const c4 = String(cols[4] || '').trim(), c5 = String(cols[5] || '').trim(), c6 = String(cols[6] || '').trim().toUpperCase();
      if (/^https?:\/\//i.test(c4) || extractDriveId(c4)) imageUrl = fastImageUrl(c4, 1200) || c4;
      else if (/^-?\d+$/.test(c4)) sortOrder = Number(c4);
      if (/^-?\d+$/.test(c5)) sortOrder = Number(c5);
      else if (!imageUrl && (/^https?:\/\//i.test(c5) || extractDriveId(c5))) imageUrl = fastImageUrl(c5, 1200) || c5;
      let status = '';
      if (['ACTIVE', 'TRUE', '1'].includes(c6)) status = 'ACTIVE';
      else if (['INACTIVE', 'FALSE', '0'].includes(c6)) status = 'INACTIVE';
      rows.push({ code, name, parentCode, description, imageUrl, sortOrder, status });
    });
    return rows;
  }

  function parseBulkUnits(raw) {
    const rows = [];
    parseSpreadsheetMatrix(raw).forEach(cols => {
      const code = String(cols[0] || '').trim().toUpperCase();
      const name = String(cols[1] || '').trim();
      if (!code || !name) return;
      if (['UNIT_CODE', 'MÃ ĐƠN VỊ', 'MÃ ĐVT', 'CODE'].includes(code) || ['UNIT_NAME', 'TÊN ĐƠN VỊ'].includes(name.toUpperCase())) return;
      rows.push({
        unit_code: code,
        unit_name: name,
        description: String(cols[2] || '').trim()
      });
    });
    return rows;
  }

  function parseBulkProducts(raw) {
    const rows = [];
    parseSpreadsheetMatrix(raw).forEach(c => {
      const sku = String(c[0] || '').trim().toUpperCase();
      const product_name = String(c[1] || '').trim();
      if (!sku || !product_name || ['SKU', 'MÃ HÀNG', 'MÃ SP'].includes(sku) || ['PRODUCT_NAME', 'TÊN SẢN PHẨM'].includes(product_name.toUpperCase())) return;
      const row = {
        sku,
        product_name,
        category_code: String(c[2] || '').trim().toUpperCase(),
        unit_code: String(c[3] || '').trim().toUpperCase()
      };
      const pVal = parseSpreadsheetNumber(c[4]);
      if (pVal !== undefined) row.unit_price = Math.round(pVal);
      const wg = parseSpreadsheetNumber(c[5]);
      if (wg !== undefined) row.weight_gram = wg;
      const vm = parseSpreadsheetNumber(c[6]);
      if (vm !== undefined) row.volume_ml = vm;
      const cq = parseSpreadsheetNumber(c[7]);
      if (cq !== undefined) row.carton_quantity = cq;
      if (c[8]) row.main_image_url = fastImageUrl(c[8], 1200) || c[8];
      if (c[9]) row.brand = c[9];
      if (c[10]) row.material = c[10];
      if (c[11]) row.barcode = c[11];
      const lm = parseSpreadsheetNumber(c[12]);
      if (lm !== undefined) row.length_mm = lm;
      const wm = parseSpreadsheetNumber(c[13]);
      if (wm !== undefined) row.width_mm = wm;
      const hm = parseSpreadsheetNumber(c[14]);
      if (hm !== undefined) row.height_mm = hm;
      const cwk = parseSpreadsheetNumber(c[15]);
      if (cwk !== undefined) row.carton_weight_kg = cwk;
      if (c[16]) row.description = c[16];
      if (c[17] !== '' && c[17] != null) {
        row.is_featured = ['TRUE', '1', 'YES', 'CÓ'].includes(String(c[17]).trim().toUpperCase());
      }
      if (c[19]) row.pack_spec = String(c[19]).trim();
      const pc = parseSpreadsheetNumber(c[20]); if (pc !== undefined) row.price_cai = Math.round(pc);
      const ph = parseSpreadsheetNumber(c[21]); if (ph !== undefined) row.price_hop = Math.round(ph);
      const pl = parseSpreadsheetNumber(c[22]); if (pl !== undefined) row.price_lo = Math.round(pl);
      const pt = parseSpreadsheetNumber(c[23]); if (pt !== undefined) row.price_thung = Math.round(pt);
      rows.push(row);
    });
    return rows;
  }

  function parseBulkPrices(raw) {
    const rows = [];
    parseSpreadsheetMatrix(raw).forEach(c => {
      const sku = String(c[0] || '').trim().toUpperCase();
      if (!sku || ['SKU', 'MÃ HÀNG', 'MÃ SP'].includes(sku) || c.length < 2) return;
      const rawPrice = String(c[1] || '').trim();
      if (!rawPrice) return;
      const parsedPrice = parseSpreadsheetNumber(rawPrice);
      if (parsedPrice === undefined || parsedPrice < 0) return;
      const unit_price = Math.round(parsedPrice);
      const minRaw = parseSpreadsheetNumber(c[2]);
      const min_quantity = minRaw !== undefined ? Math.max(1, minRaw) : 1;
      const maxRaw = parseSpreadsheetNumber(c[3]);
      const max_quantity = maxRaw !== undefined ? maxRaw : '';
      const row = { sku, unit_price, min_quantity, max_quantity };
      if (c[4]) row.price_list_code = String(c[4]).trim().toUpperCase();
      if (c[5]) row.unit_code = String(c[5]).trim().toUpperCase();
      if (c[7]) row.valid_from = String(c[7]).trim();
      if (c[8]) row.valid_to = String(c[8]).trim();
      rows.push(row);
    });
    return rows;
  }

  function parseBulkCustomers(raw) {
    const rows = [];
    parseSpreadsheetMatrix(raw).forEach(c => {
      const customer_name = String(c[0] || '').trim();
      if (!customer_name || ['TÊN KHÁCH HÀNG', 'CUSTOMER_NAME'].includes(customer_name.toUpperCase())) return;
      rows.push({
        customer_name,
        phone: String(c[1] || '').trim(),
        customer_type: String(c[2] || '').trim().toUpperCase(),
        province: String(c[3] || '').trim(),
        district: String(c[4] || '').trim(),
        address_line: String(c[5] || '').trim(),
        tax_code: String(c[6] || '').trim(),
        company_name: String(c[7] || '').trim(),
        email: String(c[8] || '').trim(),
        notes: String(c[9] || '').trim(),
        customer_code: String(c[10] || '').trim().toUpperCase(),
        ward: String(c[11] || '').trim()
      });
    });
    return rows;
  }

  function parseBulkReceiptLines(raw) {
    const rows = [];
    parseSpreadsheetMatrix(raw).forEach(c => {
      const sku = String(c[0] || '').trim().toUpperCase();
      if (!sku || ['SKU', 'MÃ HÀNG', 'MÃ SP'].includes(sku)) return;
      const exp = parseSpreadsheetNumber(c[1]) || 0;
      const recParsed = parseSpreadsheetNumber(c[2]);
      const rec = recParsed !== undefined ? recParsed : exp;
      const dmg = parseSpreadsheetNumber(c[3]) || 0;
      const rej = parseSpreadsheetNumber(c[4]) || 0;
      rows.push({
        sku,
        quantity_expected: exp,
        quantity_received: rec,
        quantity_damaged: dmg,
        quantity_rejected: rej,
        notes: String(c[5] || '').trim()
      });
    });
    return rows;
  }

  function parseBulkDebtHandoverSlips(raw) {
    const rows = [];
    const looksLikeDate = v => /^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/.test(String(v || '').trim());
    const parseMoneyInt = v => {
      const cleaned = String(v == null ? '' : v).trim().replace(/[^\d.,-]/g, '');
      if (!cleaned) return NaN;
      // Handle Vietnamese thousand separators (e.g. 1.500.000 or 1,500,000)
      if (/^\d{1,3}([.,]\d{3})+$/.test(cleaned)) return Number(cleaned.replace(/[.,]/g, ''));
      const num = parseSpreadsheetNumber(cleaned);
      return num === undefined ? NaN : Math.round(num);
    };
    parseSpreadsheetMatrix(raw).forEach(c => {
      const c0 = String(c[0] || '').trim();
      if (!c0) return;
      const head0 = c0.toUpperCase();
      if (['SLIP_CODE', 'MÃ PHIẾU', 'MA_PHIEU', 'NGÀY', 'NGÀY PHIẾU', 'DATE'].includes(head0)) return;

      // Auto-detect Legacy KV Debt paste format: Ngày | Khách hàng | Mã phiếu | Số tiền | Người giao | Ngày giao
      if (looksLikeDate(c0) && c[2] && Number.isFinite(parseMoneyInt(c[3])) && parseMoneyInt(c[3]) > 0) {
        rows.push({
          slip_code: String(c[2] || '').trim(),
          slip_date: c0,
          customer_name: String(c[1] || '').trim(),
          customer_phone: '',
          assigned_amount: parseMoneyInt(c[3]),
          due_date: '',
          deliverer_name: String(c[4] || '').trim(),
          delivery_date: String(c[5] || '').trim(),
          order_code: '',
          notes: String(c[6] || '').trim()
        });
        return;
      }

      // Standard 10-column template: slip_code | slip_date | customer_name | customer_phone | assigned_amount | due_date | deliverer_name | delivery_date | order_code | notes
      const amt = parseMoneyInt(c[4]);
      const custName = String(c[2] || '').trim();
      if (!custName || !Number.isFinite(amt) || amt <= 0) return;
      rows.push({
        slip_code: c0,
        slip_date: String(c[1] || '').trim(),
        customer_name: custName,
        customer_phone: String(c[3] || '').trim(),
        assigned_amount: amt,
        due_date: String(c[5] || '').trim(),
        deliverer_name: String(c[6] || '').trim(),
        delivery_date: String(c[7] || '').trim(),
        order_code: String(c[8] || '').trim(),
        notes: String(c[9] || '').trim()
      });
    });
    return rows;
  }

  function openCatalogBulkCategoryModal() {
    openModal('📥 Nhập / Cập nhật Danh mục hàng loạt (1-Click Atomic)',
      '<p class="mn-muted">Dán trực tiếp từ Excel/CSV (chuẩn round-trip 7 cột): <code>Mã DM | Tên DM | DM cha (NULL) | Mô tả | Link Ảnh/ID Drive | Thứ tự | Trạng thái</code>.</p>' +
      '<form class="mn-form-grid" data-form="catalog-bulk-category-apply">' +
        ioTemplateBarHtml('categories', 'mn-cat-bulk-cat-text') +
        '<textarea id="mn-cat-bulk-cat-text" name="raw" class="mn-bulk-textarea mn-span-2" required placeholder="CTG-001\tĐồ Uống\tNULL\tMô tả...\t\t1\tACTIVE"></textarea>' +
        '<div id="mn-cat-bulk-cat-preview" class="mn-span-2"></div>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">Nhập / Cập nhật 1 lần lên máy chủ</button>' +
      '</form>'
    );
  }

  function openCatalogBulkUnitModal() {
    openModal('📥 Nhập / Cập nhật Đơn vị tính hàng loạt',
      '<p class="mn-muted">Dán trực tiếp từ Excel/CSV: <code>Mã ĐVT | Tên ĐVT | Mô tả</code>.</p>' +
      '<form class="mn-form-grid" data-form="catalog-bulk-unit-apply">' +
        ioTemplateBarHtml('units', 'mn-cat-bulk-unit-text') +
        '<textarea id="mn-cat-bulk-unit-text" name="raw" class="mn-bulk-textarea mn-span-2" required placeholder="THUNG\tThùng\tĐơn vị đóng thùng tiêu chuẩn"></textarea>' +
        '<div id="mn-cat-bulk-unit-preview" class="mn-span-2"></div>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">Nhập / Cập nhật ĐVT hàng loạt</button>' +
      '</form>'
    );
  }

  function openCatalogBulkProductModal() {
    const ws = state.catalogWorkspace || {};
    const cats = (ws.categories || []).filter(c => c.status === 'ACTIVE');
    const units = (ws.units || []).filter(u => u.status === 'ACTIVE');
    const pls = (ws.priceLists || []).filter(l => l.status === 'ACTIVE');
    openModal('📥 Nhập / Cập nhật Hàng hóa + Giá + Ảnh Drive (Excel / CSV)',
      '<p class="mn-muted">Chuẩn 19 cột CSV + 5 cột mở rộng quy cách/đa ĐVT (tuỳ chọn từ cột 20): <code>SKU | Tên SP | Mã DM | Mã ĐVT | Giá | g | ml | SP/thùng | Ảnh Drive | Hãng | Chất liệu | Barcode | D | R | C | Kg/thùng | Mô tả | Nổi bật | Trạng thái | Quy cách (6x12=72) | Giá Cái | Giá Hộp | Giá Lố | Giá Thùng</code>.</p>' +
      '<form class="mn-form-grid" data-form="catalog-bulk-product-apply">' +
        '<label>Danh mục mặc định<select name="default_category_id"><option value="">Theo mã DM từng dòng</option>' + optHtml(cats, 'categoryId', c => c.categoryCode + ' · ' + c.categoryName) + '</select></label>' +
        '<label>ĐVT mặc định<select name="default_unit_id"><option value="">Theo mã ĐVT từng dòng</option>' + optHtml(units, 'unitId', u => u.unitCode + ' · ' + u.unitName) + '</select></label>' +
        '<label class="mn-span-2">Bảng giá gắn đơn giá inline<select name="default_price_list_id"><option value="">' + (pls.length ? 'Mặc định: ' + esc(pls[0].priceListCode) : 'Tự tạo &amp; gán Bảng giá bán lẻ (PL-RETAIL)') + '</option>' + optHtml(pls, 'priceListId', l => l.priceListCode + ' · ' + l.priceListName, pls[0] && pls[0].priceListId) + '</select></label>' +
        ioTemplateBarHtml('products', 'mn-cat-bulk-prod-text') +
        '<textarea id="mn-cat-bulk-prod-text" name="raw" class="mn-bulk-textarea mn-span-2" required placeholder="LG-CUP-350\tLy Lotus 350ml\tCTG-003\tBOX\t250000\t2000\t350\t24\t1ABC_DriveID\tLotus Glass\tThủy tinh"></textarea>' +
        '<div id="mn-cat-bulk-prod-preview" class="mn-span-2"></div>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">Xử lý toàn bộ trong 1 lần</button>' +
      '</form>'
    );
  }

  function openCrmBulkModal() {
    openModal('📥 Nhập Khách hàng + Địa chỉ + Sales hàng loạt',
      '<p class="mn-muted">Chuẩn 12 cột: <code>Tên KH | SĐT | Nhóm | Tỉnh/TP | Quận/Huyện | Địa chỉ | MST | Công ty | Email | Ghi chú | Mã KH | Phường/Xã</code>.</p>' +
      '<form class="mn-form-grid" data-form="crm-bulk-apply">' +
        '<label>Nhóm KH mặc định<select name="default_customer_type"><option value="RETAIL">RETAIL</option><option value="WHOLESALE">WHOLESALE</option><option value="AGENT">AGENT</option><option value="HORECA">HORECA</option><option value="COLLABORATOR">COLLABORATOR</option></select></label>' +
        '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="skipDuplicates" value="1" checked> Tự bỏ qua KH trùng SĐT/MST</label>' +
        ioTemplateBarHtml('customers', 'mn-crm-bulk-text') +
        '<textarea id="mn-crm-bulk-text" name="raw" class="mn-bulk-textarea mn-span-2" required placeholder="Nhà hàng Á Đông\t0901234567\tHORECA\tTP.HCM\tQuận 1\t88 Nguyễn Huệ\t0301234567"></textarea>' +
        '<div id="mn-crm-bulk-preview" class="mn-span-2"></div>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo khách hàng hàng loạt</button>' +
      '</form>'
    );
  }

  function openCatalogUnitModal(unitId) {
    const u = unitId ? ((state.catalogWorkspace && state.catalogWorkspace.units) || []).find(x => x.unitId === unitId) : null;
    const isEdit = !!u;
    openModal(isEdit ? 'Sửa đơn vị tính' : 'Thêm đơn vị tính',
      '<form class="mn-form-grid" data-form="' + (isEdit ? 'catalog-edit-unit' : 'catalog-create-unit') + '">' +
        (isEdit ? '<input type="hidden" name="unitId" value="' + esc(u.unitId) + '">' : '<label>Mã đơn vị<input name="unit_code" required placeholder="BOX"></label>') +
        '<label>Tên đơn vị<input name="unit_name" required value="' + esc(u ? u.unitName : '') + '"></label>' +
        '<label class="mn-span-2">Mô tả<input name="description" value="' + esc(u ? (u.description || '') : '') + '"></label>' +
        (isEdit ? '<label class="mn-span-2">Lý do sửa<input name="reason" required value="Cập nhật đơn vị tính"></label>' : '') +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">' + (isEdit ? 'Lưu đơn vị' : 'Tạo đơn vị') + '</button>' +
      '</form>'
    );
  }

  function openPosPasteExcelModal() {
    openModal('📥 Dán nhanh mã SKU + Số lượng từ Excel',
      '<p class="mn-muted">Sao chép 2 cột từ Excel/CSV (VD: <code>LG-CUP-350\t12</code>, ngăn cách bằng Tab, dấu phẩy hoặc dấu cách).</p>' +
      '<form class="mn-form-grid" data-form="pos-paste-excel">' +
        ioTemplateBarHtml('pos_items', 'mn-pos-excel-text') +
        '<textarea id="mn-pos-excel-text" name="raw" class="mn-bulk-textarea mn-span-2" required placeholder="LG-CUP-350\t12\nLG-JUG-02\t6"></textarea>' +
        '<div id="mn-pos-excel-preview" class="mn-span-2 mn-muted" style="font-size:12.5px;"></div>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">Nạp các dòng khớp vào giỏ POS</button>' +
      '</form>'
    );
  }

  function openPosTemplatesModal() {
    const tpls = loadPosTemplates();
    const tab = activePosTab();
    openModal('💾 Mẫu đơn hàng nhanh POS (' + tpls.length + ')',
      '<form class="mn-form-grid" data-form="pos-save-template">' +
        '<h4 class="mn-span-2">Lưu giỏ hiện tại thành mẫu (' + tab.items.length + ' dòng)</h4>' +
        '<label class="mn-span-2">Tên mẫu đơn (VD: Combo Quán Cafe Q1)<input name="name" required placeholder="Nhập tên mẫu…"></label>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit"' + (!tab.items.length ? ' disabled' : '') + '>Lưu thành mẫu dùng lại</button>' +
      '</form>' +
      '<h4 class="mn-mt">Danh sách mẫu đã lưu</h4>' +
      (tpls.length
        ? '<div class="mn-table-wrap"><table><thead><tr><th>Tên mẫu</th><th>Số dòng</th><th>Thao tác</th></tr></thead><tbody>' +
          tpls.map((tp, idx) =>
            '<tr><td><strong>' + esc(tp.name) + '</strong><br><small>' + esc((tp.items || []).slice(0, 3).map(x => x.sku + ' x' + x.quantity).join(', ')) + '</small></td>' +
            '<td>' + (tp.items || []).length + '</td>' +
            '<td><div class="mn-row-actions">' +
              '<button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="pos-load-template" data-index="' + idx + '">Nạp vào đơn</button>' +
              '<button type="button" class="mn-btn mn-danger mn-btn-sm" data-action="pos-del-template" data-index="' + idx + '">Xóa</button>' +
            '</div></td></tr>'
          ).join('') + '</tbody></table></div>'
        : '<p class="mn-empty">Chưa lưu mẫu đơn nào.</p>')
    );
  }

  function openCatalogBulkPriceModal() {
    const ws = state.catalogWorkspace || {};
    const actPls = (ws.priceLists || []).filter(l => l.status === 'ACTIVE');
    const selPl = state.priceBatchListId || (actPls[0] && actPls[0].priceListId) || '';
    if (!actPls.length) { note('Chưa có bảng giá đang hoạt động.', true); return; }
    state.priceBatchListId = selPl;
    openModal('📥 Công cụ Cập nhật & Nhập giá bậc thang (1-Click Atomic)',
      '<form class="mn-form-grid" data-form="catalog-bulk-price-apply">' +
        '<label class="mn-span-2">Chọn Bảng giá mặc định (khi dòng CSV không ghi Mã bảng giá)<select id="mn-bulk-pl-select" name="priceListId" required>' +
          optHtml(actPls, 'priceListId', l => l.priceListCode + ' · ' + l.priceListName, selPl) +
        '</select></label>' +
        '<div class="mn-span-2 mn-chip-bar">' +
          '<button type="button" class="mn-chip-sm" data-action="cat-batch-pct" data-dir="-1">-X% toàn bảng</button>' +
          '<button type="button" class="mn-chip-sm" data-action="cat-batch-pct" data-dir="1">+X% toàn bảng</button>' +
          '<button type="button" class="mn-chip-sm" data-action="cat-batch-round">Làm tròn 1.000đ</button>' +
        '</div>' +
        ioTemplateBarHtml('prices', 'mn-cat-bulk-text') +
        '<label class="mn-span-2">Dán bảng giá Excel/CSV (<code>SKU | Đơn giá [| SL Từ | SL Đến | Mã BG | Mã ĐVT | Tên SP | Từ ngày | Đến ngày]</code>)<textarea id="mn-cat-bulk-text" name="raw" class="mn-bulk-textarea" required placeholder="LG-CUP-350\t245000\t1\t9\nLG-CUP-350\t230000\t10"></textarea></label>' +
        '<label class="mn-span-2">Lý do cập nhật giá (bắt buộc)<input name="reason" required value="Điều chỉnh giá hàng loạt từ Excel/Pricing Studio"></label>' +
        '<div id="mn-cat-bulk-preview" class="mn-span-2"></div>' +
        '<button class="mn-btn mn-primary mn-span-2" type="submit">Áp dụng 1 lần lên máy chủ</button>' +
      '</form>'
    );
  }

  // ==================== CLICK / SUBMIT / INPUT / CHANGE HANDLERS ====================

  async function onClick(e) {
    const bd = $('#mn-modal-backdrop');
    if (bd && e.target === bd) { closeModal(); return; }

    const ct = e.target.closest('[data-customer]');
    if (ct) { loadCustomer(ct.dataset.customer); return; }

    const st = e.target.closest('[data-staff]');
    if (st) { loadStaff(st.dataset.staff); return; }

    const a = e.target.closest('[data-action]');
    if (!a) return;
    const act = a.dataset.action;

    if (act === 'modal-close') { closeModal(); return; }
    if (act === 'cust-pick-card-unit') {
      state.cardUnitChoice[a.dataset.id] = a.dataset.unit || '';
      const p = $('#mn-product-grid');
      const wx = window.scrollX || 0, wy = window.scrollY || 0;
      renderCatalogGridOnly();
      if (p) try { window.scrollTo(wx, wy); } catch (_) {}
      return;
    }
    if (act === 'cust-filter-cat') {
      state.custCatFilterId = String(a.dataset.id || '');
      state.catalogVisible = 24;
      await loadCustomer('catalog', { keepCache: true, silentUpdate: true, silentRevalidate: true });
      return;
    }
    if (act === 'cust-set-unit-pref') {
      const mode = a.dataset.mode === 'MANUAL' ? 'MANUAL' : 'AUTO';
      const code = String(a.dataset.code || '');
      state.cardUnitChoice = {};
      if (state.custUnitPref) {
        state.custUnitPref = Object.assign({}, state.custUnitPref, {
          mode: mode,
          source: mode === 'MANUAL' ? 'MANUAL' : 'HISTORY_AUTO',
          effectiveUnitCode: code || state.custUnitPref.detectedUnitCode || 'CAI',
          effectiveUnitLabel: ({ CAI: 'Cái', HOP: 'Hộp', LO: 'Lố', THUNG: 'Thùng' }[code]) || state.custUnitPref.detectedUnitName || code || 'Cái'
        });
      }
      await loadCustomer('catalog', { keepCache: true, silentUpdate: true, silentRevalidate: true });
      await task(a, async () => {
        const res = await mnBackend2Request('mnCatalogSaveCustomerUnitPref', { input: { mode, preferred_unit_code: code } });
        state.custUnitPref = res;
        invalidateCustomerCaches(['custCatalogCache']);
        await softRefreshCustomer('catalog', ['custCatalogCache']);
        note('Đã chuyển đơn vị hiển thị giá sang ' + (res.effectiveUnitLabel || res.effectiveUnitCode) + '.');
      });
      return;
    }
    if (act === 'add-cart' || act === 'cust-prod-modal-add') {
      const x = state.products[Number(a.dataset.index)];
      if (x) {
        const qInput = act === 'cust-prod-modal-add' ? $('#mn-cust-modal-qty') : null;
        const uSelect = act === 'cust-prod-modal-add' ? $('#mn-cust-modal-unit') : null;
        const addQty = qInput ? Math.max(1, Math.min(999, Math.floor(Number(qInput.value) || 1))) : 1;
        const wantedUnitId = (uSelect && uSelect.value) || a.dataset.unit || (state.cardUnitChoice && state.cardUnitChoice[x.productId]) || '';
        const opts = Array.isArray(x.unitOptions) ? x.unitOptions : [];
        const pickedOpt = opts.find(o => String(o.unitId) === String(wantedUnitId)) || prodSelectedUnitOption(x);
        const effUnitId = String((pickedOpt && pickedOpt.unitId) || x.unitId || '');
        const effUnitName = (pickedOpt && pickedOpt.unitName) || x.unitName || '';
        const effPrice = pickedOpt && pickedOpt.unitPrice != null ? pickedOpt.unitPrice : x.refPrice;
        const effFactor = Number((pickedOpt && pickedOpt.pieceFactor) || 1);
        const old = state.cart.find(z => z.productId === x.productId && String(z.unitId || x.unitId || '') === effUnitId);
        if (old) {
          old.quantity = Math.min(999, Number(old.quantity) + addQty);
          if (effPrice != null) old.refPrice = effPrice;
          old.unitName = effUnitName;
          old.pieceFactor = effFactor;
          if (x.cartonQuantity != null) old.cartonQuantity = x.cartonQuantity;
        } else {
          state.cart.push({
            productId: x.productId, productName: x.productName, sku: x.sku, unitId: effUnitId,
            unitName: effUnitName, pieceFactor: effFactor, refPrice: effPrice != null ? effPrice : null,
            cartonQuantity: x.cartonQuantity || '', quantity: addQty
          });
        }
        saveCart();
        refreshCartBadge();
        if (act === 'cust-prod-modal-add') closeModal();
        note('Đã thêm "' + x.productName + '" (' + addQty + (effUnitName ? ' ' + effUnitName : '') + ') vào giỏ.');
      }
      return;
    }
    if (act === 'cust-prod-detail') {
      const idx = Number(a.dataset.index);
      const x = state.products[idx];
      if (!x) return;
      let gal = [];
      if (x.galleryJson) {
        try { const arr = JSON.parse(x.galleryJson); if (Array.isArray(arr)) gal = arr.map(u => String(u || '').trim()).filter(Boolean); }
        catch (_) { gal = String(x.galleryJson).split(/[\r\n,;]+/).map(u => u.trim()).filter(Boolean); }
      }
      const allImgs = [x.mainImageUrl].concat(gal).map(u => fastImageUrl(u, 600) || safeImageUrl(u)).filter((v, i, arr) => v && arr.indexOf(v) === i);
      const dims = (x.lengthMm || x.widthMm || x.heightMm) ? [x.lengthMm || '?', x.widthMm || '?', x.heightMm || '?'].join(' × ') + ' mm' : '—';
      let extraSpecs = [];
      if (x.specificationsJson) {
        try {
          const sp = JSON.parse(x.specificationsJson);
          if (sp && typeof sp === 'object') {
            Object.keys(sp).forEach(k => { if (k !== 'i18n' && k !== 'packaging' && sp[k] !== '' && typeof sp[k] !== 'object') extraSpecs.push([k, sp[k]]); });
          }
        } catch (_) {}
      }
      const tiers = Array.isArray(x.priceTiers) ? x.priceTiers : [];
      const uOpts = Array.isArray(x.unitOptions) ? x.unitOptions : [];
      const activeOpt = prodSelectedUnitOption(x);
      const dispPrice = activeOpt && activeOpt.unitPrice != null ? activeOpt.unitPrice : x.refPrice;
      const packStr = (x.packaging && x.packaging.formula) || (x.cartonQuantity ? Number(x.cartonQuantity) + ' sp/thùng' : '—');
      openModal(x.productName + ' (' + x.sku + ')',
        '<div style="display:grid;grid-template-columns:minmax(180px,230px) 1fr;gap:16px;align-items:start;">' +
          '<div>' +
            (allImgs[0] ? '<img id="mn-cust-modal-main-img" style="width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:10px;border:1px solid var(--mn-line);" src="' + esc(allImgs[0]) + '" alt="' + esc(x.productName) + '">' : '<div class="mn-thumb-fallback" style="width:100%;height:180px;">Lotus Glass</div>') +
            (allImgs.length > 1 ? '<div class="mn-gallery-strip">' + allImgs.map((u, gi) => '<img class="mn-gallery-thumb' + (gi === 0 ? ' active' : '') + '" data-action="cust-gal-pick" data-src="' + esc(u) + '" src="' + esc(u) + '" alt="">').join('') + '</div>' : '') +
          '</div>' +
          '<div>' +
            (dispPrice != null ? '<div style="font-size:20px;font-weight:800;color:var(--mn-primary);">' + money(dispPrice) + ' <small style="font-size:12px;color:var(--mn-muted);">/' + esc((activeOpt && activeOpt.unitName) || x.unitName || 'đv') + '</small></div>' : '<p class="mn-muted">' + esc(t('priceAuto')) + '</p>') +
            (uOpts.length > 1 ? '<div class="mn-table-wrap mn-mt-sm"><table><thead><tr><th>Đơn vị tính</th><th>Quy đổi</th><th>Đơn giá</th></tr></thead><tbody>' + uOpts.map(uo => '<tr><td><strong>' + esc(uo.unitName) + '</strong></td><td>' + Number(uo.pieceFactor || 1) + ' Cái</td><td><strong>' + (uo.unitPrice != null ? money(uo.unitPrice) : '—') + '</strong>' + (uo.isDerived ? ' <small class="mn-muted">(quy đổi)</small>' : '') + '</td></tr>').join('') + '</tbody></table></div>' : '') +
            '<table class="mn-detail-specs"><tbody>' +
              '<tr><th>Mã SKU / Barcode</th><td>' + esc(x.sku) + (x.barcode ? ' · ' + esc(x.barcode) : '') + '</td></tr>' +
              '<tr><th>Danh mục / ĐVT gốc</th><td>' + esc(x.categoryName || '—') + ' (' + esc(x.categoryCode || '') + ') · ' + esc(x.unitName || '—') + '</td></tr>' +
              '<tr><th>Thương hiệu / Chất liệu</th><td>' + esc([x.brand, x.material].filter(Boolean).join(' · ') || '—') + '</td></tr>' +
              '<tr><th>Dung tích / Kích thước</th><td>' + (x.volumeMl ? Number(x.volumeMl) + ' ml · ' : '') + esc(dims) + '</td></tr>' +
              '<tr><th>Trọng lượng / Quy cách</th><td>' + (x.weightGram ? Number(x.weightGram) + ' g · ' : '') + esc(packStr) + (x.cartonWeightKg ? ' (' + Number(x.cartonWeightKg) + ' kg/thùng)' : '') + '</td></tr>' +
              extraSpecs.map(([k, v]) => '<tr><th>' + esc(k) + '</th><td>' + esc(String(v)) + '</td></tr>').join('') +
            '</tbody></table>' +
            (tiers.length ? '<h4>Bảng giá theo số lượng</h4><div class="mn-table-wrap"><table><thead><tr><th>Bậc SL</th><th>ĐVT</th><th>Đơn giá</th></tr></thead><tbody>' + tiers.map(tr => '<tr><td>' + tr.minQuantity + (tr.maxQuantity ? ' – ' + tr.maxQuantity : '+') + '</td><td>' + esc(tr.unitName || x.unitName) + '</td><td><strong>' + money(tr.unitPrice) + '</strong></td></tr>').join('') + '</tbody></table></div>' : '') +
            (x.description ? '<p class="mn-mt-sm" style="font-size:13px;">' + esc(x.description) + '</p>' : '') +
            '<div class="mn-row-actions mn-mt-sm">' +
              (uOpts.length > 1 ? '<select id="mn-cust-modal-unit" style="min-height:38px;padding:6px 8px;border-radius:8px;border:1px solid var(--mn-line);">' + uOpts.map(uo => '<option value="' + esc(uo.unitId) + '"' + (String(uo.unitId) === String(activeOpt.unitId) ? ' selected' : '') + '>' + esc(uo.label) + (uo.unitPrice != null ? ' · ' + money(uo.unitPrice) : '') + '</option>').join('') + '</select>' : '') +
              '<input id="mn-cust-modal-qty" type="number" min="1" max="999" value="1" style="width:76px;min-height:38px;padding:6px;border-radius:8px;border:1px solid var(--mn-line);">' +
              '<button type="button" class="mn-btn mn-primary" data-action="cust-prod-modal-add" data-index="' + idx + '">' + esc(t('addCart')) + '</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
      return;
    }
    if (act === 'cust-gal-pick') {
      const mImg = $('#mn-cust-modal-main-img');
      if (mImg && a.dataset.src) mImg.src = a.dataset.src;
      document.querySelectorAll('.mn-gallery-thumb').forEach(el => el.classList.toggle('active', el === a));
      return;
    }
    if (act === 'cust-copy-cart' || act === 'copy-cust-order' || act === 'copy-staff-order' || act === 'pos-copy-summary') {
      let summaryText = '';
      if (act === 'cust-copy-cart') {
        summaryText = 'ĐƠN HÀNG DỰ KIẾN LOTUS GLASS:\n' + state.cart.map((it, idx) => (idx + 1) + '. [' + it.sku + '] ' + it.productName + ' × ' + it.quantity + (it.refPrice ? ' (' + money(it.refPrice) + ')' : '')).join('\n');
      } else if (act === 'pos-copy-summary') {
        const tab = activePosTab();
        const q = tab.quote;
        summaryText = 'BÁO GIÁ POS LOTUS GLASS (' + (tab.customer ? tab.customer.customerName + ' - ' + tab.customer.phone : 'Khách lẻ') + '):\n' +
          tab.items.map((it, idx) => (idx + 1) + '. [' + it.sku + '] ' + it.productName + ' × ' + it.quantity).join('\n') +
          (q ? '\nTổng thanh toán: ' + money(q.grandTotal) + ' (VAT ' + money(q.taxTotal) + ', Ship ' + money(q.deliveryFee) + ')' : '');
      } else if (act === 'copy-cust-order' && window.__mnLastCustOrder) {
        const d = window.__mnLastCustOrder;
        const o = d.order || {}, rec = d.recipient || {};
        summaryText = 'ĐƠN HÀNG ' + (o.order_code || '') + ' (' + (rec.recipient_name || '') + ' - ' + (rec.recipient_phone || '') + '):\n' +
          (d.items || []).map((it, idx) => (idx + 1) + '. [' + it.sku_snapshot + '] ' + it.product_name_snapshot + ' × ' + it.quantity_ordered + ' = ' + money(it.line_total)).join('\n') +
          '\nTổng thanh toán: ' + money(o.grand_total) + ' (Đã thanh toán: ' + money(o.paid_amount_cache) + ')';
      } else if (window.__mnLastPrintOrder) {
        const d = window.__mnLastPrintOrder;
        const o = d.order || {}, rec = d.recipient || {};
        summaryText = 'ĐƠN HÀNG ' + (o.order_code || '') + ' (' + (rec.recipient_name || rec.customer_name || '') + ' - ' + (rec.recipient_phone || '') + '):\n' +
          (d.items || []).map((it, idx) => (idx + 1) + '. [' + it.sku_snapshot + '] ' + it.product_name_snapshot + ' × ' + it.quantity_ordered + ' = ' + money(it.line_total)).join('\n') +
          '\nTổng thanh toán: ' + money(o.grand_total) + ' (Đã thu: ' + money(o.paid_amount_cache) + ')';
      }
      if (summaryText) {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(summaryText).catch(() => {});
        note('Đã copy tóm tắt đơn hàng để gửi Zalo/nhắn tin.');
      }
      return;
    }
    if (act === 'remove-cart') {
      state.cart.splice(Number(a.dataset.index), 1);
      saveCart();
      refreshCartBadge();
      await refreshActiveCartView();
      return;
    }
    if (act === 'cart-dec' || act === 'cart-inc') {
      const idx = Number(a.dataset.index);
      if (state.cart[idx]) {
        const delta = act === 'cart-inc' ? 1 : -1;
        state.cart[idx].quantity = Math.max(1, Math.min(999, Number(state.cart[idx].quantity || 1) + delta));
        saveCart();
        refreshCartBadge();
        await refreshActiveCartView();
      }
      return;
    }
    if (act === 'gps-fill-form') {
      const targetForm = a.closest('form');
      if (targetForm) await captureGpsIntoForm(targetForm, { preserveManualLine: false });
      return;
    }
    if (act === 'guest-panel-mode') {
      state.guestPanelMode = a.dataset.mode === 'auth' ? 'auth' : 'checkout';
      state.guestLastReceipt = state.guestPanelMode === 'checkout' ? state.guestLastReceipt : null;
      render();
      return;
    }
    if (act === 'guest-place-order') {
      const form = $('#mn-guest-checkout-form');
      if (form) await task(a, () => mnGuestPlaceOrder(form));
      return;
    }
    if (act === 'guest-copy-receipt' && state.guestLastReceipt) {
      const rc = state.guestLastReceipt;
      const rs = rc.recipientSummary || {};
      const mapLine = (rs.latitude !== '' && rs.latitude != null) ? ('\nGPS: https://maps.google.com/?q=' + rs.latitude + ',' + rs.longitude) : '';
      const txt = 'ĐƠN HÀNG ' + rc.orderCode + ' (Lotus Glass)\nKhách: ' + (rs.recipientName || '') + ' - ' + (rs.recipientPhone || '') +
        (rs.addressLine ? '\nĐịa chỉ: ' + [rs.addressLine, rs.ward, rs.district, rs.province].filter(Boolean).join(', ') : '') + mapLine +
        '\nTổng thanh toán: ' + money(rc.grandTotal || 0);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
      note('Đã copy thông tin đơn hàng ' + rc.orderCode + ' để gửi Zalo!');
      return;
    }
    if (act === 'catalog-loadmore') { state.catalogVisible += 24; renderCatalogGridOnly(); return; }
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
      if (!SR) { note('Trình duyệt này chưa hỗ trợ tìm kiếm giọng nói.', true); return; }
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
    if (act === 'switch-portal-mode' && hostPortalAttr() !== 'staff') {
      const nextMode = a.dataset.mode === 'staff' ? 'staff' : 'customer';
      state.forcedPortalMode = nextMode;
      state.view = nextMode;
      if (nextMode === 'staff' && !state.staff) {
        render();
        await task(a, async () => {
          const s = await getCurrentStaffSession();
          if (s && s.authenticated) {
            state.staff = s;
            state.activeStaffTab = defaultStaffTab();
            render();
          }
        }, { allowExpired: false });
      } else if (nextMode === 'customer' && !state.customer) {
        render();
        await task(a, async () => {
          const s = await getCurrentCustomerSession();
          if (s && s.authenticated) {
            state.customer = s;
            render();
          }
        }, { allowExpired: false });
      } else {
        render();
      }
      return;
    }
    if (act === 'checkout-start') { loadCustomer('checkout'); return; }
    if (act === 'checkout-place') { await task(a, mnCheckoutPlace); return; }
    if (act === 'customer-order-detail') { await task(a, () => mnLoadCustomerOrderDetail(a.dataset.id)); return; }
    if (act === 'logout-customer') { await task(a, async () => { await logoutCustomer(); resetAllPortalCaches(); state.customer = null; render(); note('Đã đăng xuất.'); }); return; }
    if (act === 'logout-staff') { await task(a, async () => { stopGpsWatcherLocal(); await logoutStaff(); resetAllPortalCaches(); state.staff = null; render(); note('Đã đăng xuất.'); }); return; }
    if (act === 'default-address') { await task(a, async () => { await setDefaultCustomerAddress(a.dataset.id); await softRefreshCustomer('addresses', ['custAddressesCache']); note('Đã cập nhật địa chỉ mặc định.'); }); return; }
    if (act === 'cust-edit-addr-modal') {
      const addr = (state.customerAddressesCache || []).find(x => String(x.address_id) === String(a.dataset.id));
      if (addr) openCustomerAddressModal('', addr, true);
      return;
    }
    if (act === 'cust-redeem-reward') {
      if (!window.confirm('Xác nhận đổi điểm lấy quà tặng này?')) return;
      await task(a, async () => {
        const res = await mnBackend2Request('mnFinanceRedeemReward', { input: { idempotency_key: genKey('RDM'), reward_id: a.dataset.id } });
        note('Đã đổi quà thành công! Số dư còn: ' + Number(res.balanceAfter != null ? res.balanceAfter : res.balance || 0) + ' điểm.');
        await softRefreshCustomer('points', ['custPointsCache']);
      });
      return;
    }

    if (act === 'toggle-staff-density') {
      const next = loadStaffDensity() === 'compact' ? 'comfortable' : 'compact';
      try { localStorage.setItem(STAFF_DENSITY_KEY, next); } catch (_) {}
      const sh = $('.mn-shell', host() || document);
      if (sh) sh.classList.toggle('is-compact', next === 'compact');
      a.setAttribute('aria-pressed', next === 'compact' ? 'true' : 'false');
      a.innerHTML = mnIcon('density') + (next === 'compact' ? 'Bảng: Gọn' : 'Bảng: Thoáng');
      return;
    }

    if (act === 'force-refresh-tab') {
      await task(a, async () => {
        if (state.view === 'staff' && state.staff) await loadStaff(state.activeStaffTab, { forceRefresh: true });
        else if (state.customer) await loadCustomer(state.activeCustomerTab, { forceRefresh: true });
        note('Đã đồng bộ dữ liệu mới nhất.');
      });
      return;
    }
    if (act === 'download-import-template') {
      const tpl = IMPORT_TEMPLATES[a.dataset.tpl];
      if (tpl) exportCsvFile(tpl.filename, tpl.headers, tpl.rows);
      return;
    }

    // Staff sub-navigation & Print
    if (act === 'staff-subtab') {
      const grp = a.dataset.group;
      const nextSub = a.dataset.subtab;
      state.staffSubTabs[grp] = nextSub;
      if (grp === 'debt' && state.activeStaffTab === 'debt-handover' && state.debtWorkspace && !state.debtWorkspace._legacyFallback) {
        if ((nextSub === 'handover' || nextSub === 'self-claim') && !state.debtWorkspace._hasEligibleOrders && (state.debtWorkspace.canDispatch || state.debtWorkspace.canSelfClaim)) {
          await loadStaff('debt-handover', { keepCache: true });
        } else {
          rerenderDebtTabInPlace(false);
        }
        return;
      }
      await loadStaff(state.activeStaffTab, { keepCache: true });
      return;
    }
    if (act === 'print-last-order' && window.__mnLastPrintOrder) {
      const d = window.__mnLastPrintOrder;
      triggerPrintHtml(buildOrderPrintHtml(d.order, d.items, d.recipient));
      return;
    }
    if (act === 'print-last-shipment' && window.__mnLastPrintShipment) {
      const d = window.__mnLastPrintShipment;
      triggerPrintHtml(buildShipmentPrintHtml(d.s, d.items, d.orders));
      return;
    }

    // Overview actions
    if (act === 'overview-quick-confirm') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOrderConfirm', { orderId: a.dataset.id, reason: 'Duyệt nhanh từ Tổng quan' });
        note('Đã xác nhận đơn hàng.');
        await softRefreshStaff('overview', ['overviewOrdersCache', 'staffOrdersCache', 'invWorkspace']);
      });
      return;
    }
    if (act === 'overview-export-csv' && window.__mnLastOverviewReport) {
      const rows = (window.__mnLastOverviewReport.orders || []).map(o => [
        o.order_code, shortDate(o.order_date), o.customer_name || '', o.recipient_phone || '',
        o.fulfillment_status, o.payment_status, Number(o.grand_total || 0), Number(o.paid_amount_cache || 0)
      ]);
      exportCsvFile('bao-cao-tong-quan-' + localIsoDate() + '.csv',
        ['Ma_Don', 'Ngay_Dat', 'Khach_Hang', 'SDT', 'Trang_Thai', 'Thanh_Toan', 'Tong_Tien', 'Da_Thu'], rows);
      return;
    }

    // Orders actions
    if (act === 'staff-filter-orders') {
      state.staffOrderSearch = (($('#mn-staff-order-search') && $('#mn-staff-order-search').value) || '').trim();
      state.staffOrderFromDate = ($('#mn-staff-order-from') && $('#mn-staff-order-from').value) || '';
      state.staffOrderToDate = ($('#mn-staff-order-to') && $('#mn-staff-order-to').value) || '';
      await loadStaff('orders');
      return;
    }
    if (act === 'staff-order-status-pill') {
      state.staffOrderFilter = a.dataset.status || '';
      await loadStaff('orders');
      return;
    }
    if (act === 'staff-order-date-pill') {
      const preset = a.dataset.preset || '';
      state.staffOrderDatePreset = preset;
      const rng = datePresetRange(preset);
      state.staffOrderFromDate = rng.from;
      state.staffOrderToDate = rng.to;
      await loadStaff('orders');
      return;
    }
    if (act === 'orders-export-csv' || act === 'orders-bulk-export') {
      const selSet = new Set(state.selectedOrderIds || []);
      const list = (state.lastOrdersList || []).filter(x => act === 'orders-export-csv' || selSet.has(String(x.sales_order_id)));
      exportCsvFile('don-hang-' + localIsoDate() + '.csv',
        ['Ma_Don', 'Khach_Hang', 'SDT', 'Ngay_Dat', 'So_Dong', 'Hoan_Tat', 'Thanh_Toan', 'Giao_Van', 'Tong_Tien', 'Da_Thu'],
        list.map(x => [x.order_code, x.customer_name || '', x.recipient_phone || '', shortDate(x.order_date), Number(x.item_count || 0), x.fulfillment_status, x.payment_status, x.delivery_status, Number(x.grand_total || 0), Number(x.paid_amount_cache || 0)]));
      return;
    }
    if (act === 'orders-bulk-clear') {
      state.selectedOrderIds = [];
      await loadStaff('orders');
      return;
    }
    if (act === 'orders-bulk-confirm') {
      const selSet = new Set(state.selectedOrderIds || []);
      const targets = (state.lastOrdersList || []).filter(x => selSet.has(String(x.sales_order_id)) && x.fulfillment_status === 'DRAFT');
      if (!targets.length) { note('Không có đơn DRAFT nào trong các dòng đã chọn.', true); return; }
      if (!window.confirm('Xác nhận hàng loạt ' + targets.length + ' đơn DRAFT đã chọn?')) return;
      await task(a, async () => {
        let ok = 0;
        for (const tOrder of targets) {
          await mnBackend2StaffRequest('mnOrderConfirm', { orderId: tOrder.sales_order_id, reason: 'Duyệt hàng loạt từ danh sách đơn' });
          ok += 1;
        }
        state.selectedOrderIds = [];
        note('Đã xác nhận thành công ' + ok + ' đơn hàng.');
        await softRefreshStaff('orders', ['staffOrdersCache', 'overviewOrdersCache', 'invWorkspace', 'finWorkspace']);
      });
      return;
    }
    if (act === 'orders-bulk-print') {
      const selSet = new Set(state.selectedOrderIds || []);
      const ids = (state.lastOrdersList || []).filter(x => selSet.has(String(x.sales_order_id))).map(x => x.sales_order_id).slice(0, 12);
      if (!ids.length) return;
      await task(a, async () => {
        const details = await Promise.all(ids.map(id => mnBackend2StaffRequest('mnOrderGetDetail', { orderId: id })));
        const html = details.map((d, i) => {
          let rec = {};
          try { rec = JSON.parse((d.order && d.order.recipient_snapshot_json) || '{}'); } catch (_) {}
          return '<div style="' + (i < details.length - 1 ? 'page-break-after:always;' : '') + '">' + buildOrderPrintHtml(d.order || {}, d.items || [], rec) + '</div>';
        }).join('');
        triggerPrintHtml(html);
      });
      return;
    }
    if (act === 'pos-copy-order') {
      await task(a, () => posCloneOrderToNewTab(a.dataset.id));
      return;
    }
    if (act === 'staff-order-detail' || act === 'staff-order-detail-modal') {
      closeModal();
      await task(a, () => mnLoadStaffOrderDetail(a.dataset.id));
      return;
    }
    if (act === 'staff-order-confirm' || act === 'staff-order-confirm-list') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOrderConfirm', { orderId: a.dataset.id, reason: 'Xác nhận đơn từ cổng nội bộ' });
        note('Đã xác nhận đơn hàng.');
        if (act === 'staff-order-confirm') {
          invalidateStaffCaches(['staffOrdersCache', 'overviewOrdersCache', 'invWorkspace', 'finWorkspace']);
          await mnLoadStaffOrderDetail(a.dataset.id);
        } else {
          await softRefreshStaff('orders', ['staffOrdersCache', 'overviewOrdersCache', 'invWorkspace', 'finWorkspace']);
        }
      });
      return;
    }
    if (act === 'staff-order-cancel' || act === 'staff-order-cancel-list') {
      const reason = window.prompt('Nhập lý do hủy đơn hàng (bắt buộc):');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOrderCancel', { orderId: a.dataset.id, reason: reason.trim() });
        note('Đã hủy đơn hàng.');
        if (act === 'staff-order-cancel') {
          invalidateStaffCaches(['staffOrdersCache', 'overviewOrdersCache', 'invWorkspace', 'finWorkspace']);
          await mnLoadStaffOrderDetail(a.dataset.id);
        } else {
          await softRefreshStaff('orders', ['staffOrdersCache', 'overviewOrdersCache', 'invWorkspace', 'finWorkspace']);
        }
      });
      return;
    }
    if (act === 'staff-order-release') {
      const reason = window.prompt('Nhập lý do giải phóng giữ chỗ tồn kho:');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnInventoryReleaseOrderReservations', { orderId: a.dataset.id, reason: reason.trim() });
        invalidateStaffCaches(['invWorkspace']);
        note('Đã giải phóng giữ chỗ tồn kho.');
        await mnLoadStaffOrderDetail(a.dataset.id);
      });
      return;
    }

    // POS actions
    if (act === 'pos-switch-tab') { state.activePosTabId = a.dataset.id; savePosTabs(); renderPosShell(); return; }
    if (act === 'pos-new-tab') { posAddDraftTab(); return; }
    if (act === 'pos-close-tab') { posCloseTab(a.dataset.id); return; }
    if (act === 'pos-entry-mode') { state.posEntryMode = a.dataset.mode === 'qty' ? 'qty' : 'fast'; renderPosShell(); return; }
    if (act === 'pos-right-pane') { activePosTab().rightPane = a.dataset.pane; savePosTabs(); renderPosShell(); return; }
    if (act === 'pos-add-prod') {
      posAddProduct(a.dataset.id);
      state.posProdQuery = '';
      const inp = $('#mn-pos-prod-search');
      if (inp) { inp.value = ''; inp.focus(); }
      renderPosProdGridAndSuggest();
      return;
    }
    if (act === 'pos-qty-dec' || act === 'pos-qty-inc') {
      const tab = activePosTab();
      const it = tab.items[Number(a.dataset.index)];
      if (it) {
        it.quantity = Math.max(1, Math.round((Number(it.quantity) + (act === 'pos-qty-inc' ? 1 : -1)) * 1000) / 1000);
        tab.quote = null;
        savePosTabs();
        renderPosCartAndSummary();
      }
      return;
    }
    if (act === 'pos-remove-item') {
      const tab = activePosTab();
      tab.items.splice(Number(a.dataset.index), 1);
      tab.quote = null;
      savePosTabs();
      renderPosCartAndSummary();
      renderPosBarTabs();
      return;
    }
    if (act === 'pos-pick-cust') {
      const cust = (state.crmCustomersCache || []).find(c => c.customerId === a.dataset.id);
      if (cust) await task(a, async () => { await posBindCustomer(activePosTab(), cust); renderPosCustArea(); });
      return;
    }
    if (act === 'pos-clear-cust') {
      const tab = activePosTab();
      tab.customer = null; tab.unitPref = null; tab.addresses = []; tab.deliveryOptions = []; tab.address_id = ''; tab.delivery_type = ''; tab.quote = null;
      savePosTabs();
      renderPosCustArea();
      renderPosCartAndSummary();
      return;
    }
    if (act === 'pos-apply-cust-unit') {
      const tab = activePosTab();
      if (!tab.customer) return;
      const prefCode = (tab.unitPref && tab.unitPref.effectiveUnitCode) || tab.customer.preferredUnitCode || '';
      if (!prefCode) return;
      let changed = 0;
      tab.items.forEach(it => {
        const prod = state.products.find(p => p.productId === it.productId);
        const opt = prod && Array.isArray(prod.unitOptions) && prod.unitOptions.find(o => o.canonicalCode === prefCode);
        if (opt && String(it.unitId) !== String(opt.unitId)) {
          it.unitId = opt.unitId;
          it.unitName = opt.unitName;
          it.pieceFactor = Number(opt.pieceFactor || 1);
          if (opt.unitPrice != null) it.refPrice = opt.unitPrice;
          changed++;
        }
      });
      tab.quote = null;
      savePosTabs();
      renderPosCartAndSummary();
      note(changed ? ('Đã chuyển ' + changed + ' dòng trong giỏ sang ĐVT ' + prefCode + '.') : 'Các dòng đã đúng ĐVT ' + prefCode + '.');
      return;
    }
    if (act === 'pos-quote') { await task(a, async () => { await posRunQuote(activePosTab()); note('Đã cập nhật báo giá chính thức từ máy chủ.'); }); return; }
    if (act === 'pos-place') { await task(a, () => posPlaceOrder(activePosTab())); return; }
    if (act === 'pos-print-draft') {
      const tab = activePosTab();
      const q = tab.quote || {};
      const rec = { customer_name: tab.customer ? tab.customer.customerName : 'Khách lẻ', recipient_phone: tab.customer ? tab.customer.phone : '' };
      triggerPrintHtml(buildOrderPrintHtml({ order_code: tab.label, subtotal: q.subtotal || 0, taxTotal: q.taxTotal || 0, deliveryFee: q.deliveryFee || 0, grandTotal: q.grandTotal || 0, customer_note: tab.customer_note }, q.lines || tab.items, rec));
      return;
    }
    if (act === 'pos-quick-orders') { await task(a, openPosQuickOrdersModal); return; }
    if (act === 'pos-quick-confirm') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOrderConfirm', { orderId: a.dataset.id, reason: 'Duyệt nhanh từ POS' });
        note('Đã xác nhận đơn hàng.');
        await openPosQuickOrdersModal();
      });
      return;
    }
    if (act === 'pos-clone-order') {
      await task(a, async () => {
        const d = await mnBackend2StaffRequest('mnOrderGetDetail', { orderId: a.dataset.id });
        const o = d.order || {};
        posAddDraftTab();
        const tab = activePosTab();
        const cust = (state.crmCustomersCache || []).find(c => c.customerId === o.customer_id);
        if (cust) await posBindCustomer(tab, cust);
        tab.items = (d.items || []).map(it => ({
          productId: it.product_id, unitId: it.unit_id, sku: it.sku_snapshot,
          productName: it.product_name_snapshot, refPrice: it.unit_price, quantity: Number(it.quantity_ordered), note: ''
        }));
        savePosTabs();
        closeModal();
        renderPosShell();
        note('Đã nạp đơn ' + o.order_code + ' vào tab mới.');
      });
      return;
    }
    if (act === 'pos-hotkeys-help') {
      openModal('⌨ Phím tắt bán hàng nhanh POS',
        '<div class="mn-table-wrap"><table><thead><tr><th>Phím</th><th>Chức năng</th></tr></thead><tbody>' +
          '<tr><td><span class="mn-kbd">F1</span></td><td>Mở tab đơn hàng mới</td></tr>' +
          '<tr><td><span class="mn-kbd">F3</span></td><td>Đặt con trỏ vào ô tìm sản phẩm + Enter để thêm nhanh</td></tr>' +
          '<tr><td><span class="mn-kbd">F4</span></td><td>Đặt con trỏ vào ô tìm khách hàng</td></tr>' +
          '<tr><td><span class="mn-kbd">F8</span> / <span class="mn-kbd">Alt + S</span></td><td>Lấy báo giá chính thức từ máy chủ</td></tr>' +
          '<tr><td><span class="mn-kbd">F9</span></td><td>Hoàn tất lưu / xác nhận đơn hàng</td></tr>' +
          '<tr><td><span class="mn-kbd">Alt + Q</span></td><td>Mở nhanh hộp thoại Xử lý đặt hàng</td></tr>' +
          '<tr><td><span class="mn-kbd">↑ / ↓ / Enter</span></td><td>Di chuyển nhanh giữa các ô số lượng / ghi chú trong giỏ POS</td></tr>' +
          '<tr><td><span class="mn-kbd">Esc</span></td><td>Đóng hộp thoại hiện tại</td></tr>' +
        '</tbody></table></div>'
      );
      return;
    }
    if (act === 'pos-date-chip') {
      const tab = activePosTab();
      if (a.dataset.offset === 'clear') {
        tab.requested_delivery_at = '';
      } else {
        const dt = new Date();
        dt.setDate(dt.getDate() + Number(a.dataset.offset || 0));
        const hr = String(Number(a.dataset.hour || 9)).padStart(2, '0');
        tab.requested_delivery_at = localIsoDate(dt) + 'T' + hr + ':00';
      }
      savePosTabs();
      const inp = $('#mn-pos-req-time');
      if (inp) inp.value = tab.requested_delivery_at;
      return;
    }
    if (act === 'pos-paste-excel-modal') { openPosPasteExcelModal(); return; }
    if (act === 'pos-templates-modal') { openPosTemplatesModal(); return; }
    if (act === 'pos-load-template') {
      const tpl = (loadPosTemplates())[Number(a.dataset.index)];
      if (tpl && Array.isArray(tpl.items)) {
        const tab = activePosTab();
        tpl.items.forEach(it => posAddProduct(it.productId, it.quantity));
        closeModal();
        note('Đã nạp mẫu "' + tpl.name + '" (' + tpl.items.length + ' dòng).');
      }
      return;
    }
    if (act === 'pos-del-template') {
      const tpls = loadPosTemplates();
      tpls.splice(Number(a.dataset.index), 1);
      savePosTemplates();
      openPosTemplatesModal();
      return;
    }
    if (act === 'inv-export-csv' && state.invWorkspace) {
      exportCsvFile('ton-kho-' + localIsoDate() + '.csv',
        ['Kho', 'SKU', 'San_Pham', 'Ton_Thuc', 'Giu_Cho', 'Kha_Dung'],
        (state.invWorkspace.balances || []).map(b => [b.warehouseCode, b.sku, b.productName, Number(b.onHand), Number(b.reserved), Number(b.available)]));
      return;
    }
    if (act === 'inv-export-receipts-csv' && state.invWorkspace) {
      exportCsvFile('phieu-nhap-kho-' + localIsoDate() + '.csv',
        ['Ma_Phieu', 'Kho', 'Nguon', 'So_Dong', 'Tong_Thuc_Nhan', 'Trang_Thai', 'Ngay_Tao', 'Ngay_Nhap'],
        (state.invWorkspace.receipts || []).map(rc => [rc.receiptCode, rc.warehouseCode, rc.sourceType, Number(rc.itemCount || 0), Number(rc.totalReceived || 0), rc.receiptStatus, shortDate(rc.createdAt), shortDate(rc.receivedAt)]));
      return;
    }
    if (act === 'inv-export-movements-csv' && state.invWorkspace) {
      exportCsvFile('nhat-ky-kho-' + localIsoDate() + '.csv',
        ['Thoi_Gian', 'Kho', 'SKU', 'San_Pham', 'Loai', 'Bien_Dong', 'Truoc', 'Sau', 'Tham_Chieu', 'Nguoi_TH', 'Ly_Do'],
        (state.invWorkspace.movements || []).map(m => [shortDate(m.movementAt), m.warehouseCode, m.sku, m.productName, m.movementType, Number(m.quantityChange), Number(m.quantityBefore), Number(m.quantityAfter), m.referenceType, m.performedByName || '', m.reason || '']));
      return;
    }
    if (act === 'fin-export-receipts-csv' && state.finWorkspace) {
      exportCsvFile('phieu-thu-' + localIsoDate() + '.csv',
        ['Ma_Phieu', 'Khach_Hang', 'Phuong_Thuc', 'So_Tien', 'Con_Chua_PB', 'Trang_Thai', 'Ngay_Thu', 'Ma_GD'],
        (state.finWorkspace.receipts || []).map(r => [r.receiptCode, r.customerName, r.paymentMethod, Number(r.amount), Number(r.remainingAmount), r.receiptStatus, shortDate(r.receivedAt), r.transactionReference]));
      return;
    }
    if (act === 'fin-export-vat-csv' && state.finWorkspace) {
      exportCsvFile('yeu-cau-vat-' + localIsoDate() + '.csv',
        ['Ma_YC', 'Ma_Don', 'Ten_Don_Vi', 'MST', 'Email', 'Gia_Tri', 'Trang_Thai', 'So_HDDT'],
        (state.finWorkspace.vatRequests || []).map(v => [v.requestCode, v.orderCode, v.taxName, v.taxCode, v.taxEmail, Number(v.invoiceAmount), v.requestStatus, v.eInvoice ? v.eInvoice.invoiceNumber : '']));
      return;
    }
    if (act === 'cat-export-categories-csv' && state.catalogWorkspace) {
      const ws = state.catalogWorkspace;
      const catById = {};
      (ws.categories || []).forEach(c => { catById[c.categoryId] = c; });
      exportCsvFile('danh-muc-' + localIsoDate() + '.csv',
        IMPORT_TEMPLATES.categories.headers,
        (ws.categories || []).map(c => [
          c.categoryCode || '', c.categoryName || '',
          (c.parentCategoryId && catById[c.parentCategoryId] && catById[c.parentCategoryId].categoryCode) || 'NULL',
          c.description || '', c.imageUrl || '', Number(c.sortOrder || 0), c.status || 'ACTIVE'
        ]));
      return;
    }
    if (act === 'cat-export-units-csv' && state.catalogWorkspace) {
      exportCsvFile('don-vi-tinh-' + localIsoDate() + '.csv',
        IMPORT_TEMPLATES.units.headers,
        (state.catalogWorkspace.units || []).map(u => [u.unitCode || '', u.unitName || '', u.description || '', u.status || 'ACTIVE']));
      return;
    }
    if (act === 'cat-export-products-csv' && state.catalogWorkspace) {
      const ws = state.catalogWorkspace;
      const catById = {}, unitById = {};
      (ws.categories || []).forEach(c => { catById[c.categoryId] = c; });
      (ws.units || []).forEach(u => { unitById[u.unitId] = u; });
      exportCsvFile('san-pham-' + localIsoDate() + '.csv',
        IMPORT_TEMPLATES.products.headers,
        (ws.products || []).map(x => [
          x.sku || '', x.productName || '',
          (catById[x.categoryId] && catById[x.categoryId].categoryCode) || '',
          (unitById[x.unitId] && unitById[x.unitId].unitCode) || '',
          x.refPrice != null ? x.refPrice : '', x.weightGram != null ? x.weightGram : '',
          x.volumeMl != null ? x.volumeMl : '', x.cartonQuantity != null ? x.cartonQuantity : '',
          x.mainImageUrl || '', x.brand || '', x.material || '', x.barcode || '',
          x.lengthMm != null ? x.lengthMm : '', x.widthMm != null ? x.widthMm : '',
          x.heightMm != null ? x.heightMm : '', x.cartonWeightKg != null ? x.cartonWeightKg : '',
          x.description || '', x.isFeatured ? 'TRUE' : 'FALSE', x.status || 'ACTIVE'
        ]));
      return;
    }
    if (act === 'cat-export-pricing-csv' && state.catalogWorkspace) {
      const ws = state.catalogWorkspace;
      const plById = {}, prById = {}, unById = {};
      (ws.priceLists || []).forEach(l => { plById[l.priceListId] = l; });
      (ws.products || []).forEach(p => { prById[p.productId] = p; });
      (ws.units || []).forEach(u => { unById[u.unitId] = u; });
      exportCsvFile('bang-gia-' + localIsoDate() + '.csv',
        IMPORT_TEMPLATES.prices.headers,
        (ws.priceListItems || []).map(it => [
          (prById[it.productId] && prById[it.productId].sku) || '',
          Number(it.unitPrice), it.minQuantity || 1, it.maxQuantity != null ? it.maxQuantity : '',
          (plById[it.priceListId] && plById[it.priceListId].priceListCode) || '',
          (unById[it.unitId] && unById[it.unitId].unitCode) || '',
          (prById[it.productId] && prById[it.productId].productName) || '',
          it.validFrom || '', it.validTo || '', it.status || 'ACTIVE'
        ]));
      return;
    }
    if (act === 'cat-bulk-price-modal') { openCatalogBulkPriceModal(); return; }
    if (act === 'cat-batch-pct' || act === 'cat-batch-round') {
      const ws = state.catalogWorkspace || {};
      const selPl = ($('#mn-bulk-pl-select') && $('#mn-bulk-pl-select').value) || state.priceBatchListId;
      const prById = {};
      (ws.products || []).forEach(p => { prById[p.productId] = p; });
      const items = (ws.priceListItems || []).filter(it => String(it.priceListId) === String(selPl) && it.status === 'ACTIVE');
      if (!items.length) { note('Bảng giá này chưa có dòng giá nào đang hoạt động.', true); return; }
      let lines = [];
      if (act === 'cat-batch-round') {
        lines = items.map(it => {
          const sku = (prById[it.productId] && prById[it.productId].sku) || '';
          return sku ? sku + '\t' + (Math.round(Number(it.unitPrice) / 1000) * 1000) : '';
        }).filter(Boolean);
      } else {
        const dir = Number(a.dataset.dir || -1);
        const pct = Number(window.prompt('Nhập % muốn ' + (dir < 0 ? 'GIẢM' : 'TĂNG') + ' cho bảng giá này:', '10'));
        if (!Number.isFinite(pct) || pct <= 0) return;
        lines = items.map(it => {
          const sku = (prById[it.productId] && prById[it.productId].sku) || '';
          const np = Math.max(0, Math.round(Number(it.unitPrice) * (1 + dir * pct / 100)));
          return sku ? sku + '\t' + np : '';
        }).filter(Boolean);
      }
      const ta = $('#mn-cat-bulk-text');
      if (ta) { ta.value = lines.join('\n'); ta.dispatchEvent(new Event('input', { bubbles: true })); }
      return;
    }
    if (act === 'crm-export-csv') {
      exportCsvFile('khach-hang-' + localIsoDate() + '.csv',
        IMPORT_TEMPLATES.customers.headers.concat(['tier_code', 'status']),
        (state.crmCustomersCache || []).map(c => [
          c.customerName || '', c.phone || '', c.customerType || '', c.province || '',
          c.district || '', c.addressLine || '', c.taxCode || '', c.companyName || '',
          c.email || '', c.notes || '', c.customerCode || '', c.ward || '',
          c.tierCode || '', c.status || ''
        ]));
      return;
    }
    if (act === 'pos-add-addr-modal') {
      const tab = activePosTab();
      if (tab.customer) openCustomerAddressModal(tab.customer.customerId, null);
      return;
    }
    if (act === 'pos-edit-addr-modal') {
      const tab = activePosTab();
      const addr = (tab.addresses || []).find(x => x.address_id === tab.address_id);
      if (tab.customer && addr) openCustomerAddressModal(tab.customer.customerId, addr);
      return;
    }

    // CRM Modals & Actions
    if (act === 'crm-bulk-modal') { openCrmBulkModal(); return; }
    if (act === 'crm-modal-new') { openCustomerModal(null); return; }
    if (act === 'crm-modal-edit') {
      const cust = (state.crmCustomersCache || []).find(c => c.customerId === a.dataset.id);
      if (cust) openCustomerModal(cust);
      return;
    }
    if (act === 'crm-assign-modal') {
      await ensureStaffUsers();
      const sales = (state.staffUsersCache || []).filter(u => u.status === 'ACTIVE' && (u.roleCodes || []).includes('SALES'));
      const cust = (state.crmCustomersCache || []).find(c => c.customerId === a.dataset.id) || {};
      openModal('Phân công Sales · ' + (cust.customerName || ''),
        '<form class="mn-form-grid" data-form="crm-assign-sales">' +
          '<input type="hidden" name="customerId" value="' + esc(a.dataset.id) + '">' +
          '<label class="mn-span-2">Chọn nhân viên Sales<select name="salesUserId" required>' + optHtml(sales, 'userId', u => u.fullName + ' · ' + u.phone, cust.salesUserId) + '</select></label>' +
          '<label class="mn-span-2">Lý do phân công<input name="reason" required value="Phân công phụ trách khách hàng"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit"' + (!sales.length ? ' disabled' : '') + '>Lưu phân công</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'crm-detail-modal') {
      const cust = (state.crmCustomersCache || []).find(c => c.customerId === a.dataset.id) || {};
      await task(a, async () => {
        const [addrRes, ledRes] = await Promise.all([
          mnBackend2StaffRequest('mnCrmListCustomerAddresses', { customerId: a.dataset.id }).catch(() => ({ items: [] })),
          mnBackend2StaffRequest('mnFinanceGetCustomerLedger', { customerId: a.dataset.id }).catch(() => ({ entries: [], balance: 0 }))
        ]);
        const addrs = addrRes.items || [];
        state.lastCrmModalAddrs = addrs;
        const entries = ledRes.entries || [];
        openModal('Hồ sơ & Công nợ · ' + (cust.customerName || a.dataset.id),
          '<div class="mn-address">' +
            '<p><strong>' + esc(cust.customerCode || '') + '</strong> · ' + esc(cust.customerType || '') + (cust.customerSource ? ' (' + esc(cust.customerSource) + ')' : '') + (cust.tierCode ? ' · <span class="mn-badge-tier">Hạng ' + esc(cust.tierCode) + '</span>' : '') + (cust.salesUserName ? ' · Sales: ' + esc(cust.salesUserName) : '') + '</p>' +
            (cust.companyName || cust.taxCode ? '<p>Công ty: <strong>' + esc(cust.companyName || '—') + '</strong> · MST: <strong>' + esc(cust.taxCode || '—') + '</strong></p>' : '') +
            '<p>Doanh số xét hạng: <strong>' + money(cust.totalEligiblePurchase || 0) + '</strong>' + (cust.tierApprovedAt ? ' (Duyệt hạng: ' + esc(shortDate(cust.tierApprovedAt)) + ')' : '') + ' · Dư nợ phải thu: <strong>' + money(ledRes.balance || 0) + '</strong></p>' +
            (cust.contactName || cust.contactVerifiedAt ? '<p>Người liên hệ chính (' + Number(cust.contactCount || 1) + '): <strong>' + esc(cust.contactName || cust.customerName) + '</strong>' + (cust.contactRole ? ' · ' + esc(cust.contactRole) : '') + (cust.contactVerifiedAt ? ' · ✓ Xác thực: ' + esc(shortDate(cust.contactVerifiedAt)) : '') + '</p>' : '') +
            (cust.notes ? '<p class="mn-muted">Ghi chú: ' + esc(cust.notes) + '</p>' : '') +
          '</div>' +
          '<div class="mn-panel-title mn-mt"><h4>Địa chỉ giao hàng (' + addrs.length + ')</h4><button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="crm-add-addr-modal" data-id="' + esc(a.dataset.id) + '">+ Thêm địa chỉ</button></div>' +
          (addrs.length
            ? '<div class="mn-address-list">' + addrs.map(x => {
                const hasGeo = x.latitude !== '' && x.latitude != null && x.longitude !== '' && x.longitude != null;
                return '<article class="mn-address"><strong>' + esc(x.recipient_name) + ' · ' + esc(x.recipient_phone) + '</strong>' + (x.is_default ? ' <span class="mn-pill">Mặc định</span>' : '') +
                  '<p>' + esc([x.address_line, x.ward, x.district, x.province].filter(Boolean).join(', ')) + '</p>' +
                  (hasGeo ? '<p style="font-size:12px;">📍 GPS: ' + esc(x.latitude + ', ' + x.longitude) + ' · <a href="https://maps.google.com/?q=' + encodeURIComponent(x.latitude + ',' + x.longitude) + '" target="_blank" rel="noopener noreferrer">Google Maps</a></p>' : '') +
                  '<p class="mn-muted" style="font-size:12px;">' + esc([x.truck_access === true ? 'Xe tải OK' : '', x.delivery_time_note, x.parking_notes, x.fragile_handling_note, x.access_instructions].filter(Boolean).join(' · ') || 'Không có lưu ý riêng') + '</p>' +
                  '<button type="button" class="mn-btn mn-outline mn-btn-sm" data-action="crm-edit-addr-modal" data-id="' + esc(x.address_id) + '" data-cust="' + esc(a.dataset.id) + '">Sửa địa chỉ</button></article>';
              }).join('') + '</div>'
            : '<p class="mn-muted">Chưa có địa chỉ giao hàng.</p>') +
          '<h4 class="mn-mt">Bút toán công nợ gần nhất (' + entries.length + ')</h4>' +
          (entries.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Số tiền</th><th>Diễn giải</th></tr></thead><tbody>' +
              entries.slice(-10).reverse().map(e => '<tr><td>' + esc(shortDate(e.entry_at)) + '</td><td>' + statusBadge(e.entry_type) + '</td><td>' + money(e.balance_effect) + '</td><td>' + esc(e.description) + '</td></tr>').join('') +
              '</tbody></table></div>'
            : '<p class="mn-muted">Chưa có phát sinh công nợ.</p>')
        );
      });
      return;
    }
    if (act === 'crm-add-addr-modal') { openCustomerAddressModal(a.dataset.id, null, false); return; }
    if (act === 'crm-edit-addr-modal') {
      const addr = (state.lastCrmModalAddrs || []).find(x => String(x.address_id) === String(a.dataset.id));
      if (addr) openCustomerAddressModal(a.dataset.cust, addr, false);
      return;
    }
    if (act === 'crm-toggle-status') {
      const reason = window.prompt('Nhập lý do đổi trạng thái khách hàng (' + a.dataset.next + '):', 'Cập nhật trạng thái khách hàng');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnCrmUpdateCustomer', { customerId: a.dataset.id, changes: { status: a.dataset.next }, reason: reason.trim() });
        note('Đã đổi trạng thái khách hàng.');
        await softRefreshStaff('users', ['crmCustomersCache']);
      });
      return;
    }

    // Inventory Actions
    if (act === 'inv-receipt-detail-modal' && state.invWorkspace) {
      const rc = (state.invWorkspace.receipts || []).find(r => String(r.receiptId) === String(a.dataset.id));
      if (!rc) return;
      const items = rc.items || [];
      openModal('Chi tiết Phiếu nhập kho · ' + rc.receiptCode,
        '<div class="mn-address">' +
          '<p>Kho: <strong>' + esc(rc.warehouseCode + ' · ' + rc.warehouseName) + '</strong> · Nguồn: ' + esc(rc.sourceType) + (rc.sourceReferenceId ? ' (' + esc(rc.sourceReferenceId) + ')' : '') + ' · ' + statusBadge(rc.receiptStatus) + '</p>' +
          '<p>Nhân viên nhận: ' + esc(rc.receivedByName || '—') + ' · Kiểm đếm: ' + esc(rc.checkedByName || '—') + (rc.receivedAt ? ' · Ngày nhập: ' + esc(shortDate(rc.receivedAt)) : '') + '</p>' +
          (rc.notes ? '<p class="mn-muted">Ghi chú: ' + esc(rc.notes) + '</p>' : '') +
        '</div>' +
        '<div class="mn-table-wrap mn-mt"><table><thead><tr><th>SKU · Sản phẩm</th><th>ĐVT</th><th>Dự kiến</th><th>Thực nhận</th><th>Hỏng / Vỡ</th><th>Từ chối</th><th>Ghi chú</th></tr></thead><tbody>' +
        items.map(it => '<tr><td><strong>' + esc(it.sku) + '</strong> · ' + esc(it.productName) + '</td><td>' + esc(it.unitName || it.unitCode) + '</td><td>' + Number(it.quantityExpected) + '</td><td><strong>' + Number(it.quantityReceived) + '</strong></td><td>' + Number(it.quantityDamaged) + '</td><td>' + Number(it.quantityRejected) + '</td><td>' + esc(it.notes || '—') + '</td></tr>').join('') +
        '</tbody></table></div>'
      );
      return;
    }
    if (act === 'inv-confirm-receipt-row') {
      const reason = window.prompt('Ghi chú kiểm đếm xác nhận nhập kho:', 'Đã kiểm đếm đủ hàng thực nhận');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        const res = await mnBackend2StaffRequest('mnInventoryConfirmStockReceipt', { receiptId: a.dataset.id, reason: reason.trim() });
        note('Đã xác nhận nhập kho ' + res.acceptedQuantity + ' đơn vị.');
        await softRefreshStaff('inventory', ['invWorkspace']);
      });
      return;
    }
    if (act === 'inv-adj-review') {
      const noteText = window.prompt('Nhập ghi chú duyệt/từ chối điều chỉnh tồn:', a.dataset.decision === 'APPROVE' ? 'Đã đối chiếu biên bản kiểm kê' : '');
      if (!noteText || !noteText.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnInventoryReviewStockAdjustment', { adjustmentRequestId: a.dataset.id, decision: a.dataset.decision, reviewNote: noteText.trim() });
        note('Đã lưu quyết định điều chỉnh tồn.');
        await softRefreshStaff('inventory', ['invWorkspace']);
      });
      return;
    }
    if (act === 'wh-create-modal') {
      await ensureStaffUsers();
      const managers = (state.staffUsersCache || []).filter(u => u.status === 'ACTIVE' && ['ADMIN', 'STAFF'].includes(String(u.userType)));
      openModal('Thêm kho hàng mới',
        '<form class="mn-form-grid" data-form="warehouse-create">' +
          '<label>Mã kho<input name="warehouse_code" required placeholder="WH-HCM2"></label>' +
          '<label>Tên kho<input name="warehouse_name" required></label>' +
          '<label class="mn-span-2">Địa chỉ kho<input name="address_text" required></label>' +
          '<label class="mn-span-2">Nhân sự quản lý kho<select name="manager_user_id"><option value="">-- Chọn sau --</option>' + optHtml(managers, 'userId', u => u.fullName + ' · ' + u.phone) + '</select></label>' +
          '<label>Vĩ độ (Latitude, tùy chọn)<input name="latitude" type="number" step="any"></label>' +
          '<label>Kinh độ (Longitude, tùy chọn)<input name="longitude" type="number" step="any"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo kho</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'wh-toggle-status') {
      const reason = window.prompt('Lý do đổi trạng thái kho (' + a.dataset.next + '):', 'Điều chỉnh vận hành kho');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnInventorySetWarehouseStatus', { warehouseId: a.dataset.id, status: a.dataset.next, reason: reason.trim() });
        note('Đã cập nhật trạng thái kho.');
        await softRefreshStaff('inventory', ['invWorkspace']);
      });
      return;
    }

    // Shipments Actions
    if (act === 'shipment-plan-open') { await task(a, mnLoadPlanningBoard); return; }
    if (act === 'shipment-track' || act === 'shipment-refresh') { await task(a, () => mnLoadShipmentTracking(a.dataset.id)); return; }
    if (act === 'shipment-dispatch') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnDeliveryDispatchShipment', { shipmentId: a.dataset.id });
        note('Đã xuất kho và khởi hành chuyến giao.');
        if (state.currentShipmentId === a.dataset.id && $('#mn-staff-panel h3') && $('#mn-staff-panel h3').textContent.includes('Chuyến giao')) {
          invalidateStaffCaches(['delResources', 'driverShipmentsCache', 'staffOrdersCache', 'overviewOrdersCache', 'invWorkspace']);
          await mnLoadShipmentTracking(a.dataset.id);
        } else {
          await softRefreshStaff('shipments', ['delResources', 'driverShipmentsCache', 'staffOrdersCache', 'overviewOrdersCache', 'invWorkspace']);
        }
      });
      return;
    }
    if (act === 'shipment-cancel') {
      const reason = window.prompt('Nhập lý do hủy chuyến giao:');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnDeliveryCancelShipment', { shipmentId: a.dataset.id, reason: reason.trim() });
        note('Đã hủy chuyến.');
        await softRefreshStaff('shipments', ['delResources', 'driverShipmentsCache', 'staffOrdersCache', 'overviewOrdersCache']);
      });
      return;
    }
    if (act === 'shipment-close') {
      const reason = window.prompt('Ghi chú đóng chuyến giao:', 'Hoàn tất đối soát chuyến giao');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnDeliveryCloseShipment', { shipmentId: a.dataset.id, reason: reason.trim() });
        invalidateStaffCaches(['delResources', 'driverShipmentsCache', 'staffOrdersCache', 'overviewOrdersCache']);
        note('Đã đóng chuyến giao.');
        await mnLoadShipmentTracking(a.dataset.id);
      });
      return;
    }
    if (act === 'shipment-reassign-modal') {
      const res = await ensureDelResources();
      const drivers = (res.drivers || []).filter(d => d.status === 'ACTIVE');
      const vehicles = (res.vehicles || []).filter(v => v.status === 'ACTIVE');
      openModal('Phân công lại Tài xế & Phương tiện',
        '<form class="mn-form-grid" data-form="shipment-reassign">' +
          '<input type="hidden" name="shipmentId" value="' + esc(a.dataset.id) + '">' +
          '<label>Tài xế<select name="driverUserId" required>' + optHtml(drivers, 'userId', d => d.fullName + ' · ' + d.phone) + '</select></label>' +
          '<label>Phương tiện<select name="vehicleId" required>' + optHtml(vehicles, 'vehicleId', v => v.vehicleCode + ' · ' + v.licensePlate) + '</select></label>' +
          '<label class="mn-span-2">Lý do đổi<input name="reason" required value="Điều phối lại xe / tài xế"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Cập nhật phân công</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'veh-create-modal') {
      openModal('Thêm phương tiện giao hàng',
        '<form class="mn-form-grid" data-form="vehicle-create">' +
          '<label>Mã xe<input name="vehicle_code" required></label>' +
          '<label>Biển số<input name="license_plate"></label>' +
          '<label>Loại xe<input name="vehicle_type" value="TRUCK" required></label>' +
          '<label>Tải trọng (kg)<input name="payload_capacity_kg" type="number" min="1" step="0.1" required></label>' +
          '<label>Thể tích (m³)<input name="volume_capacity_m3" type="number" min="0.1" step="0.1"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo xe</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'veh-toggle-status') {
      const reason = window.prompt('Lý do đổi trạng thái xe:', 'Cập nhật tình trạng phương tiện');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnDeliverySetVehicleStatus', { vehicleId: a.dataset.id, status: a.dataset.next, reason: reason.trim() });
        note('Đã đổi trạng thái xe.');
        await softRefreshStaff('shipments', ['delResources']);
      });
      return;
    }
    if (act === 'gps-start') { await task(a, () => mnStartDriverGps(a.dataset.id)); return; }
    if (act === 'gps-stop') { await task(a, () => mnStopDriverGps(a.dataset.id)); return; }

    // Finance Actions
    if (act === 'fin-create-receipt-modal') {
      const custs = await ensureCrmCustomers();
      openModal('Tạo phiếu thu mới (PENDING)',
        '<form class="mn-form-grid" data-form="finance-create-receipt">' +
          '<label class="mn-span-2">Khách hàng<select name="customer_id" required>' + optHtml(custs, 'customerId', custLabel) + '</select></label>' +
          '<label>Số tiền (VND)<input name="amount" type="number" min="1" step="1" required></label>' +
          '<label>Phương thức<select name="payment_method"><option value="BANK_TRANSFER">BANK_TRANSFER</option><option value="CASH">CASH</option><option value="CARD">CARD</option><option value="E_WALLET">E_WALLET</option><option value="OTHER">OTHER</option></select></label>' +
          '<label>Mã giao dịch / UNC<input name="transaction_reference"></label>' +
          '<label>Ghi chú<input name="notes"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit"' + (!custs.length ? ' disabled' : '') + '>Tạo phiếu thu</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'fin-confirm-receipt-row') {
      const reason = window.prompt('Lý do / đối chiếu sao kê xác nhận phiếu thu:', 'Khớp sao kê ngân hàng');
      if (!reason || !reason.trim()) return;
      await task(a, async () => { await mnBackend2StaffRequest('mnFinanceConfirmReceipt', { receiptId: a.dataset.id, reason: reason.trim() }); note('Đã xác nhận tiền đã về.'); await softRefreshStaff('finance', ['finWorkspace', 'staffOrdersCache', 'overviewOrdersCache']); });
      return;
    }
    if (act === 'fin-allocate-modal') {
      const fin = state.finWorkspace || {};
      const rct = (fin.receipts || []).find(r => r.receiptId === a.dataset.id) || {};
      const orders = (fin.openOrders || []).filter(o => !rct.customerId || String(o.customerId) === String(rct.customerId));
      const suggestAmt = orders[0] ? Math.min(Number(rct.remainingAmount || 0), Number(orders[0].remainingAmount || 0)) : Number(rct.remainingAmount || 0);
      openModal('Phân bổ phiếu thu ' + (rct.receiptCode || ''),
        '<form class="mn-form-grid" data-form="finance-allocate-receipt">' +
          '<input type="hidden" name="receipt_id" value="' + esc(a.dataset.id) + '">' +
          '<label class="mn-span-2">Đơn hàng cần thanh toán (Số dư phiếu thu: ' + money(rct.remainingAmount) + ')<select name="sales_order_id" required>' +
            optHtml(orders, 'orderId', o => o.orderCode + ' · Còn thiếu ' + money(o.remainingAmount) + ' / ' + money(o.grandTotal)) +
          '</select></label>' +
          '<label class="mn-span-2">Số tiền phân bổ (VND)<input name="allocated_amount" type="number" min="1" step="1" value="' + suggestAmt + '" required></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit"' + (!orders.length ? ' disabled' : '') + '>Phân bổ thanh toán</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'fin-reverse-alloc-row') {
      const reason = window.prompt('Lý do đảo phân bổ thanh toán (bắt buộc):');
      if (!reason || !reason.trim()) return;
      await task(a, async () => { await mnBackend2StaffRequest('mnFinanceReverseReceiptAllocation', { allocationId: a.dataset.id, reason: reason.trim() }); note('Đã đảo phân bổ.'); await softRefreshStaff('finance', ['finWorkspace', 'debtWorkspace', 'staffOrdersCache', 'overviewOrdersCache']); });
      return;
    }
    if (act === 'fin-vat-row') {
      const noteText = a.dataset.decision === 'REJECT' ? window.prompt('Nhập lý do từ chối yêu cầu VAT (bắt buộc):') : 'Đã kiểm tra thông tin xuất hóa đơn';
      if (a.dataset.decision === 'REJECT' && (!noteText || !noteText.trim())) return;
      await task(a, async () => { await mnBackend2StaffRequest('mnFinanceReviewVatRequest', { requestId: a.dataset.id, decision: a.dataset.decision, note: (noteText || '').trim() }); note('Đã lưu quyết định VAT.'); await softRefreshStaff('finance', ['finWorkspace']); });
      return;
    }
    if (act === 'fin-einvoice-modal') {
      openModal('Cập nhật thông tin Hóa đơn điện tử',
        '<form class="mn-form-grid" data-form="finance-record-einvoice">' +
          '<input type="hidden" name="vat_request_id" value="' + esc(a.dataset.id) + '">' +
          '<label>Nhà cung cấp HĐĐT<input name="provider_code" value="MISA" required></label>' +
          '<label>Số hóa đơn<input name="invoice_number" required></label>' +
          '<label>Ký hiệu hóa đơn<input name="invoice_series" required></label>' +
          '<label>Trạng thái<select name="invoice_status"><option value="ISSUED">ISSUED</option><option value="PENDING">PENDING</option><option value="CANCELLED">CANCELLED</option><option value="ERROR">ERROR</option></select></label>' +
          '<label class="mn-span-2">Link tải HĐĐT<input name="invoice_url" type="url"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu hóa đơn điện tử</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'fin-supplier-view') {
      await task(a, async () => {
        const r = await mnBackend2StaffRequest('mnFinanceGetSupplierLedger', { counterpartyCode: a.dataset.code });
        const t = $('#mn-finance-ledger-result');
        if (t) t.innerHTML = '<h4>Sổ công nợ Nhà cung cấp (' + esc(r.counterpartyCode) + ')</h4><div class="mn-address"><h2 class="mn-kpi-num">' + money(r.balance) + '</h2></div>' +
          (r.entries || []).map(x => '<article class="mn-address"><strong>' + esc(x.entry_type + ' · ' + money(x.amount)) + '</strong><p>' + esc(shortDate(x.entry_at)) + ' · ' + esc(x.description) + '</p></article>').join('');
      });
      return;
    }
    if (act === 'fin-reverse-supplier') {
      const reason = window.prompt('Lý do đảo bút toán NCC (bắt buộc):');
      if (!reason || !reason.trim()) return;
      await task(a, async () => { await mnBackend2StaffRequest('mnFinanceReverseSupplierLedgerEntry', { entryId: a.dataset.id, reason: reason.trim() }); note('Đã đảo bút toán NCC.'); await softRefreshStaff('finance', ['finWorkspace']); });
      return;
    }

    // Catalog, Media & Promotion Actions
    if (act === 'cat-prod-modal') { openCatalogProductModal(a.dataset.id || ''); return; }
    if (act === 'cat-pack-price-modal') { openCatalogPackagingPriceModal(a.dataset.id || ''); return; }
    if (act === 'pack-preset') {
      const ppbEl = $('#mn-pack-ppb'), bpcEl = $('#mn-pack-bpc'), ppcEl = $('#mn-pack-ppc');
      if (ppbEl) ppbEl.value = a.dataset.ppb || '';
      if (bpcEl) bpcEl.value = a.dataset.bpc || '';
      if (ppcEl) ppcEl.value = a.dataset.ppc || '';
      return;
    }
    if (act === 'pack-calc-prices') {
      const ppb = Math.max(1, Number(($('#mn-pack-ppb') && $('#mn-pack-ppb').value) || 0) || 0);
      const ppc = Math.max(1, Number(($('#mn-pack-ppc') && $('#mn-pack-ppc').value) || 0) || 0);
      const ppd = Math.max(1, Number(($('#mn-pack-ppd') && $('#mn-pack-ppd').value) || 12) || 12);
      const cIn = $('#mn-pack-p-cai'), hIn = $('#mn-pack-p-hop'), lIn = $('#mn-pack-p-lo'), tIn = $('#mn-pack-p-thung');
      let unitBase = 0;
      if (a.dataset.dir === 'from-thung') {
        const th = Number((tIn && tIn.value) || 0);
        if (!(th > 0) || !(ppc > 0)) { note('Nhập Giá 1 Thùng và Tổng Cái/Thùng > 0 để chia.', true); return; }
        unitBase = Math.round(th / ppc);
        if (cIn) cIn.value = String(unitBase);
      } else {
        unitBase = Number((cIn && cIn.value) || 0);
        if (!(unitBase > 0)) { note('Nhập Giá 1 Cái > 0 để nhân.', true); return; }
        if (tIn && ppc > 0) tIn.value = String(Math.round(unitBase * ppc));
      }
      if (hIn && ppb > 0) hIn.value = String(Math.round(unitBase * ppb));
      if (lIn && ppd > 0) lIn.value = String(Math.round(unitBase * ppd));
      note('Đã tính tự động giá Hộp / Lố / Thùng theo quy cách.');
      return;
    }
    if (act === 'cat-bulk-product-modal') { openCatalogBulkProductModal(); return; }
    if (act === 'cat-category-modal') { openCatalogCategoryModal(a.dataset.id || ''); return; }
    if (act === 'cat-bulk-category-modal') { openCatalogBulkCategoryModal(); return; }
    if (act === 'cat-bulk-unit-modal') { openCatalogBulkUnitModal(); return; }
    if (act === 'cat-unit-modal') { openCatalogUnitModal(a.dataset.id || ''); return; }
    if (act === 'media-scope') {
      state.mediaScopeFilter = a.dataset.scope || '';
      invalidateStaffCaches(['mediaWorkspace']);
      await loadStaff('catalog-admin', { keepCache: true });
      return;
    }
    if (act === 'media-unlinked-toggle') {
      state.mediaUnlinkedOnly = !state.mediaUnlinkedOnly;
      invalidateStaffCaches(['mediaWorkspace']);
      await loadStaff('catalog-admin', { keepCache: true });
      return;
    }
    if (act === 'media-auto-match') {
      await task(a, async () => {
        const res = await mnBackend2StaffRequest('mnMediaBindToEntity', { input: { autoMatchByFilename: true } });
        invalidateStaffCaches(['mediaWorkspace', 'catalogWorkspace']);
        note('Đã tự động khớp & gắn ' + (res.matchedCount || 0) + ' ảnh theo SKU / Mã danh mục.');
        await loadStaff('catalog-admin');
      });
      return;
    }
    if (act === 'media-quick-bind') {
      const card = a.closest('.mn-media-card');
      const sel = card && card.querySelector('.mn-media-bind-sel');
      const val = sel && sel.value;
      if (!val || !val.includes(':')) { note('Chọn sản phẩm hoặc danh mục cần gắn trước.', true); return; }
      const [entityType, entityId] = val.split(':');
      await task(a, async () => {
        await mnBackend2StaffRequest('mnMediaBindToEntity', {
          input: { bindings: [{ file_id: a.dataset.id, entity_type: entityType, entity_id: entityId, role: 'MAIN' }] }
        });
        invalidateStaffCaches(['mediaWorkspace', 'catalogWorkspace']);
        note('Đã gắn ảnh Drive vào dữ liệu.');
        await loadStaff('catalog-admin');
      });
      return;
    }
    if (act === 'media-export-manifest') {
      await task(a, async () => {
        const mf = await mnBackend2StaffRequest('mnMediaExportManifest', { filters: {} });
        const blob = new Blob([JSON.stringify(mf, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const dl = document.createElement('a');
        dl.href = url;
        dl.download = 'lotusglass-media-manifest-' + localIsoDate() + '.json';
        document.body.appendChild(dl);
        dl.click();
        document.body.removeChild(dl);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        note('Đã xuất Media Manifest (' + (mf.totalAssets || 0) + ' tệp) sẵn sàng đồng bộ R2/S3/Sàn.');
      });
      return;
    }
    if (act === 'cat-zone-remove') {
      const zm = ((state.catalogWorkspace && state.catalogWorkspace.zoneMap) || []).slice();
      if (zm.length <= 1) { note('Bản đồ vùng giao cần giữ ít nhất 1 quy tắc; hãy thêm quy tắc thay thế trước khi xóa dòng cuối.', true); return; }
      zm.splice(Number(a.dataset.index), 1);
      await task(a, async () => {
        await mnBackend2StaffRequest('mnCatalogSetDeliveryZoneMap', { rules: zm });
        invalidateStaffCaches(['catalogWorkspace']);
        note('Đã xóa dòng khỏi bản đồ vùng.');
        await loadStaff('catalog-admin');
      });
      return;
    }
    if (act === 'cat-pli-edit-modal') {
      const it = ((state.catalogWorkspace && state.catalogWorkspace.priceListItems) || []).find(x => x.priceItemId === a.dataset.id);
      if (!it) return;
      openModal('Cập nhật đơn giá sản phẩm',
        '<form class="mn-form-grid" data-form="catalog-edit-pricelist-item">' +
          '<input type="hidden" name="priceItemId" value="' + esc(it.priceItemId) + '">' +
          '<label>Đơn giá mới (VND)<input name="unit_price" type="number" min="0" step="1" value="' + Number(it.unitPrice) + '" required></label>' +
          '<label>SL tối thiểu<input name="min_quantity" type="number" min="1" step="0.001" value="' + esc(it.minQuantity || 1) + '"></label>' +
          '<label>SL tối đa (trống = không giới hạn)<input name="max_quantity" type="number" min="1" step="0.001" value="' + esc(it.maxQuantity || '') + '"></label>' +
          '<label>Từ ngày (ISO)<input name="valid_from" value="' + esc(it.validFrom || '') + '"></label>' +
          '<label class="mn-span-2">Đến ngày (ISO)<input name="valid_to" value="' + esc(it.validTo || '') + '"></label>' +
          '<label class="mn-span-2">Lý do cập nhật giá<input name="reason" required value="Điều chỉnh bảng giá"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu đơn giá</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'cat-toggle-status') {
      const reason = window.prompt('Lý do đổi trạng thái (' + a.dataset.next + '):', 'Cập nhật trạng thái danh mục');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        await mnBackend2StaffRequest('mnCatalogSetStatus', { table: a.dataset.table, id: a.dataset.id, status: a.dataset.next, reason: reason.trim() });
        note('Đã cập nhật trạng thái.');
        await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
      });
      return;
    }
    if (act === 'promo-review-notice') {
      const n = window.prompt('Ghi chú duyệt thông báo:', 'Đã đối chiếu văn bản gốc');
      if (n === null) return;
      await task(a, async () => { await mnBackend2StaffRequest('mnPromotionReviewNotice', { noticeId: a.dataset.id, decision: a.dataset.decision, note: n }); note('Đã lưu duyệt thông báo.'); await softRefreshStaff('catalog-admin', ['promoWorkspace', 'custPromosCache']); });
      return;
    }
    if (act === 'promo-approve-camp') {
      await task(a, async () => { await mnBackend2StaffRequest('mnPromotionApproveCampaign', { campaignId: a.dataset.id }); note('Đã duyệt chiến dịch.'); await softRefreshStaff('catalog-admin', ['promoWorkspace', 'custPromosCache']); });
      return;
    }
    if (act === 'promo-window-modal') {
      openModal('Thêm khung thời gian hiệu lực chiến dịch',
        '<form class="mn-form-grid" data-form="promo-create-window">' +
          '<input type="hidden" name="campaign_id" value="' + esc(a.dataset.id) + '">' +
          '<label>Loại thời hạn<select name="window_type"><option value="ORDER">ORDER (Thời gian đặt hàng)</option><option value="PAYMENT">PAYMENT (Thanh toán)</option><option value="DELIVERY">DELIVERY (Giao hàng)</option><option value="LIVE_EVENT">LIVE_EVENT (Sự kiện Live)</option><option value="CLAIM">CLAIM (Nhận quyền lợi)</option><option value="REDEMPTION">REDEMPTION (Đổi thưởng)</option></select></label>' +
          '<label>Múi giờ<input name="timezone" value="Asia/Ho_Chi_Minh" required></label>' +
          '<label>Bắt đầu (ISO)<input name="starts_at" value="2026-01-01T00:00:00Z" required></label>' +
          '<label>Kết thúc (ISO)<input name="ends_at" value="2027-12-31T23:59:59Z" required></label>' +
          '<label>Ghi chú hạn chót<input name="deadline_note"></label>' +
          '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="is_hard_deadline" value="1"> Hạn cứng (Hard deadline)</label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu khung thời gian</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'promo-rule-modal') {
      const rTypes = ['PERCENT_DISCOUNT', 'FIXED_DISCOUNT', 'MIN_ORDER', 'PRODUCT_QUANTITY', 'BUNDLE', 'TIERED_GIFT', 'VOUCHER', 'LIVE_PARTICIPATION', 'LOTTERY', 'POINT_MULTIPLIER', 'PRICE_OVERRIDE', 'CUSTOM'];
      openModal('Thêm quy tắc khuyến mãi',
        '<form class="mn-form-grid" data-form="promo-create-rule">' +
          '<input type="hidden" name="campaign_id" value="' + esc(a.dataset.id) + '">' +
          '<label>Mã quy tắc<input name="rule_code" required placeholder="RULE-01"></label>' +
          '<label>Tên quy tắc<input name="rule_name" required></label>' +
          '<label>Loại quy tắc<select name="rule_type">' + rTypes.map(rt => '<option value="' + rt + '">' + rt + '</option>').join('') + '</select></label>' +
          '<label>Nhóm quy tắc<input name="rule_group" value="ORDER" required></label>' +
          '<label>Độ ưu tiên<input name="priority" type="number" value="10"></label>' +
          '<label>Giới hạn / KH (trống = vô hạn)<input name="max_uses_per_customer" type="number" min="1"></label>' +
          '<label>Tổng lượt dùng (trống = vô hạn)<input name="max_uses_total" type="number" min="1"></label>' +
          '<label>Điều khoản dẫn chiếu (bắt buộc)<input name="source_clause" required placeholder="Theo mục 1 thông báo…"></label>' +
          '<label>Điều kiện (JSON)<input name="conditions_json" value=\'{"min_qty":1}\' required></label>' +
          '<label>Công thức (JSON)<input name="calculation_json" value=\'{"percent":5}\' required></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo quy tắc</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'promo-benefit-modal') {
      const actProds = ((state.catalogWorkspace && state.catalogWorkspace.products) || []).filter(p => p.status === 'ACTIVE');
      const bTypes = ['DIRECT_DISCOUNT', 'PERCENT_VOUCHER', 'FIXED_VOUCHER', 'FREE_GOODS', 'PRICE_OVERRIDE', 'POINT_MULTIPLIER', 'LOTTERY_ENTRY', 'LIVE_GIFT', 'OTHER'];
      openModal('Thêm quyền lợi cho quy tắc khuyến mãi',
        '<form class="mn-form-grid" data-form="promo-create-benefit">' +
          '<input type="hidden" name="promotion_rule_id" value="' + esc(a.dataset.id) + '">' +
          '<label>Loại quyền lợi<select name="benefit_type">' + bTypes.map(bt => '<option value="' + bt + '">' + bt + '</option>').join('') + '</select></label>' +
          '<label>Giá trị (% / hệ số)<input name="benefit_value" type="number" min="0" step="0.1" value="5"></label>' +
          '<label>Số tiền quyền lợi (VND)<input name="benefit_amount" type="number" min="0" step="1"></label>' +
          '<label>Quà tặng SP (nếu FREE_GOODS)<select name="gift_product_id"><option value="">-- Không chọn --</option>' + optHtml(actProds, 'productId', p => p.sku + ' · ' + p.productName) + '</select></label>' +
          '<label>Số lượng quà<input name="gift_quantity" type="number" min="0" step="0.001"></label>' +
          '<label>SKU quà gốc<input name="gift_source_sku"></label>' +
          '<label>ĐVT quà<input name="gift_unit" placeholder="Cái / Bộ"></label>' +
          '<label>Trần quyền lợi (VND)<input name="benefit_cap" type="number" min="0" step="1"></label>' +
          '<label>Tiền tố mã Voucher<input name="voucher_code_prefix" placeholder="LOTUS-"></label>' +
          '<label>Cách thức áp dụng<input name="fulfillment_method" value="APPLY_ON_ORDER" required></label>' +
          '<label class="mn-span-2">Nguyên văn điều khoản quyền lợi<input name="source_wording"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu &amp; Xác nhận quyền lợi</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'promo-eval-modal') {
      await Promise.all([ensureCrmCustomers(), mnBackend2StaffRequest('mnOrderList', { filters: { limit: 40, offset: 0 } }).then(r => { state.promoEvalOrders = r.items || []; }).catch(() => {})]);
      const custs = state.crmCustomersCache || [];
      const ords = state.promoEvalOrders || [];
      openModal('Ghi nhận đối soát khuyến mãi đơn hàng',
        '<form class="mn-form-grid" data-form="promo-record-evaluation">' +
          '<input type="hidden" name="campaign_id" value="' + esc(a.dataset.id) + '">' +
          '<label class="mn-span-2">Khách hàng<select name="customer_id" required>' + optHtml(custs, 'customerId', custLabel) + '</select></label>' +
          '<label class="mn-span-2">Đơn hàng nội bộ<select name="sales_order_id" required>' + optHtml(ords, 'sales_order_id', o => o.order_code + ' · ' + (o.customer_name || '') + ' · ' + money(o.grand_total)) + '</select></label>' +
          '<label>Kết quả đối soát<select name="eligibility_status"><option value="ELIGIBLE">ELIGIBLE (Đủ điều kiện)</option><option value="PARTIAL">PARTIAL (Một phần)</option><option value="INELIGIBLE">INELIGIBLE (Không đủ ĐK)</option><option value="NEEDS_REVIEW">NEEDS_REVIEW (Chờ kiểm tra)</option></select></label>' +
          '<label>Giá trị đủ điều kiện (VND)<input name="eligible_order_amount" type="number" min="0" step="1"></label>' +
          '<label class="mn-span-2">Bằng chứng đối soát (JSON, bắt buộc nếu ELIGIBLE)<input name="evidence_json" value=\'{"verified_by_order":true}\'></label>' +
          '<label class="mn-span-2">Ghi chú rà soát<input name="review_notes" value="Đối soát theo quy tắc chiến dịch"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit"' + (!custs.length || !ords.length ? ' disabled' : '') + '>Lưu kết quả đối soát</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'promo-review-rule') {
      await task(a, async () => { await mnBackend2StaffRequest('mnPromotionReviewRule', { ruleId: a.dataset.id, decision: a.dataset.decision }); note('Đã xác nhận quy tắc.'); await softRefreshStaff('catalog-admin', ['promoWorkspace', 'custPromosCache']); });
      return;
    }
    if (act === 'promo-camp-status') {
      const reason = window.prompt('Lý do đổi trạng thái chiến dịch (' + a.dataset.next + '):', 'Điều hành khuyến mãi');
      if (!reason || !reason.trim()) return;
      await task(a, async () => { await mnBackend2StaffRequest('mnPromotionSetCampaignStatus', { campaignId: a.dataset.id, status: a.dataset.next, reason: reason.trim() }); note('Đã cập nhật trạng thái chiến dịch.'); await softRefreshStaff('catalog-admin', ['promoWorkspace', 'custPromosCache']); });
      return;
    }

    // System Staff Admin Actions
    if (act === 'sys-staff-create-modal') {
      openModal('Tạo tài khoản nhân viên mới',
        '<form class="mn-form-grid" data-form="staff-create">' +
          '<label>Họ tên<input name="fullName" minlength="2" maxlength="120" required></label>' +
          '<label>Điện thoại<input name="phone" inputmode="tel" required></label>' +
          '<label>Email<input name="email" type="email"></label>' +
          '<label>Mật khẩu tạm (≥12 ký tự)<input name="password" type="password" minlength="12" required></label>' +
          '<label class="mn-span-2">Vai trò ban đầu<select name="roleCode"><option value="SALES">SALES (Kinh doanh)</option><option value="WAREHOUSE_DISPATCH">WAREHOUSE_DISPATCH (Kho / Điều phối)</option><option value="DRIVER">DRIVER (Tài xế)</option><option value="ACCOUNTANT">ACCOUNTANT (Kế toán)</option></select></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo tài khoản</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'sys-staff-edit-modal') {
      const u = (state.staffUsersCache || []).find(x => x.userId === a.dataset.id);
      if (!u) return;
      openModal('Sửa tài khoản: ' + u.fullName,
        '<form class="mn-form-grid" data-form="staff-edit">' +
          '<input type="hidden" name="userId" value="' + esc(u.userId) + '">' +
          '<label>Họ tên<input name="full_name" required value="' + esc(u.fullName) + '"></label>' +
          '<label>Điện thoại<input name="phone" inputmode="tel" required value="' + esc(u.phone) + '"></label>' +
          '<label class="mn-span-2">Email<input name="email" type="email" value="' + esc(u.email || '') + '"></label>' +
          '<label class="mn-span-2">Lý do cập nhật<input name="reason" required value="Cập nhật hồ sơ nhân sự"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu thay đổi</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'sys-staff-role-modal') {
      const u = (state.staffUsersCache || []).find(x => x.userId === a.dataset.id) || {};
      openModal('Phân quyền vai trò · ' + (u.fullName || ''),
        '<form class="mn-form-grid" data-form="staff-role-change">' +
          '<input type="hidden" name="userId" value="' + esc(a.dataset.id) + '">' +
          '<label>Vai trò<select name="roleCode"><option value="SALES">SALES</option><option value="DRIVER">DRIVER</option><option value="WAREHOUSE_DISPATCH">WAREHOUSE_DISPATCH</option><option value="ACCOUNTANT">ACCOUNTANT</option><option value="ADMIN">ADMIN</option></select></label>' +
          '<label>Hành động<select name="mode"><option value="assign">Gán vai trò</option><option value="revoke">Thu hồi vai trò</option></select></label>' +
          '<label class="mn-span-2">Lý do kiểm toán<input name="reason" required value="Cập nhật phân quyền nhân sự"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu phân quyền</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'sys-staff-status') {
      const reason = window.prompt('Lý do đổi trạng thái tài khoản (' + a.dataset.next + '):', 'Quản trị truy cập nhân sự');
      if (!reason || !reason.trim()) return;
      await task(a, async () => { await mnBackend2StaffRequest('mnAuthSetStaffStatus', { userId: a.dataset.id, status: a.dataset.next, reason: reason.trim() }); note('Đã đổi trạng thái tài khoản.'); await softRefreshStaff('users', ['staffUsersCache']); });
      return;
    }

    // Customer Quick Order / Reorder / Bulk SKU / Notifications
    if (act === 'cart-add-carton') {
      const idx = Number(a.dataset.index), cq = Number(a.dataset.cq || 1);
      if (state.cart[idx]) {
        state.cart[idx].quantity = Math.min(999, Number(state.cart[idx].quantity || 0) + cq);
        saveCart(); refreshCartBadge(); await refreshActiveCartView();
      }
      return;
    }
    if (act === 'cust-quick-add-id') {
      const prod = state.products.find(pr => String(pr.productId) === String(a.dataset.id));
      if (prod) {
        const pickedOpt = prodSelectedUnitOption(prod);
        const uid = String((pickedOpt && pickedOpt.unitId) || prod.unitId || '');
        const old = state.cart.find(z => z.productId === prod.productId && String(z.unitId || prod.unitId || '') === uid);
        if (old) old.quantity = Math.min(999, Number(old.quantity) + 1);
        else state.cart.push({
          productId: prod.productId, productName: prod.productName, sku: prod.sku,
          unitId: uid, unitName: (pickedOpt && pickedOpt.unitName) || prod.unitName || '',
          pieceFactor: Number((pickedOpt && pickedOpt.pieceFactor) || 1),
          refPrice: pickedOpt && pickedOpt.unitPrice != null ? pickedOpt.unitPrice : prod.refPrice,
          cartonQuantity: prod.cartonQuantity || '', quantity: 1
        });
        saveCart(); refreshCartBadge(); note('Đã thêm ' + prod.sku + ' vào giỏ.'); await loadCustomer('cart', { keepCache: true, silentUpdate: true, silentRevalidate: true });
      }
      return;
    }
    if (act === 'cust-add-all-wish') {
      let wIds = [];
      try { wIds = JSON.parse(localStorage.getItem('mn_wishlist_v1') || '[]'); } catch (_) {}
      let added = 0;
      (wIds || []).forEach(id => {
        const prod = state.products.find(pr => String(pr.productId) === String(id));
        if (!prod) return;
        const old = state.cart.find(z => z.productId === prod.productId);
        if (old) old.quantity = Math.min(999, Number(old.quantity) + 1);
        else state.cart.push({ productId: prod.productId, productName: prod.productName, sku: prod.sku, unitId: prod.unitId, quantity: 1 });
        added++;
      });
      if (added) { saveCart(); refreshCartBadge(); note('Đã thêm ' + added + ' sản phẩm yêu thích vào giỏ.'); await loadCustomer('cart'); }
      return;
    }
    if (act === 'cust-bulk-sku-add') {
      await ensureGuestPublicCatalogLoaded();
      const pairs = parseBulkPairs($('#mn-cust-bulk-sku') ? $('#mn-cust-bulk-sku').value : '', false);
      if (!pairs.length) { note('Chưa nhận diện được dòng SKU + Số lượng nào.', true); return; }
      let ok = 0;
      pairs.forEach(pr => {
        const prod = state.products.find(x => String(x.sku || '').toUpperCase() === pr.code || String(x.barcode || '').toUpperCase() === pr.code);
        if (!prod) return;
        const old = state.cart.find(z => z.productId === prod.productId);
        const q = Math.max(1, Math.min(999, Math.floor(Number(pr.value) || 1)));
        if (old) old.quantity = Math.min(999, Number(old.quantity) + q);
        else state.cart.push({
          productId: prod.productId, productName: prod.productName, sku: prod.sku,
          unitId: prod.unitId, unitName: prod.unitName || '', refPrice: prod.refPrice,
          cartonQuantity: prod.cartonQuantity || '', quantity: q
        });
        ok++;
      });
      saveCart(); refreshCartBadge();
      note(ok ? ('Đã thêm ' + ok + ' / ' + pairs.length + ' mã SKU vào giỏ.') : 'Không có mã SKU nào khớp danh mục.', ok === 0);
      if (ok) await refreshActiveCartView();
      return;
    }
    if (act === 'cust-reorder') {
      await task(a, async () => {
        const res = await mnBackend2Request('mnOrderGetDetail', { orderId: a.dataset.id });
        const items = res.items || [];
        if (!items.length) throw new Error('Đơn hàng cũ không có dòng sản phẩm.');
        items.forEach(it => {
          const old = state.cart.find(z => z.productId === it.product_id);
          const q = Math.max(1, Math.min(999, Math.round(Number(it.quantity_ordered) || 1)));
          if (old) old.quantity = Math.min(999, Number(old.quantity) + q);
          else state.cart.push({ productId: it.product_id, productName: it.product_name_snapshot, sku: it.sku_snapshot, unitId: it.unit_id, quantity: q });
        });
        saveCart(); refreshCartBadge();
        note('Đã nạp ' + items.length + ' mặt hàng từ đơn ' + ((res.order && res.order.order_code) || '') + ' vào giỏ.');
        await loadCustomer('cart');
      });
      return;
    }
    if (act === 'cust-load-notifs') {
      await task(a, async () => {
        const res = await mnBackend2Request('mnOpsGetWorkspace', {});
        const box = $('#mn-cust-notif-list');
        if (!box) return;
        const items = res.notifications || [];
        box.innerHTML = items.length
          ? items.map(n => '<div class="mn-address mn-mt-sm' + (n.status === 'UNREAD' ? ' mn-notif-unread' : '') + '"><strong>' + esc(n.title) + '</strong> ' + statusBadge(n.status) + '<p>' + esc(n.message) + '</p><small>' + esc(shortDate(n.createdAt)) + '</small></div>').join('')
          : '<p class="mn-muted">Bạn chưa có thông báo mới nào.</p>';
      });
      return;
    }

    // Finance Loyalty Admin & CRM Tier Rule Modals
    if (act === 'fin-reward-modal') {
      openModal('Thêm / Cập nhật Quà tặng Loyalty',
        '<form class="mn-form-grid" data-form="fin-save-reward">' +
          '<label>Mã quà<input name="reward_code" required placeholder="RW-VOUCHER50K"></label>' +
          '<label>Loại quà<select name="reward_type"><option value="VOUCHER">VOUCHER</option><option value="GIFT">GIFT</option><option value="DISCOUNT">DISCOUNT</option></select></label>' +
          '<label class="mn-span-2">Tên quà tặng<input name="reward_name" required></label>' +
          '<label>Điểm cần đổi<input name="points_required" type="number" min="1" required></label>' +
          '<label>Giá trị quy đổi (VND)<input name="reward_value" type="number" min="0" required></label>' +
          '<label>Tồn quà (trống = không giới hạn)<input name="stock_quantity" type="number" min="0"></label>' +
          '<label>Trạng thái<select name="status"><option value="ACTIVE">ACTIVE</option><option value="INACTIVE">INACTIVE</option></select></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu quà tặng</button>' +
        '</form>');
      return;
    }
    if (act === 'fin-review-redemption') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnFinanceReviewRedemption', { redemptionId: a.dataset.id, decision: a.dataset.decision, notes: 'Xử lý từ Admin Loyalty' });
        invalidateStaffCaches(['finWorkspace', 'custPointsCache']);
        note('Đã cập nhật trạng thái đổi quà -> ' + a.dataset.decision);
        await loadStaff('finance', { forceRefresh: true });
      });
      return;
    }
    if (act === 'fin-program-modal') {
      openModal('Cấu hình Chương trình tích điểm Loyalty',
        '<form class="mn-form-grid" data-form="fin-save-program">' +
          '<label>Mã CT<input name="program_code" required placeholder="LOY-DEFAULT"></label>' +
          '<label>Đơn vị phát hành<select name="program_issuer"><option value="NPP_INTERNAL">NPP_INTERNAL</option><option value="PLVT_COMPANY">PLVT_COMPANY</option><option value="OTHER">OTHER</option></select></label>' +
          '<label class="mn-span-2">Tên chương trình<input name="program_name" required></label>' +
          '<label>Số tiền = 1 điểm (VND)<input name="base_amount_per_point" type="number" min="1000" value="100000"></label>' +
          '<label>Trạng thái<select name="program_status"><option value="ACTIVE">ACTIVE</option><option value="DRAFT">DRAFT</option><option value="SUSPENDED">SUSPENDED</option></select></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu chương trình Loyalty</button>' +
        '</form>');
      return;
    }
    if (act === 'crm-tier-modal') {
      openModal('Thêm / Sửa Quy tắc Hạng thành viên (CustomerTierRules)',
        '<form class="mn-form-grid" data-form="crm-save-tier">' +
          '<label>Mã hạng<input name="tier_code" required placeholder="GOLD"></label>' +
          '<label>Tên hạng<input name="tier_name" required placeholder="Khách hàng Vàng"></label>' +
          '<label>Doanh số tối thiểu (VND)<input name="min_purchase_amount" type="number" min="0" required></label>' +
          '<label>Kỳ xét hạng<select name="evaluation_period"><option value="YEARLY">YEARLY</option><option value="QUARTERLY">QUARTERLY</option><option value="MONTHLY">MONTHLY</option></select></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu quy tắc hạng</button>' +
        '</form>');
      return;
    }

    // Promotions Sub-Entity Modals
    if (act === 'promo-ruleprod-modal') {
      const prm = state.promoWorkspace || {};
      const cat = state.catalogWorkspace || {};
      openModal('Gán sản phẩm cho Quy tắc khuyến mãi',
        '<form class="mn-form-grid" data-form="promo-add-ruleprod">' +
          '<label class="mn-span-2">Quy tắc<select name="promotion_rule_id" required>' + optHtml(prm.rules || [], 'ruleId', rl => rl.ruleCode + ' · ' + rl.ruleName) + '</select></label>' +
          '<label>Sản phẩm nội bộ<select name="product_id"><option value="">-- Khớp theo SKU / Nhóm --</option>' + optHtml(cat.products || [], 'productId', pr => pr.sku + ' · ' + pr.productName) + '</select></label>' +
          '<label>Kiểu khớp<select name="match_mode"><option value="INTERNAL_PRODUCT">INTERNAL_PRODUCT</option><option value="EXACT_SKU">EXACT_SKU</option><option value="PRODUCT_GROUP">PRODUCT_GROUP</option></select></label>' +
          '<label>SKU nguồn (tùy chọn)<input name="source_sku"></label>' +
          '<label>SL tối thiểu<input name="min_quantity" type="number" min="1" value="1"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu gán sản phẩm</button>' +
        '</form>');
      return;
    }
    if (act === 'promo-stacking-modal') {
      const prm = state.promoWorkspace || {};
      openModal('Thêm Quy tắc cộng dồn (PromotionStackingRules)',
        '<form class="mn-form-grid" data-form="promo-add-stacking">' +
          '<label>Chiến dịch chính<select name="campaign_id" required>' + optHtml(prm.campaigns || [], 'campaignId', c => c.campaignCode + ' · ' + c.campaignName) + '</select></label>' +
          '<label>Mã chiến dịch đối chiếu<input name="other_campaign_code" required placeholder="KM-KHAC"></label>' +
          '<label>Tương thích<select name="compatibility"><option value="DENY">DENY (Không cộng dồn)</option><option value="ALLOW">ALLOW (Cho phép)</option><option value="ALLOW_WITH_LIMIT">ALLOW_WITH_LIMIT</option></select></label>' +
          '<label>Độ ưu tiên<input name="precedence" type="number" value="1"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu quy tắc cộng dồn</button>' +
        '</form>');
      return;
    }
    if (act === 'promo-audience-modal') {
      const prm = state.promoWorkspace || {};
      openModal('Thêm Đối tượng áp dụng (PromotionAudienceRules)',
        '<form class="mn-form-grid" data-form="promo-add-audience">' +
          '<label>Chiến dịch<select name="campaign_id" required>' + optHtml(prm.campaigns || [], 'campaignId', c => c.campaignCode + ' · ' + c.campaignName) + '</select></label>' +
          '<label>Phạm vi đối tượng<select name="audience_type"><option value="ALL_CUSTOMERS">ALL_CUSTOMERS</option><option value="CUSTOMER_TYPE">CUSTOMER_TYPE</option><option value="CUSTOMER_TIER">CUSTOMER_TIER</option><option value="HORECA">HORECA</option></select></label>' +
          '<label>Nhóm KH (nếu có)<input name="customer_type" placeholder="WHOLESALE / HORECA"></label>' +
          '<label>Hạng KH (nếu có)<input name="tier_code" placeholder="GOLD"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu đối tượng</button>' +
        '</form>');
      return;
    }
    if (act === 'promo-dispatch-modal') {
      const prm = state.promoWorkspace || {};
      openModal('Gửi thông báo chiến dịch (PromotionDispatches)',
        '<form class="mn-form-grid" data-form="promo-create-dispatch">' +
          '<label class="mn-span-2">Chiến dịch<select name="campaign_id" required>' + optHtml(prm.campaigns || [], 'campaignId', c => c.campaignCode + ' · ' + c.campaignName) + '</select></label>' +
          '<label>Tên đợt gửi<input name="dispatch_name" required value="Gửi thông báo ưu đãi mới"></label>' +
          '<label>Kênh<select name="channel"><option value="IN_APP">IN_APP (Trong cổng KH)</option><option value="WEBSITE">WEBSITE</option><option value="ZALO">ZALO</option><option value="MANUAL_EXPORT">MANUAL_EXPORT</option></select></label>' +
          '<label class="mn-span-2">Nội dung gửi khách<textarea name="message" rows="2" required></textarea></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Tạo &amp; Gửi thông báo</button>' +
        '</form>');
      return;
    }
    if (act === 'promo-claim-modal') {
      const prm = state.promoWorkspace || {};
      await ensureCrmCustomers();
      openModal('Ghi nhận Claim trả thưởng khuyến mãi',
        '<form class="mn-form-grid" data-form="promo-save-claim">' +
          '<label>Chiến dịch<select name="campaign_id" required>' + optHtml(prm.campaigns || [], 'campaignId', c => c.campaignCode) + '</select></label>' +
          '<label>Quyền lợi<select name="promotion_benefit_id" required>' + optHtml(prm.benefits || [], 'benefitId', b => b.benefitType + ' · ' + money(b.benefitAmount || 0)) + '</select></label>' +
          '<label class="mn-span-2">Khách hàng<select name="customer_id" required>' + optHtml(state.crmCustomersCache || [], 'customerId', custLabel) + '</select></label>' +
          '<label>Số lượng<input name="claim_quantity" type="number" min="1" value="1" required></label>' +
          '<label>Giá trị (VND)<input name="claim_value" type="number" min="0"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Ghi nhận Claim</button>' +
        '</form>');
      return;
    }
    if (act === 'promo-claim-fulfill') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnPromotionSaveClaim', { input: { promotion_claim_id: a.dataset.id, claim_status: 'FULFILLED' } });
        note('Đã hoàn tất Claim trả thưởng.');
        await softRefreshStaff('catalog-admin', ['promoWorkspace']);
      });
      return;
    }

    // KiotViet Actions
    if (act === 'kv-tpl-cust' && state.kvWorkspace) {
      exportCsvFile('mau-kiotviet-khach-hang-35cot.csv', state.kvWorkspace.customerHeaders || [], []);
      return;
    }
    if (act === 'kv-tpl-order' && state.kvWorkspace) {
      exportCsvFile('mau-kiotviet-don-hang-39cot.csv', state.kvWorkspace.orderHeaders || [], []);
      return;
    }
    if (act === 'kv-inspect-batch') {
      const route = a.dataset.kind === 'order' ? 'mnKvInspectOrderImport' : 'mnKvInspectCustomerImport';
      await task(a, async () => {
        const res = await mnBackend2StaffRequest(route, { batchId: a.dataset.id });
        openModal('Audit trước Commit · Batch ' + a.dataset.id.slice(0, 12), '<pre class="mn-json-pre">' + esc(JSON.stringify(res, null, 2)) + '</pre>');
      });
      return;
    }
    if (act === 'kv-commit-batch') {
      if (!window.confirm('Commit chính thức batch staging này vào kho lưu trữ KiotViet?')) return;
      const route = a.dataset.kind === 'order' ? 'mnKvCommitOrderImport' : 'mnKvCommitCustomerImport';
      await task(a, async () => {
        const res = await mnBackend2StaffRequest(route, { batchId: a.dataset.id });
        note('Đã Commit batch KiotViet (' + (res.created || 0) + ' mới, ' + (res.changed || 0) + ' đổi).');
        await softRefreshStaff('users', ['kvWorkspace']);
      });
      return;
    }
    if (act === 'kv-suggest-matches') {
      await task(a, async () => {
        const res = await mnBackend2StaffRequest('mnKvSuggestCustomerMatches', { kvCustomerId: a.dataset.id });
        const cands = res.candidates || [];
        openModal('Gợi ý khớp khách hàng CRM',
          cands.length
            ? '<div class="mn-table-wrap"><table><thead><tr><th>Mã · Tên CRM</th><th>Phương thức · Điểm khớp</th><th>Thao tác</th></tr></thead><tbody>' +
              cands.map(c => '<tr><td><strong>' + esc(c.customerCode) + '</strong> · ' + esc(c.customerName) + '<br><small>' + esc((c.reasons || []).join(', ')) + '</small></td><td>' + esc(c.matchMethod) + ' (' + Math.round(Number(c.score) * 100) + '%)</td><td><button type="button" class="mn-btn mn-primary mn-btn-sm" data-action="kv-create-link" data-kv="' + esc(a.dataset.id) + '" data-cust="' + esc(c.customerId) + '" data-method="' + esc(c.matchMethod) + '" data-score="' + esc(c.score) + '">Tạo liên kết</button></td></tr>').join('') +
              '</tbody></table></div>'
            : '<p class="mn-empty">Chưa tìm thấy khách hàng CRM trùng SĐT, MST hoặc tên.</p>');
      });
      return;
    }
    if (act === 'kv-create-link') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnKvCreateCustomerLink', {
          kvCustomerId: a.dataset.kv, customerId: a.dataset.cust,
          matchMethod: a.dataset.method || 'MANUAL', confidence: Number(a.dataset.score || 1)
        });
        closeModal();
        note('Đã tạo yêu cầu liên kết khách hàng KiotViet ↔ CRM.');
        await softRefreshStaff('users', ['kvWorkspace']);
      });
      return;
    }
    if (act === 'kv-review-link') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnKvReviewCustomerLink', { linkId: a.dataset.id, decision: a.dataset.decision, note: 'Xử lý từ Admin' });
        note('Đã cập nhật liên kết CRM -> ' + a.dataset.decision);
        await softRefreshStaff('users', ['kvWorkspace']);
      });
      return;
    }
    if (act === 'kv-review-note') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnKvReviewNote', { noteReviewId: a.dataset.id, decision: a.dataset.decision, reviewNote: 'Rà soát từ Admin' });
        note('Đã cập nhật KVNoteReview.');
        await softRefreshStaff('users', ['kvWorkspace']);
      });
      return;
    }

    // Operations & Snapshots Actions
    if (act === 'snapshot-check-status') {
      const sid = ($('#mn-snap-id-inp') && $('#mn-snap-id-inp').value) || state.lastSnapshotId;
      if (!sid) { note('Nhập Snapshot ID để kiểm tra.', true); return; }
      await task(a, async () => {
        const res = await mnBackend2StaffRequest('mnSnapshotGetStatus', { snapshotId: sid.trim() });
        openModal('Trạng thái Snapshot ' + sid, '<pre class="mn-json-pre">' + esc(JSON.stringify(res, null, 2)) + '</pre>');
      });
      return;
    }
    if (act === 'ops-read-notif') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOpsMarkNotificationRead', { notificationId: a.dataset.id });
        await softRefreshStaff('operations', ['opsWorkspace']);
      });
      return;
    }
    if (act === 'ops-read-all-notifs') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOpsMarkNotificationRead', { markAll: true });
        note('Đã đánh dấu tất cả thông báo là đã đọc.');
        await softRefreshStaff('operations', ['opsWorkspace']);
      });
      return;
    }
    if (act === 'ops-review-sched') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOpsSaveWorkSchedule', { input: { action: 'REVIEW', scheduleId: a.dataset.id, decision: a.dataset.decision } });
        note('Đã cập nhật trạng thái ca làm việc.');
        await softRefreshStaff('operations', ['opsWorkspace']);
      });
      return;
    }
    if (act === 'ops-submit-backlog-all') {
      const ids = ((state.opsWorkspace && state.opsWorkspace.eligibleOrders) || []).map(o => o.orderId).slice(0, 100);
      if (!ids.length) return;
      await task(a, async () => {
        const res = await mnBackend2StaffRequest('mnOpsManageBacklogBatch', { input: { orderIds: ids, submission_mode: 'CONSOLIDATED', notes: 'Nộp tổng hợp từ cổng nội bộ' } });
        note('Đã tạo đợt nộp ' + res.batchCode + ' (' + res.totalOrders + ' đơn).');
        await softRefreshStaff('operations', ['opsWorkspace']);
      });
      return;
    }
    if (act === 'ops-review-batch') {
      await task(a, async () => {
        await mnBackend2StaffRequest('mnOpsManageBacklogBatch', { input: { action: 'REVIEW', submissionBatchId: a.dataset.id, decision: a.dataset.decision } });
        note('Đã duyệt đợt nộp sản lượng.');
        await softRefreshStaff('operations', ['opsWorkspace']);
      });
      return;
    }

    // Debt Handover & Sales Collection Tracking Actions
    if (act === 'ops-open-debt-notif') {
      if (a.dataset.unread === '1' && a.dataset.id) {
        mnBackend2StaffRequest('mnOpsMarkNotificationRead', { notificationId: a.dataset.id }).catch(() => {});
        invalidateStaffCaches(['opsWorkspace']);
      }
      state.staffSubTabs.debt = staffHasRole('ADMIN') || staffHasRole('ACCOUNTANT') ? 'reconcile' : 'slips';
      await loadStaff('debt-handover', { forceRefresh: true });
      return;
    }
    if (act === 'debt-jump-from-order') {
      state.debtBatchFilter = a.dataset.batchId || '';
      state.debtSlipFilter = 'ALL';
      state.staffSubTabs.debt = 'slips';
      await loadStaff('debt-handover', { forceRefresh: true });
      return;
    }
    if (act === 'debt-claim-from-order') {
      state.debtSelectedOrderIds = a.dataset.id ? [String(a.dataset.id)] : [];
      state.staffSubTabs.debt = 'self-claim';
      await loadStaff('debt-handover', { forceRefresh: true });
      return;
    }
    if (act === 'debt-handover-from-order') {
      state.debtSelectedOrderIds = a.dataset.id ? [String(a.dataset.id)] : [];
      state.staffSubTabs.debt = 'handover';
      await loadStaff('debt-handover', { forceRefresh: true });
      return;
    }
    if (act === 'debt-view-mode') {
      state.debtViewMode = a.dataset.mode === 'cards' ? 'cards' : 'table';
      if (state.debtWorkspace && state.activeStaffTab === 'debt-handover') {
        rerenderDebtTabInPlace(true);
      } else {
        await loadStaff('debt-handover', { keepCache: true });
      }
      return;
    }
    if (act === 'debt-clear-filters') {
      await resetDebtFilters();
      return;
    }
    if (act === 'debt-slip-more') {
      state.debtSlipRenderCap = (Number(state.debtSlipRenderCap) || 80) + 80;
      const base = window.__mnDebtBaseSlips || [];
      const filtered = window.__mnLastDebtFilteredSlips || base;
      const region = $('#mn-debt-list-region');
      if (region && state.debtWorkspace) {
        const ws = state.debtWorkspace;
        const pendingIdsSet = new Set(base.filter(s => s.slipStatus === 'PENDING_ACCEPT').map(s => String(s.handoverSlipId)));
        const selSlipSet = new Set(state.debtSelectedSlipIds || []);
        region.innerHTML = renderDebtSlipsListMarkup(filtered, ws, !!ws.canManage, pendingIdsSet, selSlipSet, debtEffectiveViewMode());
      }
      return;
    }
    if (act === 'debt-quick-entry-modal') {
      openDebtQuickEntryModal();
      return;
    }
    if (act === 'debt-scan-modal') {
      openDebtScanModal(!state.debtScanRows.length);
      return;
    }
    if (act === 'debt-scan-add-row') {
      state.debtScanRows.push({
        checked: true,
        slip_date: state.debtScanMeta.handoverDate || localIsoDate(new Date()),
        customer_name: '', customer_phone: '', slip_code: '', order_code: '',
        assigned_amount: 0, due_date: '', deliverer_name: '', notes: '', proof_file_id: '', proof_url: ''
      });
      const box = $('#mn-debt-scan-table-box');
      if (box) box.innerHTML = renderDebtScanTableHtml();
      updateDebtScanFooter();
      return;
    }
    if (act === 'debt-scan-rm-row') {
      const idx = Number(a.dataset.idx);
      if (Number.isInteger(idx) && idx >= 0 && idx < state.debtScanRows.length) {
        state.debtScanRows.splice(idx, 1);
        const box = $('#mn-debt-scan-table-box');
        if (box) box.innerHTML = renderDebtScanTableHtml();
        updateDebtScanFooter();
      }
      return;
    }
    if (act === 'debt-scan-clear') {
      state.debtScanRows = [];
      state.debtScanMeta.batchProofs = [];
      state.debtScanMeta.salesNameHint = '';
      state.debtScanMeta.engine = '';
      const body = $('#mn-modal-body');
      if (body) body.innerHTML = renderDebtScanModalBody();
      return;
    }
    if (act === 'debt-scan-commit') {
      if (state.debtScanBusy) { note('Đang quét ảnh, vui lòng đợi xong.', true); return; }
      const picked = (state.debtScanRows || []).filter(r => r.checked !== false && (r.customer_name || '').trim() && Number(r.assigned_amount || 0) > 0);
      if (!picked.length) { note('Cần ít nhất 1 dòng đã chọn có tên khách hàng và số tiền > 0.', true); return; }
      const ws = state.debtWorkspace || {};
      const isDispatch = !!ws.canDispatch;
      const isSelfClaim = !isDispatch && !!ws.canSelfClaim;
      const salesUserId = ($('#mn-debt-scan-sales') && $('#mn-debt-scan-sales').value) || state.debtScanMeta.salesUserId || '';
      const hoDate = ($('#mn-debt-scan-hodate') && $('#mn-debt-scan-hodate').value) || localIsoDate(new Date());
      const dueDate = ($('#mn-debt-scan-duedate') && $('#mn-debt-scan-duedate').value) || '';
      const autoAccept = !isSelfClaim && !!($('#mn-debt-scan-autoaccept') && $('#mn-debt-scan-autoaccept').checked);
      const batchProof = (state.debtScanMeta.batchProofs || []).find(p => p.kind === 'HANDOVER_TABLE') || (state.debtScanMeta.batchProofs || [])[0] || {};
      const extraBatchProofs = (state.debtScanMeta.batchProofs || []).filter(p => p.url && p.url !== batchProof.url && p.kind === 'HANDOVER_TABLE');

      await task(a, async () => {
        const res = await mnBackend2StaffRequest('mnDebtHandoverCreateBatch', {
          input: {
            idempotency_key: genKey('DHS'),
            self_claim: isSelfClaim,
            auto_accept: autoAccept,
            source_type: isSelfClaim ? 'SALES_SELF_CLAIM' : 'MANUAL',
            assigned_sales_user_id: salesUserId,
            handover_date: hoDate,
            due_date: dueDate,
            proof_file_id: batchProof.fileId || '',
            proof_url: batchProof.url || '',
            notes: 'Nhập tự động từ quét ' + (state.debtScanMeta.batchProofs || []).length + ' ảnh' + (state.debtScanMeta.engine ? (' (' + state.debtScanMeta.engine + ')') : ''),
            manual_slips: picked.map((r, idx) => ({
              slip_code: String(r.slip_code || '').trim(),
              order_code: String(r.order_code || '').trim(),
              slip_date: r.slip_date || hoDate,
              due_date: dueDate,
              customer_name: String(r.customer_name || '').trim(),
              customer_phone: String(r.customer_phone || '').trim(),
              assigned_amount: Math.round(Number(r.assigned_amount || 0)),
              notes: String(r.notes || '').trim(),
              proof_file_id: r.proof_file_id || '',
              proof_url: r.proof_url || '',
              extra_proofs: idx === 0 ? extraBatchProofs.map(ep => ({ proof_file_id: ep.fileId, proof_url: ep.url, note: 'Ảnh bảng danh sách bàn giao' })) : []
            }))
          }
        });
        state.debtScanRows = [];
        state.debtScanMeta.batchProofs = [];
        state.staffSubTabs.debt = 'slips';
        closeModal();
        note('Đã lưu đợt bàn giao ' + res.batchCode + ' gồm ' + res.totalSlips + ' phiếu (' + money(res.totalAssignedAmount) + ')!');
        await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
      });
      return;
    }
    if (act === 'debt-proof-gallery') {
      openDebtProofGalleryModal(a.dataset.id, Number(a.dataset.idx) || 0);
      return;
    }
    if (act === 'debt-remove-staged-photo') {
      const idx = Number(a.dataset.idx);
      if (Number.isInteger(idx) && idx >= 0 && idx < state.debtModalPhotos.length) {
        state.debtModalPhotos.splice(idx, 1);
        renderDebtPhotoStrip('#mn-debt-modal-photo-strip');
      }
      return;
    }
    if (act === 'debt-set-date-offset') {
      const tgt = document.getElementById(a.dataset.target || '');
      if (tgt) tgt.value = localIsoDate(new Date(Date.now() + (Number(a.dataset.days) || 0) * 86400000));
      return;
    }
    if (act === 'debt-fill-note') {
      const tgt = document.getElementById(a.dataset.target || '');
      if (tgt) tgt.value = a.dataset.note || '';
      return;
    }
    if (act === 'debt-filter-customer') {
      state.debtQuery = a.dataset.name || '';
      state.debtSlipFilter = 'ALL';
      state.debtBatchFilter = '';
      state.debtSlipRenderCap = 80;
      state.debtPage = 1;
      state.staffSubTabs.debt = 'slips';
      if (!debtFilterNeedsServer(state.debtWorkspace)) {
        rerenderDebtTabInPlace(false);
      } else {
        await loadStaff('debt-handover', { forceRefresh: true });
      }
      return;
    }
    if (act === 'debt-page-go') {
      state.debtPage = Math.max(1, Number(a.dataset.page) || 1);
      state.debtSlipRenderCap = 80;
      await loadStaff('debt-handover', { forceRefresh: true });
      return;
    }
    if (act === 'debt-server-search') {
      state.debtPage = 1;
      state.debtSlipRenderCap = 80;
      await loadStaff('debt-handover', { forceRefresh: true });
      return;
    }
    if (act === 'debt-cust-more') {
      state.debtCustVisible = (Number(state.debtCustVisible) || 100) + 100;
      if ($('#mn-debt-cust-tbody')) {
        applyDebtCustomerSearch(state.debtCustQuery || '');
      } else {
        rerenderDebtTabInPlace(true);
      }
      return;
    }
    if (act === 'debt-accept-selected') {
      const ids = (state.debtSelectedSlipIds || []).slice();
      if (!ids.length) { note('Hãy tích chọn ít nhất 1 phiếu chờ nhận.', true); return; }
      const idSet = new Set(ids.map(String));
      const optSnap = snapshotDebtWorkspaceLight();
      if (state.debtWorkspace && state.debtWorkspace.slips) {
        state.debtWorkspace.slips.forEach(s => {
          if (idSet.has(String(s.handoverSlipId)) && s.slipStatus === 'PENDING_ACCEPT') {
            s.slipStatus = 'ACCEPTED';
            if (s.reconcileStatus === 'UNRECONCILED') s.reconcileStatus = 'MATCHED';
          }
        });
        state.debtSelectedSlipIds = [];
        recomputeDebtAggregatesLocal(state.debtWorkspace);
        syncDebtNavBadge(state.debtWorkspace);
        rerenderDebtTabInPlace(true);
      }
      await task(a, async () => {
        try {
          const res = await mnBackend2StaffRequest('mnDebtHandoverRespond', {
            input: { action: 'ACCEPT_SLIPS', handover_slip_ids: ids, note: 'Sale xác nhận nhận danh sách phiếu đã chọn' }
          });
          state.debtSelectedSlipIds = [];
          note('Đã xác nhận nhận ' + Number(res.acceptedCount || 0) + ' phiếu công nợ.');
          await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
        } catch (err) {
          restoreDebtWorkspaceLight(optSnap);
          throw err;
        }
      });
      return;
    }
    if (act === 'debt-due-modal') {
      const batchId = a.dataset.batchId || '';
      const slipId = a.dataset.slipId || '';
      const curDue = a.dataset.due || localIsoDate(new Date(Date.now() + 7 * 86400000));
      openModal(slipId ? '📅 Đổi hạn thu phiếu công nợ' : '📅 Đổi hạn thu đợt bàn giao',
        '<form class="mn-form-grid" data-form="debt-update-due">' +
          '<input type="hidden" name="handover_batch_id" value="' + esc(batchId) + '">' +
          '<input type="hidden" name="handover_slip_id" value="' + esc(slipId) + '">' +
          '<label class="mn-span-2">Hạn thanh toán mới <span class="mn-req-star">*</span><input name="due_date" type="date" value="' + esc(curDue) + '" required></label>' +
          '<label class="mn-span-2">Lý do gia hạn / ghi chú<input name="reason" placeholder="VD: Khách xin gia hạn thêm 7 ngày do đối chiếu công nợ"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu hạn thu mới</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'debt-filter') {
      await applyDebtFilterChange({ filter: a.dataset.filter || 'ALL' }, { preserveScroll: true });
      return;
    }
    if (act === 'debt-view-batch-slips') {
      await applyDebtFilterChange({ batchId: a.dataset.id || '', filter: 'ALL', subtab: 'slips' }, { preserveScroll: false });
      return;
    }
    if (act === 'debt-view-sales-slips') {
      await applyDebtFilterChange({ salesId: a.dataset.id || '', batchId: '', filter: 'ALL', subtab: 'slips' }, { preserveScroll: false, keepCache: true });
      return;
    }
    if (act === 'debt-pick-sales-orders') {
      const ws = state.debtWorkspace || {};
      const sf = state.debtOrderSalesFilter || '';
      const q = String(state.debtOrderQuery || '').trim();
      const delivOnly = !!state.debtOrderDeliveredOnly;
      const eligible = (ws.eligibleOrders || []).filter(o =>
        !o.alreadyHandedOver &&
        (!sf || String(o.salesUserId) === sf) &&
        (!delivOnly || ['DELIVERED', 'PARTIAL', 'PARTIALLY_DELIVERED'].includes(String(o.deliveryStatus || '').toUpperCase())) &&
        (!q || filterMatch([o.orderCode, o.customerName, o.customerPhone, o.salesUserName, o.driverName, o.shipmentCode].join(' '), q))
      );
      const set = new Set(eligible.map(o => String(o.orderId)));
      state.debtSelectedOrderIds = Array.from(set);
      document.querySelectorAll('.mn-debt-ord-chk').forEach(chk => { if (!chk.disabled) chk.checked = set.has(String(chk.value)); });
      const cntEl = $('#mn-debt-sel-count'), totEl = $('#mn-debt-sel-total');
      if (cntEl) cntEl.textContent = String(eligible.length);
      if (totEl) totEl.textContent = money(eligible.reduce((s, o) => s + Number(o.remainingAmount || 0), 0));
      return;
    }
    if (act === 'debt-clear-sales-orders') {
      state.debtSelectedOrderIds = [];
      document.querySelectorAll('.mn-debt-ord-chk').forEach(chk => { chk.checked = false; });
      const cntEl = $('#mn-debt-sel-count'), totEl = $('#mn-debt-sel-total');
      if (cntEl) cntEl.textContent = '0';
      if (totEl) totEl.textContent = money(0);
      return;
    }
    if (act === 'debt-copy-zalo') {
      const slip = ((state.debtWorkspace && state.debtWorkspace.slips) || []).find(s => s.handoverSlipId === a.dataset.id);
      if (!slip) return;
      const txt = buildZaloDebtReminderText(slip);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => note('Đã copy tin nhắn nhắc nợ gửi Zalo cho ' + slip.customerName + '.')).catch(() => note(txt));
      } else {
        note('Nội dung nhắc nợ đã sẵn sàng.');
      }
      return;
    }
    if (act === 'debt-export-csv') {
      const list = window.__mnLastDebtFilteredSlips || ((state.debtWorkspace && state.debtWorkspace.slips) || []);
      exportCsvFile('phieu-cong-no-ban-giao-' + localIsoDate() + '.csv',
        ['Ma_Phieu', 'Ma_Dot', 'Ma_Don', 'Ngay_Phieu', 'Han_Thu', 'Khach_Hang', 'SDT', 'Sale_Phu_Trach', 'Tien_Ban_Giao', 'Tien_Thuc_Te', 'Chenh_Lech', 'Da_Thu', 'Cho_KT_Duyet', 'Con_Phai_Thu', 'Trang_Thai', 'Qua_Han_Ngay', 'Ngay_Hen_Tra', 'Nhac_Tiep', 'Ghi_Chu_Gan_Nhat'],
        list.map(s => [
          s.slipCode, s.batchCode, s.orderCode || '', s.slipDate || '', s.dueDate || '',
          s.customerName, s.customerPhone || '', s.assignedSalesName || '',
          Number(s.assignedAmount || 0), Number(s.actualAmount || 0), Number(s.discrepancyAmount || 0),
          Number(s.collectedAmount || 0), Number(s.pendingCollectionAmount || 0), Number(s.remainingAmount || 0),
          s.slipStatus, Number(s.overdueDays || 0), s.promisedPaymentDate || '', s.nextFollowUpAt || '', s.lastContactNote || ''
        ]));
      return;
    }
    if (act === 'debt-print-batch') {
      const ws = state.debtWorkspace || {};
      const batch = (ws.batches || []).find(b => b.handoverBatchId === a.dataset.id);
      if (!batch) return;
      const bSlips = (ws.slips || []).filter(s => String(s.handoverBatchId) === String(batch.handoverBatchId));
      triggerPrintHtml(buildDebtHandoverPrintHtml(batch, bSlips));
      return;
    }
    if (act === 'debt-accept-batch') {
      const noteText = window.prompt('Ghi chú xác nhận nhận cả đợt bàn giao phiếu công nợ:', 'Đã kiểm đủ phiếu bản cứng và khớp số tiền');
      if (noteText === null) return;
      const batchId = a.dataset.id;
      const optSnap = snapshotDebtWorkspaceLight();
      if (state.debtWorkspace && state.debtWorkspace.slips) {
        state.debtWorkspace.slips.forEach(s => {
          if (String(s.handoverBatchId) === String(batchId) && s.slipStatus === 'PENDING_ACCEPT') {
            s.slipStatus = 'ACCEPTED';
            if (s.reconcileStatus === 'UNRECONCILED') s.reconcileStatus = 'MATCHED';
          }
        });
        recomputeDebtAggregatesLocal(state.debtWorkspace);
        syncDebtNavBadge(state.debtWorkspace);
        rerenderDebtTabInPlace(true);
      }
      await task(a, async () => {
        try {
          const res = await mnBackend2StaffRequest('mnDebtHandoverRespond', {
            input: { action: 'ACCEPT_BATCH', handover_batch_id: batchId, note: noteText.trim() || 'Sale xác nhận nhận đợt' }
          });
          note('Đã xác nhận nhận ' + Number(res.acceptedCount || 0) + ' phiếu công nợ.');
          await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
        } catch (err) {
          restoreDebtWorkspaceLight(optSnap);
          throw err;
        }
      });
      return;
    }
    if (act === 'debt-accept-slip') {
      const slipId = a.dataset.id;
      const optSnap = snapshotDebtWorkspaceLight();
      if (state.debtWorkspace && state.debtWorkspace.slips) {
        const hit = state.debtWorkspace.slips.find(s => String(s.handoverSlipId) === String(slipId));
        if (hit && hit.slipStatus === 'PENDING_ACCEPT') {
          hit.slipStatus = 'ACCEPTED';
          if (hit.reconcileStatus === 'UNRECONCILED') hit.reconcileStatus = 'MATCHED';
          recomputeDebtAggregatesLocal(state.debtWorkspace);
          syncDebtNavBadge(state.debtWorkspace);
          rerenderDebtTabInPlace(true);
        }
      }
      await task(a, async () => {
        try {
          const res = await mnBackend2StaffRequest('mnDebtHandoverRespond', {
            input: { action: 'ACCEPT_SLIP', handover_slip_id: slipId, note: 'Sale xác nhận nhận phiếu công nợ' }
          });
          note('Đã xác nhận nhận phiếu công nợ.');
          await applyDebtMutationDelta(res, {});
        } catch (err) {
          restoreDebtWorkspaceLight(optSnap);
          throw err;
        }
      });
      return;
    }
    if (act === 'debt-dispute-modal') {
      const slip = ((state.debtWorkspace && state.debtWorkspace.slips) || []).find(s => s.handoverSlipId === a.dataset.id);
      if (!slip) return;
      openModal('⚠️ Báo chênh lệch phiếu #' + slip.slipCode,
        '<div class="mn-address mn-mb"><strong>' + esc(slip.customerName) + '</strong> · Đợt ' + esc(slip.batchCode) + '<br><small>Số tiền bàn giao: <strong>' + money(slip.assignedAmount) + '</strong> · Còn thu: <strong>' + money(slip.remainingAmount) + '</strong></small></div>' +
        '<form class="mn-form-grid" data-form="debt-dispute-slip">' +
          '<input type="hidden" name="handover_slip_id" value="' + esc(slip.handoverSlipId) + '">' +
          '<input type="hidden" id="mn-debt-dispute-fid" name="proof_file_id" value="' + esc(slip.proofFileId || '') + '">' +
          '<label>Số tiền thực tế Sale đề xuất (VND, tùy chọn)<input name="proposed_actual_amount" type="number" min="0" step="1" value="' + Number(slip.actualAmount || 0) + '"></label>' +
          '<label>Ảnh chứng từ / phiếu đối chiếu (Drive)<input type="file" accept="image/*" class="mn-inline-drive-upload" data-scope="proofs" data-subkey="debt-' + esc(slip.slipCode) + '" data-target-input="mn-debt-dispute-url" data-target-file-id="mn-debt-dispute-fid" data-preview="mn-debt-dispute-prev"></label>' +
          '<label class="mn-span-2">Link chứng từ (tự điền sau khi tải ảnh)<input id="mn-debt-dispute-url" name="proof_url" type="url" value="' + esc(slip.proofUrl || '') + '"></label>' +
          '<img id="mn-debt-dispute-prev" class="mn-proof-thumb mn-span-2" hidden alt="Preview chứng từ">' +
          '<label class="mn-span-2">Lý do chênh lệch / Khiếu nại <span class="mn-req-star">*</span><textarea name="reason" rows="3" required placeholder="VD: Khách đã thanh toán trước 500k, trả hàng vỡ 2 bộ, thiếu ký nhận..."></textarea></label>' +
          '<button class="mn-btn mn-danger mn-span-2" type="submit">Gửi báo lệch cho Kế toán đối soát</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'debt-followup-modal') {
      const slip = ((state.debtWorkspace && state.debtWorkspace.slips) || []).find(s => s.handoverSlipId === a.dataset.id);
      if (!slip) return;
      openModal('📞 Cập nhật theo dõi & Hẹn trả · #' + slip.slipCode,
        '<div class="mn-address mn-mb"><strong>' + esc(slip.customerName) + '</strong>' + (slip.customerPhone ? ' · ' + esc(slip.customerPhone) : '') + '<br><small>Còn phải thu: <strong style="color:#b91c1c;">' + money(slip.remainingAmount) + '</strong> · Hạn thu: ' + esc(slip.dueDate || '—') + '</small></div>' +
        '<form class="mn-form-grid" data-form="debt-log-followup">' +
          '<input type="hidden" name="handover_slip_id" value="' + esc(slip.handoverSlipId) + '">' +
          '<label>Hình thức liên hệ<select name="contact_channel">' +
            '<option value="CALL">📞 Gọi điện thoại</option>' +
            '<option value="ZALO">💬 Nhắn tin Zalo</option>' +
            '<option value="VISIT">🏪 Ghé trực tiếp cửa hàng</option>' +
            '<option value="PROMISE">🤝 Khách chốt ngày hẹn trả</option>' +
            '<option value="NO_ANSWER">📵 Không nghe máy / Chưa gặp</option>' +
            '<option value="NOTE">📝 Ghi chú theo dõi nội bộ</option>' +
          '</select></label>' +
          '<label>Ngày khách hẹn thanh toán<input id="mn-debt-fu-promise" name="promised_payment_date" type="date" value="' + esc(slip.promisedPaymentDate || '') + '">' +
            '<span class="mn-debt-quick-chips">' +
              '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-fu-promise" data-days="1">Ngày mai</button>' +
              '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-fu-promise" data-days="3">+3 ngày</button>' +
              '<button type="button" class="mn-debt-pill" data-action="debt-set-date-offset" data-target="mn-debt-fu-promise" data-days="7">+7 ngày</button>' +
            '</span>' +
          '</label>' +
          '<label class="mn-span-2">Ngày nhắc thu tiếp theo<input name="next_follow_up_at" type="date" value="' + esc(slip.nextFollowUpAt || '') + '"></label>' +
          '<input type="hidden" id="mn-debt-followup-fid" name="proof_file_id" value="">' +
          '<label>Ảnh chụp Zalo / chứng từ hẹn trả (tùy chọn, Drive)<input type="file" accept="image/*" class="mn-inline-drive-upload" data-scope="proofs" data-subkey="followup-' + esc(slip.slipCode) + '" data-target-input="mn-debt-followup-url" data-target-file-id="mn-debt-followup-fid" data-preview="mn-debt-followup-prev"></label>' +
          '<label>Link ảnh chứng từ (tự điền sau khi tải)<input id="mn-debt-followup-url" name="proof_url" type="url" placeholder="https://..."></label>' +
          '<img id="mn-debt-followup-prev" class="mn-proof-thumb mn-span-2" hidden alt="Preview chứng từ theo dõi">' +
          '<label class="mn-span-2">Nội dung trao đổi / Kết quả <span class="mn-req-star">*</span><textarea name="note" rows="3" required placeholder="VD: Chị Lan hẹn thứ 6 chuyển khoản đủ 2.5 triệu..."></textarea></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu nhật ký theo dõi</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'debt-collect-modal') {
      const slip = ((state.debtWorkspace && state.debtWorkspace.slips) || []).find(s => s.handoverSlipId === a.dataset.id);
      if (!slip) return;
      openModal('💰 Báo thu tiền phiếu công nợ #' + slip.slipCode,
        '<div class="mn-address mn-mb"><strong>' + esc(slip.customerName) + '</strong> · Đợt ' + esc(slip.batchCode) + '<br><small>Thực tế: ' + money(slip.actualAmount) + ' · Đã thu: ' + money(slip.collectedAmount) + ' · <strong>Còn phải thu: ' + money(slip.remainingAmount) + '</strong></small></div>' +
        '<form class="mn-form-grid" data-form="debt-submit-collection">' +
          '<input type="hidden" name="handover_slip_id" value="' + esc(slip.handoverSlipId) + '">' +
          '<input type="hidden" id="mn-debt-collect-fid" name="proof_file_id" value="">' +
          '<label>Số tiền thu đợt này (VND) <span class="mn-req-star">*</span><input name="amount" type="number" min="1" max="' + Number(slip.remainingAmount || 1) + '" step="1" value="' + Number(slip.remainingAmount || 0) + '" required></label>' +
          '<label>Phương thức thanh toán<select name="payment_method">' +
            '<option value="CASH">CASH (Tiền mặt Sale thu)</option>' +
            '<option value="BANK_TRANSFER">BANK_TRANSFER (Khách chuyển khoản)</option>' +
            '<option value="E_WALLET">E_WALLET (Ví điện tử)</option>' +
            '<option value="CARD">CARD</option>' +
            '<option value="OTHER">OTHER</option>' +
          '</select></label>' +
          '<label>Mã giao dịch / UNC (nếu chuyển khoản)<input name="transaction_reference" placeholder="VD: FT261207..."></label>' +
          '<label>Ảnh biên nhận / Ảnh chuyển khoản (Drive)<input type="file" accept="image/*" class="mn-inline-drive-upload" data-scope="proofs" data-subkey="collect-' + esc(slip.slipCode) + '" data-target-input="mn-debt-collect-url" data-target-file-id="mn-debt-collect-fid" data-preview="mn-debt-collect-prev"></label>' +
          '<label class="mn-span-2">Link ảnh chứng từ (tự điền sau khi tải)<input id="mn-debt-collect-url" name="proof_url" type="url" placeholder="https://..."></label>' +
          '<img id="mn-debt-collect-prev" class="mn-proof-thumb mn-span-2" hidden alt="Preview chứng từ thu tiền">' +
          '<label class="mn-span-2">Ghi chú nộp tiền<input name="note" placeholder="VD: Đã thu tiền mặt đủ, nộp về văn phòng chiều nay"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">📤 Gửi báo thu về Kế toán xác nhận</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'debt-confirm-collection') {
      const dec = String(a.dataset.decision || 'CONFIRM').toUpperCase();
      const reason = dec === 'REJECT'
        ? window.prompt('Nhập lý do từ chối khoản Sale báo thu (bắt buộc):')
        : window.prompt('Ghi chú đối chiếu xác nhận tiền đã về:', 'Đã kiểm khớp tiền mặt / sao kê ngân hàng');
      if (reason === null) return;
      if (dec === 'REJECT' && !reason.trim()) { note('Bắt buộc nhập lý do từ chối.', true); return; }
      await task(a, async () => {
        const res = await mnBackend2StaffRequest('mnDebtHandoverConfirmCollection', {
          input: { handover_slip_id: a.dataset.id, decision: dec, reason: reason.trim() }
        });
        note(dec === 'CONFIRM'
          ? ('Đã xác nhận thu ' + money(res.confirmedAmount || 0) + (res.allocatedToOrder ? ' & tự động phân bổ đơn hàng.' : '.'))
          : 'Đã từ chối khoản thu và thông báo lại cho Sale.');
        await applyDebtMutationDelta(res, { invalidate: ['finWorkspace', 'staffOrdersCache', 'overviewOrdersCache'] });
      });
      return;
    }
    if (act === 'debt-reconcile-modal') {
      const slip = ((state.debtWorkspace && state.debtWorkspace.slips) || []).find(s => s.handoverSlipId === a.dataset.id);
      if (!slip) return;
      openModal('⚖️ Đối soát & Xử lý phiếu nợ #' + slip.slipCode,
        '<div class="mn-address mn-mb"><strong>' + esc(slip.customerName) + '</strong> · Đợt ' + esc(slip.batchCode) + '<br><small>NPP giao: <strong>' + money(slip.assignedAmount) + '</strong> · Đã thu: <strong>' + money(slip.collectedAmount) + '</strong> · Hiện tại: <strong>' + money(slip.actualAmount) + '</strong></small>' +
          (slip.discrepancyReason ? '<br><small style="color:#b91c1c;">Ghi chú lệch: ' + esc(slip.discrepancyReason) + '</small>' : '') +
        '</div>' +
        '<form class="mn-form-grid" data-form="debt-reconcile-slip">' +
          '<input type="hidden" name="handover_slip_id" value="' + esc(slip.handoverSlipId) + '">' +
          '<input type="hidden" id="mn-debt-rec-fid" name="proof_file_id" value="' + esc(slip.proofFileId || '') + '">' +
          '<label>Chế độ xử lý<select name="mode">' +
            '<option value="ADJUST">⚖️ Đối soát &amp; Chốt số tiền thực tế</option>' +
            '<option value="RETURN">↩ Thu hồi phiếu về Kế toán</option>' +
            (Number(slip.collectedAmount || 0) === 0 ? '<option value="CANCEL">✕ Hủy phiếu bàn giao</option>' : '') +
          '</select></label>' +
          '<label>Số tiền thực tế sau đối soát (VND)<input name="actual_amount" type="number" min="' + Number(slip.collectedAmount || 0) + '" step="1" value="' + Number(slip.actualAmount || 0) + '"></label>' +
          '<label class="mn-span-2">Ảnh chứng từ đối soát (Drive)<input type="file" accept="image/*" class="mn-inline-drive-upload" data-scope="proofs" data-subkey="reconcile-' + esc(slip.slipCode) + '" data-target-input="mn-debt-rec-url" data-target-file-id="mn-debt-rec-fid" data-preview="mn-debt-rec-prev"></label>' +
          '<label class="mn-span-2">Link chứng từ đối soát<input id="mn-debt-rec-url" name="proof_url" type="url" value="' + esc(slip.proofUrl || '') + '"></label>' +
          '<img id="mn-debt-rec-prev" class="mn-proof-thumb mn-span-2" hidden alt="Preview chứng từ đối soát">' +
          '<label class="mn-span-2">Lý do đối soát / thu hồi<textarea name="reason" rows="2" placeholder="Bắt buộc nếu điều chỉnh lệch tiền, thu hồi hoặc hủy phiếu">' + esc(slip.discrepancyReason || '') + '</textarea></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Lưu kết quả đối soát</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'debt-reassign-modal') {
      const ws = state.debtWorkspace || {};
      const batchId = a.dataset.batchId || '';
      const slipId = a.dataset.slipId || '';
      const salesUsers = ws.salesUsers || [];
      openModal(slipId ? '↪ Chuyển Sale phụ trách phiếu công nợ' : '↪ Chuyển Sale phụ trách cả đợt bàn giao',
        '<form class="mn-form-grid" data-form="debt-reassign-sales">' +
          '<input type="hidden" name="handover_batch_id" value="' + esc(batchId) + '">' +
          '<input type="hidden" name="handover_slip_id" value="' + esc(slipId) + '">' +
          '<label class="mn-span-2">Sale mới nhận phụ trách<select name="new_sales_user_id" required>' +
            optHtml(salesUsers, 'userId', u => u.fullName + (u.phone ? ' · ' + u.phone : '')) +
          '</select></label>' +
          '<label class="mn-span-2"><input type="checkbox" name="require_reaccept" value="1" checked> Yêu cầu Sale mới xác nhận nhận lại phiếu</label>' +
          '<label class="mn-span-2">Lý do chuyển giao (bắt buộc)<input name="reason" required placeholder="VD: Phân tuyến lại khu vực / Sale cũ nghỉ phép"></label>' +
          '<button class="mn-btn mn-primary mn-span-2" type="submit">Xác nhận chuyển giao</button>' +
        '</form>'
      );
      return;
    }
    if (act === 'debt-cancel-batch') {
      const reason = window.prompt('Nhập lý do hủy đợt bàn giao (bắt buộc):');
      if (!reason || !reason.trim()) return;
      await task(a, async () => {
        const res = await mnBackend2StaffRequest('mnDebtHandoverManageBatch', {
          input: { action: 'CANCEL_BATCH', handover_batch_id: a.dataset.id, reason: reason.trim() }
        });
        note('Đã hủy đợt bàn giao phiếu công nợ.');
        await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
      });
      return;
    }
    if (act === 'debt-slip-history-modal') {
      const ws = state.debtWorkspace || {};
      const slipId = a.dataset.id;
      const slip = (ws.slips || []).find(s => String(s.handoverSlipId) === String(slipId));
      if (!slip) return;
      const renderTimelineHtml = evs => evs.length
        ? '<div class="mn-debt-timeline">' + evs.map(ev =>
            '<article class="mn-debt-event">' +
              '<div class="mn-debt-event-head"><strong>' + esc(debtEventLabel(ev.eventType)) + (ev.contactChannel ? ' · ' + esc(ev.contactChannel) : '') + '</strong><small class="mn-muted">' + esc(shortDate(ev.eventAt)) + ' · ' + esc(ev.eventByName) + '</small></div>' +
              (ev.amount != null ? '<div style="font-size:12.5px;">Số tiền: <strong>' + money(ev.amount) + '</strong></div>' : '') +
              (ev.promisedDate ? '<div style="font-size:12.5px;color:#0f766e;">Ngày hẹn trả: <strong>' + esc(ev.promisedDate) + '</strong></div>' : '') +
              (ev.nextFollowUpAt ? '<div style="font-size:12.5px;">Nhắc tiếp: <strong>' + esc(ev.nextFollowUpAt) + '</strong></div>' : '') +
              (ev.note ? '<div style="font-size:13px;margin-top:3px;">' + esc(ev.note) + '</div>' : '') +
              (ev.proofUrl ? '<div class="mn-mt-sm"><a class="mn-link" href="' + esc(ev.proofUrl) + '" target="_blank" rel="noopener noreferrer">🖼 Xem chứng từ đính kèm</a></div>' : '') +
            '</article>'
          ).join('') + '</div>'
        : '<p class="mn-empty">Chưa có sự kiện nào cho phiếu này.</p>';

      const headerHtml =
        '<div class="mn-address mn-mb">' +
          '<strong>' + esc(slip.customerName) + '</strong>' + (slip.customerPhone ? ' · ' + esc(slip.customerPhone) : '') + '<br>' +
          '<small>Đợt: ' + esc(slip.batchCode) + ' · Sale: ' + esc(slip.assignedSalesName) + ' · Hạn thu: ' + esc(slip.dueDate || '—') + '</small><br>' +
          '<small>Bàn giao: ' + money(slip.assignedAmount) + ' · Thực tế: ' + money(slip.actualAmount) + ' · Đã thu: ' + money(slip.collectedAmount) + ' · <strong>Còn: ' + money(slip.remainingAmount) + '</strong></small>' +
        '</div>';

      const cachedEvs = state.debtSlipEventsCache && state.debtSlipEventsCache[slipId];
      if (cachedEvs) {
        openModal('📜 Lịch sử theo dõi & đối soát · #' + slip.slipCode, headerHtml + renderTimelineHtml(cachedEvs));
        return;
      }
      openModal('📜 Lịch sử theo dõi & đối soát · #' + slip.slipCode, headerHtml + '<div id="mn-debt-history-body"><p class="mn-muted">Đang tải lịch sử phiếu…</p></div>');
      try {
        const histRes = await mnBackend2StaffRequest('mnDebtHandoverGetWorkspace', {
          filters: { slipId, slipsOnly: true, includeEvents: true, limit: 1 }
        });
        const evs = (histRes && Array.isArray(histRes.events)) ? histRes.events : [];
        if (!state.debtSlipEventsCache) state.debtSlipEventsCache = {};
        state.debtSlipEventsCache[slipId] = evs;
        const box = $('#mn-debt-history-body');
        if (box) box.innerHTML = renderTimelineHtml(evs);
      } catch (err) {
        const box = $('#mn-debt-history-body');
        if (box) box.innerHTML = '<p class="mn-error">Không tải được lịch sử: ' + esc((err && err.message) || 'Thử lại') + '</p>';
      }
      return;
    }
  }

  async function onSubmit(e) {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    if (f.dataset.submitting === '1') return;
    f.dataset.submitting = '1';
    const b = $('button[type="submit"], button:not([type])', f);
    const d = Object.fromEntries(new FormData(f).entries());
    ['phone', 'recipient_phone', 'customer_phone'].forEach(k => {
      if (typeof d[k] === 'string' && d[k]) d[k] = d[k].trim().replace(/[\s().-]+/g, '');
    });
    ['sku', 'code', 'order_code', 'slip_code'].forEach(k => {
      if (typeof d[k] === 'string' && d[k]) d[k] = d[k].trim();
    });

    try {
      const ft = f.dataset.form;
      const isAuthForm = ['customer-login', 'staff-login', 'register'].includes(ft);
      await task(b, async () => {
        if (ft === 'customer-login') {
          const res = await loginCustomer(d.phone, d.password);
          resetAllPortalCaches();
          state.customer = { success: true, authenticated: true, user: res.user };
          render();
          note('Đăng nhập thành công.');
        } else if (ft === 'register') {
          const idemKey = f.dataset.idemKey || (f.dataset.idemKey = genKey('REG'));
          const res = await registerCustomer({ ...d, idempotency_key: idemKey });
          delete f.dataset.idemKey;
          resetAllPortalCaches();
          state.customer = { success: true, authenticated: true, user: res.user };
          render();
          note('Đăng ký thành công.');
        } else if (ft === 'staff-login') {
          const res = await loginStaff(d.phone, d.password);
          resetAllPortalCaches();
          state.staff = { success: true, authenticated: true, user: res.user };
          state.view = 'staff';
          state.activeStaffTab = defaultStaffTab();
          render();
          note('Đăng nhập nhân viên thành công.');
        } else if (ft === 'customer-profile') {
          const res = await mnBackend2Request('mnAuthUpdateProfile', { input: { full_name: d.full_name, email: d.email } });
          if (res.user && state.customer) state.customer.user = res.user;
          await loadCustomer('profile', { keepCache: true, silentUpdate: true, silentRevalidate: true });
          note('Đã cập nhật hồ sơ cá nhân.');
        } else if (ft === 'cust-save-unit-pref') {
          const mode = d.mode === 'MANUAL' ? 'MANUAL' : 'AUTO';
          const res = await mnBackend2Request('mnCatalogSaveCustomerUnitPref', { input: { mode, preferred_unit_code: d.preferred_unit_code || '' } });
          state.custUnitPref = res;
          state.cardUnitChoice = {};
          invalidateCustomerCaches(['custCatalogCache']);
          const box = $('#mn-cust-profile-unit-box');
          if (box) box.innerHTML = custUnitPrefCardHtml(res);
          note('Đã lưu ĐVT ưa thích: ' + (res.effectiveUnitLabel || res.effectiveUnitCode) + '.');
        } else if (ft === 'address') {
          const returnCheckout = f.dataset.checkoutAfter === '1';
          const truckChk = f.querySelector('[name="truck_access"]');
          await addCustomerAddress({ ...d, truck_access: !!(truckChk && truckChk.checked), idempotency_key: genKey('ADDR') });
          f.reset();
          await softRefreshCustomer(returnCheckout ? 'checkout' : 'addresses', ['custAddressesCache']);
          note('Đã lưu địa chỉ.');
        } else if (ft === 'customer-edit-address') {
          const truckChk = f.querySelector('[name="truck_access"]');
          await mnBackend2Request('mnCrmUpdateCustomerAddress', {
            addressId: d.address_id,
            changes: {
              recipient_name: d.recipient_name, recipient_phone: d.recipient_phone,
              province: d.province, district: d.district || '', ward: d.ward || '', address_line: d.address_line,
              latitude: d.latitude === '' ? '' : Number(d.latitude),
              longitude: d.longitude === '' ? '' : Number(d.longitude),
              access_instructions: d.access_instructions || '', truck_access: !!(truckChk && truckChk.checked),
              parking_notes: d.parking_notes || '', delivery_time_note: d.delivery_time_note || '',
              fragile_handling_note: d.fragile_handling_note || ''
            },
            reason: d.reason
          });
          closeModal();
          note('Đã cập nhật địa chỉ.');
          await softRefreshCustomer('addresses', ['custAddressesCache']);
        } else if (ft === 'checkout-quote') {
          await mnCheckoutQuote(d, $('#mn-customer-panel'));
        } else if (ft === 'guest-checkout') {
          await mnGuestQuote(f);
        } else if (ft === 'customer-vat-request') {
          const res = await mnBackend2Request('mnFinanceCreateVatRequest', { input: d });
          invalidateCustomerCaches(['custOrdersCache']);
          note('Đã gửi yêu cầu VAT (' + (res.id || res.vatRequestId || '') + ').');
          await mnLoadCustomerOrderDetail(d.sales_order_id);
        } else if (ft === 'staff-vat-request') {
          const res = await mnBackend2StaffRequest('mnFinanceCreateVatRequest', { input: d });
          invalidateStaffCaches(['finWorkspace', 'staffOrdersCache', 'overviewOrdersCache']);
          note('Đã tạo yêu cầu VAT (' + (res.id || res.vatRequestId || '') + ').');
          await mnLoadStaffOrderDetail(d.sales_order_id);
        } else if (ft === 'crm-create-customer') {
          const res = await mnBackend2StaffRequest('mnCrmCreateCustomer', {
            input: {
              customer_name: d.customer_name, customer_type: d.customer_type,
              tax_code: d.tax_code || '', company_name: d.company_name || '', notes: d.notes || '',
              salesUserId: d.salesUserId || '',
              contact: { phone: d.contact_phone, email: d.email || '', contact_name: d.customer_name },
              address: { recipient_name: d.customer_name, recipient_phone: d.contact_phone, province: d.province, district: d.district || '', ward: d.ward || '', address_line: d.address_line }
            }
          });
          const fresh = await ensureCrmCustomers(true);
          closeModal();
          note('Đã tạo khách hàng ' + res.customerCode + '.');
          if (state.activeStaffTab === 'create-order') {
            const newCust = fresh.find(c => c.customerId === res.customerId) || { customerId: res.customerId, customerName: d.customer_name, phone: d.contact_phone, customerType: d.customer_type, customerCode: res.customerCode };
            await posBindCustomer(activePosTab(), newCust);
            renderPosCustArea();
          } else if (state.activeStaffTab === 'users') {
            await loadStaff('users', { keepCache: true, silentRevalidate: true });
          }
        } else if (ft === 'crm-edit-customer') {
          await mnBackend2StaffRequest('mnCrmUpdateCustomer', {
            customerId: d.customerId,
            changes: { customer_name: d.customer_name, customer_type: d.customer_type, phone: d.contact_phone, email: d.email, tax_code: d.tax_code, company_name: d.company_name, notes: d.notes },
            reason: d.reason
          });
          let newPrefRes = null;
          if (d.unit_pref_mode) {
            newPrefRes = await mnBackend2StaffRequest('mnCatalogSaveCustomerUnitPref', {
              input: {
                customer_id: d.customerId,
                mode: d.unit_pref_mode,
                preferred_unit_code: d.unit_pref_mode === 'MANUAL' ? (d.unit_pref_code || '') : ''
              }
            }).catch(() => null);
          }
          const fresh = await ensureCrmCustomers(true);
          closeModal();
          note('Đã cập nhật khách hàng.');
          if (state.activeStaffTab === 'create-order') {
            const tab = activePosTab();
            const updated = fresh.find(c => c.customerId === d.customerId);
            if (updated && tab.customer && tab.customer.customerId === d.customerId) {
              tab.customer = updated;
              if (newPrefRes) tab.unitPref = newPrefRes;
              savePosTabs();
              renderPosCustArea();
            }
          } else {
            await loadStaff(state.activeStaffTab, { keepCache: true, silentRevalidate: true });
          }
        } else if (ft === 'crm-assign-sales') {
          await mnBackend2StaffRequest('mnCrmAssignSalesOwner', { customerId: d.customerId.trim(), salesUserId: d.salesUserId.trim(), reason: d.reason.trim() });
          closeModal();
          note('Đã gán Sales phụ trách khách hàng.');
          await softRefreshStaff('users', ['crmCustomersCache']);
        } else if (ft === 'staff-add-customer-address') {
          const truckChk = f.querySelector('[name="truck_access"]');
          await mnBackend2StaffRequest('mnCrmAddCustomerAddress', { input: { ...d, truck_access: !!(truckChk && truckChk.checked), idempotency_key: genKey('ADDR') } });
          closeModal();
          note('Đã lưu địa chỉ mới.');
          if (state.activeStaffTab === 'create-order') {
            await posBindCustomer(activePosTab(), activePosTab().customer);
            renderPosCustArea();
          }
        } else if (ft === 'staff-edit-customer-address') {
          const truckChk = f.querySelector('[name="truck_access"]');
          await mnBackend2StaffRequest('mnCrmUpdateCustomerAddress', {
            addressId: d.address_id,
            changes: {
              recipient_name: d.recipient_name, recipient_phone: d.recipient_phone,
              province: d.province, district: d.district, ward: d.ward, address_line: d.address_line,
              latitude: d.latitude === '' ? '' : Number(d.latitude),
              longitude: d.longitude === '' ? '' : Number(d.longitude),
              access_instructions: d.access_instructions || '', truck_access: !!(truckChk && truckChk.checked),
              parking_notes: d.parking_notes || '', delivery_time_note: d.delivery_time_note || '',
              fragile_handling_note: d.fragile_handling_note || ''
            },
            reason: d.reason
          });
          closeModal();
          note('Đã cập nhật địa chỉ.');
          if (state.activeStaffTab === 'create-order') {
            await posBindCustomer(activePosTab(), activePosTab().customer);
            renderPosCustArea();
          }
        } else if (ft === 'order-allocate-stock') {
          await mnBackend2StaffRequest('mnInventoryAllocateOrder', { orderId: d.orderId, warehouseId: d.warehouseId, idempotencyKey: genKey('ALLOC') });
          invalidateStaffCaches(['invWorkspace']);
          note('Đã phân bổ tồn kho FIFO.');
          await mnLoadStaffOrderDetail(d.orderId);
        } else if (ft === 'inventory-check-balance') {
          const target = $('#mn-inv-balance-result');
          if (d.warehouseId) {
            const r = await mnBackend2StaffRequest('mnInventoryGetStockBalance', { warehouseId: d.warehouseId, productId: d.productId });
            target.innerHTML = '<div class="mn-address"><strong>Tồn thực:</strong> ' + Number(r.onHand) + ' · <strong>Giữ chỗ:</strong> ' + Number(r.reserved) + ' · <strong>Khả dụng:</strong> ' + Number(r.available) + '</div>';
          } else {
            const r = await mnBackend2StaffRequest('mnInventoryGetProductAvailability', { productId: d.productId });
            target.innerHTML = (r.warehouses || []).map(w => '<div class="mn-address"><strong>' + esc(w.warehouseCode + ' · ' + w.warehouseName) + ':</strong> Tồn ' + Number(w.onHand) + ' · Giữ chỗ ' + Number(w.reserved) + ' · Khả dụng ' + Number(w.available) + '</div>').join('') || '<p class="mn-muted">Chưa có tồn kho.</p>';
          }
        } else if (ft === 'inventory-create-receipt') {
          let receiptItems = [];
          const bulkRaw = String(d.raw_lines || '').trim();
          if (bulkRaw) {
            const skuMap = {};
            state.products.forEach(x => { skuMap[String(x.sku || '').trim().toUpperCase()] = x; });
            parseBulkReceiptLines(bulkRaw).forEach(row => {
              const prod = skuMap[row.sku];
              if (!prod) throw new Error('Không tìm thấy SKU trong hệ thống: ' + row.sku);
              receiptItems.push({
                product_id: prod.productId, unit_id: prod.unitId,
                quantity_expected: row.quantity_expected, quantity_received: row.quantity_received,
                quantity_damaged: row.quantity_damaged, quantity_rejected: row.quantity_rejected,
                notes: row.notes || d.notes || ''
              });
            });
            if (!receiptItems.length) throw new Error('Không đọc được dòng SKU nhập kho hợp lệ.');
          } else {
            const prod = state.products.find(x => x.productId === d.product_id);
            if (!prod) throw new Error('Không tìm thấy sản phẩm.');
            receiptItems = [{ product_id: prod.productId, unit_id: d.unit_id || prod.unitId, quantity_expected: Number(d.quantity_expected), quantity_received: Number(d.quantity_received), quantity_damaged: Number(d.quantity_damaged || 0), quantity_rejected: Number(d.quantity_rejected || 0), notes: d.notes || '' }];
          }
          const res = await mnBackend2StaffRequest('mnInventoryCreateStockReceipt', {
            input: { idempotency_key: genKey('RCV'), warehouse_id: d.warehouse_id, source_type: d.source_type, notes: d.notes || '', items: receiptItems }
          });
          state.lastReceiptId = res.receiptId;
          const confirmChk = f.querySelector('[name="confirm_now"]');
          if (confirmChk && confirmChk.checked) {
            const cRes = await mnBackend2StaffRequest('mnInventoryConfirmStockReceipt', { receiptId: res.receiptId, reason: d.notes || 'Nhập & xác nhận tồn kho nhanh' });
            note('Đã tạo & xác nhận phiếu nhập ' + res.receiptCode + ' (' + receiptItems.length + ' dòng · +' + cRes.acceptedQuantity + ').');
          } else {
            note('Đã tạo phiếu nhập ' + res.receiptCode + ' (' + receiptItems.length + ' dòng).');
          }
          invalidateStaffCaches(['invWorkspace']);
          await loadStaff('inventory', { forceRefresh: true });
        } else if (ft === 'inventory-confirm-receipt') {
          const res = await mnBackend2StaffRequest('mnInventoryConfirmStockReceipt', { receiptId: d.receiptId.trim(), reason: d.reason || 'Xác nhận nhập kho' });
          invalidateStaffCaches(['invWorkspace']);
          note('Đã xác nhận nhập kho ' + res.acceptedQuantity + ' đơn vị.');
          await loadStaff('inventory', { forceRefresh: true });
        } else if (ft === 'inventory-request-adjustment') {
          const prod = state.products.find(x => x.productId === d.product_id);
          if (!prod) throw new Error('Không tìm thấy sản phẩm.');
          await mnBackend2StaffRequest('mnInventoryRequestStockAdjustment', { input: { idempotency_key: genKey('ADJ'), warehouse_id: d.warehouse_id, product_id: prod.productId, unit_id: prod.unitId, quantity_change: Number(d.quantity_change), reason: d.reason } });
          invalidateStaffCaches(['invWorkspace']);
          note('Đã gửi yêu cầu điều chỉnh tồn.');
          await loadStaff('inventory', { forceRefresh: true });
        } else if (ft === 'shipment-plan') {
          const checked = Array.from(f.querySelectorAll('.mn-plan-chk:checked'));
          if (!checked.length) throw new Error('Vui lòng chọn ít nhất 1 dòng đơn hàng để xếp xe.');
          const planItems = checked.map(chk => {
            const tr = chk.closest('tr');
            const qty = Number((tr && tr.querySelector('.mn-plan-qty') && tr.querySelector('.mn-plan-qty').value) || 0);
            if (!(qty > 0)) throw new Error('Số lượng xếp xe phải lớn hơn 0.');
            return { order_item_id: chk.value, quantity_loaded: qty };
          });
          const result = await mnBackend2StaffRequest('mnDeliveryPlanShipment', { input: { warehouse_id: d.warehouse_id, vehicle_id: d.vehicle_id, driver_user_id: d.driver_user_id, planned_departure_at: d.planned_departure_at || '', planned_return_at: d.planned_return_at || '', idempotency_key: genKey('PLAN'), items: planItems } });
          invalidateStaffCaches(['delResources', 'driverShipmentsCache', 'staffOrdersCache', 'overviewOrdersCache']);
          note('Đã lập chuyến ' + result.shipmentCode + ' (' + planItems.length + ' dòng).');
          await mnLoadShipmentTracking(result.shipmentId);
        } else if (ft === 'shipment-reassign') {
          await mnBackend2StaffRequest('mnDeliveryAssignDriver', { shipmentId: d.shipmentId, driverUserId: d.driverUserId, vehicleId: d.vehicleId, reason: d.reason });
          invalidateStaffCaches(['delResources', 'driverShipmentsCache']);
          closeModal();
          note('Đã cập nhật tài xế và phương tiện.');
          await loadStaff('shipments', { forceRefresh: true });
        } else if (ft === 'delivery-outcome') {
          await mnBackend2StaffRequest('mnDeliveryUpdateItem', { shipmentItemId: d.shipment_item_id, input: { quantity_delivered: Number(d.quantity_delivered), quantity_failed: Number(d.quantity_failed), quantity_returned: Number(d.quantity_returned), notes: d.notes || '' } });
          invalidateStaffCaches(['delResources', 'driverShipmentsCache', 'staffOrdersCache', 'overviewOrdersCache', 'invWorkspace']);
          note('Đã cập nhật kết quả giao.');
          if (state.currentShipmentId) await mnLoadShipmentTracking(state.currentShipmentId);
        } else if (ft === 'delivery-add-proof') {
          let fileId = String(d.file_id || '').trim();
          const proofFileEl = f.querySelector('[name="proof_file"]');
          if (proofFileEl && proofFileEl.files && proofFileEl.files[0]) {
            const up = await uploadDriveMediaAsset(proofFileEl.files[0], { scope: 'proofs', subKey: d.shipment_item_id });
            fileId = (up && up.file && up.file.file_id) || fileId;
          }
          await mnBackend2StaffRequest('mnDeliveryAddProof', { input: { idempotency_key: genKey('PRF'), shipment_item_id: d.shipment_item_id, proof_type: d.proof_type, file_id: fileId, customer_confirmed_by: d.customer_confirmed_by || '', latitude: d.latitude === '' ? '' : Number(d.latitude), longitude: d.longitude === '' ? '' : Number(d.longitude), note: d.note || '' } });
          invalidateStaffCaches(['delResources', 'driverShipmentsCache']);
          note('Đã ghi nhận bằng chứng.');
          if (state.currentShipmentId) await mnLoadShipmentTracking(state.currentShipmentId);
        } else if (ft === 'finance-customer-ledger-pick') {
          await mnLoadCustomerLedger(d.customerId);
        } else if (ft === 'finance-create-receipt') {
          const res = await mnBackend2StaffRequest('mnFinanceCreateReceipt', { input: { idempotency_key: genKey('RCT'), customer_id: d.customer_id.trim(), amount: Number(d.amount), payment_method: d.payment_method, transaction_reference: d.transaction_reference || '', notes: d.notes || '' } });
          state.lastFinanceReceiptId = res.id || res.receiptId || '';
          closeModal();
          note('Đã tạo phiếu thu.');
          await softRefreshStaff('finance', ['finWorkspace']);
        } else if (ft === 'finance-allocate-receipt') {
          const res = await mnBackend2StaffRequest('mnFinanceAllocateReceipt', { input: { idempotency_key: genKey('RCA'), receipt_id: d.receipt_id.trim(), sales_order_id: d.sales_order_id.trim(), allocated_amount: Number(d.allocated_amount) } });
          closeModal();
          note('Đã phân bổ ' + money(res.amount) + ' · Trạng thái đơn: ' + res.paymentStatus + '.');
          await softRefreshStaff('finance', ['finWorkspace', 'debtWorkspace', 'staffOrdersCache', 'overviewOrdersCache']);
        } else if (ft === 'finance-supplier-post') {
          await mnBackend2StaffRequest('mnFinancePostSupplierLedgerEntry', { input: { idempotency_key: genKey('SUP'), counterparty_code: d.counterparty_code.trim(), entry_type: d.entry_type, amount: Number(d.amount), reference_code: d.reference_code || '', reason: d.reason.trim() } });
          note('Đã ghi bút toán NCC.');
          await softRefreshStaff('finance', ['finWorkspace']);
        } else if (ft === 'finance-record-einvoice') {
          await mnBackend2StaffRequest('mnFinanceRecordEInvoice', { input: { vat_request_id: d.vat_request_id.trim(), provider_code: d.provider_code.trim(), invoice_number: d.invoice_number.trim(), invoice_series: d.invoice_series.trim(), invoice_status: d.invoice_status, invoice_url: d.invoice_url || '', issued_at: new Date().toISOString() } });
          closeModal();
          note('Đã cập nhật hóa đơn điện tử.');
          await softRefreshStaff('finance', ['finWorkspace']);
        } else if (ft === 'finance-loyalty-lookup') {
          const res = await mnBackend2StaffRequest('mnFinanceGetLoyaltyBalance', { customerId: d.customer_id.trim() });
          const tgt = $('#mn-finance-loyalty-result');
          if (tgt) {
            const txs = res.transactions || [], rds = res.redemptions || [];
            tgt.innerHTML =
              '<div class="mn-address"><strong>Số dư điểm hiện tại:</strong> <h3 class="mn-kpi-num">' + Number(res.balance || 0).toLocaleString('vi-VN') + ' điểm</h3>' +
              '<small>Giao dịch điểm: ' + txs.length + ' · Lượt đổi quà: ' + rds.length + '</small></div>' +
              (txs.length
                ? '<div class="mn-table-wrap mn-mt-sm"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Điểm</th><th>Sau GD</th><th>Lý do</th></tr></thead><tbody>' +
                  txs.slice(0, 15).map(tx => '<tr><td>' + esc(shortDate(tx.transactionAt)) + '</td><td>' + statusBadge(tx.transactionType) + '</td><td><strong>' + (tx.pointsChange > 0 ? '+' : '') + Number(tx.pointsChange) + '</strong></td><td>' + Number(tx.pointsAfter) + '</td><td>' + esc(tx.reason || '') + '</td></tr>').join('') +
                  '</tbody></table></div>'
                : '');
          }
        } else if (ft === 'finance-adjust-loyalty') {
          await mnBackend2StaffRequest('mnFinanceAdjustLoyalty', { input: { idempotency_key: genKey('LOY'), customer_id: d.customer_id.trim(), points_change: Number(d.points_change), reason: d.reason.trim() } });
          invalidateCustomerCaches(['custPointsCache']);
          f.reset();
          note('Đã điều chỉnh điểm loyalty.');
        } else if (ft === 'catalog-create-category') {
          const imgNorm = fastImageUrl(d.image_url || '', 1200) || String(d.image_url || '').trim();
          await mnBackend2StaffRequest('mnCatalogCreateCategory', {
            input: {
              category_code: d.category_code, category_name: d.category_name,
              parent_category_id: d.parent_category_id || '', description: d.description || '',
              sort_order: d.sort_order === '' ? 0 : Math.floor(Number(d.sort_order) || 0),
              image_url: imgNorm
            }
          });
          closeModal();
          note('Đã tạo danh mục.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'mediaWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-edit-category') {
          const imgNorm = fastImageUrl(d.image_url || '', 1200) || String(d.image_url || '').trim();
          await mnBackend2StaffRequest('mnCatalogUpdateCategory', {
            categoryId: d.categoryId,
            changes: {
              category_name: d.category_name, parent_category_id: d.parent_category_id || '',
              description: d.description || '',
              sort_order: d.sort_order === '' ? 0 : Math.floor(Number(d.sort_order) || 0),
              image_url: imgNorm
            },
            reason: d.reason
          });
          closeModal();
          note('Đã cập nhật danh mục & đồng bộ ngay sang Customer.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'mediaWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-bulk-category-apply') {
          const rows = parseBulkCategories(d.raw);
          if (!rows.length) throw new Error('Không đọc được dòng danh mục hợp lệ.');
          const res = await mnBackend2StaffRequest('mnCatalogBulkUpsert', {
            input: {
              entity_type: 'CATEGORIES',
              reason: 'Nhập / cập nhật danh mục hàng loạt',
              rows: rows.map(r => ({
                category_code: r.code,
                category_name: r.name,
                parent_code: r.parentCode,
                description: r.description,
                image_url: r.imageUrl,
                sort_order: r.sortOrder,
                ...(r.status ? { status: r.status } : {})
              }))
            }
          });
          const catAllSkipped = !(res.created || 0) && !(res.updated || 0) && (res.skippedCount || 0) > 0;
          if (catAllSkipped) showBulkSkippedInPreview('#mn-cat-bulk-cat-preview', res);
          else closeModal();
          note('Hoàn tất nhập danh mục (1 giao dịch): Tạo mới ' + (res.created || 0) + ' · Cập nhật ' + (res.updated || 0) + summarizeBulkSkipped(res) + '.', catAllSkipped);
          if (!catAllSkipped) await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'mediaWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-create-unit') {
          await mnBackend2StaffRequest('mnCatalogCreateUnit', { input: d });
          closeModal();
          note('Đã tạo đơn vị.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-edit-unit') {
          await mnBackend2StaffRequest('mnCatalogUpdateUnit', { unitId: d.unitId, changes: { unit_name: d.unit_name, description: d.description }, reason: d.reason });
          closeModal();
          note('Đã cập nhật đơn vị.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-bulk-unit-apply') {
          const rows = parseBulkUnits(d.raw);
          if (!rows.length) throw new Error('Không đọc được dòng đơn vị tính hợp lệ.');
          const res = await mnBackend2StaffRequest('mnCatalogBulkUpsert', {
            input: {
              entity_type: 'UNITS',
              reason: 'Nhập / cập nhật đơn vị tính hàng loạt',
              rows: rows
            }
          });
          const unitAllSkipped = !(res.created || 0) && !(res.updated || 0) && (res.skippedCount || 0) > 0;
          if (unitAllSkipped) showBulkSkippedInPreview('#mn-cat-bulk-unit-preview', res);
          else closeModal();
          note('Hoàn tất nhập ĐVT (1 giao dịch): Tạo mới ' + (res.created || 0) + ' · Cập nhật ' + (res.updated || 0) + summarizeBulkSkipped(res) + '.', unitAllSkipped);
          if (!unitAllSkipped) await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-setup-packaging') {
          const prices = {};
          ['CAI', 'HOP', 'LO', 'THUNG'].forEach(k => {
            const v = d['price_' + k];
            if (v !== '' && v != null && Number(v) > 0) prices[k] = Math.round(Number(v));
          });
          await mnBackend2StaffRequest('mnCatalogSetupProductPackaging', {
            input: {
              product_id: d.product_id,
              pieces_per_box: d.pieces_per_box ? Number(d.pieces_per_box) : '',
              boxes_per_carton: d.boxes_per_carton ? Number(d.boxes_per_carton) : '',
              pieces_per_carton: d.pieces_per_carton ? Number(d.pieces_per_carton) : '',
              pieces_per_dozen: d.pieces_per_dozen ? Number(d.pieces_per_dozen) : 12,
              price_list_id: d.price_list_id || '',
              prices: prices
            }
          });
          closeModal();
          note('Đã lưu quy cách đóng gói & bảng giá đa ĐVT.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-create-product' || ft === 'catalog-edit-product') {
          const isEdit = ft === 'catalog-edit-product';
          const numOrBlank = v => (v === '' || v == null ? '' : Number(v));
          let specsObj = {};
          let specsJson = String(d.specifications_json || '').trim();
          if (specsJson) {
            try { specsObj = JSON.parse(specsJson) || {}; } catch (_) { throw new Error('Thông số mở rộng (JSON) không đúng cú pháp.'); }
          }
          const ppb = d.pieces_per_box ? Number(d.pieces_per_box) : null;
          const bpc = d.boxes_per_carton ? Number(d.boxes_per_carton) : null;
          let ppc = d.carton_quantity !== '' && d.carton_quantity != null ? Number(d.carton_quantity) : (ppb && bpc ? ppb * bpc : '');
          const ppd = d.pieces_per_dozen ? Number(d.pieces_per_dozen) : 12;
          if (ppb || bpc || ppc) {
            const formula = (ppb && bpc && ppc) ? (ppb + ' × ' + bpc + ' = ' + ppc) : (ppc ? (ppc + ' cái / thùng') : '');
            specsObj.packaging = {
              pieces_per_box: ppb || '',
              boxes_per_carton: bpc || '',
              pieces_per_carton: ppc || '',
              pieces_per_dozen: ppd,
              formula: formula
            };
            if (formula) specsObj.quy_cach = formula;
            specsJson = JSON.stringify(specsObj);
          }
          let galRaw = String(d.gallery_json || '').trim();
          let galJson = '';
          if (galRaw) {
            if (galRaw.startsWith('[') || galRaw.startsWith('{')) {
              let parsedG;
              try { parsedG = JSON.parse(galRaw); } catch (_) { throw new Error('Thư viện ảnh (JSON) không đúng cú pháp.'); }
              galJson = Array.isArray(parsedG)
                ? JSON.stringify(parsedG.map(u => typeof u === 'string' ? (fastImageUrl(u, 1200) || u) : u))
                : galRaw;
            } else {
              galJson = JSON.stringify(galRaw.split(/\r?\n/).map(s => fastImageUrl(s.trim(), 1200) || s.trim()).filter(Boolean));
            }
          }
          const featuredChk = f.querySelector('[name="is_featured"]');
          const mainNorm = fastImageUrl(d.main_image_url || '', 1200) || String(d.main_image_url || '').trim();
          const payload = {
            barcode: d.barcode || '', product_name: d.product_name, category_id: d.category_id, unit_id: d.unit_id,
            brand: d.brand || '', material: d.material || '',
            volume_ml: numOrBlank(d.volume_ml), length_mm: numOrBlank(d.length_mm),
            width_mm: numOrBlank(d.width_mm), height_mm: numOrBlank(d.height_mm),
            weight_gram: numOrBlank(d.weight_gram), carton_quantity: ppc === '' ? numOrBlank(d.carton_quantity) : Number(ppc),
            carton_weight_kg: numOrBlank(d.carton_weight_kg), description: d.description || '',
            specifications_json: specsJson, main_image_url: mainNorm,
            gallery_json: galJson, is_featured: !!(featuredChk && featuredChk.checked)
          };
          if (isEdit) {
            await mnBackend2StaffRequest('mnCatalogUpdateProduct', { productId: d.productId, changes: payload, reason: d.reason });
            note('Đã cập nhật sản phẩm.');
          } else {
            await mnBackend2StaffRequest('mnCatalogCreateProduct', { input: { sku: d.sku, ...payload } });
            note('Đã tạo sản phẩm.');
          }
          closeModal();
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-create-pricelist') {
          await mnBackend2StaffRequest('mnCatalogCreatePriceList', { input: { ...d, valid_to: d.valid_to || '', priority: Number(d.priority || 0) } });
          note('Đã tạo bảng giá.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace']);
        } else if (ft === 'catalog-create-pricelist-item') {
          await mnBackend2StaffRequest('mnCatalogCreatePriceListItem', {
            input: {
              price_list_id: d.price_list_id, product_id: d.product_id, unit_id: d.unit_id,
              unit_price: Number(d.unit_price),
              min_quantity: d.min_quantity === '' ? '' : Number(d.min_quantity),
              max_quantity: d.max_quantity === '' ? '' : Number(d.max_quantity),
              valid_from: d.valid_from || '', valid_to: d.valid_to || ''
            }
          });
          note('Đã lưu đơn giá mới.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-edit-pricelist-item') {
          await mnBackend2StaffRequest('mnCatalogUpdatePriceListItem', {
            priceItemId: d.priceItemId,
            changes: {
              unit_price: Number(d.unit_price),
              min_quantity: d.min_quantity === '' ? '' : Number(d.min_quantity),
              max_quantity: d.max_quantity === '' ? '' : Number(d.max_quantity),
              valid_from: d.valid_from || '', valid_to: d.valid_to || ''
            },
            reason: d.reason
          });
          closeModal();
          note('Đã cập nhật đơn giá.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-create-tax-rule') {
          if (!d.customer_type && !d.product_id) throw new Error('Phải chọn ít nhất Nhóm khách hoặc Sản phẩm áp dụng VAT.');
          const inclChk = f.querySelector('[name="tax_included"]');
          await mnBackend2StaffRequest('mnCatalogCreateTaxRule', {
            input: {
              rule_name: d.rule_name, customer_type: d.customer_type || '', product_id: d.product_id || '',
              tax_rate: Number(d.tax_rate), tax_included: !!(inclChk && inclChk.checked),
              priority: Number(d.priority || 0), valid_from: d.valid_from, valid_to: d.valid_to || ''
            }
          });
          note('Đã tạo quy tắc VAT.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-set-zone-map') {
          const existing = ((state.catalogWorkspace && state.catalogWorkspace.zoneMap) || []).map(r => ({
            province: String(r.province || '').trim(),
            district: String(r.district || '').trim(),
            ward: String(r.ward || '').trim(),
            zone_code: String(r.zone_code || '').trim().toUpperCase()
          }));
          const np = String(d.province || '').trim().toLocaleLowerCase('vi');
          const nd = String(d.district || '').trim().toLocaleLowerCase('vi');
          const nw = String(d.ward || '').trim().toLocaleLowerCase('vi');
          const nextRule = { province: d.province.trim(), district: (d.district || '').trim(), ward: (d.ward || '').trim(), zone_code: d.zone_code.trim().toUpperCase() };
          const idx = existing.findIndex(r =>
            r.province.toLocaleLowerCase('vi') === np &&
            r.district.toLocaleLowerCase('vi') === nd &&
            r.ward.toLocaleLowerCase('vi') === nw
          );
          if (idx >= 0) existing[idx] = nextRule;
          else existing.push(nextRule);
          await mnBackend2StaffRequest('mnCatalogSetDeliveryZoneMap', { rules: existing });
          note('Đã lưu bản đồ vùng (' + existing.length + ' tuyến).');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace']);
        } else if (ft === 'catalog-create-fee-rule') {
          await mnBackend2StaffRequest('mnCatalogCreateDeliveryFeeRule', {
            input: {
              rule_name: d.rule_name, delivery_type: d.delivery_type, zone_code: d.zone_code || '',
              base_fee: Number(d.base_fee),
              fee_per_km: d.fee_per_km === '' ? '' : Number(d.fee_per_km),
              min_fee: d.min_fee === '' ? '' : Number(d.min_fee),
              free_shipping_threshold: d.free_shipping_threshold === '' ? '' : Number(d.free_shipping_threshold),
              priority: Number(d.priority || 0), valid_from: d.valid_from, valid_to: d.valid_to || ''
            }
          });
          note('Đã tạo quy tắc phí giao.');
          await softRefreshStaff('catalog-admin', ['catalogWorkspace']);
        } else if (ft === 'promo-create-notice') {
          const cs = String(d.source_checksum || '').trim() || '0'.repeat(64);
          await mnBackend2StaffRequest('mnPromotionCreateNotice', {
            input: { ...d, source_checksum: cs, source_format: d.source_format || 'TEXT' }
          });
          note('Đã tạo thông báo nguồn khuyến mãi.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace']);
        } else if (ft === 'pos-paste-excel') {
          const pairs = parseBulkPairs(d.raw, false);
          if (!pairs.length) throw new Error('Không đọc được dòng SKU + Số lượng hợp lệ.');
          let added = 0;
          const missing = [];
          pairs.forEach(row => {
            const prod = state.products.find(p => String(p.sku || '').trim().toUpperCase() === row.code);
            if (prod) { posAddProduct(prod.productId, row.value); added += 1; }
            else missing.push(row.code);
          });
          closeModal();
          note('Đã nạp ' + added + ' mã sản phẩm vào giỏ.' + (missing.length ? ' Bỏ qua mã không tồn tại: ' + missing.slice(0, 5).join(', ') : ''));
        } else if (ft === 'pos-save-template') {
          const tab = activePosTab();
          if (!tab.items.length) throw new Error('Giỏ hàng đang trống.');
          const tpls = loadPosTemplates();
          tpls.unshift({
            name: String(d.name || '').trim(),
            items: tab.items.map(it => ({ productId: it.productId, sku: it.sku, productName: it.productName, unitId: it.unitId, unitName: it.unitName, quantity: Number(it.quantity) }))
          });
          savePosTemplates();
          openPosTemplatesModal();
          note('Đã lưu mẫu đơn mới.');
        } else if (ft === 'catalog-bulk-price-apply') {
          const rows = parseBulkPrices(d.raw);
          if (!rows.length) throw new Error('Không đọc được dòng SKU + Đơn giá hợp lệ.');
          const res = await mnBackend2StaffRequest('mnCatalogBulkUpsert', {
            input: {
              entity_type: 'PRICES',
              price_list_id: d.priceListId,
              reason: d.reason,
              rows: rows
            }
          });
          const prAllSkipped = !(res.created || 0) && !(res.updated || 0) && (res.skippedCount || 0) > 0;
          if (prAllSkipped) showBulkSkippedInPreview('#mn-cat-bulk-preview', res);
          else closeModal();
          note('Hoàn tất (1 giao dịch): Cập nhật ' + (res.updated || 0) + ' · Tạo mới ' + (res.created || 0) + summarizeBulkSkipped(res) + '.', prAllSkipped);
          if (!prAllSkipped) await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'catalog-bulk-product-apply') {
          const rows = parseBulkProducts(d.raw);
          if (!rows.length) throw new Error('Không đọc được dòng sản phẩm hợp lệ.');
          const res = await mnBackend2StaffRequest('mnCatalogBulkUpsert', {
            input: {
              entity_type: 'PRODUCTS',
              default_category_id: d.default_category_id || '',
              default_unit_id: d.default_unit_id || '',
              default_price_list_id: d.default_price_list_id || '',
              reason: 'Nhập sản phẩm hàng loạt từ Excel',
              rows: rows
            }
          });
          const prodAllSkipped = !(res.created || 0) && !(res.updated || 0) && (res.skippedCount || 0) > 0;
          if (prodAllSkipped) showBulkSkippedInPreview('#mn-cat-bulk-prod-preview', res);
          else closeModal();
          note('Hoàn tất (1 giao dịch): Tạo ' + (res.created || 0) + ' SP · Sửa ' + (res.updated || 0) + ' SP · Gắn ' + (res.linkedPrices || 0) + ' giá' + summarizeBulkSkipped(res) + '.', prodAllSkipped);
          if (!prodAllSkipped) await softRefreshStaff('catalog-admin', ['catalogWorkspace', 'mediaWorkspace', 'custCatalogCache']);
        } else if (ft === 'crm-bulk-apply') {
          const rows = parseBulkCustomers(d.raw);
          if (!rows.length) throw new Error('Không đọc được dòng khách hàng hợp lệ.');
          const skipChk = f.querySelector('[name="skipDuplicates"]');
          const res = await mnBackend2StaffRequest('mnCrmBulkCreateCustomers', {
            input: {
              default_customer_type: d.default_customer_type || 'RETAIL',
              skipDuplicates: !!(skipChk && skipChk.checked),
              rows: rows
            }
          });
          const crmAllSkipped = !(res.created || 0) && (res.skippedCount || 0) > 0;
          if (crmAllSkipped) showBulkSkippedInPreview('#mn-crm-bulk-preview', res);
          else closeModal();
          note('Đã tạo ' + (res.created || 0) + ' khách hàng trong 1 giao dịch' + summarizeBulkSkipped(res) + '.', crmAllSkipped);
          if (!crmAllSkipped) await softRefreshStaff('users', ['crmCustomersCache']);
        } else if (ft === 'media-configure-folder') {
          await mnBackend2StaffRequest('mnMediaSaveDriveAsset', {
            input: { mode: 'CONFIGURE_FOLDER', root_folder_id: (d.root_folder_id || '').trim() }
          });
          note('Đã cấu hình & đồng bộ cây thư mục Google Drive Media.');
          await softRefreshStaff('catalog-admin', ['mediaWorkspace']);
        } else if (ft === 'media-batch-link') {
          const matrix = parseSpreadsheetMatrix(d.raw).filter(c => {
            const first = String(c[0] || '').trim();
            return first && !['SOURCE_URL', 'LINK_DRIVE_HOẶC_ID', 'URL'].includes(first.toUpperCase());
          });
          if (!matrix.length) throw new Error('Chưa nhập liên kết hoặc File ID Drive.');
          const ws = state.catalogWorkspace || {};
          const prodsBySku = {}, catsByCode = {};
          (ws.products || []).forEach(x => { prodsBySku[String(x.sku || '').toUpperCase()] = x; });
          (ws.categories || []).forEach(c => { catsByCode[String(c.categoryCode || '').toUpperCase()] = c; });
          let saved = 0, boundCount = 0;
          for (const c of matrix) {
            const src = c[0];
            if (!src) continue;
            const code = String(c[1] || '').trim().toUpperCase();
            const rawRole = String(c[2] || '').trim().toUpperCase();
            const role = ['GALLERY', 'MAIN'].includes(rawRole) ? rawRole : 'MAIN';
            let bindType = '', bindId = '';
            if (prodsBySku[code]) { bindType = 'PRODUCT'; bindId = prodsBySku[code].productId; }
            else if (catsByCode[code]) { bindType = 'CATEGORY'; bindId = catsByCode[code].categoryId; }
            await mnBackend2StaffRequest('mnMediaSaveDriveAsset', {
              input: {
                mode: 'LINK_DRIVE',
                scope: d.scope || 'products',
                source_url: src,
                sub_key: code || 'linked',
                bind_entity_type: bindType,
                bind_entity_id: bindId,
                bind_role: role
              }
            });
            saved++;
            if (bindId) boundCount++;
          }
          f.reset();
          note('Đã đăng ký ' + saved + ' liên kết Drive (gắn ' + boundCount + ' SP/DM).');
          await softRefreshStaff('catalog-admin', ['mediaWorkspace', 'catalogWorkspace', 'custCatalogCache']);
        } else if (ft === 'promo-create-campaign') {
          await mnBackend2StaffRequest('mnPromotionCreateCampaign', { input: { ...d, campaign_priority: Number(d.campaign_priority || 0) } });
          note('Đã tạo chiến dịch khuyến mãi.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace', 'custPromosCache']);
        } else if (ft === 'promo-create-window') {
          const hardChk = f.querySelector('[name="is_hard_deadline"]');
          await mnBackend2StaffRequest('mnPromotionCreateWindow', { input: { ...d, is_hard_deadline: !!(hardChk && hardChk.checked) } });
          closeModal();
          note('Đã thêm khung thời gian.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace', 'custPromosCache']);
        } else if (ft === 'promo-create-rule') {
          let conds, calc;
          try { conds = JSON.parse(d.conditions_json); calc = JSON.parse(d.calculation_json); } catch (_) { throw new Error('Điều kiện và Công thức phải là JSON hợp lệ.'); }
          await mnBackend2StaffRequest('mnPromotionCreateRule', {
            input: {
              ...d, priority: Number(d.priority || 0),
              max_uses_per_customer: d.max_uses_per_customer === '' ? '' : Number(d.max_uses_per_customer),
              max_uses_total: d.max_uses_total === '' ? '' : Number(d.max_uses_total),
              conditions_json: conds, calculation_json: calc
            }
          });
          closeModal();
          note('Đã thêm quy tắc.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace', 'custPromosCache']);
        } else if (ft === 'promo-create-benefit') {
          await mnBackend2StaffRequest('mnPromotionCreateBenefit', {
            input: {
              promotion_rule_id: d.promotion_rule_id, benefit_type: d.benefit_type,
              benefit_value: d.benefit_value === '' ? '' : Number(d.benefit_value),
              benefit_amount: d.benefit_amount === '' ? '' : Number(d.benefit_amount),
              gift_product_id: d.gift_product_id || '',
              gift_quantity: d.gift_quantity === '' ? '' : Number(d.gift_quantity),
              gift_unit: d.gift_unit || '', voucher_code_prefix: d.voucher_code_prefix || '',
              fulfillment_method: d.fulfillment_method, source_wording: d.source_wording || '',
              is_confirmed: true
            }
          });
          closeModal();
          note('Đã thêm quyền lợi.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace', 'custPromosCache']);
        } else if (ft === 'promo-record-evaluation') {
          let evJson = String(d.evidence_json || '').trim();
          if (evJson) { try { JSON.parse(evJson); } catch (_) { throw new Error('Bằng chứng đối soát phải là JSON hợp lệ.'); } }
          await mnBackend2StaffRequest('mnPromotionRecordEvaluation', {
            input: {
              campaign_id: d.campaign_id, customer_id: d.customer_id, sales_order_id: d.sales_order_id,
              eligibility_status: d.eligibility_status,
              eligible_order_amount: d.eligible_order_amount === '' ? '' : Number(d.eligible_order_amount),
              evidence_json: evJson, review_notes: d.review_notes || ''
            }
          });
          closeModal();
          note('Đã ghi nhận kết quả đối soát khuyến mãi.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace']);
        } else if (ft === 'staff-create') {
          const idemKey = f.dataset.idemKey || (f.dataset.idemKey = genKey('STF'));
          await createStaffUser({ ...d, roleCodes: [d.roleCode], idempotency_key: idemKey });
          delete f.dataset.idemKey;
          closeModal();
          note('Đã tạo tài khoản nhân viên.');
          await softRefreshStaff('users', ['staffUsersCache']);
        } else if (ft === 'staff-edit') {
          await mnBackend2StaffRequest('mnAuthUpdateStaff', { userId: d.userId, changes: { full_name: d.full_name, phone: d.phone, email: d.email }, reason: d.reason });
          closeModal();
          note('Đã cập nhật nhân viên.');
          await softRefreshStaff('users', ['staffUsersCache']);
        } else if (ft === 'staff-role-change') {
          if (d.mode === 'revoke') { await revokeStaffRole(d.userId.trim(), d.roleCode, d.reason.trim()); note('Đã thu hồi vai trò.'); }
          else { await assignStaffRole(d.userId.trim(), d.roleCode, d.reason.trim()); note('Đã gán vai trò.'); }
          closeModal();
          await softRefreshStaff('users', ['staffUsersCache']);
        } else if (ft === 'warehouse-create') {
          await mnBackend2StaffRequest('mnInventoryCreateWarehouse', { input: d });
          closeModal();
          note('Đã tạo kho hàng.');
          await softRefreshStaff('inventory', ['invWorkspace']);
        } else if (ft === 'vehicle-create') {
          await mnBackend2StaffRequest('mnDeliveryCreateVehicle', { input: { vehicle_code: d.vehicle_code, license_plate: d.license_plate, vehicle_type: d.vehicle_type, payload_capacity_kg: Number(d.payload_capacity_kg), volume_capacity_m3: d.volume_capacity_m3 === '' ? '' : Number(d.volume_capacity_m3) } });
          closeModal();
          note('Đã tạo phương tiện.');
          await softRefreshStaff('shipments', ['delResources']);
        } else if (ft === 'snapshot-start') {
          const res = await mnBackend2StaffRequest('mnSnapshotStartTableExport', { input: { table_name: d.table_name.trim(), period: d.period, idempotency_key: genKey('SNP') } });
          state.lastSnapshotId = res.snapshotId || '';
          note('Đã khởi tạo Snapshot ' + state.lastSnapshotId + '.');
          await softRefreshStaff('users', []);
        } else if (ft === 'snapshot-continue') {
          const res = await mnBackend2StaffRequest('mnSnapshotContinueTableExport', { snapshotId: d.snapshotId.trim() });
          note(res.completed ? 'Snapshot hoàn tất! Đã xuất ' + res.exportedRows + ' dòng.' : 'Đang xuất tiếp… đã quét ' + res.scannedRows + ' dòng.');
        } else if (ft === 'auth-change-password') {
          const isCust = f.closest('#mn-customer-panel') !== null || state.view === 'customer';
          const caller = isCust ? mnBackend2Request : mnBackend2StaffRequest;
          await caller('mnAuthChangePassword', { input: { current_password: d.current_password, new_password: d.new_password } });
          f.reset();
          note('Đã đổi mật khẩu thành công!');
        } else if (ft === 'inv-inbound-reserve') {
          await mnBackend2StaffRequest('mnInventoryCreateInboundReservation', { input: { idempotency_key: genKey('INB'), kv_item_id: d.kv_item_id, order_item_id: d.order_item_id, quantity_committed: Number(d.quantity_committed), reason: d.reason } });
          note('Đã tạo cam kết hàng chờ về.');
          await softRefreshStaff('inventory', ['invWorkspace']);
        } else if (ft === 'fin-save-reward') {
          await mnBackend2StaffRequest('mnFinanceSaveReward', { input: d });
          closeModal(); note('Đã lưu quà tặng Loyalty.');
          await softRefreshStaff('finance', ['finWorkspace', 'custPointsCache']);
        } else if (ft === 'fin-save-program') {
          await mnBackend2StaffRequest('mnFinanceSaveLoyaltyProgram', { input: d });
          closeModal(); note('Đã lưu chương trình Loyalty.');
          await softRefreshStaff('finance', ['finWorkspace', 'promoWorkspace']);
        } else if (ft === 'crm-save-tier') {
          await mnBackend2StaffRequest('mnCrmSaveTierRule', { input: d });
          closeModal(); note('Đã lưu quy tắc hạng thành viên.');
          await softRefreshStaff('users', ['crmCustomersCache', 'finWorkspace']);
        } else if (ft === 'promo-add-ruleprod') {
          await mnBackend2StaffRequest('mnPromotionAddRuleProduct', { input: d });
          closeModal(); note('Đã gán sản phẩm vào quy tắc khuyến mãi.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace']);
        } else if (ft === 'promo-add-stacking') {
          await mnBackend2StaffRequest('mnPromotionAddStackingRule', { input: d });
          closeModal(); note('Đã thêm quy tắc cộng dồn.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace']);
        } else if (ft === 'promo-add-audience') {
          await mnBackend2StaffRequest('mnPromotionAddAudienceRule', { input: d });
          closeModal(); note('Đã thêm đối tượng áp dụng.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace']);
        } else if (ft === 'promo-create-dispatch') {
          const res = await mnBackend2StaffRequest('mnPromotionCreateDispatch', { input: d });
          closeModal(); note('Đã gửi thông báo chiến dịch cho ' + res.sentCount + ' khách hàng.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace', 'opsWorkspace']);
        } else if (ft === 'promo-save-claim') {
          await mnBackend2StaffRequest('mnPromotionSaveClaim', { input: d });
          closeModal(); note('Đã ghi nhận Claim trả thưởng.');
          await softRefreshStaff('catalog-admin', ['promoWorkspace']);
        } else if (ft === 'sys-setting-save') {
          await mnBackend2StaffRequest('mnOpsSaveSystemSetting', { input: d });
          f.reset(); note('Đã lưu cấu hình hệ thống.');
          await softRefreshStaff('users', ['opsWorkspace', 'catalogWorkspace']);
        } else if (ft === 'ops-save-schedule') {
          await mnBackend2StaffRequest('mnOpsSaveWorkSchedule', { input: d });
          note('Đã lưu lịch làm việc.');
          await softRefreshStaff('operations', ['opsWorkspace']);
        } else if (ft === 'kv-import-cust-xlsx') {
          const res = await mnBackend2StaffRequest('mnKvImportCustomerXlsx', { fileId: d.fileId.trim(), options: { commit: d.commit === '1' } });
          note('Import Khách KiotViet XLSX hoàn tất (Batch: ' + (res.batchId || '') + ').');
          await softRefreshStaff('users', ['kvWorkspace']);
        } else if (ft === 'kv-import-order-xlsx') {
          const res = await mnBackend2StaffRequest('mnKvImportOrderXlsx', { fileId: d.fileId.trim(), options: { commit: d.commit === '1' } });
          note('Import Đơn KiotViet XLSX hoàn tất (Batch: ' + (res.batchId || '') + ').');
          await softRefreshStaff('users', ['kvWorkspace']);
        } else if (ft === 'kv-paste-customers' || ft === 'kv-paste-orders') {
          const matrix = parseSpreadsheetMatrix(d.raw);
          if (matrix.length < 2) throw new Error('Cần ít nhất 1 dòng Header và 1 dòng dữ liệu.');
          const hdrs = matrix[0];
          const objs = matrix.slice(1).slice(0, 200).map(cols => {
            const o = {};
            hdrs.forEach((h, i) => { if (h) o[h] = cols[i] != null ? cols[i] : ''; });
            return o;
          });
          const isOrder = ft === 'kv-paste-orders';
          const st = await mnBackend2StaffRequest(isOrder ? 'mnKvStartOrderImport' : 'mnKvStartCustomerImport', { options: { importMethod: 'MANUAL' } });
          const stg = await mnBackend2StaffRequest(isOrder ? 'mnKvStageOrderRows' : 'mnKvStageCustomerRows', { batchId: st.batchId, rows: objs, options: {} });
          note('Đã Stage ' + (stg.readyCount || 0) + ' dòng hợp lệ (lỗi: ' + (stg.invalidCount || 0) + ', lọc ngoài CN: ' + (stg.filteredOutOfScope || 0) + '). Batch: ' + st.batchId);
          await softRefreshStaff('users', ['kvWorkspace']);
        } else if (ft === 'debt-create-batch') {
          const isSelfClaim = String(d.self_claim || '') === '1';
          const manualSlips = parseBulkDebtHandoverSlips(d.manual_raw || '');
          const orderIds = (state.debtSelectedOrderIds || []).slice();
          if (!orderIds.length && !manualSlips.length) {
            throw new Error('Chọn ít nhất 1 đơn hàng còn nợ hoặc dán danh sách phiếu nợ.');
          }
          const res = await mnBackend2StaffRequest('mnDebtHandoverCreateBatch', {
            input: {
              idempotency_key: f.dataset.idemKey || (f.dataset.idemKey = genKey(isSelfClaim ? 'SLC' : 'DHB')),
              self_claim: isSelfClaim,
              assigned_sales_user_id: d.assigned_sales_user_id || '',
              handed_over_by: d.handed_over_by || '',
              handed_over_by_name: d.handed_over_by_name || '',
              batch_code: d.batch_code || '',
              batch_title: d.batch_title || '',
              handover_date: d.handover_date || localIsoDate(new Date()),
              due_date: d.due_date || '',
              proof_file_id: d.proof_file_id || '',
              proof_url: d.proof_url || '',
              notes: d.notes || '',
              order_ids: orderIds,
              manual_slips: manualSlips
            }
          });
          delete f.dataset.idemKey;
          state.debtSelectedOrderIds = [];
          state.staffSubTabs.debt = isSelfClaim ? 'slips' : 'batches';
          note(isSelfClaim
            ? ('Đã tự khai báo nhận ' + res.totalSlips + ' phiếu (' + money(res.totalAssignedAmount) + ') từ Thủ kho — sẵn sàng theo dõi & thu hồi!')
            : ('Đã tạo đợt bàn giao ' + res.batchCode + ' (' + res.totalSlips + ' phiếu · ' + money(res.totalAssignedAmount) + ') & gửi thông báo cho Sale.'));
          await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
        } else if (ft === 'debt-dispute-slip') {
          const res = await mnBackend2StaffRequest('mnDebtHandoverRespond', {
            input: {
              action: 'DISPUTE_SLIP',
              handover_slip_id: d.handover_slip_id,
              reason: d.reason,
              proposed_actual_amount: d.proposed_actual_amount === '' ? '' : Number(d.proposed_actual_amount),
              proof_file_id: d.proof_file_id || '',
              proof_url: d.proof_url || ''
            }
          });
          closeModal();
          note('Đã gửi báo chênh lệch phiếu công nợ tới Kế toán.');
          await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
        } else if (ft === 'debt-quick-create') {
          if (state.debtModalUploading) throw new Error('Ảnh chứng từ đang tải lên Drive, vui lòng đợi vài giây rồi bấm Lưu lại.');
          const photos = (state.debtModalPhotos || []).slice();
          const isSelfClaim = String(d.self_claim || '') === '1';
          const autoAccept = !isSelfClaim && !!f.querySelector('[name="auto_accept"]:checked');
          const slipPayload = {
            slip_code: d.slip_code || '',
            slip_date: d.slip_date || localIsoDate(new Date()),
            due_date: d.due_date || '',
            customer_name: d.customer_name,
            customer_phone: d.customer_phone || '',
            assigned_amount: Number(d.assigned_amount),
            deliverer_name: d.deliverer_name || '',
            notes: d.notes || '',
            proof_file_id: photos[0] ? photos[0].fileId : '',
            proof_url: photos[0] ? photos[0].url : '',
            extra_proofs: photos.slice(1).map((ph, idx) => ({
              proof_file_id: ph.fileId,
              proof_url: ph.url,
              note: 'Ảnh chứng từ #' + (idx + 2) + (ph.name ? (' · ' + ph.name) : '')
            }))
          };
          const res = await mnBackend2StaffRequest('mnDebtHandoverCreateBatch', {
            input: {
              idempotency_key: f.dataset.idemKey || (f.dataset.idemKey = genKey('DHQ')),
              self_claim: isSelfClaim,
              auto_accept: autoAccept,
              source_type: isSelfClaim ? 'SALES_SELF_CLAIM' : 'MANUAL',
              assigned_sales_user_id: d.assigned_sales_user_id || '',
              handover_date: d.slip_date || localIsoDate(new Date()),
              due_date: d.due_date || '',
              notes: d.notes || '',
              manual_slips: [slipPayload]
            }
          });
          delete f.dataset.idemKey;
          state.debtModalPhotos = [];
          state.staffSubTabs.debt = 'slips';
          closeModal();
          note('Đã lưu phiếu công nợ ' + res.batchCode + ' (' + money(res.totalAssignedAmount) + (photos.length ? (' · ' + photos.length + ' ảnh chứng từ') : '') + ')!');
          await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
        } else if (ft === 'debt-attach-proofs') {
          if (state.debtModalUploading) throw new Error('Ảnh đang tải lên Drive, vui lòng đợi xong.');
          const photos = (state.debtModalPhotos || []).slice();
          if (!photos.length) throw new Error('Vui lòng chọn / chụp / kéo thả hoặc dán ít nhất 1 ảnh chứng từ.');
          const setPrimary = !!f.querySelector('[name="set_as_primary_proof"]:checked');
          const slipId = d.handover_slip_id;
          const res = await mnBackend2StaffRequest('mnDebtHandoverLogFollowUp', {
            input: {
              handover_slip_id: slipId,
              attach_proof_only: true,
              proof_file_id: photos[0].fileId,
              proof_url: photos[0].url,
              extra_proofs: photos.slice(1).map((ph, idx) => ({
                proof_file_id: ph.fileId,
                proof_url: ph.url,
                note: (d.note || 'Ảnh chứng từ') + ' (#' + (idx + 2) + ')'
              })),
              set_as_primary_proof: setPrimary,
              note: d.note || 'Đính kèm ảnh chứng từ công nợ'
            }
          });
          state.debtModalPhotos = [];
          note('Đã lưu ' + photos.length + ' ảnh chứng từ vào phiếu!');
          await applyDebtMutationDelta(res, {});
          openDebtProofGalleryModal(slipId, 0);
        } else if (ft === 'debt-log-followup') {
          const res = await mnBackend2StaffRequest('mnDebtHandoverLogFollowUp', {
            input: {
              handover_slip_id: d.handover_slip_id,
              contact_channel: d.contact_channel,
              promised_payment_date: d.promised_payment_date || '',
              next_follow_up_at: d.next_follow_up_at || '',
              proof_file_id: d.proof_file_id || '',
              proof_url: d.proof_url || '',
              note: d.note
            }
          });
          closeModal();
          note('Đã lưu nhật ký theo dõi công nợ.');
          await applyDebtMutationDelta(res, {});
        } else if (ft === 'debt-submit-collection') {
          const res = await mnBackend2StaffRequest('mnDebtHandoverSubmitCollection', {
            input: {
              idempotency_key: f.dataset.idemKey || (f.dataset.idemKey = genKey('DHC')),
              handover_slip_id: d.handover_slip_id,
              amount: Number(d.amount),
              payment_method: d.payment_method,
              transaction_reference: d.transaction_reference || '',
              proof_file_id: d.proof_file_id || '',
              proof_url: d.proof_url || '',
              note: d.note || ''
            }
          });
          delete f.dataset.idemKey;
          closeModal();
          note('Đã gửi báo thu ' + money(res.pendingAmount || 0) + ' về Kế toán xác nhận.');
          await applyDebtMutationDelta(res, { invalidate: ['finWorkspace', 'opsWorkspace'] });
        } else if (ft === 'debt-reconcile-slip') {
          const res = await mnBackend2StaffRequest('mnDebtHandoverReconcileSlip', {
            input: {
              handover_slip_id: d.handover_slip_id,
              mode: d.mode || 'ADJUST',
              actual_amount: d.actual_amount === '' ? '' : Number(d.actual_amount),
              proof_file_id: d.proof_file_id || '',
              proof_url: d.proof_url || '',
              reason: d.reason || ''
            }
          });
          closeModal();
          note('Đã lưu đối soát phiếu công nợ (' + res.status + ').');
          await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
        } else if (ft === 'debt-reassign-sales') {
          const res = await mnBackend2StaffRequest('mnDebtHandoverManageBatch', {
            input: {
              action: 'REASSIGN_SALES',
              handover_batch_id: d.handover_batch_id,
              handover_slip_id: d.handover_slip_id || '',
              new_sales_user_id: d.new_sales_user_id,
              require_reaccept: !!f.querySelector('[name="require_reaccept"]:checked'),
              reason: d.reason
            }
          });
          closeModal();
          note('Đã chuyển giao ' + Number(res.reassignedCount || 0) + ' phiếu công nợ sang Sale mới.');
          await applyDebtMutationDelta(res, { invalidate: ['opsWorkspace'] });
        } else if (ft === 'debt-update-due') {
          const res = await mnBackend2StaffRequest('mnDebtHandoverManageBatch', {
            input: {
              action: 'UPDATE_DUE_DATE',
              handover_batch_id: d.handover_batch_id,
              handover_slip_id: d.handover_slip_id || '',
              due_date: d.due_date,
              reason: d.reason || ''
            }
          });
          closeModal();
          note('Đã cập nhật hạn thanh toán mới.');
          await applyDebtMutationDelta(res, {});
        }
      }, { allowExpired: !isAuthForm });
    } finally {
      delete f.dataset.submitting;
    }
  }

  function onInput(e) {
    const form = e.target && e.target.form;
    if (form && form.dataset && form.dataset.idemKey) delete form.dataset.idemKey;
    if (e.target.id === 'mn-search') {
      state.catalogQuery = e.target.value;
      state.catalogVisible = 24;
      renderCatalogGridOnly();
    } else if (e.target.id === 'mn-pos-prod-search') {
      state.posProdQuery = e.target.value;
      renderPosProdGridAndSuggest();
    } else if (e.target.id === 'mn-pos-cust-search') {
      state.posCustQuery = e.target.value;
      renderPosCustSuggest();
    } else if (e.target.dataset && e.target.dataset.posItemNote !== undefined) {
      const tab = activePosTab();
      const idx = Number(e.target.dataset.posItemNote);
      if (tab.items[idx]) { tab.items[idx].note = e.target.value; savePosTabs(); }
    } else if (e.target.id === 'mn-pos-cust-note') {
      activePosTab().customer_note = e.target.value;
      savePosTabs();
    } else if (e.target.id === 'mn-pos-int-note') {
      activePosTab().internal_note = e.target.value;
      savePosTabs();
    } else if (e.target.id === 'mn-cat-bulk-cat-text') {
      const rows = parseBulkCategories(e.target.value);
      const pv = $('#mn-cat-bulk-cat-preview');
      if (pv) {
        const roots = rows.filter(r => !r.parentCode).length;
        pv.innerHTML = rows.length
          ? '<p class="mn-muted" style="font-size:12px;">Nhận diện <strong>' + rows.length + '</strong> danh mục (' + roots + ' gốc, ' + (rows.length - roots) + ' con): ' +
            rows.slice(0, 5).map(r => esc(r.code + ' · ' + r.name)).join(', ') + (rows.length > 5 ? '…' : '') + '</p>'
          : '';
      }
    } else if (e.target.id === 'mn-cat-bulk-unit-text') {
      const rows = parseBulkUnits(e.target.value);
      const pv = $('#mn-cat-bulk-unit-preview');
      if (pv) {
        pv.innerHTML = rows.length
          ? '<p class="mn-muted" style="font-size:12px;">Nhận diện <strong>' + rows.length + '</strong> đơn vị tính: ' +
            rows.slice(0, 6).map(r => esc(r.unit_code + ' · ' + r.unit_name)).join(', ') + (rows.length > 6 ? '…' : '') + '</p>'
          : '';
      }
    } else if (e.target.id === 'mn-cat-bulk-text') {
      const pairs = parseBulkPrices(e.target.value);
      const pv = $('#mn-cat-bulk-preview');
      if (pv) {
        pv.innerHTML = pairs.length
          ? '<p class="mn-muted" style="font-size:12px;">Nhận diện <strong>' + pairs.length + '</strong> dòng giá hợp lệ: ' +
            pairs.slice(0, 6).map(x => esc(x.sku) + ' (' + x.min_quantity + (x.max_quantity ? '–' + x.max_quantity : '+') + ') → ' + money(x.unit_price)).join(', ') + (pairs.length > 6 ? '…' : '') + '</p>'
          : '';
      }
    } else if (e.target.id === 'mn-cat-bulk-prod-text') {
      const rows = parseBulkProducts(e.target.value);
      const pv = $('#mn-cat-bulk-prod-preview');
      if (pv) {
        pv.innerHTML = rows.length
          ? '<p class="mn-muted" style="font-size:12px;">Nhận diện <strong>' + rows.length + '</strong> sản phẩm: ' +
            rows.slice(0, 5).map(r => esc(r.sku + ' · ' + r.product_name)).join(', ') + (rows.length > 5 ? '…' : '') + '</p>'
          : '';
      }
    } else if (e.target.id === 'mn-crm-bulk-text') {
      const rows = parseBulkCustomers(e.target.value);
      const pv = $('#mn-crm-bulk-preview');
      if (pv) {
        pv.innerHTML = rows.length
          ? '<p class="mn-muted" style="font-size:12px;">Nhận diện <strong>' + rows.length + '</strong> khách hàng: ' +
            rows.slice(0, 5).map(r => esc(r.customer_name + (r.phone ? ' (' + r.phone + ')' : ''))).join(', ') + (rows.length > 5 ? '…' : '') + '</p>'
          : '';
      }
    } else if (e.target.id === 'mn-inv-bulk-lines') {
      const lines = parseBulkReceiptLines(e.target.value);
      const pv = $('#mn-inv-bulk-preview');
      if (pv) {
        pv.innerHTML = lines.length
          ? '<small class="mn-muted">Nhận diện <strong>' + lines.length + '</strong> dòng nhập kho: ' +
            lines.slice(0, 5).map(x => esc(x.sku + ' (NH:' + x.quantity_received + ')')).join(', ') + (lines.length > 5 ? '…' : '') + '</small>'
          : '';
      }
    } else if (e.target.id === 'mn-debt-bulk-text') {
      const slips = parseBulkDebtHandoverSlips(e.target.value);
      const pv = $('#mn-debt-bulk-preview');
      if (pv) {
        const total = slips.reduce((s, x) => s + Number(x.assigned_amount || 0), 0);
        pv.innerHTML = slips.length
          ? '<p class="mn-muted" style="font-size:12px;">Nhận diện <strong>' + slips.length + '</strong> phiếu công nợ · Tổng <strong>' + money(total) + '</strong>: ' +
            slips.slice(0, 5).map(x => esc('#' + x.slip_code + ' ' + x.customer_name + ' (' + money(x.assigned_amount) + ')')).join(', ') + (slips.length > 5 ? '…' : '') + '</p>'
          : '';
      }
    } else if (e.target.classList && e.target.classList.contains('mn-debt-ocr-input')) {
      const idx = Number(e.target.dataset.idx);
      const field = e.target.dataset.field;
      if (state.debtScanRows[idx] && field) {
        state.debtScanRows[idx][field] = field === 'assigned_amount' ? Math.max(0, Math.round(Number(e.target.value) || 0)) : e.target.value;
        if (field === 'assigned_amount' || field === 'customer_name') updateDebtScanFooter();
      }
    } else if (e.target.id === 'mn-debt-search') {
      state.debtQuery = e.target.value || '';
      state.debtSlipRenderCap = 80;
      syncDebtClearFiltersBtn();
      clearTimeout(__mnDebtSearchTimer);
      const qVal = state.debtQuery;
      __mnDebtSearchTimer = setTimeout(() => applyDebtSlipDomSearch(qVal), 120);
    } else if (e.target.id === 'mn-debt-cust-search') {
      state.debtCustQuery = e.target.value || '';
      clearTimeout(__mnDebtCustSearchTimer);
      const cqVal = state.debtCustQuery;
      __mnDebtCustSearchTimer = setTimeout(() => applyDebtCustomerSearch(cqVal), 120);
    } else if (e.target.id === 'mn-debt-quick-amt') {
      const fmtEl = $('#mn-debt-quick-amt-fmt');
      const v = Number(e.target.value);
      if (fmtEl) fmtEl.textContent = (Number.isFinite(v) && v > 0) ? ('= ' + money(Math.round(v))) : '';
    } else if (e.target.id === 'mn-debt-quick-cust') {
      const nm = String(e.target.value || '').trim().toLocaleLowerCase('vi');
      const rec = window.__mnDebtCustLookup && window.__mnDebtCustLookup[nm];
      const phEl = $('#mn-debt-quick-phone');
      if (rec && rec.phone && phEl && !phEl.value.trim()) phEl.value = rec.phone;
    } else if (e.target.id === 'mn-debt-order-search') {
      state.debtOrderQuery = e.target.value || '';
      applyDebtOrderPickerFilter();
    } else if (e.target.id === 'mn-pos-excel-text') {
      const pairs = parseBulkPairs(e.target.value, false);
      const pv = $('#mn-pos-excel-preview');
      if (pv) {
        pv.innerHTML = pairs.length
          ? 'Nhận diện <strong>' + pairs.length + '</strong> dòng: ' + pairs.slice(0, 6).map(x => esc(x.code) + ' ×' + x.value).join(', ') + (pairs.length > 6 ? '…' : '')
          : '';
      }
    } else if (e.target.id === 'mn-cat-media-search') {
      const val = e.target.value || '';
      state.adminFilters.media = val;
      document.querySelectorAll('#mn-staff-panel .mn-media-card').forEach(card => {
        card.hidden = !filterMatch(card.textContent, val);
      });
    } else if (['mn-inv-search', 'mn-cat-prod-search', 'mn-cat-price-search', 'mn-sys-staff-search', 'mn-sys-crm-search'].includes(e.target.id)) {
      const id = e.target.id;
      const keyMap = { 'mn-inv-search': 'inv', 'mn-cat-prod-search': 'prod', 'mn-cat-price-search': 'price', 'mn-sys-staff-search': 'staff', 'mn-sys-crm-search': 'crm' };
      const val = e.target.value || '';
      state.adminFilters[keyMap[id]] = val;
      const rows = document.querySelectorAll('#mn-staff-panel .mn-table-wrap tbody tr');
      rows.forEach(tr => { tr.hidden = !filterMatch(tr.textContent, val); });
    } else if ((e.target.name === 'pieces_per_box' || e.target.name === 'boxes_per_carton') && e.target.form) {
      const form = e.target.form;
      const ppb = Number((form.querySelector('[name="pieces_per_box"]') || {}).value || 0);
      const bpc = Number((form.querySelector('[name="boxes_per_carton"]') || {}).value || 0);
      const targetCarton = form.querySelector('[name="carton_quantity"]') || form.querySelector('[name="pieces_per_carton"]');
      if (targetCarton && ppb > 0 && bpc > 0) targetCarton.value = String(Math.round(ppb * bpc));
    }
  }

  function onChange(e) {
    const form = e.target && e.target.form;
    if (form && form.dataset && form.dataset.idemKey) delete form.dataset.idemKey;
    if (e.target.id === 'mn-pack-prod-sel') {
      openCatalogPackagingPriceModal(e.target.value);
      return;
    }
    if (e.target.id === 'mn-pos-cust-unit-pref') {
      const val = String(e.target.value || 'AUTO').toUpperCase();
      const cid = e.target.dataset.custId;
      if (!cid) return;
      const mode = val === 'AUTO' ? 'AUTO' : 'MANUAL';
      mnBackend2StaffRequest('mnCatalogSaveCustomerUnitPref', { input: { customer_id: cid, mode, preferred_unit_code: val === 'AUTO' ? '' : val } })
        .then(res => {
          activePosTab().unitPref = res;
          savePosTabs();
          renderPosCustArea();
          note('Đã lưu ĐVT ưa thích: ' + (res.effectiveUnitLabel || res.effectiveUnitCode) + '.');
        })
        .catch(err => note(err.message, true));
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-pos-unit-select')) {
      const tab = activePosTab();
      const idx = Number(e.target.dataset.index);
      const it = tab.items[idx];
      if (!it) return;
      const prMeta = state.products.find(p => p.productId === it.productId);
      const opt = prMeta && Array.isArray(prMeta.unitOptions) && prMeta.unitOptions.find(o => String(o.unitId) === String(e.target.value));
      it.unitId = String(e.target.value);
      if (opt) {
        it.unitName = opt.unitName;
        it.pieceFactor = Number(opt.pieceFactor || 1);
        if (opt.unitPrice != null) it.refPrice = opt.unitPrice;
      }
      tab.quote = null;
      savePosTabs();
      renderPosCartAndSummary();
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-cust-cart-unit')) {
      const idx = Number(e.target.dataset.index);
      const cur = state.cart[idx];
      if (!cur) return;
      const newUid = String(e.target.value);
      const prod = state.products.find(p => p.productId === cur.productId);
      const opt = prod && Array.isArray(prod.unitOptions) && prod.unitOptions.find(o => String(o.unitId) === newUid);
      const existingSame = state.cart.findIndex((z, zi) => zi !== idx && z.productId === cur.productId && String(z.unitId || (prod && prod.unitId) || '') === newUid);
      if (existingSame >= 0) {
        state.cart[existingSame].quantity = Math.min(999, Number(state.cart[existingSame].quantity || 0) + Number(cur.quantity || 1));
        state.cart.splice(idx, 1);
      } else {
        cur.unitId = newUid;
        if (opt) {
          cur.unitName = opt.unitName;
          cur.pieceFactor = Number(opt.pieceFactor || 1);
          if (opt.unitPrice != null) cur.refPrice = opt.unitPrice;
        }
      }
      saveCart();
      refreshCartBadge();
      refreshActiveCartView();
      return;
    }
    if (e.target.id === 'mn-catalog-sort') {
      state.catalogSort = e.target.value || 'default';
      state.catalogVisible = 24;
      renderCatalogGridOnly();
      return;
    }
    if (e.target.id === 'mn-orders-check-all') {
      state.selectedOrderIds = e.target.checked ? (state.lastOrdersList || []).map(x => String(x.sales_order_id)) : [];
      renderStaffOrdersTab($('#mn-staff-panel'));
      return;
    }
    if (e.target.classList.contains('mn-order-chk')) {
      const id = String(e.target.value);
      const cur = new Set(state.selectedOrderIds || []);
      if (e.target.checked) cur.add(id); else cur.delete(id);
      state.selectedOrderIds = Array.from(cur);
      renderStaffOrdersTab($('#mn-staff-panel'));
      return;
    }
    if (e.target.id === 'mn-staff-order-from' || e.target.id === 'mn-staff-order-to') {
      state.staffOrderDatePreset = 'custom';
      state.staffOrderFromDate = ($('#mn-staff-order-from') && $('#mn-staff-order-from').value) || '';
      state.staffOrderToDate = ($('#mn-staff-order-to') && $('#mn-staff-order-to').value) || '';
      loadStaff('orders');
      return;
    }
    if (e.target.id === 'mn-bulk-pl-select') { state.priceBatchListId = e.target.value || ''; return; }
    if (e.target.id === 'mn-debt-batch-filter') {
      applyDebtFilterChange({ batchId: e.target.value || '' }, { preserveScroll: true });
      return;
    }
    if (e.target.id === 'mn-debt-sales-filter') {
      applyDebtFilterChange({ salesId: e.target.value || '' }, { preserveScroll: true, keepCache: true });
      return;
    }
    if (e.target.id === 'mn-debt-order-sales-filter') {
      state.debtOrderSalesFilter = e.target.value || '';
      applyDebtOrderPickerFilter();
      return;
    }
    if (e.target.id === 'mn-debt-order-delivered-only') {
      state.debtOrderDeliveredOnly = !!e.target.checked;
      applyDebtOrderPickerFilter();
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-debt-slip-chk')) {
      const sid = String(e.target.value);
      const set = new Set(state.debtSelectedSlipIds || []);
      if (e.target.checked) set.add(sid); else set.delete(sid);
      state.debtSelectedSlipIds = Array.from(set);
      const bar = $('#mn-debt-bulk-accept-bar'), cntEl = $('#mn-debt-bulk-sel-count');
      if (cntEl) cntEl.textContent = String(set.size);
      if (bar) bar.hidden = set.size === 0;
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-debt-ord-chk')) {
      const oid = String(e.target.value);
      const set = new Set(state.debtSelectedOrderIds || []);
      if (e.target.checked) set.add(oid); else set.delete(oid);
      state.debtSelectedOrderIds = Array.from(set);
      const orders = ((state.debtWorkspace && state.debtWorkspace.eligibleOrders) || []).filter(o => !o.alreadyHandedOver && set.has(String(o.orderId)));
      const cntEl = $('#mn-debt-sel-count'), totEl = $('#mn-debt-sel-total');
      if (cntEl) cntEl.textContent = String(orders.length);
      if (totEl) totEl.textContent = money(orders.reduce((s, o) => s + Number(o.remainingAmount || 0), 0));
      return;
    }
    if (e.target.id === 'mn-pos-preset-qty') {
      state.posPresetQty = Math.max(0.001, Number(e.target.value) || 1);
      return;
    }
    if (e.target.classList.contains('mn-pos-qty')) {
      const tab = activePosTab();
      const idx = Number(e.target.dataset.index);
      const q = Math.max(0.001, Number(e.target.value) || 1);
      e.target.value = String(q);
      if (tab.items[idx]) { tab.items[idx].quantity = q; tab.quote = null; savePosTabs(); renderPosCartAndSummary(); }
      return;
    }
    if (e.target.id === 'mn-pos-cat-filter') { state.posCatFilter = e.target.value || ''; renderPosProdGridAndSuggest(); return; }
    if (e.target.id === 'mn-pos-vol-filter') { state.posVolumeFilter = e.target.value || ''; renderPosProdGridAndSuggest(); return; }
    if (e.target.id === 'mn-pos-address-select') {
      const tab = activePosTab();
      tab.address_id = e.target.value;
      tab.quote = null;
      if (tab.customer && tab.address_id) {
        mnBackend2StaffRequest('mnCatalogListCustomerDeliveryOptions', { input: { customer_id: tab.customer.customerId, address_id: tab.address_id } })
          .then(r => { tab.deliveryOptions = (r.items || []).concat([{ deliveryType: 'COUNTER_PICKUP' }]); tab.delivery_type = (tab.deliveryOptions[0] && tab.deliveryOptions[0].deliveryType) || 'COUNTER_PICKUP'; savePosTabs(); renderPosCustArea(); renderPosCartAndSummary(); })
          .catch(err => note(err.message, true));
      } else {
        tab.deliveryOptions = [{ deliveryType: 'COUNTER_PICKUP' }];
        tab.delivery_type = 'COUNTER_PICKUP';
        savePosTabs();
        renderPosCustArea();
        renderPosCartAndSummary();
      }
      return;
    }
    if (e.target.id === 'mn-pos-delivery-select') { activePosTab().delivery_type = e.target.value; activePosTab().quote = null; savePosTabs(); renderPosCartAndSummary(); return; }
    if (e.target.id === 'mn-pos-req-time') { activePosTab().requested_delivery_at = e.target.value; savePosTabs(); return; }
    if (e.target.id === 'mn-pos-confirm-now') { activePosTab().confirmNow = !!e.target.checked; savePosTabs(); renderPosShell(); return; }
    if (e.target.name === 'address_id' && e.target.closest('form[data-form="checkout-quote"]')) {
      (async () => {
        const s = e.target.form.querySelector('[name="delivery_type"]');
        if (!e.target.value) {
          s.innerHTML = '<option value="COUNTER_PICKUP">COUNTER_PICKUP (Nhận tại kho / 0đ)</option>';
          s.disabled = false;
          return;
        }
        const r = await mnBackend2Request('mnCatalogListCustomerDeliveryOptions', { input: { address_id: e.target.value } });
        const list = (r.items || []).concat([{ deliveryType: 'COUNTER_PICKUP' }]).filter((v, i, arr) => arr.findIndex(z => z.deliveryType === v.deliveryType) === i);
        s.innerHTML = list.map(x => '<option value="' + esc(x.deliveryType) + '">' + esc(x.deliveryType === 'COUNTER_PICKUP' ? 'COUNTER_PICKUP (Nhận tại kho / 0đ)' : x.deliveryType) + '</option>').join('');
        s.disabled = !list.length;
      })().catch(err => note(err.message, true));
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-bulk-file-load') && e.target.files && e.target.files[0]) {
      const el = e.target;
      const file = el.files[0];
      const taId = el.dataset.targetTextarea;
      (async () => {
        const text = await file.text();
        const ta = taId && document.getElementById(taId);
        if (ta) {
          ta.value = String(text || '').replace(/^\uFEFF/, '');
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          note('Đã nạp tệp "' + file.name + '" vào bảng nhập.');
        }
        el.value = '';
      })().catch(err => note((err && err.message) || 'Không đọc được tệp đã chọn.', true));
      return;
    }
    if (e.target.id === 'mn-media-file-input' && e.target.files && e.target.files.length) {
      const files = Array.from(e.target.files);
      const scope = ($('#mn-media-upload-scope') && $('#mn-media-upload-scope').value) || 'products';
      const prodId = ($('#mn-media-upload-prod') && $('#mn-media-upload-prod').value) || '';
      (async () => {
        let okCount = 0;
        for (const f of files) {
          await uploadDriveMediaAsset(f, {
            scope,
            bindEntityType: prodId ? 'PRODUCT' : '',
            bindEntityId: prodId,
            bindRole: 'MAIN'
          });
          okCount++;
        }
        note('Đã tải & nén WebP ' + okCount + ' ảnh lên Google Drive.');
        await softRefreshStaff('catalog-admin', ['mediaWorkspace', 'catalogWorkspace', 'custCatalogCache']);
      })().catch(err => note((err && err.message) || 'Lỗi tải ảnh Drive', true));
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-debt-scan-upload') && e.target.files && e.target.files.length) {
      const files = Array.from(e.target.files);
      e.target.value = '';
      scanDebtImageFiles(files);
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-debt-ocr-chk')) {
      const idx = Number(e.target.dataset.idx);
      if (state.debtScanRows[idx]) state.debtScanRows[idx].checked = !!e.target.checked;
      updateDebtScanFooter();
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-debt-multi-upload') && e.target.files && e.target.files.length) {
      const el = e.target;
      const files = Array.from(el.files);
      el.value = '';
      uploadDebtProofFiles(files, el.dataset.subkey || ('debt-' + localIsoDate()), '#mn-debt-modal-photo-strip', '#mn-debt-modal-upload-status');
      return;
    }
    if (e.target.classList && e.target.classList.contains('mn-inline-drive-upload') && e.target.files && e.target.files.length) {
      const el = e.target;
      const files = Array.from(el.files);
      (async () => {
        for (const f of files) {
          const res = await uploadDriveMediaAsset(f, {
            scope: el.dataset.scope || 'products',
            subKey: el.dataset.subkey || '',
            bindEntityType: el.dataset.bindType || '',
            bindEntityId: el.dataset.bindId || '',
            bindRole: el.dataset.bindRole || 'MAIN'
          });
          const url = (res && res.cdnUrl) || '';
          const fid = (res && res.file && res.file.file_id) || '';
          if (el.dataset.targetInput && url) {
            const inp = document.getElementById(el.dataset.targetInput);
            if (inp) inp.value = url;
          }
          if (el.dataset.targetFileId && fid) {
            const finp = document.getElementById(el.dataset.targetFileId);
            if (finp) finp.value = fid;
          }
          if (el.dataset.preview && url) {
            const img = document.getElementById(el.dataset.preview);
            if (img) { img.src = fastImageUrl(url, 160) || url; img.hidden = false; }
          }
          if (el.dataset.appendTextarea && url) {
            const ta = document.getElementById(el.dataset.appendTextarea);
            if (ta) {
              const cur = String(ta.value || '').trim();
              if (cur.startsWith('[')) {
                try {
                  const arr = JSON.parse(cur);
                  if (Array.isArray(arr)) { arr.push(url); ta.value = JSON.stringify(arr); }
                } catch (_) { ta.value = cur + '\n' + url; }
              } else {
                ta.value = cur ? (cur + '\n' + url) : JSON.stringify([url]);
              }
            }
          }
        }
        note('Đã tải ' + files.length + ' ảnh lên Drive & gắn link CDN!');
      })().catch(err => note((err && err.message) || 'Lỗi tải ảnh Drive', true));
      return;
    }
    if (e.target.closest && e.target.closest('#mn-guest-checkout-form')) {
      const gf = e.target.closest('#mn-guest-checkout-form');
      const raw = Object.fromEntries(new FormData(gf).entries());
      const truckChk = gf.querySelector('[name="truck_access"]');
      const manualChk = gf.querySelector('[name="manual_address_confirmed"]');
      saveGuestDraft(Object.assign({}, raw, {
        truck_access: !!(truckChk && truckChk.checked),
        manual_address_confirmed: !!(manualChk && manualChk.checked)
      }));
      state.guestQuote = null;
      state.guestQuoteKey = '';
      const qBox = $('#mn-guest-quote-box');
      if (qBox) qBox.innerHTML = '';
      if (e.target.name === 'delivery_type') {
        const isCounter = String(e.target.value || '').toUpperCase() === 'COUNTER_PICKUP';
        const wrap = gf.querySelector('.mn-guest-delivery-fields');
        if (wrap) wrap.hidden = isCounter;
        ['province', 'district', 'ward', 'address_line'].forEach(fn => {
          const inp = gf.querySelector('[name="' + fn + '"]');
          if (inp) inp.required = !isCounter;
        });
      }
      if (e.target.name === 'latitude' || e.target.name === 'longitude') {
        const hasGps = Boolean(String(raw.latitude || '').trim() && String(raw.longitude || '').trim());
        const mb = gf.querySelector('.mn-gps-manual-fallback');
        if (mb) mb.hidden = hasGps;
      }
      return;
    }
    if (e.target.classList.contains('mn-cart-qty')) {
      const i = Number(e.target.dataset.index);
      const q = Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1)));
      e.target.value = String(q);
      if (state.cart[i]) state.cart[i].quantity = q;
      saveCart();
      refreshCartBadge();
      refreshActiveCartView();
    }
  }

  async function init() {
    if (!host()) return;
    loadCart();
    shell();
    refreshCartBadge();
    const isStaff = portalMode() === 'staff';
    const [healthRes, sessionRes] = await Promise.allSettled([
      mnBackend2Health(),
      isStaff ? getCurrentStaffSession() : getCurrentCustomerSession()
    ]);

    if (healthRes.status === 'fulfilled') {
      const h = healthRes.value;
      $('#mn-api-status').textContent = isStaff ? ('Backend 2 · ' + h.status) : '● Trực tuyến · Sẵn sàng nhận đơn';
      $('#mn-api-status').classList.add('is-ready');
    } else {
      const err = healthRes.reason;
      $('#mn-api-status').textContent = isStaff ? 'Chưa kết nối TEST' : 'Đang kết nối máy chủ…';
      $('#mn-api-status').title = (err && err.message) || '';
      $('#mn-api-status').classList.add('is-offline');
    }

    const s = sessionRes.status === 'fulfilled' ? sessionRes.value : null;
    if (isStaff) {
      state.staff = s && s.authenticated ? s : null;
      state.activeStaffTab = defaultStaffTab();
    } else {
      state.customer = s && s.authenticated ? s : null;
    }
    render();
    if (hostPortalAttr() !== 'staff' && urlWantsStaffPortal()) {
      const rootEl = host();
      if (rootEl && rootEl.scrollIntoView) rootEl.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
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
      state.view = 'customer';
      state.guestPanelMode = 'checkout';
      state.guestAutoGpsDone = false;
      render();
      note('Giỏ hàng có ' + cartCount() + ' sản phẩm — điền thông tin giao hàng hoặc bấm 📍 Lấy GPS để đặt ngay không cần đăng nhập.');
    }
  });

  window.addEventListener('mn:cart-sync-from-drawer', () => {
    loadCart();
    refreshCartBadge();
    if (state.view === 'customer' && state.customer && state.activeCustomerTab === 'cart') {
      loadCustomer('cart', { keepCache: true, silentUpdate: true, silentRevalidate: true });
    } else if (state.view === 'customer' && !state.customer && (state.guestPanelMode === 'checkout' || (state.guestPanelMode === 'auto' && state.cart.length > 0))) {
      state.guestQuote = null;
      state.guestQuoteKey = '';
      render();
    }
  });

  window.addEventListener('mn:external-cart-add', ev => {
    const item = ev && ev.detail;
    if (!item || !item.productId) return;
    loadCart();
    const qty = Math.max(1, Math.min(999, Math.floor(Number(item.quantity) || 1)));
    const uid = String(item.unitId || '');
    const old = state.cart.find(z => z.productId === item.productId && String(z.unitId || '') === uid);
    if (old) {
      old.quantity = Math.min(999, Number(old.quantity) + qty);
      if (item.unitName) old.unitName = String(item.unitName);
      if (item.refPrice != null) old.refPrice = Number(item.refPrice);
    } else state.cart.push({
      productId: String(item.productId),
      productName: String(item.productName || ''),
      sku: String(item.sku || ''),
      unitId: uid,
      unitName: String(item.unitName || ''),
      pieceFactor: Number(item.pieceFactor || 1),
      refPrice: item.refPrice != null ? Number(item.refPrice) : null,
      quantity: qty
    });
    saveCart();
    refreshCartBadge();
    note(t('addedToCartPrefix') + ' "' + (item.productName || t('tabCatalog')) + '" (' + t('addedToCartQty') + ': ' + qty + (item.unitName ? ' ' + item.unitName : '') + ') ' + t('addedToCartSuffix'));
    if (state.view === 'customer' && state.customer && state.activeCustomerTab === 'cart') {
      loadCustomer('cart', { keepCache: true, silentUpdate: true, silentRevalidate: true });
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
