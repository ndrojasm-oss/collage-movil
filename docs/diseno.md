# Diseño: app de collages para móvil (PWA)

## Intención
App personal para Nothing Phone (3a) Pro (Android) con muchos estilos de collage hechos con las propias fotos del usuario. Aspecto profesional, moderno y algo adulto, con un toque juvenil en los detalles. Sin colores chillones ni abuso de emojis.

## Objetivos
- Crear un collage en 4 pasos: elegir fotos, elegir estilo, ajustar, exportar.
- Unos 12 estilos incluidos de serie (rejillas de 2 a 9 fotos, editorial, tira de película, polaroid, mosaico asimétrico, portada de revista, postal de viaje) en 9:16, 4:5 y 1:1.
- Ajustes: intercambiar fotos arrastrando, encuadrar con pellizco, espacio entre fotos, esquinas, color de fondo, texto opcional y filtros discretos.
- Exportar PNG en alta resolución y compartir con el menú de compartir de Android.
- Funcionar sin conexión; las fotos nunca salen del móvil.
- **Packs de estilos descargables:** la app consulta una lista en internet y añade estilos nuevos sin reinstalar.

## No objetivos
- No es app nativa (sin APK ni tienda).
- Sin cuentas, nube ni redes sociales.
- Sin editor de fotos completo.

## Anti-objetivos
- Que se vea infantil o recargada de pegatinas.
- Que una actualización rompa los collages o estilos que ya funcionaban.
- Que se descargue contenido con derechos de autor.

## Aproximaciones consideradas
1. **PWA, un solo proyecto web (elegida):** instalable desde Chrome, offline, sin compilar. Limitación: depende de Chrome para instalar.
2. App nativa con Expo/React Native: más "app de verdad", pero hay que compilar el APK y el ciclo de cambios es más lento.
3. Archivo HTML suelto: más simple, pero sin instalación ni modo offline fiable.

## Estilos descargables (decisión mía, a corregir)
- Un estilo es **un archivo de datos (JSON)**: posiciones y tamaños de las celdas, márgenes, fondo, tipografía y adornos vectoriales sencillos. No es una imagen.
- La app descarga un índice (`packs.json`) desde una dirección fija, guarda los estilos nuevos en el móvil y los muestra en una pestaña "Nuevos".
- Se comprueba si hay novedades al abrir la app con conexión. Si no hay internet, se usan los estilos ya guardados.
- Cada estilo trae versión y se valida antes de guardarlo; uno defectuoso se ignora.
- **Las plantillas gratuitas que se encuentran en internet suelen tener licencia, y casi todas son imágenes con las fotos ya puestas.** Por eso los packs los preparo yo, con diseños propios o de licencia libre (CC0), y el usuario podrá añadir más. La app no raspa webs de terceros.

## Pendiente para quien construya
- Dónde se aloja la app y el índice de packs. Hace falta una dirección HTTPS fija para instalar la PWA. Propuesta: GitHub Pages. Es una decisión del usuario.
- Nombre de la app y acento de color (propuesta: grafito y hueso, con un acento cálido).
- Tipografías incluidas en la app para que funcione sin conexión.
