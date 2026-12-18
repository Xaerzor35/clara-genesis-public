// Discussion : étapes montrées pendant la réflexion et suggestions de l'écran d'accueil. Logique pure.
import { localDate } from './bridge.js';
import { addDays } from './calendar.js';
import { openTasks } from './remoteCommands.js';
import { goalProgress } from './goals.js';

const TOOLS = {
  calculer: 'Calcul', creer_tache: 'Ajout d’une tâche', terminer_tache: 'Tâche cochée', modifier_tache: 'Changement d’une tâche',
  ajouter_agenda: 'Ajout à l’agenda', modifier_agenda: 'Changement dans l’agenda', creer_rappel: 'Création d’un rappel', supprimer_element: 'Suppression',
  ajouter_courses: 'Liste de courses', creer_note: 'Écriture d’une note', memoriser: 'Mémoire', deleguer: 'Travail confié à un agent',
  lancer_focus: 'Session de concentration', cocher_habitude: 'Habitude cochée', noter_eau: 'Suivi de l’eau', noter_depense: 'Note dans le budget',
  lire_mail: 'Lecture d’un mail', preparer_reponse_mail: 'Brouillon de réponse', aide_clara: 'Lecture du guide', annoncer_plan: 'Plan à valider',
  rechercher_web: 'Recherche sur le Web', rechercher_partout: 'Recherche dans vos données',
};
/** Texte court d'une étape : « Action : creer tache… » → « Ajout d’une tâche ». */
export function stepLabel(status) {
  const s = String(status || '').replace(/…$/, '').trim();
  const m = s.match(/^Action : (.+)$/);
  if (!m) return s;
  const name = m[1].replace(/^mcp .*/, 'outil externe');
  return TOOLS[name.replace(/ /g, '_')] || name.charAt(0).toUpperCase() + name.slice(1);
}
/** Ajoute l'étape si elle est nouvelle (deux fois la même d'affilée n'apporte rien). Les 6 dernières suffisent. */
export function pushStep(steps, status) {
  const l = stepLabel(status); const list = steps || [];
  return !l || list[list.length - 1] === l ? list : [...list, l].slice(-6);
}

const short = (s, n = 46) => { const t = String(s || '').replace(/^⏱\s*/, '').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const day = (iso, today) => (iso === today ? 'aujourd’hui' : iso === addDays(today, 1) ? 'demain' : new Date(iso + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));

/** Quatre propositions tirées des données réelles, complétées par des idées générales. */
export function chatIdeas(data = {}, now = new Date()) {
  const today = localDate(now); const hm = now.toTimeString().slice(0, 5);
  const out = [];
  const next = (data.agenda || []).filter((e) => !e.planned && (e.date > today || (e.date === today && !e.allDay && (e.time || '') > hm)) && e.date <= addDays(today, 7))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0];
  if (next) out.push({ kind: 'agenda', title: `Préparer « ${short(next.title)} »`, sub: `${day(next.date, today)}${next.allDay || !next.time ? '' : ` à ${next.time}`}`,
    prompt: `Aide-moi à préparer « ${next.title} », prévu ${day(next.date, today)}${next.allDay || !next.time ? '' : ` à ${next.time}`}.` });
  const open = openTasks(data.tasks || []); const late = open.filter((t) => t.due && t.due < today);
  if (late.length) out.push({ kind: 'late', title: late.length > 1 ? `Trier mes ${late.length} tâches en retard` : `Rattraper « ${short(late[0].title)} »`, sub: late.length > 1 ? short(late.map((t) => t.title).join(', '), 60) : `prévue ${day(late[0].due, today)}`,
    prompt: late.length > 1 ? `J’ai ${late.length} tâches en retard. Aide-moi à les trier : quoi faire, reporter ou supprimer ?` : `Ma tâche « ${late[0].title} » est en retard. Aide-moi à la faire avancer.` });
  const first = open.find((t) => !late.includes(t));
  if (first) out.push({ kind: 'task', title: `Avancer sur « ${short(first.title)} »`, sub: first.due ? `pour ${day(first.due, today)}` : 'dans vos tâches', prompt: `Aide-moi à avancer sur ma tâche « ${first.title} » : par quoi commencer ?` });
  const goal = (data.goals || []).find((g) => g.status === 'actif');
  if (goal) { const p = goalProgress(goal, data.tasks || [], today); out.push({ kind: 'goal', title: `Point sur « ${short(goal.title)} »`, sub: p.total ? `${p.done} étape${p.done > 1 ? 's' : ''} sur ${p.total}` : 'objectif en cours', prompt: `Faisons le point sur mon objectif « ${goal.title} ». Où j’en suis et quelle est la prochaine petite action ?` }); }
  const more = [
    now.getHours() >= 18 ? { kind: 'day', title: 'Préparer ma journée de demain', sub: 'agenda et tâches', prompt: 'Aide-moi à préparer ma journée de demain, d’après mon agenda et mes tâches.' }
      : { kind: 'day', title: 'Organiser ma journée', sub: 'agenda et tâches', prompt: 'Aide-moi à organiser ma journée, d’après mon agenda et mes tâches.' },
    { kind: 'write', title: 'Écrire un message', sub: 'mail, courrier, réponse', prompt: 'Aide-moi à écrire un message : ' },
    { kind: 'learn', title: 'M’expliquer un sujet', sub: 'simplement, avec un exemple', prompt: 'Explique-moi simplement, avec un exemple : ' },
    { kind: 'idea', title: 'Une idée de repas pour ce soir', sub: 'simple et rapide', prompt: 'Propose-moi trois idées de repas simples et rapides pour ce soir.' },
  ];
  return [...out, ...more].slice(0, 4);
}
