import { useEffect, useState } from 'react';
import { Timer, Pause, Play, Square, Coffee } from 'lucide-react';
import { focusLeft, fmtClock, pauseFocus, stopFocus } from '../focus.js';

/** Bandeau visible sur toutes les pages pendant une session Focus. */
export default function FocusBar({ focus, setFocus, onOpen }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!focus?.running) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [focus?.running]);
  if (!focus?.running) return null;
  const left = focusLeft(focus);
  const total = (focus.mode === 'work' ? focus.work : focus.brk) * 60;
  const pct = Math.min(100, 100 - (left / total) * 100);
  const work = focus.mode === 'work';
  return (
    <div className={'focus-bar' + (work ? '' : ' break')}>
      <button className="fb-main" onClick={onOpen} title="Ouvrir le mode Focus">
        {work ? <Timer size={16} /> : <Coffee size={16} />}
        <b>{fmtClock(left)}</b>
        <span>{work ? (focus.taskTitle ? `Focus : ${focus.taskTitle}` : 'Session de concentration') : 'Pause — détendez-vous'}{focus.paused ? ' (en pause)' : ''}</span>
      </button>
      <div className="fb-progress"><i style={{ width: pct + '%' }} /></div>
      <button className="fb-btn" title={focus.paused ? 'Reprendre' : 'Mettre en pause'} onClick={() => pauseFocus(setFocus)}>{focus.paused ? <Play size={14} /> : <Pause size={14} />}</button>
      <button className="fb-btn" title="Arrêter" onClick={() => stopFocus(setFocus)}><Square size={13} /></button>
    </div>
  );
}
