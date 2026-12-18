import { modelLabel } from '../ai.js';
import { useState } from 'react';
import { Bot, MessageSquare, CalendarClock, Plus, Trash2, Play, Loader2, ChevronDown, ChevronUp, History, Undo2 } from 'lucide-react';
import { undoAction } from '../tools.js';
import { AGENTS, agentOn } from '../agents.js';
import { uid } from '../bridge.js';
import { PageTitle, Switch, Tabs, Empty } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';
import CustomAgents from '../components/CustomAgents.jsx';
import ModelTrial from '../components/ModelTrial.jsx';
import SharePanel from '../components/SharePanel.jsx';
import { Sparkles, Gauge, Share2, Moon } from 'lucide-react';
import NightQueue from '../components/NightQueue.jsx';
import { TRIGGERS } from '../triggers.js';

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export const ROUTINE_TEMPLATES = [
  { name: 'Briefing du matin', time: '08:00', days: [1, 2, 3, 4, 5],
    prompt: 'Fais-moi un briefing motivant pour bien démarrer la journée : mes rendez-vous du jour, mes 3 tâches prioritaires et un conseil.' },
  { name: 'Bilan du soir', time: '19:00', days: [1, 2, 3, 4, 5],
    prompt: 'Fais le bilan de ma journée : tâches terminées, tâches restantes, et propose-moi les 3 priorités de demain.' },
  { name: 'Bilan de la semaine', time: '18:00', days: [5],
    prompt: 'Fais le bilan de ma semaine (tâches, projets, rendez-vous) et propose un plan pour la semaine prochaine.' },
  { name: 'Nouveau document → tâches', trigger: 'watch', time: '00:00', days: [1, 2, 3, 4, 5, 6, 7],
    prompt: 'Lis ce nouveau document, résume-le en 3 lignes et crée une tâche pour chaque action concrète qu’il demande (avec un rappel si une date limite est mentionnée).' },
  { name: 'Bonne nuit', trigger: 'phrase', phrase: 'bonne nuit, je vais me coucher', time: '00:00', days: [1, 2, 3, 4, 5, 6, 7],
    prompt: 'Prépare ma nuit : éteins les lumières de la maison connectée si elle est configurée, crée un rappel pour mon réveil demain à 7 h si je n’en ai pas déjà un, puis résume en 3 phrases courtes ma journée de demain (rendez-vous et tâches prioritaires) et souhaite-moi bonne nuit.' },
  { name: 'Anniversaires à venir', time: '09:00', days: [1],
    prompt: 'Liste les anniversaires de mes proches dans les 14 prochains jours et propose une idée de message ou de cadeau pour chacun.' },
];

export default function Agents({ data, onChatWith, runRoutine, runNight = () => {}, settings = {}, setSettings = () => {}, models = [] }) {
  const [tab, setTab] = useState('agents');
  const { agents, setAgents } = data;
  const active = AGENTS.filter((a) => agentOn(agents, a.id)).length;
  return (
    <div className="page">
      <PageTitle icon={Bot} title="Agents IA" sub={`${active} agent(s) actif(s) sur ${AGENTS.length} — tous exécutés localement`} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'agents', label: 'Agents', icon: Bot, count: active },
        { id: 'custom', label: 'Mes agents', icon: Sparkles, count: (data.customAgents || []).filter((a) => a.status === 'pending').length || (data.customAgents || []).filter((a) => a.status === 'active').length },
        { id: 'bench', label: 'Banc d’essai', icon: Gauge },
        { id: 'share', label: 'Partage', icon: Share2 },
        { id: 'routines', label: 'Routines programmées', icon: CalendarClock, count: data.routines.filter((r) => r.enabled).length },
        { id: 'night', label: 'File de nuit', icon: Moon, count: (data.nightQueue || []).filter((j) => j.status === 'pending').length || undefined },
        { id: 'journal', label: 'Journal des actions', icon: History },
      ]} />
      {tab === 'night' && <NightQueue data={data} settings={settings} setSettings={setSettings} runNight={runNight} />}
      {tab === 'agents' && <AgentList agents={agents} setAgents={setAgents} log={data.log} onChatWith={onChatWith} settings={settings} setSettings={setSettings} models={models} />}
      {tab === 'custom' && <CustomAgents data={data} onChatWith={onChatWith} settings={settings} setSettings={setSettings} models={models} />}
      {tab === 'bench' && <ModelTrial data={data} settings={settings} setSettings={setSettings} models={models} />}
      {tab === 'share' && <SharePanel data={data} />}
      {tab === 'routines' && <Routines data={data} runRoutine={runRoutine} />}
      {tab === 'journal' && <ActionLog data={data} />}
    </div>
  );
}

function AgentList({ agents, setAgents, log, onChatWith, settings, setSettings, models }) {
  const toggle = (id, v) => { setAgents((s) => ({ ...s, [id]: v })); log(`Agent ${AGENTS.find((a) => a.id === id).name} ${v ? 'activé' : 'désactivé'}`); };
  const Section = ({ kind, title, sub }) => (
    <>
      <h2 className="section-h">{title} <small>{sub}</small></h2>
      <div className="cards-grid">
        {AGENTS.filter((a) => a.kind === kind).map((a) => {
          const on = agentOn(agents, a.id);
          return (
            <div key={a.id} className={'card agent-card' + (on ? '' : ' off')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                <span className="av" style={{ background: a.color, boxShadow: on ? `0 0 14px ${a.color}99` : 'none' }}><a.icon size={18} /></span>
                <b style={{ flex: 1, fontWeight: 500 }}>{a.name}</b>
                <Switch on={on} onChange={(v) => toggle(a.id, v)} title={on ? 'Désactiver' : 'Activer'} />
              </div>
              <p className="muted" style={{ fontSize: 12.5, margin: 0, minHeight: 36 }}>{a.desc}</p>
              {a.kind === 'persona' && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
                  <button className="pill" disabled={!on} onClick={() => onChatWith(a.id)}><MessageSquare size={12} /> Discuter</button>
                  <select className="agent-model" value={settings.agentModels?.[a.id] || ''} title="Modèle utilisé par cet agent"
                    onChange={(e) => setSettings((s) => ({ ...s, agentModels: { ...(s.agentModels || {}), [a.id]: e.target.value || undefined } }))}>
                    <option value="">Modèle principal</option>
                    {models.map((m) => <option key={m.name} value={m.name}>{modelLabel(m.name)}</option>)}
                  </select>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
  return (
    <>
      <Section kind="service" title="Agents de fond" sub="Ils travaillent en arrière-plan pour vous" />
      <Section kind="persona" title="Agents spécialisés" sub="Choisissez-les dans la discussion pour changer la façon dont CLARA répond" />
    </>
  );
}

function Routines({ data, runRoutine }) {
  const { routines, setRoutines } = data;
  const [open, setOpen] = useState(null);
  const [running, setRunning] = useState(null);
  const up = (id, patch) => setRoutines((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = (tpl = {}) => {
    const r = { id: uid(), name: tpl.name || 'Nouvelle routine', prompt: tpl.prompt || '', time: tpl.time || '08:00', days: tpl.days || [1, 2, 3, 4, 5], enabled: true, trigger: tpl.trigger || 'schedule', ...(tpl.phrase ? { phrase: tpl.phrase } : {}) };
    setRoutines((l) => [...l, r]);
    setOpen(r.id);
    return r;
  };
  const tryOne = () => { const r = add(ROUTINE_TEMPLATES[0]); run(r); };
  const run = async (r) => { setRunning(r.id); await runRoutine(r); setRunning(null); setOpen(r.id); };

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>CLARA exécute ces demandes automatiquement aux heures choisies et vous envoie le résultat en notification. Un scénario « Phrase dite à CLARA » se lance quand vous lui dites cette phrase (« CLARA, bonne nuit »), à la voix ou par écrit. L'application doit être ouverte (ou dans la zone de notification).</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <button className="btn" onClick={() => add()}><Plus size={15} /> Nouvelle routine</button>
        {ROUTINE_TEMPLATES.filter((t) => !routines.some((r) => r.name === t.name)).map((t) => (
          <button key={t.name} className="pill" onClick={() => add(t)}><Plus size={12} /> {t.name}</button>
        ))}
      </div>
      <div className="list">
        {routines.map((r) => (
          <div key={r.id} className={'card routine' + (r.enabled ? '' : ' off')}>
            <div className="routine-head">
              <Switch label={`Activer la routine ${r.name}`} on={r.enabled} onChange={(v) => up(r.id, { enabled: v })} />
              <input aria-label="Nom de la routine" className="inline-edit" style={{ flex: 1, fontWeight: 500 }} value={r.name} onChange={(e) => up(r.id, { name: e.target.value })} />
              <select className="field" style={{ width: 190 }} value={r.trigger || 'schedule'} onChange={(e) => up(r.id, { trigger: e.target.value })} title="Déclencheur">
                {TRIGGERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
              {r.trigger === 'mail' && <>
                <input className="field" style={{ width: 170 }} value={r.mailFrom || ''} placeholder="Expéditeur (vide = tous)" aria-label="Expéditeur" title="Nom ou adresse, plusieurs séparés par des virgules" onChange={(e) => up(r.id, { mailFrom: e.target.value })} />
                <input className="field" style={{ width: 170 }} value={r.mailSubject || ''} placeholder="Mots de l’objet" aria-label="Mots de l’objet" onChange={(e) => up(r.id, { mailSubject: e.target.value })} />
              </>}
              {r.trigger === 'idle' && <label className="muted trig-opt">après <input className="field small" type="number" min={1} max={240} value={r.idleMin ?? 10} onChange={(e) => up(r.id, { idleMin: Number(e.target.value) || 10 })} aria-label="Minutes d’inactivité" /> min</label>}
              {r.trigger === 'usb' && <input className="field" style={{ width: 200 }} value={r.usbLabel || ''} placeholder="Nom du lecteur (vide = tous)" aria-label="Nom du lecteur" onChange={(e) => up(r.id, { usbLabel: e.target.value })} />}
              {r.trigger === 'power' && <select className="field" style={{ width: 150 }} value={r.power || 'battery'} onChange={(e) => up(r.id, { power: e.target.value })} aria-label="Changement d’alimentation"><option value="battery">sur batterie</option><option value="ac">sur secteur</option></select>}
              {r.trigger === 'event' && <label className="muted trig-opt"><input className="field small" type="number" min={1} max={240} value={r.beforeMin ?? 15} onChange={(e) => up(r.id, { beforeMin: Number(e.target.value) || 15 })} aria-label="Minutes avant" /> min avant</label>}
              {r.trigger === 'phrase' && <input className="field" style={{ width: 230 }} value={r.phrase || ''} placeholder="bonne nuit, je vais me coucher" title="Phrases qui lancent ce scénario (séparées par des virgules), dites ou écrites à CLARA" aria-label="Phrases déclencheuses" onChange={(e) => up(r.id, { phrase: e.target.value })} />}
              {(r.trigger || 'schedule') === 'schedule' && <>
                <div className="days">
                  {DAYS.map((d, i) => (
                    <button key={i} className={r.days.includes(i + 1) ? 'on' : ''}
                      onClick={() => up(r.id, { days: r.days.includes(i + 1) ? r.days.filter((x) => x !== i + 1) : [...r.days, i + 1] })}>{d}</button>
                  ))}
                </div>
                <input aria-label="Heure de la routine" className="field" type="time" style={{ width: 110 }} value={r.time} onChange={(e) => up(r.id, { time: e.target.value })} />
              </>}
              <button className="icon-btn" title="Exécuter maintenant" onClick={() => run(r)} disabled={!!running}>
                {running === r.id ? <Loader2 size={15} className="spin" /> : <Play size={15} />}</button>
              <button className="icon-btn" title="Détails" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
              <button className="icon-btn" title="Supprimer" onClick={() => window.confirm(`Supprimer « ${r.name} » ?`) && setRoutines((l) => l.filter((x) => x.id !== r.id))}><Trash2 size={15} /></button>
            </div>
            {open === r.id && (
              <div style={{ marginTop: 12 }}>
                <label className="lbl">Demande à CLARA {r.trigger === 'watch' && '(le contenu du nouveau fichier est ajouté automatiquement)'}</label>
                <textarea aria-label="Demande à CLARA" className="field" rows={3} value={r.prompt} onChange={(e) => up(r.id, { prompt: e.target.value })} />
                <div className="opt" style={{ borderBottom: 0 }}>
                  <div><b>CLARA peut agir</b><small>Elle peut créer des tâches, rappels, rendez-vous, chercher dans vos documents… en plusieurs étapes.</small></div>
                  <Switch label="CLARA peut agir" on={r.useTools !== false} onChange={(v) => up(r.id, { useTools: v })} />
                </div>
                {r.lastResult && (
                  <div className="routine-result">
                    <div className="muted" style={{ fontSize: 11.5, marginBottom: 6 }}>Dernière exécution : {new Date(r.lastAt).toLocaleString('fr-FR')}</div>
                    <Markdown text={r.lastResult} />
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {!routines.length && <Empty icon={CalendarClock} action="Essayer le briefing du matin" onAction={tryOne}>Aucune routine. Essayez un exemple : CLARA l’ajoute et l’exécute tout de suite. Elle recommencera chaque matin de semaine à 8 h, et vous pouvez l’éteindre ou la supprimer.</Empty>}
      </div>
    </>
  );
}

const SOURCES = { discussion: 'Discussion', routine: 'Routine', voix: 'Voix' };

/** Tout ce que CLARA a fait de sa propre initiative ou à la demande, avec annulation. */
function ActionLog({ data }) {
  const list = data.actions || [];
  const days = list.reduce((g, a) => { const k = new Date(a.at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); (g[k] ||= []).push(a); return g; }, {});
  return (
    <div className="card">
      <div className="card-head"><History size={18} className="ic" /><h3>Ce que CLARA a fait</h3>
        {list.length > 0 && <button className="pill right" onClick={() => window.confirm('Vider le journal ? (Les éléments créés sont conservés.)') && data.setActions([])}><Trash2 size={12} /> Vider</button>}
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Chaque tâche, rappel, événement, note, contact ou souvenir créé par CLARA est noté ici. « Annuler » le supprime.</p>
      {!list.length && <p className="muted">Aucune action pour l'instant.</p>}
      {Object.entries(days).map(([day, items]) => (
        <div key={day} style={{ marginBottom: 12 }}>
          <div className="task-group" style={{ textTransform: 'capitalize' }}>{day}</div>
          <div className="list">
            {items.map((a) => (
              <div key={a.id} className={'item' + (a.undone ? ' done' : '')}>
                <span className="muted" style={{ width: 44, fontVariantNumeric: 'tabular-nums', fontSize: 12.5 }}>{new Date(a.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="txt">{a.label}</span>
                <span className="chip">{SOURCES[a.source] || a.source}</span>
                {a.undone ? <span className="muted" style={{ fontSize: 12 }}>annulée</span>
                  : a.undo ? <button className="pill" onClick={() => undoAction(a, data)}><Undo2 size={12} /> Annuler</button>
                    : <span style={{ width: 78 }} />}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}