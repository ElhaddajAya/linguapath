import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Loader2,
  EyeOff,
  Languages,
  Mic,
  ArrowRight,
  Lightbulb, // icône des corrections (fautes)
  MessageCircle, // icône des conseils de registre (SCRUM-32)
} from "lucide-react";
// api = axios (requêtes normales) / envoyerMessageStream = réponse mot par mot (SCRUM-14)
import api, { envoyerMessageStream } from "../services/api";
import { useLangue } from "../contexts/LangueContext";
import { nomLangue, texteSelonLangue } from "../i18n/langues";
// J'importe le mode hors ligne pour savoir si je dois désactiver le micro
import { OFFLINE_MODE } from "../config";

// ──────────────────────────────────────
// Logo LinguaPath — avatar de l'IA
// ──────────────────────────────────────
function LinguaPathAvatar() {
  return (
    <div
      className='shrink-0 w-8 h-8 rounded-full flex items-center justify-center border border-orange-200'
      style={{
        background: "#FFFFFF",
        boxShadow: "0 2px 8px rgba(234,88,12,0.15)",
      }}
    >
      {/* Logo A語 — fond blanc, logo orange */}
      <svg
        width='20'
        height='20'
        viewBox='0 0 32 32'
        fill='none'
        xmlns='http://www.w3.org/2000/svg'
      >
        {/* Bulle de chat orange */}
        <path
          d='M4 6C4 4.34 5.34 3 7 3H25C26.66 3 28 4.34 28 6V20C28 21.66 26.66 23 25 23H10L5 28V23H7C5.34 23 4 21.66 4 20V6Z'
          fill='url(#logoGrad)'
        />
        {/* Lettre A blanche */}
        <text
          x='7'
          y='18'
          fontFamily='serif'
          fontSize='11'
          fontWeight='bold'
          fill='white'
        >
          A
        </text>
        {/* Caractère 語 blanc */}
        <text
          x='17'
          y='18'
          fontFamily='serif'
          fontSize='10'
          fontWeight='bold'
          fill='white'
        >
          語
        </text>
        <defs>
          <linearGradient
            id='logoGrad'
            x1='0'
            y1='0'
            x2='1'
            y2='1'
          >
            <stop
              offset='0%'
              stopColor='#F59E0B'
            />
            <stop
              offset='100%'
              stopColor='#EA580C'
            />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

// ──────────────────────────────────────
// Avatar Utilisateur
// ──────────────────────────────────────
// En développement : le backend est sur le port 5000.
// Une fois construit (version hors ligne) : l'interface est servie par le backend lui-même → même adresse ("").
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL ?? (import.meta.env.DEV ? "http://localhost:5000" : "");

function resolveAvatarUrl(avatar) {
  if (!avatar) return null;
  // Déjà une URL complète (http/https ou data:)
  if (avatar.startsWith("http") || avatar.startsWith("data:")) return avatar;
  // Chemin relatif stocké en base (ex: "/uploads/avatars/xxx.jpg")
  return `${BACKEND_URL}${avatar}`;
}

function UserAvatar({ avatar, nom }) {
  const initiale = nom ? nom.charAt(0).toUpperCase() : "U";
  const [imgError, setImgError] = useState(false);

  const src = resolveAvatarUrl(avatar);

  if (src && !imgError) {
    return (
      <div className='shrink-0 w-8 h-8 rounded-full overflow-hidden border-2 border-orange-200'>
        <img
          src={src}
          alt='Mon avatar'
          className='w-full h-full object-cover'
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  return (
    <div
      className='shrink-0 w-8 h-8 rounded-full flex items-center justify-center
                 text-white text-xs font-bold border-2 border-orange-200'
      style={{ background: "linear-gradient(135deg, #F59E0B, #EA580C)" }}
    >
      {initiale}
    </div>
  );
}

// ──────────────────────────────────────
// Composant Message
// ──────────────────────────────────────
const LANGUES_NON_LATINES = ["Coréen", "Japonais", "Chinois", "Arabe"];

// Mode test SCRUM-32 : true = j'ajoute un faux "💬 Conseil" à chaque réponse
// pour voir le style avant que le backend envoie de vrais conseils.
// ⚠️ À remettre à false avant de commit / push.
const DEMO_CONSEIL = false;

function extraireContenu(valeur) {
  if (typeof valeur !== "string") return valeur;
  try {
    const parsed = JSON.parse(valeur);
    if (parsed && typeof parsed.reponse === "string") return parsed.reponse;
  } catch {}
  return valeur;
}

// ──────────────────────────────────────
// SCRUM-32 : séparer les remarques de la réplique
// ──────────────────────────────────────
// Le texte d'un message de l'IA ressemble à ça :
//   💡 Correction : "je suis allé" → "je suis allée" — accord du participe
//   💬 Conseil : "tu" → "vous" — avec un recruteur, on vouvoie
//
//   Très bien ! Parlez-moi de votre expérience.
// Je mets les lignes 💡 et 💬 à part (pour les afficher en encadrés)
// et je garde le reste comme réplique du personnage.
function separerContenu(contenu) {
  const texte = typeof contenu === "string" ? contenu : "";
  const remarques = [];
  const autresLignes = [];

  texte.split("\n").forEach((ligne) => {
    const propre = ligne.trim();
    if (propre.startsWith("💡")) {
      // faute → j'enlève "💡 Correction :" car le titre est affiché par l'encadré
      remarques.push({
        genre: "faute",
        texte: propre.replace(/^💡\s*(Correction\s*:)?\s*/i, ""),
      });
    } else if (propre.startsWith("💬")) {
      // conseil de registre → j'enlève "💬 Conseil :"
      remarques.push({
        genre: "registre",
        texte: propre.replace(/^💬\s*(Conseil\s*:)?\s*/i, ""),
      });
    } else {
      autresLignes.push(ligne);
    }
  });

  return { remarques, reponse: autresLignes.join("\n").trim() };
}

// Un encadré au-dessus de la bulle : 💡 Correction (orange) ou 💬 Conseil (bleu, plus doux)
function Remarque({ genre, texte }) {
  const { t } = useLangue();

  // Conseil de registre : la phrase est juste, mais pas adaptée à la situation
  // → style bleu clair, sans effet "erreur"
  if (genre === "registre") {
    return (
      <div
        className='flex gap-2 items-start px-3 py-2 rounded-xl
                   bg-blue-50 border border-blue-100 text-xs text-blue-800 leading-relaxed'
      >
        <MessageCircle
          size={13}
          className='shrink-0 mt-0.5 text-blue-400'
        />
        <span>
          <span className='font-semibold'>{t("chat.tip")} :</span> {texte}
        </span>
      </div>
    );
  }

  // Faute (grammaire, vocabulaire...) : style orange, comme une vraie correction
  return (
    <div
      className='flex gap-2 items-start px-3 py-2 rounded-xl
                 bg-orange-50 border border-orange-200 text-xs text-warm-800 leading-relaxed'
    >
      <Lightbulb
        size={13}
        className='shrink-0 mt-0.5 text-orange-500'
      />
      <span>
        <span className='font-semibold text-orange-600'>
          {t("chat.correction")} :
        </span>{" "}
        {texte}
      </span>
    </div>
  );
}

function Message({ msg, langue, userAvatar, userNom }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [show, setShow] = useState(false);

  const needsRomanisation = LANGUES_NON_LATINES.includes(langue);

  // t() = fonction de traduction ; langue interface ('fr' ou 'en') du contexte LangueContext
  const { t, langue: langueInterface } = useLangue();

  // Ne pas afficher le bouton traduction si la langue pratiquée
  // est la même que la langue de l'interface
  const langueInterfaceNom = langueInterface === "fr" ? "Français" : "Anglais";
  const afficherBoutonTraduction = langue !== langueInterfaceNom;

  // Pour un message de l'IA : je sépare les remarques (💡 / 💬) de la réplique
  const { remarques, reponse } =
    msg.role === "assistant"
      ? separerContenu(msg.contenu)
      : { remarques: [], reponse: msg.contenu };

  const afficher = async () => {
    if (data) {
      setShow(!show);
      return;
    }
    setLoading(true);
    try {
            // langueCible = langue de l'interface ('fr' ou 'en') → la traduction suit le bouton FR / EN
      // Je traduis seulement la réplique (pas les remarques 💡 / 💬)
      const res = await api.post("/traduction", {
        texte: reponse || msg.contenu,
        langue,
        langueCible: langueInterface,
      });
      setData({
        romanisation: res.data.romanisation,
        traduction: res.data.traduction,
      });
      setShow(true);
    } catch {
      setData({ romanisation: "—", traduction: t("chat.unavailable") });
      setShow(true);
    } finally {
      setLoading(false);
    }
  };

  // ── Message utilisateur ──
  if (msg.role === "user") {
    return (
      <div className='flex justify-end items-end gap-2'>
        <div
          className='max-w-[75%] px-4 py-3 rounded-2xl rounded-br-sm
                     text-sm text-white leading-relaxed whitespace-pre-wrap'
          style={{ background: "linear-gradient(135deg, #F59E0B, #EA580C)" }}
        >
          {msg.contenu}
        </div>
        <UserAvatar
          avatar={userAvatar}
          nom={userNom}
        />
      </div>
    );
  }

  // ── Message IA ──
  return (
    <div className='flex justify-start items-end gap-2'>
      <LinguaPathAvatar />

      <div className='max-w-[75%] flex flex-col gap-1'>
        {/* Les remarques (💡 Correction / 💬 Conseil) au-dessus de la bulle */}
        {remarques.map((r, i) => (
          <Remarque
            key={i}
            genre={r.genre}
            texte={r.texte}
          />
        ))}

        {/* La réplique du personnage (peut être vide au tout début du stream) */}
        {reponse && (
          <div
            className='px-4 py-3 rounded-2xl rounded-bl-sm bg-white
                        border border-warm-200 text-warm-800 text-sm
                        leading-relaxed whitespace-pre-wrap'
          >
            {reponse}
          </div>
        )}

        {show && data && (
          <div
            className='flex flex-col gap-1.5 px-4 py-3 rounded-xl
                        bg-orange-50 border border-orange-100 text-xs'
          >
            {needsRomanisation &&
              data.romanisation &&
              data.romanisation !== "—" && (
                <>
                  <div className='flex gap-2 items-start'>
                    <span className='text-orange-400 shrink-0 mt-0.5'>
                      <Languages size={12} />
                    </span>
                    <span className='text-warm-600 font-mono leading-relaxed'>
                      {data.romanisation}
                    </span>
                  </div>
                  <div className='border-t border-orange-200' />
                </>
              )}
            <div className='flex gap-2 items-start'>
              <span className='text-orange-400 shrink-0 mt-0.5'>
                <Languages size={12} />
              </span>
              <span className='text-warm-600 leading-relaxed italic'>
                {data.traduction}
              </span>
            </div>
          </div>
        )}

        {afficherBoutonTraduction && (
          <button
            onClick={afficher}
            disabled={loading}
            className='self-start text-xs text-warm-400 hover:text-orange-500
                     transition-colors px-1'
          >
            {loading ? (
              <span className='flex items-center gap-1'>
                <Loader2
                  size={12}
                  className='animate-spin'
                />{" "}
                {t("common.loading")}
              </span>
            ) : show ? (
              <span className='flex items-center gap-1'>
                <EyeOff size={12} /> {t("chat.hide")}
              </span>
            ) : needsRomanisation ? (
              <span className='flex items-center gap-1'>
                <Languages size={12} /> {t("chat.romanisation")}
              </span>
            ) : (
              <span className='flex items-center gap-1'>
                <Languages size={12} /> {t("chat.translation")}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────
// Page Chat
// ──────────────────────────────────────
export default function Chat() {
  const { scenarioId } = useParams();
  const navigate = useNavigate();
    // t() = fonction de traduction ; langueInterface = 'fr' ou 'en' (bouton FR / EN)
  const { t, langue: langueInterface } = useLangue();

  // ── Infos utilisateur depuis localStorage ──
  const storedUser = JSON.parse(localStorage.getItem("user") || "{}");
  const userAvatar = storedUser.avatar || null;
  const userNom = storedUser.nom || storedUser.name || "";

  const [debutAt] = useState(Date.now());
  const [scenario, setScenario] = useState(null);
  const [historique, setHistorique] = useState([]);
  // true pendant l'enregistrement → le bouton "Terminer" est désactivé
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const sauvegardeEnCoursRef = useRef(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingScenario, setLoadingScenario] = useState(true);
  const [searchParams] = useSearchParams();
  const resumeId = searchParams.get("resume");
  const [originalMessageCount, setOriginalMessageCount] = useState(0);

  const [suggestionsData, setSuggestionsData] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  // true dès que la bulle du personnage commence à s'écrire (pour cacher les "•••")
  const [bulleEnCours, setBulleEnCours] = useState(false);

  const [microState, setMicroState] = useState("idle");
  const recognitionRef = useRef(null);
  const bottomRef = useRef(null);

  const [showConfirmModal, setShowConfirmModal] = useState(false);

  useEffect(() => {
    const init = async () => {
      try {
        const resScenario = await api.get(`/scenarios/${scenarioId}`);
        const scenarioData = resScenario.data.scenario;
        setScenario(scenarioData);

        const langue = scenarioData.langue;

        if (resumeId) {
          const resConv = await api.get(`/conversations/${resumeId}`);
          const conv = resConv.data.conversation;
          setHistorique(conv.messages);
          setOriginalMessageCount(conv.messages.length);

          try {
            const resSugg = await api.post("/chat/message", {
              scenarioId,
              langueInterface,
              historique: conv.messages,
              message:
                "__SUGGESTIONS_ONLY__ Do not respond in character. Just return 3 suggestions the user could say next based on the conversation history. Return JSON only.",
            });

            if (resSugg.data.suggestions?.length) {
              enrichirSuggestions(resSugg.data.suggestions, langue);
            }
          } catch {
            // pas grave
          }
        } else {
          const intro = await api.post("/chat/message", {
            scenarioId,
            langueInterface,
            historique: [],
            message: `Begin the scenario now. Write your opening message in the scenario language:
- Greet the user briefly in your role (2-3 sentences max)
- Ask ONE simple opening question to start the conversation
- The JSON suggestions field MUST contain 3 complete phrases the user could reply`,
          });

          const introMessage = {
            role: "assistant",
            contenu: extraireContenu(intro.data.reponse),
          };
          setHistorique([introMessage]);

          if (intro.data.suggestions?.length) {
            enrichirSuggestions(intro.data.suggestions, langue);
          } else {
            setSuggestionsData([]);
          }
        }
      } catch (err) {
        console.error("Erreur init chat:", err);
        setHistorique([
          {
            role: "assistant",
            contenu: t("chat.welcomeFallback"),
          },
        ]);
      } finally {
        setLoadingScenario(false);
      }
    };

    init();
  }, [scenarioId, resumeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [historique]);

  useEffect(() => {
    // En mode hors ligne, je ne prépare pas la saisie vocale
    // car la reconnaissance vocale de Chrome envoie la voix aux serveurs de Google (besoin d'internet)
    if (OFFLINE_MODE) return;

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();

    const langueMap = {
      Anglais: "en-US",
      Espagnol: "es-ES",
      Français: "fr-FR",
      Allemand: "de-DE",
      Coréen: "ko-KR",
      Japonais: "ja-JP",
      Chinois: "zh-CN",
      Arabe: "ar-SA",
    };
    recognition.lang = langueMap[scenario?.langue] || "fr-FR";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const texte = event.results[0][0].transcript;
      setMessage((prev) => prev + texte);
      setMicroState("idle");
    };

    recognition.onerror = () => setMicroState("error");
    recognition.onend = () => setMicroState("idle");

    recognitionRef.current = recognition;
  }, [scenario]);

  const toggleMicro = () => {
    if (!recognitionRef.current) return;

    if (microState === "listening") {
      recognitionRef.current.stop();
      setMicroState("idle");
    } else {
      recognitionRef.current.start();
      setMicroState("listening");
    }
  };

  // ── Envoi d'un message de l'apprenant (réponse affichée MOT PAR MOT) ──
  const envoyerMessage = async (texte) => {
    const messageUser = (texte || message).trim();
    if (!messageUser || loading) return;

    setMessage("");
    setSuggestionsData([]);
    setLoadingSuggestions(false);

    const nouvelHistorique = [
      ...historique,
      { role: "user", contenu: messageUser },
    ];
    setHistorique(nouvelHistorique);
    setLoading(true);

    // Ce que je reçois petit à petit du serveur
    let texteRecu = ""; // la réplique du personnage, mot par mot
    let lignesCorrection = []; // les lignes "💡 Correction" (elles arrivent à part)
    let bulleAjoutee = false; // est-ce que la bulle du personnage est déjà affichée ?

    // Je mets à jour la bulle du personnage avec le texte reçu jusqu'ici
    const mettreAJourBulle = (contenu) => {
      if (!bulleAjoutee) {
        // première fois : j'ajoute une nouvelle bulle (et les "•••" disparaissent)
        bulleAjoutee = true;
        setBulleEnCours(true);
        setHistorique((prev) => [...prev, { role: "assistant", contenu }]);
      } else {
        // ensuite : je remplace la dernière bulle par la version plus longue
        setHistorique((prev) => [
          ...prev.slice(0, -1),
          { role: "assistant", contenu },
        ]);
      }
    };

    // Même format qu'avant : les corrections, une ligne vide, puis la réplique
    const construireContenu = () =>
      lignesCorrection.length
        ? `${lignesCorrection.join("\n")}\n\n${texteRecu}`
        : texteRecu;

    try {
      await envoyerMessageStream(
        // langueInterface : pour que les explications des corrections soient dans la langue de l'interface
        { scenarioId, historique: historique, message: messageUser, langueInterface },
        (evenement) => {
          if (evenement.type === "corrections") {
            // les fautes trouvées → je les mets en haut de la bulle
            // genre "registre" → 💬 Conseil ; sinon (ou champ absent) → 💡 Correction
            lignesCorrection = (evenement.data || []).map((e) =>
              e.genre === "registre"
                ? `💬 Conseil : "${e.faux}" → "${e.correct}" — ${e.explication}`
                : `💡 Correction : "${e.faux}" → "${e.correct}" — ${e.explication}`,
            );
            if (lignesCorrection.length) mettreAJourBulle(construireContenu());
          } else if (evenement.type === "morceau") {
            // un nouveau bout de la réplique → je l'ajoute à la suite
            texteRecu += evenement.texte;
            mettreAJourBulle(construireContenu());
          } else if (evenement.type === "suggestions") {
            // les 3 suggestions → je les traduis et je les affiche (comme avant)
            if (evenement.data?.length) enrichirSuggestions(evenement.data);
            else setSuggestionsData([]);
          } else if (evenement.type === "fin") {
            // le texte complet et définitif → il remplace ce que j'ai construit
            let texteFinal = extraireContenu(evenement.reponse);
            // Mode test : j'ajoute un faux conseil en haut pour voir le style bleu
            if (DEMO_CONSEIL) {
              texteFinal = `💬 Conseil : "tu" → "vous" — Avec un recruteur, on vouvoie.\n${texteFinal}`;
            }
            mettreAJourBulle(texteFinal);
          } else if (evenement.type === "erreur") {
            throw new Error(evenement.message);
          }
        },
      );
    } catch (err) {
      console.error("Erreur chat :", err.message);
      setHistorique((prev) => [
        ...prev,
        {
          role: "assistant",
          contenu: t("chat.error"),
        },
      ]);
    } finally {
      setLoading(false);
      setBulleEnCours(false);
    }
  };

  const enrichirSuggestions = async (suggestions, langueOverride = null) => {
    if (!suggestions?.length) {
      setSuggestionsData([]);
      setLoadingSuggestions(false);
      return;
    }

    const langue = langueOverride || scenario?.langue;

    setLoadingSuggestions(true);
    setSuggestionsData([]);

        // Je lance les 3 traductions EN MÊME TEMPS (avant : l'une après l'autre → 3 fois plus long)
    // Promise.all attend que les 3 soient finies et garde le même ordre que les suggestions
    const enriched = await Promise.all(
      suggestions.map(async (texte) => {
        try {
          // traduction des suggestions vers la langue de l'interface
          const res = await api.post("/traduction", {
            texte,
            langue,
            langueCible: langueInterface,
          });
          return {
            texte,
            roman: LANGUES_NON_LATINES.includes(langue)
              ? res.data.romanisation || ""
              : "",
            trad: res.data.traduction || "",
          };
        } catch {
          // si une traduction échoue, j'affiche quand même la suggestion (sans traduction)
          return { texte, roman: "", trad: "" };
        }
      }),
    );

    setSuggestionsData(enriched);
    setLoadingSuggestions(false);
  };

  const terminerConversation = async () => {
    // Un seul enregistrement : on ignore les clics suivants sur "Terminer"
    // (avant, chaque clic créait une nouvelle conversation dans l'historique)
    if (sauvegardeEnCoursRef.current) return;
    sauvegardeEnCoursRef.current = true;
    setSauvegardeEnCours(true);

    const messagesUser = historique.filter((m) => m.role === "user");

    if (messagesUser.length === 0) {
      navigate("/historique");
      return;
    }

    try {
      const duree = Math.floor((Date.now() - debutAt) / 1000);
      let conversationId = null;
      let dejaEnregistreeBackend = false;

      if (resumeId && historique.length > originalMessageCount) {
        await api.put(`/conversations/${resumeId}`, {
          messages: historique,
          duree,
        });
        conversationId = resumeId;
      } else if (!resumeId) {
        const res = await api.post("/conversations", {
          scenarioId,
          messages: historique,
          duree,
        });
        conversationId = res.data.conversationId;
        dejaEnregistreeBackend = Boolean(res.data.dejaEnregistree);
      }

      // déjà enregistrée (doublon refusé par le backend) → pas besoin de refaire l'extraction
      const dejaEnregistree = dejaEnregistreeBackend;
      const nouveauxMessages = historique.slice(originalMessageCount);

      if (nouveauxMessages.length > 0 && !dejaEnregistree) {
        api
          .post("/learning-log/extraire", {
            conversationId,
            scenarioId,
            messages: nouveauxMessages,
            langue: scenario?.langue,
            niveau:
              JSON.parse(localStorage.getItem("user") || "{}")?.langues?.find(
                (l) => l.langue === scenario?.langue,
              )?.niveau || "A1",
          })
          .catch((err) => console.warn("Extraction échouée :", err.message));
      }
    } catch (err) {
      console.error("Erreur sauvegarde :", err.message);
    }

    navigate("/historique");
  };

  // Gère le clic sur la flèche de retour — si la conversation contient
  // au moins un message de l'utilisateur et n'a pas encore été sauvegardée
  // (ou modifiée depuis sa reprise), on demande confirmation avant de quitter.
  const handleRetour = () => {
    const messagesUser = historique.filter((m) => m.role === "user");

    // Rien à perdre → on quitte directement, pas besoin d'embêter l'utilisateur
    if (messagesUser.length === 0) {
      navigate("/scenarios");
      return;
    }

    // Reprise d'une conversation déjà sauvegardée, sans nouveau message → rien à perdre non plus
    if (resumeId && historique.length <= originalMessageCount) {
      navigate("/scenarios");
      return;
    }

    setShowConfirmModal(true);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      envoyerMessage();
    }
  };

  if (loadingScenario) {
    return (
      <div className='min-h-screen bg-warm-50 flex flex-col items-center justify-center gap-4'>
        <div className='flex gap-2'>
          <div
            className='w-3 h-3 rounded-full bg-orange-400 animate-bounce'
            style={{ animationDelay: "0ms" }}
          />
          <div
            className='w-3 h-3 rounded-full bg-orange-400 animate-bounce'
            style={{ animationDelay: "150ms" }}
          />
          <div
            className='w-3 h-3 rounded-full bg-orange-400 animate-bounce'
            style={{ animationDelay: "300ms" }}
          />
        </div>
        <p className='text-warm-400 text-sm'>{t("chat.loading")}</p>
      </div>
    );
  }

  return (
    <div className='h-screen bg-warm-50 flex flex-col overflow-hidden'>
      {/* ── Header ── */}
      <div
        className='bg-white border-b border-warm-200 shadow-soft px-6 py-4
                   flex items-center justify-between shrink-0'
      >
        <div className='flex items-center gap-3'>
          <button
            onClick={handleRetour}
            className='text-warm-400 hover:text-warm-700 transition-colors mr-1'
          >
            <ArrowLeft size={18} />
          </button>
          <span className='text-2xl'>{scenario?.emoji}</span>
          <div>
            <h1 className='font-semibold text-warm-900 text-sm'>
              {/* titre en anglais si l'interface est en anglais */}
              {texteSelonLangue(scenario?.titre, scenario?.titreEn, langueInterface)}
            </h1>
            <p className='text-xs text-warm-400'>{nomLangue(scenario?.langue, langueInterface)}</p>
          </div>
        </div>
        <button
          onClick={terminerConversation}
          disabled={sauvegardeEnCours}
          className='px-4 py-1.5 rounded-xl text-xs font-semibold
               text-warm-600 border border-warm-200 hover:bg-warm-100 transition-colors
               disabled:opacity-50 disabled:cursor-wait'
        >
          {sauvegardeEnCours ? "..." : t("chat.end")}
        </button>
      </div>

      {/* ── Messages ── */}
      <div className='flex-1 overflow-y-auto px-6 py-6'>
        <div className='max-w-3xl mx-auto flex flex-col gap-4'>
          {historique.map((msg, i) => (
            <Message
              key={i}
              msg={msg}
              langue={scenario?.langue}
              userAvatar={userAvatar}
              userNom={userNom}
            />
          ))}

          {/* Les "•••" s'affichent seulement tant que le personnage n'a pas commencé à écrire */}
          {loading && !bulleEnCours && (
            <div className='flex justify-start items-end gap-2'>
              <LinguaPathAvatar />
              <div className='bg-white border border-warm-200 rounded-2xl rounded-bl-sm px-4 py-3'>
                <div className='flex gap-1.5 items-center'>
                  <div
                    className='w-2 h-2 rounded-full bg-warm-300 animate-bounce'
                    style={{ animationDelay: "0ms" }}
                  />
                  <div
                    className='w-2 h-2 rounded-full bg-warm-300 animate-bounce'
                    style={{ animationDelay: "150ms" }}
                  />
                  <div
                    className='w-2 h-2 rounded-full bg-warm-300 animate-bounce'
                    style={{ animationDelay: "300ms" }}
                  />
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* ── Zone de saisie + suggestions ── */}
      <div className='bg-white border-t border-warm-200 px-6 py-4 shrink-0'>
        <div className='max-w-3xl mx-auto flex flex-col gap-3'>
          {/* Skeleton suggestions */}
          {loadingSuggestions && !loading && (
            <div className='flex gap-2 flex-wrap'>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className='flex flex-col gap-1.5 px-3 py-2 rounded-xl
                    bg-warm-100 border border-warm-200 min-w-30 max-w-45'
                >
                  <div className='h-3 bg-warm-200 rounded animate-pulse w-full' />
                  <div className='h-2 bg-warm-200 rounded animate-pulse w-3/4' />
                  <div className='h-2 bg-orange-100 rounded animate-pulse w-1/2' />
                </div>
              ))}
            </div>
          )}

          {/* Cartes de suggestions */}
          {suggestionsData.length > 0 && !loading && !loadingSuggestions && (
            <div className='flex gap-2 flex-wrap'>
              {suggestionsData.map((s, i) => (
                <button
                  key={i}
                  onClick={() => envoyerMessage(s.texte)}
                  className='flex flex-col items-start px-3 py-2 rounded-xl text-xs
                   bg-warm-100 border border-warm-200 text-left
                   hover:bg-orange-50 hover:border-orange-300
                   transition-all max-w-45'
                >
                  <span className='font-medium text-warm-800'>{s.texte}</span>
                  {s.roman &&
                    LANGUES_NON_LATINES.includes(scenario?.langue) && (
                      <span className='text-warm-400 font-mono text-[10px] mt-0.5'>
                        {s.roman}
                      </span>
                    )}
                  {s.trad && (
                    <span className='text-orange-500 italic text-[10px]'>
                      {s.trad}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Textarea + micro + envoyer */}
          <div className='flex gap-3'>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t("chat.placeholder")}
              rows={1}
              className='flex-1 px-4 py-3 rounded-xl border border-warm-200
                         bg-warm-50 text-warm-900 text-sm resize-none
                         focus:outline-none focus:border-orange-500
                         focus:ring-2 focus:ring-orange-500/10 transition-all'
            />

            {/* Bouton micro : affiché seulement en ligne ET si le navigateur gère la reconnaissance vocale */}
            {!OFFLINE_MODE &&
              (window.SpeechRecognition || window.webkitSpeechRecognition) && (
                <button
                  onClick={toggleMicro}
                  title={
                    microState === "listening"
                      ? t("chat.micStop")
                      : t("chat.micStart")
                  }
                  className={`px-4 py-3 rounded-xl font-semibold text-sm
                            transition-all border
                            ${
                              microState === "listening"
                                ? "bg-red-50 border-red-300 text-red-500 animate-pulse"
                                : microState === "error"
                                  ? "bg-red-50 border-red-200 text-red-400"
                                  : "bg-warm-50 border-warm-200 text-warm-500 hover:border-orange-300 hover:text-orange-500"
                            }`}
                >
                  {microState === "listening" ? (
                    <span className='w-3 h-3 rounded-full bg-red-500 animate-pulse block' />
                  ) : (
                    <Mic size={18} />
                  )}
                </button>
              )}

            <button
              onClick={() => envoyerMessage()}
              disabled={!message.trim() || loading}
              className='px-5 py-3 rounded-xl font-semibold text-white text-sm
                         transition-opacity disabled:opacity-40 hover:opacity-90'
              style={{
                background: "linear-gradient(135deg, #F59E0B, #EA580C)",
              }}
            >
              <ArrowRight size={18} />
            </button>
          </div>

          {microState === "listening" && (
            <p className='text-xs text-red-400 text-center animate-pulse flex items-center justify-center gap-1'>
              <Mic size={12} /> {t("chat.micListening")}
            </p>
          )}
          {microState === "error" && (
            <p className='text-xs text-red-400 text-center'>
              {t("chat.micError")}
            </p>
          )}
        </div>
      </div>

      {/* ── Modal de confirmation avant de quitter sans enregistrer ── */}
      {showConfirmModal && (
        <div className='fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4'>
          <div className='bg-white rounded-2xl shadow-xl max-w-sm w-full p-6'>
            <h3 className='font-semibold text-warm-900 text-lg mb-2'>
              {t("chat.confirmTitle")}
            </h3>
            <p className='text-warm-500 text-sm mb-6'>
              {t("chat.confirmBody")}
            </p>
            <div className='flex flex-col gap-2'>
              <button
                onClick={() => {
                  setShowConfirmModal(false);
                  terminerConversation();
                }}
                className='w-full py-2.5 rounded-xl font-semibold text-white text-sm hover:opacity-90 transition-opacity'
                style={{
                  background: "linear-gradient(135deg, #F59E0B, #EA580C)",
                }}
              >
                {t("chat.confirmSave")}
              </button>
              <button
                onClick={() => {
                  setShowConfirmModal(false);
                  navigate("/scenarios");
                }}
                className='w-full py-2.5 rounded-xl text-sm font-medium text-warm-600 border border-warm-200 hover:bg-warm-100 transition-colors'
              >
                {t("chat.confirmDiscard")}
              </button>
              <button
                onClick={() => setShowConfirmModal(false)}
                className='w-full py-2 rounded-xl text-xs text-warm-400 hover:text-warm-600 transition-colors'
              >
                {t("chat.confirmCancel")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}