// Doce estilos incluidos. Coordenadas relativas (0..1); el hueco entre celdas
// lo aplica computeCells, así que las rejillas teselan el lienzo sin márgenes.
const HUESO = '#EFEBE4';
const GRAFITO = '#1E1F22';
const ARENA = '#E4DED3';
const ACENTO = '#C8643C'; // terracota, único acento cálido

const ALL = ['9:16', '4:5', '1:1'];

// Rejilla regular de cols x rows dentro de un margen m (fracción del lienzo).
function grid(cols, rows, m = 0) {
  const w = (1 - 2 * m) / cols;
  const h = (1 - 2 * m) / rows;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) cells.push({ x: m + c * w, y: m + r * h, w, h });
  }
  return cells;
}

const style = (id, name, formats, background, cells, decor) => {
  const s = { id, name, version: 1, formats, background, cells };
  if (decor) s.decor = decor;
  return s;
};

export const BUILTIN_STYLES = [
  style('rejilla-2', 'Dúo', ALL, HUESO, grid(1, 2, 0.04)),
  style('rejilla-3', 'Trío', ALL, GRAFITO, [
    { x: 0.04, y: 0.04, w: 0.92, h: 0.5 },
    { x: 0.04, y: 0.54, w: 0.46, h: 0.42 },
    { x: 0.5, y: 0.54, w: 0.46, h: 0.42 },
  ]),
  style('rejilla-4', 'Cuarteto', ALL, HUESO, grid(2, 2, 0.04)),
  style('rejilla-6', 'Sexteto', ['9:16', '4:5'], GRAFITO, grid(2, 3, 0.04)),
  style('rejilla-9', 'Contacto', ALL, HUESO, grid(3, 3, 0.04)),

  style('editorial', 'Editorial', ['9:16', '4:5'], HUESO, [
    { x: 0.06, y: 0.14, w: 0.88, h: 0.5 },
    { x: 0.06, y: 0.66, w: 0.42, h: 0.28 },
    { x: 0.5, y: 0.66, w: 0.44, h: 0.28 },
  ], [
    { type: 'text', slot: 'title', x: 0.06, y: 0.08, size: 0.05, color: GRAFITO, font: 'serif' },
    { type: 'rule', x: 0.06, y: 0.115, w: 0.88, color: ACENTO },
    { type: 'text', slot: 'caption', x: 0.94, y: 0.955, size: 0.022, color: GRAFITO, font: 'serif', align: 'right' },
  ]),

  style('tira-pelicula', 'Tira de película', ['9:16'], GRAFITO, [
    { x: 0.14, y: 0.03, w: 0.72, h: 0.22 },
    { x: 0.14, y: 0.265, w: 0.72, h: 0.22 },
    { x: 0.14, y: 0.5, w: 0.72, h: 0.22 },
    { x: 0.14, y: 0.735, w: 0.72, h: 0.22 },
  ], [
    { type: 'perforations', side: 'both', color: HUESO },
  ]),

  style('polaroid', 'Polaroid', ['4:5', '1:1'], ARENA, [
    { x: 0.08, y: 0.08, w: 0.38, h: 0.38, rotate: -3 },
    { x: 0.54, y: 0.1, w: 0.38, h: 0.38, rotate: 2 },
    { x: 0.1, y: 0.54, w: 0.38, h: 0.38, rotate: 2 },
    { x: 0.52, y: 0.52, w: 0.38, h: 0.38, rotate: -2 },
  ], [
    { type: 'frame', style: 'polaroid', color: '#FAF8F4' },
  ]),

  style('mosaico', 'Mosaico asimétrico', ALL, GRAFITO, [
    { x: 0.03, y: 0.03, w: 0.58, h: 0.5 },
    { x: 0.61, y: 0.03, w: 0.36, h: 0.25 },
    { x: 0.61, y: 0.28, w: 0.36, h: 0.25 },
    { x: 0.03, y: 0.53, w: 0.3, h: 0.44 },
    { x: 0.33, y: 0.53, w: 0.28, h: 0.44 },
    { x: 0.61, y: 0.53, w: 0.36, h: 0.44 },
  ]),

  style('portada', 'Portada de revista', ['9:16', '4:5'], GRAFITO, [
    { x: 0, y: 0, w: 1, h: 0.72 },
    { x: 0.04, y: 0.74, w: 0.3, h: 0.22 },
    { x: 0.35, y: 0.74, w: 0.3, h: 0.22 },
    { x: 0.66, y: 0.74, w: 0.3, h: 0.22 },
  ], [
    { type: 'text', slot: 'title', x: 0.05, y: 0.1, size: 0.11, color: HUESO, font: 'serif' },
    { type: 'text', slot: 'subtitle', x: 0.05, y: 0.67, size: 0.025, color: ACENTO, font: 'sans' },
  ]),

  style('postal', 'Postal de viaje', ['4:5', '1:1'], HUESO, [
    { x: 0.05, y: 0.05, w: 0.6, h: 0.6 },
    { x: 0.67, y: 0.05, w: 0.28, h: 0.29 },
    { x: 0.67, y: 0.36, w: 0.28, h: 0.29 },
    { x: 0.05, y: 0.67, w: 0.28, h: 0.2 },
  ], [
    { type: 'text', slot: 'title', x: 0.37, y: 0.76, size: 0.07, color: ACENTO, font: 'serif' },
    { type: 'text', slot: 'subtitle', x: 0.37, y: 0.84, size: 0.028, color: GRAFITO, font: 'sans' },
    { type: 'text', slot: 'caption', x: 0.37, y: 0.91, size: 0.026, color: ACENTO, font: 'serif', align: 'left' },
  ]),

  style('libre', 'Collage libre', ALL, ARENA, [
    { x: 0.06, y: 0.06, w: 0.5, h: 0.4, rotate: -4 },
    { x: 0.6, y: 0.1, w: 0.34, h: 0.3, rotate: 3 },
    { x: 0.1, y: 0.52, w: 0.3, h: 0.38, rotate: 2 },
    { x: 0.46, y: 0.5, w: 0.46, h: 0.42, rotate: -2 },
  ]),
];
