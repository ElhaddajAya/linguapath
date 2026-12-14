// Relance l'extraction du Learning Log sur les conversations déjà enregistrées,
// SANS rien enregistrer : pour comparer l'ancienne et la nouvelle méthode.
// Utilisation (dans backend/) : node scripts/testerLearningLog.js
//                               node scripts/testerLearningLog.js 3   ← seulement les 3 dernières conversations

require('dotenv').config()
const mongoose = require('mongoose')
const Conversation = require('../models/Conversation')
const LearningEntry = require('../models/LearningEntry')
const { extrairePhrasesApprises } = require('../controllers/learningLogController')

const combien = Number(process.argv[2]) || 10

mongoose.connect(process.env.MONGO_URI).then(async () =>
{
    const conversations = await Conversation.find().sort({ createdAt: -1 }).limit(combien)

    for (const conv of conversations.reverse())
    {
        console.log(`\n══ ${conv.scenarioTitre} · ${conv.langue} ${conv.niveau} · ${conv.messages.length} messages ══`)

        // Avant : ce qui est déjà dans la base pour cette conversation
        const avant = await LearningEntry.find({ conversationId: conv._id })
        console.log(`AVANT (${avant.length}) :`)
        avant.forEach(e => console.log(`  - ${e.phrase}  |  ${e.traduction}  |  ${e.pattern}`))

        // Après : la nouvelle extraction, en simulation
        const debut = Date.now()
        await new Promise(resolve =>
        {
            const req = {
                simulation: true,
                user: { _id: conv.userId },
                body: { scenarioId: conv.scenarioId, messages: conv.messages, langue: conv.langue, niveau: conv.niveau },
            }
            const res = {
                status() { return this },
                json(d)
                {
                    const phrases = d.phrases || []
                    console.log(`APRÈS (${phrases.length}, ${((Date.now() - debut) / 1000).toFixed(1)} s, ${d.candidates?.length || 0} candidates) :`)
                    phrases.forEach(p => console.log(`  - ${p.phrase}  |  ${p.traduction}  |  ${p.pattern}`))
                    if (d.message) console.log('  ', d.message)
                    resolve()
                },
            }
            extrairePhrasesApprises(req, res)
        })
    }
    process.exit(0)
}).catch(err => { console.error('❌', err.message); process.exit(1) })
