// Agents créés par CLARA (ou par l'utilisateur) : fiche, validation, droits, versions et équipes. Logique pure, testée.
//  - Un agent proposé par CLARA reste « pending » tant que l'utilisateur ne l'a pas validé.
//  - Ses droits ne dépassent jamais ceux de CLARA : commandes, fichiers et MCP sont refusés par défaut,
//    seul l'utilisateur peut les accorder (et ils restent soumis aux réglages globaux et confirmations).
//  - Une amélioration proposée (« revision ») ne s'applique qu'après validation ; 5 versions précédentes gardées.

export const MAX_CUSTOM_AGENTS = 20;
export const DEFAULT_RIGHTS = { web: true, files: false, shell: false, mcp: false };
export const RIGHT_LABELS = { web: 'Recherche Web', files: 'Fichiers', shell: 'Commandes', mcp: 'Outils MCP' };
const COLORS = ['#f97316', '#14b8a6', '#8b5cf6', '#e11d48', '#22c55e', '#eab308', '#0ea5e9', '#d946ef'];

const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Demande au modèle de rédiger la fiche d'un agent à partir d'un besoin. */
export const draftPrompt = (need, existing = []) => `L'utilisateur veut un nouvel agent spécialisé pour son assistante CLARA.
Besoin : « ${need} »
Agents existants (ne pas faire de doublon) : ${existing.map((a) => a.name).join(', ') || 'aucun'}.
Rédige la fiche de l'agent. Réponds UNIQUEMENT en JSON :
{"nom": "2 à 4 mots", "description": "une phrase : ce qu'il fait pour l'utilisateur",
 "consignes": "instructions complètes à la 2e personne (Tu es…), 8 à 15 lignes : 1) rôle et niveau d'expertise ; 2) méthode en étapes précises, propre à ce métier ; 3) informations à demander si elles manquent ; 4) format exact des réponses ; 5) contrôles avant de répondre ; 6) limites et ce qu'il ne doit jamais inventer. Des règles concrètes et vérifiables, pas de généralités.",
 "exemples": ["2 ou 3 demandes typiques qu'on peut lui faire"]}`;

/** Fiche valide à partir de la réponse du modèle (ou d'un formulaire). Renvoie { agent } ou { error }. */
export function normalizeAgentDraft(j, existing = []) {
  const name = clip(j?.nom ?? j?.name, 40);
  const prompt = clip(j?.consignes ?? j?.prompt, 3000);
  if (name.length < 2) return { error: 'Nom manquant.' };
  if (prompt.length < 30) return { error: 'Consignes trop courtes.' };
  if (existing.some((a) => norm(a.name) === norm(name))) return { error: `Un agent « ${name} » existe déjà.` };
  const examples = (Array.isArray(j?.exemples ?? j?.examples) ? (j.exemples ?? j.examples) : []).map((x) => clip(x, 160)).filter(Boolean).slice(0, 4);
  return { agent: { name, desc: clip(j?.description ?? j?.desc, 240), prompt, examples } };
}

/** Nouvel agent. `by` : 'clara' (proposé, à valider) ou 'user' (actif tout de suite). */
export function makeAgent(draft, { uid, by = 'clara', now = Date.now(), index = 0, team = [], rights = {} }) {
  return {
    id: 'c_' + uid(), ...draft, color: COLORS[index % COLORS.length],
    status: by === 'user' ? 'active' : 'pending', createdBy: by, created: now, version: 1, history: [], uses: 0,
    team: [...new Set(team)].slice(0, 5),
    // CLARA ne peut proposer que la recherche Web ; le reste, seul l'utilisateur l'accorde.
    rights: { ...DEFAULT_RIGHTS, ...(by === 'user' ? rights : { web: rights.web !== false }) },
  };
}

/** Peut-on encore créer un agent ? */
export const canCreate = (list = []) => list.length < MAX_CUSTOM_AGENTS;

/** Persona utilisable par la discussion, les routines et la délégation. */
export function customToPersona(a) {
  const ex = a.examples?.length ? `\nExemples de demandes que tu traites : ${a.examples.map((x) => `« ${x} »`).join(', ')}.` : '';
  return { id: a.id, name: a.name, desc: a.desc, color: a.color, kind: 'persona', custom: true, on: a.status === 'active',
    prompt: `${a.prompt}${ex}`, rights: { ...DEFAULT_RIGHTS, ...a.rights }, team: a.team || [] };
}

/** Propose une nouvelle version des consignes (appliquée seulement après validation). */
export function proposeRevision(agent, { prompt, desc, reason }, now = Date.now()) {
  const p = clip(prompt, 3000);
  if (p.length < 30) return { error: 'Nouvelles consignes trop courtes.' };
  if (p === agent.prompt) return { error: 'Aucun changement.' };
  return { agent: { ...agent, revision: { prompt: p, desc: clip(desc, 240) || agent.desc, reason: clip(reason, 300), at: now } } };
}

const snapshot = (a, now) => ({ version: a.version || 1, prompt: a.prompt, desc: a.desc, examples: a.examples, at: now });

/** Valide la révision en attente : nouvelle version, l'ancienne est gardée (5 au plus). */
export function acceptRevision(agent, now = Date.now()) {
  if (!agent.revision) return agent;
  const { prompt, desc } = agent.revision;
  return { ...agent, prompt, desc, revision: undefined, version: (agent.version || 1) + 1, updated: now, history: [snapshot(agent, now), ...(agent.history || [])].slice(0, 5) };
}

/** Modification directe par l'utilisateur (même historique). */
export const editAgent = (agent, patch, now = Date.now()) => (patch.prompt && patch.prompt !== agent.prompt
  ? { ...agent, ...patch, version: (agent.version || 1) + 1, updated: now, history: [snapshot(agent, now), ...(agent.history || [])].slice(0, 5) }
  : { ...agent, ...patch });

/** Revient à la version précédente. */
export function revertAgent(agent, now = Date.now()) {
  const [prev, ...rest] = agent.history || [];
  if (!prev) return agent;
  return { ...agent, prompt: prev.prompt, desc: prev.desc, examples: prev.examples || agent.examples, version: (agent.version || 1) + 1, updated: now, history: rest };
}

/** L'agent a-t-il le droit d'utiliser cet outil ? */
export function rightsAllow(rights, tool) {
  if (!rights) return true;
  if (tool === 'executer_commande') return !!rights.shell;
  if (tool === 'fichiers') return !!rights.files;
  if (String(tool).startsWith('mcp_')) return !!rights.mcp;
  if (tool === 'rechercher_web' || tool === 'lire_page_web') return !!rights.web;
  if (tool === 'creer_agent' || tool === 'ameliorer_agent') return false; // seule CLARA crée ou modifie des agents
  return true;
}

/** Équipe d'un agent « chef » : seulement des agents actifs, jamais lui-même. */
export const teamOf = (agent, actives = []) => (agent?.team || []).filter((id) => id !== agent.id && actives.some((a) => a.id === id));
