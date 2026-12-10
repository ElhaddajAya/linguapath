// ============================================================
// noter_resultats.js
// Test 1 : notation de la qualité des corrections
// Il lit resultats.csv (créé par comparer_modeles.js),
// fait noter chaque correction par GPT-4o mini (2 / 1 / 0),
// puis écrit resultats_notes.csv et affiche un score par langue.
//
// Utilisation (dans PowerShell) :
//   $env:OPENAI_API_KEY = "sk-..."      (votre clé, sans la mettre dans le code)
//   node noter_resultats.js
// ============================================================

const fs = require("fs");

// ------------------------------------------------------------
// 1. Réglages
// ------------------------------------------------------------
const FICHIER_ENTREE = "resultats.csv";
const FICHIER_SORTIE = "resultats_notes.csv";
const MODELE_CORRECTEUR = "gpt-4o-mini";
const CLE = process.env.OPENAI_API_KEY;

// Si la clé n'est pas définie, on arrête tout de suite avec un message clair
if (!CLE) {
  console.error('Clé manquante. Tapez d\'abord : $env:OPENAI_API_KEY = "sk-..."');
  process.exit(1);
}

// La consigne donnée au "professeur" GPT-4o mini
const CONSIGNE_NOTATION = `You are a strict language teacher evaluating an automatic grammar corrector.
You receive: the language, a sentence containing one known error, the expected correction, and the corrector's answer.
Give a score:
- 2 = the error is fixed, the answer is grammatically correct, natural, and keeps the original meaning (a different but valid wording is fine).
- 1 = the error is fixed but the answer has a small problem (unnatural, unnecessary changes, wrong politeness level).
- 0 = the error is not fixed, a new error was added, the meaning changed, wrong language, or not a proper sentence.
Reply only in JSON: {"note": 0|1|2, "raison": "short reason in French"}`;

// ------------------------------------------------------------
// 2. Lecture du fichier CSV
//    (séparateur ";" et valeurs entre guillemets, comme dans comparer_modeles.js)
// ------------------------------------------------------------
function lireCSV(texte) {
  texte = texte.replace(/^﻿/, ""); // on enlève le petit caractère spécial du début
  const lignes = [];
  let ligne = [];
  let valeur = "";
  let dansGuillemets = false;

  // On lit le texte caractère par caractère
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (dansGuillemets) {
      if (c === '"' && texte[i + 1] === '"') { valeur += '"'; i++; } // "" = un guillemet dans la valeur
      else if (c === '"') dansGuillemets = false;                    // fin de la valeur
      else valeur += c;
    } else if (c === '"') dansGuillemets = true;                     // début d'une valeur
    else if (c === ";") { ligne.push(valeur); valeur = ""; }         // colonne suivante
    else if (c === "\n") { ligne.push(valeur); lignes.push(ligne); ligne = []; valeur = ""; } // ligne suivante
    else if (c !== "\r") valeur += c;
  }
  if (valeur || ligne.length) { ligne.push(valeur); lignes.push(ligne); }

  // On transforme chaque ligne en objet, avec les noms de colonnes de la 1re ligne
  const entetes = lignes[0];
  return lignes.slice(1).map((l) => Object.fromEntries(entetes.map((e, j) => [e, l[j] ?? ""])));
}

// Prépare une valeur pour le CSV de sortie
function cellule(valeur) {
  return `"${String(valeur).replace(/"/g, '""')}"`;
}

// ------------------------------------------------------------
// 3. Fonction qui demande une note à GPT-4o mini
// ------------------------------------------------------------
async function noter(ligne) {
  const message =
    `Language: ${ligne.langue}\n` +
    `Sentence with error: ${ligne.phrase_fautive}\n` +
    `Expected correction: ${ligne.correction_attendue}\n` +
    `Corrector's answer: ${ligne.correction_modele}`;

  const reponse = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${CLE}` },
    body: JSON.stringify({
      model: MODELE_CORRECTEUR,
      temperature: 0, // toujours la même note pour la même réponse
      response_format: { type: "json_object" }, // on force une réponse en JSON
      messages: [
        { role: "system", content: CONSIGNE_NOTATION },
        { role: "user", content: message },
      ],
    }),
  });

  if (!reponse.ok) throw new Error(`OpenAI (${reponse.status}) : ${await reponse.text()}`);

  const donnees = await reponse.json();
  const resultat = JSON.parse(donnees.choices[0].message.content);
  return { note: Number(resultat.note), raison: resultat.raison || "" };
}

// ------------------------------------------------------------
// 4. Programme principal
// ------------------------------------------------------------
async function main() {
  const lignes = lireCSV(fs.readFileSync(FICHIER_ENTREE, "utf8"));
  console.log(`${lignes.length} réponses à noter.\n`);

  // Ici on garde les notes pour faire le résumé à la fin
  // scores["gemma4:e2b"]["ar"] = [2, 0, 1, ...]
  const scores = {};

  for (const l of lignes) {
    let note, raison;

    if (l.identique === "oui") {
      // Correction identique à celle attendue : pas besoin de payer un appel, c'est 2
      note = 2;
      raison = "identique à la correction attendue";
    } else if (l.correction_modele === "ERREUR") {
      note = 0;
      raison = "le modèle n'a pas répondu";
    } else {
      try {
        ({ note, raison } = await noter(l));
      } catch (erreur) {
        console.log(`${l.modele} | ${l.id} | ERREUR : ${erreur.message}`);
        note = "";
        raison = "erreur pendant la notation";
      }
    }

    l.note = note;
    l.raison = raison;

    // On range la note dans le tableau des scores (si elle existe)
    if (note !== "") {
      scores[l.modele] ??= {};
      scores[l.modele][l.langue] ??= [];
      scores[l.modele][l.langue].push(note);
    }

    console.log(`${l.modele} | ${l.id} | note ${note} | ${raison}`);
  }

  // On écrit le nouveau CSV avec deux colonnes en plus : note et raison
  const colonnes = [...Object.keys(lignes[0]).filter((c) => c !== "note" && c !== "raison"), "note", "raison"];
  const sortie = [colonnes.map(cellule).join(";")];
  for (const l of lignes) sortie.push(colonnes.map((c) => cellule(l[c])).join(";"));
  fs.writeFileSync(FICHIER_SORTIE, "﻿" + sortie.join("\n"), "utf8");

  // ----------------------------------------------------------
  // 5. Résumé : score en % par modèle et par langue
  //    (100 % = toutes les corrections notées 2)
  // ----------------------------------------------------------
  const pourcentage = (notes) =>
    Math.round((notes.reduce((a, b) => a + b, 0) / (notes.length * 2)) * 100) + " %";

  const langues = ["en", "fr", "es", "de", "ar", "zh", "ja", "ko"];
  console.log("\n===== Résumé (score de qualité) =====");
  console.log("modèle".padEnd(14) + langues.map((x) => x.padStart(7)).join("") + "   TOTAL");

  for (const modele of Object.keys(scores)) {
    const toutes = Object.values(scores[modele]).flat();
    const parLangue = langues.map((x) => (scores[modele][x] ? pourcentage(scores[modele][x]) : "-").padStart(7));
    console.log(modele.padEnd(14) + parLangue.join("") + "   " + pourcentage(toutes));
  }

  console.log(`\nDétail enregistré dans ${FICHIER_SORTIE}`);
}

main().catch((erreur) => console.error("Erreur :", erreur.message));
