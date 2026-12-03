# Cloudflare Worker – Backend 2 TEST Proxy

Deploy `workers/backend2-proxy.js` as a separate Cloudflare Worker for TEST only.

## Worker variables

Set these Worker variables in the Cloudflare dashboard:

- `BACKEND2_GAS_URL`: the dedicated Backend 2 TEST Google Apps Script Web App URL ending in `/exec`.
- `ALLOWED_ORIGINS`: exact comma-separated origins for the Blogger TEST site, for example `https://YOUR-TEST-BLOG.blogspot.com,https://www.your-test-domain.example`.

Do not add wildcards. Do not reuse the legacy Worker. Do not point this Worker to Backend 1 or production.

## Routes

- `GET /?action=health`: forwards only the health check.
- `POST /`: forwards JSON unchanged to Backend 2 TEST.
- `OPTIONS /`: validates the request origin and returns preflight headers.

The Worker does not authenticate users or make authorization decisions. Backend 2 remains responsible for sessions, RBAC, record scope and business validation. Request bodies and credentials are never logged.

## Verification

1. Deploy the Worker with TEST variables only.
2. Open `https://YOUR-TEST-WORKER.workers.dev/?action=health`; expect `backend=BACKEND_2`, `status=READY`.
3. From the Blogger TEST origin, verify OPTIONS returns 204 and includes the exact origin.
4. Submit a deliberately invalid JSON shape via POST and verify Backend 2 returns a safe JSON error.
5. Test customer/staff login only after the TEST Apps Script project and TEST workbook have passed their runbooks.
6. Set Blogger `window.MN_BACKEND2_API_URL` to this Worker URL only after these checks.

This Worker has not been deployed or exercised against the user's Cloudflare account by this repository change.
