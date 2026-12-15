// Cableado del DOM: cuatro pasos (Fotos, Estilo, Ajustes, Exportar).
import { BUILTIN_STYLES } from '../styles/builtin.js';
import { loadPhoto } from '../core/photos.js';
import { renderCollage } from './render.js';
import {
  STEPS, FORMATS, BACKGROUNDS, createState, canAdvance, advance, back, goTo,
  addPhotos, takePhoto, setStyle, setFormat, setOption, setText,
  formatSize, leftOutIndices, leftOutMessage,
} from './steps.js';

const STYLES = BUILTIN_STYLES;
const REF_WIDTH = 1080; // gap y esquinas se expresan sobre un lienzo de 1080 px de ancho
let state = createState(STYLES);
let nextId = 1;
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
const STEP_ICONS = ['photos', 'style', 'adjust', 'export'];

const el = (tag, attrs = {}, html = '') => {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  e.innerHTML = html;
  return e;
};
const styleById = (id) => STYLES.find((s) => s.id === id) || STYLES[0];

// Libera la memoria de los bitmaps de fotos que se descartan (quitar, reemplazar, vaciar).
function releasePhotos(photos) {
  (photos || []).forEach((p) => { if (p && p.bitmap && p.bitmap.close) p.bitmap.close(); });
}
function leftOutNotice() {
  const msg = leftOutMessage(leftOutIndices(state, STYLES));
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
function drawOpts(canvas) {
  const k = canvas.width / REF_WIDTH;
  return {
    width: canvas.width, height: canvas.height,
    gap: state.gap * k, radius: state.radius * k,
    background: state.background || undefined,
    filter: state.filter, text: state.text,
  };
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
function paint(canvas, style, photos, extra = {}) {
  const ctx = canvas.getContext('2d');
  renderCollage(ctx, style, photos, { ...drawOpts(canvas), ...extra });
}
function schedulePreview() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const c = $('#preview');
    if (c) paint(c, styleById(state.styleId), state.photos, { preview: true });
  });
}

/* ---------- Navegación ---------- */
function go(next) {
  state = next;
  renderChrome();
  renderStep();
  stage.scrollTop = 0;
}
function renderChrome() {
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
    if (i > 0 && state.photos.length === 0) b.disabled = true;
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

function renderStep() {
  stage.innerHTML = '';
  [stepFotos, stepEstilo, stepAjustes, stepExportar][state.step - 1]();
}

/* ---------- Paso 1: Fotos ---------- */
function thumbCanvas(photo) {
  const c = document.createElement('canvas');
  c.width = 200; c.height = 200;
  const g = c.getContext('2d');
  const s = Math.min(photo.width, photo.height);
  g.drawImage(photo.bitmap, (photo.width - s) / 2, (photo.height - s) / 2, s, s, 0, 0, 200, 200);
  return c;
}
function stepFotos() {
  const n = state.photos.length;
  stage.append(el('p', { class: 'lead' }, 'Elige las fotos de tu collage. Se quedan en tu móvil: no se suben a ningún sitio.'));
  const label = el('label', { class: 'dropzone' }, `${icon('plus')}<strong>${n ? 'Añadir más fotos' : 'Elegir fotos'}</strong><small>Puedes seleccionar varias a la vez</small>`);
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
    for (const f of files) {
      try {
        const p = await loadPhoto(f);
        loaded.push({ id: `p${nextId++}`, name: f.name, ...p });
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
    const outSet = new Set(leftOutIndices(state, STYLES));
    state.photos.forEach((p, i) => {
      const li = el('li', { class: `thumb${outSet.has(i + 1) ? ' out' : ''}` });
      if (outSet.has(i + 1)) li.append(el('span', { class: 'out-tag' }, 'Fuera'));
      li.append(thumbCanvas(p));
      li.append(el('span', { class: 'num' }, String(i + 1)));
      const rm = el('button', { class: 'rm', type: 'button', 'aria-label': `Quitar foto ${i + 1}` }, `<span>${icon('close')}</span>`);
      rm.addEventListener('click', () => {
        const { state: next, removed } = takePhoto(state, p.id);
        releasePhotos(removed ? [removed] : []);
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

/* ---------- Paso 2: Estilo ---------- */
function stepEstilo() {
  stage.append(el('p', { class: 'lead' }, 'Elige la forma del collage y el formato del lienzo.'));
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Formato' });
  FORMATS.forEach((f) => {
    const b = el('button', { type: 'button', 'aria-pressed': String(state.format === f) }, f);
    b.addEventListener('click', () => go(setFormat(state, f, STYLES)));
    seg.append(b);
  });
  stage.append(seg);

  const ul = el('ul', { class: 'styles' });
  STYLES.filter((s) => s.formats.includes(state.format)).forEach((s) => {
    const li = el('li');
    const card = el('button', { type: 'button', class: 'style-card', 'aria-pressed': String(state.styleId === s.id) });
    const pv = el('div', { class: 'pv' });
    const c = document.createElement('canvas');
    sizeCanvas(c, 150, 148, state.format);
    paint(c, s, withPlaceholders(state.photos, s.cells.length), { preview: false });
    pv.append(c);
    card.append(pv);
    card.append(el('div', { class: 'nm' }, `<b>${s.name}</b><i>${s.cells.length} ${s.cells.length === 1 ? 'foto' : 'fotos'}</i>`));
    card.addEventListener('click', () => go(setStyle(state, s.id, STYLES)));
    li.append(card);
    ul.append(li);
  });
  stage.append(ul);
  const notice = leftOutNotice();
  if (notice) stage.append(notice);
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
function swatches() {
  const g = el('div', { class: 'group' }, '<div class="lbl">Color de fondo</div>');
  const row = el('div', { class: 'swatches' });
  const mk = (value, label, cls) => {
    const b = el('button', { type: 'button', class: `swatch ${cls || ''}`, 'aria-label': label, 'aria-pressed': String(state.background === value) });
    if (value) b.style.background = value;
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
// Fila de filtros: función aparte para poder sustituirla por una más rica.
function filterRow() {
  const FILTER_LABELS = [['ninguno', 'Ninguno'], ['calido', 'Cálido'], ['mate', 'Mate'], ['bn', 'Blanco y negro']];
  const g = el('div', { class: 'group' }, '<div class="lbl">Filtro</div>');
  const row = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filtro' });
  FILTER_LABELS.forEach(([id, name]) => {
    const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.filter === id) }, name);
    b.addEventListener('click', () => {
      state = setOption(state, 'filter', id);
      row.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      schedulePreview();
    });
    row.append(b);
  });
  g.append(row);
  return g;
}
function stepAjustes() {
  const wrap = el('div', { class: 'preview-wrap' });
  const c = el('canvas', { id: 'preview', 'aria-label': 'Vista previa del collage' });
  sizeCanvas(c, 340, Math.round(window.innerHeight * 0.36), state.format);
  wrap.append(c);
  stage.append(wrap);
  stage.append(slider('Espacio entre fotos', 'gap', 0, 40, 'px'));
  stage.append(slider('Esquinas', 'radius', 0, 48, 'px'));
  stage.append(swatches());
  stage.append(textFields());
  stage.append(filterRow());
  const notice = leftOutNotice();
  if (notice) stage.append(notice);
  schedulePreview();
}

/* ---------- Paso 4: Exportar ---------- */
function stepExportar() {
  const card = el('div', { class: 'export-card' });
  const c = document.createElement('canvas');
  sizeCanvas(c, 300, Math.round(window.innerHeight * 0.4), state.format);
  paint(c, styleById(state.styleId), state.photos, { preview: false });
  card.append(c);
  const btn = el('button', { type: 'button', class: 'btn btn-primary', disabled: '' }, 'Guardar');
  card.append(btn);
  card.append(el('p', { class: 'note' }, 'La exportación en alta resolución llegará en la siguiente versión.'));
  stage.append(card);
}

/* ---------- Arranque ---------- */
renderChrome();
renderStep();
if (document.fonts && document.fonts.load) {
  Promise.all([document.fonts.load("600 40px 'Fraunces'"), document.fonts.load("500 40px 'Inter'")])
    .then(() => { renderStep(); });
}
