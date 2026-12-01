# Bull-Out · prévention burn-out sans bullshit

Site éducatif de prévention du burn-out : une formation en onze chapitres, un questionnaire de 88 questions et un rapport personnel. Tout se calcule dans le navigateur : rien n'est envoyé.
En ligne : [bullout.ddlab.fr](https://bullout.ddlab.fr) (l'ancienne adresse bull-out.netlify.app reste active).

Développé avec deux psys, et en discussion avec un juge aux prud'hommes. Ce n'est pas un outil de diagnostic, et le questionnaire n'est pas validé scientifiquement : voir [Méthode et limites](methode.html).

## Le parcours

1. **La formation** (`test.html#formation`) : onze chapitres avec Sam en fil rouge, un exercice par chapitre, les quatre approches réunies autour de Sam après le chapitre 4, une synthèse finale suivie du dossier stagiaire, un test final et un diplôme. À la fin de chaque chapitre, une pièce du schéma du rapport se pose.
2. **Le questionnaire** (`test.html#questionnaire`) : six parties notées A à F (0 à 24), puis des parties hors score (retour Siegrist, six repères RPS, bullshitomètre et réaction à l'humour, appuis, durée et évolution, contexte, sécurité).
3. **Le rapport** (V5, « trois jauges ») : la page 1 donne trois jauges (ton travail, ta fatigue, ce que ça change), chacune avec quatre thèmes en feux de couleur ; **chaque jauge prend le plus lourd de ses quatre thèmes**. Puis une partie par jauge, dans cet ordre (chacune s'ouvre sur sa colonne du schéma de la formation et garde ses dessins : balance, retour, absurde, six familles de risques…), une partie « Agir » (plan, rituels, à qui en parler) et le schéma complet en récapitulatif. Les signaux de sécurité passent avant tout, quel que soit le score. PDF complet par défaut, page 1 seule, essentiel, ou fiche travail sans données de santé.
4. **Le dossier stagiaire** (`dossier.html`, `bull-out-dossier.pdf`) : cinq pages pratiques selon la V2 validée, orientées **questions à se poser**. Pages 1–2 : quatre modèles en schémas, deux questions par modèle et mise en situation de Sam ; page 3 : onze chapitres cliquables ; page 4 : six familles de RPS (exemples, questions, leviers) ; page 5 : décider, demander, choisir un interlocuteur sûr. Les rituels personnalisés restent dans le rapport. Le PDF est généré depuis le HTML par Chromium.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Accueil : slogan, animation de Sam, les quatre approches, le schéma du rapport |
| `test.html`, `parcours.js`, `formation-contenu.js`, `formation-illustrations.js`, `formation.css`, `diplome.js` | Formation, questionnaire, diplôme |
| `script.js`, `bullshitometre-data.js` | Questions, calculs, profils, actions, interlocuteurs, sauvegardes |
| `rapport.js`, `rapport.css` | Le rapport et ses PDF |
| `dossier.html`, `dossier.css`, `bull-out-dossier.pdf` | Le dossier stagiaire (PDF généré par `node tests/generer-dossier-pdf.mjs`, à relancer après chaque retouche) |
| `agir.html`, `methode.html`, `comprendre.html`, `presentation.html`, `formation.html` | Pages d'appui |
| `questionnaire decision.html`, `questionnaire_bullshit_job_satirique_html.html` | Deux questionnaires satiriques autonomes |
| `managers.html` | Ancienne page, renvoie vers les chapitres de la formation |
| `styles.css`, `charte.css`, `fonts/` | Charte DD Lab (sapin, crème, anis, orange ; Poppins et Inter) |
| `worker.js`, `wrangler.jsonc` | Worker Cloudflare `bullout` : sert la branche `main` (cache 5 minutes) |
| `backups/archive-v1/` | Première version du site, gardée pour mémoire (non servie en ligne) |
| `docs/refonte-bullout/` | Journal des décisions et notes de refonte |

## Vérifier

```sh
node --test tests/mesures-rapport.test.cjs        # calculs, rapport, formation : sans navigateur
node --test tests/robustesse-moteur.test.cjs      # 3 × 600 profils (extrêmes, sauts, alertes) dans le vrai moteur et le vrai rapport
node --test tests/memoire.test.cjs                # sauvegarde de la progression dans le navigateur (memoire.js)
node tests/memoire-navigateur.mjs                 # même chose dans le vrai parcours, avec Chromium (Playwright)
npm i --no-save --no-package-lock playwright && node tests/generer-pdf-exemple.mjs   # PDF fictifs
node tests/generer-dossier-pdf.mjs                # régénère bull-out-dossier.pdf (échoue si une feuille déborde)
```

La synchronisation du PDF du dossier est assurée par le workflow `dossier-pdf.yml`. Les vérifications du rapport tournent dans GitHub Actions à chaque PR. Toute fusion dans `main` part en ligne en 5 minutes environ.

## Audit technique

Journal des corrections de l'audit du 1er décembre 2026 : [constats, changements, tests et recette de déploiement](docs/refonte-bullout/audit-technique-2026-12-01-correctifs.md) (PR #26).
