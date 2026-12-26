// Skimo Pirineo: funciona sin conexión con lo último que hayas visto
const V = 'skimo-v2';
const SHELL = ['./', 'index.html', 'app.js', 'zonas.js', 'maplibre-gl.js', 'maplibre-gl.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const TILES = /tile\.opentopomap\.org|arcgisonline\.com|elevation-tiles-prod/;
const DATA = /static\.avalanche\.report|api\.open-meteo\.com/;
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('skimo-') && k !== V && k !== 'skimo-tiles' && k !== 'skimo-data').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
async function recorta(c, max) { const ks = await c.keys(); for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]); }
self.addEventListener('fetch', e => {
  const u = e.request.url;
  if (e.request.method !== 'GET') return;
  if (TILES.test(u)) { // mapas y relieve: primero la copia guardada
    e.respondWith(caches.open('skimo-tiles').then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) { c.put(e.request, r.clone()); if (Math.random() < .02) recorta(c, 6000); } return r; }));
  } else if (DATA.test(u)) { // boletines y previsión: primero la red, si no hay, lo guardado
    e.respondWith(caches.open('skimo-data').then(async c => { try { const r = await fetch(e.request); if (r.ok) { c.put(e.request, r.clone()); if (Math.random() < .05) recorta(c, 300); } return r; } catch { const hit = await c.match(e.request, { ignoreSearch: false }); if (hit) return hit; throw new Error('offline'); } }));
  } else if (new URL(u).origin === location.origin) {
    e.respondWith(caches.match(e.request).then(hit => { const net = fetch(e.request).then(r => { if (r.ok) caches.open(V).then(c => c.put(e.request, r.clone())); return r; }).catch(() => hit); return hit || net; }));
  }
});
