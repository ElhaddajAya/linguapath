// Historique des imports de mises à jour (SCRUM-19)
// Une ligne par fichier traité : la page admin (SCRUM-20) l'affiche avec GET /api/admin/imports

const mongoose = require('mongoose')

const ImportSchema = new mongoose.Schema({
    fichier: { type: String, required: true },        // nom du .zip
    empreinte: { type: String, default: '' },          // sha256 du .zip (pour ne pas retraiter le même fichier)
    type: { type: String, default: '' },               // 'contenu' (plus tard 'apprentissages')
    version: { type: String, default: '' },            // ex : '1.2.0'
    description: { type: String, default: '' },        // texte du manifest

    // en_cours → applique | rejete | annule (erreur pendant l'application, sauvegarde remise)
    statut: { type: String, enum: ['en_cours', 'applique', 'rejete', 'annule'], default: 'en_cours' },
    code: { type: String, default: null },              // code de rejet, ex : 'FICHIER_ABIME'
    message: { type: String, default: '' },             // résumé lisible pour l'admin
    source: { type: String, enum: ['usb', 'dossier', 'admin'], default: 'dossier' },
    sauvegarde: { type: String, default: '' },          // dossier de la sauvegarde faite avant d'appliquer

    debut: { type: Date, default: Date.now },
    fin: { type: Date, default: null },
}, { timestamps: true })

module.exports = mongoose.model('Import', ImportSchema)
