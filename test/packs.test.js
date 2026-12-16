import test from 'node:test';
import assert from 'node:assert/strict';
import {
  syncPacks, sanitizeStyle, createPackStore, installedStyles, splitInstalled, MAX_PACK_BYTES, MAX_INDEX_BYTES,
} from '../src/core/packs.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { CAROUSEL_STYLES } from '../src/styles/carousel.js';

const INDEX = 'https://u.github.io/app/packs/packs.json';
const style = (id, version = 1, extra = {}) => ({
  id, name: `Estilo ${id}`, version, formats: ['1:1'], background: '#EFEBE4',
  cells: [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }], ...extra,
});
const carousel = (id, version = 1) => style(id, version, { formats: ['4:5'], slides: 2 });

function memStore(initial = []) {
  const m = new Map(initial.map((s) => [s.id, s]));
  return { m, get: async (id) => m.get(id) || null, put: async (s) => { m.set(s.id, s); }, all: async () => [...m.values()] };
}
// fetch simulado: mapa url -> cuerpo (objeto, texto) o Error
function fakeFetch(files, { type = 'application/json' } = {}) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    if (!(url in files)) return { ok: false, status: 404, headers: { get: () => null }, text: async () => '' };
    const f = files[url];
    if (f instanceof Error) throw f;
    const body = typeof f === 'string' ? f : JSON.stringify(f);
    return { ok: true, status: 200, headers: { get: (h) => (h.toLowerCase() === 'content-type' ? type : null) }, text: async () => body };
  };
  fn.calls = calls;
  return fn;
}
const idx = (...urls) => ({ packs: urls.map((url) => ({ url })) });
const P1 = 'https://u.github.io/app/packs/uno.json';
const P2 = 'https://u.github.io/app/packs/dos.json';

test('instala los estilos válidos de un pack nuevo', async () => {
  const store = memStore();
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { id: 'uno', styles: [style('a'), style('b')] } });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added.sort(), ['a', 'b']);
  assert.deepEqual(r.skipped, []);
  assert.equal(store.m.size, 2);
});

test('ignora un estilo con JSON inválido y instala el resto', async () => {
  const store = memStore();
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [style('a'), { id: 'roto', cells: 'x' }, 7, null, style('c')] } });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added.sort(), ['a', 'c']);
  assert.equal(r.skipped.length, 3);
  assert.ok(r.skipped.every((s) => typeof s.reason === 'string' && s.reason));
});

test('un pack que no es JSON se salta y no impide instalar otros', async () => {
  const store = memStore();
  const f = fakeFetch({ [INDEX]: idx('uno.json', 'dos.json'), [P1]: '{ esto no es json', [P2]: { styles: [style('b')] } });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added, ['b']);
  assert.equal(r.skipped.length, 1);
});

test('ignora un estilo cuyo id coincide con uno incluido', async () => {
  const store = memStore();
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [style(BUILTIN_STYLES[0].id), style(CAROUSEL_STYLES[0].id), style('nuevo')] } });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added, ['nuevo']);
  assert.equal(r.skipped.length, 2);
  assert.ok(!store.m.has(BUILTIN_STYLES[0].id));
});

test('no reinstala si la versión es igual o menor', async () => {
  const old = style('a', 3, { name: 'Guardado' });
  const store = memStore([old]);
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [style('a', 3), style('a', 2)] } });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added, []);
  assert.equal(store.m.get('a').name, 'Guardado');
});

test('actualiza si la versión es mayor', async () => {
  const store = memStore([style('a', 1)]);
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [style('a', 2, { name: 'Nuevo' })] } });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added, ['a']);
  assert.equal(store.m.get('a').version, 2);
  assert.equal(store.m.get('a').name, 'Nuevo');
});

test('una versión mayor inválida deja intacto el estilo guardado', async () => {
  const old = style('a', 1);
  const store = memStore([old]);
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [{ ...style('a', 2), cells: [] }] } });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added, []);
  assert.equal(r.skipped.length, 1);
  assert.deepEqual(store.m.get('a'), old);
});

test('sin conexión devuelve added vacío y no toca lo guardado', async () => {
  const store = memStore([style('a')]);
  let writes = 0;
  const spy = { ...store, put: async (s) => { writes++; return store.put(s); } };
  const r = await syncPacks(fakeFetch({ [INDEX]: new TypeError('Failed to fetch') }), spy, INDEX);
  assert.deepEqual(r, { added: [], skipped: [] });
  assert.equal(writes, 0);
  assert.equal(store.m.size, 1);
  const r2 = await syncPacks(fakeFetch({}), spy, INDEX); // 404
  assert.deepEqual(r2.added, []);
});

test('un fallo al leer o escribir el almacén no lanza y el resto se instala', async () => {
  const store = memStore();
  const flaky = { ...store, put: async (s) => { if (s.id === 'a') throw new Error('cuota'); return store.put(s); } };
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [style('a'), style('b')] } });
  const r = await syncPacks(f, flaky, INDEX);
  assert.deepEqual(r.added, ['b']);
  assert.equal(r.skipped.length, 1);
});

test('rechaza contenido que no es JSON por su content-type', async () => {
  const store = memStore();
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [style('a')] } }, { type: 'text/html' });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added, []);
  assert.equal(store.m.size, 0);
});

test('rechaza URLs de pack absolutas, de otro origen o fuera de packs/', async () => {
  const store = memStore();
  const evil = 'https://evil.example/packs/x.json';
  const files = {
    [INDEX]: idx(evil, '//evil.example/x.json', 'https://u.github.io/app/packs/abs.json', '../app.js', '../packs/otro.json',
      'javascript:alert(1)', 'data:application/json,{}', '/etc/x.json', 'sub/dir.json', 'ok.json', 'noes.txt'),
    [evil]: { styles: [style('e1')] },
    'https://u.github.io/app/packs/abs.json': { styles: [style('e2')] },
    'https://u.github.io/app/packs/ok.json': { styles: [style('bueno')] },
  };
  const f = fakeFetch(files);
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added, ['bueno']);
  assert.deepEqual(f.calls, [INDEX, 'https://u.github.io/app/packs/ok.json']);
  assert.equal(r.skipped.length, 10);
});

test('límites de tamaño: pack de más de 200 KB e índice de más de 50 KB', async () => {
  assert.equal(MAX_PACK_BYTES, 200 * 1024);
  assert.equal(MAX_INDEX_BYTES, 50 * 1024);
  const store = memStore();
  const big = JSON.stringify({ styles: [style('a')], relleno: 'x'.repeat(MAX_PACK_BYTES) });
  let r = await syncPacks(fakeFetch({ [INDEX]: idx('uno.json', 'dos.json'), [P1]: big, [P2]: { styles: [style('b')] } }), store, INDEX);
  assert.deepEqual(r.added, ['b']);
  r = await syncPacks(fakeFetch({ [INDEX]: JSON.stringify({ packs: [], relleno: 'x'.repeat(MAX_INDEX_BYTES) }) }), store, INDEX);
  assert.deepEqual(r.added, []);
  assert.equal(r.skipped.length, 1);
});

test('máximo 50 packs y 200 estilos por sincronización', async () => {
  const store = memStore();
  const files = { [INDEX]: idx(...Array.from({ length: 60 }, (_, i) => `p${i}.json`)) };
  const fetched = [];
  for (let i = 0; i < 60; i++) {
    files[`https://u.github.io/app/packs/p${i}.json`] = { styles: [style(`s${i}`)] };
  }
  const f = fakeFetch(files);
  let r = await syncPacks(f, store, INDEX);
  assert.equal(r.added.length, 50);
  assert.equal(f.calls.length, 51);
  const many = { styles: Array.from({ length: 250 }, (_, i) => style(`m${i}`)) };
  const store2 = memStore();
  r = await syncPacks(fakeFetch({ [INDEX]: idx('uno.json'), [P1]: many }), store2, INDEX);
  assert.equal(r.added.length, 200);
  assert.equal(fetched.length, 0);
});

test('un carrusel con formatos distintos de 4:5 no se instala; uno válido sí', async () => {
  const store = memStore();
  const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [carousel('car-ok'), style('car-mal', 1, { slides: 3 })] } });
  const r = await syncPacks(f, store, INDEX);
  assert.deepEqual(r.added, ['car-ok']);
});

test('sanitizeStyle copia solo campos conocidos y descarta decor que no son objetos', () => {
  const s = sanitizeStyle({ ...style('a'), extra: 'x', __proto__: { z: 1 }, decor: [{ type: 'rule', x: 0, y: 0, w: 1 }, 5, null, 'x', [1]] });
  assert.deepEqual(Object.keys(s).sort(), ['background', 'cells', 'decor', 'formats', 'id', 'name', 'version']);
  assert.equal(s.decor.length, 1);
  assert.deepEqual(sanitizeStyle(style('b', 1, { slides: 3 })).slides, 3);
  assert.ok(!('decor' in sanitizeStyle(style('c'))));
});

test('splitInstalled separa collage y carrusel y descarta ids reservados o inválidos', () => {
  const { collage, carousel: car } = splitInstalled([
    style('a'), carousel('c2'), style(BUILTIN_STYLES[0].id), { id: 'mal' }, null,
  ]);
  assert.deepEqual(collage.map((s) => s.id), ['a']);
  assert.deepEqual(car.map((s) => s.id), ['c2']);
});

test('installedStyles lee del almacén y no lanza si falla', async () => {
  assert.deepEqual((await installedStyles(memStore([style('a')]))).map((s) => s.id), ['a']);
  assert.deepEqual(await installedStyles({ all: async () => { throw new Error('x'); } }), []);
  assert.deepEqual(await installedStyles(null), []);
});

/* ---------- Almacén IndexedDB (fábrica simulada) ---------- */
function fakeIdb({ failOpen = false } = {}) {
  const rows = new Map();
  const names = new Set();
  const later = (fn) => setTimeout(fn, 0);
  const info = { opened: [], upgrades: 0 };
  const db = {
    objectStoreNames: { contains: (n) => names.has(n) },
    createObjectStore: (n) => { names.add(n); },
    close() {},
    transaction() {
      const tx = { oncomplete: null, onerror: null, onabort: null };
      const req = (fn) => {
        const r = { result: undefined, onsuccess: null, onerror: null };
        later(() => { r.result = fn(); r.onsuccess && r.onsuccess(); later(() => tx.oncomplete && tx.oncomplete()); });
        return r;
      };
      tx.objectStore = () => ({
        get: (k) => req(() => (rows.has(k) ? structuredClone(rows.get(k)) : undefined)),
        put: (v) => req(() => { rows.set(v.id, structuredClone(v)); return v.id; }),
        getAll: () => req(() => [...rows.values()].map((v) => structuredClone(v))),
      });
      return tx;
    },
  };
  return {
    info,
    open(name, version) {
      info.opened.push([name, version]);
      const r = { result: db, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      later(() => {
        if (failOpen) { r.error = new Error('no'); r.onerror && r.onerror(); return; }
        if (!names.size) { info.upgrades++; r.onupgradeneeded && r.onupgradeneeded(); }
        r.onsuccess && r.onsuccess();
      });
      return r;
    },
  };
}

test('el almacén usa su propia base collage-packs y guarda, lee y lista', async () => {
  const idb = fakeIdb();
  const store = createPackStore(idb);
  assert.equal(await store.get('a'), null);
  await store.put(style('a'));
  await store.put(style('b', 2));
  assert.equal((await store.get('b')).version, 2);
  assert.deepEqual((await store.all()).map((s) => s.id).sort(), ['a', 'b']);
  assert.ok(idb.info.opened.every(([n]) => n === 'collage-packs'));
  assert.equal(idb.info.upgrades, 1);
});

test('el almacén sin IndexedDB o con apertura fallida rechaza y syncPacks no lanza', async () => {
  for (const idb of [null, fakeIdb({ failOpen: true })]) {
    const store = createPackStore(idb);
    await assert.rejects(store.all());
    const f = fakeFetch({ [INDEX]: idx('uno.json'), [P1]: { styles: [style('a')] } });
    const r = await syncPacks(f, store, INDEX);
    assert.deepEqual(r.added, []);
  }
});

test('sanitizeStyle conserva fade, backdrop y radius por celda y descarta campos extra', () => {
  const raw = style('fade-uno', 1, {
    backdrop: { source: 'chosen', blur: 18, extra: 'x' },
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1, fade: { side: 'left', size: 0.3, otro: 1 }, radius: 40, evil: true },
      { x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  });
  const out = sanitizeStyle(raw);
  assert.deepEqual(out.backdrop, { source: 'chosen', blur: 18 });
  assert.deepEqual(out.cells[0], { x: 0, y: 0, w: 0.5, h: 1, fade: { side: 'left', size: 0.3 }, radius: 40 });
  assert.deepEqual(out.cells[1], { x: 0.5, y: 0, w: 0.5, h: 1 });
  assert.ok(!('backdrop' in sanitizeStyle(style('sin-fondo'))));
});

test('un pack con fade o backdrop fuera de rango se descarta', async () => {
  const files = { 'https://u.github.io/app/packs/packs.json': { packs: [{ url: 'a.json' }] },
    'https://u.github.io/app/packs/a.json': { id: 'a', name: 'A', version: 1, styles: [
      style('mal-fade', 1, { cells: [{ x: 0, y: 0, w: 1, h: 1, fade: { side: 'bottom', size: 5 } }] }),
      style('mal-fondo', 1, { backdrop: { source: 'first', blur: 99 } }),
      style('bien', 1, { backdrop: { source: 'first', blur: 10 } }),
    ] } };
  const store = memStore();
  const res = await syncPacks(fakeFetch(files), store, INDEX);
  assert.deepEqual(res.added, ['bien']);
  assert.equal(res.skipped.length, 2);
});

test('sanitizeStyle conserva shape (solo país y caja) y un pack de país se instala', () => {
  const s = {
    id: 'pais-pack', name: 'País', version: 1, formats: ['9:16'], background: '#111111', cells: [],
    shape: { country: 'espana', box: { x: 0.1, y: 0.1, w: 0.8, h: 0.6, extra: 1 }, raro: true },
  };
  const out = sanitizeStyle(s);
  assert.deepEqual(out.shape, { country: 'espana', box: { x: 0.1, y: 0.1, w: 0.8, h: 0.6 } });
  assert.deepEqual(out.cells, []);
  assert.equal(splitInstalled([s]).collage.length, 1);
  assert.equal(splitInstalled([{ ...s, shape: { country: 'peru', box: s.shape.box } }]).collage.length, 0);
});

test('sanitizeStyle copia layouts por formato campo a campo y descarta lo desconocido', () => {
  const s = style('lay', 1, { formats: ['9:16', '1:1'], decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.9 }],
    layouts: { '9:16': { cells: [{ x: 0, y: 0, w: 0.5, h: 0.5, raro: 1 }, { x: 0.5, y: 0, w: 0.5, h: 0.5, radius: 20 }],
      decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.6 }, 7], otro: true } } });
  const out = sanitizeStyle(s);
  assert.deepEqual(Object.keys(out.layouts), ['9:16']);
  assert.deepEqual(Object.keys(out.layouts['9:16']).sort(), ['cells', 'decor']);
  assert.deepEqual(out.layouts['9:16'].cells, [{ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5, radius: 20 }]);
  assert.deepEqual(out.layouts['9:16'].decor, [{ type: 'text', slot: 'title', x: 0.5, y: 0.6 }]);
  const map = { id: 'pais-lay', name: 'País', version: 1, formats: ['9:16', '1:1'], background: '#111111', cells: [],
    shape: { country: 'colombia', box: { x: 0.1, y: 0.1, w: 0.8, h: 0.6 } }, layouts: { '9:16': { box: { x: 0, y: 0, w: 1, h: 0.7, z: 1 } } } };
  assert.deepEqual(sanitizeStyle(map).layouts, { '9:16': { box: { x: 0, y: 0, w: 1, h: 0.7 } } });
  assert.ok(!('layouts' in sanitizeStyle(style('sin'))));
});

test('un pack no puede usar el id de un estilo inspirado', async () => {
  const { INSPIRED_STYLES, INSPIRED_CAROUSEL } = await import('../src/styles/inspirados.js');
  const ids = [...INSPIRED_STYLES, ...INSPIRED_CAROUSEL].map((s) => s.id);
  const res = splitInstalled(ids.map((id) => style(id)));
  assert.equal(res.collage.length + res.carousel.length, 0);
});

test('sanitizeStyle no copia layouts en un carrusel', () => {
  const s = style('car-lay', 1, { formats: ['4:5'], slides: 2, layouts: { '4:5': { decor: [] } } });
  assert.ok(!('layouts' in sanitizeStyle(s)));
});

test('sanitizeStyle no copia shape en un carrusel', () => {
  const s = sanitizeStyle({ id: 'c', name: 'C', version: 1, formats: ['4:5'], background: '#000000', cells: [{ x: 0, y: 0, w: 1, h: 1 }], slides: 2,
    shape: { country: 'colombia', box: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } } });
  assert.equal('shape' in s, false);
  assert.equal(s.slides, 2);
});
