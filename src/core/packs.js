// Packs de estilos descargables. Un pack es SOLO datos JSON (nunca código ni imágenes) y no es de
// confianza: se limita su tamaño, cada estilo se valida y se copia campo a campo antes de guardarlo.
// Una actualización nunca borra ni rompe lo ya guardado: un estilo nuevo solo sustituye al anterior
// si valida y tiene versión mayor. Sin conexión no se toca nada.
//
// Formato del índice (packs/packs.json):  { "packs": [ { "url": "viajes.json" } ] }
// Formato de un pack (packs/viajes.json): { "id", "name", "version", "styles": [ estilo, ... ] }
import { validateStyle } from './style.js';
import { isDecorFont } from './fonts.js';
import { BUILTIN_STYLES } from '../styles/builtin.js';
import { CAROUSEL_STYLES } from '../styles/carousel.js';
import { INSPIRED_STYLES, INSPIRED_CAROUSEL } from '../styles/inspirados.js';

export const INDEX_PATH = 'packs/packs.json';
export const MAX_PACK_BYTES = 200 * 1024;
export const MAX_INDEX_BYTES = 50 * 1024;
export const MAX_PACKS = 50;
export const MAX_STYLES = 200;
const MAX_DECOR = 32;
const PACK_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const reservedIds = () => new Set([...BUILTIN_STYLES, ...CAROUSEL_STYLES, ...INSPIRED_STYLES, ...INSPIRED_CAROUSEL].map((s) => s.id));
const byteLength = (t) => new TextEncoder().encode(t).length;

const copyCell = (c) => {
  const cell = { x: c.x, y: c.y, w: c.w, h: c.h };
  if ('rotate' in c) cell.rotate = c.rotate;
  if ('radius' in c) cell.radius = c.radius;
  if (c.fade) cell.fade = { side: c.fade.side, size: c.fade.size };
  return cell;
};
const copyBox = (b) => ({ x: b.x, y: b.y, w: b.w, h: b.h });
// Solo objetos simples; el renderizador ignora lo desconocido. JSON ida y vuelta: sin prototipos ni funciones.
// Solo 'serif', 'sans' o ids de FONTS; el resto se descarta aunque validateStyle ya lo rechaza.
const copyDecor = (list) => list.filter(isObj).slice(0, MAX_DECOR).map((d) => JSON.parse(JSON.stringify(d)))
  .map((d) => (d.type === 'text' && 'font' in d && !isDecorFont(d.font) ? (({ font, ...rest }) => rest)(d) : d));

/** Copia solo los campos conocidos de un estilo ya validado (nada de campos extra ni decor que no sea objeto). */
export function sanitizeStyle(s) {
  const out = {
    id: s.id, name: s.name, version: s.version, formats: [...s.formats], background: s.background,
    cells: s.cells.map(copyCell),
  };
  if ('slides' in s) out.slides = s.slides;
  if (s.shape && !('slides' in s)) out.shape = { country: s.shape.country, box: copyBox(s.shape.box) }; // un carrusel no es un mapa
  if (s.backdrop) out.backdrop = { source: s.backdrop.source, blur: s.backdrop.blur };
  if (Array.isArray(s.decor)) out.decor = copyDecor(s.decor);
  if (isObj(s.layouts) && !('slides' in s)) { // un carrusel no lleva layouts
    // Disposición por formato: solo box, cells y decor, copiados igual que los del estilo.
    out.layouts = {};
    for (const [f, o] of Object.entries(s.layouts)) {
      if (!s.formats.includes(f) || !isObj(o)) continue;
      const l = {};
      if (isObj(o.box)) l.box = copyBox(o.box);
      if (Array.isArray(o.cells)) l.cells = o.cells.map(copyCell);
      if (Array.isArray(o.decor)) l.decor = copyDecor(o.decor);
      out.layouts[f] = l;
    }
  }
  return out;
}

/** Razón por la que un estilo de pack no se acepta, o '' si vale. */
function rejectReason(s, reserved) {
  const v = validateStyle(s);
  if (!v.ok) return `estilo no válido: ${v.errors[0]}`;
  if (reserved.has(s.id)) return 'el id coincide con un estilo incluido';
  if ('slides' in s && !(s.formats.length === 1 && s.formats[0] === '4:5')) return 'un carrusel solo admite el formato 4:5';
  return '';
}

function cleanInstalled(list, reserved = reservedIds()) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (!rejectReason(s, reserved)) out.push(sanitizeStyle(s));
  }
  return out;
}

/** Estilos guardados que siguen siendo válidos; si el almacén falla, lista vacía (nunca lanza). */
export async function installedStyles(store) {
  try { return cleanInstalled(await store.all()); } catch { return []; }
}

/** Separa estilos instalados en { collage, carousel }, sin ids reservados ni estilos inválidos. */
export function splitInstalled(list) {
  const clean = cleanInstalled(list);
  return { collage: clean.filter((s) => !('slides' in s)), carousel: clean.filter((s) => 'slides' in s) };
}

// URL de un pack del índice: solo un nombre de archivo .json junto al índice (nada absoluto, ni subcarpetas, ni '..').
function resolvePackUrl(entry, indexUrl) {
  if (typeof entry !== 'string' || !PACK_FILE.test(entry)) return null;
  const base = new URL(indexUrl);
  const url = new URL(entry, base);
  const dir = base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1);
  if (url.origin !== base.origin || url.pathname !== dir + entry) return null;
  return url.href;
}

async function readJson(fetchFn, url, maxBytes) {
  const res = await fetchFn(url);
  if (!res || !res.ok) throw new Error(`respuesta ${res ? res.status : 'vacía'}`);
  const type = res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : null;
  if (type && !/json/i.test(type)) throw new Error('el contenido no es JSON');
  const len = Number(res.headers && res.headers.get ? res.headers.get('content-length') : NaN);
  if (Number.isFinite(len) && len > maxBytes) throw new Error('archivo demasiado grande');
  const text = await res.text();
  if (typeof text !== 'string' || byteLength(text) > maxBytes) throw new Error('archivo demasiado grande');
  try { return JSON.parse(text); } catch { throw new Error('JSON roto'); }
}

/**
 * Descarga el índice y los packs y guarda los estilos válidos y más nuevos.
 * Devuelve { added: ids escritos, skipped: [{ id, reason }] }. Nunca lanza: sin conexión no cambia nada.
 */
export async function syncPacks(fetchFn, store, indexUrl, opts = {}) {
  const added = [];
  const skipped = [];
  const reserved = (opts && opts.reserved) || reservedIds();
  const base = new URL(indexUrl, (globalThis.location && globalThis.location.href) || 'http://localhost/').href;

  let index;
  try {
    index = await readJson(fetchFn, base, MAX_INDEX_BYTES);
  } catch (e) {
    // Sin red o sin índice: se queda todo como está. Un índice dañado se anota.
    if (e && (e.message === 'JSON roto' || e.message === 'archivo demasiado grande' || e.message === 'el contenido no es JSON')) {
      skipped.push({ id: INDEX_PATH, reason: e.message });
    }
    return { added, skipped };
  }
  const entries = isObj(index) && Array.isArray(index.packs) ? index.packs.slice(0, MAX_PACKS) : [];
  let budget = MAX_STYLES;

  for (const entry of entries) {
    if (budget <= 0) break;
    const rel = isObj(entry) ? entry.url : entry;
    const label = typeof rel === 'string' ? rel.slice(0, 80) : 'pack';
    const url = resolvePackUrl(rel, base);
    if (!url) { skipped.push({ id: label, reason: 'URL de pack no permitida' }); continue; }
    let pack;
    try { pack = await readJson(fetchFn, url, MAX_PACK_BYTES); } catch (e) {
      skipped.push({ id: label, reason: e && e.message ? e.message : 'no se pudo descargar' });
      continue;
    }
    if (!isObj(pack) || !Array.isArray(pack.styles)) { skipped.push({ id: label, reason: 'el pack no tiene estilos' }); continue; }

    for (const raw of pack.styles) {
      if (budget <= 0) break;
      budget--;
      const id = isObj(raw) && typeof raw.id === 'string' ? raw.id.slice(0, 40) : label;
      const why = rejectReason(raw, reserved);
      if (why) { skipped.push({ id, reason: why }); continue; }
      try {
        const old = await store.get(raw.id);
        if (old && Number.isInteger(old.version) && old.version >= raw.version) {
          skipped.push({ id: raw.id, reason: 'versión ya instalada' });
          continue;
        }
        await store.put(sanitizeStyle(raw));
        added.push(raw.id);
      } catch (e) {
        skipped.push({ id: raw.id, reason: 'no se pudo guardar' });
      }
    }
  }
  return { added, skipped };
}

/* ---------- Almacén sobre IndexedDB (base propia: no toca la de proyectos) ---------- */
const DB_NAME = 'collage-packs';
const DB_VERSION = 1;

export function createPackStore(idb) {
  let opening = null;
  const open = () => {
    if (!idb) return Promise.reject(new Error('IndexedDB no disponible'));
    if (!opening) {
      const p = new Promise((resolve, reject) => {
        let req;
        try { req = idb.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('styles')) db.createObjectStore('styles', { keyPath: 'id' });
        };
        req.onsuccess = () => {
          const db = req.result;
          const drop = () => { if (opening === p) opening = null; };
          db.onversionchange = () => { try { db.close(); } catch { /* ya cerrada */ } drop(); };
          db.onclose = drop;
          resolve(db);
        };
        req.onerror = () => reject(req.error || new Error('no se pudo abrir'));
        req.onblocked = () => reject(new Error('apertura bloqueada'));
      });
      opening = p;
      p.catch(() => { if (opening === p) opening = null; });
    }
    return opening;
  };
  async function run(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      let value;
      try {
        const tx = db.transaction(['styles'], mode);
        tx.oncomplete = () => resolve(value);
        tx.onabort = () => reject(tx.error || new Error('transacción cancelada'));
        tx.onerror = () => reject(tx.error || new Error('error de transacción'));
        const req = work(tx.objectStore('styles'));
        req.onsuccess = () => { value = req.result; };
      } catch (e) { reject(e); }
    });
  }
  return {
    get: async (id) => (await run('readonly', (s) => s.get(id))) || null,
    put: async (style) => { await run('readwrite', (s) => s.put(style)); },
    all: async () => (await run('readonly', (s) => s.getAll())) || [],
  };
}
