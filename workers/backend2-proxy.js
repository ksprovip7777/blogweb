/**
 * MN_PPTANSAIGON Backend 2 Cloudflare Worker proxy.
 *
 * Configure Worker variables:
 *   BACKEND2_GAS_URL    = dedicated Backend 2 TEST Web App /exec URL
 *   ALLOWED_ORIGINS     = comma-separated exact Blogger TEST origins
 *   UPSTREAM_TIMEOUT_MS = optional upstream fetch timeout (5000-30000, default 25000)
 *
 * Never point this Worker at Backend 1 or the legacy KV Debt Worker.
 * Never log request bodies, passwords, or session tokens.
 */
const DEFAULT_MAX_BODY_BYTES = 65536;
const BULK_ADMIN_MAX_BODY_BYTES = 524288;
const BULK_ADMIN_ACTIONS = new Set([
  'mnCatalogBulkUpsert',
  'mnCrmBulkCreateCustomers',
  'mnMediaSaveDriveAsset',
  'mnMediaBindToEntity',
  'mnKvStageCustomerRows',
  'mnKvStageOrderRows',
  'mnKvImportCustomerXlsx',
  'mnKvImportOrderXlsx',
  'mnDebtHandoverCreateBatch',
  'mnDebtHandoverScanImage'
]);
const STOREFRONT_MUTATION_RE = /^(mnCatalog(?!Get|List|Quote)|mnPromotion(?!Get|List)|mnMedia(Save|Bind|Delete))/;
const STOREFRONT_CACHE_CONTROL = 'public, max-age=30, s-maxage=120, stale-while-revalidate=300';
const STOREFRONT_LANGS = ['', 'vi', 'en', 'zh-TW', 'zh-CN', 'zh', 'zh-Hant', 'zh-Hans'];
let storefrontCacheEpoch = 1;
const DEFAULT_UPSTREAM_TIMEOUT_MS = 30000;
const MIN_UPSTREAM_TIMEOUT_MS = 5000;
const MAX_UPSTREAM_TIMEOUT_MS = 45000;

function normalizeOrigin(value) {
  const cleaned = String(value || '').trim().replace(/^['"]+|['"]+$/g, '');
  if (!cleaned || cleaned === '*') return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin.toLowerCase();
  } catch (_) {
    return '';
  }
}

function allowedOrigins(env) {
  const raw = [
    env && env.ALLOWED_ORIGINS,
    env && env.ALLOWED_ORIGIN
  ].filter(Boolean).join(',');
  return Array.from(new Set(
    raw
      .split(/[,;\s]+/)
      .map(normalizeOrigin)
      .filter(Boolean)
  ));
}

function isOriginAllowed(origin, allowed) {
  const normalized = normalizeOrigin(origin);
  return !!normalized && allowed.includes(normalized);
}

function resolveUpstreamUrl(env) {
  return String((env && (env.BACKEND2_GAS_URL || env.GAS_WEBAPP_URL)) || '').trim();
}

function resolveTimeoutMs(env) {
  const raw = Number(env && env.UPSTREAM_TIMEOUT_MS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_UPSTREAM_TIMEOUT_MS;
  return Math.max(MIN_UPSTREAM_TIMEOUT_MS, Math.min(MAX_UPSTREAM_TIMEOUT_MS, Math.floor(raw)));
}

function createRequestId(request) {
  const incoming = String((request && request.headers && request.headers.get('X-Request-Id')) || '').trim();
  if (/^[A-Za-z0-9_-]{8,64}$/.test(incoming)) return incoming;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'req_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

function baseHeaders(request, env, requestId) {
  const origin = request.headers.get('Origin') || '';
  const allowed = allowedOrigins(env);
  const headers = new Headers({
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Request-Id, Accept',
    'Access-Control-Expose-Headers': 'X-Request-Id',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'X-Request-Id': requestId
  });
  if (isOriginAllowed(origin, allowed)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  return headers;
}

function jsonResponse(body, status, headers) {
  const out = new Headers(headers || {});
  out.set('Content-Type', 'application/json; charset=utf-8');
  out.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers: out });
}

function getEdgeCache() {
  try {
    if (typeof caches !== 'undefined' && caches && caches.default) {
      return caches.default;
    }
  } catch (_) {}
  return null;
}

function buildStorefrontCacheKey(workerOrigin, clientOrigin, lang) {
  const safeOrigin = encodeURIComponent(normalizeOrigin(clientOrigin) || 'public');
  const safeLang = encodeURIComponent(String(lang || 'vi').toLowerCase());
  return new Request(`${workerOrigin}/__edge_cache/storefront?v=${storefrontCacheEpoch}&origin=${safeOrigin}&lang=${safeLang}`, {
    method: 'GET'
  });
}

async function purgeStorefrontEdgeCache(workerOrigin, allowedList) {
  storefrontCacheEpoch += 1;
  const cache = getEdgeCache();
  if (!cache) return;
  const origins = ['public', ...(allowedList || [])];
  const langs = Array.from(new Set(STOREFRONT_LANGS.map(lg => String(lg || 'vi').toLowerCase())));
  const tasks = [];
  for (const orig of origins) {
    for (const lg of langs) {
      const key = new Request(`${workerOrigin}/__edge_cache/storefront?v=${storefrontCacheEpoch - 1}&origin=${encodeURIComponent(orig)}&lang=${encodeURIComponent(lg)}`, {
        method: 'GET'
      });
      tasks.push(cache.delete(key).catch(() => false));
    }
  }
  await Promise.all(tasks);
}

async function fetchUpstreamJson(targetUrl, init, timeoutMs, headers, requestId, cachePolicy) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(targetUrl, { ...init, signal: controller.signal });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return jsonResponse(
        { success: false, code: 'UPSTREAM_TIMEOUT', error: 'BACKEND2_UPSTREAM_TIMEOUT', requestId },
        504,
        headers
      );
    }
    return jsonResponse(
      { success: false, code: 'UPSTREAM_UNAVAILABLE', error: 'BACKEND2_UPSTREAM_UNAVAILABLE', requestId },
      502,
      headers
    );
  } finally {
    clearTimeout(timer);
  }

  let text = '';
  try {
    text = await response.text();
  } catch (_) {
    return jsonResponse(
      { success: false, code: 'UPSTREAM_UNAVAILABLE', error: 'BACKEND2_UPSTREAM_UNAVAILABLE', requestId },
      502,
      headers
    );
  }

  // Guard against GAS returning HTML error/auth pages on misconfigured deployment.
  let parsedUpstream;
  try {
    parsedUpstream = JSON.parse(text);
  } catch (_) {
    return jsonResponse(
      { success: false, code: 'UPSTREAM_INVALID_RESPONSE', error: 'BACKEND2_UPSTREAM_INVALID_RESPONSE', requestId },
      502,
      headers
    );
  }

  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  if (cachePolicy && response.status === 200 && parsedUpstream && parsedUpstream.success !== false) {
    responseHeaders.set('Cache-Control', cachePolicy);
  } else {
    responseHeaders.set('Cache-Control', 'no-store');
  }
  return new Response(text, { status: response.status, headers: responseHeaders });
}

export default {
  async fetch(request, env) {
    const requestId = createRequestId(request);
    const headers = baseHeaders(request, env, requestId);
    const origin = request.headers.get('Origin') || '';
    const allowed = allowedOrigins(env);

    if (request.method === 'OPTIONS') {
      if (!isOriginAllowed(origin, allowed)) {
        return jsonResponse({
          success: false,
          code: 'ORIGIN_NOT_ALLOWED',
          error: 'ORIGIN_NOT_ALLOWED',
          receivedOrigin: origin || null,
          configuredOriginCount: allowed.length,
          hint: allowed.length
            ? 'Thêm chính xác origin nhận được vào biến môi trường ALLOWED_ORIGINS của Cloudflare Worker.'
            : 'Biến môi trường ALLOWED_ORIGINS trên Cloudflare Worker đang trống hoặc chưa cấu hình.',
          requestId
        }, 403, headers);
      }
      return new Response(null, { status: 204, headers });
    }

    if (origin && !isOriginAllowed(origin, allowed)) {
      return jsonResponse({
        success: false,
        code: 'ORIGIN_NOT_ALLOWED',
        error: 'ORIGIN_NOT_ALLOWED',
        receivedOrigin: origin,
        configuredOriginCount: allowed.length,
        hint: allowed.length
          ? 'Thêm chính xác origin nhận được vào biến môi trường ALLOWED_ORIGINS của Cloudflare Worker.'
          : 'Biến môi trường ALLOWED_ORIGINS trên Cloudflare Worker đang trống hoặc chưa cấu hình.',
        requestId
      }, 403, headers);
    }

    const upstream = resolveUpstreamUrl(env);
    if (!upstream || !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec\/?$/.test(upstream)) {
      return jsonResponse(
        { success: false, error: 'BACKEND2_TEST_UPSTREAM_NOT_CONFIGURED', requestId },
        503,
        headers
      );
    }

    const timeoutMs = resolveTimeoutMs(env);
    const url = new URL(upstream);

    if (request.method === 'GET') {
      const reqParams = new URL(request.url).searchParams;
      const action = reqParams.get('action') || 'health';
      if (action === 'media') {
        const mediaId = String(reqParams.get('id') || '').trim();
        if (!/^[A-Za-z0-9_-]{15,80}$/.test(mediaId)) {
          return jsonResponse({ success: false, error: 'INVALID_MEDIA_ID', requestId }, 400, headers);
        }
        const rawW = Number(reqParams.get('w') || 800);
        const width = Math.max(80, Math.min(2000, Math.floor(Number.isFinite(rawW) && rawW > 0 ? rawW : 800)));
        const mediaHeaders = {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'X-Content-Type-Options': 'nosniff',
          'X-Request-Id': requestId
        };
        const candidates = [
          `https://lh3.googleusercontent.com/d/${mediaId}=w${width}-rw`,
          `https://drive.google.com/thumbnail?id=${mediaId}&sz=w${width}`
        ];
        for (const upstreamImgUrl of candidates) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 15000);
          try {
            const imgRes = await fetch(upstreamImgUrl, {
              method: 'GET',
              redirect: 'follow',
              headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' },
              signal: controller.signal
            });
            clearTimeout(timer);
            const cType = String(imgRes.headers.get('content-type') || '');
            if (imgRes.ok && cType.toLowerCase().startsWith('image/')) {
              return new Response(imgRes.body, {
                status: 200,
                headers: {
                  ...mediaHeaders,
                  'Content-Type': cType,
                  'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400'
                }
              });
            }
          } catch (_) {
            clearTimeout(timer);
          }
        }
        return jsonResponse({ success: false, error: 'MEDIA_UPSTREAM_UNAVAILABLE', requestId }, 502, headers);
      }
      if (action !== 'health' && action !== 'storefront') {
        return jsonResponse({ success: false, error: 'GET_ROUTE_NOT_ALLOWED', requestId }, 405, headers);
      }
      url.searchParams.set('action', action);
      let normLang = '';
      if (action === 'storefront') {
        const lang = String(reqParams.get('lang') || '').trim();
        if (/^(vi|en|zh|zh-TW|zh-CN|zh-Hant|zh-Hans)$/i.test(lang)) {
          normLang = lang;
          url.searchParams.set('lang', lang);
        }
        const edgeCache = getEdgeCache();
        const workerOrigin = new URL(request.url).origin;
        const cacheKey = buildStorefrontCacheKey(workerOrigin, origin, normLang);
        if (edgeCache) {
          try {
            const cachedRes = await edgeCache.match(cacheKey);
            if (cachedRes) {
              const hitHeaders = new Headers(cachedRes.headers);
              hitHeaders.set('X-Request-Id', requestId);
              hitHeaders.set('X-Edge-Cache', 'HIT');
              if (isOriginAllowed(origin, allowed)) {
                hitHeaders.set('Access-Control-Allow-Origin', origin);
              }
              return new Response(cachedRes.body, { status: cachedRes.status, headers: hitHeaders });
            }
          } catch (_) {}
        }
        const freshRes = await fetchUpstreamJson(
          url.toString(),
          { method: 'GET', redirect: 'follow', headers: { 'Accept': 'application/json' } },
          timeoutMs,
          headers,
          requestId,
          STOREFRONT_CACHE_CONTROL
        );
        const outHeaders = new Headers(freshRes.headers);
        outHeaders.set('X-Edge-Cache', edgeCache ? 'MISS' : 'BYPASS');
        const bodyText = await freshRes.text();
        const clientRes = new Response(bodyText, { status: freshRes.status, headers: outHeaders });
        if (edgeCache && freshRes.status === 200 && outHeaders.get('Cache-Control') === STOREFRONT_CACHE_CONTROL) {
          try {
            await edgeCache.put(cacheKey, new Response(bodyText, { status: 200, headers: outHeaders }));
          } catch (_) {}
        }
        return clientRes;
      }
      return fetchUpstreamJson(
        url.toString(),
        { method: 'GET', redirect: 'follow', headers: { 'Accept': 'application/json' } },
        timeoutMs,
        headers,
        requestId
      );
    }

    if (request.method !== 'POST') {
      return jsonResponse({ success: false, error: 'METHOD_NOT_ALLOWED', requestId }, 405, headers);
    }

    const contentType = request.headers.get('Content-Type') || '';
    if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
      return jsonResponse({ success: false, error: 'JSON_CONTENT_TYPE_REQUIRED', requestId }, 415, headers);
    }

    const rawLength = request.headers.get('Content-Length');
    if (rawLength !== null) {
      const declaredLength = Number(rawLength);
      if (!Number.isFinite(declaredLength) || declaredLength < 0 || declaredLength > BULK_ADMIN_MAX_BODY_BYTES) {
        return jsonResponse({ success: false, error: 'REQUEST_BODY_SIZE_INVALID', maxBytes: BULK_ADMIN_MAX_BODY_BYTES, requestId }, 413, headers);
      }
    }

    let body;
    try {
      body = await request.text();
    } catch (_) {
      return jsonResponse({ success: false, error: 'REQUEST_BODY_UNREADABLE', requestId }, 400, headers);
    }

    const byteLength = new TextEncoder().encode(body || '').byteLength;
    if (!body || byteLength > BULK_ADMIN_MAX_BODY_BYTES) {
      return jsonResponse({ success: false, error: 'REQUEST_BODY_SIZE_INVALID', maxBytes: BULK_ADMIN_MAX_BODY_BYTES, requestId }, 413, headers);
    }

    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (_) {
      return jsonResponse({ success: false, error: 'INVALID_JSON', requestId }, 400, headers);
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ success: false, error: 'JSON_OBJECT_REQUIRED', requestId }, 400, headers);
    }
    const actionName = typeof parsed.action === 'string' ? parsed.action.trim() : '';
    if (!actionName) {
      return jsonResponse({ success: false, error: 'ACTION_REQUIRED', requestId }, 400, headers);
    }

    const actionMaxBytes = BULK_ADMIN_ACTIONS.has(actionName) ? BULK_ADMIN_MAX_BODY_BYTES : DEFAULT_MAX_BODY_BYTES;
    if (byteLength > actionMaxBytes) {
      return jsonResponse(
        { success: false, error: 'REQUEST_BODY_SIZE_INVALID', maxBytes: actionMaxBytes, receivedBytes: byteLength, requestId },
        413,
        headers
      );
    }

    const postRes = await fetchUpstreamJson(
      url.toString(),
      {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body
      },
      timeoutMs,
      headers,
      requestId
    );
    if (postRes.status === 200 && STOREFRONT_MUTATION_RE.test(actionName)) {
      await purgeStorefrontEdgeCache(new URL(request.url).origin, allowed);
    }
    return postRes;
  }
};
