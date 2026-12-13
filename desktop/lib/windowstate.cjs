'use strict';
// Taille et place de la fenêtre, gardées d'un lancement à l'autre (sans jamais la laisser hors de l'écran).
const DEFAULTS = { width: 1180, height: 800 };
const MIN = { width: 520, height: 600 };

const num = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * @param {unknown} raw contenu lu dans le fichier (peut être n'importe quoi)
 * @param {{x:number,y:number,width:number,height:number}[]} areas zones de travail des écrans
 */
function sanitizeState(raw, areas = []) {
  const r = raw && typeof raw === 'object' ? /** @type {any} */ (raw) : {};
  const out = {
    width: num(r.width) ? Math.min(Math.max(Math.round(r.width), MIN.width), 10000) : DEFAULTS.width,
    height: num(r.height) ? Math.min(Math.max(Math.round(r.height), MIN.height), 10000) : DEFAULTS.height,
    maximized: r.maximized === true,
  };
  if (num(r.x) && num(r.y)) {
    const x = Math.round(r.x);
    const y = Math.round(r.y);
    // au moins 120 × 80 pixels de la fenêtre doivent tomber sur un écran existant
    const visible = areas.some((a) => Math.min(x + out.width, a.x + a.width) - Math.max(x, a.x) >= 120 && Math.min(y + out.height, a.y + a.height) - Math.max(y, a.y) >= 80);
    if (visible) Object.assign(out, { x, y });
  }
  return out;
}

module.exports = { DEFAULTS, MIN, sanitizeState };
