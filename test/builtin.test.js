import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_STYLES } from '../src/styles/builtin.js';
import { validateStyle } from '../src/core/style.js';

test('hay exactamente 12 estilos', () => {
  assert.equal(BUILTIN_STYLES.length, 12);
});

test('todos pasan validateStyle', () => {
  for (const s of BUILTIN_STYLES) {
    const r = validateStyle(s);
    assert.equal(r.ok, true, `${s.id}: ${r.errors.join('; ')}`);
  }
});

test('los ids son únicos', () => {
  assert.equal(new Set(BUILTIN_STYLES.map((s) => s.id)).size, 12);
});

test('hay estilos de 2, 3, 4, 6 y 9 celdas', () => {
  const counts = new Set(BUILTIN_STYLES.map((s) => s.cells.length));
  for (const n of [2, 3, 4, 6, 9]) assert.ok(counts.has(n), `falta ${n}`);
});

test('versión 1, formatos válidos y fondo definido', () => {
  for (const s of BUILTIN_STYLES) {
    assert.equal(s.version, 1, s.id);
    assert.ok(s.formats.length > 0, s.id);
    for (const f of s.formats) assert.ok(['9:16', '4:5', '1:1'].includes(f), `${s.id} ${f}`);
    assert.match(s.background, /^#[0-9A-Fa-f]{6}$/, s.id);
  }
});

test('las celdas de un estilo no se solapan', () => {
  const e = 1e-6;
  for (const s of BUILTIN_STYLES) {
    s.cells.forEach((a, i) => s.cells.slice(i + 1).forEach((b, j) => {
      const sep = a.x + a.w <= b.x + e || b.x + b.w <= a.x + e ||
                  a.y + a.h <= b.y + e || b.y + b.h <= a.y + e;
      assert.ok(sep, `${s.id}: celdas ${i} y ${i + 1 + j} se solapan`);
    }));
  }
});
