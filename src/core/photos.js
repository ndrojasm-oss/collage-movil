// Carga de fotos: orientación EXIF aplicada y reducción antes de pintar.

// Lado mayor al abrir una foto: suficiente para exportar a 2160 px (las celdas son más pequeñas que el lienzo)
// y mucho más ligero en memoria que 4096 con muchas fotos.
export const PHOTO_LOAD_SIDE = 2560;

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
