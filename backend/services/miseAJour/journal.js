// Journal des imports (SCRUM-19)
// Chaque étape est écrite dans la console ET dans logs/imports.log (fichier texte, pour nous).
// L'historique lisible par l'admin est dans la collection "imports" (models/Import.js).

const fs = require('fs')
const path = require('path')
const { FICHIER_LOG } = require('./config')

function journal(message, niveau = 'INFO')
{
    const ligne = `${new Date().toISOString()} [${niveau}] ${message}`
    if (niveau === 'ERREUR') console.error(`[mise à jour] ${message}`)
    else console.log(`[mise à jour] ${message}`)
    try
    {
        fs.mkdirSync(path.dirname(FICHIER_LOG), { recursive: true })
        fs.appendFileSync(FICHIER_LOG, ligne + '\n')
    } catch { /* le log fichier ne doit jamais bloquer un import */ }
}

module.exports = { journal }
