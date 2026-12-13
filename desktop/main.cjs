'use strict';
// Carnet Libre pour PC : la même appli que sur le web, dans sa propre fenêtre.
//   - les fichiers de l'appli sont lus sur le disque (app://carnet-libre/), aucun serveur n'est lancé ;
//   - la page n'a pas accès à Node ni aux fichiers de l'ordinateur ;
//   - rien ne sort sur Internet en dehors des adresses que la politique de sécurité de l'appli autorise
//     (l'IA en ligne choisie par la personne, l'IA locale sur l'ordinateur).
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, protocol, screen, session, shell } = require('electron');
const { SCHEME, ORIGIN, mimeOf, readCsp, resolveRequest } = require('./lib/files.cjs');
const { buildContextTemplate, buildMenuTemplate } = require('./lib/menu.cjs');
const { externalTarget, isAppUrl, parseConnectSrc, permissionAllowed, requestAllowed } = require('./lib/policy.cjs');
const { MIN, sanitizeState } = require('./lib/windowstate.cjs');

const REPO = 'https://github.com/zongodieudonne557-collab/carnet-libre';
const isMac = process.platform === 'darwin';

// Dossier des données : par défaut celui d'Electron (%APPDATA%\Carnet Libre). Un autre dossier peut être imposé (tests).
if (process.env.CARNET_USER_DATA) app.setPath('userData', path.resolve(process.env.CARNET_USER_DATA));
app.setName('Carnet Libre');
if (process.platform === 'win32') app.setAppUserModelId('org.carnetlibre.app');

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

// Les fichiers de l'appli : dans le paquet (desktop/app) ou, en développement, à la racine du dépôt.
const WEB_ROOT = [path.join(__dirname, 'app'), path.join(__dirname, '..')].find((d) => fs.existsSync(path.join(d, 'index.html')));
const debug = process.argv.includes('--debug') || !!process.env.CARNET_DEBUG;

let csp = '';
let allowedHosts = [];
let win = null;

// ------------------------------------------------------------------ fichiers de l'appli
function serveApp() {
  protocol.handle(SCHEME, async (request) => {
    const r = resolveRequest(WEB_ROOT, request.url);
    const plain = (status, message) => new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (!('file' in r)) return plain(r.status, r.message);
    try {
      const data = await fs.promises.readFile(r.file);
      return new Response(data, {
        status: 200,
        headers: { 'content-type': mimeOf(r.file), 'content-length': String(data.length), 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache', ...(csp ? { 'content-security-policy': csp } : {}) },
      });
    } catch (e) {
      return e && e.code === 'ENOENT' ? plain(404, 'Introuvable') : plain(500, 'Erreur de lecture');
    }
  });
}

// ------------------------------------------------------------------ sécurité de la session
function lockSession(ses) {
  ses.setPermissionRequestHandler((wc, permission, callback, details) => callback(permissionAllowed(permission, details.requestingUrl || wc.getURL())));
  ses.setPermissionCheckHandler((wc, permission, origin) => permissionAllowed(permission, origin));
  ses.setDevicePermissionHandler(() => false);
  // Défense en plus de la politique de sécurité de la page : toute requête hors liste est coupée.
  ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !requestAllowed(details.url, allowedHosts) }));
  // Correcteur d'orthographe : jamais de téléchargement de dictionnaires chez Google (Electron le ferait par défaut).
  // Si le système fournit son propre correcteur (Windows), il est utilisé ; sinon pas de correction, mais aucun envoi.
  try {
    ses.setSpellCheckerDictionaryDownloadURL(`${ORIGIN}/dictionnaires/`);
    ses.setSpellCheckerLanguages(['fr-FR', 'en-US']);
  } catch {
    /* langues indisponibles : le correcteur du système reste en place */
  }
}

// ------------------------------------------------------------------ fenêtre
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
function loadState() {
  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
  } catch {
    /* premier lancement */
  }
  return sanitizeState(raw, screen.getAllDisplays().map((d) => d.workArea));
}
function saveState(w) {
  try {
    const b = w.isMaximized() || w.isFullScreen() ? w.getNormalBounds() : w.getBounds();
    fs.writeFileSync(stateFile(), JSON.stringify({ ...b, maximized: w.isMaximized() }));
  } catch {
    /* pas grave : on réessaiera à la prochaine fermeture */
  }
}

function openExternal(url) {
  const target = externalTarget(url);
  if (target) shell.openExternal(target);
}

async function printPage(wc) {
  return new Promise((resolve) => wc.print({ silent: false, printBackground: true }, (ok, why) => resolve({ ok, why: why || '' })));
}
async function savePdf(wc) {
  const parent = BrowserWindow.fromWebContents(wc) || undefined;
  const { canceled, filePath } = await dialog.showSaveDialog(parent, { title: 'Enregistrer en PDF', defaultPath: path.join(app.getPath('documents'), 'Carnet Libre.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (canceled || !filePath) return { ok: false, canceled: true };
  const data = await wc.printToPDF({ printBackground: true, preferCSSPageSize: true });
  await fs.promises.writeFile(filePath, data);
  return { ok: true, path: filePath };
}

function createWindow() {
  const st = loadState();
  win = new BrowserWindow({
    width: st.width,
    height: st.height,
    ...(st.x !== undefined ? { x: st.x, y: st.y } : {}),
    minWidth: MIN.width,
    minHeight: MIN.height,
    show: false,
    autoHideMenuBar: true,
    title: 'Carnet Libre',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1a2926' : '#fcfdff',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
      devTools: true,
    },
  });
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => saveState(win));
  win.on('closed', () => (win = null));
  win.loadURL(`${ORIGIN}/index.html`);
  if (debug) win.webContents.openDevTools({ mode: 'detach' });
}

// Aucune page ne peut ouvrir de nouvelle fenêtre ni quitter l'appli : les liens vont dans le navigateur du système.
app.on('web-contents-created', (_e, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (e, url) => {
    if (isAppUrl(url) || url.startsWith('devtools:')) return;
    e.preventDefault();
    openExternal(url);
  });
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.on('context-menu', (_ev, params) => {
    const tpl = buildContextTemplate({ params, replaceMisspelling: (s) => contents.replaceMisspelling(s), openLink: openExternal });
    if (tpl.length) Menu.buildFromTemplate(tpl).popup();
  });
});

// ------------------------------------------------------------------ messages de la page
const trusted = (e) => isAppUrl(e.senderFrame?.url || '');
ipcMain.on('desktop:info', (e) => {
  e.returnValue = trusted(e)
    ? { version: app.getVersion(), platform: process.platform, arch: process.arch, portable: !!process.env.PORTABLE_EXECUTABLE_DIR, electron: process.versions.electron, chrome: process.versions.chrome }
    : { version: '', platform: '', arch: '', portable: false, electron: '', chrome: '' };
});
ipcMain.handle('desktop:print', (e) => (trusted(e) ? printPage(e.sender) : { ok: false, why: 'refusé' }));
ipcMain.handle('desktop:save-pdf', (e) => (trusted(e) ? savePdf(e.sender) : { ok: false, why: 'refusé' }));

// ------------------------------------------------------------------ démarrage
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    if (!WEB_ROOT) {
      dialog.showErrorBox('Carnet Libre', 'Les fichiers de l’appli sont introuvables : réinstalle Carnet Libre.');
      return app.quit();
    }
    try {
      csp = readCsp(fs.readFileSync(path.join(WEB_ROOT, 'index.html'), 'utf8'));
    } catch {
      csp = '';
    }
    allowedHosts = parseConnectSrc(csp);
    lockSession(session.defaultSession);
    serveApp();
    const actions = {
      print: () => win && printPage(win.webContents),
      savePdf: () => win && savePdf(win.webContents),
      releases: () => openExternal(`${REPO}/releases`),
      project: () => openExternal(REPO),
      devtools: () => win && win.webContents.toggleDevTools(),
      about: () =>
        dialog.showMessageBox(win || undefined, {
          type: 'info',
          title: 'À propos de Carnet Libre',
          message: `Carnet Libre ${app.getVersion()}`,
          detail: `Libre et gratuit (licence MIT).\nTes carnets restent sur cet ordinateur ; rien n’est envoyé sans que tu le décides.\n\nElectron ${process.versions.electron} · Chromium ${process.versions.chrome}\n${REPO}`,
          buttons: ['Fermer'],
        }),
    };
    Menu.setApplicationMenu(Menu.buildFromTemplate(buildMenuTemplate({ isMac, appName: 'Carnet Libre', actions })));
    createWindow();
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  });
}
