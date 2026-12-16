// Tamaño del collage: geometría pura (sin DOM) para escalar la composición desde el centro del lienzo.
// contentBounds mide lo que ocupa el contenido; maxScale dice cuánto se puede ampliar hasta tocar el borde;
// collageFactor traduce el control "Tamaño" (0..1) a la escala; scaledCells/toContentPoint llevan las celdas y los
// toques de un espacio al otro, para que gestos, arrastre y dibujo usen SIEMPRE la misma transformación.
import { styleAt, computeCells } from './style.js';
import { isShapeStyle, shapeRect } from './mosaic.js';

export const EDGE = 0.015;      // margen que queda al llegar a "Sin margen": fracción del lado menor
export const MAX_FACTOR = 3;    // tope de la escala (contenido muy pequeño)
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp01 = (v) => (isNum(v) ? Math.min(1, Math.max(0, v)) : 0);

/** Caja del rect {x,y,w,h} girado `deg` grados sobre (px, py) (por defecto, su centro). */
export function rotatedBounds(r, deg, px, py) {
  if (!isNum(deg) || !deg) return { x: r.x, y: r.y, w: r.w, h: r.h };
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const ox = isNum(px) ? px : r.x + r.w / 2, oy = isNum(py) ? py : r.y + r.h / 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [X, Y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]) {
    const dx = X - ox, dy = Y - oy;
    const qx = ox + dx * c - dy * s, qy = oy + dx * s + dy * c;
    x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Caja que ocupa el contenido: celdas (con su giro), la silueta del mapa y, en `opts.extra`, otros rects ya
 * medidos por quien dibuja (marcos de las celdas, bandas de texto, líneas). null si no hay nada.
 * opts = { gap, extra?: [{x,y,w,h}] }
 */
export function contentBounds(style, W, H, opts = {}) {
  const st = styleAt(style, W, H);
  if (!st || !(W > 0) || !(H > 0)) return null;
  const rects = [];
  if (isShapeStyle(st)) rects.push(shapeRect(st, W, H));
  else {
    const cells = computeCells(st, W, H, { gap: opts.gap });
    cells.forEach((c, i) => {
      if (!(c.w > 0 && c.h > 0)) return;
      const rot = st.cells[i] && isNum(st.cells[i].rotate) ? st.cells[i].rotate : 0;
      rects.push(rotatedBounds(c, rot));
    });
  }
  for (const r of Array.isArray(opts.extra) ? opts.extra : []) {
    if (r && isNum(r.x) && isNum(r.y) && isNum(r.w) && isNum(r.h) && r.w >= 0 && r.h >= 0) rects.push(r);
  }
  if (!rects.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Escala (>= 1) desde el centro del lienzo con la que `bounds` toca el borde dejando `edge` (fracción del lado menor). */
export function maxScale(bounds, W, H, edge = EDGE) {
  if (!bounds || !(W > 0) || !(H > 0) || !(bounds.w > 0) || !(bounds.h > 0)) return 1;
  const e = (isNum(edge) && edge >= 0 ? edge : EDGE) * Math.min(W, H);
  const cx = W / 2, cy = H / 2;
  let s = MAX_FACTOR;
  const side = (far, center, limit) => { // far: coordenada del borde del contenido; limit: borde del lienzo con margen
    const d = far - center;
    if (d > 1e-9) s = Math.min(s, Math.abs(limit - center) / d);
  };
  side(bounds.x + bounds.w, cx, W - e); side(cx * 2 - bounds.x, cx, W - e);
  side(bounds.y + bounds.h, cy, H - e); side(cy * 2 - bounds.y, cy, H - e);
  return Math.max(1, s);
}

/** Escala que se dibuja: 1 con t = 0 (como siempre) y maxS con t = 1 (sin margen). */
export function collageFactor(t, maxS) {
  const m = isNum(maxS) && maxS > 1 ? maxS : 1;
  return 1 + clamp01(t) * (m - 1);
}

/** Celdas llevadas a la escala s desde el centro del lienzo (las que no son rects se conservan tal cual). */
export function scaledCells(cells, W, H, s) {
  if (!Array.isArray(cells) || !(isNum(s) && s > 0) || s === 1) return cells;
  const cx = W / 2, cy = H / 2;
  return cells.map((c) => (c ? { ...c, x: cx + (c.x - cx) * s, y: cy + (c.y - cy) * s, w: c.w * s, h: c.h * s } : c));
}

/** Punto del lienzo (donde toca el dedo) al espacio del contenido sin escalar. */
export function toContentPoint(p, W, H, s) {
  if (!(isNum(s) && s > 0) || s === 1) return p;
  const cx = W / 2, cy = H / 2;
  return { ...p, x: cx + (p.x - cx) / s, y: cy + (p.y - cy) / s };
}
