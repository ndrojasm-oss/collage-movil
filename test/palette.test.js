import test from 'node:test';
import assert from 'node:assert/strict';
import { dominantColors, suggestPalette, contrastRatio, mergePixels, hexToHsl } from '../src/core/palette.js';

function solid(parts) {
  // parts: [[r,g,b,a,count], ...]
  const n = parts.reduce((s, p) => s + p[4], 0);
  const buf = new Uint8ClampedArray(n * 4);
  let o = 0;
  for (const [r, g, b, a, c] of parts) for (let i = 0; i < c; i++) { buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = a; }
  return buf;
}

test('dominantColors devuelve los colores de una imagen de dos tonos en orden de peso', () => {
  const img = solid([[200, 30, 30, 255, 30], [20, 40, 200, 255, 70]]);
  assert.deepEqual(dominantColors(img, 5), ['#1428c8', '#c81e1e']);
  assert.deepEqual(dominantColors(img, 5), dominantColors(img, 5));
});

test('dominantColors ignora píxeles transparentes y no falla con imagen vacía', () => {
  const img = solid([[255, 255, 255, 0, 50], [10, 200, 10, 255, 5]]);
  assert.deepEqual(dominantColors(img), ['#0ac80a']);
  assert.deepEqual(dominantColors(new Uint8ClampedArray(0)), []);
  assert.deepEqual(dominantColors(solid([[1, 2, 3, 0, 10]])), []);
  assert.deepEqual(dominantColors(null), []);
});

test('dominantColors respeta k', () => {
  const img = solid([[255, 0, 0, 255, 10], [0, 255, 0, 255, 10], [0, 0, 255, 255, 10]]);
  assert.equal(dominantColors(img, 2).length, 2);
});

test('contrastRatio(#000000, #ffffff) es 21', () => {
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#ffffff', '#000000'), 21);
  assert.equal(contrastRatio('#777777', '#777777'), 1);
});

test('suggestPalette da texto con contraste >= 4.5 sobre el fondo', () => {
  const sets = [
    ['#c81e1e', '#1428c8'], ['#ffff00'], ['#808080', '#7f7f7f'], ['#000000'], ['#ffffff'],
    ['#8a6a4a', '#d9b48f', '#2f2a26'], ['#00ff00', '#ff00ff'], [],
  ];
  for (const s of sets) {
    const p = suggestPalette(s);
    assert.ok(contrastRatio(p.background, p.text) >= 4.5, `${s} -> ${JSON.stringify(p)}`);
    assert.match(p.frame, /^#[0-9a-f]{6}$/);
    assert.match(p.background, /^#[0-9a-f]{6}$/);
  }
});

test('suggestPalette con colores muy saturados baja la saturación del fondo', () => {
  const p = suggestPalette(['#ff0000', '#00ff00']);
  assert.ok(hexToHsl(p.background).s < 0.4);
  assert.ok(hexToHsl(p.frame).s < 0.6);
});

test('suggestPalette conserva el matiz del color dominante', () => {
  const p = suggestPalette(['#2060d0']);
  const h = hexToHsl(p.background).h;
  assert.ok(Math.abs(h - hexToHsl('#2060d0').h) < 8);
});

test('mergePixels une varias miniaturas en un solo buffer', () => {
  const m = mergePixels([new Uint8ClampedArray([1, 2, 3, 255]), new Uint8ClampedArray([4, 5, 6, 255]), null]);
  assert.deepEqual([...m], [1, 2, 3, 255, 4, 5, 6, 255]);
});
