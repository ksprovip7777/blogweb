'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function loadWorker() {
  const workerPath = path.resolve(__dirname, '..', 'workers', 'backend2-proxy.js');
  const mod = await import(pathToFileURL(workerPath).href);
  return mod.default;
}

const ENV = {
  BACKEND2_GAS_URL: 'https://script.google.com/macros/s/AKfycb_TEST_DEPLOYMENT_ID/exec',
  ALLOWED_ORIGINS: 'https://customer-test.blogspot.com,https://staff-test.blogspot.com',
  UPSTREAM_TIMEOUT_MS: '5000'
};

test('Cloudflare Worker enforces CORS allowlist, methods, JSON object & action validation, and security headers', async () => {
  const worker = await loadWorker();

  // Disallowed OPTIONS origin -> 403 with diagnostic payload (no wildcard)
  const badOpt = await worker.fetch(new Request('https://worker.test/', {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example' }
  }), ENV);
  assert.equal(badOpt.status, 403);
  assert.equal(badOpt.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(badOpt.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.ok(badOpt.headers.get('X-Request-Id'));
  const badOptJson = await badOpt.json();
  assert.equal(badOptJson.error, 'ORIGIN_NOT_ALLOWED');
  assert.equal(badOptJson.receivedOrigin, 'https://evil.example');
  assert.equal(badOptJson.configuredOriginCount, 2);

  // Normalized ALLOWED_ORIGINS: trailing slashes, full paths, uppercase, quotes, newline/semicolon, wildcard ignored
  const messyEnv = {
    GAS_WEBAPP_URL: ENV.BACKEND2_GAS_URL,
    ALLOWED_ORIGINS: '"HTTPS://Customer-Test.blogspot.com/" ; https://staff-test.blogspot.com/p/portal.html\n*'
  };
  const normOpt = await worker.fetch(new Request('https://worker.test/', {
    method: 'OPTIONS',
    headers: { Origin: 'https://customer-test.blogspot.com' }
  }), messyEnv);
  assert.equal(normOpt.status, 204);
  assert.equal(normOpt.headers.get('Access-Control-Allow-Origin'), 'https://customer-test.blogspot.com');

  const wildcardBlocked = await worker.fetch(new Request('https://worker.test/', {
    method: 'OPTIONS',
    headers: { Origin: 'https://random-other.blogspot.com' }
  }), messyEnv);
  assert.equal(wildcardBlocked.status, 403);

  // Allowed OPTIONS origin -> 204
  const okOpt = await worker.fetch(new Request('https://worker.test/', {
    method: 'OPTIONS',
    headers: { Origin: 'https://customer-test.blogspot.com' }
  }), ENV);
  assert.equal(okOpt.status, 204);
  assert.equal(okOpt.headers.get('Access-Control-Allow-Origin'), 'https://customer-test.blogspot.com');

  // GET non-health -> 405
  const badGet = await worker.fetch(new Request('https://worker.test/?action=dump', {
    method: 'GET',
    headers: { Origin: 'https://customer-test.blogspot.com' }
  }), ENV);
  assert.equal(badGet.status, 405);

  // POST wrong Content-Type -> 415
  const badCt = await worker.fetch(new Request('https://worker.test/', {
    method: 'POST',
    headers: { Origin: 'https://customer-test.blogspot.com', 'Content-Type': 'text/plain' },
    body: '{"action":"mnAuthMe"}'
  }), ENV);
  assert.equal(badCt.status, 415);

  // POST JSON array -> 400
  const arrPost = await worker.fetch(new Request('https://worker.test/', {
    method: 'POST',
    headers: { Origin: 'https://customer-test.blogspot.com', 'Content-Type': 'application/json' },
    body: '[]'
  }), ENV);
  assert.equal(arrPost.status, 400);
  assert.equal((await arrPost.json()).error, 'JSON_OBJECT_REQUIRED');

  // POST missing action -> 400
  const noAction = await worker.fetch(new Request('https://worker.test/', {
    method: 'POST',
    headers: { Origin: 'https://customer-test.blogspot.com', 'Content-Type': 'application/json' },
    body: '{"foo":"bar"}'
  }), ENV);
  assert.equal(noAction.status, 400);
  assert.equal((await noAction.json()).error, 'ACTION_REQUIRED');
});

test('Cloudflare Worker forwards valid JSON, guards non-JSON HTML upstream responses, and handles timeouts', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;

  try {
    // 1. Valid upstream JSON response
    global.fetch = async () => new Response(JSON.stringify({ success: true, backend: 'BACKEND_2', status: 'READY' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
    const healthRes = await worker.fetch(new Request('https://worker.test/?action=health', {
      method: 'GET',
      headers: { Origin: 'https://customer-test.blogspot.com' }
    }), ENV);
    assert.equal(healthRes.status, 200);
    assert.equal((await healthRes.json()).status, 'READY');

    // 1b. Public storefront GET route is also allowlisted and forwards safe lang query parameter
    let capturedUpstreamUrl = '';
    global.fetch = async (url) => {
      capturedUpstreamUrl = String(url);
      return new Response(JSON.stringify({ success: true, status: 'READY', language: 'en' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    };
    const sfRes = await worker.fetch(new Request('https://worker.test/?action=storefront&lang=zh-TW', {
      method: 'GET',
      headers: { Origin: 'https://customer-test.blogspot.com' }
    }), ENV);
    assert.equal(sfRes.status, 200);
    assert.match(capturedUpstreamUrl, /action=storefront/);
    assert.match(capturedUpstreamUrl, /lang=zh-TW/);

    // Invalid lang value is dropped before forwarding upstream
    await worker.fetch(new Request('https://worker.test/?action=storefront&lang=invalid_script', {
      method: 'GET',
      headers: { Origin: 'https://customer-test.blogspot.com' }
    }), ENV);
    assert.ok(!capturedUpstreamUrl.includes('lang=invalid_script'));

    // 2. Upstream returns HTML login/error page -> 502 BACKEND2_UPSTREAM_INVALID_RESPONSE
    global.fetch = async () => new Response('<html><body>Google Sign In</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' }
    });
    const htmlRes = await worker.fetch(new Request('https://worker.test/', {
      method: 'POST',
      headers: { Origin: 'https://customer-test.blogspot.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mnAuthMe', sessionToken: 'abc' })
    }), ENV);
    assert.equal(htmlRes.status, 502);
    assert.equal((await htmlRes.json()).error, 'BACKEND2_UPSTREAM_INVALID_RESPONSE');

    // 3. Upstream abort/timeout -> 504 BACKEND2_UPSTREAM_TIMEOUT
    global.fetch = async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    };
    const timeoutRes = await worker.fetch(new Request('https://worker.test/', {
      method: 'POST',
      headers: { Origin: 'https://customer-test.blogspot.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mnAuthMe', sessionToken: 'abc' })
    }), ENV);
    assert.equal(timeoutRes.status, 504);
    assert.equal((await timeoutRes.json()).error, 'BACKEND2_UPSTREAM_TIMEOUT');

    // 4. Edge-cached Google Drive Media Proxy (GET ?action=media&id=...&w=...)
    const badMedia = await worker.fetch(new Request('https://worker.test/?action=media&id=bad', {
      method: 'GET',
      headers: { Origin: 'https://customer-test.blogspot.com' }
    }), ENV);
    assert.equal(badMedia.status, 400);
    assert.equal((await badMedia.json()).error, 'INVALID_MEDIA_ID');

    let mediaAttemptUrls = [];
    global.fetch = async (url) => {
      mediaAttemptUrls.push(String(url));
      if (mediaAttemptUrls.length === 1) {
        return new Response('not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
      }
      return new Response(new Uint8Array([82, 73, 70, 70]), {
        status: 200,
        headers: { 'Content-Type': 'image/webp' }
      });
    };
    const okMedia = await worker.fetch(new Request('https://worker.test/?action=media&id=1DriveFileIdValid12345&w=480', {
      method: 'GET',
      headers: { Origin: 'https://customer-test.blogspot.com' }
    }), ENV);
    assert.equal(okMedia.status, 200);
    assert.equal(okMedia.headers.get('Content-Type'), 'image/webp');
    assert.match(okMedia.headers.get('Cache-Control'), /public,\s*max-age=604800/);
    assert.match(mediaAttemptUrls[0], /lh3\.googleusercontent\.com\/d\/1DriveFileIdValid12345=w480-rw/);
    assert.match(mediaAttemptUrls[1], /drive\.google\.com\/thumbnail\?id=1DriveFileIdValid12345&sz=w480/);
  } finally {
    global.fetch = originalFetch;
  }
});
