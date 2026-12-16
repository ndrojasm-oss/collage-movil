import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES } from '../src/data/countries.js';
import { pointInShape, fitShape } from '../src/core/geo.js';
import {
  mosaicCells, layoutCells, pieceCount, styleCapacity, isShapeStyle, shapeRect,
  MOSAIC_MAX, MOSAIC_PLACEHOLDERS, MIN_COVER, uncoveredRings,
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

// Grupos de anillos: tierra principal, islas lejanas (Baleares) y recuadro (Canarias).
function groupOf(shape, k) {
  const r = shape.rings[k];
  const cx = r.reduce((a, p) => a + p[0], 0) / r.length, cy = r.reduce((a, p) => a + p[1], 0) / r.length;
  if (shape.inset && cx >= shape.inset.x && cx <= shape.inset.x + shape.inset.w && cy >= shape.inset.y) return 'inset';
  const big = shape.rings.reduce((b, q, i) => (q.length > shape.rings[b].length ? i : b), 0);
  if (k === big) return 'main';
  const d = Math.min(...shape.rings[big].map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
  return d > 0.05 ? 'islas' : 'main';
}
// Muestreo de la silueta: puntos dentro (con su grupo) en px.
function samples(shape, rect, N = 260) {
  const pts = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N, v = (j + 0.5) / N;
      let inside = false, ring = -1;
      shape.rings.forEach((r, k) => {
        let inR = false;
        for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
          const [xa, ya] = r[a], [xb, yb] = r[b];
          if ((ya > v) !== (yb > v) && u < xa + ((v - ya) * (xb - xa)) / (yb - ya)) inR = !inR;
        }
        if (inR) { inside = !inside; ring = k; }
      });
      if (inside) pts.push({ i, j, x: rect.x + u * rect.w, y: rect.y + v * rect.h, g: groupOf(shape, ring) });
    }
  }
  return { pts, N, cellArea: (rect.w / N) * (rect.h / N) };
}
const hits = (cells, p) => cells.some((c) => p.x >= c.x && p.x < c.x + c.w && p.y >= c.y && p.y < c.y + c.h);
const cache = new Map();
const samplesFor = (id, rect) => { if (!cache.has(id)) cache.set(id, samples(COUNTRIES[id], rect)); return cache.get(id); };

for (const id of ['colombia', 'espana']) {
  const shape = COUNTRIES[id];
  const rect = fitShape(shape, pxBox(BOX));

  for (const n of [1, 7, 12, 40, 100]) {
    for (const feat of [[], [0, 5]]) {
      test(`${id}, n = ${n}, destacadas [${feat}]: n piezas sin solapes que llenan la silueta`, () => {
        const cells = mosaicCells(shape, BOX, n, new Set(feat), W, H);
        assert.equal(cells.length, n);
        for (const c of cells) assert.ok(c.w > 0 && c.h > 0 && c.clip === true && [c.x, c.y, c.w, c.h].every(Number.isFinite));
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const a = cells[i], b = cells[j];
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            assert.ok(ox <= 1e-6 || oy <= 1e-6, `${i} y ${j} se solapan`);
          }
        }
        // cobertura por grupo de anillos (los grupos que reciben piezas)
        const { pts, N, cellArea } = samplesFor(id, rect);
        const by = {};
        for (const p of pts) { const g = (by[p.g] ||= { all: 0, hit: 0 }); g.all++; if (hits(cells, p)) { g.hit++; p.h = true; } else p.h = false; }
        for (const [g, v] of Object.entries(by)) {
          const any = v.hit > 0;
          if (g === 'main' || (any && (n >= 12 || n === 1))) assert.ok(v.hit / v.all >= 0.99, `${g}: ${(100 * v.hit / v.all).toFixed(1)} %`);
          if (n >= 12) assert.ok(any, `${g} sin piezas con n = ${n}`);
        }
        // mayor trozo de silueta sin cubrir < 25 % de la pieza mediana
        const areas = cells.map((c) => c.w * c.h).sort((a, b) => a - b);
        const median = areas[Math.floor(areas.length / 2)];
        const grid = new Map(pts.filter((p) => !p.h && (p.g === 'main' || n >= 12)).map((p) => [p.j * N + p.i, p]));
        let worst = 0;
        for (const [k] of grid) {
          if (!grid.has(k)) continue;
          let size = 0; const st = [k]; grid.delete(k);
          while (st.length) {
            const q = st.pop(); size++;
            for (const d of [1, -1, N, -N]) if (grid.has(q + d)) { grid.delete(q + d); st.push(q + d); }
          }
          worst = Math.max(worst, size);
        }
        assert.ok(worst * cellArea < 0.25 * median, `hueco de ${Math.round(worst * cellArea)} px² frente a mediana ${Math.round(median)}`);
        // ninguna pieza con menos del 15 % dentro (islas lejanas: 8 %)
        for (const c of cells) {
          const inGroups = new Set(pts.filter((p) => p.x >= c.x && p.x < c.x + c.w && p.y >= c.y && p.y < c.y + c.h).map((p) => p.g));
          const min = n > 1 && !inGroups.has('main') ? 0.08 : MIN_COVER;
          assert.ok(cover(shape, rect, c) >= min - 0.02, `pieza ${JSON.stringify(c)}: ${cover(shape, rect, c)}`);
        }
        // las destacadas son las piezas grandes: 2x2 casillas
        for (const f of feat) {
          if (f >= n || n < 2) continue;
          const others = cells.filter((_, i) => !feat.includes(i));
          const minOther = Math.min(...others.map((c) => c.w * c.h));
          assert.ok(cells[f].w * cells[f].h >= 3.5 * minOther, `destacada ${f}`);
        }
      });
    }
  }
}

test('mosaicCells es determinista y acepta el id del país', () => {
  const a = mosaicCells(COUNTRIES.espana, BOX, 40, new Set([1, 5]), W, H);
  const b = mosaicCells('espana', { ...BOX }, 40, new Set([5, 1]), W, H);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test('destacadas fuera de rango se ignoran y nunca hay más de 10', () => {
  const a = mosaicCells('colombia', BOX, 30, new Set([40, -1, 2.5]), W, H);
  const b = mosaicCells('colombia', BOX, 30, new Set(), W, H);
  assert.deepEqual(a, b);
  const many = new Set(Array.from({ length: 15 }, (_, i) => i));
  const big = mosaicCells('colombia', BOX, 40, many, W, H);
  const area = big.map((c) => c.w * c.h);
  const small = Math.min(...area.slice(10));
  assert.equal(area.filter((x) => x >= 3.5 * small).length, 10, 'solo las 10 primeras son grandes');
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

test('uncoveredRings: islas sin pieza solo con pocas fotos (n de 2 a 11) y nunca en Colombia', () => {
  assert.deepEqual(uncoveredRings('colombia', 5), []);
  assert.deepEqual(uncoveredRings('espana', 1), []);
  assert.equal(uncoveredRings('espana', 5).length, 11, '4 Baleares + 7 Canarias');
  assert.deepEqual(uncoveredRings('espana', 12), []);
});

test('isShapeStyle no acepta propiedades heredadas como país', () => {
  for (const country of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
    assert.equal(isShapeStyle({ shape: { country, box: BOX }, cells: [] }), false, country);
  }
});
