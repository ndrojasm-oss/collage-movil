import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VIEW_FIT, VIEW_MAX_ZOOM, clampViewport, toCollagePoint, fromCollagePoint, viewMatrix, zoomPanView, panView,
  isViewFit, isDoubleTap,
} from '../src/ui/view.js';

const near = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${m} ${a} != ${b}`);
const S = { w: 800, h: 1600 }; // pantalla
const C = { w: 800, h: 1000 }; // collage ajustado (centrado en vertical)

test('la vista ajustada convierte puntos de pantalla a coordenadas del collage y vuelta', () => {
  const p = toCollagePoint(VIEW_FIT, S, C, 400, 800); // centro de la pantalla = centro del collage
  near(p.x, 400); near(p.y, 500);
  const q = toCollagePoint(VIEW_FIT, S, C, 0, 300); // esquina superior izquierda del collage
  near(q.x, 0); near(q.y, 0);
  const back = fromCollagePoint(VIEW_FIT, S, C, 123, 456);
  const again = toCollagePoint(VIEW_FIT, S, C, back.x, back.y);
  near(again.x, 123); near(again.y, 456);
});

test('con zoom y desplazamiento, toCollagePoint y fromCollagePoint son inversas', () => {
  const v = { zoom: 2.5, panX: -120, panY: 340 };
  const s = fromCollagePoint(v, S, C, 200, 700);
  const p = toCollagePoint(v, S, C, s.x, s.y);
  near(p.x, 200); near(p.y, 700);
  // el centro del collage cae en el centro de la pantalla más el desplazamiento
  const c = fromCollagePoint(v, S, C, 400, 500);
  near(c.x, 400 - 120); near(c.y, 800 + 340);
});

test('viewMatrix lleva el collage a pantalla igual que fromCollagePoint', () => {
  const v = clampViewport({ zoom: 3, panX: 200, panY: -100 }, S, C);
  const [a, b, c, d, e, f] = viewMatrix(v, S, C);
  near(b, 0); near(c, 0); near(a, d);
  const s = fromCollagePoint(v, S, C, 321, 654);
  near(a * 321 + e, s.x); near(d * 654 + f, s.y);
});

test('clampViewport: el zoom va de 1 a 4', () => {
  assert.equal(clampViewport({ zoom: 0.2, panX: 0, panY: 0 }, S, C).zoom, 1);
  assert.equal(clampViewport({ zoom: 99, panX: 0, panY: 0 }, S, C).zoom, VIEW_MAX_ZOOM);
  assert.deepEqual(clampViewport(null, S, C), VIEW_FIT);
  assert.deepEqual(clampViewport({ zoom: NaN, panX: NaN, panY: 'x' }, S, C), VIEW_FIT);
});

test('clampViewport: el lienzo siempre cubre la pantalla o queda centrado', () => {
  // zoom 1: el collage (800x1000) es más bajo que la pantalla (1600): centrado en vertical, ancho exacto
  const v1 = clampViewport({ zoom: 1, panX: 500, panY: 500 }, S, C);
  assert.equal(v1.panX, 0); assert.equal(v1.panY, 0);
  // zoom 2: ancho 1600 (cubre 800 -> margen 400); alto 2000 (cubre 1600 -> margen 200)
  const v2 = clampViewport({ zoom: 2, panX: 9999, panY: -9999 }, S, C);
  near(v2.panX, 400); near(v2.panY, -200);
  // zoom 1.5: alto 1500 < 1600, sigue centrado; ancho 1200 -> margen 200
  const v3 = clampViewport({ zoom: 1.5, panX: -9999, panY: 80 }, S, C);
  near(v3.panX, -200); assert.equal(v3.panY, 0);
});

test('zoomPanView mantiene bajo los dedos el punto del collage y limita el resultado', () => {
  const start = clampViewport({ zoom: 1, panX: 0, panY: 0 }, S, C);
  const from = { x: 500, y: 800 };
  const before = toCollagePoint(start, S, C, from.x, from.y);
  const next = zoomPanView(start, S, C, 2, from, from);
  near(next.zoom, 2);
  const after = toCollagePoint(next, S, C, from.x, from.y);
  near(after.x, before.x); near(after.y, before.y);
  // arrastrando los dedos, la vista se mueve con ellos (dentro de los límites)
  const moved = zoomPanView(next, S, C, 1, from, { x: from.x - 50, y: from.y });
  near(moved.panX, next.panX - 50);
  // nunca pasa de 4 ni baja de 1
  assert.equal(zoomPanView(next, S, C, 100, from, from).zoom, VIEW_MAX_ZOOM);
  assert.equal(zoomPanView(next, S, C, 0.001, from, from).zoom, 1);
  assert.deepEqual(zoomPanView(next, S, C, 0.001, from, from), VIEW_FIT);
});

test('panView desplaza la vista con el dedo y la limita', () => {
  const v = clampViewport({ zoom: 2, panX: 0, panY: 0 }, S, C);
  const p = panView(v, S, C, 30, -20);
  near(p.panX, 30); near(p.panY, -20);
  assert.equal(panView(v, S, C, 5000, 0).panX, 400);
  assert.deepEqual(panView(VIEW_FIT, S, C, 50, 50), VIEW_FIT); // sin zoom no hay nada que mover
});

test('el zoom de vista no cambia el estado del collage', () => {
  const state = Object.freeze({ photos: Object.freeze([{ id: 'a', view: { zoom: 1, panX: 0, panY: 0 } }]), collageScale: 0.4 });
  const snapshot = JSON.stringify(state);
  zoomPanView(VIEW_FIT, S, C, 3, { x: 1, y: 2 }, { x: 40, y: 50 });
  panView(clampViewport({ zoom: 3, panX: 0, panY: 0 }, S, C), S, C, 10, 10);
  assert.equal(JSON.stringify(state), snapshot);
});

test('isViewFit y doble toque', () => {
  assert.equal(isViewFit(VIEW_FIT), true);
  assert.equal(isViewFit({ zoom: 1.0000001, panX: 0, panY: 0 }), true);
  assert.equal(isViewFit({ zoom: 1.2, panX: 0, panY: 0 }), false);
  const t0 = { t: 1000, x: 100, y: 100 };
  assert.equal(isDoubleTap(t0, { t: 1250, x: 110, y: 105 }), true);
  assert.equal(isDoubleTap(t0, { t: 1500, x: 100, y: 100 }), false); // demasiado tarde
  assert.equal(isDoubleTap(t0, { t: 1200, x: 200, y: 100 }), false); // demasiado lejos
  assert.equal(isDoubleTap(null, { t: 1200, x: 100, y: 100 }), false);
});
