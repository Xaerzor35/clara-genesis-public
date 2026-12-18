import { useEffect, useState } from 'react';
import { Timer, Play, Pause, Square, Coffee, BellOff, Target, Flame, Trash2 } from 'lucide-react';
import { localDate } from '../bridge.js';
import { PageTitle, Switch } from '../components/ui.jsx';
import { FOCUS_PRESETS, focusLeft, fmtClock, startFocus, pauseFocus, stopFocus } from '../focus.js';

export default function Focus({ data, settings, setSettings }) {
  const { focus, setFocus, focusSessions, setFocusSessions, tasks } = data;
  const [preset, setPreset] = useState(FOCUS_PRESETS[0]);
  const [taskId, setTaskId] = useState('');
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);

  const open = tasks.filter((t) => !t.done);
  const running = focus?.running;
  const left = focusLeft(focus);
  const total = running ? (focus.mode === 'work' ? focus.work : focus.brk) * 60 : preset.work * 60;
  const shown = running ? left : total;
  const r = 150, c = 2 * Math.PI * r;
  const pct = running ? left / total : 1;

  const today = localDate();
  const todaySessions = focusSessions.filter((s) => localDate(new Date(s.at)) === today);
  const todayMin = todaySessions.reduce((a, s) => a + s.minutes, 0);
  const weekMin = focusSessions.filter((s) => s.at > Date.now() - 7 * 86400000).reduce((a, s) => a + s.minutes, 0);

  const start = () => {
    const t = open.find((x) => x.id === taskId);
    startFocus(setFocus, { work: preset.work, brk: preset.brk, taskId: t?.id || null, taskTitle: t?.title || '' });
  };

  return (
    <div className="page">
      <PageTitle icon={Timer} title="Focus" sub="Concentrez-vous sur une chose à la fois. CLARA garde le temps et fait taire les distractions." />
      <div className="focus-layout">
        <section className={'card focus-main' + (running && focus.mode === 'break' ? ' break' : '')}>
          <div className="seg" style={{ justifyContent: 'center', marginBottom: 10 }}>
            {FOCUS_PRESETS.map((p) => (
              <button key={p.id} className={preset.id === p.id ? 'on' : ''} disabled={running} onClick={() => setPreset(p)}>{p.label} · {p.work}/{p.brk}</button>
            ))}
          </div>
          <div className="focus-ring">
            {/* Viseur gradué : 60 repères, comme l'emblème ; ils s'éteignent à mesure que le temps passe */}
            <svg viewBox="0 0 400 400" aria-hidden="true">
              <circle className="fr-out" cx="200" cy="200" r="184" />
              <path className="fr-cross" d="M200 2v30M200 368v30M2 200h30M368 200h30" />
              {Array.from({ length: 60 }, (_, i) => <line key={i} className={'fr-tick' + (i % 5 ? '' : ' big') + (i / 60 < pct ? ' on' : '')} x1="200" x2="200" y1={i % 5 ? 28 : 24} y2="38" transform={`rotate(${i * 6} 200 200)`} />)}
              <circle className="fr-track" cx="200" cy="200" r={r} />
              <circle className="fr-arc" cx="200" cy="200" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 200 200)" />
              <g className="fr-hand" style={{ transform: `rotate(${pct * 360}deg)` }}><circle cx="200" cy={200 - r} r="7" /></g>
              <circle className="fr-in" cx="200" cy="200" r="128" />
            </svg>
            <div className="focus-time">
              <b>{fmtClock(shown)}</b>
              <span>{!running ? 'Prêt' : focus.mode === 'work' ? (focus.paused ? 'En pause' : 'Concentration') : 'Pause'}</span>
            </div>
          </div>
          {running && focus.taskTitle && <div className="focus-task"><Target size={14} /> {focus.taskTitle}</div>}
          {!running && (
            <select aria-label="Tâche de la session" className="field" style={{ maxWidth: 380, margin: '0 auto 14px' }} value={taskId} onChange={(e) => setTaskId(e.target.value)}>
              <option value="">Sur quoi voulez-vous vous concentrer ? (facultatif)</option>
              {open.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          )}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            {!running
              ? <button className="btn" onClick={start}><Play size={16} /> Commencer</button>
              : <>
                <button className="btn" onClick={() => pauseFocus(setFocus)}>{focus.paused ? <><Play size={16} /> Reprendre</> : <><Pause size={16} /> Pause</>}</button>
                <button className="btn ghost" onClick={() => stopFocus(setFocus)}><Square size={15} /> Arrêter</button>
              </>}
          </div>
        </section>

        <div className="focus-side">
          <section className="card">
            <div className="card-head"><Flame size={18} className="ic" /><h3>Votre concentration</h3></div>
            <div className="focus-stats">
              <div><b>{todayMin}</b><span>min aujourd'hui</span></div>
              <div><b>{todaySessions.length}</b><span>session(s)</span></div>
              <div><b>{Math.round(weekMin / 60 * 10) / 10}</b><span>h cette semaine</span></div>
            </div>
          </section>
          <section className="card">
            <div className="card-head"><BellOff size={18} className="ic" /><h3>Pendant le focus</h3></div>
            <div className="opt">
              <div><b>Couper les notifications</b><small>Les rappels et alertes sont gardés dans la cloche et ne s'affichent pas à l'écran.</small></div>
              <Switch label="Couper les notifications" on={settings.focusMute !== false} onChange={(v) => setSettings((s) => ({ ...s, focusMute: v }))} />
            </div>
            <div className="opt">
              <div><b>Enchaîner la pause automatiquement</b><small>À la fin d'une session, la pause démarre toute seule.</small></div>
              <Switch label="Enchaîner la pause automatiquement" on={settings.focusAutoBreak !== false} onChange={(v) => setSettings((s) => ({ ...s, focusAutoBreak: v }))} />
            </div>
          </section>
          <section className="card">
            <div className="card-head"><Coffee size={18} className="ic" /><h3>Sessions d'aujourd'hui</h3>
              {todaySessions.length > 0 && <button className="pill right" title="Effacer les sessions du jour" onClick={() => data.removeWithUndo(setFocusSessions, (s) => localDate(new Date(s.at)) === today, "Sessions d'aujourd'hui effacées")}><Trash2 size={12} /></button>}</div>
            <div className="timeline">
              {todaySessions.map((s) => (
                <div className="it" key={s.id}><span className="t">{new Date(s.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="bullet" /><span className="txt">{s.minutes} min{s.task ? ` — ${s.task}` : ''}</span></div>
              ))}
              {!todaySessions.length && <p className="muted" style={{ fontSize: 13, margin: 0 }}>Aucune session terminée aujourd'hui.</p>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
