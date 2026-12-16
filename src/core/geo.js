// Geometría pura de las siluetas de países (sin DOM). Las formas viven en src/data/countries.js.
import { COUNTRIES } from '../data/countries.js';

/** lon/lat -> [x, y] normalizado 0..1 en la caja del país (misma transformación que scripts/build-countries.mjs). */
export function project(shapeId, lon, lat) {
  const p = COUNTRIES[shapeId].proj;
  if (p.can && lat < 30 && lon < -12) {
    const ins = COUNTRIES[shapeId].inset;
    return [(lon - p.can.lon0) * p.can.cc * p.can.s / p.W + ins.x + p.can.p / p.W, (p.can.lat1 - lat) * p.can.s / p.H + ins.y + p.can.p / p.H];
  }
  return [(lon - p.lon0) * p.c / p.W, (p.lat1 - lat) / p.H];
}

const cache = new WeakMap();
/** Cajas por anillo, calculadas una sola vez por forma. */
function boxes(shape) {
  let b = cache.get(shape);
  if (!b) {
    b = shape.rings.map((r) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return [x0, y0, x1, y1];
    });
    cache.set(shape, b);
  }
  return b;
}

/** Regla par-impar sobre todos los anillos. (x, y) en 0..1. */
export function pointInShape(shape, x, y) {
  const bb = boxes(shape);
  let inside = false;
  for (let k = 0; k < shape.rings.length; k++) {
    const b = bb[k];
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
    const r = shape.rings[k];
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const yi = r[i][1], yj = r[j][1];
      if ((yi > y) !== (yj > y) && x < ((r[j][0] - r[i][0]) * (y - yi)) / (yj - yi) + r[i][0]) inside = !inside;
    }
  }
  return inside;
}

/** Área de la silueta como fracción de su caja (suma de anillos, par-impar aproximado por valor absoluto). */
export function shapeArea(shape) {
  let a = 0;
  for (const r of shape.rings) {
    let s = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += Math.abs(s) / 2;
  }
  return a;
}

/** Mayor caja con el aspecto de la forma que cabe centrada en `box`. */
export function fitShape(shape, box) {
  let w = box.w, h = w / shape.aspect;
  if (h > box.h) { h = box.h; w = h * shape.aspect; }
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Anillos en píxeles dentro de `rect` ({x,y,w,h}). */
export function shapePath(shape, rect) {
  return shape.rings.map((r) => r.map(([x, y]) => [rect.x + x * rect.w, rect.y + y * rect.h]));
}
