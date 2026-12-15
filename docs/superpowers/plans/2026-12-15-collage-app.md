# App de collages (PWA) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PWA instalable en Android para crear collages con fotos propias, con ~12 estilos incluidos y estilos nuevos descargables.

**Architecture:** Sin build ni framework: HTML + CSS + JS en módulos ES. La lógica pura (estilos, cálculo de celdas, encuadre, packs) vive en `src/core/` y se prueba con `node --test`. El dibujo en canvas y la interfaz viven en `src/ui/`. Un estilo es un JSON de celdas en coordenadas relativas (0 a 1); los packs descargables usan el mismo formato.

**Tech Stack:** JavaScript ES modules, Canvas 2D, Service Worker, IndexedDB, Web Share API, `node:test`.

**Spec:** `docs/diseno.md`

## Global Constraints

- Plataforma: Chrome en Android (Nothing Phone 3a Pro); instalable como PWA; funciona sin conexión.
- Las fotos nunca se suben a ningún servidor.
- Formatos de lienzo: 9:16, 4:5 y 1:1. Exportación PNG de 2160 px en el lado mayor como mínimo.
- Estilos incluidos: 12. Un estilo descargable es solo datos JSON; no se descargan imágenes de terceros.
- Aspecto: grafito y hueso con un solo acento cálido, serif para títulos, sin emojis en la interfaz.
- Una actualización de packs nunca puede borrar ni romper estilos ya guardados.
- Idioma de la interfaz: español.

## Review Focus

- Menos fotos que celdas: las celdas sobrantes se muestran vacías y se exportan con el color de fondo, sin romper.
- Más fotos que celdas: sobran fotos y se avisa de cuáles quedan fuera; nunca error.
- Foto con orientación EXIF (vertical tomada con el móvil): se dibuja derecha.
- Foto enorme (12000 px): se reduce antes de pintarla y el export no agota la memoria.
- Pack con JSON roto, versión repetida o id igual a un estilo incluido: se ignora ese estilo y el resto se instala.
- Sin conexión al abrir: la app arranca y usa los estilos guardados.

---

### Task 1: Esquema de estilo y cálculo de celdas

**Files:**
- Create: `src/core/style.js`
- Test: `test/style.test.js`

**Interfaces:**
- Produces: `validateStyle(style: unknown): { ok: boolean, errors: string[] }`; `computeCells(style: Style, canvasW: number, canvasH: number, opts: { gap: number }): Rect[]` donde `Rect = { x, y, w, h }` en píxeles; `Style = { id: string, name: string, version: number, formats: string[], background: string, cells: {x,y,w,h,rotate?}[], decor?: object[] }`.

- [ ] **Step 1: Tests.** `validateStyle rechaza celdas fuera de 0..1`, `validateStyle exige id, name, version y al menos 1 celda`, `computeCells con gap 0 cubre exactamente el lienzo en una rejilla 2x2`, `computeCells con gap 20 deja 20 px entre celdas`.
- [ ] **Step 2:** `node --test test/style.test.js` → FALLA (módulo no existe).
- [ ] **Step 3:** Implementar ambas funciones; el gap se resta por mitades en cada borde interior.
- [ ] **Step 4:** Misma orden → PASA.
- [ ] **Step 5:** Commit `añadir esquema de estilo y cálculo de celdas`.

### Task 2: Doce estilos incluidos

**Files:**
- Create: `src/styles/builtin.js`
- Test: `test/builtin.test.js`

**Interfaces:**
- Consumes: `validateStyle`.
- Produces: `BUILTIN_STYLES: Style[]` (12 elementos, ids únicos).

- [ ] **Step 1: Tests.** `hay exactamente 12 estilos`, `todos pasan validateStyle`, `los ids son únicos`, `hay estilos de 2, 3, 4, 6 y 9 celdas`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Definir rejillas 2/3/4/6/9, editorial, tira de película, polaroid, mosaico asimétrico, portada de revista, postal de viaje y collage libre, con los formatos 9:16, 4:5 y 1:1 donde apliquen.
- [ ] **Step 4:** Ejecutar → PASA.
- [ ] **Step 5:** Commit.

### Task 3: Encuadre de fotos (cover, zoom y desplazamiento)

**Files:**
- Create: `src/core/fit.js`
- Test: `test/fit.test.js`

**Interfaces:**
- Produces: `fitCover(imgW, imgH, cell: Rect, view: { zoom: number, panX: number, panY: number }): { sx, sy, sw, sh }` (recorte de origen); `clampView(view, imgW, imgH, cell): View` (impide dejar huecos).

- [ ] **Step 1: Tests.** `zoom 1 y pan 0 centra y cubre la celda`, `clampView no permite que la foto deje bordes vacíos`, `foto panorámica en celda cuadrada recorta los lados`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Implementar con relación de aspecto; el pan va en fracciones del margen sobrante.
- [ ] **Step 4:** Ejecutar → PASA.
- [ ] **Step 5:** Commit.

### Task 4: Carga de fotos (EXIF y reducción)

**Files:**
- Create: `src/core/photos.js`
- Test: `test/photos.test.js` (con un doble de `createImageBitmap`)

**Interfaces:**
- Produces: `loadPhoto(file: File, maxSide = 4096): Promise<{ bitmap: ImageBitmap, width: number, height: number }>`; `downscaleSize(w, h, maxSide): { w, h }`.

- [ ] **Step 1: Tests.** `downscaleSize reduce 12000x9000 a lado mayor 4096 manteniendo proporción`, `downscaleSize no amplía fotos pequeñas`, `loadPhoto pide createImageBitmap con imageOrientation: "from-image"`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Implementar con `createImageBitmap` y `resizeWidth/resizeHeight`.
- [ ] **Step 4:** Ejecutar → PASA.
- [ ] **Step 5:** Commit.

### Task 5: Dibujo del collage en canvas

**Files:**
- Create: `src/ui/render.js`
- Test: `test/render.test.js` (contexto 2D simulado que registra llamadas)

**Interfaces:**
- Consumes: `computeCells`, `fitCover`.
- Produces: `renderCollage(ctx, style: Style, photos: (Photo|null)[], opts: { width, height, gap, radius, background, filter, text? }): void`.

- [ ] **Step 1: Tests.** `pinta el fondo antes que las fotos`, `una celda sin foto no llama a drawImage`, `con menos celdas que fotos solo dibuja las celdas`, `aplica radius con clip redondeado`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Implementar; los filtros usan `ctx.filter` (cálido, mate, blanco y negro, ninguno).
- [ ] **Step 4:** Ejecutar → PASA.
- [ ] **Step 5:** Commit.

### Task 6: Interfaz, sistema visual y flujo de 4 pasos

**Files:**
- Create: `index.html`, `src/ui/app.js`, `src/ui/steps.js`, `src/ui/theme.css`

**Interfaces:**
- Consumes: `BUILTIN_STYLES`, `loadPhoto`, `renderCollage`.
- Produces: estado `{ step: 1|2|3|4, photos, styleId, format, gap, radius, background, filter, text }` y pasos Fotos, Estilo, Ajustes, Exportar.

- [ ] **Step 1:** Escribir `test/state.test.js` con `avanzar sin fotos no pasa del paso 1` y `cambiar de estilo conserva las fotos y su orden`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Implementar el estado (puro) en `src/ui/steps.js` y la interfaz en `app.js` y `theme.css` con las restricciones de aspecto globales.
- [ ] **Step 4:** Ejecutar → PASA. Verificación visual: abrir `index.html` con un servidor local en un viewport de 412x915 y comprobar los 4 pasos.
- [ ] **Step 5:** Commit.

### Task 7: Interacciones táctiles y ajustes

**Files:**
- Create: `src/ui/gestures.js`
- Test: `test/gestures.test.js`

**Interfaces:**
- Produces: `hitCell(cells: Rect[], x, y): number | -1`; `swapPhotos(photos, i, j): Photo[]`; `applyPinch(view, scaleDelta, panDelta): View`.

- [ ] **Step 1: Tests.** `hitCell devuelve -1 fuera de las celdas`, `swapPhotos intercambia sin mutar el original`, `applyPinch limita el zoom entre 1 y 4`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Implementar las funciones puras; conectar eventos `pointer` (arrastrar largo para intercambiar, dos dedos para encuadrar) y los deslizadores de espacio, esquinas, fondo, texto y filtros.
- [ ] **Step 4:** Ejecutar → PASA.
- [ ] **Step 5:** Commit.

### Task 8: Exportar y compartir

**Files:**
- Create: `src/ui/export.js`
- Test: `test/export.test.js`

**Interfaces:**
- Produces: `exportSize(format: string, minLongSide = 2160): { w, h }`; `exportAndShare(canvas, name): Promise<'shared'|'downloaded'>`.

- [ ] **Step 1: Tests.** `exportSize 9:16 da 1215x2160`, `exportSize 1:1 da 2160x2160`, `exportAndShare usa navigator.share con archivo si canShare es true`, `exportAndShare descarga el PNG si no hay Web Share`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Implementar con `canvas.toBlob` y `navigator.canShare({ files })`.
- [ ] **Step 4:** Ejecutar → PASA.
- [ ] **Step 5:** Commit.

### Task 9: Instalación y modo sin conexión

**Files:**
- Create: `manifest.webmanifest`, `sw.js`, `icons/` (192 y 512, versión maskable)
- Test: `test/sw.test.js`

**Interfaces:**
- Produces: `sw.js` con caché `collage-shell-v1` y estrategia caché primero para el código de la app; `packs.json` va siempre por red primero.

- [ ] **Step 1: Tests.** `el service worker precachea todos los archivos de la lista del shell`, `packs.json no se sirve desde la caché de la app`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Implementar el manifiesto (`display: standalone`, colores del tema) y `sw.js`; incluir las tipografías en local.
- [ ] **Step 4:** Ejecutar → PASA. Verificar con Lighthouse que es instalable.
- [ ] **Step 5:** Commit.

### Task 10: Packs de estilos descargables

**Files:**
- Create: `src/core/packs.js`, `packs/packs.json`, `packs/ejemplo-1.json`
- Test: `test/packs.test.js` (con `fetch` y almacenamiento simulados)

**Interfaces:**
- Consumes: `validateStyle`, `BUILTIN_STYLES`.
- Produces: `syncPacks(fetchFn, store, indexUrl: string): Promise<{ added: string[], skipped: { id: string, reason: string }[] }>`; `store` con `get(id)`, `put(style)`, `all()`.

- [ ] **Step 1: Tests.** `instala los estilos válidos de un pack nuevo`, `ignora un estilo con JSON inválido y instala el resto`, `ignora un estilo cuyo id coincide con uno incluido`, `no reinstala si la versión es igual o menor`, `actualiza si la versión es mayor`, `sin conexión devuelve added vacío y no toca lo guardado`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Implementar `syncPacks` y un almacén sobre IndexedDB; en `app.js`, llamar a `syncPacks` al abrir con conexión y mostrar los nuevos en la pestaña "Nuevos".
- [ ] **Step 4:** Ejecutar → PASA.
- [ ] **Step 5:** Commit.

### Task 11: Packs iniciales y publicación

**Files:**
- Create: `packs/*.json` (al menos 8 estilos propios), `README.md` con cómo publicar

**Interfaces:**
- Consumes: `validateStyle`.

- [ ] **Step 1:** Escribir `test/packs-files.test.js`: `todos los estilos de packs/ pasan validateStyle` y `cada id de packs.json existe como archivo`.
- [ ] **Step 2:** Ejecutar → FALLA.
- [ ] **Step 3:** Crear los estilos de diseño propio y publicar en la dirección HTTPS que elija el usuario (propuesta: GitHub Pages); fijar `indexUrl` en `app.js`.
- [ ] **Step 4:** Ejecutar → PASA. Instalar la PWA en el móvil y comprobar que aparecen los estilos nuevos.
- [ ] **Step 5:** Commit.

### Task 12: Filtros del collage (añadido a petición del usuario; se ejecuta después de la Tarea 7)

**Files:**
- Create: `src/core/filters.js`
- Modify: `src/ui/render.js` (filtro sobre el collage completo), `src/ui/app.js` y `src/ui/theme.css` (fila de filtros con vista previa y deslizador de intensidad)
- Test: `test/filters.test.js`, `test/render.test.js`

**Interfaces:**
- Consumes: `renderCollage(ctx, style, photos, opts)` de la Tarea 5.
- Produces: `FILTERS: { id: string, name: string, css: (k: number) => string }[]` con los ids `ninguno`, `calido`, `frio`, `mate`, `vintage`, `vivo`, `pelicula`, `dramatico`, `bn` (nombres en español); `filterCss(id: string, intensity: number): string`; `opts.filter` pasa a ser `{ id: string, intensity: number }` (intensidad 0..1, por defecto `{ id: 'ninguno', intensity: 1 }`).

- [ ] **Step 1: Tests.** `filterCss con intensidad 0 devuelve 'none' para todos los filtros`, `filterCss('ninguno', 1) devuelve 'none'`, `filterCss('bn', 1) contiene 'grayscale(1)'`, `filterCss con id desconocido devuelve 'none'`, `filterCss limita la intensidad a 0..1 y trata NaN como 1`, `todos los filtros tienen nombre en español único`. En `render.test.js`: `con filtro activo el collage completo (fondo, fotos y decoración) pasa por ctx.filter`, `con ninguno no se asigna ctx.filter`, `la exportación y la vista previa producen las mismas llamadas de filtro`.
- [ ] **Step 2:** `npm test` → FALLA.
- [ ] **Step 3:** Implementar `filterCss` interpolando cada receta de `ctx.filter` según la intensidad; en `render.js` aplicar el filtro al resultado final (el fondo, las fotos y la decoración), no solo a cada foto, y mantener el formato antiguo de cadena aceptado como `{ id: cadena, intensity: 1 }`.
- [ ] **Step 4:** `npm test` → PASA.
- [ ] **Step 5:** Fila de filtros en el paso Ajustes con una miniatura de vista previa por filtro y un deslizador de intensidad; verificar a 412x915. Commit.

### Task 13: Carrusel panorámico para Instagram (añadido a petición del usuario; se ejecuta después de la Tarea 12)

Un solo collage largo que se corta en 2, 3 o 4 láminas 4:5 del mismo tamaño; al deslizar en Instagram parece una sola imagen continua. Las fotos, el fondo y el texto pueden cruzar el corte. El filtro se aplica a toda la franja antes de cortar.

**Files:**
- Create: `src/core/carousel.js`, `src/styles/carousel.js`
- Modify: `src/ui/app.js`, `src/ui/theme.css` (sección "Carrusel" en el paso Estilo, con líneas de corte en la vista previa), `src/ui/export.js` (exportar cada lámina)
- Test: `test/carousel.test.js`

**Interfaces:**
- Consumes: `renderCollage`, `computeCells`, `exportSize`, `filterCss`.
- Produces: `panoramaSize(slides: 2|3|4, slideLongSide = 1350): { w: number, h: number }` (lámina 4:5, ancho total = slides × ancho de lámina); `sliceRects(slides, w, h): Rect[]` (láminas contiguas sin huecos ni solapes); `seamCrossings(style: Style, slides): number[]` (índices de celdas que cruzan un corte); `CAROUSEL_STYLES: Style[]` (al menos 2 estilos por cada número de láminas, con `slides` y `formats: ['4:5']`; fuera de `BUILTIN_STYLES`, que sigue teniendo 12); `exportCarousel(canvas, slides, name): Promise<Blob[]>` (láminas PNG en orden) y compartir todas con una sola llamada a `navigator.share({ files })`, o descargarlas numeradas `carrusel-1.png`, `carrusel-2.png`… si no hay Web Share.

- [ ] **Step 1: Tests.** `panoramaSize(3) da 3240x1350`, `sliceRects(3, 3240, 1350) devuelve 3 láminas de 1080x1350 que cubren la franja sin huecos`, `seamCrossings detecta una celda que cruza el corte entre láminas 1 y 2`, `todos los CAROUSEL_STYLES pasan validateStyle y tienen al menos una celda que cruza un corte`, `hay al menos 2 estilos por cada número de láminas 2, 3 y 4`, `el filtro se aplica una sola vez sobre la franja completa y no por lámina`, `exportCarousel devuelve una imagen por lámina en orden`.
- [ ] **Step 2:** `npm test` → FALLA.
- [ ] **Step 3:** Implementar las funciones; el collage se dibuja una sola vez en un lienzo panorámico y las láminas se recortan de él.
- [ ] **Step 4:** `npm test` → PASA. Verificación visual a 412x915: la vista previa muestra la franja con las líneas de corte, y el desplazamiento entre láminas se ve continuo.
- [ ] **Step 5:** Commit.

### Task 14: Paleta automática (añadida a petición del usuario; después de la Tarea 13)

La app mira los colores de las fotos y propone el fondo, el marco y el color del texto a juego. Es una opción que se activa en el paso Ajustes; las muestras de color manuales siguen disponibles.

**Files:**
- Create: `src/core/palette.js`
- Modify: `src/ui/steps.js` (opción `autoPalette`), `src/ui/app.js` y `src/ui/theme.css` (interruptor y vista de la paleta propuesta)
- Test: `test/palette.test.js`, `test/state.test.js`

**Interfaces:**
- Produces: `dominantColors(rgba: Uint8ClampedArray, k = 5): string[]` (hex ordenados por peso, determinista); `suggestPalette(colors: string[]): { background: string, frame: string, text: string }`; `contrastRatio(a: string, b: string): number`.

- [ ] **Step 1: Tests.** `dominantColors devuelve los colores de una imagen de dos tonos en orden de peso`, `dominantColors ignora píxeles transparentes y no falla con imagen vacía`, `suggestPalette da texto con contraste >= 4.5 sobre el fondo`, `suggestPalette con colores muy saturados baja la saturación del fondo`, `contrastRatio(#000000, #ffffff) es 21`, `con autoPalette activo el fondo elegido a mano se ignora, y al desactivarlo vuelve el anterior`.
- [ ] **Step 2:** `npm test` → FALLA.
- [ ] **Step 3:** Implementar con k-means sobre una miniatura de cada foto (lado mayor 64 px, dibujada en un canvas temporal) y mezclar los colores de todas las fotos; no sale ningún dato del móvil.
- [ ] **Step 4:** `npm test` → PASA. Verificación visual a 412x915 con fotos de tonos cálidos y fríos.
- [ ] **Step 5:** Commit.

### Task 15: Fecha y lugar como pie, opcional (añadida a petición del usuario; después de la Tarea 14)

Un pie discreto con la fecha de las fotos y un lugar, **desactivado por defecto**. Útil sobre todo en postal de viaje y en el estilo editorial. **El pie toma el estilo del collage**: cada estilo define su propia ranura `caption` con su tipografía (serif en editorial y postal, sans en rejillas y tira de película), tamaño, alineación, posición y color propios, y el color sigue la paleta del estilo o la paleta automática si está activa; un estilo sin ranura `caption` usa una ranura por defecto discreta abajo a la izquierda.

**Files:**
- Create: `src/core/exifdate.js`
- Modify: `src/ui/steps.js` (opción `caption: { enabled, place }`), `src/ui/render.js` y `src/ui/decor.js` (ranura de texto `caption`), `src/ui/app.js` (interruptor, campo de lugar), `src/styles/builtin.js` (ranura `caption` en postal y editorial)
- Test: `test/exifdate.test.js`, `test/render.test.js`

**Interfaces:**
- Produces: `readPhotoDate(file: Blob): Promise<Date | null>` (lee `DateTimeOriginal` del EXIF con un lector JPEG propio mínimo; si no hay, usa `file.lastModified`); `formatCaption(dates: Date[], place: string): string` (un día: `12 de agosto de 2026`; varios días del mismo mes: `del 12 al 15 de agosto de 2026`; varios meses: `agosto – septiembre de 2026`; añade ` · lugar` si hay lugar).

- [ ] **Step 1: Tests.** `readPhotoDate lee DateTimeOriginal de un JPEG de prueba`, `readPhotoDate devuelve lastModified si no hay EXIF`, `formatCaption cubre un día, un mes y varios meses en español`, `formatCaption sin lugar no deja separadores`, `con el pie desactivado no se dibuja ninguna ranura caption`, `un lugar con caracteres raros no rompe el dibujo`, `cada estilo con ranura caption dibuja el pie con su propia fuente, alineación y color (no el mismo para todos)`, `con paleta automática el color del pie es el color de texto sugerido`.
- [ ] **Step 2:** `npm test` → FALLA.
- [ ] **Step 3:** Implementar. El lugar lo escribe el usuario a mano: la app no consulta ningún servicio de internet para nombrar lugares, y Chrome en Android puede quitar el GPS de las fotos elegidas; si algún día se añade una consulta en línea, será opcional y avisando antes.
- [ ] **Step 4:** `npm test` → PASA. Verificación visual de postal y editorial con y sin pie.
- [ ] **Step 5:** Commit.

### Task 16: Guardar collages como proyectos (añadida a petición del usuario; después de la Tarea 15)

Guardar el collage en el móvil para reabrirlo y cambiar el estilo, el filtro o el texto sin rehacerlo.

**Files:**
- Create: `src/core/projects.js`
- Modify: `src/ui/app.js` y `src/ui/theme.css` (pantalla "Mis collages" con miniaturas, abrir, duplicar y borrar con confirmación)
- Test: `test/projects.test.js`

**Interfaces:**
- Consumes: el estado de `steps.js`, `loadPhoto`.
- Produces: `serializeState(state): ProjectData` (sin bitmaps: ids, vistas y ajustes); `restoreState(data, photos): State` (tolera estilos o filtros que ya no existen volviendo a valores por defecto); `createProjectStore(idb)` con `list()`, `get(id)`, `put(project)`, `remove(id)`; cada proyecto guarda las fotos como blobs JPEG reducidos a 2048 px de lado mayor y una miniatura PNG pequeña.

- [ ] **Step 1: Tests.** `serializeState y restoreState conservan estilo, formato, ajustes, filtro, texto y vistas de cada foto`, `restoreState con un styleId desconocido usa el primer estilo del formato`, `restoreState ignora campos desconocidos y no falla con datos antiguos`, `el almacén guarda, lista ordenada por fecha, recupera y borra`, `un error de cuota de almacenamiento devuelve un mensaje en español sin perder el proyecto en pantalla`.
- [ ] **Step 2:** `npm test` → FALLA.
- [ ] **Step 3:** Implementar sobre IndexedDB (sin servidor, sin red). Guardado automático al salir del paso Ajustes y botón "Guardar proyecto" en Exportar; cerrar los bitmaps al cambiar de proyecto.
- [ ] **Step 4:** `npm test` → PASA. Verificación a 412x915: crear, guardar, recargar la página y reabrir con las mismas fotos y vistas.
- [ ] **Step 5:** Commit.

### Task 17: Corte inteligente, opcional (añadida a petición del usuario; después de la Tarea 16)

Una acción llamada **"Corte inteligente"** en el paso Ajustes (botón, **no activada por defecto**; el usuario la pulsa y puede deshacerla). Encuadra cada foto para no cortar cabezas ni dejar a alguien a medias: centra la vista de cada celda en las personas. Todo ocurre en el móvil; ninguna foto sale de él ni se descarga ningún modelo.

**Files:**
- Create: `src/core/smartcrop.js`, `src/ui/faces.js`
- Modify: `src/ui/steps.js` (acción `applySmartCrop` y deshacer), `src/ui/app.js` y `src/ui/theme.css` (botón "Corte inteligente" y "Deshacer")
- Test: `test/smartcrop.test.js`, `test/state.test.js`

**Interfaces:**
- Consumes: `fitCover(imgW, imgH, cell, view)`, `Photo.view {zoom, panX, panY}`.
- Produces: `focusToView(focus: {x,y,w,h} | null, imgW, imgH, cell): {zoom, panX, panY}` (puro: la vista que deja el foco dentro de la celda con margen, sin zoom mayor que 4; `null` devuelve la vista centrada actual); `detectFocus(bitmap): Promise<{x,y,w,h}|null>` en `faces.js` (usa `FaceDetector` del navegador si existe; si no, un recorte por saliencia local sobre una miniatura de 64 px; nunca falla y nunca usa red).

- [ ] **Step 1: Tests.** `focusToView mantiene el rostro completo dentro de la celda`, `focusToView con foco nulo deja la vista centrada`, `focusToView no pasa de zoom 4 ni deja pan fuera de -1..1`, `una foto de rostro cerca del borde se desplaza hacia el rostro`, `applySmartCrop cambia solo las vistas y se puede deshacer`, `detectFocus sin FaceDetector devuelve un foco por saliencia o null sin lanzar error`.
- [ ] **Step 2:** `npm test` → FALLA.
- [ ] **Step 3:** Implementar. El deshacer guarda las vistas previas en el estado.
- [ ] **Step 4:** `npm test` → PASA. Verificación a 412x915 con una foto cuyo sujeto esté en una esquina.
- [ ] **Step 5:** Commit.
