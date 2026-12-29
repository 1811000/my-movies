// Opens the app at once from the saved copy and fetches the newest one for next time.
// Movies are not kept here: they live in IndexedDB. Other apps share this address, so only this cache is touched.
const CACHE = 'my-movies-app';
const FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url), page = request.mode === 'navigate';
  if (request.method !== 'GET' || !(url.origin === location.origin || FONTS.includes(url.origin))) return;
  const key = page ? './' : request;
  const fresh = fetch(page ? new Request('./', { cache: 'no-cache' }) : request).then(async r => {
    if (r.ok || r.type === 'opaque') await (await caches.open(CACHE)).put(key, r.clone());
    return r;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(saved => saved || fresh));
});
