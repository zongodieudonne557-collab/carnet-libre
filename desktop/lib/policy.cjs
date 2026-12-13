'use strict';
// Ce que la fenêtre a le droit de faire : où elle peut aller, ce qu'elle peut demander, et ce qui peut sortir sur Internet.
const { ORIGIN } = require('./files.cjs');

/** Adresse de l'appli elle-même ? */
const isAppUrl = (url) => typeof url === 'string' && (url === ORIGIN || url.startsWith(ORIGIN + '/'));

/**
 * Un lien cliqué ne reste jamais dans la fenêtre de l'appli : s'il est sûr, on l'ouvre dans le navigateur de l'ordinateur.
 * @returns {string|null} l'adresse à ouvrir dans le navigateur, ou null pour refuser (file:, javascript:, data:…)
 */
function externalTarget(url) {
  let u;
  try {
    u = new URL(String(url));
  } catch {
    return null;
  }
  if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') return u.href;
  return null;
}

// Seules deux autorisations sont accordées, et seulement à l'appli : copier dans le presse-papiers, passer en plein écran.
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write', 'fullscreen']);
const permissionAllowed = (permission, requestingUrl) => ALLOWED_PERMISSIONS.has(permission) && isAppUrl(requestingUrl);

/**
 * Lit la liste « connect-src » de la politique de sécurité : les seuls endroits d'où l'appli peut parler à Internet
 * (IA en ligne choisies, IA locale sur l'ordinateur).
 */
function parseConnectSrc(csp) {
  const m = /(?:^|;)\s*connect-src\s+([^;]+)/i.exec(String(csp));
  if (!m) return [];
  return m[1]
    .trim()
    .split(/\s+/)
    .filter((s) => /^https?:\/\//i.test(s))
    .map((s) => {
      const u = new URL(s.replace(':*', ':0'));
      return { protocol: u.protocol, hostname: u.hostname, port: /:\*$/.test(s) ? '*' : u.port };
    });
}

/**
 * Une requête sortante est-elle permise ? Les fichiers de l'appli, les données locales (blob:, data:) et les outils de
 * développement oui ; Internet seulement vers les adresses de « connect-src ». Le reste est coupé.
 */
function requestAllowed(url, allowedHosts) {
  let u;
  try {
    u = new URL(String(url));
  } catch {
    return false;
  }
  if (['app:', 'blob:', 'data:', 'devtools:'].includes(u.protocol)) return true;
  if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'ws:' || u.protocol === 'wss:') {
    const proto = u.protocol === 'ws:' ? 'http:' : u.protocol === 'wss:' ? 'https:' : u.protocol;
    return allowedHosts.some((a) => a.protocol === proto && a.hostname === u.hostname && (a.port === '*' || a.port === u.port));
  }
  return false;
}

module.exports = { isAppUrl, externalTarget, permissionAllowed, parseConnectSrc, requestAllowed, ALLOWED_PERMISSIONS };
