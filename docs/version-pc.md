# Carnet Libre pour PC (.exe)

La version PC, c'est **la même appli**, dans **sa propre fenêtre** et avec **son icône**, qui s'installe comme un programme Windows. Tout est inclus dans l'installateur : le lecteur de PDF, la lecture du texte des photos (OCR, en français) et les mathématiques. Elle s'ouvre et travaille **sans Internet**. Internet ne sert que si tu choisis une IA en ligne.

C'est exactement le même code que le site : tout ce qui marche dans le navigateur (cartes, quiz, fiches, podcast, diapos, PDF, OCR, formules, IA locale ou en ligne) marche dans la version PC.

## 1. Télécharger

1. Va sur la page des versions : <https://github.com/zongodieudonne557-collab/carnet-libre/releases>.
2. Dans la dernière version, télécharge **un** fichier :
   - **`Carnet-Libre-Installateur-…-x64.exe`** : l'installateur, recommandé. Il crée l'icône sur le bureau et dans le menu Démarrer.
   - **`Carnet-Libre-Portable-…-x64.exe`** : sans installation, à lancer par double-clic, pratique pour une clé USB ou un ordinateur partagé.
   - Les mêmes fichiers terminés par **`-ia32.exe`** sont pour un Windows 32 bits (anciens ordinateurs). Pour savoir lequel prendre : *Paramètres → Système → À propos*, ligne « Type du système ». « 64 bits » : prends `x64`.
3. Facultatif : compare l'empreinte du fichier avec celle de `SHA256SUMS.txt` (dans PowerShell : `Get-FileHash .\fichier.exe`). Si elles sont différentes, ne lance pas le fichier.

Le fichier pèse un peu moins de 100 Mo, parce qu'il contient son propre moteur (le même que Chrome) : c'est ce qui permet de ne rien dépendre du navigateur installé.

**Il faut Windows 10 ou 11.**

## 2. Installer

1. Double-clique sur l'installateur. Il s'installe pour toi seul, **sans droit d'administrateur**. Tu peux choisir le dossier.
2. **Windows peut afficher « Windows a protégé votre PC »** (SmartScreen). C'est normal : le programme n'est pas signé par un éditeur reconnu, car une signature coûte cher chaque année. Clique sur **« Informations complémentaires »**, puis **« Exécuter quand même »**. Si tu as vérifié l'empreinte (étape 1), tu sais que le fichier est bien celui publié ici.
3. Lance **Carnet Libre** depuis le bureau ou le menu Démarrer.

## 3. Reprendre tes carnets de la version web

Les carnets de la version web (dans ton navigateur) et ceux de la version PC sont **séparés**. Pour les passer de l'une à l'autre :

1. Dans la version web : **Réglages → Mes données**, télécharge une **sauvegarde**.
2. Dans la version PC : **Réglages → Mes données**, **restaure** cette sauvegarde.

Les clés d'IA et les réglages ne sont jamais dans la sauvegarde : saisis-les à nouveau dans la version PC (Réglages → Intelligence artificielle).

## Ce qui est propre à la version PC

- **Imprimer** ouvre la fenêtre d'impression de Windows, et **« Enregistrer en PDF »** crée un fichier PDF sans imprimante (fiches et diapos). Les mêmes commandes sont dans le menu **Fichier** (appuie sur `Alt` pour montrer la barre de menus).
- **Clic droit** : couper, copier, coller, et suggestions d'orthographe si ton système en fournit.
- **Zoom** du texte avec `Ctrl` + `+` / `-`, plein écran avec `F11`.
- **Une seule fenêtre** : relancer le programme ramène celle qui est déjà ouverte. Sa taille et sa place sont retenues.
- Les liens s'ouvrent dans ton navigateur habituel.
- **Voix de lecture** : ce sont celles de Windows. Si aucune voix française n'est disponible, ajoutes-en une dans les paramètres de Windows (langue et voix).

## Où sont mes données ?

Dans le dossier `%APPDATA%\Carnet Libre` de ton compte Windows (colle ce chemin dans la barre d'adresse de l'Explorateur). Rien n'est envoyé nulle part.

## Mettre à jour

Il n'y a **pas de mise à jour automatique** : le programme ne se connecte à rien sans que tu le décides. Pour passer à une nouvelle version, télécharge le nouvel installateur sur la page des versions et lance-le : **tes carnets sont conservés**. La version installée est indiquée dans **Réglages → Installer l'appli**.

## Désinstaller

*Paramètres → Applications → Applications installées → Carnet Libre → Désinstaller.* Tes carnets restent dans `%APPDATA%\Carnet Libre` : pour les effacer, utilise avant **Réglages → Mes données → Tout effacer**. La version portable se supprime en effaçant son fichier.

## Confidentialité de la version PC

Voir [PRIVACY.md](../PRIVACY.md), section « Dans la version PC ». En bref : aucune statistique, aucune mise à jour automatique ; la fenêtre refuse toute connexion sauf vers les IA que tu as choisies et vers ton propre ordinateur ; la page n'a accès ni à tes fichiers ni à Node.

## Limites connues

- Le programme **n'est pas signé** (avertissement SmartScreen au premier lancement, voir plus haut).
- **Windows seulement** pour l'instant. Le même code se construit pour macOS et Linux, mais ce n'est ni fourni ni testé.
- La version 32 bits (`ia32`) est construite et vérifiée sur un Windows 64 bits, pas sur une vraie machine 32 bits.
- Les vérifications automatiques ont été écrites et passées sous Linux ; elles sont rejouées sur un vrai Windows à chaque construction (voir plus bas), mais l'installateur n'a pas été essayé à la main sur un ordinateur de bureau.

---

## Pour les développeuses et développeurs

### Lancer sans installer

```bash
npm install                  # outils de test (racine)
cd desktop && npm install    # Electron et electron-builder
npm run desktop              # depuis la racine : prépare desktop/app puis ouvre la fenêtre
```

### Construire les .exe

```bash
cd desktop
npm run dist                 # x64 : installateur + portable, dans desktop/dist/
npm run dist:ia32            # Windows 32 bits
npm run pack                 # dossier non emballé (pour les tests), sur n'importe quel système
```

Fabriquer l'installateur Windows demande Windows (ou Wine). C'est pourquoi la construction officielle se fait sur GitHub, dans `.github/workflows/version-pc.yml`.

### Tester

```bash
node --test test/unit/desktop.test.mjs          # règles du processus principal, sans Electron
npm run test:desktop                            # 14 vérifications dans la vraie fenêtre
CARNET_PACKAGED="chemin/vers/Carnet Libre.exe" npm run test:desktop   # même chose sur le programme emballé
```

Sous Linux sans écran : `xvfb-run -a npm run test:desktop`.

### Publier une version

1. Change le numéro dans `package.json` et `src/version.js` (un test vérifie qu'ils sont identiques), puis relance `npm run precache`.
2. Sur GitHub : **Releases → Draft a new release**, crée l'étiquette `vX.Y.Z` (le même numéro, précédé de `v`) et publie.
3. Le workflow construit les quatre .exe sur Windows, relance les vérifications dans la vraie fenêtre, puis les ajoute à la version avec `SHA256SUMS.txt` (compte une dizaine de minutes).

Sans publier de version : onglet **Actions → Version PC (Windows) → Run workflow**, puis télécharge les fichiers en bas de la page de l'exécution.

### Comment c'est fait

- `desktop/main.cjs` (processus principal) : les fichiers sont lus sur le disque et servis à l'adresse `app://carnet-libre/` (aucun serveur, aucun port ouvert). Seuls `index.html`, `manifest.webmanifest`, `css/`, `src/`, `icons/`, `vendor/` et les fichiers de licence sont lisibles ; les types de fichiers sont fixés par le programme.
- La page tourne avec `contextIsolation`, sans Node, dans le bac à sable de Chromium ; `desktop/preload.cjs` n'expose que des informations et deux actions (imprimer, PDF).
- La politique de sécurité de `index.html` est lue au démarrage et appliquée à tous les fichiers servis, y compris les workers. Une seconde barrière coupe, côté session, toute requête hors des adresses de `connect-src`.
- Autorisations : seulement le presse-papiers et le plein écran, pour l'appli. Pas de caméra, de micro, de position.
- Pas de service worker : tout est déjà sur le disque ; les sections « Hors ligne » et « Installer l'appli » des Réglages s'adaptent.
- `desktop/lib/*.cjs` : les règles (fichiers, liens, autorisations, réseau, fenêtre, menus) sont des fonctions simples, testées sans Electron.
