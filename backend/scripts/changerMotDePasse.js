// Changer le mot de passe d'un compte (ex : l'admin), directement dans la base
//
// Le nouveau mot de passe est lu dans la variable NOUVEAU_MDP (pas sur la ligne de commande,
// comme ça il n'apparaît pas dans l'historique du terminal).
//
// Utilisation :
//   NOUVEAU_MDP=... node scripts/changerMotDePasse.js admin@linguapath.com
//   NOUVEAU_MDP=... node scripts/changerMotDePasse.js admin@linguapath.com --creer-admin
//     → crée le compte admin s'il n'existe pas encore

require('dotenv').config()
const mongoose = require('mongoose')
const User = require('../models/User')

const email = (process.argv[2] || '').trim().toLowerCase()
const creerAdmin = process.argv.includes('--creer-admin')
const motDePasse = process.env.NOUVEAU_MDP || ''

async function main()
{
    // Vérifications de base
    if (!email) throw new Error("Donne l'email du compte, ex : admin@linguapath.com")
    if (motDePasse.length < 8) throw new Error('Mot de passe trop court (8 caractères minimum)')

    await mongoose.connect(process.env.MONGO_URI)

    let user = await User.findOne({ email })

    if (!user)
    {
        if (!creerAdmin) throw new Error(`Aucun compte avec l'email ${email} (ajoute --creer-admin pour le créer)`)
        // Nouveau compte admin
        user = new User({ nom: 'Admin', email, password: motDePasse, role: 'admin' })
        console.log('Compte admin créé')
    } else
    {
        user.password = motDePasse // le hook pre('save') du modèle User le hache avec bcrypt
    }

    // Hors ligne il n'y a pas d'e-mail de vérification → compte validé directement
    user.isEmailVerified = true
    await user.save()

    console.log(`✅ Mot de passe changé pour ${email} (rôle : ${user.role})`)
}

main()
    .catch(err => { console.error('❌', err.message); process.exitCode = 1 })
    .finally(() => mongoose.disconnect())
