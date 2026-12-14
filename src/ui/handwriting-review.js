// Relecture d'une page écrite à la main : la photo à côté du texte lu, avec les mots douteux à portée de clic.
// L'ordinateur lit l'écriture manuscrite beaucoup moins bien que l'imprimé : on ne range jamais ce texte dans le carnet
// sans que la personne l'ait vu et, si besoin, corrigé.
import { findWord } from '../import/handwriting.js';
import { h, icon, openDialog, plural } from './dom.js';

/**
 * @param {{file: Blob, text: string, doubtful?: {text: string, confidence: number}[], title?: string}} p
 * @returns {Promise<string|null>} le texte relu, ou null si la personne renonce à l'ajout
 */
export async function reviewHandwriting({ file, text, doubtful = [], title = 'Relis ce que l’ordinateur a lu' }) {
  const url = URL.createObjectURL(file);
  const area = h('textarea.hw-text', { 'data-autofocus': '', rows: 12, lang: 'fr', spellcheck: 'true', 'aria-label': 'Texte lu sur la photo (modifiable)', 'aria-describedby': 'hw-help' });
  area.value = text;

  const pick = (w, chip) => {
    const at = findWord(area.value, w.text);
    chip.classList.add('is-seen');
    if (!at) return;
    area.focus({ preventScroll: true });
    area.setSelectionRange(at.start, at.end);
    // fait défiler le champ jusqu'au mot (setSelectionRange ne le fait pas partout)
    const line = area.value.slice(0, at.start).split('\n').length - 1;
    const lh = parseFloat(getComputedStyle(area).lineHeight) || 24;
    area.scrollTop = Math.max(0, line * lh - area.clientHeight / 2);
  };

  const chips = doubtful.map((w) => {
    const chip = h('button.chip.chip-warn.hw-doubt', { type: 'button', title: `Confiance de lecture : ${w.confidence} %` }, w.text);
    chip.addEventListener('click', () => pick(w, chip));
    return chip;
  });

  const photo = h('figure.hw-photo', h('img', { src: url, alt: 'Ta page photographiée' }));
  const zoom = h('button.btn.btn-quiet.btn-sm.hw-zoom', { type: 'button', 'aria-pressed': 'false' }, icon('maximize', { size: 16 }), 'Agrandir la photo');
  zoom.addEventListener('click', () => {
    const big = photo.classList.toggle('is-big');
    zoom.setAttribute('aria-pressed', String(big));
    zoom.lastChild.textContent = big ? 'Réduire la photo' : 'Agrandir la photo';
  });

  const body = h(
    'div.hw-review',
    h('div.hw-left', photo, zoom),
    h(
      'div.hw-side',
      h('p.small', { id: 'hw-help' }, 'Compare avec la photo et corrige ce qui est faux. C’est ce texte, et seulement lui, qui servira ensuite pour les réponses, les cartes et les quiz.'),
      area,
      doubtful.length
        ? h('div.hw-doubts', h('p.small', icon('triangle-alert', { size: 16 }), ` ${plural(doubtful.length, 'mot')} à vérifier en priorité (clique pour le retrouver dans le texte) :`), h('div.chips', chips))
        : h('p.small.muted', 'Aucun mot ne paraît douteux à l’ordinateur, mais relis quand même : il se trompe aussi avec confiance.')
    )
  );

  let out;
  try {
    out = await openDialog({
      title,
      size: 'wide',
      dismissible: false,
      body,
      actions: [
        { label: 'Ne pas ajouter', value: false, kind: 'quiet' },
        { label: 'Ajouter au carnet', value: true, kind: 'primary' },
      ],
    });
  } finally {
    URL.revokeObjectURL(url);
  }
  if (out !== true) return null;
  const finalText = area.value.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim();
  return finalText.replace(/\s/g, '').length >= 5 ? finalText : null;
}
