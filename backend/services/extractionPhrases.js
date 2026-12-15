// Préparation des phrases du Learning Log (adaptée au petit modèle local)
//
// Avant : on donnait toute la conversation au modèle avec un long prompt (≈ 2 500 tokens),
// et il devait tout faire seul : choisir, vérifier, corriger, traduire, trouver un pattern.
// Résultat : des phrases avec fautes, des traductions inutiles, des "patterns" = la phrase entière.
//
// Maintenant : le CODE prépare (phrases de l'apprenant + corrections 💡 déjà trouvées dans le chat),
// le MODÈLE complète seulement (correction restante, traduction, pattern),
// et le CODE vérifie le résultat (pattern, doublons, phrase inventée).

const { decouperPhrases, ressemblance, chercherFautesFrequentes } = require('../controllers/chatController')

// ── 1. Les corrections 💡 écrites par le chat sous chaque message de l'apprenant ──
// '💡 Correction : "serveza" → "cerveza" — orthographe'  →  { faux: 'serveza', correct: 'cerveza' }
function lireCorrections(texteReponse)
{
    const corrections = []
    const regle = /💡\s*Correction\s*:\s*"(.+?)"\s*→\s*"(.+?)"/g
    let m
    while ((m = regle.exec(texteReponse || '')) !== null)
    {
        corrections.push({ faux: m[1], correct: m[2] })
    }
    return corrections
}

// Applique les corrections à la phrase de l'apprenant ("Quiero una serveza" → "Quiero una cerveza")
function appliquerCorrections(texte, corrections)
{
    let resultat = texte
    for (const { faux, correct } of corrections)
    {
        if (resultat.includes(faux)) resultat = resultat.replace(faux, correct)
    }
    return resultat
}

// Nombre de "mots" : pour le chinois / japonais (pas d'espaces), on compte ~2 caractères par mot
function compterMots(phrase)
{
    const mots = phrase.match(/\p{L}+/gu) || []
    const sansEspaces = /[぀-ヿ一-鿿가-힯]/.test(phrase)
    return sansEspaces ? Math.ceil(phrase.replace(/\s/g, '').length / 2) : mots.length
}

// Mots "utiles" : plus de 2 lettres (on ne compte pas "s", "il", "un", "de"…)
// "Oui, s'il vous plaît" → 2 (vous, plaît) : trop basique · "La cuenta, por favor" → 3 : gardée
function motsUtiles(phrase)
{
    if (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(phrase)) return compterMots(phrase)
    // on ne compte pas le "oui / non" du début ("Oui, s'il vous plaît" → "s'il vous plaît")
    const sansOuiNon = phrase.replace(/^\s*(oui|non|sí|si|no|yes|ja|nein)(?!\p{L})[,.!]?\s*/iu, '')
    return (sansOuiNon.match(/\p{L}+/gu) || []).filter(m => m.length > 2).length
}

// Dernière phrase d'une réplique (souvent la question à laquelle l'apprenant répond), 80 caractères max
function derniereQuestionOuPhrase(texte)
{
    const phrases = decouperPhrases((texte || '').trim())
    return (phrases[phrases.length - 1] || '').slice(0, 80)
}

// Questions sur la langue elle-même ("¿Cómo se dice...?") : utiles dans le chat, pas à apprendre par cœur
const QUESTION_SUR_LA_LANGUE = /c[oó]mo se dice|how do you say|what does .+ mean|comment (on )?dit|que veut dire|wie sagt man|was bedeutet/i

// ── 2. Les phrases candidates : celles de l'apprenant, corrigées, ni trop courtes ni trop longues ──
function preparerCandidates(messages, langue, maximum = 10)
{
    const candidates = []
    const contextes = []   // la réplique du personnage juste avant chaque phrase (pour bien traduire)
    const dejaVues = new Set()

    messages.forEach((m, i) =>
    {
        if (m.role !== 'user' || !m.contenu) return
        if (m.contenu.startsWith('__SUGGESTIONS_ONLY__') || m.contenu.startsWith('Begin the scenario now')) return

        // les corrections sont dans la réponse du chat juste après ce message
        const suivant = messages[i + 1]
        const corrections = suivant?.role === 'assistant' ? lireCorrections(suivant.contenu) : []
        const texte = appliquerCorrections(m.contenu, corrections)

        // ce que le personnage venait de dire (sans les lignes 💡), pour donner le contexte au modèle
        const precedent = messages[i - 1]?.role === 'assistant' ? messages[i - 1].contenu : ''
        const avant = derniereQuestionOuPhrase(precedent.split('\n').filter(l => !l.trim().startsWith('💡')).join(' '))

        for (let phrase of decouperPhrases(texte))
        {
            // + les fautes sûres du dictionnaire du chat ("Cest" → "C'est", "jamon" → "jamón"…)
            phrase = appliquerCorrections(phrase, chercherFautesFrequentes(phrase, langue))

            // mot répété par erreur : "es es todo" → "es todo"
            phrase = phrase.replace(/(^|\s)(\p{L}+)\s+\2(?=\s|[.,!?]|$)/giu, '$1$2').trim()

            const nbMots = compterMots(phrase)
            if (nbMots < 3 || nbMots > 14) continue           // trop court ou trop long
            if (motsUtiles(phrase) < 3) continue              // trop basique ("Sí, por favor", "Oui, s'il vous plaît")
            if (QUESTION_SUR_LA_LANGUE.test(phrase)) continue

            const cle = phrase.toLowerCase().replace(/[^\p{L}\s]/gu, '').trim()
            if (dejaVues.has(cle)) continue
            dejaVues.add(cle)

            // presque la même phrase qu'avant (l'apprenant a reformulé) → on garde la plus longue
            const proche = candidates.findIndex(c => ressemblance(c, phrase) >= 0.8)
            if (proche >= 0)
            {
                if (phrase.length > candidates[proche].length) { candidates[proche] = phrase; contextes[proche] = avant }
                continue
            }
            candidates.push(phrase)
            contextes.push(avant)
        }
    })

    const resultat = candidates.slice(0, maximum)
    resultat.contextes = contextes.slice(0, maximum)
    return resultat
}

// ── 3. Nettoyage du pattern donné par le modèle ──
// La partie fixe du début : "Quiero pagar con ... , por favor" → "quiero pagar con"
const debutFixe = (pattern) => (pattern || '').split('...')[0].trim().toLowerCase()
const sansPonctuation = (t) => (t || '').toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim()

// Les morceaux fixes d'un pattern ("Quiero", "con tarjeta") se trouvent-ils dans la phrase, dans l'ordre ?
function partiesFixesPresentes(pattern, phraseSimple)
{
    let position = 0
    for (const partie of pattern.split('...').map(sansPonctuation).filter(Boolean))
    {
        const trouve = (' ' + phraseSimple + ' ').indexOf(' ' + partie + ' ', position)
        if (trouve === -1) return false
        position = trouve + partie.length
    }
    return true
}

// Structures très courantes, par langue : une phrase qui commence ainsi va toujours dans ce groupe
// (le modèle oublie parfois de donner le pattern : "Me gustaría el pescado" → "Général").
// Même groupe pour toutes les conversations → une MindMap plus lisible.
const STRUCTURES = {
    'Espagnol': ['Quiero ...', 'Me gustaría ...', 'Prefiero ...', 'Necesito ...', 'Tengo ...', '¿Dónde está ...?', '¿Cuánto cuesta ...?', '¿Cuánto cuestan ...?', '¿Tiene ...?', '¿Puedo ...?', '¿Qué recomienda ...?', 'Me duele ...'],
    'Anglais': ["I'd like ...", 'I would like ...', 'I want ...', 'I need ...', 'Can I ...?', 'Could you ...?', 'Where is ...?', 'How much is ...?', 'How much does ...?', 'Do you have ...?', 'Is there ...?', "I'm looking for ..."],
    'Français': ['Je voudrais ...', "J'aimerais ...", 'Je veux ...', "J'ai besoin de ...", 'Est-ce que ...?', "Est-ce qu'il y a ...?", 'Où est ...?', 'Combien coûte ...?', 'Vous avez ...?', 'Je peux ...?', "Il y a ...?", "J'ai mal à ..."],
    'Allemand': ['Ich möchte ...', 'Ich hätte gern ...', 'Ich brauche ...', 'Ich suche ...', 'Wo ist ...?', 'Wie viel kostet ...?', 'Haben Sie ...?', 'Kann ich ...?', 'Gibt es ...?', 'Ich fahre nach ...', 'Ich zahle mit ...'],
}

function nettoyerPattern(pattern, phrase, patternsExistants, langue)
{
    const p = (pattern || '').trim()
    patternsExistants = [...(STRUCTURES[langue] || []), ...patternsExistants]

    // 1. Un pattern existant dont le début correspond à la phrase → on le réutilise
    //    (plutôt que 4 variantes de "Quiero ..."). On prend le plus général.
    // on ne regarde pas le "Sí, / No, / Oui, / Yes," du début ("Sí, quiero queso" → "quiero queso")
    const phraseSimple = sansPonctuation(phrase).replace(/^(oui|non|sí|si|no|yes|ja|nein) /, '')
    const existant = patternsExistants
        .filter(e => e && e !== 'Général' && e.includes('...'))
        .filter(e => sansPonctuation(debutFixe(e)).length >= 4)
        .filter(e => (phraseSimple + ' ').startsWith(sansPonctuation(debutFixe(e)) + ' '))
        // TOUTES les parties fixes doivent être dans la phrase, dans l'ordre :
        // "Quiero ... con tarjeta." ne va pas à "Quiero un café con azúcar"
        .filter(e => partiesFixesPresentes(e, phraseSimple))
        // le plus GÉNÉRAL d'abord ("Quiero ..." plutôt que "Quiero algunas ...") : moins de petits groupes dans la MindMap
        .sort((a, b) => sansPonctuation(a.replace(/\.\.\./g, ' ')).length - sansPonctuation(b.replace(/\.\.\./g, ' ')).length)[0]
    if (existant) return existant

    // 2. Sans partie variable "..." (ou = la phrase recopiée) → ce n'est pas un pattern
    if (!p.includes('...')) return 'Général'
    if (sansPonctuation(p.replace(/\.\.\./g, '')) === phraseSimple) return 'Général'
    if (!debutFixe(p) && !p.replace(/\.\.\./g, '').trim()) return 'Général'

    // 3. La partie fixe doit vraiment se trouver dans la phrase ("Il fait ..." pour une phrase sur le métro → non)
    if (!partiesFixesPresentes(p, phraseSimple)) return 'Général'

    return p
}

module.exports = { lireCorrections, appliquerCorrections, preparerCandidates, nettoyerPattern, compterMots, ressemblance }
