# Guide d'installation et d'administration — LinguaTalk hors ligne

Ce guide explique comment installer LinguaTalk sur un serveur **sans internet**, puis comment l'administrer au quotidien.

- **Partie 1 — Installation** : pour la personne technique qui installe le serveur.
- **Partie 2 — Administration** : pour le professeur ou l'administrateur du centre. Aucune connaissance technique n'est nécessaire.

> ⚠️ Ce guide ne contient aucun mot de passe, aucune clé secrète ni aucune adresse de serveur réel.
> Les valeurs entre `< >` sont à remplacer par les vôtres.

---

# Partie 1 — Installation

## 1.1 Comment l'application fonctionne

LinguaTalk tourne dans **Docker**, avec 3 conteneurs :

| Conteneur | Rôle | Accès |
|---|---|---|
| `linguatalk-ollama` | le modèle d'IA local (Gemma 4 E2B, avec Ollama) | seulement depuis le serveur (`127.0.0.1:11434`) |
| `linguatalk-mongo` | la base de données MongoDB | seulement depuis le serveur (`127.0.0.1:27017`) |
| `linguatalk-app` | le serveur Express, qui sert aussi l'interface web | port **8686** |

Les apprenants ouvrent simplement `http://<adresse-du-serveur>:8686` dans leur navigateur, sur le réseau local du centre.

## 1.2 Ce qu'il faut avant de commencer

- Un PC ou un serveur sous **Linux**, avec **Docker** installé.
- Assez de mémoire pour le modèle. Sur notre serveur de test (processeur seul, **sans carte graphique**), une réponse de l'IA prend environ **38 secondes**. Avec une carte graphique, c'est beaucoup plus rapide.
- **Une connexion internet seulement pendant l'installation**, pour télécharger le projet, les images Docker et le modèle. Ensuite, l'application marche entièrement sans internet.
- Le fichier de contenu de départ (scénarios et quiz), fourni par l'équipe.

> 💡 Node.js n'a **pas** besoin d'être installé sur le serveur : on lance `npm` dans un conteneur `node:20` temporaire.

## 1.3 Récupérer le projet

```bash
git clone -b offline https://github.com/ElhaddajAya/linguapath.git ~/linguapath
```

## 1.4 Lancer la base de données (MongoDB)

```bash
docker run -d --name linguatalk-mongo --restart unless-stopped \
  -p 127.0.0.1:27017:27017 -v linguatalk-mongo-data:/data/db mongo:7
```

Ensuite, charger le contenu de départ (scénarios et quiz) avec `mongorestore`, dans la base `linguatalk`.

## 1.5 Lancer le modèle d'IA (Ollama)

```bash
docker run -d --name linguatalk-ollama --restart unless-stopped \
  -p 127.0.0.1:11434:11434 -v linguatalk-ollama-data:/root/.ollama ollama/ollama

# Télécharger le modèle (une seule fois, il faut internet)
docker exec linguatalk-ollama ollama pull gemma4:e2b
```

## 1.6 Configurer le serveur (`backend/.env`)

Créer le fichier `~/linguapath/backend/.env` avec ces lignes :

```env
PORT=8686
MONGO_URI=mongodb://127.0.0.1:27017/linguatalk
AI_PROVIDER=local
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=gemma4:e2b
OLLAMA_NUM_THREAD=<nombre de cœurs du processeur à donner au modèle>
JWT_SECRET=<une longue valeur secrète>
FRONTEND_URL=http://<adresse-du-serveur>:8686
MAJ_SECRET=<le mot de passe secret des mises à jour, fourni par l'équipe>
SERVEUR_NOM=<nom du serveur, ex : ecole-agdal-classe-A>
EXPORT_JOURS=7
SAUVEGARDES_A_GARDER=7
```

| Variable | À quoi elle sert |
|---|---|
| `AI_PROVIDER=local` | toujours utiliser le modèle local (pas d'internet). Active aussi l'inscription sans email et la surveillance des mises à jour |
| `JWT_SECRET` | sert à sécuriser les connexions. Pour en créer une : `openssl rand -hex 32` |
| `MAJ_SECRET` | sert à vérifier que les fichiers de mise à jour viennent bien de l'équipe. **Il doit être le même que celui de l'équipe**, sinon toutes les mises à jour seront rejetées |
| `SERVEUR_NOM` | le nom de ce serveur. Il apparaît dans le nom des fichiers d'export, pour que l'équipe sache de quelle école ils viennent |
| `EXPORT_JOURS` | tous les combien de jours l'export des apprentissages se fait tout seul (7 = une fois par semaine) |
| `SAUVEGARDES_A_GARDER` | combien de sauvegardes de la base on garde (7 = les 7 derniers jours). Voir la partie 2.6 |
| `MAJ_ACTIF=false` | (facultatif) arrêter la surveillance automatique du dossier des mises à jour |

> ⚠️ Le fichier `.env` contient des secrets : il ne doit **jamais** être envoyé sur GitHub, ni montré dans une capture d'écran.

## 1.7 Installer les dépendances et préparer la base

```bash
cd ~/linguapath/backend

# Les librairies du serveur
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:20 npm install --omit=dev

# Préparer le contenu pour la version hors ligne
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:20 node scripts/ajouterVersionLocale.js

# Donner une "cle" à chaque scénario et question (nécessaire pour les mises à jour)
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:20 node scripts/ajouterCles.js
```

## 1.8 Construire l'interface

```bash
cd ~/linguapath/frontend
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e VITE_OFFLINE_MODE=true \
  -v "$PWD":/app -w /app node:20 sh -c "npm ci && npm run build"
```

> `VITE_OFFLINE_MODE=true` est **obligatoire** : sans lui, le bouton « Continuer avec Google » et le micro réapparaissent, alors qu'ils ont besoin d'internet.

## 1.9 Lancer l'application

```bash
docker run -d --name linguatalk-app --restart unless-stopped --network host \
  --user "$(id -u):$(id -g)" -e HOME=/tmp -v ~/linguapath:/app -w /app/backend node:20 node index.js
```

## 1.10 Créer le compte administrateur

```bash
cd ~/linguapath/backend
read -s NOUVEAU_MDP        # taper le mot de passe (rien ne s'affiche), puis Entrée
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -e NOUVEAU_MDP="$NOUVEAU_MDP" \
  -v "$PWD":/app -w /app node:20 node scripts/changerMotDePasse.js <email-admin> --creer-admin
unset NOUVEAU_MDP
```

Sans `--creer-admin`, la même commande **change** le mot de passe d'un compte qui existe déjà.

## 1.11 Vérifier que tout marche

```bash
# Les 3 conteneurs doivent être "Up"
docker ps --filter name=linguatalk

# Les dernières lignes du serveur
docker logs linguatalk-app 2>&1 | tail -30
```

Au démarrage, les logs doivent afficher :

- `MongoDB connecté ✅`
- `Server running on port 8686 ✅`
- `Mode IA : local`

Puis ouvrir `http://<adresse-du-serveur>:8686` et se connecter avec le compte administrateur.

## 1.12 Mettre à jour l'application (nouvelle version du code)

```bash
cd ~/linguapath && git pull
```

| Ce qui a changé | Ce qu'il faut faire |
|---|---|
| seulement `backend/` | `docker restart linguatalk-app` |
| `frontend/` | reconstruire l'interface (étape 1.8), puis `docker restart linguatalk-app` |
| `backend/package.json` | réinstaller les dépendances (étape 1.7, première commande), puis redémarrer |

Après chaque mise à jour, faire **Ctrl + F5** dans le navigateur pour vider le cache.

## 1.13 Problèmes fréquents

| Problème | Cause probable | Solution |
|---|---|---|
| La page ne s'ouvre pas | `linguatalk-app` est arrêté | `docker ps`, puis `docker start linguatalk-app` |
| « Impossible de charger le modèle local » | Ollama est arrêté | `docker start linguatalk-ollama` |
| L'IA est très lente | le serveur n'a pas de carte graphique | normal (environ 38 s par message). Réduire le nombre d'apprenants en même temps |
| Le bouton Google ou le micro est visible | l'interface a été construite sans `VITE_OFFLINE_MODE=true` | refaire l'étape 1.8 |
| L'ancienne interface s'affiche encore | cache du navigateur | **Ctrl + F5** |
| Toutes les mises à jour sont rejetées (« signature ») | `MAJ_SECRET` différent de celui de l'équipe | corriger `MAJ_SECRET` dans `.env`, puis `docker restart linguatalk-app` |

---

# Partie 2 — Administration

## 2.1 Se connecter

1. Ouvrir `http://<adresse-du-serveur>:8686` dans le navigateur.
2. Se connecter avec le compte administrateur.
3. Le menu affiche alors : **Gestion des utilisateurs**, **Scénarios** et **Mises à jour**.

La langue de l'interface (Français / English) se change avec le bouton en haut à droite.

## 2.2 Les comptes des apprenants

**Inscription** : en version hors ligne, l'apprenant crée son compte **sans vérification par email** (il n'y a pas d'internet). Il peut se connecter tout de suite après l'inscription.

Dans **Gestion des utilisateurs** :

- **Activer / désactiver** un compte : un compte désactivé ne peut plus se connecter.
- **🔑 Réinitialiser le mot de passe** : quand un apprenant a oublié son mot de passe.
  1. Cliquer sur 🔑 à côté de son nom, puis confirmer.
  2. Un **mot de passe temporaire** de 8 caractères s'affiche **une seule fois**.
  3. Le copier (bouton **Copier**) et le donner à l'apprenant.
  4. L'apprenant se connecte avec, puis le change dans son profil.

> Sur la page de connexion, le lien « Mot de passe oublié » est remplacé par le message « demande à ton professeur » : c'est l'administrateur qui s'en occupe.
> Le bouton 🔑 n'existe pas pour les comptes administrateurs.

## 2.3 Les scénarios

Dans **Scénarios**, on peut :

- voir tous les scénarios, chercher par titre et filtrer par langue ;
- **créer** un nouveau scénario (bouton « Nouveau scénario ») ;
- **modifier** ou **supprimer** un scénario.

## 2.4 Les mises à jour du contenu

Le contenu (scénarios et questions de quiz) se met à jour avec un fichier **`.zip` préparé par l'équipe**, apporté sur une **clé USB**.

> 🔒 Chaque fichier est **signé** par l'équipe. Un fichier modifié ou fabriqué par quelqu'un d'autre est automatiquement refusé.

### Installer une mise à jour — 2 façons

**Façon 1 : automatique** (personne technique)
Copier le `.zip` dans le dossier `~/linguapath/maj/arrivee/` du serveur. Il est traité tout seul en moins de 30 secondes.

**Façon 2 : bouton de secours** (administrateur, depuis le navigateur)
1. Aller dans **Mises à jour**.
2. Cliquer sur **Importer un fichier (.zip)**.
3. Choisir le fichier sur la clé USB.

Les deux façons font exactement les mêmes vérifications.

### Lire l'historique

La page **Mises à jour** affiche :

- en haut : le nombre d'imports, d'exports, de rejets, et la date de la **dernière mise à jour réussie** ;
- en bas : l'**historique**, du plus récent au plus ancien, avec des filtres (Tous / Imports / Exports / Rejetés).

Pour chaque ligne : la date, le type, la source (**Automatique** ou **Manuel**), le nom du fichier, sa version, le nombre d'éléments et le statut :

- ✅ **Réussi** : le contenu a été ajouté ou modifié.
- ❌ **Rejeté** : le fichier a été refusé et **rien n'a été modifié**. La raison est écrite en rouge sous le nom du fichier.

### Comprendre un rejet

| Message | Ce que ça veut dire | Que faire |
|---|---|---|
| « Il manque manifest.json » | le fichier n'a pas été fabriqué avec l'outil de l'équipe | demander le bon fichier à l'équipe |
| Signature invalide | le fichier a été modifié, ou le serveur n'a pas le bon `MAJ_SECRET` | demander un nouveau fichier ; sinon, vérifier `MAJ_SECRET` (partie 1.6) |
| « Version … déjà installée ou plus ancienne » | cette mise à jour (ou une plus récente) est déjà installée | rien à faire |
| « il manque systemPrompt » (ou un autre champ) | une erreur dans le contenu du fichier | prévenir l'équipe |

> 💡 Avant chaque mise à jour, le serveur fait une **copie de sauvegarde** du contenu. Si une erreur arrive pendant l'installation, il remet automatiquement le contenu comme avant.

## 2.5 L'export des apprentissages (envoyer ce que les élèves ont appris)

C'est le chemin **inverse** des mises à jour : le serveur de l'école prépare un fichier avec les phrases apprises par les élèves, et l'enseignant l'apporte à l'équipe sur une clé USB. L'équipe s'en sert pour créer de nouveaux scénarios et de nouvelles questions.

### Quand l'export se fait

- **Tout seul**, une fois par semaine (réglage `EXPORT_JOURS` dans la partie 1.6).
- **Tout de suite**, avec le bouton **Exporter maintenant** de la page **Mises à jour**.

Seules les phrases **nouvelles** depuis le dernier export sont envoyées. S'il n'y a rien de nouveau, aucun fichier n'est créé.

Le fichier s'appelle `apprentissages_<nom-du-serveur>_<date>.zip`. Il est rangé sur le serveur dans le dossier `~/linguapath/maj/exports/`, d'où on le copie sur la clé USB.

### La vie privée des élèves

Avant d'écrire le fichier, le serveur **filtre et anonymise** les phrases. Il garde seulement la phrase, sa traduction, sa structure, la langue, le niveau, le thème, le scénario et **le nombre d'élèves** qui l'ont apprise.

Il n'écrit **jamais** : le nom de l'élève, son e-mail, ses conversations ou les dates.

Une phrase est **refusée** si :

- l'élève l'a ajoutée à la main (elle n'a pas été vérifiée) ;
- elle est trop courte (moins de 2 mots) ou trop longue (plus de 15 mots) ;
- elle contient un e-mail, un numéro de téléphone ou un lien ;
- c'est une présentation personnelle (« je m'appelle », « my name is », « j'habite »…) ;
- elle contient le prénom ou le nom d'un élève du serveur.

Dans l'**historique**, la ligne de l'export indique combien de phrases ont été exportées, combien ont été refusées, et pourquoi. Exemple : « 161 phrase(s) exportée(s) sur 178 · 8 refusée(s) : 1 trop courte ou trop longue, … ».

> 🔒 Le fichier d'export est **signé**, comme les mises à jour. L'équipe peut donc vérifier qu'il vient bien d'un serveur LinguaTalk et qu'il n'a pas été modifié.

## 2.6 La sauvegarde de la base de données

Une fois par jour, le serveur copie **toute la base** (comptes, conversations, Learning Log, scénarios, quiz) dans un fichier `.zip`.

- Les fichiers sont rangés dans `~/linguapath/maj/sauvegardes-base/` et s'appellent `sauvegarde_<date>.zip`.
- On garde seulement les **7 dernières** (réglage `SAUVEGARDES_A_GARDER`). Les plus anciennes sont supprimées toutes seules.
- Le serveur vérifie toutes les heures : si la dernière sauvegarde a plus de 24 h, il en fait une nouvelle. Comme ça, ça marche même si le PC est éteint la nuit.

> 🔒 Ce fichier contient les données des élèves. Il reste sur le serveur et ne doit **jamais** être envoyé à l'équipe (on envoie seulement l'export des apprentissages, partie 2.5).

### Remettre la base comme avant (en cas de problème)

```bash
cd ~/linguapath
# 1. Voir les sauvegardes disponibles
docker exec linguatalk-app sh -c "cd /app/backend && node scripts/restaurerSauvegarde.js"
# 2. Remettre la base comme dans une sauvegarde (remplace TOUT le contenu actuel)
docker exec linguatalk-app sh -c "cd /app/backend && node scripts/restaurerSauvegarde.js sauvegarde_2026-12-31-15-20.zip --oui"
# 3. Redémarrer l'application
docker restart linguatalk-app
```
