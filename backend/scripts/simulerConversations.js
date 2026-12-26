// Simule 4 conversations (une par langue) avec de vraies réponses de Gemma,
// puis lance l'extraction du Learning Log sur chacune. RIEN n'est enregistré dans la base.
// Le résultat est écrit dans backend/logs/simulation_<date>.md pour qu'on le vérifie ensemble.
//
// Utilisation (dans backend/) :
//   node scripts/simulerConversations.js            ← les 4 langues
//   node scripts/simulerConversations.js Espagnol   ← une seule langue

require('dotenv').config()
const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')
const Scenario = require('../models/Scenario')
const { envoyerMessageChat } = require('../controllers/chatController')
const { extrairePhrasesApprises } = require('../controllers/learningLogController')

// ── Les conversations de test ──
// Les messages de "l'apprenant" sont écrits à l'avance, avec des fautes volontaires.
// "fautes" = ce qu'on attend : la correction doit proposer ce mot, et le Learning Log ne doit pas garder la faute.
const CONVERSATIONS = [
    {
        langue: 'Anglais', niveau: 'A2', titre: 'Commander au restaurant',
        messages: [
            'Hello, I would like a table for two persons, please.',
            'Can I see the menu? I am very hungry.',
            'I want the chicken with rice and a orange juice.',
            "Is the soup spicy? I don't like spicy food very much.",
            'Ok, I take the soup also. How much it costs?',
            'Can I pay with card? Thanks you very much, goodbye!',
        ],
        fautes: [
            { faux: 'two persons', correct: 'people' },
            { faux: 'a orange', correct: 'an orange' },
            { faux: 'How much it costs', correct: 'does it cost' },
            { faux: 'Thanks you', correct: 'Thank you' },
        ],
    },
    {
        langue: 'Français', niveau: 'A2', titre: 'Commander au restaurant',
        messages: [
            "Bonjour, je voudrais une table pour deux personne, s'il vous plaît.",
            'Est-ce que je peux voir le menu ?',
            'Je voudrais le poulet avec des frites et un eau minérale.',
            "Est-ce que le dessert est fait maison ? J'aime beaucoup les gâteau au chocolat.",
            'Je vais prendre une tarte aux pommes aussi.',
            "L'addition, s'il vous plaît. Je peux payer par carte ? Merci, au revoir !",
        ],
        fautes: [
            { faux: 'deux personne', correct: 'personnes' },
            { faux: 'un eau', correct: 'une eau' },
            { faux: 'les gâteau', correct: 'gâteaux' },
        ],
    },
    {
        langue: 'Espagnol', niveau: 'A2', titre: 'Commander au restaurant',
        messages: [
            'Hola, quiero una mesa para dos personas, por favor.',
            '¿Puedo ver la carta? Tengo mucho hambre.',
            'Quiero la paella de mariscos y una agua con gas.',
            '¿La paella es picante? No me gusta mucho la comida picante.',
            'Para el postre, quiero un flan. Gracias para la recomendación.',
            '¿Puedo pagar con tarjeta? La cuenta, por favor. ¡Adiós!',
        ],
        fautes: [
            { faux: 'mucho hambre', correct: 'mucha hambre' },
            { faux: 'una agua', correct: 'un agua' },
            { faux: 'Gracias para', correct: 'Gracias por' },
        ],
    },
    {
        langue: 'Allemand', niveau: 'A1', cle: 'allemand-a-la-boulangerie',
        messages: [
            'Guten Tag! Ich möchte zwei Brötchen, bitte.',
            'Haben Sie auch Brezeln? Ich möchte ein Brezel.',
            'Was kostet der Apfelstrudel?',
            'Ich nehme ein Kaffee mit Milch, bitte.',
            'Nein, danke. Das ist alles. Ich bezahle mit Karte.',
            'Vielen Dank! Auf Wiedersehen!',
        ],
        fautes: [
            { faux: 'ein Brezel', correct: 'eine Brezel' },
            { faux: 'ein Kaffee', correct: 'einen Kaffee' },
        ],
    },
]

// Le même message que le frontend envoie pour démarrer une conversation
const DEBUT = `Begin the scenario now. Write your opening message in the scenario language:
- Greet the user briefly in your role (2-3 sentences max)
- Ask ONE simple opening question to start the conversation
- The JSON suggestions field MUST contain 3 complete phrases the user could reply`

// Appelle une fonction du contrôleur comme si la requête venait du navigateur,
// et renvoie ce qu'elle aurait envoyé avec res.json()
function appeler(fonction, req)
{
    return new Promise(resolve =>
    {
        let code = 200
        const res = {
            status(c) { code = c; return this },
            json(d) { resolve({ code, ...d }) },
        }
        fonction(req, res)
    })
}

const secondes = (debut) => ((Date.now() - debut) / 1000).toFixed(1) + ' s'

mongoose.connect(process.env.MONGO_URI).then(async () =>
{
    const choix = process.argv[2]
    const aFaire = CONVERSATIONS.filter(c => !choix || c.langue === choix)
    const rapport = [`# Simulation du ${new Date().toLocaleString('fr-FR')}`, '']

    // un faux apprenant (rien n'est enregistré, donc pas besoin d'un vrai compte)
    const fauxId = new mongoose.Types.ObjectId()

    for (const test of aFaire)
    {
        // 1. Retrouver le scénario dans la base
        const scenario = test.cle
            ? await Scenario.findOne({ cle: test.cle })
            : await Scenario.findOne({ langue: test.langue, titre: test.titre })
        if (!scenario)
        {
            console.log(`❌ Scénario introuvable : ${test.langue} « ${test.titre || test.cle} »`)
            continue
        }
        const user = { _id: fauxId, langues: [{ langue: test.langue, niveau: test.niveau }] }
        console.log(`\n══ ${test.langue} ${test.niveau} · ${scenario.titre} ══`)
        rapport.push(`## ${test.langue} ${test.niveau} · ${scenario.titre}`, '')

        // 2. La conversation : le personnage commence, puis l'apprenant envoie ses messages un par un
        const messages = []
        let debut = Date.now()
        const intro = await appeler(envoyerMessageChat, { user, body: { scenarioId: scenario._id, historique: [], message: DEBUT } })
        messages.push({ role: 'assistant', contenu: intro.reponse || '(erreur)' })
        rapport.push(`**Personnage** (${secondes(debut)}) : ${intro.reponse}`, '')

        for (const texte of test.messages)
        {
            debut = Date.now()
            const r = await appeler(envoyerMessageChat, { user, body: { scenarioId: scenario._id, historique: [...messages], message: texte } })
            messages.push({ role: 'user', contenu: texte })
            messages.push({ role: 'assistant', contenu: r.reponse || '(erreur)' })
            rapport.push(`**Apprenant** : ${texte}`, '')
            rapport.push(`**Réponse** (${secondes(debut)}) :`, '', '> ' + String(r.reponse).split('\n').join('\n> '), '')
            process.stdout.write('.')
        }

        // 3. Les fautes volontaires : est-ce que le chat les a corrigées ?
        // on regarde seulement les lignes 💡 (pas la réplique du personnage)
        const lignesCorrection = messages.filter(m => m.role === 'assistant')
            .flatMap(m => m.contenu.split('\n')).filter(l => l.trim().startsWith('💡')).join('\n').toLowerCase()
        rapport.push('### Fautes volontaires', '', '| Faute | Attendu | Corrigée par le chat ? |', '|---|---|---|')
        for (const f of test.fautes)
        {
            const ok = lignesCorrection.includes(f.correct.toLowerCase())
            rapport.push(`| ${f.faux} | ${f.correct} | ${ok ? '✅ oui' : '❌ non'} |`)
        }
        rapport.push('')

        // 4. Le Learning Log, en mode simulation (rien n'est enregistré)
        debut = Date.now()
        const ll = await appeler(extrairePhrasesApprises, {
            simulation: true,
            user,
            body: { scenarioId: scenario._id, messages, langue: test.langue, niveau: test.niveau },
        })
        const phrases = ll.phrases || []
        rapport.push(`### Learning Log (${phrases.length} phrases, ${secondes(debut)})`, '')
        rapport.push('| Phrase | Traduction | Pattern | Faute gardée ? |', '|---|---|---|---|')
        for (const p of phrases)
        {
            // si la phrase contient encore une faute volontaire, c'est un problème
            // (le mot fautif doit être entier : "deux personne" ne doit pas trouver "deux personnes")
            const fauteGardee = test.fautes.some(f => new RegExp(`(^|[^\\p{L}])${f.faux}(?!\\p{L})`, 'iu').test(p.phrase))
            rapport.push(`| ${p.phrase} | ${p.traduction} | ${p.pattern} | ${fauteGardee ? '❌ oui' : '✅ non'} |`)
        }
        if (!phrases.length) rapport.push(`| (aucune) ${ll.message || ''} | | | |`)
        rapport.push('')
        console.log(` ${phrases.length} phrases extraites`)
    }

    // 5. Écrire le rapport dans backend/logs/
    const dossier = path.join(__dirname, '..', 'logs')
    fs.mkdirSync(dossier, { recursive: true })
    const fichier = path.join(dossier, `simulation_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.md`)
    fs.writeFileSync(fichier, rapport.join('\n'))
    console.log(`\n✅ Rapport : ${fichier}`)
    process.exit(0)
}).catch(err => { console.error('❌', err.message); process.exit(1) })
