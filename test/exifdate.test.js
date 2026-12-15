import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPhotoDate, formatCaption, parseExifDate } from '../src/core/exifdate.js';

// JPEG mínimo: SOI + APP1 con EXIF (little o big endian) que contiene DateTimeOriginal.
function jpegWithExif(dateStr, { big = false, viaIfd0Pointer = true } = {}) {
  const le = !big;
  const u16 = (n) => (le ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n) => (le ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24] : [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
  const str = [...Buffer.from(dateStr + '\0', 'ascii')];
  // TIFF: cabecera (8) | IFD0 (2 + 12 + 4) | ExifIFD (2 + 12 + 4) | cadena
  const ifd0 = 8, exif = ifd0 + 2 + 12 + 4, data = exif + 2 + 12 + 4;
  const tiff = [
    ...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8),
    ...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(exif), ...u32(0),
    ...u16(1), ...u16(0x9003), ...u16(2), ...u32(str.length), ...u32(data), ...u32(0),
    ...str,
  ];
  const body = [...Buffer.from('Exif\0\0', 'ascii'), ...tiff];
  const len = body.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...body, 0xff, 0xd9]);
}
const file = (bytes, lastModified) => new File([bytes], 'a.jpg', { type: 'image/jpeg', lastModified });

test('readPhotoDate lee DateTimeOriginal de un JPEG de prueba', async () => {
  for (const big of [false, true]) {
    const d = await readPhotoDate(file(jpegWithExif('2026:08:12 18:30:05', { big }), 0));
    assert.ok(d instanceof Date);
    assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 7, 12]);
  }
});

test('readPhotoDate devuelve lastModified si no hay EXIF', async () => {
  const t = new Date(2025, 2, 9, 12).getTime();
  const d = await readPhotoDate(file(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), t));
  assert.equal(d.getTime(), t);
  const png = await readPhotoDate(file(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), t));
  assert.equal(png.getTime(), t);
});

test('readPhotoDate no lanza con EXIF corrupto o fecha absurda y recurre a lastModified', async () => {
  const t = new Date(2024, 0, 5, 12).getTime();
  const good = jpegWithExif('2026:08:12 18:30:05');
  const cuts = [good.slice(0, 12), good.slice(0, 30), good.slice(0, 60)];
  const garbled = good.slice(); garbled.fill(0xff, 14, 40);
  for (const b of [...cuts, garbled, new Uint8Array(0)]) {
    const d = await readPhotoDate(file(b, t));
    assert.ok(d === null || d instanceof Date);
    if (d) assert.equal(d.getTime(), t);
  }
  const bad = await readPhotoDate(file(jpegWithExif('0000:00:00 00:00:00'), t));
  assert.equal(bad.getTime(), t);
  assert.equal(await readPhotoDate(null), null);
  assert.equal(await readPhotoDate({}), null);
});

test('parseExifDate valida el formato', () => {
  assert.equal(parseExifDate('2026:13:40 00:00:00'), null);
  assert.equal(parseExifDate('hola'), null);
  assert.equal(parseExifDate('2026:02:30 10:00:00'), null);
  assert.equal(parseExifDate('2026:08:12 10:00:00').getDate(), 12);
});

const D = (y, m, d) => new Date(y, m - 1, d, 12);

test('formatCaption cubre un día, un mes y varios meses en español', () => {
  assert.equal(formatCaption([D(2026, 8, 12)], ''), '12 de agosto de 2026');
  assert.equal(formatCaption([D(2026, 8, 12), D(2026, 8, 12)], ''), '12 de agosto de 2026');
  assert.equal(formatCaption([D(2026, 8, 15), D(2026, 8, 12), D(2026, 8, 13)], ''), 'del 12 al 15 de agosto de 2026');
  assert.equal(formatCaption([D(2026, 8, 30), D(2026, 9, 2)], ''), 'agosto – septiembre de 2026');
  assert.equal(formatCaption([D(2025, 12, 30), D(2026, 1, 2)], ''), 'diciembre de 2025 – enero de 2026');
});

test('formatCaption sin lugar no deja separadores', () => {
  assert.equal(formatCaption([D(2026, 8, 12)], '   '), '12 de agosto de 2026');
  assert.equal(formatCaption([D(2026, 8, 12)], 'Lisboa'), '12 de agosto de 2026 · Lisboa');
  assert.equal(formatCaption([], 'Lisboa'), 'Lisboa');
  assert.equal(formatCaption([], ''), '');
  assert.equal(formatCaption([null, new Date(NaN), D(2026, 1, 1)], ''), '1 de enero de 2026');
});
