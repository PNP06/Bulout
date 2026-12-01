# Bull-Out — audit technique et journal des correctifs

**Date :** 1er décembre 2026  
**Dépôt :** `PNP06/Bulout`  
**Base auditée :** `main` au commit `1d4f5400a0568090c3c3ca1dcb9846b432f830cc` (PR #25 incluse)  
**Branche des correctifs :** `audit/correctifs-techniques-2026-12-01`  
**Revue :** [PR #26](https://github.com/PNP06/Bulout/pull/26)  
**Statut :** contre-audité (section 7), fusionné dans `main` avec la PR #26.

## 1. Objectif et invariants

Éliminer les défauts de navigation, de confidentialité, de purge et de serveur relevés lors de l'audit, réduire le risque de versions incompatibles en production et laisser des tests rejouables.

**À conserver :** modèle de mesure et de scores A–F, seuils, réponses d'alerte, profils, questionnaire, fonctionnement de la formation, PDF, migrations historiques, disponibilité des anciennes URL, aucune transmission de réponses à un serveur. Ce chantier est **technique**, pas une validation psychométrique.

## 2. Traçabilité des constats et modifications

| Réf. | Gravité | Défaut avant correction | Correction apportée | Preuve attendue |
|---|---|---|---|---|
| A01 | P1 | Une réponse historique `BS*=skip` n'a pas de conteneur `.choice`. `answerLabel()` déréférençait `null` et pouvait planter le récapitulatif | `script.js` renvoie « Partie passée » si la valeur est `skip`, avec accès défensif au libellé | Test de reprise complète depuis `localStorage` dans `tests/memoire-navigateur.mjs` |
| A02 | P1 | Le moteur journalisait directement les réponses et le résultat complet, incluant des données de santé | Suppression de **21 appels** `console.debug` de `script.js` | Relecture statique du moteur ; aucun journal de résultats individuels |
| A03 | P2 | Une modification, une remise à zéro ou « Tout effacer » masquait le rapport mais laissait son DOM et les CSS d'impression en place | `invalidateReport()` vide `#results`, retire `#rp-entetes` et invalide l'état ; le bouton de remise à zéro emprunte le même chemin | `tests/generer-pdf-exemple.mjs` vérifie DOM vide, absence de styles et invalidation après une réponse modifiée |
| A04 | P2 | `decodeURIComponent()` pouvait lever `URIError` sur des URL mal encodées | `worker.js` contrôle les chemins et répond par `404` sans exception | `tests/worker.test.mjs` : URL encodée invalide et chemins interdits |
| A05 | P2 | HTML, JS et CSS étaient demandés séparément sur `main` ; deux versions pouvaient se mélanger | Le Worker résout le SHA de `main` puis épingle les URL locales à `/_rev/<sha>/...` ; les imports JS relatifs héritent de cette version | Tests Worker : liens locaux épinglés, imports ES modules sur SHA, `HEAD`, alias, 404 |
| A06 | P2–P3 | Dépendance à un script tiers sur la page sensible ; absence de CSP et de tests Worker | Retrait de `ddlab.fr/pied.js` sur `test.html`, mentions légales statiques ; CSP restrictive sur le questionnaire ; script inline d'accueil extrait dans `home-schema.js` ; tests Worker ajoutés au workflow | Test CSP sur le questionnaire et workflow `Vérifications Bull-Out` |

### Détail des fichiers

- **[script.js](../../script.js)** : valeur `skip` dans le récapitulatif, suppression des traces, invalidation complète du rapport et mutualisation de la remise à zéro.
- **[tests/memoire-navigateur.mjs](../../tests/memoire-navigateur.mjs)** : scénario navigateur avec ancienne progression qui a sauté 13 questions satiriques.
- **[tests/generer-pdf-exemple.mjs](../../tests/generer-pdf-exemple.mjs)** : non-régression de purge après génération effective du rapport.
- **[worker.js](../../worker.js)** : gestion des chemins malformés, résolution SHA, URL versionnées, CSP, maintien des alias, `GET`/`HEAD`, en-tête de diagnostic.
- **[tests/worker.test.mjs](../../tests/worker.test.mjs)** : tests unitaires serveur avec origines GitHub simulées.
- **[index.html](../../index.html), [home-schema.js](../../home-schema.js)** : extraction du module d'accueil inline pour rendre une CSP sans script inline possible.
- **[test.html](../../test.html)** : suppression de l'exécution du script tiers, remplacement par un lien HTML direct vers les mentions légales.
- **[verification.yml](../../.github/workflows/verification.yml)** : contrôle de syntaxe du Worker et de l'accueil, exécution des nouveaux tests Worker.

### Historique des commits de la branche

1. `7f7111b` — navigation historique, purge du rapport, suppression des logs sensibles.
2. `a304c1f` — serveur HTTP renforcé et ressources épinglées à un commit GitHub.
3. `1acbc20` — tests Worker et isolation du questionnaire, module d'accueil externalisé.

La suite de la PR peut contenir des compléments de test et ce document ; l'historique Git demeure la référence exacte.

## 3. Protocole de vérification

Commandes à exécuter depuis la racine du dépôt :

```bash
node --check script.js
node --input-type=module --check < worker.js
node --input-type=module --check < home-schema.js
node --test tests/mesures-rapport.test.cjs tests/robustesse-moteur.test.cjs tests/memoire.test.cjs tests/worker.test.mjs
npm install --no-save --no-package-lock playwright
node tests/memoire-navigateur.mjs
node tests/generer-pdf-exemple.mjs
```

Le workflow `rapport-fictif.yml` reprend les parcours navigateur et les contrôles PDF. Les preuves opposables sont les résultats **sur le SHA de la PR** dans GitHub Actions, et non seulement les exécutions antérieures de `main`.

### Recette manuelle à réaliser après déploiement du Worker

1. Ouvrir `https://bullout.ddlab.fr/test.html` ; vérifier l'en-tête `x-bullout-revision` et que les requêtes des scripts locaux portent le **même SHA** dans l'URL `/_rev/<sha>/...`.
2. Vérifier `Content-Security-Policy` sur le questionnaire : `script-src 'self'`, sans source externe, sans script inline.
3. Parcourir une formation, remplir quelques réponses, quitter et revenir ; vérifier les données conservées et l'absence de réponses `alert*` dans `localStorage`.
4. Générer un rapport, modifier une réponse : le panneau doit être invalidé et son contenu sensible supprimé ; utiliser « Tout effacer » et vérifier la suppression de la progression.
5. Ouvrir une ancienne progression contenant `BS*=skip` : accès au récapitulatif de la partie sans erreur JS.
6. Tester les alias historiques, l'export PDF et une URL invalide ; contrôler la console et les erreurs réseau.

## 4. Points non entièrement éliminés / conditions de déploiement

- **Deux environnements** : le Worker corrigé ne s'applique qu'à `bullout.ddlab.fr`. L'ancienne adresse Netlify reste distincte ; elle bénéficie des modifications HTML/JS une fois publiées, mais **pas** des en-têtes HTTP ni du routage SHA du Worker. Une migration ou redirection Netlify est à traiter séparément si l'on veut une politique identique.
- **Publication du Worker** : la fusion GitHub n'actualise pas nécessairement le script exécuté par Cloudflare. **Après fusion de la PR sur `main`**, déployer `worker.js` avec Wrangler sur le compte Cloudflare autorisé, puis exécuter la recette manuelle. L'ordre est nécessaire car l'ancienne page d'accueil contient encore un module inline qui serait bloqué par la nouvelle CSP.
- **API GitHub indisponible** : le Worker reste disponible via `main`, renvoie `x-bullout-revision: main-fallback` ; **dans ce mode dégradé seulement**, l'atomicité n'est plus garantie. Ce compromis favorise la continuité d'accès. Surveiller la fréquence de ce mode et les éventuelles limitations d'API.
- **Scripts tiers ailleurs** : `ddlab.fr/pied.js` demeure chargé sur les pages non sensibles, faute d'un composant de pied de page versionné partagé. Ne jamais le réintroduire sur `test.html` ; envisager une distribution locale pour supprimer cette dépendance.
- **CSP partielle sur les anciens questionnaires satiriques** : leurs scripts inline héritent d'une exception `'unsafe-inline'`. L'exception n'est **pas** accordée à `test.html` ; l'externalisation des scripts anciens reste un chantier séparé.
- **Architecture JS** : les gros modules restent couplés par événements globaux ; aucune refonte massive n'a été tentée. Un découpage progressif derrière des tests d'intégration serait plus sûr qu'une réécriture.
- **Protection médicale et scientifique** : la confidentialité technique est renforcée, mais le questionnaire demeure éducatif et non validé psychométriquement ; cette PR n'en modifie ni les seuils ni l'interprétation.

## 5. Retour arrière

La PR est volontairement créée en brouillon. Avant fusion, fermer la PR suffit : `main` et le site public restent inchangés. Après fusion, revenir au commit précédent (Git) et redéployer la version antérieure du Worker si elle a été publiée. Les fichiers de progression des utilisateurs conservent le même format (`bull-out-progression-11`, enveloppe locale v1) : **aucune migration destructrice** n'est introduite.

## 6. État de validation

- Lecture statique et correctifs : réalisés sur la branche.
- Tests exécutés localement : **non attestés** dans cet environnement (pas de clone réseau direct).
- **GitHub Actions — code au commit `2a875bd5457a5966ff70118fd7099f08321b8ac5` :**
  - [Vérifications Bull-Out — exécution 46670163610](https://github.com/PNP06/Bulout/actions/runs/46670163610) : **succès, 116 tests sur 116** (calculs, rapports, mémoire, robustesse et Worker).
  - [Rapport de démonstration — exécution 46670163559](https://github.com/PNP06/Bulout/actions/runs/46670163559) : **succès** (parcours réel de reprise, scénario historique `skip`, profils fictifs et PDF).
  - Un premier lancement avait échoué uniquement sur une assertion de test devenue obsolète après externalisation du module d'accueil ; assertion actualisée dans `tests/mesures-rapport.test.cjs`. Aucun changement du moteur requis pour lever cet échec.
  - Ces succès vérifient la branche et le Worker simulé, **pas** le Cloudflare Worker déjà déployé.
- Déploiement Cloudflare et validation réelle : **non exécutés par cette PR**.

## 7. Contre-audit (Claude, 1er décembre 2026) et décisions finales

Les six constats sont justes. Le moteur, les scores, les seuils, le rapport en trois jauges, la sauvegarde dans le navigateur et les boutons pause ne sont pas touchés par la PR. Trois corrections ont pourtant introduit une régression ; elles sont reprises dans la même PR.

| Réf. | Gardé | Repris et pourquoi |
|---|---|---|
| A01 récapitulatif `skip` | oui | — |
| A02 traces `console.debug` | oui | Deux blocs vides laissés par la suppression (`if (section.reversed) {}`, `else {}`) retirés. |
| A03 purge du rapport | oui | Vérifié : `rapport.js` recompose tout `#results` et recrée `#rp-entetes` à chaque rapport ; l'écouteur reste sur le conteneur. |
| A04 URL mal encodées | oui | — |
| A05 épinglage `/_rev/<sha>/` | en partie | La PR épinglait aussi les liens `<a>` : le visiteur aurait navigué sur `/_rev/<sha>/test.html`, servi un an en cache « immutable », et tout lien copié ou mis en favori serait resté figé sur une vieille version. Désormais seules les ressources (`script`, `link`, `img`, `source`) sont épinglées ; les liens de navigation restent normaux. |
| A06 CSP | en partie | La CSP `script-src 'self' https://ddlab.fr` sur toutes les pages bloquait la traduction IT/EN (script Google chargé à la demande sur 6 pages). CSP stricte gardée sur `test.html`, la seule page qui contient des réponses ; ailleurs, CSP de base (`object-src 'none'`, `base-uri`, `form-action`, `frame-ancestors`). |
| A06 pied DD Lab sur `test.html` | oui, complété | Le script retiré affichait aussi « © David Devesa » (PR #19). La ligne de droits d'auteur est écrite en dur dans le pied de `test.html`, sans script. |
| Page 404 | — | La PR avait retiré le slogan « Prévention burn-out sans bullshit » et la mise en forme de la page introuvable : rétablis. |

Tests ajoutés : `tests/csp-worker.mjs` donne la CSP réellement servie par le Worker ; les bancs navigateur (`memoire-navigateur.mjs`, `generer-pdf-exemple.mjs`) servent `test.html` avec cette CSP et échouent à la moindre violation. Deux tests Worker en plus (CSP de base hors questionnaire, slogan de la 404).

Limite connue : l'API GitHub non authentifiée est limitée à 60 appels par heure et par adresse IP. Si Cloudflare est limité, le Worker passe en `main-fallback`, c'est-à-dire le fonctionnement d'avant la PR. Rien ne casse.
