// Proyectos guardados: serialización del estado (sin bitmaps), restauración tolerante y
// almacén sobre IndexedDB (la fábrica `idb` se inyecta para poder probarlo sin navegador).
import { BUILTIN_STYLES } from '../styles/builtin.js';
import { CAROUSEL_STYLES } from '../styles/carousel.js';
import { isFilterId, clampIntensity } from './filters.js';
import { clampView } from './fit.js';
import { isFontId } from './fonts.js';
import { isFrameId } from './frames.js';
import { MAX_OVERLAYS, clampUnit, clampScale, clampOpacity } from './overlays.js';
import { MAX_FEATURED } from './mosaic.js';
import {
  createState, FONT_SLOTS, FORMATS, SLIDE_COUNTS, CAROUSEL_FORMAT, stylesForFormat, carouselStylesFor,
} from '../ui/steps.js';

export const PROJECT_VERSION = 1;
export const MAX_PHOTO_SIDE = 2048; // lado mayor de las fotos guardadas (JPEG)
export const THUMB_SIDE = 240;      // lado mayor de la miniatura (PNG)

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v, d, max = 60) => (typeof v === 'string' ? v.slice(0, max) : d);

function cleanView(v) {
  if (!isObj(v)) return undefined;
  if (![v.zoom, v.panX, v.panY].every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined;
  const c = clampView(v);
  const out = { zoom: c.zoom, panX: c.panX, panY: c.panY };
  // Giro opcional (proyectos antiguos no lo tienen): grados limitados a −180..180; 0 o inválido no se guarda.
  const rotate = typeof v.rotate === 'number' && Number.isFinite(v.rotate) ? Math.min(180, Math.max(-180, v.rotate)) : 0;
  if (rotate) out.rotate = rotate;
  return out;
}
function cleanDate(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return undefined;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** Datos del proyecto sin bitmaps: ajustes y, por foto, id, tamaño, vista y fecha (en ms). */
export function serializeState(state) {
  const s = state || {};
  return {
    version: PROJECT_VERSION,
    mode: s.mode,
    slides: s.slides,
    saved: s.saved ? { styleId: s.saved.styleId, format: s.saved.format } : null,
    styleId: s.styleId,
    format: s.format,
    gap: s.gap,
    radius: s.radius,
    collageScale: typeof s.collageScale === 'number' && Number.isFinite(s.collageScale) ? Math.min(1, Math.max(0, s.collageScale)) : 0,
    background: s.background ?? null,
    autoPalette: !!s.autoPalette,
    filter: s.filter ? { id: s.filter.id, intensity: s.filter.intensity } : undefined,
    text: s.text ? { title: s.text.title, subtitle: s.text.subtitle } : undefined,
    fonts: s.fonts ? { ...s.fonts } : {},
    backdropPhotoId: s.backdropPhotoId ?? null,
    featured: s.featured instanceof Set ? [...s.featured] : [],
    exportFrame: isFrameId(s.exportFrame) ? s.exportFrame : 'none',
    caption: s.caption ? { enabled: !!s.caption.enabled, place: s.caption.place } : undefined,
    overlays: (Array.isArray(s.overlays) ? s.overlays : []).map((o) => ({
      id: o.id, width: o.width, height: o.height, x: o.x, y: o.y, scale: o.scale, opacity: o.opacity,
    })),
    photos: (s.photos || []).map((p) => {
      const out = { id: p.id, width: p.width, height: p.height };
      if (typeof p.name === 'string') out.name = p.name;
      if (p.view) {
        out.view = { zoom: p.view.zoom, panX: p.view.panX, panY: p.view.panY };
        if (typeof p.view.rotate === 'number' && Number.isFinite(p.view.rotate) && p.view.rotate !== 0) out.view.rotate = p.view.rotate;
      }
      const t = p.date instanceof Date ? p.date.getTime() : NaN;
      if (Number.isFinite(t)) out.date = t;
      return out;
    }),
  };
}

/**
 * Estado a partir de datos guardados y las fotos ya cargadas (con bitmap, mismos ids).
 * Tolera datos viejos, incompletos o con estilos, filtros y modos que ya no existen:
 * lo que falta o no vale toma el valor por defecto y los campos desconocidos se ignoran.
 * `overlays`: sellos ya decodificados ({ id, bitmap, width, height }); su posición sale de data.overlays. Proyecto antiguo -> [].
 */
export function restoreState(data, photos, builtin = BUILTIN_STYLES, carousel = CAROUSEL_STYLES, overlays = []) {
  const d = isObj(data) ? data : {};
  const base = createState(builtin);
  let state = { ...base, step: 3 };

  // Modo, láminas y estilo.
  const slides = SLIDE_COUNTS.includes(d.slides) ? d.slides : base.slides;
  state.slides = slides;
  const carList = carouselStylesFor(slides, carousel);
  if (d.mode === 'carrusel' && carList.length) {
    const style = carList.find((s) => s.id === d.styleId) || carList[0];
    state.mode = 'carrusel';
    state.styleId = style.id;
    state.format = CAROUSEL_FORMAT;
    const sv = isObj(d.saved) ? builtin.find((s) => s.id === d.saved.styleId) : null;
    state.saved = sv ? { styleId: sv.id, format: sv.formats.includes(d.saved.format) ? d.saved.format : sv.formats[0] } : null;
  } else {
    const format = FORMATS.includes(d.format) ? d.format : base.format;
    const style = builtin.find((s) => s.id === d.styleId && s.formats.includes(format))
      || stylesForFormat(builtin, format)[0] || builtin[0];
    if (style) {
      state.styleId = style.id;
      state.format = style.formats.includes(format) ? format : style.formats[0];
    }
  }

  state.gap = num(d.gap, 0, 40, base.gap);
  state.radius = num(d.radius, 0, 48, base.radius);
  state.collageScale = typeof d.collageScale === 'number' && Number.isFinite(d.collageScale) ? Math.min(1, Math.max(0, d.collageScale)) : 0;
  state.background = typeof d.background === 'string' && /^#[0-9a-f]{3,8}$/i.test(d.background) ? d.background : null;
  state.autoPalette = d.autoPalette === true;
  state.palette = null; // se recalcula de las fotos
  state.filter = isObj(d.filter) && isFilterId(d.filter.id)
    ? { id: d.filter.id, intensity: clampIntensity(d.filter.intensity) }
    : { ...base.filter };
  const t = isObj(d.text) ? d.text : {};
  state.text = { title: str(t.title, ''), subtitle: str(t.subtitle, '') };
  const fo = isObj(d.fonts) ? d.fonts : {};
  state.fonts = {};
  for (const slot of FONT_SLOTS) if (isFontId(fo[slot])) state.fonts[slot] = fo[slot];
  const c = isObj(d.caption) ? d.caption : {};
  state.caption = { enabled: c.enabled === true, place: str(c.place, '') };

  // Fotos: en el orden guardado, con su vista y fecha.
  const byId = new Map((Array.isArray(photos) ? photos : []).filter((p) => p && p.id != null).map((p) => [p.id, p]));
  const out = [];
  const meta = Array.isArray(d.photos) ? d.photos : [];
  for (const m of meta) {
    if (!isObj(m) || !byId.has(m.id)) continue;
    const p = byId.get(m.id);
    byId.delete(m.id);
    const view = cleanView(m.view);
    const date = cleanDate(m.date);
    out.push({ ...p, ...(view ? { view } : {}), ...(date ? { date } : {}) });
  }
  for (const p of byId.values()) out.push(p); // fotos sin datos: se conservan al final
  state.photos = out;
  const ovMeta = new Map((Array.isArray(d.overlays) ? d.overlays : []).filter((m) => isObj(m) && m.id != null).map((m) => [m.id, m]));
  const ovById = new Map((Array.isArray(overlays) ? overlays : []).filter((o) => o && o.id != null && o.bitmap).map((o) => [o.id, o]));
  const ovOut = [];
  for (const m of ovMeta.values()) {
    const o = ovById.get(m.id);
    if (!o) continue;
    ovById.delete(m.id);
    ovOut.push({ ...o, x: clampUnit(m.x), y: clampUnit(m.y), scale: clampScale(m.scale), opacity: clampOpacity(m.opacity) });
  }
  for (const o of ovById.values()) ovOut.push({ ...o, x: 0.5, y: 0.5, scale: 0.35, opacity: 1 }); // sin datos: valores por defecto
  state.overlays = ovOut.slice(0, MAX_OVERLAYS);
  state.exportFrame = isFrameId(d.exportFrame) ? d.exportFrame : 'none';
  // Destacadas (mapas): solo ids de fotos restauradas, hasta 10. Proyecto antiguo -> ninguna.
  const ids = new Set(out.map((p) => p.id));
  state.featured = new Set((Array.isArray(d.featured) ? d.featured : []).filter((id) => ids.has(id)).slice(0, MAX_FEATURED));
  state.backdropPhotoId = typeof d.backdropPhotoId === 'string' && out.some((p) => p.id === d.backdropPhotoId) ? d.backdropPhotoId : null;
  return state;
}

/* ---------- Decisiones de flujo (puras, para probarlas sin DOM) ---------- */
/** Se guarda antes de cambiar de proyecto cualquier estado con al menos una foto. */
export function hasWorkToSave(state) {
  return !!state && Array.isArray(state.photos) && state.photos.length > 0;
}
/** Guardado automático (al ocultarse la página): con fotos, desde cualquier paso. */
export function shouldAutosave(state) {
  return hasWorkToSave(state);
}
/**
 * Guarda en segundo plano con `save(state)` (que usa la cola de guardado y reutiliza el id del proyecto).
 * `run` resuelve true si guardó; false si no hacía falta (sin cambios desde el último guardado) o falló.
 */
export function createAutosaver(save) {
  let last = null;
  return {
    async run(state) {
      if (!shouldAutosave(state) || state === last) return false;
      last = state;
      try { await save(state); return true; } catch { if (last === state) last = null; return false; }
    },
  };
}
/** Pide almacenamiento persistente una sola vez (para que Android no borre los proyectos). Nunca lanza. */
export function createPersistRequester(getStorage) {
  let done = false;
  return async function requestPersist() {
    if (done) return;
    done = true;
    try {
      const st = getStorage();
      if (st && typeof st.persist === 'function') await st.persist();
    } catch { /* sin persistencia: no pasa nada */ }
  };
}
/** Tras borrar `deletedId`: si era el proyecto abierto, hay que reiniciar el trabajo en pantalla. */
export function projectAfterDelete(project, deletedId) {
  if (project && project.id != null && project.id === deletedId) {
    return { project: { id: null, name: '' }, resetWorking: true };
  }
  return { project, resetWorking: false };
}
/**
 * Decodifica las fotos guardadas con `decode(blob, index, count)`. Una foto rota se salta y se cuenta;
 * si fallan todas, error en español. Los bitmaps ya abiertos se cierran si todo falla.
 */
export async function decodeProjectPhotos(stored, metaById, decode) {
  const photos = [];
  let failed = 0;
  const list = stored || [];
  for (let i = 0; i < list.length; i++) {
    const ph = list[i];
    try {
      const bitmap = await decode(ph.blob, i, list.length); // posición y total: los mapas se abren más pequeños
      const m = (metaById && metaById.get(ph.id)) || {};
      photos.push({ id: ph.id, ...(typeof m.name === 'string' ? { name: m.name } : {}), bitmap, width: bitmap.width, height: bitmap.height });
    } catch { failed++; }
  }
  if (failed > 0 && photos.length === 0) {
    throw new ProjectStoreError('No se pudieron abrir las fotos de este collage. Puede que estén dañadas.', 'fotos');
  }
  return { photos, failed };
}

/**
 * Decodifica los sellos guardados con `decode(blob)`. Uno roto se salta y se cuenta (no impide abrir el proyecto).
 */
export async function decodeProjectOverlays(stored, decode) {
  const overlays = [];
  let failed = 0;
  for (const o of stored || []) {
    try {
      const bitmap = await decode(o.blob);
      overlays.push({ id: o.id, bitmap, width: bitmap.width, height: bitmap.height });
    } catch { failed++; }
  }
  return { overlays, failed };
}

/**
 * Cola única para guardar y borrar: todo se ejecuta de uno en uno y en orden, así un guardado
 * en curso no puede volver a escribir un proyecto que se está borrando. `save(ownerId, work)` se
 * salta (resuelve undefined) si, al encolarlo, el proyecto dueño ya estaba marcado como borrado.
 */
export function createSaveQueue() {
  let chain = Promise.resolve();
  let pending = 0;
  const deleted = new Set();
  const enqueue = (task) => {
    pending++;
    const p = chain.then(task, task);
    chain = p.catch(() => {}).then(() => { pending--; });
    return p;
  };
  return {
    /** Tareas en curso o encoladas. */
    pending: () => pending,
    /** Resuelve (nunca rechaza) cuando se vacía la cola, incluidas las tareas encoladas mientras tanto. */
    async idle() { while (pending > 0) await chain; },
    save(ownerId, work) {
      // Se decide al encolar: un guardado anterior al borrado se completa antes (la cola es en orden).
      if (ownerId != null && deleted.has(ownerId)) return enqueue(() => undefined);
      return enqueue(work);
    },
    remove(id, doRemove) {
      deleted.add(id); // desde ya, los guardados encolados de este proyecto se saltan
      return enqueue(doRemove).catch((e) => { deleted.delete(id); throw e; });
    },
  };
}

/**
 * Al descargar la página (pagehide) hay que cerrar los bitmaps de las fotos, pero un guardado en curso
 * o encolado aún los necesita para codificarlas: se libera al vaciarse la cola, o ya si no hay nada pendiente.
 */
export function releaseWhenSaved(queue, release) {
  if (queue.pending() === 0) { release(); return Promise.resolve(); }
  return queue.idle().then(release);
}

/* ---------- Almacén ---------- */
const DB_NAME = 'collage-proyectos';
const DB_VERSION = 1;
const MSG_QUOTA = 'No hay espacio suficiente en el móvil para guardar el proyecto. Borra algún collage guardado o libera espacio e inténtalo de nuevo. Lo que ves en pantalla no se ha perdido.';
const MSG_GENERIC = 'No se pudo acceder al almacenamiento del móvil. Lo que ves en pantalla no se ha perdido.';
const MSG_NONE = 'El guardado de proyectos no está disponible en este navegador.';

export class ProjectStoreError extends Error {
  constructor(message, code) { super(message); this.name = 'ProjectStoreError'; this.code = code; }
}

export function isQuotaError(e) {
  return !!e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 'cuota');
}
export function storageErrorMessage(e) {
  // Los errores de la app son ProjectStoreError y traen su mensaje; cualquier otro Error desconocido recibe el genérico.
  if (e instanceof ProjectStoreError) return e.message;
  return isQuotaError(e) ? MSG_QUOTA : MSG_GENERIC;
}
const toStoreError = (e) => (e instanceof ProjectStoreError ? e
  : new ProjectStoreError(storageErrorMessage(e), isQuotaError(e) ? 'cuota' : 'error'));

export function newProjectId() {
  const c = globalThis.crypto;
  if (c && c.randomUUID) return c.randomUUID();
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Id de foto único entre sesiones (los proyectos guardados conservan los suyos; los antiguos 'p1' siguen valiendo). */
export function newPhotoId() {
  const c = globalThis.crypto;
  if (c && c.randomUUID) return c.randomUUID();
  return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Almacén de proyectos. Cada proyecto: { id, name, updatedAt, data, thumb: Blob, photos: [{ id, blob }], overlays?: [{ id, blob }] }.
 * Los datos y la miniatura van en 'projects'; cada foto en 'blobs' con clave `${proyecto}/${foto}`.
 * Escribir es una sola transacción: si falla (cuota), el proyecto anterior queda intacto.
 */
export function createProjectStore(idb) {
  let opening = null;
  let gen = 0;
  const reset = (g) => { if (g === gen) opening = null; };
  const open = () => {
    if (!idb) return Promise.reject(new ProjectStoreError(MSG_NONE, 'no-disponible'));
    if (!opening) {
      const g = ++gen;
      opening = new Promise((resolve, reject) => {
        let req;
        try { req = idb.open(DB_NAME, DB_VERSION); } catch (e) { reject(toStoreError(e)); return; }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'key' });
        };
        let rejected = false;
        req.onsuccess = () => {
          const db = req.result;
          if (rejected) { try { db.close(); } catch { /* ya cerrada */ } return; } // llegó tarde: no se guarda
          // Otra pestaña actualiza el esquema, o el navegador cierra la conexión: soltarla y reabrir luego.
          db.onversionchange = () => { try { db.close(); } catch { /* ya cerrada */ } reset(g); };
          db.onclose = () => reset(g);
          resolve(db);
        };
        req.onerror = () => reject(toStoreError(req.error));
        req.onblocked = () => { rejected = true; reject(new ProjectStoreError('Otras pestañas de la app impiden abrir los proyectos. Ciérralas y vuelve a intentarlo.', 'bloqueado')); };
      }).catch((e) => { reset(g); throw e; });
    }
    return opening;
  };

  // Ejecuta `work(stores, done)` en una transacción y resuelve con done(value) al completarse.
  async function run(mode, work, retry = true) {
    const db = await open();
    let tx;
    try {
      tx = db.transaction(['projects', 'blobs'], mode);
    } catch (e) {
      if (retry && e && e.name === 'InvalidStateError') { opening = null; return run(mode, work, false); }
      throw toStoreError(e);
    }
    return new Promise((resolve, reject) => {
      let value;
      try {
        tx.oncomplete = () => resolve(value);
        tx.onabort = () => reject(toStoreError(tx.error));
        tx.onerror = () => reject(toStoreError(tx.error));
        const stores = { projects: tx.objectStore('projects'), blobs: tx.objectStore('blobs') };
        const fail = (e) => { try { tx.abort(); } catch { /* ya terminada */ } reject(toStoreError(e)); };
        work(stores, (v) => { value = v; }, fail);
      } catch (e) { reject(toStoreError(e)); }
    });
  }
  const onFail = (req, fail) => { req.onerror = () => fail(req.error); };
// Un onsuccess que lanza (p. ej. un put síncrono con error) aborta la transacción en vez de pasar inadvertido.
const safe = (fn, fail) => (...a) => { try { fn(...a); } catch (e) { fail(e); } };

  const summary = (r) => ({
    id: r.id, name: r.name, updatedAt: r.updatedAt, thumb: r.thumb || null,
    photoCount: (r.photoKeys || []).length,
    mode: r.data && r.data.mode === 'carrusel' ? 'carrusel' : 'collage',
  });

  const store = {
    async list() {
      return run('readonly', ({ projects }, set, fail) => {
        const req = projects.getAll();
        onFail(req, fail);
        req.onsuccess = () => set((req.result || []).map(summary).sort((a, b) => b.updatedAt - a.updatedAt));
      });
    },
    async get(id) {
      return run('readonly', ({ projects, blobs }, set, fail) => {
        const req = projects.get(id);
        onFail(req, fail);
        req.onsuccess = safe(() => {
          const r = req.result;
          if (!r) { set(null); return; }
          const photos = [];
          const overlays = [];
          const keys = r.photoKeys || [];
          const okeys = r.overlayKeys || [];
          const done = () => set({ id: r.id, name: r.name, updatedAt: r.updatedAt, data: r.data, thumb: r.thumb || null, photos: photos.filter(Boolean), overlays: overlays.filter(Boolean) });
          let left = keys.length + okeys.length;
          if (!left) { done(); return; }
          const fetchInto = (list, target) => list.forEach((k, i) => {
            const b = blobs.get(k.key);
            onFail(b, fail);
            b.onsuccess = () => {
              if (b.result) target[i] = { id: k.id, blob: b.result.blob };
              if (--left === 0) done();
            };
          });
          fetchInto(keys, photos);
          fetchInto(okeys, overlays);
        }, fail);
      });
    },
    async put(project) {
      const p = project || {};
      const id = p.id;
      const photoKeys = (p.photos || []).map((x) => ({ id: x.id, key: `${id}/${x.id}` }));
      // Los sellos van en el mismo almacén de blobs con la clave `${proyecto}/ov-${sello}` (sin cambiar el esquema).
      const overlayKeys = (p.overlays || []).map((x) => ({ id: x.id, key: `${id}/ov-${x.id}` }));
      const record = {
        id, name: p.name, updatedAt: Number.isFinite(p.updatedAt) ? p.updatedAt : Date.now(),
        data: p.data, thumb: p.thumb || null, photoKeys, overlayKeys,
      };
      await run('readwrite', ({ projects, blobs }, set, fail) => {
        const old = projects.get(id);
        onFail(old, fail);
        old.onsuccess = safe(() => {
          const keep = new Set([...photoKeys, ...overlayKeys].map((k) => k.key));
          const prev = old.result || {};
          [...(prev.photoKeys || []), ...(prev.overlayKeys || [])].forEach((k) => { if (!keep.has(k.key)) blobs.delete(k.key); });
          (p.photos || []).forEach((x, i) => onFail(blobs.put({ key: photoKeys[i].key, blob: x.blob }), fail));
          (p.overlays || []).forEach((x, i) => onFail(blobs.put({ key: overlayKeys[i].key, blob: x.blob }), fail));
          onFail(projects.put(record), fail);
        }, fail);
      });
      return { id, updatedAt: record.updatedAt };
    },
    async remove(id) {
      await run('readwrite', ({ projects, blobs }, set, fail) => {
        const r = projects.get(id);
        onFail(r, fail);
        r.onsuccess = safe(() => {
          const rec = r.result || {};
          [...(rec.photoKeys || []), ...(rec.overlayKeys || [])].forEach((k) => blobs.delete(k.key));
          projects.delete(id);
        }, fail);
      });
    },
    async duplicate(id, name) {
      const src = await store.get(id);
      if (!src) return null;
      const copy = { ...src, id: newProjectId(), name: name || `${src.name} (copia)`, updatedAt: Date.now() };
      await store.put(copy);
      return { id: copy.id, name: copy.name };
    },
  };
  return store;
}
