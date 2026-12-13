'use strict';
// Fichiers de l'appli servis à la fenêtre : adresse app://carnet-libre/…, comme un petit site local.
// Aucun serveur réseau : rien n'écoute sur un port, donc rien d'accessible depuis un autre programme.
const path = require('node:path');

const SCHEME = 'app';
const HOST = 'carnet-libre';
const ORIGIN = `${SCHEME}://${HOST}`;

// Seuls ces éléments, à la racine de l'appli, peuvent être lus par la fenêtre.
const ALLOWED_TOP = new Set(['index.html', 'manifest.webmanifest', 'css', 'src', 'icons', 'vendor', 'LICENSE', 'PRIVACY.md', 'THIRD_PARTY_LICENSES.md']);

// Types donnés par nous (et non devinés par Windows, dont le registre se trompe parfois sur .js ou .wasm).
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
  '.traineddata': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const mimeOf = (file) => MIME[path.extname(String(file)).toLowerCase()] || 'application/octet-stream';

/**
 * Transforme une adresse demandée par la fenêtre en fichier du dossier `root`, ou en refus.
 * @returns {{file: string} | {status: number, message: string}}
 */
function resolveRequest(root, requestUrl) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    return { status: 400, message: 'Adresse invalide' };
  }
  if (url.protocol !== `${SCHEME}:` || url.hostname !== HOST) return { status: 404, message: 'Introuvable' };
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return { status: 400, message: 'Adresse invalide' };
  }
  if (pathname.includes('\0') || pathname.includes('\\')) return { status: 400, message: 'Adresse invalide' };
  if (pathname === '/' || pathname.endsWith('/')) pathname += 'index.html';
  const parts = pathname.split('/').filter((s) => s !== '');
  if (parts.some((s) => s === '..' || s === '.')) return { status: 403, message: 'Refusé' };
  if (!parts.length || !ALLOWED_TOP.has(parts[0])) return { status: 404, message: 'Introuvable' };
  const file = path.join(root, ...parts);
  const rel = path.relative(root, file);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return { status: 403, message: 'Refusé' };
  return { file };
}

/** Lit la politique de sécurité (CSP) écrite dans index.html, pour l'appliquer aussi aux fichiers servis (dont les workers). */
function readCsp(html) {
  const m = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i.exec(String(html));
  return m ? m[1] : '';
}

module.exports = { SCHEME, HOST, ORIGIN, ALLOWED_TOP, mimeOf, resolveRequest, readCsp };
