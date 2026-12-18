// Savoir-faire de CLARA (inspiré des « skills » de Hermes Agent) : des méthodes réutilisables,
// appelées par « /nom » ou chargées par l'IA quand une demande y correspond. Logique pure, testable.

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** « Préparer mon briefing ! » → « preparer-mon-briefing » */
export const slugify = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'savoir-faire';

/** Nom unique (ajoute -2, -3… si besoin). */
export function uniqueSlug(name, skills, exceptId) {
  const base = slugify(name);
  let s = base;
  let i = 2;
  while (skills.some((k) => k.slug === s && k.id !== exceptId)) s = `${base}-${i++}`;
  return s;
}

export const activeSkills = (skills) => (skills || []).filter((k) => !k.pending && !k.archived);

/** Cherche un savoir-faire par nom (« /briefing », « briefing », « Briefing du matin »…). */
export function findSkill(skills, name) {
  const q = slugify(String(name || '').replace(/^\//, ''));
  const list = activeSkills(skills);
  return list.find((k) => k.slug === q) || list.find((k) => slugify(k.title) === q)
    || list.find((k) => k.slug.startsWith(q) || q.startsWith(k.slug)) || null;
}

/**
 * Commandes en tête de message : « /briefing /ton-pro rédige… » → { used: [briefing, ton-pro], rest: 'rédige…' }.
 * S'arrête au premier mot qui n'est pas un savoir-faire connu (un chemin « /c/… » n'est jamais avalé).
 */
export function parseSkillCommand(text, skills) {
  const used = [];
  let rest = String(text || '');
  for (let i = 0; i < 3; i++) {
    const m = /^\s*\/([a-z0-9][a-z0-9-]*)(?=\s|$)/i.exec(rest);
    if (!m) break;
    const k = activeSkills(skills).find((x) => x.slug === m[1].toLowerCase());
    if (!k) break;
    used.push(k);
    rest = rest.slice(m[0].length);
  }
  return { used, rest: rest.trim() };
}

/** Liste courte injectée dans le prompt système (nom + description seulement). */
export const skillsIndex = (skills, max = 25) => activeSkills(skills)
  .sort((a, b) => (b.uses || 0) - (a.uses || 0)).slice(0, max)
  .map((k) => `- /${k.slug} : ${k.description || k.title}`).join('\n');

/** Texte complet d'un savoir-faire, tel qu'on le donne au modèle. */
export const skillText = (k) => `Savoir-faire « ${k.title} » (/${k.slug})${k.description ? ` — ${k.description}` : ''}\n${k.body}`;

const words = (s) => new Set(norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3));
const overlap = (a, b) => { const A = words(a); const B = words(b); if (!A.size || !B.size) return 0; let n = 0; A.forEach((w) => B.has(w) && n++); return n / Math.min(A.size, B.size); };

/**
 * Entretien (le « curateur » de Hermes) : savoir-faire jamais ou plus utilisés, et doublons probables.
 * Renvoie { unused: [skill], duplicates: [[a, b]] }.
 */
export function curate(skills, now = Date.now(), days = 60) {
  const list = activeSkills(skills);
  const limit = days * 86400000;
  const unused = list.filter((k) => now - (k.lastUsed || k.created || now) > limit);
  const duplicates = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]; const b = list[j];
      if (overlap(`${a.title} ${a.description}`, `${b.title} ${b.description}`) >= 0.7 || overlap(a.body, b.body) >= 0.8) duplicates.push([a, b]);
    }
  }
  return { unused, duplicates };
}

/** Consigne pour faire rédiger un savoir-faire par le modèle à partir d'une source. */
export const learnPrompt = (source, hint = '') => `${hint ? `Objet : ${hint}\n\n` : ''}Source :\n"""\n${String(source).slice(0, 12000)}\n"""\n\n`
  + 'À partir de cette source, rédige un SAVOIR-FAIRE réutilisable : une méthode claire que tu pourras appliquer plus tard pour l’utilisateur. '
  + 'Synthétise (étapes, règles, points d’attention) ; ne recopie pas le texte. '
  + 'Réponds uniquement en JSON : {"titre": "court (5 mots max)", "description": "à quoi ça sert, une phrase", "etapes": "liste numérotée en Markdown"}';

/** Consigne de mise à jour de la fiche « Ce que CLARA sait de moi » à partir des souvenirs. */
export const profilePrompt = (name, current, memories) => `Fiche actuelle sur ${name} :\n"""\n${current || '(vide)'}\n"""\n\nSouvenirs enregistrés (${memories.length}) :\n${memories.map((m, i) => `${i + 1}. ${m.text}`).join('\n') || '(aucun)'}\n\n`
  + `Réécris la fiche « Ce que je sais de ${name} » en français. Règles :\n`
  + '- CHAQUE souvenir numéroté doit apparaître dans la fiche (reformulé brièvement) ; n’invente rien.\n'
  + '- Range-les sous ces titres en gras, dans cet ordre : **Identité et vie quotidienne** (logement, animaux, habitudes), **Proches**, **Travail et projets**, **Goûts et préférences**, **Santé et contraintes**, **Comment me répondre** (ton, longueur, format).\n'
  + '- N’écris PAS un titre qui n’a aucun élément (jamais « aucune information »).\n'
  + '- Garde ce que l’utilisateur a écrit lui-même dans la fiche actuelle, sauf si un souvenir plus récent le contredit.\n'
  + '- Des puces « - » courtes, 25 lignes maximum. Réponds uniquement avec la fiche.';

/** Retire les sections vides que certains modèles ajoutent malgré tout (« Aucune information… »). */
export function cleanProfile(text) {
  const blocks = String(text || '').trim().split(/\n(?=\s*(?:\*\*|#{1,4} ))/);
  return blocks.filter((b) => {
    // Contenu = ce qui suit le titre (sur la même ligne ou les suivantes)
    const body = b.replace(/^\s*(\*\*[^*\n]+\*\*\s*:?|#{1,4} [^\n]*)/, '').replace(/[-*•:\s]+/g, ' ').trim();
    return body.length > 0 && !/^(aucune?|pas d['’]|non (renseign|précis)|rien|n\/a|néant)/i.test(body);
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}