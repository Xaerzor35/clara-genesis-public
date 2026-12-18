// Dépenses récurrentes : repérées dans les opérations du budget et rapprochées des abonnements trouvés dans les mails.
// Logique pure, testée.

/** Libellé bancaire réduit à l'essentiel (sans dates, numéros, références). */
export function normLabel(label) {
  return String(label || '').toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\b(prlv|prelevement|sepa|cb|carte|paiement|achat|du|le|de|ref|facture|echeance|x{2,}\d*)\b/g, ' ')
    .replace(/[\d/.:*#-]+/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 40);
}

/**
 * Dépenses qui reviennent : même libellé réduit, au moins `minMonths` mois différents, montants proches (±15 %).
 * Renvoie [{ key, label, amount, months, last, category }] trié par montant décroissant.
 */
export function detectRecurring(transactions = [], { minMonths = 2 } = {}) {
  const groups = {};
  for (const t of transactions) {
    if (!(t.amount < 0)) continue;
    const key = normLabel(t.label);
    if (key.length < 3) continue;
    (groups[key] ||= []).push(t);
  }
  const out = [];
  for (const [key, list] of Object.entries(groups)) {
    const months = [...new Set(list.map((t) => t.date.slice(0, 7)))].sort();
    if (months.length < minMonths) continue;
    const amounts = list.map((t) => -t.amount).sort((a, b) => a - b);
    const med = amounts[Math.floor(amounts.length / 2)];
    if (amounts.some((a) => Math.abs(a - med) > med * 0.15 + 0.01)) continue;
    const lastTx = list.reduce((a, b) => (a.date > b.date ? a : b));
    out.push({ key, label: lastTx.label, amount: Math.round(med * 100) / 100, months: months.length, last: lastTx.date, category: lastTx.category });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

/** Un abonnement des mails correspond-il à cette dépense récurrente ? (nom du service dans le libellé) */
export const sameService = (sub, rec) => {
  const s = normLabel(sub.service).split(' ').filter((w) => w.length >= 3);
  return s.length > 0 && s.some((w) => rec.key.includes(w));
};

/** Vue unifiée : abonnements suivis (mails) + dépenses récurrentes du relevé non encore suivies. */
export function recurringOverview(transactions = [], subs = []) {
  const per = { mensuel: 1, annuel: 1 / 12, hebdomadaire: 52 / 12 };
  const recs = detectRecurring(transactions);
  const tracked = subs.filter((s) => !s.ignored).map((s) => ({
    id: s.id, name: s.service, monthly: s.amount ? Math.round(s.amount * (per[s.period] || 1) * 100) / 100 : null, next: s.next, source: 'mail',
    bank: recs.find((r) => sameService(s, r)) || null,
  }));
  const untracked = recs.filter((r) => !subs.some((s) => sameService(s, r))).map((r) => ({ id: 'r_' + r.key, name: r.label, monthly: r.amount, source: 'banque', rec: r }));
  const all = [...tracked, ...untracked];
  const monthly = Math.round(all.reduce((t, x) => t + (x.monthly || 0), 0) * 100) / 100;
  return { items: all.sort((a, b) => (b.monthly || 0) - (a.monthly || 0)), monthly, yearly: Math.round(monthly * 12 * 100) / 100 };
}
