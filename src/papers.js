// Papiers et échéances : lecture d'une facture, d'un contrat ou d'une garantie par l'IA locale,
// puis rappel avant l'échéance (résiliation, fin de garantie, renouvellement, paiement). Fonctions pures, testées.

export const PAPER_TYPES = {
  facture: 'Facture', contrat: 'Contrat', abonnement: 'Abonnement', garantie: 'Garantie', assurance: 'Assurance',
  identite: 'Pièce d’identité', impots: 'Impôts', sante: 'Santé', autre: 'Autre',
};
export const DUE_KINDS = {
  paiement: 'Paiement', resiliation: 'Résiliation possible', renouvellement: 'Renouvellement', garantie: 'Fin de garantie', expiration: 'Expiration',
};

export const paperPrompt = (name, text, today) => `Date du jour : ${today}. Voici un document administratif (« ${name} »).
Extrais les informations utiles et réponds UNIQUEMENT en JSON :
{"type": "facture|contrat|abonnement|garantie|assurance|identite|impots|sante|autre",
 "emetteur": "entreprise ou administration", "objet": "ce que concerne le document, en quelques mots",
 "montant": nombre en euros ou null, "date": "AAAA-MM-JJ (date du document) ou null",
 "echeance": "AAAA-MM-JJ ou null", "nature_echeance": "paiement|resiliation|renouvellement|garantie|expiration|null",
 "resume": "2 phrases maximum : l'essentiel et ce qu'il faut faire"}
Pour une garantie sans date de fin écrite, calcule-la à partir de la date d'achat et de la durée indiquée.
N'invente rien : mets null si l'information n'est pas dans le document.

Contenu :
"""
${String(text || '').slice(0, 14000)}
"""`;

const ymd = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);

/** Normalise la réponse du modèle (valeurs inconnues écartées). */
export function normalizePaper(j, name) {
  const amount = j?.montant == null || j.montant === '' ? null : Number(String(j.montant).replace(',', '.').replace(/[^\d.-]/g, ''));
  return {
    name,
    type: PAPER_TYPES[j?.type] ? j.type : 'autre',
    issuer: String(j?.emetteur || '').slice(0, 80),
    subject: String(j?.objet || '').slice(0, 120),
    amount: Number.isFinite(amount) ? amount : null,
    date: ymd(j?.date),
    due: ymd(j?.echeance),
    dueKind: DUE_KINDS[j?.nature_echeance] ? j.nature_echeance : null,
    summary: String(j?.resume || '').slice(0, 400),
  };
}

/** Jours restants avant l'échéance (négatif si dépassée), null sans échéance. */
export function daysLeft(due, now = new Date()) {
  if (!ymd(due)) return null;
  const d = new Date(due + 'T12:00');
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  return Math.round((d - t) / 86400000);
}

/** Date du rappel : N jours avant l'échéance à 9 h (jamais dans le passé ; null si l'échéance est passée). */
export function reminderDate(due, before = 30, now = new Date()) {
  const left = daysLeft(due, now);
  if (left == null || left < 0) return null;
  const d = new Date(due + 'T09:00');
  d.setDate(d.getDate() - Math.min(before, left));
  if (d <= now) { const soon = new Date(now.getTime() + 3600000); soon.setSeconds(0, 0); return soon; }
  return d;
}

/** Libellé du rappel. */
export const reminderTitle = (p) => `${DUE_KINDS[p.dueKind] || 'Échéance'} : ${p.issuer || p.subject || p.name} le ${new Date(p.due + 'T12:00').toLocaleDateString('fr-FR')}`;
