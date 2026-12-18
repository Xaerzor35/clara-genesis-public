// Coach de langue : conversation (écrite ou à voix haute), corrections douces, vocabulaire vers les fiches. Logique pure, testée.

export const LANGS = {
  en: { name: 'anglais', label: 'Anglais', tts: 'en', whisper: 'english', hello: 'Hi! What would you like to talk about today?' },
  es: { name: 'espagnol', label: 'Espagnol', tts: 'es', whisper: 'spanish', hello: '¡Hola! ¿De qué quieres hablar hoy?' },
  de: { name: 'allemand', label: 'Allemand', tts: 'de', whisper: 'german', hello: 'Hallo! Worüber möchtest du heute sprechen?' },
  it: { name: 'italien', label: 'Italien', tts: 'it', whisper: 'italian', hello: 'Ciao! Di cosa vuoi parlare oggi?' },
  pt: { name: 'portugais', label: 'Portugais', tts: 'pt', whisper: 'portuguese', hello: 'Olá! Sobre o que você quer falar hoje?' },
};
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

export const coachSystem = (lang, level, topic = '') => {
  const L = LANGS[lang] || LANGS.en;
  return `Tu es un professeur de ${L.name} bienveillant qui fait la conversation avec un élève francophone de niveau ${level}.${topic ? ` Thème : ${topic}.` : ''}
À chaque message de l'élève :
1. Réponds en ${L.name}, naturellement, en 1 à 3 phrases adaptées au niveau ${level}, et termine par une question pour relancer.
2. Si sa phrase contient des erreurs, donne la version corrigée et une explication très courte EN FRANÇAIS. Sinon, laisse "correction" vide.
3. Donne 0 à 3 mots ou expressions utiles du moment, avec leur traduction française.
Réponds UNIQUEMENT en JSON : {"reponse": "...", "correction": "phrase corrigée — explication, ou vide", "mots": [{"mot": "...", "traduction": "..."}]}`;
};

/** Historique compact envoyé au modèle (10 derniers échanges). */
export const coachPrompt = (history, said) => `${history.slice(-10).map((h) => `${h.role === 'me' ? 'Élève' : 'Professeur'} : ${h.text}`).join('\n')}\nÉlève : ${said}`;

/** Réponse du coach normalisée. */
export function parseCoach(j, raw = '') {
  if (!j || typeof j !== 'object') return { reply: String(raw || '').trim(), correction: '', words: [] };
  const words = (Array.isArray(j.mots) ? j.mots : []).map((w) => ({ word: String(w?.mot || '').trim().slice(0, 80), tr: String(w?.traduction || '').trim().slice(0, 120) })).filter((w) => w.word && w.tr).slice(0, 3);
  const corr = String(j.correction || '').trim();
  return { reply: String(j.reponse || '').trim(), correction: /^(aucune?|rien|none|-|—)?\.?$/i.test(corr) ? '' : corr, words };
}

/** Fiches de révision pour le vocabulaire (paquet « Anglais », etc.), sans doublon. */
export function wordsToCards(words, { lang, cards = [], today, uid }) {
  const deck = (LANGS[lang] || LANGS.en).label;
  const known = new Set(cards.filter((c) => c.deck === deck).map((c) => c.q.toLowerCase()));
  return words.filter((w) => !known.has(w.word.toLowerCase()) && known.add(w.word.toLowerCase()))
    .map((w) => ({ id: uid(), deck, source: 'Coach de langue', q: w.word, a: w.tr, box: 0, due: today, created: today }));
}
