(function(){
'use strict';
// Customer checkout uses server-side price, VAT and delivery quotations; internal portal remains isolated by mode.
const rootId='mn-platform-root', $=(s,r=document)=>r.querySelector(s);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(Number(v)||0);
let mnDriverGpsWatchId=null,mnDriverGpsShipmentId='',mnDriverGpsLastSentAt=0;
const state={view:'customer',customer:null,staff:null,products:[],cart:[],checkout:null,staffCustomer:null,staffOrder:null};
const portalMode=()=>((host()&&host().dataset.portalMode)||'customer').toLowerCase();
const host=()=>document.getElementById(rootId);
function note(s,bad){const n=$('#mn-toast');if(!n)return;n.textContent=s;n.hidden=false;n.className='mn-toast '+(bad?'mn-toast-error':'mn-toast-success');}
function btnBusy(b,on){if(!b)return;if(on){b.dataset.old=b.textContent;b.disabled=true;b.textContent='Đang xử lý…';}else{b.disabled=false;b.textContent=b.dataset.old||b.textContent;}}
async function task(b,fn){btnBusy(b,true);try{await fn();}catch(e){note(e.message||'Có lỗi xảy ra.',true);}finally{btnBusy(b,false);}}
function shell(){const mode=portalMode();state.view=mode==='staff'?'staff':'customer';host().innerHTML='<section class="mn-shell"><header class="mn-head"><div><span class="mn-kicker">MN · PPTANSAIGON</span><h1>'+(mode==='staff'?'Cổng vận hành nội bộ':'Cửa hàng trực tuyến')+'</h1><p>'+(mode==='staff'?'Không gian làm việc dành cho nhân viên và quản trị':'Mua sắm và quản lý đơn hàng của bạn')+'</p></div><span id="mn-api-status" class="mn-status">Đang kiểm tra kết nối…</span></header><div id="mn-toast" class="mn-toast" hidden></div><main id="mn-view"></main><footer class="mn-foot">MN_PPTANSAIGON · Backend 2</footer></section>';host().addEventListener('click',click);host().addEventListener('submit',submit);}
function auth(staff){return '<div class="mn-auth-grid"><section class="mn-panel"><span class="mn-kicker">'+(staff?'STAFF ACCESS':'CUSTOMER ACCESS')+'</span><h2>'+(staff?'Đăng nhập nhân viên':'Tài khoản khách hàng')+'</h2><form data-form="'+(staff?'staff-login':'customer-login')+'"><label>Số điện thoại<input name="phone" inputmode="tel" required autocomplete="username"></label><label>Mật khẩu<input name="password" type="password" required autocomplete="current-password"></label><button class="mn-btn mn-primary">Đăng nhập</button></form>'+(staff?'<p class="mn-muted">Tài khoản nhân viên do Admin cấp.</p>':'<details><summary>Chưa có tài khoản? Đăng ký</summary><form data-form="register"><label>Họ tên<input name="fullName" required></label><label>Số điện thoại<input name="phone" required></label><label>Email (không bắt buộc)<input name="email" type="email"></label><label>Mật khẩu<input name="password" type="password" minlength="8" required></label><button class="mn-btn mn-primary">Tạo tài khoản</button></form></details>')+'</section><aside class="mn-panel mn-aside"><h3>'+(staff?'Quyền nhân viên':'Tài khoản khách hàng')+'</h3><p>'+(staff?'Chức năng và dữ liệu được kiểm soát bằng vai trò và phân quyền trên máy chủ.':'Lưu địa chỉ giao hàng và theo dõi đơn hàng trên cùng một tài khoản.')+'</p></aside></div>';}
function render(){const v=$('#mn-view');if(!v)return;v.innerHTML=state.view==='staff'?(state.staff?staffHome():auth(true)):(state.customer?customerHome():auth(false));if(state.customer&&state.view==='customer')loadCustomer('catalog');if(state.staff&&state.view==='staff'){const roles=state.staff.user.roleCodes||[];loadStaff(roles.includes('ADMIN')||roles.includes('SALES')?'orders':roles.includes('DRIVER')||roles.includes('WAREHOUSE_DISPATCH')?'shipments':'finance');}}
function customerHome(){const u=state.customer.user||{};return '<section class="mn-welcome"><div><span class="mn-kicker">KHÁCH HÀNG</span><h2>Xin chào, '+esc(u.fullName||'Quý khách')+'</h2><p>'+esc(u.phone||'')+'</p></div><button class="mn-btn mn-outline" data-action="logout-customer">Đăng xuất</button></section><nav class="mn-subtabs"><button class="active" data-customer="catalog">Sản phẩm</button><button data-customer="promotions">Ưu đãi</button><button data-customer="cart">Giỏ hàng</button><button data-customer="orders">Đơn hàng</button><button data-customer="points">Điểm thưởng</button><button data-customer="addresses">Địa chỉ</button></nav><section id="mn-customer-panel" class="mn-panel">Đang tải…</section>';}
function staffHome(){
  const u=state.staff.user||{},roles=u.roleCodes||[];
  const roleText=roles.join(', ')||u.userType||'STAFF';
  let nav='';
  if(roles.includes('ADMIN')||roles.includes('SALES')) nav+='<button class="active" data-staff="orders">Đơn hàng</button><button data-staff="create-order">Lên đơn</button>';
  if(roles.includes('ADMIN')||roles.includes('WAREHOUSE_DISPATCH')||roles.includes('DRIVER')) nav+='<button data-staff="shipments">Giao vận</button>';
  if(roles.includes('ACCOUNTANT')) nav+='<button data-staff="finance">Kế toán</button>';
  if(roles.includes('ADMIN')||u.userType==='ADMIN') nav+='<button data-staff="users">Tài khoản nhân viên</button><button data-staff="resources">Kho & phương tiện</button>';
  return '<section class="mn-welcome"><div><span class="mn-kicker">STAFF WORKSPACE</span><h2>'+esc(u.fullName||'Nhân viên')+'</h2><p>'+esc(u.phone||'')+' · '+esc(roleText)+'</p></div><button class="mn-btn mn-outline" data-action="logout-staff">Đăng xuất</button></section><nav class="mn-subtabs">'+nav+'</nav><section id="mn-staff-panel" class="mn-panel">Đang tải…</section>';
}
async function loadCustomer(tab){const p=$('#mn-customer-panel');if(!p)return;p.innerHTML='Đang tải…';document.querySelectorAll('[data-customer]').forEach(x=>x.classList.toggle('active',x.dataset.customer===tab));try{
if(tab==='catalog'){const r=await mnBackend2Request('mnCatalogListProducts',{filters:{limit:100,offset:0}});state.products=r.items||[];p.innerHTML='<div class="mn-panel-title"><div><h3>Sản phẩm</h3><p>'+Number(r.total||0)+' sản phẩm đang hoạt động</p></div><input id="mn-search" class="mn-search" placeholder="Tìm tên hoặc SKU"></div><div class="mn-product-grid">'+state.products.map((x,i)=>'<article class="mn-product"><div class="mn-product-image">'+(x.mainImageUrl?'<img loading="lazy" src="'+esc(x.mainImageUrl)+'" alt="">':'MN')+'</div><div class="mn-product-body"><small>'+esc(x.sku)+'</small><h4>'+esc(x.productName)+'</h4><p>'+esc(x.brand||'')+'</p><span class="mn-muted">Giá sẽ được xác định theo bảng giá áp dụng</span><button class="mn-btn mn-primary mn-add-cart" data-action="add-cart" data-index="'+i+'">Thêm vào giỏ</button></div></article>').join('')+'</div>';}
else if(tab==='promotions'){const r=await mnBackend2Request('mnPromotionListCustomerCampaigns',{filters:{limit:50,offset:0}}),a=r.items||[];p.innerHTML='<h3>Ưu đãi đang diễn ra</h3>'+(a.length?'<div class="mn-promo-grid">'+a.map(x=>'<article class="mn-address"><span class="mn-pill">Đang diễn ra</span><h4>'+esc(x.campaignName)+'</h4><p>'+esc(x.description||'')+'</p><small>'+esc(x.startsAt)+' – '+esc(x.endsAt)+'</small></article>').join('')+'</div>':'<p class="mn-empty">Hiện chưa có chương trình khuyến mãi đang áp dụng.</p>');}
else if(tab==='checkout'){const ar=await listCustomerAddresses(),addresses=ar.items||[];if(!addresses.length){p.innerHTML='<p class="mn-empty">Bạn cần thêm địa chỉ giao hàng trước khi đặt hàng.</p><button class="mn-btn mn-outline" data-customer="addresses">Quản lý địa chỉ</button>';return;}const selected=addresses.find(x=>x.is_default)||addresses[0];const opts=await mnBackend2Request('mnCatalogListCustomerDeliveryOptions',{input:{address_id:selected.address_id}});const types=opts.items||[];p.innerHTML='<h3>Thông tin giao hàng</h3><form class="mn-form-grid" data-form="checkout-quote"><label>Địa chỉ nhận hàng<select name="address_id" required>'+addresses.map(x=>'<option value="'+esc(x.address_id)+'" '+(x.address_id===selected.address_id?'selected':'')+'>'+esc(x.recipient_name+' · '+x.address_line+', '+x.district+', '+x.province)+'</option>').join('')+'</select></label><label>Hình thức giao hàng<select name="delivery_type" required>'+types.map(x=>'<option value="'+esc(x.deliveryType)+'">'+esc(x.deliveryType)+'</option>').join('')+'</select></label><label>Thời gian mong muốn<input type="datetime-local" name="requested_delivery_at"></label><label class="mn-span-2">Ghi chú cho đơn hàng<textarea name="customer_note" rows="3"></textarea></label><button class="mn-btn mn-primary" type="submit" '+(!types.length?'disabled':'')+'>Tính giá và xem đơn hàng</button></form>'+(!types.length?'<p class="mn-muted">Chưa có hình thức giao hàng được cấu hình cho địa chỉ này. Vui lòng liên hệ cửa hàng.</p>':'');}
else if(tab==='cart'){const rows=state.cart;p.innerHTML='<h3>Giỏ hàng ('+rows.reduce((n,x)=>n+x.quantity,0)+')</h3>'+(rows.length?'<div class="mn-table-wrap"><table><thead><tr><th>Sản phẩm</th><th>Số lượng</th><th></th></tr></thead><tbody>'+rows.map((x,i)=>'<tr><td>'+esc(x.productName)+'</td><td><input class="mn-cart-qty" type="number" min="1" max="999" value="'+x.quantity+'" data-index="'+i+'"></td><td><button class="mn-link" data-action="remove-cart" data-index="'+i+'">Xóa</button></td></tr>').join('')+'</tbody></table></div><p class="mn-muted">Giỏ hàng được lưu trên thiết bị. Giá, VAT và phí giao hàng sẽ được báo giá từ máy chủ trước khi xác nhận đặt hàng.</p><button class="mn-btn mn-primary" data-action="checkout-start">Tiếp tục đặt hàng</button>':'<p class="mn-empty">Giỏ hàng đang trống.</p>');}
else if(tab==='orders'){const r=await listMyOrders({limit:50,offset:0}),a=r.items||[];p.innerHTML='<h3>Lịch sử đơn hàng ('+Number(r.total||0)+')</h3>'+(a.length?'<div class="mn-table-wrap"><table><thead><tr><th>Mã đơn</th><th>Ngày</th><th>Trạng thái</th><th>Tổng tiền</th></tr></thead><tbody>'+a.map(x=>'<tr><td><button class="mn-link" data-action="customer-order-detail" data-id="'+esc(x.sales_order_id)+'">'+esc(x.order_code)+'</button></td><td>'+esc(x.order_date)+'</td><td>'+esc(x.fulfillment_status)+' / '+esc(x.delivery_status)+'</td><td>'+money(x.grand_total)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="mn-empty">Bạn chưa có đơn hàng nào.</p>');}
else if(tab==='points'){const r=await mnBackend2Request('mnFinanceGetLoyaltyBalance',{});p.innerHTML='<h3>Điểm tích lũy</h3><div class="mn-address"><span class="mn-kicker">SỐ DƯ HIỆN TẠI</span><h2>'+Number(r.balance||0).toLocaleString('vi-VN')+' điểm</h2><p class="mn-muted">Điểm được ghi nhận theo giao dịch loyalty của hệ thống MN_PPTANSAIGON.</p></div>';}
else{const r=await listCustomerAddresses(),a=r.items||[];p.innerHTML='<h3>Địa chỉ giao hàng</h3><div class="mn-address-list">'+a.map(x=>'<article class="mn-address"><strong>'+esc(x.recipient_name)+' · '+esc(x.recipient_phone)+'</strong><p>'+esc([x.address_line,x.ward,x.district,x.province].filter(Boolean).join(', '))+'</p>'+(x.is_default?'<span class="mn-pill">Mặc định</span>':'<button class="mn-link" data-action="default-address" data-id="'+esc(x.address_id)+'">Đặt mặc định</button>')+'</article>').join('')+'</div><form class="mn-form-grid" data-form="address"><label>Người nhận<input name="recipient_name" required></label><label>Điện thoại<input name="recipient_phone" required></label><label>Tỉnh / Thành phố<input name="province" required></label><label>Quận / Huyện<input name="district"></label><label>Phường / Xã<input name="ward"></label><label class="mn-span-2">Địa chỉ chi tiết<input name="address_line" required></label><label class="mn-span-2">Ghi chú giao hàng<input name="access_instructions"></label><button class="mn-btn mn-primary">Lưu địa chỉ</button></form>';}
}catch(e){p.innerHTML='<div class="mn-error">'+esc(e.message)+'</div>';}}
async function loadStaff(tab){const p=$('#mn-staff-panel');if(!p)return;p.innerHTML='Đang tải…';document.querySelectorAll('[data-staff]').forEach(x=>x.classList.toggle('active',x.dataset.staff===tab));try{
if(tab==='finance'){p.innerHTML='<h3>Kế toán</h3><div class="mn-panel-grid"><form class="mn-form-grid" data-form="finance-customer-search"><h4 class="mn-span-2">Công nợ khách hàng</h4><label class="mn-span-2">Tìm khách hàng<input name="query" minlength="2" required placeholder="Tên, mã hoặc số điện thoại"></label><button class="mn-btn mn-primary" type="submit">Tra cứu khách hàng</button><div id="mn-finance-customer-results" class="mn-span-2"></div></form><form class="mn-form-grid" data-form="finance-supplier-search"><h4 class="mn-span-2">Công nợ nhà cung cấp</h4><label class="mn-span-2">Mã đối tác<input name="counterparty_code" required></label><button class="mn-btn mn-primary" type="submit">Tra cứu công nợ</button></form></div><div id="mn-finance-ledger-result"></div>';}
else if(tab==='create-order'){state.staffCustomer=null;state.staffOrder=null;p.innerHTML='<h3>Lên đơn đặt hàng</h3><form class="mn-form-grid" data-form="staff-customer-search"><label class="mn-span-2">Tìm khách hàng theo tên, số điện thoại hoặc mã<input name="query" minlength="2" required placeholder="Nhập ít nhất 2 ký tự"></label><button class="mn-btn mn-primary" type="submit">Tìm khách hàng</button></form><div id="mn-staff-customer-results"></div>';}
else if(tab==='orders'){const r=await mnBackend2StaffRequest('mnOrderList',{filters:{limit:50,offset:0}}),a=r.items||[];p.innerHTML='<h3>Đơn hàng ('+Number(r.total||0)+')</h3>'+(a.length?'<div class="mn-table-wrap"><table><thead><tr><th>Mã đơn</th><th>Ngày</th><th>Hoàn tất</th><th>Thanh toán</th><th>Giao</th><th>Tổng</th></tr></thead><tbody>'+a.map(x=>'<tr><td>'+esc(x.order_code)+'</td><td>'+esc(x.order_date)+'</td><td>'+esc(x.fulfillment_status)+'</td><td>'+esc(x.payment_status)+'</td><td>'+esc(x.delivery_status)+'</td><td>'+money(x.grand_total)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="mn-empty">Không có đơn hàng trong phạm vi được cấp.</p>');}
else if(tab==='shipments'){const u=state.staff.user||{},roles=u.roleCodes||[],driver=roles.includes('DRIVER'),canPlan=roles.includes('ADMIN')||roles.includes('WAREHOUSE_DISPATCH');const r=driver?await mnBackend2StaffRequest('mnDeliveryListMyShipments'):await mnBackend2StaffRequest('mnDeliveryListOperationalShipments'),a=r.items||[];p.innerHTML='<h3>'+(driver?'Chuyến giao được phân công':'Theo dõi chuyến giao')+'</h3>'+(driver?'<p class="mn-muted">Chỉ bật chia sẻ vị trí khi bạn bắt đầu ca giao. Trình duyệt sẽ yêu cầu quyền truy cập vị trí.</p>':'<p class="mn-muted">Vị trí chỉ hiển thị khi tài xế chủ động bật chia sẻ GPS.</p>')+(canPlan?'<button class="mn-btn mn-primary" data-action="shipment-plan-open">+ Lập chuyến giao mới</button>':'')+(a.length?'<div class="mn-address-list">'+a.map(x=>driver?'<article class="mn-address"><strong>'+esc(x.shipment_code||x.shipment_id)+'</strong><p>Trạng thái: '+esc(x.shipment_status)+'</p>'+(['IN_TRANSIT','PARTIAL','FAILED'].includes(String(x.shipment_status))?(x.gps_share_started_at&&!x.gps_share_ended_at?'<button class="mn-btn mn-outline" data-action="gps-stop" data-id="'+esc(x.shipment_id)+'">Kết thúc chia sẻ GPS</button>':'<button class="mn-btn mn-primary" data-action="gps-start" data-id="'+esc(x.shipment_id)+'">Bắt đầu chia sẻ GPS</button>'):'<span class="mn-muted">Chờ điều phối xuất chuyến</span>')+'</article>':'<article class="mn-address"><strong>'+esc(x.shipmentCode||x.shipmentId)+'</strong><p>Trạng thái: '+esc(x.shipmentStatus)+' · GPS: '+(x.gpsSharing?'Đang chia sẻ':'Tắt')+'</p><button class="mn-btn mn-outline" data-action="shipment-track" data-id="'+esc(x.shipmentId)+'">Xem vị trí / chi tiết</button></article>').join('')+'</div>':'<p class="mn-empty">Không có chuyến giao.</p>');}
else if(tab==='resources'){const u=state.staff.user||{},roles=u.roleCodes||[];if(!roles.includes('ADMIN')&&u.userType!=='ADMIN'){p.innerHTML='<p class="mn-error">Chỉ Admin được quản lý kho và phương tiện.</p>';return;}p.innerHTML='<h3>Thiết lập kho và phương tiện</h3><div class="mn-panel-grid"><form class="mn-form-grid" data-form="warehouse-create"><h4 class="mn-span-2">Thêm kho hàng</h4><label>Mã kho<input name="warehouse_code" required></label><label>Tên kho<input name="warehouse_name" required></label><label class="mn-span-2">Địa chỉ kho<input name="address_text" required></label><button class="mn-btn mn-primary" type="submit">Tạo kho</button></form><form class="mn-form-grid" data-form="vehicle-create"><h4 class="mn-span-2">Thêm phương tiện</h4><label>Mã phương tiện<input name="vehicle_code" required></label><label>Biển số<input name="license_plate"></label><label>Loại xe<input name="vehicle_type" required placeholder="VAN / TRUCK / MOTORBIKE"></label><label>Tải trọng (kg)<input name="payload_capacity_kg" type="number" min="0.001" step="0.001" required></label><label>Thể tích (m³)<input name="volume_capacity_m3" type="number" min="0.001" step="0.001"></label><button class="mn-btn mn-primary" type="submit">Tạo phương tiện</button></form></div><p class="mn-muted">Kho và phương tiện được tạo ở trạng thái ACTIVE. Chỉ Admin được tạo; không thể ngừng kho khi còn tồn vật lý hoặc hàng giữ chỗ.</p>';}else{p.innerHTML='<h3>Tạo tài khoản nhân viên</h3><p class="mn-muted">Chỉ Admin mới được thực hiện thao tác này.</p><form class="mn-form-grid" data-form="staff-create"><label>Họ tên<input name="fullName" required></label><label>Điện thoại<input name="phone" required></label><label>Email<input name="email" type="email"></label><label>Mật khẩu tạm<input name="password" type="password" minlength="12" required></label><label>Vai trò<select name="roleCode"><option value="SALES">Sales</option><option value="DRIVER">Tài xế</option><option value="WAREHOUSE_DISPATCH">Kho / Điều phối</option><option value="ACCOUNTANT">Kế toán</option></select></label><button class="mn-btn mn-primary">Tạo nhân viên</button></form>';}
}catch(e){p.innerHTML='<div class="mn-error">'+esc(e.message)+'</div>';}}
async function click(e){const v=e.target.closest('[data-view]');if(v){state.view=v.dataset.view;render();return;}const ct=e.target.closest('[data-customer]');if(ct){loadCustomer(ct.dataset.customer);return;}const st=e.target.closest('[data-staff]');if(st){loadStaff(st.dataset.staff);return;}const a=e.target.closest('[data-action]');if(!a)return;if(a.dataset.action==='customer-order-detail'){await task(a,()=>mnLoadCustomerOrderDetail(a.dataset.id));return;}if(a.dataset.action==='finance-customer-ledger'){await task(a,()=>mnLoadCustomerLedger(a.dataset.id));return;}if(a.dataset.action==='shipment-refresh'){await task(a,()=>mnLoadShipmentTracking(a.dataset.id));return;}if(a.dataset.action==='shipment-track'){await task(a,()=>mnLoadShipmentTracking(a.dataset.id));return;}if(a.dataset.action==='shipment-plan-open'){await task(a,mnLoadPlanningBoard);return;}if(a.dataset.action==='gps-start'){await task(a,()=>mnStartDriverGps(a.dataset.id));return;}if(a.dataset.action==='gps-stop'){await task(a,()=>mnStopDriverGps(a.dataset.id));return;}if(a.dataset.action==='staff-select-customer'){await task(a,()=>mnStaffSelectCustomer(a.dataset.id));return;}if(a.dataset.action==='staff-order-place'){await task(a,mnStaffOrderPlace);return;}if(a.dataset.action==='checkout-start'){loadCustomer('checkout');return;}if(a.dataset.action==='checkout-place'){await task(a,()=>mnCheckoutPlace(a));return;}if(a.dataset.action==='add-cart'){const x=state.products[Number(a.dataset.index)];if(x){const old=state.cart.find(z=>z.productId===x.productId);if(old)old.quantity++;else state.cart.push({productId:x.productId,productName:x.productName,unitId:x.unitId,quantity:1});try{localStorage.setItem('mn_customer_cart_v1',JSON.stringify(state.cart));}catch(_){}note('Đã thêm sản phẩm vào giỏ.');}return;}if(a.dataset.action==='remove-cart'){state.cart.splice(Number(a.dataset.index),1);try{localStorage.setItem('mn_customer_cart_v1',JSON.stringify(state.cart));}catch(_){}loadCustomer('cart');return;}if(a.dataset.action==='logout-customer')await task(a,async()=>{await logoutCustomer();state.customer=null;render();note('Đã đăng xuất.');});if(a.dataset.action==='logout-staff')await task(a,async()=>{await logoutStaff();state.staff=null;render();note('Đã đăng xuất.');});if(a.dataset.action==='default-address')await task(a,async()=>{await setDefaultCustomerAddress(a.dataset.id);await loadCustomer('addresses');note('Đã cập nhật địa chỉ mặc định.');});}


async function mnLoadCustomerOrderDetail(orderId){
  const r=await mnBackend2Request('mnOrderGetDetail',{orderId});
  const o=r.order||{},items=r.items||[],events=r.events||[];
  const labels={CREATED:'Đơn hàng được tạo',CONFIRMED:'Cửa hàng xác nhận',CANCELLED:'Đơn hàng đã hủy',ALLOCATED:'Đã phân bổ hàng',SHIPPED:'Đã bàn giao giao vận',DELIVERED:'Đã giao hàng'};
  const p=$('#mn-customer-panel');
  p.innerHTML='<button class="mn-link" data-customer="orders">← Quay lại đơn hàng</button><h3>Đơn '+esc(o.order_code||'')+'</h3>'+
    '<div class="mn-address"><p>Ngày đặt: '+esc(o.order_date||'')+'</p><p>Trạng thái: <strong>'+esc(o.fulfillment_status||'')+'</strong> · '+esc(o.delivery_status||'')+'</p>'+
    '<p>Tổng tiền: <strong>'+money(o.grand_total)+'</strong></p><p>Thanh toán: '+esc(o.payment_status||'')+'</p></div>'+
    '<h4>Sản phẩm</h4><div class="mn-table-wrap"><table><thead><tr><th>Sản phẩm</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>'+
    items.map(x=>'<tr><td>'+esc(x.product_name_snapshot)+'</td><td>'+x.quantity_ordered+'</td><td>'+money(x.unit_price)+'</td><td>'+money(x.line_total)+'</td></tr>').join('')+
    '</tbody></table></div><h4>Tiến trình đơn hàng</h4><div class="mn-address-list">'+events.map(x=>'<article class="mn-address"><strong>'+esc(labels[x.eventType]||x.eventType)+'</strong><p>'+esc(x.eventAt)+'</p></article>').join('')+'</div>';
}

async function mnCheckoutQuote(data,panel){
  const cart=state.cart.slice();
  if(!cart.length) throw new Error('Giỏ hàng đang trống.');
  let subtotal=0,taxTotal=0,merchandiseTotal=0;
  const lines=[];
  for(const item of cart){
    const price=await mnBackend2Request('mnCatalogQuotePrice',{input:{
      product_id:item.productId,unit_id:item.unitId||(state.products.find(p=>p.productId===item.productId)||{}).unitId,quantity:item.quantity
    }});
    const gross=Math.round(Number(price.unitPrice)*Number(item.quantity));
    const tax=await mnBackend2Request('mnCatalogQuoteTax',{input:{
      product_id:item.productId,amount:gross
    }});
    const net=tax.taxIncluded?gross-Number(tax.taxAmount):gross;
    const taxAmount=Number(tax.taxAmount);
    subtotal+=net;taxTotal+=taxAmount;merchandiseTotal+=net+taxAmount;
    lines.push({productId:item.productId,quantity:item.quantity,productName:price.productName,
      sku:price.sku,unitCode:price.unitCode,unitPrice:Number(price.unitPrice),
      taxAmount:taxAmount,taxRate:Number(tax.taxRatePercent),
      lineTotal:net+taxAmount});
  }
  const delivery=await mnBackend2Request('mnCatalogQuoteDeliveryFee',{input:{
    address_id:data.address_id,delivery_type:data.delivery_type,
    merchandise_subtotal:subtotal
  }});
  const fee=Number(delivery.deliveryFee),grand=merchandiseTotal+fee;
  state.checkout={form:data,lines:lines,subtotal:subtotal,taxTotal:taxTotal,
    merchandiseTotal:merchandiseTotal,deliveryFee:fee,grandTotal:grand};
  panel.innerHTML='<h3>Xác nhận thông tin và giá</h3>'+
    '<div class="mn-table-wrap"><table><thead><tr><th>Sản phẩm</th><th>SL</th><th>Đơn giá</th><th>VAT</th><th>Thành tiền</th></tr></thead><tbody>'+
    lines.map(x=>'<tr><td>'+esc(x.productName)+' <small>'+esc(x.sku)+'</small></td><td>'+x.quantity+
      '</td><td>'+money(x.unitPrice)+'</td><td>'+money(x.taxAmount)+' ('+x.taxRate+'%)</td><td>'+money(x.lineTotal)+'</td></tr>').join('')+
    '</tbody></table></div><div class="mn-address"><p>Tạm tính: <strong>'+money(subtotal)+
    '</strong></p><p>VAT: <strong>'+money(taxTotal)+'</strong></p><p>Phí giao hàng: <strong>'+
    money(fee)+'</strong></p><h2>Tổng thanh toán: '+money(grand)+'</h2><small>Giao hàng: '+
    esc(data.delivery_type)+'</small></div><p class="mn-muted">Máy chủ sẽ tính lại giá khi tạo đơn. Đơn mới tạo ở trạng thái nháp, chờ cửa hàng tiếp nhận.</p>'+
    '<button class="mn-btn mn-primary" data-action="checkout-place">Đặt hàng</button>'+
    '<button class="mn-btn mn-outline" data-customer="checkout">Sửa thông tin</button>';
}
async function mnCheckoutPlace(button){
  const quote=state.checkout;
  if(!quote) throw new Error('Vui lòng báo giá lại đơn hàng.');
  const data=quote.form;
  const result=await mnBackend2Request('mnOrderCreateDraft',{input:{
    idempotency_key:'WEB-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,14),
    address_id:data.address_id,delivery_type:data.delivery_type,
    requested_delivery_at:data.requested_delivery_at,customer_note:data.customer_note,
    items:state.cart.map(x=>({product_id:x.productId,unit_id:x.unitId||(state.products.find(p=>p.productId===x.productId)||{}).unitId,quantity:x.quantity}))
  }});
  state.cart=[];state.checkout=null;
  try{localStorage.removeItem('mn_customer_cart_v1');}catch(_){}
  note('Đã tạo đơn '+result.orderCode+'. Đơn đang chờ cửa hàng tiếp nhận.');
  await loadCustomer('orders');
}



async function mnStartDriverGps(shipmentId){
  if(!navigator.geolocation) throw new Error('Trình duyệt không hỗ trợ định vị GPS.');
  if(mnDriverGpsWatchId!==null) navigator.geolocation.clearWatch(mnDriverGpsWatchId);
  await mnBackend2StaffRequest('mnDeliveryStartGpsShare',{shipmentId});
  mnDriverGpsShipmentId=shipmentId;mnDriverGpsLastSentAt=0;
  mnDriverGpsWatchId=navigator.geolocation.watchPosition(async pos=>{
    if(Date.now()-mnDriverGpsLastSentAt<15000)return;
    mnDriverGpsLastSentAt=Date.now();
    try{
      await mnBackend2StaffRequest('mnDeliveryRecordDriverLocation',{input:{
        shipment_id:shipmentId,latitude:pos.coords.latitude,
        longitude:pos.coords.longitude,accuracy_m:pos.coords.accuracy
      }});
    }catch(err){note('Không gửi được vị trí: '+err.message);}
  },async err=>{
    note('Không lấy được vị trí GPS: '+err.message);
    if(mnDriverGpsWatchId!==null)navigator.geolocation.clearWatch(mnDriverGpsWatchId);
    mnDriverGpsWatchId=null;
    try{await mnBackend2StaffRequest('mnDeliveryStopGpsShare',{shipmentId});}catch(_){}
  },{enableHighAccuracy:true,maximumAge:10000,timeout:20000});
  note('Đã bắt đầu chia sẻ vị trí cho chuyến giao.');
  await loadStaff('shipments');
}
async function mnStopDriverGps(shipmentId){
  if(mnDriverGpsWatchId!==null)navigator.geolocation.clearWatch(mnDriverGpsWatchId);
  mnDriverGpsWatchId=null;mnDriverGpsShipmentId='';
  await mnBackend2StaffRequest('mnDeliveryStopGpsShare',{shipmentId});
  note('Đã kết thúc chia sẻ vị trí. Chuyến giao vẫn tiếp tục hoạt động.');
  await loadStaff('shipments');
}



async function mnLoadCustomerLedger(customerId){
  const r=await mnBackend2StaffRequest('mnFinanceGetCustomerLedger',{customerId});
  const p=$('#mn-finance-ledger-result'),entries=r.entries||[];
  p.innerHTML='<h4>Sổ công nợ khách hàng</h4><div class="mn-address"><h2>'+money(r.balance)+'</h2><small>Số dư công nợ hiện tại</small></div>'+
    (entries.length?'<div class="mn-table-wrap"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Tham chiếu</th><th>Số tiền</th><th>Ảnh hưởng số dư</th><th>Diễn giải</th></tr></thead><tbody>'+
    entries.map(x=>'<tr><td>'+esc(x.entry_at)+'</td><td>'+esc(x.entry_type)+'</td><td>'+esc(x.reference_type)+' · '+esc(x.reference_id)+'</td><td>'+money(x.amount)+'</td><td>'+money(x.balance_effect)+'</td><td>'+esc(x.description)+'</td></tr>').join('')+
    '</tbody></table></div>':'<p class="mn-empty">Chưa có bút toán công nợ.</p>');
}

async function mnLoadPlanningBoard(){
  const p=$('#mn-staff-panel');p.innerHTML='Đang tải dữ liệu lập chuyến…';
  const r=await mnBackend2StaffRequest('mnDeliveryGetPlanningBoard'),wh=r.warehouses||[],vehicles=r.vehicles||[],drivers=r.drivers||[],lines=r.lines||[];
  if(!wh.length||!vehicles.length||!drivers.length||!lines.length){
    p.innerHTML='<button class="mn-link" data-staff="shipments">← Quay lại giao vận</button><h3>Lập chuyến giao</h3><p class="mn-empty">Chưa đủ dữ liệu để lập chuyến. Cần có kho hoạt động, xe hoạt động, tài xế được kích hoạt và dòng đơn đã phân bổ hàng thực nhận.</p><p class="mn-muted">Số kho: '+wh.length+' · Xe: '+vehicles.length+' · Tài xế: '+drivers.length+' · Dòng hàng đủ điều kiện: '+lines.length+'</p>';return;
  }
  p.innerHTML='<button class="mn-link" data-staff="shipments">← Quay lại giao vận</button><h3>Lập chuyến giao</h3><p class="mn-muted">Chỉ chọn được dòng đơn có hàng thực nhận đã phân bổ tại kho. Máy chủ sẽ kiểm tra lại số lượng, tải trọng và xung đột tài xế/xe khi lưu.</p>'+
    '<form class="mn-form-grid" data-form="shipment-plan">'+
    '<label class="mn-span-2">Dòng đơn / kho<select name="order_item_id" required>'+lines.map(x=>'<option value="'+esc(x.orderItemId)+'" data-warehouse="'+esc(x.warehouseId)+'" data-available="'+Number(x.quantityAvailable)+'">'+esc(x.warehouseId+' · '+x.orderCode+' · '+x.customerName+' · '+x.sku+' · '+x.productName+' (còn '+x.quantityAvailable+')')+'</option>').join('')+'</select></label>'+
    '<input type="hidden" name="warehouse_id" value="'+esc(lines[0].warehouseId)+'">'+
    '<label>Số lượng xếp<input name="quantity_loaded" type="number" min="0.001" step="0.001" max="'+Number(lines[0].quantityAvailable)+'" value="'+Math.min(1,Number(lines[0].quantityAvailable))+'" required></label>'+
    '<label>Tài xế<select name="driver_user_id" required>'+drivers.map(x=>'<option value="'+esc(x.userId)+'">'+esc(x.fullName+' · '+x.phone)+'</option>').join('')+'</select></label>'+
    '<label>Phương tiện<select name="vehicle_id" required>'+vehicles.map(x=>'<option value="'+esc(x.vehicleId)+'">'+esc(x.vehicleCode+' · '+x.licensePlate+' · '+x.payloadCapacityKg+' kg')+'</option>').join('')+'</select></label>'+
    '<label>Giờ dự kiến xuất phát<input name="planned_departure_at" type="datetime-local"></label>'+
    '<button class="mn-btn mn-primary" type="submit">Lập chuyến (chưa xuất kho)</button></form>';
  const form=p.querySelector('[data-form="shipment-plan"]');
  form.querySelector('[name="order_item_id"]').addEventListener('change',e=>{
    const o=e.target.selectedOptions[0],q=form.querySelector('[name="quantity_loaded"]');
    form.querySelector('[name="warehouse_id"]').value=o.dataset.warehouse;
    q.max=o.dataset.available;q.value=Math.min(Number(q.value)||1,Number(o.dataset.available));
  });
}

async function mnCreatePlannedShipment(data){
  const result=await mnBackend2StaffRequest('mnDeliveryPlanShipment',{input:{
    warehouse_id:data.warehouse_id,vehicle_id:data.vehicle_id,driver_user_id:data.driver_user_id,
    planned_departure_at:data.planned_departure_at||'',
    idempotency_key:'PLAN-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,14),
    items:[{order_item_id:data.order_item_id,quantity_loaded:Number(data.quantity_loaded)}]
  }});
  note('Đã lập chuyến '+result.shipmentCode+'. Chuyến vẫn ở trạng thái PLANNED; chưa xuất kho.');
  await loadStaff('shipments');
}

async function mnLoadShipmentTracking(shipmentId){
  state.currentShipmentId=shipmentId;
  const r=await mnBackend2StaffRequest('mnDeliveryGetShipment',{shipmentId});
  const s=r.shipment||{},locations=r.latestLocations||[],events=r.events||[],orders=r.orders||[],items=r.items||[];
  const latest=locations[0],p=$('#mn-staff-panel');
  const mapLink=latest?'https://maps.google.com/?q='+encodeURIComponent(Number(latest.latitude)+','+Number(latest.longitude)):'';
  p.innerHTML='<button class="mn-link" data-staff="shipments">← Quay lại danh sách chuyến</button> <button class="mn-link" data-action="shipment-refresh" data-id="'+esc(shipmentId)+'">Làm mới vị trí</button><h3>'+esc(s.shipment_code||s.shipment_id)+'</h3>'+
    '<div class="mn-address"><p>Trạng thái: <strong>'+esc(s.shipment_status)+'</strong></p><p>Chia sẻ GPS: '+(s.gps_share_started_at&&!s.gps_share_ended_at?'Đang bật':'Đang tắt')+'</p>'+
    (latest?'<p>Vị trí mới nhất: '+esc(latest.latitude)+', '+esc(latest.longitude)+'</p><p>Cập nhật: '+esc(latest.recorded_at)+' · Sai số: '+esc(latest.accuracy_m||'—')+' m</p><a href="'+mapLink+'" target="_blank" rel="noopener noreferrer">Mở vị trí trên bản đồ</a>':'<p>Chưa có dữ liệu vị trí được tài xế chia sẻ.</p>')+
    '</div><h4>Dòng giao hàng</h4><div class="mn-address-list">'+items.map(x=>'<article class="mn-address"><strong>'+esc(x.product_name_snapshot||x.product_id)+'</strong><p>Đã xếp: '+Number(x.quantity_loaded||0)+' · Đã giao: '+Number(x.quantity_delivered||0)+' · Thất bại: '+Number(x.quantity_failed||0)+'</p><form class="mn-form-grid" data-form="delivery-outcome"><input type="hidden" name="shipment_item_id" value="'+esc(x.shipment_item_id)+'"><label>Giao thành công<input type="number" min="0" step="0.001" name="quantity_delivered" value="'+Number(x.quantity_delivered||0)+'" required></label><label>Giao thất bại<input type="number" min="0" step="0.001" name="quantity_failed" value="'+Number(x.quantity_failed||0)+'" required></label><label>Trả về kho<input type="number" min="0" step="0.001" name="quantity_returned" value="'+Number(x.quantity_returned||0)+'" required></label><label>Ghi chú<input name="notes" value="'+esc(x.notes||'')+'"></label><button class="mn-btn mn-outline" type="submit">Cập nhật kết quả</button></form></article>').join('')+'</div><h4>Đơn hàng trong chuyến</h4><div class="mn-address-list">'+orders.map(x=>'<article class="mn-address"><strong>'+esc(x.order_code)+'</strong><p>'+esc(x.recipient.recipient_name)+' · '+esc(x.recipient.recipient_phone)+'</p><p>'+esc([x.recipient.address_line,x.recipient.ward,x.recipient.district,x.recipient.province].filter(Boolean).join(', '))+'</p></article>').join('')+'</div>'+
    '<h4>Lịch sử chuyến</h4><div class="mn-address-list">'+events.slice().sort((a,b)=>Date.parse(a.event_at)-Date.parse(b.event_at)).map(x=>'<article class="mn-address"><strong>'+esc(x.event_type)+'</strong><p>'+esc(x.event_at)+'</p></article>').join('')+'</div>';
}

async function mnStaffSelectCustomer(customerId){
  const result=await mnBackend2StaffRequest('mnCrmListCustomerAddresses',{customerId:customerId});
  const addresses=result.items||[];
  const productResult=await mnBackend2StaffRequest('mnCatalogListProducts',{filters:{limit:100,offset:0}});
  state.products=productResult.items||[];
  state.staffCustomer=(window.__mnStaffCustomerResults||[]).find(x=>x.customerId===customerId)||{customerId:customerId};
  const options=addresses.length?await mnBackend2StaffRequest('mnCatalogListCustomerDeliveryOptions',{input:{customer_id:customerId,address_id:addresses[0].address_id}}):{items:[]};
  const panel=$('#mn-staff-panel');
  if(!addresses.length){panel.innerHTML='<p class="mn-empty">Khách hàng chưa có địa chỉ giao hàng. Hãy bổ sung địa chỉ trước khi lên đơn.</p><button class="mn-link" data-staff="create-order">Quay lại tìm khách</button>';return;}
  panel.innerHTML='<h3>Lên đơn · '+esc(state.staffCustomer.customerName||state.staffCustomer.customerCode||customerId)+'</h3>'+
    '<form class="mn-form-grid" data-form="staff-order-quote"><input type="hidden" name="customer_id" value="'+esc(customerId)+'">'+
    '<label>Địa chỉ giao hàng<select name="address_id" required>'+addresses.map(x=>'<option value="'+esc(x.address_id)+'">'+esc(x.recipient_name+' · '+x.address_line+', '+x.district+', '+x.province)+'</option>').join('')+'</select></label>'+
    '<label>Hình thức giao<select name="delivery_type" required>'+((options.items||[]).map(x=>'<option value="'+esc(x.deliveryType)+'">'+esc(x.deliveryType)+'</option>').join(''))+'</select></label>'+
    '<label>Sản phẩm<select name="product_id" required>'+state.products.map(x=>'<option value="'+esc(x.productId)+'">'+esc(x.sku+' · '+x.productName)+'</option>').join('')+'</select></label>'+
    '<label>Số lượng<input type="number" name="quantity" min="0.001" step="0.001" value="1" required></label>'+
    '<label>Thời gian giao mong muốn<input type="datetime-local" name="requested_delivery_at"></label>'+
    '<label class="mn-span-2">Ghi chú nội bộ<textarea name="internal_note" rows="2"></textarea></label>'+
    '<label class="mn-span-2">Ghi chú khách hàng<textarea name="customer_note" rows="2"></textarea></label>'+
    '<button class="mn-btn mn-primary" type="submit" '+(!state.products.length||!(options.items||[]).length?'disabled':'')+'>Báo giá đơn hàng</button></form>';
}
async function mnStaffOrderQuote(data,panel){
  const price=await mnBackend2StaffRequest('mnCatalogQuotePrice',{input:{
    customer_id:data.customer_id,product_id:data.product_id,
    unit_id:(state.products.find(x=>x.productId===data.product_id)||{}).unitId,
    quantity:Number(data.quantity)
  }});
  const gross=Math.round(Number(price.unitPrice)*Number(data.quantity));
  const tax=await mnBackend2StaffRequest('mnCatalogQuoteTax',{input:{
    customer_id:data.customer_id,product_id:data.product_id,amount:gross
  }});
  const net=tax.taxIncluded?gross-Number(tax.taxAmount):gross;
  const delivery=await mnBackend2StaffRequest('mnCatalogQuoteDeliveryFee',{input:{
    customer_id:data.customer_id,address_id:data.address_id,
    delivery_type:data.delivery_type,merchandise_subtotal:net
  }});
  const grand=net+Number(tax.taxAmount)+Number(delivery.deliveryFee);
  state.staffOrder={data:data,unitId:price.unitId,grandTotal:grand};
  panel.innerHTML='<h3>Kiểm tra báo giá</h3><div class="mn-address"><p>'+esc(price.productName)+' · '+esc(price.sku)+'</p>'+
    '<p>Số lượng: '+data.quantity+' × '+money(price.unitPrice)+'</p><p>VAT '+tax.taxRatePercent+'%: '+money(tax.taxAmount)+
    '</p><p>Phí giao: '+money(delivery.deliveryFee)+'</p><h2>Tổng dự kiến: '+money(grand)+
    '</h2><small>Khách hàng: '+esc(state.staffCustomer.customerName||data.customer_id)+'</small></div>'+
    '<p class="mn-muted">Giá được máy chủ tính lại khi lưu đơn. Đơn được tạo ở trạng thái DRAFT.</p>'+
    '<button class="mn-btn mn-primary" data-action="staff-order-place">Lưu đơn nháp</button>'+
    '<button class="mn-btn mn-outline" data-staff="create-order">Hủy / chọn khách khác</button>';
}
async function mnStaffOrderPlace(){
  const saved=state.staffOrder;
  if(!saved) throw new Error('Vui lòng báo giá lại đơn hàng.');
  const d=saved.data,u=state.staff.user||{},isSales=(u.roleCodes||[]).includes('SALES');
  const result=await mnBackend2StaffRequest('mnOrderCreateDraft',{input:{
    idempotency_key:'STAFF-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,14),
    customer_id:d.customer_id,address_id:d.address_id,delivery_type:d.delivery_type,
    requested_delivery_at:d.requested_delivery_at,customer_note:d.customer_note,
    internal_note:d.internal_note,order_source:isSales?'SALES':'INTERNAL',
    items:[{product_id:d.product_id,unit_id:saved.unitId,quantity:Number(d.quantity)}]
  }});
  state.staffOrder=null;
  note('Đã tạo đơn nháp '+result.orderCode+'.');
  await loadStaff('orders');
}

async function submit(e){const f=e.target.closest('form[data-form]');if(!f)return;e.preventDefault();const b=$('button[type="submit"],button:not([type])',f),d=Object.fromEntries(new FormData(f).entries());await task(b,async()=>{if(f.dataset.form==='warehouse-create'){await mnBackend2StaffRequest('mnInventoryCreateWarehouse',{input:d});f.reset();note('Đã tạo kho hàng.');}else if(f.dataset.form==='vehicle-create'){await mnBackend2StaffRequest('mnDeliveryCreateVehicle',{input:{vehicle_code:d.vehicle_code,license_plate:d.license_plate,vehicle_type:d.vehicle_type,payload_capacity_kg:Number(d.payload_capacity_kg),volume_capacity_m3:d.volume_capacity_m3===''?'':Number(d.volume_capacity_m3)}});f.reset();note('Đã tạo phương tiện.');}else if(f.dataset.form==='shipment-plan'){await mnCreatePlannedShipment(d);}else if(f.dataset.form==='finance-customer-search'){const r=await mnBackend2StaffRequest('mnCrmSearchCustomers',{filters:{query:d.query,limit:20,offset:0}}),t=$('#mn-finance-customer-results');t.innerHTML=(r.items||[]).map(x=>'<article class="mn-address"><strong>'+esc(x.customerName)+'</strong><p>'+esc(x.customerCode||'')+' · '+esc(x.phone||'')+'</p><button class="mn-link" data-action="finance-customer-ledger" data-id="'+esc(x.customerId)+'">Xem công nợ</button></article>').join('')||'<p class="mn-empty">Không tìm thấy khách hàng.</p>';}else if(f.dataset.form==='finance-supplier-search'){const r=await mnBackend2StaffRequest('mnFinanceGetSupplierLedger',{counterpartyCode:d.counterparty_code}),t=$('#mn-finance-ledger-result');t.innerHTML='<h4>Sổ công nợ nhà cung cấp</h4><div class="mn-address"><h2>'+money(r.balance)+'</h2><small>Số dư theo mã đối tác '+esc(r.counterpartyCode)+'</small></div>'+(r.entries||[]).map(x=>'<article class="mn-address"><strong>'+esc(x.entry_type)+' · '+money(x.amount)+'</strong><p>'+esc(x.entry_at)+' · '+esc(x.reference_code||'')+'</p><p>'+esc(x.description||'')+'</p></article>').join('');}else if(f.dataset.form==='delivery-outcome'){const r=await mnBackend2StaffRequest('mnDeliveryUpdateItem',{shipmentItemId:d.shipment_item_id,input:{quantity_delivered:Number(d.quantity_delivered),quantity_failed:Number(d.quantity_failed),quantity_returned:Number(d.quantity_returned),notes:d.notes}});note('Đã cập nhật kết quả giao hàng.');if(state.currentShipmentId)await mnLoadShipmentTracking(state.currentShipmentId);}else if(f.dataset.form==='staff-customer-search'){const r=await mnBackend2StaffRequest('mnCrmSearchCustomers',{filters:{query:d.query,limit:20,offset:0}});window.__mnStaffCustomerResults=r.items||[];const target=$('#mn-staff-customer-results');target.innerHTML=(r.items||[]).map(x=>'<article class="mn-address"><strong>'+esc(x.customerName)+'</strong><p>'+esc(x.customerCode||'')+' · '+esc(x.phone||'')+' · '+esc(x.customerType||'')+'</p><button class="mn-btn mn-outline" data-action="staff-select-customer" data-id="'+esc(x.customerId)+'">Chọn khách hàng</button></article>').join('')||'<p class="mn-empty">Không tìm thấy khách hàng trong phạm vi được phân quyền.</p>';}else if(f.dataset.form==='staff-order-quote'){await mnStaffOrderQuote(d,$('#mn-staff-panel'));}else if(f.dataset.form==='customer-login'){await loginCustomer(d.phone,d.password);state.customer=await getCurrentCustomerSession();render();note('Đăng nhập thành công.');}else if(f.dataset.form==='register'){await registerCustomer(d);state.customer=await getCurrentCustomerSession();render();note('Đăng ký thành công.');}else if(f.dataset.form==='staff-login'){await loginStaff(d.phone,d.password);state.staff=await getCurrentStaffSession();state.view='staff';render();note('Đăng nhập nhân viên thành công.');}else if(f.dataset.form==='address'){await addCustomerAddress({...d,idempotency_key:'ADDR-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10)});f.reset();await loadCustomer('addresses');note('Đã lưu địa chỉ.');}else if(f.dataset.form==='checkout-quote'){await mnCheckoutQuote(d,$('#mn-customer-panel'));}else if(f.dataset.form==='staff-create'){await createStaffUser({...d,roleCodes:[d.roleCode]});f.reset();note('Đã tạo tài khoản nhân viên.');}});}
function change(e){if(e.target.name==='address_id'&&e.target.closest('form[data-form="checkout-quote"]')){(async()=>{const r=await mnBackend2Request('mnCatalogListCustomerDeliveryOptions',{input:{address_id:e.target.value}}),s=e.target.form.querySelector('[name="delivery_type"]');s.innerHTML=(r.items||[]).map(x=>'<option value="'+esc(x.deliveryType)+'">'+esc(x.deliveryType)+'</option>').join('');s.disabled=!(r.items||[]).length;})().catch(err=>note(err.message));return;}if(e.target.classList.contains('mn-cart-qty')){const i=Number(e.target.dataset.index),q=Math.max(1,Math.min(999,Number(e.target.value)||1));if(state.cart[i])state.cart[i].quantity=q;try{localStorage.setItem('mn_customer_cart_v1',JSON.stringify(state.cart));}catch(_){}return;}if(e.target.id==='mn-search'){const q=e.target.value.toLocaleLowerCase('vi');document.querySelectorAll('.mn-product').forEach((card,i)=>{const x=state.products[i]||{};card.hidden=!(String(x.productName||'').toLocaleLowerCase('vi').includes(q)||String(x.sku||'').toLocaleLowerCase('vi').includes(q));});}}
async function init(){if(!host())return;try{state.cart=JSON.parse(localStorage.getItem('mn_customer_cart_v1')||'[]');if(!Array.isArray(state.cart))state.cart=[];}catch(_){state.cart=[];}shell();host().addEventListener('change',change);try{const h=await mnBackend2Health();$('#mn-api-status').textContent='Backend 2 · '+h.status;$('#mn-api-status').classList.add('is-ready');}catch(e){$('#mn-api-status').textContent='Chưa kết nối TEST';$('#mn-api-status').title=e.message;$('#mn-api-status').classList.add('is-offline');}if(portalMode()==='staff'){try{const s=await getCurrentStaffSession();state.staff=s.authenticated?s:null;}catch(_){state.staff=null;}}else{try{const c=await getCurrentCustomerSession();state.customer=c.authenticated?c:null;}catch(_){state.customer=null;}}render();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();