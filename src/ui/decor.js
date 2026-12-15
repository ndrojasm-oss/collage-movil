// Dibujo de elementos decorativos. Los packs no son de confianza: todo valor
// se valida y lo desconocido o malformado se ignora en silencio.
export const FONT_TITLE = "'Fraunces', Georgia, serif";
export const FONT_BODY = "'Inter', system-ui, sans-serif";

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const isObj = (d) => d !== null && typeof d === 'object' && !Array.isArray(d);
const color = (c, def) => (typeof c === 'string' && c.length <= 64 ? c : def);

export function decorList(style) {
  return Array.isArray(style && style.decor) ? style.decor.filter(isObj) : [];
}

/** Marco de cada celda (se pinta antes de la foto, dentro de su transformación). */
export function drawFrame(ctx, d, cell) {
  if (d.style !== 'polaroid') return;
  const pad = Math.min(cell.w, cell.h) * 0.04;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = pad * 1.5;
  ctx.shadowOffsetY = pad * 0.4;
  ctx.fillStyle = color(d.color, '#FAF8F4');
  ctx.fillRect(cell.x - pad, cell.y - pad, cell.w + pad * 2, cell.h + pad * 3.2);
  ctx.restore();
}

/** Decoración global posterior a las fotos: text, rule, perforations. */
export function drawDecor(ctx, d, W, H, text) {
  if (d.type === 'text') {
    const str = d.slot === 'title' || d.slot === 'subtitle' ? text && text[d.slot] : null;
    if (typeof str !== 'string' || !str || !isNum(d.x) || !isNum(d.y)) return;
    const size = isNum(d.size) && d.size > 0 && d.size < 1 ? d.size : 0.04;
    ctx.save();
    ctx.fillStyle = color(d.color, '#F2EFE8');
    ctx.font = `${d.slot === 'title' && d.font !== 'sans' ? '600 ' : ''}${Math.round(size * W)}px ${d.font === 'sans' ? FONT_BODY : FONT_TITLE}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(str, d.x * W, d.y * H);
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
