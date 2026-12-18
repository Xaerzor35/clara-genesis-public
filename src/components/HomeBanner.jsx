import { useState } from 'react';
import {
  BrainCircuit, Users, Target, BarChart3, Sparkles, Paperclip, Globe, SlidersHorizontal, Send, Lock,
  ArrowRight, Headphones,
  NotebookPen, Sun, Timer, SquareCheckBig, CalendarDays, Mail, ShoppingCart, Goal, Bell, Lightbulb,
} from 'lucide-react';
import { bridge } from '../bridge.js';
import { Wordmark } from './ui.jsx';
import MicButton from './Mic.jsx';
import { loadAttachment } from '../attachments.js';
import { TickButton } from './TickButton.jsx';
import { localDate } from '../bridge.js';
import { dayTint, dayBar, daySummary, nextEvent, countdown } from '../hud.js';

/** Anneau de jauge (SVG) : arc de progression + graduations, d'après la planche « Bannière principale ». */
export function RingGauge({ value = 0, size = 92, stroke = 7, label, sub, tone }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const r = (size - stroke) / 2 - 4;
  const c = 2 * Math.PI * r;
  const col = tone || (v > 90 ? 'var(--red)' : v > 75 ? 'var(--yellow)' : 'var(--orange)');
  return (
    <svg className="ring-gauge" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ? `${label} ${Math.round(v)} %` : undefined}>
      <circle cx={size / 2} cy={size / 2} r={r + 5} className="rg-ticks" strokeDasharray="1 5" />
      <circle cx={size / 2} cy={size / 2} r={r} className="rg-track" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ filter: `drop-shadow(0 0 5px ${col})`, transition: 'stroke-dasharray .6s' }} />
      {label != null && <text x="50%" y={sub ? '47%' : '53%'} textAnchor="middle" className="rg-val">{label}</text>}
      {sub && <text x="50%" y="66%" textAnchor="middle" className="rg-sub">{sub}</text>}
    </svg>
  );
}

/** Barres d'activité (réseau) : hauteur selon l'historique, couleurs orange → cyan. */
export function ActivityBars({ values = [], n = 28 }) {
  const vals = [...Array(Math.max(0, n - values.length)).fill(0), ...values.slice(-n)];
  const max = Math.max(1, ...vals);
  return (
    <div className="act-bars" aria-hidden="true">
      {vals.map((v, i) => <i key={i} style={{ height: `${8 + (v / max) * 92}%`, '--k': i / n }} />)}
    </div>
  );
}

/** Actions proposées pour les 4 boutons de la bannière (Réglages › Apparence). */
export const BANNER_ACTIONS = {
  comprendre: { icon: BrainCircuit, label: 'Comprendre', prompt: 'Analyse et explique-moi clairement : ' },
  assister: { icon: Users, label: 'Assister', go: 'chat' },
  anticiper: { icon: Target, label: 'Anticiper', prompt: "Qu'est-ce que je dois anticiper aujourd'hui et cette semaine ? Appuie-toi sur mon agenda, mes tâches et mes objectifs." },
  evoluer: { icon: BarChart3, label: 'Évoluer', go: 'stats' },
  journee: { icon: Sun, label: 'Ma journée', prompt: 'Fais-moi le résumé de ma journée et dis-moi par quoi commencer.' },
  note: { icon: NotebookPen, label: 'Note', go: 'notes' },
  focus: { icon: Timer, label: 'Focus', go: 'focus' },
  taches: { icon: SquareCheckBig, label: 'Tâches', go: 'tasks' },
  agenda: { icon: CalendarDays, label: 'Agenda', go: 'agenda' },
  rappels: { icon: Bell, label: 'Rappels', go: 'reminders' },
  objectifs: { icon: Goal, label: 'Objectifs', go: 'goals' },
  mails: { icon: Mail, label: 'Mails', go: 'mails' },
  courses: { icon: ShoppingCart, label: 'Courses', go: 'family' },
  idee: { icon: Lightbulb, label: 'Une idée', prompt: "Propose-moi une idée utile et concrète à réaliser aujourd'hui." },
};
export const DEFAULT_BANNER_ACTIONS = ['comprendre', 'assister', 'anticiper', 'evoluer'];
export const bannerActions = (ids) => DEFAULT_BANNER_ACTIONS.map((d, i) => BANNER_ACTIONS[ids?.[i]] ? ids[i] : d);

/** Prochain rendez-vous et frise de la journée. */
function NextPanel({ agenda, now, onNavigate }) {
  const today = localDate(now);
  const next = nextEvent(agenda, now);
  const bar = dayBar(agenda, now);
  const allDay = agenda.filter((e) => e.date === today && (e.allDay || !e.time));
  const day = next && next.date !== today ? new Date(next.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' }) + ' à ' : '';
  return (
    <div className="hp-panel day-next">
      <div className="day-head"><CalendarDays size={15} /><b>{next?.running ? 'En ce moment' : 'Prochain rendez-vous'}</b>
        <button onClick={() => onNavigate('agenda')} title="Ouvrir l’agenda"><ArrowRight size={14} /></button></div>
      {next
        ? <><p className="dn-title">{next.title}</p><p className="dn-when"><span>{day}{next.time}</span><b>{next.running ? `encore ${countdown(next.minutes)}` : `dans ${countdown(next.minutes)}`}</b></p></>
        : <p className="day-empty">Aucun rendez-vous dans les 7 prochains jours.</p>}
      {allDay.length > 0 && <p className="dn-all" title={allDay.map((e) => e.title).join(', ')}>Toute la journée : {allDay.map((e) => e.title).join(', ')}</p>}
      <div className="day-bar" role="img" aria-label={bar.events.length ? `Aujourd’hui : ${bar.events.map((e) => `${e.time} ${e.title}`).join(', ')}` : 'Aucun rendez-vous à heure fixe aujourd’hui'}>
        <div className="db-track">
          {bar.events.map((e) => <i key={e.id} className={e.state} style={{ left: `${e.x}%`, width: `${e.w}%` }} title={`${e.time} ${e.title}`} />)}
          <u style={{ left: `${bar.now}%` }} />
        </div>
        {bar.hours.map(({ h, x }) => <small key={h} style={{ left: `${x}%` }}>{h} h</small>)}
      </div>
    </div>
  );
}

/** Tâches du jour et en retard, à cocher sur place. */
function TodoPanel({ data, now, onNavigate }) {
  const today = localDate(now);
  const due = data.tasks.filter((t) => !t.done && t.due && t.due <= today).sort((a, b) => a.due.localeCompare(b.due) || (b.priority || 0) - (a.priority || 0));
  const shown = due.slice(0, 4);
  return (
    <div className="hp-panel day-todo">
      <div className="day-head"><SquareCheckBig size={15} /><b>À faire aujourd’hui</b>
        <button onClick={() => onNavigate('tasks')} title="Ouvrir les tâches"><ArrowRight size={14} /></button></div>
      {due.length === 0 && <p className="day-empty">Rien d’urgent. Bravo !</p>}
      {shown.map((t) => (
        <div key={t.id} data-flip={t.id} className="item home-task">
          <TickButton className="small" task={t} tasks={data.tasks} setTasks={data.setTasks} />
          <span className="txt" title={t.title}><span className="tk">{t.title}</span></span>
          {t.due < today && <span className="tchip late">en retard</span>}
        </div>
      ))}
      {due.length > shown.length && <button className="day-more" onClick={() => onNavigate('tasks')}>+{due.length - shown.length} autre{due.length - shown.length > 1 ? 's' : ''}</button>}
    </div>
  );
}

/** Bannière principale de l'accueil (charte UI 2.0) : salutation, journée en une phrase, 4 actions, zone de question, rendez-vous et tâches du jour. */
export default function HomeBanner({ settings, setSettings, onAsk, onNavigate, onHandsFree, data, banner }) {
  const [text, setText] = useState('');
  const submit = () => { if (text.trim()) { onAsk(text.trim()); setText(''); } };
  const attach = async () => {
    const files = [];
    for (const p of await bridge.fs.pickFiles()) {
      try { files.push(await loadAttachment(p)); } catch (e) { alert(e.message); }
    }
    if (files.length) onAsk(text.trim(), { files });
  };
  const online = String(settings.model || '').startsWith('cloud:');
  const now = new Date(); // l'accueil se redessine toutes les quelques secondes (état du PC)

  return (
    <section className={`hero2 t-${dayTint()}${banner ? ' custom' : ''}`}>
      {!banner && <div className="hero2-sky" aria-hidden="true" />}
      {banner
        ? <div className="hero2-bg" style={{ backgroundImage: `url(${banner})` }} />
        : <img className="hero2-art" src="./assets/clara/hero-clara.webp" alt="" draggable="false" />}
      <div className="hero2-main">
        <p className="hello">{now.getHours() >= 18 || now.getHours() < 5 ? 'Bonsoir' : 'Bonjour'} {settings.userName}, je suis<i className="hello-rule" aria-hidden="true" /></p>
        <h1><Wordmark baseline={false} /></h1>
        <p className="tag">{daySummary(data.agenda, data.tasks, now)}</p>
        <div className="hero2-actions">
          {bannerActions(settings.bannerActions).map((id) => BANNER_ACTIONS[id]).map(({ icon: I, label, prompt, go }) => (
            <button key={label} className="hx-btn" onClick={() => (go ? onNavigate(go) : onAsk(prompt))}><I size={28} /><span>{label}</span></button>
          ))}
        </div>
        <div className="hero2-prompt">
          <Sparkles size={18} className="spark" />
          <input value={text} placeholder="Posez-moi une question, partagez une idée…" aria-label="Question pour CLARA"
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }} />
          <button className="pt" title="Joindre un fichier" onClick={attach} disabled={!bridge.isDesktop}><Paperclip size={17} /></button>
          <button className={'pt' + (settings.web ? ' on' : '')} title={settings.web ? 'Recherche Web activée' : 'Activer la recherche Web'}
            onClick={() => setSettings((s) => ({ ...s, web: !s.web }))}><Globe size={17} /></button>
          <button className={'pt' + (settings.think ? ' on' : '')} title="Mode réflexion : plus lent mais plus précis"
            onClick={() => setSettings((s) => ({ ...s, think: !s.think }))}><SlidersHorizontal size={17} /></button>
          <MicButton className="pt pmic" size={34} settings={settings} setSettings={setSettings} onText={(t) => onAsk(t, { voice: true })} />
          <button className="go" onClick={submit} disabled={!text.trim()} title="Envoyer"><Send size={18} /></button>
        </div>
        <div className="hero2-status">
          <Lock size={12} /> Sécurisé <i /> {online ? <span className="cloud-warn">En ligne</span> : 'Local'} <i /> Privé
          <button className="hud-launch" onClick={onHandsFree} title="Conversation vocale en mode HUD"><Headphones size={12} /> Mode HUD mains libres</button>
        </div>
      </div>

      <aside className="hero2-side">
        <NextPanel agenda={data.agenda} now={now} onNavigate={onNavigate} />
        <TodoPanel data={data} now={now} onNavigate={onNavigate} />
      </aside>
    </section>
  );
}
