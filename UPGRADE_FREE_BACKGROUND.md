# KV DEBT & VAT — Free Background Processing Upgrade

## Goals

- Keep Blogger as the frontend and Google Apps Script as the API/runtime.
- Keep Google Sheets as the system of record and Google Drive as evidence/file storage.
- Add browser-side persistence and a GAS background import queue.
- Avoid paid services, external servers, paid databases, and Cloud plan upgrades.
- Preserve existing business actions and financial workflows.

## Architecture

1. **Blogger frontend**: responsive desktop/mobile UI, Excel parsing in a Web Worker (with main-thread fallback), image compression, and upload progress messaging.
2. **IndexedDB**: stores the parsed import rows, batch ID, chunk size, and successfully enqueued chunk indexes. This enables resume after reload in the same browser profile.
3. **GAS enqueue API**: `POST action=enqueueImportChunk` accepts up to 250 rows, writes the chunk payload to Drive as JSON, and records its queue metadata in `KV_ImportQueue`.
4. **GAS worker**: `processImportQueue` runs from one time-driven trigger, processes one queued chunk per invocation, records status/checkpoint, retries transient failures up to three attempts, and updates the dashboard cache version.
5. **Sheets**: remains the source of truth. Existing import upsert logic continues to use order IDs and item RowKeys.
6. **Evidence upload**: `POST action=uploadEvidence` uploads a compressed image/PDF to Drive outside the global financial transaction lock. A short ScriptLock reservation protects its idempotency record; the Drive transfer itself does not hold the global lock.

## Queue states

- `QUEUED`: accepted and waiting for the worker.
- `PROCESSING`: currently being processed.
- `RETRY_WAIT`: an attempt failed and a delayed retry is scheduled.
- `COMPLETED`: rows have been imported successfully.
- `FAILED`: retry limit reached; user can press **Tiếp tục import** to requeue failed chunks.

The frontend reports completion only when all chunks are `COMPLETED`. A successful enqueue is not treated as successful import.

## Files changed

- `test.html`: Web Worker parsing, IndexedDB persistence/resume, GAS queue client, responsive queue progress, decoupled evidence uploads.
- `theme.xml`: synchronized Blogger theme implementation.
- `test.gs`: queue schema/API/worker/trigger, sparse batch updates for existing import rows, decoupled evidence upload endpoint.
- `UPGRADE_FREE_BACKGROUND.md`: this operational guide.

## One-time Apps Script setup

After copying the updated `test.gs` into the Apps Script project:

1. Save the project.
2. Select and run `setupSystem()` once from the Apps Script editor.
3. Approve the requested Google Sheets, Drive, and trigger permissions.
4. Confirm a sheet named `KV_ImportQueue` exists.
5. In Apps Script → Triggers, confirm exactly one trigger for `processImportQueue` is installed (every minute). `setupSystem()` checks for an existing trigger before creating one.
6. Deploy the Web App as a **new version**. Keep the existing deployment URL if updating the current deployment; the frontend URL does not need to change.

The trigger is not installed by merely editing the source. The one-time `setupSystem()` run is required.

## Blogger deployment

1. Open Blogger → Theme → Edit HTML / Restore.
2. Back up the current working theme.
3. Apply the updated `theme.xml` from this branch.
4. Verify the configured GAS Web App URL in application settings.
5. Test `?action=ping`, then `?action=health`.

`test.html` is the standalone frontend source; `theme.xml` is the Blogger-installable theme.

## Import operation

- Default chunk size: 150 rows; available choices: 100, 150, and 250.
- Server hard limit: 250 rows per queued chunk.
- A parsed file is saved in IndexedDB before the user starts enqueueing.
- Each chunk uses a deterministic request ID. If the network drops after GAS accepted a chunk but before the browser received the response, resending the same chunk does not create a second queue job.
- After all chunks are accepted, the browser polls `getImportBatchStatus`. The GAS trigger continues independently of the browser.
- If the browser is closed after all chunks are accepted, GAS continues processing. If it is closed during the enqueue phase, reopen the app in the same browser profile and press **Tiếp tục import** to send chunks that were not yet accepted.
- Failed jobs retain their Drive payload so they can be retried. Completed payload files are moved to Drive trash after the successful checkpoint.

## Evidence upload

The frontend compresses images on-device (maximum target 0.5 MB and 1600 px edge where the compression library succeeds). PDFs are not recompressed. The backend still enforces a 10 MB decoded file limit and accepts JPEG, PNG, WebP, and PDF.

Evidence upload now has a separate idempotent request before the financial save request. If the later financial save fails, the uploaded Drive file may remain unused; retrying the same upload from the same file selection uses a stable request ID to avoid duplicate uploads. The financial save remains a separate transaction under the existing ScriptLock.

## Free-quota operating model

- No external server or paid service is introduced.
- Each worker execution processes one chunk to keep execution time bounded.
- The trigger is installed once, not once per job.
- Queue payloads are stored as Drive JSON files; Properties are not used for large payloads.
- Each chunk is capped at 250 rows; each evidence file is capped at 10 MB.
- Apps Script, Sheets, Drive, trigger runtime, and storage remain subject to the quotas and storage limits of the Google account. The system must pause/retry rather than bypass those limits.

Google may change quotas. Check the current official Apps Script quotas before production use:
https://developers.google.com/apps-script/guides/services/quotas

## Operational checks and recovery

- Queue backlog: inspect `KV_ImportQueue`, filter `Status` by `QUEUED`, `RETRY_WAIT`, or `FAILED`.
- A worker trigger may take up to about one minute to start a queued chunk.
- If a chunk is `FAILED`, press **Tiếp tục import** while the batch is still present in IndexedDB; the frontend calls `retryImportBatch`.
- If the browser's site data is cleared before enqueue finishes, unsubmitted rows cannot be recovered from GAS. Re-select the original Excel file and start a new batch.
- If the trigger was deleted, run `setupSystem()` again.
- Do not manually edit queue job rows while a worker is processing them.
- Queue metadata rows are retained for audit. Periodically archive old completed rows after confirming they are no longer needed. Do not delete active queue rows or Drive payload files.

## Important limitations before production

- This branch has been syntax-checked, but it has not been run against the live spreadsheet, real Drive permissions, trigger execution, or a representative large Excel file.
- Measure real import throughput and trigger runtime before selecting a chunk size for production.
- The existing import routine still builds lookup maps by reading current order/item sheets. Its writes are now sparse/batched for changed rows, but a future indexed lookup strategy may be needed as the Sheets dataset grows.
- The Apps Script worker is asynchronous relative to the browser, not an unlimited compute service. It remains bound by the six-minute execution limit and daily trigger runtime quota.
- The current upload flow is separated from financial writes but still waits for the Drive upload request to complete before submitting the associated save action.

## Suggested acceptance tests

1. Import 100 rows and confirm all queue rows reach `COMPLETED`.
2. Import 1,000+ rows and verify chunk count, totals, and dashboard results.
3. Reload the browser during enqueue and confirm unsubmitted chunks resume from IndexedDB.
4. Close the browser after enqueue completes and confirm GAS continues processing.
5. Simulate a network failure and confirm deterministic enqueue retry does not duplicate jobs.
6. Force one invalid chunk and confirm it reaches `FAILED`, then verify retry behavior after correcting the source.
7. Upload a compressed image and a PDF; verify the file appears in the expected Drive category.
8. Confirm an upload request does not hold the global ScriptLock during the Drive transfer.
9. Confirm existing delivery, payment, VAT, handover, and reconciliation workflows still work.
10. Compare the number of orders, items, payment rows, and logs before/after import.
