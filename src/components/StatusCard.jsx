import { CircleCheck, Info, TriangleAlert, OctagonAlert } from 'lucide-react';

/** Cartes d'état de la charte 2.0 : Optimal, Info, Attention, Alerte. */
export const STATUS = {
  ok: { icon: CircleCheck, title: 'Optimal' },
  info: { icon: Info, title: 'Info' },
  warn: { icon: TriangleAlert, title: 'Attention' },
  alert: { icon: OctagonAlert, title: 'Alerte' },
};

export default function StatusCard({ level = 'ok', title, children, action, compact }) {
  const S = STATUS[level] || STATUS.ok;
  return (
    <div className={`status-card ${level}${compact ? ' compact' : ''}`} role={level === 'alert' ? 'alert' : 'status'}>
      <S.icon size={compact ? 20 : 26} />
      <div className="sc-body"><b>{title || S.title}</b>{children && <small>{children}</small>}</div>
      {action}
    </div>
  );
}
