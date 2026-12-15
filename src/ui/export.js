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

function toBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new ExportError('No se pudo crear la imagen. Prueba con otro formato o menos fotos.'));
    }, 'image/png');
  });
}

function download(blob, name, env) {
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

// Devuelve 'shared', 'downloaded', 'cancelled' (la persona cerró la hoja de compartir)
// o 'downloaded-after-share-error' (compartir falló y se descargó en su lugar).
export async function exportAndShare(canvas, name, env = globalThis) {
  const blob = await toBlob(canvas);
  const nav = env.navigator || {};
  if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && typeof File !== 'undefined') {
    const file = new File([blob], name, { type: 'image/png' });
    if (nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: 'Collage' });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        download(blob, name, env);
        return 'downloaded-after-share-error';
      }
    }
  }
  download(blob, name, env);
  return 'downloaded';
}
