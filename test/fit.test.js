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
