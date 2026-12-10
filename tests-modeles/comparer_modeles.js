// ============================================================
// comparer_modeles.js
// Script de comparaison des modèles locaux (Qwen et Gemma 4)
// Il envoie les 80 phrases tests à chaque modèle avec Ollama,
// puis enregistre les corrections et les temps dans un fichier CSV.
//
// Utilisation : node comparer_modeles.js
// (Node.js 18 ou plus, rien à installer)
// ============================================================

const fs = require("fs");

// ------------------------------------------------------------
// 1. Réglages
// ------------------------------------------------------------

// Les modèles qu'on veut comparer (les noms affichés par "ollama list")
const MODELES = ["qwen3.5:4b", "gemma4:e2b"];

// L'adresse de l'API locale d'Ollama
const URL_OLLAMA = "http://localhost:11434/api/generate";

// Le fichier qui contient les 80 phrases tests
const FICHIER_PHRASES = "phrases_tests.json";

// Le fichier où on écrit les résultats (à ouvrir dans Excel)
const FICHIER_RESULTATS = "resultats.csv";

// La consigne donnée au modèle (celle qui a marché pendant nos tests)
const CONSIGNE =
  "You are a language teacher. Correct the grammar of the sentence. " +
  "Keep the same language and the same meaning. " +
  "Reply only with the corrected sentence.";

// ------------------------------------------------------------
// 2. Fonction qui envoie une phrase à un modèle
// ------------------------------------------------------------
async function demanderCorrection(modele, phrase) {
  // On note l'heure de départ pour mesurer le temps de réponse
  const debut = Date.now();

  // On envoie la requête à Ollama
  const reponse = await fetch(URL_OLLAMA, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modele,
      system: CONSIGNE,
      prompt: phrase,
      stream: false, // on attend la réponse complète d'un coup
      think: false, // pas de "réflexion" à voix haute (plus rapide)
      keep_alive: "30m", // le modèle reste en mémoire pendant les tests
      options: { num_predict: 80, temperature: 0 }, // réponse courte et stable
    }),
  });

  // Si Ollama renvoie une erreur, on la signale
  if (!reponse.ok) {
    throw new Error(`Erreur Ollama (${reponse.status}) : ${await reponse.text()}`);
  }

  const donnees = await reponse.json();

  // On calcule le temps en secondes, avec 2 chiffres après la virgule
  const temps = ((Date.now() - debut) / 1000).toFixed(2);

  return { correction: donnees.response.trim(), temps };
}

// ------------------------------------------------------------
// 3. Fonction qui "nettoie" une phrase pour la comparer
//    (on ignore les majuscules, les espaces et la ponctuation finale)
// ------------------------------------------------------------
function nettoyer(texte) {
  return texte
    .toLowerCase()
    .replace(/\s+/g, " ") // plusieurs espaces -> un seul espace
    .replace(/[.!?。！？]+$/u, "") // on enlève le point final
    .trim();
}

// ------------------------------------------------------------
// 4. Fonction qui prépare une valeur pour le fichier CSV
//    (on met des guillemets pour que les virgules ne cassent pas les colonnes)
// ------------------------------------------------------------
function cellule(valeur) {
  return `"${String(valeur).replace(/"/g, '""')}"`;
}

// ------------------------------------------------------------
// 5. Programme principal
// ------------------------------------------------------------
async function main() {
  // On lit les 80 phrases tests
  const phrases = JSON.parse(fs.readFileSync(FICHIER_PHRASES, "utf8"));
  console.log(`${phrases.length} phrases chargées.\n`);

  // La première ligne du CSV : les noms des colonnes
  const lignes = [
    ["modele", "id", "langue", "niveau", "type_erreur", "phrase_fautive",
     "correction_attendue", "correction_modele", "identique", "temps_s"]
      .map(cellule).join(";"),
  ];

  for (const modele of MODELES) {
    console.log(`=== Modèle : ${modele} ===`);

    // On "réchauffe" le modèle : le 1er appel charge le modèle en mémoire
    // et il est très lent, donc on ne le compte pas dans les résultats
    console.log("Chargement du modèle (ça peut prendre une minute)...");
    await demanderCorrection(modele, "Hello.");

    let nbIdentiques = 0;
    let tempsTotal = 0;

    for (const p of phrases) {
      try {
        // On envoie la phrase fautive au modèle
        const { correction, temps } = await demanderCorrection(modele, p.phrase_fautive);

        // On regarde si la correction est exactement celle attendue
        const identique = nettoyer(correction) === nettoyer(p.correction_attendue);
        if (identique) nbIdentiques++;
        tempsTotal += Number(temps);

        // On ajoute une ligne au CSV
        lignes.push(
          [modele, p.id, p.langue, p.niveau, p.type_erreur, p.phrase_fautive,
           p.correction_attendue, correction, identique ? "oui" : "non", temps]
            .map(cellule).join(";")
        );

        // On affiche la progression dans le terminal
        console.log(`${p.id} | ${temps} s | ${identique ? "✔" : "✘"} | ${correction}`);
      } catch (erreur) {
        // Si une phrase pose problème, on la note et on continue avec les autres
        console.log(`${p.id} | ERREUR : ${erreur.message}`);
        lignes.push(
          [modele, p.id, p.langue, p.niveau, p.type_erreur, p.phrase_fautive,
           p.correction_attendue, "ERREUR", "non", ""]
            .map(cellule).join(";")
        );
      }
    }

    // Petit résumé pour ce modèle
    const moyenne = (tempsTotal / phrases.length).toFixed(2);
    console.log(`\nRésumé ${modele} : ${nbIdentiques}/${phrases.length} corrections identiques, ` +
                `temps moyen ${moyenne} s\n`);
  }

  // On écrit le fichier CSV
  // Le "﻿" au début permet à Excel d'afficher correctement l'arabe, le chinois, etc.
  fs.writeFileSync(FICHIER_RESULTATS, "﻿" + lignes.join("\n"), "utf8");
  console.log(`Résultats enregistrés dans ${FICHIER_RESULTATS}`);
}

// On lance le programme
main().catch((erreur) => console.error("Erreur :", erreur.message));
