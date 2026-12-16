// Mosaico con forma de país (puro, sin DOM): reparte de 1 a 100 fotos en piezas rectangulares que llenan la silueta.
//
// Los anillos de la forma se agrupan: tierra principal (con los islotes pegados a la costa), islas lejanas (Baleares)
// y el recuadro (Canarias). Con 1 foto la única pieza es la caja entera del país. Con 12 fotos o más cada grupo de
// islas recibe piezas (una cuota proporcional a su área, multiplicada por ISLAND_BOOST porque las islas son muy
// pequeñas); cada pieza de islas es la caja de un racimo de islas cercanas. Con 2 a 11 fotos las islas no llevan foto
// y el render las pinta con un tono de tierra (uncoveredRings).
//
// Tierra principal, con k piezas y f destacadas: rejilla de cols x filas casillas (no cuadradas, con aspecto entre
// 0,7 y 1,45) que tesela exactamente la caja del grupo. Casilla "semilla": >= 20 % de su área dentro. Se busca la
// rejilla con menos semillas que llegue a k + 3f (cada destacada es un bloque de 2x2 semillas). Las casillas de costa
// con menos del 20 % dentro se pegan a la pieza vecina mejor cubierta (la pieza crece, siempre como rectángulo y
// sin pisar otras), así la costa queda cubierta. Las semillas que sobran se juntan de dos en dos (piezas de 2x1 o
// 1x2 en el interior, repartidas) hasta tener exactamente k piezas. Ninguna pieza se solapa con otra.
//
// Las piezas se asignan en orden de lectura: las destacadas (índices ordenados) a los bloques y el resto de fotos a
// las demás piezas. El área dentro de la silueta sale de una rejilla fina por grupo (barrido par-impar + tabla de
// sumas). Resultado determinista, en caché por (país, caja, n, destacadas, W, H) y congelado: no cambiarlo.
import { COUNTRIES } from '../data/countries.js';
import { fitShape } from './geo.js';
import { computeCells, styleAt } from './style.js';

export const MOSAIC_MAX = 100;          // fotos como máximo en un mapa
export const MOSAIC_PLACEHOLDERS = 12;  // piezas de muestra en la vista previa sin fotos
export const MAX_FEATURED = 10;         // destacadas como máximo
export const MIN_COVER = 0.15;          // fracción mínima de una pieza de tierra principal dentro de la silueta
export const ISLANDS_FROM = 12;         // desde cuántas fotos llevan foto las islas
const ISLAND_BOOST = 4;                 // las islas reciben 4 veces su parte de piezas por área
const SEED = 0.2;                       // casilla con pieza propia
const FULL = 0.98;                      // casilla "llena"
const ASPECT = [0.7, 1.45];             // alto/ancho de las casillas en píxeles
const MAX_SPAN = 3;                     // una pieza que crece hacia la costa ocupa como mucho 3 casillas por lado
const RASTER = 800;                     // lado mayor de la rejilla fina de la tierra principal
const ISLAND_GAP = 0.05;
const MAX_TRIES = 40;                   // rejillas que se prueban como mucho                // un anillo a más de esto de la costa principal es una isla lejana

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

export const isShapeStyle = (style) => !!(style && style.shape && typeof style.shape.country === 'string'
  && Object.hasOwn(COUNTRIES, style.shape.country));
/** Fotos que caben en el estilo: 100 en los mapas, una por celda en el resto. */
export const styleCapacity = (style) => (isShapeStyle(style) ? MOSAIC_MAX : (style && Array.isArray(style.cells) ? style.cells.length : 0));
/** Piezas que se dibujan con `photoCount` fotos (sin fotos, 12 de muestra en los mapas). */
export function pieceCount(style, photoCount) {
  if (!isShapeStyle(style)) return styleCapacity(style);
  const n = Math.floor(isNum(photoCount) ? photoCount : 0);
  return n > 0 ? Math.min(n, MOSAIC_MAX) : MOSAIC_PLACEHOLDERS;
}


/* ---------- Grupos de anillos y rejillas finas ---------- */
const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a) / 2; };
const ringBox = (r) => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1 };
};
const unionBox = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const boxArea = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);

function makeRaster(rings, box, res) {
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
  const RW = bw >= bh ? res : Math.max(16, Math.round((res * bw) / bh));
  const RH = bw >= bh ? Math.max(16, Math.round((res * bh) / bw)) : res;
  const edges = [];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      edges.push(((ring[j][0] - box.x0) / bw) * RW, ((ring[j][1] - box.y0) / bh) * RH, ((ring[i][0] - box.x0) / bw) * RW, ((ring[i][1] - box.y0) / bh) * RH);
    }
  }
  const stride = RW + 1;
  const sat = new Uint32Array(stride * (RH + 1));
  const row = new Uint8Array(RW);
  const xs = [];
  for (let y = 0; y < RH; y++) {
    const cy = y + 0.5;
    xs.length = 0;
    for (let e = 0; e < edges.length; e += 4) {
      const x0 = edges[e], y0 = edges[e + 1], x1 = edges[e + 2], y1 = edges[e + 3];
      if ((y0 > cy) !== (y1 > cy)) xs.push(x0 + ((cy - y0) * (x1 - x0)) / (y1 - y0));
    }
    xs.sort((p, q) => p - q);
    row.fill(0);
    for (let k = 0; k + 1 < xs.length; k += 2) { // par-impar
      const from = Math.max(0, Math.ceil(xs[k] - 0.5)), to = Math.min(RW - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = from; x <= to; x++) row[x] = 1;
    }
    let sum = 0;
    for (let x = 0; x < RW; x++) { sum += row[x]; sat[(y + 1) * stride + x + 1] = sat[y * stride + x + 1] + sum; }
  }
  return { box, bw, bh, RW, RH, stride, sat };
}
// Fracción de la caja (u0, v0)-(u1, v1), en unidades 0..1 del país, que cae dentro de los anillos de la rejilla.
function coverage(ras, u0, v0, u1, v1) {
  const { box, bw, bh, RW, RH, stride, sat } = ras;
  const fx = (u) => ((u - box.x0) / bw) * RW, fy = (v) => ((v - box.y0) / bh) * RH;
  const area = (fx(u1) - fx(u0)) * (fy(v1) - fy(v0));
  if (!(area > 0)) return 0;
  const cl = (v, m) => Math.max(0, Math.min(m, Math.round(v)));
  const c0 = cl(fx(u0), RW), c1 = cl(fx(u1), RW), r0 = cl(fy(v0), RH), r1 = cl(fy(v1), RH);
  if (c1 <= c0 || r1 <= r0) return 0;
  const inside = sat[r1 * stride + c1] - sat[r0 * stride + c1] - sat[r1 * stride + c0] + sat[r0 * stride + c0];
  return Math.min(1, inside / area);
}

const groupCache = new WeakMap();
function groupsOf(shape) {
  let g = groupCache.get(shape);
  if (g) return g;
  const rings = shape.rings;
  const areas = rings.map(ringArea), boxes = rings.map(ringBox);
  const big = areas.indexOf(Math.max(...areas));
  const inInset = (b) => !!shape.inset && (b.x0 + b.x1) / 2 >= shape.inset.x && (b.x0 + b.x1) / 2 <= shape.inset.x + shape.inset.w
    && (b.y0 + b.y1) / 2 >= shape.inset.y;
  const far = (k) => {
    const cx = (boxes[k].x0 + boxes[k].x1) / 2, cy = (boxes[k].y0 + boxes[k].y1) / 2;
    let d = Infinity;
    for (const [x, y] of rings[big]) d = Math.min(d, Math.hypot(x - cx, y - cy));
    return d > ISLAND_GAP;
  };
  const main = [], islas = [], inset = [];
  rings.forEach((_, k) => { if (k !== big && inInset(boxes[k])) inset.push(k); else if (k !== big && far(k)) islas.push(k); else main.push(k); });
  const total = areas.reduce((a, b) => a + b, 0);
  const mk = (kind, idx) => {
    const box = idx.map((k) => boxes[k]).reduce(unionBox);
    return { kind, rings: idx, box, share: idx.reduce((a, k) => a + areas[k], 0) / total, areas: idx.map((k) => areas[k]), boxes: idx.map((k) => boxes[k]) };
  };
  g = { main: mk('main', main), islands: [islas, inset].filter((l) => l.length).map((l, i) => mk(i === 0 && islas.length ? 'islas' : 'inset', l)) };
  g.main.raster = makeRaster(main.map((k) => rings[k]), g.main.box, RASTER);
  groupCache.set(shape, g);
  return g;
}

/** Índices de anillos (islas) que no reciben pieza con n fotos: el render los pinta con un tono de tierra. */
export function uncoveredRings(shape, n) {
  const sh = shapeOf(shape);
  const count = Math.min(MOSAIC_MAX, Math.max(1, Math.floor(isNum(n) ? n : 1)));
  if (count === 1 || count >= ISLANDS_FROM) return [];
  return groupsOf(sh).islands.flatMap((g) => g.rings);
}

/* ---------- Islas: racimos de islas cercanas, una pieza por racimo ---------- */
function islandPieces(group, q) {
  let clusters = group.rings.map((_, i) => ({ box: group.boxes[i], area: group.areas[i], first: i }));
  const fill = (a, b) => (a.area + b.area) / boxArea(unionBox(a.box, b.box));
  const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  while (clusters.length > 1) {
    let anyOverlap = false;
    for (let i = 0; i < clusters.length && !anyOverlap; i++) for (let j = i + 1; j < clusters.length; j++) if (overlaps(clusters[i].box, clusters[j].box)) { anyOverlap = true; break; }
    if (clusters.length <= q && !anyOverlap) break;
    let bi = 0, bj = 1, best = -1;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const ov = overlaps(clusters[i].box, clusters[j].box);
        const f = fill(clusters[i], clusters[j]) + (ov ? 10 : 0); // primero deshacer solapes
        if (f > best + 1e-12) { best = f; bi = i; bj = j; }
      }
    }
    const a = clusters[bi], b = clusters[bj];
    clusters = clusters.filter((_, k) => k !== bi && k !== bj);
    clusters.push({ box: unionBox(a.box, b.box), area: a.area + b.area, first: Math.min(a.first, b.first) });
    clusters.sort((x, y) => x.first - y.first);
  }
  return clusters.map((c) => ({ x0: c.box.x0, y0: c.box.y0, x1: c.box.x1, y1: c.box.y1, big: false }));
}

/* ---------- Tierra principal ---------- */
function gridOf(ras, box, c, r) {
  const cw = (box.x1 - box.x0) / c, ch = (box.y1 - box.y0) / r;
  const cov = new Float64Array(c * r);
  let seeds = 0;
  for (let j = 0; j < r; j++) {
    for (let i = 0; i < c; i++) {
      const v = coverage(ras, box.x0 + i * cw, box.y0 + j * ch, box.x0 + (i + 1) * cw, box.y0 + (j + 1) * ch);
      cov[j * c + i] = v;
      if (v >= SEED) seeds++;
    }
  }
  return { c, r, cw, ch, cov, seeds, box };
}

// Elige los bloques 2x2 de las destacadas: el primero el más cercano al centro, luego el más alejado de los elegidos.
function pickBlocks(g, f, owner) {
  if (!f) return [];
  const { c, r, cov } = g;
  const free = (k, min) => owner[k] < 0 && cov[k] >= min;
  let cx = 0, cy = 0, w = 0;
  for (let k = 0; k < cov.length; k++) if (cov[k] >= SEED) { cx += (k % c) * cov[k]; cy += Math.floor(k / c) * cov[k]; w += cov[k]; }
  cx = w ? cx / w - 0.5 : c / 2; cy = w ? cy / w - 0.5 : r / 2;
  const chosen = [];
  const touch = (a, b) => Math.abs(a.i - b.i) < 2 && Math.abs(a.j - b.j) < 2;
  for (const min of [FULL, SEED]) {
    let list = [];
    for (let j = 0; j + 1 < r; j++) for (let i = 0; i + 1 < c; i++) {
      const k = j * c + i;
      if (free(k, min) && free(k + 1, min) && free(k + c, min) && free(k + c + 1, min) && !chosen.some((b) => touch(b, { i, j }))) list.push({ i, j });
    }
    while (chosen.length < f && list.length) {
      let best = null, bs = -Infinity;
      for (const q of list) {
        const sc = chosen.length ? Math.min(...chosen.map((b) => Math.hypot(b.i - q.i, b.j - q.j))) : -Math.hypot(q.i - cx, q.j - cy);
        if (sc > bs + 1e-9) { bs = sc; best = q; }
      }
      chosen.push(best);
      list = list.filter((q) => !touch(best, q));
    }
    if (chosen.length >= f) break;
  }
  return chosen.length >= f ? chosen : null;
}

function buildMain(g, k, f) {
  const { c, r, cov } = g;
  const owner = new Int32Array(c * r).fill(-1);
  const pieces = [];
  const blocks = pickBlocks(g, f, owner);
  if (!blocks) return null;
  for (const b of blocks) {
    const id = pieces.length;
    pieces.push({ i0: b.i, j0: b.j, i1: b.i + 1, j1: b.j + 1, big: true, grown: false });
    for (const kk of [b.j * c + b.i, b.j * c + b.i + 1, (b.j + 1) * c + b.i, (b.j + 1) * c + b.i + 1]) owner[kk] = id;
  }
  for (let kk = 0; kk < cov.length; kk++) {
    if (owner[kk] >= 0 || cov[kk] < SEED) continue;
    owner[kk] = pieces.length;
    pieces.push({ i0: kk % c, j0: Math.floor(kk / c), i1: kk % c, j1: Math.floor(kk / c), big: false, grown: false });
  }
  // Casillas de costa con poca tierra: se pegan a la pieza vecina (crece como rectángulo, sin pisar otras).
  const fillOf = (p) => { let s = 0; for (let j = p.j0; j <= p.j1; j++) for (let i = p.i0; i <= p.i1; i++) s += cov[j * c + i]; return s / ((p.i1 - p.i0 + 1) * (p.j1 - p.j0 + 1)); };
  const slivers = [];
  for (let kk = 0; kk < cov.length; kk++) if (owner[kk] < 0 && cov[kk] > 0) slivers.push(kk);
  slivers.sort((a, b) => (cov[b] - cov[a]) || (a - b));
  for (let pass = 0; pass < 3; pass++) {
    for (const kk of slivers) {
      if (owner[kk] >= 0) continue;
      const i = kk % c, j = Math.floor(kk / c);
      let best = null, bestFill = -1;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= c || nj >= r) continue;
        const id = owner[nj * c + ni];
        if (id < 0) continue;
        const p = pieces[id];
        const q = { i0: Math.min(p.i0, i), j0: Math.min(p.j0, j), i1: Math.max(p.i1, i), j1: Math.max(p.j1, j) };
        const span = p.big ? MAX_SPAN + 1 : MAX_SPAN;
        if (q.i1 - q.i0 + 1 > span || q.j1 - q.j0 + 1 > span) continue;
        let ok = true;
        for (let y = q.j0; y <= q.j1 && ok; y++) for (let x = q.i0; x <= q.i1; x++) {
          const o = owner[y * c + x];
          if ((o >= 0 && o !== id) || (o < 0 && cov[y * c + x] >= SEED)) { ok = false; break; }
        }
        if (!ok) continue;
        const fl = fillOf(q);
        if (fl >= MIN_COVER && fl > bestFill + 1e-12) { bestFill = fl; best = { id, q }; }
      }
      if (!best) continue;
      const p = pieces[best.id];
      Object.assign(p, best.q, { grown: true });
      for (let y = p.j0; y <= p.j1; y++) for (let x = p.i0; x <= p.i1; x++) owner[y * c + x] = best.id;
    }
  }
  // Lo que no se pudo pegar y aún tiene bastante tierra pasa a ser pieza propia.
  for (const kk of slivers) {
    if (owner[kk] >= 0 || cov[kk] < MIN_COVER) continue;
    owner[kk] = pieces.length;
    pieces.push({ i0: kk % c, j0: Math.floor(kk / c), i1: kk % c, j1: Math.floor(kk / c), big: false, grown: true });
  }
  // Sobran piezas: se juntan de dos en dos semillas sueltas del interior, repartidas por el mapa.
  let extra = pieces.length - k;
  if (extra < 0) return null;
  const alive = pieces.map(() => true);
  const merged = [];
  const cells = (p) => (p.i1 - p.i0 + 1) * (p.j1 - p.j0 + 1);
  const full = (p) => fillOf(p) >= FULL;
  while (extra > 0) {
    // Primero dos casillas sueltas llenas del interior; si no hay, el par que dé la pieza más pequeña.
    let best = null, bt = Infinity, bs = -Infinity;
    for (let id = 0; id < pieces.length; id++) {
      const p = pieces[id];
      if (!alive[id]) continue;
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        const ni = (di ? p.i1 : p.i0) + di, nj = (dj ? p.j1 : p.j0) + dj;
        if (ni >= c || nj >= r) continue;
        const o = owner[nj * c + ni];
        if (o < 0 || o === id || !alive[o]) continue;
        const q = pieces[o];
        if (q.big && p.big) continue;
        const rect = di ? (q.j0 === p.j0 && q.j1 === p.j1 && q.i0 === p.i1 + 1) : (q.i0 === p.i0 && q.i1 === p.i1 && q.j0 === p.j1 + 1);
        if (!rect) continue;
        const u = { i0: p.i0, j0: p.j0, i1: q.i1, j1: q.j1 };
        if (u.i1 - u.i0 + 1 > MAX_SPAN + 1 || u.j1 - u.j0 + 1 > MAX_SPAN + 1) continue;
        // una destacada puede crecer (hasta 3x3) en vez de crear piezas sueltas grandes
        const bigOne = p.big || q.big;
        if (bigOne && (u.i1 - u.i0 + 1 > 3 || u.j1 - u.j0 + 1 > 3)) continue;
        const tier = bigOne ? 4.5 : cells(u) * 2 + (full(p) && full(q) ? 0 : 1);
        const mx = (u.i0 + u.i1) / 2, my = (u.j0 + u.j1) / 2;
        const sc = merged.length ? Math.min(...merged.map((m) => Math.hypot(m[0] - mx, m[1] - my))) : 0;
        if (tier < bt || (tier === bt && sc > bs + 1e-9)) { bt = tier; bs = sc; best = { id, o, u, mx, my }; }
      }
    }
    if (!best) break;
    const p = pieces[best.id];
    Object.assign(p, best.u, { grown: true, big: p.big || pieces[best.o].big });
    alive[best.o] = false;
    for (let y = p.j0; y <= p.j1; y++) for (let x = p.i0; x <= p.i1; x++) owner[y * c + x] = best.id;
    merged.push([best.mx, best.my]);
    extra--;
  }
  if (extra) return null;
  const { box, cw, ch } = g;
  return pieces.filter((_, id) => alive[id]).map((p) => ({
    x0: box.x0 + p.i0 * cw, y0: box.y0 + p.j0 * ch, x1: box.x0 + (p.i1 + 1) * cw, y1: box.y0 + (p.j1 + 1) * ch, big: p.big,
  }));
}

// Una pieza de tierra que pisa la caja de unas islas se recorta por el lado que menos tierra pierde.
function trimAround(pieces, islandBoxes, ras) {
  const land = (p) => coverage(ras, p.x0, p.y0, p.x1, p.y1) * (p.x1 - p.x0) * (p.y1 - p.y0);
  return pieces.map((p0) => {
    let p = p0;
    for (const b of islandBoxes) {
      if (!(p.x0 < b.x1 && b.x0 < p.x1 && p.y0 < b.y1 && b.y0 < p.y1)) continue;
      const opts = [];
      if (b.x0 > p.x0) opts.push({ ...p, x1: b.x0 });
      if (b.x1 < p.x1) opts.push({ ...p, x0: b.x1 });
      if (b.y0 > p.y0) opts.push({ ...p, y1: b.y0 });
      if (b.y1 < p.y1) opts.push({ ...p, y0: b.y1 });
      if (!opts.length) return null;
      p = opts.reduce((a, q) => (land(q) > land(a) + 1e-15 ? q : a));
    }
    return p;
  });
}

function layoutMain(shape, grp, k, f, islandBoxes) {
  const ras = grp.raster;
  const box = grp.box;
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
  const need = k + 3 * f;
  // alto/ancho en píxeles de una casilla: (bh / r) / (bw / c) / aspecto del país
  const ratio = bh / bw / shape.aspect;
  const cands = [];
  for (let c = 1; c <= 80; c++) {
    for (let r = Math.max(1, Math.floor((c * ratio) / ASPECT[1])); r <= Math.ceil((c * ratio) / ASPECT[0]); r++) {
      const a = (ratio * c) / r;
      if (a < ASPECT[0] && !(c === 1 && r === 1) || a > ASPECT[1] && !(c === 1 && r === 1)) continue;
      if (c * r < need || c * r > 4 * need + 12) continue;
      cands.push({ c, r, a });
    }
  }
  const grids = cands.map((q) => gridOf(ras, box, q.c, q.r)).filter((g) => g.seeds >= need);
  grids.sort((x, y) => (x.seeds - y.seeds) || (Math.abs(Math.log((ratio * x.c) / x.r)) - Math.abs(Math.log((ratio * y.c) / y.r))) || (x.c - y.c));
  for (const g of grids.slice(0, MAX_TRIES)) { // tope de intentos: la vista previa no debe atascarse
    const out = buildMain(g, k, f);
    if (out) return trimAround(out, islandBoxes, ras);
  }
  return null;
}

function layout(shape, n, featured) {
  if (n === 1) return [{ x0: 0, y0: 0, x1: 1, y1: 1, big: featured.length > 0 }];
  const G = groupsOf(shape);
  const isl = [];
  if (n >= ISLANDS_FROM) {
    for (const grp of G.islands) {
      const q = Math.min(grp.rings.length, Math.max(1, Math.round(n * grp.share * ISLAND_BOOST)));
      isl.push(...islandPieces(grp, q));
    }
  }
  const k = n - isl.length;
  const f = Math.min(featured.length, k);
  const main = layoutMain(shape, G.main, k, f, isl) || (f ? layoutMain(shape, G.main, k, 0, isl) : null);
  if (!main || main.some((p) => !p)) return null;
  return [...main, ...isl];
}

const shapeOf = (s) => (typeof s === 'string' ? COUNTRIES[s] : s);
const pxBox = (box, W, H) => ({ x: box.x * W, y: box.y * H, w: box.w * W, h: box.h * H });
/** Caja en píxeles donde se dibuja el mapa (la mayor con el aspecto del país, centrada en shape.box). */
export function shapeRect(style, W, H) {
  return fitShape(COUNTRIES[style.shape.country], pxBox(style.shape.box, W, H));
}
/** Recuadro de Canarias (o null) en píxeles. */
export function shapeInsetRect(style, W, H) {
  const shape = COUNTRIES[style.shape.country];
  if (!shape || !shape.inset) return null;
  const r = shapeRect(style, W, H), i = shape.inset;
  return { x: r.x + i.x * r.w, y: r.y + i.y * r.h, w: i.w * r.w, h: i.h * r.h };
}

const cache = new Map();
const CACHE_MAX = 32;

/**
 * n piezas {x, y, w, h, clip: true} en píxeles de un lienzo W x H para el país `shape` (forma de COUNTRIES o su id)
 * dentro de `box` (relativa al lienzo). featured: Set (o lista) de índices de foto destacados (máx. 10; los que no
 * son de 0..n-1 se ignoran). La pieza i es la de la foto i.
 */
export function mosaicCells(shape, box, n, featured, W, H) {
  const sh = shapeOf(shape);
  const count = Math.min(MOSAIC_MAX, Math.max(1, Math.floor(isNum(n) ? n : 1)));
  const feat = [...new Set(featured ? [...featured] : [])]
    .filter((i) => Number.isInteger(i) && i >= 0 && i < count).sort((a, b) => a - b).slice(0, MAX_FEATURED);
  const key = `${sh.id}|${box.x},${box.y},${box.w},${box.h}|${count}|${feat.join(',')}|${W}x${H}`;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const rect = fitShape(sh, pxBox(box, W, H));
  const pieces = layout(sh, count, feat) || layout(sh, count, []) || [];
  const px = (p) => Object.freeze({ x: rect.x + p.x0 * rect.w, y: rect.y + p.y0 * rect.h, w: (p.x1 - p.x0) * rect.w, h: (p.y1 - p.y0) * rect.h, clip: true });
  const order = (a, b) => (a.y0 - b.y0) || (a.x0 - b.x0);
  const big = pieces.filter((p) => p.big).sort(order);
  const small = pieces.filter((p) => !p.big).sort(order);
  const isF = new Set(feat.slice(0, big.length));
  const out = [];
  let bi = 0, si = 0;
  for (let i = 0; i < count; i++) {
    const p = isF.has(i) ? big[bi++] : small[si++];
    if (p) out.push(px(p));
  }
  const frozen = Object.freeze(out);
  cache.set(key, frozen);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return frozen;
}

/**
 * Celdas en píxeles del estilo: computeCells en los estilos normales; en los de país, las piezas del mosaico
 * (opts.count piezas, opts.featured índices) con el hueco restado por mitades en cada lado. En el mosaico el hueco
 * se limita al 20 % de la pieza más pequeña para que con 100 fotos las piezas no desaparezcan.
 */
export function layoutCells(base, W, H, opts = {}) {
  const style = styleAt(base, W, H);
  const gap = opts && isNum(opts.gap) ? Math.max(0, opts.gap) : 0;
  if (!isShapeStyle(style)) return computeCells(style, W, H, { gap });
  const raw = mosaicCells(style.shape.country, style.shape.box, pieceCount(style, opts.count), opts.featured, W, H);
  if (!raw.length) return [];
  const unit = Math.min(...raw.map((c) => Math.min(c.w, c.h)));
  const half = Math.min(gap, unit * 0.2) / 2;
  return raw.map((c) => ({ x: c.x + half, y: c.y + half, w: Math.max(0, c.w - 2 * half), h: Math.max(0, c.h - 2 * half), clip: true }));
}
