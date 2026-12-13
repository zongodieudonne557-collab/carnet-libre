'use strict';
// Menus en français. Les actions propres à l'appli (imprimer, PDF, à propos…) sont fournies par main.cjs.
/**
 * @param {{isMac?: boolean, appName?: string, actions: Record<string, () => void>}} o
 */
function buildMenuTemplate({ isMac = false, appName = 'Carnet Libre', actions }) {
  const fichier = {
    label: 'Fichier',
    submenu: [
      { label: 'Imprimer…', accelerator: 'CommandOrControl+P', click: actions.print },
      { label: 'Enregistrer la page en PDF…', accelerator: 'CommandOrControl+Shift+P', click: actions.savePdf },
      { type: 'separator' },
      isMac ? { label: 'Fermer la fenêtre', role: 'close' } : { label: 'Quitter', accelerator: 'Alt+F4', role: 'quit' },
    ],
  };
  const edition = {
    label: 'Édition',
    submenu: [
      { label: 'Annuler', role: 'undo' },
      { label: 'Rétablir', role: 'redo' },
      { type: 'separator' },
      { label: 'Couper', role: 'cut' },
      { label: 'Copier', role: 'copy' },
      { label: 'Coller', role: 'paste' },
      { label: 'Tout sélectionner', role: 'selectAll' },
    ],
  };
  const affichage = {
    label: 'Affichage',
    submenu: [
      { label: 'Agrandir le texte', role: 'zoomIn' },
      { label: 'Réduire le texte', role: 'zoomOut' },
      { label: 'Taille normale', role: 'resetZoom' },
      { type: 'separator' },
      { label: 'Plein écran', role: 'togglefullscreen' },
    ],
  };
  const fenetre = { label: 'Fenêtre', submenu: [{ label: 'Réduire', role: 'minimize' }, { label: 'Agrandir', role: 'zoom' }] };
  const aide = {
    label: 'Aide',
    submenu: [
      { label: 'Voir les nouvelles versions', click: actions.releases },
      { label: 'Site du projet', click: actions.project },
      { label: 'Outils de développement (pour dépanner)', accelerator: 'CommandOrControl+Shift+I', click: actions.devtools },
      { type: 'separator' },
      { label: `À propos de ${appName}`, click: actions.about },
    ],
  };
  return [...(isMac ? [{ label: appName, submenu: [{ label: `À propos de ${appName}`, click: actions.about }, { type: 'separator' }, { label: 'Quitter', role: 'quit' }] }] : []), fichier, edition, affichage, fenetre, aide];
}

/** Menu du clic droit : couper / copier / coller dans les champs, copier ailleurs, suggestions d'orthographe. */
function buildContextTemplate({ params, replaceMisspelling, openLink }) {
  const t = [];
  if (params.misspelledWord) {
    for (const s of (params.dictionarySuggestions || []).slice(0, 5)) t.push({ label: s, click: () => replaceMisspelling(s) });
    if (t.length) t.push({ type: 'separator' });
  }
  if (params.linkURL) t.push({ label: 'Ouvrir le lien dans le navigateur', click: () => openLink(params.linkURL) });
  if (params.isEditable) {
    t.push({ label: 'Couper', role: 'cut', enabled: !!params.editFlags?.canCut }, { label: 'Copier', role: 'copy', enabled: !!params.editFlags?.canCopy }, { label: 'Coller', role: 'paste', enabled: !!params.editFlags?.canPaste }, { type: 'separator' }, { label: 'Tout sélectionner', role: 'selectAll' });
  } else if (params.selectionText) {
    t.push({ label: 'Copier', role: 'copy' }, { label: 'Tout sélectionner', role: 'selectAll' });
  }
  return t;
}

module.exports = { buildMenuTemplate, buildContextTemplate };
