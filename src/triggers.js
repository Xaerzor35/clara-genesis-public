// Déclencheurs avancés des routines (« quand… alors… »). Logique pure, testée.
// Une routine porte `trigger` et ses paramètres : mailFrom / mailSubject, idleMin, usbLabel, power, beforeMin.

export const TRIGGERS = [
  ['schedule', 'À heure fixe'],
  ['watch', 'Nouveau fichier (dossier surveillé)'],
  ['phrase', 'Phrase dite à CLARA'],
  ['mail', 'Un mail arrive'],
  ['idle', 'PC inactif'],
  ['usb', 'Clé ou disque USB branché'],
  ['power', 'Passage sur batterie / secteur'],
  ['event', 'Avant un rendez-vous'],
  ['night', 'File de nuit (PC inactif, la nuit)'],
];

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const words = (s) => norm(s).split(',').map((x) => x.trim()).filter(Boolean);

/** Le mail correspond-il au filtre de la routine ? (expéditeur et/ou mots de l'objet, séparés par des virgules ; vide = tous) */
export function mailMatches(r, m) {
  const from = words(r.mailFrom); const subj = words(r.mailSubject);
  const f = norm(`${m.from} ${m.fromAddr || ''}`); const s = norm(m.subject);
  return (!from.length || from.some((w) => f.includes(w))) && (!subj.length || subj.some((w) => s.includes(w)));
}

/** Mails nouveaux depuis le dernier uid vu (le premier passage ne déclenche rien : il mémorise seulement). */
export function newMails(mails = [], lastUid) {
  const max = Math.max(0, ...mails.map((m) => Number(m.uid) || 0));
  if (lastUid == null) return { fresh: [], lastUid: max };
  return { fresh: mails.filter((m) => Number(m.uid) > lastUid), lastUid: Math.max(lastUid, max) };
}

/** Lecteurs apparus depuis le relevé précédent (le premier relevé ne déclenche rien). */
export function newDrives(prev, cur = []) {
  if (prev == null) return [];
  const known = new Set(prev.map((d) => d.id || d.mount));
  return cur.filter((d) => !known.has(d.id || d.mount));
}
export const usbMatches = (r, d) => !words(r.usbLabel).length || words(r.usbLabel).some((w) => norm(`${d.label} ${d.mount}`).includes(w));

/** Rendez-vous qui commencent dans `before` minutes (fenêtre de 2 min), pas encore traités. */
export function eventsDueSoon(agenda = [], before = 15, now = new Date(), fired = {}) {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const cur = now.getHours() * 60 + now.getMinutes();
  return agenda.filter((e) => {
    if (e.date !== day || e.allDay || !e.time || e.planned) return false;
    const [h, m] = e.time.split(':').map(Number);
    const diff = h * 60 + m - cur;
    return diff <= before && diff > before - 2 && !fired[`${e.id}@${e.date}`];
  });
}

/** Déclenchement « PC inactif » : une fois par période d'inactivité. */
export function idleFire(r, idleSec, armed) {
  const need = Math.max(1, Number(r.idleMin) || 10) * 60;
  if (idleSec < 30) return { fire: false, armed: true }; // l'utilisateur est revenu : on réarme
  if (armed !== false && idleSec >= need) return { fire: true, armed: false };
  return { fire: false, armed };
}

/** File de nuit : fenêtre horaire (par défaut 1 h – 6 h), PC inactif depuis 15 min, une fois par nuit. */
export function nightReady(r, now = new Date(), idleSec = 0, onBattery = false) {
  const h = now.getHours();
  const from = r.nightFrom ?? 1; const to = r.nightTo ?? 6;
  const inWindow = from <= to ? h >= from && h < to : h >= from || h < to;
  const night = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate() - (h < 12 ? 1 : 0)}`;
  return inWindow && idleSec >= 15 * 60 && !onBattery && r.lastNight !== night ? night : null;
}

/** Contexte ajouté à la demande de la routine selon l'événement qui l'a lancée. */
export function triggerContext(kind, p = {}) {
  switch (kind) {
    case 'mail': return `\n\nDéclencheur : un nouveau mail est arrivé.\nDe : ${p.from}\nObjet : ${p.subject}${p.text ? `\n\n${String(p.text).slice(0, 6000)}` : ''}\n(Mail en lecture seule : tu ne peux pas y répondre ni l'envoyer.)`;
    case 'usb': return `\n\nDéclencheur : le lecteur « ${p.label} » (${p.mount}) vient d'être branché.`;
    case 'power': return `\n\nDéclencheur : le PC vient de passer ${p.battery ? 'sur batterie' : 'sur secteur'}.`;
    case 'idle': return `\n\nDéclencheur : le PC est inactif depuis ${p.minutes} minutes.`;
    case 'event': return `\n\nDéclencheur : le rendez-vous « ${p.title} » commence à ${p.time} (dans ${p.before} minutes).`;
    case 'night': return '\n\nDéclencheur : file de nuit. Prends le temps de faire un travail complet et soigné ; le résultat sera lu demain matin.';
    default: return '';
  }
}
