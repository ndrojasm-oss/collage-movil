// Detección local del foco de una foto (solo DOM). Nunca lanza, nunca usa red.
// 1) FaceDetector del navegador (Shape Detection API) si existe: caras, y si hay varias, su unión.
// 2) Si no existe o falla: saliencia sobre una miniatura de 64 px.
import { saliencyFocus, unionBox } from '../core/smartcrop.js';

const THUMB = 64;

async function byFaces(bitmap) {
  if (typeof window === 'undefined' || !('FaceDetector' in window)) return null;
  const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 10 });
  const faces = await detector.detect(bitmap);
  const w = bitmap.width, h = bitmap.height;
  if (!(w > 0 && h > 0)) return null;
  const u = unionBox((faces || []).map((f) => f.boundingBox && ({
    x: f.boundingBox.x / w, y: f.boundingBox.y / h, w: f.boundingBox.width / w, h: f.boundingBox.height / h,
  })));
  return u ? { ...u, source: 'face' } : null;
}

function bySaliency(bitmap) {
  const w = bitmap.width, h = bitmap.height;
  if (!(w > 0 && h > 0)) return null;
  const k = THUMB / Math.max(w, h);
  const tw = Math.max(2, Math.round(w * k)), th = Math.max(2, Math.round(h * k));
  let canvas;
  if (typeof OffscreenCanvas === 'function') canvas = new OffscreenCanvas(tw, th);
  else if (typeof document !== 'undefined') { canvas = document.createElement('canvas'); canvas.width = tw; canvas.height = th; }
  else return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, tw, th);
  return saliencyFocus(ctx.getImageData(0, 0, tw, th));
}

export async function detectFocus(bitmap) {
  if (!bitmap) return null;
  try {
    const f = await byFaces(bitmap);
    if (f) return f;
  } catch { /* cae a la saliencia */ }
  try { return bySaliency(bitmap); } catch { return null; }
}
