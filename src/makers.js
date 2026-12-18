// v2.15 : logique pure de l'atelier d'écriture, du livre audio, de la traduction, du diaporama,
// des mémoires de famille, de l'aide aux devoirs et de la recherche de fichiers. Testée sans Electron.

/* ---------- Atelier d'écriture ---------- */
export const wordCount = (s) => (String(s || '').match(/[\p{L}\p{N}’'-]+/gu) || []).length;
export const projectWords = (p) => (p.chapters || []).reduce((t, c) => t + wordCount(c.text), 0);

export const WRITING_ACTIONS = {
  continuer: 'Continue le texte (environ 250 mots) dans le même style, le même temps et le même point de vue. Ne répète pas la fin, renvoie seulement la suite.',
  reformuler: 'Réécris le passage pour qu’il soit plus fluide et plus vivant, sans changer le sens ni les faits. Renvoie seulement le texte réécrit.',
  relire: 'Relis le chapitre comme un éditeur : fautes, répétitions, phrases lourdes, incohérences avec le plan et les personnages. Réponds par une liste courte et précise (citation → suggestion). Ne réécris pas tout.',
  coherence: 'Vérifie la cohérence de ce chapitre avec le plan et les personnages : noms, âges, lieux, chronologie, caractère. Liste seulement les problèmes trouvés (ou « Aucune incohérence repérée. »).',
};
export function writingPrompt(action, project, chapter, selection = '') {
  const ctx = [`Projet : « ${project.title} »${project.genre ? ` (${project.genre})` : ''}.`,
    project.plan ? `Plan :\n${project.plan.slice(0, 3000)}` : '',
    project.characters ? `Personnages et lieux :\n${project.characters.slice(0, 2000)}` : '',
    `Chapitre en cours : « ${chapter.title} ».`].filter(Boolean).join('\n\n');
  const text = selection || chapter.text || '';
  const tail = action === 'continuer' ? text.slice(-4000) : text.slice(0, 12000);
  return `${ctx}\n\nConsigne : ${WRITING_ACTIONS[action]}\n\nTexte :\n${tail}`;
}
export const outlinePrompt = (idea, n = 10) => `Propose le plan d’un livre à partir de cette idée : « ${idea} ». Réponds UNIQUEMENT en JSON : {"titre": "...", "chapitres": [{"titre": "...", "resume": "2 phrases"}]} avec ${n} chapitres environ.`;
export function parseOutline(j) {
  const ch = Array.isArray(j?.chapitres) ? j.chapitres : [];
  return { title: String(j?.titre || '').slice(0, 120), chapters: ch.slice(0, 60).map((c, i) => ({ title: String(c.titre || `Chapitre ${i + 1}`).slice(0, 120), summary: String(c.resume || '').slice(0, 500) })) };
}
/** Manuscrit en Markdown (export Word). */
export const manuscriptMarkdown = (p) => (p.chapters || []).map((c) => `## ${c.title}\n\n${String(c.text || '').trim()}`).join('\n\n');

/* ---------- Livre audio ---------- */
const CH_RE = /^\s*((chapitre|chapter|partie|livre|prologue|épilogue|epilogue)\b[^\n]{0,80}|[IVXLC]{1,6}\.?\s*$|\d{1,3}\.?\s*$)/i;
/** Coupe un texte brut (PDF, TXT) en chapitres d'après les titres « Chapitre 3 », « II », « Prologue »… ; sinon par tranches. */
export function splitChapters(text, max = 20000) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = []; let cur = { title: 'Début', lines: [] };
  for (const l of lines) {
    if (CH_RE.test(l) && l.trim().length <= 90) {
      if (cur.lines.join(' ').trim().length > 300) { out.push(cur); cur = { title: l.trim(), lines: [] }; } else cur.title = l.trim();
    } else cur.lines.push(l);
  }
  out.push(cur);
  let chapters = out.map((c) => ({ title: c.title, text: c.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() })).filter((c) => c.text.length > 40);
  if (chapters.length <= 1) {
    const t = chapters[0]?.text || '';
    chapters = [];
    for (let i = 0, n = 1; i < t.length; n++) {
      let end = Math.min(t.length, i + max);
      if (end < t.length) { const cut = t.lastIndexOf('\n\n', end); if (cut > i + max * 0.5) end = cut; }
      chapters.push({ title: `Partie ${n}`, text: t.slice(i, end).trim() });
      i = end;
    }
  }
  return chapters;
}
/** Morceaux de texte pour la synthèse vocale (phrases entières, `max` caractères). */
export function ttsChunks(text, max = 500) {
  const sentences = String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]+["»”)]*\s*|[^.!?…]+$/g) || [];
  const out = []; let cur = '';
  for (const s of sentences) {
    if ((cur + s).length > max && cur) { out.push(cur.trim()); cur = ''; }
    if (s.length > max) { for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max).trim()); continue; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}
/** Lit un WAV PCM 16 bits (base64 ou Uint8Array) : { sampleRate, channels, samples: Int16Array }. */
export function parseWav(input) {
  const bytes = typeof input === 'string' ? Uint8Array.from(atob(input), (c) => c.charCodeAt(0)) : input;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 12; let sampleRate = 22050; let channels = 1; let bits = 16;
  while (p + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
    const size = dv.getUint32(p + 4, true);
    if (id === 'fmt ') { channels = dv.getUint16(p + 10, true); sampleRate = dv.getUint32(p + 12, true); bits = dv.getUint16(p + 22, true); }
    if (id === 'data') {
      if (bits !== 16) throw new Error('WAV non pris en charge (16 bits seulement).');
      const len = Math.min(size, bytes.length - p - 8) >> 1;
      const samples = new Int16Array(len);
      for (let i = 0; i < len; i++) samples[i] = dv.getInt16(p + 8 + i * 2, true);
      return { sampleRate, channels, samples };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('WAV sans données audio.');
}
export const trackName = (i, title) => `${String(i + 1).padStart(2, '0')} - ${String(title || 'Chapitre').replace(/[\\/:*?"<>|]/g, '').slice(0, 60)}.mp3`;

/* ---------- Traduction de documents ---------- */
export const DOC_LANGS = { fr: 'français', en: 'anglais', es: 'espagnol', de: 'allemand', it: 'italien', pt: 'portugais', nl: 'néerlandais' };
/** Découpe un Markdown en blocs (≤ max caractères) sans couper un paragraphe, un tableau ni une liste. */
export function splitMarkdown(md, max = 2500) {
  const blocks = String(md || '').replace(/\r/g, '').split(/\n{2,}/);
  const out = []; let cur = '';
  for (const b of blocks) {
    if (cur && (cur.length + b.length + 2 > max || /^#{1,3} /.test(b))) { out.push(cur); cur = ''; }
    cur = cur ? `${cur}\n\n${b}` : b;
  }
  if (cur.trim()) out.push(cur);
  return out.filter((x) => x.trim());
}
export const translateDocSystem = (lang) => `Tu es traducteur professionnel. Traduis en ${DOC_LANGS[lang] || lang} le Markdown fourni. `
  + 'Garde EXACTEMENT la structure : titres (#), listes (-), tableaux (|), gras (**), italique (*), sauts de ligne, nombres, noms propres et liens. '
  + 'Ne commente pas, n’ajoute rien, ne résume pas : renvoie seulement la traduction.';
/** Nettoie la réponse du modèle (bloc ```markdown``` éventuel). */
export const cleanTranslation = (s) => String(s || '').replace(/^\s*```(?:markdown|md)?\s*\n/i, '').replace(/\n```\s*$/, '').trim();

/* ---------- Diaporama ---------- */
export const deckPrompt = (text, n = 8, audience = '') => `Prépare une présentation PowerPoint de ${n} diapositives${audience ? ` pour ${audience}` : ''} à partir du contenu ci-dessous. `
  + 'Réponds UNIQUEMENT en JSON : {"titre": "...", "sous_titre": "...", "diapos": [{"titre": "titre court", "points": ["3 à 5 points de 12 mots maximum"], "notes": "ce que l’orateur dit, 3 à 5 phrases"}]}.\n\nContenu :\n'
  + String(text || '').slice(0, 14000);
export function normalizeDeck(j) {
  const slides = (Array.isArray(j?.diapos) ? j.diapos : []).slice(0, 40).map((d) => ({
    title: String(d?.titre || '').slice(0, 100),
    bullets: (Array.isArray(d?.points) ? d.points : []).map((p) => String(p).slice(0, 160)).filter(Boolean).slice(0, 7),
    notes: String(d?.notes || '').slice(0, 1500),
  })).filter((d) => d.title || d.bullets.length);
  return slides.length ? { title: String(j?.titre || 'Présentation').slice(0, 120), subtitle: String(j?.sous_titre || '').slice(0, 160), slides } : null;
}

const plain = (t) => String(t).replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
const sentences = (t) => (plain(t).match(/[^.!?]+[.!?]*/g) || []).map((x) => x.trim()).filter(Boolean);
const emptySlide = (title = '') => ({ title, bullets: [], notes: '' });
/** Diaporama tiré d'une réponse, sans IA : un titre (#, ##, ###) = une diapo ; listes = points ; texte = phrases. */
export function deckFromMarkdown(md, fallbackTitle = 'Présentation') {
  const lines = String(md || '').replace(/```[\s\S]*?```/g, '').split(/\r?\n/);
  let title = ''; let subtitle = ''; const slides = []; let cur = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^(#{1,3})\s+(.+)/);
    if (h) {
      if (h[1] === '#' && !title && !slides.length && !cur) { title = plain(h[2]); continue; }
      cur = emptySlide(plain(h[2]).slice(0, 100)); slides.push(cur); continue;
    }
    const item = line.match(/^(?:[-*•]|\d+[.)])\s+(.+)/);
    const points = item ? [plain(item[1])] : sentences(line);
    if (!cur) {
      if (title && !subtitle && !item) { subtitle = plain(line).slice(0, 160); continue; }
      cur = emptySlide(); slides.push(cur);
    }
    for (const p of points) {
      // Diapo pleine : la suite part sur une nouvelle diapo (même titre + « (suite) »), rien n'est perdu.
      if (cur.bullets.length >= (cur.title ? 6 : 5)) { cur = emptySlide(cur.title ? `${cur.title.replace(/ \(suite\)$/, '')} (suite)`.slice(0, 100) : ''); slides.push(cur); }
      cur.bullets.push(p.slice(0, 160));
    }
  }
  const kept = slides.filter((s) => s.title || s.bullets.length).slice(0, 40)
    .map((s) => ({ ...s, bullets: s.bullets.slice(0, 7) }));
  return kept.length ? { title: (title || fallbackTitle).slice(0, 120), subtitle, slides: kept } : null;
}

/* ---------- Mémoires de famille ---------- */
export const STORY_QUESTIONS = [
  'Où avez-vous grandi ? Décrivez la maison de votre enfance.',
  'Quel est votre plus beau souvenir d’école ?',
  'Comment avez-vous rencontré votre conjoint ?',
  'Quel a été votre premier travail ?',
  'Racontez une fête de famille dont vous vous souvenez.',
  'Qu’est-ce que vos parents vous ont appris de plus important ?',
  'Quel moment de votre vie referiez-vous si vous pouviez ?',
  'Quel conseil donneriez-vous à vos petits-enfants ?',
];
export const storyPrompt = (transcript, who = '', question = '') => `Voici la transcription brute d’un enregistrement où ${who || 'un proche'} raconte un souvenir${question ? ` (question : « ${question} »)` : ''}. `
  + 'Réécris-le en un récit fluide à la première personne, fidèle aux faits et aux mots de la personne (garde ses expressions), sans rien inventer. '
  + 'Retire les hésitations et répétitions. Donne un titre court sur la première ligne précédé de « # ».\n\nTranscription :\n' + String(transcript || '').slice(0, 20000);
export function parseStory(text) {
  const t = String(text || '').trim();
  const m = t.match(/^#+\s*(.+)\n+/);
  return m ? { title: m[1].trim().slice(0, 120), body: t.slice(m[0].length).trim() } : { title: 'Souvenir', body: t };
}
/** Livre de famille en Markdown, regroupé par conteur puis par date. */
export function familyBook(stories = [], title = 'Notre histoire de famille') {
  const by = {};
  for (const s of [...stories].sort((a, b) => (a.date || '').localeCompare(b.date || ''))) (by[s.who || 'La famille'] ||= []).push(s);
  return [`*${title}*`, ...Object.entries(by).map(([who, list]) => `# ${who}\n\n${list.map((s) => `## ${s.title}\n\n${s.body}`).join('\n\n')}`)].join('\n\n');
}

/* ---------- Aide aux devoirs ---------- */
export const HOMEWORK_LEVELS = ['CP', 'CE1', 'CE2', 'CM1', 'CM2', '6e', '5e', '4e', '3e', 'Seconde', 'Première', 'Terminale'];
export const tutorSystem = (level = '', name = '') => `Tu es un tuteur bienveillant pour ${name || 'un élève'}${level ? ` en ${level}` : ''}. `
  + 'RÈGLE ABSOLUE : ne donne JAMAIS la réponse finale ni la solution complète, même si on insiste. '
  + 'Explique la notion avec des mots simples adaptés au niveau, découpe en petites étapes, pose UNE question à la fois pour faire réfléchir, donne un indice si l’élève bloque, '
  + 'et félicite quand il trouve. Si l’élève propose une réponse, dis seulement si elle est juste ou où chercher l’erreur. Réponds en français, phrases courtes.';
export const homeworkFirst = 'Voici la photo de mon exercice. Lis l’énoncé, dis-moi en une phrase ce qu’on me demande, explique la notion utile, puis pose-moi la première question pour commencer. Ne donne pas la réponse.';
/** Garde-fou : la réponse du tuteur semble-t-elle donner directement le résultat ? */
export const looksLikeAnswer = (s) => /(la (bonne )?réponse est|le résultat est|la solution est|réponse\s*:)\s*\S/i.test(String(s || ''));

/* ---------- Contrôle du PC ---------- */
export const PC_ACTIONS = {
  volume_plus: 'Monter le son', volume_moins: 'Baisser le son', muet: 'Couper / rétablir le son',
  lecture_pause: 'Lecture / pause de la musique', suivant: 'Piste suivante', precedent: 'Piste précédente',
  luminosite: 'Régler la luminosité (0-100)', tout_reduire: 'Réduire toutes les fenêtres', reduire: 'Réduire un programme', fermer: 'Fermer un programme (il propose d’enregistrer)',
  forcer_fermeture: 'Fermer de force sans enregistrer (confirmation)', verrouiller: 'Verrouiller la session',
  veille: 'Mettre en veille (confirmation)', eteindre: 'Éteindre (confirmation, 60 s)', redemarrer: 'Redémarrer (confirmation, 60 s)', annuler_extinction: 'Annuler l’extinction',
};
export const PC_CONFIRM = ['forcer_fermeture', 'veille', 'eteindre', 'redemarrer'];

/* ---------- Recherche de fichiers ---------- */
export const fileDocText = (f, excerpt = '') => `${f.name.replace(/[_-]+/g, ' ')}\nDossier : ${f.dir || '.'}\n${String(excerpt || '').replace(/\s+/g, ' ').slice(0, 1200)}`;
/** Fichiers à (ré)indexer : nouveaux ou modifiés. Renvoie { todo, keep } (keep = entrées encore valides). */
export function indexDiff(index = [], files = []) {
  const prev = new Map(index.map((d) => [d.path, d]));
  const todo = []; const keep = [];
  for (const f of files) {
    const d = prev.get(f.path);
    if (d && d.mtime === f.mtime) keep.push(d); else todo.push(f);
  }
  return { todo, keep };
}
/** Entrées de l'index au format attendu par rankPassages. */
export const indexDocs = (index = []) => index.map((d) => ({ id: d.path, title: d.name, chunks: [{ text: d.text }] }));
