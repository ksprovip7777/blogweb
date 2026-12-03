# Controlled synthetic business-flow test

## Purpose
Run one controlled scenario against an isolated Google Sheets TEST workbook. It exercises the repository/schema links for RBAC, CRM, catalog/pricing, configurable VAT and delivery fee, inbound-only KiotViet source archive, internal sales order, inbound reservation, physical receipt, stock movement, allocation, shipment/POD/GPS, customer receipt/payment allocation, separate customer/supplier ledgers, loyalty earn/redeem, VAT/e-invoice, Sales backlog/submission, notifications, and promotion lifecycle.

## Safety
- The runner refuses to execute unless the configured spreadsheet name starts with `TEST_MN_PPTANSAIGON_DB_`.
- All fixture IDs and business codes are prefixed `SYNTH_MN_`.
- It does not call KiotViet APIs, write to KiotViet, send messages, issue real invoices, or deploy production.
- Synthetic business rows and synthetic audit rows are removed in a `finally` cleanup. The transaction journal remains as execution evidence.
- The final relational and identifier audits run while fixtures still exist; cleanup then verifies that no synthetic business rows remain.

## Install exactly one variant
Choose one, not both, to avoid duplicate function declarations:
1. Modular GAS project: add `gas/db/services/14_SyntheticBusinessFlowTests.gs`.
2. Bundle GAS project: replace the bundle with `gas/MN_PPTANSAIGON_TEST_BUNDLE.gs`.

Branch: `feature/blogger-cdn-assets`.

## Run
Confirm the active Script Property `MN_DB_SPREADSHEET_ID` points to the isolated TEST workbook, then run:

```javascript
mnRunSyntheticBusinessFlowTestsAndLog()
```

Review the returned JSON and execution log. A clean run has `success: true`, zero failures, and zero cleanup issues.

## Important interpretation
This is a synthetic repository/schema integration simulation, not a complete application-level end-to-end test. The repository currently implements CRM create/assignment and KiotViet customer normalization/import services, but dedicated orchestration services for internal order lifecycle, stock receipt/allocation, shipment, payment/ledger, loyalty, VAT, backlog and promotion are not yet present. Those module records are therefore created through `MN_DB` in this test and validated against schema constraints, declared foreign keys, and custom row validators. UI/API authorization, real transition orchestration, concurrent transactions, external provider integrations, and real file upload are not certified by this run.

No TEST result authorizes production deployment or a merge to `main`.
