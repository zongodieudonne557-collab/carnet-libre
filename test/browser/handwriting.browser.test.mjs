// Lecture de l'écriture à la main, dans un vrai navigateur (Chromium) avec le vrai moteur d'OCR.
//   node --test test/browser/handwriting.browser.test.mjs
// Les deux pages d'essai sont des images fabriquées avec des polices manuscrites, du papier ligné ou quadrillé, un éclairage
// inégal et des irrégularités de stylo (scripts/ocr-manuscrit/gen.py) : ce n'est PAS de l'écriture d'élève, mais ça permet
// de mesurer la même chose avant et après un changement.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { startServer } from '../../scripts/serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

let server;
let browser;
let page;
let truth;
const external = [];
const pageErrors = [];
const violations = [];

before(async () => {
  truth = JSON.parse(await readFile(new URL('../fixtures/manuscrit/verite.json', import.meta.url), 'utf8'));
  server = await startServer();
  browser = await chromium.launch();
  page = await browser.newPage();
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(server.url) && !u.startsWith('blob:') && !u.startsWith('data:') && u !== 'about:blank') external.push(u);
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) violations.push(m.text().slice(0, 200));
  });
  await page.goto(`${server.url}/test/browser/blank.html`);
});

after(async () => {
  await browser?.close();
  await server?.close();
});

const norm = (s) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const lev = (x, y) => {
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return d[x.length][y.length];
};
/** Taux d'erreur de caractères : 0 = texte identique à la vérité. */
const cer = (got, want) => lev(norm(got), norm(want)) / Math.max(1, norm(want).length);

/** Lit une page avec le vrai moteur de l'appli, en mode « écriture à la main » ou non. */
async function read(name, handwriting) {
  return page.evaluate(
    async ({ name, handwriting }) => {
      const M = await import('/src/import/ocr.js');
      window.__eng ??= await M.createOcr();
      const file = new File([await (await fetch('/test/fixtures/manuscrit/' + name)).blob()], name, { type: 'image/jpeg' });
      const r = await window.__eng.recognize(file, { handwriting });
      return { text: r.text, confidence: r.confidence, words: r.words ?? null, doubtful: r.doubtful ?? null, handwriting: !!r.handwriting, angle: r.angle ?? null };
    },
    { name, handwriting }
  );
}

test('écriture à la main : le mode dédié lit nettement mieux que la lecture de texte imprimé', async () => {
  const hand = await read('gochi-hand.jpg', true);
  const print = await read('gochi-hand.jpg', false);
  const c1 = cer(hand.text, truth['gochi-hand.jpg'].text);
  const c0 = cer(print.text, truth['gochi-hand.jpg'].text);
  console.log(`# gochi-hand : erreurs ${(c1 * 100).toFixed(0)} % (mode manuscrit) contre ${(c0 * 100).toFixed(0)} % (mode imprimé)`);
  assert.ok(c1 <= 0.12, `trop d’erreurs en mode manuscrit : ${(c1 * 100).toFixed(0)} %`);
  assert.ok(c1 + 0.15 <= c0, `le mode manuscrit doit faire au moins 15 points de mieux (${(c1 * 100).toFixed(0)} % contre ${(c0 * 100).toFixed(0)} %)`);
  assert.equal(hand.handwriting, true);
  assert.equal(print.handwriting, false);
  console.log('# texte rendu :', JSON.stringify(hand.text));
  assert.ok(hand.text.split('\n').length <= 2, 'les lignes de la page sont recollées en phrases, pas en lignes séparées par des blancs');
  assert.equal(print.words, null, 'le mode imprimé ne change pas : pas de liste de mots');
});

test('page plus difficile : elle est lue moins bien mais mieux que sans le mode, et le moteur le sait (confiance plus basse)', async () => {
  const easy = await read('gochi-hand.jpg', true);
  const hard = await read('reenie-beanie.jpg', true);
  const hardPrint = await read('reenie-beanie.jpg', false);
  const c1 = cer(hard.text, truth['reenie-beanie.jpg'].text);
  const c0 = cer(hardPrint.text, truth['reenie-beanie.jpg'].text);
  console.log(`# reenie-beanie : erreurs ${(c1 * 100).toFixed(0)} % (mode manuscrit) contre ${(c0 * 100).toFixed(0)} % (mode imprimé), confiance ${hard.confidence} contre ${easy.confidence} pour la page facile`);
  assert.ok(c1 < c0, `mode manuscrit ${(c1 * 100).toFixed(0)} % contre ${(c0 * 100).toFixed(0)} %`);
  assert.ok(c1 <= 0.4, `${(c1 * 100).toFixed(0)} % d’erreurs`);
  assert.ok(hard.confidence < easy.confidence, 'la confiance baisse quand la lecture est moins sûre');
});

test('mots à vérifier : ils sont surtout de vraies erreurs, bien plus que les mots non signalés', async () => {
  const r = await read('reenie-beanie.jpg', true);
  const known = new Set(norm(truth['reenie-beanie.jpg'].text).split(' ').map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')));
  const bare = (t) => norm(t).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  assert.ok(r.words.length >= 20, `${r.words.length} mots lus`);
  assert.ok(r.doubtful.length >= 3, `${r.doubtful.length} mots signalés`);
  assert.ok(r.doubtful.length <= 40);
  const flagged = new Set(r.doubtful.map((w) => bare(w.text)));
  const wrongFlagged = r.doubtful.filter((w) => !known.has(bare(w.text))).length / r.doubtful.length;
  const others = r.words.filter((w) => bare(w.text).length >= 2 && !flagged.has(bare(w.text)));
  const wrongOthers = others.filter((w) => !known.has(bare(w.text))).length / Math.max(1, others.length);
  console.log(`# mots signalés faux : ${(wrongFlagged * 100).toFixed(0)} % ; mots non signalés faux : ${(wrongOthers * 100).toFixed(0)} %`);
  assert.ok(wrongFlagged >= 0.5, `${(wrongFlagged * 100).toFixed(0)} % des mots signalés sont faux`);
  assert.ok(wrongFlagged >= wrongOthers + 0.2, 'le signalement distingue vraiment les mots faux');
  // chaque mot signalé est bien dans le texte rendu (la personne pourra le retrouver)
  const text = norm(r.text);
  for (const w of r.doubtful) assert.ok(text.includes(norm(w.text)), `« ${w.text} » est dans le texte`);
});

test('après une lecture manuscrite, la lecture de texte imprimé retrouve ses réglages d’avant', async () => {
  await read('gochi-hand.jpg', true);
  const r = await page.evaluate(async () => {
    const M = await import('/src/import/ocr.js');
    window.__eng ??= await M.createOcr();
    const file = new File([await (await fetch('/test/fixtures/photo.png')).blob()], 'photo.png');
    return (await window.__eng.recognize(file)).text;
  });
  const want = [
    'La photosynthèse se déroule dans les chloroplastes.',
    'Les plantes vertes fabriquent de la matière organique.',
    'La chlorophylle absorbe la lumière rouge et bleue.',
    'Le dioxygène est libéré par les stomates des feuilles.',
  ].join(' ');
  assert.ok(cer(r, want) < 0.05, `texte imprimé : ${(cer(r, want) * 100).toFixed(1)} % d’erreurs`);
});

test('tout reste sur l’appareil : aucune requête vers Internet, aucune erreur, aucune violation de sécurité', async () => {
  await new Promise((res) => setTimeout(res, 150));
  assert.deepEqual(external, []);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(violations, []);
});
