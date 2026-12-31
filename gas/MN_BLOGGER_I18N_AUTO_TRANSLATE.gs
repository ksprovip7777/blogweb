/**
 * ============================================================================
 * MN_PPTANSAIGON / LOTUS GLASS — BLOGGER AUTO-TRANSLATION WORKER (VI -> EN / ZH-TW)
 * Standalone Google Apps Script (tách biệt khỏi Backend 2 Spreadsheet Web App)
 *
 * Mục tiêu:
 * - Người quản trị chỉ cần viết Bài viết (Posts) và Trang tĩnh (Pages) bằng TIẾNG VIỆT.
 * - Script chạy tự động theo lịch (mỗi giờ) dùng Blogger API v3 + LanguageApp:
 *   1. Dịch Bài viết tiếng Việt -> bản tiếng Anh (nhãn auto-i18n, i18n-en, i18n-src-<id>)
 *      và bản tiếng Trung (nhãn auto-i18n, i18n-zh-TW, i18n-src-<id>).
 *   2. Dịch Trang tĩnh tiếng Việt (/pages) -> bản tiếng Anh & tiếng Trung kèm marker
 *      <!-- MN-I18N-PAGE:lang=...;src=<id> --> để theme-customer.xml nhận diện ngôn ngữ.
 *   3. Gắn thanh điều hướng đa ngôn ngữ chuẩn SEO (<nav class="auto-i18n-language-nav">)
 *      chứa liên kết 2 chiều rel="alternate" hreflang="vi|en|zh-TW" cho cả 3 phiên bản.
 *   4. Bảo vệ HTML tags, code, URL và tên thương hiệu (Lotus Glass, MN_PPTANSAIGON, Zalo...).
 *
 * Cài đặt nhanh (3 bước):
 * 1. Tạo 1 Google Apps Script project riêng (dán file này + appsscript.json kèm theo).
 * 2. Vào Cài đặt dự án -> Thuộc tính tập lệnh (Script Properties) -> thêm:
 *      BLOGGER_BLOG_ID = <ID blog Blogger của bạn, lấy trên URL quản trị blogger.com/blog/posts/ID>
 * 3. Chạy hàm mnI18nTestSetup() để cấp quyền OAuth Blogger, sau đó chạy mnI18nSetupHourlyTrigger().
 * ============================================================================
 */

const MN_I18N_CONFIG = Object.freeze({
  SOURCE_LANGUAGE: 'vi',
  TARGETS: [
    { code: 'en', languageAppCode: 'en', hreflang: 'en', label: 'i18n-en', displayName: 'English' },
    { code: 'zh-TW', languageAppCode: 'zh-TW', hreflang: 'zh-TW', label: 'i18n-zh-TW', displayName: '繁體中文' }
  ],
  AUTO_PUBLISH_POSTS: true,   // false = tạo bản nháp để duyệt trước khi xuất bản
  AUTO_PUBLISH_PAGES: true,   // false = tạo bản nháp trang tĩnh để duyệt trước
  MAX_POSTS_PER_RUN: 2,       // Giới hạn số bài gốc mỗi lượt chạy để tránh timeout / rate limit
  MAX_PAGES_PER_RUN: 2,       // Giới hạn số trang tĩnh gốc mỗi lượt chạy
  MAX_TEXT_CHARS_PER_CALL: 2400,
  TRANSLATE_MIN_INTERVAL_MS: 1100,
  TRANSLATE_MAX_RETRIES: 4,
  AUTO_LABEL: 'auto-i18n',
  SOURCE_ID_LABEL_PREFIX: 'i18n-src-',
  NAV_MARKER_START: '<!-- AUTO-I18N-NAV-START -->',
  NAV_MARKER_END: '<!-- AUTO-I18N-NAV-END -->',
  PAGE_META_PREFIX: '<!-- MN-I18N-PAGE:',
  PROTECTED_TERMS: ['Lotus Glass', 'MN_PPTANSAIGON', 'Zalo', 'VAT', '0981 500 400']
});

function mnI18nBlogId_() {
  const id = String(PropertiesService.getScriptProperties().getProperty('BLOGGER_BLOG_ID') || '').trim();
  if (!id || !/^\d+$/.test(id)) {
    throw new Error('Chưa cấu hình Script Property BLOGGER_BLOG_ID hợp lệ (chỉ gồm chữ số).');
  }
  return id;
}

/** Kiểm tra kết nối Blogger API v3 + LanguageApp (chạy 1 lần khi mới cài đặt). */
function mnI18nTestSetup() {
  const blog = mnI18nBloggerReq_('get', '');
  const sampleEn = LanguageApp.translate('Ly thủy tinh gia dụng Lotus Glass chính hãng Việt Tiệp.', 'vi', 'en');
  const sampleZh = LanguageApp.translate('Ly thủy tinh gia dụng Lotus Glass chính hãng Việt Tiệp.', 'vi', 'zh-TW');
  const out = {
    success: true,
    blogId: mnI18nBlogId_(),
    blogName: blog.name || '',
    blogUrl: blog.url || '',
    sampleEn: sampleEn,
    sampleZh: sampleZh
  };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

/** Cài trigger tự động chạy mỗi giờ để dịch bài viết & trang tĩnh tiếng Việt mới. */
function mnI18nSetupHourlyTrigger() {
  mnI18nBlogId_();
  const triggers = ScriptApp.getProjectTriggers();
  if (!triggers.some(function(t) { return t.getHandlerFunction() === 'mnI18nRunBatch'; })) {
    ScriptApp.newTrigger('mnI18nRunBatch').timeBased().everyHours(1).create();
  }
  Logger.log('Đã cài trigger tự động chạy mnI18nRunBatch() mỗi giờ.');
}

/** Chạy 1 lượt dịch tự động cho cả Bài viết (Posts) và Trang tĩnh (Pages) + đồng bộ hreflang. */
function mnI18nRunBatch() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { status: 'busy' };
  try {
    const postResult = mnI18nProcessPosts_(false);
    const pageResult = mnI18nProcessPages_(false);
    mnI18nSyncAllNavigation_();
    const summary = {
      status: 'success',
      posts: postResult,
      pages: pageResult
    };
    Logger.log(JSON.stringify(summary));
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/** Chỉ đồng bộ lại thanh liên kết rel="alternate" hreflang trên toàn bộ bài viết & trang đã dịch. */
function mnI18nSyncNavOnly() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { status: 'busy' };
  try {
    return mnI18nSyncAllNavigation_();
  } finally {
    lock.releaseLock();
  }
}

/** Dịch lại bài viết & trang gần nhất (dùng khi cần cập nhật toàn bộ bản dịch cũ). */
function mnI18nRepairRecent() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Một tiến trình dịch khác đang chạy.');
  try {
    const postResult = mnI18nProcessPosts_(true);
    const pageResult = mnI18nProcessPages_(true);
    mnI18nSyncAllNavigation_();
    return { status: 'repaired', posts: postResult, pages: pageResult };
  } finally {
    lock.releaseLock();
  }
}

function mnI18nIsGeneratedPost_(post) {
  const labels = (post && post.labels) || [];
  return labels.some(function(x) {
    const low = String(x || '').trim().toLowerCase();
    return low === MN_I18N_CONFIG.AUTO_LABEL ||
      /^i18n-(en|zh-tw|zh-cn|zh)$/.test(low) ||
      low.indexOf(MN_I18N_CONFIG.SOURCE_ID_LABEL_PREFIX) === 0;
  });
}

function mnI18nIsGeneratedPage_(page) {
  const html = String((page && page.content) || '');
  return html.indexOf(MN_I18N_CONFIG.PAGE_META_PREFIX) !== -1;
}

function mnI18nStripNav_(html) {
  const content = String(html || '');
  const start = content.indexOf(MN_I18N_CONFIG.NAV_MARKER_START);
  const end = content.indexOf(MN_I18N_CONFIG.NAV_MARKER_END);
  if (start >= 0 && end >= start) {
    return (content.substring(0, start) + content.substring(end + MN_I18N_CONFIG.NAV_MARKER_END.length)).trim();
  }
  return content;
}

function mnI18nProcessPosts_(forceRetranslate) {
  const posts = mnI18nListItems_('/posts', 'LIVE', 100);
  const props = PropertiesService.getScriptProperties();
  let processedOriginals = 0;
  let translatedTargets = 0;

  posts.forEach(function(post) {
    if (processedOriginals >= MN_I18N_CONFIG.MAX_POSTS_PER_RUN) return;
    if (mnI18nIsGeneratedPost_(post)) return;
    if (!post.title || !post.content) return;

    const cleanSourceHtml = mnI18nStripNav_(post.content);
    const sourceHash = mnI18nShortHash_(post.title + '\n' + cleanSourceHtml);
    let touched = false;

    MN_I18N_CONFIG.TARGETS.forEach(function(target) {
      const key = 'MN_I18N_POST_' + post.id + '_' + target.code.replace(/[^A-Za-z0-9]/g, '_');
      const oldRaw = props.getProperty(key);
      const record = oldRaw ? JSON.parse(oldRaw) : null;
      if (!forceRetranslate && record && record.sourceHash === sourceHash && record.itemId) return;

      try {
        const trTitle = mnI18nTranslateText_(post.title, target.languageAppCode);
        const trContent = mnI18nTranslateHtml_(cleanSourceHtml, target.languageAppCode);
        const labels = (post.labels || []).filter(function(x) {
          const low = String(x || '').trim().toLowerCase();
          return low !== MN_I18N_CONFIG.AUTO_LABEL && !/^i18n-/.test(low);
        });
        labels.push(MN_I18N_CONFIG.AUTO_LABEL, target.label, MN_I18N_CONFIG.SOURCE_ID_LABEL_PREFIX + post.id);

        const body = { kind: 'blogger#post', title: trTitle, content: trContent, labels: labels };
        let saved;
        if (record && record.itemId) {
          const existing = mnI18nGetItem_('/posts', record.itemId);
          if (!existing || !((existing.labels || []).indexOf(MN_I18N_CONFIG.AUTO_LABEL) !== -1)) {
            Logger.log('Bỏ qua bài viết đã chỉnh tay (không còn nhãn auto-i18n): ' + record.itemId);
            return;
          }
          saved = mnI18nBloggerReq_('patch', '/posts/' + encodeURIComponent(record.itemId), body);
        } else {
          const draftFlag = !MN_I18N_CONFIG.AUTO_PUBLISH_POSTS;
          saved = mnI18nBloggerReq_('post', '/posts?isDraft=' + draftFlag, Object.assign({ blog: { id: mnI18nBlogId_() } }, body));
        }
        props.setProperty(key, JSON.stringify({ itemId: saved.id, sourceHash: sourceHash, target: target.code }));
        translatedTargets++;
        touched = true;
      } catch (err) {
        Logger.log('Lỗi dịch bài viết ' + post.id + ' -> ' + target.code + ': ' + err);
      }
    });

    if (touched) processedOriginals++;
  });

  return { scanned: posts.length, processedOriginals: processedOriginals, translatedTargets: translatedTargets };
}

function mnI18nProcessPages_(forceRetranslate) {
  const pages = mnI18nListItems_('/pages', 'LIVE', 100);
  const props = PropertiesService.getScriptProperties();
  let processedOriginals = 0;
  let translatedTargets = 0;

  pages.forEach(function(page) {
    if (processedOriginals >= MN_I18N_CONFIG.MAX_PAGES_PER_RUN) return;
    if (mnI18nIsGeneratedPage_(page)) return;
    if (!page.title || !page.content) return;

    const cleanSourceHtml = mnI18nStripNav_(page.content);
    const sourceHash = mnI18nShortHash_(page.title + '\n' + cleanSourceHtml);
    let touched = false;

    MN_I18N_CONFIG.TARGETS.forEach(function(target) {
      const key = 'MN_I18N_PAGE_' + page.id + '_' + target.code.replace(/[^A-Za-z0-9]/g, '_');
      const oldRaw = props.getProperty(key);
      const record = oldRaw ? JSON.parse(oldRaw) : null;
      if (!forceRetranslate && record && record.sourceHash === sourceHash && record.itemId) return;

      try {
        const trTitle = mnI18nTranslateText_(page.title, target.languageAppCode);
        const marker = MN_I18N_CONFIG.PAGE_META_PREFIX + 'lang=' + target.code + ';src=' + page.id + ' -->';
        const trContent = marker + '\n' + mnI18nTranslateHtml_(cleanSourceHtml, target.languageAppCode);
        const body = { kind: 'blogger#page', title: trTitle, content: trContent };

        let saved;
        if (record && record.itemId) {
          const existing = mnI18nGetItem_('/pages', record.itemId);
          if (!existing || String(existing.content || '').indexOf(MN_I18N_CONFIG.PAGE_META_PREFIX) === -1) {
            Logger.log('Bỏ qua trang tĩnh đã chỉnh tay (không còn marker tự động): ' + record.itemId);
            return;
          }
          saved = mnI18nBloggerReq_('patch', '/pages/' + encodeURIComponent(record.itemId), body);
        } else {
          const draftFlag = !MN_I18N_CONFIG.AUTO_PUBLISH_PAGES;
          saved = mnI18nBloggerReq_('post', '/pages?isDraft=' + draftFlag, Object.assign({ blog: { id: mnI18nBlogId_() } }, body));
        }
        props.setProperty(key, JSON.stringify({ itemId: saved.id, sourceHash: sourceHash, target: target.code }));
        translatedTargets++;
        touched = true;
      } catch (err) {
        Logger.log('Lỗi dịch trang tĩnh ' + page.id + ' -> ' + target.code + ': ' + err);
      }
    });

    if (touched) processedOriginals++;
  });

  return { scanned: pages.length, processedOriginals: processedOriginals, translatedTargets: translatedTargets };
}

function mnI18nSyncAllNavigation_() {
  const postsUpdated = mnI18nSyncGroupNav_('MN_I18N_POST_', '/posts');
  const pagesUpdated = mnI18nSyncGroupNav_('MN_I18N_PAGE_', '/pages');
  return { postsUpdated: postsUpdated, pagesUpdated: pagesUpdated };
}

function mnI18nSyncGroupNav_(propPrefix, endpointPrefix) {
  const props = PropertiesService.getScriptProperties().getProperties();
  const grouped = {};
  Object.keys(props).forEach(function(key) {
    if (key.indexOf(propPrefix) !== 0) return;
    try {
      const item = JSON.parse(props[key]);
      const sourceId = key.substring(propPrefix.length).replace(/_(en|zh_TW|zh_CN)$/, '');
      if (!grouped[sourceId]) grouped[sourceId] = {};
      grouped[sourceId][item.target] = item.itemId;
    } catch (_) {}
  });

  let updated = 0;
  Object.keys(grouped).forEach(function(sourceId) {
    const ids = grouped[sourceId];
    const source = mnI18nGetItem_(endpointPrefix, sourceId);
    if (!source || !source.url) return;

    const entries = [{ shortCode: 'vi', hreflang: 'vi', label: '🇻🇳 Tiếng Việt', item: source }];
    MN_I18N_CONFIG.TARGETS.forEach(function(t) {
      if (!ids[t.code]) return;
      const targetItem = mnI18nGetItem_(endpointPrefix, ids[t.code]);
      if (targetItem && targetItem.status === 'LIVE' && targetItem.url) {
        const flag = t.code === 'en' ? '🇬🇧 ' : '🇹🇼 ';
        entries.push({
          shortCode: t.code.indexOf('zh') === 0 ? 'zh' : t.code,
          hreflang: t.hreflang,
          label: flag + t.displayName,
          item: targetItem
        });
      }
    });
    if (entries.length < 2) return;

    const linksHtml = entries.map(function(other) {
      return '<a data-auto-i18n-link="' + other.shortCode + '" rel="alternate" hreflang="' + other.hreflang + '" href="' + mnI18nEscAttr_(other.item.url) + '">' + other.label + '</a>';
    }).join(' ');
    const navHtml = MN_I18N_CONFIG.NAV_MARKER_START +
      '<nav class="auto-i18n-language-nav" aria-label="Language versions">' + linksHtml + '</nav>' +
      MN_I18N_CONFIG.NAV_MARKER_END;

    entries.forEach(function(entry) {
      const curContent = String(entry.item.content || '');
      const clean = mnI18nStripNav_(curContent);
      const nextContent = clean + '\n' + navHtml;
      if (nextContent !== curContent) {
        mnI18nBloggerReq_('patch', endpointPrefix + '/' + encodeURIComponent(entry.item.id), { content: nextContent });
        updated++;
      }
    });
  });

  return updated;
}

/** Dịch thuần text node HTML, giữ nguyên thẻ HTML, script, style, code, pre, svg và tên thương hiệu. */
function mnI18nTranslateHtml_(html, targetLang) {
  const tokens = String(html || '').split(/(<[^>]*>)/g);
  let protectedDepth = 0;
  const protectedTags = { script: 1, style: 1, pre: 1, code: 1, textarea: 1, svg: 1, math: 1, noscript: 1 };
  return tokens.map(function(token) {
    if (!token) return token;
    if (token.charAt(0) === '<') {
      const match = token.match(/^<\s*(\/?)\s*([a-zA-Z0-9:-]+)/);
      if (match && protectedTags[match[2].toLowerCase()]) {
        if (match[1]) protectedDepth = Math.max(0, protectedDepth - 1);
        else if (!/\/\s*>$/.test(token)) protectedDepth++;
      }
      return token;
    }
    if (protectedDepth || !token.trim()) return token;
    return mnI18nTranslateText_(token, targetLang);
  }).join('');
}

function mnI18nTranslateText_(text, targetLang) {
  let masked = String(text || '');
  if (!masked.trim()) return masked;

  const placeholders = [];
  MN_I18N_CONFIG.PROTECTED_TERMS.forEach(function(term, idx) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'g');
    if (re.test(masked)) {
      const token = '[[MN_KEEP_' + idx + ']]';
      placeholders.push({ token: token, term: term });
      masked = masked.replace(re, token);
    }
  });

  const chunks = mnI18nSplitText_(masked, MN_I18N_CONFIG.MAX_TEXT_CHARS_PER_CALL);
  let translated = chunks.map(function(chunk) {
    if (!chunk.trim()) return chunk;
    return mnI18nCallLanguageApp_(chunk, targetLang);
  }).join('');

  placeholders.forEach(function(item) {
    const re = new RegExp('\\[\\[\\s*' + item.token.slice(2, -2) + '\\s*\\]\\]', 'g');
    translated = translated.replace(re, item.term);
  });
  return translated;
}

function mnI18nCallLanguageApp_(chunk, targetLang) {
  const props = PropertiesService.getScriptProperties();
  const key = 'MN_I18N_LAST_CALL_MS';
  let lastError = null;
  for (let attempt = 0; attempt <= MN_I18N_CONFIG.TRANSLATE_MAX_RETRIES; attempt++) {
    const now = Date.now();
    const prev = Number(props.getProperty(key) || 0);
    const waitMs = MN_I18N_CONFIG.TRANSLATE_MIN_INTERVAL_MS - (now - prev);
    if (waitMs > 0) Utilities.sleep(waitMs);
    try {
      props.setProperty(key, String(Date.now()));
      return LanguageApp.translate(chunk, MN_I18N_CONFIG.SOURCE_LANGUAGE, targetLang);
    } catch (err) {
      lastError = err;
      const msg = String(err && err.message ? err.message : err);
      const transient = /quá nhiều lần|too many times|rate|try again|temporar|internal error/i.test(msg);
      if (!transient || attempt >= MN_I18N_CONFIG.TRANSLATE_MAX_RETRIES) break;
      Utilities.sleep(Math.min(15000, 1200 * Math.pow(2, attempt)));
    }
  }
  throw new Error('LanguageApp.translate thất bại sau retry: ' + lastError);
}

function mnI18nSplitText_(text, maxChars) {
  const out = [];
  let rest = String(text);
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(' ', maxChars);
    if (cut < Math.floor(maxChars * 0.55)) cut = maxChars;
    out.push(rest.substring(0, cut));
    rest = rest.substring(cut);
  }
  if (rest) out.push(rest);
  return out;
}

function mnI18nListItems_(endpointPrefix, status, maxCount) {
  const results = [];
  let pageToken = '';
  do {
    let path = endpointPrefix + '?maxResults=50&fetchBodies=true&status=' + encodeURIComponent(status);
    if (pageToken) path += '&pageToken=' + encodeURIComponent(pageToken);
    const resp = mnI18nBloggerReq_('get', path);
    (resp.items || []).forEach(function(item) { if (results.length < maxCount) results.push(item); });
    pageToken = resp.nextPageToken || '';
  } while (pageToken && results.length < maxCount);
  return results;
}

function mnI18nGetItem_(endpointPrefix, itemId) {
  try {
    return mnI18nBloggerReq_('get', endpointPrefix + '/' + encodeURIComponent(itemId) + '?view=ADMIN');
  } catch (err) {
    if (/Blogger API HTTP 404\b/.test(String(err))) return null;
    throw err;
  }
}

function mnI18nBloggerReq_(method, path, body) {
  const url = 'https://www.googleapis.com/blogger/v3/blogs/' + encodeURIComponent(mnI18nBlogId_()) + path;
  const options = {
    method: method,
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }
  };
  if (body !== undefined) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  const resp = UrlFetchApp.fetch(url, options);
  const code = resp.getResponseCode();
  const text = resp.getContentText();
  if (code < 200 || code >= 300) throw new Error('Blogger API HTTP ' + code + ': ' + text.substring(0, 800));
  return text ? JSON.parse(text) : {};
}

function mnI18nShortHash_(str) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str || ''), Utilities.Charset.UTF_8);
  return bytes.slice(0, 12).map(function(b) {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function mnI18nEscAttr_(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
