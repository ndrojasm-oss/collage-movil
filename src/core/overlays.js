// Sellos: imágenes (normalmente PNG con transparencia) que se colocan encima del collage.
// Lógica pura y sin DOM. Overlay = { id, bitmap, width, height, x, y, scale, opacity }:
// x, y = centro relativo 0..1 del lienzo; scale = ancho relativo al lienzo (0.05..1); opacity 0.1..1.
// Los sellos nunca cuentan como fotos: viven en state.overlays, aparte de state.photos.
import { downscaleSize } from './photos.js';

export const MAX_OVERLAYS = 3;
export const OVERLAY_MAX_SIDE = 1024;
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 1;
export const MIN_OPACITY = 0.1;
export const MSG_MAX_OVERLAYS = 'Ya hay 3 imágenes encima. Quita una para añadir otra.';

const fin = (n, d) => (typeof n === 'number' && Number.isFinite(n) ? n : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const clampScale = (v) => clamp(fin(v, 0.35), MIN_SCALE, MAX_SCALE);
export const clampOpacity = (v) => clamp(fin(v, 1), MIN_OPACITY, 1);
export const clampUnit = (v, d = 0.5) => clamp(fin(v, d), 0, 1);

/** Sello nuevo con sus valores recortados a rango. src = { id, bitmap, width, height }. */
export function newOverlay(src, pos = {}) {
  return {
    id: src.id, bitmap: src.bitmap, width: src.width, height: src.height,
    x: clampUnit(pos.x), y: clampUnit(pos.y), scale: clampScale(pos.scale), opacity: clampOpacity(pos.opacity),
  };
}

const list = (state) => (Array.isArray(state && state.overlays) ? state.overlays : []);
const patch = (state, id, fn) => {
  const l = list(state);
  const i = l.findIndex((o) => o.id === id);
  if (i < 0) return state;
  const out = l.slice();
  out[i] = fn(l[i]);
  return { ...state, overlays: out };
};

/** { state, rejected, message }: el cuarto sello se rechaza con un mensaje y el estado no cambia. */
export function addOverlay(state, overlay) {
  const l = list(state);
  if (l.length >= MAX_OVERLAYS) return { state, rejected: true, message: MSG_MAX_OVERLAYS };
  return { state: { ...state, overlays: [...l, overlay] }, rejected: false, message: '' };
}
/** Desplaza el centro (dx, dy son fracciones del lienzo). */
export function moveOverlay(state, id, dx, dy) {
  return patch(state, id, (o) => ({ ...o, x: clampUnit(o.x + fin(dx, 0)), y: clampUnit(o.y + fin(dy, 0)) }));
}
/** Multiplica el tamaño por `factor`. */
export function scaleOverlay(state, id, factor) {
  const f = typeof factor === 'number' && factor > 0 && Number.isFinite(factor) ? factor : 1;
  return patch(state, id, (o) => ({ ...o, scale: clampScale(o.scale * f) }));
}
export function setOverlayOpacity(state, id, opacity) {
  return patch(state, id, (o) => ({ ...o, opacity: clampOpacity(opacity) }));
}
export function removeOverlay(state, id) {
  const l = list(state);
  return l.some((o) => o.id === id) ? { ...state, overlays: l.filter((o) => o.id !== id) } : state;
}

/** Rectángulo del sello en píxeles del lienzo W x H: { x, y, w, h } (esquina superior izquierda). */
export function overlayRect(o, W, H) {
  const w = o.scale * W;
  const h = w * (o.height / o.width);
  return { x: o.x * W - w / 2, y: o.y * H - h / 2, w, h };
}
/** Índice del sello bajo (px, py), el de más arriba primero (el último de la lista); -1 si ninguno. `pad` ensancha el área táctil. */
export function hitOverlay(overlays, px, py, W, H, pad = 0) {
  if (!Array.isArray(overlays) || !Number.isFinite(px) || !Number.isFinite(py)) return -1;
  for (let i = overlays.length - 1; i >= 0; i--) {
    const o = overlays[i];
    if (!o || !(o.width > 0) || !(o.height > 0)) continue;
    const r = overlayRect(o, W, H);
    if (px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad) return i;
  }
  return -1;
}

/**
 * Abre una imagen conservando el canal alfa (PNG/WebP) y la reduce a 1024 px de lado mayor.
 * Devuelve { bitmap, width, height }; si no se puede abrir, lanza un Error en español.
 */
export async function loadOverlay(file, maxSide = OVERLAY_MAX_SIDE) {
  const fail = () => new Error(`No se pudo abrir la imagen: ${file && file.name ? file.name : 'sin nombre'}`);
  let full;
  try { full = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw fail(); }
  const { width, height } = full;
  if (!(width > 0 && height > 0)) { full.close?.(); throw fail(); }
  const { w, h } = downscaleSize(width, height, maxSide);
  if (w === width && h === height) return { bitmap: full, width, height };
  full.close?.();
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    return { bitmap, width: bitmap.width, height: bitmap.height };
  } catch { throw fail(); }
}
