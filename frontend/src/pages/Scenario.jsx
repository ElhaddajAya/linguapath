// Scenarios.jsx
// Affiche les scénarios disponibles filtrés par langue et niveau.
// La langue peut être passée en paramètre URL depuis Home.jsx

import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Navbar from "../components/NavBar";
import api from "../services/api";
import { useLangue } from "../contexts/LangueContext";
// SCRUM-31 : drapeaux, noms des langues (FR/EN) et textes des scénarios en anglais
import { LANGUE_EMOJI, nomLangue, texteSelonLangue } from "../i18n/langues";

export default function Scenarios() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = JSON.parse(localStorage.getItem("user") || "{}");
  // t() = fonction de traduction ; langueInterface = 'fr' ou 'en' (bouton FR / EN)
  const { t, langue: langueInterface } = useLangue();

  // Langue active — depuis l'URL ou la première langue de l'utilisateur
  const [langueActive, setLangueActive] = useState(
    searchParams.get("langue") || user.langues?.[0]?.langue || "",
  );

  const [scenarios, setScenarios] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Niveau de l'utilisateur pour la langue active
  const niveauActuel =
    user.langues?.find((l) => l.langue === langueActive)?.niveau || "A1";

  // Recharger les scénarios quand la langue change
  useEffect(() => {
    if (!langueActive) return;
    chargerScenarios();
  }, [langueActive]);

  const chargerScenarios = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/scenarios", {
        params: { langue: langueActive, niveau: niveauActuel },
      });
      setScenarios(res.data.scenarios);
    } catch (err) {
      // clé scenarios.error déjà présente dans translations.js
      setError(t("scenarios.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className='min-h-screen bg-warm-50'>
      <Navbar />

      <div className='max-w-7xl mx-auto px-4 sm:px-10 py-5 sm:py-10'>
        {/* Header */}
        <div className='mb-5 sm:mb-8'>
          <h1 className='text-xl sm:text-2xl font-semibold text-warm-900'>
            {t("scenarios.title")}
          </h1>
          <p className='text-warm-500 text-sm mt-1'>
            {t("scenarios.level")} {nomLangue(langueActive, langueInterface)} :{" "}
            <span className='font-semibold text-orange-600'>
              {niveauActuel}
            </span>
          </p>
        </div>

        {/* Sélecteur de langue — visible seulement si l'utilisateur a plusieurs langues */}
        {user.langues?.length > 1 && (
          <div className='flex gap-2 mb-5 sm:mb-8 flex-wrap'>
            {user.langues.map((l) => (
              <button
                key={l.langue}
                onClick={() => setLangueActive(l.langue)}
                className={`px-4 py-2 rounded-xl text-sm font-medium
                           border transition-all flex items-center gap-2
                           ${
                             langueActive === l.langue
                               ? "text-white border-transparent"
                               : "bg-white text-warm-600 border-warm-200 hover:border-orange-300"
                           }`}
                style={
                  langueActive === l.langue
                    ? {
                        background: "linear-gradient(135deg, #F59E0B, #EA580C)",
                      }
                    : {}
                }
              >
                {LANGUE_EMOJI[l.langue]} {nomLangue(l.langue, langueInterface)}
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full
                  ${
                    langueActive === l.langue
                      ? "bg-white/20 text-white"
                      : "bg-warm-100 text-warm-500"
                  }`}
                >
                  {l.niveau}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Contenu */}
        {loading ? (
          <div className='text-center py-20 text-warm-400'>
            {t("common.loading")}
          </div>
        ) : error ? (
          <div className='text-center py-20 text-red-500'>{error}</div>
        ) : scenarios.length === 0 ? (
          <div className='bg-white rounded-2xl border border-warm-200 shadow-soft p-8 sm:p-12 text-center'>
            <p className='text-3xl sm:text-4xl mb-3 sm:mb-4'>🔍</p>
            <p className='text-warm-600 font-medium mb-2'>
              {t("scenarios.empty")}
            </p>
            <p className='text-warm-400 text-sm'>{t("scenarios.emptySub")}</p>
          </div>
        ) : (
          // Grille des scénarios
          <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5'>
            {scenarios.map((scenario) => (
              <div
                key={scenario._id}
                onClick={() => navigate(`/chat/${scenario._id}`)}
                className='bg-white rounded-2xl border border-warm-200
                           shadow-soft p-4 sm:p-6 flex flex-col gap-3 sm:gap-4
                           hover:shadow-card hover:border-orange-200
                           transition-all cursor-pointer'
              >
                {/* Emoji + thème */}
                <div className='flex items-center justify-between'>
                  <span className='text-2xl sm:text-3xl'>{scenario.emoji}</span>
                  <span
                    className='text-xs font-medium text-warm-400
                                   bg-warm-100 px-3 py-1 rounded-full'
                  >
                    {/* themeEn : thème en anglais, sinon le français */}
                    {texteSelonLangue(scenario.theme, scenario.themeEn, langueInterface)}
                  </span>
                </div>

                {/* Titre + description */}
                <div>
                  <h3 className='font-semibold text-warm-900 mb-1'>
                    {/* titreEn / descriptionEn : version anglaise, sinon le français */}
                    {texteSelonLangue(scenario.titre, scenario.titreEn, langueInterface)}
                  </h3>
                  <p className='text-sm text-warm-500 leading-relaxed'>
                    {texteSelonLangue(
                      scenario.description,
                      scenario.descriptionEn,
                      langueInterface,
                    )}
                  </p>
                </div>

                {/* Niveaux + lien */}
                <div
                  className='flex items-center justify-between mt-auto pt-3
                                border-t border-warm-100'
                >
                  <span className='text-xs text-warm-400'>
                    {t("scenarios.levels")} {scenario.niveauMin} →{" "}
                    {scenario.niveauMax}
                  </span>
                  <span className='text-sm font-semibold text-orange-600'>
                    {t("scenarios.practice")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Bouton ajouter une nouvelle langue */}
        <div className='mt-8 text-center'>
          <button
            onClick={() => navigate("/quiz")}
            className='text-sm text-warm-400 hover:text-orange-500 transition-colors'
          >
            {t("scenarios.addLang")}
          </button>
        </div>
      </div>
    </div>
  );
}