// Pont vers le processus Electron, avec repli navigateur (aperçu `npm run build` / vite seul).
import { useEffect, useRef, useState } from 'react';

const desktop = typeof window !== 'undefined' && window.clara;

const listeners = new Set();
export const bridge = desktop || {
  isDesktop: false,
  win: { minimize() {}, maximize() {}, close() {}, onState() {} },
  store: {
    get: async (k) => JSON.parse(localStorage.getItem('clara:' + k) || 'null') ?? undefined,
    set: async (k, v) => localStorage.setItem('clara:' + k, JSON.stringify(v)),
    export: async () => null,
    import: async () => false,
    wipe: async () => Object.keys(localStorage).filter((k) => k.startsWith('clara:')).forEach((k) => localStorage.removeItem(k)),
    onChanged: () => () => {},
  },
  log: { error: (w, m) => console.error('[CLARA]', w, m), open() {} },
  sys: {
    idle: async () => 0, keepAwake: async () => false,
    stats: async () => ({
      cpu: Math.round(20 + Math.random() * 30), ram: 67, gpu: 16, disk: 58,
      rx: Math.round(80 + Math.random() * 60), tx: Math.round(40 + Math.random() * 20),
    }),
    info: async () => ({ os: 'Aperçu navigateur', cpu: '—', ram: '—', gpu: '—', uptime: '—', machine: '—', host: '—' }),
    processes: async () => [{ pid: 1, name: 'aperçu.exe', cpu: 3.2, mem: 1.4 }],
    screenshot: async () => ({ ok: false, error: 'Application Windows requise' }),
    hardware: async () => ({ gpu: null, ramGB: null }),
  },
  fs: {
    places: async () => [],
    list: async () => ({ ok: false, error: "Disponible uniquement dans l'application Windows." }),
    read: async () => ({ ok: false, error: "Disponible uniquement dans l'application Windows." }),
    pickFiles: async () => [],
    pickFolder: async () => null,
    reveal: async () => {},
    pathFor: () => null,
    readBinary: async () => ({ ok: false, error: 'Application Windows requise' }),
    aiExport: async () => ({ ok: false, error: 'Application Windows requise' }),
    watchScan: async () => [],
    onWatchFile: () => () => {},
    onWatchRemoved: () => () => {},
  },
  weather: { find: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }), now: async () => ({ ok: false }) },
  web: {
    fetch: async () => ({ ok: false, error: "Disponible uniquement dans l'application Windows." }),
    search: async () => ({ ok: false, error: "Disponible uniquement dans l'application Windows." }),
  },
  tools: { tempSize: async () => ({ total: 0, count: 0 }), tempClean: async () => ({ freed: 0, removed: 0 }), launch: async () => false },
  sec: { status: async () => ({ defender: null, firewall: null, aiLocal: true, dataPath: 'localStorage', dataSize: 0 }) },
  reload: () => location.reload(),
  tts: { status: async () => ({ engine: false, voices: [] }), install: async () => ({ ok: false, error: 'Application Windows requise' }), speak: async () => ({ ok: false }), onProgress: () => () => {} },
  ha: { energy: async () => ({ ok: false, error: 'Application Windows requise' }), states: async () => ({ ok: false, error: 'Application Windows requise' }), call: async () => ({ ok: false, error: 'Application Windows requise' }) },
  cal: { fetch: async () => ({ ok: false, error: 'Application Windows requise' }), pick: async () => null, openIcs: async () => ({ ok: false }), saveIcs: async () => null },
  banner: { get: async () => null, set: async () => null, reset: async () => true },
  app: { shortcutStatus: async () => ({ shortcut: null, autostartSupported: false }), onNavigate: () => () => {}, onHandsFree: () => () => {}, onScreenExplain: () => () => {}, quit() {} },
  quick: { ask() {}, onAsk: () => () => {}, answer() {}, onAnswer: () => () => {}, onFocus: () => () => {}, onClip: () => () => {}, hide() {}, openMain() {} },
  backup: { list: async () => [], now: async () => null, restore: async () => false, reveal() {}, verify: async () => ({}), health: async () => ({}) },
  dictate: { onToggle: () => () => {}, state() {}, onState: () => () => {} },
  ai: {
    models: async () => ({ ok: true, models: [] }), // Strata n'est joignable que depuis l'application
    chat: (id) => setTimeout(() => listeners.forEach((cb) => cb({ id, error: 'Disponible dans l’application Windows.', done: true })), 0),
    abort() {},
    onChunk: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
  },
  companion: { status: async () => ({ running: false, urls: [] }), setPin: async () => false, pair: async () => ({ ok: false, error: 'Application Windows requise' }), ca: async () => ({}) },
  remote: { onAsk: () => () => {}, answer() {} },
  modelUpdates: { check: async () => ({ cloud: {} }), get: async () => null },
  strata: { status: async () => ({ installed: false, up: false, downloaded: [], error: 'Application Windows requise' }), setKey: async () => ({}), open: async () => ({ ok: false, error: 'Application Windows requise' }) },
  cloud: { status: async () => ({}), setKey: async () => ({ ok: false, error: 'Application Windows requise' }), refresh: async () => ({}), enable: async () => true, usage: async () => ({ models: {}, total: 0, budget: 0, prices: {} }), setPrice: async () => true },
  cb: { status: async () => ({ installed: false }), install: async () => ({ ok: false, error: 'Application Windows requise' }), start: async () => ({ ok: false }), speak: async () => ({ ok: false, error: 'Application Windows requise' }), pickRef: async () => null, stop: async () => true, uninstall: async () => true, presets: async () => [], makeRef: async () => ({ ok: false }), onProgress: () => () => {} },
  actions: { run: async () => ({ ok: false, error: 'Application Windows requise' }) },
  bubble: { move() {}, moved() {}, click() {}, menu() {}, file() {}, onFile: () => () => {}, onDisabled: () => () => {}, state() {}, onState: () => () => {} },
  power: { weak: async () => false, get: async () => false, onChange: () => () => {} },
  vault: { status: async () => ({}), unlock: async () => ({ ok: true }), lock: async () => true, enable: async () => ({ ok: false, error: 'Application Windows requise' }), disable: async () => ({ ok: true }), forget: async () => true, recover: async () => ({ ok: false, error: 'Application Windows requise' }), newRecovery: async () => ({ ok: false, error: 'Application Windows requise' }) },
  usb: { drives: async () => [], status: async () => ({}), setSecret: async () => false, now: async () => ({ ok: false, error: 'Application Windows requise' }), restore: async () => ({ ok: false }), onDone: () => () => {} },
  sync: { status: async () => ({ configured: false }), now: async () => ({ ok: false, error: 'Application Windows requise' }), resolve: async () => false, setSecret: async () => false },
  mail: { list: async () => ({ ok: false, error: 'Application Windows requise' }), read: async () => ({ ok: false }), compose: async () => {}, setSecret: async () => true },
  img: { status: async () => ({ ok: false, error: 'Application Windows requise' }), generate: async () => ({ ok: false, error: 'Application Windows requise' }), list: async () => [] },
  update: { check: async () => ({ ok: false, error: 'Application Windows requise' }), version: async () => ({ version: 'aperçu', packaged: false }), download: async () => ({ ok: false, error: 'Application Windows requise' }), token: async () => ({ hasToken: false }), install() {}, onState: () => () => {} },
  exportDoc: async () => { alert("L'export Word/PDF est disponible dans l'application Windows."); return null; },
  open: async (t) => window.open(t, '_blank'),
  guide: { open: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }) },
  mcp: { list: async () => [], save: async () => ({ ok: false, error: 'Disponible dans l’application de bureau.' }), remove: async () => true, restart: async () => null, tools: async () => [], call: async () => ({ ok: false, text: 'MCP indisponible.' }), onChanged: () => () => {} },
  agentic: { exec: async () => ({ ok: false, output: 'Disponible dans l’application de bureau.' }), commandLog: async () => [], files: async () => ({ ok: false, text: 'Disponible dans l’application de bureau.' }) },
  telegram: { status: async () => ({ enabled: false, hasToken: false, chats: [] }), setToken: async () => ({}), enable: async () => ({}), notify: async () => ({}), pair: async () => ({}), unpair: async () => ({}), onChanged: () => () => {} },
  discord: { guilds: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }), setSalons: async () => ({}), post: async () => ({ ok: false }), status: async () => ({ enabled: false, hasToken: false, users: [] }), setToken: async () => ({}), enable: async () => ({}), notify: async () => ({}), pair: async () => ({}), unpair: async () => ({}), onChanged: () => () => {} },
  captions: { toggle: async () => false, close: () => {} },
  form: { open: async () => null, save: async () => null },
  share: { save: async () => null, open: async () => null },
  file: { saveAs: async (name, data) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = name; a.click(); return name; } },
  out: { pickDir: async () => null, write: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }), reveal: async () => {} },
  pptx: { save: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }) },
  book: { open: async () => null },
  doc: { markdown: async () => null },
  fsearch: { scan: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }), excerpt: async () => ({ ok: true, text: '' }), open: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }) },
  photos: { list: async () => [], thumb: async () => null, analyze: async () => [], trash: async () => ({ trashed: [] }), album: async () => ({ moved: [], error: 'Disponible dans l’application Windows.' }), lastAlbum: async () => null, undoAlbum: async () => ({ back: [] }) },
  clips: { list: async () => [], copy: async () => false, pin: async () => [], remove: async () => [], clear: async () => [], onChanged: () => () => {} },
  ws: { list: async () => [], capture: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }), update: async () => [], remove: async () => [], open: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }) },
  pc: { downloadsScan: async () => null, organize: async () => ({ moved: 0 }), undoOrganize: async () => ({ back: 0 }), organizeLog: async () => null, trash: async () => ({ trashed: 0 }), disk: async () => null, health: async () => null, control: async () => ({ ok: false, error: 'Disponible dans l’application Windows.' }) },
  notify: (title, body) => {
    if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body });
  },
};

/* ------------------------------------------------------------------ */
/* Profils famille : les données personnelles sont rangées par profil. */
/* Le profil principal (« main ») garde les clés historiques sans préfixe. */
/* ------------------------------------------------------------------ */
export const PERSONAL_KEYS = [
  'conversations', 'memories', 'tasks', 'projects', 'reminders', 'wellbeing', 'activity', 'knowledge',
  'agents', 'routines', 'agenda', 'calendars', 'calEvents', 'notifications', 'profile',
  'notes', 'focus', 'focusSessions', 'habits', 'budget', 'trips', 'prompts', 'contacts', 'actions', 'chatFolders', 'skills', 'goals', 'userProfile', 'meetings',
  'papers', 'flashcards', 'photoIndex', 'customAgents', 'watches', 'mailTags', 'subscriptions', 'nightQueue', 'writings', 'fileIndex',
  'procedures', 'letters', 'letterSender', 'parcels', 'rpgGames', 'library', 'photoMeta', 'jokesTold',
];
let activeProfile = 'main';
export const setActiveProfile = (id) => { activeProfile = id || 'main'; };
export const getActiveProfile = () => activeProfile;
/** Clé de stockage effective pour le profil actif. */
export const pkey = (key) => (activeProfile === 'main' || !PERSONAL_KEYS.includes(key) ? key : `${activeProfile}:${key}`);

/** État persistant (stockage local chiffré côté desktop), propre au profil actif pour les clés personnelles. */
export function usePersistent(key, initial) {
  const k = pkey(key);
  const [value, setValue] = useState(initial);
  const loaded = useRef(false);
  // Modifications faites avant la fin du chargement : rejouées sur la valeur enregistrée,
  // pour ne jamais écraser les vraies données avec les valeurs par défaut (PC lent, fenêtre secondaire).
  const pending = useRef([]);
  const initialRef = useRef(initial);
  useEffect(() => {
    loaded.current = false;
    bridge.store.get(k).then((v) => {
      const queued = pending.current;
      pending.current = [];
      let cur = v !== undefined && v !== null ? v : initialRef.current;
      for (const next of queued) cur = typeof next === 'function' ? next(cur) : next;
      if (queued.length) bridge.store.set(k, cur);
      if (queued.length || (v !== undefined && v !== null)) setValue(cur);
      loaded.current = true;
    }).catch((e) => {
      // Lecture refusée : on continue avec la valeur affichée, sinon plus rien ne serait enregistré de la session
      bridge.log.error(`donnée ${k}`, String(e?.message || e));
      const queued = pending.current.length; pending.current = [];
      if (queued) setValue((cur) => { bridge.store.set(k, cur); return cur; }); // changements déjà affichés : on les enregistre
      loaded.current = true;
    });
    // Mise à jour en direct quand une autre fenêtre (ou le téléphone) modifie cette clé
    return bridge.store.onChanged((changed) => {
      if (changed === k) bridge.store.get(k).then((v) => { if (v !== undefined && v !== null) setValue(v); });
    });
  }, [k]);
  const update = (next) => {
    if (!loaded.current) {
      pending.current.push(next);
      setValue((prev) => (typeof next === 'function' ? next(prev) : next));
      return;
    }
    setValue((prev) => {
      const v = typeof next === 'function' ? next(prev) : next;
      bridge.store.set(k, v);
      return v;
    });
  };
  return [value, update, loaded];
}

/** Date/heure locale au format ISO (sans fuseau) : AAAA-MM-JJTHH:MM */
export const localIso = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const localDate = (d = new Date()) => localIso(d).slice(0, 10);

export const uid =() => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
