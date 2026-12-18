// Recherche dans l'aide de CLARA (pur, testé). Textes : helpData.js.
import { HELP } from './helpData.js';

const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'");
const STOP = new Set('comment fais faire fait pour dans avec clara est que quoi qui les des une mon mes ton tes son ses sur peux peut puis veux voir sert trouve trouver aide ouvrir mettre utiliser marche fonctionne page cela cette quel quelle'.split(' '));
const terms = (s) => [...new Set(plain(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(s|x)$/, '').slice(0, 7)))];

/** Aides d'une page, la principale d'abord. */
export const helpFor = (page) => HELP.filter((h) => h.page === page).sort((a, b) => (b.id === page) - (a.id === page));

/** Aides qui répondent le mieux à une question : le titre compte plus que les étapes. */
export function searchHelp(query, n = 5) {
  const q = terms(query);
  if (!q.length) return [];
  const has = (text, w) => plain(text).split(/[^a-z0-9]+/).some((x) => x.startsWith(w));
  const body = (h) => [h.intro, ...h.steps, h.note].join(' ');
  const rare = Object.fromEntries(q.map((w) => [w, Math.log(1 + HELP.length / (1 + HELP.filter((h) => has(`${h.title} ${body(h)}`, w)).length))]));
  const scored = HELP.map((h) => [q.reduce((s, w) => s + (has(h.title, w) ? 3 : 0) * rare[w] + (has(body(h), w) ? rare[w] : 0), 0), h]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]);
  const best = scored[0]?.[0] || 0;
  return scored.filter(([s]) => s >= best * 0.35).slice(0, n).map(([, h]) => h);
}

const HOWTO = /\b(comment|ou (est|sont|se|je|puis|peut|trouver|on)|a quoi (sert|servent)|tu peux m'expliquer|je (n'arrive|trouve) pas|(ne|n')\s?\w+ (pas|plus))\b/;
/**
 * Fiches à donner d'office au modèle quand la question porte sur l'usage de CLARA : les petits modèles n'ouvrent pas le guide d'eux-mêmes.
 * Un mot de la question doit être dans un titre ou dans le nom d'une étape (en gras), sinon la question parle d'autre chose.
 */
export function helpForQuestion(text) {
  const s = plain(text);
  if (s.length > 220 || !HOWTO.test(s)) return [];
  const q = terms(text);
  const names = (h) => plain(`${h.title} ${h.steps.flatMap((x) => x.split('**').filter((_, i) => i % 2)).join(' ')}`).split(/[^a-z0-9]+/);
  return searchHelp(text, 3).filter((h) => names(h).some((x) => q.some((w) => x.startsWith(w)))).slice(0, 2);
}

/** Aide en texte simple, pour le modèle. */
export const helpText = (h) => `# ${h.title}\n${h.intro}\n${h.steps.map((s) => `- ${s}`).join('\n')}${h.note ? `\nÀ savoir : ${h.note}` : ''}`;
