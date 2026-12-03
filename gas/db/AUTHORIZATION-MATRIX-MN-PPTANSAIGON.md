# AUTHORIZATION MATRIX — MN_PPTANSAIGON
## Draft for implementation against Roles / Permissions / UserRoles / RolePermissions

> Status: policy plus Backend 2 authorization primitives and protected route wrappers. The route handlers resolve active sessions, roles and permissions and apply record-scope predicates. The 6-role/77-permission/140-grant seed and Apps Script runtime regression still require TEST execution.

## 1. Security principles

1. Default deny. A user receives only permissions explicitly granted by an active role.
2. The API derives `actor_user_id` from a verified session. Never accept actor identity, role, Sales owner or Admin flag from request JSON.
3. Permission and record scope are separate checks. A permission to read orders does not grant access to every order.
4. All write actions require an active user, active role assignment, permission, valid record scope, and audit event.
5. Revoked sessions and revoked role assignments take effect immediately or within the documented short session-cache interval.
6. Customer-facing identities cannot inherit staff permissions.
7. Admin operations are audited with before/after snapshots and reason where material.
8. No role may perform a KiotViet writeback. The integration is inbound-only by system design.

## 2. Roles

| Role code | Intended users | Default record scope |
|---|---|---|
| `ADMIN` | NPP owner | All MN_PPTANSAIGON records and configuration |
| `SALES` | Sales staff | Assigned customers and their orders; unassigned leads only when explicitly assigned/authorized |
| `WAREHOUSE_DISPATCH` | Warehouse / dispatcher | Inventory, receipts, allocations and shipment planning |
| `DRIVER` | Drivers | Only shipments and shipment items assigned to the driver; limited proof/GPS writes during active delivery |
| `ACCOUNTANT` | Accountant | Receipts, payment allocations, CustomerLedger, SupplierLedger, VAT requests and invoice records; no user/security administration |
| `CUSTOMER` | Storefront customers | Own profile, own addresses, own orders, own payment proofs and own loyalty account |

The number of staff members is configuration, not a hard-coded authorization rule.

## 3. Permission catalogue

Use stable permission codes in `Permissions.permission_code`. Suggested codes:

### Platform / security
- `USER.READ`, `USER.CREATE`, `USER.UPDATE`, `USER.DISABLE`
- `WAREHOUSE.READ`, `WAREHOUSE.MANAGE`
- `ROLE.READ`, `ROLE.MANAGE`
- `PERMISSION.READ`, `PERMISSION.MANAGE`
- `SYSTEM_SETTING.READ`, `SYSTEM_SETTING.MANAGE`
- `AUDIT.READ`

### CRM
- `CUSTOMER.READ`, `CUSTOMER.CREATE`, `CUSTOMER.UPDATE`
- `CUSTOMER.ASSIGN_SALES`, `CUSTOMER.EXPORT`
- `CUSTOMER_LINK.REVIEW`
- `CUSTOMER_ADDRESS.MANAGE`

### Catalogue and pricing
- `PRODUCT.READ`, `PRODUCT.MANAGE`
- `PRICE.READ`, `PRICE.MANAGE`
- `TAX_RULE.READ`, `TAX_RULE.MANAGE`
- `DELIVERY_FEE.READ`, `DELIVERY_FEE.MANAGE`

### Sales orders
- `ORDER.READ`, `ORDER.CREATE`, `ORDER.UPDATE_DRAFT`
- `ORDER.CONFIRM`, `ORDER.CANCEL`
- `ORDER.PRICE_OVERRIDE`, `ORDER.DISCOUNT_OVERRIDE`
- `ORDER.INTERNAL_NOTE`

### KiotViet inbound
- `KV_IMPORT.STAGE`, `KV_IMPORT.AUDIT`, `KV_IMPORT.COMMIT`
- `KV_SOURCE.READ`, `KV_CUSTOMER_LINK.REVIEW`
- No `KV_WRITEBACK` permission is defined.

### Inventory / allocation
- `INVENTORY.READ`, `STOCK_RECEIPT.CREATE`, `STOCK_RECEIPT.CONFIRM`
- `STOCK_ADJUSTMENT.REQUEST`, `STOCK_ADJUSTMENT.APPROVE`
- `ALLOCATION.CREATE`, `ALLOCATION.RELEASE`, `ALLOCATION.READ`

### Delivery
- `SHIPMENT.READ`, `SHIPMENT.PLAN`, `SHIPMENT.ASSIGN_DRIVER`
- `SHIPMENT.DISPATCH`, `SHIPMENT.UPDATE_DELIVERY`
- `DELIVERY_PROOF.CREATE`, `DRIVER_GPS.WRITE_ASSIGNED`

### Finance / VAT / loyalty
- `RECEIPT.READ`, `RECEIPT.CREATE`, `RECEIPT.CONFIRM`
- `PAYMENT.ALLOCATE`, `PAYMENT.REVERSE`
- `CUSTOMER_LEDGER.READ`, `SUPPLIER_LEDGER.READ`, `SUPPLIER_LEDGER.POST`
- `VAT_REQUEST.CREATE`, `VAT_REQUEST.REVIEW`, `EINVOICE.UPDATE`
- `LOYALTY.READ_OWN`, `LOYALTY.ADJUST`, `LOYALTY.REDEEM`

### Promotions and reporting
- `PROMOTION.READ`, `PROMOTION.MANAGE`, `PROMOTION.DISPATCH`
- `REPORT.SALES.READ`, `REPORT.INVENTORY.READ`, `REPORT.FINANCE.READ`, `REPORT.KPI.READ`

## 4. Proposed role-to-permission baseline

Legend: **A** = all records in scope; **O** = own/assigned records; **W** = operational scope; **F** = finance scope; **—** = no grant.

| Domain | Admin | Sales | Warehouse / Dispatcher | Driver | Accountant | Customer |
|---|---:|---:|---:|---:|---:|---:|
| Users / roles / settings | A | — | — | — | — | — |
| Audit logs | A | — | — | — | limited own finance actions only if explicitly granted | — |
| CRM read | A | O | limited recipient/dispatch data | assigned delivery recipient only | limited billing identity | own |
| CRM create/update | A | assigned lead/customer | — | — | — | self-registration / own profile |
| Assign Sales owner | A | — | — | — | — | — |
| Product/catalogue read | A | A | A | assigned shipment item only | A | published products only |
| Product/pricing/tax/fee manage | A | — | — | — | — | — |
| Create/edit draft order | A | O | — | — | — | own cart/order request |
| Confirm/cancel order | A | assigned orders subject to policy | — | — | — | request cancellation only |
| KV import stage/audit/commit | A | — | — | — | — | — |
| Inventory / stock receipt | A | read availability only | W | — | — | — |
| Allocation | A | read own order status | W | — | — | — |
| Shipment planning/assignment | A | read assigned customer orders | W | — | — | — |
| Delivery / proof / GPS | A | read assigned orders | W | assigned shipment only | — | view own proof summary |
| Receipts / allocations | A | create collection request only; no ledger posting | cash handoff evidence only | COD evidence for assigned route only | F | own payment proof |
| CustomerLedger | A | read assigned customer balances | — | — | F | own balance summary |
| SupplierLedger | A | — | — | — | F | — |
| VAT / e-invoice | A | create request for assigned order | — | — | F | create/view own request |
| Loyalty | A | read assigned customer summary | — | — | read for reconciliation | own earn/redeem |
| Promotions | A | read eligible campaign info | — | — | — | view/claim eligible campaign |
| Reports | A | assigned sales/KPI only | operational only | assigned delivery only | finance only | own account summary |

This matrix is intentionally conservative. It is a starting point for explicit seed data, not a reason to grant broad permissions implicitly.

## 5. Mandatory record-scope predicates

- **Sales:** `SalesAssignments.is_current = true` for the authenticated Sales user, or a separately approved unassigned-lead queue. For historical orders, use the order's recorded Sales owner at creation, not the customer's current owner alone.
- **Customer:** every requested `customer_id` must equal the customer linked to the authenticated customer account. Never authorize by phone number supplied in the request.
- **Driver:** shipment must have `driver_user_id = actor_user_id`, and the shipment must be in an active delivery state. GPS write requires the sharing window to be active.
- **Warehouse/dispatcher:** restrict writes to assigned warehouse and operational statuses. Stock adjustment should require a separate approval permission.
- **Accountant:** finance and VAT records only. Do not grant customer assignment, user administration or product price override by default.
- **Admin:** all records within the single NPP scope, not other distributors.

## 6. Sensitive action controls

| Action | Required controls |
|---|---|
| Price / discount override | Dedicated permission, reason, before/after snapshot, audit |
| Confirm / cancel order | Valid state transition, actor scope, idempotency |
| Receive stock | Physical count, damaged/rejected quantities, receiving actor, immutable movement event |
| Stock adjustment | Request + separate approval where practical; reason mandatory |
| Payment allocation | Positive amount, unallocated receipt balance, order/customer match, no over-allocation |
| Payment reversal | Separate permission, reason, append-only reversal event; never delete receipt |
| Loyalty redeem | Available points check under lock, eligible status, append-only point transaction |
| VAT issued status | Accountant permission, invoice number/series/date/provider evidence |
| Export customer/finance data | Separate export permission, audit, minimum fields |
| Driver GPS | Assigned active shipment, purpose limitation, retention policy |

## 7. Implementation and test requirements

Current source implementation:
- `mnSeedAuthorizationCatalog_()` in `19_AuthorizationSeed.gs` seeds six role definitions, 77 unique permissions and 140 baseline role-permission grants idempotently. It never assigns ADMIN to a user and preserves revoked grants. Run only against TEST until reviewed.
- `mnAuthzEnsureCustomerRole_()` assigns only the limited CUSTOMER role at registration/login; staff roles require explicit Admin assignment.
- `23_InventoryService.gs` enforces WAREHOUSE.READ/MANAGE, STOCK_RECEIPT.CREATE/CONFIRM, ALLOCATION.CREATE/RELEASE and separate Admin-only STOCK_ADJUSTMENT.APPROVE.
- `mnAuthzResolvePrincipal_` derives identity and active grants from the verified session and platform tables.
- `mnAuthzRequirePermission_` and `mnAuthzRequireRole_` implement default-deny checks.
- Customer, order and shipment scope predicates are available; every handler must call the matching scope predicate after its permission check.
- Staff login accepts only active STAFF/ADMIN users with at least one active role assignment; client-supplied role fields are ignored.

Before enabling protected API routes:
- Run and verify `mnSeedAuthorizationCatalog_()` in TEST; never duplicate role/permission definitions or silently restore revoked grants. User-role assignments remain a separate explicit admin operation.
- Resolve a verified session to an active `Users` row.
- Resolve active role grants and active permission grants from the database on each request or through a short, revocable cache.
- Apply both permission and record-scope checks inside the service boundary, not only in Blogger UI.
- Derive actor ID exclusively from verified session context.
- Audit denied high-risk actions without logging passwords, tokens or full payment credentials.
- Test anonymous, disabled user, expired session, revoked role, wrong permission, wrong customer, wrong Sales owner, wrong driver, cross-NPP identifier and replayed idempotency key.
- Password verification currently uses the PBKDF2-HMAC-SHA256 implementation in `16_AuthenticationService.gs`; this remains subject to runtime/security review, rate limiting and operational controls.
