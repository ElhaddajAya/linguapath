# Exemple de mise à jour : « À la boulangerie » (allemand)

Ce dossier contient le **contenu** d'une mise à jour, pas encore le fichier `.zip`.

- `data/scenarios.json` : 1 nouveau scénario allemand A1-A2, « À la boulangerie » (Frau Huber, Munich).
- `data/quiz.json` : 2 questions A1 sur la boulangerie.

## Fabriquer le .zip (sur la station, dans `~/linguapath/backend`)

Il faut le même `MAJ_SECRET` que dans le `.env` du serveur.

```bash
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v ~/linguapath:/app -w /app/backend node:20 \
  node scripts/creerMiseAJour.js 1.0.0 "Nouveau scénario allemand : à la boulangerie" ../exemples/maj_1.0.0
```

Résultat : `backend/maj_1.0.0.zip`.

## L'installer

```bash
cp maj_1.0.0.zip ~/linguapath/maj/arrivee/
```

Attendre 30 secondes, puis :
- le scénario apparaît dans la liste des scénarios allemands ;
- `ls ~/linguapath/maj/traites` montre le fichier ;
- l'historique dit « scenarios.json : 1 ajouté(s) · quiz.json : 2 ajouté(s) ».

## Petit lexique (pour tester sans parler allemand)

| Allemand | Français |
|---|---|
| Guten Tag! | Bonjour ! |
| Ich möchte zwei Brötchen, bitte. | Je voudrais deux petits pains, s'il vous plaît. |
| Eine Brezel, bitte. | Un bretzel, s'il vous plaît. |
| Was kostet das? | Combien ça coûte ? |
| Sonst noch etwas? | Autre chose ? |
| Nein, danke. Das ist alles. | Non merci, c'est tout. |
| Mit Karte, bitte. | Par carte, s'il vous plaît. |
| Das macht dann 3,70 €. | Ça fait 3,70 €. |
| Auf Wiedersehen! | Au revoir ! |
