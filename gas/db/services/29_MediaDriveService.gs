/**
 * MN_PPTANSAIGON - Standardized Google Drive Media Storage, Fast CDN URLs & Sync Manifest.
 * Stores product, category, promotion and delivery proof assets in structured Google Drive
 * folders backed by the canonical `Files` table (`storage_provider`, `storage_file_id`, `file_url`),
 * while rewriting Google Drive URLs to fast responsive `lh3.googleusercontent.com/d/{id}=w{W}-rw`
 * CDN endpoints ready for instant web loading and future R2/S3/marketplace sync.
 */

const MN_MEDIA_SETTING_KEY = 'MEDIA_DRIVE_CONFIG';
const MN_MEDIA_ALLOWED_MIMES = Object.freeze([
  'image/webp', 'image/jpeg', 'image/png', 'image/avif', 'image/gif'
]);
const MN_MEDIA_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MN_MEDIA_MAX_CHUNK_B64_CHARS = 95000;
const MN_MEDIA_CHUNK_CACHE_TTL_SEC = 600;

function mnMediaExtractDriveId_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_-]{25,64}$/.test(s)) return s;
  let m = s.match(/\/file\/d\/([A-Za-z0-9_-]{15,80})/);
  if (m) return m[1];
  m = s.match(/\/d\/([A-Za-z0-9_-]{15,80})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([A-Za-z0-9_-]{15,80})/);
  if (m) return m[1];
  m = s.match(/^mn-media:\/\/drive\/([A-Za-z0-9_-]{15,80})/i);
  if (m) return m[1];
  return '';
}

function mnMediaCdnUrl_(rawOrId, width) {
  const w = Math.max(80, Math.min(2000, Math.floor(Number(width) || 1200)));
  const id = mnMediaExtractDriveId_(rawOrId);
  if (id) return 'https://lh3.googleusercontent.com/d/' + id + '=w' + w + '-rw';
  const s = String(rawOrId || '').trim();
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function mnMediaNormalizeUrl_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const id = mnMediaExtractDriveId_(s);
  return id ? ('https://lh3.googleusercontent.com/d/' + id + '=w1200') : s;
}

function mnMediaSlug_(raw, fallback) {
  const base = String(raw || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return base || String(fallback || 'asset');
}

function mnMediaMimeExt_(mime) {
  const m = String(mime || '').toLowerCase();
  if (m === 'image/webp') return 'webp';
  if (m === 'image/png') return 'png';
  if (m === 'image/avif') return 'avif';
  if (m === 'image/gif') return 'gif';
  return 'jpg';
}

function mnMediaGetConfig_() {
  const row = MN_DB.all('SystemSettings').find(r => r.setting_key === MN_MEDIA_SETTING_KEY);
  let cfg = {};
  if (row && row.setting_value) {
    try { cfg = JSON.parse(row.setting_value); } catch (_) { cfg = {}; }
  }
  let propFolder = '';
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties) {
      propFolder = String(PropertiesService.getScriptProperties().getProperty('MN_MEDIA_FOLDER_ID') || '');
    }
  } catch (_) {}
  return {
    rootFolderId: String(cfg.rootFolderId || propFolder || ''),
    rootFolderName: String(cfg.rootFolderName || 'LotusGlass_Media'),
    folders: Object.assign({ products: '', categories: '', promotions: '', proofs: '', manifests: '' }, cfg.folders || {}),
    cdnStrategy: 'GOOGLE_LH3_CDN',
    workerMediaAction: 'media',
    updatedAt: row ? String(row.updated_at || '') : ''
  };
}

function mnMediaSaveConfigUnlocked_(cfg, actorId) {
  const existing = MN_DB.all('SystemSettings').find(r => r.setting_key === MN_MEDIA_SETTING_KEY);
  const serialized = JSON.stringify(cfg);
  if (existing) {
    return MN_DB.updateUnlocked_('SystemSettings', existing.setting_id, {
      setting_value: serialized,
      setting_group: 'MEDIA',
      description: 'Cấu hình thư mục Google Drive và chuẩn CDN media đa nền tảng',
      version: Number(existing.version || 0) + 1
    }, actorId, 'Update Google Drive Media configuration').data;
  }
  return MN_DB.insertUnlocked_('SystemSettings', {
    setting_id: mnId_(),
    setting_key: MN_MEDIA_SETTING_KEY,
    setting_value: serialized,
    setting_group: 'MEDIA',
    description: 'Cấu hình thư mục Google Drive và chuẩn CDN media đa nền tảng',
    updated_by: actorId,
    updated_at: mnNow_(),
    version: 1
  }, actorId).data;
}

function mnMediaGetOrCreateSubfolder_(parentFolder, name, isPublic) {
  const cleanName = String(name || '').trim();
  let sub = null;
  if (typeof parentFolder.getFoldersByName === 'function') {
    const it = parentFolder.getFoldersByName(cleanName);
    if (it && it.hasNext()) sub = it.next();
  }
  if (!sub && typeof parentFolder.createFolder === 'function') {
    sub = parentFolder.createFolder(cleanName);
  }
  if (sub && isPublic && typeof sub.setSharing === 'function' &&
      typeof DriveApp !== 'undefined' && DriveApp.Access && DriveApp.Permission &&
      DriveApp.Access.ANYONE_WITH_LINK && DriveApp.Permission.VIEW) {
    try { sub.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (_) {}
  }
  return sub;
}

function mnMediaEnsureFolderTreeUnlocked_(requestedRootId, actorId) {
  mnAssert_(typeof DriveApp !== 'undefined', 'Google DriveApp chưa khả dụng trong môi trường này.');
  const cfg = mnMediaGetConfig_();
  const rootId = String(requestedRootId || cfg.rootFolderId || '').trim();
  let root = null;
  if (rootId) {
    root = DriveApp.getFolderById(rootId);
    mnAssert_(root, 'Không tìm thấy thư mục Google Drive với ID=' + rootId);
  } else if (typeof DriveApp.createFolder === 'function') {
    if (typeof DriveApp.getFoldersByName === 'function') {
      const it = DriveApp.getFoldersByName(cfg.rootFolderName);
      if (it && it.hasNext()) root = it.next();
    }
    if (!root) root = DriveApp.createFolder(cfg.rootFolderName);
  }
  mnAssert_(root, 'Vui lòng cấp MN_MEDIA_FOLDER_ID hoặc quyền tạo thư mục Drive.');
  const scopes = {
    products: mnMediaGetOrCreateSubfolder_(root, 'products', true),
    categories: mnMediaGetOrCreateSubfolder_(root, 'categories', true),
    promotions: mnMediaGetOrCreateSubfolder_(root, 'promotions', true),
    proofs: mnMediaGetOrCreateSubfolder_(root, 'proofs', false),
    manifests: mnMediaGetOrCreateSubfolder_(root, 'manifests', false)
  };
  const nextCfg = {
    rootFolderId: root.getId(),
    rootFolderName: typeof root.getName === 'function' ? root.getName() : cfg.rootFolderName,
    folders: {
      products: scopes.products ? scopes.products.getId() : '',
      categories: scopes.categories ? scopes.categories.getId() : '',
      promotions: scopes.promotions ? scopes.promotions.getId() : '',
      proofs: scopes.proofs ? scopes.proofs.getId() : '',
      manifests: scopes.manifests ? scopes.manifests.getId() : ''
    },
    cdnStrategy: 'GOOGLE_LH3_CDN',
    workerMediaAction: 'media'
  };
  mnMediaSaveConfigUnlocked_(nextCfg, actorId);
  return { root, scopes, config: nextCfg };
}

function mnMediaSafeJsonObj_(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return Object.assign({}, raw);
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function mnMediaBindSingleUnlocked_(fileRow, entityType, entityId, role, actorId, reason) {
  const type = String(entityType || '').toUpperCase();
  const bindRole = String(role || 'MAIN').toUpperCase();
  const url = String(fileRow.file_url || mnMediaNormalizeUrl_(fileRow.storage_file_id));
  if (type === 'PRODUCT') {
    const p = MN_DB.byId('Products', entityId);
    mnAssert_(p && String(p.status) === 'ACTIVE', 'Không tìm thấy sản phẩm đang hoạt động để gắn ảnh.');
    const specs = mnMediaSafeJsonObj_(p.specifications_json);
    const mediaList = Array.isArray(specs.media_assets) ? specs.media_assets.slice() : [];
    const assetEntry = {
      fileId: fileRow.file_id,
      provider: fileRow.storage_provider,
      storageFileId: fileRow.storage_file_id,
      logicalKey: fileRow.file_name,
      cdnUrl: url,
      role: bindRole
    };
    const existIdx = mediaList.findIndex(m => String(m.fileId) === String(fileRow.file_id) ||
      (bindRole === 'MAIN' && m.role === 'MAIN'));
    if (existIdx >= 0) mediaList[existIdx] = assetEntry;
    else mediaList.push(assetEntry);
    specs.media_assets = mediaList.slice(0, 24);

    let gallery = [];
    try { gallery = JSON.parse(p.gallery_json || '[]'); } catch (_) { gallery = []; }
    if (!Array.isArray(gallery)) gallery = [];

    const patch = { specifications_json: JSON.stringify(specs) };
    if (bindRole === 'MAIN') {
      patch.main_image_url = url;
    } else {
      if (!gallery.includes(url)) gallery.push(url);
      patch.gallery_json = JSON.stringify(gallery);
    }
    MN_DB.updateUnlocked_('Products', p.product_id, patch, actorId, reason || 'Bind Drive media asset');
    return { entityType: 'PRODUCT', entityId: p.product_id, code: p.sku, url, role: bindRole };
  }
  if (type === 'CATEGORY') {
    const c = MN_DB.byId('Categories', entityId);
    mnAssert_(c && String(c.status) === 'ACTIVE', 'Không tìm thấy danh mục đang hoạt động để gắn ảnh.');
    MN_DB.updateUnlocked_('Categories', c.category_id, { image_url: url }, actorId, reason || 'Bind category Drive image');
    return { entityType: 'CATEGORY', entityId: c.category_id, code: c.category_code, url, role: 'MAIN' };
  }
  mnAssert_(false, 'entity_type gắn ảnh chỉ hỗ trợ PRODUCT hoặc CATEGORY.');
}

function mnMediaList_(filters, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.READ');
  mnAssert_(['ADMIN', 'STAFF'].includes(principal.userType), 'Chỉ nhân viên nội bộ được xem thư viện ảnh.');
  filters = filters || {};
  const q = String(filters.query || '').trim().toLocaleLowerCase('vi');
  const scopeFilter = String(filters.scope || '').trim().toLowerCase();
  const unlinkedOnly = filters.unlinkedOnly === true;

  const products = MN_DB.all('Products');
  const categories = MN_DB.all('Categories');
  const boundByUrlOrId = {};
  const addBind = (urlOrId, ref) => {
    const val = String(urlOrId || '').trim();
    if (!val) return;
    if (!boundByUrlOrId[val]) boundByUrlOrId[val] = [];
    boundByUrlOrId[val].push(ref);
    const did = mnMediaExtractDriveId_(val);
    if (did) {
      if (!boundByUrlOrId[did]) boundByUrlOrId[did] = [];
      boundByUrlOrId[did].push(ref);
    }
  };

  const missingImageProducts = [];
  products.forEach(p => {
    if (p.main_image_url) addBind(p.main_image_url, { entityType: 'PRODUCT', entityId: p.product_id, code: p.sku, name: p.product_name, role: 'MAIN' });
    else if (String(p.status) === 'ACTIVE') {
      missingImageProducts.push({ productId: p.product_id, sku: p.sku, productName: p.product_name });
    }
    if (p.gallery_json) {
      try {
        const g = JSON.parse(p.gallery_json);
        if (Array.isArray(g)) g.forEach(u => addBind(u, { entityType: 'PRODUCT', entityId: p.product_id, code: p.sku, name: p.product_name, role: 'GALLERY' }));
      } catch (_) {}
    }
  });

  const missingImageCategories = [];
  categories.forEach(c => {
    if (c.image_url) addBind(c.image_url, { entityType: 'CATEGORY', entityId: c.category_id, code: c.category_code, name: c.category_name, role: 'MAIN' });
    else if (String(c.status) === 'ACTIVE') {
      missingImageCategories.push({ categoryId: c.category_id, categoryCode: c.category_code, categoryName: c.category_name });
    }
  });

  const allFiles = MN_DB.all('Files').filter(f =>
    String(f.mime_type || '').toLowerCase() !== 'application/json' || filters.includeAll === true
  );
  let totalBytes = 0;
  const items = [];
  allFiles.forEach(f => {
    totalBytes += Number(f.file_size_bytes || 0);
    const scope = String(f.file_name || '').split('/')[0] || 'general';
    if (scopeFilter && scope !== scopeFilter) return;
    const bindsMap = {};
    (boundByUrlOrId[String(f.file_url || '')] || []).concat(boundByUrlOrId[String(f.storage_file_id || '')] || []).forEach(b => {
      bindsMap[b.entityType + ':' + b.entityId + ':' + b.role] = b;
    });
    const boundEntities = Object.values(bindsMap);
    if (unlinkedOnly && boundEntities.length > 0) return;
    if (q && ![f.file_name, f.storage_file_id, boundEntities.map(b => b.code + ' ' + b.name).join(' ')]
      .some(v => String(v || '').toLocaleLowerCase('vi').includes(q))) return;
    items.push({
      fileId: f.file_id,
      fileName: f.file_name,
      scope: scope,
      mimeType: f.mime_type,
      storageProvider: f.storage_provider,
      storageFileId: f.storage_file_id,
      fileUrl: f.file_url || mnMediaNormalizeUrl_(f.storage_file_id),
      thumbUrl: mnMediaCdnUrl_(f.file_url || f.storage_file_id, 240),
      fileSizeBytes: f.file_size_bytes === '' || f.file_size_bytes == null ? 0 : Number(f.file_size_bytes),
      uploadedAt: f.uploaded_at || '',
      boundEntities: boundEntities
    });
  });

  items.sort((a, b) => Date.parse(b.uploadedAt || 0) - Date.parse(a.uploadedAt || 0));
  const limit = Math.min(200, Math.max(1, Number(filters.limit) || 120));
  return {
    success: true,
    config: mnMediaGetConfig_(),
    stats: {
      totalMedia: items.length,
      totalBytes: totalBytes,
      missingProductsCount: missingImageProducts.length,
      missingCategoriesCount: missingImageCategories.length
    },
    missingImageProducts: missingImageProducts.slice(0, 60),
    missingImageCategories: missingImageCategories.slice(0, 40),
    items: items.slice(0, limit)
  };
}

function mnMediaSaveDriveAsset_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  input = input || {};
  const mode = String(input.mode || 'LINK_DRIVE').toUpperCase();
  const scope = ['products', 'categories', 'promotions', 'proofs'].includes(String(input.scope || '').toLowerCase())
    ? String(input.scope).toLowerCase()
    : 'products';

  if (mode === 'CONFIGURE_FOLDER') {
    mnAuthzRequirePermission_(principal, 'SYSTEM_SETTING.MANAGE');
    mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được cấu hình thư mục Drive Media.');
    const provisioned = MN_DB.withLock(() => mnMediaEnsureFolderTreeUnlocked_(input.root_folder_id || '', principal.userId));
    return { success: true, config: provisioned.config };
  }

  if (scope === 'proofs') {
    const canProof =
      mnAuthzHasPermission_(principal, 'DELIVERY_PROOF.CREATE') ||
      mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.CREATE') ||
      mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.SELF_CLAIM') ||
      mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.TRACK') ||
      mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.COLLECT') ||
      mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.ACCEPT') ||
      mnAuthzHasPermission_(principal, 'DEBT_HANDOVER.RECONCILE') ||
      mnAuthzHasPermission_(principal, 'RECEIPT.CREATE');
    if (!canProof) {
      mnAuthzRequirePermission_(principal, 'PRODUCT.MANAGE');
    }
  } else {
    mnAuthzRequirePermission_(principal, 'PRODUCT.MANAGE');
  }

  if (mode === 'UPLOAD') {
    const mime = String(input.mime_type || 'image/webp').toLowerCase();
    mnAssert_(MN_MEDIA_ALLOWED_MIMES.includes(mime), 'Định dạng ảnh chưa hỗ trợ; chỉ nhận WebP/JPG/PNG/AVIF/GIF.');
    const chunkIndex = Number.isInteger(Number(input.chunk_index)) ? Number(input.chunk_index) : 0;
    const totalChunks = Number.isInteger(Number(input.total_chunks)) ? Math.max(1, Number(input.total_chunks)) : 1;
    const uploadId = String(input.upload_id || ('UPL-' + mnId_().slice(0, 16))).replace(/[^A-Za-z0-9_-]/g, '');
    mnAssert_(uploadId.length >= 6, 'upload_id không hợp lệ.');
    const b64Part = String(input.base64_data || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    mnAssert_(b64Part.length > 0, 'Dữ liệu ảnh base64 không được để trống.');

    let fullBase64 = b64Part;
    if (totalChunks > 1) {
      mnAssert_(totalChunks <= 120, 'Ảnh vượt quá số mảnh tải lên cho phép.');
      mnAssert_(b64Part.length <= MN_MEDIA_MAX_CHUNK_B64_CHARS, 'Mảnh dữ liệu ảnh vượt giới hạn 95KB của CacheService GAS; hãy giảm kích thước mảnh.');
      mnAssert_(typeof CacheService !== 'undefined' && CacheService.getScriptCache, 'CacheService chưa sẵn sàng cho tải lên phân mảnh.');
      const cache = CacheService.getScriptCache();
      const keyOf = idx => 'MN_MEDIA_CH_' + principal.userId + '_' + uploadId + '_' + idx;
      cache.put(keyOf(chunkIndex), b64Part, MN_MEDIA_CHUNK_CACHE_TTL_SEC);
      if (chunkIndex < totalChunks - 1) {
        return { success: true, staged: true, uploadId, chunkIndex, totalChunks };
      }
      const parts = [];
      for (let i = 0; i < totalChunks; i++) {
        const piece = i === chunkIndex ? b64Part : cache.get(keyOf(i));
        mnAssert_(!!piece, 'Thiếu mảnh dữ liệu ảnh thứ ' + (i + 1) + '; vui lòng tải lại.');
        parts.push(piece);
      }
      fullBase64 = parts.join('');
    }

    const bytes = Utilities.base64Decode(fullBase64);
    mnAssert_(bytes.length > 0 && bytes.length <= MN_MEDIA_MAX_UPLOAD_BYTES, 'Kích thước ảnh sau giải mã phải <= 5 MB.');

    const subKey = mnMediaSlug_(input.sub_key || input.sku || '', scope === 'proofs' ? mnNow_().slice(0, 7) : 'general');
    const rawName = String(input.file_name || (subKey + '.' + mnMediaMimeExt_(mime)));
    const fileSlug = mnMediaSlug_(rawName.replace(/\.[^.]+$/, ''), subKey) + '.' + mnMediaMimeExt_(mime);
    const logicalKey = scope + '/' + subKey + '/' + fileSlug;
    const isFolderPublic = scope !== 'proofs';
    const shareFileByLink = input.make_public !== false;

    return MN_DB.withLock(() => {
      const tree = mnMediaEnsureFolderTreeUnlocked_(input.root_folder_id || '', principal.userId);
      let targetFolder = tree.scopes[scope] || tree.root;
      if (subKey && subKey !== 'general') {
        targetFolder = mnMediaGetOrCreateSubfolder_(targetFolder, subKey, isFolderPublic) || targetFolder;
      }
      const blob = Utilities.newBlob(bytes, mime, fileSlug);
      const driveFile = targetFolder.createFile(blob);
      if (shareFileByLink && typeof driveFile.setSharing === 'function' &&
          DriveApp.Access && DriveApp.Permission && DriveApp.Access.ANYONE_WITH_LINK && DriveApp.Permission.VIEW) {
        try { driveFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (_) {}
      }
      const driveId = String(driveFile.getId());
      const cdnUrl = 'https://lh3.googleusercontent.com/d/' + driveId + '=w1200';
      const fileRow = MN_DB.insertUnlocked_('Files', {
        file_id: 'MED-' + mnOrderHash_({ driveId, logicalKey, ts: mnNow_() }).slice(0, 24).toUpperCase(),
        file_name: logicalKey,
        mime_type: mime,
        storage_provider: 'GOOGLE_DRIVE',
        storage_file_id: driveId,
        file_url: cdnUrl,
        file_size_bytes: bytes.length,
        uploaded_by: principal.userId,
        uploaded_at: mnNow_()
      }, principal.userId).data;

      let bound = null;
      if (input.bind_entity_type && input.bind_entity_id) {
        bound = mnMediaBindSingleUnlocked_(fileRow, input.bind_entity_type, input.bind_entity_id, input.bind_role || 'MAIN', principal.userId, 'Auto-bind uploaded Drive image');
        mnCatalogInvalidateStorefrontCache_();
      }
      return {
        success: true,
        file: fileRow,
        driveFileId: driveId,
        cdnUrl: cdnUrl,
        thumbUrl: mnMediaCdnUrl_(driveId, 360),
        bound: bound
      };
    });
  }

  // LINK_DRIVE: register an existing Google Drive link/ID or external HTTPS image URL
  const sourceUrl = mnCatalogText_(input.source_url || input.file_url || input.drive_id, 'liên kết hoặc Drive ID ảnh');
  const driveId = mnMediaExtractDriveId_(sourceUrl);
  const finalUrl = driveId ? ('https://lh3.googleusercontent.com/d/' + driveId + '=w1200') : sourceUrl;
  mnAssert_(/^https?:\/\//i.test(finalUrl), 'Liên kết ảnh phải là URL HTTPS hợp lệ hoặc Google Drive File ID.');

  let detectedName = String(input.file_name || '');
  let detectedMime = String(input.mime_type || 'image/webp').toLowerCase();
  let detectedBytes = Number(input.file_size_bytes || 0) || '';
  if (driveId && typeof DriveApp !== 'undefined' && typeof DriveApp.getFileById === 'function') {
    try {
      const df = DriveApp.getFileById(driveId);
      if (df) {
        if (!detectedName && typeof df.getName === 'function') detectedName = df.getName();
        if (typeof df.getMimeType === 'function' && df.getMimeType()) detectedMime = df.getMimeType();
        if (typeof df.getSize === 'function' && Number.isInteger(df.getSize())) detectedBytes = df.getSize();
        if (input.make_public !== false && typeof df.setSharing === 'function' &&
            DriveApp.Access && DriveApp.Permission && DriveApp.Access.ANYONE_WITH_LINK) {
          df.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        }
      }
    } catch (_) {}
  }

  const subKey = mnMediaSlug_(input.sub_key || input.sku || '', 'linked');
  const slugName = mnMediaSlug_(detectedName || (driveId || 'img'), 'img');
  const ext = detectedMime.includes('png') ? 'png' : (detectedMime.includes('jpeg') ? 'jpg' : mnMediaMimeExt_(detectedMime));
  const logicalKey = scope + '/' + subKey + '/' + (slugName.endsWith('.' + ext) ? slugName : (slugName + '.' + ext));

  return MN_DB.withLock(() => {
    const existing = MN_DB.all('Files').find(f =>
      driveId ? String(f.storage_file_id) === driveId : String(f.file_url) === finalUrl
    );
    const fileRow = existing || MN_DB.insertUnlocked_('Files', {
      file_id: 'MED-' + mnOrderHash_({ storage: driveId || finalUrl }).slice(0, 24).toUpperCase(),
      file_name: logicalKey,
      mime_type: detectedMime || 'image/jpeg',
      storage_provider: driveId ? 'GOOGLE_DRIVE' : 'EXTERNAL_URL',
      storage_file_id: driveId || finalUrl,
      file_url: finalUrl,
      file_size_bytes: detectedBytes,
      uploaded_by: principal.userId,
      uploaded_at: mnNow_()
    }, principal.userId).data;

    let bound = null;
    if (input.bind_entity_type && input.bind_entity_id) {
      bound = mnMediaBindSingleUnlocked_(fileRow, input.bind_entity_type, input.bind_entity_id, input.bind_role || 'MAIN', principal.userId, 'Bind Drive link asset');
      mnCatalogInvalidateStorefrontCache_();
    }
    return {
      success: true,
      reused: !!existing,
      file: fileRow,
      driveFileId: driveId || '',
      cdnUrl: finalUrl,
      thumbUrl: mnMediaCdnUrl_(driveId || finalUrl, 360),
      bound: bound
    };
  });
}

function mnMediaBindToEntity_(input, principal) {
  mnCatalogRequire_(principal, 'PRODUCT.MANAGE');
  input = input || {};
  return MN_DB.withLock(() => {
    const results = [];
    if (input.autoMatchByFilename === true) {
      const prodsByCode = {};
      MN_DB.all('Products').filter(p => String(p.status) === 'ACTIVE').forEach(p => {
        prodsByCode[String(p.sku || '').trim().toUpperCase()] = p;
      });
      const catsByCode = {};
      MN_DB.all('Categories').filter(c => String(c.status) === 'ACTIVE').forEach(c => {
        catsByCode[String(c.category_code || '').trim().toUpperCase()] = c;
      });
      MN_DB.all('Files').filter(f => String(f.mime_type || '').startsWith('image/')).forEach(f => {
        const parts = String(f.file_name || '').split('/');
        const base = (parts[parts.length - 1] || '').replace(/\.[^.]+$/, '').toUpperCase();
        const sub = (parts.length > 1 ? parts[parts.length - 2] : '').toUpperCase();
        const prod = prodsByCode[sub] || prodsByCode[base] ||
          Object.keys(prodsByCode).map(k => prodsByCode[k]).find(p => base.indexOf(String(p.sku || '').toUpperCase()) === 0);
        if (prod && !prod.main_image_url) {
          results.push(mnMediaBindSingleUnlocked_(f, 'PRODUCT', prod.product_id, 'MAIN', principal.userId, 'Auto-match filename to SKU'));
          return;
        }
        const cat = catsByCode[sub] || catsByCode[base];
        if (cat && !cat.image_url) {
          results.push(mnMediaBindSingleUnlocked_(f, 'CATEGORY', cat.category_id, 'MAIN', principal.userId, 'Auto-match filename to Category'));
        }
      });
    } else {
      const bindings = Array.isArray(input.bindings) ? input.bindings : [];
      mnAssert_(bindings.length > 0 && bindings.length <= 200, 'Danh sách gắn ảnh phải từ 1 đến 200 mục.');
      bindings.forEach(b => {
        const f = MN_DB.byId('Files', mnCatalogText_(b.file_id, 'file_id'));
        mnAssert_(f, 'Không tìm thấy tệp media ID=' + b.file_id);
        results.push(mnMediaBindSingleUnlocked_(f, b.entity_type, b.entity_id, b.role || 'MAIN', principal.userId, b.reason || 'Bind Drive media'));
      });
    }
    if (results.length) mnCatalogInvalidateStorefrontCache_();
    return { success: true, matchedCount: results.length, bindings: results };
  });
}

function mnMediaExportManifest_(filters, principal) {
  const list = mnMediaList_(filters || {}, principal);
  return {
    success: true,
    schemaVersion: '1.0',
    appCode: MN.APP_CODE,
    exportedAt: mnNow_(),
    storageProvider: 'GOOGLE_DRIVE',
    cdnTemplates: {
      googleCdn: 'https://lh3.googleusercontent.com/d/{storageFileId}=w{width}-rw',
      workerProxy: '?action=media&id={storageFileId}&w={width}'
    },
    folderConfig: list.config,
    totalAssets: list.items.length,
    assets: list.items.map(it => ({
      fileId: it.fileId,
      logicalKey: it.fileName,
      scope: it.scope,
      mimeType: it.mimeType,
      bytes: it.fileSizeBytes,
      storageProvider: it.storageProvider,
      storageFileId: it.storageFileId,
      cdnUrl: it.fileUrl,
      uploadedAt: it.uploadedAt,
      boundEntities: it.boundEntities
    }))
  };
}
