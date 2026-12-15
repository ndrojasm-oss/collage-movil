import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROJECT_VERSION, serializeState, restoreState, createProjectStore, storageErrorMessage,
} from '../src/core/projects.js';
import { createState, setStyle, setFilter, setText, setCaption, setMode, setSlides } from '../src/ui/steps.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { CAROUSEL_STYLES } from '../src/styles/carousel.js';

// Almacén IndexedDB mínimo en memoria: open/upgrade, transacciones, put/get/delete/getAll.
// failOnPut simula el error de cuota al escribir.
function fakeIdb({ failOnPut = null } = {}) {
  const dbs = new Map();
  const later = (fn) => setTimeout(fn, 0);
  function makeDb(name) {
    const stores = new Map();
    const db = {
      objectStoreNames: { contains: (n) => stores.has(n) },
      createObjectStore(n, opts) { stores.set(n, { keyPath: opts.keyPath, rows: new Map() }); },
      close() {},
      transaction(names) {
        const list = [].concat(names);
        const tx = { error: null, oncomplete: null, onerror: null, onabort: null };
        let pending = 0;
        let failed = false;
        const settle = () => {
          later(() => {
            if (failed) return;
            if (pending === 0) tx.oncomplete && tx.oncomplete({});
          });
        };
        const request = (fn) => {
          const req = { result: undefined, error: null, onsuccess: null, onerror: null };
          pending++;
          later(() => {
            if (failed) return;
            try { req.result = fn(); } catch (e) {
              failed = true; tx.error = e; req.error = e;
              req.onerror && req.onerror({}); tx.onabort && tx.onabort({});
              return;
            }
            pending--;
            req.onsuccess && req.onsuccess({ target: req });
            settle();
          });
          return req;
        };
        tx.objectStore = (n) => {
          if (!list.includes(n)) throw new Error('almacén fuera de la transacción');
          const s = stores.get(n);
          return {
            put: (v) => request(() => {
              if (failOnPut) { const e = new Error('cuota'); e.name = failOnPut; throw e; }
              s.rows.set(v[s.keyPath], structuredClone(v)); return v[s.keyPath];
            }),
            get: (k) => request(() => (s.rows.has(k) ? structuredClone(s.rows.get(k)) : undefined)),
            delete: (k) => request(() => { s.rows.delete(k); }),
            getAll: () => request(() => [...s.rows.values()].map((v) => structuredClone(v))),
          };
        };
        later(() => { if (pending === 0 && !failed) tx.oncomplete && tx.oncomplete({}); });
        return tx;
      },
    };
    return { db, stores };
  }
  return {
    open(name, version) {
      const req = { result: null, error: null, onsuccess: null, onupgradeneeded: null, onerror: null };
      later(() => {
        let entry = dbs.get(name);
        const fresh = !entry;
        if (fresh) { entry = makeDb(name); dbs.set(name, entry); }
        req.result = entry.db;
        if (fresh && req.onupgradeneeded) req.onupgradeneeded({ target: req });
        req.onsuccess && req.onsuccess({ target: req });
      });
      return req;
    },
  };
}

const ph = (id, extra = {}) => ({ id, bitmap: { close() {} }, width: 400, height: 300, ...extra });

test('serializeState y restoreState conservan estilo, formato, ajustes, filtro, texto y vistas de cada foto', () => {
  let s = createState(BUILTIN_STYLES);
  s = setStyle(s, BUILTIN_STYLES[3].id, BUILTIN_STYLES);
  s = { ...s, gap: 20, radius: 30, background: '#2E3035', autoPalette: true };
  s = setFilter(s, 'vintage', 0.4);
  s = setText(setText(s, 'title', 'Verano'), 'subtitle', 'Playa');
  s = setCaption(s, { enabled: true, place: 'Cádiz' });
  const date = new Date(Date.UTC(2024, 6, 14, 10, 0, 0));
  s = { ...s, photos: [
    ph('a', { name: 'a.jpg', view: { zoom: 2, panX: 0.3, panY: -0.2 }, date }),
    ph('b', { view: { zoom: 1.5, panX: -0.5, panY: 0.1 } }),
    ph('c'),
  ] };
  const data = JSON.parse(JSON.stringify(serializeState(s)));
  assert.equal(data.version, PROJECT_VERSION);
  assert.ok(!JSON.stringify(data).includes('bitmap'));
  const back = restoreState(data, [ph('a'), ph('b'), ph('c')]);
  assert.equal(back.styleId, s.styleId);
  assert.equal(back.format, s.format);
  assert.equal(back.gap, 20);
  assert.equal(back.radius, 30);
  assert.equal(back.background, '#2E3035');
  assert.equal(back.autoPalette, true);
  assert.deepEqual(back.filter, { id: 'vintage', intensity: 0.4 });
  assert.deepEqual(back.text, { title: 'Verano', subtitle: 'Playa' });
  assert.deepEqual(back.caption, { enabled: true, place: 'Cádiz' });
  assert.deepEqual(back.photos.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(back.photos[0].view, { zoom: 2, panX: 0.3, panY: -0.2 });
  assert.deepEqual(back.photos[1].view, { zoom: 1.5, panX: -0.5, panY: 0.1 });
  assert.equal(back.photos[2].view, undefined);
  assert.ok(back.photos[0].date instanceof Date);
  assert.equal(back.photos[0].date.getTime(), date.getTime());
  assert.equal(back.photos[1].date, undefined);
  assert.ok(back.photos[0].bitmap);
});

test('serializeState y restoreState conservan el modo carrusel', () => {
  let s = addSlides();
  function addSlides() {
    let x = createState(BUILTIN_STYLES);
    x = setSlides(x, 4);
    x = setMode(x, 'carrusel');
    return x;
  }
  const back = restoreState(JSON.parse(JSON.stringify(serializeState(s))), []);
  assert.equal(back.mode, 'carrusel');
  assert.equal(back.slides, 4);
  assert.equal(back.styleId, s.styleId);
  assert.equal(back.format, '4:5');
  assert.deepEqual(back.saved, s.saved);
});

test('restoreState con un styleId desconocido usa el primer estilo del formato', () => {
  const data = { version: 1, styleId: 'ya-no-existe', format: '1:1', photos: [] };
  const back = restoreState(data, []);
  const first = BUILTIN_STYLES.find((st) => st.formats.includes('1:1'));
  assert.equal(back.styleId, first.id);
  assert.equal(back.format, '1:1');
  const noFormat = restoreState({ version: 1, styleId: 'x', format: '7:3', photos: [] }, []);
  assert.equal(noFormat.styleId, BUILTIN_STYLES[0].id);
  assert.ok(BUILTIN_STYLES[0].formats.includes(noFormat.format));
  // estilo de carrusel desaparecido: vuelve al primero con ese número de láminas
  const car = restoreState({ version: 1, mode: 'carrusel', slides: 3, styleId: 'nada', photos: [] }, []);
  assert.equal(car.mode, 'carrusel');
  assert.equal(car.styleId, CAROUSEL_STYLES.find((st) => st.slides === 3).id);
  // filtro desconocido: sin filtro
  const f = restoreState({ version: 1, filter: { id: 'inexistente', intensity: 0.5 }, photos: [] }, []);
  assert.deepEqual(f.filter, { id: 'ninguno', intensity: 1 });
});

test('restoreState ignora campos desconocidos y no falla con datos antiguos', () => {
  const base = createState(BUILTIN_STYLES);
  for (const data of [null, undefined, 5, 'x', [], {}, { version: 0 }, { version: 99, futuro: { a: 1 } }]) {
    const back = restoreState(data, []);
    assert.equal(back.styleId, base.styleId);
    assert.deepEqual(back.photos, []);
  }
  const back = restoreState({
    version: 1, raro: true, gap: 'mucho', radius: -5, background: 42, text: { title: 7, extra: 1 },
    filter: 'no', caption: 3, mode: 'otro', slides: 9,
    photos: [{ id: 'a', view: { zoom: 'x' }, date: 'ayer' }, { id: 'a' }, null],
  }, [ph('a')]);
  assert.equal(back.gap, base.gap);
  assert.equal(back.radius, 0);
  assert.equal(back.background, null);
  assert.deepEqual(back.text, { title: '', subtitle: '' });
  assert.deepEqual(back.filter, base.filter);
  assert.deepEqual(back.caption, base.caption);
  assert.equal(back.mode, 'collage');
  assert.equal(back.slides, base.slides);
  assert.equal(back.photos.length, 1);
  assert.equal(back.photos[0].view, undefined);
  assert.equal(back.photos[0].date, undefined);
  assert.equal('raro' in back, false);
});

const blob = (t) => new Blob([t]);
const project = (id, updatedAt, extra = {}) => ({
  id, name: `Collage ${id}`, updatedAt, data: { version: 1 }, thumb: blob('t'), photos: [{ id: 'p1', blob: blob('uno') }, { id: 'p2', blob: blob('dos') }], ...extra,
});

test('el almacén guarda, lista ordenada por fecha, recupera y borra', async () => {
  const store = createProjectStore(fakeIdb());
  assert.deepEqual(await store.list(), []);
  await store.put(project('a', 100));
  await store.put(project('b', 300));
  await store.put(project('c', 200));
  const list = await store.list();
  assert.deepEqual(list.map((p) => p.id), ['b', 'c', 'a']);
  assert.equal(list[0].photoCount, 2);
  assert.ok(!('photos' in list[0]));
  const got = await store.get('a');
  assert.equal(got.name, 'Collage a');
  assert.deepEqual(got.photos.map((p) => p.id), ['p1', 'p2']);
  assert.equal(await got.photos[0].blob.text(), 'uno');
  assert.equal(await store.get('nada'), null);
  // reemplazar con menos fotos no deja huérfanas
  await store.put(project('a', 400, { photos: [{ id: 'p1', blob: blob('nuevo') }] }));
  assert.equal((await store.get('a')).photos.length, 1);
  assert.equal((await store.list())[0].id, 'a');
  await store.remove('a');
  assert.equal(await store.get('a'), null);
  assert.deepEqual((await store.list()).map((p) => p.id), ['b', 'c']);
  await store.remove('inexistente');
  const copy = await store.duplicate('b', 'Copia de b');
  assert.notEqual(copy.id, 'b');
  assert.equal((await store.get(copy.id)).name, 'Copia de b');
  assert.equal((await store.get(copy.id)).photos.length, 2);
  assert.equal(await store.duplicate('nada'), null);
});

test('un error de cuota de almacenamiento devuelve un mensaje en español sin perder el proyecto en pantalla', async () => {
  const idb = fakeIdb();
  const store = createProjectStore(idb);
  await store.put(project('a', 100));
  const full = createProjectStore(fakeIdb({ failOnPut: 'QuotaExceededError' }));
  const mine = project('z', 1);
  const snapshot = JSON.stringify(mine.data);
  await assert.rejects(full.put(mine), (e) => {
    assert.match(e.message, /espacio/i);
    assert.equal(e.code, 'cuota');
    return true;
  });
  assert.equal(JSON.stringify(mine.data), snapshot);
  assert.equal(mine.photos.length, 2);
  assert.match(storageErrorMessage({ name: 'QuotaExceededError' }), /espacio/i);
  assert.match(storageErrorMessage(new Error('otra cosa')), /No se pudo/);
  assert.match(storageErrorMessage(null), /No se pudo/);
  // sin IndexedDB disponible
  const none = createProjectStore(null);
  await assert.rejects(none.list(), /no está disponible/i);
});
