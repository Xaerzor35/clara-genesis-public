// Lecteur iCalendar (.ics) minimal : événements simples et récurrences courantes
// (DAILY / WEEKLY / MONTHLY / YEARLY avec INTERVAL, COUNT, UNTIL, BYDAY hebdomadaire).
import { localDate } from './bridge.js';

const DAY = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 0 };

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

function parseDate(value, params = '') {
  const v = value.trim();
  if (/^\d{8}$/.test(v) || /VALUE=DATE(?!-)/.test(params)) {
    return { date: new Date(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8)), allDay: true };
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  // Heures UTC (Z) converties en heure locale ; heures avec TZID traitées comme locales.
  const date = z ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)) : new Date(+y, +mo - 1, +d, +h, +mi, +s);
  return { date, allDay: false };
}

const unescape = (s) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

export function parseICS(text) {
  const events = [];
  let cur = null;
  for (const line of unfold(text).split('\n')) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur?.start) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const [key, ...paramParts] = line.slice(0, i).split(';');
    const params = paramParts.join(';');
    const value = line.slice(i + 1);
    if (key === 'SUMMARY') cur.title = unescape(value);
    else if (key === 'DTSTART') cur.start = parseDate(value, params);
    else if (key === 'DTEND') cur.end = parseDate(value, params);
    else if (key === 'RRULE') cur.rrule = Object.fromEntries(value.split(';').map((p) => p.split('=')));
    else if (key === 'UID') cur.uid = value;
    else if (key === 'STATUS') cur.status = value;
    else if (key === 'EXDATE') (cur.exdates ||= []).push(...value.split(',').map((v) => parseDate(v, params)?.date?.getTime()));
  }
  return events.filter((e) => e.status !== 'CANCELLED');
}

function duration(e) {
  if (!e.end || e.start.allDay) return '';
  const min = Math.round((e.end.date - e.start.date) / 60000);
  if (min <= 0) return '';
  return min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : `${min} min`;
}

/**
 * Événements CLARA → fichier iCalendar (.ics), à ouvrir dans Outlook / Calendrier Windows
 * ou à importer dans Google Agenda.
 */
export function toICS(events, calName = 'CLARA Genesis') {
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const minutes = (dur) => {
    const h = String(dur || '').match(/(\d+)\s*h\s*(\d+)?/i);
    if (h) return Number(h[1]) * 60 + Number(h[2] || 0);
    const m = String(dur || '').match(/(\d+)\s*min/i);
    return m ? Number(m[1]) : 60;
  };
  const fmt = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CLARA Genesis//FR', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(calName)}`];
  for (const e of events) {
    const start = new Date(`${e.date}T${e.allDay ? '00:00' : e.time || '09:00'}`);
    lines.push('BEGIN:VEVENT', `UID:${e.id || Math.random().toString(36).slice(2)}@clara-genesis`, `DTSTAMP:${stamp}`);
    if (e.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${e.date.replace(/-/g, '')}`);
    } else {
      lines.push(`DTSTART:${fmt(start)}`, `DTEND:${fmt(new Date(start.getTime() + minutes(e.dur) * 60000))}`);
    }
    lines.push(`SUMMARY:${esc(e.title)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/** Développe les événements sur une fenêtre [aujourd'hui - 7 j ; aujourd'hui + daysAhead]. */
export function expandEvents(events, { daysAhead = 90, source, sourceId }) {
  const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - 7);
  const to = new Date(from); to.setDate(to.getDate() + daysAhead + 7);
  const out = [];
  const push = (e, d) => {
    if (d < from || d > to || e.exdates?.includes(d.getTime())) return;
    out.push({
      id: `cal:${sourceId}:${e.uid || e.title}:${d.getTime()}`,
      date: localDate(d),
      time: e.start.allDay ? '00:00' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      allDay: e.start.allDay,
      title: e.title || '(sans titre)',
      dur: e.start.allDay ? 'journée' : duration(e),
      source, sourceId, readOnly: true,
    });
  };
  for (const e of events) {
    const s = e.start.date;
    if (!e.rrule) { push(e, s); continue; }
    const freq = e.rrule.FREQ;
    const interval = Number(e.rrule.INTERVAL || 1);
    const count = e.rrule.COUNT ? Number(e.rrule.COUNT) : Infinity;
    const until = e.rrule.UNTIL ? parseDate(e.rrule.UNTIL)?.date : null;
    const byday = freq === 'WEEKLY' && e.rrule.BYDAY ? e.rrule.BYDAY.split(',').map((d) => DAY[d.slice(-2)]) : null;
    let n = 0;
    const d = new Date(s);
    for (let guard = 0; guard < 2000 && n < count; guard++) {
      if (until && d > until) break;
      if (d > to) break;
      if (byday) {
        // Parcourt chaque jour de la semaine en cours
        const weekStart = new Date(d); weekStart.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        for (let k = 0; k < 7 && n < count; k++) {
          const day = new Date(weekStart); day.setDate(weekStart.getDate() + k);
          day.setHours(s.getHours(), s.getMinutes(), 0, 0);
          if (day < s || !byday.includes(day.getDay())) continue;
          if (until && day > until) break;
          n++; push(e, day);
        }
        d.setDate(d.getDate() + 7 * interval);
        continue;
      }
      n++; push(e, new Date(d));
      if (freq === 'DAILY') d.setDate(d.getDate() + interval);
      else if (freq === 'WEEKLY') d.setDate(d.getDate() + 7 * interval);
      else if (freq === 'MONTHLY') d.setMonth(d.getMonth() + interval);
      else if (freq === 'YEARLY') d.setFullYear(d.getFullYear() + interval);
      else break;
    }
  }
  return out;
}
