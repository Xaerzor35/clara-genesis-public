import { useState } from 'react';
import { BookOpen, CircleHelp, MessageCircle, Search, X } from 'lucide-react';
import Overlay from './Overlay.jsx';
import { bridge } from '../bridge.js';
import { helpFor, searchHelp } from '../help.js';

const rich = (s) => s.split('**').map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t));

/** Aide de la page ouverte (bouton « ? »), avec recherche dans tout le guide. */
export default function HelpPanel({ page, onClose, onAsk }) {
  const mine = helpFor(page);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');
  const list = q.trim() ? searchHelp(q, 6) : mine;
  const h = list.find((x) => x.id === picked) || list[0];
  const ask = (t) => { onClose(); onAsk(t); };
  const guide = async () => { const r = await bridge.guide.open(); if (!r.ok) setError(r.error); };
  return (
    <Overlay label="Aide de CLARA" boxClass="help-panel" onEscape={onClose}>
      <div className="help-head"><CircleHelp size={20} className="ic" /><h2>Aide</h2>
        <button className="icon-btn right" title="Fermer l’aide" onClick={onClose}><X size={16} /></button></div>
      <div className="help-search"><Search size={15} aria-hidden="true" />
        <input className="field" autoFocus value={q} onChange={(e) => { setQ(e.target.value); setPicked(null); }} onKeyDown={(e) => e.key === 'Enter' && q.trim() && ask(`Comment faire dans CLARA : ${q.trim()} ?`)} placeholder="Comment faire pour… (Entrée : demander à CLARA)" aria-label="Chercher dans l’aide" /></div>
      {list.length > 1 && <div className="pchips">{list.map((x) => <button key={x.id} className={'pchip' + (x.id === h.id ? ' on' : '')} aria-pressed={x.id === h.id} onClick={() => setPicked(x.id)}>{x.title}</button>)}</div>}
      {h ? (
        <div className="help-body">
          <h3>{h.title}</h3>
          <p>{h.intro}</p>
          <ul>{h.steps.map((s) => <li key={s}>{rich(s)}</li>)}</ul>
          {h.note && <p className="help-note">{rich(h.note)}</p>}
          {h.say?.length > 0 && <><h4>À demander à CLARA</h4><div className="help-say">{h.say.map((s) => <button key={s} className="pill" title="Envoyer cette demande à CLARA" onClick={() => ask(s)}>« {s} »</button>)}</div></>}
        </div>
      ) : <p className="muted">{q.trim() ? 'Rien de précis dans le guide. Appuyez sur Entrée pour demander à CLARA.' : 'Écrivez ce que vous cherchez.'}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="help-foot">
        {q.trim() && <button className="btn" onClick={() => ask(`Comment faire dans CLARA : ${q.trim()} ?`)}><MessageCircle size={15} /> Demander à CLARA</button>}
        <button className="btn ghost" onClick={guide}><BookOpen size={15} /> Ouvrir le guide illustré</button>
      </div>
    </Overlay>
  );
}
