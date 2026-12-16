import test from 'node:test';
import assert from 'node:assert/strict';
import { newPhotoId } from '../src/core/projects.js';

// Lienzo falso: devuelve como "píxeles" el valor que lleva el bitmap.
globalThis.document = {
  createElement: () => {
    let drawn = null;
    return { width: 0, height: 0, getContext: () => ({
      drawImage: (bmp) => { drawn = bmp; },
      getImageData: () => ({ data: new Uint8ClampedArray([drawn.v, 0, 0, 255]) }),
    }) };
  },
};
const { samplePhoto, forgetSamples, retainSamples } = await import('../src/ui/sample.js');
const ph = (id, v) => ({ id, bitmap: { v }, width: 100, height: 100 });

test('los ids de foto son únicos entre sesiones (no vuelven a empezar en p1)', () => {
  const ids = new Set(Array.from({ length: 500 }, () => newPhotoId()));
  assert.equal(ids.size, 500);
  for (const id of ids) assert.equal(typeof id, 'string');
  assert.ok(![...ids].some((id) => /^p\d+$/.test(id)));
});

test('newPhotoId tiene alternativa si no hay crypto.randomUUID', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
  try {
    const a = newPhotoId(), b = newPhotoId();
    assert.notEqual(a, b);
    assert.match(a, /^f/);
  } finally {
    if (desc) Object.defineProperty(globalThis, 'crypto', desc); else delete globalThis.crypto;
  }
});

test('forgetSamples olvida justo las fotos que se le dan y conserva las demás', () => {
  const a = ph('p1', 10), b = ph('p2', 20);
  samplePhoto(a); samplePhoto(b);
  forgetSamples(['p1']);
  assert.equal(samplePhoto(ph('p1', 99))[0], 99, 'p1 olvidada: se vuelve a leer');
  assert.equal(samplePhoto(ph('p2', 77))[0], 20, 'p2 conservada');
  forgetSamples(['p1', 'p2']);
});

test('retainSamples conserva solo las fotos dadas', () => {
  samplePhoto(ph('p1', 10)); samplePhoto(ph('p2', 20));
  retainSamples(['p2']);
  assert.equal(samplePhoto(ph('p1', 55))[0], 55);
  assert.equal(samplePhoto(ph('p2', 66))[0], 20);
  forgetSamples(['p1', 'p2']);
});

test('al abrir otro proyecto la paleta se recalcula con sus propias fotos aunque los ids viejos coincidan (p1)', () => {
  // Proyecto A (guardado antes, ids antiguos 'p1') y proyecto B (también 'p1'): se sueltan las muestras de A al cambiar.
  const A = [ph('p1', 10), ph('p2', 20)];
  A.forEach(samplePhoto);
  forgetSamples(A.map((p) => p.id)); // lo que hace dropCurrent
  const B = [ph('p1', 200), ph('p2', 210)];
  assert.deepEqual(B.map((p) => samplePhoto(p)[0]), [200, 210]);
  forgetSamples(B.map((p) => p.id));
});
