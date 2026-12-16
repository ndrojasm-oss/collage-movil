// Huella del código que precachea el service worker. Uso: node scripts/shell-hash.mjs  (escribe test/fixtures/shell-hash.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SHELL_FILES, SHELL_CACHE } from '../sw-core.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const MANIFEST = fileURLToPath(new URL('../test/fixtures/shell-hash.json', import.meta.url));

export function computeShellHash() {
  const h = createHash('sha256');
  for (const f of SHELL_FILES.filter((x) => x !== './').sort()) {
    h.update(f + '\0');
    h.update(readFileSync(ROOT + f.replace(/^\.\//, '')));
    h.update('\0');
  }
  return h.digest('hex');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(MANIFEST, JSON.stringify({ [SHELL_CACHE]: computeShellHash() }, null, 2) + '\n');
  console.log(`${SHELL_CACHE}: ${computeShellHash()}`);
}
