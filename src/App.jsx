import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PanelLeftClose, PanelLeftOpen, ChevronDown, Star } from 'lucide-react';
import useBackgroundJobs from './hooks/useBackgroundJobs.js';
import { navGroups, toggleIn, DEFAULT_CLOSED } from './navGroups.js';
import { NAV, isDemoEvent, DEFAULT_SETTINGS, PERSONAL_SETTINGS, pickKeys, withoutOllama } from './appConfig.js';
import NotificationCenter from './components/NotificationCenter.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import FocusBar from './components/FocusBar.jsx';
import ExportDialog from './components/ExportDialog.jsx';
import Toasts, { pushToast } from './components/Toasts.jsx';
import JokeRobot from './components/JokeRobot.jsx';
import { slideNav } from './motion.js';
import { runAgent } from './agent.js';

// Pages chargées à la demande (démarrage plus léger)
const Stats = lazy(() => import('./pages/Stats.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Projects = lazy(() => import('./pages/Projects.jsx'));
const Agents = lazy(() => import('./pages/Agents.jsx'));
const Files = lazy(() => import('./pages/Files.jsx'));
const Tools = lazy(() => import('./pages/Tools.jsx'));
const Knowledge = lazy(() => import('./pages/Knowledge.jsx'));
const Wellbeing = lazy(() => import('./pages/Wellbeing.jsx'));
const Notes = lazy(() => import('./pages/Notes.jsx'));
const Studio = lazy(() => import('./pages/Studio.jsx'));
const Leisure = lazy(() => import('./pages/Leisure.jsx'));
const Focus = lazy(() => import('./pages/Focus.jsx'));
const Mails = lazy(() => import('./pages/Mails.jsx'));
const Contacts = lazy(() => import('./pages/Contacts.jsx'));
const Goals = lazy(() => import('./pages/Goals.jsx'));
const Meetings = lazy(() => import('./pages/Meetings.jsx'));
const Papers = lazy(() => import('./pages/Papers.jsx'));
const Revision = lazy(() => import('./pages/Revision.jsx'));
const Photos = lazy(() => import('./pages/Photos.jsx'));
const Integrations = lazy(() => import('./pages/Integrations.jsx'));
const Control = lazy(() => import('./pages/Control.jsx'));
const Watch = lazy(() => import('./pages/Watch.jsx'));
import { bridge, usePersistent, uid, localDate, pkey, setActiveProfile } from './bridge.js';
import ProfileChooser, { RecoverVault } from './components/Profiles.jsx';
import { applyAppearance } from './clara.js';

import { LogoMark, Wordmark, TopBar } from './components/ui.jsx';
// Chargés à la demande (démarrage plus rapide) : écrans et panneaux qui ne servent pas à l'ouverture.
const SearchOverlay = lazy(() => import('./components/Search.jsx'));
const HandsFree = lazy(() => import('./components/HandsFree.jsx'));
const Onboarding = lazy(() => import('./components/Onboarding.jsx'));
import AvatarPicker from './components/AvatarPicker.jsx';
import { AGENTS, agentOn, registerCustomAgents } from './agents.js';
import { acceptRevision } from './customAgents.js';
import { newItems, updateSeen, isDue, digestPrompt, nothingNew } from './watch.js';
import { conflicts, replan, DEFAULT_HOURS as PLAN_HOURS } from './planner.js';
import { mailDigest, renewalsDue } from './mailSort.js';
import { EMPTY_HOUSEHOLD, dosesToRemind, stockAlerts, daysLeft, vaccinesDue, carDue, plantsToWater, warrantiesEnding } from './household.js';
import { EMPTY_ENERGY, snapshot, spikes, meterAnomaly } from './energy.js';
import { stepsDue, parcelAlerts, scanParcels } from './admin.js';
import { mailMatches, newMails, newDrives, usbMatches, eventsDueSoon, idleFire, nightReady, triggerContext } from './triggers.js';
import { onPowerChange, isOnBattery } from './power.js';
import { CHILD_PAGES, CHILD_OVERRIDES, DEFAULT_CHILD, inChildHours, addReport } from './childMode.js';
import { askOnce, chunkText, setModelInfo, isStrataModel, pickVision } from './ai.js';
import { PRINCIPLES, TOOL_RULES } from './brain.js';
import { userContext, nowLine } from './context.js';
import { usePowerSaving, useWeakGpu, isSaving } from './power.js';
import { APP_VERSION, CHANGELOG, newSince } from './changelog.js';
const HelpPanel = lazy(() => import('./components/HelpPanel.jsx'));
const WhatsNew = lazy(() => import('./components/WhatsNew.jsx'));
const GuidePrompt = lazy(() => import('./components/GuidePrompt.jsx'));
import { setOcrModel } from './ocr.js';
import { setMcpTools } from './tools.js';
import { loadAttachment, shrinkImage } from './attachments.js';
import { parseICS, expandEvents } from './ics.js';
import { startWakeWord, stopWakeWord, listenUtterance, transcribe, stopListening } from './voice.js';
import Home from './pages/Home.jsx';
const Chat = lazy(() => import('./pages/Chat.jsx'));
const Agenda = lazy(() => import('./pages/Planner.jsx').then((m) => ({ default: m.Agenda })));
const Reminders = lazy(() => import('./pages/Planner.jsx').then((m) => ({ default: m.Reminders })));
const Tasks = lazy(() => import('./pages/Tasks.jsx'));
const Family = lazy(() => import('./pages/Family.jsx'));
import Security, { LockScreen } from './pages/Security.jsx';

const today = () => localDate();


/**
 * Racine : charge les profils du foyer, affiche « Qui utilise CLARA ? » s'il y en a plusieurs,
 * puis monte l'espace de travail du profil choisi (remonté entièrement à chaque changement de profil).
 */
export default function App() {
  const [boot, setBoot] = useState(null);
  const [profiles, setProfiles] = usePersistent('profiles', []);
  const [profileId, setProfileId] = useState(null);
  const [unlocking, setUnlocking] = useState(null);
  const [recovering, setRecovering] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(null);

  useEffect(() => {
    Promise.all([bridge.store.get('settings'), bridge.store.get('profiles')]).then(([st, list]) => {
      applyAppearance({ ...DEFAULT_SETTINGS, ...(st || {}) });
      setBoot({ settings: st || {} });
      if (!list?.length) { setActiveProfile('main'); setProfileId('main'); }
    });
  }, []);

  // Écran de démarrage (index.html) : retiré dès que l'interface est prête, sans attendre la fin du dessin.
  useEffect(() => {
    const el = document.getElementById('splash');
    if (!boot || !el) return undefined;
    el.classList.add('out');
    const t = setTimeout(() => el.remove(), 350);
    return () => clearTimeout(t);
  }, [boot]);

  if (!boot) return <div className="app" />;
  const main = { id: 'main', userName: boot.settings.userName || DEFAULT_SETTINGS.userName, avatar: boot.settings.avatar, avatarCustom: boot.settings.avatarCustom, pinHash: boot.settings.pinHash };
  const all = [main, ...profiles];

  const open = (id) => { setActiveProfile(id); setProfileId(id); };
  // Profil chiffré : son code déverrouille le coffre AVANT de monter l'espace de travail.
  const pick = async (id) => {
    const vs = await bridge.vault.status();
    if (vs[id]?.enabled && !vs[id].unlocked) setUnlocking(id); else open(id);
  };
  const switchProfile = async () => {
    if (profileId && profileId !== 'main') await bridge.vault.lock(profileId);
    const st = await bridge.store.get('settings');
    setBoot({ settings: st || {} });
    setActiveProfile('main');
    setProfileId(null);
  };

  if (unlocking) {
    const p = all.find((x) => x.id === unlocking);
    if (recovering) {
      return <RecoverVault profile={p} onCancel={() => setRecovering(false)}
        onRecovered={(pinHash) => { setProfiles((l) => l.map((x) => (x.id === unlocking ? { ...x, pinHash } : x))); setRecovering(false); setVaultOpen(unlocking); setUnlocking(null); open(unlocking); }} />;
    }
    return <LockScreen name={p?.userName} hint="Données de ce profil chiffrées avec son code" onCancel={() => setUnlocking(null)} onForgot={() => setRecovering(true)}
      verify={(pin) => bridge.vault.unlock(unlocking, pin)} onUnlock={() => { setVaultOpen(unlocking); setUnlocking(null); open(unlocking); }} />;
  }
  if (!profileId) return <ProfileChooser profiles={all} onPick={pick} />;
  const profile = all.find((p) => p.id === profileId) || main;
  return (
    <Workspace key={profileId} profile={profile} initialSettings={boot.settings} vaultUnlocked={vaultOpen === profileId}
      profiles={profiles} setProfiles={setProfiles} onSwitchProfile={switchProfile} />
  );
}

function Workspace({ profile, initialSettings, vaultUnlocked, profiles, setProfiles, onSwitchProfile }) {
  const isMain = profile.id === 'main';
  const effInit = isMain ? initialSettings : { ...initialSettings, ...pickKeys(profile, PERSONAL_SETTINGS), onboarded: true };
  const [boot, setBoot] = useState({ ready: true, locked: !!effInit.pinHash && !vaultUnlocked, onboarded: !!effInit.onboarded });
  const [page, setPage] = useState('home');
  const [searchOpen, setSearchOpen] = useState(false);
  const [whatsNew, setWhatsNew] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [hfInitial, setHfInitial] = useState(''); // question dite après « Hey CLARA », traitée dès l'ouverture du HUD
  const [settingsRaw, setSettingsRaw] = usePersistent('settings', { ...DEFAULT_SETTINGS, ...initialSettings });
  const [notifications, setNotifications] = usePersistent('notifications', []);
  const [ownAgenda, setAgenda] = usePersistent('agenda', []);
  const [mailTags, setMailTags] = usePersistent('mailTags', {});
  const [subscriptions, setSubscriptions] = usePersistent('subscriptions', []);
  const [nightQueue, setNightQueue] = usePersistent('nightQueue', []);
  const [household, setHousehold] = usePersistent('household', EMPTY_HOUSEHOLD);
  const [writings, setWritings] = usePersistent('writings', []);
  const [familyStories, setFamilyStories] = usePersistent('familyStories', []);
  const [fileIndex, setFileIndex] = usePersistent('fileIndex', []);
  const [procedures, setProcedures] = usePersistent('procedures', []);
  const [letters, setLetters] = usePersistent('letters', []);
  const [letterSender, setLetterSender] = usePersistent('letterSender', {});
  const [parcels, setParcels] = usePersistent('parcels', []);
  const [energy, setEnergy] = usePersistent('energy', EMPTY_ENERGY);
  const [rpgGames, setRpgGames] = usePersistent('rpgGames', []);
  const [library, setLibrary] = usePersistent('library', []);
  const [workspaces, setWorkspaces] = useState([]); // gardés par le processus principal
  const reloadWorkspaces = () => bridge.ws.list().then(setWorkspaces);
  // Nettoyage unique des rendez-vous de démonstration des anciennes versions
  // Mini-CLARA écoute pendant le mode mains libres
  useEffect(() => { bridge.bubble.state(handsFree ? 'listening' : 'idle'); }, [handsFree]);
  useEffect(() => { if (ownAgenda.some(isDemoEvent)) setAgenda((l) => l.filter((e) => !isDemoEvent(e))); }, [ownAgenda]);  
  const [tasks, setTasks] = usePersistent('tasks', []);
  const [reminders, setReminders] = usePersistent('reminders', []);
  const [activity, setActivity] = usePersistent('activity', []);
  const [projects, setProjects] = usePersistent('projects', []);
  const [memories, setMemories] = usePersistent('memories', []);
  const [actions, setActions] = usePersistent('actions', []);
  const [skills, setSkills] = usePersistent('skills', []);
  // Agents créés par CLARA ou l'utilisateur : enregistrés pour la discussion, les outils et la délégation
  const [customAgents, setCustomAgents] = usePersistent('customAgents', []);
  const [watches, setWatches] = usePersistent('watches', []);
  registerCustomAgents(customAgents);
  /** Validation d'une proposition de CLARA (nouvel agent ou nouvelle version). */
  const reviewAgentProposal = (id, kind, keep) => {
    const a = customAgents.find((x) => x.id === id);
    if (kind === 'agent') {
      setCustomAgents((l) => (keep ? l.map((x) => (x.id === id ? { ...x, status: 'active', validated: Date.now() } : x)) : l.filter((x) => x.id !== id)));
      if (a) log(keep ? `Agent créé par CLARA : ${a.name}` : `Agent proposé refusé : ${a.name}`);
    } else {
      setCustomAgents((l) => l.map((x) => (x.id === id ? (keep ? acceptRevision(x) : { ...x, revision: undefined }) : x)));
      if (a) log(keep ? `Agent amélioré : ${a.name}` : `Amélioration refusée : ${a.name}`);
    }
  };
  const [goals, setGoals] = usePersistent('goals', []);
  const [userProfile, setUserProfile] = usePersistent('userProfile', { text: '', updatedAt: 0 });
  const [knowledge, setKnowledge] = usePersistent('knowledge', []);
  const [agents, setAgents] = usePersistent('agents', {});
  const [family, setFamily] = usePersistent('family', { members: [], shopping: [], menu: {} });
  const [wellbeing, setWellbeing] = usePersistent('wellbeing', { water: {}, moods: [], waterGoal: 8 });
  const [routines, setRoutines] = usePersistent('routines', []);
  const [calendars, setCalendars] = usePersistent('calendars', []);
  const [calEvents, setCalEvents] = usePersistent('calEvents', []);
  const [notes, setNotes] = usePersistent('notes', []);
  const [meetings, setMeetings] = usePersistent('meetings', []);
  const [papers, setPapers] = usePersistent('papers', []);
  const [flashcards, setFlashcards] = usePersistent('flashcards', []);
  const [customActions, setCustomActions] = usePersistent('customActions', []);
  const [focus, setFocus] = usePersistent('focus', { running: false });
  const [focusSessions, setFocusSessions] = usePersistent('focusSessions', []);
  const [habits, setHabits] = usePersistent('habits', []);
  const [budget, setBudget] = usePersistent('budget', { transactions: [], limits: {} });
  const [trips, setTrips] = usePersistent('trips', []);
  const [contacts, setContacts] = usePersistent('contacts', []);
  const [exportReq, setExportReq] = useState(null);

  /* Suppression annulable : retire les éléments, puis propose « Annuler » pendant 7 s (ou Ctrl+Z). */
  const [toasts, setToasts] = useState([]);
  const removeWithUndo = (setter, predicate, label) => {
    const removed = [];
    setter((l) => {
      const list = l || [];
      removed.length = 0;
      list.forEach((x, i) => { if (predicate(x)) removed.push({ x, i }); });
      return list.filter((x) => !predicate(x));
    });
    const toast = {
      id: uid(), title: label,
      undo: () => setter((l) => {
        const out = [...(l || [])];
        removed.forEach(({ x, i }) => { if (!out.some((y) => y.id === x.id)) out.splice(Math.min(i, out.length), 0, x); });
        return out;
      }),
    };
    setToasts((l) => pushToast(l, toast));
  };
  /** Ajout groupé annulable (bandeau « Annuler ») : retire ensuite les éléments ajoutés, par identifiant. */
  const addWithUndo = (setter, items, label) => {
    const ids = new Set(items.map((x) => x.id));
    setter((l) => [...items, ...(l || [])]);
    const toast = { id: uid(), title: label, undo: () => setter((l) => (l || []).filter((x) => !ids.has(x.id))) };
    setToasts((l) => pushToast(l, toast));
  };
  const [sdOnline, setSdOnline] = useState(false);
  useEffect(() => {
    const check = () => bridge.img.status().then((r) => setSdOnline(!!r.ok));
    check();
    const t = setInterval(check, 5 * 60000);
    return () => clearInterval(t);
  }, []);
  const exportDoc = (title, body) => setExportReq({ title, body });
  const [models, setModels] = useState([]);
  const [aiOnline, setAiOnline] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState(null);
  const [home, setHome] = useState({ entities: [] });
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState(null);
  const quickConv = useRef(null);
  const remoteConv = useRef(null);
  const telegramConv = useRef(null);
  const discordConv = useRef(null);
  const discordSalonConv = useRef(null); // les salons ont leur propre fil : les messages privés n'y entrent pas
  const inboxRef = useRef({});
  const voiceConv = useRef(null);

  // Réglages effectifs = communs du foyer + personnels du profil actif
  // Profil enfant : réglé depuis le profil principal (Famille), jamais par l'enfant lui-même
  const child = !isMain && profile.child?.on ? { ...DEFAULT_CHILD, ...profile.child } : null;
  const s = { ...DEFAULT_SETTINGS, ...withoutOllama(settingsRaw), ...(isMain ? {} : { ...pickKeys(profile, PERSONAL_SETTINGS), onboarded: true }), ...(child ? { ...CHILD_OVERRIDES, childMode: child } : {}) };
  const sRef = useRef(s);
  sRef.current = s;
  const setSettings = (fn) => {
    const next = typeof fn === 'function' ? fn(sRef.current) : fn;
    sRef.current = next;
    if (isMain) { setSettingsRaw((prev) => ({ ...prev, ...next })); return; }
    const shared = Object.fromEntries(Object.entries(next).filter(([k]) => !PERSONAL_SETTINGS.includes(k) && k !== 'childMode' && !(child && k in CHILD_OVERRIDES)));
    setSettingsRaw((prev) => ({ ...prev, ...shared }));
    setProfiles((list) => list.map((p) => (p.id === profile.id ? { ...p, ...pickKeys(next, PERSONAL_SETTINGS) } : p)));
  };
  const agenda = useMemo(() => [...ownAgenda, ...calEvents], [ownAgenda, calEvents]);
  const notifyRef = useRef(null);
  // Plages horaires du profil enfant (vérifiées chaque minute)
  const [childOk, setChildOk] = useState(() => inChildHours(child));
  useEffect(() => {
    if (!child) return undefined;
    const t = setInterval(() => setChildOk(inChildHours(child)), 60000);
    return () => clearInterval(t);
  }, [child?.from, child?.to, child?.days?.join()]);
  // Journal pour les parents (clé globale childReports)
  const childReport = async (text) => {
    if (!child) return;
    const r = (await bridge.store.get('childReports')) || {};
    await bridge.store.set('childReports', addReport(r, profile.id, text));
  };
  // Agenda intelligent : un rendez-vous arrive sur un créneau planifié → CLARA le replace et prévient
  useEffect(() => {
    if (settingsRaw.autoReplan === false) return;
    const bad = conflicts(agenda).filter((b) => b.date >= localDate());
    if (!bad.length) return;
    const hours = { ...PLAN_HOURS, ...(settingsRaw.planHours || {}) };
    let evs = [...agenda];
    const moves = [];
    for (const b of bad) {
      const to = replan(b, evs, { hours });
      if (!to) continue;
      moves.push({ id: b.id, title: b.title, ...to });
      evs = evs.map((e) => (e.id === b.id ? { ...e, ...to } : e));
    }
    if (!moves.length) return;
    setAgenda((l) => l.map((e) => { const m = moves.find((x) => x.id === e.id); return m ? { ...e, date: m.date, time: m.time } : e; }));
    const t = setTimeout(() => notifyRef.current?.('Agenda réorganisé', moves.map((m) => `${m.title.replace(/^⏱ /, '')} → ${new Date(m.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })} ${m.time}`).join(' · '), 'agenda'), 0);
    return () => clearTimeout(t);
  }, [agenda]);
  const refs = useRef({});
  refs.current = { procedures, parcels, energy, household, fileIndex, nightQueue, mailTags, subscriptions, watches, reminders, agenda, tasks, agents, family, settings: s, routines, memories, calendars, wellbeing, projects, focus, skills, goals, userProfile };


  const log = (text) => setActivity((a) => [{ id: uid(), at: Date.now(), text }, ...a].slice(0, 60));
  /** Notification Windows + entrée dans le centre de notifications (cloche). */
  const notify = (title, body, target, force = false) => {
    // Mode Focus : les notifications à l'écran sont coupées (elles restent dans la cloche)
    const f = refs.current.focus;
    const muted = f?.running && f.mode === 'work' && !f.paused && refs.current.settings.focusMute !== false && !force;
    // CLARA au premier plan : message dans l'application au lieu de Windows. Les rappels gardent la notification Windows (et son son).
    const inApp = !muted && !force && target !== 'reminders' && document.hasFocus();
    if (inApp) setToasts((l) => pushToast(l, { id: uid(), title: title.replace(/^C\.L\.A\.R\.A — /, ''), body, page: target }));
    if (!muted) bridge.notify(title, body, target, inApp);
    setNotifications((l) => [{ id: uid(), at: Date.now(), title, body, page: target, read: false }, ...(l || [])].slice(0, 100));
  };
  /* Veille : pages et recherches Web surveillées, résumé de ce qui est nouveau (une fois par jour, ou à la demande). */
  const veilleBusy = useRef(false);
  const runWatches = async (onlyId = null) => {
    const st = sRef.current;
    if (veilleBusy.current || !st.web || !st.model) return { ok: false, error: !st.web ? 'Le mode Web est désactivé (Paramètres).' : 'Aucun modèle choisi.' };
    veilleBusy.current = true;
    const day = localDate();
    try {
      for (const w of refs.current.watches.filter((x) => (onlyId ? x.id === onlyId : isDue(x, new Date(), st.watchHour ?? 8)))) {
        const items = [];
        for (const url of w.urls || []) {
          const r = await bridge.web.fetch(url);
          if (r.ok) items.push({ key: url, url, title: r.title, text: r.text.slice(0, 6000) });
        }
        if (w.query) {
          const r = await bridge.web.search(w.query);
          for (const x of (r.ok ? r.results : []).slice(0, 8)) items.push({ key: x.url, url: x.url, title: x.title, text: x.snippet });
        }
        const fresh = newItems(w, items);
        let digest = null;
        if (fresh.length) {
          const text = await askOnce({ model: st.model, temperature: 0.3, prompt: digestPrompt(w.topic, fresh.slice(0, 8), !w.lastRun) });
          if (!nothingNew(text)) {
            digest = { at: Date.now(), text, sources: fresh.slice(0, 8).map((x) => ({ title: x.title, url: x.url })) };
            notify(`Veille : ${w.topic}`, text.replace(/[#*`]/g, '').replace(/\[S\d+\]/g, '').slice(0, 300), 'watch');
          }
        }
        setWatches((l) => l.map((x) => (x.id === w.id ? { ...x, lastRun: day, lastCheck: Date.now(), seen: updateSeen(x, items), digests: digest ? [digest, ...(x.digests || [])].slice(0, 20) : x.digests || [] } : x)));
        log(`Veille « ${w.topic} » : ${digest ? 'du nouveau' : 'rien de nouveau'}`);
      }
      return { ok: true };
    } catch (e) { log('Veille en échec : ' + e.message); return { ok: false, error: e.message }; } finally { veilleBusy.current = false; }
  };
  useEffect(() => {
    if (!boot.ready) return undefined;
    const t = setInterval(() => { if (sRef.current.web && refs.current.watches?.some((w) => isDue(w, new Date(), sRef.current.watchHour ?? 8))) runWatches(); }, 20 * 60 * 1000);
    const first = setTimeout(() => runWatches(), 3 * 60 * 1000);
    return () => { clearInterval(t); clearTimeout(first); };
  }, [boot.ready]);

  // Résumé des mails du matin et renouvellements d'abonnements (lecture seule, une fois par jour)
  useEffect(() => {
    if (!boot.ready) return undefined;
    const check = async () => {
      const st = sRef.current; const now = new Date(); const today = localDate();
      const subs = refs.current.subscriptions || [];
      if (localStorage.getItem('clara.subsAlert') !== today) {
        const due = renewalsDue(subs, now, 3);
        if (due.length) {
          localStorage.setItem('clara.subsAlert', today);
          notifyRef.current?.('Abonnements à renouveler', due.map((x) => `${x.service} le ${new Date(x.next + 'T12:00').toLocaleDateString('fr-FR')}${x.amount ? ` (${x.amount.toLocaleString('fr-FR')} €)` : ''}`).join(' · '), 'mails');
        }
      }
      if (!st.mailDigest || !st.mail?.host || now.getHours() < (st.mailDigestHour ?? 8) || localStorage.getItem('clara.mailDigest') === today) return;
      const r = await bridge.mail.list(40);
      if (!r?.ok) return;
      localStorage.setItem('clara.mailDigest', today);
      const d = mailDigest(r.mails, refs.current.mailTags || {});
      if (d.count) notifyRef.current?.('Courrier du matin', d.text, 'mails');
    };
    const t = setInterval(check, 15 * 60 * 1000);
    const first = setTimeout(check, 90 * 1000);
    return () => { clearInterval(t); clearTimeout(first); };
  }, [boot.ready]);

  // Maison : rappels de prise (toutes les 5 min), puis une fois par jour stock, vaccins, voiture, plantes, garanties
  useEffect(() => {
    if (!boot.ready) return undefined;
    const check = () => {
      const h = { ...EMPTY_HOUSEHOLD, ...(refs.current.household || {}) }; const now = new Date(); const today = localDate();
      let rem = {};
      try { rem = JSON.parse(localStorage.getItem('clara.medReminded') || '{}'); } catch { rem = {}; }
      if (rem.day !== today) rem = { day: today };
      const due = dosesToRemind(h.meds, h.doses, now, rem);
      if (due.length) {
        due.forEach((d) => { rem[d.key] = 1; });
        localStorage.setItem('clara.medReminded', JSON.stringify(rem));
        notifyRef.current?.('Médicaments à prendre', due.map((d) => `${d.med.name}${d.med.dose ? ` (${d.med.dose})` : ''}${d.med.person ? ` pour ${d.med.person}` : ''} à ${d.time}`).join(' · '), 'family');
      }
      if (now.getHours() < 9 || localStorage.getItem('clara.houseDaily') === today) return;
      localStorage.setItem('clara.houseDaily', today);
      const lines = [
        ...stockAlerts(h.meds).map((m) => `${m.name} : plus que ${daysLeft(m)} jour(s) de traitement`),
        ...vaccinesDue(h.vaccines, now, 30).map((v) => `Vaccin ${v.name}${v.person ? ` (${v.person})` : ''} le ${new Date(v.next + 'T12:00').toLocaleDateString('fr-FR')}`),
        ...h.cars.flatMap((c) => carDue(c, now, 30).map((x) => `${c.name} : ${x.label}${x.date ? ` le ${new Date(x.date + 'T12:00').toLocaleDateString('fr-FR')}` : ''}${x.late ? ' (dépassé)' : ''}`)),
        ...(plantsToWater(h.plants, now).length ? [`À arroser : ${plantsToWater(h.plants, now).map((p) => p.name).join(', ')}`] : []),
        ...warrantiesEnding(h.items, now, 30).map((i) => `Garantie de ${i.name} jusqu’au ${new Date(i.warrantyUntil + 'T12:00').toLocaleDateString('fr-FR')}`),
      ];
      if (lines.length) notifyRef.current?.('Maison : à prévoir', lines.slice(0, 6).join(' · '), 'family');
    };
    const t = setInterval(check, 5 * 60 * 1000);
    const first = setTimeout(check, 60 * 1000);
    return () => { clearInterval(t); clearTimeout(first); };
  }, [boot.ready]);

  // Démarches, colis, énergie : un point par jour (après 9 h) ; briefing du matin dans le salon d'annonces Discord
  const adminBusy = useRef(false);
  useEffect(() => {
    if (!boot.ready) return undefined;
    if (isMain) reloadWorkspaces();
    const check = async () => {
      if (adminBusy.current || child) return;
      adminBusy.current = true;
      try {
        const now = new Date(); const today = localDate(); const st = sRef.current;
        if (isMain) {
          const { briefDue, morningBrief } = await import('./remoteCommands.js');
          const dc = await bridge.discord.status();
          if (dc.connected && briefDue(dc.salons?.morning, localStorage.getItem('clara.discordBrief'), now)) {
            const r = await bridge.discord.post(morningBrief(dataRef.current, st.userName, now));
            if (r.ok) localStorage.setItem('clara.discordBrief', today);
          }
        }
        const dayKey = 'clara.adminDaily.' + profile.id;
        if (now.getHours() < 9 || localStorage.getItem(dayKey) === today) return;
        localStorage.setItem(dayKey, today);
        if (st.ha?.url) {
          const r = await bridge.ha.energy();
          if (r.ok && r.sensors.length) setEnergy((x) => ({ ...EMPTY_ENERGY, ...x, sensors: snapshot(x?.sensors, r.sensors.filter((s2) => !(x?.ignored || []).includes(s2.id)), today) }));
        }
        let pl = refs.current.parcels || [];
        if (st.parcelScan === true && st.mail?.user) {
          try { const r = await scanParcels(bridge.mail, pl, 60); if (r.found.length) { pl = r.apply(pl); setParcels(r.apply); } } catch (e) { bridge.log?.error?.('colis', e.message); }
        }
        const steps = stepsDue(refs.current.procedures, today);
        if (steps.length) notifyRef.current?.('Démarches à faire', steps.slice(0, 5).map((x) => `${x.title}${x.late ? ' (en retard)' : ''}`).join(' · '), 'papers');
        const pa = parcelAlerts(pl, today);
        if (pa.length) notifyRef.current?.('Colis : délais à surveiller', pa.slice(0, 5).map((x) => x.text).join(' · '), 'papers');
        const en = { ...EMPTY_ENERGY, ...refs.current.energy };
        const odd = [...spikes(en.sensors).map((x) => `${x.name} : ${x.kwh} kWh au lieu de ${x.usual}`), ...en.meters.map((m) => [m, meterAnomaly(m)]).filter(([m, a]) => a && m.readings[m.readings.length - 1].date >= localDate(new Date(Date.now() - 2 * 86400000))).map(([m, a]) => `${m.name} : +${a.pct} %`)];
        if (odd.length) notifyRef.current?.('Énergie : consommation inhabituelle', odd.slice(0, 4).join(' · '), 'family');
      } finally { adminBusy.current = false; }
    };
    const t = setInterval(check, 5 * 60 * 1000);
    const first = setTimeout(check, 75 * 1000);
    return () => { clearInterval(t); clearTimeout(first); };
  }, [boot.ready]);

  // Déclencheurs avancés des routines (mail, inactivité, USB, alimentation, rendez-vous) et file de nuit
  const trig = useRef({ armed: {}, fired: {}, drives: null, mailUid: null, busy: new Set(), lastMail: 0, night: false });
  const runNightRef = useRef(null);
  runNightRef.current = async (force = false) => {
    const T = trig.current;
    if (T.night) return;
    const st = sRef.current;
    const idle = await bridge.sys.idle();
    const night = nightReady({ nightFrom: st.nightFrom, nightTo: st.nightTo, lastNight: localStorage.getItem('clara.lastNight') }, new Date(), idle, isOnBattery());
    if (!force && !night) return;
    const jobs = (refs.current.nightQueue || []).filter((j) => j.status === 'pending');
    const nightRoutines = force ? [] : refs.current.routines.filter((r) => r.enabled && r.trigger === 'night');
    if (!jobs.length && !nightRoutines.length) return;
    if (night) localStorage.setItem('clara.lastNight', night);
    if (!st.model) return;
    T.night = true;
    await bridge.sys.keepAwake(true);
    let done = 0;
    try {
      for (const j of jobs) {
        setNightQueue((l) => l.map((x) => (x.id === j.id ? { ...x, status: 'running' } : x)));
        try {
          const agentCtx = { data: dataRef.current, settings: sRef.current, home: { ...home, sdOnline }, convs: [], source: 'routine' };
          const { text, actions } = await runAgent({ label: 'File de nuit', model: st.model, verify: true, system: [`Tu es C.L.A.R.A, l'assistante de ${st.userName}. Tu travailles seule pendant la nuit : fais le travail demandé de façon complète et soignée, avec tes outils si besoin, puis rends un résultat directement utilisable, en français, sans poser de question.`, PRINCIPLES, TOOL_RULES, userContext(dataRef.current, st, { query: j.prompt }), nowLine()].join('\n\n'), prompt: j.prompt, ctx: agentCtx });
          const result = actions.length ? `${text}\n\n**Actions effectuées :**\n${actions.map((a) => '- ' + a).join('\n')}` : text;
          setNightQueue((l) => l.map((x) => (x.id === j.id ? { ...x, status: 'done', result, doneAt: Date.now() } : x)));
          done++;
        } catch (e) { setNightQueue((l) => l.map((x) => (x.id === j.id ? { ...x, status: 'error', result: 'Échec : ' + e.message, doneAt: Date.now() } : x))); }
      }
      for (const r of nightRoutines) { await runRoutine(r, { kind: 'night' }); done++; }
    } finally {
      await bridge.sys.keepAwake(false);
      T.night = false;
    }
    if (done) { if (force) notify('File de nuit', `${done} travail(s) terminé(s).`, 'agents'); else localStorage.setItem('clara.nightReport', String(done)); }
  };
  useEffect(() => {
    if (!boot.ready) return undefined;
    const T = trig.current;
    const fire = (r, payload) => {
      if (T.busy.has(r.id)) return;
      T.busy.add(r.id);
      setRoutines((l) => l.map((x) => (x.id === r.id ? { ...x, lastAt: Date.now() } : x)));
      runRoutine(r, payload).finally(() => T.busy.delete(r.id));
    };
    const active = (kind) => refs.current.routines.filter((r) => r.enabled && r.trigger === kind);
    const offPower = onPowerChange((battery) => active('power').filter((r) => (r.power || 'battery') === (battery ? 'battery' : 'ac')).forEach((r) => fire(r, { kind: 'power', battery })));
    const tick = async () => {
      const now = new Date();
      // Rapport du matin de la file de nuit, au retour de l'utilisateur
      const idle = await bridge.sys.idle();
      const rep = localStorage.getItem('clara.nightReport');
      if (rep && idle < 60 && now.getHours() >= 6) { localStorage.removeItem('clara.nightReport'); notify('Travaux de la nuit terminés', `${rep} travail(s) prêt(s) : Agents IA › File de nuit.`, 'agents'); }
      for (const r of active('idle')) { const res = idleFire(r, idle, T.armed[r.id]); T.armed[r.id] = res.armed; if (res.fire) fire(r, { kind: 'idle', minutes: Math.round(idle / 60) }); }
      for (const r of active('event')) {
        const before = r.beforeMin ?? 15;
        for (const e of eventsDueSoon(refs.current.agenda, before, now, T.fired)) { T.fired[`${e.id}@${e.date}`] = 1; fire(r, { kind: 'event', title: e.title, time: e.time, before }); }
      }
      if (active('usb').length) {
        const cur = await bridge.usb.drives().catch(() => null);
        if (cur) { for (const d of newDrives(T.drives, cur)) active('usb').filter((r) => usbMatches(r, d)).forEach((r) => fire(r, { kind: 'usb', label: d.label, mount: d.mount })); T.drives = cur; }
      } else T.drives = null;
      const st = sRef.current;
      if (active('mail').length && st.mail?.host && Date.now() - T.lastMail > 5 * 60000) {
        T.lastMail = Date.now();
        const r = await bridge.mail.list(20).catch(() => null);
        if (r?.ok) {
          const saved = localStorage.getItem('clara.trigMailUid');
          const { fresh, lastUid } = newMails(r.mails, T.mailUid ?? (saved ? Number(saved) : null));
          T.mailUid = lastUid; localStorage.setItem('clara.trigMailUid', String(lastUid));
          for (const m of fresh.slice(0, 5)) {
            const rs = active('mail').filter((x) => mailMatches(x, m));
            if (!rs.length) continue;
            const full = await bridge.mail.read(m.uid).catch(() => null);
            rs.forEach((x) => fire(x, { kind: 'mail', from: m.from, subject: m.subject, text: full?.ok ? full.text : '' }));
          }
        }
      }
      runNightRef.current?.();
    };
    const t = setInterval(() => { tick().catch(() => {}); }, 60000);
    return () => { clearInterval(t); offPower(); };
  }, [boot.ready]);

  useBackgroundJobs({ refs, boot, s, log, notify, setSettings, setFocus, setFocusSessions, setReminders, setGoals, setUserProfile });
  /* --- Navigation avec historique (bouton Retour, Alt+←, bouton « précédent » de la souris) --- */
  const pageRef = useRef('home');
  pageRef.current = page;
  const navRef = useRef(null);
  const shownPage = useRef(page);
  useLayoutEffect(() => { slideNav(navRef.current, shownPage.current, page); shownPage.current = page; }, [page]);
  const historyRef = useRef([]);
  const [history, setHistory] = useState([]);
  const go = (p) => {
    if (!p || p === pageRef.current) return;
    if (child && !CHILD_PAGES.includes(p)) return;
    historyRef.current = [...historyRef.current, pageRef.current].slice(-40);
    setHistory(historyRef.current);
    setPage(p);
  };
  const back = () => {
    // Une page peut d'abord fermer sa propre sous-vue (ex. détail d'un projet).
    if (!window.dispatchEvent(new CustomEvent('clara:back', { cancelable: true }))) return;
    const h = historyRef.current;
    if (!h.length) { if (pageRef.current !== 'home') setPage('home'); return; }
    historyRef.current = h.slice(0, -1);
    setHistory(historyRef.current);
    setPage(h[h.length - 1]);
  };
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    const key = (e) => {
      if ((e.altKey && e.key === 'ArrowLeft') || e.key === 'BrowserBack') { e.preventDefault(); backRef.current(); }
    };
    const mouse = (e) => { if (e.button === 3) { e.preventDefault(); backRef.current(); } };
    window.addEventListener('keydown', key);
    window.addEventListener('mouseup', mouse);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mouseup', mouse); };
  }, []);
  const prevPage = history.length ? history[history.length - 1] : page !== 'home' ? 'home' : null;
  const backLabel = prevPage ? NAV.find((n) => n.id === prevPage)?.label : null;

  const [avatarOpen, setAvatarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const ask = (text, opts = {}) => { setPendingPrompt({ text, id: uid(), ...opts }); go('chat'); };

  // Apparence (thème, accent, taille, accessibilité)
  useEffect(() => { applyAppearance(s); }, [s.theme, s.ambience, s.accent, s.textScale, s.highContrast, s.reduceMotion]);  

  // Démarrage : historique éphémère
  useEffect(() => {
    if (initialSettings.keepHistory === false) bridge.store.set(pkey('conversations'), []);
  }, []);  

  // Événements venant de Windows (icône, notifications, raccourci global)
  useEffect(() => {
    // Outils des serveurs MCP actifs (mis à jour quand un serveur démarre ou s'arrête)
    const loadMcp = () => bridge.mcp.tools().then(setMcpTools).catch(() => {});
    loadMcp();
    const offs = [
      bridge.app.onNavigate((p) => go(p)),
      bridge.mcp.onChanged(loadMcp),
      bridge.app.onHandsFree(() => setHandsFree(true)),
      // « Qu'est-ce que je vois ? » (raccourci global) : capture jointe à une question
      bridge.app.onScreenExplain(async (png) => {
        const image = await shrinkImage(png, 'image/png');
        ask('Explique-moi simplement ce que montre cet écran. S’il y a un message d’erreur ou un problème, dis ce qu’il signifie et comment le régler, étape par étape.',
          { files: [{ name: `Écran ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, image }] });
      }),
      bridge.quick.onAsk((text, opts) => ask(text, {
        keepConv: quickConv, silent: true,
        onProgress: (partial) => bridge.quick.answer({ text: partial, partial: true }),
        onDone: (answer) => bridge.quick.answer({ text: answer, voice: !!opts.voice }),
      })),
      bridge.usb.onDone((r) => log(`Sauvegarde USB enregistrée sur « ${r.drive} »`)),
      // Questions posées depuis le compagnon mobile (Wi-Fi local)
      // … et depuis Telegram / Discord, avec vocaux, photos et documents
      bridge.remote.onAsk(async ({ id, text, source, file, command, salon }) => {
        const keepConv = source === 'telegram' ? telegramConv : source === 'discord' ? (salon ? discordSalonConv : discordConv) : remoteConv;
        const send = (t, extra = {}) => ask(t, { keepConv, silent: true, remote: true, ...extra, onDone: (answer) => bridge.remote.answer(id, (extra.prefix || '') + answer) });
        if (command) { // commandes « / », boutons et salon de notes : sans IA, sauf /clara et /meteo
          try {
            const { runCommand } = await import('./remoteCommands.js');
            const r = runCommand(command, dataRef.current, sRef.current);
            if (r.ask) send(r.ask); else bridge.remote.answer(id, r.text, { buttons: r.buttons || [], ok: r.ok !== false });
          } catch (e) { bridge.remote.answer(id, 'Commande impossible : ' + (e.message || e), { ok: false }); }
          return;
        }
        if (!file) { send(text); return; }
        try {
          const { handleInbox } = await import('./inbox.js');
          const { ocrImage } = await import('./ocr.js');
          const r = await handleInbox(file, text, { settings: sRef.current, data: dataRef.current, indexDoc: inboxRef.current.indexDoc, transcribe, loadAttachment, shrinkImage, ocrImage });
          if (r.reply) bridge.remote.answer(id, r.reply);
          else if (r.ask.heard && source !== 'companion') {
            ask(r.ask.text, { keepConv, silent: true, remote: true, onDone: async (answer) => {
              const { makeVoiceReply } = await import('./voiceReply.js');
              const voice = await makeVoiceReply(answer, sRef.current).catch(() => null);
              bridge.remote.answer(id, `🎙 « ${r.ask.heard} »\n\n${answer}`, voice ? { voice } : undefined);
            } });
          } else send(r.ask.text, { files: r.ask.files || [], prefix: r.ask.heard ? `🎙 « ${r.ask.heard} »\n\n` : '' });
        } catch (e) { bridge.remote.answer(id, 'Je n’ai pas pu traiter ce fichier : ' + (e.message || e)); }
      }),
      // Dictée partout : écoute → transcription locale → le processus principal colle le texte
      bridge.dictate.onToggle(async (start) => {
        if (!start) { stopListening(); return; }
        const st = sRef.current;
        if (!st.voiceConsent) {
          bridge.dictate.state('error', 'Activez d’abord la voix (micro) dans CLARA');
          return;
        }
        try {
          bridge.dictate.state('listening');
          const audio = await listenUtterance({ waitForSpeech: true, silenceMs: 1800, maxMs: 120000, startTimeoutMs: 15000 });
          if (!audio) { bridge.dictate.state('done', ''); return; }
          bridge.dictate.state('transcribing');
          const t = await transcribe(audio, st.voiceModel);
          bridge.dictate.state('done', t.trim());
          if (t.trim()) log(`Dictée : ${t.trim().slice(0, 40)}`);
        } catch (e) {
          bridge.dictate.state('error', String(e.message || e).slice(0, 80));
        }
      }),
    ];
    const h = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen((v) => !v); }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); setSettings((p) => ({ ...p, navMini: !p.navMini })); } };
    window.addEventListener('keydown', h);
    return () => { offs.forEach((f) => f()); window.removeEventListener('keydown', h); };
  }, []);  

  // Modèles : Strata, et les modèles en ligne activés
  const refreshModels = async () => {
    const r = await bridge.ai.models();
    setAiOnline(!!r.models?.find((m) => m.strata)?.up);
    if (r.ok) { setModels(r.models); setModelInfo(r.models); }
  };
  useEffect(() => { refreshModels(); const t = setInterval(() => !isSaving(refs.current.settings) && refreshModels(), 60000); return () => clearInterval(t); }, []);  
  useEffect(() => { if (withoutOllama(settingsRaw) !== settingsRaw) setSettingsRaw(withoutOllama); }, [settingsRaw]);
  const visionModel = pickVision(s, models);
  useEffect(() => { setOcrModel(visionModel); }, [visionModel]);
  // Mini-CLARA flottante : fichier déposé → analyse dans la Discussion ; « Masquer la bulle » → réglage désactivé
  useEffect(() => {
    const offFile = bridge.bubble.onFile(async (file) => {
      try { const { loadAttachment } = await import('./pages/Chat.jsx'); ask('', { files: [await loadAttachment(file)] }); }
      catch (e) { notify('C.L.A.R.A', 'Fichier illisible : ' + e.message, 'chat', true); }
    });
    const offDis = bridge.bubble.onDisabled(() => setSettings((p) => ({ ...p, bubble: false })));
    return () => { offFile(); offDis(); };
  }, []);  
  useEffect(() => { const h = () => setWhatsNew(CHANGELOG.slice(0, 3)); window.addEventListener('clara:whatsnew', h); return () => window.removeEventListener('clara:whatsnew', h); }, []);
  // « Quoi de neuf » : une fois après chaque mise à jour (pas au tout premier lancement)
  useEffect(() => {
    if (!boot.ready || boot.locked || s.lastSeenVersion === APP_VERSION) return;
    const entries = s.onboarded ? newSince(s.lastSeenVersion || '2.1.0') : [];
    setSettings((p) => ({ ...p, lastSeenVersion: APP_VERSION }));
    if (entries.length) setWhatsNew(entries);
  }, [boot.ready, boot.locked, s.onboarded]);  

  // Tutoriel proposé une fois à qui utilisait CLARA avant la version 2.28 (sinon, Onboarding s'en charge)
  const askGuide = boot.ready && !boot.locked && isMain && s.onboarded && !s.guideAsked;

  // Économie d'énergie (sur batterie) : modèle déchargé de la mémoire, vérifications de fond espacées.
  const saving = usePowerSaving(s); const weak = useWeakGpu();
  useEffect(() => { const d = document.documentElement.dataset; d.saving = String(!!saving || weak); d.soft = String(weak); }, [saving, weak]); // transitions des pages coupées
  useEffect(() => {
    const f1 = (e) => { if (e.key === 'F1') { e.preventDefault(); setHelpOpen((v) => !v); } };
    window.addEventListener('keydown', f1); return () => window.removeEventListener('keydown', f1);
  }, []);
  useEffect(() => {
    if (!saving) return;
    log('Sur batterie : mode économie d’énergie (vérifications espacées)');
  }, [saving]);  

  // Strata : les consignes sont lues d'avance, la première question n'attend plus (Discussion s'en charge quand elle est ouverte)
  const strataUp = !!models.find((m) => m.strata)?.up;
  useEffect(() => {
    if (strataUp && page === 'home' && isStrataModel(s.model) && !saving) import('./strataLive.js').then((x) => x.prime({ data: dataRef.current, settings: s, home, convs: [] }));
  }, [strataUp, s.model, page === 'home', saving]);  

  // Bannière personnalisée
  const loadBanner = () => bridge.banner.get().then(setBanner);
  useEffect(() => { loadBanner(); }, []);

  // Mot d'activation « Hey CLARA »
  useEffect(() => {
    if (!boot.ready || boot.locked || !s.wakeWord || !s.voiceConsent || handsFree) { stopWakeWord(); return undefined; }
    startWakeWord(s.voiceModel, (command) => {
      log(`« Hey CLARA » : ${command.slice(0, 40)}`);
      // Par défaut, « Hey CLARA » ouvre le HUD mains libres : la conversation continue à la voix.
      if (s.wakeHud !== false) { setHfInitial(command); setHandsFree(true); return; }
      ask(command, { voice: true, keepConv: voiceConv });
    });
    return () => stopWakeWord();
  }, [boot.ready, boot.locked, s.wakeWord, s.voiceConsent, s.voiceModel, handsFree]);  


  // Routines programmées
  /** Exécute une routine : agent avec outils (il peut créer tâches, rappels, rechercher…), contexte du jour, et éventuel fichier déclencheur. */
  const runRoutine = async (r, trigger = null) => {
    const { tasks: tk, settings: st } = refs.current;
    if (!st.model) return;
    const ctx = [`Tu es C.L.A.R.A, l'assistante personnelle de ${st.userName}. Réponds en français, de façon claire, structurée et chaleureuse.`, PRINCIPLES,
      userContext(dataRef.current, st, { query: r.prompt }), `Tâches terminées récemment :\n${tk.filter((t) => t.done).slice(0, 10).map((t) => '- ' + t.title).join('\n') || '(aucune)'}`, nowLine()].join('\n\n');
    const prompt = trigger?.kind
      ? r.prompt + triggerContext(trigger.kind, trigger)
      : trigger
        ? `${r.prompt}\n\nNouveau fichier détecté dans le dossier surveillé : « ${trigger.name} ». Contenu :\n${trigger.text.slice(0, 12000)}`
        : r.prompt;
    try {
      const agentCtx = { data: dataRef.current, settings: st, home: { ...home, sdOnline }, convs: [] };
      const { text, actions } = r.useTools === false
        ? { text: await askOnce({ model: st.model, system: ctx, prompt, temperature: 0.6 }), actions: [] }
        : await runAgent({ label: `${trigger?.kind === 'night' ? 'Nuit' : 'Routine'} « ${r.name} »`, model: st.model, system: ctx + '\n\n' + TOOL_RULES + '\n\nTu exécutes une automatisation, sans personne pour te répondre : utilise tes outils si la demande implique de créer des tâches, rappels, rendez-vous, notes ou de chercher une information, puis résume ce que tu as fait.', prompt, ctx: agentCtx });
      const result = actions.length ? `${text}\n\n**Actions effectuées :**\n${actions.map((a) => '- ' + a).join('\n')}` : text;
      setRoutines((l) => l.map((x) => (x.id === r.id ? { ...x, lastRun: trigger ? x.lastRun : today(), lastAt: Date.now(), lastResult: result } : x)));
      notify(`C.L.A.R.A — ${r.name}`, (actions.length ? `${actions.length} action(s) · ` : '') + text.replace(/[#*`]/g, '').slice(0, 200), 'agents');
      log(`Routine exécutée : ${r.name}${actions.length ? ` (${actions.length} action(s))` : ''}`);
    } catch (e) {
      log(`Routine « ${r.name} » en échec : ${e.message}`);
    }
  };
  useEffect(() => {
    const t = setInterval(() => {
      const now = new Date();
      const dow = ((now.getDay() + 6) % 7) + 1; // 1 = lundi
      const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      refs.current.routines.filter((r) => r.enabled && (r.trigger || 'schedule') === 'schedule' && r.days.includes(dow) && r.time <= hm && r.lastRun !== today())
        .slice(0, 1).forEach((r) => {
          setRoutines((l) => l.map((x) => (x.id === r.id ? { ...x, lastRun: today() } : x)));
          runRoutine(r);
        });
    }, 30000);
    return () => clearInterval(t);
  }, []);  

  // Calendriers externes (.ics)
  const syncCalendars = async (onlyId) => {
    setSyncing(true);
    const cals = refs.current.calendars.filter((c) => !onlyId || c.id === onlyId);
    const results = {};
    for (const c of cals) {
      try {
        let text = c.ics;
        if (c.url) {
          const r = await bridge.cal.fetch(c.url);
          if (!r.ok) throw new Error(r.error);
          text = r.text;
        }
        const evs = expandEvents(parseICS(text), { source: c.name, sourceId: c.id });
        results[c.id] = { events: evs };
      } catch (e) {
        results[c.id] = { error: e.message };
      }
    }
    setCalEvents((old) => [
      ...old.filter((e) => refs.current.calendars.some((c) => c.id === e.sourceId) && !results[e.sourceId]?.events),
      ...Object.values(results).flatMap((r) => r.events || []),
    ]);
    setCalendars((l) => l.map((c) => (results[c.id]
      ? { ...c, error: results[c.id].error || null, ...(results[c.id].events ? { lastSync: Date.now(), count: results[c.id].events.length } : {}) }
      : c)));
    setSyncing(false);
  };
  useEffect(() => {
    if (!boot.ready) return undefined;
    const t0 = setTimeout(() => refs.current.calendars.length && syncCalendars(), 4000);
    const t = setInterval(() => refs.current.calendars.some((c) => c.url) && syncCalendars(), 30 * 60000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [boot.ready]);  
  // Nettoie les événements d'un calendrier retiré
  useEffect(() => {
    setCalEvents((old) => (old.some((e) => !calendars.some((c) => c.id === e.sourceId)) ? old.filter((e) => calendars.some((c) => c.id === e.sourceId)) : old));
  }, [calendars]);  

  // Maison connectée (Home Assistant)
  const refreshHome = async () => {
    if (!refs.current.settings.ha?.url || !refs.current.settings.ha?.token) { setHome({ entities: [] }); return; }
    const r = await bridge.ha.states();
    setHome(r.ok ? { entities: r.entities } : { entities: [], error: r.error });
  };
  useEffect(() => { if (boot.ready) refreshHome(); }, [boot.ready, s.ha?.url, s.ha?.token]);  




  /** Indexe un document dans la base de connaissances (découpage en passages). */
  const indexDoc = async (title, text, source, onProgress, opts = {}) => {
    const chunks = chunkText(text);
    if (!chunks.length) throw new Error('document vide');
    onProgress?.(chunks.length, chunks.length);
    const doc = { id: uid(), title, source, chars: text.length, at: Date.now(), chunks: chunks.map((t) => ({ text: t })) };
    setKnowledge((l) => [doc, ...l.filter((d) => !(source && d.source === source))]);
    if (!opts.silent) log(`Document indexé : ${title}`);
  };

  /* ---- Dossier surveillé : file d'indexation (une seule à la fois, lecture par vision si scanné) ---- */
  const [watchStatus, setWatchStatus] = useState({ queue: 0, current: '', done: 0, errors: 0 });
  const watchQueue = useRef([]);
  const watchBusy = useRef(false);
  const knowledgeRef = useRef(knowledge);
  knowledgeRef.current = knowledge;
  const pumpWatch = async () => {
    if (watchBusy.current) return;
    watchBusy.current = true;
    while (watchQueue.current.length) {
      const f = watchQueue.current.shift();
      setWatchStatus((st) => ({ ...st, queue: watchQueue.current.length, current: f.name }));
      try {
        const { readTextSmart } = await import('./ocr.js');
        const t = await readTextSmart(f.path);
        if (t.text?.trim()) {
          await indexDoc(f.name, t.text, f.path, null, { silent: true });
          // Automatisations déclenchées par un nouveau fichier (seulement pour les fichiers arrivés en direct)
          if (f.live) refs.current.routines.filter((r) => r.enabled && r.trigger === 'watch').forEach((r) => runRoutine(r, { name: f.name, text: t.text }));
        }
        setWatchStatus((st) => ({ ...st, done: st.done + 1 }));
      } catch (e) {
        bridge.log.error('dossier surveillé', `${f.path} : ${e.message}`);
        setWatchStatus((st) => ({ ...st, errors: st.errors + 1 }));
      }
    }
    watchBusy.current = false;
    setWatchStatus((st) => ({ ...st, queue: 0, current: '' }));
  };
  const enqueueWatch = (files) => {
    const known = new Set(watchQueue.current.map((f) => f.path));
    watchQueue.current.push(...files.filter((f) => !known.has(f.path)));
    setWatchStatus((st) => ({ ...st, queue: watchQueue.current.length }));
    pumpWatch();
  };
  const scanWatchFolder = async () => {
    if (!s.watchFolder) return 0;
    const files = await bridge.fs.watchScan(s.watchFolder);
    const indexed = new Map(knowledgeRef.current.map((d) => [d.source, d.at]));
    const todo = files.filter((f) => !indexed.has(f.path) || indexed.get(f.path) < f.mtime);
    enqueueWatch(todo);
    return todo.length;
  };
  useEffect(() => {
    if (!s.watchEnabled || !s.watchFolder) return undefined;
    const offs = [
      bridge.fs.onWatchFile((f) => enqueueWatch([{ ...f, live: true }])),
      bridge.fs.onWatchRemoved((f) => setKnowledge((l) => l.filter((d) => d.source !== f.path))),
    ];
    const t = setTimeout(scanWatchFolder, 8000); // rattrape ce qui a changé pendant que CLARA était fermée
    return () => { offs.forEach((o) => o()); clearTimeout(t); };
  }, [s.watchEnabled, s.watchFolder]);  
  const watchTools = {
    folder: s.watchFolder, enabled: !!s.watchEnabled, status: watchStatus, ocr: !!visionModel,
    pick: async () => { const d = await bridge.fs.pickFolder(); if (d) setSettings((p) => ({ ...p, watchFolder: d, watchEnabled: true })); },
    toggle: (v) => setSettings((p) => ({ ...p, watchEnabled: v })),
    scan: scanWatchFolder,
  };

  const data = {
    nightQueue, setNightQueue,
    procedures, setProcedures, letters, setLetters, letterSender, setLetterSender, parcels, setParcels, energy, setEnergy, rpgGames, setRpgGames, library, setLibrary, workspaces, reloadWorkspaces,
    household, setHousehold, writings, setWritings, familyStories, setFamilyStories, fileIndex, setFileIndex,
    childReport,
    mailTags, setMailTags, subscriptions, setSubscriptions,
    agenda, setAgenda, tasks, setTasks, reminders, setReminders, activity, log,
    projects, setProjects, memories, setMemories, knowledge, setKnowledge, agents, setAgents,
    family, setFamily, wellbeing, setWellbeing, routines, setRoutines,
    notes, setNotes, focus, setFocus, focusSessions, setFocusSessions, habits, setHabits, budget, setBudget, trips, setTrips,
    contacts, setContacts, removeWithUndo, addWithUndo, actions, setActions,
    skills, setSkills, customAgents, setCustomAgents, watches, setWatches, reviewAgentProposal, goals, setGoals, userProfile, setUserProfile, meetings, setMeetings, customActions, setCustomActions,
    papers, setPapers, flashcards, setFlashcards,
  };
  notifyRef.current = notify;
  const dataRef = useRef(data);
  dataRef.current = data;
  inboxRef.current = { indexDoc };

  if (!boot.ready) return <div className="app" />;
  if (boot.locked && s.pinHash) return <LockScreen pinHash={s.pinHash} name={s.userName} onUnlock={() => setBoot((b) => ({ ...b, locked: false }))} />;

  const activeAgents = AGENTS.filter((a) => agentOn(agents, a.id)).length;

  if (child && !childOk) {
    return (
      <div className="app child-lock">
        <div className="card" style={{ maxWidth: 460, margin: '18vh auto', textAlign: 'center' }}>
          <h2 style={{ fontWeight: 500 }}>C’est l’heure de faire une pause, {s.userName} !</h2>
          <p className="muted">CLARA est disponible {child.from === child.to ? 'certains jours' : `de ${child.from} à ${child.to}`}. À tout à l’heure !</p>
          <button className="btn ghost" onClick={onSwitchProfile}>Changer de profil</button>
        </div>
      </div>
    );
  }
  let content;
  switch (child && !CHILD_PAGES.includes(page) ? 'home' : page) {
    case 'home':
      content = <Home settings={s} setSettings={setSettings} data={data} onAsk={ask} onNavigate={go} banner={banner} onHandsFree={() => setHandsFree(true)} />; break;
    case 'chat':
      content = <Chat settings={s} setSettings={setSettings} models={models} aiOnline={aiOnline} data={data} home={{ ...home, sdOnline }} onExport={exportDoc}
        pendingPrompt={pendingPrompt} clearPending={() => setPendingPrompt(null)} />; break;
    case 'stats': content = <Stats data={data} settings={s} onExport={exportDoc} />; break;
    case 'projects': content = <Projects data={data} settings={s} onAsk={ask} />; break;
    case 'agents': content = <Agents data={data} onChatWith={(id) => ask('', { agent: id })} runRoutine={runRoutine} runNight={(force) => runNightRef.current?.(force)} settings={s} setSettings={setSettings} models={models} />; break;
    case 'agenda': content = <Agenda data={data} calendars={calendars} setCalendars={setCalendars} syncCalendars={syncCalendars} syncing={syncing} settings={s} setSettings={setSettings} />; break;
    case 'tasks': content = <Tasks data={data} />; break;
    case 'goals': content = <Goals data={data} settings={s} onAsk={ask} />; break;
    case 'papers': content = <Papers data={data} settings={s} setSettings={setSettings} onAsk={ask} exportDoc={exportDoc} />; break;
    case 'revision': content = <Revision data={data} settings={s} />; break;
    case 'leisure': content = <Leisure data={data} settings={s} sdOnline={sdOnline} exportDoc={exportDoc} />; break;
    case 'studio': content = <Studio data={data} settings={s} />; break;
    case 'photos': content = <Photos settings={s} setSettings={setSettings} />; break;
    case 'meetings': content = <Meetings data={data} settings={s} setSettings={setSettings} onExport={exportDoc} />; break;
    case 'reminders': content = <Reminders data={data} />; break;
    case 'files':
      content = <Files data={data} settings={s} onAnalyze={(files) => ask('Analyse ce fichier : résume-le, puis donne les points importants et ce qu’il faudrait faire.', { files })}
        onIndex={(name, text, source) => indexDoc(name, text, source)} />; break;
    case 'control': content = <Control agents={data.agents} />; break;
    case 'watch': content = <Watch data={data} settings={s} setSettings={setSettings} runWatches={runWatches} />; break;
    case 'integrations': content = <Integrations settings={s} setSettings={setSettings} />; break;
    case 'tools': content = <Tools onAsk={ask} settings={s} setSettings={setSettings} data={isMain ? data : null} />; break;
    case 'family': content = <Family data={data} settings={s} setSettings={setSettings} home={home} refreshHome={refreshHome} onAsk={ask} childTools={isMain ? { profiles, setProfiles, mainHasPin: !!s.pinHash } : null} />; break;
    case 'wellbeing': content = <Wellbeing data={data} settings={s} setSettings={setSettings} onAsk={(t) => ask(t, { agent: 'coach' })} />; break;
    case 'knowledge': content = <Knowledge data={data} settings={s} indexDoc={indexDoc} onAsk={ask} watch={watchTools} />; break;
    case 'notes': content = <Notes data={data} settings={s} onAsk={ask} indexDoc={indexDoc} exportDoc={exportDoc} />; break;
    case 'contacts': content = <Contacts data={data} onAsk={ask} />; break;
    case 'focus': content = <Focus data={data} settings={s} setSettings={setSettings} />; break;
    case 'mails': content = <Mails settings={s} setSettings={setSettings} onAsk={ask} exportDoc={exportDoc} data={data} />; break;
    case 'security':
      content = <Security settings={s} setSettings={setSettings} onLock={() => setBoot((b) => ({ ...b, locked: true }))}
        onClearChats={() => { bridge.store.set(pkey('conversations'), []); log('Discussions effacées'); }} />; break;
    case 'settings':
    default:
      content = <Settings settings={s} setSettings={setSettings} models={models}
        refreshModels={refreshModels} onBannerChange={loadBanner} onPickAvatar={() => setAvatarOpen(true)}
        data={data}
        importTools={{ setNotes, setTasks, setContacts, setMemories, log, go, model: s.model, userName: s.userName }}
        profileTools={{ currentId: profile.id, mainName: isMain ? s.userName : initialSettings.userName || DEFAULT_SETTINGS.userName, profiles, setProfiles, onSwitch: onSwitchProfile }} />;
  }

  return (
    <div className={'app' + (s.navMini ? ' mini' : '')}>
      <div className="brand"><LogoMark /><Wordmark /></div>
      <TopBar settings={s} aiOnline={aiOnline} onNavigate={go} onSearch={() => setSearchOpen(true)} onHelp={() => setHelpOpen(true)}
        pendingReminders={(notifications || []).filter((n) => !n.read).length}
        onBell={() => setNotifOpen((v) => !v)}
        onBack={back} backLabel={backLabel} onAvatar={() => setAvatarOpen(true)} />
      <aside className="sidebar">
        <nav className="nav" ref={navRef}>
          {navGroups(NAV.filter((n) => !child || CHILD_PAGES.includes(n.id)), { fav: s.navFav, closed: s.navClosed, page, all: s.navMini }).map((g) => (
            <div key={g.name} className="nav-group">
              {g.name === 'Favoris' ? <div className="nav-section">{g.name}</div>
                : <button className="nav-section" aria-expanded={!g.closed} onClick={() => setSettings((p) => ({ ...p, navClosed: toggleIn(p.navClosed || DEFAULT_CLOSED, g.name) }))} title={g.closed ? `Déplier « ${g.name} »` : `Replier « ${g.name} »`}>
                  {g.name}{g.closed && <small>{g.hidden}</small>}<ChevronDown size={13} /></button>}
              {g.items.map(({ id, label, icon: Icon, count }) => {
                const fav = (s.navFav || []).includes(id);
                return (
                  <div key={id} className="nav-row">
                    <button data-nav={id} className={page === id ? 'active' : ''} onClick={() => go(id)} title={s.navMini ? label : undefined} aria-label={s.navMini ? label : undefined}>
                      <Icon size={19} strokeWidth={1.8} /> <span className="nl">{label}</span>
                      {count && <span className="count">{activeAgents}</span>}
                      {id === 'focus' && focus?.running && <span className="count focus-count" title="Session en cours">●</span>}
                    </button>
                    {!s.navMini && <button className={'nav-star' + (fav ? ' on' : '')} title={fav ? 'Retirer des favoris' : 'Mettre en favori'} aria-label={`${fav ? 'Retirer des favoris' : 'Mettre en favori'} : ${label}`} aria-pressed={fav}
                      onClick={() => setSettings((p) => ({ ...p, navFav: toggleIn(p.navFav || [], id) }))}><Star size={14} /></button>}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="side-card" style={{ marginTop: 14 }}>
          <div style={{ position: 'relative', zIndex: 1 }}>
            Aujourd'hui<br />plus simple.<br />Demain plus grand.
            <div className="line" />
          </div>
        </div>
        <div className="side-foot"><button className="nav-fold" onClick={() => setSettings((p) => ({ ...p, navMini: !p.navMini }))} title={`${s.navMini ? 'Déplier' : 'Replier'} le menu (Ctrl+B)`} aria-label={s.navMini ? 'Déplier le menu' : 'Replier le menu'}>{s.navMini ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button><button className="ver" title="Quoi de neuf ?" onClick={() => setWhatsNew(CHANGELOG.slice(0, 3))}>v{APP_VERSION.replace(/\.0$/, '')}</button><span>|</span><span>Premium</span></div>
      </aside>
      <main className="main">
        <FocusBar focus={focus} setFocus={setFocus} onOpen={() => go('focus')} />
        <ErrorBoundary name={page} onHome={() => go('home')}>
          <Suspense fallback={<div className="page"><p className="muted" style={{ padding: 20 }}><Loader2 size={14} className="spin" /> Chargement…</p></div>}>
            {content}
          </Suspense>
        </ErrorBoundary>
      </main>
      {searchOpen && <Suspense fallback={null}><SearchOverlay data={data} onClose={() => setSearchOpen(false)} onNavigate={go} onAsk={ask} /></Suspense>}
      {helpOpen && <Suspense fallback={null}><HelpPanel page={page} onClose={() => setHelpOpen(false)} onAsk={ask} /></Suspense>}
      {exportReq && <ExportDialog req={exportReq} onClose={() => setExportReq(null)} />}
      {askGuide && <Suspense fallback={null}><GuidePrompt onDone={() => setSettings((p) => ({ ...p, guideAsked: true }))} /></Suspense>}
      {whatsNew && !askGuide && <Suspense fallback={null}><WhatsNew entries={whatsNew} onClose={() => setWhatsNew(null)} /></Suspense>}
      <Toasts list={toasts} setList={setToasts} onOpen={go} />
      <JokeRobot pace={s.jokes} busy={toasts.length > 0} away={!!focus?.running || handsFree} />
      {avatarOpen && <AvatarPicker settings={s} setSettings={setSettings} onClose={() => setAvatarOpen(false)} />}
      {notifOpen && (
        <NotificationCenter notifications={notifications} setNotifications={setNotifications} upcoming={reminders.filter((r) => !r.fired).length}
          onClose={() => setNotifOpen(false)} onOpen={(n) => { setNotifOpen(false); if (n.page) go(n.page); }} />
      )}
      {handsFree && (<Suspense fallback={null}>
        <HandsFree settings={s} setSettings={setSettings} data={data} onClose={() => { setHandsFree(false); setHfInitial(''); }} onNavigate={go} initial={hfInitial}
          onAsk={(text, opts) => ask(text, { ...opts, keepConv: voiceConv })} />
      </Suspense>)}
      {!boot.onboarded && !s.onboarded && (<Suspense fallback={null}>
        <Onboarding settings={s} setSettings={setSettings} agents={agents} setAgents={setAgents}
          onPickAvatar={() => setAvatarOpen(true)}
          onDone={() => setBoot((b) => ({ ...b, onboarded: true }))} />
      </Suspense>)}
    </div>
  );
}
