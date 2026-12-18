// Révision : cartes question/réponse tirées des notes et documents, revues à intervalles croissants (boîtes de Leitner).
// Fonctions pures, testées.

/** Intervalle (jours) avant la prochaine révision, selon la boîte (0 = nouvelle carte). */
export const INTERVALS = [0, 1, 3, 7, 14, 30, 60];

export const cardsPrompt = (title, text, n = 10) => `Voici un texte (« ${title} »). Crée jusqu'à ${n} cartes de révision pour retenir l'essentiel :
une question précise et sa réponse courte (une phrase), fidèles au texte, sans rien inventer. Pas de question sur des détails insignifiants.
Réponds UNIQUEMENT en JSON : {"cartes": [{"q": "question", "r": "réponse"}]}

Texte :
"""
${String(text || '').slice(0, 12000)}
"""`;

const dayStr = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00'); d.setDate(d.getDate() + n); return dayStr(d); };

/** Cartes valides (question + réponse), sans doublon de question. */
export function normalizeCards(j, { deck, source, today, uid }) {
  const seen = new Set();
  return (Array.isArray(j?.cartes) ? j.cartes : Array.isArray(j) ? j : [])
    .map((c) => ({ q: String(c?.q || '').trim(), a: String(c?.r ?? c?.a ?? '').trim() }))
    .filter((c) => c.q && c.a && !seen.has(c.q.toLowerCase()) && seen.add(c.q.toLowerCase()))
    .map((c) => ({ id: uid(), deck, source, q: c.q.slice(0, 300), a: c.a.slice(0, 500), box: 0, due: today, created: today }));
}

/** Après une réponse : boîte suivante si sue, retour en boîte 1 sinon ; prochaine date de révision. */
export function review(card, knew, today) {
  const box = knew ? Math.min(INTERVALS.length - 1, (card.box || 0) + 1) : 1;
  return { ...card, box, due: addDays(today, knew ? INTERVALS[box] : 1), last: today, seen: (card.seen || 0) + 1, ok: (card.ok || 0) + (knew ? 1 : 0) };
}

/** Cartes à revoir aujourd'hui (les plus en retard d'abord). */
export const dueCards = (cards = [], today, deck = null) => cards
  .filter((c) => c.due <= today && (!deck || c.deck === deck))
  .sort((a, b) => a.due.localeCompare(b.due) || (a.box || 0) - (b.box || 0));

/** Taux de cartes « maîtrisées » (boîte ≥ 4) d'un paquet. */
export const mastery = (cards = []) => (cards.length ? Math.round((cards.filter((c) => (c.box || 0) >= 4).length / cards.length) * 100) : 0);
