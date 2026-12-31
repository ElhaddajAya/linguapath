// Tests des règles écrites dans le code (SCRUM-26) : pas besoin de l'IA ni de la base de données.
//   1. les fautes fréquentes que le code trouve tout seul (sans le modèle)
//   2. la traduction des explications en anglais (interface EN)
//   3. le filtre des phrases avant l'export (vie privée)
//   4. la signature des fichiers (mises à jour et exports)

const { chercherFautesFrequentes, traduireExplication } = require('../controllers/chatController')
const { raisonDeRefus } = require('../services/partageApprentissages')
const { calculerSignature } = require('../services/miseAJour')

// ════════════════════════════════════════════════════════
describe('Fautes fréquentes trouvées par le code', () =>
{
    // Pour chaque cas : le message de l'élève, la langue, et la correction attendue
    const cas = [
        ['I want a orange juice', 'Anglais', 'a orange', 'an orange'],
        ['Thanks you very much', 'Anglais', 'Thanks you', 'Thank you'], // la majuscule est gardée,
        ['Una agua, por favor', 'Espagnol', 'Una agua', 'Un agua'],
        ['Una mesa para deux personne', 'Français', 'deux personne', 'deux personnes'],
        ['Ich möchte ein Brezel', 'Allemand', 'ein Brezel', 'eine Brezel'],
        ['Ich möchte ein Kaffee', 'Allemand', 'ein Kaffee', 'einen Kaffee'],
    ]

    test.each(cas)('« %s » (%s) → %s devient %s', (message, langue, faux, correct) =>
    {
        const fautes = chercherFautesFrequentes(message, langue)
        expect(fautes).toEqual(expect.arrayContaining([expect.objectContaining({ correct })]))
        expect(fautes.find(f => f.correct === correct).faux.toLowerCase()).toBe(faux.toLowerCase())
    })

    test('une phrase correcte ne donne aucune faute', () =>
    {
        expect(chercherFautesFrequentes('I want an orange juice, thank you', 'Anglais')).toEqual([])
        expect(chercherFautesFrequentes('Ich möchte eine Brezel und einen Kaffee', 'Allemand')).toEqual([])
    })
})

// ════════════════════════════════════════════════════════
describe('Explications en anglais', () =>
{
    test("interface EN → l'explication est traduite", () =>
    {
        expect(traduireExplication({ explication: 'orthographe' }, 'en').explication).toBe('spelling')
        expect(traduireExplication({ explication: 'accord (« Brezel » est féminin)' }, 'en').explication)
            .toBe('agreement ("Brezel" is feminine)')
    })

    test('interface FR → on ne change rien', () =>
    {
        expect(traduireExplication({ explication: 'orthographe' }, 'fr').explication).toBe('orthographe')
    })
})

// ════════════════════════════════════════════════════════
describe("Filtre avant l'export des apprentissages", () =>
{
    const nomsEleves = new Set(['aya', 'haddaj'])
    const phrase = (texte, source = 'auto') => ({ phrase: texte, source })

    test('une phrase normale est gardée', () =>
    {
        expect(raisonDeRefus(phrase('Quiero pagar con tarjeta'), nomsEleves)).toBeNull()
    })

    test.each([
        ['Je voudrais un café', 'manuel', 'ajoutée à la main (pas vérifiée)'],
        ['Hola', 'auto', 'trop courte ou trop longue'],
        ['Mon email est aya@test.com merci', 'auto', 'donnée personnelle'],
        ['Mon numéro est 06 12 34 56 78', 'auto', 'donnée personnelle'],
        ['Regardez www.exemple.com maintenant', 'auto', 'donnée personnelle'],
        ['My name is Sara, nice to meet you', 'auto', 'présentation personnelle'],
        ['Ich wohne in Berlin seit zwei Jahren', 'auto', 'présentation personnelle'],
        ['Bonjour, je suis Aya et je cherche un appartement', 'auto', "nom d'un élève"],
    ])('« %s » (%s) → refusée : %s', (texte, source, raison) =>
    {
        expect(raisonDeRefus(phrase(texte, source), nomsEleves)).toBe(raison)
    })
})

// ════════════════════════════════════════════════════════
describe('Signature des fichiers', () =>
{
    const fichiers = { 'scenarios.json': '[{"cle":"a"}]' }

    test('même contenu + même secret → même signature', () =>
    {
        expect(calculerSignature('1.0.0', fichiers, 'secret')).toBe(calculerSignature('1.0.0', fichiers, 'secret'))
    })

    test('un seul caractère changé → signature différente', () =>
    {
        const modifie = { 'scenarios.json': '[{"cle":"b"}]' }
        expect(calculerSignature('1.0.0', modifie, 'secret')).not.toBe(calculerSignature('1.0.0', fichiers, 'secret'))
    })

    test('un autre secret → signature différente (impossible de fabriquer un faux colis)', () =>
    {
        expect(calculerSignature('1.0.0', fichiers, 'autre')).not.toBe(calculerSignature('1.0.0', fichiers, 'secret'))
    })
})
