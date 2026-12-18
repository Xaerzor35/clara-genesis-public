import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ScanSearch, Trash2, Album, Undo2, Loader2, Square, MapPin } from 'lucide-react';
import { bridge, usePersistent } from '../bridge.js';
import { Tabs } from './ui.jsx';
import { duplicates, blurry, albums, metaDiff, remap, BLUR_LIMIT } from '../photoSort.js';

const file = (p) => p.split(/[\\/]/).pop();

function Thumb({ p, on, onClick, label }) {
  const [src, setSrc] = useState(null);
  useEffect(() => { let live = true; bridge.photos.thumb(p.path, 200).then((x) => live && setSrc(x || 'none')); return () => { live = false; }; }, [p.path]);
  return (
    <button className={'photo' + (on ? ' picked' : '')} onClick={onClick} aria-pressed={on} title={p.path} onContextMenu={(e) => { e.preventDefault(); bridge.open(p.path); }}>
      {src && src !== 'none' ? <img src={src} alt={file(p.path)} loading="lazy" /> : <Loader2 size={18} className="spin" />}
      <small>{label || file(p.path)}</small>
    </button>
  );
}

/** Rangement : doublons et photos floues (Corbeille, après confirmation), albums par date et lieu (déplacement annulable). */
export default function PhotoSort({ dirs, setIndex }) {
  const [meta, setMeta] = usePersistent('photoMeta', { items: [], places: [] });
  const items = useMemo(() => (meta?.items || []).filter((m) => dirs.some((d) => m.path.toLowerCase().startsWith(d.toLowerCase()))), [meta, dirs]);
  const places = meta?.places || [];
  const [job, setJob] = useState(null);
  const [tab, setTab] = useState('dup');
  const [picked, setPicked] = useState(() => new Set());
  const [limit, setLimit] = useState(BLUR_LIMIT);
  const [shown, setShown] = useState(20);
  const [last, setLast] = useState(null);
  const [msg, setMsg] = useState('');
  const stop = useRef(false);
  useEffect(() => { bridge.photos.lastAlbum().then(setLast); }, []);
  const dups = useMemo(() => duplicates(items), [items]);
  const blur = useMemo(() => blurry(items, limit), [items, limit]);
  const alb = useMemo(() => albums(items, places), [items, places]);

  const analyze = async () => {
    stop.current = false; setMsg('');
    const files = [...new Map((await Promise.all(dirs.map((d) => bridge.photos.list(d)))).flat().map((f) => [f.path, f])).values()];
    const { keep, todo } = metaDiff(files, meta?.items || []);
    let cur = keep; setJob({ done: 0, total: todo.length });
    for (let i = 0; i < todo.length && !stop.current; i += 20) {
      cur = [...cur, ...(await bridge.photos.analyze(todo.slice(i, i + 20)))];
      setJob({ done: Math.min(i + 20, todo.length), total: todo.length });
      if (i % 400 === 0) { const snap = cur; setMeta((x) => ({ ...x, items: snap })); }
    }
    setMeta((x) => ({ ...x, items: cur }));
    setJob(null); setMsg(`${cur.length} photo(s) analysée(s).`);
  };
  const toggle = (p) => setPicked((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n; });
  const forget = (paths) => { const gone = new Set(paths); setMeta((x) => ({ ...x, items: (x?.items || []).filter((m) => !gone.has(m.path)) })); setIndex((x) => ({ ...x, items: (x?.items || []).filter((m) => !gone.has(m.path)) })); };
  const trash = async () => {
    const r = await bridge.photos.trash([...picked]);
    if (r.cancelled) return;
    forget(r.trashed); setPicked(new Set()); setMsg(`${r.trashed.length} photo(s) mise(s) à la Corbeille.`);
  };
  const moved = (m) => { setMeta((x) => ({ ...x, items: remap(x?.items, m) })); setIndex((x) => ({ ...x, items: remap(x?.items, m) })); bridge.photos.lastAlbum().then(setLast); };
  const store = async (a) => {
    const root = dirs.filter((d) => a.items[0].path.toLowerCase().startsWith(d.toLowerCase())).sort((x, y) => y.length - x.length)[0];
    const r = await bridge.photos.album(root, a.name, a.items.map((p) => p.path));
    if (r.moved?.length) { moved(r.moved); setMsg(`${r.moved.length} photo(s) rangée(s) dans « ${a.name} ».`); } else if (!r.cancelled) setMsg(r.error || 'Ces photos sont déjà rangées.');
  };
  const undo = async () => { const r = await bridge.photos.undoAlbum(); moved(r.back); setMsg(`${r.back.length} photo(s) remise(s) à leur place${r.left ? `, ${r.left} impossible(s)` : ''}.`); };
  const rename = (a, name) => setMeta((x) => ({ ...x, places: [...(x?.places || []).filter((p) => p.name !== a.place), { name: name.trim().slice(0, 60), lat: a.pos.lat, lon: a.pos.lon }] }));
  const switchTab = (t) => { setTab(t); setPicked(new Set()); setShown(20); };

  return (
    <section className="card">
      <div className="card-head"><ScanSearch size={18} className="ic" /><h3>Ranger mes photos</h3>
        <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={analyze} disabled={!!job || !dirs.length}>{job ? <Loader2 size={15} className="spin" /> : <ScanSearch size={15} />} {job ? `Analyse ${job.done}/${job.total}` : 'Analyser'}</button>
        {job && <button className="btn ghost" onClick={() => { stop.current = true; }}><Square size={13} /> Arrêter</button>}</div>
      {!dirs.length && <p className="muted">Ajoutez d’abord un dossier ci-dessus.</p>}
      {dirs.length > 0 && !items.length && !job && <p className="muted">CLARA cherche les doublons et les photos floues, puis regroupe le reste en albums par date et lieu. Rien n’est supprimé ni déplacé sans votre accord.</p>}
      {msg && <p className="muted" role="status">{msg}</p>}
      {last && <button className="pill" onClick={undo}><Undo2 size={12} /> Annuler le dernier rangement (« {last.name} », {last.count} photos)</button>}
      {items.length > 0 && <>
        <Tabs value={tab} onChange={switchTab} tabs={[{ id: 'dup', label: 'Doublons', icon: Copy, count: dups.length || undefined }, { id: 'blur', label: 'Photos floues', icon: ScanSearch, count: blur.length || undefined }, { id: 'albums', label: 'Albums', icon: Album, count: alb.length || undefined }]} />
        {tab !== 'albums' && <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
          {tab === 'dup' && dups.length > 0 && <button className="pill" onClick={() => setPicked(new Set(dups.flatMap((g) => g.slice(1).map((p) => p.path))))}>Tout sélectionner sauf la meilleure</button>}
          {tab === 'blur' && <label className="muted" style={{ fontSize: 12.5 }}>Sévérité <input type="range" min="15" max="250" value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Sévérité du tri des photos floues" /></label>}
          {picked.size > 0 && <button className="pill" onClick={() => setPicked(new Set())}>Ne rien sélectionner</button>}
          <button className="btn" onClick={trash} disabled={!picked.size}><Trash2 size={15} /> Mettre {picked.size || ''} à la Corbeille</button>
          <small className="muted">Clic : sélectionner · clic droit : ouvrir en grand.</small>
        </div>}
        {tab === 'dup' && (dups.length ? dups.slice(0, shown).map((g) => <div key={g[0].path} className="photo-grid" style={{ marginBottom: 14 }}>{g.map((p, i) => <Thumb key={p.path} p={p} on={picked.has(p.path)} onClick={() => toggle(p.path)} label={i ? undefined : '★ À garder'} />)}</div>) : <p className="muted">Aucun doublon.</p>)}
        {tab === 'blur' && (blur.length ? <><p className="muted" style={{ fontSize: 12.5 }}>Estimation : un flou voulu ou une photo de nuit peut apparaître ici.</p><div className="photo-grid">{blur.slice(0, shown * 2).map((p) => <Thumb key={p.path} p={p} on={picked.has(p.path)} onClick={() => toggle(p.path)} />)}</div></> : <p className="muted">Aucune photo floue.</p>)}
        {tab === 'albums' && (alb.length ? <div className="list">{alb.slice(0, shown).map((a) => (
          <div key={a.id} className="item"><Album size={16} /><span className="txt"><b>{a.name}</b><br /><small className="muted">{a.items.length} photos</small></span>
            {a.pos && <label className="muted" style={{ fontSize: 12 }}><MapPin size={12} /> <input className="field small" style={{ width: 160 }} defaultValue={a.place} placeholder="Nommer ce lieu" aria-label={`Lieu de ${a.name}`} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== a.place && rename(a, e.target.value)} /></label>}
            <button className="pill" onClick={() => store(a)}>Ranger dans un dossier</button></div>))}</div> : <p className="muted">Pas d’album : il faut au moins 5 photos proches dans le temps, avec leur date de prise de vue.</p>)}
        {(tab === 'dup' ? dups.length > shown : tab === 'blur' ? blur.length > shown * 2 : alb.length > shown) && <button className="btn ghost" onClick={() => setShown((n) => n + 20)}>Afficher la suite</button>}
      </>}
    </section>
  );
}
