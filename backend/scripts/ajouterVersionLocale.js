// Ajoute la version locale (prompt court + étapes + horsLigne) aux scénarios DÉJÀ dans la base.
// On ne supprime rien : les conversations déjà enregistrées gardent le même scénario (même _id).
// Commande (depuis le dossier backend) : node scripts/ajouterVersionLocale.js

require('dotenv').config()
const mongoose = require('mongoose')
const Scenario = require('../models/Scenario')
const { scenariosLocaux } = require('../data/scenariosLocaux')

async function main()
{
    await mongoose.connect(process.env.MONGO_URI)
    console.log('MongoDB connecté ✅')

    let misAJour = 0
    for (const local of scenariosLocaux)
    {
        // On retrouve le scénario par sa langue et son titre
        const resultat = await Scenario.updateOne(
            { langue: local.langue, titre: local.titre },
            { $set: { promptLocal: local.promptLocal, etapes: local.etapes, horsLigne: local.horsLigne } }
        )
        if (resultat.matchedCount) misAJour++
        else console.log(`  ⚠️ introuvable : ${local.langue} — ${local.titre}`)
    }

    console.log(`${misAJour}/${scenariosLocaux.length} scénarios mis à jour ✅`)
    await mongoose.disconnect()
}

main().catch(err =>
{
    console.error('Erreur :', err.message)
    process.exit(1)
})
