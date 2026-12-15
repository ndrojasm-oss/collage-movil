// Estilos de carrusel panorámico. Mismo esquema que un estilo normal (coordenadas
// relativas 0..1 sobre la franja ENTERA) más `slides` (2, 3 o 4) y formats ['4:5'].
// Se escriben en "unidades de lámina": 0..n a lo ancho; así 1.0 es el primer corte.
// Los cortes están en 1, 2, ... n-1. Quedan fuera de BUILTIN_STYLES.
const HUESO = '#EFEBE4';
const GRAFITO = '#1E1F22';
const ACENTO = '#C8643C';

// Celda en unidades de lámina (xu, wu) y fracción de alto (y, h).
const cell = (n, xu, y, wu, h) => ({ x: xu / n, y, w: wu / n, h });

// Título (tamaño relativo al ancho TOTAL: 0.055 de una lámina) y filete de acento.
// El título arranca poco antes de un corte, así que un título largo lo cruza.
const decor = (n, titleXu, titleColor, ruleY) => [
  { type: 'rule', x: 0.1 / n, y: ruleY, w: (n - 0.2) / n, color: ACENTO },
  { type: 'text', slot: 'title', x: titleXu / n, y: ruleY + 0.012, size: 0.055 / n, color: titleColor },
];

const carousel = (id, name, slides, background, cells, decorList) =>
  ({ id, name, version: 1, formats: ['4:5'], slides, background, cells, decor: decorList });

export const CAROUSEL_STYLES = [
  // 2 láminas
  carousel('carrusel-2-horizonte', 'Horizonte', 2, HUESO, [
    cell(2, 0.1, 0.06, 1.8, 0.58),     // cruza el corte
    cell(2, 0.1, 0.67, 0.45, 0.2),
    cell(2, 0.55, 0.67, 0.45, 0.2),
    cell(2, 1.0, 0.67, 0.45, 0.2),
    cell(2, 1.45, 0.67, 0.45, 0.2),
  ], decor(2, 0.7, GRAFITO, 0.895)),
  carousel('carrusel-2-ventanas', 'Ventanas', 2, GRAFITO, [
    cell(2, 0.1, 0.06, 0.55, 0.81),    // dentro de la lámina 1
    cell(2, 0.7, 0.06, 0.6, 0.5),      // cruza
    cell(2, 0.7, 0.58, 0.6, 0.29),     // cruza
    cell(2, 1.35, 0.06, 0.55, 0.81),   // dentro de la lámina 2
  ], decor(2, 0.7, HUESO, 0.895)),

  // 3 láminas
  carousel('carrusel-3-cinta', 'Cinta', 3, GRAFITO, [
    cell(3, 0.1, 0.06, 0.85, 0.76),    // dentro
    cell(3, 0.95, 0.06, 1.1, 0.76),    // cruza los dos cortes
    cell(3, 2.05, 0.06, 0.85, 0.76),   // dentro
  ], decor(3, 0.75, HUESO, 0.875)),
  carousel('carrusel-3-mosaico', 'Mosaico', 3, HUESO, [
    cell(3, 0.1, 0.06, 1.35, 0.81),    // cruza el primer corte
    cell(3, 1.45, 0.06, 0.45, 0.4),    // dentro de la lámina 2
    cell(3, 1.45, 0.47, 0.45, 0.4),    // dentro de la lámina 2
    cell(3, 1.9, 0.06, 1.0, 0.81),     // cruza el segundo corte
  ], decor(3, 1.75, GRAFITO, 0.895)),

  // 4 láminas
  carousel('carrusel-4-secuencia', 'Secuencia', 4, GRAFITO, [
    cell(4, 0.1, 0.06, 1.3, 0.5),      // cruza el corte 1
    cell(4, 1.4, 0.06, 1.2, 0.5),      // cruza el corte 2
    cell(4, 2.6, 0.06, 1.3, 0.5),      // cruza el corte 3
    cell(4, 0.1, 0.58, 0.9, 0.29),     // dentro
    cell(4, 1.0, 0.58, 1.0, 0.29),     // dentro
    cell(4, 2.0, 0.58, 1.0, 0.29),     // dentro
    cell(4, 3.0, 0.58, 0.9, 0.29),     // dentro
  ], decor(4, 1.7, HUESO, 0.895)),
  carousel('carrusel-4-escalera', 'Cumbre', 4, HUESO, [
    cell(4, 0.1, 0.06, 0.9, 0.4),      // dentro de la lámina 1
    cell(4, 0.1, 0.48, 0.9, 0.39),     // dentro de la lámina 1
    cell(4, 1.1, 0.06, 1.8, 0.81),     // cruza el corte 2
    cell(4, 3.0, 0.06, 0.9, 0.4),      // dentro de la lámina 4
    cell(4, 3.0, 0.48, 0.9, 0.39),     // dentro de la lámina 4
  ], decor(4, 1.65, GRAFITO, 0.895)),
];
