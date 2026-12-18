// « Ajuster » sous la dernière réponse : plus court, plus détaillé, plus simple, en 3 points, reformuler.
import { useEffect, useRef } from 'react';
import { WandSparkles } from 'lucide-react';
import { REFINES } from '../replyStyle.js';

/** @param {{ onPick: (prompt: string) => void }} props */
export default function RefineMenu({ onPick }) {
  const box = useRef(null);

  // Un clic ailleurs ou Échap referme le menu.
  useEffect(() => {
    const close = (e) => {
      const d = box.current;
      if (!d?.open) return;
      const outside = e.type === 'mousedown' && !d.contains(e.target);
      if (e.key === 'Escape' || outside) d.open = false;
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, []);

  const pick = (prompt) => { box.current.open = false; onPick(prompt); };

  return (
    <details className="refine" ref={box}>
      <summary title="Ajuster cette réponse"><WandSparkles size={12} /> Ajuster</summary>
      <div className="refine-menu" role="menu">
        {REFINES.map((r) => <button key={r.id} role="menuitem" onClick={() => pick(r.prompt)}>{r.label}</button>)}
      </div>
    </details>
  );
}
