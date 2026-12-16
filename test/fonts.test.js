import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FONTS, fontFamily, isFontId, fontById } from '../src/core/fonts.js';
import { FONT_TITLE } from '../src/ui/decor.js';
import { validateStyle } from '../src/core/style.js';
import { sanitizeStyle } from '../src/core/packs.js';
import { ensureFonts } from '../src/ui/fonts.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const okStyle = (decor) => ({ id: 'x', name: 'X', version: 1, formats: ['4:5'], background: '#111111', cells: [{ x: 0, y: 0, w: 1, h: 1 }], decor });

test('FONTS tiene 12 letras con ids y etiquetas exactas y archivo existente en fonts/', () => {
  assert.deepEqual(FONTS.map((f) => [f.id, f.label]), [
    ['great-vibes', 'Elegante'], ['allura', 'Firma'], ['sacramento', 'Fina'], ['dancing-script', 'Manuscrita'],
    ['satisfy', 'Alegre'], ['pacifico', 'Retro'], ['kaushan-script', 'Pincel'], ['permanent-marker', 'Rotulador'],
    ['caveat', 'Libreta'], ['amatic-sc', 'Cartel'], ['playfair-italic', 'Revista'], ['bebas-neue', 'Titular'],
  ]);
  for (const f of FONTS) {
    assert.ok(existsSync(ROOT + 'fonts/' + f.file), f.file);
    assert.ok(f.family && f.weight && f.style);
  }
});

test('cada letra tiene su @font-face en theme.css', () => {
  const css = readFileSync(ROOT + 'src/ui/theme.css', 'utf8');
  for (const f of FONTS) assert.ok(css.includes(f.file), `falta @font-face de ${f.id}`);
});

test('fontFamily de un id desconocido devuelve la serif por defecto', () => {
  assert.equal(fontFamily('no-existe'), FONT_TITLE);
  assert.equal(fontFamily(undefined), FONT_TITLE);
  assert.match(fontFamily('pacifico'), /Pacifico/);
  assert.ok(isFontId('pacifico') && !isFontId('serif') && !isFontId({}) && !isFontId('__proto__'));
  assert.equal(fontById('nope'), null);
});

test('validateStyle acepta text.font con un id de FONTS, serif, sans y ausente; rechaza uno desconocido', () => {
  const t = (font) => ({ type: 'text', slot: 'title', x: 0.5, y: 0.1, ...(font === undefined ? {} : { font }) });
  for (const f of ['pacifico', 'serif', 'sans', undefined]) assert.ok(validateStyle(okStyle([t(f)])).ok, String(f));
  for (const f of ['comic-sans', 42, {}, null]) assert.equal(validateStyle(okStyle([t(f)])).ok, false, String(f));
  // otros tipos de decor no se ven afectados
  assert.ok(validateStyle(okStyle([{ type: 'rule', x: 0, y: 0, w: 0.5 }])).ok);
});

test('sanitizeStyle conserva los ids de letra válidos', () => {
  const s = sanitizeStyle(okStyle([{ type: 'text', slot: 'title', x: 0.5, y: 0.1, font: 'pacifico' }]));
  assert.equal(s.decor[0].font, 'pacifico');
});

test('ensureFonts espera a cargar las letras usadas, sin colgarse si tardan', async () => {
  const loaded = [];
  const set = { load: (spec) => { loaded.push(spec); return Promise.resolve([]); } };
  await ensureFonts(['pacifico', 'serif', undefined, 'pacifico'], set);
  assert.equal(loaded.length, 1);
  assert.match(loaded[0], /Pacifico/);
  const hang = { load: () => new Promise(() => {}) };
  const t0 = Date.now();
  await ensureFonts(['pacifico'], hang, 50);
  assert.ok(Date.now() - t0 < 1000);
  await ensureFonts(['pacifico'], { load: () => Promise.reject(new Error('x')) }); // no lanza
  await ensureFonts(['pacifico'], null); // sin document.fonts
});
