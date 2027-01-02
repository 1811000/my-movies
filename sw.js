// Opens the app at once from the saved copy, with or without internet, and keeps posters that were seen.
// Raise VERSION with every change, so phones fetch the new files. Movies are not kept here: they live in IndexedDB.
// Other apps share this address, so only caches starting with my-movies are touched.
const VERSION = 'my-movies-v32', PICTURES = 'my-movies-pictures', DATA = 'my-movies-data', MAX = 400;
const FILES = ['./', 'app.css', 'app.js', 'logic.js', 'posters.js', 'egypt.json', 'shows.json', 'coming.json', 'manifest.webmanifest', 'popcorn-180.png', 'popcorn-192.png', 'popcorn-512.png'];

// All files or none: a half-downloaded version is never used.
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('my-movies') && ![VERSION, PICTURES, DATA].includes(k)).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

async function picture(request) {
  const c = await caches.open(PICTURES), saved = await c.match(request.url);
  if (saved) return saved;
  const r = await fetch(request);
  if (r.ok || r.type === 'opaque') {
    await c.put(request.url, r.clone()).catch(() => {});
    const keys = await c.keys();
    if (keys.length > MAX) await Promise.all(keys.slice(0, keys.length - MAX).map(k => c.delete(k)));
  }
  return r;
}
self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (url.hostname.endsWith('.metahub.space') || (url.origin === location.origin && url.pathname.includes('/posters/'))) return e.respondWith(picture(request));
  if (url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true })).then(saved => saved || fetch(request)));
});
