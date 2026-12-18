import { useRef, useState } from 'react';
import {
  BarChart3, ChevronRight, Paperclip, Globe, SlidersHorizontal,
  Lightbulb, FileText, Compass, LayoutGrid,
  Bell, Mail, Search, TrendingUp, Monitor, CalendarCheck, House, Bot, Zap, Leaf, Sun, Clock, SquareCheckBig, Sparkles, CalendarDays,
  ArrowRight, Plus, Infinity as InfinityIc, Settings2, Headphones,
  WandSparkles, NotebookPen, Layers, Pencil, SquarePlay, Heart, Hourglass, ClipboardCheck, ChevronUp, ChevronDown, ArrowLeftRight, Eye, EyeOff, RotateCcw, Check, PanelsTopLeft,
} from 'lucide-react';
import { usePowerSaving } from '../power.js';
import { TickButton } from '../components/TickButton.jsx';
import { bridge, localDate } from '../bridge.js';
import { ClaraText, Gauge, Pulse, Footer } from '../components/ui.jsx';
import MicButton, { voiceHint } from '../components/Mic.jsx';
import { AGENTS, agentOn } from '../agents.js';
import { useVoice } from '../voice.js';
import { loadAttachment } from '../attachments.js';
import { nextBirthday } from './Family.jsx';
import { moodSrc, greetingMood } from '../clara.js';
import HomeBanner from '../components/HomeBanner.jsx';
import { useSysStats } from '../hooks/useStats.js';
import { Cake } from 'lucide-react';

/* Raccourcis : les plus utilisés d'abord ; au départ, dans cet ordre. */
const SHORTCUTS = [
  { icon: WandSparkles, label: 'Créer', prompt: "Aide-moi à créer quelque chose d'original : " },
  { icon: NotebookPen, label: 'Rédiger', prompt: 'Rédige pour moi : ' },
  { icon: TrendingUp, label: 'Analyser', prompt: 'Analyse ceci en détail : ' },
  { icon: Sparkles, label: 'Générer', prompt: 'Génère des idées pour : ' },
  { icon: Lightbulb, label: 'Apprendre', prompt: "Explique-moi simplement comment fonctionne " },
  { icon: Compass, label: 'Explorer', prompt: 'Explorons ensemble le sujet suivant : ' },
  { icon: Layers, label: 'Organiser', prompt: 'Aide-moi à organiser : ' },
  { icon: Bot, label: 'Automatiser', prompt: 'Comment automatiser cette tâche sous Windows : ' },
  { icon: LayoutGrid, label: 'Organisation', go: 'projects' },
  { icon: Bell, label: 'Rappels', go: 'reminders' },
  { icon: Sun, label: 'Quotidien', go: 'agenda' },
  { icon: FileText, label: 'Admin', prompt: 'Aide-moi pour une démarche administrative : ' },
  { icon: Mail, label: 'Mails', prompt: 'Rédige un e-mail professionnel pour ' },
  { icon: Search, label: 'Recherche', prompt: 'Fais une synthèse de tes connaissances sur ' },
  { icon: Pencil, label: 'Création', prompt: 'Écris un texte créatif sur ' },
  { icon: BarChart3, label: 'Productivité', prompt: 'Donne-moi une méthode pour être plus productif aujourd\u2019hui.' },
  { icon: Monitor, label: 'Mon PC', go: 'tools' },
  { icon: SquarePlay, label: 'Multimédia', prompt: 'Recommande-moi un film, une série ou un album selon mon humeur : ' },
  { icon: House, label: 'Maison', go: 'family' },
  { icon: Heart, label: 'Bien-être', go: 'wellbeing' },
];

const TOP = 8;
/** Les plus utilisés en tête ; à égalité, l'ordre d'origine. */
export const byUse = (list, use = {}) => [...list].sort((a, b) => (use[b.label] || 0) - (use[a.label] || 0));

/**
 * Suggestions vivantes : tirées de la journée réelle (agenda, tâches, proches, bien-être, projets),
 * complétées par des suggestions génériques selon l'heure.
 */
function buildSuggestions(data) {
  const now = new Date();
  const h = now.getHours();
  const today = localDate();
  const hm = `${String(h).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const out = [];

  const next = data.agenda.filter((e) => e.date === today && !e.allDay && e.time >= hm).sort((a, b) => a.time.localeCompare(b.time))[0];
  if (next) {
    out.push({ id: 'next', icon: CalendarCheck, title: `Préparer « ${next.title} »`, sub: `Aujourd'hui à ${next.time}${next.dur ? ' · ' + next.dur : ''}`,
      prompt: `J'ai « ${next.title} » aujourd'hui à ${next.time}. Aide-moi à m'y préparer : points clés, questions à poser, ce qu'il ne faut pas oublier.` });
  }
  const stale = data.tasks.filter((t) => !t.done && t.created && Date.now() - t.created > 3 * 86400000);
  if (stale.length) {
    out.push({ id: 'stale', icon: ClipboardCheck, title: `${stale.length} tâche${stale.length > 1 ? 's' : ''} en attente`, sub: 'Depuis plus de 3 jours — on les priorise ?',
      prompt: `Ces tâches attendent depuis plusieurs jours : ${stale.slice(0, 10).map((t) => t.title).join(' ; ')}. Aide-moi à les prioriser et propose un plan simple pour les terminer.` });
  }
  const bday = (data.family?.members || []).map((m) => ({ m, b: nextBirthday(m.birthday) })).filter((x) => x.b && x.b.days <= 7).sort((a, b) => a.b.days - b.b.days)[0];
  if (bday) {
    out.push({ id: 'bday', icon: Cake, title: `Anniversaire de ${bday.m.name}`, sub: bday.b.days === 0 ? "C'est aujourd'hui !" : `Dans ${bday.b.days} jour${bday.b.days > 1 ? 's' : ''}`,
      prompt: `C'est bientôt l'anniversaire de ${bday.m.name}${bday.m.relation ? ' (' + bday.m.relation + ')' : ''}${bday.b.age ? `, ${bday.b.age} ans` : ''}. Propose-moi 3 idées de cadeau et un joli message.` });
  }
  const proj = data.projects.filter((p) => p.status === 'actif' && p.deadline).map((p) => ({ p, d: Math.round((new Date(p.deadline + 'T12:00') - now) / 86400000) }))
    .filter((x) => x.d >= 0 && x.d <= 7).sort((a, b) => a.d - b.d)[0];
  if (proj) {
    out.push({ id: 'proj', icon: LayoutGrid, title: `Projet « ${proj.p.name} »`, sub: proj.d === 0 ? "Échéance aujourd'hui" : `Échéance dans ${proj.d} j`, go: 'projects' });
  }
  const moods = (data.wellbeing?.moods || []).slice(0, 3);
  if (moods.length === 3 && moods.reduce((s, m) => s + m.mood, 0) / 3 <= 2.3) {
    out.push({ id: 'mood', icon: Heart, title: 'Un moment pour vous ?', sub: 'Votre humeur est basse ces derniers jours.', agent: 'coach',
      prompt: "Mon humeur est un peu basse ces derniers jours. Écoute-moi et propose-moi quelque chose de simple pour aller mieux aujourd'hui." });
  }
  const water = data.wellbeing?.water?.[today] || 0;
  const goal = data.wellbeing?.waterGoal || 8;
  if (h >= 14 && water < goal / 2) {
    out.push({ id: 'water', icon: Leaf, title: 'Pensez à vous hydrater', sub: `${water} verre${water > 1 ? 's' : ''} sur ${goal} aujourd'hui`, go: 'wellbeing' });
  }
  // Compléments génériques selon le moment de la journée
  if (h < 11) out.push({ id: 'brief', icon: Sun, title: 'Votre briefing du matin', sub: 'Agenda et priorités en 1 min.', prompt: 'Fais-moi mon briefing du matin à partir de mon agenda et de mes tâches.' });
  else if (h >= 18) out.push({ id: 'eve', icon: Sun, title: 'Bilan de votre journée', sub: 'Ce qui est fait, ce qui reste.', prompt: 'Fais le bilan de ma journée et propose les 3 priorités de demain.' });
  out.push({ id: 'breath', icon: Leaf, title: 'Une respiration guidée de 2 minutes', sub: "Pour garder l'esprit clair.", prompt: 'Guide-moi dans une respiration guidée de 2 minutes, étape par étape.' });
  out.push({ id: 'idea', icon: Lightbulb, title: "Une idée pour aujourd'hui ?", sub: "Je vous propose quelque chose d'utile.", prompt: "Propose-moi une idée utile et concrète à réaliser aujourd'hui." });
  return out.slice(0, 3);
}

export { useStats } from '../hooks/useStats.js';

function PromptBar({ onAsk, settings, setSettings, onHandsFree }) {
  const [text, setText] = useState('');
  const ref = useRef();
  const voice = useVoice();
  const hint = voiceHint(voice);
  const submit = () => { if (text.trim()) { onAsk(text.trim()); setText(''); } };
  const attach = async () => {
    const files = [];
    for (const p of await bridge.fs.pickFiles()) {
      try { files.push(await loadAttachment(p)); } catch (e) { alert(e.message); }
    }
    if (files.length) onAsk(text.trim(), { files });
  };
  return (
    <div className="card glow prompt">
      <div className="left">
        <div className="inputrow">
          <textarea
            ref={ref} rows={1} value={text} placeholder="Posez-moi une question, partagez une idée, ou demandez-moi n'importe quoi…"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
          />
          <button className="send" onClick={submit} disabled={!text.trim()} title="Envoyer"><ChevronRight size={26} strokeWidth={2.4} /></button>
        </div>
        <div className="tools">
          <button className="pill" onClick={attach} disabled={!bridge.isDesktop}><Paperclip size={13} /> Joindre</button>
          <button className={'pill' + (settings.web ? ' web-on' : '')} onClick={() => setSettings((s) => ({ ...s, web: !s.web }))}
            title={settings.web ? 'CLARA peut chercher sur Internet' : 'Hors ligne : CLARA répond avec ses connaissances locales'}>
            <Globe size={13} /> {settings.web ? 'Web activé' : 'Web'}</button>
          <button className={'pill' + (settings.think ? ' web-on' : '')} onClick={() => setSettings((s) => ({ ...s, think: !s.think }))}
            title="Mode réflexion : plus lent mais plus précis"><SlidersHorizontal size={13} /> Mode avancé{settings.think ? ' ✓' : ''}</button>
        </div>
      </div>
      <div className="voice">
        <MicButton settings={settings} setSettings={setSettings} onText={(t) => onAsk(t, { voice: true })} />
        <div><b>Parler avec CLARA</b><small>{hint || 'Conversation vocale naturelle et sécurisée.'}</small>
          <button className="pill" style={{ marginTop: 6, padding: '3px 10px', fontSize: 11 }} onClick={onHandsFree}><Headphones size={11} /> Mains libres</button></div>
      </div>
    </div>
  );
}

/* Blocs de l'accueil : l'utilisateur peut les masquer, les réordonner et les changer de colonne. */
export const HOME_BLOCKS = {
  hero: 'Bannière', prompt: 'Zone de question', trio: 'Raccourcis et agents', suggest: 'Suggestions et activité',
  quote: 'Citation de CLARA', system: 'État système', todayTasks: 'Tâches du jour', agenda: 'Agenda du jour', quick: 'Actions rapides',
};
/** Blocs déjà présents dans la bannière : on ne les répète pas quand elle est affichée. */
const IN_HERO = ['prompt', 'todayTasks', 'agenda'];

export const DEFAULT_HOME = { left: ['hero', 'prompt', 'suggest', 'trio'], right: ['todayTasks', 'agenda', 'quick', 'quote', 'system'], hidden: [] };

/** Remet d'aplomb une disposition enregistrée (blocs ajoutés dans une nouvelle version, blocs disparus). */
export function normalizeLayout(l) {
  const ids = Object.keys(HOME_BLOCKS);
  const left = (l?.left || DEFAULT_HOME.left).filter((x) => ids.includes(x));
  const right = (l?.right || DEFAULT_HOME.right).filter((x) => ids.includes(x) && !left.includes(x));
  for (const id of ids) {
    if (left.includes(id) || right.includes(id)) continue;
    (DEFAULT_HOME.left.includes(id) ? left : right).push(id);
  }
  return { left, right, hidden: (l?.hidden || []).filter((x) => ids.includes(x)) };
}

export default function Home({ settings, setSettings, data, onAsk, onNavigate, banner, onHandsFree }) {
  const activeAgents = AGENTS.filter((a) => agentOn(data.agents, a.id));
  const saving = usePowerSaving(settings);
  const { stats, net } = useSysStats(saving ? 15000 : 3000);
  const todayStr = localDate();
  const todays = data.agenda.filter((a) => a.date === todayStr).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const activity = data.activity.length
    ? data.activity.slice(0, 4)
    : [{ id: 'x', at: Date.now(), text: 'Bienvenue ! CLARA est prête et fonctionne 100 % en local.' }];
  const [editing, setEditing] = useState(false);
  const [allShort, setAllShort] = useState(false);
  const shortcuts = byUse(SHORTCUTS, settings.homeUse);
  const openShortcut = ({ label, go, prompt }) => {
    setSettings((s) => ({ ...s, homeUse: { ...s.homeUse, [label]: (s.homeUse?.[label] || 0) + 1 } }));
    if (go) onNavigate(go); else onAsk(prompt);
  };
  const layout = normalizeLayout(settings.homeLayout);
  const save = (l) => setSettings((s) => ({ ...s, homeLayout: l }));
  const move = (id, dir) => {
    const l = normalizeLayout(settings.homeLayout);
    const col = l.left.includes(id) ? 'left' : 'right';
    const arr = [...l[col]];
    const i = arr.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    save({ ...l, [col]: arr });
  };
  const swapCol = (id) => {
    const l = normalizeLayout(settings.homeLayout);
    const from = l.left.includes(id) ? 'left' : 'right';
    const to = from === 'left' ? 'right' : 'left';
    save({ ...l, [from]: l[from].filter((x) => x !== id), [to]: [...l[to], id] });
  };
  const toggle = (id) => {
    const l = normalizeLayout(settings.homeLayout);
    save({ ...l, hidden: l.hidden.includes(id) ? l.hidden.filter((x) => x !== id) : [...l.hidden, id] });
  };
  const dueTasks = data.tasks.filter((t) => !t.done && t.due && t.due <= todayStr)
    .sort((a, b) => (a.due.localeCompare(b.due)) || ((b.priority || 0) - (a.priority || 0)));

  const BLOCKS = {
    hero: () => <HomeBanner settings={settings} setSettings={setSettings} onAsk={onAsk} onNavigate={onNavigate} onHandsFree={onHandsFree} data={data} banner={banner} />,
    prompt: () => <PromptBar onAsk={onAsk} settings={settings} setSettings={setSettings} onHandsFree={onHandsFree} />,
    trio: () => (
      <div className="trio">
        <section className="card">
          <div className="card-head"><LayoutGrid size={18} className="ic" /><h3>Vos raccourcis</h3>
            <button className="pill right" aria-expanded={allShort} onClick={() => setAllShort(!allShort)}>{allShort ? 'Voir moins' : `Voir les ${SHORTCUTS.length}`}</button></div>
          <div className="shortcuts">
            {(allShort ? shortcuts : shortcuts.slice(0, TOP)).map((x) => (
              <button key={x.label} className="tile" onClick={() => openShortcut(x)} title={x.label}><x.icon size={20} /><span className="tl">{x.label}</span></button>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><Bot size={18} className="ic" /><h3>Agents actifs <small>({activeAgents.length})</small></h3>
            <button className="pill right" onClick={() => onNavigate('agents')}>Gérer <ArrowRight size={12} /></button></div>
          <div className="agent-grid">
            {AGENTS.map(({ id, name, color, icon: I }) => {
              const on = agentOn(data.agents, id);
              return (
                <button className={'agent-chip' + (on ? '' : ' off')} key={id} onClick={() => onNavigate('agents')} title={`${name} : ${on ? 'actif' : 'inactif'}`}>
                  <span className="av" style={{ background: color }}><I size={14} /></span><span className="nm">{name}</span><i className={'dot' + (on ? '' : ' off')} />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    ),
    suggest: () => (
      <div className="suggest">
        <section className="card">
          <div className="card-head"><Sparkles size={18} className="ic" /><h3>Suggestions pour vous</h3></div>
          <div className="sugg">
            {buildSuggestions(data).map((sg) => (
              <button key={sg.id} onClick={() => (sg.go ? onNavigate(sg.go) : onAsk(sg.prompt, sg.agent ? { agent: sg.agent } : {}))}>
                <sg.icon size={30} className="big" /><div><b>{sg.title}</b><small>{sg.sub}</small></div><ChevronRight size={16} /></button>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><Clock size={18} className="ic" /><h3>Activité récente</h3></div>
          <div className="timeline">
            {activity.map((a) => (
              <div className="it" key={a.id}>
                <span className="t">{new Date(a.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="bullet" /><span className="txt">{a.text}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    ),
    quote: () => (
      <section className="card quote">
        {settings.claraFace !== 'logo' && <img className="quote-clara mood" src={moodSrc(greetingMood({ alert: stats.cpu > 92, done: data.tasks.filter((t) => t.done && t.doneAt && localDate(new Date(t.doneAt)) === todayStr).length }))} alt="" draggable="false" />}
        <p>« Je suis là pour vous, aujourd'hui comme demain. »</p>
        <div className="wordmark" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 18 }}>
          <ClaraText small /><InfinityIc size={20} color="#FF8A00" />
        </div>
      </section>
    ),
    system: () => (
      <section className="card">
        <div className="card-head"><Settings2 size={18} className="ic" /><h3>État système</h3>
          <span className="pill ok right"><i className="dot" style={{ width: 7, height: 7 }} /> {saving ? 'Économie' : stats.cpu > 90 ? 'Chargé' : 'Optimal'}</span></div>
        <div className="gauges">
          <Gauge value={stats.cpu} label="CPU" />
          <Gauge value={stats.ram} label="RAM" />
          <Gauge value={stats.gpu} label="GPU" />
          <Gauge value={stats.disk} label="Disque" />
        </div>
        <div className="net">
          <Pulse values={net} />
          <div style={{ textAlign: 'center' }}>
            <div className="muted" style={{ fontSize: 11 }}>Réseau</div>
            <div className="vals"><span>↓ {stats.rx ?? '—'} Ko/s</span><span>↑ {stats.tx ?? '—'} Ko/s</span></div>
          </div>
        </div>
      </section>
    ),
    todayTasks: () => (
      <section className="card">
        <div className="card-head"><SquareCheckBig size={18} className="ic" /><h3>Tâches du jour <small>({dueTasks.length})</small></h3>
          <button className="pill right" aria-label="Tout voir" title="Tout voir" onClick={() => onNavigate('tasks')}><span className="pl">Tout voir</span> <ArrowRight size={12} /></button></div>
        <div className="list">
          {dueTasks.length === 0 && <div className="muted" style={{ fontSize: 12.5 }}>Rien d'urgent. Bravo !</div>}
          {dueTasks.slice(0, 5).map((t) => (
            <div key={t.id} data-flip={t.id} className="item home-task">
              <TickButton className="small" task={t} tasks={data.tasks} setTasks={data.setTasks} />
              <span className="txt"><span className="tk">{t.title}</span></span>
              {t.due < todayStr && <span className="tchip late">en retard</span>}
            </div>
          ))}
        </div>
      </section>
    ),
    agenda: () => (
      <section className="card">
        <div className="card-head"><CalendarDays size={18} className="ic" /><h3>Agenda du jour</h3>
          <button className="pill right" onClick={() => onNavigate('agenda')}>Ajouter <Plus size={12} /></button></div>
        <div className="timeline">
          {todays.length === 0 && <div className="muted" style={{ fontSize: 12.5 }}>Rien de prévu aujourd'hui.</div>}
          {todays.slice(0, 6).map((a) => (
            <div className="it" key={a.id}><span className="t">{a.time}</span><span className="bullet" /><span className="txt">{a.title}</span></div>
          ))}
        </div>
        <button className="pill" style={{ width: '100%', justifyContent: 'center', marginTop: 10, padding: 8 }} onClick={() => onNavigate('agenda')}>
          Voir tout l'agenda <ArrowRight size={12} /></button>
      </section>
    ),
    quick: () => (
      <section className="card">
        <div className="card-head"><Zap size={18} className="ic" /><h3>Actions rapides</h3></div>
        <div className="grid-2">
          <button className="row-btn" onClick={() => onNavigate('tasks')}><ClipboardCheck size={17} />Nouvelle tâche</button>
          <button className="row-btn" onClick={() => onNavigate('reminders')}><Bell size={17} />Nouveau rappel</button>
          <button className="row-btn" onClick={() => onNavigate('notes')}><NotebookPen size={17} />Prendre une note</button>
          <button className="row-btn" onClick={async () => {
            const files = [];
            for (const p of await bridge.fs.pickFiles()) {
              try { files.push(await loadAttachment(p)); } catch (e) { alert(e.message); }
            }
            if (files.length) onAsk('', { files });
          }}><Paperclip size={17} />Analyser un fichier</button>
          <button className="row-btn" onClick={() => onNavigate('tools')}><Monitor size={17} />Ouvrir une appli</button>
          <button className="row-btn" onClick={() => onAsk(`Mon PC est à ${stats.cpu}% CPU, ${stats.ram}% RAM, disque C: ${stats.disk}% plein. Donne-moi 5 actions concrètes pour l'optimiser sous Windows 11.`)}><Zap size={17} />Optimiser le PC</button>
          <button className="row-btn" onClick={() => onNavigate('reminders')}><Hourglass size={17} />Minuteur</button>
          <button className="row-btn" onClick={() => onAsk('Fais-moi le résumé de ma journée et dis-moi par quoi commencer.')}><CalendarCheck size={17} />Ma journée</button>
        </div>
      </section>
    ),
  };

  const heroOn = !layout.hidden.includes('hero');
  const renderCol = (col) => layout[col].map((id, i) => {
    const off = layout.hidden.includes(id);
    if (off && !editing) return null;
    if (id === 'hero' && !editing) return null;
    if (heroOn && IN_HERO.includes(id) && !editing) return null;
    return (
      <div key={id} className={'hblock' + (editing ? ' editing' : '') + (off ? ' off' : '')}>
        {editing && (
          <div className="hb-bar">
            <b>{HOME_BLOCKS[id]}{heroOn && IN_HERO.includes(id) ? ' — intégré à la bannière' : ''}</b>
            <button title="Monter" disabled={i === 0} onClick={() => move(id, -1)}><ChevronUp size={14} /></button>
            <button title="Descendre" disabled={i === layout[col].length - 1} onClick={() => move(id, 1)}><ChevronDown size={14} /></button>
            <button title={col === 'left' ? 'Passer dans la colonne de droite' : 'Passer dans la colonne de gauche'} onClick={() => swapCol(id)}><ArrowLeftRight size={14} /></button>
            <button title={off ? 'Afficher' : 'Masquer'} onClick={() => toggle(id)}>{off ? <EyeOff size={14} /> : <Eye size={14} />}</button>
          </div>
        )}
        {!off && BLOCKS[id]()}
      </div>
    );
  });

  return (
    <div className="page">
      <div className="home-tools">
        {editing && <span className="muted" style={{ fontSize: 12.5 }}>Réorganisez votre accueil : flèches pour déplacer, œil pour masquer.</span>}
        {editing && <button className="pill" onClick={() => save(DEFAULT_HOME)}><RotateCcw size={12} /> Disposition d'origine</button>}
        <button className={'pill' + (editing ? ' ok' : '')} onClick={() => setEditing(!editing)}>
          {editing ? <><Check size={12} /> Terminé</> : <><PanelsTopLeft size={12} /> Personnaliser l'accueil</>}</button>
      </div>
      {heroOn && !editing && <div className="hero2-wrap">{BLOCKS.hero()}</div>}
      <div className="home">
        <div className="col">
          {renderCol('left')}
        </div>
        <div className="col">{renderCol('right')}</div>
      </div>
      <Footer onNavigate={onNavigate} />
    </div>
  );
}
