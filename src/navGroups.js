// Menu de gauche : favoris en tête, puis groupes repliables. Logique pure.

/** Groupes repliés tant que l'utilisateur n'a rien choisi : le menu tient alors sans défiler. */
export const DEFAULT_CLOSED = ['Vie', 'Intelligence', 'Système'];

/** @returns [{ name, closed, items, hidden }] — un groupe replié garde visible la page ouverte. */
export function navGroups(nav, { fav = [], closed = DEFAULT_CLOSED, page = '', all = false } = {}) {
  const out = [];
  const favs = fav.map((id) => nav.find((n) => n.id === id)).filter(Boolean);
  if (favs.length) out.push({ name: 'Favoris', closed: false, items: favs, hidden: 0 });
  for (const name of [...new Set(nav.map((n) => n.section))]) {
    const list = nav.filter((n) => n.section === name && !fav.includes(n.id));
    if (!list.length) continue;
    const shut = !all && closed.includes(name);
    const items = shut ? list.filter((n) => n.id === page) : list;
    out.push({ name, closed: shut, items, hidden: list.length - items.length });
  }
  return out;
}

export const toggleIn = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
