// Filtros del collage completo: recetas de ctx.filter interpoladas por intensidad.
// Puro, sin DOM. A intensidad 1 son sutiles a propósito (estética adulta, no de
// aplicación de selfies); a intensidad 0 todas equivalen a "sin filtro".

// Valor a intensidad k entre su neutro y su objetivo; redondeado para cadenas limpias.
const lerp = (neutral, target, k) => Number((neutral + (target - neutral) * k).toFixed(3));

export const FILTERS = [
  { id: 'ninguno', name: 'Ninguno', css: () => 'none' },
  { id: 'calido', name: 'Cálido',
    css: (k) => `sepia(${lerp(0, 0.22, k)}) saturate(${lerp(1, 1.12, k)}) hue-rotate(${lerp(0, -8, k)}deg)` },
  { id: 'frio', name: 'Frío',
    css: (k) => `hue-rotate(${lerp(0, 14, k)}deg) saturate(${lerp(1, 0.9, k)}) brightness(${lerp(1, 1.02, k)})` },
  { id: 'mate', name: 'Mate',
    css: (k) => `contrast(${lerp(1, 0.88, k)}) brightness(${lerp(1, 1.06, k)}) saturate(${lerp(1, 0.85, k)})` },
  { id: 'vintage', name: 'Vintage',
    css: (k) => `sepia(${lerp(0, 0.35, k)}) contrast(${lerp(1, 0.9, k)}) saturate(${lerp(1, 0.85, k)}) brightness(${lerp(1, 1.03, k)})` },
  { id: 'vivo', name: 'Vivo',
    css: (k) => `saturate(${lerp(1, 1.35, k)}) contrast(${lerp(1, 1.08, k)})` },
  { id: 'pelicula', name: 'Película',
    css: (k) => `contrast(${lerp(1, 1.1, k)}) saturate(${lerp(1, 0.85, k)}) sepia(${lerp(0, 0.12, k)}) hue-rotate(${lerp(0, -6, k)}deg)` },
  { id: 'dramatico', name: 'Dramático',
    css: (k) => `contrast(${lerp(1, 1.25, k)}) brightness(${lerp(1, 0.9, k)}) saturate(${lerp(1, 1.05, k)})` },
  { id: 'bn', name: 'Blanco y negro', css: (k) => `grayscale(${lerp(0, 1, k)})` },
];

export function clampIntensity(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

export function isFilterId(id) {
  return typeof id === 'string' && FILTERS.some((f) => f.id === id);
}

// Cadena para ctx.filter, o 'none' si no hay nada que aplicar.
export function filterCss(id, intensity) {
  if (!isFilterId(id) || id === 'ninguno') return 'none';
  const k = clampIntensity(intensity);
  if (k === 0) return 'none';
  return FILTERS.find((f) => f.id === id).css(k);
}
