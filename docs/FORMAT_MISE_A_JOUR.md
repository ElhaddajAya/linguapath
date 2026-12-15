# Format des fichiers de mise à jour (SCRUM-17)

Ce document décrit le fichier que **nous** préparons (avec internet) pour mettre à jour le contenu
des serveurs de classe (sans internet). L'admin de la classe branche simplement la clé USB :
le serveur fait tout le reste tout seul (SCRUM-18 et SCRUM-19).

## 1. En résumé

- Un fichier **`.zip`** par mise à jour.
- Dedans : un **`manifest.json`** (la « carte d'identité » du fichier) et un dossier **`data/`** avec le contenu en JSON.
- Chaque élément (scénario, question de quiz) a un **identifiant stable** (`cle`) : il est **mis à jour** s'il existe déjà, **ajouté** sinon. Jamais de doublon.
- Le serveur **vérifie tout avant de toucher à la base** : si une seule vérification échoue, rien n'est appliqué.

## 2. Nom du fichier

```
linguatalk-maj_<type>_<version>_<AAAAMMJJ>.zip
```

Exemple : `linguatalk-maj_contenu_1.2.0_20261218.zip`

Le serveur ignore les autres fichiers de la clé USB (photos, documents…) : seuls les fichiers qui
commencent par `linguatalk-maj_` et finissent par `.zip` sont pris.

## 3. Contenu du `.zip`

```
linguatalk-maj_contenu_1.2.0_20261218.zip
├── manifest.json
└── data/
    ├── scenarios.json
    └── quiz.json
```

| Type (`type`) | Fichiers dans `data/` | Sprint |
|---|---|---|
| `contenu` | `scenarios.json` et/ou `quiz.json` | 12 |
| `apprentissages` | `apprentissages.json` (phrases partagées entre serveurs, sans données personnelles) | 13 |

Un fichier de type `contenu` peut contenir seulement les scénarios, seulement les quiz, ou les deux.

## 4. Le `manifest.json`

```json
{
  "format": 1,
  "type": "contenu",
  "version": "1.2.0",
  "date": "2026-12-18T10:00:00Z",
  "auteur": "Équipe LinguaTalk",
  "description": "2 nouveaux scénarios en allemand, 10 questions de quiz corrigées",
  "fichiers": [
    { "chemin": "data/scenarios.json", "sha256": "9f2c…e41a", "elements": 2 },
    { "chemin": "data/quiz.json",      "sha256": "51b0…07cd", "elements": 10 }
  ],
  "signature": "c7d4…9a2f"
}
```

| Champ | Rôle |
|---|---|
| `format` | Version de CE format. Aujourd'hui `1`. Un serveur refuse un format qu'il ne connaît pas. |
| `type` | `contenu` ou `apprentissages`. |
| `version` | Numéro de la mise à jour (`majeur.mineur.correctif`). Doit être **plus grand** que la dernière version appliquée pour ce type. |
| `date` | Date de création du fichier (ISO 8601). |
| `auteur`, `description` | Pour l'historique de la page admin. |
| `fichiers` | La liste des fichiers de `data/`, avec leur **empreinte SHA-256** et le nombre d'éléments. |
| `signature` | Empreinte HMAC-SHA256 du manifest (sans ce champ), calculée avec une clé secrète connue seulement de nous et des serveurs (`MAJ_SECRET` dans le `.env`). Elle prouve que le fichier vient bien de nous. |

**Pourquoi 2 vérifications ?**
- L'empreinte SHA-256 de chaque fichier détecte un fichier **abîmé** (clé USB mal retirée, copie incomplète).
- La signature détecte un fichier **qui ne vient pas de nous** (quelqu'un qui fabrique un `.zip` à la main).

## 5. Le contenu de `data/`

### `scenarios.json`

Une liste de scénarios, avec les **mêmes champs que la base** (modèle `Scenario`), plus la `cle` :

```json
[
  {
    "cle": "allemand-beim-baecker",
    "titre": "À la boulangerie",
    "titreEn": "At the bakery",
    "langue": "Allemand",
    "theme": "Restauration",
    "description": "Achète du pain et des viennoiseries dans une boulangerie de Munich.",
    "descriptionEn": "Buy bread and pastries in a Munich bakery.",
    "niveauMin": "A1",
    "niveauMax": "B1",
    "emoji": "🥐",
    "systemPrompt": "…prompt de la version en ligne…",
    "promptLocal": "You are a baker in Munich. …",
    "etapes": ["Greet the customer and ask what they want.", "…"],
    "horsLigne": true
  }
]
```

Obligatoires : `cle`, `titre`, `langue`, `theme`, `description`, `systemPrompt`.
Pour **désactiver** un scénario sans le supprimer : envoyer sa `cle` avec `"actif": false`.

### `quiz.json`

```json
[
  {
    "cle": "espagnol-a1-por-favor",
    "langue": "Espagnol",
    "niveau": "A1",
    "question": "Que signifie \"por favor\" ?",
    "options": ["Merci", "Pardon", "S'il vous plaît", "De rien"],
    "reponseCorrecte": 2,
    "questionEn": "What does \"por favor\" mean?",
    "optionsEn": ["Thank you", "Sorry", "Please", "You're welcome"]
  }
]
```

Obligatoires : `cle`, `langue`, `niveau`, `question`, `options` (au moins 2), `reponseCorrecte`
(un numéro qui existe dans `options`). Si `optionsEn` est donné, il a le même nombre d'éléments que `options`.

### La `cle` (identifiant stable)

- En minuscules, sans accents, avec des tirets : `langue-sujet` (ex. `espagnol-commander-au-restaurant`).
- Elle ne change **jamais**, même si le titre change : c'est elle qui permet de retrouver l'élément.
- Les scénarios et quiz déjà dans la base recevront une `cle` calculée à partir de la langue et du titre
  (ou de la question), avec un petit script lancé une fois (SCRUM-18).

## 6. Ce que fait le serveur (SCRUM-18 et SCRUM-19)

```
Clé USB branchée / fichier déposé dans « arrivee »
        │
        ▼
1. Détecter    un fichier linguatalk-maj_*.zip (chokidar)
2. Copier      dans le dossier « en-cours » (on ne travaille jamais sur la clé USB)
3. Vérifier    toutes les règles du point 7 → une seule erreur = REJETÉ
4. Sauvegarder les collections concernées (copie JSON dans « sauvegardes »)
5. Appliquer   chaque élément : mis à jour s'il existe (même cle), ajouté sinon
6. En cas d'erreur pendant l'application → remettre la sauvegarde (retour en arrière)
7. Ranger      le .zip dans « traites » ou « rejetes », écrire le log et l'historique
```

Dossiers sur le serveur (réglables dans le `.env`, `MAJ_DOSSIER`) :

```
~/linguatalk-maj/
├── arrivee/       ← la « boîte aux lettres » : fichiers déposés à la main (en plus de la clé USB)
├── en-cours/      ← le fichier qu'on est en train de vérifier et d'appliquer (un seul à la fois)
├── traites/       ← appliqués avec succès
├── rejetes/       ← refusés (avec la raison dans l'historique)
└── sauvegardes/   ← copie de la base avant chaque import
```

**Pourquoi `arrivee` ET `en-cours` ?** Dès qu'un fichier est pris en charge, on le **déplace** de
`arrivee` vers `en-cours`. Ça évite 3 problèmes :
- le même fichier n'est pas traité **deux fois** (le serveur surveille `arrivee` : s'il y restait, il le reverrait) ;
- on ne lit pas un fichier **en train d'être copié** (on attend que la copie soit finie, puis on le déplace) ;
- si le serveur **s'arrête pendant un import** (coupure de courant), au redémarrage on voit tout de suite
  quel fichier n'est pas allé au bout : celui qui est resté dans `en-cours`. On remet alors la sauvegarde
  et on le range dans `rejetes`.

Les fichiers de la clé USB sont d'abord **copiés** dans `en-cours` (on ne modifie jamais la clé).

## 7. Les vérifications et les raisons de rejet

| Ordre | Vérification | Code si ça échoue |
|---|---|---|
| 1 | Le `.zip` s'ouvre | `ZIP_ILLISIBLE` |
| 2 | `manifest.json` existe et est du JSON valide | `MANIFEST_ABSENT` / `MANIFEST_INVALIDE` |
| 3 | `format` est connu (1) | `FORMAT_INCONNU` |
| 4 | La signature est bonne | `SIGNATURE_INVALIDE` |
| 5 | `type` est connu | `TYPE_INCONNU` |
| 6 | `version` est plus grande que la dernière appliquée pour ce type | `VERSION_DEJA_APPLIQUEE` |
| 7 | Chaque fichier de la liste existe et a la bonne empreinte SHA-256 | `FICHIER_MANQUANT` / `FICHIER_ABIME` |
| 8 | Chaque fichier est du JSON valide, avec le bon nombre d'éléments | `JSON_INVALIDE` |
| 9 | Chaque élément a ses champs obligatoires et des valeurs correctes | `ELEMENT_INVALIDE` (+ la `cle` fautive) |
| 10 | Assez d'espace disque pour la sauvegarde | `ESPACE_INSUFFISANT` |

## 8. Logs et historique (pour la page admin, SCRUM-20)

Chaque import est enregistré dans la collection **`imports`** :

```json
{
  "fichier": "linguatalk-maj_contenu_1.2.0_20261218.zip",
  "type": "contenu",
  "version": "1.2.0",
  "statut": "applique",
  "code": null,
  "message": "2 scénarios (1 ajouté, 1 mis à jour), 10 questions (10 mises à jour)",
  "source": "usb",
  "debut": "2026-12-18T11:02:10Z",
  "fin": "2026-12-18T11:02:14Z"
}
```

- `statut` : `applique`, `rejete` ou `annule` (erreur pendant l'application, sauvegarde remise).
- `source` : `usb`, `dossier` ou `admin` (bouton d'import de secours).
- Route pour la page admin : `GET /api/admin/imports` (les plus récents d'abord).
- En plus, une ligne par étape dans `logs/imports.log` (fichier texte, pour nous).

## 9. Préparer un fichier (de notre côté)

Un script fera tout à partir d'un dossier `data/` :

```bash
node scripts/creerMiseAJour.js --type contenu --version 1.2.0 --description "…" --dossier ./ma-maj
```

Il calcule les empreintes, écrit le manifest, le signe avec `MAJ_SECRET` et produit le `.zip` bien nommé.
