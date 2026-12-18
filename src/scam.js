// Anti-arnaque : indices d'hameçonnage dans un mail ou un SMS, puis avis du modèle local. Logique pure, testée.

const BRANDS = ['ameli', 'impots', 'caf', 'laposte', 'colissimo', 'chronopost', 'dhl', 'ups', 'fedex', 'amazon', 'paypal', 'netflix', 'edf', 'engie', 'orange', 'sfr', 'free', 'bouygues', 'antai', 'cpf', 'moncompteformation', 'franceconnect', 'apple', 'microsoft', 'google', 'leboncoin', 'vinted', 'credit-agricole', 'creditagricole', 'societegenerale', 'bnp', 'lcl', 'labanquepostale', 'boursorama', 'cic', 'banquepopulaire', 'caisse-epargne'];
const OFFICIAL = /(\.gouv\.fr|ameli\.fr|impots\.gouv\.fr|caf\.fr|laposte\.fr|amazon\.(fr|com)|paypal\.com|netflix\.com|edf\.fr|orange\.fr|sfr\.fr|free\.fr|apple\.com|microsoft\.com|google\.com|leboncoin\.fr|vinted\.fr)$/i;
const SHORT = /^(bit\.ly|tinyurl\.com|t\.co|cutt\.ly|is\.gd|rb\.gy|shorturl\.at|tiny\.cc|ow\.ly|s\.id|urlz\.fr)$/i;

const RULES = [
  ['urgence', 3, /(urgent|immédiatement|sous 24 ?h|sous 48 ?h|dernier (avis|rappel)|dans les plus brefs délais|sans délai|avant ce soir|sera (suspendu|bloqué|clôturé|supprimé)|expire aujourd)/i, 'Pression pour agir vite'],
  ['blocage', 3, /(compte (a été |est )?(bloqué|suspendu|désactivé|restreint)|activité (inhabituelle|suspecte)|accès limité|vérifier votre (identité|compte))/i, 'Menace de blocage du compte'],
  ['paiement', 3, /(frais de (livraison|douane|réexpédition)|régler (la somme|les frais)|paiement (en attente|requis)|amende (impayée|majorée)|montant de \d+[,.]?\d* ?€ (à régler|restant))/i, 'Demande de petit paiement (frais, amende)'],
  ['remboursement', 2, /(remboursement (en attente|disponible)|vous (avez droit|êtes éligible) à|trop[- ]perçu|crédit (en attente|disponible))/i, 'Promesse de remboursement'],
  ['identifiants', 4, /(code (de confirmation|reçu par sms|secret|pin)|mot de passe|identifiants?|numéro de carte|cryptogramme|code de sécurité|rib|iban)/i, 'Demande d’identifiants ou de coordonnées bancaires'],
  ['cartes', 4, /(cartes? (cadeau|prépayées?|pcs|transcash|neosurf|google play|steam)|bitcoin|crypto|usdt|virement (urgent|immédiat)|western union)/i, 'Paiement intraçable (cartes prépayées, crypto, virement urgent)'],
  ['gain', 3, /(vous avez (gagné|été sélectionné)|félicitations|tirage au sort|cadeau gratuit|lot à récupérer|héritage)/i, 'Gain inattendu'],
  ['conseiller', 3, /(conseiller (bancaire|fraude)|service (anti-?fraude|de sécurité) de votre banque|ne raccrochez pas|valider (une|l’)opération|annuler (une|l’)opération)/i, 'Faux conseiller (fraude bancaire)'],
  ['colis', 2, /(colis|livraison) (en attente|bloqué|retenu|n’a pas pu|non distribué)/i, 'Faux colis en attente'],
  ['proche', 3, /(maman|papa|c’est moi|nouveau numéro|j’ai perdu mon téléphone|mon téléphone est cassé)/i, 'Faux proche avec un nouveau numéro'],
  ['rappeler', 2, /(appelez|rappelez|contactez)[^.]{0,30}(0[1-9]|\+33|08\d{2})[\d .]{6,}/i, 'Numéro à rappeler (souvent surtaxé)'],
];

/** Domaines des liens présents dans le texte. */
export const linkDomains = (text) => [...new Set([...String(text || '').matchAll(/\bhttps?:\/\/([^/\s"'<>]+)/gi)].map((m) => m[1].toLowerCase().replace(/^www\./, '')))];

/** Domaine qui imite une marque sans être le site officiel (ex. ameli-remboursement.com). */
export function lookalike(domain) {
  const d = String(domain || '').toLowerCase();
  if (OFFICIAL.test(d)) return null;
  const flat = d.replace(/[^a-z]/g, '');
  return BRANDS.find((b) => flat.includes(b.replace(/[^a-z]/g, ''))) || null;
}

/** Indices trouvés : { score, signals: [{ id, label }] }. Score 0-20. */
export function scamSignals(text, { from = '' } = {}) {
  const t = String(text || '');
  const signals = [];
  let score = 0;
  for (const [id, pts, re, label] of RULES) if (re.test(t)) { score += pts; signals.push({ id, label }); }
  for (const d of linkDomains(t)) {
    if (SHORT.test(d)) { score += 2; signals.push({ id: 'court', label: `Lien raccourci qui cache sa destination (${d})` }); }
    const brand = lookalike(d);
    if (brand) { score += 5; signals.push({ id: 'imitation', label: `Lien qui imite « ${brand} » sans être le site officiel (${d})` }); }
    if (/\d+\.\d+\.\d+\.\d+/.test(d)) { score += 3; signals.push({ id: 'ip', label: `Lien vers une adresse IP (${d})` }); }
  }
  const sender = String(from).toLowerCase().match(/@([^>\s]+)/)?.[1];
  if (sender) {
    const brand = lookalike(sender);
    if (brand) { score += 4; signals.push({ id: 'expediteur', label: `Expéditeur qui imite « ${brand} » (${sender})` }); }
  }
  return { score: Math.min(20, score), signals };
}

/** Verdict à partir du score des indices seuls. */
export const verdictOf = (score) => (score >= 7 ? 'arnaque' : score >= 3 ? 'suspect' : 'fiable');
export const VERDICTS = {
  arnaque: { label: 'Arnaque probable', level: 'alert' },
  suspect: { label: 'Suspect', level: 'warn' },
  fiable: { label: 'Rien d’alarmant', level: 'ok' },
};

export const scamPrompt = (text, signals) => `Tu es expert en arnaques en ligne en France (hameçonnage, faux colis, faux conseiller bancaire, arnaque au CPF, faux proche, fausse amende…).
Analyse ce message reçu par l'utilisateur.${signals.length ? `\nIndices déjà repérés : ${signals.map((s) => s.label).join(' ; ')}.` : ''}
Réponds UNIQUEMENT en JSON : {"verdict": "arnaque" | "suspect" | "fiable", "raisons": ["courtes phrases"], "conseil": "quoi faire, en une ou deux phrases"}

Message :
"""${String(text || '').slice(0, 6000)}"""`;

const RANK = { fiable: 0, suspect: 1, arnaque: 2 };
/** Combine indices et avis du modèle : on garde le plus prudent. */
export function combineVerdict(signals, model) {
  const base = verdictOf(signals.score);
  const m = RANK[model?.verdict] != null ? model.verdict : null;
  const verdict = m && RANK[m] > RANK[base] ? m : base;
  const reasons = [...signals.signals.map((s) => s.label), ...(Array.isArray(model?.raisons) ? model.raisons.map(String) : [])].slice(0, 8);
  const advice = String(model?.conseil || '') || (verdict === 'fiable'
    ? 'Rien d’alarmant, mais ne donnez jamais de code reçu par SMS ni vos identifiants.'
    : 'Ne cliquez sur aucun lien, ne rappelez aucun numéro du message et ne payez rien. Connectez-vous vous-même au site officiel en tapant son adresse. En cas de doute : 33700 (signalement SMS) ou cybermalveillance.gouv.fr.');
  return { verdict, reasons, advice };
}
