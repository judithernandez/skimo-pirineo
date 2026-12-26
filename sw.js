// Skimo Pirineo: siempre la última versión si hay conexión; sin conexión, lo último guardado
const V = 'skimo-v3';
const SHELL = ['./', 'index.html', 'app.js', 'zonas.js', 'maplibre-gl.js', 'maplibre-gl.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const TILES = /tile\.opentopomap\.org|arcgisonline\.com|elevation-tiles-prod/;
const DATA = /static\.avalanche\.report|api\.open-meteo\.com|translate\.googleapis\.com/;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => fetch(new Request(u, { cache: 'reload' })).then(r => r.ok && c.put(u, r)).catch(() => { })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('skimo-') && ![V, 'skimo-tiles', 'skimo-data'].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function recorta(c, max) { const ks = await c.keys(); for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]); }
async function redPrimero(req, cache, max) {
  const c = await caches.open(cache);
  try { const r = await fetch(req, { cache: 'no-cache' }); if (r.ok) { c.put(req, r.clone()); if (max && Math.random() < .05) recorta(c, max); } return r; }
  catch { const hit = await c.match(req, { ignoreSearch: cache === V }); if (hit) return hit; throw new Error('sin conexión'); }
}
self.addEventListener('fetch', e => {
  const u = e.request.url;
  if (e.request.method !== 'GET') return;
  if (TILES.test(u)) { // mapas y relieve: primero la copia guardada (no cambian)
    e.respondWith(caches.open('skimo-tiles').then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) { c.put(e.request, r.clone()); if (Math.random() < .02) recorta(c, 6000); } return r; }));
  } else if (DATA.test(u)) { // boletines, previsión y traducciones: red primero
    e.respondWith(redPrimero(e.request, 'skimo-data', 400));
  } else if (new URL(u).origin === location.origin) { // la propia app: red primero, para no mezclar versiones
    e.respondWith(redPrimero(e.request, V));
  }
});
