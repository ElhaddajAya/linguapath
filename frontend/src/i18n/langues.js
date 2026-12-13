// src/i18n/langues.js  (SCRUM-31)
// Tout ce qui concerne les LANGUES À APPRENDRE, au même endroit :
//   - le drapeau de chaque langue
//   - le nom de la langue en français et en anglais (ex : "Anglais" / "English")
//   - la liste des langues qu'on peut proposer à l'apprenant
//
// Dans la base de données, les langues restent écrites en français ("Anglais", "Espagnol"...).
// On traduit seulement à l'AFFICHAGE, avec nomLangue().

import { OFFLINE_MODE } from "../config";

// Toutes les langues de LinguaTalk (version en ligne)
export const TOUTES_LES_LANGUES = [
  "Anglais",
  "Espagnol",
  "Français",
  "Allemand",
  "Coréen",
  "Japonais",
  "Chinois",
  "Arabe",
];

// Version hors ligne : seulement les 4 langues que Gemma 4 E2B corrige bien
// (l'arabe, le chinois, le japonais et le coréen restent dans la version en ligne)
export const LANGUES_HORS_LIGNE = ["Anglais", "Espagnol", "Français", "Allemand"];

// Drapeau de chaque langue
export const LANGUE_EMOJI = {
  Anglais: "🇬🇧",
  Espagnol: "🇪🇸",
  Français: "🇫🇷",
  Allemand: "🇩🇪",
  Coréen: "🇰🇷",
  Japonais: "🇯🇵",
  Chinois: "🇨🇳",
  Arabe: "🇸🇦",
};

// Nom de chaque langue dans les 2 langues de l'interface
const NOMS_LANGUES = {
  Anglais: { fr: "Anglais", en: "English" },
  Espagnol: { fr: "Espagnol", en: "Spanish" },
  Français: { fr: "Français", en: "French" },
  Allemand: { fr: "Allemand", en: "German" },
  Coréen: { fr: "Coréen", en: "Korean" },
  Japonais: { fr: "Japonais", en: "Japanese" },
  Chinois: { fr: "Chinois", en: "Chinese" },
  Arabe: { fr: "Arabe", en: "Arabic" },
};

// La langue de l'interface, vue comme une langue à apprendre
// (interface 'fr' → "Français", interface 'en' → "Anglais")
const LANGUE_DE_L_INTERFACE = { fr: "Français", en: "Anglais" };

// "Anglais" + interface 'en' → "English"   (si on ne connaît pas la langue, on la laisse telle quelle)
export function nomLangue(langue, langueInterface)
{
  return NOMS_LANGUES[langue]?.[langueInterface] || langue;
}

// Les langues qu'on peut proposer à l'apprenant :
//   - hors ligne : seulement les 4 langues du mode hors ligne
//   - jamais la langue de l'interface (on ne peut pas apprendre la langue qu'on parle déjà)
export function languesAApprendre(langueInterface)
{
  const liste = OFFLINE_MODE ? LANGUES_HORS_LIGNE : TOUTES_LES_LANGUES;
  return liste.filter((l) => l !== LANGUE_DE_L_INTERFACE[langueInterface]);
}

// Choisir la version anglaise d'un texte si elle existe, sinon le français
// ex : texteSelonLangue(scenario.titre, scenario.titreEn, 'en')
// → tant que la traduction n'est pas dans la base, on affiche le français (rien ne casse)
export function texteSelonLangue(texteFr, texteEn, langueInterface)
{
  return langueInterface === "en" && texteEn ? texteEn : texteFr;
}