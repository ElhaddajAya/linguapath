// Donne une "cle" aux scénarios et aux questions de quiz qui n'en ont pas encore (à lancer UNE fois par serveur)
// Sans cette cle, une mise à jour ne pourrait pas retrouver les éléments déjà présents.
// Utilisation (dans backend/) : node scripts/ajouterCles.js

require('dotenv').config()
const mongoose = require('mongoose')
const Scenario = require('../models/Scenario')
const Quiz = require('../models/Quiz')
const { cleScenario, cleQuestion } = require('./outilsCle')

async function donnerCles(Modele, fabriquerCle, nom)
{
    const sansCle = await Modele.find({ $or: [{ cle: { $exists: false } }, { cle: null }, { cle: '' }] })
    const prises = new Set((await Modele.find({ cle: { $type: 'string' } }).select('cle')).map(d => d.cle))
    let ajoutees = 0
    for (const doc of sansCle)
    {
        let cle = fabriquerCle(doc)
        // très rare : deux éléments donneraient la même cle → on ajoute -2, -3…
        for (let n = 2; prises.has(cle); n++) cle = `${fabriquerCle(doc)}-${n}`
        prises.add(cle)
        await Modele.updateOne({ _id: doc._id }, { $set: { cle } })
        ajoutees++
    }
    console.log(`${nom} : ${ajoutees} cle(s) ajoutée(s), ${prises.size} au total`)
}

mongoose.connect(process.env.MONGO_URI).then(async () =>
{
    await donnerCles(Scenario, cleScenario, 'Scénarios')
    await donnerCles(Quiz, cleQuestion, 'Quiz')
    await Scenario.syncIndexes()   // l'index "cle unique" du modèle
    await Quiz.syncIndexes()
    process.exit(0)
}).catch(err => { console.error('❌', err.message); process.exit(1) })
