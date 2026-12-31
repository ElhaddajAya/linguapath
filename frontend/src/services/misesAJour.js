// src/services/misesAJour.js  (SCRUM-20)
// Accès aux données de la page "Mises à jour" de l'admin :
//   - l'historique des imports et des exports
//   - les boutons de secours : importer un fichier .zip à la main, exporter maintenant
//
// ── MODE EXEMPLE ────────────────────────────────────────────────
// Le backend (import automatique SCRUM-18/19, exports SCRUM-21) n'existe pas encore.
// Tant que MODE_EXEMPLE = true, la page affiche des données d'exemple.
// Quand Aya aura fait les routes ci-dessous → mettre MODE_EXEMPLE = false, et c'est tout.
//
// ── CONTRAT DE L'API (à respecter côté backend) ─────────────────
// GET  /api/admin/mises-a-jour/historique
//      → { operations: [ Operation, ... ] }   (de la plus récente à la plus ancienne)
// POST /api/admin/mises-a-jour/import        (multipart/form-data, champ "fichier" = le .zip)
//      → { operation: Operation }
// POST /api/admin/mises-a-jour/export
//      → { operation: Operation }
// GET  /api/admin/mises-a-jour/export/:fichier
//      → le fichier .zip de l'export (pour le mettre sur la clé USB)
//
// Operation = {
//   id:        "op_123",                          identifiant unique
//   type:      "import" | "export",
//   source:    "auto" | "usb" | "manuel",          automatique / clé USB / bouton de secours
//   fichier:   "maj-2026-12-10-v3.zip",            nom du fichier .zip
//   version:   "3",                                version écrite dans manifest.json (si connue)
//   date:      "2026-12-10T09:15:00Z",             date ISO
//   statut:    "reussi" | "rejete",                "rejete" = fichier rangé dans "rejetés"
//   nbElements: 42,                                éléments ajoutés / mis à jour / exportés
//   message:   "Empreinte invalide pour data/quiz.json"   (surtout utile si rejeté)
// }

import api from "./api";

// false = vraies données (import, historique et export faits par Aya).
export const MODE_EXEMPLE = false;

// ── Données d'exemple (seulement pour MODE_EXEMPLE) ──
const EXEMPLES = [
  {
    id: "op_6",
    type: "export",
    source: "auto",
    fichier: "export-2026-12-14-classe-A.zip",
    version: "",
    date: "2026-12-14T17:00:00Z",
    statut: "reussi",
    nbElements: 128,
    message: "Apprentissages anonymisés de la semaine",
  },
  {
    id: "op_5",
    type: "import",
    source: "usb",
    fichier: "maj-2026-12-12-v4.zip",
    version: "4",
    date: "2026-12-12T08:42:00Z",
    statut: "rejete",
    nbElements: 0,
    message: "Empreinte invalide pour data/quiz.json : fichier rangé dans « rejetés », rien n'a été modifié.",
  },
  {
    id: "op_4",
    type: "import",
    source: "usb",
    fichier: "maj-2026-12-10-v3.zip",
    version: "3",
    date: "2026-12-10T09:15:00Z",
    statut: "reussi",
    nbElements: 42,
    message: "12 scénarios et 30 questions ajoutés ou mis à jour",
  },
  {
    id: "op_3",
    type: "export",
    source: "manuel",
    fichier: "export-2026-12-07-classe-A.zip",
    version: "",
    date: "2026-12-07T16:30:00Z",
    statut: "reussi",
    nbElements: 96,
    message: "Export de secours lancé depuis l'espace admin",
  },
  {
    id: "op_2",
    type: "import",
    source: "auto",
    fichier: "maj-2026-12-03-v2.zip",
    version: "2",
    date: "2026-12-03T10:05:00Z",
    statut: "reussi",
    nbElements: 18,
    message: "Nouveau modèle de prompts pour le chat",
  },
];

// Petite pause pour imiter le temps de réponse du serveur en mode exemple
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Historique des imports / exports ──
export async function chargerHistorique()
{
  if (MODE_EXEMPLE)
  {
    await attendre(400);
    return [...EXEMPLES];
  }
  const res = await api.get("/admin/mises-a-jour/historique");
  return res.data.operations || [];
}

// ── Bouton de secours : importer un fichier .zip à la main ──
export async function importerFichier(fichier)
{
  if (MODE_EXEMPLE)
  {
    await attendre(1200);
    return {
      id: `op_${Date.now()}`,
      type: "import",
      source: "manuel",
      fichier: fichier.name,
      version: "",
      date: new Date().toISOString(),
      statut: "reussi",
      nbElements: 0,
      message: "Mode exemple : le fichier n'a pas vraiment été importé.",
    };
  }
  // Le fichier est envoyé comme un formulaire (multipart), dans le champ "fichier"
  const donnees = new FormData();
  donnees.append("fichier", fichier);
  const res = await api.post("/admin/mises-a-jour/import", donnees);
  return res.data.operation;
}

// ── Bouton de secours : exporter maintenant ──
export async function exporterMaintenant()
{
  if (MODE_EXEMPLE)
  {
    await attendre(1200);
    const jour = new Date().toISOString().slice(0, 10);
    return {
      id: `op_${Date.now()}`,
      type: "export",
      source: "manuel",
      fichier: `export-${jour}.zip`,
      version: "",
      date: new Date().toISOString(),
      statut: "reussi",
      nbElements: 0,
      message: "Mode exemple : aucun fichier n'a vraiment été créé.",
    };
  }
  const res = await api.post("/admin/mises-a-jour/export");
  return res.data.operation;
}
// ── Télécharger un fichier d'export (pour le copier sur la clé USB) ──
// La route demande d'être connecté (token) : un simple lien <a href> ne marcherait pas,
// car le navigateur n'enverrait pas le token. Je passe donc par axios (api),
// je reçois le fichier en "blob", puis je déclenche le téléchargement moi-même.
export async function telechargerExport(nomFichier)
{
  if (MODE_EXEMPLE)
  {
    throw new Error("Mode exemple : aucun vrai fichier à télécharger.");
  }

  // responseType "blob" = je reçois le fichier brut (pas du JSON)
  const res = await api.get(
    `/admin/mises-a-jour/export/${encodeURIComponent(nomFichier)}`,
    { responseType: "blob" },
  );

  // Je crée une adresse temporaire pour ce fichier, puis un lien invisible que je "clique"
  const url = URL.createObjectURL(res.data);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nomFichier; // le nom du fichier enregistré sur le PC
  document.body.appendChild(lien);
  lien.click();

  // Je nettoie : j'enlève le lien et je libère la mémoire
  lien.remove();
  URL.revokeObjectURL(url);
}