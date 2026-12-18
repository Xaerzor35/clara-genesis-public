import { useRef, useState } from 'react';
import { ScanSearch, RefreshCw, Loader2, ExternalLink, FolderOpen } from 'lucide-react';
import { bridge } from '../bridge.js';
import { fmtBytes } from '../ai.js';
import { indexFiles, findFiles } from '../fileFinder.js';

/** Recherche de fichiers en langage naturel (« le devis de la cuisine de l'an dernier »), dans les dossiers autorisés. */
export default function FileSearch({ data, settings }) {
  const index = data.fileIndex || [];
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [prog, setProg] = useState(null);
  const ctrl = useRef(null);
  const roots = settings.fileRoots || [];

  const reindex = async () => {
    ctrl.current = new AbortController();
    setProg({ i: 0, n: 0 });
    try {
      const r = await indexFiles(index, (i, n) => setProg({ i, n }), ctrl.current.signal);
      data.setFileIndex(r.index);
      setProg({ done: true, text: `${r.scanned} fichier(s) dans l’index${r.added ? `, ${r.added} nouveau(x)` : ''}${r.truncated ? ' (limité à 5 000)' : ''}.` });
    } catch (e) { setProg({ done: true, text: e.message }); }
  };
  const search = () => { if (q.trim()) setRes(findFiles(q.trim(), index, 10)); };
  const open = async (p, reveal) => { const r = await bridge.fsearch.open(p, reveal); if (!r.ok) alert(r.error); };

  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <div className="card-head"><ScanSearch size={18} className="ic" /><h3>Retrouver un fichier par sa description</h3>
        <button className="pill" style={{ marginLeft: 'auto' }} onClick={reindex} disabled={!roots.length || (prog && !prog.done)}>{prog && !prog.done ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} {index.length ? 'Mettre à jour l’index' : 'Indexer'}</button></div>
      {!roots.length ? <p className="muted">Choisissez d’abord les dossiers autorisés (Intégrations › Fichiers). CLARA ne lit que ceux-là, sur ce PC.</p> : (
        <>
          <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>Dossiers : {roots.join(' · ')} · {index.length} fichier(s) indexé(s).</p>
          {prog && !prog.done && <p className="muted"><Loader2 size={13} className="spin" /> Lecture {prog.i}/{prog.n || '…'} <button className="pill" onClick={() => ctrl.current?.abort()}>Arrêter</button></p>}
          {prog?.done && <p className="muted">{prog.text}</p>}
          <div className="form-row">
            <input className="field" placeholder="Ex. le devis de la cuisine, le PDF sur la mutuelle, mes photos du mariage…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} disabled={!index.length} />
            <button className="btn" onClick={search} disabled={!q.trim() || !index.length}><ScanSearch size={15} /> Chercher</button>
          </div>
          {res && (
            <div className="list" style={{ marginTop: 8 }}>
              {res.map((f) => (
                <div key={f.path} className="item">
                  <span className="txt"><b>{f.name}</b><br /><small className="muted">{f.dir || '.'} · {fmtBytes(f.size)} · {new Date(f.mtime).toLocaleDateString('fr-FR')}</small></span>
                  <button className="pill" onClick={() => open(f.path)}><ExternalLink size={12} /> Ouvrir</button>
                  <button className="muted" title="Afficher dans le dossier" onClick={() => open(f.path, true)}><FolderOpen size={14} /></button>
                </div>
              ))}
              {!res.length && <p className="muted">Rien trouvé. Essayez d’autres mots, ou mettez l’index à jour.</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
