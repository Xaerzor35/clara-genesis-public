import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Wordmark } from './ui.jsx';
import { moodSrc } from '../clara.js';
import { bridge } from '../bridge.js';
import Overlay from './Overlay.jsx';

/** « Voulez-vous voir le tutoriel ? » : au premier lancement, et une fois pour qui utilisait déjà CLARA. */
export default function GuidePrompt({ first = false, onDone }) {
  const [error, setError] = useState('');
  const watch = async () => {
    const r = await bridge.guide.open();
    if (r.ok) onDone(); else setError(r.error);
  };
  return (
    <Overlay label="Tutoriel de CLARA" className="ob-overlay" boxClass="onboarding ob-intro" onEscape={onDone}>
      <div className="ob-brand"><Wordmark baseline={false} size={40} /></div>
      <img className="ob-intro-mood" src={moodSrc('bienveillante')} alt="" />
      <h2>Voulez-vous voir le tutoriel avant de commencer ?</h2>
      <p>Un guide illustré présente toutes mes fonctions, pas à pas. Il s’ouvre à côté{first ? ', et nous continuons ici quand vous voulez' : ''}.</p>
      <p className="muted">Vous le retrouverez plus tard avec « Tutoriel », en bas des pages.</p>
      {error && <p className="error" role="alert">{error} Choisissez « Non » pour continuer.</p>}
      <div className="ob-nav">
        <button className="btn ghost" onClick={onDone}>Non</button>
        <button className="btn" autoFocus onClick={watch}><BookOpen size={15} /> Oui</button>
      </div>
    </Overlay>
  );
}
