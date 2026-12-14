// Versions anglaises des contenus écrits en français (SCRUM-31 : interface en anglais)
// Le français reste la version de référence dans la base ; ici on a juste la traduction.

// Titres des scénarios (le même titre peut exister dans plusieurs langues)
const TITRES_EN = {
    'Commander au restaurant': 'Ordering at a restaurant',
    'Demander son chemin': 'Asking for directions',
    "Entretien d'embauche": 'Job interview',
    'Acheter dans une boutique': 'Shopping in a store',
    'Consulter un médecin': 'Seeing a doctor',
    'Réserver un hôtel': 'Booking a hotel',
    'Acheter dans un marché': 'Shopping at a market',
    'Débat sur la culture hispanique': 'Debate on Hispanic culture',
    'Acheter des vêtements': 'Buying clothes',
    'Prendre rendez-vous chez le médecin': "Making a doctor's appointment",
    'Louer un appartement': 'Renting an apartment',
    'Discussion philosophique': 'Philosophical discussion',
    'Se présenter au bureau': 'Introducing yourself at the office',
    'Chez le médecin': "At the doctor's",
    'Acheter des billets de train': 'Buying train tickets',
    'Débat sur la culture allemande': 'Debate on German culture',
    'Commander dans un café': 'Ordering at a café',
    'Faire des courses au marché': 'Grocery shopping at the market',
    'À la pharmacie': 'At the pharmacy',
    'Séjour dans un ryokan': 'Staying at a ryokan',
    'Négocier un contrat': 'Negotiating a contract',
    "À l'hôpital": 'At the hospital',
    'Débat sur la culture arabe': 'Debate on Arab culture',
}

// Descriptions des scénarios (chaque description est unique)
const DESCRIPTIONS_EN = {
    "Commande un repas, demande des recommandations et règle l'addition dans un restaurant londonien.": 'Order a meal, ask for recommendations and pay the bill in a London restaurant.',
    'Tu es perdu près de Times Square à New York — demande ton chemin à un passant.': "You're lost near Times Square in New York — ask a passer-by for directions.",
    'Passe un entretien pour un poste de développeur dans une startup technologique.': 'Have an interview for a developer job at a tech startup.',
    'Tu veux acheter des vêtements dans une boutique à Oxford Street.': 'You want to buy clothes in a shop on Oxford Street.',
    'Tu ne te sens pas bien — décris tes symptômes à un médecin généraliste.': "You don't feel well — describe your symptoms to a GP.",
    'Appelle un hôtel à Madrid pour réserver une chambre pour le week-end.': 'Call a hotel in Madrid to book a room for the weekend.',
    'Tu ne te sens pas bien — décris tes symptômes à un médecin de Barcelone.': "You don't feel well — describe your symptoms to a doctor in Barcelona.",
    'Dîne dans un restaurant traditionnel espagnol à Séville.': 'Have dinner in a traditional Spanish restaurant in Seville.',
    'Fais tes courses dans un marché typique de Madrid.': 'Do your shopping at a typical market in Madrid.',
    "Discute de littérature, de cinéma ou d'art avec un intellectuel espagnol.": 'Talk about literature, cinema or art with a Spanish intellectual.',
    'Tu cherches une tenue dans une boutique de mode du Marais à Paris.': "You're looking for an outfit in a fashion shop in the Marais, Paris.",
    'Appelle un cabinet médical à Lyon pour prendre un rendez-vous urgent.': "Call a doctor's office in Lyon to make an urgent appointment.",
    'Dîne dans un bistrot parisien traditionnel.': 'Have dinner in a traditional Parisian bistro.',
    'Tu visites un appartement à louer à Paris avec un agent immobilier.': "You're visiting an apartment for rent in Paris with an estate agent.",
    "Débats de philosophie, d'art ou de société avec un intellectuel français.": 'Debate philosophy, art or society with a French intellectual.',
    'Dîne dans une brasserie traditionnelle à Berlin.': 'Have dinner in a traditional brasserie in Berlin.',
    'Premier jour de travail dans une entreprise allemande à Munich.': 'First day at work in a German company in Munich.',
    'Tu te sens mal — consulte un médecin généraliste à Hambourg.': "You feel unwell — see a GP in Hamburg.",
    'Achète un billet de train à la gare centrale de Berlin.': 'Buy a train ticket at Berlin central station.',
    'Discute de littérature, de philosophie ou de cinéma avec un intellectuel allemand.': 'Talk about literature, philosophy or cinema with a German intellectual.',
    'Commande des boissons dans un café coréen branché à Séoul.': 'Order drinks in a trendy Korean café in Seoul.',
    'Tu es perdu près de Gyeongbokgung à Séoul — demande ton chemin.': "You're lost near Gyeongbokgung in Seoul — ask for directions.",
    'Passe un entretien dans une entreprise IT coréenne à Séoul.': 'Have an interview at a Korean IT company in Seoul.',
    'Fais tes courses dans un marché traditionnel coréen.': 'Do your shopping at a traditional Korean market.',
    'Tu es malade — achète des médicaments dans une pharmacie coréenne.': "You're sick — buy medicine in a Korean pharmacy.",
    'Dîne dans un restaurant japonais traditionnel à Tokyo.': 'Have dinner in a traditional Japanese restaurant in Tokyo.',
    'Tu es perdu près de Shibuya à Tokyo — demande ton chemin.': "You're lost near Shibuya in Tokyo — ask for directions.",
    'Passe un entretien dans une grande entreprise japonaise à Tokyo.': 'Have an interview at a large Japanese company in Tokyo.',
    'Tu es enrhumé — achète des médicaments dans une pharmacie japonaise.': 'You have a cold — buy medicine in a Japanese pharmacy.',
    'Tu arrives dans un ryokan traditionnel à Kyoto pour la nuit.': 'You arrive at a traditional ryokan in Kyoto for the night.',
    'Dîne dans un restaurant chinois traditionnel à Shanghai.': 'Have dinner in a traditional Chinese restaurant in Shanghai.',
    'Tu es perdu près du Bund à Shanghai — demande ton chemin.': "You're lost near the Bund in Shanghai — ask for directions.",
    "Négocie un contrat commercial avec un partenaire d'affaires à Shanghai.": 'Negotiate a business contract with a partner in Shanghai.',
    'Fais tes courses dans un marché traditionnel de Pékin.': 'Do your shopping at a traditional market in Beijing.',
    'Tu ne te sens pas bien — consulte un médecin dans un hôpital de Pékin.': "You don't feel well — see a doctor in a Beijing hospital.",
    'Dîne dans un restaurant traditionnel au Caire.': 'Have dinner in a traditional restaurant in Cairo.',
    'Tu es perdu près des Pyramides au Caire — demande ton chemin.': "You're lost near the Pyramids in Cairo — ask for directions.",
    'Passe un entretien dans une entreprise internationale à Dubaï.': 'Have an interview at an international company in Dubai.',
    'Tu es malade — achète des médicaments dans une pharmacie à Casablanca.': "You're sick — buy medicine in a pharmacy in Casablanca.",
    'Discute de littérature, de poésie ou de civilisation arabe.': 'Talk about Arabic literature, poetry or civilisation.',
}

// Thèmes (scénarios, Learning Log, MindMap)
const THEMES_EN = {
    'Restaurant': 'Restaurant',
    'Restauration': 'Food & dining',
    'Voyage': 'Travel',
    'Entretien': 'Job interview',
    'Ville': 'City',
    'Médecin': 'Doctor',
    'Santé': 'Health',
    'Shopping': 'Shopping',
    'Famille': 'Family',
    'Travail': 'Work',
    'Logement': 'Housing',
    'Culture': 'Culture',
    'Quotidien': 'Daily life',
    'Général': 'General',
}

// Thème en anglais (si on ne le connaît pas, on garde le texte tel quel)
const themeEn = (theme) => THEMES_EN[theme] || theme

// Quiz : on retrouve la version anglaise avec la langue + la question en français
const QUIZ_EN = new Map(require('./quizEn').map(q => [`${q.langue}|${q.question}`, q]))

// Ajoute titreEn / descriptionEn / themeEn à un scénario
// (si la base a déjà une version anglaise, ex : saisie par l'admin, on la garde)
function enrichirScenario(s)
{
    const o = s.toObject ? s.toObject() : { ...s }
    o.titreEn = o.titreEn || TITRES_EN[o.titre] || ''
    o.descriptionEn = o.descriptionEn || DESCRIPTIONS_EN[o.description] || ''
    o.themeEn = themeEn(o.theme)
    return o
}

// Ajoute questionEn / optionsEn à une question de quiz
// optionsEn = même ordre que options → la bonne réponse (un numéro) reste la même
function enrichirQuestion(q)
{
    const o = q.toObject ? q.toObject() : { ...q }
    const en = QUIZ_EN.get(`${o.langue}|${o.question}`)
    o.questionEn = o.questionEn || en?.questionEn || ''
    o.optionsEn = (o.optionsEn && o.optionsEn.length) ? o.optionsEn : (en?.optionsEn || o.options)
    return o
}

module.exports = { TITRES_EN, DESCRIPTIONS_EN, THEMES_EN, themeEn, enrichirScenario, enrichirQuestion }
