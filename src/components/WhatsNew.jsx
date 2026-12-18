import { Sparkles, X, Check } from 'lucide-react';
import { moodSrc } from '../clara.js';
import Overlay from './Overlay.jsx';

/** Panneau « Quoi de neuf » : nouveautés des versions installées depuis la dernière visite. */
export default function WhatsNew({ entries, onClose }) {
  return (
    <Overlay label="Quoi de neuf dans CLARA ?" onClose={onClose} boxClass="export-box whatsnew" style={{ paddingTop: '10vh', zIndex: 160 }}>
        <div className="card-head"><img className="wn-mood" src={moodSrc('enthousiaste')} alt="" /><h3>Quoi de neuf dans CLARA ?</h3>
          <button className="icon-btn right" onClick={onClose} title="Fermer"><X size={15} /></button></div>
        <div className="wn-list">
          {entries.map((c) => (
            <div key={c.version} className="wn-ver">
              <div className="wn-head"><Sparkles size={15} /><b>Version {c.version.replace(/\.0$/, '')}</b><span>{c.title}</span></div>
              <ul>{c.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose}><Check size={15} /> C'est noté</button>
        </div>
    </Overlay>
  );
}
