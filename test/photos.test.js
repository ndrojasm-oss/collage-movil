import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadPhoto, downscaleSize } from '../src/core/photos.js';

const original = globalThis.createImageBitmap;
afterEach(() => { globalThis.createImageBitmap = original; });

// Doble de createImageBitmap: sin resize devuelve el tamaño "real" de la foto;
// con resize devuelve el tamaño pedido. Registra llamadas y bitmaps cerrados.
function fake(realW, realH) {
  const calls = [];
  const bitmaps = [];
  globalThis.createImageBitmap = async (src, opts) => {
    calls.push({ src, opts });
    const hasResize = opts && opts.resizeWidth;
    const bm = {
      width: hasResize ? opts.resizeWidth : realW,
      height: hasResize ? opts.resizeHeight : realH,
      closed: false,
      close() { this.closed = true; },
    };
    bitmaps.push(bm);
    return bm;
  };
  return { calls, bitmaps };
}

test('downscaleSize reduce 12000x9000 a lado mayor 4096 manteniendo proporción', () => {
  assert.deepEqual(downscaleSize(12000, 9000, 4096), { w: 4096, h: 3072 });
  assert.deepEqual(downscaleSize(9000, 12000, 4096), { w: 3072, h: 4096 });
});

test('downscaleSize no amplía fotos pequeñas', () => {
  assert.deepEqual(downscaleSize(800, 600, 4096), { w: 800, h: 600 });
  assert.deepEqual(downscaleSize(4096, 100, 4096), { w: 4096, h: 100 });
});

test('downscaleSize nunca devuelve 0', () => {
  const r = downscaleSize(20000, 1, 4096);
  assert.equal(r.w, 4096); assert.equal(r.h, 1);
});

test('loadPhoto pide createImageBitmap con imageOrientation: "from-image"', async () => {
  const { calls } = fake(800, 600);
  const file = { name: 'a.jpg' };
  const p = await loadPhoto(file);
  assert.equal(calls[0].opts.imageOrientation, 'from-image');
  assert.equal(calls[0].src, file);
  assert.equal(p.width, 800); assert.equal(p.height, 600);
  assert.equal(calls.length, 1);
});

test('loadPhoto reduce una foto de 12000x9000 a lado mayor 4096 y cierra el bitmap completo', async () => {
  const { calls, bitmaps } = fake(12000, 9000);
  const p = await loadPhoto({ name: 'grande.jpg' });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].opts, {
    imageOrientation: 'from-image', resizeWidth: 4096, resizeHeight: 3072, resizeQuality: 'high',
  });
  assert.equal(bitmaps[0].closed, true);
  assert.equal(p.bitmap, bitmaps[1]);
  assert.equal(p.width, 4096); assert.equal(p.height, 3072);
});

test('loadPhoto usa el tamaño con orientación aplicada (vertical)', async () => {
  const { calls } = fake(3000, 4000);
  const p = await loadPhoto({ name: 'v.jpg' });
  assert.equal(calls.length, 1);
  assert.equal(p.width, 3000); assert.equal(p.height, 4000);
});

test('loadPhoto rechaza con mensaje en español si no se puede decodificar', async () => {
  globalThis.createImageBitmap = async () => { throw new Error('boom'); };
  await assert.rejects(loadPhoto({ name: 'rota.jpg' }), (e) =>
    e instanceof Error && e.message === 'No se pudo abrir la foto: rota.jpg');
});

test('loadPhoto rechaza si falla la versión reducida', async () => {
  let n = 0;
  globalThis.createImageBitmap = async () => {
    if (n++) throw new Error('oom');
    return { width: 12000, height: 9000, close() {} };
  };
  await assert.rejects(loadPhoto({ name: 'x.jpg' }), /No se pudo abrir la foto: x\.jpg/);
});
