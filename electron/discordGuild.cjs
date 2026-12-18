// Discord, partie pure et testable : commandes « / », réglages des salons, tri des messages d'un serveur.
const SNOWFLAKE = /^\d{15,22}$/;
const INTENT = { GUILDS: 1, GUILD_MESSAGES: 1 << 9, DIRECT_MESSAGES: 1 << 12, MESSAGE_CONTENT: 1 << 15 };

const opt = (name, description, required = false, extra = {}) => ({ type: 3, name, description, required, max_length: 1500, ...extra });
/** Commandes enregistrées auprès de Discord (types : 3 = texte, 4 = entier). */
const COMMANDS = [
  { name: 'clara', description: 'Poser une question à CLARA', options: [opt('question', 'Votre question', true)] },
  { name: 'tache', description: 'Ajouter une tâche', options: [opt('titre', 'Ce qu’il faut faire', true), opt('echeance', 'demain, vendredi, 24/12…')] },
  { name: 'taches', description: 'Voir les tâches à faire' },
  { name: 'agenda', description: 'Voir l’agenda', options: [opt('jour', 'Période', false, { max_length: undefined, choices: [{ name: 'aujourd’hui', value: 'aujourdhui' }, { name: 'demain', value: 'demain' }, { name: '7 jours', value: 'semaine' }] })] },
  { name: 'rappel', description: 'Programmer un rappel', options: [opt('texte', 'Le rappel', true), opt('quand', '18h30, demain 9h, 24/12 14:00, dans 20 min', true)] },
  { name: 'note', description: 'Créer une note', options: [opt('texte', 'Contenu de la note', true)] },
  { name: 'courses', description: 'Ajouter à la liste de courses', options: [opt('articles', 'lait, pain, œufs', true)] },
  { name: 'meteo', description: 'Demander la météo (mode Web activé dans CLARA)', options: [opt('ville', 'Ville', true)] },
].map((c) => ({ type: 1, contexts: [0, 1], integration_types: [0, 1], ...c }));

const EMPTY_SALONS = { guild: '', mention: true, notes: '', news: '', notifyInNews: false, morning: '' };
/** Réglages des salons, nettoyés (identifiants Discord valides seulement). */
function cleanSalons(v = {}) {
  const id = (x) => (SNOWFLAKE.test(String(x || '')) ? String(x) : '');
  const guild = id(v.guild);
  const news = guild ? id(v.news) : '';
  return {
    guild, news, notes: guild ? id(v.notes) : '', mention: v.mention !== false, notifyInNews: !!v.notifyInNews && !!news,
    morning: news && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.morning || '') ? v.morning : '',
  };
}

/** Intentions à demander : le contenu des messages (intention privilégiée) seulement si un salon de notes est choisi. */
function intentsFor(salons, contentDenied = false) {
  const s = cleanSalons(salons);
  return INTENT.DIRECT_MESSAGES | (s.guild ? INTENT.GUILDS | INTENT.GUILD_MESSAGES : 0) | (s.notes && !contentDenied ? INTENT.MESSAGE_CONTENT : 0);
}

/**
 * Que faire d'un message de serveur ? null = l'ignorer. Seuls le serveur choisi et les personnes reliées comptent.
 * { kind: 'note' | 'ask', text }
 */
function routeGuild(m, salons, users = [], botId = '') {
  const s = cleanSalons(salons);
  if (!s.guild || m.guild_id !== s.guild || m.author?.bot || !users.some((u) => u.id === m.author?.id)) return null;
  const mentioned = !!botId && (m.mentions || []).some((u) => u.id === botId);
  const text = String(m.content || '').replace(new RegExp(`<@!?${botId || 'x'}>`, 'g'), ' ').replace(/[ \t]+/g, ' ').trim();
  if (s.notes && m.channel_id === s.notes && !mentioned) return text ? { kind: 'note', text } : null;
  if (s.mention && mentioned && (text || m.attachments?.length)) return { kind: 'ask', text };
  return null;
}

/** Options d'une commande → objet simple { titre: '…' }. */
const optionsOf = (data) => Object.fromEntries((data?.options || []).map((o) => [o.name, o.value]));
/** Boutons CLARA [{ id, label, style? }] → composants Discord (5 par ligne, 5 lignes au plus). */
function components(buttons = []) {
  const rows = [];
  for (let i = 0; i < Math.min(buttons.length, 25); i += 5) {
    rows.push({ type: 1, components: buttons.slice(i, i + 5).map((b) => ({ type: 2, style: b.style === 'ok' ? 3 : 2, label: String(b.label).slice(0, 80), custom_id: String(b.id).slice(0, 100) })) });
  }
  return rows;
}
/** Propose les salons d'après leur nom (annonces, notes). */
function guessSalons(channels = []) {
  const find = (re) => channels.find((c) => re.test(c.name))?.id || '';
  return { notes: find(/^(notes?|idées?|memos?)/i), news: find(/^(annonces?|news|infos?)/i) };
}

module.exports = { COMMANDS, EMPTY_SALONS, INTENT, cleanSalons, intentsFor, routeGuild, optionsOf, components, guessSalons };
