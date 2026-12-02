# GAS Module Map — Baseline V2.5

Nguồn kiểm kê: `test.gs` (2.762 dòng; 75 function declarations; SHA blob `4b6acfdce866c5d2517a37c723d27e55af484760`).

Các số dòng là vị trí trong baseline hiện tại; sẽ thay đổi sau khi tách file. Ranh giới cuối cùng phải được xác nhận bằng đọc thân hàm và call graph trước khi di chuyển.

## Global declarations

| Dòng | Identifier | Loại | Ghi chú |
|---:|---|---|---|
| 11 | CONFIG | const | Cấu hình hệ thống, sheet names, giới hạn, AUTH_MODE |
| 44 | __KV_SHEET_CACHE | var | Cache sheet |
| 45 | __KV_HEADER_CACHE | var | Cache header map |
| 46 | __KV_FOLDER_CACHE | var | Cache Drive folder |
| 48 | SCHEMAS | const | Schema cột của các sheet |
| 1591 | KV_SNAPSHOT | const | Cấu hình snapshot |

## Entry points & bootstrap

| Dòng | Hàm | Module đích |
|---:|---|---|
| 143–191 | setupSystem | 12 Application |
| 192–248 | doGet | 04 API Gateway |
| 249–285 | doPost | 04 API Gateway |
| 286–342 | dispatchPostAction_ | 04 API Gateway |
| 2742–2762 | jsonpOrJsonResponse_ | 04 API Gateway |

## Import, queue và upload

| Dòng | Hàm | Module đích |
|---:|---|---|
| 343–352 | installImportQueueTrigger_ | 09 Import |
| 353–440 | enqueueImportChunk_ | 09 Import |
| 441–458 | retryImportBatch_ | 09 Import |
| 459–490 | getImportBatchStatus_ | 09 Import |
| 491–584 | processImportQueue | 09 Import |
| 585–878 | importKiotVietOrders_ | 09 Import |
| 879–934 | processIdempotentUploadRequest_ | 09 Import |
| 935–947 | uploadEvidence_ | 09 Import |
| 948–959 | resolveUploadedFileUrl_ | 09 Import |

## Orders & payments

| Dòng | Hàm | Module đích |
|---:|---|---|
| 960–1125 | saveDeliveryAndPayment_ | 05 Orders / 06 Payments (cần xác định boundary nghiệp vụ) |
| 1126–1246 | applyMultiOrderPayment_ | 06 Payments |
| 1921–2092 | getDashboardData_, buildDashboardData_ | 05 Orders / Read Models |
| 2093–2242 | getOrderDetail_ | 05 Orders |
| 2352–2361 | getOrderHeader_, getOrderItems_ | 03 Database hoặc 05 Orders adapter |
| 2362–2380 | getPaidAmount_ | 06 Payments (query qua Database) |

## VAT

| Dòng | Hàm | Module đích |
|---:|---|---|
| 1247–1289 | saveTaxProfile_ | 08 VAT |
| 1290–1363 | createVatRequest_ | 08 VAT |
| 1364–1426 | accountantUpdateVat_ | 08 VAT |
| 1427–1450 | clearNeedRecheck_ | 08 VAT |

## Handover

| Dòng | Hàm | Module đích |
|---:|---|---|
| 1451–1517 | importHandoverDebtSlips_ | 07 Handover |
| 1518–1603 | reconcileHandoverSlip_ | 07 Handover |

## Snapshots & reporting

| Dòng | Hàm | Module đích |
|---:|---|---|
| 1604–1613 | installSnapshotRefreshTrigger_ | 10 Snapshots |
| 1614–1722 | buildJsonSnapshots | 10 Snapshots |
| 1723–1737 | pruneSnapshotVersions_ | 10 Snapshots |
| 1738–1743 | refreshJsonSnapshotsIfDirty | 10 Snapshots |
| 1744–1755 | getSnapshotManifest_ | 10 Snapshots |
| 1756–1776 | readSnapshotRecords_ | 10 Snapshots |
| 1777–1815 | snapshotPeriodRange_ | 10 Snapshots |
| 1816–1827 | readSnapshotRangeRecords_ | 10 Snapshots |
| 1828–1910 | getSnapshotDashboard_ | 10 Snapshots |

## Database, Drive và audit

| Dòng | Hàm | Module đích |
|---:|---|---|
| 2243–2248 | getSS_ | 03 Database |
| 2249–2256 | getSheet_ | 03 Database |
| 2257–2271 | getHeaderMap_ | 03 Database |
| 2272–2279 | objectFromRow_ | 03 Database |
| 2280–2288 | rowFromObject_ | 03 Database |
| 2289–2298 | readObjects_ | 03 Database |
| 2299–2302 | updateObjectRow_ | 03 Database |
| 2303–2333 | updateObjectRows_ | 03 Database |
| 2334–2339 | findObjectByField_ | 03 Database |
| 2340–2344 | readSheetData_ | 03 Database |
| 2345–2351 | appendRows_ | 03 Database |
| 2381–2390 | writeOrderLog_ | 03 Database / Audit |
| 2391–2402 | writeItemLog_ | 03 Database / Audit |
| 2403–2425 | auditLog_ | 03 Database / Audit |
| 2426–2468 | processIdempotentRequest_ | 03 Database / Reliability |
| 2469–2480 | getOrCreateFolder_ | 03 Drive Storage |
| 2481–2492 | getRootFolder_ | 03 Drive Storage |
| 2493–2501 | getOrderSubFolder_ | 03 Drive Storage |
| 2502–2538 | saveBase64File_ | 03 Drive Storage |

## Core, validation và maintenance

| Dòng | Hàm | Module đích |
|---:|---|---|
| 1911–1920 | normalizeSearchText_ | 01 Core |
| 2539–2542 | newId_ | 01 Core |
| 2543–2546 | normalizeOrderId_ | 01 Core |
| 2547–2560 | toNumber_ | 01 Core |
| 2561–2564 | roundMoney_ | 01 Core |
| 2565–2570 | assertPositiveMoney_ | 01 Core |
| 2571–2576 | assertNonNegative_ | 01 Core |
| 2577–2582 | requiredString_ | 01 Core |
| 2583–2586 | safeErrorMessage_ | 01 Core |
| 2587–2590 | nowString_ | 01 Core |
| 2591–2619 | normalizeDateTime_ | 01 Core |
| 2620–2629 | cleanPhonePlain_ | 01 Core |
| 2630–2640 | parseNoteHints_ | 01 Core |
| 2641–2644 | sanitizeName_ | 01 Core |
| 2645–2648 | jsonResponse_ | 04 API Gateway (response helper) |
| 2649–2662 | validateActionPayload_ | 04 API Gateway / 02 Security |
| 2663–2709 | repairLegacySheetData | 11 Maintenance |
| 2710–2726 | getSystemHealth_ | 11 Maintenance |
| 2727–2741 | createDatabaseBackup | 11 Maintenance |

## Các điểm cần đọc sâu trước khi mechanical split

1. `saveDeliveryAndPayment_` trộn cập nhật đơn/giao hàng và ghi nhận thanh toán; cần xác định chính xác side effects trước khi chia nhỏ.
2. `importKiotVietOrders_` là hàm lớn (gần 300 dòng), chứa quy tắc mapping và upsert; đợt đầu phải giữ nguyên một khối.
3. `buildDashboardData_` và `getOrderDetail_` tạo read models phụ thuộc nhiều repository helpers.
4. `dispatchPostAction_` là hợp đồng API trung tâm; không đổi tên action hoặc response.
5. `processIdempotentRequest_` và `processIdempotentUploadRequest_` cần phân biệt idempotency chung và upload.
6. `KV_SNAPSHOT` nằm giữa file, nên chuyển cùng nhóm snapshot/config có đối chiếu, không chỉ dựa trên tên.
7. `setupSystem`, trigger installers, `doGet`, `doPost` là điểm vận hành phải được test trong deployment GAS riêng.
8. Chưa xác định repository hiện có clasp config hay quy trình push GAS. Phải chốt cách build/deploy trước khi coi thư mục `gas/src` là nguồn deploy chính thức.

## Rủi ro cấu trúc cần xử lý

- Các file `.gs` cùng Apps Script project dùng chung global scope; chia file không tạo namespace tự động.
- Tránh khai báo trùng `const`/ `let` toàn cục; không dựa vào thứ tự file.
- Giữ các global function names ở phase đầu để trigger/API dispatcher không bị gãy.
- Không đổi `AUTH_MODE: LEGACY_COMPAT` trong đợt split. Audit security phải có phạm vi và nghiệm thu riêng.
