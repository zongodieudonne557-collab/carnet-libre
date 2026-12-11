// Formules d'un PDF, côté texte : repère les passages mathématiques d'une ligne et les écrit en LaTeX.
//
// Module pur (aucune dépendance) : pdftext.js y marque le texte venant d'une police de maths (MK) ou déjà
// écrit en LaTeX par mathpdf.js (T0 … T1), puis `finalizeMath` en fait des `$…$` (ou `$$…$$` si la ligne
// ne contient que la formule). Les marques n'apparaissent jamais dans le texte final.
//
// Principe : on ne transforme que les lignes qui portent une marque, et seulement les suites de « mots
// mathématiques » (symboles, chiffres, lettres seules, mots marqués) qui contiennent au moins un signe sûr.
// Dans le doute, le texte reste tel qu'il était (Unicode lisible) : une formule laissée telle quelle vaut
// mieux qu'une formule mal convertie.

export const MK = '\uE002'; // « ce qui suit vient d'une police de maths »
export const T0 = '\uE000'; // début d'un morceau déjà écrit en LaTeX
export const T1 = '\uE001'; // fin de ce morceau
const MARKS = /[\uE000-\uE002]/g;
const HAS_MARK = /[\uE000-\uE002]/;

/** Retire toute marque (texte sans mise en forme mathématique). */
export const stripMarks = (s) => s.replace(MARKS, '');

// ------------------------------------------------------------------ tables
const SUPC = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', ⁿ: 'n', ⁱ: 'i' };
const SUBC = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')', ₙ: 'n', ᵢ: 'i', ⱼ: 'j', ₓ: 'x', ₐ: 'a', ₑ: 'e', ₖ: 'k', ₘ: 'm', ₚ: 'p', ₛ: 's', ₜ: 't' };
const SCRIPT_RE = /([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ]+)|([₀-₉₊₋₌₍₎ₙᵢⱼₓₐₑₖₘₚₛₜ]+)|\^\(([^()]*)\)|_\(([^()]*)\)/gu;

const GREEK = {
  α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ϵ: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ϑ: 'vartheta', ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi',
  π: 'pi', ϖ: 'varpi', ρ: 'rho', ϱ: 'varrho', σ: 'sigma', ς: 'varsigma', τ: 'tau', υ: 'upsilon', φ: 'varphi', ϕ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega',
  Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega', µ: 'mu',
};

const SYMBOLS = {
  '−': '-', '–': '-', '×': '\\times', '÷': '\\div', '±': '\\pm', '∓': '\\mp', '·': '\\cdot', '⋅': '\\cdot', '∗': '*', '∘': '\\circ', '•': '\\bullet',
  '≤': '\\le', '≥': '\\ge', '⩽': '\\le', '⩾': '\\ge', '≠': '\\ne', '≈': '\\approx', '≃': '\\simeq', '≅': '\\cong', '∼': '\\sim', '≡': '\\equiv', '∝': '\\propto', '≪': '\\ll', '≫': '\\gg',
  '∈': '\\in', '∉': '\\notin', '∋': '\\ni', '⊂': '\\subset', '⊆': '\\subseteq', '⊃': '\\supset', '⊇': '\\supseteq', '⊄': '\\not\\subset', '∪': '\\cup', '∩': '\\cap', '∅': '\\emptyset', '∖': '\\setminus',
  '→': '\\to', '←': '\\leftarrow', '↔': '\\leftrightarrow', '⇒': '\\Rightarrow', '⇐': '\\Leftarrow', '⇔': '\\Leftrightarrow', '↦': '\\mapsto', '⟶': '\\longrightarrow', '⟹': '\\Longrightarrow', '⟺': '\\Longleftrightarrow', '↑': '\\uparrow', '↓': '\\downarrow',
  '∞': '\\infty', '∀': '\\forall', '∃': '\\exists', '∄': '\\nexists', '∂': '\\partial', '∇': '\\nabla', '′': "'", '″': "''", '‴': "'''", '∧': '\\wedge', '∨': '\\vee', '¬': '\\neg', '⊕': '\\oplus', '⊗': '\\otimes',
  '⊥': '\\perp', '∥': '\\parallel', '∣': '|', '‖': '\\|', '∠': '\\angle', '△': '\\triangle', '°': '^{\\circ}', '…': '\\ldots', '⋯': '\\cdots', '⋮': '\\vdots', '⋱': '\\ddots', '∴': '\\therefore', '∵': '\\because',
  '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint', '⋃': '\\bigcup', '⋂': '\\bigcap', '⨁': '\\bigoplus', '⨂': '\\bigotimes', '⋀': '\\bigwedge', '⋁': '\\bigvee',
  '√': '\\surd', 'ℓ': '\\ell', 'ℏ': '\\hbar', ℕ: '\\mathbb{N}', ℤ: '\\mathbb{Z}', ℚ: '\\mathbb{Q}', ℝ: '\\mathbb{R}', ℂ: '\\mathbb{C}', ℙ: '\\mathbb{P}', ℍ: '\\mathbb{H}', 'ℵ': '\\aleph',
  '⟨': '\\langle', '⟩': '\\rangle', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil', '{': '\\{', '}': '\\}', '%': '\\%', '#': '\\#', '&': '\\&', '\\': '\\backslash', '~': '\\sim', '^': '\\hat{}', '_': '\\_',
  '‐': '-', '‑': '-', '‒': '-', '—': '-', '’': "'", '“': '``', '”': "''", '«': '\\ll', '»': '\\gg', ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ',
};
for (const [ch, name] of Object.entries(GREEK)) SYMBOLS[ch] = `\\${name}`;

const FUNCS = new Set('lim sin cos tan cot sec csc ln log exp max min sup inf det dim ker arg deg gcd mod sinh cosh tanh arcsin arccos arctan Pr pgcd ppcm Im Re cotan limsup liminf'.split(' '));
const FUNC_TEX = { pgcd: '\\operatorname{pgcd}', ppcm: '\\operatorname{ppcm}', Im: '\\operatorname{Im}', Re: '\\operatorname{Re}', cotan: '\\operatorname{cotan}', mod: '\\bmod', limsup: '\\limsup', liminf: '\\liminf' };
export const funcTex = (name) => FUNC_TEX[name] || `\\${name}`;
export const isFunc = (name) => FUNCS.has(name);

// Signes qui n'existent pratiquement qu'en maths : un seul suffit à déclarer un passage mathématique.
const STRONG_RE = /[=≠≤≥<>≈≃≅≡∈∉∋⊂⊆⊃⊇∪∩∅→←↔⇒⇐⇔↦∞∀∃∂∇±∓×÷∑∏∫∬∭∮√∧∨¬⊕⊗⊥∥∠ℓℏℕℤℚℝℂ′″αβγδεϵζηθϑικλμνξπρσςτυφϕχψωΓΔΘΛΞΠΣΦΨΩ⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ₀-₉ₙᵢⱼₓ∘⋅]/u;
const SCRIPTY = /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ₀-₉₊₋₌₍₎ₙᵢⱼₓₐₑₖₘₚₛₜ]|[\^_]\(/u;

// ------------------------------------------------------------------ caractères mathématiques « stylés » (𝑢, 𝐱, 𝕏…)
const ALNUM = [
  [0x1d400, 'bf'], [0x1d434, 'it'], [0x1d468, 'bfit'], [0x1d49c, 'cal'], [0x1d4d0, 'cal'], [0x1d504, 'frak'], [0x1d538, 'bb'], [0x1d56c, 'frak'],
  [0x1d5a0, 'sf'], [0x1d5d4, 'sf'], [0x1d608, 'sf'], [0x1d63c, 'sf'], [0x1d670, 'tt'],
];
const KEEP_STYLE = new Set(['cal', 'frak', 'bb']);
const STYLE_CMD = { cal: 'mathcal', frak: 'mathfrak', bb: 'mathbb' };

/** { ch, style } pour une lettre ou un chiffre mathématique stylé (bloc U+1D400…), sinon null. */
function alnum(cp) {
  if (cp < 0x1d400 || cp > 0x1d7ff) return null;
  if (cp >= 0x1d7ce) {
    const i = cp - 0x1d7ce;
    return { ch: String(i % 10), style: ['bf', 'bb', 'sf', 'sf', 'tt'][Math.floor(i / 10)] };
  }
  for (const [start, style] of ALNUM) {
    if (cp >= start && cp < start + 52) {
      const i = cp - start;
      return { ch: String.fromCharCode(i < 26 ? 65 + i : 97 + i - 26), style };
    }
  }
  return null;
}

/**
 * Remplace les lettres mathématiques stylées par des lettres ordinaires (𝑢 → u), pour un texte lisible
 * et cherchable. Les styles « double barre / calligraphique / gothique » restent tels quels (ℕ, 𝒜…).
 */
export function plainMath(str) {
  if (!/[\u{1d400}-\u{1d7ff}ℎ]/u.test(str)) return str;
  let out = '';
  for (const c of str) {
    const cp = c.codePointAt(0);
    if (c === 'ℎ') out += 'h';
    else if (cp >= 0x1d400 && cp <= 0x1d7ff) {
      const a = alnum(cp);
      out += a ? (KEEP_STYLE.has(a.style) ? c : a.ch) : c.normalize('NFKC');
    } else out += c;
  }
  return out;
}

// ------------------------------------------------------------------ Unicode → LaTeX
function texPlain(s) {
  let out = '';
  const chars = [...s];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const cp = c.codePointAt(0);
    const a = alnum(cp);
    if (a && STYLE_CMD[a.style]) {
      out += `\\${STYLE_CMD[a.style]}{${a.ch}} `;
    } else if (/[A-Za-z]/.test(c)) {
      // suite de lettres : nom de fonction connu (lim, sin…) ou produit de variables
      let j = i;
      while (j < chars.length && /[A-Za-z]/.test(chars[j])) j++;
      const word = chars.slice(i, j).join('');
      if (word.length > 1 && FUNCS.has(word)) out += `${funcTex(word)} `;
      else out += word;
      i = j - 1;
    } else if (SYMBOLS[c] !== undefined) {
      const t = SYMBOLS[c];
      out += /^\\[A-Za-z]/.test(t) ? `${t} ` : t; // (une commande à lettres a besoin d'une espace derrière, pas « \\{ »)
    } else if (c === '$') {
      // pas de « $ » dans une formule : il fermerait la formule
    } else if (/[\p{L}]/u.test(c)) {
      // lettre accentuée ou d'une autre écriture : texte ordinaire dans la formule
      let j = i;
      while (j < chars.length && /\p{L}/u.test(chars[j]) && !/[A-Za-z]/.test(chars[j]) && !GREEK[chars[j]] && !SYMBOLS[chars[j]]) j++;
      out += `\\text{${chars.slice(i, j).join('')}}`;
      i = j - 1;
    } else {
      out += c;
    }
  }
  return out;
}

/** Texte Unicode (avec exposants/indices Unicode ou `^(…)` / `_(…)`) → LaTeX, sans les `$`. */
export function uniToTex(str) {
  const s = plainMathKeep(stripMarks(str));
  let out = '';
  let last = 0;
  SCRIPT_RE.lastIndex = 0;
  for (let m = SCRIPT_RE.exec(s); m; m = SCRIPT_RE.exec(s)) {
    out += texPlain(s.slice(last, m.index));
    if (m[1] !== undefined) out += `^{${texPlain([...m[1]].map((c) => SUPC[c]).join(''))}}`;
    else if (m[2] !== undefined) out += `_{${texPlain([...m[2]].map((c) => SUBC[c]).join(''))}}`;
    else if (m[3] !== undefined) out += `^{${texPlain(m[3])}}`;
    else out += `_{${texPlain(m[4])}}`;
    last = m.index + m[0].length;
  }
  out += texPlain(s.slice(last));
  return out.replace(/\s+/g, ' ').replace(/ ([}^_])/g, '$1').trim();
}
// (les lettres « italiques » 𝑢 sont déjà ramenées à u par mathpdf ; ici on garde les styles reconnus)
const plainMathKeep = (s) => s;

// ------------------------------------------------------------------ mots et suites mathématiques
const WORD_PUNCT = /^[([{|«"'“]+|[)\]}|»"'”.,;:!?]+$/g;
const PROSE_LETTERS = /\p{L}{2,}/u;

/**
 * Classe un mot de la ligne.
 * @returns {{kind: 'tex'|'math'|'prose', seed: boolean, letter: boolean, infix: boolean}}
 */
function classify(tok) {
  if (tok.tex) return { kind: 'tex', seed: true, letter: false, infix: false };
  const raw = tok.s;
  if (tok.mk) return { kind: 'math', seed: true, letter: false, infix: false };
  const core = raw.replace(WORD_PUNCT, '');
  if (!core) {
    // ponctuation, opérateurs, chiffres seuls
    return { kind: 'math', seed: STRONG_RE.test(raw), letter: false, infix: /^[=≠≤≥<>≈∈∉⊂⊆→⇒⇔+−\-×÷±∼≡]$/.test(raw) };
  }
  if (FUNCS.has(core)) return { kind: 'math', seed: false, letter: false, infix: false };
  const noScripts = core.replace(new RegExp(SCRIPTY.source, 'gu'), '');
  if (PROSE_LETTERS.test(noScripts.replace(/[^\p{L}]+/gu, ' ').split(' ').find((w) => w.length >= 2) || '')) return { kind: 'prose', seed: false, letter: false, infix: false };
  const hasScript = SCRIPTY.test(core);
  const letters = noScripts.match(/\p{L}/gu) || [];
  const strong = STRONG_RE.test(raw);
  if (/^[\p{N}\p{P}\p{S}\p{M}]+$/u.test(core)) return { kind: 'math', seed: strong || hasScript, letter: false, infix: false };
  if (letters.length === 1 && core.length <= 8) return { kind: 'math', seed: strong || hasScript || !/[A-Za-z]/.test(letters[0]) , letter: true, infix: false };
  if (letters.length <= 3 && (hasScript || strong)) return { kind: 'math', seed: true, letter: false, infix: false };
  // plusieurs lettres isolées par des symboles : f(x), (u)… ; sinon, c'est un mot de la phrase
  const alpha = core.match(/\p{L}+/gu) || [];
  if (alpha.length && alpha.every((w) => w.length === 1) && core.length <= 14) return { kind: 'math', seed: strong || hasScript, letter: false, infix: false };
  return { kind: 'prose', seed: false, letter: false, infix: false };
}

/** Découpe une ligne en mots ; un morceau LaTeX (T0…T1) est un mot à lui seul. */
function tokenize(text) {
  const toks = [];
  let s = '';
  let mk = false;
  const push = () => {
    if (s) toks.push({ s, tex: false, mk });
    s = '';
    mk = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === T0) {
      push();
      const end = text.indexOf(T1, i);
      toks.push({ s: end < 0 ? text.slice(i + 1) : text.slice(i + 1, end), tex: true, mk: false });
      i = end < 0 ? text.length : end;
    } else if (/\s/.test(c)) push();
    else if (c === MK) mk = true;
    else if (c !== T1) s += c;
  }
  push();
  return toks;
}

const TRAIL = /[.,;:!?]+$/;

/**
 * Transforme les passages mathématiques d'une ligne en `$…$` (ou `$$…$$` si la ligne n'est que formule).
 * Sans marque dans la ligne, le texte est rendu tel quel.
 * @param {string} text
 * @returns {string}
 */
export function finalizeMath(text) {
  if (!HAS_MARK.test(text)) return text;
  const toks = tokenize(text);
  const info = toks.map(classify);
  const out = [];
  let i = 0;
  let allMath = true;
  let seeds = 0;
  while (i < toks.length) {
    if (info[i].kind === 'prose') {
      allMath = false;
      out.push(toks[i].s);
      i++;
      continue;
    }
    let j = i;
    while (j < toks.length && info[j].kind !== 'prose') j++;
    let a = i;
    let b = j; // [a, b)
    // un « a », « y »… seul avant du texte qui n'est pas un opérateur : c'est un mot de la phrase
    while (a < b && info[a].letter && !toks[a].mk && !toks[a].tex && !(a + 1 < b && (info[a + 1].infix || /^[=≠≤≥<>≈∈∉⊂⊆→⇒⇔+−\-×÷±∼≡(]/.test(toks[a + 1].s)))) a++;
    // ponctuation de fin de phrase : hors de la formule
    let tail = '';
    if (b > a && !toks[b - 1].tex) {
      const m = TRAIL.exec(toks[b - 1].s);
      if (m && toks[b - 1].s.length > m[0].length) tail = m[0];
      else if (m && toks[b - 1].s === m[0]) {
        tail = m[0];
        b--;
      }
    }
    const hasSeed = (() => {
      for (let k = a; k < b; k++) if (info[k].seed) return true;
      return false;
    })();
    for (let k = i; k < a; k++) out.push(toks[k].s);
    if (a < b && hasSeed) {
      const body = toks
        .slice(a, b)
        .map((t, k) => (t.tex ? t.s : uniToTex(k === b - a - 1 && tail ? t.s.replace(TRAIL, '') : t.s)))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      for (let k = a; k < b; k++) if (info[k].seed) seeds++;
      out.push({ math: body });
    } else {
      for (let k = a; k < b; k++) out.push(toks[k].s);
      if (a < b) allMath = false;
    }
    if (tail) out.push(tail);
    i = j;
  }
  // La ligne n'est qu'une formule : formule « affichée »
  const maths = out.filter((o) => typeof o === 'object');
  const onlyPunct = out.every((o) => typeof o === 'object' || /^[.,;:!?]*$/.test(o));
  if (allMath && onlyPunct && maths.length === 1 && (toks.length >= 3 || toks.some((t) => t.tex))) {
    return `$$${maths[0].math}$$`;
  }
  let res = '';
  for (const o of out) {
    if (typeof o === 'object') res += `${res && !/\s$/.test(res) ? ' ' : ''}$${o.math}$`;
    else if (/^[.,)\]]+$/.test(o)) res += o;
    else res += `${res && !/\s$/.test(res) ? ' ' : ''}${o}`;
  }
  return stripMarks(res);
}
