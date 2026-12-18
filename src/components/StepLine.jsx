import { Check, Flag } from 'lucide-react';
import { stepNodes, daysTo } from '../goals.js';

const date = (iso) => new Date(iso + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
export const deadlineText = (n) => (n == null ? '' : n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n > 0 ? `dans ${n} jours` : `dépassée de ${-n} jour${n < -1 ? 's' : ''}`);

/** Frise des étapes d'un projet ou d'un objectif : faites, prochaine, à venir, puis l'échéance. `labels` : titres sous les points. */
export default function StepLine({ steps, deadline, today, labels, max = labels ? 6 : 9 }) {
  const { nodes, before, after } = stepNodes(steps, today, max);
  const left = daysTo(deadline, today);
  if (!nodes.length) return null;
  return (
    <ol className={'step-line' + (labels ? ' named' : '')} aria-label="Frise des étapes">
      {before > 0 && <li className="more done" title={`${before} étape(s) déjà faite(s)`}><i>+{before}</i></li>}
      {nodes.map((n) => (
        <li key={n.id} className={n.state} title={`${n.title}${n.due ? ` · ${date(n.due)}` : ''}${n.state === 'late' ? ' · en retard' : ''}`}>
          <i>{n.state === 'done' && <Check size={10} strokeWidth={3.5} />}</i>
          {labels && <span>{n.title}<small>{n.state === 'done' ? 'fait' : n.state === 'late' ? `en retard (${date(n.due)})` : n.due ? date(n.due) : n.state === 'next' ? 'prochaine' : ''}</small></span>}
        </li>
      ))}
      {after > 0 && <li className="more" title={`${after} étape(s) de plus`}><i>+{after}</i></li>}
      {deadline && <li className={'end' + (left < 0 ? ' late' : '')} title={`Échéance : ${date(deadline)}`}><i><Flag size={11} /></i>{labels && <span>{date(deadline)}<small>{deadlineText(left)}</small></span>}</li>}
    </ol>
  );
}
