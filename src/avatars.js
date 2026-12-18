// Les 30 avatars de profil (planche « Avatars de profil — 30 identités pour tous les horizons »).
export const AVATAR_GROUPS = [
  { id: 'humain', label: 'Humains', desc: 'Des visages, des histoires, vos choix.' },
  { id: 'robot', label: 'Robots / IA', desc: "L'intelligence sous toutes ses formes." },
  { id: 'hybride', label: 'Hybrides', desc: 'Le meilleur des deux mondes.' },
];

const NAMES = [
  'Clara', 'Alex', 'Nova', 'Ethan', 'Maya', 'Kael', 'Zeya', 'Sora', 'Liam', 'Elena',
  'Orion', 'Nyx', 'Echo', 'Ax-7', 'Néo', 'Spark', 'Zen', 'Nova IA', 'K-9', 'Atlas',
  'Aria', 'Riven', 'Valk', 'Théa', 'Dax', 'Luna', 'Brom', 'Isha', 'Cyra', 'Zar',
];

export const AVATARS = NAMES.map((name, i) => ({
  id: i + 1,
  name,
  group: AVATAR_GROUPS[Math.floor(i / 10)].id,
  src: `./assets/avatars/${String(i + 1).padStart(2, '0')}.png`,
}));

/** Source de l'image d'avatar de l'utilisateur (avatar choisi ou photo personnelle), ou null. */
export function avatarSrc(settings) {
  if (settings?.avatar === 'custom' && settings.avatarCustom) return settings.avatarCustom;
  const a = AVATARS.find((x) => x.id === settings?.avatar);
  return a ? a.src : null;
}
