// Calculs de calendrier (sans React, testables) : semaines, grille du mois, durées, chevauchements.
import { localDate } from './bridge.js';

const at = (iso) => new Date(iso + 'T12:00');
export const addDays = (iso, n) => { const d = at(iso); d.setDate(d.getDate() + n); return localDate(d); };

/** Lundi de la semaine contenant `iso`. */
export function weekStart(iso) {
  const d = at(iso);
  return addDays(iso, -((d.getDay() + 6) % 7));
}
export const weekDays = (iso) => { const s = weekStart(iso); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); };

/** 6 semaines × 7 jours couvrant le mois de `iso` (commence un lundi). */
export function monthGrid(iso) {
  const first = iso.slice(0, 8) + '01';
  const s = weekStart(first);
  return Array.from({ length: 42 }, (_, i) => addDays(s, i));
}

export function shiftMonth(iso, n) {
  const d = at(iso.slice(0, 8) + '01');
  d.setMonth(d.getMonth() + n);
  return localDate(d);
}

/** « 1h », « 1h30 », « 45 min », « 2 h 15 », « 90 » → minutes (60 par défaut). */
export function parseDur(dur) {
  const s = String(dur || '').toLowerCase().replace(/\s+/g, '');
  if (!s) return 60;
  const h = s.match(/(\d+(?:[.,]\d+)?)h(\d+)?/);
  if (h) return Math.round(parseFloat(h[1].replace(',', '.')) * 60) + (h[2] ? Number(h[2]) : 0);
  const m = s.match(/^(\d+)(?:min|mn|m)?$/);
  return m ? Number(m[1]) : 60;
}

export const toMin = (time) => { const [h, m] = String(time || '09:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const fromMin = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Types de rendez-vous : couleur dans `.k-<type>` (styles.css). « other » = couleur d'accent. */
export const EVENT_KINDS = { work: 'Travail', health: 'Santé', family: 'Famille', leisure: 'Loisirs', admin: 'Démarches', other: 'Autre' };
const KIND_RE = [
  ['health', /\b(medecins?|docteur|dr|dentiste|kine|ophtalmo\w*|dermato\w*|gyneco\w*|pediatre|osteo\w*|psy\w*|hopital|clinique|vaccins?|analyses?|prise de sang|irm|scanner|radio|ordonnance|pharmacie|veterinaire)\b/],
  ['family', /\b(anniversaires?|maman|papa|mamie|papi|papy|enfants?|bebe|creche|ecole|parents?|mariage|bapteme|noel|famille|nounou|baby-?sitter)\b/],
  ['admin', /\b(banque|impots?|mairie|prefecture|notaire|assurance|caf|cpam|avocat|controle technique|garage|garagiste|plombier|electricien|artisan|devis|livraison|agence|demenagement|syndic)\b/],
  ['leisure', /\b(sport|foot\w*|tennis|yoga|piscine|gym|muscu\w*|course a pied|running|rando\w*|velo|cinema|cine|concert|theatre|restau\w*|apero|soiree|diner|fete|match|musee|voyage|vacances|week-?end|train|avion|vol|hotel|jeux?)\b/],
  ['work', /\b(reunions?|meeting|visio|call|client|entretien|projet|equipe|point|bureau|formation|presentation|atelier|travail|demo|daily|sprint|conference|seminaire|collegues?)\b/],
];
/** Type d'un rendez-vous : choisi par l'utilisateur (`kind`), sinon deviné d'après le titre. */
export function eventKind(e) {
  if (EVENT_KINDS[e?.kind]) return e.kind;
  const t = String(e?.title || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return KIND_RE.find(([, re]) => re.test(t))?.[0] || 'other';
}
/** Rendez-vous terminé ? (`now` = { date, min }) */
export const isPastEvent = (e, now) => e.date < now.date || (e.date === now.date && !e.allDay && toMin(e.time) + Math.max(15, parseDur(e.dur)) <= now.min);

/**
 * Place les événements d'une journée en colonnes quand ils se chevauchent.
 * Renvoie [{ e, start, end, col, cols }] (minutes depuis minuit).
 */
export function layoutDay(events) {
  const items = events.map((e) => { const start = toMin(e.time); return { e, start, end: start + Math.max(15, parseDur(e.dur)) }; })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  let group = [];
  let groupEnd = -1;
  const flush = () => { const cols = Math.max(1, ...group.map((g) => g.col + 1)); group.forEach((g) => { g.cols = cols; }); group = []; };
  for (const it of items) {
    if (it.start >= groupEnd) { flush(); groupEnd = -1; }
    const used = group.filter((g) => g.end > it.start).map((g) => g.col);
    let col = 0;
    while (used.includes(col)) col++;
    const placed = { ...it, col };
    group.push(placed); out.push(placed);
    groupEnd = Math.max(groupEnd, it.end);
  }
  flush();
  return out;
}
