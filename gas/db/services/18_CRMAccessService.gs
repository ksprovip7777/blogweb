/**
 * CRM service boundary adapters.
 *
 * These wrappers are the only supported entry points for API handlers:
 * the actor is derived from the verified principal, never from request JSON.
 * The lower-level legacy-style helpers remain internal implementation details
 * until they are refactored into transactional/recoverable operations.
 */

function mnCrmCreateCustomerForPrincipal_(input, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.CREATE');
  input = Object.assign({}, input || {});

  // A caller cannot link an arbitrary login account or assign a Sales owner
  // by supplying user_id / salesUserId in the request.
  delete input.user_id;
  const requestedSalesUserId=String(input.salesUserId||'');
  delete input.salesUserId;
  if (mnAuthzHasRole_(principal,'SALES')) {
    input.salesUserId=principal.userId;
  } else if (mnAuthzHasRole_(principal,'ADMIN') && requestedSalesUserId) {
    const target=MN_DB.byId('Users',requestedSalesUserId);
    mnAssert_(target && String(target.status)==='ACTIVE' && String(target.user_type)==='STAFF',
      'Nhân viên Sales được chọn không hoạt động.');
    const roleIds=MN_DB.all('UserRoles').filter(row=>
      String(row.user_id)===requestedSalesUserId && String(row.status)==='ACTIVE' && !row.revoked_at
    ).map(row=>String(row.role_id));
    mnAssert_(MN_DB.all('Roles').some(role=>roleIds.includes(String(role.role_id)) &&
      String(role.role_code)==='SALES' && String(role.status)==='ACTIVE'),
      'Tài khoản được chọn chưa có vai trò SALES đang hoạt động.');
    input.salesUserId=requestedSalesUserId;
  }

  const result = mnCrmCreateCustomer(input, principal.userId);
  return result;
}

function mnCrmAssignSalesOwnerForPrincipal_(customerId, salesUserId, reason, principal) {
  mnAuthzRequirePermission_(principal, 'CUSTOMER.ASSIGN_SALES');
  mnAssert_(!!String(reason || '').trim(), 'Bắt buộc ghi lý do phân công Sales.');

  const customer = MN_DB.byId('Customers', customerId);
  mnAssert_(customer && String(customer.status) === 'ACTIVE',
    'Không tìm thấy khách hàng đang hoạt động.');

  const target = MN_DB.byId('Users', salesUserId);
  mnAssert_(target && String(target.status) === 'ACTIVE' &&
    String(target.user_type) === 'STAFF',
    'Nhân viên Sales được chọn không hoạt động.');

  const targetRoleIds = MN_DB.all('UserRoles')
    .filter(row => String(row.user_id) === String(target.user_id) &&
      String(row.status) === 'ACTIVE' && !row.revoked_at)
    .map(row => String(row.role_id));
  const isSales = MN_DB.all('Roles').some(role =>
    targetRoleIds.includes(String(role.role_id)) &&
    String(role.role_code) === 'SALES' && String(role.status) === 'ACTIVE'
  );
  mnAssert_(isSales, 'Tài khoản được chọn chưa có vai trò SALES đang hoạt động.');

  return mnCrmAssignSalesOwner(
    customerId, salesUserId, principal.userId, String(reason).trim()
  );
}

