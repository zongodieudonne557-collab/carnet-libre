#!/usr/bin/env node
// Copie l'appli web (fichiers statiques, sans test ni documentation) dans desktop/app/, d'où Electron la lit et l'emballe.
// Le service worker (sw.js) n'est pas copié : dans la version PC, tout est déjà sur le disque.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP = join(HERE, '..');
const ROOT = join(DESKTOP, '..');
const OUT = join(DESKTOP, 'app');

const FILES = ['index.html', 'manifest.webmanifest', 'LICENSE', 'PRIVACY.md', 'THIRD_PARTY_LICENSES.md'];
const DIRS = ['css', 'src', 'icons', 'vendor'];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const f of FILES) {
  if (!existsSync(join(ROOT, f))) throw new Error(`Fichier manquant à la racine du dépôt : ${f}`);
  cpSync(join(ROOT, f), join(OUT, f));
}
for (const d of DIRS) {
  if (!existsSync(join(ROOT, d))) throw new Error(`Dossier manquant à la racine du dépôt : ${d}`);
  cpSync(join(ROOT, d), join(OUT, d), { recursive: true });
}

// La version de l'appli de bureau suit celle de l'appli web.
const web = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const pkgPath = join(DESKTOP, 'package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
if (pkg.version !== web.version) {
  pkg.version = web.version;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
}

const size = (p) => (statSync(p).isDirectory() ? 0 : statSync(p).size);
console.log(`desktop/app prêt (version ${web.version}) : ${FILES.length} fichiers + ${DIRS.join(', ')}`);
void size;
