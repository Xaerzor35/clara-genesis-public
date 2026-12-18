// Vie administrative : démarches (étapes datées), courriers, colis (retour, garantie). Logique pure et testable.
import { uid, localDate } from './bridge.js';
import { addDays } from './calendar.js';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const fr = (d) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/* ================= Démarches ================= */
/* [jours par rapport à la date, étape, précision, type de courrier éventuel]. Délais courants en France : à vérifier selon la situation. */
export const PROCEDURES = {
  demenagement: { label: 'Déménagement', dateLabel: 'Date du déménagement', steps: [
    [-95, 'Donner le préavis du logement', 'Location vide : 3 mois, ou 1 mois en zone tendue et dans certains cas (mutation, perte d’emploi…). Meublé : 1 mois. Lettre recommandée, remise en main propre ou commissaire de justice.', 'preavis'],
    [-60, 'Demander des devis de déménagement ou réserver un véhicule', 'Comparer au moins 3 devis.'],
    [-45, 'Inscrire les enfants dans leur nouvelle école', 'Mairie puis école ; demander le certificat de radiation.'],
    [-30, 'Demander l’autorisation de stationnement à la mairie', 'Les délais varient selon les communes.'],
    [-30, 'Prévenir l’assurance habitation', 'Assurer le nouveau logement dès la remise des clés.', 'information'],
    [-15, 'Transférer électricité, gaz, eau et internet', 'Choisir la date de coupure et la date d’ouverture.'],
    [-10, 'Mettre en place la réexpédition du courrier', 'Service payant de La Poste.'],
    [0, 'Faire l’état des lieux et relever les compteurs', 'Photographier les compteurs et chaque pièce.'],
    [7, 'Déclarer la nouvelle adresse aux organismes', 'Service en ligne « Déclarer son changement de coordonnées » sur service-public.fr : impôts, CPAM, CAF, France Travail…'],
    [25, 'Changer l’adresse de la carte grise', 'Obligatoire dans le mois qui suit, sur le site de l’ANTS.'],
    [30, 'S’inscrire sur les listes électorales de la commune', 'En ligne ou en mairie.'],
    [60, 'Vérifier le retour du dépôt de garantie', '1 mois après la remise des clés si l’état des lieux est conforme, 2 mois sinon.', 'mise_en_demeure'],
  ] },
  naissance: { label: 'Naissance', dateLabel: 'Date prévue (ou de naissance)', steps: [
    [-180, 'Déclarer la grossesse à la CPAM et à la CAF', 'Avant la fin de la 14e semaine de grossesse.'],
    [-150, 'Chercher un mode de garde', 'Crèche, assistante maternelle : les listes d’attente sont longues.'],
    [-60, 'Prévenir l’employeur des dates de congé', 'Congé de paternité : au moins 1 mois avant la date souhaitée.', 'information'],
    [-30, 'Préparer les papiers pour la maternité', 'Pièces d’identité, livret de famille, carte Vitale, reconnaissance anticipée si les parents ne sont pas mariés.'],
    [5, 'Déclarer la naissance à la mairie du lieu de naissance', 'Délai légal : 5 jours après le jour de l’accouchement.'],
    [10, 'Rattacher l’enfant à la carte Vitale des parents', 'En ligne sur ameli.fr.'],
    [15, 'Ajouter l’enfant à la mutuelle', 'Souvent gratuit ou sans délai de carence si la demande est rapide : vérifier le contrat.', 'information'],
    [20, 'Déclarer la naissance à la CAF', 'Pour la prime et les allocations.'],
    [45, 'Signaler le changement de situation aux impôts', 'Dans les 60 jours, pour adapter le prélèvement à la source.'],
  ] },
  deces: { label: 'Décès d’un proche', dateLabel: 'Date du décès', steps: [
    [1, 'Déclarer le décès à la mairie', 'Dans les 24 heures (hors week-ends et jours fériés), avec le certificat de décès. Les pompes funèbres peuvent le faire.'],
    [2, 'Demander plusieurs copies de l’acte de décès', 'Gratuites ; une dizaine est utile.'],
    [3, 'Organiser les obsèques', 'Demander des devis et chercher un éventuel contrat obsèques. Les délais sont encadrés : le confirmer avec les pompes funèbres.'],
    [7, 'Prévenir l’employeur, la banque, les assurances et la mutuelle', 'Demander aussi les capitaux décès.', 'information'],
    [7, 'Prévenir la caisse de retraite, la CPAM et la CAF', 'Demander la pension de réversion si elle est due.', 'information'],
    [15, 'Contacter un notaire', 'Nécessaire s’il y a un bien immobilier, un testament ou une succession au-dessus du seuil légal.'],
    [30, 'Faire le point sur les contrats et abonnements', 'Logement, énergie, téléphone, véhicule.', 'resiliation'],
    [60, 'Signaler le décès aux impôts', 'Pour adapter le prélèvement à la source.'],
    [175, 'Déposer la déclaration de succession', 'Dans les 6 mois si le décès a eu lieu en France métropolitaine, sauf dispense.'],
  ] },
  achat: { label: 'Achat immobilier', dateLabel: 'Date de signature du compromis', steps: [
    [-30, 'Calculer le budget et la capacité d’emprunt', 'Compter les frais de notaire, les travaux et la taxe foncière.'],
    [-15, 'Relire le compromis, les diagnostics et les procès-verbaux de copropriété', 'Noter toutes les questions au notaire.'],
    [0, 'Signer le compromis de vente', 'Vérifier la condition suspensive de prêt.'],
    [10, 'Fin du délai de rétractation', '10 jours à partir du lendemain de la notification du compromis.', 'retractation'],
    [15, 'Déposer les demandes de prêt', 'Auprès de plusieurs banques ; garder les preuves de dépôt.'],
    [30, 'Comparer les assurances emprunteur', 'On peut choisir un autre assureur que la banque.'],
    [45, 'Obtenir l’offre de prêt', 'Délai de réflexion obligatoire de 10 jours avant de l’accepter.'],
    [75, 'Souscrire l’assurance habitation', 'Elle doit commencer le jour de la signature.'],
    [85, 'Visiter le bien avant la signature', 'Vérifier l’état et les équipements, relever les compteurs.'],
    [90, 'Signer l’acte chez le notaire', 'En général environ 3 mois après le compromis.'],
  ] },
};

export function makeProcedure(kind, date, title = '') {
  const p = PROCEDURES[kind];
  if (!p || !ISO.test(date || '')) return null;
  return { id: uid(), kind, title: title.trim() || p.label, date, created: Date.now(),
    steps: p.steps.map(([off, t, detail, letter]) => ({ id: uid(), off, title: t, detail, letter: letter || null, due: addDays(date, off), done: false })) };
}
/** Nouvelle date : seules les étapes non faites et non déplacées à la main suivent. */
export const moveProcedure = (p, date) => (ISO.test(date || '') ? { ...p, date, steps: p.steps.map((s) => (s.done || s.off == null ? s : { ...s, due: addDays(date, s.off) })) } : p);

export const procedurePrompt = (subject, date, today) => `Date du jour : ${today}. L'utilisateur, en France, prépare cette démarche : « ${subject} »${date ? `, pour le ${date}` : ''}.
Donne les étapes concrètes dans l'ordre (6 à 12). "jours" = nombre de jours par rapport à la date prévue (négatif = avant). N'invente pas de délai légal : si tu n'es pas sûr, écris « à vérifier » dans le détail.
Réponds UNIQUEMENT en JSON : {"etapes":[{"titre":"...","detail":"...","jours":-30}]}`;
export function parseProcedure(j, subject, date) {
  const steps = (Array.isArray(j?.etapes) ? j.etapes : []).filter((e) => e && String(e.titre || '').trim()).slice(0, 20)
    .map((e) => { const off = Math.max(-400, Math.min(400, Math.round(Number(e.jours)) || 0)); return { id: uid(), off, title: String(e.titre).trim().slice(0, 160), detail: String(e.detail || '').trim().slice(0, 500), letter: null, due: addDays(date, off), done: false }; });
  return steps.length && ISO.test(date || '') ? { id: uid(), kind: 'autre', title: String(subject).trim().slice(0, 100), date, created: Date.now(), ai: true, steps: steps.sort((a, b) => a.off - b.off) } : null;
}
/** Étapes non faites, en retard ou dans les `within` jours (celles envoyées dans les tâches sont suivies là-bas). */
export const stepsDue = (procedures = [], today = localDate(), within = 3) => procedures.filter((p) => !p.inTasks)
  .flatMap((p) => p.steps.filter((s) => !s.done && s.due <= addDays(today, within)).map((s) => ({ ...s, procedure: p.title, late: s.due < today })));
export const procedureTasks = (p) => p.steps.filter((s) => !s.done).map((s) => ({ id: uid(), title: `${p.title} : ${s.title}`, notes: s.detail, done: false, created: Date.now(), due: s.due, priority: 2, repeat: null, status: 'todo', subtasks: [], procedureId: p.id }));

/* ================= Courriers ================= */
export const LETTERS = {
  resiliation: { label: 'Résiliation d’un contrat', object: 'Résiliation de mon contrat', hint: 'Contrat, numéro de client, date souhaitée, motif', ask: 'demander la résiliation du contrat, une confirmation écrite avec la date d’effet, et l’arrêt des prélèvements', registered: true },
  reclamation: { label: 'Réclamation', object: 'Réclamation', hint: 'Ce qui s’est passé, dates, ce que vous demandez', ask: 'exposer le problème avec ses dates, demander une solution précise et une réponse sous 15 jours' },
  mise_en_demeure: { label: 'Mise en demeure', object: 'Mise en demeure', hint: 'Obligation non respectée, montant, échanges déjà faits', ask: 'rappeler l’obligation non respectée et les démarches déjà faites, mettre en demeure d’agir sous 15 jours, et annoncer qu’à défaut une action en justice sera envisagée', registered: true },
  retractation: { label: 'Rétractation d’un achat', object: 'Exercice de mon droit de rétractation', hint: 'Article ou bien, numéro de commande, date de réception', ask: 'notifier la rétractation et demander le remboursement', registered: true },
  preavis: { label: 'Préavis de départ d’un logement', object: 'Congé du logement que j’occupe', hint: 'Adresse du logement, durée du préavis, date de départ', ask: 'donner congé du logement, indiquer la durée du préavis et la date de départ, proposer un état des lieux de sortie, et demander la restitution du dépôt de garantie', registered: true },
  information: { label: 'Information d’un changement', object: 'Changement de situation', hint: 'Ce qui change, à partir de quand, ce que vous attendez', ask: 'informer du changement, sa date, et demander une confirmation écrite' },
  demande: { label: 'Demande d’attestation ou de document', object: 'Demande de document', hint: 'Document voulu, pour quoi faire, pour quand', ask: 'demander le document et préciser le délai souhaité' },
};
export const letterPrompt = (type, { recipient = '', facts = '', object = '' }, today) => `Date du jour : ${today}. Rédige le CORPS d'un courrier en français : ${LETTERS[type]?.label || 'courrier'}.
Destinataire : ${recipient || 'non précisé'}. Objet : ${object || LETTERS[type]?.object || ''}.
Informations données par l'utilisateur :
"""${String(facts).slice(0, 4000)}"""
But : ${LETTERS[type]?.ask || 'exposer la demande clairement'}.
Règles : ton poli et ferme, phrases courtes, 2 à 4 paragraphes. Utilise seulement les informations données : n'invente ni date, ni montant, ni numéro, ni article de loi ; mets [à compléter] quand il manque une information indispensable.
Commence par « Madame, Monsieur, » et finis par la formule de politesse. N'écris ni l'en-tête, ni les adresses, ni l'objet, ni la signature. Pas de Markdown.`;
export const cleanLetter = (t) => String(t || '').replace(/^```\w*\n?|```$/g, '').replace(/^\s*(objet|sujet)\s*:.*\n+/i, '').replace(/\*\*/g, '').trim();
/** Courrier complet en Markdown (export Word / PDF). Les retours à la ligne des adresses sont gardés. */
export function letterMarkdown(l, sender = {}) {
  const lines = (a) => a.map((x) => String(x || '').trim()).filter(Boolean).flatMap((x) => x.split('\n')).join('  \n');
  return [
    lines([sender.name, sender.address, sender.email, sender.phone]),
    lines([l.recipient, l.address]),
    `${sender.city ? sender.city + ', le' : 'Le'} ${fr(l.date || localDate())}`,
    l.registered ? '*Lettre recommandée avec accusé de réception*' : '',
    `**Objet : ${l.object}**${l.ref ? `  \nRéférence : ${l.ref}` : ''}`,
    l.body, sender.name || '',
  ].filter(Boolean).join('\n\n');
}
export const missingIn = (l, sender = {}) => [!sender.name && 'votre nom', !sender.address && 'votre adresse', !l.recipient && 'le destinataire', /\[[^\]]*compl[ée]ter[^\]]*\]/i.test(l.body || '') && 'les passages [à compléter]'].filter(Boolean);

/* ================= Colis, retours, garanties ================= */
export const PARCEL_STATUS = ['commandé', 'expédié', 'en livraison', 'livré', 'retourné'];
const ORDER_RE = /(commande|colis|livraison|livr[ée]|exp[ée]di|suivi|shipped|delivered|your order|your parcel|out for delivery|tracking)/i;
const NOT_ORDER_RE = /(livraison (offerte|gratuite)|code promo|soldes?\b|-\d+ ?%|newsletter|offre sp[ée]ciale|black friday|panier vous attend|avis sur votre)/i;
export const isParcelMail = (m) => ORDER_RE.test(m.subject || '') && !NOT_ORDER_RE.test(m.subject || '');
export function parcelStatus(text) {
  const t = String(text || '');
  if (/(a été livré|colis livré|bien livré|livraison effectuée|has been delivered|was delivered|est livrée?\b|disponible en point|prêt à être retiré)/i.test(t)) return 'livré';
  if (/(en cours de livraison|livr[ée]e? aujourd|out for delivery|arrive aujourd)/i.test(t)) return 'en livraison';
  if (/(expédié|en cours d.acheminement|en route|shipped|remis au transporteur|pris en charge)/i.test(t)) return 'expédié';
  return 'commandé';
}
const CARRIERS = [
  ['Colissimo', /\b(\d[A-Z]\d{11}|[A-Z]{2}\d{9}FR)\b/, /(colissimo|la poste)/i, (n) => `https://www.laposte.fr/outils/suivre-vos-envois?code=${n}`],
  ['Chronopost', /\b([A-Z]{2}\d{9}[A-Z]{2})\b/, /chronopost/i, (n) => `https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=${n}`],
  ['UPS', /\b(1Z[0-9A-Z]{16})\b/, /\bups\b|1Z/i, (n) => `https://www.ups.com/track?tracknum=${n}`],
  ['DHL', /\b(\d{10}|JJD\d{12,20})\b/, /\bdhl\b/i, (n) => `https://www.dhl.com/fr-fr/home/tracking.html?tracking-id=${n}`],
  ['DPD', /\b(\d{14,15})\b/, /\bdpd\b/i, (n) => `https://trace.dpd.fr/fr/trace/${n}`],
  ['Mondial Relay', /\b(\d{8,12})\b/, /mondial ?relay/i, () => 'https://www.mondialrelay.fr/suivi-de-colis/'],
];
export function findTracking(text) {
  const t = String(text || '');
  for (const [carrier, re, name] of CARRIERS) { if (!name.test(t)) continue; const m = t.match(re); if (m) return { carrier, tracking: m[1] }; }
  return { carrier: CARRIERS.find(([, , n]) => n.test(t))?.[0] || '', tracking: '' };
}
/** Page de suivi officielle du transporteur (jamais un lien trouvé dans un mail). */
export const trackingUrl = (p) => { const c = CARRIERS.find(([n]) => n === p.carrier); return c && /^[0-9A-Z]{6,30}$/.test(p.tracking || '') ? c[3](p.tracking) : ''; };
const ORDER_NO = /(?:commande|order)\s*(?:n[°ºo.]*|num[ée]ro|#)?\s*:?\s*#?\s*([A-Z0-9][A-Z0-9-]{4,24}\d[A-Z0-9-]*)/i;
export function parcelFromMail(mail, body = '') {
  const text = `${mail.subject || ''}\n${body}`;
  const merchant = String(mail.from || '').replace(/<[^>]*>/, '').replace(/["']/g, '').trim() || String(mail.fromAddr || '').split('@')[1] || 'Marchand';
  const day = localDate(new Date(mail.date || Date.now()));
  const status = parcelStatus(text);
  return { merchant: merchant.slice(0, 60), item: String(mail.subject || '').slice(0, 120), order: text.match(ORDER_NO)?.[1] || '', ...findTracking(text), status, ordered: day, ...(status === 'livré' ? { delivered: day } : {}), uids: [mail.uid] };
}
/** Délais : 14 jours de rétractation (achat en ligne) et 2 ans de garantie légale après la livraison, modifiables. */
export function withDeadlines(p) {
  if (!p.delivered) return p;
  const y = (n) => { const d = new Date(p.delivered + 'T12:00'); d.setFullYear(d.getFullYear() + n); return localDate(d); };
  return { ...p, returnUntil: p.returnUntil || addDays(p.delivered, 14), warrantyUntil: p.warrantyUntil || y(2) };
}
const rank = (s) => PARCEL_STATUS.indexOf(s);
/** Ajoute ou met à jour un colis (même suivi, ou même numéro de commande). Un statut ne recule jamais. */
export function mergeParcel(list = [], p) {
  const same = list.find((x) => (p.uids?.length && x.uids?.some((u) => p.uids.includes(u))) || (p.tracking && x.tracking === p.tracking) || (p.order && x.order === p.order));
  if (!same) return [withDeadlines({ id: uid(), ...p }), ...list];
  const up = withDeadlines({ ...same, carrier: same.carrier || p.carrier, tracking: same.tracking || p.tracking, order: same.order || p.order,
    ordered: [same.ordered, p.ordered].filter(Boolean).sort()[0], status: rank(p.status) > rank(same.status) ? p.status : same.status,
    delivered: same.delivered || p.delivered, uids: [...new Set([...(same.uids || []), ...(p.uids || [])])] });
  return list.map((x) => (x.id === same.id ? up : x));
}
export const setParcelStatus = (p, status, today = localDate()) => (status === 'livré' ? withDeadlines({ ...p, status, delivered: p.delivered || today }) : { ...p, status });
export function parcelAlerts(parcels = [], today = localDate()) {
  const out = [];
  for (const p of parcels) {
    if (p.status !== 'livré' || p.kept) continue;
    if (p.returnUntil && p.returnUntil >= today && p.returnUntil <= addDays(today, 3)) out.push({ kind: 'retour', p, date: p.returnUntil, text: `Retour de « ${p.item} » possible jusqu’au ${fr(p.returnUntil)}` });
  }
  for (const p of parcels) if (p.status === 'livré' && p.warrantyUntil && p.warrantyUntil >= today && p.warrantyUntil <= addDays(today, 30)) out.push({ kind: 'garantie', p, date: p.warrantyUntil, text: `Garantie de « ${p.item} » jusqu’au ${fr(p.warrantyUntil)}` });
  return out;
}
/** Lit les derniers mails (lecture seule) et met la liste à jour. `api` = bridge.mail. */
export async function scanParcels(api, parcels = [], limit = 60, onProgress) {
  const r = await api.list(limit);
  if (!r?.ok) throw new Error(r?.error || 'Mails illisibles');
  const known = new Set(parcels.flatMap((p) => p.uids || []));
  const todo = r.mails.filter((m) => isParcelMail(m) && !known.has(m.uid)).slice(0, 25).reverse(); // du plus ancien au plus récent
  const found = [];
  for (let i = 0; i < todo.length; i++) {
    onProgress?.(i + 1, todo.length);
    const b = await api.read(todo[i].uid).catch(() => null);
    found.push(parcelFromMail(todo[i], b?.ok ? String(b.text || '').slice(0, 8000) : ''));
  }
  return { found, apply: (l) => found.reduce((acc, p) => mergeParcel(acc, p), l || []) };
}
