import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createState, STEPS, canAdvance, advance, back, goTo, addPhotos, removePhoto,
  setStyle, setFormat, formatSize, stylesForFormat, leftOutPhotos,
  takePhoto, leftOutIndices, leftOutMessage, setFilter,
} from '../src/ui/steps.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';

const ph = (id) => ({ id, width: 100, height: 100 });

test('el primer paso es Estilo y se puede avanzar sin fotos', () => {
  const s = createState(BUILTIN_STYLES);
  assert.deepEqual(STEPS, ['Estilo', 'Fotos', 'Ajustes', 'Exportar']);
  assert.equal(canAdvance(s), true);
  assert.equal(advance(s).step, 2);
});

test('en el paso Fotos hace falta una foto para avanzar', () => {
  const s = advance(createState(BUILTIN_STYLES));
  assert.equal(s.step, 2);
  assert.equal(canAdvance(s), false);
  assert.equal(advance(s).step, 2);
  assert.equal(canAdvance(addPhotos(s, [ph('a')])), true);
});

test('con fotos se avanza hasta el paso 4 y no más', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), [ph('a')]);
  for (let i = 0; i < 6; i++) s = advance(s);
  assert.equal(s.step, 4);
  assert.equal(back(s).step, 3);
  assert.equal(goTo(createState(BUILTIN_STYLES), 3).step, 2, 'sin fotos no se pasa de Fotos');
  assert.equal(goTo(createState(BUILTIN_STYLES), 2).step, 2);
  assert.equal(goTo(createState(BUILTIN_STYLES), 1).step, 1);
});

test('cambiar de estilo conserva las fotos y su orden', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), [ph('a'), ph('b'), ph('c')]);
  s = removePhoto(s, 'b');
  const before = s.photos.map((p) => p.id);
  const s2 = setStyle(s, "rejilla-4");
  assert.equal(s2.styleId, 'rejilla-4');
  assert.deepEqual(s2.photos.map((p) => p.id), before);
  assert.deepEqual(before, ['a', 'c']);
});

test('un estilo que no admite el formato elegido cambia al primero que soporta', () => {
  let s = createState(BUILTIN_STYLES);
  s = setFormat(s, '1:1');
  assert.equal(s.format, '1:1');
  const s2 = setStyle(s, 'rejilla-6'); // solo 9:16 y 4:5
  assert.equal(s2.format, '9:16');
});

test('cambiar de formato mantiene el estilo si lo admite y si no elige otro', () => {
  let s = setStyle(createState(BUILTIN_STYLES), 'rejilla-6');
  s = setFormat(s, '4:5');
  assert.equal(s.styleId, 'rejilla-6');
  s = setFormat(s, '1:1');
  assert.equal(s.format, '1:1');
  const style = BUILTIN_STYLES.find((x) => x.id === s.styleId);
  assert.ok(style.formats.includes('1:1'));
  assert.ok(stylesForFormat(BUILTIN_STYLES, '1:1').every((x) => x.formats.includes('1:1')));
});

test('formatSize y fotos sobrantes', () => {
  assert.deepEqual(formatSize('9:16', 1080), { width: 608, height: 1080 });
  assert.deepEqual(formatSize('1:1', 1080), { width: 1080, height: 1080 });
  let s = addPhotos(createState(BUILTIN_STYLES), [ph('a'), ph('b'), ph('c')]);
  s = setStyle(s, 'rejilla-2');
  assert.deepEqual(leftOutPhotos(s).map((p) => p.id), ['c']);
});

test('takePhoto devuelve la foto quitada para poder liberarla', () => {
  const s = addPhotos(createState(BUILTIN_STYLES), [ph('a'), ph('b')]);
  const { state, removed } = takePhoto(s, 'a');
  assert.equal(removed.id, 'a');
  assert.deepEqual(state.photos.map((p) => p.id), ['b']);
  assert.equal(takePhoto(s, 'zz').removed, null);
});

test('leftOutIndices y leftOutMessage nombran las fotos que quedan fuera', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), [ph('a'), ph('b'), ph('c'), ph('d')]);
  s = setStyle(s, 'rejilla-2');
  assert.deepEqual(leftOutIndices(s), [3, 4]);
  assert.equal(leftOutMessage([3, 4]), 'Quedan fuera las fotos 3 y 4.');
  assert.equal(leftOutMessage([5]), 'Queda fuera la foto 5.');
  assert.equal(leftOutMessage([4, 5, 6]), 'Quedan fuera las fotos 4, 5 y 6.');
  assert.equal(leftOutMessage([]), '');
});

test('el filtro inicial es ninguno con intensidad 1', () => {
  assert.deepEqual(createState(BUILTIN_STYLES).filter, { id: 'ninguno', intensity: 1 });
});

test('setFilter cambia id e intensidad sin mutar el estado anterior', () => {
  const s = createState(BUILTIN_STYLES);
  const t = setFilter(s, 'calido', 0.4);
  assert.deepEqual(t.filter, { id: 'calido', intensity: 0.4 });
  assert.deepEqual(s.filter, { id: 'ninguno', intensity: 1 });
});

test('setFilter sin intensidad conserva la actual; limita a 0..1', () => {
  let s = setFilter(createState(BUILTIN_STYLES), 'bn', 0.3);
  s = setFilter(s, 'vivo');
  assert.deepEqual(s.filter, { id: 'vivo', intensity: 0.3 });
  assert.equal(setFilter(s, 'vivo', 5).filter.intensity, 1);
  assert.equal(setFilter(s, 'vivo', -2).filter.intensity, 0);
});

test('setFilter ignora ids inválidos y intensidades no numéricas', () => {
  const s = setFilter(createState(BUILTIN_STYLES), 'bn', 0.3);
  for (const bad of ['nope', 'constructor', '', null, undefined, 3]) assert.equal(setFilter(s, bad, 1), s);
  for (const bad of [NaN, 'x', null, Infinity]) {
    const t = setFilter(s, 'mate', bad);
    assert.deepEqual(t.filter, { id: 'mate', intensity: bad === Infinity ? 1 : 0.3 });
  }
});

/* ---------- Carrusel: modo, láminas y estilo ---------- */
import { setMode, setSlides, setCarouselStyle, carouselStylesFor, ALL_STYLES } from '../src/ui/steps.js';
import { CAROUSEL_STYLES } from '../src/styles/carousel.js';

const withPhotos = () => addPhotos(createState(BUILTIN_STYLES), [ph('a'), ph('b'), ph('c')]);

test('el estado inicial es collage normal con 3 láminas preparadas', () => {
  const s = createState(BUILTIN_STYLES);
  assert.equal(s.mode, 'collage');
  assert.equal(s.slides, 3);
});

test('carouselStylesFor devuelve solo los estilos de ese número de láminas', () => {
  for (const n of [2, 3, 4]) {
    const l = carouselStylesFor(n);
    assert.ok(l.length >= 2);
    assert.ok(l.every((s) => s.slides === n));
  }
  assert.deepEqual(carouselStylesFor(7), []);
});

test('pasar a carrusel conserva fotos y orden, fija 4:5 y elige un estilo válido de esas láminas', () => {
  const s = setMode(withPhotos(), 'carrusel');
  assert.equal(s.mode, 'carrusel');
  assert.equal(s.format, '4:5');
  assert.deepEqual(s.photos.map((p) => p.id), ['a', 'b', 'c']);
  const style = CAROUSEL_STYLES.find((c) => c.id === s.styleId);
  assert.ok(style);
  assert.equal(style.slides, s.slides);
});

test('cambiar el número de láminas conserva fotos y escoge un estilo de ese número', () => {
  let s = setMode(withPhotos(), 'carrusel');
  for (const n of [2, 4, 3]) {
    s = setSlides(s, n);
    assert.equal(s.slides, n);
    assert.deepEqual(s.photos.map((p) => p.id), ['a', 'b', 'c']);
    assert.equal(CAROUSEL_STYLES.find((c) => c.id === s.styleId).slides, n);
    assert.equal(s.format, '4:5');
  }
});

test('setSlides rechaza valores no válidos y, si el estilo ya sirve, lo conserva', () => {
  let s = setMode(withPhotos(), 'carrusel');
  assert.equal(setSlides(s, 5), s);
  assert.equal(setSlides(s, 1), s);
  assert.equal(setSlides(s, 2.5), s);
  const second = carouselStylesFor(s.slides)[1];
  s = setCarouselStyle(s, second.id);
  assert.equal(setSlides(s, s.slides).styleId, second.id);
});

test('setCarouselStyle elige un estilo de carrusel; ignora ids que no lo son', () => {
  let s = setMode(withPhotos(), 'carrusel');
  const other = carouselStylesFor(s.slides)[1];
  s = setCarouselStyle(s, other.id);
  assert.equal(s.styleId, other.id);
  assert.equal(setCarouselStyle(s, 'rejilla-4'), s);
  assert.equal(setCarouselStyle(s, 'no-existe'), s);
  assert.equal(setCarouselStyle(s, carouselStylesFor(s.slides === 2 ? 3 : 2)[0].id), s, 'otro número de láminas: sin cambios');
});

test('volver a collage restaura el estilo y formato de antes y conserva las fotos', () => {
  let s = setFormat(withPhotos(), '1:1');
  s = setStyle(s, 'rejilla-4');
  const back1 = setMode(setMode(s, 'carrusel'), 'collage');
  assert.equal(back1.mode, 'collage');
  assert.equal(back1.styleId, 'rejilla-4');
  assert.equal(back1.format, '1:1');
  assert.deepEqual(back1.photos.map((p) => p.id), ['a', 'b', 'c']);
});

test('al salir del carrusel el estilo siempre es uno normal con su formato soportado', () => {
  // estado que llega ya en carrusel sin copia guardada (p. ej. un estado reconstruido)
  const s = { ...setMode(withPhotos(), 'carrusel'), saved: null };
  const out = setMode(s, 'collage');
  const style = BUILTIN_STYLES.find((b) => b.id === out.styleId);
  assert.ok(style);
  assert.ok(style.formats.includes(out.format));
});

test('setMode con el mismo modo o un modo desconocido no cambia nada', () => {
  const s = withPhotos();
  assert.equal(setMode(s, 'collage'), s);
  assert.equal(setMode(s, 'otro'), s);
});

test('ALL_STYLES junta los incluidos, los inspirados y los de carrusel para buscar por id (fuera de aviso incluido)', async () => {
  const { INSPIRED_STYLES, INSPIRED_CAROUSEL } = await import('../src/styles/inspirados.js');
  assert.equal(ALL_STYLES.length, BUILTIN_STYLES.length + CAROUSEL_STYLES.length + INSPIRED_STYLES.length + INSPIRED_CAROUSEL.length);
  const s = setMode(addPhotos(createState(BUILTIN_STYLES), Array.from({ length: 12 }, (_, i) => ph(`f${i}`))), 'carrusel');
  const n = CAROUSEL_STYLES.find((c) => c.id === s.styleId).cells.length;
  assert.deepEqual(leftOutIndices(s, ALL_STYLES), Array.from({ length: 12 - n }, (_, i) => n + i + 1));
});

test('con autoPalette activo el fondo elegido a mano se ignora, y al desactivarlo vuelve el anterior', async () => {
  const { setOption, setAutoPalette, setPalette, effectiveBackground, effectivePalette } = await import('../src/ui/steps.js');
  let s = createState(BUILTIN_STYLES);
  assert.equal(s.autoPalette, false);
  assert.equal(effectiveBackground(s), null);
  s = setOption(s, 'background', '#1E1F22');
  s = setPalette(s, { background: '#d8c9b4', frame: '#f5efe6', text: '#1e1f22' });
  assert.equal(effectiveBackground(s), '#1E1F22');
  assert.equal(effectivePalette(s), null);
  s = setAutoPalette(s, true);
  assert.equal(effectiveBackground(s), '#d8c9b4');
  assert.equal(effectivePalette(s).text, '#1e1f22');
  assert.equal(s.background, '#1E1F22');
  s = setAutoPalette(s, false);
  assert.equal(effectiveBackground(s), '#1E1F22');
  assert.equal(effectivePalette(s), null);
});

test('autoPalette activo sin paleta calculada usa el fondo manual', async () => {
  const { setAutoPalette, effectiveBackground } = await import('../src/ui/steps.js');
  const s = setAutoPalette(createState(BUILTIN_STYLES), true);
  assert.equal(effectiveBackground(s), null);
});

import { setCaption, captionText } from '../src/ui/steps.js';

test('el pie está desactivado por defecto y no cambia la forma de las fotos', () => {
  const s = createState(BUILTIN_STYLES);
  assert.deepEqual(s.caption, { enabled: false, place: '' });
  assert.equal(captionText(s), '');
  const p = { id: 'a', width: 1, height: 1 };
  assert.deepEqual(addPhotos(s, [p]).photos[0], p);
});

test('captionText usa las fechas de las fotos que caben y el lugar escrito', () => {
  let s = createState(BUILTIN_STYLES);
  s = setStyle(s, 'postal');
  const d = (day) => new Date(2026, 7, day, 12);
  s = addPhotos(s, [1, 2, 3, 4, 5].map((i) => ({ id: `p${i}`, width: 1, height: 1, date: d(i === 5 ? 28 : 10 + i) })));
  assert.equal(captionText(s), '');
  s = setCaption(s, { enabled: true });
  assert.equal(captionText(s), 'del 11 al 14 de agosto de 2026'); // la quinta foto queda fuera
  s = setCaption(s, { place: ' Lisboa ' });
  assert.equal(captionText(s), 'del 11 al 14 de agosto de 2026 · Lisboa');
  s = setCaption(s, { enabled: false });
  assert.equal(captionText(s), '');
});

test('captionText con fotos sin fecha solo muestra el lugar y setCaption ignora valores raros', () => {
  let s = setCaption(addPhotos(createState(BUILTIN_STYLES), [{ id: 'a', width: 1, height: 1 }]), { enabled: true, place: 'Sevilla' });
  assert.equal(captionText(s), 'Sevilla');
  s = setCaption(s, { enabled: 'sí', place: 42 });
  assert.deepEqual(s.caption, { enabled: true, place: '' });
});

test('applySmartCrop cambia solo las vistas y se puede deshacer', async () => {
  const { applySmartCrop, undoSmartCrop } = await import('../src/ui/steps.js');
  const orig = { id: 'a', width: 4000, height: 3000, view: { zoom: 1.5, panX: 0.2, panY: 0 } };
  let s = addPhotos(createState(BUILTIN_STYLES), [orig, { id: 'b', width: 4000, height: 3000 }, { id: 'c', width: 100, height: 100 }]);
  const cells = [{ w: 400, h: 600 }, { w: 400, h: 600 }, { w: 400, h: 600 }];
  const foci = [{ x: 0.02, y: 0.4, w: 0.1, h: 0.15 }, null, { x: 0.3, y: 0.3, w: 0.2, h: 0.2 }];
  const r = applySmartCrop(s, foci, cells);
  assert.equal(r.photos.length, 3);
  assert.deepEqual(r.photos.map((p) => p.id), ['a', 'b', 'c']);
  assert.notDeepEqual(r.photos[0].view, orig.view);
  assert.equal(r.photos[1].view, undefined);
  assert.ok(r.photos[2].view);
  assert.equal(r.styleId, s.styleId);
  assert.equal(r.gap, s.gap);
  assert.ok(r.smartCropUndo);
  const u = undoSmartCrop(r);
  assert.deepEqual(u.photos[0].view, orig.view);
  assert.equal(u.photos[1].view, undefined);
  assert.equal(u.photos[2].view, undefined);
  assert.equal(u.smartCropUndo, null);
  // sin ningún foco: sin cambios y sin deshacer
  const none = applySmartCrop(s, [null, null, null], cells);
  assert.equal(none.smartCropUndo ?? null, null);
  assert.deepEqual(none.photos, s.photos);
  // fuera de celdas no se toca
  assert.equal(applySmartCrop(s, foci, cells.slice(0, 1)).photos[2].view, undefined);
});

test('una segunda pulsacion conserva las vistas originales para deshacer', async () => {
  const { applySmartCrop, undoSmartCrop } = await import('../src/ui/steps.js');
  const orig = { zoom: 1.5, panX: 0.2, panY: 0 };
  const s = addPhotos(createState(BUILTIN_STYLES), [{ id: 'a', width: 4000, height: 3000, view: orig }, { id: 'b', width: 4000, height: 3000 }]);
  const cells = [{ w: 400, h: 600 }, { w: 400, h: 600 }];
  const r1 = applySmartCrop(s, [{ x: 0.02, y: 0.4, w: 0.1, h: 0.15 }, null], cells);
  const r2 = applySmartCrop(r1, [{ x: 0.8, y: 0.4, w: 0.1, h: 0.15 }, { x: 0.5, y: 0.5, w: 0.1, h: 0.1 }], cells);
  const u = undoSmartCrop(r2);
  assert.deepEqual(u.photos[0].view, orig);
  assert.equal(u.photos[1].view, undefined);
});

test('captionText con la lista completa de estilos (packs incluidos) excluye las fotos que no caben en un estilo de pack', async () => {
  const { ALL_STYLES } = await import('../src/ui/steps.js');
  const pack = { id: 'pack-dos', name: 'Dos', version: 1, formats: ['4:5'], background: '#222222', cells: [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }] };
  let s = createState(BUILTIN_STYLES);
  s = { ...s, styleId: 'pack-dos', format: '4:5' };
  const d = (day) => new Date(2026, 7, day, 12);
  s = addPhotos(s, [1, 2, 3].map((i) => ({ id: `q${i}`, width: 1, height: 1, date: d(i === 3 ? 28 : 10 + i) })));
  s = setCaption(s, { enabled: true });
  assert.equal(captionText(s, [...ALL_STYLES, pack]), 'del 11 al 12 de agosto de 2026');
});

test('setFont fija la letra por ranura; "" o id desconocido la quitan o se ignoran; no muta', async () => {
  const { setFont } = await import('../src/ui/steps.js');
  const s0 = createState(BUILTIN_STYLES);
  assert.deepEqual(s0.fonts, {});
  const s1 = setFont(s0, 'title', 'pacifico');
  assert.deepEqual(s1.fonts, { title: 'pacifico' });
  assert.deepEqual(s0.fonts, {});
  assert.deepEqual(setFont(s1, 'title', null).fonts, {});
  assert.equal(setFont(s1, 'title', 'inventada'), s1);
  assert.equal(setFont(s1, 'caption', 'caveat'), s1);
});

// ---- Estilos v2, tarea 2: foto de fondo ----
import { setBackdropPhoto, splitBackdrop } from '../src/ui/steps.js';

const bdStyle = (source) => ({
  id: 'bd', name: 'bd', version: 1, formats: ['9:16'], background: '#222', backdrop: { source, blur: 10 },
  cells: [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }],
});
const withStyle = (source, ids) => ({
  state: addPhotos({ ...createState(BUILTIN_STYLES), styleId: 'bd' }, ids.map(ph)),
  styles: [...BUILTIN_STYLES, bdStyle(source)],
});

test('setBackdropPhoto guarda el id, admite null y ignora ids que no son de ninguna foto', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), [ph('a'), ph('b')]);
  assert.equal(s.backdropPhotoId, null);
  s = setBackdropPhoto(s, 'b');
  assert.equal(s.backdropPhotoId, 'b');
  assert.equal(setBackdropPhoto(s, 'zzz'), s);
  assert.equal(setBackdropPhoto(s, null).backdropPhotoId, null);
});

test('quitar la foto de fondo elegida deja backdropPhotoId en null', () => {
  let s = setBackdropPhoto(addPhotos(createState(BUILTIN_STYLES), [ph('a'), ph('b')]), 'b');
  assert.equal(removePhoto(s, 'a').backdropPhotoId, 'b');
  assert.equal(removePhoto(s, 'b').backdropPhotoId, null);
  assert.equal(takePhoto(s, 'b').state.backdropPhotoId, null);
});

test('splitBackdrop: sin backdrop todo va a las celdas', () => {
  const photos = ['a', 'b', 'c'].map(ph);
  const r = splitBackdrop({ cells: [{}, {}] }, photos, null);
  assert.equal(r.backdrop, null);
  assert.deepEqual(r.indices, [0, 1, 2]);
});

test("splitBackdrop 'first': la primera foto es el fondo y también está en la celda 0", () => {
  const photos = ['a', 'b', 'c'].map(ph);
  const r = splitBackdrop(bdStyle('first'), photos, 'c'); // el id elegido no cuenta con 'first'
  assert.equal(r.backdrop.id, 'a');
  assert.deepEqual(r.cells.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(r.indices, [0, 1, 2]);
});

test("splitBackdrop 'chosen': la foto elegida NO ocupa celda; sin elegir, la primera", () => {
  const photos = ['a', 'b', 'c'].map(ph);
  const r = splitBackdrop(bdStyle('chosen'), photos, 'b');
  assert.equal(r.backdrop.id, 'b');
  assert.deepEqual(r.cells.map((p) => p.id), ['a', 'c']);
  assert.deepEqual(r.indices, [0, 2]);
  const d = splitBackdrop(bdStyle('chosen'), photos, null);
  assert.equal(d.backdrop.id, 'a');
  assert.deepEqual(d.cells.map((p) => p.id), ['b', 'c']);
  const stale = splitBackdrop(bdStyle('chosen'), photos, 'borrada');
  assert.equal(stale.backdrop.id, 'a');
  const none = splitBackdrop(bdStyle('chosen'), [], null);
  assert.equal(none.backdrop, null);
  assert.deepEqual(none.cells, []);
});

test('la foto de fondo cuenta como usada: no sale en "fuera"', () => {
  // 4 fotos, 2 celdas, 'chosen' = d (la última): caben a y b; solo c queda fuera
  let { state, styles } = withStyle('chosen', ['a', 'b', 'c', 'd']);
  state = setBackdropPhoto(state, 'd');
  assert.deepEqual(leftOutPhotos(state, styles).map((p) => p.id), ['c']);
  assert.deepEqual(leftOutIndices(state, styles), [3]);
  // 3 fotos, 2 celdas, elegida = a: b y c caben, nada queda fuera
  ({ state, styles } = withStyle('chosen', ['a', 'b', 'c']));
  state = setBackdropPhoto(state, 'a');
  assert.deepEqual(leftOutIndices(state, styles), []);
  // con 'first' la foto fondo ya está en la celda 0: solo cuenta la regla normal
  ({ state, styles } = withStyle('first', ['a', 'b', 'c']));
  assert.deepEqual(leftOutIndices(state, styles), [3]);
});

test('exportFrame: por defecto none, setExportFrame ignora ids desconocidos', async () => {
  const { setExportFrame } = await import('../src/ui/steps.js');
  let s = createState(BUILTIN_STYLES);
  assert.equal(s.exportFrame, 'none');
  s = setExportFrame(s, 'galeria');
  assert.equal(s.exportFrame, 'galeria');
  assert.equal(setExportFrame(s, 'dorado'), s);
  assert.equal(setExportFrame(s, undefined), s);
  assert.equal(setExportFrame(s, 'none').exportFrame, 'none');
});

/* ---------- Mosaico de país: destacadas, mezclar y 100 fotos ---------- */
import { toggleFeatured, shufflePhotos, MAX_FEATURED, MSG_MAX_FEATURED } from '../src/ui/steps.js';

const PAIS = {
  id: 'pais-prueba', name: 'País', version: 1, formats: ['9:16', '4:5', '1:1'], background: '#EFEBE4', cells: [],
  shape: { country: 'colombia', box: { x: 0.08, y: 0.06, w: 0.84, h: 0.74 } },
};
const LIST = [...BUILTIN_STYLES, PAIS];
const many = (n) => Array.from({ length: n }, (_, i) => ph(`m${i}`));

test('toggleFeatured respeta el máximo de 10', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), many(12));
  assert.ok(s.featured instanceof Set && s.featured.size === 0);
  for (let i = 0; i < 10; i++) s = toggleFeatured(s, `m${i}`);
  assert.equal(s.featured.size, MAX_FEATURED);
  assert.equal(MAX_FEATURED, 10);
  const full = s;
  assert.equal(toggleFeatured(full, 'm11'), full, 'la 11.ª no entra');
  assert.match(MSG_MAX_FEATURED, /10/);
  s = toggleFeatured(s, 'm3');
  assert.equal(s.featured.has('m3'), false);
  assert.equal(full.featured.has('m3'), true, 'no muta el estado anterior');
  assert.equal(toggleFeatured(s, 'nadie'), s, 'id que no es de ninguna foto');
});

test('quitar una foto destacada la quita de las destacadas', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), many(3));
  s = toggleFeatured(s, 'm1');
  assert.equal(removePhoto(s, 'm1').featured.has('m1'), false);
});

test('shufflePhotos con rng fijo da un orden fijo, conserva las fotos y las destacadas', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), many(8));
  s = toggleFeatured(s, 'm2');
  const rng = () => { let x = 7; return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; };
  const a = shufflePhotos(s, rng());
  const b = shufflePhotos(s, rng());
  assert.deepEqual(a.photos.map((p) => p.id), b.photos.map((p) => p.id));
  assert.notDeepEqual(a.photos.map((p) => p.id), s.photos.map((p) => p.id));
  assert.deepEqual(a.photos.map((p) => p.id).sort(), s.photos.map((p) => p.id).sort());
  assert.equal(a.featured.has('m2'), true);
  assert.deepEqual(s.photos.map((p) => p.id), many(8).map((p) => p.id), 'no muta el estado anterior');
});

test('en estilos de país se usan hasta 100 fotos y leftOutPhotos devuelve las que pasan de 100', () => {
  let s = setStyle(addPhotos(createState(LIST), many(100)), 'pais-prueba', LIST);
  assert.equal(s.styleId, 'pais-prueba');
  assert.deepEqual(leftOutPhotos(s, LIST), []);
  s = addPhotos(s, [ph('x1'), ph('x2')]);
  assert.deepEqual(leftOutPhotos(s, LIST).map((p) => p.id), ['x1', 'x2']);
  assert.deepEqual(leftOutIndices(s, LIST), [101, 102]);
});

test('captionText en estilos de país cuenta las fotos usadas (hasta 100)', () => {
  const d = (y) => ({ ...ph(`d${y}`), date: new Date(Date.UTC(y, 5, 1)) });
  let s = setStyle(addPhotos(createState(LIST), [d(2020), d(2021), d(2022)]), 'pais-prueba', LIST);
  s = setCaption(s, { enabled: true });
  assert.match(captionText(s, LIST), /2020/);
  assert.match(captionText(s, LIST), /2022/);
});

test('mapas: al intercambiar una destacada con otra foto, la destacada se queda en su sitio y solo cambian esas dos', async () => {
  const { swapInMap } = await import('../src/ui/steps.js');
  let s = addPhotos(createState(BUILTIN_STYLES), many(6));
  s = toggleFeatured(s, 'm1');
  const out = swapInMap(s, 1, 4);
  assert.deepEqual(out.photos.map((p) => p.id), ['m0', 'm4', 'm2', 'm3', 'm1', 'm5']);
  assert.deepEqual([...out.featured], ['m4'], 'la pieza grande sigue en el puesto 1, ahora con m4');
  // las dos destacadas o ninguna: solo se intercambian
  const both = swapInMap(toggleFeatured(s, 'm4'), 1, 4);
  assert.deepEqual([...both.featured].sort(), ['m1', 'm4']);
  const none = swapInMap(addPhotos(createState(BUILTIN_STYLES), many(3)), 0, 2);
  assert.deepEqual(none.photos.map((p) => p.id), ['m2', 'm1', 'm0']);
  assert.equal(none.featured.size, 0);
  assert.equal(swapInMap(s, 1, 9), s, 'índice fuera de rango');
});

/* ---------- Revisión final ---------- */
import { smartCropProgress, PHOTOS_HINT } from '../src/ui/steps.js';
import { styleCapacity as styleCapacityOf } from '../src/core/mosaic.js';

test('shufflePhotos solo mezcla las fotos que caben en el estilo: las que quedan fuera no cambian', () => {
  let s = setStyle(addPhotos(createState(LIST), many(105)), 'pais-prueba', LIST);
  const outBefore = leftOutPhotos(s, LIST).map((p) => p.id);
  const a = shufflePhotos(s, () => 0.3, LIST);
  assert.deepEqual(leftOutPhotos(a, LIST).map((p) => p.id), outBefore);
  assert.deepEqual(a.photos.slice(100).map((p) => p.id), s.photos.slice(100).map((p) => p.id));
  assert.notDeepEqual(a.photos.slice(0, 100).map((p) => p.id), s.photos.slice(0, 100).map((p) => p.id));
  assert.deepEqual(a.photos.slice(0, 100).map((p) => p.id).sort(), s.photos.slice(0, 100).map((p) => p.id).sort());
  // estilo de 2 celdas con 5 fotos: solo se mezclan las 2 primeras
  const two = BUILTIN_STYLES.find((x) => styleCapacityOf(x) === 2);
  if (two) {
    const t = setStyle(addPhotos(createState(BUILTIN_STYLES), many(5)), two.id, BUILTIN_STYLES);
    const b = shufflePhotos(t, () => 0, BUILTIN_STYLES);
    assert.deepEqual(b.photos.slice(2).map((p) => p.id), ['m2', 'm3', 'm4']);
  }
});

test('smartCropProgress cuenta la foto en curso y PHOTOS_HINT recuerda los mapas', () => {
  assert.equal(smartCropProgress(12, 100), 'Buscando lo importante… 12 de 100');
  assert.match(PHOTOS_HINT, /Hasta 100 fotos en los mapas/);
});

import { slotSummary, slotLabel, overflowPreview, overflowMessage } from '../src/ui/steps.js';
import { styleCapacity, isShapeStyle } from '../src/core/mosaic.js';

const photosN = (n) => Array.from({ length: n }, (_, i) => ph(`p${i}`));

test('slotSummary cuenta huecos del estilo, del carrusel y de un mapa', () => {
  const four = ALL_STYLES.find((s) => !isShapeStyle(s) && !s.slides && !s.backdrop && s.cells.length === 4);
  let s = setStyle(createState(BUILTIN_STYLES), four.id, ALL_STYLES);
  s = addPhotos(s, photosN(3));
  assert.deepEqual(slotSummary(s, ALL_STYLES), { capacity: 4, count: 3, full: false, isMap: false });
  s = addPhotos(s, photosN(1).map((p) => ({ ...p, id: 'x' })));
  assert.equal(slotSummary(s, ALL_STYLES).full, true);
  assert.equal(slotSummary(addPhotos(s, [ph('y')]), ALL_STYLES).full, false, 'con sobrantes no es completo');
  // carrusel: los huecos de la tira entera
  let c = setMode(createState(BUILTIN_STYLES), 'carrusel', BUILTIN_STYLES, CAROUSEL_STYLES);
  const cs = ALL_STYLES.find((x) => x.id === c.styleId);
  assert.equal(slotSummary(c, ALL_STYLES).capacity, cs.cells.length);
  assert.equal(slotSummary(c, ALL_STYLES).isMap, false);
  // mapa: hasta 100
  const map = ALL_STYLES.find((x) => isShapeStyle(x));
  const m = addPhotos(setStyle(createState(BUILTIN_STYLES), map.id, ALL_STYLES), photosN(37));
  assert.deepEqual(slotSummary(m, ALL_STYLES), { capacity: 100, count: 37, full: false, isMap: true });
});

test('slotSummary cuenta la foto de fondo elegible como un hueco más y coincide con leftOutIndices', () => {
  for (const style of ALL_STYLES) {
    let s = setStyle(createState(BUILTIN_STYLES), style.id, ALL_STYLES);
    if (style.slides) s = setMode({ ...s, slides: style.slides }, 'carrusel', BUILTIN_STYLES, CAROUSEL_STYLES), s = { ...s, styleId: style.id };
    const cap = slotSummary(s, ALL_STYLES).capacity;
    for (const n of [1, cap - 1, cap, cap + 3]) {
      if (n < 1) continue;
      const t = addPhotos(s, photosN(n));
      assert.equal(overflowPreview(t, ALL_STYLES), leftOutIndices(t, ALL_STYLES).length, `${style.id} con ${n}`);
      assert.equal(overflowPreview(t, ALL_STYLES), Math.max(0, n - cap), `${style.id} con ${n}: capacidad ${cap}`);
    }
  }
  const chosen = ALL_STYLES.find((x) => x.backdrop && x.backdrop.source === 'chosen');
  if (chosen) assert.equal(slotSummary(setStyle(createState(BUILTIN_STYLES), chosen.id, ALL_STYLES), ALL_STYLES).capacity, styleCapacity(chosen) + 1);
});

test('slotLabel da los textos exactos', () => {
  assert.equal(slotLabel({ capacity: 6, count: 4, full: false, isMap: false }), 'Este estilo tiene 6 huecos · 4 de 6');
  assert.equal(slotLabel({ capacity: 6, count: 0, full: false, isMap: false }), 'Este estilo tiene 6 huecos · 0 de 6');
  assert.equal(slotLabel({ capacity: 4, count: 6, full: false, isMap: false }), 'Este estilo tiene 4 huecos · has elegido 6 (2 quedan fuera)');
  assert.equal(slotLabel({ capacity: 4, count: 5, full: false, isMap: false }), 'Este estilo tiene 4 huecos · has elegido 5 (1 queda fuera)');
  assert.equal(slotLabel({ capacity: 100, count: 37, full: false, isMap: true }), 'Hasta 100 fotos · 37');
});

test('overflowPreview cuenta las que quedarían fuera al cambiar a un estilo con menos huecos', () => {
  const four = ALL_STYLES.find((s) => !isShapeStyle(s) && !s.slides && !s.backdrop && s.cells.length === 4);
  let s = addPhotos(setStyle(createState(BUILTIN_STYLES), four.id, ALL_STYLES), photosN(6));
  assert.equal(overflowPreview(s, ALL_STYLES), 2);
  assert.equal(s.photos.length, 6, 'no se pierde ninguna');
  assert.equal(overflowPreview(addPhotos(createState(BUILTIN_STYLES), []), ALL_STYLES), 0);
  assert.equal(overflowMessage(0), '');
  assert.equal(overflowMessage(1), 'Con este estilo quedaría fuera 1 foto.');
  assert.equal(overflowMessage(2), 'Con este estilo quedarían fuera 2 fotos.');
});

test('un proyecto restaurado abre en Ajustes (paso 3)', async () => {
  const { restoreState } = await import('../src/core/projects.js');
  assert.equal(restoreState({ styleId: BUILTIN_STYLES[0].id }, [ph('a')], BUILTIN_STYLES).step, 3);
});

/* ---------- Giro de cada foto ---------- */
import { setPhotoRotation, straightenPhoto, resetPhotoView, selectPhoto, applySmartCrop, undoSmartCrop } from '../src/ui/steps.js';

test('setPhotoRotation, straightenPhoto y resetPhotoView cambian solo esa foto', () => {
  const s0 = addPhotos(createState(BUILTIN_STYLES), [
    { id: 'a', width: 400, height: 300, view: { zoom: 2, panX: 0.3, panY: 0 } }, { id: 'b', width: 400, height: 300 },
  ]);
  assert.equal(s0.selectedPhotoId, null);
  const s1 = setPhotoRotation(s0, 'a', 12);
  assert.deepEqual(s1.photos[0].view, { zoom: 2, panX: 0.3, panY: 0, rotate: 12 });
  assert.equal(s1.photos[1], s0.photos[1]);
  assert.equal(s0.photos[0].view.rotate, undefined); // no muta
  assert.equal(setPhotoRotation(s0, 'b', 200).photos[1].view.rotate, -160);
  assert.equal(setPhotoRotation(s0, 'b', 180).photos[1].view.rotate, 180);
  assert.equal(setPhotoRotation(s0, 'zz', 10), s0);
  const s2 = straightenPhoto(s1, 'a');
  assert.deepEqual(s2.photos[0].view, { zoom: 2, panX: 0.3, panY: 0 });
  const s3 = resetPhotoView(s1, 'a');
  assert.equal(s3.photos[0].view, undefined);
  assert.equal(resetPhotoView(s0, 'zz'), s0);
});

test('selectPhoto: selección solo de interfaz; se limpia al quitar la foto', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), [{ id: 'a', width: 1, height: 1 }]);
  s = selectPhoto(s, 'a');
  assert.equal(s.selectedPhotoId, 'a');
  assert.equal(selectPhoto(s, 'nada').selectedPhotoId, null);
  assert.equal(selectPhoto(s, null).selectedPhotoId, null);
  assert.equal(removePhoto(s, 'a').selectedPhotoId, null);
});

test('Corte inteligente y su Deshacer conservan el giro', () => {
  const s = addPhotos(createState(BUILTIN_STYLES), [
    { id: 'a', width: 4000, height: 3000, view: { zoom: 1.5, panX: 0.2, panY: 0, rotate: 25 } },
    { id: 'b', width: 4000, height: 3000, view: { zoom: 1, panX: 0, panY: 0, rotate: -90 } },
  ]);
  const cells = [{ w: 400, h: 600 }, { w: 400, h: 600 }];
  const r = applySmartCrop(s, [{ x: 0.02, y: 0.4, w: 0.1, h: 0.15 }, null], cells);
  assert.equal(r.photos[0].view.rotate, 25);
  assert.notEqual(r.photos[0].view.panX, 0.2);
  const r2 = applySmartCrop(setPhotoRotation(r, 'a', 40), [{ x: 0.5, y: 0.4, w: 0.1, h: 0.15 }, null], cells);
  assert.equal(r2.photos[0].view.rotate, 40);
  const u = undoSmartCrop(r2);
  assert.deepEqual(u.photos[0].view, { zoom: 1.5, panX: 0.2, panY: 0, rotate: 40 }); // encuadre original, giro actual
  assert.equal(u.photos[1].view.rotate, -90);
});

test('Deshacer el corte inteligente conserva el giro aplicado después', () => {
  const s = addPhotos(createState(BUILTIN_STYLES), [
    { id: 'a', width: 4000, height: 3000 },
    { id: 'b', width: 4000, height: 3000, view: { zoom: 1.5, panX: 0.2, panY: 0, rotate: 25 } },
  ]);
  const cells = [{ w: 400, h: 600 }, { w: 400, h: 600 }];
  const r = applySmartCrop(s, [{ x: 0.02, y: 0.4, w: 0.1, h: 0.15 }, { x: 0.5, y: 0.4, w: 0.1, h: 0.15 }], cells);
  const turned = setPhotoRotation(setPhotoRotation(r, 'a', 30), 'b', 0);
  const u = undoSmartCrop(turned);
  assert.equal(u.photos[0].view.rotate, 30, 'sin vista original: queda el giro nuevo');
  assert.equal(u.photos[0].view.zoom, 1);
  assert.deepEqual(u.photos[1].view, { zoom: 1.5, panX: 0.2, panY: 0 }, 'giro quitado después: no vuelve el viejo');
});

import { setCollageScale } from '../src/ui/steps.js';
test('collageScale: por defecto 0 y setCollageScale lo limita a 0..1', () => {
  const s = createState(BUILTIN_STYLES);
  assert.equal(s.collageScale, 0);
  assert.equal(setCollageScale(s, 0.4).collageScale, 0.4);
  assert.equal(setCollageScale(s, 7).collageScale, 1);
  assert.equal(setCollageScale(s, -2).collageScale, 0);
  assert.equal(setCollageScale(s, 'x'), s);
  assert.equal(setCollageScale(s, NaN), s);
  assert.equal(setCollageScale(setCollageScale(s, 0.5), 0.5).collageScale, 0.5);
});
