// Medretica service worker: makes the site installable and shows an offline page.
// Privacy rule: never cache learner pages, API responses or anything cross-origin.
// Only the static offline page, the icon, and the public font and icon files are stored on the device (ADR-212).
const CACHE = 'medretica-shell-v2';
const LONG_LIVED = /^\/web\/(fonts\/[^/]+\.woff2|[^/]+\.(png|svg))$/;
const OFFLINE_URL = '/web/offline.html';
const PRECACHE = [OFFLINE_URL, '/web/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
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
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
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
