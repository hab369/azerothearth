// Az Earth: keeps every map piece in the browser after its first download,
// so places you have already visited load instantly, even after closing the browser.
// Bump TILES when the map pieces themselves change; old copies are then cleared.
const TILES = 'azearth-tiles-v5', SHELL = 'azearth-shell-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('azearth-') && k !== TILES && k !== SHELL) await caches.delete(k);
  const fixed = ['data/t/i/4/8/7.webp','data/t/i/5/16/14.webp','data/t/i/5/17/14.webp','data/t/i/6/33/29.webp','data/t/i/6/34/29.webp','data/t/i/7/67/59.webp','data/t/i/7/68/59.webp','data/t/i/8/114/139.webp','data/t/i/8/135/118.webp','data/t/i/8/136/118.webp','data/t/i/8/137/118.webp','data/t/i/9/229/279.webp','data/t/i/9/270/236.webp','data/t/i/9/271/236.webp','data/t/i/9/272/236.webp','data/t/i/9/273/236.webp','data/t/i/9/274/236.webp','data/t/i/9/275/236.webp','data/t/i/9/275/237.webp'];   // pieces redrawn since they were saved (stray lines in open sea removed)
  const tc = await caches.open(TILES); for (const p of fixed) await tc.delete(new URL(p, self.registration.scope).href, { ignoreSearch: true });
  // close-up pieces were re-saved lighter again: drop old saved copies of that level once
  if (!(await tc.match('purge-i9-q74'))) { for (const r of await tc.keys()) if (r.url.includes('/data/t/i/9/')) await tc.delete(r);
    await tc.put('purge-i9-q74', new Response('1')); }
  if (!(await tc.match('purge-i10-seams'))) { for (const r of await tc.keys()) if (r.url.includes('/data/t/i/10/')) await tc.delete(r);
    await tc.put('purge-i10-seams', new Response('1')); }   // close-up pieces re-saved with edges evened out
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
  if (u.pathname.includes('/data/t/') || u.pathname.includes('/lib/') || /\/data\/pack\/.+\.bin$/.test(u.pathname)) e.respondWith(cacheFirst(e.request, TILES));   // map pieces never change in place
  else if (/\/data\/[^/]+\.js$/.test(u.pathname)) e.respondWith(staleWhileRevalidate(e.request, SHELL));          // place names, roads
});
