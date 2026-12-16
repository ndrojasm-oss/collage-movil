// Marcos al exportar. Puro, sin DOM: solo geometría y colores.
// Cada capa es un rectángulo relleno ({ x, y, w, h, color }); se dibujan en orden y el
// collage se pinta encima, dentro de `inner`.

export const FRAMES = [
  { id: 'none', label: 'Sin marco' },
  { id: 'galeria', label: 'Galería' },
  { id: 'negro', label: 'Negro' },
  { id: 'madera', label: 'Madera clara' },
];

export const FRAME_COLORS = {
  blanco: '#FFFFFF',   // margen de galería, como en las láminas impresas
  negro: '#000000',
  madera: '#C9A27A',
  filete: '#A07C55',   // filete interior de la madera: mismo tono, más oscuro; sin línea hueso (el collage ya contrasta)
};

export const FRAME_IDS = FRAMES.map((f) => f.id);
export const isFrameId = (id) => typeof id === 'string' && FRAME_IDS.includes(id);

// Grosor en píxeles (mínimo 1) a partir de una fracción del lado menor.
const px = (side, frac) => Math.max(1, Math.round(side * frac));

function rect(x, y, w, h, color) { return { x, y, w, h, color }; }

/**
 * Reparto de un lienzo W x H: `inner` es donde va el collage y `layers` lo que se pinta antes.
 * Galería = margen blanco del 7 % del lado menor + marco negro del 1,2 %.
 * Negro = marco negro del 4 %. Madera = marco #C9A27A del 4 % con un filete interior del 0,6 % más oscuro.
 * Un id desconocido o 'none' devuelve el lienzo completo.
 */
export function frameLayout(id, W, H) {
  const side = Math.min(W, H);
  const full = { x: 0, y: 0, w: W, h: H };
  // El interior nunca baja de 1 px, ni siquiera en lienzos diminutos.
  const inset = (t) => {
    const m = Math.max(0, Math.min(t, Math.floor((Math.min(W, H) - 1) / 2)));
    return { m, inner: { x: m, y: m, w: W - 2 * m, h: H - 2 * m } };
  };
  if (id === 'galeria') {
    const margin = px(side, 0.07), line = px(side, 0.012);
    const { m, inner } = inset(margin + line);
    const mm = Math.min(margin, m);
    return { inner, layers: [rect(0, 0, W, H, FRAME_COLORS.blanco), rect(mm, mm, W - 2 * mm, H - 2 * mm, FRAME_COLORS.negro)] };
  }
  if (id === 'negro') {
    const { inner } = inset(px(side, 0.04));
    return { inner, layers: [rect(0, 0, W, H, FRAME_COLORS.negro)] };
  }
  if (id === 'madera') {
    const { m, inner } = inset(px(side, 0.04));
    const fil = Math.min(px(side, 0.006), Math.max(0, m - 1));
    const layers = [rect(0, 0, W, H, FRAME_COLORS.madera)];
    if (fil > 0) layers.push(rect(m - fil, m - fil, W - 2 * (m - fil), H - 2 * (m - fil), FRAME_COLORS.filete));
    return { inner, layers };
  }
  return { inner: full, layers: [] };
}
