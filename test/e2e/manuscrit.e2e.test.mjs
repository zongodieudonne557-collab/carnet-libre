// Ajouter une photo écrite à la main : l'interrupteur, la relecture (photo + texte + mots douteux), la correction, l'ajout.
// Vrai navigateur, vraie politique de sécurité, vrai moteur de lecture (OCR).
//   node --test test/e2e/manuscrit.e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cspViolations, launch, openApp } from './helpers.mjs';

let env;
let truth;
before(async () => {
  env = await launch();
  truth = JSON.parse(await readFile(new URL('../fixtures/manuscrit/verite.json', import.meta.url), 'utf8'));
});
after(async () => {
  await env.close();
});

const fixture = (name) => new URL(`../fixtures/${name}`, import.meta.url).pathname;

/** Carnet vide, écran « Sources ». */
async function emptyNotebook() {
  const app = await openApp(env);
  await app.page.waitForSelector('#main');
  const id = await app.page.evaluate(async () => (await import('/src/db.js')).createNotebook({ title: 'Cahier de test' }).then((n) => n.id));
  await app.page.evaluate((h) => (location.hash = h), `#/n/${id}/sources`);
  await app.page.waitForSelector('.dropzone');
  return { ...app, id };
}
const storedSources = (page, id) =>
  page.evaluate(async (nb) => {
    const { listSources, db } = await import('/src/db.js');
    const sources = await listSources(nb);
    const chunks = await db.where('chunks', 'notebookId', nb);
    return { sources, text: chunks.map((c) => c.text).join('\n') };
  }, id);
const fileInput = (page) => page.locator('input[type=file][aria-label="Choisir des fichiers"]');
const assertClean = async ({ page, log }) => {
  assert.deepEqual(log.errors, [], 'erreurs de console');
  assert.deepEqual(log.external, [], 'requêtes externes');
  assert.deepEqual(await cspViolations(page), [], 'violations de CSP');
};

test('photo manuscrite : on relit la photo à côté du texte, on retrouve les mots douteux, on corrige, puis on ajoute', async () => {
  const app = await emptyNotebook();
  const { page, id, context } = app;
  const sw = page.getByRole('switch', { name: /Les photos sont écrites à la main/ });
  assert.equal(await sw.isChecked(), false, 'décoché au départ : le texte imprimé reste le cas habituel');
  await sw.check();

  await fileInput(page).setInputFiles(fixture('manuscrit/reenie-beanie.jpg'));
  await page.waitForSelector('.hw-review', { timeout: 90000 });
  const dlg = page.locator('dialog.modal');
  await dlg.getByRole('heading', { name: /Relis ce que l’ordinateur a lu/ }).waitFor();

  // la photo est bien affichée, le texte lu est dans un champ modifiable
  assert.ok(await page.locator('.hw-photo img').evaluate((i) => i.complete && i.naturalWidth > 100), 'la photo est affichée');
  const area = dlg.getByRole('textbox', { name: /Texte lu sur la photo/ });
  const read = await area.inputValue();
  assert.ok(read.replace(/\s/g, '').length > 60, `texte lu : « ${read.slice(0, 60)} »`);

  // les mots douteux sont listés ; cliquer sélectionne le mot dans le texte
  const chips = dlg.locator('.hw-doubt');
  const n = await chips.count();
  assert.ok(n >= 3 && n <= 40, `${n} mots à vérifier`);
  const first = (await chips.first().textContent()).trim();
  await chips.first().click();
  const picked = await area.evaluate((t) => t.value.slice(t.selectionStart, t.selectionEnd));
  assert.equal(picked.toLowerCase(), first.toLowerCase(), 'le mot cliqué est sélectionné dans le texte');
  assert.ok(await chips.first().evaluate((c) => c.classList.contains('is-seen')), 'le mot vu est atténué');

  // la personne corrige, puis ajoute
  await area.fill(truth['reenie-beanie.jpg'].text);
  await dlg.getByRole('button', { name: 'Ajouter au carnet' }).click();
  await page.locator('.q-item[data-status=done]').waitFor();

  const { sources, text } = await storedSources(page, id);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].kind, 'image');
  assert.equal(sources[0].meta.handwriting, true);
  assert.equal(sources[0].meta.reviewed, true);
  assert.match(text, /raison/);
  assert.match(text, /u\(n\) = u\(0\) \+ n × r/, 'c’est le texte corrigé qui est rangé dans le carnet');
  await page.locator('.source .chip', { hasText: 'Écriture à la main · relue' }).waitFor();
  await assertClean(app);
  await context.close();
});

test('photo manuscrite : « Ne pas ajouter » ne range rien dans le carnet', async () => {
  const app = await emptyNotebook();
  const { page, id, context } = app;
  await page.getByRole('switch', { name: /écrites à la main/ }).check();
  await fileInput(page).setInputFiles(fixture('manuscrit/gochi-hand.jpg'));
  await page.waitForSelector('.hw-review', { timeout: 90000 });
  await page.getByRole('button', { name: 'Ne pas ajouter' }).click();
  await page.waitForSelector('.hw-review', { state: 'detached' });
  await page.locator('.q-item[data-status=cancelled]').waitFor();
  assert.match(await page.locator('.q-item .q-note').textContent(), /Pas ajouté/);
  assert.equal((await storedSources(page, id)).sources.length, 0);
  await assertClean(app);
  await context.close();
});

test('photo manuscrite : un texte entièrement effacé n’est pas ajouté', async () => {
  const app = await emptyNotebook();
  const { page, id, context } = app;
  await page.getByRole('switch', { name: /écrites à la main/ }).check();
  await fileInput(page).setInputFiles(fixture('manuscrit/gochi-hand.jpg'));
  await page.waitForSelector('.hw-review', { timeout: 90000 });
  await page.getByRole('textbox', { name: /Texte lu sur la photo/ }).fill('   ');
  await page.getByRole('button', { name: 'Ajouter au carnet' }).click();
  await page.locator('.q-item[data-status=cancelled]').waitFor();
  assert.equal((await storedSources(page, id)).sources.length, 0);
  await context.close();
});

test('texte imprimé (interrupteur éteint) : aucune relecture imposée, la photo est lue et ajoutée directement', async () => {
  const app = await emptyNotebook();
  const { page, id, context } = app;
  await fileInput(page).setInputFiles(fixture('photo.png'));
  await page.locator('.q-item[data-status=done]').waitFor({ timeout: 90000 });
  assert.equal(await page.locator('.hw-review').count(), 0, 'pas d’écran de relecture pour de l’imprimé');
  const { sources, text } = await storedSources(page, id);
  assert.equal(sources.length, 1);
  assert.notEqual(sources[0].meta.handwriting, true);
  assert.match(text, /photosynthèse/i);
  await page.locator('.source .chip', { hasText: /Lu par OCR/ }).waitFor();
  await assertClean(app);
  await context.close();
});

test('l’interrupteur se règle au clavier et explique ce qu’il change', async () => {
  const app = await emptyNotebook();
  const { page, context } = app;
  const sw = page.getByRole('switch', { name: /écrites à la main/ });
  await sw.focus();
  await page.keyboard.press('Space');
  assert.equal(await sw.isChecked(), true);
  await page.keyboard.press('Space');
  assert.equal(await sw.isChecked(), false);
  assert.match(await page.locator('#hw-switch-hint').textContent(), /relire et corriger/);
  await context.close();
});

test('le message d’échec de la lecture d’une photo imprimée propose l’interrupteur', async () => {
  const app = await emptyNotebook();
  const { page, context } = app;
  // une page blanche : rien à lire
  const blank = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 1200;
    const x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, 1200, 1200);
    return c.toDataURL('image/png').split(',')[1];
  });
  await fileInput(page).setInputFiles({ name: 'blanc.png', mimeType: 'image/png', buffer: Buffer.from(blank, 'base64') });
  await page.locator('.q-item[data-status=error]').waitFor({ timeout: 90000 });
  assert.match(await page.locator('.q-item .q-note').textContent(), /Les photos sont écrites à la main/);
  await context.close();
});
