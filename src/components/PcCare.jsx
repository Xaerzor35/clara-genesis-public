import { useEffect, useMemo, useState } from 'react';
import { FolderInput, Loader2, Undo2, Copy, HardDrive, Search } from 'lucide-react';
import { bridge } from '../bridge.js';
import { fmtBytes } from '../ai.js';
import { Switch } from './ui.jsx';

/** Entretien : alerte disque, rangement du dossier Téléchargements (annulable) et doublons vers la Corbeille. */
export default function PcCare({ settings, setSettings }) {
  const [disk, setDisk] = useState(null);
  const [scan, setScan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [skip, setSkip] = useState({});
  const [last, setLast] = useState(null);
  const [msg, setMsg] = useState('');

  useEffect(() => { bridge.pc.disk().then(setDisk); bridge.pc.organizeLog().then(setLast); }, []);
  const analyse = async () => { setBusy(true); setMsg(''); setSkip({}); setScan(await bridge.pc.downloadsScan()); setBusy(false); };

  const groups = useMemo(() => {
    const g = {};
    for (const f of scan?.plan || []) (g[f.category] ||= []).push(f);
    return Object.entries(g).sort((a, b) => b[1].length - a[1].length);
  }, [scan]);
  const chosen = (scan?.plan || []).filter((f) => !skip[f.name]);
  const dupExtra = (scan?.duplicates || []).flatMap((g) => g.files.slice(1));
  const dupBytes = (scan?.duplicates || []).reduce((s, g) => s + g.size * (g.files.length - 1), 0);

  const organize = async () => {
    if (!window.confirm(`Ranger ${chosen.length} fichier(s) dans des sous-dossiers de Téléchargements (Documents, Images, Factures…) ?\nVous pourrez annuler ce rangement.`)) return;
    setBusy(true);
    const r = await bridge.pc.organize(chosen.map((f) => f.name));
    setMsg(`${r.moved} fichier(s) rangé(s).`);
    setLast(await bridge.pc.organizeLog());
    setScan(await bridge.pc.downloadsScan());
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    const r = await bridge.pc.undoOrganize();
    setMsg(`${r.back} fichier(s) remis à leur place.`);
    setLast(null);
    if (scan) setScan(await bridge.pc.downloadsScan());
    setBusy(false);
  };
  const trashDups = async () => {
    if (!window.confirm(`Mettre ${dupExtra.length} doublon(s) à la Corbeille (${fmtBytes(dupBytes)}) ?\nLa copie la plus ancienne de chaque fichier est gardée. Les doublons restent récupérables dans la Corbeille.`)) return;
    setBusy(true);
    const r = await bridge.pc.trash(dupExtra);
    setMsg(`${r.trashed} doublon(s) mis à la Corbeille.`);
    setScan(await bridge.pc.downloadsScan());
    setBusy(false);
  };

  const pct = disk ? Math.round((1 - disk.free / disk.size) * 100) : null;
  return (
    <section className="card pc-care">
      <div className="card-head"><HardDrive size={18} className="ic" /><h3>Entretien et rangement</h3></div>
      {disk && (
        <div className={'disk-line' + (disk.low ? ' low' : '')}>
          <span>Disque système : <b>{fmtBytes(disk.free)}</b> libres sur {fmtBytes(disk.size)}</span>
          <span className="mini-bar"><i style={{ width: pct + '%' }} /></span>
        </div>
      )}
      <div className="opt" style={{ borderBottom: 0 }}>
        <div><b>Me prévenir si le disque est presque plein</b><small>Notification (au plus une par jour) sous 10 Go ou 8 % libres.</small></div>
        <Switch label="Me prévenir si le disque est presque plein" on={settings.pcAlerts !== false} onChange={(v) => setSettings((s) => ({ ...s, pcAlerts: v }))} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn ghost" onClick={analyse} disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : <Search size={15} />} Analyser mes Téléchargements</button>
        {last && <button className="btn ghost" onClick={undo} disabled={busy} title={`Rangement du ${new Date(last.at).toLocaleString('fr-FR')}`}><Undo2 size={15} /> Annuler le dernier rangement ({last.count})</button>}
        {msg && <span className="muted" role="status" style={{ fontSize: 12.5 }}>{msg}</span>}
      </div>
      {scan && (
        <div className="care-results">
          <p className="muted" style={{ fontSize: 12.5 }}>{scan.count} fichier(s) dans {scan.dir} · {fmtBytes(scan.total)}. Les fichiers téléchargés depuis moins d’une heure ne sont pas touchés.</p>
          {groups.length > 0 ? (
            <>
              {groups.map(([cat, files]) => (
                <details key={cat} className="care-group">
                  <summary><FolderInput size={14} /> {cat} <span className="muted">({files.filter((f) => !skip[f.name]).length}/{files.length})</span></summary>
                  {files.map((f) => (
                    <label key={f.name} className="care-file"><input type="checkbox" checked={!skip[f.name]} onChange={(e) => setSkip({ ...skip, [f.name]: !e.target.checked })} />
                      <span>{f.name}</span><small className="muted">{fmtBytes(f.size)}</small></label>
                  ))}
                </details>
              ))}
              <button className="btn" onClick={organize} disabled={busy || !chosen.length}><FolderInput size={15} /> Ranger {chosen.length} fichier(s)</button>
            </>
          ) : <p className="muted">Rien à ranger.</p>}
          {scan.duplicates.length > 0 && (
            <div className="care-dups">
              <b><Copy size={14} /> {scan.duplicates.length} fichier(s) en double · {fmtBytes(dupBytes)} récupérables</b>
              {scan.duplicates.slice(0, 8).map((g) => <small key={g.files[0]} className="muted">{g.files.map((p) => p.split(/[\\/]/).pop()).join(' = ')}</small>)}
              <button className="btn ghost" onClick={trashDups} disabled={busy}>Mettre les doublons à la Corbeille</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
