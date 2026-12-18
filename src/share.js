// Partage d'agents et de savoir-faire : fichier « .clara.json » lisible, sans donnée personnelle ni droit sensible.
// À l'import, tout arrive « proposé » (à valider), avec les droits par défaut. Logique pure, testée.
import { normalizeAgentDraft, makeAgent, MAX_CUSTOM_AGENTS } from './customAgents.js';
import { uniqueSlug } from './skills.js';

export const SHARE_FORMAT = 'clara-partage';

/** Contenu du fichier à partager (seulement fiches et méthodes : ni historique, ni droits, ni statistiques). */
export function exportBundle({ agents = [], skills = [], from = '' }) {
  return {
    format: SHARE_FORMAT, version: 1, at: new Date().toISOString(), from: String(from).slice(0, 40),
    agents: agents.map((a) => ({ nom: a.name, description: a.desc || '', consignes: a.prompt, exemples: a.examples || [] })),
    skills: skills.map((k) => ({ titre: k.title, description: k.description || '', etapes: k.body })),
  };
}

/**
 * Lit un fichier de partage. Renvoie { agents, skills, skipped, error }.
 * Les agents existants (même nom) et les savoir-faire de même titre sont ignorés ; tout arrive en attente.
 */
export function parseBundle(text, { existingAgents = [], customAgents = [], skills = [], uid, now = Date.now() }) {
  let j;
  try { j = JSON.parse(text); } catch { return { error: 'Ce fichier n’est pas un partage CLARA valide.' }; }
  if (j?.format !== SHARE_FORMAT) return { error: 'Ce fichier n’est pas un partage CLARA.' };
  const out = { agents: [], skills: [], skipped: [] };
  const known = [...existingAgents];
  for (const a of (Array.isArray(j.agents) ? j.agents : []).slice(0, 20)) {
    if (customAgents.length + out.agents.length >= MAX_CUSTOM_AGENTS) { out.skipped.push(`${a?.nom} (limite de ${MAX_CUSTOM_AGENTS} agents)`); continue; }
    const r = normalizeAgentDraft(a, known);
    if (r.error) { out.skipped.push(`${a?.nom || 'agent'} : ${r.error}`); continue; }
    const agent = { ...makeAgent(r.agent, { uid, by: 'clara', now, index: customAgents.length + out.agents.length }), createdBy: 'import' };
    known.push(agent);
    out.agents.push(agent);
  }
  const titles = new Set(skills.map((k) => k.title.toLowerCase()));
  const all = [...skills];
  for (const k of (Array.isArray(j.skills) ? j.skills : []).slice(0, 50)) {
    const title = String(k?.titre || '').trim().slice(0, 80);
    const body = String(k?.etapes || '').trim().slice(0, 6000);
    if (title.length < 3 || body.length < 20) { out.skipped.push(`${title || 'savoir-faire'} : incomplet`); continue; }
    if (titles.has(title.toLowerCase())) { out.skipped.push(`${title} : existe déjà`); continue; }
    const skill = { id: uid(), slug: uniqueSlug(title, all), title, description: String(k.description || '').slice(0, 200), body, created: now, uses: 0, source: 'import', pending: true };
    titles.add(title.toLowerCase()); all.push(skill); out.skills.push(skill);
  }
  return out;
}
