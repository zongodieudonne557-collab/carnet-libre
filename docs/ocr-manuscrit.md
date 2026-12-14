# Lire une page écrite à la main

Un ordinateur lit l'écriture à la main **bien moins bien** que du texte imprimé. Carnet Libre fait de son mieux, sur ton appareil, sans rien envoyer sur Internet, mais **il ne faut jamais s'y fier les yeux fermés** : c'est pour cela que le texte lu s'affiche à côté de ta photo, pour que tu le corriges avant de l'ajouter à ton carnet.

## Comment faire

1. Dans **Sources**, allume l'interrupteur **« Les photos sont écrites à la main »**.
2. Ajoute la photo (**Prendre une photo** ou **Choisir des fichiers**).
3. Une fenêtre **« Relis ce que l'ordinateur a lu »** s'ouvre : ta photo à gauche (ou au-dessus sur téléphone), le texte lu à droite.
4. Les **mots à vérifier** sont listés sous le texte, du moins sûr au plus sûr. Clique sur l'un d'eux : il est sélectionné dans le texte. Corrige ce qui est faux (si ton navigateur a un correcteur orthographique, il souligne souvent les mots mal lus).
5. **Ajouter au carnet** range le texte **que tu as relu**. **Ne pas ajouter** ne garde rien.

La source ajoutée porte l'étiquette « Écriture à la main · relue ».

Laisse l'interrupteur éteint pour du texte imprimé (un manuel, une capture d'écran) : la lecture est alors directe, comme avant.

## Pour une meilleure lecture : bien photographier

- **Une page à la fois**, à plat, vue de dessus, en cadrant la page écrite (pas la table autour).
- **Beaucoup de lumière**, sans ombre de ta main ni de ton téléphone. Près d'une fenêtre, en journée, c'est le mieux.
- **Écris plus gros et plus espacé** si tu le peux. Une écriture penchée, très liée ou très petite est la plus difficile.
- Un **stylo foncé** (noir ou bleu) se lit mieux qu'un crayon à papier pâle.
- Une photo **nette** : attends que l'image soit au point avant de déclencher.

## Ce qui est fait, et ce que ça change

Pour une page écrite à la main, Carnet Libre :

1. **Efface les lignes du cahier** : tout ce qui est presque aussi clair que le papier devient blanc (les lignes bleues des Seyès, les carreaux, l'ombre du papier), l'encre reste. C'est l'étape qui apporte le plus.
2. **Redresse la photo** si elle est un peu penchée (jusqu'à 6°).
3. **Lit la page par blocs de texte**, ce qui sépare mieux les lignes d'une écriture qui ondule.
4. **Recolle les lignes en paragraphes** : un grand interligne ouvre un nouveau paragraphe, une puce (`-`, `•`, `1.`) reste sur sa ligne.
5. **Repère les mots lus avec peu de confiance** pour te les montrer en premier.

Tout cela est du code qui tourne dans ton navigateur ou dans la version PC (`src/import/handwriting.js`) : aucune IA en ligne n'intervient.

## Ce qui a été mesuré (et ses limites)

Je n'ai pas de vraies copies d'élèves. J'ai donc fabriqué **17 pages d'essai** (`scripts/ocr-manuscrit/gen.py`) avec 17 polices d'écriture manuscrite différentes, du stylo bleu, noir ou violet et du crayon, du papier uni, ligné, Seyès ou quadrillé, un éclairage inégal, du bruit, un léger flou, une page un peu de travers et un trait qui tremble. C'est un banc d'essai honnête pour **comparer avant et après**, mais **ce n'est pas de l'écriture d'élève** : les chiffres réels peuvent être meilleurs ou moins bons.

| Sur ces 17 pages | Avant (lecture d'imprimé) | Maintenant (mode manuscrit) |
|---|---|---|
| Caractères faux (moyenne) | 24,6 % | **15,3 %** |
| Caractères faux (page « médiane ») | 17,3 % | **6,6 %** |
| Mots faux | 58,8 % | **39,6 %** |

Ce que ça veut dire : la moitié des pages sont lues avec environ 1 caractère faux sur 15 ou mieux, mais **les écritures très penchées ou très liées restent mal lues** (jusqu'à 84 % d'erreurs sur la plus cursive des 17). Pour elles, seule une IA qui « voit » l'image pourrait faire mieux ; ce n'est pas branché (voir plus bas).

**Les mots à vérifier** : en dessous de 70 % de confiance du moteur, environ 3 mots sur 10 sont signalés ; **6 sur 10 d'entre eux sont réellement faux**, contre 1 sur 11 parmi les mots non signalés. Autrement dit : le signalement trouve environ 3 fautes sur 4, mais **une faute sur quatre passe entre les mailles** et une partie des mots signalés sont corrects. Relis tout, pas seulement les mots signalés.

## Refaire la mesure

```bash
pip install opencv-python-headless numpy pillow
# polices manuscrites libres (par exemple celles de Google Fonts, licence OFL) dans ./polices/*.ttf
python3 scripts/ocr-manuscrit/gen.py pages --fontdir polices --level medium
node scripts/ocr-manuscrit/banc.mjs pages resultats.json
```

Le banc lit chaque page dans les deux modes avec le vrai moteur de l'appli et donne les erreurs de caractères et de mots. Les tests automatiques (`npm run test:browser`, `npm run test:e2e`) rejouent la même mesure sur deux pages d'essai (`test/fixtures/manuscrit/`) et vérifient que le mode manuscrit lit nettement mieux que le mode imprimé.

## Ce qui n'est pas fait

- **Lecture par une IA qui voit l'image** (Gemini, par exemple, avec ta clé) : elle ferait bien mieux sur les écritures difficiles, mais elle enverrait ta photo à un service en ligne. Ce serait un choix explicite, avec ton accord à chaque fournisseur, comme pour le chat. Pas encore branché.
- **Formules de maths manuscrites** : elles ne sont pas reconnues comme des formules (seulement comme des caractères).
- **PDF scannés écrits à la main** : le mode manuscrit ne s'applique qu'aux images. Un PDF scanné passe par la lecture d'imprimé. Astuce : exporte ses pages en images, puis ajoute-les avec l'interrupteur allumé.
- **Tableaux, schémas, dessins** : ignorés ou lus comme du texte absurde (à supprimer à la relecture).
- **Plusieurs colonnes** : la lecture suppose une seule colonne de texte.
