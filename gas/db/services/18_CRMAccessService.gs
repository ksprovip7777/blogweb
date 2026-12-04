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
  const addrById={};
  const fallbackAddrByCustomer={};
  MN_DB.all('CustomerAddresses').forEach(ad=>{
    if(String(ad.status)!=='ACTIVE') return;
    addrById[String(ad.address_id)]=ad;
    const cid=String(ad.customer_id);
    if(!fallbackAddrByCustomer[cid] || ad.is_default===true) fallbackAddrByCustomer[cid]=ad;
  });

  const primaryContactByCustomer={};
  const contactCountByCustomer={};
  MN_DB.all('CustomerContacts').forEach(ct=>{
    if(String(ct.status||'ACTIVE')!=='ACTIVE') return;
    const cid=String(ct.customer_id);
    contactCountByCustomer[cid]=(contactCountByCustomer[cid]||0)+1;
    if(!primaryContactByCustomer[cid] || ct.is_primary===true) primaryContactByCustomer[cid]=ct;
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
  const limit=Math.min(500,Math.max(1,Math.floor(Number(filters.limit)||25)));
  const unitPrefByCust={};
  MN_DB.all('SystemSettings').forEach(ss=>{
    const sk=String(ss.setting_key||'');
    if(!sk.startsWith('UNIT_PREF_')) return;
    const cid=sk.slice(10);
    try {
      const parsed=JSON.parse(String(ss.setting_value||'{}'));
      unitPrefByCust[cid]=String(parsed.preferredUnitCode||'').trim().toUpperCase();
    } catch(_){}
  });
  return {success:true,total:rows.length,offset,limit,tierRules:MN_DB.all('CustomerTierRules').map(r=>({
    tierRuleId:String(r.tier_rule_id||''),tierCode:String(r.tier_code||''),tierName:String(r.tier_name||''),
    minPurchaseAmount:Number(r.min_purchase_amount||0),evaluationPeriod:String(r.evaluation_period||''),
    benefitsJson:String(r.benefits_json||''),retentionRulesJson:String(r.retention_rules_json||''),
    downgradeRulesJson:String(r.downgrade_rules_json||''),validFrom:String(r.valid_from||''),
    validTo:String(r.valid_to||''),status:String(r.status||'')
  })),items:rows.slice(offset,offset+limit).map(row=>{
    const cid=String(row.customer_id);
    const linked=row.user_id?usersById[String(row.user_id)]:null;
    const defAddr=(row.default_address_id && addrById[String(row.default_address_id)]) || fallbackAddrByCustomer[cid] || null;
    const pContact=primaryContactByCustomer[cid]||null;
    return {
      customerId:cid,customerCode:row.customer_code,
      customerName:row.customer_name,
      preferredUnitCode:unitPrefByCust[cid]||'',
      phone:phoneByCustomer[cid]||(linked&&linked.phone)||'',
      email:emailByCustomer[cid]||(linked&&linked.email)||'',
      customerType:row.customer_type,
      customerSource:row.customer_source||'',
      taxCode:row.tax_code||'',
      companyName:row.company_name||'',
      notes:row.notes||'',
      tierCode:row.tier_code||'',
      tierApprovedAt:row.tier_approved_at||'',
      totalEligiblePurchase:Number(row.total_eligible_purchase||0),
      defaultAddressId:row.default_address_id||'',
      province:defAddr?String(defAddr.province||''):'',
      district:defAddr?String(defAddr.district||''):'',
      ward:defAddr?String(defAddr.ward||''):'',
      addressLine:defAddr?String(defAddr.address_line||''):'',
      latitude:defAddr&&defAddr.latitude!==''&&defAddr.latitude!=null?Number(defAddr.latitude):'',
      longitude:defAddr&&defAddr.longitude!==''&&defAddr.longitude!=null?Number(defAddr.longitude):'',
      accessInstructions:defAddr?String(defAddr.access_instructions||''):'',
      truckAccess:defAddr?String(defAddr.truck_access||''):'',
      parkingNotes:defAddr?String(defAddr.parking_notes||''):'',
      deliveryTimeNote:defAddr?String(defAddr.delivery_time_note||''):'',
      fragileHandlingNote:defAddr?String(defAddr.fragile_handling_note||''):'',
      contactName:pContact?String(pContact.contact_name||''):'',
      contactRole:pContact?String(pContact.contact_role||''):'',
      contactVerifiedAt:pContact?String(pContact.verified_at||''):'',
      contactCount:contactCountByCustomer[cid]||0,
      status:row.status,
      createdAt:row.created_at||'',
      updatedAt:row.updated_at||'',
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

/**
 * Atomic batch creation for tightly linked Customers + Contacts + Addresses + SalesAssignments
 * in a single locked Google Sheets batch write pass.
 */
function mnCrmBulkCreateCustomers_(input, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.CREATE');
  input = input || {};
  const rows = Array.isArray(input.rows) ? input.rows : [];
  mnAssert_(rows.length > 0 && rows.length <= 200, 'Danh sách nhập khách hàng phải từ 1 đến 200 dòng.');
  const skipDuplicates = input.skipDuplicates !== false;
  const defaultType = String(input.default_customer_type || 'RETAIL').trim().toUpperCase();
  const isSalesOnly = principal.userType === 'STAFF' && mnAuthzHasRole_(principal, 'SALES') && !mnAuthzHasPermission_(principal, 'CUSTOMER.ASSIGN_SALES');
  const defaultSalesUserId = isSalesOnly ? principal.userId : String(input.default_sales_user_id || '').trim();
  const allowedTypes = ['AGENT', 'WHOLESALE', 'RETAIL', 'COLLABORATOR', 'HORECA', 'MEMBER'];

  return MN_DB.withLock(() => {
    const now = mnNow_();
    const existingCustomers = MN_DB.all('Customers');
    const existingContacts = MN_DB.all('CustomerContacts');
    const seenPhones = new Set(existingContacts.map(c => mnKvNormalizePhone_(c.phone || '')).filter(Boolean));
    const seenTax = new Set(existingCustomers.map(c => mnKvNormalizeCode_(c.tax_code || '')).filter(Boolean));
    const seenCodes = new Set(existingCustomers.map(c => String(c.customer_code || '').trim().toUpperCase()).filter(Boolean));

    const customers = [];
    const contacts = [];
    const addresses = [];
    const assignments = [];
    const defaultAddressUpdates = [];
    const createdItems = [];
    const skipped = [];

    const validSalesIds = new Set(
      MN_DB.all('Users').filter(u => String(u.status) === 'ACTIVE' && String(u.user_type) === 'STAFF').map(u => String(u.user_id))
    );

    rows.forEach((raw, idx) => {
      const name = String(raw.customer_name || raw.name || '').trim();
      const phone = String(raw.phone || (raw.contact && raw.contact.phone) || raw.recipient_phone || '').trim();
      const cType = String(raw.customer_type || defaultType).trim().toUpperCase();
      if (!name) {
        skipped.push({ row: idx + 1, reason: 'Thiếu tên khách hàng' });
        return;
      }
      mnAssert_(allowedTypes.includes(cType), 'Dòng ' + (idx + 1) + ': nhóm khách không hợp lệ (' + cType + ').');
      const normPhone = mnKvNormalizePhone_(phone);
      const normTax = mnKvNormalizeCode_(raw.tax_code || '');
      if (skipDuplicates && ((normPhone && seenPhones.has(normPhone)) || (normTax && seenTax.has(normTax)))) {
        skipped.push({ row: idx + 1, customerName: name, phone, reason: 'Trùng SĐT hoặc MST đã có' });
        return;
      }

      const customerId = mnId_();
      const customCode = String(raw.customer_code || '').trim().toUpperCase();
      let code = customCode || ('CUS-' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyMMdd') + '-' + customerId.slice(0, 8).toUpperCase());
      mnAssert_(!seenCodes.has(code), 'Dòng ' + (idx + 1) + ': trùng mã khách hàng ' + code);
      seenCodes.add(code);
      if (normPhone) seenPhones.add(normPhone);
      if (normTax) seenTax.add(normTax);

      let addressId = '';
      const addrLine = String(raw.address_line || (raw.address && raw.address.address_line) || '').trim();
      const province = String(raw.province || (raw.address && raw.address.province) || '').trim();
      if (addrLine && province) {
        const recPhone = String(raw.recipient_phone || (raw.address && raw.address.recipient_phone) || phone).trim();
        mnAssert_(!!recPhone, 'Dòng ' + (idx + 1) + ' (' + name + '): địa chỉ giao cần có SĐT nhận hàng.');
        addressId = mnId_();
        addresses.push({
          address_id: addressId,
          customer_id: customerId,
          recipient_name: String(raw.recipient_name || name).trim(),
          recipient_phone: recPhone,
          province: province,
          district: String(raw.district || ''),
          ward: String(raw.ward || ''),
          address_line: addrLine,
          latitude: '',
          longitude: '',
          access_instructions: String(raw.access_instructions || ''),
          truck_access: raw.truck_access === true || String(raw.truck_access).toUpperCase() === 'TRUE' ? true : '',
          parking_notes: String(raw.parking_notes || ''),
          delivery_time_note: String(raw.delivery_time_note || ''),
          fragile_handling_note: String(raw.fragile_handling_note || ''),
          is_default: true,
          status: 'ACTIVE',
          created_at: now,
          created_by: principal.userId,
          updated_at: now,
          updated_by: principal.userId
        });
        defaultAddressUpdates.push({ id: customerId, changes: { default_address_id: addressId } });
      }

      customers.push({
        customer_id: customerId,
        customer_code: code,
        customer_name: name,
        customer_type: cType,
        user_id: '',
        tax_code: String(raw.tax_code || ''),
        company_name: String(raw.company_name || ''),
        default_address_id: '',
        customer_source: principal.userType === 'STAFF' && !isSalesOnly ? 'IMPORT' : 'SALES',
        tier_code: '',
        tier_approved_at: '',
        total_eligible_purchase: 0,
        status: 'ACTIVE',
        notes: String(raw.notes || ''),
        created_at: now,
        created_by: principal.userId,
        updated_at: now,
        updated_by: principal.userId
      });

      if (phone) {
        contacts.push({
          contact_id: mnId_(),
          customer_id: customerId,
          contact_name: String(raw.contact_name || name).trim(),
          phone: phone,
          email: String(raw.email || (raw.contact && raw.contact.email) || '').trim(),
          contact_role: String(raw.contact_role || ''),
          is_primary: true,
          verified_at: '',
          status: 'ACTIVE',
          created_at: now,
          created_by: principal.userId,
          updated_at: now,
          updated_by: principal.userId
        });
      }

      const targetSales = isSalesOnly ? principal.userId : String(raw.sales_user_id || raw.salesUserId || defaultSalesUserId || '').trim();
      if (targetSales) {
        if (!isSalesOnly && targetSales !== principal.userId) {
          mnAuthzRequirePermission_(principal, 'CUSTOMER.ASSIGN_SALES');
        }
        mnAssert_(validSalesIds.has(targetSales), 'Dòng ' + (idx + 1) + ': nhân viên Sales phụ trách không tồn tại hoặc đã khóa.');
        assignments.push({
          assignment_id: mnId_(),
          customer_id: customerId,
          sales_user_id: targetSales,
          assigned_at: now,
          assigned_by: principal.userId,
          ended_at: '',
          ended_by: '',
          reason: 'Bulk customer import assignment',
          is_current: true
        });
      }

      createdItems.push({ customerId, customerCode: code, customerName: name, addressId });
    });

    if (customers.length) MN_DB.batchInsertUnlocked_('Customers', customers, principal.userId);
    if (contacts.length) MN_DB.batchInsertUnlocked_('CustomerContacts', contacts, principal.userId);
    if (addresses.length) MN_DB.batchInsertUnlocked_('CustomerAddresses', addresses, principal.userId);
    if (assignments.length) MN_DB.batchInsertUnlocked_('SalesAssignments', assignments, principal.userId);
    if (defaultAddressUpdates.length) MN_DB.batchUpdateUnlocked_('Customers', defaultAddressUpdates, principal.userId, 'Set default customer addresses');

    return {
      success: true,
      created: createdItems.length,
      skippedCount: skipped.length,
      skipped: skipped,
      items: createdItems
    };
  });
}

function mnCrmSaveTierRule_(input, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.UPDATE');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được cấu hình quy tắc hạng khách hàng.');
  input = input || {};
  const tierCode = mnCatalogText_(input.tier_code || input.tierCode, 'mã hạng').toUpperCase();
  const tierName = mnCatalogText_(input.tier_name || input.tierName, 'tên hạng');
  const minPurchase = Number(input.min_purchase_amount != null ? input.min_purchase_amount : input.minPurchaseAmount);
  mnAssert_(Number.isFinite(minPurchase) && minPurchase >= 0, 'Doanh số tối thiểu phải là số không âm.');
  const evalPeriod = mnCatalogText_(input.evaluation_period || input.evaluationPeriod || 'YEARLY', 'kỳ xét hạng').toUpperCase();
  const status = String(input.status || 'ACTIVE').trim().toUpperCase();
  mnAssert_(['ACTIVE', 'INACTIVE'].includes(status), 'Trạng thái quy tắc hạng phải là ACTIVE hoặc INACTIVE.');
  const validFrom = String(input.valid_from || input.validFrom || mnNow_()).trim();
  const validTo = String(input.valid_to || input.validTo || '').trim();
  const benefitsJson = typeof input.benefits_json === 'string' && input.benefits_json.trim()
    ? input.benefits_json.trim() : JSON.stringify(input.benefits || {});

  return MN_DB.withLock(() => {
    const now = mnNow_();
    const ruleId = String(input.tier_rule_id || input.tierRuleId || '').trim();
    const existing = ruleId
      ? MN_DB.byId('CustomerTierRules', ruleId)
      : MN_DB.all('CustomerTierRules').find(r => String(r.tier_code).toUpperCase() === tierCode);
    if (existing) {
      const updated = MN_DB.updateUnlocked_('CustomerTierRules', existing.tier_rule_id, {
        tier_code: tierCode, tier_name: tierName, min_purchase_amount: minPurchase,
        evaluation_period: evalPeriod, benefits_json: benefitsJson,
        valid_from: existing.valid_from || validFrom, valid_to: validTo,
        status: status, updated_at: now, updated_by: principal.userId
      }, principal.userId, String(input.reason || 'Cập nhật quy tắc hạng khách hàng')).data;
      return { success: true, tierRuleId: updated.tier_rule_id, tierCode: updated.tier_code, status: updated.status };
    }
    const created = MN_DB.insertUnlocked_('CustomerTierRules', {
      tier_rule_id: mnId_(), tier_code: tierCode, tier_name: tierName,
      min_purchase_amount: minPurchase, evaluation_period: evalPeriod,
      benefits_json: benefitsJson, retention_rules_json: '{}', downgrade_rules_json: '{}',
      valid_from: validFrom, valid_to: validTo, status: status,
      created_at: now, created_by: principal.userId, updated_at: now, updated_by: principal.userId
    }, principal.userId).data;
    return { success: true, tierRuleId: created.tier_rule_id, tierCode: created.tier_code, status: created.status };
  });
}

