import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panoramaSize, sliceRects, seamCrossings } from '../src/core/carousel.js';
import { CAROUSEL_STYLES } from '../src/styles/carousel.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { validateStyle, computeCells } from '../src/core/style.js';
import { renderCollage } from '../src/ui/render.js';
import { exportCarousel, carouselFileNames, exportCarouselAndShare, exportCarouselAndSave } from '../src/ui/export.js';

test('panoramaSize(3) da 3240x1350 y la lámina es 4:5', () => {
  assert.deepEqual(panoramaSize(3), { w: 3240, h: 1350 });
  assert.deepEqual(panoramaSize(2), { w: 2160, h: 1350 });
  assert.deepEqual(panoramaSize(4), { w: 4320, h: 1350 });
  assert.deepEqual(panoramaSize(3, 1000), { w: 2400, h: 1000 });
});

test('sliceRects(3, 3240, 1350) devuelve 3 láminas de 1080x1350 sin huecos', () => {
  const r = sliceRects(3, 3240, 1350);
  assert.deepEqual(r, [
    { x: 0, y: 0, w: 1080, h: 1350 },
    { x: 1080, y: 0, w: 1080, h: 1350 },
    { x: 2160, y: 0, w: 1080, h: 1350 },
  ]);
});

test('sliceRects con anchos no divisibles teselan la franja sin huecos ni solapes', () => {
  for (const slides of [2, 3, 4]) {
    for (const w of [1000, 1001, 1002, 1003, 3241, 4319, 7]) {
      const r = sliceRects(slides, w, 500);
      assert.equal(r.length, slides);
      assert.equal(r[0].x, 0);
      for (let i = 0; i < slides; i++) {
        assert.ok(Number.isInteger(r[i].x) && Number.isInteger(r[i].w), `enteros w=${w}`);
        assert.ok(r[i].w > 0);
        if (i > 0) assert.equal(r[i].x, r[i - 1].x + r[i - 1].w, `contiguas w=${w}`);
      }
      assert.equal(r[slides - 1].x + r[slides - 1].w, w, `cubre todo w=${w}`);
      const widths = r.map((q) => q.w);
      assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, 'láminas casi iguales');
    }
  }
});

test('seamCrossings detecta la celda que cruza el corte entre láminas 1 y 2', () => {
  const style = { cells: [
    { x: 0.05, y: 0, w: 0.2, h: 1 },   // dentro de la lámina 1 (0..0.333)
    { x: 0.25, y: 0, w: 0.2, h: 1 },   // cruza el corte en 1/3
    { x: 0.4, y: 0, w: 0.2, h: 1 },    // dentro de la lámina 2 (0.333..0.667)
  ] };
  assert.deepEqual(seamCrossings(style, 3), [1]);
});

test('una celda que acaba justo en el corte no lo cruza', () => {
  const style = { cells: [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }] };
  assert.deepEqual(seamCrossings(style, 2), []);
});

test('hay al menos 2 estilos por cada número de láminas y BUILTIN sigue teniendo 12', () => {
  assert.equal(BUILTIN_STYLES.length, 12);
  for (const n of [2, 3, 4]) {
    assert.ok(CAROUSEL_STYLES.filter((s) => s.slides === n).length >= 2, `láminas ${n}`);
  }
  const ids = CAROUSEL_STYLES.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'ids únicos');
  for (const id of ids) assert.ok(!BUILTIN_STYLES.some((b) => b.id === id), 'no choca con un estilo incluido');
});

test('todos los CAROUSEL_STYLES pasan validateStyle, son 4:5 y tienen celdas que cruzan un corte', () => {
  for (const s of CAROUSEL_STYLES) {
    assert.deepEqual(validateStyle(s), { ok: true, errors: [] }, s.id);
    assert.deepEqual(s.formats, ['4:5']);
    assert.ok([2, 3, 4].includes(s.slides));
    const cross = seamCrossings(s, s.slides);
    assert.ok(cross.length >= 1, `${s.id} cruza algún corte`);
    assert.ok(cross.length < s.cells.length, `${s.id} tiene también celdas dentro de una lámina`);
  }
});

test('las celdas de un estilo de carrusel no se solapan', () => {
  for (const s of CAROUSEL_STYLES) {
    const c = computeCells(s, 1000 * s.slides, 1000);
    for (let i = 0; i < c.length; i++) {
      for (let j = i + 1; j < c.length; j++) {
        const ox = Math.min(c[i].x + c[i].w, c[j].x + c[j].w) - Math.max(c[i].x, c[j].x);
        const oy = Math.min(c[i].y + c[i].h, c[j].y + c[j].h) - Math.max(c[i].y, c[j].y);
        assert.ok(!(ox > 0.5 && oy > 0.5), `${s.id}: ${i} y ${j} se solapan`);
      }
    }
  }
});

test('el texto del título puede cruzar un corte: está declarado en el estilo y el esquema lo admite', () => {
  for (const s of CAROUSEL_STYLES) {
    const t = (s.decor || []).find((d) => d.type === 'text' && d.slot === 'title');
    assert.ok(t, `${s.id} tiene título`);
    // el título empieza dentro de la franja y, con tamaño relativo al ancho TOTAL, puede pasar el corte
    assert.ok(t.x > 0 && t.x < 1);
  }
});

test('validateStyle: slides debe ser un entero entre 2 y 4 cuando existe', () => {
  const base = { id: 'c', name: 'C', version: 1, formats: ['4:5'], background: '#111', cells: [{ x: 0, y: 0, w: 1, h: 1 }] };
  for (const n of [2, 3, 4]) assert.equal(validateStyle({ ...base, slides: n }).ok, true);
  for (const n of [1, 5, 2.5, '3', null, NaN]) assert.equal(validateStyle({ ...base, slides: n }).ok, false, String(n));
  assert.equal(validateStyle(base).ok, true, 'sin slides sigue siendo válido');
});

/* ---------- Exportación ---------- */

// Lienzo falso que registra cómo se usa; los recortes registran sus drawImage.
function fakeStrip(w, h) {
  const log = { slices: [], filterSets: 0, drawn: [] };
  const mkCtx = (owner) => {
    let filter = 'none';
    return {
      drawImage: (...a) => owner.draws.push(a),
      get filter() { return filter; },
      set filter(v) { filter = v; log.filterSets++; },
    };
  };
  const strip = { width: w, height: h, draws: [], getContext: () => stripCtx };
  const stripCtx = mkCtx(strip);
  const createCanvas = (cw, ch) => {
    const c = {
      width: cw, height: ch, draws: [], freed: false,
      getContext: () => ctx,
      toBlob(cb, type) { cb({ type, w: c.width, h: c.height, from: log.slices.indexOf(c) }); },
    };
    const ctx = mkCtx(c);
    log.slices.push(c);
    return c;
  };
  return { strip, createCanvas, log };
}

test('exportCarousel devuelve un PNG por lámina, en orden, de 1080x1350', async () => {
  const { strip, createCanvas, log } = fakeStrip(3240, 1350);
  const blobs = await exportCarousel(strip, 3, 'Collage 2026-12-15.png', { createCanvas });
  assert.equal(blobs.length, 3);
  assert.deepEqual(blobs.map((b) => b.type), ['image/png', 'image/png', 'image/png']);
  assert.deepEqual(blobs.map((b) => [b.w, b.h]), [[1080, 1350], [1080, 1350], [1080, 1350]]);
  assert.deepEqual(blobs.map((b) => b.from), [0, 1, 2]);
  // cada lámina copia SU trozo de la franja: origen x = 0, 1080, 2160, sin escalar
  const sources = log.slices.map((c) => c.draws[0]);
  assert.deepEqual(sources.map((d) => d.slice(1, 5)), [[0, 0, 1080, 1350], [1080, 0, 1080, 1350], [2160, 0, 1080, 1350]]);
  assert.deepEqual(sources.map((d) => d.slice(5)), Array(3).fill([0, 0, 1080, 1350]));
  assert.ok(sources.every((d) => d[0] === strip));
});

test('el filtro se aplica una sola vez sobre la franja completa y no por lámina', async () => {
  const { strip, createCanvas, log } = fakeStrip(3240, 1350);
  const stripCtx = strip.getContext('2d');
  // el collage completo se dibuja UNA vez en la franja (con filtro) antes de cortar
  const style = CAROUSEL_STYLES.find((s) => s.slides === 3);
  const layerCtx = { calls: 0, save() {}, restore() {}, beginPath() {}, clip() {}, fill() {}, fillRect() {}, fillText() {}, drawImage() {}, roundRect() {}, rect() {}, translate() {}, rotate() {}, setLineDash() {}, stroke() {}, arcTo() {}, moveTo() {}, lineTo() {}, closePath() {} };
  Object.assign(stripCtx, { save() {}, restore() {}, fillRect() {}, fillText() {}, beginPath() {}, roundRect() {}, clip() {}, fill() {}, rotate() {}, translate() {}, rect() {}, stroke() {}, setLineDash() {} });
  let layers = 0;
  renderCollage(stripCtx, style, [], {
    width: 3240, height: 1350, gap: 0, radius: 0, filter: { id: 'vintage', intensity: 1 },
    createCanvas: () => { layers++; return { getContext: () => layerCtx, width: 1 }; },
  });
  assert.equal(layers, 1, 'una sola capa intermedia para toda la franja');
  assert.equal(log.filterSets, 1, 'ctx.filter se asigna una vez en la franja');
  const before = log.filterSets;
  await exportCarousel(strip, 3, 'a.png', { createCanvas });
  assert.equal(log.filterSets, before, 'cortar en láminas no vuelve a filtrar');
});

test('exportCarousel libera el lienzo de cada lámina y falla en español si toBlob da null', async () => {
  const { strip, createCanvas, log } = fakeStrip(2160, 1350);
  await exportCarousel(strip, 2, 'a.png', { createCanvas });
  assert.ok(log.slices.every((c) => c.width === 0), 'láminas liberadas');
  const bad = (w, h) => ({ width: w, height: h, getContext: () => ({ drawImage() {} }), toBlob: (cb) => cb(null) });
  await assert.rejects(exportCarousel(strip, 2, 'a.png', { createCanvas: bad }), /No se pudo crear la imagen/);
});

test('carouselFileNames numera las láminas y respeta el juego de caracteres', () => {
  assert.deepEqual(carouselFileNames('Collage 2026-12-15.png', 3), [
    'Collage 2026-12-15 carrusel 1.png', 'Collage 2026-12-15 carrusel 2.png', 'Collage 2026-12-15 carrusel 3.png',
  ]);
  for (const n of carouselFileNames('Mi collage ñ/é:*?.png', 2)) assert.match(n, /^[A-Za-z0-9 ._-]+$/);
});

function shareEnv({ canShare = true, share } = {}) {
  const log = { clicks: [], shared: [] };
  const nav = {};
  if (share !== null) nav.share = share || (async (d) => { log.shared.push(d); });
  nav.canShare = () => canShare;
  const env = {
    navigator: nav,
    document: { createElement: () => { const a = { style: {}, click() { log.clicks.push(a.download); }, remove() {} }; return a; }, body: { appendChild() {} } },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    setTimeout() {},
  };
  return { env, log };
}

test('exportCarouselAndShare comparte todas las láminas en UNA llamada y en orden', async () => {
  const { strip, createCanvas } = fakeStrip(3240, 1350);
  const { env, log } = shareEnv();
  const r = await exportCarouselAndShare(strip, 3, 'Collage 2026-12-15.png', { ...env, createCanvas });
  assert.equal(r, 'shared');
  assert.equal(log.shared.length, 1);
  assert.deepEqual(log.shared[0].files.map((f) => f.name), carouselFileNames('Collage 2026-12-15.png', 3));
  assert.ok(log.shared[0].files.every((f) => f.type === 'image/png'));
  assert.equal(log.shared[0].title, 'Carrusel');
});

test('sin Web Share el carrusel se descarga numerado; guardar nunca abre la hoja', async () => {
  const { strip, createCanvas } = fakeStrip(2160, 1350);
  const noShare = shareEnv({ share: null });
  assert.equal(await exportCarouselAndShare(strip, 2, 'Collage 2026-12-15.png', { ...noShare.env, createCanvas }), 'downloaded');
  assert.deepEqual(noShare.log.clicks, ['Collage 2026-12-15 carrusel 1.png', 'Collage 2026-12-15 carrusel 2.png']);

  const withShare = shareEnv();
  assert.equal(await exportCarouselAndSave(strip, 2, 'Collage 2026-12-15.png', { ...withShare.env, createCanvas }), 'downloaded');
  assert.equal(withShare.log.shared.length, 0);
  assert.deepEqual(withShare.log.clicks, ['Collage 2026-12-15 carrusel 1.png', 'Collage 2026-12-15 carrusel 2.png']);
});
