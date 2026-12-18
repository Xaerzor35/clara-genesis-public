import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { localDate } from '../bridge.js';
import { monthGrid, shiftMonth, addDays, fromMin } from '../calendar.js';

const TYPES = /^(date|time|datetime-local)$/;
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
/** Écrit la valeur comme le ferait l'utilisateur, pour que le champ React la reçoive. */
const write = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };

/** Calendrier et heures au style de CLARA, pour tous les champs de date de l'application. Monté une seule fois (main.jsx).
 *  S'ouvre par l'icône du champ ou Alt+Bas ; la saisie au clavier dans le champ ne change pas. */
export default function DatePopup() {
  const [el, setEl] = useState(null);
  useEffect(() => {
    const ok = (t) => t instanceof HTMLInputElement && TYPES.test(t.type) && !t.disabled && !t.readOnly;
    const click = (e) => { if (ok(e.target) && e.clientX > e.target.getBoundingClientRect().right - 34) { e.preventDefault(); setEl((x) => (x === e.target ? null : e.target)); } };
    const key = (e) => { if (ok(e.target) && ((e.altKey && e.key === 'ArrowDown') || e.key === 'F4')) { e.preventDefault(); setEl(e.target); } };
    document.addEventListener('click', click, true); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('click', click, true); document.removeEventListener('keydown', key, true); };
  }, []);
  return el ? createPortal(<Popup key={el.type + el.value.slice(0, 0)} el={el} onClose={() => setEl(null)} />, document.body) : null;
}

function Popup({ el, onClose }) {
  const box = useRef(null);
  const today = localDate();
  const hasDate = el.type !== 'time'; const hasTime = el.type !== 'date';
  const [val, setVal] = useState(() => ({ d: hasDate ? el.value.slice(0, 10) : '', t: hasTime ? el.value.slice(-5) : '' }));
  const [focus, setFocus] = useState(val.d || today);
  const [pos, setPos] = useState({ left: -9999, top: 0 });
  useLayoutEffect(() => {
    const r = el.getBoundingClientRect(); const b = box.current.getBoundingClientRect();
    const top = r.bottom + 6 + b.height > innerHeight - 8 ? Math.max(8, r.top - b.height - 6) : r.bottom + 6;
    setPos({ left: Math.max(8, Math.min(r.right - b.width, innerWidth - b.width - 8)), top });
    box.current.querySelector('.dp-hours .on')?.scrollIntoView({ block: 'center' });
  }, []);
  const close = () => { onClose(); el.focus(); };
  useEffect(() => {
    (box.current.querySelector(hasDate ? '.dp-grid [tabindex="0"]' : '.dp-hours .on, .dp-hours button'))?.focus({ preventScroll: true });
    const off = (e) => { if (!box.current?.contains(e.target) && e.target !== el) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    const move = (e) => { if (!box.current?.contains(e.target)) onClose(); };
    window.addEventListener('pointerdown', off, true); window.addEventListener('keydown', esc, true); window.addEventListener('scroll', move, true); window.addEventListener('resize', onClose);
    return () => { window.removeEventListener('pointerdown', off, true); window.removeEventListener('keydown', esc, true); window.removeEventListener('scroll', move, true); window.removeEventListener('resize', onClose); };
  }, []);
  const put = (next, done) => {
    setVal(next);
    write(el, el.type === 'date' ? next.d : el.type === 'time' ? next.t : next.d ? `${next.d}T${next.t || '09:00'}` : '');
    if (done) close();
  };
  const out = (d) => (el.min && d < el.min.slice(0, 10)) || (el.max && d > el.max.slice(0, 10));
  const go = (e) => {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const next = n ? addDays(focus, n) : e.key === 'PageUp' ? shiftMonth(focus, -1) : e.key === 'PageDown' ? shiftMonth(focus, 1) : null;
    if (!next) return;
    e.preventDefault(); setFocus(next);
    requestAnimationFrame(() => box.current?.querySelector('.dp-grid [tabindex="0"]')?.focus());
  };
  const title = new Date(focus.slice(0, 8) + '15T12:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const times = Array.from({ length: 96 }, (_, i) => fromMin(i * 15)).filter((t) => /:(00|30)$/.test(t) || t === val.t);
  if (val.t && !times.includes(val.t)) { times.push(val.t); times.sort(); }
  return (
    <div className="date-pop" ref={box} style={pos} role="dialog" aria-label={hasDate ? 'Choisir une date' : 'Choisir une heure'} onMouseDown={(e) => e.stopPropagation()}>
      {hasDate && (
        <div className="dp-cal">
          <div className="dp-head">
            <button type="button" title="Mois précédent" onClick={() => setFocus(shiftMonth(focus, -1))}><ChevronLeft size={16} /></button><b>{title}</b>
            <button type="button" title="Mois suivant" onClick={() => setFocus(shiftMonth(focus, 1))}><ChevronRight size={16} /></button>
          </div>
          <div className="dp-grid" onKeyDown={go}>
            {DAYS.map((d, i) => <span key={i}>{d}</span>)}
            {monthGrid(focus).map((d) => (
              <button type="button" key={d} tabIndex={d === focus ? 0 : -1} disabled={!!out(d)} aria-label={new Date(d + 'T12:00').toLocaleDateString('fr-FR', { dateStyle: 'full' })} aria-pressed={d === val.d}
                className={(d.slice(0, 7) !== focus.slice(0, 7) ? 'out' : '') + (d === today ? ' today' : '') + (d === val.d ? ' on' : '')} onClick={() => { setFocus(d); put({ ...val, d }, !hasTime); }}>{Number(d.slice(8))}</button>
            ))}
          </div>
          <div className="dp-quick">
            {[['Aujourd’hui', 0], ['Demain', 1], ['+7 j', 7]].map(([l, n]) => <button type="button" key={l} disabled={!!out(addDays(today, n))} onClick={() => { const d = addDays(today, n); setFocus(d); put({ ...val, d }, !hasTime); }}>{l}</button>)}
            {!el.required && <button type="button" onClick={() => put({ d: '', t: '' }, true)}>Effacer</button>}
          </div>
        </div>
      )}
      {hasTime && (
        <div className="dp-hours" aria-label="Heure">
          {times.map((t) => <button type="button" key={t} className={t === val.t ? 'on' : ''} onClick={() => put({ d: val.d || (hasDate ? today : ''), t }, true)}>{t}</button>)}
        </div>
      )}
    </div>
  );
}
