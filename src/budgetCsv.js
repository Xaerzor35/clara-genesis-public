// Lecture des relevés bancaires CSV et catégorisation automatique (sans dépendance à React, testable).
import { uid } from './bridge.js';

export const CATEGORIES = ['Logement', 'Courses', 'Transport', 'Santé', 'Loisirs', 'Restaurants', 'Abonnements', 'Shopping', 'Enfants', 'Épargne', 'Revenus', 'Autre'];

const RULES = [
  [/loyer|edf|engie|eau|assurance hab|syndic|charges/i, 'Logement'],
  [/carrefour|leclerc|auchan|lidl|intermarch|monoprix|franprix|casino|super u|aldi|picard/i, 'Courses'],
  [/sncf|ratp|uber|total|esso|shell|bp |essence|péage|peage|parking|navigo|blablacar/i, 'Transport'],
  [/pharmacie|doctolib|médecin|medecin|mutuelle|dentiste|hopital|hôpital/i, 'Santé'],
  [/netflix|spotify|deezer|disney|canal|amazon prime|free mobile|orange|sfr|bouygues|abonnement/i, 'Abonnements'],
  [/restaurant|mcdo|burger|kfc|deliveroo|uber eats|just eat|café|cafe|brasserie/i, 'Restaurants'],
  [/cinema|cinéma|fnac|steam|playstation|concert|sport|décathlon|decathlon/i, 'Loisirs'],
  [/amazon|zara|h&m|kiabi|ikea|leroy merlin|cdiscount|vinted/i, 'Shopping'],
  [/salaire|virement de|caf |remboursement|prime/i, 'Revenus'],
];

export const guessCategory = (label, amount) => (amount > 0 ? 'Revenus' : (RULES.find(([re]) => re.test(label))?.[1] || 'Autre'));

/** Lecture d'un relevé bancaire CSV (séparateur ; ou ,), avec colonnes date / libellé / montant ou débit + crédit. */
export function parseBankCsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return [];
  const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  const split = (l) => l.split(new RegExp(`${sep}(?=(?:[^"]*"[^"]*")*[^"]*$)`)).map((c) => c.replace(/^"|"$/g, '').trim());
  const headerIdx = Math.max(0, lines.findIndex((l) => /date/i.test(l)));
  const head = split(lines[headerIdx]).map((h) => h.toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const iDate = col(/date/);
  const iLabel = col(/libell|label|description|intitul|op[ée]ration/);
  const iAmount = col(/^montant|amount|somme/);
  const iDebit = col(/d[ée]bit/);
  const iCredit = col(/cr[ée]dit/);
  // « 2 150,00 » / « 1.234,56 » / « 45.90 » → nombre
  const num = (s) => {
    let v = String(s || '').replace(/[\s\u00a0\u202f€]/g, '');
    if (/,\d{1,2}$/.test(v)) v = v.replace(/\./g, '').replace(',', '.');
    return Number(v) || 0;
  };
  const toDate = (s) => {
    const m = String(s).match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
    if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const iso = String(s).match(/\d{4}-\d{2}-\d{2}/);
    return iso ? iso[0] : null;
  };
  return lines.slice(headerIdx + 1).map(split).map((c) => {
    const date = toDate(c[iDate]);
    const amount = iAmount >= 0 ? num(c[iAmount]) : num(c[iCredit]) - Math.abs(num(c[iDebit]));
    const label = c[iLabel >= 0 ? iLabel : 1] || 'Opération';
    return date && amount ? { id: uid(), date, label, amount, category: guessCategory(label, amount) } : null;
  }).filter(Boolean);
}
