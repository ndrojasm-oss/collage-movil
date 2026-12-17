// Dibujo de elementos decorativos. Los packs no son de confianza: todo valor
// se valida y lo desconocido o malformado se ignora en silencio.
import { mapRect, isIdentity } from '../core/zoomfit.js';
import { FONT_TITLE, FONT_BODY, fontFamily, fontById, isFontId } from '../core/fonts.js';
export { FONT_TITLE, FONT_BODY };

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const isObj = (d) => d !== null && typeof d === 'object' && !Array.isArray(d);
const color = (c, def) => (typeof c === 'string' && c.length <= 64 ? c : def);

export function decorList(style) {
  return Array.isArray(style && style.decor) ? style.decor.filter(isObj) : [];
}

/** Marco de cada celda (se pinta antes de la foto, dentro de su transformación). pad y chin: fracción del lado menor. */
const frac = (v, def, max) => (isNum(v) && v >= 0 && v <= max ? v : def);
function frameInsets(d, cell) {
  const side = Math.min(cell.w, cell.h);
  const polaroid = d.style === 'polaroid';
  const pad = side * frac(d.pad, polaroid ? 0.04 : 0.03, 0.2);
  // Polaroid sin chin: la franja de abajo de siempre (3,2 veces el borde en total).
  const chin = isNum(d.chin) ? side * frac(d.chin, 0, 0.6) : polaroid ? pad * 2.2 : 0;
  return { side, polaroid, pad, chin };
}
// ref + xf (tamaño del collage): el marco se mide en la celda SIN escalar y se lleva por el mismo mapa afín que la celda,
// igual que lo planea el tamaño (core/zoomfit.js); así no se pasa del área prevista cuando sx y sy son distintos.
export function drawFrame(ctx, d, cell, ref, xf) {
  if (d.style !== 'polaroid' && d.style !== 'solid') return;
  const { side, polaroid, pad, chin } = frameInsets(d, cell);
  const box = ref && xf && !isIdentity(xf) ? mapRect(frameRect(d, ref), xf)
    : { x: cell.x - pad, y: cell.y - pad, w: cell.w + pad * 2, h: cell.h + pad + chin };
  ctx.save();
  ctx.shadowColor = polaroid ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = Math.max(pad, side * 0.02) * 1.5;
  ctx.shadowOffsetY = Math.max(pad, side * 0.02) * 0.4;
  ctx.fillStyle = color(d.color, polaroid ? '#FAF8F4' : '#000000');
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}

/** Decoración global posterior a las fotos: text, rule, perforations. */
const SLOTS = ['title', 'subtitle', 'caption'];
const ALIGNS = ['left', 'center', 'right'];

/** ¿Tiene el estilo una ranura de pie utilizable? Si no, se usa la de por defecto. */
export function hasCaptionSlot(list) {
  return list.some((d) => d.type === 'text' && d.slot === 'caption' && isNum(d.x) && isNum(d.y));
}

/** Ranura de pie por defecto: discreta, abajo a la izquierda; el color se elige según el fondo. */
export function defaultCaptionSlot(background) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(background));
  const n = m ? parseInt(m[1], 16) : 0x1f1f1f;
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return { type: 'text', slot: 'caption', x: 0.05, y: 0.968, size: 0.018, font: 'sans', align: 'left',
    color: lum > 0.5 ? '#5A5750' : '#C9C4B8' };
}

// Texto de una ranura ya resuelto: cadena, anclaje, tamaño (encogido para caber) y letra. null si no se dibuja.
// drawDecor y decorBox usan esta misma medida, así que el tamaño del collage cuenta el texto tal como se pinta.
function textLayout(ctx, d, W, text, fonts) {
  const str = SLOTS.includes(d.slot) ? text && text[d.slot] : null;
  if (typeof str !== 'string' || !str || !isNum(d.x) || !isNum(d.y)) return null;
  const size = isNum(d.size) && d.size > 0 && d.size < 1 ? d.size : 0.04;
  const align = ALIGNS.includes(d.align) ? d.align : 'left';
  // La letra elegida por el usuario manda sobre la del estilo; una desconocida se ignora.
  const chosen = fonts && isFontId(fonts[d.slot]) ? fonts[d.slot] : isFontId(d.font) ? d.font : null;
  const family = chosen ? fontFamily(chosen) : d.font === 'sans' ? FONT_BODY : FONT_TITLE;
  const lf = fontById(chosen);
  const weight = lf ? `${lf.style === 'italic' ? 'italic ' : ''}${lf.weight} `
    : d.slot === 'title' && d.font !== 'sans' ? '600 ' : '';
  const x = d.x * W;
  // Ningún texto se sale del lienzo: si es más ancho que el espacio, se encoge.
  let room = (align === 'left' ? W - x : align === 'right' ? x : Math.min(x, W - x) * 2) - W * 0.02;
  // maxW (fracción del ancho): el texto cabe en su sitio aunque el lienzo sea más ancho (franja de un marco, polaroid).
  if (isNum(d.maxW) && d.maxW > 0 && d.maxW <= 1) room = Math.min(room, d.maxW * W);
  let px = Math.round(size * W);
  ctx.font = `${weight}${px}px ${family}`;
  let width = 0;
  if (typeof ctx.measureText === 'function') {
    width = ctx.measureText(str).width;
    if (room > 0 && Number.isFinite(width) && width > room) {
      px = Math.max(6, Math.floor((px * room) / width));
      ctx.font = `${weight}${px}px ${family}`;
      width = ctx.measureText(str).width;
    }
  }
  return { str, x, px, align, width: Number.isFinite(width) ? width : 0, font: ctx.font };
}

/** Rect {x,y,w,h} (px del lienzo) que ocupa un texto de la decoración tal como se dibuja; null si no se dibuja. */
export function decorBox(ctx, d, W, H, text, fonts) {
  if (!d || d.type !== 'text') return null;
  ctx.save();
  ctx.textBaseline = 'top';
  const t = textLayout(ctx, d, W, text, fonts);
  ctx.restore();
  if (!t) return null;
  const x0 = t.align === 'left' ? t.x : t.align === 'right' ? t.x - t.width : t.x - t.width / 2;
  return { x: x0, y: d.y * H, w: t.width, h: t.px * 1.2 };
}

/** Rect que cubre el marco de una celda (el mismo que dibuja drawFrame, sin la sombra). */
export function frameRect(d, cell) {
  if (!d || (d.style !== 'polaroid' && d.style !== 'solid')) return null;
  const { pad, chin } = frameInsets(d, cell);
  return { x: cell.x - pad, y: cell.y - pad, w: cell.w + pad * 2, h: cell.h + pad + chin };
}

/** Banda lateral de las perforaciones (fracción 0..1 del ancho, desde cada borde): hasta dónde llegan los agujeros. */
export function perforationBand(d) {
  if (!d || d.type !== 'perforations' || !['left', 'right', 'both'].includes(d.side)) return 0;
  return 0.012 + 0.022;
}

/** Decoración que se mueve con las fotos (tamaño del collage): posición por el mapa afín; el texto crece por el menor factor. */
export function mapDecor(d, xf, W, H) {
  if (!d || !xf) return d;
  const f = Math.min(xf.sx, xf.sy);
  if (d.type === 'text') {
    if (!isNum(d.x) || !isNum(d.y)) return d;
    const size = isNum(d.size) && d.size > 0 && d.size < 1 ? d.size : 0.04;
    const out = { ...d, x: (xf.sx * d.x * W + xf.tx) / W, y: (xf.sy * d.y * H + xf.ty) / H, size: Math.min(0.99, size * f) };
    if (isNum(d.maxW) && d.maxW > 0 && d.maxW <= 1) out.maxW = Math.min(1, d.maxW * xf.sx);
    return out;
  }
  if (d.type === 'rule' && isNum(d.x) && isNum(d.y) && isNum(d.w)) {
    return { ...d, x: (xf.sx * d.x * W + xf.tx) / W, y: (xf.sy * d.y * H + xf.ty) / H, w: d.w * xf.sx };
  }
  return d;
}

/** Decoración global posterior a las fotos: text, rule, perforations. */
export function drawDecor(ctx, d, W, H, text, fonts) {
  if (d.type === 'text') {
    ctx.save();
    ctx.fillStyle = color(d.color, '#F2EFE8');
    ctx.textBaseline = 'top';
    const t = textLayout(ctx, d, W, text, fonts);
    if (t) {
      ctx.textAlign = t.align;
      ctx.font = t.font;
      ctx.fillText(t.str, t.x, d.y * H);
    }
    ctx.restore();
  } else if (d.type === 'rule') {
    if (!isNum(d.x) || !isNum(d.y) || !isNum(d.w) || d.w <= 0) return;
    ctx.save();
    ctx.fillStyle = color(d.color, '#C8793C');
    ctx.fillRect(d.x * W, d.y * H, d.w * W, Math.max(2, W * 0.002));
    ctx.restore();
  } else if (d.type === 'perforations') {
    const sides = d.side === 'both' ? [0, 1] : d.side === 'left' ? [0] : d.side === 'right' ? [1] : [];
    if (!sides.length) return;
    const hole = W * 0.022, step = hole * 2.2, m = W * 0.012;
    ctx.save();
    ctx.fillStyle = color(d.color, '#F2EFE8');
    for (const s of sides) {
      const x = s === 0 ? m : W - m - hole;
      for (let y = step / 2; y < H - hole; y += step) {
        ctx.fillRect(x, y, hole, hole * 1.3);
      }
    }
    ctx.restore();
  }
}
