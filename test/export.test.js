import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportSize, exportFileName, exportAndShare, exportErrorMessage, ExportError, REVOKE_DELAY_MS, GENERIC_ERROR } from '../src/ui/export.js';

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
