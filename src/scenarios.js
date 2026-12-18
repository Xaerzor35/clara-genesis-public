// Scénarios vocaux : une phrase dite ou écrite (« CLARA, bonne nuit ») déclenche une routine (trigger « phrase »).

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const strip = (s) => norm(s).replace(/^((h?e+y|ok|dis|salut|bonjour)\s+)?(clara|klara)\s*/, '').replace(/\s*(clara|s'il te plait|stp|merci)$/, '').trim();

/** Phrases d'un scénario (séparées par des virgules ou « ; »). */
export const scenarioPhrases = (r) => String(r?.phrase || '').split(/[,;\n]/).map(strip).filter(Boolean);

/** Routine déclenchée par ce texte : la phrase exacte (après « CLARA, … ») ou au début d'une phrase courte. */
export function matchScenario(text, routines = []) {
  const t = strip(text);
  if (!t || t.split(' ').length > 12) return null;
  for (const r of routines) {
    if (!r?.enabled || r.trigger !== 'phrase') continue;
    if (scenarioPhrases(r).some((p) => t === p || (t.startsWith(p + ' ') && t.length <= p.length + 25))) return r;
  }
  return null;
}

/** Demande envoyée à CLARA quand le scénario se déclenche. */
export const scenarioPrompt = (r, said) => `Scénario « ${r.name} » (déclenché par : « ${said} »).\n${r.prompt}`;
