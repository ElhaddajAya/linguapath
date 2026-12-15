// Exporte les scénarios et les quiz de la base au format des mises à jour (data/scenarios.json, data/quiz.json)
// Pratique pour préparer une mise à jour : on exporte, on modifie, puis creerMiseAJour.js.
// Utilisation (dans backend/) : node scripts/exporterContenu.js ./ma-maj

require('dotenv').config()
const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')
const Scenario = require('../models/Scenario')
const Quiz = require('../models/Quiz')
const { choisirChamps } = require('../services/miseAJour/application')

const dossier = path.resolve(process.argv[2] || './ma-maj')

mongoose.connect(process.env.MONGO_URI).then(async () =>
{
    fs.mkdirSync(path.join(dossier, 'data'), { recursive: true })
    const scenarios = (await Scenario.find({ cle: { $type: 'string' } }).lean()).map(s => ({ cle: s.cle, ...choisirChamps(s, 'scenarios') }))
    const quiz = (await Quiz.find({ cle: { $type: 'string' } }).lean()).map(q => ({ cle: q.cle, ...choisirChamps(q, 'quiz') }))
    fs.writeFileSync(path.join(dossier, 'data', 'scenarios.json'), JSON.stringify(scenarios, null, 2))
    fs.writeFileSync(path.join(dossier, 'data', 'quiz.json'), JSON.stringify(quiz, null, 2))
    console.log(`✅ ${scenarios.length} scénarios et ${quiz.length} questions dans ${dossier}/data/`)
    if (!scenarios.length) console.log('   (0 ? lance d\'abord node scripts/ajouterCles.js)')
    process.exit(0)
}).catch(err => { console.error('❌', err.message); process.exit(1) })
