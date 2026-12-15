// Encuadre "cover": recorte de origen para rellenar una celda sin huecos.
// view = { zoom (1..4), panX, panY (-1..1, fracción del margen sobrante; 0 = centrado) }

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

const num = (v, d) => (Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Normaliza la vista: zoom 1..4, pan -1..1, valores inválidos a sus defectos. */
export function clampView(view, imgW, imgH, cell) {
  const v = view || {};
  return {
    zoom: clamp(num(v.zoom, 1), MIN_ZOOM, MAX_ZOOM),
    panX: clamp(num(v.panX, 0), -1, 1),
    panY: clamp(num(v.panY, 0), -1, 1),
  };
}

/** Recorte {sx, sy, sw, sh} en píxeles de origen, con la proporción de la celda. */
export function fitCover(imgW, imgH, cell, view) {
  const v = clampView(view, imgW, imgH, cell);
  const iw = Math.max(0, num(imgW, 0));
  const ih = Math.max(0, num(imgH, 0));
  const cw = num(cell && cell.w, 0);
  const ch = num(cell && cell.h, 0);
  if (iw === 0 || ih === 0 || cw <= 0 || ch <= 0) {
    return { sx: 0, sy: 0, sw: iw, sh: ih };
  }
  const cellAspect = cw / ch;
  let sw, sh;
  if (iw / ih > cellAspect) { sh = ih; sw = ih * cellAspect; }
  else { sw = iw; sh = iw / cellAspect; }
  sw /= v.zoom; sh /= v.zoom;
  const sx = (iw - sw) / 2 * (1 + v.panX);
  const sy = (ih - sh) / 2 * (1 + v.panY);
  return { sx, sy, sw, sh };
}
