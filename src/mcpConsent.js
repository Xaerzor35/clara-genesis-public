// Accord pour les outils externes (serveurs MCP) : un plan montré une fois, accepté une fois. Pur, testé.
// Toujours redemandés un par un : suppressions, fermetures sans enregistrer, code, navigateur ; et tout, dès qu'un mail ou une page Web a été lu.

const RISKY = /delet|remove|erase|trash|purge|reset|overwrite|discard|revert|clear|close|quit|cancel|drop(?!.?shadow)|supprim|effac|vider|script|eval|shell|exec_|run_code|send(?!.?(to.?)?back)|submit|publish|pay|upload|^key$|^pointer$|^click$|^drag$|^type_text$|dialog_confirm/i;
const BROWSER = /^browser[_.]|navigate/i;

/** Noms de commandes cachés dans les arguments (« command_run » d'ArtCraft, lots de commandes…). */
export function commandsIn(args, depth = 0) {
  if (!args || typeof args !== 'object' || depth > 5) return [];
  return Object.entries(args).flatMap(([k, v]) => (typeof v === 'string' ? (Array.isArray(args) || /^(command|cmd|id|action|op|operation|method|name)$/i.test(k) ? [v.slice(0, 120)] : []) : commandsIn(v, depth + 1)));
}
/** Cette action doit-elle toujours être confirmée à part ? */
export const alwaysAsk = (tool, args) => RISKY.test(tool.tool) || BROWSER.test(tool.tool) || commandsIn(args).some((c) => RISKY.test(c));

const grants = new WeakMap(); // demande en cours (ctx.flags) → { outil: nombre d'utilisations accordées }
const of = (flags) => { if (!grants.has(flags)) grants.set(flags, { uses: {}, servers: new Set() }); return grants.get(flags); };

/** Accorde une utilisation par outil cité. */
export function grant(flags, tools) {
  if (!flags) return;
  const g = of(flags);
  for (const t of tools) { g.uses[t.name] = (g.uses[t.name] || 0) + 1; g.servers.add(t.server); }
}
/** Utilisation déjà couverte par l'accord ? (lecture seule : couverte pour tout serveur du plan) */
export function granted(flags, tool, args) {
  if (!flags || flags.has('untrusted') || alwaysAsk(tool, args)) return false;
  const g = grants.get(flags);
  return !!g && (g.uses[tool.name] > 0 || (tool.readOnly && g.servers.has(tool.server)));
}
/** Une étape réussie consomme son accord ; ratée, elle peut être réessayée. */
export function spend(flags, tool) { const g = flags && grants.get(flags); if (g?.uses[tool.name] > 0) g.uses[tool.name]--; }

/** Texte de la fenêtre d'accord. */
export const planText = (steps) => `CLARA propose ce plan :\n\n${steps.map((s, i) => `${i + 1}. ${s.tool.serverName} › ${s.tool.tool} : ${s.what}${s.ask ? ' (sera redemandé)' : ''}`).join('\n')}\n\nAccepter tout le plan ? Les suppressions restent demandées une par une.`;
