import { useState } from 'react';
import { Plus, Trash2, Flame, Sparkles, Check } from 'lucide-react';
import { uid, localDate } from '../bridge.js';

const EMOJIS = ['🏃', '📚', '🧘', '💧', '🥗', '😴', '✍️', '🎸', '🚶', '🧹', '💊', '🌿'];

function lastDays(n) {
  return [...Array(n)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (n - 1 - i)); return { key: localDate(d), label: d.toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 2) }; });
}
export function streakOf(h) {
  let s = 0;
  for (let i = 0; i < 400; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    if (h.days?.[localDate(d)]) s++; else if (i > 0) break;
  }
  return s;
}

/** Suivi d'habitudes (onglet de Bien-être). */
export default function Habits({ data, onAsk }) {
  const { habits, setHabits } = data;
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const days = lastDays(7);
  const add = () => {
    if (!name.trim()) return;
    setHabits((l) => [...l, { id: uid(), name: name.trim(), emoji, days: {}, created: Date.now() }]);
    setName('');
  };
  const toggle = (id, key) => setHabits((l) => l.map((h) => (h.id === id ? { ...h, days: { ...h.days, [key]: !h.days?.[key] } } : h)));
  const doneWeek = habits.reduce((s, h) => s + days.filter((d) => h.days?.[d.key]).length, 0);
  const pct = habits.length ? Math.round((doneWeek / (habits.length * 7)) * 100) : 0;

  return (
    <div className="card">
      <div className="card-head"><Flame size={18} className="ic" /><h3>Habitudes</h3>
        <span className="muted right" style={{ fontSize: 12 }}>{habits.length ? `${pct} % réalisées cette semaine` : ''}</span>
        {habits.length > 0 && <button className="pill" onClick={() => onAsk(`Voici mes habitudes et ma régularité sur 7 jours : ${habits.map((h) => `${h.name} (${days.filter((d) => h.days?.[d.key]).length}/7, série ${streakOf(h)} j)`).join(' ; ')}. Encourage-moi et donne-moi un conseil concret pour tenir.`)}>
          <Sparkles size={12} /> Encouragement</button>}
      </div>
      <div className="habits">
        <div className="habit-row head"><span /><span />{days.map((d) => <span key={d.key} className={'hd' + (d.key === localDate() ? ' today' : '')}>{d.label}</span>)}<span className="hd">Série</span><span /></div>
        {habits.map((h) => (
          <div key={h.id} className="habit-row">
            <span className="h-emoji">{h.emoji}</span>
            <span className="h-name">{h.name}</span>
            {days.map((d) => (
              <button key={d.key} className={'h-check' + (h.days?.[d.key] ? ' on' : '') + (d.key === localDate() ? ' today' : '')} onClick={() => toggle(h.id, d.key)}
                title={h.days?.[d.key] ? 'Fait' : 'Marquer comme fait'}>{h.days?.[d.key] && <Check size={13} strokeWidth={3} />}</button>
            ))}
            <span className="h-streak">{streakOf(h) > 0 && <><Flame size={12} /> {streakOf(h)}</>}</span>
            <button className="muted" onClick={() => window.confirm(`Supprimer l'habitude « ${h.name} » ?`) && setHabits((l) => l.filter((x) => x.id !== h.id))} title="Supprimer l'habitude"><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      {!habits.length && <p className="muted" style={{ fontSize: 13 }}>Ajoutez une habitude à suivre : sport, lecture, méditation…</p>}
      <div className="form-row" style={{ marginTop: 12, marginBottom: 0 }}>
        <select aria-label="Icône de l'habitude" className="field small" style={{ flexBasis: 70 }} value={emoji} onChange={(e) => setEmoji(e.target.value)}>{EMOJIS.map((e) => <option key={e}>{e}</option>)}</select>
        <input className="field" placeholder="Nouvelle habitude (ex. 20 min de lecture)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" onClick={add}><Plus size={15} /> Ajouter</button>
      </div>
    </div>
  );
}
