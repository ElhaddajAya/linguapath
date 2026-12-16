# Exemples de mises à jour

Trois exemples, à essayer **dans l'ordre**. Chacun montre un cas différent.

| Dossier | Ce qu'il contient | Résultat attendu |
|---|---|---|
| `maj_1.0.0` | 1 nouveau scénario allemand « À la boulangerie » + 2 questions de quiz | ✅ installé : 1 scénario ajouté, 2 questions ajoutées |
| `maj_1.1.0` | La même boulangerie avec une description changée (« … et un café ») + la 2e question avec `"actif": false` | ✅ installé : 1 scénario modifié, 1 question cachée |
| `maj_1.2.0_erreur` | Un scénario « Au supermarché » **sans `systemPrompt`** (oubli volontaire) | ❌ rejeté : « il manque systemPrompt », la base ne bouge pas |

## Fabriquer et déposer (sur la station, dans `~/linguapath/backend`)

Fabriquer le colis (remplacer la version et le dossier pour chaque exemple) :

```bash
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v ~/linguapath:/app -w /app/backend node:20 \
  node scripts/creerMiseAJour.js 1.0.0 "Nouveau scénario : à la boulangerie" ../exemples/maj_1.0.0
cp maj_1.0.0.zip ~/linguapath/maj/arrivee/
```

Attendre environ 40 secondes, puis regarder le résultat :

```bash
docker logs --since 2m linguatalk-app 2>&1 | grep "mise à jour"
ls ~/linguapath/maj/traites ~/linguapath/maj/rejetes
```

## Petit lexique (pour tester la conversation sans parler allemand)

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
