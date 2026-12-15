# Carnet Libre

**Réviser tes cours avec une IA, librement et gratuitement.**
Dépose tes cours (PDF, Word, PowerPoint, photos de cahier…), pose-leur des questions avec des réponses qui citent leurs sources, puis révise avec des cartes mémoire, des quiz, des fiches, un podcast et des diapos narrées.

Carnet Libre est une alternative **libre** (licence MIT) inspirée des « carnets » de type NotebookLM, pensée pour les élèves et étudiants qui n'ont pas les moyens de payer un abonnement. Elle n'est affiliée ni à Google ni à NotebookLM.

> **État : version 0.1, utilisable.** Import, recherche, discussion avec citations, cartes, quiz, fiches, causerie, diapos, Réglages et mode hors ligne sont faits et testés. Ce qui n'a **pas** pu être vérifié (vrais services d'IA, voix de synthèse selon l'appareil…) est dit plus bas : voir [État d'avancement](#état-davancement). Rien n'est promis qui ne soit pas écrit ici.

## Principes

- **Aucun serveur, aucun compte.** Tout tourne dans ton navigateur ; tes carnets sont enregistrés sur ton appareil (IndexedDB). Pas de publicité, pas de suivi, pas de cookies.
- **Utile même sans IA.** Recherche dans tes cours, cartes créées automatiquement, révision espacée, lecture à voix haute : rien de tout cela n'envoie quoi que ce soit.
- **L'IA est facultative et c'est toi qui la choisis** : Ollama (sur ton ordinateur, 100 % privé) ou un service gratuit avec **ta propre clé** (Groq, Google Gemini, OpenRouter, Mistral), ou, avec OpenRouter, en **te connectant avec ton compte** (sans clé à copier ; [pourquoi pas les autres comptes](docs/connexion-par-compte.md)). Avant le premier envoi vers un service en ligne, l'appli t'affiche ce que le fournisseur dit faire de tes textes (certaines offres gratuites s'entraînent sur ce que tu envoies) et te demande ton accord.
- **Des réponses vérifiables.** Les réponses citent des extraits numérotés ; chaque citation est contrôlée par rapport au cours (« à vérifier » sinon).
- **Sécurité par construction.** Une politique CSP stricte (`index.html`) interdit les scripts et styles en ligne et limite les connexions réseau à l'appli elle-même, à ton ordinateur et aux quatre services d'IA listés.
- **Accessible.** Texte lisible (Atkinson Hyperlegible), thème clair « papier » et sombre « tableau », taille du texte réglable, navigation au clavier, respect de `prefers-reduced-motion`.

## Essayer en local

Il faut [Node.js](https://nodejs.org) 20 ou plus (uniquement pour servir les fichiers et lancer les tests ; l'appli elle-même n'a **pas d'étape de build**).

```bash
npm install        # outils de développement (le dossier vendor/ est déjà versionné)
npm start          # sert l'appli sur http://localhost:8080
```

L'appli est un site statique : n'importe quel hébergeur de fichiers convient (GitHub Pages, Netlify, un dossier sur un réseau local…). Voir [le guide de déploiement](docs/deploiement.md).

## Pour aller plus loin

- [Confidentialité](PRIVACY.md) : ce qui reste sur l'appareil, ce qui peut partir, comment garder le contrôle.
- [Obtenir une clé d'IA gratuite](docs/obtenir-une-cle-gratuite.md) (et ce que ça implique).
- [Se connecter avec son compte d'IA](docs/connexion-par-compte.md) : ce qui est possible (OpenRouter), ce qui ne l'est pas (Claude, ChatGPT, Gemini, DeepSeek, Meta) et pourquoi, avec les sources.
- [Photographier une page écrite à la main](docs/ocr-manuscrit.md) : comment faire, ce qui est mesuré, ce qui reste difficile.
- [Version PC (.exe pour Windows)](docs/version-pc.md) : un vrai programme, tout inclus, même sans Internet.
- [Installer sur ton ordinateur](docs/installer-sur-ordinateur.md) : en une fenêtre à part, avec une icône, même sans Internet.
- [Déployer](docs/deploiement.md) : sur ton ordinateur, sur GitHub Pages, ailleurs ; publier une nouvelle version.
- [Ajouter un service d'IA](docs/ajouter-un-fournisseur.md).
- [Licences des composants tiers](THIRD_PARTY_LICENSES.md).

## Tests

```bash
npm test                 # tests unitaires (Node) — moteur d'import, recherche, IA, base de données
npm run test:browser     # import de fichiers dans un vrai Chromium (nécessite : npx playwright install chromium)
npm run test:e2e         # parcours complets : réglages, cartes, quiz, fiches, causerie, diapos, hors ligne
npm run test:desktop     # version PC : lance la vraie fenêtre Electron (sous Linux sans écran : xvfb-run -a npm run test:desktop)
npm run precache         # après toute modification de l'appli : met à jour la liste du mode hors ligne
```

Les appels aux services d'IA sont testés contre un faux serveur (`scripts/mock-llm.mjs`). **Les vrais fournisseurs n'ont pas pu être testés** depuis l'environnement de développement : c'est pourquoi les Réglages proposent un bouton « Tester la connexion ».

## État d'avancement

| | Fonction | État |
|---|---|---|
| ✅ | Import PDF, Word, PowerPoint, texte, Markdown, LaTeX, page web enregistrée, sous-titres | fait, testé |
| ✅ | OCR hors ligne pour les photos et PDF scannés (français) | fait, testé |
| ✅ | Écriture à la main : lecture adaptée, mots « à vérifier », relecture à côté de la photo avant l'ajout | fait ; erreurs de caractères 24,6 % → 15,3 % sur 17 pages d'essai fabriquées (pas de l'écriture d'élève) ; les écritures très liées restent mal lues |
| ✅ | Découpage en extraits, recherche en français (BM25), vérification des citations | fait, testé |
| ✅ | Client d'IA (Ollama, Groq, Gemini, OpenRouter, Mistral, serveur compatible OpenAI) avec consentement par fournisseur | fait, testé contre un faux serveur |
| ✅ | « Se connecter avec OpenRouter » (sans clé à copier) ; pour Claude, ChatGPT, Gemini, DeepSeek et Meta, une connexion par compte n'est pas possible ou pas permise : voir [le détail et les sources](docs/connexion-par-compte.md) | fait, testé contre un **faux** OpenRouter (web et version PC) ; le vrai n'a pas pu être essayé |
| ✅ | Cartes automatiques et répétition espacée | fait, testé |
| ✅ | Accueil, carnets, sources (import, caméra, OCR), discussion avec citations (avec ou sans IA) | fait |
| ✅ | Réglages (choix de l'IA, clés, consentement, sauvegarde) et page Confidentialité | fait, testé |
| ✅ | Modes d'étude : cartes, quiz, fiches, causerie (podcast), diapos narrées — avec ou sans IA | fait, testé dans un vrai navigateur (voix de synthèse non vérifiables sans voix installée) |
| ✅ | Mode hors ligne (PWA) : l'appli s'ouvre sans Internet, OCR et lecteur de PDF préparables à l'avance, mises à jour proposées sans recharger de force | fait, testé dans un vrai navigateur |
| ✅ | PDF de maths : fractions, racines, sommes, intégrales et systèmes remis en ordre, écrits en LaTeX | fait, testé sur des PDF LaTeX / XeLaTeX (pas sur du Word ou GeoGebra) |
| ✅ | Installation sur ordinateur (bouton dans les Réglages) | fait, testé : Chromium juge l'appli installable |
| ✅ | Version PC : installateur et version portable pour Windows (Electron) | fait ; testée dans la vraie fenêtre sous Linux, rejouée sur Windows par GitHub à la construction ; l'installateur n'a pas été essayé à la main |
| ✅ | Tests de bout en bout, confidentialité, licences, guide de clé gratuite, déploiement | fait |

**Limites connues** : pas d'import par lien web ni YouTube (la politique CSP l'interdit volontairement) ; pas de modèle d'IA qui tourne dans le navigateur ; pas de connexion par compte pour Claude (interdit par Anthropic), ChatGPT, Gemini, DeepSeek ni Meta (voir [le détail](docs/connexion-par-compte.md)) ; les PDF de maths non LaTeX (Word, scans) restent moins bien ordonnés ; l'écriture manuscrite reste moins bien lue que l'imprimé, surtout si elle est très liée (tu relis donc le texte avant de l'ajouter, voir [la lecture de l'écriture à la main](docs/ocr-manuscrit.md)) ; les voix de lecture dépendent de l'appareil.

**Ce qui n'a pas pu être vérifié** (faute d'accès depuis l'environnement de développement) : le comportement des **vrais** services d'IA (Groq, Gemini, OpenRouter, Mistral : CORS, quotas, noms de modèles ; pour « Se connecter avec OpenRouter », l'échange du code contre la clé n'a été essayé que contre un faux OpenRouter), la qualité des **voix de synthèse** sur ton appareil (le navigateur de test n'en a pas), l'installation sur un vrai téléphone et celle de l'installateur Windows sur un vrai ordinateur de bureau (sa construction et ses vérifications sont rejouées sur Windows par GitHub, voir [la version PC](docs/version-pc.md)). Tout le reste est couvert par des tests automatiques. Si quelque chose se comporte autrement chez toi, ouvre une « issue ».

## Organisation du code

```
index.html        page unique + politique de sécurité (CSP)
css/              thème (jetons, base, composants, écrans)
src/
  import/         lecture des fichiers : PDF, docx, pptx, images (OCR), texte…
  text/           découpage, recherche BM25, vérification des citations
  ai/             fournisseurs, client, extraits envoyés, génération, validation
  study/          cartes automatiques, répétition espacée, séance, quiz et fiches locaux
  tts/            lecture à voix haute
  ui/             écrans (accueil, carnet, sources, discussion, réviser…) et composants
  offline.js      état du mode hors ligne et préparation de l'OCR / des PDF
  db.js           stockage local (IndexedDB), export / import / effacement
  settings.js     réglages et consentements (les clés d'API restent en mémoire sauf accord)
sw.js             service worker (mode hors ligne) ; precache.js : sa liste de fichiers, générée
desktop/          version PC (Electron) : fenêtre sécurisée, installateur Windows ; lit les mêmes fichiers
vendor/           bibliothèques tierces (versionnées : pas de build)
docs/             guides (clé gratuite, connexion par compte, déploiement, ajouter un fournisseur, écriture à la main)
scripts/          serveur local, faux serveur d'IA, génération des icônes, banc d'essai de l'écriture à la main
test/             tests unitaires, de navigateur et de bout en bout
```

## Bibliothèques tierces

PDF.js (Apache-2.0), Tesseract.js et son moteur WebAssembly (Apache-2.0), KaTeX (MIT), fflate (MIT), polices Atkinson Hyperlegible et Playwrite FR Trad (SIL OFL), icônes Lucide (ISC). Chaque dossier de `vendor/` contient sa licence ; le détail est dans [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

## Licence

[MIT](LICENSE) — fais-en ce que tu veux, y compris l'améliorer et le partager.
