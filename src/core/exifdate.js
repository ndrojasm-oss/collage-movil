// Fecha de las fotos para el pie del collage. Lector JPEG mínimo y propio: busca
// DateTimeOriginal en el EXIF. Nada lanza: lo que no se entiende se ignora.

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MAX_HEAD = 256 * 1024; // el EXIF está al principio del archivo

const validDate = (d) => d instanceof Date && !Number.isNaN(d.getTime());

/** "AAAA:MM:DD HH:MM:SS" -> Date local, o null si no es una fecha real. */
export function parseExifDate(s) {
  const m = /^(\d{4}):(\d{2}):(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?/.exec(typeof s === 'string' ? s.trim() : '');
  if (!m) return null;
  const [y, mo, d, h = 12, mi = 0, se = 0] = m.slice(1).map(Number);
  if (y < 1900 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
  const date = new Date(y, mo - 1, d, h, mi, se);
  return date.getMonth() === mo - 1 && date.getDate() === d ? date : null;
}

// Busca el valor ASCII de una etiqueta en un IFD de un bloque TIFF.
function readIfd(view, tiff, offset, le, wanted) {
  const end = view.byteLength;
  if (offset < 0 || tiff + offset + 2 > end) return {};
  const count = view.getUint16(tiff + offset, le);
  const found = {};
  for (let i = 0; i < Math.min(count, 200); i++) {
    const e = tiff + offset + 2 + i * 12;
    if (e + 12 > end) break;
    const tag = view.getUint16(e, le);
    if (!wanted.includes(tag)) continue;
    const type = view.getUint16(e + 2, le);
    const n = view.getUint32(e + 4, le);
    if (type === 2) { // ASCII
      const start = n <= 4 ? e + 8 : tiff + view.getUint32(e + 8, le);
      if (n < 1 || n > 64 || start < 0 || start + n > end) continue;
      let str = '';
      for (let k = 0; k < n && view.getUint8(start + k) !== 0; k++) str += String.fromCharCode(view.getUint8(start + k));
      found[tag] = str;
    } else if (type === 4) { // LONG (puntero)
      found[tag] = view.getUint32(e + 8, le);
    }
  }
  return found;
}

/** Texto de DateTimeOriginal (o DateTime) de los bytes de un JPEG, o null. */
export function exifDateString(bytes) {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;
    let p = 2;
    while (p + 4 <= view.byteLength) {
      if (view.getUint8(p) !== 0xff) return null;
      const marker = view.getUint8(p + 1);
      if (marker === 0xff) { p += 1; continue; }
      if (marker === 0xd9 || marker === 0xda) return null; // fin o datos de imagen
      const len = view.getUint16(p + 2);
      if (len < 2) return null;
      if (marker === 0xe1 && p + 10 <= view.byteLength && view.getUint32(p + 4) === 0x45786966 && view.getUint16(p + 8) === 0) {
        const tiff = p + 10;
        const bo = view.getUint16(tiff);
        if (bo !== 0x4949 && bo !== 0x4d4d) return null;
        const le = bo === 0x4949;
        if (view.getUint16(tiff + 2, le) !== 42) return null;
        const ifd0 = readIfd(view, tiff, view.getUint32(tiff + 4, le), le, [0x0132, 0x8769]);
        if (ifd0[0x8769] !== undefined) {
          const sub = readIfd(view, tiff, ifd0[0x8769], le, [0x9003]);
          if (typeof sub[0x9003] === 'string') return sub[0x9003];
        }
        return typeof ifd0[0x0132] === 'string' ? ifd0[0x0132] : null;
      }
      p += 2 + len;
    }
  } catch { /* EXIF roto: se ignora */ }
  return null;
}

/** Fecha de una foto: DateTimeOriginal del EXIF; si no hay, file.lastModified; si no, null. */
export async function readPhotoDate(file) {
  if (!file || typeof file !== 'object') return null;
  try {
    if (typeof file.slice === 'function') {
      const bytes = new Uint8Array(await file.slice(0, MAX_HEAD).arrayBuffer());
      const d = parseExifDate(exifDateString(bytes));
      if (d) return d;
    }
  } catch { /* se usa lastModified */ }
  if (Number.isFinite(file.lastModified) && file.lastModified > 0) {
    const d = new Date(file.lastModified);
    if (validDate(d)) return d;
  }
  return null;
}

/** Pie: "12 de agosto de 2026", "del 12 al 15 de agosto de 2026", "agosto – septiembre de 2026"; + " · lugar". */
export function formatCaption(dates, place) {
  const list = (Array.isArray(dates) ? dates : []).filter(validDate).sort((a, b) => a - b);
  let text = '';
  if (list.length) {
    const a = list[0], b = list[list.length - 1];
    const sameMonth = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
    if (sameMonth && a.getDate() === b.getDate()) {
      text = `${a.getDate()} de ${MONTHS[a.getMonth()]} de ${a.getFullYear()}`;
    } else if (sameMonth) {
      text = `del ${a.getDate()} al ${b.getDate()} de ${MONTHS[a.getMonth()]} de ${a.getFullYear()}`;
    } else if (a.getFullYear() === b.getFullYear()) {
      text = `${MONTHS[a.getMonth()]} – ${MONTHS[b.getMonth()]} de ${a.getFullYear()}`;
    } else {
      text = `${MONTHS[a.getMonth()]} de ${a.getFullYear()} – ${MONTHS[b.getMonth()]} de ${b.getFullYear()}`;
    }
  }
  const where = typeof place === 'string' ? place.trim() : '';
  return where ? (text ? `${text} · ${where}` : where) : text;
}
