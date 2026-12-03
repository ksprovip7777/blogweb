/**
 * Permission-checked API boundary for the KiotViet customer import helpers.
 * Never accept actor IDs from the browser; derive all actors from principal.
 * Customer import remains stage-only until a separate explicit commit action.
 */
function mnKvImportCustomerXlsxForPrincipal_(fileId,options,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.STAGE');
  options=Object.assign({},options||{});
  delete options.actorId;
  options.actorId=principal.userId;
  options.commit=false;
  return mnKvImportCustomerXlsx(fileId,options);
}

function mnKvInspectCustomerImportForPrincipal_(batchId,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.AUDIT');
  return mnKvInspectCustomerImportBatch(batchId);
}

function mnKvCommitCustomerImportForPrincipal_(batchId,principal) {
  mnAuthzRequirePermission_(principal,'KV_IMPORT.COMMIT');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),
    'Chỉ Admin được commit dữ liệu khách hàng KiotViet.');
  const audit=mnKvInspectCustomerImportBatch(batchId);
  mnAssert_(audit.success,'Batch khách hàng chưa đạt điều kiện commit.');
  return mnKvCommitCustomerImportBatch(batchId,principal.userId);
}

function mnKvReviewCustomerLinkForPrincipal_(linkId,decision,note,principal) {
  mnAuthzRequirePermission_(principal,'KV_CUSTOMER_LINK.REVIEW');
  mnAssert_(mnAuthzHasRole_(principal,'ADMIN'),
    'Chỉ Admin được duyệt liên kết khách hàng nguồn.');
  return mnKvReviewCustomerLink(linkId,decision,principal.userId,String(note||''));
}

function mnKvSuggestCustomerMatchesForPrincipal_(kvCustomerId,principal) {
  mnAuthzRequirePermission_(principal,'KV_SOURCE.READ');
  return mnKvSuggestCustomerMatches(kvCustomerId);
}
