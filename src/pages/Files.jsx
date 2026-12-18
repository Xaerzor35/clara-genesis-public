import { useEffect, useRef, useState } from 'react';
import {
  Folder, FolderOpen, FileText, File, ArrowUp, ExternalLink, Sparkles, BookPlus, Search, Home, Monitor, Download, Image, Music, Video, HardDrive, Loader2,
} from 'lucide-react';
import { bridge } from '../bridge.js';
import { fmtBytes } from '../ai.js';
import { PageTitle } from '../components/ui.jsx';
import { loadAttachment } from '../attachments.js';
import FileSearch from '../components/FileSearch.jsx';

const PLACE_ICONS = { home: Home, desktop: Monitor, documents: FileText, downloads: Download, pictures: Image, music: Music, videos: Video };

export default function Files({ onAnalyze, onIndex, data, settings }) {
  const [places, setPlaces] = useState([]);
  const [dir, setDir] = useState(null);
  const [res, setRes] = useState(null);
  const [filter, setFilter] = useState('');
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    bridge.fs.places().then((p) => { setPlaces(p); if (p[0]) setDir((p.find((x) => x.id === 'documents') || p[0]).path); });
  }, []);
  useEffect(() => {
    if (!dir) return;
    setSel(null); setFilter('');
    bridge.fs.list(dir).then(setRes);
  }, [dir]);

  const entries = (res?.entries || []).filter((e) => e.name.toLowerCase().includes(filter.toLowerCase()));
  // Clavier : une seule ligne dans l'ordre de Tab, flèches pour se déplacer, Entrée pour ouvrir, Retour arrière pour remonter
  const current = (entries.find((e) => e.path === sel?.path) || entries[0])?.path;
  const list = useRef(null);
  const byKey = useRef(false);
  useEffect(() => {
    if (!byKey.current) return;
    byKey.current = false;
    (list.current?.querySelector('.frow') || list.current)?.focus();
  }, [res]);
  const openEntry = (e) => (e.isDir ? setDir(e.path) : bridge.open(e.path));
  const rowKey = (e) => (ev) => {
    if (ev.target !== ev.currentTarget) return;
    const row = ev.currentTarget;
    const to = { ArrowDown: row.nextElementSibling, ArrowUp: row.previousElementSibling, Home: row.parentElement.querySelector('.frow'), End: [...row.parentElement.querySelectorAll('.frow')].at(-1) };
    if (ev.key in to) { ev.preventDefault(); if (to[ev.key]?.matches('.frow')) to[ev.key].focus(); }
    else if (ev.key === 'Enter') { ev.preventDefault(); byKey.current = e.isDir; openEntry(e); }
  };
  const listKey = (ev) => { if (ev.key === 'Backspace' && res?.parent) { ev.preventDefault(); byKey.current = true; setDir(res.parent); } };
  const crumbs = dir ? dir.split(/[\\/]/).filter(Boolean) : [];

  const read = async (f) => {
    const r = await bridge.fs.read(f.path);
    if (!r.ok) { alert(r.error); return null; }
    return r;
  };

  const analyze = async (f) => {
    try { onAnalyze([await loadAttachment(f.path)]); } catch (e) { alert(e.message); }
  };
  const index = async (f) => {
    if (f.image) { alert('Les images ne peuvent pas être indexées. Utilisez « Analyser avec CLARA ».'); return; }
    const r = await read(f);
    if (!r) return;
    setBusy(f.path);
    try { await onIndex(r.name, r.text, f.path); alert(`« ${r.name} » a été ajouté à vos Connaissances.`); }
    catch (e) { alert('Indexation impossible : ' + e.message); }
    setBusy(null);
  };

  if (!bridge.isDesktop) {
    return <div className="page"><PageTitle icon={Folder} title="Fichiers" sub="Disponible dans l'application Windows." /></div>;
  }

  return (
    <div className="page">
      <PageTitle icon={Folder} title="Fichiers" sub="Parcourez vos dossiers et faites analyser vos documents par CLARA — sans rien envoyer en ligne.">
        <button className="btn ghost" onClick={async () => { const d = await bridge.fs.pickFolder(); if (d) setDir(d); }}><FolderOpen size={16} /> Ouvrir un dossier</button>
      </PageTitle>
      {data && <FileSearch data={data} settings={settings} />}
      <div className="files">
        <div className="card places">
          {places.map((p) => {
            const I = PLACE_ICONS[p.id] || HardDrive;
            return <button key={p.id} className={dir === p.path ? 'active' : ''} onClick={() => setDir(p.path)}><I size={16} />{p.label}</button>;
          })}
          <button onClick={() => setDir('C:\\')}><HardDrive size={16} />Disque C:</button>
        </div>

        <div className="card" style={{ padding: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div className="files-bar">
            <button className="icon-btn" disabled={!res?.parent} onClick={() => setDir(res.parent)} title="Dossier parent"><ArrowUp size={16} /></button>
            <div className="crumbs">
              {crumbs.map((c, i) => (
                <button key={i} onClick={() => setDir(crumbs.slice(0, i + 1).join('\\') + (i === 0 ? '\\' : ''))}>{c}</button>
              ))}
            </div>
            <div className="search-in"><Search size={14} /><input placeholder="Filtrer…" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
          </div>
          <div className="file-list" ref={list} tabIndex={-1} onKeyDown={listKey}>
            {res && !res.ok && <p className="error" style={{ padding: 16 }}>{res.error}</p>}
            {entries.map((e) => (
              <div key={e.path} className={'frow' + (sel?.path === e.path ? ' sel' : '')}
                role="button" tabIndex={e.path === current ? 0 : -1} aria-label={`${e.name}${e.isDir ? ', dossier' : ''}`} onFocus={() => setSel(e)} onKeyDown={rowKey(e)}
                onClick={() => setSel(e)} onDoubleClick={() => openEntry(e)}>
                {e.isDir ? <Folder size={17} color="#FF8A00" /> : e.text ? <FileText size={17} color="#e6e6e6" /> : <File size={17} color="#6b7380" />}
                <span className="fname">{e.name}</span>
                <span className="muted fsz">{e.isDir ? '' : fmtBytes(e.size)}</span>
                <span className="muted fdate">{new Date(e.mtime).toLocaleDateString('fr-FR')}</span>
                {!e.isDir && (
                  <span className="factions">
                    {e.text && <button title="Analyser avec CLARA" onClick={(ev) => { ev.stopPropagation(); analyze(e); }}><Sparkles size={15} /></button>}
                    {e.text && !e.image && <button title="Ajouter aux Connaissances" onClick={(ev) => { ev.stopPropagation(); index(e); }}>
                      {busy === e.path ? <Loader2 size={15} className="spin" /> : <BookPlus size={15} />}</button>}
                    <button title="Afficher dans l'Explorateur" onClick={(ev) => { ev.stopPropagation(); bridge.fs.reveal(e.path); }}><ExternalLink size={15} /></button>
                  </span>
                )}
              </div>
            ))}
            {res?.ok && !entries.length && <p className="muted" style={{ padding: 16 }}>Dossier vide.</p>}
          </div>
          <div className="files-foot muted">
            {sel ? <>{sel.name} · {sel.isDir ? 'Dossier' : fmtBytes(sel.size)} {sel.text ? '· analysable par CLARA' : ''}</> : `${entries.length} élément(s) · double-clic ou Entrée pour ouvrir`}
          </div>
        </div>
      </div>
    </div>
  );
}
