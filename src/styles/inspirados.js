// Estilos inspirados en las referencias de Norman (diseño propio: nada de sus fotos, dibujos ni textos).
// Se escriben en píxeles de un lienzo de 1080 de ancho y se pasan a 0..1; cada formato tiene su propia
// disposición (layouts, ver core/style.js styleAt) para que el título y las fotos respiren igual en 9:16, 4:5 y 1:1.
// Las ranuras de texto traen una letra por defecto; la que elija el usuario en Ajustes manda.
// Quedan fuera de BUILTIN_STYLES (que sigue con 12): la app los muestra después de los incluidos.
import { COUNTRIES } from '../data/countries.js';

const PAPEL = '#FAF8F4';
const HUESO = '#EFEBE4';
const GRAFITO = '#1E1F22';
const GRIS = '#5A5750';
const CLARO = '#C9C4B8';
const NEGRO = '#000000';

const SIZES = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080] };
const r4 = (v) => Math.round(v * 10000) / 10000;
const LINE = 1.3; // alto de una línea de texto en em (trazos manuscritos incluidos)

// Celda en píxeles de un lienzo W x H.
const px = (W, H) => (x, y, w, h, extra) => ({ x: r4(x / W), y: r4(y / H), w: r4(w / W), h: r4(h / H), ...extra });
// Ranura de texto en píxeles: y es el borde de arriba de la línea; size, la altura de la letra.
// Los textos centrados no llegan a los bordes: como mucho el 86 % del ancho (o lo que diga maxW).
const tx = (W, H) => (slot, x, y, size, font, color, extra = {}) =>
  ({ type: 'text', slot, x: r4(x / W), y: r4(y / H), size: r4(size / W), font, color, align: 'center', maxW: 0.86, ...extra });

// Monta el estilo: `make(f, W, H)` da { cells?, box?, decor } del formato; el primero es la base y el resto, layouts.
function build(id, name, formats, background, make, extra = {}) {
  const [first, ...rest] = formats;
  const base = make(first, ...SIZES[first]);
  const s = { id, name, version: 1, formats, background, cells: base.cells || [], ...extra };
  if (base.box) s.shape = { country: extra.country, box: base.box };
  delete s.country;
  s.decor = base.decor;
  if (rest.length) {
    s.layouts = {};
    for (const f of rest) {
      const o = make(f, ...SIZES[f]);
      s.layouts[f] = { ...(o.box ? { box: o.box } : { cells: o.cells }), decor: o.decor };
    }
  }
  return s;
}

/* ---------- Mapas: país con título manuscrito debajo ---------- */
// Tamaños de letra por formato: título, subtítulo y pie (px de un lienzo de 1080 de ancho).
const MAP_TEXT = { '9:16': [126, 42, 25], '4:5': [96, 32, 22], '1:1': [84, 28, 20] };
function mapa(country) {
  const aspect = COUNTRIES[country].aspect;
  // Con recuadro (Canarias, abajo a la izquierda) el título se separa más para no pegarse a él.
  const air = COUNTRIES[country].inset ? 0.42 : 0.18;
  return (f, W, H) => {
    const [T, S, C] = MAP_TEXT[f];
    const top = H * 0.045, bottom = H * 0.035;
    // Debajo del mapa: título, subtítulo y pie, como un solo bloque.
    const under = T * air + T * LINE + S * 0.2 + S * LINE + C * 0.9 + C * LINE;
    const avail = H - top - bottom - under; // alto libre para el mapa
    let mh = avail, mw = mh * aspect;
    const maxW = W * (f === '9:16' ? 0.96 : 0.88);
    if (mw > maxW) { mw = maxW; mh = mw / aspect; }
    // El grupo mapa + textos se centra en el lienzo, un poco más arriba (hasta un 4 % del alto) cuando sobra sitio:
    // el centro óptico está por encima del centro real (en 9:16, España es ancha y deja aire arriba y abajo).
    const spare = avail - mh;
    const y0 = top + spare / 2 - Math.min(spare / 2, H * 0.04);
    const mapBottom = y0 + mh;
    const titleY = mapBottom + T * air;
    const subY = titleY + T * LINE + S * 0.2;
    const capY = subY + S * LINE + C * 0.9;
    const t = tx(W, H);
    return {
      box: { x: r4((W - mw) / 2 / W), y: r4(y0 / H), w: r4(mw / W), h: r4(mh / H) },
      decor: [
        t('title', W / 2, titleY, T, 'great-vibes', GRAFITO),
        t('subtitle', W / 2, subY, S, 'playfair-italic', GRIS),
        t('caption', W / 2, capY, C, 'sans', GRIS),
      ],
    };
  };
}

/* ---------- Uno y cuatro: grande en el centro, dos a cada lado ---------- */
function unoYCuatro(f, W, H) {
  const sq = f === '1:1';
  const [T, S, C] = sq ? [80, 28, 19] : [96, 32, 21];
  const m = 54, top = sq ? 54 : 64;
  const capY = H - 34 - C * LINE;
  const subY = capY - C * 0.9 - S * LINE;
  const titleY = subY - S * 0.15 - T * LINE;
  const bot = titleY - T * 0.3;
  const side = (W - 2 * m) * 0.25, mid = (W - 2 * m) * 0.5;
  const h = bot - top;
  const c = px(W, H);
  const t = tx(W, H);
  return {
    cells: [
      c(m + side, top, mid, h),
      c(m, top, side, h / 2), c(m, top + h / 2, side, h / 2),
      c(m + side + mid, top, side, h / 2), c(m + side + mid, top + h / 2, side, h / 2),
    ],
    decor: [
      t('title', W / 2, titleY, T, 'satisfy', GRAFITO),
      t('subtitle', W / 2, subY, S, 'playfair-italic', GRIS),
      t('caption', W / 2, capY, C, 'sans', GRIS),
    ],
  };
}

/* ---------- Tres verticales: esquinas redondeadas propias, título arriba y frase abajo ---------- */
// Radio propio por celda (RADIO px de 1080): la forma de "tarjeta" es parte del estilo, así que el deslizador
// Esquinas no lo cambia aquí (sí el hueco entre fotos).
const RADIO = 44;
function tresVerticales(f, W, H) {
  const sq = f === '1:1';
  const [T, S, C] = sq ? [104, 50, 19] : [120, 56, 21];
  const m = 66;
  const colW = (W - 2 * m) / 3;
  const ph = colW * (sq ? 1.68 : 2.2);
  const group = T * LINE + T * 0.05 + ph + S * 0.45 + S * LINE + C * 0.9 + C * LINE;
  const y0 = Math.max(H * 0.035, (H - group) / 2);
  const photoY = y0 + T * LINE + T * 0.05;
  const subY = photoY + ph + S * 0.45;
  const capY = subY + S * LINE + C * 0.9;
  const c = px(W, H);
  const t = tx(W, H);
  return {
    cells: [0, 1, 2].map((i) => c(m + i * colW, photoY, colW, ph, { radius: RADIO })),
    decor: [
      t('title', W / 2, y0, T, 'great-vibes', GRAFITO),
      t('subtitle', W / 2, subY, S, 'dancing-script', GRAFITO),
      t('caption', W / 2, capY, C, 'sans', GRIS),
    ],
  };
}

/* ---------- Fila con firma: tres en fila con el título montado encima ---------- */
function filaConFirma(f, W, H) {
  const sq = f === '1:1';
  const [T, S, C] = sq ? [136, 36, 19] : [156, 40, 21];
  const m = 54;
  const colW = (W - 2 * m) / 3;
  const ph = colW * (sq ? 1.42 : 1.85);
  // El título empieza por encima de las fotos y baja sobre su parte de arriba, que se funde con el fondo.
  const over = T * 0.72;
  const group = T * LINE - over + ph + S * 0.7 + S * LINE + C * 0.9 + C * LINE;
  const y0 = (H - group) / 2;
  const photoY = y0 + T * LINE - over;
  const subY = photoY + ph + S * 0.7;
  const capY = subY + S * LINE + C * 0.9;
  const c = px(W, H);
  const t = tx(W, H);
  const fade = { side: 'top', size: 0.32 };
  return {
    cells: [0, 1, 2].map((i) => c(m + i * colW, photoY, colW, ph, { fade })),
    decor: [
      t('title', W / 2, y0, T, 'allura', GRAFITO),
      t('subtitle', W / 2, subY, S, 'playfair-italic', GRAFITO),
      t('caption', W / 2, capY, C, 'sans', GRIS),
    ],
  };
}

/* ---------- Recuerdo difuminado: foto grande que se funde, título y nombres, tres pequeñas ---------- */
function recuerdo(f, W, H) {
  const sq = f === '1:1';
  const [T, S, C] = sq ? [104, 32, 19] : [124, 38, 21];
  const m = 54;
  const bigH = H * (sq ? 0.53 : 0.585);
  const titleY = m + bigH - T * LINE * 0.66;      // el título se apoya en la parte ya fundida
  const subY = titleY + T * LINE + S * 0.05;
  const capY = H - 30 - C * LINE;
  const smallY = subY + S * LINE + S * 0.8;
  const smallH = capY - C * 1.3 - smallY;
  const colW = (W - 2 * m) / 3;
  const c = px(W, H);
  const t = tx(W, H);
  return {
    cells: [
      c(m, m, W - 2 * m, bigH, { fade: { side: 'bottom', size: 0.5 } }),
      c(m, smallY, colW, smallH), c(m + colW, smallY, colW, smallH), c(m + 2 * colW, smallY, colW, smallH),
    ],
    decor: [
      t('title', W / 2, titleY, T, 'sacramento', GRAFITO),
      t('subtitle', W / 2, subY, S, 'playfair-italic', GRAFITO),
      t('caption', W / 2, capY, C, 'sans', GRIS),
    ],
  };
}

/* ---------- Trofeo: ocho alrededor de una central (para poner un sello encima) ---------- */
function trofeo(f, W, H) {
  const sq = f === '1:1';
  const [T, S, C] = sq ? [70, 26, 19] : [80, 28, 20];
  const m = 50;
  const capY = H - 30 - C * LINE;
  const subY = capY - C * 0.5 - S * LINE;
  const titleY = subY - S * 0.25 - T * LINE;
  const bot = titleY - T * 0.42;
  const cw = [0.27, 0.46, 0.27].map((k) => k * (W - 2 * m));
  const rows = [0.28, 0.44, 0.28].map((k) => k * (bot - m));
  const xs = [m, m + cw[0], m + cw[0] + cw[1]];
  const ys = [m, m + rows[0], m + rows[0] + rows[1]];
  const c = px(W, H);
  const t = tx(W, H);
  const cells = [c(xs[1], ys[1], cw[1], rows[1])]; // la central primero: la primera foto va en el centro
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) if (r !== 1 || k !== 1) cells.push(c(xs[k], ys[r], cw[k], rows[r]));
  return {
    cells,
    decor: [
      t('title', W / 2, titleY, T, 'pacifico', GRAFITO),
      t('subtitle', W / 2, subY, S, 'sans', GRIS),
      t('caption', W / 2, capY, C, 'sans', GRIS),
    ],
  };
}

/* ---------- Marco sobre su fondo: foto con marco negro y franja de texto, sobre su copia difuminada ---------- */
const MARCO_PAD = 0.026, MARCO_CHIN = 0.27; // fracción del lado menor de la foto
function marco(f, W, H) {
  const tall = f === '9:16';
  const w = W * (tall ? 0.8 : 0.74);
  const h = w * (tall ? 1.36 : 1.17);
  const pad = w * MARCO_PAD, chin = w * MARCO_CHIN;
  const y = (H - (pad + h + chin)) / 2 + pad;
  const x = (W - w) / 2;
  const T = w * 0.085, S = w * 0.032, C = w * 0.024;
  const titleY = y + h + chin * 0.13;
  const subY = titleY + T * LINE + S * 0.1;
  const capY = subY + S * LINE + C * 0.35;
  const c = px(W, H);
  const t = tx(W, H);
  const maxW = r4((w - 2 * pad) / W);
  return {
    cells: [c(x, y, w, h, { radius: 0 })], // foto de esquinas rectas dentro del marco
    decor: [
      { type: 'frame', style: 'solid', color: NEGRO, pad: MARCO_PAD, chin: MARCO_CHIN },
      t('title', W / 2, titleY, T, 'playfair-italic', PAPEL, { maxW, inFrame: true }),
      t('subtitle', W / 2, subY, S, 'sans', CLARO, { maxW, inFrame: true }),
      t('caption', W / 2, capY, C, 'sans', CLARO, { maxW, inFrame: true }),
    ],
  };
}

/* ---------- Polaroids sobre una foto de fondo elegida ---------- */
const POLA_PAD = 0.045, POLA_CHIN = 0.24;
// Texto centrado en la barbilla de una polaroid (x, y, w, h en píxeles de la celda).
function chinText(t, W, cell, lines) {
  const side = Math.min(cell.w, cell.h);
  const chin = side * POLA_CHIN;
  const maxW = r4((cell.w - side * POLA_PAD) / W);
  const total = lines.reduce((a, l) => a + l.size * (LINE + 0.12), 0) - lines[lines.length - 1].size * 0.12;
  let y = cell.y + cell.h + (chin - total) / 2 + side * POLA_PAD * 0.1;
  return lines.map((l) => {
    const d = t(l.slot, cell.x + cell.w / 2, y, l.size, l.font, l.color || GRAFITO, { maxW, inFrame: true });
    y += l.size * (LINE + 0.12);
    return d;
  });
}
function polaroids(f, W, H) {
  const sq = f === '1:1';
  const A = sq ? { x: 64, y: 60, w: 520, h: 500 } : { x: 70, y: 84, w: 560, h: 620 };
  const B = sq ? { x: 660, y: 110, w: 340, h: 340 } : { x: 690, y: 170, w: 320, h: 390 };
  const Cc = sq ? { x: 470, y: 690, w: 500, h: 250 } : { x: 400, y: 900, w: 590, h: 300 };
  const c = px(W, H);
  const t = tx(W, H);
  const T = sq ? 58 : 64, S = sq ? 30 : 34, C = sq ? 18 : 20;
  return {
    // Fotos de esquinas rectas: en una polaroid de verdad la foto no tiene esquinas redondeadas.
    cells: [c(A.x, A.y, A.w, A.h, { radius: 0 }), c(B.x, B.y, B.w, B.h, { rotate: 4, radius: 0 }), c(Cc.x, Cc.y, Cc.w, Cc.h, { radius: 0 })],
    decor: [
      { type: 'frame', style: 'polaroid', color: PAPEL, pad: POLA_PAD, chin: POLA_CHIN },
      ...chinText(t, W, A, [{ slot: 'title', size: T, font: 'kaushan-script' }, { slot: 'caption', size: C, font: 'sans', color: GRIS }]),
      ...chinText(t, W, Cc, [{ slot: 'subtitle', size: S, font: 'kaushan-script' }]),
    ],
  };
}

export const INSPIRED_STYLES = [
  build('pais-colombia', 'Mapa de Colombia', ['4:5', '9:16', '1:1'], PAPEL, mapa('colombia'), { country: 'colombia' }),
  build('pais-espana', 'Mapa de España', ['4:5', '9:16', '1:1'], PAPEL, mapa('espana'), { country: 'espana' }),
  build('uno-y-cuatro', 'Uno y cuatro', ['4:5', '1:1'], PAPEL, unoYCuatro),
  build('tres-verticales', 'Tres verticales', ['4:5', '1:1'], PAPEL, tresVerticales),
  build('fila-con-firma', 'Fila con firma', ['4:5', '1:1'], PAPEL, filaConFirma),
  build('recuerdo-difuminado', 'Recuerdo difuminado', ['4:5', '1:1'], PAPEL, recuerdo),
  build('trofeo', 'Trofeo', ['4:5', '1:1'], HUESO, trofeo),
  build('marco-sobre-fondo', 'Marco sobre su fondo', ['9:16', '4:5'], GRAFITO, marco, { backdrop: { source: 'first', blur: 24 } }),
  build('polaroids-sobre-foto', 'Polaroids sobre foto', ['4:5', '1:1'], GRAFITO, polaroids, { backdrop: { source: 'chosen', blur: 0 } }),
];

/* ---------- Carrusel: polaroids que cruzan los cortes ---------- */
// Franja de n láminas 4:5 (n x 1080 por 1350). Una polaroid queda partida en cada corte.
function cruzan(n) {
  const W = 1080 * n, H = 1350;
  const c = px(W, H);
  const t = tx(W, H);
  const P = n === 2
    ? [
      { x: 90, y: 220, w: 620, h: 700 },
      { x: 800, y: 380, w: 520, h: 560, rotate: -3 },   // cruza el corte
      { x: 1400, y: 240, w: 640, h: 700 },
    ]
    : [
      { x: 90, y: 230, w: 600, h: 680 },
      { x: 790, y: 420, w: 500, h: 520, rotate: -3 },   // cruza el corte 1
      { x: 1400, y: 210, w: 420, h: 480, rotate: 2 },
      { x: 1930, y: 460, w: 480, h: 500, rotate: 3 },   // cruza el corte 2
      { x: 2520, y: 240, w: 620, h: 700 },
    ];
  const first = P[0], last = P[P.length - 1];
  return {
    id: `polaroids-cruzan-${n}`, name: 'Polaroids que cruzan', version: 1, formats: ['4:5'], slides: n, background: GRAFITO,
    backdrop: { source: 'chosen', blur: 0 },
    cells: P.map((p) => c(p.x, p.y, p.w, p.h, p.rotate ? { rotate: p.rotate, radius: 0 } : { radius: 0 })),
    decor: [
      { type: 'frame', style: 'polaroid', color: PAPEL, pad: POLA_PAD, chin: POLA_CHIN },
      ...chinText(t, W, first, [{ slot: 'title', size: 70, font: 'kaushan-script' }]),
      // El carrusel no lleva pie de fecha y lugar (la app no lo dibuja en las láminas).
      ...chinText(t, W, last, [{ slot: 'subtitle', size: 44, font: 'kaushan-script' }]),
    ],
  };
}

export const INSPIRED_CAROUSEL = [cruzan(2), cruzan(3)];
