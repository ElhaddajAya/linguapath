// Import automatique des mises à jour (SCRUM-18 et SCRUM-19)
//
//   Clé USB / dossier "arrivee"
//        → copier/déplacer dans "en-cours"
//        → vérifier (verification.js)          ✗ → "rejetes"
//        → sauvegarder la base (application.js)
//        → appliquer                            ✗ → remettre la sauvegarde → "rejetes"
//        → "traites" + historique + log
//
// Un seul fichier à la fois (file d'attente), même si plusieurs arrivent ensemble.

const fs = require('fs')
const path = require('path')
const chokidar = require('chokidar')
const Import = require('../../models/Import')
const Scenario = require('../../models/Scenario')
const Quiz = require('../../models/Quiz')
const { DOSSIERS, DOSSIERS_USB, MOTIF_NOM } = require('./config')
const { sha256 } = require('./signature')
const { verifierFichier, ErreurVerification, comparerVersions } = require('./verification')
const { sauvegarder, restaurer, appliquer, resumerBilan } = require('./application')
const { journal } = require('./journal')

// Les collections qu'une mise à jour de type "contenu" peut modifier
const collections = () => ({ scenarios: Scenario.collection, quiz: Quiz.collection })

// ── Petits outils ──
function preparerDossiers()
{
    for (const dossier of Object.values(DOSSIERS)) fs.mkdirSync(dossier, { recursive: true })
}

// Déplace un fichier dans un dossier ; si le nom existe déjà, on ajoute la date devant
function ranger(chemin, dossier)
{
    let cible = path.join(dossier, path.basename(chemin))
    if (fs.existsSync(cible)) cible = path.join(dossier, `${Date.now()}_${path.basename(chemin)}`)
    fs.renameSync(chemin, cible)
    return cible
}

// La dernière version appliquée pour un type (ou null)
async function derniereVersion(type)
{
    const appliques = await Import.find({ type, statut: 'applique' }).select('version')
    return appliques.map(i => i.version).sort(comparerVersions).pop() || null
}

// ── Le traitement d'UN fichier ──
async function traiterFichier(cheminSource, source)
{
    const nom = path.basename(cheminSource)

    // seuls les fichiers "linguatalk-maj_<type>_<version>_<date>.zip" nous intéressent
    if (!MOTIF_NOM.test(nom))
    {
        if (source !== 'usb') journal(`${nom} ignoré (le nom ne suit pas le format linguatalk-maj_…zip)`)
        return
    }
    if (!fs.existsSync(cheminSource)) return

    // même fichier déjà appliqué (ex : la clé USB reste branchée et le serveur redémarre) → on ignore
    const empreinte = sha256(fs.readFileSync(cheminSource))
    if (await Import.exists({ empreinte, statut: 'applique' }))
    {
        journal(`${nom} déjà appliqué, ignoré`)
        if (source !== 'usb') ranger(cheminSource, DOSSIERS.traites)
        return
    }

    // 1. vers "en-cours" : on COPIE depuis la clé USB (on ne la modifie jamais), on DÉPLACE sinon
    const cheminTravail = path.join(DOSSIERS.enCours, nom)
    if (source === 'usb') fs.copyFileSync(cheminSource, cheminTravail)
    else fs.renameSync(cheminSource, cheminTravail)

    const historique = await Import.create({ fichier: nom, empreinte, source, statut: 'en_cours' })
    journal(`${nom} : début du traitement (source : ${source})`)

    // 2. vérifier
    let manifest, donnees
    try
    {
        ({ manifest, donnees } = await verifierFichier(cheminTravail, derniereVersion))
        Object.assign(historique, { type: manifest.type, version: manifest.version, description: manifest.description || '' })
        journal(`${nom} : vérifications OK (version ${manifest.version})`)
    } catch (err)
    {
        const code = err instanceof ErreurVerification ? err.code : 'ERREUR_INCONNUE'
        Object.assign(historique, { statut: 'rejete', code, message: err.message, fin: new Date() })
        await historique.save()
        ranger(cheminTravail, DOSSIERS.rejetes)
        journal(`${nom} : REJETÉ [${code}] ${err.message}`, 'ERREUR')
        return
    }

    // 3. sauvegarder, puis 4. appliquer (avec retour en arrière si ça casse)
    const dossierSauvegarde = path.join(DOSSIERS.sauvegardes, `${new Date().toISOString().replace(/[:.]/g, '-')}_${nom.replace(/\.zip$/, '')}`)
    try
    {
        await sauvegarder(collections(), dossierSauvegarde)
        historique.sauvegarde = dossierSauvegarde
        await historique.save()
        journal(`${nom} : sauvegarde faite (${path.basename(dossierSauvegarde)})`)

        const bilan = await appliquer(collections(), donnees)
        Object.assign(historique, { statut: 'applique', message: resumerBilan(bilan), fin: new Date() })
        await historique.save()
        ranger(cheminTravail, DOSSIERS.traites)
        journal(`${nom} : APPLIQUÉ — ${historique.message}`)
    } catch (err)
    {
        journal(`${nom} : erreur pendant l'application (${err.message}) → retour en arrière`, 'ERREUR')
        try
        {
            if (fs.existsSync(dossierSauvegarde)) await restaurer(collections(), dossierSauvegarde)
            journal(`${nom} : base remise comme avant`)
        } catch (errRestauration)
        {
            journal(`${nom} : ÉCHEC du retour en arrière (${errRestauration.message}) — sauvegarde : ${dossierSauvegarde}`, 'ERREUR')
        }
        Object.assign(historique, { statut: 'annule', code: 'ERREUR_APPLICATION', message: `Erreur pendant l'application : ${err.message}. La base a été remise comme avant.`, fin: new Date() })
        await historique.save()
        if (fs.existsSync(cheminTravail)) ranger(cheminTravail, DOSSIERS.rejetes)
    }
}

// ── File d'attente : un seul fichier à la fois ──
let file = Promise.resolve()
function ajouterALaFile(chemin, source)
{
    file = file
        .then(() => traiterFichier(chemin, source))
        .catch(err => journal(`${path.basename(chemin)} : erreur inattendue (${err.message})`, 'ERREUR'))
    return file
}

// ── Au démarrage : un fichier resté dans "en-cours" = le serveur s'est arrêté pendant un import ──
async function reprendreApresCoupure()
{
    for (const nom of fs.readdirSync(DOSSIERS.enCours))
    {
        const chemin = path.join(DOSSIERS.enCours, nom)
        const historique = await Import.findOne({ fichier: nom, statut: 'en_cours' }).sort({ createdAt: -1 })
        journal(`${nom} : import interrompu (arrêt du serveur) → retour en arrière`, 'ERREUR')
        if (historique?.sauvegarde && fs.existsSync(historique.sauvegarde))
        {
            await restaurer(collections(), historique.sauvegarde)
        }
        if (historique)
        {
            Object.assign(historique, { statut: 'annule', code: 'INTERROMPU', message: 'Le serveur s\'est arrêté pendant l\'import. La base a été remise comme avant.', fin: new Date() })
            await historique.save()
        }
        ranger(chemin, DOSSIERS.rejetes)
    }
    // les lignes "en_cours" sans fichier (cas rare) sont fermées aussi
    await Import.updateMany({ statut: 'en_cours' }, { $set: { statut: 'annule', code: 'INTERROMPU', message: 'Import interrompu.', fin: new Date() } })
}

// ── Surveillance du dossier "arrivee" et des clés USB ──
async function demarrerMisesAJour()
{
    preparerDossiers()
    await reprendreApresCoupure()

    // attendre que la copie soit finie avant de lire le fichier (2 s sans changement)
    const options = { ignoreInitial: false, awaitWriteFinish: { stabilityThreshold: 2000, pollInterval: 300 } }

    chokidar.watch(DOSSIERS.arrivee, { ...options, depth: 0 })
        .on('add', chemin => ajouterALaFile(chemin, 'dossier'))
        .on('error', err => journal(`surveillance du dossier : ${err.message}`, 'ERREUR'))
    journal(`surveillance du dossier ${DOSSIERS.arrivee}`)

    if (DOSSIERS_USB.length)
    {
        chokidar.watch(DOSSIERS_USB, { ...options, depth: 4, ignored: (p, stats) => stats?.isFile() && !p.endsWith('.zip') })
            .on('add', chemin => ajouterALaFile(chemin, 'usb'))
            .on('error', err => journal(`surveillance USB : ${err.message}`, 'ERREUR'))
        journal(`surveillance des clés USB dans ${DOSSIERS_USB.join(', ')}`)
    }
}

// Bouton de secours de la page admin : relancer la lecture du dossier "arrivee"
async function scannerArrivee()
{
    const fichiers = fs.readdirSync(DOSSIERS.arrivee).filter(n => MOTIF_NOM.test(n))
    for (const nom of fichiers) ajouterALaFile(path.join(DOSSIERS.arrivee, nom), 'admin')
    await file
    return fichiers.length
}

module.exports = { demarrerMisesAJour, traiterFichier, ajouterALaFile, scannerArrivee, reprendreApresCoupure, derniereVersion }
