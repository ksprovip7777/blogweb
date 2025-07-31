 <script>
        // API Configuration
        // Note: Make sure to replace this with your actual Google Apps Script deployment URL.
        const API_BASE_URL = 'https://script.google.com/macros/s/AKfycbzKMKloNLg4AzzqCc4CPPXhCALge38LprQKeM242qDicVf8fflpRslAGKWbFb8uOlGBYA/exec';

        // Global state
        let currentPage = 1;
        let currentCategory = '';
        let currentSort = '';
        let searchQuery = '';
        let isLoading = false;
        let hasMoreProducts = true;
        let featuredFilter = false;
        let newFilter = false;
        
        // Cart state
        let cart = [];
        
        // Current product for modal
        let currentProduct = {};
        
        // Initialize app
        document.addEventListener('DOMContentLoaded', function() {
            initializeApp();
        });

        function initializeApp() {
            // Load cart from localStorage
            const savedCart = localStorage.getItem('lotus_cart');
            if (savedCart) {
                cart = JSON.parse(savedCart);
                updateCartUI();
            }
            
            // Setup infinite scroll
            setupInfiniteScroll();
            
            // Setup event listeners
            setupEventListeners();
            
            // Load content based on current page
            // We'll use a simple URL hash or query param system to handle pages
            const urlParams = new URLSearchParams(window.location.search);
            const page = urlParams.get('page') || 'home';
            showPage(page);
        }
        
        function setupEventListeners() {
            // Header dropdowns
            setupHeaderDropdowns();
            
            // Search functionality
            setupSearch();
            
            // Filters
            setupFilters();
            
            // Modal close on background click
            const modal = document.getElementById('product-modal');
            if (modal) {
                modal.addEventListener('click', function(e) {
                    if (e.target === this) {
                        closeModal();
                    }
                });
                document.getElementById('modal-close-button').addEventListener('click', closeModal);
                document.getElementById('modal-qty-minus').addEventListener('click', () => changeQuantity(-1));
                document.getElementById('modal-qty-plus').addEventListener('click', () => changeQuantity(1));
                document.getElementById('add-to-cart-button').addEventListener('click', addToCart);
            }
            
            // Other buttons
            document.getElementById('view-cart-button')?.addEventListener('click', () => showPage('cart'));
            document.getElementById('checkout-button')?.addEventListener('click', () => showPage('checkout'));
            document.getElementById('cart-checkout-button')?.addEventListener('click', () => showPage('checkout'));
        }

        function setupHeaderDropdowns() {
            const dropdowns = ['site-menu-handle', 'site-search-handle', 'site-account-handle', 'site-cart-handle'];
            
            dropdowns.forEach(id => {
                const handle = document.getElementById(id);
                if (handle) {
                    handle.addEventListener('click', function(e) {
                        e.preventDefault();
                        e.stopPropagation();
                        toggleDropdown(id);
                    });
                }
            });
            
            // Close dropdowns when clicking outside
            document.addEventListener('click', function(e) {
                if (!e.target.closest('.header-action')) {
                    closeAllDropdowns();
                }
            });
        }

        function toggleDropdown(handleId) {
            const dropdowns = {
                'site-menu-handle': 'mobile-menu',
                'site-search-handle': 'search-dropdown', 
                'site-account-handle': 'account-dropdown',
                'site-cart-handle': 'cart-dropdown'
            };
            
            const dropdownId = dropdowns[handleId];
            const dropdown = document.getElementById(dropdownId);
            
            // Close other dropdowns
            Object.values(dropdowns).forEach(id => {
                const el = document.getElementById(id);
                if (el && id !== dropdownId) {
                    el.classList.remove('active');
                }
            });
            
            // Toggle current dropdown
            if (dropdown) {
                dropdown.classList.toggle('active');
            }
        }

        function closeAllDropdowns() {
            const dropdowns = ['mobile-menu', 'search-dropdown', 'account-dropdown', 'cart-dropdown'];
            dropdowns.forEach(id => {
                const el = document.getElementById(id);
                if (el) {
                    el.classList.remove('active');
                }
            });
        }

        function setupSearch() {
            const searchForm = document.getElementById('search-form');
            const searchInput = document.getElementById('search-input');
            const searchResults = document.getElementById('search-results');
            
            if (searchForm) {
                searchForm.addEventListener('submit', function(e) {
                    e.preventDefault();
                    const query = searchInput.value.trim();
                    if (query) {
                        searchQuery = query;
                        // Redirect to products page with search query
                        window.history.pushState({}, '', `?page=products&query=${encodeURIComponent(query)}`);
                        showPage('products');
                        closeAllDropdowns();
                    }
                });
            }
            
            // Real-time search suggestions
            if (searchInput) {
                let searchTimeout;
                searchInput.addEventListener('input', function() {
                    clearTimeout(searchTimeout);
                    const query = this.value.trim();
                    
                    if (query.length >= 2) {
                        searchTimeout = setTimeout(() => {
                            searchProducts(query);
                        }, 300);
                    } else {
                        searchResults.classList.add('hidden');
                    }
                });
            }
        }

        function setupFilters() {
            const sortSelect = document.getElementById('sort-select');
            const featuredCheckbox = document.getElementById('featured-filter');
            const newCheckbox = document.getElementById('new-filter');
            
            if (sortSelect) sortSelect.addEventListener('change', resetAndLoadProducts);
            if (featuredCheckbox) featuredCheckbox.addEventListener('change', resetAndLoadProducts);
            if (newCheckbox) newCheckbox.addEventListener('change', resetAndLoadProducts);
        }

        function setupInfiniteScroll() {
            const sentinel = document.getElementById('infinite-sentinel');
            if (!sentinel) return;
            
            const observer = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting && !isLoading && hasMoreProducts) {
                        loadMoreProducts();
                    }
                });
            }, {
                rootMargin: '100px'
            });
            
            observer.observe(sentinel);
        }

        // Page navigation
        function showPage(pageName) {
            const pages = ['home-page', 'products-page', 'about-page', 'blog-page', 'cart-page'];
            
            pages.forEach(page => {
                const element = document.getElementById(page);
                if (element) {
                    element.classList.add('hidden');
                }
            });
            
            const targetPage = document.getElementById(pageName + '-page');
            if (targetPage) {
                targetPage.classList.remove('hidden');
            }
            
            // Update navigation active states
            updateNavigation(pageName);
            
            // Load page-specific content
            switch (pageName) {
                case 'home':
                    loadHomePage();
                    break;
                case 'products':
                    loadProductsPage();
                    break;
                case 'about':
                    // About page is static
                    break;
                case 'blog':
                    // Blog page is static for now
                    break;
                case 'cart':
                    loadCartPage();
                    break;
            }
            
            // Close mobile menu
            closeAllDropdowns();
        }

        function updateNavigation(activePage) {
            const navLinks = document.querySelectorAll('nav a, .vertical-menu-list a');
            navLinks.forEach(link => {
                link.classList.remove('text-blue-600', 'font-bold');
                const linkPage = link.getAttribute('data-page');
                if (linkPage === activePage) {
                    link.classList.add('text-blue-600', 'font-bold');
                }
            });
        }

        // API calls
        async function apiCall(action, params = {}) {
            try {
                const url = new URL(API_BASE_URL);
                url.searchParams.append('action', action);
                
                Object.keys(params).forEach(key => {
                    if (params[key] !== null && params[key] !== undefined && params[key] !== '') {
                        url.searchParams.append(key, params[key]);
                    }
                });
                
                const response = await fetch(url);
                const data = await response.json();
                
                if (!data.success) {
                    console.error(`API Error (${action}):`, data.message || 'API call failed');
                    return { success: false, error: data.message || 'API call failed' };
                }
                
                return data;
            } catch (error) {
                console.error(`API Error (${action}):`, error);
                return { success: false, error: error.message };
            }
        }

        async function loadCategories() {
            try {
                const response = await apiCall('getCategories');
                if (response.success && response.data) {
                    return response.data.filter(cat => cat.TrangThai === true || cat.TrangThai === 'TRUE');
                }
                return [];
            } catch (error) {
                console.error('Error loading categories:', error);
                return [];
            }
        }

        async function loadProducts(params = {}) {
            try {
                const defaultParams = {
                    page: currentPage,
                    pageSize: 12,
                    category: currentCategory,
                    sort: currentSort,
                    query: searchQuery,
                    featured: featuredFilter ? 'true' : '',
                    new: newFilter ? 'true' : ''
                };
                
                const response = await apiCall('getProducts', { ...defaultParams, ...params });
                
                if (response.success && response.data) {
                    return response;
                }
                return { success: false, data: [], meta: {} };
            } catch (error) {
                console.error('Error loading products:', error);
                return { success: false, data: [], meta: {} };
            }
        }

        // Home page functions
        async function loadHomePage() {
            loadFeaturedProducts();
            loadNewProducts();
        }

        async function loadFeaturedProducts() {
            const container = document.getElementById('featured-products');
            if (!container) return;
            
            try {
                const response = await loadProducts({ 
                    featured: 'true', 
                    pageSize: 4,
                    page: 1 
                });
                
                if (response.success && response.data.length > 0) {
                    renderProducts(response.data, container);
                } else {
                    container.innerHTML = '<p class="text-center text-gray-500 col-span-full">Không thể tải sản phẩm nổi bật</p>';
                }
            } catch (error) {
                console.error('Error loading featured products:', error);
                container.innerHTML = '<p class="text-center text-red-500 col-span-full">Lỗi khi tải sản phẩm</p>';
            }
        }

        async function loadNewProducts() {
            const container = document.getElementById('new-products');
            if (!container) return;
            
            try {
                const response = await loadProducts({ 
                    new: 'true', 
                    pageSize: 4,
                    page: 1 
                });
                
                if (response.success && response.data.length > 0) {
                    renderProducts(response.data, container);
                } else {
                    container.innerHTML = '<p class="text-center text-gray-500 col-span-full">Không thể tải sản phẩm mới</p>';
                }
            } catch (error) {
                console.error('Error loading new products:', error);
                container.innerHTML = '<p class="text-center text-red-500 col-span-full">Lỗi khi tải sản phẩm</p>';
            }
        }

        // Products page functions
        async function loadProductsPage() {
            await loadFeaturedCategories();
            resetAndLoadProducts();
        }

        async function loadFeaturedCategories() {
            const container = document.getElementById('featured-categories');
            if (!container) return;
            
            try {
                const categories = await loadCategories();
                const topCategories = categories.filter(cat => 
                    !cat.DanhMucChaID || cat.DanhMucChaID === 'NULL' || cat.DanhMucChaID === null
                ).slice(0, 8);
                
                if (topCategories.length > 0) {
                    renderFeaturedCategories(topCategories, container);
                } else {
                    container.innerHTML = '<p class="text-center text-gray-500">Không có danh mục nào</p>';
                }
            } catch (error) {
                console.error('Error loading featured categories:', error);
                container.innerHTML = '<p class="text-center text-red-500">Lỗi khi tải danh mục</p>';
            }
        }

        function renderFeaturedCategories(categories, container) {
            const html = `
                <div class='categories-container'>
                    ${categories.map(category => `
                        <div class='category-card ${currentCategory === category.CategoryID ? 'active' : ''}' onclick='selectCategory("${category.CategoryID}", "${category.TenDanhMuc}")'>
                            <div class='mb-3'>
                                <i class='fas fa-glass-martini text-3xl ${currentCategory === category.CategoryID ? 'text-white' : 'text-blue-600'}'/>
                            </div>
                            <h3 class='font-semibold text-lg mb-2'>${category.TenDanhMuc}</h3>
                            <p class='text-sm opacity-75'>Khám phá bộ sưu tập ${category.TenDanhMuc.toLowerCase()}</p>
                        </div>
                    `).join('')}
                </div>
            `;
            container.innerHTML = html;
        }

        function selectCategory(categoryId, categoryName) {
            currentCategory = currentCategory === categoryId ? '' : categoryId;
            
            // Update UI
            const cards = document.querySelectorAll('.category-card');
            cards.forEach(card => {
                const onClickStr = card.getAttribute('onclick');
                if (onClickStr && onClickStr.includes(categoryId)) {
                    card.classList.toggle('active', currentCategory === categoryId);
                } else {
                    card.classList.remove('active');
                }
            });
            
            resetAndLoadProducts();
        }

        function resetAndLoadProducts() {
            currentPage = 1;
            hasMoreProducts = true;
            const container = document.getElementById('products-list');
            if (container) {
                container.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
            }
            loadProductsData();
        }

        async function loadProductsData() {
            if (isLoading) return;
            
            isLoading = true;
            const container = document.getElementById('products-list');
            const sentinel = document.getElementById('infinite-sentinel');
            
            try {
                const response = await loadProducts();
                
                if (response.success && response.data) {
                    if (currentPage === 1) {
                        renderProducts(response.data, container);
                    } else {
                        appendProducts(response.data, container);
                    }
                    
                    // Update products count
                    const countEl = document.getElementById('products-count');
                    if (countEl && response.meta) {
                        countEl.textContent = `${response.meta.total || response.data.length} sản phẩm`;
                    }
                    
                    // Check if has more products
                    hasMoreProducts = response.meta && currentPage < response.meta.totalPages;
                    
                    if (sentinel) {
                        sentinel.classList.toggle('hidden', !hasMoreProducts);
                    }
                } else {
                    if (container) {
                        container.innerHTML = '<p class="text-center text-gray-500 col-span-full">Không tìm thấy sản phẩm nào</p>';
                    }
                }
            } catch (error) {
                console.error('Error loading products:', error);
                if (container) {
                    container.innerHTML = '<p class="text-center text-red-500 col-span-full">Lỗi khi tải sản phẩm</p>';
                }
            }
            
            isLoading = false;
        }

        function loadMoreProducts() {
            if (hasMoreProducts && !isLoading) {
                currentPage++;
                loadProductsData();
            }
        }

        function renderProducts(products, container) {
            if (!container) return;
            
            if (products.length === 0) {
                container.innerHTML = '<p class="text-center text-gray-500 col-span-full">Không có sản phẩm nào</p>';
                return;
            }
            
            const html = products.map(product => createProductCard(product)).join('');
            container.innerHTML = html;
        }

        function appendProducts(products, container) {
            if (!container) return;
            
            const html = products.map(product => createProductCard(product)).join('');
            container.insertAdjacentHTML('beforeend', html);
        }

        function createProductCard(product) {
            const hasDiscount = product.list_price && product.selling_price && product.list_price > product.selling_price;
            const discountPercent = hasDiscount ? Math.round((1 - product.selling_price / product.list_price) * 100) : 0;
            
            let badges = '';
            if (hasDiscount) {
                badges += `<span class='product-badge'>-${discountPercent}%</span>`;
            }
            if (product.is_new) {
                badges += `<span class='product-badge new'>Mới</span>`;
            }
            if (product.is_featured) {
                badges += `<span class='product-badge featured'>Nổi bật</span>`;
            }
            
            return `
                <div class='product-card' onclick='showProductDetail("${product.product_name}")'>
                    <div class='product-image'>
                        <img alt='${product.product_name}' loading='lazy' onerror='this.src="https://placehold.co/300x300/a0aec0/fff?text=No+Image"' src='${product.thumbnail || "https://placehold.co/300x300/a0aec0/fff?text=No+Image"}'/>
                        ${badges}
                    </div>
                    <div class='product-info'>
                        <h3 class='product-name'>${product.product_name}</h3>
                        <div class='product-price'>
                            <span class='selling-price'>${formatPrice(product.selling_price)}&#8363;</span>
                            ${hasDiscount ? `<span class='original-price'>${formatPrice(product.list_price)}&#8363;</span>` : ''}
                        </div>
                        <div class='text-sm text-gray-600'>
                            ${product.volume ? `Dung tích: ${product.volume}ml` : ''}
                        </div>
                    </div>
                </div>
            `;
        }

        // Product detail modal
        async function showProductDetail(productName) {
            try {
                const response = await apiCall('getProductDetail', { product_name: productName });
                
                if (response.success && response.data) {
                    currentProduct = response.data;
                    openProductModal(response.data);
                } else {
                    // Use a custom modal instead of alert
                    showNotification('Không thể tải thông tin sản phẩm', 'error');
                }
            } catch (error) {
                console.error('Error loading product detail:', error);
                showNotification('Lỗi khi tải thông tin sản phẩm', 'error');
            }
        }

        function openProductModal(product) {
            const modal = document.getElementById('product-modal');
            const nameEl = document.getElementById('modal-product-name');
            const imageEl = document.getElementById('modal-product-image');
            const sellingPriceEl = document.getElementById('modal-selling-price');
            const originalPriceEl = document.getElementById('modal-original-price');
            const descriptionEl = document.getElementById('modal-product-description');
            const quantityEl = document.getElementById('modal-quantity');
            
            if (nameEl) nameEl.textContent = product.product_name;
            if (imageEl) {
                imageEl.src = product.thumbnail || 'https://placehold.co/400x400/a0aec0/fff?text=No+Image';
                imageEl.alt = product.product_name;
            }
            if (sellingPriceEl) sellingPriceEl.textContent = formatPrice(product.min_selling_price) + '₫';
            if (originalPriceEl) {
                if (product.min_list_price && product.min_list_price > product.min_selling_price) {
                    originalPriceEl.textContent = formatPrice(product.min_list_price) + '₫';
                    originalPriceEl.style.display = 'inline';
                } else {
                    originalPriceEl.style.display = 'none';
                }
            }
            if (descriptionEl) {
                descriptionEl.textContent = product.description || 'Sản phẩm thủy tinh chất lượng cao từ Lotus Glass';
            }
            if (quantityEl) quantityEl.value = 1;
            
            modal.classList.remove('hidden');
            document.body.style.overflow = 'hidden';
        }

        function closeModal() {
            const modal = document.getElementById('product-modal');
            modal.classList.add('hidden');
            document.body.style.overflow = 'auto';
        }

        function changeQuantity(delta) {
            const quantityEl = document.getElementById('modal-quantity');
            if (quantityEl) {
                let quantity = parseInt(quantityEl.value) + delta;
                quantity = Math.max(1, quantity);
                quantityEl.value = quantity;
            }
        }

        // Cart functions
        function addToCart() {
            if (!currentProduct) return;
            
            const quantityEl = document.getElementById('modal-quantity');
            const quantity = parseInt(quantityEl.value) || 1;
            
            const cartItem = {
                id: currentProduct.product_name,
                name: currentProduct.product_name,
                price: currentProduct.min_selling_price,
                originalPrice: currentProduct.min_list_price,
                image: currentProduct.thumbnail,
                quantity: quantity
            };
            
            // Check if item already exists in cart
            const existingIndex = cart.findIndex(item => item.id === cartItem.id);
            
            if (existingIndex >= 0) {
                cart[existingIndex].quantity += quantity;
            } else {
                cart.push(cartItem);
            }
            
            saveCart();
            updateCartUI();
            closeModal();
            
            // Show confirmation
            showNotification('Đã thêm sản phẩm vào giỏ hàng!', 'success');
        }

        function removeFromCart(productId) {
            cart = cart.filter(item => item.id !== productId);
            saveCart();
            updateCartUI();
            showNotification('Đã xóa sản phẩm khỏi giỏ hàng.', 'info');
        }

        function updateCartQuantity(productId, newQuantity) {
            const item = cart.find(item => item.id === productId);
            if (item) {
                if (newQuantity <= 0) {
                    removeFromCart(productId);
                } else {
                    item.quantity = newQuantity;
                    saveCart();
                    updateCartUI();
                }
            }
        }

        function saveCart() {
            localStorage.setItem('lotus_cart', JSON.stringify(cart));
        }

        function updateCartUI() {
            const countEl = document.getElementById('cart-count');
            const itemsDropdownEl = document.getElementById('cart-items-dropdown');
            const totalDropdownEl = document.getElementById('cart-total-dropdown');
            const itemsPageEl = document.getElementById('cart-items-page');
            const totalPageEl = document.getElementById('cart-total-page');
            
            const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
            const totalPrice = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
            
            if (countEl) {
                countEl.textContent = totalItems;
            }
            
            // Update dropdown cart
            if (itemsDropdownEl) {
                if (cart.length === 0) {
                    itemsDropdownEl.innerHTML = `
                        <div class='text-center text-gray-500 py-8'>
                            <i class='fas fa-shopping-cart text-4xl mb-3 text-gray-300'/>
                            <p>Hiện chưa có sản phẩm</p>
                        </div>
                    `;
                } else {
                    itemsDropdownEl.innerHTML = cart.map(item => `
                        <div class='cart-item'>
                            <img alt='${item.name}' src='${item.image || "https://placehold.co/60x60/a0aec0/fff?text=No+Image"}'>
                            <div class='flex-1'>
                                <h4 class='font-semibold text-sm'>${item.name}</h4>
                                <div class='flex items-center justify-between mt-2'>
                                    <div class='quantity-controls'>
                                        <button class='quantity-btn' onclick='updateCartQuantity("${item.id}", ${item.quantity - 1})'>-</button>
                                        <span class='px-2'>${item.quantity}</span>
                                        <button class='quantity-btn' onclick='updateCartQuantity("${item.id}", ${item.quantity + 1})'>+</button>
                                    </div>
                                    <span class='font-semibold text-red-600'>${formatPrice(item.price * item.quantity)}&#8363;</span>
                                </div>
                            </div>
                            <button class='text-red-500 hover:text-red-700 ml-2' onclick='removeFromCart("${item.id}")'>
                                <i class='fas fa-trash'/>
                            </button>
                        </div>
                    `).join('');
                }
            }

            // Update cart page
            if (itemsPageEl) {
                if (cart.length === 0) {
                    itemsPageEl.innerHTML = `
                        <div class='text-center text-gray-500 py-8'>
                            <i class='fas fa-shopping-cart text-4xl mb-3 text-gray-300'/>
                            <p>Giỏ hàng của bạn đang trống.</p>
                        </div>
                    `;
                } else {
                     itemsPageEl.innerHTML = cart.map(item => `
                        <div class='cart-item'>
                            <img alt='${item.name}' src='${item.image || "https://placehold.co/60x60/a0aec0/fff?text=No+Image"}'>
                            <div class='flex-1'>
                                <h4 class='font-semibold'>${item.name}</h4>
                                <div class='flex items-center justify-between mt-2'>
                                    <div class='quantity-controls'>
                                        <button class='quantity-btn' onclick='updateCartQuantity("${item.id}", ${item.quantity - 1})'>-</button>
                                        <span class='px-2'>${item.quantity}</span>
                                        <button class='quantity-btn' onclick='updateCartQuantity("${item.id}", ${item.quantity + 1})'>+</button>
                                    </div>
                                    <span class='font-semibold text-red-600'>${formatPrice(item.price * item.quantity)}&#8363;</span>
                                </div>
                            </div>
                            <button class='text-red-500 hover:text-red-700 ml-2' onclick='removeFromCart("${item.id}")'>
                                <i class='fas fa-trash'/>
                            </button>
                        </div>
                    `).join('');
                }
            }
            
            if (totalDropdownEl) {
                totalDropdownEl.textContent = formatPrice(totalPrice) + '₫';
            }
            if (totalPageEl) {
                totalPageEl.textContent = formatPrice(totalPrice) + '₫';
            }
        }
        
        function loadCartPage() {
            updateCartUI();
        }

        // Search functionality
        async function searchProducts(query) {
            try {
                const response = await loadProducts({ query: query, pageSize: 5, page: 1 });
                const resultsEl = document.getElementById('search-results');
                
                if (response.success && response.data.length > 0) {
                    const html = response.data.map(product => `
                        <div class='search-result-item' onclick='showProductDetail("${product.product_name}"); closeAllDropdowns();'>
                            <img alt='${product.product_name}' src='${product.thumbnail || "https://placehold.co/50x50/a0aec0/fff?text=No+Image"}'/>
                            <div>
                                <h4 class='font-semibold'>${product.product_name}</h4>
                                <p class='text-red-600 font-semibold'>${formatPrice(product.selling_price)}&#8363;</p>
                            </div>
                        </div>
                    `).join('');
                    
                    resultsEl.innerHTML = html;
                    resultsEl.classList.remove('hidden');
                } else {
                    resultsEl.innerHTML = '<div class="p-4 text-center text-gray-500">Không tìm thấy sản phẩm nào</div>';
                    resultsEl.classList.remove('hidden');
                }
            } catch (error) {
                console.error('Error searching products:', error);
            }
        }

        // Utility functions
        function formatPrice(price) {
            return new Intl.NumberFormat('vi-VN').format(price || 0);
        }

        function showNotification(message, type = 'info') {
            // Simple notification - could be enhanced with a proper notification system
            const notification = document.createElement('div');
            notification.className = `fixed top-20 right-4 p-4 rounded-lg text-white z-50 ${
                type === 'success' ? 'bg-green-600' : 
                type === 'error' ? 'bg-red-600' : 'bg-blue-600'
            }`;
            notification.textContent = message;
            
            document.body.appendChild(notification);
            
            setTimeout(() => {
                notification.remove();
            }, 3000);
        }
        
        // Error handling for images
        document.addEventListener('error', function(e) {
            if (e.target.tagName === 'IMG') {
                e.target.src = 'https://placehold.co/300x300/a0aec0/fff?text=No+Image';
            }
        }, true);
    </script>
