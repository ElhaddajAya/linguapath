# Déploiement de LinguaTalk hors ligne (station)

Ce fichier explique comment l'application tourne sur la station, et comment la mettre à jour.
Il servira de base au guide d'installation (SCRUM-27).

> ⚠️ Pas d'adresse, de nom d'utilisateur ni de mot de passe de la station dans ce fichier :
> le dépôt peut être lu par d'autres personnes. On les garde pour nous.

## Comment c'est installé

Tout tourne dans Docker, avec **3 conteneurs** :

| Conteneur | Rôle | Accès |
|---|---|---|
| `linguatalk-ollama` | le modèle local Gemma 4 E2B (Ollama) | seulement depuis la station (`127.0.0.1:11434`) |
| `linguatalk-mongo` | la base MongoDB locale | seulement depuis la station (`127.0.0.1:27017`) |
| `linguatalk-app` | le backend Express, qui sert aussi l'interface React | port **8686** (le port qui nous est réservé) |

Points importants :

- **Pas de Dockerfile ni de docker-compose.** `linguatalk-app` utilise juste l'image `node:20` et partage
  tout le dossier `~/linguapath` avec la station. Le serveur sert donc directement `~/linguapath/frontend/dist`.
- **Node n'est pas installé sur la station.** On lance donc `npm` dans un conteneur `node:20` temporaire.
- La configuration du backend est dans `~/linguapath/backend/.env` (jamais envoyé sur GitHub) :
  `PORT=8686`, `MONGO_URI` (Mongo local), `AI_PROVIDER=local`, `OLLAMA_URL`, `OLLAMA_MODEL`, `OLLAMA_NUM_THREAD` (nombre de threads CPU du modèle), `JWT_SECRET`, `FRONTEND_URL`.
- La station tourne **sur CPU** (pas de GPU) : environ 38 s par message.

## Mettre à jour l'application (le cas le plus courant)

Dans le terminal SSH de la station :

```bash
cd ~/linguapath && git pull
```

Ensuite, selon ce qui a changé :

**Seulement le backend** (fichiers dans `backend/`) :
```bash
docker restart linguatalk-app
```

**Le frontend** (fichiers dans `frontend/`) : il faut reconstruire l'interface, puis redémarrer.
```bash
cd ~/linguapath/frontend
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e VITE_OFFLINE_MODE=true \
  -v "$PWD":/app -w /app node:20 sh -c "npm ci && npm run build"
docker restart linguatalk-app
```
- `VITE_OFFLINE_MODE=true` est obligatoire : sans lui, le bouton Google et le micro réapparaissent.
- Après la mise à jour, faire **Ctrl+F5** dans le navigateur pour vider le cache.

**Une dépendance du backend a changé** (`backend/package.json`) :
```bash
cd ~/linguapath/backend
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:20 npm install --omit=dev
docker restart linguatalk-app
```

**Les scénarios locaux ont changé** (`backend/data/scenariosLocaux.js`) :
```bash
cd ~/linguapath/backend
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:20 node scripts/ajouterVersionLocale.js
```

Les traductions anglaises (SCRUM-31) sont dans `backend/data/` : un `git pull` + `docker restart` suffit.

## Mises à jour par fichiers (SCRUM-18 / 19)

Le format est décrit dans `docs/FORMAT_MISE_A_JOUR.md`. Sur la station :

**Réglages dans `backend/.env`**
- `MAJ_SECRET=...` : la clé secrète qui vérifie la signature des fichiers. Une longue suite de caractères,
  **la même** que celle utilisée pour fabriquer les fichiers. À générer une fois : `openssl rand -hex 32`.
- `MAJ_USB=/media` : où apparaissent les clés USB (vide = seulement le dossier `maj/arrivee`).
- `MAJ_DOSSIER` (facultatif) : par défaut `~/linguapath/maj`.
- La surveillance démarre toute seule en mode local (`AI_PROVIDER=local`). `MAJ_ACTIF=false` pour la couper.

**Une seule fois** (dépendances `chokidar` et `adm-zip`, puis les `cle` des scénarios et quiz déjà en base) :
```bash
cd ~/linguapath/backend
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:20 npm install --omit=dev
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:20 node scripts/ajouterCles.js
docker restart linguatalk-app
```

**Pour voir les clés USB**, le conteneur doit avoir accès à `/media` : il faut le recréer une fois avec
une ligne de plus (`--mount …`). `rslave` permet de voir une clé branchée APRÈS le démarrage.
```bash
docker rm -f linguatalk-app
docker run -d --name linguatalk-app --restart unless-stopped --network host \
  --user "$(id -u):$(id -g)" -e HOME=/tmp -v ~/linguapath:/app -w /app/backend \
  --mount type=bind,source=/media,target=/media,readonly,bind-propagation=rslave \
  node:20 node index.js
```
Avant, vérifier où la station monte une clé USB : brancher une clé puis `lsblk` (colonne MOUNTPOINTS).
Si rien n'est monté automatiquement (serveur sans bureau), demander à M. Abdelhamid.

**Tester sans clé USB** : déposer un fichier dans `~/linguapath/maj/arrivee/`. Il est traité en quelques secondes.
```bash
docker logs --since 5m linguatalk-app 2>&1 | grep "mise à jour"
cat ~/linguapath/backend/logs/imports.log
ls ~/linguapath/maj/*
```

**Fabriquer un fichier de mise à jour** (de notre côté, avec la même `MAJ_SECRET` dans le `.env`) :
```bash
node scripts/exporterContenu.js ./ma-maj        # le contenu actuel → ./ma-maj/data/
# … modifier ./ma-maj/data/scenarios.json ou quiz.json …
node scripts/creerMiseAJour.js --type contenu --version 1.0.0 --description "…" --dossier ./ma-maj
```

## Vérifier que tout marche

```bash
# Les 3 conteneurs doivent être "Up"
docker ps --filter name=linguatalk

# Les dernières lignes du serveur (erreurs, temps de réponse du modèle)
docker logs linguatalk-app 2>&1 | tail -30

# Le modèle est-il chargé ? (colonne PROCESSOR = CPU sur la station)
docker exec linguatalk-ollama ollama ps
```

Au démarrage, les logs de `linguatalk-app` doivent afficher :
`MongoDB connecté ✅ (127.0.0.1)`, `Server running on port 8686 ✅` et `Mode IA : local`.

Puis ouvrir `http://<adresse-station>:8686` dans le navigateur.

## Changer le mot de passe d'un compte (ex : admin)

```bash
cd ~/linguapath/backend
read -s NOUVEAU_MDP        # tape le nouveau mot de passe (rien ne s'affiche), puis Entrée
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -e NOUVEAU_MDP="$NOUVEAU_MDP" \
  -v "$PWD":/app -w /app node:20 node scripts/changerMotDePasse.js admin@linguapath.com
unset NOUVEAU_MDP
```
Si le compte admin n'existe pas encore, ajouter `--creer-admin` à la fin de la commande `docker run`.

## Règles de la station

- On utilise **seulement le port 8686**. Les ports 8000, 8001, 8002 et 8765 sont pris par d'autres services.
- On n'arrête **jamais** les services `llm-fast`, `llm-coder` et `llm-agent`, et on ne lance pas de test lourd
  pendant qu'ils tournent (`systemctl is-active llm-fast llm-coder llm-agent`). En cas de besoin, on demande à M. Abdelhamid.
- On n'installe rien avec `sudo` : ce n'est pas notre machine.

## Première installation (déjà faite, pour mémoire)

Résumé des étapes du 13 décembre 2026 (SCRUM-13 et SCRUM-16) :

1. `git clone -b offline https://github.com/ElhaddajAya/linguapath.git ~/linguapath`
2. Dépendances du backend : `npm install --omit=dev` dans un conteneur `node:20` (voir plus haut).
3. MongoDB local :
   ```bash
   docker run -d --name linguatalk-mongo --restart unless-stopped \
     -p 127.0.0.1:27017:27017 -v linguatalk-mongo-data:/data/db mongo:7
   ```
4. Copie des scénarios et des quiz depuis Atlas (`mongodump` puis `mongorestore` vers la base `linguatalk`).
5. Création de `backend/.env`, puis `scripts/ajouterVersionLocale.js`.
6. Build du frontend (voir plus haut).
7. Lancement de l'application :
   ```bash
   docker run -d --name linguatalk-app --restart unless-stopped --network host \
     --user "$(id -u):$(id -g)" -e HOME=/tmp -v ~/linguapath:/app -w /app/backend node:20 node index.js
   ```
