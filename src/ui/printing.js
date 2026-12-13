// Boutons « Imprimer » (et « Enregistrer en PDF » dans la version PC) des fiches et des diapos.
import { isDesktop, printPage, savePagePdf } from '../desktop.js';
import { h, icon, toast } from './dom.js';

export function printButtons() {
  const print = h('button.btn.btn-sm', { type: 'button', onclick: () => printPage() }, icon('printer', { size: 16 }), 'Imprimer');
  if (!isDesktop()) return [print];
  const pdf = h(
    'button.btn.btn-sm',
    {
      type: 'button',
      onclick: async () => {
        const r = await savePagePdf();
        if (r.ok) toast('PDF enregistré.', { kind: 'ok', timeout: 3000 });
        else if (!r.canceled) toast('Le PDF n’a pas pu être enregistré.', { kind: 'error' });
      },
    },
    icon('download', { size: 16 }),
    'Enregistrer en PDF'
  );
  return [print, pdf];
}
