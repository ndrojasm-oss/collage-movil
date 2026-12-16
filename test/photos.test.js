import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadPhoto, downscaleSize, PHOTO_LOAD_SIDE, runShrinkPass, shouldReschedule } from '../src/core/photos.js';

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

test('por defecto las fotos se cargan con lado mayor 2560 (PHOTO_LOAD_SIDE) para no agotar la memoria del móvil', async () => {
  assert.equal(PHOTO_LOAD_SIDE, 2560);
  const { calls } = fake(4000, 3000);
  const p = await loadPhoto({ name: 'g.jpg' });
  assert.equal(calls[1].opts.resizeWidth, 2560);
  assert.equal(calls[1].opts.resizeHeight, 1920);
  assert.equal(p.width, 2560);
});

test('loadPhoto reduce una foto de 12000x9000 a lado mayor 4096 si se pide, y cierra el bitmap completo', async () => {
  const { calls, bitmaps } = fake(12000, 9000);
  const p = await loadPhoto({ name: 'grande.jpg' }, 4096);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].opts, {
    imageOrientation: 'from-image', resizeWidth: 4096, resizeHeight: 3072, resizeQuality: 'high',
  });
  assert.equal(bitmaps[0].closed, true);
  assert.equal(p.bitmap, bitmaps[1]);
  assert.equal(p.width, 4096); assert.equal(p.height, 3072);
});

test('loadPhoto usa el tamaño con orientación aplicada (vertical)', async () => {
  const { calls } = fake(1800, 2400);
  const p = await loadPhoto({ name: 'v.jpg' });
  assert.equal(calls.length, 1);
  assert.equal(p.width, 1800); assert.equal(p.height, 2400);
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

test('photoLoadSide: 2560 normal; en mapas 1024 y, con más de 40 fotos cargadas, 640', async () => {
  const { photoLoadSide, MAP_PHOTO_SIDE, MAP_PHOTO_SIDE_MANY, MAP_MANY_AFTER } = await import('../src/core/photos.js');
  assert.equal(photoLoadSide(false, 0), PHOTO_LOAD_SIDE);
  assert.equal(photoLoadSide(false, 90), PHOTO_LOAD_SIDE);
  assert.equal(MAP_PHOTO_SIDE, 1024);
  assert.equal(MAP_PHOTO_SIDE_MANY, 640);
  assert.equal(MAP_MANY_AFTER, 40);
  assert.equal(photoLoadSide(true, 0), 1024);
  assert.equal(photoLoadSide(true, 40), 1024);
  assert.equal(photoLoadSide(true, 41), 640);
});

/* ---------- Revisión final: tamaños de mapa en el flujo normal (pasos 1 y 2) y al reabrir ---------- */
import { mapShrinkPlan, storedPhotoSide, shrinkBitmap, decodeStored } from '../src/core/photos.js';
import { photoLoadSide as loadSide } from '../src/core/photos.js';

test('photoLoadSide: con más de 24 fotos en total (solo caben en un mapa) se abren a tamaño de mapa aunque aún no haya mapa', () => {
  assert.equal(loadSide(false, 0, 24), PHOTO_LOAD_SIDE, '24 fotos caben en un collage normal');
  assert.equal(loadSide(false, 0, 25), 1024);
  assert.equal(loadSide(false, 40, 80), 1024);
  assert.equal(loadSide(false, 41, 80), 640);
  assert.equal(loadSide(false, 79, 80), 640);
  assert.equal(loadSide(true, 0, 3), 1024, 'con mapa elegido manda el mapa');
});

test('mapShrinkPlan: solo en mapa con más de 24 fotos, y solo las que pasan del tamaño de su posición', () => {
  const ph = (i, w, h) => ({ id: `p${i}`, width: w, height: h });
  const big = Array.from({ length: 30 }, (_, i) => ph(i, 2560, 1920));
  assert.deepEqual(mapShrinkPlan(false, big), [], 'sin mapa no se toca nada');
  assert.deepEqual(mapShrinkPlan(true, big.slice(0, 24)), [], 'con 24 o menos se quedan como están');
  const plan = mapShrinkPlan(true, big);
  assert.equal(plan.length, 30);
  assert.deepEqual(plan[0], { index: 0, id: 'p0', w: 1024, h: 768 });
  const many = Array.from({ length: 50 }, (_, i) => (i === 3 ? ph(i, 1000, 800) : i === 45 ? ph(i, 480, 640) : ph(i, 1024, 768)));
  const p2 = mapShrinkPlan(true, many);
  assert.deepEqual(p2.map((x) => x.index), [41, 42, 43, 44, 46, 47, 48, 49], 'las de 1024 de más allá de la 41.ª pasan a 640');
  assert.deepEqual(p2[0], { index: 41, id: 'p41', w: 640, h: 480 });
});

test('storedPhotoSide: al reabrir, mapa o más de 24 fotos -> tamaño de mapa por posición; si no, tamaño completo (null)', () => {
  assert.equal(storedPhotoSide(false, 10, 0), null);
  assert.equal(storedPhotoSide(false, 24, 23), null);
  assert.equal(storedPhotoSide(true, 3, 0), 1024);
  assert.equal(storedPhotoSide(false, 25, 0), 1024);
  assert.equal(storedPhotoSide(false, 100, 40), 1024);
  assert.equal(storedPhotoSide(false, 100, 41), 640);
});

test('shrinkBitmap reduce desde el bitmap con resizeQuality high, y no hace nada si ya cabe', async () => {
  const { calls } = fake(0, 0);
  const src = { width: 2560, height: 1920 };
  const r = await shrinkBitmap(src, 1024);
  assert.equal(calls[0].src, src);
  assert.deepEqual(calls[0].opts, { resizeWidth: 1024, resizeHeight: 768, resizeQuality: 'high' });
  assert.equal(r.width, 1024); assert.equal(r.height, 768);
  assert.equal(await shrinkBitmap({ width: 800, height: 600 }, 1024), null);
  assert.equal(calls.length, 1);
});

test('decodeStored: sin tamaño decodifica tal cual; con tamaño reduce y cierra el bitmap completo', async () => {
  const { calls, bitmaps } = fake(2048, 1536);
  const blob = { size: 1 };
  const a = await decodeStored(blob, null);
  assert.equal(a.width, 2048); assert.equal(calls.length, 1);
  const b = await decodeStored(blob, 640);
  assert.equal(b.width, 640); assert.equal(b.height, 480);
  assert.equal(bitmaps[1].closed, true, 'el de 2048 se cierra');
  assert.equal(bitmaps[2].closed, false);
  const c = await decodeStored(blob, 4096);
  assert.equal(c.width, 2048, 'nunca amplía');
});

test('runShrinkPass: una foto que siempre falla se anota, no se repite y las demás se reducen', async () => {
  let plan = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const failed = new Set();
  const calls = [];
  const shrinkOne = async (it) => {
    calls.push(it.id);
    if (it.id === 'b') throw new Error('sin memoria');
    plan = plan.filter((x) => x.id !== it.id);
    return 'ok';
  };
  const getPlan = () => plan;
  assert.equal(await runShrinkPass({ getPlan, failed, shrinkOne }), 2);
  assert.deepEqual(calls, ['a', 'b', 'c']);
  assert.deepEqual([...failed], ['b']);
  assert.deepEqual(plan.map((x) => x.id), ['b']);
  // segunda pasada: sin progreso y sin volver a intentar la foto fallida
  assert.equal(await runShrinkPass({ getPlan, failed, shrinkOne }), 0);
  assert.deepEqual(calls, ['a', 'b', 'c']);
});

test('runShrinkPass: skip no es fallo y cancelled detiene la pasada', async () => {
  const failed = new Set();
  let calls = 0, checks = 0;
  const r = await runShrinkPass({
    getPlan: () => [{ id: 'x' }, { id: 'y' }], failed,
    shrinkOne: async () => { calls++; return 'skip'; },
    cancelled: () => checks++ > 0,
  });
  assert.equal(r, 0);
  assert.equal(calls, 1); // la segunda vuelta se cancela antes de intentar 'y'
  assert.equal(failed.size, 0);
});

test('runShrinkPass: shrinkOne devuelve failed (sin lanzar) y se anota igual', async () => {
  const failed = new Set();
  const calls = [];
  const r = await runShrinkPass({
    getPlan: () => [{ id: 'x' }, { id: 'y' }], failed,
    shrinkOne: async (it) => { calls.push(it.id); return it.id === 'x' ? 'failed' : 'ok'; },
  });
  assert.equal(r, 1);
  assert.deepEqual(calls, ['x', 'y']);
  assert.deepEqual([...failed], ['x']);
});

test('shouldReschedule: avanza o se canceló sí; sin progreso ni cancelación no', () => {
  assert.equal(shouldReschedule({ done: 2, cancelled: false }), true);
  assert.equal(shouldReschedule({ done: 0, cancelled: true }), true);
  assert.equal(shouldReschedule({ done: 0, cancelled: false }), false);
  assert.equal(shouldReschedule(), false);
});
