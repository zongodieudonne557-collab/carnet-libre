// Installer Carnet Libre comme une appli (PWA) : détecter si c'est déjà fait, proposer l'installation
// quand le navigateur le permet, et expliquer sinon comment faire selon le navigateur.
// Rien ne part sur Internet : c'est le même site, simplement gardé sur l'appareil avec son icône.

/**
 * @param {string} [ua] navigator.userAgent
 * @param {{maxTouchPoints?: number}} [nav]
 * @returns {{browser: 'edge'|'chrome'|'firefox'|'safari'|'other', os: 'windows'|'mac'|'linux'|'android'|'ios'|'other', mobile: boolean}}
 */
export function detectBrowser(ua = '', nav = {}) {
  const u = String(ua);
  let os = 'other';
  if (/Android/i.test(u)) os = 'android';
  else if (/iPhone|iPad|iPod/i.test(u) || (/Macintosh/i.test(u) && (nav.maxTouchPoints ?? 0) > 1)) os = 'ios';
  else if (/Windows/i.test(u)) os = 'windows';
  else if (/Macintosh|Mac OS X/i.test(u)) os = 'mac';
  else if (/Linux|X11|CrOS/i.test(u)) os = 'linux';
  const mobile = os === 'android' || os === 'ios';
  let browser = 'other';
  if (/Edg(e|A|iOS)?\//.test(u)) browser = 'edge';
  else if (/Firefox\/|FxiOS\//.test(u)) browser = 'firefox';
  else if (/OPR\/|SamsungBrowser\/|Opera/.test(u)) browser = 'other';
  else if (/Chrome\/|Chromium\/|CriOS\//.test(u)) browser = 'chrome'; // Brave, Vivaldi… se présentent comme Chrome
  else if (/Safari\//.test(u)) browser = 'safari';
  return { browser, os, mobile };
}

/**
 * Explications d'installation (quand le navigateur ne propose pas de bouton direct).
 * @param {ReturnType<typeof detectBrowser>} info
 * @param {{secure?: boolean}} [opts]
 * @returns {{title: string, steps: string[], supported: boolean}}
 */
export function installAdvice(info, { secure = true } = {}) {
  if (!secure) {
    return {
      supported: false,
      title: 'Installation impossible depuis cette adresse',
      steps: ['L’installation demande une adresse en https:// (par exemple GitHub Pages) ou http://localhost. Ouvre Carnet Libre depuis une telle adresse, puis reviens ici.'],
    };
  }
  const { browser, os } = info;
  if (os === 'ios') {
    return {
      supported: true,
      title: 'Sur iPhone et iPad',
      steps: ['Ouvre Carnet Libre dans Safari.', 'Touche le bouton Partager (un carré avec une flèche vers le haut).', 'Choisis « Sur l’écran d’accueil », puis « Ajouter ».'],
    };
  }
  if (os === 'android') {
    return {
      supported: true,
      title: 'Sur Android',
      steps: ['Ouvre Carnet Libre dans Chrome.', 'Touche le menu ⋮ en haut à droite.', 'Choisis « Installer l’application » (ou « Ajouter à l’écran d’accueil »).'],
    };
  }
  if (browser === 'edge') {
    return {
      supported: true,
      title: 'Avec Microsoft Edge',
      steps: ['Clique sur l’icône d’installation à droite de la barre d’adresse, si elle apparaît.', 'Sinon, ouvre le menu « … » en haut à droite, puis « Applications », puis « Installer ce site en tant qu’application ».', 'Confirme avec « Installer ».'],
    };
  }
  if (browser === 'chrome') {
    return {
      supported: true,
      title: 'Avec Chrome, Brave ou un navigateur proche',
      steps: ['Clique sur l’icône d’installation à droite de la barre d’adresse, si elle apparaît.', 'Sinon, ouvre le menu ⋮ en haut à droite et cherche « Installer Carnet Libre » (parfois sous « Enregistrer et partager » → « Installer la page en tant qu’application »).', 'Confirme avec « Installer ».'],
    };
  }
  if (browser === 'safari' && os === 'mac') {
    return {
      supported: true,
      title: 'Avec Safari sur Mac',
      steps: ['Ouvre le menu « Fichier ».', 'Choisis « Ajouter au Dock ».'],
    };
  }
  if (browser === 'firefox') {
    return {
      supported: false,
      title: 'Avec Firefox',
      steps: ['Firefox ne propose pas toujours l’installation comme appli sur ordinateur. Carnet Libre marche très bien dans un onglet, même hors ligne.', 'Pour l’avoir dans sa propre fenêtre, ouvre cette même adresse dans Chrome, Edge ou Brave et installe-la depuis là.'],
    };
  }
  return {
    supported: false,
    title: 'Avec ton navigateur',
    steps: ['Cherche dans le menu du navigateur une entrée « Installer » ou « Ajouter à l’écran d’accueil ». Sinon, ouvre cette adresse dans Chrome ou Edge.'],
  };
}

/** La page tourne-t-elle dans la fenêtre de l'appli installée (et non dans un onglet) ? */
export function isStandalone(win = globalThis) {
  try {
    const mm = (q) => !!win.matchMedia?.(q).matches;
    return mm('(display-mode: standalone)') || mm('(display-mode: window-controls-overlay)') || mm('(display-mode: minimal-ui)') || win.navigator?.standalone === true;
  } catch {
    return false;
  }
}

// --- état partagé : l'événement « beforeinstallprompt » n'arrive qu'une fois, tôt, il faut donc l'écouter dès le démarrage.
let deferred = null;
let installedNow = false;
let watching = false;
const listeners = new Set();
const notify = () => {
  for (const fn of [...listeners]) {
    try {
      fn(installState());
    } catch (e) {
      console.error(e);
    }
  }
};

/** À appeler une fois au démarrage de l'appli. */
export function watchInstall(win = globalThis) {
  if (watching || typeof win.addEventListener !== 'function') return;
  watching = true;
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // on affichera nous-mêmes un bouton « Installer » dans Réglages
    deferred = e;
    notify();
  });
  win.addEventListener('appinstalled', () => {
    deferred = null;
    installedNow = true;
    notify();
  });
}

/**
 * @returns {{installed: boolean, canPrompt: boolean, secure: boolean, info: ReturnType<typeof detectBrowser>, advice: ReturnType<typeof installAdvice>}}
 */
export function installState(win = globalThis) {
  const secure = win.isSecureContext !== false;
  const info = detectBrowser(win.navigator?.userAgent, win.navigator);
  return {
    installed: installedNow || isStandalone(win),
    canPrompt: !!deferred,
    secure,
    info,
    advice: installAdvice(info, { secure }),
  };
}

/** Appelle `fn` à chaque changement d'état ; renvoie la fonction qui arrête l'écoute. */
export function onInstallChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Ouvre la fenêtre d'installation du navigateur (doit venir d'un clic).
 * @returns {Promise<'accepted'|'dismissed'|'unavailable'>}
 */
export async function promptInstall() {
  const ev = deferred;
  if (!ev) return 'unavailable';
  deferred = null; // un événement ne sert qu'une fois
  try {
    await ev.prompt();
    const choice = await ev.userChoice;
    return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'unavailable';
  } finally {
    notify();
  }
}
