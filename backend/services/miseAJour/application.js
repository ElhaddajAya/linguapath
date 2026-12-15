// Sauvegarde, application et retour en arrière d'une mise à jour (SCRUM-18)
//
// On travaille directement sur les collections MongoDB (sans passer par Mongoose)
// parce que tout a déjà été vérifié avant (verification.js), et pour pouvoir
// remettre EXACTEMENT les mêmes documents (mêmes _id) en cas de retour en arrière.

const fs = require('fs')
const path = require('path')
const { EJSON } = require('mongoose').mongo.BSON   // JSON qui garde les _id et les dates

// Les champs qu'un fichier de mise à jour a le droit d'écrire (le reste est ignoré)
const CHAMPS = {
    scenarios: ['titre', 'titreEn', 'langue', 'theme', 'description', 'descriptionEn', 'niveauMin', 'niveauMax',
        'emoji', 'systemPrompt', 'promptLocal', 'etapes', 'horsLigne', 'actif'],
    quiz: ['langue', 'niveau', 'question', 'options', 'reponseCorrecte', 'questionEn', 'optionsEn', 'actif'],
}

// Valeurs par défaut d'un NOUVEL élément (les mêmes que dans les modèles Mongoose)
const DEFAUTS = {
    scenarios: { titreEn: '', descriptionEn: '', niveauMin: 'A1', niveauMax: 'C2', emoji: '💬', promptLocal: '', etapes: [], horsLigne: true, actif: true },
    quiz: { questionEn: '', actif: true },
}

// Ne garder que les champs autorisés
function choisirChamps(element, nom)
{
    const resultat = {}
    for (const champ of CHAMPS[nom])
    {
        if (element[champ] !== undefined) resultat[champ] = element[champ]
    }
    return resultat
}

// ── 1. Sauvegarde : une copie de chaque collection concernée, en fichier ──
async function sauvegarder(collections, dossier)
{
    fs.mkdirSync(dossier, { recursive: true })
    for (const [nom, collection] of Object.entries(collections))
    {
        const documents = await collection.find({}).toArray()
        fs.writeFileSync(path.join(dossier, `${nom}.json`), EJSON.stringify(documents, { relaxed: false }))
    }
}

// ── 2. Retour en arrière : on remet chaque collection exactement comme dans la sauvegarde ──
async function restaurer(collections, dossier)
{
    for (const [nom, collection] of Object.entries(collections))
    {
        const fichier = path.join(dossier, `${nom}.json`)
        if (!fs.existsSync(fichier)) continue
        const documents = EJSON.parse(fs.readFileSync(fichier, 'utf8'), { relaxed: false })
        await collection.deleteMany({})
        if (documents.length) await collection.insertMany(documents)
    }
}

// ── 3. Application : chaque élément est mis à jour s'il existe (même cle), ajouté sinon ──
// collections : { scenarios: collectionMongo, quiz: collectionMongo }
// donnees     : { scenarios: [...], quiz: [...] } (déjà vérifiées)
// Renvoie un bilan : { scenarios: { ajoutes, misAJour, desactives }, quiz: {...} }
async function appliquer(collections, donnees)
{
    const bilan = {}
    const maintenant = new Date()

    for (const [nom, liste] of Object.entries(donnees))
    {
        const collection = collections[nom]
        const compte = { ajoutes: 0, misAJour: 0, desactives: 0 }

        for (const element of liste)
        {
            const champs = choisirChamps(element, nom)
            const existant = await collection.findOne({ cle: element.cle })

            if (element.actif === false)
            {
                // désactiver sans supprimer (on garde l'historique des apprenants)
                if (existant)
                {
                    await collection.updateOne({ cle: element.cle }, { $set: { actif: false, updatedAt: maintenant } })
                    compte.desactives++
                }
                continue
            }

            if (existant)
            {
                await collection.updateOne({ cle: element.cle }, { $set: { ...champs, actif: true, updatedAt: maintenant } })
                compte.misAJour++
            } else
            {
                await collection.insertOne({ ...DEFAUTS[nom], ...champs, cle: element.cle, createdAt: maintenant, updatedAt: maintenant, __v: 0 })
                compte.ajoutes++
            }
        }
        bilan[nom] = compte
    }
    return bilan
}

// Le bilan en une phrase pour l'historique : "2 scénarios (1 ajouté, 1 mis à jour), 10 questions (10 mises à jour)"
function resumerBilan(bilan)
{
    const noms = { scenarios: ['scénario', 'scénarios'], quiz: ['question', 'questions'] }
    return Object.entries(bilan).map(([nom, c]) =>
    {
        const total = c.ajoutes + c.misAJour + c.desactives
        const e = nom === 'quiz' ? 'e' : ''                       // "question" est féminin
        const pluriel = (n) => (n > 1 ? 's' : '')
        const details = [
            c.ajoutes && `${c.ajoutes} ajouté${e}${pluriel(c.ajoutes)}`,
            c.misAJour && `${c.misAJour} mis${e}${e && pluriel(c.misAJour)} à jour`,
            c.desactives && `${c.desactives} désactivé${e}${pluriel(c.desactives)}`,
        ].filter(Boolean).join(', ')
        return `${total} ${noms[nom][total > 1 ? 1 : 0]}${details ? ` (${details})` : ''}`
    }).join(', ')
}

module.exports = { sauvegarder, restaurer, appliquer, resumerBilan, choisirChamps }
