// Remettre la base de données à partir d'une sauvegarde (SCRUM-21)
//
// Utilisation (dans le dossier backend) :
//   node scripts/restaurerSauvegarde.js                      → affiche la liste des sauvegardes
//   node scripts/restaurerSauvegarde.js <fichier.zip> --oui  → remet la base comme dans ce fichier
//
// ⚠️ La restauration REMPLACE le contenu actuel de la base par celui de la sauvegarde.
// C'est pour ça qu'il faut écrire --oui : on ne peut pas la lancer par erreur.

require('dotenv').config()
const path = require('path')
const mongoose = require('mongoose')
const AdmZip = require('adm-zip')
const { listerSauvegardes, SAUVEGARDES, EJSON } = require('../services/sauvegardeBase')

async function main()
{
    const [fichier, confirmation] = process.argv.slice(2)

    // 1. Sans argument : on montre seulement les sauvegardes disponibles
    if (!fichier)
    {
        console.log(`Sauvegardes dans ${SAUVEGARDES} (la plus récente en premier) :`)
        for (const f of listerSauvegardes()) console.log('  ' + f)
        console.log('\nPour restaurer : node scripts/restaurerSauvegarde.js <fichier.zip> --oui')
        return
    }

    if (confirmation !== '--oui')
    {
        console.log('⚠️ La restauration remplace toute la base actuelle. Ajoute --oui pour confirmer.')
        return
    }

    // 2. On accepte juste le nom du fichier, ou un chemin complet
    const chemin = path.isAbsolute(fichier) || fichier.includes('/') ? fichier : path.join(SAUVEGARDES, fichier)
    const zip = new AdmZip(chemin)

    await mongoose.connect(process.env.MONGO_URI)

    // 3. Chaque fichier JSON du zip = une collection : on la vide, puis on remet les documents
    for (const entree of zip.getEntries())
    {
        if (!entree.entryName.endsWith('.json')) continue
        const nom = entree.entryName.replace(/\.json$/, '')
        const documents = EJSON.parse(entree.getData().toString('utf8'), { relaxed: false })

        const collection = mongoose.connection.db.collection(nom)
        await collection.deleteMany({})
        if (documents.length) await collection.insertMany(documents)
        console.log(`  ${nom} : ${documents.length} document(s) remis`)
    }

    console.log('✅ Base restaurée. Redémarre l\'application : docker restart linguatalk-app')
    await mongoose.disconnect()
}

main().catch(err =>
{
    console.error('❌ Erreur :', err.message)
    process.exit(1)
})
