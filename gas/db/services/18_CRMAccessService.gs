/**
 * CRM service boundary adapters.
 *
 * These wrappers are the only supported entry points for API handlers:
 * the actor is derived from the verified principal, never from request JSON.
 * The lower-level legacy-style helpers remain internal implementation details
 * until they are refactored into transactional/recoverable operations.
 */

function mnCrmCreateCustomerForPrincipal_(input, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.CREATE');
  input = Object.assign({}, input || {});

  // A caller cannot link an arbitrary login account or assign a Sales owner
  // by supplying user_id / salesUserId in the request.
  delete input.user_id;
  const requestedSalesUserId=String(input.salesUserId||'');
  delete input.salesUserId;
  if (mnAuthzHasRole_(principal,'SALES')) {
    input.salesUserId=principal.userId;
  } else if (mnAuthzHasRole_(principal,'ADMIN') && requestedSalesUserId) {
    const target=MN_DB.byId('Users',requestedSalesUserId);
    mnAssert_(target && String(target.status)==='ACTIVE' && String(target.user_type)==='STAFF',
      'Nhân viên Sales được chọn không hoạt động.');
    const roleIds=MN_DB.all('UserRoles').filter(row=>
      String(row.user_id)===requestedSalesUserId && String(row.status)==='ACTIVE' && !row.revoked_at
    ).map(row=>String(row.role_id));
    mnAssert_(MN_DB.all('Roles').some(role=>roleIds.includes(String(role.role_id)) &&
      String(role.role_code)==='SALES' && String(role.status)==='ACTIVE'),
      'Tài khoản được chọn chưa có vai trò SALES đang hoạt động.');
    input.salesUserId=requestedSalesUserId;
  }

  const result = mnCrmCreateCustomer(input, principal.userId);
  return result;
}

function mnCrmAssignSalesOwnerForPrincipal_(customerId, salesUserId, reason, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.ASSIGN_SALES');
  mnAssert_(!!String(reason || '').trim(), 'Bắt buộc ghi lý do phân công Sales.');

  const customer = MN_DB.byId('Customers', customerId);
  mnAssert_(customer && String(customer.status) === 'ACTIVE',
    'Không tìm thấy khách hàng đang hoạt động.');

  const target = MN_DB.byId('Users', salesUserId);
  mnAssert_(target && String(target.status) === 'ACTIVE' &&
    String(target.user_type) === 'STAFF',
    'Nhân viên Sales được chọn không hoạt động.');

  const targetRoleIds = MN_DB.all('UserRoles')
    .filter(row => String(row.user_id) === String(target.user_id) &&
      String(row.status) === 'ACTIVE' && !row.revoked_at)
    .map(row => String(row.role_id));
  const isSales = MN_DB.all('Roles').some(role =>
    targetRoleIds.includes(String(role.role_id)) &&
    String(role.role_code) === 'SALES' && String(role.status) === 'ACTIVE'
  );
  mnAssert_(isSales, 'Tài khoản được chọn chưa có vai trò SALES đang hoạt động.');

  return mnCrmAssignSalesOwner(
    customerId, salesUserId, principal.userId, String(reason).trim()
  );
}



/** Add a delivery address for the authenticated customer or an assigned customer. */
function mnCrmAddCustomerAddressForPrincipal_(input,principal) {
  mnAuthzRequirePrincipal_(principal);
  input=input||{};
  let customerId='';
  if(principal.userType==='CUSTOMER') {
    mnAuthzRequirePermission_(principal,'ORDER.CREATE');
    customerId=String(principal.customerId);
  } else {
    mnAuthzRequirePermission_(principal,'CUSTOMER_ADDRESS.MANAGE');
    customerId=mnCatalogText_(input.customer_id,'khách hàng');
  }
  mnAuthzRequireCustomerScope_(principal,customerId);
  const customer=MN_DB.byId('Customers',customerId);
  mnAssert_(customer&&String(customer.status)==='ACTIVE','Khách hàng không hoạt động.');
  const recipientName=mnCatalogText_(input.recipient_name||customer.customer_name,'tên người nhận');
  const linkedUser=customer.user_id?MN_DB.byId('Users',customer.user_id):null;
  const phone=mnAuthNormalizePhone_(input.recipient_phone||(linkedUser&&linkedUser.phone)||'');
  mnAssert_(/^0\d{9,10}$/.test(phone),'Số điện thoại người nhận không hợp lệ.');
  const province=mnCatalogText_(input.province,'tỉnh/thành');
  const addressLine=mnCatalogText_(input.address_line,'địa chỉ chi tiết');
  const district=String(input.district||'').trim(),ward=String(input.ward||'').trim();
  const lat=input.latitude==null||input.latitude===''?'':Number(input.latitude);
  const lng=input.longitude==null||input.longitude===''?'':Number(input.longitude);
  mnAssert_((lat===''&&lng==='')||(lat!==''&&lng!==''),'Latitude/longitude phải đi cùng nhau.');
  if(lat!=='') mnAssert_(Number.isFinite(lat)&&lat>=-90&&lat<=90,'Latitude không hợp lệ.');
  if(lng!=='') mnAssert_(Number.isFinite(lng)&&lng>=-180&&lng<=180,'Longitude không hợp lệ.');
  const key=mnCatalogText_(input.idempotency_key,'idempotency_key');
  mnAssert_(key.length>=8&&key.length<=128,'idempotency_key không hợp lệ.');
  const addressId='ADDR-'+mnOrderHash_({customer_id:customerId,key:key}).slice(0,28).toUpperCase();
  const payload={
    customer_id:customerId,recipient_name:recipientName,recipient_phone:phone,
    province,district,ward,address_line:addressLine,latitude:lat,longitude:lng,
    access_instructions:String(input.access_instructions||''),
    truck_access:input.truck_access===true,
    parking_notes:String(input.parking_notes||''),
    delivery_time_note:String(input.delivery_time_note||''),
    fragile_handling_note:String(input.fragile_handling_note||'')
  };
  const existing=MN_DB.byId('CustomerAddresses',addressId);
  if(existing) {
    mnAssert_(String(existing.status)==='ACTIVE','Địa chỉ đã ngừng hoạt động; không tự khôi phục bằng idempotency key.');
    Object.keys(payload).forEach(k=>mnAssert_(String(existing[k]??'')===String(payload[k]??''),
      'Idempotency key địa chỉ đã được dùng cho payload khác.'));
  }
  const hasDefault=MN_DB.all('CustomerAddresses').some(row=>
    String(row.customer_id)===customerId&&row.status==='ACTIVE'&&row.is_default===true&&
    String(row.address_id)!==addressId
  );
  const makeDefault=input.is_default===true||!hasDefault;
  if(!existing) MN_DB.insert('CustomerAddresses',{
    address_id:addressId,...payload,is_default:makeDefault,status:'ACTIVE',
    created_at:mnNow_(),created_by:principal.userId,
    updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId);
  if(makeDefault) {
    MN_DB.all('CustomerAddresses').filter(row=>
      String(row.customer_id)===customerId&&String(row.address_id)!==addressId&&row.is_default===true
    ).forEach(row=>MN_DB.update('CustomerAddresses',row.address_id,{is_default:false},
      principal.userId,'Set another address as default'));
    MN_DB.update('CustomerAddresses',addressId,{is_default:true,updated_at:mnNow_(),updated_by:principal.userId},principal.userId,'Set default delivery address');
    MN_DB.update('Customers',customerId,{default_address_id:addressId,updated_at:mnNow_(),updated_by:principal.userId},
      principal.userId,'Set default delivery address');
  }
  return {success:true,addressId,customerId,isDefault:makeDefault,recovered:!!existing};
}

function mnCrmListCustomerAddressesForPrincipal_(requestedCustomerId,principal) {
  mnAuthzRequirePrincipal_(principal);
  let customerId='';
  if(principal.userType==='CUSTOMER') {
    mnAuthzRequirePermission_(principal,'ORDER.CREATE');
    customerId=String(principal.customerId);
  } else {
    mnAuthzRequirePermission_(principal,'CUSTOMER.READ');
    customerId=mnCatalogText_(requestedCustomerId,'khách hàng');
  }
  mnAuthzRequireCustomerScope_(principal,customerId);
  const items=MN_DB.all('CustomerAddresses').filter(row=>
    String(row.customer_id)===customerId&&String(row.status)==='ACTIVE'
  ).sort((a,b)=>Number(!!b.is_default)-Number(!!a.is_default));
  return {success:true,customerId,items};
}

function mnCrmSetDefaultCustomerAddressForPrincipal_(addressId,principal) {
  mnAuthzRequirePrincipal_(principal);
  let customerId='';
  if(principal.userType==='CUSTOMER') {
    mnAuthzRequirePermission_(principal,'ORDER.CREATE');
    customerId=String(principal.customerId);
  } else {
    mnAuthzRequirePermission_(principal,'CUSTOMER_ADDRESS.MANAGE');
  }
  const address=MN_DB.byId('CustomerAddresses',addressId);
  mnAssert_(address&&String(address.status)==='ACTIVE','Địa chỉ không hoạt động.');
  if(!customerId) customerId=String(address.customer_id);
  mnAuthzRequireCustomerScope_(principal,customerId);
  mnAssert_(String(address.customer_id)===customerId,'Địa chỉ không thuộc khách hàng.');
  MN_DB.all('CustomerAddresses').filter(row=>
    String(row.customer_id)===customerId&&String(row.address_id)!==String(addressId)&&row.is_default===true
  ).forEach(row=>MN_DB.update('CustomerAddresses',row.address_id,{is_default:false},
    principal.userId,'Change default delivery address'));
  MN_DB.update('CustomerAddresses',addressId,{is_default:true,updated_at:mnNow_(),updated_by:principal.userId},principal.userId,'Set default delivery address');
  MN_DB.update('Customers',customerId,{default_address_id:addressId,updated_at:mnNow_(),updated_by:principal.userId},
    principal.userId,'Set default delivery address');
  return {success:true,customerId,addressId};
}


/** Search active customers within the authenticated staff member's record scope. */
function mnCrmSearchCustomersForPrincipal_(filters,principal) {
  mnAuthzRequirePermission_(principal,'CUSTOMER.READ');
  mnAssert_(principal.userType==='STAFF','Chức năng chỉ dành cho nhân viên.');
  filters=filters||{};
  const query=String(filters.query||'').trim().toLocaleLowerCase('vi');
  mnAssert_(query.length>=2,'Nhập ít nhất 2 ký tự để tìm khách hàng.');
  const rows=MN_DB.all('Customers').filter(row=>
    String(row.status)==='ACTIVE' &&
    (mnAuthzCanAccessCustomer_(principal,row.customer_id)||mnAuthzHasRole_(principal,'ACCOUNTANT')) &&
    (!query || [
      row.customer_code,row.customer_name,row.phone,row.tax_code
    ].some(value=>String(value||'').toLocaleLowerCase('vi').includes(query)))
  ).sort((a,b)=>String(a.customer_name).localeCompare(String(b.customer_name),'vi'));
  const offset=Math.max(0,Math.floor(Number(filters.offset)||0));
  const limit=Math.min(50,Math.max(1,Math.floor(Number(filters.limit)||20)));
  return {success:true,total:rows.length,offset,limit,items:rows.slice(offset,offset+limit).map(row=>({
    customerId:row.customer_id,customerCode:row.customer_code,
    customerName:row.customer_name,phone:row.phone,
    customerType:row.customer_type
  }))};
}

