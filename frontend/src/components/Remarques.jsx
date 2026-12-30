// ──────────────────────────────────────
// Remarques de l'IA : 💡 Correction et 💬 Conseil (SCRUM-32)
// ──────────────────────────────────────
// Je mets ce code dans un fichier commun parce qu'il sert à 2 pages :
//   - Chat.jsx            (pendant la conversation)
//   - HistoriqueDetail.jsx (quand on revoit une conversation enregistrée)

import { Lightbulb, MessageCircle } from "lucide-react";
import { useLangue } from "../contexts/LangueContext";

// Le texte d'un message de l'IA ressemble à ça :
//   💡 Correction : "je suis allé" → "je suis allée" — accord du participe
//   💬 Conseil : "tu" → "vous" — avec un recruteur, on vouvoie
//
//   Très bien ! Parlez-moi de votre expérience.
// Je mets les lignes 💡 et 💬 à part (pour les afficher en encadrés)
// et je garde le reste comme réplique du personnage.
export function separerContenu(contenu) {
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
export function Remarque({ genre, texte }) {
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