// Dibujo del collage en un contexto 2D (vista previa y exportación).
//
// Esquema de style.decor (array opcional; los packs no son de confianza, así que
// lo desconocido o malformado se ignora sin error). Coordenadas relativas 0..1
// del lienzo; "size" es fracción del ANCHO del lienzo.
//   { type: 'text', slot: 'title'|'subtitle'|'caption', x, y, size?, color?, font?: 'serif'|'sans'|id de FONTS, align?: 'left'|'center'|'right', maxW? }
//       inFrame: true si el texto va en la franja de un marco (con paleta automática toma un color que contraste con él).
//       maxW (0..1, fracción del ancho): ancho máximo del texto; si no cabe, se encoge (también sin maxW, al lienzo).
//       Solo se dibuja si opts.text[slot] tiene texto. x es el punto de anclaje según align.
//       La ranura 'caption' es el pie opcional (fecha y lugar): cada estilo define la suya con su
//       propia fuente, tamaño, alineación, posición y color; solo se dibuja si opts.caption tiene
//       texto. Un estilo sin ranura caption válida usa una por defecto discreta abajo a la izquierda.
//       Con opts.palette el color del pie es el de texto sugerido, como en el resto de ranuras.
//   { type: 'rule', x, y, w, color? }                     línea fina horizontal
//   { type: 'perforations', side: 'left'|'right'|'both', color? }   estilo tira de película
//   { type: 'frame', style: 'polaroid'|'solid', color?, pad?, chin? }   marco bajo cada celda: pad = borde y chin =
//       franja de abajo, en fracción del lado menor de la celda (polaroid por defecto 0.04 y 0.088; solid 0.03 y 0).
// style.layouts { '9:16': { box?, cells?, decor? } }: disposición propia de un formato (core/style.js styleAt).
// Celdas con "rotate" (grados) se dibujan giradas sobre su centro.
//
// Estilos v2: celda con "fade" { side, size } (gradiente de transparente al color de fondo efectivo sobre
// el borde `side`, en fracción de la celda) y "radius" propio (px de un lienzo de 1080 de ancho, escalado
// con opts.refWidth); estilo con "backdrop" { source, blur }: la foto opts.backdropPhoto (o, si no se da,
// la primera) cubre el lienzo entero, difuminada, entre el color de fondo y las celdas. Orden de dibujo:
// color de fondo, foto de fondo, celdas (con fade), decoración. blur y radius de celda se escalan igual que
// gap y radius: opts.width / (opts.refWidth || 1080).
// opts.fonts = { title?, subtitle? }: id de FONTS elegido por el usuario para esa ranura (manda sobre la letra del estilo).
// opts = { width, height, gap, radius (px), background, palette? {frame, text}, filter, text?, caption? (cadena ya formateada), preview?, createCanvas?, selected? }
// opts.selected: índice de la celda de la foto seleccionada; con preview se marca con un borde de acento (marcador, nunca se exporta).
// Cada foto puede llevar photo.view.rotate (grados): se gira sobre el centro de su celda, dentro del recorte de la celda.
// opts.collageScale (0..1, por defecto 0): tamaño del collage. 0 = como siempre; 1 = "Sin margen": la caja de las fotos (celdas,
// marcos, mosaico y la decoración que se superpone a ellas) pasa a ocupar el área libre del lienzo (menos un margen del 1,5 % y
// menos las franjas de títulos, pie, perforaciones y líneas que quedan fuera de las fotos, que no se mueven). El mapa es afín
// (core/zoomfit.js planScene) y puede estirar la caja hasta un 15 %: las fotos se recolocan en su celda. Los mapas escalan por
// igual. El color de fondo, la foto de fondo y los sellos no cambian. collageTransformFor da ese mapa para que los gestos y el
// arrastre usen exactamente el mismo que el dibujo.
// opts.filter = { id, intensity 0..1 } (una cadena antigua 'calido' equivale a intensidad 1).
// El filtro se aplica UNA vez al collage completo (fondo, fotos y decoración): se
// dibuja todo sin filtro en un lienzo intermedio (opts.createCanvas(w, h), por
// defecto OffscreenCanvas o <canvas>) y se copia al destino con ctx.filter. Así la
// vista previa y la exportación dan el mismo resultado y ctx.filter nunca se
// asigna por foto. Los marcadores solo de vista previa (celdas vacías y sus marcos)
// se dibujan DESPUÉS, sin filtro, para que no se tiñan.
// opts.overlays: sellos (imágenes con transparencia) { bitmap, width, height, x, y, scale, opacity } que se dibujan
// DESPUÉS del filtro y de la decoración, con globalAlpha = opacity, así que el filtro nunca los tiñe; van antes de
// los marcadores de vista previa. Coordenadas relativas al lienzo entero (en carrusel, a la franja, que luego se corta).
// Una celda vacía solo muestra un marcador sutil si opts.preview; nunca al exportar.
//
// Estilos de país (style.shape { country, box }): las celdas son las piezas del mosaico (core/mosaic.js), tantas
// como fotos (hasta 100; sin fotos, 12 de muestra que solo se ven en la vista previa). opts.featured: Set (o lista)
// de índices de foto destacados (pieza de 2x2). Todas las piezas se dibujan dentro de UN recorte de la silueta
// (par-impar, Path2D en el navegador) y cada una además dentro de su rect con hueco y esquinas: el resultado es la
// intersección de las dos cosas, así que nada sale de la silueta. En España se dibuja además el marco fino del
// recuadro de Canarias con el color de la decoración. Todo eso va bajo el filtro; el borde terracota de las
// destacadas es un marcador de vista previa (después del filtro y de los sellos; nunca se exporta). Con 2 a 11 fotos
// las islas no llevan pieza y se pintan con un tono de tierra (color de la decoración, suave).
import { computeCells, styleAt } from '../core/style.js';
import { layoutCells, isShapeStyle, shapeRect, shapeInsetRect, uncoveredRings } from '../core/mosaic.js';
import { shapePath } from '../core/geo.js';
import { COUNTRIES } from '../data/countries.js';
import { fitCover, coverPlacement, normalizeRotate } from '../core/fit.js';
import { filterCss } from '../core/filters.js';
import { overlayRect } from '../core/overlays.js';
import { decorList, drawFrame, drawDecor, hasCaptionSlot, defaultCaptionSlot, decorBox, frameRect, perforationBand, mapDecor } from './decor.js';
import { planScene, scaledCells, mapRect, isIdentity, IDENTITY, rotatedBounds } from '../core/zoomfit.js';

// Paleta automática: el texto y los marcos toman los colores propuestos; el resto de la decoración no cambia.
// Excepciones: el marco sólido (negro de "Marco sobre su fondo") es parte de la composición y no cambia; y un texto
// con inFrame (va en la franja de un marco) toma el oscuro o el claro que más contraste con ese marco, nunca
// palette.text, que podría ser casi del mismo color que el marco.
const INK_DARK = '#1E1F22', INK_LIGHT = '#FAF8F4';
function relLum(c) {
  const rgb = hexRgb(c);
  if (!rgb) return 0;
  const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(rgb[0]) + 0.7152 * ch(rgb[1]) + 0.0722 * ch(rgb[2]);
}
export function inkOn(c) {
  const l = relLum(c);
  return (l + 0.05) / (relLum(INK_DARK) + 0.05) >= (relLum(INK_LIGHT) + 0.05) / (l + 0.05) ? INK_DARK : INK_LIGHT;
}
function recolor(list, palette) {
  if (!palette) return list;
  const frames = list.map((d) => {
    if (d.type === 'frame' && d.style === 'solid') return d;
    if ((d.type === 'frame' || d.type === 'perforations') && palette.frame) return { ...d, color: palette.frame };
    return d;
  });
  const frame = frames.find((d) => d.type === 'frame');
  const frameColor = frame && typeof frame.color === 'string' ? frame.color : null;
  return frames.map((d) => {
    if (d.type !== 'text') return d;
    if (d.inFrame === true && frameColor) return { ...d, color: inkOn(frameColor) };
    return palette.text ? { ...d, color: palette.text } : d;
  });
}

function roundedPath(ctx, c, r) {
  const rad = Math.max(0, Math.min(r, c.w / 2, c.h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(c.x, c.y, c.w, c.h, rad);
    return;
  }
  ctx.moveTo(c.x + rad, c.y);
  ctx.arcTo(c.x + c.w, c.y, c.x + c.w, c.y + c.h, rad);
  ctx.arcTo(c.x + c.w, c.y + c.h, c.x, c.y + c.h, rad);
  ctx.arcTo(c.x, c.y + c.h, c.x, c.y, rad);
  ctx.arcTo(c.x, c.y, c.x + c.w, c.y, rad);
  ctx.closePath();
}

const REF_WIDTH = 1080;
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

// '#rgb', '#rgba', '#rrggbb' o '#rrggbbaa' -> [r, g, b]; null si no es un color hexadecimal.
function hexRgb(c) {
  const m = /^#([0-9a-f]{3,8})$/i.exec(typeof c === 'string' ? c.trim() : '');
  if (!m) return null;
  let h = m[1];
  if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
  if (h.length !== 6 && h.length !== 8) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// Difuminado del borde de una celda foto: de transparente (interior) al color de fondo (borde `side`).
function drawFade(ctx, cell, fade, bg) {
  if (!fade || !isNum(fade.size) || fade.size <= 0) return;
  const rgb = hexRgb(bg) || [0, 0, 0];
  const solid = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 1)`;
  const clear = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`;
  const { x, y, w, h } = cell;
  const sz = Math.min(1, fade.size);
  let line; // [x0, y0, x1, y1]: de la parte transparente al borde opaco
  if (fade.side === 'bottom') line = [0, y + h * (1 - sz), 0, y + h];
  else if (fade.side === 'top') line = [0, y + h * sz, 0, y];
  else if (fade.side === 'left') line = [x + w * sz, 0, x, 0];
  else if (fade.side === 'right') line = [x + w * (1 - sz), 0, x + w, 0];
  else return;
  const g = ctx.createLinearGradient(...line);
  g.addColorStop(0, clear);
  g.addColorStop(1, solid);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

/* ---------- Foto de fondo difuminada ---------- */
// Se guarda el fondo ya difuminado por foto + tamaño + blur (solo en vista previa y para lienzos pequeños)
// para no repetir un desenfoque caro en cada fotograma. Se libera al quitar la foto.
const CACHE_MAX = 6;
const CACHE_MAX_PIXELS = 2.5e6;
const backdropCache = new Map(); // clave -> lienzo difuminado (el último usado, al final)

function freeCanvas(c) { try { if (c) c.width = 0; } catch { /* nada */ } }
export function releaseBackdrop(photoId) {
  for (const [k, c] of backdropCache) {
    if (k.startsWith(`${photoId}|`)) { freeCanvas(c); backdropCache.delete(k); }
  }
}
export function clearBackdropCache() {
  backdropCache.forEach(freeCanvas);
  backdropCache.clear();
}

// Dibuja la foto en modo cover sobre w x h, con un margen para que el desenfoque no deje bordes claros.
// Siempre centrada y SIN el encuadre (view) de la foto: el view es de su celda (en 'first' la misma foto está en la
// celda 0 y se mueve allí); así el fondo no cambia al encuadrar y la caché de la vista previa (foto + tamaño +
// blur) siempre coincide con la exportación.
function drawCover(g, photo, w, h, margin) {
  const dw = w + margin * 2, dh = h + margin * 2;
  const s = fitCover(photo.width, photo.height, { w: dw, h: dh });
  g.drawImage(photo.bitmap, s.sx, s.sy, s.sw, s.sh, 0 - margin, 0 - margin, dw, dh);
}

// Lienzo w x h con la foto cover difuminada (blur en px del lienzo). Devuelve null si no se puede crear.
function blurredBackdrop(photo, w, h, blur, createCanvas) {
  const make = createCanvas || defaultCreateCanvas;
  let out = null, tmp = null;
  try {
    out = make(w, h);
    const g = out && out.getContext && out.getContext('2d');
    if (!g) return null;
    g.save();
    if (typeof g.filter === 'string') {
      g.filter = `blur(${Math.round(blur * 100) / 100}px)`;
      drawCover(g, photo, w, h, Math.ceil(blur * 3));
    } else {
      // Sin ctx.filter (p. ej. Safari): reducir y ampliar con suavizado da un desenfoque parecido.
      const f = Math.max(2, blur * 1.2);
      const sw = Math.max(1, Math.round(w / f)), sh = Math.max(1, Math.round(h / f));
      tmp = make(sw, sh);
      const t = tmp && tmp.getContext && tmp.getContext('2d');
      if (!t) { drawCover(g, photo, w, h, 0); g.restore(); return out; }
      drawCover(t, photo, sw, sh, 1);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(tmp, 0, 0, sw, sh, 0, 0, w, h);
    }
    g.restore();
    return out;
  } catch {
    freeCanvas(out);
    return null;
  } finally {
    freeCanvas(tmp);
  }
}

// Dibuja la foto de fondo a lienzo completo. Con blur 0 va directa; si no, difuminada (con caché en vista previa).
function drawBackdrop(ctx, photo, W, H, blurPx, opts) {
  if (!(blurPx > 0.5)) {
    ctx.save();
    drawCover(ctx, photo, W, H, 0);
    ctx.restore();
    return;
  }
  const key = `${photo.id}|${W}x${H}|${Math.round(blurPx * 100) / 100}`;
  const cacheable = !!opts.preview && photo.id != null && W * H <= CACHE_MAX_PIXELS;
  let layer = cacheable ? backdropCache.get(key) : null;
  if (layer) { backdropCache.delete(key); backdropCache.set(key, layer); }
  else {
    layer = blurredBackdrop(photo, W, H, blurPx, opts.createCanvas);
    if (layer && cacheable) {
      backdropCache.set(key, layer);
      while (backdropCache.size > CACHE_MAX) {
        const [k, old] = backdropCache.entries().next().value;
        freeCanvas(old); backdropCache.delete(k);
      }
    }
  }
  if (!layer) { // sin lienzo intermedio: mejor la foto sin difuminar que ningún fondo
    ctx.save(); drawCover(ctx, photo, W, H, 0); ctx.restore();
    return;
  }
  ctx.drawImage(layer, 0, 0);
  if (!cacheable) freeCanvas(layer);
}

function normalizeFilter(f) {
  if (typeof f === 'string') return { id: f, intensity: 1 };
  if (f && typeof f === 'object') return { id: f.id, intensity: f.intensity };
  return { id: 'ninguno', intensity: 1 };
}

function defaultCreateCanvas(w, h) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/* ---------- Mosaico de país ---------- */
const ACENTO = '#C8643C';
const LAND_ALPHA = 0.3; // tono de tierra de las islas sin pieza
const pathCache = new Map(); // país + caja en px -> Path2D de la silueta (pocas entradas: vista previa y exportación)
function silhouetteClip(ctx, style, rect) {
  const shape = COUNTRIES[style.shape.country];
  if (typeof Path2D === 'function') {
    const key = `${shape.id}|${rect.x},${rect.y},${rect.w},${rect.h}`;
    let p = pathCache.get(key);
    if (!p) {
      p = new Path2D();
      for (const r of shapePath(shape, rect)) {
        p.moveTo(r[0][0], r[0][1]);
        for (let i = 1; i < r.length; i++) p.lineTo(r[i][0], r[i][1]);
        p.closePath();
      }
      pathCache.set(key, p);
      while (pathCache.size > 8) pathCache.delete(pathCache.keys().next().value);
    }
    ctx.clip(p, 'evenodd');
    return;
  }
  ctx.beginPath();
  for (const r of shapePath(shape, rect)) {
    ctx.moveTo(r[0][0], r[0][1]);
    for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]);
    ctx.closePath();
  }
  ctx.clip('evenodd');
}
// Color de la decoración: el del primer texto del estilo (ya teñido por la paleta); si no hay, uno que contraste.
function decorColor(decor, bg) {
  const t = decor.find((d) => d && d.type === 'text' && typeof d.color === 'string');
  if (t) return t.color;
  const rgb = hexRgb(bg) || [0, 0, 0];
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 > 0.55 ? '#1E1F22' : '#EFEBE4';
}
const featuredSet = (f) => (f instanceof Set ? f : new Set(Array.isArray(f) ? f : []));

// Foto en su celda (ya recortada). Sin giro: recorte de origen, como siempre. Con giro (photo.view.rotate): se gira
// alrededor del centro de la celda y se dibuja solo la parte de la foto que cubre la caja de la celda girada (con un
// píxel de margen), así 100 fotos giradas no muestrean la foto entera.
function drawPhoto(ctx, photo, cell) {
  const rot = photo.view ? normalizeRotate(photo.view.rotate) : 0;
  if (!rot) {
    const s = fitCover(photo.width, photo.height, cell, photo.view);
    ctx.drawImage(photo.bitmap, s.sx, s.sy, s.sw, s.sh, cell.x, cell.y, cell.w, cell.h);
    return;
  }
  const iw = photo.width, ih = photo.height;
  const pl = coverPlacement(iw, ih, cell, photo.view);
  const sx = Math.max(0, iw / 2 + pl.cx - pl.hx - 1), sy = Math.max(0, ih / 2 + pl.cy - pl.hy - 1);
  const ex = Math.min(iw, iw / 2 + pl.cx + pl.hx + 1), ey = Math.min(ih, ih / 2 + pl.cy + pl.hy + 1);
  if (!(ex > sx && ey > sy)) return;
  ctx.save(); // el recorte de la celda ya está puesto; este save solo deshace el giro (el difuminado va sin girar)
  ctx.translate(cell.x + cell.w / 2, cell.y + cell.h / 2);
  ctx.rotate(pl.rad);
  const k = pl.scale;
  ctx.drawImage(photo.bitmap, sx, sy, ex - sx, ey - sy,
    (sx - iw / 2 - pl.cx) * k, (sy - ih / 2 - pl.cy) * k, (ex - sx) * k, (ey - sy) * k);
  ctx.restore();
}

// Decoración del estilo tal como se dibuja en este lienzo (con pie por defecto y paleta) y el texto de sus ranuras.
function sceneDecor(base, opts) {
  const { width: W, height: H } = opts;
  const style = styleAt(base, W, H); // disposición propia del formato (layouts), si la tiene
  const caption = typeof opts.caption === 'string' ? opts.caption.trim() : '';
  const text = caption ? { ...opts.text, caption } : { ...opts.text, caption: '' };
  const list = decorList(style);
  if (caption && !hasCaptionSlot(list)) list.push(defaultCaptionSlot(opts.background || style.background));
  return { style, text, decor: recolor(list, opts.palette) };
}

// Mapa afín del tamaño del collage para esta escena y qué decoración se mueve con las fotos (los textos se miden con ctx,
// igual que al dibujarlos). Con collageScale 0 (o ausente) es la identidad y no mide nada.
function sceneGeometry(ctx, scene, photos, opts) {
  const none = { xf: IDENTITY, inside: new Set() };
  const t = opts.collageScale;
  const { width: W, height: H } = opts;
  if (!(isNum(t) && t > 0) || !(W > 0) || !(H > 0)) return none;
  const { style, text, decor } = scene;
  const shaped = isShapeStyle(style);
  const gap = isNum(opts.gap) ? opts.gap : 0;
  const cells = shaped
    ? layoutCells(style, W, H, { gap, count: Array.isArray(photos) ? photos.length : 0, featured: featuredSet(opts.featured) })
    : computeCells(style, W, H, { gap });
  const frames = decor.filter((d) => d.type === 'frame');
  const rects = [];
  cells.forEach((c, i) => {
    if (!(c.w > 0 && c.h > 0)) return;
    const rot = style.cells[i] && isNum(style.cells[i].rotate) ? style.cells[i].rotate : 0;
    rects.push(rotatedBounds(c, rot));
    for (const d of frames) {
      const r = frameRect(d, c);
      if (r) rects.push(rotatedBounds(r, rot, c.x + c.w / 2, c.y + c.h / 2));
    }
  });
  // Silueta (con sus islas) y recuadro de Canarias también se llevan por el mapa: cuentan como parte de las fotos.
  const shapeBoxes = shaped ? [shapeRect(style, W, H), shapeInsetRect(style, W, H)].filter((r) => r && r.w > 0 && r.h > 0) : [];
  for (const r of shapeBoxes) rects.push(r);
  const measured = decor.map((d) => {
    if (d.type === 'text') { const b = decorBox(ctx, d, W, H, text, opts.fonts); return b ? { rects: [b] } : null; }
    if (d.type === 'rule' && isNum(d.x) && isNum(d.y) && isNum(d.w) && d.w > 0) {
      return { rects: [{ x: d.x * W, y: d.y * H, w: d.w * W, h: Math.max(2, W * 0.002) }] };
    }
    if (d.type === 'perforations') {
      const band = perforationBand(d) * W;
      if (!(band > 0)) return null;
      return { rects: [...(d.side !== 'right' ? [{ x: 0, y: 0, w: band, h: H }] : []), ...(d.side !== 'left' ? [{ x: W - band, y: 0, w: band, h: H }] : [])] };
    }
    return null;
  });
  // Comprobación con lo que se dibuja de verdad (celdas y marcos llevados por el mapa, y luego girados): si algo se sale del
  // lienzo, el tamaño se reduce hasta que quepa.
  const fits = (xf) => {
    const actual = [];
    cells.forEach((c, i) => {
      if (!(c.w > 0 && c.h > 0)) return;
      const rot = style.cells[i] && isNum(style.cells[i].rotate) ? style.cells[i].rotate : 0;
      const m = mapRect(c, xf);
      actual.push(rotatedBounds(m, rot));
      for (const d of frames) {
        const r = frameRect(d, c);
        if (r) actual.push(rotatedBounds(mapRect(r, xf), rot, m.x + m.w / 2, m.y + m.h / 2));
      }
    });
    for (const r of shapeBoxes) actual.push(mapRect(r, xf));
    return actual.every((r) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= W + 0.5 && r.y + r.h <= H + 0.5);
  };
  const plan = planScene({ W, H, t, rects, decor: measured, uniform: shaped, fits });
  return { xf: plan.xf, inside: new Set([...plan.inside].map((i) => decor[i])) };
}

/** Mapa afín del tamaño del collage ({ sx, sy, tx, ty }; identidad con collageScale 0) para este estilo, fotos y opciones. */
export function collageTransformFor(ctx, base, photos, opts) {
  opts = opts || {};
  if (!(isNum(opts.collageScale) && opts.collageScale > 0)) return IDENTITY;
  return sceneGeometry(ctx, sceneDecor(base, opts), photos, opts).xf;
}

// part: 'all' (todo, sin filtro), 'content' (fondo, fotos y decoración) o
// 'markers' (solo marcadores de vista previa de las celdas vacías).
function drawLayer(ctx, base, photos, opts, part) {
  const { width: W, height: H } = opts;
  const style = styleAt(base, W, H); // disposición propia del formato (layouts), si la tiene
  const k = W / (isNum(opts.refWidth) && opts.refWidth > 0 ? opts.refWidth : REF_WIDTH);
  const bg = opts.background || style.background || '#1F1F1F';
  const radius = Number.isFinite(opts.radius) ? opts.radius : 0;
  const scene = sceneDecor(base, opts);
  const { text } = scene;
  const geo = sceneGeometry(ctx, scene, photos, opts);
  const xf = geo.xf, mapped = !isIdentity(xf);
  // La decoración que se superpone a las fotos se mueve con ellas; la demás queda donde está.
  const decor = mapped ? scene.decor.map((d) => (geo.inside.has(d) ? mapDecor(d, xf, W, H) : d)) : scene.decor;
  const frames = decor.filter((d) => d.type === 'frame');
  const content = part !== 'markers';
  const markers = part !== 'content' && !!opts.preview;

  ctx.save();
  if (content) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const bd = style.backdrop;
    const back = opts.backdropPhoto !== undefined ? opts.backdropPhoto : (Array.isArray(photos) ? photos[0] : null);
    if (bd && back && back.bitmap) drawBackdrop(ctx, back, W, H, (isNum(bd.blur) ? bd.blur : 0) * k, opts);
  }
  const shaped = isShapeStyle(style);
  const featured = shaped ? featuredSet(opts.featured) : null;
  const rawCells = shaped
    ? layoutCells(style, W, H, { gap: opts.gap, count: Array.isArray(photos) ? photos.length : 0, featured })
    : computeCells(style, W, H, { gap: opts.gap });
  const cells = scaledCells(rawCells, xf);
  const shapeBox = shaped ? mapRect(shapeRect(style, W, H), xf) : null;
  if (shaped) {
    ctx.save();
    silhouetteClip(ctx, style, shapeBox);
    // Islas sin pieza (2 a 11 fotos): tono de tierra, para que el país se lea entero.
    const bare = content ? uncoveredRings(style.shape.country, Array.isArray(photos) ? photos.length : 0) : [];
    if (bare.length) {
      const shape = COUNTRIES[style.shape.country];
      const rings = shapePath(shape, shapeBox);
      ctx.save();
      ctx.globalAlpha = LAND_ALPHA;
      ctx.fillStyle = decorColor(decor, bg);
      ctx.beginPath();
      for (const k of bare) {
        const r = rings[k];
        ctx.moveTo(r[0][0], r[0][1]);
        for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
    }
  }
  cells.forEach((cell, i) => {
    const photo = Array.isArray(photos) ? photos[i] : null;
    const filled = !!(photo && photo.bitmap);
    if (filled ? !content : !markers) return;
    const rot = style.cells[i] && Number.isFinite(style.cells[i].rotate) ? style.cells[i].rotate : 0;
    ctx.save();
    if (rot) {
      const cx = cell.x + cell.w / 2, cy = cell.y + cell.h / 2;
      ctx.translate(cx, cy); ctx.rotate((rot * Math.PI) / 180); ctx.translate(-cx, -cy);
    }
    if (filled || opts.preview) frames.forEach((d) => drawFrame(ctx, d, cell, rawCells[i], xf));
    let own = style.cells[i] && isNum(style.cells[i].radius) ? style.cells[i].radius * k : radius;
    if (shaped) own = Math.min(own, 0.25 * Math.min(cell.w, cell.h)); // con 100 piezas, esquinas proporcionadas
    roundedPath(ctx, cell, own);
    if (filled) {
      ctx.clip();
      drawPhoto(ctx, photo, cell);
      if (style.cells[i] && style.cells[i].fade) drawFade(ctx, cell, style.cells[i].fade, bg);
    } else {
      ctx.fillStyle = 'rgba(128,128,128,0.18)';
      ctx.fill();
    }
    ctx.restore();
  });
  if (shaped) ctx.restore();

  if (shaped && content) {
    const inset = mapRect(shapeInsetRect(style, W, H), xf);
    if (inset) {
      ctx.save();
      ctx.lineWidth = Math.max(1, 1.5 * k);
      ctx.strokeStyle = decorColor(decor, bg);
      ctx.strokeRect(inset.x, inset.y, inset.w, inset.h);
      ctx.restore();
    }
  }
  if (content) decor.forEach((d) => drawDecor(ctx, d, W, H, text, opts.fonts));
  if (shaped && markers && featured.size) {
    ctx.save();
    ctx.lineWidth = Math.max(3, W / 120);
    ctx.strokeStyle = ACENTO;
    featured.forEach((i) => {
      if (!cells[i]) return;
      const c = cells[i], lw = ctx.lineWidth / 2;
      roundedPath(ctx, { x: c.x + lw, y: c.y + lw, w: c.w - 2 * lw, h: c.h - 2 * lw }, Math.min(radius, 0.25 * Math.min(c.w, c.h)));
      ctx.stroke();
    });
    ctx.restore();
  }
  // Foto seleccionada (opts.selected = índice de celda): borde de acento solo en la vista previa, nunca se exporta.
  const sel = opts.selected;
  if (markers && Number.isInteger(sel) && cells[sel] && Array.isArray(photos) && photos[sel] && photos[sel].bitmap) {
    const c = cells[sel];
    const rot = style.cells[sel] && Number.isFinite(style.cells[sel].rotate) ? style.cells[sel].rotate : 0;
    ctx.save();
    if (rot) {
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      ctx.translate(cx, cy); ctx.rotate((rot * Math.PI) / 180); ctx.translate(-cx, -cy);
    }
    ctx.lineWidth = Math.max(3, W / 90);
    ctx.strokeStyle = ACENTO;
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = ctx.lineWidth * 1.5;
    const lw = ctx.lineWidth / 2;
    let own = style.cells[sel] && isNum(style.cells[sel].radius) ? style.cells[sel].radius * k : radius;
    if (shaped) own = Math.min(own, 0.25 * Math.min(c.w, c.h));
    roundedPath(ctx, { x: c.x + lw, y: c.y + lw, w: c.w - 2 * lw, h: c.h - 2 * lw }, Math.max(0, own - lw));
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// Sellos encima de todo el contenido: sin filtro y con su propia opacidad. Lo malformado se ignora.
function drawOverlays(ctx, overlays, W, H) {
  if (!Array.isArray(overlays)) return;
  for (const o of overlays) {
    if (!o || !o.bitmap || !(o.width > 0) || !(o.height > 0) || !isNum(o.x) || !isNum(o.y) || !(isNum(o.scale) && o.scale > 0)) continue;
    const r = overlayRect(o, W, H);
    ctx.save();
    ctx.globalAlpha = isNum(o.opacity) ? Math.min(1, Math.max(0, o.opacity)) : 1;
    ctx.drawImage(o.bitmap, r.x, r.y, r.w, r.h);
    ctx.restore();
  }
}
const hasOverlays = (opts) => Array.isArray(opts.overlays) && opts.overlays.length > 0;

export function renderCollage(ctx, style, photos, opts) {
  opts = opts || {};
  const { id, intensity } = normalizeFilter(opts.filter);
  const css = filterCss(id, intensity);
  if (css === 'none') {
    if (!hasOverlays(opts)) { drawLayer(ctx, style, photos, opts, 'all'); return; }
    drawLayer(ctx, style, photos, opts, 'content');
    drawOverlays(ctx, opts.overlays, opts.width, opts.height);
    if (opts.preview) drawLayer(ctx, style, photos, opts, 'markers');
    return;
  }

  let layer = null;
  try {
    layer = (opts.createCanvas || defaultCreateCanvas)(opts.width, opts.height);
  } catch { layer = null; }
  const lctx = layer && layer.getContext && layer.getContext('2d');
  if (!lctx) { // sin lienzo intermedio: mejor el collage sin filtro que ninguno
    if (!hasOverlays(opts)) { drawLayer(ctx, style, photos, opts, 'all'); return; }
    drawLayer(ctx, style, photos, opts, 'content');
    drawOverlays(ctx, opts.overlays, opts.width, opts.height);
    if (opts.preview) drawLayer(ctx, style, photos, opts, 'markers');
    return;
  }

  drawLayer(lctx, style, photos, opts, 'content');
  ctx.save();
  ctx.filter = css;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  drawOverlays(ctx, opts.overlays, opts.width, opts.height);
  if (opts.preview) drawLayer(ctx, style, photos, opts, 'markers');
  layer.width = 0; // libera la memoria del lienzo intermedio cuanto antes
}
