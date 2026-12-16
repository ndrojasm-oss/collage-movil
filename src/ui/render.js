// Dibujo del collage en un contexto 2D (vista previa y exportación).
//
// Esquema de style.decor (array opcional; los packs no son de confianza, así que
// lo desconocido o malformado se ignora sin error). Coordenadas relativas 0..1
// del lienzo; "size" es fracción del ANCHO del lienzo.
//   { type: 'text', slot: 'title'|'subtitle'|'caption', x, y, size?, color?, font?: 'serif'|'sans', align?: 'left'|'center'|'right' }
//       Solo se dibuja si opts.text[slot] tiene texto. x es el punto de anclaje según align.
//       La ranura 'caption' es el pie opcional (fecha y lugar): cada estilo define la suya con su
//       propia fuente, tamaño, alineación, posición y color; solo se dibuja si opts.caption tiene
//       texto. Un estilo sin ranura caption válida usa una por defecto discreta abajo a la izquierda.
//       Con opts.palette el color del pie es el de texto sugerido, como en el resto de ranuras.
//   { type: 'rule', x, y, w, color? }                     línea fina horizontal
//   { type: 'perforations', side: 'left'|'right'|'both', color? }   estilo tira de película
//   { type: 'frame', style: 'polaroid', color? }          marco blanco bajo cada celda
// Celdas con "rotate" (grados) se dibujan giradas sobre su centro.
//
// opts.fonts = { title?, subtitle? }: id de FONTS elegido por el usuario para esa ranura (manda sobre la letra del estilo).
// opts = { width, height, gap, radius (px), background, palette? {frame, text}, filter, text?, caption? (cadena ya formateada), preview?, createCanvas? }
// opts.filter = { id, intensity 0..1 } (una cadena antigua 'calido' equivale a intensidad 1).
// El filtro se aplica UNA vez al collage completo (fondo, fotos y decoración): se
// dibuja todo sin filtro en un lienzo intermedio (opts.createCanvas(w, h), por
// defecto OffscreenCanvas o <canvas>) y se copia al destino con ctx.filter. Así la
// vista previa y la exportación dan el mismo resultado y ctx.filter nunca se
// asigna por foto. Los marcadores solo de vista previa (celdas vacías y sus marcos)
// se dibujan DESPUÉS, sin filtro, para que no se tiñan.
// Una celda vacía solo muestra un marcador sutil si opts.preview; nunca al exportar.
import { computeCells } from '../core/style.js';
import { fitCover } from '../core/fit.js';
import { filterCss } from '../core/filters.js';
import { decorList, drawFrame, drawDecor, hasCaptionSlot, defaultCaptionSlot } from './decor.js';

// Paleta automática: el texto y los marcos toman los colores propuestos; el resto de la decoración no cambia.
function recolor(list, palette) {
  if (!palette) return list;
  return list.map((d) => {
    if (d.type === 'text' && palette.text) return { ...d, color: palette.text };
    if ((d.type === 'frame' || d.type === 'perforations') && palette.frame) return { ...d, color: palette.frame };
    return d;
  });
}

function roundedPath(ctx, c, r) {
  const rad = Math.max(0, Math.min(r, c.w / 2, c.h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(c.x, c.y, c.w, c.h, rad);
    return;
  }
  ctx.moveTo(c.x + rad, c.y);
  ctx.arcTo(c.x + c.w, c.y, c.x + c.w, c.y + c.h, rad);
  ctx.arcTo(c.x + c.w, c.y + c.h, c.x, c.y + c.h, rad);
  ctx.arcTo(c.x, c.y + c.h, c.x, c.y, rad);
  ctx.arcTo(c.x, c.y, c.x + c.w, c.y, rad);
  ctx.closePath();
}

function normalizeFilter(f) {
  if (typeof f === 'string') return { id: f, intensity: 1 };
  if (f && typeof f === 'object') return { id: f.id, intensity: f.intensity };
  return { id: 'ninguno', intensity: 1 };
}

function defaultCreateCanvas(w, h) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// part: 'all' (todo, sin filtro), 'content' (fondo, fotos y decoración) o
// 'markers' (solo marcadores de vista previa de las celdas vacías).
function drawLayer(ctx, style, photos, opts, part) {
  const { width: W, height: H } = opts;
  const radius = Number.isFinite(opts.radius) ? opts.radius : 0;
  const caption = typeof opts.caption === 'string' ? opts.caption.trim() : '';
  const text = caption ? { ...opts.text, caption } : { ...opts.text, caption: '' };
  const list = decorList(style);
  if (caption && !hasCaptionSlot(list)) list.push(defaultCaptionSlot(opts.background || style.background));
  const decor = recolor(list, opts.palette);
  const frames = decor.filter((d) => d.type === 'frame');
  const content = part !== 'markers';
  const markers = part !== 'content' && !!opts.preview;

  ctx.save();
  if (content) {
    ctx.fillStyle = opts.background || style.background || '#1F1F1F';
    ctx.fillRect(0, 0, W, H);
  }

  const cells = computeCells(style, W, H, { gap: opts.gap });
  cells.forEach((cell, i) => {
    const photo = Array.isArray(photos) ? photos[i] : null;
    const filled = !!(photo && photo.bitmap);
    if (filled ? !content : !markers) return;
    const rot = style.cells[i] && Number.isFinite(style.cells[i].rotate) ? style.cells[i].rotate : 0;
    ctx.save();
    if (rot) {
      const cx = cell.x + cell.w / 2, cy = cell.y + cell.h / 2;
      ctx.translate(cx, cy); ctx.rotate((rot * Math.PI) / 180); ctx.translate(-cx, -cy);
    }
    if (filled || opts.preview) frames.forEach((d) => drawFrame(ctx, d, cell));
    roundedPath(ctx, cell, radius);
    if (filled) {
      ctx.clip();
      const s = fitCover(photo.width, photo.height, cell, photo.view);
      ctx.drawImage(photo.bitmap, s.sx, s.sy, s.sw, s.sh, cell.x, cell.y, cell.w, cell.h);
    } else {
      ctx.fillStyle = 'rgba(128,128,128,0.18)';
      ctx.fill();
    }
    ctx.restore();
  });

  if (content) decor.forEach((d) => drawDecor(ctx, d, W, H, text, opts.fonts));
  ctx.restore();
}

export function renderCollage(ctx, style, photos, opts) {
  opts = opts || {};
  const { id, intensity } = normalizeFilter(opts.filter);
  const css = filterCss(id, intensity);
  if (css === 'none') {
    drawLayer(ctx, style, photos, opts, 'all');
    return;
  }

  let layer = null;
  try {
    layer = (opts.createCanvas || defaultCreateCanvas)(opts.width, opts.height);
  } catch { layer = null; }
  const lctx = layer && layer.getContext && layer.getContext('2d');
  if (!lctx) { // sin lienzo intermedio: mejor el collage sin filtro que ninguno
    drawLayer(ctx, style, photos, opts, 'all');
    return;
  }

  drawLayer(lctx, style, photos, opts, 'content');
  ctx.save();
  ctx.filter = css;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  if (opts.preview) drawLayer(ctx, style, photos, opts, 'markers');
  layer.width = 0; // libera la memoria del lienzo intermedio cuanto antes
}
