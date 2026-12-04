# ARCHITECTURE UNIFICATION & IMPLEMENTATION GAP REGISTER
## MN_PPTANSAIGON — audit baseline 2026-12-03

> Status: static source audit; no production deployment, no live GAS execution.
> Target: `feature/blogger-cdn-assets`.
> This document records observed code, not intended functionality. A schema or synthetic test is not proof that a production workflow is implemented.

## 1. Executive decision

The project decision is to develop **Backend 2 (`gas/db/`) as the sole product backend** for MN_PPTANSAIGON.

1. **Backend 1 — legacy reference only:** `gas/src/00_Config.gs` through `gas/src/12_Application.gs`. It contains historical KV Debt & VAT V2.5 workflows, legacy sheet helpers, import queue, payments, VAT and snapshots. Keep this code unchanged. Read it only when a business rule, historical behavior or algorithm is useful as a reference.
2. **Backend 2 — active development:** `gas/db/`, with 78 business schemas, four infrastructure tabs, the schema-driven Sheets adapter, KiotViet source archive, CRM, authentication service and integrity audits. All future product capabilities must be designed and implemented here.

This is not a dual-backend integration project. Backend 1 is not a runtime dependency, compatibility layer, data owner or target for new features. Backend 2 will independently reimplement any required capabilities after their business rules have been reviewed and adapted to its data model.

**Non-negotiable boundary:** do not modify, merge, extend or delete Backend 1. Do not connect new Backend 2 business flows to legacy handlers or legacy tables.

## 2. Verified implementation inventory

| Area | Source observed | Current evidence | Status |
|---|---|---|---|
| Schema registry / Sheets adapter | `gas/db/01_SchemaRegistry.gs`, `02_Database.gs` | Typed schema, PK/unique/FK validation, lock, journal, idempotency helpers | Implemented foundation; Sheets is not ACID |
| 78-table schema | `gas/db/schema/*.gs` | Platform, CRM, catalog, orders, KiotViet, inventory, delivery, finance/loyalty, operations, promotions | Schema only; not equivalent to working service |
| KiotViet inbound customer archive | `gas/db/services/10_KiotVietImport.gs` | Stage/audit/commit, immutable source versions, scope filtering and phone normalization | Implemented for customer import; not proof of all KV order/item import workflows |
| CRM | `gas/db/services/11_CRMService.gs` | Customer creation, Sales owner assignment, possible-duplicate search | Partial service; authorization, atomicity and full CRM lifecycle remain |
| Integrity audits | `12_DataIntegrityAudit.gs`, `13_RelationalIntegrityAudit.gs` | Read-only identifier and relational checks | Implemented and passed in supplied test run |
| Synthetic business-flow runner | `15_SyntheticBusinessFlowStages.gs` | Creates fixtures and checks schema/invariants across staged flows | Test harness only; it inserts synthetic rows and does not implement production services |
| Legacy API | `gas/src/04_ApiGateway.gs` | `doGet`, `doPost`, legacy action dispatch | Exists, but belongs to legacy data model |
| Legacy security | `gas/src/02_Security.gs` | `validateActionPayload_` checks only supported action names | **Not authentication or authorization** |
| Legacy order/payment/VAT | `gas/src/05_Orders.gs`, `06_Payments.gs`, `08_VAT.gs` | Direct legacy sheet reads/writes | Legacy workflows; not wired to new MN tables |
| Backend 2 API Gateway | `gas/db/06_ApiGateway.gs` | Independent `doGet/doPost`, health route, customer/staff auth routes, JSON/error handling, request IDs | 97-action allowlist (5 auth + 92 business/admin), server-side session/principal dispatch and safe errors; Apps Script TEST runtime and proxy E2E pending |
| Backend 2 authorization primitives | `gas/db/services/17_AuthorizationService.gs`, `19_AuthorizationSeed.gs` | Resolve session principal, active role/permission joins, default-deny checks, initial customer/order/shipment scope predicates, idempotent role/permission catalogue | Protected service routes use permission/scope checks; 6 roles, 77 permissions and 140 grants are seeded by an idempotent helper; TEST workbook seed and runtime regression pending |
| Backend 2 catalog/pricing/tax/delivery | `gas/db/services/20_CatalogPricingService.gs` | Catalog master data, customer/quantity/time price selection, tax-rule selection/calculation, address-derived delivery zones, delivery-fee selection/calculation, soft status changes | Protected API routes are wired; price/VAT/fee selection uses configured rules and deterministic conflict rejection; no GAS runtime; `tax_rate` uses percentage points (8 = 8%); surcharge JSON intentionally unsupported |
| Backend 2 Sales Orders | `gas/db/services/21_SalesOrderService.gs` | Idempotent draft creation, immutable price/tax/delivery snapshots, recoverable child writes, confirm/cancel events and scope checks | Protected API route wired; order confirm posts a deterministic CustomerLedger debit; no GAS runtime or end-to-end order/stock/payment tests; draft editing/discount remains pending |
| Backend 2 KiotViet order importer | `gas/db/services/22_KiotVietOrderImport.gs` | Exact 39-column A:AM XLSX mapping, handling-branch scope, staging/audit/commit, versioned source orders/items, note reviews and retryable writes | Source implementation/static syntax checked; no actual XLSX runtime test in this GAS project; fingerprint ambiguity and source-line removal deliberately require manual review |
| Backend 2 Inventory | `gas/db/services/23_InventoryService.gs`, `gas/db/schema/05_Inventory.gs` | Warehouse and receipts, append-only stock movements, physical availability, FIFO allocation, inbound-to-received auto-conversion, release and two-person adjustments | Protected API routes wired; receipt/stock/allocation flows integrate with shipment issue and failed-goods return; no GAS runtime or end-to-end stock/order/shipment test |
| Backend 2 Delivery | `gas/db/services/24_DeliveryService.gs`, `gas/db/schema/06_Delivery.gs` | Idempotent shipment planning, vehicle/driver assignment, load capacity, stock issue at dispatch, delivery results, stock return, proof and assigned-driver GPS | Source implementation and syntax checked; needs runtime tests, GPS retention/rate controls and route-distance provider |
| Backend 2 Finance/Loyalty | `gas/db/services/25_FinanceLoyaltyService.gs`, `gas/db/schema/07_FinanceLoyalty.gs` | Receipts, allocation, CustomerLedger, VAT requests, e-invoice metadata, loyalty adjustment/redemption | Customer finance workflow source exists; SupplierLedger posting, payment reversal, finite reward-stock reservation and runtime tests remain |
| Backend 2 Promotion governance | `gas/db/services/27_PromotionService.gs`, `gas/db/schema/09_Promotions.gs` | Source notice, campaign, windows, rules/benefits, explicit review, manual evaluation | No automatic eligibility calculation or outbound messaging; source clauses must be confirmed before activation |

## 3. Critical findings

### P0 — API identity is currently caller-controlled in the legacy gateway

Observed in `gas/src/04_ApiGateway.gs`:
- POST accepts a JSON body and dispatches actions after checking the action name.
- The dispatch path forwards values such as `body.user` to business functions.
- No verified session/principal is established by the gateway in the inspected code.

Observed in `gas/src/02_Security.gs`:
- `validateActionPayload_` only checks whether an action belongs to a static allowlist.
- It does not authenticate the caller, resolve a user, check account status, roles, permissions, ownership or scope.

**Consequence:** a client-supplied `user` field must never be treated as a trusted actor identity. The legacy gateway must not be exposed as the authenticated API for the new platform without a security layer.

### P0 — Two persistence models are not interchangeable

Legacy services use `CONFIG.SHEET_NAMES`, legacy helper methods and legacy row structures. New services use `MN_SCHEMA` and `MN_DB` with typed columns, explicit relations and append-only event tables.

**Consequence:** do not route a new-platform action into a legacy function simply because the action name is similar. It can write to the wrong workbook/tables and bypass the new invariants.

### P1 — CRM service is not yet production-complete

Observed in `gas/db/services/11_CRMService.gs`:
- Customer, contact and address inserts are separate writes.
- A failure after the customer insert can leave a partially-created customer aggregate.
- Duplicate search is advisory and is not enforced as a review gate by customer creation.
- Sales assignment takes actor/user IDs as arguments; the service itself does not prove the caller is authorized or that the target is an active Sales user.

**Required completion:** authenticated actor context, permission checks, active-user validation, idempotency key, duplicate-review workflow, and recoverable multi-row operation (or explicit compensation) before the UI can expose this as a production action.

### P1 — Business schemas have no matching production service layer yet

The schema modules define orders, stock receipts, reservations, allocations, shipments, receipts, ledgers, VAT, loyalty and promotions. The staged synthetic runner writes fixture rows to exercise relationships and constraints. It is not a substitute for domain services enforcing transitions and invariants.

## 4. Target architecture

```text
Blogger UI
   |
   | HTTPS JSON; versioned action contract
   v
Backend 2 API Gateway (owned and deployed with Backend 2; no legacy gateway dependency)
   |
   +--> Authentication / session resolution
   |
   +--> RBAC permission + record-scope checks
   |
   +--> Input validation / idempotency / rate limits
   |
   v
Domain services (MN_*Service)
   |
   v
MN_DB adapter -> Google Sheets (single writer)
   |
   +--> AuditLogs / append-only events / TransactionJournal
   |
   +--> Snapshot builder -> public/read-optimized JSON (allowlisted fields only)
```

KiotViet remains inbound-only. Its source archive is not the internal customer ledger, supplier ledger or internal pricing authority. No service in this target design may write to KiotViet.

## 5. Delivery sequence and acceptance gates

### Phase 0 — architecture boundary
- [x] Backend 2 is the only active product backend.
- [x] Backend 1 is reference-only and must remain unchanged.
- [x] Establish no-merge/no-production-deploy rule.
- [ ] Inventory Blogger frontend calls and map each required capability to a Backend 2 contract.
- [x] Add independent Backend 2 `doGet/doPost` and route registry at `gas/db/06_ApiGateway.gs`; do not redirect new routes into Backend 1.\n- [ ] Prove standalone execution in a fresh TEST Apps Script project containing only Backend 2 files; verify Cloudflare/Blogger routing before considering the old live path retired.

### Phase 1 — authentication and authorization (must precede business API)
- Select a verifiable identity mechanism. Do not implement password storage with plain SHA-256 or trust a user ID supplied in request JSON.
- Define session/token issuance, expiry, revocation, CSRF/origin strategy, brute-force controls and account lockout.
- Resolve roles and permissions from `Users`, `Roles`, `Permissions`, `UserRoles` and `RolePermissions`.
- Add record-scope policies: Admin all; Sales only assigned customers/orders; warehouse/dispatcher operational records; drivers only assigned shipments; accountant finance/VAT scopes.
- Ensure every write obtains actor ID from verified server-side context, never from `body.user`.
- Acceptance: anonymous, expired, revoked, disabled, wrong-role and wrong-record-scope requests are denied; allowed requests are audited.

### Phase 2 — core business services
Implement in dependency order:
1. CRM lifecycle and customer contacts/addresses/ownership.
2. Product catalog, units, SKU/barcode and price-list resolution.
3. Internal sales order create/edit/confirm/cancel with immutable price/tax/delivery snapshots.
4. KiotViet order/item source archive and manual source-to-internal-order mapping.
5. Inbound reservations, receipt, physical stock movements and allocation.
6. Shipment planning, driver assignment, proof of delivery and controlled GPS sharing.
7. Receipts, allocations, CustomerLedger and SupplierLedger as separate append-only accounting streams.
8. VAT request/review/e-invoice integration boundary.
9. Loyalty earn/redeem only after delivery and full-payment gates.
10. Promotions and notification dispatch with consent, quiet-hours and deduplication.

Each service must validate state transitions, permissions, FK ownership, quantities, monetary invariants and idempotency before writing.

### Phase 3 — API and Blogger integration
- Publish a versioned API contract and stable response/error envelope.
- Keep public read APIs allowlisted and paginated; never expose the workbook or raw sheet rows.
- Do not expose password hashes, salts, internal notes, ledgers or personal data in public snapshots.
- Add request correlation IDs, audit IDs and idempotency keys.
- Frontend must not hold privileged secrets.

### Phase 4 — operations, snapshots and scale
- Build weekly/monthly/quarterly partitioned JSON snapshots with manifest, version, checksum and retention policy.
- Use IndexedDB only as a client cache; server remains source of truth.
- Measure Sheets quotas, lock contention, row counts and API latency before migrating.
- Keep a repository/service boundary that can later swap the Sheets adapter for Supabase without changing domain rules.

## 6. Non-negotiable business invariants

- Scope is only `MN_PPTANSAIGON`; other NPP records are not included.
- KiotViet synchronization is one-way inbound only.
- KiotViet source snapshots are immutable; unchanged payload does not create a new version.
- Customer CRM identity is internal; source matching is a review suggestion, not automatic merge.
- `kv_pay_points` is loyalty points used to pay, not VND.
- Preserve `kv_line_total`; do not silently recalculate imported source totals.
- SupplierLedger and CustomerLedger remain separate.
- Inbound reservation is not physical stock; only accepted receipt creates stock movement.
- Loyalty accrual/redeem is gated by the approved delivery/payment policy.
- VAT behavior is admin-configured by customer/product group; shipping fees are admin-configured.
- No production workbook, deployment, main-branch merge or external writeback without separate explicit approval.

## 7. Next implementation unit

The Backend 2 source now contains its own `doGet/doPost` entry point and a narrow route registry for health plus customer/staff authentication actions in `gas/db/06_ApiGateway.gs`. Initial RBAC/record-scope primitives are in `gas/db/services/17_AuthorizationService.gs`. The gateway calls `mnAuthDispatch_()` directly and contains no call to Backend 1. Static V8 syntax and mocked route tests passed. This does not yet prove Apps Script runtime, standalone project loading, workbook access or Cloudflare/Blogger end-to-end routing. The previously deployed/live frontend path has not been changed or declared retired. Next: run the authorization seed in TEST, wire principal/permission/scope checks into each service boundary, complete KiotViet order/item archive and inventory/delivery/finance dependencies around the current order service, then standalone TEST validation before enabling business routes.

After the API boundary is independent, harden CRM, then continue KiotViet order/item archive, Inventory, Delivery and Finance. Catalog/Pricing/VAT/Delivery Fee source service has been added in `20_CatalogPricingService.gs`, the first internal Sales Order lifecycle is in `21_SalesOrderService.gs`, the detailed KiotViet source-order importer is in `22_KiotVietOrderImport.gs`, and the Inventory service is in `23_InventoryService.gs`; none is exposed through Gateway or runtime-verified. Never mark a workflow complete solely because its tables exist or synthetic fixture rows pass.


## 8. Frontend contract audit — additional verified gaps

Files inspected: `api.js`, `lotus-api.js`, `auth-modals.js`, and the legacy GAS gateway.

### 8.1 Multiple API origins and incompatible contracts

- `api.js` sends requests to `https://mylotusapiproxy.hieuvq-viettiep.workers.dev/`.
- `lotus-api.js` defines both that proxy and a direct Apps Script deployment URL, with a fallback mechanism.
- `api.js` calls actions such as `getFeaturedProducts`, `getProducts`, `getProduct`, `getCategories`, `getConfig`, `createOrder`, `getOrder`, `registerCustomer`, and `loginCustomer`.
- The inspected legacy `gas/src/04_ApiGateway.gs` GET allowlist is `ping`, `getDashboard`, `getSnapshotManifest`, `getSnapshotDashboard`, `getOrderDetail`, `health`, and `getImportBatchStatus`; its POST dispatcher supports a different legacy action set.
- The new `gas/db` service layer does not yet expose the storefront action contract.

**Consequence:** frontend calls cannot be assumed to reach a compatible backend. A fallback URL is not proof that the same API contract is implemented at both destinations.

### 8.2 Registration/login UX conflicts with the approved business rule

The approved requirement is phone number + password for customer registration/login; email is optional and can be added later. In the inspected `auth-modals.js`:
- Login asks for email or phone.
- Registration currently requires both phone and email.
- Password client-side minimum is six characters.

The current UI therefore does not match the approved account policy. Frontend validation must be corrected only together with the server-side authentication design; changing the browser form alone would not make authentication safe.

### 8.3 No trusted session contract is visible in the inspected client helpers

The inspected API helpers submit `loginCustomer` with credentials, but the inspected snippets do not establish a consistent session-token lifecycle, refresh/revocation contract, or authorization header for subsequent protected calls. This must be verified across the complete proxy/worker and GAS deployment before a new login flow is selected.

### 8.4 Required frontend remediation order

1. Identify which API origin is authoritative and inspect the Cloudflare Worker/proxy source and its upstream deployment contract.
2. Freeze a versioned API contract for public catalog, registration/login, customer profile, cart/order creation and protected account actions.
3. Align the registration form with phone-first, email-optional requirements.
4. Implement server-side identity/session verification and permission checks before enabling any protected mutation.
5. Remove automatic fallback between endpoints unless both endpoints pass the same contract and security acceptance tests.
6. Only then connect Blogger pages to the new `MN_*` service layer.

## 2026-12-03 implementation update — customer authentication MVP

A first customer-authentication slice has now been added on this branch:

- `gas/db/services/16_AuthenticationService.gs`: phone/password registration and login, linked Customers row, PBKDF2-HMAC-SHA256 password hash (10,000 iterations), per-user salt, Script Properties pepper, opaque 30-day session with only its hash stored server-side, current-session lookup and logout revocation.
- `gas/db/06_ApiGateway.gs` now owns a separate Backend 2 `doGet/doPost` entry point and allowlisted POST dispatch for the four `mnAuth*` actions. It calls `mnAuthDispatch_()` directly and does not invoke Backend 1. This is source-level separation only; the old deployed path has not been switched or retired.
- `api.js`, `auth-modals.js`, `lotus-utils.js`: call the new actions, save the session automatically in browser localStorage, restore it on page load, make email optional and revoke on logout.
- Runbook: `gas/db/services/AUTHENTICATION-MVP-RUNBOOK.md`.

This is an MVP implementation, not a production security certification. The Backend 2 gateway source is now independent, and its syntax plus mocked health/unknown-route/invalid-JSON/auth-dispatch tests passed. Apps Script runtime, fresh standalone-project loading, Cloudflare proxy routing, browser end-to-end behavior, failure recovery and concurrent registration remain untested. Existing legacy business actions are not thereby authenticated or authorized; do not treat this login slice as completed RBAC.

Known MVP limitations: no login rate limit/temporary lockout, no password reset, no OTP, no device/session management UI, no HttpOnly cookie, and Sheets does not provide an ACID transaction across Users and Customers inserts. Production deployment remains unapproved.


## 9. Backend ownership policy — confirmed 2026-12-03

- Backend 1 (`gas/src/`) is frozen as a read-only reference for development purposes. No fixes, refactors, feature work, gateway changes or schema integration are planned there.
- Backend 2 (`gas/db/`) is the sole implementation target and the future owner of all required business capabilities, including capabilities that historically existed in Backend 1.
- Reuse business knowledge, not legacy runtime dependencies. Re-specify each adopted workflow against Backend 2 schemas, domain services, authorization rules and data ownership.
- Backend 2 must have its own API entry point and must be deployable/testable without loading Backend 1.
- The current `mnAuth*` route through Backend 1's `doPost` is a known transitional dependency. Move it to Backend 2; do not solve this by adding more behavior to Backend 1.
- No production deployment, production workbook mutation or main-branch merge is authorized by this decision.


## 2026-12-03 source reconciliation — current override

This section supersedes earlier status notes in this audit where they say that business routes or services do not exist.

- Current schema source registers **78 business tables and 220 foreign keys**. The bootstrap and static schema test expected counts have been aligned to 78.
- The previous TEST workbook was created with 76 business tabs. Current source adds `ShipmentEvents` and `LoyaltyPrograms`; run `mnPlanBusinessTables()` and then `mnCreateBusinessTables()` only against the TEST workbook to add/verify those two tabs.
- Backend 2 Gateway now allowlists 97 POST actions (5 authentication + 92 business/admin). All business actions resolve a verified session and derive actor identity from the principal. Service methods enforce permission and record scope. Static route registry/case consistency has been checked.
- Added services: `24_DeliveryService.gs`, `25_FinanceLoyaltyService.gs`, `26_KiotVietCustomerAccessService.gs`, `27_PromotionService.gs`. Delivery dispatch is linked to Inventory stock issue/return. Sales-order confirmation posts a deterministic CustomerLedger debit.
- Static syntax checks passed for Gateway and all 18 service files; no duplicate top-level function names were found in those service files. Schema registry static execution passed 78/78 tables and 220 FKs; static schema tests returned zero failures.
- The prior 25 synthetic business-flow checks had already passed and fixtures were cleaned. They have not been rerun. New code has not been run in Apps Script runtime.
- Remaining: execute the 78-tab TEST workbook update, seed roles/permissions in TEST, Apps Script runtime/regression tests, standalone Web App TEST deployment, Cloudflare/Blogger E2E, automated SupplierLedger reconciliation with KiotViet evidence, outbound promotion dispatch, Drive snapshot runtime/restore and deeper security/load tests.
- No production deployment, main merge or Backend 1 modification is authorized.
