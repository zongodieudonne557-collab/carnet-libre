# Se connecter avec son compte d'IA : ce qui est possible, et pourquoi pas le reste

L'idée est simple : « j'ai déjà un compte Gemini / ChatGPT / Claude / DeepSeek / Meta, je me connecte et l'appli utilise mon IA ». Elle est belle, mais **chaque fournisseur décide lui-même s'il l'autorise**, et la plupart disent non ou demandent autre chose qu'un simple bouton. Ce document dit ce qui a été vérifié, avec les sources, au **15 décembre 2026**. Les conditions changent : relis les pages officielles avant de t'y fier.

## Ce que fait Carnet Libre

| Fournisseur | Bouton « Se connecter » dans Carnet Libre ? | Pourquoi |
|---|---|---|
| **OpenRouter** | **Oui** (web et version PC) | Seul service qui prévoit une vraie connexion pour une appli qui tourne dans le navigateur, sans serveur. Un seul compte donne accès à des modèles de DeepSeek, de Meta (Llama), de Google (Gemini), de Mistral… |
| **Claude** (Anthropic) | **Non, interdit** | Voir ci-dessous. Seule une clé d'API est permise. |
| **ChatGPT** (OpenAI) | Non, pas encore | Possible seulement pour les abonnés Plus ou Pro, et dans la version PC. Pas construit : voir ci-dessous. |
| **Gemini** (Google) | Non | La connexion par compte n'est prévue que pour des essais de développeur. La voie permise est la clé gratuite de Google AI Studio, déjà prise en charge. |
| **DeepSeek** | Non | Clé d'API seulement. Il n'existe pas de « connexion avec ton compte DeepSeek » pour une appli tierce. Passe par OpenRouter pour utiliser leurs modèles. |
| **Meta** | Non | Clé d'API seulement (Meta Model API). Les modèles Llama sont accessibles via OpenRouter. |

## Comment marche « Se connecter avec OpenRouter »

1. Tu ouvres **Réglages → Intelligence artificielle → OpenRouter** et tu appuies sur **« Se connecter avec OpenRouter »**.
2. Tu es envoyé sur `openrouter.ai`. Tu t'y connectes (le compte est gratuit) et tu autorises « Carnet Libre ». **Carnet Libre ne voit jamais ton mot de passe.**
3. **Dans le navigateur**, OpenRouter te ramène dans l'appli avec un code à usage unique ; l'appli l'échange contre une clé liée à ton compte et nettoie l'adresse.
   **Dans la version PC**, la page s'ouvre dans ton navigateur habituel, OpenRouter affiche le code, tu le **colles** dans l'appli et tu appuies sur « Valider le code » (une fenêtre de bureau ne peut pas être « rejointe » par une adresse web).
4. La clé est traitée **exactement comme une clé collée à la main** : gardée en mémoire seulement (elle disparaît à la fermeture), sauf si tu coches « Mémoriser » ; jamais dans les sauvegardes ; jamais envoyée à un autre service. Tu peux la révoquer à tout moment sur [openrouter.ai/keys](https://openrouter.ai/keys).
5. L'appli charge la liste des modèles et en choisit un gratuit. Le consentement d'envoi (« voici ce que le fournisseur fait de tes textes ») est toujours demandé avant le premier envoi réel.

**Ce que ça coûte.** Les modèles dont le nom finit par `:free` sont gratuits mais limités (au moment de la vérification : 20 requêtes par minute et 50 par jour sans crédits achetés). Les autres modèles demandent d'acheter des crédits chez OpenRouter : c'est toi qui paies, jamais Carnet Libre.

**Côté technique.** Protocole « OAuth avec PKCE » : un secret aléatoire est créé dans ton navigateur, seule son empreinte (SHA-256) part avec la demande, et le secret n'est révélé qu'au moment d'échanger le code, ce qui rend le code volé inutilisable. Un `state` aléatoire protège contre un retour falsifié. La demande en cours expire au bout de 15 minutes. Le code est dans `src/ai/openrouter-login.js` (logique pure, testée) et `src/ui/openrouter-connect.js` (interface).

## Pourquoi pas les autres

### Claude : interdit par Anthropic

La page officielle [Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) dit : *« Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users. »* Les développeurs doivent utiliser une clé d'API de la [Claude Console](https://platform.claude.com/). Carnet Libre ne propose donc **pas** de se connecter avec un compte Claude, et ne le fera pas. Claude n'est pas non plus dans la liste des services autorisés par la politique de sécurité de l'appli (une clé d'API Claude est payante, et son usage direct depuis un navigateur n'a pas été vérifié).

### ChatGPT : possible, mais pas pour tout le monde, et pas construit

OpenAI propose « Se connecter avec ChatGPT » à des applis ouvertes ([explication](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites), [guide développeur](https://developers.openai.com/siwc/quickstart)). Mais :

- **Seuls les abonnés Plus ou Pro** peuvent faire utiliser leur abonnement par l'appli (« the option to use your ChatGPT plan is only available with Plus and Pro »). Un compte gratuit ne sert à rien ici.
- Le mécanisme demande une **adresse de retour sur ton ordinateur** (`http://127.0.0.1:port`) : cela ne peut se faire que dans la **version PC**, pas dans le navigateur.
- Il faudrait le tester avec un vrai compte Plus ou Pro, ce qui n'est pas possible depuis l'environnement de développement. Je préfère ne pas livrer du code que personne n'a pu essayer.

Si des utilisateurs de la version PC ont un abonnement Plus/Pro et le demandent, c'est la prochaine étape possible.

### Gemini : seulement pour des essais

Google décrit la connexion par compte pour l'API Gemini comme « appropriée pour un environnement de test » ([guide](https://ai.google.dev/gemini-api/docs/oauth)) : il faut un projet Google Cloud, l'outil `gcloud`, t'ajouter comme utilisateur de test, et l'appli apparaît « non vérifiée ». Ce n'est pas un bouton pour des élèves. La voie normale est la **clé gratuite de Google AI Studio**, déjà expliquée dans l'appli (offre gratuite réservée aux 18 ans et plus). D'après mes recherches du 14 décembre 2026, Google a en outre mis fin en juin 2026 à l'usage des abonnements Gemini grand public dans des outils tiers (point non revérifié depuis).

### DeepSeek et Meta : clé d'API seulement

Ces deux fournisseurs ne proposent qu'une clé d'API (DeepSeek : [documentation](https://api-docs.deepseek.com/) ; Meta : Meta Model API). Aucune connexion « avec ton compte » pour une appli tierce. Leurs modèles restent accessibles gratuitement ou à bas prix **via OpenRouter**.

## Ce qui n'a pas pu être vérifié

- **Le vrai `openrouter.ai` n'a jamais été contacté** depuis l'environnement de développement. Les tests utilisent un *faux* OpenRouter qui reproduit le protocole décrit dans [la documentation OAuth d'OpenRouter](https://openrouter.ai/docs/guides/overview/auth/oauth).
- Un point précis reste inconnu : la documentation ne dit rien du **CORS** de l'adresse d'échange (`/api/v1/auth/keys`), c'est-à-dire de savoir si le navigateur a le droit d'y faire la demande depuis une autre origine. Son exemple le fait directement, donc ça devrait marcher. Si ce n'était pas le cas, l'appli afficherait un message clair te proposant de créer la clé à la main (la méthode d'avant reste disponible juste en dessous du bouton).
- Les limites gratuites et les noms de modèles `:free` changent souvent.

Si le bouton se comporte autrement chez toi, ouvre une « issue » sur le dépôt en copiant le message affiché (il ne contient aucune clé).
