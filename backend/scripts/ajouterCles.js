// Donne une "cle" (un nom fixe) aux scénarios et aux questions qui n'en ont pas encore.
// À lancer UNE fois par serveur. Sans cette cle, une mise à jour ne retrouverait pas les éléments déjà présents.
// Utilisation (dans backend/) : node scripts/ajouterCles.js

require('dotenv').config()
const crypto = require('crypto')
const mongoose = require('mongoose')
const Scenario = require('../models/Scenario')
const Quiz = require('../models/Quiz')

// "Espagnol" + "Commander au restaurant" → "espagnol-commander-au-restaurant"
function enCle(texte)
{
    return String(texte)
        .normalize('NFD').replace(/[̀-ͯ]/g, '') // enlève les accents
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')                       // tout le reste devient un tiret
        .replace(/^-+|-+$/g, '')
}

mongoose.connect(process.env.MONGO_URI).then(async () =>
{
    // Scénarios : langue + titre
    const scenarios = await Scenario.find({ cle: { $in: [null, ''] } })
    for (const s of scenarios) await Scenario.updateOne({ _id: s._id }, { cle: enCle(`${s.langue} ${s.titre}`) })
    console.log(`Scénarios : ${scenarios.length} cle(s) ajoutée(s)`)

    // Questions : langue + niveau + 8 caractères calculés à partir du texte de la question
    // (la même question donne toujours la même cle, sur tous les serveurs)
    const questions = await Quiz.find({ cle: { $in: [null, ''] } })
    for (const q of questions)
    {
        const code = crypto.createHash('sha256').update(q.question).digest('hex').slice(0, 8)
        await Quiz.updateOne({ _id: q._id }, { cle: enCle(`${q.langue} ${q.niveau}`) + '-' + code })
    }
    console.log(`Quiz : ${questions.length} cle(s) ajoutée(s)`)
    process.exit(0)
}).catch(err => { console.error('❌', err.message); process.exit(1) })
