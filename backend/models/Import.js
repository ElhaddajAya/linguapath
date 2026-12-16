// Historique des mises à jour (SCRUM-19)
// Une ligne par fichier traité. La page admin (SCRUM-20) l'affiche avec GET /api/admin/imports

const mongoose = require('mongoose')

const ImportSchema = new mongoose.Schema({
    fichier: { type: String, required: true },   // nom du .zip
    version: { type: String, default: '' },      // ex : "1.0.0"
    description: { type: String, default: '' },  // texte du manifest
    // applique = installé · rejete = refusé à la vérification · annule = erreur pendant l'installation, base remise comme avant
    statut: { type: String, enum: ['applique', 'rejete', 'annule'], required: true },
    message: { type: String, default: '' },      // ce qui s'est passé, en clair
}, { timestamps: true }) // createdAt = date du traitement

module.exports = mongoose.model('Import', ImportSchema)
