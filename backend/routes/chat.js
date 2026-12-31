const express = require('express')
const router = express.Router()
const { envoyerMessageChat, envoyerMessageChatStream, demanderSuggestions } = require('../controllers/chatController')
const { protect } = require('../middleware/authMiddleware')

// POST /api/chat/message → réponse complète d'un coup (utilisée pour le début et la reprise)
router.post('/message', protect, envoyerMessageChat)

// POST /api/chat/stream → réponse envoyée mot par mot (utilisée pour les messages de l'apprenant)
router.post('/stream', protect, envoyerMessageChatStream)

// POST /api/chat/suggestions → 3 suggestions, seulement quand l'élève clique sur « Aide »
router.post('/suggestions', protect, demanderSuggestions)

module.exports = router