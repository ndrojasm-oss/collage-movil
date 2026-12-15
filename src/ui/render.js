// Dibujo del collage en un contexto 2D (vista previa y exportación).
//
// Esquema de style.decor (array opcional; los packs no son de confianza, así que
// lo desconocido o malformado se ignora sin error). Coordenadas relativas 0..1
// del lienzo; "size" es fracción del ANCHO del lienzo.
//   { type: 'text', slot: 'title'|'subtitle', x, y, size?, color?, font?: 'serif'|'sans' }
//       Solo se dibuja si opts.text[slot] tiene texto.
//   { type: 'rule', x, y, w, color? }                     línea fina horizontal
//   { type: 'perforations', side: 'left'|'right'|'both', color? }   estilo tira de película
//   { type: 'frame', style: 'polaroid', color? }          marco blanco bajo cada celda
// Celdas con "rotate" (grados) se dibujan giradas sobre su centro.
//
// opts = { width, height, gap, radius (px), background, filter, text?, preview? }
// Una celda vacía solo muestra un marcador sutil si opts.preview; nunca al exportar.
import { computeCells } from '../core/style.js';
import { fitCover } from '../core/fit.js';
import { decorList, drawFrame, drawDecor } from './decor.js';

const FILTERS = {
  ninguno: 'none',
  calido: 'sepia(0.25) saturate(1.1)',
  mate: 'contrast(0.9) brightness(1.05) saturate(0.85)',
  bn: 'grayscale(1)',
};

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

export function renderCollage(ctx, style, photos, opts = {}) {
  const { width: W, height: H } = opts;
  const radius = Number.isFinite(opts.radius) ? opts.radius : 0;
  const decor = decorList(style);
  const frames = decor.filter((d) => d.type === 'frame');

  ctx.save();
  ctx.fillStyle = opts.background || style.background || '#1F1F1F';
  ctx.fillRect(0, 0, W, H);

  const cells = computeCells(style, W, H, { gap: opts.gap });
  cells.forEach((cell, i) => {
    const photo = Array.isArray(photos) ? photos[i] : null;
    const rot = style.cells[i] && Number.isFinite(style.cells[i].rotate) ? style.cells[i].rotate : 0;
    ctx.save();
    if (rot) {
      const cx = cell.x + cell.w / 2, cy = cell.y + cell.h / 2;
      ctx.translate(cx, cy); ctx.rotate((rot * Math.PI) / 180); ctx.translate(-cx, -cy);
    }
    const filled = !!(photo && photo.bitmap);
    if (filled || opts.preview) frames.forEach((d) => drawFrame(ctx, d, cell));
    roundedPath(ctx, cell, radius);
    if (filled) {
      ctx.clip();
      ctx.filter = FILTERS[opts.filter] || 'none';
      const s = fitCover(photo.width, photo.height, cell, photo.view);
      ctx.drawImage(photo.bitmap, s.sx, s.sy, s.sw, s.sh, cell.x, cell.y, cell.w, cell.h);
    } else if (opts.preview) {
      ctx.fillStyle = 'rgba(128,128,128,0.18)';
      ctx.fill();
    }
    ctx.restore();
  });

  decor.forEach((d) => drawDecor(ctx, d, W, H, opts.text));
  ctx.restore();
}
