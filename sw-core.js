// Logica del service worker, separada de sw.js para poder probarla en node.
// Todas las rutas son relativas al alcance (scope) del worker: la app vive en un subdirectorio de GitHub Pages.
export const SHELL_CACHE = 'collage-shell-v26';
export const PACKS_CACHE = 'collage-packs-v1';
const SHELL_PREFIX = 'collage-shell-';

// Todo lo que la app carga al arrancar. test/sw.test.js comprueba que esta lista y el disco coinciden.
export const SHELL_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './fonts/fraunces-latin-wght-normal.woff2',
  './fonts/inter-latin-wght-normal.woff2',
  './fonts/allura-latin-400-normal.woff2',
  './fonts/amatic-sc-latin-700-normal.woff2',
  './fonts/bebas-neue-latin-400-normal.woff2',
  './fonts/caveat-latin-600-normal.woff2',
  './fonts/dancing-script-latin-600-normal.woff2',
  './fonts/great-vibes-latin-400-normal.woff2',
  './fonts/kaushan-script-latin-400-normal.woff2',
  './fonts/pacifico-latin-400-normal.woff2',
  './fonts/permanent-marker-latin-400-normal.woff2',
  './fonts/playfair-italic-latin-500-italic.woff2',
  './fonts/sacramento-latin-400-normal.woff2',
  './fonts/satisfy-latin-400-normal.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './src/core/carousel.js',
  './src/core/exifdate.js',
  './src/core/filters.js',
  './src/core/fonts.js',
  './src/core/fit.js',
  './src/core/frames.js',
  './src/core/geo.js',
  './src/core/mosaic.js',
  './src/core/overlays.js',
  './src/core/packs.js',
  './src/core/palette.js',
  './src/core/photos.js',
  './src/core/projects.js',
  './src/core/smartcrop.js',
  './src/core/style.js',
  './src/core/zoomfit.js',
  './src/data/countries.js',
  './src/styles/builtin.js',
  './src/styles/carousel.js',
  './src/styles/inspirados.js',
  './src/ui/app.js',
  './src/ui/decor.js',
  './src/ui/export.js',
  './src/ui/fonts.js',
  './src/ui/faces.js',
  './src/ui/gestures.js',
  './src/ui/view.js',
  './src/ui/pwa.js',
  './src/ui/render.js',
  './src/ui/sample.js',
  './src/ui/steps.js',
  './src/ui/theme.css',
];

/** 'shell' (caché primero), 'packs' (red primero) o 'pass' (el navegador decide). */
export function routeFor(request, scope) {
  if (request.method !== 'GET') return 'pass';
  const url = new URL(request.url);
  const base = new URL(scope);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return 'pass';
  const rel = url.pathname.slice(base.pathname.length);
  return /^packs\/[^/]+\.json$/.test(rel) ? 'packs' : 'shell';
}

export function createWorker({ caches, fetch, scope }) {
  const abs = (p) => new URL(p, scope).href;

  async function install() {
    const cache = await caches.open(SHELL_CACHE);
    // cache: 'reload' salta la caché HTTP (GitHub Pages: max-age=600) para no mezclar módulos de dos versiones.
    await cache.addAll(SHELL_FILES.map((p) => new Request(abs(p), { cache: 'reload' })));
  }

  async function activate() {
    for (const name of await caches.keys()) {
      if (name.startsWith(SHELL_PREFIX) && name !== SHELL_CACHE) await caches.delete(name);
    }
  }

  async function fromShell(request) {
    const cache = await caches.open(SHELL_CACHE);
    const hit = await cache.match(request.url);
    if (hit) return hit;
    try {
      return await fetch(request);
    } catch (e) {
      if (request.mode === 'navigate') {
        const home = await cache.match(abs('./index.html'));
        if (home) return home;
      }
      throw e;
    }
  }

  async function fromPacks(request) {
    const cache = await caches.open(PACKS_CACHE);
    try {
      const res = await fetch(request);
      if (res && res.ok) await cache.put(request.url, res.clone());
      return res;
    } catch (e) {
      const hit = await cache.match(request.url);
      if (hit) return hit;
      throw e;
    }
  }

  function handleFetch(request) {
    const route = routeFor(request, scope);
    if (route === 'packs') return fromPacks(request);
    if (route === 'shell') return fromShell(request);
    return null;
  }

  return { install, activate, handleFetch };
}
