// Configuration générale du frontend

// Je lis la variable VITE_OFFLINE_MODE du fichier .env
// Elle arrive sous forme de texte ("true" ou "false"), donc je la compare au texte "true"
// Résultat : OFFLINE_MODE vaut true ou false (un vrai booléen)
export const OFFLINE_MODE = import.meta.env.VITE_OFFLINE_MODE === "true";