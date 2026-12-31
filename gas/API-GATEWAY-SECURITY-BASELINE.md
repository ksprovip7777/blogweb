# Backend 2 API Security Baseline & Route Plan

- Project: MN_PPTANSAIGON
- Branch: `feature/blogger-cdn-assets`
- Review date: 2026-12-03
- Status: source-level baseline; not a runtime or deployment security certification

## 1. Architecture decision

**Backend 2 (`gas/db/`) is the only active product backend.** Backend 1 (`gas/src/`) is frozen and retained solely as a historical/business-rule reference. Do not modify Backend 1, add routes to it, or make Backend 2 depend on its handlers or legacy tables.

Backend 2 must own its complete API boundary: request entry point, route registry, authentication/session resolution, RBAC, record-scope checks, validation, idempotency, audit and response envelope. It must be independently deployable and testable without loading Backend 1.

## 2. Current implementation facts and known coupling

- `gas/db/services/16_AuthenticationService.gs` contains the customer authentication MVP: phone/password registration and login, optional email, PBKDF2-HMAC-SHA256 password hash, per-user salt, Script Properties pepper, opaque 30-day session and logout revocation.
- `gas/db/06_ApiGateway.gs` provides Backend 2's independent `doGet/doPost`, a public health route and a 97-action POST allowlist (5 auth + 92 business/admin). Business actions resolve a server-side session, derive actor from principal and dispatch only to Backend 2 domain services; no Backend 1 handler is called.
- `gas/db/services/17_AuthorizationService.gs` adds session-to-principal resolution, active role/permission joins, default-deny permission checks and initial customer/order/shipment scope predicates. These primitives are wired into the current business route handlers. The role/permission seed is defined (6 roles, 77 permissions, 140 baseline grants), but must still be run/reviewed in the isolated TEST workbook and the routes still require Apps Script runtime and security regression tests.
- This is source-level independence. A fresh standalone Apps Script TEST project, live Web App deployment, Cloudflare upstream and Blogger end-to-end path have not yet been verified. Do not infer that the old deployed route has been switched or retired.
- Static JavaScript syntax checks passed for the previously changed frontend files. Apps Script runtime, browser end-to-end behavior, proxy routing and deployment configuration have not been verified.
- Staff login, session restoration for CUSTOMER/STAFF/ADMIN, RBAC primitives and protected business routes now exist in Backend 2 source. This is not yet a runtime-verified RBAC/security certification. Existing legacy business actions remain out of scope and are not secured by Backend 2.

## 3. Backend 2 target request pipeline

Every Backend 2 request must pass through one route registry and a shared server-side pipeline:

1. Parse request; enforce method, content type and payload size.
2. Resolve action from the Backend 2 route registry.
3. Validate the action-specific input schema.
4. Resolve session token to an active user; never accept actor identity from request JSON.
5. Resolve active roles and permissions.
6. Enforce record scope independently of permission (customer ownership, Sales assignment, driver shipment assignment and operational/finance scope).
7. Invoke a Backend 2 domain service with a trusted immutable `actorContext`.
8. Apply idempotency to retryable writes.
9. Append audit outcome without logging passwords, raw session tokens, pepper or payment credentials.
10. Return a stable response envelope and safe error code.

Default behavior is deny. Frontend hiding is not an authorization control.

## 4. Route groups to implement in Backend 2

| Route group | Authentication | Authorization |
|---|---|---|
| Health/ping | Public, narrowly scoped | No internal diagnostics or data |
| Customer register/login | Public | Input validation, duplicate protection and abuse controls |
| Customer session restore/logout | Customer session | Session must resolve to active CUSTOMER |
| Customer profile/order/loyalty | Customer session | Own customer records only |
| Public product catalogue | Public, allowlisted | Only published fields; pagination and rate limits |
| Staff dashboard and operational reads | Staff session | Explicit permission + record scope |
| Staff writes (CRM, orders, stock, delivery, finance, VAT) | Staff session | Explicit permission + state transition + scope + audit |
| KiotViet import | Staff session | Explicit import permission; inbound-only |
| Admin/security configuration | Staff session | ADMIN-only permission and audit |

## 5. Role and record-scope requirements

- ADMIN: all explicitly granted platform operations.
- SALES: assigned customers and related orders only.
- WAREHOUSE/DISPATCHER: receiving, stock, allocation and dispatch operations; no finance access unless separately granted.
- DRIVER: assigned shipments and permitted delivery evidence/GPS actions only.
- ACCOUNTANT: finance, receipts, ledgers and VAT workflows; no user administration or product-price administration unless separately granted.
- CUSTOMER: own profile, addresses, orders, payment records and loyalty only.

Resolve permissions from Backend 2's `Users`, `Roles`, `Permissions`, `UserRoles` and `RolePermissions` data. Never trust `user`, `userId`, `role`, `isAdmin` or owner claims supplied by the client.

## 6. Implementation sequence

### Phase A — independent Backend 2 gateway
- [x] Add Backend 2's own `doGet/doPost` entry points in `gas/db/06_ApiGateway.gs`.
- [x] Add a Backend 2 allowlist with 97 POST actions (5 authentication + 92 business/admin); no Backend 1 handler is called.
- [ ] Load/deploy/test in a fresh Apps Script project containing only Backend 2 files and the TEST workbook.
- [ ] Verify versioned request/response contracts through the TEST Cloudflare/Blogger path.
- [x] Add JSON parsing guards, request IDs, unknown-route rejection and safe generic errors for internal failures.

### Phase B — executable authentication and RBAC
- [x] Add reusable session-to-principal resolution and permission/role checks in `17_AuthorizationService.gs`.
- [x] Add initial record-scope predicates for customer, order and shipment records.
- [x] Add staff login requiring at least one active role assignment.
- [x] Wire session/principal middleware into all currently exposed business routes; service-level permission and record-scope checks are implemented in the current source. Apps Script runtime/security regression remains pending.
- [x] Add idempotent role/permission catalogue seed in `19_AuthorizationSeed.gs`; it does not assign users and preserves revoked grants.
- [ ] Run and verify the 6-role / 77-permission / 140-grant seed against the isolated TEST workbook.
- [x] Apply default deny and independent record-scope predicates in the authorization helpers.
- [ ] Add brute-force protection, password reset/OTP and device/session management UI.
- Do not claim complete authorization until all protected routes pass regression tests.

### Phase C — Backend 2 business routes (source implementation; runtime acceptance pending)
1. Customer profile/CRM and permission-checked KiotViet customer import wrappers.
2. Catalogue, price lists, VAT and delivery fee.
3. Internal orders and inbound-only KiotViet order import.
4. Inventory, inbound reservations, physical receipt and allocation.
5. Shipment, driver assignment, stock issue/return, proof and GPS.
6. Customer receipts, allocation/reversal, CustomerLedger and VAT/e-invoice metadata.
7. Loyalty and promotion source/campaign governance.
8. Remaining outbound promotion dispatch, Drive snapshot runtime/restore, reporting and automated SupplierLedger reconciliation with source evidence.

All listed routes are present in the Backend 2 source allowlist and remain TEST-only. Do not deploy or expose them through production proxy until service-level, authorization, idempotency and runtime regression tests pass.

### Phase D — Blogger integration
- Identify the authoritative Cloudflare proxy/upstream and remove unverified endpoint fallback.
- Map Blogger actions to the versioned Backend 2 contract.
- Test customer registration, login, session restoration, logout, catalogue, order creation and protected account actions end-to-end against TEST.
- Do not expose workbook IDs, raw Sheets rows, password hashes, salts, internal notes or ledgers to the browser.

## 7. Minimum security regression tests

- Backend 2 starts and serves requests without loading Backend 1.
- Anonymous callers cannot access protected customer/staff data or write routes.
- Customer session cannot call staff routes.
- Customer A cannot read or mutate Customer B's profile, addresses, orders, payments or loyalty.
- Disabled user, expired/revoked session, deleted customer profile and revoked role/permission are denied.
- Sales user cannot access an unassigned customer/order.
- Driver cannot access a shipment assigned to another driver.
- Accountant cannot administer users, change product prices or manage inventory unless explicitly granted.
- Warehouse/dispatcher cannot read or mutate finance ledgers unless explicitly granted.
- Caller-supplied identity/role fields cannot elevate privileges or alter audit attribution.
- Replayed writes respect idempotency and do not duplicate financial or stock events.
- Logs contain no password, raw token, pepper or payment credential.
- No route can write back to KiotViet.
- No Backend 2 route reads/writes legacy Backend 1 tables or invokes legacy handlers.

## 8. Explicit non-goals

- Do not modify, refactor, extend, merge or delete Backend 1.
- Do not change production deployment settings or production workbook data.
- Do not add OTP, password reset or multi-device management UI in this phase unless separately approved.
- Do not treat the customer-auth MVP as complete RBAC.
- Do not merge to the main branch or deploy to production without separate explicit approval.

## 9. Exit criteria

- Backend 2 source has an independent API entry point and route registry.
- Standalone Apps Script TEST execution is verified without loading Backend 1.
- No live Blogger/Cloudflare path is assumed migrated until end-to-end tests pass.
- Every protected route uses shared session resolution, RBAC and record-scope middleware.
- Actor identity comes only from a verified session.
- Security regression tests pass on an isolated TEST Apps Script project and TEST workbook.
- Cloudflare proxy target and Blogger frontend contract are verified end-to-end.
- Production rollout is separately approved by the owner.
