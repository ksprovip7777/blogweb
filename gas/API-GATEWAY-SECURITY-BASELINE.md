# API Gateway Security Baseline & Route Inventory

- Project: MN_PPTANSAIGON / Lotus Glass
- Branch: `feature/blogger-cdn-assets`
- Review date: 2026-12-03
- Status: source-level audit; not a runtime or deployment security certification
- Scope: inspected `gas/src/02_Security.gs`, `gas/src/04_ApiGateway.gs`, `gas/db/services/16_AuthenticationService.gs`, `api.js`, and `gas/db/AUTHORIZATION-MATRIX-MN-PPTANSAIGON.md`

## 1. Executive finding

The repository currently contains two API/backend generations:

1. Legacy gateway in `gas/src`.
2. MN database platform and customer-authentication service in `gas/db`.

They are not yet one consistently authenticated API surface. The customer authentication MVP proves only customer registration/login/session restoration/logout logic at source level. It does **not** secure legacy dashboard, order, payment, import, VAT, or other actions.

Do not describe the platform as having complete authentication or RBAC until the middleware and protected routes below are implemented and runtime-tested.

## 2. Observed route inventory

### 2.1 Legacy GET routes

The inspected `doGet` currently exposes these action names:

| Action | Current gateway behavior | Security work required |
|---|---|---|
| `ping` | Returns service/version/time | Public health route; restrict output to non-sensitive metadata |
| `health` | Calls system health function | Review whether diagnostics disclose internal data |
| `getDashboard` | Returns dashboard data | Require staff session, permission and record scope |
| `getSnapshotManifest` | Returns snapshot manifest | Decide public vs staff-only fields; default to staff-only until reviewed |
| `getSnapshotDashboard` | Returns period dashboard | Require staff session, permission and record scope |
| `getOrderDetail` | Returns order detail by supplied ID | Require authenticated actor and ownership/assignment scope |
| `getImportBatchStatus` | Returns import batch status | Require import permission and NPP scope |

The gateway code shown in this review does not resolve an authenticated actor or enforce role/record-scope checks for these GET routes. Actual exposure depends on the deployed Web App access setting and any proxy-level controls; deployment settings have not been verified.

### 2.2 MN customer-authentication POST routes

These actions are dispatched before the legacy action allowlist and legacy request lock:

- `mnAuthRegister`
- `mnAuthLogin`
- `mnAuthMe`
- `mnAuthLogout`

They validate their own fields in the authentication service and are intended as public customer-account actions. They must remain isolated from staff-only permissions. The gateway bypass is deliberate for this auth slice, not a general exemption for future actions.

### 2.3 Legacy POST routes

The inspected `validateActionPayload_` checks only whether the action name is in a static allowlist. It does not authenticate the caller or authorize the requested record. The current allowlist is:

- `importOrders`
- `enqueueImportChunk`
- `uploadEvidence`
- `retryImportBatch`
- `saveDeliveryAndPayment`
- `saveTaxProfile`
- `createVatRequest`
- `accountantUpdateVat`
- `clearNeedRecheck`
- `importHandoverDebtSlips`
- `reconcileHandoverSlip`
- `applyMultiOrderPayment`

The dispatch code passes caller-supplied `body.user` to some legacy functions. Such a field is untrusted input and must never be treated as proof of identity, role, or authorization. It must eventually be replaced by a server-derived actor context.

### 2.4 Frontend/backend contract mismatch

The inspected `api.js` calls these storefront actions:

- GET: `getFeaturedProducts`, `getProducts`, `getProduct`, `getCategories`, `getConfig`, `getOrder`
- POST: `createOrder`
- Customer authentication: the four `mnAuth*` actions above

The inspected legacy GAS gateway does not list the storefront GET actions or `createOrder`. The Cloudflare proxy may route to another deployment or code version, but this has not been verified. Do not assume the frontend and this gateway are connected to the same deployment until the proxy target and deployed script version are checked.

## 3. Required target request pipeline

Every protected request must pass through the same server-side sequence:

1. Parse request and enforce payload size/content type.
2. Resolve the action from a versioned route registry.
3. Validate the action-specific request schema.
4. Resolve the session token to an active user; never accept actor identity from JSON.
5. Resolve active role assignments and permissions.
6. Check record scope independently of permission (customer ownership, Sales assignment, driver shipment assignment, operational/finance scope).
7. Invoke the domain service with a trusted `actorContext`.
8. Apply idempotency to retryable writes.
9. Append audit outcome without logging passwords, raw session tokens, or other secrets.
10. Return a stable response envelope and safe error code.

Default behavior is deny. Frontend hiding is not an authorization control.

## 4. Route classification for implementation

| Route group | Authentication | Authorization |
|---|---|---|
| Health/ping | Public, narrowly scoped | No internal diagnostics or data |
| Customer register/login | Public | Input validation, duplicate protection, abuse controls |
| Customer session restore/logout | Customer session | Session must resolve to active CUSTOMER |
| Customer profile/order/loyalty | Customer session | Own customer records only |
| Staff dashboard and operational reads | Staff session | Explicit permission + record scope |
| Staff writes (orders, stock, delivery, finance, VAT) | Staff session | Explicit permission + state transition + scope + audit |
| KiotViet import | Staff session | Explicit import permission; inbound-only |
| Admin/security configuration | Staff session | ADMIN-only permission and audit |

## 5. Implementation sequence

### Phase A — route registry and trusted actor context
- Add a single route registry with action, HTTP method, audience, authentication mode, permission code, request validator, and handler.
- Add a session resolver that returns a server-created immutable actor context.
- Reject client-supplied `user`, `userId`, `role`, `isAdmin`, or Sales-owner claims when they are used as authorization inputs.
- Keep the current four customer-auth actions explicitly public/session routes; do not allow arbitrary actions to bypass the registry.

### Phase B — executable RBAC
- Seed roles and permission definitions idempotently.
- Resolve active `UserRoles` and `RolePermissions`.
- Apply default deny and independent record-scope predicates.
- Ensure CUSTOMER cannot receive staff roles; DRIVER and ACCOUNTANT cannot cross into unrelated domains.
- Never create a `KV_WRITEBACK` permission.

### Phase C — migrate routes in controlled groups
1. Health and read-only public catalogue.
2. Customer-owned profile and order routes.
3. Staff CRM and order routes.
4. Inventory, allocation and delivery.
5. Finance, VAT, loyalty and promotions.
6. KiotViet import and admin/security routes.

Each route is enabled only after tests pass. Do not globally switch off legacy routes until the replacement routes and frontend/proxy routing have been verified.

### Phase D — retire legacy identity claims
- Remove use of caller-supplied `body.user` for actor attribution.
- Use `actorContext.userId` generated by the gateway.
- Keep compatibility adapters only where required and document their removal date.

## 6. Minimum security regression tests

- Anonymous caller cannot access staff dashboard, order detail, import status, or any staff write route.
- Customer session cannot call staff routes.
- Customer A cannot read or mutate Customer B's profile, addresses, orders, payments, or loyalty.
- Disabled user, expired session, deleted customer profile, revoked role and revoked permission are denied.
- Sales user cannot access an unassigned customer/order.
- Driver cannot access a shipment assigned to another driver or write GPS outside an active delivery.
- Accountant cannot administer users, change product prices, or manage inventory.
- Warehouse/dispatcher cannot read or mutate finance ledgers unless explicitly granted.
- Caller-supplied `user`, `userId`, `role`, `isAdmin` cannot elevate privileges or alter audit attribution.
- Replayed writes respect idempotency and do not duplicate financial or stock events.
- Error/log output contains no password, raw token, pepper, or payment credential.
- No route can write back to KiotViet.

## 7. Explicit non-goals for this step

- Do not change production deployment settings.
- Do not disable existing legacy endpoints before the replacement path is verified.
- Do not add OTP, password reset, multi-device management UI, or other deferred customer UX features in this phase.
- Do not claim the current customer-auth MVP is a complete RBAC implementation.
- Do not run migrations or alter workbook data as part of this source-level baseline.

## 8. Exit criteria

This baseline is complete when:
- Every API action is present in the route registry.
- Every protected route uses the shared session resolver and RBAC/scope middleware.
- Actor identity comes only from the verified session.
- All security regression tests pass on an isolated TEST Apps Script project and TEST workbook.
- Cloudflare proxy target, GAS deployment version, and Blogger frontend contract are verified end-to-end.
- Production rollout is separately approved by the owner.
