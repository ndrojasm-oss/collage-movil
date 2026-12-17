import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROJECT_VERSION, serializeState, restoreState, createProjectStore, storageErrorMessage,
  ProjectStoreError, createSaveQueue, projectAfterDelete, hasWorkToSave, decodeProjectPhotos, decodeProjectOverlays,
} from '../src/core/projects.js';
import { createState, setStyle, setFilter, setText, setCaption, setMode, setSlides } from '../src/ui/steps.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { CAROUSEL_STYLES } from '../src/styles/carousel.js';

// Almacén IndexedDB mínimo en memoria: open/upgrade, transacciones, put/get/delete/getAll.
// failOnPut simula el error de cuota al escribir.
function fakeIdb({ failOnPut = null } = {}) {
  const dbs = new Map();
  let opens = 0;
  const later = (fn) => setTimeout(fn, 0);
  function makeDb(name, stores = new Map()) {
    const db = {
      closed: false, invalidOnce: false, onversionchange: null, onclose: null,
      objectStoreNames: { contains: (n) => stores.has(n) },
      createObjectStore(n, opts) { stores.set(n, { keyPath: opts.keyPath, rows: new Map() }); },
      close() { db.closed = true; },
      transaction(names) {
        if (db.invalidOnce) { db.invalidOnce = false; const e = new Error('cerrando'); e.name = 'InvalidStateError'; throw e; }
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
    get opens() { return opens; },
    db: () => dbs.get('collage-proyectos').db,
    open(name, version) {
      const req = { result: null, error: null, onsuccess: null, onupgradeneeded: null, onerror: null };
      later(() => {
        let entry = dbs.get(name);
        const fresh = !entry;
        if (fresh) { entry = makeDb(name); dbs.set(name, entry); }
        else if (entry.db.closed) { entry = makeDb(name, entry.stores); dbs.set(name, entry); }
        opens++;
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

test('al borrar el proyecto abierto se reinicia el trabajo en pantalla; si es otro, no', () => {
  const open = { id: 'a', name: 'Verano' };
  const same = projectAfterDelete(open, 'a');
  assert.deepEqual(same, { project: { id: null, name: '' }, resetWorking: true });
  const other = projectAfterDelete(open, 'b');
  assert.deepEqual(other, { project: open, resetWorking: false });
  assert.equal(projectAfterDelete({ id: null, name: '' }, 'a').resetWorking, false);
});

test('hasWorkToSave: cualquier estado con al menos una foto se guarda antes de cambiar de proyecto', () => {
  assert.equal(hasWorkToSave(createState(BUILTIN_STYLES)), false);
  assert.equal(hasWorkToSave({ ...createState(BUILTIN_STYLES), photos: [ph('a')] }), true);
  assert.equal(hasWorkToSave(null), false);
});

test('decodeProjectPhotos salta las fotos que no se pueden abrir y cuenta los fallos', async () => {
  const stored = [{ id: 'a', blob: 1 }, { id: 'b', blob: 2 }, { id: 'c', blob: 3 }];
  const meta = new Map([['a', { id: 'a', name: 'a.jpg' }]]);
  const decode = async (blob) => {
    if (blob === 2) throw new Error('rota');
    return { width: 10, height: 20, close() {} };
  };
  const r = await decodeProjectPhotos(stored, meta, decode);
  assert.deepEqual(r.photos.map((p) => p.id), ['a', 'c']);
  assert.equal(r.photos[0].name, 'a.jpg');
  assert.equal(r.photos[0].width, 10);
  assert.equal(r.failed, 1);
  // en el camino parcial los bitmaps devueltos siguen abiertos: los cierra quien los recibe
  const openCount = [];
  const decode3 = async (blob) => { if (blob === 2) throw new Error('rota'); return { width: 1, height: 1, close() { openCount.push(blob); } }; };
  const part = await decodeProjectPhotos(stored, new Map(), decode3);
  assert.deepEqual(openCount, []);
  part.photos.forEach((p) => p.bitmap.close());
  assert.deepEqual(openCount, [1, 3]);
  // todas fallan: error en español y nada queda abierto
  const closed = [];
  const decode2 = async (blob) => { if (blob === 3) throw new Error('x'); return { width: 1, height: 1, close() { closed.push(blob); } }; };
  await assert.rejects(decodeProjectPhotos([{ id: 'z', blob: 3 }], new Map(), decode2), (e) => e instanceof ProjectStoreError && /fotos/.test(e.message));
  assert.deepEqual(closed, []); // ninguna llegó a abrirse, no queda nada sin cerrar
  // sin fotos guardadas no es error
  assert.deepEqual(await decodeProjectPhotos([], new Map(), decode), { photos: [], failed: 0 });
});

test('el almacén se reconecta tras versionchange, cierre o InvalidStateError', async () => {
  const idb = fakeIdb();
  const store = createProjectStore(idb);
  await store.put(project('a', 1));
  assert.equal(idb.opens, 1);
  // otra pestaña pide actualizar: se cierra y se reabre en la siguiente llamada
  const db1 = idb.db();
  db1.onversionchange();
  assert.equal(db1.closed, true);
  assert.equal((await store.get('a')).name, 'Collage a');
  assert.equal(idb.opens, 2);
  // cierre inesperado del navegador
  idb.db().onclose();
  idb.db().closed = true;
  assert.equal((await store.list()).length, 1);
  assert.equal(idb.opens, 3);
  // transaction lanza InvalidStateError (conexión cerrándose): reabre y reintenta una vez
  idb.db().invalidOnce = true;
  assert.equal((await store.list()).length, 1);
  assert.equal(idb.opens, 4);
});

test('open bloqueado da un mensaje en español y permite reintentar', async () => {
  let n = 0;
  const idb = {
    open() {
      n++;
      const req = { onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
      setTimeout(() => req.onblocked && req.onblocked({}), 0);
      return req;
    },
  };
  const store = createProjectStore(idb);
  await assert.rejects(store.list(), (e) => e instanceof ProjectStoreError && /pestañas/.test(e.message));
  await assert.rejects(store.list(), ProjectStoreError);
  assert.equal(n, 2);
});

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

test('la cola de guardado serializa guardados y borrados y no resucita un proyecto borrado', async () => {
  const q = createSaveQueue();
  const log = [];
  const gate = deferred();
  // guardado en curso del proyecto 'a'
  const s1 = q.save('a', async () => { log.push('guardar a: empieza'); await gate.promise; log.push('guardar a: termina'); });
  // el borrado de 'a' espera a que termine el guardado en curso
  const del = q.remove('a', async () => { log.push('borrar a'); });
  // guardado encolado después del borrado, de una foto de 'a': se salta
  const s2 = q.save('a', async () => { log.push('guardar a (resucitado)'); });
  // otro proyecto y uno nuevo sin id siguen guardándose
  const s3 = q.save('b', async () => { log.push('guardar b'); });
  const s4 = q.save(null, async () => { log.push('guardar nuevo'); });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ['guardar a: empieza']);
  gate.resolve();
  await Promise.all([s1, del, s2, s3, s4]);
  assert.deepEqual(log, ['guardar a: empieza', 'guardar a: termina', 'borrar a', 'guardar b', 'guardar nuevo']);
});

test('la cola de guardado propaga el error de cada tarea sin bloquear la siguiente', async () => {
  const q = createSaveQueue();
  const bad = q.save('a', async () => { throw new Error('cuota'); });
  const ok = q.save('a', async () => 'bien');
  await assert.rejects(bad, /cuota/);
  assert.equal(await ok, 'bien');
  await assert.rejects(q.remove('x', async () => { throw new Error('fallo'); }), /fallo/);
  assert.equal(await q.save('x', async () => 'tras fallo'), 'tras fallo'); // un borrado fallido no deja el id marcado
});

test('si open ya fue rechazado por onblocked y luego tiene éxito, esa conexión se cierra y no se guarda', async () => {
  const inner = fakeIdb();
  const late = { closed: 0, close() { this.closed++; }, objectStoreNames: { contains: () => true } };
  let calls = 0;
  const idb = {
    open(name, version) {
      calls++;
      if (calls > 1) return inner.open(name, version);
      const req = { result: late, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
      setTimeout(() => req.onblocked && req.onblocked({}), 0);
      setTimeout(() => req.onsuccess && req.onsuccess({ target: req }), 10);
      return req;
    },
  };
  const store = createProjectStore(idb);
  await assert.rejects(store.list(), (e) => e.code === 'bloqueado');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(late.closed, 1);
  assert.deepEqual(await store.list(), []); // reabre con una conexión nueva, no con la tardía
  assert.equal(calls, 2);
});

test('restoreState reconoce un estilo de pack instalado y, si falta, vuelve al primero como antes', () => {
  const pack = { id: 'pack-uno', name: 'Uno', version: 1, formats: ['4:5'], background: '#111', cells: [{ x: 0, y: 0, w: 1, h: 1 }] };
  const list = [...BUILTIN_STYLES, pack];
  const data = { mode: 'collage', styleId: 'pack-uno', format: '4:5' };
  const ok = restoreState(data, [], list, CAROUSEL_STYLES);
  assert.equal(ok.styleId, 'pack-uno');
  const missing = restoreState(data, [], BUILTIN_STYLES, CAROUSEL_STYLES);
  assert.notEqual(missing.styleId, 'pack-uno');
  assert.ok(BUILTIN_STYLES.some((s) => s.id === missing.styleId));
  const car = { ...pack, id: 'pack-car', slides: 2 };
  const rc = restoreState({ mode: 'carrusel', slides: 2, styleId: 'pack-car' }, [], BUILTIN_STYLES, [...CAROUSEL_STYLES, car]);
  assert.equal(rc.styleId, 'pack-car');
});

import { shouldAutosave, createAutosaver } from '../src/core/projects.js';

test('shouldAutosave: con fotos, desde cualquier paso', () => {
  const s = createState(BUILTIN_STYLES);
  const withPhoto = { ...s, photos: [{ id: 'a', width: 1, height: 1 }] };
  assert.equal(shouldAutosave(s), false);
  for (const step of [1, 2, 3, 4]) assert.equal(shouldAutosave({ ...withPhoto, step }), true);
  assert.equal(shouldAutosave({ ...s, step: 3 }), false, 'sin fotos no hay nada que guardar');
  assert.equal(shouldAutosave(null), false);
});

test('el guardado al ocultar la página no crea proyectos duplicados y no repite si no hubo cambios', async () => {
  const queue = createSaveQueue();
  const project = { id: null };
  const created = [];
  const save = (snap) => queue.save(project.id, async () => {
    const id = project.id || `proj-${created.length + 1}`;
    if (!project.id) created.push(id);
    project.id = id;
  });
  const auto = createAutosaver(save);
  const s1 = { ...createState(BUILTIN_STYLES), step: 3, photos: [{ id: 'a', width: 1, height: 1 }] };
  const p1 = auto.run(s1), p2 = auto.run(s1); // visibilitychange y pagehide seguidos
  await Promise.all([p1, p2]);
  assert.deepEqual(created, ['proj-1']);
  const s2 = { ...s1, gap: 5 };
  await auto.run(s2);
  assert.deepEqual(created, ['proj-1'], 'reutiliza el proyecto');
  assert.equal(await auto.run(s2), false, 'mismo estado: no se guarda otra vez');
  assert.equal(await auto.run({ ...s1, gap: 7, step: 1 }), true, 'también se guarda desde el paso 1 (Estilo)');
});

test('si el guardado automático falla, no lanza y se puede reintentar', async () => {
  let fail = true, calls = 0;
  const auto = createAutosaver(async () => { calls++; if (fail) throw new Error('cuota'); });
  const s = { ...createState(BUILTIN_STYLES), step: 2, photos: [{ id: 'a', width: 1, height: 1 }] };
  assert.equal(await auto.run(s), false);
  fail = false;
  assert.equal(await auto.run(s), true);
  assert.equal(calls, 2);
});

import { createPersistRequester } from '../src/core/projects.js';

test('persist se pide una sola vez, solo si existe, y un fallo se ignora', async () => {
  let calls = 0;
  const req = createPersistRequester(() => ({ persist: async () => { calls++; return true; } }));
  await req(); await req(); await req();
  assert.equal(calls, 1);
  await assert.doesNotReject(createPersistRequester(() => undefined)());
  await assert.doesNotReject(createPersistRequester(() => ({}))());
  await assert.doesNotReject(createPersistRequester(() => ({ persist: async () => { throw new Error('no'); } }))());
  await assert.doesNotReject(createPersistRequester(() => { throw new Error('no'); })());
});

import { releaseWhenSaved } from '../src/core/projects.js';

test('pagehide: no se liberan las fotos mientras un guardado en curso o encolado las necesita, y se liberan al terminar', async () => {
  const q = createSaveQueue();
  const log = [];
  const gate = deferred();
  const s1 = q.save(null, async () => { log.push('guardar 1: empieza'); await gate.promise; log.push('guardar 1: termina'); });
  const s2 = q.save(null, async () => { log.push('guardar 2'); });
  const done = releaseWhenSaved(q, () => log.push('liberar'));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ['guardar 1: empieza'], 'no libera con el guardado en curso');
  gate.resolve();
  await Promise.all([s1, s2, done]);
  assert.deepEqual(log, ['guardar 1: empieza', 'guardar 1: termina', 'guardar 2', 'liberar']);
});

test('pagehide: sin guardado pendiente se liberan las fotos de inmediato; un guardado fallido no impide liberar', async () => {
  const q = createSaveQueue();
  let released = 0;
  releaseWhenSaved(q, () => { released++; });
  assert.equal(released, 1, 'síncrono si la cola está libre');
  const bad = q.save(null, async () => { throw new Error('cuota'); });
  const done = releaseWhenSaved(q, () => { released++; });
  assert.equal(released, 1);
  await assert.rejects(bad, /cuota/);
  await done;
  assert.equal(released, 2);
  assert.equal(q.pending(), 0);
});

test('serializeState/restoreState conservan fonts y un proyecto antiguo sin fonts abre con {}', async () => {
  const { setFont } = await import('../src/ui/steps.js');
  let s = createState(BUILTIN_STYLES);
  assert.deepEqual(s.fonts, {});
  s = setFont(setFont(s, 'title', 'pacifico'), 'subtitle', 'caveat');
  const data = JSON.parse(JSON.stringify(serializeState(s)));
  assert.deepEqual(restoreState(data, [ph('a')]).fonts, { title: 'pacifico', subtitle: 'caveat' });
  const old = { ...data }; delete old.fonts;
  assert.deepEqual(restoreState(old, [ph('a')]).fonts, {});
  // valores no válidos se descartan
  assert.deepEqual(restoreState({ ...data, fonts: { title: 'comic', subtitle: 7, caption: 'caveat' } }, []).fonts, {});
  assert.deepEqual(restoreState({ ...data, fonts: 'x' }, []).fonts, {});
});

test('projects conserva backdropPhotoId; proyectos viejos o con id desconocido dan null', () => {
  let s = createState(BUILTIN_STYLES);
  s = { ...s, photos: [ph('a'), ph('b')], backdropPhotoId: 'b' };
  const data = JSON.parse(JSON.stringify(serializeState(s)));
  assert.equal(data.backdropPhotoId, 'b');
  assert.equal(restoreState(data, [ph('a'), ph('b')]).backdropPhotoId, 'b');
  // id que no está entre las fotos restauradas
  assert.equal(restoreState(data, [ph('a')]).backdropPhotoId, null);
  assert.equal(restoreState({ ...data, backdropPhotoId: 7 }, [ph('a'), ph('b')]).backdropPhotoId, null);
  // proyecto guardado antes de existir el campo
  const old = { ...data }; delete old.backdropPhotoId;
  assert.equal(restoreState(old, [ph('a'), ph('b')]).backdropPhotoId, null);
  assert.equal(serializeState(createState(BUILTIN_STYLES)).backdropPhotoId, null);
});

/* ---------- Sellos ---------- */
const stampOf = (id, extra = {}) => ({ id, bitmap: { close() {} }, width: 300, height: 150, x: 0.4, y: 0.7, scale: 0.35, opacity: 0.8, ...extra });

test('serializeState guarda la posición de cada sello y restoreState los recupera sin bitmaps en los datos', () => {
  const s = { ...createState(BUILTIN_STYLES), overlays: [stampOf('o1'), stampOf('o2', { x: 0.1, opacity: 0.3 })] };
  const data = JSON.parse(JSON.stringify(serializeState(s)));
  assert.ok(!JSON.stringify(data.overlays).includes('bitmap'));
  assert.deepEqual(data.overlays[0], { id: 'o1', width: 300, height: 150, x: 0.4, y: 0.7, scale: 0.35, opacity: 0.8 });
  const back = restoreState(data, [], BUILTIN_STYLES, CAROUSEL_STYLES, [stampOf('o2', { x: 9 }), stampOf('o1')]);
  assert.deepEqual(back.overlays.map((o) => o.id), ['o1', 'o2']);
  assert.equal(back.overlays[0].x, 0.4);
  assert.equal(back.overlays[1].x, 0.1);
  assert.equal(back.overlays[1].opacity, 0.3);
  assert.ok(back.overlays[0].bitmap);
});

test('un proyecto antiguo sin sellos abre con overlays vacío', () => {
  assert.deepEqual(restoreState({ version: 1, photos: [] }, []).overlays, []);
  assert.deepEqual(restoreState(null, []).overlays, []);
  assert.deepEqual(restoreState({ version: 1, overlays: 'x' }, [], BUILTIN_STYLES, CAROUSEL_STYLES, [stampOf('o1')]).overlays.map((o) => o.id), ['o1']);
  assert.deepEqual(serializeState(createState(BUILTIN_STYLES)).overlays, []);
});

test('restoreState recorta datos de sellos fuera de rango y limita a 3', () => {
  const data = { version: 1, overlays: [{ id: 'a', x: 4, y: -1, scale: 50, opacity: 0 }] };
  const list = ['a', 'b', 'c', 'd'].map((id) => stampOf(id));
  const back = restoreState(data, [], BUILTIN_STYLES, CAROUSEL_STYLES, list);
  assert.equal(back.overlays.length, 3);
  assert.deepEqual([back.overlays[0].x, back.overlays[0].y, back.overlays[0].scale, back.overlays[0].opacity], [1, 0, 1, 0.1]);
});

test('el almacén guarda los sellos como blobs aparte, los recupera, no deja huérfanos y los duplica', async () => {
  const store = createProjectStore(fakeIdb());
  await store.put(project('a', 100, { overlays: [{ id: 'o1', blob: blob('png1') }, { id: 'o2', blob: blob('png2') }] }));
  const got = await store.get('a');
  assert.deepEqual(got.overlays.map((o) => o.id), ['o1', 'o2']);
  assert.equal(await got.overlays[1].blob.text(), 'png2');
  assert.deepEqual(got.photos.map((p) => p.id), ['p1', 'p2']); // los sellos no se mezclan con las fotos
  assert.equal((await store.list())[0].photoCount, 2);
  await store.put(project('a', 200, { overlays: [{ id: 'o1', blob: blob('nuevo') }] }));
  assert.deepEqual((await store.get('a')).overlays.map((o) => o.id), ['o1']);
  const copy = await store.duplicate('a');
  assert.equal(await (await store.get(copy.id)).overlays[0].blob.text(), 'nuevo');
  await store.put(project('b', 300));
  assert.deepEqual((await store.get('b')).overlays, []); // proyecto sin sellos
  await store.remove('a');
  assert.equal(await store.get('a'), null);
});

test('decodeProjectOverlays salta el sello que no se decodifica y lo cuenta', async () => {
  const stored = [{ id: 'o1', blob: 'ok' }, { id: 'o2', blob: 'roto' }, { id: 'o3', blob: 'ok' }];
  const decode = async (b) => { if (b === 'roto') throw new Error('x'); return { width: 10, height: 5, close() {} }; };
  const { overlays, failed } = await decodeProjectOverlays(stored, decode);
  assert.deepEqual(overlays.map((o) => o.id), ['o1', 'o3']);
  assert.equal(overlays[0].width, 10);
  assert.equal(failed, 1);
  const none = await decodeProjectOverlays(undefined, decode);
  assert.deepEqual(none, { overlays: [], failed: 0 });
});

test('projects conserva exportFrame y un proyecto antiguo abre sin marco', () => {
  const s = { ...createState(BUILTIN_STYLES), exportFrame: 'madera' };
  const data = JSON.parse(JSON.stringify(serializeState(s)));
  assert.equal(data.exportFrame, 'madera');
  assert.equal(restoreState(data, []).exportFrame, 'madera');
  const old = { ...data }; delete old.exportFrame;
  assert.equal(restoreState(old, []).exportFrame, 'none');
  assert.equal(restoreState({ ...data, exportFrame: 'dorado' }, []).exportFrame, 'none');
  assert.equal(restoreState({ ...data, exportFrame: 7 }, []).exportFrame, 'none');
});

test('projects conserva featured; proyectos viejos abren sin destacadas y los ids que faltan se descartan', () => {
  let s = createState(BUILTIN_STYLES);
  s = { ...s, photos: [ph('a'), ph('b'), ph('c')], featured: new Set(['b', 'c']) };
  const data = JSON.parse(JSON.stringify(serializeState(s)));
  assert.deepEqual(data.featured, ['b', 'c']);
  const back = restoreState(data, [ph('a'), ph('b'), ph('c')]);
  assert.ok(back.featured instanceof Set);
  assert.deepEqual([...back.featured], ['b', 'c']);
  assert.deepEqual([...restoreState(data, [ph('a'), ph('b')]).featured], ['b']);
  const old = { ...data }; delete old.featured;
  assert.deepEqual([...restoreState(old, [ph('a')]).featured], []);
  assert.deepEqual([...restoreState({ ...data, featured: 'b' }, [ph('b')]).featured], []);
  const many = Array.from({ length: 14 }, (_, i) => ph(`p${i}`));
  assert.equal(restoreState({ featured: many.map((p) => p.id) }, many).featured.size, 10);
  assert.deepEqual(serializeState(createState(BUILTIN_STYLES)).featured, []);
});

test('decodeProjectPhotos pasa a decode la posición y el total de fotos guardadas (tamaño de mapa al reabrir)', async () => {
  const stored = [{ id: 'a', blob: 1 }, { id: 'b', blob: 2 }, { id: 'c', blob: 3 }];
  const seen = [];
  await decodeProjectPhotos(stored, new Map(), async (blob, index, count) => { seen.push([blob, index, count]); return { width: 1, height: 1 }; });
  assert.deepEqual(seen, [[1, 0, 3], [2, 1, 3], [3, 2, 3]]);
});

test('projects guarda y restaura rotate; proyecto antiguo → 0', () => {
  let s = createState(BUILTIN_STYLES);
  s = { ...s, selectedPhotoId: 'a', photos: [
    ph('a', { view: { zoom: 2, panX: 0.3, panY: -0.2, rotate: -33.5 } }),
    ph('b', { view: { zoom: 1.5, panX: -0.5, panY: 0.1 } }),
  ] };
  const data = JSON.parse(JSON.stringify(serializeState(s)));
  assert.equal(data.photos[0].view.rotate, -33.5);
  assert.equal('rotate' in data.photos[1].view, false);
  assert.equal('selectedPhotoId' in data, false);
  const back = restoreState(data, [ph('a'), ph('b')]);
  assert.deepEqual(back.photos[0].view, { zoom: 2, panX: 0.3, panY: -0.2, rotate: -33.5 });
  assert.deepEqual(back.photos[1].view, { zoom: 1.5, panX: -0.5, panY: 0.1 });
  assert.equal(back.selectedPhotoId ?? null, null);
  // fuera de rango o inválido: se limita o se ignora
  const odd = restoreState({ ...data, photos: [
    { id: 'a', width: 400, height: 300, view: { zoom: 2, panX: 0, panY: 0, rotate: 999 } },
    { id: 'b', width: 400, height: 300, view: { zoom: 2, panX: 0, panY: 0, rotate: 'x' } },
  ] }, [ph('a'), ph('b')]);
  assert.equal(odd.photos[0].view.rotate, 180);
  assert.deepEqual(odd.photos[1].view, { zoom: 2, panX: 0, panY: 0 });
});

test('projects guarda collageScale; antiguo o malformado -> 0', () => {
  let s = createState(BUILTIN_STYLES);
  s = { ...s, collageScale: 0.6 };
  const data = JSON.parse(JSON.stringify(serializeState(s)));
  assert.equal(data.collageScale, 0.6);
  assert.equal(restoreState(data, []).collageScale, 0.6);
  const old = { ...data }; delete old.collageScale;
  assert.equal(restoreState(old, []).collageScale, 0);
  for (const bad of ['mucho', -1, null, NaN, {}]) assert.equal(restoreState({ ...data, collageScale: bad }, []).collageScale, 0);
  assert.equal(restoreState({ ...data, collageScale: 9 }, []).collageScale, 1);
  assert.equal(serializeState({ ...s, collageScale: undefined }).collageScale, 0);
});
