// Réglages des mises à jour par fichiers (SCRUM-18 / 19)
// Tout se règle dans le .env ; sinon, des valeurs par défaut qui marchent sur la station.

const path = require('path')

// Dossier de travail : ~/linguapath/maj sur la station (le conteneur voit ~/linguapath)
const DOSSIER = process.env.MAJ_DOSSIER || path.join(__dirname, '..', '..', '..', 'maj')

module.exports = {
    // les 5 dossiers du format (voir docs/FORMAT_MISE_A_JOUR.md, partie 6)
    DOSSIERS: {
        arrivee: path.join(DOSSIER, 'arrivee'),
        enCours: path.join(DOSSIER, 'en-cours'),
        traites: path.join(DOSSIER, 'traites'),
        rejetes: path.join(DOSSIER, 'rejetes'),
        sauvegardes: path.join(DOSSIER, 'sauvegardes'),
    },

    // Où apparaissent les clés USB (ex : MAJ_USB=/media). Plusieurs dossiers : séparés par des virgules.
    // Vide = pas de surveillance USB (seulement le dossier "arrivee").
    DOSSIERS_USB: (process.env.MAJ_USB || '').split(',').map(d => d.trim()).filter(Boolean),

    // Clé secrète partagée entre nous et les serveurs (signature du manifest)
    SECRET: process.env.MAJ_SECRET || '',

    // Fichier de log texte
    FICHIER_LOG: path.join(__dirname, '..', '..', 'logs', 'imports.log'),

    // Le seul format de manifest que ce serveur sait lire
    FORMATS_CONNUS: [1],
    TYPES_CONNUS: ['contenu'],          // 'apprentissages' arrivera au Sprint 13

    // Nom des fichiers acceptés : linguatalk-maj_<type>_<version>_<AAAAMMJJ>.zip
    MOTIF_NOM: /^linguatalk-maj_[a-z]+_\d+\.\d+\.\d+_\d{8}\.zip$/,
}
