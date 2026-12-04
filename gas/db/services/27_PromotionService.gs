/**
 * MN_PPTANSAIGON – promotion notice and campaign governance.
 * Source wording is retained. No unknown promotion formula, stacking or point
 * conversion is inferred; unconfirmed rules are never auto-applied to orders.
 */

function mnPromotionRequire_(principal,permission) {
  mnAuthzRequirePermission_(principal,permission);
}

function mnPromotionCreateNotice_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được nhập thông báo khuyến mãi.');
  input=input||{};
  const checksum=mnCatalogText_(input.source_checksum,'checksum tệp nguồn');
  mnAssert_(/^[a-f0-9]{64}$/i.test(checksum),'Checksum nguồn phải là SHA-256 64 ký tự hex.');
  const noticeId=mnId_();
  const version=Number(input.notice_version||1);
  mnAssert_(Number.isInteger(version)&&version>0,'Phiên bản thông báo không hợp lệ.');
  if(input.source_file_id) mnAssert_(MN_DB.byId('Files',input.source_file_id),'Không tìm thấy tệp nguồn.');
  return MN_DB.insert('PromotionNotices',{
    notice_id:noticeId,notice_code:mnCatalogText_(input.notice_code,'mã thông báo'),
    notice_version:version,issuer_name:mnCatalogText_(input.issuer_name,'đơn vị ban hành'),
    brand_name:String(input.brand_name||''),notice_title:mnCatalogText_(input.notice_title,'tiêu đề thông báo'),
    notice_date:input.notice_date||'',received_at:mnNow_(),
    source_file_id:input.source_file_id||'',source_checksum:checksum.toLowerCase(),
    source_format:mnCatalogText_(input.source_format,'định dạng nguồn').toUpperCase(),
    transcription_text:String(input.transcription_text||''),
    review_status:'RECEIVED',reviewed_by:'',reviewed_at:'',review_notes:''
  },principal.userId);
}

function mnPromotionReviewNotice_(noticeId,decision,note,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được duyệt thông báo khuyến mãi.');
  decision=String(decision||'').toUpperCase();
  mnAssert_(['APPROVE','NEEDS_REVIEW','REJECT'].includes(decision),'Trạng thái rà soát không hợp lệ.');
  const notice=MN_DB.byId('PromotionNotices',noticeId);
  mnAssert_(notice,'Không tìm thấy thông báo khuyến mãi.');
  mnAssert_(['RECEIVED','TRANSCRIBED','NEEDS_REVIEW'].includes(String(notice.review_status)),
    'Thông báo không ở trạng thái có thể rà soát.');
  if(decision==='APPROVE') mnAssert_(String(notice.transcription_text||'').trim(),
    'Phải lưu nội dung trích xuất trước khi duyệt.');
  return MN_DB.update('PromotionNotices',noticeId,{
    review_status:decision==='APPROVE'?'APPROVED':(decision==='REJECT'?'REJECTED':'NEEDS_REVIEW'),
    reviewed_by:principal.userId,reviewed_at:mnNow_(),review_notes:String(note||'')
  },principal.userId,'Review promotion source notice');
}

function mnPromotionCreateCampaign_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được tạo chiến dịch.');
  input=input||{};
  const notice=MN_DB.byId('PromotionNotices',mnCatalogText_(input.notice_id,'thông báo nguồn'));
  mnAssert_(notice&&notice.review_status==='APPROVED',
    'Chỉ tạo chiến dịch từ thông báo nguồn đã được duyệt.');
  const type=String(input.campaign_type||'OTHER').toUpperCase();
  mnAssert_(['MEGA_LIVE','FLASH_SALE','HORECA','ORDER_BUNDLE','SEASONAL','LOYALTY_MULTIPLIER','OTHER'].includes(type),
    'Loại chiến dịch không hợp lệ.');
  const stacking=String(input.stacking_mode||'UNCONFIRMED').toUpperCase();
  mnAssert_(['EXCLUSIVE','ALLOW_LIST_ONLY','ALLOW_ALL','UNCONFIRMED'].includes(stacking),
    'Chính sách cộng dồn không hợp lệ.');
  const campaignVersion=Number(input.campaign_version||1);
  mnAssert_(Number.isInteger(campaignVersion)&&campaignVersion>0,'Phiên bản chiến dịch không hợp lệ.');
  const completeness=String(input.source_rule_completeness||'PARTIAL').toUpperCase();
  mnAssert_(['COMPLETE','PARTIAL','MISSING_REFERENCES'].includes(completeness),'Mức độ đầy đủ điều khoản không hợp lệ.');
  const id=mnId_();
  return MN_DB.insert('PromotionCampaigns',{
    campaign_id:id,notice_id:notice.notice_id,
    campaign_code:mnCatalogText_(input.campaign_code,'mã chiến dịch').toUpperCase(),
    campaign_version:campaignVersion,
    campaign_name:mnCatalogText_(input.campaign_name,'tên chiến dịch'),
    campaign_type:type,issuer_program_code:String(input.issuer_program_code||''),
    campaign_description:String(input.campaign_description||''),
    audience_summary:String(input.audience_summary||''),stacking_mode:stacking,
    campaign_priority:Number.isInteger(Number(input.campaign_priority))?Number(input.campaign_priority):0,
    campaign_status:'DRAFT',
    source_rule_completeness:completeness,
    admin_notes:String(input.admin_notes||''),approved_by:'',approved_at:'',
    created_at:mnNow_(),created_by:principal.userId,updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId);
}

function mnPromotionCreateWindow_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình thời hạn chiến dịch.');
  input=input||{};
  const campaign=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id,'chiến dịch'));
  mnAssert_(campaign&&['DRAFT','REVIEW'].includes(String(campaign.campaign_status)),
    'Chỉ cấu hình thời hạn cho chiến dịch DRAFT/REVIEW.');
  const start=mnCatalogDateMs_(input.starts_at,null),end=mnCatalogDateMs_(input.ends_at,null);
  mnAssert_(start<=end,'Thời điểm kết thúc phải sau thời điểm bắt đầu.');
  return MN_DB.insert('PromotionWindows',{
    promotion_window_id:mnId_(),campaign_id:campaign.campaign_id,
    window_type:mnCatalogText_(input.window_type,'loại thời hạn').toUpperCase(),
    starts_at:input.starts_at,ends_at:input.ends_at,
    timezone:String(input.timezone||'Asia/Ho_Chi_Minh'),
    deadline_note:String(input.deadline_note||''),
    source_reference:String(input.source_reference||''),
    is_hard_deadline:input.is_hard_deadline===true,window_status:'ACTIVE'
  },principal.userId);
}

function mnPromotionCreateRule_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình quy tắc chiến dịch.');
  input=input||{};
  const campaign=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id,'chiến dịch'));
  mnAssert_(campaign&&['DRAFT','REVIEW'].includes(String(campaign.campaign_status)),
    'Không thể thêm quy tắc cho chiến dịch đã duyệt/kích hoạt.');
  const conditions=mnCatalogJson_(input.conditions_json,'Điều kiện khuyến mãi');
  mnAssert_(conditions,'Điều kiện khuyến mãi là bắt buộc.');
  const calculation=mnCatalogJson_(input.calculation_json,'Công thức khuyến mãi');
  const type=String(input.rule_type||'CUSTOM').toUpperCase();
  mnAssert_(['MIN_ORDER','PRODUCT_QUANTITY','BUNDLE','TIERED_GIFT','VOUCHER',
    'PERCENT_DISCOUNT','FIXED_DISCOUNT','LIVE_PARTICIPATION','LOTTERY',
    'POINT_MULTIPLIER','PRICE_OVERRIDE','CUSTOM'].includes(type),'Loại quy tắc không hợp lệ.');
  return MN_DB.insert('PromotionRules',{
    promotion_rule_id:mnId_(),campaign_id:campaign.campaign_id,
    rule_code:mnCatalogText_(input.rule_code,'mã quy tắc'),
    rule_name:mnCatalogText_(input.rule_name,'tên quy tắc'),rule_type:type,
    rule_group:mnCatalogText_(input.rule_group,'nhóm quy tắc'),
    priority:Number.isInteger(Number(input.priority))?Number(input.priority):0,
    conditions_json:conditions,calculation_json:calculation,
    max_uses_per_customer:input.max_uses_per_customer==null||input.max_uses_per_customer===''?'':Number(input.max_uses_per_customer),
    max_uses_total:input.max_uses_total==null||input.max_uses_total===''?'':Number(input.max_uses_total),
    requires_manual_confirmation:input.requires_manual_confirmation!==false,
    rule_status:'UNCONFIRMED',source_clause:String(input.source_clause||''),
    created_at:mnNow_(),created_by:principal.userId
  },principal.userId);
}

function mnPromotionReviewRule_(ruleId,decision,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được xác nhận quy tắc khuyến mãi.');
  decision=String(decision||'').toUpperCase();
  mnAssert_(['CONFIRM','PAUSE','UNCONFIRM'].includes(decision),'Quyết định quy tắc không hợp lệ.');
  const rule=MN_DB.byId('PromotionRules',ruleId);
  mnAssert_(rule&&['DRAFT','UNCONFIRMED','ACTIVE','PAUSED'].includes(String(rule.rule_status)),
    'Quy tắc không ở trạng thái có thể rà soát.');
  const campaign=MN_DB.byId('PromotionCampaigns',rule.campaign_id);
  mnAssert_(campaign&&['DRAFT','REVIEW'].includes(String(campaign.campaign_status)),
    'Không sửa quy tắc sau khi chiến dịch đã duyệt.');
  if(decision==='CONFIRM') {
    mnAssert_(!!String(rule.source_clause||'').trim(),'Quy tắc phải dẫn chiếu điều khoản nguồn.');
    mnAssert_(!!rule.conditions_json&&!!rule.calculation_json,
      'Quy tắc cần đủ điều kiện và công thức cấu hình trước khi kích hoạt.');
    const benefits=MN_DB.all('PromotionBenefits').filter(row=>String(row.promotion_rule_id)===String(ruleId));
    mnAssert_(benefits.length>0&&benefits.every(row=>row.is_confirmed===true),
      'Mọi quyền lợi của quy tắc phải được xác nhận.');
    return MN_DB.update('PromotionRules',ruleId,{rule_status:'ACTIVE',requires_manual_confirmation:false},
      principal.userId,'Confirm source-backed promotion rule');
  }
  return MN_DB.update('PromotionRules',ruleId,{
    rule_status:decision==='PAUSE'?'PAUSED':'UNCONFIRMED',requires_manual_confirmation:true
  },principal.userId,'Change promotion rule review state');
}

function mnPromotionCreateBenefit_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình quyền lợi.');
  input=input||{};
  const rule=MN_DB.byId('PromotionRules',mnCatalogText_(input.promotion_rule_id,'quy tắc'));
  mnAssert_(rule&&['DRAFT','UNCONFIRMED'].includes(String(rule.rule_status)),
    'Chỉ bổ sung quyền lợi cho quy tắc chưa kích hoạt.');
  const type=String(input.benefit_type||'OTHER').toUpperCase();
  mnAssert_(['FREE_GOODS','FIXED_VOUCHER','PERCENT_VOUCHER','DIRECT_DISCOUNT',
    'PRICE_OVERRIDE','POINT_MULTIPLIER','LOTTERY_ENTRY','LIVE_GIFT','OTHER'].includes(type),
    'Loại quyền lợi không hợp lệ.');
  if(input.gift_product_id) mnAssert_(MN_DB.byId('Products',input.gift_product_id),'Không tìm thấy sản phẩm quà tặng.');
  const value=input.benefit_value==null||input.benefit_value===''?'':Number(input.benefit_value);
  if(value!=='') mnAssert_(Number.isFinite(value)&&value>=0,'Giá trị quyền lợi không hợp lệ.');
  const amount=input.benefit_amount==null||input.benefit_amount===''?'':mnFinanceMoney_(input.benefit_amount,'Giá trị tiền quyền lợi',true);
  return MN_DB.insert('PromotionBenefits',{
    promotion_benefit_id:mnId_(),promotion_rule_id:rule.promotion_rule_id,
    benefit_type:type,benefit_value:value,benefit_amount:amount,
    gift_product_id:input.gift_product_id||'',gift_source_sku:String(input.gift_source_sku||''),
    gift_quantity:input.gift_quantity==null||input.gift_quantity===''?'':Number(input.gift_quantity),
    gift_unit:String(input.gift_unit||''),voucher_code_prefix:String(input.voucher_code_prefix||''),
    benefit_cap:input.benefit_cap==null||input.benefit_cap===''?'':mnFinanceMoney_(input.benefit_cap,'Giới hạn quyền lợi',true),
    benefit_conditions_json:mnCatalogJson_(input.benefit_conditions_json,'Điều kiện quyền lợi'),
    fulfillment_method:mnCatalogText_(input.fulfillment_method,'cách thực hiện quyền lợi'),
    source_wording:String(input.source_wording||''),is_confirmed:input.is_confirmed===true
  },principal.userId);
}

/** Activation is blocked until every source rule and benefit is explicitly confirmed. */
function mnPromotionApproveCampaign_(campaignId,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được duyệt chiến dịch.');
  const campaign=MN_DB.byId('PromotionCampaigns',campaignId);
  mnAssert_(campaign&&['DRAFT','REVIEW'].includes(String(campaign.campaign_status)),
    'Chiến dịch không ở trạng thái có thể duyệt.');
  const notice=MN_DB.byId('PromotionNotices',campaign.notice_id);
  mnAssert_(notice&&notice.review_status==='APPROVED','Thông báo nguồn chưa được duyệt.');
  mnAssert_(campaign.source_rule_completeness==='COMPLETE'&&campaign.stacking_mode!=='UNCONFIRMED',
    'Thiếu điều khoản hoặc chính sách cộng dồn đã xác nhận.');
  const rules=MN_DB.all('PromotionRules').filter(row=>String(row.campaign_id)===String(campaignId));
  mnAssert_(rules.length>0,'Chiến dịch chưa có quy tắc.');
  rules.forEach(rule=>{
    mnAssert_(rule.rule_status==='ACTIVE'&&rule.requires_manual_confirmation===false,
      'Tất cả quy tắc phải được xác nhận và chuyển ACTIVE trước khi duyệt chiến dịch.');
    const benefits=MN_DB.all('PromotionBenefits').filter(row=>String(row.promotion_rule_id)===String(rule.promotion_rule_id));
    mnAssert_(benefits.length>0&&benefits.every(row=>row.is_confirmed===true),
      'Thiếu quyền lợi đã xác nhận cho quy tắc '+rule.rule_code+'.');
  });
  const windows=MN_DB.all('PromotionWindows').filter(row=>String(row.campaign_id)===String(campaignId)&&row.window_status==='ACTIVE');
  mnAssert_(windows.length>0,'Chiến dịch phải có ít nhất một khung thời gian hoạt động.');
  return MN_DB.update('PromotionCampaigns',campaignId,{
    campaign_status:'APPROVED',approved_by:principal.userId,approved_at:mnNow_(),
    updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId,'Approve promotion campaign');
}

/** Human-reviewed eligibility record; no unknown promotion formula is executed. */
function mnPromotionRecordEvaluation_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được ghi nhận kết quả đối soát khuyến mãi.');
  input=input||{};
  const campaign=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id,'chiến dịch'));
  mnAssert_(campaign&&['ACTIVE','ENDED'].includes(String(campaign.campaign_status)),
    'Chỉ đối soát chiến dịch đang hoặc đã kết thúc.');
  const customer=MN_DB.byId('Customers',mnCatalogText_(input.customer_id,'khách hàng'));
  mnAssert_(customer,'Không tìm thấy khách hàng.');
  const orderId=String(input.sales_order_id||''),kvOrderId=String(input.kv_order_id||'');
  mnAssert_(!!orderId||!!kvOrderId,'Đối soát phải gắn đơn nội bộ hoặc đơn KiotViet.');
  if(orderId) {
    const order=MN_DB.byId('SalesOrders',orderId);
    mnAssert_(order&&String(order.customer_id)===String(customer.customer_id),
      'Đơn nội bộ không thuộc khách hàng đang đối soát.');
  }
  if(kvOrderId) {
    const kvOrder=MN_DB.byId('KVSourceOrders',kvOrderId);
    mnAssert_(kvOrder&&kvOrder.source_scope_code==='MN_PPTANSAIGON',
      'Đơn KiotViet không tồn tại hoặc ngoài scope NPP.');
    const kvCustomer=MN_DB.all('KVSourceCustomers').find(row=>
      row.source_scope_code==='MN_PPTANSAIGON' &&
      String(row.source_customer_code)===String(kvOrder.source_customer_id));
    const approvedLink=kvCustomer&&MN_DB.all('KVCustomerLinks').find(row=>
      String(row.kv_customer_id)===String(kvCustomer.kv_customer_id) &&
      String(row.customer_id)===String(customer.customer_id) &&
      row.link_status==='APPROVED');
    if(!approvedLink) mnAssert_(['NEEDS_REVIEW','PENDING_SOURCE_CONFIRMATION'].includes(
      String(input.eligibility_status||'NEEDS_REVIEW').toUpperCase()),
      'Chưa có liên kết CRM được duyệt cho khách nguồn KiotViet; không thể kết luận đủ điều kiện.');
  }
  const status=String(input.eligibility_status||'NEEDS_REVIEW').toUpperCase();
  mnAssert_(['ELIGIBLE','INELIGIBLE','PARTIAL','NEEDS_REVIEW','PENDING_SOURCE_CONFIRMATION'].includes(status),
    'Trạng thái đối soát không hợp lệ.');
  const amount=input.eligible_order_amount==null||input.eligible_order_amount===''?'':mnFinanceMoney_(input.eligible_order_amount,'Giá trị đủ điều kiện',true);
  const evidence=mnCatalogJson_(input.evidence_json,'Bằng chứng');
  if(status==='ELIGIBLE') mnAssert_(!!evidence,'Kết luận ELIGIBLE phải có bằng chứng đối soát.');
  return MN_DB.insert('PromotionOrderEvaluations',{
    promotion_evaluation_id:mnId_(),campaign_id:campaign.campaign_id,
    sales_order_id:orderId,kv_order_id:kvOrderId,customer_id:customer.customer_id,
    evaluated_at:mnNow_(),evaluation_version:1,eligibility_status:status,
    matched_rule_codes_json:mnCatalogJson_(input.matched_rule_codes_json,'Mã quy tắc khớp'),
    benefits_snapshot_json:mnCatalogJson_(input.benefits_snapshot_json,'Snapshot quyền lợi'),
    stacking_result_json:mnCatalogJson_(input.stacking_result_json,'Kết quả cộng dồn'),
    eligible_order_amount:amount,
    qualified_quantity_json:mnCatalogJson_(input.qualified_quantity_json,'Số lượng đủ điều kiện'),
    evidence_json:evidence,
    reviewed_by:principal.userId,reviewed_at:mnNow_(),review_notes:String(input.review_notes||'')
  },principal.userId);
}

function mnPromotionSetCampaignStatus_(campaignId,nextStatus,reason,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được đổi trạng thái chiến dịch.');
  nextStatus=String(nextStatus||'').toUpperCase();
  mnAssert_(['SCHEDULED','ACTIVE','SUSPENDED','ENDED','CANCELLED'].includes(nextStatus),
    'Trạng thái chiến dịch không hợp lệ.');
  const campaign=MN_DB.byId('PromotionCampaigns',campaignId);
  mnAssert_(campaign,'Không tìm thấy chiến dịch.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do thay đổi chiến dịch.');
  const current=String(campaign.campaign_status);
  if(current===nextStatus) return {success:true,unchanged:true,campaignId,status:current};
  const allowed={
    APPROVED:['SCHEDULED','ACTIVE','CANCELLED'],
    SCHEDULED:['ACTIVE','SUSPENDED','CANCELLED','ENDED'],
    ACTIVE:['SUSPENDED','ENDED'],
    SUSPENDED:['ACTIVE','ENDED','CANCELLED']
  };
  mnAssert_((allowed[current]||[]).includes(nextStatus),
    'Không cho phép chuyển trạng thái chiến dịch '+current+' → '+nextStatus+'.');
  if(nextStatus==='ACTIVE') {
    mnAssert_(campaign.campaign_status==='APPROVED'||campaign.campaign_status==='SCHEDULED'||
      campaign.campaign_status==='SUSPENDED','Chiến dịch chưa được duyệt.');
    const now=Date.now();
    const windows=MN_DB.all('PromotionWindows').filter(row=>
      String(row.campaign_id)===String(campaignId)&&row.window_status==='ACTIVE'&&
      Date.parse(row.starts_at)<=now&&now<=Date.parse(row.ends_at));
    mnAssert_(windows.length>0,'Không có khung thời gian khuyến mãi đang hiệu lực.');
  }
  return MN_DB.update('PromotionCampaigns',campaignId,{
    campaign_status:nextStatus,updated_at:mnNow_(),updated_by:principal.userId
  },principal.userId,String(reason).trim());
}

function mnPromotionListCampaigns_(filters,principal) {
  mnPromotionRequire_(principal,'PROMOTION.READ');
  filters=filters||{};
  const status=String(filters.status||'');
  const rows=MN_DB.all('PromotionCampaigns').filter(row=>!status||String(row.campaign_status)===status);
  rows.sort((a,b)=>Number(b.campaign_priority||0)-Number(a.campaign_priority||0)||
    String(a.campaign_name).localeCompare(String(b.campaign_name),'vi'));
  const offset=Math.max(0,Number(filters.offset)||0),limit=Math.min(100,Math.max(1,Number(filters.limit)||50));
  return {success:true,total:rows.length,offset,limit,items:rows.slice(offset,offset+limit)};
}


/**
 * Customer-safe campaign feed. Exposes only ACTIVE campaigns with an ACTIVE
 * time window containing the current server time; never returns admin/source fields.
 */
function mnPromotionListCustomerCampaigns_(filters,principal) {
  mnAuthzRequireRole_(principal,'CUSTOMER');
  filters=filters||{};
  const now=Date.now();
  const windows=MN_DB.all('PromotionWindows').filter(row=>
    String(row.window_status)==='ACTIVE' &&
    Number.isFinite(Date.parse(row.starts_at)) &&
    Number.isFinite(Date.parse(row.ends_at)) &&
    Date.parse(row.starts_at)<=now && now<=Date.parse(row.ends_at)
  );
  const activeIds=new Set(windows.map(row=>String(row.campaign_id)));
  const rows=MN_DB.all('PromotionCampaigns').filter(row=>
    String(row.campaign_status)==='ACTIVE' && activeIds.has(String(row.campaign_id))
  ).sort((a,b)=>Number(b.campaign_priority||0)-Number(a.campaign_priority||0)||
    String(a.campaign_name).localeCompare(String(b.campaign_name),'vi'));
  const offset=Math.max(0,Number(filters.offset)||0);
  const limit=Math.min(50,Math.max(1,Number(filters.limit)||20));
  const items=rows.slice(offset,offset+limit).map(row=>{
    const current=windows.filter(w=>String(w.campaign_id)===String(row.campaign_id));
    current.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
    return {
      campaignId:row.campaign_id,campaignCode:row.campaign_code,
      campaignName:row.campaign_name,campaignType:row.campaign_type,
      description:row.campaign_description,
      startsAt:current[0]&&current[0].starts_at||'',
      endsAt:current[current.length-1]&&current[current.length-1].ends_at||''
    };
  });
  return {success:true,total:rows.length,offset,limit,items};
}

function mnPromotionGetAdminWorkspace_(principal) {
  mnPromotionRequire_(principal,'PROMOTION.READ');
  const isAdmin=mnAuthzHasRole_(principal,'ADMIN');
  const isSales=mnAuthzHasRole_(principal,'SALES');
  mnAssert_(isAdmin||isSales,'Chỉ Admin/Kinh doanh được xem dữ liệu khuyến mãi.');
  const notices=isAdmin?MN_DB.all('PromotionNotices').slice().sort((a,b)=>
    Date.parse(b.received_at||0)-Date.parse(a.received_at||0)
  ).slice(0,60).map(n=>({
    noticeId:n.notice_id,noticeCode:n.notice_code,noticeVersion:Number(n.notice_version||1),
    issuerName:n.issuer_name,brandName:n.brand_name||'',noticeTitle:n.notice_title,
    noticeDate:n.notice_date||'',sourceFileId:n.source_file_id||'',
    sourceFormat:n.source_format,sourceChecksum:n.source_checksum||'',
    transcriptionText:n.transcription_text||'',reviewStatus:n.review_status,
    reviewNotes:n.review_notes||'',reviewedAt:n.reviewed_at||'',receivedAt:n.received_at||''
  })):[];
  const campaigns=MN_DB.all('PromotionCampaigns').filter(c=>
    isAdmin||['APPROVED','SCHEDULED','ACTIVE'].includes(String(c.campaign_status))
  ).slice().sort((a,b)=>
    Date.parse(b.updated_at||b.created_at||0)-Date.parse(a.updated_at||a.created_at||0)
  ).slice(0,80).map(c=>({
    campaignId:c.campaign_id,noticeId:c.notice_id,campaignCode:c.campaign_code,
    campaignVersion:Number(c.campaign_version||1),campaignName:c.campaign_name,
    campaignType:c.campaign_type,issuerProgramCode:c.issuer_program_code||'',
    campaignDescription:c.campaign_description||'',
    audienceSummary:c.audience_summary||'',stackingMode:c.stacking_mode,
    campaignPriority:Number(c.campaign_priority||0),campaignStatus:c.campaign_status,
    sourceRuleCompleteness:c.source_rule_completeness,adminNotes:c.admin_notes||'',
    approvedAt:c.approved_at||'',createdAt:c.created_at||'',updatedAt:c.updated_at||''
  }));
  const campIds=new Set(campaigns.map(c=>String(c.campaignId)));
  const windows=MN_DB.all('PromotionWindows').filter(w=>campIds.has(String(w.campaign_id))).map(w=>({
    windowId:w.promotion_window_id,campaignId:w.campaign_id,windowType:w.window_type,
    startsAt:w.starts_at,endsAt:w.ends_at,timezone:w.timezone,
    deadlineNote:w.deadline_note||'',sourceReference:w.source_reference||'',
    isHardDeadline:!!w.is_hard_deadline,windowStatus:w.window_status
  }));
  const rules=isAdmin?MN_DB.all('PromotionRules').filter(r=>campIds.has(String(r.campaign_id))).map(r=>({
    ruleId:r.promotion_rule_id,campaignId:r.campaign_id,ruleCode:r.rule_code,
    ruleName:r.rule_name,ruleType:r.rule_type,ruleGroup:r.rule_group,
    priority:Number(r.priority||0),ruleStatus:r.rule_status,
    conditionsJson:r.conditions_json||'',calculationJson:r.calculation_json||'',
    maxUsesPerCustomer:r.max_uses_per_customer===''||r.max_uses_per_customer==null?'':Number(r.max_uses_per_customer),
    maxUsesTotal:r.max_uses_total===''||r.max_uses_total==null?'':Number(r.max_uses_total),
    requiresManualConfirmation:r.requires_manual_confirmation!==false,
    sourceClause:r.source_clause||''
  })):[];
  const ruleIds=new Set(rules.map(r=>String(r.ruleId)));
  const benefits=isAdmin?MN_DB.all('PromotionBenefits').filter(b=>ruleIds.has(String(b.promotion_rule_id))).map(b=>({
    benefitId:b.promotion_benefit_id,ruleId:b.promotion_rule_id,benefitType:b.benefit_type,
    benefitValue:b.benefit_value,benefitAmount:b.benefit_amount,
    giftProductId:b.gift_product_id||'',giftSourceSku:b.gift_source_sku||'',
    giftQuantity:b.gift_quantity,giftUnit:b.gift_unit||'',
    voucherCodePrefix:b.voucher_code_prefix||'',
    benefitCap:b.benefit_cap===''||b.benefit_cap==null?'':Number(b.benefit_cap),
    fulfillmentMethod:b.fulfillment_method||'',sourceWording:b.source_wording||'',
    isConfirmed:b.is_confirmed===true
  })):[];
  const campById={};
  campaigns.forEach(c=>{campById[String(c.campaignId)]=c;});
  const custById={};
  const orderById={};
  if(isAdmin){
    MN_DB.all('Customers').forEach(c=>{custById[String(c.customer_id)]=c;});
    MN_DB.all('SalesOrders').forEach(o=>{orderById[String(o.sales_order_id)]=o;});
  }
  const evaluations=isAdmin?MN_DB.all('PromotionOrderEvaluations').slice().sort((a,b)=>
    Date.parse(b.evaluated_at||0)-Date.parse(a.evaluated_at||0)
  ).slice(0,50).map(ev=>{
    const camp=campById[String(ev.campaign_id)]||{};
    const cust=custById[String(ev.customer_id)]||{};
    const ord=ev.sales_order_id?(orderById[String(ev.sales_order_id)]||{}):{};
    return {
      evaluationId:ev.promotion_evaluation_id,campaignId:ev.campaign_id,
      campaignCode:camp.campaignCode||'',campaignName:camp.campaignName||'',
      salesOrderId:ev.sales_order_id||'',orderCode:ord.order_code||'',kvOrderId:ev.kv_order_id||'',
      customerId:ev.customer_id,customerName:cust.customer_name||'',
      eligibilityStatus:ev.eligibility_status,eligibleOrderAmount:ev.eligible_order_amount===''?'':Number(ev.eligible_order_amount),
      matchedRuleCodesJson:ev.matched_rule_codes_json||'',
      benefitsSnapshotJson:ev.benefits_snapshot_json||'',
      stackingResultJson:ev.stacking_result_json||'',
      qualifiedQuantityJson:ev.qualified_quantity_json||'',
      evidenceJson:ev.evidence_json||'',
      evaluatedAt:ev.evaluated_at||'',reviewedAt:ev.reviewed_at||'',reviewNotes:ev.review_notes||''
    };
  }):[];
  const ruleProducts=isAdmin?MN_DB.all('PromotionRuleProducts').filter(rp=>ruleIds.has(String(rp.promotion_rule_id))).map(rp=>({
    ruleProductId:rp.promotion_rule_product_id,ruleId:rp.promotion_rule_id,
    productId:rp.product_id||'',sourceSku:rp.source_sku||'',
    sourceProductLabel:rp.source_product_label||'',productGroupCode:rp.product_group_code||'',
    matchMode:rp.match_mode||'',quantityUnit:rp.quantity_unit||'',
    minQuantity:rp.min_quantity===''||rp.min_quantity==null?'':Number(rp.min_quantity),
    maxQuantity:rp.max_quantity===''||rp.max_quantity==null?'':Number(rp.max_quantity),
    isGiftEligible:rp.is_gift_eligible===true,notes:rp.notes||''
  })):[];
  const stackingRules=isAdmin?MN_DB.all('PromotionStackingRules').filter(sr=>campIds.has(String(sr.campaign_id))).map(sr=>({
    stackingRuleId:sr.stacking_rule_id,campaignId:sr.campaign_id,
    campaignCode:(campById[String(sr.campaign_id)]&&campById[String(sr.campaign_id)].campaignCode)||'',
    otherCampaignCode:sr.other_campaign_code||'',compatibility:sr.compatibility||'',
    limitJson:sr.limit_json||'',precedence:Number(sr.precedence||0),
    sourceClause:sr.source_clause||'',reviewStatus:sr.review_status||''
  })):[];
  const audienceRules=isAdmin?MN_DB.all('PromotionAudienceRules').filter(ar=>campIds.has(String(ar.campaign_id))).map(ar=>({
    audienceRuleId:ar.audience_rule_id,campaignId:ar.campaign_id,
    campaignCode:(campById[String(ar.campaign_id)]&&campById[String(ar.campaign_id)].campaignCode)||'',
    audienceType:ar.audience_type||'',customerType:ar.customer_type||'',tierCode:ar.tier_code||'',
    issuerMemberProgram:ar.issuer_member_program||'',conditionsJson:ar.conditions_json||'',
    sourceWording:ar.source_wording||'',isConfirmed:ar.is_confirmed===true
  })):[];
  const dispatches=isAdmin?MN_DB.all('PromotionDispatches').slice().sort((a,b)=>
    Date.parse(b.scheduled_at||b.started_at||0)-Date.parse(a.scheduled_at||a.started_at||0)
  ).slice(0,50).map(dp=>({
    dispatchId:dp.promotion_dispatch_id,campaignId:dp.campaign_id,
    campaignCode:(campById[String(dp.campaign_id)]&&campById[String(dp.campaign_id)].campaignCode)||'',
    dispatchName:dp.dispatch_name||'',channel:dp.channel||'',dispatchStatus:dp.dispatch_status||'',
    targetCount:Number(dp.target_count||0),sentCount:Number(dp.sent_count||0),failedCount:Number(dp.failed_count||0),
    scheduledAt:dp.scheduled_at||'',startedAt:dp.started_at||'',completedAt:dp.completed_at||''
  })):[];
  const claims=isAdmin?MN_DB.all('PromotionClaims').slice().sort((a,b)=>
    Date.parse(b.issued_at||b.fulfilled_at||0)-Date.parse(a.issued_at||a.fulfilled_at||0)
  ).slice(0,60).map(cl=>({
    claimId:cl.promotion_claim_id,campaignId:cl.campaign_id,
    campaignCode:(campById[String(cl.campaign_id)]&&campById[String(cl.campaign_id)].campaignCode)||'',
    benefitId:cl.promotion_benefit_id,customerId:cl.customer_id,
    customerName:(custById[String(cl.customer_id)]&&custById[String(cl.customer_id)].customer_name)||'',
    salesOrderId:cl.sales_order_id||'',
    orderCode:(cl.sales_order_id&&orderById[String(cl.sales_order_id)]&&orderById[String(cl.sales_order_id)].order_code)||'',
    claimCode:cl.claim_code||'',claimType:cl.claim_type||'',
    claimQuantity:Number(cl.claim_quantity||0),
    claimValue:cl.claim_value===''||cl.claim_value==null?'':Number(cl.claim_value),
    claimStatus:cl.claim_status||'',issuedAt:cl.issued_at||'',fulfilledAt:cl.fulfilled_at||'',notes:cl.notes||''
  })):[];
  const loyaltyPrograms=isAdmin?MN_DB.all('LoyaltyPrograms').map(lp=>({
    loyaltyProgramId:lp.loyalty_program_id,programCode:lp.program_code||'',
    programName:lp.program_name||'',programIssuer:lp.program_issuer||'',
    currencyBasis:lp.currency_basis||'VND',
    baseAmountPerPoint:lp.base_amount_per_point===''||lp.base_amount_per_point==null?'':Number(lp.base_amount_per_point),
    basePointsPerUnit:lp.base_points_per_unit===''||lp.base_points_per_unit==null?'':Number(lp.base_points_per_unit),
    qualifyingEvent:lp.qualifying_event||'',
    requiresSuccessfulDelivery:lp.requires_successful_delivery===true,
    requiresFullPayment:lp.requires_full_payment===true,
    validFrom:lp.valid_from||'',validTo:lp.valid_to||'',
    programStatus:lp.program_status||'',notes:lp.notes||''
  })):[];
  return {success:true,notices,campaigns,windows,rules,benefits,evaluations,ruleProducts,stackingRules,audienceRules,dispatches,claims,loyaltyPrograms};
}

function mnPromotionAddRuleProduct_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được gán sản phẩm áp dụng khuyến mãi.');
  input=input||{};
  const rule=MN_DB.byId('PromotionRules',mnCatalogText_(input.promotion_rule_id||input.ruleId,'quy tắc khuyến mãi'));
  mnAssert_(rule,'Không tìm thấy quy tắc khuyến mãi.');
  const matchMode=String(input.match_mode||'EXACT_SKU').trim().toUpperCase();
  mnAssert_(['EXACT_SKU','INTERNAL_PRODUCT','PRODUCT_GROUP','SOURCE_LABEL'].includes(matchMode),
    'match_mode không hợp lệ.');
  const productId=String(input.product_id||'').trim();
  let sourceSku=String(input.source_sku||'').trim().toUpperCase();
  if(productId) {
    const prod=MN_DB.byId('Products',productId);
    mnAssert_(prod,'Không tìm thấy sản phẩm.');
    if(!sourceSku) sourceSku=String(prod.sku||'');
  }
  const minQty=(input.min_quantity===''||input.min_quantity==null)?'':Number(input.min_quantity);
  const maxQty=(input.max_quantity===''||input.max_quantity==null)?'':Number(input.max_quantity);
  return MN_DB.insert('PromotionRuleProducts',{
    promotion_rule_product_id:mnId_(),
    promotion_rule_id:rule.promotion_rule_id,
    product_id:productId,
    source_sku:sourceSku,
    source_product_label:String(input.source_product_label||'').trim(),
    product_group_code:String(input.product_group_code||'').trim().toUpperCase(),
    match_mode:matchMode,
    quantity_unit:String(input.quantity_unit||'').trim().toUpperCase(),
    min_quantity:minQty,
    max_quantity:maxQty,
    is_gift_eligible:input.is_gift_eligible===true||input.is_gift_eligible==='true'||input.is_gift_eligible==='1',
    notes:String(input.notes||'').trim()
  },principal.userId);
}

function mnPromotionAddStackingRule_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình quy tắc cộng dồn khuyến mãi.');
  input=input||{};
  const camp=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id||input.campaignId,'chiến dịch'));
  mnAssert_(camp,'Không tìm thấy chiến dịch.');
  const compat=String(input.compatibility||'DENY').trim().toUpperCase();
  mnAssert_(['ALLOW','DENY','ALLOW_WITH_LIMIT','UNCONFIRMED'].includes(compat),'compatibility không hợp lệ.');
  return MN_DB.insert('PromotionStackingRules',{
    stacking_rule_id:mnId_(),
    campaign_id:camp.campaign_id,
    other_campaign_code:mnCatalogText_(input.other_campaign_code,'mã chiến dịch đối chiếu').toUpperCase(),
    compatibility:compat,
    limit_json:String(input.limit_json||'{}'),
    precedence:Math.floor(Number(input.precedence||1)),
    source_clause:String(input.source_clause||'').trim(),
    review_status:String(input.review_status||'APPROVED').trim().toUpperCase()
  },principal.userId);
}

function mnPromotionAddAudienceRule_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được cấu hình đối tượng hưởng khuyến mãi.');
  input=input||{};
  const camp=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id||input.campaignId,'chiến dịch'));
  mnAssert_(camp,'Không tìm thấy chiến dịch.');
  const audType=String(input.audience_type||'ALL_CUSTOMERS').trim().toUpperCase();
  mnAssert_(['ALL_CUSTOMERS','CUSTOMER_TYPE','CUSTOMER_TIER','LOYALTY_MEMBER','HORECA','CUSTOMER_LIST','CUSTOM_RULE'].includes(audType),
    'audience_type không hợp lệ.');
  return MN_DB.insert('PromotionAudienceRules',{
    audience_rule_id:mnId_(),
    campaign_id:camp.campaign_id,
    audience_type:audType,
    customer_type:String(input.customer_type||'').trim().toUpperCase(),
    tier_code:String(input.tier_code||'').trim().toUpperCase(),
    issuer_member_program:String(input.issuer_member_program||'').trim(),
    include_customer_ids_json:String(input.include_customer_ids_json||'[]'),
    exclude_customer_ids_json:String(input.exclude_customer_ids_json||'[]'),
    conditions_json:String(input.conditions_json||'{}'),
    source_wording:String(input.source_wording||'').trim(),
    is_confirmed:input.is_confirmed!==false&&input.is_confirmed!=='false'
  },principal.userId);
}

function mnPromotionCreateDispatch_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.DISPATCH');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được tạo đợt gửi thông báo khuyến mãi.');
  input=input||{};
  const camp=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id||input.campaignId,'chiến dịch'));
  mnAssert_(camp,'Không tìm thấy chiến dịch.');
  const channel=String(input.channel||'IN_APP').trim().toUpperCase();
  mnAssert_(['WEBSITE','IN_APP','ZALO','SMS','EMAIL','PHONE','SALES_TASK','MANUAL_EXPORT'].includes(channel),
    'Kênh gửi không hợp lệ.');
  const customers=MN_DB.all('Customers').filter(c=>String(c.status)==='ACTIVE');
  const filterType=String(input.customer_type||'').trim().toUpperCase();
  const targets=filterType?customers.filter(c=>String(c.customer_type).toUpperCase()===filterType):customers;
  const limitedTargets=targets.slice(0,200);
  const dispatchId=mnId_(),now=mnNow_();
  const msg=String(input.message||camp.description||camp.campaign_name).trim();

  return MN_DB.withLock(()=>{
    let sent=0;
    const deliveryRows=[],notifRows=[];
    const contacts=MN_DB.all('CustomerContacts');
    limitedTargets.forEach(c=>{
      const primary=contacts.find(ct=>String(ct.customer_id)===String(c.customer_id)&&ct.is_primary)||null;
      deliveryRows.push({
        promotion_delivery_id:mnId_(),promotion_dispatch_id:dispatchId,
        campaign_id:camp.campaign_id,customer_id:c.customer_id,
        contact_id:primary?primary.contact_id:'',channel:channel,
        destination_snapshot:primary?String(primary.phone||primary.email||c.customer_name):c.customer_name,
        message_template_code:camp.campaign_code,message_snapshot:msg,
        delivery_status:channel==='IN_APP'?'SENT':'QUEUED',
        provider_message_id:'',attempt_number:1,sent_at:now,
        delivered_at:'',read_at:'',failure_reason:'',operator_user_id:principal.userId
      });
      if(channel==='IN_APP'&&c.user_id) {
        notifRows.push({
          notification_id:mnId_(),user_id:c.user_id,
          notification_type:'PROMOTION_CAMPAIGN',
          title:'Ưu đãi mới: '+camp.campaign_name,
          message:msg,entity_type:'PromotionCampaign',entity_id:camp.campaign_id,
          created_at:now,read_at:'',notification_status:'UNREAD'
        });
      }
      sent++;
    });
    const dispatch=MN_DB.insertUnlocked_('PromotionDispatches',{
      promotion_dispatch_id:dispatchId,campaign_id:camp.campaign_id,
      dispatch_name:mnCatalogText_(input.dispatch_name||('Đợt gửi '+camp.campaign_code),'tên đợt gửi'),
      channel:channel,
      audience_snapshot_json:JSON.stringify(limitedTargets.map(c=>c.customer_id)),
      scheduled_at:now,started_at:now,completed_at:now,
      dispatch_status:'COMPLETED',target_count:limitedTargets.length,
      sent_count:sent,failed_count:0,created_by:principal.userId
    },principal.userId).data;
    if(deliveryRows.length) MN_DB.batchInsertUnlocked_('PromotionDeliveryLogs',deliveryRows,principal.userId);
    if(notifRows.length) MN_DB.batchInsertUnlocked_('Notifications',notifRows,principal.userId);
    return {success:true,dispatchId:dispatch.promotion_dispatch_id,targetCount:limitedTargets.length,sentCount:sent};
  });
}

function mnPromotionSaveClaim_(input,principal) {
  mnPromotionRequire_(principal,'PROMOTION.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được ghi nhận hoặc cập nhật quyền lợi khuyến mãi.');
  input=input||{};
  const now=mnNow_();
  return MN_DB.withLock(()=>{
    const claimId=String(input.promotion_claim_id||input.claimId||'').trim();
    if(claimId) {
      const existing=MN_DB.byId('PromotionClaims',claimId);
      mnAssert_(existing,'Không tìm thấy PromotionClaim.');
      const nextStatus=String(input.claim_status||input.status||'FULFILLED').trim().toUpperCase();
      mnAssert_(['PENDING','RESERVED','APPROVED','FULFILLED','REJECTED','EXPIRED','REVERSED'].includes(nextStatus),
        'Trạng thái claim không hợp lệ.');
      const updated=MN_DB.updateUnlocked_('PromotionClaims',claimId,{
        claim_status:nextStatus,
        fulfilled_at:nextStatus==='FULFILLED'?(existing.fulfilled_at||now):existing.fulfilled_at,
        fulfilled_by:nextStatus==='FULFILLED'?principal.userId:existing.fulfilled_by,
        notes:[existing.notes,String(input.notes||'').trim()].filter(Boolean).join(' · ')
      },principal.userId,'Update promotion claim status').data;
      return {success:true,claimId:updated.promotion_claim_id,claimStatus:updated.claim_status};
    }
    const camp=MN_DB.byId('PromotionCampaigns',mnCatalogText_(input.campaign_id||input.campaignId,'chiến dịch'));
    const benefit=MN_DB.byId('PromotionBenefits',mnCatalogText_(input.promotion_benefit_id||input.benefitId,'quyền lợi'));
    const customer=MN_DB.byId('Customers',mnCatalogText_(input.customer_id||input.customerId,'khách hàng'));
    mnAssert_(camp&&benefit&&customer,'Thiếu chiến dịch, quyền lợi hoặc khách hàng hợp lệ.');
    const qty=Number(input.claim_quantity||1);
    mnAssert_(Number.isFinite(qty)&&qty>0,'Số lượng claim phải > 0.');
    const claimVal=input.claim_value===''||input.claim_value==null?'':Number(input.claim_value);
    const created=MN_DB.insertUnlocked_('PromotionClaims',{
      promotion_claim_id:mnId_(),campaign_id:camp.campaign_id,
      promotion_benefit_id:benefit.promotion_benefit_id,
      promotion_evaluation_id:String(input.promotion_evaluation_id||'').trim(),
      customer_id:customer.customer_id,
      sales_order_id:String(input.sales_order_id||'').trim(),
      claim_code:String(input.claim_code||('CLM-'+mnId_().slice(0,8).toUpperCase())).trim().toUpperCase(),
      claim_type:String(input.claim_type||benefit.benefit_type||'DISCOUNT').trim().toUpperCase(),
      claim_quantity:qty,claim_value:claimVal,
      claim_status:String(input.claim_status||'APPROVED').trim().toUpperCase(),
      issued_at:now,fulfilled_at:'',fulfilled_by:'',
      evidence_json:JSON.stringify({recordedBy:principal.userId}),
      notes:String(input.notes||'').trim()
    },principal.userId).data;
    return {success:true,claimId:created.promotion_claim_id,claimCode:created.claim_code,claimStatus:created.claim_status};
  });
}

