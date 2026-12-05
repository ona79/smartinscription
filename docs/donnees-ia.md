# Données synthétiques & Limites des modèles IA

Ce document décrit les jeux de données synthétiques utilisés pour entraîner et évaluer les modèles de **SmartInscription IA** (`services/ia`), ainsi que leurs limites connues.

---

## 1. Jeu de données d'affluence (`RandomForestRegressor`)

- **Générateur** : `generate_synthetic_affluence_dataset` dans [`services/ia/app/synthetic_data.py`](../services/ia/app/synthetic_data.py)
- **Graine aléatoire** : `seed = 42` (`np.random.default_rng(42)`)
- **Volume total** : `3` années × `90` jours × `4` UFR × `11` heures (`08h` à `18h`) = **`11 880` lignes**
- **Découpage train / test** : chronologique **80 % / 20 %** (`chronological_80_20`)
  - **Train** : `9 504` lignes
  - **Test** : `2 376` lignes

### Variables d'entrée ($X$) et cible ($y$)

| Colonne | Index | Plage / Valeurs | Mode de génération |
| :--- | :--- | :--- | :--- |
| `year_idx` | `0` | `0`, `1`, `2` | Indice de l'année simulée (`2024 + year_idx`, départ le `1er septembre`). |
| `day_idx` | `1` | `0` à `89` | Indice du jour dans la campagne de `90` jours. |
| `dow` | `2` | `0` à `6` | Jour de la semaine (`0` = lundi … `6` = dimanche), dérivé du calendrier. |
| `hour` | `3` | `8` à `18` | Tranche horaire d'ouverture (`CAMPAIGN_HOURS`). |
| `ufr_idx` | `4` | `0` à `3` | Indice de l'UFR (`UFR-ST`: `0`, `UFR-SEG`: `1`, `UFR-LSH`: `2`, `UFR-SJP`: `3`). |
| `is_weekend` | `5` | `0.0` ou `1.0` | `1.0` si `dow >= 5` (samedi/dimanche), sinon `0.0`. |
| `peak_factor` | `6` | `~0.0` à `~1.0` | Courbe de saisonnalité combinant le pic de rentrée (jour `32`) et le rebond de clôture (jour `78`). |
| **Cible (`nb_inscriptions`)** | $y$ | Entier `>= 0` | Nombre d'inscriptions par heure et par UFR. |

### Formule de `peak_factor` et génération de la cible

$$
\mathrm{peak\_factor} = \exp\left(-\frac{(\mathrm{day\_idx} - 32)^2}{2 \times 13^2}\right) + 0.45 \cdot \exp\left(-\frac{(\mathrm{day\_idx} - 78)^2}{2 \times 6^2}\right)
$$

La cible $y$ est calculée à partir d'un taux de base modulé par l'UFR (`1.30`, `1.15`, `0.90`, `0.85`), un bonus matinal (`1.35` entre `9h` et `11h`, `0.75` à `13h`), un bonus lundi matin (`1.25`), un facteur week-end (`× 0.18`), puis un bruit gaussien :

- **Bruit** : $\varepsilon \sim \mathcal{N}(0,\; 0.9)$ (`rng.normal(0.0, 0.9)`), arrondi à l'entier le plus proche et tronqué à `>= 0`.

---

## 2. Jeu de données d'anomalies / fraude (`IsolationForest`)

- **Générateur** : `generate_synthetic_dossier_dataset` dans [`services/ia/app/synthetic_data.py`](../services/ia/app/synthetic_data.py) + injection d'anomalies dans [`services/ia/train.py`](../services/ia/train.py)
- **Graine aléatoire** : `seed = 42` (`np.random.default_rng(42)`)
- **Volume total** : `600` dossiers normaux (`y = 0`) + `40` anomalies injectées (`y = 1`) = **`640` lignes**
- **Découpage train / test** : chronologique **80 % / 20 %** (`chronological_80_20`)
  - **Train** : `512` lignes (exclusivement des dossiers normaux dans l'ordre du jeu généré)
  - **Test** : `128` lignes (`88` dossiers normaux + `40` anomalies)

### Variables d'entrée ($X$)

| Colonne | Index | Dossiers normaux (`600`) | Anomalies injectées (`40`) |
| :--- | :--- | :--- | :--- |
| `amount_fcfa` | `0` | Fixé à `25 000` | Tiré dans `{15 000, 50 000}` |
| `payment_attempts` | `1` | `1` (`85 %`) ou `2` (`15 %`) | Entier dans `[4, 7]` (`rng.integers(4, 8)`) |
| `hour_of_day` | `2` | Entier dans `[8, 20]` (`rng.integers(8, 21)`) | Tiré dans `{1, 2, 3}` |
| `docs_count` | `3` | `0` (`15 %`), `2` (`30 %`), `4` (`55 %`) | Entier dans `{0, 1}` (`rng.integers(0, 2)`) |
| `login_hour` | `4` | Entier dans `[7, 21]` (`rng.integers(7, 22)`) | Tiré dans `{2, 3}` |

---

## 3. Limites

1. **Données synthétiques** : faute d'un historique universitaire réel anonymisé en volume suffisant, les jeux d'entraînement et de test sont générés par des formules probabilistes. Ils reproduisent des tendances plausibles (pics de rentrée, horaires ouvrés, week-ends), mais ne capturent pas tous les aléas réels (pannes réseau, jours fériés locaux, campagnes exceptionnelles).
2. **Évaluation en partie circulaire** :
   - Pour l'affluence, le `RandomForestRegressor` apprend directement les motifs déterministes (`peak_factor`, `dow`, `hour`, `ufr_idx`) codés dans le générateur, si bien que l'erreur résiduelle reflète surtout le bruit gaussien injecté ($\sigma = 0.9$).
   - Pour les anomalies, les `40` cas positifs du jeu de test sont construits avec des plages volontairement disjointes ou extrêmes (`amount != 25000`, `attempts >= 4`, `hour in {1,2,3}`), plus faciles à isoler que des fraudes réelles subtiles.
3. **Scores optimistes** : en conséquence, les métriques actuelles (`R² = 0.923`, `Rappel = 1.0`, `F1 = 0.93`) constituent une validation technique du pipeline sur données simulées et **surestiment les performances attendues en production**. Un réentraînement et un recalibrage sur données réelles pseudonymisées (`scripts/pseudonymize.py`, `--source csv`) sont indispensables avant toute utilisation décisionnelle, et **la décision finale reste humaine**.
