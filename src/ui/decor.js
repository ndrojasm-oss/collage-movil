// Dibujo de elementos decorativos. Los packs no son de confianza: todo valor
// se valida y lo desconocido o malformado se ignora en silencio.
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
export function drawFrame(ctx, d, cell) {
  if (d.style !== 'polaroid' && d.style !== 'solid') return;
  const side = Math.min(cell.w, cell.h);
  const polaroid = d.style === 'polaroid';
  const pad = side * frac(d.pad, polaroid ? 0.04 : 0.03, 0.2);
  // Polaroid sin chin: la franja de abajo de siempre (3,2 veces el borde en total).
  const chin = isNum(d.chin) ? side * frac(d.chin, 0, 0.6) : polaroid ? pad * 2.2 : 0;
  ctx.save();
  ctx.shadowColor = polaroid ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = Math.max(pad, side * 0.02) * 1.5;
  ctx.shadowOffsetY = Math.max(pad, side * 0.02) * 0.4;
  ctx.fillStyle = color(d.color, polaroid ? '#FAF8F4' : '#000000');
  ctx.fillRect(cell.x - pad, cell.y - pad, cell.w + pad * 2, cell.h + pad + chin);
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

/** Decoración global posterior a las fotos: text, rule, perforations. */
export function drawDecor(ctx, d, W, H, text, fonts) {
  if (d.type === 'text') {
    const str = SLOTS.includes(d.slot) ? text && text[d.slot] : null;
    if (typeof str !== 'string' || !str || !isNum(d.x) || !isNum(d.y)) return;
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
    ctx.save();
    ctx.fillStyle = color(d.color, '#F2EFE8');
    ctx.textBaseline = 'top';
    ctx.textAlign = align;
    ctx.font = `${weight}${px}px ${family}`;
    if (typeof ctx.measureText === 'function' && room > 0) {
      const w = ctx.measureText(str).width;
      if (Number.isFinite(w) && w > room) {
        px = Math.max(6, Math.floor((px * room) / w));
        ctx.font = `${weight}${px}px ${family}`;
      }
    }
    ctx.fillText(str, x, d.y * H);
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
