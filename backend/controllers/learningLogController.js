// Gère l'extraction automatique des phrases apprises
// et la récupération du Learning Log de l'utilisateur

const LearningEntry = require('../models/LearningEntry')
const { themeEn } = require('../data/traductionsEn')
const Scenario = require('../models/Scenario')
const { envoyerMessage } = require('../services/aiService')
const { preparerCandidates, nettoyerPattern, ressemblance } = require('../services/extractionPhrases')

const LANGUES_EN = { Anglais: 'English', Espagnol: 'Spanish', Français: 'French', Allemand: 'German', Arabe: 'Arabic', Chinois: 'Chinese', Japonais: 'Japanese', Coréen: 'Korean' }

// Réponse imposée au modèle (option format d'Ollama) : le JSON est toujours lisible
const SCHEMA_EXTRACTION = {
    type: 'object',
    properties: {
        phrases: {
            type: 'array', maxItems: 5,
            items: {
                type: 'object',
                properties: { numero: { type: 'integer' }, phrase: { type: 'string' }, traduction: { type: 'string' }, pattern: { type: 'string' } },
                required: ['numero', 'phrase', 'traduction', 'pattern'],
            },
        },
    },
    required: ['phrases'],
}

// ── POST /api/learning-log/extraire ──
// Analyse une conversation et extrait les phrases importantes
// Appelé automatiquement à la fin de chaque session (clic "Terminer")
const extrairePhrasesApprises = async (req, res) =>
{
    const { conversationId, scenarioId, messages, langue, niveau } = req.body

    if (!messages?.length || !scenarioId)
    {
        return res.status(400).json({ message: 'messages et scenarioId sont requis' })
    }

    try
    {
        // 1. Récupérer les infos du scénario
        const scenario = await Scenario.findById(scenarioId)
        if (!scenario)
        {
            return res.status(404).json({ message: 'Scénario introuvable' })
        }

        // 2. Les phrases candidates : celles de l'apprenant, avec les corrections 💡 du chat
        //    déjà appliquées (le code prépare, le modèle complète seulement)
        const candidates = preparerCandidates(messages, langue)
        if (candidates.length === 0)
        {
            return res.status(201).json({ message: '0 phrase extraite (conversation trop courte)', phrases: [] })
        }

        // 3. Les patterns déjà enregistrés pour cette langue → le modèle les réutilise
        const patternsExistants = await LearningEntry.distinct('pattern', { userId: req.user._id, langue })
        const patternsConnus = patternsExistants.filter(p => p && p !== 'Général')

        // 4. Langue de la traduction = langue de l'interface :
        //    envoyée par le frontend (langueCible), sinon anglais pour qui apprend le français, français pour les autres
        const cible = req.body.langueCible === 'en' || req.body.langueCible === 'fr'
            ? req.body.langueCible
            : (langue === 'Français' ? 'en' : 'fr')
        const nomCible = cible === 'en' ? 'English' : 'French'
        const langueEN = LANGUES_EN[langue] || langue

        // 5. Prompt court (≈ 400 tokens au lieu de ≈ 2 500) + schéma JSON imposé
        const systemPrompt = `You help a learner of ${langueEN} (level ${niveau || 'A1'}). Below are sentences the LEARNER said in the role-play "${scenario.titre}".
Choose the ${Math.min(5, candidates.length)} most useful sentences for real life (skip simple greetings and thanks). For each one, give:
- "numero": its number in the list
- "phrase": the sentence in ${langueEN}. If it still has a mistake (spelling, accent, verb, gender, missing word), write the CORRECT version. Keep the same meaning. If it is correct, copy it.
- "traduction": a natural translation into ${nomCible}, with the same person ("I" stays "I"). Translate the MEANING in this situation, not word by word: the line in brackets is what the other person said just before.
- "pattern": the reusable frame, in ${langueEN}: the fixed beginning + "..." for the part that changes, 2 to 4 words. Examples: "Quiero ...", "I'd like ...", "Je voudrais ...", "Ich möchte ...", "¿Dónde está ...?", "Is there ...?". No frame → "Général".
${patternsConnus.length ? `Patterns already used (reuse one EXACTLY if it fits): ${patternsConnus.slice(0, 15).map(p => `"${p}"`).join(', ')}\n` : ''}Reply only in JSON.`

        // chaque phrase avec, entre crochets, ce que le personnage venait de dire
        // ex : "1. Siento mucho dolor de estómago.  [after: ¿Qué te pasa hoy?]"
        const messageUser = candidates.map((c, i) =>
            `${i + 1}. ${c}${candidates.contextes?.[i] ? `  [after: ${candidates.contextes[i]}]` : ''}`).join('\n')

        let phrasesExtraites = []
        try
        {
            const brut = await envoyerMessage(systemPrompt, [], messageUser, 0.2, 'gpt-4o-mini',
                { format: SCHEMA_EXTRACTION, maxTokens: 600, etiquette: 'learning log' })
            const json = JSON.parse(String(brut).replace(/```json|```/g, '').trim())
            phrasesExtraites = Array.isArray(json?.phrases) ? json.phrases : []
        } catch (err)
        {
            console.warn('[learning log] JSON illisible :', err.message)
        }

        // 6. Vérification par le code
        const vus = new Set()
        phrasesExtraites = phrasesExtraites
            .filter(p => Number.isInteger(p?.numero) && p.numero >= 1 && p.numero <= candidates.length && !vus.has(p.numero) && vus.add(p.numero))
            .map(p =>
            {
                const candidate = candidates[p.numero - 1]
                // une "correction" trop différente de la phrase de l'apprenant = phrase inventée
                // (sa traduction et son pattern ne valent rien non plus) → on l'écarte
                if (!p.phrase || ressemblance(candidate, p.phrase) < 0.4) return null
                const phrase = p.phrase.trim()
                return {
                    phrase,
                    traduction: (p.traduction || '').trim(),
                    pattern: nettoyerPattern(p.pattern, phrase, patternsConnus, langue),
                }
            })
            // pas de traduction, ou "traduction" = la phrase elle-même → inutile
            .filter(p => p && p.traduction && p.traduction.toLowerCase() !== p.phrase.toLowerCase())
            .slice(0, 5)

        // 2e passage : les patterns trouvés DANS cette extraction comptent aussi
        // ("Quiero ..." et "Quiero algunas ..." dans la même conversation → un seul groupe "Quiero ...")
        const tousLesPatterns = [...patternsConnus, ...phrasesExtraites.map(p => p.pattern)]
        phrasesExtraites.forEach(p => { p.pattern = nettoyerPattern(p.pattern, p.phrase, tousLesPatterns, langue) })

        console.log(`[learning log] ${candidates.length} candidates → ${phrasesExtraites.length} phrases`)

        // Mode simulation (script de test) : on renvoie le résultat sans rien enregistrer
        if (req.simulation)
        {
            return res.status(200).json({ candidates, phrases: phrasesExtraites })
        }

        // 7. Dédupliquer — éviter les phrases déjà existantes en BDD
        const entries = []

        for (const p of phrasesExtraites)
        {
            // On vérifie si cette phrase existe déjà pour cet utilisateur + langue
            const existe = await LearningEntry.findOne({
                userId: req.user._id,
                langue,
                phrase: p.phrase.trim(),
            })

            // Si elle existe déjà → on la saute
            if (existe) continue

            entries.push({
                userId: req.user._id,
                phrase: p.phrase.trim(),
                traduction: p.traduction.trim(),
                langue,
                niveau: niveau || 'A1',
                theme: scenario.theme,
                scenarioTitre: scenario.titre,
                conversationId: conversationId || null,
                source: 'auto',
                pattern: p.pattern || 'Général',
            })
        }

        if (entries.length > 0)
        {
            await LearningEntry.insertMany(entries)
        }

        res.status(201).json({
            message: `${entries.length} phrases extraites et sauvegardées ✅`,
            phrases: entries,
        })

    } catch (err)
    {
        console.error('Erreur extraction phrases :', err.message)
        res.status(500).json({ message: 'Erreur serveur' })
    }
}

// ── GET /api/learning-log ──
// Récupère toutes les phrases apprises de l'utilisateur
// Avec filtres optionnels : langue, theme, niveau
const getLearningLog = async (req, res) =>
{
    try
    {
        const { langue, theme, niveau } = req.query

        // Construire le filtre dynamiquement selon les paramètres reçus
        const filtre = { userId: req.user._id }
        if (langue) filtre.langue = langue
        if (theme) filtre.theme = theme
        if (niveau) filtre.niveau = niveau

        const entries = await LearningEntry.find(filtre)
            .sort({ createdAt: -1 }) // Plus récentes en premier

        // themeEn = thème en anglais (interface EN)
        res.json({ entries: entries.map(e => ({ ...e.toObject(), themeEn: themeEn(e.theme) })) })

    } catch (err)
    {
        res.status(500).json({ message: 'Erreur serveur' })
    }
}

// ── POST /api/learning-log ──
// Ajoute manuellement une phrase au Learning Log
const ajouterPhraseManuelle = async (req, res) =>
{
    const { phrase, traduction, langue, theme, pattern } = req.body

    if (!phrase || !traduction || !langue)
    {
        return res.status(400).json({ message: 'phrase, traduction et langue sont requis' })
    }

    try
    {
        // Récupérer le niveau de l'user pour cette langue
        const niveauUser = req.user.langues?.find(l => l.langue === langue)?.niveau || 'A1'

        const entry = new LearningEntry({
            userId: req.user._id,
            phrase: phrase.trim(),
            traduction: traduction.trim(),
            langue,
            niveau: niveauUser,
            theme: theme || 'Général',
            pattern: pattern?.trim() || 'Général',
            scenarioTitre: 'Ajout manuel',
            source: 'manuel',
        })

        await entry.save()
        res.status(201).json({ message: 'Phrase ajoutée ✅', entry })

    } catch (err)
    {
        res.status(500).json({ message: 'Erreur serveur' })
    }
}

// ── DELETE /api/learning-log/:id ──
// Supprime une entrée du Learning Log
const supprimerPhrase = async (req, res) =>
{
    try
    {
        const entry = await LearningEntry.findOneAndDelete({
            _id: req.params.id,
            userId: req.user._id, // Sécurité — seul le propriétaire peut supprimer
        })

        if (!entry)
        {
            return res.status(404).json({ message: 'Entrée introuvable' })
        }

        res.json({ message: 'Phrase supprimée ✅' })

    } catch (err)
    {
        res.status(500).json({ message: 'Erreur serveur' })
    }
}

module.exports = {
    extrairePhrasesApprises,
    getLearningLog,
    ajouterPhraseManuelle,
    supprimerPhrase,
}