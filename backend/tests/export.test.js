// Tests de l'export des apprentissages et de la sauvegarde de la base (SCRUM-26)
//   - le fichier d'export est signé et ne contient aucune donnée personnelle
//   - une phrase apprise par 2 élèves n'apparaît qu'une fois, avec nbEleves = 2
//   - le 2e export ne reprend pas les phrases déjà exportées
//   - la sauvegarde de la base contient toutes les collections

const os = require('os')
const fs = require('fs')
const path = require('path')

// Réglages AVANT de charger les services
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'export-test-'))
process.env.MAJ_DOSSIER = DOSSIER
process.env.MAJ_SECRET = 'secret_de_test'
process.env.SERVEUR_NOM = 'ecole-test'

require('./setup')
const AdmZip = require('adm-zip')
const User = require('../models/User')
const LearningEntry = require('../models/LearningEntry')
const { exporterApprentissages, EXPORTS } = require('../services/partageApprentissages')
const { calculerSignature } = require('../services/miseAJour')
const { sauvegarderBase } = require('../services/sauvegardeBase')

// ── Helpers ──
const creerEleve = (nom, email) => User.create({ nom, email, password: 'password123' })

const creerPhrase = (userId, phrase, autres = {}) => LearningEntry.create({
    userId,
    phrase,
    traduction: 'traduction',
    langue: 'Espagnol',
    niveau: 'A2',
    theme: 'Restauration',
    pattern: 'Quiero ...',
    source: 'auto',
    ...autres,
})

// Ouvre le zip d'un export et renvoie { manifest, phrases, texte }
const lireExport = (nomFichier) =>
{
    const zip = new AdmZip(path.join(EXPORTS, nomFichier))
    const texte = zip.getEntry('data/apprentissages.json').getData().toString('utf8')
    return { manifest: JSON.parse(zip.getEntry('manifest.json').getData().toString('utf8')), phrases: JSON.parse(texte), texte }
}

beforeAll(() => jest.spyOn(console, 'log').mockImplementation(() => {}))
afterAll(() => fs.rmSync(DOSSIER, { recursive: true, force: true }))

// ════════════════════════════════════════════════════════
describe('Export des apprentissages', () =>
{
    test('le fichier est signé, et la signature correspond au contenu', async () =>
    {
        const eleve = await creerEleve('Sara Test', 'sara@test.com')
        await creerPhrase(eleve._id, 'Quiero pagar con tarjeta')

        const ligne = await exporterApprentissages('manuel')
        const { manifest, texte } = lireExport(ligne.fichier)

        expect(ligne.statut).toBe('applique')
        expect(ligne.fichier).toMatch(/^apprentissages_ecole-test_/)
        expect(manifest.signature).toBe(calculerSignature(manifest.version, { 'apprentissages.json': texte }, 'secret_de_test'))
    })

    test('aucune donnée personnelle dans le fichier', async () =>
    {
        const eleve = await creerEleve('Sara Test', 'sara@test.com')
        await creerPhrase(eleve._id, 'Quiero pagar con tarjeta')

        const ligne = await exporterApprentissages('manuel')
        const { texte } = lireExport(ligne.fichier)

        expect(texte).not.toContain(String(eleve._id)) // pas l'identifiant de l'élève
        expect(texte).not.toContain('sara@test.com')   // pas son e-mail
        expect(texte).not.toContain('userId')
        expect(texte).not.toContain('createdAt')       // pas de date
    })

    test('2 élèves, même phrase → une seule ligne avec nbEleves = 2', async () =>
    {
        const a = await creerEleve('Sara Test', 'sara@test.com')
        const b = await creerEleve('Omar Test', 'omar@test.com')
        await creerPhrase(a._id, 'Quiero pagar con tarjeta')
        await creerPhrase(b._id, 'quiero pagar con tarjeta') // même phrase, minuscule

        const ligne = await exporterApprentissages('manuel')
        const { phrases } = lireExport(ligne.fichier)

        expect(phrases).toHaveLength(1)
        expect(phrases[0].nbEleves).toBe(2)
    })

    test('les phrases refusées par le filtre ne sont pas exportées, et le message dit pourquoi', async () =>
    {
        const eleve = await creerEleve('Sara Test', 'sara@test.com')
        await creerPhrase(eleve._id, 'Quiero pagar con tarjeta')
        await creerPhrase(eleve._id, 'Me llamo Sara y vivo en Rabat')  // présentation + nom
        await creerPhrase(eleve._id, 'Una mesa para dos', { source: 'manuel' })

        const ligne = await exporterApprentissages('manuel')
        const { phrases } = lireExport(ligne.fichier)

        expect(phrases.map(p => p.phrase)).toEqual(['Quiero pagar con tarjeta'])
        expect(ligne.message).toMatch(/1 phrase\(s\) exportée\(s\) sur 3 · 2 refusée\(s\)/)
    })

    test("2e export sans nouvelle phrase → « vide », pas de fichier en double", async () =>
    {
        const eleve = await creerEleve('Sara Test', 'sara@test.com')
        await creerPhrase(eleve._id, 'Quiero pagar con tarjeta')
        await exporterApprentissages('manuel')

        const deuxieme = await exporterApprentissages('manuel')
        expect(deuxieme.statut).toBe('vide')

        // l'export automatique, lui, ne fait rien du tout
        expect(await exporterApprentissages('auto')).toBeNull()
    })
})

// ════════════════════════════════════════════════════════
describe('Sauvegarde de la base', () =>
{
    test('le zip contient chaque collection avec ses documents', async () =>
    {
        const eleve = await creerEleve('Sara Test', 'sara@test.com')
        await creerPhrase(eleve._id, 'Quiero pagar con tarjeta')

        const fichier = await sauvegarderBase()
        const zip = new AdmZip(fichier)
        const noms = zip.getEntries().map(e => e.entryName)

        expect(noms).toEqual(expect.arrayContaining(['users.json', 'learningentries.json']))
        const phrases = JSON.parse(zip.getEntry('learningentries.json').getData().toString('utf8'))
        expect(phrases).toHaveLength(1)
    })
})
