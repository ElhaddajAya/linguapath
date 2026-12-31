// Partage des apprentissages entre serveurs (SCRUM-21 et SCRUM-22)
//
// L'idée : c'est le chemin inverse des mises à jour.
//   - Chaque serveur d'école fabrique un fichier .zip signé avec les phrases apprises par ses élèves.
//   - Avant d'écrire le fichier, on FILTRE et on ANONYMISE : aucun nom, aucun e-mail, aucun identifiant d'élève.
//   - L'enseignant copie le fichier de maj/exports sur la clé USB et nous l'apporte.
//   - Chez nous, scripts/regrouperApprentissages.js regroupe les fichiers de plusieurs serveurs (SCRUM-23).
//
// L'export se fait tout seul une fois par semaine, ou avec le bouton « Exporter maintenant » de la page admin.

const fs = require('fs')
const path = require('path')
const AdmZip = require('adm-zip')
const Import = require('../models/Import')
const LearningEntry = require('../models/LearningEntry')
const User = require('../models/User')
const { calculerSignature } = require('./miseAJour')

// ── Les réglages ──
const DOSSIER = process.env.MAJ_DOSSIER || path.join(__dirname, '..', '..', 'maj')
const EXPORTS = path.join(DOSSIER, 'exports')                       // les fichiers à emporter sur la clé USB
const SERVEUR = (process.env.SERVEUR_NOM || 'serveur').replace(/[^a-zA-Z0-9-]/g, '-') // ex : "ecole-agdal-classe-A"
const JOURS_ENTRE_EXPORTS = Number(process.env.EXPORT_JOURS || 7)    // un export automatique par semaine

// ═══ 1. Filtrer et anonymiser (SCRUM-22) ═══

// Phrases qui présentent l'élève lui-même (son nom, son âge, son adresse…) : on ne les partage jamais
const PRESENTATIONS = [
    /je m'appelle|mon nom est|j'habite|mon adresse|mon numéro/i,
    /my name is|i'm called|i live (in|at)|my address|my (phone )?number/i,
    /me llamo|mi nombre es|vivo en|mi dirección|mi número/i,
    /ich heiße|mein name ist|ich wohne|meine adresse|meine nummer/i,
]

// Données personnelles faciles à reconnaître
const EMAIL = /\S+@\S+\.\S+/
const TELEPHONE = /\d[\d\s.-]{5,}\d/   // au moins 7 chiffres à la suite (avec espaces ou points)
const LIEN = /https?:\/\/|www\./i

// Garde une phrase seulement si elle est sûre à partager. Renvoie la raison du refus, ou null si elle est bonne.
function raisonDeRefus(entree, nomsEleves)
{
    const phrase = entree.phrase || ''
    const nbMots = phrase.trim().split(/\s+/).length

    if (entree.source === 'manuel') return 'ajoutée à la main (pas vérifiée)'
    if (nbMots < 2 || nbMots > 15) return 'trop courte ou trop longue'
    if (EMAIL.test(phrase) || TELEPHONE.test(phrase) || LIEN.test(phrase)) return 'donnée personnelle'
    if (PRESENTATIONS.some(r => r.test(phrase))) return 'présentation personnelle'

    // le prénom ou le nom d'un élève du serveur dans la phrase → on ne la garde pas
    const mots = phrase.toLowerCase().split(/[^\p{L}]+/u)
    if (mots.some(m => m.length > 2 && nomsEleves.has(m))) return "nom d'un élève"

    return null
}

// Prend les phrases de la base et renvoie la liste à partager :
// sans élève, sans conversation, sans date, et chaque phrase une seule fois (avec le nombre d'élèves qui l'ont apprise)
async function preparerApprentissages(depuis)
{
    const filtre = depuis ? { createdAt: { $gt: depuis } } : {}
    const entrees = await LearningEntry.find(filtre).lean()

    // tous les mots des noms des élèves (« Aya El Haddaj » → aya, haddaj)
    const nomsEleves = new Set()
    for (const u of await User.find({}, 'nom').lean())
    {
        for (const m of String(u.nom || '').toLowerCase().split(/[^\p{L}]+/u)) if (m.length > 2) nomsEleves.add(m)
    }

    const groupes = new Map()   // clé = langue + phrase en minuscules
    const refus = {}            // pour le message de l'historique : combien de phrases refusées, et pourquoi

    for (const e of entrees)
    {
        const raison = raisonDeRefus(e, nomsEleves)
        if (raison)
        {
            refus[raison] = (refus[raison] || 0) + 1
            continue
        }
        const cle = `${e.langue}|${e.phrase.trim().toLowerCase()}`
        if (!groupes.has(cle))
        {
            // on ne garde QUE ces champs : rien qui permette de retrouver un élève
            groupes.set(cle, {
                phrase: e.phrase.trim(),
                traduction: e.traduction,
                pattern: e.pattern && e.pattern !== 'Général' ? e.pattern : '', // pas de modèle → vide
                langue: e.langue,
                niveau: e.niveau,
                theme: e.theme,
                scenario: e.scenarioTitre || '',
                eleves: new Set(),
            })
        }
        groupes.get(cle).eleves.add(String(e.userId)) // seulement pour compter, n'est pas écrit dans le fichier
    }

    const apprentissages = [...groupes.values()].map(({ eleves, ...reste }) => ({ ...reste, nbEleves: eleves.size }))
    return { apprentissages, total: entrees.length, refus }
}

// ═══ 2. Fabriquer le fichier signé (SCRUM-21) ═══

async function exporterApprentissages(source = 'auto')
{
    if (!process.env.MAJ_SECRET) throw new Error('MAJ_SECRET manque dans le .env')

    // on exporte seulement ce qui est nouveau depuis le dernier export réussi
    const dernier = await Import.findOne({ type: 'export', statut: 'applique' }).sort({ createdAt: -1 })
    const depuis = dernier ? dernier.createdAt : null
    const { apprentissages, total, refus } = await preparerApprentissages(depuis)

    // rien de nouveau : on ne fabrique pas un fichier vide
    if (!apprentissages.length)
    {
        if (source === 'auto') return null
        return Import.create({ type: 'export', source, fichier: '—', statut: 'vide', message: 'Aucune nouvelle phrase depuis le dernier export.' }) // pas une erreur → « vide »
    }

    const date = new Date().toISOString()
    const texte = JSON.stringify(apprentissages, null, 2)
    const fichiers = { 'apprentissages.json': texte }

    // même étiquette signée que les mises à jour (la "version" est ici la date de l'export)
    const manifest = {
        type: 'apprentissages',
        serveur: SERVEUR,
        version: date,
        depuis: depuis ? depuis.toISOString() : null,
        nbPhrases: apprentissages.length,
        signature: calculerSignature(date, fichiers, process.env.MAJ_SECRET),
    }

    const zip = new AdmZip()
    zip.addFile('data/apprentissages.json', Buffer.from(texte))
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)))

    fs.mkdirSync(EXPORTS, { recursive: true })
    const nom = `apprentissages_${SERVEUR}_${date.slice(0, 16).replace(/[:T]/g, '-')}.zip`
    zip.writeZip(path.join(EXPORTS, nom))

    // le message dit aussi combien de phrases ont été refusées par le filtre, et pourquoi
    const nbRefus = Object.values(refus).reduce((a, b) => a + b, 0)
    const detailRefus = nbRefus ? ` · ${nbRefus} refusée(s) : ` + Object.entries(refus).map(([r, n]) => `${n} ${r}`).join(', ') : ''
    const ligne = await Import.create({
        type: 'export', source, fichier: nom, statut: 'applique',
        nbElements: apprentissages.length,
        message: `${apprentissages.length} phrase(s) exportée(s) sur ${total}${detailRefus}`,
    })
    console.log(`[export] ${nom} : ${ligne.message}`)
    return ligne
}

// ═══ 3. Export automatique ═══
// Toutes les heures, on regarde si le dernier export date de plus de JOURS_ENTRE_EXPORTS jours.

async function verifierExport()
{
    try
    {
        const dernier = await Import.findOne({ type: 'export', statut: 'applique' }).sort({ createdAt: -1 })
        const age = dernier ? (Date.now() - dernier.createdAt.getTime()) / 86400000 : Infinity
        if (age >= JOURS_ENTRE_EXPORTS) await exporterApprentissages('auto')
    } catch (err)
    {
        console.error('[export] erreur :', err.message)
    }
}

function demarrerExports()
{
    fs.mkdirSync(EXPORTS, { recursive: true })
    setInterval(verifierExport, 60 * 60 * 1000) // toutes les heures
    console.log(`[export] export automatique des apprentissages tous les ${JOURS_ENTRE_EXPORTS} jours dans ${EXPORTS}`)
}

module.exports = { demarrerExports, exporterApprentissages, preparerApprentissages, raisonDeRefus, EXPORTS }
