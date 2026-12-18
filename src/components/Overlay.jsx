import { useEffect, useRef, useState } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const stack = []; // fenêtres ouvertes : seule la dernière réagit au clavier

/**
 * Fenêtre posée sur la page : Échap la ferme, Tab reste à l'intérieur, le focus revient ensuite où il était.
 * `onEscape` remplace `onClose` pour Échap ; sans `onClose`, un clic à côté ne ferme rien.
 */
export default function Overlay({ label, onClose, onEscape = onClose, className = '', boxClass, style, children }) {
  const box = useRef(null);
  const escape = useRef(onEscape);
  escape.current = onEscape;
  const [before] = useState(() => document.activeElement); // relevé avant l'autoFocus du contenu

  useEffect(() => {
    const me = {};
    stack.push(me);
    if (!box.current.contains(document.activeElement)) box.current.focus({ preventScroll: true });
    const key = (e) => {
      if (stack.at(-1) !== me || e.defaultPrevented) return;
      if (e.key === 'Escape') { e.preventDefault(); escape.current?.(); return; }
      if (e.key !== 'Tab') return;
      const list = [...box.current.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length);
      const at = document.activeElement;
      const inside = at !== box.current && box.current.contains(at);
      const edge = e.shiftKey ? list[0] : list.at(-1);
      if (inside && at !== edge) return;
      e.preventDefault();
      (e.shiftKey ? list.at(-1) : list[0])?.focus();
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      stack.splice(stack.indexOf(me), 1);
      if (document.activeElement === document.body && before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className={'overlay ' + className} onMouseDown={onClose} style={style}>
      <div ref={box} className={boxClass} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onMouseDown={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
