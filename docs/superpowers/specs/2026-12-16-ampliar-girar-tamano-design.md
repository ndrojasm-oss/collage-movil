# Ampliar, girar a cualquier ángulo y tamaño del collage

Aprobado por Norman el 2026-12-16 (chat), con su corrección: el giro es a cualquier ángulo, no de 90 en 90.

## Por qué

Quiere colocar cada foto exactamente como quiere dentro de su hueco (moverla, acercarla y girarla), editar con más
detalle y que el collage ocupe más espacio del fondo blanco.

## Diseño

1. **Ampliar** (Ajustes): botón "Ampliar" que abre el collage a pantalla completa para editar; "Listo" vuelve. Dentro,
   pellizcar FUERA de las fotos acerca la vista (solo la vista, no cambia el collage) y arrastrar con dos dedos la
   desplaza; los gestos sobre una foto actúan sobre esa foto como siempre.
2. **Giro de cada foto en su hueco**, en todos los estilos (incluidos mapas y carrusel):
   - Dos dedos sobre una foto: pellizco = zoom (como ahora) y giro libre a cualquier ángulo, a la vez.
   - Al tocar una foto queda seleccionada (borde de acento solo en la vista previa) y aparece debajo un panel con
     control "Giro" de −180° a 180° (paso 1°, valor visible "12°"), "Enderezar" (0°) y "Restablecer" (deshace mover,
     zoom y giro de esa foto).
   - Al girar, la foto se agranda sola lo mínimo para cubrir todo el hueco (sin esquinas vacías) y el desplazamiento
     se limita para que nunca se vean bordes.
   - `photo.view` gana `rotate` (grados, opcional, por defecto 0); se guarda en el proyecto y se exporta igual.
   - El "Corte inteligente" y su Deshacer conservan o restauran también el giro.
3. **Tamaño del collage** (Ajustes): control "Tamaño" de "Con margen" (como ahora) a "Sin margen". Escala la
   composición completa (fotos, textos, marcos de decoración, mapa) desde el centro del lienzo hasta que el contenido
   toca el borde; fotos y textos crecen juntos para no montarse. El fondo (color o foto de fondo) sigue ocupando todo
   el lienzo. Los sellos no se escalan (se colocan sobre el lienzo). Se guarda en el proyecto; vale para collage,
   mapa y carrusel (en el carrusel escala la tira completa).

## No objetivos

Girar el hueco (la celda) en sí; recortar fotos con formas libres; deshacer/rehacer global.

## Restricciones

Las de la app: Chrome Android, sin conexión, español sin emojis, grafito + hueso + un acento #C8643C, objetivos
≥44 px, proyectos antiguos siguen abriendo (rotate y tamaño opcionales), SHELL_CACHE + huella, nunca publicar sin
permiso.
