// ═══════════════════════════════════════════════════════════════
// Mises à jour par fichiers (SCRUM-18 et SCRUM-19) — version simple
//
// L'idée : on dépose un fichier .zip dans le dossier "maj/arrivee".
// Toutes les 30 secondes, le serveur regarde ce dossier. S'il trouve un fichier :
//   1. il le VÉRIFIE (il s'ouvre ? il vient de nous ? nouvelle version ? contenu correct ?)
//   2. il fait une SAUVEGARDE de la base
//   3. il APPLIQUE la mise à jour (ajoute ou modifie les scénarios et les quiz)
//      → si ça casse au milieu, il remet la sauvegarde
//   4. il RANGE le fichier dans "traites" ou "rejetes" et l'écrit dans l'historique
//
// Le format du fichier est expliqué dans docs/FORMAT_MISE_A_JOUR.md
// ═══════════════════════════════════════════════════════════════

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const AdmZip = require('adm-zip')
const Import = require('../models/Import')
const Scenario = require('../models/Scenario')
const Quiz = require('../models/Quiz')

// ── Réglages ──
// Le dossier principal : ~/linguapath/maj sur la station (modifiable dans le .env avec MAJ_DOSSIER)
const DOSSIER = process.env.MAJ_DOSSIER || path.join(__dirname, '..', '..', 'maj')
const ARRIVEE = path.join(DOSSIER, 'arrivee')         // on dépose les fichiers ici
const TRAITES = path.join(DOSSIER, 'traites')         // fichiers appliqués
const REJETES = path.join(DOSSIER, 'rejetes')         // fichiers refusés
const SAUVEGARDES = path.join(DOSSIER, 'sauvegardes') // copie de la base avant chaque mise à jour

// Pour chaque fichier du .zip : la collection à mettre à jour et les champs obligatoires
const CONTENUS = {
    'scenarios.json': { modele: Scenario, obligatoires: ['cle', 'titre', 'langue', 'theme', 'description', 'systemPrompt'] },
    'quiz.json': { modele: Quiz, obligatoires: ['cle', 'langue', 'niveau', 'question', 'options', 'reponseCorrecte'] },
}

// ── La signature ──
// On mélange le mot de passe secret (MAJ_SECRET, dans le .env) avec la version et le contenu.
// Le résultat est un code : sans le mot de passe, impossible de fabriquer le bon code.
function calculerSignature(version, fichiers, secret)
{
    const hmac = crypto.createHmac('sha256', secret)
    hmac.update(version)
    for (const nom of Object.keys(fichiers).sort()) hmac.update(nom + fichiers[nom])
    return hmac.digest('hex')
}

// Compare 2 versions "1.10.0" et "1.9.0" nombre par nombre (pas comme du texte)
function versionPlusGrande(a, b)
{
    const pa = a.split('.').map(Number)
    const pb = b.split('.').map(Number)
    for (let i = 0; i < 3; i++)
    {
        if (pa[i] !== pb[i]) return pa[i] > pb[i]
    }
    return false // même version
}

// ═══ 1. VÉRIFIER ═══
// Renvoie { manifest, donnees } si tout est bon, sinon lance une erreur avec la raison
async function verifier(cheminZip)
{
    // le .zip s'ouvre ?
    let zip
    try { zip = new AdmZip(cheminZip) }
    catch { throw new Error('Le fichier .zip ne s\'ouvre pas.') }

    // on lit le manifest (l'étiquette) et les fichiers de contenu
    const lire = (nom) => zip.getEntry(nom)?.getData().toString('utf8')
    const texteManifest = lire('manifest.json')
    if (!texteManifest) throw new Error('Il manque manifest.json.')
    let manifest
    try { manifest = JSON.parse(texteManifest) }
    catch { throw new Error('manifest.json n\'est pas du JSON valide.') }

    const fichiers = {}
    for (const nom of Object.keys(CONTENUS))
    {
        const texte = lire(`data/${nom}`)
        if (texte) fichiers[nom] = texte
    }
    if (Object.keys(fichiers).length === 0) throw new Error('Aucun contenu (ni scenarios.json, ni quiz.json).')

    // il vient de nous ? (la signature)
    const secret = process.env.MAJ_SECRET
    if (!secret) throw new Error('MAJ_SECRET manque dans le .env du serveur.')
    if (manifest.signature !== calculerSignature(String(manifest.version), fichiers, secret))
        throw new Error('Signature fausse : le fichier ne vient pas de nous, ou il a été modifié.')

    // c'est une nouvelle version ?
    if (!/^\d+\.\d+\.\d+$/.test(manifest.version || '')) throw new Error('Version mal écrite (exemple : 1.0.0).')
    // (seulement les imports : un export n'a pas de version de contenu)
    const derniere = await Import.findOne({ statut: 'applique', type: { $ne: 'export' } }).sort({ createdAt: -1 })
    if (derniere && !versionPlusGrande(manifest.version, derniere.version))
        throw new Error(`Version ${manifest.version} déjà installée ou plus ancienne (dernière : ${derniere.version}).`)

    // le contenu est correct ? (du JSON, une liste, et chaque élément a ses champs obligatoires)
    const donnees = {}
    for (const [nom, texte] of Object.entries(fichiers))
    {
        let liste
        try { liste = JSON.parse(texte) }
        catch { throw new Error(`${nom} n'est pas du JSON valide.`) }
        if (!Array.isArray(liste)) throw new Error(`${nom} doit contenir une liste.`)

        liste.forEach((element, i) =>
        {
            // un élément à cacher a juste besoin de sa cle
            const champs = element.actif === false ? ['cle'] : CONTENUS[nom].obligatoires
            const manquants = champs.filter(c => element[c] === undefined || element[c] === '')
            if (manquants.length) throw new Error(`${nom}, élément ${i + 1} : il manque ${manquants.join(', ')}.`)
        })
        donnees[nom] = liste
    }
    return { manifest, donnees }
}

// ═══ 2. SAUVEGARDER et RESTAURER ═══
// On garde une copie de chaque collection dans un fichier JSON
async function sauvegarder(dossier)
{
    fs.mkdirSync(dossier, { recursive: true })
    for (const [nom, { modele }] of Object.entries(CONTENUS))
    {
        const documents = await modele.find().lean()
        fs.writeFileSync(path.join(dossier, nom), JSON.stringify(documents))
    }
}

// Retour en arrière : on vide chaque collection et on remet la copie
async function restaurer(dossier)
{
    for (const [nom, { modele }] of Object.entries(CONTENUS))
    {
        const documents = JSON.parse(fs.readFileSync(path.join(dossier, nom), 'utf8'))
        await modele.deleteMany({})
        if (documents.length) await modele.insertMany(documents)
    }
}

// ═══ 3. APPLIQUER ═══
// Chaque élément : modifié s'il existe déjà (même cle), ajouté sinon, caché si "actif": false
async function appliquer(donnees)
{
    const bilan = []
    let total = 0 // nombre total d'éléments touchés
    for (const [nom, liste] of Object.entries(donnees))
    {
        const { modele } = CONTENUS[nom]
        let ajoutes = 0, modifies = 0, caches = 0

        for (const element of liste)
        {
            const existe = await modele.exists({ cle: element.cle })
            if (element.actif === false)
            {
                if (existe) { await modele.updateOne({ cle: element.cle }, { actif: false }); caches++ }
            } else if (existe)
            {
                await modele.updateOne({ cle: element.cle }, { ...element, actif: true })
                modifies++
            } else
            {
                await modele.create(element)
                ajoutes++
            }
        }
        bilan.push(`${nom} : ${ajoutes} ajouté(s), ${modifies} modifié(s), ${caches} caché(s)`)
        total += ajoutes + modifies + caches
    }
    return { texte: bilan.join(' · '), total }
}

// ═══ Le traitement complet d'un fichier ═══
// source = 'auto' (dossier arrivee) ou 'manuel' (bouton de la page admin)
// Renvoie la ligne d'historique créée
async function traiterFichier(nomFichier, source = 'auto')
{
    const chemin = path.join(ARRIVEE, nomFichier)
    const ranger = (dossier) => fs.renameSync(chemin, path.join(dossier, `${Date.now()}_${nomFichier}`))
    console.log(`[mise à jour] ${nomFichier} : début`)

    // 1. vérifier
    let manifest, donnees
    try
    {
        ({ manifest, donnees } = await verifier(chemin))
    } catch (err)
    {
        const ligne = await Import.create({ fichier: nomFichier, source, statut: 'rejete', message: err.message })
        ranger(REJETES)
        console.log(`[mise à jour] ${nomFichier} : REJETÉ — ${err.message}`)
        return ligne
    }

    // 2. sauvegarder, puis 3. appliquer (et remettre la sauvegarde si ça casse)
    const dossierSauvegarde = path.join(SAUVEGARDES, `${Date.now()}_v${manifest.version}`)
    try
    {
        await sauvegarder(dossierSauvegarde)
        const bilan = await appliquer(donnees)
        const ligne = await Import.create({ fichier: nomFichier, source, version: manifest.version, description: manifest.description, statut: 'applique', message: bilan.texte, nbElements: bilan.total })
        ranger(TRAITES)
        console.log(`[mise à jour] ${nomFichier} : APPLIQUÉ — ${bilan.texte}`)
        return ligne
    } catch (err)
    {
        await restaurer(dossierSauvegarde)
        const ligne = await Import.create({ fichier: nomFichier, source, version: manifest.version, statut: 'annule', message: `Erreur : ${err.message}. La base a été remise comme avant.` })
        ranger(REJETES)
        console.log(`[mise à jour] ${nomFichier} : ANNULÉ — ${err.message} (base remise comme avant)`)
        return ligne
    }
}

// ═══ Regarder le dossier "arrivee" ═══
let occupe = false // pour ne jamais traiter 2 fichiers en même temps

async function verifierDossier()
{
    if (occupe) return 0
    occupe = true
    let nombre = 0
    try
    {
        for (const nom of fs.readdirSync(ARRIVEE))
        {
            if (!nom.endsWith('.zip')) continue
            // fichier modifié il y a moins de 5 s : il est peut-être encore en train d'être copié
            if (Date.now() - fs.statSync(path.join(ARRIVEE, nom)).mtimeMs < 5000) continue
            await traiterFichier(nom)
            nombre++
        }
    } catch (err)
    {
        console.error('[mise à jour] erreur :', err.message)
    }
    occupe = false
    return nombre
}

// ═══ Bouton de la page admin : importer un .zip envoyé depuis le navigateur ═══
// Le fichier est posé dans "arrivee" puis traité tout de suite (mêmes vérifications qu'un colis normal)
async function importerManuellement(nomOriginal, contenu)
{
    const nom = path.basename(nomOriginal || '')
    if (!nom.endsWith('.zip')) throw new Error('Le fichier doit être un .zip')

    while (occupe) await new Promise(r => setTimeout(r, 500)) // attendre si un autre fichier est en cours
    occupe = true
    try
    {
        fs.writeFileSync(path.join(ARRIVEE, nom), contenu)
        return await traiterFichier(nom, 'manuel')
    } finally
    {
        occupe = false
    }
}

// Au démarrage du serveur : créer les dossiers, puis regarder "arrivee" toutes les 30 secondes
function demarrerMisesAJour()
{
    for (const dossier of [ARRIVEE, TRAITES, REJETES, SAUVEGARDES]) fs.mkdirSync(dossier, { recursive: true })
    setInterval(verifierDossier, 30 * 1000)
    console.log(`[mise à jour] le dossier ${ARRIVEE} est vérifié toutes les 30 s`)
}

module.exports = { demarrerMisesAJour, verifierDossier, importerManuellement, calculerSignature, CONTENUS }
