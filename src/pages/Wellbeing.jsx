import { useEffect, useRef, useState } from 'react';
import { Heart, GlassWater, Minus, Plus, Wind, Smile, Coffee, Sparkles, Play, Square as Stop, Trash2 } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { PageTitle } from '../components/ui.jsx';
import MoodFace, { MOOD_LABELS } from '../components/MoodFace.jsx';
import MoodChart from '../components/MoodChart.jsx';
import { weekDays, compareWeeks } from '../trend.js';
import { moodSrc, MOOD_FOR } from '../clara.js';
import Habits from './Habits.jsx';
import EveningJournal from '../components/EveningJournal.jsx';

const MOODS = Object.entries(MOOD_LABELS).map(([v, l]) => ({ v: Number(v), l }));

/** Verre qui se remplit. */
const Glass = ({ full }) => (
  <svg className={'glass' + (full ? ' full' : '')} viewBox="0 0 30 40" aria-hidden="true"><path className="gl-water" d="M5.2 9h19.6l-2.1 25.2a2 2 0 0 1-2 1.8H9.3a2 2 0 0 1-2-1.8z" /><path className="gl-wave" d="M5.4 9.6q4.8-2.6 9.6 0t9.6 0" /><path className="gl-edge" d="M3 3h24l-2.8 32.3a3 3 0 0 1-3 2.7H8.8a3 3 0 0 1-3-2.7z" /></svg>
);

const EXERCISES = [
  { id: 'coherence', label: 'Cohérence cardiaque', desc: '5 s inspiration · 5 s expiration · 5 min', steps: [['Inspirez', 5], ['Expirez', 5]], total: 300 },
  { id: 'carre', label: 'Respiration carrée', desc: '4 s · 4 s · 4 s · 4 s · 2 min', steps: [['Inspirez', 4], ['Retenez', 4], ['Expirez', 4], ['Retenez', 4]], total: 120 },
  { id: '478', label: 'Respiration 4-7-8', desc: 'Pour s’endormir · 4 cycles', steps: [['Inspirez', 4], ['Retenez', 7], ['Expirez', 8]], total: 76 },
];

export default function Wellbeing({ data, settings, setSettings, onAsk }) {
  const { wellbeing, setWellbeing, log } = data;
  const w = { water: {}, moods: [], waterGoal: 8, ...wellbeing };
  const today = localDate();
  const glasses = w.water[today] || 0;
  const setGlasses = (n) => setWellbeing((x) => ({ ...w, ...x, water: { ...(x?.water || {}), [today]: Math.max(0, n) } }));
  const [mood, setMood] = useState(null);
  const [note, setNote] = useState('');

  const last7 = [...Array(7)].map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i));
    const k = localDate(d);
    return { k, label: d.toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 3), v: w.water[k] || 0 };
  });

  const moodCmp = compareWeeks(weekDays(), (d) => { const l = w.moods.filter((m) => localDate(new Date(m.at)) === d); return l.length ? l.reduce((x, m) => x + m.mood, 0) / l.length : null; });
  const drink = (n) => { setGlasses(n); if (n === w.waterGoal && glasses < n) log('Objectif hydratation atteint 💧'); };

  const saveMood = () => {
    if (!mood) return;
    setWellbeing((x) => ({ ...w, ...x, moods: [{ id: uid(), at: Date.now(), mood, note: note.trim() }, ...(x?.moods || [])].slice(0, 200) }));
    log(`Humeur notée : ${MOODS.find((m) => m.v === mood).l}`);
    setMood(null); setNote('');
  };

  return (
    <div className="page">
      <PageTitle icon={Heart} title="Bien-être" sub="Prenez soin de vous, un petit geste à la fois." >
        <button className="btn ghost" onClick={() => onAsk('Propose-moi une pause bien-être de 5 minutes adaptée à une journée chargée.')}><Sparkles size={15} /> Idée de pause</button>
      </PageTitle>
      <div style={{ marginBottom: 16 }}><Habits data={data} onAsk={onAsk} /></div>
      <div className="well-grid">
        <section className="card">
          <div className="card-head"><GlassWater size={18} className="ic" /><h3>Hydratation</h3>
            <span className="muted right" style={{ fontSize: 12 }}>Objectif : {w.waterGoal} verres</span></div>
          <div className="water">
            <button className="icon-btn" title="Un verre de moins" onClick={() => setGlasses(glasses - 1)}><Minus size={16} /></button>
            <div className="glasses">
              {[...Array(Math.max(w.waterGoal, glasses))].map((_, i) => <button key={i} title={i < glasses ? `Revenir à ${i} verre${i > 1 ? 's' : ''}` : `${i + 1} verre${i ? 's' : ''}`} onClick={() => drink(i < glasses ? i : i + 1)}><Glass full={i < glasses} /></button>)}
            </div>
            <button className="icon-btn" title="Un verre de plus" onClick={() => drink(glasses + 1)}><Plus size={16} /></button>
          </div>
          <div className="big-num" style={{ textAlign: 'center' }}>{glasses} / {w.waterGoal}</div>
          <div className="week-bars">
            {last7.map((d) => (
              <div key={d.k}><span style={{ height: Math.min(100, (d.v / w.waterGoal) * 100) + '%' }} className={d.k === today ? 'today' : ''} /><small>{d.label}</small></div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head"><Smile size={18} className="ic" /><h3>Journal d'humeur</h3></div>
          {w.moods.length >= 3 && w.moods.slice(0, 3).reduce((s, m) => s + m.mood, 0) / 3 <= 2.3 && (
            <div className="mood-banner comfort">
              <img src={moodSrc(MOOD_FOR.comfort)} alt="" />
              <div><b>Je suis là pour vous.</b><small>Votre humeur est basse ces derniers jours. On en parle ?</small></div>
              <button className="pill" onClick={() => onAsk("Mon humeur est basse ces derniers jours. Écoute-moi et propose-moi quelque chose de simple pour aller mieux aujourd'hui.", { agent: 'coach' })}><Heart size={12} /> Parler</button>
            </div>
          )}
          <div className="moods">
            {MOODS.map((m) => <button key={m.v} className={mood === m.v ? 'on' : ''} onClick={() => setMood(m.v)} title={m.l} aria-pressed={mood === m.v}><MoodFace v={m.v} size={38} title="" /><small>{m.l}</small></button>)}
          </div>
          <textarea className="field" rows={2} placeholder="Un mot sur votre journée (facultatif)…" value={note} onChange={(e) => setNote(e.target.value)} style={{ margin: '12px 0' }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" disabled={!mood} onClick={saveMood}>Enregistrer</button>
            {w.moods.length > 2 && <button className="btn ghost" onClick={() => onAsk(`Voici mon journal d'humeur récent : ${w.moods.slice(0, 14).map((m) => `${new Date(m.at).toLocaleDateString('fr-FR')} : ${MOODS.find((x) => x.v === m.mood)?.l}${m.note ? ' (' + m.note + ')' : ''}`).join(' ; ')}. Que remarques-tu et que me conseilles-tu, avec bienveillance ?`)}>
              <Sparkles size={15} /> Analyser mon humeur</button>}
          </div>
          {moodCmp.points.some((p) => p.value != null || p.prev != null) && <div className="mood-curve"><MoodChart points={moodCmp.points} label="Humeur des 7 derniers jours" /></div>}
          <div className="mood-log">
            {w.moods.slice(0, 6).map((m) => (
              <div key={m.id}><MoodFace v={m.mood} size={22} /><span className="muted">{new Date(m.at).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span className="txt">{m.note}</span>
                <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo((fn) => setWellbeing((x) => ({ ...w, ...x, moods: fn(x.moods) })), (y) => y.id === m.id, 'Humeur supprimée')}><Trash2 size={13} /></button></div>
            ))}
          </div>
        </section>

        <EveningJournal data={data} settings={settings} setSettings={setSettings} />

        <Breathing />

        <section className="card">
          <div className="card-head"><Coffee size={18} className="ic" /><h3>Rappels de pause</h3></div>
          <p className="muted" style={{ fontSize: 13 }}>CLARA vous envoie une notification pour vous lever, vous étirer et boire un verre d'eau.</p>
          <div className="seg">
            {[0, 30, 45, 60, 90].map((m) => (
              <button key={m} className={(settings.breakEvery || 0) === m ? 'on' : ''} onClick={() => setSettings((s) => ({ ...s, breakEvery: m }))}>
                {m ? `${m} min` : 'Désactivé'}</button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Breathing() {
  const [ex, setEx] = useState(EXERCISES[0]);
  const [run, setRun] = useState(false);
  const [t, setT] = useState(0);
  const timer = useRef();

  useEffect(() => {
    if (!run) return;
    const start = Date.now();
    timer.current = setInterval(() => {
      const s = (Date.now() - start) / 1000;
      if (s >= ex.total) { setRun(false); setT(0); return; }
      setT(s);
    }, 100);
    return () => clearInterval(timer.current);
  }, [run, ex]);

  const cycle = ex.steps.reduce((s, x) => s + x[1], 0);
  let pos = t % cycle, step = ex.steps[0], stepT = 0;
  for (const st of ex.steps) { if (pos < st[1]) { step = st; stepT = pos; break; } pos -= st[1]; }
  const [label, dur] = step;
  const scale = !run ? 0.6 : label === 'Inspirez' ? 0.6 + 0.4 * (stepT / dur) : label === 'Expirez' ? 1 - 0.4 * (stepT / dur) : (ex.steps[ex.steps.indexOf(step) - 1]?.[0] === 'Inspirez' ? 1 : 0.6);

  return (
    <section className="card">
      <div className="card-head"><Wind size={18} className="ic" /><h3>Respiration guidée</h3></div>
      <div className="seg" style={{ marginBottom: 6 }}>
        {EXERCISES.map((e) => <button key={e.id} className={ex.id === e.id ? 'on' : ''} disabled={run} onClick={() => setEx(e)}>{e.label}</button>)}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>{ex.desc}</p>
      <div className="breath">
        <div className="circle" style={{ transform: `scale(${scale})` }} />
        <div className="breath-txt">
          {run ? <><b>{label}</b><span>{Math.ceil(dur - stepT)}</span></> : <b>Prêt ?</b>}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button className="btn" onClick={() => { setT(0); setRun(!run); }}>{run ? <><Stop size={14} /> Arrêter</> : <><Play size={14} /> Commencer</>}</button>
        {run && <span className="muted">{Math.floor((ex.total - t) / 60)}:{String(Math.floor((ex.total - t) % 60)).padStart(2, '0')} restantes</span>}
      </div>
    </section>
  );
}
