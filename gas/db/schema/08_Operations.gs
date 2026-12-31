/**
 * MN_PPTANSAIGON – KPI, audit, notification and file metadata schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.9
 */
const MN_SCHEMA_OPERATIONS = {
  WorkSchedules: {
    pk:'schedule_id',
    columns:[
      C('schedule_id','ID',true),C('user_id','ID',true),C('work_date','DATE',true),
      C('shift_code','TEXT',false),C('is_working_day','BOOL',true),
      C('start_time','TEXT',false),C('end_time','TEXT',false),
      C('approved_by','ID',false),C('schedule_status','TEXT',true),C('notes','TEXT',false)
    ],
    unique:[UK('user_id','work_date','shift_code')],
    foreignKeys:[
      FK('user_id','Users','user_id'),
      FK('approved_by','Users','user_id',true)
    ],
    validate:function(row){
      if(row.start_time && row.end_time)
        mnAssert_(row.start_time<row.end_time,'Giờ kết thúc ca phải sau giờ bắt đầu.');
    }
  },
  SalesBacklog: {
    pk:'backlog_id',
    columns:[
      C('backlog_id','ID',true),C('sales_order_id','ID',true),
      C('sales_user_id','ID',true),C('eligible_quantity','DECIMAL',true),
      C('eligible_cartons','DECIMAL',true),C('backlog_status','TEXT',true),
      C('eligible_at','TS',true),C('submitted_at','TS',false),
      C('submission_batch_id','ID',false)
    ],
    unique:[UK('sales_order_id')],
    foreignKeys:[
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('sales_user_id','Users','user_id'),
      FK('submission_batch_id','SubmissionBatches','submission_batch_id',true)
    ],
    validate:function(row){
      mnAssert_(row.eligible_quantity>=0 && row.eligible_cartons>=0,
        'Số lượng backlog không được âm.');
    }
  },
  SubmissionBatches: {
    pk:'submission_batch_id',
    columns:[
      C('submission_batch_id','ID',true),C('batch_code','TEXT',true),
      C('submission_date','DATE',true),C('sales_user_id','ID',false),
      C('submission_mode','TEXT',true,{enum:['INDIVIDUAL','CONSOLIDATED']}),
      C('total_orders','INT',true),C('total_cartons','DECIMAL',true),
      C('total_quantity','DECIMAL',true),C('created_by','ID',true),
      C('approved_by','ID',false),C('submitted_at','TS',false),
      C('batch_status','TEXT',true),C('export_file_url','URL',false),C('notes','TEXT',false)
    ],
    unique:[UK('batch_code')],
    foreignKeys:[
      FK('sales_user_id','Users','user_id',true),
      FK('created_by','Users','user_id'),
      FK('approved_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.total_orders>=0 && row.total_cartons>=0 && row.total_quantity>=0,
        'Tổng hợp đợt gửi không được âm.');
      if(row.submission_mode==='INDIVIDUAL')
        mnAssert_(!!row.sales_user_id,'Batch INDIVIDUAL phải có Sales owner.');
    }
  },
  SubmissionBatchItems: {
    pk:'submission_item_id',
    columns:[
      C('submission_item_id','ID',true),C('submission_batch_id','ID',true),
      C('sales_order_id','ID',true),C('sales_user_id','ID',true),
      C('quantity_submitted','DECIMAL',true),C('cartons_submitted','DECIMAL',true),
      C('created_at','TS',true)
    ],
    foreignKeys:[
      FK('submission_batch_id','SubmissionBatches','submission_batch_id'),
      FK('sales_order_id','SalesOrders','sales_order_id'),
      FK('sales_user_id','Users','user_id')
    ],
    validate:function(row){
      mnAssert_(row.quantity_submitted>=0 && row.cartons_submitted>=0,
        'Số lượng gửi không được âm.');
    }
  },
  AuditLogs: {
    pk:'audit_log_id',
    appendOnly:true,
    columns:[
      C('audit_log_id','ID',true),C('actor_user_id','ID',false),
      C('module_code','TEXT',true),C('entity_type','TEXT',true),
      C('entity_id','TEXT',true),C('action_code','TEXT',true),
      C('before_json','JSON',false),C('after_json','JSON',false),
      C('ip_address','TEXT',false),C('user_agent','TEXT',false),
      C('occurred_at','TS',true),C('reason','TEXT',false)
    ],
    foreignKeys:[FK('actor_user_id','Users','user_id',true)]
  },
  Notifications: {
    pk:'notification_id',
    columns:[
      C('notification_id','ID',true),C('user_id','ID',true),
      C('notification_type','TEXT',true),C('title','TEXT',true),
      C('message','TEXT',true),C('entity_type','TEXT',false),
      C('entity_id','TEXT',false),C('created_at','TS',true),
      C('read_at','TS',false),C('notification_status','TEXT',true)
    ],
    foreignKeys:[FK('user_id','Users','user_id')]
  },
  Files: {
    pk:'file_id',
    columns:[
      C('file_id','ID',true),C('file_name','TEXT',true),C('mime_type','TEXT',true),
      C('storage_provider','TEXT',true),C('storage_file_id','TEXT',true),
      C('file_url','URL',false),C('file_size_bytes','INT',false),
      C('uploaded_by','ID',false),C('uploaded_at','TS',true)
    ],
    foreignKeys:[FK('uploaded_by','Users','user_id',true)],
    validate:function(row){
      if(row.file_size_bytes!=='' && row.file_size_bytes!==null && row.file_size_bytes!==undefined)
        mnAssert_(row.file_size_bytes>=0,'Dung lượng tệp không được âm.');
    }
  }
};
function mnRegisterOperationsSchema_(){
  MN_SCHEMA.registerModule('OPERATIONS','1.0.0',MN_SCHEMA_OPERATIONS);
}
