// Rangement des photos : doublons, photos floues, albums par date et lieu. Logique pure (mesures faites par photos:analyze).
export const BLUR_LIMIT = 60;

const BITS = Array.from({ length: 16 }, (_, i) => (i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1) + ((i >> 3) & 1));
export function hamming(a, b) {
  if (!a || !b || a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i++) d += BITS[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  return d;
}
const bitCount = (h) => hamming(h, '0'.repeat(h.length));
export const photoDate = (p) => p.taken || new Date(p.mtime || 0).toISOString().slice(0, 19);

/**
 * Groupes de photos presque identiques. La meilleure (la plus lourde, puis la plus nette) est en premier : c'est celle à garder.
 * Les images presque unies (empreinte vide ou pleine) ne sont comparées qu'à taille égale.
 */
export function duplicates(items = [], max = 4) {
  const list = items.filter((p) => p.hash);
  const parent = list.map((_, i) => i);
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const flat = list.map((p) => { const n = bitCount(p.hash); return n < 6 || n > 58; });
  // Deux empreintes à 4 bits près partagent forcément un de leurs 5 morceaux : on ne compare que celles-là.
  const cuts = [[0, 3], [3, 6], [6, 9], [9, 12], [12, 16]];
  for (const [a, b] of cuts) {
    const buckets = new Map();
    list.forEach((p, i) => { const k = p.hash.slice(a, b); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(i); });
    for (const ids of buckets.values()) {
      for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
        const i = ids[x]; const j = ids[y];
        if (root(i) === root(j)) continue;
        if (flat[i] || flat[j] ? list[i].size === list[j].size && list[i].hash === list[j].hash : hamming(list[i].hash, list[j].hash) <= max) parent[root(i)] = root(j);
      }
    }
  }
  const groups = new Map();
  list.forEach((p, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); });
  return [...groups.values()].filter((g) => g.length > 1).map((g) => g.sort((a, b) => (b.size || 0) - (a.size || 0) || (b.sharp || 0) - (a.sharp || 0))).sort((a, b) => b.length - a.length);
}
export const blurry = (items = [], limit = BLUR_LIMIT) => items.filter((p) => p.sharp != null && p.sharp < limit).sort((a, b) => a.sharp - b.sharp);

/* Villes repères (hors ligne) : nom, latitude, longitude. */
const CITIES = `Paris 48.86 2.35|Marseille 43.30 5.37|Lyon 45.76 4.84|Toulouse 43.60 1.44|Nice 43.70 7.27|Nantes 47.22 -1.55|Montpellier 43.61 3.88|Strasbourg 48.57 7.75|Bordeaux 44.84 -0.58|Lille 50.63 3.06|Rennes 48.11 -1.68|Reims 49.26 4.03|Le Havre 49.49 0.11|Saint-Étienne 45.44 4.39|Toulon 43.12 5.93|Grenoble 45.19 5.72|Dijon 47.32 5.04|Angers 47.47 -0.55|Brest 48.39 -4.49|Le Mans 48.00 0.20|Clermont-Ferrand 45.78 3.08|Tours 47.39 0.69|Limoges 45.83 1.26|Amiens 49.89 2.30|Annecy 45.90 6.13|Perpignan 42.69 2.90|Metz 49.12 6.18|Besançon 47.24 6.02|Orléans 47.90 1.91|Mulhouse 47.75 7.34|Rouen 49.44 1.10|Caen 49.18 -0.37|Nancy 48.69 6.18|Avignon 43.95 4.81|Poitiers 46.58 0.34|La Rochelle 46.16 -1.15|Pau 43.30 -0.37|Biarritz 43.48 -1.56|Bayonne 43.49 -1.47|Ajaccio 41.92 8.74|Bastia 42.70 9.45|Quimper 47.99 -4.10|Saint-Malo 48.65 -2.03|Vannes 47.66 -2.76|Chamonix 45.92 6.87|Carcassonne 43.21 2.35|Arcachon 44.66 -1.17|Troyes 48.30 4.07|Valence 44.93 4.89|Chambéry 45.57 5.92|Cannes 43.55 7.01|Bruxelles 50.85 4.35|Bruges 51.21 3.22|Luxembourg 49.61 6.13|Genève 46.20 6.14|Lausanne 46.52 6.63|Zurich 47.38 8.54|Londres 51.51 -0.13|Édimbourg 55.95 -3.19|Dublin 53.35 -6.26|Amsterdam 52.37 4.90|Berlin 52.52 13.40|Munich 48.14 11.58|Cologne 50.94 6.96|Vienne 48.21 16.37|Prague 50.08 14.44|Budapest 47.50 19.04|Varsovie 52.23 21.01|Copenhague 55.68 12.57|Stockholm 59.33 18.07|Oslo 59.91 10.75|Reykjavik 64.15 -21.94|Rome 41.90 12.50|Milan 45.46 9.19|Venise 45.44 12.32|Florence 43.77 11.26|Naples 40.85 14.27|Barcelone 41.39 2.17|Madrid 40.42 -3.70|Séville 37.39 -5.98|Valence (Espagne) 39.47 -0.38|Palma 39.57 2.65|Lisbonne 38.72 -9.14|Porto 41.15 -8.61|Athènes 37.98 23.73|Istanbul 41.01 28.98|Marrakech 31.63 -7.99|Casablanca 33.57 -7.59|Tunis 36.81 10.18|Alger 36.75 3.06|Le Caire 30.04 31.24|Dakar 14.72 -17.47|New York 40.71 -74.01|Montréal 45.50 -73.57|Québec 46.81 -71.21|San Francisco 37.77 -122.42|Los Angeles 34.05 -118.24|Miami 25.76 -80.19|Mexico 19.43 -99.13|Rio de Janeiro -22.91 -43.17|Buenos Aires -34.60 -58.38|Tokyo 35.68 139.69|Kyoto 35.01 135.77|Séoul 37.57 126.98|Pékin 39.90 116.41|Bangkok 13.76 100.50|Singapour 1.35 103.82|Bali -8.65 115.22|Dubaï 25.20 55.27|Sydney -33.87 151.21|Saint-Denis (La Réunion) -20.88 55.45|Pointe-à-Pitre 16.24 -61.53|Fort-de-France 14.60 -61.07|Cayenne 4.92 -52.31|Papeete -17.54 -149.57|Nouméa -22.27 166.44`
  .split('|').map((s) => { const m = s.match(/^(.*) (-?[\d.]+) (-?[\d.]+)$/); return { name: m[1], lat: +m[2], lon: +m[3] }; });
export function km(a, b) {
  const r = Math.PI / 180; const dLat = (b.lat - a.lat) * r; const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Lieu nommé par l'utilisateur (à moins de 15 km), sinon ville repère : « Lyon », « près de Lyon », ou ''. */
export function placeName(pos, places = []) {
  if (pos?.lat == null) return '';
  const near = (l) => l.map((c) => ({ c, d: km(pos, c) })).sort((a, b) => a.d - b.d)[0];
  const mine = near(places); if (mine && mine.d <= 15) return mine.c.name;
  const city = near(CITIES); return city.d <= 12 ? city.c.name : city.d <= 60 ? `près de ${city.c.name}` : '';
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** Albums : on coupe après `gapDays` jours sans photo, ou si le lieu change de plus de 60 km. Moins de `min` photos : pas d'album. */
export function albums(items = [], places = [], { gapDays = 2, min = 5 } = {}) {
  const list = items.filter((p) => p.taken).sort((a, b) => a.taken.localeCompare(b.taken));
  const groups = []; let cur = null;
  for (const p of list) {
    const gap = cur ? (new Date(p.taken) - new Date(cur.last)) / 86400000 : Infinity;
    const moved = cur?.pos && p.lat != null && km(cur.pos, p) > 60;
    if (!cur || gap > gapDays || moved) { cur = { items: [], pos: null }; groups.push(cur); }
    cur.items.push(p); cur.last = p.taken; if (p.lat != null) cur.pos = { lat: p.lat, lon: p.lon };
  }
  return groups.filter((g) => g.items.length >= min).map((g) => {
    const from = g.items[0].taken.slice(0, 10); const to = g.items[g.items.length - 1].taken.slice(0, 10);
    const d = (s) => `${Number(s.slice(8))} ${MONTHS[Number(s.slice(5, 7)) - 1]}`;
    const place = placeName(g.pos, places);
    const when = from === to ? `${d(from)} ${from.slice(0, 4)}` : from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))}-${d(to)} ${to.slice(0, 4)}` : `${d(from)} - ${d(to)} ${to.slice(0, 4)}`;
    return { id: `${from}_${g.items[0].path}`, from, to, pos: g.pos, place, name: `${from.slice(0, 7)} ${place ? place + ', ' : ''}${when}`, items: g.items };
  }).sort((a, b) => b.from.localeCompare(a.from));
}
/** Photos à mesurer (nouvelles ou modifiées) et mesures encore valables. */
export function metaDiff(files = [], meta = []) {
  const known = new Map(meta.map((m) => [m.path, m]));
  const keep = []; const todo = [];
  for (const f of files) { const m = known.get(f.path); if (m && m.mtime === f.mtime) keep.push(m); else todo.push(f.path); }
  return { keep, todo };
}
/** Après un rangement : les anciens chemins deviennent les nouveaux. */
export const remap = (list = [], moves = []) => { const m = new Map(moves.map((x) => [x.from, x.to])); return list.map((x) => (m.has(x.path) ? { ...x, path: m.get(x.path) } : x)); };
