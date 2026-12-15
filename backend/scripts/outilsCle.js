// Fabrication des "cle" (identifiants stables des scénarios et des quiz)
// "Espagnol" + "Commander au restaurant" → "espagnol-commander-au-restaurant"

const crypto = require('crypto')

// minuscules, sans accents, tirets à la place des espaces et de la ponctuation
function enCle(texte)
{
    return String(texte)
        .normalize('NFD').replace(/[̀-ͯ]/g, '')   // enlève les accents
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
}

const cleScenario = (s) => enCle(`${s.langue} ${s.titre}`)

// Pour une question : langue + niveau + 8 caractères d'empreinte de la question (stable, et unique en pratique)
const cleQuestion = (q) =>
    `${enCle(q.langue)}-${enCle(q.niveau)}-${crypto.createHash('sha256').update(q.question).digest('hex').slice(0, 8)}`

module.exports = { enCle, cleScenario, cleQuestion }
