// « Se connecter avec OpenRouter » : le parcours complet dans un vrai navigateur, avec un FAUX OpenRouter.
// Le vrai openrouter.ai n'est jamais contacté (et n'a pas pu être essayé depuis l'environnement de développement) :
// ces tests vérifient notre côté du protocole (PKCE, state, échange du code, nettoyage de l'adresse, clé en mémoire).
//   node --test test/e2e/connexion.e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CORS, cspViolations, dbGet, launch, openApp } from './helpers.mjs';

let env;
before(async () => {
  env = await launch();
});
after(async () => {
  await env.close();
});

const KEY = 'sk-or-v1-cle-de-test-0123456789';
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Faux openrouter.ai : la page de connexion renvoie tout de suite vers l'adresse de retour avec un code, l'échange du code
 * rend une clé, et la liste des modèles est celle d'un compte gratuit. Enregistre tout ce que l'appli envoie.
 */
async function fakeOpenRouter(context, { exchange = { status: 200, json: { key: KEY } }, returnQuery = (q) => q } = {}) {
  const seen = { auth: [], exchange: [], models: [] };
  await context.route('https://openrouter.ai/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (u.pathname === '/auth') {
      seen.auth.push(Object.fromEntries(u.searchParams));
      const back = new URL(u.searchParams.get('callback_url'));
      const q = returnQuery({ code: 'CODE-DE-TEST', state: u.searchParams.get('state') });
      for (const [k, v] of Object.entries(q)) if (v != null) back.searchParams.set(k, v);
      back.searchParams.set('nosw', '1'); // comme dans les autres tests : pas de service worker
      return route.fulfill({ status: 302, headers: { location: back.toString() } });
    }
    if (u.pathname === '/api/v1/auth/keys') {
      seen.exchange.push({ headers: req.headers(), body: JSON.parse(req.postData() || '{}') });
      return route.fulfill({ status: exchange.status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(exchange.json) });
    }
    if (u.pathname === '/api/v1/models') {
      seen.models.push({ auth: req.headers().authorization });
      const data = [{ id: 'openrouter/free', name: 'Free Router' }, { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B (free)' }, { id: 'deepseek/deepseek-chat-v3.1:free', name: 'DeepSeek V3.1 (free)' }];
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ data }) });
    }
    return route.fulfill({ status: 404, body: 'non prévu dans le test' });
  });
  return seen;
}

const apiKey = (page) => page.evaluate(async () => (await import('/src/settings.js')).getApiKey('openrouter'));
const settings = (page) => page.evaluate(async () => (await import('/src/settings.js')).getSettings());
const toastText = (page) => page.locator('#toasts').innerText();

async function openSettings(app) {
  await app.page.evaluate(() => (location.hash = '#/reglages'));
  await app.page.waitForSelector('.prov-list');
  await app.page.locator('label.prov', { hasText: 'OpenRouter' }).click();
  await app.page.waitForSelector('.login-block');
}
const clean = async ({ page, log }) => {
  assert.deepEqual(log.errors, [], 'erreurs de console');
  assert.deepEqual(await cspViolations(page), [], 'violations de CSP');
};

test('connexion : le bouton envoie sur OpenRouter, on revient connecté, la clé est en mémoire et l’adresse est nettoyée', async () => {
  const app = await openApp(env);
  const { page, context, log } = app;
  const seen = await fakeOpenRouter(context);
  await openSettings(app);
  assert.match(await page.locator('.login-block').innerText(), /Se connecter avec OpenRouter/);
  assert.equal(await apiKey(page), '');

  await page.getByRole('button', { name: 'Se connecter avec OpenRouter' }).click();
  await page.waitForFunction(() => !location.search.includes('code=') && location.hash === '#/reglages' && document.querySelector('.login-block'), null, { timeout: 15000 });

  // ce que l'appli a envoyé à OpenRouter : adresse de retour, state, empreinte S256 ; puis l'échange avec le bon secret
  assert.equal(seen.auth.length, 1);
  const a = seen.auth[0];
  assert.equal(a.code_challenge_method, 'S256');
  assert.equal(a.key_label, 'Carnet Libre');
  assert.ok(a.state && a.state.length >= 16);
  assert.match(a.callback_url, new RegExp(`^${env.server.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/index\\.html$`), 'retour sur la page de l’appli, sans « ? » ni « # »');
  assert.equal(seen.exchange.length, 1);
  const x = seen.exchange[0].body;
  assert.equal(x.code, 'CODE-DE-TEST');
  assert.equal(x.code_challenge_method, 'S256');
  assert.equal(b64url(createHash('sha256').update(x.code_verifier).digest()), a.code_challenge, 'l’échange utilise le secret dont l’empreinte avait été envoyée');
  assert.ok(!JSON.stringify(a).includes(x.code_verifier), 'le secret n’est jamais parti dans l’adresse de connexion');

  // résultat : clé en mémoire, OpenRouter choisi, adresse propre, message, liste des modèles chargée avec un modèle gratuit conseillé
  assert.equal(await apiKey(page), KEY);
  const s = await settings(page);
  assert.equal(s.ai.provider, 'openrouter');
  assert.equal(await page.evaluate(() => location.search), '?nosw=1', 'plus de code dans la barre d’adresse');
  assert.match(await toastText(page), /Connecté à OpenRouter/);
  await page.waitForFunction(() => /modèle.* disponible/.test(document.querySelector('.status')?.innerText || ''), null, { timeout: 15000 });
  assert.equal(seen.models.at(-1).auth, `Bearer ${KEY}`);
  assert.equal((await settings(page)).ai.model, 'openrouter/free', 'un modèle gratuit est choisi pour la personne');
  assert.equal(await dbGet(page, 'settings', 'secret'), null, 'la clé n’est pas écrite sur l’appareil sans « Mémoriser »');
  assert.ok(await page.getByRole('button', { name: 'Oublier la clé' }).isVisible());

  // se déconnecter oublie la clé
  await page.getByRole('button', { name: 'Oublier la clé' }).click();
  await page.waitForFunction(() => !document.querySelector('.login-block button.btn:not(.btn-primary)'));
  assert.equal(await apiKey(page), '');
  assert.equal(log.external.filter((u) => !u.includes('openrouter.ai')).length, 0, 'aucune requête ailleurs que vers OpenRouter');
  await clean(app);
  await context.close();
});

test('connexion + « Mémoriser » : la clé est alors gardée sur l’appareil, et seulement alors', async () => {
  const app = await openApp(env);
  const { page, context } = app;
  await fakeOpenRouter(context);
  await openSettings(app);
  await page.evaluate(async () => (await import('/src/settings.js')).setApiKey('', true, 'openrouter')); // coche « Mémoriser » sans clé
  await page.getByRole('button', { name: 'Se connecter avec OpenRouter' }).click();
  await page.waitForFunction(() => !location.search.includes('code=') && document.querySelector('.login-block'), null, { timeout: 15000 });
  assert.equal(await apiKey(page), KEY);
  const secret = await dbGet(page, 'settings', 'secret');
  assert.equal(secret?.value?.openrouter, KEY);
  await context.close();
});

test('retour qui ne vient pas de cette page : ignoré avec un message, aucune clé, OpenRouter n’est pas appelé', async () => {
  const app = await openApp(env);
  const { page, context } = app;
  const seen = await fakeOpenRouter(context);
  await page.goto(`${app.url}/index.html?nosw=1&code=VOLE&state=autre`);
  await page.waitForSelector('.prov-list');
  assert.match(await toastText(page), /n’a pas été lancée depuis cette page|pas de connexion en cours/);
  assert.equal(await page.evaluate(() => location.search), '?nosw=1', 'le code est retiré de l’adresse');
  assert.equal(await apiKey(page), '');
  assert.equal(seen.exchange.length, 0);
  await context.close();
});

test('retour avec un state qui ne correspond pas à la connexion en cours : ignoré', async () => {
  const app = await openApp(env);
  const { page, context } = app;
  const seen = await fakeOpenRouter(context, { returnQuery: (q) => ({ ...q, state: 'falsifie' }) });
  await openSettings(app);
  await page.getByRole('button', { name: 'Se connecter avec OpenRouter' }).click();
  await page.waitForFunction(() => !location.search.includes('code=') && document.querySelector('.login-block'), null, { timeout: 15000 });
  assert.match(await toastText(page), /pas été reconnue|ignorée/);
  assert.equal(await apiKey(page), '');
  assert.equal(seen.exchange.length, 0, 'rien n’a été échangé');
  await context.close();
});

test('refus sur OpenRouter : message clair, rien d’enregistré', async () => {
  const app = await openApp(env);
  const { page, context } = app;
  const seen = await fakeOpenRouter(context, { returnQuery: (q) => ({ code: null, state: q.state, error: 'access_denied' }) });
  await openSettings(app);
  await page.getByRole('button', { name: 'Se connecter avec OpenRouter' }).click();
  await page.waitForFunction(() => location.search === '?nosw=1' && document.querySelector('.login-block'), null, { timeout: 15000 });
  assert.match(await toastText(page), /refusé la connexion/);
  assert.equal(await apiKey(page), '');
  assert.equal(seen.exchange.length, 0);
  await context.close();
});

test('code refusé par OpenRouter (expiré ou déjà utilisé) : message clair, pas de clé', async () => {
  const app = await openApp(env);
  const { page, context, log } = app;
  await fakeOpenRouter(context, { exchange: { status: 400, json: { error: { message: 'invalid code' } } } });
  await openSettings(app);
  await page.getByRole('button', { name: 'Se connecter avec OpenRouter' }).click();
  await page.waitForFunction(() => location.search === '?nosw=1' && document.querySelector('.login-block'), null, { timeout: 15000 });
  assert.match(await toastText(page), /OpenRouter a refusé ce code/);
  assert.equal(await apiKey(page), '');
  assert.ok(log.errors.every((e) => /400|Failed to load resource/.test(e)), `seule la réponse 400 attendue : ${log.errors}`);
  await context.close();
});

test('les autres fournisseurs n’ont pas de bouton de connexion (seul OpenRouter en propose une)', async () => {
  const app = await openApp(env);
  const { page, context } = app;
  await page.evaluate(() => (location.hash = '#/reglages'));
  await page.waitForSelector('.prov-list');
  for (const name of ['Groq', 'Google Gemini', 'Mistral', 'Ollama']) {
    await page.locator('label.prov', { hasText: name }).first().click();
    assert.equal(await page.locator('.login-block').count(), 0, `${name} : pas de bouton de connexion`);
  }
  await context.close();
});
