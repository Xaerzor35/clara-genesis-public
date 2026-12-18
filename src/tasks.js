// Logique des tâches (sans React, testable) : échéances, priorités, récurrence, regroupement.
import { uid, localDate } from './bridge.js';

export const PRIORITIES = { 3: { label: 'Haute', cls: 'p3' }, 2: { label: 'Moyenne', cls: 'p2' }, 1: { label: 'Basse', cls: 'p1' } };
export const REPEATS = { '': 'Ne se répète pas', daily: 'Tous les jours', weekdays: 'Du lundi au vendredi', weekly: 'Toutes les semaines', monthly: 'Tous les mois', yearly: 'Tous les ans' };

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return localDate(d); };

/** Prochaine échéance d'une tâche récurrente (à partir de son échéance, ou d'aujourd'hui si elle n'en a pas). */
export function nextDue(due, repeat, today = localDate()) {
  const base = due || today;
  if (repeat === 'daily') return addDays(base, 1);
  if (repeat === 'weekdays') {
    let d = addDays(base, 1);
    while ([0, 6].includes(new Date(d + 'T12:00').getDay())) d = addDays(d, 1);
    return d;
  }
  if (repeat === 'weekly') return addDays(base, 7);
  if (repeat === 'monthly' || repeat === 'yearly') {
    const d = new Date(base + 'T12:00');
    const day = d.getDate();
    if (repeat === 'monthly') d.setMonth(d.getMonth() + 1, 1); else d.setFullYear(d.getFullYear() + 1, d.getMonth(), 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last)); // 31 janvier → 28/29 février
    return localDate(d);
  }
  return null;
}

/**
 * Coche / décoche une tâche. Une tâche récurrente cochée crée l'occurrence suivante
 * (mêmes titre, priorité, sous-tâches décochées).
 */
export function toggleTask(list, id, today = localDate()) {
  const t = list.find((x) => x.id === id);
  if (!t) return list;
  const done = !t.done;
  const out = list.map((x) => (x.id === id ? { ...x, done, doneAt: done ? Date.now() : null, status: done ? 'done' : (x.status === 'done' ? 'todo' : x.status) } : x));
  if (done && t.repeat && !t.spawnedNext) {
    const next = {
      ...t, id: uid(), done: false, doneAt: null, status: 'todo', created: Date.now(), spawnedNext: false,
      due: nextDue(t.due, t.repeat, today), subtasks: (t.subtasks || []).map((s) => ({ ...s, id: uid(), done: false })),
    };
    return [next, ...out.map((x) => (x.id === id ? { ...x, spawnedNext: true } : x))];
  }
  return out;
}

export const STATUSES = { todo: 'À faire', doing: 'En cours', done: 'Terminé' };
export const statusOf = (t) => (t.done ? 'done' : (t.status === 'doing' ? 'doing' : 'todo'));

/** Change la colonne Kanban d'une tâche (passer en « Terminé » déclenche la récurrence). */
export function setTaskStatus(list, id, status, today = localDate()) {
  const t = list.find((x) => x.id === id);
  if (!t || statusOf(t) === status) return list;
  let out = list;
  if ((status === 'done') !== !!t.done) out = toggleTask(out, id, today);
  return out.map((x) => (x.id === id ? { ...x, status } : x));
}

/** Catégorie d'affichage : en retard, aujourd'hui, cette semaine, plus tard, sans date. */
export function bucketOf(t, today = localDate()) {
  if (!t.due) return 'nodate';
  if (t.due < today) return 'overdue';
  if (t.due === today) return 'today';
  if (t.due <= addDays(today, 7)) return 'week';
  return 'later';
}

/** Tri : en retard d'abord, puis échéance, puis priorité, puis date de création. */
export function sortTasks(list) {
  return [...list].sort((a, b) => (a.done - b.done)
    || ((a.due || '9999') .localeCompare(b.due || '9999'))
    || ((b.priority || 0) - (a.priority || 0))
    || ((b.created || 0) - (a.created || 0)));
}

export const dueLabel = (due, today = localDate()) => {
  if (!due) return '';
  const diff = Math.round((new Date(due + 'T12:00') - new Date(today + 'T12:00')) / 86400000);
  if (diff === 0) return "aujourd'hui";
  if (diff === 1) return 'demain';
  if (diff === -1) return 'hier';
  if (diff < 0) return `il y a ${-diff} j`;
  if (diff < 7) return new Date(due + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long' });
  return new Date(due + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

/** Bilan du jour : nombre de tâches terminées aujourd'hui et tâches prévues demain. */
export function dayWrap(list, today = localDate()) {
  const tomorrow = addDays(today, 1);
  return {
    date: tomorrow,
    done: (list || []).filter((t) => t.done && t.doneAt && localDate(new Date(t.doneAt)) === today).length,
    tomorrow: sortTasks((list || []).filter((t) => !t.done && t.due === tomorrow)),
  };
}

/** Dernière tâche prévue pour aujourd'hui (ou en retard) encore à faire ? */
export const isLastOfDay = (list, id, today = localDate()) => {
  const due = (list || []).filter((t) => !t.done && t.due && t.due <= today);
  return due.length === 1 && due[0].id === id;
};

/**
 * Plan d'action d'une réponse → titres de tâches : la liste numérotée, sinon les cases « - [ ] » (2 au moins, 15 au plus).
 * Les simples puces sont ignorées : ce sont le plus souvent des explications, pas des choses à faire.
 */
export function planTasks(md) {
  const lines = String(md || '').replace(/```[\s\S]*?```/g, '').split(/\r?\n/);
  const clean = (s) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim().replace(/[.;:]$/, '').slice(0, 140);
  const pick = (re) => lines.map((l) => l.match(re)?.[1]).filter(Boolean).map(clean).filter((x) => x.length > 2);
  const numbered = pick(/^\s*\d+[.)]\s+(.+)/);
  const items = numbered.length >= 2 ? numbered : pick(/^\s*[-*•]\s+\[[ xX]?\]\s+(.+)/);
  const seen = new Set();
  const out = items.filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 15);
  return out.length >= 2 ? out : [];
}
