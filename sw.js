const CACHE = 'bookshelf-v3';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'store.js', 'library.js', 'drive.js', 'convert-worker.js',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'vendor/sql-wasm.js', 'vendor/sql-wasm.wasm', 'vendor/mobi.wasm'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bookshelf-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
// Show the stored copy at once (bookshop signal), refresh it quietly for next time. Google requests are left alone.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
