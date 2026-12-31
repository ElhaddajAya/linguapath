// Historique des mises à jour (SCRUM-19) et des exports d'apprentissages (SCRUM-21)
// Une ligne par fichier traité. La page admin (SCRUM-20) l'affiche avec GET /api/admin/imports

const mongoose = require('mongoose')

const ImportSchema = new mongoose.Schema({
    // import = mise à jour reçue · export = apprentissages envoyés (SCRUM-21)
    type: { type: String, enum: ['import', 'export'], default: 'import' },
    fichier: { type: String, required: true },   // nom du .zip
    version: { type: String, default: '' },      // ex : "1.0.0"
    description: { type: String, default: '' },  // texte du manifest
    // applique = installé · rejete = refusé à la vérification · annule = erreur pendant l'installation, base remise comme avant
    statut: { type: String, enum: ['applique', 'rejete', 'annule', 'vide'], required: true },
    message: { type: String, default: '' },      // ce qui s'est passé, en clair
    nbElements: { type: Number, default: 0 },    // nombre d'éléments ajoutés + modifiés + cachés
    // auto = déposé dans maj/arrivee · manuel = envoyé avec le bouton de la page admin
    source: { type: String, enum: ['auto', 'manuel'], default: 'auto' },
}, { timestamps: true }) // createdAt = date du traitement

module.exports = mongoose.model('Import', ImportSchema)
