# Électricité au Maroc : tableau de bord 2000-2025

Tableau de bord interactif de l'électricité marocaine : mix de production par filière,
bilan annuel, part renouvelable, demande et pointe officielles. Les données d'Our World in Data
et les communiqués de l'ONEE sont présentés côte à côte, chacun avec sa période, ses unités
et sa définition, sans être additionnés ni recollés.

Démo : **https://iliasskjaja.github.io/maroc-electricite-dashboard/**

[![CI](https://github.com/iliasskjaja/maroc-electricite-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/iliasskjaja/maroc-electricite-dashboard/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.10%20%7C%203.12-blue)
![License](https://img.shields.io/badge/license-MIT-green)

![Aperçu du tableau de bord](figures/apercu.png)

## Ce que fait le tableau de bord

- **Curseur d'année** de 2000 à 2025, avec lecture automatique, boutons d'année et clic sur les graphiques.
- **Mix de production** de l'année choisie : TWh et part de la production par filière, avec la variation sur un an.
- **Bilan annuel en schéma** : les filières alimentent un jeu de barres, le solde des échanges entre ou sort,
  la demande ressort à droite. La largeur des liaisons suit la production de chaque filière.
- **Trajectoire 2000-2025** en aires empilées, avec la production totale depuis 1985 en pointillés,
  puisque la répartition par filière ne commence qu'en 2000 dans la série.
- **Part renouvelable** : part de la production (OWID) d'un côté, part de la puissance installée (ONEE) de l'autre.
  Deux indicateurs différents, deux graphiques différents.
- **Demande et pointe officielles ONEE** : exercices 2024 et 2025, avec le record de pointe de 8 400 MW
  atteint en juillet 2026.
- **Comparaison des deux séries de demande** pour 2024 et 2025, barres côte à côte, sans recalage.
- **Contrôles de cohérence** calculés dans la page, et **tableau complet** avec export CSV.

## Chiffres de l'année 2025

| Indicateur | Valeur | Source |
|---|---|---|
| Production électrique | 44,50 TWh | OWID |
| Demande (série Energy) | 48,23 TWh | OWID |
| Part renouvelable de la production | 24,0 % | OWID |
| Éolien + solaire dans la production | 21,8 % | OWID, calculé |
| Intensité carbone de l'électricité | 596 gCO₂eq/kWh | OWID |
| Consommation par habitant | 1 255 kWh | OWID |
| Solde importateur | 3,73 TWh | OWID |
| Demande nationale | 49 TWh | ONEE, communiqué du 27/07/2026 |
| Pointe annuelle | 7 990 MW (août 2025) | ONEE |
| Puissance installée | 12 314 MW | ONEE |
| Renouvelables dans la puissance installée | 46,1 % | ONEE |

![Production par filière](figures/production-filieres.png)

## Les deux sources

| | OWID, jeu de données Energy | ONEE, communiqués du conseil |
|---|---|---|
| Ce qu'elle donne | production par filière, demande, solde des échanges, intensité carbone, consommation par habitant | demande nationale, pointe annuelle, puissance installée, part renouvelable en capacité |
| Période utilisée | 1985-2025, répartition par filière et demande à partir de 2000 | exercices 2024 et 2025 |
| Unités | TWh, %, gCO₂eq/kWh, kWh/hab | TWh ou GWh, MW, % de la capacité |
| Ce qu'elle ne donne pas | pointe annuelle, puissance installée | production par filière, profil horaire |

Les deux séries de demande ne sont pas superposées sur un même axe et ne sont pas corrigées l'une par l'autre.
Leurs définitions et leurs périmètres diffèrent ; l'écart n'est pas interprété dans le tableau de bord.

![Demande OWID et ONEE](figures/demande-owid-onee.png)

## Méthode

`scripts/build_data.py` télécharge le fichier `owid_energy.csv` du catalogue d'Our World in Data,
garde les lignes du Maroc (`iso_code = MAR`), vérifie que les colonnes attendues existent,
puis écrit deux fichiers :

- `data/morocco_electricity.json` : séries annuelles et métadonnées (ETag, date de publication du fichier,
  date de téléchargement, couverture) ;
- `data/morocco_owid_energy.csv` : l'extrait brut, une ligne par année.

La répartition par filière n'est pas complétée par des zéros quand elle manque : la case est marquée absente,
et la page le dit. Le script ne fusionne jamais l'ONEE et OWID.

Les chiffres ONEE sont saisis dans `data/onee.json` avec le lien et la date de chaque communiqué,
tels qu'ils sont publiés, arrondis compris.

Deux niveaux de contrôle :

1. `tests/test_data.py` (16 tests) vérifie la couverture, la version du jeu de données, la somme des filières
   contre la production, l'égalité production + solde = demande, la somme des parts à 100 %,
   et les valeurs publiées par l'ONEE pour 2024 et 2025.
2. La page recalcule ces mêmes contrôles à l'affichage, dans le panneau « Contrôles de cohérence ».

## Périmètre

- Données annuelles publiées. Aucune donnée en temps réel, aucune prévision.
- Projet indépendant, sans lien avec l'ONEE. Les communiqués sont cités, pas reproduits.
- Part de la puissance installée et part de la production ne sont pas comparables entre elles :
  le tableau de bord les garde dans deux graphiques distincts.
- L'écart entre les deux séries de demande n'est pas expliqué faute de source qui le documente.

## Lancer en local

```bash
python3 scripts/build_data.py            # régénère les données depuis OWID
python3 -m http.server 8000              # puis ouvrir http://localhost:8000
python3 -m unittest discover -s tests -v # contrôles
python3 scripts/make_figures.py          # figures du README
```

## Structure

```
.
├── index.html                 page du tableau de bord
├── style.css
├── app.js                     curseur, graphiques SVG, contrôles, tableau
├── data/
│   ├── morocco_electricity.json
│   ├── morocco_owid_energy.csv
│   └── onee.json
├── scripts/
│   ├── build_data.py
│   └── make_figures.py
├── tests/test_data.py
├── figures/
└── .github/workflows/ci.yml
```

## Sources

- Our World in Data, jeu de données *Energy* :
  [catalogue](https://catalog.ourworldindata.org/energy/owid_energy/owid_energy.csv),
  [page du jeu de données](https://ourworldindata.org/datasets/energy/owid-energy).
  Citation : Energy Institute, Statistical Review of World Energy (2026) et autres sources,
  traitement par Our World in Data.
- ONEE, conseil d'administration du 21 avril 2025 :
  [communiqué](https://www.onee.ma/fr/medias/actualites/conseil-d-administration-de-l-onee-tenu-le-21-avril-2025).
- ONEE, conseil d'administration du 27 juillet 2026 :
  [communiqué](https://www.onee.ma/fr/medias/actualites/conseil-d-administration-de-l-onee-tenu-le-27-juillet-2026).

## Licence

Code sous licence MIT. Les données restent sous la licence et la citation de leurs producteurs.
