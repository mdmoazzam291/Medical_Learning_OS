import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import edgeWorker from '../cloudflare/edge-worker.js';

const swSource = await readFile(new URL('../sw.js', import.meta.url), 'utf8');

function createSwHarness({ fetchImpl, cacheEntries = new Map() } = {}) {
  const listeners = new Map();
  let skipWaitingCalled = false;
  let clientsClaimed = false;
  const stores = new Map([['medretica-shell-v3', cacheEntries]]);

  const cacheObj = (map) => ({
    async put(key, res) { map.set(typeof key === 'string' ? key : new URL(key.url).pathname, res); },
    async match(key) { return map.get(typeof key === 'string' ? key : new URL(key.url).pathname); },
  });

  const self = {
    location: { origin: 'https://medretica.com' },
    addEventListener(type, fn) { listeners.set(type, fn); },
    skipWaiting() { skipWaitingCalled = true; },
    clients: { claim() { clientsClaimed = true; } },
  };

  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      return cacheObj(stores.get(name));
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async match(key) {
      const k = typeof key === 'string' ? key : new URL(key.url).pathname;
      for (const map of stores.values()) {
        if (map.has(k)) return map.get(k);
      }
      return undefined;
    },
  };

  vm.runInNewContext(swSource, {
    self,
    caches,
    fetch: fetchImpl,
    URL,
    Headers,
    Response,
    Promise,
    Error,
  });

  const dispatch = async (type, event = {}) => {
    const fn = listeners.get(type);
    assert.ok(fn, `missing listener: ${type}`);
    let waited = null;
    let responded = null;
    fn({
      ...event,
      waitUntil(p) { waited = p; },
      respondWith(p) { responded = p; },
    });
    if (waited) await waited;
    return responded ? await responded : undefined;
  };

  return {
    dispatch,
    stores,
    cacheEntries,
    get skipWaitingCalled() { return skipWaitingCalled; },
    get clientsClaimed() { return clientsClaimed; },
  };
}

function fakeRedirectedResponse(body, contentType) {
  const res = new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      location: '/web/offline',
      'content-encoding': 'br',
      'content-length': '999',
      'transfer-encoding': 'chunked',
    },
  });
  Object.defineProperty(res, 'redirected', { value: true });
  return res;
}

test('sw.js precaches offline.html (unwrapping 307 redirect), offline.css, and icon-192.png', async () => {
  const fetchImpl = async (url) => {
    if (url === '/web/offline.html') return fakeRedirectedResponse('<h1>Offline</h1>', 'text/html; charset=utf-8');
    if (url === '/web/offline.css') return new Response('body{}', { status: 200, headers: { 'Content-Type': 'text/css' } });
    if (url === '/web/icon-192.png') return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/png' } });
    throw new Error('unexpected fetch: ' + url);
  };
  const h = createSwHarness({ fetchImpl });
  await h.dispatch('install');
  assert.equal(h.skipWaitingCalled, true);

  const cachedHtml = h.cacheEntries.get('/web/offline.html');
  assert.ok(cachedHtml, 'offline.html must be precached');
  assert.equal(cachedHtml.redirected, false, 'cached offline.html must not be redirected');
  assert.equal(cachedHtml.headers.get('location'), null);
  assert.equal(cachedHtml.headers.get('content-encoding'), null);
  assert.equal(cachedHtml.headers.get('content-length'), null);
  assert.equal(cachedHtml.headers.get('transfer-encoding'), null);
  assert.equal(cachedHtml.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await cachedHtml.text(), '<h1>Offline</h1>');

  assert.ok(h.cacheEntries.get('/web/offline.css'), 'offline.css must be precached');
  assert.ok(h.cacheEntries.get('/web/icon-192.png'), 'icon-192.png must be precached');
});

test('sw.js serves non-redirected cached offline page when offline navigation fails, and unwraps stale redirected cache entries', async () => {
  const cacheEntries = new Map([
    ['/web/offline.html', fakeRedirectedResponse('<h1>Cached Offline</h1>', 'text/html; charset=utf-8')],
    ['/web/offline.css', new Response('body{color:green}', { status: 200, headers: { 'Content-Type': 'text/css' } })],
  ]);
  const h = createSwHarness({
    cacheEntries,
    fetchImpl: async () => { throw new TypeError('offline'); },
  });

  const navRes = await h.dispatch('fetch', {
    request: { method: 'GET', mode: 'navigate', url: 'https://medretica.com/web/medical' },
  });
  assert.equal(navRes.status, 200);
  assert.equal(navRes.redirected, false);
  assert.match(await navRes.text(), /Cached Offline/);

  const cssRes = await h.dispatch('fetch', {
    request: { method: 'GET', mode: 'no-cors', url: 'https://medretica.com/web/offline.css' },
  });
  assert.equal(await cssRes.text(), 'body{color:green}');
});

test('sw.js returns a minimal 503 HTML fallback when offline cache entry is missing', async () => {
  const h = createSwHarness({ fetchImpl: async () => { throw new TypeError('offline'); } });
  const navRes = await h.dispatch('fetch', {
    request: { method: 'GET', mode: 'navigate', url: 'https://medretica.com/' },
  });
  assert.equal(navRes.status, 503);
  assert.match(navRes.headers.get('content-type') || '', /text\/html/);
  assert.match(await navRes.text(), /offline/i);
});

test('sw.js bypasses cross-origin API and auth requests', async () => {
  const h = createSwHarness({ fetchImpl: async () => { throw new Error('should not fetch'); } });
  const apiRes = await h.dispatch('fetch', {
    request: { method: 'GET', mode: 'cors', url: 'https://api.medretica.com/study-api/health' },
  });
  assert.equal(apiRes, undefined);
});

test('edge-worker redirects plain HTTP on non-local hosts with 308 and avoids proxy loops', async () => {
  const redirectRes = await edgeWorker.fetch(new Request('http://medretica.com/.well-known/assetlinks.json?x=1'), {});
  assert.equal(redirectRes.status, 308);
  assert.equal(redirectRes.headers.get('location'), 'https://medretica.com/.well-known/assetlinks.json?x=1');
  assert.equal(redirectRes.headers.get('x-mlos-edge'), 'cloudflare');

  const cfVisitorRes = await edgeWorker.fetch(new Request('http://medretica.com/__edge-health', {
    headers: { 'cf-visitor': '{"scheme":"https"}' },
  }), {});
  assert.equal(cfVisitorRes.status, 200);

  const xfpRes = await edgeWorker.fetch(new Request('http://medretica.com/__edge-health', {
    headers: { 'x-forwarded-proto': 'https, http' },
  }), {});
  assert.equal(xfpRes.status, 200);

  const localRes = await edgeWorker.fetch(new Request('http://localhost/__edge-health'), {});
  assert.equal(localRes.status, 200);
});
