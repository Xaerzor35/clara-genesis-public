// Configuration de l'application : navigation, réglages par défaut, réglages propres à chaque profil.
import {
  House as HomeIc, MessageSquareMore, LayoutGrid, BrainCircuit, CalendarCheck, ClipboardCheck, Bell, Folder, Goal, AudioLines,
  Wrench, Users, Heart, Layers, Shield, Settings as SettingsIc, BarChart3, NotebookPen, Timer, Mail, Contact, FileStack, Images, GraduationCap, Plug, Radar, Telescope, Feather, Clapperboard,
} from 'lucide-react';

export const NAV = [
  { id: 'home', label: 'Accueil', icon: HomeIc, section: 'Essentiel' },
  { id: 'stats', label: 'Tableau de bord', icon: BarChart3, section: 'Essentiel' },
  { id: 'chat', label: 'Discussion', icon: MessageSquareMore, section: 'Essentiel' },
  { id: 'mails', label: 'Mails', icon: Mail, section: 'Essentiel' },
  { id: 'projects', label: 'Projets', icon: LayoutGrid, section: 'Organisation' },
  { id: 'goals', label: 'Objectifs', icon: Goal, section: 'Organisation' },
  { id: 'meetings', label: 'Réunions', icon: AudioLines, section: 'Organisation' },
  { id: 'agenda', label: 'Agenda', icon: CalendarCheck, section: 'Organisation' },
  { id: 'tasks', label: 'Tâches', icon: ClipboardCheck, section: 'Organisation' },
  { id: 'reminders', label: 'Rappels', icon: Bell, section: 'Organisation' },
  { id: 'notes', label: 'Notes', icon: NotebookPen, section: 'Organisation' },
  { id: 'focus', label: 'Focus', icon: Timer, section: 'Organisation' },
  { id: 'revision', label: 'Révision', icon: GraduationCap, section: 'Organisation' },
  { id: 'studio', label: 'Atelier', icon: Feather, section: 'Organisation' },
  { id: 'family', label: 'Maison & Famille', icon: Users, section: 'Vie' },
  { id: 'contacts', label: 'Contacts', icon: Contact, section: 'Vie' },
  { id: 'papers', label: 'Papiers', icon: FileStack, section: 'Vie' },
  { id: 'photos', label: 'Photos', icon: Images, section: 'Vie' },
  { id: 'leisure', label: 'Loisirs', icon: Clapperboard, section: 'Vie' },
  { id: 'wellbeing', label: 'Bien-être', icon: Heart, section: 'Vie' },
  { id: 'agents', label: 'Agents IA', icon: BrainCircuit, count: true, section: 'Intelligence' },
  { id: 'control', label: 'Salle de contrôle', icon: Radar, section: 'Intelligence' },
  { id: 'watch', label: 'Veille', icon: Telescope, section: 'Intelligence' },
  { id: 'knowledge', label: 'Connaissances', icon: Layers, section: 'Intelligence' },
  { id: 'files', label: 'Fichiers', icon: Folder, section: 'Intelligence' },
  { id: 'tools', label: 'Outils', icon: Wrench, section: 'Intelligence' },
  { id: 'integrations', label: 'Intégrations', icon: Plug, section: 'Système' },
  { id: 'security', label: 'Sécurité', icon: Shield, section: 'Système' },
  { id: 'settings', label: 'Paramètres', icon: SettingsIc, section: 'Système' },
];

/* Anciens rendez-vous de démonstration (versions < 2.5) : retirés automatiquement s'ils ont été enregistrés.
   Identifiés par leur identifiant ET leur titre, pour ne jamais toucher un rendez-vous de l'utilisateur. */
export const DEMO_AGENDA = { a1: "Réunion d'équipe", a2: 'Appeler maman', a3: 'Finaliser le rapport', a4: "Penser à boire un verre d'eau", a5: 'Sport / détente' };
export const isDemoEvent = (e) => DEMO_AGENDA[e?.id] === e?.title;

export const DEFAULT_SETTINGS = {
  userName: '', // demandé au premier lancement (Onboarding)
  model: 'strata:auto', // ou un modèle en ligne (« cloud:… »)
  visionModel: '',
  strataUrl: '', // vide : CLARA cherche Strata toute seule
  think: false,
  temperature: 0.7,
  persona: '',
  web: false,
  keepHistory: true,
  voiceModel: 'Xenova/whisper-base',
  voiceName: '',
  voiceRate: 1,
  replyStyle: 'naturel', replyDetail: 'standard', chatMode: 'libre', replyLang: 'fr', voiceVolume: 1,
  voiceConsent: false,
  ttsEngine: 'windows',
  piperVoice: '',
  wakeWord: false,
  shortcut: 'Control+Shift+Space',
  autostart: false,
  closeToTray: true,
  breakEvery: 0,
  pinHash: '',
  ha: null,
  bannerCustom: 0,
  theme: 'dark',
  accent: 'orange',
  ambience: 'genesis', // genesis, orbite, aurore, graphite
  navMini: false,
  textScale: 1,
  highContrast: false,
  reduceMotion: false,
  claraFace: 'bienveillante',
  hudVariant: 'cockpit',
  hudPoses: true, // poses d'état (planche 08) dans le portrait du mode mains libres
  jokes: 'parfois', // petit robot : jamais, rarement, parfois, souvent (jokes.js)
  wakeHud: true,
  hudBriefing: false,
  hudWeather: false, // météo du HUD (Open-Meteo), seulement si l'utilisateur choisit une ville
  weatherPlace: null,
  autoRoute: false,
  fastModel: '',
  dictateShortcut: 'Control+Shift+D',
  clipShortcut: 'Control+Shift+X',
  screenShortcut: 'Control+Shift+E',
};

/** Réglages des versions avec Ollama (jusqu'à la 2.30) : ses modèles laissent la place à Strata. Renvoie le même objet s'il n'y a rien à changer. */
const OLD = ['ollamaUrl', 'ollamaModel', 'ollamaAutostart', 'embedModel', 'reasonModel', 'localFallback', 'keepAlive', 'autoThink'];
const known = (m) => /^(cloud|strata):/.test(String(m || ''));
export function withoutOllama(s) {
  const agents = Object.entries(s.agentModels || {}); const kept = agents.filter(([, m]) => !m || known(m));
  const stale = ['visionModel', 'fastModel'].filter((k) => s[k] && !known(s[k]));
  if (known(s.model) && !stale.length && kept.length === agents.length && !OLD.some((k) => k in s)) return s;
  const out = { ...s, model: known(s.model) ? s.model : DEFAULT_SETTINGS.model, ...Object.fromEntries(stale.map((k) => [k, ''])), ...(s.agentModels ? { agentModels: Object.fromEntries(kept) } : {}) };
  OLD.forEach((k) => delete out[k]);
  return out;
}

/* Réglages propres à chaque profil (les autres sont communs au foyer). */
export const PERSONAL_SETTINGS = ['userName', 'avatar', 'avatarCustom', 'pinHash', 'persona', 'onboarded', 'lastBriefing', 'homeLayout', 'homeUse', 'navFav', 'navClosed', 'jokes'];

export const pickKeys = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));
