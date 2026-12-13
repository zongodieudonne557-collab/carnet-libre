// Réglages : installer Carnet Libre comme une appli (icône sur le bureau, fenêtre à part, ouverture sans Internet).
import { desktop } from '../desktop.js';
import { installState, onInstallChange, promptInstall } from '../install.js';
import { h, icon, mount, toast } from './dom.js';

export function installSection(onCleanup) {
  const d = desktop();
  if (d) return desktopInstall(d);
  const root = h('div.install');
  const body = h('div.install-body', { 'aria-live': 'polite' });

  function paint() {
    const st = installState();
    if (st.installed) {
      mount(body, h('p', h('span.chip.chip-ok', icon('circle-check', { size: 14 }), 'Installée'), ' Tu utilises déjà la version installée : elle a sa propre fenêtre et s’ouvre depuis le bureau, le menu Démarrer ou le Dock.'));
      return;
    }
    if (st.canPrompt) {
      mount(
        body,
        h('div.btn-row', h('button.btn.btn-primary', { type: 'button', onclick: install }, icon('download', { size: 18 }), st.info.mobile ? 'Installer sur cet appareil' : 'Installer sur cet ordinateur')),
        h('p.small.muted', 'Ton navigateur va te demander de confirmer. Tu pourras la désinstaller comme n’importe quelle appli.')
      );
      return;
    }
    const a = st.advice;
    mount(
      body,
      h('div.callout' + (a.supported ? '' : '.callout-warn'), icon(a.supported ? 'info' : 'triangle-alert'), h('div', h('p', h('strong', a.title)), h('ol.install-steps', a.steps.map((s) => h('li', s))))),
      a.supported ? h('p.small.muted', 'Le bouton « Installer » apparaît ici dès que le navigateur le permet (parfois après quelques secondes d’utilisation).') : null
    );
  }

  async function install() {
    const res = await promptInstall();
    if (res === 'accepted') toast('Carnet Libre est installée : cherche son icône sur le bureau ou dans le menu Démarrer.', { kind: 'ok' });
    else if (res === 'unavailable') toast('Le navigateur ne propose pas l’installation maintenant. Suis les indications ci-dessous.', { kind: 'error' });
    paint();
  }

  onCleanup?.(onInstallChange(paint));
  mount(
    root,
    h('p', 'Installée, Carnet Libre s’ouvre dans sa propre fenêtre, avec son icône, comme n’importe quelle appli, et même sans Internet. Ce n’est pas un programme à télécharger : c’est le même site, gardé sur ton appareil. Tes carnets y restent, rien n’est envoyé.'),
    body
  );
  paint();
  return root;
}

/** Version PC : déjà un programme installé ; on dit laquelle et comment la mettre à jour. */
function desktopInstall(d) {
  return h(
    'div.install',
    h('p', h('span.chip.chip-ok', icon('circle-check', { size: 14 }), 'Version PC'), ` Tu utilises Carnet Libre pour ordinateur, version ${d.version}${d.portable ? ' (portable)' : ''}.`),
    h(
      'p',
      'Il n’y a pas de mise à jour automatique : rien ne se connecte à Internet sans que tu le décides. Pour passer à une nouvelle version, télécharge le nouvel installateur sur ',
      h('a', { href: 'https://github.com/zongodieudonne557-collab/carnet-libre/releases', target: '_blank', rel: 'noopener noreferrer' }, 'la page des versions'),
      ' et lance-le : tes carnets sont conservés.'
    )
  );
}
