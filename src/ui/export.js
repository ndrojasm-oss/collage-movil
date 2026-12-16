// Exportación PNG y envío (Web Share o descarga). Sin estado.
import { formatSize } from './steps.js';
import { sliceRects, panoramaSize } from '../core/carousel.js';
import { frameLayout } from '../core/frames.js';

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

/* ---------- Carrusel panorámico ---------- */

// "Collage 2026-12-15.png" -> ["Collage 2026-12-15 carrusel 1.png", ...]. Solo letras,
// dígitos, espacios, punto, guion y guion bajo (lo demás pasa a "_").
export function carouselFileNames(name, slides) {
  const base = String(name || 'Collage').replace(/\.png$/i, '').replace(/[^A-Za-z0-9 ._-]/g, '_');
  return Array.from({ length: slides }, (_, i) => `${base} carrusel ${i + 1}.png`);
}

function defaultCreateCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/* ---------- Marcos ---------- */

function freeCanvas(c) { if (c) { c.width = 0; c.height = 0; } }

// Capas del marco (rectángulos rellenos) desplazadas (ox, oy).
export function drawFrameLayers(ctx, layers, ox = 0, oy = 0) {
  for (const l of layers) {
    ctx.fillStyle = l.color;
    ctx.fillRect(ox + l.x, oy + l.y, l.w, l.h);
  }
}

// Pinta en `canvas` (ya del tamaño final) el marco y, dentro, el collage. `paintInner(c)` dibuja el
// collage entero en un lienzo temporal del tamaño del interior, así el texto, la separación y las
// esquinas escalan con su ancho. El archivo conserva su tamaño; el lienzo temporal se libera siempre.
// Los marcos van fuera del collage: nunca pasan por el filtro.
export function paintFramed(canvas, frameId, paintInner, env = globalThis) {
  const { inner, layers } = frameLayout(frameId, canvas.width, canvas.height);
  if (!layers.length) { paintInner(canvas); return canvas; }
  const make = env.createCanvas || defaultCreateCanvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ExportError(GENERIC_ERROR);
  const tmp = make(inner.w, inner.h);
  try {
    drawFrameLayers(ctx, layers);
    paintInner(tmp);
    ctx.drawImage(tmp, inner.x, inner.y);
  } finally {
    freeCanvas(tmp);
  }
  return canvas;
}

// Crea el lienzo final w x h y lo deja pintado (con o sin marco). Si algo falla lo libera.
export function renderFramed(frameId, w, h, paintInner, env = globalThis) {
  const make = env.createCanvas || defaultCreateCanvas;
  const out = make(w, h);
  try {
    if (!out.getContext('2d')) throw new ExportError(GENERIC_ERROR);
    return paintFramed(out, frameId, paintInner, env);
  } catch (e) {
    freeCanvas(out);
    throw e;
  }
}

// Tamaño de la franja que hay que pintar. Sin marco es la franja entera (slides x 1080 por 1350);
// con marco, slides x interior: cada lámina se corta de ahí y se copia 1:1 dentro de su marco,
// así el collage se maqueta al tamaño real del interior y nunca se estira.
export function carouselStripSize(slides, frameId) {
  const full = panoramaSize(slides);
  const { inner, layers } = frameLayout(frameId, full.w / slides, full.h);
  return layers.length ? { w: slides * inner.w, h: inner.h } : full;
}

// Vista previa del carrusel enmarcado: pinta la franja (al tamaño de los interiores) en un lienzo
// temporal y copia cada lámina, sin escalar, dentro de su propio marco.
export function paintFramedStrip(canvas, frameId, slides, paintStrip, env = globalThis) {
  if (!frameLayout(frameId, 2, 2).layers.length) { paintStrip(canvas); return canvas; }
  const make = env.createCanvas || defaultCreateCanvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ExportError(GENERIC_ERROR);
  const rects = sliceRects(slides, canvas.width, canvas.height);
  const iw = frameLayout(frameId, rects[0].w, rects[0].h).inner;
  const tmp = make(slides * iw.w, iw.h);
  try {
    paintStrip(tmp);
    rects.forEach((r, i) => {
      const { inner, layers } = frameLayout(frameId, r.w, r.h);
      drawFrameLayers(ctx, layers, r.x, r.y);
      ctx.drawImage(tmp, i * iw.w, 0, iw.w, iw.h, r.x + inner.x, r.y + inner.y, iw.w, iw.h);
    });
  } finally {
    freeCanvas(tmp);
  }
  return canvas;
}

// Corta la franja YA dibujada (con el filtro aplicado una sola vez) en láminas PNG, en
// orden. Cada lámina copia su trozo con drawImage, sin tocar ctx.filter. El lienzo de
// cada lámina se libera en cuanto tiene su imagen. `name` es el nombre base del archivo;
// los nombres numerados los da carouselFileNames.
export async function exportCarousel(canvas, slides, name, env = globalThis, { frame = 'none' } = {}) {
  const make = env.createCanvas || defaultCreateCanvas;
  const slide = panoramaSize(1);
  const { inner, layers } = frameLayout(frame, slide.w, slide.h);
  const blobs = [];
  // Con marco la franja ya viene al tamaño de los interiores (ver carouselStripSize).
  for (const r of sliceRects(slides, canvas.width, canvas.height)) {
    const out = layers.length ? make(slide.w, slide.h) : make(r.w, r.h);
    try {
      const ctx = out.getContext('2d');
      if (!ctx) throw new ExportError(GENERIC_ERROR);
      if (layers.length) {
        drawFrameLayers(ctx, layers);
        ctx.drawImage(canvas, r.x, r.y, r.w, r.h, inner.x, inner.y, r.w, r.h);
      } else {
        ctx.drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      }
      blobs.push(await toBlob(out));
    } finally {
      freeCanvas(out);
    }
  }
  return blobs;
}

async function carouselFiles(canvas, slides, name, env, opts) {
  const blobs = await exportCarousel(canvas, slides, name, env, opts);
  const names = carouselFileNames(name, slides);
  return blobs.map((b, i) => makeFile(b, names[i], env));
}

// Comparte todas las láminas con UNA sola hoja de compartir (o las descarga numeradas).
export async function exportCarouselAndShare(canvas, slides, name, env = globalThis, opts = {}) {
  const files = await carouselFiles(canvas, slides, name, env, opts);
  return shareOrDownload(files, env, { title: 'Carrusel' });
}

// "Guardar en el móvil": descarga siempre las láminas, sin hoja de compartir.
export async function exportCarouselAndSave(canvas, slides, name, env = globalThis, opts = {}) {
  const files = await carouselFiles(canvas, slides, name, env, opts);
  files.forEach((f) => download(f, f.name, env));
  return 'downloaded';
}
