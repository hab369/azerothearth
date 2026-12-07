// Az Earth: keeps every map piece in the browser after its first download,
// so places you have already visited load instantly, even after closing the browser.
// Bump TILES when the map pieces themselves change; old copies are then cleared.
const TILES = 'azearth-tiles-v5', SHELL = 'azearth-shell-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('azearth-') && k !== TILES && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

async function cacheFirst(req, name) {
  const c = await caches.open(name), hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone()).catch(() => {});
  return r;
}
async function staleWhileRevalidate(req, name) {
  const c = await caches.open(name), hit = await c.match(req, { ignoreSearch: true });
  const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()).catch(() => {}); return r; }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/data/t/') || u.pathname.includes('/lib/')) e.respondWith(cacheFirst(e.request, TILES));   // map pieces never change in place
  else if (/\/data\/[^/]+\.js$/.test(u.pathname)) e.respondWith(staleWhileRevalidate(e.request, SHELL));          // place names, roads
});
