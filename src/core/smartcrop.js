// Corte inteligente: matemática pura (sin DOM). Un "foco" es un recuadro {x, y, w, h}
// en fracciones 0..1 de la foto. Nada sale del móvil: ni red ni modelos.
import { fitCover, MAX_ZOOM } from './fit.js';

const MARGIN = 0.18; // aire alrededor del foco, como fracción de su tamaño, por cada lado
const FACE_MAX_ZOOM = 2.5;     // caras: nunca un primer plano de la cabeza sola
const SALIENCY_MAX_ZOOM = 2;   // saliencia: menos fiable, encuadre prudente
const SALIENCY_MIN_BOX = 0.45; // caja mínima por eje (fracción de la foto)
const DIFFUSE = 0.6;           // si más de esta fracción de píxeles es "llamativa", no hay foco
const FLAT = 6;      // energía máxima (0..255) por debajo de la cual la imagen se considera plana

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isBox = (b) => !!b && [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 0 && b.h > 0;

/** Caja que contiene a todas las válidas; null si no hay ninguna. Recortada a 0..1. */
export function unionBox(boxes) {
  const list = (boxes || []).filter(isBox);
  if (!list.length) return null;
  const x0 = clamp(Math.min(...list.map((b) => b.x)), 0, 1);
  const y0 = clamp(Math.min(...list.map((b) => b.y)), 0, 1);
  const x1 = clamp(Math.max(...list.map((b) => b.x + b.w)), 0, 1);
  const y1 = clamp(Math.max(...list.map((b) => b.y + b.h)), 0, 1);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** Caja de una cara ampliada a cabeza y hombros (+0,5 alto arriba, +1,5 abajo, +0,5 ancho a cada lado). */
export function expandFace(box) {
  if (!isBox(box)) return null;
  const x0 = clamp(box.x - 0.5 * box.w, 0, 1), x1 = clamp(box.x + 1.5 * box.w, 0, 1);
  const y0 = clamp(box.y - 0.5 * box.h, 0, 1), y1 = clamp(box.y + 2.5 * box.h, 0, 1);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * Vista {zoom, panX, panY} que deja el foco dentro de la celda, centrado y con margen.
 * Foco nulo o inválido: vista centrada. El zoom nunca pasa de 4 ni baja de 1.
 */
export function focusToView(focus, imgW, imgH, cell) {
  const centered = { zoom: 1, panX: 0, panY: 0 };
  if (!isBox(focus)) return centered;
  const face = focus.source === 'face';
  const maxZoom = face ? FACE_MAX_ZOOM : focus.source === 'saliency' ? SALIENCY_MAX_ZOOM : MAX_ZOOM;
  if (face) focus = expandFace(focus);
  if (!isBox(focus)) return centered;
  const base = fitCover(imgW, imgH, cell, centered);
  if (!(base.sw > 0 && base.sh > 0)) return centered;
  const fw = focus.w * imgW * (1 + 2 * MARGIN);
  const fh = focus.h * imgH * (1 + 2 * MARGIN);
  const zoom = clamp(Math.min(base.sw / fw, base.sh / fh), 1, maxZoom);
  const sw = base.sw / zoom, sh = base.sh / zoom;
  const cx = (focus.x + focus.w / 2) * imgW;
  const cy = (focus.y + focus.h / 2) * imgH;
  const pan = (c, full, size) => (full - size > 1e-6 ? clamp((2 * c - full) / (full - size), -1, 1) : 0);
  return { zoom, panX: pan(cx, imgW, sw), panY: pan(cy, imgH, sh) };
}

/**
 * Saliencia sobre píxeles RGBA ({data, width, height}, p. ej. una miniatura de 64 px):
 * energía de gradiente de luminancia más contraste de color con la media. Devuelve el
 * recuadro alrededor del centroide ponderado, o null si la imagen es plana. Determinista.
 */
export function saliencyFocus(img) {
  if (!img || !img.data || !(img.width > 1) || !(img.height > 1)) return null;
  const { data, width: w, height: h } = img;
  if (data.length < w * h * 4) return null;
  const n = w * h;
  const lum = new Float64Array(n);
  let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    mr += r; mg += g; mb += b;
  }
  mr /= n; mg /= n; mb /= n;
  const energy = new Float64Array(n);
  let max = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const gx = lum[y * w + Math.min(w - 1, x + 1)] - lum[y * w + Math.max(0, x - 1)];
      const gy = lum[Math.min(h - 1, y + 1) * w + x] - lum[Math.max(0, y - 1) * w + x];
      const dc = (Math.abs(data[i * 4] - mr) + Math.abs(data[i * 4 + 1] - mg) + Math.abs(data[i * 4 + 2] - mb)) / 3;
      const e = (Math.abs(gx) + Math.abs(gy)) / 2 + dc * 0.5;
      energy[i] = e;
      if (e > max) max = e;
    }
  }
  if (!(max >= FLAT)) return null;
  const thr = max * 0.35;
  let hot = 0;
  for (let i = 0; i < n; i++) if (energy[i] >= thr) hot++;
  if (hot / n > DIFFUSE) return null;
  let sum = 0, sx = 0, sy = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = energy[y * w + x];
    if (e < thr) continue;
    sum += e; sx += e * (x + 0.5); sy += e * (y + 0.5);
  }
  if (!(sum > 0)) return null;
  const cx = sx / sum, cy = sy / sum;
  let vx = 0, vy = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = energy[y * w + x];
    if (e < thr) continue;
    vx += e * (x + 0.5 - cx) ** 2; vy += e * (y + 0.5 - cy) ** 2;
  }
  const hw = Math.max(2 * Math.sqrt(vx / sum), 2); // medio ancho, mínimo 2 px de la miniatura
  const hh = Math.max(2 * Math.sqrt(vy / sum), 2);
  // Caja mínima del 45 % por eje, crecida alrededor del centroide y desplazada si se sale.
  const grow = (c, half, size) => {
    const len = Math.min(size, Math.max(2 * half, SALIENCY_MIN_BOX * size));
    const a = clamp(c - len / 2, 0, size - len);
    return [a / size, len / size];
  };
  const [bx, bw] = grow(cx, hw, w);
  const [by, bh] = grow(cy, hh, h);
  return { x: bx, y: by, w: bw, h: bh, source: 'saliency' };
}
