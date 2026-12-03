/**
 * MN_PPTANSAIGON – Backend 2 independent Web App entry point.
 *
 * Deploy this folder as a standalone Apps Script project. Do not include
 * gas/src (Backend 1) in that project. Blogger/Cloudflare must call this
 * deployment only after its TEST contract has been verified.
 *
 * Current exposed routes are deliberately limited to health + customer auth.
 * No business mutation route is enabled until its service, RBAC and scope
 * checks have passed the TEST acceptance suite.
 */

const MN_API = Object.freeze({
  VERSION: 'v1',
  MAX_BODY_CHARS: 65536,
  ACTIONS: Object.freeze({
    mnAuthRegister: Object.freeze({ method: 'POST', handler: 'AUTH' }),
    mnAuthLogin: Object.freeze({ method: 'POST', handler: 'AUTH' }),
    mnAuthStaffLogin: Object.freeze({ method: 'POST', handler: 'AUTH' }),
    mnAuthMe: Object.freeze({ method: 'POST', handler: 'AUTH' }),
    mnAuthLogout: Object.freeze({ method: 'POST', handler: 'AUTH' })
  })
});

/** Public, non-sensitive health endpoint. */
function doGet(e) {
  const action = String((e && e.parameter && e.parameter.action) || 'health');
  if (action !== 'health') {
    return mnApiJson_({
      success: false,
      code: 'ROUTE_NOT_FOUND',
      message: 'API route không tồn tại.',
      requestId: mnId_()
    });
  }
  return mnApiJson_({
    success: true,
    service: MN.APP_CODE,
    backend: 'BACKEND_2',
    apiVersion: MN_API.VERSION,
    status: 'READY'
  });
}

/** Independent POST dispatcher for Backend 2. */
function doPost(e) {
  const requestId = mnId_();
  try {
    const raw = e && e.postData ? String(e.postData.contents || '') : '';
    mnAssert_(raw.length > 0, 'Request body không được để trống.');
    mnAssert_(raw.length <= MN_API.MAX_BODY_CHARS, 'Request body vượt giới hạn cho phép.');

    let body;
    try {
      body = JSON.parse(raw);
    } catch (parseError) {
      return mnApiJson_(mnApiFailure_('INVALID_JSON', 'Request body phải là JSON hợp lệ.', requestId));
    }
    mnAssert_(body && typeof body === 'object' && !Array.isArray(body),
      'Request body phải là một JSON object.');

    const action = String(body.action || '');
    const route = MN_API.ACTIONS[action];
    if (!route || route.method !== 'POST') {
      return mnApiJson_(mnApiFailure_('ROUTE_NOT_FOUND', 'API action không được hỗ trợ.', requestId));
    }

    // Authentication service validates the session for mnAuthMe/logout.
    // This route registry is not yet a substitute for staff RBAC.
    mnAssert_(route.handler === 'AUTH', 'API handler chưa được triển khai.');
    const result = mnAuthDispatch_(body);
    if (result && typeof result === 'object') {
      result.requestId = requestId;
      return mnApiJson_(result);
    }
    return mnApiJson_({
      success: true,
      data: result,
      requestId: requestId
    });
  } catch (error) {
    // Do not log or echo request bodies, passwords, session tokens or secrets.
    const message = mnApiPublicErrorMessage_(error);
    return mnApiJson_(mnApiFailure_('REQUEST_REJECTED', message, requestId));
  }
}

function mnApiFailure_(code, message, requestId) {
  return {
    success: false,
    code: code,
    message: message,
    requestId: requestId
  };
}

function mnApiJson_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}


/** Expose only reviewed customer-facing validation messages. */
function mnApiPublicErrorMessage_(error) {
  const message = String(error && error.message ? error.message : '');
  const publicMessages = [
    'Số điện thoại chưa hợp lệ.',
    'Vui lòng nhập họ tên.',
    'Mật khẩu cần có ít nhất 6 ký tự.',
    'Số điện thoại này đã có tài khoản. Vui lòng đăng nhập.',
    'Vui lòng nhập số điện thoại và mật khẩu.',
    'Số điện thoại hoặc mật khẩu không đúng.',
    'Tài khoản chưa được phân quyền hoạt động.',
    'Tài khoản khách hàng chưa được kích hoạt.'
  ];
  if (publicMessages.includes(message)) return message;
  if (message === 'Request body không được để trống.' ||
      message === 'Request body phải là một JSON object.' ||
      message === 'Request body vượt giới hạn cho phép.') return message;
  return 'Hệ thống chưa thể xử lý yêu cầu. Vui lòng thử lại sau.';
}
