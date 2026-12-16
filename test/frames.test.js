import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FRAMES, isFrameId, frameLayout } from '../src/core/frames.js';

test('FRAMES tiene los 4 marcos con sus etiquetas exactas', () => {
  assert.deepEqual(FRAMES.map((f) => [f.id, f.label]), [
    ['none', 'Sin marco'], ['galeria', 'Galería'], ['negro', 'Negro'], ['madera', 'Madera clara'],
  ]);
  assert.ok(isFrameId('galeria') && !isFrameId('dorado') && !isFrameId(undefined));
});

test('frameLayout none deja el lienzo completo', () => {
  assert.deepEqual(frameLayout('none', 1728, 2160), { inner: { x: 0, y: 0, w: 1728, h: 2160 }, layers: [] });
  assert.deepEqual(frameLayout('desconocido', 100, 200).inner, { x: 0, y: 0, w: 100, h: 200 });
});

test('galeria deja el interior centrado con los márgenes pedidos', () => {
  const { inner, layers } = frameLayout('galeria', 1728, 2160);
  const m = Math.round(0.07 * 1728), f = Math.round(0.012 * 1728);
  assert.equal(inner.x, m + f);
  assert.equal(inner.y, m + f);
  assert.equal(inner.w, 1728 - 2 * (m + f));
  assert.equal(inner.h, 2160 - 2 * (m + f));
  assert.deepEqual(layers[0], { x: 0, y: 0, w: 1728, h: 2160, color: '#FFFFFF' });
  assert.deepEqual(layers[1], { x: m, y: m, w: 1728 - 2 * m, h: 2160 - 2 * m, color: '#000000' });
});

test('negro: marco del 4 % del lado menor', () => {
  const { inner, layers } = frameLayout('negro', 1000, 1250);
  assert.deepEqual(inner, { x: 40, y: 40, w: 920, h: 1170 });
  assert.equal(layers.length, 1);
  assert.equal(layers[0].color, '#000000');
});

test('madera: color #C9A27A con un filete interior más oscuro', () => {
  const { inner, layers } = frameLayout('madera', 1000, 1250);
  assert.deepEqual(inner, { x: 40, y: 40, w: 920, h: 1170 });
  assert.equal(layers[0].color, '#C9A27A');
  assert.equal(layers[1].color, '#A07C55');
  assert.ok(layers[1].x > 0 && layers[1].x < inner.x, 'el filete queda dentro del marco, pegado al collage');
});

test('el interior siempre cabe en el lienzo, incluso en tamaños mínimos', () => {
  for (const id of ['galeria', 'negro', 'madera']) {
    for (const [W, H] of [[1080, 1350], [1215, 2160], [2160, 2160], [10, 10], [1, 1]]) {
      const { inner } = frameLayout(id, W, H);
      assert.ok(inner.w >= 1 && inner.h >= 1 && inner.x >= 0 && inner.y >= 0, `${id} ${W}x${H}`);
      assert.ok(inner.x + inner.w <= W && inner.y + inner.h <= H, `${id} ${W}x${H}`);
    }
  }
});
