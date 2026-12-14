// Gère la sauvegarde et la récupération des conversations

const Conversation = require('../models/Conversation')
const { TITRES_EN } = require('../data/traductionsEn')
const Scenario = require('../models/Scenario')

// ── POST /api/conversations ──
// Sauvegarde une conversation à la fin d'une session
const sauvegarderConversation = async (req, res) =>
{
    const { scenarioId, messages, duree } = req.body

    if (!scenarioId || !messages?.length)
    {
        return res.status(400).json({ message: 'scenarioId et messages sont requis' })
    }

    try
    {
        // Récupérer les infos du scénario pour le snapshot
        const scenario = await Scenario.findById(scenarioId)
        if (!scenario)
        {
            return res.status(404).json({ message: 'Scénario introuvable' })
        }

        // Niveau de l'utilisateur pour cette langue
        const langueUser = req.user.langues?.find(l => l.langue === scenario.langue)
        const niveauUser = langueUser?.niveau || 'A1'

        // Protection contre les doublons : si la même conversation vient d'être enregistrée
        // (même utilisateur, même scénario, même nombre de messages, même dernier message,
        // il y a moins de 10 minutes), on renvoie celle qui existe au lieu d'en créer une nouvelle.
        const dernierMessage = messages[messages.length - 1]?.contenu
        const dejaEnregistree = await Conversation.findOne({
            userId: req.user._id,
            scenarioId,
            createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) },
            [`messages.${messages.length - 1}.contenu`]: dernierMessage,
            [`messages.${messages.length}`]: { $exists: false },
        })
        if (dejaEnregistree)
        {
            return res.status(200).json({
                message: 'Conversation déjà sauvegardée',
                conversationId: dejaEnregistree._id,
                dejaEnregistree: true,
            })
        }

        // Créer et sauvegarder la conversation
        const conversation = new Conversation({
            userId: req.user._id,
            scenarioId,
            scenarioTitre: scenario.titre,
            scenarioTitreEn: scenario.titreEn || TITRES_EN[scenario.titre] || '',
            scenarioEmoji: scenario.emoji,
            langue: scenario.langue,
            niveau: niveauUser,
            messages,
            duree: duree || 0,
            debutAt: new Date(Date.now() - (duree || 0) * 1000),   // début = fin - durée
            finAt: new Date(),
        })

        await conversation.save()

        res.status(201).json({
            message: 'Conversation sauvegardée ✅',
            conversationId: conversation._id,
        })

    } catch (err)
    {
        console.error('Erreur sauvegarde conversation :', err.message)
        res.status(500).json({ message: 'Erreur serveur' })
    }
}

// ── GET /api/conversations ──
// Récupère toutes les conversations de l'utilisateur connecté
// Triées par date décroissante (les plus récentes en premier)
const getConversations = async (req, res) =>
{
    try
    {
        const conversations = await Conversation.find({ userId: req.user._id })
            .sort({ updatedAt: -1 })   // Plus récentes en premier
            .select('-messages')        // On n'envoie pas les messages dans la liste
        // pour alléger la réponse

        // Les anciennes conversations n'ont pas de titre anglais → on le complète
        res.json({
            conversations: conversations.map(c => ({
                ...c.toObject(),
                scenarioTitreEn: c.scenarioTitreEn || TITRES_EN[c.scenarioTitre] || '',
            })),
        })

    } catch (err)
    {
        res.status(500).json({ message: 'Erreur serveur' })
    }
}

// ── GET /api/conversations/:id ──
// Récupère une conversation complète avec tous ses messages
const getConversationById = async (req, res) =>
{
    try
    {
        const conversation = await Conversation.findOne({
            _id: req.params.id,
            userId: req.user._id, // Sécurité : on vérifie que c'est bien l'utilisateur
        })

        if (!conversation)
        {
            return res.status(404).json({ message: 'Conversation introuvable' })
        }

        res.json({
            conversation: {
                ...conversation.toObject(),
                scenarioTitreEn: conversation.scenarioTitreEn || TITRES_EN[conversation.scenarioTitre] || '',
            },
        })

    } catch (err)
    {
        res.status(500).json({ message: 'Erreur serveur' })
    }
}

// ── PUT /api/conversations/:id ──
// Met à jour une conversation existante avec les nouveaux messages
const mettreAJourConversation = async (req, res) =>
{
    const { messages, duree } = req.body

    if (!messages?.length)
    {
        return res.status(400).json({ message: 'messages requis' })
    }

    try
    {
        const conversation = await Conversation.findOneAndUpdate(
            {
                _id: req.params.id,
                userId: req.user._id, // Sécurité — seul le propriétaire peut modifier
            },
            {
                messages,
                duree: duree || 0,
                finAt: new Date(),
            },
            { new: true }
        )

        if (!conversation)
        {
            return res.status(404).json({ message: 'Conversation introuvable' })
        }

        res.json({
            message: 'Conversation mise à jour ✅',
            conversationId: conversation._id,
        })

    } catch (err)
    {
        console.error('Erreur mise à jour conversation :', err.message)
        res.status(500).json({ message: 'Erreur serveur' })
    }
}

module.exports = { sauvegarderConversation, getConversations, getConversationById, mettreAJourConversation }