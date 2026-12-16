import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  exportSize, exportFileName, exportAndShare, exportErrorMessage, ExportError, REVOKE_DELAY_MS, GENERIC_ERROR,
  toBlob, download, shareOrDownload, exportAndSave,
} from '../src/ui/export.js';

function fakeEnv({ share, canShare, blob = { size: 3, type: 'image/png' } } = {}) {
  const log = { clicks: [], revoked: [], created: [], appended: 0 };
  const canvas = { toBlob: (cb, type) => { log.type = type; cb(blob); } };
  const nav = {};
  if (share) nav.share = share;
  if (canShare) nav.canShare = canShare;
  const doc = {
    createElement: () => {
      const a = { style: {}, click() { log.clicks.push({ href: a.href, download: a.download }); }, remove() {} };
      return a;
    },
    body: { appendChild() { log.appended++; } },
  };
  const url = {
    createObjectURL: (b) => { log.created.push(b); return 'blob:fake'; },
    revokeObjectURL: (u) => { log.revoked.push(u); },
  };
  const timers = [];
  const setTimeoutFake = (fn, ms) => { timers.push({ fn, ms }); };
  log.timers = timers;
  return { canvas, env: { navigator: nav, document: doc, URL: url, setTimeout: setTimeoutFake }, log };
}

test('exportSize 9:16 da 1215x2160', () => {
  assert.deepEqual(exportSize('9:16'), { w: 1215, h: 2160 });
});
test('exportSize 4:5 y 1:1', () => {
  assert.deepEqual(exportSize('4:5'), { w: 1728, h: 2160 });
  assert.deepEqual(exportSize('1:1'), { w: 2160, h: 2160 });
});
test('exportSize con formato desconocido usa 4:5 sin lanzar', () => {
  assert.deepEqual(exportSize('7:3'), { w: 1728, h: 2160 });
  assert.deepEqual(exportSize(undefined), { w: 1728, h: 2160 });
  assert.deepEqual(exportSize('abc'), { w: 1728, h: 2160 });
});

test('exportAndShare usa navigator.share con archivo si canShare es true', async () => {
  const shared = [];
  const { canvas, env, log } = fakeEnv({
    canShare: () => true,
    share: async (d) => { shared.push(d); },
  });
  const r = await exportAndShare(canvas, 'Collage 2026-12-15.png', env);
  assert.equal(r, 'shared');
  assert.equal(log.type, 'image/png');
  assert.equal(shared.length, 1);
  assert.equal(shared[0].files.length, 1);
  assert.equal(log.clicks.length, 0);
});

test('exportAndShare descarga el PNG si no hay Web Share', async () => {
  const { canvas, env, log } = fakeEnv({});
  const r = await exportAndShare(canvas, 'Collage 2026-12-15.png', env);
  assert.equal(r, 'downloaded');
  assert.deepEqual(log.clicks, [{ href: 'blob:fake', download: 'Collage 2026-12-15.png' }]);
  assert.deepEqual(log.revoked, [], 'no se libera al instante');
  assert.equal(log.timers.length, 1);
  assert.ok(log.timers[0].ms >= 30000 && log.timers[0].ms === REVOKE_DELAY_MS);
  log.timers[0].fn();
  assert.deepEqual(log.revoked, ['blob:fake']);
});

test('exportAndShare descarga si canShare devuelve false', async () => {
  const { canvas, env, log } = fakeEnv({ canShare: () => false, share: async () => { throw new Error('no'); } });
  assert.equal(await exportAndShare(canvas, 'a.png', env), 'downloaded');
  assert.equal(log.clicks.length, 1);
});

test('AbortError al compartir no descarga y devuelve cancelled', async () => {
  const { canvas, env, log } = fakeEnv({
    canShare: () => true,
    share: async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; },
  });
  assert.equal(await exportAndShare(canvas, 'a.png', env), 'cancelled');
  assert.equal(log.clicks.length, 0);
});

test('NotAllowedError al compartir descarga una sola vez y lo indica', async () => {
  const { canvas, env, log } = fakeEnv({
    canShare: () => true,
    share: async () => { const e = new Error('x'); e.name = 'NotAllowedError'; throw e; },
  });
  assert.equal(await exportAndShare(canvas, 'a.png', env), 'downloaded-after-share-error');
  assert.equal(log.clicks.length, 1);
  assert.equal(log.created.length, 1);
});

test('otro error de share cae a la descarga y lo indica', async () => {
  const { canvas, env, log } = fakeEnv({ canShare: () => true, share: async () => { throw new Error('boom'); } });
  assert.equal(await exportAndShare(canvas, 'a.png', env), 'downloaded-after-share-error');
  assert.equal(log.clicks.length, 1);
});

test('exportErrorMessage: solo muestra errores propios en español', () => {
  assert.equal(exportErrorMessage(new ExportError('Algo en español')), 'Algo en español');
  assert.equal(exportErrorMessage(new TypeError("Cannot read properties of null (reading 'drawImage')")), GENERIC_ERROR);
  assert.equal(exportErrorMessage(undefined), GENERIC_ERROR);
  assert.match(GENERIC_ERROR, /menos fotos/);
});

test('toBlob nulo rechaza con mensaje en español', async () => {
  const { canvas, env } = fakeEnv({ blob: null });
  await assert.rejects(exportAndShare(canvas, 'a.png', env), /No se pudo crear la imagen/);
});

test('exportFileName solo usa letras, dígitos, espacios, punto, guion y guion bajo', () => {
  const n = exportFileName(new Date(2026, 11, 5, 10, 0, 0));
  assert.equal(n, 'Collage 2026-12-05.png');
  assert.match(n, /^[A-Za-z0-9 ._-]+$/);
});

/* ---------- Piezas reutilizables: toBlob, download, shareOrDownload ---------- */

const mkFile = (name) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });

test('exportAndShare pasa a navigator.share un File real con nombre, tipo y título', async () => {
  const calls = { canShare: [], share: [] };
  const { canvas, env } = fakeEnv({
    canShare: (d) => { calls.canShare.push(d); return true; },
    share: async (d) => { calls.share.push(d); },
  });
  await exportAndShare(canvas, 'Collage 2026-12-15.png', env);
  assert.equal(calls.share.length, 1);
  const [file] = calls.share[0].files;
  assert.ok(file instanceof File);
  assert.equal(file.name, 'Collage 2026-12-15.png');
  assert.equal(file.type, 'image/png');
  assert.equal(calls.share[0].title, 'Collage');
  assert.equal(calls.canShare.length, 1);
  assert.deepEqual(calls.canShare[0], { files: [file] });
});

test('exportAndShare usa env.File si se inyecta', async () => {
  const made = [];
  class FakeFile { constructor(parts, name, opts) { this.parts = parts; this.name = name; this.type = opts.type; made.push(this); } }
  const shared = [];
  const { canvas, env } = fakeEnv({ canShare: () => true, share: async (d) => { shared.push(d); } });
  await exportAndShare(canvas, 'a.png', { ...env, File: FakeFile });
  assert.equal(made.length, 1);
  assert.equal(shared[0].files[0], made[0]);
});

test('no se llama a share cuando canShare es false', async () => {
  let shareCalls = 0;
  const { canvas, env, log } = fakeEnv({ canShare: () => false, share: async () => { shareCalls++; } });
  assert.equal(await exportAndShare(canvas, 'a.png', env), 'downloaded');
  assert.equal(shareCalls, 0);
  assert.equal(log.clicks.length, 1);
});

test('toBlob entrega un PNG y rechaza con ExportError si el lienzo no da imagen', async () => {
  const blob = await toBlob({ toBlob: (cb, type) => cb({ type }) });
  assert.equal(blob.type, 'image/png');
  await assert.rejects(toBlob({ toBlob: (cb) => cb(null) }), (e) => e instanceof ExportError);
});

test('download crea el enlace, hace clic y libera la URL tras REVOKE_DELAY_MS', () => {
  const { env, log } = fakeEnv({});
  download({ size: 1 }, 'x.png', env);
  assert.deepEqual(log.clicks, [{ href: 'blob:fake', download: 'x.png' }]);
  assert.deepEqual(log.revoked, []);
  assert.equal(log.timers[0].ms, REVOKE_DELAY_MS);
  log.timers[0].fn();
  assert.deepEqual(log.revoked, ['blob:fake']);
});

test('shareOrDownload con varios archivos llama a share UNA vez con todos en orden', async () => {
  const shared = [];
  const { env, log } = fakeEnv({ canShare: () => true, share: async (d) => { shared.push(d); } });
  const files = [mkFile('c 1.png'), mkFile('c 2.png'), mkFile('c 3.png')];
  assert.equal(await shareOrDownload(files, env, { title: 'Carrusel' }), 'shared');
  assert.equal(shared.length, 1);
  assert.deepEqual(shared[0].files.map((f) => f.name), ['c 1.png', 'c 2.png', 'c 3.png']);
  assert.equal(shared[0].title, 'Carrusel');
  assert.equal(log.clicks.length, 0);
});

test('shareOrDownload sin Web Share descarga cada archivo con su nombre, en orden', async () => {
  const { env, log } = fakeEnv({});
  const files = [mkFile('Collage 2026-12-15 carrusel 1.png'), mkFile('Collage 2026-12-15 carrusel 2.png')];
  assert.equal(await shareOrDownload(files, env), 'downloaded');
  assert.deepEqual(log.clicks.map((c) => c.download), ['Collage 2026-12-15 carrusel 1.png', 'Collage 2026-12-15 carrusel 2.png']);
  assert.match(log.clicks[0].download, /^[A-Za-z0-9 ._-]+$/);
});

test('shareOrDownload: AbortError cancela sin descargar; otro error descarga todo', async () => {
  const abort = fakeEnv({ canShare: () => true, share: async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; } });
  assert.equal(await shareOrDownload([mkFile('a.png'), mkFile('b.png')], abort.env), 'cancelled');
  assert.equal(abort.log.clicks.length, 0);
  const boom = fakeEnv({ canShare: () => true, share: async () => { throw new Error('boom'); } });
  assert.equal(await shareOrDownload([mkFile('a.png'), mkFile('b.png')], boom.env), 'downloaded-after-share-error');
  assert.equal(boom.log.clicks.length, 2);
});

test('exportAndSave siempre descarga y nunca abre la hoja de compartir', async () => {
  let shareCalls = 0, canShareCalls = 0;
  const { canvas, env, log } = fakeEnv({
    canShare: () => { canShareCalls++; return true; },
    share: async () => { shareCalls++; },
  });
  assert.equal(await exportAndSave(canvas, 'a.png', env), 'downloaded');
  assert.equal(shareCalls, 0);
  assert.equal(canShareCalls, 0);
  assert.deepEqual(log.clicks, [{ href: 'blob:fake', download: 'a.png' }]);
});

/* ---------- Marcos ---------- */
import { frameLayout } from '../src/core/frames.js';
import { renderFramed, paintFramedStrip, exportCarousel, carouselStripSize } from '../src/ui/export.js';

// Lienzos falsos que anotan lo que se dibuja y se libera.
function fakeCanvases() {
  const made = [];
  const createCanvas = (w, h) => {
    const c = { width: w, height: h, rects: [], draws: [], toBlob: (cb, type) => cb({ type, w: c.width, h: c.height, id: made.indexOf(c) }) };
    const ctx = {
      fillStyle: '',
      fillRect: (x, y, rw, rh) => c.rects.push([x, y, rw, rh, ctx.fillStyle]),
      drawImage: (...a) => c.draws.push(a),
      save() {}, restore() {}, translate() {},
    };
    c.getContext = () => ctx;
    made.push(c);
    return c;
  };
  return { made, createCanvas };
}

test('exportar con marco mantiene el tamaño del PNG', () => {
  const { made, createCanvas } = fakeCanvases();
  let innerSize = null;
  const out = renderFramed('galeria', 1728, 2160, (c) => { innerSize = [c.width, c.height]; }, { createCanvas });
  assert.equal(out.width, 1728);
  assert.equal(out.height, 2160);
  const { inner } = frameLayout('galeria', 1728, 2160);
  assert.deepEqual(innerSize, [inner.w, inner.h], 'el collage se dibuja a tamaño del interior');
  assert.deepEqual(out.draws[0].slice(1), [inner.x, inner.y], 'y se copia dentro del marco');
  assert.equal(made[1].width, 0, 'el lienzo intermedio se libera');
  assert.ok(out.rects.length >= 2, 'se dibujan las capas del marco');
});

test('renderFramed sin marco pinta directo en un lienzo del tamaño pedido', () => {
  const { made, createCanvas } = fakeCanvases();
  const out = renderFramed('none', 1215, 2160, () => {}, { createCanvas });
  assert.equal(made.length, 1);
  assert.deepEqual([out.width, out.height], [1215, 2160]);
  assert.equal(out.draws.length, 0);
});

test('renderFramed libera los lienzos si el dibujo falla', () => {
  const { made, createCanvas } = fakeCanvases();
  assert.throws(() => renderFramed('negro', 500, 600, () => { throw new Error('x'); }, { createCanvas }), /x/);
  assert.ok(made.every((c) => c.width === 0));
});

test('cada lámina del carrusel lleva su marco y mantiene 1080x1350', async () => {
  const { made, createCanvas } = fakeCanvases();
  const { inner } = frameLayout('galeria', 1080, 1350);
  const size = carouselStripSize(3, 'galeria');
  assert.deepEqual(size, { w: 3 * inner.w, h: inner.h });
  const strip = { width: size.w, height: size.h, getContext: () => ({}) };
  const blobs = await exportCarousel(strip, 3, 'a.png', { createCanvas }, { frame: 'galeria' });
  assert.equal(blobs.length, 3);
  assert.deepEqual(blobs.map((b) => [b.w, b.h]), Array(3).fill([1080, 1350]));
  const framed = made.filter((c) => c.rects.length);
  assert.equal(framed.length, 3);
  for (const [i, c] of framed.entries()) {
    assert.deepEqual(c.draws[0].slice(1), [i * inner.w, 0, inner.w, inner.h, inner.x, inner.y, inner.w, inner.h], `lámina ${i + 1}`);
  }
  assert.ok(made.every((c) => c.width === 0), 'todo se libera');
});

test('carouselStripSize sin marco es la franja de siempre', () => {
  assert.deepEqual(carouselStripSize(3, 'none'), { w: 3240, h: 1350 });
});

test('el marco nunca estira: cada drawImage con origen y destino conserva la proporción', async () => {
  for (const id of ['none', 'galeria', 'negro', 'madera']) {
    const f = fakeCanvases();
    const size = carouselStripSize(3, id);
    await exportCarousel({ width: size.w, height: size.h, getContext: () => ({}) }, 3, 'a.png', { createCanvas: f.createCanvas }, { frame: id });
    const f2 = fakeCanvases();
    const target = f2.createCanvas(603, 400);
    paintFramedStrip(target, id, 3, () => {}, { createCanvas: f2.createCanvas });
    for (const d of [...f.made, ...f2.made].flatMap((c) => c.draws).filter((x) => x.length === 9)) {
      assert.equal(d[3], d[7], `${id}: ancho origen = destino`);
      assert.equal(d[4], d[8], `${id}: alto origen = destino`);
    }
  }
});

test('carrusel sin marco sigue cortando igual que antes', async () => {
  const { made, createCanvas } = fakeCanvases();
  const strip = { width: 2160, height: 1350, getContext: () => ({}) };
  await exportCarousel(strip, 2, 'a.png', { createCanvas }, { frame: 'none' });
  assert.equal(made.length, 2);
  assert.ok(made.every((c) => c.rects.length === 0));
});

test('paintFramedStrip enmarca cada lámina de la vista previa y pinta la franja al tamaño del interior', () => {
  const { made, createCanvas } = fakeCanvases();
  const target = createCanvas(300, 200);
  let tmpSize = null;
  paintFramedStrip(target, 'negro', 2, (c) => { tmpSize = [c.width, c.height]; }, { createCanvas });
  const inner = frameLayout('negro', 150, 200).inner;
  assert.deepEqual(tmpSize, [2 * inner.w, inner.h]);
  const sc = target.draws.filter((d) => d.length === 9);
  assert.equal(sc.length, 2);
  assert.deepEqual(sc[1].slice(1), [inner.w, 0, inner.w, inner.h, 150 + inner.x, inner.y, inner.w, inner.h]);
});
