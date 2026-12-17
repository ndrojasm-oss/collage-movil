import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hitCell, swapPhotos, movePhoto, applyPinch, zoomAround, panDeltaForDrag,
  clientToCanvas, exceedsTolerance, setPhotoView, LONG_PRESS_MS, MOVE_TOLERANCE_PX,
} from '../src/ui/gestures.js';
import { fitCover } from '../src/core/fit.js';

const near = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${m} ${a} != ${b}`);
const cells = [{ x: 0, y: 0, w: 50, h: 100 }, { x: 60, y: 0, w: 40, h: 100 }];

test('hitCell devuelve -1 fuera de las celdas', () => {
  assert.equal(hitCell(cells, 25, 50), 0);
  assert.equal(hitCell(cells, 70, 10), 1);
  assert.equal(hitCell(cells, 55, 50), -1); // en el hueco
  assert.equal(hitCell(cells, -1, 50), -1);
  assert.equal(hitCell(cells, 10, 101), -1);
  assert.equal(hitCell([], 1, 1), -1);
  assert.equal(hitCell(null, 1, 1), -1);
  assert.equal(hitCell(cells, NaN, 1), -1);
});

test('swapPhotos intercambia sin mutar el original', () => {
  const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' };
  const src = [a, b, c];
  const out = swapPhotos(src, 0, 2);
  assert.deepEqual(out.map((p) => p.id), ['c', 'b', 'a']);
  assert.deepEqual(src.map((p) => p.id), ['a', 'b', 'c']);
  assert.notEqual(out, src);
  assert.equal(out[0], c);
});

test('swapPhotos es seguro con índices iguales o fuera de rango', () => {
  const src = [{ id: 'a' }, { id: 'b' }];
  for (const [i, j] of [[0, 0], [0, 5], [-1, 1], [1.5, 0], [NaN, 0]]) {
    const out = swapPhotos(src, i, j);
    assert.deepEqual(out.map((p) => p.id), ['a', 'b']);
    assert.notEqual(out, src);
  }
  assert.deepEqual(swapPhotos(null, 0, 1), []);
});

test('movePhoto lleva la foto a una celda vacía sin dejar huecos', () => {
  const src = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(movePhoto(src, 0, 7).map((p) => p.id), ['b', 'c', 'a']);
  assert.deepEqual(movePhoto(src, 1, 2).map((p) => p.id), ['a', 'c', 'b']);
  assert.deepEqual(src.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(movePhoto(src, 5, 0).map((p) => p.id), ['a', 'b', 'c']);
});

test('applyPinch limita el zoom entre 1 y 4', () => {
  assert.equal(applyPinch({ zoom: 2, panX: 0, panY: 0 }, 10, { x: 0, y: 0 }).zoom, 4);
  assert.equal(applyPinch({ zoom: 2, panX: 0, panY: 0 }, 0.01, { x: 0, y: 0 }).zoom, 1);
  near(applyPinch({ zoom: 2, panX: 0, panY: 0 }, 1.5, { x: 0, y: 0 }).zoom, 3);
});

test('applyPinch suma el pan, lo limita a -1..1 y tolera entradas inválidas', () => {
  const v = applyPinch({ zoom: 2, panX: 0.8, panY: -0.8 }, 1, { x: 0.5, y: -0.5 });
  assert.equal(v.panX, 1); assert.equal(v.panY, -1);
  const w = applyPinch(undefined, NaN, undefined);
  assert.deepEqual(w, { zoom: 1, panX: 0, panY: 0 });
  const r = fitCover(400, 200, { w: 100, h: 100 }, applyPinch({ zoom: 3, panX: 0, panY: 0 }, 9, { x: 9, y: 9 }));
  assert.ok(r.sx >= 0 && r.sy >= 0 && r.sx + r.sw <= 400 + 1e-6 && r.sy + r.sh <= 200 + 1e-6);
});

test('panDeltaForDrag: arrastrar mueve la foto bajo el dedo', () => {
  const cell = { x: 0, y: 0, w: 100, h: 100 };
  const view = { zoom: 2, panX: 0, panY: 0 };
  const before = fitCover(400, 200, cell, view);
  const d = panDeltaForDrag(400, 200, cell, view, 10, 0);
  const after = fitCover(400, 200, cell, { ...view, panX: view.panX + d.x, panY: view.panY + d.y });
  // la foto se desplaza 10 px de celda a la derecha: el origen retrocede 10 * sw/cw
  near(before.sx - after.sx, 10 * (before.sw / cell.w));
  near(d.y, 0);
});

test('panDeltaForDrag sin margen sobrante no mueve y no divide por cero', () => {
  const cell = { x: 0, y: 0, w: 100, h: 100 };
  const d = panDeltaForDrag(100, 100, cell, { zoom: 1 }, 30, 30);
  assert.deepEqual(d, { x: 0, y: 0 });
  assert.deepEqual(panDeltaForDrag(0, 0, cell, null, 5, 5), { x: 0, y: 0 });
});

test('zoomAround mantiene fijo el punto bajo el ancla', () => {
  const cell = { x: 0, y: 0, w: 100, h: 100 };
  const view = { zoom: 1.5, panX: 0.3, panY: -0.2 };
  const a = { x: 0.25, y: 0.75 };
  const b = fitCover(800, 600, cell, view);
  const next = zoomAround(800, 600, cell, view, 2, a);
  const c = fitCover(800, 600, cell, next);
  near(next.zoom, 3);
  near(b.sx + a.x * b.sw, c.sx + a.x * c.sw, 'x');
  near(b.sy + a.y * b.sh, c.sy + a.y * c.sh, 'y');
});

test('zoomAround respeta límites de zoom', () => {
  const cell = { x: 0, y: 0, w: 100, h: 100 };
  assert.equal(zoomAround(800, 600, cell, { zoom: 3 }, 9, { x: 0.5, y: 0.5 }).zoom, 4);
  assert.equal(zoomAround(800, 600, cell, { zoom: 2 }, 0.01, { x: 0.5, y: 0.5 }).zoom, 1);
});

test('clientToCanvas convierte píxeles CSS a píxeles de lienzo', () => {
  const rect = { left: 10, top: 20, width: 100, height: 200 };
  assert.deepEqual(clientToCanvas(rect, 200, 400, 60, 120), { x: 100, y: 200 });
  assert.deepEqual(clientToCanvas({ left: 0, top: 0, width: 0, height: 0 }, 200, 400, 5, 5), { x: 0, y: 0 });
});

test('umbrales de pulsación larga y tolerancia de movimiento', () => {
  assert.equal(LONG_PRESS_MS, 400);
  assert.equal(MOVE_TOLERANCE_PX, 8);
  assert.equal(exceedsTolerance(0, 0, 5, 5), false);
  assert.equal(exceedsTolerance(0, 0, 8, 1), true);
});

test('setPhotoView no muta y ignora índices inválidos', () => {
  const src = [{ id: 'a' }, { id: 'b' }];
  const out = setPhotoView(src, 1, { zoom: 2, panX: 0, panY: 0 });
  assert.deepEqual(out[1].view, { zoom: 2, panX: 0, panY: 0 });
  assert.equal(src[1].view, undefined);
  assert.equal(out[0], src[0]);
  assert.deepEqual(setPhotoView(src, 9, { zoom: 2 }), src);
});

test('mapas: pulsación larga de ~450 ms para destacar y 10 px de tolerancia', async () => {
  const { FEATURE_PRESS_MS, FEATURE_MOVE_PX, exceedsTolerance } = await import('../src/ui/gestures.js');
  assert.equal(FEATURE_PRESS_MS, 450);
  assert.equal(FEATURE_MOVE_PX, 10);
  assert.equal(exceedsTolerance(0, 0, 6, 6, FEATURE_MOVE_PX), false);
  assert.equal(exceedsTolerance(0, 0, 8, 7, FEATURE_MOVE_PX), true);
});

/* ---------- Giro con dos dedos ---------- */
import { coverPlacement } from '../src/core/fit.js';
import { pinchRotate, angleDelta, ROTATE_DEADZONE_DEG } from '../src/ui/gestures.js';

// Punto de la foto (px desde su centro) bajo el punto (px) de la celda dado en fracción 0..1.
function under(iw, ih, cell, view, a) {
  const pl = coverPlacement(iw, ih, cell, view);
  const px = (a.x - 0.5) * cell.w, py = (a.y - 0.5) * cell.h;
  const c = Math.cos(-pl.rad), s = Math.sin(-pl.rad);
  return { x: pl.cx + (c * px - s * py) / pl.scale, y: pl.cy + (s * px + c * py) / pl.scale };
}

test('setPhotoView conserva el giro', () => {
  const out = setPhotoView([{ id: 'a' }], 0, { zoom: 2, panX: 0, panY: 0, rotate: 15 });
  assert.deepEqual(out[0].view, { zoom: 2, panX: 0, panY: 0, rotate: 15 });
});

test('pinchRotate gira y escala a la vez manteniendo el punto bajo los dedos', () => {
  const cell = { x: 0, y: 0, w: 300, h: 300 };
  const view = { zoom: 2, panX: 0.1, panY: -0.1, rotate: 10 };
  const a = { x: 0.5, y: 0.5 };
  const next = pinchRotate(1600, 1200, cell, view, 1.2, 20, a);
  near(next.rotate, 30);
  near(next.zoom, 2.4);
  const b = under(1600, 1200, cell, view, a), c = under(1600, 1200, cell, next, a);
  near(b.x, c.x, 'x'); near(b.y, c.y, 'y');
});

test('pinchRotate sin giro equivale a zoomAround', () => {
  const cell = { x: 0, y: 0, w: 100, h: 100 };
  const view = { zoom: 1.5, panX: 0.3, panY: -0.2 };
  assert.deepEqual(pinchRotate(800, 600, cell, view, 2, 0, { x: 0.25, y: 0.75 }), zoomAround(800, 600, cell, view, 2, { x: 0.25, y: 0.75 }));
});

test('angleDelta: diferencia de ángulo en grados entre dos pares de dedos, en −180..180', () => {
  near(angleDelta({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 10 }), 90);
  near(angleDelta({ x: 0, y: 0 }, { x: -10, y: 1 }, { x: 0, y: 0 }, { x: -10, y: -1 }), 2 * Math.atan2(1, 10) * 180 / Math.PI);
  assert.ok(ROTATE_DEADZONE_DEG >= 2 && ROTATE_DEADZONE_DEG <= 5);
});

test('panDeltaForDrag con giro: la foto sigue al dedo', () => {
  const cell = { x: 0, y: 0, w: 200, h: 300 };
  const view = { zoom: 2.5, panX: 0, panY: 0, rotate: 37 };
  const before = under(1600, 1200, cell, view, { x: 0.5, y: 0.5 });
  const d = panDeltaForDrag(1600, 1200, cell, view, 12, -7);
  const moved = { ...view, panX: view.panX + d.x, panY: view.panY + d.y };
  // el punto que estaba en el centro está ahora 12 px a la derecha y 7 px arriba
  const after = under(1600, 1200, cell, moved, { x: 0.5 + 12 / cell.w, y: 0.5 - 7 / cell.h });
  near(before.x, after.x, 'x'); near(before.y, after.y, 'y');
});
