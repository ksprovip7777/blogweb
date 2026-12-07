/**
 * MN_PPTANSAIGON – Minimal customer authentication (MVP).
 * Browser stores the opaque session value automatically; customers never handle it.
 * Passwords use PBKDF2-HMAC-SHA256 with per-user salt and a Script Properties pepper.
 * Sessions are stored server-side as hashes only and expire after 30 days.
 */
const MN_AUTH = Object.freeze({
  SESSION_DAYS: 30,
  SESSION_CACHE_TTL_SEC: 21600,
  PBKDF2_ITERATIONS: 10000,
  PEPPER_PROPERTY: 'MN_AUTH_PASSWORD_PEPPER_V1',
  SESSION_PREFIX: 'MN_AUTH_SESSION_',
  RATE_PREFIX: 'MN_AUTH_FAIL_',
  PRUNE_COOLDOWN_KEY: 'MN_AUTH_PRUNE_COOLDOWN_V1',
  PRUNE_COOLDOWN_SEC: 600,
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
  if (!cache || !phone) return false;
  const raw = cache.get(mnAuthRateKey_(scope, phone));
  if (!raw) return false;
  let state;
  try { state = JSON.parse(raw); } catch (_) { return false; }
  if (state && Number(state.count || 0) >= MN_AUTH.MAX_FAILED_ATTEMPTS &&
      Number(state.lockedUntil || 0) > Date.now()) {
    throw mnFail_('RATE_LIMITED', 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  }
  return true;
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
  const cache = mnAuthGetCache_();
  if (cache && cache.get(MN_AUTH.PRUNE_COOLDOWN_KEY)) return 0;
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
      if (cache) { try { cache.remove(k); } catch (_) {} }
      pruned++;
    }
  }
  if (cache) {
    try { cache.put(MN_AUTH.PRUNE_COOLDOWN_KEY, '1', MN_AUTH.PRUNE_COOLDOWN_SEC); } catch (_) {}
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

  const rawIdemKey = input.idempotency_key === undefined || input.idempotency_key === null
    ? '' : String(input.idempotency_key).trim();
  if (rawIdemKey) {
    mnAssert_(rawIdemKey.length >= 8 && rawIdemKey.length <= 128, 'idempotency_key phải dài từ 8 đến 128 ký tự.');
  }
  const requestHash = rawIdemKey
    ? mnAuthSha256Hex_(JSON.stringify({ phone: phone, fullName: fullName, email: email }))
    : '';
  const idemStorageKey = rawIdemKey ? ('REGISTER_CUST:' + mnAuthSha256Hex_(rawIdemKey)) : '';

  mnRegisterAllSchemas();
  const salt = mnAuthRandomSalt_(), hash = mnAuthPasswordHash_(password, salt);
  const created = MN_DB.withLock(() => {
    if (idemStorageKey) {
      const idem = MN_DB.idempotencyGet_(idemStorageKey);
      if (idem && idem.result) {
        mnAssert_(idem.result.requestHash === requestHash,
          'idempotency_key đã được dùng cho yêu cầu đăng ký khác.', 'CONFLICT');
        return { userId: idem.result.userId, customerId: idem.result.customerId, replayed: true };
      }
    }
    const users = MN_DB.all('Users');
    const existing = users.find(u => mnAuthNormalizePhone_(u.phone || u.username) === phone);
    mnAssert_(!existing, 'Số điện thoại này đã có tài khoản. Vui lòng đăng nhập.', 'CONFLICT');
    const duplicateEmail = email && users.find(u => String(u.email || '').trim().toLowerCase() === email);
    mnAssert_(!duplicateEmail, 'Email đã được sử dụng bởi tài khoản khác.', 'CONFLICT');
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
    if (idemStorageKey) {
      MN_DB.idempotencyPut_(idemStorageKey, { requestHash, userId, customerId });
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
  const hasFailureState = mnAuthCheckRateLimit_('STAFF', phone);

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

  if (hasFailureState) mnAuthClearLoginFailures_('STAFF', phone);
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
  const hasFailureState = mnAuthCheckRateLimit_('CUSTOMER', phone);
  mnRegisterAllSchemas();
  const user = MN_DB.all('Users').find(u =>
      String(u.user_id) !== 'MN_GUEST_WEB_ACTOR' &&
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
  if (hasFailureState) mnAuthClearLoginFailures_('CUSTOMER', phone);
  const custRole = mnAuthzAssertCustomerRoleCatalogReady_();
  const hasActiveCustRole = MN_DB.all('UserRoles').some(row =>
    String(row.user_id) === String(user.user_id) &&
    String(row.role_id) === String(custRole.role_id) &&
    String(row.status) === 'ACTIVE' && !row.revoked_at
  );
  if (!hasActiveCustRole) {
    mnAuthzEnsureCustomerRole_(user.user_id);
  }
  const now = mnNow_();
  MN_DB.update('Users', user.user_id, {last_login_at:now}, null, 'Customer login');
  const session = mnAuthCreateSession_(user.user_id);
  return {success:true,message:'Đăng nhập thành công.',sessionToken:session.token,
    expiresAt:session.expiresAt,user:{
      userId:user.user_id,customerId:customer.customer_id,
      customerCode:customer.customer_code||'',customerType:customer.customer_type||'RETAIL',
      tierCode:customer.tier_code||'',tierApprovedAt:customer.tier_approved_at||'',
      totalEligiblePurchase:Number(customer.total_eligible_purchase||0),
      taxCode:customer.tax_code||'',companyName:customer.company_name||'',
      fullName:user.full_name,phone:user.phone,email:user.email||'',userType:'CUSTOMER',
      phoneVerifiedAt:user.phone_verified_at||'',emailVerifiedAt:user.email_verified_at||'',
      lastLoginAt:now,createdAt:user.created_at||''
    }};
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
    return {success:true,authenticated:true,user:{
      userId:user.user_id,customerId:customer.customer_id,
      customerCode:customer.customer_code||'',customerType:customer.customer_type||'RETAIL',
      tierCode:customer.tier_code||'',tierApprovedAt:customer.tier_approved_at||'',
      totalEligiblePurchase:Number(customer.total_eligible_purchase||0),
      taxCode:customer.tax_code||'',companyName:customer.company_name||'',
      fullName:user.full_name,phone:user.phone,email:user.email||'',userType:'CUSTOMER',
      phoneVerifiedAt:user.phone_verified_at||'',emailVerifiedAt:user.email_verified_at||'',
      lastLoginAt:user.last_login_at||'',createdAt:user.created_at||''
    }};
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

  const rawIdemKey=input.idempotency_key===undefined||input.idempotency_key===null
    ?'':String(input.idempotency_key).trim();
  if(rawIdemKey) {
    mnAssert_(rawIdemKey.length>=8&&rawIdemKey.length<=128,'idempotency_key phải dài từ 8 đến 128 ký tự.');
  }
  const requestHash=rawIdemKey
    ?mnAuthSha256Hex_(JSON.stringify({phone:phone,fullName:fullName,email:email,roleCodes:roleCodes.slice().sort()}))
    :'';
  const idemStorageKey=rawIdemKey?('CREATE_STAFF:'+mnAuthSha256Hex_(rawIdemKey)):'';

  const salt=mnAuthRandomSalt_();
  const passwordHash=mnAuthPasswordHash_(password,salt);

  mnRegisterAllSchemas();
  return MN_DB.withLock(()=>{
    if(idemStorageKey) {
      const idem=MN_DB.idempotencyGet_(idemStorageKey);
      if(idem&&idem.result) {
        mnAssert_(idem.result.requestHash===requestHash,
          'idempotency_key đã được sử dụng cho yêu cầu tạo nhân viên khác.','CONFLICT');
        const replayed=Object.assign({},idem.result,{replayed:true});
        delete replayed.requestHash;
        return replayed;
      }
    }

    const users=MN_DB.all('Users');
    mnAssert_(!users.some(row=>
      mnAuthNormalizePhone_(row.phone||row.username)===phone
    ),'Số điện thoại đã được đăng ký.','CONFLICT');
    mnAssert_(!email||!users.some(row=>
      String(row.email||'').trim().toLowerCase()===email
    ),'Email đã được sử dụng bởi tài khoản khác.','CONFLICT');

    const roles=MN_DB.all('Roles');
    const selected=roleCodes.map(code=>{
      const role=roles.find(row=>String(row.role_code)===code&&String(row.status)==='ACTIVE');
      mnAssert_(role,'Vai trò không tồn tại hoặc không hoạt động: '+code);
      return role;
    });

    const userId=mnId_(),now=mnNow_();
    MN_DB.insertUnlocked_('Users',{
      user_id:userId,username:phone,phone:phone,email:email,
      password_hash:passwordHash,password_salt:salt,
      user_type:'STAFF',full_name:fullName,avatar_url:'',
      phone_verified_at:'',email_verified_at:'',last_login_at:'',
      status:'ACTIVE',created_at:now,created_by:principal.userId,
      updated_at:now,updated_by:principal.userId
    },principal.userId);

    const assigned=[];
    try {
      const roleRows=selected.map(role=>{
        assigned.push(String(role.role_code));
        return {
          user_role_id:mnId_(),user_id:userId,role_id:role.role_id,
          assigned_at:now,assigned_by:principal.userId,
          revoked_at:'',revoked_by:'',status:'ACTIVE'
        };
      });
      MN_DB.batchInsertUnlocked_('UserRoles',roleRows,principal.userId);
    } catch(childError) {
      try {
        MN_DB.updateUnlocked_('Users',userId,{
          status:'DISABLED',username:'FAILED_'+userId,phone:'',email:''
        },principal.userId,'Compensate failed staff creation');
      } catch(_) {}
      throw childError;
    }

    const out={success:true,userId:userId,userType:'STAFF',phone:phone,
      fullName:fullName,email:email,roleCodes:assigned};
    if(idemStorageKey) {
      MN_DB.idempotencyPut_(idemStorageKey,Object.assign({requestHash:requestHash},out));
    }
    return out;
  });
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
  const key = MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token);
  const serialized = JSON.stringify({userId:String(userId),expiresAt:expiresAt});
  PropertiesService.getScriptProperties().setProperty(key, serialized);
  const cache = mnAuthGetCache_();
  if (cache) { try { cache.put(key, serialized, MN_AUTH.SESSION_CACHE_TTL_SEC); } catch (_) {} }
  return {token:token,expiresAt:expiresAt};
}

function mnAuthReadSession_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const key = MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token);
  const cache = mnAuthGetCache_();
  let raw = null;
  let fromCache = false;
  if (cache) {
    try {
      raw = cache.get(key);
      fromCache = !!raw;
    } catch (_) {}
  }
  if (!raw) raw = PropertiesService.getScriptProperties().getProperty(key);
  if (!raw) return null;
  let data;
  try { data = JSON.parse(raw); } catch (e) { return null; }
  const expMs = data && data.expiresAt ? Date.parse(data.expiresAt) : NaN;
  if (!data || !data.userId || !Number.isFinite(expMs) || expMs <= Date.now()) {
    PropertiesService.getScriptProperties().deleteProperty(key);
    if (cache) { try { cache.remove(key); } catch (_) {} }
    return null;
  }
  if (cache && !fromCache) {
    const ttl = Math.max(1, Math.min(MN_AUTH.SESSION_CACHE_TTL_SEC, Math.floor((expMs - Date.now()) / 1000)));
    try { cache.put(key, raw, ttl); } catch (_) {}
  }
  return data;
}

function mnAuthDeleteSession_(token) {
  token = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(token)) return;
  const key = MN_AUTH.SESSION_PREFIX + mnAuthSha256Hex_(token);
  PropertiesService.getScriptProperties().deleteProperty(key);
  const cache = mnAuthGetCache_();
  if (cache) { try { cache.remove(key); } catch (_) {} }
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
let MN_AUTH_PEPPER_MEMO_ = '';
let MN_AUTH_PEPPER_DB_ID_ = '';

function mnAuthPepper_() {
  let dbId = '';
  try { dbId = typeof mnDbId_ === 'function' ? String(mnDbId_() || '') : ''; } catch (_) { dbId = ''; }
  if (MN_AUTH_PEPPER_MEMO_ && MN_AUTH_PEPPER_DB_ID_ === dbId) return MN_AUTH_PEPPER_MEMO_;
  const props = PropertiesService.getScriptProperties();
  let pepper = props.getProperty(MN_AUTH.PEPPER_PROPERTY);
  if (!pepper) {
    pepper = mnWithLock_(() => {
      let existing = props.getProperty(MN_AUTH.PEPPER_PROPERTY);
      if (!existing) {
        existing = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
        props.setProperty(MN_AUTH.PEPPER_PROPERTY, existing);
      }
      return existing;
    });
  }
  MN_AUTH_PEPPER_MEMO_ = pepper;
  MN_AUTH_PEPPER_DB_ID_ = dbId;
  return pepper;
}

const MN_SHA256_K_ = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);

function mnSha256Compress_(state, blockBytes, offset, w) {
  for (let i = 0; i < 16; i++) {
    const j = offset + (i << 2);
    w[i] = ((blockBytes[j] << 24) | (blockBytes[j + 1] << 16) | (blockBytes[j + 2] << 8) | blockBytes[j + 3]) >>> 0;
  }
  for (let i = 16; i < 64; i++) {
    const w15 = w[i - 15], w2 = w[i - 2];
    const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
    const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
  }
  let a = state[0], b = state[1], c = state[2], d = state[3];
  let e = state[4], f = state[5], g = state[6], h = state[7];
  const K = MN_SHA256_K_;
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0;
    d = c; c = b; b = a; a = (t1 + t2) >>> 0;
  }
  state[0] = (state[0] + a) >>> 0; state[1] = (state[1] + b) >>> 0;
  state[2] = (state[2] + c) >>> 0; state[3] = (state[3] + d) >>> 0;
  state[4] = (state[4] + e) >>> 0; state[5] = (state[5] + f) >>> 0;
  state[6] = (state[6] + g) >>> 0; state[7] = (state[7] + h) >>> 0;
}

function mnSha256Bytes_(bytes, initState, extraPrefixBytes, w) {
  const state = new Uint32Array(initState || [
    0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
    0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
  ]);
  const work = w || new Uint32Array(64);
  const len = bytes.length;
  const totalBitsHi = Math.floor(((len + (extraPrefixBytes || 0)) * 8) / 0x100000000);
  const totalBitsLo = ((len + (extraPrefixBytes || 0)) * 8) >>> 0;
  const paddedLen = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes, 0);
  buf[len] = 0x80;
  buf[paddedLen - 8] = (totalBitsHi >>> 24) & 255;
  buf[paddedLen - 7] = (totalBitsHi >>> 16) & 255;
  buf[paddedLen - 6] = (totalBitsHi >>> 8) & 255;
  buf[paddedLen - 5] = totalBitsHi & 255;
  buf[paddedLen - 4] = (totalBitsLo >>> 24) & 255;
  buf[paddedLen - 3] = (totalBitsLo >>> 16) & 255;
  buf[paddedLen - 2] = (totalBitsLo >>> 8) & 255;
  buf[paddedLen - 1] = totalBitsLo & 255;
  for (let off = 0; off < paddedLen; off += 64) {
    mnSha256Compress_(state, buf, off, work);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const v = state[i];
    out[i << 2] = (v >>> 24) & 255;
    out[(i << 2) + 1] = (v >>> 16) & 255;
    out[(i << 2) + 2] = (v >>> 8) & 255;
    out[(i << 2) + 3] = v & 255;
  }
  return out;
}

function mnUtf8Bytes_(str) {
  const signed = Utilities.newBlob(String(str)).getBytes();
  const out = new Uint8Array(signed.length);
  for (let i = 0; i < signed.length; i++) out[i] = signed[i] & 255;
  return out;
}

/**
 * Pure-JS V8 PBKDF2-HMAC-SHA256 (10,000 iterations, one 32-byte block).
 * Bit-for-bit identical to RFC 2898 / Utilities.computeHmacSha256Signature loop,
 * while avoiding 10,000 V8-to-Java GAS bridge calls (~20ms vs ~15,000ms).
 */
function mnAuthPasswordHash_(password, salt) {
  const w = new Uint32Array(64);
  let keyBytes = mnUtf8Bytes_(String(password) + mnAuthPepper_());
  if (keyBytes.length > 64) keyBytes = mnSha256Bytes_(keyBytes, null, 0, w);

  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const kb = i < keyBytes.length ? keyBytes[i] : 0;
    ipad[i] = kb ^ 0x36;
    opad[i] = kb ^ 0x5c;
  }

  const ipadState = new Uint32Array([
    0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
    0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
  ]);
  const opadState = new Uint32Array(ipadState);
  mnSha256Compress_(ipadState, ipad, 0, w);
  mnSha256Compress_(opadState, opad, 0, w);

  const saltBytes = mnUtf8Bytes_(String(salt));
  const block0 = new Uint8Array(saltBytes.length + 4);
  block0.set(saltBytes, 0);
  block0[saltBytes.length + 3] = 1;

  // U1 = HMAC(key, salt || INT(1))
  let u = mnSha256Bytes_(mnSha256Bytes_(block0, ipadState, 64, w), opadState, 64, w);
  const result = new Uint8Array(u);

  // Reusable 64-byte padded buffer for 32-byte message blocks (64 + 32 = 96 bytes = 768 bits = 0x300)
  const msgBlock = new Uint8Array(64);
  msgBlock[32] = 0x80;
  msgBlock[62] = 0x03;
  msgBlock[63] = 0x00;
  const st = new Uint32Array(8);

  for (let iter = 1; iter < MN_AUTH.PBKDF2_ITERATIONS; iter++) {
    // Inner hash: SHA256(ipad || u)
    msgBlock.set(u, 0);
    st.set(ipadState);
    mnSha256Compress_(st, msgBlock, 0, w);
    for (let i = 0; i < 8; i++) {
      const v = st[i];
      msgBlock[i << 2] = (v >>> 24) & 255;
      msgBlock[(i << 2) + 1] = (v >>> 16) & 255;
      msgBlock[(i << 2) + 2] = (v >>> 8) & 255;
      msgBlock[(i << 2) + 3] = v & 255;
    }
    // Outer hash: SHA256(opad || inner)
    st.set(opadState);
    mnSha256Compress_(st, msgBlock, 0, w);
    for (let i = 0; i < 8; i++) {
      const v = st[i];
      const o = i << 2;
      const b0 = (v >>> 24) & 255;
      const b1 = (v >>> 16) & 255;
      const b2 = (v >>> 8) & 255;
      const b3 = v & 255;
      u[o] = b0; u[o + 1] = b1; u[o + 2] = b2; u[o + 3] = b3;
      result[o] ^= b0; result[o + 1] ^= b1; result[o + 2] ^= b2; result[o + 3] ^= b3;
    }
  }

  let hex = '';
  for (let i = 0; i < 32; i++) {
    hex += (result[i] < 16 ? '0' : '') + result[i].toString(16);
  }
  return hex;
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

/** Admin-only staff directory read; never returns password_hash or password_salt. */
function mnAuthListStaff_(filters, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'USER.READ');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được xem danh sách nhân sự.');
  filters = filters || {};
  const query = String(filters.query || '').trim().toLocaleLowerCase('vi');
  const statusFilter = String(filters.status || '').trim().toUpperCase();
  const roleFilter = String(filters.roleCode || '').trim().toUpperCase();
  const catalog = mnAuthzLoadCatalog_();

  const rolesByUser = {};
  MN_DB.all('UserRoles').forEach(ur => {
    if (String(ur.status) !== 'ACTIVE' || ur.revoked_at) return;
    const role = catalog.roleById[String(ur.role_id)];
    if (!role) return;
    const uid = String(ur.user_id);
    if (!rolesByUser[uid]) rolesByUser[uid] = [];
    if (!rolesByUser[uid].includes(role.role_code)) rolesByUser[uid].push(role.role_code);
  });

  const rows = MN_DB.all('Users').filter(u =>
    ['ADMIN', 'STAFF'].includes(String(u.user_type))
  ).map(u => {
    const uid = String(u.user_id);
    return {
      userId: uid,
      username: String(u.username || ''),
      phone: String(u.phone || ''),
      email: String(u.email || ''),
      userType: String(u.user_type || ''),
      fullName: String(u.full_name || ''),
      status: String(u.status || ''),
      roleCodes: rolesByUser[uid] || [],
      lastLoginAt: String(u.last_login_at || ''),
      createdAt: String(u.created_at || ''),
      updatedAt: String(u.updated_at || '')
    };
  }).filter(item => {
    if (statusFilter && item.status !== statusFilter) return false;
    if (roleFilter && !item.roleCodes.includes(roleFilter)) return false;
    if (query) {
      const hay = [item.fullName, item.phone, item.email, item.username, item.userId].join(' ').toLocaleLowerCase('vi');
      if (!hay.includes(query)) return false;
    }
    return true;
  }).sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0) ||
    a.fullName.localeCompare(b.fullName, 'vi'));

  return { success: true, total: rows.length, items: rows };
}

/** Admin-only update of staff/admin display profile & contact details. */
function mnAuthUpdateStaff_(userId, changes, reason, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'USER.UPDATE');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được cập nhật tài khoản nhân sự.');
  mnAssert_(String(reason || '').trim(), 'Bắt buộc ghi lý do cập nhật tài khoản.');
  changes = changes || {};
  const allowed = ['full_name', 'phone', 'email'];
  Object.keys(changes).forEach(k => mnAssert_(allowed.includes(k), 'Không được phép cập nhật trường Users.' + k));

  return MN_DB.withLock(() => {
    const target = MN_DB.byId('Users', userId);
    mnAssert_(target && ['ADMIN', 'STAFF'].includes(String(target.user_type)),
      'Không tìm thấy tài khoản nhân sự cần cập nhật.', 'NOT_FOUND');

    const users = MN_DB.all('Users');
    const patch = {};

    if (changes.full_name !== undefined) {
      const name = String(changes.full_name || '').trim();
      mnAssert_(name.length >= 2 && name.length <= 120, 'Họ tên phải từ 2 đến 120 ký tự.');
      patch.full_name = name;
    }
    if (changes.phone !== undefined) {
      const phone = mnAuthNormalizePhone_(changes.phone);
      mnAssert_(phone.length >= 9 && phone.length <= 15 && /^\+?[0-9]+$/.test(phone),
        'Số điện thoại chưa hợp lệ.');
      const dupPhone = users.find(row =>
        String(row.user_id) !== String(userId) &&
        mnAuthNormalizePhone_(row.phone || row.username) === phone
      );
      mnAssert_(!dupPhone, 'Số điện thoại đã được đăng ký bởi tài khoản khác.', 'CONFLICT');
      patch.phone = phone;
      patch.username = phone;
    }
    if (changes.email !== undefined) {
      const email = String(changes.email || '').trim().toLowerCase();
      mnAssert_(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Email không hợp lệ.');
      const dupEmail = email && users.find(row =>
        String(row.user_id) !== String(userId) &&
        String(row.email || '').trim().toLowerCase() === email
      );
      mnAssert_(!dupEmail, 'Email đã được sử dụng bởi tài khoản khác.', 'CONFLICT');
      patch.email = email;
    }

    mnAssert_(Object.keys(patch).length > 0, 'Không có thông tin cần cập nhật.');
    const updated = MN_DB.updateUnlocked_('Users', userId, patch, principal.userId, String(reason).trim()).data;
    return {
      success: true,
      user: {
        userId: updated.user_id,
        fullName: updated.full_name,
        phone: updated.phone,
        email: updated.email || '',
        userType: updated.user_type,
        status: updated.status
      }
    };
  });
}

/** Admin-only status toggle (ACTIVE / LOCKED / DISABLED); protects against self-lockout and last-admin lockout. */
function mnAuthSetStaffStatus_(userId, nextStatus, reason, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'USER.DISABLE');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được thay đổi trạng thái tài khoản.');
  nextStatus = String(nextStatus || '').trim().toUpperCase();
  mnAssert_(['ACTIVE', 'LOCKED', 'DISABLED'].includes(nextStatus), 'Trạng thái tài khoản không hợp lệ.');
  mnAssert_(String(reason || '').trim(), 'Bắt buộc ghi lý do thay đổi trạng thái tài khoản.');

  return MN_DB.withLock(() => {
    const target = MN_DB.byId('Users', userId);
    mnAssert_(target && ['ADMIN', 'STAFF'].includes(String(target.user_type)),
      'Không tìm thấy tài khoản nhân sự.', 'NOT_FOUND');
    if (String(target.status) === nextStatus) {
      return { success: true, unchanged: true, userId: String(userId), status: nextStatus };
    }
    if (nextStatus !== 'ACTIVE') {
      mnAssert_(String(userId) !== String(principal.userId),
        'Không thể tự khóa hoặc vô hiệu hóa tài khoản đang đăng nhập.', 'CONFLICT');
      const activeAdmins = MN_DB.all('Users').filter(u =>
        String(u.user_type) === 'ADMIN' && String(u.status) === 'ACTIVE' && String(u.user_id) !== String(userId)
      );
      if (String(target.user_type) === 'ADMIN') {
        mnAssert_(activeAdmins.length > 0, 'Không thể khóa tài khoản ADMIN hoạt động cuối cùng.', 'CONFLICT');
      }
    }
    MN_DB.updateUnlocked_('Users', userId, { status: nextStatus }, principal.userId, String(reason).trim());
    return { success: true, userId: String(userId), status: nextStatus };
  });
}

function mnAuthChangePassword_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  input = input || {};
  const currentPassword = String(input.currentPassword || input.current_password || '');
  const newPassword = String(input.newPassword || input.new_password || '');
  mnAssert_(currentPassword.length > 0, 'Vui lòng nhập mật khẩu hiện tại.');
  const minLen = principal.userType === 'CUSTOMER' ? 8 : 12;
  mnAssert_(newPassword.length >= minLen && newPassword.length <= 128,
    'Mật khẩu mới phải dài từ ' + minLen + ' đến 128 ký tự.');
  mnAssert_(newPassword !== currentPassword, 'Mật khẩu mới phải khác mật khẩu hiện tại.');

  return MN_DB.withLock(() => {
    const user = MN_DB.byId('Users', principal.userId);
    mnAssert_(user && String(user.status) === 'ACTIVE', 'Tài khoản không hoạt động.', 'UNAUTHORIZED');
    const expected = String(user.password_hash || '');
    const actual = mnAuthPasswordHash_(currentPassword, String(user.password_salt || ''));
    mnAssert_(mnAuthConstantTimeEqual_(actual, expected), 'Mật khẩu hiện tại không đúng.', 'UNAUTHORIZED');
    const nextSalt = mnAuthRandomSalt_();
    const nextHash = mnAuthPasswordHash_(newPassword, nextSalt);
    MN_DB.updateUnlocked_('Users', principal.userId, {
      password_hash: nextHash,
      password_salt: nextSalt,
      updated_at: mnNow_(),
      updated_by: principal.userId
    }, principal.userId, 'User changed own password');
    return { success: true, userId: String(principal.userId), changedAt: mnNow_() };
  });
}
