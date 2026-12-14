// Banc d'essai de la lecture de l'écriture à la main : lit chaque page en mode « imprimé » puis en mode « manuscrit »
// avec le vrai moteur de l'appli, et compare au texte de référence.
//   node scripts/ocr-manuscrit/banc.mjs <dossier de pages avec meta.json> [sortie.json]
// Les pages se fabriquent avec gen.py (même dossier). Ce sont des pages synthétiques, pas de l'écriture d'élève.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../serve.mjs';

const { chromium } = createRequire(fileURLToPath(new URL('../../package.json', import.meta.url)))('playwright');
const [dir, out] = process.argv.slice(2);
if (!dir) {
  console.error('Usage : node scripts/ocr-manuscrit/banc.mjs <dossier de pages avec meta.json> [sortie.json]');
  process.exit(2);
}
const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));

const norm = (s) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const lev = (x, y) => {
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return d[x.length][y.length];
};
const cer = (a, b) => lev(norm(a), norm(b)) / Math.max(1, norm(b).length);
const wer = (a, b) => lev(norm(a).split(' ').filter(Boolean), norm(b).split(' ').filter(Boolean)) / Math.max(1, norm(b).split(' ').filter(Boolean).length);

const server = await startServer();
const browser = await chromium.launch();
const page = await (await browser.newContext({ bypassCSP: true })).newPage();
await page.goto(`${server.url}/test/browser/blank.html`);

const rows = [];
for (const m of meta) {
  const b64 = readFileSync(join(dir, m.file)).toString('base64');
  const r = {};
  for (const mode of ['imprime', 'manuscrit']) {
    const got = await page.evaluate(
      async ({ b64, handwriting }) => {
        const M = await import('/src/import/ocr.js');
        window.__eng ??= await M.createOcr();
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const res = await window.__eng.recognize(new File([bin], 'p.jpg', { type: 'image/jpeg' }), { handwriting });
        return { text: res.text, confidence: res.confidence };
      },
      { b64, handwriting: mode === 'manuscrit' }
    );
    r[mode] = { cer: cer(got.text, m.text), wer: wer(got.text, m.text), confidence: got.confidence, text: got.text };
  }
  rows.push({ font: m.font, ink: m.ink, paper: m.paper, ...r });
  console.log(`${m.font.padEnd(24)} ${m.ink.padEnd(7)} ${m.paper.padEnd(9)} imprimé ${(r.imprime.cer * 100).toFixed(0).padStart(3)} %   manuscrit ${(r.manuscrit.cer * 100).toFixed(0).padStart(3)} %`);
}
const mean = (mode, k) => rows.reduce((s, x) => s + x[mode][k], 0) / rows.length;
console.log(`\n${rows.length} pages. Erreurs de caractères : imprimé ${(mean('imprime', 'cer') * 100).toFixed(1)} % → manuscrit ${(mean('manuscrit', 'cer') * 100).toFixed(1)} %`);
console.log(`Erreurs de mots : imprimé ${(mean('imprime', 'wer') * 100).toFixed(1)} % → manuscrit ${(mean('manuscrit', 'wer') * 100).toFixed(1)} %`);
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));
await browser.close();
await server.close();
