# Ampliar, girar y tamaño Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Girar cada foto a cualquier ángulo dentro de su hueco, editar a pantalla completa y escalar el collage para ocupar más fondo.

**Architecture:** Geometría pura en `src/core/fit.js` (encuadre con giro) y `src/core/zoomfit.js` (escala del contenido); estado en `src/ui/steps.js`; dibujo en `src/ui/render.js`; gestos e interfaz en `src/ui/gestures.js` y `src/ui/app.js`.

**Tech Stack:** ES modules, Canvas 2D, node:test, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-ampliar-girar-tamano-design.md`

## Global Constraints

- Chrome Android; PWA sin conexión; las fotos nunca salen del móvil.
- Español sin emojis; grafito + hueso + un solo acento #C8643C; objetivos táctiles ≥44 px; sin desbordamiento horizontal a 412 px.
- Proyectos guardados antes abren igual (`view.rotate` y `scale` del collage opcionales, por defecto 0 y 1).
- La exportación coincide con la vista previa.
- Subir `SHELL_CACHE` y ejecutar `node scripts/shell-hash.mjs` en cada tarea que cambie el shell.
- Nunca publicar ni hacer push.

## Review Focus

- Foto girada 45° en un hueco muy alargado: ninguna esquina vacía en ningún encuadre permitido.
- Proyecto antiguo sin `rotate` ni tamaño: se ve idéntico.
- Mapa con 100 fotos giradas: el dibujo sigue fluido.
- Tamaño "Sin margen" con título largo: nada se sale del lienzo.
- Pellizco en Ampliar fuera de las fotos no cambia el collage exportado.

---

### Task 1: Giro de cada foto a cualquier ángulo

**Files:** Modify `src/core/fit.js`, `src/ui/render.js`, `src/ui/gestures.js`, `src/ui/app.js`, `src/ui/steps.js`, `src/core/projects.js`, `src/ui/theme.css`, `sw-core.js`. Test: `test/fit.test.js`, `test/render.test.js`, `test/state.test.js`, `test/projects.test.js`.

**Interfaces:**
- Produces: `view.rotate` en grados (−180..180); `minCoverZoom(imgW, imgH, cellW, cellH, deg) → number` (zoom mínimo para cubrir el hueco girado); `clampView(view, imgW, imgH, cellW, cellH)` respeta el giro; `setPhotoRotation(state, photoId, deg)`, `straightenPhoto`, `resetPhotoView`; estado `selectedPhotoId` (solo de interfaz, no se guarda).

- [ ] Tests: `minCoverZoom a 0° es 1`, `a 45° en hueco alargado cubre las cuatro esquinas (comprobado con puntos)`, `clampView nunca deja ver bordes con giro`, `render aplica el giro alrededor del centro del hueco dentro del recorte`, `projects guarda y restaura rotate; proyecto antiguo → 0`, `Corte inteligente y su Deshacer conservan el giro`.
- [ ] `npm test` → FALLA. Implementar (gesto de dos dedos: escala + ángulo; panel "Giro" con rango −180..180 paso 1 y valor visible, "Enderezar", "Restablecer"; borde de selección solo en vista previa).
- [ ] `npm test` → PASA; Playwright: girar con dos dedos simulados y con el control, exportar y comparar con la vista previa; mapa con 100 fotos giradas.
- [ ] SHELL_CACHE, huella, commit.

### Task 2: Tamaño del collage

**Files:** Create `src/core/zoomfit.js`. Modify `src/ui/render.js`, `src/ui/steps.js`, `src/ui/app.js`, `src/core/projects.js`, `src/ui/export.js` si hace falta, `sw-core.js`. Test: `test/zoomfit.test.js`, `test/render.test.js`, `test/projects.test.js`.

**Interfaces:**
- Produces: `contentBounds(style, W, H, opts) → {x,y,w,h}` (celdas, decoración y mapa); `maxScale(bounds, W, H, edge) → number` (escala desde el centro hasta tocar el borde con `edge` 1,5 % del lado menor); estado `collageScale` 0..1 (0 = como ahora, 1 = sin margen) con `setCollageScale`; el render aplica `scale = 1 + collageScale·(maxScale−1)` a celdas, decoración y mapa, no al fondo ni a los sellos.

- [ ] Tests: `contentBounds de un estilo incluido`, `maxScale hace tocar el borde sin pasarse`, `con escala 1 nada del contenido sale del lienzo (título largo)`, `collageScale 0 deja el dibujo idéntico`, `projects guarda collageScale; antiguo → 0`.
- [ ] `npm test` → FALLA. Implementar; UI "Tamaño" con extremos "Con margen" / "Sin margen".
- [ ] `npm test` → PASA; Playwright: collage, mapa y carrusel a 0, 0,5 y 1; mirar los PNG.
- [ ] SHELL_CACHE, huella, commit.

### Task 3: Ampliar para editar a pantalla completa

**Files:** Modify `src/ui/app.js`, `src/ui/gestures.js`, `src/ui/theme.css`, `sw-core.js`. Test: `test/gestures.test.js` o `test/state.test.js` para la lógica pura de vista.

**Interfaces:**
- Produces: modo de interfaz `expanded` (no se guarda); transformación de vista `viewZoom` 1..4 y `viewPan` limitada al lienzo; los toques se transforman a coordenadas del collage antes de los gestos existentes; pellizco fuera de fotos solo cambia la vista.

- [ ] Tests: `la transformación de vista convierte toques a coordenadas del collage`, `viewPan se limita al lienzo`, `el zoom de vista no cambia el estado del collage`.
- [ ] `npm test` → FALLA. Implementar: botón "Ampliar" en Ajustes, capa a pantalla completa en el flujo normal (sin position: fixed que rompa el scroll), "Listo" para cerrar, panel de giro visible también aquí.
- [ ] `npm test` → PASA; Playwright 412x915@2x: ampliar, acercar fuera de fotos, girar una foto, Listo, exportar.
- [ ] SHELL_CACHE, huella, commit.
