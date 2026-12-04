# API INTEGRATION CONTRACT – MN_PPTANSAIGON BACKEND 2

## 1. Components and boundaries

- Modular source of truth: `gas/db/`.
- Generated Apps Script artifact: `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs`.
- Blogger browser client: `api.js` (legacy API transport) plus `assets/mn-platform/mn-portal.js` (Backend 2 portal).\n- Portal styles: `assets/mn-platform/mn-portal.css`; mounted at `#mn-platform-root` in `theme.xml`.
- Cloudflare Worker template: `workers/backend2-proxy.js` (proxy/CORS layer only; it is not a business backend).
- Data store: the TEST Google Spreadsheet selected by Script Property `MN_DB_SPREADSHEET_ID`.

Backend 1 (`gas/src/`) is frozen and is not part of this contract or the generated bundle.

## 2. HTTP contract

### Health

- Method: GET
- Path/query: `?action=health`
- Response identifies `backend=BACKEND_2`, `apiVersion=v1`, `status=READY`.
- Health must not return workbook IDs, secrets, users, or business data.

### API actions

- Method: POST
- Content-Type: `application/json`
- Required envelope field: `action` (must be present in the Gateway allowlist).
- Business actions require a valid server-side `sessionToken`.
- Authentication actions use their own documented fields and do not accept client-supplied role/actor claims.
- Business service input is passed under `input`. Route-specific identifiers such as `orderId`, `addressId`, `userId`, `roleCode`, `reason`, and list `filters` remain top-level where the dispatcher/service contract expects them.

Example customer business request:

```json
{
  "action": "mnCrmAddCustomerAddress",
  "sessionToken": "<customer-session-token>",
  "input": {
    "label": "Nhà riêng",
    "recipient_name": "Khách TEST",
    "phone": "0900000000"
  }
}
```

Example staff login:

```json
{
  "action": "mnAuthStaffLogin",
  "phone": "0900000001",
  "password": "<test-password>"
}
```

Example Admin creates a staff user:

```json
{
  "action": "mnAuthCreateStaff",
  "sessionToken": "<admin-session-token>",
  "input": {
    "phone": "0900000002",
    "fullName": "Sales TEST",
    "password": "<test-password>",
    "roleCode": "SALES"
  }
}
```

## 3. Session separation

- Customer browser session key: `mn_customer_session_v1`.
- Staff browser session key: `mn_staff_session_v1`.
- Tokens are sent in POST bodies, never query strings.
- The server hashes and resolves session tokens; client-supplied `userId`, `actorId`, `role`, `isAdmin`, or owner values never establish identity or privilege.
- Logout revokes the server session and clears the corresponding browser storage key.
- The current localStorage design is an MVP and remains exposed to same-origin XSS; CSP/output sanitization and stronger session storage remain hardening work.

## 4. Idempotency and retries

- A browser network failure does not prove that a server-side write failed.
- The shared `apiCallWithRetry` helper retries GET/HEAD and the read-only POST action `mnAuthMe` only.
- Other POST operations are attempted once by that helper to avoid blind duplicate writes.
- Create/update operations must still use server-enforced idempotency keys where the domain contract requires them. A one-shot browser request does not replace server-side idempotency.

## 5. Supported Backend 2 action inventory

The authoritative allowlist is `MN_API.ACTIONS` in `gas/db/06_ApiGateway.gs`. At the current source revision it contains 97 POST actions: 5 authentication actions and 92 business/admin actions. The generated bundle must contain the Gateway and every service referenced by its dispatcher.

The old storefront helper `createOrder` in `api.js` is not a Backend 2 allowlisted action. New internal orders must use `createInternalOrderDraft()`, which calls `mnOrderCreateDraft` and requires a customer session plus an `idempotency_key`. Do not route new internal orders through the legacy `createOrder` helper.

## 6. Proxy and deployment contract

- GAS Gateway currently provides health and POST API routes; CORS/preflight is not implemented in GAS.
- Deploy the isolated TEST proxy from `workers/backend2-proxy.js` using the instructions in `workers/README-BACKEND2-TEST.md`. It answers OPTIONS/preflight, restricts exact origins, forwards POST JSON to the TEST Web App URL, and does not log credentials/session tokens.
- Legacy `apiCall()` in `api.js` still points to the existing Worker for frozen KV Debt screens. Backend 2 uses a separate transport `mnBackend2Call()` and reads only `window.MN_BACKEND2_API_URL`; it never falls back to the legacy Worker.\n- The Backend 2 portal remains disconnected until `MN_BACKEND2_API_URL` is configured with the dedicated TEST Worker URL. The portal shows a connection warning while this setting is empty. Do not point it at production.
- Deploy a distinct TEST Web App and TEST Worker route first. Verify health, auth, business actions, browser origin, and error handling before changing any production endpoint.

## 7. Release gate

A TEST release is eligible for user runtime testing only when:
1. GitHub Actions bundle generation succeeds.
2. JavaScript syntax checks pass for all GAS source files, the generated bundle, `api.js`, and `assets/mn-platform/mn-portal.js`; Blogger theme XML parses successfully.
3. The generated bundle contains the current Gateway and all Backend 2 services and excludes Backend 1.
4. The TEST Apps Script project contains only the generated bundle (plus Apps Script-managed project metadata), not a second copy of modular source files.
5. Workbook Script Properties point only to the TEST workbook and private TEST snapshot folder.

These checks do not replace Apps Script runtime, Cloudflare proxy, or Blogger browser end-to-end testing.
