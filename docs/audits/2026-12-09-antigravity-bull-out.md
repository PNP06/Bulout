# Audit Antigravity du 9 décembre 2026 — Bull-Out

Synthèse des constats et des deux lots de correctifs préparés par Antigravity sur `PNP06/Bulout`. Antigravity a travaillé dans une copie isolée et a signalé un refus GitHub lors de la publication depuis l’environnement d’origine. Les identifiants de commits ci-dessous sont ceux rapportés par Antigravity dans cet environnement.

## Questionnaire, moteur et rapport

| Référence | Constat d’Antigravity | Critère de vérification du correctif |
|---|---|---|
| C1 | Des raccourcis clavier reposent sur la position des choix et divergent des touches annoncées. | La touche affichée sélectionne le bon choix pour chaque type de réponse. |
| C3 | Le rapport affiche des échelles ou des couleurs incohérentes pour « Mal à récupérer » et « Le corps ». | Résultats, barèmes et légende utilisent les mêmes unités et seuils. |
| C4 | Certains profils aboutissent à une recommandation vide. | Un profil qui ouvre la section des recommandations reçoit un contenu adapté ou un repli explicite. |
| C5 | Un ensemble de réponses « Pas concerné·e » peut produire un bloc vide ou un classement artificiel. | Le rapport représente ce cas comme non applicable. |
| C6, C8, C9 | Des écarts touchent le compteur des parties, le lien de contexte et les repères restitués dans le rapport ou le texte copié. | Les éléments visibles et copiés sont cohérents selon la variante de parcours. |

Antigravity a associé ce lot à `6c337c7` et indiqué 120 tests réussis, avec des profils synthétiques.

## Reprise, pages et confidentialité

| Référence | Constat d’Antigravity | Critère de vérification du correctif |
|---|---|---|
| C2 | Certaines pages chargent encore un script externe pour le pied de page et la traduction à la demande mérite une formulation homogène. | Les pieds de page restent utilisables et la mention de confidentialité décrit le comportement effectif. |
| C7 | La reprise du questionnaire nécessite une restitution cohérente au chargement. | Une reprise fictive restitue la progression et met à jour l’interface. |
| H1 | Les règles de routage et les protections du Worker méritent un durcissement. | Les URL non valides sont rejetées proprement et les pages attendues restent accessibles. |

Antigravity a associé ce lot à `16495dc` et indiqué 117 tests réussis. Les deux décomptes correspondent à des lots distincts et sont à reconfirmer sur les branches publiées. Préserver les seuils et les limites cliniques du questionnaire lors de la reprise.
