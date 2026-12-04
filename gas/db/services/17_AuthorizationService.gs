/**
 * MN_PPTANSAIGON – centralized authorization primitives (Backend 2 only).
 *
 * This module deliberately does not seed roles or permissions and does not
 * expose routes. All grants must be provisioned/reviewed explicitly.
 * Authentication establishes the principal; this module enforces RBAC and
 * record scope as two separate checks. Never pass a client-supplied actor ID.
 */

const MN_AUTHZ_CATALOG_CACHE_TTL_SEC = 300;

function mnAuthzCatalogCacheKey_() {
  return 'MN_AUTHZ_CATALOG_V1_' + (typeof mnDbId_ === 'function' ? mnDbId_() : 'DEFAULT');
}

function mnAuthzInvalidateCatalogCache_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      CacheService.getScriptCache().remove(mnAuthzCatalogCacheKey_());
    }
  } catch (e) {}
}

/**
 * Load active Roles, Permissions, and RolePermissions with 5-minute ScriptCache
 * backing (automatically invalidated on seed or writes to those 3 catalog tables).
 * Users, Customers, and UserRoles remain uncached so account/role revocations
 * take effect immediately.
 */
function mnAuthzLoadCatalog_() {
  const key = mnAuthzCatalogCacheKey_();
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const raw = CacheService.getScriptCache().get(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.roleById && parsed.permsByRoleId) return parsed;
      }
    }
  } catch (e) {}

  const roleById = {};
  MN_DB.all('Roles').forEach(row => {
    if (String(row.status) === 'ACTIVE') {
      roleById[String(row.role_id)] = {
        role_id: String(row.role_id),
        role_code: String(row.role_code)
      };
    }
  });

  const permCodeById = {};
  MN_DB.all('Permissions').forEach(row => {
    if (String(row.status) === 'ACTIVE') {
      permCodeById[String(row.permission_id)] = String(row.permission_code);
    }
  });

  const permsByRoleId = {};
  MN_DB.all('RolePermissions').forEach(row => {
    if (String(row.status) !== 'ACTIVE') return;
    const rid = String(row.role_id);
    const pcode = permCodeById[String(row.permission_id)];
    if (!roleById[rid] || !pcode) return;
    if (!permsByRoleId[rid]) permsByRoleId[rid] = [];
    permsByRoleId[rid].push(pcode);
  });

  const catalog = { roleById: roleById, permsByRoleId: permsByRoleId };
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const serialized = JSON.stringify(catalog);
      if (serialized.length < 95000) {
        CacheService.getScriptCache().put(key, serialized, MN_AUTHZ_CATALOG_CACHE_TTL_SEC);
      }
    }
  } catch (e) {}
  return catalog;
}

function mnAuthzResolvePrincipal_(sessionToken) {
  const session = mnAuthReadSession_(sessionToken);
  if (!session) return null;

  const user = MN_DB.byId('Users', session.userId);
  if (!user || String(user.status) !== 'ACTIVE') {
    mnAuthDeleteSession_(sessionToken);
    return null;
  }

  let customer = null;
  if (String(user.user_type) === 'CUSTOMER') {
    customer = MN_DB.all('Customers').find(row =>
      String(row.user_id) === String(user.user_id) && String(row.status) === 'ACTIVE'
    ) || null;
    if (!customer) {
      mnAuthDeleteSession_(sessionToken);
      return null;
    }
  }

  const activeAssignments = MN_DB.all('UserRoles').filter(row =>
    String(row.user_id) === String(user.user_id) && String(row.status) === 'ACTIVE' &&
    !row.revoked_at
  );
  const catalog = mnAuthzLoadCatalog_();

  const roles = activeAssignments
    .map(row => catalog.roleById[String(row.role_id)])
    .filter(Boolean);
  const roleIds = roles.map(row => String(row.role_id));
  const roleCodes = roles.map(row => String(row.role_code));

  const permissions = [];
  roleIds.forEach(rid => {
    const list = catalog.permsByRoleId[rid] || [];
    for (let i = 0; i < list.length; i++) permissions.push(list[i]);
  });

  return Object.freeze({
    userId: String(user.user_id),
    userType: String(user.user_type),
    fullName: String(user.full_name || ''),
    customerId: customer ? String(customer.customer_id) : '',
    roleIds: Object.freeze(roleIds),
    roleCodes: Object.freeze(Array.from(new Set(roleCodes))),
    permissionCodes: Object.freeze(Array.from(new Set(permissions))),
    authenticatedAt: new Date().toISOString()
  });
}

function mnAuthzGetUserActiveRoleCodes_(userId) {
  const activeAssignments = MN_DB.all('UserRoles').filter(row =>
    String(row.user_id) === String(userId) && String(row.status) === 'ACTIVE' &&
    !row.revoked_at
  );
  if (!activeAssignments.length) return [];
  const catalog = mnAuthzLoadCatalog_();
  return Array.from(new Set(
    activeAssignments
      .map(row => catalog.roleById[String(row.role_id)])
      .filter(Boolean)
      .map(row => String(row.role_code))
  ));
}

function mnAuthzRequirePrincipal_(principal) {
  mnAssert_(principal && principal.userId, 'Yêu cầu đăng nhập hợp lệ.', 'UNAUTHORIZED');
  return principal;
}

function mnAuthzHasRole_(principal, roleCode) {
  return !!principal && Array.isArray(principal.roleCodes) &&
    principal.roleCodes.includes(String(roleCode));
}

function mnAuthzHasPermission_(principal, permissionCode) {
  return !!principal && Array.isArray(principal.permissionCodes) &&
    principal.permissionCodes.includes(String(permissionCode));
}

function mnAuthzRequireRole_(principal, roleCode) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzHasRole_(principal, roleCode), 'Bạn không có vai trò được phép thực hiện thao tác này.', 'FORBIDDEN');
  return principal;
}

function mnAuthzRequirePermission_(principal, permissionCode) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzHasPermission_(principal, permissionCode),
    'Bạn không có quyền thực hiện thao tác này.', 'FORBIDDEN');
  return principal;
}

/**
 * Customer scope is intentionally narrow:
 * - ADMIN: all customer records.
 * - SALES: only customers with a current assignment to this Sales user.
 * - CUSTOMER: only the linked customer profile.
 * Operational/finance roles do not gain general CRM access from their role.
 */
function mnAuthzCanAccessCustomer_(principal, customerId) {
  if (!principal || !customerId) return false;
  if (mnAuthzHasRole_(principal, 'ADMIN')) return true;

  if (principal.userType === 'CUSTOMER') {
    return String(principal.customerId) === String(customerId);
  }

  if (mnAuthzHasRole_(principal, 'SALES')) {
    return MN_DB.all('SalesAssignments').some(row =>
      String(row.customer_id) === String(customerId) &&
      String(row.sales_user_id) === String(principal.userId) &&
      row.is_current === true
    );
  }
  return false;
}

function mnAuthzRequireCustomerScope_(principal, customerId) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzCanAccessCustomer_(principal, customerId),
    'Bạn không được phép truy cập hồ sơ khách hàng này.', 'FORBIDDEN');
  return true;
}

/**
 * Order scope:
 * - ADMIN: all orders.
 * - CUSTOMER: own customer orders only.
 * - SALES: assigned order owner or current customer assignment.
 * - WAREHOUSE_DISPATCH: operational order scope for fulfillment.
 * Permission must still be checked separately for the requested operation.
 */
function mnAuthzCanAccessOrder_(principal, orderId) {
  if (!principal || !orderId) return false;
  const order = MN_DB.byId('SalesOrders', orderId);
  if (!order) return false;

  if (mnAuthzHasRole_(principal, 'ADMIN')) return true;
  if (principal.userType === 'CUSTOMER') {
    return String(order.customer_id) === String(principal.customerId);
  }
  if (mnAuthzHasRole_(principal, 'SALES')) {
    if (String(order.sales_user_id || '') === String(principal.userId)) return true;
    return mnAuthzCanAccessCustomer_(principal, order.customer_id);
  }
  return mnAuthzHasRole_(principal, 'WAREHOUSE_DISPATCH');
}

function mnAuthzRequireOrderScope_(principal, orderId) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzCanAccessOrder_(principal, orderId),
    'Bạn không được phép truy cập đơn hàng này.', 'FORBIDDEN');
  return true;
}

/**
 * Shipment scope:
 * - ADMIN and WAREHOUSE_DISPATCH: all shipments in this single-NPP workspace.
 * - DRIVER: only shipments assigned to the authenticated driver.
 * Other roles must not gain shipment access through a broad customer scope.
 */
function mnAuthzCanAccessShipment_(principal, shipmentId) {
  if (!principal || !shipmentId) return false;
  const shipment = MN_DB.byId('Shipments', shipmentId);
  if (!shipment) return false;
  if (mnAuthzHasRole_(principal, 'ADMIN') ||
      mnAuthzHasRole_(principal, 'WAREHOUSE_DISPATCH')) return true;
  if (mnAuthzHasRole_(principal, 'DRIVER')) {
    return String(shipment.driver_user_id) === String(principal.userId);
  }
  return false;
}

function mnAuthzRequireShipmentScope_(principal, shipmentId) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzCanAccessShipment_(principal, shipmentId),
    'Bạn không được phép truy cập chuyến giao này.', 'FORBIDDEN');
  return true;
}

/**
 * Helper for API handlers: resolve a trusted principal, then require the
 * declared permission. Record-scope checks remain explicit in each handler.
 */
function mnAuthzRequireRequest_(body, permissionCode) {
  body = body || {};
  const principal = mnAuthzResolvePrincipal_(body.sessionToken);
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, permissionCode);
  return principal;
}


/**
 * Customer accounts receive only the baseline CUSTOMER role.
 * Missing assignment may be repaired; an explicit revoked assignment is never
 * silently restored. Authorization catalogue must be seeded before registration.
 */

function mnAuthzAssertCustomerRoleCatalogReady_() {
  const role=MN_DB.all('Roles').find(row=>
    String(row.role_code)==='CUSTOMER' && String(row.status)==='ACTIVE'
  );
  mnAssert_(role,'Danh mục phân quyền chưa được khởi tạo. Admin cần chạy mnSeedAuthorizationCatalog_().');
  const permissionIds=MN_DB.all('RolePermissions').filter(row=>
    String(row.role_id)===String(role.role_id) && String(row.status)==='ACTIVE'
  ).map(row=>String(row.permission_id));
  const granted=MN_DB.all('Permissions').filter(row=>
    permissionIds.includes(String(row.permission_id)) && String(row.status)==='ACTIVE'
  ).map(row=>String(row.permission_code));
  const required=['PRODUCT.READ','PRICE.READ','ORDER.CREATE','LOYALTY.READ_OWN'];
  mnAssert_(required.every(code=>granted.includes(code)),
    'Vai trò CUSTOMER thiếu quyền nền tảng; Admin cần kiểm tra seed phân quyền.');
  return role;
}

function mnAuthzEnsureCustomerRoleUnlocked_(userId) {
  const user=MN_DB.byId('Users',userId);
  mnAssert_(user && String(user.user_type)==='CUSTOMER' && String(user.status)==='ACTIVE',
    'Tài khoản khách hàng không hợp lệ.');
  const customer=MN_DB.all('Customers').find(row=>
    String(row.user_id)===String(userId) && String(row.status)==='ACTIVE'
  );
  mnAssert_(customer,'Tài khoản chưa có hồ sơ khách hàng hoạt động.');
  const role=mnAuthzAssertCustomerRoleCatalogReady_();
  const assignments=MN_DB.all('UserRoles').filter(row=>
    String(row.user_id)===String(userId) && String(row.role_id)===String(role.role_id)
  );
  if (assignments.some(row=>String(row.status)==='ACTIVE' && !row.revoked_at)) {
    return {success:true,unchanged:true,roleCode:'CUSTOMER'};
  }
  mnAssert_(!assignments.some(row=>String(row.status)==='REVOKED' || row.revoked_at),
    'Vai trò CUSTOMER đã bị thu hồi; cần Admin xem xét cấp lại.', 'FORBIDDEN');
  MN_DB.insertUnlocked_('UserRoles',{
    user_role_id:mnId_(),user_id:String(userId),role_id:String(role.role_id),
    assigned_at:mnNow_(),assigned_by:'',revoked_at:'',revoked_by:'',status:'ACTIVE'
  },null);
  return {success:true,assigned:true,roleCode:'CUSTOMER'};
}

function mnAuthzEnsureCustomerRole_(userId) {
  return MN_DB.withLock(() => mnAuthzEnsureCustomerRoleUnlocked_(userId));
}

/** Admin-controlled staff/customer role assignment; never trusts client role IDs. */
function mnAuthzAssignRoleToUser_(userId,roleCode,reason,principal) {
  mnAuthzRequirePermission_(principal,'ROLE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được phân vai trò.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do phân quyền.');
  const user=MN_DB.byId('Users',userId);
  const role=MN_DB.all('Roles').find(row=>
    String(row.role_code)===String(roleCode) && String(row.status)==='ACTIVE'
  );
  mnAssert_(user && String(user.status)==='ACTIVE','Người dùng không hoạt động.');
  mnAssert_(role,'Vai trò không tồn tại hoặc không hoạt động.');
  if (String(user.user_type)==='CUSTOMER') {
    mnAssert_(String(role.role_code)==='CUSTOMER','Không được gán vai trò nhân viên cho tài khoản khách hàng.');
  } else {
    mnAssert_(String(role.role_code)!=='CUSTOMER','Không được gán vai trò CUSTOMER cho tài khoản nhân viên.');
  }
  const active=MN_DB.all('UserRoles').find(row=>
    String(row.user_id)===String(userId) && String(row.role_id)===String(role.role_id) &&
    String(row.status)==='ACTIVE' && !row.revoked_at
  );
  if (active) return {success:true,unchanged:true,userRoleId:active.user_role_id};
  const result=MN_DB.insert('UserRoles',{
    user_role_id:mnId_(),user_id:String(userId),role_id:String(role.role_id),
    assigned_at:mnNow_(),assigned_by:principal.userId,
    revoked_at:'',revoked_by:'',status:'ACTIVE'
  },principal.userId);
  return {success:true,userRoleId:result.id,roleCode:String(roleCode)};
}

function mnAuthzRevokeRoleFromUser_(userId,roleCode,reason,principal) {
  mnAuthzRequirePermission_(principal,'ROLE.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),'Chỉ Admin được thu hồi vai trò.');
  mnAssert_(String(reason||'').trim(),'Bắt buộc ghi lý do thu hồi vai trò.');
  const role=MN_DB.all('Roles').find(row=>String(row.role_code)===String(roleCode));
  mnAssert_(role,'Không tìm thấy vai trò.');
  const assignment=MN_DB.all('UserRoles').find(row=>
    String(row.user_id)===String(userId) && String(row.role_id)===String(role.role_id) &&
    String(row.status)==='ACTIVE' && !row.revoked_at
  );
  if (!assignment) return {success:true,unchanged:true};
  if (String(roleCode)==='ADMIN') {
    const activeAdminRoleIds=MN_DB.all('Roles').filter(row=>
      String(row.role_code)==='ADMIN' && String(row.status)==='ACTIVE'
    ).map(row=>String(row.role_id));
    const adminCount=MN_DB.all('UserRoles').filter(row=>
      activeAdminRoleIds.includes(String(row.role_id)) &&
      String(row.status)==='ACTIVE' && !row.revoked_at
    ).length;
    mnAssert_(adminCount>1,'Không thể thu hồi Admin cuối cùng của hệ thống.');
  }
  MN_DB.update('UserRoles',assignment.user_role_id,{
    status:'REVOKED',revoked_at:mnNow_(),revoked_by:principal.userId
  },principal.userId,String(reason).trim());
  return {success:true,revoked:true,userRoleId:assignment.user_role_id};
}
