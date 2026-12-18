import { useRef, useState } from 'react';
import { Languages, FileUp, Loader2, FileDown, Square } from 'lucide-react';
import { bridge } from '../bridge.js';
import { askOnce } from '../ai.js';
import { DOC_LANGS, splitMarkdown, translateDocSystem, cleanTranslation } from '../makers.js';
import { Markdown } from './Markdown.jsx';

/** Traduction de documents : Word / PDF / texte → document Word traduit, titres, listes et tableaux conservés. */
export default function DocTranslate({ settings }) {
  const [doc, setDoc] = useState(null);
  const [lang, setLang] = useState('en');
  const [prog, setProg] = useState(null);
  const [result, setResult] = useState('');
  const stop = useRef(false);

  const open = async () => {
    const r = await bridge.doc.markdown();
    if (!r) return;
    if (!r.ok) { alert(r.error); return; }
    setDoc(r); setResult(''); setProg(null);
  };
  const translate = async () => {
    const blocks = splitMarkdown(doc.md);
    stop.current = false; setResult('');
    const out = [];
    for (const [i, b] of blocks.entries()) {
      if (stop.current) break;
      setProg({ i: i + 1, n: blocks.length });
      try { out.push(cleanTranslation(await askOnce({ model: settings.model, system: translateDocSystem(lang), prompt: b, temperature: 0.2 }))); } catch (e) { alert(e.message); break; }
      setResult(out.join('\n\n'));
    }
    setProg((p) => (p ? { ...p, done: true } : p));
  };

  return (
    <section className="card">
      <div className="card-head"><Languages size={18} className="ic" /><h3>Traduire un document</h3>
        <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={open}><FileUp size={15} /> Choisir un document</button></div>
      <p className="muted" style={{ marginTop: 0 }}>Word, PDF ou texte. La traduction se fait sur ce PC, morceau par morceau ; titres, listes et tableaux sont gardés. Les mises en page complexes (colonnes, images) ne sont pas reprises.</p>
      {doc && (
        <>
          <div className="form-row">
            <b>{doc.name}</b> <small className="muted">{doc.md.length.toLocaleString('fr-FR')} caractères</small>
            <select className="field small" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Langue cible" style={{ marginLeft: 'auto' }}>
              {Object.entries(DOC_LANGS).map(([k, v]) => <option key={k} value={k}>vers le {v}</option>)}
            </select>
            {prog && !prog.done ? <button className="btn" onClick={() => { stop.current = true; }}><Square size={15} /> Arrêter</button>
              : <button className="btn" onClick={translate}><Languages size={15} /> Traduire</button>}
            {result && <button className="btn ghost" onClick={() => bridge.exportDoc(`${doc.name} (${DOC_LANGS[lang]})`, result, 'docx')}><FileDown size={15} /> Word</button>}
          </div>
          {prog && !prog.done && <p className="muted"><Loader2 size={13} className="spin" /> Partie {prog.i}/{prog.n}…</p>}
          {result && <div className="card" style={{ maxHeight: 420, overflow: 'auto', background: 'var(--surface)' }}><Markdown text={result} /></div>}
        </>
      )}
    </section>
  );
}
