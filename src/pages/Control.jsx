import { Fragment, useEffect, useState } from 'react';
import { Radar, Square, CheckCircle2, XCircle, OctagonX, Loader2, Wrench, CornerDownRight } from 'lucide-react';
import { PageTitle, LogoMark } from '../components/ui.jsx';
import { allAgents, agentOn } from '../agents.js';
import { workingAgents, orbitSpots } from '../orbit.js';
import { snapshot, subscribe, stopTask, stopAll } from '../activityBus.js';

const ago = (ms) => (ms < 1000 ? 'à l’instant' : ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
const TOOL = (t) => String(t || '').replace(/^mcp_/, 'MCP ').replace(/_/g, ' ');

/** Les agents autour de l'emblème ; ceux qui travaillent s'allument et sont reliés au centre. */
function Orbit({ running, state }) {
  const agents = allAgents();
  const busy = workingAgents(running, agents);
  const spots = orbitSpots(agents.length);
  return (
    <section className={'card orbit-card' + (running.length ? ' live' : '')}>
      <div className="orbit">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className="or1" cx="50" cy="50" r="42" /><circle className="or2" cx="50" cy="50" r="33" /><circle className="or3" cx="50" cy="50" r="18" />
          {agents.map((a, i) => busy.has(a.id) && <line key={a.id} x1="50" y1="50" x2={spots[i].x} y2={spots[i].y} />)}
        </svg>
        <div className="orbit-core"><LogoMark size={84} /></div>
        {agents.map(({ id, name, color, icon: I }, i) => {
          const on = agentOn(state, id); const work = busy.has(id);
          return (
            <div key={id} className={'orbit-agent' + (work ? ' work' : on ? '' : ' off')} style={{ left: spots[i].x + '%', top: spots[i].y + '%', '--ac': color }} title={`${name} : ${work ? 'au travail' : on ? 'prêt' : 'désactivé'}`}>
              <span className="av">{I && <I size={17} />}</span><small>{name.split(' ').map((w, j) => <Fragment key={j}>{j ? ' ' : ''}<span>{w}</span></Fragment>)}</small>
            </div>
          );
        })}
      </div>
      <p className="orbit-state" aria-live="polite">{busy.size ? `${agents.filter((a) => busy.has(a.id)).map((a) => a.name).join(', ')} au travail` : running.length ? 'CLARA réfléchit…' : 'Tout est calme'}</p>
    </section>
  );
}

/** Salle de contrôle : ce que font CLARA, ses sous-agents et les routines, en direct, avec arrêt. */
export default function Control({ agents }) {
  const [snap, setSnap] = useState(snapshot);
  const [, tick] = useState(0);
  useEffect(() => {
    const off = subscribe(() => setSnap(snapshot()));
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => { off(); clearInterval(t); };
  }, []);
  const roots = snap.running.filter((t) => !t.parent || !snap.running.some((p) => p.id === t.parent));
  const children = (id) => snap.running.filter((t) => t.parent === id);

  const Task = ({ t, depth = 0 }) => {
    const step = [...t.steps].reverse().find((s) => s.status === 'running');
    return (
      <>
        <div className="ctl-task" style={{ '--depth': depth }}>
          {depth > 0 && <CornerDownRight size={14} className="muted" />}
          <Loader2 size={15} className="spin ic" />
          <div className="ctl-main">
            <b>{t.agent ? `${t.agent} · ` : ''}{t.label}</b>
            <small className="muted">{t.source} · depuis {ago(Date.now() - t.startedAt)}{step ? <> · <Wrench size={11} /> {TOOL(step.tool)}…</> : ' · réflexion…'}</small>
            {t.steps.some((s) => s.status === 'done') && <small className="ctl-steps">{t.steps.filter((s) => s.status === 'done').slice(-4).map((s) => s.label || TOOL(s.tool)).join(' → ')}</small>}
          </div>
          <button className="btn ghost sm" onClick={() => stopTask(t.id)} title="Arrêter cette tâche et ses sous-tâches"><Square size={13} /> Arrêter</button>
        </div>
        {children(t.id).map((c) => <Task key={c.id} t={c} depth={depth + 1} />)}
      </>
    );
  };

  return (
    <div className="page">
      <PageTitle icon={Radar} title="Salle de contrôle" sub="Ce que font CLARA, ses agents et vos routines, en direct">
        <button className="btn danger" onClick={stopAll} disabled={!snap.running.length}><OctagonX size={15} /> Tout arrêter</button>
      </PageTitle>
      <div className="ctl-layout">
      <Orbit running={snap.running} state={agents} />
      <div className="ctl-side">
      <section className="card">
        <div className="card-head"><Radar size={18} className="ic" /><h3>En cours ({snap.running.length})</h3></div>
        {roots.length ? roots.map((t) => <Task key={t.id} t={t} />) : <p className="muted">Rien en cours. Posez une question à CLARA ou lancez une routine : vous verrez ici chaque agent et chaque outil utilisé.</p>}
      </section>
      <section className="card">
        <div className="card-head"><CheckCircle2 size={18} className="ic" /><h3>Terminé récemment</h3></div>
        {snap.done.length ? (
          <ul className="ctl-done">
            {snap.done.slice(0, 25).map((t) => (
              <li key={t.id} className={t.status}>
                {t.status === 'done' ? <CheckCircle2 size={14} /> : t.status === 'stopped' ? <Square size={14} /> : <XCircle size={14} />}
                <span>{t.parent ? '↳ ' : ''}{t.agent ? `${t.agent} · ` : ''}{t.label}</span>
                <small className="muted">{t.steps.length ? `${t.steps.length} outil(s) · ` : ''}{ago(t.endedAt - t.startedAt)}{t.status === 'stopped' ? ' · arrêtée' : t.status === 'error' ? ' · erreur' : ''}</small>
              </li>
            ))}
          </ul>
        ) : <p className="muted">Aucune tâche terminée depuis l’ouverture de CLARA.</p>}
        <p className="muted" style={{ fontSize: 12 }}>Ce suivi reste en mémoire : rien n’est enregistré sur le disque. Le journal des actions (Agents IA) garde, lui, ce que CLARA a créé ou modifié.</p>
      </section>
      </div>
      </div>
    </div>
  );
}
