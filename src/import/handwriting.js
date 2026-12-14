// Aide à la lecture de l'écriture à la main (OCR) : traitement d'image et repérage des mots douteux.
// Module pur : il travaille sur des tableaux de pixels en niveaux de gris, sans canvas, donc il est testé sans navigateur.
//
// Une image en niveaux de gris est { g: Uint8ClampedArray (0 = noir, 255 = blanc), w, h }.
//
// Pourquoi ces étapes (mesuré sur 17 pages d'écriture manuscrite synthétiques, 17 styles d'écriture, stylo/crayon,
// papier uni/ligné/quadrillé, éclairage inégal — voir docs/ocr-manuscrit.md) :
//  1. « niveaux » : tout ce qui est presque aussi clair que le papier devient blanc. Les lignes pâles du cahier
//     disparaissent, l'encre reste. C'est ce qui apporte le plus.
//  2. redressement : une photo prise de travers fait lire les lignes de travers.
//  3. lecture par blocs de texte (mode 4 de Tesseract) plutôt que « une seule colonne » : meilleure séparation des lignes.

import { joinLines } from './pdftext.js';

/** Convertit des pixels RGBA (ImageData.data) en niveaux de gris. */
export function grayFromRgba(data, w, h) {
  const g = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  return { g, w, h };
}

/** Niveau de gris en dessous duquel se trouve la fraction `p` (0–1) des pixels. */
export function percentile(img, p) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < img.g.length; i++) hist[img.g[i]]++;
  const target = img.g.length * p;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= target) return v;
  }
  return 255;
}

/**
 * Choisit les bornes des niveaux : `lo` = l'encre la plus foncée, `hi` = au-dessus, c'est du papier.
 * `hi` est placé à 62 % de l'écart entre l'encre et le blanc, mais jamais en dessous de 55 % ni au-dessus de 82 % du blanc :
 * un crayon très pâle ne doit pas être effacé, et un papier un peu gris ne doit pas rester gris.
 */
export function adaptiveLevels(img) {
  const lo = percentile(img, 0.002);
  const hi = Math.min(0.82 * 255, Math.max(0.55 * 255, lo + 0.62 * (255 - lo)));
  return { lo, hi: Math.round(hi) };
}

/** Étire [lo, hi] sur [0, 255] : en dessous de lo → noir, au-dessus de hi → blanc. */
export function applyLevels(img, lo, hi) {
  const out = new Uint8ClampedArray(img.g.length);
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < out.length; i++) out[i] = (img.g[i] - lo) * k;
  return { g: out, w: img.w, h: img.h };
}

/**
 * Angle (en degrés, dans ]−range ; +range[) dont il faut tourner l'image pour que les lignes d'écriture soient horizontales.
 * Principe : quand les lignes sont horizontales, le profil du nombre de pixels d'encre par rangée est très « dentelé »
 * (rangées pleines, interlignes vides). On cherche l'angle qui rend ce profil le plus contrasté.
 * Renvoie 0 s'il y a trop peu d'encre pour conclure.
 */
export function skewAngle(img, range = 6, step = 0.25) {
  const { g, w, h } = img;
  const k = Math.max(1, Math.floor(Math.max(w, h) / 700));
  const sw = Math.floor(w / k);
  const sh = Math.floor(h / k);
  const pts = [];
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (g[y * k * w + x * k] < 128) pts.push(x - sw / 2, y - sh / 2);
  if (pts.length < 200) return 0;
  let best = 0;
  let bestScore = -1;
  for (let a = -range; a <= range + 1e-9; a += step) {
    const t = (a * Math.PI) / 180;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const bins = new Float64Array(sh * 2 + 4);
    for (let i = 0; i < pts.length; i += 2) {
      const yy = Math.round(-pts[i] * s + pts[i + 1] * c + sh);
      if (yy >= 0 && yy < bins.length) bins[yy]++;
    }
    let score = 0;
    for (let i = 1; i < bins.length; i++) score += (bins[i] - bins[i - 1]) ** 2;
    if (score > bestScore) {
      bestScore = score;
      best = a;
    }
  }
  return best;
}

/** Tourne l'image de `deg` degrés autour de son centre (sens des aiguilles d'une montre), fond blanc. Interpolation bilinéaire. */
export function rotateGray(img, deg) {
  if (Math.abs(deg) < 0.15) return img;
  const { g, w, h } = img;
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const cx = w / 2;
  const cy = h / 2;
  const out = new Uint8ClampedArray(w * h).fill(255);
  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      // point de l'image d'origine qui arrive en (x, y)
      const sx = c * dx + s * dy + cx;
      const sy = -s * dx + c * dy + cy;
      if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i = y0 * w + x0;
      out[y * w + x] = g[i] * (1 - fx) * (1 - fy) + g[i + 1] * fx * (1 - fy) + g[i + w] * (1 - fx) * fy + g[i + w + 1] * fx * fy;
    }
  }
  return { g: out, w, h };
}

/**
 * Prépare une page écrite à la main pour l'OCR : niveaux adaptatifs, puis redressement.
 * @param {{g: Uint8ClampedArray, w: number, h: number}} img image déjà ramenée à un papier uniforme
 * @returns {{img: object, lo: number, hi: number, angle: number}}
 */
export function enhanceHandwriting(img) {
  const { lo, hi } = adaptiveLevels(img);
  let out = applyLevels(img, lo, hi);
  const angle = skewAngle(out);
  // en dessous de 0,3° le redressement ne sert à rien et floute l'écriture
  if (Math.abs(angle) >= 0.3) out = rotateGray(out, -angle);
  return { img: out, lo, hi, angle };
}

// ---------------------------------------------------------------- mots douteux

/**
 * Confiance (0–100) en dessous de laquelle un mot est signalé « à vérifier ».
 * Mesuré sur les 17 pages d'essai : à 70, environ 3 mots signalés sur 10, dont 6 sur 10 sont vraiment faux,
 * alors que seulement 1 mot sur 11 est faux parmi les autres ; 3 fautes sur 4 sont ainsi repérées.
 */
export const WORD_DOUBT = 70;

/**
 * Parcourt les blocs renvoyés par Tesseract (blocs → paragraphes → lignes → mots) et rend la liste plate des mots.
 * @returns {{text: string, confidence: number, line: number}[]}
 */
export function wordsOfBlocks(blocks) {
  const out = [];
  let line = 0;
  for (const b of blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        line++;
        for (const w of l.words || []) {
          const text = String(w.text ?? '').trim();
          if (text) out.push({ text, confidence: Math.round(Number(w.confidence) || 0), line });
        }
      }
    }
  }
  return out;
}

/**
 * Lignes de texte (avec leur position) renvoyées par Tesseract. Servent à recoller les lignes d'un même paragraphe :
 * en lecture manuscrite, Tesseract fait de presque chaque ligne un « paragraphe » à cause des lignes qui ondulent.
 * @returns {{text: string, y0: number, y1: number}[]}
 */
export function linesOfBlocks(blocks) {
  const out = [];
  for (const b of blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        const text = String(l.text ?? '').replace(/\s+/g, ' ').trim();
        const box = l.bbox || {};
        if (text) out.push({ text, y0: Number(box.y0) || 0, y1: Number(box.y1) || 0 });
      }
    }
  }
  return out.sort((a, b) => a.y0 + a.y1 - (b.y0 + b.y1));
}

const BULLET = /^(?:[-•*·–—]\s|\d{1,2}[.)]\s)/;

/**
 * Remet les lignes en paragraphes : on recolle les lignes d'un même paragraphe (mots coupés réparés), et on ne coupe que
 * devant une puce ou quand l'interligne est nettement plus grand que d'habitude (un vrai saut de paragraphe sur la page).
 * @param {{text: string, y0: number, y1: number}[]} lines lignes de haut en bas
 * @returns {string}
 */
export function reflowHandwriting(lines) {
  if (!lines.length) return '';
  const centers = lines.map((l) => (l.y0 + l.y1) / 2);
  const pitches = centers.slice(1).map((c, i) => c - centers[i]).filter((d) => d > 0).sort((a, b) => a - b);
  const typical = pitches.length ? pitches[Math.floor(pitches.length / 2)] : 0;
  const paras = [];
  let cur = null;
  lines.forEach((l, i) => {
    const bigGap = typical > 0 && i > 0 && centers[i] - centers[i - 1] > 1.7 * typical;
    if (cur != null && !bigGap && !BULLET.test(l.text)) cur = joinLines(cur, l.text);
    else {
      if (cur != null) paras.push(cur);
      cur = l.text;
    }
  });
  if (cur != null) paras.push(cur);
  // les puces se suivent à la ligne ; les vrais paragraphes sont séparés par une ligne vide
  let out = paras[0];
  for (let i = 1; i < paras.length; i++) out += BULLET.test(paras[i]) && BULLET.test(paras[i - 1]) ? `\n${paras[i]}` : `\n\n${paras[i]}`;
  return out;
}

/**
 * Mots à faire relire : ceux que le moteur a lus avec peu de confiance. On ignore les mots d'une lettre ou de la
 * ponctuation seule (trop de faux signalements), et on ne garde chaque graphie qu'une fois.
 * @param {{text: string, confidence: number}[]} words
 * @param {{threshold?: number, max?: number}} [opts]
 * @returns {{text: string, confidence: number}[]} du moins sûr au plus sûr
 */
export function doubtfulWords(words, { threshold = WORD_DOUBT, max = 40 } = {}) {
  const seen = new Map();
  for (const w of words) {
    const clean = w.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (clean.length < 2 || w.confidence >= threshold) continue;
    const key = clean.toLowerCase();
    const prev = seen.get(key);
    if (!prev || w.confidence < prev.confidence) seen.set(key, { text: clean, confidence: w.confidence });
  }
  return [...seen.values()].sort((a, b) => a.confidence - b.confidence).slice(0, max);
}

/** Confiance moyenne (0–100) des mots, pondérée par leur longueur. Renvoie null s'il n'y a aucun mot. */
export function meanWordConfidence(words) {
  let sum = 0;
  let n = 0;
  for (const w of words) {
    const len = w.text.replace(/[^\p{L}\p{N}]/gu, '').length;
    if (!len) continue;
    sum += w.confidence * len;
    n += len;
  }
  return n ? Math.round(sum / n) : null;
}

/** Position (début, fin) de la première occurrence du mot dans le texte, sans tenir compte des majuscules, ou null. */
export function findWord(text, word) {
  const i = String(text).toLowerCase().indexOf(String(word).toLowerCase());
  return i < 0 ? null : { start: i, end: i + String(word).length };
}
