// Tests du service IA (SCRUM-26) : est-ce que le bon modèle est appelé selon le mode ?
//   - local  → toujours Ollama (le modèle sur le serveur)
//   - auto   → OpenAI s'il y a internet, Ollama sinon, et Ollama si OpenAI tombe en plein appel
//   - stream → le texte arrive morceau par morceau
//
// On ne contacte JAMAIS le vrai Ollama ni le vrai OpenAI : on remplace fetch et la librairie openai par des faux.
// Ces tests n'ont pas besoin de la base de données.

// ── Faux client OpenAI ──
// "mockCreer" = la fausse fonction chat.completions.create (Jest exige que son nom commence par "mock")
const mockCreer = jest.fn()
jest.mock('openai', () => jest.fn().mockImplementation(() => ({ chat: { completions: { create: mockCreer } } })))

// ── Une fausse réponse d'Ollama (non stream) ──
const reponseOllama = (texte) => ({
    ok: true,
    json: async () => ({ message: { content: texte } }),
})

// ── Une fausse réponse d'Ollama en stream : une ligne JSON par morceau ──
const reponseOllamaStream = (morceaux) =>
{
    const lignes = morceaux.map(m => JSON.stringify({ message: { content: m } }) + '\n')
    lignes.push(JSON.stringify({ done: true }) + '\n')
    let i = 0
    return {
        ok: true,
        body: {
            getReader: () => ({
                read: async () => i < lignes.length
                    ? { done: false, value: new TextEncoder().encode(lignes[i++]) }
                    : { done: true },
            }),
        },
    }
}

// Charge une copie neuve du service avec le mode demandé
// (le mode et le test d'internet sont gardés en mémoire dans le module → on repart de zéro à chaque test)
const chargerService = (mode) =>
{
    jest.resetModules()
    process.env.AI_PROVIDER = mode
    return require('../services/aiService')
}

beforeEach(() =>
{
    global.fetch = jest.fn()
    mockCreer.mockReset()
    process.env.OPENAI_API_KEY = 'test_fake_openai_key'
    jest.spyOn(console, 'log').mockImplementation(() => {})   // pas de logs pendant les tests
    jest.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

// ════════════════════════════════════════════════════════
describe('Mode local', () =>
{
    test('appelle Ollama et renvoie sa réponse', async () =>
    {
        const ia = chargerService('local')
        fetch.mockResolvedValueOnce(reponseOllama('Hola, ¿qué desea?'))

        const texte = await ia.envoyerMessage('Tu es un vendeur.', [], 'Hola')

        expect(texte).toBe('Hola, ¿qué desea?')
        expect(fetch).toHaveBeenCalledTimes(1)                 // pas de test d'internet en mode local
        expect(fetch.mock.calls[0][0]).toMatch(/\/api\/chat$/) // c'est bien Ollama
        expect(mockCreer).not.toHaveBeenCalled()                   // OpenAI n'est jamais appelé
    })

    test("envoie l'historique dans le bon format (system, user, assistant, user)", async () =>
    {
        const ia = chargerService('local')
        fetch.mockResolvedValueOnce(reponseOllama('ok'))

        await ia.envoyerMessage('prompt', [{ role: 'user', contenu: 'a' }, { role: 'assistant', contenu: 'b' }], 'c')

        const corps = JSON.parse(fetch.mock.calls[0][1].body)
        expect(corps.messages.map(m => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
        expect(corps.messages[3].content).toBe('c')
    })

    test("lance une erreur claire si Ollama répond une erreur", async () =>
    {
        const ia = chargerService('local')
        fetch.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'model not found' })

        await expect(ia.envoyerMessage('p', [], 'm')).rejects.toThrow('Ollama a répondu 500')
    })
})

// ════════════════════════════════════════════════════════
describe('Mode auto', () =>
{
    test("sans internet → Ollama", async () =>
    {
        const ia = chargerService('auto')
        fetch
            .mockRejectedValueOnce(new Error('pas de réseau'))   // le test d'internet échoue
            .mockResolvedValueOnce(reponseOllama('réponse locale'))

        expect(await ia.envoyerMessage('p', [], 'm')).toBe('réponse locale')
        expect(mockCreer).not.toHaveBeenCalled()
    })

    test("avec internet → OpenAI", async () =>
    {
        const ia = chargerService('auto')
        fetch.mockResolvedValueOnce({ ok: true })            // le test d'internet réussit
        mockCreer.mockResolvedValueOnce({ choices: [{ message: { content: 'réponse cloud' } }] })

        expect(await ia.envoyerMessage('p', [], 'm')).toBe('réponse cloud')
        expect(fetch).toHaveBeenCalledTimes(1)               // seulement le test d'internet, pas Ollama
    })

    test("internet coupe pendant l'appel → bascule sur Ollama au lieu d'une erreur", async () =>
    {
        const ia = chargerService('auto')
        fetch
            .mockResolvedValueOnce({ ok: true })                 // au début, internet marche
            .mockResolvedValueOnce(reponseOllama('secours local'))
        mockCreer.mockRejectedValueOnce(new Error('connexion perdue'))

        expect(await ia.envoyerMessage('p', [], 'm')).toBe('secours local')
    })

    test("le résultat du test d'internet est gardé (pas un test à chaque message)", async () =>
    {
        const ia = chargerService('auto')
        fetch
            .mockRejectedValueOnce(new Error('pas de réseau'))
            .mockResolvedValueOnce(reponseOllama('1'))
            .mockResolvedValueOnce(reponseOllama('2'))

        await ia.envoyerMessage('p', [], 'm')
        await ia.envoyerMessage('p', [], 'm')

        expect(fetch).toHaveBeenCalledTimes(3) // 1 test d'internet + 2 appels à Ollama
    })
})

// ════════════════════════════════════════════════════════
describe('Changer de mode', () =>
{
    test('accepte auto, local et cloud', () =>
    {
        const ia = chargerService('local')
        ia.changerModeIA('cloud')
        expect(ia.lireModeIA()).toBe('cloud')
    })

    test('refuse un mode inconnu', () =>
    {
        const ia = chargerService('local')
        expect(() => ia.changerModeIA('gpu')).toThrow('Mode IA invalide')
    })
})

// ════════════════════════════════════════════════════════
describe('Réponse mot par mot (stream)', () =>
{
    test('envoie chaque morceau et renvoie le texte complet', async () =>
    {
        const ia = chargerService('local')
        fetch.mockResolvedValueOnce(reponseOllamaStream(['Gerne', ', eine ', 'Brezel.']))
        const morceaux = []

        const texte = await ia.envoyerMessageStream('p', [], 'm', (m) => morceaux.push(m))

        expect(morceaux).toEqual(['Gerne', ', eine ', 'Brezel.'])
        expect(texte).toBe('Gerne, eine Brezel.')
    })
})
