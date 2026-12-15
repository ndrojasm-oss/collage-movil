import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILTERS, filterCss } from '../src/core/filters.js';

const IDS = ['ninguno', 'calido', 'frio', 'mate', 'vintage', 'vivo', 'pelicula', 'dramatico', 'bn'];

test('los filtros tienen los ids esperados, en orden', () => {
  assert.deepEqual(FILTERS.map((f) => f.id), IDS);
});

test("filterCss con intensidad 0 devuelve 'none' para todos los filtros", () => {
  for (const id of IDS) assert.equal(filterCss(id, 0), 'none', id);
});

test("filterCss('ninguno', 1) devuelve 'none'", () => {
  assert.equal(filterCss('ninguno', 1), 'none');
});

test("filterCss('bn', 1) contiene 'grayscale(1)'", () => {
  assert.ok(filterCss('bn', 1).includes('grayscale(1)'));
});

test('el resto de filtros producen una receta a intensidad 1', () => {
  for (const id of IDS.filter((x) => x !== 'ninguno')) {
    const css = filterCss(id, 1);
    assert.notEqual(css, 'none', id);
    assert.match(css, /^[a-z-]+\([^)]*\)( [a-z-]+\([^)]*\))*$/, id);
  }
});

test("filterCss con id desconocido devuelve 'none' (también nombres heredados de Object)", () => {
  for (const id of ['nope', 'constructor', 'toString', '__proto__', undefined, null, 5, {}]) {
    assert.equal(filterCss(id, 1), 'none', String(id));
  }
});

test('filterCss limita la intensidad a 0..1 y trata NaN como 1', () => {
  assert.equal(filterCss('bn', 7), filterCss('bn', 1));
  assert.equal(filterCss('bn', Infinity), filterCss('bn', 1));
  assert.equal(filterCss('bn', -3), 'none');
  assert.equal(filterCss('bn', NaN), filterCss('bn', 1));
  assert.equal(filterCss('bn', undefined), filterCss('bn', 1));
});

test('la intensidad interpola: a la mitad la receta es distinta y más suave', () => {
  assert.equal(filterCss('bn', 0.5), 'grayscale(0.5)');
  assert.notEqual(filterCss('calido', 0.5), filterCss('calido', 1));
  assert.ok(filterCss('calido', 0.5).includes('sepia(0.11)'));
});

test('todos los filtros tienen nombre en español único', () => {
  const names = FILTERS.map((f) => f.name);
  assert.ok(names.every((n) => typeof n === 'string' && n.length > 0));
  assert.equal(new Set(names).size, names.length);
  assert.equal(FILTERS.find((f) => f.id === 'ninguno').name, 'Ninguno');
  assert.equal(FILTERS.find((f) => f.id === 'bn').name, 'Blanco y negro');
});
