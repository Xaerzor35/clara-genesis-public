// Réponses de CLARA : style, niveau de détail, mode de conversation, lecture à voix haute et avancement. Logique pure.

export const REPLY_STYLES = [
  { id: 'naturel', label: 'Naturel', hint: 'Simple et chaleureux', rule: '' },
  { id: 'pedagogique', label: 'Pédagogique', hint: 'Expliqué pas à pas, avec un exemple', rule: 'explique comme à un élève : une idée à la fois, des mots simples, un exemple concret, et vérifie à la fin que c’est clair.' },
  { id: 'formel', label: 'Formel', hint: 'Vouvoiement, ton professionnel', rule: 'ton professionnel et posé, vouvoiement, phrases complètes, sans familiarité ni émoji.' },
  { id: 'creatif', label: 'Créatif', hint: 'Imagé, avec des idées inattendues', rule: 'ton vivant et imagé ; propose des pistes originales et des comparaisons parlantes, sans perdre l’exactitude.' },
];

export const DETAIL_LEVELS = [
  { id: 'concis', label: 'Concis', hint: 'L’essentiel en quelques lignes', rule: 'va droit au but : l’essentiel en 3 à 5 lignes, sans introduction ni conclusion.' },
  { id: 'standard', label: 'Standard', hint: 'Équilibré', rule: '' },
  { id: 'approfondi', label: 'Approfondi', hint: 'Complet, avec les nuances', rule: 'réponse complète : contexte, étapes détaillées, nuances, limites et exemples, organisée avec des titres courts.' },
];

export const CHAT_MODES = [
  { id: 'libre', label: 'Dialogue libre', hint: 'Conversation naturelle sur tous les sujets', rule: '' },
  { id: 'apprentissage', label: 'Apprentissage', hint: 'Explications, quiz et révisions', rule: 'aide l’utilisateur à apprendre : explique, puis pose UNE question de quiz à la fois et corrige sa réponse avec bienveillance avant de passer à la suite.' },
  { id: 'idees', label: 'Idées', hint: 'Remue-méninges et propositions', rule: 'remue-méninges : propose plusieurs idées variées et numérotées, dont au moins une audacieuse, puis demande lesquelles creuser.' },
  { id: 'pas-a-pas', label: 'Pas à pas', hint: 'Une étape à la fois, avec vous', rule: 'guide une seule étape à la fois : donne l’étape, puis attends que l’utilisateur dise qu’elle est faite avant la suivante.' },
  { id: 'collaboratif', label: 'Collaboratif', hint: 'Construire et décider ensemble', rule: 'travaille avec l’utilisateur comme une coéquipière : reformule l’objectif, propose des options avec leurs avantages et inconvénients, et laisse-le décider.' },
];

export const REPLY_LANGS = [
  { id: 'fr', label: 'Toujours en français', hint: 'Même si vous écrivez dans une autre langue', rule: '' },
  { id: 'question', label: 'Dans la langue de la question', hint: 'Elle répond comme vous écrivez', rule: 'réponds dans la langue du dernier message de l’utilisateur (en français s’il écrit en français).' },
];

const ruleOf = (list, id) => list.find((x) => x.id === id)?.rule || '';

/** Consignes à ajouter au prompt système. Vide quand tout est sur les réglages par défaut. */
export function styleRules(s = {}) {
  const lines = [
    ['Style', ruleOf(REPLY_STYLES, s.replyStyle)],
    ['Détail', ruleOf(DETAIL_LEVELS, s.replyDetail)],
    ['Mode', ruleOf(CHAT_MODES, s.chatMode)],
    ['Langue', ruleOf(REPLY_LANGS, s.replyLang)],
  ].filter(([, rule]) => rule).map(([name, rule]) => `- ${name} : ${rule}`);
  return lines.length ? `Façon de répondre choisie par l’utilisateur :\n${lines.join('\n')}` : '';
}

/** Ajuster une réponse : la demande envoyée à la suite, dans la même discussion. */
export const REFINES = [
  { id: 'court', label: 'Plus court', prompt: 'Reprends ta dernière réponse en plus court : garde seulement l’essentiel.' },
  { id: 'detail', label: 'Plus détaillé', prompt: 'Développe ta dernière réponse : plus de détails, d’étapes et d’exemples.' },
  { id: 'simple', label: 'Plus simple', prompt: 'Réexplique ta dernière réponse plus simplement, avec des mots de tous les jours et un exemple.' },
  { id: 'points', label: 'En 3 points', prompt: 'Résume ta dernière réponse en 3 points clés, une ligne chacun.' },
  { id: 'reformuler', label: 'Reformuler', prompt: 'Reformule ta dernière réponse autrement, sans changer le fond.' },
];
export const refinePrompt = (id) => REFINES.find((r) => r.id === id)?.prompt || '';

/** Volume de la voix, de 0,1 à 1 (1 par défaut). */
export function voiceVolume(s = {}) {
  const v = Number(s.voiceVolume ?? 1);
  return Number.isFinite(v) ? Math.min(1, Math.max(0.1, v)) : 1;
}

export const VOICE_RATES = [0.75, 1, 1.25];

/** Durée de lecture estimée, en secondes : 2,5 mots par seconde à la vitesse normale. Le code n'est pas lu. */
export function speechSeconds(text, rate = 1) {
  const words = String(text || '').replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(Boolean).length;
  return words ? Math.round(words / (2.5 * (rate || 1))) : 0;
}

/** Avancement affiché pendant le travail : monte à chaque étape sans jamais atteindre la fin (le nombre d'étapes n'est pas connu). */
export const workProgress = (steps = []) => (steps.length ? Math.min(0.95, 1 - 0.62 ** steps.length) : 0);

const tookText = (ms) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`;
};
/** « Terminé en 12 s · 3 étapes ». */
export function doneLine({ ms, steps = [] } = {}) {
  if (!ms) return '';
  const n = steps.length;
  return `Terminé en ${tookText(ms)}${n ? ` · ${n} étape${n > 1 ? 's' : ''}` : ''}`;
}

export const CHAT_TIPS = [
  'Dites ce que vous voulez obtenir et pour quoi faire.',
  'Précisez le format : liste, tableau, courriel, 3 lignes…',
  'Donnez un exemple de ce qui vous plaît.',
  'Ajoutez les contraintes : date, budget, durée, ton.',
  'Pas tout à fait ça ? Demandez de reformuler ou de compléter.',
];
