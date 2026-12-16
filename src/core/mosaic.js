// Mosaico con forma de país (puro, sin DOM): reparte de 1 a 100 fotos en piezas cuadradas dentro de la silueta.
//
// Método: rejilla regular de casillas cuadradas sobre la caja del mapa. Se busca el mayor tamaño de casilla
// (de grande a pequeño) para el que hay casillas "buenas" (≥ 35 % de su área dentro de la silueta) suficientes
// para n piezas; cada destacada ocupa un bloque de 2x2 casillas buenas (así que hacen falta n + 3·destacadas).
// Se prueban varios desfases de la rejilla y se queda el que da más casillas buenas. Las casillas que sobran se
// descartan empezando por las de menos área dentro. Las piezas se asignan en orden de lectura (filas de arriba
// abajo): la foto i ocupa la pieza i; las destacadas, los bloques. Determinista.
//
// El área dentro de la silueta sale de una rejilla fina de la forma (relleno par-impar por líneas de barrido)
// con tabla de sumas acumuladas: cada casilla cuesta 4 lecturas. Resultado en caché por
// (país, caja, n, destacadas, W, H) porque la vista previa se repinta a menudo. Las piezas que devuelve son
// objetos congelados: quien las use no debe cambiarlas.
import { COUNTRIES } from '../data/countries.js';
import { fitShape } from './geo.js';
import { computeCells } from './style.js';

export const MOSAIC_MAX = 100;          // fotos como máximo en un mapa
export const MOSAIC_PLACEHOLDERS = 12;  // piezas de muestra en la vista previa sin fotos
export const MAX_FEATURED = 10;         // destacadas como máximo
export const MIN_COVER = 0.35;          // fracción mínima de una pieza dentro de la silueta
const RASTER = 800;                     // lado mayor de la rejilla fina de cada silueta
const PHASES = [0, 1 / 3, 2 / 3];       // desfases de la rejilla (fracción de casilla) en x y en y
const STEP = 0.97;                      // cada intento reduce la casilla un 3 %
const FULL = 0.98;                      // casilla "llena" para colocar bloques destacados

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

export const isShapeStyle = (style) => !!(style && style.shape && COUNTRIES[style.shape.country]);
/** Fotos que caben en el estilo: 100 en los mapas, una por celda en el resto. */
export const styleCapacity = (style) => (isShapeStyle(style) ? MOSAIC_MAX : (style && Array.isArray(style.cells) ? style.cells.length : 0));
/** Piezas que se dibujan con `photoCount` fotos (sin fotos, 12 de muestra en los mapas). */
export function pieceCount(style, photoCount) {
  if (!isShapeStyle(style)) return styleCapacity(style);
  const n = Math.floor(isNum(photoCount) ? photoCount : 0);
  return n > 0 ? Math.min(n, MOSAIC_MAX) : MOSAIC_PLACEHOLDERS;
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

/* ---------- Rejilla fina de la silueta (tabla de sumas acumuladas) ---------- */
const rasters = new WeakMap();
function rasterOf(shape) {
  let r = rasters.get(shape);
  if (r) return r;
  const a = shape.aspect;
  const RW = a >= 1 ? RASTER : Math.max(16, Math.round(RASTER * a));
  const RH = a >= 1 ? Math.max(16, Math.round(RASTER / a)) : RASTER;
  const edges = [];
  for (const ring of shape.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      edges.push(ring[j][0] * RW, ring[j][1] * RH, ring[i][0] * RW, ring[i][1] * RH);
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
    for (let k = 0; k + 1 < xs.length; k += 2) { // par-impar: dentro entre cruces 1-2, 3-4...
      const from = Math.max(0, Math.ceil(xs[k] - 0.5)), to = Math.min(RW - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = from; x <= to; x++) row[x] = 1;
    }
    let sum = 0;
    for (let x = 0; x < RW; x++) {
      sum += row[x];
      sat[(y + 1) * stride + x + 1] = sat[y * stride + x + 1] + sum;
    }
  }
  r = { RW, RH, stride, sat };
  rasters.set(shape, r);
  return r;
}
// Fracción de la casilla (en unidades 0..1 de la caja del país) que cae dentro de la silueta.
function coverage(ras, u0, v0, u1, v1) {
  const { RW, RH, stride, sat } = ras;
  const area = (u1 - u0) * RW * (v1 - v0) * RH;
  if (!(area > 0)) return 0;
  const c0 = Math.max(0, Math.min(RW, Math.round(u0 * RW))), c1 = Math.max(0, Math.min(RW, Math.round(u1 * RW)));
  const r0 = Math.max(0, Math.min(RH, Math.round(v0 * RH))), r1 = Math.max(0, Math.min(RH, Math.round(v1 * RH)));
  if (c1 <= c0 || r1 <= r0) return 0;
  const inside = sat[r1 * stride + c1] - sat[r0 * stride + c1] - sat[r1 * stride + c0] + sat[r0 * stride + c0];
  return Math.min(1, inside / area);
}

// Rejilla de casillas de lado s (px) con desfase (px, py), y el área dentro de cada casilla.
function gridAt(ras, rect, s, px, py) {
  const x0 = rect.x - px * s, y0 = rect.y - py * s;
  const cols = Math.ceil((rect.w + px * s) / s - 1e-9), rows = Math.ceil((rect.h + py * s) / s - 1e-9);
  const cov = new Float64Array(cols * rows);
  let good = 0, sum = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u0 = (x0 + i * s - rect.x) / rect.w, v0 = (y0 + j * s - rect.y) / rect.h;
      const c = coverage(ras, u0, v0, u0 + s / rect.w, v0 + s / rect.h);
      cov[j * cols + i] = c;
      if (c >= MIN_COVER) { good++; sum += c; }
    }
  }
  return { x0, y0, s, cols, rows, cov, good, sum };
}

// Bloques 2x2 para las destacadas: primero el más cercano al centro del mapa y luego, cada vez, el más alejado
// de los ya elegidos (quedan repartidas). Solo bloques de casillas buenas y, si los hay, de casillas llenas.
function pickBlocks(g, f) {
  if (!f) return [];
  const { cols, rows, cov } = g;
  const ok = (k, min) => cov[k] >= min;
  const cands = (min) => {
    const out = [];
    for (let j = 0; j + 1 < rows; j++) {
      for (let i = 0; i + 1 < cols; i++) {
        const k = j * cols + i;
        if (ok(k, min) && ok(k + 1, min) && ok(k + cols, min) && ok(k + cols + 1, min)) out.push({ i, j, sum: cov[k] + cov[k + 1] + cov[k + cols] + cov[k + cols + 1] });
      }
    }
    return out;
  };
  let cx = 0, cy = 0, w = 0;
  for (let k = 0; k < cov.length; k++) if (cov[k] >= MIN_COVER) { cx += (k % cols) * cov[k]; cy += Math.floor(k / cols) * cov[k]; w += cov[k]; }
  cx = w ? cx / w - 0.5 : cols / 2; cy = w ? cy / w - 0.5 : rows / 2;
  const chosen = [];
  const overlaps = (a, b) => Math.abs(a.i - b.i) < 2 && Math.abs(a.j - b.j) < 2;
  for (const min of [FULL, MIN_COVER]) {
    let list = cands(min).filter((c) => !chosen.some((b) => overlaps(b, c)));
    while (chosen.length < f && list.length) {
      let best = null, bestScore = -Infinity;
      for (const c of list) {
        const score = chosen.length
          ? Math.min(...chosen.map((b) => Math.hypot(b.i - c.i, b.j - c.j))) + c.sum * 1e-3
          : -Math.hypot(c.i - cx, c.j - cy) + c.sum * 1e-3;
        if (score > bestScore + 1e-9) { best = c; bestScore = score; }
      }
      chosen.push(best);
      list = list.filter((c) => !overlaps(best, c));
    }
    if (chosen.length >= f) break;
  }
  return chosen.length >= f ? chosen : null;
}

function layout(shape, rect, n, featured) {
  const ras = rasterOf(shape);
  const f = featured.length;
  const need = n + 3 * f;
  const L = Math.max(rect.w, rect.h);
  for (let s = L; s > L / 400; s *= STEP) {
    let g = null;
    for (const py of PHASES) {
      for (const px of PHASES) {
        const t = gridAt(ras, rect, s, px, py);
        if (!g || t.good > g.good || (t.good === g.good && t.sum > g.sum + 1e-9)) g = t;
      }
    }
    if (g.good < need) continue;
    const blocks = pickBlocks(g, f);
    if (!blocks) continue;
    const used = new Set();
    for (const b of blocks) { const k = b.j * g.cols + b.i; used.add(k); used.add(k + 1); used.add(k + g.cols); used.add(k + g.cols + 1); }
    const singles = [];
    for (let k = 0; k < g.cov.length; k++) if (g.cov[k] >= MIN_COVER && !used.has(k)) singles.push(k);
    if (singles.length < n - f) continue;
    // Sobran casillas: fuera las de menos área dentro (a igualdad, las últimas en orden de lectura).
    singles.sort((a, b) => (g.cov[b] - g.cov[a]) || (a - b));
    const keep = singles.slice(0, n - f).sort((a, b) => a - b);
    const cell = (i, j, span) => Object.freeze({ x: g.x0 + i * g.s, y: g.y0 + j * g.s, w: span * g.s, h: span * g.s, clip: true });
    const big = blocks.slice().sort((a, b) => (a.j - b.j) || (a.i - b.i)).map((b) => cell(b.i, b.j, 2));
    const small = keep.map((k) => cell(k % g.cols, Math.floor(k / g.cols), 1));
    const isF = new Set(featured);
    const out = [];
    let bi = 0, si = 0;
    for (let p = 0; p < n; p++) out.push(isF.has(p) ? big[bi++] : small[si++]);
    return Object.freeze(out);
  }
  return null;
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
  // Si no cupieran los bloques (no debería pasar), mejor sin destacadas que sin mosaico.
  const out = layout(sh, rect, count, feat) || layout(sh, rect, count, []) || Object.freeze([]);
  cache.set(key, out);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return out;
}

/**
 * Celdas en píxeles del estilo: computeCells en los estilos normales; en los de país, las piezas del mosaico
 * (opts.count piezas, opts.featured índices) con el hueco restado por mitades en cada lado. En el mosaico el hueco
 * se limita al 20 % de la casilla para que con 100 fotos las piezas no desaparezcan. Cada celda lleva en `outer` su
 * casilla sin hueco.
 */
export function layoutCells(style, W, H, opts = {}) {
  const gap = opts && isNum(opts.gap) ? Math.max(0, opts.gap) : 0;
  if (!isShapeStyle(style)) return computeCells(style, W, H, { gap });
  const raw = mosaicCells(style.shape.country, style.shape.box, pieceCount(style, opts.count), opts.featured, W, H);
  if (!raw.length) return [];
  const unit = Math.min(...raw.map((c) => Math.min(c.w, c.h)));
  const half = Math.min(gap, unit * 0.2) / 2;
  // outer: la casilla entera (sin hueco), para pintar debajo el color de fondo.
  return raw.map((c) => ({ x: c.x + half, y: c.y + half, w: Math.max(0, c.w - 2 * half), h: Math.max(0, c.h - 2 * half), clip: true, outer: c }));
}
