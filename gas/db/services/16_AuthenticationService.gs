/**
 * MN_PPTANSAIGON – Minimal customer authentication (MVP).
 * Browser stores the opaque session value automatically; customers never handle it.
 * Passwords use PBKDF2-HMAC-SHA256 with per-user salt and a Script Properties pepper.
 * Sessions are stored server-side as hashes only and expire after 30 days.
 */
const MN_AUTH = Object.freeze({
  SESSION_DAYS: 30,
  PBKDF2_ITERATIONS: 10000,
  PEPPER_PROPERTY: 'MN_AUTH_PASSWORD_PEPPER_V1',
  SESSION_PREFIX: 'MN_AUTH_SESSION_',
  RATE_PREFIX: 'MN_AUTH_FAIL_',
  MAX_FAILED_ATTEMPTS: 5,
  LOCKOUT_SECONDS: 900,
  MAX_PRUNE_PER_CREATE: 25
});

function mnAuthRateKey_(scope, phone) {
  return MN_AUTH.RATE_PREFIX + String(scope || 'LOGIN') + '_' + mnAuthSha256Hex_(String(phone || '')).slice(0, 24);
}

function mnAuthGetCache_() {
  return (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function')
    ? CacheService.getScriptCache()
    : null;
}

function mnAuthCheckRateLimit_(scope, phone) {
  const cache = mnAuthGetCache_();
  if (!cache || !phone) return;
  const raw = cache.get(mnAuthRateKey_(scope, phone));
  if (!raw) return;
  let state;
  try { state = JSON.parse(raw); } catch (_) { return; }
  if (state && Number(state.count || 0) >= MN_AUTH.MAX_FAILED_ATTEMPTS &&
      Number(state.lockedUntil || 0) > Date.now()) {
    throw mnFail_('RATE_LIMITED', 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  }
}

function mnAuthRecordLoginFailure_(scope, phone) {
  const cache = mnAuthGetCache_();
  if (!cache || !phone) return;
  const key = mnAuthRateKey_(scope, phone);
  let state = { count: 0, lockedUntil: 0 };
  const raw = cache.get(key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') state = parsed;
    } catch (_) {}
  }
  state.count = Number(state.count || 0) + 1;
  if (state.count >= MN_AUTH.MAX_FAILED_ATTEMPTS) {
    state.lockedUntil = Date.now() + MN_AUTH.LOCKOUT_SECONDS * 1000;
  }
  cache.put(key, JSON.stringify(state), MN_AUTH.LOCKOUT_SECONDS);
}

function mnAuthClearLoginFailures_(scope, phone) {
  const cache = mnAuthGetCache_();
  if (!cache || !phone) return;
  cache.remove(mnAuthRateKey_(scope, phone));
}

function mnAuthPruneExpiredSessions_(maxPrune) {
  const props = PropertiesService.getScriptProperties();
  if (typeof props.getProperties !== 'function') return 0;
  const all = props.getProperties();
  const limit = Math.max(1, Number(maxPrune) || MN_AUTH.MAX_PRUNE_PER_CREATE);
  const now = Date.now();
  let pruned = 0;
  const keys = Object.keys(all);
  for (let i = 0; i < keys.length && pruned < limit; i++) {
    const k = keys[i];
    if (k.indexOf(MN_AUTH.SESSION_PREFIX) !== 0) continue;
    let data = null;
    try { data = JSON.parse(all[k]); } catch (_) { data = null; }
    if (!data || !data.userId || !data.expiresAt || Date.parse(data.expiresAt) <= now) {
      props.deleteProperty(k);
      pruned++;
    }
  }
  return pruned;
}

function mnAuthDispatch_(body) {
  const action = String(body.action || '');
  if (action === 'mnAuthRegister') return mnAuthRegisterCustomer_(body);
  if (action === 'mnAuthLogin') return mnAuthLoginCustomer_(body);
  if (action === 'mnAuthStaffLogin') return mnAuthLoginStaff_(body);
  if (action === 'mnAuthMe') return mnAuthGetCurrentUser_(body.sessionToken);
  if (action === 'mnAuthLogout') return mnAuthLogout_(body.sessionToken);
  throw new Error('Thao tác xác thực không được hỗ trợ.');
}

function mnAuthRegisterCustomer_(input) {
  input = input || {};
  const phone = mnAuthNormalizePhone_(input.phone);
  const fullName = String(input.fullName || '').trim();
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');
  mnAssert_(phone.length >= 9 && phone.length <= 15 && /^\+?[0-9]+$/.test(phone), 'Số điện thoại chưa hợp lệ.');
  mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email không hợp lệ.');
  mnAssert_(fullName.length >= 2 && fullName.length <= 120, 'Vui lòng nhập họ tên.');
  mnAssert_(password.length >= 6 && password.length <= 128, 'Mật khẩu cần có ít nhất 6 ký tự.');

  mnRegisterAllSchemas();
  const salt = mnAuthRandomSalt_(), hash = mnAuthPasswordHash_(password, salt);
  const created = MN_DB.withLock(() => {
    const existing = MN_DB.all('Users').find(u => mnAuthNormalizePhone_(u.phone || u.username) === phone);
    mnAssert_(!existing, 'Số điện thoại này đã có tài khoản. Vui lòng đăng nhập.', 'CONFLICT');
    const duplicateEmail=email&&MN_DB.all('Users').find(u=>String(u.email||'').trim().toLowerCase()===email);
    mnAssert_(!duplicateEmail,'Email đã được sử dụng bởi tài khoản khác.', 'CONFLICT');
    mnAuthzAssertCustomerRoleCatalogReady_();
    const userId = mnId_(), customerId = mnId_(), now = mnNow_();
    MN_DB.insertUnlocked_('Users', {
        user_id:userId, username:phone, phone:phone, email:email,
        password_hash:hash, password_salt:salt, user_type:'CUSTOMER', full_name:fullName,
        avatar_url:'', phone_verified_at:'', email_verified_at:'', last_login_at:now,
        status:'ACTIVE', created_at:now, created_by:'', updated_at:now, updated_by:''
      }, null);
    try {
      const customerCode = 'CUS-' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyMMdd') +
          '-' + customerId.slice(0,8).toUpperCase();
      MN_DB.insertUnlocked_('Customers', {
          customer_id:customerId, customer_code:customerCode, customer_name:fullName,
          customer_type:'RETAIL', user_id:userId, tax_code:'', company_name:'',
          default_address_id:'', customer_source:'WEBSITE', tier_code:'', tier_approved_at:'',
          total_eligible_purchase:0, status:'ACTIVE', notes:'', created_at:now,
          created_by:'', updated_at:now, updated_by:''
        }, null);
      mnAuthzEnsureCustomerRoleUnlocked_(userId);
    } catch (childError) {
      // Best-effort compensation: neutralize the orphan user row so the phone is not permanently stuck.
      try {
        MN_DB.updateUnlocked_('Users', userId, {
          status:'DISABLED', username:'FAILED_' + userId, phone:'', email:''
        }, null, 'Compensate failed customer registration');
      } catch (_) {}
      throw childError;
    }
    return { userId, customerId };
  });
  const session = mnAuthCreateSession_(created.userId);
  return {success:true,message:'Đăng ký thành công.',sessionToken:session.token,
    expiresAt:session.expiresAt,user:{userId:created.userId,customerId:created.customerId,
    fullName:fullName,phone:phone,email:String(input.email||'').trim(),userType:'CUSTOMER'}};
}


/**
 * Staff/Admin login. Staff identities must be provisioned by an authorized
 * administrator and have at least one active role assignment before login.
 * No role or permission is inferred from client-supplied fields.
 */
function mnAuthLoginStaff_(input) {
  input = input || {};
  const phone = mnAuthNormalizePhone_(input.phone);
  const password = String(input.password || '');
  mnAssert_(phone && password, 'Vui lòng nhập số điện thoại và mật khẩu.');
  mnAuthCheckRateLimit_('STAFF', phone);

  mnRegisterAllSchemas();
  const user = MN_DB.all('Users').find(row =>
    mnAuthNormalizePhone_(row.phone || row.username) === phone &&
    ['STAFF', 'ADMIN'].includes(String(row.user_type))
  );
  if (!user || String(user.status) !== 'ACTIVE') {
    mnAuthRecordLoginFailure_('STAFF', phone);
    throw mnFail_('UNAUTHORIZED', 'Số điện thoại hoặc mật khẩu không đúng.');
  }

  const actual = mnAuthPasswordHash_(password, String(user.password_salt || ''));
  if (!mnAuthConstantTimeEqual_(actual, String(user.password_hash || ''))) {
    mnAuthRecordLoginFailure_('STAFF', phone);
    throw mnFail_('UNAUTHORIZED', 'Số điện thoại hoặc mật khẩu không đúng.');
  }

  const roleCodes = mnAuthzGetUserActiveRoleCodes_(user.user_id);
  mnAssert_(roleCodes.length > 0, 'Tài khoản chưa được phân quyền hoạt động.', 'FORBIDDEN');

  mnAuthClearLoginFailures_('STAFF', phone);
  const now = mnNow_();
  MN_DB.update('Users', user.user_id, {last_login_at:now}, null, 'Staff login');
  const session = mnAuthCreateSession_(user.user_id);
  return {
    success:true,
    message:'Đăng nhập thành công.',
    sessionToken:session.token,
    expiresAt:session.expiresAt,
    user:{
      userId:user.user_id,
      fullName:user.full_name,
      phone:user.phone,
      email:user.email||'',
      userType:user.user_type,
      roleCodes:roleCodes
    }
  };
}

function mnAuthLoginCustomer_(input) {
  input = input || {};
  const phone = mnAuthNormalizePhone_(input.phone), password = String(input.password || '');
  mnAssert_(phone && password, 'Vui lòng nhập số điện thoại và mật khẩu.');
  mnAuthCheckRateLimit_('CUSTOMER', phone);
  mnRegisterAllSchemas();
  const user = MN_DB.all('Users').find(u =>
      mnAuthNormalizePhone_(u.phone || u.username) === phone && String(u.user_type) === 'CUSTOMER');
  if (!user || user.status !== 'ACTIVE') {
    mnAuthRecordLoginFailure_('CUSTOMER', phone);
    throw mnFail_('UNAUTHORIZED', 'Số điện thoại hoặc mật khẩu không đúng.');
  }
  const actual = mnAuthPasswordHash_(password, String(user.password_salt || ''));
  if (!mnAuthConstantTimeEqual_(actual, String(user.password_hash || ''))) {
    mnAuthRecordLoginFailure_('CUSTOMER', phone);
    throw mnFail_('UNAUTHORIZED', 'Số điện thoại hoặc mật khẩu không đúng.');
  }
  const customer = MN_DB.all('Customers').find(c => String(c.user_id) === String(user.user_id));
  mnAssert_(customer && customer.status === 'ACTIVE', 'Tài khoản khách hàng chưa được kích hoạt.', 'FORBIDDEN');
  mnAuthClearLoginFailures_('CUSTOMER', phone);
  mnAuthzEnsureCustomerRole_(user.user_id);
  const now = mnNow_();
  MN_DB.update('Users', user.user_id, {last_login_at:now}, null, 'Customer login');
  const session = mnAuthCreateSession_(user.user_id);
  return {success:true,message:'Đăng nhập thành công.',sessionToken:session.token,
    expiresAt:session.expiresAt,user:{userId:user.user_id,customerId:customer.customer_id,
    fullName:user.full_name,phone:user.phone,email:user.email||'',userType:'CUSTOMER'}};
}

function mnAuthGetCurrentUser_(token) {
  const session = mnAuthReadSession_(token);
  if (!session) return {success:false,authenticated:false,message:'Phiên đăng nhập đã hết hạn.'};
  mnRegisterAllSchemas();
  const user = MN_DB.byId('Users', session.userId);
  if (!user || user.status !== 'ACTIVE') {
    mnAuthDeleteSession_(token);
    return {success:false,authenticated:false,message:'Tài khoản không còn hoạt động.'};
  }
  if (user.user_type === 'CUSTOMER') {
    const customer = MN_DB.all('Customers').find(c => String(c.user_id) === String(user.user_id));
    if (!customer || customer.status !== 'ACTIVE') {
      mnAuthDeleteSession_(token);
      return {success:false,authenticated:false,message:'Hồ sơ khách hàng không còn hoạt động.'};
    }
    return {success:true,authenticated:true,user:{userId:user.user_id,customerId:customer.customer_id,
      fullName:user.full_name,phone:user.phone,email:user.email||'',userType:'CUSTOMER'}};
  }
  if (['STAFF','ADMIN'].includes(String(user.user_type))) {
    const principal=mnAuthzResolvePrincipal_(token);
    if (!principal || !principal.roleCodes.length) {
      mnAuthDeleteSession_(token);
      return {success:false,authenticated:false,message:'Tài khoản chưa được phân quyền hoạt động.'};
    }
    return {success:true,authenticated:true,user:{userId:user.user_id,
      fullName:user.full_name,phone:user.phone,email:user.email||'',userType:user.user_type,
      roleCodes:principal.roleCodes}};
  }
  mnAuthDeleteSession_(token);
  return {success:false,authenticated:false,message:'Loại tài khoản không hợp lệ.'};
}

/**
 * One-time first-admin bootstrap. This function is deliberately NOT exposed
 * through the API Gateway. Run only from the Apps Script editor in TEST.
 * Script Properties required: MN_AUTH_BOOTSTRAP_SECRET (random >= 32 chars).
 * A temporary wrapper may pass the secret and credentials to this function.
 */
function mnAuthBootstrapFirstAdmin_(input) {
  input=input||{};
  const props=PropertiesService.getScriptProperties();
  const expected=String(props.getProperty('MN_AUTH_BOOTSTRAP_SECRET')||'');
  mnAssert_(expected.length>=32&&String(input.bootstrapSecret||'')===expected,
    'Bootstrap secret không hợp lệ hoặc chưa được cấu hình.');
  const workbook=SpreadsheetApp.openById(mnDbId_());
  mnAssert_(String(workbook.getName()).startsWith('TEST_MN_PPTANSAIGON_DB_'),
    'Bootstrap ADMIN chỉ được phép chạy trên workbook TEST_MN_PPTANSAIGON_DB_.');
  mnRegisterAllSchemas();
  const adminRole=MN_DB.all('Roles').find(row=>
    String(row.role_code)==='ADMIN'&&String(row.status)==='ACTIVE'
  );
  mnAssert_(adminRole,'Chưa seed role ADMIN hoặc role không hoạt động.');
  const activeAdmin=MN_DB.all('UserRoles').some(row=>
    String(row.role_id)===String(adminRole.role_id)&&String(row.status)==='ACTIVE'&&!row.revoked_at
  );
  mnAssert_(!activeAdmin,'Đã có ADMIN đang hoạt động; bootstrap lần đầu bị khóa.');

  const phone=mnAuthNormalizePhone_(input.phone);
  const fullName=String(input.fullName||'').trim();
  const email=String(input.email||'').trim().toLowerCase();
  const password=String(input.password||'');
  mnAssert_(phone.length>=9&&phone.length<=15&&/^\+?[0-9]+$/.test(phone),
    'Số điện thoại chưa hợp lệ.');
  mnAssert_(fullName.length>=2&&fullName.length<=120,'Họ tên phải từ 2 đến 120 ký tự.');
  mnAssert_(password.length>=12&&password.length<=128,'Mật khẩu Admin đầu tiên phải từ 12 đến 128 ký tự.');
  mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email không hợp lệ.');
  let userId=String(props.getProperty('MN_AUTH_BOOTSTRAP_USER_ID')||'');
  let user=userId?MN_DB.byId('Users',userId):null;
  const duplicateEmail=email&&MN_DB.all('Users').find(row=>
    String(row.user_id)!==userId&&String(row.email||'').trim().toLowerCase()===email
  );
  mnAssert_(!duplicateEmail,'Email đã được sử dụng bởi tài khoản khác.');
  if(user) {
    mnAssert_(String(user.user_type)==='ADMIN'&&String(user.status)==='ACTIVE'&&
      mnAuthNormalizePhone_(user.phone||user.username)===phone,
      'Bootstrap recovery không khớp tài khoản Admin đã tạo.');
  } else {
    const duplicatePhone=MN_DB.all('Users').find(row=>
      mnAuthNormalizePhone_(row.phone||row.username)===phone
    );
    mnAssert_(!duplicatePhone,'Số điện thoại đã tồn tại; không tự nâng quyền tài khoản có sẵn.');
    userId=userId||mnId_();
    props.setProperty('MN_AUTH_BOOTSTRAP_USER_ID',userId);
    const now=mnNow_(),salt=mnAuthRandomSalt_();
    const result=MN_DB.insert('Users',{
      user_id:userId,username:phone,phone:phone,email:email,
      password_hash:mnAuthPasswordHash_(password,salt),password_salt:salt,
      user_type:'ADMIN',full_name:fullName,avatar_url:'',
      phone_verified_at:'',email_verified_at:'',last_login_at:'',
      status:'ACTIVE',created_at:now,created_by:'',
      updated_at:now,updated_by:''
    },null);
    user=result.data;
  }

  const assignments=MN_DB.all('UserRoles').filter(row=>
    String(row.user_id)===userId&&String(row.role_id)===String(adminRole.role_id)
  );
  mnAssert_(!assignments.some(row=>String(row.status)==='REVOKED'||!!row.revoked_at),
    'Assignment ADMIN đã bị thu hồi; không tự khôi phục.');
  if(!assignments.some(row=>String(row.status)==='ACTIVE'&&!row.revoked_at)) {
    MN_DB.insert('UserRoles',{
      user_role_id:mnId_(),user_id:userId,role_id:adminRole.role_id,
      assigned_at:mnNow_(),assigned_by:'',revoked_at:'',revoked_by:'',status:'ACTIVE'
    },null);
  }
  props.deleteProperty('MN_AUTH_BOOTSTRAP_SECRET');
  props.deleteProperty('MN_AUTH_BOOTSTRAP_USER_ID');
  return {success:true,userId:userId,phone:phone,roleCode:'ADMIN',
    message:'Đã bootstrap ADMIN đầu tiên. Hãy xóa hàm wrapper tạm và đăng nhập qua API TEST.'};
}

/** Admin-only staff provisioning; never accepts ADMIN as a self-service role. */
function mnAuthCreateStaffUser_(input,principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal,'USER.CREATE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được tạo tài khoản nhân viên.');
  input=input||{};
  const phone=mnAuthNormalizePhone_(input.phone);
  const fullName=String(input.fullName||'').trim();
  const email=String(input.email||'').trim().toLowerCase();
  const password=String(input.password||'');
  const roleCodes=Array.isArray(input.roleCodes)?
    Array.from(new Set(input.roleCodes.map(code=>String(code||'').trim().toUpperCase()).filter(Boolean))):[];
  const allowedRoles=['SALES','WAREHOUSE_DISPATCH','DRIVER','ACCOUNTANT'];
  mnAssert_(phone.length>=9&&phone.length<=15&&/^\+?[0-9]+$/.test(phone),
    'Số điện thoại chưa hợp lệ.');
  mnAssert_(fullName.length>=2&&fullName.length<=120,'Họ tên phải từ 2 đến 120 ký tự.');
  mnAssert_(password.length>=12&&password.length<=128,'Mật khẩu nhân viên phải từ 12 đến 128 ký tự.');
  mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email không hợp lệ.');
  mnAssert_(roleCodes.length>0&&roleCodes.every(code=>allowedRoles.includes(code)),
    'Chọn ít nhất một vai trò nhân viên hợp lệ; ADMIN chỉ được bootstrap/phân quyền riêng.');
  mnAssert_(!MN_DB.all('Users').some(row=>
    mnAuthNormalizePhone_(row.phone||row.username)===phone
  ),'Số điện thoại đã được đăng ký.');
  mnAssert_(!email||!MN_DB.all('Users').some(row=>
    String(row.email||'').trim().toLowerCase()===email
  ),'Email đã được sử dụng bởi tài khoản khác.');
  const roles=MN_DB.all('Roles');
  const selected=roleCodes.map(code=>{
    const role=roles.find(row=>String(row.role_code)===code&&String(row.status)==='ACTIVE');
    mnAssert_(role,'Vai trò không tồn tại hoặc không hoạt động: '+code);
    return role;
  });
  const userId=mnId_(),now=mnNow_(),salt=mnAuthRandomSalt_();
  MN_DB.insert('Users',{
    user_id:userId,username:phone,phone:phone,email:email,
    password_hash:mnAuthPasswordHash_(password,salt),password_salt:salt,
    user_type:'STAFF',full_name:fullName,avatar_url:'',
    phone_verified_at:'',email_verified_at:'',last_login_at:'',
    status:'ACTIVE',created_at:now,created_by:principal.userId,
    updated_at:now,updated_by:principal.userId
  },principal.userId);
  const assigned=[];
  selected.forEach(role=>{
    const result=MN_DB.insert('UserRoles',{
      user_role_id:mnId_(),user_id:userId,role_id:role.role_id,
      assigned_at:mnNow_(),assigned_by:principal.userId,
      revoked_at:'',revoked_by:'',status:'ACTIVE'
    },principal.userId);
    assigned.push(String(role.role_code));
  });
  return {success:true,userId:userId,userType:'STAFF',phone:phone,
    fullName:fullName,email:email,roleCodes:assigned};
}

/** Allow a signed-in customer to add/update optional email after registration. */
function mnAuthUpdateProfile_(input,principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(principal.userType==='CUSTOMER',
    'Chỉ khách hàng được cập nhật hồ sơ cá nhân qua luồng này.');
  input=input||{};
  const user=MN_DB.byId('Users',principal.userId);
  const customer=MN_DB.byId('Customers',principal.customerId);
  mnAssert_(user&&customer&&String(user.status)==='ACTIVE'&&String(customer.status)==='ACTIVE',
    'Hồ sơ tài khoản không hoạt động.');
  const userChanges={};
  const customerChanges={};
  if(input.full_name!==undefined) {
    const name=String(input.full_name||'').trim();
    mnAssert_(name.length>=2&&name.length<=120,'Họ tên phải từ 2 đến 120 ký tự.');
    userChanges.full_name=name;
    customerChanges.customer_name=name;
  }
  if(input.email!==undefined) {
    const email=String(input.email||'').trim().toLowerCase();
    mnAssert_(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      'Email không hợp lệ.');
    const duplicateEmail=email&&MN_DB.all('Users').find(row=>
      String(row.user_id)!==String(user.user_id)&&
      String(row.email||'').trim().toLowerCase()===email
    );
    mnAssert_(!duplicateEmail,'Email đã được sử dụng bởi tài khoản khác.');
    userChanges.email=email;
  }
  mnAssert_(Object.keys(userChanges).length>0,'Không có thông tin hồ sơ cần cập nhật.');
  if(Object.keys(userChanges).length)
    MN_DB.update('Users',user.user_id,userChanges,principal.userId,'Customer profile update');
  if(Object.keys(customerChanges).length)
    MN_DB.update('Customers',customer.customer_id,customerChanges,principal.userId,'Customer profile update');
  const refreshed=MN_DB.byId('Users',user.user_id);
  return {success:true,user:{userId:refreshed.user_id,customerId:customer.customer_id,
    fullName:refreshed.full_name,phone:refreshed.phone,email:refreshed.email||'',
    userType:'CUSTOMER'}};
}

function mnAuthLogout_(token) {
  mnAuthDeleteSession_(token);
  return {success:true,message:'Đã đăng xuất.'};
}

function mnAuthCreateSession_(userId) {
  try { mnAuthPruneExpiredSessions_(MN_AUTH.MAX_PRUNE_PER_CREATE); } catch (_) {}
  const token = mnAuthSha256Hex_(Utilities.getUuid() + '|' + Utilities.getUuid());
  const expiresAt = new Date(Date.now() + MN_AUTH.SESSION_DAYS * 86400000).toISOString();
  PropertiesService.getScriptProperties().setProperty(MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token),
    JSON.stringify({userId:String(userId),expiresAt:expiresAt}));
  return {token:token,expiresAt:expiresAt};
}

function mnAuthReadSession_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const key = MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token);
  const raw = PropertiesService.getScriptProperties().getProperty(key);
  if (!raw) return null;
  let data;
  try { data = JSON.parse(raw); } catch (e) { return null; }
  if (!data.userId || !data.expiresAt || Date.parse(data.expiresAt) <= Date.now()) {
    PropertiesService.getScriptProperties().deleteProperty(key); return null;
  }
  return data;
}

function mnAuthDeleteSession_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(token)) return;
  PropertiesService.getScriptProperties().deleteProperty(MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token));
}

function mnAuthNormalizePhone_(value) {
  let phone = String(value || '').trim().replace(/[\s().-]/g,'');
  if (phone.indexOf('+84') === 0) phone = '0' + phone.slice(3);
  else if (phone.indexOf('84') === 0 && phone.length === 11) phone = '0' + phone.slice(2);
  return phone;
}
function mnAuthRandomSalt_() {
  return mnAuthSha256Hex_(Utilities.getUuid() + '|' + Utilities.getUuid());
}
function mnAuthPepper_() {
  const props = PropertiesService.getScriptProperties();
  let pepper = props.getProperty(MN_AUTH.PEPPER_PROPERTY);
  if (pepper) return pepper;
  return mnWithLock_(() => {
    pepper = props.getProperty(MN_AUTH.PEPPER_PROPERTY);
    if (!pepper) {
      pepper = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
      props.setProperty(MN_AUTH.PEPPER_PROPERTY, pepper);
    }
    return pepper;
  });
}

/** PBKDF2-HMAC-SHA256, one 32-byte output block. */
function mnAuthPasswordHash_(password, salt) {
  const key = Utilities.newBlob(String(password) + mnAuthPepper_()).getBytes();
  const block = Utilities.newBlob(String(salt)).getBytes().concat([0,0,0,1]);
  let u = Utilities.computeHmacSha256Signature(block, key);
  const result = u.map(b => b & 255);
  for (let i=1; i<MN_AUTH.PBKDF2_ITERATIONS; i++) {
    u = Utilities.computeHmacSha256Signature(u, key);
    for (let j=0; j<result.length; j++) result[j] ^= (u[j] & 255);
  }
  return result.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function mnAuthSha256Hex_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value))
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function mnAuthConstantTimeEqual_(a,b) {
  a=String(a || ''); b=String(b || '');
  let diff=a.length ^ b.length;
  const n=Math.max(a.length,b.length);
  for(let i=0;i<n;i++) diff |= (a.charCodeAt(i % (a.length || 1)) || 0) ^
    (b.charCodeAt(i % (b.length || 1)) || 0);
  return diff===0;
}
