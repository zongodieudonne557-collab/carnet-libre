// Installation de l'appli : détection du navigateur, conseils, état et bouton d'installation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectBrowser, installAdvice, installState, isStandalone, onInstallChange, promptInstall, watchInstall } from '../../src/install.js';

const UA = {
  chromeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
  firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  chromeLinux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
};

test('détection du navigateur et du système', () => {
  assert.deepEqual(detectBrowser(UA.chromeWin), { browser: 'chrome', os: 'windows', mobile: false });
  assert.deepEqual(detectBrowser(UA.edgeWin), { browser: 'edge', os: 'windows', mobile: false });
  assert.deepEqual(detectBrowser(UA.firefoxWin), { browser: 'firefox', os: 'windows', mobile: false });
  assert.deepEqual(detectBrowser(UA.safariMac), { browser: 'safari', os: 'mac', mobile: false });
  assert.deepEqual(detectBrowser(UA.chromeAndroid), { browser: 'chrome', os: 'android', mobile: true });
  assert.deepEqual(detectBrowser(UA.safariIphone), { browser: 'safari', os: 'ios', mobile: true });
  assert.deepEqual(detectBrowser(UA.chromeLinux), { browser: 'chrome', os: 'linux', mobile: false });
  // iPad récent : se présente comme un Mac, mais a un écran tactile
  assert.equal(detectBrowser(UA.safariMac, { maxTouchPoints: 5 }).os, 'ios');
  assert.deepEqual(detectBrowser(''), { browser: 'other', os: 'other', mobile: false });
});

test('conseils d’installation : un texte utile pour chaque navigateur, jamais vide', () => {
  for (const [name, ua] of Object.entries(UA)) {
    const a = installAdvice(detectBrowser(ua));
    assert.ok(a.title && a.steps.length >= 1, name);
    assert.ok(a.steps.every((s) => typeof s === 'string' && s.length > 10), name);
  }
  assert.match(installAdvice(detectBrowser(UA.edgeWin)).steps.join(' '), /Applications/);
  assert.match(installAdvice(detectBrowser(UA.chromeWin)).steps.join(' '), /Installer/);
  assert.match(installAdvice(detectBrowser(UA.safariMac)).steps.join(' '), /Dock/);
  assert.match(installAdvice(detectBrowser(UA.safariIphone)).steps.join(' '), /écran d’accueil/);
  assert.equal(installAdvice(detectBrowser(UA.firefoxWin)).supported, false);
  const insecure = installAdvice(detectBrowser(UA.chromeWin), { secure: false });
  assert.equal(insecure.supported, false);
  assert.match(insecure.steps[0], /https:\/\/|localhost/);
});

/** Fausse fenêtre : écouteurs, matchMedia, navigator. */
function fakeWin({ standalone = false, ua = UA.chromeWin, secure = true } = {}) {
  const handlers = {};
  return {
    isSecureContext: secure,
    navigator: { userAgent: ua, maxTouchPoints: 0 },
    matchMedia: (q) => ({ matches: standalone && q.includes('standalone') }),
    addEventListener: (type, fn) => (handlers[type] ??= []).push(fn),
    fire: (type, ev = {}) => (handlers[type] ?? []).forEach((fn) => fn(ev)),
  };
}

test('« standalone » : la fenêtre de l’appli installée est reconnue', () => {
  assert.equal(isStandalone(fakeWin({ standalone: true })), true);
  assert.equal(isStandalone(fakeWin({ standalone: false })), false);
  assert.equal(isStandalone({ matchMedia: () => ({ matches: false }), navigator: { standalone: true } }), true); // Safari iOS
  assert.equal(isStandalone({}), false);
});

test('bouton d’installation : l’événement est gardé, le clic ouvre la fenêtre du navigateur, une seule fois', async () => {
  const win = fakeWin();
  const seen = [];
  const off = onInstallChange((st) => seen.push(st.canPrompt));
  watchInstall(win);
  assert.equal(installState(win).canPrompt, false);
  assert.equal(await promptInstall(), 'unavailable');

  let prevented = false;
  let prompted = 0;
  win.fire('beforeinstallprompt', {
    preventDefault: () => (prevented = true),
    prompt: async () => prompted++,
    userChoice: Promise.resolve({ outcome: 'accepted' }),
  });
  assert.equal(prevented, true, 'la bannière automatique est remplacée par notre bouton');
  assert.equal(installState(win).canPrompt, true);
  assert.equal(await promptInstall(), 'accepted');
  assert.equal(prompted, 1);
  assert.equal(installState(win).canPrompt, false, 'un événement ne sert qu’une fois');
  assert.equal(await promptInstall(), 'unavailable');
  assert.deepEqual(seen, [true, false]);

  // refus
  win.fire('beforeinstallprompt', { preventDefault() {}, prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed' }) });
  assert.equal(await promptInstall(), 'dismissed');

  // installation faite depuis le menu du navigateur
  assert.equal(installState(win).installed, false);
  win.fire('appinstalled');
  assert.equal(installState(win).installed, true);
  off();
});
