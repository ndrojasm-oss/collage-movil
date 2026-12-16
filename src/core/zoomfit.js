// Tamaño del collage: geometría pura (sin DOM). El control "Tamaño" (0..1) lleva la caja de las fotos P (celdas, marcos y
// la decoración que se superpone a ellas) hacia el área libre F del lienzo (el lienzo menos un margen y menos las franjas de la
// decoración que queda FUERA de las fotos: títulos, pie, perforaciones, líneas). Esa decoración exterior no se mueve.
// El mapa es afín (x' = sx*x + tx, y' = sy*y + ty): puede estirar un poco P porque cada foto se recoloca en su celda en modo
// cover; los mapas solo escalan por igual (la silueta mantiene su proporción). Todo (dibujo, gestos, arrastre) usa
// scaledCells / mapRect con ese mismo mapa.
export const EDGE = 0.015;        // margen al borde del lienzo: fracción del lado menor
export const MAX_ASPECT = 1.15;   // cuánto puede cambiar la proporción de P (≤ 15 %)
export const IDENTITY = Object.freeze({ sx: 1, sy: 1, tx: 0, ty: 0 });
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp01 = (v) => (isNum(v) ? Math.min(1, Math.max(0, v)) : 0);
const EPS = 1e-6;

export const isIdentity = (xf) => !xf || (xf.sx === 1 && xf.sy === 1 && xf.tx === 0 && xf.ty === 0);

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

const okRect = (r) => r && isNum(r.x) && isNum(r.y) && isNum(r.w) && isNum(r.h) && r.w >= 0 && r.h >= 0;
/** Caja que contiene todos los rects válidos; null si no hay ninguno. */
export function unionRects(rects) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of Array.isArray(rects) ? rects : []) {
    if (!okRect(r)) continue;
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
  }
  return x0 <= x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
const overlaps = (a, b) => a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;

/**
 * Plan del tamaño. rects: rects de las fotos (con giro y marcos ya incluidos). decor: lista alineada con la decoración del
 * estilo; cada entrada es null o { rects: [...] } (lo que ocupa). Devuelve { xf, inside: Set de índices de decor }:
 * "inside" es la decoración que se superpone a las fotos y se mueve con ellas; el resto queda fija y recorta el área libre.
 * Con t = 0 el mapa es exactamente la identidad. uniform: escala igual en x e y (mapas).
 */
export function planScene({ W, H, t, rects, decor = [], uniform = false, edge = EDGE, maxAspect = MAX_ASPECT, fits }) {
  const none = { xf: IDENTITY, inside: new Set() };
  const tt = clamp01(t);
  if (!(tt > 0) || !(W > 0) || !(H > 0)) return none;
  const P0 = unionRects(rects);
  if (!P0 || !(P0.w > 0) || !(P0.h > 0)) return none;
  const inside = new Set();
  let P = P0;
  decor.forEach((d, i) => {
    const rs = d && Array.isArray(d.rects) ? d.rects.filter(okRect) : [];
    if (rs.some((r) => overlaps(r, P0))) { inside.add(i); P = unionRects([P, ...rs]); }
  });
  const e = edge * Math.min(W, H);
  const F = { x0: e, y0: e, x1: W - e, y1: H - e };
  const keep = 1.5 * e; // hueco que se respeta entre las fotos y una franja de decoración
  decor.forEach((d, i) => {
    if (!d || inside.has(i)) return;
    for (const r of Array.isArray(d.rects) ? d.rects.filter(okRect) : []) {
      if (r.y + r.h <= P.y + EPS) F.y0 = Math.max(F.y0, r.y + r.h + Math.min(P.y - (r.y + r.h), keep));
      else if (r.y >= P.y + P.h - EPS) F.y1 = Math.min(F.y1, r.y - Math.min(r.y - (P.y + P.h), keep));
      else if (r.x + r.w <= P.x + EPS) F.x0 = Math.max(F.x0, r.x + r.w + Math.min(P.x - (r.x + r.w), keep));
      else if (r.x >= P.x + P.w - EPS) F.x1 = Math.min(F.x1, r.x - Math.min(r.x - (P.x + P.w), keep));
    }
  });
  // Nunca se encoge: el área libre contiene siempre a P.
  F.x0 = Math.min(F.x0, P.x); F.y0 = Math.min(F.y0, P.y); F.x1 = Math.max(F.x1, P.x + P.w); F.y1 = Math.max(F.y1, P.y + P.h);
  const fw = F.x1 - F.x0, fh = F.y1 - F.y0;
  let tw, th;
  if (uniform) {
    const s = Math.max(1, Math.min(fw / P.w, fh / P.h));
    tw = P.w * s; th = P.h * s;
  } else {
    const a = P.w / P.h;
    tw = fw; th = fh;
    if (tw / th > a * maxAspect) tw = th * a * maxAspect;
    else if (tw / th < a / maxAspect) th = (tw * maxAspect) / a;
    tw = Math.min(fw, Math.max(tw, P.w)); th = Math.min(fh, Math.max(th, P.h));
  }
  const T = { x0: F.x0 + (fw - tw) / 2, y0: F.y0 + (fh - th) / 2 };
  T.x1 = T.x0 + tw; T.y1 = T.y0 + th;
  const lerp = (a, b) => a + tt * (b - a);
  const x0 = lerp(P.x, T.x0), x1 = lerp(P.x + P.w, T.x1), y0 = lerp(P.y, T.y0), y1 = lerp(P.y + P.h, T.y1);
  const sx = (x1 - x0) / P.w, sy = (y1 - y0) / P.h;
  const plan = { xf: { sx, sy, tx: x0 - sx * P.x, ty: y0 - sy * P.y }, inside };
  // fits(xf): comprobación con la geometría real dibujada (giros y marcos). Si no cabe, se baja t hasta que quepa.
  if (typeof fits === 'function' && !fits(plan.xf)) {
    let lo = 0, hi = tt;
    for (let k = 0; k < 12; k++) {
      const mid = (lo + hi) / 2;
      if (fits(planScene({ W, H, t: mid, rects, decor, uniform, edge, maxAspect }).xf)) lo = mid; else hi = mid;
    }
    const safe = planScene({ W, H, t: lo, rects, decor, uniform, edge, maxAspect });
    return { xf: safe.xf, inside };
  }
  return plan;
}

/** Rect llevado por el mapa afín. */
export function mapRect(r, xf) {
  if (isIdentity(xf) || !r) return r;
  return { ...r, x: xf.sx * r.x + xf.tx, y: xf.sy * r.y + xf.ty, w: r.w * xf.sx, h: r.h * xf.sy };
}

/** Celdas llevadas por el mapa (lo que se ve y lo que tocan los dedos). Con la identidad devuelve la misma lista. */
export function scaledCells(cells, xf) {
  if (!Array.isArray(cells) || isIdentity(xf)) return cells;
  return cells.map((c) => (c ? mapRect(c, xf) : c));
}
