import { useState } from 'react';
import { Moon, Plus, Trash2, RotateCcw, Loader2, Check, AlertTriangle } from 'lucide-react';
import { uid } from '../bridge.js';
import { Markdown } from './Markdown.jsx';
import { onPress } from './ui.jsx';

const EXAMPLES = [
  'Relis toutes mes notes de la semaine et fais-en une synthèse classée par projet.',
  'Prépare-moi un plan de révision détaillé pour mon examen à partir de mes fiches.',
  'Fais le point sur mes tâches en retard et propose un planning réaliste pour la semaine.',
];

/** File de nuit : travaux longs lancés quand le PC est inactif la nuit ; résultats prêts au réveil. */
export default function NightQueue({ data, settings, setSettings, runNight }) {
  const q = data.nightQueue || [];
  const [text, setText] = useState('');
  const [open, setOpen] = useState(null);
  const add = () => {
    if (text.trim().length < 8) return;
    data.setNightQueue((l) => [...(l || []), { id: uid(), prompt: text.trim(), added: Date.now(), status: 'pending' }]);
    data.log(`File de nuit : ${text.trim().slice(0, 60)}`);
    setText('');
  };
  const up = (id, patch) => data.setNightQueue((l) => l.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  const from = settings.nightFrom ?? 1; const to = settings.nightTo ?? 6;
  const hours = [0, 1, 2, 3, 4, 5, 6, 22, 23];
  const icon = { pending: <Moon size={14} />, running: <Loader2 size={14} className="spin" />, done: <Check size={14} />, error: <AlertTriangle size={14} /> };

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>Confiez à CLARA des travaux longs : ils tournent la nuit, quand le PC est inactif depuis 15 minutes et branché sur secteur. Le PC doit rester allumé (pas en veille) ; CLARA l’empêche de s’endormir pendant le travail. Les résultats vous attendent le matin.</p>
      <section className="card">
        <div className="card-head"><Moon size={18} className="ic" /><h3>Ajouter un travail</h3>
          <span className="muted" style={{ marginLeft: 'auto', fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center' }}>entre
            <select className="field small" value={from} onChange={(e) => setSettings((s) => ({ ...s, nightFrom: Number(e.target.value) }))} aria-label="Début de la nuit">{hours.map((h) => <option key={h} value={h}>{h} h</option>)}</select>
            et
            <select className="field small" value={to} onChange={(e) => setSettings((s) => ({ ...s, nightTo: Number(e.target.value) }))} aria-label="Fin de la nuit">{hours.map((h) => <option key={h} value={h}>{h} h</option>)}</select>
          </span></div>
        <textarea className="field" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLES[0]} aria-label="Travail pour la nuit" />
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={add} disabled={text.trim().length < 8}><Plus size={15} /> Ajouter à la file</button>
          {EXAMPLES.slice(1).map((e) => <button key={e} className="pill" onClick={() => setText(e)}>{e.slice(0, 48)}…</button>)}
          <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={() => runNight(true)} disabled={!q.some((j) => j.status === 'pending')}>Lancer maintenant</button>
        </div>
      </section>
      <div className="list">
        {q.slice().reverse().map((j) => (
          <div key={j.id} className={'card night-job ' + j.status}>
            <div className="night-head">
              {icon[j.status]}
              <span className="txt" {...(j.result ? { role: 'button', tabIndex: 0, 'aria-expanded': open === j.id, onKeyDown: onPress(() => setOpen(open === j.id ? null : j.id)), onClick: () => setOpen(open === j.id ? null : j.id), style: { cursor: 'pointer' } } : {})}>{j.prompt}</span>
              <small className="muted">{j.doneAt ? `fait le ${new Date(j.doneAt).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : j.status === 'pending' ? 'en attente de la nuit' : ''}</small>
              {(j.status === 'done' || j.status === 'error') && <button className="muted" title="Refaire la nuit prochaine" onClick={() => up(j.id, { status: 'pending', result: null, doneAt: null })}><RotateCcw size={14} /></button>}
              <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(data.setNightQueue, (x) => x.id === j.id, 'Travail retiré de la file de nuit')}><Trash2 size={14} /></button>
            </div>
            {open === j.id && j.result && <div className="routine-result"><Markdown text={j.result} /></div>}
          </div>
        ))}
        {!q.length && <p className="muted">File vide. Vous pouvez aussi dire à CLARA : « cette nuit, fais… ».</p>}
      </div>
    </>
  );
}
