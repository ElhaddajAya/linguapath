# Tests des modèles locaux (version hors ligne)

Scripts utilisés pour choisir le modèle local et mesurer ses performances.

| Fichier | Ce qu'il fait |
|---|---|
| `phrases_tests.json` | 80 phrases avec une faute connue (10 par langue, A1 à B2) |
| `comparer_modeles.js` | Test 1 : envoie les 80 phrases aux modèles et écrit `resultats.csv` |
| `noter_resultats.js` | Test 1 : fait noter chaque correction (2 / 1 / 0) par GPT-4o mini |
| `test2_conversations.js` | Test 2 : 16 vraies conversations avec le contrôleur de chat du backend |
| `test3_charge.py` | Test 3 : 1, 3, 5 puis 10 apprenants en même temps + un quiz |

## Lancer

```bash
# Test 1
node comparer_modeles.js
OPENAI_API_KEY=sk-... node noter_resultats.js

# Test 2 (BACKEND_PATH = le dossier backend du projet)
BACKEND_PATH=../backend node test2_conversations.js

# Test 3 (sur le serveur où tourne Ollama)
python3 test3_charge.py
```

Il faut qu'Ollama tourne avec le modèle `gemma4:e2b`. Ne jamais mettre de clé API dans ces fichiers.
