import { useEffect, useRef, useState } from 'react';
import { RotateCcw, X, Trash2, Bell, TriangleAlert, ChevronRight } from 'lucide-react';

const LIFE = 7000;
const URGENT = /alerte|échec|erreur|sécurité|retard/i;

/** Un message : 7 s à l'écran, en pause tant que la souris ou le clavier est dessus. */
function Toast({ t, onClose, onOpen }) {
  const [hold, setHold] = useState(false);
  const left = useRef(LIFE);
  useEffect(() => {
    if (hold) return undefined;
    const from = Date.now();
    const timer = setTimeout(onClose, left.current);
    return () => { clearTimeout(timer); left.current = Math.max(1500, left.current - (Date.now() - from)); };
  }, [hold]);
  const urgent = !t.undo && URGENT.test(`${t.title} ${t.body || ''}`);
  const I = t.undo ? Trash2 : urgent ? TriangleAlert : Bell;
  return (
    <div className={'toast-item' + (urgent ? ' urgent' : '') + (hold ? ' hold' : '')} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <span className="toast-ic"><I size={16} /></span>
      <div className="toast-txt"><b>{t.title}</b>{t.body && <small>{t.body}</small>}</div>
      {t.undo && <button className="undo-btn" onClick={() => { t.undo(); onClose(); }}><RotateCcw size={14} /> Annuler <kbd>Ctrl+Z</kbd></button>}
      {!t.undo && t.page && <button className="undo-btn" onClick={() => { onOpen(t.page); onClose(); }}>Ouvrir <ChevronRight size={14} /></button>}
      <button className="toast-x" onClick={onClose} title="Fermer"><X size={14} /></button>
      <i className="toast-bar" style={{ animationDuration: `${LIFE}ms` }} />
    </div>
  );
}

/** Messages de l'application, empilés (3 au plus) : suppressions annulables et notifications quand CLARA est au premier plan. */
export default function Toasts({ list, setList, onOpen }) {
  const last = useRef(null);
  last.current = list.findLast((t) => t.undo);
  const close = (id) => setList((l) => l.filter((t) => t.id !== id));
  useEffect(() => {
    const key = (e) => {
      const t = last.current;
      if (!t || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || /INPUT|TEXTAREA/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
      e.preventDefault(); t.undo(); close(t.id);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return <div className="toasts" role="status">{list.map((t) => <Toast key={t.id} t={t} onClose={() => close(t.id)} onOpen={onOpen} />)}</div>;
}
export const pushToast = (l, t) => [...l, t].slice(-3);
