import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planScene, mapRect, scaledCells, isIdentity, IDENTITY, rotatedBounds, unionRects } from '../src/core/zoomfit.js';

const near = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${m} ${a} != ${b}`);
const W = 1080, H = 1350;
const P = { x: 0.04 * W, y: 0.04 * H, w: 0.92 * W, h: 0.92 * H };
const box = (xf, r) => mapRect(r, xf);

test('rotatedBounds y unionRects', () => {
  const b = rotatedBounds({ x: 0, y: 0, w: 100, h: 40 }, 90);
  near(b.w, 40); near(b.h, 100); near(b.x, 30); near(b.y, -30);
  assert.deepEqual(unionRects([{ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 20, h: 1 }]), { x: 0, y: 0, w: 25, h: 10 });
  assert.equal(unionRects([]), null);
});

test('t = 0 es exactamente la identidad', () => {
  const r = planScene({ W, H, t: 0, rects: [P] });
  assert.equal(r.xf, IDENTITY);
  assert.ok(isIdentity(r.xf));
  assert.equal(planScene({ W, H, t: 1, rects: [] }).xf, IDENTITY);
  const c = [{ x: 1, y: 2, w: 3, h: 4 }];
  assert.equal(scaledCells(c, IDENTITY), c);
});

test('t = 1 sin decoración: la caja de las fotos llena el lienzo menos el margen, sin pasarse del 15 % de proporción', () => {
  const { xf } = planScene({ W, H, t: 1, rects: [P] });
  const b = box(xf, P), e = 0.015 * W;
  assert.ok(b.x >= e - 1e-6 && b.y >= e - 1e-6 && b.x + b.w <= W - e + 1e-6 && b.y + b.h <= H - e + 1e-6);
  assert.ok(b.w > P.w && b.h > P.h);
  const asp = (b.w / b.h) / (P.w / P.h);
  assert.ok(asp <= 1.15 + 1e-9 && asp >= 1 / 1.15 - 1e-9);
  near(b.x + b.w / 2, W / 2); near(b.y + b.h / 2, H / 2);
});

test('el tamaño intermedio está entre el original y el final', () => {
  const half = box(planScene({ W, H, t: 0.5, rects: [P] }).xf, P), full = box(planScene({ W, H, t: 1, rects: [P] }).xf, P);
  near(half.w, (P.w + full.w) / 2); near(half.h, (P.h + full.h) / 2);
});

test('una franja de decoración fuera de las fotos (título arriba, pie abajo) no se pisa y no se mueve', () => {
  const photos = { x: 0.06 * W, y: 0.14 * H, w: 0.88 * W, h: 0.8 * H };
  const title = { x: 0.06 * W, y: 0.05 * H, w: 0.5 * W, h: 0.05 * H };
  const caption = { x: 0.05 * W, y: 0.968 * H, w: 0.3 * W, h: 0.022 * H };
  const { xf, inside } = planScene({ W, H, t: 1, rects: [photos], decor: [{ rects: [title] }, { rects: [caption] }] });
  assert.equal(inside.size, 0);
  const b = box(xf, photos);
  assert.ok(b.y >= title.y + title.h - 1e-6, 'no pisa el título');
  assert.ok(b.y + b.h <= caption.y + 1e-6, 'no pisa el pie');
});

test('decoración que se superpone a las fotos se mueve con ellas (inside) y cabe en el lienzo', () => {
  const photos = { x: 0.1 * W, y: 0.1 * H, w: 0.8 * W, h: 0.6 * H };
  const over = { x: 0.1 * W, y: 0.6 * H, w: 0.7 * W, h: 0.2 * H }; // sale por debajo de las fotos
  const { xf, inside } = planScene({ W, H, t: 1, rects: [photos], decor: [{ rects: [over] }] });
  assert.ok(inside.has(0));
  const o = box(xf, over);
  assert.ok(o.x >= -1e-6 && o.y >= -1e-6 && o.x + o.w <= W + 1e-6 && o.y + o.h <= H + 1e-6);
});

test('mapas (uniform): solo escala igual en los dos ejes y llena ancho o alto', () => {
  const m = { x: 0.1 * W, y: 0.2 * H, w: 0.5 * W, h: 0.5 * H };
  const { xf } = planScene({ W, H, t: 1, rects: [m], uniform: true });
  near(xf.sx, xf.sy);
  const b = box(xf, m), e = 0.015 * W;
  assert.ok(Math.abs(b.w - (W - 2 * e)) < 1e-6 || Math.abs(b.h - (H - 2 * e)) < 1e-6);
});

test('contenido que ya ocupa todo no se encoge', () => {
  const full = { x: 0, y: 0, w: W, h: H };
  const { xf } = planScene({ W, H, t: 1, rects: [full] });
  const b = box(xf, full);
  assert.ok(b.w >= W - 1e-6 && b.h >= H - 1e-6);
});

test('scaledCells lleva las celdas por el mismo mapa que mapRect', () => {
  const { xf } = planScene({ W, H, t: 1, rects: [P] });
  const cells = [{ x: 100, y: 200, w: 300, h: 400, clip: true }];
  const m = scaledCells(cells, xf)[0];
  assert.deepEqual(m, { ...mapRect(cells[0], xf) });
  assert.equal(m.clip, true);
  near(m.w, 300 * xf.sx);
});
