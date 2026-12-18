// Tâches de fond de l'espace de travail : minuterie Focus, rappels, surveillance du PC, pauses,
// briefing et contrôle de sécurité quotidiens. Extrait d'App.jsx (mêmes comportements).
import { useEffect } from 'react';
import { bridge, uid, localDate } from '../bridge.js';
import { agentOn } from '../agents.js';
import { isSaving } from '../power.js';
import { nextBirthday } from '../pages/Family.jsx';
import { checkDue, goalLine } from '../goals.js';
import { curate, profilePrompt, cleanProfile } from '../skills.js';
import { askOnce } from '../ai.js';

const today = () => localDate();

export default function useBackgroundJobs({ refs, boot, s, log, notify, setSettings, setFocus, setFocusSessions, setReminders, setGoals, setUserProfile }) {
  // Minuterie du mode Focus : fin de session → pause automatique, fin de pause → retour
  useEffect(() => {
    const t = setInterval(() => {
      const f = refs.current.focus;
      if (!f?.running || f.paused || Date.now() < f.endsAt) return;
      if (f.mode === 'work') {
        setFocusSessions((l) => [{ id: uid(), at: Date.now(), minutes: f.work, task: f.taskTitle || '' }, ...(l || [])].slice(0, 500));
        log(`Session Focus terminée : ${f.work} min${f.taskTitle ? ` — ${f.taskTitle}` : ''}`);
        if (refs.current.settings.focusAutoBreak !== false) {
          setFocus({ ...f, mode: 'break', endsAt: Date.now() + f.brk * 60000 });
          notify('C.L.A.R.A — Focus', `Bravo ! ${f.work} min de concentration. Pause de ${f.brk} min.`, 'focus', true);
        } else {
          setFocus({ running: false });
          notify('C.L.A.R.A — Focus', `Session de ${f.work} min terminée. Bravo !`, 'focus', true);
        }
      } else {
        setFocus({ running: false });
        notify('C.L.A.R.A — Focus', 'Fin de la pause. Prêt pour une nouvelle session ?', 'focus', true);
      }
    }, 1000);
    return () => clearInterval(t);
  }, []);  

  // Rappels
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      const due = refs.current.reminders.filter((r) => !r.fired && new Date(r.at).getTime() <= now);
      if (!due.length) return;
      due.forEach((r) => { notify('C.L.A.R.A — Rappel', r.title, 'reminders'); log(`Rappel déclenché : ${r.title}`); });
      setReminders((list) => list.map((r) => (due.some((d) => d.id === r.id) ? { ...r, fired: true } : r)));
    }, 15000);
    return () => clearInterval(t);
  }, []);  

  // Agent Surveillance
  useEffect(() => {
    let high = 0, last = 0;
    const t = setInterval(async () => {
      if (!agentOn(refs.current.agents, 'surveillance') || isSaving(refs.current.settings)) return;
      const st = await bridge.sys.stats();
      high = st.cpu >= 90 ? high + 1 : 0;
      const msg = high >= 2 ? `Processeur saturé (${st.cpu} %)` : st.ram >= 92 ? `Mémoire presque pleine (${st.ram} %)` : st.disk >= 95 ? `Disque C: presque plein (${st.disk} %)` : null;
      if (msg && Date.now() - last > 30 * 60000) {
        last = Date.now();
        notify('C.L.A.R.A — Surveillance', msg + '. Cliquez pour voir les processus.', 'tools');
        log('Alerte système : ' + msg);
      }
    }, 30000);
    return () => clearInterval(t);
  }, []);  

  // Rappels de pause
  useEffect(() => {
    if (!s.breakEvery) return undefined;
    const t = setInterval(() => notify('C.L.A.R.A — Pause', 'Levez-vous, étirez-vous et buvez un verre d’eau 💧', 'wellbeing'), s.breakEvery * 60000);
    return () => clearInterval(t);
  }, [s.breakEvery]);  

  // Agents Proactif et Sécurité : une fois par jour
  useEffect(() => {
    if (!boot.ready || boot.locked) return undefined;
    const t = setTimeout(async () => {
      const { agents: ag, settings: st, agenda: ag2, tasks: tk, family: fam } = refs.current;
      const d = today();
      if (agentOn(ag, 'proactif') && st.lastBriefing !== d) {
        const n = ag2.filter((a) => a.date === d).length;
        const open = tk.filter((x) => !x.done).length;
        const bdays = (fam?.members || []).map((m) => ({ m, b: nextBirthday(m.birthday) })).filter((x) => x.b && x.b.days <= 3);
        const bd = bdays.map((x) => (x.b.days === 0 ? `🎂 ${x.m.name} aujourd'hui` : `🎂 ${x.m.name} dans ${x.b.days} j`)).join(', ');
        notify(`Bonjour ${st.userName} ☀️`, `${n} rendez-vous aujourd'hui · ${open} tâche(s) en cours${bd ? ' · ' + bd : ''}`, 'home');
        log('Briefing du jour envoyé');
        setSettings((p) => ({ ...p, lastBriefing: d }));
      }
      if (agentOn(ag, 'securite') && st.lastSecCheck !== d && bridge.isDesktop) {
        const sec = await bridge.sec.status();
        const issues = [];
        if (sec.defender && !sec.defender.realtime) issues.push('protection en temps réel désactivée');
        if (sec.firewall && sec.firewall.some((f) => !f.enabled)) issues.push('pare-feu partiellement désactivé');
        if (issues.length) { notify('C.L.A.R.A — Sécurité', 'Attention : ' + issues.join(', ') + '.', 'security'); log('Alerte sécurité : ' + issues.join(', ')); }
        else log('Contrôle de sécurité quotidien : tout est en ordre');
        setSettings((p) => ({ ...p, lastSecCheck: d }));
      }
    }, 5000);
    return () => clearTimeout(t);
  }, [boot.ready, boot.locked]);  

  // Inspiré de Hermes Agent : points réguliers sur les objectifs, fiche « Ce que CLARA sait de moi »
  // tenue à jour, entretien hebdomadaire des savoir-faire. Toutes les 3 h (et 90 s après le démarrage).
  useEffect(() => {
    if (!boot.ready || boot.locked) return undefined;
    const run = async () => {
      const { settings: st, goals = [], tasks = [], memories = [], userProfile = {}, skills = [] } = refs.current;
      const d = today();
      const due = goals.filter((g) => checkDue(g, d));
      if (due.length) {
        due.slice(0, 3).forEach((g) => notify('C.L.A.R.A — Objectif', `${goalLine(g, tasks, d)}. Cliquez pour faire le point.`, 'goals'));
        setGoals((l) => l.map((g) => (due.some((x) => x.id === g.id) ? { ...g, lastCheck: d } : g)));
      }
      const mems = memories.filter((m) => !m.pending);
      const week = 7 * 86400000;
      if (st.model && mems.length >= 5 && mems.length !== userProfile.memCount && Date.now() - (userProfile.updatedAt || 0) > week && !isSaving(st)) {
        try {
          const text = await askOnce({ model: st.model, temperature: 0.2, prompt: profilePrompt(st.userName, userProfile.text, mems) });
          if (text.trim().length > 40) { setUserProfile({ text: cleanProfile(text), updatedAt: Date.now(), memCount: memories.length }); log('Fiche « Ce que CLARA sait de moi » mise à jour'); }
        } catch { /* réessai au prochain passage */ }
      }
      // Bilan de la semaine : rappel le dimanche à partir de 18 h (une fois par semaine)
      const now = new Date();
      if (now.getDay() === 0 && now.getHours() >= 18 && st.lastReviewNotice !== d) {
        notify('C.L.A.R.A — Bilan de la semaine', 'Votre bilan est prêt : tâches, objectifs, habitudes et semaine à venir.', 'stats');
        setSettings((p) => ({ ...p, lastReviewNotice: d }));
      }
      // Copie hors du PC : rappel une fois par semaine si la dernière date de plus de 30 jours (ou n'existe pas)
      if (bridge.isDesktop && Date.now() - (st.lastOffsiteNotice || 0) > week) {
        try {
          const h = await bridge.backup.health();
          const last = Math.max(h.usbLast || 0, h.syncLast || 0);
          if (!last || Date.now() - last > 30 * 86400000) {
            notify('C.L.A.R.A — Sauvegarde', last ? 'Aucune copie de vos données hors de ce PC depuis plus de 30 jours. Branchez votre clé de sauvegarde.' : 'Vos données ne sont copiées nulle part hors de ce PC. Activez la sauvegarde sur clé USB (Paramètres › Connexions).', 'security');
          }
          if (h.bad?.length) notify('C.L.A.R.A — Sauvegarde', h.bad.length + ' sauvegarde(s) illisible(s) détectée(s). Ouvrez Sécurité pour en refaire une.', 'security');
        } catch { /* réessai la semaine suivante */ }
        setSettings((p) => ({ ...p, lastOffsiteNotice: Date.now() }));
      }
      // Mises à jour des modèles : vérification hebdomadaire, proposition seulement (pas de téléchargement)
      if (st.modelUpdateCheck !== false && Date.now() - (st.lastModelCheck || 0) > week && bridge.isDesktop && !isSaving(st)) {
        try {
          const u = await bridge.modelUpdates.check();
          const nCloud = Object.values(u.cloud || {}).reduce((s, l) => s + l.length, 0);
          if (nCloud) {
            notify('C.L.A.R.A — Modèles', `${nCloud} nouveau(x) modèle(s) en ligne. Paramètres › Modèles.`, 'settings');
          }
        } catch { /* réessai la semaine suivante */ }
        setSettings((p) => ({ ...p, lastModelCheck: Date.now() }));
      }
      if (Date.now() - (st.lastSkillCare || 0) > week) {
        const c = curate(skills);
        if (c.unused.length || c.duplicates.length) {
          notify('C.L.A.R.A — Savoir-faire', `${c.unused.length ? `${c.unused.length} savoir-faire inutilisé(s)` : ''}${c.unused.length && c.duplicates.length ? ' · ' : ''}${c.duplicates.length ? `${c.duplicates.length} doublon(s) possible(s)` : ''} : un peu de rangement ?`, 'knowledge');
        }
        setSettings((p) => ({ ...p, lastSkillCare: Date.now() }));
      }
    };
    const t0 = setTimeout(run, 90000);
    const t = setInterval(run, 3 * 3600000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [boot.ready, boot.locked]);  
}