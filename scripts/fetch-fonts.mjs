// Copia el subconjunto latin de cada letra incluida desde node_modules/@fontsource a fonts/.
// Uso: npm i && node scripts/fetch-fonts.mjs   (los archivos copiados se versionan)
import { copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FONTS } from '../src/core/fonts.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PKG = { 'playfair-italic': 'playfair-display' };

for (const f of FONTS) {
  const pkg = PKG[f.id] || f.id;
  const from = `${ROOT}node_modules/@fontsource/${pkg}/files/${pkg}-latin-${f.weight}-${f.style}.woff2`;
  if (!existsSync(from)) throw new Error(`no existe ${from}: ejecuta npm install`);
  copyFileSync(from, `${ROOT}fonts/${f.file}`);
  console.log(f.file);
}
