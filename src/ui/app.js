// Cableado del DOM: cuatro pasos (Estilo, Fotos, Ajustes, Exportar).
import { BUILTIN_STYLES } from '../styles/builtin.js';
import { createPackStore, syncPacks, installedStyles, splitInstalled, INDEX_PATH } from '../core/packs.js';
import { panoramaSize, sliceRects } from '../core/carousel.js';
import { loadPhoto, downscaleSize, photoLoadSide, mapShrinkPlan, runShrinkPass, shouldReschedule, shrinkBitmap, storedPhotoSide, decodeStored } from '../core/photos.js';
import { layoutCells, isShapeStyle, styleCapacity, pieceCount } from '../core/mosaic.js';
import {
  createProjectStore, serializeState, restoreState, storageErrorMessage, newProjectId, newPhotoId, MAX_PHOTO_SIDE, THUMB_SIDE,
  ProjectStoreError, createSaveQueue, releaseWhenSaved, hasWorkToSave, createAutosaver, createPersistRequester, projectAfterDelete, decodeProjectPhotos, decodeProjectOverlays,
} from '../core/projects.js';
import { readPhotoDate } from '../core/exifdate.js';
import {
  MAX_OVERLAYS, MSG_MAX_OVERLAYS, OVERLAY_MAX_SIDE, loadOverlay, newOverlay, addOverlay, moveOverlay, scaleOverlay,
  setOverlayOpacity, removeOverlay, hitOverlay,
} from '../core/overlays.js';
import { renderCollage, releaseBackdrop, clearBackdropCache, collageTransformFor } from './render.js';
import { scaledCells, IDENTITY } from '../core/zoomfit.js';
import { ensureFonts } from './fonts.js';
import { FONTS, isFontId, fontFamily, fontLoadSpec } from '../core/fonts.js';
import { dominantColors, suggestPalette, mergePixels } from '../core/palette.js';
import { samplePhoto, forgetSamples, retainSamples } from './sample.js';
import { fitCover, normalizeRotate } from '../core/fit.js';
import {
  LONG_PRESS_MS, FEATURE_PRESS_MS, FEATURE_MOVE_PX, hitCell, swapPhotos, movePhoto, setPhotoView, applyPinch, pinchRotate,
  panDeltaForDrag, clientToCanvas, exceedsTolerance, angleDelta, ROTATE_DEADZONE_DEG,
} from './gestures.js';
import { setupPwa } from './pwa.js';
import { VIEW_FIT, clampViewport, toCollagePoint, viewMatrix, zoomPanView, panView, isDoubleTap } from './view.js';
import { FILTERS } from '../core/filters.js';
import { FRAMES, frameLayout } from '../core/frames.js';
import {
  exportSize, exportFileName, exportAndShare, exportAndSave, exportCarouselAndShare, exportCarouselAndSave,
  renderFramed, paintFramed, paintFramedStrip, carouselStripSize,
  exportErrorMessage, ExportError, GENERIC_ERROR,
} from './export.js';
import {
  STEPS, FORMATS, BACKGROUNDS, createState, canAdvance, advance, back, goTo,
  addPhotos, takePhoto, setStyle, setFormat, setOption, setText, setFont,
  formatSize, leftOutIndices, leftOutMessage, setFilter, setExportFrame,
  ALL_STYLES, COLLAGE_STYLES, CAROUSEL_LIST, SLIDE_COUNTS, setMode, setSlides, setCarouselStyle, carouselStylesFor,
  setAutoPalette, setPalette, effectiveBackground, effectivePalette, setCaption, captionText,
  applySmartCrop, undoSmartCrop, splitBackdrop, setBackdropPhoto,
  selectPhoto, setPhotoRotation, straightenPhoto, resetPhotoView, setCollageScale,
  toggleFeatured, shufflePhotos, slotSummary, slotLabel, overflowPreview, overflowMessage, smartCropProgress, PHOTOS_HINT, swapInMap, MAX_FEATURED, MSG_MAX_FEATURED,
} from './steps.js';
import { detectFocus } from './faces.js';

// Estilos de packs descargables ya instalados (solo datos validados). Las listas de collage y de carrusel
// añaden los instalados a los incluidos; la búsqueda por id usa todos.
let installed = { collage: [], carousel: [] };
const collageStyles = () => [...COLLAGE_STYLES, ...installed.collage];
const carouselList = () => [...CAROUSEL_LIST, ...installed.carousel];
const allStyles = () => [...ALL_STYLES, ...installed.collage, ...installed.carousel];
const isInstalledId = (id) => installed.collage.some((s) => s.id === id) || installed.carousel.some((s) => s.id === id);
let styleTab = 'incluidos'; // 'incluidos' | 'nuevos' en el paso Estilo
let newStylesCount = 0;     // estilos añadidos en la última sincronización (aviso discreto)
const REF_WIDTH = 1080; // gap y esquinas se expresan sobre un lienzo de 1080 px de ancho
let state = createState(BUILTIN_STYLES);
let loadError = '';
let frame = 0;

const $ = (sel) => document.querySelector(sel);
const stage = $('#stage');

const ICONS = {
  photos: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10.5" r="1.5"/><path d="M4 17l5-4.5 3.5 3L15 13l5 4.5"/>',
  style: '<rect x="4" y="4" width="7" height="9" rx="1.5"/><rect x="13" y="4" width="7" height="5" rx="1.5"/><rect x="13" y="11" width="7" height="9" rx="1.5"/><rect x="4" y="15" width="7" height="5" rx="1.5"/>',
  adjust: '<path d="M5 8h14M5 16h14"/><circle cx="9" cy="8" r="2.2"/><circle cx="15" cy="16" r="2.2"/>',
  export: '<path d="M12 15V4m0 0L8 8m4-4l4 4"/><path d="M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const icon = (name, cls = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${cls}">${ICONS[name]}</svg>`;
const STEP_ICONS = ['style', 'photos', 'adjust', 'export'];

const el = (tag, attrs = {}, html = '') => {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  e.innerHTML = html;
  return e;
};
const styleById = (id) => { const all = allStyles(); return all.find((s) => s.id === id) || all[0]; };
const isCarousel = () => state.mode === 'carrusel';
// ¿El estilo actual es un mapa (Colombia, España)? Ahí las piezas salen del número de fotos (core/mosaic.js).
const mapStyle = () => !isCarousel() && isShapeStyle(styleById(state.styleId));
// Índices (dentro de las fotos de las celdas) de las fotos destacadas.
function featuredIdx(cellPhotos) {
  const out = new Set();
  const f = state.featured;
  if (f && f.size) cellPhotos.forEach((p, i) => { if (p && f.has(p.id)) out.add(i); });
  return out;
}
// Ancho de referencia de gap y esquinas: una lámina (1080 px); la franja mide slides veces eso.
const refWidth = () => REF_WIDTH * (isCarousel() ? state.slides : 1);
// Formato del lienzo que se dibuja: la franja entera en carrusel ("12:5" para 3 láminas 4:5).
const canvasFormat = () => (isCarousel() ? `${state.slides * 4}:5` : state.format);

// Libera la memoria de los bitmaps de fotos que se descartan (quitar, reemplazar, vaciar).
function releasePhotos(photos) {
  (photos || []).forEach((p) => { if (p && p.bitmap && p.bitmap.close) p.bitmap.close(); });
}
// Los sellos se cierran como las fotos; si hay un guardado pendiente aún pueden hacer falta para codificarlos.
function releaseOverlays(list) { releasePhotos(list); }
function leftOutNotice() {
  const msg = leftOutMessage(leftOutIndices(state, allStyles()));
  return msg ? el('p', { class: 'warn', role: 'status' }, msg) : null;
}

/* ---------- Fotos de relleno para las vistas previas ---------- */
const TONES = [['#8C857A', '#5F5B55'], ['#C9BFAF', '#9A8F7E'], ['#4A4C52', '#2F3035'], ['#B2704F', '#7E4A33'], ['#D8D1C4', '#A79F90'], ['#6E6A63', '#45433F']];
const placeholders = TONES.map(([a, b], i) => {
  const c = document.createElement('canvas');
  c.width = 240; c.height = 320;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 240, 320);
  grad.addColorStop(0, a); grad.addColorStop(1, b);
  g.fillStyle = grad; g.fillRect(0, 0, 240, 320);
  return { id: `ph${i}`, bitmap: c, width: 240, height: 320 };
});
function withPlaceholders(photos, count) {
  const out = photos.slice(0, count);
  for (let i = out.length; i < count; i++) out.push(placeholders[i % placeholders.length]);
  return out;
}

/* ---------- Dibujo ---------- */
// Tamaño lógico del collage en este lienzo. En Ampliar el lienzo es la pantalla y el collage se dibuja con la matriz de vista
// en un espacio lógico propio (canvas._col); en el resto es el lienzo entero.
const dims = (c) => (c._col ? c._col : { w: c.width, h: c.height });
function drawOpts(canvas) {
  const { w: W, h: H } = dims(canvas);
  const k = W / refWidth();
  return {
    width: W, height: H,
    gap: state.gap * k, radius: state.radius * k, refWidth: refWidth(), collageScale: state.collageScale,
    background: effectiveBackground(state) || undefined,
    palette: effectivePalette(state) || undefined,
    filter: state.filter, text: state.text, fonts: state.fonts,
    caption: isCarousel() ? '' : captionText(state, allStyles()),
    overlays: state.overlays,
  };
}
// Letras incluidas que el collage actual puede usar: las elegidas y las de los textos del estilo.
function fontsInUse() {
  const ids = [state.fonts && state.fonts.title, state.fonts && state.fonts.subtitle];
  const style = styleById(state.styleId);
  const lists = [style && style.decor, ...Object.values((style && style.layouts) || {}).map((l) => l && l.decor)];
  for (const list of lists) for (const d of (Array.isArray(list) ? list : [])) if (d && d.type === 'text') ids.push(d.font);
  return ids.filter(isFontId);
}
// Si alguna letra aún no ha cargado, la pide y repinta la vista previa al terminar (sin bucles).
let fontWait = null;
function repaintWhenFontsLoad() {
  const ids = fontsInUse();
  if (!ids.length || fontWait === ids.join()) return;
  fontWait = ids.join();
  ensureFonts(ids).then(() => { schedulePreview(false); });
}
// Tamaño de la vista previa dentro de Ajustes (la de Ampliar la dimensiona sizeExpanded).
function sizePreview(c) {
  if (isCarousel()) sizeCanvas(c, Math.min(window.innerWidth - 48, 640), Math.round(window.innerHeight * 0.36), canvasFormat());
  else sizeCanvas(c, 340, Math.round(window.innerHeight * 0.36), state.format);
}
function sizeCanvas(canvas, cssMaxW, cssMaxH, format) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { width, height } = formatSize(format, 1000);
  const k = Math.min(cssMaxW / width, cssMaxH / height);
  canvas.width = Math.round(width * k * dpr);
  canvas.height = Math.round(height * k * dpr);
  canvas.style.width = `${Math.round(width * k)}px`;
  canvas.style.height = `${Math.round(height * k)}px`;
}
// Estilos con foto de fondo: el reparto entre fondo y celdas se calcula aquí (con 'chosen' la foto elegida
// no ocupa celda). pad=true rellena con fotos de muestra (miniaturas de estilos y filtros).
function paint(canvas, style, photos, extra = {}) {
  const { pad, ...rest } = extra;
  const ctx = canvas.getContext('2d');
  const sp = splitBackdrop(style, photos, state.backdropPhotoId);
  let cells = sp.cells, backdrop = sp.backdrop;
  if (pad) {
    cells = withPlaceholders(cells, pieceCount(style, cells.length));
    if (style.backdrop && !backdrop) backdrop = placeholders[1];
  }
  const featured = isShapeStyle(style) ? featuredIdx(cells) : undefined;
  // Las miniaturas (estilos y filtros) enseñan el estilo tal cual, sin el Tamaño del collage.
  renderCollage(ctx, style, cells, { ...drawOpts(canvas), ...(pad ? { collageScale: 0 } : {}), backdropPhoto: backdrop, featured, ...rest });
}
// Celdas en píxeles del estilo actual en un lienzo W x H (en los mapas, las piezas para las fotos de ahora).
// Gestos, arrastre, encuadre por foto y corte inteligente usan esta misma lista.
function currentCells(W, H) {
  const style = styleById(state.styleId);
  const k = W / refWidth();
  const sp = splitBackdrop(style, state.photos, state.backdropPhotoId);
  return layoutCells(style, W, H, { gap: state.gap * k, count: sp.cells.length, featured: featuredIdx(sp.cells) });
}
// Índice en state.photos de la foto de cada celda del estilo actual (la foto de fondo elegida no ocupa celda).
const cellPhotoIdx = () => splitBackdrop(styleById(state.styleId), state.photos, state.backdropPhotoId).indices;
// Mapa afín del Tamaño con el que se dibuja ahora el collage de este lienzo (la misma cuenta que renderCollage; identidad con
// Tamaño en 0). Durante un gesto se calcula una sola vez, al empezar: no cambia mientras se mueve o gira una foto.
let gestureXf = null; // { canvas, xf }
function sceneXf(canvas) {
  if (!(state.collageScale > 0)) return IDENTITY;
  if (gestureXf && gestureXf.canvas === canvas) return gestureXf.xf;
  return collageTransformFor(canvas.getContext('2d'), styleById(state.styleId), state.photos, drawOpts(canvas));
}
// Celda de la foto seleccionada (panel Giro), o -1 si no hay o ya no está en una celda.
function selectedCell() {
  const id = state.selectedPhotoId;
  if (id == null) return -1;
  const pi = state.photos.findIndex((p) => p.id === id);
  return pi < 0 ? -1 : cellPhotoIdx().indexOf(pi);
}
// refreshTiles=false cuando solo cambia el filtro: las miniaturas no dependen de él.
function schedulePreview(refreshTiles = true) {
  if (refreshTiles && document.querySelector('.ftile')) scheduleTiles();
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const c = $('#preview');
    if (c) {
      repaintWhenFontsLoad();
      if (expanded) { paintExpanded(c); return; }
      paint(c, styleById(state.styleId), state.photos, { preview: true, selected: selectedCell() });
      drawSeams(c);
      if (dragOverlay) drawDragOverlay(c);
    }
  });
}

/* ---------- Líneas de corte (solo vista previa, nunca se exportan) ---------- */
// Se dibujan DESPUÉS de renderCollage, así que el filtro no las toca ni salen en el PNG.
function drawSeams(canvas, { numbers = true } = {}) {
  if (!isCarousel()) return;
  const ctx = canvas.getContext('2d');
  const { w: W, h: H } = dims(canvas);
  const rects = sliceRects(state.slides, W, H);
  const unit = Math.max(1, H / 150);
  ctx.save();
  ctx.setLineDash([5 * unit, 4 * unit]);
  rects.slice(1).forEach((r) => {
    ctx.beginPath(); ctx.moveTo(r.x, 0); ctx.lineTo(r.x, H);
    ctx.lineWidth = 3.2 * unit; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
    ctx.lineWidth = 1.4 * unit; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.stroke();
  });
  ctx.setLineDash([]);
  if (numbers) {
    const rad = 9 * unit;
    ctx.font = `600 ${Math.round(11 * unit)}px ${"'Inter', system-ui, sans-serif"}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    rects.forEach((r, i) => {
      const cx = r.x + rad + 5 * unit, cy = rad + 5 * unit;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30,31,34,0.82)'; ctx.fill();
      ctx.fillStyle = '#EFEBE4'; ctx.fillText(String(i + 1), cx, cy + unit * 0.5);
    });
  }
  ctx.restore();
}

/* ---------- Gestos del paso 3 ---------- */
let dragOverlay = null; // { from, to, x, y } en píxeles de lienzo mientras se arrastra para intercambiar
let gestureTimer = 0;

// Celdas tal como se ven en la vista previa (con el Tamaño aplicado): para saber qué foto está bajo el dedo, moverla, girarla
// y para el arrastre. Son las mismas que dibuja renderCollage, así que los gestos de cada foto no necesitan más cuentas.
function previewCells(canvas) {
  const { w, h } = dims(canvas);
  return scaledCells(currentCells(w, h), sceneXf(canvas));
}
function drawDragOverlay(canvas) {
  const ctx = canvas.getContext('2d');
  const cells = previewCells(canvas);
  const { from, to, x, y } = dragOverlay;
  const cw = dims(canvas).w;
  const zoom = expanded && viewState && viewState.zoom > 1 ? viewState.zoom : 1; // el fantasma se ve del mismo tamaño en pantalla
  const lw = Math.max(2, cw / 140) / zoom;
  const r = Math.max(0, state.radius * (cw / refWidth()));
  const path = (c) => { ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, Math.min(r, c.w / 2, c.h / 2)); };
  ctx.save();
  if (cells[from]) { path(cells[from]); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill(); }
  if (to >= 0 && to !== from && cells[to]) {
    path(cells[to]);
    ctx.fillStyle = 'rgba(200,100,60,0.32)'; ctx.fill();
    ctx.lineWidth = lw * 1.5; ctx.strokeStyle = '#E08A62'; ctx.stroke();
  }
  const photo = state.photos[cellPhotoIdx()[from]];
  if (photo && photo.bitmap) {
    const w = (cw * 0.26) / zoom, h = w * 1.2;
    const gx = x - w / 2, gy = y - h / 2;
    ctx.globalAlpha = 0.92;
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = lw * 5; ctx.shadowOffsetY = lw * 2;
    ctx.beginPath(); ctx.roundRect(gx, gy, w, h, r); ctx.fillStyle = '#EFEBE4'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.save();
    ctx.beginPath(); ctx.roundRect(gx + lw, gy + lw, w - 2 * lw, h - 2 * lw, Math.max(0, r - lw)); ctx.clip();
    const sr = fitCover(photo.width, photo.height, { w, h }, photo.view);
    ctx.drawImage(photo.bitmap, sr.sx, sr.sy, sr.sw, sr.sh, gx + lw, gy + lw, w - 2 * lw, h - 2 * lw);
    ctx.restore();
  }
  ctx.restore();
}

/* ---------- Ampliar: editar a pantalla completa ---------- */
// La vista (zoom y desplazamiento) es solo de interfaz: no se guarda y no toca el collage. El lienzo ocupa la pantalla y el
// collage se dibuja dentro con la matriz de vista; los gestos reciben los toques ya convertidos a coordenadas del collage.
let expanded = null; // { overlay, wrap, panelNext } mientras está abierto
let viewState = VIEW_FIT;
let lastTap = null; // último toque corto sobre el fondo (doble toque = ver todo)
const screenSize = (c) => ({ w: c.width, h: c.height });
function sizeExpanded(c, holder) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2); // tope: 2x la pantalla, para no gastar memoria
  const cssW = Math.max(1, holder.clientWidth), cssH = Math.max(1, holder.clientHeight);
  c.style.width = `${cssW}px`; c.style.height = `${cssH}px`;
  c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr);
  const { width, height } = formatSize(isCarousel() ? canvasFormat() : state.format, 1000);
  const m = 10 * dpr;
  const k = Math.min((c.width - 2 * m) / width, (c.height - 2 * m) / height);
  c._col = { w: Math.round(width * k), h: Math.round(height * k) };
  viewState = clampViewport(viewState, screenSize(c), c._col);
}
function paintExpanded(c) {
  const ctx = c.getContext('2d');
  const S = screenSize(c), C = dims(c);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#16171A';
  ctx.fillRect(0, 0, S.w, S.h);
  ctx.save();
  ctx.setTransform(...viewMatrix(viewState, S, C));
  ctx.beginPath(); ctx.rect(0, 0, C.w, C.h); ctx.clip();
  paint(c, styleById(state.styleId), state.photos, { preview: true, selected: selectedCell() });
  drawSeams(c);
  if (dragOverlay) drawDragOverlay(c);
  ctx.restore();
}
function openExpanded() {
  const c = $('#preview');
  if (expanded || !c || state.step !== 3) return;
  const overlay = el('section', { class: 'expand', role: 'dialog', 'aria-label': 'Editar a pantalla completa' });
  const done = el('button', { type: 'button', class: 'btn btn-primary expand-done', id: 'btn-expand-done' }, 'Listo');
  done.addEventListener('click', () => closeExpanded());
  const bar = el('div', { class: 'expand-bar' });
  const fitBtn = el('button', { type: 'button', class: 'btn btn-quiet expand-fit', id: 'btn-expand-fit' }, 'Ver todo');
  fitBtn.addEventListener('click', () => {
    viewState = VIEW_FIT; lastTap = null;
    const cv = $('#preview');
    if (cv && expanded) paintExpanded(cv);
  });
  bar.append(el('p', { class: 'expand-hint' }, 'Pellizca en el fondo para acercar. «Ver todo» vuelve a la vista completa.'), fitBtn, done);
  const holder = el('div', { class: 'expand-holder' });
  const dock = el('div', { class: 'expand-dock' });
  const panel = $('#photo-panel');
  expanded = { overlay, wrap: c.parentNode, panelNext: panel ? panel.nextSibling : null, holder };
  if (panel) dock.append(panel);
  overlay.append(bar, holder, dock);
  document.body.append(overlay);
  holder.append(c);
  viewState = VIEW_FIT; lastTap = null; gestureXf = null;
  sizeExpanded(c, holder);
  history.pushState({ ampliar: true }, '');
  schedulePreview(false);
  done.focus({ preventScroll: true });
}
function closeExpanded(fromPop = false) {
  if (!expanded) return;
  const e = expanded;
  expanded = null;
  const c = $('#preview');
  const panel = $('#photo-panel');
  if (c) { delete c._col; sizePreview(c); e.wrap.append(c); }
  if (panel) { if (e.panelNext && e.panelNext.parentNode === stage) stage.insertBefore(panel, e.panelNext); else stage.append(panel); }
  e.overlay.remove();
  viewState = VIEW_FIT; lastTap = null; gestureXf = null;
  if (!fromPop && history.state && history.state.ampliar) history.back();
  schedulePreview(false);
}
window.addEventListener('popstate', () => closeExpanded(true)); // el botón Atrás cierra Ampliar sin salir de la app
document.addEventListener('keydown', (e) => { if (expanded && e.key === 'Escape') closeExpanded(); });
window.addEventListener('resize', () => {
  const c = $('#preview');
  if (!expanded || !c) return;
  sizeExpanded(c, expanded.holder);
  schedulePreview(false);
});

function attachGestures(canvas) {
  canvas.style.touchAction = 'none';
  const pointers = new Map(); // id -> { x, y, cx, cy } (lienzo y cliente)
  let g = { mode: 'idle', cell: -1 };
  // x, y: coordenadas del collage (deshace la vista de Ampliar antes que nada); sx, sy: de pantalla (para la propia vista).
  const pos = (e) => {
    const s = clientToCanvas(canvas.getBoundingClientRect(), canvas.width, canvas.height, e.clientX, e.clientY);
    const c = expanded ? toCollagePoint(viewState, screenSize(canvas), dims(canvas), s.x, s.y) : s;
    return { x: c.x, y: c.y, sx: s.x, sy: s.y, cx: e.clientX, cy: e.clientY };
  };
  const reset = () => {
    gestureXf = null;
    clearTimeout(gestureTimer); gestureTimer = 0;
    const wasDrag = g.mode === 'drag';
    g = { mode: 'idle', cell: -1 };
    pointers.clear();
    if (wasDrag || dragOverlay) { dragOverlay = null; schedulePreview(); }
  };
  const two = () => [...pointers.values()].slice(0, 2);
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const scr = (q) => ({ x: q.sx, y: q.sy });
  const ovPad = () => 10 * Math.max(1, dims(canvas).w / 340); // margen táctil de los sellos pequeños
  const ovHit = (p) => hitOverlay(state.overlays, p.x, p.y, dims(canvas).w, dims(canvas).h, ovPad());
  const setView = (view) => { state = { ...state, photos: setPhotoView(state.photos, cellPhotoIdx()[g.cell], view) }; schedulePreview(); };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = pos(e);
    if (pointers.size === 0) {
      gestureXf = { canvas, xf: sceneXf(canvas) };
      // Un toque que empieza sobre un sello (el de más arriba primero) mueve o escala ese sello; fuera de ellos, todo sigue igual.
      const oi = ovHit(p);
      if (oi >= 0) {
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, p);
        g = { mode: 'ov', cell: -1, ovId: state.overlays[oi].id, last: p };
        return;
      }
      const idx = hitCell(previewCells(canvas), p.x, p.y);
      if (idx < 0 || idx >= cellPhotoIdx().length) { // celda vacía o fuera: nada que mover; un toque quita la selección
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, p);
        g = { mode: 'void', cell: -1, startCx: p.cx, startCy: p.cy, lastS: scr(p), viewMoved: false };
        return;
      }
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, p);
      const onMap = mapStyle();
      g = { mode: 'pending', cell: idx, startCx: p.cx, startCy: p.cy, last: p };
      gestureTimer = setTimeout(() => {
        gestureTimer = 0;
        if (g.mode !== 'pending' || !canvas.isConnected) return;
        if (onMap) { // mapas: soltar ahora destaca la foto; moverse más de 10 px la arrastra
          g.mode = 'hold';
          if (navigator.vibrate) navigator.vibrate(12);
          return;
        }
        g.mode = 'drag';
        dragOverlay = { from: g.cell, to: g.cell, x: g.last.x, y: g.last.y };
        if (navigator.vibrate) navigator.vibrate(12);
        schedulePreview();
      }, onMap ? FEATURE_PRESS_MS : LONG_PRESS_MS);
    } else if (pointers.size === 1 && g.mode === 'void' && expanded) {
      // Dos dedos que empiezan fuera de las fotos: cambian la vista (zoom y desplazamiento), nunca el collage.
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, p);
      const [a, b] = two();
      g.mode = 'viewpinch'; g.viewMoved = true; g.lastDist = dist(scr(a), scr(b)); g.lastMid = mid(scr(a), scr(b));
    } else if (pointers.size === 1 && g.mode === 'ov') {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, p);
      const [a, b] = two();
      g.mode = 'ovpinch'; g.lastDist = dist(a, b); g.lastMid = mid(a, b);
    } else if (pointers.size === 1 && (g.mode === 'pending' || g.mode === 'pan')) {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, p);
      clearTimeout(gestureTimer); gestureTimer = 0;
      const [a, b] = two();
      g.mode = 'pinch'; g.lastDist = dist(a, b); g.lastMid = mid(a, b);
      // Giro: se mide desde aquí y solo empieza pasada la zona muerta, para que un pellizco no tuerza la foto.
      g.startPair = [a, b]; g.lastPair = null;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const p = pos(e);
    pointers.set(e.pointerId, p);
    if (g.mode === 'ov') {
      state = moveOverlay(state, g.ovId, (p.x - g.last.x) / dims(canvas).w, (p.y - g.last.y) / dims(canvas).h);
      g.last = p;
      schedulePreview(false);
      return;
    }
    if (g.mode === 'void') {
      if (expanded && pointers.size === 1 && (g.viewMoved || exceedsTolerance(g.startCx, g.startCy, p.cx, p.cy))) {
        g.viewMoved = true; // un dedo sobre el fondo desplaza la vista
        viewState = panView(viewState, screenSize(canvas), dims(canvas), p.sx - g.lastS.x, p.sy - g.lastS.y);
        g.lastS = scr(p);
        schedulePreview(false);
      }
      return;
    }
    if (g.mode === 'viewpinch') {
      const [a, b] = two();
      const m = mid(scr(a), scr(b)), dd = dist(scr(a), scr(b));
      const ratio = g.lastDist > 0 && dd > 0 ? dd / g.lastDist : 1;
      viewState = zoomPanView(viewState, screenSize(canvas), dims(canvas), ratio, g.lastMid, m);
      g.lastDist = dd; g.lastMid = m;
      schedulePreview(false);
      return;
    }
    if (g.mode === 'ovpinch') {
      const [a, b] = two();
      const m = mid(a, b), dd = dist(a, b);
      const ratio = g.lastDist > 0 && dd > 0 ? dd / g.lastDist : 1;
      state = moveOverlay(scaleOverlay(state, g.ovId, ratio), g.ovId, (m.x - g.lastMid.x) / dims(canvas).w, (m.y - g.lastMid.y) / dims(canvas).h);
      g.lastDist = dd; g.lastMid = m;
      schedulePreview(false);
      return;
    }
    const cells = previewCells(canvas);
    const photo = state.photos[cellPhotoIdx()[g.cell]];
    if (g.mode === 'pending') {
      g.last = p;
      if (exceedsTolerance(g.startCx, g.startCy, p.cx, p.cy)) {
        clearTimeout(gestureTimer); gestureTimer = 0;
        g.mode = 'pan';
      }
      return;
    }
    if (g.mode === 'hold') {
      g.last = p;
      if (exceedsTolerance(g.startCx, g.startCy, p.cx, p.cy, FEATURE_MOVE_PX)) {
        g.mode = 'drag';
        dragOverlay = { from: g.cell, to: hitCell(cells, p.x, p.y), x: p.x, y: p.y };
        schedulePreview();
      }
      return;
    }
    if (g.mode === 'drag') {
      g.last = p;
      dragOverlay = { from: g.cell, to: hitCell(cells, p.x, p.y), x: p.x, y: p.y };
      schedulePreview();
    } else if (g.mode === 'pan' && photo && cells[g.cell]) {
      const d = panDeltaForDrag(photo.width, photo.height, cells[g.cell], photo.view, p.x - g.last.x, p.y - g.last.y);
      g.last = p;
      setView(applyPinch(photo.view, 1, d));
    } else if (g.mode === 'pinch' && photo && cells[g.cell]) {
      const [a, b] = two();
      const m = mid(a, b), dd = dist(a, b), cell = cells[g.cell];
      const ratio = g.lastDist > 0 && dd > 0 ? dd / g.lastDist : 1;
      const anchor = { x: (m.x - cell.x) / cell.w, y: (m.y - cell.y) / cell.h };
      // Pasada la zona muerta, el giro se cuenta desde el inicio del gesto: la foto sigue a los dedos sin desfase.
      if (!g.lastPair && g.startPair && Math.abs(angleDelta(g.startPair[0], g.startPair[1], a, b)) >= ROTATE_DEADZONE_DEG) {
        g.rotated = true; g.lastPair = g.startPair;
      }
      const turn = g.lastPair ? angleDelta(g.lastPair[0], g.lastPair[1], a, b) : 0;
      if (g.lastPair) g.lastPair = [a, b];
      const zoomed = pinchRotate(photo.width, photo.height, cell, photo.view, ratio, turn, anchor);
      const d = panDeltaForDrag(photo.width, photo.height, cell, zoomed, m.x - g.lastMid.x, m.y - g.lastMid.y);
      g.lastDist = dd; g.lastMid = m;
      setView(applyPinch(zoomed, 1, d));
      if (turn) syncPhotoPanel();
    }
  });
  const finish = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (g.mode === 'void') {
      const moved = g.viewMoved || exceedsTolerance(g.startCx, g.startCy, e.clientX, e.clientY);
      reset();
      if (!moved) {
        const cur = { t: performance.now(), x: e.clientX, y: e.clientY };
        if (expanded && isDoubleTap(lastTap, cur)) { // doble toque en el fondo: vuelve a ver el collage entero
          lastTap = null;
          viewState = VIEW_FIT;
          schedulePreview(false);
        } else {
          lastTap = cur;
          setSelection(null);
        }
      }
    } else if (g.mode === 'viewpinch') {
      if (pointers.size === 1) { g.mode = 'void'; g.lastS = scr([...pointers.values()][0]); g.viewMoved = true; }
      else reset();
    } else if (g.mode === 'pending') {
      // Toque corto sin moverse (antes de la pulsación larga): selecciona la foto para el panel Giro.
      const photo = state.photos[cellPhotoIdx()[g.cell]];
      reset();
      if (photo) setSelection(photo.id);
    } else if (g.mode === 'ovpinch' && pointers.size === 1) {
      g.mode = 'ov'; g.last = [...pointers.values()][0];
    } else if (g.mode === 'ov' || g.mode === 'ovpinch') {
      if (pointers.size === 0) reset();
    } else if (g.mode === 'hold') {
      const photo = state.photos[cellPhotoIdx()[g.cell]];
      reset();
      if (photo) toggleFeaturedFromPreview(photo.id);
    } else if (g.mode === 'drag') {
      const to = dragOverlay ? dragOverlay.to : -1;
      const from = g.cell;
      if (to >= 0 && to !== from) {
        const map = cellPhotoIdx();
        if (mapStyle() && to < map.length) state = swapInMap(state, map[from], map[to]);
        else {
          const photos = to < map.length ? swapPhotos(state.photos, map[from], map[to]) : movePhoto(state.photos, map[from], state.photos.length);
          state = { ...state, photos };
        }
      }
      reset();
    } else if (g.mode === 'pinch' && pointers.size === 1) {
      // Tras girar con dos dedos, la foto queda seleccionada para ver y afinar su ángulo.
      const photo = g.rotated ? state.photos[cellPhotoIdx()[g.cell]] : null;
      g.mode = 'pan'; g.last = [...pointers.values()][0]; g.startPair = null; g.lastPair = null; g.rotated = false;
      if (photo) setSelection(photo.id);
    } else if (pointers.size === 0) {
      reset();
    }
  };
  canvas.addEventListener('wheel', (e) => { // ordenador: la rueda acerca o aleja la vista en Ampliar
    if (!expanded) return;
    e.preventDefault();
    const s = clientToCanvas(canvas.getBoundingClientRect(), canvas.width, canvas.height, e.clientX, e.clientY);
    viewState = zoomPanView(viewState, screenSize(canvas), dims(canvas), Math.exp(-e.deltaY * 0.0015), s, s);
    schedulePreview(false);
  }, { passive: false });
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', reset);
  canvas.addEventListener('lostpointercapture', (e) => {
    if (pointers.has(e.pointerId)) reset(); // se perdió sin pointerup: abandonar sin intercambiar
  });
}

/* ---------- Panel de la foto seleccionada: Giro, Enderezar, Restablecer ---------- */
const degText = (d) => `${Math.round(d)}°`;
const selectedPhoto = () => (selectedCell() >= 0 ? state.photos.find((p) => p.id === state.selectedPhotoId) : null);
function setSelection(id) {
  const next = selectPhoto(state, id);
  if (next === state) return;
  state = next;
  renderPhotoPanel();
  schedulePreview(false);
}
function photoPanel() {
  const photo = selectedPhoto();
  const g = el('div', { class: 'group photo-panel', id: 'photo-panel' });
  if (!photo) {
    g.hidden = true;
    return g;
  }
  const rot = normalizeRotate(photo.view && photo.view.rotate);
  g.innerHTML = `<label for="s-rotate">Giro<output id="o-rotate">${degText(rot)}</output></label>`;
  const r = el('input', { type: 'range', id: 's-rotate', min: -180, max: 180, step: 1, value: Math.round(rot), 'aria-label': 'Giro de la foto' });
  const id = photo.id;
  r.addEventListener('input', () => {
    state = setPhotoRotation(state, id, Number(r.value));
    $('#o-rotate').textContent = degText(Number(r.value));
    schedulePreview(false);
  });
  const row = el('div', { class: 'smart-row' });
  const flat = el('button', { type: 'button', class: 'btn btn-quiet', id: 'btn-straighten' }, 'Enderezar');
  const reset = el('button', { type: 'button', class: 'btn btn-ghost', id: 'btn-reset-view' }, 'Restablecer');
  flat.addEventListener('click', () => { state = straightenPhoto(state, id); syncPhotoPanel(); schedulePreview(false); });
  reset.addEventListener('click', () => { state = resetPhotoView(state, id); syncPhotoPanel(); schedulePreview(false); });
  row.append(flat, reset);
  g.append(r, row, el('p', { class: 'note' }, 'Gira con dos dedos sobre la foto o con este control. Toca fuera para terminar.'));
  return g;
}
function renderPhotoPanel() {
  const old = $('#photo-panel');
  if (old) old.replaceWith(photoPanel());
}
// Solo el valor (sin rehacer el panel): durante un gesto o tras Enderezar o Restablecer.
function syncPhotoPanel() {
  const photo = selectedPhoto();
  const r = $('#s-rotate'), o = $('#o-rotate');
  if (!photo || !r || !o) return;
  const rot = normalizeRotate(photo.view && photo.view.rotate);
  r.value = String(Math.round(rot));
  o.textContent = degText(rot);
}

// Destacar desde la vista previa (pulsación larga en un mapa). Con 10 ya destacadas, aviso y nada más.
function featuredNote() {
  const n = state.featured ? state.featured.size : 0;
  return n
    ? `${n === 1 ? '1 foto destacada' : `${n} fotos destacadas`} (máximo ${MAX_FEATURED}). Mantén pulsada una foto para quitarla o destacar otra.`
    : 'Mantén pulsada una foto para destacarla: ocupa una pieza más grande. Arrastra para cambiarla de sitio.';
}
function toggleFeaturedFromPreview(id) {
  const next = toggleFeatured(state, id);
  const msg = $('#featured-msg');
  if (next === state) {
    if (msg) msg.textContent = MSG_MAX_FEATURED;
    notify(MSG_MAX_FEATURED);
    return;
  }
  state = next;
  if (msg) msg.textContent = featuredNote();
  if (navigator.vibrate) navigator.vibrate(12);
  schedulePreview();
}

/* ---------- Fotos más pequeñas en los mapas ---------- */
// Al usar un mapa con más de 24 fotos, las que se abrieron grandes (antes de elegirlo) se reducen al tamaño de mapa
// de su posición (core/photos.js), de una en una y sin bloquear. El bitmap grande se cierra cuando ningún guardado
// lo necesita y su JPEG guardado en caché se olvida: el proyecto guardará la versión pequeña.
let shrinking = null; // promesa de la reducción en curso (exportar y el corte inteligente la esperan)
const shrinkFailed = new Set(); // ids cuya reducción falló: se saltan en las pasadas siguientes (se vacía al cambiar de proyecto)
const shrinkPending = () => mapShrinkPlan(true, state.photos).filter((x) => !shrinkFailed.has(x.id));
function shrinkForMapSoon() {
  if (shrinking || !mapStyle() || !shrinkPending().length) return;
  // Solo se reprograma si la pasada avanzó: así un fallo persistente no la repite sin fin.
  shrinking = shrinkForMap().catch(() => ({ done: 0, cancelled: false })).finally(() => { shrinking = null; });
  shrinking.then((r) => { if (shouldReschedule(r)) shrinkForMapSoon(); });
}
async function shrinkForMap() {
  const token = workToken;
  const total = shrinkPending().length;
  const started = Date.now();
  let done = 0, told = false;
  const cancelled = () => token !== workToken || !mapStyle();
  const shrinkOne = async (next) => {
    const p = state.photos[next.index];
    let small = null;
    try { small = p && p.bitmap ? await shrinkBitmap(p.bitmap, Math.max(next.w, next.h)) : null; } catch { small = null; }
    if (!small) return 'failed';
    const cur = state.photos.find((x) => x.id === next.id);
    if (token !== workToken || !cur || cur.bitmap !== p.bitmap) { small.bitmap.close?.(); return 'skip'; }
    const old = cur.bitmap;
    state = { ...state, photos: state.photos.map((x) => (x.id === next.id ? { ...x, ...small } : x)) };
    blobCache.delete(next.id);
    releaseWhenSaved(saveQueue, () => { old.close?.(); blobCache.delete(next.id); });
    done++;
    if (Date.now() - started > 700) { told = true; notify(`Preparando las fotos para el mapa… ${done} de ${total}`); }
    return 'ok';
  };
  await runShrinkPass({ getPlan: shrinkPending, failed: shrinkFailed, shrinkOne, cancelled });
  if (told) notify('Fotos listas para el mapa');
  if (token === workToken && state.step === 3) schedulePreview();
  return { done, cancelled: token !== workToken };
}

/* ---------- Navegación ---------- */
function go(next) {
  const leavingAdjust = state.step === 3 && next.step !== 3 && next.photos.length > 0;
  state = next;
  renderChrome();
  renderStep();
  stage.scrollTop = 0;
  shrinkForMapSoon();
  // Guardado automático al salir de Ajustes: no bloquea y, si falla, avisa sin perder nada.
  if (leavingAdjust) saveProject(state).catch((e) => notify(storageErrorMessage(e), 'error'));
}
function renderChrome() {
  document.body.classList.toggle('in-projects', inProjects);
  $('#btn-projects').textContent = inProjects ? 'Volver' : 'Mis collages';
  if (inProjects) {
    $('#step-count').textContent = 'Guardados en este móvil';
    $('#step-name').textContent = 'Mis collages';
    return;
  }
  $('#step-count').textContent = `Paso ${state.step} de 4`;
  $('#step-name').textContent = STEPS[state.step - 1];
  $('#btn-back').style.display = state.step > 1 ? '' : 'none';
  const next = $('#btn-next');
  next.style.display = state.step === 4 ? 'none' : '';
  next.disabled = !canAdvance(state);
  $('#btn-next-label').textContent = state.step === 3 ? 'Terminar' : 'Continuar';
  const tabs = $('#tabs');
  tabs.innerHTML = '';
  STEPS.forEach((name, i) => {
    const li = el('li');
    const b = el('button', { type: 'button', 'data-step': i + 1 }, `${icon(STEP_ICONS[i])}<span>${name}</span>`);
    if (state.step === i + 1) b.setAttribute('aria-current', 'step');
    if (i > 1 && state.photos.length === 0) b.disabled = true;
    li.append(b);
    tabs.append(li);
  });
}
$('#btn-next').addEventListener('click', () => go(advance(state)));
$('#btn-back').addEventListener('click', () => go(back(state)));
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-step]');
  if (b && !b.disabled) go(goTo(state, Number(b.dataset.step)));
});

// Paleta automática: se recalcula solo si cambió el conjunto de fotos.
let paletteKey = '';
function syncPalette() {
  if (!state.autoPalette) return;
  const key = state.photos.map((p) => p.id).join(',');
  if (key === paletteKey && state.palette) return;
  paletteKey = key;
  retainSamples(state.photos.map((p) => p.id));
  const colors = dominantColors(mergePixels(state.photos.map(samplePhoto)), 5);
  state = setPalette(state, suggestPalette(colors));
}
function renderStep() {
  if (inProjects) return;
  syncPalette();
  clearTimeout(gestureTimer); gestureTimer = 0; dragOverlay = null;
  if (expanded) closeExpanded();
  stage.innerHTML = '';
  [stepEstilo, stepFotos, stepAjustes, stepExportar][state.step - 1]();
}

/* ---------- Paso 2: Fotos ---------- */
function thumbCanvas(photo) {
  const c = document.createElement('canvas');
  c.width = 200; c.height = 200;
  const g = c.getContext('2d');
  const s = Math.min(photo.width, photo.height);
  g.drawImage(photo.bitmap, (photo.width - s) / 2, (photo.height - s) / 2, s, s, 0, 0, 200, 200);
  return c;
}
function slotCounter() {
  const sum = slotSummary(state, allStyles());
  return el('p', { class: `slots${sum.full ? ' full' : sum.count > sum.capacity ? ' over' : ''}`, role: 'status', 'aria-live': 'polite' }, slotLabel(sum));
}
function stepFotos() {
  const n = state.photos.length;
  stage.append(slotCounter());
  stage.append(el('p', { class: 'lead' }, 'Elige las fotos de tu collage. Se quedan en tu móvil: no se suben a ningún sitio.'));
  const label = el('label', { class: 'dropzone' }, `${icon('plus')}<strong>${n ? 'Añadir más fotos' : 'Elegir fotos'}</strong><small>${PHOTOS_HINT}</small>`);
  const input = el('input', { type: 'file', accept: 'image/*', multiple: '', class: 'visually-hidden', id: 'file-input' });
  label.append(input);
  stage.append(label);
  input.addEventListener('change', async () => {
    const files = [...input.files];
    input.value = '';
    if (!files.length) return;
    label.querySelector('strong').textContent = 'Cargando fotos…';
    const loaded = [];
    const failed = [];
    const onMap = mapStyle();
    const total = state.photos.length + files.length; // más de 24 solo caben en un mapa: ya a tamaño de mapa
    for (const f of files) {
      if (files.length > 1) label.querySelector('strong').textContent = `Cargando fotos… ${loaded.length + failed.length + 1} de ${files.length}`;
      try {
        // En los mapas (hasta 100 fotos), o con más de 24 fotos (solo caben en un mapa), se abren más pequeñas para
        // no agotar la memoria del móvil (core/photos.js).
        const p = await loadPhoto(f, photoLoadSide(onMap, state.photos.length + loaded.length, total));
        const date = await readPhotoDate(f).catch(() => null);
        loaded.push({ id: newPhotoId(), name: f.name, ...p, ...(date ? { date } : {}) });
      } catch {
        failed.push(f.name || 'sin nombre');
      }
    }
    loadError = failed.length
      ? `No se pudo abrir ${failed.length === 1 ? 'esta foto' : 'estas fotos'}: ${failed.join(', ')}. Prueba con otra imagen (JPG, PNG o WebP).`
      : '';
    go(addPhotos(state, loaded));
  });
  if (loadError) stage.append(el('div', { class: 'error', role: 'alert' }, loadError));

  if (n) {
    stage.append(el('div', { class: 'count-row' }, `<h2>Tu selección</h2><span>${n} ${n === 1 ? 'foto' : 'fotos'}</span>`));
    const ul = el('ul', { class: 'thumbs' });
    const outSet = new Set(leftOutIndices(state, allStyles()));
    state.photos.forEach((p, i) => {
      const li = el('li', { class: `thumb${outSet.has(i + 1) ? ' out' : ''}` });
      if (outSet.has(i + 1)) li.append(el('span', { class: 'out-tag' }, 'Fuera'));
      li.append(thumbCanvas(p));
      li.append(el('span', { class: 'num' }, String(i + 1)));
      const rm = el('button', { class: 'rm', type: 'button', 'aria-label': `Quitar foto ${i + 1}` }, `<span>${icon('close')}</span>`);
      rm.addEventListener('click', () => {
        const { state: next, removed } = takePhoto(state, p.id);
        releasePhotos(removed ? [removed] : []);
        if (removed) { releaseBackdrop(removed.id); shrinkFailed.delete(removed.id); }
        go(next);
      });
      li.append(rm);
      ul.append(li);
    });
    stage.append(ul);
    const notice = leftOutNotice();
    if (notice) stage.append(notice);
  }
}

/* ---------- Paso 1: Estilo ---------- */
function segmented(label, options, isOn, onPick, cls = '') {
  const seg = el('div', { class: `seg ${cls}`.trim(), role: 'group', 'aria-label': label });
  options.forEach(([value, text]) => {
    const b = el('button', { type: 'button', 'aria-pressed': String(isOn(value)) }, text);
    b.addEventListener('click', () => onPick(value));
    seg.append(b);
  });
  return seg;
}
// Texto de muestra en las miniaturas de estilo cuando aún no hay título: así se ve dónde va y con qué letra.
const SAMPLE_TEXT = { title: 'Nuestro viaje', subtitle: 'Verano de 2026' };
const sampleText = () => ({
  title: (state.text.title || '').trim() ? state.text.title : SAMPLE_TEXT.title,
  subtitle: (state.text.subtitle || '').trim() ? state.text.subtitle : SAMPLE_TEXT.subtitle,
});
// Letras de los textos de unos estilos (y las elegidas): las miniaturas se repintan una vez cuando cargan.
let cardFontsWait = '';
function whenCardFontsLoad(list) {
  const ids = new Set([state.fonts && state.fonts.title, state.fonts && state.fonts.subtitle]);
  for (const s of list) {
    for (const l of [s.decor, ...Object.values(s.layouts || {}).map((x) => x && x.decor)]) {
      for (const d of (Array.isArray(l) ? l : [])) if (d && d.type === 'text') ids.add(d.font);
    }
  }
  const want = [...ids].filter(isFontId);
  const missing = want.filter((id) => { try { return !document.fonts.check(fontLoadSpec(id)); } catch { return false; } });
  if (!missing.length || cardFontsWait === missing.join()) return;
  cardFontsWait = missing.join();
  ensureFonts(missing).then(() => { if (state.step === 1) { const top = stage.scrollTop; renderStep(); stage.scrollTop = top; } });
}
function styleCards(list, format, cardW, cardH) {
  whenCardFontsLoad(list);
  const ul = el('ul', { class: `styles${isCarousel() ? ' one-col' : ''}` });
  list.forEach((s) => {
    const li = el('li');
    const card = el('button', { type: 'button', class: 'style-card', 'aria-pressed': String(state.styleId === s.id) });
    const pv = el('div', { class: 'pv' });
    const c = document.createElement('canvas');
    sizeCanvas(c, cardW, cardH, format);
    paint(c, s, state.photos, { preview: false, pad: true, text: sampleText() });
    drawSeams(c, { numbers: false });
    pv.append(c);
    card.append(pv);
    let count = isShapeStyle(s) ? 'de 1 a 100 fotos' : `${s.cells.length} ${s.cells.length === 1 ? 'foto' : 'fotos'}`;
    if (s.backdrop && s.backdrop.source === 'chosen') count += ' y fondo'; // la foto de fondo no ocupa hueco
    card.append(el('div', { class: 'nm' }, `<b>${s.name}</b><i>${count}</i>`));
    card.addEventListener('click', () => go(isCarousel() ? setCarouselStyle(state, s.id, carouselList()) : setStyle(state, s.id, collageStyles())));
    li.append(card);
    ul.append(li);
  });
  return ul;
}
function styleTabs(list) {
  // Solo hay pestañas si hay estilos instalados para este modo.
  if (!list.length) { styleTab = 'incluidos'; return null; }
  const seg = segmented('Origen de los estilos', [['incluidos', 'Incluidos'], ['nuevos', 'Nuevos']],
    (v) => styleTab === v, (v) => { styleTab = v; if (v === 'nuevos') newStylesCount = 0; go(state); }, 'seg-2');
  seg.dataset.tabs = 'origen';
  return seg;
}
function emptyNuevos(text) { return el('p', { class: 'note', 'data-empty': 'nuevos' }, text); }
function stepEstilo() {
  stage.append(segmented('Tipo de collage', [['collage', 'Collage'], ['carrusel', 'Carrusel']],
    (v) => state.mode === v, (v) => go(setMode(state, v, collageStyles(), carouselList())), 'seg-2'));
  const mine = isCarousel() ? installed.carousel : installed.collage;
  const tabs = styleTabs(mine);
  if (newStylesCount > 0 && styleTab !== 'nuevos') {
    stage.append(el('p', { class: 'note new-styles', role: 'status', id: 'new-styles' },
      `${newStylesCount} ${newStylesCount === 1 ? 'estilo nuevo' : 'estilos nuevos'}`));
  }
  const onNuevos = !!tabs && styleTab === 'nuevos';
  if (!isCarousel()) {
    stage.append(el('p', { class: 'lead' }, 'Elige la forma del collage y el formato del lienzo.'));
    if (tabs) stage.append(tabs);
    stage.append(segmented('Formato', FORMATS.map((f) => [f, f]), (f) => state.format === f,
      (f) => go(setFormat(state, f, collageStyles()))));
    const list = (onNuevos ? installed.collage : COLLAGE_STYLES).filter((s) => s.formats.includes(state.format));
    if (list.length) stage.append(styleCards(list, state.format, 150, 148));
    else stage.append(emptyNuevos('No hay estilos nuevos para este formato.'));
  } else {
    stage.append(el('p', { class: 'lead' }, 'Un solo collage largo que se corta en láminas. En Instagram parece una imagen continua al deslizar.'));
    if (tabs) stage.append(tabs);
    stage.append(segmented('Número de láminas', SLIDE_COUNTS.map((n) => [n, `${n} láminas`]),
      (n) => state.slides === n, (n) => go(setSlides(state, n, carouselList()))));
    const { w, h } = panoramaSize(state.slides);
    stage.append(el('p', { class: 'note fixed-format' }, `Cada lámina es 4:5 (${w / state.slides} x ${h} px). Las líneas de puntos marcan los cortes.`));
    const maxW = Math.min(window.innerWidth - 48 - 20, 560);
    const list = carouselStylesFor(state.slides, onNuevos ? installed.carousel : CAROUSEL_LIST);
    if (list.length) stage.append(styleCards(list, canvasFormat(), maxW, 150));
    else stage.append(emptyNuevos(`No hay estilos nuevos de ${state.slides} láminas.`));
  }
  // Con fotos ya elegidas y un estilo con menos huecos: se avisa antes de seguir (no se pierde ninguna foto).
  const over = overflowMessage(overflowPreview(state, allStyles()));
  if (over) stage.append(el('p', { class: 'warn', role: 'status', id: 'overflow-preview' }, over));
  stage.append(el('p', { class: 'note next-hint' }, 'Después eliges tus fotos.'));
}

/* ---------- Paso 3: Ajustes ---------- */
function slider(label, key, min, max, unit) {
  const g = el('div', { class: 'group' }, `<label for="s-${key}">${label}<output id="o-${key}">${state[key]} ${unit}</output></label>`);
  const r = el('input', { type: 'range', id: `s-${key}`, min, max, step: 1, value: state[key] });
  r.addEventListener('input', () => {
    state = setOption(state, key, Number(r.value));
    $(`#o-${key}`).textContent = `${state[key]} ${unit}`;
    schedulePreview();
  });
  g.append(r);
  return g;
}
// Tamaño del collage: de "Con margen" (como siempre) a "Sin margen" (el contenido llega al borde del lienzo).
function sizeGroup() {
  const pct = () => Math.round(state.collageScale * 100);
  const g = el('div', { class: 'group size-group' }, `<label for="s-size">Tamaño<output id="o-size">${pct()} %</output></label>`);
  const r = el('input', { type: 'range', id: 's-size', min: 0, max: 100, step: 1, value: pct(), 'aria-label': 'Tamaño del collage' });
  r.addEventListener('input', () => {
    state = setCollageScale(state, Number(r.value) / 100);
    $('#o-size').textContent = `${pct()} %`;
    schedulePreview(false);
  });
  const ends = el('div', { class: 'range-ends', 'aria-hidden': 'true' }, '<span>Con margen</span><span>Sin margen</span>');
  g.append(r, ends);
  return g;
}
function swatches() {
  const auto = state.autoPalette;
  const g = el('div', { class: 'group' }, '<div class="lbl">Color de fondo</div>');
  const row = el('div', { class: `swatches${auto ? ' is-off' : ''}` });
  const mk = (value, label, cls) => {
    const b = el('button', { type: 'button', class: `swatch ${cls || ''}`, 'aria-label': label, 'aria-pressed': String(!auto && state.background === value) });
    if (value) b.style.background = value;
    if (auto) b.disabled = true;
    b.addEventListener('click', () => {
      state = setOption(state, 'background', value);
      row.querySelectorAll('.swatch').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      schedulePreview();
    });
    row.append(b);
  };
  mk(null, 'Fondo del estilo', 'auto');
  BACKGROUNDS.forEach((c) => mk(c, `Fondo ${c}`));
  g.append(row);
  if (auto) g.append(el('p', { class: 'note' }, 'Con la paleta automática activa se usa el fondo propuesto. Tu color manual se conserva.'));
  return g;
}
function paletteGroup() {
  const g = el('div', { class: 'group palette' });
  const sw = el('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(state.autoPalette), id: 'auto-palette' },
    '<span class="switch-lbl">Paleta automática</span><span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>');
  sw.addEventListener('click', () => {
    state = setAutoPalette(state, !state.autoPalette);
    const top = stage.scrollTop;
    renderStep();
    stage.scrollTop = top;
  });
  g.append(sw, el('p', { class: 'note' }, 'Mira los colores de tus fotos y propone fondo, marco y texto a juego. Se calcula en tu móvil.'));
  const p = effectivePalette(state);
  if (p) {
    const view = el('ul', { class: 'pal-view', 'aria-label': 'Paleta propuesta' });
    [['Fondo', p.background], ['Marco', p.frame], ['Texto', p.text]].forEach(([name, c]) => {
      const li = el('li');
      const dot = el('span', { class: 'pal-dot' });
      dot.style.background = c;
      li.append(dot, el('span', { class: 'pal-name' }, `${name}<i>${c.toUpperCase()}</i>`));
      view.append(li);
    });
    g.append(view);
  }
  return g;
}
function textFields() {
  const g = el('div', { class: 'group' }, '<div class="lbl">Texto (opcional)</div>');
  [['title', 'Título'], ['subtitle', 'Subtítulo']].forEach(([slot, ph]) => {
    const i = el('input', { type: 'text', class: 'field', placeholder: ph, maxlength: 60, 'aria-label': ph, value: state.text[slot] });
    i.addEventListener('input', () => { state = setText(state, slot, i.value); schedulePreview(); });
    g.append(i);
  });
  g.append(el('p', { class: 'note' }, 'Se muestra solo en los estilos que tienen hueco para texto.'));
  return g;
}
function fontPicker(slot, label) {
  const g = el('div', { class: 'group font-picker', role: 'group', 'aria-label': label, 'data-font-slot': slot },
    `<div class="lbl">${label}</div>`);
  const grid = el('div', { class: 'font-grid' });
  const cur = state.fonts && state.fonts[slot] ? state.fonts[slot] : null;
  const mk = (id, text, cls) => {
    const b = el('button', { type: 'button', class: `font-opt ${cls || ''}`, 'data-font': id || '', 'aria-pressed': String(cur === id) }, text);
    if (id) b.style.fontFamily = fontFamily(id);
    b.addEventListener('click', () => {
      state = setFont(state, slot, id);
      grid.querySelectorAll('.font-opt').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      schedulePreview(false);
    });
    grid.append(b);
  };
  mk(null, 'La del estilo', 'font-opt-style');
  FONTS.forEach((f) => mk(f.id, f.label));
  g.append(grid);
  return g;
}
function fontPickers() {
  const g = el('div', { class: 'group-set' });
  g.append(fontPicker('title', 'Letra del título'), fontPicker('subtitle', 'Letra del subtítulo'));
  return g;
}
// Estilos con foto de fondo elegida: miniaturas para escoger cuál es (la elegida no ocupa celda).
function backdropPicker() {
  const style = styleById(state.styleId);
  if (!style.backdrop || style.backdrop.source !== 'chosen' || !state.photos.length) return null;
  const cur = splitBackdrop(style, state.photos, state.backdropPhotoId).backdrop;
  const g = el('div', { class: 'group backdrop-picker', role: 'group', 'aria-label': 'Foto de fondo' }, '<div class="lbl">Foto de fondo</div>');
  const row = el('div', { class: 'bd-row' });
  state.photos.forEach((p, i) => {
    const b = el('button', { type: 'button', class: 'bd-opt', 'data-photo': p.id, 'aria-label': `Foto ${i + 1} como fondo`, 'aria-pressed': String(!!cur && cur.id === p.id) });
    b.append(thumbCanvas(p));
    b.addEventListener('click', () => {
      state = setBackdropPhoto(state, p.id);
      const top = stage.scrollTop;
      renderStep();
      stage.scrollTop = top;
    });
    row.append(b);
  });
  g.append(row, el('p', { class: 'note' }, style.backdrop.blur > 0
    ? 'Esta foto se ve difuminada detrás del collage y no ocupa un hueco.'
    : 'Esta foto se ve detrás del collage y no ocupa un hueco.'));
  return g;
}
function captionGroup() {
  const on = state.caption.enabled;
  const g = el('div', { class: 'group' });
  const sw = el('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), id: 'caption-switch' },
    '<span class="switch-lbl">Fecha y lugar</span><span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>');
  sw.addEventListener('click', () => {
    state = setCaption(state, { enabled: !state.caption.enabled });
    const top = stage.scrollTop;
    renderStep();
    stage.scrollTop = top;
  });
  g.append(sw);
  if (on) {
    const i = el('input', { type: 'text', class: 'field', id: 'caption-place', placeholder: 'Lugar (opcional)', maxlength: 60, 'aria-label': 'Lugar', value: state.caption.place });
    i.addEventListener('input', () => { state = setCaption(state, { place: i.value }); schedulePreview(false); });
    g.append(i);
  }
  g.append(el('p', { class: 'note' }, 'Un pie con la fecha de tus fotos. El lugar lo escribes tú; la app no consulta nada en internet.'));
  return g;
}
// Fila de filtros: una miniatura viva del collage actual por filtro (a intensidad 1,
// para mostrar su carácter) y un deslizador con la intensidad aplicada de verdad.
let tilesTimer = 0;
let tileJob = 0;
function paintTiles() {
  const canvases = [...document.querySelectorAll('.ftile canvas')];
  const style = styleById(state.styleId);
  const job = ++tileJob;
  // Una miniatura por fotograma para no bloquear los gestos del lienzo grande.
  const next = (i) => {
    if (job !== tileJob || i >= canvases.length) return;
    const c = canvases[i];
    paint(c, style, state.photos, { filter: { id: c.dataset.filter, intensity: 1 }, preview: false, pad: true });
    requestAnimationFrame(() => next(i + 1));
  };
  requestAnimationFrame(() => next(0));
}
function scheduleTiles() {
  clearTimeout(tilesTimer);
  tilesTimer = setTimeout(paintTiles, 220);
}
function filterRow() {
  const g = el('div', { class: 'group' }, '<div class="lbl">Filtro</div>');
  const row = el('div', { class: 'ftiles', role: 'group', 'aria-label': 'Filtro' });
  const pct = () => Math.round(state.filter.intensity * 100);
  const range = el('input', { type: 'range', id: 's-filter', min: 0, max: 100, step: 1, value: pct(), 'aria-label': 'Intensidad del filtro' });
  const out = el('output', { id: 'o-filter' }, `${pct()} %`);
  const syncRange = () => {
    range.disabled = state.filter.id === 'ninguno';
    range.value = pct();
    out.textContent = `${pct()} %`;
  };
  FILTERS.forEach((f) => {
    const b = el('button', { type: 'button', class: 'ftile', 'aria-pressed': String(state.filter.id === f.id) });
    const box = el('span', { class: 'fpv' });
    const c = document.createElement('canvas');
    c.dataset.filter = f.id;
    sizeCanvas(c, 72, 72, canvasFormat());
    box.append(c);
    b.append(box, el('span', { class: 'fnm' }, f.name));
    b.addEventListener('click', () => {
      state = setFilter(state, f.id);
      row.querySelectorAll('.ftile').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      syncRange();
      schedulePreview(false);
    });
    row.append(b);
  });
  g.append(row);
  const ig = el('div', { class: 'group fgroup' });
  const lab = el('label', { for: 's-filter' }, 'Intensidad');
  lab.append(out);
  range.addEventListener('input', () => {
    state = setFilter(state, state.filter.id, Number(range.value) / 100);
    out.textContent = `${pct()} %`;
    schedulePreview(false);
  });
  ig.append(lab, range);
  syncRange();
  g.append(ig);
  scheduleTiles();
  return g;
}
// Corte inteligente: botón opcional (nunca automático). Detecta el foco de cada foto en el
// móvil y encuadra su celda sobre él; "Deshacer" devuelve las vistas anteriores.
// El corte inteligente encuadra según la proporción de cada celda, que el Tamaño puede cambiar algo: celdas ya escaladas.
function smartCropCells() {
  const { width, height } = formatSize(canvasFormat(), 1000);
  const cells = currentCells(width, height);
  if (!(state.collageScale > 0)) return cells;
  const c = document.createElement('canvas');
  c.width = 1; c.height = 1; // solo se mide texto: el tamaño real va en _col (dims() lo respeta)
  c._col = { w: width, h: height };
  return scaledCells(cells, sceneXf(c));
}
function smartCropGroup() {
  const g = el('div', { class: 'group smartcrop' }, '<div class="lbl">Encuadre</div>');
  const row = el('div', { class: 'smart-row' });
  const btn = el('button', { type: 'button', class: 'btn btn-quiet', id: 'btn-smartcrop' }, 'Corte inteligente');
  const undo = el('button', { type: 'button', class: 'btn btn-ghost', id: 'btn-smartcrop-undo' }, 'Deshacer');
  undo.hidden = !state.smartCropUndo;
  const msg = el('p', { class: 'note', id: 'smartcrop-msg', role: 'status', 'aria-live': 'polite' },
    'Encuadra cada foto en lo más importante: las personas si las detecta. Todo ocurre en tu móvil.');
  btn.addEventListener('click', async () => {
    btn.disabled = true; undo.disabled = true;
    msg.textContent = 'Buscando lo importante…';
    if (shrinking) await shrinking; // las fotos del mapa aún se están reduciendo: se usan ya las nuevas
    const ctx = { token: workToken, projectId: project.id, step: state.step };
    const cellIdx = cellPhotoIdx().slice(0, styleCapacity(styleById(state.styleId)));
    const snapshot = cellIdx.map((i) => state.photos[i]);
    const found = new Map();
    let k = 0;
    for (const p of snapshot) {
      k++;
      if (snapshot.length > 1) msg.textContent = smartCropProgress(k, snapshot.length);
      found.set(p.id, p.bitmap ? await detectFocus(p.bitmap) : null);
    }
    // Si mientras tanto se abrió otro proyecto o se cambió de paso, el resultado ya no es de esta pantalla.
    if (ctx.token !== workToken || ctx.projectId !== project.id || ctx.step !== state.step) return;
    const foci = state.photos.map((p) => found.get(p.id) || null);
    const geom = smartCropCells();
    const cellOfPhoto = []; // celda de cada foto (la foto de fondo elegida no tiene)
    cellPhotoIdx().forEach((pi, ci) => { if (geom[ci]) cellOfPhoto[pi] = geom[ci]; });
    const before = state;
    state = applySmartCrop(state, foci, cellOfPhoto);
    btn.disabled = false; undo.disabled = false;
    if (state === before) {
      msg.textContent = 'No encontré nada claro; dejé el encuadre como estaba.';
      return;
    }
    undo.hidden = false;
    const n = state.photos.filter((p, i) => foci[i]).length;
    msg.textContent = n === 1 ? 'Encuadré 1 foto.' : `Encuadré ${n} fotos.`;
    schedulePreview();
  });
  undo.addEventListener('click', () => {
    state = undoSmartCrop(state);
    undo.hidden = true;
    msg.textContent = 'Encuadre anterior restaurado.';
    schedulePreview();
  });
  row.append(btn, undo);
  g.append(row, msg);
  return g;
}
// Sellos: imágenes encima del collage (PNG con transparencia, marcas de agua, pegatinas). Hasta 3.
function overlaysGroup() {
  const g = el('div', { class: 'group overlays', id: 'overlays-group' }, '<div class="lbl">Imágenes encima</div>');
  const full = state.overlays.length >= MAX_OVERLAYS;
  const add = el('button', { type: 'button', class: 'btn btn-quiet ov-add', id: 'ov-add' }, full ? MSG_MAX_OVERLAYS : `${icon('plus')}<span>Añadir imagen encima</span>`);
  add.disabled = full;
  const input = el('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', id: 'ov-input', 'aria-label': 'Elegir imagen para poner encima' });
  add.addEventListener('click', () => input.click());
  const msg = el('p', { class: 'note', id: 'ov-msg', role: 'status', 'aria-live': 'polite' }, '');
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    add.disabled = true;
    msg.textContent = 'Cargando imagen…';
    const ctx = { token: workToken };
    try {
      const img = await loadOverlay(file, OVERLAY_MAX_SIDE);
      if (ctx.token !== workToken) { img.bitmap.close?.(); return; } // mientras tanto se abrió otro proyecto
      const scale = isCarousel() ? 0.3 / state.slides : 0.35;
      const r = addOverlay(state, newOverlay({ id: newPhotoId(), ...img }, { x: 0.5, y: 0.5, scale, opacity: 1 }));
      if (r.rejected) { img.bitmap.close?.(); msg.textContent = r.message; add.disabled = false; return; }
      state = r.state;
      const top = stage.scrollTop;
      renderStep();
      stage.scrollTop = top;
    } catch (e) {
      msg.textContent = 'No se pudo abrir esa imagen. Prueba con otra (PNG, WebP o JPG).';
      add.disabled = state.overlays.length >= MAX_OVERLAYS;
    }
  });
  g.append(add, input);
  if (state.overlays.length) {
    const ul = el('ul', { class: 'ov-list' });
    state.overlays.forEach((o, i) => {
      const li = el('li', { class: 'ov-item', 'data-overlay': o.id });
      const th = el('span', { class: 'ov-thumb' });
      const c = document.createElement('canvas');
      c.width = 96; c.height = 96;
      const gc = c.getContext('2d');
      const k = Math.min(96 / o.width, 96 / o.height);
      gc.drawImage(o.bitmap, (96 - o.width * k) / 2, (96 - o.height * k) / 2, o.width * k, o.height * k);
      th.append(c);
      const pct = () => Math.round(o.opacity * 100);
      const cur = () => state.overlays.find((x) => x.id === o.id) || o;
      const rid = `ov-op-${i}`;
      const lab = el('label', { for: rid }, 'Opacidad');
      const out = el('output', { id: `ov-out-${i}` }, `${pct()} %`);
      lab.append(out);
      const range = el('input', { type: 'range', id: rid, min: 10, max: 100, step: 1, value: pct() });
      range.addEventListener('input', () => {
        state = setOverlayOpacity(state, o.id, Number(range.value) / 100);
        out.textContent = `${Math.round(cur().opacity * 100)} %`;
        schedulePreview(false);
      });
      const rm = el('button', { type: 'button', class: 'btn btn-quiet ov-rm', 'aria-label': `Quitar imagen ${i + 1}` }, 'Quitar');
      rm.addEventListener('click', () => {
        const gone = cur();
        state = removeOverlay(state, o.id);
        releaseWhenSaved(saveQueue, () => releaseOverlays([gone])); // un guardado en curso aún puede necesitarla
        blobCache.delete(o.id);
        const top = stage.scrollTop;
        renderStep();
        stage.scrollTop = top;
      });
      const body = el('div', { class: 'ov-body' });
      body.append(lab, range);
      li.append(th, body, rm);
      ul.append(li);
    });
    g.append(ul);
    g.append(el('p', { class: 'note' }, 'Arrastra para moverla y pellizca para cambiar su tamaño'));
  } else {
    g.append(el('p', { class: 'note' }, 'Pon un sello, una marca o un PNG con fondo transparente encima del collage. No lo afecta el filtro.'));
  }
  g.append(msg);
  return g;
}
// Mapas: Mezclar y la ayuda de las destacadas.
function mapGroup() {
  if (!mapStyle()) return null;
  const g = el('div', { class: 'group map-group' }, '<div class="lbl">Mapa</div>');
  const btn = el('button', { type: 'button', class: 'btn btn-quiet', id: 'btn-shuffle' }, 'Mezclar');
  btn.addEventListener('click', () => { state = shufflePhotos(state, Math.random, allStyles()); shrinkForMapSoon(); schedulePreview(); });
  g.append(btn, el('p', { class: 'note', id: 'featured-msg', role: 'status', 'aria-live': 'polite' }, featuredNote()));
  return g;
}
function stepAjustes() {
  const wrap = el('div', { class: 'preview-wrap' });
  const c = el('canvas', { id: 'preview', 'aria-label': 'Vista previa del collage' });
  sizePreview(c);
  attachGestures(c);
  wrap.append(c);
  stage.append(wrap);
  const ex = el('button', { type: 'button', class: 'btn btn-quiet btn-expand', id: 'btn-expand' }, 'Ampliar para editar');
  ex.addEventListener('click', openExpanded);
  stage.append(ex);
  if (isCarousel()) stage.append(el('p', { class: 'note strip-note' }, 'Vista de toda la franja. Las líneas de corte y los números solo se ven aquí.'));
  stage.append(photoPanel());
  const mg = mapGroup();
  if (mg) stage.append(mg);
  stage.append(smartCropGroup());
  stage.append(slider('Espacio entre fotos', 'gap', 0, 40, 'px'));
  stage.append(slider('Esquinas', 'radius', 0, 48, 'px'));
  stage.append(sizeGroup());
  stage.append(paletteGroup());
  stage.append(swatches());
  const bd = backdropPicker();
  if (bd) stage.append(bd);
  stage.append(textFields());
  stage.append(fontPickers());
  if (!isCarousel()) stage.append(captionGroup());
  stage.append(overlaysGroup());
  stage.append(filterRow());
  const notice = leftOutNotice();
  if (notice) stage.append(notice);
  schedulePreview();
}

/* ---------- Paso 4: Exportar ---------- */
// Vista previa del paso Exportar: con el marco elegido (la de Ajustes nunca lleva marco).
function paintExportPreview(c) {
  const style = styleById(state.styleId);
  const inner = (cv) => paint(cv, style, state.photos, { preview: false });
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  if (isCarousel()) paintFramedStrip(c, state.exportFrame, state.slides, inner);
  else paintFramed(c, state.exportFrame, inner);
  drawSeams(c);
}
// Dibujito de cada marco: lienzo pequeño con sus capas y un interior gris.
function frameThumb(id) {
  const c = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = 30, h = 38;
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  c.style.width = `${w}px`; c.style.height = `${h}px`;
  const g = c.getContext('2d');
  const { inner, layers } = frameLayout(id, c.width, c.height);
  g.fillStyle = '#3A3C42'; g.fillRect(0, 0, c.width, c.height);
  for (const l of layers) { g.fillStyle = l.color; g.fillRect(l.x, l.y, l.w, l.h); }
  const grad = g.createLinearGradient(inner.x, inner.y, inner.x + inner.w, inner.y + inner.h);
  grad.addColorStop(0, '#8A8F99'); grad.addColorStop(1, '#5C6068');
  g.fillStyle = grad; g.fillRect(inner.x, inner.y, inner.w, inner.h);
  return c;
}
function frameRow(preview) {
  const g = el('div', { class: 'group' }, '<div class="lbl">Marco</div>');
  const row = el('div', { class: 'frames', role: 'group', 'aria-label': 'Marco' });
  FRAMES.forEach((f) => {
    const b = el('button', { type: 'button', class: 'frame-tile', 'data-frame': f.id, 'aria-pressed': String(state.exportFrame === f.id) });
    const box = el('span', { class: 'fpv' });
    box.append(frameThumb(f.id));
    b.append(box, el('span', { class: 'fnm' }, f.label));
    b.addEventListener('click', () => {
      state = setExportFrame(state, f.id);
      row.querySelectorAll('.frame-tile').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      paintExportPreview(preview);
    });
    row.append(b);
  });
  g.append(row);
  return g;
}
function stepExportar() {
  const card = el('div', { class: 'export-card' });
  const c = document.createElement('canvas');
  if (isCarousel()) {
    c.className = 'strip';
    sizeCanvas(c, Math.min(window.innerWidth - 48, 640), Math.round(window.innerHeight * 0.26), canvasFormat());
  } else {
    sizeCanvas(c, 300, Math.round(window.innerHeight * 0.24), state.format);
  }
  paintExportPreview(c);
  card.append(c);
  card.append(frameRow(c));
  const hasPhotos = state.photos.length > 0;
  const share = el('button', { type: 'button', class: 'btn btn-primary', 'data-action': 'share' }, 'Compartir');
  const save = el('button', { type: 'button', class: 'btn btn-quiet', 'data-action': 'save' }, 'Guardar en el móvil');
  if (!hasPhotos) { share.disabled = true; save.disabled = true; }
  const keep = el('button', { type: 'button', class: 'btn btn-quiet', 'data-action': 'project' }, 'Guardar proyecto');
  if (!hasPhotos) keep.disabled = true;
  const actions = el('div', { class: 'export-actions' });
  actions.append(share, save, keep);
  card.append(actions);
  const note = isCarousel()
    ? `Se guardan ${state.slides} imágenes PNG de ${panoramaSize(state.slides).w / state.slides} x ${panoramaSize(state.slides).h} px, numeradas en orden. Súbelas a Instagram en ese orden como un solo carrusel.`
    : `Se guarda como PNG de ${exportSize(state.format).w} x ${exportSize(state.format).h} px.`;
  card.append(el('p', { class: 'note' }, note));
  card.append(el('p', { class: 'note note-small' }, 'Compartir abre el menú de tu móvil (Instagram, WhatsApp, etc.). Guardar deja el archivo en Descargas.'));
  const status = el('p', { class: 'note', role: 'status', 'aria-live': 'polite' }, '');
  card.append(status);
  const buttons = [share, save, keep];
  keep.addEventListener('click', () => saveProjectFromButton(buttons, keep, status));
  share.addEventListener('click', () => runExport('share', buttons, share, status));
  save.addEventListener('click', () => runExport('save', buttons, save, status));
  stage.append(card);
}

const BUTTON_LABELS = { share: 'Compartir', save: 'Guardar en el móvil' };

// Dibuja el collage (o toda la franja) a tamaño final en un lienzo nuevo, nunca el de la
// vista previa. En carrusel la franja se dibuja y filtra UNA vez y luego se corta.
async function runExport(action, buttons, pressed, status) {
  if (buttons.some((b) => b.disabled)) return;
  buttons.forEach((b) => { b.disabled = true; });
  pressed.textContent = 'Preparando…';
  status.textContent = '';
  status.style.color = '';
  const carousel = isCarousel();
  const slides = state.slides;
  let big = null;
  try {
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); // deja pintar el estado
    if (shrinking) await shrinking; // nunca se pinta con un bitmap que se está cambiando
    await ensureFonts(fontsInUse()); // nunca se exporta con la letra de reserva (con tope de tiempo)
    const { w, h } = carousel ? carouselStripSize(slides, state.exportFrame) : exportSize(state.format);
    const style = styleById(state.styleId);
    const inner = (cv) => paint(cv, style, state.photos, { preview: false });
    // Collage: el marco se dibuja en el lienzo final y el collage entra escalado en su interior (mismo tamaño de archivo).
    // Carrusel: la franja se pinta entera sin marco y cada lámina se enmarca al cortarla.
    big = carousel
      ? (() => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; if (!cv.getContext('2d')) throw new ExportError(GENERIC_ERROR); inner(cv); return cv; })()
      : renderFramed(state.exportFrame, w, h, inner);
    const name = exportFileName(new Date());
    let result;
    if (carousel) result = await (action === 'share' ? exportCarouselAndShare : exportCarouselAndSave)(big, slides, name, globalThis, { frame: state.exportFrame });
    else result = await (action === 'share' ? exportAndShare : exportAndSave)(big, name);
    const what = carousel ? 'carrusel' : 'collage';
    if (result === 'shared') status.textContent = `Listo, ${what} compartido`;
    else if (result === 'downloaded-after-share-error') status.textContent = 'No pude abrir el menú de compartir; guardé la imagen en Descargas.';
    else if (result === 'downloaded') {
      status.textContent = carousel ? `Listo, ${slides} imágenes guardadas en Descargas` : 'Listo, collage guardado en Descargas';
    }
  } catch (e) {
    status.textContent = exportErrorMessage(e);
    status.style.color = 'var(--acento)';
  } finally {
    if (big) { big.width = 0; big.height = 0; }
    buttons.forEach((b) => { b.disabled = state.photos.length === 0; });
    pressed.textContent = BUTTON_LABELS[action];
  }
}

/* ---------- Proyectos guardados ---------- */
const store = createProjectStore(typeof indexedDB !== 'undefined' ? indexedDB : null);
let project = { id: null, name: '' }; // proyecto abierto (null = aún sin guardar)
let blobCache = new Map();            // id de foto -> JPEG ya codificado (evita recodificar al guardar de nuevo)
const requestPersist = createPersistRequester(() => (typeof navigator !== 'undefined' ? navigator.storage : null));
const saveQueue = createSaveQueue();  // guardados y borrados de uno en uno, en orden
let inProjects = false;
let thumbUrls = [];
let toastTimer = 0;

const toBlob = (canvas, type, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new ProjectStoreError('No se pudo preparar la imagen para guardarla.', 'imagen'))), type, quality);
});
const dateLabel = (ms) => new Date(ms).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });

function notify(message, kind = 'info') {
  let t = $('#toast');
  if (!t) { t = el('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = message;
  t.className = `toast${kind === 'error' ? ' is-error' : ''} is-on`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), kind === 'error' ? 9000 : 3200);
}

// El sello se guarda como PNG (conserva la transparencia), con 1024 px de lado mayor como máximo.
async function overlayBlob(o) {
  const hit = blobCache.get(o.id);
  if (hit) return hit;
  const { w, h } = downscaleSize(o.width, o.height, OVERLAY_MAX_SIDE);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(o.bitmap, 0, 0, w, h);
  const blob = await toBlob(c, 'image/png');
  c.width = 0; c.height = 0;
  blobCache.set(o.id, blob);
  return blob;
}
async function photoBlob(photo) {
  const hit = blobCache.get(photo.id);
  if (hit) return hit;
  const { w, h } = downscaleSize(photo.width, photo.height, MAX_PHOTO_SIDE);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); // los PNG con transparencia no pueden ir a JPEG sin fondo
  g.drawImage(photo.bitmap, 0, 0, w, h);
  const blob = await toBlob(c, 'image/jpeg', 0.9);
  c.width = 0; c.height = 0;
  blobCache.set(photo.id, blob);
  return blob;
}
// Pinta desde `snap` (lo que se guarda), no desde el estado vivo: se cambia el global solo durante el dibujo síncrono.
function thumbBlob(snap) {
  const live = state;
  state = snap;
  const c = document.createElement('canvas');
  try {
    const { width, height } = formatSize(canvasFormat(), THUMB_SIDE);
    c.width = width; c.height = height;
    paint(c, styleById(snap.styleId), snap.photos, { preview: false });
  } finally { state = live; }
  return toBlob(c, 'image/png').finally(() => { c.width = 0; c.height = 0; });
}

// Guarda el proyecto abierto (o crea uno). Si falla, el estado en pantalla no se toca.
function saveProject(snap) {
  const owner = project.id; // el proyecto al que pertenece este guardado, fijado al encolarlo
  return saveQueue.save(owner, async () => {
    const id = project.id || newProjectId();
    const photos = [];
    for (const p of snap.photos) photos.push({ id: p.id, blob: await photoBlob(p) });
    const overlays = [];
    for (const o of snap.overlays || []) overlays.push({ id: o.id, blob: await overlayBlob(o) });
    const thumb = await thumbBlob(snap);
    const name = (snap.text.title || '').trim() || project.name || `Collage ${new Date().toLocaleDateString('es', { day: 'numeric', month: 'short' })}`;
    await store.put({ id, name, updatedAt: Date.now(), data: serializeState(snap), thumb, photos, overlays });
    project = { id, name };
    requestPersist();
  });
}

async function saveProjectFromButton(buttons, pressed, status) {
  if (buttons.some((b) => b.disabled)) return;
  buttons.forEach((b) => { b.disabled = true; });
  pressed.textContent = 'Guardando…';
  status.style.color = '';
  status.textContent = '';
  try {
    await saveProject(state);
    status.textContent = 'Proyecto guardado. Lo encuentras en Mis collages.';
  } catch (e) {
    status.textContent = storageErrorMessage(e);
    status.style.color = 'var(--acento)';
  } finally {
    buttons.forEach((b) => { b.disabled = state.photos.length === 0; });
    pressed.textContent = 'Guardar proyecto';
  }
}

// Guarda lo que hay en pantalla antes de cambiar de proyecto. false = falló: no se cambia nada.
async function flushCurrent() {
  if (!hasWorkToSave(state)) return true;
  try { await saveProject(state); return true; } catch (e) { notify(storageErrorMessage(e), 'error'); return false; }
}
let workToken = 0; // cambia cada vez que se descarta el trabajo en pantalla (otro proyecto, nuevo, borrado)
function dropCurrent() {
  workToken++;
  shrinkFailed.clear();
  forgetSamples(state.photos.map((p) => p.id));
  releasePhotos(state.photos);
  releaseOverlays(state.overlays);
  clearBackdropCache();
  blobCache = new Map();
  paletteKey = '';
}
function revokeThumbs() { thumbUrls.forEach((u) => URL.revokeObjectURL(u)); thumbUrls = []; }

function leaveProjects() {
  inProjects = false;
  revokeThumbs();
  renderChrome();
  renderStep();
  stage.scrollTop = 0;
}
async function showProjects() {
  if (inProjects) return;
  inProjects = true;
  renderChrome();
  await renderProjects();
}

async function renderProjects() {
  revokeThumbs();
  stage.innerHTML = '';
  stage.scrollTop = 0;
  const fresh = el('button', { type: 'button', class: 'btn btn-primary proj-new', id: 'proj-new' }, `${icon('plus')}<span>Nuevo collage</span>`);
  fresh.addEventListener('click', newCollage);
  stage.append(fresh);
  let list;
  try { list = await store.list(); } catch (e) {
    stage.append(el('div', { class: 'error', role: 'alert' }, storageErrorMessage(e)));
    return;
  }
  if (!inProjects) return;
  if (!list.length) {
    stage.append(el('p', { class: 'lead proj-empty' }, 'Aún no has guardado ningún collage. Los que guardes se quedan en este móvil y puedes abrirlos para cambiar el estilo, el filtro o el texto.'));
    return;
  }
  const ul = el('ul', { class: 'projs' });
  list.forEach((r) => ul.append(projectItem(r)));
  stage.append(ul);
}

function projectItem(r) {
  const li = el('li', { class: 'proj', 'data-id': r.id });
  const img = el('img', { class: 'proj-thumb', alt: `Miniatura de ${r.name}`, width: 72, height: 72 });
  if (r.thumb) { const u = URL.createObjectURL(r.thumb); thumbUrls.push(u); img.src = u; }
  const info = el('div', { class: 'proj-info' });
  const nm = el('b'); nm.textContent = r.name;
  const meta = el('span', {}, `${r.photoCount} ${r.photoCount === 1 ? 'foto' : 'fotos'}${r.mode === 'carrusel' ? ' · carrusel' : ''} · ${dateLabel(r.updatedAt)}`);
  info.append(nm, meta);
  const actions = el('div', { class: 'proj-actions' });
  const idle = () => {
    actions.innerHTML = '';
    const open = el('button', { type: 'button', class: 'btn btn-primary', 'data-action': 'open' }, 'Abrir');
    const dup = el('button', { type: 'button', class: 'btn btn-quiet', 'data-action': 'duplicate' }, 'Duplicar');
    const del = el('button', { type: 'button', class: 'btn btn-quiet', 'data-action': 'delete' }, 'Borrar');
    open.addEventListener('click', () => openProject(r.id, actions));
    dup.addEventListener('click', async () => {
      actions.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try { await store.duplicate(r.id, `${r.name} (copia)`); await renderProjects(); } catch (e) { notify(storageErrorMessage(e), 'error'); idle(); }
    });
    del.addEventListener('click', confirmDelete);
    actions.append(open, dup, del);
  };
  const confirmDelete = () => {
    actions.innerHTML = '';
    actions.append(el('p', { class: 'proj-ask', role: 'alert' }, '¿Borrar este collage y sus fotos guardadas? No se puede deshacer.'));
    const no = el('button', { type: 'button', class: 'btn btn-quiet', 'data-action': 'cancel' }, 'Cancelar');
    const yes = el('button', { type: 'button', class: 'btn btn-danger', 'data-action': 'confirm-delete' }, 'Borrar');
    no.addEventListener('click', idle);
    yes.addEventListener('click', async () => {
      yes.disabled = true; no.disabled = true;
      try {
        await saveQueue.remove(r.id, () => store.remove(r.id));
        const after = projectAfterDelete(project, r.id);
        project = after.project;
        // Era el proyecto abierto: se borra también lo que hay en pantalla para que nada lo reviva.
        if (after.resetWorking) { dropCurrent(); state = createState(BUILTIN_STYLES); loadError = ''; }
        await renderProjects();
      } catch (e) { notify(storageErrorMessage(e), 'error'); idle(); }
    });
    actions.append(no, yes);
  };
  idle();
  li.append(img, info, actions);
  return li;
}

async function openProject(id, actions) {
  actions.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  const reenable = () => actions.querySelectorAll('button').forEach((b) => { b.disabled = false; });
  if (!(await flushCurrent())) { reenable(); return; }
  let decoded = [];
  let decodedOv = [];
  try {
    const rec = await store.get(id);
    if (!rec) throw new ProjectStoreError('Ese collage ya no está guardado.', 'no-existe');
    const meta = new Map(((rec.data && Array.isArray(rec.data.photos)) ? rec.data.photos : []).filter((m) => m && m.id != null).map((m) => [m.id, m]));
    await packsReady; // los estilos instalados deben estar cargados para reconocer los de un pack (y los mapas)
    // Un mapa, o más de 24 fotos (solo caben en un mapa), se abre a tamaño de mapa y no a 2048 px (core/photos.js).
    const d = rec.data || {};
    const onMap = d.mode !== 'carrusel' && isShapeStyle(collageStyles().find((s) => s.id === d.styleId));
    const res = await decodeProjectPhotos(rec.photos, meta, (blob, i, count) => decodeStored(blob, storedPhotoSide(onMap, count, i)));
    decoded = res.photos;
    const ovRes = await decodeProjectOverlays(rec.overlays, (blob) => createImageBitmap(blob));
    decodedOv = ovRes.overlays;
    const next = restoreState(rec.data, decoded, collageStyles(), carouselList(), decodedOv);
    dropCurrent();
    styleTab = isInstalledId(next.styleId) ? 'nuevos' : 'incluidos';
    blobCache = new Map([...rec.photos, ...(rec.overlays || [])].map((ph) => [ph.id, ph.blob]));
    project = { id: rec.id, name: rec.name };
    state = next.photos.length ? next : { ...next, step: 2 };
    leaveProjects();
    if (ovRes.failed) notify(`No se pudo abrir ${ovRes.failed === 1 ? '1 imagen encima' : `${ovRes.failed} imágenes encima`} de este collage; el resto sí. Si lo guardas de nuevo, se perderá.`, 'error');
    if (res.failed) notify(`No se pudo abrir ${res.failed === 1 ? '1 foto' : `${res.failed} fotos`} de este collage; el resto sí. Si lo guardas de nuevo, esas fotos se perderán.`, 'error');
  } catch (e) {
    releasePhotos(decoded);
    releaseOverlays(decodedOv);
    notify(storageErrorMessage(e), 'error');
    reenable();
  }
}

async function newCollage() {
  if (!(await flushCurrent())) return;
  dropCurrent();
  state = createState(BUILTIN_STYLES);
  project = { id: null, name: '' };
  loadError = '';
  leaveProjects();
}

// Android puede cerrar la PWA en segundo plano: se guarda al ocultarla (misma cola y mismo id de proyecto).
const autosaver = createAutosaver((snap) => saveProject(snap));
const autosaveNow = () => { if (!inProjects || state.photos.length) autosaver.run(state); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autosaveNow(); });
window.addEventListener('pagehide', autosaveNow);
$('#btn-projects').addEventListener('click', () => (inProjects ? leaveProjects() : showProjects()));
// Los bitmaps se cierran al descargar la página, pero no antes de que termine un guardado que aún los necesita.
window.addEventListener('pagehide', (e) => { if (!e.persisted) { const photos = state.photos; const ovs = state.overlays; releaseWhenSaved(saveQueue, () => { releasePhotos(photos); releaseOverlays(ovs); }); } });

/* ---------- Arranque ---------- */
renderChrome();
renderStep();
if (document.fonts && document.fonts.load) {
  Promise.all([document.fonts.load("600 40px 'Fraunces'"), document.fonts.load("500 40px 'Inter'")])
    .then(() => { renderStep(); });
}

/* ---------- Packs de estilos ---------- */
// Los instalados se cargan al arrancar (también sin conexión); la sincronización va aparte, sin bloquear.
const packStore = createPackStore(typeof indexedDB !== 'undefined' ? indexedDB : null);
const loadInstalled = async () => { installed = splitInstalled(await installedStyles(packStore)); };
const packsReady = loadInstalled().catch(() => {});
async function syncInBackground() {
  if (typeof navigator === 'undefined' || !navigator.onLine) return;
  try {
    const indexUrl = new URL(INDEX_PATH, document.baseURI).href;
    const res = await syncPacks((u) => fetch(u, { cache: 'no-cache' }), packStore, indexUrl);
    if (!res.added.length) return;
    await loadInstalled();
    newStylesCount += res.added.length;
    if (state.step === 1) renderStep(); // el paso Estilo se redibuja con lo nuevo
  } catch { /* sin packs nuevos: la app sigue con lo que tiene */ }
}
packsReady.then(() => { if (state.step === 1) renderStep(); }).then(syncInBackground);

/* ---------- Instalación y modo sin conexión ---------- */
function showUpdate(message, apply) {
  let b = $('#update-notice');
  if (!b) { b = el('button', { id: 'update-notice', class: 'update-notice', type: 'button' }); document.body.append(b); }
  b.textContent = message;
  b.onclick = () => { b.disabled = true; apply(); };
}
setupPwa({ serviceWorker: typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined, showUpdate, reload: () => location.reload(),
  beforeReload: flushCurrent });
