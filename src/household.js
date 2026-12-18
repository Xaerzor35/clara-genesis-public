// Maison : médicaments et vaccins, inventaire, voiture, plantes. Logique pure, testée.
// Une seule clé personnelle `household` : { meds, doses, vaccines, items, cars, plants }.

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const addDays = (isoDay, n) => { const d = new Date(isoDay + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000);
export const EMPTY_HOUSEHOLD = { meds: [], doses: {}, vaccines: [], items: [], cars: [], plants: [] };

/* ---------- Médicaments ---------- */

/** Le traitement est-il en cours ce jour-là ? */
export const medActive = (m, day) => !m.paused && (!m.start || m.start <= day) && (!m.end || m.end >= day);
export const doseKey = (medId, day, time) => `${medId}@${day}@${time}`;

/** Prises de la journée : [{ med, time, key, status: 'pris'|'sauté'|'à prendre'|'en retard' }]. */
export function dosesOfDay(meds = [], doses = {}, now = new Date()) {
  const day = iso(now); const cur = now.getHours() * 60 + now.getMinutes();
  const out = [];
  for (const m of meds) {
    if (!medActive(m, day)) continue;
    for (const time of [...(m.times || [])].sort()) {
      const key = doseKey(m.id, day, time);
      const d = doses[key];
      out.push({ med: m, time, key, status: d ? (d.taken ? 'pris' : 'sauté') : cur > toMin(time) + 60 ? 'en retard' : 'à prendre' });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** Prises à rappeler maintenant (heure atteinte depuis moins de 2 h, ni notée ni déjà rappelée). */
export function dosesToRemind(meds, doses, now = new Date(), reminded = {}) {
  const cur = now.getHours() * 60 + now.getMinutes();
  return dosesOfDay(meds, doses, now).filter((d) => !doses[d.key] && !reminded[d.key] && cur >= toMin(d.time) && cur - toMin(d.time) < 120);
}

/** Note une prise (prise ou sautée) ; le stock baisse seulement si elle est prise. Renvoie { meds, doses }. */
export function recordDose(h, key, taken, at = Date.now()) {
  const medId = key.split('@')[0];
  const prev = h.doses[key];
  const delta = (taken ? 1 : 0) - (prev?.taken ? 1 : 0);
  const meds = h.meds.map((m) => (m.id === medId && m.stock != null && delta ? { ...m, stock: Math.max(0, m.stock - delta * (m.perDose || 1)) } : m));
  return { ...h, meds, doses: { ...h.doses, [key]: { taken, at } } };
}

/** Jours de traitement restants avec le stock actuel (null si stock non suivi). */
export function daysLeft(m) {
  if (m.stock == null) return null;
  const perDay = (m.perDose || 1) * Math.max(1, (m.times || []).length);
  return Math.floor(m.stock / perDay);
}
export const stockAlerts = (meds = [], within = 7, day = iso(new Date())) => meds.filter((m) => medActive(m, day) && daysLeft(m) != null && daysLeft(m) <= within);

/** Observance sur N jours (0-100) : prises notées « pris » / prises prévues passées. */
export function adherence(meds = [], doses = {}, now = new Date(), days = 7) {
  let planned = 0; let taken = 0;
  for (let i = 1; i <= days; i++) {
    const d = new Date(now); d.setDate(d.getDate() - i); const day = iso(d);
    for (const m of meds) if (medActive(m, day)) for (const t of m.times || []) { planned++; if (doses[doseKey(m.id, day, t)]?.taken) taken++; }
  }
  return planned ? Math.round((taken / planned) * 100) : null;
}

/** Vaccins et rappels à faire dans les `within` jours (ou en retard). */
export const vaccinesDue = (vaccines = [], now = new Date(), within = 60) => {
  const lim = addDays(iso(now), within);
  return vaccines.filter((v) => v.next && v.next <= lim).sort((a, b) => a.next.localeCompare(b.next));
};

/* ---------- Inventaire ---------- */

export const ITEM_PROMPT = 'Identifie l’objet principal de cette photo pour un inventaire d’assurance habitation. Réponds UNIQUEMENT en JSON : '
  + '{"nom": "nom court et précis", "categorie": "électroménager|high-tech|mobilier|bijoux|vêtements|sport|outillage|décoration|autre", "marque": "ou vide", "valeur_estimee": nombre en euros neuf ou null}';

export function parseItem(j) {
  if (!j || !String(j.nom || '').trim()) return null;
  const v = Number(String(j.valeur_estimee ?? '').replace(',', '.'));
  return { name: String(j.nom).trim().slice(0, 80), category: String(j.categorie || 'autre').slice(0, 30), brand: String(j.marque || '').slice(0, 40), value: Number.isFinite(v) && v > 0 ? Math.round(v) : null };
}
export const inventoryTotal = (items = []) => items.reduce((t, i) => t + (Number(i.value) || 0), 0);
export function byRoom(items = []) {
  const g = {};
  for (const i of items) (g[i.room || 'Sans pièce'] ||= []).push(i);
  return Object.entries(g).map(([room, list]) => ({ room, list, total: inventoryTotal(list) })).sort((a, b) => b.total - a.total);
}
export const warrantiesEnding = (items = [], now = new Date(), within = 60) => {
  const today = iso(now); const lim = addDays(today, within);
  return items.filter((i) => i.warrantyUntil && i.warrantyUntil >= today && i.warrantyUntil <= lim);
};
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
/** Inventaire au format CSV (Excel, assureur). */
export const inventoryCsv = (items = []) => ['Pièce;Objet;Catégorie;Marque;N° de série;Date d’achat;Valeur (€);Garantie jusqu’au']
  .concat(items.map((i) => [i.room, i.name, i.category, i.brand, i.serial, i.bought, i.value, i.warrantyUntil].map(csvCell).join(';'))).join('\r\n');

/* ---------- Voiture ---------- */

/** Consommation moyenne (L/100 km) à partir des pleins complets successifs. */
export function consumption(car) {
  const fills = (car.entries || []).filter((e) => e.kind === 'plein' && e.km && e.liters).sort((a, b) => a.km - b.km);
  if (fills.length < 2) return null;
  const km = fills[fills.length - 1].km - fills[0].km;
  const liters = fills.slice(1).reduce((t, e) => t + Number(e.liters), 0);
  return km > 0 ? Math.round((liters / km) * 1000) / 10 : null;
}
/** Dépenses par type sur les 12 derniers mois. */
export function carCosts(car, now = new Date()) {
  const since = iso(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()));
  const out = { plein: 0, entretien: 0, reparation: 0, autre: 0 };
  for (const e of car.entries || []) if (e.date >= since) out[out[e.kind] != null ? e.kind : 'autre'] += Number(e.cost) || 0;
  out.total = Math.round(Object.values(out).reduce((a, b) => a + b, 0) * 100) / 100;
  return out;
}
export const lastKm = (car) => Math.max(Number(car.km) || 0, ...(car.entries || []).map((e) => Number(e.km) || 0));
/** Échéances proches : contrôle technique, assurance, vidange (date ou kilométrage). */
export function carDue(car, now = new Date(), within = 30) {
  const today = iso(now); const lim = addDays(today, within); const out = [];
  const d = car.deadlines || {};
  for (const [k, label] of [['ct', 'Contrôle technique'], ['insurance', 'Assurance'], ['service', 'Entretien']]) {
    if (d[k] && d[k] <= lim) out.push({ kind: k, label, date: d[k], late: d[k] < today });
  }
  if (d.serviceKm && lastKm(car) >= d.serviceKm - 1000) out.push({ kind: 'serviceKm', label: `Vidange / entretien à ${d.serviceKm.toLocaleString('fr-FR')} km`, km: d.serviceKm, late: lastKm(car) >= d.serviceKm });
  return out;
}

/* ---------- Plantes ---------- */

export const PLANT_PROMPT = 'Identifie la plante de cette photo. Réponds UNIQUEMENT en JSON : {"nom_commun": "...", "espece": "nom latin", "arrosage_jours_ete": nombre, "arrosage_jours_hiver": nombre, "lumiere": "courte phrase", "conseils": "2 phrases d’entretien"}';
export function parsePlant(j) {
  if (!j || !String(j.nom_commun || j.espece || '').trim()) return null;
  const n = (v, d) => { const x = Math.round(Number(v)); return x >= 1 && x <= 60 ? x : d; };
  return { name: String(j.nom_commun || j.espece).trim().slice(0, 60), species: String(j.espece || '').slice(0, 60), summer: n(j.arrosage_jours_ete, 4), winter: n(j.arrosage_jours_hiver, 8), light: String(j.lumiere || '').slice(0, 120), care: String(j.conseils || '').slice(0, 400) };
}
/** Fréquence d'arrosage selon la saison (avril–septembre = été). */
export const waterEvery = (p, month) => (month >= 3 && month <= 8 ? p.summer : p.winter) || p.every || 7;
export function nextWatering(p, now = new Date()) {
  if (!p.lastWatered) return iso(now);
  return addDays(p.lastWatered, waterEvery(p, now.getMonth()));
}
export const plantsToWater = (plants = [], now = new Date()) => plants.filter((p) => nextWatering(p, now) <= iso(now))
  .map((p) => ({ ...p, late: p.lastWatered ? Math.max(0, daysBetween(nextWatering(p, now), iso(now))) : 0 }));
