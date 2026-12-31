/**
 * Internal CRM service.
 * Source KiotViet records remain reference-only until a reviewer approves a link.
 */

function mnCrmCreateCustomer(input,actorId) {
  input=input||{};
  mnAssert_(String(input.customer_name||'').trim(),'Thiếu tên khách hàng.');
  mnAssert_(['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER'].includes(input.customer_type),
    'Loại khách nội bộ không hợp lệ.');
  const source=input.customer_source||'SALES';
  mnAssert_(['WEBSITE','SALES','ADMIN','IMPORT'].includes(source),'Nguồn tạo khách không hợp lệ.');
  if(input.address&&input.address.address_line&&input.address.province){
    mnAssert_(!!(input.address.recipient_phone||(input.contact&&input.contact.phone)),
      'Địa chỉ giao hàng cần có số điện thoại người nhận.');
  }
  return MN_DB.withLock(()=>{
    const customerId=mnId_(),now=mnNow_();
    const code=input.customer_code||('CUS-'+Utilities.formatDate(new Date(),MN.DEFAULT_TIMEZONE,'yyMMdd')+'-'+customerId.slice(0,8).toUpperCase());
    MN_DB.insertUnlocked_('Customers',{
      customer_id:customerId,customer_code:code,customer_name:String(input.customer_name).trim(),
      customer_type:input.customer_type,user_id:input.user_id||'',
      tax_code:input.tax_code||'',company_name:input.company_name||'',
      default_address_id:'',customer_source:source,tier_code:'',
      tier_approved_at:'',total_eligible_purchase:0,status:'ACTIVE',
      notes:input.notes||'',created_at:now,created_by:actorId||'',
      updated_at:now,updated_by:actorId||''
    },actorId||null);
    let contactId='',addressId='';
    if(input.contact&&input.contact.phone){
      contactId=mnId_();
      MN_DB.insertUnlocked_('CustomerContacts',{
        contact_id:contactId,customer_id:customerId,
        contact_name:input.contact.contact_name||input.customer_name,
        phone:String(input.contact.phone),email:input.contact.email||'',
        contact_role:input.contact.contact_role||'',
        is_primary:input.contact.is_primary!==false,verified_at:'',
        status:'ACTIVE',created_at:now,created_by:actorId||'',
        updated_at:now,updated_by:actorId||''
      },actorId||null);
    }
    if(input.address&&input.address.address_line&&input.address.province){
      addressId=mnId_();
      MN_DB.insertUnlocked_('CustomerAddresses',{
        address_id:addressId,customer_id:customerId,
        recipient_name:input.address.recipient_name||input.customer_name,
        recipient_phone:input.address.recipient_phone||(input.contact&&input.contact.phone)||'',
        province:String(input.address.province),district:input.address.district||'',
        ward:input.address.ward||'',address_line:String(input.address.address_line),
        latitude:input.address.latitude==null?'':Number(input.address.latitude),
        longitude:input.address.longitude==null?'':Number(input.address.longitude),
        access_instructions:input.address.access_instructions||'',
        truck_access:input.address.truck_access==null?'':Boolean(input.address.truck_access),
        parking_notes:input.address.parking_notes||'',
        delivery_time_note:input.address.delivery_time_note||'',
        fragile_handling_note:input.address.fragile_handling_note||'',
        is_default:true,status:'ACTIVE',created_at:now,created_by:actorId||'',
        updated_at:now,updated_by:actorId||''
      },actorId||null);
      MN_DB.updateUnlocked_('Customers',customerId,{default_address_id:addressId},actorId||null,'Set default customer address');
    }
    if(input.salesUserId){
      mnCrmAssignSalesOwnerUnlocked_(customerId,input.salesUserId,actorId,'Initial customer assignment');
    }
    return {success:true,customerId:customerId,customerCode:code,contactId:contactId,addressId:addressId};
  });
}

function mnCrmAssignSalesOwnerUnlocked_(customerId,salesUserId,actorId,reason) {
  mnAssert_(!!reason,'Bắt buộc ghi lý do phân công Sales.');
  const current=MN_DB.all('SalesAssignments').find(a=>
    String(a.customer_id)===String(customerId)&&a.is_current===true);
  if(current&&String(current.sales_user_id)===String(salesUserId))
    return {success:true,unchanged:true,assignmentId:current.assignment_id};
  if(current){
    MN_DB.updateUnlocked_('SalesAssignments',current.assignment_id,{
      is_current:false,ended_at:mnNow_(),ended_by:actorId||''
    },actorId||null,'End previous Sales assignment');
  }
  const id=mnId_();
  MN_DB.insertUnlocked_('SalesAssignments',{
    assignment_id:id,customer_id:customerId,sales_user_id:salesUserId,
    assigned_at:mnNow_(),assigned_by:actorId||'',ended_at:'',ended_by:'',
    reason:String(reason),is_current:true
  },actorId||null);
  return {success:true,assignmentId:id};
}

function mnCrmAssignSalesOwner(customerId,salesUserId,actorId,reason) {
  mnAssert_(!!reason,'Bắt buộc ghi lý do phân công Sales.');
  return MN_DB.withLock(()=>mnCrmAssignSalesOwnerUnlocked_(customerId,salesUserId,actorId,reason));
}

function mnCrmFindPossibleDuplicates(input) {
  input=input||{};
  const phone=mnKvNormalizePhone_(input.phone||'');
  const tax=mnKvNormalizeCode_(input.tax_code||'');
  const name=mnKvNormalizeText_(input.customer_name||'');
  const address=mnKvNormalizeText_(input.address_line||'');
  const customers=MN_DB.all('Customers');
  const contacts=MN_DB.all('CustomerContacts');
  const addresses=MN_DB.all('CustomerAddresses');
  const matches=[];
  customers.forEach(c=>{
    const cs=contacts.filter(x=>String(x.customer_id)===String(c.customer_id));
    const as=addresses.filter(x=>String(x.customer_id)===String(c.customer_id));
    const phoneMatch=phone&&cs.some(x=>mnKvNormalizePhone_(x.phone)===phone);
    const taxMatch=tax&&mnKvNormalizeCode_(c.tax_code||'')===tax;
    const nameMatch=name&&mnKvNormalizeText_(c.customer_name)===name;
    const addressMatch=address&&as.some(x=>mnKvNormalizeText_(x.address_line)===address);
    const reasons=[];
    if(taxMatch)reasons.push('MST khớp');
    if(phoneMatch)reasons.push('Điện thoại khớp');
    if(nameMatch)reasons.push('Tên khách khớp');
    if(addressMatch)reasons.push('Địa chỉ khớp');
    if(reasons.length)matches.push({
      customerId:c.customer_id,customerCode:c.customer_code,
      customerName:c.customer_name,reasons:reasons
    });
  });
  return matches;
}
