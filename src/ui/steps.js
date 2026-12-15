// Estado puro del flujo de 4 pasos (sin DOM). Todas las funciones devuelven un
// estado nuevo; nunca mutan el anterior.
import { BUILTIN_STYLES } from '../styles/builtin.js';
import { isFilterId, clampIntensity } from '../core/filters.js';

export const STEPS = ['Fotos', 'Estilo', 'Ajustes', 'Exportar'];
export const FORMATS = ['9:16', '4:5', '1:1'];
export const BACKGROUNDS = ['#EFEBE4', '#E4DED3', '#1E1F22', '#2E3035', '#C8643C'];

export function createState(styles = BUILTIN_STYLES) {
  const first = styles[0];
  return {
    step: 1,
    photos: [],
    styleId: first ? first.id : null,
    format: '9:16',
    gap: 12,
    radius: 12,
    background: null, // null = fondo propio del estilo
    filter: { id: 'ninguno', intensity: 1 },
    text: { title: '', subtitle: '' },
    ...(first && !first.formats.includes('9:16') ? { format: first.formats[0] } : {}),
  };
}

export function canAdvance(state) {
  if (state.step >= 4) return false;
  if (state.step === 1) return state.photos.length > 0;
  return true;
}

export function advance(state) {
  return canAdvance(state) ? { ...state, step: state.step + 1 } : state;
}

export function back(state) {
  return state.step > 1 ? { ...state, step: state.step - 1 } : state;
}

// Ir a un paso concreto: solo hacia atrás o hasta el que se puede alcanzar.
export function goTo(state, step) {
  if (!Number.isInteger(step) || step < 1 || step > 4) return state;
  if (step > 1 && state.photos.length === 0) return { ...state, step: 1 };
  return { ...state, step };
}

export function addPhotos(state, photos) {
  return { ...state, photos: [...state.photos, ...photos] };
}

export function removePhoto(state, id) {
  return { ...state, photos: state.photos.filter((p) => p.id !== id) };
}

export function stylesForFormat(styles, format) {
  return styles.filter((s) => s.formats.includes(format));
}

export function setStyle(state, styleId, styles = BUILTIN_STYLES) {
  const all = styles;
  const style = all.find((s) => s.id === styleId);
  if (!style) return state;
  const format = style.formats.includes(state.format) ? state.format : style.formats[0];
  return { ...state, styleId, format };
}

export function setFormat(state, format, styles = BUILTIN_STYLES) {
  if (!FORMATS.includes(format)) return state;
  const all = styles;
  const current = all.find((s) => s.id === state.styleId);
  if (current && current.formats.includes(format)) return { ...state, format };
  const alt = stylesForFormat(all, format)[0];
  return { ...state, format, styleId: alt ? alt.id : state.styleId };
}

export function setOption(state, key, value) {
  return { ...state, [key]: value };
}

// Filtro del collage: id desconocido -> sin cambios; intensidad ausente o no
// numérica -> se conserva la actual; el resto se limita a 0..1.
export function setFilter(state, id, intensity) {
  if (!isFilterId(id)) return state;
  const current = state.filter && Number.isFinite(state.filter.intensity) ? state.filter.intensity : 1;
  const k = typeof intensity === 'number' && !Number.isNaN(intensity) ? clampIntensity(intensity) : current;
  return { ...state, filter: { id, intensity: k } };
}

export function setText(state, slot, value) {
  return { ...state, text: { ...state.text, [slot]: value } };
}

export function formatSize(format, longSide = 1080) {
  const [a, b] = format.split(':').map(Number);
  if (a >= b) return { width: longSide, height: Math.round((longSide * b) / a) };
  return { width: Math.round((longSide * a) / b), height: longSide };
}

// Fotos que no caben en las celdas del estilo (se avisa, nunca es error).
export function leftOutPhotos(state, styles = BUILTIN_STYLES) {
  const all = styles;
  const style = all.find((s) => s.id === state.styleId);
  if (!style) return [];
  return state.photos.slice(style.cells.length);
}

// Quita una foto y la devuelve, para que quien llama libere su bitmap.
export function takePhoto(state, id) {
  const removed = state.photos.find((p) => p.id === id) || null;
  return { state: removed ? removePhoto(state, id) : state, removed };
}

// Números (base 1) de las fotos que no caben en el estilo actual.
export function leftOutIndices(state, styles = BUILTIN_STYLES) {
  const n = leftOutPhotos(state, styles).length;
  const first = state.photos.length - n;
  return Array.from({ length: n }, (_, i) => first + i + 1);
}

export function leftOutMessage(indices) {
  if (!indices.length) return '';
  if (indices.length === 1) return `Queda fuera la foto ${indices[0]}.`;
  const head = indices.slice(0, -1).join(', ');
  return `Quedan fuera las fotos ${head} y ${indices[indices.length - 1]}.`;
}
