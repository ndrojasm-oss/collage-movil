import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStyle, computeCells } from '../src/core/style.js';

const base = () => ({
  id: 'demo', name: 'Demo', version: 1, formats: ['1:1'], background: '#111',
  cells: [{ x: 0, y: 0, w: 1, h: 1 }],
});

test('validateStyle acepta un estilo correcto', () => {
  assert.deepEqual(validateStyle(base()), { ok: true, errors: [] });
});

test('validateStyle rechaza celdas fuera de 0..1', () => {
  const s = base();
  s.cells = [{ x: 0.5, y: 0, w: 0.8, h: 1 }];
  const r = validateStyle(s);
  assert.equal(r.ok, false);
  assert.ok(r.errors.length > 0);
  s.cells = [{ x: -0.1, y: 0, w: 0.5, h: 1 }];
  assert.equal(validateStyle(s).ok, false);
});

test('validateStyle exige id, name, version y al menos 1 celda', () => {
  for (const k of ['id', 'name', 'version']) {
    const s = base(); delete s[k];
    assert.equal(validateStyle(s).ok, false, k);
  }
  const s = base(); s.cells = [];
  assert.equal(validateStyle(s).ok, false);
  assert.equal(validateStyle(null).ok, false);
  assert.equal(validateStyle('x').ok, false);
});

const grid = () => ({
  ...base(),
  cells: [
    { x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 },
    { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
  ],
});

test('computeCells con gap 0 cubre exactamente el lienzo en una rejilla 2x2', () => {
  const r = computeCells(grid(), 1000, 800, { gap: 0 });
  assert.deepEqual(r, [
    { x: 0, y: 0, w: 500, h: 400 }, { x: 500, y: 0, w: 500, h: 400 },
    { x: 0, y: 400, w: 500, h: 400 }, { x: 500, y: 400, w: 500, h: 400 },
  ]);
});

test('computeCells con gap 20 deja 20 px entre celdas', () => {
  const r = computeCells(grid(), 1000, 800, { gap: 20 });
  assert.equal(r[1].x - (r[0].x + r[0].w), 20);
  assert.equal(r[2].y - (r[0].y + r[0].h), 20);
  // bordes exteriores intactos
  assert.equal(r[0].x, 0); assert.equal(r[0].y, 0);
  assert.equal(r[3].x + r[3].w, 1000); assert.equal(r[3].y + r[3].h, 800);
});
