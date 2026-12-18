// Aides IA partagées : requête simple, découpage et recherche par mots dans les documents.
import { bridge, uid } from './bridge.js';
import { THINK_MAX } from './brain.js';

/** Envoie une requête et renvoie la réponse complète (sans streaming visible). */
export function askOnce({ model, system, prompt, temperature = 0.4, json = false, images, messages, think = false, onStart, tools, maxTokens, prime = false }) {
  return new Promise((resolve, reject) => {
    const id = uid();
    let out = '';
    const off = bridge.ai.onChunk((ch) => {
      if (ch.id !== id) return;
      out += ch.content || '';
      if (ch.done) {
        off();
        if (ch.error) reject(new Error(ch.error));
        else resolve(out.replace(/<think>[\s\S]*?<\/think>/g, '').trim());
      }
    });
    onStart?.(id); // permet d'arrêter la requête
    const all = [...(system ? [{ role: 'system', content: system }] : []), ...(messages || [{ role: 'user', content: prompt, ...(images?.length ? { images } : {}) }])];
    bridge.ai.chat(id, {
      model, stream: true, think,
      ...(json ? { format: 'json' } : {}),
      ...(tools?.length ? { tools } : {}), ...(prime ? { prime } : {}),
      options: { temperature, ...(think ? { num_predict: THINK_MAX } : maxTokens ? { num_predict: maxTokens } : {}) },
      messages: all,
    });
  });
}

/* Modèles connus (tenus à jour par App) : sert à savoir si un modèle sait réfléchir, voir ou utiliser des outils. */
let known = [];
export const setModelInfo = (list) => { known = Array.isArray(list) ? list : []; };
export const modelInfo = (name) => known.find((m) => m.name === name) || { name };

/** Extrait un objet JSON d'une réponse de modèle. */
export function parseJson(text) {
  try { return JSON.parse(text); } catch { /* suite */ }
  const m = text.match(/[[{][\s\S]*[\]}]/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* ignoré */ } }
  return null;
}

export function chunkText(text, size = 900, overlap = 150) {
  const clean = text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (clean.length <= size) return clean ? [clean] : [];
  const chunks = [];
  let i = 0;
  while (i < clean.length) {
    let end = Math.min(clean.length, i + size);
    if (end < clean.length) {
      const cut = Math.max(clean.lastIndexOf('\n', end), clean.lastIndexOf('. ', end));
      if (cut > i + size * 0.5) end = cut + 1;
    }
    chunks.push(clean.slice(i, end).trim());
    if (end >= clean.length) break;
    i = end - overlap;
  }
  return chunks.filter(Boolean);
}

/* Recherche par mots (BM25 simplifié) : retrouve les noms propres, références, numéros et mots de la question. */
const STOP = new Set('les des une un du de la le et en au aux pour par sur dans avec est sont qui que quoi quel quelle quels quelles comment combien pourquoi ou où mon ma mes ton ta tes son sa ses nos vos leur leurs ce cet cette ces il elle ils elles nous vous je tu on pas plus moins tout tous toute toutes être avoir fait faire dit the and for with what how'.split(' '));
export const terms = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));

/** Score mots-clés de chaque passage (0 à 1, relatif au meilleur). */
export function keywordScores(query, texts) {
  const q = [...new Set(terms(query))];
  if (!q.length) return texts.map(() => 0);
  const toks = texts.map((t) => terms(t));
  const df = Object.fromEntries(q.map((w) => [w, toks.filter((tk) => tk.includes(w)).length]));
  const N = texts.length;
  const raw = toks.map((tk) => q.reduce((s, w) => {
    const tf = tk.filter((x) => x === w || (w.length >= 5 && x.startsWith(w.slice(0, -1)))).length;
    return tf ? s + Math.log(1 + N / (df[w] || 1)) * (tf / (tf + 1.2)) : s;
  }, 0));
  const max = Math.max(0, ...raw);
  return raw.map((r) => (max ? r / max : 0));
}

/** Passages classés par mots communs avec la question (pur, testable). `words` : nombre de mots de la question à retrouver au moins. */
export function rankPassages(docs, query, { k = 4, words = 1 } = {}) {
  const passages = docs.flatMap((d) => (d.chunks || []).map((c, idx) => ({ d, c, idx })));
  const q = [...new Set(terms(query))]; const need = Math.min(words, q.length);
  if (!passages.length || !q.length) return [];
  const kw = keywordScores(query, passages.map((p) => p.c.text));
  return passages.map((p, i) => ({ doc: p.d.title, docId: p.d.id, chunk: p.idx, text: p.c.text, score: kw[i] }))
    .filter((x) => x.score >= 0.5 && (need < 2 || q.filter((w) => keywordScores(w, [x.text])[0]).length >= need))
    .sort((a, b) => b.score - a.score).slice(0, k);
}

/** Source affichable (citation exacte) pour un passage retrouvé. */
export const docSource = (r, i) => ({ type: 'doc', n: i + 1, label: `[${i + 1}] ${r.doc}`, doc: r.doc, docId: r.docId, text: r.text });

export const fmtBytes = (b) => (b < 1024 ? b + ' o' : b < 1024 ** 2 ? (b / 1024).toFixed(0) + ' Ko'
  : b < 1024 ** 3 ? (b / 1024 ** 2).toFixed(1) + ' Mo' : (b / 1024 ** 3).toFixed(2) + ' Go');

/** Une question à un modèle, avec mesures : délai avant le 1er mot, vitesse, temps total. */
export function benchOnce(model, prompt) {
  return new Promise((resolve) => {
    const id = uid();
    const t0 = performance.now();
    let first = null;
    let out = '';
    const off = bridge.ai.onChunk((ch) => {
      if (ch.id !== id) return;
      if (ch.content && first == null) first = performance.now() - t0;
      out += ch.content || '';
      if (ch.done) {
        off();
        const totalMs = Math.round(performance.now() - t0);
        const s = ch.stats || {};
        resolve({
          model, ok: !ch.error, error: ch.error, text: out.replace(/<think>[\s\S]*?<\/think>/g, '').trim(),
          ttftMs: Math.round(first ?? totalMs), totalMs, tokens: s.tokens || 0,
          tps: s.tokens && s.durationMs ? Math.round((s.tokens / s.durationMs) * 1000 * 10) / 10 : 0,
        });
      }
    });
    bridge.ai.chat(id, { model, stream: true, think: false, options: { temperature: 0.3 }, messages: [{ role: 'user', content: prompt }] });
  });
}
/** Nom lisible d'un modèle : « cloud:anthropic:claude-opus-5-5 » → « ☁ claude-opus-5-5 · Claude ». */
const CLOUD_NAMES = { anthropic: 'Claude', openai: 'OpenAI', gemini: 'Gemini', mistral: 'Mistral' };
export const isCloudModel = (name) => /^cloud:[a-z]+:/.test(String(name || ''));
/** Modèle qui voit les images : celui des réglages, sinon Strata. Un modèle en ligne n'est pris tout seul que s'il est déjà le modèle principal. */
export const pickVision = (settings, models) => {
  const sees = (m) => m?.capabilities?.includes('vision');
  return [settings.visionModel, STRATA_MODEL, settings.model].find((n) => n && sees(models.find((m) => m.name === n))) || '';
};
/** Moteur Strata : un seul choix, « strata:auto » ; c'est Strata qui décide du modèle chargé. */
export const STRATA_MODEL = 'strata:auto';
export const isStrataModel = (name) => /^strata:/.test(String(name || ''));
export const modelLabel = (name) => {
  if (isStrataModel(name)) { const real = modelInfo(name).label; return real ? `Strata · ${real}` : 'Strata (choix automatique)'; }
  if (!isCloudModel(name)) return name || '';
  const [, p, ...id] = String(name).split(':');
  return `☁ ${id.join(':')} · ${CLOUD_NAMES[p] || p} (en ligne)`;
};