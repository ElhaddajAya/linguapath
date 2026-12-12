// Gère l'envoi et la réception des messages dans une conversation.
//
// Version hors ligne (petit modèle local) : on fait 2 appels courts au lieu d'un gros :
//   1. CORRECTION : un prompt court et strict, température basse → seulement les vraies fautes
//   2. PERSONNAGE : la réplique du personnage + 3 suggestions, température moyenne
// Les deux renvoient un JSON forcé (option "format"), et un filtre dans le code
// enlève les fausses corrections (ex : seulement un point ou un accent en plus).
// Le résultat envoyé au frontend garde le même format qu'avant.
//
// Version "mot par mot" (POST /api/chat/stream, SCRUM-14) :
//   - la correction tourne en parallèle (comme avant)
//   - la réplique est demandée en TEXTE SIMPLE et envoyée au frontend petit à petit
//   - les 3 suggestions sont demandées juste après, dans un petit appel JSON séparé

const Scenario = require('../models/Scenario')
const { envoyerMessage, envoyerMessageStream } = require('../services/aiService')

// ── Noms des langues en anglais (les petits modèles suivent mieux l'anglais) ──
const LANGUES_EN = {
    'Anglais': 'English', 'Espagnol': 'Spanish', 'Français': 'French', 'Allemand': 'German',
    'Coréen': 'Korean', 'Japonais': 'Japanese', 'Chinois': 'Chinese (Mandarin)', 'Arabe': 'Arabic',
}

// ── Longueur et vocabulaire selon le niveau CECRL (version courte) ──
const niveauInstructions = {
    'A1': 'very short sentences (3-6 words), basic everyday words, present tense only. Max 15 words in total.',
    'A2': 'short simple sentences (max 10 words), everyday words, simple past and near future. Max 25 words in total.',
    'B1': 'clear natural sentences, common vocabulary, no rare or technical words. Max 40 words in total.',
    'B2': 'natural varied sentences, rich but common vocabulary, no rare jargon. Max 50 words in total.',
    'C1': 'fluent natural language, precise vocabulary. Max 60 words in total.',
    'C2': 'native-like language, no restriction. Max 70 words in total.',
}

// ── Règles pour la romanisation (langues non latines, surtout pour le mode en ligne) ──
const reglesSaisie = {
    'Coréen': `
  CORÉEN — RÈGLE ABSOLUE N°1, LA PLUS IMPORTANTE : si l'apprenant écrit en lettres latines (romanisation)
  ET que cette romanisation est PHONÉTIQUEMENT CORRECTE, tu NE CORRIGES RIEN. Tu ne convertis JAMAIS vers le Hangul.
  Peu importe que le mot existe en Hangul — si c'est écrit en latin ET phonétiquement correct, c'est INTENTIONNEL et CORRECT.
  La SEULE correction permise sur une romanisation est une vraie faute PHONÉTIQUE (mauvaise lettre/son) — jamais une conversion d'alphabet.

  ⚠️ RAPPEL CRITIQUE : avant de "corriger" quoi que ce soit en romanisation, demande-toi TOUJOURS :
  "Est-ce que cette suite de lettres latines correspond à du coréen phonétiquement correct ?"
  → OUI → AUCUNE correction, AUCUNE conversion vers le Hangul. Silence total sur ce point.
  → NON, il y a vraiment un son/lettre faux → corrige UNIQUEMENT le son fautif, reste en romanisation.

  CAS CONCRETS INTERDITS :
  ❌ INTERDIT : "gyeongbokgung-e" → "경복궁에"   (romanisation correcte — NE PAS TOUCHER)
  ❌ INTERDIT : "annyeonghaseyo" → "안녕하세요"  (romanisation correcte — NE PAS TOUCHER)
  ❌ INTERDIT : "gamsahamnida" → "감사합니다"    (romanisation correcte — NE PAS TOUCHER)
  ❌ INTERDIT : "yag-eul juseyo" → "약을 주세요" (romanisation correcte — NE PAS TOUCHER)
  ❌ INTERDIT : "baega appayo" → "배가 아파요"   (romanisation correcte — NE PAS TOUCHER)
  ❌ INTERDIT : "hanguk-e gago sipeoyo" → "한국에 가고 싶어요" (romanisation correcte — NE PAS TOUCHER)

  ⚠️ STRUCTURES COMPOSÉES (honorifique 시 + modal "pouvoir faire" 수 있다 empilés) — cas piège :
  Ces formes semblent complexes mais sont VALIDES et NE DOIVENT JAMAIS être "simplifiées" ou converties.
  ❌ INTERDIT : "jushilsu isseoyo" → "주시 수 있어요" (FAUX EN PLUS — il manque le ㄹ qui relie 시 à 수 있다)
  ✅ "jushilsu isseoyo" est déjà 100% correct (= 주실 수 있어요). NE PAS TOUCHER, NE PAS CONVERTIR.
  ✅ Même logique, toutes valides : "dowajushilsu isseoyo" (도와주실 수 있어요?), "allyeojushilsu isseoyo" (알려주실 수 있어요?), "bogeojushilsu isseoyo" (보여주실 수 있어요?)

  CAS VALIDES (fautes phonétiques uniquement) :
  ✅ VALIDE   : "gamsahamnidda" → "gamsahamnida" — 'd' double incorrect
  ✅ VALIDE   : "annyeonghaseiyo" → "annyeonghaseyo" — 'ei' incorrect
  ✅ VALIDE   : "mogo sipeo" → "meokgo sipeo" — phonème 'o' au lieu de 'eo'`,

    'Japonais': `
  JAPONAIS — CAS CONCRETS :
  ❌ INTERDIT : "arigatou" → "ありがとう"           (romaji correct — ne pas toucher)
  ❌ INTERDIT : "sumimasen" → "すみません"          (romaji correct — ne pas toucher)
  ❌ INTERDIT : "ohayou gozaimasu" → "おはようございます" (romaji correct — ne pas toucher)
  ✅ VALIDE   : "taberu tai" → "tabetai" — fusion incorrecte de mots (vraie faute phonétique)
  ✅ VALIDE   : "arigatougozaimasu" → "arigatou gozaimasu" — séparation manquante`,

    'Chinois': `
  CHINOIS — CAS CONCRETS :
  ❌ INTERDIT : "ni hao" → "你好"   (pinyin correct — ne pas toucher)
  ❌ INTERDIT : "xie xie" → "谢谢"  (pinyin correct — ne pas toucher)
  ❌ INTERDIT : "wo yao" → "我要"   (pinyin correct — ne pas toucher)
  ✅ VALIDE   : "wo hen hao" → "wǒ hěn hǎo" — tons manquants (vraie faute phonétique)
  ✅ VALIDE   : "ni shuo shenme" → "nǐ shuō shénme" — tons incorrects`,

    'Arabe': `
  ARABE — CAS CONCRETS :
  ❌ INTERDIT : "marhaba" → "مرحبا"         (translittération correcte — ne pas toucher)
  ❌ INTERDIT : "shukran" → "شكراً"          (translittération correcte — ne pas toucher)
  ❌ INTERDIT : "sabah el kheir" → "صباح الخير" (translittération correcte — ne pas toucher)
  ✅ VALIDE   : "ana mabsoot" (dit par une femme) → "ana mabsoota" — accord féminin manquant (vraie faute grammaticale)
  ✅ VALIDE   : "shukraan jazeelan" → "shukran jazeilan" — phonétique incorrecte`,
}

// ── Exemples de correction pour les 4 langues du mode hors ligne ──
// On met seulement les exemples de la langue du scénario dans le prompt (prompt court = plus rapide).
// Chaque langue a : une phrase correcte (→ liste vide) et des phrases avec les fautes qu'on voit souvent.
const EXEMPLES_CORRECTION = {
    'Anglais': `"I want a coffee, please." → {"erreurs":[]}
"yeah it's about a 7 tho" → {"erreurs":[]}
"i have a quesition. She go home." → {"erreurs":[{"faux":"i","correct":"I","explication":"\"I\" is always a capital letter"},{"faux":"quesition","correct":"question","explication":"spelling"},{"faux":"She go","correct":"She goes","explication":"verb: third person"}]}`,

    'Espagnol': `"Quiero una paella, por favor." → {"erreurs":[]}
"Si, me gusta." → {"erreurs":[{"faux":"Si","correct":"Sí","explication":"falta la tilde (sí = oui)"}]}
"Yo quieres un kilo de mazanas. Tambien uvas." → {"erreurs":[{"faux":"quieres","correct":"quiero","explication":"verbo: primera persona (yo)"},{"faux":"mazanas","correct":"manzanas","explication":"ortografía"},{"faux":"Tambien","correct":"También","explication":"falta la tilde"}]}`,

    'Français': `"Je voudrais un café, s'il vous plaît." → {"erreurs":[]}
"On peut payer par carte ? Il est quelle heure ?" → {"erreurs":[]}
"Je prendrais une soupe. Vous habitez où ?" → {"erreurs":[]}
"Ils mange au restaurant. C'est tres bon." → {"erreurs":[{"faux":"Ils mange","correct":"Ils mangent","explication":"verbe : accord avec « ils »"},{"faux":"tres","correct":"très","explication":"accent manquant"}]}
"J'ai mal a la tête depuis deux jour." → {"erreurs":[{"faux":"a la tête","correct":"à la tête","explication":"accent manquant (à)"},{"faux":"deux jour","correct":"deux jours","explication":"pluriel"}]}`,

    'Allemand': `"Ich möchte einen Kaffee, bitte." → {"erreurs":[]}
"Ich habe einen hund. Das ist fur mich." → {"erreurs":[{"faux":"hund","correct":"Hund","explication":"Nomen schreibt man groß"},{"faux":"fur","correct":"für","explication":"Umlaut fehlt"}]}
"Ich gehen nach Hause." → {"erreurs":[{"faux":"Ich gehen","correct":"Ich gehe","explication":"Verb: erste Person (ich)"}]}`,
}

// ── Fautes très fréquentes, vérifiées directement dans le code ──
// Le petit modèle en oublie parfois une. Ici, ce sont des mots qui n'existent PAS sans l'accent
// ou l'apostrophe, donc pas de risque de fausse correction. (liste courte et sûre)
const FAUTES_FREQUENTES = {
    'Anglais': {
        explication: 'apostrophe missing',
        mots: { im: "I'm", ive: "I've", dont: "don't", doesnt: "doesn't", didnt: "didn't", isnt: "isn't", havent: "haven't", thats: "that's" },
    },
    'Espagnol': {
        explication: 'falta la tilde',
        mots: { tambien: 'también', aqui: 'aquí', despues: 'después', ademas: 'además', todavia: 'todavía', adios: 'adiós', facil: 'fácil', dificil: 'difícil', rapido: 'rápido' },
    },
    'Français': {
        explication: 'accent manquant',
        mots: { tres: 'très', deja: 'déjà', voila: 'voilà', apres: 'après', etre: 'être', francais: 'français', garcon: 'garçon', bientot: 'bientôt', hopital: 'hôpital' },
    },
    'Allemand': {
        explication: 'Umlaut fehlt',
        mots: { fur: 'für', uber: 'über', mude: 'müde', fruhstuck: 'Frühstück', naturlich: 'natürlich', zuruck: 'zurück', spater: 'später', ungefahr: 'ungefähr' },
    },
}

// Cherche ces fautes dans le message → corrections au même format que celles du modèle
function chercherFautesFrequentes(message, langue)
{
    const regles = FAUTES_FREQUENTES[langue]
    const trouvees = []

    // Anglais : "i" tout seul en minuscule → "I"
    if (langue === 'Anglais' && /(^|[^\p{L}'])i([^\p{L}']|$)/u.test(message))
    {
        trouvees.push({ faux: 'i', correct: 'I', explication: '"I" is always a capital letter' })
    }

    // Espagnol : "si" au début pour dire "oui" ("Si", "Si, quiero...") → "Sí"
    // (on ne touche pas au "si" = "if", comme dans "Si tienes tiempo...")
    const debutSi = message.trim().match(/^(si)\s*([,.!]|$)/i)
    if (langue === 'Espagnol' && debutSi)
    {
        trouvees.push({ faux: debutSi[1], correct: debutSi[1][0] === 'S' ? 'Sí' : 'sí', explication: 'falta la tilde (sí = oui)' })
    }

    if (!regles) return trouvees

    // On découpe le message en mots (lettres seulement) et on cherche chaque mot dans la liste
    const mots = message.match(/\p{L}+/gu) || []
    for (const mot of mots)
    {
        const bonMot = regles.mots[mot.toLowerCase()]
        if (!bonMot) continue
        // on garde la majuscule du début si l'apprenant en avait mis une
        const correct = mot[0] === mot[0].toUpperCase() ? bonMot[0].toUpperCase() + bonMot.slice(1) : bonMot
        trouvees.push({ faux: mot, correct, explication: regles.explication })
    }
    return trouvees
}

// ── Explication simple quand seul un accent ou une majuscule change ──
// (le modèle se trompe parfois d'explication, ex : "il manque une tilde" pour "manchedo" → "manchego")
const EXPLICATION_ACCENT = { 'Anglais': 'missing accent', 'Espagnol': 'falta la tilde', 'Français': 'accent manquant', 'Allemand': 'Umlaut fehlt' }
const EXPLICATION_ORTHOGRAPHE = { 'Anglais': 'spelling', 'Espagnol': 'ortografía', 'Français': 'orthographe', 'Allemand': 'Rechtschreibung' }
const EXPLICATION_MAJUSCULE = { 'Espagnol': 'mayúscula', 'Français': 'majuscule', 'Allemand': 'Nomen schreibt man groß' }

function corrigerExplication(e, langue)
{
    // Anglais : "i" → "I", "i've" → "I've"... la vraie raison n'est pas "début de phrase"
    if (langue === 'Anglais' && /^i\b/.test(e.faux) && /^I\b/.test(e.correct))
    {
        return { ...e, explication: '"I" is always a capital letter' }
    }
    const sansAccents = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (e.faux !== e.correct && sansAccents(e.faux) === sansAccents(e.correct) && EXPLICATION_ACCENT[langue])
    {
        return { ...e, explication: EXPLICATION_ACCENT[langue] }
    }
    if (e.faux !== e.correct && e.faux.toLowerCase() === e.correct.toLowerCase() && EXPLICATION_MAJUSCULE[langue])
    {
        return { ...e, explication: EXPLICATION_MAJUSCULE[langue] }
    }
    // Le modèle parle d'accent alors que ce n'est pas un problème d'accent → on dit juste "orthographe"
    if (/tilde|acento|accent|umlaut/i.test(e.explication || '') && EXPLICATION_ORTHOGRAPHE[langue])
    {
        return { ...e, explication: EXPLICATION_ORTHOGRAPHE[langue] }
    }
    return e
}

// ── Schémas JSON : on oblige le modèle à répondre exactement dans ce format ──
const SCHEMA_CORRECTION = {
    type: 'object',
    properties: {
        erreurs: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    faux: { type: 'string' },
                    correct: { type: 'string' },
                    explication: { type: 'string' },
                },
                required: ['faux', 'correct', 'explication'],
            },
        },
    },
    required: ['erreurs'],
}

const SCHEMA_REPONSE = {
    type: 'object',
    properties: {
        reponse: { type: 'string' },
        // exactement 3 suggestions (sinon le modèle renvoie parfois une liste vide)
        suggestions: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 },
    },
    required: ['reponse', 'suggestions'],
}

// Schéma pour l'appel "suggestions seules" (version mot par mot)
const SCHEMA_SUGGESTIONS = {
    type: 'object',
    properties: {
        suggestions: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 },
    },
    required: ['suggestions'],
}

// ── Lire un JSON même s'il est un peu "sale" (balises ```json, texte autour...) ──
const VALID_ESCAPES = new Set(['"', '\\', '/', 'b', 'f', 'n', 'r', 't', 'u'])
function repairJson(str)
{
    let out = ''
    let inStr = false
    for (let i = 0; i < str.length; i++)
    {
        const c = str[i]
        if (c === '\\' && inStr)
        {
            const next = str[i + 1]
            if (VALID_ESCAPES.has(next)) { out += c + next; i++ }
            else out += '\\\\'
            continue
        }
        if (c === '"') inStr = !inStr
        else if (inStr && c === '\n') { out += '\\n'; continue }
        else if (inStr && c === '\r') { out += '\\r'; continue }
        else if (inStr && c === '\t') { out += '\\t'; continue }
        out += c
    }
    return out
}

function lireJSON(texte)
{
    const propre = (texte || '').replace(/```json|```/g, '').trim()
    const bloc = propre.match(/\{[\s\S]*\}/)
    const json = bloc ? bloc[0] : propre
    try { return JSON.parse(json) }
    catch
    {
        try { return JSON.parse(repairJson(json)) }
        catch { return null }
    }
}

// ── Enlever la ponctuation d'un texte (marche pour toutes les langues, y compris 。！？، etc.) ──
function sansPonctuation(texte)
{
    return (texte || '')
        .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '') // garde les lettres, les accents/signes et les chiffres
        .replace(/\s+/g, ' ')
        .trim()
}

// ── Version "pour chercher" : en plus, minuscules et sans accents ──
function pourChercher(texte)
{
    return sansPonctuation(texte).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// ── Est-ce que la "correction" ne change que la forme (ponctuation ou majuscule du début) ? ──
// Exemples qui ne sont PAS de vraies fautes :
//   "Me gusta la comida" → "Me gusta la comida."   (juste un point)
//   "Quiero una paella"  → "Quiero una paella, por favor." (déjà écrit ainsi dans le message)
//   "good morning"       → "Good morning"          (majuscule en début de phrase)
// Exemples qui restent de vraies fautes :
//   "i am tired"  → "I am tired"   (en anglais, "I" prend toujours une majuscule)
//   "einen hund"  → "einen Hund"   (en allemand, les noms prennent une majuscule)
//   "a Paris"     → "à Paris"      (un accent oublié est une vraie faute)
function changeSeulementLaForme(faux, correct, message)
{
    const a = sansPonctuation(faux)
    const b = sansPonctuation(correct)
    // seule la ponctuation change... sauf l'apostrophe, qui est une vraie faute ("dont" → "don't")
    const avecApostrophe = t => (t || '').replace(/’/g, "'").replace(/-/g, ' ').replace(/[^\p{L}\p{M}\p{N}\s']/gu, '').replace(/\s+/g, ' ').trim()
    if (avecApostrophe(faux) === avecApostrophe(correct)) return true

    // La "bonne" version (plusieurs mots) est déjà écrite telle quelle dans le message de l'apprenant
    // ex : "Quiero una paella" → "Quiero una paella, por favor." alors qu'il avait écrit "..., por favor."
    // (on compare des mots entiers : "ago" ne doit pas être trouvé dans "agos")
    // Pas pour un seul mot : "i" → "I" reste une faute même si "I" est bien écrit ailleurs dans la phrase
    if (b.includes(' ') && (' ' + sansPonctuation(message) + ' ').includes(' ' + b + ' ')) return true

    // Majuscule du tout premier mot du message : on l'ignore...
    const auDebutDuMessage = sansPonctuation(message).startsWith(a)
    const memeSaufPremiereLettre = a.slice(1) === b.slice(1) && a[0]?.toLowerCase() === b[0]?.toLowerCase()
    if (auDebutDuMessage && memeSaufPremiereLettre)
    {
        // ...sauf le "i" anglais qui doit devenir "I"
        const iAnglais = /^i\b/.test(a) && /^I\b/.test(b)
        return !iAnglais
    }
    return false
}

// ── Garder seulement les vraies corrections ──
// On enlève une correction si :
//  - elle change seulement la forme (voir juste au-dessus)
//  - le texte "faux" n'existe pas dans le message de l'apprenant (le modèle l'a inventé)
//  - c'est la même correction deux fois
function filtrerCorrections(erreurs, message)
{
    const messageCherche = pourChercher(message)
    const dejaVues = new Set()

    return (Array.isArray(erreurs) ? erreurs : [])
        .filter(e => e && e.faux && e.correct)
        .filter(e => !changeSeulementLaForme(e.faux, e.correct, message))
        // une explication qui parle de style = pas une vraie faute ("'en tout' est moins idiomatique")
        .filter(e => !/idiomati|naturel|natural|style|plus courant|more common|mieux|better|registre|poli|höflich|cortés|cortes|familier|informal|umgangssprach|coloquial/i.test(e.explication || ''))
        .filter(e =>
        {
            // le texte "faux" doit exister dans le message
            const faux = pourChercher(e.faux)
            // langues avec des espaces : on cherche des mots entiers ("a" ne doit pas être trouvé dans "café")
            // chinois / japonais (pas d'espaces) : on cherche simplement le texte
            if (/\p{Script=Latin}/u.test(faux)) return (' ' + messageCherche + ' ').includes(' ' + faux + ' ')
            return messageCherche.includes(faux)
        })
        .filter(e =>
        {
            // même mot déjà corrigé, seul ou dans un groupe de mots (ex : "i" déjà dans "i have")
            const cle = ' ' + pourChercher(e.faux) + ' '
            for (const vue of dejaVues)
            {
                if (vue.includes(cle) || cle.includes(vue)) return false
            }
            dejaVues.add(cle)
            return true
        })
        .slice(0, 4) // au maximum 4 corrections par message
}

// ── Appel 1 : la correction ─────────────────────────────────────
async function corrigerMessage(message, scenario, langueEN, estLangueNonLatine, derniereReplique)
{
    // Exemples de la langue du scénario (ou exemples simples pour les langues en ligne seulement)
    const exemples = EXEMPLES_CORRECTION[scenario.langue]
        || `"I want a coffee, please." → {"erreurs":[]}
"She go to school." → {"erreurs":[{"faux":"She go","correct":"She goes","explication":"verb: third person"}]}`

    const systemPrompt =
        `You are a strict ${langueEN} teacher. Find ALL the real mistakes in the learner's message. Check every word, one by one.
A real mistake =
- a spelling mistake, including a missing accent or umlaut
- a wrong verb form, tense or person. The learner talks about THEMSELF (e.g. a customer who writes "you want" when they mean "I want")
- wrong gender or number agreement, a missing or wrong word that breaks the grammar
NOT a mistake: punctuation, a hyphen, a missing capital letter at the start of the sentence, numbers written in digits, informal spoken style (including spoken questions without inversion), a polite conditional instead of the present or future (e.g. "je voudrais", "je prendrais", "I would like"), another correct way to say the same thing.
Never replace a correct word by another correct word just to sound better, and never change the meaning of the sentence.
If the message has no real mistake, return an empty list.
Examples:
${exemples}
For each mistake: "faux" = the wrong words exactly as the learner wrote them, "correct" = the fixed words,
"explication" = a short reason (max 6 words) in ${langueEN} that says what really changed (spelling, accent, verb...).
${estLangueNonLatine ? `The learner may write in romanization (Latin letters). Never convert it to the native script. Only fix real sound or grammar mistakes.\n${reglesSaisie[scenario.langue] || ''}` : ''}
Reply only in JSON: {"erreurs":[{"faux":"...","correct":"...","explication":"..."}]}`

    // La dernière réplique du personnage aide le modèle à comprendre la phrase
    // (ex : le vendeur demande "¿Qué quiere?" et l'apprenant répond "Quieres..." au lieu de "Quiero...")
    const messagePourModele =
        (derniereReplique ? `Character's last message (only to understand, do not correct it): "${derniereReplique}"\n` : '')
        + `Learner's message to correct: "${message}"`

    let erreursModele = []
    try
    {
        const brut = await envoyerMessage(
            systemPrompt,
            [],
            messagePourModele,
            0.2,              // température basse → stable, pas "créatif"
            'gpt-4o-mini',
            { format: SCHEMA_CORRECTION, maxTokens: 300 }
        )
        erreursModele = lireJSON(brut)?.erreurs || []
    } catch (err)
    {
        // Si l'appel échoue, on continue quand même (les fautes fréquentes sont toujours vérifiées)
        console.warn('Correction impossible :', err.message)
    }

    // Corrections du modèle + fautes fréquentes trouvées par le code,
    // puis le filtre enlève les fausses corrections et les doublons
    const toutes = [...(Array.isArray(erreursModele) ? erreursModele : []), ...chercherFautesFrequentes(message, scenario.langue)]
    return filtrerCorrections(toutes, message).map(e => corrigerExplication(e, scenario.langue))
}

// ── Appel 2 : la réplique du personnage + 3 suggestions ─────────

// Les règles du personnage, communes à la version normale et à la version mot par mot
function reglesDuPersonnage(scenario, niveau, langueEN, estLangueNonLatine)
{
    return `${scenario.systemPrompt}

You play this character in a role-play with a ${langueEN} learner (level ${niveau}).
${scenario.description ? `The learner's role (written in French): "${scenario.description}"\n` : ''}Rules:
- Answer ONLY as your character, in ${langueEN}${estLangueNonLatine ? ' (native script only)' : ''}. Never speak as the learner and never repeat the learner's message.
- Level ${niveau}: ${niveauInstructions[niveau] || niveauInstructions['A1']}
- Read the learner's last message carefully and use what they said. Never ask again for information they already gave.
- Move the scene forward (next step of the situation). Do not just repeat or sum up what the learner said.
- If the learner asks a question, answer it first with a real answer (e.g. recommend something), then you can ask your question.
- Follow exactly what the learner asks for (product, quantity...). Do not turn their request into something else, and do not repeat their request back as a question.
- Write with the correct punctuation and accents of ${langueEN} (e.g. Spanish "¿...?" and "¡...!").
- Keep it short (1 to 3 sentences). Always end with ONE short question that moves the scene on (what else, how many, the price, paying...), so the learner knows what to answer. Only one question per reply.
- Do not correct the learner's mistakes (another tool does it).
- If the learner goes off topic, kindly bring the conversation back to the scene.`
}

// Les règles des 3 suggestions, communes aux deux versions
function reglesDesSuggestions(niveau, langueEN)
{
    return `- "suggestions" = 3 short sentences (5 to 10 words, level ${niveau}, in ${langueEN}) that the LEARNER could say to answer YOUR reply.
  The learner is NOT you: write them as the learner, about the learner ("I...", "My..."). No contradiction with what the learner already said.
  Example in a doctor scene: the doctor asks "Have you had any fever?"
  Good suggestions (the patient answers): "Yes, I have a mild fever." / "No, I don't have a fever." / "I'm not sure, I feel hot."
  Bad suggestions (the doctor speaks): "Have you noticed any nausea?" / "I will prescribe paracetamol."
  Same in a shop: the seller asks "What would you like?" → good: "Two apples, please." / bad: "How many apples do you want?" `
}

// On enlève les lignes "💡 Correction" de l'historique,
// sinon le modèle a tendance à les recopier dans ses répliques
function nettoyerHistorique(historique)
{
    return (historique || []).map(m => ({
        ...m,
        contenu: m.role === 'user'
            ? m.contenu
            : (m.contenu || '').split('\n').filter(l => !l.trim().startsWith('💡')).join('\n').trim(),
    }))
}

// Version normale (/chat/message) : réplique + suggestions dans le même JSON
async function repondreEnPersonnage(message, historique, scenario, niveau, langueEN, estLangueNonLatine)
{
    const systemPrompt =
        `${reglesDuPersonnage(scenario, niveau, langueEN, estLangueNonLatine)}
${reglesDesSuggestions(niveau, langueEN)}
Reply only in JSON: {"reponse":"...","suggestions":["...","...","..."]}`

    const brut = await envoyerMessage(
        systemPrompt,
        nettoyerHistorique(historique),
        message,
        0.7,                  // température moyenne → réponses naturelles mais pas folles
        'gpt-4o-mini',
        { format: SCHEMA_REPONSE, maxTokens: 300 }
    )

    const json = lireJSON(brut)
    if (json?.reponse)
    {
        return {
            reponse: json.reponse.trim(),
            suggestions: Array.isArray(json.suggestions) ? json.suggestions.slice(0, 3) : [],
        }
    }

    // JSON illisible (rare avec "format") → on garde le texte brut comme réponse
    return { reponse: (brut || '').replace(/```json|```/g, '').trim(), suggestions: [] }
}

// Version mot par mot (/chat/stream) : seulement la réplique, en texte simple
// (un JSON ne peut pas s'afficher proprement mot par mot)
async function repondreEnPersonnageStream(message, historique, scenario, niveau, langueEN, estLangueNonLatine, onMorceau)
{
    const systemPrompt =
        `${reglesDuPersonnage(scenario, niveau, langueEN, estLangueNonLatine)}
Reply with your character's words only, in plain text: no JSON, no quotes, no name or label before the text.`

    const texte = await envoyerMessageStream(
        systemPrompt,
        nettoyerHistorique(historique),
        message,
        onMorceau,           // appelé à chaque nouveau bout de texte
        0.7,
        { maxTokens: 200 }
    )
    return texte.trim()
}

// Version mot par mot : les 3 suggestions, demandées APRÈS la réplique
async function genererSuggestions(message, reponsePersonnage, scenario, niveau, langueEN)
{
    const systemPrompt =
        `You help a ${langueEN} learner (level ${niveau}) in a role-play.
${scenario.description ? `The learner's role (written in French): "${scenario.description}"\n` : ''}Rules:
${reglesDesSuggestions(niveau, langueEN)}
Reply only in JSON: {"suggestions":["...","...","..."]}`

    const messagePourModele =
        `Learner's last message: "${message}"\nCharacter's reply (YOUR reply): "${reponsePersonnage}"`

    try
    {
        const brut = await envoyerMessage(
            systemPrompt,
            [],
            messagePourModele,
            0.7,
            'gpt-4o-mini',
            { format: SCHEMA_SUGGESTIONS, maxTokens: 200 }
        )
        const json = lireJSON(brut)
        return Array.isArray(json?.suggestions) ? json.suggestions.slice(0, 3) : []
    } catch (err)
    {
        // Pas grave : la conversation continue sans suggestions
        console.warn('Suggestions impossibles :', err.message)
        return []
    }
}

// ── POST /api/chat/message ──
const envoyerMessageChat = async (req, res) =>
{
    const { scenarioId, historique, message } = req.body

    if (!scenarioId || !message)
    {
        return res.status(400).json({ message: 'scenarioId et message sont requis' })
    }

    try
    {
        const scenario = await Scenario.findById(scenarioId)
        if (!scenario)
        {
            return res.status(404).json({ message: 'Scénario introuvable' })
        }

        const langueUser = req.user.langues?.find(l => l.langue === scenario.langue)
        const niveauUser = langueUser?.niveau || 'A1'
        const langueEN = LANGUES_EN[scenario.langue] || scenario.langue
        const estLangueNonLatine = ['Coréen', 'Japonais', 'Chinois', 'Arabe'].includes(scenario.langue)

        // Le frontend envoie aussi des messages "techniques" (début du scénario, reprise
        // d'une conversation). Ce ne sont pas des phrases de l'apprenant → pas de correction.
        const estMessageTechnique = message.startsWith('__SUGGESTIONS_ONLY__') || message.startsWith('Begin the scenario now')

        // Dernière réplique du personnage (sans les lignes 💡) → donnée comme contexte à la correction
        const dernierMessageIA = [...(historique || [])].reverse().find(m => m.role === 'assistant')
        const derniereReplique = (dernierMessageIA?.contenu || '')
            .split('\n').filter(l => !l.trim().startsWith('💡')).join(' ').trim()

        // Les deux appels sont indépendants → on les lance en même temps
        const [corrections, reponsePersonnage] = await Promise.all([
            estMessageTechnique ? [] : corrigerMessage(message, scenario, langueEN, estLangueNonLatine, derniereReplique),
            repondreEnPersonnage(message, historique, scenario, niveauUser, langueEN, estLangueNonLatine),
        ])

        // On remet tout dans le même format qu'avant pour le frontend :
        // 💡 Correction : "faux" → "correct" — explication   (une ligne par faute)
        // (ligne vide)
        // réplique du personnage
        const lignesCorrection = corrections.map(e => `💡 Correction : "${e.faux}" → "${e.correct}" — ${e.explication}`)
        const reponseIA = lignesCorrection.length
            ? `${lignesCorrection.join('\n')}\n\n${reponsePersonnage.reponse}`
            : reponsePersonnage.reponse

        res.json({
            reponse: reponseIA,
            suggestions: reponsePersonnage.suggestions,
            nouveauMessage: { role: 'assistant', contenu: reponseIA },
        })

    } catch (err)
    {
        console.error('Erreur IA :', err.message)
        res.status(500).json({ message: "Erreur lors de la communication avec l'IA", detail: err.message })
    }
}

// ── POST /api/chat/stream : comme /chat/message, mais la réplique arrive MOT PAR MOT ──
// Le serveur envoie une ligne JSON par événement :
//   {"type":"corrections","data":[...]}   les fautes (peut arriver à tout moment)
//   {"type":"morceau","texte":"..."}      un bout de la réplique du personnage
//   {"type":"suggestions","data":[...]}   les 3 suggestions (après la réplique)
//   {"type":"fin","reponse":"..."}        le texte complet, au même format que /chat/message
//   {"type":"erreur","message":"..."}     si quelque chose plante
const envoyerMessageChatStream = async (req, res) =>
{
    const { scenarioId, historique, message } = req.body

    if (!scenarioId || !message)
    {
        return res.status(400).json({ message: 'scenarioId et message sont requis' })
    }

    // On cherche le scénario AVANT d'ouvrir le flux (pour pouvoir encore renvoyer une vraie erreur 404)
    let scenario = null
    try { scenario = await Scenario.findById(scenarioId) } catch { scenario = null }
    if (!scenario)
    {
        return res.status(404).json({ message: 'Scénario introuvable' })
    }

    // J'ouvre le flux : la réponse va être envoyée petit à petit
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('X-Accel-Buffering', 'no') // évite qu'un proxy garde tout avant d'envoyer
    res.flushHeaders()

    // Envoie un événement = une ligne JSON
    const envoyer = (evenement) => res.write(JSON.stringify(evenement) + '\n')

    try
    {
        const langueUser = req.user.langues?.find(l => l.langue === scenario.langue)
        const niveauUser = langueUser?.niveau || 'A1'
        const langueEN = LANGUES_EN[scenario.langue] || scenario.langue
        const estLangueNonLatine = ['Coréen', 'Japonais', 'Chinois', 'Arabe'].includes(scenario.langue)
        const estMessageTechnique = message.startsWith('__SUGGESTIONS_ONLY__') || message.startsWith('Begin the scenario now')

        // Dernière réplique du personnage (sans les lignes 💡) → contexte pour la correction
        const dernierMessageIA = [...(historique || [])].reverse().find(m => m.role === 'assistant')
        const derniereReplique = (dernierMessageIA?.contenu || '')
            .split('\n').filter(l => !l.trim().startsWith('💡')).join(' ').trim()

        // 1. La correction démarre en même temps que la réplique.
        //    Dès qu'elle est prête, je l'envoie au frontend.
        const promesseCorrections = (estMessageTechnique
            ? Promise.resolve([])
            : corrigerMessage(message, scenario, langueEN, estLangueNonLatine, derniereReplique)
        ).then(corrections =>
        {
            envoyer({ type: 'corrections', data: corrections })
            return corrections
        })

        // 2. La réplique du personnage, envoyée mot par mot
        const reponse = await repondreEnPersonnageStream(
            message, historique, scenario, niveauUser, langueEN, estLangueNonLatine,
            (morceau) => envoyer({ type: 'morceau', texte: morceau })
        )

        // 3. Les suggestions, une fois la réplique terminée
        const suggestions = await genererSuggestions(message, reponse, scenario, niveauUser, langueEN)
        envoyer({ type: 'suggestions', data: suggestions })

        // 4. J'attends la fin de la correction, puis j'envoie le texte complet (même format qu'avant)
        const corrections = await promesseCorrections
        const lignesCorrection = corrections.map(e => `💡 Correction : "${e.faux}" → "${e.correct}" — ${e.explication}`)
        const reponseIA = lignesCorrection.length
            ? `${lignesCorrection.join('\n')}\n\n${reponse}`
            : reponse

        envoyer({ type: 'fin', reponse: reponseIA })
    } catch (err)
    {
        console.error('Erreur IA (stream) :', err.message)
        envoyer({ type: 'erreur', message: "Erreur lors de la communication avec l'IA" })
    } finally
    {
        res.end() // je ferme le flux
    }
}

module.exports = { envoyerMessageChat, envoyerMessageChatStream, filtrerCorrections, chercherFautesFrequentes, corrigerExplication }