// Bouton « Se connecter avec OpenRouter » (Réglages) et retour de la connexion au démarrage de l'appli.
// La logique sûre (PKCE, échange du code) est dans src/ai/openrouter-login.js ; ici on ne fait que l'interface.
import { KEYS_PAGE, LoginError, beginLogin, cleanReturnUrl, finishLogin, loginMessage, markJustConnected, readReturn } from '../ai/openrouter-login.js';
import { getApiKey, getSettings, setApiKey, updateSettings } from '../settings.js';
import { h, icon, mount, toast } from './dom.js';

const field = (id, label, control, hint) => h('div.field', h('label', { for: id }, label), control, hint ? h('span.hint', { id: `${id}-hint` }, hint) : null);
const callout = (kind, ic, ...content) => h(`div.callout${kind ? `.callout-${kind}` : ''}`, icon(ic), h('div', content));

/** Range la clé reçue, choisit OpenRouter comme IA, et prévient la page Réglages de charger la liste des modèles. */
async function adoptKey(key) {
  const ai = getSettings().ai;
  await updateSettings({ ai: { provider: 'openrouter', model: ai.models?.openrouter || '' } });
  await setApiKey(key, getSettings().ai.remember, 'openrouter');
  markJustConnected();
}

/**
 * Au démarrage : OpenRouter vient-il de ramener la personne ici avec un code ? Si oui, on termine la connexion,
 * on nettoie l'adresse et on ouvre les Réglages. À appeler après le chargement des réglages, avant le routeur.
 */
export async function completeLoginOnBoot() {
  const back = readReturn();
  if (!back) return;
  cleanReturnUrl(); // le code ne doit pas rester dans la barre d'adresse
  location.hash = '#/reglages';
  try {
    if ('error' in back) throw new LoginError('denied', loginMessage('denied'));
    await adoptKey(await finishLogin(back));
    toast('Connecté à OpenRouter. Choisis un modèle ci-dessous (les gratuits finissent par « :free »).', { kind: 'ok', timeout: 8000 });
  } catch (e) {
    console.warn('Connexion OpenRouter :', e?.kind || e?.message);
    toast(e instanceof LoginError ? e.message : loginMessage('response'), { kind: 'error', timeout: 12000 });
  }
}

/**
 * Bloc de connexion du panneau OpenRouter.
 * @param {{rerender: () => void}} p
 */
export function openrouterConnect({ rerender }) {
  const status = h('div', { 'aria-live': 'polite' });
  const say = (kind, text) => mount(status, text ? callout(kind, kind === 'ok' ? 'circle-check' : 'triangle-alert', h('p', text)) : null);
  const codeZone = h('div.login-code', { hidden: true });
  const connected = !!getApiKey('openrouter');

  async function start(btn) {
    btn.disabled = true;
    say('', '');
    try {
      const { url, mode } = await beginLogin();
      if (mode === 'redirect') {
        location.assign(url); // OpenRouter nous ramène ici avec un code (voir completeLoginOnBoot)
        return;
      }
      showCodeEntry(url);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      say('bad', e?.message || loginMessage('response'));
    } finally {
      btn.disabled = false;
    }
  }

  function showCodeEntry(url) {
    const input = h('input', { id: 'or-code', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: 'Colle ici le code', 'aria-describedby': 'or-code-hint' });
    const go = h(
      'button.btn.btn-primary',
      {
        type: 'button',
        onclick: async (e) => {
          const btn = e.currentTarget;
          if (!input.value.trim()) return say('warn', 'Colle d’abord le code que montre openrouter.ai.');
          btn.disabled = true;
          say('', 'Connexion en cours…');
          try {
            await adoptKey(await finishLogin({ code: input.value }));
            toast('Connecté à OpenRouter.', { kind: 'ok', timeout: 4000 });
            rerender();
          } catch (err) {
            say('bad', err instanceof LoginError ? err.message : loginMessage('response'));
            btn.disabled = false;
          }
        },
      },
      icon('circle-check', { size: 18 }),
      'Valider le code'
    );
    codeZone.hidden = false;
    mount(
      codeZone,
      h('p', 'Ici, la page de connexion s’ouvre dans ton navigateur. Connecte-toi, autorise « Carnet Libre », puis copie le code qu’OpenRouter affiche et colle-le ci-dessous.'),
      h('p', h('a.btn.btn-sm', { href: url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link', { size: 16 }), 'Rouvrir la page de connexion')),
      field('or-code', 'Code affiché par OpenRouter', input, 'Il ne vaut que 10 minutes et ne sert qu’une fois.'),
      go
    );
    input.focus();
  }

  return h(
    'div.login-block',
    h('h4', 'Le plus simple : te connecter avec ton compte'),
    h('p', 'Pas de clé à copier. Tu vas sur openrouter.ai, tu t’y connectes (le compte est gratuit), tu autorises « Carnet Libre », et tu reviens ici. Un seul compte donne accès à des modèles de DeepSeek, de Meta (Llama), de Google (Gemini), de Mistral… Certains sont gratuits (limités par jour) et suffisent pour réviser ; les autres demandent d’acheter des crédits chez OpenRouter.'),
    h(
      'div.btn-row',
      h('button.btn.btn-primary', { type: 'button', onclick: (e) => start(e.currentTarget) }, icon('log-in', { size: 18 }), connected ? 'Me reconnecter avec OpenRouter' : 'Se connecter avec OpenRouter'),
      connected
        ? h(
            'button.btn',
            {
              type: 'button',
              onclick: async () => {
                await setApiKey('', getSettings().ai.remember, 'openrouter');
                toast('Déconnecté : la clé est oubliée sur cet appareil. Pour la révoquer aussi chez OpenRouter, ouvre openrouter.ai/keys.', { timeout: 7000 });
                rerender();
              },
            },
            icon('log-out', { size: 18 }),
            'Oublier la clé'
          )
        : null
    ),
    h(
      'p.hint',
      'Carnet Libre ne voit jamais ton mot de passe : OpenRouter lui donne seulement une clé liée à ton compte, que tu peux révoquer à tout moment sur ',
      h('a', { href: KEYS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'openrouter.ai/keys'),
      '.'
    ),
    status,
    codeZone
  );
}
