// Les 10 vérifications d'un fichier de mise à jour (docs/FORMAT_MISE_A_JOUR.md, partie 7)
// Règle d'or : on vérifie TOUT avant de toucher à la base. Une seule erreur = fichier rejeté.

const fs = require('fs')
const AdmZip = require('adm-zip')
const { sha256, signatureValide } = require('./signature')
const { SECRET, FORMATS_CONNUS, TYPES_CONNUS } = require('./config')

const NIVEAUX = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
const LANGUES = ['Anglais', 'Espagnol', 'Français', 'Allemand', 'Arabe', 'Chinois', 'Japonais', 'Coréen']
const MOTIF_CLE = /^[a-z0-9]+(-[a-z0-9]+)*$/   // minuscules, chiffres et tirets

// Une erreur de vérification : un code (pour la page admin) + un message lisible
class ErreurVerification extends Error
{
    constructor(code, message)
    {
        super(message)
        this.code = code
    }
}
const rejeter = (code, message) => { throw new ErreurVerification(code, message) }

// "1.10.0" > "1.9.3" → compare nombre par nombre (et pas comme du texte)
function comparerVersions(a, b)
{
    const pa = String(a).split('.').map(Number)
    const pb = String(b).split('.').map(Number)
    for (let i = 0; i < 3; i++)
    {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0)
    }
    return 0
}

// ── Règles par type d'élément ──
// Renvoie la liste des problèmes d'UN élément (vide = élément correct)
function problemesScenario(s)
{
    const p = []
    if (!s || typeof s !== 'object') return ['ce n\'est pas un objet']
    if (!MOTIF_CLE.test(s.cle || '')) p.push('cle absente ou mal écrite')
    if (s.actif === false) return p                      // désactivation : seule la cle compte
    for (const champ of ['titre', 'theme', 'description', 'systemPrompt'])
    {
        if (typeof s[champ] !== 'string' || !s[champ].trim()) p.push(`${champ} manquant`)
    }
    if (!LANGUES.includes(s.langue)) p.push('langue inconnue')
    if (s.niveauMin && !NIVEAUX.includes(s.niveauMin)) p.push('niveauMin invalide')
    if (s.niveauMax && !NIVEAUX.includes(s.niveauMax)) p.push('niveauMax invalide')
    if (s.etapes && (!Array.isArray(s.etapes) || s.etapes.some(e => typeof e !== 'string'))) p.push('etapes invalides')
    return p
}

function problemesQuestion(q)
{
    const p = []
    if (!q || typeof q !== 'object') return ['ce n\'est pas un objet']
    if (!MOTIF_CLE.test(q.cle || '')) p.push('cle absente ou mal écrite')
    if (q.actif === false) return p
    if (!LANGUES.includes(q.langue)) p.push('langue inconnue')
    if (!NIVEAUX.includes(q.niveau)) p.push('niveau invalide')
    if (typeof q.question !== 'string' || !q.question.trim()) p.push('question manquante')
    if (!Array.isArray(q.options) || q.options.length < 2) p.push('au moins 2 options')
    else if (!Number.isInteger(q.reponseCorrecte) || q.reponseCorrecte < 0 || q.reponseCorrecte >= q.options.length)
        p.push('reponseCorrecte ne correspond à aucune option')
    if (q.optionsEn && (!Array.isArray(q.optionsEn) || q.optionsEn.length !== (q.options || []).length))
        p.push('optionsEn n\'a pas le même nombre d\'options')
    return p
}

// Quel fichier de data/ contient quoi
const FICHIERS_DATA = {
    'data/scenarios.json': { nom: 'scenarios', verifier: problemesScenario },
    'data/quiz.json': { nom: 'quiz', verifier: problemesQuestion },
}

// ── La vérification complète ──
// cheminZip : le fichier (déjà copié dans "en-cours")
// derniereVersion(type) : la dernière version appliquée pour ce type (ou null)
// Renvoie { manifest, donnees: { scenarios: [...], quiz: [...] } } ou lance une ErreurVerification
async function verifierFichier(cheminZip, derniereVersion)
{
    // 1. Le .zip s'ouvre
    let zip
    try
    {
        zip = new AdmZip(cheminZip)
        zip.getEntries()
    } catch
    {
        rejeter('ZIP_ILLISIBLE', 'Le fichier .zip ne s\'ouvre pas (abîmé ou pas un vrai .zip).')
    }
    const lire = (chemin) =>
    {
        const entree = zip.getEntry(chemin)
        return entree && !entree.isDirectory ? entree.getData() : null
    }

    // 2. manifest.json existe et est du JSON valide
    const brutManifest = lire('manifest.json')
    if (!brutManifest) rejeter('MANIFEST_ABSENT', 'Pas de manifest.json dans le .zip.')
    let manifest
    try { manifest = JSON.parse(brutManifest.toString('utf8')) }
    catch { rejeter('MANIFEST_INVALIDE', 'manifest.json n\'est pas du JSON valide.') }
    if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.fichiers))
        rejeter('MANIFEST_INVALIDE', 'manifest.json : il manque la liste "fichiers".')

    // 3. format connu
    if (!FORMATS_CONNUS.includes(manifest.format))
        rejeter('FORMAT_INCONNU', `Format ${manifest.format} inconnu (ce serveur connaît : ${FORMATS_CONNUS.join(', ')}).`)

    // 4. signature
    if (!SECRET) rejeter('SIGNATURE_INVALIDE', 'Ce serveur n\'a pas de clé MAJ_SECRET : impossible de vérifier la signature.')
    if (!signatureValide(manifest, SECRET))
        rejeter('SIGNATURE_INVALIDE', 'La signature ne correspond pas : le fichier ne vient pas de l\'équipe LinguaTalk, ou le manifest a été modifié.')

    // 5. type connu
    if (!TYPES_CONNUS.includes(manifest.type)) rejeter('TYPE_INCONNU', `Type "${manifest.type}" inconnu.`)

    // 6. version plus grande que la dernière appliquée
    if (!/^\d+\.\d+\.\d+$/.test(manifest.version || '')) rejeter('MANIFEST_INVALIDE', 'Version mal écrite (attendu : 1.2.0).')
    const derniere = await derniereVersion(manifest.type)
    if (derniere && comparerVersions(manifest.version, derniere) <= 0)
        rejeter('VERSION_DEJA_APPLIQUEE', `Version ${manifest.version} déjà appliquée ou plus ancienne (dernière : ${derniere}).`)

    const donnees = {}
    for (const f of manifest.fichiers)
    {
        // 7. le fichier existe et a la bonne empreinte
        const contenu = lire(f.chemin)
        if (!contenu) rejeter('FICHIER_MANQUANT', `${f.chemin} est dans le manifest mais pas dans le .zip.`)
        if (sha256(contenu) !== f.sha256) rejeter('FICHIER_ABIME', `${f.chemin} est abîmé (empreinte différente).`)

        const regles = FICHIERS_DATA[f.chemin]
        if (!regles) rejeter('MANIFEST_INVALIDE', `${f.chemin} : fichier inconnu pour le type "${manifest.type}".`)

        // 8. JSON valide, avec le bon nombre d'éléments
        let liste
        try { liste = JSON.parse(contenu.toString('utf8')) }
        catch { rejeter('JSON_INVALIDE', `${f.chemin} n'est pas du JSON valide.`) }
        if (!Array.isArray(liste)) rejeter('JSON_INVALIDE', `${f.chemin} doit contenir une liste.`)
        if (Number.isInteger(f.elements) && f.elements !== liste.length)
            rejeter('JSON_INVALIDE', `${f.chemin} : ${liste.length} éléments au lieu de ${f.elements}.`)

        // 9. chaque élément est correct, et pas deux fois la même cle
        const cles = new Set()
        liste.forEach((el, i) =>
        {
            const problemes = regles.verifier(el)
            if (cles.has(el?.cle)) problemes.push('cle en double dans le fichier')
            cles.add(el?.cle)
            if (problemes.length)
                rejeter('ELEMENT_INVALIDE', `${f.chemin}, élément ${i + 1} (${el?.cle || 'sans cle'}) : ${problemes.join(', ')}.`)
        })
        donnees[regles.nom] = liste
    }
    if (Object.keys(donnees).length === 0) rejeter('MANIFEST_INVALIDE', 'Aucun fichier de données dans le manifest.')

    // 10. assez d'espace disque pour la sauvegarde (on demande 3 fois la taille du .zip + 50 Mo)
    try
    {
        const disque = await fs.promises.statfs(require('path').dirname(cheminZip))
        const libre = disque.bavail * disque.bsize
        const besoin = fs.statSync(cheminZip).size * 3 + 50 * 1024 * 1024
        if (libre < besoin) rejeter('ESPACE_INSUFFISANT', `Pas assez d'espace disque (${Math.round(libre / 1e6)} Mo libres).`)
    } catch (err)
    {
        if (err instanceof ErreurVerification) throw err   // statfs indisponible → on ne bloque pas
    }

    return { manifest, donnees }
}

module.exports = { verifierFichier, ErreurVerification, comparerVersions, problemesScenario, problemesQuestion }
