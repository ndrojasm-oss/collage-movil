// Estado puro del flujo de 4 pasos (sin DOM). Todas las funciones devuelven un
// estado nuevo; nunca mutan el anterior.
import { BUILTIN_STYLES } from '../styles/builtin.js';
import { CAROUSEL_STYLES } from '../styles/carousel.js';
import { INSPIRED_STYLES, INSPIRED_CAROUSEL } from '../styles/inspirados.js';
import { isFilterId, clampIntensity } from '../core/filters.js';
import { formatCaption } from '../core/exifdate.js';
import { focusToView } from '../core/smartcrop.js';
import { normalizeRotate } from '../core/fit.js';
import { isFontId } from '../core/fonts.js';
import { isFrameId } from '../core/frames.js';
import { styleCapacity, isShapeStyle, MAX_FEATURED } from '../core/mosaic.js';

export { MAX_FEATURED };
export const MSG_MAX_FEATURED = 'Puedes destacar hasta 10 fotos. Quita una para destacar otra.';

export const STEPS = ['Estilo', 'Fotos', 'Ajustes', 'Exportar'];
export const FORMATS = ['9:16', '4:5', '1:1'];
// Estilos que trae la app por modo: los 12 incluidos y después los inspirados (mapas, polaroids, marcos...).
export const COLLAGE_STYLES = [...BUILTIN_STYLES, ...INSPIRED_STYLES];
export const CAROUSEL_LIST = [...CAROUSEL_STYLES, ...INSPIRED_CAROUSEL];
// Todos los estilos, para buscar por id (los de carrusel nunca salen en la lista de collages).
export const ALL_STYLES = [...COLLAGE_STYLES, ...CAROUSEL_LIST];
export const SLIDE_COUNTS = [2, 3, 4];
export const CAROUSEL_FORMAT = '4:5';
export const BACKGROUNDS = ['#EFEBE4', '#E4DED3', '#1E1F22', '#2E3035', '#C8643C'];

export function createState(styles = BUILTIN_STYLES) {
  const first = styles[0];
  return {
    step: 1,
    mode: 'collage', // 'collage' | 'carrusel'
    slides: 3,       // láminas del carrusel (2, 3 o 4)
    saved: null,     // estilo y formato del collage mientras se usa el carrusel
    photos: [],
    backdropPhotoId: null, // foto de fondo elegida (estilos con backdrop 'chosen'); null = la primera
    styleId: first ? first.id : null,
    format: '9:16',
    gap: 12,
    radius: 12,
    collageScale: 0,  // tamaño del collage: 0 = con margen (como siempre) .. 1 = sin margen
    background: null, // null = fondo propio del estilo
    autoPalette: false, // proponer fondo, marco y texto según las fotos
    palette: null,      // { background, frame, text } calculada de las fotos
    filter: { id: 'ninguno', intensity: 1 },
    text: { title: '', subtitle: '' },
    fonts: {},          // letra elegida por ranura ({ title?, subtitle? }); vacío = la del estilo
    caption: { enabled: false, place: '' }, // pie con fecha y lugar (opcional)
    exportFrame: 'none', // marco al exportar (core/frames.js); no afecta a la vista de Ajustes
    overlays: [],       // sellos: imágenes encima del collage (no son fotos; ver core/overlays.js)
    featured: new Set(), // ids de fotos destacadas en los mapas (pieza de 2x2; máx. 10)
    selectedPhotoId: null, // foto tocada en Ajustes (panel Giro); solo de interfaz, nunca se guarda
    ...(first && !first.formats.includes('9:16') ? { format: first.formats[0] } : {}),
  };
}

export function canAdvance(state) {
  if (state.step >= 4) return false;
  if (state.step === 2) return state.photos.length > 0;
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
  if (step > 2 && state.photos.length === 0) return { ...state, step: 2 };
  return { ...state, step };
}

export function addPhotos(state, photos) {
  return { ...state, photos: [...state.photos, ...photos] };
}

export function removePhoto(state, id) {
  const next = { ...state, photos: state.photos.filter((p) => p.id !== id) };
  if (state.backdropPhotoId === id) next.backdropPhotoId = null;
  if (state.selectedPhotoId === id) next.selectedPhotoId = null;
  if (state.featured && state.featured.has(id)) {
    next.featured = new Set(state.featured);
    next.featured.delete(id);
  }
  return next;
}

// Destacar (o dejar de destacar) una foto en los mapas. Con 10 ya destacadas, o un id que no es de ninguna foto,
// devuelve el mismo estado (quien llama muestra MSG_MAX_FEATURED si estaba lleno).
export function toggleFeatured(state, id) {
  if (!state.photos.some((p) => p.id === id)) return state;
  const cur = state.featured instanceof Set ? state.featured : new Set();
  const featured = new Set(cur);
  if (featured.has(id)) featured.delete(id);
  else if (featured.size >= MAX_FEATURED) return state;
  else featured.add(id);
  return { ...state, featured };
}

// Intercambio por arrastre en los mapas: si solo una de las dos fotos es destacada, la marca pasa a la otra, así la
// pieza grande se queda donde estaba y solo cambian de sitio esas dos fotos (el resto del mosaico no se mueve).
export function swapInMap(state, i, j) {
  const list = state.photos;
  if (i === j || !Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j < 0 || i >= list.length || j >= list.length) return state;
  const photos = list.slice();
  [photos[i], photos[j]] = [photos[j], photos[i]];
  const cur = state.featured instanceof Set ? state.featured : new Set();
  const a = list[i].id, b = list[j].id;
  let featured = cur;
  if (cur.has(a) !== cur.has(b)) {
    featured = new Set(cur);
    if (cur.has(a)) { featured.delete(a); featured.add(b); } else { featured.delete(b); featured.add(a); }
  }
  return { ...state, photos, featured };
}

// Mezclar: otro orden de las fotos (Fisher-Yates con `rng`, Math.random en la app). Las destacadas siguen siéndolo.
// Solo se mezclan las fotos que están en una celda del estilo actual: las que quedan fuera (y la foto de fondo
// elegida) no cambian de sitio, así el aviso de "fuera" sigue nombrando las mismas fotos.
export function shufflePhotos(state, rng = Math.random, styles = ALL_STYLES) {
  const photos = state.photos.slice();
  const style = styles.find((s) => s.id === state.styleId);
  const pos = style
    ? splitBackdrop(style, photos, state.backdropPhotoId).indices.slice(0, styleCapacity(style))
    : photos.map((_, i) => i);
  for (let i = pos.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [photos[pos[i]], photos[pos[j]]] = [photos[pos[j]], photos[pos[i]]];
  }
  return { ...state, photos };
}

// Progreso del corte inteligente: foto en curso de cuántas.
export function smartCropProgress(k, n) {
  return `Buscando lo importante… ${k} de ${n}`;
}

// Ayuda del paso Fotos: el estilo (y el mapa) ya se eligió antes.
export const PHOTOS_HINT = 'Puedes elegir varias a la vez. Hasta 100 fotos en los mapas';

// Foto de fondo de los estilos con backdrop 'chosen'. Un id que no es de ninguna foto no cambia nada.
export function setBackdropPhoto(state, id) {
  if (id == null) return { ...state, backdropPhotoId: null };
  if (!state.photos.some((p) => p.id === id)) return state;
  return { ...state, backdropPhotoId: id };
}

// Reparto de fotos con la foto de fondo del estilo. Devuelve:
//   cells:    fotos de las celdas, en orden (celda i = cells[i])
//   indices:  posición en `photos` de cada una de esas fotos
//   backdrop: foto de fondo (o null)
// 'first': el fondo es la primera foto y TAMBIÉN está en la celda 0 (marco sobre su copia difuminada).
// 'chosen': el fondo es la elegida (o la primera si no hay o ya no existe) y NO ocupa celda.
export function splitBackdrop(style, photos, chosenId) {
  const list = Array.isArray(photos) ? photos : [];
  const all = list.map((_, i) => i);
  const b = style && style.backdrop;
  if (!b || !list.length) return { cells: list.slice(), indices: all, backdrop: null };
  if (b.source !== 'chosen') return { cells: list.slice(), indices: all, backdrop: list[0] };
  let at = chosenId == null ? -1 : list.findIndex((p) => p.id === chosenId);
  if (at < 0) at = 0;
  const indices = all.filter((i) => i !== at);
  return { cells: indices.map((i) => list[i]), indices, backdrop: list[at] };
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

export function carouselStylesFor(slides, styles = CAROUSEL_STYLES) {
  return styles.filter((s) => s.slides === slides);
}

// Cambia entre collage normal y carrusel. Las fotos y su orden no se tocan. Al entrar
// se recuerda el estilo y formato del collage para restaurarlos al salir.
export function setMode(state, mode, builtin = BUILTIN_STYLES, carousel = CAROUSEL_STYLES) {
  if (mode === state.mode || (mode !== 'collage' && mode !== 'carrusel')) return state;
  if (mode === 'carrusel') {
    const list = carouselStylesFor(state.slides, carousel);
    if (!list.length) return state;
    return {
      ...state, mode, format: CAROUSEL_FORMAT, styleId: list[0].id,
      saved: { styleId: state.styleId, format: state.format },
    };
  }
  const prev = state.saved && builtin.find((s) => s.id === state.saved.styleId);
  if (prev) {
    const format = prev.formats.includes(state.saved.format) ? state.saved.format : prev.formats[0];
    return { ...state, mode, styleId: prev.id, format, saved: null };
  }
  const first = builtin[0];
  if (!first) return state;
  return { ...state, mode, styleId: first.id, format: first.formats.includes('9:16') ? '9:16' : first.formats[0], saved: null };
}

// Número de láminas del carrusel. Si el estilo actual no es de ese número, pasa al primero que sí.
export function setSlides(state, slides, carousel = CAROUSEL_STYLES) {
  if (!SLIDE_COUNTS.includes(slides)) return state;
  if (state.mode !== 'carrusel') return { ...state, slides };
  const list = carouselStylesFor(slides, carousel);
  if (!list.length) return state;
  const keep = list.find((s) => s.id === state.styleId);
  return { ...state, slides, styleId: (keep || list[0]).id };
}

// Estilo de carrusel (solo uno con el número de láminas elegido).
export function setCarouselStyle(state, styleId, carousel = CAROUSEL_STYLES) {
  const style = carouselStylesFor(state.slides, carousel).find((s) => s.id === styleId);
  return style && state.mode === 'carrusel' ? { ...state, styleId } : state;
}

// Tamaño del collage (0 = con margen, 1 = sin margen). No numérico -> sin cambios; el resto se limita a 0..1.
export function setCollageScale(state, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return state;
  const collageScale = Math.min(1, Math.max(0, value));
  return state.collageScale === collageScale ? state : { ...state, collageScale };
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

// Marco al exportar: un id desconocido no cambia nada.
export function setExportFrame(state, id) {
  return isFrameId(id) ? { ...state, exportFrame: id } : state;
}

export function setText(state, slot, value) {
  return { ...state, text: { ...state.text, [slot]: value } };
}

// Letra del título o del subtítulo. null/'' = la del estilo; un id desconocido o una ranura ajena no cambian nada.
export const FONT_SLOTS = ['title', 'subtitle'];
export function setFont(state, slot, id) {
  if (!FONT_SLOTS.includes(slot)) return state;
  const fonts = { ...(state.fonts || {}) };
  if (id == null || id === '') delete fonts[slot];
  else if (isFontId(id)) fonts[slot] = id;
  else return state;
  return { ...state, fonts };
}

export function formatSize(format, longSide = 1080) {
  const [a, b] = format.split(':').map(Number);
  if (a >= b) return { width: longSide, height: Math.round((longSide * b) / a) };
  return { width: Math.round((longSide * a) / b), height: longSide };
}

// Fotos que no caben en las celdas del estilo (se avisa, nunca es error). En los mapas, las que pasan de 100.
export function leftOutPhotos(state, styles = BUILTIN_STYLES) {
  return leftOutOrder(state, styles).map((i) => state.photos[i]);
}
// Posiciones (base 0) de state.photos que no caben en las celdas; la foto de fondo elegida cuenta como usada.
function leftOutOrder(state, styles) {
  const style = styles.find((s) => s.id === state.styleId);
  if (!style) return [];
  return splitBackdrop(style, state.photos, state.backdropPhotoId).indices.slice(styleCapacity(style));
}

// Huecos del estilo actual para el contador del paso Fotos. `capacity` cuenta también la foto de fondo elegible
// (no ocupa celda pero es una foto más); en los mapas es 100. Coincide con leftOutIndices.
export function slotSummary(state, styles = ALL_STYLES) {
  const style = styles.find((s) => s.id === state.styleId);
  const isMap = isShapeStyle(style);
  const capacity = style ? styleCapacity(style) + (style.backdrop && style.backdrop.source === 'chosen' ? 1 : 0) : 0;
  const count = state.photos.length;
  return { capacity, count, full: capacity > 0 && count === capacity, isMap };
}
export function slotLabel(summary) {
  const { capacity, count, isMap } = summary;
  if (isMap) return `Hasta ${capacity} fotos · ${count}`;
  const head = `Este estilo tiene ${capacity} ${capacity === 1 ? 'hueco' : 'huecos'}`;
  if (count > capacity) {
    const out = count - capacity;
    return `${head} · has elegido ${count} (${out} ${out === 1 ? 'queda' : 'quedan'} fuera)`;
  }
  return `${head} · ${count} de ${capacity}`;
}
// Cuántas fotos quedarían fuera con el estilo actual (aviso del paso Estilo cuando ya hay fotos).
export function overflowPreview(state, styles = ALL_STYLES) {
  return leftOutOrder(state, styles).length;
}
export function overflowMessage(n) {
  if (!(n > 0)) return '';
  return n === 1 ? 'Con este estilo quedaría fuera 1 foto.' : `Con este estilo quedarían fuera ${n} fotos.`;
}

// Quita una foto y la devuelve, para que quien llama libere su bitmap.
export function takePhoto(state, id) {
  const removed = state.photos.find((p) => p.id === id) || null;
  return { state: removed ? removePhoto(state, id) : state, removed };
}

// Números (base 1) de las fotos que no caben en el estilo actual.
export function leftOutIndices(state, styles = BUILTIN_STYLES) {
  return leftOutOrder(state, styles).map((i) => i + 1);
}

export function leftOutMessage(indices) {
  if (!indices.length) return '';
  if (indices.length === 1) return `Queda fuera la foto ${indices[0]}.`;
  const head = indices.slice(0, -1).join(', ');
  return `Quedan fuera las fotos ${head} y ${indices[indices.length - 1]}.`;
}

// Paleta automática: con autoPalette activo la paleta calculada manda sobre el
// fondo elegido a mano, pero este no se borra, así que al apagarla vuelve.
export function setAutoPalette(state, on) {
  return { ...state, autoPalette: !!on };
}
export function setPalette(state, palette) {
  return { ...state, palette: palette || null };
}
export function effectivePalette(state) {
  return state.autoPalette && state.palette ? state.palette : null;
}
export function effectiveBackground(state) {
  const p = effectivePalette(state);
  return p ? p.background : state.background || null;
}

// Pie opcional con la fecha de las fotos y un lugar escrito a mano (desactivado por defecto).
export function setCaption(state, patch) {
  const cur = state.caption || { enabled: false, place: '' };
  const p = patch || {};
  return {
    ...state,
    caption: {
      enabled: 'enabled' in p ? !!p.enabled : cur.enabled,
      place: 'place' in p ? (typeof p.place === 'string' ? p.place.slice(0, 60) : '') : cur.place,
    },
  };
}
// Texto del pie ya formateado ('' si está desactivado). Solo cuentan las fotos que caben en el estilo.
export function captionText(state, styles = ALL_STYLES) {
  if (!state.caption || !state.caption.enabled) return '';
  const style = styles.find((s) => s.id === state.styleId);
  let used = state.photos;
  if (style) {
    const sp = splitBackdrop(style, state.photos, state.backdropPhotoId);
    used = sp.cells.slice(0, styleCapacity(style));
    if (sp.backdrop && !used.includes(sp.backdrop)) used = [...used, sp.backdrop];
  }
  return formatCaption(used.map((p) => p.date), state.caption.place);
}

// Corte inteligente (opcional): foci[i] es el foco de la foto i y cells[i] el tamaño de su celda.
// Solo cambia la vista de las fotos con foco y celda. Las vistas previas quedan en
// smartCropUndo (solo en memoria; serializeState no la guarda). Sin cambios: estado igual.
export function applySmartCrop(state, foci, cells) {
  // Si ya hay un deshacer, se conservan las vistas ORIGINALES (la primera pulsación manda).
  const previous = state.smartCropUndo ? state.smartCropUndo.slice() : [];
  let changed = 0;
  const photos = state.photos.map((p, i) => {
    const focus = foci && foci[i];
    const cell = cells && cells[i];
    if (!focus || !cell) return p;
    if (!previous.some((e) => e.id === p.id)) previous.push({ id: p.id, view: p.view });
    changed++;
    const view = focusToView(focus, p.width, p.height, cell);
    const rotate = normalizeRotate(p.view && p.view.rotate); // el corte encuadra; el giro de la foto se conserva
    return { ...p, view: rotate ? { ...view, rotate } : view };
  });
  if (!changed) return state;
  return { ...state, photos, smartCropUndo: previous };
}

export function undoSmartCrop(state) {
  const prev = state.smartCropUndo;
  if (!prev) return state;
  const byId = new Map(prev.map((e) => [e.id, e.view]));
  const photos = state.photos.map((p) => {
    if (!byId.has(p.id)) return p;
    const { view, ...rest } = p;
    const old = byId.get(p.id);
    const rotate = normalizeRotate(view && view.rotate); // el giro de ahora manda: solo se deshace el encuadre
    if (!old) return rotate ? { ...rest, view: { zoom: 1, panX: 0, panY: 0, rotate } } : rest;
    const { rotate: _gone, ...frame } = old;
    return { ...rest, view: rotate ? { ...frame, rotate } : frame };
  });
  return { ...state, photos, smartCropUndo: null };
}

/* ---------- Giro de cada foto en su hueco ---------- */
// Seleccionar una foto (tocarla en la vista previa): id de una foto existente o null para quitar la selección.
export function selectPhoto(state, id) {
  const ok = id != null && state.photos.some((p) => p.id === id);
  const selectedPhotoId = ok ? id : null;
  return state.selectedPhotoId === selectedPhotoId ? state : { ...state, selectedPhotoId };
}

function withView(state, id, make) {
  const i = state.photos.findIndex((p) => p.id === id);
  if (i < 0) return state;
  const photos = state.photos.slice();
  const { view, ...rest } = photos[i];
  const next = make(view);
  photos[i] = next ? { ...rest, view: next } : rest;
  return { ...state, photos };
}

// Giro en grados (se lleva a −180..180). Solo cambia el giro: el zoom guardado no se toca, así que al volver a 0°
// la foto recupera su tamaño (el aumento mínimo para cubrir el hueco girado se aplica al dibujar).
export function setPhotoRotation(state, id, deg) {
  const rotate = normalizeRotate(deg);
  return withView(state, id, (view) => {
    const v = { zoom: 1, panX: 0, panY: 0, ...(view || {}) };
    delete v.rotate;
    if (rotate) v.rotate = rotate;
    return v;
  });
}

// Enderezar: giro a 0°, sin tocar zoom ni encuadre.
export const straightenPhoto = (state, id) => setPhotoRotation(state, id, 0);

// Restablecer: deshace mover, zoom y giro de esa foto (vista centrada por defecto).
export function resetPhotoView(state, id) {
  return withView(state, id, () => undefined);
}
