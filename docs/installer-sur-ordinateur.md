# Installer Carnet Libre sur ton ordinateur

Installée, Carnet Libre s'ouvre dans **sa propre fenêtre**, avec **son icône** sur le bureau (ou dans le menu Démarrer, le Dock), comme n'importe quelle appli, et elle marche **sans Internet** une fois préparée. Ce n'est pas un programme à télécharger : c'est le même site, gardé sur ton appareil. Tes carnets restent sur l'ordinateur, rien n'est envoyé.

Il faut d'abord que l'appli soit **à une adresse web** (voir plus bas, deux façons de l'obtenir). Ensuite, l'installation prend dix secondes.

## 1. Obtenir une adresse

### A. GitHub Pages (recommandé : rien à installer sur ton ordinateur)

À faire une seule fois, sur le dépôt GitHub :

1. Ouvre le dépôt sur github.com, onglet **Settings** (Paramètres), puis **Pages** dans le menu de gauche.
2. Sous **Build and deployment**, **Source** : choisis **« Deploy from a branch »**.
3. **Branch** : `main`, dossier **`/ (root)`**, puis **Save**.
4. Attends une à deux minutes, rafraîchis la page : l'adresse apparaît en haut, de la forme `https://ton-compte.github.io/carnet-libre/`.

### B. Sur ton ordinateur, avec Node.js

Il faut [Node.js](https://nodejs.org) 20 ou plus.

```bash
git clone https://github.com/zongodieudonne557-collab/carnet-libre.git
cd carnet-libre
npm start
```

Ouvre ensuite **http://localhost:8080** dans le navigateur. `localhost` est reconnu comme sûr : l'installation et le mode hors ligne y marchent. Le terminal doit rester ouvert tant que tu utilises l'appli depuis cette adresse (une fois installée et préparée pour le hors ligne, elle s'ouvre aussi sans lui).

## 2. Installer

Dans **Chrome, Edge ou Brave**, ouvre l'adresse, puis :

- Va dans **Réglages → Installer l'appli** et clique sur **« Installer sur cet ordinateur »**. Le navigateur te demande de confirmer. Le bouton apparaît dès que le navigateur le permet (parfois après quelques secondes d'utilisation).
- Ou clique sur l'**icône d'installation** à droite de la barre d'adresse.
- Ou, dans le menu du navigateur : **Edge** → « … » → *Applications* → *Installer ce site en tant qu'application* ; **Chrome / Brave** → ⋮ → *Installer Carnet Libre* (parfois sous *Enregistrer et partager* → *Installer la page en tant qu'application*).

Autres navigateurs :

| Navigateur | Comment faire |
| --- | --- |
| Safari (Mac) | Menu **Fichier → Ajouter au Dock** |
| Safari (iPhone, iPad) | **Partager → Sur l'écran d'accueil** |
| Chrome (Android) | Menu ⋮ → **Installer l'application** |
| Firefox (ordinateur) | L'installation comme appli n'est pas toujours proposée : utilise Carnet Libre dans un onglet (le mode hors ligne marche aussi), ou installe-la depuis Chrome / Edge / Brave |

## 3. Préparer le hors ligne

Ouvre **Réglages → Hors ligne** et clique sur **« Tout préparer pour travailler sans Internet »** (environ 15 Mo : lecteur de PDF et lecture de texte sur images). À faire avec du Wi-Fi.

## Ce qui marche sans Internet, et ce qui en demande

| Sans Internet | Il faut Internet |
| --- | --- |
| Ouvrir l'appli, tes carnets, tes sources | Une IA en ligne (Groq, Gemini, OpenRouter, Mistral) |
| Chercher dans tes cours, cartes, quiz, fiches (automatiques) | Le **premier** chargement de l'appli |
| Lire un PDF, un Word, un PowerPoint ; lire le texte d'une photo (OCR), après préparation | Le **premier** usage du lecteur de PDF ou de l'OCR, si tu ne les as pas préparés |
| Lecture à voix haute (selon les voix de ton système) | |
| Ollama sur ton ordinateur, si tu l'as | |

## Mises à jour

Quand une nouvelle version est publiée, l'appli installée affiche « Une nouvelle version de Carnet Libre est prête » et te laisse choisir le moment de la mettre à jour. Elle ne se recharge jamais toute seule, pour ne rien te faire perdre.

## Désinstaller

Comme une appli normale : clic droit sur l'icône → *Désinstaller*, ou menu de la fenêtre de l'appli (⋮ en haut à droite) → *Désinstaller Carnet Libre*. Tes carnets restent dans le navigateur ; pour les effacer aussi : **Réglages → Mes données**.
