// Regroupe les apprentissages exportés par plusieurs serveurs d'école (SCRUM-23).
// À lancer de notre côté, quand on a récupéré les fichiers des écoles sur une clé USB.
//
// Utilisation (dans backend/, avec le même MAJ_SECRET que les serveurs dans le .env) :
//   node scripts/regrouperApprentissages.js ./exports-recus
// Le dossier contient les fichiers apprentissages_*.zip des écoles.
// Résultat, dans le même dossier :
//   - apprentissages_regroupes.json : toutes les phrases, chacune une seule fois, avec le nombre de serveurs et d'élèves
//   - resume.md : un résumé lisible (les phrases et les structures les plus fréquentes par langue)

require('dotenv').config()
const fs = require('fs')
const path = require('path')
const AdmZip = require('adm-zip')
const { calculerSignature } = require('../services/miseAJour')

const dossier = path.resolve(process.argv[2] || './exports-recus')
if (!process.env.MAJ_SECRET) { console.error('❌ MAJ_SECRET manque dans le .env'); process.exit(1) }
if (!fs.existsSync(dossier)) { console.error(`❌ Dossier introuvable : ${dossier}`); process.exit(1) }

const groupes = new Map() // clé = langue + phrase en minuscules
const lus = []

// ── 1. Lire et vérifier chaque fichier ──
for (const nom of fs.readdirSync(dossier).filter(f => f.startsWith('apprentissages_') && f.endsWith('.zip')))
{
    try
    {
        const zip = new AdmZip(path.join(dossier, nom))
        const manifest = JSON.parse(zip.readAsText('manifest.json'))
        const texte = zip.readAsText('data/apprentissages.json')

        // même vérification que pour les mises à jour : le fichier vient bien d'un de nos serveurs et n'a pas été modifié
        const attendue = calculerSignature(manifest.version, { 'apprentissages.json': texte }, process.env.MAJ_SECRET)
        if (manifest.type !== 'apprentissages' || manifest.signature !== attendue) throw new Error('signature fausse')

        for (const a of JSON.parse(texte))
        {
            const cle = `${a.langue}|${a.phrase.toLowerCase()}`
            if (!groupes.has(cle)) groupes.set(cle, { ...a, nbEleves: 0, serveurs: new Set() })
            const g = groupes.get(cle)
            g.nbEleves += a.nbEleves || 1
            g.serveurs.add(manifest.serveur)
        }
        lus.push(`✅ ${nom} (${manifest.serveur}, ${manifest.nbPhrases} phrases)`)
    } catch (err)
    {
        lus.push(`❌ ${nom} : refusé (${err.message})`)
    }
}
lus.forEach(l => console.log(l))
if (!groupes.size) { console.log('Aucune phrase à regrouper.'); process.exit(0) }

// ── 2. Trier : d'abord les phrases vues sur le plus de serveurs, puis par le plus d'élèves ──
const toutes = [...groupes.values()]
    .map(({ serveurs, ...reste }) => ({ ...reste, nbServeurs: serveurs.size }))
    .sort((a, b) => b.nbServeurs - a.nbServeurs || b.nbEleves - a.nbEleves)

fs.writeFileSync(path.join(dossier, 'apprentissages_regroupes.json'), JSON.stringify(toutes, null, 2))

// ── 3. Le résumé lisible, langue par langue ──
const lignes = [`# Apprentissages regroupés (${new Date().toLocaleDateString('fr-FR')})`, '', ...lus.map(l => `- ${l}`), '']
for (const langue of [...new Set(toutes.map(a => a.langue))])
{
    const phrases = toutes.filter(a => a.langue === langue)
    lignes.push(`## ${langue} : ${phrases.length} phrases`, '')

    // les structures (patterns) les plus utilisées
    const patterns = {}
    for (const p of phrases) if (p.pattern && p.pattern !== 'Général') patterns[p.pattern] = (patterns[p.pattern] || 0) + p.nbEleves // sans modèle → on ne compte pas
    const top = Object.entries(patterns).sort((a, b) => b[1] - a[1]).slice(0, 5)
    lignes.push('**Structures les plus fréquentes :** ' + top.map(([p, n]) => `${p} (${n})`).join(' · '), '')

    lignes.push('| Phrase | Traduction | Structure | Serveurs | Élèves |', '|---|---|---|---|---|')
    for (const p of phrases.slice(0, 15)) lignes.push(`| ${p.phrase} | ${p.traduction} | ${p.pattern} | ${p.nbServeurs} | ${p.nbEleves} |`)
    lignes.push('')
}
fs.writeFileSync(path.join(dossier, 'resume.md'), lignes.join('\n'))
console.log(`\n✅ ${toutes.length} phrases regroupées → ${dossier}/apprentissages_regroupes.json et resume.md`)
