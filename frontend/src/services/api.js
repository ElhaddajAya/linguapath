// On configure axios pour envoyer automatiquement le token JWT
// dans chaque requête — sinon les routes protégées refusent l'accès.

import axios from 'axios'

const api = axios.create({
  // En production → VITE_API_URL pointe vers Render
  // En local → "/api" (proxy Vite)
  baseURL: import.meta.env.VITE_API_URL || "/api",
})

// Intercepteur — s'exécute AVANT chaque requête
// Il récupère le token du localStorage et l'ajoute dans le header Authorization
api.interceptors.request.use((config) =>
{
  const token = localStorage.getItem('token')
  if (token)
  {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export const register = (data) => api.post('/auth/register', data)
export const login = (data) => api.post('/auth/login', data)

// ── Envoyer un message et recevoir la réponse MOT PAR MOT ──
// axios ne sait pas lire une réponse petit à petit dans le navigateur, donc j'utilise fetch.
// Le serveur envoie une ligne JSON par "événement" (corrections, morceau, suggestions, fin, erreur).
// Pour chaque ligne reçue, j'appelle onEvenement(evenement).
export const envoyerMessageStream = async (donnees, onEvenement) =>
{
  const token = localStorage.getItem('token')
  const baseURL = import.meta.env.VITE_API_URL || '/api'

  const reponse = await fetch(`${baseURL}/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      // même token que l'intercepteur axios, sinon la route protégée refuse
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(donnees),
  })

  if (!reponse.ok)
  {
    throw new Error(`Le serveur a répondu ${reponse.status}`)
  }

  // Je lis la réponse morceau par morceau
  const lecteur = reponse.body.getReader()
  const decodeur = new TextDecoder()
  let reste = ''

  while (true)
  {
    const { done, value } = await lecteur.read()
    if (done) break

    reste += decodeur.decode(value, { stream: true })
    const lignes = reste.split('\n')
    reste = lignes.pop() // la dernière ligne peut être incomplète, je la garde pour après

    for (const ligne of lignes)
    {
      if (ligne.trim()) onEvenement(JSON.parse(ligne))
    }
  }

  // S'il reste une dernière ligne complète à la fin
  if (reste.trim()) onEvenement(JSON.parse(reste))
}

export default api