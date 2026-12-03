/**
 * MN_PPTANSAIGON Backend 2 Cloudflare Worker proxy.
 *
 * Configure Worker variables:
 *   BACKEND2_GAS_URL = dedicated Backend 2 TEST Web App /exec URL
 *   ALLOWED_ORIGINS  = comma-separated exact Blogger TEST origins
 *
 * Never point this Worker at Backend 1 or the legacy KV Debt Worker.
 * Never log request bodies, passwords, or session tokens.
 */
const MAX_BODY_CHARS = 65536;

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = allowedOrigins(env);
  const headers = new Headers({
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    'Cache-Control': 'no-store'
  });
  if (origin && allowed.includes(origin)) {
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

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);
    const origin = request.headers.get('Origin') || '';
    const allowed = allowedOrigins(env);

    if (request.method === 'OPTIONS') {
      if (!origin || !allowed.includes(origin)) {
        return jsonResponse({ success: false, error: 'ORIGIN_NOT_ALLOWED' }, 403, headers);
      }
      return new Response(null, { status: 204, headers });
    }

    if (origin && !allowed.includes(origin)) {
      return jsonResponse({ success: false, error: 'ORIGIN_NOT_ALLOWED' }, 403, headers);
    }

    const upstream = String(env.BACKEND2_GAS_URL || '').trim();
    if (!upstream || !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec\/?$/.test(upstream)) {
      return jsonResponse({ success: false, error: 'BACKEND2_TEST_UPSTREAM_NOT_CONFIGURED' }, 503, headers);
    }

    const url = new URL(upstream);
    if (request.method === 'GET') {
      const action = new URL(request.url).searchParams.get('action') || 'health';
      if (action !== 'health') {
        return jsonResponse({ success: false, error: 'GET_ROUTE_NOT_ALLOWED' }, 405, headers);
      }
      url.searchParams.set('action', 'health');
      try {
        const response = await fetch(url.toString(), {
          method: 'GET',
          redirect: 'follow',
          headers: { 'Accept': 'application/json' }
        });
        const text = await response.text();
        const responseHeaders = new Headers(headers);
        responseHeaders.set('Content-Type', response.headers.get('Content-Type') || 'application/json; charset=utf-8');
        return new Response(text, { status: response.status, headers: responseHeaders });
      } catch (_) {
        return jsonResponse({ success: false, error: 'BACKEND2_UPSTREAM_UNAVAILABLE' }, 502, headers);
      }
    }

    if (request.method !== 'POST') {
      return jsonResponse({ success: false, error: 'METHOD_NOT_ALLOWED' }, 405, headers);
    }

    const contentType = request.headers.get('Content-Type') || '';
    if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
      return jsonResponse({ success: false, error: 'JSON_CONTENT_TYPE_REQUIRED' }, 415, headers);
    }

    const declaredLength = Number(request.headers.get('Content-Length') || 0);
    if (declaredLength > MAX_BODY_CHARS) {
      return jsonResponse({ success: false, error: 'REQUEST_BODY_SIZE_INVALID' }, 413, headers);
    }

    let body;
    try {
      body = await request.text();
    } catch (_) {
      return jsonResponse({ success: false, error: 'REQUEST_BODY_UNREADABLE' }, 400, headers);
    }
    if (!body || body.length > MAX_BODY_CHARS) {
      return jsonResponse({ success: false, error: 'REQUEST_BODY_SIZE_INVALID' }, 413, headers);
    }

    try {
      JSON.parse(body);
    } catch (_) {
      return jsonResponse({ success: false, error: 'INVALID_JSON' }, 400, headers);
    }

    try {
      const response = await fetch(url.toString(), {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body
      });
      const text = await response.text();
      const responseHeaders = new Headers(headers);
      responseHeaders.set('Content-Type', response.headers.get('Content-Type') || 'application/json; charset=utf-8');
      return new Response(text, { status: response.status, headers: responseHeaders });
    } catch (_) {
      return jsonResponse({ success: false, error: 'BACKEND2_UPSTREAM_UNAVAILABLE' }, 502, headers);
    }
  }
};