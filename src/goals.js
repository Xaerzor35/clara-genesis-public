// Objectifs suivis dans la durée (inspiré des « persistent goals » de Hermes Agent) : un but, découpé
// en étapes (des tâches liées), avec des points réguliers. Logique pure, testable.
import { localDate } from './bridge.js';

export const CHECK_EVERY = { daily: 'Chaque jour', weekly: 'Chaque semaine', never: 'Jamais (à la demande)' };

/** Avancement d'un objectif d'après ses tâches liées. */
export function goalProgress(goal, tasks, today = localDate()) {
  const steps = tasks.filter((t) => t.goalId === goal.id);
  const done = steps.filter((t) => t.done).length;
  const late = steps.filter((t) => !t.done && t.due && t.due < today);
  const next = steps.filter((t) => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))[0] || null;
  const daysLeft = goal.deadline ? Math.round((new Date(goal.deadline + 'T12:00') - new Date(today + 'T12:00')) / 86400000) : null;
  return { total: steps.length, done, pct: steps.length ? Math.round((done / steps.length) * 100) : 0, late, next, daysLeft, steps };
}

/** Jours restants avant une date (négatif si elle est passée). */
export const daysTo = (iso, today = localDate()) => (iso ? Math.round((new Date(iso + 'T12:00') - new Date(today + 'T12:00')) / 86400000) : null);

/** Frise des étapes : les faites d'abord (dans l'ordre où elles l'ont été), puis les autres par échéance. La prochaine reste toujours visible. */
export function stepNodes(steps, today = localDate(), max = 9) {
  const done = steps.filter((t) => t.done).sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0));
  const todo = steps.filter((t) => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const all = [...done.map((t) => ({ t, state: 'done' })), ...todo.map((t, i) => ({ t, state: t.due && t.due < today ? 'late' : i ? 'todo' : 'next' }))];
  const from = Math.max(0, Math.min(done.length - 2, all.length - max));
  return { before: from, after: Math.max(0, all.length - from - max), nodes: all.slice(from, from + max).map(({ t, state }) => ({ id: t.id, title: t.title, due: t.due || null, state })) };
}

/** Faut-il faire le point maintenant ? */
export function checkDue(goal, today = localDate()) {
  if (goal.status !== 'actif' || goal.checkEvery === 'never') return false;
  if (!goal.lastCheck) return true;
  const days = Math.round((new Date(today + 'T12:00') - new Date(goal.lastCheck + 'T12:00')) / 86400000);
  return goal.checkEvery === 'daily' ? days >= 1 : days >= 7;
}

/** Résumé court pour le prompt système et les notifications. */
export function goalLine(goal, tasks, today = localDate()) {
  const p = goalProgress(goal, tasks, today);
  return `« ${goal.title} » : ${p.done}/${p.total} étapes${goal.deadline ? `, échéance ${goal.deadline}${p.daysLeft != null ? ` (${p.daysLeft >= 0 ? `J-${p.daysLeft}` : `dépassée de ${-p.daysLeft} j`})` : ''}` : ''}`
    + `${p.late.length ? `, ${p.late.length} en retard` : ''}${p.next ? `, prochaine : ${p.next.title}` : ''}`;
}

/** Consigne pour découper un objectif en étapes datées. */
export const planPrompt = (goal, today = localDate()) => `Aujourd'hui : ${today}.\nObjectif : « ${goal.title} ».${goal.why ? `\nPourquoi : ${goal.why}.` : ''}`
  + `${goal.deadline ? `\nÉchéance : ${goal.deadline}.` : ''}\n\nDécoupe cet objectif en 4 à 10 étapes concrètes, dans l'ordre, avec une date limite réaliste pour chacune`
  + `${goal.deadline ? ' (toutes avant l’échéance)' : ''}. Réponds uniquement en JSON : {"etapes": [{"titre": "...", "echeance": "AAAA-MM-JJ"}]}`;
