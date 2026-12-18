// Apparence de CLARA : 16 humeurs (charte « UI Design System 2.0 »).
/** Les 16 humeurs de CLARA (planches « 8 positions & humeurs » et « 8 autres positions & humeurs », charte 2.0). */
export const CLARA_MOODS = [
  { id: 'confiante', label: 'Confiante', hint: 'Détermination · Leadership' },
  { id: 'bienveillante', label: 'Bienveillante', hint: 'Accueil · Écoute · Empathie' },
  { id: 'analytique', label: 'Analytique', hint: 'Analyse · Réflexion · Logique' },
  { id: 'curieuse', label: 'Curieuse', hint: 'Découverte · Exploration' },
  { id: 'enthousiaste', label: 'Enthousiaste', hint: 'Énergie · Réussite' },
  { id: 'serieuse', label: 'Sérieuse', hint: 'Rigueur · Fiabilité' },
  { id: 'apaisee', label: 'Apaisée', hint: 'Calme · Sérénité' },
  { id: 'complice', label: 'Complice', hint: 'Humour · Proximité' },
  { id: 'inspiree', label: 'Inspirée', hint: 'Créativité · Idées' },
  { id: 'attentive', label: 'Attentive', hint: 'Écoute active · Concentration' },
  { id: 'reconfortante', label: 'Réconfortante', hint: 'Soutien · Confiance' },
  { id: 'determinee', label: 'Déterminée', hint: 'Ambition · Objectif' },
  { id: 'surprise', label: 'Surprise', hint: 'Étonnement · Imprévu' },
  { id: 'reflechie', label: 'Réfléchie', hint: 'Planification · Stratégie' },
  { id: 'vigilante', label: 'Vigilante', hint: 'Surveillance · Protection' },
  { id: 'joyeuse', label: 'Joyeuse', hint: 'Joie · Bonne humeur' },
];
const MOOD_IDS = new Set(CLARA_MOODS.map((m) => m.id));
/** Anciennes expressions (v1–v2.6) → humeur équivalente. */
const LEGACY = { sourire: 'bienveillante', neutre: 'confiante', joie: 'joyeuse', serieuse: 'serieuse', surprise: 'surprise', determination: 'determinee', tristesse: 'reconfortante', clin: 'complice' };
export const moodId = (id) => (MOOD_IDS.has(id) ? id : LEGACY[id] || 'bienveillante');
export const moodSrc = (id) => `./assets/clara/mood-${moodId(id)}.webp`;

/** Poses d'état (planche n°08), en buste avec un geste : mode mains libres. `pos` = cadrage horizontal dans le portrait. */
export const CLARA_POSES = [
  { id: 'veille', label: 'En veille', pos: '42%' },
  { id: 'ecoute', label: 'À l’écoute', pos: '50%' },
  { id: 'traitement', label: 'Au travail', pos: '45%' },
  { id: 'reponse', label: 'Répond', pos: '58%' },
  { id: 'alerte', label: 'Alerte', pos: '58%' },
  { id: 'terminee', label: 'Terminé', pos: '55%' },
];
const POSE_IDS = new Set(CLARA_POSES.map((p) => p.id));
export const claraPoseSrc = (id) => `./assets/clara/pose-${POSE_IDS.has(id) ? id : 'ecoute'}.webp`;
export const POSE_DONE_MS = 2500;
/** Pose du HUD selon sa phase. `doneAgo` : millisecondes depuis la fin de la dernière réponse. */
export function hudPose({ phase, error = false, idle = false, doneAgo = Infinity } = {}) {
  if (error) return 'alerte';
  if (phase === 'speaking') return 'reponse';
  if (phase === 'thinking' || phase === 'transcribing') return 'traitement';
  if (phase === 'paused' || idle) return 'veille';
  return doneAgo < POSE_DONE_MS ? 'terminee' : 'ecoute';
}
/** Image du visage de CLARA (humeur, ou ancienne expression convertie). */
export const faceSrc = moodSrc;

/** Humeur à montrer selon le contexte (mains libres, alertes, réussites, accueil…). */
export const MOOD_FOR = {
  listening: 'attentive', transcribing: 'reflechie', thinking: 'analytique', speaking: 'bienveillante', paused: 'apaisee',
  idle: 'confiante', success: 'joyeuse', goal: 'determinee', alert: 'vigilante', warning: 'serieuse', error: 'surprise',
  comfort: 'reconfortante', idea: 'inspiree', explore: 'curieuse', fun: 'complice', celebrate: 'enthousiaste',
  morning: 'confiante', evening: 'apaisee',
};

/** Humeur d'accueil selon l'heure et l'état du PC / de la journée. */
export function greetingMood({ hour = new Date().getHours(), alert = false, done = 0 } = {}) {
  if (alert) return 'vigilante';
  if (done >= 3) return 'joyeuse';
  if (hour < 11) return 'confiante';
  if (hour >= 20) return 'apaisee';
  if (hour >= 14 && hour < 17) return 'inspiree';
  return 'bienveillante';
}

/** Couleurs d'accent proposées : [hex, hex clair, r g b]. */
export const ACCENTS = {
  orange: ['#ff7a00', '#ffb347', '255, 122, 0', 'Orange Genesis'],
  bleu: ['#3b82f6', '#8fb8ff', '59, 130, 246', 'Bleu'],
  cyan: ['#00d1ff', '#7ae6ff', '0, 209, 255', 'Cyan'],
  violet: ['#8b5cf6', '#bda5ff', '139, 92, 246', 'Violet'],
  vert: ['#22c55e', '#86e5a9', '34, 197, 94', 'Vert'],
  rose: ['#ec4899', '#f7a3cf', '236, 72, 153', 'Rose'],
};

/** Ambiances : fond, cartes et lueurs (variables CSS `html[data-ambience]`). prev / light = [fond, carte, lueur] en thème sombre / clair, à garder identiques au CSS. */
export const AMBIENCES = {
  genesis: { label: 'Genesis', hint: 'Noir et bleu nuit', hintLight: 'Gris clair, lueur d’accent', prev: ['#0b0b0f', '#111827', '#ff7a00'], light: ['#eef1f5', '#ffffff', '#ff7a00'] },
  orbite: { label: 'Orbite', hint: 'Bleu profond, lueur cyan', hintLight: 'Bleu pâle, lueur cyan', prev: ['#050b18', '#0c1c36', '#00d1ff'], light: ['#e6eef8', '#ffffff', '#00d1ff'] },
  aurore: { label: 'Aurore', hint: 'Violet et vert boréal', hintLight: 'Lilas et vert pâle', prev: ['#0c0a18', '#1a1533', '#3ddc97'], light: ['#eeebf7', '#ffffff', '#3ddc97'] },
  graphite: { label: 'Graphite', hint: 'Gris neutre, sans lueur', prev: ['#121314', '#1e2022', '#8b9096'], light: ['#ececed', '#ffffff', '#ececed'] },
};

export const resolveTheme = (t) => (t === 'auto' ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : (t || 'dark'));

/** Applique l'apparence choisie au document (thème, accent, taille du texte, accessibilité). */
export function applyAppearance(s) {
  const root = document.documentElement;
  const theme = resolveTheme(s.theme);
  root.dataset.theme = theme;
  root.dataset.ambience = AMBIENCES[s.ambience] ? s.ambience : 'genesis';
  root.dataset.contrast = String(!!s.highContrast);
  root.dataset.reduceMotion = String(!!s.reduceMotion);
  const [a, a2, rgb] = ACCENTS[s.accent] || ACCENTS.orange;
  root.style.setProperty('--orange', a);
  root.style.setProperty('--orange-2', a2);
  root.style.setProperty('--accent-rgb', rgb);
  root.style.zoom = String(Number(s.textScale) || 1);
}
