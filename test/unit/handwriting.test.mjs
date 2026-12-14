// Traitement d'image et mots douteux pour l'écriture à la main (modules purs, sans navigateur).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WORD_DOUBT,
  adaptiveLevels,
  applyLevels,
  doubtfulWords,
  enhanceHandwriting,
  findWord,
  grayFromRgba,
  linesOfBlocks,
  meanWordConfidence,
  percentile,
  reflowHandwriting,
  rotateGray,
  skewAngle,
  wordsOfBlocks,
} from '../../src/import/handwriting.js';

/** Page blanche de w × h avec des « lignes d'écriture » : des traits épais coupés de petits blancs. */
function page(w, h, { rows = 8, ink = 20, rule = null } = {}) {
  const g = new Uint8ClampedArray(w * h).fill(255);
  if (rule != null) for (let y = 10; y < h; y += 25) g.fill(rule, y * w, (y + 1) * w); // lignes pâles du cahier
  const step = Math.floor(h / (rows + 1));
  for (let r = 1; r <= rows; r++) {
    const y0 = r * step;
    for (let x = 30; x < w - 30; x++) {
      if ((x >> 3) % 5 === 4) continue; // espaces entre les « lettres »
      for (let y = y0; y < y0 + 8; y++) g[y * w + x] = ink;
    }
  }
  return { g, w, h };
}

test('grayFromRgba : blanc → 255, noir → 0, vert plus clair que bleu', () => {
  const d = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
  const { g } = grayFromRgba(d, 4, 1);
  assert.deepEqual([g[0], g[1]], [255, 0]);
  assert.ok(g[2] > g[3], 'le vert est perçu plus clair que le bleu');
});

test('percentile : valeur sous laquelle se trouve la fraction demandée des pixels', () => {
  const img = { g: Uint8ClampedArray.from({ length: 100 }, (_, i) => i * 2), w: 10, h: 10 };
  assert.equal(percentile(img, 0.5), 98);
  assert.equal(percentile(img, 1), 198);
});

test('niveaux adaptatifs : bornes dans la fourchette prévue, que l’encre soit foncée ou pâle', () => {
  const dark = adaptiveLevels(page(300, 200, { ink: 10 }));
  const faint = adaptiveLevels(page(300, 200, { ink: 170 })); // crayon très pâle
  assert.ok(dark.hi >= 0.55 * 255 - 1 && dark.hi <= 0.82 * 255 + 1, `hi = ${dark.hi}`);
  assert.ok(faint.hi >= 0.55 * 255 - 1 && faint.hi <= 0.82 * 255 + 1, `hi = ${faint.hi}`);
  assert.ok(faint.hi > 170, 'le crayon pâle n’est pas effacé : le blanc commence au-dessus de lui');
  assert.ok(dark.lo <= 10 && faint.lo >= 160);
});

test('niveaux : les lignes pâles du cahier disparaissent, l’encre reste noire', () => {
  const img = page(300, 200, { ink: 20, rule: 215 });
  const { lo, hi } = adaptiveLevels(img);
  const out = applyLevels(img, lo, hi);
  const rules = [...out.g].filter((v, i) => img.g[i] === 215);
  assert.ok(rules.length > 500);
  assert.ok(rules.every((v) => v === 255), 'les lignes pâles sont devenues blanches');
  const inks = [...out.g].filter((v, i) => img.g[i] === 20);
  assert.ok(inks.every((v) => v <= 5), 'l’encre reste noire');
});

test('niveaux : image de départ intacte, valeurs toujours dans 0–255', () => {
  const img = page(120, 80, { ink: 40, rule: 200 });
  const copy = Uint8ClampedArray.from(img.g);
  const out = applyLevels(img, 40, 180);
  assert.deepEqual(img.g, copy);
  assert.equal(out.g.length, img.g.length);
  assert.equal(Math.min(...out.g) >= 0 && Math.max(...out.g) <= 255, true);
});

test('rotation : angle nul = même image ; taille conservée ; coins remplis de blanc', () => {
  const img = page(200, 120, { ink: 0 });
  assert.equal(rotateGray(img, 0), img);
  assert.equal(rotateGray(img, 0.1), img, 'en dessous de 0,15° on ne touche à rien');
  const r = rotateGray(img, 5);
  assert.equal(r.w, 200);
  assert.equal(r.h, 120);
  assert.equal(r.g[0], 255, 'le coin créé par la rotation est blanc');
  assert.ok([...r.g].some((v) => v < 50), 'l’encre est toujours là');
});

test('rotation : tourner de +a puis de −a redonne presque la page de départ', () => {
  const img = page(300, 200, { ink: 0 });
  const back = rotateGray(rotateGray(img, 4), -4);
  let diff = 0;
  let inked = 0;
  // on ne compare que le centre (les bords perdent des pixels dans la rotation)
  for (let y = 50; y < 150; y++) {
    for (let x = 60; x < 240; x++) {
      const i = y * 300 + x;
      if (img.g[i] < 128) inked++;
      if ((img.g[i] < 128) !== (back.g[i] < 128)) diff++;
    }
  }
  assert.ok(diff / inked < 0.35, `${diff} pixels différents sur ${inked} pixels d’encre`);
});

test('angle : une page droite donne ≈ 0°, une page penchée donne son inclinaison', () => {
  const straight = page(600, 400);
  assert.ok(Math.abs(skewAngle(straight)) <= 0.5, `droite : ${skewAngle(straight)}`);
  for (const a of [-4, -2, 2.5, 5]) {
    const found = skewAngle(rotateGray(straight, a));
    assert.ok(Math.abs(found - a) <= 0.75, `penchée de ${a}° : trouvé ${found}°`);
  }
});

test('angle : presque pas d’encre → 0 (on ne devine pas)', () => {
  assert.equal(skewAngle({ g: new Uint8ClampedArray(300 * 200).fill(255), w: 300, h: 200 }), 0);
});

test('enhanceHandwriting : efface les lignes, redresse la page, garde la taille', () => {
  const tilted = rotateGray(page(600, 400, { ink: 30, rule: 220 }), 3);
  const r = enhanceHandwriting(tilted);
  assert.equal(r.img.w, 600);
  assert.equal(r.img.h, 400);
  assert.ok(Math.abs(r.angle - 3) <= 0.75, `angle ${r.angle}`);
  assert.ok(Math.abs(skewAngle(r.img)) <= 0.75, 'la page rendue est droite');
  const light = [...r.img.g].filter((v) => v > 128 && v < 255).length;
  assert.ok(light < 0.05 * r.img.g.length, 'plus de gris pâle de papier ligné');
});

test('enhanceHandwriting : sous 0,3° de penchant, la page n’est pas tournée (pas de flou inutile)', () => {
  const r = enhanceHandwriting(page(600, 400));
  assert.ok(Math.abs(r.angle) < 0.3);
  const straight = applyLevels(page(600, 400), r.lo, r.hi);
  assert.deepEqual(r.img.g, straight.g);
});

const BLOCKS = [
  {
    paragraphs: [
      {
        lines: [
          { words: [{ text: 'La', confidence: 91 }, { text: 'suite', confidence: 80 }, { text: 'arithmétique', confidence: 42 }] },
          { words: [{ text: 'raison', confidence: 30.6 }, { text: ',', confidence: 10 }, { text: 'r', confidence: 12 }, { text: '  ', confidence: 5 }] },
        ],
      },
    ],
  },
];

test('mots d’un résultat Tesseract : à plat, avec leur ligne et une confiance entière', () => {
  const w = wordsOfBlocks(BLOCKS);
  assert.deepEqual(
    w.map((x) => [x.text, x.confidence, x.line]),
    [['La', 91, 1], ['suite', 80, 1], ['arithmétique', 42, 1], ['raison', 31, 2], [',', 10, 2], ['r', 12, 2]]
  );
  assert.deepEqual(wordsOfBlocks(undefined), []);
  assert.deepEqual(wordsOfBlocks([{}]), []);
});

test('mots douteux : sous le seuil, sans ponctuation ni mot d’une lettre, du moins sûr au plus sûr', () => {
  const d = doubtfulWords(wordsOfBlocks(BLOCKS));
  assert.deepEqual(d.map((x) => x.text), ['raison', 'arithmétique']);
  assert.ok(d.every((x) => x.confidence < WORD_DOUBT));
});

test('mots douteux : un mot répété n’apparaît qu’une fois (avec sa pire confiance), la ponctuation autour est retirée', () => {
  const words = [
    { text: '« Bastille, »', confidence: 50 },
    { text: 'bastille', confidence: 20 },
    { text: 'Paris.', confidence: 69 },
    { text: 'Paris', confidence: 70 },
  ];
  const d = doubtfulWords(words);
  assert.deepEqual(d, [{ text: 'bastille', confidence: 20 }, { text: 'Paris', confidence: 69 }]);
});

test('mots douteux : plafonné, et seuil réglable', () => {
  const words = Array.from({ length: 100 }, (_, i) => ({ text: `mot${String(i).padStart(3, '0')}`, confidence: i % 60 }));
  assert.equal(doubtfulWords(words).length, 40);
  assert.equal(doubtfulWords(words, { max: 5 }).length, 5);
  assert.equal(doubtfulWords([{ text: 'abc', confidence: 85 }], { threshold: 90 }).length, 1);
  assert.equal(doubtfulWords([{ text: 'abc', confidence: 85 }]).length, 0);
});

test('confiance moyenne : les longs mots comptent plus que les petits', () => {
  assert.equal(meanWordConfidence([]), null);
  assert.equal(meanWordConfidence([{ text: '!!', confidence: 5 }]), null, 'sans lettre, pas de moyenne');
  // « a » (1 lettre, 100) et « abcdefghi » (9 lettres, 0) → (100 + 0) / 10
  assert.equal(meanWordConfidence([{ text: 'a', confidence: 100 }, { text: 'abcdefghi', confidence: 0 }]), 10);
});

test('retrouver un mot dans le texte : sans tenir compte des majuscules', () => {
  assert.deepEqual(findWord('La Bastille est prise', 'bastille'), { start: 3, end: 11 });
  assert.equal(findWord('rien ici', 'xyz'), null);
});

const L = (text, y) => ({ text, y0: y - 20, y1: y + 20 });

test('lignes manuscrites : recollées en un paragraphe, mot coupé réparé', () => {
  const t = reflowHandwriting([L('Une suite est arithmé-', 100), L('tique si on passe d’un', 160), L('terme au suivant.', 220)]);
  assert.equal(t, 'Une suite est arithmétique si on passe d’un terme au suivant.');
});

test('lignes manuscrites : un grand interligne ouvre un nouveau paragraphe, les puces restent des lignes à part', () => {
  const t = reflowHandwriting([
    L('Les suites', 100),
    L('On définit une suite', 160),
    L('par récurrence.', 220),
    L('- arithmétique', 400),
    L('- géométrique', 460),
    L('Fin du cours', 700),
  ]);
  assert.equal(t, 'Les suites On définit une suite par récurrence.\n\n- arithmétique\n- géométrique\n\nFin du cours');
});

test('lignes manuscrites : une seule ligne, ou aucune', () => {
  assert.equal(reflowHandwriting([L('Bonjour', 50)]), 'Bonjour');
  assert.equal(reflowHandwriting([]), '');
});

test('lignes d’un résultat Tesseract : triées de haut en bas, texte nettoyé, lignes vides ignorées', () => {
  const blocks = [
    { paragraphs: [{ lines: [{ text: '  second   ligne\n', bbox: { y0: 100, y1: 140 } }, { text: '   ', bbox: { y0: 50, y1: 60 } }] }, { lines: [{ text: 'première', bbox: { y0: 10, y1: 50 } }] }] },
  ];
  assert.deepEqual(linesOfBlocks(blocks), [{ text: 'première', y0: 10, y1: 50 }, { text: 'second ligne', y0: 100, y1: 140 }]);
  assert.deepEqual(linesOfBlocks(undefined), []);
});
