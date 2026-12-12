// Assembles web/ — the folder Vercel serves — from the site and the few
// extension modules it shares. No bundler, no dependencies: the site stays plain
// HTML, CSS and ES modules, like the Slipstream site. Run: npm run build
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipExtension } from './zip-extension.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'web');
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

// shared modules keep their layout, so ui.css's ../../fonts still resolves
for (const d of ['src/shared', 'src/app', 'fonts', 'icons']) {
  cpSync(join(root, d), join(out, d), { recursive: true });
}

// site files move from site/ to the web root, so "../x" becomes "x"
for (const f of readdirSync(join(root, 'site'))) {
  // folders (logos/) and binary files are copied as they are
  if (!/\.(html|js|css)$/.test(f)) { cpSync(join(root, 'site', f), join(out, f), { recursive: true }); continue; }
  let s = readFileSync(join(root, 'site', f), 'utf8');
  if (/\.(html|js|css)$/.test(f)) s = s.replaceAll('../src/', './src/').replaceAll('../icons/', './icons/').replaceAll('../fonts/', './fonts/');
  writeFileSync(join(out, f), s);
}
// the downloadable extension: web/ for the deployed site, site/ for local preview
const zip = zipExtension(root);
writeFileSync(join(out, 'monetra.zip'), zip);
writeFileSync(join(root, 'site', 'monetra.zip'), zip);
console.log(`web/ ready (monetra.zip ${(zip.length / 1024).toFixed(0)} KB)`);
