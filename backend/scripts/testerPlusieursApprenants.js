// Test de charge (SCRUM-24) : plusieurs élèves parlent EN MÊME TEMPS avec le serveur.
// Chaque "élève" joue une des conversations de test, et on mesure le temps de chaque réponse.
// RIEN n'est enregistré dans la base. Le rapport va dans backend/logs/charge_<date>.md
//
// Utilisation (dans backend/) :
//   node scripts/testerPlusieursApprenants.js        ← 1 élève, puis 2, puis 3 en même temps
//   node scripts/testerPlusieursApprenants.js 4      ← jusqu'à 4 élèves en même temps
//   node scripts/testerPlusieursApprenants.js 3 avec-suggestions  ← comme AVANT le bouton « Aide » (pour comparer)
//
// Le test passe par le même chemin que l'interface : la réponse mot par mot (/api/chat/stream).

require('dotenv').config()
const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')
const Scenario = require('../models/Scenario')
const { envoyerMessageChatStream } = require('../controllers/chatController')
const { CONVERSATIONS } = require('../data/conversationsTest')

const MAX_ELEVES = Number(process.argv[2] || 3)
const NB_MESSAGES = 3 // 3 messages par élève suffisent pour mesurer (et le test reste court)
const AVEC_SUGGESTIONS = process.argv[3] === 'avec-suggestions'

// Appelle la route "mot par mot" comme le navigateur, et attend l'événement "fin" (la réponse complète)
function appelerStream(req)
{
    return new Promise(resolve =>
    {
        let code = 200
        let fin = null
        const res = {
            status(c) { code = c; return this },
            json(d) { resolve({ code, ...d }) },
            setHeader() {}, flushHeaders() {},
            write(ligne) { const e = JSON.parse(ligne); if (e.type === 'fin') fin = e.reponse },
            end() { resolve({ code, reponse: fin }) },
        }
        envoyerMessageChatStream(req, res)
    })
}

// Un élève joue sa conversation et renvoie le temps (en secondes) de chacune de ses réponses
async function unEleve(test, scenario)
{
    const user = { _id: new mongoose.Types.ObjectId(), langues: [{ langue: test.langue, niveau: test.niveau }] }
    const messages = []
    const temps = []
    let erreurs = 0
    for (const texte of test.messages.slice(0, NB_MESSAGES))
    {
        const debut = Date.now()
        const r = await appelerStream({ user, body: { scenarioId: scenario._id, historique: [...messages], message: texte, sansSuggestions: !AVEC_SUGGESTIONS } })
        temps.push((Date.now() - debut) / 1000)
        if (r.code !== 200 || !r.reponse) erreurs++
        messages.push({ role: 'user', contenu: texte }, { role: 'assistant', contenu: r.reponse || '' })
    }
    return { langue: test.langue, temps, erreurs }
}

const moyenne = (l) => l.reduce((a, b) => a + b, 0) / l.length

mongoose.connect(process.env.MONGO_URI).then(async () =>
{
    // les scénarios des 4 conversations de test
    const scenarios = []
    for (const test of CONVERSATIONS)
    {
        const s = test.cle ? await Scenario.findOne({ cle: test.cle }) : await Scenario.findOne({ langue: test.langue, titre: test.titre })
        if (s) scenarios.push({ test, scenario: s })
    }

    const rapport = [`# Test avec plusieurs apprenants — ${new Date().toLocaleString('fr-FR')}`, '',
        `Chaque élève envoie ${NB_MESSAGES} messages. Les élèves parlent en même temps. Temps = réponse complète (réplique + correction${AVEC_SUGGESTIONS ? ' + suggestions' : ', suggestions seulement avec le bouton « Aide »'}).`, '',
        '| Élèves en même temps | Temps moyen d\'une réponse | Temps le plus long | Erreurs |', '|---|---|---|---|']
    const details = []

    for (let n = 1; n <= MAX_ELEVES; n++)
    {
        console.log(`\n▶ ${n} élève(s) en même temps…`)
        // n élèves lancés ensemble (Promise.all = en parallèle), chacun sur une conversation différente
        const eleves = await Promise.all(
            Array.from({ length: n }, (_, i) => scenarios[i % scenarios.length]).map(({ test, scenario }) => unEleve(test, scenario))
        )
        const tous = eleves.flatMap(e => e.temps)
        const erreurs = eleves.reduce((a, e) => a + e.erreurs, 0)
        rapport.push(`| ${n} | ${moyenne(tous).toFixed(1)} s | ${Math.max(...tous).toFixed(1)} s | ${erreurs} |`)
        details.push(`**${n} élève(s)** : ` + eleves.map(e => `${e.langue} (${e.temps.map(t => t.toFixed(0) + ' s').join(', ')})`).join(' · '))
        console.log(`  moyenne ${moyenne(tous).toFixed(1)} s, max ${Math.max(...tous).toFixed(1)} s, ${erreurs} erreur(s)`)
    }

    rapport.push('', '## Détail', '', ...details.map(d => d + '\n'))
    const dossier = path.join(__dirname, '..', 'logs')
    fs.mkdirSync(dossier, { recursive: true })
    const fichier = path.join(dossier, `charge_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.md`)
    fs.writeFileSync(fichier, rapport.join('\n'))
    console.log(`\n✅ Rapport : ${fichier}`)
    process.exit(0)
}).catch(err => { console.error('❌', err.message); process.exit(1) })
