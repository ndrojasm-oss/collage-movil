// Doce letras incluidas en la app (archivos en fonts/, sin red). Los packs y los proyectos
// solo guardan el id; la familia y el archivo salen de esta lista.
export const FONT_TITLE = "'Fraunces', Georgia, serif";
export const FONT_BODY = "'Inter', system-ui, sans-serif";

const F = (id, label, family, weight, style, generic) =>
  ({ id, label, family, weight, style, generic, file: `${id}-latin-${weight}-${style}.woff2` });

export const FONTS = [
  F('great-vibes', 'Elegante', 'Great Vibes', 400, 'normal', 'cursive'),
  F('allura', 'Firma', 'Allura', 400, 'normal', 'cursive'),
  F('sacramento', 'Fina', 'Sacramento', 400, 'normal', 'cursive'),
  F('dancing-script', 'Manuscrita', 'Dancing Script', 600, 'normal', 'cursive'),
  F('satisfy', 'Alegre', 'Satisfy', 400, 'normal', 'cursive'),
  F('pacifico', 'Retro', 'Pacifico', 400, 'normal', 'cursive'),
  F('kaushan-script', 'Pincel', 'Kaushan Script', 400, 'normal', 'cursive'),
  F('permanent-marker', 'Rotulador', 'Permanent Marker', 400, 'normal', 'cursive'),
  F('caveat', 'Libreta', 'Caveat', 600, 'normal', 'cursive'),
  F('amatic-sc', 'Cartel', 'Amatic SC', 700, 'normal', 'sans-serif'),
  F('playfair-italic', 'Revista', 'Playfair Display', 500, 'italic', 'serif'),
  F('bebas-neue', 'Titular', 'Bebas Neue', 400, 'normal', 'sans-serif'),
];

const BY_ID = new Map(FONTS.map((f) => [f.id, f]));

export const isFontId = (id) => typeof id === 'string' && BY_ID.has(id);
export const fontById = (id) => (isFontId(id) ? BY_ID.get(id) : null);

/** Familia CSS de una letra incluida; un id desconocido da la serif por defecto. */
export function fontFamily(id) {
  const f = fontById(id);
  return f ? `'${f.family}', ${f.generic}` : FONT_TITLE;
}

/** Valor del campo font de un texto decorativo: 'serif', 'sans' o un id de FONTS. */
export const isDecorFont = (v) => v === 'serif' || v === 'sans' || isFontId(v);

/** Cadena para document.fonts.load de una letra incluida. */
export function fontLoadSpec(id) {
  const f = fontById(id);
  return f ? `${f.style === 'italic' ? 'italic ' : ''}${f.weight} 40px '${f.family}'` : null;
}
