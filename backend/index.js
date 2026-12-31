// point d'entrée du serveur Express
// Rôle unique : démarrer le serveur et se connecter à la BDD.
// L'app Express elle-même est définie dans app.js — séparation nécessaire
// pour que les tests puissent importer l'app sans lancer le serveur.

require('dotenv').config()

const app = require('./app') // l'app Express (routes, middlewares)
const connectDB = require('./config/db') // connexion MongoDB Atlas
const userRoutes = require('./routes/userRoutes')
const { prechargerModele, lireModeIA } = require('./services/aiService') // service IA (local / cloud / auto)
app.use('/api/users', userRoutes)

// Connexion à la base
connectDB()

// Démarrage du serveur sur toutes les interfaces réseau (0.0.0.0)
// pour être accessible en local ET sur le réseau local (mobile, autre machine)
const PORT = process.env.PORT || 5000
app.listen(PORT, '0.0.0.0', () =>
{
  console.log(`Server running on port ${PORT} ✅`)
  console.log(`Mode IA : ${lireModeIA()}`)

  // On charge le modèle local en mémoire dès le démarrage,
  // comme ça le premier apprenant n'attend pas ~50 s
  prechargerModele()
})

// Mises à jour par fichiers (SCRUM-18) : seulement sur le serveur de classe (mode local),
// ou si MAJ_ACTIF=true dans le .env. On démarre quand la base est connectée.
const majActive = process.env.MAJ_ACTIF ? process.env.MAJ_ACTIF === 'true' : process.env.AI_PROVIDER === 'local'
if (majActive)
{
  const mongoose = require('mongoose')
  const { demarrerMisesAJour } = require('./services/miseAJour')
  const { demarrerExports } = require('./services/partageApprentissages') // export des apprentissages (SCRUM-21)
  const { demarrerSauvegardes } = require('./services/sauvegardeBase') // sauvegarde de la base chaque jour (SCRUM-21)
  const demarrer = () => { demarrerMisesAJour(); demarrerExports(); demarrerSauvegardes() }
  if (mongoose.connection.readyState === 1) demarrer()   // déjà connectée
  else mongoose.connection.once('open', demarrer)
}