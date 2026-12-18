// Agenda intelligent : place les tâches dans les créneaux libres et les replace si un rendez-vous arrive.
// Logique pure, testée. Un bloc planifié est un événement d'agenda { planned: true, taskId }.
import { addDays, parseDur, toMin, fromMin } from './calendar.js';

export const DEFAULT_HOURS = { start: '09:00', end: '18:00', lunch: ['12:00', '13:30'], days: [1, 2, 3, 4, 5] };
const dow = (iso) => { const d = new Date(iso + 'T12:00').getDay(); return d === 0 ? 7 : d; };

/** Durée prévue d'une tâche (minutes) : estimation, sinon selon la priorité. */
export const taskMinutes = (t) => Math.max(15, Number(t.estimate) || { 3: 60, 2: 45, 1: 30 }[t.priority] || 30);

/** Intervalles occupés d'une journée [début, fin] en minutes (rendez-vous, blocs déjà planifiés, pause déjeuner). */
export function busyOf(events, day, hours = DEFAULT_HOURS, ignoreId = null) {
  const busy = events.filter((e) => e.date === day && !e.allDay && e.id !== ignoreId && e.time)
    .map((e) => { const s = toMin(e.time); return [s, s + Math.max(15, parseDur(e.dur))]; });
  if (hours.lunch) busy.push([toMin(hours.lunch[0]), toMin(hours.lunch[1])]);
  return busy.sort((a, b) => a[0] - b[0]);
}

/** Créneaux libres d'une journée (minutes), à partir de `notBefore` (minutes) si c'est aujourd'hui. */
export function freeSlots(events, day, hours = DEFAULT_HOURS, notBefore = 0, ignoreId = null) {
  const out = [];
  let cur = Math.max(toMin(hours.start), notBefore);
  const end = toMin(hours.end);
  for (const [s, e] of busyOf(events, day, hours, ignoreId)) {
    if (s > cur) out.push([cur, Math.min(s, end)]);
    cur = Math.max(cur, e);
    if (cur >= end) break;
  }
  if (cur < end) out.push([cur, end]);
  return out.filter(([s, e]) => e - s >= 15);
}

/** Premier créneau d'au moins `minutes` à partir d'un jour (sur `days` jours ouvrés). */
export function firstSlot(events, minutes, { from, days = 10, hours = DEFAULT_HOURS, now = new Date(), ignoreId = null }) {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  for (let i = 0; i < days * 2 + 7; i++) {
    const day = addDays(from, i);
    if (!hours.days.includes(dow(day)) || day < today) continue;
    const notBefore = day === today ? Math.ceil((now.getHours() * 60 + now.getMinutes() + 10) / 15) * 15 : 0;
    const slot = freeSlots(events, day, hours, notBefore, ignoreId).find(([s, e]) => e - s >= minutes);
    if (slot) return { date: day, time: fromMin(slot[0]) };
  }
  return null;
}

const durLabel = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m}min`);

/**
 * Propose des blocs pour les tâches non faites et pas encore planifiées : en retard et échéances proches d'abord,
 * puis priorité. Renvoie [{ taskId, title, date, time, dur, late }] (late = après l'échéance).
 */
export function planTasks({ tasks = [], events = [], from, days = 5, hours = DEFAULT_HOURS, now = new Date(), max = 12 }) {
  const planned = new Set(events.filter((e) => e.planned && e.taskId && e.date >= from).map((e) => e.taskId));
  const todo = tasks.filter((t) => !t.done && !planned.has(t.id) && t.status !== 'done')
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (b.priority || 0) - (a.priority || 0)).slice(0, max);
  const evs = [...events];
  const out = [];
  for (const t of todo) {
    const min = taskMinutes(t);
    const slot = firstSlot(evs, min, { from, days, hours, now });
    if (!slot || slot.date > addDays(from, days + 2)) continue;
    const block = { taskId: t.id, title: t.title, date: slot.date, time: slot.time, dur: durLabel(min), late: !!t.due && slot.date > t.due };
    out.push(block);
    evs.push({ id: 'p' + out.length, ...block });
  }
  return out;
}

/** Blocs planifiés qui chevauchent un autre événement (nouveau rendez-vous, calendrier synchronisé…). */
export function conflicts(events = []) {
  const blocks = events.filter((e) => e.planned && !e.readOnly && e.time && !e.allDay);
  return blocks.filter((b) => {
    const s = toMin(b.time); const e = s + Math.max(15, parseDur(b.dur));
    return events.some((o) => o.id !== b.id && o.date === b.date && !o.allDay && o.time && !(o.planned && blocks.indexOf(o) > blocks.indexOf(b))
      && toMin(o.time) < e && toMin(o.time) + Math.max(15, parseDur(o.dur)) > s);
  });
}

/** Nouvelle place pour un bloc en conflit (même jour si possible, sinon les jours suivants). */
export const replan = (block, events, { hours = DEFAULT_HOURS, now = new Date() } = {}) => firstSlot(events, Math.max(15, parseDur(block.dur)), { from: block.date, days: 10, hours, now, ignoreId: block.id });
