import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { validateStyle } from '../src/core/style.js';
import { syncPacks, MAX_PACK_BYTES } from '../src/core/packs.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { CAROUSEL_STYLES } from '../src/styles/carousel.js';

const root = new URL('../packs/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('packs.json', root), 'utf8'));
const packFiles = index.packs.map((p) => p.url);
const packs = packFiles.map((f) => ({ file: f, data: JSON.parse(readFileSync(new URL(f, root), 'utf8')) }));
const allStyles = packs.flatMap((p) => p.data.styles.map((s) => ({ file: p.file, s })));

test('cada archivo nombrado en packs.json existe, es un nombre simple y pesa menos de 200 KB', () => {
  assert.ok(packFiles.length >= 2 && packFiles.length <= 3);
  for (const f of packFiles) {
    assert.match(f, /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/, f);
    assert.ok(existsSync(new URL(f, root)), `falta ${f}`);
    assert.ok(statSync(new URL(f, root)).size <= MAX_PACK_BYTES, `${f} demasiado grande`);
  }
});

test('todos los estilos de packs/ pasan validateStyle', () => {
  assert.ok(allStyles.length >= 8, 'al menos 8 estilos');
  for (const { file, s } of allStyles) {
    const v = validateStyle(s);
    assert.ok(v.ok, `${file} ${s.id}: ${v.errors.join('; ')}`);
  }
});

test('ids únicos entre packs y sin chocar con los estilos incluidos', () => {
  const reserved = new Set([...BUILTIN_STYLES, ...CAROUSEL_STYLES].map((s) => s.id));
  const seen = new Set();
  for (const { s } of allStyles) {
    assert.ok(!reserved.has(s.id), `${s.id} choca con un estilo incluido`);
    assert.ok(!seen.has(s.id), `${s.id} repetido`);
    seen.add(s.id);
  }
});

test('cobertura: los tres formatos y al menos 2 carruseles válidos con celdas que cruzan un corte', () => {
  const formats = new Set(allStyles.filter(({ s }) => !s.slides).flatMap(({ s }) => s.formats));
  assert.deepEqual([...formats].sort(), ['1:1', '4:5', '9:16']);
  const car = allStyles.filter(({ s }) => 'slides' in s);
  assert.ok(car.length >= 2);
  for (const { s } of car) {
    assert.deepEqual(s.formats, ['4:5']);
    assert.ok(s.slides >= 2 && s.slides <= 4);
    const crosses = s.cells.some((c) => {
      for (let k = 1; k < s.slides; k++) if (c.x < k / s.slides - 1e-9 && c.x + c.w > k / s.slides + 1e-9) return true;
      return false;
    });
    assert.ok(crosses, `${s.id} no cruza ningún corte`);
  }
});

test('los fondos son grafito/hueso y el único acento es terracota', () => {
  const ok = new Set(['#1E1F22', '#2A2B2F', '#EFEBE4', '#F6F3EE', '#E4DED3', '#D9D3C7', '#C8643C', '#5A5750', '#C9C4B8', '#FAF8F4']);
  for (const { s } of allStyles) {
    assert.ok(ok.has(s.background.toUpperCase()), `${s.id} fondo ${s.background}`);
    for (const d of s.decor || []) if (d.color) assert.ok(ok.has(d.color.toUpperCase()), `${s.id} color ${d.color}`);
  }
});

test('syncPacks instala todo packs/ sin omitir nada', async () => {
  const base = 'https://u.github.io/app/packs/';
  const files = { [`${base}packs.json`]: readFileSync(new URL('packs.json', root), 'utf8') };
  for (const f of packFiles) files[base + f] = readFileSync(new URL(f, root), 'utf8');
  const fetchFn = async (url) => {
    if (!(url in files)) return { ok: false, status: 404, headers: { get: () => null }, text: async () => '' };
    return { ok: true, status: 200, headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'application/json' : null) }, text: async () => files[url] };
  };
  const m = new Map();
  const store = { get: async (id) => m.get(id) || null, put: async (s) => { m.set(s.id, s); }, all: async () => [...m.values()] };
  const r = await syncPacks(fetchFn, store, `${base}packs.json`);
  assert.deepEqual(r.skipped, []);
  assert.deepEqual(r.added.sort(), allStyles.map(({ s }) => s.id).sort());
});

test('ningún estilo de pack repite la geometría de celdas de un estilo incluido', () => {
  const key = (s) => JSON.stringify(s.cells.map((c) => [c.x, c.y, c.w, c.h].map((n) => Math.round(n * 100) / 100)));
  const builtin = new Map([...BUILTIN_STYLES, ...CAROUSEL_STYLES].map((s) => [key(s), s.id]));
  for (const { s } of allStyles) assert.ok(!builtin.has(key(s)), `${s.id} copia la geometría de ${builtin.get(key(s))}`);
});
