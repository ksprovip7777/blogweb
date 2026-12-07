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
    'DEBT_HANDOVER.READ','DEBT_HANDOVER.CREATE','DEBT_HANDOVER.MANAGE','DEBT_HANDOVER.SELF_CLAIM',
    'DEBT_HANDOVER.ACCEPT','DEBT_HANDOVER.TRACK','DEBT_HANDOVER.COLLECT','DEBT_HANDOVER.RECONCILE',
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
      'DEBT_HANDOVER.READ','DEBT_HANDOVER.SELF_CLAIM','DEBT_HANDOVER.ACCEPT','DEBT_HANDOVER.TRACK','DEBT_HANDOVER.COLLECT',
      'REPORT.SALES.READ','REPORT.KPI.READ'
    ],
    WAREHOUSE_DISPATCH: [
      'PRODUCT.READ','INVENTORY.READ','WAREHOUSE.READ','STOCK_RECEIPT.CREATE','STOCK_RECEIPT.CONFIRM',
      'STOCK_ADJUSTMENT.REQUEST','ALLOCATION.CREATE','ALLOCATION.RELEASE',
      'ALLOCATION.READ','SHIPMENT.READ','SHIPMENT.PLAN','SHIPMENT.ASSIGN_DRIVER',
      'SHIPMENT.DISPATCH','SHIPMENT.UPDATE_DELIVERY','DELIVERY_PROOF.CREATE',
      'DEBT_HANDOVER.READ','DEBT_HANDOVER.CREATE',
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
      'DEBT_HANDOVER.READ','DEBT_HANDOVER.CREATE','DEBT_HANDOVER.MANAGE',
      'DEBT_HANDOVER.TRACK','DEBT_HANDOVER.COLLECT','DEBT_HANDOVER.RECONCILE',
      'EINVOICE.UPDATE','REPORT.FINANCE.READ','REPORT.KPI.READ'
    ],
    CUSTOMER: [
      'PRODUCT.READ','PRICE.READ','ORDER.READ','ORDER.CREATE',
      'LOYALTY.READ_OWN','LOYALTY.REDEEM','VAT_REQUEST.CREATE'
    ]
  }
});

function mnAuthzBatchAppend_(table, rows) {
  if (!rows || !rows.length) return 0;
  const d = MN_SCHEMA.table(table);
  const cols = d.columns.map(c => c.name);
  const headers = MN_DB.headers(table);
  mnAssert_(headers.length === cols.length && headers.every((h, i) => h === cols[i]),
    'Header không khớp schema tại ' + table + '. Cần migration, không tự ghi lệch cột.', 'INTERNAL_ERROR');

  rows.forEach(row => MN_DB.normalizeTextColumns_(table, row));
  const sh = MN_DB.sheet(table);
  const startRow = sh.getLastRow() + 1;
  const neededLastRow = startRow + rows.length - 1;
  if (neededLastRow > sh.getMaxRows()) {
    sh.insertRowsAfter(sh.getMaxRows(), neededLastRow - sh.getMaxRows());
  }

  const isText = col => ['ID', 'TEXT', 'URL', 'JSON'].includes(col.type);
  let start = 0;
  while (start < d.columns.length) {
    if (!isText(d.columns[start])) { start++; continue; }
    let end = start + 1;
    while (end < d.columns.length && isText(d.columns[end])) end++;
    sh.getRange(startRow, start + 1, rows.length, end - start).setNumberFormat('@');
    start = end;
  }

  const matrix = rows.map(row => headers.map(h => row[h] === undefined ? '' : row[h]));
  sh.getRange(startRow, 1, rows.length, headers.length).setValues(matrix);
  MN_DB.clearCache(table);
  return rows.length;
}

function mnSeedAuthorizationCatalog_(actorUserId) {
  const startedAt = Date.now();
  mnRegisterAllSchemas();
  return MN_DB.withLock(() => {
    if (actorUserId) {
      const actor = MN_DB.byId('Users', actorUserId);
      mnAssert_(actor && String(actor.status) === 'ACTIVE',
        'Người thực hiện seed không phải tài khoản đang hoạt động.');
    }

    const now = mnNow_();
    const roleRows = MN_DB.all('Roles');
    const roleByCode = {};
    roleRows.forEach(item => { roleByCode[String(item.role_code)] = item; });

    const rolesToInsert = [];
    MN_AUTHZ_SEED.roles.forEach(def => {
      let row = roleByCode[def.code];
      if (!row) {
        row = {
          role_id:mnId_(),role_code:def.code,role_name:def.name,
          description:def.description,is_system_role:true,status:'ACTIVE',
          created_at:now,created_by:actorUserId || '',
          updated_at:now,updated_by:actorUserId || ''
        };
        rolesToInsert.push(row);
        roleByCode[def.code] = row;
      }
      mnAssert_(String(row.status) === 'ACTIVE',
        'Role đã tồn tại nhưng đang INACTIVE: ' + def.code);
    });
    mnAuthzBatchAppend_('Roles', rolesToInsert);

    const permissionRows = MN_DB.all('Permissions');
    const permissionByCode = {};
    permissionRows.forEach(item => { permissionByCode[String(item.permission_code)] = item; });

    const permissionsToInsert = [];
    MN_AUTHZ_SEED.permissions.forEach(code => {
      let row = permissionByCode[code];
      if (!row) {
        const split = code.split('.');
        row = {
          permission_id:mnId_(),permission_code:code,
          module_code:split[0],action_code:split.slice(1).join('.'),
          description:'Permission: ' + code,status:'ACTIVE',
          created_at:now,created_by:actorUserId || '',
          updated_at:now,updated_by:actorUserId || ''
        };
        permissionsToInsert.push(row);
        permissionByCode[code] = row;
      }
      mnAssert_(String(row.status) === 'ACTIVE',
        'Permission đã tồn tại nhưng đang INACTIVE: ' + code);
    });
    mnAuthzBatchAppend_('Permissions', permissionsToInsert);

    const existingGrants = MN_DB.all('RolePermissions');
    const grantKeySet = {};
    existingGrants.forEach(item => {
      grantKeySet[String(item.role_id) + '::' + String(item.permission_id)] = true;
    });

    const grantsToInsert = [];
    let grantsPreserved = 0;
    Object.keys(MN_AUTHZ_SEED.grants).forEach(roleCode => {
      const role = roleByCode[roleCode];
      const codes = MN_AUTHZ_SEED.grants[roleCode] === '*'
        ? MN_AUTHZ_SEED.permissions
        : MN_AUTHZ_SEED.grants[roleCode];

      codes.forEach(permissionCode => {
        const permission = permissionByCode[permissionCode];
        const key = String(role.role_id) + '::' + String(permission.permission_id);
        if (grantKeySet[key]) {
          // Preserve revoked grants; never silently restore an explicit revocation.
          grantsPreserved++;
          return;
        }
        grantKeySet[key] = true;
        grantsToInsert.push({
          role_permission_id:mnId_(),role_id:role.role_id,
          permission_id:permission.permission_id,granted_at:now,
          granted_by:actorUserId || '',status:'ACTIVE'
        });
      });
    });
    const grantsCreated = mnAuthzBatchAppend_('RolePermissions', grantsToInsert);

    if (rolesToInsert.length || permissionsToInsert.length || grantsCreated) {
      if (typeof mnAuthzInvalidateCatalogCache_ === 'function') {
        mnAuthzInvalidateCatalogCache_();
      }
      MN_DB.audit_(actorUserId || null, 'RolePermissions', 'AUTHZ_CATALOG_SEED', 'SEED', null, {
        rolesCreated: rolesToInsert.length,
        permissionsCreated: permissionsToInsert.length,
        grantsCreated: grantsCreated
      });
    }
    SpreadsheetApp.flush();

    return {
      success:true,
      roles:MN_AUTHZ_SEED.roles.length,
      permissions:MN_AUTHZ_SEED.permissions.length,
      rolesCreated:rolesToInsert.length,
      permissionsCreated:permissionsToInsert.length,
      grantsCreated:grantsCreated,
      existingOrRevokedGrantsPreserved:grantsPreserved,
      usersAssigned:0,
      elapsedMs:Date.now() - startedAt
    };
  });
}
