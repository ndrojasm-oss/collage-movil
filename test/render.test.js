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

test('filtros via ctx.filter, restaurado al terminar', () => {
  const seen = [];
  const ctx = fakeCtx();
  ctx.drawImage = function () { seen.push(this.filter); };
  for (const [f, v] of [['ninguno', 'none'], ['calido', 'sepia(0.25) saturate(1.1)'],
    ['mate', 'contrast(0.9) brightness(1.05) saturate(0.85)'], ['bn', 'grayscale(1)']]) {
    seen.length = 0;
    renderCollage(ctx, plain, [photo()], { ...base, filter: f });
    assert.equal(seen[0], v);
  }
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
