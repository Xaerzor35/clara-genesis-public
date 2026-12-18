// Salle de contrôle : suivi en direct de ce que font CLARA, ses sous-agents et les routines (tâches, outils),
// avec arrêt à la demande. Module sans dépendance, en mémoire seulement (rien n'est enregistré sur le disque).

const tasks = new Map(); // id → { id, parent, label, agent, source, startedAt, endedAt, status, steps: [] }
const stopped = new Set();
const aborts = new Map(); // id → fonction d'arrêt du flux en cours
const subs = new Set();
let seq = 0;
const MAX_DONE = 40;

const emit = () => { for (const fn of subs) { try { fn(); } catch { /* abonné défaillant */ } } };

/** Démarre une tâche suivie. Renvoie son identifiant. */
export function startTask({ label, agent = null, parent = null, source = 'discussion' } = {}) {
  const id = 't' + (++seq) + '_' + Date.now().toString(36);
  tasks.set(id, { id, parent, label: String(label || 'Tâche').replace(/\s+/g, ' ').slice(0, 140), agent, source, startedAt: Date.now(), status: 'running', steps: [] });
  prune();
  emit();
  return id;
}

/** Étape d'une tâche : début ou fin d'un outil. */
export function taskStep(id, { tool, phase = 'start', label = null }) {
  const t = tasks.get(id);
  if (!t) return;
  if (phase === 'start') t.steps.push({ tool, at: Date.now(), status: 'running' });
  else {
    const s = [...t.steps].reverse().find((x) => x.tool === tool && x.status === 'running');
    if (s) { s.status = 'done'; s.label = label; s.ms = Date.now() - s.at; }
  }
  if (t.steps.length > 30) t.steps.splice(0, t.steps.length - 30);
  emit();
}

/** Termine une tâche (et ses sous-tâches encore en cours). */
export function endTask(id, { ok = true, aborted = false } = {}) {
  const t = tasks.get(id);
  if (!t || t.status !== 'running') return;
  t.status = aborted || stopped.has(id) ? 'stopped' : ok ? 'done' : 'error';
  t.endedAt = Date.now();
  aborts.delete(id);
  for (const c of tasks.values()) if (c.parent === id && c.status === 'running') endTask(c.id, { aborted: true });
  emit();
}

/** Arrêt demandé pour cette tâche ou l'une de ses tâches parentes ? */
export function isStopped(id) {
  for (let cur = tasks.get(id), n = 0; cur && n < 10; cur = tasks.get(cur.parent), n++) if (stopped.has(cur.id)) return true;
  return false;
}

/** Fonction appelée si l'utilisateur arrête la tâche pendant qu'un flux d'IA est en cours. */
export const setAbort = (id, fn) => { if (id) aborts.set(id, fn); };

/** Arrête une tâche et toutes ses sous-tâches. */
export function stopTask(id) {
  const ids = [id];
  for (let i = 0; i < ids.length; i++) for (const c of tasks.values()) if (c.parent === ids[i]) ids.push(c.id);
  for (const x of ids) { stopped.add(x); try { aborts.get(x)?.(); } catch { /* flux déjà fini */ } }
  emit();
}
/** Arrête tout ce qui tourne. */
export const stopAll = () => { for (const t of tasks.values()) if (t.status === 'running' && !t.parent) stopTask(t.id); };

/** Vue pour l'interface : tâches en cours (arbre) et terminées récemment. */
export function snapshot() {
  const all = [...tasks.values()];
  return { running: all.filter((t) => t.status === 'running'), done: all.filter((t) => t.status !== 'running').sort((a, b) => b.endedAt - a.endedAt) };
}
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };

function prune() {
  const done = [...tasks.values()].filter((t) => t.status !== 'running').sort((a, b) => b.endedAt - a.endedAt);
  for (const t of done.slice(MAX_DONE)) { tasks.delete(t.id); stopped.delete(t.id); }
}

/** Pour les tests. */
export const _reset = () => { tasks.clear(); stopped.clear(); aborts.clear(); seq = 0; };
