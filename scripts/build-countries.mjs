// Genera src/data/countries.js (siluetas de Colombia y España) a partir de Natural Earth.
// Uso: npm run build:countries   (requiere devDependencies world-atlas y topojson-client)
//
// Proyección: equirectangular con x multiplicado por cos(latitud media del país).
// Coordenadas normalizadas 0..1 dentro de la caja del país.
// Se descartan: anillos con área < MIN_AREA (grados² proyectados) y los territorios lejanos
// (Colombia: San Andrés, Providencia, Malpelo; España: Ceuta, Melilla, peñones e islotes).
// España: las Canarias (lat < 30) se trasladan a un recuadro abajo a la izquierda con escala propia.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { feature } = require('topojson-client');

const OUT = fileURLToPath(new URL('../src/data/countries.js', import.meta.url));
const ATLAS = fileURLToPath(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url));
const MIN_AREA = 0.004;     // grados² proyectados (aprox. 40 x 40 km); cubre Formentera y descarta islotes
const EPS = 0.0004;         // Douglas-Peucker, en unidades normalizadas
const INSET_W = 0.28;       // ancho del recuadro de las Canarias respecto al ancho de la caja
const round = (v) => Math.round(v * 1e4) / 1e4;

const topo = JSON.parse(readFileSync(ATLAS, 'utf8'));
function polygons(id, name) {
  const g = topo.objects.countries.geometries.find((x) => x.id === id);
  if (!g || g.properties.name !== name) throw new Error(`No se encontró ${name} (${id})`);
  const f = feature(topo, g).geometry;
  return f.type === 'Polygon' ? [f.coordinates] : f.coordinates;
}
const ringArea = (r) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; };
const centroid = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

// Los anillos son cerrados (primer punto = último): se parte en el punto más lejano del inicio para que la base no sea degenerada.
function dpRing(pts, eps) {
  let fi = 0, fd = -1;
  pts.forEach(([x, y], i) => { const d = Math.hypot(x - pts[0][0], y - pts[0][1]); if (d > fd) { fd = d; fi = i; } });
  const a = dp(pts.slice(0, fi + 1), eps), b = dp(pts.slice(fi), eps);
  return [...a.slice(0, -1), ...b];
}
function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-12;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** rings: [{pts:[[lon,lat]...], canarias:boolean}] ya filtrados. Devuelve el Shape. */
function build(id, name, rings, withInset) {
  const main = rings.filter((r) => !r.can), can = rings.filter((r) => r.can);
  const all = main.flatMap((r) => r.pts);
  const lon0 = Math.min(...all.map((p) => p[0])), lon1 = Math.max(...all.map((p) => p[0]));
  const lat0 = Math.min(...all.map((p) => p[1])), lat1 = Math.max(...all.map((p) => p[1]));
  const c = round(Math.cos(((lat0 + lat1) / 2) * Math.PI / 180));
  const W = round((lon1 - lon0) * c);
  let H = lat1 - lat0, bottom = lat0;
  const proj = { lon0: round(lon0), lat1: round(lat1), c, W, H: 0 };
  let inset = null;
  if (withInset) {
    const cp = can.flatMap((r) => r.pts);
    const cl0 = Math.min(...cp.map((p) => p[0])), cl1 = Math.max(...cp.map((p) => p[0]));
    const cb0 = Math.min(...cp.map((p) => p[1])), cb1 = Math.max(...cp.map((p) => p[1]));
    const cc = Math.cos(((cb0 + cb1) / 2) * Math.PI / 180);
    const pad = round(0.012 * W);                        // margen interior del recuadro
    const s = (INSET_W * W - 2 * pad) / ((cl1 - cl0) * cc);      // factor de escala propio (sobre grados)
    const iw = INSET_W * W, ih = (cb1 - cb0) * s + 2 * pad;       // en grados proyectados de la caja
    // Se baja el borde inferior de la caja (desde el de la península) hasta que el recuadro,
    // apoyado en ese borde y con margen, no toque la península.
    const margin = 0.02 * W;
    bottom = lat0;
    while (main.some((r) => r.pts.some(([lo, la]) => (lo - lon0) * c < iw + margin && la < bottom + ih + margin))) bottom -= 0.02;
    H = round(lat1 - bottom);
    proj.H = H;
    const iy = (H - ih) / H;
    inset = { x: 0, y: round(iy), w: round(iw / W), h: round(ih / H) };
    proj.can = { lon0: round(cl0), lat1: round(cb1), s: Math.round(s * 1e6) / 1e6, cc: round(cc), p: pad };
  } else proj.H = round(H);
  const P = (lon, lat, isCan) => isCan
    ? [(lon - proj.can.lon0) * proj.can.cc * proj.can.s / W + inset.x + proj.can.p / W, (proj.can.lat1 - lat) * proj.can.s / H + inset.y + proj.can.p / H]
    : [(lon - proj.lon0) * proj.c / W, (proj.lat1 - lat) / proj.H];
  const out = rings.map((r) => dpRing(r.pts.map(([lo, la]) => P(lo, la, r.can)), EPS))
    .filter((r) => r.length >= 4)
    .map((r) => r.map(([x, y]) => [round(Math.min(1, Math.max(0, x))), round(Math.min(1, Math.max(0, y)))]));
  return { id, name, aspect: round(proj.W / proj.H), ...(inset ? { inset } : {}), proj, rings: out };
}

// --- Colombia
const colRings = polygons('170', 'Colombia').flatMap((p) => p.map((r, i) => (i === 0 ? r : null)).filter(Boolean))
  .map((pts) => ({ pts, can: false }))
  .filter((r) => {
    const [lo, la] = centroid(r.pts);
    if (lo < -78 && la > 12) return false;                 // San Andrés y Providencia
    if (lo < -80 && la < 6) return false;                   // Malpelo
    return Math.abs(ringArea(r.pts)) > MIN_AREA;
  });
const colombia = build('colombia', 'Colombia', colRings, false);

// --- España
const espRings = polygons('724', 'Spain').flatMap((p) => p.slice(0, 1)).map((pts) => {
  const [lo, la] = centroid(pts);
  return { pts, can: la < 30 && lo < -12 };
}).filter((r) => {
  const [lo, la] = centroid(r.pts);
  if (!r.can && la < 36.5 && lo > -8) return false;      // Ceuta, Melilla, peñones
  if (!r.can && la < 35.5) return false;
  if (r.can) return Math.abs(ringArea(r.pts)) > 0.001;   // Canarias: umbral menor (islas pequeñas pero reconocibles)
  return Math.abs(ringArea(r.pts)) > MIN_AREA;
});
const espana = build('espana', 'España', espRings, true);

const countries = { colombia, espana };
const body = `// Siluetas de Colombia y España. GENERADO por scripts/build-countries.mjs: no editar a mano.
// Datos: Natural Earth (dominio público, https://www.naturalearthdata.com/), vía el paquete npm world-atlas (1:50m).
// Proyección equirectangular con x * cos(latitud media). Coordenadas 0..1 en la caja del país.
// España: península + Baleares; las Canarias están trasladadas al recuadro \`inset\` (abajo a la izquierda).
// \`proj\` guarda los parámetros de la proyección para convertir lon/lat (ver project() en src/core/geo.js).
export const COUNTRIES = ${JSON.stringify(countries)};
`;
writeFileSync(OUT, body);
const n = Object.values(countries).map((s) => `${s.id}: ${s.rings.length} anillos, ${s.rings.reduce((a, r) => a + r.length, 0)} puntos, aspecto ${s.aspect}`);
console.log(n.join('\n'), `\n${(body.length / 1024).toFixed(1)} KB`);
