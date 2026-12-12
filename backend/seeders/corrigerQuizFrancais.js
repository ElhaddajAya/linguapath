// Corrige le quiz de français dans la base déjà remplie, sans tout effacer.
// Problème : 5 questions A1 n'avaient pas de sens pour un apprenant de français
// (la réponse était dans la question, ou la question testait l'anglais).
// On les remplace par des questions écrites seulement en français.
//
// Lancer une seule fois, depuis le dossier backend :
//   node seeders/corrigerQuizFrancais.js

require('dotenv').config()
const mongoose = require('mongoose')
const Quiz = require('../models/Quiz')

// Les anciennes questions à remplacer (même texte que dans la base)
const anciennes = [
    'Que signifie "How are you?" en français ?',
    'Laquelle de ces phrases est correcte pour dire "Je veux du café" ?',
    'Que signifie "s\'il vous plaît" ?',
    'Comment dit-on "J\'habite à Paris" ?',
    "Que signifie 'bibliothèque' en anglais ?",
]

// Les nouvelles questions (5, pour garder 6 questions A1 en français → le tirage de 4 marche toujours)
const nouvelles = [
    { question: 'Complète : « Je ___ un café, s\'il vous plaît. »', options: ['veut', 'veux', 'voulons', 'vouloir'], reponseCorrecte: 1 },
    { question: 'Complète : « Nous ___ à Rabat. »', options: ['habite', 'habitons', 'habitez', 'habitent'], reponseCorrecte: 1 },
    { question: 'Le matin, pour saluer quelqu\'un, on dit :', options: ['Bonsoir', 'Bonne nuit', 'Bonjour', 'Au revoir'], reponseCorrecte: 2 },
    { question: 'Quel est le pluriel de « un livre » ?', options: ['des livre', 'des livres', 'les livre', 'un livres'], reponseCorrecte: 1 },
    { question: 'Quel mot va avec « pomme » ?', options: ['le', 'la', 'les', 'un'], reponseCorrecte: 1 },
].map(q => ({ ...q, langue: 'Français', niveau: 'A1' }))

async function corriger()
{
    await mongoose.connect(process.env.MONGO_URI)

    // 1. Enlever les anciennes questions
    const supprimees = await Quiz.deleteMany({ langue: 'Français', question: { $in: anciennes } })
    console.log(`Anciennes questions supprimées : ${supprimees.deletedCount}`)

    // 2. Ajouter les nouvelles (seulement si elles ne sont pas déjà là → on peut relancer sans doublons)
    let ajoutees = 0
    for (const q of nouvelles)
    {
        const existe = await Quiz.findOne({ langue: 'Français', question: q.question })
        if (!existe) { await Quiz.create(q); ajoutees++ }
    }
    console.log(`Nouvelles questions ajoutées : ${ajoutees}`)

    // 3. Vérification : il faut au moins 4 questions A1 pour le tirage
    const total = await Quiz.countDocuments({ langue: 'Français', niveau: 'A1' })
    console.log(`Questions A1 en français maintenant : ${total}`)

    await mongoose.disconnect()
}

corriger().catch(err => { console.error('Erreur :', err.message); process.exit(1) })
