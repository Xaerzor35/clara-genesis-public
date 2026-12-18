// Tri des mails et abonnements : logique pure, testée. Tout est en lecture seule : CLARA n'envoie ni ne déplace aucun mail.
// Les étiquettes choisies par l'utilisateur (clé `mailTags` : { [adresse]: 'pub' | 'important' }) l'emportent toujours.

const PUB_FROM = /(no-?reply|newsletter|news@|info@|marketing|promo|offres?@|bonjour@|hello@|deals|mailing|notifications?@|e-?mailing)/i;
const PUB_SUBJ = /(promo|soldes|-\s?\d{1,2}\s?%|\d{1,2}\s?%\s?de réduction|offre (spéciale|exclusive|limitée)|black friday|code promo|livraison offerte|derniers jours|ne manquez pas|newsletter|vente privée|bons? plans?|cadeau offert|réduction|exclusivité)/i;
const IMPORTANT_SUBJ = /(urgent|important|rappel|relance|impayé|échéance|rendez-vous|rdv|convocation|facture|contrat|résiliation|dossier|réponse attendue|action requise|à signer|mot de passe|sécurité|connexion inhabituelle|impôts|caf|ameli|banque|école|médecin)/i;

export const senderKey = (m) => String(m.fromAddr || (m.from || '').match(/<([^>]+)>/)?.[1] || m.from || '').trim().toLowerCase();

/** Catégorie d'un mail : 'important', 'pub' ou 'normal'. */
export function classifyMail(m, tags = {}) {
  const tag = tags[senderKey(m)];
  if (tag === 'pub' || tag === 'important') return tag;
  const subj = String(m.subject || '');
  if (IMPORTANT_SUBJ.test(subj)) return 'important';
  if (PUB_SUBJ.test(subj) || PUB_FROM.test(senderKey(m))) return 'pub';
  return 'normal';
}

/** Résumé du matin (sans IA) : non lus, importants, publicités mises de côté. */
export function mailDigest(mails = [], tags = {}) {
  const fresh = mails.filter((m) => !m.seen);
  const groups = { important: [], normal: [], pub: [] };
  for (const m of fresh) groups[classifyMail(m, tags)].push(m);
  const who = (m) => (m.from || '').replace(/<.*>/, '').replace(/"/g, '').trim() || senderKey(m);
  if (!fresh.length) return { count: 0, text: 'Aucun nouveau mail.' };
  const parts = [`${fresh.length} nouveau${fresh.length > 1 ? 'x' : ''} mail${fresh.length > 1 ? 's' : ''}`];
  if (groups.important.length) parts.push(`important : ${groups.important.slice(0, 3).map((m) => `${who(m)} (${m.subject})`).join(' ; ')}${groups.important.length > 3 ? '…' : ''}`);
  if (groups.normal.length) parts.push(`${groups.normal.length} autre${groups.normal.length > 1 ? 's' : ''}`);
  if (groups.pub.length) parts.push(`${groups.pub.length} pub${groups.pub.length > 1 ? 's' : ''} mise${groups.pub.length > 1 ? 's' : ''} de côté`);
  return { count: fresh.length, important: groups.important.length, pubs: groups.pub.length, text: parts.join(' · ') };
}

/* ---------- Abonnements ---------- */

const SUB_RE = /(abonnement|subscription|renouvel|prélèvement|facture|invoice|receipt|reçu de paiement|votre paiement|membership|premium|forfait|échéance|cotisation|votre plan)/i;
export const isSubscriptionMail = (m) => SUB_RE.test(String(m.subject || ''));

export const subscriptionPrompt = (mail) => `Voici un e-mail. S'il concerne un abonnement payant récurrent (streaming, logiciel, téléphone, salle de sport, presse, box…), réponds UNIQUEMENT avec ce JSON :
{"abonnement": true, "service": "nom court", "montant": 9.99, "periodicite": "mensuel|annuel|hebdomadaire", "prochaine_date": "AAAA-MM-JJ ou vide"}
Sinon réponds {"abonnement": false}.

De : ${mail.from}
Objet : ${mail.subject}
Date : ${mail.date || ''}

${String(mail.text || '').slice(0, 4000)}`;

const PERIODS = { mensuel: 'mensuel', mois: 'mensuel', monthly: 'mensuel', annuel: 'annuel', an: 'annuel', yearly: 'annuel', annual: 'annuel', hebdomadaire: 'hebdomadaire', weekly: 'hebdomadaire' };

/** Lit la réponse JSON du modèle ; renvoie un abonnement normalisé ou null. */
export function parseSubscription(text, mail = {}, now = new Date()) {
  const raw = String(text || '').match(/\{[\s\S]*\}/)?.[0];
  if (!raw) return null;
  let j; try { j = JSON.parse(raw); } catch { return null; }
  if (!j?.abonnement || !String(j.service || '').trim()) return null;
  const amount = Math.round(Number(String(j.montant ?? '').toString().replace(',', '.')) * 100) / 100;
  const period = PERIODS[String(j.periodicite || '').toLowerCase().trim()] || 'mensuel';
  const next = /^\d{4}-\d{2}-\d{2}$/.test(j.prochaine_date || '') ? j.prochaine_date : guessNext(mail.date, period, now);
  return { service: String(j.service).trim().slice(0, 40), amount: Number.isFinite(amount) && amount > 0 ? amount : null, period, next, from: senderKey(mail), seen: now.getTime() };
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Prochaine échéance supposée : date du mail + une période, avancée jusqu'à dépasser aujourd'hui. */
export function guessNext(mailDate, period, now = new Date()) {
  const d = new Date(mailDate || now);
  if (isNaN(d)) return '';
  const today = iso(now);
  for (let i = 0; i < 400 && iso(d) <= today; i++) {
    if (period === 'annuel') d.setFullYear(d.getFullYear() + 1);
    else if (period === 'hebdomadaire') d.setDate(d.getDate() + 7);
    else d.setMonth(d.getMonth() + 1);
  }
  return iso(d);
}

/** Ajoute ou met à jour (même service, sans tenir compte de la casse). */
export function mergeSubscription(list = [], sub, makeId = () => Math.random().toString(36).slice(2)) {
  const i = list.findIndex((s) => s.service.toLowerCase() === sub.service.toLowerCase());
  if (i < 0) return [...list, { id: makeId(), ...sub }];
  const old = list[i];
  const merged = { ...old, ...sub, id: old.id, amount: sub.amount ?? old.amount, next: sub.next || old.next, ignored: old.ignored };
  return list.map((s, k) => (k === i ? merged : s));
}

/** Coût mensuel estimé des abonnements suivis. */
export function monthlyTotal(list = []) {
  const per = { mensuel: 1, annuel: 1 / 12, hebdomadaire: 52 / 12 };
  return Math.round(list.filter((s) => !s.ignored && s.amount).reduce((t, s) => t + s.amount * (per[s.period] || 1), 0) * 100) / 100;
}

/** Abonnements qui se renouvellent dans les `within` prochains jours. */
export function renewalsDue(list = [], now = new Date(), within = 7) {
  const today = iso(now);
  const lim = new Date(now); lim.setDate(lim.getDate() + within);
  return list.filter((s) => !s.ignored && s.next && s.next >= today && s.next <= iso(lim));
}
