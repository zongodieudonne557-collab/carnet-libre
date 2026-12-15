// Connexion « avec mon compte OpenRouter » : OAuth avec PKCE, sans serveur et sans clé à copier.
//
// Le principe, en clair :
//  1. Carnet Libre invente un secret (le « verifier ») et n'en envoie que l'empreinte (le « challenge »).
//  2. La personne va sur openrouter.ai, s'y connecte, autorise « Carnet Libre ».
//  3. OpenRouter la renvoie ici avec un code à usage unique (valable 10 minutes).
//  4. Carnet Libre échange ce code + le secret contre une clé d'API liée à son compte. Elle se révoque sur openrouter.ai/keys.
// Sans le secret, le code ne sert à rien : même si quelqu'un l'interceptait dans l'adresse, il ne pourrait pas l'échanger.
//
// Deux façons de revenir :
//  - « redirection » : OpenRouter ramène la personne sur la page de l'appli (https ou localhost) ;
//  - « code à coller » : quand la page ne peut pas être jointe (version PC, fichier local, réseau local en http),
//    OpenRouter affiche le code et la personne le colle dans l'appli.
//
// Ce module est pur : le stockage et `fetch` sont passés en paramètres, pour pouvoir le tester sans navigateur.
//
// Source : https://openrouter.ai/docs/guides/overview/auth/oauth

export const AUTH_URL = 'https://openrouter.ai/auth';
export const KEYS_URL = 'https://openrouter.ai/api/v1/auth/keys';
export const KEYS_PAGE = 'https://openrouter.ai/keys';
export const KEY_LABEL = 'Carnet Libre';

const PENDING = 'carnet-libre:openrouter-login';
const JUST_CONNECTED = 'carnet-libre:openrouter-connected';
/** Une connexion commencée il y a plus longtemps est abandonnée (le code d'OpenRouter ne vit que 10 minutes). */
export const MAX_AGE_MS = 15 * 60 * 1000;

export class LoginError extends Error {
  /** @param {'state'|'pending'|'expired'|'code'|'rate'|'network'|'response'|'denied'} kind */
  constructor(kind, message) {
    super(message);
    this.name = 'LoginError';
    this.kind = kind;
  }
}

// ------------------------------------------------------------------ PKCE

export function base64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Texte aléatoire sûr (n octets d'aléa → ~1,33 n caractères). */
export function randomToken(n = 48, crypto = globalThis.crypto) {
  return base64url(crypto.getRandomValues(new Uint8Array(n)));
}

/** Empreinte S256 du verifier (RFC 7636) : base64url(SHA-256(verifier)). */
export async function challengeOf(verifier, crypto = globalThis.crypto) {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

// ------------------------------------------------------------------ adresses

/** La page peut-elle être jointe par OpenRouter pour y ramener la personne ? https, ou http sur la machine elle-même. */
export function canRedirectBack(loc = globalThis.location) {
  if (!loc) return false;
  if (loc.protocol === 'https:') return true;
  return loc.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(loc.hostname);
}

/** Adresse de retour : la page de l'appli, sans « ?… » ni « #… ». */
export function callbackUrlOf(loc = globalThis.location) {
  return `${loc.origin}${loc.pathname}`;
}

/**
 * Adresse de la page de connexion d'OpenRouter.
 * @param {{challenge: string, callbackUrl?: string, state?: string, label?: string}} p sans `callbackUrl` : mode « code à coller »
 */
export function buildAuthUrl({ challenge, callbackUrl, state, label = KEY_LABEL }) {
  const u = new URL(AUTH_URL);
  if (callbackUrl) u.searchParams.set('callback_url', callbackUrl);
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  if (state) u.searchParams.set('state', state);
  if (label) u.searchParams.set('key_label', label);
  return u.toString();
}

// ------------------------------------------------------------------ connexion en cours

/** Stockage de la session du navigateur, ou null s'il est bloqué (navigation privée stricte, etc.). */
export function sessionStore() {
  try {
    const s = globalThis.sessionStorage;
    const probe = '__carnet_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const readPending = (storage) => {
  try {
    const p = JSON.parse(storage?.getItem(PENDING) || 'null');
    return p && typeof p.verifier === 'string' ? p : null;
  } catch {
    return null;
  }
};
const clearPending = (storage) => {
  try {
    storage?.removeItem(PENDING);
  } catch {
    /* sans stockage, rien à effacer */
  }
};

/**
 * Prépare une connexion : crée le secret, le range pour le retour, et donne l'adresse où envoyer la personne.
 * @param {{loc?: Location, storage?: Storage|null, crypto?: Crypto, now?: number, forceCode?: boolean}} [o]
 * @returns {Promise<{url: string, mode: 'redirect'|'code'}>}
 */
export async function beginLogin({ loc = globalThis.location, storage = sessionStore(), crypto = globalThis.crypto, now = Date.now(), forceCode = false } = {}) {
  const verifier = randomToken(48, crypto);
  const challenge = await challengeOf(verifier, crypto);
  // la redirection recharge la page : sans stockage de session, le secret serait perdu en route → mode « code à coller »
  const redirect = !forceCode && !!storage && canRedirectBack(loc);
  const state = redirect ? randomToken(16, crypto) : null;
  try {
    storage?.setItem(PENDING, JSON.stringify({ verifier, state, mode: redirect ? 'redirect' : 'code', at: now }));
  } catch {
    if (redirect) return beginLogin({ loc, storage: null, crypto, now, forceCode: true });
  }
  // sans stockage, le secret reste en mémoire le temps que la page vit (mode « code à coller » : la page ne se recharge pas)
  if (!storage) memory = { verifier, state: null, mode: 'code', at: now };
  return { url: buildAuthUrl({ challenge, callbackUrl: redirect ? callbackUrlOf(loc) : undefined, state }), mode: redirect ? 'redirect' : 'code' };
}
let memory = null;

/**
 * Regarde l'adresse de la page au démarrage : OpenRouter vient-il de renvoyer la personne ici avec un code ?
 * @returns {{code: string, state: string|null}|{error: string}|null}
 */
export function readReturn(search = globalThis.location?.search || '') {
  const q = new URLSearchParams(search);
  if (q.get('error')) return { error: q.get('error') };
  const code = q.get('code');
  return code ? { code, state: q.get('state') } : null;
}

/** Retire « code », « state » et « error » de la barre d'adresse (le code ne doit ni rester visible ni être ajouté aux favoris) ; le reste est gardé. */
export function cleanReturnUrl(loc = globalThis.location, history = globalThis.history) {
  try {
    const q = new URLSearchParams(loc.search || '');
    for (const k of ['code', 'state', 'error']) q.delete(k);
    const rest = q.toString();
    history.replaceState(history.state, '', `${loc.pathname}${rest ? `?${rest}` : ''}${loc.hash}`);
  } catch {
    /* pas grave : le code est à usage unique */
  }
}

const SAYS = {
  denied: 'Tu as refusé la connexion sur OpenRouter, ou elle a été interrompue. Rien n’a été enregistré.',
  state: 'Cette connexion n’a pas été reconnue (elle n’a pas été lancée depuis cette page). Pour ta sécurité elle a été ignorée : recommence avec le bouton.',
  pending: 'Il n’y a pas de connexion en cours dans cette fenêtre. Appuie sur « Se connecter avec OpenRouter », puis colle le code ici.',
  expired: 'La connexion a pris trop de temps (le code ne vaut que 10 minutes). Recommence avec le bouton.',
  code: 'OpenRouter a refusé ce code : il ne sert qu’une fois et seulement 10 minutes. Recommence avec le bouton.',
  rate: 'OpenRouter demande de patienter un peu. Réessaie dans une minute.',
  network: 'Impossible de joindre openrouter.ai. Vérifie ta connexion Internet, puis recommence. Tu peux aussi coller une clé à la main.',
  response: 'OpenRouter a répondu autrement que prévu. Recommence, ou colle une clé à la main.',
};
export const loginMessage = (kind) => SAYS[kind] || SAYS.response;

/**
 * Échange le code contre la clé d'API de la personne. Le code et le secret sont à usage unique : la connexion en cours est effacée
 * dans tous les cas, réussite ou non.
 * @param {{code: string, state?: string|null}} ret
 * @param {{storage?: Storage|null, fetchFn?: typeof fetch, now?: number, signal?: AbortSignal}} [o]
 * @returns {Promise<string>} la clé d'API
 */
export async function finishLogin({ code, state = null }, { storage = sessionStore(), fetchFn = globalThis.fetch.bind(globalThis), now = Date.now(), signal } = {}) {
  const pending = readPending(storage) || memory;
  clearPending(storage);
  memory = null;
  if (!pending) throw new LoginError('pending', SAYS.pending);
  if (now - pending.at > MAX_AGE_MS) throw new LoginError('expired', SAYS.expired);
  if (pending.state && pending.state !== state) throw new LoginError('state', SAYS.state);
  const clean = String(code || '').trim();
  if (!clean) throw new LoginError('code', SAYS.code);

  let res;
  try {
    res = await fetchFn(KEYS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: clean, code_verifier: pending.verifier, code_challenge_method: 'S256' }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal,
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new LoginError('network', SAYS.network);
  }
  if (res.status === 429) throw new LoginError('rate', SAYS.rate);
  if (!res.ok) throw new LoginError('code', SAYS.code);
  let key;
  try {
    key = (await res.json())?.key;
  } catch {
    key = null;
  }
  if (typeof key !== 'string' || key.length < 8) throw new LoginError('response', SAYS.response);
  return key;
}

// ------------------------------------------------------------------ « vient de se connecter »

/** Note, pour la page Réglages qui va s'afficher, que la connexion vient d'aboutir (pour charger la liste des modèles une fois). */
export function markJustConnected(storage = sessionStore()) {
  try {
    storage?.setItem(JUST_CONNECTED, '1');
  } catch {
    /* tant pis : la personne appuiera sur « Actualiser la liste » */
  }
}

/** Vrai une seule fois après une connexion réussie. */
export function takeJustConnected(storage = sessionStore()) {
  try {
    const v = storage?.getItem(JUST_CONNECTED) === '1';
    storage?.removeItem(JUST_CONNECTED);
    return v;
  } catch {
    return false;
  }
}
