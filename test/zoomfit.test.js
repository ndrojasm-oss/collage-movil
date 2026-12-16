import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentBounds, maxScale, collageFactor, scaledCells, toContentPoint, rotatedBounds } from '../src/core/zoomfit.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { INSPIRED_STYLES } from '../src/styles/inspirados.js';

const near = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${m} ${a} != ${b}`);
const W = 1080, H = 1350;

test('contentBounds de un estilo incluido', () => {
  const duo = BUILTIN_STYLES.find((s) => s.id === 'rejilla-4');
  const b = contentBounds(duo, W, H, { gap: 0 });
  near(b.x, 0.04 * W); near(b.y, 0.04 * H); near(b.w, 0.92 * W); near(b.h, 0.92 * H);
});

test('contentBounds cuenta el giro de la celda y los rects extra', () => {
  const st = { id: 'x', name: 'x', version: 1, background: '#222', cells: [{ x: 0.3, y: 0.3, w: 0.4, h: 0.4, rotate: 45 }] };
  const b = contentBounds(st, 1000, 1000, { gap: 0 });
  assert.ok(b.w > 400 && b.w < 570, `${b.w}`); // 400 * (cos45+sin45) = 565
  const e = contentBounds(st, 1000, 1000, { gap: 0, extra: [{ x: 10, y: 20, w: 30, h: 40 }] });
  near(e.x, 10); near(e.y, 20);
  assert.equal(contentBounds({ cells: [] }, 1000, 1000), null);
});

test('contentBounds de un mapa es la caja de la silueta', () => {
  const map = INSPIRED_STYLES.find((s) => s.shape);
  const b = contentBounds(map, W, H, {});
  assert.ok(b.w > 0 && b.h > 0 && b.x >= 0 && b.x + b.w <= W);
});

test('maxScale hace tocar el borde sin pasarse', () => {
  const b = { x: 0.04 * W, y: 0.04 * H, w: 0.92 * W, h: 0.92 * H };
  const s = maxScale(b, W, H, 0.015);
  const e = 0.015 * W;
  const left = W / 2 - (W / 2 - b.x) * s, right = W / 2 + (b.x + b.w - W / 2) * s;
  const top = H / 2 - (H / 2 - b.y) * s, bottom = H / 2 + (b.y + b.h - H / 2) * s;
  assert.ok(left >= e - 1e-6 && right <= W - e + 1e-6 && top >= e - 1e-6 && bottom <= H - e + 1e-6);
  assert.ok(Math.abs(left - e) < 1e-6 || Math.abs(top - e) < 1e-6, 'toca el borde');
  assert.equal(maxScale({ x: 0, y: 0, w: W, h: H }, W, H), 1); // ya ocupa todo: no crece
  assert.equal(maxScale(null, W, H), 1);
});

test('maxScale con contenido descentrado se limita por el lado ajustado', () => {
  const s = maxScale({ x: 0.4 * W, y: 0.4 * H, w: 0.55 * W, h: 0.2 * H }, W, H, 0.015);
  assert.ok(s > 1 && s < 2);
  const right = W / 2 + (0.95 * W - W / 2) * s;
  assert.ok(right <= W - 0.015 * W + 1e-6);
});

test('collageFactor: 0 = 1, 1 = máximo, fuera de rango se recorta', () => {
  assert.equal(collageFactor(0, 1.4), 1);
  near(collageFactor(1, 1.4), 1.4); near(collageFactor(0.5, 1.4), 1.2);
  assert.equal(collageFactor(-3, 1.4), 1); near(collageFactor(9, 1.4), 1.4);
  assert.equal(collageFactor(undefined, 1.4), 1); assert.equal(collageFactor(1, 0.5), 1);
});

test('scaledCells y toContentPoint son inversas y s=1 no cambia nada', () => {
  const cells = [{ x: 100, y: 200, w: 300, h: 400 }];
  assert.equal(scaledCells(cells, W, H, 1), cells);
  const sc = scaledCells(cells, W, H, 1.5);
  near(sc[0].w, 450); near(sc[0].x, W / 2 + (100 - W / 2) * 1.5);
  const back = toContentPoint({ x: sc[0].x, y: sc[0].y }, W, H, 1.5);
  near(back.x, 100); near(back.y, 200);
});

test('rotatedBounds de 90 grados intercambia ancho y alto', () => {
  const b = rotatedBounds({ x: 0, y: 0, w: 100, h: 40 }, 90);
  near(b.w, 40); near(b.h, 100); near(b.x, 30); near(b.y, -30);
});

test('con escala máxima, las celdas de todos los estilos incluidos quedan dentro del lienzo', () => {
  for (const st of [...BUILTIN_STYLES, ...INSPIRED_STYLES]) {
    if (st.shape) continue;
    for (const [w, h] of [[1080, 1920], [1080, 1350], [1080, 1080]]) {
      const b = contentBounds(st, w, h, { gap: 12 });
      if (!b) continue;
      const s = maxScale(b, w, h, 0.015);
      const sb = scaledCells([b], w, h, s)[0];
      assert.ok(sb.x >= -1e-6 && sb.y >= -1e-6 && sb.x + sb.w <= w + 1e-6 && sb.y + sb.h <= h + 1e-6, `${st.id} ${w}x${h}`);
    }
  }
});
