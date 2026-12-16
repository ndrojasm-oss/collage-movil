// Carga de fotos: orientación EXIF aplicada y reducción antes de pintar.
import { MAX_CELLS } from './style.js';

// Lado mayor al abrir una foto: suficiente para exportar a 2160 px (las celdas son más pequeñas que el lienzo)
// y mucho más ligero en memoria que 4096 con muchas fotos.
export const PHOTO_LOAD_SIDE = 2560;

// Mapas (estilos de país, hasta 100 fotos): cada pieza es pequeña, así que basta con 1024 px de lado mayor, y
// con más de 40 fotos ya cargadas las nuevas se abren a 640 px. Memoria decodificada (RGBA, 4 bytes por píxel),
// fotos 4:3: 1024x768 = 3,1 MB y 640x480 = 1,2 MB; 41 x 3,1 + 59 x 1,2 = unos 200 MB con 100 fotos
// (cuadradas: 41 x 4,2 + 59 x 1,6 = unos 270 MB), frente a unos 315-420 MB si todas fueran de 1024 px.
// Al exportar a 2160 px una pieza mide unos 86-100 px con 100 fotos (una destacada, unos 200 px): 640 sobra.
// El estilo se elige antes que las fotos: con un mapa ya elegido las fotos se abren a tamaño de mapa desde el principio;
// con más de MAX_CELLS (24) fotos en total, que solo caben en un mapa, también; y al cambiar a un mapa con más de 24
// fotos las mayores se reducen (mapShrinkPlan). Así, con 100 fotos el pico ronda esos 200-270 MB y nunca 100 x 2560 px (unos 2 GB).
export const MAP_PHOTO_SIDE = 1024;
export const MAP_PHOTO_SIDE_MANY = 640;
export const MAP_MANY_AFTER = 40;

/** Lado de mapa para la foto en la posición `index` (base 0): 1024 hasta la 41.ª y 640 después. */
function mapSideAt(index) {
  return index > MAP_MANY_AFTER ? MAP_PHOTO_SIDE_MANY : MAP_PHOTO_SIDE;
}

/**
 * Lado mayor con el que abrir una foto nueva: mapStyle = el estilo actual es de país; loadedCount = fotos ya
 * cargadas (posición de la nueva); total = fotos que habrá al terminar de cargar las elegidas.
 */
export function photoLoadSide(mapStyle, loadedCount, total = 0) {
  if (!mapStyle && !(total > MAX_CELLS)) return PHOTO_LOAD_SIDE;
  return mapSideAt(loadedCount);
}

/**
 * Fotos que hay que reducir al usar un mapa: solo con más de MAX_CELLS fotos (con menos pueden volver a un collage
 * normal y conviene su resolución). Devuelve [{ index, id, w, h }] de las que pasan del lado de su posición.
 */
export function mapShrinkPlan(isMap, photos) {
  const list = Array.isArray(photos) ? photos : [];
  if (!isMap || list.length <= MAX_CELLS) return [];
  const plan = [];
  list.forEach((p, index) => {
    if (!p || !(p.width > 0 && p.height > 0)) return;
    const { w, h } = downscaleSize(p.width, p.height, mapSideAt(index));
    if (w !== p.width || h !== p.height) plan.push({ index, id: p.id, w, h });
  });
  return plan;
}

/**
 * Una pasada de reducción: toma del plan (getPlan()) cada foto que no esté en `failed` ni se haya intentado ya en esta
 * pasada y llama a shrinkOne(item). shrinkOne devuelve 'ok' (reducida), 'skip' (cambió mientras tanto: no es un fallo) o
 * 'failed'; si rechaza o devuelve 'failed', el id entra en `failed` y las siguientes pasadas lo saltan, de modo que un
 * fallo persistente (p. ej. createImageBitmap sin memoria) no repite la pasada eternamente. Devuelve cuántas reducidas
 * ('ok'): con 0 no hay progreso y no hay que volver a programar otra pasada.
 */
export async function runShrinkPass({ getPlan, failed, shrinkOne, cancelled = () => false }) {
  const tried = new Set();
  let done = 0;
  for (;;) {
    if (cancelled()) break;
    const next = getPlan().find((x) => !tried.has(x.id) && !failed.has(x.id));
    if (!next) break;
    tried.add(next.id);
    let res;
    try { res = await shrinkOne(next); } catch { res = 'failed'; }
    if (res === 'failed') failed.add(next.id);
    else if (res === 'ok') done++;
  }
  return done;
}

/** ¿Hay que programar otra pasada? Sí si avanzó o si se canceló (cambio de proyecto: el nuevo trabajo aún está sin reducir). */
export function shouldReschedule({ done = 0, cancelled = false } = {}) {
  return done > 0 || cancelled === true;
}

/** Lado con el que decodificar la foto `index` de un proyecto guardado de `count` fotos; null = tal cual. */
export function storedPhotoSide(isMap, count, index) {
  if (!isMap && !(count > MAX_CELLS)) return null;
  return mapSideAt(index);
}

/** Copia reducida de un bitmap (lado mayor maxSide) o null si ya cabe. No cierra el original. */
export async function shrinkBitmap(bitmap, maxSide) {
  const { w, h } = downscaleSize(bitmap.width, bitmap.height, maxSide);
  if (w === bitmap.width && h === bitmap.height) return null;
  const small = await createImageBitmap(bitmap, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  return { bitmap: small, width: small.width, height: small.height };
}

/** Decodifica una foto guardada; con maxSide la reduce y cierra la decodificada completa. Devuelve el bitmap. */
export async function decodeStored(blob, maxSide) {
  const full = await createImageBitmap(blob);
  if (maxSide == null) return full;
  let small;
  try { small = await shrinkBitmap(full, maxSide); } catch (e) { full.close?.(); throw e; }
  if (!small) return full;
  full.close?.();
  return small.bitmap;
}

/** Tamaño reducido para que el lado mayor no pase de maxSide; nunca amplía. */
export function downscaleSize(w, h, maxSide) {
  const longSide = Math.max(w, h);
  if (longSide <= maxSide) return { w, h };
  const k = maxSide / longSide;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/**
 * Abre una foto con la orientación EXIF aplicada. Si el lado mayor supera maxSide,
 * la decodifica de nuevo ya reducida y descarta el bitmap completo.
 * Devuelve { bitmap, width, height } (el encuadre `view` lo añade la interfaz).
 */
export async function loadPhoto(file, maxSide = PHOTO_LOAD_SIDE) {
  const fail = () => new Error(`No se pudo abrir la foto: ${file && file.name ? file.name : 'sin nombre'}`);
  let full;
  try {
    full = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw fail();
  }
  const { width, height } = full;
  if (!(width > 0 && height > 0)) { full.close?.(); throw fail(); }
  const { w, h } = downscaleSize(width, height, maxSide);
  if (w === width && h === height) return { bitmap: full, width, height };
  full.close?.();
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: 'from-image', resizeWidth: w, resizeHeight: h, resizeQuality: 'high',
    });
    return { bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    throw fail();
  }
}
