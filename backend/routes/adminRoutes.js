const express = require('express')
const router = express.Router()
const { protect, adminOnly } = require('../middleware/authMiddleware')
const {
  getAllUsers,
  toggleUserStatus,
  resetUserPassword,
  getAllScenariosAdmin,
  createScenario,
  updateScenario,
  deleteScenario,
} = require('../controllers/adminController')

// Toutes les routes admin nécessitent d'être connecté ET admin
router.use(protect, adminOnly)

// ── Gestion des utilisateurs ──────────────────────────────
// GET  /api/admin/users          → liste tous les utilisateurs
// PATCH /api/admin/users/:id/toggle → activer / désactiver un compte
// PATCH /api/admin/users/:id/reset-password → nouveau mot de passe temporaire (version hors ligne)
router.get('/users', getAllUsers)
router.patch('/users/:id/toggle', toggleUserStatus)
router.patch('/users/:id/reset-password', resetUserPassword)

// ── Gestion des scénarios ─────────────────────────────────
// GET    /api/admin/scenarios        → tous les scénarios (sans filtre)
// POST   /api/admin/scenarios        → créer un scénario
// PUT    /api/admin/scenarios/:id    → modifier un scénario
// DELETE /api/admin/scenarios/:id    → supprimer un scénario
router.get('/scenarios', getAllScenariosAdmin)
router.post('/scenarios', createScenario)
router.put('/scenarios/:id', updateScenario)
router.delete('/scenarios/:id', deleteScenario)

// ── Mises à jour par fichiers (SCRUM-18 / 19 / 20) ────────
// Les routes suivent le format attendu par la page admin de Malak (frontend/src/services/misesAJour.js)
// GET  /api/admin/mises-a-jour/historique → { operations: [...] } (les plus récentes d'abord)
// POST /api/admin/mises-a-jour/import     → bouton de secours : envoyer un .zip (champ "fichier")
// POST /api/admin/mises-a-jour/export     → bouton « Exporter maintenant » : fabrique le fichier des apprentissages (SCRUM-21)
// GET  /api/admin/mises-a-jour/export/:fichier → télécharger un fichier d'export (pour le mettre sur la clé USB)
const multer = require('multer')
const Import = require('../models/Import')
const { importerManuellement } = require('../services/miseAJour')
const { exporterApprentissages, EXPORTS } = require('../services/partageApprentissages')
const path = require('path')

// multer lit le fichier envoyé par le formulaire et le garde en mémoire (max 50 Mo)
const envoi = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } })

// Une ligne de la collection "imports" → une "opération" pour la page admin
function enOperation(ligne)
{
    return {
        id: String(ligne._id),
        type: ligne.type || 'import',
        source: ligne.source || 'auto',
        fichier: ligne.fichier,
        version: ligne.version || '',
        date: ligne.createdAt,
        // "reussi" (vert), "vide" (gris : export sans nouvelle phrase, pas une erreur), "rejete" (rouge, aussi pour "annule")
        statut: ligne.statut === 'applique' ? 'reussi' : ligne.statut === 'vide' ? 'vide' : 'rejete',
        nbElements: ligne.nbElements || 0,
        message: ligne.message,
    }
}

router.get('/mises-a-jour/historique', async (req, res) =>
{
    try
    {
        const lignes = await Import.find().sort({ createdAt: -1 }).limit(100)
        res.json({ operations: lignes.map(enOperation) })
    } catch (err)
    {
        res.status(500).json({ message: 'Erreur serveur' })
    }
})

router.post('/mises-a-jour/import', envoi.single('fichier'), async (req, res) =>
{
    if (!req.file) return res.status(400).json({ message: 'Aucun fichier reçu' })
    try
    {
        const ligne = await importerManuellement(req.file.originalname, req.file.buffer)
        res.json({ operation: enOperation(ligne) })
    } catch (err)
    {
        res.status(400).json({ message: err.message })
    }
})

router.post('/mises-a-jour/export', async (req, res) =>
{
    try
    {
        const ligne = await exporterApprentissages('manuel')
        res.json({ operation: enOperation(ligne) })
    } catch (err)
    {
        res.status(400).json({ message: err.message })
    }
})

router.get('/mises-a-jour/export/:fichier', (req, res) =>
{
    // path.basename : on refuse tout chemin du genre "../../.env"
    const nom = path.basename(req.params.fichier)
    if (!nom.startsWith('apprentissages_') || !nom.endsWith('.zip')) return res.status(400).json({ message: 'Fichier invalide' })
    res.download(path.join(EXPORTS, nom), nom, err => { if (err && !res.headersSent) res.status(404).json({ message: 'Fichier introuvable' }) })
})

module.exports = router