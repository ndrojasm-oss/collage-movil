// Paleta automática: colores dominantes de las fotos y una paleta a juego.
// Todo es puro (sin DOM): los píxeles llegan ya leídos desde la capa de interfaz.

const MAX_POINTS = 4096;
const ITERATIONS = 10;
const GRAFITO = '#1E1F22';
const HUESO = '#F2EFE8';

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const toHex = (r, g, b) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

function parseHex(h) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h));
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hexToHsl(hex) {
  const [r, g, b] = parseHex(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

export function hslToHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function luminance(hex) {
  const lin = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/** Contraste WCAG entre dos colores hex (1 a 21). */
export function contrastRatio(a, b) {
  const la = luminance(a), lb = luminance(b);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

/** Une varias miniaturas RGBA en un solo buffer (ignora las vacías o nulas). */
export function mergePixels(list) {
  const parts = (list || []).filter((p) => p && p.length);
  const out = new Uint8ClampedArray(parts.reduce((n, p) => n + p.length - (p.length % 4), 0));
  let o = 0;
  parts.forEach((p) => { const n = p.length - (p.length % 4); out.set(p.subarray(0, n), o); o += n; });
  return out;
}

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * Hasta k colores dominantes (hex en minúsculas) ordenados por peso. K-means
 * determinista: sin azar, la inicialización parte del color más frecuente y
 * añade siempre el punto más lejano de los ya elegidos.
 */
export function dominantColors(rgba, k = 5) {
  if (!rgba || !rgba.length || !(k >= 1)) return [];
  const total = Math.floor(rgba.length / 4);
  const step = Math.max(1, Math.ceil(total / MAX_POINTS));
  const pts = [];
  for (let i = 0; i < total; i += step) {
    const o = i * 4;
    if (rgba[o + 3] >= 128) pts.push([rgba[o], rgba[o + 1], rgba[o + 2]]);
  }
  if (!pts.length) return [];

  // Primer centro: el color más frecuente (cuantizado a 4 bits por canal).
  const buckets = new Map();
  pts.forEach((p) => {
    const key = ((p[0] >> 4) << 8) | ((p[1] >> 4) << 4) | (p[2] >> 4);
    buckets.set(key, (buckets.get(key) || 0) + 1);
  });
  let bestKey = -1, bestN = -1;
  for (const [key, n] of buckets) if (n > bestN || (n === bestN && key < bestKey)) { bestKey = key; bestN = n; }
  const first = pts.find((p) => (((p[0] >> 4) << 8) | ((p[1] >> 4) << 4) | (p[2] >> 4)) === bestKey);
  const centers = [first.slice()];
  const minD = pts.map((p) => dist2(p, centers[0]));
  while (centers.length < k) {
    let far = -1, farD = 0;
    for (let i = 0; i < pts.length; i++) if (minD[i] > farD) { farD = minD[i]; far = i; }
    if (far < 0) break; // todos los puntos ya coinciden con algún centro
    centers.push(pts[far].slice());
    for (let i = 0; i < pts.length; i++) minD[i] = Math.min(minD[i], dist2(pts[i], pts[far]));
  }

  let counts = new Array(centers.length).fill(0);
  for (let it = 0; it < ITERATIONS; it++) {
    const sums = centers.map(() => [0, 0, 0]);
    counts = new Array(centers.length).fill(0);
    pts.forEach((p) => {
      let bi = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = dist2(p, centers[c]);
        if (d < bd) { bd = d; bi = c; }
      }
      sums[bi][0] += p[0]; sums[bi][1] += p[1]; sums[bi][2] += p[2]; counts[bi]++;
    });
    let moved = false;
    centers.forEach((c, i) => {
      if (!counts[i]) return;
      const n = [sums[i][0] / counts[i], sums[i][1] / counts[i], sums[i][2] / counts[i]];
      if (dist2(n, c) > 0.25) moved = true;
      centers[i] = n;
    });
    if (!moved) break;
  }

  const seen = new Set();
  return centers
    .map((c, i) => ({ hex: toHex(c[0], c[1], c[2]), n: counts[i] }))
    .filter((c) => c.n > 0)
    .sort((a, b) => b.n - a.n || (a.hex < b.hex ? -1 : 1))
    .filter((c) => (seen.has(c.hex) ? false : seen.add(c.hex)))
    .map((c) => c.hex);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Fondo, marco y texto a juego con los colores dados (el primero manda).
 * El fondo conserva el matiz pero con saturación baja y luminosidad extrema,
 * y el texto es hueso o grafito según el que más contraste dé (>= 4.5).
 */
export function suggestPalette(colors) {
  const list = Array.isArray(colors) && colors.length ? colors : [GRAFITO];
  const base = hexToHsl(list[0]);
  const second = hexToHsl(list[1] || list[0]);
  const dark = base.l < 0.5;
  const background = hslToHex(base.h, clamp(base.s, 0, 0.3) * (dark ? 0.9 : 1), dark ? 0.14 : 0.9);
  // Marco: papel claro teñido sobre fondo claro; tono oscuro algo más claro que el fondo si es oscuro.
  const frame = dark
    ? hslToHex(second.h, clamp(second.s, 0, 0.35), 0.26)
    : hslToHex(second.h, clamp(second.s, 0, 0.4), 0.97);
  const pick = (c) => [HUESO, GRAFITO].map((t) => t.toLowerCase()).sort((x, y) => contrastRatio(c, y) - contrastRatio(c, x))[0];
  return { background, frame, text: pick(background) };
}
