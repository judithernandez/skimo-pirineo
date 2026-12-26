/* Skimo Pirineo — planificador de esquí de montaña
   Datos en directo:
   - Boletines de aludes: feed EAWS (static.avalanche.report), CAAML JSON de Météo-France, ICGC, Lauegi, Aragón y Andorra
   - Previsión y nieve modelada: Open-Meteo
   - Relieve: Terrarium (AWS Open Data); mapa: OpenTopoMap / Esri
*/
{
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const n0 = x => Math.round(x).toLocaleString('es-ES');
const n1 = x => (Math.round(x * 10) / 10).toLocaleString('es-ES');
const pad = x => String(x).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fdia = s => { const [a, b, c] = s.split('-'); return new Date(a, b - 1, c).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }); };
const RAD = Math.PI / 180;

/* ---------- constantes ---------- */
const EAWS = 'https://static.avalanche.report/eaws_bulletins';
const PROVS = [['FR', 'Météo-France'], ['ES-AR', 'Aragón'], ['ES-CT', 'ICGC Catalunya'], ['ES-CT-L', 'Lauegi Aran'], ['AD', 'Andorra']];
const DV = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5, no_snow: 0 };
const DN = ['Sin nieve', '1 · Débil', '2 · Limitado', '3 · Marcado', '4 · Fuerte', '5 · Muy fuerte'];
const DCOL = ['#5b6b80', '#ccff66', '#ffff00', '#ff9900', '#ff0000', '#8b0000'];
const DTXT = ['El boletín indica que no hay nieve suficiente para dar un nivel.',
  'Condiciones en general favorables. Cuidado en pendientes extremas.',
  'Condiciones en su mayoría favorables. Elegir bien las pendientes, sobre todo en las orientaciones y alturas señaladas.',
  'Condiciones críticas. Un solo esquiador puede desencadenar un alud. Mucha experiencia y prudencia.',
  'Condiciones muy críticas. Evitar el terreno de aludes.',
  'Situación extraordinaria. No ir a la montaña.'];
const ASP = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const ASPES = { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' };
const PROB = {
  new_snow: ['Nieve reciente', 'La nieve nueva aún no se ha asentado. El peligro sube con la cantidad caída, el viento y el frío, y baja en pocos días.'],
  wind_slab: ['Placas de viento', 'El viento acumula nieve compacta en laderas de sotavento, collados, canales y bajo crestas. Se rompen de golpe al cargarlas. Suelen notarse por la nieve más dura y "hueca".'],
  persistent_weak_layers: ['Capas débiles persistentes', 'Hay una capa frágil enterrada (escarcha, cristales facetados) que tarda semanas en estabilizarse. Difícil de detectar: aludes grandes y desencadenamientos a distancia.'],
  wet_snow: ['Nieve húmeda', 'El calor o la lluvia empapan el manto y lo debilitan. Peligro creciente durante el día: madrugar y volver pronto.'],
  gliding_snow: ['Deslizamiento basal', 'Todo el manto resbala sobre hierba o roca lisa. Se ven grietas en forma de boca. Imprevisible: no pararse debajo.'],
  cornices: ['Cornisas', 'Voladizos de nieve en las crestas que pueden romperse. No acercarse al borde.'],
  no_distinct_avalanche_problem: ['Sin problema definido', 'El boletín no destaca un problema concreto.'],
  favourable_situation: ['Situación favorable', 'El manto está en general estable.']
};
const WMO = { 0: 'Despejado', 1: 'Casi despejado', 2: 'Nubes y claros', 3: 'Cubierto', 45: 'Niebla', 48: 'Niebla helada', 51: 'Llovizna', 53: 'Llovizna', 55: 'Llovizna', 56: 'Llovizna helada', 57: 'Llovizna helada', 61: 'Lluvia débil', 63: 'Lluvia', 65: 'Lluvia fuerte', 66: 'Lluvia helada', 67: 'Lluvia helada', 71: 'Nieve débil', 73: 'Nieve', 75: 'Nevada fuerte', 77: 'Granizo fino', 80: 'Chubascos', 81: 'Chubascos', 82: 'Chubascos fuertes', 85: 'Chubascos de nieve', 86: 'Chubascos de nieve fuertes', 95: 'Tormenta', 96: 'Tormenta', 99: 'Tormenta' };
const LANG = { fr: 'francés', ca: 'catalán', es: 'castellano', en: 'inglés', oc: 'aranés' };
// Método de reducción elemental (Munter): pendiente máxima recomendada según nivel
const LIM = { 1: 45, 2: 40, 3: 35, 4: 30, 5: 0 };

const S = { day: 0, B: [{}, {}], dates: [], load: [{}, {}], route: null, T: [], sel: null, tab: 'donde', zona: null, di: 0, rank: null, point: null, wx: {}, d3: true };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };

function toast(t, ms = 3000) { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', ms); }
function chips() {
  const L = S.load[S.day], out = [];
  const d = S.dates[S.day];
  out.push(`<span class="chip">Boletín del ${esc(fdia(d))}</span>`);
  for (const [p, nm] of PROVS) {
    const st = L[p];
    if (st === 'err') out.push(`<span class="chip err">${esc(nm)}: no disponible</span>`);
    else if (st === 'old') out.push(`<span class="chip err">${esc(nm)}: boletín de ayer</span>`);
  }
  if (!navigator.onLine) out.push('<span class="chip err">Sin conexión: datos guardados</span>');
  $('estado').innerHTML = out.join('');
}

/* ---------- boletines ---------- */
const clean = h => { if (!h) return ''; const d = new DOMParser().parseFromString(String(h).replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n'), 'text/html'); return d.body.textContent.replace(/\n{3,}/g, '\n\n').trim(); };
async function getJSON(u) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return r.json(); }
async function loadDay(i) {
  const date = S.dates[i], prev = ymd(addDays(new Date(date), -1)), map = {};
  await Promise.all(PROVS.map(async ([p]) => {
    let j = null;
    try { j = await getJSON(`${EAWS}/${date}/${date}-${p}.json`); S.load[i][p] = 'ok'; }
    catch { if (i === 0) { try { j = await getJSON(`${EAWS}/${prev}/${prev}-${p}.json`); S.load[i][p] = 'old'; } catch { S.load[i][p] = 'err'; } } else S.load[i][p] = 'err'; }
    for (const b of (j?.bulletins || [])) for (const r of (b.regions || [])) {
      const id = String(r.regionID).split(':')[0];
      if (!map[id]) map[id] = b;
    }
  }));
  S.B[i] = map;
}
const bound = v => v == null ? null : (/treeline/i.test(v) ? 2100 : parseFloat(v));
function inElev(el, e) { if (!el) return true; const lo = bound(el.lowerBound), hi = bound(el.upperBound); return (lo == null || e >= lo) && (hi == null || e < hi); }
function ratings(b) { return (b?.dangerRatings || []).filter(r => r.mainValue in DV); }
function dangerAt(b, e) { const rs = ratings(b).filter(r => inElev(r.elevation, e)); return rs.length ? Math.max(...rs.map(r => DV[r.mainValue])) : null; }
function dangerMax(b) { const rs = ratings(b); return rs.length ? Math.max(...rs.map(r => DV[r.mainValue])) : null; }
function dangerDesc(b) {
  const rs = ratings(b); if (!rs.length) return 'Sin nivel publicado';
  const seen = new Set(), out = [];
  for (const r of [...rs].sort((a, b) => DV[b.mainValue] - DV[a.mainValue])) {
    const lo = bound(r.elevation?.lowerBound), hi = bound(r.elevation?.upperBound), v = DV[r.mainValue];
    const as = r.aspects?.length && r.aspects.length < 8 ? ' en caras ' + r.aspects.map(a => ASPES[a] || a).join(', ') : '';
    const t = (lo != null ? `por encima de ${n0(lo)} m` : hi != null ? `por debajo de ${n0(hi)} m` : as ? '' : 'a todas las alturas') + as;
    const per = r.validTimePeriod === 'earlier' ? ' (mañana)' : r.validTimePeriod === 'later' ? ' (tarde)' : '';
    const k = v + t + per; if (seen.has(k)) continue; seen.add(k);
    out.push(`${v ? 'Riesgo ' + v : 'Sin nieve'} ${t.trim()}${per}`);
  }
  return out.join(' · ');
}
const zonaB = rid => S.B[S.day][rid];

/* ---------- geometría ---------- */
function pip(x, y, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
function ridAt(lon, lat) {
  for (const f of ZONAS.features) {
    const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    if (polys.some(p => pip(lon, lat, p[0]))) return f.properties.rid;
  }
  return null;
}
const FEAT = Object.fromEntries(ZONAS.features.map(f => [f.properties.rid, f]));
const ZN = {}; // zona -> {nombre, rids, c:[lon,lat], oficial}
for (const f of ZONAS.features) {
  const p = f.properties, z = ZN[p.zona] || (ZN[p.zona] = { id: p.zona, nombre: p.nombre, rids: [], pts: [], oficial: p.oficial });
  z.rids.push(p.rid);
  const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const pp of polys) for (const q of pp[0]) z.pts.push(q);
}
for (const z of Object.values(ZN)) { const xs = z.pts.map(p => p[0]), ys = z.pts.map(p => p[1]); z.c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; delete z.pts; }
const zonaDe = rid => ZN[FEAT[rid]?.properties.zona];
function zonaMax(z, day = S.day) { let m = null; for (const r of z.rids) { const d = dangerMax(S.B[day][r]); if (d != null) m = Math.max(m ?? 0, d); } return m; }
function hav(a, b) { const s = Math.sin((b[1] - a[1]) * RAD / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(s)); }

/* ---------- relieve (DEM Terrarium) ---------- */
const DEMURL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const demCache = new Map();
function mkCanvas(w, h) { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
async function demTile(z, x, y, signal) {
  const k = z + '/' + x + '/' + y; if (demCache.has(k)) return demCache.get(k);
  const p = (async () => {
    const r = await fetch(DEMURL.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal, mode: 'cors' });
    if (!r.ok) throw new Error('dem');
    const bm = await createImageBitmap(await r.blob());
    const c = mkCanvas(256, 256), cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(bm, 0, 0);
    const d = cx.getImageData(0, 0, 256, 256).data, e = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) e[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
    return e;
  })();
  demCache.set(k, p); p.catch(() => demCache.delete(k));
  if (demCache.size > 400) demCache.delete(demCache.keys().next().value);
  return p;
}
const tileXY = (lon, lat, z) => { const n = 2 ** z; return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(lat * RAD) + 1 / Math.cos(lat * RAD)) / Math.PI) / 2 * n]; };
const DZ = 14;
async function elevMany(pts) { // pts: [[lon,lat],...] -> elevaciones
  const need = new Set(); for (const p of pts) { const [fx, fy] = tileXY(p[0], p[1], DZ); need.add(Math.floor(fx) + '/' + Math.floor(fy)); }
  const T = {}; await Promise.all([...need].map(async k => { const [x, y] = k.split('/').map(Number); try { T[k] = await demTile(DZ, x, y); } catch { T[k] = null; } }));
  return pts.map(p => {
    const [fx, fy] = tileXY(p[0], p[1], DZ), tx = Math.floor(fx), ty = Math.floor(fy), e = T[tx + '/' + ty]; if (!e) return NaN;
    const px = Math.min(254.999, Math.max(0, (fx - tx) * 256 - .5)), py = Math.min(254.999, Math.max(0, (fy - ty) * 256 - .5)), ix = Math.floor(px), iy = Math.floor(py), ax = px - ix, ay = py - iy, i = iy * 256 + ix;
    return e[i] * (1 - ax) * (1 - ay) + e[i + 1] * ax * (1 - ay) + e[i + 256] * (1 - ax) * ay + e[i + 257] * ax * ay;
  });
}
const off = (p, dE, dN) => [p[0] + dE / (111320 * Math.cos(p[1] * RAD)), p[1] + dN / 110540];
async function terrain(pts, h = 15) { // pendiente (°) y orientación de cada punto
  const q = []; for (const p of pts) q.push(off(p, h, 0), off(p, -h, 0), off(p, 0, h), off(p, 0, -h));
  const e = await elevMany(q);
  return pts.map((p, i) => { const gx = (e[i * 4] - e[i * 4 + 1]) / (2 * h), gy = (e[i * 4 + 2] - e[i * 4 + 3]) / (2 * h); const s = Math.atan(Math.hypot(gx, gy)) / RAD; const a = (Math.atan2(-gx, -gy) / RAD + 360) % 360; return { s: isFinite(s) ? s : 0, a, asp: ASP[Math.round(a / 45) % 8] }; });
}

/* ---------- capa de pendientes (calculada en el móvil a partir del relieve) ---------- */
function slopeColor(s) { return s >= 45 ? [156, 39, 176, 200] : s >= 40 ? [229, 50, 27, 190] : s >= 35 ? [245, 154, 12, 180] : s >= 30 ? [246, 227, 10, 160] : [0, 0, 0, 0]; }
maplibregl.addProtocol('slope', async (params, ac) => {
  const [z, x, y] = params.url.replace('slope://', '').split('/').map(Number);
  const e = await demTile(z, x, y, ac.signal);
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / 2 ** z))) / RAD;
  const px = 40075016.7 * Math.cos(lat * RAD) / (256 * 2 ** z);
  const c = mkCanvas(256, 256), cx = c.getContext('2d'), im = cx.createImageData(256, 256), d = im.data;
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const l = e[j * 256 + Math.max(0, i - 1)], r = e[j * 256 + Math.min(255, i + 1)], u = e[Math.max(0, j - 1) * 256 + i], dn = e[Math.min(255, j + 1) * 256 + i];
    const wx = (i === 0 || i === 255) ? 1 : 2, wy = (j === 0 || j === 255) ? 1 : 2;
    const s = Math.atan(Math.hypot((r - l) / (wx * px), (dn - u) / (wy * px))) / RAD, col = slopeColor(s), k = (j * 256 + i) * 4;
    d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = col[3];
  }
  cx.putImageData(im, 0, 0);
  const blob = c.convertToBlob ? await c.convertToBlob({ type: 'image/png' }) : await new Promise(r => c.toBlob(r, 'image/png'));
  return { data: await blob.arrayBuffer() };
});

/* ---------- mapa ---------- */
const map = new maplibregl.Map({
  container: 'map', attributionControl: { compact: true },
  style: {
    version: 8,
    sources: {
      topo: { type: 'raster', tiles: ['a', 'b', 'c'].map(s => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`), tileSize: 256, maxzoom: 17, attribution: '© OpenStreetMap, SRTM · OpenTopoMap (CC-BY-SA)' },
      sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'Imágenes © Esri' },
      dem: { type: 'raster-dem', tiles: [DEMURL], encoding: 'terrarium', tileSize: 256, maxzoom: 15, attribution: 'Relieve: Terrarium (AWS)' },
      hs: { type: 'raster-dem', tiles: [DEMURL], encoding: 'terrarium', tileSize: 256, maxzoom: 15 },
      slope: { type: 'raster', tiles: ['slope://{z}/{x}/{y}'], tileSize: 256, minzoom: 11, maxzoom: 15 },
      zonas: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      ruta: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      punto: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
    },
    layers: [
      { id: 'topo', type: 'raster', source: 'topo' },
      { id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' } },
      { id: 'hs', type: 'hillshade', source: 'hs', paint: { 'hillshade-exaggeration': .35, 'hillshade-shadow-color': '#0b1830' } },
      { id: 'slope', type: 'raster', source: 'slope', layout: { visibility: 'none' }, paint: { 'raster-opacity': .75 } },
      { id: 'zf', type: 'fill', source: 'zonas', paint: { 'fill-color': ['get', 'col'], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, .5, 11, .22, 13, .08] } },
      { id: 'zl', type: 'line', source: 'zonas', paint: { 'line-color': '#0d1b2e', 'line-width': ['interpolate', ['linear'], ['zoom'], 7, .8, 12, 2], 'line-opacity': .8 } },
      { id: 'rc', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0d1b2e', 'line-width': 8 } },
      { id: 'rl', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'col'], 'line-width': ['case', ['get', 'sel'], 7, 4.5] } },
      { id: 'pt', type: 'circle', source: 'punto', paint: { 'circle-radius': 7, 'circle-color': '#4fc3f7', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } }
    ]
  },
  center: [1.25, 42.62], zoom: 7.3, pitch: 0, maxPitch: 80
});
window.skimoMap = map;
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'bottom-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
const ready = new Promise(r => map.on('load', r));
ready.then(() => { set3d(true, false); });
map.on('error', e => { if (String(e?.error?.message || '').includes('slope')) return; });

function set3d(on, fly = true) {
  S.d3 = on; $('b3d').setAttribute('aria-pressed', on);
  if (on) { map.setTerrain({ source: 'dem', exaggeration: 1.25 }); if (fly) map.easeTo({ pitch: 60, duration: 800 }); }
  else { map.setTerrain(null); if (fly) map.easeTo({ pitch: 0, duration: 600 }); }
}

let zmk = [];
function pintaZonas() {
  const fs = ZONAS.features.map(f => { const d = dangerMax(zonaB(f.properties.rid)); return { ...f, properties: { ...f.properties, d: d ?? -1, col: d == null ? '#7d8ea3' : DCOL[d] } }; });
  map.getSource('zonas')?.setData({ type: 'FeatureCollection', features: fs });
  zmk.forEach(m => m.remove()); zmk = [];
  if (!$('cZonas').checked) return;
  for (const z of Object.values(ZN)) {
    const d = zonaMax(z), el = document.createElement('div'), rk = S.tab === 'donde' && S.rank ? S.rank.find(x => x.z.id === z.id) : null;
    el.className = 'zmk';
    if (rk) { el.style.background = TCOL[rk.tier]; el.style.color = rk.tier === 'bueno' ? '#04203a' : '#111'; el.textContent = rk.pos || '×'; if (rk.pos && rk.pos <= 3) { el.style.width = el.style.height = '36px'; el.style.fontSize = '17px'; } }
    else { el.style.background = d == null ? '#7d8ea3' : DCOL[d]; if (d >= 4) el.style.color = '#fff'; el.textContent = d == null ? '?' : d === 0 ? '–' : d; } el.title = z.nombre; el.setAttribute('role', 'button'); el.setAttribute('aria-label', z.nombre + ': ' + (d == null ? 'sin datos' : DN[d]));
    el.onclick = ev => { ev.stopPropagation(); abreZona(z.id); };
    zmk.push(new maplibregl.Marker({ element: el }).setLngLat(z.c).addTo(map));
  }
}

/* ---------- previsión (Open-Meteo) ---------- */
async function prevision(pts) { // pts: [{lon,lat,e}]
  const k = pts.map(p => p.lon.toFixed(3) + ',' + p.lat.toFixed(3) + ',' + Math.round(p.e)).join(';');
  if (S.wx[k]) return S.wx[k];
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + pts.map(p => p.lat.toFixed(4)).join(',') + '&longitude=' + pts.map(p => p.lon.toFixed(4)).join(',') + '&elevation=' + pts.map(p => Math.round(p.e)).join(',') +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,precipitation_sum,wind_gusts_10m_max,wind_direction_10m_dominant&hourly=freezing_level_height,snow_depth&past_days=7&forecast_days=7&timezone=Europe%2FMadrid';
  const j = await getJSON(u), arr = Array.isArray(j) ? j : [j];
  const out = arr.map(o => {
    const d = o.daily, H = o.hourly, fz = {}, sd = {};
    H.time.forEach((t, i) => { const day = t.slice(0, 10); const f = H.freezing_level_height[i]; if (f != null) (fz[day] = fz[day] || []).push(f); if (t.slice(11, 13) === '12' && H.snow_depth[i] != null) sd[day] = H.snow_depth[i]; });
    return { days: d.time.map((t, i) => ({ t, wc: d.weather_code[i], tx: d.temperature_2m_max[i], tn: d.temperature_2m_min[i], sn: d.snowfall_sum[i] ?? 0, pr: d.precipitation_sum[i] ?? 0, g: d.wind_gusts_10m_max[i], wd: d.wind_direction_10m_dominant[i], fmin: fz[t] ? Math.min(...fz[t]) : null, fmax: fz[t] ? Math.max(...fz[t]) : null, sd: sd[t] })), gel: o.elevation };
  });
  S.wx[k] = out; return out;
}
const hoyIdx = w => w.days.findIndex(d => d.t === S.dates[S.day]);
const dirTxt = g => ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(((g % 360) + 360) % 360 / 45) % 8];
function resumenWx(w) {
  const i = hoyIdx(w); if (i < 0) return null;
  const sum = (a, b) => w.days.slice(Math.max(0, a), Math.max(0, b)).reduce((s, d) => s + d.sn, 0);
  const gmax = (a, b) => Math.max(0, ...w.days.slice(Math.max(0, a), Math.max(0, b)).map(d => d.g || 0));
  return { d: w.days[i], n3: sum(i - 3, i), n7: sum(i - 7, i), nx3: sum(i, i + 3), g3: gmax(i - 3, i + 1), sd: w.days[i].sd };
}
// Tipo de nieve deducido de la meteo reciente y de los problemas del boletín
function tipoNieve(r, probs, e) {
  if (!r) return [];
  const out = [], P = new Set(probs.map(p => p.problemType)), d = r.d;
  if (r.sd != null && r.sd < .15) out.push(['Poca nieve', `El modelo da ${n0(r.sd * 100)} cm en su celda: probable terreno con piedras.`]);
  if (r.n3 >= 10) out.push(r.g3 >= 50 || P.has('wind_slab') ? ['Venteada, con placas', `${n0(r.n3)} cm en 3 días con rachas de ${n0(r.g3)} km/h: acumulaciones irregulares en sotavento.`] : ['Polvo reciente', `${n0(r.n3)} cm en los últimos 3 días con poco viento.`]);
  else if (r.g3 >= 60) out.push(['Dura y venteada', `Rachas de hasta ${n0(r.g3)} km/h: nieve barrida en crestas y dura en las palas expuestas.`]);
  if (d.tx > 1 && d.tn < -1 && r.n3 < 10) out.push(['Costra rehelada', `De ${n1(d.tn)} a ${n1(d.tx)} °C a ${n0(e)} m: dura por la mañana; se ablanda al sol en caras E-S-O.`]);
  if (P.has('wet_snow') || d.tx >= 4) out.push(['Húmeda', `Máximas de ${n1(d.tx)} °C a ${n0(e)} m: pesada a mediodía en solanas.`]);
  if (!out.length && r.n7 < 3 && d.tx < 0) out.push(['Vieja y fría', 'Sin nevadas en una semana y frío: dura o facetada (azucarada) en umbrías.']);
  if (P.has('persistent_weak_layers')) out.push(['Capa débil enterrada', 'Según el boletín, hay una capa frágil dentro del manto.']);
  return out;
}

/* ---------- SVG ---------- */
function rosa(aspects, col, sz = 64) {
  const f = q => { const t = q * RAD; return (32 + 26 * Math.sin(t)).toFixed(1) + ' ' + (32 - 26 * Math.cos(t)).toFixed(1); }, on = new Set(aspects?.length ? aspects : ASP);
  return `<svg width="${sz}" height="${sz}" viewBox="0 0 64 64" role="img" aria-label="Orientaciones: ${[...on].map(a => ASPES[a]).join(', ')}">${ASP.map((a, i) => `<path d="M32 32L${f(i * 45 - 22.5)}A26 26 0 0 1 ${f(i * 45 + 22.5)}Z" fill="${on.has(a) ? col : '#2a4466'}" stroke="#0d1b2e" stroke-width="1.5"/>`).join('')}<text x="32" y="6" text-anchor="middle" font-size="7">N</text></svg>`;
}
function bandaAlt(el) { const lo = bound(el?.lowerBound), hi = bound(el?.upperBound); return lo != null && hi != null ? `${n0(lo)}–${n0(hi)} m` : lo != null ? `> ${n0(lo)} m` : hi != null ? `< ${n0(hi)} m` : 'todas las alturas'; }
function problemas(b, filtro) {
  const ps = (b?.avalancheProblems || []).filter(filtro || (() => true));
  if (!ps.length) return '<p class="mut sm">El boletín no detalla problemas de aludes.</p>';
  return ps.map(p => { const P = PROB[p.problemType] || [p.problemType, '']; const d = DV[p.dangerRating?.mainValue] ?? dangerMax(b) ?? 2;
    const ext = [p.snowpackStability && ({ poor: 'estabilidad mala', very_poor: 'estabilidad muy mala', fair: 'estabilidad regular', good: 'estabilidad buena' }[p.snowpackStability] || p.snowpackStability), p.frequency && ({ few: 'pocos puntos', some: 'algunos puntos', many: 'muchos puntos', none: 'ningún punto' }[p.frequency] || p.frequency), p.avalancheSize && `tamaño ${p.avalancheSize}`].filter(Boolean).join(' · ');
    return `<div class="prob">${rosa(p.aspects, DCOL[d] || '#ff9900')}<div><b>${esc(P[0])}</b> <span class="tag">${esc(bandaAlt(p.elevation))}</span>${p.validTimePeriod === 'later' ? '<span class="tag">por la tarde</span>' : ''}<p class="sm" style="margin:4px 0">${esc(P[1])}</p>${ext ? `<p class="sm mut" style="margin:0">${esc(ext)}</p>` : ''}${p.comment ? txtTr(clean(p.comment), LANG[String(b.lang || '').slice(0, 2)]) : ''}</div></div>`; }).join('');
}
// Traducción automática al castellano (servicio público de Google Translate); si falla, enlace
const TRC = new Map();
async function traduce(t) {
  if (TRC.has(t)) return TRC.get(t);
  const trozos = []; let cur = ''; for (const p of t.split(/(?<=[.!?\n])\s+/)) { if ((cur + ' ' + p).length > 1400) { trozos.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p; } if (cur) trozos.push(cur);
  const out = [];
  for (const c of trozos) { const j = await getJSON('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=' + encodeURIComponent(c)); out.push(j[0].map(x => x[0]).join('')); }
  const r = out.join(' '); TRC.set(t, r); return r;
}
async function traduceTodo() {
  for (const el of document.querySelectorAll('[data-orig]:not([data-hecho])')) {
    el.dataset.hecho = 1;
    try { const t = await traduce(el.dataset.orig); el.textContent = t; const n = el.nextElementSibling; if (n?.classList.contains('trn')) n.hidden = false; }
    catch { const n = el.nextElementSibling; if (n?.classList.contains('trn')) { n.hidden = false; n.innerHTML = `No se ha podido traducir. <a href="https://translate.google.com/?sl=auto&tl=es&op=translate&text=${encodeURIComponent(el.dataset.orig.slice(0, 4000))}" target="_blank" rel="noopener">Abrir en el traductor</a>`; } }
  }
}
const txtTr = (t, lg) => lg && lg !== 'castellano' ? `<p class="txt" data-orig="${esc(t)}">${esc(t)}</p><p class="sm mut trn" hidden>Traducido automáticamente del ${esc(lg)}.</p>` : `<p class="txt">${esc(t)}</p>`;
function textos(b) {
  if (!b) return '';
  const L = [['En resumen', b.highlights], ['Actividad de aludes', b.avalancheActivity?.highlights + '\n' + (b.avalancheActivity?.comment || '')], ['Estructura del manto (el porqué)', b.snowpackStructure?.comment], ['Consejos', b.travelAdvisory?.comment], ['Meteo según el boletín', b.weatherForecast?.comment], ['Tendencia', (b.tendency || []).map(t => (t.highlights || '') + ' ' + (t.comment || '')).join('\n')]]
    .map(([t, v]) => [t, clean(String(v ?? '').replace(/^undefined/, ''))]).filter(x => x[1]);
  const lg = LANG[String(b.lang || '').slice(0, 2)];
  return L.map(([t, v], i) => `<details ${i < 3 ? 'open' : ''}><summary>${esc(t)}</summary>${txtTr(v, lg)}</details>`).join('');
}
function tablaWx(w, e) {
  const i0 = Math.max(0, hoyIdx(w) - 4), ds = w.days.slice(i0, i0 + 11), hoy = S.dates[S.day];
  const W = 340, H = 120, bw = W / ds.length, mx = Math.max(10, ...ds.map(d => d.sn)), fmin = 0, fmax = 4000;
  const yF = f => H - 14 - (f - fmin) / (fmax - fmin) * (H - 24);
  const line = ds.map((d, i) => d.fmin == null ? '' : `${i ? 'L' : 'M'}${(i * bw + bw / 2).toFixed(1)} ${yF((d.fmin + d.fmax) / 2).toFixed(1)}`).join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Nieve diaria y cota de 0 grados">
    ${ds.map((d, i) => `<rect x="${i * bw + 3}" y="${H - 14 - d.sn / mx * (H - 30)}" width="${bw - 6}" height="${d.sn / mx * (H - 30)}" fill="${d.t > hoy ? '#4fc3f7' : '#9fd6f7'}" opacity="${d.t >= hoy ? 1 : .55}"/>${d.sn >= 1 ? `<text x="${i * bw + bw / 2}" y="${H - 17 - d.sn / mx * (H - 30)}" text-anchor="middle" font-size="9">${n0(d.sn)}</text>` : ''}<text x="${i * bw + bw / 2}" y="${H - 2}" text-anchor="middle" font-size="8.5" ${d.t === hoy ? 'font-weight="700"' : 'opacity=".7"'}>${esc(fdia(d.t).split(' ')[1] || '')}</text>`).join('')}
    <line x1="0" x2="${W}" y1="${yF(e)}" y2="${yF(e)}" stroke="#fff" stroke-dasharray="3 3" opacity=".6"/><text x="${W - 2}" y="${yF(e) - 3}" text-anchor="end" font-size="9" opacity=".8">${n0(e)} m</text>
    <path d="${line}" fill="none" stroke="#ff9900" stroke-width="2"/></svg>
    <p class="sm mut" style="margin:2px 0 6px">Barras: nieve diaria (cm), claras = días pasados. Línea naranja: cota del 0 °C. Discontinua: tu altura.</p>`;
  const rows = ds.map(d => `<tr ${d.t === hoy ? 'style="font-weight:700;color:#4fc3f7"' : ''}><td>${esc(fdia(d.t))}</td><td>${esc(WMO[d.wc] || '')}</td><td>${n0(d.sn)}</td><td>${d.fmin == null ? '–' : n0(Math.round(d.fmin / 50) * 50) + '–' + n0(Math.round(d.fmax / 50) * 50)}</td><td>${n0(d.tn)}/${n0(d.tx)}</td><td>${n0(d.g)} ${dirTxt(d.wd)}</td><td>${d.sd == null ? '–' : n0(d.sd * 100)}</td></tr>`).join('');
  return svg + `<div class="fx"><table><thead><tr><th>Día</th><th>Cielo</th><th>Nieve cm</th><th>Cota 0 °C</th><th>T° mín/máx</th><th>Rachas</th><th>Espesor*</th></tr></thead><tbody>${rows}</tbody></table></div><p class="sm mut">Temperaturas a ${n0(e)} m. *Espesor de nieve del modelo en su celda (≈${n0(w.gel)} m de media), orientativo. Fuente: Open-Meteo.</p>`;
}


/* ---------- dónde ir: ranking de zonas ---------- */
// Horas de coche aproximadas desde Begues hasta el acceso habitual de cada zona
const VIAJE = { cer: 2.2, ter: 2.1, per: 2, cad: 1.9, pre: 1.6, cap: 2.8, orl: 3.1, ari: 3.2, and: 3, pal: 3, rib: 3.3, ara: 3.8, cou: 4, luc: 4.2, ben: 3.8, bie: 4.3, ord: 4.7, aur: 4.6, big: 5, ten: 5, aro: 5.4, asp: 5.6, pba: 6.2 };
const TCOL = { bueno: '#39b66a', posible: '#ffb020', malo: '#ff4d4d', no: '#7d8ea3' };
const TTXT = { bueno: 'Buena opción', posible: 'Posible', malo: 'No compensa', no: 'Descartada' };
const fdias = () => Array.from({ length: 7 }, (_, i) => ymd(addDays(new Date(), i)));
const horas = h => Math.floor(h) + ' h' + (h % 1 ? ' ' + pad(Math.round((h % 1) * 60)) : '');
async function calcRanking() {
  const zs = Object.values(ZN), di = S.di, fecha = fdias()[di];
  if (di >= 1 && !Object.keys(S.B[1]).length) await loadDay(1);
  const bd = di === 0 ? 0 : (Object.keys(S.B[1]).length ? 1 : 0);
  let W; try { W = await prevision(zs.map(z => ({ lon: z.c[0], lat: z.c[1], e: 2200 }))); } catch { S.rank = []; if (S.tab === 'donde') $('body').innerHTML = '<p>No se ha podido cargar la previsión. Comprueba la conexión.</p>'; return; }
  const R = zs.map((z, k) => {
    const w = W[k], i = w.days.findIndex(d => d.t === fecha), d = w.days[i] || {}, dz = zonaMax(z, bd);
    const n7 = w.days.slice(Math.max(0, i - 7), i).reduce((a, x) => a + x.sn, 0), n3 = w.days.slice(Math.max(0, i - 3), i).reduce((a, x) => a + x.sn, 0);
    const g3 = Math.max(0, ...w.days.slice(Math.max(0, i - 3), i).map(x => x.g || 0)), sd = d.sd ?? w.days[Math.min(i, w.days.length - 1)]?.sd ?? null, h = VIAJE[z.id] ?? 4;
    const pros = [], contras = []; let p = 0, tier;
    // riesgo (35)
    if (dz === 0) { tier = 'no'; contras.push('El boletín dice que no hay nieve suficiente'); }
    else if (dz >= 4) { tier = 'no'; contras.push(`Riesgo ${dz}: evitar el terreno de aludes`); }
    else { const pr = dz == null ? 12 : [0, 35, 26, 8][dz]; p += pr; if (dz === 1) pros.push('Riesgo 1, el más bajo'); else if (dz === 2) pros.push('Riesgo 2'); else if (dz === 3) contras.push('Riesgo 3: solo terreno poco inclinado'); else contras.push('Sin boletín con nivel'); }
    // cantidad de nieve (30)
    const cm = sd == null ? null : sd * 100;
    if (cm != null) { if (cm < 15) { contras.push(`Poca nieve (${n0(cm)} cm en el modelo): piedras`); if (tier !== 'no') tier = 'malo'; } else { p += Math.min(30, cm / 100 * 30); if (cm >= 60) pros.push(`Buena base: ~${n0(cm)} cm`); } }
    // calidad (15)
    if (n3 >= 10 && g3 < 50) { p += 15; pros.push(`${n0(n3)} cm nuevos con poco viento: polvo`); }
    else if (n3 >= 10) { p += 6; contras.push(`Nieve nueva muy venteada (rachas ${n0(g3)} km/h)`); }
    else if (n7 >= 10) { p += 9; pros.push(`${n0(n7)} cm nuevos esta semana`); }
    else if (d.tx > 1 && d.tn < -1) { p += 7; contras.push('Sin nieve nueva: costra dura por la mañana'); }
    else p += 5;
    // tiempo del día (15)
    const wc = d.wc ?? 3, mal = wc >= 51 || (d.g || 0) >= 60;
    if (mal) contras.push(`${[71, 73, 75, 77, 85, 86].includes(wc) ? 'Nevando ese día: poca visibilidad' : wc >= 95 ? 'Tormenta' : wc >= 51 ? 'Lluvia o llovizna ese día' : 'Viento fuerte'}${(d.g || 0) >= 60 ? ` (rachas de ${n0(d.g)} km/h)` : ''}`);
    else { p += wc <= 1 ? 15 : wc <= 2 ? 12 : wc === 3 ? 7 : 4; if (wc <= 2 && (d.g || 0) < 40) pros.push(`${WMO[wc]}, viento flojo`); }
    // distancia (5)
    p += h <= 2.5 ? 5 : h <= 3.5 ? 3 : h <= 4.5 ? 1 : 0;
    if (h <= 2.5) pros.push(`Cerca: ${horas(h)} en coche`); else if (h > 4.5) contras.push(`Lejos: ${horas(h)} en coche`);
    if (!tier) tier = p >= 62 ? 'bueno' : p >= 42 ? 'posible' : 'malo';
    return { z, p: Math.round(p), tier, dz, cm, n3, n7, d, h, pros, contras, bd };
  });
  const orden = { bueno: 0, posible: 1, malo: 2, no: 3 };
  R.sort((a, b) => orden[a.tier] - orden[b.tier] || b.p - a.p);
  R.forEach((r, i) => r.pos = r.tier === 'no' ? 0 : i + 1);
  S.rank = R; S.rankDi = di; pintaZonas(); if (S.tab === 'donde') render();
}
function vistaDonde() {
  const F = fdias(), dias = `<div class="pill" role="group" aria-label="Día" style="overflow-x:auto;margin:4px 0 10px">${F.map((f, i) => `<button data-di="${i}" aria-pressed="${S.di === i}">${i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : esc(fdia(f))}</button>`).join('')}</div>`;
  if (!S.rank || S.rankDi !== S.di) return `<h2>¿Dónde ir?</h2>${dias}<p class="mut">Comparando zonas…</p>`;
  const R = S.rank, top = R.filter(r => r.tier === 'bueno' || r.tier === 'posible').slice(0, 3), bd = R[0]?.bd;
  const aviso = S.di > 1 ? `<p class="sm" style="color:#ffd27a">El boletín de ese día aún no existe: uso el de ${bd === 1 ? 'mañana' : 'hoy'} como orientación. Vuelve a mirarlo la víspera.</p>` : '';
  const fila = (r, big) => `<button class="item" data-z="${esc(r.z.id)}" style="${big ? 'border-color:' + TCOL[r.tier] + ';border-width:2px' : ''}">
    <span class="k" style="background:${TCOL[r.tier]};color:#04203a;min-width:32px;height:32px">${r.pos || '×'}</span>
    <span style="flex:1"><b>${esc(r.z.nombre)}</b><span class="mut">Riesgo ${r.dz == null ? '?' : r.dz === 0 ? '–' : r.dz} · ${r.cm == null ? 'nieve ?' : '~' + n0(r.cm) + ' cm'}${r.n7 >= 1 ? ' (+' + n0(r.n7) + ' nuevos)' : ''} · ${esc(WMO[r.d.wc] || '')} · ${horas(r.h)}</span>
    ${big ? `${r.pros.map(t => `<span class="sm" style="display:block;color:#8fe3b0">✓ ${esc(t)}</span>`).join('')}${r.contras.map(t => `<span class="sm" style="display:block;color:#ffb3b3">✗ ${esc(t)}</span>`).join('')}` : ''}</span>
    <span class="r"><span class="tag ${r.tier === 'bueno' ? 'ok' : r.tier === 'posible' ? 'warn' : 'bad'}">${TTXT[r.tier]}</span></span></button>`;
  return `<h2>¿Dónde ir?</h2>${dias}${aviso}
  ${top.length ? `<p class="sm mut">Las mejores opciones para el ${esc(fdia(F[S.di]))}:</p><div class="list">${top.map(r => fila(r, true)).join('')}</div>` : `<div class="v bad">Ninguna zona compensa ese día. Prueba otro día.</div>`}
  <details><summary>Todas las zonas (${R.length})</summary><div class="list">${R.map(r => fila(r, false)).join('')}</div></details>
  <details><summary>Cómo las ordeno</summary><p class="sm">Puntúo cada zona de 0 a 100: riesgo de aludes (35), cantidad de nieve (30), calidad de la nieve nueva (15), tiempo ese día (15) y distancia desde Begues (5). Descarto las zonas con riesgo 4-5 o sin nieve según el boletín. Nieve y tiempo: modelo Open-Meteo en el centro de cada zona a 2.200 m; el espesor es el de la celda del modelo, orientativo. Horas de coche aproximadas.</p></details>`;
}

/* ---------- panel ---------- */
function tab(t) { const prev = S.tab; S.tab = t; if ((prev === 'donde') !== (t === 'donde')) pintaZonas(); for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-selected', b.dataset.t === t); render(); }
function render() {
  chips();
  const B = $('body');
  if (S.tab === 'donde') B.innerHTML = vistaDonde();
  else if (S.tab === 'zonas') B.innerHTML = S.zona ? vistaZona(S.zona) : listaZonas();
  else if (S.tab === 'ruta') B.innerHTML = vistaRuta();
  else if (S.tab === 'punto') B.innerHTML = vistaPunto();
  else B.innerHTML = guia();
  if (S.tab === 'donde' && !S.rank) calcRanking();
  if (S.tab === 'ruta') perfil();
  if (S.tab === 'zonas' && S.zona) { wxZona(); traduceTodo(); }
  if (S.tab === 'punto' || S.tab === 'ruta') traduceTodo();
  if (S.tab === 'punto' && S.point) wxPunto();
}
function listaZonas() {
  const zs = Object.values(ZN).map(z => ({ z, d: zonaMax(z) })).sort((a, b) => (b.d ?? -1) - (a.d ?? -1) || b.z.c[0] - a.z.c[0]);
  const ok = zs.filter(x => x.d != null).length;
  if (!ok) return `<p>No se han podido cargar los boletines${navigator.onLine ? '' : ' (sin conexión)'}.</p><p class="mut sm">Consulta los oficiales en la Guía.</p>`;
  return `<h2>Riesgo de aludes · ${esc(fdia(S.dates[S.day]))}</h2><p class="sm mut">Toca una zona para ver el porqué, los problemas por orientación y altura, y la previsión.</p><div class="list">${zs.map(({ z, d }) => {
    const b = zonaB(z.rids[0]), ps = [...new Set(z.rids.flatMap(r => (zonaB(r)?.avalancheProblems || []).map(p => PROB[p.problemType]?.[0]).filter(Boolean)))];
    return `<button class="item" data-z="${esc(z.id)}"><span class="k k${d ?? 0}">${d == null ? '?' : d === 0 ? '–' : d}</span><span><b>${esc(z.nombre)}</b><span class="mut">${esc(d === 0 ? 'Sin nieve suficiente' : b ? dangerDesc(b) : 'Sin boletín')}</span>${ps.length ? `<span class="mut" style="display:block">${esc(ps.slice(0, 2).join(', '))}</span>` : ''}</span></button>`; }).join('')}</div>`;
}
function abreZona(id) { S.zona = id; tab('zonas'); const z = ZN[id]; map.flyTo({ center: z.c, zoom: 9.3, pitch: S.d3 ? 50 : 0, duration: 1200 }); hoja('mid'); }
function vistaZona(id) {
  const z = ZN[id], rs = z.rids.filter(r => zonaB(r));
  const grupos = []; for (const r of rs) { const b = zonaB(r), g = grupos.find(x => x.b === b); if (g) g.r.push(r); else grupos.push({ b, r: [r] }); }
  const d = zonaMax(z);
  return `<p><button class="btn" id="volver">← Zonas</button></p><div class="row"><span class="k k${d ?? 0}" style="height:40px;min-width:40px;font-size:20px">${d == null ? '?' : d === 0 ? '–' : d}</span><div><h2 style="margin:0">${esc(z.nombre)}</h2><span class="mut sm">${d == null ? 'Sin boletín' : esc(DN[d])} · ${esc(fdia(S.dates[S.day]))}</span></div></div>
  ${d != null ? `<div class="v ${d >= 3 ? 'bad' : d === 2 ? 'warn' : 'ok'}">${esc(DTXT[d])}</div>` : ''}
  ${grupos.map(g => `<div class="card">${grupos.length > 1 ? `<p class="sm mut">Sector: ${esc(g.r.map(r => g.b.regions.find(x => x.regionID.split(':')[0] === r)?.name || r).join(', '))}</p>` : ''}<p><b>Nivel por altura:</b> ${esc(dangerDesc(g.b))}</p><h3>Problemas de aludes</h3>${problemas(g.b)}<h3>Por qué (boletín)</h3>${textos(g.b)}<p class="sm mut">Publicado: ${esc(g.b.publicationTime ? new Date(g.b.publicationTime).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '–')} · ${esc(g.b.source?.provider?.name || '')}</p></div>`).join('') || '<p>Sin boletín disponible para este día.</p>'}
  <div class="btns"><a class="btn" href="${esc(z.oficial)}" target="_blank" rel="noopener">Boletín oficial ↗</a></div>
  <h3>Previsión en la zona (2.200 m)</h3><div id="wxz"><p class="mut sm">Cargando previsión…</p></div>`;
}
async function wxZona() {
  const z = ZN[S.zona], box = $('wxz'); if (!box) return;
  try { const [w] = await prevision([{ lon: z.c[0], lat: z.c[1], e: 2200 }]); if ($('wxz')) $('wxz').innerHTML = resumenTexto(w, 2200, (zonaB(z.rids[0])?.avalancheProblems) || []) + tablaWx(w, 2200); }
  catch { box.innerHTML = '<p class="sm">No se ha podido cargar la previsión.</p>'; }
}
function resumenTexto(w, e, probs) {
  const r = resumenWx(w); if (!r) return '';
  const tn = tipoNieve(r, probs, e);
  return `<div class="card"><p><b>Últimos 7 días:</b> ${n0(r.n7)} cm de nieve nueva (${n0(r.n3)} cm en 3 días). <b>Próximos 3:</b> ${n0(r.nx3)} cm. <b>Hoy:</b> ${esc(WMO[r.d.wc] || '')}, 0 °C entre ${r.d.fmin == null ? '–' : n0(r.d.fmin)} y ${r.d.fmax == null ? '–' : n0(r.d.fmax)} m, rachas ${n0(r.d.g)} km/h del ${dirTxt(r.d.wd)}.</p>${tn.length ? `<p style="margin:0"><b>Nieve probable</b> <span class="tag">deducido</span></p>${tn.map(t => `<p class="sm" style="margin:2px 0"><b>${esc(t[0])}.</b> ${esc(t[1])}</p>`).join('')}` : ''}</div>`;
}

/* ---------- punto ---------- */
async function setPunto(ll) {
  S.point = { lon: ll.lng, lat: ll.lat }; map.getSource('punto').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [ll.lng, ll.lat] }, properties: {} }] });
  tab('punto'); hoja('mid');
  try { const [e] = await elevMany([[ll.lng, ll.lat]]); const [t] = await terrain([[ll.lng, ll.lat]], 12); S.point.e = e; S.point.t = t; } catch { }
  if (S.tab === 'punto') render();
}
function vistaPunto() {
  const P = S.point; if (!P) return '<h2>Punto</h2><p>Toca el mapa en cualquier sitio para ver su altitud, pendiente, orientación, el riesgo de aludes a esa altura y la previsión allí.</p>';
  const rid = ridAt(P.lon, P.lat), b = rid && zonaB(rid), z = rid && zonaDe(rid), e = P.e;
  const d = b && isFinite(e) ? dangerAt(b, e) : null, asp = P.t?.asp;
  const pr = b ? (b.avalancheProblems || []).filter(p => isFinite(e) && inElev(p.elevation, e) && (!p.aspects?.length || p.aspects.includes(asp))) : [];
  const lim = d ? LIM[d] : null, s = P.t?.s;
  const ver = d == null ? null : s >= lim ? 'bad' : (pr.length && s >= 30) || s >= lim - 3 ? 'warn' : 'ok';
  return `<h2>Punto ${P.lat.toFixed(4)}, ${P.lon.toFixed(4)}</h2><div class="grid4"><div><b>${isFinite(e) ? n0(e) + ' m' : '…'}</b><span>altitud</span></div><div><b>${s != null ? n0(s) + '°' : '…'}</b><span>pendiente</span></div><div><b>${asp ? ASPES[asp] : '…'}</b><span>orientación</span></div><div><b>${d == null ? '–' : d}</b><span>riesgo aquí</span></div></div>
  ${z ? `<p>Zona: <a href="#" data-z="${esc(z.id)}">${esc(z.nombre)}</a>${b ? ' · ' + esc(dangerDesc(b)) : ' · sin boletín'}</p>` : '<p class="mut">Fuera de las zonas con boletín.</p>'}
  ${ver ? `<div class="v ${ver}">${ver === 'bad' ? `Con riesgo ${d}, el método de reducción desaconseja pendientes de más de ${lim}° y aquí hay ${n0(s)}°.` : ver === 'warn' ? (pr.length && s >= 30 ? `Pendiente de ${n0(s)}° en una orientación y altura que el boletín señala.` : `Cerca del límite de ${lim}° para riesgo ${d}.`) : `Pendiente de ${n0(s)}°, dentro del margen para riesgo ${d}. Mira también lo que tienes encima.`}</div>` : ''}
  ${pr.length ? `<h3>Problemas que aplican aquí</h3>${problemas(b, p => pr.includes(p))}` : ''}
  <p class="sm mut">Pendiente y orientación calculadas con el relieve en un radio de ~12 m (resolución ≈ 7 m).</p>
  <h3>Previsión aquí${isFinite(e) ? ` (${n0(e)} m)` : ''}</h3><div id="wxp"><p class="mut sm">Cargando…</p></div>`;
}
async function wxPunto() {
  const P = S.point; if (!P || !isFinite(P.e)) return;
  try { const [w] = await prevision([{ lon: P.lon, lat: P.lat, e: P.e }]); const rid = ridAt(P.lon, P.lat); if ($('wxp')) $('wxp').innerHTML = resumenTexto(w, P.e, (rid && zonaB(rid)?.avalancheProblems) || []) + tablaWx(w, P.e); }
  catch { if ($('wxp')) $('wxp').innerHTML = '<p class="sm">No se ha podido cargar la previsión.</p>'; }
}

/* ---------- rutas GPX ---------- */
function leeGPX(txt, nombre) {
  const x = new DOMParser().parseFromString(txt, 'application/xml');
  if (x.querySelector('parsererror')) throw 'El archivo no es un GPX válido.';
  let q = [...x.getElementsByTagNameNS('*', 'trkpt')]; if (!q.length) q = [...x.getElementsByTagNameNS('*', 'rtept')];
  const p = q.map(e => [+e.getAttribute('lon'), +e.getAttribute('lat'), parseFloat(e.getElementsByTagNameNS('*', 'ele')[0]?.textContent)]).filter(a => isFinite(a[0]) && isFinite(a[1]));
  if (p.length < 2) throw 'No encuentro ningún recorrido en el archivo.';
  const nm = x.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim() || nombre.replace(/\.gpx$/i, '');
  return { nombre: nm, p };
}
function remuestrea(p, step = 25) {
  const out = [{ lon: p[0][0], lat: p[0][1], g: p[0][2], d: 0 }]; let acc = 0, next = step;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], L = hav(a, b); if (!L) continue;
    while (acc + L >= next) { const f = (next - acc) / L; out.push({ lon: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f, g: isFinite(a[2]) && isFinite(b[2]) ? a[2] + (b[2] - a[2]) * f : NaN, d: next }); next += step; }
    acc += L;
  }
  const l = p.at(-1); if (acc - out.at(-1).d > 3) out.push({ lon: l[0], lat: l[1], g: l[2], d: acc });
  return out;
}
function suaviza(a, k = 3) { return a.map((_, i) => { let s = 0, n = 0; for (let j = i - k; j <= i + k; j++) if (a[j] != null && isFinite(a[j])) { s += a[j]; n++; } return n ? s / n : a[i]; }); }
function tramifica(P) { // cortes en cumbres y collados (histéresis de 50 m); tramos de 2,5 km como mucho
  const e = P.map(p => p.e), cuts = [0]; let dir = 0, ext = 0;
  for (let i = 1; i < e.length; i++) {
    if (dir === 0) { if (e[i] - e[0] > 50) { dir = 1; ext = i; } else if (e[0] - e[i] > 50) { dir = -1; ext = i; } }
    else if (dir === 1) { if (e[i] >= e[ext]) ext = i; else if (e[ext] - e[i] > 50) { cuts.push(ext); dir = -1; ext = i; } }
    else { if (e[i] <= e[ext]) ext = i; else if (e[i] - e[ext] > 50) { cuts.push(ext); dir = 1; ext = i; } }
  }
  cuts.push(e.length - 1);
  const u = [...new Set(cuts)].sort((a, b) => a - b), seg = [];
  for (let k = 1; k < u.length; k++) {
    const a = u[k - 1], b = u[k], L = P[b].d - P[a].d, n = Math.max(1, Math.ceil(L / 2500));
    for (let j = 0; j < n; j++) seg.push([a + Math.round((b - a) * j / n), a + Math.round((b - a) * (j + 1) / n)]);
  }
  const m = []; for (const s of seg) { if (m.length && P[s[1]].d - P[s[0]].d < 300) m.at(-1)[1] = s[1]; else m.push(s); }
  if (m.length > 1 && P[m[0][1]].d - P[m[0][0]].d < 300) { m[1][0] = m[0][0]; m.shift(); }
  return m;
}
async function analiza(txt, nombre, guardar = true) {
  let R; try { R = leeGPX(txt, nombre); } catch (e) { toast(typeof e === 'string' ? e : 'No se ha podido leer el GPX'); return; }
  tab('ruta'); $('body').innerHTML = '<p>Analizando el relieve de la ruta…</p>'; hoja('mid');
  const P = remuestrea(R.p);
  let dem = []; try { dem = await elevMany(P.map(p => [p.lon, p.lat])); } catch { }
  const gOk = P.filter(p => isFinite(p.g)).length > P.length * .9;
  const eRaw = P.map((p, i) => gOk ? p.g : dem[i]);
  if (eRaw.filter(isFinite).length < P.length * .5) { $('body').innerHTML = '<p>No he podido obtener las altitudes (¿sin conexión?). Vuelve a intentarlo con cobertura.</p>'; return; }
  const es = suaviza(eRaw); P.forEach((p, i) => { p.e = es[i]; p.dem = dem[i]; });
  // terreno: pendiente en el punto y máxima en un radio de 40 m (lo que tienes encima o al lado)
  const T = await terrain(P.map(p => [p.lon, p.lat]));
  const ring = []; P.forEach(p => { for (let k = 0; k < 8; k++) ring.push(off([p.lon, p.lat], 40 * Math.sin(k * 45 * RAD), 40 * Math.cos(k * 45 * RAD))); });
  const TR = await terrain(ring);
  P.forEach((p, i) => { p.s = T[i].s; p.asp = T[i].asp; let mx = T[i].s, ma = T[i].asp; for (let k = 0; k < 8; k++) { const t = TR[i * 8 + k]; if (t.s > mx) { mx = t.s; ma = t.asp; } } p.sn = mx; p.an = ma; p.rid = null; });
  for (let i = 0; i < P.length; i += 4) { const r = ridAt(P[i].lon, P[i].lat); for (let j = i; j < Math.min(P.length, i + 4); j++) P[j].rid = r; }
  S.route = { nombre: R.nombre, P, segs: tramifica(P) };
  if (guardar) { const L = store.get('skimo.rutas', []).filter(r => r.nombre !== R.nombre); L.unshift({ nombre: R.nombre, gpx: txt, ts: Date.now() }); while (L.length > 8 || JSON.stringify(L).length > 3.5e6) L.pop(); if (!store.set('skimo.rutas', L)) toast('No hay espacio para guardar la ruta en el móvil'); }
  S.sel = null; await evalua(); render(); dibujaRuta(true);
}
async function evalua() {
  const R = S.route; if (!R) return;
  const P = R.P;
  const mids = R.segs.map(([a, b]) => P[Math.round((a + b) / 2)]);
  let W = null; try { W = await prevision(mids.map(p => ({ lon: p.lon, lat: p.lat, e: p.e }))); } catch { }
  S.T = R.segs.map(([a, b], i) => {
    const pts = P.slice(a, b + 1), e0 = pts[0].e, e1 = pts.at(-1).e;
    let up = 0, dn = 0; for (let k = 1; k < pts.length; k++) { const dd = pts[k].e - pts[k - 1].e; if (dd > 0) up += dd; else dn -= dd; }
    const emax = Math.max(...pts.map(p => p.e)), emin = Math.min(...pts.map(p => p.e));
    const rids = [...new Set(pts.map(p => p.rid).filter(Boolean))];
    let dmax = null, hayB = false, sinNieve = false;
    for (const p of pts) { const b = p.rid && zonaB(p.rid); if (!b) continue; hayB = true; const d = dangerAt(b, p.e); if (d === 0) sinNieve = true; if (d != null) dmax = Math.max(dmax ?? 0, d); }
    const smax = Math.max(...pts.map(p => p.s)), snear = Math.max(...pts.map(p => p.sn));
    const steep = pts.filter(p => p.sn >= 28), aspects = {}; for (const p of steep) aspects[p.an] = (aspects[p.an] || 0) + 1;
    const asp = Object.entries(aspects).sort((x, y) => y[1] - x[1]).filter(x => x[1] >= Math.max(2, steep.length * .15)).map(x => x[0]);
    const probs = []; for (const rid of rids) { const b = zonaB(rid); for (const pb of (b?.avalancheProblems || [])) { if (['no_distinct_avalanche_problem', 'favourable_situation'].includes(pb.problemType)) continue; const hit = steep.some(p => p.rid === rid && inElev(pb.elevation, p.e) && (!pb.aspects?.length || pb.aspects.includes(p.an))); if (hit && !probs.some(x => x.problemType === pb.problemType)) probs.push(pb); } }
    const lim = dmax ? LIM[dmax] : null, why = [];
    let v = 'ok';
    if (!hayB) { v = 'na'; why.push('Fuera de las zonas con boletín, o boletín no disponible.'); }
    else if (dmax === 0 || dmax == null) { v = 'na'; why.push(sinNieve ? 'El boletín indica que no hay nieve suficiente a esta altura.' : 'El boletín no da nivel a esta altura.'); }
    else {
      why.push(`Riesgo ${dmax} entre ${n0(emin)} y ${n0(emax)} m.`);
      if (snear >= lim) { v = 'bad'; why.push(`Pasas junto a laderas de ${n0(snear)}°: con riesgo ${dmax}, el método de reducción desaconseja más de ${lim}°.`); }
      else if (snear >= lim - 3) { v = 'warn'; why.push(`Laderas de hasta ${n0(snear)}°, cerca del límite de ${lim}° para riesgo ${dmax}.`); }
      else why.push(`Laderas de hasta ${n0(snear)}°, por debajo del límite de ${lim}° para riesgo ${dmax}.`);
      if (probs.length && snear >= 30) { if (v === 'ok') v = 'warn'; why.push(`Terreno de más de 30° en orientación ${asp.map(a => ASPES[a]).join(', ') || '—'} y a la altura donde el boletín señala: ${probs.map(p => PROB[p.problemType]?.[0] || p.problemType).join(', ').toLowerCase()}.`); }
      if (dmax >= 4 && snear >= 30) v = 'bad';
      if (dmax === 5) { v = 'bad'; why.push('Riesgo 5: no ir a la montaña.'); }
    }
    const w = W?.[i], r = w ? resumenWx(w) : null, mid = P[Math.round((a + b) / 2)];
    return { i, a, b, km: (pts.at(-1).d - pts[0].d) / 1000, d0: pts[0].d, d1: pts.at(-1).d, up, dn, e0, e1, emax, emin, smax, snear, asp, probs, dmax, lim, v, why, rids, r, nieve: tipoNieve(r, probs, mid.e), tipo: e1 - e0 > 40 ? 'Subida' : e0 - e1 > 40 ? 'Bajada' : 'Flanqueo' };
  });
}
const VCOL = { ok: '#39b66a', warn: '#ffb020', bad: '#ff4d4d', na: '#9fb3cc' }, VTXT = { ok: 'Sin conflicto', warn: 'Precaución', bad: 'Evitar / cambiar', na: 'Sin valorar' };
let tmk = [];
function dibujaRuta(fit) {
  const R = S.route; tmk.forEach(m => m.remove()); tmk = [];
  if (!R) { map.getSource('ruta')?.setData({ type: 'FeatureCollection', features: [] }); return; }
  const fs = S.T.map(t => ({ type: 'Feature', properties: { i: t.i, col: VCOL[t.v], sel: S.sel === t.i }, geometry: { type: 'LineString', coordinates: R.P.slice(t.a, t.b + 1).map(p => [p.lon, p.lat]) } }));
  map.getSource('ruta').setData({ type: 'FeatureCollection', features: fs });
  for (const t of S.T) { const p = R.P[Math.round((t.a + t.b) / 2)], el = document.createElement('div'); el.className = 'tmk'; el.style.background = VCOL[t.v]; el.textContent = t.i + 1; el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Tramo ' + (t.i + 1)); el.onclick = ev => { ev.stopPropagation(); selTramo(t.i, true); }; tmk.push(new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(map)); }
  if (fit) { const xs = R.P.map(p => p.lon), ys = R.P.map(p => p.lat); map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: pad4(), pitch: S.d3 ? 55 : 0, bearing: S.d3 ? -15 : 0, duration: 1500 }); }
}
function pad4() { const h = $('sheet').getBoundingClientRect(); const wide = innerWidth >= 900; return { top: 90, left: 30, right: wide ? 470 : 30, bottom: wide ? 30 : Math.min(innerHeight - h.top + 20, innerHeight * .6) }; }
function selTramo(i, fly) {
  S.sel = S.sel === i && !fly ? null : i; if (S.tab !== 'ruta') tab('ruta'); else render(); dibujaRuta(false);
  if (fly && S.sel != null) { const t = S.T[i], pts = S.route.P.slice(t.a, t.b + 1), xs = pts.map(p => p.lon), ys = pts.map(p => p.lat); map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: pad4(), pitch: S.d3 ? 60 : 0, maxZoom: 15, duration: 1000 }); }
  setTimeout(() => document.querySelector(`[data-t-i="${i}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
}
function vistaRuta() {
  const guardadas = store.get('skimo.rutas', []);
  const subir = `<label class="file">Subir un GPX<span class="sm mut" style="font-weight:400">El archivo se analiza en tu móvil y no sale de él</span><input type="file" id="gpx" accept=".gpx,application/gpx+xml,application/xml,text/xml"></label>`;
  if (!S.route) return `<h2>Analiza tu ruta</h2>${subir}<div class="btns"><button class="btn" id="ejemplo">Ver ejemplo: travesía a los Pérics</button></div>${guardadas.length ? `<h3>Rutas guardadas</h3><div class="list">${guardadas.map((r, i) => `<button class="item" data-g="${i}"><span><b>${esc(r.nombre)}</b><span class="mut">${esc(new Date(r.ts).toLocaleDateString('es-ES'))}</span></span></button>`).join('')}</div>` : ''}
  <p class="sm mut" style="margin-top:12px">La app parte la ruta en tramos (subidas, bajadas y flanqueos), mide la pendiente real del terreno con el relieve y la cruza con el boletín de aludes y la previsión de cada tramo.</p>`;
  const R = S.route, P = R.P, T = S.T, km = P.at(-1).d / 1000;
  let up = 0, dn = 0; for (let k = 1; k < P.length; k++) { const d = P[k].e - P[k - 1].e; if (d > 0) up += d; else dn -= d; }
  const emax = Math.max(...P.map(p => p.e)), smax = Math.max(...P.map(p => p.sn)), worst = ['bad', 'warn', 'ok', 'na'].find(v => T.some(t => t.v === v)) || 'na';
  const h = up / 350 + dn / 1200 + km / 6;
  return `<div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(R.nombre)}</h2><button class="btn" id="cerrar">Cambiar</button></div>
  <div class="grid4"><div><b>${n1(km)} km</b><span>distancia</span></div><div><b>+${n0(up)}</b><span>desnivel m</span></div><div><b>${n0(emax)}</b><span>altitud máx.</span></div><div><b>${n0(smax)}°</b><span>pendiente máx.</span></div></div>
  <div class="v ${worst}">${worst === 'bad' ? `${T.filter(t => t.v === 'bad').length} tramo(s) chocan con el boletín de aludes de ${esc(fdia(S.dates[S.day]))}.` : worst === 'warn' ? 'Ruta posible con precaución en los tramos marcados.' : worst === 'ok' ? 'No veo conflictos con el boletín. Compruébalo sobre el terreno.' : 'No puedo valorarla: no hay boletín con nivel para esta ruta.'}</div>
  <p class="sm mut">Tiempo orientativo: ${Math.floor(h)} h ${pad(Math.round((h % 1) * 60))} min (350 m/h de subida). Bajada −${n0(dn)} m.</p>
  <div id="pf" style="margin:6px 0"></div>
  <h3>Tramos</h3>${T.map(t => `<div class="card ${S.sel === t.i ? 'sel' : ''}" data-t-i="${t.i}"><div class="row" data-tr="${t.i}" style="cursor:pointer"><span class="tmk" style="background:${VCOL[t.v]};flex:none">${t.i + 1}</span><div style="flex:1"><b>${t.tipo} · km ${n1(t.d0 / 1000)}–${n1(t.d1 / 1000)}</b><div class="sm mut">${n0(t.e0)} → ${n0(t.e1)} m · +${n0(t.up)}/−${n0(t.dn)} m · laderas hasta ${n0(t.snear)}°</div></div><span class="tag ${t.v}">${VTXT[t.v]}</span></div>
  ${S.sel === t.i ? `<div style="margin-top:8px"><div class="grid4"><div><b>${t.dmax == null ? '–' : t.dmax}</b><span>riesgo</span></div><div><b>${n0(t.smax)}°</b><span>pend. bajo esquís</span></div><div><b>${n0(t.snear)}°</b><span>pend. a 40 m</span></div><div><b>${t.asp.length ? t.asp.map(a => ASPES[a]).join(' ') : '–'}</b><span>orient. &gt;28°</span></div></div>
  <p style="margin:6px 0 2px"><b>Por qué</b></p>${t.why.map(w => `<p class="sm" style="margin:2px 0">• ${esc(w)}</p>`).join('')}
  ${t.probs.length ? `<h3>Problemas del boletín en este tramo</h3>${problemas(zonaB(t.rids[0]), p => t.probs.some(q => q.problemType === p.problemType))}` : ''}
  ${t.r ? `<h3>Nieve y tiempo (${n0((t.emin + t.emax) / 2)} m)</h3><p class="sm">${esc(WMO[t.r.d.wc] || '')}. 0 °C a ${t.r.d.fmin == null ? '–' : n0(t.r.d.fmin) + '–' + n0(t.r.d.fmax)} m. T° ${n0(t.r.d.tn)}/${n0(t.r.d.tx)} °C. Rachas ${n0(t.r.d.g)} km/h del ${dirTxt(t.r.d.wd)}. Nieve nueva: ${n0(t.r.n3)} cm en 3 días, ${n0(t.r.nx3)} cm previstos en 3 días.${t.r.sd != null ? ` Espesor del modelo: ${n0(t.r.sd * 100)} cm.` : ''}</p>${t.nieve.map(n => `<p class="sm" style="margin:2px 0"><b>${esc(n[0])}</b> <span class="tag">deducido</span> ${esc(n[1])}</p>`).join('')}` : '<p class="sm mut">Previsión no disponible.</p>'}
  ${t.rids.length ? `<p class="sm mut">Zona: ${t.rids.map(r => `<a href="#" data-z="${esc(zonaDe(r)?.id)}">${esc(zonaDe(r)?.nombre)}</a>`).join(', ')}</p>` : ''}</div>` : ''}</div>`).join('')}
  <p class="sm mut">La pendiente sale del relieve (≈7 m por píxel): puede no ver resaltes, cornisas o canales estrechos. «Laderas a 40 m» es la máxima en un círculo de 40 m alrededor del track. Límites del método de reducción elemental (Munter). No sustituye al boletín ni a tu criterio sobre el terreno.</p>`;
}
function perfil() {
  const box = $('pf'), R = S.route; if (!box || !R) return;
  const W = box.clientWidth || 340, H = 170, P = R.P, km = P.at(-1).d, emin = Math.min(...P.map(p => p.e)) - 50, emax = Math.max(...P.map(p => p.e)) + 80;
  const X = d => d / km * W, Y = e => 18 + (1 - (e - emin) / (emax - emin)) * (H - 48);
  const step = Math.max(1, Math.floor(P.length / 500));
  const area = t => { const ps = P.slice(t.a, t.b + 1).filter((_, i, a) => i % step === 0 || i === a.length - 1); return `M${X(ps[0].d).toFixed(1)} ${H - 26}` + ps.map(p => `L${X(p.d).toFixed(1)} ${Y(p.e).toFixed(1)}`).join('') + `L${X(ps.at(-1).d).toFixed(1)} ${H - 26}Z`; };
  const sc = s => s >= 45 ? '#9c27b0' : s >= 40 ? '#e5321b' : s >= 35 ? '#f59a0c' : s >= 30 ? '#f6e30a' : '#2a4466';
  const slp = P.filter((_, i) => i % step === 0).map(p => `<rect x="${X(p.d).toFixed(1)}" y="${H - 22}" width="${Math.max(1, W / P.length * step + .5).toFixed(1)}" height="8" fill="${sc(p.sn)}"/>`).join('');
  const ticks = []; for (let e = Math.ceil(emin / 250) * 250; e < emax; e += 250) ticks.push(e);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Perfil de la ruta por tramos">
   ${ticks.map(e => `<line x1="0" x2="${W}" y1="${Y(e)}" y2="${Y(e)}" stroke="#2a4466"/><text x="2" y="${Y(e) - 2}" font-size="9" opacity=".7">${n0(e)}</text>`).join('')}
   ${S.T.map(t => `<path d="${area(t)}" fill="${VCOL[t.v]}" opacity="${S.sel == null || S.sel === t.i ? .85 : .3}" data-tr="${t.i}" style="cursor:pointer"/><text x="${X((t.d0 + t.d1) / 2)}" y="12" text-anchor="middle" font-size="10" font-weight="700">${t.i + 1}</text>`).join('')}
   ${slp}<text x="0" y="${H - 2}" font-size="9" opacity=".8">pendiente junto al track</text><text x="${W}" y="${H - 2}" text-anchor="end" font-size="9" opacity=".8">${n1(km / 1000)} km</text></svg>`;
}

/* ---------- guía ---------- */
function guia() {
  return `<h2>Guía</h2>
  <details open><summary>Escala de peligro de aludes</summary>${[1, 2, 3, 4, 5].map(d => `<p class="row"><span class="k k${d}">${d}</span><span class="sm">${esc(DTXT[d])} <span class="mut">Método de reducción: evitar laderas de más de ${LIM[d] || 0}°${d === 1 ? ' (extremas)' : ''}.</span></span></p>`).join('')}</details>
  <details><summary>Problemas de aludes</summary>${Object.values(PROB).slice(0, 6).map(p => `<p class="sm"><b>${esc(p[0])}.</b> ${esc(p[1])}</p>`).join('')}</details>
  <details><summary>Cómo valora la app cada tramo</summary><p class="sm">1. Busca en qué zona oficial cae cada punto y el nivel de riesgo a su altura.<br>2. Mide con el relieve la pendiente bajo tus esquís y la máxima en 40 m alrededor.<br>3. Aplica el método de reducción elemental: con riesgo 2 evitar más de 40°, con 3 más de 35°, con 4 más de 30°.<br>4. Marca precaución si hay laderas de más de 30° en las orientaciones y alturas que el boletín señala.<br>5. Añade la previsión del punto medio de cada tramo y deduce el tipo de nieve probable.</p><p class="sm mut">Es una ayuda para planificar, no una decisión. Las condiciones locales mandan.</p></details>
  <details><summary>Boletines oficiales</summary><p class="sm"><a href="https://meteofrance.com/meteo-montagne/pyrenees/risques-avalanche" target="_blank" rel="noopener">Météo-France (vertiente norte)</a><br><a href="https://aludes.aragon.es/" target="_blank" rel="noopener">Centro de Aludes de Aragón</a><br><a href="https://bpa.icgc.cat/" target="_blank" rel="noopener">ICGC (Catalunya)</a><br><a href="https://lauegi.report/" target="_blank" rel="noopener">Lauegi (Val d'Aran)</a><br><a href="https://www.meteo.ad/estatneu" target="_blank" rel="noopener">Andorra</a></p></details>
  <details><summary>De dónde salen los datos</summary><p class="sm">Boletines: servicio de boletines europeo EAWS, que reúne los de Météo-France, Aragón, ICGC, Lauegi y Andorra (se actualizan cada tarde para el día siguiente). Previsión, nieve caída, cota del 0 °C y espesor modelado: Open-Meteo. Relieve y pendientes: modelo digital Terrarium (AWS Open Data). Mapa: OpenTopoMap, satélite Esri. Límites de zonas: micro-regiones oficiales EAWS.</p></details>
  <details><summary>Instalar en el móvil</summary><p class="sm">Android (Chrome): menú ⋮ → «Instalar aplicación» o «Añadir a pantalla de inicio». iPhone (Safari): botón compartir → «Añadir a pantalla de inicio». Funciona sin conexión con los últimos datos y mapas que hayas visto.</p></details>
  <p class="sm mut" style="margin-top:12px">Versión 1.2 · Herramienta de ayuda a la planificación. No sustituye al boletín oficial, a la formación en nivología ni al criterio en el terreno.</p>`;
}

/* ---------- eventos ---------- */
document.getElementById('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (b) { if (b.dataset.t === 'zonas' && S.tab === 'zonas') S.zona = null; tab(b.dataset.t); } });
$('body').addEventListener('click', async e => {
  const dd = e.target.closest('[data-di]'); if (dd) { S.di = +dd.dataset.di; S.rank = null; setDay(Math.min(S.di, 1), true); return; }
  const z = e.target.closest('[data-z]'); if (z) { e.preventDefault(); abreZona(z.dataset.z); return; }
  const tr = e.target.closest('[data-tr]'); if (tr) { selTramo(+tr.dataset.tr, true); return; }
  if (e.target.id === 'volver') { S.zona = null; render(); return; }
  if (e.target.id === 'cerrar') { S.route = null; S.T = []; dibujaRuta(); render(); return; }
  if (e.target.id === 'ejemplo') { try { const t = await (await fetch('ejemplo.gpx')).text(); analiza(t, 'Travesía a los Pérics', false); } catch { toast('No se ha podido cargar el ejemplo'); } return; }
  const g = e.target.closest('[data-g]'); if (g) { const r = store.get('skimo.rutas', [])[+g.dataset.g]; if (r) analiza(r.gpx, r.nombre, false); }
});
$('body').addEventListener('change', async e => { if (e.target.id === 'gpx' && e.target.files[0]) { const f = e.target.files[0]; analiza(await f.text(), f.name); } });
map.on('click', e => {
  const f = map.queryRenderedFeatures(e.point, { layers: ['rl'] })[0];
  if (f) { selTramo(f.properties.i, false); return; }
  setPunto(e.lngLat);
});
for (const l of ['rl']) { map.on('mouseenter', l, () => map.getCanvas().style.cursor = 'pointer'); map.on('mouseleave', l, () => map.getCanvas().style.cursor = ''); }
$('b3d').onclick = () => set3d(!S.d3);
$('bCapas').onclick = () => { const c = $('capas'), on = !c.classList.contains('on'); c.classList.toggle('on', on); $('bCapas').setAttribute('aria-expanded', on); };
for (const r of document.querySelectorAll('input[name=base]')) r.onchange = () => { map.setLayoutProperty('topo', 'visibility', r.value === 'topo' && r.checked ? 'visible' : 'none'); map.setLayoutProperty('sat', 'visibility', r.value === 'sat' && r.checked ? 'visible' : 'none'); store.set('skimo.base', r.value); };
$('cPend').onchange = e => { map.setLayoutProperty('slope', 'visibility', e.target.checked ? 'visible' : 'none'); if (e.target.checked && map.getZoom() < 11) toast('Acércate para ver las pendientes (zoom 11+)'); };
$('cSombra').onchange = e => map.setLayoutProperty('hs', 'visibility', e.target.checked ? 'visible' : 'none');
$('cZonas').onchange = e => { for (const l of ['zf', 'zl']) map.setLayoutProperty(l, 'visibility', e.target.checked ? 'visible' : 'none'); pintaZonas(); };
async function setDay(i, keepDi) {
  if (!keepDi) S.di = i;
  S.day = i; $('dHoy').setAttribute('aria-pressed', i === 0); $('dMan').setAttribute('aria-pressed', i === 1);
  if (!S.B[i] || !Object.keys(S.B[i]).length) { $('body').innerHTML = '<p class="mut">Cargando boletines…</p>'; await loadDay(i); }
  if (i === 1 && !Object.keys(S.B[1]).length) toast('El boletín de mañana se publica hacia las 17:00');
  S.rank = null; pintaZonas(); if (S.route) { await evalua(); dibujaRuta(false); } render();
}
$('dHoy').onclick = () => setDay(0); $('dMan').onclick = () => setDay(1);
// hoja inferior: tocar el asa cambia de tamaño; arrastrar también
function hoja(m) { const s = $('sheet'); s.classList.toggle('max', m === 'max'); s.classList.toggle('min', m === 'min'); }
{ let y0 = null; const g = $('grip');
  g.addEventListener('pointerdown', e => { y0 = e.clientY; g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointerup', e => { if (y0 == null) return; const dy = e.clientY - y0, s = $('sheet'); y0 = null; const cur = s.classList.contains('max') ? 'max' : s.classList.contains('min') ? 'min' : 'mid';
    if (Math.abs(dy) < 8) hoja(cur === 'mid' ? 'max' : cur === 'max' ? 'min' : 'mid'); else if (dy < 0) hoja(cur === 'min' ? 'mid' : 'max'); else hoja(cur === 'max' ? 'mid' : 'min'); });
}
addEventListener('online', chips); addEventListener('offline', chips);

/* ---------- arranque ---------- */
(async () => {
  const now = new Date(); S.dates = [ymd(now), ymd(addDays(now, 1))];
  const b = store.get('skimo.base', 'topo'); const rb = document.querySelector(`input[name=base][value=${b}]`); if (rb) rb.checked = true;
  await ready; if (b === 'sat') { map.setLayoutProperty('topo', 'visibility', 'none'); map.setLayoutProperty('sat', 'visibility', 'visible'); }
  await loadDay(0); pintaZonas(); render();
  if (now.getHours() >= 17) loadDay(1);
})();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const habia = !!navigator.serviceWorker.controller; let ya = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !ya) { ya = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => { });
}
}
