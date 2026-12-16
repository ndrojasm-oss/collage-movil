import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStyle, computeCells } from '../src/core/style.js';

const base = () => ({
  id: 'demo', name: 'Demo', version: 1, formats: ['1:1'], background: '#111',
  cells: [{ x: 0, y: 0, w: 1, h: 1 }],
});

test('validateStyle acepta un estilo correcto', () => {
  assert.deepEqual(validateStyle(base()), { ok: true, errors: [] });
});

test('validateStyle rechaza celdas fuera de 0..1', () => {
  const s = base();
  s.cells = [{ x: 0.5, y: 0, w: 0.8, h: 1 }];
  const r = validateStyle(s);
  assert.equal(r.ok, false);
  assert.ok(r.errors.length > 0);
  s.cells = [{ x: -0.1, y: 0, w: 0.5, h: 1 }];
  assert.equal(validateStyle(s).ok, false);
});

test('validateStyle exige id, name, version y al menos 1 celda', () => {
  for (const k of ['id', 'name', 'version']) {
    const s = base(); delete s[k];
    assert.equal(validateStyle(s).ok, false, k);
  }
  const s = base(); s.cells = [];
  assert.equal(validateStyle(s).ok, false);
  assert.equal(validateStyle(null).ok, false);
  assert.equal(validateStyle('x').ok, false);
});

const grid = () => ({
  ...base(),
  cells: [
    { x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 },
    { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
  ],
});

test('computeCells con gap 0 cubre exactamente el lienzo en una rejilla 2x2', () => {
  const r = computeCells(grid(), 1000, 800, { gap: 0 });
  assert.deepEqual(r, [
    { x: 0, y: 0, w: 500, h: 400 }, { x: 500, y: 0, w: 500, h: 400 },
    { x: 0, y: 400, w: 500, h: 400 }, { x: 500, y: 400, w: 500, h: 400 },
  ]);
});

test('computeCells con gap 20 deja 20 px entre celdas', () => {
  const r = computeCells(grid(), 1000, 800, { gap: 20 });
  assert.equal(r[1].x - (r[0].x + r[0].w), 20);
  assert.equal(r[2].y - (r[0].y + r[0].h), 20);
  // bordes exteriores intactos
  assert.equal(r[0].x, 0); assert.equal(r[0].y, 0);
  assert.equal(r[3].x + r[3].w, 1000); assert.equal(r[3].y + r[3].h, 800);
});

/* ---------- Endurecimiento (los packs no son de confianza) ---------- */
const bad = (patch) => ({ ...base(), ...patch });

test('validateStyle: id solo a-z, 0-9 y guiones, hasta 40', () => {
  for (const id of ['', 'A', 'con espacio', 'a/b', '../x', 'x'.repeat(41), 5, 'ñ']) {
    assert.equal(validateStyle(bad({ id })).ok, false, String(id));
  }
  assert.equal(validateStyle(bad({ id: 'ok-1' })).ok, true);
  assert.equal(validateStyle(bad({ id: 'x'.repeat(40) })).ok, true);
});

test('validateStyle: name es texto de hasta 40 caracteres', () => {
  assert.equal(validateStyle(bad({ name: 'x'.repeat(41) })).ok, false);
  assert.equal(validateStyle(bad({ name: 'x'.repeat(40) })).ok, true);
  assert.equal(validateStyle(bad({ name: 7 })).ok, false);
});

test('validateStyle: version entero positivo', () => {
  for (const version of [0, -1, 1.5, NaN, Infinity, '1']) assert.equal(validateStyle(bad({ version })).ok, false, String(version));
  assert.equal(validateStyle(bad({ version: 3 })).ok, true);
});

test('validateStyle: formats no vacío con 9:16, 4:5 o 1:1', () => {
  for (const formats of [undefined, [], '1:1', ['16:9'], ['1:1', 3], [null]]) assert.equal(validateStyle(bad({ formats })).ok, false, JSON.stringify(formats));
  assert.equal(validateStyle(bad({ formats: ['9:16', '4:5', '1:1'] })).ok, true);
});

test('validateStyle: background es un color hex CSS', () => {
  for (const background of [undefined, 'red', 'url(x)', '#12', '#12345', '#GGG', '#1234567890', 5, 'expression(1)']) {
    assert.equal(validateStyle(bad({ background })).ok, false, String(background));
  }
  for (const background of ['#111', '#1E1F22', '#1E1F22cc', '#abcd']) assert.equal(validateStyle(bad({ background })).ok, true, background);
});

test('validateStyle: celdas finitas, hasta 24 y rotate entre -45 y 45', () => {
  for (const c of [{ x: 0, y: 0, w: Infinity, h: 1 }, { x: NaN, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 0, h: 1 }]) {
    assert.equal(validateStyle(bad({ cells: [c] })).ok, false);
  }
  const cell = (rotate) => ({ x: 0, y: 0, w: 0.5, h: 0.5, rotate });
  assert.equal(validateStyle(bad({ cells: [cell(46)] })).ok, false);
  assert.equal(validateStyle(bad({ cells: [cell(-46)] })).ok, false);
  assert.equal(validateStyle(bad({ cells: [cell(NaN)] })).ok, false);
  assert.equal(validateStyle(bad({ cells: [cell('3')] })).ok, false);
  assert.equal(validateStyle(bad({ cells: [cell(45)] })).ok, true);
  assert.equal(validateStyle(bad({ cells: [cell(-45)] })).ok, true);
  const many = (n) => Array.from({ length: n }, () => ({ x: 0, y: 0, w: 0.1, h: 0.1 }));
  assert.equal(validateStyle(bad({ cells: many(24) })).ok, true);
  assert.equal(validateStyle(bad({ cells: many(25) })).ok, false);
});

test('validateStyle: decor, si existe, es un array', () => {
  assert.equal(validateStyle(bad({ decor: {} })).ok, false);
  assert.equal(validateStyle(bad({ decor: 'x' })).ok, false);
  assert.equal(validateStyle(bad({ decor: [{ type: 'desconocido' }, 5, null] })).ok, true);
  assert.equal(validateStyle(bad({ decor: [] })).ok, true);
});

test('computeCells tolera opts nulo, gap negativo o no numérico', () => {
  const s = { cells: [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }] };
  const plain = computeCells(s, 100, 100, { gap: 0 });
  assert.deepEqual(computeCells(s, 100, 100, null), plain);
  assert.deepEqual(computeCells(s, 100, 100, undefined), plain);
  assert.deepEqual(computeCells(s, 100, 100, { gap: -20 }), plain);
  assert.deepEqual(computeCells(s, 100, 100, { gap: NaN }), plain);
  assert.deepEqual(computeCells(s, 100, 100, { gap: '9' }), plain);
});

// ---- Estilos v2, tarea 2: fade, backdrop y radius por celda ----
test('validateStyle acepta fade, backdrop y radius por celda válidos', () => {
  const s = base();
  s.cells = [{ x: 0, y: 0, w: 1, h: 1, fade: { side: 'bottom', size: 0.4 }, radius: 24 }];
  s.backdrop = { source: 'chosen', blur: 20 };
  assert.deepEqual(validateStyle(s), { ok: true, errors: [] });
  for (const side of ['top', 'left', 'right']) {
    s.cells = [{ x: 0, y: 0, w: 1, h: 1, fade: { side, size: 0.05 } }];
    assert.equal(validateStyle(s).ok, true, side);
  }
  s.backdrop = { source: 'first', blur: 0 };
  assert.equal(validateStyle(s).ok, true);
});

test('validateStyle rechaza fade con side o size fuera de rango', () => {
  const bad = [
    { side: 'diagonal', size: 0.3 }, { side: 'bottom', size: 0.04 }, { side: 'bottom', size: 0.81 },
    { side: 'bottom', size: '0.3' }, { side: 'bottom' }, { size: 0.3 }, 'bottom', null, [],
  ];
  for (const fade of bad) {
    const s = base();
    s.cells = [{ x: 0, y: 0, w: 1, h: 1, fade }];
    assert.equal(validateStyle(s).ok, false, JSON.stringify(fade));
  }
});

test('validateStyle rechaza backdrop con source o blur inválidos', () => {
  const bad = [
    { source: 'otra', blur: 10 }, { source: 'first', blur: -1 }, { source: 'first', blur: 41 },
    { source: 'first', blur: 'x' }, { blur: 10 }, 'first', null, [],
  ];
  for (const backdrop of bad) {
    const s = base();
    s.backdrop = backdrop;
    assert.equal(validateStyle(s).ok, false, JSON.stringify(backdrop));
  }
});

test('validateStyle valida el radius por celda (0..200)', () => {
  for (const r of [0, 12.5, 200]) {
    const s = base(); s.cells = [{ x: 0, y: 0, w: 1, h: 1, radius: r }];
    assert.equal(validateStyle(s).ok, true, String(r));
  }
  for (const r of [-1, 201, '10', NaN, null]) {
    const s = base(); s.cells = [{ x: 0, y: 0, w: 1, h: 1, radius: r }];
    assert.equal(validateStyle(s).ok, false, String(r));
  }
});

test('validateStyle acepta shape con cells vacías y rechaza país desconocido', () => {
  const s = { ...base(), cells: [], shape: { country: 'colombia', box: { x: 0.1, y: 0.05, w: 0.8, h: 0.7 } } };
  assert.deepEqual(validateStyle(s), { ok: true, errors: [] });
  assert.equal(validateStyle({ ...s, shape: { ...s.shape, country: 'espana' } }).ok, true);
  assert.equal(validateStyle({ ...s, shape: { ...s.shape, country: 'francia' } }).ok, false);
  assert.equal(validateStyle({ ...s, shape: 'colombia' }).ok, false);
  assert.equal(validateStyle({ ...s, shape: undefined }).ok, false, 'cells vacías sin shape');
});

test('validateStyle exige una caja de mapa finita dentro de 0..1', () => {
  const mk = (box) => ({ ...base(), cells: [], shape: { country: 'espana', box } });
  assert.equal(validateStyle(mk({ x: 0, y: 0, w: 1, h: 1 })).ok, true);
  for (const box of [
    { x: 0, y: 0, w: 0, h: 1 }, { x: 0.5, y: 0, w: 0.6, h: 1 }, { x: -0.1, y: 0, w: 0.5, h: 0.5 },
    { x: 0, y: 0, w: NaN, h: 1 }, { x: 0, y: 0, w: Infinity, h: 1 }, { x: 0, y: 0.2, w: 1, h: 0.9 }, null, [],
  ]) assert.equal(validateStyle(mk(box)).ok, false, JSON.stringify(box));
});

test('validateStyle: un estilo de país debe tener cells vacías', () => {
  const s = { ...base(), shape: { country: 'colombia', box: { x: 0, y: 0, w: 1, h: 1 } } };
  assert.equal(validateStyle(s).ok, false, 'shape con celdas');
  assert.equal(validateStyle({ ...s, cells: [] }).ok, true);
});

/* ---------- Disposición por formato (layouts) y marcos de celda ---------- */
import { styleAt } from '../src/core/style.js';

const two = () => ({
  id: 'demo2', name: 'Demo', version: 1, formats: ['9:16', '4:5'], background: '#111',
  cells: [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }],
  decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.9, size: 0.05, font: 'great-vibes', align: 'center' }],
});

test('validateStyle acepta layouts por formato con celdas y decoración propias', () => {
  const s = { ...two(), layouts: { '9:16': {
    cells: [{ x: 0, y: 0, w: 1, h: 0.4 }, { x: 0, y: 0.4, w: 1, h: 0.4 }],
    decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.85, size: 0.06, font: 'allura', align: 'center' }],
  } } };
  assert.deepEqual(validateStyle(s), { ok: true, errors: [] });
});

test('validateStyle rechaza layouts mal formados', () => {
  const cells = [{ x: 0, y: 0, w: 1, h: 0.4 }, { x: 0, y: 0.4, w: 1, h: 0.4 }];
  const bad = [
    'nada', [], { '1:1': { cells } }, { '9:16': 'x' }, { '9:16': { cells: cells.slice(0, 1) } },
    { '9:16': { cells: [{ x: 0, y: 0, w: 2, h: 1 }, cells[1]] } }, { '9:16': { decor: 'x' } },
    { '9:16': { decor: [{ type: 'text', slot: 'title', x: 0, y: 0, font: 'comic' }] } },
    { '9:16': { box: { x: 0, y: 0, w: 1, h: 1 } } }, { '9:16': { raro: 1 } },
  ];
  for (const layouts of bad) assert.equal(validateStyle({ ...two(), layouts }).ok, false, JSON.stringify(layouts));
});

test('validateStyle: en un mapa layouts solo cambia la caja y la decoración', () => {
  const map = { ...base(), formats: ['9:16', '1:1'], cells: [], shape: { country: 'colombia', box: { x: 0.1, y: 0.1, w: 0.8, h: 0.7 } } };
  assert.equal(validateStyle({ ...map, layouts: { '9:16': { box: { x: 0.05, y: 0.05, w: 0.9, h: 0.7 } } } }).ok, true);
  assert.equal(validateStyle({ ...map, layouts: { '9:16': { box: { x: 0.5, y: 0, w: 0.9, h: 0.7 } } } }).ok, false);
  assert.equal(validateStyle({ ...map, layouts: { '9:16': { cells: [{ x: 0, y: 0, w: 1, h: 1 }] } } }).ok, false);
});

test('styleAt elige la disposición del formato más parecido al lienzo', () => {
  const s = { ...two(), layouts: { '9:16': { decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.7 }] } } };
  assert.equal(styleAt(s, 1080, 1920).decor[0].y, 0.7);
  assert.equal(styleAt(s, 1015, 1960).decor[0].y, 0.7, 'con marco al exportar el lienzo interior es algo más estrecho');
  assert.equal(styleAt(s, 1080, 1350).decor[0].y, 0.9, '4:5 sin disposición propia: la base');
  assert.equal(styleAt(s, 1080, 1920), styleAt(s, 1080, 1920), 'mismo objeto en cada llamada');
  assert.equal(styleAt(s, 1080, 1920).cells, s.cells);
  const plain = two();
  assert.equal(styleAt(plain, 1080, 1920), plain);
  const map = { ...base(), formats: ['9:16', '1:1'], cells: [], shape: { country: 'colombia', box: { x: 0.1, y: 0.1, w: 0.8, h: 0.7 } },
    layouts: { '9:16': { box: { x: 0.05, y: 0.05, w: 0.9, h: 0.7 } } } };
  assert.deepEqual(styleAt(map, 1080, 1920).shape, { country: 'colombia', box: { x: 0.05, y: 0.05, w: 0.9, h: 0.7 } });
  assert.equal(styleAt(map, 1080, 1080).shape.box.x, 0.1);
});

test('validateStyle comprueba el marco de celda: polaroid o solid, pad y chin acotados', () => {
  const mk = (frame) => ({ ...base(), decor: [{ type: 'frame', ...frame }] });
  assert.equal(validateStyle(mk({ style: 'polaroid' })).ok, true);
  assert.equal(validateStyle(mk({ style: 'solid', color: '#000000', pad: 0.03, chin: 0.2 })).ok, true);
  for (const f of [{ style: 'madera' }, { style: 'solid', pad: -0.1 }, { style: 'solid', pad: 0.5 }, { style: 'polaroid', chin: 1 }, { style: 'polaroid', chin: 'x' }]) {
    assert.equal(validateStyle(mk(f)).ok, false, JSON.stringify(f));
  }
});

test('validateStyle: maxW de un texto entre 0 y 1', () => {
  const mk = (maxW) => ({ ...base(), decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.5, maxW }] });
  assert.equal(validateStyle(mk(0.5)).ok, true);
  for (const v of [0, -0.2, 1.5, 'x', NaN]) assert.equal(validateStyle(mk(v)).ok, false, String(v));
});

test('validateStyle: un carrusel no admite layouts e inFrame es booleano', () => {
  const car = { ...two(), formats: ['4:5'], slides: 2, layouts: { '4:5': { decor: [] } } };
  assert.equal(validateStyle(car).ok, false);
  const { layouts, ...sin } = car;
  assert.equal(validateStyle(sin).ok, true);
  const mk = (inFrame) => ({ ...base(), decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.5, inFrame }] });
  assert.equal(validateStyle(mk(true)).ok, true);
  assert.equal(validateStyle(mk('si')).ok, false);
});

test('validateStyle: un carrusel no puede ser un mapa (shape con slides)', () => {
  const pais = { ...base(), cells: [], shape: { country: 'colombia', box: { x: 0.1, y: 0.05, w: 0.8, h: 0.7 } } };
  assert.equal(validateStyle(pais).ok, true);
  const car = { ...pais, formats: ['4:5'], slides: 2 };
  const v = validateStyle(car);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => /carrusel/.test(e) && /shape/.test(e)), v.errors.join());
});
