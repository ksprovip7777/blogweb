/**
 * MN_PPTANSAIGON – Catalog, Pricing, VAT and Delivery Fee domain service.
 * Backend 2 only. All reads/writes go through MN_DB.
 *
 * Money is integer VND. tax_rate is expressed in percentage points:
 * 8 means 8%, 0 means exempt. This convention is explicit in quote snapshots.
 * Delivery surcharge_json is not interpreted until its schema is formally defined.
 */

function mnCatalogRequire_(principal, permission) {
  mnAuthzRequirePermission_(principal, permission);
  return principal;
}

function mnCatalogRequireAny_(principal, permissions) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(permissions.some(code=>mnAuthzHasPermission_(principal,code)),
    'Bạn không có quyền thực hiện thao tác này.');
  return principal;
}

function mnCatalogText_(value, label) {
  const out = String(value == null ? '' : value).trim();
  mnAssert_(out, 'Thiếu ' + label + '.');
  return out;
}

function mnCatalogMoney_(value, label, allowZero) {
  mnAssert_(value !== '' && value !== null && value !== undefined, label + ' không được để trống.');
  const n = Number(value);
  mnAssert_(Number.isFinite(n) && Number.isInteger(n) &&
    (allowZero ? n >= 0 : n > 0), label + ' phải là số nguyên VND hợp lệ.');
  return n;
}

function mnCatalogDateMs_(value, fallback) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = typeof value === 'number'
    ? value
    : (value instanceof Date ? value.getTime() : Date.parse(value));
  mnAssert_(Number.isFinite(n), 'Ngày hiệu lực không hợp lệ.');
  return n;
}

function mnCatalogActive_(row) {
  return !!row && String(row.status) === 'ACTIVE';
}

function mnCatalogJson_(value, label) {
  if (value === '' || value === null || value === undefined) return '';
  if (typeof value === 'string') {
    JSON.parse(value);
    return value;
  }
  mnAssert_(typeof value === 'object', label + ' phải là JSON.');
  return JSON.stringify(value);
}

function mnCatalogEffective_(from, to, at) {
  const t = mnCatalogDateMs_(at, Date.now());
  return mnCatalogDateMs_(from, -Infinity) <= t &&
    t <= mnCatalogDateMs_(to, Infinity);
}

function mnCatalogRangeOverlap_(a1, a2, b1, b2) {
  return mnCatalogDateMs_(a1, -Infinity) <= mnCatalogDateMs_(b2, Infinity) &&
    mnCatalogDateMs_(b1, -Infinity) <= mnCatalogDateMs_(a2, Infinity);
}

function mnCatalogQuantityOverlap_(a, b) {
  const amin = a.min_quantity === '' || a.min_quantity == null ? -Infinity : Number(a.min_quantity);
  const amax = a.max_quantity === '' || a.max_quantity == null ? Infinity : Number(a.max_quantity);
  const bmin = b.min_quantity === '' || b.min_quantity == null ? -Infinity : Number(b.min_quantity);
  const bmax = b.max_quantity === '' || b.max_quantity == null ? Infinity : Number(b.max_quantity);
  return amin <= bmax && bmin <= amax;
}


function mnCatalogResolveCustomer_(input, principal) {
  input=input||{};
  let customerId=String(input.customer_id||'');
  if (principal.userType==='CUSTOMER') {
    mnAssert_(!customerId || customerId===String(principal.customerId),
      'Không được báo giá cho hồ sơ khách hàng khác.');
    customerId=String(principal.customerId);
  }
  mnAssert_(customerId,'Thiếu customer_id để xác định chính sách giá/VAT.');
  mnAuthzRequireCustomerScope_(principal,customerId);
  const customer=MN_DB.byId('Customers',customerId);
  mnAssert_(customer && String(customer.status)==='ACTIVE','Hồ sơ khách hàng không hoạt động.');
  return customer;
}

function mnCatalogNormalizeZonePart_(value) {
  return String(value||'').trim().toLocaleUpperCase('vi');
}

function mnCatalogNormalizeProvinceCanon_(value) {
  const s = String(value || '').trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
    .replace(/^(THANH PHO|TINH|TP)\s+/, '').trim();
  if (!s || s === 'HCM' || s === 'TP HCM' || s === 'TPHCM' || s === 'HO CHI MINH' || s === 'SAI GON' || s === 'SAIGON') {
    return s ? 'HCM' : '';
  }
  if (s === 'HN' || s === 'HA NOI' || s === 'HANOI') return 'HA NOI';
  if (s === 'DN' || s === 'DA NANG') return 'DA NANG';
  if (s === 'HP' || s === 'HAI PHONG') return 'HAI PHONG';
  if (s === 'CT' || s === 'CAN THO') return 'CAN THO';
  return s;
}

function mnCatalogProvinceMatches_(ruleProv, addrProv) {
  const r = mnCatalogNormalizeZonePart_(ruleProv);
  const a = mnCatalogNormalizeZonePart_(addrProv);
  if (!r || !a) return false;
  if (r === a) return true;
  return mnCatalogNormalizeProvinceCanon_(r) === mnCatalogNormalizeProvinceCanon_(a);
}

/**
 * Admin-maintained delivery-zone mapping.
 * Input: [{province, district?, ward?, zone_code}].
 * More-specific address rules win; equal-specificity conflicts are rejected.
 */
function mnCatalogSetDeliveryZoneMap_(rules, principal) {
  mnCatalogRequire_(principal,'DELIVERY_FEE.MANAGE');
  mnAssert_(Array.isArray(rules) && rules.length>0,'Danh sách vùng giao hàng không hợp lệ.');
  const normalized=rules.map((rule,index)=>{
    const province=mnCatalogText_(rule.province,'tỉnh/thành tại dòng '+(index+1));
    const zoneCode=mnCatalogText_(rule.zone_code,'mã vùng tại dòng '+(index+1)).toUpperCase();
    return {
      province:mnCatalogNormalizeZonePart_(province),
      district:mnCatalogNormalizeZonePart_(rule.district),
      ward:mnCatalogNormalizeZonePart_(rule.ward),
      zone_code:zoneCode
    };
  });
  const keys=new Set();
  normalized.forEach(rule=>{
    const key=[rule.province,rule.district,rule.ward].join('|');
    mnAssert_(!keys.has(key),'Bản đồ vùng giao có địa chỉ trùng: '+key);
    keys.add(key);
  });
  const existing=MN_DB.all('SystemSettings').find(row=>row.setting_key==='DELIVERY_ZONE_MAP');
  const value=JSON.stringify({version:1,rules:normalized});
  if (existing) {
    return MN_DB.update('SystemSettings',existing.setting_id,{
      setting_value:value,setting_group:'DELIVERY',
      description:'Bản đồ địa chỉ sang vùng phí giao hàng',
      version:Number(existing.version||0)+1,updated_by:principal.userId
    },principal.userId,'Update delivery zone map');
  }
  return MN_DB.insert('SystemSettings',{
    setting_id:mnId_(),setting_key:'DELIVERY_ZONE_MAP',setting_value:value,
    setting_group:'DELIVERY',description:'Bản đồ địa chỉ sang vùng phí giao hàng',
    updated_by:principal.userId,updated_at:mnNow_(),version:1
  },principal.userId);
}

function mnCatalogResolveDeliveryZone_(address) {
  const setting=MN_DB.all('SystemSettings').find(row=>row.setting_key==='DELIVERY_ZONE_MAP');
  if (!setting) return '';
  const config=JSON.parse(setting.setting_value);
  const province=mnCatalogNormalizeZonePart_(address.province);
  const district=mnCatalogNormalizeZonePart_(address.district);
  const ward=mnCatalogNormalizeZonePart_(address.ward);
  const matches=(config.rules||[]).filter(rule=>
    mnCatalogProvinceMatches_(rule.province, province) &&
    (!rule.district || rule.district===district) &&
    (!rule.ward || rule.ward===ward)
  );
  if (!matches.length) return '';
  matches.sort((a,b)=>
    Number(!!b.ward)-Number(!!a.ward) ||
    Number(!!b.district)-Number(!!a.district)
  );
  const best=matches[0];
  const specificity=Number(!!best.ward)+Number(!!best.district);
  const tied=matches.filter(rule=>
    Number(!!rule.ward)+Number(!!rule.district)===specificity
  );
  mnAssert_(new Set(tied.map(rule=>rule.zone_code)).size===1,
    'Bản đồ vùng giao có quy tắc đồng hạng xung đột; Admin cần rà soát.');
  return best.zone_code;
}

function mnCatalogNormalizeMediaUrl_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return typeof mnMediaNormalizeUrl_ === 'function' ? mnMediaNormalizeUrl_(s) : s;
}

function mnCatalogNormalizeGalleryJson_(raw) {
  const valid = mnCatalogJson_(raw, 'Thư viện ảnh');
  if (!valid) return '';
  try {
    const arr = JSON.parse(valid);
    if (Array.isArray(arr)) {
      return JSON.stringify(arr.map(item => {
        if (typeof item === 'string') return mnCatalogNormalizeMediaUrl_(item);
        if (item && typeof item === 'object' && item.url) {
          return Object.assign({}, item, { url: mnCatalogNormalizeMediaUrl_(item.url) });
        }
        return item;
      }));
    }
  } catch (_) {}
  return valid;
}

function mnCatalogCreateCategory_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  input = input || {};
  const code = mnCatalogText_(input.category_code, 'mã danh mục').toUpperCase();
  const name = mnCatalogText_(input.category_name, 'tên danh mục');
  if (input.parent_category_id) {
    const parent = MN_DB.byId('Categories', input.parent_category_id);
    mnAssert_(mnCatalogActive_(parent), 'Danh mục cha không tồn tại hoặc không hoạt động.');
  }
  return MN_DB.insert('Categories', {
    category_id:mnId_(),category_code:code,category_name:name,
    parent_category_id:input.parent_category_id || '',
    description:String(input.description || ''),sort_order:Number.isInteger(Number(input.sort_order)) ? Number(input.sort_order) : 0,
    image_url:mnCatalogNormalizeMediaUrl_(input.image_url || ''),status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreateUnit_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  input = input || {};
  return MN_DB.insert('Units', {
    unit_id:mnId_(),unit_code:mnCatalogText_(input.unit_code, 'mã đơn vị').toUpperCase(),
    unit_name:mnCatalogText_(input.unit_name, 'tên đơn vị'),
    description:String(input.description || ''),status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreateProduct_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  input = input || {};
  const category = MN_DB.byId('Categories', mnCatalogText_(input.category_id, 'danh mục'));
  const unit = MN_DB.byId('Units', mnCatalogText_(input.unit_id, 'đơn vị tính'));
  mnAssert_(mnCatalogActive_(category), 'Danh mục không hoạt động.');
  mnAssert_(mnCatalogActive_(unit), 'Đơn vị tính không hoạt động.');
  const row = {
    product_id:mnId_(),sku:mnCatalogText_(input.sku, 'SKU').toUpperCase(),
    barcode:String(input.barcode || ''),product_name:mnCatalogText_(input.product_name, 'tên sản phẩm'),
    category_id:category.category_id,unit_id:unit.unit_id,
    brand:String(input.brand || ''),material:String(input.material || ''),
    volume_ml:input.volume_ml === '' || input.volume_ml == null ? '' : Number(input.volume_ml),
    length_mm:input.length_mm === '' || input.length_mm == null ? '' : Number(input.length_mm),
    width_mm:input.width_mm === '' || input.width_mm == null ? '' : Number(input.width_mm),
    height_mm:input.height_mm === '' || input.height_mm == null ? '' : Number(input.height_mm),
    weight_gram:input.weight_gram === '' || input.weight_gram == null ? '' : Number(input.weight_gram),
    carton_quantity:input.carton_quantity === '' || input.carton_quantity == null ? '' : Number(input.carton_quantity),
    carton_weight_kg:input.carton_weight_kg === '' || input.carton_weight_kg == null ? '' : Number(input.carton_weight_kg),
    description:String(input.description || ''),
    specifications_json:mnCatalogJson_(input.specifications_json, 'Thông số sản phẩm'),
    main_image_url:mnCatalogNormalizeMediaUrl_(input.main_image_url || ''),
    gallery_json:mnCatalogNormalizeGalleryJson_(input.gallery_json),
    is_featured:input.is_featured === true,status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  };
  ['volume_ml','length_mm','width_mm','height_mm','weight_gram','carton_quantity','carton_weight_kg'].forEach(k=>{
    if (row[k] !== '') mnAssert_(Number.isFinite(row[k]) && row[k] >= 0, k + ' không hợp lệ.');
  });
  return MN_DB.insert('Products', row, principal.userId);
}

function mnCatalogCreatePriceList_(input, principal) {
  mnCatalogRequire_(principal, 'PRICE.MANAGE');
  input = input || {};
  if (input.customer_type) mnAssert_(['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER'].includes(String(input.customer_type)),
    'Nhóm khách hàng của bảng giá không hợp lệ.');
  const currency=String(input.currency||'VND').toUpperCase();
  mnAssert_(currency==='VND','Giai đoạn hiện tại chỉ hỗ trợ bảng giá VND.');
  const from = mnCatalogText_(input.valid_from, 'ngày bắt đầu bảng giá');
  mnCatalogDateMs_(from, null);
  if (input.valid_to) mnAssert_(mnCatalogDateMs_(input.valid_to, null) >= mnCatalogDateMs_(from, null),
    'Ngày kết thúc bảng giá phải sau ngày bắt đầu.');
  return MN_DB.insert('PriceLists', {
    price_list_id:mnId_(),price_list_code:mnCatalogText_(input.price_list_code, 'mã bảng giá').toUpperCase(),
    price_list_name:mnCatalogText_(input.price_list_name, 'tên bảng giá'),
    customer_type:String(input.customer_type || ''),currency:currency,
    valid_from:from,valid_to:input.valid_to || '',
    priority:Number.isInteger(Number(input.priority)) ? Number(input.priority) : 0,
    status:'ACTIVE',created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreatePriceListItem_(input, principal) {
  mnCatalogRequire_(principal, 'PRICE.MANAGE');
  input = input || {};
  const list = MN_DB.byId('PriceLists', mnCatalogText_(input.price_list_id, 'bảng giá'));
  const product = MN_DB.byId('Products', mnCatalogText_(input.product_id, 'sản phẩm'));
  const unit = MN_DB.byId('Units', mnCatalogText_(input.unit_id, 'đơn vị'));
  mnAssert_(mnCatalogActive_(list), 'Bảng giá không hoạt động.');
  mnAssert_(mnCatalogActive_(product), 'Sản phẩm không hoạt động.');
  mnAssert_(mnCatalogActive_(unit), 'Đơn vị không hoạt động.');
  const min = input.min_quantity === '' || input.min_quantity == null ? '' : Number(input.min_quantity);
  const max = input.max_quantity === '' || input.max_quantity == null ? '' : Number(input.max_quantity);
  if (min !== '') mnAssert_(Number.isFinite(min) && min > 0, 'Số lượng tối thiểu phải lớn hơn 0.');
  if (max !== '') mnAssert_(Number.isFinite(max) && max > 0, 'Số lượng tối đa phải lớn hơn 0.');
  if (min !== '' && max !== '') mnAssert_(min <= max, 'Số lượng tối thiểu không được lớn hơn tối đa.');
  const from = input.valid_from || list.valid_from;
  const to = input.valid_to || list.valid_to || '';
  mnAssert_(mnCatalogDateMs_(from, null) >= mnCatalogDateMs_(list.valid_from, null),
    'Ngày hiệu lực chi tiết giá không được trước bảng giá.');
  if (list.valid_to && to) mnAssert_(mnCatalogDateMs_(to, null) <= mnCatalogDateMs_(list.valid_to, null),
    'Ngày kết thúc chi tiết giá vượt thời hạn bảng giá.');
  const candidate = {min_quantity:min,max_quantity:max,valid_from:from,valid_to:to};
  const conflicts = MN_DB.all('PriceListItems').filter(old =>
    String(old.price_list_id) === String(list.price_list_id) &&
    String(old.product_id) === String(product.product_id) &&
    String(old.unit_id) === String(unit.unit_id) &&
    String(old.status) === 'ACTIVE' &&
    mnCatalogQuantityOverlap_(old,candidate) &&
    mnCatalogRangeOverlap_(old.valid_from || list.valid_from,old.valid_to || list.valid_to,
      candidate.valid_from,candidate.valid_to)
  );
  mnAssert_(!conflicts.length, 'Khoảng số lượng/thời gian bị chồng lấn với một mức giá đang hoạt động.');
  return MN_DB.insert('PriceListItems', {
    price_item_id:mnId_(),price_list_id:list.price_list_id,
    product_id:product.product_id,unit_id:unit.unit_id,
    unit_price:mnCatalogMoney_(input.unit_price,'Đơn giá',true),
    min_quantity:min,max_quantity:max,valid_from:from,valid_to:to,
    status:'ACTIVE',created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreateTaxRule_(input, principal) {
  mnCatalogRequire_(principal, 'TAX_RULE.MANAGE');
  input = input || {};
  mnAssert_(input.customer_type || input.product_id,
    'Quy tắc VAT phải có customer_type hoặc product_id.');
  if (input.customer_type) mnAssert_(['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER'].includes(String(input.customer_type)),
    'Nhóm khách hàng của quy tắc VAT không hợp lệ.');
  if (input.product_id) {
    const product = MN_DB.byId('Products', input.product_id);
    mnAssert_(mnCatalogActive_(product), 'Sản phẩm áp dụng VAT không hoạt động.');
  }
  mnAssert_(input.tax_rate !== '' && input.tax_rate !== null && input.tax_rate !== undefined,
    'Phải cấu hình thuế suất VAT.');
  const rate = Number(input.tax_rate);
  mnAssert_(Number.isFinite(rate) && rate >= 0 && rate <= 100,
    'tax_rate phải từ 0 đến 100 (đơn vị phần trăm).');
  const from = mnCatalogText_(input.valid_from, 'ngày bắt đầu VAT');
  mnCatalogDateMs_(from, null);
  if (input.valid_to) mnAssert_(mnCatalogDateMs_(input.valid_to,null) >= mnCatalogDateMs_(from,null),
    'Ngày kết thúc VAT phải sau ngày bắt đầu.');
  return MN_DB.insert('TaxRules', {
    tax_rule_id:mnId_(),rule_name:mnCatalogText_(input.rule_name,'tên quy tắc VAT'),
    customer_type:String(input.customer_type || ''),product_id:input.product_id || '',
    tax_rate:rate,tax_included:input.tax_included === true,
    priority:Number.isInteger(Number(input.priority)) ? Number(input.priority) : 0,
    valid_from:from,valid_to:input.valid_to || '',status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogCreateDeliveryFeeRule_(input, principal) {
  mnCatalogRequire_(principal, 'DELIVERY_FEE.MANAGE');
  input = input || {};
  const from = mnCatalogText_(input.valid_from, 'ngày bắt đầu phí giao');
  mnCatalogDateMs_(from,null);
  if (input.valid_to) mnAssert_(mnCatalogDateMs_(input.valid_to,null) >= mnCatalogDateMs_(from,null),
    'Ngày kết thúc phí giao phải sau ngày bắt đầu.');
  const minDistance = input.min_distance_km === '' || input.min_distance_km == null ? '' : Number(input.min_distance_km);
  const maxDistance = input.max_distance_km === '' || input.max_distance_km == null ? '' : Number(input.max_distance_km);
  if (minDistance !== '') mnAssert_(Number.isFinite(minDistance) && minDistance >= 0,'Khoảng cách tối thiểu không hợp lệ.');
  if (maxDistance !== '') mnAssert_(Number.isFinite(maxDistance) && maxDistance >= 0,'Khoảng cách tối đa không hợp lệ.');
  if (minDistance !== '' && maxDistance !== '') mnAssert_(minDistance <= maxDistance,'Khoảng cách tối thiểu vượt tối đa.');
  const feePerKm = input.fee_per_km === '' || input.fee_per_km == null ? '' : mnCatalogMoney_(input.fee_per_km,'Phí mỗi km',true);
  const minFee = input.min_fee === '' || input.min_fee == null ? '' : mnCatalogMoney_(input.min_fee,'Phí tối thiểu',true);
  const freeThreshold = input.free_shipping_threshold === '' || input.free_shipping_threshold == null
    ? '' : mnCatalogMoney_(input.free_shipping_threshold,'Ngưỡng miễn phí giao',true);
  const surcharge = mnCatalogJson_(input.surcharge_json,'Phụ phí');
  mnAssert_(!surcharge, 'Chưa thể tạo quy tắc có surcharge_json: cần chốt cấu trúc phụ phí trước khi tính.');
  return MN_DB.insert('DeliveryFeeRules', {
    fee_rule_id:mnId_(),rule_name:mnCatalogText_(input.rule_name,'tên quy tắc phí giao'),
    delivery_type:mnCatalogText_(input.delivery_type,'loại giao hàng').toUpperCase(),
    zone_code:String(input.zone_code || '').toUpperCase(),
    min_distance_km:minDistance,max_distance_km:maxDistance,
    base_fee:mnCatalogMoney_(input.base_fee,'Phí cơ bản',true),
    fee_per_km:feePerKm,min_fee:minFee,free_shipping_threshold:freeThreshold,
    surcharge_json:'',priority:Number.isInteger(Number(input.priority)) ? Number(input.priority) : 0,
    valid_from:from,valid_to:input.valid_to || '',status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  }, principal.userId);
}

function mnCatalogQuotePriceForType_(input, customerType) {
  input = input || {};
  const product = MN_DB.byId('Products', mnCatalogText_(input.product_id,'sản phẩm'));
  const unit = MN_DB.byId('Units', mnCatalogText_(input.unit_id,'đơn vị'));
  mnAssert_(mnCatalogActive_(product) && mnCatalogActive_(unit),'Sản phẩm hoặc đơn vị không hoạt động.');
  const qty = Number(input.quantity);
  mnAssert_(Number.isFinite(qty) && qty > 0,'Số lượng phải lớn hơn 0.');
  const at = input.at || mnNow_();
  const cType = String(customerType || 'RETAIL');
  const lists = MN_DB.all('PriceLists').filter(list =>
    mnCatalogActive_(list) && list.currency === 'VND' &&
    (!list.customer_type || String(list.customer_type) === cType) &&
    mnCatalogEffective_(list.valid_from,list.valid_to,at)
  );
  const reqMeta = mnCatalogUnitFactorForProduct_(product, unit, null);
  const candidates = [];
  const allProductItems = [];
  lists.forEach(list => {
    MN_DB.all('PriceListItems').forEach(item => {
      if (String(item.price_list_id) !== String(list.price_list_id) ||
          String(item.product_id) !== String(product.product_id) ||
          !mnCatalogActive_(item) ||
          !mnCatalogEffective_(item.valid_from || list.valid_from,item.valid_to || list.valid_to,at)) return;
      allProductItems.push({ list, item });
      if (String(item.unit_id) !== String(unit.unit_id)) return;
      const min = item.min_quantity === '' || item.min_quantity == null ? -Infinity : Number(item.min_quantity);
      const max = item.max_quantity === '' || item.max_quantity == null ? Infinity : Number(item.max_quantity);
      if (qty >= min && qty <= max) candidates.push({list,item,
        customerSpecific:!!list.customer_type,priority:Number(list.priority)||0,
        from:mnCatalogDateMs_(item.valid_from || list.valid_from,-Infinity)});
    });
  });

  if (candidates.length) {
    candidates.sort((a,b)=>
      Number(b.customerSpecific)-Number(a.customerSpecific) ||
      b.priority-a.priority || b.from-a.from
    );
    const top=candidates[0];
    const ties=candidates.filter(x=>Number(x.customerSpecific)===Number(top.customerSpecific) &&
      x.priority===top.priority && x.from===top.from);
    mnAssert_(ties.length===1,'Có nhiều bảng giá đồng hạng cùng phù hợp; cần Admin xử lý xung đột trước khi báo giá.');
    return {
      success:true,productId:product.product_id,sku:product.sku,productName:product.product_name,
      unitId:unit.unit_id,unitCode:unit.unit_code,quantity:qty,
      unitPrice:Number(top.item.unit_price),unitFactor:reqMeta.factor,
      baseUnitCode:reqMeta.baseUnitCode,derivedFromUnitCode:'',currency:'VND',
      priceListId:top.list.price_list_id,priceListCode:top.list.price_list_code,
      priceItemId:top.item.price_item_id,validAt:at,
      selection:{customerSpecific:top.customerSpecific,priority:top.priority}
    };
  }

  // Derived fallback across packaging hierarchy (CAI / HOP / LO / THUNG) when no direct row exists for requested unit_id
  const unitsById = {};
  MN_DB.all('Units').filter(mnCatalogActive_).forEach(u => { unitsById[String(u.unit_id)] = u; });
  const derivedExact = [];
  const derivedBase = [];
  if (reqMeta.pieceFactor > 0) {
    allProductItems.forEach(({ list, item }) => {
      const srcUnit = unitsById[String(item.unit_id)];
      if (!srcUnit) return;
      const srcMeta = mnCatalogUnitFactorForProduct_(product, srcUnit, unitsById);
      if (!(srcMeta.pieceFactor > 0)) return;
      const ratio = reqMeta.pieceFactor / srcMeta.pieceFactor;
      const eqQty = qty * ratio;
      const min = item.min_quantity === '' || item.min_quantity == null ? -Infinity : Number(item.min_quantity);
      const max = item.max_quantity === '' || item.max_quantity == null ? Infinity : Number(item.max_quantity);
      const entry = {
        list, item, srcUnit, ratio,
        derivedPrice: Math.round(Number(item.unit_price) * ratio),
        customerSpecific: !!list.customer_type,
        priority: Number(list.priority) || 0,
        from: mnCatalogDateMs_(item.valid_from || list.valid_from, -Infinity)
      };
      if (eqQty >= min && eqQty <= max) derivedExact.push(entry);
      else if (min <= 1) derivedBase.push(entry);
    });
  }
  const derivedPool = derivedExact.length ? derivedExact : derivedBase;
  mnAssert_(derivedPool.length,'Không tìm thấy mức giá có hiệu lực cho sản phẩm/số lượng/nhóm khách.');
  derivedPool.sort((a,b)=>
    Number(b.customerSpecific)-Number(a.customerSpecific) ||
    b.priority-a.priority || b.from-a.from
  );
  const dTop=derivedPool[0];
  const dTies=derivedPool.filter(x=>Number(x.customerSpecific)===Number(dTop.customerSpecific) &&
    x.priority===dTop.priority && x.from===dTop.from);
  mnAssert_(dTies.length===1,'Có nhiều bảng giá đồng hạng cùng phù hợp; cần Admin xử lý xung đột trước khi báo giá.');
  return {
    success:true,productId:product.product_id,sku:product.sku,productName:product.product_name,
    unitId:unit.unit_id,unitCode:unit.unit_code,quantity:qty,
    unitPrice:dTop.derivedPrice,unitFactor:reqMeta.factor,
    baseUnitCode:reqMeta.baseUnitCode,derivedFromUnitCode:String(dTop.srcUnit.unit_code || ''),
    currency:'VND',priceListId:dTop.list.price_list_id,priceListCode:dTop.list.price_list_code,
    priceItemId:dTop.item.price_item_id,validAt:at,
    selection:{customerSpecific:dTop.customerSpecific,priority:dTop.priority,derived:true}
  };
}

function mnCatalogQuotePrice_(input, principal) {
  mnCatalogRequire_(principal, 'PRICE.READ');
  input = input || {};
  const customer = mnCatalogResolveCustomer_(input, principal);
  return mnCatalogQuotePriceForType_(input, String(customer.customer_type || ''));
}

function mnCatalogQuoteTaxForType_(productId, customerType, amount, at, allowEmptyTable) {
  const base=mnCatalogMoney_(amount,'Giá trị tính VAT',true);
  const pId=String(productId||'');
  const cType=String(customerType||'RETAIL');
  const activeTaxRules = MN_DB.all('TaxRules').filter(mnCatalogActive_);
  const matches=activeTaxRules.filter(rule =>
    (!rule.product_id || String(rule.product_id)===pId) &&
    (!rule.customer_type || String(rule.customer_type)===cType) &&
    mnCatalogEffective_(rule.valid_from,rule.valid_to,at)
  );
  if (!matches.length && allowEmptyTable === true && activeTaxRules.length === 0) {
    return {
      success:true,taxRuleId:'',ruleName:'Chưa cấu hình quy tắc VAT (tạm 0%)',
      taxRatePercent:0,taxIncluded:false,
      taxableAmount:base,taxAmount:0,
      totalAmount:base,taxRulePending:true,validAt:at
    };
  }
  mnAssert_(matches.length,'Không có quy tắc VAT phù hợp; không tự suy đoán thuế suất.');
  matches.sort((a,b)=>
    Number(!!b.product_id)-Number(!!a.product_id) ||
    Number(!!b.customer_type)-Number(!!a.customer_type) ||
    (Number(b.priority)||0)-(Number(a.priority)||0) ||
    mnCatalogDateMs_(b.valid_from,-Infinity)-mnCatalogDateMs_(a.valid_from,-Infinity)
  );
  const best=matches[0];
  const tied=matches.filter(r=>
    Number(!!r.product_id)===Number(!!best.product_id) &&
    Number(!!r.customer_type)===Number(!!best.customer_type) &&
    (Number(r.priority)||0)===(Number(best.priority)||0) &&
    mnCatalogDateMs_(r.valid_from,-Infinity)===mnCatalogDateMs_(best.valid_from,-Infinity)
  );
  mnAssert_(tied.length===1,'Có nhiều quy tắc VAT đồng hạng cùng phù hợp; cần Admin xử lý xung đột.');
  const rate=Number(best.tax_rate);
  const tax=best.tax_included
    ? Math.round(base*rate/(100+rate))
    : Math.round(base*rate/100);
  return {
    success:true,taxRuleId:best.tax_rule_id,ruleName:best.rule_name,
    taxRatePercent:rate,taxIncluded:best.tax_included,
    taxableAmount:base,taxAmount:tax,
    totalAmount:best.tax_included?base:base+tax,taxRulePending:false,validAt:at
  };
}

function mnCatalogQuoteTax_(input, principal) {
  mnCatalogRequireAny_(principal, ['TAX_RULE.READ','ORDER.CREATE']);
  input=input||{};
  const customer=mnCatalogResolveCustomer_(input,principal);
  const at=input.at||mnNow_();
  return mnCatalogQuoteTaxForType_(input.product_id, String(customer.customer_type||''), input.amount, at, false);
}

function mnCatalogQuoteDeliveryForAddressObj_(address, deliveryType, subtotal, distanceKm, at, allowEmptyTable) {
  const dType=mnCatalogText_(deliveryType,'loại giao hàng').toUpperCase();
  const moneySubtotal=mnCatalogMoney_(subtotal,'Tổng tiền hàng',true);
  if (dType==='COUNTER_PICKUP' && (!address || !address.province)) {
    return {
      success:true,feeRuleId:'',ruleName:'Nhận tại kho / Bán tại quầy',
      deliveryType:'COUNTER_PICKUP',zoneCode:'COUNTER',
      distanceKm:null,merchandiseSubtotal:moneySubtotal,
      baseFee:0,feePerKm:0,minFee:0,
      freeShippingThreshold:0,feeBeforeFreeShipping:0,
      deliveryFee:0,freeShipping:true,deliveryRulePending:false,validAt:at
    };
  }
  const zone=address ? mnCatalogResolveDeliveryZone_(address) : '';
  const distance=distanceKm === '' || distanceKm == null ? null : Number(distanceKm);
  if (distance !== null) mnAssert_(Number.isFinite(distance)&&distance>=0,'Khoảng cách giao hàng không hợp lệ.');
  const activeRules=MN_DB.all('DeliveryFeeRules').filter(mnCatalogActive_);
  const matches=activeRules.filter(rule=>
    String(rule.delivery_type).toUpperCase()===dType &&
    (!rule.zone_code || String(rule.zone_code).toUpperCase()===zone) &&
    (rule.min_distance_km==='' || rule.min_distance_km==null || (distance!==null && distance>=Number(rule.min_distance_km))) &&
    (rule.max_distance_km==='' || rule.max_distance_km==null || (distance!==null && distance<=Number(rule.max_distance_km))) &&
    mnCatalogEffective_(rule.valid_from,rule.valid_to,at)
  );
  if (!matches.length && allowEmptyTable === true && activeRules.length === 0) {
    return {
      success:true,feeRuleId:'',ruleName:'Chờ xác nhận phí giao theo địa chỉ & GPS',
      deliveryType:dType,zoneCode:zone,
      distanceKm:distance,merchandiseSubtotal:moneySubtotal,
      baseFee:0,feePerKm:0,minFee:null,
      freeShippingThreshold:null,feeBeforeFreeShipping:0,
      deliveryFee:0,freeShipping:false,deliveryRulePending:true,validAt:at
    };
  }
  mnAssert_(matches.length,'Không tìm thấy quy tắc phí giao phù hợp.');
  matches.sort((a,b)=>
    Number(!!b.zone_code)-Number(!!a.zone_code) ||
    (Number(b.priority)||0)-(Number(a.priority)||0) ||
    (Number(b.min_distance_km)||0)-(Number(a.min_distance_km)||0)
  );
  const best=matches[0];
  if (best.fee_per_km !== '' && best.fee_per_km != null) {
    mnAssert_(distance !== null, 'Quy tắc tính phí theo km yêu cầu distance_km.');
  }
  const tied=matches.filter(r=>
    Number(!!r.zone_code)===Number(!!best.zone_code) &&
    (Number(r.priority)||0)===(Number(best.priority)||0) &&
    (Number(r.min_distance_km)||0)===(Number(best.min_distance_km)||0)
  );
  mnAssert_(tied.length===1,'Có nhiều quy tắc phí giao đồng hạng cùng phù hợp; cần Admin xử lý xung đột.');
  mnAssert_(!best.surcharge_json,'Quy tắc có phụ phí chưa được hỗ trợ; không tự tính thiếu phụ phí.');
  const freeThreshold=best.free_shipping_threshold===''||best.free_shipping_threshold==null
    ? null:Number(best.free_shipping_threshold);
  let fee=Number(best.base_fee);
  if (distance!==null && best.fee_per_km!=='' && best.fee_per_km!=null)
    fee += distance*Number(best.fee_per_km);
  if (best.min_fee!=='' && best.min_fee!=null) fee=Math.max(fee,Number(best.min_fee));
  fee=Math.round(fee);
  const free=freeThreshold!==null && moneySubtotal>=freeThreshold;
  return {
    success:true,feeRuleId:best.fee_rule_id,ruleName:best.rule_name,
    deliveryType:best.delivery_type,zoneCode:best.zone_code||'',
    distanceKm:distance,merchandiseSubtotal:moneySubtotal,
    baseFee:Number(best.base_fee),feePerKm:best.fee_per_km===''?0:Number(best.fee_per_km),
    minFee:best.min_fee===''?null:Number(best.min_fee),
    freeShippingThreshold:freeThreshold,feeBeforeFreeShipping:fee,
    deliveryFee:free?0:fee,freeShipping:free,deliveryRulePending:false,validAt:at
  };
}

function mnCatalogQuoteDeliveryFee_(input, principal) {
  mnCatalogRequireAny_(principal, ['DELIVERY_FEE.READ','ORDER.CREATE']);
  input=input||{};
  const deliveryType=mnCatalogText_(input.delivery_type,'loại giao hàng').toUpperCase();
  const customer=mnCatalogResolveCustomer_(input,principal);
  const subtotal=mnCatalogMoney_(input.merchandise_subtotal,'Tổng tiền hàng',true);
  const at=input.at||mnNow_();
  if (deliveryType==='COUNTER_PICKUP' && !String(input.address_id||'').trim()) {
    return mnCatalogQuoteDeliveryForAddressObj_(null, 'COUNTER_PICKUP', subtotal, null, at, false);
  }
  const addressId=mnCatalogText_(input.address_id,'địa chỉ giao hàng');
  const address=MN_DB.byId('CustomerAddresses',addressId);
  mnAssert_(address && String(address.customer_id)===String(customer.customer_id) && String(address.status)==='ACTIVE',
    'Địa chỉ giao hàng không thuộc khách hàng hoặc không hoạt động.');
  return mnCatalogQuoteDeliveryForAddressObj_(address, deliveryType, subtotal, input.distance_km, at, false);
}


const MN_PUBLIC_STOREFRONT_CACHE_TTL_SEC = 180;
const MN_PUBLIC_I18N_TEXT_CACHE_TTL_SEC = 21600;
const MN_PUBLIC_SUPPORTED_LANGS = Object.freeze(['vi', 'en', 'zh-TW', 'zh-CN']);

function mnCatalogNormalizeLang_(rawLang) {
  const s = String(rawLang || '').trim();
  if (!s) return 'vi';
  const low = s.toLowerCase();
  if (low === 'vi' || low === 'vi-vn' || low === 'vn') return 'vi';
  if (low === 'en' || low === 'en-us' || low === 'en-gb') return 'en';
  if (low === 'zh-cn' || low === 'zh-hans' || low === 'zh-sg') return 'zh-CN';
  if (low === 'zh' || low === 'zh-tw' || low === 'zh-hant' || low === 'zh-hk') return 'zh-TW';
  return 'vi';
}

function mnCatalogStorefrontCacheKey_(lang) {
  let dbId = 'DEFAULT';
  try { dbId = typeof mnDbId_ === 'function' ? String(mnDbId_() || 'DEFAULT') : 'DEFAULT'; } catch (_) {}
  const normLang = mnCatalogNormalizeLang_(lang);
  return 'MN_PUBLIC_STOREFRONT_V3_' + dbId + '_' + normLang;
}

function mnCatalogInvalidateStorefrontCache_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const cache = CacheService.getScriptCache();
      const keys = MN_PUBLIC_SUPPORTED_LANGS.map(l => mnCatalogStorefrontCacheKey_(l));
      if (typeof cache.removeAll === 'function') cache.removeAll(keys);
      else keys.forEach(k => cache.remove(k));
    }
  } catch (_) {}
}

function mnCatalogTextCacheKey_(targetLang, text) {
  const str = String(text || '');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return 'MN_I18N_T2_' + targetLang + '_' + str.length + '_' + h.toString(36);
}

function mnCatalogParseI18nOverride_(rawJson, targetLang) {
  if (!rawJson) return null;
  try {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (!parsed || typeof parsed !== 'object' || !parsed.i18n || typeof parsed.i18n !== 'object') return null;
    const bag = parsed.i18n;
    const shortCode = targetLang.indexOf('zh') === 0 ? 'zh' : targetLang;
    const entry = bag[targetLang] || bag[targetLang.toLowerCase()] || bag[shortCode] || null;
    return (entry && typeof entry === 'object') ? entry : null;
  } catch (_) {
    return null;
  }
}

/**
 * Translates an array of unique Vietnamese strings into targetLang via LanguageApp,
 * backed by per-string ScriptCache (6h) and batched chunk calls for speed.
 * Always falls back safely to original Vietnamese if LanguageApp is unavailable or rate-limited.
 */
const MN_PUBLIC_I18N_GLOSSARY = Object.freeze({
  'cái': { en: 'pc', 'zh-TW': '個', 'zh-CN': '个' },
  'chiếc': { en: 'pc', 'zh-TW': '只', 'zh-CN': '只' },
  'bộ': { en: 'set', 'zh-TW': '組', 'zh-CN': '套' },
  'bộ 6': { en: 'Set of 6', 'zh-TW': '6入組', 'zh-CN': '6件套' },
  'bộ 12': { en: 'Set of 12', 'zh-TW': '12入組', 'zh-CN': '12件套' },
  'thùng': { en: 'carton', 'zh-TW': '箱', 'zh-CN': '箱' },
  'hộp': { en: 'box', 'zh-TW': '盒', 'zh-CN': '盒' },
  'lốc': { en: 'pack', 'zh-TW': '組', 'zh-CN': '组' },
  'cặp': { en: 'pair', 'zh-TW': '對', 'zh-CN': '对' },
  'chén': { en: 'bowl', 'zh-TW': '小碗', 'zh-CN': '小碗' },
  'tô': { en: 'bowl', 'zh-TW': '大碗', 'zh-CN': '大碗' },
  'bát': { en: 'bowl', 'zh-TW': '飯碗', 'zh-CN': '饭碗' },
  'dĩa': { en: 'plate', 'zh-TW': '盤子', 'zh-CN': '盘子' },
  'đĩa': { en: 'plate', 'zh-TW': '盤子', 'zh-CN': '盘子' },
  'bình': { en: 'pitcher', 'zh-TW': '水壺', 'zh-CN': '水壶' },
  'hũ': { en: 'jar', 'zh-TW': '儲物罐', 'zh-CN': '储物罐' },
  'lọ': { en: 'vase', 'zh-TW': '花瓶', 'zh-CN': '花瓶' },
  'ly quai': { en: 'handled mug', 'zh-TW': '帶柄玻璃杯', 'zh-CN': '带柄玻璃杯' },
  'ly rượu': { en: 'wine glass', 'zh-TW': '酒杯', 'zh-CN': '酒杯' },
  'thủy tinh': { en: 'Glass', 'zh-TW': '玻璃', 'zh-CN': '玻璃' },
  'thủy tinh cao cấp': { en: 'Crystal-Clear Glassware', 'zh-TW': '高級玻璃', 'zh-CN': '高级玻璃' },
  'thủy tinh chịu nhiệt': { en: 'Heat-Resistant Glass', 'zh-TW': '耐熱玻璃', 'zh-CN': '耐热玻璃' },
  'pha lê': { en: 'Crystal Glass', 'zh-TW': '水晶玻璃', 'zh-CN': '水晶玻璃' }
});

function mnCatalogTranslateBatch_(texts, targetLang) {
  const map = {};
  const unique = [];
  const seen = {};
  (texts || []).forEach(t => {
    const s = String(t || '').trim();
    if (!s || seen[s]) return;
    seen[s] = true;
    const gloss = MN_PUBLIC_I18N_GLOSSARY[s.toLowerCase()];
    if (gloss && (gloss[targetLang] || gloss.en)) {
      map[s] = gloss[targetLang] || gloss.en;
      return;
    }
    if (/^\s*[\d.,+\-/*×xX\s]+(ml|mm|cm|g|kg|l)?\s*$/i.test(s) || /^[A-Z0-9_-]{2,20}$/.test(s)) {
      map[s] = s;
      return;
    }
    unique.push(s);
  });
  if (!unique.length || targetLang === 'vi') return { map: map, status: 'SOURCE' };

  const cache = (typeof CacheService !== 'undefined' && CacheService.getScriptCache)
    ? CacheService.getScriptCache() : null;
  const uncached = [];

  if (cache) {
    try {
      const keyByText = {};
      const keys = [];
      unique.forEach(s => {
        const k = mnCatalogTextCacheKey_(targetLang, s);
        keyByText[s] = k;
        keys.push(k);
      });
      if (typeof cache.getAll === 'function') {
        const hits = cache.getAll(keys) || {};
        unique.forEach(s => {
          const v = hits[keyByText[s]];
          if (typeof v === 'string' && v.length) map[s] = v;
          else uncached.push(s);
        });
      } else {
        unique.forEach(s => {
          const v = cache.get(keyByText[s]);
          if (typeof v === 'string' && v.length) map[s] = v;
          else uncached.push(s);
        });
      }
    } catch (_) {
      unique.forEach(s => { if (!map[s]) uncached.push(s); });
    }
  } else {
    unique.forEach(s => uncached.push(s));
  }

  if (!uncached.length) return { map: map, status: 'CACHED' };
  if (typeof LanguageApp === 'undefined' || typeof LanguageApp.translate !== 'function') {
    return { map: map, status: 'FALLBACK' };
  }

  const SEP = '\n[[MN_I18N_SEP_91]]\n';
  const MAX_CHUNK_CHARS = 2200;
  const chunks = [];
  let cur = [];
  let curLen = 0;
  uncached.forEach(s => {
    const addLen = s.length + SEP.length;
    if (cur.length && (curLen + addLen) > MAX_CHUNK_CHARS) {
      chunks.push(cur);
      cur = [s];
      curLen = s.length;
    } else {
      cur.push(s);
      curLen += addLen;
    }
  });
  if (cur.length) chunks.push(cur);

  let translatedCount = 0;
  let failedCount = 0;
  const toCache = {};

  chunks.forEach(batch => {
    try {
      const joined = batch.join(SEP);
      const out = String(LanguageApp.translate(joined, 'vi', targetLang) || '');
      const parts = out.split(/\s*\[\[\s*MN_I18N_SEP_91\s*\]\]\s*/);
      if (parts.length === batch.length) {
        for (let i = 0; i < batch.length; i++) {
          const tr = String(parts[i] || '').trim();
          if (tr) {
            map[batch[i]] = tr;
            toCache[mnCatalogTextCacheKey_(targetLang, batch[i])] = tr;
            translatedCount++;
          }
        }
      } else {
        batch.forEach(item => {
          try {
            const single = String(LanguageApp.translate(item, 'vi', targetLang) || '').trim();
            if (single) {
              map[item] = single;
              toCache[mnCatalogTextCacheKey_(targetLang, item)] = single;
              translatedCount++;
            }
          } catch (_) { failedCount++; }
        });
      }
    } catch (_) {
      failedCount += batch.length;
    }
  });

  if (cache && Object.keys(toCache).length) {
    try {
      if (typeof cache.putAll === 'function') cache.putAll(toCache, MN_PUBLIC_I18N_TEXT_CACHE_TTL_SEC);
      else Object.keys(toCache).forEach(k => cache.put(k, toCache[k], MN_PUBLIC_I18N_TEXT_CACHE_TTL_SEC));
    } catch (_) {}
  }

  const status = failedCount === 0
    ? 'LIVE'
    : (translatedCount > 0 ? 'PARTIAL' : 'FALLBACK');
  return { map: map, status: status };
}

function mnCatalogLocalizeStorefront_(payload, targetLang, productSpecsById) {
  if (targetLang === 'vi') {
    payload.language = 'vi';
    payload.availableLanguages = ['vi', 'en', 'zh-TW'];
    payload.translationStatus = 'SOURCE';
    return payload;
  }

  const textsToTranslate = [];
  const productOverrides = {};
  const allProducts = [];
  const seenProd = {};
  const collectProduct = p => {
    if (!p || seenProd[p.productId]) return;
    seenProd[p.productId] = true;
    allProducts.push(p);
    const ov = mnCatalogParseI18nOverride_(productSpecsById[p.productId], targetLang);
    if (ov) productOverrides[p.productId] = ov;
    if (!(ov && ov.productName) && p.productName) textsToTranslate.push(p.productName);
    if (!(ov && ov.description) && p.description) textsToTranslate.push(p.description);
    if (!(ov && ov.material) && p.material) textsToTranslate.push(p.material);
    if (!(ov && ov.unitName) && p.unitName) textsToTranslate.push(p.unitName);
    if (!(ov && ov.categoryName) && p.categoryName) textsToTranslate.push(p.categoryName);
  };

  (payload.products || []).forEach(collectProduct);
  (payload.newProducts || []).forEach(collectProduct);
  (payload.bestSellers || []).forEach(collectProduct);
  (payload.categories || []).forEach(c => {
    if (c.categoryName) textsToTranslate.push(c.categoryName);
    if (c.description) textsToTranslate.push(c.description);
  });
  (payload.promotions || []).forEach(pr => {
    if (pr.campaignName) textsToTranslate.push(pr.campaignName);
    if (pr.description) textsToTranslate.push(pr.description);
  });

  const tr = mnCatalogTranslateBatch_(textsToTranslate, targetLang);
  const pick = (src, overrideVal) => {
    if (overrideVal && String(overrideVal).trim()) return String(overrideVal).trim();
    const key = String(src || '').trim();
    return (key && tr.map[key]) ? tr.map[key] : String(src || '');
  };

  const applyProduct = p => {
    const ov = productOverrides[p.productId] || {};
    const nextTiers = Array.isArray(p.priceTiers) ? p.priceTiers.map(tier => Object.assign({}, tier, {
      unitName: pick(tier.unitName)
    })) : [];
    return Object.assign({}, p, {
      productName: pick(p.productName, ov.productName || ov.name),
      categoryName: pick(p.categoryName, ov.categoryName),
      unitName: pick(p.unitName, ov.unitName),
      material: pick(p.material, ov.material),
      description: pick(p.description, ov.description),
      priceTiers: nextTiers
    });
  };

  payload.categories = (payload.categories || []).map(c => Object.assign({}, c, {
    categoryName: pick(c.categoryName),
    description: pick(c.description)
  }));
  payload.products = (payload.products || []).map(applyProduct);
  payload.newProducts = (payload.newProducts || []).map(applyProduct);
  payload.bestSellers = (payload.bestSellers || []).map(applyProduct);
  payload.promotions = (payload.promotions || []).map(pr => Object.assign({}, pr, {
    campaignName: pick(pr.campaignName),
    description: pick(pr.description)
  }));
  payload.language = targetLang;
  payload.availableLanguages = ['vi', 'en', 'zh-TW'];
  payload.translationStatus = tr.status;
  return payload;
}

/**
 * Public, read-only storefront feed built directly from live Backend 2 tables:
 * Categories, Units, Products, public/RETAIL PriceLists/PriceListItems,
 * aggregated SalesOrderItems sold counts (zero PII), and active PromotionCampaigns.
 * Supports Vietnamese (default) plus auto-translated English / Chinese cached per language.
 */
function mnCatalogGetPublicStorefront_(filters) {
  filters = filters || {};
  const targetLang = mnCatalogNormalizeLang_(filters.lang || filters.language || 'vi');
  const cacheKey = mnCatalogStorefrontCacheKey_(targetLang);
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const cached = CacheService.getScriptCache().get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.success === true && Array.isArray(parsed.categories)) return parsed;
      }
    }
  } catch (_) {}

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const activeCategories = MN_DB.all('Categories')
    .filter(mnCatalogActive_)
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) ||
      String(a.category_name || '').localeCompare(String(b.category_name || ''), 'vi'));

  const categoryById = {};
  activeCategories.forEach(c => { categoryById[String(c.category_id)] = c; });

  const unitById = {};
  MN_DB.all('Units').filter(mnCatalogActive_).forEach(u => { unitById[String(u.unit_id)] = u; });

  // Public display prices: only ACTIVE effective PriceLists with blank or RETAIL customer_type
  const publicPriceLists = MN_DB.all('PriceLists').filter(pl =>
    mnCatalogActive_(pl) &&
    (!pl.customer_type || String(pl.customer_type).trim().toUpperCase() === 'RETAIL') &&
    mnCatalogEffective_(pl.valid_from, pl.valid_to, nowIso)
  ).sort((a, b) =>
    Number(String(b.customer_type || '').toUpperCase() === 'RETAIL') - Number(String(a.customer_type || '').toUpperCase() === 'RETAIL') ||
    (Number(b.priority) || 0) - (Number(a.priority) || 0)
  );
  const publicPriceListPriority = {};
  publicPriceLists.forEach((pl, idx) => { publicPriceListPriority[String(pl.price_list_id)] = idx; });

  const publicPriceByProduct = {};
  const publicTiersByProduct = {};
  if (publicPriceLists.length) {
    MN_DB.all('PriceListItems').forEach(item => {
      if (!mnCatalogActive_(item)) return;
      const listRank = publicPriceListPriority[String(item.price_list_id)];
      if (listRank === undefined) return;
      if (!mnCatalogEffective_(item.valid_from, item.valid_to, nowIso)) return;
      const minQty = item.min_quantity === '' || item.min_quantity == null ? 1 : Number(item.min_quantity);
      const maxQty = item.max_quantity === '' || item.max_quantity == null ? null : Number(item.max_quantity);
      const price = Number(item.unit_price);
      if (!Number.isFinite(price) || price <= 0) return;
      const pid = String(item.product_id);
      const pl = publicPriceLists[listRank] || {};
      const u = unitById[String(item.unit_id)] || {};
      if (!publicTiersByProduct[pid]) publicTiersByProduct[pid] = [];
      publicTiersByProduct[pid].push({
        rank: listRank,
        minQuantity: minQty,
        maxQuantity: maxQty,
        unitPrice: price,
        unitId: String(item.unit_id || ''),
        unitCode: String(u.unit_code || ''),
        unitName: String(u.unit_name || ''),
        priceListCode: String(pl.price_list_code || '')
      });
      if (minQty > 1) return;
      const prev = publicPriceByProduct[pid];
      if (!prev || listRank < prev.rank || (listRank === prev.rank && price < prev.price)) {
        publicPriceByProduct[pid] = { rank: listRank, price: price };
      }
    });
  }

  // Public default RETAIL tax rates per product (so customer VAT preview matches TaxRules)
  let defaultRetailTax = { rate: 0, included: false, rank: -1 };
  const productRetailTaxById = {};
  MN_DB.all('TaxRules').forEach(tr => {
    if (!mnCatalogActive_(tr) || !mnCatalogEffective_(tr.valid_from, tr.valid_to, nowIso)) return;
    const cType = String(tr.customer_type || '').trim().toUpperCase();
    if (cType && cType !== 'RETAIL') return;
    const score = (cType === 'RETAIL' ? 1000 : 0) + (Number(tr.priority) || 0);
    const entry = { rate: Number(tr.tax_rate || 0), included: tr.tax_included === true, rank: score };
    if (tr.product_id) {
      const pid = String(tr.product_id);
      if (!productRetailTaxById[pid] || score > productRetailTaxById[pid].rank) {
        productRetailTaxById[pid] = entry;
      }
    } else if (score > defaultRetailTax.rank) {
      defaultRetailTax = entry;
    }
  });

  // Aggregated sold quantity per product across non-cancelled orders (no PII exposed)
  const validOrderIds = new Set();
  MN_DB.all('SalesOrders').forEach(o => {
    if (String(o.fulfillment_status || '').toUpperCase() !== 'CANCELLED') {
      validOrderIds.add(String(o.sales_order_id));
    }
  });
  const soldByProduct = {};
  if (validOrderIds.size > 0) {
    MN_DB.all('SalesOrderItems').forEach(line => {
      if (!validOrderIds.has(String(line.sales_order_id))) return;
      const pid = String(line.product_id);
      const qty = Number(line.quantity_ordered) || 0;
      if (qty > 0) soldByProduct[pid] = (soldByProduct[pid] || 0) + qty;
    });
  }

  const productCountByCat = {};
  const firstProdImgByCat = {};
  const productSpecsById = {};
  const activeProducts = MN_DB.all('Products')
    .filter(p => mnCatalogActive_(p) && !!categoryById[String(p.category_id)] && !!unitById[String(p.unit_id)])
    .map(row => {
      const cat = categoryById[String(row.category_id)];
      const unit = unitById[String(row.unit_id)];
      const cid = String(row.category_id);
      const pid = String(row.product_id);
      productCountByCat[cid] = (productCountByCat[cid] || 0) + 1;
      if (!firstProdImgByCat[cid] && row.main_image_url) firstProdImgByCat[cid] = String(row.main_image_url);
      if (row.specifications_json) productSpecsById[pid] = row.specifications_json;
      const priceEntry = publicPriceByProduct[pid];
      const bestTierRank = publicTiersByProduct[pid] && publicTiersByProduct[pid].length
        ? Math.min.apply(null, publicTiersByProduct[pid].map(t => t.rank))
        : 0;
      const seenTierKey = {};
      const priceTiers = (publicTiersByProduct[pid] || [])
        .filter(t => t.rank === bestTierRank)
        .sort((a, b) => a.minQuantity - b.minQuantity || a.unitPrice - b.unitPrice)
        .filter(t => {
          const tk = t.minQuantity + '|' + String(t.maxQuantity == null ? '' : t.maxQuantity) + '|' + t.unitId;
          if (seenTierKey[tk]) return false;
          seenTierKey[tk] = true;
          return true;
        })
        .slice(0, 6)
        .map(t => ({
          minQuantity: t.minQuantity,
          maxQuantity: t.maxQuantity,
          unitPrice: t.unitPrice,
          unitCode: t.unitCode,
          unitName: t.unitName,
          priceListCode: t.priceListCode
        }));
      let galleryImages = [];
      if (row.gallery_json) {
        try {
          const parsedGal = JSON.parse(String(row.gallery_json));
          if (Array.isArray(parsedGal)) {
            galleryImages = parsedGal.map(u => String(u || '').trim()).filter(Boolean).slice(0, 8);
          }
        } catch (_) {
          galleryImages = String(row.gallery_json).split(/[\r\n,;]+/).map(u => u.trim()).filter(Boolean).slice(0, 8);
        }
      }
      let publicSpecs = {};
      if (row.specifications_json) {
        try {
          const parsedSp = JSON.parse(String(row.specifications_json));
          if (parsedSp && typeof parsedSp === 'object' && !Array.isArray(parsedSp)) {
            Object.keys(parsedSp).forEach(k => {
              if (k === 'i18n') return;
              const v = parsedSp[k];
              if (v !== '' && v !== null && v !== undefined && typeof v !== 'object') {
                publicSpecs[k] = v;
              }
            });
          }
        } catch (_) {}
      }
      const taxCfg = productRetailTaxById[pid] || defaultRetailTax;
      const unitBundle = mnCatalogBuildProductUnitOptions_(row, publicTiersByProduct[pid] || [], unitById);
      const fallbackPubPrice = unitBundle.basePrice || (unitBundle.unitOptions[0] ? unitBundle.unitOptions[0].unitPrice : null);
      return {
        productId: String(row.product_id),
        sku: String(row.sku || ''),
        barcode: String(row.barcode || ''),
        productName: String(row.product_name || ''),
        categoryId: cid,
        categoryCode: cat ? String(cat.category_code || '') : '',
        categoryName: cat ? String(cat.category_name || '') : '',
        unitId: String(row.unit_id),
        unitCode: unit ? String(unit.unit_code || '') : '',
        unitName: unit ? String(unit.unit_name || '') : '',
        brand: String(row.brand || ''),
        material: String(row.material || ''),
        volumeMl: row.volume_ml === '' || row.volume_ml == null ? null : Number(row.volume_ml),
        lengthMm: row.length_mm === '' || row.length_mm == null ? null : Number(row.length_mm),
        widthMm: row.width_mm === '' || row.width_mm == null ? null : Number(row.width_mm),
        heightMm: row.height_mm === '' || row.height_mm == null ? null : Number(row.height_mm),
        weightGram: row.weight_gram === '' || row.weight_gram == null ? null : Number(row.weight_gram),
        cartonQuantity: row.carton_quantity === '' || row.carton_quantity == null ? null : Number(row.carton_quantity),
        cartonWeightKg: row.carton_weight_kg === '' || row.carton_weight_kg == null ? null : Number(row.carton_weight_kg),
        description: String(row.description || ''),
        specifications: publicSpecs,
        packaging: unitBundle.packaging,
        unitOptions: unitBundle.unitOptions,
        mainImageUrl: String(row.main_image_url || ''),
        galleryImages: galleryImages,
        isFeatured: row.is_featured === true,
        publicUnitPrice: priceEntry ? priceEntry.price : fallbackPubPrice,
        priceTiers: priceTiers,
        taxRate: Number(taxCfg.rate || 0),
        taxIncluded: taxCfg.included === true,
        soldCount: soldByProduct[String(row.product_id)] || 0,
        createdAt: String(row.created_at || '')
      };
    });

  const childCatsByParent = {};
  activeCategories.forEach(c => {
    const pid = String(c.parent_category_id || '');
    if (!pid) return;
    if (!childCatsByParent[pid]) childCatsByParent[pid] = [];
    childCatsByParent[pid].push(String(c.category_id));
  });
  const catMetaCache = {};
  const resolveCatRollup = (cid, seen) => {
    if (catMetaCache[cid]) return catMetaCache[cid];
    const visited = seen || new Set();
    if (visited.has(cid)) return { count: 0, image: '' };
    visited.add(cid);
    const c = categoryById[cid];
    let count = productCountByCat[cid] || 0;
    let img = (c && c.image_url) ? String(c.image_url) : (firstProdImgByCat[cid] || '');
    (childCatsByParent[cid] || []).forEach(childId => {
      const sub = resolveCatRollup(childId, visited);
      count += sub.count;
      if (!img && sub.image) img = sub.image;
    });
    const out = { count: count, image: img };
    catMetaCache[cid] = out;
    return out;
  };

  const categories = activeCategories.map(c => {
    const rollup = resolveCatRollup(String(c.category_id));
    return {
      categoryId: String(c.category_id),
      categoryCode: String(c.category_code || ''),
      categoryName: String(c.category_name || ''),
      parentCategoryId: String(c.parent_category_id || ''),
      description: String(c.description || ''),
      imageUrl: rollup.image,
      sortOrder: Number(c.sort_order) || 0,
      productCount: rollup.count
    };
  });

  const newProducts = activeProducts.slice().sort((a, b) =>
    (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) ||
    a.productName.localeCompare(b.productName, 'vi')
  ).slice(0, 8);

  const bestSellers = activeProducts.slice().sort((a, b) =>
    (b.soldCount - a.soldCount) ||
    (Number(b.isFeatured) - Number(a.isFeatured)) ||
    (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
  ).slice(0, 8);

  // Active promotional campaigns currently within an active time window
  const activeWindows = MN_DB.all('PromotionWindows').filter(w =>
    String(w.window_status) === 'ACTIVE' &&
    Number.isFinite(Date.parse(w.starts_at)) &&
    Number.isFinite(Date.parse(w.ends_at)) &&
    Date.parse(w.starts_at) <= now && now <= Date.parse(w.ends_at)
  );
  const activeCampaignIds = new Set(activeWindows.map(w => String(w.campaign_id)));
  const promotions = MN_DB.all('PromotionCampaigns').filter(c =>
    String(c.campaign_status) === 'ACTIVE' && activeCampaignIds.has(String(c.campaign_id))
  ).sort((a, b) =>
    (Number(b.campaign_priority) || 0) - (Number(a.campaign_priority) || 0) ||
    String(a.campaign_name || '').localeCompare(String(b.campaign_name || ''), 'vi')
  ).slice(0, 12).map(c => {
    const wins = activeWindows.filter(w => String(w.campaign_id) === String(c.campaign_id))
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    return {
      campaignId: String(c.campaign_id),
      campaignCode: String(c.campaign_code || ''),
      campaignName: String(c.campaign_name || ''),
      campaignType: String(c.campaign_type || ''),
      description: String(c.campaign_description || ''),
      audienceSummary: String(c.audience_summary || ''),
      stackingMode: String(c.stacking_mode || ''),
      priority: Number(c.campaign_priority) || 0,
      startsAt: wins[0] ? String(wins[0].starts_at || '') : '',
      endsAt: wins.length ? String(wins[wins.length - 1].ends_at || '') : '',
      deadlineNote: wins[0] ? String(wins[0].deadline_note || '') : ''
    };
  });

  const payload = mnCatalogLocalizeStorefront_({
    success: true,
    generatedAt: new Date(now).toISOString(),
    stats: {
      totalCategories: categories.length,
      totalProducts: activeProducts.length,
      totalActivePromotions: promotions.length
    },
    categories: categories,
    newProducts: newProducts,
    bestSellers: bestSellers,
    promotions: promotions,
    products: activeProducts.slice(0, 100)
  }, targetLang, productSpecsById);

  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache &&
        payload.translationStatus !== 'FALLBACK') {
      const serialized = JSON.stringify(payload);
      if (serialized.length < 95000) {
        CacheService.getScriptCache().put(cacheKey, serialized, MN_PUBLIC_STOREFRONT_CACHE_TTL_SEC);
      }
    }
  } catch (_) {}

  return payload;
}

/** Read-only product catalogue query for authenticated callers. */
function mnCatalogListProducts_(filters, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.READ');
  filters = filters || {};
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 50));
  const query = String(filters.query || '').trim().toLocaleLowerCase('vi');
  const categoryId = String(filters.category_id || '');
  const categoriesById={};
  MN_DB.all('Categories').forEach(c=>{categoriesById[String(c.category_id)]=c;});
  const unitsById={};
  const activeUnitsById={};
  MN_DB.all('Units').forEach(u=>{
    unitsById[String(u.unit_id)]=u;
    if (mnCatalogActive_(u)) activeUnitsById[String(u.unit_id)] = u;
  });
  const rows = MN_DB.all('Products').filter(row => {
    if (String(row.status) !== 'ACTIVE') return false;
    if (categoryId && String(row.category_id) !== categoryId) return false;
    if (filters.featured && row.is_featured !== true) return false;
    if (!query) return true;
    const cat = categoriesById[String(row.category_id)];
    return [row.sku, row.product_name, row.brand, row.material, cat ? cat.category_name : '']
      .some(v => String(v || '').toLocaleLowerCase('vi').includes(query));
  });
  rows.sort((a,b)=>String(a.product_name).localeCompare(String(b.product_name),'vi'));
  const offset = Math.max(0, Number(filters.offset) || 0);
  const nowIso = new Date().toISOString();
  const targetCustomerId = principal.userType === 'CUSTOMER' && principal.customerId
    ? String(principal.customerId)
    : (filters.customer_id ? String(filters.customer_id) : '');
  let custRec = null;
  if (targetCustomerId) {
    mnAuthzRequireCustomerScope_(principal, targetCustomerId);
    custRec = MN_DB.byId('Customers', targetCustomerId);
  }
  const customerUnitPref = custRec && mnCatalogActive_(custRec) ? mnCatalogComputeCustomerUnitPreference_(custRec.customer_id) : null;
  const prefCanon = customerUnitPref ? String(customerUnitPref.effectiveUnitCode || '') : '';
  const targetCType = custRec ? String(custRec.customer_type || 'RETAIL').trim().toUpperCase() : 'RETAIL';
  const effPls = MN_DB.all('PriceLists').filter(pl =>
    mnCatalogActive_(pl) &&
    (!pl.customer_type || String(pl.customer_type).trim().toUpperCase() === targetCType || String(pl.customer_type).trim().toUpperCase() === 'RETAIL') &&
    mnCatalogEffective_(pl.valid_from, pl.valid_to, nowIso)
  ).sort((a, b) =>
    Number(String(b.customer_type || '').toUpperCase() === targetCType) - Number(String(a.customer_type || '').toUpperCase() === targetCType) ||
    (Number(b.priority) || 0) - (Number(a.priority) || 0)
  );
  const plRankById = {};
  effPls.forEach((pl, i) => { plRankById[String(pl.price_list_id)] = { rank: i, code: String(pl.price_list_code || '') }; });
  const refByProd = {};
  const tiersByProd = {};
  MN_DB.all('PriceListItems').forEach(it => {
    if (!mnCatalogActive_(it) || !mnCatalogEffective_(it.valid_from, it.valid_to, nowIso)) return;
    const plMeta = plRankById[String(it.price_list_id)];
    if (!plMeta) return;
    const price = Number(it.unit_price);
    if (!Number.isFinite(price) || price <= 0) return;
    const minQ = it.min_quantity === '' || it.min_quantity == null ? 1 : Number(it.min_quantity);
    const maxQ = it.max_quantity === '' || it.max_quantity == null ? null : Number(it.max_quantity);
    const pid = String(it.product_id);
    const u = unitsById[String(it.unit_id)] || {};
    if (!tiersByProd[pid]) tiersByProd[pid] = [];
    tiersByProd[pid].push({
      rank: plMeta.rank, minQuantity: minQ, maxQuantity: maxQ, unitPrice: price,
      unitId: String(it.unit_id || ''), unitCode: String(u.unit_code || ''),
      unitName: String(u.unit_name || ''), priceListCode: plMeta.code
    });
    if (minQ <= 1 && (!refByProd[pid] || plMeta.rank < refByProd[pid].rank)) {
      refByProd[pid] = { rank: plMeta.rank, price: price };
    }
  });
  return {
    success:true,total:rows.length,offset,limit,
    preferredUnitCode:prefCanon,
    customerUnitPreference:customerUnitPref,
    items:rows.slice(offset,offset+limit).map(row=>{
      const cat = categoriesById[String(row.category_id)];
      const unit = unitsById[String(row.unit_id)];
      const pid = String(row.product_id);
      const rawTiers = tiersByProd[pid] || [];
      const winRank = rawTiers.length ? Math.min.apply(null, rawTiers.map(t => t.rank)) : 0;
      const priceTiers = rawTiers.filter(t => t.rank === winRank)
        .sort((a, b) => a.minQuantity - b.minQuantity || a.unitPrice - b.unitPrice)
        .slice(0, 6)
        .map(t => ({ minQuantity: t.minQuantity, maxQuantity: t.maxQuantity, unitPrice: t.unitPrice, unitCode: t.unitCode, unitName: t.unitName, priceListCode: t.priceListCode }));
      const unitBundle = mnCatalogBuildProductUnitOptions_(row, rawTiers, activeUnitsById);
      const prefOpt = prefCanon
        ? (unitBundle.unitOptions.find(o => o.canonicalCode === prefCanon) || unitBundle.unitOptions.find(o => o.isDefault) || unitBundle.unitOptions[0] || null)
        : (unitBundle.unitOptions.find(o => o.isDefault) || unitBundle.unitOptions[0] || null);
      return {
        productId:row.product_id,sku:row.sku,barcode:row.barcode,
        productName:row.product_name,categoryId:row.category_id,
        categoryCode:cat ? String(cat.category_code || '') : '',
        categoryName:cat ? String(cat.category_name || '') : '',
        categoryDescription:cat ? String(cat.description || '') : '',
        unitId:row.unit_id,
        unitCode:unit ? String(unit.unit_code || '') : '',
        unitName:unit ? String(unit.unit_name || '') : '',
        brand:row.brand,material:row.material,volumeMl:row.volume_ml,
        lengthMm:row.length_mm,widthMm:row.width_mm,heightMm:row.height_mm,
        weightGram:row.weight_gram,cartonQuantity:row.carton_quantity,
        cartonWeightKg:row.carton_weight_kg,description:row.description||'',
        specificationsJson:row.specifications_json||'',
        packaging:unitBundle.packaging,
        unitOptions:unitBundle.unitOptions,
        preferredUnitOption:prefOpt,
        mainImageUrl:row.main_image_url,galleryJson:row.gallery_json||'',
        isFeatured:row.is_featured,createdAt:row.created_at||'',
        refPrice:refByProd[pid]?refByProd[pid].price:(unitBundle.basePrice||null),
        priceTiers:priceTiers
      };
    })
  };
}

/** Status changes are soft-deletes and always retain the historical row. */
function mnCatalogSetStatus_(table, id, status, reason, principal) {
  const permissions = {
    Categories:'PRODUCT.MANAGE',Units:'PRODUCT.MANAGE',Products:'PRODUCT.MANAGE',
    PriceLists:'PRICE.MANAGE',PriceListItems:'PRICE.MANAGE',
    TaxRules:'TAX_RULE.MANAGE',DeliveryFeeRules:'DELIVERY_FEE.MANAGE'
  };
  mnAssert_(Object.prototype.hasOwnProperty.call(permissions,table),'Bảng không được phép đổi trạng thái.');
  mnCatalogRequire_(principal,permissions[table]);
  mnAssert_(['ACTIVE','INACTIVE'].includes(String(status)),'Trạng thái không hợp lệ.');
  mnAssert_(String(reason || '').trim(),'Bắt buộc ghi lý do thay đổi trạng thái.');
  const current=MN_DB.byId(table,id);
  mnAssert_(current,'Không tìm thấy bản ghi cần cập nhật.');
  if (String(current.status)===String(status)) return {success:true,unchanged:true,id};
  if (String(status)==='INACTIVE') {
    if (table==='Categories') {
      mnAssert_(!MN_DB.all('Products').some(row=>
        String(row.category_id)===String(id) && String(row.status)==='ACTIVE'),
        'Không thể ngừng danh mục khi còn sản phẩm hoạt động.');
      mnAssert_(!MN_DB.all('Categories').some(row=>
        String(row.parent_category_id)===String(id) && String(row.status)==='ACTIVE'),
        'Không thể ngừng danh mục khi còn danh mục con hoạt động.');
    }
    if (table==='Units') mnAssert_(!MN_DB.all('Products').some(row=>
      String(row.unit_id)===String(id) && String(row.status)==='ACTIVE'),
      'Không thể ngừng đơn vị khi còn sản phẩm hoạt động.');
  }
  if (String(status)==='ACTIVE') {
    if (table==='Categories' && current.parent_category_id) {
      mnAssert_(mnCatalogActive_(MN_DB.byId('Categories',current.parent_category_id)),
        'Không thể kích hoạt danh mục con khi danh mục cha không hoạt động.');
    }
    if (table==='Products') {
      mnAssert_(mnCatalogActive_(MN_DB.byId('Categories',current.category_id)) &&
        mnCatalogActive_(MN_DB.byId('Units',current.unit_id)),
        'Không thể kích hoạt sản phẩm khi danh mục hoặc đơn vị không hoạt động.');
    }
    if (table==='PriceListItems') {
      const list=MN_DB.byId('PriceLists',current.price_list_id);
      mnAssert_(mnCatalogActive_(list) &&
        mnCatalogActive_(MN_DB.byId('Products',current.product_id)) &&
        mnCatalogActive_(MN_DB.byId('Units',current.unit_id)),
        'Không thể kích hoạt mức giá khi bảng giá/sản phẩm/đơn vị không hoạt động.');
      const conflicts=MN_DB.all('PriceListItems').filter(row=>
        String(row.price_item_id)!==String(id) &&
        String(row.price_list_id)===String(current.price_list_id) &&
        String(row.product_id)===String(current.product_id) &&
        String(row.unit_id)===String(current.unit_id) &&
        String(row.status)==='ACTIVE' &&
        mnCatalogQuantityOverlap_(row,current) &&
        mnCatalogRangeOverlap_(row.valid_from||list.valid_from,row.valid_to||list.valid_to,
          current.valid_from||list.valid_from,current.valid_to||list.valid_to)
      );
      mnAssert_(!conflicts.length,'Không thể kích hoạt vì mức giá bị chồng lấn.');
    }
    if (table==='TaxRules' && current.product_id) {
      mnAssert_(mnCatalogActive_(MN_DB.byId('Products',current.product_id)),
        'Không thể kích hoạt VAT rule cho sản phẩm không hoạt động.');
    }
    if (table==='DeliveryFeeRules') mnAssert_(!current.surcharge_json,
      'Quy tắc có surcharge_json chưa được hỗ trợ tính phí.');
  }
  return MN_DB.update(table,id,{status:String(status)},principal.userId,String(reason).trim());
}


/** Update mutable product attributes; SKU remains an immutable business key. */
function mnCatalogUpdateProduct_(productId, changes, reason, principal) {
  mnCatalogRequire_(principal,'PRODUCT.MANAGE');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật sản phẩm.');
  const old=MN_DB.byId('Products',productId);
  mnAssert_(mnCatalogActive_(old),'Không tìm thấy sản phẩm đang hoạt động.');
  changes=changes||{};
  const allowed=[
    'product_name','barcode','category_id','unit_id','brand','material',
    'volume_ml','length_mm','width_mm','height_mm','weight_gram',
    'carton_quantity','carton_weight_kg','description','specifications_json',
    'main_image_url','gallery_json','is_featured'
  ];
  Object.keys(changes).forEach(key=>mnAssert_(allowed.includes(key),'Không được phép cập nhật trường Products.'+key));
  const patch=Object.assign({},changes);
  if (patch.product_name !== undefined) patch.product_name=mnCatalogText_(patch.product_name,'tên sản phẩm');
  if (patch.category_id !== undefined) {
    const category=MN_DB.byId('Categories',patch.category_id);
    mnAssert_(mnCatalogActive_(category),'Danh mục mới không hoạt động.');
  }
  if (patch.unit_id !== undefined) {
    const unit=MN_DB.byId('Units',patch.unit_id);
    mnAssert_(mnCatalogActive_(unit),'Đơn vị mới không hoạt động.');
  }
  ['volume_ml','length_mm','width_mm','height_mm','weight_gram','carton_quantity','carton_weight_kg'].forEach(key=>{
    if (patch[key] === undefined || patch[key] === '') return;
    patch[key]=Number(patch[key]);
    mnAssert_(Number.isFinite(patch[key]) && patch[key]>=0,key+' không hợp lệ.');
  });
  if (patch.specifications_json !== undefined) patch.specifications_json=mnCatalogJson_(patch.specifications_json,'Thông số sản phẩm');
  if (patch.main_image_url !== undefined) patch.main_image_url=mnCatalogNormalizeMediaUrl_(patch.main_image_url);
  if (patch.gallery_json !== undefined) patch.gallery_json=mnCatalogNormalizeGalleryJson_(patch.gallery_json);
  if (patch.is_featured !== undefined) mnAssert_(typeof patch.is_featured==='boolean','is_featured phải là TRUE/FALSE.');
  mnAssert_(Object.keys(patch).length>0,'Không có trường nào cần cập nhật.');
  return MN_DB.update('Products',productId,patch,principal.userId,String(reason).trim());
}

/** Update display fields while keeping category/unit codes stable. */
function mnCatalogUpdateCategory_(categoryId, changes, reason, principal) {
  mnCatalogRequire_(principal,'PRODUCT.MANAGE');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật danh mục.');
  const old=MN_DB.byId('Categories',categoryId);
  mnAssert_(mnCatalogActive_(old),'Không tìm thấy danh mục đang hoạt động.');
  changes=changes||{};
  const allowed=['category_name','parent_category_id','description','sort_order','image_url'];
  Object.keys(changes).forEach(k=>mnAssert_(allowed.includes(k),'Không được phép cập nhật Categories.'+k));
  const patch=Object.assign({},changes);
  if (patch.category_name!==undefined) patch.category_name=mnCatalogText_(patch.category_name,'tên danh mục');
  if (patch.parent_category_id!==undefined && patch.parent_category_id!=='') {
    let parentId=String(patch.parent_category_id);
    const visited=new Set([String(categoryId)]);
    while (parentId) {
      mnAssert_(!visited.has(parentId),'Không thể tạo vòng lặp phân cấp danh mục.');
      visited.add(parentId);
      const parent=MN_DB.byId('Categories',parentId);
      mnAssert_(mnCatalogActive_(parent),'Danh mục cha không hoạt động.');
      parentId=String(parent.parent_category_id||'');
    }
  }
  if (patch.sort_order!==undefined) {
    patch.sort_order=Number(patch.sort_order);
    mnAssert_(Number.isInteger(patch.sort_order),'sort_order phải là số nguyên.');
  }
  if (patch.image_url!==undefined) patch.image_url=mnCatalogNormalizeMediaUrl_(patch.image_url);
  mnAssert_(Object.keys(patch).length>0,'Không có trường nào cần cập nhật.');
  return MN_DB.update('Categories',categoryId,patch,principal.userId,String(reason).trim());
}

function mnCatalogUpdateUnit_(unitId, changes, reason, principal) {
  mnCatalogRequire_(principal,'PRODUCT.MANAGE');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật đơn vị.');
  const old=MN_DB.byId('Units',unitId);
  mnAssert_(mnCatalogActive_(old),'Không tìm thấy đơn vị đang hoạt động.');
  changes=changes||{};
  const allowed=['unit_name','description'];
  Object.keys(changes).forEach(k=>mnAssert_(allowed.includes(k),'Không được phép cập nhật Units.'+k));
  const patch=Object.assign({},changes);
  if (patch.unit_name!==undefined) patch.unit_name=mnCatalogText_(patch.unit_name,'tên đơn vị');
  mnAssert_(Object.keys(patch).length>0,'Không có trường nào cần cập nhật.');
  return MN_DB.update('Units',unitId,patch,principal.userId,String(reason).trim());
}


/**
 * Customer-safe delivery choices for one of the customer's active addresses.
 * Returns distinct delivery types only; pricing remains server-calculated.
 */
function mnCatalogListCustomerDeliveryOptions_(input,principal) {
  mnAuthzRequirePermission_(principal,'ORDER.CREATE');
  input=input||{};
  const customer=mnCatalogResolveCustomer_(input,principal);
  if (!String(input.address_id||'').trim()) {
    return {success:true,zoneCode:'COUNTER',items:[{deliveryType:'COUNTER_PICKUP'}]};
  }
  const addressId=mnCatalogText_(input.address_id,'địa chỉ giao hàng');
  const address=MN_DB.byId('CustomerAddresses',addressId);
  mnAssert_(address && String(address.customer_id)===String(customer.customer_id) &&
    String(address.status)==='ACTIVE','Địa chỉ giao hàng không thuộc khách hàng hoặc không hoạt động.');
  const zone=mnCatalogResolveDeliveryZone_(address);
  const now=Date.now();
  const rows=MN_DB.all('DeliveryFeeRules').filter(rule=>
    mnCatalogActive_(rule) &&
    (!rule.zone_code || String(rule.zone_code).toUpperCase()===zone) &&
    mnCatalogEffective_(rule.valid_from,rule.valid_to,now)
  );
  const types=[...new Set(rows.map(row=>String(row.delivery_type||'').trim().toUpperCase()).filter(Boolean))].sort();
  return {success:true,zoneCode:zone,items:types.map(type=>({deliveryType:type}))};
}

/** Single-request batch quote for customer checkout and Staff POS. */
function mnCatalogQuoteOrder_(input, principal) {
  mnCatalogRequireAny_(principal, ['PRICE.READ', 'ORDER.CREATE']);
  input = input || {};
  const customer = mnCatalogResolveCustomer_(input, principal);
  mnAssert_(Array.isArray(input.items) && input.items.length > 0 && input.items.length <= 100,
    'Đơn hàng cần từ 1 đến 100 dòng sản phẩm để báo giá.');
  const at = input.at || mnNow_();
  let subtotal = 0, taxTotal = 0, merchandiseTotal = 0;
  const lines = input.items.map((raw, index) => {
    const qty = Number(raw && raw.quantity);
    mnAssert_(Number.isFinite(qty) && qty > 0, 'Số lượng dòng ' + (index + 1) + ' phải lớn hơn 0.');
    const price = mnCatalogQuotePrice_({
      customer_id: customer.customer_id,
      product_id: raw.product_id,
      unit_id: raw.unit_id,
      quantity: qty,
      at: at
    }, principal);
    const gross = Math.round(Number(price.unitPrice) * qty);
    const tax = mnCatalogQuoteTax_({
      customer_id: customer.customer_id,
      product_id: price.productId,
      amount: gross,
      at: at
    }, principal);
    const net = tax.taxIncluded ? gross - Number(tax.taxAmount) : gross;
    const taxAmount = Number(tax.taxAmount);
    const lineTotal = net + taxAmount;
    subtotal += net;
    taxTotal += taxAmount;
    merchandiseTotal += lineTotal;
    return {
      productId: price.productId,
      unitId: price.unitId,
      sku: price.sku,
      productName: price.productName,
      unitCode: price.unitCode,
      quantity: qty,
      unitPrice: Number(price.unitPrice),
      priceListId: price.priceListId,
      priceListCode: price.priceListCode,
      taxRate: Number(tax.taxRatePercent),
      taxIncluded: !!tax.taxIncluded,
      taxAmount: taxAmount,
      lineTotal: lineTotal
    };
  });

  let delivery = null;
  let deliveryFee = 0;
  if (String(input.delivery_type || '').toUpperCase() === 'COUNTER_PICKUP' || (input.address_id && input.delivery_type)) {
    delivery = mnCatalogQuoteDeliveryFee_({
      customer_id: customer.customer_id,
      address_id: input.address_id || '',
      delivery_type: input.delivery_type,
      merchandise_subtotal: subtotal,
      at: at
    }, principal);
    deliveryFee = Number(delivery.deliveryFee || 0);
  }
  return {
    success: true,
    customerId: customer.customer_id,
    customerType: customer.customer_type,
    lines: lines,
    subtotal: subtotal,
    taxTotal: taxTotal,
    merchandiseTotal: merchandiseTotal,
    deliveryFee: deliveryFee,
    grandTotal: merchandiseTotal + deliveryFee,
    delivery: delivery
  };
}

/** Consolidated catalog/pricing/rules read endpoint for Staff POS & Catalog Admin. */
function mnCatalogGetAdminWorkspace_(principal) {
  mnAuthzRequirePrincipal_(principal);
  mnCatalogRequire_(principal, 'PRODUCT.READ');
  mnAssert_(['ADMIN', 'STAFF'].includes(principal.userType), 'Chỉ nhân viên nội bộ được truy cập.');
  const canManage = mnAuthzHasPermission_(principal, 'PRODUCT.MANAGE') || mnAuthzHasRole_(principal, 'ADMIN');
  const canPrice = mnAuthzHasPermission_(principal, 'PRICE.READ') || mnAuthzHasRole_(principal, 'ADMIN');
  const isAdmin = mnAuthzHasRole_(principal, 'ADMIN');

  const categories = MN_DB.all('Categories')
    .filter(c => canManage || mnCatalogActive_(c))
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) ||
      String(a.category_name || '').localeCompare(String(b.category_name || ''), 'vi'))
    .map(c => ({
      categoryId: String(c.category_id), categoryCode: String(c.category_code || ''),
      categoryName: String(c.category_name || ''), parentCategoryId: String(c.parent_category_id || ''),
      description: String(c.description || ''), sortOrder: Number(c.sort_order) || 0,
      imageUrl: String(c.image_url || ''), status: String(c.status || ''),
      createdAt: String(c.created_at || ''), updatedAt: String(c.updated_at || '')
    }));

  const units = MN_DB.all('Units')
    .filter(u => canManage || mnCatalogActive_(u))
    .sort((a, b) => String(a.unit_name || '').localeCompare(String(b.unit_name || ''), 'vi'))
    .map(u => ({
      unitId: String(u.unit_id), unitCode: String(u.unit_code || ''),
      unitName: String(u.unit_name || ''), description: String(u.description || ''),
      status: String(u.status || ''), createdAt: String(u.created_at || '')
    }));

  const priceLists = canPrice ? MN_DB.all('PriceLists').map(pl => ({
    priceListId: String(pl.price_list_id), priceListCode: String(pl.price_list_code || ''),
    priceListName: String(pl.price_list_name || ''), customerType: String(pl.customer_type || ''),
    currency: String(pl.currency || 'VND'), validFrom: String(pl.valid_from || ''),
    validTo: String(pl.valid_to || ''), priority: Number(pl.priority) || 0, status: String(pl.status || '')
  })) : [];

  const priceListItems = canPrice ? MN_DB.all('PriceListItems').map(it => ({
    priceItemId: String(it.price_item_id), priceListId: String(it.price_list_id),
    productId: String(it.product_id), unitId: String(it.unit_id),
    unitPrice: Number(it.unit_price || 0),
    minQuantity: it.min_quantity === '' || it.min_quantity == null ? '' : Number(it.min_quantity),
    maxQuantity: it.max_quantity === '' || it.max_quantity == null ? '' : Number(it.max_quantity),
    validFrom: String(it.valid_from || ''), validTo: String(it.valid_to || ''), status: String(it.status || '')
  })) : [];

  // Map a quick reference retail/base price per product for POS display
  const refPriceByProduct = {};
  if (canPrice) {
    const activePlRank = {};
    priceLists.filter(pl => pl.status === 'ACTIVE').sort((a, b) =>
      Number(!b.customerType || b.customerType === 'RETAIL') - Number(!a.customerType || a.customerType === 'RETAIL') ||
      b.priority - a.priority
    ).forEach((pl, i) => { activePlRank[pl.priceListId] = i; });
    priceListItems.filter(it => it.status === 'ACTIVE' && activePlRank[it.priceListId] !== undefined).forEach(it => {
      const rank = activePlRank[it.priceListId];
      const prev = refPriceByProduct[it.productId];
      if (!prev || rank < prev.rank) refPriceByProduct[it.productId] = { rank, price: it.unitPrice };
    });
  }

  const wsUnitById = {};
  const wsActiveUnitById = {};
  units.forEach(u => {
    wsUnitById[u.unitId] = { unit_id: u.unitId, unit_code: u.unitCode, unit_name: u.unitName, status: u.status };
    if (u.status === 'ACTIVE') wsActiveUnitById[u.unitId] = wsUnitById[u.unitId];
  });
  const wsPlRank = {};
  const wsPlCodeById = {};
  priceLists.forEach((pl, idx) => { wsPlCodeById[pl.priceListId] = pl.priceListCode; });
  priceLists.filter(pl => pl.status === 'ACTIVE').sort((a, b) =>
    Number(!b.customerType || b.customerType === 'RETAIL') - Number(!a.customerType || a.customerType === 'RETAIL') ||
    b.priority - a.priority
  ).forEach((pl, i) => { wsPlRank[pl.priceListId] = i; });
  const wsTiersByProduct = {};
  if (canPrice) {
    priceListItems.filter(it => it.status === 'ACTIVE' && wsPlRank[it.priceListId] !== undefined).forEach(it => {
      const u = wsUnitById[it.unitId] || {};
      if (!wsTiersByProduct[it.productId]) wsTiersByProduct[it.productId] = [];
      wsTiersByProduct[it.productId].push({
        rank: wsPlRank[it.priceListId],
        minQuantity: it.minQuantity === '' ? 1 : Number(it.minQuantity),
        maxQuantity: it.maxQuantity === '' ? null : Number(it.maxQuantity),
        unitPrice: it.unitPrice,
        unitId: it.unitId,
        unitCode: String(u.unit_code || ''),
        unitName: String(u.unit_name || ''),
        priceListCode: String(wsPlCodeById[it.priceListId] || '')
      });
    });
  }

  const products = MN_DB.all('Products')
    .filter(p => canManage || mnCatalogActive_(p))
    .sort((a, b) => String(a.product_name || '').localeCompare(String(b.product_name || ''), 'vi'))
    .map(p => {
      const unitBundle = mnCatalogBuildProductUnitOptions_(p, wsTiersByProduct[String(p.product_id)] || [], wsActiveUnitById);
      return {
        productId: String(p.product_id), sku: String(p.sku || ''), barcode: String(p.barcode || ''),
        productName: String(p.product_name || ''), categoryId: String(p.category_id || ''),
        unitId: String(p.unit_id || ''), brand: String(p.brand || ''), material: String(p.material || ''),
        volumeMl: p.volume_ml === '' || p.volume_ml == null ? '' : Number(p.volume_ml),
        lengthMm: p.length_mm === '' || p.length_mm == null ? '' : Number(p.length_mm),
        widthMm: p.width_mm === '' || p.width_mm == null ? '' : Number(p.width_mm),
        heightMm: p.height_mm === '' || p.height_mm == null ? '' : Number(p.height_mm),
        weightGram: p.weight_gram === '' || p.weight_gram == null ? '' : Number(p.weight_gram),
        cartonQuantity: p.carton_quantity === '' || p.carton_quantity == null ? '' : Number(p.carton_quantity),
        cartonWeightKg: p.carton_weight_kg === '' || p.carton_weight_kg == null ? '' : Number(p.carton_weight_kg),
        description: String(p.description || ''),
        specificationsJson: String(p.specifications_json || ''),
        packaging: unitBundle.packaging,
        unitOptions: unitBundle.unitOptions,
        mainImageUrl: String(p.main_image_url || ''),
        galleryJson: String(p.gallery_json || ''),
        isFeatured: p.is_featured === true, status: String(p.status || ''),
        createdAt: String(p.created_at || ''), updatedAt: String(p.updated_at || ''),
        refPrice: refPriceByProduct[String(p.product_id)] ? refPriceByProduct[String(p.product_id)].price : (unitBundle.basePrice || null)
      };
    });

  let taxRules = [], deliveryFeeRules = [], zoneMap = [], tierRules = [], systemSettings = [];
  if (isAdmin) {
    taxRules = MN_DB.all('TaxRules').map(t => ({
      taxRuleId: String(t.tax_rule_id), ruleName: String(t.rule_name || ''),
      customerType: String(t.customer_type || ''), productId: String(t.product_id || ''),
      taxRate: Number(t.tax_rate || 0), taxIncluded: t.tax_included === true,
      priority: Number(t.priority) || 0, validFrom: String(t.valid_from || ''),
      validTo: String(t.valid_to || ''), status: String(t.status || '')
    }));
    deliveryFeeRules = MN_DB.all('DeliveryFeeRules').map(f => ({
      feeRuleId: String(f.fee_rule_id), ruleName: String(f.rule_name || ''),
      deliveryType: String(f.delivery_type || ''), zoneCode: String(f.zone_code || ''),
      minDistanceKm: f.min_distance_km === '' || f.min_distance_km == null ? '' : Number(f.min_distance_km),
      maxDistanceKm: f.max_distance_km === '' || f.max_distance_km == null ? '' : Number(f.max_distance_km),
      baseFee: Number(f.base_fee || 0),
      feePerKm: f.fee_per_km === '' || f.fee_per_km == null ? '' : Number(f.fee_per_km),
      minFee: f.min_fee === '' || f.min_fee == null ? '' : Number(f.min_fee),
      freeShippingThreshold: f.free_shipping_threshold === '' || f.free_shipping_threshold == null ? '' : Number(f.free_shipping_threshold),
      surchargeJson: String(f.surcharge_json || ''),
      priority: Number(f.priority) || 0,
      validFrom: String(f.valid_from || ''), validTo: String(f.valid_to || ''), status: String(f.status || '')
    }));
    const zmSetting = MN_DB.all('SystemSettings').find(r => r.setting_key === 'DELIVERY_ZONE_MAP');
    if (zmSetting && zmSetting.setting_value) {
      try { zoneMap = (JSON.parse(zmSetting.setting_value).rules || []); } catch (_) { zoneMap = []; }
    }
    tierRules = MN_DB.all('CustomerTierRules').map(r => ({
      tierRuleId: String(r.tier_rule_id || ''), tierCode: String(r.tier_code || ''),
      tierName: String(r.tier_name || ''), minPurchaseAmount: Number(r.min_purchase_amount || 0),
      evaluationPeriod: String(r.evaluation_period || ''), benefitsJson: String(r.benefits_json || ''),
      retentionRulesJson: String(r.retention_rules_json || ''), downgradeRulesJson: String(r.downgrade_rules_json || ''),
      validFrom: String(r.valid_from || ''), validTo: String(r.valid_to || ''), status: String(r.status || '')
    }));
    systemSettings = MN_DB.all('SystemSettings')
      .filter(s => !/SECRET|PEPPER|TOKEN|PASSWORD|PRIVATE|HASH|SALT/i.test(String(s.setting_key || '')))
      .map(s => ({
        settingKey: String(s.setting_key || ''),
        settingGroup: String(s.setting_group || ''),
        valueType: String(s.value_type || ''),
        settingValue: String(s.setting_value || ''),
        description: String(s.description || ''),
        isEditable: s.is_editable === true,
        updatedAt: String(s.updated_at || '')
      }));
  }

  return {
    success: true,
    categories,
    units,
    products,
    priceLists,
    priceListItems,
    taxRules,
    deliveryFeeRules,
    zoneMap,
    tierRules,
    systemSettings
  };
}

function mnCatalogUpdatePriceListItem_(priceItemId, changes, reason, principal) {
  mnCatalogRequire_(principal, 'PRICE.MANAGE');
  mnAssert_(String(reason || '').trim(), 'Bắt buộc ghi lý do cập nhật đơn giá.');
  const old = MN_DB.byId('PriceListItems', priceItemId);
  mnAssert_(old, 'Không tìm thấy dòng đơn giá.', 'NOT_FOUND');
  const list = MN_DB.byId('PriceLists', old.price_list_id);
  mnAssert_(mnCatalogActive_(list), 'Bảng giá không hoạt động.');
  changes = changes || {};
  const allowed = ['unit_price', 'min_quantity', 'max_quantity', 'valid_from', 'valid_to'];
  Object.keys(changes).forEach(k => mnAssert_(allowed.includes(k), 'Không được phép cập nhật PriceListItems.' + k));
  const patch = {};
  if (changes.unit_price !== undefined) patch.unit_price = mnCatalogMoney_(changes.unit_price, 'Đơn giá', true);
  if (changes.min_quantity !== undefined) {
    patch.min_quantity = changes.min_quantity === '' || changes.min_quantity == null ? '' : Number(changes.min_quantity);
    if (patch.min_quantity !== '') mnAssert_(Number.isFinite(patch.min_quantity) && patch.min_quantity > 0, 'Số lượng tối thiểu phải lớn hơn 0.');
  }
  if (changes.max_quantity !== undefined) {
    patch.max_quantity = changes.max_quantity === '' || changes.max_quantity == null ? '' : Number(changes.max_quantity);
    if (patch.max_quantity !== '') mnAssert_(Number.isFinite(patch.max_quantity) && patch.max_quantity > 0, 'Số lượng tối đa phải lớn hơn 0.');
  }
  const effMin = patch.min_quantity !== undefined ? patch.min_quantity : old.min_quantity;
  const effMax = patch.max_quantity !== undefined ? patch.max_quantity : old.max_quantity;
  if (effMin !== '' && effMax !== '' && effMin != null && effMax != null) {
    mnAssert_(Number(effMin) <= Number(effMax), 'Số lượng tối thiểu không được lớn hơn tối đa.');
  }
  if (changes.valid_from !== undefined) patch.valid_from = changes.valid_from || list.valid_from;
  if (changes.valid_to !== undefined) patch.valid_to = changes.valid_to || '';
  const effFrom = patch.valid_from !== undefined ? patch.valid_from : (old.valid_from || list.valid_from);
  const effTo = patch.valid_to !== undefined ? patch.valid_to : (old.valid_to || list.valid_to || '');
  mnAssert_(mnCatalogDateMs_(effFrom, null) >= mnCatalogDateMs_(list.valid_from, null),
    'Ngày hiệu lực chi tiết giá không được trước bảng giá.');
  if (list.valid_to && effTo) {
    mnAssert_(mnCatalogDateMs_(effTo, null) <= mnCatalogDateMs_(list.valid_to, null),
      'Ngày kết thúc chi tiết giá vượt thời hạn bảng giá.');
  }
  if (String(old.status) === 'ACTIVE') {
    const candidate = { min_quantity: effMin, max_quantity: effMax, valid_from: effFrom, valid_to: effTo };
    const conflicts = MN_DB.all('PriceListItems').filter(row =>
      String(row.price_item_id) !== String(priceItemId) &&
      String(row.price_list_id) === String(old.price_list_id) &&
      String(row.product_id) === String(old.product_id) &&
      String(row.unit_id) === String(old.unit_id) &&
      String(row.status) === 'ACTIVE' &&
      mnCatalogQuantityOverlap_(row, candidate) &&
      mnCatalogRangeOverlap_(row.valid_from || list.valid_from, row.valid_to || list.valid_to,
        candidate.valid_from, candidate.valid_to)
    );
    mnAssert_(!conflicts.length, 'Khoảng số lượng/thời gian bị chồng lấn với một mức giá đang hoạt động.');
  }
  mnAssert_(Object.keys(patch).length > 0, 'Không có trường nào cần cập nhật.');
  return MN_DB.update('PriceListItems', priceItemId, patch, principal.userId, String(reason).trim());
}

/**
 * High-speed atomic bulk upsert for tightly linked catalog & pricing records:
 *   entity_type: 'CATEGORIES' | 'UNITS' | 'PRODUCTS' | 'PRICES'
 * Runs under a single MN_DB.withLock() using batchInsertUnlocked_ / batchUpdateUnlocked_
 * and auto-normalizes Google Drive image links into responsive CDN URLs.
 */
function mnCatalogBulkUpsert_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  input = input || {};
  const entityType = String(input.entity_type || '').trim().toUpperCase();
  mnAssert_(['CATEGORIES', 'UNITS', 'PRODUCTS', 'PRICES'].includes(entityType),
    'entity_type nhập hàng loạt phải là CATEGORIES, UNITS, PRODUCTS hoặc PRICES.');
  if (entityType === 'PRICES') mnCatalogRequire_(principal, 'PRICE.MANAGE');
  else mnCatalogRequire_(principal, 'PRODUCT.MANAGE');

  const rows = Array.isArray(input.rows) ? input.rows : [];
  mnAssert_(rows.length > 0 && rows.length <= 300, 'Số dòng nhập hàng loạt phải từ 1 đến 300.');
  const reason = String(input.reason || ('Bulk upsert ' + entityType)).trim();

  return MN_DB.withLock(() => {
    const now = mnNow_();
    let created = 0, updated = 0, linkedPrices = 0;
    const skipped = [];
    const results = [];

    if (entityType === 'CATEGORIES') {
      const existingCats = MN_DB.all('Categories');
      const byCode = {};
      const byId = {};
      existingCats.forEach(c => {
        byCode[String(c.category_code || '').trim().toUpperCase()] = c;
        byId[String(c.category_id)] = c;
      });

      const staged = [];
      rows.forEach((raw, idx) => {
        const code = String(raw.category_code || raw.code || '').trim().toUpperCase();
        const name = String(raw.category_name || raw.name || '').trim();
        if (!code || !name) {
          skipped.push({ row: idx + 1, reason: 'Thiếu mã hoặc tên danh mục' });
          return;
        }
        const ex = byCode[code];
        const categoryId = ex ? ex.category_id : mnId_();
        const sortOrder = (raw.sort_order !== '' && raw.sort_order != null && Number.isInteger(Number(raw.sort_order)))
          ? Number(raw.sort_order)
          : (ex ? Number(ex.sort_order || 0) : 0);
        const parentRaw = String(raw.parent_category_id || raw.parent_code || '').trim();
        const item = {
          row: idx + 1, code, name, existing: ex || null, categoryId,
          parentRaw: ['NULL', 'NONE', '-', '—'].includes(parentRaw.toUpperCase()) ? '' : parentRaw,
          description: raw.description != null ? String(raw.description) : (ex ? String(ex.description || '') : ''),
          image_url: raw.image_url !== undefined ? mnCatalogNormalizeMediaUrl_(raw.image_url) : (ex ? String(ex.image_url || '') : ''),
          sort_order: sortOrder,
          status: ['ACTIVE', 'INACTIVE'].includes(String(raw.status || '').toUpperCase()) ? String(raw.status).toUpperCase() : (ex ? ex.status : 'ACTIVE')
        };
        staged.push(item);
      });

      let pending = staged.slice();
      let guard = 0;
      while (pending.length && guard < 12) {
        guard++;
        const nextPending = [];
        const waveInserts = [];
        const waveUpdates = [];
        const resolvedThisWave = [];

        pending.forEach(item => {
          let parentId = '';
          if (item.parentRaw) {
            const par = byId[item.parentRaw] || byCode[item.parentRaw.toUpperCase()];
            if (!par) {
              nextPending.push(item);
              return;
            }
            mnAssert_(String(par.status) === 'ACTIVE',
              'Dòng ' + item.row + ' (' + item.code + '): danh mục cha "' + item.parentRaw + '" không hoạt động.');
            mnAssert_(String(par.category_id) !== String(item.categoryId),
              'Danh mục ' + item.code + ' không thể chọn chính nó làm danh mục cha.');
            parentId = par.category_id;
          }
          if (item.existing) {
            waveUpdates.push({
              id: item.existing.category_id,
              changes: {
                category_name: item.name,
                parent_category_id: parentId,
                description: item.description,
                image_url: item.image_url,
                sort_order: item.sort_order,
                status: item.status
              }
            });
            updated++;
          } else {
            const rec = {
              category_id: item.categoryId,
              category_code: item.code,
              category_name: item.name,
              parent_category_id: parentId,
              description: item.description,
              sort_order: item.sort_order,
              image_url: item.image_url,
              status: item.status,
              created_at: now,
              created_by: principal.userId,
              updated_at: now,
              updated_by: principal.userId
            };
            waveInserts.push(rec);
            created++;
          }
          resolvedThisWave.push(item);
          results.push({ categoryId: item.categoryId, categoryCode: item.code, action: item.existing ? 'UPDATED' : 'CREATED' });
        });

        mnAssert_(resolvedThisWave.length > 0,
          'Không tìm thấy danh mục cha cho: ' + nextPending.map(x => x.code + ' (' + x.parentRaw + ')').slice(0, 4).join(', '));
        if (waveInserts.length) MN_DB.batchInsertUnlocked_('Categories', waveInserts, principal.userId);
        if (waveUpdates.length) MN_DB.batchUpdateUnlocked_('Categories', waveUpdates, principal.userId, reason);
        resolvedThisWave.forEach(item => {
          const obj = { category_id: item.categoryId, category_code: item.code, category_name: item.name, status: item.status };
          byCode[item.code] = obj;
          byId[String(item.categoryId)] = obj;
        });
        pending = nextPending;
      }
      mnAssert_(!pending.length, 'Cây danh mục quá sâu (>12 cấp) hoặc bị vòng lặp.');
    } else if (entityType === 'UNITS') {
      const byCode = {};
      MN_DB.all('Units').forEach(u => { byCode[String(u.unit_code || '').trim().toUpperCase()] = u; });
      const inserts = [];
      const updates = [];
      rows.forEach((raw, idx) => {
        const code = String(raw.unit_code || raw.code || '').trim().toUpperCase();
        const name = String(raw.unit_name || raw.name || '').trim();
        if (!code || !name) {
          skipped.push({ row: idx + 1, reason: 'Thiếu mã hoặc tên đơn vị' });
          return;
        }
        const ex = byCode[code];
        if (ex) {
          updates.push({
            id: ex.unit_id,
            changes: {
              unit_name: name,
              description: raw.description != null ? String(raw.description) : String(ex.description || '')
            }
          });
          updated++;
          results.push({ unitId: ex.unit_id, unitCode: code, action: 'UPDATED' });
        } else {
          const unitId = mnId_();
          const rowObj = {
            unit_id: unitId,
            unit_code: code,
            unit_name: name,
            description: String(raw.description || ''),
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          inserts.push(rowObj);
          byCode[code] = rowObj;
          created++;
          results.push({ unitId: unitId, unitCode: code, action: 'CREATED' });
        }
      });
      if (inserts.length) MN_DB.batchInsertUnlocked_('Units', inserts, principal.userId);
      if (updates.length) MN_DB.batchUpdateUnlocked_('Units', updates, principal.userId, reason);
    } else if (entityType === 'PRODUCTS') {
      const cats = MN_DB.all('Categories').filter(mnCatalogActive_);
      const units = MN_DB.all('Units').filter(mnCatalogActive_);
      const pls = MN_DB.all('PriceLists').filter(mnCatalogActive_);
      const catByKey = {};
      cats.forEach(c => {
        catByKey[String(c.category_id)] = c;
        catByKey[String(c.category_code || '').trim().toUpperCase()] = c;
      });
      const unitByKey = {};
      units.forEach(u => {
        unitByKey[String(u.unit_id)] = u;
        unitByKey[String(u.unit_code || '').trim().toUpperCase()] = u;
      });
      const plByKey = {};
      pls.forEach(l => {
        plByKey[String(l.price_list_id)] = l;
        plByKey[String(l.price_list_code || '').trim().toUpperCase()] = l;
      });
      const prodBySku = {};
      MN_DB.all('Products').forEach(p => { prodBySku[String(p.sku || '').trim().toUpperCase()] = p; });

      const defCatKey = String(input.default_category_id || '').trim();
      const defUnitKey = String(input.default_unit_id || '').trim();
      const defPlKey = String(input.default_price_list_id || '').trim();
      const multiUnitPriceKeys = ['price_cai', 'price_hop', 'price_lo', 'price_thung', 'gia_cai', 'gia_hop', 'gia_lo', 'gia_thung'];
      const hasInlinePrices = rows.some(r =>
        (r.unit_price !== undefined && r.unit_price !== '') ||
        multiUnitPriceKeys.some(k => r[k] !== undefined && r[k] !== '')
      );
      if (hasInlinePrices) {
        mnCatalogRequire_(principal, 'PRICE.MANAGE');
        if (rows.some(r => multiUnitPriceKeys.some(k => r[k] !== undefined && r[k] !== ''))) {
          mnCatalogEnsureStandardUnitsUnlocked_(unitByKey, principal.userId, now);
        }
        if (!pls.length) {
          const defPlId = mnId_();
          const defPlObj = {
            price_list_id: defPlId,
            price_list_code: 'PL-RETAIL',
            price_list_name: 'Bảng giá bán lẻ mặc định',
            customer_type: '',
            currency: 'VND',
            valid_from: now,
            valid_to: '',
            priority: 1,
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          MN_DB.batchInsertUnlocked_('PriceLists', [defPlObj], principal.userId);
          pls.push(defPlObj);
          plByKey[defPlId] = defPlObj;
          plByKey['PL-RETAIL'] = defPlObj;
        }
      }

      const prodInserts = [];
      const prodUpdates = [];
      const priceRequests = [];

      rows.forEach((raw, idx) => {
        const sku = String(raw.sku || raw.code || '').trim().toUpperCase();
        const name = String(raw.product_name || raw.name || '').trim();
        if (!sku || !name) {
          skipped.push({ row: idx + 1, reason: 'Thiếu SKU hoặc tên sản phẩm' });
          return;
        }
        const ex = prodBySku[sku];
        const catKey = String(raw.category_id || raw.category_code || defCatKey || '').trim();
        const unitKey = String(raw.unit_id || raw.unit_code || defUnitKey || '').trim();
        const cat = (catKey && (catByKey[catKey] || catByKey[catKey.toUpperCase()])) || (ex ? catByKey[String(ex.category_id)] : null);
        const unit = (unitKey && (unitByKey[unitKey] || unitByKey[unitKey.toUpperCase()])) || (ex ? unitByKey[String(ex.unit_id)] : null);
        if (!cat || !unit) {
          skipped.push({ row: idx + 1, sku, reason: !cat ? ('Không tìm thấy danh mục "' + catKey + '"') : ('Không tìm thấy ĐVT "' + unitKey + '"') });
          return;
        }

        const numField = (key, fallbackVal) => {
          if (raw[key] === undefined) return fallbackVal;
          if (raw[key] === '' || raw[key] == null) return '';
          const n = Number(raw[key]);
          mnAssert_(Number.isFinite(n) && n >= 0, 'Dòng ' + (idx + 1) + ' (' + sku + '): ' + key + ' không hợp lệ.');
          return n;
        };

        const mainImg = raw.main_image_url !== undefined
          ? mnCatalogNormalizeMediaUrl_(raw.main_image_url)
          : (ex ? String(ex.main_image_url || '') : '');
        const galJson = raw.gallery_json !== undefined
          ? mnCatalogNormalizeGalleryJson_(raw.gallery_json)
          : (ex ? String(ex.gallery_json || '') : '');
        const rawSpecInput = raw.specifications_json !== undefined
          ? mnCatalogJson_(raw.specifications_json, 'Thông số sản phẩm')
          : (ex ? String(ex.specifications_json || '') : '');
        const mergedBulkPack = mnCatalogMergePackagingIntoSpec_(rawSpecInput, {
          pack_spec: raw.pack_spec !== undefined ? raw.pack_spec : raw.quy_cach,
          pieces_per_box: raw.pieces_per_box,
          boxes_per_carton: raw.boxes_per_carton,
          pieces_per_carton: raw.pieces_per_carton !== undefined ? raw.pieces_per_carton : raw.carton_quantity,
          pieces_per_dozen: raw.pieces_per_dozen
        });
        const specJson = mergedBulkPack.specJson;
        const autoCartonQty = raw.carton_quantity !== undefined && raw.carton_quantity !== ''
          ? numField('carton_quantity', '')
          : (mergedBulkPack.piecesPerCarton || (ex ? ex.carton_quantity : ''));
        const isFeatured = raw.is_featured !== undefined
          ? (raw.is_featured === true || String(raw.is_featured).toUpperCase() === 'TRUE' || String(raw.is_featured) === '1')
          : (ex ? ex.is_featured === true : false);

        const productId = ex ? ex.product_id : mnId_();
        if (ex) {
          prodUpdates.push({
            id: productId,
            changes: {
              product_name: name,
              barcode: raw.barcode !== undefined ? String(raw.barcode || '') : String(ex.barcode || ''),
              category_id: cat.category_id,
              unit_id: unit.unit_id,
              brand: raw.brand !== undefined ? String(raw.brand || '') : String(ex.brand || ''),
              material: raw.material !== undefined ? String(raw.material || '') : String(ex.material || ''),
              volume_ml: numField('volume_ml', ex.volume_ml),
              length_mm: numField('length_mm', ex.length_mm),
              width_mm: numField('width_mm', ex.width_mm),
              height_mm: numField('height_mm', ex.height_mm),
              weight_gram: numField('weight_gram', ex.weight_gram),
              carton_quantity: autoCartonQty,
              carton_weight_kg: numField('carton_weight_kg', ex.carton_weight_kg),
              description: raw.description !== undefined ? String(raw.description || '') : String(ex.description || ''),
              specifications_json: specJson,
              main_image_url: mainImg,
              gallery_json: galJson,
              is_featured: isFeatured
            }
          });
          updated++;
        } else {
          const rowObj = {
            product_id: productId,
            sku: sku,
            barcode: String(raw.barcode || ''),
            product_name: name,
            category_id: cat.category_id,
            unit_id: unit.unit_id,
            brand: String(raw.brand || ''),
            material: String(raw.material || ''),
            volume_ml: numField('volume_ml', ''),
            length_mm: numField('length_mm', ''),
            width_mm: numField('width_mm', ''),
            height_mm: numField('height_mm', ''),
            weight_gram: numField('weight_gram', ''),
            carton_quantity: autoCartonQty,
            carton_weight_kg: numField('carton_weight_kg', ''),
            description: String(raw.description || ''),
            specifications_json: specJson,
            main_image_url: mainImg,
            gallery_json: galJson,
            is_featured: isFeatured,
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          prodInserts.push(rowObj);
          prodBySku[sku] = rowObj;
          created++;
        }

        const plKey = String(raw.price_list_id || raw.price_list_code || defPlKey || '').trim();
        const targetPl = plByKey[plKey] || plByKey[plKey.toUpperCase()] || pls[0];
        if (targetPl && raw.unit_price !== undefined && raw.unit_price !== '') {
          const unitPrice = mnCatalogMoney_(raw.unit_price, 'Đơn giá dòng ' + (idx + 1), true);
          priceRequests.push({
            price_list_id: targetPl.price_list_id,
            product_id: productId,
            unit_id: unit.unit_id,
            unit_price: unitPrice,
            min_quantity: raw.min_quantity === '' || raw.min_quantity == null ? 1 : Number(raw.min_quantity),
            max_quantity: raw.max_quantity === '' || raw.max_quantity == null ? '' : Number(raw.max_quantity)
          });
        }
        if (targetPl) {
          [['CAI', ['price_cai', 'gia_cai']], ['HOP', ['price_hop', 'gia_hop']], ['LO', ['price_lo', 'gia_lo']], ['THUNG', ['price_thung', 'gia_thung']]].forEach(([uCode, keys]) => {
            const kFound = keys.find(k => raw[k] !== undefined && raw[k] !== '');
            const uRow = kFound ? unitByKey[uCode] : null;
            if (kFound && uRow) {
              priceRequests.push({
                price_list_id: targetPl.price_list_id,
                product_id: productId,
                unit_id: uRow.unit_id,
                unit_price: mnCatalogMoney_(raw[kFound], 'Đơn giá ' + uCode + ' dòng ' + (idx + 1), true),
                min_quantity: 1,
                max_quantity: ''
              });
            }
          });
        }
        results.push({ productId: productId, sku: sku, action: ex ? 'UPDATED' : 'CREATED' });
      });

      if (prodInserts.length) MN_DB.batchInsertUnlocked_('Products', prodInserts, principal.userId);
      if (prodUpdates.length) MN_DB.batchUpdateUnlocked_('Products', prodUpdates, principal.userId, reason);

      if (priceRequests.length) {
        const allPlItems = MN_DB.all('PriceListItems');
        const priceInserts = [];
        const priceUpdates = [];
        priceRequests.forEach(req => {
          const match = allPlItems.find(it =>
            String(it.price_list_id) === String(req.price_list_id) &&
            String(it.product_id) === String(req.product_id) &&
            String(it.unit_id) === String(req.unit_id) &&
            String(it.status) === 'ACTIVE' &&
            Number(it.min_quantity === '' ? 1 : it.min_quantity) === Number(req.min_quantity) &&
            String(it.max_quantity == null ? '' : it.max_quantity) === String(req.max_quantity)
          );
          if (match) {
            priceUpdates.push({ id: match.price_item_id, changes: { unit_price: req.unit_price } });
          } else {
            const pliId = mnId_();
            const rowObj = {
              price_item_id: pliId,
              price_list_id: req.price_list_id,
              product_id: req.product_id,
              unit_id: req.unit_id,
              unit_price: req.unit_price,
              min_quantity: req.min_quantity,
              max_quantity: req.max_quantity,
              valid_from: '',
              valid_to: '',
              status: 'ACTIVE',
              created_at: now,
              created_by: principal.userId,
              updated_at: now,
              updated_by: principal.userId
            };
            priceInserts.push(rowObj);
            allPlItems.push(rowObj);
          }
          linkedPrices++;
        });
        if (priceInserts.length) MN_DB.batchInsertUnlocked_('PriceListItems', priceInserts, principal.userId);
        if (priceUpdates.length) MN_DB.batchUpdateUnlocked_('PriceListItems', priceUpdates, principal.userId, reason);
      }
    } else if (entityType === 'PRICES') {
      const pls = MN_DB.all('PriceLists').filter(mnCatalogActive_);
      const plByKey = {};
      pls.forEach(l => {
        plByKey[String(l.price_list_id)] = l;
        plByKey[String(l.price_list_code || '').trim().toUpperCase()] = l;
      });
      const defPlKey = String(input.price_list_id || input.price_list_code || input.default_price_list_id || '').trim();
      const prodByKey = {};
      MN_DB.all('Products').filter(mnCatalogActive_).forEach(p => {
        prodByKey[String(p.product_id)] = p;
        prodByKey[String(p.sku || '').trim().toUpperCase()] = p;
      });
      const unitByKey = {};
      MN_DB.all('Units').filter(mnCatalogActive_).forEach(u => {
        unitByKey[String(u.unit_id)] = u;
        unitByKey[String(u.unit_code || '').trim().toUpperCase()] = u;
      });

      const allPlItems = MN_DB.all('PriceListItems').slice();
      const priceInserts = [];
      const priceUpdates = [];

      rows.forEach((raw, idx) => {
        const plKey = String(raw.price_list_id || raw.price_list_code || defPlKey || '').trim();
        const list = plByKey[plKey] || plByKey[plKey.toUpperCase()];
        mnAssert_(list, 'Dòng ' + (idx + 1) + ': không tìm thấy bảng giá "' + plKey + '".');
        const pKey = String(raw.product_id || raw.sku || raw.code || '').trim();
        const prod = prodByKey[pKey] || prodByKey[pKey.toUpperCase()];
        if (!prod) {
          skipped.push({ row: idx + 1, sku: pKey, reason: 'Không tìm thấy sản phẩm' });
          return;
        }
        const uKey = String(raw.unit_id || raw.unit_code || prod.unit_id || '').trim();
        const unit = unitByKey[uKey] || unitByKey[uKey.toUpperCase()];
        mnAssert_(unit, 'Dòng ' + (idx + 1) + ' (' + prod.sku + '): ĐVT không hợp lệ.');

        const unitPrice = mnCatalogMoney_(raw.unit_price !== undefined ? raw.unit_price : raw.value, 'Đơn giá ' + prod.sku, true);
        const minQty = raw.min_quantity === '' || raw.min_quantity == null ? 1 : Number(raw.min_quantity);
        const maxQty = raw.max_quantity === '' || raw.max_quantity == null ? '' : Number(raw.max_quantity);
        mnAssert_(Number.isFinite(minQty) && minQty >= 1, 'min_quantity không hợp lệ tại ' + prod.sku);
        if (maxQty !== '') mnAssert_(Number.isFinite(maxQty) && maxQty >= minQty, 'max_quantity phải >= min_quantity tại ' + prod.sku);

        const validFrom = String(raw.valid_from || '');
        const validTo = String(raw.valid_to || '');
        const existing = allPlItems.find(it =>
          String(it.price_list_id) === String(list.price_list_id) &&
          String(it.product_id) === String(prod.product_id) &&
          String(it.unit_id) === String(unit.unit_id) &&
          String(it.status) === 'ACTIVE' &&
          Number(it.min_quantity === '' ? 1 : it.min_quantity) === minQty &&
          String(it.max_quantity == null ? '' : it.max_quantity) === String(maxQty)
        );
        if (existing) {
          priceUpdates.push({
            id: existing.price_item_id,
            changes: { unit_price: unitPrice, valid_from: validFrom || existing.valid_from || '', valid_to: validTo || existing.valid_to || '' }
          });
          updated++;
          results.push({ priceItemId: existing.price_item_id, sku: prod.sku, action: 'UPDATED' });
        } else {
          const cand = {
            price_list_id: list.price_list_id, product_id: prod.product_id, unit_id: unit.unit_id,
            min_quantity: minQty, max_quantity: maxQty, valid_from: validFrom, valid_to: validTo
          };
          const conflicts = allPlItems.filter(row =>
            String(row.price_list_id) === String(list.price_list_id) &&
            String(row.product_id) === String(prod.product_id) &&
            String(row.unit_id) === String(unit.unit_id) &&
            String(row.status) === 'ACTIVE' &&
            mnCatalogQuantityOverlap_(row, cand) &&
            mnCatalogRangeOverlap_(row.valid_from || list.valid_from, row.valid_to || list.valid_to,
              validFrom || list.valid_from, validTo || list.valid_to)
          );
          mnAssert_(!conflicts.length, 'Dòng ' + (idx + 1) + ' (' + prod.sku + '): khoảng SL/thời gian bị chồng lấn.');
          const pliId = mnId_();
          const rowObj = {
            price_item_id: pliId,
            price_list_id: list.price_list_id,
            product_id: prod.product_id,
            unit_id: unit.unit_id,
            unit_price: unitPrice,
            min_quantity: minQty,
            max_quantity: maxQty,
            valid_from: validFrom,
            valid_to: validTo,
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          priceInserts.push(rowObj);
          allPlItems.push(rowObj);
          created++;
          results.push({ priceItemId: pliId, sku: prod.sku, action: 'CREATED' });
        }
      });

      if (priceInserts.length) MN_DB.batchInsertUnlocked_('PriceListItems', priceInserts, principal.userId);
      if (priceUpdates.length) MN_DB.batchUpdateUnlocked_('PriceListItems', priceUpdates, principal.userId, reason);
    }

    mnCatalogInvalidateStorefrontCache_();
    return {
      success: true,
      entityType: entityType,
      created: created,
      updated: updated,
      linkedPrices: linkedPrices,
      skippedCount: skipped.length,
      skipped: skipped,
      items: results
    };
  });
}


/** Canonicalizes packaging unit codes / Vietnamese labels into CAI, HOP, LO, THUNG, or upper raw. */
function mnCatalogNormalizeUnitCode_(raw) {
  const s = String(raw || '').trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9]+/g, '');
  if (!s) return '';
  if (['CAI', 'CHIEC', 'LY', 'COC', 'CHAI', 'PC', 'PCS', 'PIECE', 'UNIT'].includes(s)) return 'CAI';
  if (['HOP', 'BOX', 'PACK', 'H'].includes(s)) return 'HOP';
  if (['LO', 'TA', 'DOZ', 'DOZEN'].includes(s)) return 'LO';
  if (['THUNG', 'CTN', 'CARTON', 'THG', 'T'].includes(s)) return 'THUNG';
  return s;
}

/** Parses packaging specs like "6 x 12 = 72", "12x18=216", "1 hộp 6 cái, 1 thùng 12 hộp", "1 lố = 12 cái". */
function mnCatalogParsePackSpecText_(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return null;
  const out = {};
  const mTri = txt.match(/(\d+(?:[.,]\d+)?)\s*[xX*×]\s*(\d+(?:[.,]\d+)?)(?:\s*=\s*(\d+(?:[.,]\d+)?))?/);
  if (mTri) {
    const a = Number(String(mTri[1]).replace(',', '.'));
    const b = Number(String(mTri[2]).replace(',', '.'));
    const c = mTri[3] ? Number(String(mTri[3]).replace(',', '.')) : (a * b);
    if (Number.isFinite(a) && a > 0) out.piecesPerBox = Math.round(a * 1000) / 1000;
    if (Number.isFinite(b) && b > 0) out.boxesPerCarton = Math.round(b * 1000) / 1000;
    if (Number.isFinite(c) && c > 0) out.piecesPerCarton = Math.round(c * 1000) / 1000;
    if (out.piecesPerBox && out.boxesPerCarton && out.piecesPerCarton) {
      out.formula = out.piecesPerBox + ' × ' + out.boxesPerCarton + ' = ' + out.piecesPerCarton;
    }
    return out;
  }
  const mDoz = txt.match(/1\s*(?:l[oố]|doz)\s*[=:]?\s*(\d+)/i);
  if (mDoz && Number(mDoz[1]) > 0) out.piecesPerDozen = Number(mDoz[1]);
  const mBox = txt.match(/1\s*h[oộ]p\s*[=:]?\s*(\d+)\s*(?:c[aá]i|ly|chi[eế]c)/i);
  if (mBox && Number(mBox[1]) > 0) out.piecesPerBox = Number(mBox[1]);
  const mCtnBox = txt.match(/1\s*th[uù]ng\s*[=:]?\s*(\d+)\s*h[oộ]p/i);
  if (mCtnBox && Number(mCtnBox[1]) > 0) out.boxesPerCarton = Number(mCtnBox[1]);
  const mCtnPcs = txt.match(/(\d+)\s*(?:c[aá]i|ly|chi[eế]c)\s*(?:1\s*th[uù]ng|\/\s*th[uù]ng)/i) ||
                    txt.match(/1\s*th[uù]ng\s*[=:]?\s*(\d+)\s*(?:c[aá]i|ly|chi[eế]c)/i);
  if (mCtnPcs && Number(mCtnPcs[1]) > 0) out.piecesPerCarton = Number(mCtnPcs[1]);
  if (!out.piecesPerCarton && out.piecesPerBox && out.boxesPerCarton) {
    out.piecesPerCarton = out.piecesPerBox * out.boxesPerCarton;
  }
  if (out.piecesPerBox && out.boxesPerCarton && out.piecesPerCarton) {
    out.formula = out.piecesPerBox + ' × ' + out.boxesPerCarton + ' = ' + out.piecesPerCarton;
  } else if (out.piecesPerCarton) {
    out.formula = '1 Thùng = ' + out.piecesPerCarton + ' Cái';
  }
  return Object.keys(out).length ? out : null;
}

/** Merges packaging input / pack_spec into existing specifications_json while preserving custom & i18n keys. */
function mnCatalogMergePackagingIntoSpec_(rawSpecJson, pkgInput) {
  let obj = {};
  if (rawSpecJson) {
    try {
      const parsed = typeof rawSpecJson === 'string' ? JSON.parse(rawSpecJson) : rawSpecJson;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = Object.assign({}, parsed);
    } catch (_) {}
  }
  const srcPkg = (obj.packaging && typeof obj.packaging === 'object') ? obj.packaging : {};
  const parsedSpec = mnCatalogParsePackSpecText_(pkgInput && (pkgInput.pack_spec || pkgInput.formula || pkgInput.quy_cach));
  const pickPos = (v, fallback) => {
    if (v === '' || v === null || v === undefined) return fallback;
    const n = Number(v);
    mnAssert_(Number.isFinite(n) && n > 0, 'Hệ số quy cách đóng gói phải lớn hơn 0.');
    return Math.round(n * 1000) / 1000;
  };
  const piecesPerBox = pickPos(pkgInput && (pkgInput.pieces_per_box !== undefined ? pkgInput.pieces_per_box : pkgInput.piecesPerBox),
    (parsedSpec && parsedSpec.piecesPerBox) || Number(srcPkg.pieces_per_box || srcPkg.piecesPerBox) || null);
  const boxesPerCarton = pickPos(pkgInput && (pkgInput.boxes_per_carton !== undefined ? pkgInput.boxes_per_carton : pkgInput.boxesPerCarton),
    (parsedSpec && parsedSpec.boxesPerCarton) || Number(srcPkg.boxes_per_carton || srcPkg.boxesPerCarton) || null);
  let piecesPerCarton = pickPos(pkgInput && (pkgInput.pieces_per_carton !== undefined ? pkgInput.pieces_per_carton : pkgInput.piecesPerCarton),
    (parsedSpec && parsedSpec.piecesPerCarton) || Number(srcPkg.pieces_per_carton || srcPkg.piecesPerCarton) || null);
  if (!piecesPerCarton && piecesPerBox && boxesPerCarton) {
    piecesPerCarton = Math.round(piecesPerBox * boxesPerCarton * 1000) / 1000;
  }
  const piecesPerDozen = pickPos(pkgInput && (pkgInput.pieces_per_dozen !== undefined ? pkgInput.pieces_per_dozen : pkgInput.piecesPerDozen),
    (parsedSpec && parsedSpec.piecesPerDozen) || Number(srcPkg.pieces_per_dozen || srcPkg.piecesPerDozen) || 12);

  const hasAny = !!(piecesPerBox || boxesPerCarton || piecesPerCarton);
  let formula = '';
  if (piecesPerBox && boxesPerCarton && piecesPerCarton) {
    formula = piecesPerBox + ' × ' + boxesPerCarton + ' = ' + piecesPerCarton;
  } else if (parsedSpec && parsedSpec.formula) {
    formula = parsedSpec.formula;
  } else if (piecesPerCarton) {
    formula = piecesPerCarton + ' cái / thùng';
  }
  if (hasAny) {
    obj.packaging = {
      pieces_per_box: piecesPerBox || '',
      boxes_per_carton: boxesPerCarton || '',
      pieces_per_carton: piecesPerCarton || '',
      pieces_per_dozen: piecesPerDozen || 12,
      formula: formula
    };
    if (formula) obj.quy_cach = formula;
  }
  return {
    specJson: Object.keys(obj).length ? JSON.stringify(obj) : String(rawSpecJson || ''),
    packaging: hasAny ? obj.packaging : null,
    piecesPerCarton: piecesPerCarton || ''
  };
}

function mnCatalogParsePackagingFromProduct_(product, baseUnitCode) {
  let specs = {};
  if (product && product.specifications_json) {
    try {
      const p = typeof product.specifications_json === 'string'
        ? JSON.parse(product.specifications_json)
        : product.specifications_json;
      if (p && typeof p === 'object' && !Array.isArray(p)) specs = p;
    } catch (_) {}
  }
  const nested = (specs.packaging && typeof specs.packaging === 'object') ? specs.packaging : {};
  const fromText = mnCatalogParsePackSpecText_(
    specs.pack_spec || specs.quy_cach || specs.packaging_formula ||
    (typeof specs.packaging === 'string' ? specs.packaging : '') || ''
  ) || {};
  const rawPpb = Number(nested.pieces_per_box || nested.piecesPerBox || fromText.piecesPerBox || 0);
  const rawBpc = Number(nested.boxes_per_carton || nested.boxesPerCarton || fromText.boxesPerCarton || 0);
  const rawPpd = Number(nested.pieces_per_dozen || nested.piecesPerDozen || fromText.piecesPerDozen || 12);
  let rawPpc = Number(nested.pieces_per_carton || nested.piecesPerCarton || fromText.piecesPerCarton || (product && product.carton_quantity) || 0);
  if (!(rawPpc > 0) && rawPpb > 0 && rawBpc > 0) rawPpc = Math.round(rawPpb * rawBpc * 1000) / 1000;

  const piecesPerBox = rawPpb > 0 ? rawPpb : null;
  const boxesPerCarton = rawBpc > 0 ? rawBpc : null;
  const piecesPerCarton = rawPpc > 0 ? rawPpc : null;
  const piecesPerDozen = rawPpd > 0 ? rawPpd : 12;
  const hasPackaging = !!(piecesPerBox || boxesPerCarton || piecesPerCarton);
  let formula = String(nested.formula || nested.pack_spec || fromText.formula || specs.quy_cach || '').trim();
  if (!formula && piecesPerBox && boxesPerCarton && piecesPerCarton) {
    formula = piecesPerBox + ' × ' + boxesPerCarton + ' = ' + piecesPerCarton;
  } else if (!formula && piecesPerCarton) {
    formula = piecesPerCarton + ' cái / thùng';
  }
  const baseCanon = mnCatalogNormalizeUnitCode_(baseUnitCode) || 'CAI';
  const pieceFactors = { CAI: 1 };
  if (piecesPerBox) pieceFactors.HOP = piecesPerBox;
  if (piecesPerDozen) pieceFactors.LO = piecesPerDozen;
  if (piecesPerCarton) pieceFactors.THUNG = piecesPerCarton;

  return {
    hasPackaging: hasPackaging,
    piecesPerBox: piecesPerBox,
    boxesPerCarton: boxesPerCarton,
    piecesPerCarton: piecesPerCarton,
    piecesPerDozen: piecesPerDozen,
    formula: formula,
    baseCanonical: baseCanon,
    pieceFactors: pieceFactors
  };
}

function mnCatalogUnitFactorForProduct_(product, unit, unitsById) {
  const baseId = String((product && product.unit_id) || '');
  const baseUnit = (unitsById && unitsById[baseId]) || (baseId ? MN_DB.byId('Units', baseId) : null);
  const baseCode = baseUnit ? String(baseUnit.unit_code || '') : '';
  const pack = mnCatalogParsePackagingFromProduct_(product, baseCode);
  const reqCanon = mnCatalogNormalizeUnitCode_(unit && (unit.unit_code || unit.unit_name));
  const baseCanon = pack.baseCanonical || 'CAI';
  const sameUnit = unit && baseId && String(unit.unit_id) === baseId;
  const reqPiece = (reqCanon && pack.pieceFactors[reqCanon]) ? pack.pieceFactors[reqCanon] : (sameUnit ? 1 : 0);
  const basePiece = pack.pieceFactors[baseCanon] || 1;
  const factor = sameUnit ? 1 : (reqPiece > 0 && basePiece > 0 ? Math.round((reqPiece / basePiece) * 10000) / 10000 : 0);
  return {
    factor: factor,
    pieceFactor: reqPiece,
    canonicalCode: reqCanon,
    baseUnitCode: baseCode || baseCanon,
    baseUnitId: baseId,
    packaging: pack
  };
}

function mnCatalogBuildProductUnitOptions_(product, rawProductTiers, activeUnitsById) {
  const baseUnit = (activeUnitsById && activeUnitsById[String(product.unit_id)]) || MN_DB.byId('Units', product.unit_id);
  const baseCode = baseUnit ? String(baseUnit.unit_code || '') : '';
  const pack = mnCatalogParsePackagingFromProduct_(product, baseCode);

  const explicitByUnit = {};
  const sortedTiers = (rawProductTiers || []).slice().sort((a, b) =>
    a.rank - b.rank ||
    Number(a.minQuantity > 1) - Number(b.minQuantity > 1) ||
    a.minQuantity - b.minQuantity ||
    a.unitPrice - b.unitPrice
  );
  let anchorTier = null;
  sortedTiers.forEach(t => {
    const uid = String(t.unitId || '');
    if (!uid) return;
    if (!explicitByUnit[uid]) explicitByUnit[uid] = t;
    if (!anchorTier && t.minQuantity <= 1) anchorTier = t;
  });
  if (!anchorTier && sortedTiers.length) anchorTier = sortedTiers[0];
  if (explicitByUnit[String(product.unit_id)] && explicitByUnit[String(product.unit_id)].minQuantity <= 1) {
    anchorTier = explicitByUnit[String(product.unit_id)];
  }
  const anchorUnit = anchorTier ? ((activeUnitsById && activeUnitsById[String(anchorTier.unitId)]) || { unit_id: anchorTier.unitId, unit_code: anchorTier.unitCode, unit_name: anchorTier.unitName }) : null;
  const anchorMeta = anchorUnit ? mnCatalogUnitFactorForProduct_(product, anchorUnit, activeUnitsById) : null;

  const candidateIds = new Set();
  if (product.unit_id && activeUnitsById && activeUnitsById[String(product.unit_id)]) {
    candidateIds.add(String(product.unit_id));
  }
  Object.keys(explicitByUnit).forEach(uid => candidateIds.add(uid));

  const allowAutoPack = pack.hasPackaging || pack.baseCanonical === 'CAI';
  if (allowAutoPack && activeUnitsById) {
    Object.keys(activeUnitsById).forEach(uid => {
      const u = activeUnitsById[uid];
      const canon = mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name);
      if (!canon || !['CAI', 'HOP', 'LO', 'THUNG'].includes(canon)) return;
      if (canon === 'LO' && !pack.hasPackaging && pack.baseCanonical !== 'CAI') return;
      if (pack.pieceFactors[canon] > 0) candidateIds.add(uid);
    });
  }

  const unitOptions = [];
  const seenCanon = new Set();
  candidateIds.forEach(uid => {
    const u = (activeUnitsById && activeUnitsById[uid]) || MN_DB.byId('Units', uid);
    if (!u || String(u.status) !== 'ACTIVE') return;
    const meta = mnCatalogUnitFactorForProduct_(product, u, activeUnitsById);
    const canon = meta.canonicalCode || String(u.unit_code || '').toUpperCase();
    const explicit = explicitByUnit[uid];
    if (seenCanon.has(canon) && !explicit && String(uid) !== String(product.unit_id)) return;
    seenCanon.add(canon);
    let unitPrice = explicit ? Number(explicit.unitPrice) : null;
    let isDerived = false;
    let derivedFromUnitCode = '';
    if (unitPrice === null && anchorTier && anchorMeta && anchorMeta.pieceFactor > 0 && meta.pieceFactor > 0) {
      unitPrice = Math.round(Number(anchorTier.unitPrice) * (meta.pieceFactor / anchorMeta.pieceFactor));
      isDerived = true;
      derivedFromUnitCode = String(anchorTier.unitCode || anchorMeta.canonicalCode || '');
    }
    const pieceLabel = meta.pieceFactor > 1 ? (' (' + meta.pieceFactor + ' ' + (pack.baseCanonical === 'CAI' ? 'Cái' : (baseUnit ? baseUnit.unit_name : 'ĐV')) + ')') : '';
    unitOptions.push({
      unitId: String(u.unit_id),
      unitCode: String(u.unit_code || ''),
      unitName: String(u.unit_name || ''),
      canonicalCode: canon,
      factor: meta.factor,
      pieceFactor: meta.pieceFactor,
      isDefault: String(u.unit_id) === String(product.unit_id),
      isDerived: isDerived,
      derivedFromUnitCode: derivedFromUnitCode,
      unitPrice: unitPrice,
      label: String(u.unit_name || u.unit_code || '') + pieceLabel
    });
  });
  unitOptions.sort((a, b) =>
    (a.pieceFactor || 999999) - (b.pieceFactor || 999999) ||
    Number(b.isDefault) - Number(a.isDefault)
  );
  const defOpt = unitOptions.find(o => o.isDefault) || unitOptions[0] || null;
  return {
    packaging: {
      formula: pack.formula,
      piecesPerBox: pack.piecesPerBox,
      boxesPerCarton: pack.boxesPerCarton,
      piecesPerCarton: pack.piecesPerCarton,
      piecesPerDozen: pack.piecesPerDozen
    },
    unitOptions: unitOptions,
    basePrice: defOpt && defOpt.unitPrice != null ? defOpt.unitPrice : (anchorTier ? anchorTier.unitPrice : null)
  };
}

/** Ensures CAI / HOP / LO / THUNG active rows exist inside an open write lock. */
function mnCatalogEnsureStandardUnitsUnlocked_(unitByKey, actorId, now) {
  const defs = [
    { code: 'CAI', name: 'Cái', desc: 'Đơn vị lẻ cơ bản (1 cái/ly)' },
    { code: 'HOP', name: 'Hộp', desc: 'Đơn vị hộp quy chuẩn' },
    { code: 'LO', name: 'Lố', desc: '1 Lố = 12 cái' },
    { code: 'THUNG', name: 'Thùng', desc: 'Đơn vị thùng carton quy chuẩn' }
  ];
  const allUnits = MN_DB.all('Units');
  const inserts = [];
  const resolved = {};
  defs.forEach(d => {
    let found = allUnits.find(u => mnCatalogActive_(u) && mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name) === d.code);
    if (!found) {
      found = {
        unit_id: mnId_(),
        unit_code: d.code,
        unit_name: d.name,
        description: d.desc,
        status: 'ACTIVE',
        created_at: now,
        created_by: actorId,
        updated_at: now,
        updated_by: actorId
      };
      inserts.push(found);
      allUnits.push(found);
    }
    resolved[d.code] = found;
    if (unitByKey) {
      unitByKey[String(found.unit_id)] = found;
      unitByKey[d.code] = found;
      unitByKey[String(found.unit_code || '').toUpperCase()] = found;
    }
  });
  if (inserts.length) MN_DB.batchInsertUnlocked_('Units', inserts, actorId);
  return resolved;
}

/** Atomic 1-call setup of Product packaging (e.g. 6 x 12 = 72) and multi-unit prices (CAI/HOP/LO/THUNG). */
function mnCatalogSetupProductPackaging_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  mnCatalogRequire_(principal, 'PRICE.MANAGE');
  input = input || {};
  const productId = mnCatalogText_(input.product_id, 'sản phẩm');
  const reason = String(input.reason || 'Thiết lập quy cách đóng gói và bảng giá đa ĐVT').trim();
  const now = mnNow_();

  return MN_DB.withLock(() => {
    const prod = MN_DB.byId('Products', productId);
    mnAssert_(mnCatalogActive_(prod), 'Không tìm thấy sản phẩm đang hoạt động.');

    const merged = mnCatalogMergePackagingIntoSpec_(prod.specifications_json, input);
    const prodPatch = { specifications_json: merged.specJson };
    if (merged.piecesPerCarton) prodPatch.carton_quantity = merged.piecesPerCarton;
    MN_DB.updateUnlocked_('Products', prod.product_id, prodPatch, principal.userId, reason);

    const stdUnits = mnCatalogEnsureStandardUnitsUnlocked_(null, principal.userId, now);
    const priceInputs = [];
    if (Array.isArray(input.items)) {
      input.items.forEach(it => { if (it && it.unit_price > 0) priceInputs.push(it); });
    }
    if (input.prices && typeof input.prices === 'object') {
      Object.keys(input.prices).forEach(k => {
        const val = input.prices[k];
        if (val === '' || val === null || val === undefined) return;
        const canon = mnCatalogNormalizeUnitCode_(k);
        const uRow = MN_DB.byId('Units', k) || stdUnits[canon] ||
          MN_DB.all('Units').find(u => mnCatalogActive_(u) && mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name) === canon);
        mnAssert_(uRow, 'Không tìm thấy đơn vị tính: ' + k);
        priceInputs.push({
          unit_id: uRow.unit_id,
          unit_price: val,
          min_quantity: 1,
          max_quantity: ''
        });
      });
    }

    let createdPrices = 0, updatedPrices = 0;
    let targetPl = null;
    if (priceInputs.length) {
      if (input.price_list_id) {
        targetPl = MN_DB.byId('PriceLists', input.price_list_id);
        mnAssert_(mnCatalogActive_(targetPl), 'Bảng giá không hoạt động.');
      } else {
        const activePls = MN_DB.all('PriceLists').filter(mnCatalogActive_).sort((a, b) =>
          Number(!b.customer_type || String(b.customer_type).toUpperCase() === 'RETAIL') -
          Number(!a.customer_type || String(a.customer_type).toUpperCase() === 'RETAIL') ||
          (Number(b.priority) || 0) - (Number(a.priority) || 0)
        );
        targetPl = activePls[0] || null;
        if (!targetPl) {
          targetPl = {
            price_list_id: mnId_(),
            price_list_code: 'PL-RETAIL',
            price_list_name: 'Bảng giá bán lẻ mặc định',
            customer_type: '',
            currency: 'VND',
            valid_from: now,
            valid_to: '',
            priority: 1,
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          MN_DB.batchInsertUnlocked_('PriceLists', [targetPl], principal.userId);
        }
      }

      const allItems = MN_DB.all('PriceListItems');
      const inserts = [];
      const updates = [];
      priceInputs.forEach((pi, idx) => {
        const u = pi.unit_id ? MN_DB.byId('Units', pi.unit_id) : stdUnits[mnCatalogNormalizeUnitCode_(pi.unit_code)];
        mnAssert_(mnCatalogActive_(u), 'Đơn vị dòng ' + (idx + 1) + ' không hoạt động.');
        const price = mnCatalogMoney_(pi.unit_price, 'Đơn giá ' + u.unit_name, false);
        const minQ = pi.min_quantity === '' || pi.min_quantity == null ? 1 : Number(pi.min_quantity);
        const maxQ = pi.max_quantity === '' || pi.max_quantity == null ? '' : Number(pi.max_quantity);
        const exItem = allItems.find(row =>
          String(row.price_list_id) === String(targetPl.price_list_id) &&
          String(row.product_id) === String(prod.product_id) &&
          String(row.unit_id) === String(u.unit_id) &&
          String(row.status) === 'ACTIVE' &&
          Number(row.min_quantity === '' ? 1 : row.min_quantity) === minQ &&
          String(row.max_quantity == null ? '' : row.max_quantity) === String(maxQ)
        );
        if (exItem) {
          updates.push({ id: exItem.price_item_id, changes: { unit_price: price } });
          updatedPrices++;
        } else {
          const newItem = {
            price_item_id: mnId_(),
            price_list_id: targetPl.price_list_id,
            product_id: prod.product_id,
            unit_id: u.unit_id,
            unit_price: price,
            min_quantity: minQ,
            max_quantity: maxQ,
            valid_from: targetPl.valid_from || now,
            valid_to: targetPl.valid_to || '',
            status: 'ACTIVE',
            created_at: now,
            created_by: principal.userId,
            updated_at: now,
            updated_by: principal.userId
          };
          inserts.push(newItem);
          allItems.push(newItem);
          createdPrices++;
        }
      });
      if (inserts.length) MN_DB.batchInsertUnlocked_('PriceListItems', inserts, principal.userId);
      if (updates.length) MN_DB.batchUpdateUnlocked_('PriceListItems', updates, principal.userId, reason);
    }

    mnCatalogInvalidateStorefrontCache_();
    return {
      success: true,
      productId: prod.product_id,
      sku: prod.sku,
      priceListId: targetPl ? targetPl.price_list_id : '',
      packaging: merged.packaging,
      cartonQuantity: merged.piecesPerCarton || prod.carton_quantity || '',
      createdPrices: createdPrices,
      updatedPrices: updatedPrices
    };
  });
}

/** Computes smart preferred unit for a customer from SalesOrders + linked KiotViet orders + SystemSettings override. */
function mnCatalogComputeCustomerUnitPreference_(customerId) {
  const cid = String(customerId || '').trim();
  const cust = cid ? MN_DB.byId('Customers', cid) : null;
  if (!cust) return null;

  const unitsById = {};
  const activeUnitByCanon = {};
  MN_DB.all('Units').filter(mnCatalogActive_).forEach(u => {
    unitsById[String(u.unit_id)] = u;
    const canon = mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name);
    if (canon && !activeUnitByCanon[canon]) activeUnitByCanon[canon] = u;
  });

  const settingKey = 'UNIT_PREF_' + cid;
  const settingRow = MN_DB.all('SystemSettings').find(r => r.setting_key === settingKey);
  let manualCfg = { mode: 'AUTO', preferredUnitCode: '', preferredUnitId: '', note: '', updatedAt: '' };
  if (settingRow && settingRow.setting_value) {
    try {
      const p = JSON.parse(String(settingRow.setting_value));
      manualCfg = {
        mode: String(p.mode || 'AUTO').toUpperCase() === 'MANUAL' ? 'MANUAL' : 'AUTO',
        preferredUnitCode: mnCatalogNormalizeUnitCode_(p.preferredUnitCode || ''),
        preferredUnitId: String(p.preferredUnitId || ''),
        note: String(p.note || ''),
        updatedAt: String(settingRow.updated_at || '')
      };
    } catch (_) {}
  }

  const statsByCanon = {};
  const nowMs = Date.now();
  const recordUsage = (canonRaw, qtyVal, orderKey, dateIso) => {
    const canon = mnCatalogNormalizeUnitCode_(canonRaw);
    if (!canon) return;
    if (!statsByCanon[canon]) {
      statsByCanon[canon] = { unitCode: canon, orders: new Set(), lineCount: 0, totalQty: 0, weightedScore: 0, lastAt: '' };
    }
    const bucket = statsByCanon[canon];
    if (orderKey) bucket.orders.add(orderKey);
    bucket.lineCount += 1;
    bucket.totalQty += Number(qtyVal) || 0;
    const ageDays = Math.max(0, (nowMs - mnCatalogDateMs_(dateIso, nowMs)) / 86400000);
    const weight = 1 + Math.max(0, 1 - ageDays / 180) * 0.5;
    bucket.weightedScore += weight;
    if (dateIso && (!bucket.lastAt || String(dateIso) > bucket.lastAt)) bucket.lastAt = String(dateIso);
  };

  // 1) Backend 2 SalesOrders
  const custOrders = {};
  MN_DB.all('SalesOrders').forEach(o => {
    if (String(o.customer_id) !== cid) return;
    if (String(o.fulfillment_status || '').toUpperCase() === 'CANCELLED') return;
    custOrders[String(o.sales_order_id)] = o;
  });
  MN_DB.all('SalesOrderItems').forEach(it => {
    const o = custOrders[String(it.sales_order_id)];
    if (!o) return;
    const u = it.unit_id ? unitsById[String(it.unit_id)] : null;
    recordUsage(it.unit_snapshot || (u && (u.unit_code || u.unit_name)) || '', it.quantity_ordered, 'SO:' + o.sales_order_id, o.order_date || o.created_at);
  });

  // 2) Linked KiotViet historical orders (APPROVED links)
  const linkedSrcCustomerKeys = new Set();
  MN_DB.all('KVCustomerLinks').forEach(lk => {
    if (String(lk.customer_id) !== cid || String(lk.link_status) !== 'APPROVED') return;
    const kc = MN_DB.byId('KVSourceCustomers', lk.kv_customer_id);
    if (!kc) return;
    if (kc.source_customer_id) linkedSrcCustomerKeys.add(String(kc.source_customer_id).trim());
    if (kc.source_customer_code) linkedSrcCustomerKeys.add(String(kc.source_customer_code).trim());
  });
  if (linkedSrcCustomerKeys.size) {
    const kvOrderMap = {};
    MN_DB.all('KVSourceOrders').forEach(ko => {
      const scid = String(ko.source_customer_id || '').trim();
      if (!linkedSrcCustomerKeys.has(scid)) return;
      const st = String(ko.source_status || '').toUpperCase();
      if (st.includes('CANCEL') || st.includes('HUY') || st.includes('HỦY')) return;
      kvOrderMap[String(ko.kv_order_id)] = ko;
    });
    MN_DB.all('KVSourceItems').forEach(ki => {
      const ko = kvOrderMap[String(ki.kv_order_id)];
      if (!ko) return;
      recordUsage(ki.source_unit || '', ki.source_quantity, 'KV:' + ko.kv_order_id, ko.source_created_at || ko.last_imported_at);
    });
  }

  const totalScore = Object.keys(statsByCanon).reduce((s, k) => s + statsByCanon[k].weightedScore, 0);
  const allOrderKeys = new Set();
  let totalLines = 0;
  const packPriority = { THUNG: 4, LO: 3, HOP: 2, CAI: 1 };
  const breakdown = Object.keys(statsByCanon).map(k => {
    const b = statsByCanon[k];
    b.orders.forEach(ok => allOrderKeys.add(ok));
    totalLines += b.lineCount;
    const uRow = activeUnitByCanon[k];
    return {
      unitCode: k,
      unitId: uRow ? String(uRow.unit_id) : '',
      unitName: uRow ? String(uRow.unit_name) : ({ CAI: 'Cái', HOP: 'Hộp', LO: 'Lố', THUNG: 'Thùng' }[k] || k),
      orderCount: b.orders.size,
      lineCount: b.lineCount,
      totalQuantity: Math.round(b.totalQty * 1000) / 1000,
      sharePercent: totalScore > 0 ? Math.round((b.weightedScore / totalScore) * 100) : 0,
      score: Math.round(b.weightedScore * 100) / 100,
      lastOrderedAt: b.lastAt
    };
  }).sort((a, b) =>
    b.score - a.score ||
    b.orderCount - a.orderCount ||
    (packPriority[b.unitCode] || 0) - (packPriority[a.unitCode] || 0)
  );

  const detected = breakdown[0] || null;
  const detectedUnitCode = detected ? detected.unitCode : '';
  const topShare = detected ? detected.sharePercent : 0;
  const confidence = !detected ? 'NONE' : ((totalLines >= 2 && topShare >= 50) ? 'HIGH' : 'MEDIUM');

  const cType = String(cust.customer_type || '').trim().toUpperCase();
  const typeDefaultCode = ['WHOLESALE', 'AGENT'].includes(cType) ? 'THUNG' : (cType === 'HORECA' ? 'HOP' : 'CAI');

  let effectiveUnitCode = '';
  let source = 'CUSTOMER_TYPE_DEFAULT';
  if (manualCfg.mode === 'MANUAL' && manualCfg.preferredUnitCode) {
    effectiveUnitCode = manualCfg.preferredUnitCode;
    source = 'MANUAL';
  } else if (detectedUnitCode) {
    effectiveUnitCode = detectedUnitCode;
    source = 'HISTORY_AUTO';
  } else {
    effectiveUnitCode = typeDefaultCode;
    source = 'CUSTOMER_TYPE_DEFAULT';
  }

  const effUnit = (manualCfg.mode === 'MANUAL' && manualCfg.preferredUnitId && unitsById[manualCfg.preferredUnitId]) ||
    activeUnitByCanon[effectiveUnitCode] || null;
  const labelMap = { CAI: 'Cái / Ly', HOP: 'Hộp', LO: 'Lố (12 Cái)', THUNG: 'Thùng' };

  return {
    success: true,
    customerId: String(cust.customer_id),
    customerCode: String(cust.customer_code || ''),
    customerName: String(cust.customer_name || ''),
    customerType: cType,
    mode: manualCfg.mode,
    manualUnitCode: manualCfg.preferredUnitCode,
    manualUnitId: manualCfg.preferredUnitId,
    detectedUnitCode: detectedUnitCode,
    detectedUnitName: detected ? detected.unitName : '',
    detectedSharePercent: topShare,
    confidence: confidence,
    effectiveUnitCode: effectiveUnitCode,
    effectiveUnitId: effUnit ? String(effUnit.unit_id) : '',
    effectiveUnitLabel: effUnit ? String(effUnit.unit_name) : (labelMap[effectiveUnitCode] || effectiveUnitCode),
    source: source,
    totalOrders: allOrderKeys.size,
    totalLines: totalLines,
    breakdown: breakdown,
    note: manualCfg.note,
    updatedAt: manualCfg.updatedAt
  };
}

function mnCatalogGetCustomerUnitPreference_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  if (principal.userType !== 'CUSTOMER') {
    mnCatalogRequireAny_(principal, ['CUSTOMER.READ', 'PRODUCT.READ', 'ORDER.READ', 'ORDER.CREATE']);
  }
  const customer = mnCatalogResolveCustomer_(input || {}, principal);
  return mnCatalogComputeCustomerUnitPreference_(customer.customer_id);
}

function mnCatalogSaveCustomerUnitPref_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  if (principal.userType !== 'CUSTOMER') {
    mnCatalogRequireAny_(principal, ['CUSTOMER.MANAGE', 'PRICE.MANAGE', 'ORDER.CREATE']);
  }
  input = input || {};
  const customer = mnCatalogResolveCustomer_(input, principal);
  const mode = String(input.mode || (input.preferred_unit_code || input.preferred_unit_id ? 'MANUAL' : 'AUTO')).trim().toUpperCase();
  mnAssert_(['AUTO', 'MANUAL'].includes(mode), 'Chế độ ĐVT ưu tiên phải là AUTO hoặc MANUAL.');

  let prefCode = mnCatalogNormalizeUnitCode_(input.preferred_unit_code || '');
  let prefUnitId = String(input.preferred_unit_id || '').trim();
  if (prefUnitId) {
    const u = MN_DB.byId('Units', prefUnitId);
    mnAssert_(mnCatalogActive_(u), 'Đơn vị tính ưu tiên không hoạt động.');
    if (!prefCode) prefCode = mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name);
  } else if (prefCode) {
    const foundU = MN_DB.all('Units').find(u => mnCatalogActive_(u) && mnCatalogNormalizeUnitCode_(u.unit_code || u.unit_name) === prefCode);
    if (foundU) prefUnitId = String(foundU.unit_id);
  }
  if (mode === 'MANUAL') {
    mnAssert_(!!prefCode, 'Vui lòng chọn đơn vị hiển thị ưa thích khi bật chế độ cố định.');
  }

  const settingKey = 'UNIT_PREF_' + customer.customer_id;
  const payloadStr = JSON.stringify({
    mode: mode,
    preferredUnitCode: mode === 'AUTO' ? '' : prefCode,
    preferredUnitId: mode === 'AUTO' ? '' : prefUnitId,
    note: String(input.note || '').trim().slice(0, 200)
  });

  MN_DB.withLock(() => {
    const existing = MN_DB.all('SystemSettings').find(r => r.setting_key === settingKey);
    if (existing) {
      MN_DB.updateUnlocked_('SystemSettings', existing.setting_id, {
        setting_value: payloadStr,
        setting_group: 'PRICING',
        description: 'Ưu tiên ĐVT hiển thị của khách ' + (customer.customer_code || customer.customer_id),
        version: Number(existing.version || 0) + 1
      }, principal.userId, String(input.reason || 'Cập nhật ĐVT ưu tiên khách hàng'));
    } else {
      MN_DB.insertUnlocked_('SystemSettings', {
        setting_id: mnId_(),
        setting_key: settingKey,
        setting_value: payloadStr,
        setting_group: 'PRICING',
        description: 'Ưu tiên ĐVT hiển thị của khách ' + (customer.customer_code || customer.customer_id),
        updated_by: principal.userId,
        updated_at: mnNow_(),
        version: 1
      }, principal.userId);
    }
  });

  return mnCatalogComputeCustomerUnitPreference_(customer.customer_id);
}

function mnCatalogListAvailableDeliveryTypesForZone_(zone, at) {
  const z = String(zone || '').trim().toUpperCase();
  const nowTs = at || mnNow_();
  const rules = MN_DB.all('DeliveryFeeRules').filter(rule =>
    mnCatalogActive_(rule) &&
    (!rule.zone_code || String(rule.zone_code).toUpperCase() === z) &&
    mnCatalogEffective_(rule.valid_from, rule.valid_to, nowTs)
  );
  const types = [...new Set(rules.map(r => String(r.delivery_type || '').trim().toUpperCase()).filter(Boolean))].sort();
  if (!types.includes('STANDARD') && MN_DB.all('DeliveryFeeRules').filter(mnCatalogActive_).length === 0) {
    types.unshift('STANDARD');
  }
  if (!types.includes('COUNTER_PICKUP')) types.push('COUNTER_PICKUP');
  return types.map(tp => ({ deliveryType: tp }));
}

function mnCatalogNormalizeProvinceLabel_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const canon = mnCatalogNormalizeProvinceCanon_(s);
  if (canon === 'HCM') return 'TP. Hồ Chí Minh';
  if (canon === 'HA NOI') return 'Hà Nội';
  if (canon === 'DA NANG') return 'Đà Nẵng';
  if (canon === 'HAI PHONG') return 'Hải Phòng';
  if (canon === 'CAN THO') return 'Cần Thơ';
  return s.replace(/^Tỉnh\s+/i, '').trim();
}

function mnCatalogParseNominatimAddress_(json) {
  if (!json || typeof json !== 'object' || json.error) return null;
  const addr = json.address && typeof json.address === 'object' ? json.address : {};
  const provinceRaw = addr.state || addr.province || (addr.city && !addr.state ? addr.city : '') || '';
  const province = mnCatalogNormalizeProvinceLabel_(provinceRaw);
  let district = String(addr.city_district || addr.district || addr.county || addr.town || addr.municipality || '').trim();
  if (!district && addr.city && addr.state && addr.city !== addr.state) district = String(addr.city).trim();
  let ward = String(addr.suburb || addr.quarter || addr.neighbourhood || addr.village || addr.hamlet || '').trim();
  if (ward && district && ward.toLowerCase() === district.toLowerCase()) {
    ward = String(addr.quarter || addr.neighbourhood || addr.hamlet || '').trim();
  }
  const roadParts = [
    addr.house_number,
    addr.road || addr.pedestrian || addr.residential || addr.footway || addr.path,
    addr.building || addr.amenity || addr.shop || addr.office
  ].filter(Boolean).map(v => String(v).trim());
  let addressLine = roadParts.join(' ').trim();
  if (!addressLine && json.display_name) {
    const skipSet = new Set([provinceRaw, province, district, ward, addr.country, addr.postcode]
      .filter(Boolean).map(v => String(v).trim().toLowerCase()));
    const segs = String(json.display_name).split(',').map(x => x.trim()).filter(x => x && !skipSet.has(x.toLowerCase()));
    addressLine = segs.slice(0, 2).join(', ');
  }
  return {
    province: province,
    district: district,
    ward: ward,
    address_line: addressLine,
    formattedAddress: String(json.display_name || [addressLine, ward, district, province].filter(Boolean).join(', ')),
    provider: 'NOMINATIM_OSM'
  };
}

function mnCatalogParseBigDataCloudAddress_(json) {
  if (!json || typeof json !== 'object' || !json.principalSubdivision) return null;
  const province = mnCatalogNormalizeProvinceLabel_(json.principalSubdivision || '');
  let district = String(json.city || '').trim();
  if (district && province && district.toLowerCase() === province.toLowerCase()) district = '';
  let ward = String(json.locality || '').trim();
  const adm = (json.localityInfo && Array.isArray(json.localityInfo.administrative))
    ? json.localityInfo.administrative.slice().sort((a, b) => (Number(a.adminLevel) || 0) - (Number(b.adminLevel) || 0))
    : [];
  if (!district) {
    const dNode = adm.find(a => Number(a.adminLevel) === 6 || /Quận|Huyện|Thị xã|Thành phố/i.test(String(a.name || '')));
    if (dNode && dNode.name && dNode.name !== province) district = String(dNode.name).trim();
  }
  if (!ward || ward === district) {
    const wNode = adm.find(a => Number(a.adminLevel) >= 8 || /Phường|Xã|Thị trấn/i.test(String(a.name || '')));
    if (wNode && wNode.name) ward = String(wNode.name).trim();
  }
  const formatted = [ward, district, province].filter(Boolean).join(', ');
  return {
    province: province,
    district: district,
    ward: ward,
    address_line: '',
    formattedAddress: formatted,
    provider: 'BIGDATACLOUD'
  };
}

function mnCatalogParseGoogleGeocodeAddress_(json) {
  if (!json || json.status !== 'OK' || !Array.isArray(json.results) || !json.results.length) return null;
  const first = json.results[0];
  const comps = Array.isArray(first.address_components) ? first.address_components : [];
  const pick = type => {
    const c = comps.find(x => Array.isArray(x.types) && x.types.includes(type));
    return c ? String(c.long_name || '').trim() : '';
  };
  const province = mnCatalogNormalizeProvinceLabel_(pick('administrative_area_level_1'));
  const district = pick('administrative_area_level_2') || pick('locality');
  const ward = pick('administrative_area_level_3') || pick('sublocality_level_1') || pick('sublocality');
  const streetNum = pick('street_number');
  const route = pick('route');
  const addressLine = [streetNum, route].filter(Boolean).join(' ') || String(first.formatted_address || '').split(',')[0].trim();
  return {
    province: province,
    district: district,
    ward: ward,
    address_line: addressLine,
    formattedAddress: String(first.formatted_address || ''),
    provider: 'GOOGLE_MAPS'
  };
}

function mnCatalogReverseGeocode_(input) {
  input = input || {};
  const lat = Number(input.latitude);
  const lng = Number(input.longitude);
  mnAssert_(Number.isFinite(lat) && lat >= -90 && lat <= 90, 'Vĩ độ (latitude) không hợp lệ.');
  mnAssert_(Number.isFinite(lng) && lng >= -180 && lng <= 180, 'Kinh độ (longitude) không hợp lệ.');
  mnAssert_(!(lat === 0 && lng === 0), 'Tọa độ vị trí không hợp lệ.');

  const roundLat = lat.toFixed(4);
  const roundLng = lng.toFixed(4);
  const cacheKey = 'MN_REVGEO_V1_' + roundLat + '_' + roundLng;
  let geo = null;

  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const rawCached = CacheService.getScriptCache().get(cacheKey);
      if (rawCached) {
        const parsedCache = JSON.parse(rawCached);
        if (parsedCache && parsedCache.province) geo = parsedCache;
      }
    }
  } catch (_) {}

  if (!geo && typeof UrlFetchApp !== 'undefined' && UrlFetchApp && typeof UrlFetchApp.fetch === 'function') {
    const gKey = (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties)
      ? String(PropertiesService.getScriptProperties().getProperty('MN_GOOGLE_MAPS_GEOCODE_KEY') || '').trim()
      : '';
    if (gKey) {
      try {
        const respG = UrlFetchApp.fetch(
          'https://maps.googleapis.com/maps/api/geocode/json?latlng=' + encodeURIComponent(lat + ',' + lng) +
            '&language=vi&key=' + encodeURIComponent(gKey),
          { muteHttpExceptions: true }
        );
        if (respG && respG.getResponseCode() === 200) {
          geo = mnCatalogParseGoogleGeocodeAddress_(JSON.parse(respG.getContentText()));
        }
      } catch (_) {}
    }
    if (!geo) {
      try {
        const respNom = UrlFetchApp.fetch(
          'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + encodeURIComponent(String(lat)) +
            '&lon=' + encodeURIComponent(String(lng)) + '&zoom=18&addressdetails=1&accept-language=vi',
          { headers: { 'User-Agent': 'MN-PPTANSAIGON-LotusGlass/2.0' }, muteHttpExceptions: true }
        );
        if (respNom && respNom.getResponseCode() === 200) {
          geo = mnCatalogParseNominatimAddress_(JSON.parse(respNom.getContentText()));
        }
      } catch (_) {}
    }
    if (!geo) {
      try {
        const respBdc = UrlFetchApp.fetch(
          'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + encodeURIComponent(String(lat)) +
            '&longitude=' + encodeURIComponent(String(lng)) + '&localityLanguage=vi',
          { muteHttpExceptions: true }
        );
        if (respBdc && respBdc.getResponseCode() === 200) {
          geo = mnCatalogParseBigDataCloudAddress_(JSON.parse(respBdc.getContentText()));
        }
      } catch (_) {}
    }
    if (geo && geo.province) {
      try {
        if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
          CacheService.getScriptCache().put(cacheKey, JSON.stringify(geo), 3600);
        }
      } catch (_) {}
    }
  }

  const suggested = geo || {
    province: '',
    district: '',
    ward: '',
    address_line: '',
    formattedAddress: '',
    provider: 'CLIENT_FALLBACK_REQUIRED'
  };
  const deliveryZone = suggested.province ? mnCatalogResolveDeliveryZone_(suggested) : '';
  const availableDeliveryTypes = mnCatalogListAvailableDeliveryTypesForZone_(deliveryZone, mnNow_());
  return {
    success: true,
    exact: Boolean(geo && geo.province),
    latitude: lat,
    longitude: lng,
    provider: suggested.provider,
    suggested: {
      province: suggested.province,
      district: suggested.district,
      ward: suggested.ward,
      address_line: suggested.address_line,
      formattedAddress: suggested.formattedAddress
    },
    deliveryZone: deliveryZone,
    availableDeliveryTypes: availableDeliveryTypes
  };
}

function mnCatalogQuoteGuestOrder_(input) {
  input = input || {};
  mnAssert_(Array.isArray(input.items) && input.items.length > 0 && input.items.length <= 100,
    'Đơn hàng cần từ 1 đến 100 dòng sản phẩm để báo giá.');
  const at = mnNow_();
  let subtotal = 0, taxTotal = 0, merchandiseTotal = 0, taxRulePending = false;
  const lines = input.items.map((raw, index) => {
    const qty = Number(raw && raw.quantity);
    mnAssert_(Number.isFinite(qty) && qty > 0, 'Số lượng dòng ' + (index + 1) + ' phải lớn hơn 0.');
    const price = mnCatalogQuotePriceForType_({
      product_id: raw.product_id,
      unit_id: raw.unit_id,
      quantity: qty,
      at: at
    }, 'RETAIL');
    const gross = Math.round(Number(price.unitPrice) * qty);
    const tax = mnCatalogQuoteTaxForType_(price.productId, 'RETAIL', gross, at, true);
    if (tax.taxRulePending) taxRulePending = true;
    const net = tax.taxIncluded ? gross - Number(tax.taxAmount) : gross;
    const taxAmount = Number(tax.taxAmount);
    const lineTotal = net + taxAmount;
    subtotal += net;
    taxTotal += taxAmount;
    merchandiseTotal += lineTotal;
    return {
      productId: price.productId,
      unitId: price.unitId,
      sku: price.sku,
      productName: price.productName,
      unitCode: price.unitCode,
      quantity: qty,
      unitPrice: Number(price.unitPrice),
      unitFactor: Number(price.unitFactor || 1),
      baseUnitCode: price.baseUnitCode || price.unitCode,
      derivedFromUnitCode: price.derivedFromUnitCode || '',
      priceListId: price.priceListId,
      priceListCode: price.priceListCode,
      priceItemId: price.priceItemId,
      taxRuleId: tax.taxRuleId,
      taxRate: Number(tax.taxRatePercent),
      taxIncluded: !!tax.taxIncluded,
      taxAmount: taxAmount,
      lineTotal: lineTotal
    };
  });

  const dType = String(input.delivery_type || 'STANDARD').trim().toUpperCase();
  const addrLike = {
    province: String(input.province || '').trim(),
    district: String(input.district || '').trim(),
    ward: String(input.ward || '').trim(),
    address_line: String(input.address_line || '').trim()
  };
  let delivery = null;
  let deliveryFee = 0;
  let deliveryZone = addrLike.province ? mnCatalogResolveDeliveryZone_(addrLike) : '';
  if (dType === 'COUNTER_PICKUP') {
    delivery = mnCatalogQuoteDeliveryForAddressObj_(null, 'COUNTER_PICKUP', subtotal, null, at, true);
  } else if (addrLike.province) {
    delivery = mnCatalogQuoteDeliveryForAddressObj_(addrLike, dType, subtotal, null, at, true);
    deliveryFee = Number(delivery.deliveryFee || 0);
  }
  const availableDeliveryTypes = mnCatalogListAvailableDeliveryTypesForZone_(deliveryZone, at);
  return {
    success: true,
    isGuest: true,
    customerType: 'RETAIL',
    lines: lines,
    subtotal: subtotal,
    taxTotal: taxTotal,
    merchandiseTotal: merchandiseTotal,
    deliveryFee: deliveryFee,
    grandTotal: merchandiseTotal + deliveryFee,
    deliveryZone: deliveryZone,
    delivery: delivery,
    deliveryRuleName: delivery ? delivery.ruleName : '',
    taxRulePending: taxRulePending,
    deliveryRulePending: Boolean(delivery && delivery.deliveryRulePending),
    availableDeliveryTypes: availableDeliveryTypes
  };
}
