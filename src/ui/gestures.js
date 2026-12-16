// Ayudas puras para los gestos táctiles del paso 3 (sin DOM).
import { clampView, fitCover, MIN_ZOOM, MAX_ZOOM } from '../core/fit.js';

export const LONG_PRESS_MS = 400;
export const MOVE_TOLERANCE_PX = 8;
// Mapas: mantener pulsada una pieza ~450 ms y soltar sin moverla marca o desmarca la foto como destacada;
// si el dedo se mueve más de 10 px tras la pulsación larga, pasa a arrastrar para intercambiar (como en el resto).
export const FEATURE_PRESS_MS = 450;
export const FEATURE_MOVE_PX = 10;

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
  out[i] = { ...out[i], view: { zoom: view.zoom, panX: view.panX, panY: view.panY } };
  return out;
}

/** Zoom multiplicado por scaleDelta (1..4) y pan sumado (-1..1). Siempre válido para fitCover. */
export function applyPinch(view, scaleDelta, panDelta) {
  const v = clampView(view);
  const s = Number.isFinite(scaleDelta) && scaleDelta > 0 ? scaleDelta : 1;
  const d = panDelta || {};
  return {
    zoom: clamp(v.zoom * s, MIN_ZOOM, MAX_ZOOM),
    panX: clamp(v.panX + fin(d.x), -1, 1),
    panY: clamp(v.panY + fin(d.y), -1, 1),
  };
}

/** Zoom con ancla: el punto de la foto bajo `anchor` (fracción 0..1 de la celda) no se mueve. */
export function zoomAround(imgW, imgH, cell, view, scaleDelta, anchor) {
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

/** Variación de pan para que la foto siga al dedo: dx, dy en píxeles de la celda. */
export function panDeltaForDrag(imgW, imgH, cell, view, dx, dy) {
  const r = fitCover(imgW, imgH, cell, view);
  const marginX = fin(imgW) - r.sw, marginY = fin(imgH) - r.sh;
  const cw = fin(cell && cell.w), ch = fin(cell && cell.h);
  if (!(cw > 0 && ch > 0)) return { x: 0, y: 0 };
  return {
    x: marginX > 1e-9 ? (-fin(dx) * (r.sw / cw) * 2) / marginX : 0,
    y: marginY > 1e-9 ? (-fin(dy) * (r.sh / ch) * 2) / marginY : 0,
  };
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
