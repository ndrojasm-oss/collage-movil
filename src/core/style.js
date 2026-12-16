import { isDecorFont } from './fonts.js';
import { COUNTRIES } from '../data/countries.js';

const EPS = 1e-6;
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

export const MAX_CELLS = 24;
export const FADE_SIDES = ['bottom', 'top', 'left', 'right'];
export const BACKDROP_SOURCES = ['first', 'chosen'];
export const FADE_SIZE = { min: 0.05, max: 0.8 };
export const BACKDROP_BLUR_MAX = 40;
export const CELL_RADIUS_MAX = 200;
export const STYLE_FORMATS = ['9:16', '4:5', '1:1'];
export const SHAPE_COUNTRIES = Object.keys(COUNTRIES); // 'colombia', 'espana'
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const ID = /^[a-z0-9-]{1,40}$/;

// Los packs descargables no son de confianza: todo se comprueba antes de aceptar un estilo.
export function validateStyle(style) {
  const errors = [];
  if (!style || typeof style !== 'object' || Array.isArray(style)) {
    return { ok: false, errors: ['el estilo debe ser un objeto'] };
  }
  if (typeof style.id !== 'string' || !ID.test(style.id)) errors.push('id inválido (a-z, 0-9 y guiones, hasta 40)');
  if (typeof style.name !== 'string' || !style.name || style.name.length > 40) errors.push('name inválido (texto de 1 a 40 caracteres)');
  if (!Number.isInteger(style.version) || style.version < 1) errors.push('version debe ser un entero positivo');
  if (!Array.isArray(style.formats) || !style.formats.length || !style.formats.every((f) => STYLE_FORMATS.includes(f))) {
    errors.push('formats debe tener al menos un formato entre 9:16, 4:5 y 1:1');
  }
  if (typeof style.background !== 'string' || !HEX.test(style.background)) errors.push('background debe ser un color hexadecimal');
  if ('slides' in style && !(Number.isInteger(style.slides) && style.slides >= 2 && style.slides <= 4)) {
    errors.push('slides debe ser un entero entre 2 y 4');
  }
  if ('backdrop' in style) {
    const b = style.backdrop;
    if (!b || typeof b !== 'object' || Array.isArray(b)) errors.push('backdrop debe ser un objeto { source, blur }');
    else {
      if (!BACKDROP_SOURCES.includes(b.source)) errors.push('backdrop.source debe ser first o chosen');
      if (!(isNum(b.blur) && b.blur >= 0 && b.blur <= BACKDROP_BLUR_MAX)) errors.push(`backdrop.blur debe estar entre 0 y ${BACKDROP_BLUR_MAX}`);
    }
  }
  if ('decor' in style && !Array.isArray(style.decor)) errors.push('decor debe ser una lista');
  else if (Array.isArray(style.decor)) {
    style.decor.forEach((d, i) => {
      if (d && typeof d === 'object' && d.type === 'text' && 'font' in d && !isDecorFont(d.font)) {
        errors.push(`decor ${i}: font debe ser serif, sans o una letra incluida`);
      }
    });
  }
  const hasShape = 'shape' in style;
  if (hasShape) {
    const sh = style.shape;
    if (!sh || typeof sh !== 'object' || Array.isArray(sh)) errors.push('shape debe ser un objeto { country, box }');
    else {
      if (!SHAPE_COUNTRIES.includes(sh.country)) errors.push(`shape.country debe ser ${SHAPE_COUNTRIES.join(' o ')}`);
      const b = sh.box;
      if (!b || typeof b !== 'object' || Array.isArray(b) || ![b.x, b.y, b.w, b.h].every(isNum)
        || b.w <= 0 || b.h <= 0 || b.x < 0 || b.y < 0 || b.x + b.w > 1 + EPS || b.y + b.h > 1 + EPS) {
        errors.push('shape.box debe ser { x, y, w, h } dentro de 0..1 con w y h > 0');
      }
    }
  }
  if (hasShape) {
    // Estilo de país: las piezas se calculan del número de fotos (core/mosaic.js); no lleva celdas propias.
    if (!Array.isArray(style.cells) || style.cells.length !== 0) errors.push('un estilo con shape debe tener cells: []');
  } else if (!Array.isArray(style.cells) || style.cells.length < 1) {
    errors.push('se necesita al menos 1 celda');
  } else if (style.cells.length > MAX_CELLS) {
    errors.push(`máximo ${MAX_CELLS} celdas`);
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
      if ('rotate' in c && !(isNum(c.rotate) && c.rotate >= -45 && c.rotate <= 45)) {
        errors.push(`celda ${i}: rotate debe estar entre -45 y 45`);
      }
      if ('radius' in c && !(isNum(c.radius) && c.radius >= 0 && c.radius <= CELL_RADIUS_MAX)) {
        errors.push(`celda ${i}: radius debe estar entre 0 y ${CELL_RADIUS_MAX}`);
      }
      if ('fade' in c) {
        const f = c.fade;
        if (!f || typeof f !== 'object' || Array.isArray(f) || !FADE_SIDES.includes(f.side)
          || !(isNum(f.size) && f.size >= FADE_SIZE.min && f.size <= FADE_SIZE.max)) {
          errors.push(`celda ${i}: fade debe ser { side: bottom|top|left|right, size: ${FADE_SIZE.min} a ${FADE_SIZE.max} }`);
        }
      }
    });
  }
  return { ok: errors.length === 0, errors };
}

// Convierte celdas relativas en rects en píxeles. El gap se resta por mitades
// en cada borde interior (los que no tocan el borde del lienzo).
export function computeCells(style, canvasW, canvasH, opts = {}) {
  const gap = opts && isNum(opts.gap) ? Math.max(0, opts.gap) : 0;
  const half = gap / 2;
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
