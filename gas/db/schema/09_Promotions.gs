/**
 * MN_PPTANSAIGON – Company promotion notices, campaign engine and customer outreach.
 * Source: supplied PLVT/Lotus Glass promotion notice summaries, 2026.
 * Missing official rules remain configurable/UNCONFIRMED; never infer point formulas.
 */
const MN_SCHEMA_PROMOTIONS = {
  PromotionNotices: {
    pk:'notice_id',
    appendOnly:true,
    columns:[
      C('notice_id','ID',true),C('notice_code','TEXT',true),C('notice_version','INT',true),
      C('issuer_name','TEXT',true),C('brand_name','TEXT',false),
      C('notice_title','TEXT',true),C('notice_date','DATE',false),
      C('received_at','TS',true),C('source_file_id','ID',false),
      C('source_checksum','TEXT',true),C('source_format','TEXT',true),
      C('transcription_text','TEXT',false),C('review_status','TEXT',true,
        {enum:['RECEIVED','TRANSCRIBED','NEEDS_REVIEW','APPROVED','SUPERSEDED','REJECTED']}),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),C('review_notes','TEXT',false)
    ],
    unique:[UK('notice_code','notice_version')],
    foreignKeys:[
      FK('source_file_id','Files','file_id',true),
      FK('reviewed_by','Users','user_id',true)
    ]
  },
  PromotionCampaigns: {
    pk:'campaign_id',
    columns:[
      C('campaign_id','ID',true),C('notice_id','ID',true),
      C('campaign_code','TEXT',true),C('campaign_version','INT',true),C('campaign_name','TEXT',true),
      C('campaign_type','TEXT',true,{enum:['MEGA_LIVE','FLASH_SALE','HORECA','ORDER_BUNDLE','SEASONAL','LOYALTY_MULTIPLIER','OTHER']}),
      C('issuer_program_code','TEXT',false),C('campaign_description','TEXT',false),
      C('audience_summary','TEXT',false),C('stacking_mode','TEXT',true,
        {enum:['EXCLUSIVE','ALLOW_LIST_ONLY','ALLOW_ALL','UNCONFIRMED']}),
      C('campaign_priority','INT',true),C('campaign_status','TEXT',true,
        {enum:['DRAFT','REVIEW','APPROVED','SCHEDULED','ACTIVE','ENDED','SUSPENDED','CANCELLED']}),
      C('source_rule_completeness','TEXT',true,
        {enum:['COMPLETE','PARTIAL','MISSING_REFERENCES']}),
      C('admin_notes','TEXT',false),C('approved_by','ID',false),C('approved_at','TS',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('campaign_code','campaign_version')],
    foreignKeys:[
      FK('notice_id','PromotionNotices','notice_id'),
      FK('approved_by','Users','user_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  PromotionWindows: {
    pk:'promotion_window_id',
    columns:[
      C('promotion_window_id','ID',true),C('campaign_id','ID',true),
      C('window_type','TEXT',true,{enum:['ORDER','PAYMENT','DELIVERY','LIVE_EVENT','CLAIM','REDEMPTION']}),
      C('starts_at','TS',true),C('ends_at','TS',true),
      C('timezone','TEXT',true,{default:'Asia/Ho_Chi_Minh'}),
      C('deadline_note','TEXT',false),C('source_reference','TEXT',false),
      C('is_hard_deadline','BOOL',true),C('window_status','TEXT',true)
    ],
    foreignKeys:[FK('campaign_id','PromotionCampaigns','campaign_id')],
    validate:function(row){
      mnAssert_(Date.parse(row.starts_at)<=Date.parse(row.ends_at),
        'Thời điểm kết thúc phải sau thời điểm bắt đầu.');
    }
  },
  PromotionRules: {
    pk:'promotion_rule_id',
    columns:[
      C('promotion_rule_id','ID',true),C('campaign_id','ID',true),
      C('rule_code','TEXT',true),C('rule_name','TEXT',true),
      C('rule_type','TEXT',true,{enum:['MIN_ORDER','PRODUCT_QUANTITY','BUNDLE','TIERED_GIFT','VOUCHER','PERCENT_DISCOUNT','FIXED_DISCOUNT','LIVE_PARTICIPATION','LOTTERY','POINT_MULTIPLIER','PRICE_OVERRIDE','CUSTOM']}),
      C('rule_group','TEXT',true),C('priority','INT',true),
      C('conditions_json','JSON',true),C('calculation_json','JSON',false),
      C('max_uses_per_customer','INT',false),C('max_uses_total','INT',false),
      C('requires_manual_confirmation','BOOL',true),
      C('rule_status','TEXT',true,{enum:['DRAFT','ACTIVE','PAUSED','ENDED','UNCONFIRMED']}),
      C('source_clause','TEXT',false),C('created_at','TS',true),C('created_by','ID',false)
    ],
    unique:[UK('campaign_id','rule_code')],
    foreignKeys:[
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('created_by','Users','user_id',true)
    ]
  },
  PromotionRuleProducts: {
    pk:'promotion_rule_product_id',
    columns:[
      C('promotion_rule_product_id','ID',true),C('promotion_rule_id','ID',true),
      C('product_id','ID',false),C('source_sku','TEXT',false),
      C('source_product_label','TEXT',false),C('product_group_code','TEXT',false),
      C('match_mode','TEXT',true,{enum:['EXACT_SKU','INTERNAL_PRODUCT','PRODUCT_GROUP','SOURCE_LABEL']}),
      C('quantity_unit','TEXT',false),C('min_quantity','DECIMAL',false),
      C('max_quantity','DECIMAL',false),C('is_gift_eligible','BOOL',true),
      C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('promotion_rule_id','PromotionRules','promotion_rule_id'),
      FK('product_id','Products','product_id',true)
    ],
    validate:function(row){
      mnAssert_(!!row.source_sku || !!row.product_id || !!row.product_group_code || !!row.source_product_label,
        'Phải xác định SKU, sản phẩm, nhóm hoặc nhãn hàng nguồn.');
      if(row.min_quantity!==undefined && row.min_quantity!=='' && row.min_quantity!==null &&
         row.max_quantity!==undefined && row.max_quantity!=='' && row.max_quantity!==null)
        mnAssert_(row.min_quantity<=row.max_quantity,'Số lượng tối thiểu không được lớn hơn tối đa.');
    }
  },
  PromotionBenefits: {
    pk:'promotion_benefit_id',
    columns:[
      C('promotion_benefit_id','ID',true),C('promotion_rule_id','ID',true),
      C('benefit_type','TEXT',true,{enum:['FREE_GOODS','FIXED_VOUCHER','PERCENT_VOUCHER','DIRECT_DISCOUNT','PRICE_OVERRIDE','POINT_MULTIPLIER','LOTTERY_ENTRY','LIVE_GIFT','OTHER']}),
      C('benefit_value','DECIMAL',false),C('benefit_amount','MONEY',false),
      C('gift_product_id','ID',false),C('gift_source_sku','TEXT',false),
      C('gift_quantity','DECIMAL',false),C('gift_unit','TEXT',false),
      C('voucher_code_prefix','TEXT',false),C('benefit_cap','MONEY',false),
      C('benefit_conditions_json','JSON',false),C('fulfillment_method','TEXT',true),
      C('source_wording','TEXT',false),C('is_confirmed','BOOL',true)
    ],
    foreignKeys:[
      FK('promotion_rule_id','PromotionRules','promotion_rule_id'),
      FK('gift_product_id','Products','product_id',true)
    ]
  },
  PromotionStackingRules: {
    pk:'stacking_rule_id',
    columns:[
      C('stacking_rule_id','ID',true),C('campaign_id','ID',true),
      C('other_campaign_code','TEXT',true),
      C('compatibility','TEXT',true,{enum:['ALLOW','DENY','ALLOW_WITH_LIMIT','UNCONFIRMED']}),
      C('limit_json','JSON',false),C('precedence','INT',true),
      C('source_clause','TEXT',false),C('review_status','TEXT',true)
    ],
    unique:[UK('campaign_id','other_campaign_code')],
    foreignKeys:[FK('campaign_id','PromotionCampaigns','campaign_id')]
  },
  PromotionAudienceRules: {
    pk:'audience_rule_id',
    columns:[
      C('audience_rule_id','ID',true),C('campaign_id','ID',true),
      C('audience_type','TEXT',true,{enum:['ALL_CUSTOMERS','CUSTOMER_TYPE','CUSTOMER_TIER','LOYALTY_MEMBER','HORECA','CUSTOMER_LIST','CUSTOM_RULE']}),
      C('customer_type','TEXT',false),C('tier_code','TEXT',false),
      C('issuer_member_program','TEXT',false),C('include_customer_ids_json','JSON',false),
      C('exclude_customer_ids_json','JSON',false),C('conditions_json','JSON',false),
      C('source_wording','TEXT',false),C('is_confirmed','BOOL',true)
    ],
    foreignKeys:[FK('campaign_id','PromotionCampaigns','campaign_id')]
  },
  CustomerChannelPreferences: {
    pk:'channel_preference_id',
    columns:[
      C('channel_preference_id','ID',true),C('customer_id','ID',true),
      C('contact_id','ID',false),C('channel','TEXT',true,
        {enum:['WEBSITE','IN_APP','ZALO','SMS','EMAIL','PHONE']}),
      C('consent_status','TEXT',true,{enum:['UNKNOWN','OPTED_IN','OPTED_OUT','RESTRICTED']}),
      C('consent_source','TEXT',false),C('consent_at','TS',false),
      C('revoked_at','TS',false),C('is_preferred','BOOL',true),
      C('quiet_hours_json','JSON',false),C('daily_frequency_cap','INT',false),
      C('weekly_frequency_cap','INT',false),C('last_contacted_at','TS',false),
      C('notes','TEXT',false),C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('customer_id','contact_id','channel')],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('contact_id','CustomerContacts','contact_id',true),
      FK('updated_by','Users','user_id',true)
    ],
    validate:function(row){
      if(row.consent_status==='OPTED_IN')
        mnAssert_(!!row.consent_at,'OPTED_IN phải có thời điểm và nguồn đồng ý.');
      if(row.daily_frequency_cap!==undefined && row.daily_frequency_cap!=='' && row.daily_frequency_cap!==null)
        mnAssert_(row.daily_frequency_cap>=0,'Giới hạn gửi mỗi ngày không được âm.');
      if(row.weekly_frequency_cap!==undefined && row.weekly_frequency_cap!=='' && row.weekly_frequency_cap!==null)
        mnAssert_(row.weekly_frequency_cap>=0,'Giới hạn gửi mỗi tuần không được âm.');
    }
  },
  PromotionDispatches: {
    pk:'promotion_dispatch_id',
    columns:[
      C('promotion_dispatch_id','ID',true),C('campaign_id','ID',true),
      C('dispatch_name','TEXT',true),C('channel','TEXT',true,
        {enum:['WEBSITE','IN_APP','ZALO','SMS','EMAIL','PHONE','SALES_TASK','MANUAL_EXPORT']}),
      C('audience_snapshot_json','JSON',true),C('scheduled_at','TS',false),
      C('started_at','TS',false),C('completed_at','TS',false),
      C('dispatch_status','TEXT',true,
        {enum:['DRAFT','SCHEDULED','READY','RUNNING','COMPLETED','PARTIAL','FAILED','CANCELLED']}),
      C('target_count','INT',true),C('sent_count','INT',true),
      C('failed_count','INT',true),C('created_by','ID',false)
    ],
    foreignKeys:[
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('created_by','Users','user_id',true)
    ]
  },
  PromotionDeliveryLogs: {
    pk:'promotion_delivery_id',
    appendOnly:true,
    columns:[
      C('promotion_delivery_id','ID',true),C('promotion_dispatch_id','ID',true),
      C('campaign_id','ID',true),C('customer_id','ID',true),
      C('contact_id','ID',false),C('channel','TEXT',true),
      C('destination_snapshot','TEXT',false),C('message_template_code','TEXT',false),
      C('message_snapshot','TEXT',true),C('delivery_status','TEXT',true,
        {enum:['QUEUED','SENT','DELIVERED','READ','FAILED','SKIPPED','MANUAL_CONFIRMED']}),
      C('provider_message_id','TEXT',false),C('attempt_number','INT',true),
      C('sent_at','TS',false),C('delivered_at','TS',false),C('read_at','TS',false),
      C('failure_reason','TEXT',false),C('operator_user_id','ID',false)
    ],
    foreignKeys:[
      FK('promotion_dispatch_id','PromotionDispatches','promotion_dispatch_id'),
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('customer_id','Customers','customer_id'),
      FK('contact_id','CustomerContacts','contact_id',true),
      FK('operator_user_id','Users','user_id',true)
    ]
  },
  PromotionOrderEvaluations: {
    pk:'promotion_evaluation_id',
    appendOnly:true,
    columns:[
      C('promotion_evaluation_id','ID',true),C('campaign_id','ID',true),
      C('sales_order_id','ID',false),C('kv_order_id','ID',false),
      C('customer_id','ID',true),C('evaluated_at','TS',true),
      C('evaluation_version','INT',true),C('eligibility_status','TEXT',true,
        {enum:['ELIGIBLE','INELIGIBLE','PARTIAL','NEEDS_REVIEW','PENDING_SOURCE_CONFIRMATION']}),
      C('matched_rule_codes_json','JSON',false),C('benefits_snapshot_json','JSON',false),
      C('stacking_result_json','JSON',false),C('eligible_order_amount','MONEY',false),
      C('qualified_quantity_json','JSON',false),C('evidence_json','JSON',false),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),C('review_notes','TEXT',false)
    ],
    foreignKeys:[
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true),
      FK('kv_order_id','KVSourceOrders','kv_order_id',true),
      FK('customer_id','Customers','customer_id'),
      FK('reviewed_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(!!row.sales_order_id || !!row.kv_order_id,
        'Đối soát khuyến mãi phải gắn đơn nội bộ hoặc đơn KiotViet.');
    }
  },
  PromotionClaims: {
    pk:'promotion_claim_id',
    columns:[
      C('promotion_claim_id','ID',true),C('campaign_id','ID',true),
      C('promotion_benefit_id','ID',true),C('promotion_evaluation_id','ID',false),
      C('customer_id','ID',true),C('sales_order_id','ID',false),
      C('claim_code','TEXT',false),C('claim_type','TEXT',true),
      C('claim_quantity','DECIMAL',true),C('claim_value','MONEY',false),
      C('claim_status','TEXT',true,
        {enum:['PENDING','RESERVED','APPROVED','FULFILLED','REJECTED','EXPIRED','REVERSED']}),
      C('issued_at','TS',false),C('fulfilled_at','TS',false),
      C('fulfilled_by','ID',false),C('evidence_json','JSON',false),C('notes','TEXT',false)
    ],
    foreignKeys:[
      FK('campaign_id','PromotionCampaigns','campaign_id'),
      FK('promotion_benefit_id','PromotionBenefits','promotion_benefit_id'),
      FK('promotion_evaluation_id','PromotionOrderEvaluations','promotion_evaluation_id',true),
      FK('customer_id','Customers','customer_id'),
      FK('sales_order_id','SalesOrders','sales_order_id',true),
      FK('fulfilled_by','Users','user_id',true)
    ]
  },
  LoyaltyPrograms: {
    pk:'loyalty_program_id',
    columns:[
      C('loyalty_program_id','ID',true),C('program_code','TEXT',true),
      C('program_name','TEXT',true),C('program_issuer','TEXT',true,
        {enum:['NPP_INTERNAL','PLVT_COMPANY','OTHER']}),
      C('currency_basis','TEXT',true),C('base_amount_per_point','MONEY',false),
      C('base_points_per_unit','DECIMAL',false),C('calculation_formula_json','JSON',false),
      C('qualifying_event','TEXT',true),
      C('requires_successful_delivery','BOOL',true),
      C('requires_full_payment','BOOL',true),
      C('return_reversal_policy_json','JSON',false),
      C('valid_from','TS',true),C('valid_to','TS',false),
      C('program_status','TEXT',true,{enum:['DRAFT','ACTIVE','SUSPENDED','ENDED','NEEDS_OFFICIAL_RULES']}),
      C('source_notice_id','ID',false),C('notes','TEXT',false)
    ],
    unique:[UK('program_code')],
    foreignKeys:[FK('source_notice_id','PromotionNotices','notice_id',true)],
    validate:function(row){
      if(row.base_amount_per_point!=='' && row.base_amount_per_point!==null &&
         row.base_amount_per_point!==undefined)
        mnAssert_(row.base_amount_per_point>0,'Mức tiền quy đổi điểm phải lớn hơn 0.');
      if(row.valid_to)
        mnAssert_(Date.parse(row.valid_from)<=Date.parse(row.valid_to),'Khoảng hiệu lực loyalty không hợp lệ.');
    }
  }
};
function mnRegisterPromotionsSchema_(){
  MN_SCHEMA.registerModule('PROMOTIONS','1.0.0',MN_SCHEMA_PROMOTIONS);
}
