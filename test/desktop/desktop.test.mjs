// Version PC (Electron) : l'appli de bureau est lancée pour de vrai (sur un écran virtuel si besoin) et on vérifie
// que tout ce qui marche dans le navigateur marche aussi dans la fenêtre, avec les mêmes garanties de confidentialité.
//   npm run test:desktop        (prépare desktop/app, puis lance ces tests ; sous Linux sans écran : xvfb-run -a npm run test:desktop)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockServer } from '../../scripts/mock-llm.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const DESKTOP = join(ROOT, 'desktop');
const { _electron } = createRequire(import.meta.url)('playwright');

let electronPath = null;
try {
  electronPath = createRequire(join(DESKTOP, 'package.json'))('electron');
} catch {
  /* desktop/node_modules absent : les tests sont ignorés avec un message clair */
}
// CARNET_PACKAGED=/chemin/vers/le/programme : teste le programme emballé (celui qu'on distribue) au lieu des sources.
const PACKAGED = process.env.CARNET_PACKAGED || '';
const SKIP = PACKAGED ? (existsSync(PACKAGED) ? false : `programme emballé introuvable : ${PACKAGED}`) : !electronPath || !existsSync(join(DESKTOP, 'app', 'index.html')) ? 'Electron non installé (cd desktop && npm install) ou desktop/app absent (npm run prepare-app)' : false;
const EXE = PACKAGED || electronPath;
const ARGS = PACKAGED ? [] : [DESKTOP];

const noSandbox = process.getuid?.() === 0 ? ['--no-sandbox'] : []; // exécuté en root (conteneur) : Chromium l'exige

let mock;
const dirs = [];
before(async () => {
  mock = await createMockServer();
});
after(async () => {
  await mock.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const tmp = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(d);
  return d;
};

/** Lance l'appli de bureau avec un dossier de données à part ; renvoie la fenêtre et ce qu'elle a affiché. */
async function launchApp(userData, { wait = true } = {}) {
  const app = await _electron.launch({ executablePath: EXE, args: [...noSandbox, ...ARGS], env: { ...process.env, CARNET_USER_DATA: userData } });
  const page = await app.firstWindow();
  const log = { errors: [], external: [] };
  page.on('console', (m) => m.type() === 'error' && log.errors.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(`exception : ${e.message}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith('app://') && !/^(blob|data|about|devtools):/.test(u)) log.external.push(`${r.method()} ${u}`);
  });
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} → ${e.blockedURI}`));
  });
  if (wait) {
    await page.reload(); // pour que la surveillance de la politique de sécurité soit en place dès le départ
    await page.waitForFunction(() => document.querySelector('#main')?.innerText.trim().length > 0, null, { timeout: 30000 });
  }
  return { app, page, log };
}

const csp = (page) => page.evaluate(() => window.__csp);
const sampleNotebook = (page) => page.evaluate(async () => (await import('/src/ui/sample-notebook.js')).createSampleNotebook().then((n) => n.id));
const useMockAI = (page) =>
  page.evaluate(async (base) => {
    const { updateSettings } = await import('/src/settings.js');
    await updateSettings({ ai: { provider: 'custom', baseUrl: base, model: 'mock-small' } });
  }, mock.openaiBase);

const cer = (a, b) => {
  const x = a.toLowerCase().replace(/\s+/g, ' ').trim();
  const y = b.toLowerCase().replace(/\s+/g, ' ').trim();
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return d[x.length][y.length] / Math.max(1, y.length);
};
const fixture = (name) => readFileSync(join(ROOT, 'test', 'fixtures', name)).toString('base64');
/** Importe un fichier de test par l'importateur de l'appli, dans la fenêtre. */
const importFixture = (page, name, type) =>
  page.evaluate(
    async ([b64, n, t]) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const { createImporter } = await import('/src/import/index.js');
      const imp = createImporter();
      try {
        const r = await imp.importFile(new File([bin], n, { type: t }));
        return { kind: r.kind, title: r.title, pages: r.pages, meta: r.meta, warnings: r.warnings };
      } finally {
        await imp.close();
      }
    },
    [fixture(name), name.split('/').pop(), type]
  );

// =====================================================================================================================

test('démarrage : la fenêtre s’ouvre sur l’appli, la page est isolée de l’ordinateur, aucune erreur', { skip: SKIP }, async () => {
  const { app, page, log } = await launchApp(tmp('cl-start-'));
  assert.equal(page.url(), 'app://carnet-libre/index.html');
  assert.match(await page.title(), /Carnet Libre/);
  const info = await page.evaluate(() => ({ d: window.carnetDesktop, secure: isSecureContext, leak: [typeof require, typeof process, typeof module, typeof Buffer], lang: document.documentElement.lang }));
  assert.match(info.d.version, /^\d+\.\d+\.\d+/);
  assert.equal(info.secure, true);
  assert.deepEqual(info.leak, ['undefined', 'undefined', 'undefined', 'undefined'], 'la page n’a accès à rien de Node');
  assert.equal(info.lang, 'fr');
  assert.ok(Object.isFrozen(info.d) || (await page.evaluate(() => Object.isFrozen(window.carnetDesktop))), 'le pont est figé');
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.external, []);
  assert.deepEqual(await csp(page), []);
  assert.ok((await app.windows()).length === 1);
  await app.close();
});

test('menus en français, fenêtre sans service worker', { skip: SKIP }, async () => {
  const { app, page } = await launchApp(tmp('cl-menu-'));
  const labels = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map((i) => i.label));
  assert.deepEqual(labels, ['Fichier', 'Édition', 'Affichage', 'Fenêtre', 'Aide']);
  const regs = await page.evaluate(async () => {
    try {
      return (await navigator.serviceWorker.getRegistrations()).length;
    } catch {
      return 0;
    }
  });
  assert.equal(regs, 0, 'pas de service worker dans la version PC');
  await app.close();
});

test('fichiers de l’appli : bons types, rien en dehors de l’appli, pas de sortie du dossier', { skip: SKIP }, async () => {
  const { app, page } = await launchApp(tmp('cl-files-'));
  const get = (path) => page.evaluate(async (p) => { const r = await fetch(p); return { status: r.status, type: r.headers.get('content-type') }; }, path);
  assert.deepEqual(await get('/src/main.js'), { status: 200, type: 'text/javascript; charset=utf-8' });
  assert.deepEqual(await get('/css/tokens.css'), { status: 200, type: 'text/css; charset=utf-8' });
  const wasm = (await page.evaluate(async () => { const t = await (await fetch('/vendor/tesseract/VERSIONS.json')).text().catch(() => ''); return t; })) || '';
  void wasm;
  for (const bad of ['/package.json', '/sw.js', '/precache.js', '/test/fixtures/photo.png', '/node_modules/x', '/src/../../package.json', '/%2e%2e/%2e%2e/etc/passwd', '/src/%2e%2e/%2e%2e/package.json', '/src/nexiste-pas.js']) {
    const r = await get(bad);
    assert.ok(r.status === 404 || r.status === 403 || r.status === 400, `${bad} doit être refusé (reçu ${r.status})`);
  }
  await app.close();
});

test('carnets : ils sont encore là après avoir fermé puis rouvert l’appli', { skip: SKIP }, async () => {
  const data = tmp('cl-persist-');
  let r = await launchApp(data);
  const id = await sampleNotebook(r.page);
  const n1 = await r.page.evaluate(async () => (await import('/src/db.js')).listNotebooks().then((a) => a.length));
  assert.equal(n1, 1);
  await r.app.close();
  r = await launchApp(data);
  const names = await r.page.evaluate(async () => (await import('/src/db.js')).listNotebooks().then((a) => a.map((n) => n.id)));
  assert.deepEqual(names, [id], 'le carnet a été conservé');
  await r.page.evaluate((i) => (location.hash = `#/n/${i}/cartes`), id);
  await r.page.waitForSelector('.nb-title');
  await r.app.close();
});

test('PDF : lecture du texte, et des formules de maths remises en LaTeX', { skip: SKIP, timeout: 120000 }, async () => {
  const { app, page, log } = await launchApp(tmp('cl-pdf-'));
  const cours = await importFixture(page, 'cours-numerique.pdf', 'application/pdf');
  assert.equal(cours.kind, 'pdf');
  assert.ok(cours.pages.length >= 1 && cours.pages.map((p) => p.text).join(' ').length > 200);
  const maths = await importFixture(page, 'math/A_pdflatex_cm.pdf', 'application/pdf');
  const text = maths.pages.map((p) => p.text).join('\n').replace(/\s+/g, '');
  assert.match(text, /\\frac\{n\(n\+1\)\}\{2\}/, 'la formule de la somme est écrite en LaTeX');
  assert.match(text, /\\sqrt\{b\^\{2\}-4ac\}/);
  assert.deepEqual(log.errors, []);
  assert.deepEqual(await csp(page), []);
  await app.close();
});

test('OCR : lecture du texte d’une photo, hors ligne, avec le moteur inclus dans l’appli', { skip: SKIP, timeout: 180000 }, async () => {
  const { app, page, log } = await launchApp(tmp('cl-ocr-'));
  const r = await importFixture(page, 'photo.png', 'image/png');
  const expected = ['La photosynthèse se déroule dans les chloroplastes.', 'Les plantes vertes fabriquent de la matière organique.', 'La chlorophylle absorbe la lumière rouge et bleue.', 'Le dioxygène est libéré par les stomates des feuilles.'].join(' ');
  assert.equal(r.kind, 'image');
  assert.ok(cer(r.pages[0].text, expected) < 0.05, r.pages[0].text);
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.external, [], 'aucune requête hors de l’appli pendant l’OCR');
  assert.deepEqual(await csp(page), []);
  await app.close();
});

test('écriture à la main : l’interrupteur, la relecture à côté de la photo, puis l’ajout au carnet', { skip: SKIP, timeout: 240000 }, async () => {
  const { app, page, log } = await launchApp(tmp('cl-hw-'));
  const truth = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'manuscrit', 'verite.json'), 'utf8'))['gochi-hand.jpg'].text;
  const id = await page.evaluate(async () => (await import('/src/db.js')).createNotebook({ title: 'Cahier de test' }).then((n) => n.id));
  await page.evaluate((h) => (location.hash = h), `#/n/${id}/sources`);
  await page.waitForSelector('.dropzone');
  await page.getByRole('switch', { name: /écrites à la main/ }).check();
  await page.locator('input[type=file][aria-label="Choisir des fichiers"]').setInputFiles(join(ROOT, 'test', 'fixtures', 'manuscrit', 'gochi-hand.jpg'));
  await page.waitForSelector('.hw-review', { timeout: 200000 });
  assert.ok(await page.locator('.hw-photo img').evaluate((i) => i.complete && i.naturalWidth > 100), 'la photo est affichée dans la fenêtre de bureau');
  const read = await page.getByRole('textbox', { name: /Texte lu sur la photo/ }).inputValue();
  assert.ok(cer(read, truth) < 0.12, `texte lu : « ${read} »`);
  await page.getByRole('button', { name: 'Ajouter au carnet' }).click();
  await page.locator('.q-item[data-status=done]').waitFor();
  const stored = await page.evaluate(async (nb) => (await import('/src/db.js')).listSources(nb), id);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].meta.handwriting, true);
  assert.equal(stored[0].meta.reviewed, true);
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.external, [], 'rien ne sort de l’ordinateur');
  assert.deepEqual(await csp(page), []);
  await app.close();
});

test('IA : une IA locale joignable sur l’ordinateur marche (cartes créées, reliées à leur extrait), rien d’autre ne sort', { skip: SKIP, timeout: 120000 }, async () => {
  const { app, page, log } = await launchApp(tmp('cl-ai-'));
  const id = await sampleNotebook(page);
  await useMockAI(page);
  mock.reset();
  await page.evaluate((i) => (location.hash = `#/n/${i}/cartes`), id);
  await page.waitForSelector('.nb-title');
  await page.getByRole('radio', { name: 'Créer' }).click();
  await page.getByRole('button', { name: 'Créer avec l’IA' }).click();
  await page.locator('.toast', { hasText: /cartes? ajoutées?/ }).waitFor({ timeout: 60000 });
  const cards = await page.evaluate(async (i) => (await import('/src/db.js')).listItems('cards', i), id);
  const ai = cards.filter((c) => c.origin === 'ai');
  assert.ok(ai.length >= 3 && ai.every((c) => c.chunkId && c.quote && c.verified === true));
  assert.ok(mock.requests.some((r) => r.path === '/v1/chat/completions'));
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.external.filter((x) => !x.includes(`127.0.0.1:${mock.port}`)), []);
  assert.deepEqual(await csp(page), []);
  await app.close();
});

test('réseau verrouillé : Internet est coupé sauf vers les IA choisies, même si la page essaie', { skip: SKIP }, async () => {
  const { app, page } = await launchApp(tmp('cl-net-'));
  const r = await page.evaluate(async () => {
    const out = {};
    for (const [k, u] of [['autre site', 'https://example.org/'], ['pistage', 'https://www.google-analytics.com/collect'], ['http', 'http://example.org/']]) {
      try {
        await fetch(u, { mode: 'no-cors' });
        out[k] = 'parti';
      } catch {
        out[k] = 'bloqué';
      }
    }
    return out;
  });
  assert.deepEqual(r, { 'autre site': 'bloqué', pistage: 'bloqué', http: 'bloqué' });
  const viol = await csp(page);
  assert.ok(viol.length >= 3, 'la politique de sécurité a refusé chaque envoi');
  await app.close();
});

test('liens : ils s’ouvrent dans le navigateur de l’ordinateur, jamais dans la fenêtre ; pas de fenêtre en plus ni de fichier local', { skip: SKIP }, async () => {
  const { app, page } = await launchApp(tmp('cl-links-'));
  await app.evaluate(({ shell }) => {
    globalThis.__opened = [];
    shell.openExternal = async (u) => void globalThis.__opened.push(u);
  });
  await page.evaluate(() => {
    const a = Object.assign(document.createElement('a'), { href: 'https://example.org/cours', target: '_blank', rel: 'noopener', id: 'lien-test', textContent: 'lien' });
    document.body.append(a);
  });
  await page.click('#lien-test');
  await page.evaluate(() => window.open('https://example.org/popup'));
  await page.evaluate(() => window.open('file:///etc/passwd'));
  await page.evaluate(() => window.open('javascript:alert(1)'));
  await page.evaluate(() => (location.href = 'https://example.org/navigation'));
  await page.waitForTimeout(500);
  const opened = await app.evaluate(() => globalThis.__opened);
  assert.deepEqual(opened, ['https://example.org/cours', 'https://example.org/popup', 'https://example.org/navigation']);
  assert.equal(page.url().startsWith('app://carnet-libre/'), true, 'la fenêtre n’a pas quitté l’appli');
  assert.equal((await app.windows()).length, 1);
  await app.close();
});

test('connexion OpenRouter : sur le PC, la page s’ouvre dans le navigateur de l’ordinateur et on colle le code (faux OpenRouter)', { skip: SKIP, timeout: 90000 }, async () => {
  const { app, page, log } = await launchApp(tmp('cl-or-'));
  await app.evaluate(({ shell }) => {
    globalThis.__opened = [];
    shell.openExternal = async (u) => void globalThis.__opened.push(u);
  });
  const seen = { exchange: [], models: [] };
  const KEY = 'sk-or-v1-cle-de-test-0123456789';
  const json = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  await app.context().route('https://openrouter.ai/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: json });
    if (u.pathname === '/api/v1/auth/keys') {
      seen.exchange.push(JSON.parse(req.postData() || '{}'));
      return route.fulfill({ status: 200, headers: json, body: JSON.stringify({ key: KEY }) });
    }
    if (u.pathname === '/api/v1/models') {
      seen.models.push(req.headers().authorization);
      return route.fulfill({ status: 200, headers: json, body: JSON.stringify({ data: [{ id: 'openrouter/free', name: 'Free Router' }] }) });
    }
    return route.fulfill({ status: 404, body: 'non prévu' });
  });

  await page.evaluate(() => (location.hash = '#/reglages'));
  await page.waitForSelector('.prov-list');
  await page.locator('label.prov', { hasText: 'OpenRouter' }).click();
  await page.waitForSelector('.login-block');
  await page.getByRole('button', { name: 'Se connecter avec OpenRouter' }).click();
  await page.waitForSelector('#or-code'); // dans l'appli de bureau, pas de retour automatique : on colle le code
  assert.equal(page.url().startsWith('app://carnet-libre/'), true, 'la fenêtre n’a pas quitté l’appli');

  const opened = await app.evaluate(() => globalThis.__opened);
  assert.equal(opened.length, 1, 'la page de connexion s’est ouverte une fois, dans le navigateur de l’ordinateur');
  const auth = new URL(opened[0]);
  assert.equal(auth.origin + auth.pathname, 'https://openrouter.ai/auth');
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(auth.searchParams.get('code_challenge'));
  assert.equal(auth.searchParams.get('callback_url'), null, 'pas d’adresse de retour : le code s’affiche chez OpenRouter');

  await page.fill('#or-code', 'CODE-COLLE-A-LA-MAIN');
  await page.getByRole('button', { name: 'Valider le code' }).click();
  await page.waitForFunction(async () => !!(await import('/src/settings.js')).getApiKey('openrouter'), null, { timeout: 15000 });
  assert.equal(seen.exchange.length, 1);
  assert.equal(seen.exchange[0].code, 'CODE-COLLE-A-LA-MAIN');
  assert.ok(seen.exchange[0].code_verifier, 'le secret PKCE est envoyé avec le code');
  await page.waitForFunction(() => document.body.innerText.includes('openrouter/free') || document.body.innerText.includes('Free Router') || [...document.querySelectorAll('input')].some((i) => i.value === 'openrouter/free'), null, { timeout: 15000 });
  assert.equal(seen.models[0], `Bearer ${KEY}`, 'la liste des modèles est demandée avec la clé reçue');
  assert.equal(await page.evaluate(async () => (await import('/src/settings.js')).getApiKey('openrouter')), KEY);
  // la clé n'est pas écrite sur le disque tant qu'on n'a pas coché « Mémoriser »
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage) + document.cookie).then((t) => t.includes(KEY)), false);
  assert.deepEqual(await csp(page), [], 'pas de violation de la politique de sécurité');
  assert.deepEqual(log.errors, [], 'erreurs de console');
  assert.deepEqual(log.external.filter((x) => !x.includes('openrouter.ai')), []);
  await app.close();
});

test('exports : un fichier téléchargé est bien enregistré sur le disque', { skip: SKIP }, async () => {
  const dir = tmp('cl-dl-');
  const { app, page } = await launchApp(tmp('cl-dlapp-'));
  await app.evaluate(({ session }, d) => {
    session.defaultSession.on('will-download', (_e, item) => item.setSavePath(`${d}/${item.getFilename()}`));
  }, dir);
  await page.evaluate(async () => (await import('/src/util.js')).download('ma-fiche.md', '# Ma fiche\n\nContenu de test.', 'text/markdown;charset=utf-8'));
  const file = join(dir, 'ma-fiche.md');
  for (let i = 0; i < 50 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(readFileSync(file, 'utf8'), '# Ma fiche\n\nContenu de test.');
  await app.close();
});

test('PDF et impression : « Enregistrer en PDF » écrit un vrai PDF avec la fiche', { skip: SKIP }, async () => {
  const dir = tmp('cl-pdfout-');
  const out = join(dir, 'fiche.pdf');
  const { app, page } = await launchApp(tmp('cl-pdfapp-'));
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
  }, out);
  await page.evaluate(() => document.fonts.ready); // la page doit être entièrement dessinée avant d'être mise en PDF
  const r = await page.evaluate(() => window.carnetDesktop.savePdf());
  assert.deepEqual(r, { ok: true, path: out });
  const bytes = readFileSync(out);
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(statSync(out).size > 5000, `PDF trop petit : ${statSync(out).size} octets`);
  // annulation : rien n'est écrit
  await app.evaluate(({ dialog }) => {
    dialog.showSaveDialog = async () => ({ canceled: true });
  });
  assert.deepEqual(await page.evaluate(() => window.carnetDesktop.savePdf()), { ok: false, canceled: true });
  await app.close();
});

test('Réglages : la version PC le dit, et n’a rien à préparer hors ligne', { skip: SKIP }, async () => {
  const { app, page } = await launchApp(tmp('cl-set-'));
  await page.evaluate(() => (location.hash = '#/reglages'));
  await page.waitForSelector('.install');
  const txt = await page.locator('.settings').innerText();
  assert.match(txt, /Version PC/);
  assert.match(txt, /version \d+\.\d+\.\d+/);
  assert.match(txt, /tout est déjà installé sur ton ordinateur/);
  assert.equal(await page.getByRole('button', { name: /Tout préparer/ }).count(), 0);
  assert.equal(await page.getByRole('button', { name: /Installer sur/ }).count(), 0);
  await app.close();
});

test('fenêtre : taille et place retrouvées au lancement suivant', { skip: SKIP }, async () => {
  const data = tmp('cl-win-');
  let r = await launchApp(data);
  await r.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 70, y: 50, width: 940, height: 690 }));
  await r.app.close();
  const saved = JSON.parse(readFileSync(join(data, 'window-state.json'), 'utf8'));
  assert.equal(saved.width, 940);
  assert.equal(saved.height, 690);
  r = await launchApp(data);
  const b = await r.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  assert.deepEqual([b.width, b.height], [940, 690]);
  await r.app.close();
});

test('une seule fenêtre : relancer l’appli ramène la fenêtre déjà ouverte', { skip: SKIP, timeout: 60000 }, async () => {
  const data = tmp('cl-single-');
  const { app } = await launchApp(data);
  const second = spawn(EXE, [...noSandbox, ...ARGS], { env: { ...process.env, CARNET_USER_DATA: data }, stdio: 'ignore' });
  const code = await new Promise((res) => {
    const t = setTimeout(() => (second.kill(), res('trop long')), 30000);
    second.on('exit', (c) => (clearTimeout(t), res(c)));
  });
  assert.equal(code, 0, 'le deuxième lancement se ferme tout seul');
  assert.equal((await app.windows()).length, 1);
  await app.close();
});
