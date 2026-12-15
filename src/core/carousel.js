// Geometría del carrusel panorámico: una franja ancha que se corta en láminas 4:5.
// Puro, sin DOM.
const EPS = 1e-6;
const SLIDE_RATIO = 4 / 5; // ancho / alto de cada lámina

// Tamaño de la franja completa: lámina 4:5 (1080x1350 por defecto) x número de láminas.
export function panoramaSize(slides, slideLongSide = 1350) {
  const slideW = Math.round(slideLongSide * SLIDE_RATIO);
  return { w: slides * slideW, h: slideLongSide };
}

// Láminas contiguas de una franja w x h. Los bordes se redondean a enteros desde el
// mismo reparto, así que nunca quedan huecos ni solapes aunque w no sea divisible.
export function sliceRects(slides, w, h) {
  const edges = Array.from({ length: slides + 1 }, (_, i) => Math.round((i * w) / slides));
  return Array.from({ length: slides }, (_, i) => ({ x: edges[i], y: 0, w: edges[i + 1] - edges[i], h }));
}

// Índices de las celdas que cruzan algún corte (el corte cae estrictamente dentro).
export function seamCrossings(style, slides) {
  const out = [];
  (style.cells || []).forEach((c, i) => {
    for (let k = 1; k < slides; k++) {
      const seam = k / slides;
      if (c.x < seam - EPS && c.x + c.w > seam + EPS) { out.push(i); break; }
    }
  });
  return out;
}
