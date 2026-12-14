const crypto = require('crypto')
const User = require('../models/User')
const Scenario = require('../models/Scenario')

// ─────────────────────────────────────────────────────────────
//  GESTION DES UTILISATEURS
// ─────────────────────────────────────────────────────────────

/**
 * GET /api/admin/users
 * Retourne tous les utilisateurs (sans leur mot de passe) - pas le user admin lui-meme
 */
const getAllUsers = async (req, res) =>
{
  try
  {
    const users = await User.find({ _id: { $ne: req.user._id } })
      .select('-password')
      .sort({ createdAt: -1 })

    res.json({ users })
  } catch (err)
  {
    console.error('getAllUsers :', err.message)
    res.status(500).json({ message: 'Erreur serveur.' })
  }
}

/**
 * PATCH /api/admin/users/:id/toggle
 * Active ou désactive un compte utilisateur.
 * Ajoute isActive: false au user si pas encore défini (valeur par défaut true).
 */
const toggleUserStatus = async (req, res) =>
{
  try
  {
    const user = await User.findById(req.params.id).select('-password')

    if (!user)
    {
      return res.status(404).json({ message: 'Utilisateur introuvable.' })
    }

    // Empêcher l'admin de se désactiver lui-même
    if (user._id.toString() === req.user._id.toString())
    {
      return res.status(400).json({ message: 'Vous ne pouvez pas désactiver votre propre compte.' })
    }

    // Toggle : si isActive n'existe pas encore → considéré comme true → on passe à false
    user.isActive = user.isActive === false ? true : false
    await user.save()

    res.json({
      message: `Compte ${user.isActive ? 'activé' : 'désactivé'} avec succès.`,
      user,
    })
  } catch (err)
  {
    console.error('toggleUserStatus :', err.message)
    res.status(500).json({ message: 'Erreur serveur.' })
  }
}

/**
 * PATCH /api/admin/users/:id/reset-password
 * Le professeur réinitialise le mot de passe d'un apprenant (surtout pour la version hors ligne,
 * où "Mot de passe oublié" ne peut pas envoyer d'email).
 * → crée un mot de passe temporaire, l'affiche UNE fois au professeur,
 *   qui le donne à l'apprenant. L'apprenant le change ensuite dans son profil.
 */
// Mot de passe temporaire facile à lire et à dicter :
// 8 caractères, sans les lettres/chiffres qu'on confond (0/o, 1/l/i)
const genererMotDePasseTemporaire = () =>
{
  const caracteres = 'abcdefghjkmnpqrstuvwxyz23456789'
  const octets = crypto.randomBytes(8)
  return Array.from(octets, (o) => caracteres[o % caracteres.length]).join('')
}

const resetUserPassword = async (req, res) =>
{
  try
  {
    const user = await User.findById(req.params.id)

    if (!user)
    {
      return res.status(404).json({ message: 'Utilisateur introuvable.' })
    }

    // Pas sur son propre compte, ni sur un autre admin (il a son propre profil pour ça)
    if (user._id.toString() === req.user._id.toString() || user.role === 'admin')
    {
      return res.status(400).json({ message: 'Impossible de réinitialiser le mot de passe de ce compte.' })
    }

    const motDePasseTemporaire = genererMotDePasseTemporaire()
    user.password = motDePasseTemporaire // haché automatiquement par le modèle (pre save)
    user.isEmailVerified = true           // le compte peut se connecter tout de suite
    user.resetPasswordToken = null
    user.resetPasswordExpires = null
    await user.save()

    res.json({
      message: `Mot de passe de ${user.nom} réinitialisé.`,
      motDePasseTemporaire,
    })
  } catch (err)
  {
    console.error('resetUserPassword :', err.message)
    res.status(500).json({ message: 'Erreur serveur.' })
  }
}

// ─────────────────────────────────────────────────────────────
//  GESTION DES SCÉNARIOS
// ─────────────────────────────────────────────────────────────

/**
 * GET /api/admin/scenarios
 * Retourne tous les scénarios sans filtre de niveau
 */
const getAllScenariosAdmin = async (req, res) =>
{
  try
  {
    const scenarios = await Scenario.find({}).sort({ createdAt: -1 })
    res.json({ scenarios })
  } catch (err)
  {
    console.error('getAllScenariosAdmin :', err.message)
    res.status(500).json({ message: 'Erreur serveur.' })
  }
}

/**
 * POST /api/admin/scenarios
 * Crée un nouveau scénario
 * Body: { title, theme, description, langue, minLevel, maxLevel, emoji, systemPrompt }
 * Note: le frontend envoie title/minLevel/maxLevel — on mappe vers les noms du modèle (titre/niveauMin/niveauMax)
 */
const createScenario = async (req, res) =>
{
  try
  {
    const { title, theme, description, langue, minLevel, maxLevel, emoji, systemPrompt } = req.body

    if (!title || !theme || !description || !langue || !minLevel || !maxLevel || !systemPrompt)
    {
      return res.status(400).json({ message: 'Tous les champs obligatoires doivent être remplis.' })
    }

    const scenario = await Scenario.create({
      titre: title,
      theme,
      description,
      langue,
      niveauMin: minLevel,
      niveauMax: maxLevel,
      systemPrompt,
      emoji: emoji || '💬',
    })

    res.status(201).json({ message: 'Scénario créé avec succès.', scenario })
  } catch (err)
  {
    console.error('createScenario :', err.message)
    res.status(500).json({ message: 'Erreur serveur.' })
  }
}

/**
 * PUT /api/admin/scenarios/:id
 * Modifie un scénario existant
 * Même mapping titre/niveauMin/niveauMax que pour la création
 */
const updateScenario = async (req, res) =>
{
  try
  {
    const { title, theme, description, langue, minLevel, maxLevel, emoji, systemPrompt } = req.body

    const update = { theme, description, langue, emoji }
    if (title) update.titre = title
    if (minLevel) update.niveauMin = minLevel
    if (maxLevel) update.niveauMax = maxLevel
    if (systemPrompt !== undefined) update.systemPrompt = systemPrompt

    const scenario = await Scenario.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true }
    )

    if (!scenario)
    {
      return res.status(404).json({ message: 'Scénario introuvable.' })
    }

    res.json({ message: 'Scénario modifié avec succès.', scenario })
  } catch (err)
  {
    console.error('updateScenario :', err.message)
    res.status(500).json({ message: 'Erreur serveur.' })
  }
}

/**
 * DELETE /api/admin/scenarios/:id
 * Supprime un scénario
 */
const deleteScenario = async (req, res) =>
{
  try
  {
    const scenario = await Scenario.findByIdAndDelete(req.params.id)

    if (!scenario)
    {
      return res.status(404).json({ message: 'Scénario introuvable.' })
    }

    res.json({ message: 'Scénario supprimé avec succès.' })
  } catch (err)
  {
    console.error('deleteScenario :', err.message)
    res.status(500).json({ message: 'Erreur serveur.' })
  }
}

module.exports = {
  getAllUsers,
  toggleUserStatus,
  resetUserPassword,
  getAllScenariosAdmin,
  createScenario,
  updateScenario,
  deleteScenario,
}