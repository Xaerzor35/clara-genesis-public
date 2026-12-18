// Énergie de la maison : relevés de compteurs, appareils, capteurs Home Assistant, pics anormaux. Logique pure.
import { localDate } from './bridge.js';

export const EMPTY_ENERGY = { price: 0.2, meters: [], devices: [], sensors: {} };
export const METERS = { electricite: { label: 'Électricité', unit: 'kWh' }, gaz: { label: 'Gaz', unit: 'kWh' }, eau: { label: 'Eau', unit: 'm³' } };
const days = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000);
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Périodes entre deux relevés : consommation par jour. Un relevé plus bas (compteur changé) ouvre une nouvelle série. */
export function periods(readings = []) {
  const r = [...readings].filter((x) => x.date && Number.isFinite(Number(x.value))).sort((a, b) => a.date.localeCompare(b.date));
  const out = [];
  for (let i = 1; i < r.length; i++) {
    const n = days(r[i - 1].date, r[i].date); const used = Number(r[i].value) - Number(r[i - 1].value);
    if (n > 0 && used >= 0) out.push({ from: r[i - 1].date, to: r[i].date, days: n, used: round(used), perDay: round(used / n, 3) });
  }
  return out;
}
/** Dernière période nettement au-dessus de l'habitude (moyenne pondérée des précédentes). */
export function meterAnomaly(meter, factor = 1.4) {
  const p = periods(meter.readings);
  if (p.length < 3) return null;
  const last = p[p.length - 1]; const prev = p.slice(-7, -1);
  const usual = prev.reduce((t, x) => t + x.used, 0) / prev.reduce((t, x) => t + x.days, 0);
  return usual > 0 && last.perDay > usual * factor ? { last: last.perDay, usual: round(usual, 2), pct: Math.round((last.perDay / usual - 1) * 100) } : null;
}
export function meterSummary(meter) {
  const p = periods(meter.readings);
  if (!p.length) return null;
  const d = p.reduce((t, x) => t + x.days, 0); const perDay = p.reduce((t, x) => t + x.used, 0) / d;
  return { perDay: round(perDay), perYear: Math.round(perDay * 365), cost: round(perDay * 365 * (Number(meter.price) || 0)), days: d };
}
/** Appareil : puissance (W) × heures par jour → kWh et coût par an. */
export function deviceCost(d, price) {
  const kwh = (Number(d.watts) || 0) * (Number(d.hours) || 0) * (d.daysPerWeek || 7) / 7 * 365 / 1000;
  return { kwh: Math.round(kwh), cost: round(kwh * (Number(price) || 0)) };
}

/* ---- Capteurs Home Assistant (compteurs d'énergie cumulés) ---- */
/** Ajoute le relevé du jour (le plus récent l'emporte) ; 400 jours gardés. list : [{ id, name, kwh }]. */
export function snapshot(sensors = {}, list = [], day = localDate()) {
  const out = { ...sensors };
  for (const s of list) {
    if (!Number.isFinite(s.kwh)) continue;
    const cur = out[s.id] || { name: s.name, days: [] };
    out[s.id] = { name: s.name, days: [...cur.days.filter((d) => d[0] !== day), [day, round(s.kwh, 3)]].sort((a, b) => a[0].localeCompare(b[0])).slice(-400) };
  }
  return out;
}
/** kWh consommés entre deux relevés, par jour (compteur remis à zéro : on repart de sa nouvelle valeur). */
export function dailyUse(s) {
  const out = [];
  for (let i = 1; i < (s?.days || []).length; i++) {
    const [d0, v0] = s.days[i - 1]; const [d1, v1] = s.days[i]; const n = days(d0, d1);
    if (n > 0) out.push({ day: d1, kwh: round((v1 >= v0 ? v1 - v0 : v1) / n, 3) });
  }
  return out;
}
export function sensorRanking(sensors = {}, price = 0, last = 30) {
  return Object.entries(sensors).map(([id, s]) => {
    const u = dailyUse(s).slice(-last); const avg = u.length ? u.reduce((t, x) => t + x.kwh, 0) / u.length : 0;
    return { id, name: s.name, perDay: round(avg), costYear: round(avg * 365 * price), days: u.length, use: u };
  }).sort((a, b) => b.perDay - a.perDay);
}
/** Pic : dernier jour > moyenne + 2 écarts-types, au moins 1,5 fois l'habitude et +0,3 kWh (7 jours d'historique au moins). */
export function spikes(sensors = {}) {
  const out = [];
  for (const [id, s] of Object.entries(sensors)) {
    const u = dailyUse(s); if (u.length < 8) continue;
    const last = u[u.length - 1]; const prev = u.slice(-31, -1).map((x) => x.kwh);
    const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
    const sd = Math.sqrt(prev.reduce((t, x) => t + (x - avg) ** 2, 0) / prev.length);
    if (last.kwh > avg + 2 * sd && last.kwh > avg * 1.5 && last.kwh - avg > 0.3) out.push({ id, name: s.name, day: last.day, kwh: last.kwh, usual: round(avg) });
  }
  return out;
}
