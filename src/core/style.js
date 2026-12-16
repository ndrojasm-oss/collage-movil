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
export const FRAME_STYLES = ['polaroid', 'solid'];
export const FRAME_PAD_MAX = 0.2;  // fracción del lado menor de la celda
export const FRAME_CHIN_MAX = 0.6; // barbilla (franja de abajo) en fracción del lado menor de la celda
const LAYOUT_KEYS = ['box', 'cells', 'decor'];
const isPlain = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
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
      if (d && typeof d === 'object' && d.type === 'text' && 'inFrame' in d && typeof d.inFrame !== 'boolean') {
        errors.push(`decor ${i}: inFrame debe ser true o false`);
      }
      if (d && typeof d === 'object' && d.type === 'text' && 'maxW' in d && !(isNum(d.maxW) && d.maxW > 0 && d.maxW <= 1)) {
        errors.push(`decor ${i}: maxW debe estar entre 0 y 1`);
      }
      if (d && typeof d === 'object' && d.type === 'frame') {
        if (!FRAME_STYLES.includes(d.style)) errors.push(`decor ${i}: el marco debe ser polaroid o solid`);
        if ('pad' in d && !(isNum(d.pad) && d.pad >= 0 && d.pad <= FRAME_PAD_MAX)) errors.push(`decor ${i}: pad debe estar entre 0 y ${FRAME_PAD_MAX}`);
        if ('chin' in d && !(isNum(d.chin) && d.chin >= 0 && d.chin <= FRAME_CHIN_MAX)) errors.push(`decor ${i}: chin debe estar entre 0 y ${FRAME_CHIN_MAX}`);
      }
    });
  }
  if ('layouts' in style && 'slides' in style) errors.push('un carrusel no admite layouts (sus celdas son de la franja entera)');
  else if ('layouts' in style) errors.push(...layoutErrors(style));
  const hasShape = 'shape' in style;
  if (hasShape && 'slides' in style) errors.push('un carrusel no admite shape (los mapas solo son collages)');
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

// layouts: { '9:16': { box?, cells?, decor? }, ... } cambia la caja del mapa (solo en mapas), las celdas (mismo
// número, solo sin mapa) o la decoración en un formato concreto. Cada disposición se valida como el estilo entero.
function layoutErrors(style) {
  const L = style.layouts;
  if (!isPlain(L)) return ['layouts debe ser un objeto por formato'];
  const errors = [];
  const formats = Array.isArray(style.formats) ? style.formats : [];
  for (const [f, o] of Object.entries(L)) {
    if (!formats.includes(f)) { errors.push(`layouts: ${f} no es uno de los formatos del estilo`); continue; }
    if (!isPlain(o) || !Object.keys(o).every((k) => LAYOUT_KEYS.includes(k))) {
      errors.push(`layouts ${f}: solo admite box, cells y decor`); continue;
    }
    if ('box' in o && !('shape' in style)) errors.push(`layouts ${f}: box solo en estilos de país`);
    if ('cells' in o && 'shape' in style) errors.push(`layouts ${f}: un estilo de país no lleva celdas`);
    if ('cells' in o && (!Array.isArray(o.cells) || !Array.isArray(style.cells) || o.cells.length !== style.cells.length)) {
      errors.push(`layouts ${f}: cells debe tener tantas celdas como el estilo`); continue;
    }
    const { layouts, ...rest } = style;
    const merged = { ...rest, ...('cells' in o ? { cells: o.cells } : {}), ...('decor' in o ? { decor: o.decor } : {}) };
    if ('box' in o && isPlain(style.shape)) merged.shape = { ...style.shape, box: o.box };
    for (const e of validateStyle(merged).errors) errors.push(`layouts ${f}: ${e}`);
  }
  return errors;
}

// Estilo tal como se dibuja en un lienzo W x H: con layouts, el del formato del estilo de aspecto más parecido
// (el marco al exportar estrecha algo el lienzo interior, por eso no se exige el aspecto exacto). Sin layouts,
// el mismo estilo. El resultado se guarda para devolver siempre el mismo objeto (las cachés van por identidad).
const atCache = new WeakMap();
export function styleAt(style, W, H) {
  if (!style || !isPlain(style.layouts) || !(W > 0) || !(H > 0)) return style;
  const formats = Array.isArray(style.formats) ? style.formats : [];
  let best = null, dist = Infinity;
  for (const f of formats) {
    const [a, b] = f.split(':').map(Number);
    const d = Math.abs(Math.log(W / H) - Math.log(a / b));
    if (d < dist) { dist = d; best = f; }
  }
  const o = best && style.layouts[best];
  if (!isPlain(o)) return style;
  let per = atCache.get(style);
  if (!per) { per = new Map(); atCache.set(style, per); }
  let out = per.get(best);
  if (!out) {
    out = { ...style };
    if (Array.isArray(o.cells)) out.cells = o.cells;
    if (Array.isArray(o.decor)) out.decor = o.decor;
    if (isPlain(o.box) && isPlain(style.shape)) out.shape = { ...style.shape, box: o.box };
    per.set(best, out);
  }
  return out;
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
