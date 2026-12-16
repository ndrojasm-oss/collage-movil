import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderCollage } from '../src/ui/render.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';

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
