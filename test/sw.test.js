import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHELL_CACHE, PACKS_CACHE, SHELL_FILES, routeFor, createWorker } from '../sw-core.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCOPE = 'https://user.github.io/repo/';

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p)); else out.push(p);
  }
  return out;
}
function runtimeFiles() {
  const files = ['index.html', 'manifest.webmanifest'];
  for (const d of ['src', 'fonts', 'icons']) {
    if (existsSync(join(ROOT, d))) files.push(...walk(join(ROOT, d)).map((p) => relative(ROOT, p)).filter((p) => !p.endsWith('.md')));
  }
  return files.sort();
}

// Caché y red falsas
const addAllArgs = [];
function fakeCaches() {
  const stores = new Map();
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (req) => m.get(typeof req === 'string' ? req : req.url),
      put: async (req, res) => { m.set(typeof req === 'string' ? req : req.url, res); },
      addAll: async (reqs) => { for (const u of reqs) { const url = typeof u === 'string' ? u : u.url; m.set(new URL(url, SCOPE).href, new Response('shell:' + url)); addAllArgs.push(u); } },
    };
  };
  return {
    stores,
    open,
    keys: async () => [...stores.keys()],
    delete: async (n) => stores.delete(n),
    match: async (req) => { for (const m of stores.values()) { const h = m.get(req.url); if (h) return h; } return undefined; },
  };
}
const req = (path, o = {}) => ({ url: new URL(path, SCOPE).href, method: 'GET', mode: 'cors', ...o });

test('el service worker precachea todos los archivos de la lista del shell', () => {
  const listed = SHELL_FILES.filter((f) => f !== './').map((f) => f.replace(/^\.\//, ''));
  for (const f of SHELL_FILES) assert.match(f, /^\.\//, `${f} debe ser relativa`);
  const real = runtimeFiles();
  for (const f of real) assert.ok(listed.includes(f), `falta en el precaché: ${f}`);
  for (const f of listed) assert.ok(existsSync(join(ROOT, f)), `la lista nombra un archivo inexistente: ${f}`);
  assert.equal(new Set(SHELL_FILES).size, SHELL_FILES.length, 'sin duplicados');
  assert.ok(SHELL_FILES.includes('./'));
  assert.ok(!listed.some((f) => /^(test|docs|\.superpowers|node_modules|scripts)\//.test(f) || f === 'package.json'));
});

test('la instalación precachea la lista completa en la caché del shell', async () => {
  assert.match(SHELL_CACHE, /^collage-shell-v\d+$/);
  const caches = fakeCaches();
  const w = createWorker({ caches, fetch: async () => { throw new Error('offline'); }, scope: SCOPE });
  await w.install();
  const m = caches.stores.get(SHELL_CACHE);
  assert.equal(m.size, SHELL_FILES.length);
});

test('al activar borra cachés collage-shell antiguas y respeta las demás', async () => {
  const caches = fakeCaches();
  await caches.open('collage-shell-v0'); await caches.open(SHELL_CACHE);
  await caches.open(PACKS_CACHE); await caches.open('otra-cosa');
  await createWorker({ caches, fetch: async () => {}, scope: SCOPE }).activate();
  assert.deepEqual([...caches.stores.keys()].sort(), ['collage-packs-v1', SHELL_CACHE, 'otra-cosa'].sort());
});

test('routeFor clasifica shell, packs y otros', () => {
  assert.equal(routeFor(req('index.html'), SCOPE), 'shell');
  assert.equal(routeFor(req('src/ui/app.js'), SCOPE), 'shell');
  assert.equal(routeFor(req('packs/packs.json'), SCOPE), 'packs');
  assert.equal(routeFor(req('packs/otoño.json'), SCOPE), 'packs');
  assert.equal(routeFor(req('packs/packs.json?x=1'), SCOPE), 'packs');
  assert.equal(routeFor(req('x', { method: 'POST' }), SCOPE), 'pass');
  assert.equal(routeFor({ url: 'https://otro.com/repo/index.html', method: 'GET' }, SCOPE), 'pass');
  assert.equal(routeFor({ url: 'https://user.github.io/otro/a.js', method: 'GET' }, SCOPE), 'pass');
});

test('shell: caché primero, sin tocar la red si está en caché', async () => {
  const caches = fakeCaches();
  const w = createWorker({ caches, fetch: async () => { throw new Error('no debe usarse'); }, scope: SCOPE });
  await w.install();
  const res = await w.handleFetch(req('src/ui/app.js'));
  assert.equal(await res.text(), 'shell:' + SCOPE + 'src/ui/app.js');
});

test('shell: navegaciones desconocidas sin red caen en index.html', async () => {
  const caches = fakeCaches();
  const w = createWorker({ caches, fetch: async () => { throw new Error('offline'); }, scope: SCOPE });
  await w.install();
  const res = await w.handleFetch(req('?utm=1', { mode: 'navigate' }));
  assert.equal(await res.text(), 'shell:' + SCOPE + 'index.html');
});

test('packs.json no se sirve desde la caché de la app', async () => {
  const caches = fakeCaches();
  const shell = await caches.open(SHELL_CACHE);
  await shell.put(req('packs/packs.json'), new Response('viejo-en-shell'));
  let online = true;
  const w = createWorker({ caches, fetch: async () => { if (!online) throw new Error('offline'); return new Response('{"red":1}'); }, scope: SCOPE });
  // con red: respuesta de la red
  assert.equal(await (await w.handleFetch(req('packs/packs.json'))).text(), '{"red":1}');
  // sin red: copia de la caché de packs (la última buena), no la del shell
  online = false;
  assert.equal(await (await w.handleFetch(req('packs/packs.json'))).text(), '{"red":1}');
  assert.ok(!caches.stores.get(SHELL_CACHE).get(req('packs/packs.json').url).bodyUsed);
});

test('packs sin red y sin copia propia falla en vez de usar la caché del shell', async () => {
  const caches = fakeCaches();
  const shell = await caches.open(SHELL_CACHE);
  await shell.put(req('packs/packs.json'), new Response('viejo-en-shell'));
  const w = createWorker({ caches, fetch: async () => { throw new Error('offline'); }, scope: SCOPE });
  await assert.rejects(() => w.handleFetch(req('packs/packs.json')));
});

test('packs: una respuesta de error de la red no pisa la copia buena', async () => {
  const caches = fakeCaches();
  let n = 0;
  const w = createWorker({ caches, fetch: async () => (n++ ? new Response('mal', { status: 500 }) : new Response('bueno')), scope: SCOPE });
  await w.handleFetch(req('packs/packs.json'));
  const bad = await w.handleFetch(req('packs/packs.json'));
  assert.equal(bad.status, 500);
  const stored = caches.stores.get(PACKS_CACHE).get(req('packs/packs.json').url);
  assert.equal(await stored.text(), 'bueno');
});

test('el manifiesto es relativo y completo', () => {
  const m = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.name, 'Collage'); assert.equal(m.short_name, 'Collage'); assert.equal(m.lang, 'es');
  assert.equal(m.display, 'standalone'); assert.equal(m.orientation, 'portrait');
  assert.equal(m.start_url, './'); assert.equal(m.scope, './');
  const css = readFileSync(join(ROOT, 'src/ui/theme.css'), 'utf8');
  assert.equal(m.theme_color.toLowerCase(), css.match(/--grafito:\s*(#[0-9a-f]{6})/i)[1].toLowerCase());
  assert.equal(m.background_color.toLowerCase(), m.theme_color.toLowerCase());
  const sizes = m.icons.map((i) => `${i.sizes}|${i.purpose || 'any'}`).sort();
  assert.deepEqual(sizes, ['192x192|any', '512x512|any', '512x512|maskable']);
  for (const i of m.icons) { assert.match(i.src, /^\.\/icons\//); assert.ok(existsSync(join(ROOT, i.src))); assert.equal(i.type, 'image/png'); }
});

test('index.html enlaza el manifiesto con ruta relativa', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /rel="apple-touch-icon" href="icons\//);
});

test('la instalación salta la caché HTTP del navegador (cache: reload) para no mezclar módulos viejos y nuevos', async () => {
  addAllArgs.length = 0;
  const caches = fakeCaches();
  await createWorker({ caches, fetch: async () => { throw new Error('offline'); }, scope: SCOPE }).install();
  assert.equal(addAllArgs.length, SHELL_FILES.length);
  for (const r of addAllArgs) {
    assert.equal(typeof r, 'object');
    assert.equal(r.cache, 'reload', r.url);
  }
  assert.ok(addAllArgs.some((r) => r.url === new URL('src/ui/app.js', SCOPE).href));
});

test('si el código del shell cambia, SHELL_CACHE debe subir (huella en test/fixtures/shell-hash.json)', async () => {
  const { computeShellHash } = await import('../scripts/shell-hash.mjs');
  const manifest = JSON.parse(readFileSync(join(ROOT, 'test/fixtures/shell-hash.json'), 'utf8'));
  assert.ok(SHELL_CACHE in manifest, `falta la huella de ${SHELL_CACHE}: sube SHELL_CACHE y ejecuta node scripts/shell-hash.mjs`);
  assert.equal(manifest[SHELL_CACHE], computeShellHash(),
    `El código cambió sin subir SHELL_CACHE (${SHELL_CACHE}). Sube la versión en sw-core.js y ejecuta: node scripts/shell-hash.mjs`);
});
