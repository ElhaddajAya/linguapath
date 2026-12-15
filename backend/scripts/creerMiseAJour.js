// Fabrique un fichier de mise à jour signé (docs/FORMAT_MISE_A_JOUR.md, partie 9)
// Utilisation (dans backend/, avec MAJ_SECRET dans le .env) :
//   node scripts/creerMiseAJour.js --type contenu --version 1.2.0 --description "…" --dossier ./ma-maj
// Le dossier doit contenir data/scenarios.json et/ou data/quiz.json.
// Résultat : linguatalk-maj_contenu_1.2.0_AAAAMMJJ.zip dans le dossier courant.

require('dotenv').config()
const fs = require('fs')
const path = require('path')
const AdmZip = require('adm-zip')
const { sha256, signer } = require('../services/miseAJour/signature')

// lecture des options "--nom valeur"
const args = {}
process.argv.slice(2).forEach((a, i, tout) => { if (a.startsWith('--')) args[a.slice(2)] = tout[i + 1] })

const type = args.type || 'contenu'
const version = args.version
const dossier = path.resolve(args.dossier || './ma-maj')
const secret = process.env.MAJ_SECRET

if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('❌ --version obligatoire, ex : --version 1.2.0'); process.exit(1) }
if (!secret) { console.error('❌ MAJ_SECRET manquant dans le .env (la même clé que sur les serveurs)'); process.exit(1) }

// les fichiers de données présents
const fichiers = []
const zip = new AdmZip()
for (const nom of ['scenarios.json', 'quiz.json'])
{
    const chemin = path.join(dossier, 'data', nom)
    if (!fs.existsSync(chemin)) continue
    const contenu = fs.readFileSync(chemin)
    const liste = JSON.parse(contenu.toString('utf8'))      // erreur claire si le JSON est faux
    fichiers.push({ chemin: `data/${nom}`, sha256: sha256(contenu), elements: liste.length })
    zip.addFile(`data/${nom}`, contenu)
}
if (!fichiers.length) { console.error(`❌ Aucun fichier dans ${dossier}/data/`); process.exit(1) }

// le manifest, puis sa signature
const maintenant = new Date()
const manifest = {
    format: 1,
    type,
    version,
    date: maintenant.toISOString(),
    auteur: args.auteur || 'Équipe LinguaTalk',
    description: args.description || '',
    fichiers,
}
manifest.signature = signer(manifest, secret)
zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)))

const date = maintenant.toISOString().slice(0, 10).replace(/-/g, '')
const nomZip = `linguatalk-maj_${type}_${version}_${date}.zip`
zip.writeZip(path.resolve(args.sortie || '.', nomZip))
console.log(`✅ ${nomZip} créé (${fichiers.map(f => `${f.elements} dans ${f.chemin}`).join(', ')})`)
