'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function createDomStub() {
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.className = '';
      this.children = [];
      this.attrs = {};
      this.listeners = {};
      this._text = '';
      this._innerHtmlUsed = false;
    }
    set textContent(v) { this._text = String(v); this.children = []; }
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
    set innerHTML(_v) { this._innerHtmlUsed = true; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
    appendChild(child) { this.children.push(child); return child; }
    remove() {}
  }

  const body = new El('body');
  const rootEl = new El('div');
  return {
    El,
    body,
    rootEl,
    document: {
      readyState: 'complete',
      body,
      createElement: tag => new El(tag),
      getElementById: id => (id === 'mn-platform-root' ? rootEl : null),
      addEventListener() {}
    }
  };
}

test('api.js showError and showSuccess neutralize XSS payloads without using innerHTML', () => {
  const dom = createDomStub();
  let fetchCalled = false;
  const ctx = vm.createContext({
    window: { MN_BACKEND2_API_URL: '', location: { reload() {} } },
    document: dom.document,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    URL,
    URLSearchParams,
    AbortController,
    Intl,
    console,
    setTimeout: () => 1,
    clearTimeout() {},
    fetch: async () => { fetchCalled = true; return { ok: true, json: async () => ({ success: true }) }; }
  });

  const apiCode = fs.readFileSync(path.join(ROOT, 'api.js'), 'utf8');
  vm.runInContext(apiCode, ctx, { filename: 'api.js' });

  // Because #mn-platform-root is present, initializeAPI must NOT ping the legacy Worker
  assert.equal(fetchCalled, false);

  const container = new dom.El('div');
  const payload = '<img src=x onerror=alert(1)>';
  ctx.showError(container, payload);
  assert.equal(container._innerHtmlUsed, false);
  assert.ok(container.textContent.includes(payload));

  ctx.showSuccess(payload);
  assert.equal(dom.body.children.length, 1);
  assert.equal(dom.body.children[0]._innerHtmlUsed, false);
  assert.ok(dom.body.children[0].textContent.includes(payload));
});

test('api.js mnBackend2Call enforces HTTPS and propagates structured error codes & requestId', async () => {
  const dom = createDomStub();
  const ctx = vm.createContext({
    window: { MN_BACKEND2_API_URL: 'http://insecure.example/' },
    document: dom.document,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    URL,
    URLSearchParams,
    AbortController,
    Intl,
    console,
    setTimeout,
    clearTimeout,
    fetch: async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'X-Request-Id': 'req-123' }),
      text: async () => JSON.stringify({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Yêu cầu đăng nhập hợp lệ.',
        requestId: 'gas-req-456'
      })
    })
  });

  const apiCode = fs.readFileSync(path.join(ROOT, 'api.js'), 'utf8');
  vm.runInContext(apiCode, ctx, { filename: 'api.js' });

  await assert.rejects(
    () => ctx.mnBackend2Call('mnAuthMe', {}),
    err => err.code === 'INSECURE_ENDPOINT'
  );

  ctx.window.MN_BACKEND2_API_URL = 'https://test-worker.example/';
  await assert.rejects(
    () => ctx.mnBackend2Call('mnOrderList', {}),
    err => err.code === 'UNAUTHORIZED' && err.requestId === 'gas-req-456'
  );
});

test('All active platform JS/GS files compile cleanly in V8 and Blogger themes isolate portals', () => {
  const portalJs = fs.readFileSync(path.join(ROOT, 'assets', 'mn-platform', 'mn-portal.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(portalJs, { filename: 'mn-portal.js' }));

  // Ensure all critical P0 operational links are wired into the portal UI
  const requiredOpsActions = [
    'mnOrderConfirm',
    'mnOrderCancel',
    'mnInventoryCreateStockReceipt',
    'mnInventoryConfirmStockReceipt',
    'mnInventoryAllocateOrder',
    'mnDeliveryDispatchShipment',
    'mnDeliveryCloseShipment',
    'mnDeliveryAddProof',
    'mnFinanceCreateReceipt',
    'mnFinanceConfirmReceipt',
    'mnFinanceAllocateReceipt',
    'mnFinanceReviewVatRequest',
    'mnFinanceRecordEInvoice',
    'mnAuthUpdateProfile'
  ];
  for (const act of requiredOpsActions) {
    assert.ok(portalJs.includes(act), 'Missing P0 operational action in mn-portal.js: ' + act);
  }

  const customerTheme = fs.readFileSync(path.join(ROOT, 'theme-customer.xml'), 'utf8');
  const staffTheme = fs.readFileSync(path.join(ROOT, 'theme-internal.xml'), 'utf8');
  const apiJs = fs.readFileSync(path.join(ROOT, 'api.js'), 'utf8');

  // Client timeout must exceed Cloudflare Worker upstream timeout (25s)
  const timeoutMatch = apiJs.match(/timeoutMs:\s*(\d+)/);
  assert.ok(timeoutMatch && Number(timeoutMatch[1]) >= 25000, 'api.js timeoutMs must be >= 25000ms');

  // Customer theme: Blogger Theme Designer variables, drag-and-drop Layout widgets, traditional SEO & AI SEO (GEO/AEO)
  assert.match(customerTheme, /data-portal-mode=['"]customer['"]/);
  assert.match(customerTheme, /MN_BACKEND2_API_URL/);
  assert.match(customerTheme, /<Variable\s+name="brand\.primary"/);
  assert.match(customerTheme, /showaddelement="yes"/);
  assert.match(customerTheme, /type="Header"/);
  assert.match(customerTheme, /type="PageList"/);
  assert.match(customerTheme, /type="Blog"/);
  assert.match(customerTheme, /rel="canonical"/);
  assert.match(customerTheme, /property="og:title"/);
  assert.match(customerTheme, /application\/ld\+json/);
  assert.match(customerTheme, /WholesaleStore/);
  assert.match(customerTheme, /FAQPage/);
  assert.match(customerTheme, /SpeakableSpecification/);
  assert.match(customerTheme, /BlogPosting/);
  assert.match(customerTheme, /data:view\.isPost/);
  assert.match(customerTheme, /data:view\.isPage/);
  assert.match(customerTheme, /id="section-catalogue"/);
  assert.match(customerTheme, /id="section-new-products"/);
  assert.match(customerTheme, /id="section-best-sellers"/);
  assert.match(customerTheme, /id="section-promotions"/);
  assert.match(customerTheme, /id="section-news"/);
  assert.match(customerTheme, /id="mn-db-catalogue"/);
  assert.match(customerTheme, /id="mn-product-modal"/);
  assert.match(customerTheme, /action',\s*'storefront'/);
  assert.match(customerTheme, /prefers-reduced-motion/);
  assert.match(customerTheme, /data-mn-font="xl"/);
  assert.match(customerTheme, /mn-site-voice-btn/);
  assert.match(customerTheme, /mn-mobile-bar/);
  assert.ok(portalJs.includes('cart-inc') && portalJs.includes('cart-dec') && portalJs.includes('voice-search'));

  // 3-language support (VI default / EN / ZH-TW) & multi-language Blogger SEO checks
  assert.match(customerTheme, /data-mn-lang="vi"/);
  assert.match(customerTheme, /data-mn-lang="en"/);
  assert.match(customerTheme, /data-mn-lang="zh"/);
  assert.match(customerTheme, /property="og:locale:alternate"/);
  assert.match(customerTheme, /hreflang="x-default"/);
  assert.match(customerTheme, /"availableLanguage":\s*\["Vietnamese",\s*"English",\s*"Chinese"\]/);
  assert.match(customerTheme, /function classifyLabels/);
  assert.match(customerTheme, /function hideTechnicalLabels/);
  assert.match(customerTheme, /function detectPostLanguage/);
  assert.match(customerTheme, /function syncHeadHreflang/);
  assert.match(customerTheme, /function syncStorefrontSchema/);
  assert.match(customerTheme, /auto-i18n-language-nav/);
  assert.match(portalJs, /PORTAL_I18N/);
  assert.match(portalJs, /mn:lang-changed/);

  // Verify EVERY data-i18n attribute in theme-customer.xml exists in ALL 3 language dictionaries (vi, en, zh)
  const i18nBlockMatch = customerTheme.match(/var I18N = (\{[\s\S]*?\n    \});/);
  assert.ok(i18nBlockMatch, 'I18N dictionary object not found in theme-customer.xml');
  const i18nDict = vm.runInNewContext('(' + i18nBlockMatch[1] + ')');
  const usedKeys = new Set();
  for (const m of customerTheme.matchAll(/data-i18n="([A-Za-z0-9_]+)"/g)) usedKeys.add(m[1]);
  assert.ok(usedKeys.size >= 40, 'Expected >= 40 data-i18n keys in theme-customer.xml, got ' + usedKeys.size);
  for (const langCode of ['vi', 'en', 'zh']) {
    for (const key of usedKeys) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(i18nDict[langCode], key) && String(i18nDict[langCode][key]).length > 0,
        `Missing data-i18n key "${key}" in theme-customer.xml I18N.${langCode}`
      );
    }
    const viKeys = Object.keys(i18nDict.vi);
    for (const key of viKeys) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(i18nDict[langCode], key),
        `Key parity mismatch: "${key}" missing in theme-customer.xml I18N.${langCode}`
      );
    }
  }

  // Standalone GAS Blogger Auto-Translate worker parses cleanly and supports BOTH Posts & Pages
  const bloggerI18nGs = fs.readFileSync(path.join(ROOT, 'gas/MN_BLOGGER_I18N_AUTO_TRANSLATE.gs'), 'utf8');
  new vm.Script(bloggerI18nGs, { filename: 'gas/MN_BLOGGER_I18N_AUTO_TRANSLATE.gs' });
  assert.match(bloggerI18nGs, /function mnI18nRunBatch/);
  assert.match(bloggerI18nGs, /function mnI18nProcessPosts_/);
  assert.match(bloggerI18nGs, /function mnI18nProcessPages_/);
  assert.match(bloggerI18nGs, /rel="alternate" hreflang="/);
  assert.match(bloggerI18nGs, /MN-I18N-PAGE:/);

  // Internal staff theme: Blogger no-code skin/layout + strict search engine & AI crawler blocking
  assert.match(staffTheme, /data-portal-mode=['"]staff['"]/);
  assert.match(staffTheme, /MN_BACKEND2_API_URL/);
  assert.match(staffTheme, /<Variable\s+name="brand\.primary"/);
  assert.match(staffTheme, /noindex,\s*nofollow/);
  assert.match(staffTheme, /name="GPTBot"/);
  assert.match(staffTheme, /name="ClaudeBot"/);
  assert.match(staffTheme, /name="PerplexityBot"/);

  // Portal optimizations, double-submit protection & KiotViet-inspired POS workspace
  assert.match(portalJs, /dataset\.submitting/);
  assert.match(portalJs, /dataset\.busy/);
  assert.match(portalJs, /dataset\.idemKey/);
  assert.match(portalJs, /Promise\.allSettled/);
  assert.match(portalJs, /mnCatalogQuoteOrder/);
  assert.match(portalJs, /mnCatalogGetAdminWorkspace/);
  assert.match(portalJs, /mnInventoryGetStaffWorkspace/);
  assert.match(portalJs, /mnDeliveryListStaffResources/);
  assert.match(portalJs, /mnFinanceGetStaffWorkspace/);
  assert.match(portalJs, /mnPromotionGetAdminWorkspace/);
  assert.match(portalJs, /mnAuthListStaff/);
  assert.match(portalJs, /mn_staff_pos_tabs_v1/);
  assert.match(portalJs, /mn_staff_pos_presets_v1/);
  assert.match(portalJs, /exportCsvFile/);
  assert.match(portalJs, /parseBulkPairs/);
  assert.match(portalJs, /renderStaffOverviewTab/);
  assert.match(portalJs, /switch-portal-mode/);
  assert.match(portalJs, /allowExpired/);
  assert.match(customerTheme, /topbarFreeShip/);
  assert.match(customerTheme, /scroll-margin-top/);

  const portalCss = fs.readFileSync(path.join(ROOT, 'assets', 'mn-platform', 'mn-portal.css'), 'utf8');
  assert.match(portalCss, /\.mn-pos-workspace/);
  assert.match(portalCss, /\.mn-modal-backdrop/);
  assert.match(portalCss, /\.mn-kpi-strip/);
  assert.match(portalCss, /\.mn-bulk-bar/);

  // Schema-to-UI alignment guards: Promotion window_type enum, ZoneMap upsert/delete, full Product & Category schemas
  assert.doesNotMatch(portalJs, /name="window_type"\s+value="PRIMARY"/);
  assert.match(portalJs, /value="ORDER".*value="PAYMENT".*value="DELIVERY"/);
  assert.match(portalJs, /parseBulkCategories/);
  assert.match(portalJs, /name="parent_category_id"/);
  assert.match(portalJs, /name="carton_quantity"/);
  assert.match(portalJs, /name="max_quantity"/);
  assert.match(portalJs, /cat-zone-remove/);
  assert.match(portalJs, /fragile_handling_note/);

  // Atomic bulk ops + Google Drive Media upload, normalizer & manifest guards
  assert.match(portalJs, /mnCatalogBulkUpsert/);
  assert.match(portalJs, /mnCrmBulkCreateCustomers/);
  assert.match(portalJs, /mnMediaList/);
  assert.match(portalJs, /mnMediaSaveDriveAsset/);
  assert.match(portalJs, /mnMediaBindToEntity/);
  assert.match(portalJs, /mnMediaExportManifest/);
  assert.match(portalJs, /compressImageToWebp/);
  assert.match(portalJs, /uploadDriveMediaAsset/);
  assert.match(portalJs, /fastImageUrl/);
  assert.match(portalCss, /\.mn-media-grid/);
  assert.match(portalCss, /\.mn-dropzone/);
  assert.match(customerTheme, /lh3\.googleusercontent\.com/);
  assert.match(customerTheme, /function fastImgUrl/);
  assert.match(customerTheme, /function extractDriveId/);

  // SWR instant tab switching, prefetching & complete Import/Export UI guards
  assert.match(portalJs, /FRESH_TTL_MS/);
  assert.match(portalJs, /STALE_TTL_MS/);
  assert.match(portalJs, /function coalescedFetch/);
  assert.match(portalJs, /function scheduleStaffPrefetch/);
  assert.match(portalJs, /function scheduleCustomerPrefetch/);
  assert.match(portalJs, /function onTabIntent/);
  assert.match(portalJs, /force-refresh-tab/);
  assert.match(portalJs, /download-import-template/);
  assert.match(portalJs, /cat-bulk-unit-modal/);
  assert.match(portalJs, /cat-export-categories-csv/);
  assert.match(portalJs, /cat-export-units-csv/);
  assert.match(portalJs, /inv-export-receipts-csv/);
  assert.match(portalJs, /inv-export-movements-csv/);
  assert.match(portalJs, /mn-bulk-file-load/);
  assert.match(portalCss, /\.mn-sync-bar/);
  assert.match(portalCss, /\.mn-sync-pill/);
  assert.match(portalCss, /\.mn-io-toolbar/);
  assert.match(portalJs, /summarizeBulkSkipped/);
  assert.match(customerTheme, /mn_public_storefront_v4:/);
  assert.match(customerTheme, /function buildStorefrontSig/);
  assert.match(customerTheme, /mn_sf_dirty_v1/);
  assert.match(customerTheme, /id="mn-cat-filter-desc"/);
  assert.match(customerTheme, /id="mn-modal-units"/);
  assert.match(portalJs, /async function softRefreshStaff/);
  assert.match(portalJs, /async function softRefreshCustomer/);
  assert.match(portalJs, /mnCatalogSetupProductPackaging/);
  assert.match(portalJs, /mnCatalogSaveCustomerUnitPref/);
  assert.match(portalJs, /mnCatalogGetCustomerUnitPreference/);
  assert.match(portalJs, /Mô tả danh mục/);
  assert.match(portalCss, /\.mn-unit-pills/);
  assert.match(portalCss, /\.mn-unit-pref-bar/);
  assert.match(portalCss, /\.mn-cat-desc-banner/);
  assert.match(customerTheme, /LotusGlassVN/);
  assert.match(customerTheme, /renderSearchFilter/);
  assert.match(customerTheme, /getDescendantCatIds/);
  assert.doesNotMatch(customerTheme, /id="mn-modal-img"\s+src=""/);

  // Full-schema UI coverage & B2B/B2C storefront features
  assert.match(customerTheme, /id="mn-sf-toolbar"/);
  assert.match(customerTheme, /id="mn-compare-modal"/);
  assert.match(customerTheme, /id="mn-modal-tiers"/);
  assert.match(customerTheme, /id="mn-modal-thumbs"/);
  assert.match(customerTheme, /mn-flt-vat/);
  assert.match(customerTheme, /mn-flt-carton/);
  assert.match(portalJs, /inv-receipt-detail-modal/);
  assert.match(portalJs, /cust-prod-detail/);
  assert.match(portalJs, /cust-copy-cart/);
  assert.match(portalJs, /copy-staff-order/);
  assert.match(portalJs, /pos-copy-summary/);
  assert.match(portalJs, /tierRules/);
  assert.match(portalJs, /loyaltyPrograms/);
  assert.match(portalJs, /ruleProducts/);
  assert.match(portalJs, /stackingRules/);
  assert.match(portalJs, /audienceRules/);
  assert.match(portalCss, /\.mn-badge-tier/);
  assert.match(portalCss, /\.mn-json-pre/);
  assert.match(portalCss, /\.mn-proof-thumb/);
  assert.match(portalCss, /\.mn-sk-card/);
  assert.match(portalCss, /\.mn-notif-unread/);

  // New storefront & full business/ops UI controls
  assert.match(customerTheme, /id="mn-cart-drawer"/);
  assert.match(customerTheme, /id="mn-recent-sec"/);
  assert.match(customerTheme, /id="mn-search-product-hits"/);
  assert.match(customerTheme, /data-mn-act="toggle-wish"/);
  assert.match(portalJs, /data-staff="operations"/);
  assert.match(portalJs, /mnKvGetWorkspace/);
  assert.match(portalJs, /mnOpsGetWorkspace/);
  assert.match(portalJs, /mnInventoryCreateInboundReservation/);
  assert.match(portalJs, /cust-reorder/);
  assert.match(portalJs, /cust-bulk-sku-add/);
  assert.match(portalJs, /COUNTER_PICKUP/);
  assert.match(customerTheme, /mn-drawer-unit-select/);
  assert.match(portalJs, /data-form="guest-checkout"/);
  assert.match(portalJs, /data-action="gps-fill-form"/);
  assert.match(portalJs, /mnBackend2ReverseGeocode/);
  assert.match(portalJs, /mnBackend2QuoteGuestOrder/);
  assert.match(portalJs, /mnBackend2PlaceGuestOrder/);
  assert.match(portalJs, /inv\.kvSourceItems/);
  assert.doesNotMatch(portalJs, /ws\.kvSourceItems/);
  assert.match(portalJs, /tab\.quoteError/);

  // Debt Handover & Sales Collection Tracking UI + CSS guards
  const requiredDebtActions = [
    'mnDebtHandoverGetWorkspace',
    'mnDebtHandoverCreateBatch',
    'mnDebtHandoverRespond',
    'mnDebtHandoverLogFollowUp',
    'mnDebtHandoverSubmitCollection',
    'mnDebtHandoverConfirmCollection',
    'mnDebtHandoverReconcileSlip',
    'mnDebtHandoverManageBatch'
  ];
  for (const act of requiredDebtActions) {
    assert.ok(portalJs.includes(act), 'Missing Debt Handover action in mn-portal.js: ' + act);
  }
  assert.match(portalJs, /data-staff="debt-handover"/);
  assert.match(portalJs, /buildDebtHandoverPrintHtml/);
  assert.match(portalJs, /buildZaloDebtReminderText/);
  assert.match(portalJs, /parseBulkDebtHandoverSlips/);
  assert.match(portalJs, /debt-view-mode/);
  assert.match(portalJs, /debt-accept-selected/);
  assert.match(portalJs, /debt-due-modal/);
  assert.match(portalJs, /debt-claim-from-order/);
  assert.match(portalJs, /debt-handover-from-order/);
  assert.match(portalJs, /ops-open-debt-notif/);
  assert.match(portalJs, /data-target-file-id/);
  assert.match(portalJs, /mn-nav-debt-badge/);
  assert.match(portalJs, /applyDebtSlipDomSearch/);
  assert.match(portalCss, /\.mn-debt-alert-banner/);
  assert.match(portalCss, /\.mn-debt-timeline/);
  assert.match(portalCss, /\.mn-debt-progress/);
  assert.match(portalCss, /\.mn-debt-card/);
  assert.match(portalCss, /\.mn-debt-step-box/);
  assert.match(portalCss, /\.mn-debt-bulk-bar/);
  assert.match(portalCss, /\.mn-debt-source-tag/);

  // UI/UX Pro Max 3-layer Design Tokens, WCAG AA+, 1:1 Studio Glass & High-Density POS guards
  const tokensJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'mn-platform', 'mn-tokens.json'), 'utf8'));
  assert.ok(tokensJson.primitive && tokensJson.semantic && tokensJson.component);
  assert.equal(tokensJson.semantic.color['accent-strong'].$value, '#c2410c');
  assert.match(staffTheme, /Plus\+Jakarta\+Sans/);
  assert.match(customerTheme, /id="mn-live-status"/);
  assert.match(customerTheme, /function announceLiveStatus/);
  assert.match(portalCss, /--mn-z-modal:\s*50/);
  assert.doesNotMatch(portalCss, /z-index:\s*9999/);
  assert.match(portalCss, /\.mn-bullet-grid/);
  assert.match(portalCss, /\.mn-shell-staff\.is-compact/);
  assert.match(portalCss, /font-variant-numeric:\s*tabular-nums/);
  assert.match(portalJs, /function mnIcon/);
  assert.match(portalJs, /toggle-staff-density/);
  assert.match(portalJs, /aria-labelledby="mn-modal-title"/);

  // Live Browser Multi-Device Audit regression guards (PC 1440px, Tablet 768px, Mobile 375px)
  assert.doesNotMatch(customerTheme, /\bdisplayPrice\s*\(/);
  assert.match(customerTheme, /var sfReqSeq = 0/);
  assert.match(customerTheme, /\.mn-modal-sticky-cta/);
  assert.match(customerTheme, /data-mn-act="toggle-all-cats"/);
  assert.match(customerTheme, /function meaningfulUnitOptions/);
  assert.match(customerTheme, /function localizeUnitName/);
  assert.match(portalCss, /\.mn-cart-responsive-table/);
  assert.match(portalCss, /input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/);
  assert.match(portalJs, /mn-cart-responsive-table/);

  // Debt Quick-Entry, Multi-Photo Lightbox & Customer Debt Summary guards
  assert.match(portalJs, /debt-quick-entry-modal/);
  assert.match(portalJs, /debt-proof-gallery/);
  assert.match(portalJs, /debt-attach-proofs/);
  assert.match(portalJs, /debt-quick-create/);
  assert.match(portalJs, /data-debt-paste-zone="1"/);
  assert.match(portalJs, /NO_PROOF/);
  assert.match(portalJs, /renderDebtHandoverCustomersSubtab/);
  assert.match(portalJs, /proofFallbackUrl/);
  assert.match(portalCss, /\.mn-debt-dropzone/);
  assert.match(portalCss, /\.mn-debt-lightbox-img/);

  // Hybrid Debt Image Scanner UI & Pure Parser / Smart-Merge E2E against both uploaded image samples
  assert.match(portalJs, /debt-scan-modal/);
  assert.match(portalJs, /data-debt-scan-zone="1"/);
  assert.match(portalJs, /mnDebtHandoverScanImage/);
  assert.match(portalCss, /\.mn-debt-ocr-table/);

  const ocrSliceStart = portalJs.indexOf('/* ==================== DEBT OCR HELPERS (PURE / TESTABLE) ==================== */');
  const ocrSliceEnd = portalJs.indexOf('/* ==================== END DEBT OCR HELPERS ==================== */');
  assert.ok(ocrSliceStart > 0 && ocrSliceEnd > ocrSliceStart, 'Expected pure debt OCR helper block');
  const ocrFn = new Function(portalJs.slice(ocrSliceStart, ocrSliceEnd) + '\nreturn { normalizeDebtCodeKey, matchSalesUserByHint, parseDebtOcrDate, parseDebtOcrAmount, parseDebtOcrRows, mergeScannedDebtRows };')();

  // Sample 1: exact 9-row Excel handover list image
  const img1Text = [
    '3/12/2026\tTrần Dương\t67292\t2,770,200\tHiếu\t9/12/2026',
    '2/12/2026\tThu Ba\t67158\t592,173',
    '3/12/2026\tAnh Phi\t67293\t2,683,000',
    '4/12/2026\tThúy Hiệp Thành\t67432\t3,145,000',
    '7/12/2026\tKim Hồng\t67694\t2,523,095',
    '30/11/2026\tThúy Hiệp Thành\t66886\t3,145,000',
    '30/11/2026\tCH cô Bảy\t66887\t384,874',
    '7/12/2026\tCô Năm\t67691\t5,029,186',
    '7/12/2026\tThúy Hiệp Thành\t67705\t5,031,999'
  ].join('\n');
  const parsedTable = ocrFn.parseDebtOcrRows(img1Text, []);
  assert.equal(parsedTable.mode, 'HANDOVER_TABLE');
  assert.equal(parsedTable.rows.length, 9);
  assert.equal(parsedTable.salesNameHint, 'Hiếu');
  assert.equal(parsedTable.handoverDate, '2026-12-09');
  assert.equal(parsedTable.rows.reduce((s, r) => s + r.assigned_amount, 0), 25304527);
  assert.equal(ocrFn.matchSalesUserByHint([{ userId: 'u-hieu', fullName: 'Võ Quang Hiếu' }], parsedTable.salesNameHint), 'u-hieu');

  // Sample 2: exact KiotViet mobile order screenshot text
  const img2Text = [
    'DH067158',
    '02/12/2026 07:39',
    'Hoàn thành',
    'THU BA',
    '0908497406',
    'Cốc VTC 234-vuông lùn dập hộp carton',
    'VTC234TRONHT',
    '8,224.62 x 72\t592,173',
    'Tổng tiền hàng 72\t592,173',
    'Giảm giá\t0',
    'Khách cần trả\t592,173',
    'Khách đã trả\t592,173',
    'Tiền mặt',
    'Người bán',
    'Võ Quang Hiếu',
    'Chi nhánh',
    'MN_PPTANSAIGON'
  ].join('\n');
  const parsedOrder = ocrFn.parseDebtOcrRows(img2Text, []);
  assert.equal(parsedOrder.mode, 'KIOTVIET_ORDER');
  assert.equal(parsedOrder.rows.length, 1);
  assert.equal(parsedOrder.rows[0].slip_code, 'DH067158');
  assert.equal(parsedOrder.rows[0].slip_date, '2026-12-02');
  assert.equal(parsedOrder.rows[0].customer_name, 'THU BA');
  assert.equal(parsedOrder.rows[0].customer_phone, '0908497406');
  assert.equal(parsedOrder.rows[0].assigned_amount, 592173);
  assert.match(parsedOrder.rows[0].notes, /VTC234TRONHT/);
  assert.equal(parsedOrder.salesNameHint, 'Võ Quang Hiếu');

  // Smart merge: KiotViet screenshot DH067158 enriches row 67158 without duplicating!
  const merged = ocrFn.mergeScannedDebtRows(parsedTable.rows, parsedOrder.rows, { fileId: 'MED-KV-67158', url: 'https://lh3.googleusercontent.com/d/1KvOrderImg00001=w1200' }, false);
  assert.equal(merged.rows.length, 9);
  assert.equal(merged.mergedCount, 1);
  assert.equal(merged.addedCount, 0);
  const row67158 = merged.rows.find(r => ocrFn.normalizeDebtCodeKey(r.slip_code) === '67158');
  assert.equal(row67158.customer_phone, '0908497406');
  assert.equal(row67158.proof_file_id, 'MED-KV-67158');
  assert.match(row67158.notes, /VTC234TRONHT/);

  // Debt pagination & large customer list guards
  assert.match(portalJs, /debt-page-go/);
  assert.match(portalJs, /debt-server-search/);
  assert.match(portalJs, /debt-cust-more/);
  assert.match(portalJs, /isServerPaged/);
});

test('Spreadsheet parser, all 9 CSV import templates, and round-trip CSV/Excel parsing work reliably', () => {
  const portalJs = fs.readFileSync(path.join(ROOT, 'assets', 'mn-platform', 'mn-portal.js'), 'utf8');
  const sliceBetween = (startMarker, endMarker) => {
    const a = portalJs.indexOf(startMarker);
    const b = portalJs.indexOf(endMarker, a);
    assert.ok(a >= 0 && b > a, 'Missing marker range: ' + startMarker + ' .. ' + endMarker);
    return portalJs.slice(a, b);
  };
  const snippet = [
    sliceBetween('function extractDriveId(raw)', 'function readFileAsDataUrl(file)'),
    sliceBetween('const IMPORT_TEMPLATES = {', 'function exportCsvFile('),
    sliceBetween('function parseSpreadsheetNumber(v)', 'function openCatalogBulkCategoryModal()')
  ].join('\n');

  const ctx = {};
  vm.runInNewContext(snippet + '\nthis.__out = { IMPORT_TEMPLATES, parseSpreadsheetMatrix, parseBulkCategories, parseBulkUnits, parseBulkProducts, parseBulkPrices, parseBulkCustomers, parseBulkReceiptLines, parseBulkDebtHandoverSlips };', ctx);
  const api = ctx.__out;

  const expectedTemplates = ['categories', 'units', 'products', 'prices', 'customers', 'receipts', 'media', 'pos_items', 'debt_handover'];
  for (const key of expectedTemplates) {
    const tpl = api.IMPORT_TEMPLATES[key];
    assert.ok(tpl && tpl.filename.endsWith('.csv'), 'Invalid template for ' + key);
    assert.ok(Array.isArray(tpl.headers) && tpl.headers.length >= 2);
    assert.ok(Array.isArray(tpl.rows) && tpl.rows.length >= 2);
  }

  const toCsv = (headers, rows) => {
    const escCell = v => {
      const s = String(v == null ? '' : v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '\uFEFF' + [headers, ...rows].map(r => r.map(escCell).join(',')).join('\r\n');
  };

  // Quoted commas, escaped quotes, Lotus boolean status
  const catCsv = toCsv(api.IMPORT_TEMPLATES.categories.headers, [
    ['CTG-001', 'Đồ Uống, Gia Dụng', 'NULL', 'Mô tả "cao cấp", trong suốt', 'https://drive.google.com/file/d/1DriveFileIdMau0001/view', 1, 'TRUE'],
    ['CTG-002', 'Ly Đá', 'CTG-001', 'Ngừng tạm', '', 2, 'FALSE']
  ]);
  const cats = api.parseBulkCategories(catCsv);
  assert.equal(cats.length, 2);
  assert.equal(cats[0].name, 'Đồ Uống, Gia Dụng');
  assert.equal(cats[0].description, 'Mô tả "cao cấp", trong suốt');
  assert.equal(cats[0].status, 'ACTIVE');
  assert.equal(cats[0].parentCode, '');
  assert.match(cats[0].imageUrl, /lh3\.googleusercontent\.com\/d\/1DriveFileIdMau0001/);
  assert.equal(cats[1].status, 'INACTIVE');
  assert.equal(cats[1].parentCode, 'CTG-001');

  const units = api.parseBulkUnits(toCsv(api.IMPORT_TEMPLATES.units.headers, api.IMPORT_TEMPLATES.units.rows));
  assert.equal(units.length, 3);
  assert.equal(units[0].unit_code, 'BO');

  const prods = api.parseBulkProducts(toCsv(api.IMPORT_TEMPLATES.products.headers, api.IMPORT_TEMPLATES.products.rows));
  assert.equal(prods.length, 4);
  assert.equal(prods[0].sku, 'VTC223-1');
  assert.equal(prods[0].unit_price, 87000);
  assert.equal(prods[0].length_mm, 77);
  assert.equal(prods[0].height_mm, 93);
  assert.equal(prods[0].is_featured, true);
  assert.equal(prods[2].is_featured, false);

  const prices = api.parseBulkPrices(toCsv(api.IMPORT_TEMPLATES.prices.headers, [
    ['VTC223-1', '87,000', 1, 9, 'PL-RETAIL', 'BO', 'Bộ 6 cốc Lotus VTC223, loại 1', '2026-01-01T00:00:00Z', '', 'ACTIVE'],
    ['VTC-BAD-ROW', '', 1, '', 'PL-RETAIL']
  ]));
  assert.equal(prices.length, 1);
  assert.equal(prices[0].unit_price, 87000);
  assert.equal(prices[0].price_list_code, 'PL-RETAIL');
  assert.equal(prices[0].unit_code, 'BO');
  assert.equal(prices[0].valid_from, '2026-01-01T00:00:00Z');

  const custs = api.parseBulkCustomers(toCsv(api.IMPORT_TEMPLATES.customers.headers, api.IMPORT_TEMPLATES.customers.rows));
  assert.equal(custs.length, 2);
  assert.equal(custs[0].ward, 'Phường Bến Nghé');
  assert.equal(custs[0].notes, 'Giao giờ hành chính, thang máy hàng');

  const rcv = api.parseBulkReceiptLines(toCsv(api.IMPORT_TEMPLATES.receipts.headers, api.IMPORT_TEMPLATES.receipts.rows));
  assert.equal(rcv.length, 2);
  assert.equal(rcv[1].quantity_expected, 10);
  assert.equal(rcv[1].quantity_received, 9);
  assert.equal(rcv[1].quantity_damaged, 1);

  // Debt handover template (10 columns) AND legacy KV Debt paste format (6 columns)
  const dhStd = api.parseBulkDebtHandoverSlips(toCsv(api.IMPORT_TEMPLATES.debt_handover.headers, api.IMPORT_TEMPLATES.debt_handover.rows));
  assert.equal(dhStd.length, 2);
  assert.equal(dhStd[0].slip_code, 'PN-2026-001');
  assert.equal(dhStd[0].assigned_amount, 3500000);
  assert.equal(dhStd[1].customer_phone, '0912345678');

  const dhLegacy = api.parseBulkDebtHandoverSlips('05/12/2026 | Cửa hàng Hoa Sen | HD-LEGACY-09 | 2.450.000 | Tài xế Tuấn | 06/12/2026');
  assert.equal(dhLegacy.length, 1);
  assert.equal(dhLegacy[0].slip_code, 'HD-LEGACY-09');
  assert.equal(dhLegacy[0].customer_name, 'Cửa hàng Hoa Sen');
  assert.equal(dhLegacy[0].assigned_amount, 2450000);
  assert.equal(dhLegacy[0].deliverer_name, 'Tài xế Tuấn');
});
