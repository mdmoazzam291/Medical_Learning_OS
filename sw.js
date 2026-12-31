// Medretica service worker: makes the site installable and shows an offline page.
// Privacy rule: never cache learner pages, API responses or anything cross-origin.
// Only the static offline page, its stylesheet, the icon, and the public font and icon files are stored on the device (ADR-212).
const CACHE = 'medretica-shell-v3';
const LONG_LIVED = /^\/web\/(fonts\/[^/]+\.woff2|[^/]+\.(png|svg))$/;
const OFFLINE_URL = '/web/offline.html';
const OFFLINE_CSS = '/web/offline.css';
const PRECACHE = [OFFLINE_URL, OFFLINE_CSS, '/web/icon-192.png'];
const OFFLINE_FALLBACK_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — Medretica</title></head><body><main><h1>You\'re offline</h1><p>Medretica needs an internet connection to load your study workspace.</p><a href="/">Try again</a></main></body></html>';

// Static hosting with pretty URLs redirects /web/offline.html -> /web/offline (307).
// Returning a redirected Response for a navigate request fails in Chromium/TWA,
// so unwrap redirected precached responses into a fresh non-redirected Response.
// arrayBuffer() yields decoded bytes, so drop encoding/length headers too.
async function unredirect(response) {
  if (!response.redirected) return response;
  const headers = new Headers(response.headers);
  headers.delete('location');
  headers.delete('content-encoding');
  headers.delete('content-length');
  headers.delete('transfer-encoding');
  return new Response(await response.arrayBuffer(), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function precacheAsset(cache, url) {
  const response = await fetch(url, { cache: 'reload' });
  if (!response.ok) throw new Error(`precache_failed:${url}:${response.status}`);
  await cache.put(url, await unredirect(response));
}

async function offlineResponse() {
  const cached = await caches.match(OFFLINE_URL);
  if (cached) return unredirect(cached);
  return new Response(OFFLINE_FALLBACK_HTML, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(PRECACHE.map((url) => precacheAsset(cache, url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(offlineResponse));
    return;
  }
  const path = new URL(request.url).pathname;
  if (PRECACHE.includes(path)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
    return;
  }
  // Public fonts and icons: serve from the device, refresh in the background.
  if (LONG_LIVED.test(path)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const refresh = fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') cache.put(request, response.clone());
        return response;
      });
      if (cached) { event.waitUntil(refresh.catch(() => {})); return cached; }
      return refresh;
    }));
  }
});
