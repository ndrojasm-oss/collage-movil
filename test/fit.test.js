import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitCover, clampView } from '../src/core/fit.js';

const cell = { x: 0, y: 0, w: 100, h: 100 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test('zoom 1 y pan 0 centra y cubre la celda', () => {
  const r = fitCover(400, 200, cell, { zoom: 1, panX: 0, panY: 0 });
  near(r.sw, 200); near(r.sh, 200); near(r.sx, 100); near(r.sy, 0);
});

test('clampView no permite que la foto deje bordes vacíos', () => {
  const v = clampView({ zoom: 99, panX: 5, panY: -5 }, 400, 200, cell);
  assert.equal(v.zoom, 4); assert.equal(v.panX, 1); assert.equal(v.panY, -1);
  const w = clampView({ zoom: 0.2, panX: 0, panY: 0 }, 400, 200, cell);
  assert.equal(w.zoom, 1);
  const r = fitCover(400, 200, cell, { zoom: 4, panX: 1, panY: 1 });
  assert.ok(r.sx >= 0 && r.sy >= 0 && r.sx + r.sw <= 400 && r.sy + r.sh <= 200);
  near(r.sx + r.sw, 400);
});

test('foto panorámica en celda cuadrada recorta los lados', () => {
  const r = fitCover(1000, 250, cell, { zoom: 1, panX: -1, panY: 0 });
  near(r.sh, 250); near(r.sw, 250); near(r.sx, 0);
});

test('entradas degeneradas no producen NaN', () => {
  for (const [w, h, c] of [[0, 0, cell], [400, 200, { x: 0, y: 0, w: 0, h: 0 }], [400, 0, cell]]) {
    const r = fitCover(w, h, c, undefined);
    for (const k of ['sx', 'sy', 'sw', 'sh']) assert.ok(Number.isFinite(r[k]), k);
  }
  const v = clampView({ zoom: NaN, panX: NaN, panY: undefined }, 0, 0, { w: 0, h: 0 });
  assert.deepEqual(v, { zoom: 1, panX: 0, panY: 0 });
});

/* ---------- Giro de la foto dentro de su hueco ---------- */
import { minCoverZoom, coverPlacement, normalizeRotate } from '../src/core/fit.js';

// Punto de la foto (px desde la esquina superior izquierda) que cae en el punto p de la celda (px desde su centro).
function toImage(pl, imgW, imgH, p) {
  const c = Math.cos(-pl.rad), s = Math.sin(-pl.rad);
  return {
    x: imgW / 2 + pl.cx + (c * p.x - s * p.y) / pl.scale,
    y: imgH / 2 + pl.cy + (s * p.x + c * p.y) / pl.scale,
  };
}
function cornersInside(imgW, imgH, cell, view) {
  const pl = coverPlacement(imgW, imgH, cell, view);
  const eps = 1e-6 * Math.max(imgW, imgH);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([sx, sy]) => {
    const q = toImage(pl, imgW, imgH, { x: sx * cell.w / 2, y: sy * cell.h / 2 });
    return q.x >= -eps && q.x <= imgW + eps && q.y >= -eps && q.y <= imgH + eps;
  });
}

test('minCoverZoom a 0° es 1', () => {
  assert.equal(minCoverZoom(400, 200, 100, 100, 0), 1);
  assert.equal(minCoverZoom(300, 900, 60, 600, 0), 1);
  assert.equal(minCoverZoom(400, 200, 100, 100, undefined), 1);
  near(minCoverZoom(400, 200, 100, 100, 180), 1);
});

test('minCoverZoom a 45° en hueco alargado cubre las cuatro esquinas (comprobado con puntos)', () => {
  const cell = { x: 0, y: 0, w: 60, h: 600 }; // muy alto y estrecho, foto vertical
  const z = minCoverZoom(300, 900, cell.w, cell.h, 45);
  assert.ok(z > 1, `a 45° hace falta más zoom: ${z}`);
  for (const panX of [-1, -0.5, 0, 0.5, 1]) for (const panY of [-1, 0, 1]) {
    assert.ok(cornersInside(300, 900, cell, { zoom: z, panX, panY, rotate: 45 }), `pan ${panX},${panY}`);
  }
  // es el mínimo: un poco menos ya deja una esquina fuera (con la vista centrada)
  const pl = coverPlacement(300, 900, cell, { zoom: 1, panX: 0, panY: 0, rotate: 0 });
  const k = pl.scale * z * 0.98;
  const c = Math.cos(-Math.PI / 4), s = Math.sin(-Math.PI / 4);
  const out = [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([sx, sy]) => {
    const px = sx * 30, py = sy * 300;
    const x = (c * px - s * py) / k, y = (s * px + c * py) / k;
    return Math.abs(x) > 150 || Math.abs(y) > 450;
  });
  assert.ok(out);
});

test('clampView nunca deja ver bordes con giro', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const cellsT = [{ w: 60, h: 600 }, { w: 600, h: 60 }, { w: 100, h: 100 }, { w: 300, h: 200 }];
  const imgs = [[400, 300], [300, 900], [1000, 250], [500, 500]];
  for (let n = 0; n < 400; n++) {
    const cell = cellsT[n % cellsT.length];
    const [iw, ih] = imgs[Math.floor(n / 4) % imgs.length];
    const raw = { zoom: rnd() * 6, panX: rnd() * 6 - 3, panY: rnd() * 6 - 3, rotate: rnd() * 800 - 400 };
    const v = clampView(raw, iw, ih, cell.w, cell.h);
    assert.ok(v.rotate === undefined || (v.rotate >= -180 && v.rotate <= 180), `rotate ${v.rotate}`);
    assert.ok(v.zoom >= minCoverZoom(iw, ih, cell.w, cell.h, v.rotate) - 1e-9);
    assert.ok(cornersInside(iw, ih, cell, raw), `${iw}x${ih} en ${cell.w}x${cell.h} ${JSON.stringify(raw)}`);
    assert.ok(cornersInside(iw, ih, cell, v));
  }
  // también con la celda como objeto (firma antigua)
  const v = clampView({ zoom: 1, panX: 0, panY: 0, rotate: 45 }, 300, 900, { w: 60, h: 600 });
  near(v.zoom, minCoverZoom(300, 900, 60, 600, 45));
  // si girada ya cubre con menos zoom, el zoom no baja de 1
  assert.ok(minCoverZoom(400, 300, 60, 600, 45) < 1);
  assert.equal(clampView({ zoom: 1, rotate: 45 }, 400, 300, 60, 600).zoom, 1);
});

test('normalizeRotate deja el giro entre −180 y 180 y omite el 0', () => {
  assert.equal(normalizeRotate(190), -170);
  assert.equal(normalizeRotate(-190), 170);
  assert.equal(normalizeRotate(540), 180);
  assert.equal(normalizeRotate(NaN), 0);
  assert.equal(normalizeRotate(undefined), 0);
  assert.deepEqual(clampView({ zoom: 2, panX: 0, panY: 0, rotate: 0 }), { zoom: 2, panX: 0, panY: 0 });
  assert.deepEqual(clampView({ zoom: 2, panX: 0, panY: 0, rotate: 360 }), { zoom: 2, panX: 0, panY: 0 });
  assert.deepEqual(clampView({ zoom: 2, panX: 0, panY: 0, rotate: 12 }), { zoom: 2, panX: 0, panY: 0, rotate: 12 });
});

test('sin giro, coverPlacement coincide con el recorte de fitCover', () => {
  const cell = { x: 0, y: 0, w: 120, h: 80 };
  const view = { zoom: 1.7, panX: 0.4, panY: -0.6 };
  const r = fitCover(800, 600, cell, view);
  const pl = coverPlacement(800, 600, cell, view);
  near(pl.rad, 0);
  near(pl.scale, cell.w / r.sw);
  near(800 / 2 + pl.cx, r.sx + r.sw / 2);
  near(600 / 2 + pl.cy, r.sy + r.sh / 2);
  // fitCover ignora el giro: el recorte es el mismo con o sin rotate
  assert.deepEqual(fitCover(800, 600, cell, { ...view, rotate: 0 }), r);
});
