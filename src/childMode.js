// Profil enfant : pages et outils limités, plages horaires, consignes adaptées, résumé pour les parents.
// Logique pure, testée. Le réglage `child` est dans la fiche du profil (clé globale `profiles`) et ne se change
// que depuis le profil principal (page Famille) : l'enfant ne peut pas lever ses propres limites.

export const CHILD_PAGES = ['home', 'chat', 'agenda', 'tasks', 'reminders', 'notes', 'focus', 'revision'];
/** Outils autorisés (liste blanche : un nouvel outil est refusé tant qu'il n'est pas ajouté ici). */
export const CHILD_TOOLS = ['lancer_focus', 'cocher_habitude', 'noter_eau', 'calculer', 'calculer_date', 'terminer_tache', 'modifier_tache', 'verifier_creneau', 'creer_tache', 'creer_rappel', 'lancer_minuteur', 'creer_note', 'ajouter_agenda', 'memoriser', 'rechercher_conversations', 'utiliser_savoir_faire'];
export const childToolAllowed = (name) => CHILD_TOOLS.includes(name);
/** Réglages imposés au profil enfant (non enregistrés dans les réglages communs). */
export const CHILD_OVERRIDES = { web: false, shellTools: false, fileTools: false };

export const DEFAULT_CHILD = { on: false, from: '08:00', to: '20:00', days: [1, 2, 3, 4, 5, 6, 7], topics: 'école, devoirs, lecture, sciences, histoires, jeux de logique', age: 10 };

const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

/** L'enfant peut-il utiliser CLARA maintenant ? Gère les plages qui passent minuit. */
export function inChildHours(child, now = new Date()) {
  if (!child?.on) return true;
  const c = { ...DEFAULT_CHILD, ...child };
  const dow = now.getDay() === 0 ? 7 : now.getDay();
  const cur = now.getHours() * 60 + now.getMinutes();
  const a = toMin(c.from); const b = toMin(c.to);
  if (a === b) return c.days.includes(dow);
  if (a < b) return c.days.includes(dow) && cur >= a && cur < b;
  const prev = dow === 1 ? 7 : dow - 1; // plage de nuit : avant minuit le jour même, après minuit le lendemain
  return (cur >= a && c.days.includes(dow)) || (cur < b && c.days.includes(prev));
}

/** Consignes ajoutées au prompt système pour un enfant. */
export function childPrompt(child, name = '') {
  const c = { ...DEFAULT_CHILD, ...child };
  return `\n\nPROFIL ENFANT${name ? ` (${name})` : ''}, environ ${c.age} ans. Règles strictes :
- Langage simple, bienveillant et encourageant, phrases courtes, adapté à son âge.
- Sujets encouragés : ${c.topics}. Pour les devoirs, guide-le pas à pas avec des questions plutôt que de donner directement la réponse.
- Refuse avec douceur tout contenu violent, sexuel, effrayant, dangereux, haineux, les jeux d'argent, l'alcool, les drogues, et ce qui n'est pas de son âge ; propose d'en parler avec un parent.
- Ne demande jamais d'informations personnelles (adresse, école, photos, mots de passe) et conseille de ne pas en donner en ligne.
- S'il exprime de la tristesse, de la peur, du harcèlement ou un danger, réponds avec chaleur et encourage-le à en parler tout de suite à un adulte de confiance ; en cas d'urgence en France : 119 (enfance en danger) ou 112.
- Tu ne peux ni chercher sur Internet, ni ouvrir de fichiers, ni lancer de programmes.`;
}

const SENSITIVE = [
  ['détresse', /(triste|pleur|peur|seul|harcel|on se moque|me tape|frapp|mourir|suicid|me faire du mal|personne ne m.aime|déprim)/i],
  ['violence', /(arme|tuer|sang|bagarre|guerre|attentat|couteau|pistolet)/i],
  ['adulte', /(sexe|sexy|porno|nu(e|s)? |embrass|amoureux d.un adulte)/i],
  ['danger', /(drogue|alcool|cigarette|vape|fugue|rencontrer quelqu.un d.internet|mot de passe|adresse|argent|carte bancaire)/i],
];
/** Thème sensible repéré dans une question (pour alerter les parents), ou null. */
export const flagOf = (text) => SENSITIVE.find(([, re]) => re.test(String(text || '')))?.[0] || null;

/** Ajoute une entrée au journal (clé globale `childReports` : { [profileId]: [{ at, q, flag }] }), 300 max par enfant. */
export function addReport(reports = {}, profileId, text, now = Date.now()) {
  const q = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!q) return reports;
  const list = [{ at: now, q, flag: flagOf(q) }, ...(reports[profileId] || [])].slice(0, 300);
  return { ...reports, [profileId]: list };
}

const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Résumé pour les parents sur `days` jours : questions par jour, thèmes sensibles. */
export function childSummary(entries = [], now = Date.now(), days = 7) {
  const since = now - days * 86400000;
  const recent = entries.filter((e) => e.at >= since);
  const perDay = {};
  for (const e of recent) perDay[dayKey(e.at)] = (perDay[dayKey(e.at)] || 0) + 1;
  const flagged = recent.filter((e) => e.flag);
  return { total: recent.length, perDay, flagged, text: recent.length ? `${recent.length} question${recent.length > 1 ? 's' : ''} sur ${days} jours${flagged.length ? `, dont ${flagged.length} sur un sujet sensible` : ''}.` : `Aucune question sur ${days} jours.` };
}
