const express = require('express')
const router = express.Router()
const { envoyerMessageChat, envoyerMessageChatStream } = require('../controllers/chatController')
const { protect } = require('../middleware/authMiddleware')

// POST /api/chat/message → réponse complète d'un coup (utilisée pour le début et la reprise)
router.post('/message', protect, envoyerMessageChat)

// POST /api/chat/stream → réponse envoyée mot par mot (utilisée pour les messages de l'apprenant)
router.post('/stream', protect, envoyerMessageChatStream)

module.exports = router