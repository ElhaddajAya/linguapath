// Tests des mises à jour par fichiers (SCRUM-26) : le serveur installe-t-il un colis correctement ?
//   - un bon colis est appliqué (ajout, modification, élément caché)
//   - un colis modifié, trop ancien ou incomplet est rejeté
//   - si l'installation casse au milieu, la base est remise comme avant
//
// On utilise la base MongoDB temporaire de setup.js, et un dossier temporaire pour les fichiers.

const os = require('os')
const fs = require('fs')
const path = require('path')

// Le dossier des mises à jour et le secret DOIVENT être réglés avant de charger le service
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'maj-test-'))
process.env.MAJ_DOSSIER = DOSSIER
process.env.MAJ_SECRET = 'secret_de_test'

require('./setup')
const AdmZip = require('adm-zip')
const Scenario = require('../models/Scenario')
const Import = require('../models/Import')
const { importerManuellement, calculerSignature } = require('../services/miseAJour')

// Les dossiers que le serveur crée normalement au démarrage
for (const d of ['arrivee', 'traites', 'rejetes', 'sauvegardes']) fs.mkdirSync(path.join(DOSSIER, d), { recursive: true })

// ── Helper : un scénario complet (tous les champs obligatoires) ──
const scenario = (cle, autres = {}) => ({
    cle,
    titre: 'À la boulangerie',
    langue: 'Allemand',
    theme: 'Restauration',
    description: 'Acheter du pain',
    systemPrompt: 'Tu es un boulanger.',
    ...autres,
})

// ── Helper : fabrique un colis .zip signé, comme le fait l'équipe ──
// "signature" peut être remplacée pour simuler un faux colis
const fabriquerColis = (version, scenarios, { signature } = {}) =>
{
    const texte = JSON.stringify(scenarios)
    const manifest = {
        version,
        description: 'test',
        signature: signature || calculerSignature(version, { 'scenarios.json': texte }, process.env.MAJ_SECRET),
    }
    const zip = new AdmZip()
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest)))
    zip.addFile('data/scenarios.json', Buffer.from(texte))
    return zip.toBuffer()
}

// Pas de logs pendant les tests
beforeAll(() => jest.spyOn(console, 'log').mockImplementation(() => {}))
afterAll(() => fs.rmSync(DOSSIER, { recursive: true, force: true }))

// ════════════════════════════════════════════════════════
describe('Un bon colis', () =>
{
    test('ajoute un nouveau scénario et écrit une ligne « appliqué » dans l\'historique', async () =>
    {
        const ligne = await importerManuellement('maj_1.0.0.zip', fabriquerColis('1.0.0', [scenario('boulangerie')]))

        expect(ligne.statut).toBe('applique')
        expect(ligne.nbElements).toBe(1)
        expect(await Scenario.countDocuments({ cle: 'boulangerie' })).toBe(1)
        // le fichier est rangé dans "traites"
        expect(fs.readdirSync(path.join(DOSSIER, 'traites')).some(f => f.endsWith('maj_1.0.0.zip'))).toBe(true)
    })

    test('même cle → le scénario est modifié, pas ajouté une 2e fois', async () =>
    {
        await importerManuellement('a.zip', fabriquerColis('1.0.0', [scenario('boulangerie')]))
        await importerManuellement('b.zip', fabriquerColis('1.1.0', [scenario('boulangerie', { titre: 'Bäckerei' })]))

        const tous = await Scenario.find({ cle: 'boulangerie' })
        expect(tous).toHaveLength(1)
        expect(tous[0].titre).toBe('Bäckerei')
    })

    test('"actif": false → le scénario est caché (pas supprimé)', async () =>
    {
        await importerManuellement('a.zip', fabriquerColis('1.0.0', [scenario('boulangerie')]))
        await importerManuellement('b.zip', fabriquerColis('1.1.0', [{ cle: 'boulangerie', actif: false }]))

        const s = await Scenario.findOne({ cle: 'boulangerie' })
        expect(s).not.toBeNull()
        expect(s.actif).toBe(false)
    })
})

// ════════════════════════════════════════════════════════
describe('Un colis refusé', () =>
{
    test('signature fausse (colis modifié ou pas de nous) → rejeté, rien n\'est installé', async () =>
    {
        const ligne = await importerManuellement('faux.zip', fabriquerColis('1.0.0', [scenario('x')], { signature: 'abc' }))

        expect(ligne.statut).toBe('rejete')
        expect(ligne.message).toMatch(/Signature fausse/)
        expect(await Scenario.countDocuments()).toBe(0)
        expect(fs.readdirSync(path.join(DOSSIER, 'rejetes')).some(f => f.endsWith('faux.zip'))).toBe(true)
    })

    test('version déjà installée → rejeté', async () =>
    {
        await importerManuellement('a.zip', fabriquerColis('1.0.0', [scenario('a')]))
        const ligne = await importerManuellement('a2.zip', fabriquerColis('1.0.0', [scenario('b')]))

        expect(ligne.statut).toBe('rejete')
        expect(ligne.message).toMatch(/déjà installée/)
    })

    test('1.10.0 est bien plus récente que 1.9.0 (comparaison nombre par nombre)', async () =>
    {
        await importerManuellement('a.zip', fabriquerColis('1.9.0', [scenario('a')]))
        const ligne = await importerManuellement('b.zip', fabriquerColis('1.10.0', [scenario('b')]))

        expect(ligne.statut).toBe('applique')
    })

    test('champ obligatoire manquant → rejeté avec le nom du champ', async () =>
    {
        const incomplet = scenario('a')
        delete incomplet.titre
        const ligne = await importerManuellement('a.zip', fabriquerColis('1.0.0', [incomplet]))

        expect(ligne.statut).toBe('rejete')
        expect(ligne.message).toMatch(/il manque titre/)
    })

    test("un fichier qui n'est pas un .zip est refusé tout de suite", async () =>
    {
        await expect(importerManuellement('notes.txt', Buffer.from('bonjour'))).rejects.toThrow('.zip')
    })
})

// ════════════════════════════════════════════════════════
describe('Retour en arrière', () =>
{
    test("erreur au milieu de l'installation → la base est remise comme avant", async () =>
    {
        // un scénario déjà présent avant la mise à jour
        await importerManuellement('a.zip', fabriquerColis('1.0.0', [scenario('ancien')]))

        // le 1er élément est bon, le 2e a un niveau qui n'existe pas → la base refuse au milieu
        const ligne = await importerManuellement('b.zip', fabriquerColis('1.1.0', [
            scenario('nouveau'),
            scenario('casse', { niveauMin: 'Z9' }),
        ]))

        expect(ligne.statut).toBe('annule')
        expect(ligne.message).toMatch(/remise comme avant/)
        expect(await Scenario.countDocuments({ cle: 'ancien' })).toBe(1)  // l'ancien est toujours là
        expect(await Scenario.countDocuments({ cle: 'nouveau' })).toBe(0) // le 1er élément a été enlevé
        expect(await Import.countDocuments({ statut: 'applique' })).toBe(1)
    })
})
