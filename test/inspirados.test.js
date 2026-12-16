import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INSPIRED_STYLES, INSPIRED_CAROUSEL } from '../src/styles/inspirados.js';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { CAROUSEL_STYLES } from '../src/styles/carousel.js';
import { validateStyle, styleAt } from '../src/core/style.js';
import { formatSize, ALL_STYLES } from '../src/ui/steps.js';
import { isFontId } from '../src/core/fonts.js';

const ALL = [...INSPIRED_STYLES, ...INSPIRED_CAROUSEL];
const byId = (id) => ALL.find((s) => s.id === id);
const texts = (s) => (s.decor || []).filter((d) => d.type === 'text');
const title = (s) => texts(s).find((d) => d.slot === 'title');
const frame = (s) => (s.decor || []).find((d) => d.type === 'frame');

test('los once estilos inspirados existen con sus ids exactos', () => {
  assert.deepEqual(INSPIRED_STYLES.map((s) => s.id), [
    'pais-colombia', 'pais-espana', 'uno-y-cuatro', 'tres-verticales', 'fila-con-firma',
    'recuerdo-difuminado', 'trofeo', 'marco-sobre-fondo', 'polaroids-sobre-foto',
  ]);
  assert.deepEqual(INSPIRED_CAROUSEL.map((s) => s.id), ['polaroids-cruzan-2', 'polaroids-cruzan-3']);
});

test('todos los estilos inspirados validan', () => {
  for (const s of ALL) {
    const r = validateStyle(s);
    assert.equal(r.ok, true, `${s.id}: ${r.errors.join('; ')}`);
  }
});

test('ids únicos frente a BUILTIN, CAROUSEL y packs/', () => {
  const root = new URL('../packs/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('packs.json', root), 'utf8'));
  const packIds = index.packs.flatMap((p) => JSON.parse(readFileSync(new URL(p.url, root), 'utf8')).styles.map((s) => s.id));
  const others = new Set([...BUILTIN_STYLES, ...CAROUSEL_STYLES].map((s) => s.id).concat(packIds));
  const seen = new Set();
  for (const s of ALL) {
    assert.ok(!others.has(s.id), `${s.id} choca con otro estilo`);
    assert.ok(!seen.has(s.id), `${s.id} repetido`);
    seen.add(s.id);
  }
  assert.equal(BUILTIN_STYLES.length, 12, 'los incluidos siguen siendo 12');
});

test('están en ALL_STYLES para buscarlos por id', () => {
  for (const s of ALL) assert.ok(ALL_STYLES.some((x) => x.id === s.id), s.id);
});

test('ninguno coincide en geometría con un estilo existente', () => {
  const key = (s) => JSON.stringify(s.cells.map((c) => [c.x, c.y, c.w, c.h].map((v) => Math.round(v * 1000))));
  const known = new Set([...BUILTIN_STYLES, ...CAROUSEL_STYLES].map(key));
  for (const s of ALL) if (s.cells.length) assert.ok(!known.has(key(s)), s.id);
});

test('los de carrusel tienen una celda que cruza cada corte', () => {
  for (const s of INSPIRED_CAROUSEL) {
    assert.deepEqual(s.formats, ['4:5'], s.id);
    for (let k = 1; k < s.slides; k++) {
      const cut = k / s.slides;
      assert.ok(s.cells.some((c) => c.x < cut - 0.01 && c.x + c.w > cut + 0.01), `${s.id}: nada cruza el corte ${k}`);
    }
  }
  assert.equal(byId('polaroids-cruzan-2').slides, 2);
  assert.equal(byId('polaroids-cruzan-3').slides, 3);
});

test('pais-colombia y pais-espana usan shape, tres formatos y título great-vibes debajo del mapa', () => {
  for (const [id, country] of [['pais-colombia', 'colombia'], ['pais-espana', 'espana']]) {
    const s = byId(id);
    assert.equal(s.shape.country, country);
    assert.deepEqual(s.cells, []);
    assert.deepEqual([...s.formats].sort(), ['1:1', '4:5', '9:16']);
    for (const f of s.formats) {
      const { width: W, height: H } = formatSize(f, 1080);
      const at = styleAt(s, W, H);
      const t = title(at);
      assert.equal(t.font, 'great-vibes', `${id} ${f}`);
      assert.ok(t.y >= at.shape.box.y + at.shape.box.h - 0.005, `${id} ${f}: título debajo de la caja del mapa`);
    }
  }
});

test('cada estilo pide sus letras por defecto y trae título, subtítulo y pie (el carrusel, sin pie)', () => {
  for (const s of ALL) {
    for (const f of s.formats) {
      const at = styleAt(s, ...Object.values(formatSize(f, 1080)));
      const slots = texts(at).map((d) => d.slot).sort();
      assert.deepEqual(slots, s.slides ? ['subtitle', 'title'] : ['caption', 'subtitle', 'title'], `${s.id} ${f}`);
      for (const d of texts(at)) assert.ok(d.font === 'serif' || d.font === 'sans' || isFontId(d.font), `${s.id} ${d.slot}`);
      assert.ok(isFontId(title(at).font), `${s.id}: título con letra incluida`);
    }
  }
});

test('marco-sobre-fondo: 9:16 y 4:5, fondo first difuminado y franja negra con playfair-italic', () => {
  const s = byId('marco-sobre-fondo');
  assert.deepEqual(s.formats, ['9:16', '4:5']);
  assert.equal(s.backdrop.source, 'first');
  assert.ok(s.backdrop.blur > 0);
  assert.equal(frame(s).style, 'solid');
  assert.equal(frame(s).color.toUpperCase(), '#000000');
  assert.equal(title(s).font, 'playfair-italic');
});

test('polaroids sobre foto: fondo elegido sin desenfoque, marco polaroid y títulos kaushan-script', () => {
  for (const id of ['polaroids-sobre-foto', 'polaroids-cruzan-2', 'polaroids-cruzan-3']) {
    const s = byId(id);
    assert.deepEqual(s.backdrop, { source: 'chosen', blur: 0 }, id);
    assert.equal(frame(s).style, 'polaroid', id);
    assert.equal(title(s).font, 'kaushan-script', id);
  }
});

test('trofeo: ocho fotos alrededor de una central más grande', () => {
  const s = byId('trofeo');
  assert.equal(s.cells.length, 9);
  const area = (c) => c.w * c.h;
  const big = s.cells.reduce((a, c) => (area(c) > area(a) ? c : a));
  const cx = big.x + big.w / 2, cy = big.y + big.h / 2;
  assert.ok(Math.abs(cx - 0.5) < 0.02, 'centrada en horizontal');
  for (const c of s.cells) if (c !== big) assert.ok(area(c) < area(big) * 0.75);
  const around = s.cells.filter((c) => c !== big).map((c) => Math.atan2(c.y + c.h / 2 - cy, c.x + c.w / 2 - cx));
  assert.equal(new Set(around.map((a) => Math.round(a * 4 / Math.PI))).size >= 6, true, 'repartidas alrededor');
});

test('recuerdo-difuminado y fila-con-firma difuminan con fade', () => {
  assert.ok(byId('recuerdo-difuminado').cells.some((c) => c.fade && c.fade.side === 'bottom'));
  assert.ok(byId('fila-con-firma').cells.some((c) => c.fade));
});

// Bandas de texto con un título de 28 caracteres: el texto se encoge para caber a lo ancho, así que el alto de su
// banda es como mucho el de su tamaño nominal (x 1,3 para trazos manuscritos que bajan de la línea). A lo ancho se
// estima con 0,6 em por carácter (la letra más ancha), sin pasar del sitio que tiene. Dos textos no pueden compartir
// banda si se cruzan a lo ancho; ninguno sale del lienzo.
const SAMPLE = { title: 'Nuestro viaje por la costa 26', subtitle: 'Ana, Luis y toda la familia', caption: '14 de agosto de 2026 · Cartagena de Indias' };
function bands(at, W, H) {
  return texts(at).map((d) => {
    const size = d.size || 0.04;
    const px = size * W;
    const align = d.align || 'left';
    const x = d.x * W;
    let room = (align === 'left' ? W - x : align === 'right' ? x : Math.min(x, W - x) * 2) - W * 0.02;
    if (d.maxW) room = Math.min(room, d.maxW * W);
    const w = Math.min(room, SAMPLE[d.slot].length * 0.6 * px);
    const x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
    return { slot: d.slot, x0, x1: x0 + w, y0: d.y * H, y1: d.y * H + px * 1.3 };
  });
}

test('ningún texto se monta sobre otro con un título de 28 caracteres en ningún formato', () => {
  assert.equal(SAMPLE.title.length >= 28, true);
  for (const s of ALL) {
    for (const f of s.formats) {
      let { width: W, height: H } = formatSize(f, 1080);
      if (s.slides) W *= s.slides;
      const b = bands(styleAt(s, W, H), W, H);
      for (const t of b) {
        assert.ok(t.y0 >= 0 && t.y1 <= H + 0.5, `${s.id} ${f}: ${t.slot} se sale del lienzo (${t.y1.toFixed(0)} > ${H})`);
        assert.ok(t.x0 >= -0.5 && t.x1 <= W + 0.5, `${s.id} ${f}: ${t.slot} se sale a lo ancho`);
      }
      for (let i = 0; i < b.length; i++) {
        for (let j = i + 1; j < b.length; j++) {
          const p = b[i], q = b[j];
          const ox = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
          const oy = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
          assert.ok(ox <= 0 || oy <= 0, `${s.id} ${f}: ${p.slot} y ${q.slot} se montan`);
        }
      }
    }
  }
});
