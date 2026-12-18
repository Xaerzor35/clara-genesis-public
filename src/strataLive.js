// Strata relit toute la demande, sauf si elle prolonge mot pour mot la précédente (environ 12 ms par jeton : 30 s contre 2 s).
// CLARA garde donc l'échange exact : consignes et outils figés, et tout ce qui change (heure, agenda, documents) va dans le message.
// Une amorce (« Bonjour CLARA. ») fait lire les consignes avant la première question.
import { askOnce, isStrataModel } from './ai.js';
import { buildTools } from './tools.js';
import { userContext, nowLine } from './context.js';
import { skillsIndex } from './skills.js';
import { findAgent } from './agents.js';
import { selectTools, countTokens, kindOf } from './brain.js';
import { systemPrompt, aboutAsk } from './chatPrompt.js';

const HELLO = 'Bonjour CLARA.';
const THANKS = 'Merci CLARA.';
const SEEN = 'Une image est jointe : tu la vois. Réponds d’après ce qu’elle montre.'; // sans ce rappel, le modèle dit une fois sur deux qu'il ne voit pas les images
const LIMIT = 24000; // jetons : au-delà, on repart du résumé de la discussion
/** Outils du quotidien, donnés dès l'amorce : en ajouter un ensuite oblige à tout relire. */
export const EVERYDAY = ['terminer_tache', 'modifier_tache', 'modifier_agenda', 'supprimer_element', 'ajouter_courses', 'creer_note', 'lancer_minuteur', 'aide_clara', 'noter_depense', 'cocher_habitude', 'verifier_creneau', 'planifier_taches'];

let live = null; // { key, convId, count, last, tools, api, ctx, summary, light } — light : sans outils
let priming = null; // { key, convId, at, done }
const WORTH = 12000; // amorce commencée depuis moins longtemps : une demande allégée répond plus vite que l'attendre
const SOON = 28000; // question simple : au-delà, l'amorce est presque finie, mieux vaut l'attendre

const keyOf = ({ data, settings }, agent = '') => JSON.stringify([agent, agent && findAgent(agent)?.prompt, settings.userName, settings.persona, settings.childMode, settings.web, data.agents, skillsIndex(data.skills), nowLine().split('\n')[1]]);
const hasImage = (api) => api.some((m) => m.images?.length);
const ALWAYS = new Set(['calculer', 'calculer_date', 'rechercher_partout', 'memoriser', 'creer_tache', 'creer_rappel', 'ajouter_agenda', 'rechercher_documents', 'rechercher_web', 'utiliser_savoir_faire', 'plus_d_outils']);
const names = (tools) => new Set(tools.map((t) => t.function.name));
const noImages = (list) => list.map(({ images: _, ...m }) => m);
/** Lecture d'avance coupée : réflexion longue (déjà lente) ou réglage « warmup » éteint. */
const warmupOff = (settings) => settings.think || settings.warmup === false;
const everyday = (ctx) => selectTools(buildTools(ctx), '', { always: EVERYDAY });

/** Parties du contexte (agenda, tâches, souvenirs…) qui ont changé depuis la dernière fois. */
export function changedParts(before, now) {
  const a = before.split('\n\n'); const b = now.split('\n\n'); const head = (x) => x.split('\n')[0];
  const gone = a.filter((x) => /:$/.test(head(x)) && !b.some((y) => head(y) === head(x))).map((x) => `${head(x)}\n(rien)`);
  return [...b.filter((x) => !a.includes(x)), ...gone].join('\n\n');
}

/** L'échange gardé se prolonge-t-il avec cette discussion ? Sinon (message modifié, autre discussion, autre jour), on repart de zéro. */
export function continues(l, key, conv) {
  if (!l || l.key !== key || hasImage(l.api) || countTokens(l.api) > LIMIT) return false;
  const m = conv.messages;
  return l.convId ? l.convId === conv.id && m.length === l.count && m.at(-1)?.content === l.last : !m.length;
}

const MINE = /\d|\b(mon|ma|mes|moi|nos|notre|cherch\w*|retrouv\w*|trouve\w*|note\w*|document\w*|fichier\w*|internet|web|meteo|actualite\w*|souvien\w*|programme|prevu)\b/;
const bare = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Salut au premier message, ou question de culture générale : aucun outil utile (un « oui » en cours de discussion peut en demander un). `need` : outils évoqués par la demande. */
export function isSimple(text, need, first = true) {
  const kind = kindOf(text);
  if (first && kind === 'chat') return true;
  return kind === 'normal' && text.includes('?') && !MINE.test(bare(text)) && need.every((t) => ALWAYS.has(t.function.name));
}
const GIVES_DETAILS = /:|«|\d|demain|aujourd|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche/; // l'ordre dit lui-même quoi et quand
const POINTS_BACK = /image|photo|capture|affiche|ecran|\b(ca|cela|ce|cet|cette|ces|dessus|celui|celle)\b/; // « ajoute ça », « cette date »…
/** Après une image, la demande porte-t-elle encore dessus ? Non pour un merci, ou un ordre qui donne lui-même ses détails. */
export function looksBack(text) {
  const kind = kindOf(text); const t = bare(text);
  if (kind === 'chat') return false;
  return !(kind === 'action' && GIVES_DETAILS.test(t) && !POINTS_BACK.test(t));
}

/** Lecture d'avance en arrière-plan ; une vraie demande l'interrompt (voir strata.cjs). `onText` reçoit la réponse si elle arrive. */
function startPriming({ key, convId, model, api, tools }, onText) {
  const done = askOnce({ model, messages: api, tools, temperature: 0.2, maxTokens: 40, prime: true })
    .then((text) => { if (text) onText(text); })
    .catch(() => { /* Strata arrêtée : la question suivante lira tout */ })
    .finally(() => { if (priming === mine) priming = null; });
  const mine = { key, convId, at: Date.now(), done };
  priming = mine;
}

/** Fait lire les consignes à Strata avant la première question. Sans effet si c'est déjà fait. */
export function prime(ctx) {
  const { data, settings } = ctx;
  if (!isStrataModel(settings.model) || warmupOff(settings) || (priming && !priming.convId)) return;
  const key = keyOf(ctx);
  if (live && !live.convId && live.key === key) return;
  const tools = everyday(ctx);
  const api = [{ role: 'system', content: systemPrompt(settings, data, '', { hasTools: tools.length > 0, stable: true }) }, { role: 'user', content: HELLO }];
  const context = userContext(data, settings);
  live = null;
  startPriming({ key, convId: null, model: settings.model, api, tools }, (text) => {
    live = { key, convId: null, tools, api: [...api, { role: 'assistant', content: text }], ctx: context };
  });
}

/** Réponse donnée avec une image ou sans tous les outils : fait relire la discussion complète pendant que l'utilisateur lit. */
export function renew(ctx, convId) {
  const { data, settings } = ctx; const from = live;
  if (!from || from.convId !== convId || from.key !== keyOf(ctx) || warmupOff(settings)) return false;
  const all = everyday(ctx); const allNames = names(all); const have = names(from.tools);
  if (!hasImage(from.api) && [...allNames].every((n) => have.has(n))) return false;
  const tools = [...all, ...from.tools.filter((t) => !allNames.has(t.function.name))];
  const api = [{ role: 'system', content: systemPrompt(settings, data, '', { hasTools: true, summary: from.summary, stable: true }) }, ...noImages(from.api.slice(1)), { role: 'user', content: THANKS }];
  if (countTokens(api) > LIMIT) return false;
  const context = userContext(data, settings);
  startPriming({ key: from.key, convId, model: settings.model, api, tools }, (text) => {
    if (live === from) live = { ...from, light: false, tools, api: [...api, { role: 'assistant', content: text }], ctx: context };
  });
  return true;
}

/** Images gardées dans les anciens messages : seulement celles du dernier, pour une question qui suit tout de suite. */
export const recentImages = (past) => { const last = past.map((m) => m.role).lastIndexOf('user'); return past.map((m, i) => { if (i === last || !m.images) return m; const { images: _, ...rest } = m; return rest; }); };

/** Messages et outils d'une demande à Strata. `past` et `user` sont déjà au format du modèle. */
export async function strataTurn(ctx, { agent = '', expert = '', conv, past: before, user, allTools, query, ...ask }) {
  const { data, settings } = ctx; const key = keyOf(ctx, agent);
  // Avec une image, Strata relit tout à chaque fois : demande courte, outils seulement pour un ordre (19 s contre 60)
  const keepImages = !user.images?.length && looksBack(ask.text);
  const past = keepImages ? recentImages(before) : noImages(before);
  const image = hasImage([...past, user]);
  const need = image && kindOf(ask.text) !== 'action' ? [] : selectTools(allTools, ask.text, { strict: true });
  const simple = !image && !agent && isSimple(ask.text, need, !conv.messages.length);
  const ours = priming && priming.key === key && (priming.convId ? priming.convId === conv.id : !conv.messages.length); const age = ours ? Date.now() - priming.at : 0;
  if (!image && ours && age > (simple ? SOON : WORTH)) await priming.done;
  const now = userContext(data, settings, { query });
  const kept = !image && continues(live, key, conv) && (!live.light || simple) ? live : null;
  const have = names(kept?.tools || []); const lacking = need.filter((t) => !have.has(t.function.name));
  const hour = `Il est ${new Date().toLocaleTimeString('fr-FR', { timeStyle: 'short' })}.`;
  const notes = [hour, image ? SEEN : '', kept ? changedParts(kept.ctx, now) : '', expert ? findAgent(expert)?.prompt : '', aboutAsk(ask).trim()].filter(Boolean).join('\n\n');
  // La demande reste en dernier : avec ces infos après elle, le modèle oublie ses outils
  const asked = { ...user, content: `(Infos de l’application : ${notes})\n\n${user.content}` };
  const light = kept ? !!kept.light : simple;
  let tools = need;
  if (light) tools = [];
  else if (kept) tools = [...kept.tools, ...lacking];
  const api = kept ? [...kept.api, asked]
    : [{ role: 'system', content: systemPrompt(settings, data, agent, { hasTools: tools.length > 0, summary: ask.summary, query, stable: true }) }, ...past, asked];
  live = null; // repris à la fin du tour, s'il va au bout
  return { api, tools, live: { key, convId: conv.id, count: conv.messages.length + 2, ctx: now, summary: ask.summary, light } };
}

/** Garde l'échange terminé pour que la question suivante le prolonge. */
export const keepLive = (turn) => { live = { ...turn.live, last: turn.display, tools: turn.tools || [], api: [...turn.api, { role: 'assistant', content: turn.roundText }] }; };
/** La discussion tient-elle encore dans l'échange gardé ? Dans ce cas, son résumé attendra. */
export const isLive = (convId) => live?.convId === convId && !hasImage(live.api) && countTokens(live.api) < LIMIT;

/** « plus_d_outils » : seulement ceux que le besoin évoque (tout donner coûte 2 minutes de lecture) ; tous si rien de neuf. */
export function moreFor(turn, need) {
  const have = names(turn.tools); const extra = selectTools(turn.allTools, `${turn.user} ${need}`).filter((t) => !have.has(t.function.name));
  return extra.length ? [...turn.tools, ...extra] : turn.allTools;
}
