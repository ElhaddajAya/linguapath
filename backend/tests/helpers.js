// Helper commun aux tests : créer un compte et récupérer son token
//
// Depuis l'ajout de la vérification par e-mail, l'inscription ne renvoie plus de token :
// il faut s'inscrire, PUIS se connecter (comme un vrai apprenant).

const request = require('supertest')
const app = require('../app')

// Renvoie { token, userId, user }
const creerCompte = async (email = 'aya@test.com', nom = 'Aya') =>
{
    await request(app).post('/api/auth/register').send({ nom, email, password: 'password123' })
    const res = await request(app).post('/api/auth/login').send({ email, password: 'password123' })
    return { token: res.body.token, userId: res.body.user.id, user: res.body.user }
}

module.exports = { creerCompte }
