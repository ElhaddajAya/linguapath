// Exporte les scénarios et les quiz de la base au format des mises à jour.
// Pratique pour préparer une mise à jour : on exporte, on modifie, puis on lance creerMiseAJour.js.
// Utilisation (dans backend/) : node scripts/exporterContenu.js ./ma-maj

require('dotenv').config()
const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')
const Scenario = require('../models/Scenario')
const Quiz = require('../models/Quiz')

const dossier = path.resolve(process.argv[2] || './ma-maj')

// on enlève ce qui est propre à chaque serveur (_id, dates…)
const nettoyer = ({ _id, __v, createdAt, updatedAt, ...reste }) => reste

mongoose.connect(process.env.MONGO_URI).then(async () =>
{
    fs.mkdirSync(path.join(dossier, 'data'), { recursive: true })
    const scenarios = (await Scenario.find().lean()).map(nettoyer)
    const quiz = (await Quiz.find().lean()).map(nettoyer)
    fs.writeFileSync(path.join(dossier, 'data', 'scenarios.json'), JSON.stringify(scenarios, null, 2))
    fs.writeFileSync(path.join(dossier, 'data', 'quiz.json'), JSON.stringify(quiz, null, 2))
    console.log(`✅ ${scenarios.length} scénarios et ${quiz.length} questions dans ${dossier}/data/`)
    process.exit(0)
}).catch(err => { console.error('❌', err.message); process.exit(1) })
