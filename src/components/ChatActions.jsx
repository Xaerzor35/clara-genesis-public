import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { undoAction } from '../tools.js';

/** Ce que CLARA a fait pour cette réponse. Plusieurs actions : bandeau repliable. « Annuler » passe par le journal des actions. */
export default function ChatActions({ labels, acts = [], data }) {
  // Chaque libellé retrouve son entrée du journal (les consultations n'en ont pas)
  const pool = [...acts];
  const rows = labels.map((label) => {
    const i = pool.findIndex((a) => a.label === label);
    const entry = i < 0 ? null : (data.actions || []).find((x) => x.id === pool[i].id);
    if (i >= 0) pool.splice(i, 1);
    return { label, entry };
  });
  const Row = ({ label, entry }) => (
    <div className={'act' + (entry?.undone ? ' undone' : '')}>
      <Check size={13} strokeWidth={2.6} /><span>{label}</span>
      {entry?.undone ? <em>annulé</em> : entry?.undo && <button onClick={() => undoAction(entry, data)} title="Annuler cette action"><RotateCcw size={12} /> Annuler</button>}
    </div>
  );
  if (rows.length === 1) return <div className="acts"><Row {...rows[0]} /></div>;
  return (
    <details className="acts">
      <summary><Check size={13} strokeWidth={2.6} /><b>{rows.length} actions faites</b><span>{rows.map((r) => r.label).join(' · ')}</span><ChevronDown size={14} className="chev" /></summary>
      {rows.map((r, i) => <Row key={i} {...r} />)}
    </details>
  );
}
