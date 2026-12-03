/**
 * MN_PPTANSAIGON – centralized authorization primitives (Backend 2 only).
 *
 * This module deliberately does not seed roles or permissions and does not
 * expose routes. All grants must be provisioned/reviewed explicitly.
 * Authentication establishes the principal; this module enforces RBAC and
 * record scope as two separate checks. Never pass a client-supplied actor ID.
 */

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
  const activeRoles = MN_DB.all('Roles').filter(row => String(row.status) === 'ACTIVE');
  const roleById = {};
  activeRoles.forEach(row => { roleById[String(row.role_id)] = row; });

  const roles = activeAssignments
    .map(row => roleById[String(row.role_id)])
    .filter(Boolean);
  const roleIds = roles.map(row => String(row.role_id));
  const roleCodes = roles.map(row => String(row.role_code));

  const activeRolePermissions = MN_DB.all('RolePermissions').filter(row =>
    roleIds.includes(String(row.role_id)) && String(row.status) === 'ACTIVE'
  );
  const permissionIds = activeRolePermissions.map(row => String(row.permission_id));
  const permissions = MN_DB.all('Permissions')
    .filter(row => permissionIds.includes(String(row.permission_id)) &&
      String(row.status) === 'ACTIVE')
    .map(row => String(row.permission_code));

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

function mnAuthzRequirePrincipal_(principal) {
  mnAssert_(principal && principal.userId, 'Yêu cầu đăng nhập hợp lệ.');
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
  mnAssert_(mnAuthzHasRole_(principal, roleCode), 'Bạn không có vai trò được phép thực hiện thao tác này.');
  return principal;
}

function mnAuthzRequirePermission_(principal, permissionCode) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(mnAuthzHasPermission_(principal, permissionCode),
    'Bạn không có quyền thực hiện thao tác này.');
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
    'Bạn không được phép truy cập hồ sơ khách hàng này.');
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
    'Bạn không được phép truy cập đơn hàng này.');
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
    'Bạn không được phép truy cập chuyến giao này.');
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
