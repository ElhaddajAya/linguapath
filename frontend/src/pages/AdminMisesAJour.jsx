// pages/AdminMisesAJour.jsx  (SCRUM-20)
// Page admin : historique des imports et des exports + boutons de secours.
//   - Statistiques en haut (imports, exports, rejetés, dernière mise à jour)
//   - Boutons de secours : importer un .zip à la main / exporter maintenant
//   - Historique filtrable (tous / imports / exports / rejetés)
// Accessible uniquement via AdminRoute (role === 'admin').
// Les données viennent de services/misesAJour.js (vraie API d'Aya).
// Les exports réussis ont un bouton "Télécharger" pour récupérer le .zip et le mettre sur la clé USB.

import { useState, useEffect, useRef } from "react";
import Navbar from "../components/NavBar";
import { useLangue } from "../contexts/LangueContext";
import {
  Upload,
  Download,
  History,
  Check,
  X,
  Usb,
  Bot,
  Hand,
  FileArchive,
  Loader2,
  Info,
  RefreshCw,
} from "lucide-react";
import {
  MODE_EXEMPLE,
  chargerHistorique,
  importerFichier,
  exporterMaintenant,
  telechargerExport,
} from "../services/misesAJour";

// Icône + clé de traduction pour chaque source
const SOURCES = {
  auto: { icone: Bot, cle: "updates.sourceAuto" },
  usb: { icone: Usb, cle: "updates.sourceUsb" },
  manuel: { icone: Hand, cle: "updates.sourceManual" },
};

export default function AdminMisesAJour() {
  // t() = fonction de traduction ; langue = 'fr' ou 'en' (pour le format des dates)
  const { t, langue } = useLangue();

  const [operations, setOperations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState("");
  const [filtre, setFiltre] = useState("tous"); // tous | import | export | rejete
  const [importEnCours, setImportEnCours] = useState(false);
  const [exportEnCours, setExportEnCours] = useState(false);
  // nom du fichier en train d'être téléchargé (pour afficher le petit sablier sur le bon bouton)
  const [telechargementEnCours, setTelechargementEnCours] = useState(null);
  const [toast, setToast] = useState(null);

  // Le vrai champ "choisir un fichier" est caché : on l'ouvre avec notre propre bouton
  const champFichierRef = useRef(null);

  useEffect(() => {
    charger();
  }, []);

  const charger = async () => {
    setLoading(true);
    setErreur("");
    try {
      setOperations(await chargerHistorique());
    } catch {
      setErreur(t("updates.errorLoad"));
    } finally {
      setLoading(false);
    }
  };

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Bouton de secours : import manuel ──
  const choisirFichier = () => champFichierRef.current?.click();

  const surFichierChoisi = async (e) => {
    const fichier = e.target.files?.[0];
    e.target.value = ""; // pour pouvoir choisir le même fichier une 2e fois
    if (!fichier) return;

    // Les mises à jour sont toujours des archives .zip (format défini dans SCRUM-17)
    if (!fichier.name.toLowerCase().endsWith(".zip")) {
      showToast(t("updates.onlyZip"), "error");
      return;
    }

    setImportEnCours(true);
    try {
      const operation = await importerFichier(fichier);
      // La nouvelle opération s'ajoute en haut de l'historique
      setOperations((prev) => [operation, ...prev]);
      showToast(
        operation.statut === "rejete"
          ? t("updates.importRejected")
          : t("updates.importOk"),
        operation.statut === "rejete" ? "error" : "success",
      );
    } catch (err) {
      showToast(err.response?.data?.message || t("updates.importError"), "error");
    } finally {
      setImportEnCours(false);
    }
  };

  // ── Bouton de secours : export manuel ──
  const lancerExport = async () => {
    setExportEnCours(true);
    try {
      const operation = await exporterMaintenant();
      setOperations((prev) => [operation, ...prev]);
      showToast(t("updates.exportOk"), "success");
    } catch (err) {
      showToast(err.response?.data?.message || t("updates.exportError"), "error");
    } finally {
      setExportEnCours(false);
    }
  };

  // ── Télécharger un fichier d'export ──
  const telecharger = async (nomFichier) => {
    setTelechargementEnCours(nomFichier);
    try {
      await telechargerExport(nomFichier);
    } catch {
      showToast(t("updates.downloadError"), "error");
    } finally {
      setTelechargementEnCours(null);
    }
  };

  // Seuls les exports réussis ont un vrai fichier à télécharger
  const peutTelecharger = (op) =>
    op.type === "export" && op.statut === "reussi" && Boolean(op.fichier);

  // ── Chiffres pour les cartes du haut ──
  const nbImports = operations.filter((o) => o.type === "import").length;
  const nbExports = operations.filter((o) => o.type === "export").length;
  const nbRejetes = operations.filter((o) => o.statut === "rejete").length;
  // dernier import réussi = dernière vraie mise à jour du contenu
  const dernierImport = operations
    .filter((o) => o.type === "import" && o.statut === "reussi")
    .sort((a, b) => new Date(b.date) - new Date(a.date))[0];

  // ── Historique filtré ──
  const operationsFiltrees = operations.filter((o) => {
    if (filtre === "import") return o.type === "import";
    if (filtre === "export") return o.type === "export";
    if (filtre === "rejete") return o.statut === "rejete";
    return true;
  });

  // Date lisible selon la langue de l'interface : "10 déc. 2026, 09:15" / "Dec 10, 2026, 09:15 AM"
  const formatDate = (date) =>
    new Date(date).toLocaleString(langue === "fr" ? "fr-FR" : "en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  // Petites étiquettes réutilisées dans le tableau et dans les cartes mobile
  const BadgeType = ({ type }) => (
    <span
      className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium
        ${type === "import" ? "bg-blue-50 text-blue-600" : "bg-purple-50 text-purple-600"}`}
    >
      {type === "import" ? <Upload size={11} /> : <Download size={11} />}
      {type === "import" ? t("updates.typeImport") : t("updates.typeExport")}
    </span>
  );

  const BadgeStatut = ({ statut }) => (
    <span
      className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium
        ${statut === "rejete" ? "bg-red-50 text-red-600" : "bg-green-50 text-green-600"}`}
    >
      {statut === "rejete" ? <X size={11} /> : <Check size={11} />}
      {statut === "rejete" ? t("updates.statusRejected") : t("updates.statusOk")}
    </span>
  );

  const Source = ({ source }) => {
    const s = SOURCES[source] || SOURCES.manuel;
    const Icone = s.icone;
    return (
      <span className='inline-flex items-center gap-1.5 text-xs text-warm-500'>
        <Icone size={13} /> {t(s.cle)}
      </span>
    );
  };

  // Petit bouton "Télécharger" (réutilisé dans le tableau et dans les cartes mobile)
  const BoutonTelecharger = ({ fichier }) => (
    <button
      onClick={() => telecharger(fichier)}
      disabled={telechargementEnCours === fichier}
      className='inline-flex items-center gap-1 text-xs font-medium text-purple-600
        hover:text-purple-800 transition-colors disabled:opacity-50 disabled:cursor-wait'
    >
      {telechargementEnCours === fichier ? (
        <Loader2
          size={12}
          className='animate-spin'
        />
      ) : (
        <Download size={12} />
      )}
      {t("updates.download")}
    </button>
  );

  const FILTRES = [
    { id: "tous", cle: "updates.filterAll" },
    { id: "import", cle: "updates.filterImports" },
    { id: "export", cle: "updates.filterExports" },
    { id: "rejete", cle: "updates.filterRejected" },
  ];

  return (
    <div className='min-h-screen bg-warm-50'>
      <Navbar />

      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-20 right-4 sm:right-6 z-50 px-4 py-3 rounded-xl shadow-lg
            text-sm font-medium flex items-center gap-2
            ${
              toast.type === "success"
                ? "bg-green-50 text-green-700 border border-green-200"
                : "bg-red-50 text-red-700 border border-red-200"
            }`}
        >
          {toast.type === "success" ? <Check size={14} /> : <X size={14} />}
          {toast.msg}
        </div>
      )}

      <div className='max-w-7xl mx-auto px-4 sm:px-10 py-5 sm:py-10'>
        {/* ── Header ── */}
        <div className='flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4'>
          <div>
            <h1 className='text-xl sm:text-2xl font-semibold text-warm-900 flex items-center gap-2'>
              <History
                size={20}
                className='text-orange-500'
              />
              {t("updates.title")}
            </h1>
            <p className='text-warm-500 text-xs sm:text-sm mt-1'>
              {t("updates.subtitle")}
            </p>
          </div>
          <button
            onClick={charger}
            disabled={loading}
            className='inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm text-warm-600
              border border-warm-200 bg-white hover:border-orange-300 hover:text-orange-500
              transition-colors disabled:opacity-50 self-start sm:self-auto'
          >
            <RefreshCw
              size={14}
              className={loading ? "animate-spin" : ""}
            />
            {t("updates.refresh")}
          </button>
        </div>

        {/* Bandeau "données d'exemple" (tant que le backend n'existe pas) */}
        {MODE_EXEMPLE && (
          <div className='flex items-start gap-2 bg-blue-50 border border-blue-100 text-blue-700 text-sm rounded-xl px-4 py-3 mb-6'>
            <Info
              size={16}
              className='shrink-0 mt-0.5'
            />
            <span>{t("updates.demoBanner")}</span>
          </div>
        )}

        {/* ── Cartes de chiffres ── */}
        <div className='grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6'>
          {[
            { label: t("updates.statImports"), valeur: nbImports, couleur: "text-blue-600" },
            { label: t("updates.statExports"), valeur: nbExports, couleur: "text-purple-600" },
            { label: t("updates.statRejected"), valeur: nbRejetes, couleur: nbRejetes ? "text-red-600" : "text-warm-900" },
            {
              label: t("updates.lastUpdate"),
              valeur: dernierImport ? formatDate(dernierImport.date) : t("updates.never"),
              couleur: "text-warm-900",
              petit: true,
            },
          ].map((carte) => (
            <div
              key={carte.label}
              className='bg-white rounded-2xl border border-warm-200 shadow-soft p-4 sm:p-5'
            >
              <p className='text-xs text-warm-400 font-medium mb-1'>{carte.label}</p>
              <p
                className={`font-semibold ${carte.couleur} ${carte.petit ? "text-sm sm:text-base" : "text-2xl"}`}
              >
                {loading ? "—" : carte.valeur}
              </p>
            </div>
          ))}
        </div>

        {/* ── Boutons de secours ── */}
        <div className='bg-white rounded-2xl border border-warm-200 shadow-soft p-5 sm:p-6 mb-6'>
          <h2 className='font-semibold text-warm-900 mb-1'>{t("updates.rescueTitle")}</h2>
          <p className='text-sm text-warm-500 mb-4'>{t("updates.rescueSub")}</p>

          <div className='flex flex-col sm:flex-row gap-3'>
            {/* Champ fichier caché : seulement les .zip */}
            <input
              ref={champFichierRef}
              type='file'
              accept='.zip'
              onChange={surFichierChoisi}
              className='hidden'
            />
            <button
              onClick={choisirFichier}
              disabled={importEnCours}
              className='flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl
                text-sm font-semibold text-white hover:opacity-90 transition-opacity
                disabled:opacity-50 disabled:cursor-not-allowed'
              style={{ background: "linear-gradient(135deg, #F59E0B, #EA580C)" }}
            >
              {importEnCours ? (
                <Loader2
                  size={16}
                  className='animate-spin'
                />
              ) : (
                <Upload size={16} />
              )}
              {importEnCours ? t("updates.importing") : t("updates.importBtn")}
            </button>
            <button
              onClick={lancerExport}
              disabled={exportEnCours}
              className='flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl
                text-sm font-semibold text-warm-700 border border-warm-200 hover:bg-warm-50
                transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
            >
              {exportEnCours ? (
                <Loader2
                  size={16}
                  className='animate-spin'
                />
              ) : (
                <Download size={16} />
              )}
              {exportEnCours ? t("updates.exporting") : t("updates.exportBtn")}
            </button>
          </div>
        </div>

        {/* ── Historique ── */}
        <div className='flex items-center justify-between flex-wrap gap-3 mb-4'>
          <h2 className='font-semibold text-warm-900'>{t("updates.historyTitle")}</h2>
          {/* Filtres */}
          <div className='flex gap-2 flex-wrap'>
            {FILTRES.map((f) => (
              <button
                key={f.id}
                onClick={() => setFiltre(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors
                  ${
                    filtre === f.id
                      ? "bg-orange-50 border-orange-300 text-orange-600"
                      : "bg-white border-warm-200 text-warm-500 hover:border-orange-200"
                  }`}
              >
                {t(f.cle)}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className='flex items-center justify-center py-16 gap-3 text-warm-400'>
            <Loader2
              size={20}
              className='animate-spin'
            />
            <span className='text-sm'>{t("updates.loading")}</span>
          </div>
        ) : erreur ? (
          <div className='bg-white rounded-2xl border border-red-200 p-8 text-center text-red-600 text-sm'>
            {erreur}
          </div>
        ) : operationsFiltrees.length === 0 ? (
          <div className='bg-white rounded-2xl border border-warm-200 shadow-soft p-10 text-center'>
            <FileArchive
              size={40}
              className='text-warm-300 mx-auto mb-3'
            />
            <p className='text-warm-500 text-sm'>{t("updates.empty")}</p>
          </div>
        ) : (
          <>
            {/* Tableau (ordinateur) */}
            <div className='hidden md:block bg-white rounded-2xl border border-warm-200 shadow-soft overflow-hidden'>
              <div
                className='grid grid-cols-[170px_110px_130px_1fr_80px_110px] gap-4 px-6 py-3
                  bg-warm-50 border-b border-warm-100 text-xs font-semibold text-warm-500 uppercase tracking-wide'
              >
                <span>{t("updates.colDate")}</span>
                <span>{t("updates.colType")}</span>
                <span>{t("updates.colSource")}</span>
                <span>{t("updates.colFile")}</span>
                <span>{t("updates.colItems")}</span>
                <span>{t("updates.colStatus")}</span>
              </div>

              {operationsFiltrees.map((op) => (
                <div
                  key={op.id}
                  className='grid grid-cols-[170px_110px_130px_1fr_80px_110px] gap-4 px-6 py-4
                    border-b border-warm-100 last:border-b-0 items-center hover:bg-warm-50 transition-colors'
                >
                  <span className='text-sm text-warm-700'>{formatDate(op.date)}</span>
                  <span>
                    <BadgeType type={op.type} />
                  </span>
                  <Source source={op.source} />
                  <div className='min-w-0'>
                    <p className='text-sm font-medium text-warm-900 truncate flex items-center gap-1.5'>
                      <FileArchive
                        size={13}
                        className='text-warm-400 shrink-0'
                      />
                      {op.fichier}
                      {op.version && (
                        <span className='text-xs text-warm-400 font-normal'>v{op.version}</span>
                      )}
                    </p>
                    {/* Le message aide surtout à comprendre un fichier rejeté */}
                    {op.message && (
                      <p
                        className={`text-xs mt-0.5 truncate ${op.statut === "rejete" ? "text-red-500" : "text-warm-400"}`}
                        title={op.message}
                      >
                        {op.message}
                      </p>
                    )}
                  </div>
                  <span className='text-sm text-warm-600'>{op.nbElements ?? "—"}</span>
                  {/* Statut + bouton "Télécharger" sous le badge pour les exports réussis */}
                  <div className='flex flex-col items-start gap-1.5'>
                    <BadgeStatut statut={op.statut} />
                    {peutTelecharger(op) && <BoutonTelecharger fichier={op.fichier} />}
                  </div>
                </div>
              ))}
            </div>

            {/* Cartes (mobile) */}
            <div className='md:hidden flex flex-col gap-3'>
              {operationsFiltrees.map((op) => (
                <div
                  key={op.id}
                  className='bg-white rounded-2xl border border-warm-200 shadow-soft p-4 flex flex-col gap-2'
                >
                  <div className='flex items-center justify-between gap-2'>
                    <BadgeType type={op.type} />
                    <BadgeStatut statut={op.statut} />
                  </div>
                  <p className='text-sm font-medium text-warm-900 break-all'>
                    {op.fichier}
                    {op.version && (
                      <span className='text-xs text-warm-400 font-normal ml-1'>v{op.version}</span>
                    )}
                  </p>
                  {op.message && (
                    <p className={`text-xs ${op.statut === "rejete" ? "text-red-500" : "text-warm-400"}`}>
                      {op.message}
                    </p>
                  )}
                  <div className='flex items-center justify-between text-xs text-warm-400 pt-1 border-t border-warm-100'>
                    <span>{formatDate(op.date)}</span>
                    <Source source={op.source} />
                  </div>
                  {/* Mobile : le bouton "Télécharger" en bas de la carte */}
                  {peutTelecharger(op) && <BoutonTelecharger fichier={op.fichier} />}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}