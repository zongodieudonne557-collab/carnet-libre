'use strict';
// Seul pont entre la page et l'ordinateur : quelques informations et deux actions (imprimer, PDF).
// La page n'a accès ni à Node, ni aux fichiers, ni au réseau par ce biais.
const { contextBridge, ipcRenderer } = require('electron');

const info = ipcRenderer.sendSync('desktop:info');

contextBridge.exposeInMainWorld(
  'carnetDesktop',
  Object.freeze({
    version: String(info.version),
    platform: String(info.platform),
    arch: String(info.arch),
    portable: !!info.portable,
    electron: String(info.electron),
    chrome: String(info.chrome),
    print: () => ipcRenderer.invoke('desktop:print'),
    savePdf: () => ipcRenderer.invoke('desktop:save-pdf'),
  })
);
