/**
 * MN_PPTANSAIGON – KiotViet source archive and review schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.5
 * Import is one-way. Source values are preserved; internal CRM/pricing/debt are not overwritten.
 */
const MN_SCHEMA_KIOTVIET = {
  KVImportBatches: {
    pk:'import_batch_id',
    columns:[
      C('import_batch_id','ID',true),C('source_system','TEXT',true,{default:'KIOTVIET'}),
      C('source_branch_code','TEXT',false),C('source_scope_code','TEXT',true,{default:'MN_PPTANSAIGON'}),
      C('import_method','TEXT',true,{enum:['API','FILE','MANUAL']}),
      C('started_at','TS',true),C('completed_at','TS',false),C('source_timezone','TEXT',false),
      C('total_records','INT',true),C('success_count','INT',true),C('unchanged_count','INT',true),
      C('changed_count','INT',true),C('error_count','INT',true),
      C('batch_status','TEXT',true),C('error_details_json','JSON',false),
      C('initiated_by','ID',false)
    ],
    foreignKeys:[FK('initiated_by','Users','user_id',true)],
    validate:function(row){
      mnAssert_(row.source_scope_code==='MN_PPTANSAIGON','Chỉ được import scope MN_PPTANSAIGON.');
      ['total_records','success_count','unchanged_count','changed_count','error_count'].forEach(k=>{
        mnAssert_(row[k]>=0,'Bộ đếm import không được âm: '+k);
      });
    }
  },
  KVSourceFiles: {
    pk:'source_file_id',
    columns:[
      C('source_file_id','ID',true),C('import_batch_id','ID',true),
      C('source_file_name','TEXT',true),
      C('file_format','TEXT',true,{enum:['XLSX','CSV','JSON','API_PAYLOAD']}),
      C('storage_provider','TEXT',false),C('storage_file_id','TEXT',false),
      C('file_url','URL',false),C('file_size_bytes','INT',false),
      C('file_hash_sha256','TEXT',true),C('source_sheet_name','TEXT',false),
      C('header_row_number','INT',false),C('first_data_row_number','INT',false),
      C('last_data_row_number','INT',false),C('row_count','INT',true),
      C('captured_at','TS',true),C('captured_by','ID',false)
    ],
    foreignKeys:[
      FK('import_batch_id','KVImportBatches','import_batch_id'),
      FK('captured_by','Users','user_id',true)
    ]
  },
  KVSourceOrders: {
    pk:'kv_order_id',
    columns:[
      C('kv_order_id','ID',true),C('source_system','TEXT',true),
      C('source_scope_code','TEXT',true),C('source_order_id','TEXT',true),
      C('source_order_code','TEXT',false),C('current_version_id','ID',false),
      C('source_created_at','TS',false),C('source_updated_at','TS',false),
      C('source_status','TEXT',false),C('source_customer_id','TEXT',false),
      C('source_customer_name','TEXT',false),C('source_total_amount','MONEY',false),
      C('source_paid_amount','MONEY',false),C('current_payload_json','JSON',true),
      C('current_payload_hash','TEXT',true),C('first_imported_at','TS',true),
      C('last_imported_at','TS',true),C('last_seen_batch_id','ID',false),
      C('source_file_id','ID',false),C('source_row_number','INT',false)
    ],
    unique:[UK('source_system','source_scope_code','source_order_id')],
    foreignKeys:[
      FK('current_version_id','KVSourceOrderVersions','version_id',true),
      FK('last_seen_batch_id','KVImportBatches','import_batch_id',true),
      FK('source_file_id','KVSourceFiles','source_file_id',true)
    ],
    validate:function(row,db){
      mnAssert_(row.source_scope_code==='MN_PPTANSAIGON','Chỉ được lưu đơn thuộc scope MN_PPTANSAIGON.');
      if(row.current_version_id){
        const v=db.byId('KVSourceOrderVersions',row.current_version_id);
        mnAssert_(v && String(v.kv_order_id)===String(row.kv_order_id),
          'current_version_id phải thuộc đúng KVSourceOrders record.');
      }
    }
  },
  KVSourceItems: {
    pk:'kv_item_id',
    columns:[
      C('kv_item_id','ID',true),C('kv_order_id','ID',true),C('source_item_id','TEXT',true),
      C('source_line_id_raw','TEXT',false),
      C('identity_method','TEXT',true,{enum:['SOURCE_ID','FINGERPRINT','MANUAL_MATCH']}),
      C('identity_confidence','DECIMAL',false),C('source_product_id','TEXT',false),
      C('source_sku','TEXT',false),C('source_product_name','TEXT',false),
      C('source_quantity','DECIMAL',true),C('source_unit','TEXT',false),
      C('source_unit_price','DECIMAL',false),C('source_sell_price','DECIMAL',false),
      C('source_line_total','MONEY',false),C('raw_item_json','JSON',true),
      C('payload_hash','TEXT',true),C('source_file_id','ID',false),
      C('source_row_number','INT',false),C('order_line_uid','ID',true)
    ],
    unique:[UK('kv_order_id','source_item_id'),UK('order_line_uid')],
    foreignKeys:[
      FK('kv_order_id','KVSourceOrders','kv_order_id'),
      FK('source_file_id','KVSourceFiles','source_file_id',true)
    ]
  },
  KVSourceOrderVersions: {
    pk:'version_id',
    appendOnly:true,
    columns:[
      C('version_id','ID',true),C('kv_order_id','ID',true),C('version_number','INT',true),
      C('payload_json','JSON',true),C('payload_hash','TEXT',true),C('captured_at','TS',true),
      C('change_type','TEXT',true,{enum:['FIRST_IMPORT','UPDATE']}),
      C('import_batch_id','ID',true),C('source_file_id','ID',false),C('captured_by','ID',false)
    ],
    unique:[UK('kv_order_id','version_number')],
    foreignKeys:[
      FK('kv_order_id','KVSourceOrders','kv_order_id'),
      FK('import_batch_id','KVImportBatches','import_batch_id'),
      FK('source_file_id','KVSourceFiles','source_file_id',true),
      FK('captured_by','Users','user_id',true)
    ]
  },
  KVSourceItemVersions: {
    pk:'item_version_id',
    appendOnly:true,
    columns:[
      C('item_version_id','ID',true),C('kv_item_id','ID',true),C('version_number','INT',true),
      C('payload_json','JSON',true),C('payload_hash','TEXT',true),C('captured_at','TS',true),
      C('change_type','TEXT',true,{enum:['FIRST_IMPORT','UPDATE']}),
      C('import_batch_id','ID',true),C('source_file_id','ID',false)
    ],
    unique:[UK('kv_item_id','version_number')],
    foreignKeys:[
      FK('kv_item_id','KVSourceItems','kv_item_id'),
      FK('import_batch_id','KVImportBatches','import_batch_id'),
      FK('source_file_id','KVSourceFiles','source_file_id',true)
    ]
  },
  KVSourceCustomers: {
    pk:'kv_customer_id',
    columns:[
      C('kv_customer_id','ID',true),C('source_system','TEXT',true,{default:'KIOTVIET'}),
      C('source_scope_code','TEXT',true,{default:'MN_PPTANSAIGON'}),
      C('source_customer_id','TEXT',false),C('source_customer_code','TEXT',true),
      C('source_customer_type','TEXT',false),C('source_created_branch','TEXT',false),
      C('source_customer_name','TEXT',true),C('source_phone','TEXT',false),
      C('source_address','TEXT',false),C('source_delivery_area','TEXT',false),
      C('source_ward','TEXT',false),C('source_birth_date','TEXT',false),
      C('source_gender','TEXT',false),C('source_email','TEXT',false),
      C('source_facebook','TEXT',false),C('source_customer_group','TEXT',false),
      C('source_note','TEXT',false),C('source_invoice_data_json','JSON',false),
      C('source_assigned_staff_name','TEXT',false),C('source_creator_name','TEXT',false),
      C('source_created_at_raw','TEXT',false),C('source_last_transaction_at_raw','TEXT',false),
      C('source_current_receivable','MONEY',false),C('source_total_sales','MONEY',false),
      C('source_net_sales_after_returns','MONEY',false),C('source_status','TEXT',false),
      C('current_payload_json','JSON',true),C('current_payload_hash','TEXT',true),
      C('current_version_id','ID',false),C('first_imported_at','TS',true),
      C('last_imported_at','TS',true),C('last_seen_batch_id','ID',false),
      C('source_file_id','ID',false),C('source_row_number','INT',false)
    ],
    unique:[UK('source_system','source_scope_code','source_customer_code')],
    foreignKeys:[
      FK('current_version_id','KVSourceCustomerVersions','version_id',true),
      FK('last_seen_batch_id','KVImportBatches','import_batch_id',true),
      FK('source_file_id','KVSourceFiles','source_file_id',true)
    ],
    validate:function(row,db){
      mnAssert_(row.source_scope_code==='MN_PPTANSAIGON','Chỉ được lưu khách thuộc scope MN_PPTANSAIGON.');
      if(row.source_created_branch)
        mnAssert_(row.source_created_branch==='MN_PPTANSAIGON',
          'Chi nhánh tạo của khách nguồn không thuộc MN_PPTANSAIGON.');
      if(row.current_version_id){
        const v=db.byId('KVSourceCustomerVersions',row.current_version_id);
        mnAssert_(v && String(v.kv_customer_id)===String(row.kv_customer_id),
          'current_version_id phải thuộc đúng KVSourceCustomers record.');
      }
    }
  },
  KVSourceCustomerVersions: {
    pk:'version_id',
    appendOnly:true,
    columns:[
      C('version_id','ID',true),C('kv_customer_id','ID',true),
      C('version_number','INT',true),C('payload_json','JSON',true),
      C('payload_hash','TEXT',true),C('captured_at','TS',true),
      C('change_type','TEXT',true,{enum:['FIRST_IMPORT','UPDATE']}),
      C('import_batch_id','ID',true),C('source_file_id','ID',false),
      C('captured_by','ID',false)
    ],
    unique:[UK('kv_customer_id','version_number')],
    foreignKeys:[
      FK('kv_customer_id','KVSourceCustomers','kv_customer_id'),
      FK('import_batch_id','KVImportBatches','import_batch_id'),
      FK('source_file_id','KVSourceFiles','source_file_id',true),
      FK('captured_by','Users','user_id',true)
    ]
  },
  KVCustomerLinks: {
    pk:'customer_link_id',
    columns:[
      C('customer_link_id','ID',true),C('kv_customer_id','ID',true),
      C('customer_id','ID',true),C('link_status','TEXT',true,{enum:['PENDING','APPROVED','REJECTED','REVOKED']}),
      C('match_method','TEXT',true,{enum:['MANUAL','PHONE','TAX_CODE','NAME_ADDRESS','OTHER']}),
      C('match_confidence','DECIMAL',false),C('review_note','TEXT',false),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),
      C('created_at','TS',true),C('created_by','ID',false),
      C('revoked_at','TS',false),C('revoked_by','ID',false)
    ],
    foreignKeys:[
      FK('kv_customer_id','KVSourceCustomers','kv_customer_id'),
      FK('customer_id','Customers','customer_id'),
      FK('reviewed_by','Users','user_id',true),
      FK('created_by','Users','user_id',true),
      FK('revoked_by','Users','user_id',true)
    ],
    uniqueActive:[{columns:['kv_customer_id'],activeColumn:'link_status',activeValue:'APPROVED'}],
    validate:function(row,db){
      if(row.match_confidence!=='' && row.match_confidence!==null && row.match_confidence!==undefined)
        mnAssert_(row.match_confidence>=0 && row.match_confidence<=1,'match_confidence phải trong khoảng 0–1.');
      if(row.link_status==='APPROVED')
        mnAssert_(!!row.reviewed_by && !!row.reviewed_at,'Liên kết được duyệt phải có người duyệt và thời điểm duyệt.');
    }
  },
  KVFieldMappings: {
    pk:'field_mapping_id',
    columns:[
      C('field_mapping_id','ID',true),C('source_system','TEXT',true),
      C('source_scope_code','TEXT',true),C('source_header_exact','TEXT',true),
      C('source_column_position','INT',true),C('target_field','TEXT',true),
      C('target_data_type','TEXT',true),C('created_by','ID',false),
      C('updated_by','ID',false),C('transform_rule','TEXT',false),
      C('validation_rule','TEXT',false),C('is_required','BOOL',true),
      C('valid_from','TS',true),C('valid_to','TS',false),
      C('mapping_status','TEXT',true,{enum:['DRAFT','VERIFIED','RETIRED']})
    ],
    foreignKeys:[
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  KVNoteReviews: {
    pk:'note_review_id',
    columns:[
      C('note_review_id','ID',true),C('kv_order_id','ID',true),C('kv_item_id','ID',false),
      C('note_scope','TEXT',true,{enum:['ORDER_NOTE','ITEM_NOTE']}),
      C('raw_note_text','TEXT',true),C('suggested_category','TEXT',false),
      C('suggested_entities_json','JSON',false),C('classifier_version','TEXT',false),
      C('confidence_score','DECIMAL',false),
      C('review_status','TEXT',true,{enum:['PENDING','APPROVED','REJECTED','NEEDS_CLARIFICATION']}),
      C('reviewed_by','ID',false),C('reviewed_at','TS',false),C('review_note','TEXT',false),
      C('approved_action_json','JSON',false),C('applied_at','TS',false),
      C('applied_reference_type','TEXT',false),C('applied_reference_id','TEXT',false),
      C('supersedes_review_id','ID',false)
    ],
    foreignKeys:[
      FK('kv_order_id','KVSourceOrders','kv_order_id'),
      FK('kv_item_id','KVSourceItems','kv_item_id',true),
      FK('reviewed_by','Users','user_id',true),
      FK('supersedes_review_id','KVNoteReviews','note_review_id',true)
    ],
    validate:function(row){
      if(row.note_scope==='ORDER_NOTE') mnAssert_(!row.kv_item_id,'ORDER_NOTE không được gắn kv_item_id.');
      if(row.note_scope==='ITEM_NOTE') mnAssert_(!!row.kv_item_id,'ITEM_NOTE bắt buộc có kv_item_id.');
      if(row.confidence_score!=='' && row.confidence_score!==null && row.confidence_score!==undefined)
        mnAssert_(row.confidence_score>=0 && row.confidence_score<=1,'confidence_score phải trong khoảng 0–1.');
    }
  }
};
function mnRegisterKiotVietSchema_(){ MN_SCHEMA.registerModule('KIOTVIET','1.0.0',MN_SCHEMA_KIOTVIET); }
