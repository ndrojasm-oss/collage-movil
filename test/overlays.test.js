import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_OVERLAYS, MSG_MAX_OVERLAYS, OVERLAY_MAX_SIDE, addOverlay, moveOverlay, scaleOverlay, setOverlayOpacity,
  removeOverlay, overlayRect, hitOverlay, newOverlay, loadOverlay,
} from '../src/core/overlays.js';
import { createState } from '../src/ui/steps.js';

const ov = (id, extra = {}) => ({ id, bitmap: { id }, width: 200, height: 100, x: 0.5, y: 0.5, scale: 0.4, opacity: 1, ...extra });

test('un estado nuevo no tiene sellos', () => {
  assert.deepEqual(createState().overlays, []);
});

test('addOverlay rechaza el cuarto con un mensaje en español', () => {
  let s = createState();
  for (const id of ['a', 'b', 'c']) {
    const r = addOverlay(s, ov(id));
    assert.equal(r.rejected, false);
    assert.equal(r.message, '');
    s = r.state;
  }
  assert.equal(s.overlays.length, MAX_OVERLAYS);
  const r = addOverlay(s, ov('d'));
  assert.equal(r.rejected, true);
  assert.equal(r.state, s);
  assert.equal(r.message, MSG_MAX_OVERLAYS);
  assert.match(MSG_MAX_OVERLAYS, /3/);
});

test('scale y opacity se recortan a su rango y x, y a 0..1', () => {
  const o = newOverlay({ id: 'a', bitmap: {}, width: 10, height: 10 }, { x: 5, y: -2, scale: 9, opacity: 0 });
  assert.deepEqual([o.x, o.y, o.scale, o.opacity], [1, 0, 1, 0.1]);
  let s = addOverlay(createState(), ov('a')).state;
  s = scaleOverlay(s, 'a', 0.0001);
  assert.equal(s.overlays[0].scale, 0.05);
  s = scaleOverlay(s, 'a', 1000);
  assert.equal(s.overlays[0].scale, 1);
  s = setOverlayOpacity(s, 'a', 0);
  assert.equal(s.overlays[0].opacity, 0.1);
  s = setOverlayOpacity(s, 'a', 7);
  assert.equal(s.overlays[0].opacity, 1);
  s = setOverlayOpacity(s, 'a', NaN);
  assert.equal(s.overlays[0].opacity, 1);
  s = moveOverlay(s, 'a', 3, -3);
  assert.deepEqual([s.overlays[0].x, s.overlays[0].y], [1, 0]);
});

test('moveOverlay desplaza el centro y un id desconocido no cambia nada', () => {
  const s = addOverlay(createState(), ov('a')).state;
  const m = moveOverlay(s, 'a', 0.1, -0.2);
  assert.ok(Math.abs(m.overlays[0].x - 0.6) < 1e-9 && Math.abs(m.overlays[0].y - 0.3) < 1e-9);
  assert.equal(moveOverlay(s, 'zz', 0.1, 0.1), s);
  assert.equal(scaleOverlay(s, 'zz', 2), s);
});

test('removeOverlay quita solo ese sello', () => {
  let s = addOverlay(addOverlay(createState(), ov('a')).state, ov('b')).state;
  s = removeOverlay(s, 'a');
  assert.deepEqual(s.overlays.map((o) => o.id), ['b']);
  assert.equal(removeOverlay(s, 'zz'), s);
});

test('overlayRect usa scale como ancho relativo y mantiene la proporción', () => {
  const r = overlayRect(ov('a', { x: 0.5, y: 0.5, scale: 0.4 }), 1000, 2000);
  assert.deepEqual(r, { x: 300, y: 950, w: 400, h: 200 });
});

test('hitOverlay devuelve el de más arriba primero', () => {
  const list = [ov('a'), ov('b', { x: 0.55 })]; // se solapan; b está encima
  assert.equal(hitOverlay(list, 520, 1000, 1000, 2000), 1);
  assert.equal(hitOverlay(list, 310, 1000, 1000, 2000), 0); // solo a
  assert.equal(hitOverlay(list, 5, 5, 1000, 2000), -1);
  assert.equal(hitOverlay([], 5, 5, 1000, 2000), -1);
  assert.equal(hitOverlay(list, NaN, 5, 1000, 2000), -1);
});

test('hitOverlay admite un margen táctil para sellos pequeños', () => {
  const list = [ov('a', { scale: 0.05 })]; // 50 px de ancho en 1000
  assert.equal(hitOverlay(list, 460, 1000, 1000, 2000), -1);
  assert.equal(hitOverlay(list, 460, 1000, 1000, 2000, 20), 0);
});

test('loadOverlay reduce a 1024 px de lado mayor conservando el bitmap con alfa', async () => {
  const calls = [];
  const prev = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async (src, opts) => {
    calls.push(opts);
    return opts && opts.resizeWidth ? { width: opts.resizeWidth, height: opts.resizeHeight, close() {} } : { width: 2048, height: 1024, close() {} };
  };
  try {
    const r = await loadOverlay({ name: 'sello.png' });
    assert.equal(OVERLAY_MAX_SIDE, 1024);
    assert.deepEqual([r.width, r.height], [1024, 512]);
    assert.equal(calls.length, 2);
    globalThis.createImageBitmap = async () => { throw new Error('x'); };
    await assert.rejects(loadOverlay({ name: 'roto.png' }), /No se pudo abrir/);
  } finally { globalThis.createImageBitmap = prev; }
});
