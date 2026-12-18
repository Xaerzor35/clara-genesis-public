import { useEffect, useState } from 'react';
import { Check, CircleCheck } from 'lucide-react';
import { stepLabel } from '../chatSteps.js';
import { workProgress, doneLine } from '../replyStyle.js';

/** CLARA réfléchit : réticule animé, étapes faites et étape en cours, temps écoulé. */
export default function Thinking({ steps = [], status }) {
  const [secs, setSecs] = useState(0);
  useEffect(() => { const t0 = Date.now(); const t = setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), 1000); return () => clearInterval(t); }, []);
  const list = steps.length ? steps : [stepLabel(status) || 'Réflexion'];
  return (
    <div className="think" role="status">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle className="t1" cx="32" cy="32" r="29" /><circle className="t2" cx="32" cy="32" r="23" /><path className="t3" d="M32 15a17 17 0 0 1 17 17M32 49a17 17 0 0 1-17-17" />
        <path className="t4" d="M32 0v7M32 57v7M0 32h7M57 32h7" /><path className="t5" d="M37.5 27.2a7.4 7.4 0 1 0 0 9.6" />
      </svg>
      <ol>{list.map((s, i) => <li key={i + s} className={i === list.length - 1 ? 'now' : ''}>{i < list.length - 1 ? <Check size={12} strokeWidth={3} /> : <i />}{s}</li>)}</ol>
      <div className="think-bar" role="progressbar" aria-label="Avancement" aria-valuetext={`Étape ${list.length}`}><i style={{ transform: `scaleX(${workProgress(list)})` }} /></div>
      {secs > 3 && <time>{secs < 60 ? `${secs} s` : `${Math.floor(secs / 60)} min ${String(secs % 60).padStart(2, '0')}`}</time>}
    </div>
  );
}

/** Travail fini : « Terminé en 12 s · 3 étapes », étapes dépliables. */
export function DoneLine({ done }) {
  return (
    <details className="done-line">
      <summary><CircleCheck size={13} />{doneLine(done)}</summary>
      <ol>{done.steps.map((st, i) => <li key={i + st}><Check size={11} strokeWidth={3} />{st}</li>)}</ol>
    </details>
  );
}
