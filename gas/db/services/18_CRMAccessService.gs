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
  if (!input.contact && (input.phone || input.email)) {
    input.contact = {
      phone: String(input.phone || '').trim(),
      email: String(input.email || '').trim(),
      contact_name: String(input.customer_name || '').trim()
    };
  }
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
  return MN_DB.withLock(()=>{
    const existing=MN_DB.byId('CustomerAddresses',addressId);
    if(existing) {
      mnAssert_(String(existing.status)==='ACTIVE','Địa chỉ đã ngừng hoạt động; không tự khôi phục bằng idempotency key.');
      Object.keys(payload).forEach(k=>mnAssert_(String(existing[k]??'')===String(payload[k]??''),
        'Idempotency key địa chỉ đã được dùng cho payload khác.'));
    }
    const allAddrs=MN_DB.all('CustomerAddresses');
    const hasDefault=allAddrs.some(row=>
      String(row.customer_id)===customerId&&row.status==='ACTIVE'&&row.is_default===true&&
      String(row.address_id)!==addressId
    );
    const makeDefault=input.is_default===true||!hasDefault;
    const now=mnNow_();
    if(!existing) MN_DB.insertUnlocked_('CustomerAddresses',{
      address_id:addressId,...payload,is_default:makeDefault,status:'ACTIVE',
      created_at:now,created_by:principal.userId,
      updated_at:now,updated_by:principal.userId
    },principal.userId);
    if(makeDefault) {
      const addrUpdates=allAddrs.filter(row=>
        String(row.customer_id)===customerId&&String(row.address_id)!==addressId&&row.is_default===true
      ).map(row=>({id:row.address_id,changes:{is_default:false},reason:'Set another address as default'}));
      if(existing && existing.is_default!==true) {
        addrUpdates.push({
          id:addressId,
          changes:{is_default:true,updated_at:now,updated_by:principal.userId},
          reason:'Set default delivery address'
        });
      }
      if(addrUpdates.length) MN_DB.batchUpdateUnlocked_('CustomerAddresses',addrUpdates,principal.userId,'Set default delivery address');
      MN_DB.updateUnlocked_('Customers',customerId,{default_address_id:addressId,updated_at:now,updated_by:principal.userId},
        principal.userId,'Set default delivery address');
    }
    return {success:true,addressId,customerId,isDefault:makeDefault,recovered:!!existing};
  });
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
  return MN_DB.withLock(()=>{
    const now=mnNow_();
    const addrUpdates=MN_DB.all('CustomerAddresses').filter(row=>
      String(row.customer_id)===customerId&&String(row.address_id)!==String(addressId)&&row.is_default===true
    ).map(row=>({id:row.address_id,changes:{is_default:false},reason:'Change default delivery address'}));
    addrUpdates.push({
      id:addressId,
      changes:{is_default:true,updated_at:now,updated_by:principal.userId},
      reason:'Set default delivery address'
    });
    MN_DB.batchUpdateUnlocked_('CustomerAddresses',addrUpdates,principal.userId,'Set default delivery address');
    MN_DB.updateUnlocked_('Customers',customerId,{default_address_id:addressId,updated_at:now,updated_by:principal.userId},
      principal.userId,'Set default delivery address');
    return {success:true,customerId,addressId};
  });
}


/** Search customers within scope; joins CustomerContacts & Users so phone search works accurately. */
function mnCrmSearchCustomersForPrincipal_(filters,principal) {
  mnAuthzRequirePermission_(principal,'CUSTOMER.READ');
  mnAssert_(['ADMIN','STAFF'].includes(principal.userType),'Chức năng chỉ dành cho nhân viên nội bộ.');
  filters=filters||{};
  const query=String(filters.query||'').trim().toLocaleLowerCase('vi');
  const includeInactive=filters.includeInactive===true && mnAuthzHasRole_(principal,'ADMIN');

  const phoneByCustomer={};
  const emailByCustomer={};
  MN_DB.all('CustomerContacts').forEach(ct=>{
    if(String(ct.status)!=='ACTIVE') return;
    const cid=String(ct.customer_id);
    if(!phoneByCustomer[cid] || ct.is_primary===true) {
      if(ct.phone) phoneByCustomer[cid]=String(ct.phone);
      if(ct.email) emailByCustomer[cid]=String(ct.email);
    }
  });
  const usersById={};
  MN_DB.all('Users').forEach(u=>{ usersById[String(u.user_id)]=u; });
  const salesByCustomer={};
  MN_DB.all('SalesAssignments').forEach(sa=>{
    if(sa.is_current===true) salesByCustomer[String(sa.customer_id)]=String(sa.sales_user_id);
  });

  const rows=MN_DB.all('Customers').filter(row=>{
    if(!includeInactive && String(row.status)!=='ACTIVE') return false;
    if(!(mnAuthzCanAccessCustomer_(principal,row.customer_id)||mnAuthzHasRole_(principal,'ACCOUNTANT'))) return false;
    if(!query) return true;
    const cid=String(row.customer_id);
    const linked=row.user_id?usersById[String(row.user_id)]:null;
    const phone=phoneByCustomer[cid]||(linked&&linked.phone)||'';
    const email=emailByCustomer[cid]||(linked&&linked.email)||'';
    return [
      row.customer_code,row.customer_name,phone,email,row.tax_code,row.company_name
    ].some(value=>String(value||'').toLocaleLowerCase('vi').includes(query));
  }).sort((a,b)=>String(a.customer_name).localeCompare(String(b.customer_name),'vi'));
  const offset=Math.max(0,Math.floor(Number(filters.offset)||0));
  const limit=Math.min(100,Math.max(1,Math.floor(Number(filters.limit)||25)));
  return {success:true,total:rows.length,offset,limit,items:rows.slice(offset,offset+limit).map(row=>{
    const cid=String(row.customer_id);
    const linked=row.user_id?usersById[String(row.user_id)]:null;
    return {
      customerId:cid,customerCode:row.customer_code,
      customerName:row.customer_name,
      phone:phoneByCustomer[cid]||(linked&&linked.phone)||'',
      email:emailByCustomer[cid]||(linked&&linked.email)||'',
      customerType:row.customer_type,
      taxCode:row.tax_code||'',
      companyName:row.company_name||'',
      notes:row.notes||'',
      tierCode:row.tier_code||'',
      totalEligiblePurchase:Number(row.total_eligible_purchase||0),
      defaultAddressId:row.default_address_id||'',
      status:row.status,
      salesUserId:salesByCustomer[cid]||'',
      salesUserName:(salesByCustomer[cid]&&usersById[salesByCustomer[cid]]?usersById[salesByCustomer[cid]].full_name:'')||''
    };
  })};
}

function mnCrmUpdateCustomerForPrincipal_(customerId,changes,reason,principal) {
  mnAuthzRequirePermission_(principal,'CUSTOMER.UPDATE');
  mnAuthzRequireCustomerScope_(principal,customerId);
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật khách hàng.');
  changes=changes||{};
  const allowed=['customer_name','customer_type','tax_code','company_name','notes','status','phone','email'];
  Object.keys(changes).forEach(k=>mnAssert_(allowed.includes(k),'Không được phép cập nhật Customers.'+k));
  return MN_DB.withLock(()=>{
    const existing=MN_DB.byId('Customers',customerId);
    mnAssert_(existing,'Không tìm thấy khách hàng.','NOT_FOUND');
    const patch={};
    if(changes.customer_name!==undefined) {
      const name=String(changes.customer_name||'').trim();
      mnAssert_(name.length>=2&&name.length<=120,'Tên khách hàng không hợp lệ.');
      patch.customer_name=name;
    }
    if(changes.customer_type!==undefined) {
      const ct=String(changes.customer_type||'').trim().toUpperCase();
      mnAssert_(['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER'].includes(ct),
        'Loại khách hàng không hợp lệ.');
      patch.customer_type=ct;
    }
    if(changes.tax_code!==undefined) patch.tax_code=String(changes.tax_code||'').trim();
    if(changes.company_name!==undefined) patch.company_name=String(changes.company_name||'').trim();
    if(changes.notes!==undefined) patch.notes=String(changes.notes||'').trim();
    if(changes.status!==undefined) {
      const st=String(changes.status||'').trim().toUpperCase();
      mnAssert_(['ACTIVE','INACTIVE'].includes(st),'Trạng thái khách hàng chỉ cho phép ACTIVE hoặc INACTIVE.');
      patch.status=st;
    }
    const hasContactChange=changes.phone!==undefined||changes.email!==undefined;
    mnAssert_(Object.keys(patch).length>0||hasContactChange,'Không có thông tin cần cập nhật.');
    let updated=existing;
    if(Object.keys(patch).length>0) {
      updated=MN_DB.updateUnlocked_('Customers',customerId,patch,principal.userId,String(reason).trim()).data;
    }
    if(hasContactChange) {
      const contacts=MN_DB.all('CustomerContacts').filter(ct=>
        String(ct.customer_id)===String(customerId)&&String(ct.status)==='ACTIVE'
      );
      const primary=contacts.find(ct=>ct.is_primary===true)||contacts[0]||null;
      const contactPatch={updated_at:mnNow_(),updated_by:principal.userId};
      if(changes.phone!==undefined) {
        const phone=mnAuthNormalizePhone_(changes.phone);
        mnAssert_(!phone||/^0\d{8,11}$/.test(phone),'Số điện thoại liên hệ không hợp lệ.');
        contactPatch.phone=phone;
      }
      if(changes.email!==undefined) {
        const email=String(changes.email||'').trim().toLowerCase();
        mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email liên hệ không hợp lệ.');
        contactPatch.email=email;
      }
      if(primary) {
        MN_DB.updateUnlocked_('CustomerContacts',primary.contact_id,contactPatch,principal.userId,String(reason).trim());
      } else {
        MN_DB.insertUnlocked_('CustomerContacts',{
          contact_id:mnId_(),customer_id:customerId,
          contact_name:updated.customer_name,
          phone:contactPatch.phone||'',email:contactPatch.email||'',
          contact_role:'',is_primary:true,verified_at:'',
          status:'ACTIVE',created_at:mnNow_(),created_by:principal.userId,
          updated_at:mnNow_(),updated_by:principal.userId
        },principal.userId);
      }
    }
    return {success:true,customerId:updated.customer_id,status:updated.status,customerName:updated.customer_name,customerType:updated.customer_type};
  });
}

function mnCrmUpdateCustomerAddressForPrincipal_(addressId,changes,reason,principal) {
  mnAuthzRequirePrincipal_(principal);
  if(principal.userType==='CUSTOMER') mnAuthzRequirePermission_(principal,'ORDER.CREATE');
  else mnAuthzRequirePermission_(principal,'CUSTOMER_ADDRESS.MANAGE');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do cập nhật địa chỉ.');
  changes=changes||{};
  const allowed=['recipient_name','recipient_phone','province','district','ward','address_line','latitude','longitude','access_instructions','truck_access','parking_notes','delivery_time_note','fragile_handling_note','status'];
  Object.keys(changes).forEach(k=>mnAssert_(allowed.includes(k),'Không được phép cập nhật CustomerAddresses.'+k));
  return MN_DB.withLock(()=>{
    const addr=MN_DB.byId('CustomerAddresses',addressId);
    mnAssert_(addr,'Không tìm thấy địa chỉ giao hàng.','NOT_FOUND');
    mnAuthzRequireCustomerScope_(principal,addr.customer_id);
    const patch={};
    if(changes.recipient_name!==undefined) patch.recipient_name=mnCatalogText_(changes.recipient_name,'tên người nhận');
    if(changes.recipient_phone!==undefined) {
      const phone=mnAuthNormalizePhone_(changes.recipient_phone);
      mnAssert_(/^0\d{9,10}$/.test(phone),'Số điện thoại người nhận không hợp lệ.');
      patch.recipient_phone=phone;
    }
    if(changes.province!==undefined) patch.province=mnCatalogText_(changes.province,'tỉnh/thành');
    if(changes.district!==undefined) patch.district=String(changes.district||'').trim();
    if(changes.ward!==undefined) patch.ward=String(changes.ward||'').trim();
    if(changes.address_line!==undefined) patch.address_line=mnCatalogText_(changes.address_line,'địa chỉ chi tiết');
    const effLat=changes.latitude!==undefined?(changes.latitude==null||changes.latitude===''?'':Number(changes.latitude)):(addr.latitude===''||addr.latitude==null?'':Number(addr.latitude));
    const effLng=changes.longitude!==undefined?(changes.longitude==null||changes.longitude===''?'':Number(changes.longitude)):(addr.longitude===''||addr.longitude==null?'':Number(addr.longitude));
    if(changes.latitude!==undefined||changes.longitude!==undefined) {
      mnAssert_((effLat===''&&effLng==='')||(effLat!==''&&effLng!==''),'Latitude/longitude phải đi cùng nhau.');
      if(effLat!=='') mnAssert_(Number.isFinite(effLat)&&effLat>=-90&&effLat<=90,'Latitude không hợp lệ.');
      if(effLng!=='') mnAssert_(Number.isFinite(effLng)&&effLng>=-180&&effLng<=180,'Longitude không hợp lệ.');
      if(changes.latitude!==undefined) patch.latitude=effLat;
      if(changes.longitude!==undefined) patch.longitude=effLng;
    }
    if(changes.access_instructions!==undefined) patch.access_instructions=String(changes.access_instructions||'').trim();
    if(changes.truck_access!==undefined) patch.truck_access=(changes.truck_access===''||changes.truck_access===null)?'':Boolean(changes.truck_access===true||changes.truck_access==='true');
    if(changes.parking_notes!==undefined) patch.parking_notes=String(changes.parking_notes||'').trim();
    if(changes.delivery_time_note!==undefined) patch.delivery_time_note=String(changes.delivery_time_note||'').trim();
    if(changes.fragile_handling_note!==undefined) patch.fragile_handling_note=String(changes.fragile_handling_note||'').trim();
    if(changes.status!==undefined) {
      const st=String(changes.status||'').trim().toUpperCase();
      mnAssert_(['ACTIVE','INACTIVE'].includes(st),'Trạng thái địa chỉ không hợp lệ.');
      patch.status=st;
      if(st==='INACTIVE') patch.is_default=false;
    }
    mnAssert_(Object.keys(patch).length>0,'Không có thông tin địa chỉ cần cập nhật.');
    const updated=MN_DB.updateUnlocked_('CustomerAddresses',addressId,patch,principal.userId,String(reason).trim()).data;
    if(patch.status==='INACTIVE' && addr.is_default===true) {
      const fallback=MN_DB.all('CustomerAddresses').find(row=>
        String(row.customer_id)===String(addr.customer_id) &&
        String(row.address_id)!==String(addressId) &&
        String(row.status)==='ACTIVE'
      );
      if(fallback) {
        MN_DB.updateUnlocked_('CustomerAddresses',fallback.address_id,{is_default:true},principal.userId,'Promote fallback default address');
        MN_DB.updateUnlocked_('Customers',addr.customer_id,{default_address_id:fallback.address_id},principal.userId,'Update fallback default address');
      } else {
        MN_DB.updateUnlocked_('Customers',addr.customer_id,{default_address_id:''},principal.userId,'Clear default address');
      }
    }
    return {success:true,addressId:updated.address_id,customerId:updated.customer_id,status:updated.status};
  });
}

