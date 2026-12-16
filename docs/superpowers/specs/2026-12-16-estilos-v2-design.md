# Estilos v2: países, letras, difuminado, fondos con foto, sellos y marcos

Diseño aprobado por Norman el 2026-12-16 (chat). Amplía la app de collages ya publicada en
https://ndrojasm-oss.github.io/collage-movil/ (repo ndrojasm-oss/collage-movil, rama main).

## Por qué

Norman quiere que sus collages se parezcan a los de las tiendas de impresión y a los carruseles
de Instagram que le gustan (9 imágenes de referencia en el chat): mosaicos con forma de país,
fotos que se funden con el fondo, títulos con letra bonita, logos o sellos encima, fondos hechos
con una foto y marcos profesionales. Se recrean las composiciones con diseño propio: nunca se
copian fotos, ilustraciones ni textos de esas imágenes.

## Objetivos

1. **Letras**: 12 tipos incluidos en la app (sin red), todos con licencia libre (OFL/Apache) desde
   @fontsource: Great Vibes (Elegante), Allura (Firma), Sacramento (Fina), Dancing Script
   (Manuscrita), Satisfy (Alegre), Pacifico (Retro), Kaushan Script (Pincel), Permanent Marker
   (Rotulador), Caveat (Libreta), Amatic SC (Cartel), Playfair Display cursiva (Revista),
   Bebas Neue (Titular). Solo subconjunto latin (tildes y ñ). El usuario elige la letra del
   título y del subtítulo en Ajustes; cada estilo trae una letra por defecto. Fraunces e Inter
   siguen siendo las letras de la interfaz y de los estilos actuales.
2. **Estilos con forma de país**: Colombia y España. Siluetas de Natural Earth (dominio público,
   vía paquete npm world-atlas), simplificadas y guardadas como datos en la app.
   España: península + Baleares, Canarias en un recuadro en la esquina inferior izquierda.
   Colombia: sin San Andrés (invisible a ese tamaño).
   - Número de fotos libre de 1 a 100. Las piezas se calculan solas para rellenar la silueta:
     más fotos, piezas más pequeñas. Ninguna pieza fuera de la silueta; las piezas se recortan
     por la silueta.
   - Fotos **destacadas**: el usuario marca fotos que ocupan una pieza más grande.
   - Botón **Mezclar**: reparte las fotos en otro orden. Arrastrar una foto sobre otra las
     intercambia, como en los demás estilos; el pellizco encuadra dentro de la pieza.
   - Título manuscrito debajo del mapa.
   - Memoria: en estos estilos las fotos se cargan con lado mayor de 1024 px.
3. **Difuminado**: nueva propiedad opcional de celda `fade` ({side: 'bottom'|'top'|'left'|'right',
   size 0..1}) que funde el borde de la foto con el color de fondo del collage.
4. **Fondo con foto**: nueva propiedad opcional del estilo `backdrop` ({source: 'first' |
   'chosen', blur: 0..40 px}). 'first' usa la foto de la primera celda ampliada y desenfocada
   (referencia del puente de cristal); 'chosen' usa una foto que el usuario elige como fondo
   (referencia BMX). Se dibuja antes que las celdas y queda bajo el filtro como todo lo demás.
5. **Sello o logo**: en Ajustes, "Añadir imagen encima": el usuario elige un PNG (o cualquier
   imagen) de su móvil; se coloca encima de todo, se mueve con el dedo, cambia de tamaño con el
   pellizco y tiene un control de transparencia. Varias imágenes encima como máximo 3. Se guarda
   con el proyecto. Nunca se sube a ningún sitio. El filtro no se aplica al sello.
6. **Marcos al exportar**: "Sin marco" (por defecto), "Galería" (borde blanco ancho + marco negro
   fino, como las láminas de las referencias), "Negro" (marco negro grueso) y "Madera clara".
   Se dibujan alrededor del collage dentro del mismo tamaño de exportación (el collage se
   reduce para dejar sitio). En el carrusel el marco va en cada lámina.
7. **Estilos nuevos** (diseño propio inspirado en las referencias), formatos 4:5 y 1:1 salvo
   que se diga otra cosa:
   - País Colombia y País España (9:16, 4:5, 1:1).
   - "Uno y cuatro": una foto grande en el centro, dos a cada lado, título manuscrito abajo.
   - "Tres verticales": tres fotos verticales con esquinas redondeadas, título manuscrito arriba
     y frase abajo.
   - "Fila con firma": tres fotos en fila, título manuscrito montado sobre ellas, texto abajo.
   - "Recuerdo difuminado": foto grande que se funde con el fondo, título y nombres al centro,
     tres fotos pequeñas abajo.
   - "Trofeo": ocho fotos alrededor de una central; pensado para poner un sello encima.
   - "Marco sobre su fondo" (9:16 y 4:5): foto con marco negro y franja de texto, sobre la misma
     foto ampliada y desenfocada.
   - "Polaroids sobre foto": polaroids con texto de pincel sobre una foto de fondo elegida.
   - Carrusel "Polaroids que cruzan": versión de 2 y 3 láminas donde una polaroid queda partida
     entre láminas.

## No objetivos

- Más países (solo Colombia y España por ahora; el formato debe permitir añadir más después).
- Editor libre de capas o de texto suelto fuera de las ranuras del estilo.
- Descargar letras o mapas de internet en tiempo de uso.

## Anti-objetivos

- Que la app deje de funcionar sin conexión o que cualquier foto salga del móvil.
- Que un estilo descargable (pack) pueda incluir imágenes o código: los packs siguen siendo
  solo JSON. Un pack puede usar `fade`, `backdrop`, la forma de país y las letras incluidas,
  nunca traer las suyas.
- Que los proyectos y estilos ya guardados dejen de abrir.
- Que el móvil se quede sin memoria (límite de 100 fotos en países, 1024 px en ese modo).

## Enfoques considerados

- **Mosaico de país**: (a) cuadrícula regular recortada por la silueta, con piezas que crecen
  para destacadas; (b) teselado libre tipo treemap dentro del contorno. Elegido (a): es
  predecible, se parece a las referencias y es fácil de probar; las piezas parcialmente fuera
  se recortan por la silueta y las que quedan casi vacías se descartan.
- **Letras**: (a) incluir los woff2 en la app; (b) cargarlas de Google Fonts. Elegido (a) por
  el requisito sin conexión.
- **Sello**: (a) capa libre con posición y escala guardadas en el estado; (b) ranura fija del
  estilo. Elegido (a): lo pidió como "agregar marcas" libremente.

## Restricciones heredadas

Chrome Android, PWA sin conexión, interfaz en español sin emojis, grafito + hueso + un solo
acento terracota #C8643C en la interfaz (los estilos pueden usar el negro y blanco de los
marcos), sin dependencias en tiempo de ejecución (los paquetes npm solo se usan en scripts que
generan archivos de datos), subir SHELL_CACHE y regenerar la huella al cambiar código del shell,
añadir los archivos nuevos al precache.

## Lo que queda al constructor

Valores exactos de tamaños, márgenes y posiciones de cada estilo; tolerancia de simplificación
de las siluetas; tamaño mínimo de pieza; nombres de las funciones nuevas.
