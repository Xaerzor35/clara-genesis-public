import { useEffect, useLayoutEffect, useRef } from 'react';
import { Bold, Heading, Italic, Link2, List, ListChecks, Quote, Undo2, Redo2 } from 'lucide-react';
import { noteLines, enterKey, wrapSel, setPrefix, toggleBox } from '../noteEdit.js';

/* Une ligne = un <div>. Son texte (textContent) est exactement la ligne Markdown ; les marques sont masquées par CSS hors de la ligne active. */
function paint(root, text) {
  const lines = noteLines(text);
  lines.forEach((l, i) => {
    const key = l.cls + '|' + l.raw;
    let el = root.children[i];
    if (el && el.dataset.k === key && el.textContent === l.raw) return;
    const fresh = document.createElement('div');
    fresh.className = 'ln ' + l.cls; fresh.dataset.k = key;
    for (const p of l.parts) { const s = document.createElement('span'); if (p.c) s.className = p.c; s.textContent = p.t; fresh.append(s); }
    if (!l.raw) fresh.append(document.createElement('br'));
    if (el) el.replaceWith(fresh); else root.append(fresh);
  });
  while (root.childNodes.length > lines.length) root.lastChild.remove();
}
const read = (root) => [...root.childNodes].map((n) => n.textContent).join('\n');
/** Position dans le texte d'un point du DOM. */
function offsetOf(root, node, off) {
  if (node === root) {
    const n = [...root.children]; const before = n.slice(0, off);
    return Math.min(before.reduce((s, e) => s + e.textContent.length + 1, 0), read(root).length);
  }
  let line = node; while (line && line.parentNode !== root) line = line.parentNode;
  if (!line) return null;
  let pos = 0;
  for (let e = line.previousSibling; e; e = e.previousSibling) pos += e.textContent.length + 1;
  const r = document.createRange(); r.setStart(line, 0); r.setEnd(node, off);
  return pos + r.toString().length;
}
function pointAt(root, pos) {
  let line = root.firstChild; let left = pos;
  while (line.nextSibling && left > line.textContent.length) { left -= line.textContent.length + 1; line = line.nextSibling; }
  const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let last = null;
  while (w.nextNode()) { last = w.currentNode; if (left <= last.length) return [last, left]; left -= last.length; }
  return last ? [last, last.length] : [line, 0];
}

/** Éditeur de note : le Markdown se met en forme pendant la frappe. `value` et `onChange` portent le texte brut. */
export default function NoteEditor({ id, value, onChange, onLink, placeholder }) {
  const root = useRef(null);
  const text = useRef(null);
  const composing = useRef(false);
  const hist = useRef({ past: [], next: [], at: 0 });
  const cb = useRef(null); cb.current = { onChange, onLink };

  const sel = () => {
    const s = window.getSelection();
    if (!s.rangeCount || !root.current?.contains(s.anchorNode)) return [text.current.length, text.current.length];
    const r = s.getRangeAt(0);
    return [offsetOf(root.current, r.startContainer, r.startOffset), offsetOf(root.current, r.endContainer, r.endOffset)];
  };
  const caret = (a, b = a) => { const [n, o] = pointAt(root.current, a); const [m, p] = b === a ? [n, o] : pointAt(root.current, b); window.getSelection().setBaseAndExtent(n, o, m, p); mark(); };
  /** Ligne active : c'est la seule où les marques (#, **…) sont visibles. */
  const mark = () => {
    const s = window.getSelection(); const r = root.current; if (!r) return;
    let el = r.contains(s.focusNode) && document.activeElement === r ? s.focusNode : null;
    while (el && el.parentNode !== r) el = el.parentNode;
    for (const l of r.children) l.classList.toggle('on', l === el);
  };
  const apply = (next, a, b = a, { typing = false, keep = true } = {}) => {
    const h = hist.current;
    if (keep && next !== text.current) {
      const now = Date.now();
      if (!typing || now - h.at > 700 || !h.past.length) h.past = [...h.past, { t: text.current, s: sel() }].slice(-200);
      h.at = typing ? now : 0; h.next = [];
    }
    const changed = next !== text.current;
    text.current = next; paint(root.current, next); caret(a, b);
    root.current.querySelector('.ln.on')?.scrollIntoView({ block: 'nearest' });
    root.current.classList.toggle('void', !next);
    if (changed) cb.current.onChange(next);
  };
  const travel = (from, to) => { const h = hist.current; const e = h[from].pop(); if (!e) return; h[to].push({ t: text.current, s: sel() }); h.at = 0; apply(e.t, e.s[0], e.s[1], { keep: false }); };
  const undo = () => travel('past', 'next'); const redo = () => travel('next', 'past');

  // Autre note : l'historique repart de zéro. Même note changée ailleurs (IA) : on garde « Annuler ».
  useLayoutEffect(() => { hist.current = { past: [], next: [], at: 0 }; text.current = value; paint(root.current, value); root.current.classList.toggle('void', !value); root.current.scrollTop = 0; }, [id]);
  useLayoutEffect(() => {
    if (value === text.current) return;
    hist.current.past.push({ t: text.current, s: [0, 0] }); text.current = value; paint(root.current, value); root.current.classList.toggle('void', !value);
  }, [value]);

  useEffect(() => {
    const el = root.current;
    const before = (e) => {
      if (composing.current || e.inputType === 'insertCompositionText') return;
      e.preventDefault();
      if (e.inputType === 'historyUndo') return undo();
      if (e.inputType === 'historyRedo') return redo();
      let [a, b] = sel(); const t = text.current;
      if (e.inputType.startsWith('delete')) {
        if (a === b) {
          const r = e.getTargetRanges()[0];
          const x = r ? offsetOf(el, r.startContainer, r.startOffset) : a; const y = r ? offsetOf(el, r.endContainer, r.endOffset) : b;
          if (x !== y) { a = Math.min(x, y); b = Math.max(x, y); }
          else if (/Forward/.test(e.inputType)) b = Math.min(t.length, b + 1); else a = Math.max(0, a - 1);
        }
        return apply(t.slice(0, a) + t.slice(b), a, a, { typing: true });
      }
      if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { const r = e.inputType === 'insertParagraph' ? enterKey(t, a, b) : { text: t.slice(0, a) + '\n' + t.slice(b), pos: a + 1 }; return apply(r.text, r.pos); }
      if (e.inputType.startsWith('format')) return undefined;
      if (e.inputType === 'insertReplacementText') { const r = e.getTargetRanges()[0]; if (r) { a = offsetOf(el, r.startContainer, r.startOffset); b = offsetOf(el, r.endContainer, r.endOffset); } }
      const ins = (e.data ?? e.dataTransfer?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
      if (ins || a !== b) apply(t.slice(0, a) + ins + t.slice(b), a + ins.length, a + ins.length, { typing: ins.length === 1 });
      return undefined;
    };
    const start = () => { composing.current = true; };
    // Accents par touche morte, clavier tactile : le navigateur écrit lui-même, puis on relit
    const end = () => { composing.current = false; const [a] = sel(); apply(read(el), a); };
    const clip = (e) => { const [a, b] = sel(); if (a === b) return; e.preventDefault(); e.clipboardData.setData('text/plain', text.current.slice(a, b)); if (e.type === 'cut') apply(text.current.slice(0, a) + text.current.slice(b), a); };
    el.addEventListener('beforeinput', before); el.addEventListener('compositionstart', start); el.addEventListener('compositionend', end);
    el.addEventListener('copy', clip); el.addEventListener('cut', clip);
    document.addEventListener('selectionchange', mark);
    return () => {
      el.removeEventListener('beforeinput', before); el.removeEventListener('compositionstart', start); el.removeEventListener('compositionend', end);
      el.removeEventListener('copy', clip); el.removeEventListener('cut', clip); document.removeEventListener('selectionchange', mark);
    };
  }, []);

  const wrap = (m) => { const [a, b] = sel(); const r = wrapSel(text.current, a, b, m); apply(r.text, r.a, r.b); };
  const prefix = (m) => { const [a, b] = sel(); const r = setPrefix(text.current, a, b, m); apply(r.text, r.pos); };
  const link = () => { const [a, b] = sel(); const s = text.current.slice(a, b) || 'Titre de la note'; apply(`${text.current.slice(0, a)}[[${s}]]${text.current.slice(b)}`, a + 2, a + 2 + s.length); };
  const key = (e) => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
      const [a] = sel(); const s = text.current.lastIndexOf('\n', a - 1) + 1;
      if (!/^\s*([-*•]|\d{1,3}[.)]) /.test(text.current.slice(s))) return; // hors d'une liste, Tab change de champ
      e.preventDefault();
      if (!e.shiftKey) apply(text.current.slice(0, s) + '  ' + text.current.slice(s), a + 2);
      else if (text.current.startsWith('  ', s)) apply(text.current.slice(0, s) + text.current.slice(s + 2), Math.max(s, a - 2));
      return;
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    const f = k === 'b' ? () => wrap('**') : k === 'i' ? () => wrap('*') : k === 'z' ? (e.shiftKey ? redo : undo) : k === 'y' ? redo : null;
    if (f) { e.preventDefault(); e.stopPropagation(); f(); }
  };
  const down = (e) => {
    const box = e.target.closest?.('.box'); const wl = e.target.closest?.('.wikilink');
    if (box) { e.preventDefault(); const s = sel(); apply(toggleBox(text.current, [...root.current.children].indexOf(box.closest('.ln'))), s[0], s[1]); }
    else if (wl && (e.ctrlKey || !wl.closest('.ln.on'))) { e.preventDefault(); cb.current.onLink(wl.textContent); }
  };
  const tool = (title, I, f) => <button type="button" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={() => { root.current.focus(); f(); }}><I size={15} /></button>;
  return (
    <div className="note-rich">
      <div className="note-tools">
        {tool('Titre', Heading, () => prefix('## '))}{tool('Gras (Ctrl+B)', Bold, () => wrap('**'))}{tool('Italique (Ctrl+I)', Italic, () => wrap('*'))}<i />
        {tool('Liste', List, () => prefix('- '))}{tool('Cases à cocher', ListChecks, () => prefix('- [ ] '))}{tool('Citation', Quote, () => prefix('> '))}{tool('Lien vers une autre note', Link2, link)}<i />
        {tool('Annuler (Ctrl+Z)', Undo2, undo)}{tool('Rétablir (Ctrl+Y)', Redo2, redo)}
      </div>
      <div ref={root} className="note-text" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Texte de la note" spellCheck
        data-ph={placeholder} onKeyDown={key} onMouseDown={down} onFocus={() => setTimeout(mark)} onBlur={() => setTimeout(mark)} />
    </div>
  );
}
