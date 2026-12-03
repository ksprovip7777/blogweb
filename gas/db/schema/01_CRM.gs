/**
 * MN_PPTANSAIGON – CRM schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.2
 */
const MN_SCHEMA_CRM = {
  Customers: {
    pk:'customer_id',
    columns:[
      C('customer_id','ID',true),C('customer_code','TEXT',true),C('customer_name','TEXT',true),
      C('customer_type','TEXT',true,{enum:['AGENT','WHOLESALE','RETAIL','COLLABORATOR','HORECA','MEMBER']}),
      C('user_id','ID',false),C('tax_code','TEXT',false),C('company_name','TEXT',false),
      C('default_address_id','ID',false),C('customer_source','TEXT',true,{enum:['WEBSITE','SALES','ADMIN','IMPORT']}),
      C('tier_code','TEXT',false),C('tier_approved_at','TS',false),
      C('total_eligible_purchase','MONEY',true,{default:0}),
      C('status','TEXT',true,{enum:['ACTIVE','INACTIVE','BLOCKED']}),
      C('notes','TEXT',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('customer_code')],
    foreignKeys:[
      FK('user_id','Users','user_id',true),
      FK('default_address_id','CustomerAddresses','address_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ],
    validate:function(row,db){
      if(!row.default_address_id) return;
      const a=db.byId('CustomerAddresses',row.default_address_id);
      mnAssert_(a && String(a.customer_id)===String(row.customer_id),
        'Địa chỉ mặc định phải thuộc đúng hồ sơ khách hàng.');
    }
  },
  CustomerContacts: {
    pk:'contact_id',
    columns:[
      C('contact_id','ID',true),C('customer_id','ID',true),C('contact_name','TEXT',true),
      C('phone','TEXT',true),C('email','TEXT',false),C('contact_role','TEXT',false),
      C('is_primary','BOOL',true),C('verified_at','TS',false),
      C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  CustomerAddresses: {
    pk:'address_id',
    columns:[
      C('address_id','ID',true),C('customer_id','ID',true),C('recipient_name','TEXT',true),
      C('recipient_phone','TEXT',true),C('province','TEXT',true),C('district','TEXT',false),
      C('ward','TEXT',false),C('address_line','TEXT',true),C('latitude','DECIMAL',false),
      C('longitude','DECIMAL',false),C('access_instructions','TEXT',false),
      C('truck_access','BOOL',false),C('parking_notes','TEXT',false),
      C('delivery_time_note','TEXT',false),C('fragile_handling_note','TEXT',false),
      C('is_default','BOOL',true),C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  SalesAssignments: {
    pk:'assignment_id',
    columns:[
      C('assignment_id','ID',true),C('customer_id','ID',true),C('sales_user_id','ID',true),
      C('assigned_at','TS',true),C('assigned_by','ID',false),C('ended_at','TS',false),
      C('ended_by','ID',false),C('reason','TEXT',true),C('is_current','BOOL',true)
    ],
    foreignKeys:[
      FK('customer_id','Customers','customer_id'),FK('sales_user_id','Users','user_id'),
      FK('assigned_by','Users','user_id',true),FK('ended_by','Users','user_id',true)
    ],
    uniqueActive:[{columns:['customer_id'],activeColumn:'is_current',activeValue:true}]
  },
  CustomerTierRules: {
    pk:'tier_rule_id',
    columns:[
      C('tier_rule_id','ID',true),C('tier_code','TEXT',true),C('tier_name','TEXT',true),
      C('min_purchase_amount','MONEY',true),C('evaluation_period','TEXT',true),
      C('benefits_json','JSON',false),C('retention_rules_json','JSON',false),
      C('downgrade_rules_json','JSON',false),C('valid_from','TS',true),
      C('valid_to','TS',false),C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  }
};
function mnRegisterCrmSchema_(){ MN_SCHEMA.registerModule('CRM','1.0.0',MN_SCHEMA_CRM); }
