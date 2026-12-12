// Installation sur ordinateur : le navigateur juge-t-il l'appli installable, et le bouton d'installation marche-t-il ?
//   node --test test/e2e/install.e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cspViolations, launch, openApp } from './helpers.mjs';

let env;
before(async () => {
  env = await launch();
});
after(async () => {
  await env.close();
});

test('installable : le manifeste et le service worker satisfont les critères de Chromium', async () => {
  const { page, context, log } = await openApp(env, { hash: '#/reglages', query: '' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForSelector('.settings h1');
  const cdp = await context.newCDPSession(page);
  const { url, errors, data } = await cdp.send('Page.getAppManifest');
  assert.ok(url.endsWith('/manifest.webmanifest'), url);
  assert.deepEqual(errors, [], 'le manifeste est lu sans erreur');
  const m = JSON.parse(data);
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.sizes === '192x192') && m.icons.some((i) => i.sizes === '512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors, [], `erreurs d'installabilité : ${JSON.stringify(installabilityErrors)}`);
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.external, []);
  assert.deepEqual(await cspViolations(page), []);
  await context.close();
});

test('réglages : conseils d’installation sans bouton, puis bouton dès que le navigateur le propose', async () => {
  const { page, context, log } = await openApp(env, { hash: '#/reglages' });
  await page.waitForSelector('.install-body');
  const section = page.locator('section', { has: page.locator('h2#set-installer') });
  assert.match(await section.locator('h2').innerText(), /Installer l’appli/);
  assert.equal(await section.locator('button', { hasText: /Installer sur/ }).count(), 0, 'pas de bouton tant que le navigateur ne le permet pas');
  assert.match(await section.locator('.install-body').innerText(), /Installer/, 'des conseils sont affichés à la place');

  // Le navigateur propose l'installation (événement simulé : Chromium sans écran ne l'envoie pas).
  await page.evaluate(() => {
    const ev = new Event('beforeinstallprompt', { cancelable: true });
    window.__prompted = 0;
    ev.prompt = async () => void window.__prompted++;
    ev.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(ev);
  });
  const btn = section.locator('button', { hasText: 'Installer sur cet ordinateur' });
  await btn.waitFor();
  await btn.click();
  await page.waitForFunction(() => window.__prompted === 1);
  await page.waitForSelector('.toast', { timeout: 5000 });
  assert.match(await page.locator('.toast').first().innerText(), /installée/);

  // Une fois l'appli installée, la section le dit.
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await section.locator('.chip-ok', { hasText: 'Installée' }).waitFor();
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.external, []);
  assert.deepEqual(await cspViolations(page), []);
  await context.close();
});
