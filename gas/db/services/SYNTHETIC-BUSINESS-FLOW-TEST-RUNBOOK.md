# Resumable synthetic business-flow test

## Safety and scope
Run only against the isolated workbook whose name starts with `TEST_MN_PPTANSAIGON_DB_`. The runner refuses any other workbook. All fixtures use the `SYNTH_MN_` prefix. No KiotViet API/writeback, customer messages, invoice transmission, or production deployment occurs. Synthetic `TransactionJournal` evidence is intentionally retained.

The original one-shot runner `mnRunSyntheticBusinessFlowTestsAndLog()` remains available for reference but can exceed the Apps Script execution limit. Use the staged runner below instead.

## One-command reset and restart (recommended after the previous timeout)

After updating module 15 or the bundle in Apps Script, run this function once:

```javascript
mnSyntheticResetAndStart()
```

It verifies the workbook name, scans every registered business table, finds rows whose primary keys begin with `SYNTH_MN_`, recursively finds dependent rows through declared foreign keys (including CRM-generated child records), removes synthetic AuditLogs, clears the staged-run Script Property, and then immediately starts a new FOUNDATION session.

It intentionally does **not** delete `TransactionJournal`; that evidence is retained. It never clears whole business tabs and refuses to run outside the TEST workbook. The function logs the per-table deletion counts and the newly started run ID.

## Run in this exact order
Run one function per Apps Script execution, wait for its log/result, then run the next:

1. `mnSyntheticFoundation()` — identity/RBAC, CRM and catalog/pricing/tax/delivery-fee foundation.
2. `mnSyntheticOperations()` — KiotViet inbound-only source archive, internal order, inbound reservation, receipt, stock, allocation, shipment and POD/GPS.
3. `mnSyntheticFinance()` — delivery completion, customer payment, separate customer/supplier ledgers, loyalty, VAT/e-invoice, backlog/submission, notifications and promotion lifecycle.
4. `mnSyntheticAuditRelational()` — read-only relational audit while synthetic fixtures still exist.
5. `mnSyntheticAuditIdentifiers()` — read-only identifier audit and KiotViet normalizer unit tests.
6. `mnSyntheticCleanup()` — remove only rows whose primary keys begin with this run's ID, plus CRM-generated child rows and synthetic AuditLogs. Keep TransactionJournal evidence.

Each invocation persists the run ID, date/time, completed stages, checks and audit results in Script Properties. Results show `runId`, `completedStages`, `passedCount` and `failureCount`.

## Recovery
- If a stage reports a normal validation failure, inspect the named test and fix the cause before continuing.
- If Apps Script times out or is forcibly terminated during a staged run, do not blindly rerun that stage: some writes may already have succeeded. Run `mnSyntheticCleanup()` to remove the active staged session, then restart at `mnSyntheticFoundation()`.
- For an orphaned run from the older one-shot runner (which has no saved staged state), call `mnSyntheticCleanupRun('SYNTH_MN_YYYYMMDD_HHMMSS_SUFFIX')` with the exact run ID or a unique timestamp prefix found in the TEST workbook (for example, a prefix beginning `SYNTH_MN_20261203_`). This only removes rows matching that exact synthetic run and its CRM-generated records; it does not clear whole tabs.
- If the state is lost but synthetic rows remain, do not create another session. Inspect the workbook for `SYNTH_MN_` IDs and reconcile before cleanup.
- Cleanup is scoped to known fixture tables and this session's unique ID. It never clears whole tabs.

## Coverage limitation
This remains a schema/invariant integration simulation. CRM create/assignment and KiotViet normalization tests call implemented services; several order, stock, shipment, payment, ledger, loyalty, VAT, backlog and promotion flows are still fixture-driven through `MN_DB`. Passing does not certify future UI/API orchestration or end-to-end authorization.
