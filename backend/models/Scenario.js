// Un scénario = une situation de conversation que l'utilisateur va pratiquer
// Ex: "Commander au restaurant", "Se presenter", "Demander son chemin"
// Chaque scénario est lié à une langue et un niveau min/max.

const mongoose = require('mongoose')

const ScenarioSchema = new mongoose.Schema({

    // Titre affiché à l'utilisateur
    titre: {
        type: String,
        required: true,
        trim: true,
    },

    // Thème / catégorie — ex: "Voyage", "Travail", "Quotidien"
    theme: {
        type: String,
        required: true,
        trim: true,
    },

    // Description courte — ce que l'utilisateur va faire
    description: {
        type: String,
        required: true,
    },

    // La langue de ce scénario
    langue: {
        type: String,
        required: true,
    },

    // Niveau minimum requis pour accéder à ce scénario
    niveauMin: {
        type: String,
        enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
        default: 'A1',
    },

    // Niveau maximum — pour ne pas proposer du A1 à un C2
    niveauMax: {
        type: String,
        enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
        default: 'C2',
    },

    // System prompt envoyé à Gemini — définit le rôle que joue l'IA
    // Ex: "Tu es un serveur dans un restaurant parisien. Tu parles uniquement français..."
    systemPrompt: {
        type: String,
        required: true,
    },

    // ── Version anglaise (SCRUM-31) : vide = on prend data/traductionsEn.js ──
    // ── Identifiant stable pour les mises à jour par fichiers (SCRUM-17/18) ──
    // ex : "espagnol-commander-au-restaurant" — ne change jamais, même si le titre change
    cle: { type: String, unique: true, sparse: true },
    // false = désactivé par une mise à jour (caché aux apprenants, mais pas supprimé)
    actif: { type: Boolean, default: true },

    titreEn: { type: String, default: '' },
    descriptionEn: { type: String, default: '' },

    // ── Version pour le modèle local (mode hors ligne) ──
    // Prompt court, sans phrases d'exemple que le petit modèle recopierait
    promptLocal: {
        type: String,
        default: '',
    },

    // Étapes de la scène, dans l'ordre (ex : saluer → destination → heure → prix → au revoir)
    etapes: {
        type: [String],
        default: [],
    },

    // false = scénario caché en mode local (ex : débats B2-C2, trop longs pour un petit modèle)
    horsLigne: {
        type: Boolean,
        default: true,
    },

    // Emoji représentant le scénario — pour l'UI
    emoji: {
        type: String,
        default: '💬',
    },

}, { timestamps: true })

module.exports = mongoose.model('Scenario', ScenarioSchema)