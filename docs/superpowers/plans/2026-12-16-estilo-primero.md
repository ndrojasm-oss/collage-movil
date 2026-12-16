# Estilo primero Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reordenar el flujo de la app a Estilo → Fotos → Ajustes → Exportar, con contador de huecos en Fotos.

**Architecture:** Estado puro en `src/ui/steps.js` (STEPS, canAdvance, avisos); interfaz en `src/ui/app.js`; misma app sin build.

**Tech Stack:** ES modules, Canvas 2D, node:test, Playwright para la comprobación visual.

**Spec:** `docs/superpowers/specs/2026-12-16-estilo-primero-design.md`

## Global Constraints

- Chrome Android; PWA sin conexión; las fotos nunca salen del móvil.
- Español sin emojis; grafito + hueso + un solo acento #C8643C; objetivos táctiles ≥44 px; sin desbordamiento horizontal a 412 px.
- Los proyectos guardados siguen abriendo (en Ajustes).
- Subir `SHELL_CACHE` en `sw-core.js` y ejecutar `node scripts/shell-hash.mjs`.
- Nunca publicar ni hacer push.

## Review Focus

- Proyecto guardado con la versión anterior: abre en Ajustes con sus fotos y estilo.
- Cambiar a un estilo con menos huecos después de elegir fotos: aviso correcto, sin perder fotos.
- Mapa elegido antes de las fotos: las fotos se cargan a tamaño de mapa (≤1024, ≤640 a partir de la 41).
- Modo carrusel: el contador usa los huecos de la tira completa.

---

### Task 1: Primero el estilo

**Files:**
- Modify: `src/ui/steps.js`, `src/ui/app.js`, `src/ui/theme.css`, `README.md`, `sw-core.js`
- Test: `test/state.test.js` (y los que fallen por el nuevo orden)

**Interfaces:**
- Produces: `STEPS = ['Estilo', 'Fotos', 'Ajustes', 'Exportar']`; `canAdvance`: paso 1 siempre; paso 2 necesita ≥1 foto; `slotSummary(state, styles) → { capacity, count, full, isMap }`; `slotLabel(summary) → string` con los textos exactos "Este estilo tiene N huecos · k de N" y "Hasta 100 fotos · k"; `overflowPreview(state, styles) → número de fotos que quedarían fuera con el estilo actual` (para el aviso del paso 1: "Con este estilo quedarían fuera N fotos").

- [ ] **Step 1: Tests** — `el primer paso es Estilo y se puede avanzar sin fotos`, `en el paso Fotos hace falta una foto para avanzar`, `slotSummary cuenta huecos del estilo, del carrusel y de un mapa`, `slotLabel da los textos exactos`, `overflowPreview cuenta las que quedarían fuera al cambiar a un estilo con menos huecos`, `un proyecto restaurado abre en Ajustes (paso 3)`.
- [ ] **Step 2:** `npm test` → FALLA.
- [ ] **Step 3:** Implementar; en el paso Fotos, carga de fotos con el tamaño que pide el estilo ya elegido (mapa → regla 1024/640); el aviso "Quedan fuera…" solo en Fotos y Ajustes; README con el nuevo orden.
- [ ] **Step 4:** `npm test` → PASA; Playwright 412x915@2x: flujo completo empezando por estilo, mapa con 30 fotos (tamaños ≤1024), estilo de 4 huecos con 6 fotos (aviso), carrusel, abrir un proyecto antiguo; sin errores de consola.
- [ ] **Step 5:** SHELL_CACHE, huella, commit.
