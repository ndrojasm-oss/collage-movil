# Primero el estilo, después las fotos

Diseño aprobado por Norman el 2026-12-16 (chat): "primero poder ver los estilos, seleccionarlos y ahí sí poder escoger las fotos que se quieren".

## Por qué

Hoy el paso 1 es Fotos y el aviso "Quedan fuera las fotos…" sale antes de elegir estilo, calculado con el estilo
por defecto. Confunde. Además, sin saber el estilo, la app no sabe a qué tamaño cargar las fotos (mapas).

## Diseño

Nuevo orden: 1 Estilo → 2 Fotos → 3 Ajustes → 4 Exportar.

1. **Estilo**: lista de estilos con fotos de ejemplo (las de relleno que ya existen), formato (9:16, 4:5, 1:1) y modo
   Collage | Carrusel, como hoy. Siempre se puede avanzar (hay un estilo por defecto).
2. **Fotos**: arriba un contador con los huecos del estilo elegido: "Este estilo tiene 6 huecos · 4 de 6"
   (en mapas: "Hasta 100 fotos · 37"; con foto de fondo elegible, el hueco de fondo cuenta). El contador se marca
   como completo (acento) cuando las fotos llenan los huecos. Para avanzar hace falta al menos una foto.
   Si hay más fotos que huecos, el aviso "Quedan fuera las fotos…" aparece aquí (ya con el estilo real).
3. **Ajustes** y 4. **Exportar**: sin cambios.
- Volver al paso 1 y cambiar de estilo conserva las fotos; si el estilo nuevo tiene menos huecos, el paso 1 muestra
  bajo la lista "Con este estilo quedarían fuera N fotos".
- Tamaño de carga: como el estilo se conoce antes de elegir fotos, en mapas se cargan a tamaño de mapa desde el
  principio (regla actual 1024/640). Se mantiene la regla ">24 fotos → tamaño de mapa" y la reducción al cambiar a
  un mapa.
- Proyectos guardados: se abren en Ajustes como hoy. Si en algún sitio se guardó o se usa el número de paso con el
  significado antiguo, se traduce (el antiguo 1 Fotos es el nuevo 2, el antiguo 2 Estilo es el nuevo 1).

## No objetivos

Cambiar Ajustes o Exportar; cambiar estilos o el mosaico.

## Restricciones

Las de la app: Chrome Android, sin conexión, español sin emojis, grafito + hueso + un acento #C8643C, objetivos
táctiles ≥44 px, proyectos antiguos siguen abriendo, subir SHELL_CACHE y regenerar la huella, nunca publicar sin
permiso.
