// Dates et heures en français, calculées par le programme et non par le modèle (pur, testable).
import { localDate, localIso } from './bridge.js';
import { addDays, parseDur, toMin, fromMin } from './calendar.js';

const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'").trim();
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const NUMS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, dix: 10, quinze: 15 };
const at = (iso) => new Date(iso + 'T12:00');
const p2 = (n) => String(n).padStart(2, '0');

/** Date réelle AAAA-MM-JJ, ou null (30 février, mois 13…). */
const make = (y, m, d) => { const iso = `${y}-${p2(m)}-${p2(d)}`; const x = at(iso); return !isNaN(x) && x.getDate() === Number(d) && x.getMonth() + 1 === Number(m) ? iso : null; };

/** Ajoute des mois sans déborder : 31 janvier + 1 mois = 28 (ou 29) février. */
export function addMonths(iso, n) {
  const d = at(iso); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return localDate(d);
}

/** Comprend « 2026-12-11 », « 11/12 », « vendredi », « après-demain », « dans 3 semaines », « 11 décembre ». Renvoie AAAA-MM-JJ ou null. */
export function parseDay(text, today = localDate()) {
  const s = plain(text);
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return make(m[1], m[2], m[3]);
  m = /\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}|\d{2}))?\b/.exec(s);
  if (m) {
    const y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : Number(today.slice(0, 4));
    const iso = make(y, m[2], m[1]);
    return iso && !m[3] && iso < today ? make(y + 1, m[2], m[1]) : iso;
  }
  m = new RegExp(`\\b(\\d{1,2})(?:er)? (${MONTHS.join('|')})(?: (\\d{4}))?`).exec(s);
  if (m) {
    const y = Number(m[3] || today.slice(0, 4)); const mo = MONTHS.indexOf(m[2]) + 1;
    const iso = make(y, mo, m[1]);
    return iso && !m[3] && iso < today ? make(y + 1, mo, m[1]) : iso;
  }
  if (/apres-?\s?demain/.test(s)) return addDays(today, 2);
  if (/\bdemain\b/.test(s)) return addDays(today, 1);
  if (/aujourd'?hui|ce (soir|matin|midi)|cet apres-midi|maintenant/.test(s)) return today;
  m = new RegExp(`(?:dans|\\+)\\s*(\\d+|${Object.keys(NUMS).join('|')})\\s*(jour|semaine|mois|an)`).exec(s);
  if (m) {
    const n = NUMS[m[1]] || Number(m[1]);
    return m[2] === 'mois' ? addMonths(today, n) : m[2] === 'an' ? addMonths(today, 12 * n) : addDays(today, n * (m[2] === 'semaine' ? 7 : 1));
  }
  const i = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(s));
  if (i >= 0) return addDays(today, ((i - at(today).getDay() + 7) % 7) || 7);
  return null;
}

/** « 15h », « 15 h 30 », « 9:05 », « midi » → HH:MM, sinon null. */
export function parseTime(text) {
  const s = plain(text);
  if (/\bminuit\b/.test(s)) return '00:00';
  if (/\bmidi\b(?!\s*\d)/.test(s) && !/apres-midi/.test(s)) return '12:00';
  const m = /(?:^|[^\d-])(\d{1,2})\s*(?:h(?:eures?)?|:)\s*(\d{2})?/.exec(' ' + s);
  if (!m || Number(m[1]) > 23 || Number(m[2] || 0) > 59) return null;
  return `${p2(m[1])}:${m[2] || '00'}`;
}

/** Différence en jours entre deux dates. */
export const dayDiff = (a, b) => Math.round((at(b) - at(a)) / 864e5);

/** « vendredi 11 décembre 2026 (dans 4 jours) » */
export function describeDay(iso, today = localDate()) {
  const n = dayDiff(today, iso);
  const rel = n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n === 2 ? 'après-demain' : n === -1 ? 'hier' : n > 0 ? `dans ${n} jours` : `il y a ${-n} jours`;
  return `${at(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} (${rel})`;
}

/** Jour de semaine cité par l'utilisateur et différent de la date choisie ? Renvoie un message d'erreur pour le modèle, ou null. */
export function weekdayClash(userText, iso) {
  const s = plain(userText);
  const said = DAYS.filter((d) => new RegExp(`\\b${d}\\b`).test(s));
  // Une autre indication de date (« demain », « le 12 », « dans 3 jours ») : le jour cité peut désigner autre chose
  if (said.length !== 1 || !iso || /\b(demain|aujourd|ce soir|veille|avant|apres|dans (\d+|un|une|deux|trois|quatre|dix|quinze) (jour|semaine|mois)|semaine prochaine|\d{1,2}(er)? (janv|fevr|mars|avr|mai|juin|juil|aout|sept|octo|nove|dece)|\d{1,2}\/\d{1,2})/.test(s)) return null;
  const is = DAYS[at(iso).getDay()];
  return is === said[0] ? null : `Erreur : le ${iso} est un ${is}, mais l’utilisateur a dit « ${said[0]} ». Le prochain ${said[0]} est le ${parseDay(said[0])}. Recommence avec la bonne date.`;
}

/** Les prochains jours, pour que le modèle n'ait pas à les calculer. */
export const dayMarks = (today = localDate(), n = 14) => Array.from({ length: n }, (_, i) => { const d = addDays(today, i); return `${at(d).toLocaleDateString('fr-FR', { weekday: 'long' })}${i === 0 ? ' (aujourd’hui)' : i === 1 ? ' (demain)' : i === 2 ? ' (après-demain)' : ''} = ${d}`; }).join(', ');

/** Rendez-vous lisible sans calcul : jour nommé, heure de début et de fin. */
export function eventLine(e, today = localDate()) {
  const end = e.allDay || !e.time ? '' : fromMin(Math.min(1439, toMin(e.time) + Math.max(15, parseDur(e.dur))));
  return `${describeDay(e.date, today)} ${end ? `de ${e.time} à ${end}` : 'toute la journée'} : ${e.title}${e.source ? ` (${e.source})` : ''}`;
}

/** Rendez-vous qui gênent un créneau. */
export function clashes(events, date, time, minutes = 60) {
  const a = toMin(time); const b = a + minutes;
  return (events || []).filter((e) => e.date === date && !e.allDay && e.time && toMin(e.time) < b && toMin(e.time) + Math.max(15, parseDur(e.dur)) > a);
}

/** Créneaux libres d'une journée (8 h à 20 h), d'au moins `minutes`. */
export function freeSlots(events, date, minutes = 60, from = 480, to = 1200) {
  const busy = (events || []).filter((e) => e.date === date && !e.allDay && e.time).map((e) => [toMin(e.time), toMin(e.time) + Math.max(15, parseDur(e.dur))]).sort((a, b) => a[0] - b[0]);
  const out = []; let cur = from;
  for (const [a, b] of [...busy, [to, to]]) { if (Math.min(a, to) - cur >= minutes) out.push(`${fromMin(cur)}-${fromMin(Math.min(a, to))}`); cur = Math.max(cur, b); }
  return out;
}

/** Calcul de dates : départ + durée, ou écart entre deux dates. */
export function dateMath({ depart, ajouter, unite = 'jours', jusqu_a: until }, now = new Date()) {
  const today = localDate(now);
  const start = parseDay(depart, today) || (depart ? null : today);
  if (!start) return { error: 'Date de départ non comprise : utilise AAAA-MM-JJ.' };
  if (until) {
    const end = parseDay(until, today);
    if (!end) return { error: 'Date de fin non comprise : utilise AAAA-MM-JJ.' };
    const n = dayDiff(start, end); const w = Math.abs(n);
    return { text: `Du ${describeDay(start, today)} au ${describeDay(end, today)} : ${n} jours${w >= 7 ? ` (${Math.floor(w / 7)} semaines et ${w % 7} jours)` : ''}.` };
  }
  const n = Number(ajouter) || 0;
  if (/^(minute|heure)/.test(unite)) {
    const t = parseTime(depart); const base = t ? new Date(`${start}T${t}`) : start === today ? now : at(start);
    const d = new Date(base.getTime() + n * (unite.startsWith('heure') ? 36e5 : 6e4));
    return { date: localDate(d), text: `${describeDay(localDate(d), today)} à ${localIso(d).slice(11, 16)}.` };
  }
  const date = /^mois/.test(unite) ? addMonths(start, n) : /^an/.test(unite) ? addMonths(start, 12 * n) : addDays(start, n * (/^semaine/.test(unite) ? 7 : 1));
  return { date, text: `${describeDay(date, today)}, soit ${date}.` };
}
