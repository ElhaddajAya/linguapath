// services/aiService.js
// Service IA unique de LinguaTalk : remplace openaiService.js
// Même fonction envoyerMessage() qu'avant → dans les controllers, on change seulement la ligne d'import.
//
// 3 modes possibles :
//   - "local" : modèle local avec Ollama (Gemma 4), fonctionne sans internet
//   - "cloud" : OpenAI (GPT-4o mini), comme dans la V1
//   - "auto"  : avant chaque appel, on regarde s'il y a internet → cloud si oui, local sinon
//
// Variables dans .env :
//   AI_PROVIDER=auto                      (auto | local | cloud)
//   OLLAMA_URL=http://localhost:11434
//   OLLAMA_MODEL=gemma4:e2b
//   OPENAI_API_KEY=sk-...                 (seulement pour le mode cloud)

// ── Réglages ─────────────────────────────────────────────────────
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434'
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'gemma4:e2b'

// Nombre de threads CPU pour Ollama (facultatif, dans .env : OLLAMA_NUM_THREAD=2)
// Sur la station (i5-6500, 4 cœurs), 2 threads écrivent ~4 fois plus vite que 4 (mesuré le 14/12).
// Vide = Ollama choisit tout seul.
const OLLAMA_NUM_THREAD = Number(process.env.OLLAMA_NUM_THREAD) || undefined

// Le mode actuel. On le garde dans une variable pour pouvoir le changer
// depuis la page admin, sans redémarrer le serveur.
let modeIA = process.env.AI_PROVIDER || 'auto'

// Pour ne pas tester internet à chaque message, on garde le résultat 30 secondes
let dernierTestInternet = { date: 0, ok: false }

// Le client OpenAI est créé seulement si on en a besoin
// (sinon, sans clé API, il plante au démarrage du serveur hors ligne)
let clientOpenAI = null

// ── Changer / lire le mode (utilisé par la page admin) ───────────
const changerModeIA = (nouveauMode) =>
{
    if (!['auto', 'local', 'cloud'].includes(nouveauMode))
    {
        throw new Error('Mode IA invalide : auto, local ou cloud')
    }
    modeIA = nouveauMode
}

const lireModeIA = () => modeIA

// ── Est-ce qu'on a internet ? ────────────────────────────────────
// On essaie de joindre OpenAI en 2 secondes max.
const internetDisponible = async () =>
{
    // Résultat encore récent → on le réutilise
    if (Date.now() - dernierTestInternet.date < 30000)
    {
        return dernierTestInternet.ok
    }

    let ok = false
    try
    {
        await fetch('https://api.openai.com/v1/models', {
            method: 'HEAD',
            signal: AbortSignal.timeout(2000),
        })
        ok = true // on a eu une réponse (même une erreur 401) → internet marche
    } catch
    {
        ok = false
    }

    dernierTestInternet = { date: Date.now(), ok }
    return ok
}

// Décide quel fournisseur utiliser pour cet appel
const choisirFournisseur = async () =>
{
    if (modeIA === 'local') return 'local'
    if (modeIA === 'cloud') return 'cloud'
    // Mode auto
    const avecInternet = await internetDisponible()
    return avecInternet && process.env.OPENAI_API_KEY ? 'cloud' : 'local'
}

// ── Construire la liste des messages (même format qu'avant) ──────
const construireMessages = (systemPrompt, historique, messageUser) => [
    { role: 'system', content: systemPrompt },
    ...historique.map(m => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.contenu,
    })),
    { role: 'user', content: messageUser },
]

// ── Ligne de log détaillée pour un appel local ──
// Ollama renvoie ses propres mesures (en nanosecondes) : on sépare
//   - l'attente (la demande attendait son tour : Ollama traite une demande à la fois sur CPU)
//   - la lecture du prompt (proportionnelle au nombre de tokens du prompt)
//   - l'écriture de la réponse
function logAppelLocal(etiquette, debut, stats)
{
    const s = (ns) => ((ns || 0) / 1e9).toFixed(1)
    const total = (Date.now() - debut) / 1000
    if (!stats?.total_duration)
    {
        console.log(`[IA locale] ${etiquette} → ${total.toFixed(1)} s`)
        return
    }
    // total_duration d'Ollama compte aussi le temps passé dans SA file d'attente
    // → attente = temps total - (chargement + lecture du prompt + écriture de la réponse)
    const travail = ((stats.load_duration || 0) + (stats.prompt_eval_duration || 0) + (stats.eval_duration || 0)) / 1e9
    const attente = Math.max(0, total - travail)
    console.log(`[IA locale] ${etiquette} → ${total.toFixed(1)} s ` +
        `(attente ${attente.toFixed(1)} s | prompt ${stats.prompt_eval_count || 0} tokens en ${s(stats.prompt_eval_duration)} s ` +
        `| réponse ${stats.eval_count || 0} tokens en ${s(stats.eval_duration)} s` +
        `${stats.load_duration > 1e9 ? ` | chargement ${s(stats.load_duration)} s` : ''})`)
}

// ── Appel au modèle LOCAL (Ollama) ───────────────────────────────
const appelerOllama = async (messages, temperature, options = {}) =>
{
    const reponse = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: OLLAMA_MODEL,
            messages,
            stream: false,
            think: false,          // pas de "réflexion" à voix haute → plus rapide
            keep_alive: -1,        // le modèle reste en mémoire (pas de rechargement de 50 s)
            format: options.format, // optionnel : un schéma JSON pour forcer un JSON valide
            options: {
                temperature,
                num_predict: options.maxTokens || 400, // longueur max de la réponse
                num_ctx: 4096,                         // taille de la "mémoire" du modèle
                num_thread: OLLAMA_NUM_THREAD,
            },
        }),
    })

    if (!reponse.ok)
    {
        throw new Error(`Ollama a répondu ${reponse.status} : ${await reponse.text()}`)
    }

    const donnees = await reponse.json()
    return { texte: donnees.message.content, stats: donnees }
}

// ── Appel au modèle EN LIGNE (OpenAI), comme dans la V1 ──────────
const appelerOpenAI = async (messages, temperature, model, options = {}) =>
{
    if (!clientOpenAI)
    {
        const OpenAI = require('openai')
        clientOpenAI = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    }

    let tentative = 0
    while (tentative < 3)
    {
        try
        {
            const completion = await clientOpenAI.chat.completions.create({
                model,
                messages,
                temperature,
                max_tokens: options.maxTokens || 1000,
                // Si on demande un JSON, OpenAI peut aussi le forcer
                ...(options.format ? { response_format: { type: 'json_object' } } : {}),
            })
            return completion.choices[0].message.content
        } catch (err)
        {
            tentative++
            const onReessaie = (err.status === 429 || err.status === 503) && tentative < 3
            if (onReessaie)
            {
                await new Promise(r => setTimeout(r, 1000)) // on attend 1 s
                continue
            }
            throw new Error(`OpenAI error: ${err.message}`)
        }
    }
}

// ── Fonction principale (même signature que dans la V1) ──────────
// options (facultatif) : { format: <schéma JSON>, maxTokens: <nombre> }
const envoyerMessage = async (
    systemPrompt,
    historique = [],
    messageUser,
    temperature = 1,
    model = 'gpt-4o-mini',
    options = {}
) =>
{
    const messages = construireMessages(systemPrompt, historique, messageUser)
    const fournisseur = await choisirFournisseur()

    if (fournisseur === 'local')
    {
        // une ligne dans le terminal du backend pour chaque appel → on voit que le modèle local répond, et en combien de temps
        const debut = Date.now()
        const { texte, stats } = await appelerOllama(messages, temperature, options)
        logAppelLocal(options.etiquette || OLLAMA_MODEL, debut, stats)
        return texte
    }

    // Mode cloud : si internet coupe en plein appel et qu'on est en "auto",
    // on bascule sur le modèle local au lieu d'afficher une erreur
    try
    {
        const debut = Date.now()
        const reponse = await appelerOpenAI(messages, temperature, model, options)
        console.log(`[IA cloud] ${model} → ${((Date.now() - debut) / 1000).toFixed(1)} s`)
        return reponse
    } catch (err)
    {
        if (modeIA === 'auto')
        {
            console.warn('OpenAI indisponible, bascule sur le modèle local :', err.message)
            dernierTestInternet = { date: Date.now(), ok: false }
            return (await appelerOllama(messages, temperature, options)).texte
        }
        throw err
    }
}

// ── Version "mot par mot" (streaming), pour l'affichage progressif ──
// onMorceau(texte) est appelé à chaque nouveau bout de texte.
// La fonction renvoie le texte complet à la fin.
const envoyerMessageStream = async (systemPrompt, historique = [], messageUser, onMorceau, temperature = 1, options = {}) =>
{
    const messages = construireMessages(systemPrompt, historique, messageUser)
    const fournisseur = await choisirFournisseur()
    const debut = Date.now()

    // Mode cloud : pas de mot par mot pour l'instant
    // → j'envoie toute la réplique d'un coup, comme un seul gros "morceau"
    if (fournisseur === 'cloud')
    {
        const texte = await appelerOpenAI(messages, temperature, 'gpt-4o-mini', options)
        console.log(`[IA cloud] gpt-4o-mini (stream) → ${((Date.now() - debut) / 1000).toFixed(1)} s`)
        onMorceau(texte)
        return texte
    }

    // Mode local : Ollama envoie le texte petit à petit
    const reponse = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: OLLAMA_MODEL,
            messages,
            stream: true,
            think: false,
            keep_alive: -1,
            options: { temperature, num_predict: options.maxTokens || 400, num_ctx: 4096, num_thread: OLLAMA_NUM_THREAD },
        }),
    })

    if (!reponse.ok)
    {
        throw new Error(`Ollama a répondu ${reponse.status}`)
    }

    // Ollama envoie une ligne JSON par morceau de texte
    const lecteur = reponse.body.getReader()
    const decodeur = new TextDecoder()
    let reste = ''
    let texteComplet = ''
    let statsStream = null

    while (true)
    {
        const { done, value } = await lecteur.read()
        if (done) break

        reste += decodeur.decode(value, { stream: true })
        const lignes = reste.split('\n')
        reste = lignes.pop() // la dernière ligne peut être incomplète, je la garde pour après

        for (const ligne of lignes)
        {
            if (!ligne.trim()) continue
            const objet = JSON.parse(ligne)
            if (objet.done) statsStream = objet   // le dernier morceau contient les mesures d'Ollama
            const morceau = objet.message?.content || ''
            if (morceau)
            {
                texteComplet += morceau
                onMorceau(morceau)
            }
        }
    }

    logAppelLocal(options.etiquette || `${OLLAMA_MODEL} (stream)`, debut, statsStream)
    return texteComplet
}

// ── Charger le modèle au démarrage du serveur ────────────────────
// Le premier appel prend du temps (chargement du modèle en mémoire).
// On le fait une fois au démarrage, comme ça le premier apprenant n'attend pas.
const prechargerModele = async () =>
{
    if (modeIA === 'cloud') return
    try
    {
        await fetch(`${OLLAMA_URL}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // sans prompt = juste charger, avec les mêmes réglages que nos appels (sinon Ollama recharge au 1er message)
            body: JSON.stringify({ model: OLLAMA_MODEL, keep_alive: -1, options: { num_ctx: 4096, num_thread: OLLAMA_NUM_THREAD } }),
        })
        console.log(`Modèle local ${OLLAMA_MODEL} chargé en mémoire ✅`)
    } catch (err)
    {
        console.warn('Impossible de charger le modèle local :', err.message)
    }
}

module.exports = {
    envoyerMessage,
    envoyerMessageStream,
    prechargerModele,
    changerModeIA,
    lireModeIA,
}