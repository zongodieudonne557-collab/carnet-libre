// Version PC : les règles du processus principal (fichiers servis, liens, autorisations, réseau, fenêtre, menus)
// sont écrites en fonctions simples, testées ici sans lancer Electron.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import { desktop, isDesktop, printPage, savePagePdf } from '../../src/desktop.js';

const require = createRequire(import.meta.url);
const files = require('../../desktop/lib/files.cjs');
const policy = require('../../desktop/lib/policy.cjs');
const wstate = require('../../desktop/lib/windowstate.cjs');
const menus = require('../../desktop/lib/menu.cjs');

const ROOT = join(sep, 'paquet', 'app');
const ok = (u) => files.resolveRequest(ROOT, u);

test('fichiers : une adresse de l’appli devient un fichier du paquet, rien d’autre', () => {
  assert.deepEqual(ok('app://carnet-libre/index.html'), { file: join(ROOT, 'index.html') });
  assert.deepEqual(ok('app://carnet-libre/'), { file: join(ROOT, 'index.html') });
  assert.deepEqual(ok('app://carnet-libre/src/ui/dom.js?v=2#x'), { file: join(ROOT, 'src', 'ui', 'dom.js') });
  assert.deepEqual(ok('app://carnet-libre/vendor/tesseract/fra.traineddata.gz'), { file: join(ROOT, 'vendor', 'tesseract', 'fra.traineddata.gz') });
  assert.deepEqual(ok('app://carnet-libre/src/caf%C3%A9.js'), { file: join(ROOT, 'src', 'café.js') });
});

test('fichiers : tout ce qui sort du paquet ou n’est pas l’appli est refusé', () => {
  const refused = (u) => assert.ok('status' in ok(u), `${u} doit être refusé`);
  refused('app://autre-hote/index.html');
  refused('https://carnet-libre/index.html');
  refused('file:///etc/passwd');
  refused('app://carnet-libre/package.json');
  refused('app://carnet-libre/sw.js');
  refused('app://carnet-libre/test/fixtures/photo.png');
  refused('app://carnet-libre/node_modules/x/index.js');
  refused('app://carnet-libre/src/../package.json'.replace('/..', '/%2e%2e')); // encodé : le navigateur ne le simplifie pas
  refused('app://carnet-libre/src/%2e%2e/%2e%2e/etc/passwd');
  refused('app://carnet-libre/src/..%2f..%2fetc/passwd');
  refused('app://carnet-libre/src/a%5Cb.js'); // barre oblique inverse
  refused('app://carnet-libre/src/a%00.js'); // octet nul
  refused('app://carnet-libre/%zz');
  assert.ok([403, 404].includes(ok('app://carnet-libre/src/%2e%2e/%2e%2e/etc/passwd').status)); // l'analyseur d'adresses simplifie déjà « %2e%2e »
  assert.equal(ok('app://carnet-libre/src/..%2f..%2fetc/passwd').status, 403);
  assert.equal(ok('app://carnet-libre/package.json').status, 404);
  assert.equal(ok('pas une adresse').status, 400);
});

test('fichiers : types donnés explicitement (jamais devinés par Windows)', () => {
  const t = (f) => files.mimeOf(f);
  assert.equal(t('a/b.js'), 'text/javascript; charset=utf-8');
  assert.equal(t('x.MJS'), 'text/javascript; charset=utf-8');
  assert.equal(t('x.css'), 'text/css; charset=utf-8');
  assert.equal(t('x.wasm'), 'application/wasm');
  assert.equal(t('x.woff2'), 'font/woff2');
  assert.equal(t('manifest.webmanifest'), 'application/manifest+json; charset=utf-8');
  assert.equal(t('fra.traineddata.gz'), 'application/gzip');
  assert.equal(t('inconnu.xyz'), 'application/octet-stream');
});

test('fichiers : la politique de sécurité de index.html est relue pour être appliquée aussi aux workers', () => {
  const html = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; connect-src \'self\' http://localhost:*">';
  assert.equal(files.readCsp(html), "default-src 'none'; connect-src 'self' http://localhost:*");
  assert.equal(files.readCsp('<html></html>'), '');
});

test('liens : seuls http, https et mail sortent vers le navigateur du système', () => {
  assert.equal(policy.externalTarget('https://example.org/a?b=1'), 'https://example.org/a?b=1');
  assert.equal(policy.externalTarget('http://example.org'), 'http://example.org/');
  assert.equal(policy.externalTarget('mailto:moi@example.org'), 'mailto:moi@example.org');
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,<b>', 'app://carnet-libre/x', 'ftp://x', 'smb://x/y', 'n’importe quoi', '', null]) assert.equal(policy.externalTarget(bad), null, String(bad));
  assert.equal(policy.isAppUrl('app://carnet-libre/index.html'), true);
  assert.equal(policy.isAppUrl('app://carnet-libre'), true);
  assert.equal(policy.isAppUrl('app://carnet-libre.evil.org/'), false);
  assert.equal(policy.isAppUrl('https://carnet-libre/'), false);
});

test('autorisations : presse-papiers et plein écran pour l’appli, rien d’autre (ni caméra, ni micro, ni position)', () => {
  const app = 'app://carnet-libre/index.html';
  assert.equal(policy.permissionAllowed('clipboard-sanitized-write', app), true);
  assert.equal(policy.permissionAllowed('fullscreen', app), true);
  for (const p of ['media', 'geolocation', 'notifications', 'clipboard-read', 'midi', 'openExternal', 'hid', 'serial', 'usb']) assert.equal(policy.permissionAllowed(p, app), false, p);
  assert.equal(policy.permissionAllowed('fullscreen', 'https://example.org/'), false);
});

const CSP = "default-src 'none'; connect-src 'self' http://localhost:* http://127.0.0.1:* https://api.groq.com https://generativelanguage.googleapis.com https://openrouter.ai https://api.mistral.ai; frame-src 'none'";

test('réseau : seules les adresses de « connect-src » (IA choisie, IA locale) peuvent être jointes', () => {
  const hosts = policy.parseConnectSrc(CSP);
  assert.equal(hosts.length, 6);
  const ok = (u) => policy.requestAllowed(u, hosts);
  assert.equal(ok('app://carnet-libre/src/main.js'), true);
  assert.equal(ok('blob:app://carnet-libre/1234'), true);
  assert.equal(ok('data:image/png;base64,AAAA'), true);
  assert.equal(ok('devtools://devtools/bundled/x.js'), true);
  assert.equal(ok('http://localhost:11434/api/chat'), true);
  assert.equal(ok('http://127.0.0.1:8080/v1/chat/completions'), true);
  assert.equal(ok('https://api.groq.com/openai/v1/chat/completions'), true);
  assert.equal(ok('https://openrouter.ai/api/v1/models'), true);
  assert.equal(ok('https://example.org/'), false);
  assert.equal(ok('https://api.groq.com.evil.org/'), false);
  assert.equal(ok('http://api.groq.com/'), false, 'pas de version non chiffrée');
  assert.equal(ok('https://localhost/'), false, 'localhost n’est autorisé qu’en http');
  assert.equal(ok('https://www.google-analytics.com/collect'), false);
  assert.equal(ok('ws://example.org/'), false);
  assert.equal(ok('ftp://example.org/'), false);
  assert.equal(ok('file:///etc/passwd'), false);
  assert.equal(ok('pas une adresse'), false);
  assert.deepEqual(policy.parseConnectSrc("default-src 'none'"), [], 'sans liste, rien n’est autorisé');
});

test('fenêtre : taille et place lues dans un fichier peut-être abîmé, jamais hors de l’écran', () => {
  const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }];
  assert.deepEqual(wstate.sanitizeState(null, screens), { width: 1180, height: 800, maximized: false });
  assert.deepEqual(wstate.sanitizeState({ width: 900, height: 700, x: 100, y: 50, maximized: true }, screens), { width: 900, height: 700, maximized: true, x: 100, y: 50 });
  assert.equal(wstate.sanitizeState({ width: 10, height: 10 }, screens).width, 520, 'jamais plus petite que le minimum');
  assert.equal(wstate.sanitizeState({ width: 99999, height: 99999 }, screens).width, 10000);
  assert.equal('x' in wstate.sanitizeState({ width: 900, height: 700, x: 5000, y: 50 }, screens), false, 'écran débranché : position oubliée');
  assert.equal('x' in wstate.sanitizeState({ width: 900, height: 700, x: -880, y: 0 }, screens), false);
  assert.ok('x' in wstate.sanitizeState({ width: 900, height: 700, x: -700, y: 10 }, screens), 'dépasser un peu à gauche reste visible');
  assert.deepEqual(wstate.sanitizeState({ width: 'large', height: NaN, x: 'a', y: null, maximized: 'oui' }, screens), { width: 1180, height: 800, maximized: false });
  assert.deepEqual(wstate.sanitizeState('n’importe quoi', screens), { width: 1180, height: 800, maximized: false });
  const second = [...screens, { x: 1920, y: 0, width: 1280, height: 1024 }];
  assert.ok('x' in wstate.sanitizeState({ width: 900, height: 700, x: 2100, y: 40 }, second), 'second écran branché');
});

test('menus : tout est en français et les raccourcis de copier-coller sont là', () => {
  const calls = [];
  const actions = Object.fromEntries(['print', 'savePdf', 'releases', 'project', 'devtools', 'about'].map((k) => [k, () => calls.push(k)]));
  const tpl = menus.buildMenuTemplate({ actions });
  assert.deepEqual(tpl.map((m) => m.label), ['Fichier', 'Édition', 'Affichage', 'Fenêtre', 'Aide']);
  const flat = tpl.flatMap((m) => m.submenu);
  for (const role of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'zoomIn', 'zoomOut', 'resetZoom', 'togglefullscreen', 'quit']) assert.ok(flat.some((i) => i.role === role), role);
  assert.ok(flat.every((i) => i.type === 'separator' || /^[A-ZÉÀ]/.test(i.label)), 'chaque entrée a un libellé français');
  const pdf = flat.find((i) => /PDF/.test(i.label));
  pdf.click();
  flat.find((i) => /^Imprimer/.test(i.label)).click();
  assert.deepEqual(calls, ['savePdf', 'print']);
  const mac = menus.buildMenuTemplate({ isMac: true, actions });
  assert.equal(mac[0].label, 'Carnet Libre');
});

test('clic droit : couper/copier/coller dans un champ, suggestions d’orthographe, lien', () => {
  const chosen = [];
  const t = (params) => menus.buildContextTemplate({ params, replaceMisspelling: (s) => chosen.push(['remplacer', s]), openLink: (u) => chosen.push(['lien', u]) });
  assert.deepEqual(t({}), []);
  assert.deepEqual(t({ selectionText: 'x' }).map((i) => i.role), ['copy', 'selectAll']);
  const field = t({ isEditable: true, editFlags: { canCut: false, canCopy: false, canPaste: true } });
  assert.deepEqual(field.filter((i) => i.role).map((i) => [i.role, i.enabled]), [['cut', false], ['copy', false], ['paste', true], ['selectAll', undefined]]);
  const spell = t({ isEditable: true, misspelledWord: 'bonjoure', dictionarySuggestions: ['bonjour', 'bonjours', 'a', 'b', 'c', 'd'], editFlags: {} });
  assert.equal(spell.filter((i) => !i.role && i.type !== 'separator').length, 5, 'cinq suggestions au plus');
  spell[0].click();
  const link = t({ linkURL: 'https://example.org/' });
  link[0].click();
  assert.deepEqual(chosen, [['remplacer', 'bonjour'], ['lien', 'https://example.org/']]);
});

test('appli : hors de la version PC, rien ne change (imprimer = fenêtre d’impression du navigateur)', async () => {
  assert.equal(desktop(), null);
  assert.equal(isDesktop(), false);
  let printed = 0;
  globalThis.print = () => printed++;
  assert.equal(await printPage(), true);
  assert.equal(printed, 1);
  assert.deepEqual(await savePagePdf(), { ok: false, unsupported: true });
  delete globalThis.print;
});

test('appli : dans la version PC, imprimer et PDF passent par la fenêtre de l’ordinateur', async () => {
  const calls = [];
  globalThis.carnetDesktop = { version: '1.2.3', print: async () => (calls.push('print'), { ok: true }), savePdf: async () => (calls.push('pdf'), { ok: true, path: 'x.pdf' }) };
  try {
    assert.equal(isDesktop(), true);
    assert.equal(await printPage(), true);
    assert.deepEqual(await savePagePdf(), { ok: true, path: 'x.pdf' });
    globalThis.carnetDesktop.print = async () => ({ ok: false });
    assert.equal(await printPage(), false, 'impression annulée ou impossible');
    globalThis.carnetDesktop.print = async () => {
      throw new Error('boum');
    };
    assert.equal(await printPage(), false);
    globalThis.carnetDesktop.savePdf = async () => {
      throw new Error('boum');
    };
    assert.deepEqual(await savePagePdf(), { ok: false });
    assert.deepEqual(calls, ['print', 'pdf']);
  } finally {
    delete globalThis.carnetDesktop;
  }
});
