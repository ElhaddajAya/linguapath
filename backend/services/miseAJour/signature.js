// Empreintes et signature des fichiers de mise à jour
// - sha256 : détecte un fichier abîmé (une seule lettre changée = empreinte différente)
// - signature HMAC : prouve que le manifest vient de nous (il faut la clé secrète pour la fabriquer)

const crypto = require('crypto')

// Empreinte SHA-256 d'un contenu (Buffer ou texte)
function sha256(contenu)
{
    return crypto.createHash('sha256').update(contenu).digest('hex')
}

// Signature d'un manifest, calculée SANS son champ "signature"
function signer(manifest, cleSecrete)
{
    const { signature, ...sansSignature } = manifest
    return crypto.createHmac('sha256', cleSecrete).update(JSON.stringify(sansSignature)).digest('hex')
}

// Le serveur refait le calcul avec SA copie de la clé et compare
function signatureValide(manifest, cleSecrete)
{
    if (!cleSecrete) return false
    const attendue = Buffer.from(signer(manifest, cleSecrete))
    const recue = Buffer.from(String(manifest.signature || ''))
    // même longueur + comparaison à temps constant (on ne peut pas deviner la signature petit à petit)
    return recue.length === attendue.length && crypto.timingSafeEqual(recue, attendue)
}

module.exports = { sha256, signer, signatureValide }
