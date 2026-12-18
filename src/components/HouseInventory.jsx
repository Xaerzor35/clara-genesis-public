import { useState } from 'react';
import { Package, Camera, Plus, Trash2, Download, FileText, Loader2, ShieldCheck } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { EMPTY_HOUSEHOLD, ITEM_PROMPT, parseItem, inventoryTotal, byRoom, warrantiesEnding, inventoryCsv } from '../household.js';
import { pickPhoto, thumb, askVision } from '../photoAsk.js';
import StatusCard from './StatusCard.jsx';

const EMPTY = { name: '', room: '', category: 'autre', brand: '', value: '', bought: '', warrantyUntil: '', serial: '', paperId: '', photo: '' };
const eur = (n) => `${Math.round(n || 0).toLocaleString('fr-FR')} €`;
const frDate = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('fr-FR') : '');

/** Inventaire de la maison : objets, valeur, facture (lien vers Papiers), garantie. Utile pour l'assurance. */
export default function HouseInventory({ data }) {
  const h = { ...EMPTY_HOUSEHOLD, ...data.household };
  const set = (fn) => data.setHousehold((x) => fn({ ...EMPTY_HOUSEHOLD, ...x }));
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const rooms = [...new Set(h.items.map((i) => i.room).filter(Boolean))];
  const ending = warrantiesEnding(h.items);
  const papers = data.papers || [];

  const fromPhoto = async () => {
    setErr('');
    try {
      const img = await pickPhoto();
      if (!img) return;
      setBusy('Analyse de la photo…');
      const small = await thumb(img);
      setF((x) => ({ ...x, photo: small }));
      const it = parseItem(await askVision(ITEM_PROMPT, img));
      if (it) setF((x) => ({ ...x, name: it.name, category: it.category, brand: it.brand, value: it.value ?? x.value }));
      else setErr('Objet non reconnu : complétez à la main.');
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const add = () => {
    if (!f.name.trim()) return;
    set((x) => ({ ...x, items: [...x.items, { ...f, id: uid(), name: f.name.trim(), value: f.value === '' ? null : Number(f.value), added: Date.now() }] }));
    data.log(`Inventaire : ${f.name.trim()}`);
    setF({ ...EMPTY, room: f.room });
  };
  const exportCsv = () => bridge.file.saveAs('Inventaire de la maison', '﻿' + inventoryCsv(h.items), { ext: 'csv', label: 'Tableur (CSV)' });
  const exportPdf = () => bridge.exportDoc('Inventaire de la maison', byRoom(h.items).map((g) => `## ${g.room} — ${eur(g.total)}\n\n| Objet | Marque | Achat | Valeur | Garantie |\n|---|---|---|---|---|\n${g.list.map((i) => `| ${i.name} | ${i.brand || ''} | ${frDate(i.bought)} | ${i.value ? eur(i.value) : ''} | ${frDate(i.warrantyUntil)} |`).join('\n')}`).join('\n\n') + `\n\n**Total : ${eur(inventoryTotal(h.items))}**`, 'pdf');

  return (
    <>
      {ending.length > 0 && <div style={{ marginBottom: 12 }}><StatusCard level="info" title="Garanties qui se terminent bientôt">{ending.map((i) => `${i.name} (${frDate(i.warrantyUntil)})`).join(' · ')}</StatusCard></div>}
      <section className="card">
        <div className="card-head"><Package size={18} className="ic" /><h3>Ajouter un objet</h3>
          <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={fromPhoto} disabled={!!busy}>{busy ? <Loader2 size={15} className="spin" /> : <Camera size={15} />} {busy || 'Depuis une photo'}</button></div>
        {err && <p className="muted" style={{ color: 'var(--orange)' }}>{err}</p>}
        <div className="form-row">
          {f.photo && <img src={`data:image/jpeg;base64,${f.photo}`} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }} />}
          <input className="field" placeholder="Objet (ex. Lave-linge)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input className="field small" placeholder="Pièce" list="inv-rooms" value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} style={{ flexBasis: 140 }} />
          <datalist id="inv-rooms">{['Salon', 'Cuisine', 'Chambre', 'Bureau', 'Salle de bain', 'Garage', 'Cave', ...rooms].filter((r, i, a) => a.indexOf(r) === i).map((r) => <option key={r} value={r} />)}</datalist>
          <input className="field small" placeholder="Marque" value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} style={{ flexBasis: 120 }} />
          <input className="field small" type="number" min={0} placeholder="Valeur €" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} style={{ flexBasis: 100 }} aria-label="Valeur" />
        </div>
        <div className="form-row">
          <label className="muted" style={{ fontSize: 12.5 }}>Acheté le <input className="field small" type="date" value={f.bought} onChange={(e) => setF({ ...f, bought: e.target.value })} /></label>
          <label className="muted" style={{ fontSize: 12.5 }}>Garantie jusqu’au <input className="field small" type="date" value={f.warrantyUntil} onChange={(e) => setF({ ...f, warrantyUntil: e.target.value })} /></label>
          <input className="field small" placeholder="N° de série" value={f.serial} onChange={(e) => setF({ ...f, serial: e.target.value })} style={{ flexBasis: 130 }} />
          <select className="field small" value={f.paperId} onChange={(e) => setF({ ...f, paperId: e.target.value })} aria-label="Facture (Papiers)" style={{ flexBasis: 170 }}>
            <option value="">Facture : aucune</option>
            {papers.map((p) => <option key={p.id} value={p.id}>{(p.name || p.subject || 'Document').slice(0, 40)}</option>)}
          </select>
          <button className="btn" onClick={add} disabled={!f.name.trim()}><Plus size={15} /> Ajouter</button>
        </div>
      </section>
      <section className="card">
        <div className="card-head"><ShieldCheck size={18} className="ic" /><h3>Inventaire · {h.items.length} objet(s) · {eur(inventoryTotal(h.items))}</h3>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            <button className="pill" onClick={exportCsv} disabled={!h.items.length}><Download size={12} /> Tableur</button>
            <button className="pill" onClick={exportPdf} disabled={!h.items.length}><FileText size={12} /> PDF pour l’assurance</button>
          </span></div>
        {byRoom(h.items).map((g) => (
          <div key={g.room} style={{ marginBottom: 10 }}>
            <h4 style={{ margin: '8px 0 4px' }}>{g.room} <small className="muted">{eur(g.total)}</small></h4>
            <div className="list">
              {g.list.map((i) => (
                <div key={i.id} className="item">
                  {i.photo ? <img src={`data:image/jpeg;base64,${i.photo}`} alt="" style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 6 }} /> : <Package size={16} />}
                  <span className="txt"><b>{i.name}</b> <small className="muted">{[i.brand, i.category, i.serial && `n° ${i.serial}`].filter(Boolean).join(' · ')}</small>
                    {i.paperId && papers.find((p) => p.id === i.paperId) && <span className="chip">facture</span>}</span>
                  <span className="muted" style={{ fontSize: 12 }}>{i.value ? eur(i.value) : '—'}{i.warrantyUntil ? ` · garantie ${frDate(i.warrantyUntil)}` : ''}</span>
                  <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo((fn) => set((x) => ({ ...x, items: fn(x.items) })), (x) => x.id === i.id, `${i.name} retiré`)}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          </div>
        ))}
        {!h.items.length && <p className="muted">Photographiez vos objets de valeur : CLARA les reconnaît (modèle de vision local) et estime leur valeur. En cas de sinistre, l’export PDF aide à la déclaration.</p>}
      </section>
    </>
  );
}
