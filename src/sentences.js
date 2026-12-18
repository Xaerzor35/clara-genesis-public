// Découpage d'un texte lu à voix haute, partagé par la voix et les sous-titres du HUD. Logique pure.

/** Phrases d'un texte : un point au milieu d'un nombre (« 3.5 ») ne coupe pas. */
export const sentences = (text) => (String(text || '').match(/[^\n]+?(?:[.!?…]+(?=\s|$)|\n|$)/g) || []).map((s) => s.trim()).filter(Boolean);

/** Regroupe les phrases en morceaux de moins de `max` caractères (une phrase longue reste entière). `from` = indice de la première phrase. */
export function groupSentences(list, max) {
  const out = [];
  list.forEach((s, i) => {
    const g = out[out.length - 1];
    if (g && g.text.length + s.length + 1 < max) { g.text += ' ' + s; g.list.push(s); } else out.push({ text: s, from: i, list: [s] });
  });
  return out;
}

/** Phrase lue quand le morceau est avancé de `ratio` (0 à 1), d'après la longueur des phrases. */
export function sentenceAt(group, ratio) {
  const total = group.list.reduce((t, s) => t + s.length, 0);
  let left = Math.max(0, Math.min(1, Number(ratio) || 0)) * total;
  for (let i = 0; i < group.list.length - 1; i++) { if (left < group.list[i].length) return group.from + i; left -= group.list[i].length; }
  return group.from + group.list.length - 1;
}
