// Conversations de test : les messages de l'apprenant, écrits à l'avance avec des fautes volontaires.
// Utilisées par scripts/simulerConversations.js et scripts/testerPlusieursApprenants.js

// ── Les conversations de test ──
// Les messages de "l'apprenant" sont écrits à l'avance, avec des fautes volontaires.
// "fautes" = ce qu'on attend : la correction doit proposer ce mot, et le Learning Log ne doit pas garder la faute.
const CONVERSATIONS = [
    {
        langue: 'Anglais', niveau: 'A2', titre: 'Commander au restaurant',
        messages: [
            'Hello, I would like a table for two persons, please.',
            'Can I see the menu? I am very hungry.',
            'I want the chicken with rice and a orange juice.',
            "Is the soup spicy? I don't like spicy food very much.",
            'Ok, I take the soup also. How much it costs?',
            'Can I pay with card? Thanks you very much, goodbye!',
        ],
        fautes: [
            { faux: 'two persons', correct: 'people' },
            { faux: 'a orange', correct: 'an orange' },
            { faux: 'How much it costs', correct: 'does it cost' },
            { faux: 'Thanks you', correct: 'Thank you' },
        ],
    },
    {
        langue: 'Français', niveau: 'A2', titre: 'Commander au restaurant',
        messages: [
            "Bonjour, je voudrais une table pour deux personne, s'il vous plaît.",
            'Est-ce que je peux voir le menu ?',
            'Je voudrais le poulet avec des frites et un eau minérale.',
            "Est-ce que le dessert est fait maison ? J'aime beaucoup les gâteau au chocolat.",
            'Je vais prendre une tarte aux pommes aussi.',
            "L'addition, s'il vous plaît. Je peux payer par carte ? Merci, au revoir !",
        ],
        fautes: [
            { faux: 'deux personne', correct: 'personnes' },
            { faux: 'un eau', correct: 'une eau' },
            { faux: 'les gâteau', correct: 'gâteaux' },
        ],
    },
    {
        langue: 'Espagnol', niveau: 'A2', titre: 'Commander au restaurant',
        messages: [
            'Hola, quiero una mesa para dos personas, por favor.',
            '¿Puedo ver la carta? Tengo mucho hambre.',
            'Quiero la paella de mariscos y una agua con gas.',
            '¿La paella es picante? No me gusta mucho la comida picante.',
            'Para el postre, quiero un flan. Gracias para la recomendación.',
            '¿Puedo pagar con tarjeta? La cuenta, por favor. ¡Adiós!',
        ],
        fautes: [
            { faux: 'mucho hambre', correct: 'mucha hambre' },
            { faux: 'una agua', correct: 'un agua' },
            { faux: 'Gracias para', correct: 'Gracias por' },
        ],
    },
    {
        langue: 'Allemand', niveau: 'A1', cle: 'allemand-a-la-boulangerie',
        messages: [
            'Guten Tag! Ich möchte zwei Brötchen, bitte.',
            'Haben Sie auch Brezeln? Ich möchte ein Brezel.',
            'Was kostet der Apfelstrudel?',
            'Ich nehme ein Kaffee mit Milch, bitte.',
            'Nein, danke. Das ist alles. Ich bezahle mit Karte.',
            'Vielen Dank! Auf Wiedersehen!',
        ],
        fautes: [
            { faux: 'ein Brezel', correct: 'eine Brezel' },
            { faux: 'ein Kaffee', correct: 'einen Kaffee' },
        ],
    },
]

module.exports = { CONVERSATIONS }
