# ============================================================
# test3_charge.py
# Test 3 : plusieurs apprenants en même temps + une longue réponse
#
# À lancer directement SUR LA STATION (là où tourne Ollama) :
#   python3 test3_charge.py
#
# Rien à installer : le script utilise seulement Python de base.
# ============================================================

import json
import time
import threading
import statistics
import urllib.request
import csv

# ------------------------------------------------------------
# 1. Réglages
# ------------------------------------------------------------
URL_OLLAMA = "http://localhost:11434/api/chat"
MODELE = "gemma4:e2b"

# Nombre d'apprenants qui envoient un message EN MÊME TEMPS
NIVEAUX_DE_CHARGE = [1, 3, 5, 10]

FICHIER_RESULTATS = "resultats_test3.csv"

# Un prompt de taille "réaliste" : un personnage + quelques règles,
# à peu près la taille visée pour le prompt raccourci
PROMPT_SYSTEME = """You are Marie, a baker in Lyon. You are talking with a language learner (level A2) in French.
Rules:
1. If the learner's message has a real grammar or spelling mistake, start with one short line:
   "💡 Correction : <wrong> → <right> — <short reason in French>".
   If there is no mistake, write no correction at all.
2. Then answer as Marie, in French only, in 1 or 2 short sentences, and ask one simple question.
3. Use simple words for level A2. Never repeat the learner's message.
4. Stay in your role: you work in a bakery and you sell bread and pastries."""

# Des messages d'apprenants différents (un par apprenant simulé)
MESSAGES = [
    "Bonjour, je voudrais deux croissant.",
    "Vous avez du pain complet ?",
    "Combien coûte la baguette ?",
    "Je veux une tarte au pomme.",
    "C'est pour l'anniversaire de mon fils.",
    "Il a dix ans et il aime le chocolat.",
    "Vous ouvrez à quelle heure demain ?",
    "Je prends aussi trois pain au chocolat.",
    "Je peux payer par carte ?",
    "Merci, bonne journée !",
]

# La consigne pour la longue réponse (un petit quiz)
PROMPT_QUIZ = (
    "Create a short quiz of 5 multiple-choice questions to practise French at level A2 "
    "(topic: shopping at the bakery). For each question give 3 choices and the right answer. "
    "Reply only in JSON: [{\"question\":\"...\",\"choix\":[\"...\",\"...\",\"...\"],\"reponse\":\"...\"}]"
)


# ------------------------------------------------------------
# 2. Fonction qui envoie UNE demande à Ollama et mesure le temps
# ------------------------------------------------------------
def envoyer(messages, longueur_max):
    corps = json.dumps({
        "model": MODELE,
        "messages": messages,
        "stream": False,
        "think": False,          # pas de "réflexion" à voix haute
        "keep_alive": "30m",     # le modèle reste en mémoire
        "options": {"num_predict": longueur_max, "num_ctx": 4096},
    }).encode("utf-8")

    requete = urllib.request.Request(URL_OLLAMA, data=corps, headers={"Content-Type": "application/json"})
    debut = time.time()
    with urllib.request.urlopen(requete, timeout=600) as reponse:
        donnees = json.loads(reponse.read().decode("utf-8"))
    duree = time.time() - debut

    return duree, donnees["message"]["content"], donnees.get("eval_count", 0)


# ------------------------------------------------------------
# 3. Simuler N apprenants qui envoient un message en même temps
# ------------------------------------------------------------
def tester_charge(nb_apprenants):
    resultats = [None] * nb_apprenants

    def un_apprenant(i):
        message = MESSAGES[i % len(MESSAGES)]
        try:
            duree, texte, _ = envoyer(
                [{"role": "system", "content": PROMPT_SYSTEME}, {"role": "user", "content": message}],
                longueur_max=120,
            )
            resultats[i] = (duree, texte)
        except Exception as erreur:
            resultats[i] = (None, f"ERREUR : {erreur}")

    # On lance tous les "apprenants" en même temps (un fil d'exécution chacun)
    fils = [threading.Thread(target=un_apprenant, args=(i,)) for i in range(nb_apprenants)]
    debut = time.time()
    for f in fils:
        f.start()
    for f in fils:
        f.join()
    duree_totale = time.time() - debut

    return resultats, duree_totale


# ------------------------------------------------------------
# 4. Programme principal
# ------------------------------------------------------------
def main():
    lignes_csv = []

    print("Chargement du modèle (ça peut prendre une minute)...")
    envoyer([{"role": "user", "content": "Hello"}], longueur_max=5)  # échauffement, non compté

    print("\n===== Plusieurs apprenants en même temps =====")
    print("apprenants | attente moyenne | attente la plus longue | erreurs")

    for n in NIVEAUX_DE_CHARGE:
        resultats, duree_totale = tester_charge(n)
        temps = [r[0] for r in resultats if r[0] is not None]
        nb_erreurs = sum(1 for r in resultats if r[0] is None)

        moyenne = statistics.mean(temps) if temps else 0
        maximum = max(temps) if temps else 0
        print(f"{n:>10} | {moyenne:>12.1f} s | {maximum:>19.1f} s | {nb_erreurs}")

        for i, (duree, texte) in enumerate(resultats):
            lignes_csv.append(["charge", n, i + 1, f"{duree:.1f}" if duree else "", texte.replace("\n", " ")])

        time.sleep(3)  # petite pause entre deux niveaux

    print("\n===== Longue réponse (quiz de 5 questions) =====")
    duree, texte, nb_tokens = envoyer([{"role": "user", "content": PROMPT_QUIZ}], longueur_max=1000)
    print(f"Temps : {duree:.1f} s pour environ {nb_tokens} tokens générés")
    lignes_csv.append(["quiz", 1, 1, f"{duree:.1f}", texte.replace("\n", " ")])

    # On écrit tous les détails dans un fichier CSV
    with open(FICHIER_RESULTATS, "w", newline="", encoding="utf-8-sig") as f:
        ecrivain = csv.writer(f, delimiter=";")
        ecrivain.writerow(["test", "apprenants", "numero", "temps_s", "reponse"])
        ecrivain.writerows(lignes_csv)

    print(f"\nDétail enregistré dans {FICHIER_RESULTATS}")


if __name__ == "__main__":
    main()
