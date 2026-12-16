import test from 'node:test';
import assert from 'node:assert/strict';
import { focusToView, saliencyFocus, unionBox, expandFace } from '../src/core/smartcrop.js';
import { fitCover } from '../src/core/fit.js';
import { detectFocus } from '../src/ui/faces.js';

const cell = { w: 400, h: 600 };
const inside = (box, s, imgW, imgH) =>
  box.x * imgW >= s.sx - 1e-6 && (box.x + box.w) * imgW <= s.sx + s.sw + 1e-6 &&
  box.y * imgH >= s.sy - 1e-6 && (box.y + box.h) * imgH <= s.sy + s.sh + 1e-6;

test('focusToView mantiene el rostro completo dentro de la celda', () => {
  const face = { x: 0.1, y: 0.2, w: 0.1, h: 0.15 };
  const v = focusToView(face, 4000, 3000, cell);
  assert.ok(inside(face, fitCover(4000, 3000, cell, v), 4000, 3000));
});

test('focusToView con foco nulo deja la vista centrada', () => {
  assert.deepEqual(focusToView(null, 4000, 3000, cell), { zoom: 1, panX: 0, panY: 0 });
});

test('focusToView no pasa de zoom 4 ni deja pan fuera de -1..1', () => {
  for (const f of [{ x: 0, y: 0, w: 0.001, h: 0.001 }, { x: 0.999, y: 0.999, w: 0.001, h: 0.001 }, { x: 0, y: 0, w: 1, h: 1 }]) {
    const v = focusToView(f, 4000, 3000, cell);
    assert.ok(v.zoom >= 1 && v.zoom <= 4);
    assert.ok(Math.abs(v.panX) <= 1 && Math.abs(v.panY) <= 1);
  }
});

test('una foto de rostro cerca del borde se desplaza hacia el rostro', () => {
  const left = focusToView({ x: 0.02, y: 0.4, w: 0.1, h: 0.15 }, 4000, 3000, cell);
  const right = focusToView({ x: 0.88, y: 0.4, w: 0.1, h: 0.15 }, 4000, 3000, cell);
  assert.ok(left.panX < -0.5, `panX izq ${left.panX}`);
  assert.ok(right.panX > 0.5, `panX der ${right.panX}`);
});

test('unionBox une varias caras', () => {
  const u = unionBox([{ x: 0.1, y: 0.1, w: 0.1, h: 0.1 }, { x: 0.5, y: 0.4, w: 0.2, h: 0.2 }]);
  assert.ok(Math.abs(u.x - 0.1) < 1e-9 && Math.abs(u.y - 0.1) < 1e-9 && Math.abs(u.w - 0.6) < 1e-9 && Math.abs(u.h - 0.5) < 1e-9);
  assert.equal(unionBox([]), null);
});

function pixels(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y);
    data.set([r, g, b, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}

test('saliencia: imagen plana devuelve null', () => {
  assert.equal(saliencyFocus(pixels(64, 64, () => [120, 120, 120])), null);
});

test('saliencia: un sujeto en una esquina da un foco en esa esquina, determinista', () => {
  const img = pixels(64, 64, (x, y) => (x > 6 && x < 22 && y > 6 && y < 24 ? [220, 40, 40] : [90, 90, 95]));
  const f = saliencyFocus(img);
  assert.ok(f);
  assert.ok(f.x + f.w / 2 < 0.4 && f.y + f.h / 2 < 0.4, JSON.stringify(f));
  assert.deepEqual(saliencyFocus(img), f);
  assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= 1 + 1e-9 && f.y + f.h <= 1 + 1e-9);
});

test('detectFocus sin FaceDetector devuelve un foco por saliencia o null sin lanzar error', async () => {
  delete globalThis.window;
  assert.equal(await detectFocus(null), null);
  assert.equal(await detectFocus({ width: 10, height: 10 }), null);
  globalThis.window = { FaceDetector: class { constructor() { throw new Error('no'); } } };
  assert.equal(await detectFocus({ width: 10, height: 10 }), null);
  delete globalThis.window;
});

test('una cara pequena se amplia a cabeza y hombros y cabe en el recorte con zoom <= 2.5', () => {
  const face = { x: 0.4, y: 0.3, w: 0.05, h: 0.0833, source: 'face' }; // 200x250 px en 4000x3000
  const head = expandFace(face);
  assert.ok(head.y < face.y && head.y + head.h > face.y + face.h * 2.4, 'sube y baja');
  assert.ok(head.x < face.x && head.x + head.w > face.x + face.w);
  const v = focusToView(face, 4000, 3000, cell);
  assert.ok(v.zoom <= 2.5 + 1e-9);
  assert.ok(inside(head, fitCover(4000, 3000, cell, v), 4000, 3000));
});

test('expandFace se recorta a 0..1', () => {
  const b = expandFace({ x: 0, y: 0.9, w: 0.1, h: 0.1 });
  assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 1 + 1e-9 && b.y + b.h <= 1 + 1e-9);
});

test('saliencia: un pixel brillante aislado no pasa de zoom 2 (o da null)', () => {
  const img = pixels(64, 64, (x, y) => (x === 50 && y === 50 ? [255, 255, 255] : [100, 100, 100]));
  const f = saliencyFocus(img);
  if (f) {
    assert.ok(f.w >= 0.45 - 1e-9 && f.h >= 0.45 - 1e-9);
    assert.ok(focusToView(f, 4000, 3000, cell).zoom <= 2 + 1e-9);
  }
});

test('saliencia: foco de esquina con caja minima del 45% sigue desplazando la vista', () => {
  const img = pixels(64, 64, (x, y) => (x > 6 && x < 22 && y > 6 && y < 24 ? [220, 40, 40] : [90, 90, 95]));
  const f = saliencyFocus(img);
  assert.equal(f.source, 'saliency');
  assert.ok(f.w >= 0.45 - 1e-9 && f.h >= 0.45 - 1e-9);
  const v = focusToView(f, 4000, 3000, cell);
  assert.ok(v.zoom <= 2 + 1e-9);
  assert.ok(v.panX < -0.2, `panX ${v.panX}`);
});
