const EPS = 1e-6;
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

export function validateStyle(style) {
  const errors = [];
  if (!style || typeof style !== 'object' || Array.isArray(style)) {
    return { ok: false, errors: ['el estilo debe ser un objeto'] };
  }
  if (typeof style.id !== 'string' || !style.id) errors.push('falta id');
  if (typeof style.name !== 'string' || !style.name) errors.push('falta name');
  if (!isNum(style.version)) errors.push('falta version numérica');
  if ('slides' in style && !(Number.isInteger(style.slides) && style.slides >= 2 && style.slides <= 4)) {
    errors.push('slides debe ser un entero entre 2 y 4');
  }
  if (!Array.isArray(style.cells) || style.cells.length < 1) {
    errors.push('se necesita al menos 1 celda');
  } else {
    style.cells.forEach((c, i) => {
      if (!c || typeof c !== 'object' || ![c.x, c.y, c.w, c.h].every(isNum)) {
        errors.push(`celda ${i}: x, y, w, h deben ser números`);
        return;
      }
      if (c.w <= 0 || c.h <= 0) errors.push(`celda ${i}: w y h deben ser > 0`);
      if (c.x < 0 || c.y < 0 || c.x + c.w > 1 + EPS || c.y + c.h > 1 + EPS) {
        errors.push(`celda ${i}: fuera de 0..1`);
      }
    });
  }
  return { ok: errors.length === 0, errors };
}

// Convierte celdas relativas en rects en píxeles. El gap se resta por mitades
// en cada borde interior (los que no tocan el borde del lienzo).
export function computeCells(style, canvasW, canvasH, opts = {}) {
  const half = (opts.gap || 0) / 2;
  return style.cells.map((c) => {
    const l = c.x * canvasW, t = c.y * canvasH;
    const r = (c.x + c.w) * canvasW, b = (c.y + c.h) * canvasH;
    const x0 = c.x > EPS ? l + half : l;
    const y0 = c.y > EPS ? t + half : t;
    const x1 = c.x + c.w < 1 - EPS ? r - half : r;
    const y1 = c.y + c.h < 1 - EPS ? b - half : b;
    return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
  });
}
