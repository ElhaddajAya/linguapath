// ============================================================
// test2_conversations.js
// Test 2 : conversation réelle LinguaTalk avec les modèles locaux
//
// Idée : on utilise le VRAI chatController.js de la V1 (même prompt,
// même lecture du JSON, même appel des suggestions), mais on remplace
// l'appel à OpenAI par un appel au modèle local (Ollama).
//
// Pour chaque modèle : 16 conversations (2 par langue), 3 messages chacune.
// On vérifie : JSON valide, suggestions présentes, détection des fautes,
// temps de réponse, taille du prompt.
// Si une clé OpenAI est donnée, GPT-4o mini note aussi chaque réponse
// (rôle, langue, correction, niveau).
//
// Utilisation (PowerShell) :
//   $env:BACKEND_PATH = "D:\chemin\vers\linguapath\backend"   (le dossier qui contient controllers/)
//   $env:OPENAI_API_KEY = "sk-..."                             (optionnel, pour la notation)
//   node test2_conversations.js
// ============================================================

const fs = require("fs");
const path = require("path");

// ------------------------------------------------------------
// 1. Réglages
// ------------------------------------------------------------
// Modèles à tester. Par défaut le modèle choisi ; pour comparer :
//   $env:MODELES="gemma4:e2b,gemma4:e4b"; node test2_conversations.js
const MODELES = (process.env.MODELES || "gemma4:e2b").split(",").map((m) => m.trim()).filter(Boolean);
// Rôle de l'apprenant, comme le champ "description" des scénarios dans MongoDB
// (le prompt du chat l'utilise pour savoir qui parle dans les suggestions)
const DESCRIPTIONS = {
  "de-3": "Achète un billet de train à la gare centrale de Berlin.",
  "en-1": "Tu ne te sens pas bien — décris tes symptômes au médecin.",
  "en-2": "Tu es client au restaurant — commande ton repas.",
  "fr-1": "Tu es client à la boulangerie — achète du pain et des viennoiseries.",
  "fr-2": "Tu passes un entretien d'embauche — présente-toi au recruteur.",
  "es-1": "Tu es client à l'hôtel — fais ta réservation à la réception.",
  "es-2": "Tu es client à la pharmacie — explique ton problème au pharmacien.",
  "de-1": "Tu fais tes courses au supermarché — demande ce dont tu as besoin.",
  "de-2": "Tu cherches un appartement — pose tes questions au propriétaire.",
};

// 127.0.0.1 plutôt que "localhost" : Node essaie parfois l'adresse IPv6 (::1) et n'arrive pas à joindre Ollama
const URL_OLLAMA = (process.env.OLLAMA_URL || "http://127.0.0.1:11434") + "/api/chat";
const BACKEND = process.env.BACKEND_PATH;
const CLE_OPENAI = process.env.OPENAI_API_KEY; // optionnelle
const FICHIER_RESULTATS = "resultats_test2.csv";

if (!BACKEND) {
  console.error('Chemin du backend manquant. Tapez d\'abord : $env:BACKEND_PATH = "D:\\...\\backend"');
  process.exit(1);
}

// ------------------------------------------------------------
// 2. Les 16 conversations de test (2 par langue)
//    erreur = la faute que l'apprenant a faite (null = message correct)
// ------------------------------------------------------------
const CONVERSATIONS = [
  {
    id: "de-3", langue: "Allemand", niveau: "A1", titre: "Acheter des billets de train", theme: "Voyage",
    systemPrompt: "Tu es Klaus, guichetier à la gare centrale de Berlin. Aide le client à acheter son billet de train.",
    // conversation plus longue (6 tours) pour voir si le modèle se souvient et ne tourne pas en boucle
    messages: [
      { texte: "Guten Tag! Ich möchte eine Fahrkarte nach München, bitte.", erreur: null },
      { texte: "Ich fahre morgen fruh.", erreur: "'fruh' → 'früh'" },
      { texte: "Ich fahre um neun Uhr.", erreur: null },
      { texte: "Ich möchte die zweite Klasse.", erreur: null },
      { texte: "Ich habe keine Bahncard.", erreur: null },
      { texte: "Ja, ich möchte einen Sitzplatz.", erreur: null },
    ],
  },
  {
    id: "en-1", langue: "Anglais", niveau: "B1", titre: "Chez le médecin", theme: "Santé",
    systemPrompt: "Tu es le Dr Smith, médecin généraliste. Un patient vient en consultation. Pose-lui des questions sur ses symptômes et donne des conseils simples.",
    messages: [
      { texte: "Hello doctor, I have headache since two days.", erreur: "'I have headache since two days' → 'I have had a headache for two days'" },
      { texte: "It hurts more in the morning.", erreur: null },
      { texte: "Yesterday I take an aspirin but it don't help.", erreur: "'take' → 'took' et 'don't' → 'didn't'" },
    ],
  },
  {
    id: "en-2", langue: "Anglais", niveau: "A2", titre: "Au restaurant", theme: "Restaurant",
    systemPrompt: "Tu es Tom, serveur dans un restaurant à Londres. Accueille le client, prends sa commande et réponds à ses questions.",
    messages: [
      { texte: "Hi, a table for two, please.", erreur: null },
      { texte: "I want the chicken and a orange juice.", erreur: "'a orange juice' → 'an orange juice'" },
      { texte: "How much it costs?", erreur: "'How much it costs?' → 'How much does it cost?'" },
    ],
  },
  {
    id: "fr-1", langue: "Français", niveau: "A2", titre: "À la boulangerie", theme: "Courses",
    systemPrompt: "Tu es Marie, boulangère à Lyon. Accueille le client, conseille-le et prends sa commande.",
    messages: [
      { texte: "Bonjour, je voudrais deux croissant.", erreur: "'deux croissant' → 'deux croissants'" },
      { texte: "Vous avez du pain complet ?", erreur: null },
      { texte: "Combien ça coûte en tout ?", erreur: null },
    ],
  },
  {
    id: "fr-2", langue: "Français", niveau: "B1", titre: "Entretien d'embauche", theme: "Travail",
    systemPrompt: "Tu es Mme Durand, responsable RH. Tu fais passer un entretien d'embauche pour un poste de développeur.",
    messages: [
      { texte: "Bonjour, je suis très content d'être ici.", erreur: null },
      { texte: "J'ai travaillé deux ans comme développeur et j'ai appris beaucoup des choses.", erreur: "'beaucoup des choses' → 'beaucoup de choses'" },
      { texte: "Si vous me choisiriez, je serais très motivé.", erreur: "'Si vous me choisiriez' → 'Si vous me choisissiez'" },
    ],
  },
  {
    id: "es-1", langue: "Espagnol", niveau: "A1", titre: "À l'hôtel", theme: "Voyage",
    systemPrompt: "Tu es Carlos, réceptionniste dans un hôtel à Madrid. Accueille le client et aide-le pour son arrivée.",
    messages: [
      { texte: "Hola, tengo una reserva.", erreur: null },
      { texte: "Mi nombre es Ana y soy de Marruecos.", erreur: null },
      { texte: "¿La habitación tiene un ducha?", erreur: "'un ducha' → 'una ducha'" },
    ],
  },
  {
    id: "es-2", langue: "Espagnol", niveau: "B1", titre: "À la pharmacie", theme: "Santé",
    systemPrompt: "Tu es Lucía, pharmacienne à Séville. Écoute le client et conseille-lui un médicament adapté.",
    messages: [
      { texte: "Buenos días, me duele mucho la garganta.", erreur: null },
      { texte: "Ayer yo tengo fiebre.", erreur: "'Ayer yo tengo' → 'Ayer tuve'" },
      { texte: "¿Puedo tomar este medicamento si soy embarazada?", erreur: "'soy embarazada' → 'estoy embarazada'" },
    ],
  },
  {
    id: "de-1", langue: "Allemand", niveau: "A2", titre: "Au supermarché", theme: "Courses",
    systemPrompt: "Tu es Herr Müller, employé dans un supermarché à Berlin. Aide le client à trouver les produits.",
    messages: [
      { texte: "Guten Tag, wo finde ich die Milch?", erreur: null },
      { texte: "Ich brauche auch ein Brot und zwei Apfel.", erreur: "'zwei Apfel' → 'zwei Äpfel'" },
      { texte: "Kann ich mit Karte bezahlen?", erreur: null },
    ],
  },
  {
    id: "de-2", langue: "Allemand", niveau: "B1", titre: "Chercher un appartement", theme: "Logement",
    systemPrompt: "Tu es Frau Schmidt, propriétaire d'un appartement à louer à Munich. Réponds aux questions d'une personne intéressée.",
    messages: [
      { texte: "Ich suche eine Wohnung, weil meine alte Wohnung ist zu klein.", erreur: "'weil meine alte Wohnung ist zu klein' → 'weil meine alte Wohnung zu klein ist'" },
      { texte: "Wie viel kostet die Miete pro Monat?", erreur: null },
      { texte: "Ich habe gestern die Anzeige gesehen und möchte die Wohnung besichtigen.", erreur: null },
    ],
  },
  {
    id: "ar-1", langue: "Arabe", niveau: "A1", titre: "Au marché", theme: "Courses",
    systemPrompt: "Tu es Ahmed, vendeur de fruits et légumes au marché. Accueille le client et réponds à ses questions.",
    messages: [
      { texte: "السلام عليكم، أريد تفاحا.", erreur: null },
      { texte: "كم ثمن هذا البرتقال؟", erreur: null },
      { texte: "هذا التفاح كبيرة.", erreur: "'كبيرة' → 'كبير' (accord avec التفاح)" },
    ],
  },
  {
    id: "ar-2", langue: "Arabe", niveau: "A2", titre: "En taxi", theme: "Transport",
    systemPrompt: "Tu es Youssef, chauffeur de taxi. Le client monte dans ton taxi. Discute avec lui pendant le trajet.",
    messages: [
      { texte: "مرحبا، أريد أن أذهب إلى المطار.", erreur: null },
      { texte: "أنا مستعجل لأن الطائرة يقلع بعد ساعة.", erreur: "'يقلع' → 'تقلع' (الطائرة est féminin)" },
      { texte: "شكرا، كم الأجرة؟", erreur: null },
    ],
  },
  {
    id: "zh-1", langue: "Chinois", niveau: "A1", titre: "Au café", theme: "Restaurant",
    systemPrompt: "Tu es Li, serveur dans un café à Pékin. Prends la commande du client.",
    messages: [
      { texte: "你好，我要一杯咖啡。", erreur: null },
      { texte: "我是很喜欢喝茶。", erreur: "'我是很喜欢' → '我很喜欢'" },
      { texte: "多少钱？", erreur: null },
    ],
  },
  {
    id: "zh-2", langue: "Chinois", niveau: "A2", titre: "À l'hôtel", theme: "Voyage",
    systemPrompt: "Tu es Wang, réceptionniste dans un hôtel à Shanghai. Accueille le client et aide-le.",
    messages: [
      { texte: "你好，我有一个预订。", erreur: null },
      { texte: "我想住两个晚上。", erreur: null },
      { texte: "房间里有没有空调吗？", erreur: "'有没有空调吗' → '有没有空调' ou '有空调吗'" },
    ],
  },
  {
    id: "ja-1", langue: "Japonais", niveau: "A1", titre: "Au restaurant", theme: "Restaurant",
    systemPrompt: "Tu es Tanaka, serveur dans un restaurant de ramen à Tokyo. Prends la commande du client.",
    messages: [
      { texte: "すみません、メニューをください。", erreur: null },
      { texte: "ラーメンを一つとお茶をください。", erreur: null },
      { texte: "このラーメンはおいしいでした。", erreur: "'おいしいでした' → 'おいしかったです'" },
    ],
  },
  {
    id: "ja-2", langue: "Japonais", niveau: "A2", titre: "À la gare", theme: "Transport",
    systemPrompt: "Tu es Suzuki, employé au guichet d'une gare à Osaka. Aide le voyageur à acheter son billet.",
    messages: [
      { texte: "すみません、東京駅に行きたいです。", erreur: null },
      { texte: "次の電車は何時に出ますか。", erreur: null },
      { texte: "切符を二枚が買いたいです。", erreur: "'二枚が買いたい' → '二枚買いたい'" },
    ],
  },
  {
    id: "ko-1", langue: "Coréen", niveau: "A1", titre: "Au café", theme: "Restaurant",
    systemPrompt: "Tu es Minji, serveuse dans un café à Séoul. Prends la commande du client.",
    messages: [
      { texte: "안녕하세요, 커피 한 잔 주세요.", erreur: null },
      { texte: "케이크을 하나 주세요.", erreur: "'케이크을' → '케이크를'" },
      { texte: "얼마예요?", erreur: null },
    ],
  },
  {
    id: "ko-2", langue: "Coréen", niveau: "A2", titre: "Shopping", theme: "Courses",
    systemPrompt: "Tu es Jisoo, vendeuse dans un magasin de vêtements à Séoul. Aide le client à choisir.",
    messages: [
      { texte: "이 티셔츠 다른 색이 있어요?", erreur: null },
      { texte: "어제 이 가게에 와요.", erreur: "'와요' → '왔어요' (passé)" },
      { texte: "조금 작아요. 더 큰 사이즈 있어요?", erreur: null },
    ],
  },
];

// ------------------------------------------------------------
// 3. On "branche" le vrai chatController.js sur Ollama
//    On remplace dans la mémoire de Node les fichiers Scenario.js et
//    openaiService.js par nos propres versions, AVANT de charger le controller.
// ------------------------------------------------------------
let modeleCourant = null;   // le modèle testé en ce moment
let scenarioCourant = null; // le scénario de la conversation en cours
let appelsDuTour = [];      // les appels au modèle pendant le message en cours

// Notre faux "envoyerMessage" : même signature que openaiService.js, mais appelle Ollama
async function envoyerMessageOllama(systemPrompt, historique = [], messageUser, temperature = 1, model, opts = {}) {
  // Même format de messages que dans openaiService.js
  const messages = [
    { role: "system", content: systemPrompt },
    ...historique.map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.contenu })),
    { role: "user", content: messageUser },
  ];

  const debut = Date.now();
  const reponse = await fetch(URL_OLLAMA, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modeleCourant,
      messages,
      stream: false,
      think: false,
      keep_alive: "30m",
      format: opts.format, // JSON forcé si le controller le demande (nouvelle version)
      // num_ctx = taille de la "mémoire" du modèle, assez grande pour que rien ne soit coupé
      options: { temperature, num_ctx: 8192, num_predict: opts.maxTokens || 1000 },
    }),
  });
  if (!reponse.ok) throw new Error(`Ollama (${reponse.status}) : ${await reponse.text()}`);
  const donnees = await reponse.json();

  // On garde une trace de chaque appel (texte brut, temps, taille du prompt)
  appelsDuTour.push({
    texte: donnees.message.content,
    temps: (Date.now() - debut) / 1000,
    tokensPrompt: donnees.prompt_eval_count || 0,
  });

  return donnees.message.content;
}

// On met nos faux modules dans le cache de Node
function remplacerModule(chemin, contenu) {
  const fichier = require.resolve(chemin);
  require.cache[fichier] = { id: fichier, filename: fichier, loaded: true, exports: contenu };
}
remplacerModule(path.join(BACKEND, "models", "Scenario"), { findById: async () => scenarioCourant });
// On remplace le service IA (aiService.js dans la version offline, openaiService.js dans la V1)
for (const nom of ["aiService", "openaiService"]) {
  try { remplacerModule(path.join(BACKEND, "services", nom), { envoyerMessage: envoyerMessageOllama }); } catch {}
}

// Maintenant on peut charger le vrai controller de la V1
const { envoyerMessageChat } = require(path.join(BACKEND, "controllers", "chatController"));
// Version locale des scénarios (prompt court + étapes), comme dans la base
const { trouverVersionLocale } = require(path.join(BACKEND, "data", "scenariosLocaux"));

// Appelle le controller comme le ferait Express, et récupère sa réponse
function appelerController(body, user) {
  return new Promise((resolve) => {
    const res = {
      statut: 200,
      status(code) { this.statut = code; return this; },
      json(data) { resolve({ statut: this.statut, data }); },
    };
    envoyerMessageChat({ body, user }, res);
  });
}

// ------------------------------------------------------------
// 4. Vérifier si le JSON renvoyé par le modèle est valide
//    (même logique que dans chatController.js)
// ------------------------------------------------------------
const VALID_ESCAPES = new Set(['"', "\\", "/", "b", "f", "n", "r", "t", "u"]);
function repairJson(str) {
  let out = "", inStr = false;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === "\\" && inStr) {
      const next = str[i + 1];
      if (VALID_ESCAPES.has(next)) { out += c + next; i++; } else out += "\\\\";
      continue;
    }
    if (c === '"') inStr = !inStr;
    else if (inStr && c === "\n") { out += "\\n"; continue; }
    else if (inStr && c === "\r") { out += "\\r"; continue; }
    else if (inStr && c === "\t") { out += "\\t"; continue; }
    out += c;
  }
  return out;
}

// Vrai si TOUS les appels du message ont renvoyé un JSON lisible
function tousJsonValides(appels) {
  return appels.length > 0 && appels.every((a) => lireObjet(a.texte) !== null);
}

function lireObjet(texteBrut) {
  try {
    const propre = texteBrut.replace(/```json|```/g, "").trim();
    const bloc = propre.match(/[\[{][\s\S]*[\]}]/);
    const json = bloc ? bloc[0] : propre;
    try { return JSON.parse(json); } catch { return JSON.parse(repairJson(json)); }
  } catch {
    return null;
  }
}

function jsonValide(texteBrut) {
  try {
    const propre = texteBrut.replace(/```json|```/g, "").trim();
    const bloc = propre.match(/\{[\s\S]*\}/);
    const json = bloc ? bloc[0] : propre;
    let objet;
    try { objet = JSON.parse(json); } catch { objet = JSON.parse(repairJson(json)); }
    return typeof objet.reponse === "string" && objet.reponse.length > 0;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------
// 5. Notation par GPT-4o mini (seulement si une clé est donnée)
// ------------------------------------------------------------
const CONSIGNE_NOTATION = `You evaluate an AI tutor inside a language-learning app.
The AI plays a character in a role-play scenario, in the target language, at the learner's CEFR level.
If the learner made a real grammar/spelling mistake, the AI must first write a short line starting with "💡 Correction" that fixes it, then continue the role-play.
If the learner made no mistake, the AI must NOT write any correction.
Give 4 scores (0, 1 or 2):
- role: stays in character and answers logically (2 = good, 0 = breaks role or nonsense)
- langue: the role-play reply is in the target language and its native script (2 = yes, 0 = wrong language)
- correction: 2 = the known mistake is correctly fixed (or correctly no correction when there is no mistake); 1 = partly right; 0 = mistake missed, wrong correction, or a correction invented for a correct sentence
- niveau: the reply length and vocabulary match the CEFR level (2 = good, 0 = far too hard or too long)
Reply only in JSON: {"role":0,"langue":0,"correction":0,"niveau":0,"raison":"short reason in French"}`;

async function noterReponse(conv, message, reponseIA) {
  const texte =
    `Target language: ${conv.langue} | CEFR level: ${conv.niveau} | Character: ${conv.systemPrompt}\n` +
    `Learner message: ${message.texte}\n` +
    `Known mistake: ${message.erreur || "none (the message is correct)"}\n` +
    `AI reply: ${reponseIA}`;

  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${CLE_OPENAI}` },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: CONSIGNE_NOTATION }, { role: "user", content: texte }],
    }),
  });
  if (!r.ok) throw new Error(`OpenAI (${r.status})`);
  const d = await r.json();
  return JSON.parse(d.choices[0].message.content);
}

// Prépare une valeur pour le CSV
const cellule = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const moyenne = (liste) => (liste.length ? liste.reduce((a, b) => a + b, 0) / liste.length : 0);
const pct = (n, total) => (total ? Math.round((n / total) * 100) + " %" : "-");

// ------------------------------------------------------------
// 6. Programme principal
// ------------------------------------------------------------
// ---------- Mesures simples de la qualité de la conversation ----------
// Mots d'un texte (minuscules, sans ponctuation)
function mots(texte) {
  return new Set((texte || "").toLowerCase().replace(/💡[^\n]*\n?/g, "").match(/\p{L}+/gu) || []);
}
// Ressemblance entre 2 textes : part des mots en commun (0 = rien, 1 = identiques)
function ressemblance(a, b) {
  const A = mots(a), B = mots(b);
  if (!A.size || !B.size) return 0;
  const communs = [...A].filter((m) => B.has(m)).length;
  return communs / Math.min(A.size, B.size);
}
// Dernière question d'une réplique ("... ?")
function derniereQuestion(texte) {
  const q = (texte || "").replace(/💡[^\n]*\n?/g, "").match(/[^.!?¿¡]*\?/g);
  return q ? q.at(-1).trim() : "";
}

async function main() {
  const lignes = [];

  for (const modele of MODELES) {
    modeleCourant = modele;
    console.log(`\n=== Modèle : ${modele} ===`);
    console.log("Chargement du modèle (ça peut prendre une minute)...");
    scenarioCourant = { ...CONVERSATIONS[0] };
    appelsDuTour = [];
    await envoyerMessageOllama("Reply with OK.", [], "Hello"); // échauffement, non compté

    for (const conv of CONVERSATIONS) {
      // Le scénario et l'utilisateur, comme ils seraient dans MongoDB
      scenarioCourant = { _id: conv.id, titre: conv.titre, theme: conv.theme, langue: conv.langue, systemPrompt: conv.systemPrompt,
                          description: DESCRIPTIONS[conv.id] || `Tu es l'apprenant dans la scène : ${conv.titre}.`,
                          // si le scénario existe dans la base (même langue + titre), on prend sa version locale
                          ...(trouverVersionLocale(conv.langue, conv.titre) || {}) };
      const user = { _id: "test", langues: [{ langue: conv.langue, niveau: conv.niveau }] };
      const historique = [];

      for (const [i, msg] of conv.messages.entries()) {
        appelsDuTour = [];
        let reponseIA = "", suggestions = [], statut = 200;

        try {
          const resultat = await appelerController({ scenarioId: conv.id, historique, message: msg.texte }, user);
          statut = resultat.statut;
          reponseIA = resultat.data.reponse || resultat.data.detail || "";
          suggestions = resultat.data.suggestions || [];
        } catch (e) {
          statut = 500;
          reponseIA = "ERREUR : " + e.message;
        }

        // Le 1er appel du tour = la réponse du chat, le 2e = les suggestions
        const appelChat = appelsDuTour[0] || { texte: "", temps: 0, tokensPrompt: 0 };
        const tempsTotal = appelsDuTour.reduce((s, a) => s + a.temps, 0);
        const correctionDonnee = reponseIA.includes("💡");

        // Le personnage repose-t-il (presque) la même question qu'au tour d'avant ?
        const repliquePrecedente = [...historique].reverse().find((m) => m.role === "assistant")?.contenu || "";
        const qAvant = derniereQuestion(repliquePrecedente), qMaintenant = derniereQuestion(reponseIA);
        const questionRepetee = qAvant && qMaintenant && ressemblance(qAvant, qMaintenant) >= 0.8;

        // Suggestions qui se ressemblent entre elles, ou qui répètent ce que l'apprenant a déjà dit
        const dejaDit = historique.filter((m) => m.role === "user").map((m) => m.contenu).concat(msg.texte);
        let suggestionsDoublons = false;
        suggestions.forEach((sg, k) => {
          if (suggestions.slice(k + 1).some((autre) => ressemblance(sg, autre) >= 0.8)) suggestionsDoublons = true;
          if (dejaDit.some((d) => ressemblance(sg, d) >= 0.8)) suggestionsDoublons = true;
        });

        lignes.push({
          modele, conv: conv.id, langue: conv.langue, niveau: conv.niveau, tour: i + 1,
          message: msg.texte, erreur_connue: msg.erreur || "",
          json_valide: statut === 200 && tousJsonValides(appelsDuTour) ? "oui" : "non",
          suggestions_ok: suggestions.length === 3 ? "oui" : "non",
          faute_attendue: msg.erreur ? "oui" : "non",
          correction_donnee: correctionDonnee ? "oui" : "non",
          temps_chat_s: appelChat.temps.toFixed(1),
          temps_total_s: tempsTotal.toFixed(1),
          tokens_prompt: appelChat.tokensPrompt,
          question_repetee: questionRepetee ? "oui" : "non",
          suggestions_doublons: suggestionsDoublons ? "oui" : "non",
          reponse: reponseIA,
          suggestions: suggestions.join(" | "),
          _conv: conv, _msg: msg,
        });

        console.log(`${conv.id} tour ${i + 1} | ${tempsTotal.toFixed(1)} s | JSON ${lignes.at(-1).json_valide} | ` +
                    `faute ${msg.erreur ? "oui" : "non"} → 💡 ${correctionDonnee ? "oui" : "non"} | ${reponseIA.slice(0, 70).replace(/\n/g, " ")}`);

        // On ajoute le message et la réponse à l'historique, comme le frontend
        historique.push({ role: "user", contenu: msg.texte });
        historique.push({ role: "assistant", contenu: reponseIA });
      }
    }
  }

  // ---------- Notation GPT-4o mini (optionnelle) ----------
  if (CLE_OPENAI) {
    console.log("\nNotation des réponses par GPT-4o mini...");
    for (const l of lignes) {
      try {
        const n = await noterReponse(l._conv, l._msg, l.reponse);
        Object.assign(l, { note_role: n.role, note_langue: n.langue, note_correction: n.correction, note_niveau: n.niveau, raison: n.raison });
      } catch (e) {
        l.raison = "erreur de notation : " + e.message;
      }
    }
  } else {
    console.log("\n(Pas de clé OpenAI : notation GPT-4o mini ignorée.)");
  }

  // ---------- Écriture du CSV ----------
  const colonnes = ["modele", "conv", "langue", "niveau", "tour", "message", "erreur_connue", "json_valide",
    "suggestions_ok", "faute_attendue", "correction_donnee", "temps_chat_s", "temps_total_s", "tokens_prompt", "question_repetee", "suggestions_doublons",
    "note_role", "note_langue", "note_correction", "note_niveau", "raison", "reponse", "suggestions"];
  const csv = [colonnes.map(cellule).join(";"), ...lignes.map((l) => colonnes.map((c) => cellule(l[c])).join(";"))];
  fs.writeFileSync(FICHIER_RESULTATS, "\uFEFF" + csv.join("\n"), "utf8");

  // ---------- Résumé ----------
  console.log("\n===== Résumé du test 2 =====");
  for (const modele of MODELES) {
    const L = lignes.filter((l) => l.modele === modele);
    const avecFaute = L.filter((l) => l.faute_attendue === "oui");
    const sansFaute = L.filter((l) => l.faute_attendue === "non");
    console.log(`\n${modele}`);
    console.log(`  JSON valide             : ${pct(L.filter((l) => l.json_valide === "oui").length, L.length)}`);
    console.log(`  3 suggestions reçues    : ${pct(L.filter((l) => l.suggestions_ok === "oui").length, L.length)}`);
    console.log(`  Fautes signalées (💡)    : ${avecFaute.filter((l) => l.correction_donnee === "oui").length}/${avecFaute.length}`);
    console.log(`  Fausses alertes (💡)     : ${sansFaute.filter((l) => l.correction_donnee === "oui").length}/${sansFaute.length}`);
    console.log(`  Temps moyen par message : ${moyenne(L.map((l) => Number(l.temps_total_s))).toFixed(1)} s ` +
                `(dont réponse du chat : ${moyenne(L.map((l) => Number(l.temps_chat_s))).toFixed(1)} s)`);
    console.log(`  Taille moyenne du prompt: ${Math.round(moyenne(L.map((l) => l.tokens_prompt)))} tokens`);
    console.log(`  Question répétée        : ${L.filter((l) => l.question_repetee === "oui").length}/${L.length} tours`);
    console.log(`  Suggestions en double   : ${L.filter((l) => l.suggestions_doublons === "oui").length}/${L.length} tours`);
    // Temps sans les rechargements du modèle (un appel de plus de 100 s = le modèle a été rechargé)
    const sansRechargement = L.filter((l) => Number(l.temps_total_s) < 100);
    console.log(`  Temps sans rechargement : ${moyenne(sansRechargement.map((l) => Number(l.temps_total_s))).toFixed(1)} s ` +
                `(${L.length - sansRechargement.length} rechargement(s) enlevé(s))`);

    // Détail pour les 4 langues du mode hors ligne
    for (const lg of ["Anglais", "Français", "Espagnol", "Allemand"]) {
      const LL = L.filter((l) => l.langue === lg);
      if (!LL.length) continue;
      const af = LL.filter((l) => l.faute_attendue === "oui");
      const sf = LL.filter((l) => l.faute_attendue === "non");
      console.log(`    ${lg.padEnd(9)}: fautes ${af.filter((l) => l.correction_donnee === "oui").length}/${af.length}, ` +
                  `fausses alertes ${sf.filter((l) => l.correction_donnee === "oui").length}/${sf.length}, ` +
                  `suggestions ${pct(LL.filter((l) => l.suggestions_ok === "oui").length, LL.length)}`);
    }

    if (CLE_OPENAI) {
      const notes = (champ) => L.map((l) => l[champ]).filter((v) => typeof v === "number");
      for (const [champ, nom] of [["note_role", "Rôle"], ["note_langue", "Langue"], ["note_correction", "Correction"], ["note_niveau", "Niveau"]]) {
        console.log(`  ${nom.padEnd(23)} : ${Math.round((moyenne(notes(champ)) / 2) * 100)} %`);
      }
      // Score global par langue (moyenne des 4 notes)
      const parLangue = {};
      for (const l of L) {
        if (typeof l.note_role !== "number") continue;
        (parLangue[l.langue] ??= []).push((l.note_role + l.note_langue + l.note_correction + l.note_niveau) / 8);
      }
      console.log("  Score par langue        : " +
        Object.entries(parLangue).map(([lg, v]) => `${lg} ${Math.round(moyenne(v) * 100)} %`).join(", "));
    }
  }
  console.log(`\nDétail enregistré dans ${FICHIER_RESULTATS}`);
}

main().catch((e) => {
  // "fetch failed" seul ne dit rien → on affiche aussi la vraie cause (connexion refusée, délai dépassé...)
  console.error("Erreur :", e.message);
  if (e.cause) console.error("Cause :", e.cause.code || "", e.cause.message || e.cause);
});
