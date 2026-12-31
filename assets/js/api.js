/**
 * 🌸 LOTUS GLASS - API FUNCTIONS
 * Direct connection to lotus-glass-api.gs
 * No CORS issues in standalone HTML pages
 */

// ====================== CONFIGURATION ======================
const LOTUS_API = {
    BASE_URL: 'https://mylotusapiproxy.hieuvq-viettiep.workers.dev/',
    TIMEOUT: 10000, // 10 seconds
    RETRY_ATTEMPTS: 3,
    RETRY_DELAY: 1000 // 1 second
};

// ====================== API FUNCTIONS ======================

/**
 * Make API call to Google Apps Script
 * @param {string} action - API action
 * @param {Object} params - Parameters
 * @param {Object} options - Request options
 * @returns {Promise<Object>} API response
 */
async function apiCall(action, params = {}, options = {}) {
    const url = new URL(LOTUS_API.BASE_URL);
    
    // Add action and parameters to URL
    url.searchParams.set('action', action);
    Object.keys(params).forEach(key => {
        if (params[key] !== undefined && params[key] !== null) {
            url.searchParams.set(key, params[key]);
        }
    });
    
    const requestOptions = {
        method: options.method || 'GET',
        headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            ...options.headers
        },
        ...options
    };
    
    // Add body for POST requests
    if (options.method === 'POST' && options.body) {
        requestOptions.body = JSON.stringify(options.body);
    }
    
    console.log(`🔄 API Call: ${action}`, params);
    
    try {
        const response = await fetch(url.toString(), requestOptions);
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log(`✅ API Success: ${action}`, data);
        return data;
        
    } catch (error) {
        console.error(`❌ API Error: ${action}`, error);
        throw error;
    }
}

/**
 * API call with retry logic
 * @param {string} action - API action
 * @param {Object} params - Parameters
 * @param {Object} options - Request options
 * @returns {Promise<Object>} API response
 */
async function apiCallWithRetry(action, params = {}, options = {}) {
    let lastError;
    const method = String(options.method || 'GET').toUpperCase();
    // Never blindly replay a write request: the server may have committed it
    // even when the browser did not receive the response. POST reads such as
    // mnAuthMe are explicitly safe to retry; other POST actions run once.
    const retrySafe = method === 'GET' || method === 'HEAD' || action === 'mnAuthMe';
    const maxAttempts = retrySafe ? LOTUS_API.RETRY_ATTEMPTS : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await apiCall(action, params, options);
        } catch (error) {
            lastError = error;
            console.warn(`⚠️ API attempt ${attempt} failed:`, error.message);

            if (attempt < maxAttempts) {
                await new Promise(resolve => setTimeout(resolve, LOTUS_API.RETRY_DELAY * attempt));
            }
        }
    }

    throw lastError;
}

// ====================== PRODUCT API ======================
// ====================== PRODUCT API ======================

/**
 * Get featured products
 * @param {number} limit - Number of products to fetch
 * @returns {Promise<Object>} Featured products
 */
async function getFeaturedProducts(limit = 8) {
    return await apiCallWithRetry('getFeaturedProducts', { limit });
}

/**
 * Get all products with pagination
 * @param {Object} params - Query parameters
 * @returns {Promise<Object>} Products with pagination
 */
async function getProducts(params = {}) {
    const defaultParams = {
        page: 1,
        limit: 12,
        category: '',
        search: '',
        sortBy: 'ThuTuHienThi',
        sortOrder: 'ASC'
    };
    
    return await apiCallWithRetry('getProducts', { ...defaultParams, ...params });
}

/**
 * Get single product by ID
 * @param {string} productId - Product ID
 * @returns {Promise<Object>} Product details
 */
async function getProduct(productId) {
    return await apiCallWithRetry('getProduct', { id: productId });
}

/**
 * Search products
 * @param {string} query - Search query
 * @param {Object} params - Additional parameters
 * @returns {Promise<Object>} Search results
 */
async function searchProducts(query, params = {}) {
    return await getProducts({ ...params, search: query });
}

// ====================== CATEGORY API ======================

/**
 * Get all categories
 * @returns {Promise<Object>} Categories list
 */
async function getCategories() {
    return await apiCallWithRetry('getCategories');
}

// ====================== CONFIGURATION API ======================

/**
 * Get site configuration
 * @returns {Promise<Object>} Site config
 */
async function getSiteConfig() {
    return await apiCallWithRetry('getConfig');
}

// ====================== ORDER API ======================

/**
 * Create new order
 * @param {Object} orderData - Order information
 * @returns {Promise<Object>} Order creation result
 */
async function createOrder(orderData) {
    return await apiCallWithRetry('createOrder', {}, {
        method: 'POST',
        body: { action: 'createOrder', ...orderData }
    });
}

/**
 * Get order by ID
 * @param {string} orderId - Order ID
 * @returns {Promise<Object>} Order details
 */
async function getOrder(orderId) {
    return await apiCallWithRetry('getOrder', { id: orderId });
}

// ====================== BACKEND 2 TRANSPORT ======================
// Separate TEST endpoint; legacy Worker is reserved for frozen KV Debt calls.
/**
 * Backend 2 has an independent endpoint. Configure
 * window.MN_BACKEND2_API_URL with the TEST Worker URL before enabling the portal.
 * It intentionally never falls back to the legacy KV Debt Worker.
 */
const MN_BACKEND2_API = Object.freeze({
    get baseUrl() {
        return String(window.MN_BACKEND2_API_URL || '').trim();
    },
    timeoutMs: 28000
});

async function mnBackend2Call(action, payload = {}) {
    const baseUrl = MN_BACKEND2_API.baseUrl;
    if (!baseUrl) {
        const err = new Error('Backend 2 chưa được cấu hình. Hãy thiết lập MN_BACKEND2_API_URL trỏ tới TEST Worker trước khi sử dụng.');
        err.code = 'NOT_CONFIGURED';
        throw err;
    }
    let url;
    try { url = new URL(baseUrl); }
    catch (_) {
        const err = new Error('MN_BACKEND2_API_URL không phải URL hợp lệ.');
        err.code = 'INVALID_ENDPOINT';
        throw err;
    }
    if (url.protocol !== 'https:') {
        const err = new Error('Backend 2 endpoint phải sử dụng HTTPS.');
        err.code = 'INSECURE_ENDPOINT';
        throw err;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MN_BACKEND2_API.timeoutMs);
    try {
        const response = await fetch(url.toString(), {
            method: 'POST',
            mode: 'cors',
            credentials: 'omit',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...payload, action }),
            signal: controller.signal
        });
        const raw = await response.text();
        let result;
        try { result = JSON.parse(raw); }
        catch (_) {
            const err = new Error('Backend 2 trả về dữ liệu không phải JSON. Kiểm tra Worker/CORS và URL triển khai TEST.');
            err.code = 'INVALID_RESPONSE';
            err.status = response.status;
            throw err;
        }
        if (!response.ok || !result || result.success === false) {
            const err = new Error((result && (result.message || result.error)) || ('Backend 2 HTTP ' + response.status));
            err.code = (result && (result.code || result.error)) || ('HTTP_' + response.status);
            err.requestId = result && result.requestId ? result.requestId : (response.headers && response.headers.get('X-Request-Id')) || '';
            err.status = response.status;
            throw err;
        }
        return result;
    } catch (error) {
        if (error && error.name === 'AbortError') {
            const timeoutErr = new Error('Backend 2 phản hồi quá thời gian chờ.');
            timeoutErr.code = 'TIMEOUT';
            throw timeoutErr;
        }
        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

async function mnBackend2Health() {
    const baseUrl = MN_BACKEND2_API.baseUrl;
    if (!baseUrl) throw new Error('Chưa cấu hình MN_BACKEND2_API_URL.');
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:') throw new Error('Backend 2 endpoint phải sử dụng HTTPS.');
    url.searchParams.set('action', 'health');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MN_BACKEND2_API.timeoutMs);
    try {
        const response = await fetch(url.toString(), {
            method: 'GET',
            mode: 'cors',
            credentials: 'omit',
            cache: 'no-store',
            signal: controller.signal
        });
        const result = await response.json();
        if (!response.ok || !result || result.backend !== 'BACKEND_2' || result.status !== 'READY') {
            throw new Error('Endpoint chưa xác nhận là Backend 2 READY.');
        }
        return result;
    } catch (error) {
        if (error && error.name === 'AbortError') throw new Error('Backend 2 health check quá thời gian chờ.');
        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

async function mnBackend2PublicStorefront() {
    return mnBackend2Call('mnPublicStorefront', {});
}

async function mnBackend2ReverseGeocode(latitude, longitude) {
    return mnBackend2Call('mnPublicReverseGeocode', { input: { latitude, longitude } });
}

async function mnBackend2QuoteGuestOrder(input = {}) {
    return mnBackend2Call('mnPublicQuoteGuestOrder', { input });
}

async function mnBackend2PlaceGuestOrder(input = {}) {
    return mnBackend2Call('mnPublicPlaceGuestOrder', { input });
}

// ====================== CUSTOMER API ======================
const MN_CUSTOMER_SESSION_KEY = 'mn_customer_session_v1';
const MN_STAFF_SESSION_KEY = 'mn_staff_session_v1';

function saveStaffSession_(result) {
    if (result && result.success && result.sessionToken) localStorage.setItem(MN_STAFF_SESSION_KEY, result.sessionToken);
    return result;
}
function clearStaffSession_() { localStorage.removeItem(MN_STAFF_SESSION_KEY); }

async function loginStaff(phone, password) {
    const result = await mnBackend2Call('mnAuthStaffLogin', { phone, password });
    if (!result || !result.success || !result.user || !['STAFF','ADMIN'].includes(result.user.userType)) {
        throw new Error((result && (result.error || result.message)) || 'Đăng nhập nhân viên chưa thành công.');
    }
    return saveStaffSession_(result);
}

async function getCurrentStaffSession() {
    const sessionToken = localStorage.getItem(MN_STAFF_SESSION_KEY);
    if (!sessionToken) return {success:true,authenticated:false};
    try {
        const result = await mnBackend2Call('mnAuthMe', { sessionToken });
        if (!result || !result.authenticated || !result.user || !['STAFF','ADMIN'].includes(result.user.userType)) {
            clearStaffSession_();
            return {success:true,authenticated:false};
        }
        return result;
    } catch (error) { clearStaffSession_(); throw error; }
}

async function logoutStaff() {
    const sessionToken = localStorage.getItem(MN_STAFF_SESSION_KEY);
    try { if (sessionToken) await mnBackend2Call('mnAuthLogout', { sessionToken }); }
    finally { clearStaffSession_(); }
}

async function mnBackend2StaffRequest(action, payload = {}) {
    const sessionToken = localStorage.getItem(MN_STAFF_SESSION_KEY);
    if (!sessionToken) throw new Error('Vui lòng đăng nhập tài khoản nhân viên/Admin.');
    const result = await mnBackend2Call(action, { ...payload, sessionToken });
    if (!result || result.success === false) throw new Error((result && (result.error || result.message)) || 'Yêu cầu chưa thành công.');
    return result;
}

async function createStaffUser(staff = {}) {
    return mnBackend2StaffRequest('mnAuthCreateStaff', { input: staff });
}
async function assignStaffRole(userId, roleCode, reason) {
    return mnBackend2StaffRequest('mnAuthzAssignRole', { userId, roleCode, reason });
}
async function revokeStaffRole(userId, roleCode, reason) {
    return mnBackend2StaffRequest('mnAuthzRevokeRole', { userId, roleCode, reason });
}
async function listStaffOrders(filters = {}) {
    return mnBackend2StaffRequest('mnOrderList', { filters });
}
async function getStaffOrder(orderId) {
    return mnBackend2StaffRequest('mnOrderGetDetail', { orderId });
}
async function confirmStaffOrder(orderId, reason = '') {
    return mnBackend2StaffRequest('mnOrderConfirm', { orderId, reason });
}
async function cancelStaffOrder(orderId, reason) {
    return mnBackend2StaffRequest('mnOrderCancel', { orderId, reason });
}
async function listStaffShipments() {
    return mnBackend2StaffRequest('mnDeliveryListMyShipments');
}
async function getStaffShipment(shipmentId) {
    return mnBackend2StaffRequest('mnDeliveryGetShipment', { shipmentId });
}
async function listStaffWarehouses() {
    return mnBackend2StaffRequest('mnInventoryListWarehouses');
}

function saveCustomerSession_(result) {
    if (result && result.success && result.sessionToken) localStorage.setItem(MN_CUSTOMER_SESSION_KEY, result.sessionToken);
    return result;
}
function clearCustomerSession_() { localStorage.removeItem(MN_CUSTOMER_SESSION_KEY); }

async function registerCustomer(customerData = {}) {
    const result = await mnBackend2Call('mnAuthRegister', {
        fullName:customerData.name || customerData.fullName || '',
        phone:customerData.phone || '', email:customerData.email || '', password:customerData.password || ''
    });
    if (!result || !result.success) throw new Error((result && (result.error || result.message)) || 'Đăng ký chưa thành công.');
    return saveCustomerSession_(result);
}

async function loginCustomer(phone, password) {
    const result = await mnBackend2Call('mnAuthLogin', { phone, password });
    if (!result || !result.success) throw new Error((result && (result.error || result.message)) || 'Đăng nhập chưa thành công.');
    return saveCustomerSession_(result);
}

async function getCurrentCustomerSession() {
    const sessionToken = localStorage.getItem(MN_CUSTOMER_SESSION_KEY);
    if (!sessionToken) return {success:true,authenticated:false};
    try {
        const result = await mnBackend2Call('mnAuthMe', { sessionToken });
        if (!result || !result.authenticated) clearCustomerSession_();
        return result;
    } catch (error) { clearCustomerSession_(); throw error; }
}

async function logoutCustomer() {
    const sessionToken = localStorage.getItem(MN_CUSTOMER_SESSION_KEY);
    try { if (sessionToken) await mnBackend2Call('mnAuthLogout', { sessionToken }); }
    finally { clearCustomerSession_(); }
}

/** Customer business requests always derive identity from the server-side session. */
async function mnBackend2Request(action, payload = {}) {
    const sessionToken = localStorage.getItem(MN_CUSTOMER_SESSION_KEY);
    if (!sessionToken) throw new Error('Vui lòng đăng nhập để tiếp tục.');
    const result = await mnBackend2Call(action, { ...payload, sessionToken });
    if (!result || result.success === false) throw new Error((result && (result.error || result.message)) || 'Yêu cầu chưa thành công.');
    return result;
}

async function updateCustomerProfile(profile = {}) {
    return mnBackend2Request('mnAuthUpdateProfile', { input: profile });
}
async function addCustomerAddress(address = {}) {
    return mnBackend2Request('mnCrmAddCustomerAddress', { input: address });
}
async function listCustomerAddresses() {
    return mnBackend2Request('mnCrmListCustomerAddresses');
}
async function setDefaultCustomerAddress(addressId) {
    return mnBackend2Request('mnCrmSetDefaultCustomerAddress', { addressId });
}
async function createInternalOrderDraft(orderData = {}) {
    if (!orderData.idempotency_key) throw new Error('Thiếu idempotency_key cho đơn hàng.');
    return mnBackend2Request('mnOrderCreateDraft', { input: orderData });
}
async function listMyOrders(filters = {}) {
    return mnBackend2Request('mnOrderList', { filters });
}
async function getMyOrder(orderId) {
    return mnBackend2Request('mnOrderGetDetail', { orderId });
}
async function listMyShipments() {
    return mnBackend2Request('mnDeliveryListMyShipments');
}
async function getMyShipment(shipmentId) {
    return mnBackend2Request('mnDeliveryGetShipment', { shipmentId });
}
async function listCatalogProducts(filters = {}) {
    return mnBackend2Request('mnCatalogListProducts', { filters });
}
async function quoteProductPrice(input = {}) {
    return mnBackend2Request('mnCatalogQuotePrice', { input });
}
async function quoteProductTax(input = {}) {
    return mnBackend2Request('mnCatalogQuoteTax', { input });
}
async function quoteDeliveryFee(input = {}) {
    return mnBackend2Request('mnCatalogQuoteDeliveryFee', { input });
}
async function listCustomerCampaigns(filters = {}) {
    return mnBackend2Request('mnPromotionListCustomerCampaigns', { filters });
}
async function getMyLoyaltyBalance() {
    return mnBackend2Request('mnFinanceGetLoyaltyBalance', {});
}

// ====================== UTILITY FUNCTIONS ======================

/**
 * Format currency (VND)
 * @param {number} amount - Amount to format
 * @returns {string} Formatted currency
 */
function formatCurrency(amount) {
    return new Intl.NumberFormat('vi-VN', {
        style: 'currency',
        currency: 'VND'
    }).format(amount);
}

/**
 * Format date
 * @param {string|Date} date - Date to format
 * @returns {string} Formatted date
 */
function formatDate(date) {
    return new Intl.DateTimeFormat('vi-VN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    }).format(new Date(date));
}

/**
 * Show loading state
 * @param {HTMLElement} element - Element to show loading
 */
function showLoading(element) {
    if (element) {
        element.innerHTML = `
            <div class="text-center p-4">
                <div class="spinner-border text-primary" role="status">
                    <span class="visually-hidden">Đang tải...</span>
                </div>
                <p class="mt-2">Đang tải dữ liệu...</p>
            </div>
        `;
    }
}

/**
 * Show error message (XSS-safe DOM rendering)
 * @param {HTMLElement} element - Element to show error
 * @param {string} message - Error message
 */
function showError(element, message = 'Có lỗi xảy ra. Vui lòng thử lại.') {
    if (!element) return;
    element.textContent = '';
    const alert = document.createElement('div');
    alert.className = 'alert alert-danger text-center';
    alert.setAttribute('role', 'alert');

    const icon = document.createElement('i');
    icon.className = 'fas fa-exclamation-triangle me-2';
    alert.appendChild(icon);

    const text = document.createElement('span');
    text.textContent = String(message == null ? '' : message);
    alert.appendChild(text);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-outline-danger btn-sm mt-2 ms-2';
    btn.textContent = 'Thử lại';
    btn.addEventListener('click', () => location.reload());
    alert.appendChild(btn);

    element.appendChild(alert);
}

/**
 * Show success message (XSS-safe DOM rendering)
 * @param {string} message - Success message
 */
function showSuccess(message) {
    const toast = document.createElement('div');
    toast.className = 'toast-notification success';
    toast.setAttribute('role', 'status');

    const icon = document.createElement('i');
    icon.className = 'fas fa-check-circle me-2';
    toast.appendChild(icon);

    const text = document.createElement('span');
    text.textContent = String(message == null ? '' : message);
    toast.appendChild(text);

    document.body.appendChild(toast);

    setTimeout(() => {
        toast.remove();
    }, 3000);
}

/**
 * Get URL parameters
 * @returns {Object} URL parameters
 */
function getUrlParams() {
    const params = {};
    const urlParams = new URLSearchParams(window.location.search);
    
    for (const [key, value] of urlParams) {
        params[key] = value;
    }
    
    return params;
}

/**
 * Update URL without reload
 * @param {Object} params - Parameters to update
 */
function updateUrl(params) {
    const url = new URL(window.location);
    
    Object.keys(params).forEach(key => {
        if (params[key]) {
            url.searchParams.set(key, params[key]);
        } else {
            url.searchParams.delete(key);
        }
    });
    
    window.history.pushState({}, '', url);
}

// ====================== INITIALIZATION ======================

/**
 * Initialize API module.
 * Skips legacy storefront ping when running inside a Backend 2 portal page.
 */
function initializeAPI() {
    if (document.getElementById('mn-platform-root')) {
        return;
    }
    if (window.LOTUS_API_DISABLE_AUTO_PING === true) {
        return;
    }
    getSiteConfig().catch(error => {
        console.warn('Legacy API connection check failed:', error && error.message ? error.message : error);
    });
}

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeAPI);
} else {
    initializeAPI();
}