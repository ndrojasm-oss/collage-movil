# Final fix wave report

- Important 1 (render.js sceneGeometry): shape rect (whole silhouette incl. island rings) and Canarias inset are pushed into `rects` (so P includes them) and `fits` checks their mapped rects against the canvas. Test added in test/render.test.js (Spain + Colombia, 4:5 and 9:16, 3 and 8 photos, t=1, long title: every mapped ring point and inset inside canvas; inset does not overlap rendered text). Failed first (Menorca x=1088), passes now.
  Measured Spain t=1: 4:5 s=1.090 x 22..1058, y 16..922; 9:16 s=1.010 x 60..1020, y 171..1010. Sweep over 2/3/5/8/11/30 photos, t 0.5/0.8/1, 4:5, 9:16, 1:1, Spain and Colombia: worst overflow 0 px.
- Important 2: "Ver todo" button (id btn-expand-fit, min-height 48) in .expand-bar sets VIEW_FIT and repaints; hint reworded, 13 px.
- Minor 3: drag ghost size and line width divided by view zoom when expanded.
- Minor 4: smartCropCells uses a 1x1 canvas with _col.
- Minor 5: undoSmartCrop keeps the current rotate (test added; the older test expecting the pre-crop rotate was updated). Test failed first.
- Cleanup: removed unused isViewFit import.
- Housekeeping: SHELL_CACHE collage-shell-v26, shell-hash fixture regenerated. npm test: 474 pass, 0 fail.
