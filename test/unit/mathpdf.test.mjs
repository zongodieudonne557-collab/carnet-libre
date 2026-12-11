import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as lib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { MK, T0, T1, finalizeMath, plainMath, uniToTex } from '../../src/import/mathtext.js';
import { extractRules, fontKind, prepareFrags } from '../../src/import/mathpdf.js';
import { buildLines, reconstruct } from '../../src/import/pdftext.js';
import { readPage } from '../../src/import/pdf.js';

const m = (s) => MK + s;
const tex = (s) => T0 + s + T1;

// ------------------------------------------------------------------ texte → LaTeX
test('formules : lettres mathématiques stylées ramenées à des lettres ordinaires', () => {
  assert.equal(plainMath('𝑢𝑛 + 𝑥'), 'un + x');
  assert.equal(plainMath('ℎ𝑒𝑙𝑙𝑜'), 'hello');
  assert.equal(plainMath('texte normal é'), 'texte normal é');
  assert.equal(plainMath('𝟏𝟐'), '12');
});

test('formules : Unicode → LaTeX (symboles, grec, exposants, indices)', () => {
  assert.equal(uniToTex('n ≥ 1'), 'n \\ge 1');
  assert.equal(uniToTex('x² + 3x'), 'x^{2} + 3x');
  assert.equal(uniToTex('uₙ₊₁'), 'u_{n+1}');
  assert.equal(uniToTex('u_(n+1) ≤ ε'), 'u_{n+1} \\le \\varepsilon');
  assert.equal(uniToTex('N ∈ ℕ'), 'N \\in \\mathbb{N}');
  assert.equal(uniToTex('lim x→0'), '\\lim x\\to 0');
  assert.equal(uniToTex('{1}'), '\\{1\\}');
  assert.equal(uniToTex('5 $'), '5');
});

test('formules : une ligne sans marque est rendue telle quelle', () => {
  assert.equal(finalizeMath('Texte normal, sans aucune formule : a = 3 ?'), 'Texte normal, sans aucune formule : a = 3 ?');
});

test('formules : les passages mathématiques d’une phrase passent en $…$', () => {
  assert.equal(finalizeMath(`Propriété. Pour tout entier ${m('n')} ${m('≥')} 1 :`), 'Propriété. Pour tout entier $n \\ge 1$ :');
  assert.equal(
    finalizeMath(`Une suite (${m('u')}${m('ₙ')}) converge vers ${m('ℓ')} si pour tout ${m('ε')} > 0 il existe ${m('N')} ∈ ${m('ℕ')} tel que`),
    'Une suite $(u_{n})$ converge vers $\\ell$ si pour tout $\\varepsilon > 0$ il existe $N \\in \\mathbb{N}$ tel que'
  );
  assert.equal(finalizeMath(`admet pour solution ${m('x')} = 2 et ${m('y')} = 1.`), 'admet pour solution $x = 2$ et $y = 1$.');
});

test('formules : une ligne qui n’est qu’une formule devient une formule affichée', () => {
  assert.equal(finalizeMath(`${tex('\\sum_{k=1}^{n}')} ${m('k')} = ${tex('\\frac{n(n+1)}{2}')}`), '$$\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}$$');
});

test('formules : un « a » de la phrase n’entre pas dans la formule', () => {
  assert.equal(finalizeMath(`On a ${tex('\\int_{0}^{1}')} ${m('x²')} ${m('dx')} = 3 pour tout`), 'On a $\\int_{0}^{1} x^{2} dx = 3$ pour tout');
});

test('formules : aucune marque ne reste dans le texte final', () => {
  const out = finalizeMath(`${m('x')} ${tex('\\frac{1}{2}')} et ${m('y')}, puis fin.`);
  assert.doesNotMatch(out, /[-]/);
});

test('polices : reconnaissance des polices de maths', () => {
  assert.equal(fontKind('ABCDEF+CMEX10'), 'ext');
  assert.equal(fontKind('LMMathExtension10-Regular'), 'ext');
  assert.equal(fontKind('XYZABC+MSBM10'), 'bb');
  assert.equal(fontKind('ABCDEF+CMMI10'), 'math');
  assert.equal(fontKind('EASVZS+LatinModernMath-Regular'), 'math');
  assert.equal(fontKind('Cambria Math'), 'math');
  assert.equal(fontKind('Times-Roman'), null);
  assert.equal(fontKind('ABCDEF+CMR10'), null);
  assert.equal(fontKind(undefined), null);
});

// ------------------------------------------------------------------ traits dessinés
test('traits : un trait de fraction tracé dans un bloc save/transform/restore', () => {
  const OPS = { save: 1, restore: 2, transform: 3, setLineWidth: 4, constructPath: 5, stroke: 6, fill: 7 };
  const fn = [OPS.save, OPS.transform, OPS.setLineWidth, OPS.constructPath, OPS.restore];
  const args = [null, [1, 0, 0, 1, 100, 700], [0.4], [OPS.stroke, [[0, 0, 0, 1, 40, 0]], [0, 0, 40, 0]], null];
  // page de 842 de haut, origine en bas à gauche : transformation de PDF.js pour une page non tournée
  const rules = extractRules(fn, args, OPS, [1, 0, 0, -1, 0, 842]);
  assert.equal(rules.length, 1);
  assert.deepEqual([rules[0].x1, rules[0].x2, rules[0].y], [100, 140, 142]);
  assert.ok(rules[0].th < 1);
});

test('traits : un petit rectangle rempli compte, un grand cadre ou un trait épais non', () => {
  const OPS = { save: 1, restore: 2, transform: 3, setLineWidth: 4, constructPath: 5, stroke: 6, fill: 7 };
  const rect = (x, y, w, h) => [OPS.fill, [[0, x, y, 1, x + w, y, 1, x + w, y + h, 1, x, y + h, 4]], [x, y, x + w, y + h]];
  const fn = [OPS.constructPath, OPS.constructPath, OPS.constructPath];
  const args = [rect(10, 100, 30, 0.5), rect(10, 200, 30, 12), rect(10, 300, 1, 0.5)];
  const rules = extractRules(fn, args, OPS, [1, 0, 0, 1, 0, 0]);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].x2 - rules[0].x1, 30);
});

// ------------------------------------------------------------------ remise en ordre (fragments synthétiques)
const F = (str, x, y, size = 10, w = str.length * size * 0.5, extra = {}) => ({ str, x, y, size, w, dx: 1, dy: 0, ...extra });
const MATH = { font: 'ABCDEF+CMMI10' };

test('fraction : numérateur, trait, dénominateur → \\frac', () => {
  // la ligne de base est à y = 100 ; le trait passe 2,5 au-dessus (hauteur de l'axe) ; numérateur au-dessus, dénominateur au-dessous
  const frags = [F('x', 50, 100, 10, 5, MATH), F('=', 58, 100, 10, 8), F('a', 72, 91, 10, 5, MATH), F('b', 72, 107, 10, 5, MATH), F('+1', 90, 100, 10, 10)];
  const rules = [{ x1: 70, x2: 80, y: 97.5, th: 0.4 }];
  const out = prepareFrags(frags, rules);
  assert.equal(out.structures, 1);
  const lines = buildLines(out.frags);
  assert.equal(lines.length, 1);
  assert.equal(finalizeMath(lines[0].text), '$$x = \\frac{a}{b} +1$$');
});

test('fraction : un trait sans dénominateur (soulignement) n’en est pas une', () => {
  const frags = [F('mot', 50, 100, 10, 15, MATH), F('suite', 50, 120, 10, 25)];
  const out = prepareFrags(frags, [{ x1: 50, x2: 90, y: 103, th: 0.4 }]);
  assert.equal(out.structures, 0);
});

test('fraction : le trait d’un tableau (plus large que son contenu) n’en est pas une', () => {
  const frags = [F('a', 50, 100, 10, 5, MATH), F('b', 50, 120, 10, 5, MATH), F('c', 200, 100, 10, 5, MATH)];
  const out = prepareFrags(frags, [{ x1: 40, x2: 300, y: 110, th: 0.5 }]);
  assert.equal(out.structures, 0);
});

test('racine : « √ » suivi d’un trait au-dessus du radicande → \\sqrt', () => {
  const frags = [F('√', 50, 100, 10, 8, { font: 'CMSY10' }), F('b', 59, 110, 10, 5, MATH), F('2', 64, 106, 7, 3.5, MATH), F('−4ac', 69, 110, 10, 20, MATH)];
  const out = prepareFrags(frags, [{ x1: 58, x2: 90, y: 100, th: 0.4 }]);
  assert.equal(out.structures, 1);
  const t = out.frags.find((f) => f.tex)?.str;
  assert.match(t.replace(/\s/g, ''), /^\\sqrt\{b\^\{2\}-4ac\}$/);
});

test('somme : bornes empilées autour de ∑ → \\sum_{…}^{…}', () => {
  const frags = [
    F('n', 62, 98, 7, 3.5, MATH),
    F('∑', 58, 106, 10, 11, { font: 'CMEX10' }),
    F('k=1', 58, 125, 7, 11, MATH),
    F('k', 80, 112, 10, 5, MATH),
  ];
  // le symbole est un caractère de CMEX : 0x58 = « X »
  frags[1].str = 'X';
  const out = prepareFrags(frags, []);
  assert.equal(out.structures, 1);
  const t = out.frags.find((f) => f.tex)?.str.replace(/\s/g, '');
  assert.equal(t, '\\sum_{k=1}^{n}');
});

test('somme : la ligne suivante ne fournit pas de borne', () => {
  const frags = [F('X', 58, 106, 10, 11, { font: 'CMEX10' }), F('k', 80, 112, 10, 5, MATH), F('f', 60, 150, 7, 4, MATH), F('suite', 50, 150, 10, 20)];
  const out = prepareFrags(frags, []);
  assert.equal(out.structures, 0);
  assert.equal(out.frags.find((f) => f.str === '∑')?.y, 106);
});

test('accents de TeX recollés : « D´ » + « efinition » → « Définition »', () => {
  const frags = [F('D´', 50, 100, 10, 12, { font: 'CMR10' }), F('efinition.', 56, 100, 10, 45, { font: 'CMR10' })];
  const out = prepareFrags(frags, []);
  const text = buildLines(out.frags)[0].text;
  assert.equal(text, 'Définition.');
  const grave = prepareFrags([F('Th´', 50, 100, 10, 14, { font: 'CMR10' }), F('eor`', 58, 100, 10, 20, { font: 'CMR10' }), F('eme.', 72, 100, 10, 20, { font: 'CMR10' })], []);
  assert.equal(buildLines(grave.frags)[0].text, 'Théorème.');
});

test('accents : un accent isolé qui ne coiffe rien est laissé tel quel', () => {
  const out = prepareFrags([F('l´', 50, 100, 10, 8, { font: 'CMR10' }), F('arbre', 70, 100, 10, 25, { font: 'CMR10' })], []);
  assert.equal(buildLines(out.frags)[0].text.replace(/\s/g, ''), 'l´arbre');
});

test('page sans maths : fragments inchangés, aucune formule', () => {
  const frags = [F('Bonjour', 50, 100), F('le monde', 90, 100, 10, 40)];
  const out = prepareFrags(frags, [{ x1: 50, x2: 90, y: 110, th: 0.4 }]);
  assert.equal(out.math, false);
  assert.equal(out.structures, 0);
  assert.equal(buildLines(out.frags)[0].text, 'Bonjour le monde');
});

test('reconstruct : une formule seule reste un bloc à part', () => {
  const rec = reconstruct([
    {
      pageNumber: 1,
      width: 595,
      height: 842,
      math: true,
      frags: [F('Voici la formule :', 50, 100, 10, 90), F('\\frac{1}{2}', 50, 130, 10, 20, { tex: true }), F('puis la suite du texte.', 50, 160, 10, 100)],
    },
  ]);
  assert.match(rec.pages[0].text, /\$\$\\frac\{1\}\{2\}\$\$/);
  assert.equal(rec.pages[0].text.split('\n\n').length, 3);
  assert.equal(rec.pages[0].garbled, false);
});

// ------------------------------------------------------------------ vrais PDF (LaTeX et XeLaTeX)
const dir = new URL('../fixtures/math/', import.meta.url);

async function readPdf(name) {
  const data = new Uint8Array(readFileSync(fileURLToPath(new URL(name, dir))));
  const task = lib.getDocument({ data, isEvalSupported: false, verbosity: 0, fontExtraProperties: true });
  const doc = await task.promise;
  const input = [];
  let structures = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    const one = await readPage(await doc.getPage(p), p, lib);
    structures += one.structures;
    input.push(one.input);
  }
  await task.destroy();
  const rec = reconstruct(input);
  return { text: rec.pages.map((p) => p.text).join('\n\n'), structures, garbled: rec.pages.some((p) => p.garbled) };
}
const squash = (s) => s.replace(/\s+/g, '');

const EXPECTED = [
  '\\sum_{k=1}^{n}k=\\frac{n(n+1)}{2}',
  '\\lim_{n\\to+\\infty}(1+\\frac{1}{n})^{n}=e',
  'x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}',
  '\\int_{0}^{1}x^{2}dx=\\frac{1}{3}',
  '\\begin{cases}2x+y=5\\\\x-y=1\\end{cases}',
  '$(u_{n})$',
  '$N\\in\\mathbb{N}$',
  '|u_{n}-\\ell|<\\varepsilon',
  "f'(x)=2x+3",
  '$ax^{2}+bx+c=0$',
];

for (const name of ['A_pdflatex_cm.pdf', 'B_pdflatex_cm_unicodemap.pdf', 'C_pdflatex_times.pdf', 'D_xelatex_lmmath.pdf', 'E_twocolumn_cm.pdf']) {
  test(`PDF de maths ${name} : formules en LaTeX, dans l’ordre`, async () => {
    const r = await readPdf(name);
    const flat = squash(r.text);
    for (const want of EXPECTED) assert.ok(flat.includes(squash(want)), `manque « ${want} » dans :\n${r.text}`);
    assert.ok(r.structures >= 8, `structures reconnues : ${r.structures}`);
    assert.equal(r.garbled, false);
    assert.doesNotMatch(r.text, /[-]/);
  });
}

test('PDF de maths : accents de LaTeX (OT1) corrigés', async () => {
  for (const name of ['A_pdflatex_cm.pdf', 'C_pdflatex_times.pdf']) {
    const { text } = await readPdf(name);
    assert.match(text, /Définition\./, name);
    assert.match(text, /Théorème\./, name);
    assert.match(text, /Propriété\./, name);
    assert.doesNotMatch(text, /[´`]e/, name);
  }
});

test('PDF de maths : chaque formule affichée est dans son propre paragraphe', async () => {
  const { text } = await readPdf('A_pdflatex_cm.pdf');
  const display = text.split('\n\n').filter((p) => p.startsWith('$$'));
  assert.ok(display.length >= 5, `formules affichées : ${display.length}`);
  for (const p of display) assert.ok(p.endsWith('$$') && !p.slice(2, -2).includes('$'), p);
});
