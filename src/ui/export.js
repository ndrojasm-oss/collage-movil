// Exportación PNG y envío (Web Share o descarga). Sin estado.
import { formatSize } from './steps.js';

const FALLBACK_FORMAT = '4:5';
// Chrome Android puede cancelar la descarga de un PNG grande si se libera la URL pronto.
export const REVOKE_DELAY_MS = 30000;
export const GENERIC_ERROR = 'No se pudo preparar la imagen. Prueba con menos fotos o un formato más pequeño.';

// Error con mensaje en español pensado para mostrarse tal cual.
export class ExportError extends Error {
  constructor(message) { super(message); this.name = 'ExportError'; }
}
export function exportErrorMessage(e) {
  return e instanceof ExportError ? e.message : GENERIC_ERROR;
}

// Tamaño final en píxeles: lado mayor = minLongSide. Reutiliza formatSize.
export function exportSize(format, minLongSide = 2160) {
  const f = ['9:16', '4:5', '1:1'].includes(format) ? format : FALLBACK_FORMAT;
  const { width, height } = formatSize(f, minLongSide);
  return { w: width, h: height };
}

// "Collage 2026-12-15.png": solo letras, dígitos, espacios, punto, guion y guion bajo.
export function exportFileName(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `Collage ${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.png`;
}

export function toBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new ExportError('No se pudo crear la imagen. Prueba con otro formato o menos fotos.'));
    }, 'image/png');
  });
}

export function download(blob, name, env = globalThis) {
  const url = env.URL.createObjectURL(blob);
  const a = env.document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  env.document.body.appendChild(a);
  a.click();
  if (a.remove) a.remove();
  // Margen para que el navegador empiece la descarga antes de liberar la URL.
  (env.setTimeout || setTimeout)(() => env.URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

// Convierte un Blob en File (env.File permite inyectarlo en las pruebas). Sin File
// disponible devuelve el propio Blob con su nombre: solo sirve para descargar.
export function makeFile(blob, name, env = globalThis) {
  const F = env.File ?? (typeof File !== 'undefined' ? File : null);
  return F ? new F([blob], name, { type: 'image/png' }) : Object.assign(blob, { name });
}

// Política de envío para uno o varios archivos: si el navegador puede compartirlos
// se abre la hoja de compartir UNA sola vez con todos, en orden; si no, o si falla,
// se descargan uno a uno con su nombre. Devuelve 'shared', 'downloaded', 'cancelled'
// (la persona cerró la hoja) o 'downloaded-after-share-error'.
export async function shareOrDownload(files, env = globalThis, { title = 'Collage' } = {}) {
  const nav = env.navigator || {};
  const downloadAll = () => files.forEach((f) => download(f, f.name, env));
  if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files })) {
    try {
      await nav.share({ files, title });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      downloadAll();
      return 'downloaded-after-share-error';
    }
  }
  downloadAll();
  return 'downloaded';
}

export async function exportAndShare(canvas, name, env = globalThis) {
  const blob = await toBlob(canvas);
  return shareOrDownload([makeFile(blob, name, env)], env, { title: 'Collage' });
}

// "Guardar en el móvil": descarga siempre, sin abrir la hoja de compartir.
export async function exportAndSave(canvas, name, env = globalThis) {
  const blob = await toBlob(canvas);
  download(makeFile(blob, name, env), name, env);
  return 'downloaded';
}
