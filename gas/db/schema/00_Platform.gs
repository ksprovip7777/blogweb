/**
 * MN_PPTANSAIGON – Platform schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.1
 * Additive schema module; do not rename deployed fields in place.
 */
const MN_SCHEMA_PLATFORM = {
  Users: {
    pk: 'user_id',
    columns: [
      C('user_id','ID',true), C('username','TEXT',true), C('phone','TEXT',false),
      C('email','TEXT',false), C('password_hash','TEXT',true), C('password_salt','TEXT',false),
      C('user_type','TEXT',true,{enum:['ADMIN','STAFF','CUSTOMER']}),
      C('full_name','TEXT',true), C('avatar_url','URL',false),
      C('phone_verified_at','TS',false), C('email_verified_at','TS',false),
      C('last_login_at','TS',false),
      C('status','TEXT',true,{enum:['PENDING','ACTIVE','LOCKED','DISABLED']}),
      C('created_at','TS',true), C('created_by','ID',false),
      C('updated_at','TS',true), C('updated_by','ID',false)
    ],
    unique:[UK('username'),UK('phone'),UK('email')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  Roles: {
    pk:'role_id',
    columns:[
      C('role_id','ID',true),C('role_code','TEXT',true),C('role_name','TEXT',true),
      C('description','TEXT',false),C('is_system_role','BOOL',true),
      C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('role_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  Permissions: {
    pk:'permission_id',
    columns:[
      C('permission_id','ID',true),C('permission_code','TEXT',true),
      C('module_code','TEXT',true),C('action_code','TEXT',true),
      C('description','TEXT',false),
      C('status','TEXT',true,{enum:['ACTIVE','INACTIVE']}),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('permission_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  UserRoles: {
    pk:'user_role_id',
    columns:[
      C('user_role_id','ID',true),C('user_id','ID',true),C('role_id','ID',true),
      C('assigned_at','TS',true),C('assigned_by','ID',false),
      C('revoked_at','TS',false),C('revoked_by','ID',false),
      C('status','TEXT',true,{enum:['ACTIVE','REVOKED']})
    ],
    foreignKeys:[
      FK('user_id','Users','user_id'),FK('role_id','Roles','role_id'),
      FK('assigned_by','Users','user_id',true),FK('revoked_by','Users','user_id',true)
    ],
    uniqueActive:[{columns:['user_id','role_id'],activeColumn:'status',activeValue:'ACTIVE'}]
  },
  RolePermissions: {
    pk:'role_permission_id',
    columns:[
      C('role_permission_id','ID',true),C('role_id','ID',true),C('permission_id','ID',true),
      C('granted_at','TS',true),C('granted_by','ID',false),
      C('status','TEXT',true,{enum:['ACTIVE','REVOKED']})
    ],
    foreignKeys:[
      FK('role_id','Roles','role_id'),FK('permission_id','Permissions','permission_id'),
      FK('granted_by','Users','user_id',true)
    ],
    uniqueActive:[{columns:['role_id','permission_id'],activeColumn:'status',activeValue:'ACTIVE'}]
  },
  SystemSettings: {
    pk:'setting_id',
    columns:[
      C('setting_id','ID',true),C('setting_key','TEXT',true),C('setting_value','JSON',true),
      C('setting_group','TEXT',true),C('description','TEXT',false),
      C('updated_by','ID',false),C('updated_at','TS',true),C('version','INT',true)
    ],
    unique:[UK('setting_key')],
    foreignKeys:[FK('updated_by','Users','user_id',true)]
  }
};
function mnRegisterPlatformSchema_(){ MN_SCHEMA.registerModule('PLATFORM','1.0.0',MN_SCHEMA_PLATFORM); }
