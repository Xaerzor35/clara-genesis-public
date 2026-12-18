// Comparaison des 7 derniers jours avec les 7 précédents (tableau de bord). Logique pure.
import { localDate } from './bridge.js';

/** 7 jours finissant aujourd'hui, chacun avec le même jour de la semaine d'avant. */
export function weekDays(now = new Date()) {
  const at = (n) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };
  return Array.from({ length: 7 }, (_, i) => {
    const d = at(6 - i); const p = at(13 - i);
    const full = (x) => x.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
    return { key: localDate(d), prevKey: localDate(p), label: d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''), full: full(d), prevFull: full(p) };
  });
}
/** `valueOf(jour)` → nombre, ou null si rien n'a été noté. */
export function compareWeeks(days, valueOf) {
  const points = days.map((d) => ({ ...d, value: valueOf(d.key), prev: valueOf(d.prevKey) }));
  const sum = (k) => points.reduce((s, p) => s + (p[k] || 0), 0);
  return { points, total: sum('value'), prevTotal: sum('prev') };
}
/** Phrase d'écart, sans jugement. Vide s'il n'y a rien à comparer. */
export function trendText({ total, prevTotal }) {
  if (!prevTotal) return '';
  const d = total - prevTotal;
  return d === 0 ? 'autant que les 7 jours d’avant' : `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} de ${d > 0 ? 'plus' : 'moins'} que les 7 jours d’avant`;
}
