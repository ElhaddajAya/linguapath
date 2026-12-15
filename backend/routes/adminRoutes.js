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
// GET  /api/admin/imports          → historique des imports (les plus récents d'abord)
// POST /api/admin/imports/scanner  → bouton de secours : relire le dossier "arrivee" maintenant
const Import = require('../models/Import')
router.get('/imports', async (req, res) =>
{
  try
  {
    const imports = await Import.find().sort({ createdAt: -1 }).limit(100).select('-empreinte -__v')
    res.json({ imports })
  } catch (err)
  {
    res.status(500).json({ message: 'Erreur serveur' })
  }
})
router.post('/imports/scanner', async (req, res) =>
{
  try
  {
    const { scannerArrivee } = require('../services/miseAJour')
    const nombre = await scannerArrivee()
    res.json({ message: `${nombre} fichier(s) trouvé(s) dans le dossier d'arrivée`, nombre })
  } catch (err)
  {
    res.status(500).json({ message: `Lecture du dossier impossible : ${err.message}` })
  }
})

module.exports = router