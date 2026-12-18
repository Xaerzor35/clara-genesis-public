import { Fragment, useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { mdBlocks } from '../md.js';

/* --- Rendu Markdown minimal et sûr (pas de HTML injecté) --- */
function inline(text, live) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <b key={i}>{p.slice(2, -2)}</b>;
    // Réponse en cours d'écriture : chaque mot des dernières lignes arrive en orange, puis prend sa couleur (clé stable → seuls les nouveaux mots s'animent).
    if (live) return <Fragment key={i}>{p.split(/(\s+)/).map((w, k) => (w.trim() ? <span key={k} className="md-w">{w}</span> : w))}</Fragment>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

function Code({ lang, text }) {
  const [ok, setOk] = useState(false);
  const copy = () => navigator.clipboard.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }).catch(() => {});
  return (
    <div className="md-code">
      <div className="md-code-bar"><span>{lang || 'texte'}</span><button onClick={copy} title="Copier ce bloc">{ok ? <Check size={12} /> : <Copy size={12} />} {ok ? 'Copié' : 'Copier'}</button></div>
      <pre><code>{text}</code></pre>
    </div>
  );
}

/** Vrai pendant l'écriture et un instant après : les derniers mots finissent de prendre leur couleur. */
function useGlow(live) {
  const [on, setOn] = useState(!!live);
  useEffect(() => {
    if (live) { setOn(true); return undefined; }
    const t = setTimeout(() => setOn(false), 900);
    return () => clearTimeout(t);
  }, [live]);
  return live || on;
}

/** `live` : réponse en cours d'écriture. */
export function Markdown({ text, live }) {
  const glow = useGlow(live);
  const blocks = mdBlocks(text);
  return blocks.map((b, i) => {
    const l = glow && i >= blocks.length - 3;
    if (b.t === 'code') return <Code key={i} lang={b.lang} text={b.text} />;
    if (b.t === 'table') return (
      <div key={i} className="md-table"><table>
        <thead><tr>{b.head.map((c, k) => <th key={k} className={b.right[k] ? 'r' : ''}>{inline(c)}</th>)}</tr></thead>
        <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className={b.right[k] ? 'r' : ''}>{inline(c)}</td>)}</tr>)}</tbody>
      </table></div>
    );
    if (b.t === 'hr') return <span key={i} className="md-hr" />;
    if (b.t === 'li') return <span key={i} className="md-li" style={{ '--d': b.depth }}><i>{b.mark}</i><span>{inline(b.text, l)}</span></span>;
    return <Fragment key={i}>{b.t === 'h' ? <b className="md-h">{inline(b.text, l)}</b> : inline(b.text, l)}{b.eol && '\n'}</Fragment>;
  });
}
