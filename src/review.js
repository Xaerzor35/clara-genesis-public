// Bilan de la semaine : chiffres calculés à partir des vraies données (rien d'inventé), puis commentaire de CLARA.
import { localDate } from './bridge.js';
import { goalProgress } from './goals.js';

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return localDate(d); };
/** Lundi de la semaine de `iso` (clé de la semaine). */
export const weekOf = (iso) => { const d = new Date(iso + 'T12:00'); return addDays(iso, -((d.getDay() + 6) % 7)); };

/** Faits de la semaine écoulée (7 derniers jours jusqu'à `today` inclus) et de la semaine à venir. */
export function weekFacts(data, today = localDate()) {
  const from = addDays(today, -6);
  const inWeek = (iso) => iso >= from && iso <= today;
  const tsDay = (ts) => localDate(new Date(ts));
  const tasks = data.tasks || [];
  const done = tasks.filter((t) => t.done && t.doneAt && inWeek(tsDay(t.doneAt)));
  const late = tasks.filter((t) => !t.done && t.due && t.due < today);
  const goals = (data.goals || []).filter((g) => g.status === 'actif').map((g) => ({ title: g.title, ...goalProgress(g, tasks, today) }));
  const habits = (data.habits || []).map((h) => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    return { name: h.name, emoji: h.emoji, count: days.filter((d) => h.days?.[d]).length };
  });
  const tx = (data.budget?.transactions || []).filter((t) => inWeek(t.date));
  const spent = -tx.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
  const byCat = Object.entries(tx.filter((t) => t.amount < 0).reduce((g, t) => ({ ...g, [t.category]: (g[t.category] || 0) - t.amount }), {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 3);
  const focusMin = (data.focusSessions || []).filter((s) => inWeek(tsDay(s.at))).reduce((s, x) => s + (x.minutes || 0), 0);
  const meetings = (data.meetings || []).filter((m) => inWeek(tsDay(m.at))).length;
  const next = (data.agenda || []).filter((e) => e.date > today && e.date <= addDays(today, 7)).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const dueNext = tasks.filter((t) => !t.done && t.due && t.due > today && t.due <= addDays(today, 7));
  return { from, to: today, done, late, goals, habits, spent, byCat, focusMin, meetings, next, dueNext };
}

/** Les 7 derniers jours, un par un : tâches faites, rendez-vous, humeur moyenne, habitudes tenues. */
export function weekStrip(data, today = localDate()) {
  const day = (ts) => localDate(new Date(ts));
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    const m = (data.wellbeing?.moods || []).filter((x) => day(x.at) === d);
    return {
      date: d, done: (data.tasks || []).filter((t) => t.done && t.doneAt && day(t.doneAt) === d).map((t) => t.title),
      events: (data.agenda || []).filter((e) => e.date === d && !e.planned).length,
      mood: m.length ? Math.round(m.reduce((s, x) => s + x.mood, 0) / m.length) : null,
      habits: (data.habits || []).filter((h) => h.days?.[d]).length, habitsOf: (data.habits || []).length,
    };
  });
}

/** Texte Markdown des faits (pour le prompt et l'export). */
export function factsMarkdown(f) {
  const d = (iso) => new Date(iso + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  const lines = [
    `# Bilan de la semaine du ${d(f.from)} au ${d(f.to)}`,
    `## Tâches\n- ${f.done.length} terminée(s)${f.done.length ? ' : ' + f.done.slice(0, 12).map((t) => t.title).join(', ') : ''}\n- ${f.late.length} en retard${f.late.length ? ' : ' + f.late.slice(0, 8).map((t) => t.title).join(', ') : ''}`,
    f.goals.length ? `## Objectifs\n${f.goals.map((g) => `- ${g.title} : ${g.done}/${g.total} étapes (${g.pct} %)${g.late.length ? `, ${g.late.length} en retard` : ''}`).join('\n')}` : '',
    f.habits.length ? `## Habitudes\n${f.habits.map((h) => `- ${h.emoji || ''} ${h.name} : ${h.count}/7 jours`).join('\n')}` : '',
    f.focusMin || f.meetings ? `## Temps\n${f.focusMin ? `- ${Math.round(f.focusMin / 6) / 10} h de concentration (Focus)\n` : ''}${f.meetings ? `- ${f.meetings} réunion(s) enregistrée(s)` : ''}` : '',
    f.spent ? `## Budget\n- ${f.spent.toFixed(2)} € dépensés${f.byCat.length ? ' (surtout : ' + f.byCat.map(([c, v]) => `${c} ${v.toFixed(0)} €`).join(', ') + ')' : ''}` : '',
    `## Semaine à venir\n${f.next.length ? f.next.slice(0, 12).map((e) => `- ${d(e.date)}${e.time ? ' ' + e.time : ''} : ${e.title}`).join('\n') : '- Aucun rendez-vous prévu'}${f.dueNext.length ? '\n- Échéances : ' + f.dueNext.slice(0, 10).map((t) => t.title).join(', ') : ''}`,
  ];
  return lines.filter(Boolean).join('\n\n');
}

export const reviewPrompt = (name, facts) => `Voici les données réelles de la semaine de ${name} :\n\n${facts}\n\n`
  + 'Écris un bref commentaire bienveillant et concret, en français, avec trois parties en Markdown : **Ce qui s’est bien passé**, **À surveiller**, **Mes 3 priorités pour la semaine prochaine**. '
  + 'Appuie-toi uniquement sur ces données, n’invente rien. 12 lignes maximum.';
