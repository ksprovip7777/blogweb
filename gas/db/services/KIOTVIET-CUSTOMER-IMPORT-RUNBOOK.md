# KiotViet Customer XLSX Import – Runbook

**Scope:** one-way import of customer exports for branch `MN_PPTANSAIGON` only.  
**Writer:** Google Apps Script backend.  
**Data boundary:** source snapshots are stored in `KVSourceCustomers` / `KVSourceCustomerVersions`; they never overwrite CRM `Customers` and never post to `CustomerLedger`.

## 1. Safe operating sequence

1. Upload the original XLSX to Drive. Keep the original unchanged.
2. In the TEST workbook, enable the Advanced Google Service **Drive API v3**.
3. Run `mnKvImportCustomerXlsx(fileId, {})` or `mnKvImportCustomerXlsxFromProperty()`.
   - Default behavior is **stage-only**. No customer source row is committed.
   - The importer converts a temporary copy, reads displayed cell values, stages the rows, then deletes the temporary converted file.
   - The original XLSX is not edited or deleted.
4. Record the returned `batchId`. Run the read-only audit:
   `mnKvInspectCustomerImportBatch(batchId)`.
5. Continue only when audit returns `success: true`, all staged rows are `READY`, hashes match, there are no duplicate source keys, and every row is in the required branch scope.
6. After reviewing the staging rows, explicitly commit:
   `mnKvCommitCustomerImportBatch(batchId, actorId)`.
7. Review the returned created/changed/unchanged/error counts and reconcile the source customer codes against the XLSX.

## 2. Safety defaults and invariants

- `options.commit` must be explicitly `true` to process immediately. Omitted/false means stage-only.
- The property-based runner is stage-only by default.

- Public KiotViet import/audit/commit/retry/CRM-link service entry points call `mnRegisterAllSchemas()` before accessing `MN_DB`; they can be invoked directly without first running a separate schema-registration function.
- The staging table has exactly 17 columns. Every appended row must contain exactly 17 values in the same order as `MN_KV_STAGE.HEADERS`.
- Branch filtering is exact: `Chi nhánh tạo === MN_PPTANSAIGON`. Other branches are excluded.
- Required source headers are matched exactly; duplicate headers and missing required headers stop the import.
- Phone numbers, customer codes and tax identifiers are treated as text. XLSX is read through `getDisplayValues()` to preserve displayed leading zeroes.
- Source payload hashes are deterministic. Same hash means no new version; changed hash means append a version.
- A repeated unchanged payload reapplies canonical source fields to repair legacy cell types (for example numeric phone or Date object in a TEXT field) without creating a new version.
- CRM linking remains a separate pending-review workflow. No automatic merge, no CRM overwrite, no KV write-back, and no posting of KV receivables/sales into internal ledgers.
- A failed row remains visible in staging with its error. Do not delete staging or source history to make a batch appear successful.

## 3. Expected batch lifecycle

`STAGING → STAGED → PROCESSING → COMPLETED | COMPLETED_WITH_ERRORS`

A batch should remain `STAGED` until an explicit commit. The commit gate rejects a batch if any staged row is not READY, any scope check fails, any source key repeats, normalized JSON is invalid, or the canonical payload hash differs.

## 4. Required test matrix before production approval

| Scenario | Expected result |
|---|---|
| Real XLSX with valid rows | Correct sheet and headers; all in-scope rows staged READY |
| Phone with leading zero | Stored as text with leading zero preserved |
| Birth date / blank date | Canonical text value or empty string; never a Date object in TEXT |
| Other branch | Filtered; never enters source customer table |
| Missing/duplicate header | Import stops before staging |
| Duplicate customer code in same file | Row marked ERROR; commit gate rejects batch |
| Same file imported again | Existing customers unchanged; no extra version |
| One source field changed | Exactly one new version for that customer |
| Existing legacy numeric phone / Date cell, same hash | Canonical source fields repaired; no new version |
| CRM customer with matching phone/name | Suggestion only; no automatic link approval |
| Batch audit failure | Commit blocked; source tables unchanged |

## 5. Current verified status

- The actual KiotViet XLSX conversion and staging test succeeded for 6/6 in-scope customers, with 0 filtered and 0 invalid rows.
- Normalized phone values retained leading zeroes; birth dates were staged as text.
- That test was stage-only; it did not prove commit success.
- The importer source and Apps Script test bundle have now been aligned with stage-only default, 17-column staging, read-only batch audit, explicit commit gate, and canonical repair on unchanged payload.
- JavaScript syntax compilation passed for the updated service and bundle. This is not yet an Apps Script runtime acceptance test of the updated code.
- Production import/deployment remains unapproved.

## 6. Test execution after updating Apps Script

1. Replace the Apps Script test project code with the current bundle from the feature branch.
2. Run schema/workbook acceptance tests.
3. Run the real XLSX import in stage-only mode.
4. Run `mnKvInspectCustomerImportBatch(batchId)`; capture the result.
5. Only in the isolated TEST workbook, after confirming the audit, run `mnKvCommitCustomerImportBatch(batchId, actorId)`.
6. Re-import the same XLSX and verify 6 unchanged, 0 new versions, and no duplicates.
7. Change one source field in a copy of the XLSX, stage and commit it; verify exactly one new version for that customer.
8. Do not switch the database property to production or deploy until these checks are accepted.



## 7. Post-commit read-only audit

After a test batch is committed, run:

`mnKvAuditCommittedCustomersReadOnly('BATCH_ID')`

Replace `BATCH_ID` with the exact returned batch ID. The audit is read-only and checks:
- every customer staging row in the batch is `COMMITTED`;
- batch and customer scope are exactly `MN_PPTANSAIGON`;
- no duplicate source customer code or duplicate source customer record;
- current payload JSON and hashes agree with staging;
- `last_seen_batch_id` points to the audited batch;
- each customer has a valid current-version link whose hash matches;
- source phone value agrees with the payload and is stored as TEXT.

The function returns `success: false` with issue codes if any check fails. In particular, `PHONE_NOT_TEXT` means the existing sheet cell is still numeric; do not treat a successful import count as proof that the phone column is canonical. The audit itself never repairs or writes data.

The bundle also includes `mnLogSchemaRegistration()` and the three workbook test wrappers. These are convenience runners; they do not replace the explicit commit gate.
