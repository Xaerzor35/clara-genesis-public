import { useState } from 'react';
import { Pill, Syringe, Plus, Trash2, Check, X, Pause, Play } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { EMPTY_HOUSEHOLD, dosesOfDay, recordDose, daysLeft, stockAlerts, adherence, vaccinesDue } from '../household.js';
import StatusCard from './StatusCard.jsx';

const frDate = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('fr-FR') : '—');

/** Santé : traitements (prises, stock, observance) et carnet de vaccination de la famille. */
export default function HouseHealth({ data }) {
  const h = { ...EMPTY_HOUSEHOLD, ...data.household };
  const set = (fn) => data.setHousehold((x) => fn({ ...EMPTY_HOUSEHOLD, ...x }));
  const [f, setF] = useState({ name: '', person: '', dose: '', times: '08:00', stock: '', perDose: 1, end: '' });
  const [v, setV] = useState({ person: '', name: '', date: '', next: '' });
  const today = dosesOfDay(h.meds, h.doses);
  const low = stockAlerts(h.meds);
  const obs = adherence(h.meds, h.doses);
  const vdue = vaccinesDue(h.vaccines);

  const addMed = () => {
    if (!f.name.trim()) return;
    const times = f.times.split(/[ ,;]+/).filter((t) => /^\d{1,2}:\d{2}$/.test(t)).map((t) => t.padStart(5, '0'));
    set((x) => ({ ...x, meds: [...x.meds, { id: uid(), name: f.name.trim(), person: f.person.trim(), dose: f.dose.trim(), times: times.length ? times : ['08:00'], stock: f.stock === '' ? null : Number(f.stock), perDose: Number(f.perDose) || 1, start: localDate(), end: f.end || '' }] }));
    data.log(`Traitement ajouté : ${f.name.trim()}`);
    setF({ ...f, name: '', dose: '', stock: '', end: '' });
  };
  const mark = (key, taken) => set((x) => recordDose(x, key, taken));
  const upMed = (id, patch) => set((x) => ({ ...x, meds: x.meds.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  const addVaccine = () => {
    if (!v.name.trim()) return;
    set((x) => ({ ...x, vaccines: [...x.vaccines, { id: uid(), ...v, name: v.name.trim(), person: v.person.trim() }] }));
    setV({ ...v, name: '', date: '', next: '' });
  };

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>Aide-mémoire seulement : CLARA ne donne pas d’avis médical. En cas de doute sur un traitement, demandez à votre médecin ou pharmacien.</p>
      {low.length > 0 && <div style={{ marginBottom: 12 }}><StatusCard level="warn" title="Boîtes bientôt finies">{low.map((m) => `${m.name} : ${daysLeft(m)} jour(s)`).join(' · ')} — pensez à l’ordonnance.</StatusCard></div>}
      {vdue.length > 0 && <div style={{ marginBottom: 12 }}><StatusCard level="info" title="Vaccins à prévoir">{vdue.map((x) => `${x.name}${x.person ? ` (${x.person})` : ''} : ${frDate(x.next)}`).join(' · ')}</StatusCard></div>}
      <section className="card">
        <div className="card-head"><Pill size={18} className="ic" /><h3>Aujourd’hui</h3>
          {obs != null && <span className="muted" style={{ marginLeft: 'auto', fontSize: 12.5 }}>Prises notées sur 7 jours : <b>{obs} %</b></span>}</div>
        <div className="list">
          {today.map((d) => (
            <div key={d.key} className={'item dose ' + d.status.replace(' ', '-')}>
              <span style={{ width: 50, color: 'var(--orange)' }}>{d.time}</span>
              <span className="txt"><b>{d.med.name}</b> {d.med.dose && <small className="muted">{d.med.dose}</small>} {d.med.person && <span className="chip">{d.med.person}</span>}</span>
              <span className="muted" style={{ fontSize: 12 }}>{d.status}</span>
              <button className={'pill' + (d.status === 'pris' ? ' ok' : '')} onClick={() => mark(d.key, true)}><Check size={12} /> Pris</button>
              <button className="pill" onClick={() => mark(d.key, false)}><X size={12} /> Sauté</button>
            </div>
          ))}
          {!today.length && <p className="muted">Aucune prise prévue aujourd’hui.</p>}
        </div>
      </section>
      <section className="card">
        <div className="card-head"><Plus size={18} className="ic" /><h3>Traitements</h3></div>
        <div className="form-row">
          <input className="field" placeholder="Médicament" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input className="field small" placeholder="Dose (ex. 1 cp)" value={f.dose} onChange={(e) => setF({ ...f, dose: e.target.value })} style={{ flexBasis: 120 }} />
          <input className="field small" placeholder="Pour qui" value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} style={{ flexBasis: 120 }} />
        </div>
        <div className="form-row">
          <input className="field small" placeholder="Heures : 08:00 20:00" value={f.times} onChange={(e) => setF({ ...f, times: e.target.value })} aria-label="Heures de prise" />
          <input className="field small" type="number" min={0} placeholder="Stock (unités)" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} style={{ flexBasis: 130 }} aria-label="Stock" />
          <input className="field small" type="number" min={1} value={f.perDose} onChange={(e) => setF({ ...f, perDose: e.target.value })} style={{ flexBasis: 70 }} title="Unités par prise" aria-label="Unités par prise" />
          <input className="field small" type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} title="Fin du traitement (facultatif)" aria-label="Fin du traitement" />
          <button className="btn" onClick={addMed} disabled={!f.name.trim()}><Plus size={15} /> Ajouter</button>
        </div>
        <div className="list">
          {h.meds.map((m) => (
            <div key={m.id} className={'item' + (m.paused ? ' off' : '')}>
              <span className="txt"><b>{m.name}</b> <small className="muted">{m.dose} · {m.times.join(', ')}{m.end ? ` · jusqu’au ${frDate(m.end)}` : ''}</small> {m.person && <span className="chip">{m.person}</span>}</span>
              {m.stock != null && <span className="muted" style={{ fontSize: 12 }}>stock {m.stock} · {daysLeft(m)} j</span>}
              {m.stock != null && <button className="pill" title="Nouvelle boîte" onClick={() => { const n = Number(prompt('Unités ajoutées (nouvelle boîte) :', '30')); if (n > 0) upMed(m.id, { stock: m.stock + n }); }}>+ boîte</button>}
              <button className="muted" title={m.paused ? 'Reprendre' : 'Mettre en pause'} onClick={() => upMed(m.id, { paused: !m.paused })}>{m.paused ? <Play size={14} /> : <Pause size={14} />}</button>
              <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo((fn) => set((x) => ({ ...x, meds: fn(x.meds) })), (x) => x.id === m.id, `${m.name} retiré`)}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      </section>
      <section className="card">
        <div className="card-head"><Syringe size={18} className="ic" /><h3>Carnet de vaccination</h3></div>
        <div className="form-row">
          <input className="field small" placeholder="Pour qui" value={v.person} onChange={(e) => setV({ ...v, person: e.target.value })} style={{ flexBasis: 130 }} />
          <input className="field" placeholder="Vaccin (ex. DTP, grippe)" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          <input className="field small" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} title="Date de l’injection" aria-label="Date de l’injection" />
          <input className="field small" type="date" value={v.next} onChange={(e) => setV({ ...v, next: e.target.value })} title="Prochain rappel" aria-label="Prochain rappel" />
          <button className="btn" onClick={addVaccine} disabled={!v.name.trim()}><Plus size={15} /> Ajouter</button>
        </div>
        <div className="list">
          {[...h.vaccines].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map((x) => (
            <div key={x.id} className="item">
              <span className="txt"><b>{x.name}</b> {x.person && <span className="chip">{x.person}</span>}</span>
              <span className="muted" style={{ fontSize: 12 }}>fait le {frDate(x.date)}{x.next ? ` · rappel ${frDate(x.next)}` : ''}</span>
              <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo((fn) => set((y) => ({ ...y, vaccines: fn(y.vaccines) })), (y) => y.id === x.id, `${x.name} retiré`)}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
