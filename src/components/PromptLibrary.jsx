import { useEffect, useState } from 'react';
import { BookMarked, Plus, Trash2, Search, X } from 'lucide-react';
import { uid } from '../bridge.js';
import { onPress } from './ui.jsx';

export const DEFAULT_PROMPTS = [
  { title: 'E-mail professionnel', text: 'Rédige un e-mail professionnel, clair et courtois pour : ' },
  { title: 'Résumer en 5 points', text: 'Résume ce texte en 5 points clés :\n\n' },
  { title: 'Corriger un texte', text: "Corrige l'orthographe et la grammaire de ce texte, sans changer le sens :\n\n" },
  { title: 'Traduire en anglais', text: 'Traduis ce texte en anglais naturel :\n\n' },
  { title: 'Plan d’action', text: 'Aide-moi à construire un plan d’action concret, étape par étape, pour : ' },
  { title: 'Expliquer simplement', text: "Explique-moi simplement, comme à quelqu'un qui découvre le sujet : " },
  { title: 'Pour / contre', text: 'Fais un tableau des avantages et inconvénients de : ' },
  { title: 'Idées de cadeau', text: 'Propose 5 idées de cadeau originales pour : ' },
].map((p, i) => ({ id: 'd' + i, ...p }));

/** Bibliothèque de demandes favorites (insérées dans la zone de saisie en un clic). */
export default function PromptLibrary({ prompts, setPrompts, current, onPick, onClose }) {
  const [q, setQ] = useState('');
  const [title, setTitle] = useState('');
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);  
  const list = (prompts?.length ? prompts : DEFAULT_PROMPTS).filter((p) => (p.title + p.text).toLowerCase().includes(q.toLowerCase()));
  const save = () => {
    if (!current.trim()) return;
    const base = prompts?.length ? prompts : DEFAULT_PROMPTS;
    setPrompts([{ id: uid(), title: title.trim() || current.trim().slice(0, 40), text: current }, ...base]);
    setTitle('');
  };
  const remove = (id) => setPrompts((prompts?.length ? prompts : DEFAULT_PROMPTS).filter((p) => p.id !== id));
  return (
    <div className="prompt-lib" onMouseDown={(e) => e.stopPropagation()}>
      <div className="pl-head"><BookMarked size={15} className="ci" /><b>Mes demandes</b>
        <div className="search-in" style={{ marginLeft: 'auto' }}><Search size={13} /><input autoFocus placeholder="Filtrer…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="muted" onClick={onClose} title="Fermer"><X size={15} /></button></div>
      <div className="pl-list">
        {list.map((p) => (
          <div key={p.id} className="pl-item" role="button" tabIndex={0} onClick={() => { onPick(p.text); onClose(); }} onKeyDown={onPress(() => { onPick(p.text); onClose(); })}>
            <div><b>{p.title}</b><small>{p.text.replace(/\n/g, ' ').slice(0, 90)}</small></div>
            <button className="muted" title="Retirer" onClick={(e) => { e.stopPropagation(); remove(p.id); }}><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
      <div className="pl-save">
        <input className="field" placeholder="Titre (facultatif)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn" disabled={!current.trim()} onClick={save} title="Enregistrer le texte en cours de saisie comme modèle"><Plus size={14} /> Enregistrer la saisie</button>
      </div>
    </div>
  );
}
