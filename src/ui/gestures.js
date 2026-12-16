// Ayudas puras para los gestos táctiles del paso 3 (sin DOM).
import { clampView, fitCover, coverPlacement, viewFromCentre, normalizeRotate, MIN_ZOOM, MAX_ZOOM } from '../core/fit.js';

export const LONG_PRESS_MS = 400;
export const MOVE_TOLERANCE_PX = 8;
// Mapas: mantener pulsada una pieza ~450 ms y soltar sin moverla marca o desmarca la foto como destacada;
// si el dedo se mueve más de 10 px tras la pulsación larga, pasa a arrastrar para intercambiar (como en el resto).
export const FEATURE_PRESS_MS = 450;
export const FEATURE_MOVE_PX = 10;
// Dos dedos: el giro solo empieza cuando el ángulo entre ellos cambia al menos esto (un pellizco no tiembla).
export const ROTATE_DEADZONE_DEG = 3;

const fin = (n, d = 0) => (Number.isFinite(n) ? n : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const validIndex = (arr, i) => Array.isArray(arr) && Number.isInteger(i) && i >= 0 && i < arr.length;

/** Índice de la celda que contiene (x, y), o -1. */
export function hitCell(cells, x, y) {
  if (!Array.isArray(cells) || !Number.isFinite(x) || !Number.isFinite(y)) return -1;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c && x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return i;
  }
  return -1;
}

/** Copia del array con i y j intercambiadas; sin cambios si algún índice no es válido. */
export function swapPhotos(photos, i, j) {
  const out = Array.isArray(photos) ? photos.slice() : [];
  if (i === j || !validIndex(out, i) || !validIndex(out, j)) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Lleva la foto `from` a la posición `to`; si `to` cae más allá de la última
 *  foto (celda vacía), va al final. Siempre devuelve una copia sin huecos. */
export function movePhoto(photos, from, to) {
  const out = Array.isArray(photos) ? photos.slice() : [];
  if (!validIndex(out, from) || !Number.isInteger(to) || to < 0) return out;
  const [p] = out.splice(from, 1);
  out.splice(Math.min(to, out.length), 0, p);
  return out;
}

/** Copia con la vista de la foto `i` sustituida; sin cambios si el índice no existe. */
export function setPhotoView(photos, i, view) {
  const out = Array.isArray(photos) ? photos.slice() : [];
  if (!validIndex(out, i)) return out;
  const v = { zoom: view.zoom, panX: view.panX, panY: view.panY };
  const rotate = normalizeRotate(view.rotate);
  if (rotate) v.rotate = rotate;
  out[i] = { ...out[i], view: v };
  return out;
}

/** Zoom multiplicado por scaleDelta (1..4) y pan sumado (-1..1). Siempre válido para fitCover. */
export function applyPinch(view, scaleDelta, panDelta) {
  const v = clampView(view);
  const s = Number.isFinite(scaleDelta) && scaleDelta > 0 ? scaleDelta : 1;
  const d = panDelta || {};
  const out = {
    zoom: clamp(v.zoom * s, MIN_ZOOM, MAX_ZOOM),
    panX: clamp(v.panX + fin(d.x), -1, 1),
    panY: clamp(v.panY + fin(d.y), -1, 1),
  };
  if (v.rotate) out.rotate = v.rotate;
  return out;
}

/** Zoom con ancla: el punto de la foto bajo `anchor` (fracción 0..1 de la celda) no se mueve. */
export function zoomAround(imgW, imgH, cell, view, scaleDelta, anchor) {
  return pinchRotate(imgW, imgH, cell, view, scaleDelta, 0, anchor);
}

// Sin giro: el cálculo de siempre sobre el recorte de origen.
function zoomAroundFlat(imgW, imgH, cell, view, scaleDelta, anchor) {
  const v0 = clampView(view);
  const next = applyPinch(v0, scaleDelta, { x: 0, y: 0 });
  const a = fitCover(imgW, imgH, cell, v0);
  const ax = clamp(fin(anchor && anchor.x, 0.5), 0, 1);
  const ay = clamp(fin(anchor && anchor.y, 0.5), 0, 1);
  const b = fitCover(imgW, imgH, cell, next);
  const marginX = imgW - b.sw, marginY = imgH - b.sh;
  const sx = a.sx + ax * a.sw - ax * b.sw;
  const sy = a.sy + ay * a.sh - ay * b.sh;
  return {
    zoom: next.zoom,
    panX: marginX > 1e-9 ? clamp(sx / (marginX / 2) - 1, -1, 1) : 0,
    panY: marginY > 1e-9 ? clamp(sy / (marginY / 2) - 1, -1, 1) : 0,
  };
}

// Punto de la foto (px desde su centro) bajo el punto p de la celda (px desde su centro).
function imagePointAt(pl, p) {
  const c = Math.cos(-pl.rad), s = Math.sin(-pl.rad);
  return { x: pl.cx + (c * p.x - s * p.y) / pl.scale, y: pl.cy + (s * p.x + c * p.y) / pl.scale };
}

/**
 * Dos dedos sobre una foto: zoom por scaleDelta y giro de deltaDeg grados a la vez, con el punto de la foto bajo
 * `anchor` (fracción 0..1 de la celda) fijo. El zoom sube solo lo necesario para que la foto girada cubra el hueco.
 */
export function pinchRotate(imgW, imgH, cell, view, scaleDelta, deltaDeg, anchor) {
  const turn = Number.isFinite(deltaDeg) ? deltaDeg : 0;
  const cw = fin(cell && cell.w), ch = fin(cell && cell.h);
  const v0 = clampView(view, imgW, imgH, cw, ch);
  if (!v0.rotate && !turn) return zoomAroundFlat(imgW, imgH, cell, view, scaleDelta, anchor);
  if (!(imgW > 0 && imgH > 0 && cw > 0 && ch > 0)) return clampView({ ...v0, rotate: (v0.rotate || 0) + turn });
  const s = Number.isFinite(scaleDelta) && scaleDelta > 0 ? scaleDelta : 1;
  const a = {
    x: (clamp(fin(anchor && anchor.x, 0.5), 0, 1) - 0.5) * cw,
    y: (clamp(fin(anchor && anchor.y, 0.5), 0, 1) - 0.5) * ch,
  };
  const q = imagePointAt(coverPlacement(imgW, imgH, cell, v0), a);
  const next = clampView({ zoom: v0.zoom * s, panX: 0, panY: 0, rotate: (v0.rotate || 0) + turn }, imgW, imgH, cw, ch);
  const pl = coverPlacement(imgW, imgH, cell, next);
  const u = imagePointAt({ ...pl, cx: 0, cy: 0 }, a); // desplazamiento del ancla en px de foto
  return viewFromCentre(imgW, imgH, cell, next.zoom, next.rotate, q.x - u.x, q.y - u.y);
}

/** Cambio de ángulo (grados, −180..180) del segmento a0-b0 al segmento a1-b1. */
export function angleDelta(a0, b0, a1, b1) {
  const t0 = Math.atan2(b0.y - a0.y, b0.x - a0.x);
  const t1 = Math.atan2(b1.y - a1.y, b1.x - a1.x);
  return normalizeRotate(((t1 - t0) * 180) / Math.PI);
}

/** Variación de pan para que la foto siga al dedo: dx, dy en píxeles de la celda. */
export function panDeltaForDrag(imgW, imgH, cell, view, dx, dy) {
  if (view && normalizeRotate(view.rotate)) return panDeltaRotated(imgW, imgH, cell, view, dx, dy);
  const r = fitCover(imgW, imgH, cell, view);
  const marginX = fin(imgW) - r.sw, marginY = fin(imgH) - r.sh;
  const cw = fin(cell && cell.w), ch = fin(cell && cell.h);
  if (!(cw > 0 && ch > 0)) return { x: 0, y: 0 };
  return {
    x: marginX > 1e-9 ? (-fin(dx) * (r.sw / cw) * 2) / marginX : 0,
    y: marginY > 1e-9 ? (-fin(dy) * (r.sh / ch) * 2) / marginY : 0,
  };
}

// Con giro: el dedo se mueve en la celda; el centro de la celda recorre la foto en sentido contrario, girado.
function panDeltaRotated(imgW, imgH, cell, view, dx, dy) {
  const cw = fin(cell && cell.w), ch = fin(cell && cell.h);
  if (!(imgW > 0 && imgH > 0 && cw > 0 && ch > 0)) return { x: 0, y: 0 };
  const pl = coverPlacement(imgW, imgH, cell, view);
  const u = imagePointAt({ ...pl, cx: 0, cy: 0 }, { x: fin(dx), y: fin(dy) });
  const mx = imgW / 2 - pl.hx, my = imgH / 2 - pl.hy;
  return { x: mx > 1e-9 ? -u.x / mx : 0, y: my > 1e-9 ? -u.y / my : 0 };
}

/** Posición del puntero en píxeles CSS a píxeles del lienzo. */
export function clientToCanvas(rect, canvasW, canvasH, clientX, clientY) {
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) * canvasW) / rect.width,
    y: ((clientY - rect.top) * canvasH) / rect.height,
  };
}

/** ¿El movimiento supera la tolerancia de pulsación larga? */
export function exceedsTolerance(x0, y0, x1, y1, tol = MOVE_TOLERANCE_PX) {
  return Math.hypot(x1 - x0, y1 - y0) >= tol;
}
