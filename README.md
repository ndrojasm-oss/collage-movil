# App de collages

Una app para crear collages con tus propias fotos desde el móvil. Eliges las fotos, un estilo (rejillas, polaroid, revista, carrusel panorámico...), escribes un título si quieres y exportas una imagen PNG lista para compartir. Funciona sin conexión una vez instalada.

**Privacidad:** tus fotos nunca salen del teléfono. No se suben a ningún servidor; todo se procesa en el propio dispositivo. Lo único que la app descarga de internet son los packs de estilos, que son pequeños archivos de texto (sin imágenes).

## Qué puedes hacer

- **Primero el estilo, después las fotos**: el flujo es **Estilo, Fotos, Ajustes, Exportar**. En **Estilo** ves todas las formas con fotos de ejemplo y eliges uno (siempre puedes continuar). En **Fotos**, arriba, un contador te dice cuántos huecos tiene ese estilo ("Este estilo tiene 6 huecos · 4 de 6", o "Hasta 100 fotos · 37" en los mapas); cuando las fotos llenan los huecos se marca en naranja. Si eliges más fotos que huecos, el contador lo dice ("has elegido 6 (2 quedan fuera)") y no se marca como completo. Si vuelves a Estilo con fotos ya elegidas y el nuevo estilo tiene menos huecos, te avisa de cuántas quedarían fuera, sin quitar ninguna. Los collages guardados antes del cambio se abren en **Ajustes**, como siempre.
- **Estilos nuevos inspirados en láminas impresas**: Mapa de Colombia, Mapa de España, Uno y cuatro, Tres verticales, Fila con firma, Recuerdo difuminado, Trofeo, Marco sobre su fondo, Polaroids sobre foto y, en el carrusel, Polaroids que cruzan (2 y 3 láminas). Salen en el paso **Estilo** después de los de siempre. Cada uno trae su letra; si no has escrito título, la miniatura muestra "Nuestro viaje" para que veas dónde va.
- **Letras bonitas**: en **Ajustes** eliges la letra del título y la del subtítulo entre 12 (Elegante, Firma, Fina, Manuscrita, Alegre, Retro, Pincel, Rotulador, Libreta, Cartel, Revista y Titular). Vienen dentro de la app, así que funcionan sin conexión. Un título largo se hace más pequeño para caber; nunca se corta.
- **Mapas de Colombia y España**: caben de 1 a 100 fotos y las piezas se reparten solas para llenar el país (más fotos, piezas más pequeñas). Mantén el dedo sobre una foto para **destacarla** (pieza más grande, hasta 10) y pulsa **Mezclar** para probar otro orden. Arrastra una foto sobre otra para cambiarlas de sitio. El título va debajo del mapa.
- **Girar cada foto**: en **Ajustes** toca una foto para seleccionarla (se marca con un borde naranja que no sale al exportar) y gírala a cualquier ángulo con el control **Giro** (de −180° a 180°) o con dos dedos sobre ella (pellizcar acerca y girar gira, a la vez). La foto se agranda sola lo justo para no dejar esquinas vacías. **Enderezar** la deja recta y **Restablecer** deshace mover, acercar y girar. Funciona en todos los estilos, también en mapas y carrusel, y se guarda con el collage.
- **Tamaño del collage**: en **Ajustes**, el control **Tamaño** va de "Con margen" (como siempre) a "Sin margen": fotos, textos, marcos y mapa crecen juntos desde el centro hasta tocar el borde, sin salirse. El fondo y los sellos no cambian de tamaño. Vale para collage, mapa y carrusel (escala la franja entera) y se guarda con el proyecto.
- **Difuminado**: algunos estilos funden el borde de una foto con el color del fondo (Recuerdo difuminado, Fila con firma).
- **Fondo con foto**: "Marco sobre su fondo" pone detrás la misma foto, ampliada y desenfocada. "Polaroids sobre foto" y "Polaroids que cruzan" usan de fondo la foto que elijas en **Ajustes > Foto de fondo** (esa foto no ocupa hueco).
- **Ampliar para editar**: en **Ajustes**, el botón **Ampliar para editar** abre el collage a pantalla completa. Pellizca (o arrastra) sobre el fondo para acercar y moverte por el collage sin cambiarlo; con dos dedos sobre una foto la giras y ajustas como siempre, con el control de **Giro** abajo. Doble toque en el fondo vuelve a ver todo. **Listo**, Atrás o Escape lo cierran. El zoom de la vista no se guarda ni afecta a lo exportado.
- **Imagen encima (sellos y logos)**: en **Ajustes > Añadir imagen encima** eliges un PNG con fondo transparente (un logo, una marca, un sello). Lo mueves con el dedo, cambias su tamaño pellizcando y ajustas su opacidad (100 % = se ve entera; menos, deja ver el collage a través). Hasta 3. El filtro de color no lo cambia. El estilo Trofeo está pensado para poner uno en el centro.
- **Marcos**: al exportar puedes elegir Sin marco, Galería (borde blanco y marco negro fino), Negro o Madera clara. En el carrusel, el marco va en cada lámina.

En "Tres verticales" las esquinas redondeadas son parte del estilo, así que el deslizador **Esquinas** no las cambia; en los marcos y las polaroids la foto tiene esquinas rectas, como en papel.

## Publicarla en GitHub Pages

GitHub Pages sirve gratis la app como una web. Pasos:

1. Crea una cuenta en https://github.com si no la tienes.
2. Pulsa **New repository**, ponle un nombre (por ejemplo `collages`) y márcalo como **Public**. Crea el repositorio.
3. En la página del repositorio elige **Add file > Upload files** y sube todo el contenido de esta carpeta (`index.html`, `manifest.webmanifest`, `sw.js`, `sw-core.js`, y las carpetas `src`, `fonts`, `icons`, `packs`). Pulsa **Commit changes**.
4. Ve a **Settings > Pages**. En **Source** elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`. Guarda.
5. Espera uno o dos minutos. La dirección de la app será:

   `https://<usuario>.github.io/<repo>/`

   (cambia `<usuario>` por tu nombre de usuario de GitHub y `<repo>` por el nombre del repositorio).

La primera publicación puede tardar unos minutos en estar disponible. Cuando subas una versión nueva, la app mostrará el aviso "Hay una versión nueva": púlsalo o recarga la página una vez para usarla.

No hace falta cambiar ninguna dirección dentro del código: la app busca sus packs con una ruta relativa y funciona en cualquier sub-ruta de GitHub Pages.

## Instalarla en Android

1. Abre la dirección de la app en **Chrome**.
2. Abre el menú de Chrome (tres puntos) y elige **Instalar app** o **Añadir a pantalla de inicio**.
3. Confirma. Aparecerá un icono como el de cualquier otra aplicación.

## Añadir un pack de estilos nuevo

Un pack es un archivo `.json` dentro de la carpeta `packs/` con una lista de estilos (mira `viajes.json` como modelo). Para añadir uno:

1. Crea el archivo, por ejemplo `packs/verano.json`, con el mismo formato que los existentes. El nombre del archivo debe ser sencillo (letras, números, guiones) y no puede estar en subcarpetas.
2. Añádelo a `packs/packs.json`:

   ```json
   { "packs": [ { "url": "viajes.json" }, { "url": "verano.json" } ] }
   ```
3. Cada estilo tiene un `id` único (que no coincida con ningún otro, ni con los incluidos en la app) y un número `version`. Si cambias un estilo que ya existe, **sube su `version`**; si no, los móviles que ya lo tienen no se enteran.
4. Sube los cambios al repositorio. Al abrir la app con conexión, los estilos nuevos aparecen en la pestaña **Nuevos**.

Reglas: un pack pesa como máximo 200 KB; los fondos usan la gama grafito y hueso con el acento terracota (`#C8643C`); los carruseles usan solo el formato `4:5` y de 2 a 4 láminas. Los estilos que no cumplen las reglas se ignoran sin estropear el resto. Un estilo puede traer `layouts` (otra colocación de fotos y textos para un formato concreto, como en `src/styles/inspirados.js`), la forma de país, difuminados, fondo con foto y las letras incluidas, pero nunca imágenes, letras propias ni código.

Si además cambias el código de la app (cualquier archivo de `src/`, `index.html`, etc.), sube el número de `SHELL_CACHE` en `sw-core.js` (por ejemplo de `collage-shell-v3` a `collage-shell-v4`) y ejecuta `node scripts/shell-hash.mjs` para actualizar la huella que comprueba `npm test`. Así los móviles descargan la versión nueva en vez de usar la guardada. Los packs no lo necesitan.

## Probar los cambios (opcional)

Con Node.js instalado: `npm test` ejecuta todas las pruebas, incluida la comprobación de que todos los packs son válidos.
