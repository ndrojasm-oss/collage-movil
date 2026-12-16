// Espera a que las letras elegidas estén cargadas antes de dibujar la exportación: sin esto
// el canvas usaría la letra de reserva. Nunca bloquea: tiene tope de tiempo y no lanza.
import { fontLoadSpec, isFontId } from '../core/fonts.js';

export async function ensureFonts(ids, fontSet = typeof document !== 'undefined' ? document.fonts : null, timeoutMs = 4000) {
  if (!fontSet || typeof fontSet.load !== 'function') return;
  const specs = [...new Set((ids || []).filter(isFontId).map(fontLoadSpec))];
  if (!specs.length) return;
  const all = Promise.all(specs.map((s) => Promise.resolve().then(() => fontSet.load(s, 'AaBbÁáñ')).catch(() => {})));
  let timer;
  const limit = new Promise((r) => { timer = setTimeout(r, timeoutMs); });
  await Promise.race([all, limit]);
  clearTimeout(timer);
}
