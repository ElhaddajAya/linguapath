// Supprime les conversations enregistrées plusieurs fois (bug du bouton "Terminer" cliqué plusieurs fois).
// On garde la plus ancienne de chaque groupe de doublons, et on supprime aussi les entrées
// du Learning Log liées aux doublons supprimés.
//
// Doublons = même utilisateur, même scénario, même nombre de messages, même dernier message.
//
// 1) D'abord, voir ce qui serait supprimé (ne supprime RIEN) :
//      node scripts/supprimerDoublons.js
// 2) Puis supprimer pour de vrai :
//      node scripts/supprimerDoublons.js --supprimer

require('dotenv').config()
const mongoose = require('mongoose')
const Conversation = require('../models/Conversation')
const LearningEntry = require('../models/LearningEntry')

const SUPPRIMER = process.argv.includes('--supprimer')

async function main()
{
    await mongoose.connect(process.env.MONGO_URI)
    console.log('MongoDB connecté ✅')

    // Les plus anciennes d'abord → la 1re de chaque groupe est celle qu'on garde
    const conversations = await Conversation.find({}).sort({ createdAt: 1 }).lean()

    const dejaVues = new Map()   // clé du groupe → id de la conversation gardée
    const aSupprimer = []
    for (const c of conversations)
    {
        const dernier = c.messages?.[c.messages.length - 1]?.contenu || ''
        const cle = `${c.userId}|${c.scenarioId}|${c.messages?.length}|${dernier}`
        if (dejaVues.has(cle)) aSupprimer.push(c)
        else dejaVues.set(cle, c._id)
    }

    console.log(`${conversations.length} conversations, ${aSupprimer.length} doublon(s) trouvé(s)`)
    for (const c of aSupprimer)
    {
        console.log(`  - ${c.scenarioTitre} (${c.langue}) — ${new Date(c.createdAt).toLocaleString('fr-FR')}`)
    }

    if (!SUPPRIMER)
    {
        console.log('\nRien n\'a été supprimé. Pour supprimer : node scripts/supprimerDoublons.js --supprimer')
    }
    else if (aSupprimer.length)
    {
        const ids = aSupprimer.map(c => c._id)
        const entrees = await LearningEntry.deleteMany({ conversationId: { $in: ids } })
        const convs = await Conversation.deleteMany({ _id: { $in: ids } })
        console.log(`\n${convs.deletedCount} conversation(s) et ${entrees.deletedCount} entrée(s) du Learning Log supprimées ✅`)
    }

    await mongoose.disconnect()
}

main().catch(err =>
{
    console.error('Erreur :', err.message)
    process.exit(1)
})
