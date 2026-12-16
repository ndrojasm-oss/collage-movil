import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COUNTRIES } from '../src/data/countries.js';
import { project, pointInShape, shapeArea, fitShape, shapePath } from '../src/core/geo.js';

const inside = (id, lon, lat) => {
  const [x, y] = project(id, lon, lat);
  return pointInShape(COUNTRIES[id], x, y);
};

test('Bogotá, Medellín y Cali están dentro de Colombia y Caracas fuera', () => {
  assert.ok(inside('colombia', -74.07, 4.71), 'Bogotá');
  assert.ok(inside('colombia', -75.57, 6.25), 'Medellín');
  assert.ok(inside('colombia', -76.53, 3.45), 'Cali');
  assert.ok(inside('colombia', -72.27, 11.7), 'Uribia, La Guajira');
  assert.ok(!inside('colombia', -66.9, 10.5), 'Caracas');
  assert.ok(!inside('colombia', -79.5, 8.9), 'Panamá');
});

test('Madrid y Palma están dentro de España y Lisboa fuera', () => {
  assert.ok(inside('espana', -3.7, 40.42), 'Madrid');
  assert.ok(inside('espana', 2.65, 39.57), 'Palma');
  assert.ok(inside('espana', -8.54, 42.88), 'Santiago');
  assert.ok(inside('espana', -2.1, 36.8), 'Cabo de Gata');
  assert.ok(!inside('espana', -9.14, 38.72), 'Lisboa');
  assert.ok(!inside('espana', 2.35, 48.85), 'París');
});

test('las Canarias caen dentro del recuadro y dentro de la silueta', () => {
  const s = COUNTRIES.espana;
  for (const [n, lon, lat] of [['Tenerife', -16.5, 28.3], ['Gran Canaria', -15.6, 28.0], ['Lanzarote', -13.6, 29.0]]) {
    const [x, y] = project('espana', lon, lat);
    assert.ok(x >= s.inset.x && x <= s.inset.x + s.inset.w && y >= s.inset.y && y <= s.inset.y + s.inset.h, n);
    assert.ok(pointInShape(s, x, y), n);
  }
  assert.ok(s.inset.x + s.inset.w <= 1 && s.inset.y + s.inset.h <= 1);
});

test('el recuadro no pisa la península', () => {
  const s = COUNTRIES.espana, r = s.inset;
  for (const ring of s.rings) {
    if (ring.every(([x, y]) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) continue; // Canarias
    for (const [x, y] of ring) {
      assert.ok(!(x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h), `vértice ${x},${y} dentro del recuadro`);
    }
  }
});

test('countries.js ocupa menos de 60 KB y las coordenadas están en 0..1', () => {
  const size = statSync(fileURLToPath(new URL('../src/data/countries.js', import.meta.url))).size;
  assert.ok(size < 60 * 1024, `${size} bytes`);
  for (const s of Object.values(COUNTRIES)) {
    assert.ok(s.aspect > 0.5 && s.aspect < 2.5);
    for (const ring of s.rings) for (const [x, y] of ring) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
  }
});

test('shapeArea es positiva y menor que la caja', () => {
  for (const s of Object.values(COUNTRIES)) {
    const a = shapeArea(s);
    assert.ok(a > 0.15 && a < 0.9, `${s.id} ${a}`);
  }
});

test('fitShape respeta el aspecto y cabe en la caja', () => {
  for (const s of Object.values(COUNTRIES)) {
    for (const box of [{ x: 10, y: 20, w: 400, h: 400 }, { x: 0, y: 0, w: 1000, h: 300 }, { x: 5, y: 5, w: 100, h: 900 }]) {
      const r = fitShape(s, box);
      assert.ok(Math.abs(r.w / r.h - s.aspect) < 1e-9);
      assert.ok(r.x >= box.x - 1e-9 && r.y >= box.y - 1e-9 && r.x + r.w <= box.x + box.w + 1e-9 && r.y + r.h <= box.y + box.h + 1e-9);
      assert.ok(Math.abs(r.w - box.w) < 1e-9 || Math.abs(r.h - box.h) < 1e-9);
    }
  }
});

test('shapePath devuelve anillos en píxeles', () => {
  const s = COUNTRIES.colombia;
  const rings = shapePath(s, { x: 100, y: 200, w: 300, h: 300 / s.aspect });
  assert.equal(rings.length, s.rings.length);
  const [px, py] = rings[0][0];
  assert.ok(px >= 100 && px <= 400 && py >= 200);
});

test('pointInShape es rápido (50 000 llamadas)', () => {
  const s = COUNTRIES.espana;
  const t = Date.now();
  let n = 0;
  for (let i = 0; i < 50000; i++) if (pointInShape(s, (i % 224) / 224, ((i * 7) % 197) / 197)) n++;
  assert.ok(Date.now() - t < 500, `${Date.now() - t} ms`);
  assert.ok(n > 0);
});

test('los vértices de las Canarias quedan al menos pad/2 dentro del borde del recuadro', () => {
  const s = COUNTRIES.espana, r = s.inset, pad = s.proj.can.p, px = pad / 2 / s.proj.W, py = pad / 2 / s.proj.H;
  let n = 0;
  for (const ring of s.rings) {
    if (!ring.every(([x, y]) => x <= r.x + r.w && y >= r.y)) continue;
    for (const [x, y] of ring) {
      n++;
      assert.ok(x >= r.x + px && x <= r.x + r.w - px && y >= r.y + py && y <= r.y + r.h - py, `${x},${y}`);
    }
  }
  assert.ok(n > 20);
});

test('project() de puntos de costa cae junto a la silueta (sin deriva)', () => {
  const dist = (shape, x, y) => {
    let best = 1e9;
    for (const r of shape.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j], [bx, by] = r[i], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return best;
  };
  for (const [id, n, lon, lat] of [['espana', 'Cabo de Gata', -2.19, 36.72], ['espana', 'Cap de Creus', 3.32, 42.32], ['espana', 'Fisterra', -9.27, 42.91], ['colombia', 'Punta Gallinas', -71.33, 12.46], ['colombia', 'Leticia', -69.94, -4.2]]) {
    const [x, y] = project(id, lon, lat);
    assert.ok(dist(COUNTRIES[id], x, y) < 0.012, `${n}: ${dist(COUNTRIES[id], x, y)}`);
  }
});

test('pointInShape usa la regla par-impar (agujero y anillos separados)', () => {
  const sq = (a, b) => [[a, a], [b, a], [b, b], [a, b]];
  const hole = { rings: [sq(0.1, 0.9), sq(0.4, 0.6)] };
  assert.equal(pointInShape(hole, 0.2, 0.2), true);
  assert.equal(pointInShape(hole, 0.5, 0.5), false, 'agujero');
  const two = { rings: [sq(0.05, 0.3), sq(0.6, 0.9)] };
  assert.equal(pointInShape(two, 0.15, 0.15), true);
  assert.equal(pointInShape(two, 0.75, 0.75), true);
  assert.equal(pointInShape(two, 0.45, 0.45), false);
});
