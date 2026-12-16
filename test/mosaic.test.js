import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES } from '../src/data/countries.js';
import { pointInShape, fitShape } from '../src/core/geo.js';
import {
  mosaicCells, layoutCells, pieceCount, styleCapacity, isShapeStyle, shapeRect,
  MOSAIC_MAX, MOSAIC_PLACEHOLDERS, MIN_COVER,
} from '../src/core/mosaic.js';

const BOX = { x: 0.08, y: 0.06, w: 0.84, h: 0.74 };
const W = 1080, H = 1920;
const none = new Set();

// Fracción de la pieza dentro de la silueta, con muestreo denso independiente del cálculo interno.
function cover(shape, rect, c, k = 24) {
  let inside = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      const u = (c.x + ((i + 0.5) / k) * c.w - rect.x) / rect.w;
      const v = (c.y + ((j + 0.5) / k) * c.h - rect.y) / rect.h;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && pointInShape(shape, u, v)) inside++;
    }
  }
  return inside / (k * k);
}
const pxBox = (b) => ({ x: b.x * W, y: b.y * H, w: b.w * W, h: b.h * H });

for (const id of ['colombia', 'espana']) {
  const shape = COUNTRIES[id];
  const rect = fitShape(shape, pxBox(BOX));

  test(`mosaicCells da exactamente n piezas para n = 1, 7, 40 y 100 en ${id}`, () => {
    for (const n of [1, 7, 40, 100]) {
      const cells = mosaicCells(shape, BOX, n, none, W, H);
      assert.equal(cells.length, n, `n = ${n}`);
      for (const c of cells) {
        assert.ok(c.w > 0 && c.h > 0 && c.clip === true);
        assert.ok([c.x, c.y, c.w, c.h].every(Number.isFinite));
      }
    }
  });

  test(`ninguna pieza tiene menos del 35 % dentro de la silueta (${id})`, () => {
    for (const n of [1, 7, 40, 100]) {
      for (const c of mosaicCells(shape, BOX, n, none, W, H)) {
        // margen pequeño: el cálculo interno usa una rejilla fina, aquí se muestrea por puntos
        assert.ok(cover(shape, rect, c) >= MIN_COVER - 0.04, `n = ${n}: ${cover(shape, rect, c)}`);
      }
    }
  });

  test(`las piezas no se solapan (${id}, 100 fotos con 3 destacadas)`, () => {
    const cells = mosaicCells(shape, BOX, 100, new Set([0, 10, 50]), W, H);
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const a = cells[i], b = cells[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(ox <= 1e-6 || oy <= 1e-6, `${i} y ${j} se solapan`);
      }
    }
  });

  test(`una destacada ocupa el área de 4 casillas (${id})`, () => {
    for (const n of [7, 40, 100]) {
      const cells = mosaicCells(shape, BOX, n, new Set([2]), W, H);
      assert.equal(cells.length, n);
      const single = cells[0];
      const big = cells[2];
      assert.ok(Math.abs(big.w - 2 * single.w) < 1e-6 && Math.abs(big.h - 2 * single.h) < 1e-6, `n = ${n}`);
      assert.ok(cover(shape, rect, big) >= MIN_COVER - 0.04);
    }
  });
}

test('mosaicCells es determinista y acepta el id del país', () => {
  const a = mosaicCells(COUNTRIES.espana, BOX, 40, new Set([1, 5]), W, H);
  const b = mosaicCells('espana', { ...BOX }, 40, new Set([5, 1]), W, H);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test('destacadas fuera de rango se ignoran y nunca hay más de 10', () => {
  const cells = mosaicCells('colombia', BOX, 30, new Set([40, -1, 2.5]), W, H);
  assert.equal(cells.length, 30);
  assert.ok(cells.every((c) => Math.abs(c.w - cells[0].w) < 1e-6));
  const many = new Set(Array.from({ length: 15 }, (_, i) => i));
  const big = mosaicCells('colombia', BOX, 40, many, W, H);
  const sizes = big.map((c) => Math.round(c.w));
  const max = Math.max(...sizes), min = Math.min(...sizes);
  assert.equal(sizes.filter((s) => s === max).length, 10);
  assert.ok(max > min);
});

test('n fuera de 1..100 se limita', () => {
  assert.equal(mosaicCells('colombia', BOX, 0, none, W, H).length, 1);
  assert.equal(mosaicCells('colombia', BOX, 250, none, W, H).length, MOSAIC_MAX);
});

const PAIS = {
  id: 'pais-prueba', name: 'País', version: 1, formats: ['9:16'], background: '#EFEBE4', cells: [],
  shape: { country: 'colombia', box: BOX },
};
const GRID = { id: 'g', name: 'g', version: 1, formats: ['1:1'], background: '#111', cells: [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }] };

test('isShapeStyle, styleCapacity y pieceCount', () => {
  assert.equal(isShapeStyle(PAIS), true);
  assert.equal(isShapeStyle(GRID), false);
  assert.equal(styleCapacity(PAIS), 100);
  assert.equal(styleCapacity(GRID), 2);
  assert.equal(pieceCount(PAIS, 0), MOSAIC_PLACEHOLDERS);
  assert.equal(MOSAIC_PLACEHOLDERS, 12);
  assert.equal(pieceCount(PAIS, 33), 33);
  assert.equal(pieceCount(PAIS, 140), 100);
  assert.equal(pieceCount(GRID, 7), 2);
});

test('layoutCells usa computeCells en estilos normales y el mosaico (con hueco) en los de país', () => {
  const g = layoutCells(GRID, 1000, 1000, { gap: 20 });
  assert.equal(g.length, 2);
  assert.equal(g[0].w, 490);
  const raw = mosaicCells('colombia', BOX, 12, none, W, H);
  const m = layoutCells(PAIS, W, H, { gap: 10, count: 12 });
  assert.equal(m.length, 12);
  assert.ok(Math.abs(m[0].x - (raw[0].x + 5)) < 1e-6 && Math.abs(m[0].w - (raw[0].w - 10)) < 1e-6);
  const r = shapeRect(PAIS, W, H);
  assert.ok(r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0);
});

test('100 piezas se calculan rápido y la segunda vez sale de la caché', () => {
  const t0 = performance.now();
  mosaicCells('espana', { x: 0.1, y: 0.1, w: 0.8, h: 0.6 }, 100, new Set([3, 4]), 777, 999);
  const t1 = performance.now();
  const again = mosaicCells('espana', { x: 0.1, y: 0.1, w: 0.8, h: 0.6 }, 100, new Set([4, 3]), 777, 999);
  const t2 = performance.now();
  assert.ok(t1 - t0 < 400, `primera: ${t1 - t0} ms`);
  assert.ok(t2 - t1 < 5, `caché: ${t2 - t1} ms`);
  assert.equal(again.length, 100);
});
