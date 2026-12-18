// Veille : CLARA surveille des pages ou des recherches Web et ne signale que ce qui est nouveau. Logique pure, testée.

/** Empreinte courte d'un texte (djb2), insensible aux espaces. */
export function hashText(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Éléments nouveaux ou modifiés depuis la dernière veille. items : [{ key, title, text, url }] */
export const newItems = (watch, items) => items.filter((it) => it.text && (watch.seen || {})[it.key] !== hashText(it.text));

/** Nouvelles empreintes après la veille (on garde les 200 dernières). */
export function updateSeen(watch, items) {
  const seen = { ...(watch.seen || {}) };
  for (const it of items) if (it.text) seen[it.key] = hashText(it.text);
  return Object.fromEntries(Object.entries(seen).slice(-200));
}

/** La veille doit-elle tourner maintenant ? (une fois par jour, à partir de l'heure choisie) */
export function isDue(watch, now = new Date(), hour = 8) {
  if (!watch.enabled) return false;
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return watch.lastRun !== day && now.getHours() >= hour;
}

/** Liste d'adresses saisies (une par ligne ou séparées par des espaces), seulement http(s). */
export const parseUrls = (s) => [...new Set(String(s || '').split(/[\s,]+/).filter((u) => /^https?:\/\/\S+\.\S+/.test(u)))].slice(0, 10);

/** Demande de résumé : seulement le nouveau, avec les sources. */
export const digestPrompt = (topic, items, first) => `Tu fais une veille sur « ${topic} » pour l'utilisateur.
${first ? 'C’est la première veille : fais un point de départ court.' : 'Voici UNIQUEMENT ce qui est nouveau ou a changé depuis la dernière fois.'}
Résume en français, en 3 à 6 puces courtes, ce qui est réellement utile ou nouveau. Termine chaque puce par la source entre crochets [S1], [S2]…
Si rien n'est vraiment important, réponds seulement : « Rien de notable. »

${items.map((it, i) => `[S${i + 1}] ${it.title || it.url} — ${it.url}\n${String(it.text).slice(0, 2500)}`).join('\n\n')}`;

/** Le résumé dit-il qu'il n'y a rien de notable ? */
export const nothingNew = (text) => /^\W*rien de notable/i.test(String(text || '').trim());
