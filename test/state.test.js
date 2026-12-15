import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createState, canAdvance, advance, back, goTo, addPhotos, removePhoto,
  setStyle, setFormat, formatSize, stylesForFormat, leftOutPhotos,
  takePhoto, leftOutIndices, leftOutMessage, setFilter,
} from '../src/ui/steps.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';

const ph = (id) => ({ id, width: 100, height: 100 });

test('avanzar sin fotos no pasa del paso 1', () => {
  const s = createState(BUILTIN_STYLES);
  assert.equal(canAdvance(s), false);
  assert.equal(advance(s).step, 1);
});

test('con fotos se avanza hasta el paso 4 y no más', () => {
  let s = addPhotos(createState(BUILTIN_STYLES), [ph('a')]);
  for (let i = 0; i < 6; i++) s = advance(s);
  assert.equal(s.step, 4);
  assert.equal(back(s).step, 3);
  assert.equal(goTo(createState(BUILTIN_STYLES), 3).step, 1);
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
