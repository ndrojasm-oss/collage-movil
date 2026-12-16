import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPwa, UPDATE_MESSAGE } from '../src/ui/pwa.js';

function fakeEnv({ waiting = null, controller = {} } = {}) {
  const listeners = {};
  const reg = { waiting, installing: null, listeners: {}, addEventListener(t, f) { this.listeners[t] = f; } };
  const sw = {
    controller,
    register: async (url, opts) => { sw.registered = [url, opts]; return reg; },
    addEventListener: (t, f) => { listeners[t] = f; },
  };
  const reloads = [];
  return { sw, reg, listeners, reloads, reload: () => reloads.push(1) };
}

test('registra sw.js con ruta relativa', async () => {
  const e = fakeEnv();
  await setupPwa({ serviceWorker: e.sw, showUpdate: () => {}, reload: e.reload });
  assert.equal(e.sw.registered[0], './sw.js');
});

test('sin soporte de service worker no hace nada ni falla', async () => {
  await setupPwa({ serviceWorker: undefined, showUpdate: () => { throw new Error('no'); }, reload: () => {} });
});

test('si ya hay una versión esperando, avisa; al tocar manda SKIP_WAITING y recarga al cambiar el controlador', async () => {
  const posted = [];
  const e = fakeEnv({ waiting: { postMessage: (m) => posted.push(m) } });
  let apply;
  await setupPwa({ serviceWorker: e.sw, showUpdate: (msg, fn) => { assert.equal(msg, UPDATE_MESSAGE); apply = fn; }, reload: e.reload });
  assert.equal(UPDATE_MESSAGE, 'Hay una versión nueva. Toca para actualizar.');
  apply();
  assert.deepEqual(posted, [{ type: 'SKIP_WAITING' }]);
  assert.equal(e.reloads.length, 0);
  e.listeners.controllerchange();
  e.listeners.controllerchange();
  await new Promise((r) => setImmediate(r));
  assert.equal(e.reloads.length, 1);
});

test('una instalación nueva con controlador previo avisa; la primera instalación no', async () => {
  for (const [controller, expected] of [[{}, 1], [null, 0]]) {
    const e = fakeEnv({ controller });
    let shown = 0;
    await setupPwa({ serviceWorker: e.sw, showUpdate: () => shown++, reload: e.reload });
    const worker = { state: 'installing', listeners: {}, addEventListener(t, f) { this.listeners[t] = f; }, postMessage() {} };
    e.reg.installing = worker;
    e.reg.listeners.updatefound();
    worker.state = 'installed';
    worker.listeners.statechange();
    assert.equal(shown, expected);
  }
});

test('no recarga por controllerchange si el usuario no pidió actualizar', async () => {
  const e = fakeEnv();
  await setupPwa({ serviceWorker: e.sw, showUpdate: () => {}, reload: e.reload });
  e.listeners.controllerchange?.();
  assert.equal(e.reloads.length, 0);
});

test('un fallo al registrar no rompe la app', async () => {
  const sw = { controller: null, register: async () => { throw new Error('x'); }, addEventListener() {} };
  await setupPwa({ serviceWorker: sw, showUpdate: () => {}, reload: () => {} });
});

test('al cambiar el controlador espera a guardar antes de recargar', async () => {
  const e = fakeEnv({ waiting: { postMessage() {} } });
  const order = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  await setupPwa({
    serviceWorker: e.sw, showUpdate: (m, fn) => fn(),
    beforeReload: async () => { order.push('guardando'); await gate; order.push('guardado'); return true; },
    reload: () => { order.push('recarga'); e.reloads.push(1); },
  });
  e.listeners.controllerchange();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(order, ['guardando']);
  assert.equal(e.reloads.length, 0);
  release();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(order, ['guardando', 'guardado', 'recarga']);
});

test('si guardar falla (false o error) no se recarga para no perder el trabajo', async () => {
  for (const before of [async () => false, async () => { throw new Error('x'); }]) {
    const e = fakeEnv({ waiting: { postMessage() {} } });
    await setupPwa({ serviceWorker: e.sw, showUpdate: (m, fn) => fn(), beforeReload: before, reload: e.reload });
    e.listeners.controllerchange();
    await new Promise((r) => setImmediate(r));
    assert.equal(e.reloads.length, 0);
  }
});
