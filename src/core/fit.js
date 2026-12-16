// Encuadre "cover": la foto rellena su celda sin huecos.
// view = { zoom, panX, panY (-1..1, fracción del margen sobrante; 0 = centrado), rotate? (grados, −180..180) }
//
// Sin giro, el dibujo es un recorte de origen (fitCover), como siempre. Con giro (coverPlacement) la foto se dibuja
// girada alrededor del centro de la celda con escala s = base · zoom, donde base es la escala "cover" sin giro y zoom
// nunca baja de minCoverZoom (lo mínimo para que la foto girada cubra las cuatro esquinas de la celda). El pan es la
// fracción del margen sobrante medido en el sistema de la foto, así que con |pan| <= 1 nunca se ven bordes. A 0° ambos
// modelos coinciden exactamente.

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

const num = (v, d) => (Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Giro en grados llevado a (−180, 180] (−180 pasa a 180); lo inválido es 0. */
export function normalizeRotate(deg) {
  if (!Number.isFinite(deg)) return 0;
  let d = deg % 360;
  if (d > 180) d -= 360;
  else if (d <= -180) d += 360;
  return Object.is(d, -0) ? 0 : d;
}

// Medio ancho y medio alto (en px de celda) de la caja que contiene a la celda girada `rad` en el sistema de la foto.
function rotatedHalf(cw, ch, rad) {
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
  return { hx: (cw * c + ch * s) / 2, hy: (cw * s + ch * c) / 2 };
}
const baseScale = (iw, ih, cw, ch) => Math.max(cw / iw, ch / ih);

/** Zoom mínimo (sobre la escala cover sin giro) para que la foto girada `deg` cubra todo el hueco cw x ch. */
export function minCoverZoom(imgW, imgH, cellW, cellH, deg) {
  const iw = num(imgW, 0), ih = num(imgH, 0), cw = num(cellW, 0), ch = num(cellH, 0);
  const d = normalizeRotate(deg);
  if (!(iw > 0 && ih > 0 && cw > 0 && ch > 0) || d === 0) return 1;
  const { hx, hy } = rotatedHalf(cw, ch, (d * Math.PI) / 180);
  return Math.max((2 * hx) / iw, (2 * hy) / ih) / baseScale(iw, ih, cw, ch);
}

/**
 * Normaliza la vista: zoom 1..4, pan -1..1, giro −180..180 (se omite si es 0); valores inválidos a sus defectos.
 * Con el tamaño de la foto y del hueco (cellW, cellH o un objeto celda {w, h}), el zoom sube lo mínimo para que la
 * foto girada cubra el hueco (y el tope sube con él si hace falta).
 */
export function clampView(view, imgW, imgH, cellW, cellH) {
  const v = view || {};
  const cell = cellW && typeof cellW === 'object' ? cellW : { w: cellW, h: cellH };
  const rotate = normalizeRotate(v.rotate);
  const min = rotate ? minCoverZoom(imgW, imgH, cell.w, cell.h, rotate) : 1;
  const out = {
    zoom: clamp(num(v.zoom, 1), Math.max(MIN_ZOOM, min), Math.max(MAX_ZOOM, min)),
    panX: clamp(num(v.panX, 0), -1, 1),
    panY: clamp(num(v.panY, 0), -1, 1),
  };
  if (rotate) out.rotate = rotate;
  return out;
}

/**
 * Colocación de la foto en su celda: { scale, rad, cx, cy, hx, hy }. scale = px de celda por px de foto; rad = giro;
 * (cx, cy) = punto de la foto (px desde su centro) que cae en el centro de la celda; (hx, hy) = medio ancho y medio
 * alto, en px de foto, de la caja de la celda girada (la parte de la foto que puede verse).
 */
export function coverPlacement(imgW, imgH, cell, view) {
  const iw = Math.max(0, num(imgW, 0)), ih = Math.max(0, num(imgH, 0));
  const cw = num(cell && cell.w, 0), ch = num(cell && cell.h, 0);
  if (iw === 0 || ih === 0 || cw <= 0 || ch <= 0) return { scale: 1, rad: 0, cx: 0, cy: 0, hx: 0, hy: 0 };
  const v = clampView(view, iw, ih, cw, ch);
  const rad = ((v.rotate || 0) * Math.PI) / 180;
  const scale = baseScale(iw, ih, cw, ch) * v.zoom;
  const r = rotatedHalf(cw, ch, rad);
  const hx = r.hx / scale, hy = r.hy / scale;
  return { scale, rad, cx: v.panX * Math.max(0, iw / 2 - hx), cy: v.panY * Math.max(0, ih / 2 - hy), hx, hy };
}

/** Vista con el punto (cx, cy) de la foto (px desde su centro) en el centro de la celda, con zoom y giro dados. */
export function viewFromCentre(imgW, imgH, cell, zoom, rotate, cx, cy) {
  const base = clampView({ zoom, panX: 0, panY: 0, rotate }, imgW, imgH, cell);
  const pl = coverPlacement(imgW, imgH, cell, base);
  const mx = imgW / 2 - pl.hx, my = imgH / 2 - pl.hy;
  return {
    ...base,
    panX: mx > 1e-9 ? clamp(cx / mx, -1, 1) : 0,
    panY: my > 1e-9 ? clamp(cy / my, -1, 1) : 0,
  };
}

/** Recorte {sx, sy, sw, sh} en píxeles de origen, con la proporción de la celda (sin giro: el giro se ignora). */
export function fitCover(imgW, imgH, cell, view) {
  const v = clampView(view && view.rotate ? { ...view, rotate: 0 } : view);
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
