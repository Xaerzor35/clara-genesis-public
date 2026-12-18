// Commandes « / » et boutons de Discord, traités sans IA sur les données de CLARA, et briefing du matin. Logique pure.
import { uid, localDate } from './bridge.js';
import { addDays } from './calendar.js';
import { toggleTask } from './tasks.js';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'").trim();
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const pad = (n) => String(n).padStart(2, '0');
const frDay = (iso) => new Date(iso + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

/** « demain », « vendredi », « 24/12 », « 2026-12-24 », « dans 3 jours » → AAAA-MM-JJ, sinon null. */
export function parseDay(text, now = new Date()) {
  const t = norm(text);
  const today = localDate(now);
  let m;
  if ((m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) return validDay(+m[1], +m[2], +m[3]);
  if ((m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : now.getFullYear();
    const d = validDay(y, +m[2], +m[1]);
    return d && !m[3] && d < today ? validDay(y + 1, +m[2], +m[1]) : d;
  }
  if (/apres-demain/.test(t)) return addDays(today, 2);
  if (/\bdemain\b/.test(t)) return addDays(today, 1);
  if (/aujourd'?hui|ce soir|ce matin|ce midi/.test(t)) return today;
  if ((m = t.match(/dans (\d{1,3}) (jour|semaine)/))) return addDays(today, +m[1] * (m[2] === 'semaine' ? 7 : 1));
  const wd = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
  if (wd >= 0) return addDays(today, ((wd - now.getDay() + 7) % 7) || 7);
  return null;
}
function validDay(y, m, d) {
  const x = new Date(y, m - 1, d, 12);
  return x.getMonth() === m - 1 && x.getDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** « 18h30 », « demain 9h », « 24/12 14:00 », « dans 20 min », « dans 2 h » → Date future, sinon null. */
export function parseWhen(text, now = new Date()) {
  const t = norm(text);
  const rel = t.match(/dans (\d{1,4}) ?(min|minutes?|h|heures?)\b/);
  if (rel) return new Date(now.getTime() + +rel[1] * (rel[2].startsWith('h') ? 3600000 : 60000));
  const day = parseDay(t, now);
  const clock = t.replace(/\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, ' ').match(/\b(\d{1,2}) ?(?:h|:) ?(\d{2})?\b/);
  let hm = clock ? [+clock[1], +(clock[2] || 0)] : /midi/.test(t) ? [12, 0] : /soir/.test(t) ? [19, 0] : /matin/.test(t) || day ? [9, 0] : null;
  if (!hm || hm[0] > 23 || hm[1] > 59) return null;
  const d = new Date(`${day || localDate(now)}T${pad(hm[0])}:${pad(hm[1])}:00`);
  if (d <= now) { if (day) return null; d.setDate(d.getDate() + 1); }
  return d;
}

const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (b.priority || 1) - (a.priority || 1);
export const openTasks = (tasks = []) => tasks.filter((t) => !t.done).sort(byDue);
const taskLine = (t, today) => `• ${t.title}${t.due ? ` — ${t.due < today ? '⚠️ en retard, ' : ''}${frDay(t.due)}` : ''}`;
const taskButtons = (t) => [{ id: `t:ok:${t.id}`, label: 'Fait', style: 'ok' }, { id: `t:later:${t.id}`, label: 'Reporter à demain' }];
const eventLine = (e) => `• ${e.time ? e.time + ' ' : ''}${e.title}${e.dur ? ` (${e.dur})` : ''}`;
const eventsOf = (agenda, day) => (agenda || []).filter((e) => e.date === day).sort((a, b) => (a.time || '').localeCompare(b.time || ''));

function taskList(tasks, now) {
  const list = openTasks(tasks).slice(0, 10);
  if (!list.length) return { text: 'Aucune tâche à faire. 🎉' };
  const today = localDate(now);
  return { text: `**À faire** (${openTasks(tasks).length})\n${list.map((t) => taskLine(t, today)).join('\n')}`, buttons: list.slice(0, 5).map((t) => ({ id: `t:ok:${t.id}`, label: `✓ ${t.title}`.slice(0, 40), style: 'ok' })) };
}

/**
 * Exécute une commande. Renvoie { text, buttons?, ok? } ou { ask: 'question pour l'IA' }.
 * `data` : même objet que les outils de l'IA.
 */
export function runCommand(cmd, data, settings = {}, now = new Date()) {
  const o = cmd.options || {};
  const today = localDate(now);
  switch (cmd.name) {
    case 'clara': return { ask: String(o.question || '').trim() };
    case 'meteo':
      if (!settings.web) return { text: 'La météo demande le mode Web. Activez-le dans CLARA › Paramètres.' };
      return { ask: `Quelle est la météo aujourd’hui et demain à ${String(o.ville || '').slice(0, 80)} ? Cherche sur le Web et réponds en 4 lignes au plus.` };
    case 'tache': {
      const title = String(o.titre || '').trim();
      if (!title) return { text: 'Indiquez le titre de la tâche.' };
      const due = o.echeance ? parseDay(o.echeance, now) : null;
      const t = { id: uid(), title, done: false, created: now.getTime(), due, priority: 1, repeat: null, status: 'todo', subtasks: [] };
      data.setTasks((l) => [t, ...(l || [])]);
      data.log?.(`Tâche ajoutée depuis Discord : ${title}`);
      return { text: `✅ Tâche ajoutée : **${title}**${due ? ` pour ${frDay(due)}` : ''}${o.echeance && !due ? `\nJe n’ai pas compris l’échéance « ${o.echeance} » : la tâche est sans date.` : ''}`, buttons: taskButtons(t) };
    }
    case 'taches': return taskList(data.tasks, now);
    case 'agenda': {
      const days = o.jour === 'demain' ? [addDays(today, 1)] : o.jour === 'semaine' ? Array.from({ length: 7 }, (_, i) => addDays(today, i)) : [today];
      const blocks = days.map((d) => [d, eventsOf(data.agenda, d)]).filter(([, l]) => l.length).map(([d, l]) => `**${frDay(d)}**\n${l.map(eventLine).join('\n')}`);
      return { text: blocks.join('\n\n') || 'Rien de prévu.' };
    }
    case 'rappel': {
      const text = String(o.texte || '').trim();
      const at = parseWhen(o.quand, now);
      if (!text || !at) return { text: 'Je n’ai pas compris quand. Exemples : `18h30`, `demain 9h`, `24/12 14:00`, `dans 20 min`.' };
      const r = { id: uid(), at: at.toISOString(), title: text, fired: false };
      data.setReminders((l) => [...(l || []), r]);
      data.log?.(`Rappel ajouté depuis Discord : ${text}`);
      return { text: `⏰ Rappel : **${text}**, ${at.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`, buttons: [{ id: `r:later:${r.id}`, label: '1 h plus tard' }, { id: `r:del:${r.id}`, label: 'Annuler' }] };
    }
    case 'note': {
      const text = String(o.texte || '').trim();
      if (!text || !data.setNotes) return { text: 'Note vide.', ok: false };
      const first = text.split('\n')[0].trim();
      data.setNotes((l) => [{ id: uid(), title: first.length > 60 ? first.slice(0, 57) + '…' : first, body: text, tags: ['discord'], pinned: false, created: now.getTime(), updated: now.getTime() }, ...(l || [])]);
      data.log?.(`Note ajoutée depuis Discord : ${first.slice(0, 60)}`);
      return { text: '📝 Note enregistrée dans CLARA.', ok: true };
    }
    case 'courses': {
      const items = String(o.articles || '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 40);
      if (!items.length) return { text: 'Indiquez au moins un article.' };
      data.setFamily((f) => ({ members: [], menu: {}, ...f, shopping: [...(f?.shopping || []), ...items.map((name) => ({ id: uid(), name, done: false }))] }));
      return { text: `🛒 Ajouté aux courses : ${items.join(', ')}` };
    }
    case 'bouton': return runButton(cmd.button, data, now);
    default: return { text: 'Commande inconnue.' };
  }
}

function runButton(button, data, now) {
  const [kind, action, id] = String(button || '').split(':');
  if (kind === 't') {
    const t = (data.tasks || []).find((x) => x.id === id);
    if (!t) return { text: 'Cette tâche n’existe plus.' };
    if (action === 'ok') {
      if (t.done) return { text: `Déjà faite : **${t.title}**` };
      data.setTasks((l) => toggleTask(l, id, localDate(now)));
      return { text: `✅ Fait : **${t.title}**` };
    }
    if (action === 'later') {
      const due = addDays(t.due && t.due > localDate(now) ? t.due : localDate(now), 1);
      data.setTasks((l) => l.map((x) => (x.id === id ? { ...x, due } : x)));
      return { text: `↪ **${t.title}** reportée à ${frDay(due)}`, buttons: taskButtons(t) };
    }
  }
  if (kind === 'r') {
    const r = (data.reminders || []).find((x) => x.id === id);
    if (!r) return { text: 'Ce rappel n’existe plus.' };
    if (action === 'del') { data.setReminders((l) => l.filter((x) => x.id !== id)); return { text: `Rappel annulé : ${r.title}` }; }
    if (action === 'later') {
      const at = new Date(Math.max(new Date(r.at).getTime(), now.getTime()) + 3600000);
      data.setReminders((l) => l.map((x) => (x.id === id ? { ...x, at: at.toISOString(), fired: false } : x)));
      return { text: `⏰ **${r.title}** : ${at.toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}`, buttons: [{ id: `r:later:${id}`, label: '1 h plus tard' }, { id: `r:del:${id}`, label: 'Annuler' }] };
    }
  }
  return { text: 'Bouton inconnu.' };
}

/** Briefing du matin pour le salon d'annonces (sans IA). */
export function morningBrief(data, name = '', now = new Date()) {
  const today = localDate(now);
  const ev = eventsOf(data.agenda, today);
  const due = openTasks(data.tasks).filter((t) => t.due && t.due <= today).slice(0, 8);
  const rem = (data.reminders || []).filter((r) => !r.fired && localDate(new Date(r.at)) === today);
  return [
    `☀️ **Bonjour${name ? ' ' + name : ''} !** ${now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`,
    `**Agenda**\n${ev.map(eventLine).join('\n') || 'Rien de prévu.'}`,
    due.length ? `**À faire aujourd’hui**\n${due.map((t) => taskLine(t, today)).join('\n')}` : '',
    rem.length ? `**Rappels**\n${rem.map((r) => `• ${new Date(r.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} ${r.title}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
}
/** Faut-il publier maintenant ? (une fois par jour, au plus 4 h après l'heure choisie) */
export function briefDue(morning, last, now = new Date()) {
  if (!/^\d{2}:\d{2}$/.test(morning || '') || last === localDate(now)) return false;
  const [h, m] = morning.split(':').map(Number);
  const late = now.getHours() * 60 + now.getMinutes() - (h * 60 + m);
  return late >= 0 && late < 240;
}
