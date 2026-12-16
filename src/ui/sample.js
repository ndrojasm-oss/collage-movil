// Lectura de colores de las fotos para la paleta automática. Solo en el móvil:
// cada foto se reduce a una miniatura de 64 px en un lienzo temporal y se leen
// sus píxeles; nada sale del dispositivo.
const SIDE = 64;
const cache = new Map(); // photo.id -> Uint8ClampedArray | null

export function samplePhoto(photo) {
  if (!photo || !photo.bitmap || !(photo.width > 0) || !(photo.height > 0)) return null;
  if (cache.has(photo.id)) return cache.get(photo.id);
  let data = null;
  try {
    const k = SIDE / Math.max(photo.width, photo.height);
    const w = Math.max(1, Math.round(photo.width * k));
    const h = Math.max(1, Math.round(photo.height * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(photo.bitmap, 0, 0, w, h);
    data = g.getImageData(0, 0, w, h).data;
  } catch { data = null; }
  cache.set(photo.id, data);
  return data;
}

/** Olvida las muestras de estas fotos (las que se descartan). */
export function forgetSamples(ids) {
  for (const id of ids) cache.delete(id);
}

/** Olvida las muestras de todas las fotos salvo las dadas. */
export function retainSamples(ids) {
  const keep = new Set(ids);
  for (const id of [...cache.keys()]) if (!keep.has(id)) cache.delete(id);
}
