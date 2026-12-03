# BACKEND 2 – TWO BLOGGER PORTALS TEST RUNBOOK

## What is mounted

Two separate Blogger themes mount the same Backend 2 portal runtime in distinct modes at `#mn-platform-root`:
- `theme-customer.xml`: customer-only mode (`data-portal-mode="customer"`).
- `theme-internal.xml`: staff-only mode (`data-portal-mode="staff"`).
- Existing `theme.xml` remains the legacy KV Debt V2.5 theme and is not either of the new Blogger sites.
- `api.js`: shared browser helpers, with a dedicated Backend 2 transport.
- `assets/mn-platform/mn-portal.js`: customer and staff portal behavior.
- `assets/mn-platform/mn-portal.css`: responsive presentation.
- Both new theme XML files load pinned jsDelivr assets and configure a separate Worker URL placeholder.

The legacy KV Debt UI remains separate. Its existing `apiCall()` continues to use the legacy Worker; Backend 2 calls never fall back to that URL.

## Current portal capabilities

### Customer
- Register/login/logout with phone and password.
- Restore the customer session on the same browser.
- Browse active products (no public price is shown).
- View own orders.
- Add delivery addresses and set a default address.

### Staff / Admin
- Staff/Admin login/logout with a separate browser session key.
- View orders only within server-authorized scope.
- Drivers can view their assigned shipments through the scoped endpoint.
- Admin can create Sales, Driver, Warehouse/Dispatcher and Accountant accounts.

The portal does not yet expose order submission, price administration, stock receiving/allocation, shipment dispatch/proof, finance posting, VAT review, or promotion management screens. These must be implemented only after the corresponding service contracts and TEST fixtures are exercised.

## Configure the TEST endpoint

Backend 2 transport requires this global setting:

```html
<script>
  window.MN_BACKEND2_API_URL = 'https://YOUR-TEST-WORKER.example.workers.dev/';
</script>
```

Set the matching Worker URL independently in each theme before the `api.js` and `mn-portal.js` script tags. Use a dedicated origin allowlist for each Worker. Do not use the legacy KV Debt Worker URL. Do not enter the GAS deployment URL directly unless its CORS behavior has been verified; the expected browser endpoint is the dedicated TEST Worker.

Use the repository template `workers/backend2-proxy.js` and follow `workers/README-BACKEND2-TEST.md`. The TEST Worker must:
1. Answer GET `?action=health` by forwarding to the Backend 2 TEST Web App and preserving the JSON response.
2. Answer OPTIONS with the correct CORS headers for the exact Blogger test origin.
3. Forward POST `application/json` bodies unchanged to Backend 2 TEST.
4. Return the upstream JSON and HTTP status.
5. Never log passwords, session tokens or request bodies.
6. Not proxy to Backend 1 or the legacy KV Debt endpoint.

Do not configure this value until a dedicated TEST Worker and TEST GAS Web App have been deployed and verified.

## TEST sequence

1. Load only `MN_PPTANSAIGON_TEST_BUNDLE.gs` into the standalone TEST Apps Script project.
2. Complete the workbook/schema/auth runbook first.
3. Deploy a distinct TEST Web App and a distinct TEST Worker.
4. Configure `MN_BACKEND2_API_URL` to that TEST Worker URL in the Blogger TEST theme.
5. Verify the status badge reports `Backend 2 · READY`.
6. Test customer registration/login, session restore, catalog, addresses, order list and logout.
7. Test Admin login and create one TEST Sales account; verify non-Admin staff cannot see the staff provisioning tab or create staff through direct API calls.
8. Test Sales and Driver logins and verify server-side scope. Do not treat hidden UI controls as authorization.
9. Capture browser console/network errors and Apps Script execution logs.

## Important limitations

- Browser session tokens currently use localStorage (MVP; same-origin XSS exposure remains).
- No real browser, Apps Script runtime, Cloudflare Worker or CORS end-to-end test has yet been completed.
- The current portal intentionally does not create orders. A safe order-entry UI must first quote the configured customer-specific price, VAT rule and delivery fee rule, then submit an idempotent draft with a valid configured delivery type.
- No production URL, production workbook or main branch is changed by this work.


See [Two Blogger Portal Architecture](BLOGGER-TWO-PORTAL-ARCHITECTURE.md) for the full feature matrix and remaining implementation work.
