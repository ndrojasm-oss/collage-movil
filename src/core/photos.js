// Carga de fotos: orientación EXIF aplicada y reducción antes de pintar.

// Lado mayor al abrir una foto: suficiente para exportar a 2160 px (las celdas son más pequeñas que el lienzo)
// y mucho más ligero en memoria que 4096 con muchas fotos.
export const PHOTO_LOAD_SIDE = 2560;

// Mapas (estilos de país, hasta 100 fotos): cada pieza es pequeña, así que basta con 1024 px de lado mayor, y
// con más de 40 fotos ya cargadas las nuevas se abren a 640 px. Memoria decodificada (RGBA, 4 bytes por píxel),
// fotos 4:3: 1024x768 = 3,1 MB y 640x480 = 1,2 MB; 41 x 3,1 + 59 x 1,2 = unos 200 MB con 100 fotos
// (cuadradas: 41 x 4,2 + 59 x 1,6 = unos 270 MB), frente a unos 315-420 MB si todas fueran de 1024 px.
// Al exportar a 2160 px una pieza mide unos 86-100 px con 100 fotos (una destacada, unos 200 px): 640 sobra.
// Las fotos ya cargadas a más resolución (antes de elegir el mapa) se quedan como están.
export const MAP_PHOTO_SIDE = 1024;
export const MAP_PHOTO_SIDE_MANY = 640;
export const MAP_MANY_AFTER = 40;

/** Lado mayor con el que abrir una foto nueva: mapStyle = el estilo actual es de país; loadedCount = fotos ya cargadas. */
export function photoLoadSide(mapStyle, loadedCount) {
  if (!mapStyle) return PHOTO_LOAD_SIDE;
  return loadedCount > MAP_MANY_AFTER ? MAP_PHOTO_SIDE_MANY : MAP_PHOTO_SIDE;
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
