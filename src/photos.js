// Photos retrouvables par description : index local d'empreintes CLIP + recherche par similarité (logique pure en haut).
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const CLIP_MODEL = 'Xenova/clip-vit-base-patch32';
export const CLIP_SIZE_MB = 150;

/** Similarité cosinus de deux vecteurs déjà normalisés. */
export function dot(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

/** Les meilleures photos pour une requête (vecteur texte) ; les scores CLIP texte/image sont faibles (≈ 0,2–0,35). */
export function rankPhotos(items, query, { limit = 40, min = 0.18 } = {}) {
  return items.filter((it) => it.e?.length)
    .map((it) => ({ ...it, score: dot(it.e, query) }))
    .filter((it) => it.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Fichiers à (ré)analyser : nouveaux ou modifiés depuis l'indexation. */
export function photosToIndex(files, items) {
  const known = new Map(items.map((it) => [it.path, it.mtime]));
  return files.filter((f) => known.get(f.path) !== f.mtime);
}

/** Retire de l'index les photos d'un dossier qui n'existent plus. */
export function prunePhotos(items, dir, files) {
  const alive = new Set(files.map((f) => f.path));
  const low = dir.toLowerCase();
  return items.filter((it) => !it.path.toLowerCase().startsWith(low) || alive.has(it.path));
}

/** CLIP comprend mieux l'anglais : quelques mots français courants sont traduits avant la recherche. */
const FR_EN = {
  plage: 'beach', mer: 'sea', montagne: 'mountain', neige: 'snow', chien: 'dog', chat: 'cat', enfant: 'child', enfants: 'children',
  bébé: 'baby', anniversaire: 'birthday', gâteau: 'cake', voiture: 'car', vélo: 'bicycle', fleur: 'flower', fleurs: 'flowers',
  coucher: 'sunset', soleil: 'sun', nuit: 'night', forêt: 'forest', mariage: 'wedding', repas: 'meal', famille: 'family',
  noël: 'christmas', sapin: 'christmas tree', maison: 'house', ville: 'city', lac: 'lake', piscine: 'swimming pool', jardin: 'garden',
  ticket: 'receipt', facture: 'invoice', document: 'document', capture: 'screenshot', écran: 'screen', selfie: 'selfie',
  groupe: 'group', amis: 'friends', concert: 'concert', match: 'match', foot: 'football', cheval: 'horse', oiseau: 'bird',
  rouge: 'red', bleu: 'blue', vert: 'green', jaune: 'yellow', noir: 'black', blanc: 'white', avec: 'with', sur: 'on', dans: 'in',
};
export const clipQuery = (q) => {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const en = words.map((w) => FR_EN[w] || '').filter(Boolean);
  return en.length ? `a photo of ${en.join(' ')} (${q})` : `a photo of ${q}`;
};

/* ---------------- worker CLIP ---------------- */
let worker = null;
const pending = new Map();
let onProgress = null;
const files = {};
export const setClipProgress = (fn) => { onProgress = fn; };

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./clip.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress' && m.p?.status === 'progress' && m.p.total) {
      files[m.p.file] = { loaded: m.p.loaded, total: m.p.total };
      const all = Object.values(files);
      onProgress?.(Math.round((all.reduce((s, f) => s + f.loaded, 0) / all.reduce((s, f) => s + f.total, 0)) * 100));
    }
    const p = pending.get(m.id || 'load');
    if (m.type === 'ready') { localStorage.setItem('clara.clipReady', '1'); pending.get('load')?.resolve(); pending.delete('load'); }
    if (m.type === 'result' && p) { p.resolve(m.vector); pending.delete(m.id); }
    if (m.type === 'error' && p) { p.reject(new Error(m.error)); pending.delete(m.id || 'load'); }
  };
  return worker;
}
const ortBase = () => new URL('./ort/', document.baseURI).href;
const call = (msg) => new Promise((resolve, reject) => {
  const id = msg.type === 'load' ? 'load' : uid();
  pending.set(id, { resolve, reject });
  getWorker().postMessage({ ...msg, id, model: CLIP_MODEL, ortBase: ortBase() });
});

/** Le modèle a déjà été téléchargé sur ce PC (pas besoin de redemander l'accord). */
export const clipDownloaded = () => localStorage.getItem('clara.clipReady') === '1';
export const loadClip = () => call({ type: 'load' });
export const embedImage = (dataUrl) => call({ type: 'image', image: dataUrl });
export const embedText = (text) => call({ type: 'text', text });
