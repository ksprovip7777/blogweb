/**
 * Idempotent role/permission catalogue seed for Backend 2.
 *
 * This seeds role definitions, permission definitions and the reviewed
 * baseline role-to-permission grants. It DOES NOT assign any user to a role.
 * In particular, it never grants ADMIN to the first user automatically.
 *
 * Run only in the isolated TEST workbook first. Existing revoked grants are
 * intentionally preserved and are not silently re-enabled by this seed.
 */

const MN_AUTHZ_SEED = Object.freeze({
  roles: [
    {code:'ADMIN',name:'Quản trị hệ thống',description:'Toàn quyền trong phạm vi MN_PPTANSAIGON'},
    {code:'SALES',name:'Kinh doanh',description:'Khách hàng được phân công và đơn hàng liên quan'},
    {code:'WAREHOUSE_DISPATCH',name:'Kho / Điều phối',description:'Nhập kho, tồn, phân bổ và điều phối giao hàng'},
    {code:'DRIVER',name:'Tài xế',description:'Chuyến giao được phân công và bằng chứng giao hàng'},
    {code:'ACCOUNTANT',name:'Kế toán',description:'Thu tiền, phân bổ thanh toán, công nợ và VAT'},
    {code:'CUSTOMER',name:'Khách hàng',description:'Hồ sơ, đơn hàng và quyền lợi của chính khách hàng'}
  ],
  permissions: [
    'USER.READ','USER.CREATE','USER.UPDATE','USER.DISABLE',
    'WAREHOUSE.READ','WAREHOUSE.MANAGE',
    'ROLE.READ','ROLE.MANAGE','PERMISSION.READ','PERMISSION.MANAGE',
    'SYSTEM_SETTING.READ','SYSTEM_SETTING.MANAGE','AUDIT.READ',
    'CUSTOMER.READ','CUSTOMER.CREATE','CUSTOMER.UPDATE','CUSTOMER.ASSIGN_SALES',
    'CUSTOMER.EXPORT','CUSTOMER_LINK.REVIEW','CUSTOMER_ADDRESS.MANAGE',
    'PRODUCT.READ','PRODUCT.MANAGE','PRICE.READ','PRICE.MANAGE',
    'TAX_RULE.READ','TAX_RULE.MANAGE','DELIVERY_FEE.READ','DELIVERY_FEE.MANAGE',
    'ORDER.READ','ORDER.CREATE','ORDER.UPDATE_DRAFT','ORDER.CONFIRM','ORDER.CANCEL',
    'ORDER.PRICE_OVERRIDE','ORDER.DISCOUNT_OVERRIDE','ORDER.INTERNAL_NOTE',
    'KV_IMPORT.STAGE','KV_IMPORT.AUDIT','KV_IMPORT.COMMIT','KV_SOURCE.READ',
    'KV_CUSTOMER_LINK.REVIEW',
    'INVENTORY.READ','STOCK_RECEIPT.CREATE','STOCK_RECEIPT.CONFIRM',
    'STOCK_ADJUSTMENT.REQUEST','STOCK_ADJUSTMENT.APPROVE',
    'ALLOCATION.CREATE','ALLOCATION.RELEASE','ALLOCATION.READ',
    'SHIPMENT.READ','SHIPMENT.PLAN','SHIPMENT.ASSIGN_DRIVER','SHIPMENT.DISPATCH',
    'SHIPMENT.UPDATE_DELIVERY','DELIVERY_PROOF.CREATE','DRIVER_GPS.WRITE_ASSIGNED',
    'RECEIPT.READ','RECEIPT.CREATE','RECEIPT.CONFIRM','PAYMENT.ALLOCATE',
    'PAYMENT.REVERSE','CUSTOMER_LEDGER.READ','SUPPLIER_LEDGER.READ','SUPPLIER_LEDGER.POST',
    'VAT_REQUEST.CREATE','VAT_REQUEST.REVIEW','EINVOICE.UPDATE',
    'LOYALTY.READ_OWN','LOYALTY.ADJUST','LOYALTY.REDEEM',
    'PROMOTION.READ','PROMOTION.MANAGE','PROMOTION.DISPATCH',
    'REPORT.SALES.READ','REPORT.INVENTORY.READ','REPORT.FINANCE.READ','REPORT.KPI.READ'
  ],
  grants: {
    ADMIN: '*',
    SALES: [
      'CUSTOMER.READ','CUSTOMER.CREATE','CUSTOMER.UPDATE','CUSTOMER_ADDRESS.MANAGE',
      'PRODUCT.READ','PRICE.READ','ORDER.READ','ORDER.CREATE','ORDER.UPDATE_DRAFT',
      'ORDER.CONFIRM','ORDER.CANCEL','ORDER.INTERNAL_NOTE','INVENTORY.READ','WAREHOUSE.READ',
      'ALLOCATION.READ','SHIPMENT.READ','VAT_REQUEST.CREATE','PROMOTION.READ',
      'REPORT.SALES.READ','REPORT.KPI.READ'
    ],
    WAREHOUSE_DISPATCH: [
      'PRODUCT.READ','INVENTORY.READ','WAREHOUSE.READ','STOCK_RECEIPT.CREATE','STOCK_RECEIPT.CONFIRM',
      'STOCK_ADJUSTMENT.REQUEST','ALLOCATION.CREATE','ALLOCATION.RELEASE',
      'ALLOCATION.READ','SHIPMENT.READ','SHIPMENT.PLAN','SHIPMENT.ASSIGN_DRIVER',
      'SHIPMENT.DISPATCH','SHIPMENT.UPDATE_DELIVERY','DELIVERY_PROOF.CREATE',
      'REPORT.INVENTORY.READ','REPORT.KPI.READ'
    ],
    DRIVER: [
      'SHIPMENT.READ','SHIPMENT.UPDATE_DELIVERY','DELIVERY_PROOF.CREATE',
      'DRIVER_GPS.WRITE_ASSIGNED'
    ],
    ACCOUNTANT: [
      'CUSTOMER.READ','PRODUCT.READ','PRICE.READ','RECEIPT.READ','RECEIPT.CREATE',
      'RECEIPT.CONFIRM','PAYMENT.ALLOCATE','PAYMENT.REVERSE',
      'CUSTOMER_LEDGER.READ','SUPPLIER_LEDGER.READ','SUPPLIER_LEDGER.POST','VAT_REQUEST.REVIEW',
      'EINVOICE.UPDATE','REPORT.FINANCE.READ','REPORT.KPI.READ'
    ],
    CUSTOMER: [
      'PRODUCT.READ','PRICE.READ','ORDER.READ','ORDER.CREATE',
      'LOYALTY.READ_OWN','LOYALTY.REDEEM','VAT_REQUEST.CREATE'
    ]
  }
});

function mnSeedAuthorizationCatalog_(actorUserId) {
  mnRegisterAllSchemas();
  if (actorUserId) {
    const actor = MN_DB.byId('Users', actorUserId);
    mnAssert_(actor && String(actor.status) === 'ACTIVE',
      'Người thực hiện seed không phải tài khoản đang hoạt động.');
  }

  const now = mnNow_();
  const roleRows = MN_DB.all('Roles');
  const roleByCode = {};
  MN_AUTHZ_SEED.roles.forEach(def => {
    let row = roleRows.find(item => String(item.role_code) === def.code);
    if (!row) {
      const result = MN_DB.insert('Roles', {
        role_id:mnId_(),role_code:def.code,role_name:def.name,
        description:def.description,is_system_role:true,status:'ACTIVE',
        created_at:now,created_by:actorUserId || '',
        updated_at:now,updated_by:actorUserId || ''
      }, actorUserId || null);
      row = result.data;
    }
    mnAssert_(String(row.status) === 'ACTIVE',
      'Role đã tồn tại nhưng đang INACTIVE: ' + def.code);
    roleByCode[def.code] = row;
  });

  const permissionRows = MN_DB.all('Permissions');
  const permissionByCode = {};
  MN_AUTHZ_SEED.permissions.forEach(code => {
    let row = permissionRows.find(item => String(item.permission_code) === code);
    if (!row) {
      const split = code.split('.');
      const result = MN_DB.insert('Permissions', {
        permission_id:mnId_(),permission_code:code,
        module_code:split[0],action_code:split.slice(1).join('.'),
        description:'Permission: ' + code,status:'ACTIVE',
        created_at:now,created_by:actorUserId || '',
        updated_at:now,updated_by:actorUserId || ''
      }, actorUserId || null);
      row = result.data;
    }
    mnAssert_(String(row.status) === 'ACTIVE',
      'Permission đã tồn tại nhưng đang INACTIVE: ' + code);
    permissionByCode[code] = row;
  });

  const existingGrants = MN_DB.all('RolePermissions');
  let grantsCreated = 0, grantsPreserved = 0;
  Object.keys(MN_AUTHZ_SEED.grants).forEach(roleCode => {
    const role = roleByCode[roleCode];
    const codes = MN_AUTHZ_SEED.grants[roleCode] === '*'
      ? MN_AUTHZ_SEED.permissions
      : MN_AUTHZ_SEED.grants[roleCode];

    codes.forEach(permissionCode => {
      const permission = permissionByCode[permissionCode];
      const existing = existingGrants.find(item =>
        String(item.role_id) === String(role.role_id) &&
        String(item.permission_id) === String(permission.permission_id)
      );
      if (existing) {
        // Preserve revoked grants; never silently restore an explicit revocation.
        grantsPreserved++;
        return;
      }
      MN_DB.insert('RolePermissions', {
        role_permission_id:mnId_(),role_id:role.role_id,
        permission_id:permission.permission_id,granted_at:now,
        granted_by:actorUserId || '',status:'ACTIVE'
      }, actorUserId || null);
      grantsCreated++;
    });
  });

  return {
    success:true,
    roles:MN_AUTHZ_SEED.roles.length,
    permissions:MN_AUTHZ_SEED.permissions.length,
    grantsCreated:grantsCreated,
    existingOrRevokedGrantsPreserved:grantsPreserved,
    usersAssigned:0
  };
}
