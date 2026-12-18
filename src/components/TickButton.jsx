import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { Check } from 'lucide-react';
import { toggleTask, isLastOfDay } from '../tasks.js';
import { calm, rearrange } from '../motion.js';

/** « Journée terminée ! » à côté de la case, hors de React : la ligne cochée peut disparaître de la liste. */
function dayDone(el) {
  const zoom = Number(document.documentElement.style.zoom) || 1; const r = el.getBoundingClientRect();
  const b = document.createElement('b'); b.className = 'day-done'; b.setAttribute('aria-hidden', 'true'); b.textContent = 'Journée terminée !';
  b.style.left = `${r.right / zoom + 14}px`; b.style.top = `${(r.top + r.height / 2) / zoom - 16}px`;
  document.body.append(b); setTimeout(() => b.remove(), 1900);
}

/** Case d'une tâche : le trait se dessine, puis la tâche est cochée. Sans animation si elles sont réduites ou sur batterie. */
export function TickButton({ task, tasks, setTasks, className = '', title = 'Terminer' }) {
  const busy = useRef(false);
  const run = (e) => {
    if (busy.current) return;
    const scope = e.currentTarget.closest('.page');
    const toggle = () => rearrange(scope, task.id, () => flushSync(() => setTasks((l) => toggleTask(l, task.id))), { to: task.done ? null : '.tabs > [data-tab="done"], .tabs-more > button' });
    if (task.done || calm()) { toggle(); return; }
    busy.current = true;
    const el = e.currentTarget; const row = el.closest('.task, .item');
    row?.classList.add('ticking');
    if (isLastOfDay(tasks, task.id)) dayDone(el);
    setTimeout(() => { busy.current = false; row?.classList.remove('ticking'); toggle(); }, 380);
  };
  return <button className={`check tick ${className}${task.done ? ' on' : ''}`} onClick={run} title={task.done ? 'Remettre à faire' : title} aria-pressed={!!task.done}><Check size={className ? 11 : 14} strokeWidth={3} /></button>;
}
