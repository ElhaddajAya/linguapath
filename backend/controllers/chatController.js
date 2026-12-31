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
//   - les 3 suggestions sont demandées juste après (appel suggestionsSeules)

const Scenario = require('../models/Scenario')
const { envoyerMessage, envoyerMessageStream } = require('../services/aiService')

// ── Noms des langues en anglais (les petits modèles suivent mieux l'anglais) ──
const LANGUES_EN = {
    'Anglais': 'English', 'Espagnol': 'Spanish', 'Français': 'French', 'Allemand': 'German',
    'Coréen': 'Korean', 'Japonais': 'Japanese', 'Chinois': 'Chinese (Mandarin)', 'Arabe': 'Arabic',
}

// ── Longueur et vocabulaire selon le niveau CECRL (version courte) ──
const LIMITES_NIVEAU = {
    // mots = longueur maximale de la réplique (vérifiée aussi par le code)
    'A1': { mots: 12, phrases: 2, motsSuggestion: 6, style: 'very short and simple sentences, basic everyday words, present tense only' },
    'A2': { mots: 20, phrases: 2, motsSuggestion: 8, style: 'short simple sentences, everyday words, simple past and near future' },
    'B1': { mots: 30, phrases: 3, motsSuggestion: 10, style: 'clear sentences, common vocabulary, no rare words' },
    'B2': { mots: 35, phrases: 3, motsSuggestion: 12, style: 'natural sentences, common vocabulary, no jargon' },
    'C1': { mots: 45, phrases: 4, motsSuggestion: 14, style: 'fluent natural language' },
    'C2': { mots: 50, phrases: 4, motsSuggestion: 14, style: 'natural native-like language' },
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
"i have a quesition. She go home." → {"erreurs":[{"faux":"i","correct":"I","type":"majuscule"},{"faux":"quesition","correct":"question","type":"orthographe"},{"faux":"She go","correct":"She goes","type":"verbe"}]}
"I am good in math. It was nice day." → {"erreurs":[{"faux":"good in","correct":"good at","type":"preposition"},{"faux":"was nice day","correct":"was a nice day","type":"mot"}]}`,

    'Espagnol': `"Quiero una paella, por favor." → {"erreurs":[]}
"Si, me gusta." → {"erreurs":[{"faux":"Si","correct":"Sí","type":"accent"}]}
"Sí, quiere un té. Es para mí." → {"erreurs":[{"faux":"quiere","correct":"quiero","type":"verbe"}]}
"Yo quieres un kilo de mazanas. Tambien uvas." → {"erreurs":[{"faux":"quieres","correct":"quiero","type":"verbe"},{"faux":"mazanas","correct":"manzanas","type":"orthographe"},{"faux":"Tambien","correct":"También","type":"accent"}]}
"Gracias para la ayuda. Es casa muy grande." → {"erreurs":[{"faux":"Gracias para","correct":"Gracias por","type":"preposition"},{"faux":"Es casa","correct":"Es una casa","type":"mot"}]}`,

    'Français': `"Je voudrais un café, s'il vous plaît." → {"erreurs":[]}
"On peut payer par carte ? Il est quelle heure ?" → {"erreurs":[]}
"Je prendrais une soupe. Vous habitez où ?" → {"erreurs":[]}
"Est-ce qu'il y a un parking ?" → {"erreurs":[]}
"Ils mange au restaurant. C'est tres bon." → {"erreurs":[{"faux":"Ils mange","correct":"Ils mangent","type":"verbe"},{"faux":"tres","correct":"très","type":"accent"}]}
"J'ai mal a la tête depuis deux jour." → {"erreurs":[{"faux":"a la tête","correct":"à la tête","type":"accent"},{"faux":"deux jour","correct":"deux jours","type":"accord"}]}
"Je pense de toi. Je vais en Paris." → {"erreurs":[{"faux":"pense de","correct":"pense à","type":"preposition"},{"faux":"en Paris","correct":"à Paris","type":"preposition"}]}`,

    'Allemand': `"Ich möchte einen Kaffee, bitte." → {"erreurs":[]}
"Ich habe einen hund. Das ist fur mich." → {"erreurs":[{"faux":"hund","correct":"Hund","type":"majuscule"},{"faux":"fur","correct":"für","type":"accent"}]}
"Ich gehen nach Hause." → {"erreurs":[{"faux":"Ich gehen","correct":"Ich gehe","type":"verbe"}]}
"Ich fahre zu Berlin. Das ist gute Idee." → {"erreurs":[{"faux":"zu Berlin","correct":"nach Berlin","type":"preposition"},{"faux":"ist gute Idee","correct":"ist eine gute Idee","type":"mot"}]}`,
}

// ── Fautes très fréquentes, vérifiées directement dans le code ──
// Le petit modèle en oublie parfois une. Ici, ce sont des mots qui n'existent PAS sans l'accent
// ou l'apostrophe, donc pas de risque de fausse correction. (liste courte et sûre)
const FAUTES_FREQUENTES = {
    'Anglais': {
        explication: 'apostrophe manquante',
        mots: { im: "I'm", ive: "I've", dont: "don't", doesnt: "doesn't", didnt: "didn't", isnt: "isn't", havent: "haven't", thats: "that's" },
    },
    'Espagnol': {
        explication: 'accent manquant',
        mots: { tambien: 'también', aqui: 'aquí', despues: 'después', ademas: 'además', todavia: 'todavía', adios: 'adiós', facil: 'fácil', dificil: 'difícil', rapido: 'rápido', jamon: 'jamón', cafe: 'café', menu: 'menú', azucar: 'azúcar', musica: 'música', telefono: 'teléfono' },
    },
    'Français': {
        explication: 'accent manquant',
        mots: { premiere: 'première', derniere: 'dernière', deuxieme: 'deuxième', troisieme: 'troisième', ecole: 'école', etudiant: 'étudiant', etudiante: 'étudiante', telephone: 'téléphone', numero: 'numéro', tres: 'très', deja: 'déjà', voila: 'voilà', apres: 'après', etre: 'être', francais: 'français', garcon: 'garçon', bientot: 'bientôt', hopital: 'hôpital' },
    },
    'Allemand': {
        explication: 'Umlaut manquant',
        mots: { ruckfahrt: 'Rückfahrt', fruh: 'früh', munchen: 'München', koln: 'Köln', dusseldorf: 'Düsseldorf', nurnberg: 'Nürnberg', fur: 'für', uber: 'über', mude: 'müde', fruhstuck: 'Frühstück', naturlich: 'natürlich', zuruck: 'zurück', spater: 'später', ungefahr: 'ungefähr' },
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
        trouvees.push({ faux: 'i', correct: 'I', explication: '« I » prend toujours une majuscule' })
    }

    // Anglais : "Id like / Id love / Id prefer..." → "I'd" (apostrophe oubliée)
    const id = message.match(/(^|[^\p{L}'])(id)\s+(like|love|prefer|rather|be|go|need)\b/iu)
    if (langue === 'Anglais' && id)
    {
        trouvees.push({ faux: id[2], correct: "I'd", explication: 'apostrophe manquante' })
    }

    // Français : "voire" après un verbe comme "aimerais / veux / peux" → "voir" (le verbe)
    const voire = message.match(/(aimerais|aimerai|voudrais|veux|veut|peux|peut|pouvez|vais|va|allons|faut|souhaite|souhaiterais)\s+(voire)(?!\p{L})/iu)
    if (langue === 'Français' && voire)
    {
        trouvees.push({ faux: voire[2], correct: 'voir', explication: 'orthographe (« voir » = le verbe)' })
    }

    // Français : apostrophe oubliée dans des mots qui n'existent pas sans elle ("cest", "jai"…)
    const APOSTROPHES_FR = { cest: "c'est", jai: "j'ai", jaime: "j'aime", jaimerais: "j'aimerais", jaimerai: "j'aimerai", quil: "qu'il", daccord: "d'accord", jetais: "j'étais", jhabite: "j'habite" }
    if (langue === 'Français')
    {
        for (const mot of message.match(/\p{L}+/gu) || [])
        {
            const bon = APOSTROPHES_FR[mot.toLowerCase()]
            if (!bon) continue
            const correct = mot[0] === mot[0].toUpperCase() ? bon[0].toUpperCase() + bon.slice(1) : bon
            trouvees.push({ faux: mot, correct, explication: 'apostrophe manquante' })
        }
    }

    // Espagnol : "gracias para" → "gracias por" (on remercie toujours avec "por")
    const graciasPara = message.match(/(gracias)\s+(para)(?!\p{L})/iu)
    if (langue === 'Espagnol' && graciasPara)
    {
        trouvees.push({ faux: `${graciasPara[1]} ${graciasPara[2]}`, correct: `${graciasPara[1]} por`, explication: 'préposition (on dit « gracias por »)' })
    }

    // Espagnol : "si" au début pour dire "oui" ("Si", "Si, quiero...") → "Sí"
    // (on ne touche pas au "si" = "if", comme dans "Si tienes tiempo...")
    const debutSi = message.trim().match(/^(si)\s*([,.!]|$)/i)
    if (langue === 'Espagnol' && debutSi)
    {
        trouvees.push({ faux: debutSi[1], correct: debutSi[1][0] === 'S' ? 'Sí' : 'sí', explication: 'accent manquant (sí = oui)' })
    }

    // ── Fautes d'accord très fréquentes (vues pendant la simulation du 26/12) ──
    // Seulement des cas sans ambiguïté : une liste courte de mots connus.

    // Anglais : "thanks you" → "thank you"
    const thanksYou = message.match(/(thanks)\s+(you)(?!\p{L})/iu)
    if (langue === 'Anglais' && thanksYou)
    {
        trouvees.push({ faux: `${thanksYou[1]} ${thanksYou[2]}`, correct: `${thanksYou[1][0]}hank ${thanksYou[2]}`, explication: 'on dit « thank you » (ou « thanks »)' })
    }

    // Anglais : "a" devant un mot qui commence par une voyelle → "an" (liste de mots courants)
    const aVoyelle = message.match(/(^|[^\p{L}])(a)\s+(orange|apple|egg|onion|ice|hour|umbrella|omelette|apartment)(?!\p{L})/iu)
    if (langue === 'Anglais' && aVoyelle)
    {
        trouvees.push({ faux: `${aVoyelle[2]} ${aVoyelle[3]}`, correct: `${aVoyelle[2]}n ${aVoyelle[3]}`, explication: 'accord (« an » devant une voyelle)' })
    }

    // Espagnol : "una agua" → "un agua", "mucho hambre" → "mucha hambre"
    // (agua et hambre sont féminins, mais on dit "un agua" à cause du "a" accentué)
    const unaAgua = message.match(/(una)\s+(agua)(?!\p{L})/iu)
    if (langue === 'Espagnol' && unaAgua)
    {
        trouvees.push({ faux: `${unaAgua[1]} ${unaAgua[2]}`, correct: `${unaAgua[1][0]}n ${unaAgua[2]}`, explication: 'accord (on dit « un agua »)' })
    }
    const muchoHambre = message.match(/(mucho)\s+(hambre)(?!\p{L})/iu)
    if (langue === 'Espagnol' && muchoHambre)
    {
        trouvees.push({ faux: `${muchoHambre[1]} ${muchoHambre[2]}`, correct: `${muchoHambre[1].slice(0, -1)}a ${muchoHambre[2]}`, explication: 'accord (hambre est féminin)' })
    }

    // Français : un nombre (deux à dix) + un nom courant au singulier → pluriel
    const NOMS_FR = { personne: 'personnes', jour: 'jours', nuit: 'nuits', semaine: 'semaines', heure: 'heures', chambre: 'chambres', billet: 'billets', enfant: 'enfants', an: 'ans', gâteau: 'gâteaux', croissant: 'croissants', café: 'cafés', place: 'places' }
    const nombreNom = message.match(/(^|[^\p{L}])(deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\s+(\p{L}+)(?!\p{L})/iu)
    if (langue === 'Français' && nombreNom && NOMS_FR[nombreNom[3].toLowerCase()])
    {
        trouvees.push({ faux: `${nombreNom[2]} ${nombreNom[3]}`, correct: `${nombreNom[2]} ${NOMS_FR[nombreNom[3].toLowerCase()]}`, explication: 'accord (pluriel)' })
    }
    // Français : "les / des / mes... gâteau" → "gâteaux" (les noms en -eau prennent un x au pluriel)
    const plurielEau = message.match(/(^|[^\p{L}])(les|des|mes|tes|ses|nos|vos|ces)\s+(\p{L}+eau)(?!\p{L})/iu)
    if (langue === 'Français' && plurielEau)
    {
        trouvees.push({ faux: `${plurielEau[2]} ${plurielEau[3]}`, correct: `${plurielEau[2]} ${plurielEau[3]}x`, explication: 'accord (pluriel en -x)' })
    }

    // Allemand : "ein" devant un nom féminin → "eine" ; "ein" devant un nom masculin après möchte / nehme... → "einen"
    const FEMININS_DE = ['Brezel', 'Tasse', 'Flasche', 'Cola', 'Suppe', 'Pizza', 'Fahrkarte', 'Wohnung', 'Frage', 'Karte']
    const MASCULINS_DE = ['Kaffee', 'Tee', 'Kuchen', 'Saft', 'Wein', 'Salat', 'Tisch', 'Termin', 'Apfelstrudel', 'Fahrschein']
    if (langue === 'Allemand')
    {
        const einFem = message.match(new RegExp(`(^|[^\\p{L}])(ein)\\s+(${FEMININS_DE.join('|')})(?!\\p{L})`, 'iu'))
        if (einFem) trouvees.push({ faux: `${einFem[2]} ${einFem[3]}`, correct: `${einFem[2]}e ${einFem[3]}`, explication: `accord (« ${einFem[3]} » est féminin)` })

        const einMasc = message.match(new RegExp(`(möchte|nehme|hätte gern|brauche|kaufe|bestelle)\\s+(ein)\\s+(${MASCULINS_DE.join('|')})(?!\\p{L})`, 'iu'))
        if (einMasc) trouvees.push({ faux: `${einMasc[2]} ${einMasc[3]}`, correct: `${einMasc[2]}en ${einMasc[3]}`, explication: 'accord (accusatif masculin : « einen »)' })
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
const EXPLICATION_ACCENT = { 'Anglais': 'accent manquant', 'Espagnol': 'accent manquant', 'Français': 'accent manquant', 'Allemand': 'Umlaut manquant' }
const EXPLICATION_ORTHOGRAPHE = { 'Anglais': 'orthographe', 'Espagnol': 'orthographe', 'Français': 'orthographe', 'Allemand': 'orthographe' }
const EXPLICATION_MAJUSCULE = { 'Espagnol': 'majuscule', 'Français': 'majuscule', 'Allemand': 'majuscule (les noms en prennent une)' }

function corrigerExplication(e, langue)
{
    // Anglais : "i" → "I", "i've" → "I've"... la vraie raison n'est pas "début de phrase"
    if (langue === 'Anglais' && /^i\b/.test(e.faux) && /^I\b/.test(e.correct))
    {
        return { ...e, explication: '« I » prend toujours une majuscule' }
    }
    const sansAccents = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '')
    if (e.faux !== e.correct && sansAccents(e.faux).toLowerCase() === sansAccents(e.correct).toLowerCase()
        && sansAccents(e.correct) !== e.correct && EXPLICATION_ACCENT[langue])
    {
        return { ...e, explication: EXPLICATION_ACCENT[langue] }
    }
    if (e.faux !== e.correct && e.faux.toLowerCase() === e.correct.toLowerCase() && EXPLICATION_MAJUSCULE[langue])
    {
        return { ...e, explication: EXPLICATION_MAJUSCULE[langue] }
    }
    // Le modèle parle d'accent ou de majuscule alors que ce n'est pas ça qui change → on dit juste "orthographe"
    // (ex : "Halo" → "Hallo" expliqué par "majuscule en début de phrase")
    if (/tilde|acento|accent|umlaut|majuscul|capital|großschreib|mayúscul/i.test(e.explication || '') && EXPLICATION_ORTHOGRAPHE[langue])
    {
        return { ...e, explication: EXPLICATION_ORTHOGRAPHE[langue] }
    }
    return e
}

// ── Explication affichée pour chaque type de faute (toujours en français) ──
// Avant, le modèle écrivait l'explication lui-même et la mettait souvent dans la langue du scénario.
const LIBELLES_TYPE = {
    orthographe: 'orthographe',
    accent: 'accent manquant',
    majuscule: 'majuscule',
    verbe: 'verbe (conjugaison)',
    temps: 'temps du verbe',
    accord: 'accord (genre / nombre)',
    mot: 'mot manquant ou en trop',
    preposition: 'préposition',
    ordre: 'ordre des mots',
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
                    // le modèle choisit le type dans cette liste ; c'est le code qui écrit l'explication en français
                    type: { type: 'string', enum: ['orthographe', 'accent', 'majuscule', 'verbe', 'temps', 'accord', 'mot', 'preposition', 'ordre', 'style'] },
                },
                required: ['faux', 'correct', 'type'],
            },
        },
    },
    required: ['erreurs'],
}

const SCHEMA_REPONSE = {
    type: 'object',
    properties: {
        reponse: { type: 'string' },
        // les suggestions = ce que L'APPRENANT pourrait répondre. Le nom du champ le dit clairement,
        // car les petits modèles suivent beaucoup le nom des champs. Exactement 3.
        learner_answers: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 },
    },
    required: ['reponse', 'learner_answers'],
}

const SCHEMA_SUGGESTIONS = {
    type: 'object',
    properties: {
        learner_answers: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 },
    },
    required: ['learner_answers'],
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
    return sansPonctuation(texte).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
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

    // Majuscule du premier mot d'une phrase (début du message, ou après . ! ?) : on l'ignore...
    // ex : "Ja. ich zahle bar" → "ich" n'est pas une vraie faute de langue
    const debutsDePhrase = (message || '').split(/[.!?¡¿]+/).map(p => sansPonctuation(p))
    const auDebutDuMessage = debutsDePhrase.some(p => p && p.startsWith(a))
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
        // "Est-ce qu'il y a… ?" est du français correct : le remplacer par "Y a-t-il… ?"
        // change seulement le registre, ce n'est pas une faute
        .filter(e => !(/est[- ]?ce qu/i.test(e.faux) && !/est-ce qu/i.test(e.correct)))
        // une correction qui AJOUTE seulement des mots déjà écrits dans le message = doublon
        // (ex : "i sneeze" → déjà "i" → "I", puis "sneeze" → "I sneeze")
        .filter(e =>
        {
            const motsFaux = pourChercher(e.faux).split(' ').filter(Boolean)
            const motsCorrect = pourChercher(e.correct).split(' ').filter(Boolean)
            if (motsCorrect.length <= motsFaux.length) return true
            const ajoutes = motsCorrect.filter(m => !motsFaux.includes(m))
            return !ajoutes.every(m => (' ' + messageCherche + ' ').includes(' ' + m + ' '))
        })
        // les mots entre guillemets sont des citations (souvent dans une autre langue) → on ne les corrige pas
        .filter(e =>
        {
            const citations = (message.match(/["«“„]([^"»”“]+)["»”“]/g) || []).map(pourChercher)
            return !citations.some(c => c.includes(pourChercher(e.faux)))
        })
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
async function corrigerMessage(message, scenario, langueEN, estLangueNonLatine, derniereReplique, langueInterface = 'fr')
{
    // Exemples de la langue du scénario (ou exemples simples pour les langues en ligne seulement)
    const exemples = EXEMPLES_CORRECTION[scenario.langue]
        || `"I want a coffee, please." → {"erreurs":[]}
"She go to school." → {"erreurs":[{"faux":"She go","correct":"She goes","type":"verbe"}]}`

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
"type" = the kind of mistake: orthographe, accent, majuscule, verbe (wrong form or person), temps (wrong tense), accord (gender or number), mot (missing or extra word, ex: a missing article), preposition (wrong preposition, ex: para/por, in/at, à/en), ordre (word order), style (not a real mistake).
${estLangueNonLatine ? `The learner may write in romanization (Latin letters). Never convert it to the native script. Only fix real sound or grammar mistakes.\n${reglesSaisie[scenario.langue] || ''}` : ''}
Reply only in JSON: {"erreurs":[{"faux":"...","correct":"...","type":"..."}]}`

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
            { format: SCHEMA_CORRECTION, maxTokens: 300, etiquette: 'correction' }
        )
        const brutes = lireJSON(brut)?.erreurs
        erreursModele = (Array.isArray(brutes) ? brutes : [])
            .filter(e => e && e.type !== 'style')          // "style" = pas une vraie faute
            .map(e =>
            {
                // même nombre de mots des 2 côtés ("mit Kart" → "mit Karte") :
                // aucun mot ne manque, c'est donc une faute d'orthographe
                const nbMots = t => (t || '').trim().split(/\s+/).filter(Boolean).length
                const type = e.type === 'mot' && nbMots(e.faux) === nbMots(e.correct) ? 'orthographe' : e.type
                return { ...e, type, explication: LIBELLES_TYPE[type] || e.explication || 'faute' }
            })
    } catch (err)
    {
        // Si l'appel échoue, on continue quand même (les fautes fréquentes sont toujours vérifiées)
        console.warn('Correction impossible :', err.message)
    }

    // Corrections du modèle + fautes fréquentes trouvées par le code,
    // puis le filtre enlève les fausses corrections et les doublons
    const toutes = [...chercherFautesFrequentes(message, scenario.langue), ...(Array.isArray(erreursModele) ? erreursModele : [])]
    return filtrerCorrections(toutes, message)
        .map(e => corrigerExplication(e, scenario.langue))
        .map(e => traduireExplication(e, langueInterface)) // en anglais si l'interface est en anglais
}

// ── Explications en anglais (interface EN, SCRUM-31) ──
// Les explications sont toujours écrites par le code (liste fixe), donc un simple dictionnaire suffit.
const EXPLICATIONS_EN = {
    'orthographe': 'spelling',
    'accent manquant': 'missing accent',
    'majuscule': 'capital letter',
    'majuscule (les noms en prennent une)': 'capital letter (nouns take one)',
    'verbe (conjugaison)': 'verb (conjugation)',
    'temps du verbe': 'verb tense',
    'accord (genre / nombre)': 'agreement (gender / number)',
    'mot manquant ou en trop': 'missing or extra word',
    'préposition': 'preposition',
    'ordre des mots': 'word order',
    'Umlaut manquant': 'missing Umlaut',
    'apostrophe manquante': 'missing apostrophe',
    'accent manquant (sí = oui)': 'missing accent (sí = yes)',
    'accord (accusatif masculin : « einen »)': 'agreement (masculine accusative: "einen")',
    'accord (hambre est féminin)': 'agreement ("hambre" is feminine)',
    'accord (on dit « un agua »)': 'agreement (we say "un agua")',
    'accord (pluriel en -x)': 'agreement (plural with -x)',
    'accord (pluriel)': 'agreement (plural)',
    'accord (« an » devant une voyelle)': 'agreement ("an" before a vowel)',
    'on dit « thank you » (ou « thanks »)': 'we say "thank you" (or "thanks")',
    'orthographe (« voir » = le verbe)': 'spelling ("voir" = the verb)',
    'préposition (on dit « gracias por »)': 'preposition (we say "gracias por")',
    '« I » prend toujours une majuscule': '"I" always takes a capital letter',
    'faute': 'mistake',
}

function traduireExplication(e, langueInterface)
{
    if (langueInterface !== 'en') return e
    // explication avec un mot qui change : « Brezel » est féminin
    const feminin = (e.explication || '').match(/^accord \(« (.+) » est féminin\)$/)
    if (feminin) return { ...e, explication: `agreement ("${feminin[1]}" is feminine)` }
    return { ...e, explication: EXPLICATIONS_EN[e.explication] || e.explication }
}

// ── Petits outils pour comparer des textes (protections dans le code) ──
// Mots d'un texte, en minuscules (sans les lignes 💡)
function motsDe(texte)
{
    return new Set((texte || '').toLowerCase().replace(/💡[^\n]*\n?/g, '').match(/\p{L}+/gu) || [])
}

// Ressemblance entre 2 textes : part des mots en commun (0 = rien en commun, 1 = mêmes mots)
function ressemblance(a, b)
{
    const A = motsDe(a), B = motsDe(b)
    if (!A.size || !B.size) return 0
    const communs = [...A].filter(m => B.has(m)).length
    return communs / Math.min(A.size, B.size)
}

// Mots interrogatifs : si 2 questions en ont un et qu'il est différent, ce ne sont pas les mêmes questions
// ("Wohin möchten Sie fahren?" ≠ "Wann möchten Sie fahren?")
const MOTS_QUESTION = new Set([
    'wohin', 'woher', 'wo', 'wann', 'was', 'wie', 'welche', 'welcher', 'welches', 'welchen', 'warum', 'wer',
    'where', 'when', 'what', 'which', 'how', 'who', 'why',
    'où', 'quand', 'quel', 'quelle', 'quels', 'quelles', 'comment', 'combien', 'pourquoi', 'qui', 'quoi',
    'dónde', 'adónde', 'cuándo', 'qué', 'cuál', 'cómo', 'cuánto', 'cuánta', 'cuántos', 'cuántas', 'quién',
])

// Deux questions qui demandent la même chose ?
function memeQuestion(a, b)
{
    const qa = [...motsDe(a)].filter(m => MOTS_QUESTION.has(m))
    const qb = [...motsDe(b)].filter(m => MOTS_QUESTION.has(m))
    if (qa.length && qb.length && !qa.some(m => qb.includes(m))) return false
    // le dernier mot porte souvent le sens ("... to drink?" ≠ "... to eat?")
    const dernier = t => [...motsDe(t)].pop()
    if (dernier(a) !== dernier(b)) return false
    return ressemblance(a, b) >= 0.75
}

// Couper un texte en phrases (marche aussi avec 。？！)
function decouperPhrases(texte)
{
    return (texte || '').match(/[^.!?。？！]+[.!?。？！]*/g)?.map(p => p.trim()).filter(Boolean) || []
}

// Dernière question d'une réplique ("... ?")
function derniereQuestion(texte)
{
    const questions = decouperPhrases((texte || '').replace(/💡[^\n]*\n?/g, '')).filter(p => /[?？]$/.test(p))
    return questions.at(-1) || ''
}

// ── Protection 1 : la réplique ne doit pas dépasser la longueur du niveau ──
// Le prompt demande déjà la bonne longueur. Le code coupe seulement si la réplique est
// nettement trop longue (plus de 1,5 fois la limite), pour ne pas enlever une info utile (ex : le prix).
// On garde alors les premières phrases + la question de la fin.
function raccourcir(reponse, niveau)
{
    const limite = LIMITES_NIVEAU[niveau] || LIMITES_NIVEAU['A1']
    const maxMots = Math.round(limite.mots * 1.5)
    const nbMots = t => (t.match(/\p{L}+/gu) || []).length
    if (nbMots(reponse) <= maxMots) return reponse

    const phrases = decouperPhrases(reponse)
    const question = phrases.filter(p => /[?？]$/.test(p)).at(-1)
    const gardees = []
    for (const p of phrases)
    {
        if (p === question) continue
        // on garde au moins une phrase, puis on s'arrête avant de dépasser la limite
        if (gardees.length && nbMots([...gardees, p, question || ''].join(' ')) > maxMots) break
        gardees.push(p)
        if (gardees.length >= limite.phrases - (question ? 1 : 0)) break
    }
    if (question) gardees.push(question)
    return gardees.join(' ')
}

// ── Suggestion trop longue pour le niveau → on garde le début (1re phrase, puis jusqu'à la 1re virgule) ──
// ex (B2) : "The sneezing is quite severe, happening several times an hour, and I feel..." → "The sneezing is quite severe."
function raccourcirSuggestion(sg, niveau)
{
    const max = (LIMITES_NIVEAU[niveau] || LIMITES_NIVEAU['A1']).motsSuggestion
    const nbMots = t => (t.match(/\p{L}+/gu) || []).length
    if (nbMots(sg) <= max) return sg
    let court = decouperPhrases(sg)[0] || sg
    if (nbMots(court) > max)
    {
        const finQuestion = /[?？]\s*$/.test(court)
        court = court.split(/[,，;]/)[0].trim().replace(/[.!?。？！]+$/, '') + (finQuestion ? '?' : '.')
    }
    return court
}

// ── Protection 2 : enlever les suggestions en double ──
// (deux suggestions qui disent la même chose, ou une phrase que l'apprenant a déjà dite)
function nettoyerSuggestions(suggestions, dejaDit, repliquePersonnage = '')
{
    const gardees = []
    for (const sg of (suggestions || []))
    {
        if (!sg || typeof sg !== 'string') continue
        // une question qui ressemble à celle du personnage = le modèle a écrit à la place du personnage
        // (ex : il demande "Wann fahren Sie?" et propose "Morgen fahren Sie?")
        if (/[?？]\s*$/.test(sg) && ressemblance(sg, repliquePersonnage) >= 0.6) continue
        // une phrase qui reprend presque la réplique du personnage = le modèle parle encore à sa place
        if (ressemblance(sg, repliquePersonnage) >= 0.8) continue
        if (gardees.some(g => ressemblance(g, sg) >= 0.8)) continue
        if (dejaDit.some(d => ressemblance(d, sg) >= 0.8)) continue
        gardees.push(sg.trim())
    }
    return gardees.slice(0, 3)
}

// ── Appel 2 : la réplique du personnage + 3 suggestions ─────────
// Prompt court et toujours dans le même ordre : RÔLE → ÉTAPES → RÈGLES → SUGGESTIONS → EXEMPLE → FORMAT.
// Un petit modèle suit mieux quelques règles claires et un exemple qu'une longue liste de règles.
// texteSeul = true → version mot par mot : la réplique en texte simple, sans JSON ni suggestions
// (un JSON ne peut pas s'afficher proprement mot par mot ; les suggestions sont demandées après)
function construirePromptPersonnage(scenario, niveau, langueEN, estLangueNonLatine, questionInterdite, questionsApprenant = [], texteSeul = false)
{
    const limite = LIMITES_NIVEAU[niveau] || LIMITES_NIVEAU['A1']
    // version locale si elle existe, sinon le prompt d'origine du scénario
    const role = scenario.promptLocal || scenario.systemPrompt
    const etapes = Array.isArray(scenario.etapes) ? scenario.etapes : []

    return `### ROLE
${role}
You talk with a ${langueEN} learner (level ${niveau}). The learner's role (in French): "${scenario.description}"
${etapes.length ? `
### STEPS OF THE SCENE
${etapes.map((e, i) => `${i + 1}. ${e}`).join('\n')}
The steps are only a guide for you. The learner is free: if they ask something else, change the order or add details, follow them.
Otherwise, find the first step that is not done yet and do only that step.
A step is done when the learner answered it, or when the learner already gave this information before you asked (example: they already said the city, so never ask "where do you want to go?"). Never ask again for something the learner already said. If the learner did not answer your last question, answer them first, then ask your question again.
If all the steps are done (you already said goodbye), just say goodbye again in a few words: never start the scene again.
` : ''}
### RULES
1. Speak only ${langueEN}${estLangueNonLatine ? ' (native script only)' : ''}, as your character, with correct punctuation and accents. Never correct the learner, but always use the correct form yourself: never repeat the learner's mistake (if they write "a orange juice", you write "an orange juice"). Never speak as the learner (you give the information, the learner asks for it).
2. Use what the learner just said. Never ask again for something they already told you. If they ask a question, answer it first. Stay consistent with what you already said (prices, times...).
3. Level ${niveau}: ${limite.style}. Maximum ${limite.phrases} sentences and ${limite.mots} words.
4. End with ONE short question that leads to the next step (except when you say goodbye).
5. If the learner goes off topic, say so kindly in one sentence and go back to the scene.
${questionInterdite ? `You already asked "${questionInterdite}". Do NOT ask it again: go to the next step.\n` : ''}${questionsApprenant.length ? `
### THE LEARNER JUST ASKED YOU
${questionsApprenant.map(q => `"${q}"`).join('\n')}
Your reply MUST start with a short answer to this.
` : ''}
${texteSeul ? `### EXAMPLE (a waiter, level A2 — in English only to show the format; you speak ${langueEN})
Learner: "I want the chicken, please."
Good choice! What would you like to drink?
Learner: "Thank you."
You're welcome. Have a nice evening!

### FORMAT
Reply with your character's words only, in plain text: no JSON, no quotes, no name or label before the text.` : `### LEARNER ANSWERS
"learner_answers" = 3 short answers that the LEARNER could say to YOU (the learner speaks, not you): they answer your question, in ${langueEN}, level ${niveau}, maximum ${limite.motsSuggestion} words each, 3 different ideas, never something the learner already said. Never copy your own question.
If your reply has no question, give 3 things the LEARNER could say next (see the second example).

### EXAMPLE (a waiter, level A2 — in English only to show the format; you speak ${langueEN})
Learner: "I want the chicken, please."
{"reponse":"Good choice! What would you like to drink?","learner_answers":["A glass of water, please.","An orange juice, please.","Nothing, thank you."]}
Learner: "Thank you."
{"reponse":"You're welcome. Have a nice evening!","learner_answers":["Thank you, goodbye!","Can I have the bill, please?","You too, have a nice evening!"]}

### FORMAT
Reply only in JSON: {"reponse":"...","learner_answers":["...","...","..."]}`}`
}

// ── Appel de secours : seulement les suggestions, du point de vue de l'apprenant ──
// historiqueRecent (facultatif) : les derniers messages, pour que les suggestions suivent
// ce qui s'est déjà passé (ex : ne pas proposer « visiter l'appartement » pendant la visite)
async function suggestionsSeules(repliquePersonnage, scenario, niveau, langueEN, historiqueRecent = [])
{
    const resume = historiqueRecent
        .slice(-6)
        .map(m => `${m.role === 'user' ? 'Learner' : 'Other person'}: ${(m.contenu || '').split('\n').filter(l => !l.trim().startsWith('💡')).join(' ').trim()}`)
        .filter(l => !l.endsWith(':'))
        .join('\n')
    const systemPrompt =
        `You help a ${langueEN} learner (level ${niveau}) in a role-play. The learner's role (in French): "${scenario.description}"
${resume ? `What happened just before:\n${resume}\n` : ''}The other person just said to the learner: "${repliquePersonnage}"
Write 3 short answers (one sentence each) that the LEARNER could say back. The learner answers, the learner does not ask the same question back.
The answers follow the conversation: never suggest something that is already done or already said (example: do not ask to visit a place you are already visiting).
In ${langueEN}, level ${niveau}, maximum ${(LIMITES_NIVEAU[niveau] || LIMITES_NIVEAU['A1']).motsSuggestion} words each, 3 different ideas.
Reply only in JSON: {"learner_answers":["...","...","..."]}`
    try
    {
        const brut = await envoyerMessage(systemPrompt, [], 'Write the 3 learner answers.', 0.5, 'gpt-4o-mini',
            { format: SCHEMA_SUGGESTIONS, maxTokens: 120, etiquette: 'suggestions' })
        const json = lireJSON(brut)
        return Array.isArray(json?.learner_answers) ? json.learner_answers : []
    } catch (err)
    {
        console.warn('Suggestions impossibles :', err.message)
        return []
    }
}

async function repondreEnPersonnage(message, historique, scenario, niveau, langueEN, estLangueNonLatine)
{
    // On enlève les lignes "💡 Correction" de l'historique (sinon le modèle les recopie)
    // On garde toute la conversation jusqu'à 30 messages (≈ 1 200 tokens : ça tient largement
    // dans la mémoire du modèle, num_ctx 4096). Au-delà : le DÉBUT (4 messages) + les 26 derniers.
    // (avec moins de messages, il oubliait ce qui avait été décidé : heure de visite, destination...)
    const { propre: historiqueNettoye, court: historiqueCourt } = preparerHistorique(historique)

    // Toutes les questions déjà posées par le personnage (pour repérer une question reposée)
    const questionsDejaPosees = historiqueNettoye
        .filter(m => m.role === 'assistant')
        .map(m => derniereQuestion(m.contenu))
        .filter(Boolean)

    // Les questions posées par l'apprenant dans son message (ex : "Am Abend. Gibt es ein Restaurant im Zug?")
    // → on les rappelle au modèle, sinon il répond seulement à la 1re partie du message
    const estTechnique = message.startsWith('__SUGGESTIONS_ONLY__') || message.startsWith('Begin the scenario now')
    const questionsApprenant = estTechnique ? [] : decouperPhrases(message).filter(p => /[?？]$/.test(p))

    // Un appel au modèle → { reponse, suggestions } ou null si le JSON est illisible
    const appeler = async (questionInterdite) =>
    {
        const brut = await envoyerMessage(
            construirePromptPersonnage(scenario, niveau, langueEN, estLangueNonLatine, questionInterdite, questionsApprenant)
                + rappelsScene(historiqueNettoye),
            historiqueCourt,
            message,
            0.6,                  // température moyenne → naturel, mais moins d'inventions
            'gpt-4o-mini',
            { format: SCHEMA_REPONSE, maxTokens: 300, etiquette: 'personnage' }
        )
        const json = lireJSON(brut)
        if (!json?.reponse) return { reponse: (brut || '').replace(/```json|```/g, '').trim(), suggestions: [] }
        return { reponse: json.reponse, suggestions: json.learner_answers || json.suggestions || [] }
    }

    let resultat = await appeler(null)

    // Protection 5 : le personnage a déjà dit au revoir → la scène est finie.
    // Si l'apprenant parle encore, on répond, mais sans nouvelle question
    // (sinon le personnage recommence la scène : "¿Qué desea beber?")
    resultat.reponse = enleverQuestionFinDeScene(resultat.reponse, historiqueNettoye)

    // Protection 3 : le personnage repose une question déjà posée (même au début de la conversation,
    // ex : "Möchten Sie etwas zu trinken?" alors que l'apprenant a déjà commandé) → on régénère UNE fois
    const nouvelleQuestion = derniereQuestion(resultat.reponse)
    const questionReposee = nouvelleQuestion &&
        questionsDejaPosees.find(q => memeQuestion(q, nouvelleQuestion))
    if (questionReposee)
    {
        console.log('[chat] question déjà posée → nouvelle réponse')
        resultat = await appeler(questionReposee)
    }

    // Ce que l'apprenant a déjà dit (pour enlever les suggestions qui le répètent)
    const dejaDit = (historique || []).filter(m => m.role === 'user').map(m => m.contenu).concat(message)
    const reponse = raccourcir(resultat.reponse.trim(), niveau)
    const brutes = (Array.isArray(resultat.suggestions) ? resultat.suggestions : [])
        .filter(sg => typeof sg === 'string').map(sg => raccourcirSuggestion(sg, niveau))
    let suggestions = nettoyerSuggestions(brutes, dejaDit, reponse)

    // Protection 4 : s'il reste moins de 2 bonnes suggestions, on les redemande avec un prompt
    // qui ne fait QUE ça (une seule tâche, très claire, en se mettant à la place de l'apprenant)
    if (suggestions.length < 2)
    {
        console.log('[chat] suggestions refaites (mauvais rôle ou doublons)')
        const secours = (await suggestionsSeules(reponse, scenario, niveau, langueEN, [...historiqueNettoye, { role: 'user', contenu: message }])).map(sg => raccourcirSuggestion(sg, niveau))
        suggestions = nettoyerSuggestions(secours, dejaDit, reponse)
    }

    return { reponse, suggestions }
}

// ── Outils communs aux 2 versions du personnage (normale et mot par mot) ──

// Historique pour le modèle : sans les lignes 💡 ; si la conversation est longue,
// on garde le début (qui pose la scène) + la fin
function preparerHistorique(historique)
{
    const propre = (historique || []).map(m => ({
        ...m,
        contenu: m.role === 'user'
            ? m.contenu
            : (m.contenu || '').split('\n').filter(l => !l.trim().startsWith('💡')).join('\n').trim(),
    }))
    const court = propre.length > 30 ? [...propre.slice(0, 4), ...propre.slice(-26)] : propre
    return { propre, court }
}

// Le personnage a-t-il déjà dit au revoir ? (= la scène est finie)
const AU_REVOIR = /(?<!\p{L})(adiós|adios|hasta luego|hasta pronto|auf wiedersehen|tschüss|goodbye|good bye|bye|au revoir|à bientôt|que tenga un buen día|einen schönen (tag|abend)|have a (nice|good|great) day|bonne (journée|soirée))(?!\p{L})/iu
function sceneEstFinie(historiquePropre)
{
    return historiquePropre.some(m => m.role === 'assistant' && AU_REVOIR.test(m.contenu))
}

// Lignes ajoutées au prompt pour éviter les répétitions AVANT qu'elles arrivent
// (indispensable en mot par mot : le texte est déjà affiché, on ne peut plus le refaire)
function rappelsScene(historiquePropre)
{
    const dejaPosees = [...new Set(historiquePropre
        .filter(m => m.role === 'assistant')
        .map(m => derniereQuestion(m.contenu))
        .filter(Boolean))].slice(-8)
    let texte = ''
    if (dejaPosees.length)
        texte += `\n### QUESTIONS YOU ALREADY ASKED (the learner already answered them: NEVER ask them again)\n${dejaPosees.map(q => '- ' + q).join('\n')}\n`
    if (sceneEstFinie(historiquePropre))
        texte += `\n### THE SCENE IS OVER (you already said goodbye)\nAnswer the learner in one short sentence. Do NOT ask any question. Do NOT start the scene again.\n`
    return texte
}

// Scène finie → on enlève la question de la fin si le modèle en a quand même mis une
function enleverQuestionFinDeScene(reponse, historiquePropre)
{
    if (!sceneEstFinie(historiquePropre)) return reponse
    const phrases = decouperPhrases(reponse)
    if (phrases.length > 1 && /[?？]$/.test(phrases[phrases.length - 1])) return phrases.slice(0, -1).join(' ')
    return reponse
}

// ── Appel 2, version MOT PAR MOT (POST /api/chat/stream) ──
// Même prompt que repondreEnPersonnage, mais en texte simple, envoyé morceau par morceau.
// onMorceau(texte) est appelé à chaque nouveau bout de la réplique.
// Différences avec la version normale :
//   - pas de 2e essai si la question est répétée (le texte est déjà affiché à l'écran)
//   - raccourcir() est appliqué à la fin : le texte final (sauvegardé) respecte la longueur du niveau
// avecSuggestions = false → on ne demande pas les suggestions (elles seront demandées plus tard, si l'élève clique sur « Aide »)
async function repondreEnPersonnageStream(message, historique, scenario, niveau, langueEN, estLangueNonLatine, onMorceau, avecSuggestions = true)
{
    // Même historique que la version normale (début + fin des longues conversations)
    const { propre: historiquePropre, court: historiqueCourt } = preparerHistorique(historique)

    // Les questions posées par l'apprenant dans son message (même règle que la version normale)
    const estTechnique = message.startsWith('__SUGGESTIONS_ONLY__') || message.startsWith('Begin the scenario now')
    const questionsApprenant = estTechnique ? [] : decouperPhrases(message).filter(p => /[?？]$/.test(p))

    // Questions déjà posées + scène finie : servent à filtrer ce qu'on affiche ET le texte final
    const dejaPosees = historiquePropre.filter(m => m.role === 'assistant').map(m => derniereQuestion(m.contenu)).filter(Boolean)
    const sceneFinie = sceneEstFinie(historiquePropre)
    const aCacher = (phrase) => /[?？]\s*$/.test(phrase) &&
        (sceneFinie || dejaPosees.some(q => memeQuestion(q, phrase.trim())))

    // Affichage : la 1re phrase part mot par mot (l'apprenant voit tout de suite la réponse arriver).
    // Les phrases suivantes partent une fois finies : une question déjà posée (ou une question après
    // l'au revoir) n'est alors jamais affichée, au lieu d'apparaître puis de disparaître.
    let recu = '', envoye = 0, premiereFinie = false
    const FIN_PHRASE = /[.!?。！？]+(\s+|$)/g
    function afficher(final)
    {
        if (!premiereFinie)
        {
            FIN_PHRASE.lastIndex = 0
            const fin = FIN_PHRASE.exec(recu)
            const limite = fin && (fin[1] || final) ? fin.index + fin[0].length : recu.length
            if (limite > envoye) { onMorceau(recu.slice(envoye, limite)); envoye = limite }
            if (!(fin && (fin[1] || final))) return
            premiereFinie = true
        }
        // phrases complètes après ce qui est déjà envoyé
        const reste = recu.slice(envoye)
        const morceaux = reste.match(/[^.!?。！？]*[.!?。！？]+(\s+|$)/g) || []
        for (const phrase of morceaux)
        {
            if (!final && !/\s$/.test(phrase) && envoye + phrase.length === recu.length) break // pas encore sûre d'être finie
            if (!aCacher(phrase)) onMorceau(phrase)
            envoye += phrase.length
        }
        // fin du texte sans ponctuation
        if (final && envoye < recu.length)
        {
            const dernier = recu.slice(envoye)
            if (!aCacher(dernier)) onMorceau(dernier)
            envoye = recu.length
        }
    }

    // 1. La réplique, en texte simple, envoyée mot par mot
    const texte = await envoyerMessageStream(
        construirePromptPersonnage(scenario, niveau, langueEN, estLangueNonLatine, null, questionsApprenant, true)
            + rappelsScene(historiquePropre),
        historiqueCourt,
        message,
        (morceau) => { recu += morceau; afficher(false) },
        0.6,                  // même température que la version normale
        { maxTokens: 200, etiquette: 'personnage (mot par mot)' }
    )
    afficher(true)
    let reponse = raccourcir(enleverQuestionFinDeScene((texte || '').trim(), historiquePropre), niveau)

    // Question déjà posée (ex : "Are you ready to order?" alors que la commande est faite) :
    // le texte est déjà affiché, on ne peut pas régénérer → on enlève cette question du texte final
    // (le texte final remplace la bulle à l'écran)
    const nouvelleQuestion = derniereQuestion(reponse)
    const phrases = decouperPhrases(reponse)
    if (nouvelleQuestion && phrases.length > 1 && dejaPosees.some(q => memeQuestion(q, nouvelleQuestion)))
    {
        console.log('[chat] question déjà posée (mot par mot) → enlevée')
        reponse = phrases.slice(0, -1).join(' ')
    }

    // 2. Les suggestions, demandées après (même appel et même nettoyage que la "protection 4")
    //    Hors ligne, elles ne sont plus demandées ici : un appel de moins au modèle pour chaque message
    if (!avecSuggestions) return { reponse, suggestions: [] }
    const dejaDit = (historique || []).filter(m => m.role === 'user').map(m => m.contenu).concat(message)
    const suggestions = nettoyerSuggestions(
        await suggestionsSeules(reponse, scenario, niveau, langueEN, [...historiquePropre, { role: 'user', contenu: message }]),
        dejaDit, reponse)

    return { reponse, suggestions }
}

// ── POST /api/chat/message ──
const envoyerMessageChat = async (req, res) =>
{
    // langueInterface = 'fr' ou 'en' (pour la langue des explications des corrections)
    const { scenarioId, historique, message, langueInterface } = req.body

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
            estMessageTechnique ? [] : corrigerMessage(message, scenario, langueEN, estLangueNonLatine, derniereReplique, langueInterface),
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
    // langueInterface = 'fr' ou 'en' (pour la langue des explications des corrections)
    // sansSuggestions = true → pas de suggestions après la réplique (l'élève les demande avec le bouton « Aide »)
    const { scenarioId, historique, message, langueInterface, sansSuggestions } = req.body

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

    // Pendant que le modèle prépare la correction, le serveur n'envoie rien pendant quelques secondes.
    // Certains réseaux coupent une connexion "silencieuse" → j'envoie un petit signal toutes les 5 s.
    // (le frontend ignore les événements "ping")
    const signalVie = setInterval(() => envoyer({ type: 'ping' }), 5000)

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

        // 1. La réplique (mot par mot) part EN PREMIER : sur la station (CPU), Ollama traite
        //    les demandes une par une → l'apprenant voit la réponse arriver plus tôt.
        // "debutReplique" se résout au 1er morceau reçu : Ollama a alors commencé la réplique
        let signalerDebut
        const debutReplique = new Promise(resolve => { signalerDebut = resolve })
        const promesseReplique = repondreEnPersonnageStream(
            message, historique, scenario, niveauUser, langueEN, estLangueNonLatine,
            (morceau) =>
            {
                signalerDebut()
                envoyer({ type: 'morceau', texte: morceau })
            },
            !sansSuggestions
        )
        promesseReplique.then(signalerDebut, signalerDebut) // au cas où aucun morceau n'arrive (erreur)

        // 2. La correction est demandée seulement quand la réplique a commencé :
        //    sinon elle peut arriver chez Ollama la première, et la réplique attend derrière elle.
        //    Dès qu'elle est prête, je l'envoie au frontend.
        const promesseCorrections = debutReplique.then(() => estMessageTechnique
            ? []
            : corrigerMessage(message, scenario, langueEN, estLangueNonLatine, derniereReplique, langueInterface)
        ).then(corrections =>
        {
            envoyer({ type: 'corrections', data: corrections })
            return corrections
        })

        // 3. Fin de la réplique, puis les suggestions
        const { reponse, suggestions } = await promesseReplique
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
        clearInterval(signalVie) // plus besoin du signal
        res.end() // je ferme le flux
    }
}

// ── Suggestions à la demande (bouton « Aide » du chat) ──
// POST /api/chat/suggestions { scenarioId, historique }
// Avant, les 3 suggestions (+ leurs 3 traductions) étaient demandées après CHAQUE message.
// Sur la station sans carte graphique, ça faisait 4 appels au modèle en plus par message.
// Maintenant, elles sont demandées seulement quand l'élève en a besoin.
const demanderSuggestions = async (req, res) =>
{
    try
    {
        const { scenarioId, historique } = req.body
        const scenario = await Scenario.findById(scenarioId)
        if (!scenario) return res.status(404).json({ message: 'Scénario introuvable' })

        const niveau = req.user.langues?.find(l => l.langue === scenario.langue)?.niveau || 'A1'
        const langueEN = LANGUES_EN[scenario.langue] || scenario.langue
        const { propre } = preparerHistorique(historique || [])

        // la dernière réplique du personnage, sans les lignes 💡 / 💬
        const dernier = [...propre].reverse().find(m => m.role === 'assistant')
        const replique = (dernier?.contenu || '').split('\n').filter(l => !/^\s*(💡|💬)/.test(l)).join(' ').trim()
        if (!replique) return res.json({ suggestions: [] })

        const dejaDit = propre.filter(m => m.role === 'user').map(m => m.contenu)
        const suggestions = nettoyerSuggestions(
            (await suggestionsSeules(replique, scenario, niveau, langueEN, propre)).map(sg => raccourcirSuggestion(sg, niveau)),
            dejaDit, replique)
        res.json({ suggestions })
    } catch (err)
    {
        console.error('Erreur suggestions :', err.message)
        res.status(500).json({ message: 'Erreur IA' })
    }
}

module.exports = { envoyerMessageChat, envoyerMessageChatStream, demanderSuggestions, traduireExplication, decouperPhrases, ressemblance, filtrerCorrections, chercherFautesFrequentes, corrigerExplication, raccourcir, nettoyerSuggestions, construirePromptPersonnage }