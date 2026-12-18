import { useEffect, useMemo, useState } from 'react';
import { Search, X, SquareCheckBig, CalendarDays, LayoutGrid, Brain, FileText, MessageSquare, Users, Bell, CornerDownLeft, NotebookPen, Mic, Goal, Contact, Mail, FileStack, GraduationCap } from 'lucide-react';
import { bridge, pkey } from '../bridge.js';
import { searchAll } from '../searchAll.js';
import Overlay from './Overlay.jsx';

const ICONS = { Tâche: SquareCheckBig, Agenda: CalendarDays, Rappel: Bell, Projet: LayoutGrid, Note: NotebookPen, Réunion: Mic, Document: FileText,
  Mémoire: Brain, Contact, Proche: Users, Objectif: Goal, Discussion: MessageSquare, Mail, Papier: FileStack, Révision: GraduationCap };

/** Recherche globale dans tous les modules (Ctrl+K). */
export default function SearchOverlay({ data, onClose, onNavigate, onAsk }) {
  const [q, setQ] = useState('');
  const [convs, setConvs] = useState([]);
  useEffect(() => { bridge.store.get(pkey('conversations')).then((c) => setConvs(c || [])); }, []);

  const results = useMemo(() => (q.trim().length < 2 ? [] : searchAll(q, { data, convs }).map((r) => ({ ...r, icon: ICONS[r.kind] || FileText }))), [q, data, convs]);

  return (
    <Overlay label="Recherche globale" onClose={onClose} boxClass="search-box">
        <div className="search-input">
          <Search size={18} color="#FF8A00" />
          <input autoFocus placeholder="Rechercher partout… ou posez une question à CLARA" value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && q.trim()) { onAsk(q.trim()); onClose(); } }} />
          <button onClick={onClose} title="Fermer"><X size={16} /></button>
        </div>
        <div className="search-results">
          {q.trim() && (
            <button className="sr" onClick={() => { onAsk(q.trim()); onClose(); }}>
              <CornerDownLeft size={16} color="#FF8A00" /><span>Demander à CLARA : « {q.trim()} »</span><small>Entrée</small></button>
          )}
          {results.map((r, i) => (
            <button key={i} className="sr" onClick={() => { onNavigate(r.go); onClose(); }}>
              <r.icon size={16} /><span>{r.label}{r.snippet && <em className="sr-snip">{r.snippet}</em>}</span><small>{r.sub}</small></button>
          ))}
          {q.trim().length >= 2 && !results.length && <p className="muted" style={{ padding: '6px 14px' }}>Aucun résultat dans vos données.</p>}
        </div>
    </Overlay>
  );
}
