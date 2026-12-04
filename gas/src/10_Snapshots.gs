/*
 * GHI CHÚ TIẾNG VIỆT DÀNH CHO NGƯỜI MỚI
 * Phần: Dữ liệu JSON snapshot theo kỳ.
 * Mục đích: Tạo, lưu, đọc và quản lý bản dữ liệu JSON theo tuần, tháng hoặc quý.
 * Lưu ý quan trọng: Không xóa snapshot hoặc đổi cách chia kỳ nếu website vẫn đang đọc các tệp cũ.
 * Cách sử dụng an toàn: File này là một phần của bộ 13 file GAS, không chạy độc lập.
 * Không xóa hoặc thay thế test.gs gốc. Không sửa nếu chưa hiểu tác động của thay đổi.
 * Trước khi triển khai, phải kiểm tra cả bộ file trên dự án GAS thử nghiệm và dữ liệu bản sao.
 */

/**
 * KV Debt & VAT V2.5 — 10_Snapshots
 * Mechanical split from test.gs; business logic intentionally unchanged.
 * Baseline: 4b6acfdce866c5d2517a37c723d27e55af484760
 */

function installSnapshotRefreshTrigger_() {
  const triggers = ScriptApp.getProjectTriggers();
  const matches = triggers.filter(t => t.getHandlerFunction() === "refreshJsonSnapshotsIfDirty");
  matches.slice(1).forEach(t => ScriptApp.deleteTrigger(t));
  if (!matches.length) {
    ScriptApp.newTrigger("refreshJsonSnapshotsIfDirty").timeBased().everyHours(6).create();
  }
}

/** Run manually after deployment to create the first snapshot. */

function buildJsonSnapshots() {
  const props = PropertiesService.getScriptProperties();
  const dirtyAtStart = props.getProperty("KV_SNAPSHOT_DIRTY_AT") || "0";
  const startedAt = Date.now();
  const version = Utilities.formatDate(new Date(startedAt), CONFIG.TIMEZONE, "yyyyMMdd_HHmmss") + "_" + Utilities.getUuid().slice(0, 8);
  const root = getOrCreateFolder_(getRootFolder_(), KV_SNAPSHOT.ROOT_FOLDER);
  const versionFolder = root.createFolder("snapshot_" + version);
  const manifest = {
    success: true, schemaVersion: 1, appVersion: CONFIG.VERSION,
    snapshotVersion: version, generatedAt: new Date(startedAt).toISOString(),
    timezone: CONFIG.TIMEZONE, partition: "MONTH",
    shardSize: KV_SNAPSHOT.SHARD_SIZE, datasets: {}, totalRecords: 0
  };

  KV_SNAPSHOT.DATASETS.forEach(dataset => {
    const sheet = getSS_().getSheetByName(dataset.sheet);
    if (!sheet || sheet.getLastRow() < 2) {
      manifest.datasets[dataset.key] = { total: 0, shards: [] };
      return;
    }
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(String);
    const dateIndex = headers.indexOf(dataset.dateField);
    const periodBuffers = Object.create(null);
    const periodShardCounts = Object.create(null);
    const entries = [];
    let datasetTotal = 0;

    function flushPeriod(period) {
      const records = periodBuffers[period];
      if (!records || !records.length) return;
      const shardNo = (periodShardCounts[period] || 0) + 1;
      periodShardCounts[period] = shardNo;
      const json = JSON.stringify({ schemaVersion: 1, dataset: dataset.key, period: period, shard: shardNo, records: records });
      const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, json, Utilities.Charset.UTF_8);
      const checksum = Utilities.base64Encode(digest);
      const parts = period.split("-");
      const yearFolder = getOrCreateFolder_(versionFolder, dataset.key);
      const yFolder = getOrCreateFolder_(yearFolder, parts[0] || "undated");
      const mFolder = getOrCreateFolder_(yFolder, parts[1] || "00");
      const file = mFolder.createFile(
        dataset.key.toLowerCase() + "_" + period + "_" + String(shardNo).padStart(4, "0") + ".json",
        json, MimeType.JSON
      );
      entries.push({ period: period, shard: shardNo, fileId: file.getId(), fileName: file.getName(), count: records.length, bytes: json.length, checksum: checksum });
      periodBuffers[period] = [];
    }

    for (let start = 2; start <= lastRow; start += KV_SNAPSHOT.READ_BLOCK) {
      const count = Math.min(KV_SNAPSHOT.READ_BLOCK, lastRow - start + 1);
      const values = sheet.getRange(start, 1, count, lastCol).getValues();
      values.forEach(row => {
        if (row.every(v => v === "" || v === null)) return;
        const normalizedDate = dateIndex >= 0 ? normalizeDateTime_(row[dateIndex]) : "";
        const dateMatch = String(normalizedDate || "").match(/^(\d{4})-(\d{2})/);
        const period = dateMatch ? dateMatch[1] + "-" + dateMatch[2] : "undated";
        const record = {};
        headers.forEach((header, i) => {
          const value = row[i];
          record[header] = value instanceof Date && !isNaN(value.getTime())
            ? Utilities.formatDate(value, CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm:ss")
            : value;
        });
        if (!periodBuffers[period]) periodBuffers[period] = [];
        periodBuffers[period].push(record);
        datasetTotal++;
        if (periodBuffers[period].length >= KV_SNAPSHOT.SHARD_SIZE) flushPeriod(period);
      });
    }
    Object.keys(periodBuffers).forEach(flushPeriod);
    manifest.datasets[dataset.key] = {
      total: datasetTotal,
      shards: entries.sort((a, b) => a.period.localeCompare(b.period) || a.shard - b.shard)
    };
    manifest.totalRecords += datasetTotal;
  });

  manifest.completedAt = new Date().toISOString();
  manifest.sourceDirtyAtStart = dirtyAtStart;
  const manifestJson = JSON.stringify(manifest);
  versionFolder.createFile("manifest.json", manifestJson, MimeType.JSON);

  const publishLock = LockService.getScriptLock();
  if (!publishLock.tryLock(5000)) {
    return { success: false, published: false, snapshotVersion: version, reason: "PUBLISH_LOCK_BUSY", message: "Hệ thống đang ghi dữ liệu. Hãy chạy tạo snapshot lại sau." };
  }
  try {
    const dirtyAtPublish = props.getProperty("KV_SNAPSHOT_DIRTY_AT") || "0";
    if (dirtyAtPublish !== dirtyAtStart) {
      return { success: false, published: false, snapshotVersion: version, reason: "SOURCE_CHANGED_DURING_BUILD", message: "Dữ liệu nguồn thay đổi trong lúc tạo snapshot. Hãy chạy tạo lại." };
    }

    const pointer = root.getFilesByName(KV_SNAPSHOT.MANIFEST_FILE);
    if (pointer.hasNext()) pointer.next().setContent(manifestJson);
    else root.createFile(KV_SNAPSHOT.MANIFEST_FILE, manifestJson, MimeType.JSON);

    props.setProperty("KV_SNAPSHOT_VERSION", version);
    props.setProperty("KV_SNAPSHOT_BUILT_AT", String(Date.now()));
    if (dirtyAtPublish === dirtyAtStart) props.deleteProperty("KV_SNAPSHOT_DIRTY_AT");
  } finally {
    publishLock.releaseLock();
  }
  pruneSnapshotVersions_(root, version, 3);

  auditLog_("BUILD_JSON_SNAPSHOT", version, "SYSTEM", "SUCCESS", JSON.stringify({ totalRecords: manifest.totalRecords, datasets: Object.keys(manifest.datasets) }));
  return { success: true, published: true, snapshotVersion: version, totalRecords: manifest.totalRecords, datasets: manifest.datasets, generatedAt: manifest.generatedAt };
}

function pruneSnapshotVersions_(root, keepVersion, keepCount) {
  const folders = [];
  const iterator = root.getFolders();
  while (iterator.hasNext()) {
    const folder = iterator.next();
    if (folder.getName().indexOf("snapshot_") === 0) {
      folders.push({ folder: folder, created: folder.getDateCreated().getTime(), name: folder.getName() });
    }
  }
  folders.sort((a, b) => b.created - a.created);
  folders.slice(Math.max(1, keepCount)).forEach(entry => {
    if (entry.name !== "snapshot_" + keepVersion) entry.folder.setTrashed(true);
  });
}

function refreshJsonSnapshotsIfDirty() {
  const dirtyAt = PropertiesService.getScriptProperties().getProperty("KV_SNAPSHOT_DIRTY_AT");
  if (!dirtyAt) return { success: true, skipped: true, reason: "CLEAN" };
  return buildJsonSnapshots();
}

function getSnapshotManifest_() {
  const root = getOrCreateFolder_(getRootFolder_(), KV_SNAPSHOT.ROOT_FOLDER);
  const files = root.getFilesByName(KV_SNAPSHOT.MANIFEST_FILE);
  if (!files.hasNext()) return { success: false, ready: false, error: "Chưa có snapshot. Hãy chạy buildJsonSnapshots() trong Apps Script." };
  const manifest = JSON.parse(files.next().getBlob().getDataAsString("UTF-8"));
  return {
    success: true, ready: true, snapshotVersion: manifest.snapshotVersion,
    generatedAt: manifest.generatedAt, partition: manifest.partition,
    totalRecords: manifest.totalRecords, datasets: manifest.datasets
  };
}

function readSnapshotRecords_(manifest, datasetKey, month) {
  const dataset = manifest.datasets && manifest.datasets[datasetKey];
  if (!dataset) return [];
  const shards = (dataset.shards || []).filter(x => x.period === month);
  const records = [];
  shards.forEach(shard => {
    const file = DriveApp.getFileById(shard.fileId);
    const json = file.getBlob().getDataAsString("UTF-8");
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, json, Utilities.Charset.UTF_8);
    const checksum = Utilities.base64Encode(digest);
    if (checksum !== shard.checksum) throw new Error("Checksum snapshot không khớp: " + shard.fileName);
    const payload = JSON.parse(json);
    if (!payload || !Array.isArray(payload.records) || payload.records.length !== Number(shard.count)) {
      throw new Error("Snapshot shard không hợp lệ: " + shard.fileName);
    }
    records.push.apply(records, payload.records);
  });
  return records;
}

function snapshotPeriodRange_(periodType, value) {
  const type = String(periodType || "MONTH").toUpperCase();
  const raw = String(value || "").trim();
  let start, end;
  if (type === "MONTH") {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) throw new Error("Tháng không hợp lệ. Dùng YYYY-MM.");
    start = raw + "-01";
    const d = new Date(Date.UTC(Number(raw.slice(0, 4)), Number(raw.slice(5, 7)), 0));
    end = d.toISOString().slice(0, 10);
  } else if (type === "QUARTER") {
    const m = raw.match(/^(\d{4})-Q([1-4])$/i);
    if (!m) throw new Error("Quý không hợp lệ. Ví dụ: 2026-Q1.");
    const year = Number(m[1]), q = Number(m[2]);
    const firstMonth = (q - 1) * 3 + 1;
    start = m[1] + "-" + String(firstMonth).padStart(2, "0") + "-01";
    const d = new Date(Date.UTC(year, firstMonth + 2, 0));
    end = d.toISOString().slice(0, 10);
  } else if (type === "WEEK") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new Error("Ngày chọn tuần không hợp lệ. Dùng YYYY-MM-DD.");
    const d = new Date(raw + "T00:00:00Z");
    if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) throw new Error("Ngày chọn tuần không hợp lệ.");
    const day = (d.getUTCDay() + 6) % 7;
    const monday = new Date(d.getTime() - day * 86400000);
    const sunday = new Date(monday.getTime() + 6 * 86400000);
    start = monday.toISOString().slice(0, 10);
    end = sunday.toISOString().slice(0, 10);
  } else {
    throw new Error("Loại kỳ tra cứu không được hỗ trợ.");
  }
  const months = [];
  const cursor = new Date(start.slice(0, 7) + "-01T00:00:00Z");
  const last = end.slice(0, 7);
  while (cursor.toISOString().slice(0, 7) <= last) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return { type: type, value: raw, start: start, end: end, months: months, label: type === "MONTH" ? raw : (type === "QUARTER" ? raw.toUpperCase() : start + " → " + end) };
}

function readSnapshotRangeRecords_(manifest, datasetKey, range, dateField) {
  let records = [];
  range.months.forEach(month => {
    records = records.concat(readSnapshotRecords_(manifest, datasetKey, month));
  });
  return records.filter(record => {
    const normalized = normalizeDateTime_(record[dateField]);
    const date = String(normalized || "").slice(0, 10);
    return date >= range.start && date <= range.end;
  });
}

function getSnapshotDashboard_(periodType, periodValue, query, offset, pageSize) {
  const range = snapshotPeriodRange_(periodType, periodValue);
  const root = getOrCreateFolder_(getRootFolder_(), KV_SNAPSHOT.ROOT_FOLDER);
  const files = root.getFilesByName(KV_SNAPSHOT.MANIFEST_FILE);
  if (!files.hasNext()) throw new Error("Chưa có JSON snapshot. Hãy chạy buildJsonSnapshots() trong Apps Script.");
  const manifest = JSON.parse(files.next().getBlob().getDataAsString("UTF-8"));
  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
  const safeLimit = Math.min(CONFIG.MAX_SEARCH_RESULTS, Math.max(1, Math.floor(Number(pageSize) || CONFIG.DEFAULT_PAGE_SIZE)));
  const q = normalizeSearchText_(query);

  const rawOrders = readSnapshotRangeRecords_(manifest, "ORDERS", range, "NgayDat");
  const normalized = rawOrders.map(o => {
    const actual = toNumber_(o.TongTienThucTe);
    const paid = toNumber_(o.TienKhachDaTra);
    const debt = roundMoney_(actual - paid);
    const needRecheck = o.CanDoiSoatLai === true || String(o.CanDoiSoatLai).toLowerCase() === "true";
    const requireVat = o.YeuCauXuatHD === true || String(o.YeuCauXuatHD).toLowerCase() === "true";
    return {
      orderId: String(o.MaDonHang || ""), invoiceId: String(o.MaHoaDon || ""),
      orderDate: String(normalizeDateTime_(o.NgayDat) || ""), modifiedDate: String(normalizeDateTime_(o.NgayCapNhatKV) || ""),
      customerCode: String(o.MaKhachHang || ""), customerName: String(o.TenKhachHang || ""),
      phone: cleanPhonePlain_(o.DienThoai), address: String(o.DiaChi || ""),
      seller: String(o.NguoiBan || ""), channel: String(o.KenhBan || ""),
      statusKV: String(o.TrangThaiKV || ""), noteKV: String(o.GhiChuKV || ""),
      totalKV: toNumber_(o.TongTienKV), paidKV: toNumber_(o.KhachDaTraKV),
      totalActual: actual, totalPaid: paid, debtRemaining: debt,
      paymentMethod: String(o.HinhThucThanhToan || ""), deliveryStatus: String(o.TrangThaiGiaoHang || "ChuaGiao"),
      confirmedActual: Boolean(o.DaXacNhanThucTe), needRecheck: needRecheck, requireVat: requireVat,
      vatStatus: String(o.TrangThaiXuatHD || "0_ChuaYeuCau"),
      deliveryPhotoUrl: String(o.LinkAnhHoaDonGiao || ""), vatFileUrl: String(o.LinkHoaDonVAT || ""),
      deliveryNote: String(o.GhiChuGiaoHang || ""), lastUpdated: String(o.LanCapNhatCuoi || "")
    };
  });
  const filtered = q ? normalized.filter(o => normalizeSearchText_([o.orderId, o.invoiceId, o.customerName, o.customerCode, o.phone].join(" ")).includes(q)) : normalized;

  const stats = { totalOrders: normalized.length, totalActualRevenue: 0, totalPaid: 0, totalDebt: 0, pendingVatCount: 0, recheckFlagCount: 0, handoverTotal: 0, handoverPending: 0 };
  normalized.forEach(o => {
    stats.totalActualRevenue = roundMoney_(stats.totalActualRevenue + o.totalActual);
    stats.totalPaid = roundMoney_(stats.totalPaid + o.totalPaid);
    if (o.debtRemaining > 0) stats.totalDebt = roundMoney_(stats.totalDebt + o.debtRemaining);
    if (o.vatStatus === "1_ChoXuat") stats.pendingVatCount++;
    if (o.needRecheck) stats.recheckFlagCount++;
  });

  const vatRaw = readSnapshotRangeRecords_(manifest, "VAT_REQUESTS", range, "NgayTao");
  const vatRequests = vatRaw.map(v => ({
    reqId: String(v.MaYeuCau || ""), orderId: String(v.MaDonHang || ""), taxProfileId: String(v.ID_PhapNhan || ""),
    entityType: String(v.LoaiDoiTuong || ""), taxCode: cleanPhonePlain_(v.MaSoThue_CCCD),
    companyName: String(v.TenDonVi || ""), address: String(v.DiaChiHoaDon || ""), email: String(v.EmailNhanHD || ""),
    vatAmount: toNumber_(v.GiaTriXuatVAT), status: String(v.TrangThai || ""), rejectReason: String(v.LyDoTuChoi || ""),
    invoiceNumber: String(v.SoHoaDonVAT || ""), invoiceSerial: String(v.KyHieuHD || ""),
    invoiceDate: String(normalizeDateTime_(v.NgayXuatHD) || ""), vatFileUrl: String(v.LinkFileHD_Drive || ""),
    paymentProofUrl: String(v.LinkChungTuThanhToan || ""), createdAt: String(normalizeDateTime_(v.NgayTao) || ""),
    requestedBy: String(v.NguoiYeuCau || ""), accountant: String(v.KetoanXuLy || "")
  })).reverse();

  const handoverRaw = readSnapshotRangeRecords_(manifest, "HANDOVERS", range, "NgayPhieu");
  const handovers = handoverRaw.map(h => ({
    batchCode: String(h.MaBanGiao || ""), date: String(normalizeDateTime_(h.NgayPhieu) || ""),
    slipCode: String(h.MaPhieu || ""), customerName: String(h.KhachHang || ""),
    amountNPP: toNumber_(h.SoTienNPP), actualAmount: toNumber_(h.SoTienThucTe), diff: toNumber_(h.ChenhLech),
    status: String(h.TrangThaiDoiSoat || "ChuaDoiSoat"), reason: String(h.LyDoDieuChinh || ""),
    proofUrl: String(h.LinkChungTuDrive || ""), deliverer: String(h.NguoiGiao || ""),
    deliveryDate: String(normalizeDateTime_(h.NgayGiao) || "")
  })).reverse();
  stats.handoverTotal = handovers.length;
  stats.handoverPending = handovers.filter(h => h.status === "ChuaDoiSoat" || h.status === "CHO_DOI_SOAT").length;

  return {
    success: true, source: "GOOGLE_DRIVE_JSON_SNAPSHOT", snapshotVersion: manifest.snapshotVersion,
    generatedAt: manifest.generatedAt, selectedPeriod: range.label, periodType: range.type,
    periodStart: range.start, periodEnd: range.end, stats: stats,
    orders: filtered.slice(safeOffset, safeOffset + safeLimit),
    pagination: { offset: safeOffset, limit: safeLimit, total: filtered.length, hasMore: safeOffset + safeLimit < filtered.length, nextOffset: Math.min(safeOffset + safeLimit, filtered.length) },
    vatRequests: vatRequests, handovers: handovers
  };
}

/**
 * ============================================================
 * 8. DASHBOARD & ORDER DETAIL AGGREGATION
 * ============================================================
 */
