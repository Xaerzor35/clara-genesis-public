// HUD mains libres : frise de la journée, prochain rendez-vous, cartes selon le sujet, teinte et veille. Logique pure.
import { localDate } from './bridge.js';
import { addDays, parseDur } from './calendar.js';
import { openTasks, parseDay } from './remoteCommands.js';

const MIN = 60000;
const timed = (e) => e?.date && !e.allDay && /^\d{1,2}:\d{2}/.test(e.time || '');
const startOf = (e) => new Date(`${e.date}T${e.time.slice(0, 5).padStart(5, '0')}:00`).getTime();
const endOf = (e) => startOf(e) + Math.max(15, parseDur(e.dur)) * MIN;
const hm = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Frise de 8 h : 2 h passées, 6 h à venir. Positions en % de la largeur. Deux lignes au plus ; `more` = rendez-vous non affichés.
 *  `room` : place du titre, qui peut dépasser de son bloc jusqu'au rendez-vous suivant de la même ligne. `px` : largeur approximative de la frise. */
export function dayTimeline(agenda = [], reminders = [], now = new Date(), { before = 120, after = 360, px = 640 } = {}) {
  const t0 = now.getTime() - before * MIN; const t1 = now.getTime() + after * MIN;
  const pct = (t) => ((t - t0) / (t1 - t0)) * 100;
  const hours = [];
  const h = new Date(t0); h.setMinutes(0, 0, 0);
  for (let t = h.getTime(); t <= t1; t += 30 * MIN) if (t >= t0) { const d = new Date(t); hours.push({ x: pct(t), label: d.getMinutes() ? '' : `${d.getHours()} h`, major: !d.getMinutes() }); }
  const lanes = [0, 0]; const seen = [0, 0]; let more = 0; const events = [];
  for (const e of agenda.filter(timed).map((x) => ({ e: x, a: startOf(x), b: endOf(x) })).filter((x) => x.b > t0 && x.a < t1).sort((x, y) => x.a - y.a)) {
    const x = Math.max(0, pct(e.a));
    // D'abord une ligne où le titre précédent ne gêne pas, sinon une ligne libre à cette heure.
    let lane = lanes.findIndex((end, i) => end <= e.a && seen[i] <= x);
    if (lane < 0) lane = lanes.findIndex((end) => end <= e.a);
    if (lane < 0) { more++; continue; }
    lanes[lane] = e.b;
    seen[lane] = x + ((String(e.e.title || '').length * 6.4 + 16) / px) * 100;
    events.push({ id: e.e.id || `${e.e.date}${e.e.time}${e.e.title}`, title: e.e.title, time: hm(e.a), x, w: Math.min(100, pct(e.b)) - x, lane, state: e.b <= now.getTime() ? 'past' : e.a <= now.getTime() ? 'now' : 'next' });
  }
  for (const e of events) e.room = (events.find((n) => n.lane === e.lane && n.x > e.x)?.x ?? 100) - e.x;
  const marks = reminders.filter((r) => !r.fired).map((r) => ({ r, t: new Date(r.at).getTime() })).filter(({ t }) => t >= t0 && t <= t1).map(({ r, t }) => ({ id: r.id, title: r.title, time: hm(t), x: pct(t) }));
  return { now: pct(now.getTime()), hours, events, marks, more };
}

/** Rendez-vous en cours, sinon le prochain (7 jours au plus). */
export function nextEvent(agenda = [], now = new Date()) {
  const t = now.getTime();
  const list = agenda.filter(timed).map((e) => ({ e, a: startOf(e), b: endOf(e) })).filter((x) => x.b > t && x.a < t + 7 * 1440 * MIN).sort((x, y) => x.a - y.a);
  const n = list.find((x) => x.a > t) || list[0];
  if (!n) return null;
  const running = n.a <= t;
  return { title: n.e.title, place: n.e.place || n.e.location || '', date: n.e.date, time: hm(n.a), running, minutes: Math.ceil(((running ? n.b : n.a) - t) / MIN) };
}
export function countdown(min) {
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h${min % 60 ? ' ' + String(min % 60).padStart(2, '0') : ''}`;
  const d = Math.floor(min / 1440); return `${d} jour${d > 1 ? 's' : ''}`;
}
/** Accueil : la journée de 8 h à 22 h (élargie si un rendez-vous dépasse). Positions en %. */
export function dayBar(agenda = [], now = new Date()) {
  const today = localDate(now); const d0 = new Date(today + 'T00:00').getTime(); const t = now.getTime();
  const list = agenda.filter((e) => timed(e) && e.date === today).map((e) => ({ e, a: startOf(e), b: endOf(e) })).sort((x, y) => x.a - y.a);
  const hour = (x) => (x - d0) / (60 * MIN);
  const h0 = Math.max(0, Math.floor(Math.min(8, hour(t), ...list.map((x) => hour(x.a)))));
  const h1 = Math.min(24, Math.ceil(Math.max(22, hour(t), ...list.map((x) => hour(x.b)))));
  const pct = (x) => Math.max(0, Math.min(100, ((hour(x) - h0) / (h1 - h0)) * 100));
  return {
    now: pct(t),
    hours: Array.from({ length: 7 }, (_, i) => i * 4).filter((h) => h >= h0 && h <= h1).map((h) => ({ h, x: ((h - h0) / (h1 - h0)) * 100 })),
    events: list.map(({ e, a, b }) => ({ id: e.id || `${e.time}${e.title}`, title: e.title, time: hm(a), x: pct(a), w: pct(b) - pct(a), state: b <= t ? 'past' : a <= t ? 'now' : 'next' })),
  };
}
/** Accueil : la journée en une phrase. */
export function daySummary(agenda = [], tasks = [], now = new Date()) {
  const today = localDate(now); const s = (n) => (n > 1 ? 's' : '');
  const events = agenda.filter((e) => timed(e) && e.date === today && startOf(e) > now.getTime()).length;
  const due = openTasks(tasks).filter((x) => x.due && x.due <= today); const late = due.filter((x) => x.due < today).length;
  const todo = !due.length ? '' : late === due.length ? `${late} tâche${s(late)} en retard` : `${due.length} tâches à faire${late ? `, dont ${late} en retard` : ''}`.replace(/^1 tâches/, '1 tâche');
  const parts = [events ? `${events} rendez-vous à venir` : '', todo].filter(Boolean);
  return parts.length ? `Aujourd’hui : ${parts.join(' et ')}.` : 'Rien d’urgent aujourd’hui : la journée est à vous.';
}
export const todayTasks = (tasks, now = new Date(), n = 4) => {
  const today = localDate(now); const l = openTasks(tasks).filter((t) => t.due && t.due <= today);
  return { list: l.slice(0, n).map((t) => ({ id: t.id, title: t.title, late: t.due < today })), total: l.length };
};

const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'");
const TOPICS = {
  agenda: /\b(agenda|rendez-?vous|rdv|planning|reunions?|emploi du temps|(ma|la) (journee|semaine)|briefing|prevu)\b/,
  tasks: /\b(taches?|to-?do|a faire|briefing|ma journee)\b/,
  timer: /\b(rappels?|rappelle|minuteurs?|minuterie|timer|focus|pomodoro|concentration)\b/,
};
/** Cartes à afficher d'après la question. Leur contenu vient des données réelles, jamais du texte de l'IA. */
export function answerCards(question, data = {}, now = new Date()) {
  const q = plain(question); const today = localDate(now); const out = [];
  if (TOPICS.agenda.test(q)) {
    const day = parseDay(q, now); const week = !day && /semaine/.test(q);
    const from = day || today; const to = week ? addDays(today, 6) : from;
    const l = (data.agenda || []).filter((e) => e.date >= from && e.date <= to).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    const name = (d) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
    const t = now.getTime(); const soon = Math.min(...(data.agenda || []).filter(timed).map(startOf).filter((a) => a > t));
    const state = (e) => (!timed(e) ? '' : endOf(e) <= t ? 'past' : startOf(e) <= t ? 'now' : startOf(e) === soon ? 'next' : '');
    const skip = Math.max(0, Math.min(l.length - 6, l.filter((e) => state(e) === 'past').length - 1)); // liste longue : les rendez-vous passés laissent la place
    out.push({ kind: 'agenda', page: 'agenda', title: week ? 'Agenda, 7 jours' : from === today ? 'Agenda du jour' : `Agenda, ${new Date(from + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`,
      rows: l.slice(skip, skip + 6).map((e) => ({ state: state(e), lead: `${week ? name(e.date) + ' ' : ''}${e.allDay || !e.time ? 'journée' : e.time}`, text: e.title })), more: Math.max(0, l.length - 6), empty: 'Rien de prévu.' });
  }
  if (TOPICS.tasks.test(q)) {
    const l = openTasks(data.tasks);
    out.push({ kind: 'tasks', page: 'tasks', title: 'À faire', rows: l.slice(0, 6).map((t) => ({ lead: t.due ? (t.due < today ? 'en retard' : t.due === today ? 'aujourd’hui' : new Date(t.due + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })) : '', text: t.title, late: !!t.due && t.due < today })), more: Math.max(0, l.length - 6), empty: 'Aucune tâche à faire.' });
  }
  if (TOPICS.timer.test(q)) {
    const l = (data.reminders || []).filter((r) => !r.fired && new Date(r.at) > now).sort((a, b) => new Date(a.at) - new Date(b.at));
    out.push({ kind: 'timer', page: 'reminders', title: 'Rappels', focus: !!data.focus?.running, rows: l.slice(0, 4).map((r) => ({ lead: countdown(Math.ceil((new Date(r.at) - now) / MIN)), text: r.title })), more: Math.max(0, l.length - 4), empty: 'Aucun rappel à venir.' });
  }
  return out;
}

/** Teinte du fond selon l'heure. */
export const dayTint = (now = new Date()) => { const h = now.getHours(); return h >= 5 && h < 8 ? 'aube' : h >= 8 && h < 18 ? 'jour' : h >= 18 && h < 21 ? 'crepuscule' : 'nuit'; };

export const IDLE_MS = 2 * MIN;
/** Veille : 2 min sans parole, souris ni clavier, seulement quand CLARA attend. */
export const isIdle = (phase, last, t = Date.now(), error = '') => !error && (phase === 'listening' || phase === 'paused') && t - last >= IDLE_MS;

/** Rendez-vous des 12 prochaines heures (ou en cours) sur un cadran de 12 h : angle en degrés, 0 = midi ou minuit en haut. */
const dial = (t) => { const d = new Date(t); return ((d.getHours() % 12) * 60 + d.getMinutes()) / 2; };
export function dialEvents(agenda = [], now = new Date()) {
  const t = now.getTime();
  const list = agenda.filter(timed).map((e) => ({ e, a: startOf(e), b: endOf(e) })).filter((x) => x.b > t && x.a < t + 720 * MIN).sort((x, y) => x.a - y.a).slice(0, 12);
  return { now: dial(t), events: list.map(({ e, a }) => ({ id: e.id || `${e.date}${e.time}${e.title}`, title: e.title, time: hm(a), angle: dial(a), state: a <= t ? 'now' : a - t <= 10 * MIN ? 'soon' : 'next' })) };
}

/** Courbe des 5 dernières minutes : chemins SVG (ligne et aire). Un trou de plus de 15 s coupe la ligne au lieu d'inventer des valeurs. */
export function sparkPaths(hist, key, now, { max = 100, span = 5 * MIN, w = 100, h = 30 } = {}) {
  const pts = hist.filter((p) => p[key] != null && p.t >= now - span).map((p) => ({ t: p.t, x: ((p.t - now + span) / span) * w, y: h - Math.min(1, p[key] / (max || 1)) * h }));
  const runs = [];
  for (const p of pts) { const r = runs[runs.length - 1]; if (!r || p.t - r[r.length - 1].t > 15000) runs.push([p]); else r.push(p); }
  const path = (r) => r.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
  const ok = runs.filter((r) => r.length > 1);
  return { line: ok.map(path).join(''), area: ok.map((r) => `${path(r)}L${r[r.length - 1].x.toFixed(1)} ${h}L${r[0].x.toFixed(1)} ${h}Z`).join('') };
}

const rad = (d) => (d * Math.PI) / 180;
/** Jour (1) ou nuit (0) le long de l'image de la planète, d'ouest en est. Centre de l'image vers 10° E, environ 100° de longitude visibles. */
export function daylight(now = new Date(), { n = 9, lat = 48, lon = 10, span = 100 } = {}) {
  const day = (now - Date.UTC(now.getUTCFullYear(), 0, 0)) / 86400000;
  const dec = rad(-23.44 * Math.cos(rad((360 / 365) * (day + 10))));
  const utc = now.getUTCHours() + now.getUTCMinutes() / 60;
  return Array.from({ length: n }, (_, i) => {
    const H = rad(15 * (utc - 12) + lon + (i / (n - 1) - 0.5) * span);
    const sin = Math.sin(rad(lat)) * Math.sin(dec) + Math.cos(rad(lat)) * Math.cos(dec) * Math.cos(H);
    return Math.max(0, Math.min(1, (sin + 0.1) / 0.3));
  });
}

/** Code météo (OMM) → effet à l'écran. power : densité de la pluie ou de la neige. */
export function weatherKind(code) {
  const is = (...l) => l.includes(code);
  if (code == null) return null;
  if (code <= 1) return { kind: 'clear', label: 'dégagé', power: 0 };
  if (code <= 3) return { kind: 'cloud', label: code === 2 ? 'éclaircies' : 'couvert', power: 0 };
  if (is(45, 48)) return { kind: 'fog', label: 'brouillard', power: 0 };
  if (is(71, 73, 75, 77, 85, 86)) return { kind: 'snow', label: 'neige', power: is(75, 86) ? 1 : is(73) ? 0.7 : 0.4 };
  if (code >= 95) return { kind: 'rain', label: 'orage', power: 1 };
  if (code >= 51 && code <= 57) return { kind: 'rain', label: 'bruine', power: 0.3 };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { kind: 'rain', label: code >= 80 ? 'averses' : 'pluie', power: is(65, 67, 82) ? 1 : is(63, 81) ? 0.7 : 0.45 };
  return { kind: 'cloud', label: 'couvert', power: 0 };
}

/** Rappels : celui qui vient, et la journée de minuit à minuit (positions en %). Les repères trop proches passent sur une autre ligne. */
export function reminderDay(reminders = [], agenda = [], now = new Date(), { gap = 18 } = {}) {
  const today = localDate(now); const pct = (d) => ((d.getHours() * 60 + d.getMinutes()) / 1440) * 100;
  const next = reminders.filter((r) => !r.fired && new Date(r.at) > now).sort((a, b) => new Date(a.at) - new Date(b.at))[0] || null;
  const marks = [
    ...reminders.map((r) => ({ id: r.id, title: r.title, at: new Date(r.at), kind: 'reminder', past: !!r.fired || new Date(r.at) <= now })).filter((r) => localDate(r.at) === today),
    ...agenda.filter((e) => timed(e) && e.date === today).map((e) => ({ id: e.id || e.title, title: e.title, at: new Date(startOf(e)), kind: 'event', past: endOf(e) <= now.getTime() })),
  ].sort((a, b) => a.at - b.at);
  const lanes = [-99, -99, -99, -99]; let more = 0; const out = [];
  for (const m of marks) {
    const x = pct(m.at); const end = x > 100 - gap; // près de minuit, l'étiquette s'écrit vers la gauche
    const lane = lanes.findIndex((busy) => (end ? x - gap : x) >= busy);
    if (lane < 0) { more++; continue; }
    lanes[lane] = end ? x : x + gap; out.push({ ...m, at: undefined, x, end, lane, time: hm(m.at) });
  }
  return { next, now: pct(now), marks: out, more };
}

/** Phrases proposées quand le HUD attend : 4 au plus, d'après les données réelles. `brief` : lance le briefing. */
export function hudSuggestions(data = {}, now = new Date()) {
  const today = localDate(now); const tomorrow = addDays(today, 1);
  const open = openTasks(data.tasks); const late = open.filter((t) => t.due && t.due < today).length;
  const has = (d) => (data.agenda || []).some((e) => e.date === d);
  return [
    { text: 'Mon briefing', brief: true },
    late ? { text: late > 1 ? `Que faire de mes ${late} tâches en retard ?` : 'Que faire de ma tâche en retard ?' } : open.length ? { text: 'Par quelle tâche commencer ?' } : { text: 'Aide-moi à organiser ma semaine' },
    has(today) && now.getHours() < 18 ? { text: 'Quels sont mes rendez-vous aujourd’hui ?' } : { text: has(tomorrow) ? 'Mes rendez-vous demain ?' : 'Ma semaine en bref' },
    { text: now.getHours() >= 19 ? 'Comment bien finir ma journée ?' : 'Propose-moi une pause de 5 minutes' },
  ];
}

/**
 * Motif « Circuit » du sol du HUD : pistes de circuit imprimé qui montent du bas, coudées à 45°, avec une pastille au bout.
 * Toujours le même dessin pour une même graine (pas de saut entre deux ouvertures). `hot` = piste orange, sinon couleur de la phase.
 */
export function circuitTraces({ seed = 11, n = 46, w = 1440, h = 340, step = 12 } = {}) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const traces = [];
  for (let k = 0; k < n; k++) {
    let x = Math.round((rnd() * w) / step) * step; let y = h;
    const hot = rnd() < 0.22; const alpha = +(0.4 + rnd() * 0.45).toFixed(2); const thick = rnd() < 0.3;
    let d = `M${x} ${y}`; const steps = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < steps; i++) {
      y -= 30 + rnd() * 90; d += ` V${Math.round(y)}`;
      if (i < steps - 1) { const dx = (rnd() < 0.5 ? -1 : 1) * (20 + rnd() * 50); x += dx; y -= Math.abs(dx); d += ` L${Math.round(x)} ${Math.round(y)}`; }
    }
    const halo = rnd() < 0.3;
    if (y < 30 || x < 0 || x > w) continue; // piste qui sortirait du sol
    traces.push({ d, x: Math.round(x), y: Math.round(y), hot, alpha, thick, halo });
  }
  return traces;
}
