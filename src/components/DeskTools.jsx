import { useEffect, useState } from 'react';
import { ClipboardList, Pin, PinOff, Trash2, Copy, Languages, AlignLeft, NotebookPen, LayoutDashboard, Play, Camera, Loader2, X, Plus } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { Switch } from './ui.jsx';

const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Historique du presse-papiers (éteint par défaut) : recherche, épingles, traduire / résumer / noter. */
export function ClipHistory({ settings, setSettings, data, onAsk }) {
  const [list, setList] = useState([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [copied, setCopied] = useState(null);
  const on = settings.clipHistory === true;
  useEffect(() => { const load = () => bridge.clips.list().then(setList); load(); return bridge.clips.onChanged(load); }, []);
  const found = list.filter((c) => !q.trim() || plain(c.text).includes(plain(q.trim()))).sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.at - a.at);
  const copy = async (c) => { if (await bridge.clips.copy(c.id)) { setCopied(c.id); setTimeout(() => setCopied(null), 1200); } };
  const note = (c) => { data.setNotes((l) => [{ id: uid(), title: c.text.trim().split('\n')[0].slice(0, 60), body: c.text, tags: [], pinned: false, created: Date.now(), updated: Date.now() }, ...(l || [])]); data.log('Note créée depuis le presse-papiers'); };
  return (
    <section className="card clips" style={{ marginBottom: 16 }}>
      <div className="card-head"><ClipboardList size={18} className="ic" /><h3>Historique du presse-papiers</h3><div style={{ marginLeft: 'auto' }}><Switch label="Historique du presse-papiers" on={on} onChange={(v) => setSettings((s) => ({ ...s, clipHistory: v }))} /></div></div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>Textes copiés seulement, chiffrés sur ce PC, gardés 7 jours, jamais synchronisés. Ce qui ressemble à un mot de passe, un jeton, un code, une carte bancaire ou un IBAN n’est pas gardé ; cette détection peut se tromper.</p>
      {(on || list.length > 0) && <>
        <div className="form-row">
          <input className="field" placeholder="Chercher dans ce que j’ai copié…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn ghost" disabled={!list.length} onClick={async () => window.confirm('Effacer l’historique ? Les textes épinglés sont gardés.') && setList(await bridge.clips.clear())}><Trash2 size={15} /> Effacer</button>
        </div>
        <div className="list clip-list">
          {found.slice(0, 60).map((c) => (
            <div key={c.id} className="item" style={{ alignItems: 'flex-start' }}>
              <button className={'txt clip-text' + (open === c.id ? ' open' : '')} onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? c.text : c.text.slice(0, 220)}</button>
              <small className="muted" style={{ whiteSpace: 'nowrap' }}>{copied === c.id ? 'Copié' : new Date(c.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small>
              <button className="icon-btn" title="Copier" onClick={() => copy(c)}><Copy size={14} /></button>
              <button className="icon-btn" title={c.pin ? 'Détacher' : 'Épingler'} onClick={async () => setList(await bridge.clips.pin(c.id))}>{c.pin ? <PinOff size={14} /> : <Pin size={14} />}</button>
              <button className="icon-btn" title="Traduire" onClick={() => onAsk(`Traduis ce texte en français (ou en anglais s’il est déjà en français) :\n\n${c.text}`)}><Languages size={14} /></button>
              <button className="icon-btn" title="Résumer" onClick={() => onAsk(`Résume ce texte en quelques points :\n\n${c.text}`)}><AlignLeft size={14} /></button>
              <button className="icon-btn" title="En faire une note" onClick={() => note(c)}><NotebookPen size={14} /></button>
              <button className="icon-btn" title="Retirer" onClick={async () => setList(await bridge.clips.remove(c.id))}><X size={14} /></button>
            </div>
          ))}
          {!found.length && <p className="muted">{q ? 'Rien trouvé.' : 'Copiez un texte : il apparaîtra ici.'}</p>}
        </div>
      </>}
    </section>
  );
}

/** Espaces de travail : programmes ouverts et place des fenêtres, mémorisés puis rouverts d'un clic ou à la voix. */
export function Workspaces({ data }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const spaces = data.workspaces || [];
  const reload = data.reloadWorkspaces;
  const capture = async (w) => {
    if (w && !window.confirm(`Remplacer les programmes de « ${w.name} » par ceux ouverts maintenant ?`)) return;
    setBusy(w?.id || 'new'); setMsg('');
    const r = await bridge.ws.capture(name, w?.id);
    setBusy('');
    if (!r.ok) { setMsg(r.error); return; }
    setName(''); reload(); setMsg('Espace enregistré.');
  };
  const launch = async (w) => {
    setBusy(w.id); setMsg('');
    const r = await bridge.ws.open(w.id);
    setBusy('');
    setMsg(r.ok ? `« ${r.name} » : ${r.placed}/${r.total} programme(s) en place.${r.missing.length ? ` Introuvable(s) : ${r.missing.join(', ')}.` : ''}` : r.error);
  };
  const update = async (id, patch) => { await bridge.ws.update(id, patch); reload(); };
  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <div className="card-head"><LayoutDashboard size={18} className="ic" /><h3>Espaces de travail</h3></div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>Ouvrez et placez vos programmes, puis enregistrez l’espace. Ensuite, dites « ouvre mon espace Travail ». Les documents ouverts, l’Explorateur, les terminaux et les applications du Microsoft Store ne sont pas mémorisés.</p>
      <div className="form-row">
        <input className="field" placeholder="Nom de l’espace (ex. Travail)" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" onClick={() => capture()} disabled={!name.trim() || !!busy}>{busy === 'new' ? <Loader2 size={15} className="spin" /> : <Plus size={15} />} Enregistrer les fenêtres ouvertes</button>
      </div>
      {msg && <p className="muted" role="status">{msg}</p>}
      <div className="list">
        {spaces.map((w) => (
          <div key={w.id} className="item" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <span className="txt" style={{ flex: '1 1 260px' }}><b>{w.name}</b><br />
              {w.apps.map((a) => <span key={a.exe} className="pill" title={a.exe} style={{ margin: '4px 4px 0 0' }}>{a.name} <button title={`Retirer ${a.name}`} onClick={() => update(w.id, { removeApp: a.exe })}><X size={10} /></button></span>)}</span>
            <input className="field" style={{ flex: '1 1 220px' }} placeholder="Sites à ouvrir (séparés par un espace)" aria-label={`Sites de ${w.name}`} defaultValue={(w.urls || []).join(' ')} onBlur={(e) => update(w.id, { urls: e.target.value })} />
            <input className="field small" type="number" min="0" max="100" style={{ width: 90 }} placeholder="Son %" aria-label={`Volume de ${w.name}`} defaultValue={w.volume ?? ''} onBlur={(e) => update(w.id, { volume: e.target.value })} />
            <button className="btn" onClick={() => launch(w)} disabled={!!busy}>{busy === w.id ? <Loader2 size={15} className="spin" /> : <Play size={15} />} Ouvrir</button>
            <button className="icon-btn" title="Refaire avec les fenêtres actuelles" onClick={() => capture(w)} disabled={!!busy}><Camera size={14} /></button>
            <button className="icon-btn" title="Supprimer cet espace" onClick={async () => { if (window.confirm(`Supprimer l’espace « ${w.name} » ? Vos programmes ne sont pas touchés.`)) { await bridge.ws.remove(w.id); reload(); } }}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
    </section>
  );
}
