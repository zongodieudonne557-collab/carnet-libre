// Version PC (Electron) : desktop/preload.cjs pose un objet `carnetDesktop` dans la page ; il n'existe pas dans un navigateur.
// Tout le reste de l'appli est identique, c'est le même code.

/** @returns {{version: string, platform: string, arch: string, portable: boolean, electron: string, chrome: string, print: () => Promise<{ok: boolean}>, savePdf: () => Promise<{ok: boolean, canceled?: boolean, path?: string}>} | null} */
export const desktop = () => globalThis.carnetDesktop ?? null;

export const isDesktop = () => !!desktop();

/** Imprime la page (fenêtre d'impression de Windows dans la version PC, celle du navigateur sinon). */
export async function printPage() {
  const d = desktop();
  if (d?.print) {
    try {
      return (await d.print())?.ok !== false;
    } catch {
      return false;
    }
  }
  globalThis.print();
  return true;
}

/** Enregistre la page en PDF (version PC seulement). */
export async function savePagePdf() {
  const d = desktop();
  if (!d?.savePdf) return { ok: false, unsupported: true };
  try {
    return await d.savePdf();
  } catch {
    return { ok: false };
  }
}
