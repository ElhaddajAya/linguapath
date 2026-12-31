# Les mises à jour par fichiers (SCRUM-17, 18, 19)

## Le but

Ajouter ou corriger des scénarios et des questions de quiz **sur un serveur sans internet**.
On prépare un fichier `.zip`, on le met sur une clé USB, puis on le copie dans le dossier
`maj/arrivee` du serveur. Le serveur fait le reste tout seul.

## 1. Le fichier `.zip` (le « colis »)

```
maj_1.0.0.zip
├── manifest.json        ← l'étiquette
└── data/
    ├── scenarios.json   ← les scénarios à ajouter ou modifier (facultatif)
    └── quiz.json        ← les questions à ajouter ou modifier (facultatif)
```

### L'étiquette : `manifest.json`

```json
{
  "version": "1.0.0",
  "date": "2026-12-18T10:00:00Z",
  "description": "Nouveau scénario allemand : à la boulangerie",
  "signature": "c7d4…9a2f"
}
```

- **version** : le numéro de la mise à jour. Il doit être plus grand que la dernière installée.
- **signature** : un code qui prouve que le fichier vient de nous (voir le point 3).

### Le contenu : `data/scenarios.json` et `data/quiz.json`

Une liste d'éléments, avec les **mêmes champs que dans la base**, plus une **`cle`** :

```json
[
  {
    "cle": "allemand-a-la-boulangerie",
    "titre": "À la boulangerie",
    "langue": "Allemand",
    "theme": "Restauration",
    "description": "Achète du pain dans une boulangerie de Munich.",
    "systemPrompt": "…",
    "niveauMin": "A1",
    "niveauMax": "B1"
  }
]
```

**Champs obligatoires**
- Scénario : `cle`, `titre`, `langue`, `theme`, `description`, `systemPrompt`.
- Question : `cle`, `langue`, `niveau`, `question`, `options`, `reponseCorrecte`.

## 2. La `cle` : le nom fixe de chaque élément

C'est grâce à elle que le serveur sait quoi faire :
- un élément avec cette `cle` existe déjà dans la base → il est **modifié** ;
- il n'existe pas → il est **ajouté** ;
- l'élément contient `"actif": false` → il est **caché** aux apprenants, mais pas supprimé.

Exemple de `cle` : `espagnol-commander-au-restaurant` (en minuscules, sans accents, avec des tirets).
Les scénarios et quiz déjà dans la base reçoivent leur `cle` avec `scripts/ajouterCles.js` (une seule fois).

## 3. La signature

Nous et les serveurs connaissons un même **mot de passe secret** (`MAJ_SECRET` dans le `.env`).
Il n'est jamais sur la clé USB.

- Quand on fabrique le fichier, le programme mélange ce mot de passe avec la version et le contenu.
  Ça donne un code : la signature.
- Le serveur refait le même calcul avec son mot de passe. Même code → le fichier vient de nous et
  n'a pas été modifié. Code différent → fichier rejeté.

Ça empêche quelqu'un de brancher une clé avec de faux scénarios ou de fausses réponses de quiz.

## 4. Ce que fait le serveur

Toutes les 30 secondes, il regarde le dossier `maj/arrivee`. S'il trouve un `.zip` :

1. **Vérifier** :
   - le `.zip` s'ouvre ;
   - `manifest.json` existe ;
   - la signature est bonne ;
   - la version est nouvelle ;
   - le contenu est du JSON ;
   - chaque élément a ses champs obligatoires.

   Une seule erreur → le fichier va dans **`rejetes`**, la base ne bouge pas.
2. **Sauvegarder** : une copie des scénarios et des quiz dans `maj/sauvegardes`.
3. **Appliquer** : chaque élément est ajouté, modifié ou caché (grâce à sa `cle`).
   Si une erreur arrive au milieu → la sauvegarde est remise, la base redevient comme avant.
4. **Ranger** le fichier dans **`traites`** (ou `rejetes`) et l'écrire dans l'**historique**.

```
~/linguapath/maj/
├── arrivee/      ← on dépose les fichiers ici
├── traites/      ← installés
├── rejetes/      ← refusés
└── sauvegardes/  ← copie de la base avant chaque mise à jour
```

## 5. L'historique (pour la page admin)

Chaque fichier traité donne une ligne dans la collection `imports` :

```json
{
  "fichier": "maj_1.0.0.zip",
  "version": "1.0.0",
  "description": "Nouveau scénario allemand",
  "statut": "applique",
  "message": "scenarios.json : 1 ajouté(s), 0 modifié(s), 0 caché(s)",
  "nbElements": 1,
  "source": "auto",
  "createdAt": "2026-12-18T11:02:14Z"
}
```

- `statut` : `applique` (installé), `rejete` (refusé à la vérification) ou `annule` (erreur pendant l'installation, base remise comme avant).
- `source` : `auto` (déposé dans `maj/arrivee`) ou `manuel` (envoyé avec le bouton de la page admin).

La page admin (SCRUM-20) utilise :
- `GET /api/admin/mises-a-jour/historique` : l'historique, du plus récent au plus ancien.
- `POST /api/admin/mises-a-jour/import` : bouton de secours « importer un fichier ». Le `.zip` envoyé passe par les mêmes vérifications qu'un colis déposé dans le dossier.
- `POST /api/admin/mises-a-jour/export` : pour SCRUM-21 (pas encore fait).

## 6. Fabriquer un fichier (de notre côté)

```bash
node scripts/exporterContenu.js ./ma-maj                     # le contenu actuel → ./ma-maj/data/
# … on modifie ./ma-maj/data/scenarios.json ou quiz.json …
node scripts/creerMiseAJour.js 1.0.0 "Description" ./ma-maj  # → maj_1.0.0.zip
```

## Perspectives (pour le rapport)

- Lire la clé USB automatiquement, sans copier le fichier à la main.
- Une signature à clé publique : les serveurs pourraient vérifier sans pouvoir signer eux-mêmes.
- Envoyer les fichiers par satellite (FLUTE/UDP) au lieu d'une clé USB.

---

# Le partage des apprentissages (SCRUM-21, 22, 23)

C'est le chemin **inverse** des mises à jour : les écoles nous envoient ce que leurs élèves ont appris.

## 1. L'export, sur le serveur de l'école

- **Une fois par semaine**, tout seul (`EXPORT_JOURS=7` dans le `.env`), ou avec le bouton **« Exporter maintenant »** de la page admin.
- On exporte seulement les phrases **nouvelles** depuis le dernier export. S'il n'y a rien de nouveau, aucun fichier n'est créé.
- Le fichier va dans `~/linguapath/maj/exports/apprentissages_<serveur>_<date>.zip`. L'enseignant le copie sur la clé USB (ou le télécharge depuis la page admin).
- Le nom du serveur se règle dans le `.env` : `SERVEUR_NOM=ecole-agdal-classe-A`.

```
apprentissages_ecole-agdal-classe-A_2027-01-02-18-00.zip
├── manifest.json        ← type "apprentissages", serveur, date, nombre de phrases, signature
└── data/apprentissages.json
```

## 2. Le filtre et l'anonymisation (avant d'écrire le fichier)

Pour chaque phrase, on garde **seulement** : la phrase, la traduction, la structure (pattern), la langue, le niveau, le thème, le scénario, et **le nombre d'élèves** qui l'ont apprise.
On n'écrit **jamais** : l'élève, son e-mail, sa conversation, les dates.

Une phrase est **refusée** si :
- elle a été ajoutée à la main par l'élève (pas vérifiée par le Learning Log) ;
- elle fait moins de 2 mots ou plus de 15 ;
- elle contient un e-mail, un numéro de téléphone ou un lien ;
- c'est une présentation personnelle (« je m'appelle », « my name is », « me llamo », « ich heiße », « j'habite »…) ;
- elle contient le prénom ou le nom d'un élève du serveur.

L'historique de la page admin dit combien de phrases ont été refusées, et pourquoi.

## 3. Le regroupement, de notre côté

```bash
node scripts/regrouperApprentissages.js ./exports-recus
```

- Vérifie la **signature** de chaque fichier (un fichier modifié ou qui ne vient pas de nos serveurs est refusé).
- Fusionne les phrases identiques de toutes les écoles, avec le nombre de **serveurs** et d'**élèves**.
- Écrit `apprentissages_regroupes.json` et un `resume.md` lisible (les phrases et les structures les plus fréquentes par langue).

**À quoi ça sert :** voir ce que les élèves apprennent vraiment, créer de nouveaux scénarios ou questions de quiz (renvoyés aux écoles par une mise à jour), et préparer des données propres pour un futur entraînement du modèle (fine-tuning léger ou apprentissage par renforcement, en perspective).
