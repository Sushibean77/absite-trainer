// Offline copy of the whole trainer. Change VERSION every time any file changes, or phones keep the old one.
const VERSION = '2.0.4';
const NAME = 'absite-' + VERSION;
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'fonts/atkinson-hyperlegible-next.woff2',
  'icon-32.png', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'models/bypass.html', 'models/three.min.js', 'data/charts.js',
  ...Array.from({ length: 35 }, (_, i) => `data/ch${String(i + 1).padStart(2, '0')}.js`)];

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(NAME);
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  if (await caches.has('absite-v1')) await self.skipWaiting(); // replace version 1 without asking
})()));

// Other trainers live on the same address and share this cache storage. Remove only our own old copies.
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('absite-') && k !== NAME) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });

// Saved copy first, so it opens at once with no signal.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const hit = await (await caches.open(NAME)).match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); } catch (err) {
      if (e.request.mode === 'navigate') return (await caches.open(NAME)).match('index.html');
      throw err;
    }
  })());
});
