import { useEffect, useRef, useState } from 'react';
import { Images, FolderPlus, Search, Loader2, Square, X, FolderOpen, RefreshCw } from 'lucide-react';
import { bridge, usePersistent } from '../bridge.js';
import { PageTitle } from '../components/ui.jsx';
import PhotoSort from '../components/PhotoSort.jsx';
import { CLIP_SIZE_MB, clipDownloaded, loadClip, embedImage, embedText, setClipProgress, rankPhotos, photosToIndex, prunePhotos, clipQuery } from '../photos.js';

const EXAMPLES = ['plage au coucher de soleil', 'chien dans la neige', 'gâteau d’anniversaire', 'ticket de caisse', 'capture d’écran', 'montagne'];

/** Photos retrouvables par description : index local (CLIP) des dossiers choisis, recherche en langage courant. */
export default function Photos() {
  const [index, setIndex] = usePersistent('photoIndex', { dirs: [], items: [] });
  const [job, setJob] = useState(null); // { done, total, dir } pendant l'indexation
  const [dl, setDl] = useState(null); // progression du téléchargement du modèle
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [thumbs, setThumbs] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const stop = useRef(false);
  const items = index?.items || [];
  const dirs = index?.dirs || [];

  useEffect(() => { setClipProgress(setDl); return () => setClipProgress(null); }, []);

  /** Charge le modèle ; le premier téléchargement demande l'accord (taille annoncée). */
  const ensureModel = async () => {
    if (!clipDownloaded() && !window.confirm(`Pour retrouver vos photos par description, CLARA doit télécharger un modèle d’analyse d’images (CLIP, environ ${CLIP_SIZE_MB} Mo, depuis Hugging Face).\nIl est installé une seule fois ; ensuite tout reste sur ce PC : vos photos ne sont jamais envoyées.\n\nTélécharger maintenant ?`)) return false;
    setDl(0);
    try { await loadClip(); return true; } catch (e) { setErr('Chargement du modèle impossible : ' + e.message); return false; } finally { setDl(null); }
  };

  const indexDirs = async (list) => {
    setErr('');
    if (!(await ensureModel())) return;
    stop.current = false;
    let cur = items;
    for (const dir of list) {
      const files = await bridge.photos.list(dir);
      cur = prunePhotos(cur, dir, files);
      const todo = photosToIndex(files, cur);
      const fresh = [];
      setJob({ done: 0, total: todo.length, dir });
      for (let i = 0; i < todo.length && !stop.current; i++) {
        const f = todo[i];
        try {
          const img = await bridge.photos.thumb(f.path, 224);
          if (img) fresh.push({ path: f.path, mtime: f.mtime, e: await embedImage(img) });
        } catch (e) { console.warn('Photo ignorée :', f.path, e.message); }
        if (fresh.length >= 25 || i === todo.length - 1 || stop.current) {
          const paths = new Set(fresh.map((x) => x.path));
          cur = [...cur.filter((x) => !paths.has(x.path)), ...fresh];
          fresh.length = 0;
          const snapshot = cur;
          setIndex((x) => ({ dirs: x?.dirs || [], items: snapshot }));
        }
        setJob({ done: i + 1, total: todo.length, dir });
      }
      setIndex((x) => ({ dirs: x?.dirs || [], items: cur }));
      if (stop.current) break;
    }
    setJob(null);
  };

  /* Ajout sans index de recherche : suffit pour « Ranger mes photos », aucun téléchargement. */
  const addDir = async () => {
    const dir = await bridge.fs.pickFolder();
    if (!dir) return;
    if (!dirs.includes(dir)) setIndex((x) => ({ ...(x || { items: [] }), dirs: [...(x?.dirs || []), dir] }));
    indexDirs([dir]);
  };
  const removeDir = (dir) => {
    if (!window.confirm(`Ne plus indexer « ${dir} » ? Les empreintes de ses photos sont retirées (les photos elles-mêmes ne sont pas touchées).`)) return;
    const low = dir.toLowerCase();
    setIndex((x) => ({ dirs: (x?.dirs || []).filter((d) => d !== dir), items: (x?.items || []).filter((it) => !it.path.toLowerCase().startsWith(low)) }));
    setResults(null);
  };

  const search = async (text = q) => {
    const t = text.trim();
    if (!t || !items.length) return;
    setQ(t); setErr(''); setBusy(true);
    try {
      if (!(await ensureModel())) return;
      const found = rankPhotos(items, await embedText(clipQuery(t)));
      setResults(found);
      for (const it of found) {
        if (thumbs[it.path]) continue;
        const img = await bridge.photos.thumb(it.path, 240);
        setThumbs((m) => ({ ...m, [it.path]: img || 'none' }));
      }
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="page">
      <PageTitle icon={Images} title="Photos" sub={`${items.length} photo(s) indexée(s) · recherche par description, 100 % locale`} />
      <section className="card">
        <div className="photo-search">
          <Search size={16} className="ic" />
          <input className="field" value={q} placeholder="Décrivez la photo : « plage au coucher de soleil », « chien dans la neige »…" aria-label="Description de la photo"
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} disabled={!items.length} />
          <button className="btn" onClick={() => search()} disabled={busy || !q.trim() || !items.length}>{busy ? <Loader2 size={15} className="spin" /> : <Search size={15} />} Chercher</button>
        </div>
        <div className="pchips" style={{ marginTop: 10 }}>
          {EXAMPLES.map((x) => <button key={x} className="pchip" onClick={() => search(x)} disabled={busy || !items.length}>{x}</button>)}
        </div>
        {dl != null && <p className="muted" role="status">Téléchargement du modèle d’images… {dl} %</p>}
        {err && <p className="muted" role="alert" style={{ color: 'var(--orange)' }}>{err}</p>}
      </section>

      <section className="card">
        <div className="card-head"><FolderOpen size={18} className="ic" /><h3>Dossiers indexés</h3></div>
        {dirs.length ? dirs.map((d) => (
          <div key={d} className="photo-dir">
            <span title={d}>{d}</span>
            <small className="muted">{items.filter((it) => it.path.toLowerCase().startsWith(d.toLowerCase())).length} photo(s)</small>
            <button className="icon-btn" title="Retirer ce dossier" onClick={() => removeDir(d)} disabled={!!job}><X size={14} /></button>
          </div>
        )) : <p className="muted">Choisissez un dossier (Images, photos du téléphone…) : CLARA analyse chaque photo sur ce PC pour pouvoir la retrouver ensuite par une simple description.</p>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
          <button className="btn" onClick={addDir} disabled={!!job}><FolderPlus size={15} /> Ajouter un dossier</button>
          {dirs.length > 0 && <button className="btn ghost" onClick={() => indexDirs(dirs)} disabled={!!job}><RefreshCw size={15} /> Mettre à jour l’index</button>}
          {job && <>
            <span className="muted" role="status">Analyse {job.done}/{job.total}…</span>
            <span className="mini-bar" style={{ width: 160 }}><i style={{ width: (job.total ? (job.done / job.total) * 100 : 100) + '%' }} /></span>
            <button className="btn ghost" onClick={() => { stop.current = true; }}><Square size={13} /> Arrêter</button>
          </>}
        </div>
      </section>

      <PhotoSort dirs={dirs} setIndex={setIndex} />

      {results && (
        <section className="card">
          <div className="card-head"><Images size={18} className="ic" /><h3>{results.length ? `${results.length} photo(s) pour « ${q} »` : `Aucune photo ne correspond à « ${q} »`}</h3></div>
          <div className="photo-grid">
            {results.map((r) => (
              <button key={r.path} className="photo" title={`${r.path}\nPertinence : ${Math.round(r.score * 100)}`} onClick={() => bridge.open(r.path)}
                onContextMenu={(e) => { e.preventDefault(); bridge.fs.reveal?.(r.path); }}>
                {thumbs[r.path] && thumbs[r.path] !== 'none' ? <img src={thumbs[r.path]} alt={r.path.split(/[\\/]/).pop()} loading="lazy" /> : <Loader2 size={18} className="spin" />}
                <small>{r.path.split(/[\\/]/).pop()}</small>
              </button>
            ))}
          </div>
          {results.length > 0 && <p className="muted" style={{ fontSize: 12 }}>Clic : ouvrir la photo · clic droit : la montrer dans l’Explorateur.</p>}
        </section>
      )}
    </div>
  );
}
