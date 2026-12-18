// Loisirs : jeu de rôle mené par CLARA (règles maison, d20) et médiathèque. Logique pure et testable.
import { uid } from './bridge.js';

/* ================= Jeu de rôle ================= */
export const STATS = { force: 'Force', agilite: 'Agilité', esprit: 'Esprit', charme: 'Charme' };
export const UNIVERSES = {
  fantasy: { label: 'Fantasy', pitch: 'un royaume de brumes où la magie s’éteint peu à peu' },
  sf: { label: 'Science-fiction', pitch: 'une station minière isolée au bord d’un système inconnu' },
  polar: { label: 'Enquête', pitch: 'une ville portuaire des années 1930 et une disparition que personne ne veut élucider' },
  horreur: { label: 'Épouvante', pitch: 'un village de montagne coupé du monde par la neige, sans scène sanglante' },
  mer: { label: 'Pirates et îles', pitch: 'un archipel de marchands, de contrebandiers et de cartes fausses' },
  contes: { label: 'Conte (tout public)', pitch: 'une forêt où les animaux parlent et où chaque porte mène ailleurs' },
};
export const CLASSES = {
  combattant: { label: 'Combattant·e', stats: { force: 3, agilite: 1, esprit: 0, charme: 0 }, items: ['lame solide', 'gourde'] },
  rodeur: { label: 'Rôdeur·euse', stats: { force: 1, agilite: 3, esprit: 0, charme: 0 }, items: ['corde', 'petit couteau'] },
  erudit: { label: 'Érudit·e', stats: { force: 0, agilite: 0, esprit: 3, charme: 1 }, items: ['carnet', 'lanterne'] },
  beau_parleur: { label: 'Beau parleur·euse', stats: { force: 0, agilite: 1, esprit: 0, charme: 3 }, items: ['lettre de recommandation', 'quelques pièces'] },
};
export function newGame({ name, cls = 'rodeur', universe = 'fantasy', idea = '' }) {
  const c = CLASSES[cls] || CLASSES.rodeur;
  return { id: uid(), title: `${UNIVERSES[universe]?.label || 'Aventure'} : ${name}`, universe, idea: String(idea).trim().slice(0, 600), created: Date.now(), updated: Date.now(), summary: '', over: false, roll: null, choices: [],
    hero: { name: String(name).trim().slice(0, 40) || 'Alix', cls, stats: { ...c.stats }, hp: 12, maxHp: 12, items: [...c.items] }, log: [] };
}
/** Jet de d20 + caractéristique contre une difficulté. 20 naturel = réussite, 1 naturel = échec. */
export function rollD20(hero, stat, dc, rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) {
  const d = 1 + Math.floor(rng() * 20); const mod = hero.stats[stat] || 0;
  return { d, mod, total: d + mod, dc, stat, ok: d === 20 || (d !== 1 && d + mod >= dc) };
}
export function gmSystem(g) {
  const u = UNIVERSES[g.universe] || UNIVERSES.fantasy; const h = g.hero;
  return `Tu es le maître du jeu d'un jeu de rôle solo, en français. Univers original : ${u.pitch}.${g.idea ? ` Idée du joueur : ${g.idea}.` : ''}
Personnage : ${h.name}, ${CLASSES[h.cls]?.label || h.cls}. ${Object.entries(STATS).map(([k, l]) => `${l} +${h.stats[k]}`).join(', ')}. Points de vie ${h.hp}/${h.maxHp}. Objets : ${h.items.join(', ') || 'aucun'}.
${g.summary ? `Résumé de l'aventure jusqu'ici : ${g.summary}\n` : ''}Règles :
- Raconte à la 2e personne, 80 à 160 mots, concret et vivant. Ne décide jamais à la place du joueur et ne parle pas pour lui.
- Le monde est original : pas de personnages ni de lieux d'œuvres existantes.
- Action risquée au résultat incertain : demande UN jet ("jet") et arrête le récit avant le résultat. Difficulté 8 facile, 12 moyenne, 16 difficile. Sinon "jet" vaut null.
- Après un « Résultat du jet », raconte les conséquences : réussite = il obtient ce qu'il voulait ; échec = complication. Ne demande pas un nouveau jet aussitôt.
- "pv" : points de vie gagnés ou perdus dans CE passage (souvent 0, entre -5 et 5). Objets seulement s'ils sont réellement gagnés ou perdus.
- "fin" vaut true seulement si l'aventure est conclue.
- Garde un contenu correct pour un large public.
Réponds UNIQUEMENT en JSON : {"recit":"...","jet":{"carac":"force|agilite|esprit|charme","difficulte":12,"raison":"..."},"pv":0,"gagne":[],"perd":[],"choix":["...","...","..."],"fin":false}`;
}
/** Derniers échanges pour le modèle (le reste est dans le résumé). */
export const gmMessages = (g, keep = 14) => {
  const l = g.log.slice(-keep).map((m) => (m.who === 'mj' ? { role: 'assistant', content: JSON.stringify({ recit: m.text }) } : { role: 'user', content: m.text }));
  return l.length && l[0].role === 'assistant' ? [{ role: 'user', content: 'Continue l’aventure.' }, ...l] : l;
};
const strs = (a, n) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 120)).slice(0, n);
export function parseTurn(j) {
  const text = String(j?.recit || '').trim();
  if (!text) return null;
  const stat = String(j.jet?.carac || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return { text, roll: STATS[stat] ? { stat, dc: Math.max(5, Math.min(20, Math.round(Number(j.jet.difficulte)) || 12)), why: String(j.jet.raison || '').slice(0, 160) } : null,
    hp: Math.max(-5, Math.min(5, Math.round(Number(j.pv)) || 0)), gain: strs(j.gagne, 4), lose: strs(j.perd, 4), choices: strs(j.choix, 4), end: j.fin === true };
}
/** Applique un passage du maître du jeu. À 0 point de vie, l'aventure s'arrête. */
export function applyTurn(g, t) {
  const hp = Math.max(0, Math.min(g.hero.maxHp, g.hero.hp + t.hp));
  const lose = t.lose.map((x) => x.toLowerCase());
  const items = [...g.hero.items.filter((i) => !lose.includes(i.toLowerCase())), ...t.gain.filter((x) => !g.hero.items.some((i) => i.toLowerCase() === x.toLowerCase()))].slice(0, 20);
  const over = t.end || hp === 0;
  const roll = over || g.log[g.log.length - 1]?.dice ? null : t.roll; // jamais deux jets de suite, même si le modèle insiste
  return { ...g, updated: Date.now(), over, roll, choices: over || roll ? [] : t.choices, hero: { ...g.hero, hp, items },
    log: [...g.log, { id: uid(), who: 'mj', text: t.text, ...(t.hp ? { hp: hp - g.hero.hp } : {}), ...(t.gain.length ? { gain: t.gain } : {}), ...(t.lose.length ? { lose: t.lose } : {}) }] };
}
export const say = (g, text, dice) => ({ ...g, updated: Date.now(), roll: null, choices: [], log: [...g.log, { id: uid(), who: 'joueur', text, ...(dice ? { dice } : {}) }] });
export const rollText = (r) => `Résultat du jet (${STATS[r.stat]}) : ${r.d} + ${r.mod} = ${r.total} contre ${r.dc}, ${r.ok ? 'RÉUSSITE' : 'ÉCHEC'}${r.d === 20 ? ' (éclatante)' : r.d === 1 ? ' (cuisant)' : ''}.`;
export const needsSummary = (g, keep = 14) => g.log.length - (g.summaryUpTo || 0) > keep + 10;
export const summaryPrompt = (g, keep = 14) => `Voici le début d'une aventure de jeu de rôle.${g.summary ? `\nRésumé précédent : ${g.summary}` : ''}\n${g.log.slice(g.summaryUpTo || 0, g.log.length - keep).map((m) => `${m.who === 'mj' ? 'MJ' : g.hero.name} : ${m.text}`).join('\n').slice(0, 12000)}\n\nFais-en un résumé complet de 150 mots au plus : lieux, personnages rencontrés, objectif, promesses, dangers en cours. Texte simple.`;
export const gameMarkdown = (g) => `# ${g.title}\n\n${g.log.map((m) => (m.who === 'mj' ? m.text : m.dice ? `*${m.text}*` : `> **${g.hero.name}** : ${m.text}`)).join('\n\n')}`;

/* ================= Médiathèque ================= */
export const MEDIA = { film: 'Film', serie: 'Série', livre: 'Livre', jeu: 'Jeu' };
export const MEDIA_STATUS = { envie: 'À découvrir', encours: 'En cours', fini: 'Terminé', abandon: 'Abandonné' };
const key = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^(le|la|les|l'|l’|the|un|une)\s*/, '').replace(/[^a-z0-9]+/g, '');
export const sameMedia = (a, b) => key(a.title) === key(b.title) && (!a.type || !b.type || a.type === b.type);
export function cleanMedia(m) {
  const title = String(m?.title || '').trim().slice(0, 160);
  if (!title) return null;
  const r = Math.round(Number(m.rating));
  return { title, type: MEDIA[m.type] ? m.type : 'film', status: MEDIA_STATUS[m.status] ? m.status : 'envie', rating: r >= 1 && r <= 5 ? r : 0, creator: String(m.creator || '').trim().slice(0, 120), year: /^\d{4}$/.test(String(m.year || '')) ? String(m.year) : '', note: String(m.note || '').slice(0, 2000), why: String(m.why || '').slice(0, 300) };
}
/** Ajoute, ou complète la fiche existante du même titre. Renvoie { list, item, updated }. */
export function upsertMedia(list = [], m, patchOnly = []) {
  const c = cleanMedia(m);
  if (!c) return { list, item: null };
  const old = list.find((x) => sameMedia(x, m.type ? c : { title: c.title }));
  if (!old) { const item = { id: uid(), added: Date.now(), ...c }; return { list: [item, ...list], item, updated: false }; }
  const keys = patchOnly.length ? patchOnly : ['status', 'rating', 'creator', 'year', 'note'];
  const item = { ...old, ...Object.fromEntries(keys.filter((k) => c[k]).map((k) => [k, c[k]])) };
  return { list: list.map((x) => (x.id === old.id ? item : x)), item, updated: true };
}
export function tastePrompt(list, type, wish = '') {
  const line = (x) => `${x.title}${x.creator ? ` (${x.creator})` : ''}, ${MEDIA[x.type]}${x.rating ? `, ${x.rating}/5` : ''}${x.note ? ` : ${x.note.slice(0, 120)}` : ''}`;
  const liked = list.filter((x) => x.rating >= 4).slice(0, 25); const bad = list.filter((x) => (x.rating && x.rating <= 2) || x.status === 'abandon').slice(0, 12);
  return `Propose 6 œuvres${type ? ` de type « ${MEDIA[type]} »` : ' (films, séries, livres ou jeux)'} à cette personne.${wish ? ` Envie du moment : ${wish}.` : ''}
Elle a aimé :\n${liked.map(line).join('\n') || 'pas encore de note'}\nElle n'a pas aimé :\n${bad.map(line).join('\n') || 'rien de noté'}
Déjà dans sa liste (ne les propose pas) : ${list.slice(0, 150).map((x) => x.title).join(', ') || 'rien'}.
Uniquement des œuvres qui existent vraiment et dont tu es sûr. "raison" : une phrase reliée à ses goûts, sans dévoiler l'histoire.
Réponds UNIQUEMENT en JSON : {"conseils":[{"titre":"...","type":"film|serie|livre|jeu","auteur":"...","annee":"2010","raison":"..."}]}`;
}
export const parseAdvice = (j, list = []) => (Array.isArray(j?.conseils) ? j.conseils : [])
  .map((c) => cleanMedia({ title: c?.titre, type: String(c?.type || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), creator: c?.auteur, year: c?.annee, why: c?.raison }))
  .filter((c, i, a) => c && !list.some((x) => sameMedia(x, c)) && a.findIndex((y) => y && sameMedia(y, c)) === i).slice(0, 6);
