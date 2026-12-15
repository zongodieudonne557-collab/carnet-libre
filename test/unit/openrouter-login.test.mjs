// Connexion « avec mon compte OpenRouter » : OAuth avec PKCE (module pur, stockage et réseau simulés).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_URL,
  KEYS_URL,
  LoginError,
  MAX_AGE_MS,
  base64url,
  beginLogin,
  buildAuthUrl,
  callbackUrlOf,
  canRedirectBack,
  challengeOf,
  cleanReturnUrl,
  finishLogin,
  markJustConnected,
  randomToken,
  readReturn,
  takeJustConnected,
} from '../../src/ai/openrouter-login.js';

const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), _m: m };
};
const HTTPS = { protocol: 'https:', hostname: 'eleve.github.io', origin: 'https://eleve.github.io', pathname: '/carnet-libre/', hash: '#/x', search: '' };
const DESKTOP = { protocol: 'app:', hostname: 'carnet-libre', origin: 'app://carnet-libre', pathname: '/', hash: '', search: '' };
const json = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

test('PKCE : l’empreinte du verifier suit l’exemple officiel de la RFC 7636', async () => {
  assert.equal(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('texte aléatoire : sans +, / ni =, assez long, différent à chaque fois', () => {
  const a = randomToken(48);
  const b = randomToken(48);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
  assert.ok(a.length >= 43, 'au moins 43 caractères, comme l’exige la norme PKCE');
  assert.notEqual(a, b);
  assert.equal(base64url(new Uint8Array([251, 255, 254])), '-__-');
});

test('retour possible : https, ou http sur la machine elle-même ; pas en version PC, en fichier local ou en réseau local', () => {
  assert.equal(canRedirectBack(HTTPS), true);
  assert.equal(canRedirectBack({ protocol: 'http:', hostname: 'localhost' }), true);
  assert.equal(canRedirectBack({ protocol: 'http:', hostname: '127.0.0.1' }), true);
  assert.equal(canRedirectBack({ protocol: 'http:', hostname: '192.168.1.20' }), false);
  assert.equal(canRedirectBack({ protocol: 'http:', hostname: 'exemple.org' }), false);
  assert.equal(canRedirectBack(DESKTOP), false);
  assert.equal(canRedirectBack({ protocol: 'file:', hostname: '' }), false);
  assert.equal(canRedirectBack(null), false);
});

test('adresse de retour : la page de l’appli, sans « ? » ni « # »', () => {
  assert.equal(callbackUrlOf({ ...HTTPS, search: '?code=abc', hash: '#/reglages' }), 'https://eleve.github.io/carnet-libre/');
});

test('adresse de connexion : tous les paramètres attendus par OpenRouter', () => {
  const u = new URL(buildAuthUrl({ challenge: 'CH', callbackUrl: 'https://a.b/c/', state: 'ST' }));
  assert.equal(`${u.origin}${u.pathname}`, AUTH_URL);
  assert.equal(u.searchParams.get('callback_url'), 'https://a.b/c/');
  assert.equal(u.searchParams.get('code_challenge'), 'CH');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('state'), 'ST');
  assert.equal(u.searchParams.get('key_label'), 'Carnet Libre', 'la clé s’appelle « Carnet Libre » dans le compte de la personne');
  const code = new URL(buildAuthUrl({ challenge: 'CH' }));
  assert.equal(code.searchParams.has('callback_url'), false, 'sans adresse de retour : OpenRouter affiche le code');
  assert.equal(code.searchParams.has('state'), false);
});

test('commencer en ligne (https) : retour sur la page, secret rangé, empreinte du bon secret', async () => {
  const storage = store();
  const { url, mode } = await beginLogin({ loc: HTTPS, storage, now: 1000 });
  assert.equal(mode, 'redirect');
  const u = new URL(url);
  const pending = JSON.parse(storage.getItem('carnet-libre:openrouter-login'));
  assert.equal(u.searchParams.get('callback_url'), 'https://eleve.github.io/carnet-libre/');
  assert.equal(u.searchParams.get('state'), pending.state);
  assert.equal(u.searchParams.get('code_challenge'), await challengeOf(pending.verifier));
  assert.ok(pending.verifier.length >= 43);
  assert.ok(!url.includes(pending.verifier), 'le secret ne part jamais dans l’adresse');
});

test('commencer dans la version PC : pas de retour sur la page, la personne colle le code', async () => {
  const storage = store();
  const { url, mode } = await beginLogin({ loc: DESKTOP, storage });
  assert.equal(mode, 'code');
  assert.equal(new URL(url).searchParams.has('callback_url'), false);
  assert.equal(JSON.parse(storage.getItem('carnet-libre:openrouter-login')).state, null);
});

test('sans stockage de session : mode « code à coller », et la connexion peut quand même aboutir', async () => {
  const { mode } = await beginLogin({ loc: HTTPS, storage: null });
  assert.equal(mode, 'code', 'la redirection recharge la page : le secret serait perdu');
  const key = await finishLogin({ code: 'C1' }, { storage: null, fetchFn: async () => json(200, { key: 'sk-or-v1-abcdef' }) });
  assert.equal(key, 'sk-or-v1-abcdef');
});

test('adresse au démarrage : code reçu, refus, ou rien', () => {
  assert.deepEqual(readReturn('?code=abc&state=xyz'), { code: 'abc', state: 'xyz' });
  assert.deepEqual(readReturn('?code=abc'), { code: 'abc', state: null });
  assert.deepEqual(readReturn('?error=access_denied'), { error: 'access_denied' });
  assert.equal(readReturn('?nosw'), null);
  assert.equal(readReturn(''), null);
});

test('le code est retiré de la barre d’adresse ; le « # » et les autres paramètres sont gardés', () => {
  const calls = [];
  const history = { state: null, replaceState: (...a) => calls.push(a) };
  cleanReturnUrl({ pathname: '/carnet-libre/', search: '?code=abc&state=xyz', hash: '#/reglages' }, history);
  cleanReturnUrl({ pathname: '/index.html', search: '?nosw=1&code=abc&error=x', hash: '' }, history);
  assert.deepEqual(calls, [[null, '', '/carnet-libre/#/reglages'], [null, '', '/index.html?nosw=1']]);
  assert.doesNotThrow(() => cleanReturnUrl({ pathname: '/', search: '', hash: '' }, { replaceState: () => { throw new Error('x'); } }));
});

test('échange du code : bonne requête, clé rendue, connexion effacée (usage unique)', async () => {
  const storage = store();
  const { url } = await beginLogin({ loc: HTTPS, storage, now: 5000 });
  const state = new URL(url).searchParams.get('state');
  const verifier = JSON.parse(storage.getItem('carnet-libre:openrouter-login')).verifier;
  const calls = [];
  const fetchFn = async (u, init) => (calls.push([u, init]), json(200, { key: 'sk-or-v1-0123456789' }));
  const key = await finishLogin({ code: ' CODE1 ', state }, { storage, fetchFn, now: 6000 });
  assert.equal(key, 'sk-or-v1-0123456789');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], KEYS_URL);
  assert.equal(calls[0][1].method, 'POST');
  assert.equal(calls[0][1].credentials, 'omit', 'aucun cookie envoyé');
  assert.deepEqual(JSON.parse(calls[0][1].body), { code: 'CODE1', code_verifier: verifier, code_challenge_method: 'S256' });
  assert.equal(storage.getItem('carnet-libre:openrouter-login'), null);
  await assert.rejects(finishLogin({ code: 'CODE1', state }, { storage, fetchFn }), (e) => e.kind === 'pending', 'on ne peut pas rejouer');
  assert.equal(calls.length, 1);
});

test('retour qui ne vient pas de cette page (state différent) : ignoré, rien n’est envoyé à OpenRouter', async () => {
  const storage = store();
  await beginLogin({ loc: HTTPS, storage });
  let called = false;
  await assert.rejects(finishLogin({ code: 'X', state: 'autre' }, { storage, fetchFn: async () => ((called = true), json(200, { key: 'sk-or-v1-0123456789' })) }), (e) => e instanceof LoginError && e.kind === 'state');
  assert.equal(called, false);
  assert.equal(storage.getItem('carnet-libre:openrouter-login'), null, 'la connexion douteuse est abandonnée');
  const s2 = store();
  await beginLogin({ loc: HTTPS, storage: s2 });
  await assert.rejects(finishLogin({ code: 'X', state: null }, { storage: s2, fetchFn: async () => json(200, {}) }), (e) => e.kind === 'state', 'un state absent ne passe pas non plus');
});

test('connexion trop ancienne ou jamais commencée', async () => {
  const storage = store();
  await beginLogin({ loc: DESKTOP, storage, now: 0 });
  await assert.rejects(finishLogin({ code: 'X' }, { storage, now: MAX_AGE_MS + 1, fetchFn: async () => assert.fail('pas d’appel') }), (e) => e.kind === 'expired');
  await assert.rejects(finishLogin({ code: 'X' }, { storage: store(), fetchFn: async () => assert.fail('pas d’appel') }), (e) => e.kind === 'pending');
});

test('erreurs d’OpenRouter : messages clairs en français, sans détail technique', async () => {
  const run = async (fetchFn, code = 'C') => {
    const storage = store();
    await beginLogin({ loc: DESKTOP, storage });
    return finishLogin({ code }, { storage, fetchFn });
  };
  await assert.rejects(run(async () => json(400, { error: 'x' })), (e) => e.kind === 'code' && /10 minutes/.test(e.message));
  await assert.rejects(run(async () => json(403, {})), (e) => e.kind === 'code');
  await assert.rejects(run(async () => json(429, {})), (e) => e.kind === 'rate' && /patienter/.test(e.message));
  await assert.rejects(run(async () => { throw new TypeError('Failed to fetch'); }), (e) => e.kind === 'network' && /openrouter\.ai/.test(e.message));
  await assert.rejects(run(async () => json(200, {})), (e) => e.kind === 'response');
  await assert.rejects(run(async () => json(200, { key: 'court' })), (e) => e.kind === 'response');
  await assert.rejects(run(async () => ({ status: 200, ok: true, json: async () => { throw new Error('pas du JSON'); } })), (e) => e.kind === 'response');
  await assert.rejects(run(async () => json(200, { key: 'sk-or-v1-0123456789' }), '   '), (e) => e.kind === 'code', 'code vide');
});

test('une demande annulée reste une annulation', async () => {
  const storage = store();
  await beginLogin({ loc: DESKTOP, storage });
  await assert.rejects(finishLogin({ code: 'C' }, { storage, fetchFn: async () => { throw Object.assign(new Error('stop'), { name: 'AbortError' }); } }), (e) => e.name === 'AbortError');
});

test('« vient de se connecter » : vrai une seule fois', () => {
  const s = store();
  assert.equal(takeJustConnected(s), false);
  markJustConnected(s);
  assert.equal(takeJustConnected(s), true);
  assert.equal(takeJustConnected(s), false);
  assert.equal(takeJustConnected(null), false);
});
