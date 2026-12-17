// Vista de "Ampliar" (sin DOM): zoom y desplazamiento de la pantalla sobre el collage. Es solo de interfaz: no se guarda
// ni cambia el collage. Coordenadas: pantalla S {w,h} (px del lienzo de pantalla), collage ajustado C {w,h} (px lógicos del
// collage al ajustarlo a la pantalla; con zoom 1 y sin desplazamiento está centrado). pan = desplazamiento del centro del
// collage respecto al centro de la pantalla, en px de pantalla.
export const VIEW_MIN_ZOOM = 1;
export const VIEW_MAX_ZOOM = 4;
export const VIEW_FIT = Object.freeze({ zoom: 1, panX: 0, panY: 0 });
export const DOUBLE_TAP_MS = 320;
export const DOUBLE_TAP_PX = 32;

const fin = (n, d = 0) => (Number.isFinite(n) ? n : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fit = () => ({ zoom: 1, panX: 0, panY: 0 });

// Si el collage ampliado es mayor que la pantalla en un eje, el desplazamiento no puede dejar hueco; si es menor, va centrado.
const limit = (size, screen, zoom) => Math.max(0, (size * zoom - screen) / 2);

/** Vista válida: zoom 1..4 y desplazamiento que deja el lienzo cubriendo la pantalla (o centrado). */
export function clampViewport(view, S, C) {
  const zoom = clamp(fin(view && view.zoom, 1), VIEW_MIN_ZOOM, VIEW_MAX_ZOOM);
  const lx = limit(fin(C && C.w), fin(S && S.w), zoom), ly = limit(fin(C && C.h), fin(S && S.h), zoom);
  const px = fin(view && view.panX), py = fin(view && view.panY);
  return { zoom, panX: clamp(px, -lx, lx), panY: clamp(py, -ly, ly) };
}

/** Punto de pantalla -> punto del collage (px lógicos). */
export function toCollagePoint(view, S, C, x, y) {
  const v = view || VIEW_FIT;
  return {
    x: (x - S.w / 2 - fin(v.panX)) / fin(v.zoom, 1) + C.w / 2,
    y: (y - S.h / 2 - fin(v.panY)) / fin(v.zoom, 1) + C.h / 2,
  };
}

/** Punto del collage -> punto de pantalla. */
export function fromCollagePoint(view, S, C, x, y) {
  const v = view || VIEW_FIT;
  return {
    x: (x - C.w / 2) * fin(v.zoom, 1) + S.w / 2 + fin(v.panX),
    y: (y - C.h / 2) * fin(v.zoom, 1) + S.h / 2 + fin(v.panY),
  };
}

/** Matriz [a,b,c,d,e,f] (la de ctx.setTransform) que lleva el collage a la pantalla. */
export function viewMatrix(view, S, C) {
  const z = fin(view && view.zoom, 1);
  const o = fromCollagePoint(view, S, C, 0, 0);
  return [z, 0, 0, z, o.x, o.y];
}

/** Pellizco de vista: multiplica el zoom por `scale` dejando bajo los dedos (`from` -> `to`) el mismo punto del collage. */
export function zoomPanView(view, S, C, scale, from, to) {
  const v = clampViewport(view, S, C);
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const zoom = clamp(v.zoom * s, VIEW_MIN_ZOOM, VIEW_MAX_ZOOM);
  // punto del collage bajo `from` antes; tras el zoom debe quedar bajo `to`
  const q = toCollagePoint(v, S, C, fin(from && from.x), fin(from && from.y));
  const panX = fin(to && to.x) - S.w / 2 - (q.x - C.w / 2) * zoom;
  const panY = fin(to && to.y) - S.h / 2 - (q.y - C.h / 2) * zoom;
  return clampViewport({ zoom, panX, panY }, S, C);
}

/** Un dedo sobre el fondo: la vista sigue al dedo (dx, dy en px de pantalla). */
export function panView(view, S, C, dx, dy) {
  const v = clampViewport(view, S, C);
  return clampViewport({ ...v, panX: v.panX + fin(dx), panY: v.panY + fin(dy) }, S, C);
}

export const isViewFit = (view) =>
  !view || (Math.abs(fin(view.zoom, 1) - 1) < 1e-4 && Math.abs(fin(view.panX)) < 0.5 && Math.abs(fin(view.panY)) < 0.5);

/** ¿Este toque (t ms, x, y) es el segundo de un doble toque respecto al anterior? */
export function isDoubleTap(prev, cur) {
  if (!prev || !cur) return false;
  return cur.t - prev.t <= DOUBLE_TAP_MS && cur.t >= prev.t && Math.hypot(cur.x - prev.x, cur.y - prev.y) <= DOUBLE_TAP_PX;
}
