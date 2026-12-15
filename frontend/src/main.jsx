// Police DM Sans incluse dans le projet (avant : Google Fonts, qui ne marche pas sans internet)
// Je charge seulement les 4 épaisseurs utilisées dans l'interface
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Drapeaux 🇬🇧 🇪🇸 sur Windows : Chrome sur Windows n'a pas de police pour les drapeaux
// (il affiche "GB", "ES"...). Cette librairie ajoute une petite police de drapeaux (78 Ko)
// seulement si le navigateur en a besoin.
import { polyfillCountryFlagEmojis } from "country-flag-emoji-polyfill";
// "?url" : Vite copie la police dans le projet → elle est servie par notre serveur (marche hors ligne)
import policeDrapeaux from "country-flag-emoji-polyfill/dist/TwemojiCountryFlags.woff2?url";

polyfillCountryFlagEmojis("Twemoji Country Flags", policeDrapeaux);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)