// Sauvegarde de la base de données (SCRUM-21)
//
// L'idée : une fois par jour, le serveur copie TOUTE la base (comptes, conversations,
// Learning Log, scénarios, quiz…) dans un fichier .zip, dans le dossier maj/sauvegardes-base.
//   - Si le disque ou la base a un problème, on peut tout remettre avec scripts/restaurerSauvegarde.js
//   - On garde seulement les dernières sauvegardes (7 par défaut) pour ne pas remplir le disque.
//   - Le fichier reste sur le serveur : il contient des données personnelles, il ne part jamais ailleurs.
//
// Pourquoi "une fois par jour" et pas "à 2 h du matin" : le PC de la classe est souvent éteint la nuit.
// Toutes les heures, on regarde donc si la dernière sauvegarde a plus de 24 h. Si oui, on en fait une.

const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')
const AdmZip = require('adm-zip')

// EJSON = du JSON qui garde les types de MongoDB (ObjectId, dates…), pour pouvoir tout remettre à l'identique
const { EJSON } = mongoose.mongo.BSON

// ── Les réglages ──
const DOSSIER = process.env.MAJ_DOSSIER || path.join(__dirname, '..', '..', 'maj')
const SAUVEGARDES = path.join(DOSSIER, 'sauvegardes-base')
const A_GARDER = Number(process.env.SAUVEGARDES_A_GARDER || 7) // nombre de sauvegardes gardées

// "2026-12-31-15-20" → pour le nom du fichier
const horodatage = () => new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')

// La liste des sauvegardes, de la plus récente à la plus ancienne
function listerSauvegardes()
{
    if (!fs.existsSync(SAUVEGARDES)) return []
    return fs.readdirSync(SAUVEGARDES)
        .filter(f => f.startsWith('sauvegarde_') && f.endsWith('.zip'))
        .sort()        // le nom contient la date, donc l'ordre alphabétique = l'ordre des dates
        .reverse()
}

// ═══ 1. Faire une sauvegarde ═══
async function sauvegarderBase()
{
    fs.mkdirSync(SAUVEGARDES, { recursive: true })
    const zip = new AdmZip()
    const resume = []

    // Chaque collection (users, conversations, learningentries…) → un fichier JSON dans le zip
    const collections = await mongoose.connection.db.listCollections().toArray()
    for (const { name } of collections)
    {
        if (name.startsWith('system.')) continue // collections internes de MongoDB
        const documents = await mongoose.connection.db.collection(name).find().toArray()
        zip.addFile(`${name}.json`, Buffer.from(EJSON.stringify(documents, { relaxed: false })))
        resume.push(`${name} : ${documents.length}`)
    }

    const fichier = path.join(SAUVEGARDES, `sauvegarde_${horodatage()}.zip`)
    zip.writeZip(fichier)

    // On supprime les plus anciennes, pour en garder seulement A_GARDER
    for (const ancien of listerSauvegardes().slice(A_GARDER))
    {
        fs.unlinkSync(path.join(SAUVEGARDES, ancien))
    }

    console.log(`[sauvegarde] ${path.basename(fichier)} (${resume.join(', ')})`)
    return fichier
}

// ═══ 2. Sauvegarde automatique ═══
async function verifierSauvegarde()
{
    try
    {
        const derniere = listerSauvegardes()[0]
        const age = derniere
            ? (Date.now() - fs.statSync(path.join(SAUVEGARDES, derniere)).mtimeMs) / 3600000 // en heures
            : Infinity
        if (age >= 24) await sauvegarderBase()
    } catch (err)
    {
        console.error('[sauvegarde] erreur :', err.message)
    }
}

function demarrerSauvegardes()
{
    verifierSauvegarde()                              // une première vérification au démarrage
    setInterval(verifierSauvegarde, 60 * 60 * 1000)   // puis toutes les heures
    console.log(`[sauvegarde] sauvegarde de la base une fois par jour dans ${SAUVEGARDES} (${A_GARDER} gardées)`)
}

module.exports = { demarrerSauvegardes, sauvegarderBase, listerSauvegardes, SAUVEGARDES, EJSON }
