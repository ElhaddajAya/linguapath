// Fabrique un fichier de mise à jour signé.
// Utilisation (dans backend/, avec le même MAJ_SECRET que les serveurs dans le .env) :
//   node scripts/creerMiseAJour.js 1.0.0 "Nouveau scénario allemand" ./ma-maj
// Le dossier ./ma-maj doit contenir data/scenarios.json et/ou data/quiz.json.
// Résultat : maj_1.0.0.zip dans le dossier courant.

require('dotenv').config()
const fs = require('fs')
const path = require('path')
const AdmZip = require('adm-zip')
const { calculerSignature, CONTENUS } = require('../services/miseAJour')

const [version, description = '', dossier = './ma-maj'] = process.argv.slice(2)
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('❌ Donne une version, ex : node scripts/creerMiseAJour.js 1.0.0 "description"'); process.exit(1) }
if (!process.env.MAJ_SECRET) { console.error('❌ MAJ_SECRET manque dans le .env'); process.exit(1) }

const zip = new AdmZip()

// 1. les fichiers de contenu
const fichiers = {}
for (const nom of Object.keys(CONTENUS))
{
    const chemin = path.join(dossier, 'data', nom)
    if (!fs.existsSync(chemin)) continue
    fichiers[nom] = fs.readFileSync(chemin, 'utf8')
    JSON.parse(fichiers[nom]) // s'arrête ici si le JSON est faux
    zip.addFile(`data/${nom}`, Buffer.from(fichiers[nom]))
}
if (!Object.keys(fichiers).length) { console.error(`❌ Rien dans ${dossier}/data/`); process.exit(1) }

// 2. l'étiquette (manifest) avec la signature
const manifest = {
    version,
    date: new Date().toISOString(),
    description,
    signature: calculerSignature(version, fichiers, process.env.MAJ_SECRET),
}
zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)))

zip.writeZip(`maj_${version}.zip`)
console.log(`✅ maj_${version}.zip créé (${Object.keys(fichiers).join(' + ')})`)
