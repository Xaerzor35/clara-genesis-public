import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, SquareCheckBig } from 'lucide-react';
import { localDate } from '../bridge.js';
import { weekDays, monthGrid, shiftMonth, addDays, layoutDay, fromMin, eventKind, isPastEvent, EVENT_KINDS } from '../calendar.js';

const MIN_HOUR = 38;    // hauteur minimale d'une heure (px) ; au-delà, la journée remplit la place disponible
const FIRST_HOUR = 6;
const LAST_HOUR = 23;
const DAY_NAMES = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

/**
 * Vue semaine ou mois. Les événements de l'utilisateur et les tâches à échéance se déplacent
 * par glisser-déposer ; les calendriers synchronisés sont en lecture seule.
 *  - onMoveEvent(id, date, time?)   - onMoveTask(id, date)   - onPickDay(date, time?)   - onOpenWeek()
 */
export default function CalendarView({ mode, events, tasks, onMoveEvent, onMoveTask, onPickDay, onOpenWeek }) {
  const [HOUR_H, setHourH] = useState(44);
  const [clock, setClock] = useState(() => new Date()); // ligne « maintenant », avancée chaque minute
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 60000); return () => clearInterval(t); }, []);
  const today = localDate(clock);
  const now = { date: today, min: clock.getHours() * 60 + clock.getMinutes() };
  const nowTop = Math.max(0, Math.min(LAST_HOUR - FIRST_HOUR, now.min / 60 - FIRST_HOUR)) * HOUR_H;
  const cls = (e) => ` k-${eventKind(e)}${e.readOnly ? ' ro' : ''}${e.planned ? ' planned' : ''}${isPastEvent(e, now) ? ' past' : ''}`;
  const [anchor, setAnchor] = useState(today);
  const [over, setOver] = useState(null);
  const [dragging, setDragging] = useState(false);
  const scroller = useRef(null);
  const days = mode === 'week' ? weekDays(anchor) : monthGrid(anchor);
  const month = anchor.slice(0, 7);

  useEffect(() => {
    const el = scroller.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setHourH(Math.max(MIN_HOUR, Math.floor((el.clientHeight - 2) / (LAST_HOUR - FIRST_HOUR)))));
    ro.observe(el); return () => ro.disconnect();
  }, [mode]);
  useEffect(() => { // vue semaine : afficher d'emblée la matinée (ou plus tôt s'il est plus tôt)
    if (mode === 'week' && scroller.current) scroller.current.scrollTop = Math.max(0, Math.min((8 - FIRST_HOUR) * HOUR_H, nowTop - HOUR_H));
  }, [mode]);

  const evOf = (d) => events.filter((e) => e.date === d);
  const tasksOf = (d) => tasks.filter((t) => !t.done && t.due === d);
  const drag = (kind, id) => (e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ kind, id })); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => setDragging(true), 0); };
  const drop = (date, time) => (e) => {
    e.preventDefault(); setOver(null); setDragging(false);
    let p; try { p = JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
    if (p?.kind === 'event') onMoveEvent(p.id, date, time);
    if (p?.kind === 'task') onMoveTask(p.id, date);
  };
  const dz = (key, date, time) => ({
    onDragOver: (e) => { e.preventDefault(); if (over !== key) setOver(key); },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: drop(date, time),
  });

  const title = mode === 'week'
    ? (() => { const a = new Date(days[0] + 'T12:00'); const b = new Date(days[6] + 'T12:00');
      return `${a.toLocaleDateString('fr-FR', { day: 'numeric', month: a.getMonth() === b.getMonth() ? undefined : 'short' })} – ${b.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`; })()
    : new Date(anchor.slice(0, 8) + '15T12:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const move = (n) => setAnchor(mode === 'week' ? addDays(anchor, 7 * n) : shiftMonth(anchor, n));

  const TaskChip = ({ t }) => (
    <div className="cal-task" draggable onDragStart={drag('task', t.id)} title={`Tâche : ${t.title} (glisser pour changer l'échéance)`}>
      <SquareCheckBig size={11} />{t.title}</div>
  );
  const EventChip = ({ e }) => (
    <div className={'cal-ev' + cls(e)} draggable={!e.readOnly} onDragStart={e.readOnly ? undefined : drag('event', e.id)}
      title={`${EVENT_KINDS[eventKind(e)]} · ${e.allDay ? 'Journée' : e.time} · ${e.title}${e.source ? ` (${e.source})` : ''}`}>
      {!e.allDay && <b>{e.time}</b>}{e.title}</div>
  );

  return (
    <div className={'card cal' + (dragging ? ' dragging' : '')} onDragEnd={() => { setDragging(false); setOver(null); }}>
      <div className="cal-bar">
        <button className="icon-btn" onClick={() => move(-1)} title="Précédent"><ChevronLeft size={16} /></button>
        <button className="pill" onClick={() => setAnchor(today)}>Aujourd'hui</button>
        <button className="icon-btn" onClick={() => move(1)} title="Suivant"><ChevronRight size={16} /></button>
        <h3>{title}</h3>
        <span className="muted right" style={{ fontSize: 12 }}>Glissez un événement ou une tâche pour le déplacer.</span>
      </div>

      <div className="cal-legend" aria-label="Couleurs">{[...new Set(events.filter((e) => e.date >= days[0] && e.date <= days[days.length - 1]).map(eventKind))].sort((a, b) => Object.keys(EVENT_KINDS).indexOf(a) - Object.keys(EVENT_KINDS).indexOf(b)).map((k) => <span key={k} className={'k-' + k}><i />{EVENT_KINDS[k]}</span>)}</div>

      {mode === 'month' ? (
        <div className="cal-month">
          {DAY_NAMES.map((n) => <div key={n} className="cal-dn">{n}</div>)}
          {days.map((d) => {
            const evs = evOf(d).sort((a, b) => (a.allDay ? -1 : 0) - (b.allDay ? -1 : 0) || String(a.time).localeCompare(String(b.time)));
            const ts = tasksOf(d);
            const all = [...evs.map((e) => ['e', e]), ...ts.map((t) => ['t', t])];
            return (
              <div key={d} className={'cal-cell' + (d.slice(0, 7) !== month ? ' out' : '') + (d < today ? ' gone' : '') + (d === today ? ' today' : '') + (over === d ? ' over' : '')}
                {...dz(d, d)} onDoubleClick={() => onPickDay(d)}>
                <span className="cal-num">{Number(d.slice(8))}</span>
                {all.slice(0, 4).map(([k, x]) => (k === 'e' ? <EventChip key={x.id} e={x} /> : <TaskChip key={x.id} t={x} />))}
                {all.length > 4 && <button className="cal-more" title="Voir toute la journée dans la vue Semaine" onClick={() => { setAnchor(d); onOpenWeek(); }}>+{all.length - 4} autre{all.length > 5 ? 's' : ''}</button>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="cal-week">
          <div className="cal-wk-head">
            <span />
            {days.map((d, i) => (
              <div key={d} className={'cal-wk-day' + (d === today ? ' today' : '') + (over === 'top' + d ? ' over' : '')} {...dz('top' + d, d)}>
                <span>{DAY_NAMES[i]} <b>{Number(d.slice(8))}</b></span>
                {evOf(d).filter((e) => e.allDay).map((e) => <EventChip key={e.id} e={e} />)}
                {tasksOf(d).map((t) => <TaskChip key={t.id} t={t} />)}
              </div>
            ))}
          </div>
          <div className="cal-wk-body" ref={scroller}>
            <div className="cal-hours">
              {days.includes(today) && nowTop > 0 && now.min < LAST_HOUR * 60 && <b className="cal-now-t" style={{ top: nowTop }}>{fromMin(now.min)}</b>}
              {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => <span key={i} className={days.includes(today) && Math.abs((FIRST_HOUR + i) * 60 - now.min) < 24 ? 'near' : ''} style={{ height: HOUR_H }}>{String(FIRST_HOUR + i).padStart(2, '0')}:00</span>)}
            </div>
            {days.map((d) => (
              <div key={d} className={'cal-wk-col' + (d === today ? ' today' : '')} style={{ height: (LAST_HOUR - FIRST_HOUR) * HOUR_H }}>
                {Array.from({ length: (LAST_HOUR - FIRST_HOUR) * 2 }, (_, i) => {
                  const time = fromMin(FIRST_HOUR * 60 + i * 30);
                  const key = d + time;
                  return <div key={i} className={'cal-slot' + (i % 2 ? ' half' : '') + (over === key ? ' over' : '')} style={{ height: HOUR_H / 2 }}
                    {...dz(key, d, time)} onDoubleClick={() => onPickDay(d, time)} />;
                })}
                {layoutDay(evOf(d).filter((e) => !e.allDay)).map(({ e, start, end, col, cols }) => {
                  const top = Math.max(0, (start - FIRST_HOUR * 60) / 60 * HOUR_H);
                  const h = Math.max(18, (end - Math.max(start, FIRST_HOUR * 60)) / 60 * HOUR_H - 2);
                  return (
                    <div key={e.id} className={'cal-block' + cls(e)} draggable={!e.readOnly} onDragStart={e.readOnly ? undefined : drag('event', e.id)}
                      style={{ top, height: h, left: `calc(${(100 / cols) * col}% + 2px)`, width: `calc(${100 / cols}% - 4px)` }}
                      title={`${EVENT_KINDS[eventKind(e)]} · ${e.time} · ${e.title}${e.dur ? ` (${e.dur})` : ''}${e.source ? ` — ${e.source}` : ''}`}>
                      <b>{e.time}</b> {e.title}
                    </div>
                  );
                })}
                {d <= today && <i className="cal-gone" style={{ height: d < today ? '100%' : nowTop }} />}
                {d === today && nowTop > 0 && now.min < LAST_HOUR * 60 && <i className="cal-now" style={{ top: nowTop }} />}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
