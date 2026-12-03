/**
 * Explicit schema bootstrap.
 * Avoid relying on Apps Script file evaluation order for cross-file registration.
 * Run mnRegisterAllSchemas() once after adding/updating schema modules.
 */
let MN_SCHEMAS_REGISTERED = false;

function mnRegisterAllSchemas() {
  if (MN_SCHEMAS_REGISTERED) {
    return {success:true, alreadyRegistered:true, tableCount:MN_SCHEMA.names().length};
  }

  mnRegisterPlatformSchema_();
  mnRegisterCrmSchema_();
  mnRegisterCatalogSchema_();
  mnRegisterSalesOrdersSchema_();
  mnRegisterKiotVietSchema_();
  mnRegisterInventorySchema_();
  mnRegisterDeliverySchema_();
  mnRegisterFinanceLoyaltySchema_();
  mnRegisterOperationsSchema_();
  mnRegisterPromotionsSchema_();

  const validation = MN_SCHEMA.validateAll();
  const expected = 76;
  const actual = MN_SCHEMA.names().length;
  mnAssert_(actual === expected,
    'Số bảng schema chưa đúng. Mong đợi ' + expected + ', hiện có ' + actual + '.');
  MN_SCHEMAS_REGISTERED = true;
  return {success:true, alreadyRegistered:false, tableCount:actual, validation, modules:MN_SCHEMA.modules()};
}
