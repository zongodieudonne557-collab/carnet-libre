// PDF de maths : remet en ordre ce que PDF.js livre en vrac.
//
// Dans un PDF produit par LaTeX ou par Word, une fraction n'est pas un « objet » : ce sont un numérateur,
// un dénominateur et un trait dessiné à part ; une somme ∑ est un gros symbole entouré de petits fragments
// en haut et en bas. Lus dans l'ordre du flux, ces morceaux donnent « n ∑ k=1 k = n(n+1) 2 » au lieu de
// « ∑ₖ₌₁ⁿ k = n(n+1)/2 ». On s'aide donc de deux choses que PDF.js sait donner :
//   - les traits horizontaux dessinés sur la page (traits de fraction, barres de racine) ;
//   - le nom réel des polices (CMMI, CMSY, CMEX, MSBM, Cambria Math…), qui dit ce qui est une formule.
// Chaque structure reconnue (fraction, racine, somme/intégrale avec bornes, système d'équations) est
// remplacée par UN seul fragment, déjà écrit en LaTeX, posé sur la ligne de base : le reste de la chaîne
// (pdftext.js) n'a plus qu'à le placer dans la ligne.
//
// Module pur : testé avec des fragments et des traits synthétiques, puis avec de vrais PDF.
// Coordonnées : origine en haut à gauche, y vers le bas (comme pdftext.js), y = ligne de base du texte.
import { plainMath, uniToTex, funcTex, isFunc } from './mathtext.js';

/**
 * @typedef {{x1: number, x2: number, y: number, th: number}} Rule  trait horizontal (épaisseur th)
 * @typedef {import('./pdftext.js').Frag & {font?: string}} Frag
 */

// ------------------------------------------------------------------ polices
/** 'ext' (grands symboles TeX), 'bb' (lettres ajourées ℕ ℝ…), 'math' (autre police de maths), sinon null. */
export function fontKind(name) {
  const n = String(name || '').replace(/^[A-Z]{6}\+/, '');
  if (!n) return null;
  if (/^(CMEX|LMMathExtension|LMEX)/i.test(n)) return 'ext';
  if (/^(MSBM|BBOLD|DSROM)/i.test(n)) return 'bb';
  if (/^(CMMI|CMSY|CMBSY|CMMIB|MSAM|EUFM|EUSM|RSFS|LMMI|LMSY)/i.test(n)) return 'math';
  if (/math/i.test(n)) return 'math';
  return null;
}
const ITALIC = /(?:Italic|Ital\b|Oblique|-It$|-Slant|MT-Extra)/i;
const isCm = (name) => /^(?:[A-Z]{6}\+)?(CM|LM|CS)/i.test(String(name || ''));

const BB = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ', P: 'ℙ', H: 'ℍ' };

// Grands symboles de CMEX10 : code de la glyphe → caractère et rôle.
const PAIRS = ['(', ')', '[', ']', '⌊', '⌋', '⌈', '⌉', '{', '}', '⟨', '⟩'];
const SEPS = ['∣', '‖', '/', '\\'];
const BIGOP_CODES = { 0x50: '∑', 0x51: '∏', 0x52: '∫', 0x53: '⋃', 0x54: '⋂', 0x55: '⨄', 0x56: '⋀', 0x57: '⋁' };
function cmex(code) {
  let pair = -1;
  if (code <= 0x0b) pair = code;
  else if (code <= 0x0f) return { ch: SEPS[code - 0x0c], role: 'sep' };
  else if (code <= 0x13) pair = code - 0x10 > 1 ? code - 0x12 : code - 0x10;
  else if (code <= 0x1d) pair = code - 0x12;
  else if (code <= 0x1f) return { ch: SEPS[2 + (code - 0x1e)], role: 'sep' };
  else if (code <= 0x2b) pair = code - 0x20;
  else if (code <= 0x2f) return { ch: SEPS[2 + ((code - 0x2c) % 2)], role: 'sep' };
  else if (code <= 0x3d) {
    // morceaux de grandes parenthèses/crochets/accolades : on garde le premier, les autres seront écartés
    const p = [0, 1, 2, 3, 2, 3, 2, 3, 8, 9, 8, 9, 8, 9][code - 0x30];
    return { ch: PAIRS[p], role: p % 2 ? 'close' : 'open', piece: true };
  } else if (code <= 0x4f) return { ch: '', role: 'drop' };
  else if (code >= 0x50 && code <= 0x5f) return { ch: BIGOP_CODES[code & ~0x08] ?? '', role: 'bigop' };
  else if (code >= 0x70 && code <= 0x74) return { ch: '√', role: 'sqrt' };
  if (pair >= 0 && pair < PAIRS.length) return { ch: PAIRS[pair], role: pair % 2 ? 'close' : 'open' };
  return null;
}
const OPEN_CH = new Set(['(', '[', '{', '⌊', '⌈', '⟨']);
const CLOSE_CH = new Set([')', ']', '}', '⌋', '⌉', '⟩']);

const BIGOPS = new Set(['∑', '∏', '∐', '∫', '∬', '∭', '∮', '⋃', '⋂', '⨁', '⨂', '⋀', '⋁', '⨄']);
const INTEGRALS = new Set(['∫', '∬', '∭', '∮']);
const OPNAMES = new Set(['lim', 'max', 'min', 'sup', 'inf', 'limsup', 'liminf']);

// Accents « espacés » que TeX (police OT1) écrit avant la lettre qu'ils coiffent.
const ACCENTS = { '\u00b4': '\u0301', '`': '\u0300', '\u00a8': '\u0308', '\u02c6': '\u0302', '^': '\u0302', '\u02dc': '\u0303', '~': '\u0303', '\u02c7': '\u030c', '\u00b8': '\u0327', '\u02d8': '\u0306', '\u02da': '\u030a', '\u00af': '\u0304' };
const ASCII_ACCENTS = new Set(['^', '~']);

// ------------------------------------------------------------------ traits (fractions, barres de racine)
const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

/** Découpe un tracé PDF.js (« 0 x y 1 x y … ») en sous-tracés de points. */
function subpaths(path) {
  const subs = [];
  let cur = null;
  for (let i = 0; i < path.length; ) {
    const c = path[i++];
    if (c === 0) {
      cur = { pts: [[path[i], path[i + 1]]], curved: false, closed: false };
      subs.push(cur);
      i += 2;
    } else if (c === 1) {
      cur?.pts.push([path[i], path[i + 1]]);
      i += 2;
    } else if (c === 2) {
      if (cur) cur.curved = true;
      i += 6;
    } else if (c === 3) {
      if (cur) cur.curved = true;
      i += 4;
    } else if (c === 4) {
      if (cur) cur.closed = true;
    } else break;
  }
  return subs;
}

/**
 * Traits horizontaux fins dessinés sur la page : lignes tracées (stroke) ou petits rectangles remplis.
 * @param {ArrayLike<number>} fnArray opérateurs de la page (PDF.js getOperatorList)
 * @param {ArrayLike<any>} argsArray arguments des opérateurs
 * @param {Record<string, number>} OPS table des opérateurs de PDF.js
 * @param {number[]} base transformation de la page (viewport.transform) : origine en haut à gauche
 * @returns {Rule[]}
 */
export function extractRules(fnArray, argsArray, OPS, base) {
  const rules = [];
  let ctm = base.slice();
  let lw = 1;
  const stack = [];
  const set = (...names) => new Set(names.map((n) => OPS[n]).filter((v) => v !== undefined));
  const strokes = set('stroke', 'closeStroke', 'fillStroke', 'eoFillStroke', 'closeFillStroke', 'closeEOFillStroke');
  const fills = set('fill', 'eoFill', 'fillStroke', 'eoFillStroke', 'closeFillStroke', 'closeEOFillStroke');
  const seen = new Set();
  const add = (x1, x2, y, th) => {
    if (x2 - x1 < 2.5 || th > 2.5) return;
    const key = `${Math.round(x1 * 2)}|${Math.round(x2 * 2)}|${Math.round(y * 4)}`;
    if (seen.has(key)) return;
    seen.add(key);
    rules.push({ x1, x2, y, th });
  };
  for (let k = 0; k < fnArray.length; k++) {
    const fn = fnArray[k];
    const a = argsArray[k];
    if (fn === OPS.save) stack.push([ctm, lw]);
    else if (fn === OPS.restore) {
      const t = stack.pop();
      if (t) [ctm, lw] = t;
    } else if (fn === OPS.transform && a?.length >= 6) ctm = mul(ctm, a);
    else if (fn === OPS.setLineWidth) lw = Number(a?.[0]) || 0;
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push([ctm, lw]);
      if (a?.[0]?.length >= 6) ctm = mul(ctm, a[0]);
    } else if (fn === OPS.paintFormXObjectEnd) {
      const t = stack.pop();
      if (t) [ctm, lw] = t;
    } else if (fn === OPS.constructPath) {
      const op = a?.[0];
      const path = a?.[1]?.[0];
      if (!path || !(strokes.has(op) || fills.has(op))) continue;
      const scale = Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2])) || 1;
      for (const sp of subpaths(path)) {
        if (sp.curved || sp.pts.length < 2) continue;
        const pts = sp.pts.map(([x, y]) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]]);
        if (strokes.has(op)) {
          const n = pts.length;
          for (let i = 0; i + 1 < n + (sp.closed ? 1 : 0); i++) {
            const p = pts[i];
            const q = pts[(i + 1) % n];
            if (Math.abs(p[1] - q[1]) <= 0.4) add(Math.min(p[0], q[0]), Math.max(p[0], q[0]), (p[1] + q[1]) / 2, lw * scale);
          }
        }
        if (fills.has(op) && pts.length >= 4 && pts.length <= 5) {
          const xs = pts.map((p) => p[0]);
          const ys = pts.map((p) => p[1]);
          const h = Math.max(...ys) - Math.min(...ys);
          const w = Math.max(...xs) - Math.min(...xs);
          // rectangle bien droit, fin et long
          const axis = pts.every((p, i) => i === 0 || Math.abs(p[0] - pts[i - 1][0]) < 0.3 || Math.abs(p[1] - pts[i - 1][1]) < 0.3);
          if (axis && h <= 1.8 && w >= 2.5) add(Math.min(...xs), Math.max(...xs), (Math.min(...ys) + Math.max(...ys)) / 2, h);
        }
      }
    }
  }
  return rules;
}

// ------------------------------------------------------------------ outils
const isHoriz = (f) => f.vertical !== true && (f.dx ?? 1) > 0 && Math.abs(f.dy ?? 0) <= 0.35 * (f.dx ?? 1);
const blank = (f) => !String(f.str ?? '').trim();
const right = (f) => f.x + f.w;
const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
const clean = ({ str, x, y, w, size, dx, dy, vertical, m, tex }) => {
  const o = { str, x, y, w, size };
  if (dx !== undefined) o.dx = dx;
  if (dy !== undefined) o.dy = dy;
  if (vertical) o.vertical = true;
  if (m) o.m = true;
  if (tex) o.tex = true;
  return o;
};

function roleOfStr(str) {
  const s = str.trim();
  if ([...s].length === 1) {
    if (BIGOPS.has(s)) return 'bigop';
    if (s === '√') return 'sqrt';
    if (OPEN_CH.has(s) || CLOSE_CH.has(s)) return null;
  }
  if (OPNAMES.has(s)) return 'opname';
  return null;
}

/** Corrige les glyphes d'un fragment selon sa police ; peut le découper (grands symboles). */
function fixFrag(f, rawExt) {
  const kind = fontKind(f.font);
  const str = plainMath(f.str ?? '');
  const size = f.size;
  if (kind === 'ext') {
    const chars = [...str];
    if (!chars.length) return [{ ...f, str, kind }];
    const cw = f.w / chars.length;
    return chars.map((c, i) => {
      // espace que PDF.js insère entre deux glyphes (hauteur nulle) : ce n'est pas la grande parenthèse n° 0x20
      if (/\s/.test(c) && !(f.h > 0)) return { ...f, str: c, x: f.x + i * cw, w: cw, kind: 'ext' };
      let code = c.codePointAt(0);
      if (c === '’') code = 0x27;
      else if (c === '‘') code = 0x60;
      // Sans table Unicode dans la police, PDF.js rend le numéro de la glyphe (0x12, 0x28…) : on lit la table de CMEX.
      // Avec une table Unicode, c'est déjà le bon caractère.
      let hit = BIGOPS.has(c) ? { ch: c, role: 'bigop' } : null;
      if (!hit && !rawExt) hit = OPEN_CH.has(c) ? { ch: c, role: 'open' } : CLOSE_CH.has(c) ? { ch: c, role: 'close' } : null;
      if (!hit && code < 0x80) hit = cmex(code);
      const base = { ...f, str: c, x: f.x + i * cw, w: cw, size, kind: 'ext', m: true };
      if (!hit) return base;
      if (hit.role === 'drop' || !hit.ch) return { ...base, str: '', role: 'drop' };
      return { ...base, str: hit.ch, role: hit.role, piece: hit.piece };
    });
  }
  if (kind === 'bb') {
    return [{ ...f, str: [...str].map((c) => BB[c] ?? c).join(''), kind, m: !!str.trim() }];
  }
  const base = { ...f, str, kind, m: !!kind && !!str.trim() };
  const trimmed = str.trim();
  // un symbole ∑, ∫ ou √ au milieu d'un fragment plus long : on le découpe pour pouvoir le traiter seul
  if (trimmed.length > 1 && /[∑∏∐∫∬∭∮⋃⋂⨁⨂⋀⋁⨄√]/.test(trimmed)) {
    const parts = str.split(/([∑∏∐∫∬∭∮⋃⋂⨁⨂⋀⋁⨄√])/u).filter((p) => p !== '');
    const total = [...str].length || 1;
    let x = f.x;
    return parts.map((p) => {
      const w = (f.w * [...p].length) / total;
      const piece = { ...base, str: p, x, w, m: base.m || /^[∑∏∐∫∬∭∮⋃⋂⨁⨂⋀⋁⨄√]$/.test(p) };
      x += w;
      return piece.m || !blank(piece) ? { ...piece, role: roleOfStr(p) } : piece;
    });
  }
  const role = roleOfStr(str);
  return [role ? { ...base, role, m: base.m || role === 'bigop' || role === 'sqrt' } : base];
}

/** Recolle les accents que TeX écrit avant la lettre (« D´ » puis « efinition » → « Définition »). */
function repairAccents(list) {
  for (let i = 0; i + 1 < list.length; i++) {
    const f = list[i];
    if (!isHoriz(f) || !f.str) continue;
    const last = [...f.str.trimEnd()].pop();
    const comb = ACCENTS[last];
    if (!comb || (ASCII_ACCENTS.has(last) && !isCm(f.font))) continue;
    let j = i + 1;
    while (j < list.length && blank(list[j])) j++;
    const g = list[j];
    if (!g || !isHoriz(g)) continue;
    const first = g.str[0];
    if (!/[A-Za-zıȷ]/.test(first)) continue;
    // la lettre est écrite « sous » l'accent : elle commence avant la fin du fragment de l'accent
    if (Math.abs(g.y - f.y) > 0.3 * f.size || g.x >= right(f) - 0.08 * f.size || g.x < f.x - 0.2 * f.size) continue;
    const letter = first === 'ı' ? 'i' : first === 'ȷ' ? 'j' : first;
    const composed = (letter + comb).normalize('NFC');
    f.str = f.str.trimEnd().slice(0, -last.length) + composed;
    const cut = 0.5 * g.size;
    g.str = g.str.slice(1);
    g.x += cut;
    g.w = Math.max(0, g.w - cut);
  }
}

// ------------------------------------------------------------------ LaTeX d'un groupe de fragments
function pieceTex(f) {
  if (f.tex) return f.str;
  const s = f.str.trim();
  if (f.m) return uniToTex(s);
  // texte ordinaire (police non mathématique) : les vrais mots sont du texte, pas des variables
  return s
    .split(/(\p{L}{2,})/u)
    .map((part, i) => (i % 2 && !isFunc(part) && (part.length >= 3 || SHORT_WORDS.has(part.toLowerCase())) ? `\\text{${part}}` : uniToTex(part)))
    .join('');
}
const SHORT_WORDS = new Set(['si', 'et', 'ou', 'où', 'de', 'du', 'on', 'il', 'en', 'un', 'le', 'la', 'à']);
const glue = (a, b) => (a && /[A-Za-z}]$/.test(a) && /^[A-Za-z\\]/.test(b) ? ' ' : /\d$/.test(a) && /^\d/.test(b) ? '\\, ' : '');

/** LaTeX d'un groupe de fragments (exposants et indices compris), lus de gauche à droite. */
function texOf(members) {
  const fr = members.filter((f) => !blank(f) && f.role !== 'drop').sort((a, b) => a.x - b.x || a.y - b.y);
  if (!fr.length) return '';
  const maxSize = Math.max(...fr.map((f) => f.size));
  const B = median(fr.filter((f) => f.size >= 0.88 * maxSize).map((f) => f.y));
  let out = '';
  let sup = '';
  let sub = '';
  let base = false;
  const flush = () => {
    if (sub) out += `_{${sub}}`;
    if (sup) out += `^{${sup}}`;
    sup = sub = '';
  };
  for (const f of fr) {
    const piece = pieceTex(f);
    if (!piece) continue;
    const small = f.size <= 0.86 * maxSize && base;
    const dy = f.y - B;
    if (small && dy < -0.12 * maxSize) sup += glue(sup, piece) + piece;
    else if (small && dy > 0.1 * maxSize) sub += glue(sub, piece) + piece;
    else {
      flush();
      out += glue(out, piece) + piece;
      base = true;
    }
  }
  flush();
  return out.trim();
}

const extent = (fr) => ({ x1: Math.min(...fr.map((f) => f.x)), x2: Math.max(...fr.map(right)) });
const maxSizeOf = (fr) => Math.max(...fr.map((f) => f.size));

// ------------------------------------------------------------------ analyse d'une page
/**
 * @param {Frag[]} input fragments d'une page, dans l'ordre du flux (font = nom réel de la police, si connu)
 * @param {Rule[]} [rules] traits horizontaux de la page
 * @returns {{frags: import('./pdftext.js').Frag[], math: boolean, structures: number}}
 *   math : la page contient des formules ; structures : nombre de fractions/racines/sommes… reconstruites
 */
export function prepareFrags(input, rules = []) {
  const list = [];
  const rawExt = input.some((f) => fontKind(f.font) === 'ext' && /[\u0000-\u001f]/.test(f.str ?? ''));
  for (const f of input) {
    if (isHoriz(f) && typeof f.str === 'string') list.push(...fixFrag(f, rawExt));
    else list.push({ ...f });
  }
  repairAccents(list);
  const isMath = list.some((f) => f.kind || f.role);
  list.forEach((f, i) => (f.i = i));
  if (!isMath) return { frags: list.map(clean), math: false, structures: 0 };
  // Variables écrites dans une police de texte en italique (Times, Equation Editor de Word…) : sur une page de maths,
  // une ou deux lettres en italique sont des variables
  for (const f of list) if (!f.m && ITALIC.test(f.font || '') && /^\p{L}{1,2}$/u.test(f.str.trim())) f.m = true;

  const ctx = { list, structures: 0, seq: 0 };
  collapseBars(ctx, rules);
  collapseOperators(ctx);
  collapseCases(ctx);
  fixDelimiters(ctx);

  const out = list
    .filter((f) => !f.dead && f.role !== 'drop')
    .sort((a, b) => a.i - b.i)
    .map(clean);
  return { frags: out, math: true, structures: ctx.structures };
}

const live = (ctx) => ctx.list.filter((f) => !f.dead && !blank(f) && isHoriz(f) && f.role !== 'drop');

function synth(ctx, members, tex, { x, w, y, size }) {
  const used = members.filter((m) => m.i !== undefined);
  const i = Math.min(...used.map((m) => m.i)) - 0.001 * ++ctx.seq;
  for (const m of members) m.dead = true;
  // les espaces enfermés dans la structure disparaissent avec elle
  for (const f of ctx.list) if (!f.dead && blank(f) && f.y >= y - 2.5 * size && f.y <= y + 2.5 * size && f.x >= x - 0.1 && right(f) <= x + w + 0.1 && f.i > i) f.dead = true;
  ctx.list.push({ str: tex, tex: true, x, w, y, size, dx: 1, dy: 0, i });
  ctx.structures++;
}

/** Ligne de base et corps du texte voisin d'un trait (ce qui est écrit à côté de la fraction). */
function mainLine(ctx, members, x1, x2, ry, minSize) {
  let best = null;
  for (const f of live(ctx)) {
    if (members.includes(f) || f.size < minSize) continue;
    const d = f.y - ry;
    if (d < -0.1 * f.size || d > 0.65 * f.size) continue;
    const gap = Math.max(f.x - x2, x1 - right(f));
    if (gap < -0.2 || gap > 2.5 * f.size) continue;
    if (!best || gap < best.gap) best = { gap, y: f.y, size: f.size };
  }
  return best;
}

function collapseBars(ctx, rules) {
  const bars = rules.slice().sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));
  for (const r of bars) {
    const len = r.x2 - r.x1;
    if (len < 2.5) continue;
    const frags = live(ctx);

    // --- racine : un « √ » juste avant le trait, le radicande dessous
    const sq = frags.find((f) => f.role === 'sqrt' && Math.abs(right(f) - r.x1) <= 1.2 + 0.2 * f.size && f.y >= r.y - 0.5 * f.size && f.y <= r.y + 1.3 * f.size);
    if (sq) {
      const body = frags.filter(
        (f) => f !== sq && f.y > r.y - 0.1 * f.size && f.y - r.y < 2.0 * f.size && f.x >= r.x1 - 0.4 * f.size && right(f) <= r.x2 + 0.4 * f.size
      );
      if (body.length) {
        // indice de la racine (∛, racine n-ième) : petit, tout contre le signe
        const idx = frags.filter((f) => f !== sq && !body.includes(f) && f.size <= 0.8 * sq.size && right(f) > sq.x && right(f) <= sq.x + 0.9 * sq.w && f.x >= sq.x - 0.3 * sq.size && f.x < sq.x + 0.4 * sq.w && f.y < sq.y + 0.2 * sq.size && f.y > sq.y - 1.0 * sq.size);
        const B = median(body.map((f) => f.y));
        const S = maxSizeOf(body.filter((f) => f.size >= 0.88 * maxSizeOf(body)));
        const inner = texOf(body);
        const tex = idx.length ? `\\sqrt[${texOf(idx)}]{${inner}}` : `\\sqrt{${inner}}`;
        const mem = [sq, ...body, ...idx];
        const e = extent(mem);
        synth(ctx, mem, tex, { x: Math.min(e.x1, sq.x), w: Math.max(r.x2, e.x2) - Math.min(e.x1, sq.x), y: B, size: S });
        continue;
      }
    }

    // --- fraction : numérateur au-dessus, dénominateur au-dessous, tous deux centrés sur le trait
    const nearestLine = (fr) => {
      if (!fr.length) return fr;
      const y0 = fr.reduce((best, f) => (Math.abs(f.y - r.y) < Math.abs(best - r.y) ? f.y : best), fr[0].y);
      return fr.filter((f) => Math.abs(f.y - y0) <= 0.8 * f.size);
    };
    const num = nearestLine(frags.filter((f) => r.y - f.y >= 0.04 * f.size && r.y - f.y <= 2.0 * f.size + 1 && f.x >= r.x1 - 0.7 * f.size && right(f) <= r.x2 + 0.7 * f.size));
    const den = nearestLine(frags.filter((f) => f.y - r.y >= 0.35 * f.size && f.y - r.y <= 2.4 * f.size && f.x >= r.x1 - 0.7 * f.size && right(f) <= r.x2 + 0.7 * f.size));
    if (!num.length || !den.length) continue;
    const en = extent(num);
    const ed = extent(den);
    const S1 = Math.max(maxSizeOf(num), maxSizeOf(den));
    const widest = Math.max(en.x2 - en.x1, ed.x2 - ed.x1);
    if (Math.abs(len - widest) > 0.9 * S1 + 1) continue; // le trait d'une fraction a la largeur de son plus large membre
    if (Math.abs((en.x1 + en.x2) / 2 - (r.x1 + r.x2) / 2) > 0.2 * len + 0.5 * S1) continue;
    if (Math.abs((ed.x1 + ed.x2) / 2 - (r.x1 + r.x2) / 2) > 0.2 * len + 0.5 * S1) continue;
    if (r.y - Math.max(...num.map((f) => f.y)) > 1.0 * S1) continue;
    const mem = [...num, ...den];
    const near = mainLine(ctx, mem, r.x1, r.x2, r.y, 0.9 * S1);
    const S = near ? near.size : S1;
    const y = near ? near.y : r.y + 0.25 * S;
    synth(ctx, mem, `\\frac{${texOf(num)}}{${texOf(den)}}`, { x: r.x1, w: len, y, size: S });
  }
}

function collapseOperators(ctx) {
  const ops = live(ctx).filter((f) => f.role === 'bigop' || f.role === 'opname');
  for (const op of ops) {
    if (op.dead) continue;
    let S = op.size;
    const frags = live(ctx);
    // ligne de base du terme qui suit (le « k » de ∑ k), à défaut celle du symbole
    const following = (minSize) => {
      let best = null;
      for (const f of frags) {
        if (f === op || f.size < minSize || f.role === 'bigop') continue;
        if (f.x < right(op) - 0.2 * op.size || f.x - right(op) > 2.0 * op.size || Math.abs(f.y - op.y) > 2.3 * op.size) continue;
        const score = Math.max(0, f.x - right(op)) + 0.8 * Math.abs(f.y - op.y);
        if (!best || score < best.score) best = { f, score };
      }
      return best?.f ?? null;
    };
    // (un ∑ « display » est souvent dessiné plus gros que le texte : le corps de référence est celui du terme qui suit)
    const next = following(0.9 * op.size) || (op.role === 'bigop' ? following(0.6 * op.size) : null);
    if (next && next.size < op.size) S = next.size;
    const B = op.role === 'opname' ? op.y : next ? next.y : op.y;
    const isInt = INTEGRALS.has(op.str.trim());
    const cand = frags.filter((f) => f !== op && f.size <= 0.9 * S && f.role !== 'drop' && Math.abs(f.y - B) > 0.45 * S);
    const hit = isInt
      ? (f) => f.x >= op.x + 0.35 * op.w && f.x <= right(op) + 1.3 * S
      : (f) => (f.x + right(f)) / 2 >= op.x - 0.35 * op.w - 0.4 * S && (f.x + right(f)) / 2 <= right(op) + 0.35 * op.w + 0.4 * S;
    // borne du haut / du bas : la bande de fragments la plus proche (la formule de la ligne suivante n'en fait pas partie)
    const band = (fr) => {
      if (!fr.length) return fr;
      const y0 = fr.reduce((m, f) => (Math.abs(f.y - B) < Math.abs(m - B) ? f.y : m), fr[0].y);
      return fr.filter((f) => Math.abs(f.y - y0) <= 0.8 * S);
    };
    const upper = band(cand.filter((f) => hit(f) && f.y < B && B - f.y < 2.2 * S));
    const lower = band(cand.filter((f) => hit(f) && f.y > B && f.y - B < 2.4 * S));
    if (op.role === 'opname') {
      if (!lower.length) continue;
    } else if (!upper.length && !lower.length) continue;
    const name = op.str.trim();
    const head = op.role === 'opname' ? funcTex(name) : uniToTex(name);
    const tex = `${head}${lower.length ? `_{${texOf(lower)}}` : ''}${upper.length ? `^{${texOf(upper)}}` : ''}`;
    const mem = [op, ...upper, ...lower];
    const e = extent(mem);
    synth(ctx, mem, tex, { x: e.x1, w: e.x2 - e.x1, y: B, size: S });
  }
}

/** Grandes parenthèses TeX : posées sur la ligne de base du texte voisin ; l'exposant qui les suit redevient un exposant. */
function fixDelimiters(ctx) {
  const frags = live(ctx);
  const seen = [];
  for (const d of frags) {
    if (d.kind !== 'ext' || (d.role !== 'open' && d.role !== 'close' && d.role !== 'sep')) continue;
    // les morceaux empilés d'une même grande parenthèse n'en font qu'une
    if (d.piece && seen.some((s) => s.role === d.role && Math.abs(s.x - d.x) < 1.5)) {
      d.dead = true;
      continue;
    }
    seen.push(d);
    const S = d.size;
    let ref = null;
    for (const f of frags) {
      if (f === d || f.kind === 'ext' || f.size < 0.9 * S || Math.abs(f.y - d.y) > 2.6 * S) continue;
      const gap = d.role === 'close' ? d.x - right(f) : f.x - right(d);
      if (gap < -0.1 * S || gap > 1.0 * S) continue;
      const score = gap + 0.15 * Math.abs(f.y - d.y);
      if (!ref || score < ref.score) ref = { score, y: f.y };
    }
    if (!ref) continue;
    d.y = ref.y;
    if (d.role !== 'close') continue;
    for (const f of frags) {
      if (f === d || f.size > 0.86 * S || f.x < right(d) - 0.3 * S || f.x > right(d) + 0.8 * S) continue;
      if (Math.abs(f.y - ref.y) <= 0.5 * S || Math.abs(f.y - ref.y) > 1.8 * S) continue;
      f.y = f.y < ref.y ? ref.y - 0.42 * S : ref.y + 0.2 * S;
    }
  }
}

/** Accolade qui regroupe plusieurs équations : « cases ». */
function collapseCases(ctx) {
  for (const br of live(ctx).filter((f) => f.m && f.str.trim() === '{' && f.role !== 'sep')) {
    if (br.dead) continue;
    const S = br.size;
    const inBand = live(ctx).filter((f) => f !== br && f.kind !== 'ext' && f.x >= right(br) - 0.3 * S && f.x <= right(br) + 2.0 * S && f.y >= br.y - 2.7 * S && f.y <= br.y + 2.7 * S);
    if (!inBand.length) continue;
    // lignes de l'accolade : chacune commence tout contre l'accolade, et les lignes se suivent à interligne normal
    const starts = inBand.filter((f) => f.x <= right(br) + 0.7 * S).sort((a, b) => a.y - b.y);
    let rows = [];
    for (const f of starts) {
      const row = rows.find((r) => Math.abs(r.y - f.y) <= 0.35 * S);
      if (row) row.first = row.first.x <= f.x ? row.first : f;
      else rows.push({ y: f.y, first: f });
    }
    // les lignes d'un système commencent toutes au même endroit : on écarte celles qui sont décalées
    const x0 = median(rows.map((r) => r.first.x));
    rows = rows.filter((r) => Math.abs(r.first.x - x0) <= 0.25 * S);
    if (rows.length < 2) continue;
    // on garde la suite de lignes la plus proche de l'accolade (écart entre deux lignes ≤ 2 corps)
    rows.sort((a, b) => a.y - b.y);
    const mid = rows.reduce((best, r, i) => (Math.abs(r.y - br.y) < Math.abs(rows[best].y - br.y) ? i : best), 0);
    let lo = mid;
    let hi = mid;
    while (lo > 0 && rows[lo].y - rows[lo - 1].y <= 2.0 * S) lo--;
    while (hi + 1 < rows.length && rows[hi + 1].y - rows[hi].y <= 2.0 * S) hi++;
    rows = rows.slice(lo, hi + 1);
    if (rows.length < 2) continue;
    const members = [];
    const parts = [];
    for (const r of rows) {
      const line = live(ctx)
        .filter((f) => f !== br && f.kind !== 'ext' && Math.abs(f.y - r.y) <= 0.5 * S && f.x >= r.first.x - 0.3)
        .sort((a, b) => a.x - b.x);
      const chain = [];
      let edge = -Infinity;
      for (const f of line) {
        if (chain.length && f.x - edge > 4 * S) break;
        chain.push(f);
        edge = Math.max(edge, right(f));
      }
      // exposants et indices de la ligne (un peu plus haut ou plus bas) suivent leur ligne
      const scripts = live(ctx).filter((f) => !chain.includes(f) && f !== br && f.size <= 0.86 * S && Math.abs(f.y - r.y) <= 0.8 * S && f.x >= r.first.x && f.x <= edge + 0.2 * S);
      const all = [...chain, ...scripts];
      members.push(...all);
      parts.push(texOf(all));
    }
    if (parts.some((p) => !p)) continue;
    const e = extent([br, ...members]);
    synth(ctx, [br, ...members], `\\begin{cases} ${parts.join(' \\\\ ')} \\end{cases}`, { x: e.x1, w: e.x2 - e.x1, y: median(rows.map((r) => r.y)), size: S });
  }
}
