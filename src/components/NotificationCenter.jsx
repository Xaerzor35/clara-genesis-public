import { useEffect } from 'react';
import { Bell, CheckCheck, Trash2, X, ChevronRight } from 'lucide-react';
import StatusCard from './StatusCard.jsx';

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 1440) return `il y a ${Math.round(m / 60)} h`;
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

/** Centre de notifications (cloche) : rappels, alertes, routines, briefings — avec lien vers la page concernée. */
export default function NotificationCenter({ notifications, setNotifications, onOpen, onClose, upcoming }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    const back = (e) => { e.preventDefault(); onClose(); };
    window.addEventListener('keydown', esc);
    window.addEventListener('clara:back', back);
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('clara:back', back); };
  }, []);  
  const list = notifications || [];
  const markAll = () => setNotifications((l) => (l || []).map((n) => ({ ...n, read: true })));
  return (
    <div className="notif-layer" onMouseDown={onClose}>
      <div className="notif-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="notif-head">
          <Bell size={16} className="ci" /><b>Notifications</b>
          <span className="muted" style={{ fontSize: 12 }}>{list.filter((n) => !n.read).length} non lue(s)</span>
          <button title="Tout marquer comme lu" onClick={markAll}><CheckCheck size={15} /></button>
          <button title="Tout effacer" onClick={() => setNotifications([])}><Trash2 size={15} /></button>
          <button title="Fermer" onClick={onClose}><X size={15} /></button>
        </div>
        {upcoming > 0 && (
          <button className="notif-item upcoming" onClick={() => onOpen({ page: 'reminders' })}>
            <span className="n-dot" /><div><b>{upcoming} rappel(s) à venir</b><small>Voir les rappels programmés</small></div><ChevronRight size={14} />
          </button>
        )}
        {(() => {
          const unread = list.filter((n) => !n.read);
          const urgent = unread.filter((n) => /alerte|échec|erreur|sécurité|retard/i.test(n.title + ' ' + n.body)).length;
          return <StatusCard compact level={urgent ? 'warn' : unread.length ? 'info' : 'ok'} title={urgent ? 'Attention' : unread.length ? 'Info' : 'Optimal'}>
            {urgent ? `${urgent} notification(s) importante(s) à lire.` : unread.length ? `${unread.length} nouvelle(s) notification(s).` : 'Rien de nouveau : tout est à jour.'}</StatusCard>;
        })()}
        <div className="notif-list">
          {list.map((n) => (
            <button key={n.id} className={'notif-item' + (n.read ? '' : ' unread')} onClick={() => {
              setNotifications((l) => l.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
              onOpen(n);
            }}>
              <span className="n-dot" />
              <div><b>{n.title.replace(/^C\.L\.A\.R\.A — /, '')}</b><small>{n.body}</small><i>{ago(n.at)}</i></div>
              {n.page && <ChevronRight size={14} />}
            </button>
          ))}
          {!list.length && <p className="muted" style={{ padding: '18px 16px', margin: 0, fontSize: 13 }}>Aucune notification pour l'instant.</p>}
        </div>
      </div>
    </div>
  );
}
