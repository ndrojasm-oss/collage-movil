import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderCollage, collageTransformFor } from '../src/ui/render.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { INSPIRED_STYLES } from '../src/styles/inspirados.js';

function fakeCtx({ roundRect = true } = {}) {
  const calls = [];
  const target = {
    calls,
    save() { calls.push(['save']); }, restore() { calls.push(['restore']); },
    beginPath() { calls.push(['beginPath']); }, clip() { calls.push(['clip']); },
    fillRect(...a) { calls.push(['fillRect', ...a, this.fillStyle]); },
    strokeRect(...a) { calls.push(['strokeRect', ...a]); },
    drawImage(...a) { calls.push(['drawImage', ...a]); },
    fillText(...a) { calls.push(['fillText', ...a, this.font]); },
    rect(...a) { calls.push(['rect', ...a]); }, arcTo(...a) { calls.push(['arcTo', ...a]); },
    moveTo(...a) { calls.push(['moveTo', ...a]); }, lineTo(...a) { calls.push(['lineTo', ...a]); },
    closePath() { calls.push(['closePath']); }, fill() { calls.push(['fill']); },
    translate(...a) { calls.push(['translate', ...a]); }, rotate(...a) { calls.push(['rotate', ...a]); },
    // Ancho simulado: 0.5 * tamaño en px por carácter, leído de la fuente actual.
    measureText(str) { const m = /(\d+(?:\.\d+)?)px/.exec(this.font || ''); return { width: String(str).length * 0.5 * (m ? Number(m[1]) : 10) }; },
    setLineDash() {}, stroke() { calls.push(['stroke']); },
  };
  if (roundRect) target.roundRect = (...a) => calls.push(['roundRect', ...a]);
  return target;
}
const names = (ctx) => ctx.calls.map((c) => c[0]);
const photo = (w = 400, h = 300) => ({ bitmap: { id: 'b' }, width: w, height: h });
const S = (id) => BUILTIN_STYLES.find((s) => s.id === id);
const base = { width: 1080, height: 1350, gap: 20, radius: 0, background: '#111111', filter: 'ninguno' };
const plain = { id: 'x', name: 'x', version: 1, background: '#222', cells: [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }] };

test('pinta el fondo antes que las fotos', () => {
  const ctx = fakeCtx();
  renderCollage(ctx, plain, [photo(), photo()], base);
  const first = ctx.calls.find((c) => c[0] === 'fillRect');
  assert.deepEqual(first.slice(1, 5), [0, 0, 1080, 1350]);
  assert.equal(first[5], '#111111');
  assert.ok(names(ctx).indexOf('fillRect') < names(ctx).indexOf('drawImage'));
});

test('el fondo cae a style.background', () => {
  const ctx = fakeCtx();
  renderCollage(ctx, plain, [], { ...base, background: undefined });
  assert.equal(ctx.calls.find((c) => c[0] === 'fillRect')[5], '#222');
});

test('una celda sin foto no llama a drawImage', () => {
  const ctx = fakeCtx();
  renderCollage(ctx, plain, [photo(), null], base);
  assert.equal(names(ctx).filter((n) => n === 'drawImage').length, 1);
  const ctx2 = fakeCtx();
  renderCollage(ctx2, plain, [], base);
  assert.equal(names(ctx2).filter((n) => n === 'drawImage').length, 0);
});

test('placeholder solo en preview, nunca en export', () => {
  const exp = fakeCtx(); renderCollage(exp, plain, [], base);
  const pre = fakeCtx(); renderCollage(pre, plain, [], { ...base, preview: true });
  assert.equal(names(exp).filter((n) => n === 'fill').length, 0);
  assert.ok(names(pre).filter((n) => n === 'fill').length >= 2);
});

test('con menos celdas que fotos solo dibuja las celdas', () => {
  const ctx = fakeCtx();
  renderCollage(ctx, plain, [photo(), photo(), photo(), photo()], base);
  assert.equal(names(ctx).filter((n) => n === 'drawImage').length, 2);
});

test('aplica radius con clip redondeado', () => {
  const ctx = fakeCtx();
  renderCollage(ctx, plain, [photo(), photo()], { ...base, radius: 24 });
  const n = names(ctx);
  assert.equal(n.filter((x) => x === 'roundRect').length, 2);
  assert.ok(n.indexOf('roundRect') < n.indexOf('clip') && n.indexOf('clip') < n.indexOf('drawImage'));
  assert.equal(ctx.calls.find((c) => c[0] === 'roundRect')[5], 24);
});

test('sin roundRect usa arcTo', () => {
  const ctx = fakeCtx({ roundRect: false });
  renderCollage(ctx, plain, [photo()], { ...base, radius: 24 });
  assert.ok(names(ctx).includes('arcTo'));
  assert.ok(names(ctx).includes('clip'));
});

test('drawImage usa el recorte de fitCover (9 argumentos)', () => {
  const ctx = fakeCtx();
  renderCollage(ctx, plain, [photo(400, 300)], base);
  assert.equal(ctx.calls.find((c) => c[0] === 'drawImage').length, 10);
});

// Contexto que registra cada asignación a ctx.filter y el filtro vigente en cada drawImage.
function filterCtx() {
  const ctx = fakeCtx();
  let f = 'none';
  ctx.assigned = [];
  Object.defineProperty(ctx, 'filter', { get: () => f, set: (v) => { ctx.assigned.push(v); f = v; } });
  const saved = []; // como un contexto real: save/restore guardan y recuperan el filtro
  const save = ctx.save, restore = ctx.restore;
  ctx.save = function () { saved.push(f); save.call(this); };
  ctx.restore = function () { f = saved.pop(); restore.call(this); };
  const draw = ctx.drawImage;
  ctx.drawImage = function (...a) { draw.apply(this, a); this.calls[this.calls.length - 1].push({ filter: f }); };
  return ctx;
}
function harness() {
  const made = [];
  const createCanvas = (w, h) => { const ctx = filterCtx(); const c = { width: w, height: h, size: [w, h], ctx, getContext: () => ctx }; made.push(c); return c; };
  return { made, createCanvas };
}
const draws = (ctx) => ctx.calls.filter((c) => c[0] === 'drawImage');
const balance = (ctx) => ctx.calls.reduce((n, c) => n + (c[0] === 'save') - (c[0] === 'restore'), 0);

test('con filtro activo el collage completo (fondo, fotos y decoración) pasa por ctx.filter una sola vez', () => {
  const { made, createCanvas } = harness();
  const ctx = filterCtx();
  const style = { ...plain, decor: [{ type: 'rule', x: 0.1, y: 0.5, w: 0.8 }] };
  renderCollage(ctx, style, [photo(), photo()], { ...base, filter: { id: 'bn', intensity: 1 }, createCanvas });
  assert.equal(made.length, 1);
  assert.deepEqual(made[0].size, [1080, 1350]);
  // el lienzo intermedio recibe fondo, fotos y decoración SIN filtro
  assert.deepEqual(made[0].ctx.assigned, []);
  assert.equal(draws(made[0].ctx).length, 2);
  assert.ok(names(made[0].ctx).includes('fillRect'));
  assert.ok(names(made[0].ctx).includes('lineTo') || names(made[0].ctx).includes('stroke') || names(made[0].ctx).includes('fillRect'));
  // el lienzo final recibe una sola copia con el filtro puesto
  assert.equal(draws(ctx).length, 1);
  assert.equal(draws(ctx)[0][1], made[0]);
  assert.equal(draws(ctx)[0].at(-1).filter, 'grayscale(1)');
  assert.deepEqual(ctx.assigned.filter((v) => v !== 'none'), ['grayscale(1)']);
  assert.equal(ctx.filter, 'none');
  assert.equal(balance(ctx), 0);
  assert.equal(balance(made[0].ctx), 0);
});

test('con ninguno o intensidad 0 no se asigna ctx.filter ni se crea otro lienzo', () => {
  for (const filter of ['ninguno', { id: 'ninguno', intensity: 1 }, { id: 'bn', intensity: 0 }, undefined, { id: 'zzz', intensity: 1 }]) {
    const { made, createCanvas } = harness();
    const ctx = filterCtx();
    renderCollage(ctx, plain, [photo(), photo()], { ...base, filter, createCanvas });
    assert.deepEqual(ctx.assigned, [], JSON.stringify(filter));
    assert.equal(made.length, 0);
    assert.equal(draws(ctx).length, 2);
    assert.equal(balance(ctx), 0);
  }
});

test('la exportación y la vista previa producen las mismas llamadas de filtro', () => {
  const run = (preview) => {
    const { made, createCanvas } = harness();
    const ctx = filterCtx();
    renderCollage(ctx, plain, [photo(), photo()], { ...base, filter: { id: 'calido', intensity: 0.6 }, preview, createCanvas });
    return { assigned: ctx.assigned, inner: made[0].ctx.assigned, filtered: draws(ctx).map((c) => c.at(-1).filter) };
  };
  assert.deepEqual(run(true), run(false));
  assert.equal(run(true).filtered.length, 1);
});

test('un filtro dado como cadena (formato antiguo) equivale a intensidad 1', () => {
  const a = harness(), b = harness();
  const ca = filterCtx(), cb = filterCtx();
  renderCollage(ca, plain, [photo()], { ...base, filter: 'mate', createCanvas: a.createCanvas });
  renderCollage(cb, plain, [photo()], { ...base, filter: { id: 'mate', intensity: 1 }, createCanvas: b.createCanvas });
  assert.deepEqual(ca.assigned, cb.assigned);
  assert.ok(ca.assigned.some((v) => v.includes('contrast(0.88)')));
});

test('los marcadores de la vista previa se dibujan después del filtro, sin teñirse', () => {
  const { made, createCanvas } = harness();
  const ctx = filterCtx();
  renderCollage(ctx, plain, [photo(), null], { ...base, filter: { id: 'bn', intensity: 1 }, preview: true, createCanvas });
  const fillsInner = names(made[0].ctx).filter((n) => n === 'fill').length;
  assert.equal(fillsInner, 0, 'el lienzo filtrado no lleva marcadores');
  const lastDraw = ctx.calls.findLastIndex((c) => c[0] === 'drawImage');
  const lastFill = ctx.calls.findLastIndex((c) => c[0] === 'fill');
  assert.ok(lastFill > lastDraw, 'el marcador va después de la copia filtrada');
  assert.equal(ctx.filter, 'none');
  assert.equal(balance(ctx), 0);
});

test('si el filtro falla al crear el lienzo, el collage se dibuja sin filtro y sin error', () => {
  const ctx = filterCtx();
  renderCollage(ctx, plain, [photo()], { ...base, filter: { id: 'bn', intensity: 1 }, createCanvas: () => { throw new Error('sin lienzo'); } });
  assert.equal(draws(ctx).length, 1);
  assert.deepEqual(ctx.assigned, []);
  assert.equal(balance(ctx), 0);
});

test('el texto se dibuja solo si hay texto para el slot', () => {
  const st = S('rejilla-3') && BUILTIN_STYLES.find((s) => (s.decor || []).some((d) => d.type === 'text'));
  const sin = fakeCtx(); renderCollage(sin, st, [], base);
  assert.equal(names(sin).filter((n) => n === 'fillText').length, 0);
  const con = fakeCtx(); renderCollage(con, st, [], { ...base, text: { title: 'Verano', subtitle: 'Sur' } });
  const t = con.calls.filter((c) => c[0] === 'fillText');
  assert.ok(t.length >= 1 && t[0][1] === 'Verano');
  assert.match(t[0][4], /Fraunces/);
});

test('decor desconocido o malformado se ignora sin error', () => {
  const st = { ...plain, decor: [null, 5, 'x', {}, { type: 'laser' }, { type: 'rule' }, { type: 'text', slot: 'title' },
    { type: 'perforations', side: 'xx' }, { type: 'frame', style: 'raro' }] };
  const ctx = fakeCtx();
  assert.doesNotThrow(() => renderCollage(ctx, st, [photo()], { ...base, text: { title: 'a' } }));
});

test('decor valido: rule, perforations y frame dibujan', () => {
  for (const type of ['rule', 'perforations', 'frame']) {
    const st = BUILTIN_STYLES.find((s) => (s.decor || []).some((d) => d.type === type));
    assert.ok(st, type);
    const base0 = fakeCtx(); renderCollage(base0, { ...st, decor: [] }, [photo()], base);
    const ctx = fakeCtx(); renderCollage(ctx, st, [photo()], base);
    assert.ok(ctx.calls.length > base0.calls.length, type);
  }
});

test('renderiza los 12 estilos con fotos de menos y de mas', () => {
  for (const st of BUILTIN_STYLES) {
    for (const n of [0, 1, 20]) {
      assert.doesNotThrow(() => renderCollage(fakeCtx(), st, Array.from({ length: n }, () => photo()), base));
    }
  }
});

test('celda vacia sin preview no dibuja marco (export solo fondo)', () => {
  const st = S('polaroid');
  const ctx = fakeCtx(); renderCollage(ctx, st, [], base);
  assert.equal(names(ctx).filter((n) => n === 'fillRect').length, 1);
  assert.equal(ctx.shadowBlur, undefined);
});

test('con preview el marco de una celda vacia se dibuja', () => {
  const ctx = fakeCtx(); renderCollage(ctx, S('polaroid'), [], { ...base, preview: true });
  assert.ok(names(ctx).filter((n) => n === 'fillRect').length > 1);
});

test('celda con foto dibuja su marco', () => {
  const ctx = fakeCtx(); renderCollage(ctx, S('polaroid'), [photo()], base);
  assert.equal(names(ctx).filter((n) => n === 'fillRect').length, 2);
});

test('opts.palette tiñe el texto y el marco sin tocar el estilo', () => {
  const st = { ...plain, decor: [
    { type: 'text', slot: 'title', x: 0.1, y: 0.1, color: '#111111' },
    { type: 'frame', style: 'polaroid', color: '#FAF8F4' },
  ] };
  const pal = { background: '#222222', frame: '#abcdef', text: '#fedcba' };
  const ctx = fakeCtx();
  renderCollage(ctx, st, [photo()], { ...base, text: { title: 'a' }, palette: pal });
  assert.ok(ctx.calls.some((c) => c[0] === 'fillRect' && c[c.length - 1] === '#abcdef'));
  assert.ok(ctx.calls.some((c) => c[0] === 'fillText'));
  assert.equal(st.decor[0].color, '#111111');
  const sin = fakeCtx();
  renderCollage(sin, st, [photo()], { ...base, text: { title: 'a' } });
  assert.ok(!sin.calls.some((c) => c[0] === 'fillRect' && c[c.length - 1] === '#abcdef'));
});

/* ---------- Pie (caption) ---------- */
function capCtx() {
  const ctx = fakeCtx();
  const orig = ctx.fillText;
  ctx.fillText = function (...a) { this.calls.push(['fillText', ...a, this.font, this.fillStyle, this.textAlign]); };
  void orig;
  return ctx;
}
const CAP = 'del 12 al 15 de agosto de 2026 · Lisboa';
const caps = (ctx) => ctx.calls.filter((c) => c[0] === 'fillText' && c[1] === CAP);

test('con el pie desactivado no se dibuja ninguna ranura caption', () => {
  const st = { ...plain, decor: [{ type: 'text', slot: 'caption', x: 0.1, y: 0.9, size: 0.02 }] };
  for (const o of [{}, { caption: '' }, { caption: null }, { caption: 5 }]) {
    const ctx = capCtx(); renderCollage(ctx, st, [], { ...base, ...o });
    assert.equal(names(ctx).filter((n) => n === 'fillText').length, 0);
  }
});

test('un lugar con caracteres raros no rompe el dibujo', () => {
  const weird = ['\u0000‏\ud83d', 'a'.repeat(5000), '‮<script>"\'\\', 'ñ\uD800x'];
  for (const s of weird) {
    for (const st of [S('postal'), S('editorial'), S('rejilla-4')]) {
      const ctx = capCtx();
      assert.doesNotThrow(() => renderCollage(ctx, st, [photo()], { ...base, caption: s }));
    }
  }
});

test('cada estilo con ranura caption dibuja el pie con su propia fuente, alineación y color (no el mismo para todos)', () => {
  const look = (id) => {
    const ctx = capCtx(); renderCollage(ctx, S(id), [], { ...base, caption: CAP });
    const c = caps(ctx); assert.equal(c.length, 1, id);
    return { font: c[0][4], color: c[0][5], align: c[0][6], x: c[0][2], y: c[0][3] };
  };
  const p = look('postal'), e = look('editorial');
  assert.match(p.font, /Fraunces/); assert.match(e.font, /Fraunces/);
  assert.notDeepEqual(p, e);
  assert.notEqual(p.align, e.align);
  assert.notEqual(p.color, e.color);
});

test('un estilo sin ranura caption usa una ranura por defecto discreta abajo a la izquierda', () => {
  const ctx = capCtx(); renderCollage(ctx, S('rejilla-4'), [], { ...base, caption: CAP });
  const c = caps(ctx); assert.equal(c.length, 1);
  assert.equal(c[0][6], 'left');
  assert.ok(c[0][2] < base.width * 0.2 && c[0][3] > base.height * 0.9);
  assert.match(c[0][4], /Inter/);
});

test('con paleta automática el color del pie es el color de texto sugerido', () => {
  const pal = { background: '#222222', frame: '#abcdef', text: '#fedcba' };
  for (const st of [S('postal'), S('editorial'), S('rejilla-4')]) {
    const ctx = capCtx(); renderCollage(ctx, st, [], { ...base, caption: CAP, palette: pal });
    assert.equal(caps(ctx)[0][5], '#fedcba');
  }
});

test('un pack con ranura caption malformada no rompe y se ignora', () => {
  const st = { ...plain, decor: [{ type: 'text', slot: 'caption' }, { type: 'text', slot: 'caption', x: 'a', y: 2, align: 9, size: -1, font: {} }] };
  const ctx = capCtx();
  assert.doesNotThrow(() => renderCollage(ctx, st, [], { ...base, caption: CAP }));
});

/* ---------- Texto largo: cada ranura se encoge hasta caber ---------- */
function textRuns(ctx) {
  return ctx.calls.filter((c) => c[0] === 'fillText').map((c) => {
    const px = Number(/(\d+(?:\.\d+)?)px/.exec(c[4])[1]);
    return { str: c[1], x: c[2], px, width: c[1].length * 0.5 * px };
  });
}
const fitsFrom = (r, align, W) => {
  const left = align === 'left' ? r.x : align === 'right' ? r.x - r.width : r.x - r.width / 2;
  return left >= 0 && left + r.width <= W;
};

test('un título largo cabe en el lienzo en Portada de revista y Postal (se encoge, no se corta)', () => {
  const text = { title: 'Verano en Cartagena', subtitle: 'Un fin de semana largo con toda la familia reunida', caption: '' };
  for (const id of ['portada', 'postal']) {
    const st = S(id);
    assert.ok(st, id);
    const ctx = fakeCtx(); renderCollage(ctx, st, [photo()], { ...base, text });
    const runs = textRuns(ctx);
    const slots = (st.decor || []).filter((d) => d.type === 'text');
    for (const d of slots) {
      const r = runs.find((x) => x.str === text[d.slot]);
      if (!r) continue;
      assert.ok(fitsFrom(r, d.align || 'left', 1080), `${id}/${d.slot}: ${JSON.stringify(r)}`);
    }
    assert.ok(runs.some((r) => r.str === text.title), id);
  }
});

test('el título se encoge respetando la alineación (izquierda, centro y derecha)', () => {
  const long = 'x'.repeat(60);
  for (const align of ['left', 'center', 'right']) {
    const st = { ...plain, decor: [{ type: 'text', slot: 'title', x: align === 'center' ? 0.5 : align === 'right' ? 0.95 : 0.05, y: 0.1, size: 0.1, align }] };
    const ctx = fakeCtx(); renderCollage(ctx, st, [photo()], { ...base, text: { title: long, subtitle: '', caption: '' } });
    const [r] = textRuns(ctx);
    assert.ok(fitsFrom(r, align, 1080), align);
    assert.ok(r.px >= 6 && r.px < 108, align);
  }
});

test('un texto que ya cabe conserva su tamaño', () => {
  const st = { ...plain, decor: [{ type: 'text', slot: 'subtitle', x: 0.05, y: 0.1, size: 0.03, align: 'left' }] };
  const ctx = fakeCtx(); renderCollage(ctx, st, [photo()], { ...base, text: { title: '', subtitle: 'Hola', caption: '' } });
  assert.equal(textRuns(ctx)[0].px, Math.round(0.03 * 1080));
});

test('drawDecor usa la familia de la letra elegida por el usuario antes que la del estilo', () => {
  const st = { ...plain, decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.1, size: 0.05, font: 'sans', align: 'center' }] };
  const run = (opts) => { const ctx = fakeCtx(); renderCollage(ctx, st, [], { ...base, text: { title: 'Hola' }, ...opts }); return ctx.calls.find((c) => c[0] === 'fillText'); };
  assert.match(run({})[4], /Inter/);
  assert.match(run({ fonts: { title: 'pacifico' } })[4], /Pacifico/);
  assert.match(run({ fonts: { subtitle: 'pacifico' } })[4], /Inter/); // otra ranura: no afecta
  assert.match(run({ fonts: { title: 'inventada' } })[4], /Inter/);  // desconocida: manda el estilo
});

test('un título largo en pacifico se encoge para caber', () => {
  const st = { ...plain, decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.1, size: 0.08, font: 'serif', align: 'center' }] };
  const ctx = fakeCtx();
  const title = 'Vacaciones de verano en la costa con toda la familia';
  renderCollage(ctx, st, [], { ...base, text: { title }, fonts: { title: 'pacifico' } });
  const f = ctx.calls.find((c) => c[0] === 'fillText');
  assert.match(f[4], /Pacifico/);
  const px = Number(/(\d+)px/.exec(f[4])[1]);
  assert.ok(px < Math.round(0.08 * 1080));
  assert.ok(title.length * 0.5 * px <= 1080 * 0.98);
});

// ---- Estilos v2, tarea 2: fade, foto de fondo y radius por celda ----
import { releaseBackdrop, clearBackdropCache } from '../src/ui/render.js';

function gradCtx(opts = {}) {
  const ctx = fakeCtx();
  ctx.gradients = [];
  ctx.createLinearGradient = (...a) => {
    const g = { coords: a, stops: [], addColorStop(o, c) { this.stops.push([o, c]); } };
    ctx.gradients.push(g);
    return g;
  };
  if (opts.filter) {
    let f = 'none';
    ctx.assigned = [];
    Object.defineProperty(ctx, 'filter', { get: () => f, set: (v) => { ctx.assigned.push(v); f = v; } });
  }
  return ctx;
}
function layers({ filter = true } = {}) {
  const made = [];
  const createCanvas = (w, h) => {
    const ctx = gradCtx({ filter });
    const c = { width: w, height: h, size: [w, h], ctx, getContext: () => ctx };
    made.push(c);
    return c;
  };
  return { made, createCanvas };
}
const withId = (id, extra = {}) => ({ id, bitmap: { id }, width: 400, height: 300, ...extra });
const bdPlain = (backdrop, cells) => ({ ...plain, backdrop, ...(cells ? { cells } : {}) });

test('render dibuja el fondo con foto antes que las celdas, a lienzo completo', () => {
  clearBackdropCache();
  const ctx = gradCtx();
  const A = withId('A'), B = withId('B'), C = withId('C');
  renderCollage(ctx, bdPlain({ source: 'chosen', blur: 0 }), [A, B], { ...base, backdropPhoto: C });
  const d = draws(ctx);
  assert.equal(d.length, 3);
  assert.equal(d[0][1].id, 'C');
  assert.deepEqual(d[0].slice(6), [0, 0, 1080, 1350]); // cover a todo el lienzo
  assert.equal(d[1][1].id, 'A');
  assert.equal(d[2][1].id, 'B');
  const n = names(ctx);
  assert.ok(n.indexOf('fillRect') < n.indexOf('drawImage'), 'primero el color de fondo');
});

test("con source 'first' y sin backdropPhoto el fondo es la foto de la celda 0 (que también se ve en su celda)", () => {
  clearBackdropCache();
  const ctx = gradCtx();
  renderCollage(ctx, bdPlain({ source: 'first', blur: 0 }), [withId('A'), withId('B')], base);
  const d = draws(ctx);
  assert.deepEqual(d.map((c) => c[1].id), ['A', 'A', 'B']);
});

test('un estilo sin backdrop o sin foto no dibuja fondo extra', () => {
  const a = gradCtx(); renderCollage(a, plain, [withId('A'), withId('B')], { ...base, backdropPhoto: withId('Z') });
  assert.equal(draws(a).length, 2);
  const b = gradCtx(); renderCollage(b, bdPlain({ source: 'chosen', blur: 0 }), [withId('A'), withId('B')], { ...base, backdropPhoto: null });
  assert.equal(draws(b).length, 2);
});

test('el difuminado del fondo escala con el ancho y usa ctx.filter blur() en un lienzo intermedio', () => {
  clearBackdropCache();
  const { made, createCanvas } = layers();
  const ctx = gradCtx();
  renderCollage(ctx, bdPlain({ source: 'chosen', blur: 20 }), [withId('A')], { ...base, width: 2160, height: 2700, backdropPhoto: withId('C'), createCanvas });
  assert.equal(made.length, 1);
  assert.ok(made[0].ctx.assigned.includes('blur(40px)'), made[0].ctx.assigned.join());
  // el lienzo principal recibe el fondo ya difuminado y luego la celda
  const d = draws(ctx);
  assert.equal(d[0][1], made[0]);
  assert.equal(d[1][1].id, 'A');
  assert.equal(ctx.assigned === undefined, true); // nunca se asigna blur en el lienzo final
  // carrusel: refWidth de la franja
  const l2 = layers();
  renderCollage(gradCtx(), bdPlain({ source: 'chosen', blur: 20 }), [], { ...base, width: 3240, height: 1350, refWidth: 3240, backdropPhoto: withId('D'), createCanvas: l2.createCanvas });
  assert.ok(l2.made[0].ctx.assigned.includes('blur(20px)'));
});

test('sin ctx.filter usa el respaldo de reducir y ampliar (sin lanzar) y aun así dibuja el fondo', () => {
  clearBackdropCache();
  const { made, createCanvas } = layers({ filter: false });
  const ctx = gradCtx();
  renderCollage(ctx, bdPlain({ source: 'chosen', blur: 20 }), [withId('A')], { ...base, backdropPhoto: withId('E'), createCanvas });
  assert.ok(made.length >= 2, 'lienzo pequeño y lienzo del fondo');
  assert.ok(made.every((c) => !c.ctx.assigned));
  assert.equal(draws(ctx).length, 2);
  assert.equal(draws(ctx)[0][1], made[0]);
});

test('el fondo difuminado se guarda por foto + tamaño + blur y se libera al quitar la foto', () => {
  clearBackdropCache();
  const { made, createCanvas } = layers();
  const o = { ...base, preview: true, backdropPhoto: withId('F'), createCanvas };
  const st = bdPlain({ source: 'chosen', blur: 12 });
  renderCollage(gradCtx(), st, [], o);
  renderCollage(gradCtx(), st, [], o);
  assert.equal(made.length, 1, 'la segunda vez reutiliza el fondo');
  renderCollage(gradCtx(), bdPlain({ source: 'chosen', blur: 13 }), [], o);
  assert.equal(made.length, 2, 'otro blur, otro fondo');
  renderCollage(gradCtx(), st, [], { ...o, width: 540, height: 675 });
  assert.equal(made.length, 3, 'otro tamaño, otro fondo');
  releaseBackdrop('F');
  renderCollage(gradCtx(), st, [], o);
  assert.equal(made.length, 4, 'tras liberar se vuelve a calcular');
});

test('al exportar (sin preview) el fondo difuminado no se guarda en memoria', () => {
  clearBackdropCache();
  const { made, createCanvas } = layers();
  const o = { ...base, preview: false, backdropPhoto: withId('G'), createCanvas };
  const st = bdPlain({ source: 'chosen', blur: 12 });
  renderCollage(gradCtx(), st, [], o);
  renderCollage(gradCtx(), st, [], o);
  assert.equal(made.length, 2);
  assert.ok(made.every((c) => c.width === 0), 'los lienzos se liberan');
});

const fadeStyle = (fade, extra = {}) => bdPlain(undefined, [{ x: 0, y: 0, w: 0.5, h: 1, fade, ...extra }, { x: 0.5, y: 0, w: 0.5, h: 1 }]);

test('fade dibuja un gradiente transparente -> color de fondo efectivo sobre la foto, dentro del recorte', () => {
  const ctx = gradCtx();
  renderCollage(ctx, fadeStyle({ side: 'bottom', size: 0.4 }), [withId('A'), withId('B')], { ...base, gap: 0, background: '#102030' });
  assert.equal(ctx.gradients.length, 1);
  const g = ctx.gradients[0];
  assert.deepEqual(g.coords, [0, 1350 * 0.6, 0, 1350]);
  assert.equal(g.stops[0][0], 0); assert.equal(g.stops[1][0], 1);
  assert.match(g.stops[0][1], /^rgba\(16,\s*32,\s*48,\s*0\)$/);
  assert.match(g.stops[1][1], /^(#102030|rgba\(16,\s*32,\s*48,\s*1\))$/);
  const n = names(ctx);
  const clip = n.indexOf('clip'), img = n.indexOf('drawImage');
  const gradFill = ctx.calls.findIndex((c) => c[0] === 'fillRect' && c[5] === g);
  assert.ok(clip < img && img < gradFill, 'fade tras la foto, con el recorte activo');
  assert.deepEqual(ctx.calls[gradFill].slice(1, 5), [0, 0, 540, 1350]);
});

test('el difuminado usa el color de fondo efectivo (paleta incluida) y cada lado orienta el gradiente', () => {
  const sides = { top: [0, 1350 * 0.3, 0, 0], left: [540 * 0.3, 0, 0, 0], right: [540 * 0.7, 0, 540, 0] };
  for (const [side, coords] of Object.entries(sides)) {
    const ctx = gradCtx();
    renderCollage(ctx, fadeStyle({ side, size: 0.3 }), [withId('A')], { ...base, gap: 0, background: '#ABCDEF', palette: { background: '#ABCDEF', frame: '#fff', text: '#000' } });
    const g = ctx.gradients[0];
    // transparente en el interior, color del fondo en el borde
    assert.deepEqual(g.coords.map((v) => Math.round(v)), coords.map((v) => Math.round(v)), side);
    assert.match(g.stops[1][1], /^(#abcdef|rgba\(171,\s*205,\s*239,\s*1\))$/i);
  }
  // sin opts.background cae al fondo del estilo
  const ctx = gradCtx();
  renderCollage(ctx, fadeStyle({ side: 'bottom', size: 0.3 }), [withId('A')], { ...base, background: undefined });
  assert.match(ctx.gradients[0].stops[1][1], /^(#222222|#222|rgba\(34,\s*34,\s*34,\s*1\))$/);
});

test('celdas sin foto no llevan fade y el radius por celda manda sobre el global', () => {
  const ctx = gradCtx();
  renderCollage(ctx, fadeStyle({ side: 'bottom', size: 0.3 }), [], base);
  assert.equal(ctx.gradients.length, 0);
  const st = fadeStyle(undefined, { radius: 40 });
  const a = gradCtx(); renderCollage(a, st, [withId('A'), withId('B')], { ...base, radius: 6 });
  const rr = a.calls.filter((c) => c[0] === 'roundRect').map((c) => c[5]);
  assert.deepEqual(rr, [40, 6]);
  // el radius de celda son px de un lienzo de 1080: escala con el ancho (y con refWidth en franjas)
  const b = gradCtx(); renderCollage(b, st, [withId('A')], { ...base, width: 2160, height: 2700, radius: 12 });
  assert.equal(b.calls.find((c) => c[0] === 'roundRect')[5], 80);
  const c = gradCtx(); renderCollage(c, st, [withId('A')], { ...base, width: 3240, height: 1350, refWidth: 3240, radius: 12 });
  assert.equal(c.calls.find((x) => x[0] === 'roundRect')[5], 40);
});

/* ---------- Sellos encima ---------- */
const stamp = (id, extra = {}) => ({ id, bitmap: { id }, width: 200, height: 100, x: 0.5, y: 0.5, scale: 0.4, opacity: 0.6, ...extra });
// Rastrea globalAlpha y el filtro vigente en cada drawImage.
function alphaCtx() {
  const ctx = filterCtx();
  let a = 1;
  Object.defineProperty(ctx, 'globalAlpha', { get: () => a, set: (v) => { a = v; } });
  const saved = [];
  const save = ctx.save, restore = ctx.restore;
  ctx.save = function () { saved.push(a); save.call(this); };
  ctx.restore = function () { a = saved.pop(); restore.call(this); };
  const draw = ctx.drawImage;
  // Anota el estado (filtro y alfa) en un solo objeto final, junto al que ya añade filterCtx.
  ctx.drawImage = function (...args) { draw.apply(this, args); const c = this.calls[this.calls.length - 1]; c[c.length - 1].alpha = a; };
  return ctx;
}

test('render dibuja los sellos después del filtro, con su opacidad y sin teñirlos', () => {
  const made = [];
  const createCanvas = (w, h) => { const ctx = alphaCtx(); const c = { width: w, height: h, ctx, getContext: () => ctx }; made.push(c); return c; };
  const ctx = alphaCtx();
  renderCollage(ctx, plain, [photo(), photo()], { ...base, filter: { id: 'bn', intensity: 1 }, createCanvas, overlays: [stamp('s1')] });
  const d = ctx.calls.filter((c) => c[0] === 'drawImage');
  assert.equal(d.length, 2); // la capa filtrada y el sello
  assert.equal(d[0][1], made[0]);
  assert.equal(d[0].at(-1).filter, 'grayscale(1)');
  const s = d[1];
  assert.deepEqual(s[1], { id: 's1' });
  assert.deepEqual(s.slice(2, 6), [1080 * 0.3, 1350 * 0.5 - 1080 * 0.4 * 0.25, 1080 * 0.4, 1080 * 0.2]);
  assert.equal(s.at(-1).filter, 'none');
  assert.equal(s.at(-1).alpha, 0.6);
  // el lienzo intermedio no contiene el sello
  assert.ok(!made[0].ctx.calls.some((c) => c[0] === 'drawImage' && c[1] && c[1].id === 's1'));
  assert.equal(balance(ctx), 0);
});

test('sin filtro los sellos van después de las fotos y la decoración', () => {
  const ctx = alphaCtx();
  const style = { ...plain, decor: [{ type: 'rule', x: 0.1, y: 0.5, w: 0.8 }] };
  renderCollage(ctx, style, [photo(), photo()], { ...base, overlays: [stamp('s1'), stamp('s2', { opacity: 1 })] });
  const d = ctx.calls.filter((c) => c[0] === 'drawImage');
  assert.deepEqual(d.map((c) => c[1].id), ['b', 'b', 's1', 's2']);
  assert.ok(ctx.calls.findIndex((c) => c[0] === 'stroke' || c[0] === 'fillRect' && c[5] !== '#111111') < ctx.calls.indexOf(d[2]));
  assert.equal(d[3].at(-1).alpha, 1);
});

test('los sellos van antes de los marcadores de la vista previa y los marcadores no los tiñen', () => {
  const ctx = alphaCtx();
  renderCollage(ctx, plain, [photo(), null], { ...base, preview: true, overlays: [stamp('s1')] });
  const iStamp = ctx.calls.findIndex((c) => c[0] === 'drawImage' && c[1].id === 's1');
  const iMarker = ctx.calls.findIndex((c) => c[0] === 'fill');
  assert.ok(iStamp >= 0 && iMarker > iStamp);
});

test('sellos inválidos se ignoran sin error', () => {
  const ctx = alphaCtx();
  renderCollage(ctx, plain, [photo(), photo()], { ...base, overlays: [null, { id: 'x' }, stamp('ok', { bitmap: null }), 5] });
  assert.equal(ctx.calls.filter((c) => c[0] === 'drawImage').length, 2);
});

/* ---------- Mosaico de país ---------- */
import { mosaicCells } from '../src/core/mosaic.js';

const PAIS_CO = {
  id: 'pais-co', name: 'País', version: 1, formats: ['9:16'], background: '#EFEBE4', cells: [],
  shape: { country: 'colombia', box: { x: 0.08, y: 0.06, w: 0.84, h: 0.74 } },
  decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.9, size: 0.07, color: '#2E3035', align: 'center' }],
};
const PAIS_ES = { ...PAIS_CO, id: 'pais-es', shape: { country: 'espana', box: { x: 0.06, y: 0.1, w: 0.88, h: 0.6 } } };
const mapOpts = { width: 1080, height: 1920, gap: 8, radius: 6, filter: 'ninguno' };
function mapCtx() {
  const ctx = fakeCtx();
  ctx.clip = (...a) => ctx.calls.push(['clip', ...a]);
  ctx.stroke = (...a) => ctx.calls.push(['stroke', ctx.strokeStyle, ...a]);
  ctx.strokeRect = (...a) => ctx.calls.push(['strokeRect', ...a, ctx.strokeStyle]);
  return ctx;
}
const photos = (n) => Array.from({ length: n }, () => photo(400, 300));

test('estilo de país: una foto por pieza, recortadas por la silueta (par-impar) dentro de su rect', () => {
  for (const n of [1, 12, 100]) {
    const ctx = mapCtx();
    renderCollage(ctx, PAIS_CO, photos(n), mapOpts);
    assert.equal(names(ctx).filter((x) => x === 'drawImage').length, n, `n = ${n}`);
    const clips = ctx.calls.filter((c) => c[0] === 'clip');
    assert.ok(clips.some((c) => c.includes('evenodd')), 'clip de la silueta con evenodd');
    // la silueta se recorta antes de la primera foto
    assert.ok(ctx.calls.findIndex((c) => c[0] === 'clip' && c.includes('evenodd')) < names(ctx).indexOf('drawImage'));
  }
});

test('cada pieza cubre su rect de mosaico (cover dentro de la pieza con hueco)', () => {
  const ctx = mapCtx();
  renderCollage(ctx, PAIS_CO, photos(7), mapOpts);
  const raw = mosaicCells('colombia', PAIS_CO.shape.box, 7, new Set(), 1080, 1920);
  const imgs = ctx.calls.filter((c) => c[0] === 'drawImage');
  imgs.forEach((c, i) => {
    assert.ok(Math.abs(c[6] - (raw[i].x + 4)) < 1e-6 && Math.abs(c[8] - (raw[i].w - 8)) < 1e-6, `pieza ${i}`);
  });
});

test('destacadas: pieza grande y borde terracota solo en la vista previa, nunca al exportar', () => {
  const exp = mapCtx();
  renderCollage(exp, PAIS_CO, photos(12), { ...mapOpts, featured: new Set([3]) });
  const pre = mapCtx();
  renderCollage(pre, PAIS_CO, photos(12), { ...mapOpts, featured: new Set([3]), preview: true });
  const terra = (ctx) => ctx.calls.filter((c) => c[0] === 'stroke' && String(c[1]).toUpperCase() === '#C8643C').length;
  assert.equal(terra(exp), 0);
  assert.equal(terra(pre), 1);
  const imgs = exp.calls.filter((c) => c[0] === 'drawImage');
  const area = imgs.map((c) => c[8] * c[9]);
  const others = area.filter((_, i) => i !== 3).sort((a, b) => a - b);
  assert.ok(area[3] > 1.8 * others[others.length >> 1], 'la destacada es más grande que la pieza mediana');
});

test('el borde de las destacadas va después del filtro (no se tiñe)', () => {
  const ctx = mapCtx();
  const layer = mapCtx();
  layer.canvas = {};
  renderCollage(ctx, PAIS_CO, photos(5), {
    ...mapOpts, filter: { id: 'calido', intensity: 1 }, preview: true, featured: new Set([1]),
    createCanvas: () => ({ width: 1, height: 1, getContext: () => layer }),
  });
  const filterAt = ctx.calls.findIndex((c) => c[0] === 'drawImage');
  const strokeAt = ctx.calls.findIndex((c) => c[0] === 'stroke' && String(c[1]).toUpperCase() === '#C8643C');
  assert.ok(filterAt >= 0 && strokeAt > filterAt);
});

test('sin fotos la vista previa muestra 12 piezas de muestra y la exportación ninguna', () => {
  const pre = mapCtx();
  renderCollage(pre, PAIS_CO, [], { ...mapOpts, preview: true });
  assert.equal(names(pre).filter((n) => n === 'fill').length, 12);
  const exp = mapCtx();
  renderCollage(exp, PAIS_CO, [], mapOpts);
  assert.equal(names(exp).filter((n) => n === 'fill').length, 0);
  assert.equal(names(exp).filter((n) => n === 'drawImage').length, 0);
});

test('España dibuja el marco fino del recuadro de Canarias con el color de la decoración; Colombia no', () => {
  const es = mapCtx();
  renderCollage(es, PAIS_ES, photos(20), mapOpts);
  const frames = es.calls.filter((c) => c[0] === 'strokeRect');
  assert.equal(frames.length, 1);
  assert.equal(frames[0][5], '#2E3035');
  const co = mapCtx();
  renderCollage(co, PAIS_CO, photos(20), mapOpts);
  assert.equal(co.calls.filter((c) => c[0] === 'strokeRect').length, 0);
});

test('más de 100 fotos: solo se dibujan 100', () => {
  const ctx = mapCtx();
  renderCollage(ctx, PAIS_ES, photos(130), mapOpts);
  assert.equal(names(ctx).filter((x) => x === 'drawImage').length, 100);
});

test('mapa: sin tinte ni casillas de fondo; las islas sin pieza (2 a 11 fotos) llevan un tono de tierra', () => {
  const co = mapCtx();
  renderCollage(co, PAIS_CO, photos(5), { ...mapOpts, background: '#EFEBE4' });
  assert.equal(co.calls.filter((c) => c[0] === 'fillRect').length, 1, 'solo el fondo del lienzo');
  assert.equal(names(co).filter((n) => n === 'fill').length, 0);
  const es = mapCtx();
  renderCollage(es, PAIS_ES, photos(5), mapOpts);
  assert.equal(names(es).filter((n) => n === 'fill').length, 1, 'un relleno con las 11 islas');
  assert.equal(es.calls.filter((c) => c[0] === 'moveTo').length, 11 + 12, '11 islas + 12 anillos del recorte');
  const es12 = mapCtx();
  renderCollage(es12, PAIS_ES, photos(12), mapOpts);
  assert.equal(names(es12).filter((n) => n === 'fill').length, 0, 'con 12 fotos las islas tienen pieza');
});

/* ---------- Marco sólido con barbilla y disposición por formato ---------- */
test('marco solid: rectángulo con pad y barbilla del tamaño pedido, del color dado', () => {
  const st = { ...plain, cells: [{ x: 0.1, y: 0.1, w: 0.8, h: 0.5 }], decor: [{ type: 'frame', style: 'solid', color: '#000000', pad: 0.05, chin: 0.2 }] };
  const ctx = fakeCtx();
  renderCollage(ctx, st, [photo()], { ...base, gap: 0 });
  const r = ctx.calls.find((c) => c[0] === 'fillRect' && c[5] === '#000000');
  const cw = 0.8 * 1080, ch = 0.5 * 1350, pad = Math.min(cw, ch) * 0.05, chin = Math.min(cw, ch) * 0.2;
  assert.ok(r, 'dibuja el marco');
  assert.deepEqual(r.slice(1, 5).map((v) => Math.round(v)), [108 - pad, 135 - pad, cw + 2 * pad, ch + pad + chin].map(Math.round));
});

test('marco polaroid sin pad ni chin dibuja igual que antes', () => {
  const st = { ...plain, cells: [{ x: 0.1, y: 0.1, w: 0.8, h: 0.5 }], decor: [{ type: 'frame', style: 'polaroid', color: '#FAF8F4' }] };
  const ctx = fakeCtx();
  renderCollage(ctx, st, [photo()], { ...base, gap: 0 });
  const r = ctx.calls.find((c) => c[0] === 'fillRect' && c[5] === '#FAF8F4');
  const cw = 0.8 * 1080, ch = 0.5 * 1350, pad = Math.min(cw, ch) * 0.04;
  assert.deepEqual(r.slice(1, 5).map((v) => Math.round(v)), [108 - pad, 135 - pad, cw + 2 * pad, ch + pad * 3.2].map(Math.round));
});

test('layouts: el render usa las celdas y la decoración del formato del lienzo', () => {
  const st = { ...plain, formats: ['9:16', '4:5'], decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.9 }],
    layouts: { '9:16': { cells: [{ x: 0, y: 0, w: 1, h: 0.25 }, { x: 0, y: 0.25, w: 1, h: 0.25 }], decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.6 }] } } };
  const ctx = fakeCtx();
  renderCollage(ctx, st, [photo(), photo()], { ...base, width: 1080, height: 1920, gap: 0, text: { title: 'Hola' } });
  const t = ctx.calls.find((c) => c[0] === 'fillText');
  assert.equal(t[3], 0.6 * 1920);
  const img = ctx.calls.filter((c) => c[0] === 'drawImage');
  assert.equal(img[1][7], 0.25 * 1920, 'segunda celda en la disposición 9:16');
  const ctx2 = fakeCtx();
  renderCollage(ctx2, st, [photo(), photo()], { ...base, gap: 0, text: { title: 'Hola' } });
  assert.equal(ctx2.calls.find((c) => c[0] === 'fillText')[3], 0.9 * 1350);
});

test('maxW limita el ancho del texto aunque quepa en el lienzo', () => {
  const st = { ...plain, decor: [{ type: 'text', slot: 'title', x: 0.5, y: 0.5, size: 0.05, align: 'center', maxW: 0.3 }] };
  const ctx = fakeCtx();
  renderCollage(ctx, st, [], { ...base, text: { title: 'x'.repeat(20) } });
  const t = ctx.calls.find((c) => c[0] === 'fillText');
  const px = Number(/(\d+)px/.exec(t[4])[1]);
  assert.ok(20 * 0.5 * px <= 0.3 * 1080 + 1, `ancho ${20 * 0.5 * px}`);
  const libre = fakeCtx();
  renderCollage(libre, { ...st, decor: [{ ...st.decor[0], maxW: undefined }] }, [], { ...base, text: { title: 'x'.repeat(20) } });
  assert.equal(Number(/(\d+)px/.exec(libre.calls.find((c) => c[0] === 'fillText')[4])[1]), 54);
});

/* ---------- Paleta automática y textos dentro de un marco ---------- */
const lum = (hex) => {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
};
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function textColors(style, opts) {
  const ctx = fakeCtx();
  const seen = [];
  const orig = ctx.fillText;
  ctx.fillText = function (...a) { seen.push(this.fillStyle); return orig.apply(this, a); };
  renderCollage(ctx, style, [photo(), photo(), photo()], opts);
  return { seen, ctx };
}

test('con paleta, el texto de la franja de un marco contrasta con el marco (marco-sobre-fondo y polaroids)', async () => {
  const { INSPIRED_STYLES } = await import('../src/styles/inspirados.js');
  const pal = { background: '#E8E2D6', frame: '#F1ECE2', text: '#EDE7DC' }; // texto y marco casi iguales
  for (const id of ['marco-sobre-fondo', 'polaroids-sobre-foto']) {
    const st = INSPIRED_STYLES.find((s) => s.id === id);
    const frame = st.decor.find((d) => d.type === 'frame');
    const { seen, ctx } = textColors(st, { ...base, width: 1080, height: 1350, text: { title: 'Hola', subtitle: 'Adiós' }, caption: 'Mayo de 2026', palette: pal });
    // Color del marco tal como se pinta: el sólido sigue negro; la polaroid toma el de la paleta.
    const painted = ctx.calls.filter((c) => c[0] === 'fillRect').map((c) => c[5]);
    const frameColor = frame.style === 'solid' ? frame.color : pal.frame;
    assert.ok(painted.includes(frameColor), `${id}: marco ${frameColor}`);
    const inFrame = st.decor.filter((d) => d.type === 'text' && d.inFrame).length;
    assert.ok(inFrame >= 1, id);
    const chinColors = seen.slice(0, seen.length);
    assert.ok(chinColors.some((c) => contrast(c, frameColor) >= 4.5), id);
    for (const c of chinColors) {
      if (c === pal.text) continue; // textos fuera del marco siguen la paleta
      assert.ok(contrast(c, frameColor) >= 4.5, `${id}: ${c} sobre ${frameColor}`);
    }
  }
});

test('con paleta, el marco sólido no cambia de color; sin paleta los textos conservan el suyo', async () => {
  const { INSPIRED_STYLES } = await import('../src/styles/inspirados.js');
  const st = INSPIRED_STYLES.find((s) => s.id === 'marco-sobre-fondo');
  const { ctx } = textColors(st, { ...base, width: 1080, height: 1920, palette: { background: '#222222', frame: '#abcdef', text: '#fedcba' } });
  assert.ok(!ctx.calls.some((c) => c[0] === 'fillRect' && c[5] === '#abcdef'));
  const { seen } = textColors(st, { ...base, width: 1080, height: 1920, text: { title: 'Hola' } });
  assert.deepEqual(seen, ['#FAF8F4']);
});

import { fitCover } from '../src/core/fit.js';
test('el fondo con foto se dibuja centrado sin el encuadre (view) de la foto: vista previa y exportación coinciden', () => {
  clearBackdropCache();
  const panned = withId('V', { width: 400, height: 300, view: { zoom: 2, panX: 1, panY: -1 } });
  // sin difuminar: va directo al lienzo
  const a = gradCtx();
  renderCollage(a, bdPlain({ source: 'first', blur: 0 }), [panned], { ...base });
  const centred = fitCover(400, 300, { w: 1080, h: 1350 });
  assert.deepEqual(draws(a)[0].slice(2, 6), [centred.sx, centred.sy, centred.sw, centred.sh]);
  // difuminado: en el lienzo intermedio, tampoco usa view
  const { made, createCanvas } = layers();
  renderCollage(gradCtx(), bdPlain({ source: 'first', blur: 10 }), [panned], { ...base, preview: true, createCanvas });
  const d = made[0].ctx.calls.find((c) => c[0] === 'drawImage');
  const m = Math.ceil(10 * 3);
  const c2 = fitCover(400, 300, { w: 1080 + 2 * m, h: 1350 + 2 * m });
  assert.deepEqual(d.slice(2, 6), [c2.sx, c2.sy, c2.sw, c2.sh]);
});

/* ---------- Giro de cada foto en su hueco ---------- */
import { computeCells } from '../src/core/style.js';

test('render aplica el giro alrededor del centro del hueco dentro del recorte', () => {
  const ctx = fakeCtx();
  const rotated = { ...photo(), view: { zoom: 1, panX: 0, panY: 0, rotate: 30 } };
  renderCollage(ctx, plain, [rotated, photo()], { ...base, radius: 24 });
  const cell = computeCells(plain, base.width, base.height, { gap: base.gap })[0];
  const n = names(ctx);
  const iClip = n.indexOf('clip');
  const iTr = n.indexOf('translate');
  const iRot = n.indexOf('rotate');
  const iImg = n.indexOf('drawImage');
  assert.ok(iClip >= 0 && iClip < iTr && iTr < iRot && iRot < iImg, n.join());
  assert.deepEqual(ctx.calls[iTr].slice(1), [cell.x + cell.w / 2, cell.y + cell.h / 2]);
  assert.ok(Math.abs(ctx.calls[iRot][1] - Math.PI / 6) < 1e-12);
  // la imagen se dibuja centrada en el origen girado (destino alrededor de 0,0) y cubre el hueco girado
  const d = ctx.calls[iImg];
  const [dx, dy, dw, dh] = d.slice(6, 10);
  assert.ok(dx < 0 && dy < 0 && dx + dw > 0 && dy + dh > 0);
  const rad = Math.PI / 6;
  const bw = cell.w * Math.cos(rad) + cell.h * Math.sin(rad), bh = cell.w * Math.sin(rad) + cell.h * Math.cos(rad);
  assert.ok(dw >= bw - 1e-6 && dh >= bh - 1e-6, `${dw}x${dh} < ${bw}x${bh}`);
  // la segunda foto, sin giro, sigue con el recorte de siempre (9 argumentos, destino = celda)
  const second = ctx.calls.filter((c) => c[0] === 'drawImage')[1];
  const cell2 = computeCells(plain, base.width, base.height, { gap: base.gap })[1];
  assert.deepEqual(second.slice(6), [cell2.x, cell2.y, cell2.w, cell2.h]);
  assert.equal(n.filter((x) => x === 'rotate').length, 1);
});

test('una foto con rotate 0 se dibuja exactamente igual que sin rotate', () => {
  const a = fakeCtx(), b = fakeCtx();
  renderCollage(a, plain, [{ ...photo(), view: { zoom: 1.3, panX: 0.2, panY: 0 } }], base);
  renderCollage(b, plain, [{ ...photo(), view: { zoom: 1.3, panX: 0.2, panY: 0, rotate: 0 } }], base);
  assert.deepEqual(a.calls, b.calls);
});

test('el borde de la foto seleccionada solo sale en la vista previa', () => {
  const pre = fakeCtx(); renderCollage(pre, plain, [photo(), photo()], { ...base, preview: true, selected: 1 });
  const exp = fakeCtx(); renderCollage(exp, plain, [photo(), photo()], { ...base, selected: 1 });
  const none = fakeCtx(); renderCollage(none, plain, [photo(), photo()], { ...base, preview: true });
  assert.equal(names(exp).filter((x) => x === 'stroke').length, 0);
  assert.equal(names(none).filter((x) => x === 'stroke').length, 0);
  assert.equal(names(pre).filter((x) => x === 'stroke').length, 1);
  assert.ok(names(pre).lastIndexOf('stroke') > names(pre).lastIndexOf('drawImage'));
});

/* ---------- Tamaño del collage (opts.collageScale) ---------- */
// Lienzo que sigue la matriz (translate/scale/rotate/save/restore) y guarda las cajas ya en coordenadas de lienzo:
// celdas (roundRect), textos (fillText con medida simulada) y rellenos.
function matCtx() {
  const ctx = fakeCtx();
  let m = [1, 0, 0, 1, 0, 0]; const stack = [];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const pt = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const box = (x, y, w, h) => { const p = [pt(x, y), pt(x + w, y), pt(x, y + h), pt(x + w, y + h)]; return { x0: Math.min(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), x1: Math.max(...p.map((q) => q[0])), y1: Math.max(...p.map((q) => q[1])) }; };
  ctx.boxes = { image: [], text: [], fill: [], cell: [] };
  ctx.createLinearGradient = () => ({ addColorStop() {} });
  ctx.save = () => stack.push(m.slice());
  ctx.restore = () => { m = stack.pop() || m; };
  ctx.translate = (x, y) => { m = mul(m, [1, 0, 0, 1, x, y]); };
  ctx.scale = (x, y) => { ctx.calls.push(['scale', x, y]); m = mul(m, [x, 0, 0, y, 0, 0]); };
  ctx.rotate = (a) => { m = mul(m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); };
  ctx.roundRect = (x, y, w, h) => { ctx.boxes.cell.push(box(x, y, w, h)); };
  ctx.drawImage = (img, ...a) => { const d = a.length === 8 ? a.slice(4) : a.slice(0, 4); ctx.boxes.image.push(box(...d)); };
  ctx.fillRect = (x, y, w, h) => { ctx.boxes.fill.push({ ...box(x, y, w, h), style: ctx.fillStyle }); };
  ctx.fillText = (str, x, y) => {
    const px = Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)[1]); const w = ctx.measureText(str).width;
    const x0 = ctx.textAlign === 'right' ? x - w : ctx.textAlign === 'center' ? x - w / 2 : x;
    ctx.boxes.text.push(box(x0, y, w, px * 1.2));
  };
  return ctx;
}
const inside = (b, W, H) => b.x0 >= -0.5 && b.y0 >= -0.5 && b.x1 <= W + 0.5 && b.y1 <= H + 0.5;
const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const area = (list) => {
  const u = list.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
  return (u.x1 - u.x0) * (u.y1 - u.y0);
};
const LONGT = { title: 'Un título larguísimo que tiene que encogerse para caber en el lienzo entero sin salirse', subtitle: 'Sub' };
const dims = (st, fmt) => ({ '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080] }[fmt]);
const photosFor = (n = 12) => Array.from({ length: n }, () => photo());

test('collageScale 0 deja el dibujo idéntico (sin escalar ni mover)', () => {
  for (const st of [S('editorial'), S('rejilla-4'), plain]) {
    const a = fakeCtx(), b = fakeCtx();
    renderCollage(a, st, [photo(), photo(), photo()], { ...base, text: { title: 'Hola' } });
    renderCollage(b, st, [photo(), photo(), photo()], { ...base, text: { title: 'Hola' }, collageScale: 0 });
    assert.deepEqual(b.calls, a.calls);
  }
});

test('a Tamaño 1 las fotos ocupan más, nada sale del lienzo y los textos no pisan fotos que antes no pisaban (todos los estilos)', () => {
  const rows = [];
  for (const st of BUILTIN_STYLES.concat(INSPIRED_STYLES.filter((s) => !s.shape))) {
    for (const fmt of st.formats) {
      for (const cap of [false, true]) {
        const [W, H] = dims(st, fmt);
        const o = { ...base, width: W, height: H, text: LONGT, caption: cap ? '12 jul 2024' : '' };
        const ph = photosFor(st.cells.length);
        const c0 = matCtx(); renderCollage(c0, st, ph, o);
        const c1 = matCtx(); renderCollage(c1, st, ph, { ...o, collageScale: 1 });
        const id = `${st.id} ${fmt}${cap ? ' +pie' : ''}`;
        const bg = c1.boxes.fill[0];
        assert.deepEqual([bg.x0, bg.y0, bg.x1, bg.y1], [0, 0, W, H], `${id}: el fondo ocupa todo el lienzo`);
        for (const b of [...c1.boxes.cell, ...c1.boxes.text]) assert.ok(inside(b, W, H), `${id}: fuera del lienzo ${JSON.stringify(b)}`);
        // Marcos (solid y polaroid, también girados): su relleno tampoco sale del lienzo.
        for (const b of c1.boxes.fill.slice(1)) assert.ok(inside(b, W, H), `${id}: un marco sale del lienzo ${JSON.stringify(b)}`);
        assert.equal(c1.boxes.text.length, c0.boxes.text.length);
        c1.boxes.text.forEach((tb, i) => {
          const was = c0.boxes.cell.some((cb) => hit(c0.boxes.text[i], cb));
          if (!was) assert.ok(!c1.boxes.cell.some((cb) => hit(tb, cb)), `${id}: un texto pisa una foto`);
        });
        const g = area(c1.boxes.cell) / area(c0.boxes.cell);
        assert.ok(g >= 0.999, `${id}: encoge (${g})`);
        rows.push({ id, g });
      }
    }
  }
  // Sin pie, los estilos con margen a su alrededor crecen de verdad (los que ya llenan el lienzo, como portada, no).
  const grew = rows.filter((r) => !r.id.includes('pie') && r.g >= 1.05).length;
  const free = rows.filter((r) => !r.id.includes('pie')).length;
  assert.ok(grew >= free * 0.9, `solo ${grew} de ${free} estilos crecen`);
});

test('el collage llena el ancho o el alto libre (Cuarteto 4:5 sin pie)', () => {
  const st = S('rejilla-4');
  const c1 = matCtx(); renderCollage(c1, st, photosFor(4), { ...base, collageScale: 1 });
  const u = c1.boxes.cell.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
  const e = 0.015 * 1080;
  assert.ok(Math.abs(u.x0 - e) < 1.5 && Math.abs(1080 - e - u.x1) < 1.5, 'llena el ancho');
});

test('los sellos no se escalan', () => {
  const ov = { bitmap: { id: 'o' }, width: 100, height: 100, x: 0.5, y: 0.5, scale: 0.3, opacity: 1 };
  const a = matCtx(), b = matCtx();
  renderCollage(a, S('rejilla-4'), [photo()], { ...base, overlays: [ov] });
  renderCollage(b, S('rejilla-4'), [photo()], { ...base, overlays: [ov], collageScale: 1 });
  assert.deepEqual(b.boxes.image.at(-1), a.boxes.image.at(-1));
});

test('collageTransformFor: identidad con 0 y el mismo mapa que usa el dibujo con 1', async () => {
  const { collageTransformFor } = await import('../src/ui/render.js');
  const { scaledCells, isIdentity } = await import('../src/core/zoomfit.js');
  const { computeCells } = await import('../src/core/style.js');
  const st = S('rejilla-4');
  assert.ok(isIdentity(collageTransformFor(fakeCtx(), st, [], { ...base, collageScale: 0 })));
  const xf = collageTransformFor(fakeCtx(), st, [], { ...base, collageScale: 1 });
  assert.ok(xf.sx > 1.03 && xf.sy > 1.03);
  const c = matCtx(); renderCollage(c, st, photosFor(4), { ...base, collageScale: 1 });
  const want = scaledCells(computeCells(st, 1080, 1350, { gap: 20 }), xf)[0];
  const got = c.boxes.cell[0];
  assert.ok(Math.abs(got.x0 - want.x) < 0.01 && Math.abs(got.y1 - (want.y + want.h)) < 0.01);
});

test('un mapa crece por igual hasta llenar el ancho o el alto libre y cabe en el lienzo', () => {
  const map = INSPIRED_STYLES.find((s) => s.shape && s.shape.country === 'colombia');
  assert.ok(map);
  for (const [W, H] of [[1080, 1350], [1080, 1920]]) {
    const o = { ...base, width: W, height: H };
    const a = matCtx(); renderCollage(a, map, photosFor(30), o);
    const b = matCtx(); renderCollage(b, map, photosFor(30), { ...o, collageScale: 1 });
    for (const x of b.boxes.cell) assert.ok(inside(x, W, H));
    const ua = a.boxes.cell, ub = b.boxes.cell;
    const wa = Math.max(...ua.map((x) => x.x1)) - Math.min(...ua.map((x) => x.x0));
    const wb = Math.max(...ub.map((x) => x.x1)) - Math.min(...ub.map((x) => x.x0));
    const ha = Math.max(...ua.map((x) => x.y1)) - Math.min(...ua.map((x) => x.y0));
    const hb = Math.max(...ub.map((x) => x.y1)) - Math.min(...ub.map((x) => x.y0));
    assert.ok(Math.abs(wb / wa - hb / ha) < 0.01, 'escala igual en x e y');
    assert.ok(wb >= wa - 0.5 && hb >= ha - 0.5);
  }
});

test('mapa de España con Tamaño al máximo: silueta, islas y recuadro de Canarias caben y no pisan el título', async () => {
  const { shapeRect: sRect, shapeInsetRect: sInset } = await import('../src/core/mosaic.js');
  const { shapePath: sPath } = await import('../src/core/geo.js');
  const { COUNTRIES: C } = await import('../src/data/countries.js');
  const { mapRect: mRect } = await import('../src/core/zoomfit.js');
  const spain = INSPIRED_STYLES.find((s) => s.shape && s.shape.country === 'espana');
  const col = INSPIRED_STYLES.find((s) => s.shape && s.shape.country === 'colombia');
  assert.ok(spain && col);
  for (const [style, country] of [[spain, 'espana'], [col, 'colombia']]) {
    for (const fmt of ['4:5', '9:16']) {
      for (const n of [3, 8]) {
        const [W, H] = dims(null, fmt);
        const o = { ...base, width: W, height: H, text: LONGT, collageScale: 1 };
        const c = matCtx(); renderCollage(c, style, photosFor(n), o);
        const xf = collageTransformFor(matCtx(), style, photosFor(n), o);
        const where = `${country} ${fmt} n=${n} s=${xf.sx.toFixed(3)}`;
        const rect = sRect(style, W, H);
        const pts = sPath(C[country], mRect(rect, xf)).flat();
        for (const [x, y] of pts) assert.ok(x >= -0.5 && y >= -0.5 && x <= W + 0.5 && y <= H + 0.5, `${where}: punto fuera (${x.toFixed(0)},${y.toFixed(0)})`);
        const ins = sInset(style, W, H);
        if (ins) {
          const m = mRect(ins, xf);
          assert.ok(m.x >= -0.5 && m.y >= -0.5 && m.x + m.w <= W + 0.5 && m.y + m.h <= H + 0.5, `${where}: recuadro fuera`);
          const b = { x0: m.x, y0: m.y, x1: m.x + m.w, y1: m.y + m.h };
          for (const t of c.boxes.text) assert.ok(!hit(b, t), `${where}: recuadro pisa un texto`);
        }
      }
    }
  }
});
