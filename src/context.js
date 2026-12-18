// Ce que CLARA et ses agents savent de l'utilisateur au moment de répondre (pur, testable).
import { localDate, localIso } from './bridge.js';
import { agentOn } from './agents.js';
import { pickMemories } from './brain.js';
import { describeDay, dayMarks, eventLine } from './when.js';
import { goalLine } from './goals.js';
import { statusOf } from './tasks.js';

const PRIO = { 3: 'priorité haute', 2: 'priorité moyenne' };
const REP = { daily: 'chaque jour', weekdays: 'du lundi au vendredi', weekly: 'chaque semaine', monthly: 'chaque mois', yearly: 'chaque année' };

/** « Payer la facture — pour le mardi 8 décembre 2026 (demain), priorité haute » */
export function taskLine(t, projects = [], today = localDate()) {
  const p = t.projectId && projects.find((x) => x.id === t.projectId);
  const left = (t.subtasks || []).filter((s) => !s.done).length;
  const more = [t.due && `${t.due < today ? 'EN RETARD, prévue le' : 'pour le'} ${describeDay(t.due, today)}`, PRIO[t.priority], statusOf(t) === 'doing' && 'en cours', REP[t.repeat], p && `projet ${p.name}`, left && `${left} sous-tâche(s) à faire`].filter(Boolean);
  return t.title + (more.length ? ` — ${more.join(', ')}` : '');
}

/** Tâches non faites, les plus pressantes d'abord. */
export const openTasks = (tasks = []) => tasks.filter((t) => !t.done).map((t, i) => [t, i])
  .sort(([a, i], [b, j]) => (a.due || '9999').localeCompare(b.due || '9999') || (b.priority || 1) - (a.priority || 1) || i - j).map(([t]) => t);

/**
 * Fiche de contexte. `query` classe les souvenirs ;
 * `brief` = version courte pour un agent à qui l'on confie une sous-tâche.
 */
export function userContext(data, settings, { query = '', brief = false, now = new Date() } = {}) {
  const today = localDate(now); const name = settings.userName || 'l’utilisateur';
  const out = [];
  const profile = data.userProfile?.text?.trim();
  if (profile) out.push(`Fiche « ce que tu sais de ${name} » (à respecter) :\n${profile.slice(0, brief ? 1200 : 2500)}`);
  const mem = agentOn(data.agents, 'memoire') ? pickMemories(data.memories, query, brief ? 12 : profile ? 18 : 30) : [];
  if (mem.length) out.push(`Ce que tu sais de ${name} (mémoire) :\n${mem.map((m) => '- ' + m.text).join('\n')}`);
  const family = (data.family?.members || []).map((m) => `${m.name}${m.relation ? ` (${m.relation})` : ''}${m.birthday && !brief ? `, né(e) le ${m.birthday}` : ''}`).join(' ; ');
  if (family) out.push(`Proches : ${family}`);
  const all = (data.agenda || []).filter((a) => a.date >= today).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const ev = all.slice(0, brief ? 8 : 15);
  out.push(`Agenda à venir :\n${ev.map((a) => '- ' + eventLine(a, today)).join('\n') || '(vide)'}${all.length > ev.length ? `\n(et ${all.length - ev.length} autres, à retrouver avec « rechercher_partout »)` : ''}`);
  const open = openTasks(data.tasks); const shown = open.slice(0, brief ? 10 : 20);
  out.push(`Tâches à faire :\n${shown.map((t) => '- ' + taskLine(t, data.projects, today)).join('\n') || '(aucune)'}${open.length > shown.length ? `\n(et ${open.length - shown.length} autres)` : ''}`);
  const rem = (data.reminders || []).filter((r) => !r.fired && new Date(r.at) > now).sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(0, 8);
  if (rem.length) out.push(`Rappels programmés :\n${rem.map((r) => { const d = new Date(r.at); return `- ${describeDay(localDate(d), today)} à ${localIso(d).slice(11, 16)} : ${r.title}`; }).join('\n')}`);
  const goals = (data.goals || []).filter((g) => g.status === 'actif');
  if (goals.length) out.push(`Objectifs en cours :\n${goals.slice(0, 5).map((g) => '- ' + goalLine(g, data.tasks)).join('\n')}`);
  return out.join('\n\n');
}

/** Date, heure et prochains jours, donnés en fin de consignes (c'est ce que le modèle suit le mieux). */
export const nowLine = (now = new Date()) => `Maintenant : ${now.toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })} (${localIso(now)}).\nProchains jours : ${dayMarks(localDate(now))}.`;
