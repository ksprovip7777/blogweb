/**
 * MN_PPTANSAIGON – Backend 2 independent Web App entry point.
 * Only this gateway is deployed with gas/db; gas/src (Backend 1) is excluded.
 * All non-auth routes resolve a server-side session and derive the actor from it.
 */
const MN_API = Object.freeze({
  VERSION:'v1',
  MAX_BODY_CHARS:65536,
  BULK_MAX_BODY_CHARS:524288,
  BULK_ACTIONS:Object.freeze([
    'mnCatalogBulkUpsert',
    'mnCrmBulkCreateCustomers',
    'mnMediaSaveDriveAsset',
    'mnMediaBindToEntity',
    'mnKvStageCustomerRows',
    'mnKvStageOrderRows',
    'mnKvImportCustomerXlsx',
    'mnKvImportOrderXlsx',
    'mnDebtHandoverCreateBatch',
    'mnDebtHandoverScanImage'
  ]),
  ACTIONS:Object.freeze({
    mnAuthRegister:{method:'POST',handler:'AUTH'},
    mnAuthLogin:{method:'POST',handler:'AUTH'},
    mnAuthStaffLogin:{method:'POST',handler:'AUTH'},
    mnAuthMe:{method:'POST',handler:'AUTH'},
    mnAuthUpdateProfile:{method:'POST',handler:'BUSINESS'},
    mnAuthCreateStaff:{method:'POST',handler:'BUSINESS'},
    mnAuthListStaff:{method:'POST',handler:'BUSINESS'},
    mnAuthUpdateStaff:{method:'POST',handler:'BUSINESS'},
    mnAuthSetStaffStatus:{method:'POST',handler:'BUSINESS'},
    mnAuthChangePassword:{method:'POST',handler:'BUSINESS'},
    mnAuthLogout:{method:'POST',handler:'AUTH'},

    mnCrmCreateCustomer:{method:'POST',handler:'BUSINESS'},
    mnCrmUpdateCustomer:{method:'POST',handler:'BUSINESS'},
    mnCrmAssignSalesOwner:{method:'POST',handler:'BUSINESS'},
    mnCrmAddCustomerAddress:{method:'POST',handler:'BUSINESS'},
    mnCrmUpdateCustomerAddress:{method:'POST',handler:'BUSINESS'},
    mnCrmListCustomerAddresses:{method:'POST',handler:'BUSINESS'},
    mnCrmSearchCustomers:{method:'POST',handler:'BUSINESS'},
    mnCrmSetDefaultCustomerAddress:{method:'POST',handler:'BUSINESS'},
    mnKvImportCustomerXlsx:{method:'POST',handler:'BUSINESS'},
    mnKvInspectCustomerImport:{method:'POST',handler:'BUSINESS'},
    mnKvCommitCustomerImport:{method:'POST',handler:'BUSINESS'},
    mnKvReviewCustomerLink:{method:'POST',handler:'BUSINESS'},
    mnKvSuggestCustomerMatches:{method:'POST',handler:'BUSINESS'},
    mnKvStartCustomerImport:{method:'POST',handler:'BUSINESS'},
    mnKvStageCustomerRows:{method:'POST',handler:'BUSINESS'},
    mnKvCreateCustomerLink:{method:'POST',handler:'BUSINESS'},
    mnKvGetWorkspace:{method:'POST',handler:'BUSINESS'},
    mnKvReviewNote:{method:'POST',handler:'BUSINESS'},
    mnKvStartOrderImport:{method:'POST',handler:'BUSINESS'},
    mnKvStageOrderRows:{method:'POST',handler:'BUSINESS'},
    mnKvInspectOrderImport:{method:'POST',handler:'BUSINESS'},
    mnKvCommitOrderImport:{method:'POST',handler:'BUSINESS'},
    mnKvImportOrderXlsx:{method:'POST',handler:'BUSINESS'},

    mnCatalogListProducts:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateCategory:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateUnit:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateProduct:{method:'POST',handler:'BUSINESS'},
    mnCatalogUpdateCategory:{method:'POST',handler:'BUSINESS'},
    mnCatalogUpdateUnit:{method:'POST',handler:'BUSINESS'},
    mnCatalogUpdateProduct:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreatePriceList:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreatePriceListItem:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateTaxRule:{method:'POST',handler:'BUSINESS'},
    mnCatalogCreateDeliveryFeeRule:{method:'POST',handler:'BUSINESS'},
    mnCatalogSetDeliveryZoneMap:{method:'POST',handler:'BUSINESS'},
    mnCatalogQuotePrice:{method:'POST',handler:'BUSINESS'},
    mnCatalogQuoteTax:{method:'POST',handler:'BUSINESS'},
    mnCatalogQuoteDeliveryFee:{method:'POST',handler:'BUSINESS'},
    mnCatalogQuoteOrder:{method:'POST',handler:'BUSINESS'},
    mnCatalogGetAdminWorkspace:{method:'POST',handler:'BUSINESS'},
    mnCatalogUpdatePriceListItem:{method:'POST',handler:'BUSINESS'},
    mnCatalogListCustomerDeliveryOptions:{method:'POST',handler:'BUSINESS'},
    mnCatalogSetupProductPackaging:{method:'POST',handler:'BUSINESS'},
    mnCatalogSaveCustomerUnitPref:{method:'POST',handler:'BUSINESS'},
    mnCatalogGetCustomerUnitPreference:{method:'POST',handler:'BUSINESS'},
    mnCatalogSetStatus:{method:'POST',handler:'BUSINESS'},
    mnPublicStorefront:{method:'POST',handler:'PUBLIC'},
    mnPublicReverseGeocode:{method:'POST',handler:'PUBLIC'},
    mnPublicQuoteGuestOrder:{method:'POST',handler:'PUBLIC'},
    mnPublicPlaceGuestOrder:{method:'POST',handler:'PUBLIC'},

    mnOrderCreateDraft:{method:'POST',handler:'BUSINESS'},
    mnOrderGetDetail:{method:'POST',handler:'BUSINESS'},
    mnOrderList:{method:'POST',handler:'BUSINESS'},
    mnOrderConfirm:{method:'POST',handler:'BUSINESS'},
    mnOrderCancel:{method:'POST',handler:'BUSINESS'},

    mnInventoryCreateWarehouse:{method:'POST',handler:'BUSINESS'},
    mnInventoryListWarehouses:{method:'POST',handler:'BUSINESS'},
    mnInventorySetWarehouseStatus:{method:'POST',handler:'BUSINESS'},
    mnInventoryCreateStockReceipt:{method:'POST',handler:'BUSINESS'},
    mnInventoryConfirmStockReceipt:{method:'POST',handler:'BUSINESS'},
    mnInventoryGetStockBalance:{method:'POST',handler:'BUSINESS'},
    mnInventoryGetProductAvailability:{method:'POST',handler:'BUSINESS'},
    mnInventoryCreateInboundReservation:{method:'POST',handler:'BUSINESS'},
    mnInventoryAllocateOrder:{method:'POST',handler:'BUSINESS'},
    mnInventoryReleaseOrderReservations:{method:'POST',handler:'BUSINESS'},
    mnInventoryRequestStockAdjustment:{method:'POST',handler:'BUSINESS'},
    mnInventoryReviewStockAdjustment:{method:'POST',handler:'BUSINESS'},
    mnInventoryGetStaffWorkspace:{method:'POST',handler:'BUSINESS'},

    mnDeliveryCreateVehicle:{method:'POST',handler:'BUSINESS'},
    mnDeliveryPlanShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryDispatchShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryUpdateItem:{method:'POST',handler:'BUSINESS'},
    mnDeliveryAddProof:{method:'POST',handler:'BUSINESS'},
    mnDeliveryRecordDriverLocation:{method:'POST',handler:'BUSINESS'},
    mnDeliveryStartGpsShare:{method:'POST',handler:'BUSINESS'},
    mnDeliveryStopGpsShare:{method:'POST',handler:'BUSINESS'},
    mnDeliveryGetShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryListMyShipments:{method:'POST',handler:'BUSINESS'},
    mnDeliveryListOperationalShipments:{method:'POST',handler:'BUSINESS'},
    mnDeliveryGetPlanningBoard:{method:'POST',handler:'BUSINESS'},
    mnDeliveryAssignDriver:{method:'POST',handler:'BUSINESS'},
    mnDeliverySetVehicleStatus:{method:'POST',handler:'BUSINESS'},
    mnDeliveryCancelShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryCloseShipment:{method:'POST',handler:'BUSINESS'},
    mnDeliveryListStaffResources:{method:'POST',handler:'BUSINESS'},

    mnFinanceCreateReceipt:{method:'POST',handler:'BUSINESS'},
    mnFinanceConfirmReceipt:{method:'POST',handler:'BUSINESS'},
    mnFinanceAllocateReceipt:{method:'POST',handler:'BUSINESS'},
    mnFinanceReverseReceiptAllocation:{method:'POST',handler:'BUSINESS'},
    mnFinancePostSupplierLedgerEntry:{method:'POST',handler:'BUSINESS'},
    mnFinanceReverseSupplierLedgerEntry:{method:'POST',handler:'BUSINESS'},
    mnFinanceGetSupplierLedger:{method:'POST',handler:'BUSINESS'},
    mnFinanceGetCustomerLedger:{method:'POST',handler:'BUSINESS'},
    mnFinanceCreateVatRequest:{method:'POST',handler:'BUSINESS'},
    mnFinanceReviewVatRequest:{method:'POST',handler:'BUSINESS'},
    mnFinanceRecordEInvoice:{method:'POST',handler:'BUSINESS'},
    mnFinanceGetLoyaltyBalance:{method:'POST',handler:'BUSINESS'},
    mnFinanceAdjustLoyalty:{method:'POST',handler:'BUSINESS'},
    mnFinanceRedeemReward:{method:'POST',handler:'BUSINESS'},
    mnFinanceGetStaffWorkspace:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverGetWorkspace:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverCreateBatch:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverRespond:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverLogFollowUp:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverSubmitCollection:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverConfirmCollection:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverReconcileSlip:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverManageBatch:{method:'POST',handler:'BUSINESS'},
    mnDebtHandoverScanImage:{method:'POST',handler:'BUSINESS'},

    mnAuthzAssignRole:{method:'POST',handler:'BUSINESS'},
    mnAuthzRevokeRole:{method:'POST',handler:'BUSINESS'},

    mnPromotionCreateNotice:{method:'POST',handler:'BUSINESS'},
    mnPromotionReviewNotice:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateCampaign:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateWindow:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateRule:{method:'POST',handler:'BUSINESS'},
    mnPromotionReviewRule:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateBenefit:{method:'POST',handler:'BUSINESS'},
    mnPromotionApproveCampaign:{method:'POST',handler:'BUSINESS'},
    mnPromotionSetCampaignStatus:{method:'POST',handler:'BUSINESS'},
    mnPromotionRecordEvaluation:{method:'POST',handler:'BUSINESS'},
    mnPromotionListCampaigns:{method:'POST',handler:'BUSINESS'},
    mnPromotionListCustomerCampaigns:{method:'POST',handler:'BUSINESS'},
    mnPromotionGetAdminWorkspace:{method:'POST',handler:'BUSINESS'},
    mnSnapshotStartTableExport:{method:'POST',handler:'BUSINESS'},
    mnSnapshotContinueTableExport:{method:'POST',handler:'BUSINESS'},
    mnSnapshotGetStatus:{method:'POST',handler:'BUSINESS'},
    mnCatalogBulkUpsert:{method:'POST',handler:'BUSINESS'},
    mnCrmBulkCreateCustomers:{method:'POST',handler:'BUSINESS'},
    mnMediaList:{method:'POST',handler:'BUSINESS'},
    mnMediaSaveDriveAsset:{method:'POST',handler:'BUSINESS'},
    mnMediaBindToEntity:{method:'POST',handler:'BUSINESS'},
    mnMediaExportManifest:{method:'POST',handler:'BUSINESS'},
    mnCrmSaveTierRule:{method:'POST',handler:'BUSINESS'},
    mnFinanceSaveReward:{method:'POST',handler:'BUSINESS'},
    mnFinanceReviewRedemption:{method:'POST',handler:'BUSINESS'},
    mnFinanceSaveLoyaltyProgram:{method:'POST',handler:'BUSINESS'},
    mnPromotionAddRuleProduct:{method:'POST',handler:'BUSINESS'},
    mnPromotionAddStackingRule:{method:'POST',handler:'BUSINESS'},
    mnPromotionAddAudienceRule:{method:'POST',handler:'BUSINESS'},
    mnPromotionCreateDispatch:{method:'POST',handler:'BUSINESS'},
    mnPromotionSaveClaim:{method:'POST',handler:'BUSINESS'},
    mnOpsGetWorkspace:{method:'POST',handler:'BUSINESS'},
    mnOpsSaveWorkSchedule:{method:'POST',handler:'BUSINESS'},
    mnOpsManageBacklogBatch:{method:'POST',handler:'BUSINESS'},
    mnOpsMarkNotificationRead:{method:'POST',handler:'BUSINESS'},
    mnOpsSaveSystemSetting:{method:'POST',handler:'BUSINESS'}
  })
});

/** Public, non-sensitive health and read-only storefront endpoints. */
function doGet(e) {
  const action=String((e&&e.parameter&&e.parameter.action)||'health');
  if(action==='health') {
    return mnApiJson_({
      success:true,service:MN.APP_CODE,backend:'BACKEND_2',
      apiVersion:MN_API.VERSION,status:'READY'
    });
  }
  if(action==='storefront') {
    const requestId=mnId_();
    try {
      if (typeof MN_DB !== 'undefined' && MN_DB && typeof MN_DB.beginRequest_ === 'function') MN_DB.beginRequest_();
      else if (typeof MN_DB !== 'undefined' && MN_DB && typeof MN_DB.clearCache === 'function') MN_DB.clearCache();
      mnRegisterAllSchemas();
      const lang = String((e&&e.parameter&&e.parameter.lang)||'vi');
      const res=mnCatalogGetPublicStorefront_({ lang: lang });
      res.requestId=requestId;
      return mnApiJson_(res);
    } catch(error) {
      const publicError=mnApiPublicError_(error);
      return mnApiJson_(mnApiFailure_(publicError.code,publicError.message,requestId));
    }
  }
  return mnApiJson_(mnApiFailure_(
    'ROUTE_NOT_FOUND','API route không tồn tại.',mnId_()
  ));
}

function mnApiPublicDispatch_(body) {
  mnRegisterAllSchemas();
  const action=String(body.action||'');
  if(action==='mnPublicStorefront') {
    const filters = Object.assign({}, body.filters || {});
    if (body.lang && !filters.lang) filters.lang = body.lang;
    return mnCatalogGetPublicStorefront_(filters);
  }
  if(action==='mnPublicReverseGeocode') {
    return mnCatalogReverseGeocode_(body.input&&typeof body.input==='object'?body.input:body);
  }
  if(action==='mnPublicQuoteGuestOrder') {
    return mnCatalogQuoteGuestOrder_(body.input&&typeof body.input==='object'?body.input:body);
  }
  if(action==='mnPublicPlaceGuestOrder') {
    return mnOrderPlaceGuestOrder_(body.input&&typeof body.input==='object'?body.input:body);
  }
  throw mnFail_('ROUTE_NOT_FOUND','API action công khai không được hỗ trợ.');
}

/** Independent POST dispatcher for Backend 2. */
function doPost(e) {
  const requestId=mnId_();
  if (typeof MN_DB !== 'undefined' && MN_DB && typeof MN_DB.beginRequest_ === 'function') {
    MN_DB.beginRequest_();
  } else if (typeof MN_DB !== 'undefined' && MN_DB && typeof MN_DB.clearCache === 'function') {
    MN_DB.clearCache();
  }
  try {
    const raw=e&&e.postData?String(e.postData.contents||''):'';
    mnAssert_(raw.length>0,'Request body không được để trống.','VALIDATION_ERROR');
    mnAssert_(raw.length<=MN_API.BULK_MAX_BODY_CHARS,'Request body vượt giới hạn cho phép.','VALIDATION_ERROR');
    let body;
    try { body=JSON.parse(raw); }
    catch(parseError) {
      return mnApiJson_(mnApiFailure_('INVALID_JSON','Request body phải là JSON hợp lệ.',requestId));
    }
    mnAssert_(body&&typeof body==='object'&&!Array.isArray(body),
      'Request body phải là một JSON object.','VALIDATION_ERROR');
    const action=String(body.action||'');
    const route=MN_API.ACTIONS[action];
    if(!route||route.method!=='POST')
      return mnApiJson_(mnApiFailure_('ROUTE_NOT_FOUND','API action không được hỗ trợ.',requestId));
    const maxBodyChars = MN_API.BULK_ACTIONS.includes(action) ? MN_API.BULK_MAX_BODY_CHARS : MN_API.MAX_BODY_CHARS;
    mnAssert_(raw.length<=maxBodyChars,'Request body vượt giới hạn cho phép.','VALIDATION_ERROR');
    let result;
    if(route.handler==='AUTH') result=mnAuthDispatch_(body);
    else if(route.handler==='PUBLIC') result=mnApiPublicDispatch_(body);
    else if(route.handler==='BUSINESS') result=mnApiBusinessDispatch_(body);
    else throw mnFail_('INTERNAL_ERROR','API handler chưa được triển khai.');
    if(result&&typeof result==='object') {
      result.requestId=requestId;
      return mnApiJson_(result);
    }
    return mnApiJson_({success:true,data:result,requestId:requestId});
  } catch(error) {
    const publicError=mnApiPublicError_(error);
    return mnApiJson_(mnApiFailure_(publicError.code,publicError.message,requestId));
  }
}

/** All business routes require a live server-side session. */
function mnApiBusinessDispatch_(body) {
  mnRegisterAllSchemas();
  const principal=mnAuthzResolvePrincipal_(body.sessionToken);
  mnAuthzRequirePrincipal_(principal);
  const input=body.input&&typeof body.input==='object'?body.input:{};
  switch(String(body.action||'')) {
    case 'mnAuthUpdateProfile':
      return mnAuthUpdateProfile_(input,principal);
    case 'mnAuthCreateStaff':
      return mnAuthCreateStaffUser_(input,principal);
    case 'mnAuthListStaff':
      return mnAuthListStaff_(body.filters,principal);
    case 'mnAuthUpdateStaff':
      return mnAuthUpdateStaff_(body.userId,body.changes,body.reason,principal);
    case 'mnAuthSetStaffStatus':
      return mnAuthSetStaffStatus_(body.userId,body.status,body.reason,principal);
    case 'mnAuthChangePassword':
      return mnAuthChangePassword_(input,principal);
    case 'mnCrmCreateCustomer':
      return mnCrmCreateCustomerForPrincipal_(input,principal);
    case 'mnCrmUpdateCustomer':
      return mnCrmUpdateCustomerForPrincipal_(body.customerId,body.changes,body.reason,principal);
    case 'mnCrmAssignSalesOwner':
      return mnCrmAssignSalesOwnerForPrincipal_(body.customerId,body.salesUserId,body.reason,principal);
    case 'mnCrmAddCustomerAddress':
      return mnCrmAddCustomerAddressForPrincipal_(input,principal);
    case 'mnCrmUpdateCustomerAddress':
      return mnCrmUpdateCustomerAddressForPrincipal_(body.addressId,body.changes,body.reason,principal);
    case 'mnCrmListCustomerAddresses':
      return mnCrmListCustomerAddressesForPrincipal_(body.customerId,principal);
    case 'mnCrmSearchCustomers':
      return mnCrmSearchCustomersForPrincipal_(body.filters,principal);
    case 'mnCrmSetDefaultCustomerAddress':
      return mnCrmSetDefaultCustomerAddressForPrincipal_(body.addressId,principal);

    case 'mnKvImportCustomerXlsx':
      return mnKvImportCustomerXlsxForPrincipal_(body.fileId,body.options,principal);
    case 'mnKvInspectCustomerImport':
      return mnKvInspectCustomerImportForPrincipal_(body.batchId,principal);
    case 'mnKvCommitCustomerImport':
      return mnKvCommitCustomerImportForPrincipal_(body.batchId,principal);
    case 'mnKvReviewCustomerLink':
      return mnKvReviewCustomerLinkForPrincipal_(body.linkId,body.decision,body.note,principal);
    case 'mnKvSuggestCustomerMatches':
      return mnKvSuggestCustomerMatchesForPrincipal_(body.kvCustomerId,principal);
    case 'mnKvStartOrderImport':
      return mnKvStartOrderImport(body.options,principal);
    case 'mnKvStageOrderRows':
      return mnKvStageOrderRows(body.batchId,body.rows,body.options,principal);
    case 'mnKvInspectOrderImport':
      return mnKvInspectOrderImportBatch(body.batchId,principal);
    case 'mnKvCommitOrderImport':
      return mnKvCommitOrderImportBatch(body.batchId,principal);
    case 'mnKvImportOrderXlsx':
      return mnKvImportOrderXlsx(body.fileId,body.options,principal);
    case 'mnKvStartCustomerImport':
      return mnKvStartCustomerImportForPrincipal_(body.options,principal);
    case 'mnKvStageCustomerRows':
      return mnKvStageCustomerRowsForPrincipal_(body.batchId,body.rows,body.options,principal);
    case 'mnKvCreateCustomerLink':
      return mnKvCreateCustomerLinkForPrincipal_(body.kvCustomerId,body.customerId,body.matchMethod,body.confidence,principal);
    case 'mnKvGetWorkspace':
      return mnKvGetWorkspaceForPrincipal_(body.filters,principal);
    case 'mnKvReviewNote':
      return mnKvReviewNoteForPrincipal_(body.noteReviewId,body.decision,body.reviewNote,principal);

    case 'mnCatalogListProducts':
      return mnCatalogListProducts_(body.filters,principal);
    case 'mnCatalogCreateCategory':
      return mnCatalogCreateCategory_(input,principal);
    case 'mnCatalogCreateUnit':
      return mnCatalogCreateUnit_(input,principal);
    case 'mnCatalogCreateProduct':
      return mnCatalogCreateProduct_(input,principal);
    case 'mnCatalogUpdateCategory':
      return mnCatalogUpdateCategory_(body.categoryId,body.changes,body.reason,principal);
    case 'mnCatalogUpdateUnit':
      return mnCatalogUpdateUnit_(body.unitId,body.changes,body.reason,principal);
    case 'mnCatalogUpdateProduct':
      return mnCatalogUpdateProduct_(body.productId,body.changes,body.reason,principal);
    case 'mnCatalogCreatePriceList':
      return mnCatalogCreatePriceList_(input,principal);
    case 'mnCatalogCreatePriceListItem':
      return mnCatalogCreatePriceListItem_(input,principal);
    case 'mnCatalogCreateTaxRule':
      return mnCatalogCreateTaxRule_(input,principal);
    case 'mnCatalogCreateDeliveryFeeRule':
      return mnCatalogCreateDeliveryFeeRule_(input,principal);
    case 'mnCatalogSetDeliveryZoneMap':
      return mnCatalogSetDeliveryZoneMap_(body.rules,principal);
    case 'mnCatalogQuotePrice':
      return mnCatalogQuotePrice_(input,principal);
    case 'mnCatalogQuoteTax':
      return mnCatalogQuoteTax_(input,principal);
    case 'mnCatalogQuoteDeliveryFee':
      return mnCatalogQuoteDeliveryFee_(input,principal);
    case 'mnCatalogQuoteOrder':
      return mnCatalogQuoteOrder_(input,principal);
    case 'mnCatalogGetAdminWorkspace':
      return mnCatalogGetAdminWorkspace_(principal);
    case 'mnCatalogUpdatePriceListItem':
      return mnCatalogUpdatePriceListItem_(body.priceItemId,body.changes,body.reason,principal);
    case 'mnCatalogListCustomerDeliveryOptions':
      return mnCatalogListCustomerDeliveryOptions_(input,principal);
    case 'mnCatalogSetupProductPackaging':
      return mnCatalogSetupProductPackaging_(input,principal);
    case 'mnCatalogSaveCustomerUnitPref':
      return mnCatalogSaveCustomerUnitPref_(input,principal);
    case 'mnCatalogGetCustomerUnitPreference':
      return mnCatalogGetCustomerUnitPreference_(input,principal);
    case 'mnCatalogSetStatus':
      return mnCatalogSetStatus_(body.table,body.id,body.status,body.reason,principal);

    case 'mnOrderCreateDraft':
      return mnOrderCreateDraft_(input,principal);
    case 'mnOrderGetDetail':
      return mnOrderGetDetail_(body.orderId,principal);
    case 'mnOrderList':
      return mnOrderList_(body.filters,principal);
    case 'mnOrderConfirm':
      return mnOrderConfirm_(body.orderId,body.reason,principal);
    case 'mnOrderCancel':
      return mnOrderCancel_(body.orderId,body.reason,principal);

    case 'mnInventoryCreateWarehouse':
      return mnInventoryCreateWarehouse_(input,principal);
    case 'mnInventoryListWarehouses':
      return mnInventoryListWarehouses_(principal);
    case 'mnInventorySetWarehouseStatus':
      return mnInventorySetWarehouseStatus_(body.warehouseId,body.status,body.reason,principal);
    case 'mnInventoryCreateStockReceipt':
      return mnInventoryCreateStockReceipt_(input,principal);
    case 'mnInventoryConfirmStockReceipt':
      return mnInventoryConfirmStockReceipt_(body.receiptId,body.reason,principal);
    case 'mnInventoryGetStockBalance':
      return mnInventoryGetStockBalance_(body.warehouseId,body.productId,principal);
    case 'mnInventoryGetProductAvailability':
      return mnInventoryGetProductAvailability_(body.productId,principal);
    case 'mnInventoryCreateInboundReservation':
      return mnInventoryCreateInboundReservation_(input,principal);
    case 'mnInventoryAllocateOrder':
      return mnInventoryAllocateOrder_(body.orderId,body.warehouseId,body.idempotencyKey,principal);
    case 'mnInventoryReleaseOrderReservations':
      return mnInventoryReleaseOrderReservations_(body.orderId,body.reason,principal);
    case 'mnInventoryRequestStockAdjustment':
      return mnInventoryRequestStockAdjustment_(input,principal);
    case 'mnInventoryReviewStockAdjustment':
      return mnInventoryReviewStockAdjustment_(body.adjustmentRequestId,body.decision,body.reviewNote,principal);
    case 'mnInventoryGetStaffWorkspace':
      return mnInventoryGetStaffWorkspace_(principal);

    case 'mnDeliveryCreateVehicle':
      return mnDeliveryCreateVehicle_(input,principal);
    case 'mnDeliveryPlanShipment':
      return mnDeliveryPlanShipment_(input,principal);
    case 'mnDeliveryDispatchShipment':
      return mnDeliveryDispatchShipment_(body.shipmentId,principal);
    case 'mnDeliveryUpdateItem':
      return mnDeliveryUpdateItem_(body.shipmentItemId,input,principal);
    case 'mnDeliveryAddProof':
      return mnDeliveryAddProof_(input,principal);
    case 'mnDeliveryRecordDriverLocation':
      return mnDeliveryRecordDriverLocation_(input,principal);
    case 'mnDeliveryStartGpsShare':
      return mnDeliveryStartGpsShare_(body.shipmentId,principal);
    case 'mnDeliveryStopGpsShare':
      return mnDeliveryStopGpsShare_(body.shipmentId,principal);
    case 'mnDeliveryGetShipment':
      return mnDeliveryGetShipment_(body.shipmentId,principal);
    case 'mnDeliveryListMyShipments':
      return mnDeliveryListMyShipments_(principal);
    case 'mnDeliveryListOperationalShipments':
      return mnDeliveryListOperationalShipments_(principal);
    case 'mnDeliveryGetPlanningBoard':
      return mnDeliveryGetPlanningBoard_(principal);
    case 'mnDeliveryAssignDriver':
      return mnDeliveryAssignDriver_(body.shipmentId,body.driverUserId,body.vehicleId,body.reason,principal);
    case 'mnDeliverySetVehicleStatus':
      return mnDeliverySetVehicleStatus_(body.vehicleId,body.status,body.reason,principal);
    case 'mnDeliveryCancelShipment':
      return mnDeliveryCancelShipment_(body.shipmentId,body.reason,principal);
    case 'mnDeliveryCloseShipment':
      return mnDeliveryCloseShipment_(body.shipmentId,body.reason,principal);
    case 'mnDeliveryListStaffResources':
      return mnDeliveryListStaffResources_(principal);

    case 'mnFinanceCreateReceipt':
      return mnFinanceCreateReceipt_(input,principal);
    case 'mnFinanceConfirmReceipt':
      return mnFinanceConfirmReceipt_(body.receiptId,body.reason,principal);
    case 'mnFinanceAllocateReceipt':
      return mnFinanceAllocateReceipt_(input,principal);
    case 'mnFinanceReverseReceiptAllocation':
      return mnFinanceReverseReceiptAllocation_(body.allocationId,body.reason,principal);
    case 'mnFinancePostSupplierLedgerEntry':
      return mnFinancePostSupplierLedgerEntry_(input,principal);
    case 'mnFinanceReverseSupplierLedgerEntry':
      return mnFinanceReverseSupplierLedgerEntry_(body.entryId,body.reason,principal);
    case 'mnFinanceGetSupplierLedger':
      return mnFinanceGetSupplierLedger_(body.counterpartyCode,principal);
    case 'mnFinanceGetCustomerLedger':
      return mnFinanceGetCustomerLedger_(body.customerId,principal);
    case 'mnFinanceCreateVatRequest':
      return mnFinanceCreateVatRequest_(input,principal);
    case 'mnFinanceReviewVatRequest':
      return mnFinanceReviewVatRequest_(body.requestId,body.decision,body.note,principal);
    case 'mnFinanceRecordEInvoice':
      return mnFinanceRecordEInvoice_(input,principal);
    case 'mnFinanceGetLoyaltyBalance':
      return mnFinanceGetLoyaltyBalance_(body.customerId||principal.customerId,principal);
    case 'mnFinanceAdjustLoyalty':
      return mnFinanceAdjustLoyalty_(input,principal);
    case 'mnFinanceRedeemReward':
      return mnFinanceRedeemReward_(input,principal);
    case 'mnFinanceGetStaffWorkspace':
      return mnFinanceGetStaffWorkspace_(principal);
    case 'mnDebtHandoverGetWorkspace':
      return mnDebtHandoverGetWorkspace_(body.filters,principal);
    case 'mnDebtHandoverCreateBatch':
      return mnDebtHandoverCreateBatch_(input,principal);
    case 'mnDebtHandoverRespond':
      return mnDebtHandoverRespond_(input,principal);
    case 'mnDebtHandoverLogFollowUp':
      return mnDebtHandoverLogFollowUp_(input,principal);
    case 'mnDebtHandoverSubmitCollection':
      return mnDebtHandoverSubmitCollection_(input,principal);
    case 'mnDebtHandoverConfirmCollection':
      return mnDebtHandoverConfirmCollection_(input,principal);
    case 'mnDebtHandoverReconcileSlip':
      return mnDebtHandoverReconcileSlip_(input,principal);
    case 'mnDebtHandoverManageBatch':
      return mnDebtHandoverManageBatch_(input,principal);
    case 'mnDebtHandoverScanImage':
      return mnDebtHandoverScanImage_(input,principal);

    case 'mnAuthzAssignRole':
      return mnAuthzAssignRoleToUser_(body.userId,body.roleCode,body.reason,principal);
    case 'mnAuthzRevokeRole':
      return mnAuthzRevokeRoleFromUser_(body.userId,body.roleCode,body.reason,principal);

    case 'mnPromotionCreateNotice':
      return mnPromotionCreateNotice_(input,principal);
    case 'mnPromotionReviewNotice':
      return mnPromotionReviewNotice_(body.noticeId,body.decision,body.note,principal);
    case 'mnPromotionCreateCampaign':
      return mnPromotionCreateCampaign_(input,principal);
    case 'mnPromotionCreateWindow':
      return mnPromotionCreateWindow_(input,principal);
    case 'mnPromotionCreateRule':
      return mnPromotionCreateRule_(input,principal);
    case 'mnPromotionReviewRule':
      return mnPromotionReviewRule_(body.ruleId,body.decision,principal);
    case 'mnPromotionCreateBenefit':
      return mnPromotionCreateBenefit_(input,principal);
    case 'mnPromotionApproveCampaign':
      return mnPromotionApproveCampaign_(body.campaignId,principal);
    case 'mnPromotionSetCampaignStatus':
      return mnPromotionSetCampaignStatus_(body.campaignId,body.status,body.reason,principal);
    case 'mnPromotionRecordEvaluation':
      return mnPromotionRecordEvaluation_(input,principal);
    case 'mnPromotionListCampaigns':
      return mnPromotionListCampaigns_(body.filters,principal);
    case 'mnPromotionListCustomerCampaigns':
      return mnPromotionListCustomerCampaigns_(body.filters,principal);
    case 'mnPromotionGetAdminWorkspace':
      return mnPromotionGetAdminWorkspace_(principal);
    case 'mnSnapshotStartTableExport':
      return mnSnapshotCreateTableExport_(input,principal);
    case 'mnSnapshotContinueTableExport':
      return mnSnapshotContinueTableExport_(body.snapshotId,principal);
    case 'mnSnapshotGetStatus':
      return mnSnapshotGetStatus_(body.snapshotId,principal);
    case 'mnCatalogBulkUpsert':
      return mnCatalogBulkUpsert_(input,principal);
    case 'mnCrmBulkCreateCustomers':
      return mnCrmBulkCreateCustomers_(input,principal);
    case 'mnMediaList':
      return mnMediaList_(body.filters,principal);
    case 'mnMediaSaveDriveAsset':
      return mnMediaSaveDriveAsset_(input,principal);
    case 'mnMediaBindToEntity':
      return mnMediaBindToEntity_(input,principal);
    case 'mnMediaExportManifest':
      return mnMediaExportManifest_(body.filters,principal);
    case 'mnCrmSaveTierRule':
      return mnCrmSaveTierRule_(input,principal);
    case 'mnFinanceSaveReward':
      return mnFinanceSaveReward_(input,principal);
    case 'mnFinanceReviewRedemption':
      return mnFinanceReviewRedemption_(body.redemptionId,body.decision,body.notes,principal);
    case 'mnFinanceSaveLoyaltyProgram':
      return mnFinanceSaveLoyaltyProgram_(input,principal);
    case 'mnPromotionAddRuleProduct':
      return mnPromotionAddRuleProduct_(input,principal);
    case 'mnPromotionAddStackingRule':
      return mnPromotionAddStackingRule_(input,principal);
    case 'mnPromotionAddAudienceRule':
      return mnPromotionAddAudienceRule_(input,principal);
    case 'mnPromotionCreateDispatch':
      return mnPromotionCreateDispatch_(input,principal);
    case 'mnPromotionSaveClaim':
      return mnPromotionSaveClaim_(input,principal);
    case 'mnOpsGetWorkspace':
      return mnOpsGetWorkspace_(principal);
    case 'mnOpsSaveWorkSchedule':
      return mnOpsSaveWorkSchedule_(input,principal);
    case 'mnOpsManageBacklogBatch':
      return mnOpsManageBacklogBatch_(input,principal);
    case 'mnOpsMarkNotificationRead':
      return mnOpsMarkNotificationRead_(body.notificationId,body.markAll,principal);
    case 'mnOpsSaveSystemSetting':
      return mnOpsSaveSystemSetting_(input,principal);
    default:
      throw new Error('API action không được hỗ trợ.');
  }
}

function mnApiFailure_(code,message,requestId) {
  return {success:false,code:code,message:message,requestId:requestId};
}

function mnApiJson_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Never echo secrets, tokens, source rows or raw internal exception details. */
function mnApiPublicError_(error) {
  const fallback = {
    code: 'INTERNAL_ERROR',
    message: 'Hệ thống chưa thể xử lý yêu cầu. Vui lòng thử lại sau.'
  };
  if (!error || !error.isMnAppError) {
    const legacyMsg = mnApiPublicErrorMessage_(error);
    if (legacyMsg !== fallback.message) {
      return { code: 'REQUEST_REJECTED', message: legacyMsg };
    }
    return fallback;
  }
  const code = String(error.mnCode || 'REQUEST_REJECTED');
  if (code === 'INTERNAL_ERROR') return fallback;
  const rawMessage = String(error.message || '').trim();
  if (!rawMessage || rawMessage.length > 240 || /[a-f0-9]{48,}/i.test(rawMessage)) {
    return { code: code, message: fallback.message };
  }
  return { code: code, message: rawMessage };
}

function mnApiPublicErrorMessage_(error) {
  const message=String(error&&error.message?error.message:'');
  const publicMessages=[
    'Số điện thoại chưa hợp lệ.','Vui lòng nhập họ tên.',
    'Mật khẩu cần có ít nhất 6 ký tự.',
    'Số điện thoại này đã có tài khoản. Vui lòng đăng nhập.',
    'Vui lòng nhập số điện thoại và mật khẩu.',
    'Số điện thoại hoặc mật khẩu không đúng.',
    'Tài khoản chưa được phân quyền hoạt động.',
    'Tài khoản khách hàng chưa được kích hoạt.'
  ];
  if(publicMessages.includes(message)) return message;
  if(message==='Request body không được để trống.'||
    message==='Request body phải là một JSON object.'||
    message==='Request body vượt giới hạn cho phép.') return message;
  return 'Hệ thống chưa thể xử lý yêu cầu. Vui lòng thử lại sau.';
}
