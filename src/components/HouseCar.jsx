import { useState } from 'react';
import { Car, Fuel, Wrench, Plus, Trash2, CalendarClock } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { EMPTY_HOUSEHOLD, consumption, carCosts, carDue, lastKm } from '../household.js';
import StatusCard from './StatusCard.jsx';

const KINDS = { plein: 'Plein', entretien: 'Entretien', reparation: 'Réparation', autre: 'Autre' };
const eur = (n) => `${(Number(n) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`;
const frDate = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('fr-FR') : '—');

/** Voiture : carnet (pleins, entretiens), échéances (contrôle technique, assurance, vidange), consommation et coûts. */
export default function HouseCar({ data }) {
  const h = { ...EMPTY_HOUSEHOLD, ...data.household };
  const set = (fn) => data.setHousehold((x) => fn({ ...EMPTY_HOUSEHOLD, ...x }));
  const [sel, setSel] = useState(h.cars[0]?.id || '');
  const [name, setName] = useState('');
  const car = h.cars.find((c) => c.id === sel) || h.cars[0];
  const [e, setE] = useState({ kind: 'plein', date: localDate(), km: '', liters: '', cost: '', note: '' });

  const upCar = (patch) => set((x) => ({ ...x, cars: x.cars.map((c) => (c.id === car.id ? { ...c, ...(typeof patch === 'function' ? patch(c) : patch) } : c)) }));
  const addCar = () => {
    if (!name.trim()) return;
    const c = { id: uid(), name: name.trim(), plate: '', km: 0, deadlines: {}, entries: [] };
    set((x) => ({ ...x, cars: [...x.cars, c] })); setSel(c.id); setName('');
  };
  const addEntry = () => {
    if (!e.cost && !e.km) return;
    upCar((c) => ({ entries: [...(c.entries || []), { id: uid(), ...e, km: Number(e.km) || null, liters: Number(e.liters) || null, cost: Number(e.cost) || 0 }] }));
    setE({ ...e, km: '', liters: '', cost: '', note: '' });
  };
  const setDl = (k, v) => upCar((c) => ({ deadlines: { ...(c.deadlines || {}), [k]: k === 'serviceKm' ? (Number(v) || null) : v } }));

  if (!h.cars.length) {
    return (
      <section className="card">
        <div className="card-head"><Car size={18} className="ic" /><h3>Ma voiture</h3></div>
        <p className="muted">Notez pleins et entretiens : CLARA calcule la consommation, les dépenses et vous rappelle le contrôle technique, l’assurance et la vidange.</p>
        <div className="form-row"><input className="field" placeholder="Nom (ex. Clio grise)" value={name} onChange={(ev) => setName(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && addCar()} /><button className="btn" onClick={addCar} disabled={!name.trim()}><Plus size={15} /> Ajouter</button></div>
      </section>
    );
  }
  const due = carDue(car);
  const costs = carCosts(car);
  const conso = consumption(car);
  const entries = [...(car.entries || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  return (
    <>
      <div className="form-row" style={{ marginBottom: 10 }}>
        {h.cars.map((c) => <button key={c.id} className={'pill' + (c.id === car.id ? ' ok' : '')} onClick={() => setSel(c.id)}><Car size={12} /> {c.name}</button>)}
        <input className="field small" placeholder="Autre véhicule" value={name} onChange={(ev) => setName(ev.target.value)} style={{ flexBasis: 150 }} />
        <button className="pill" onClick={addCar} title="Ajouter ce véhicule" disabled={!name.trim()}><Plus size={12} /></button>
      </div>
      {due.length > 0 && <div style={{ marginBottom: 12 }}><StatusCard level={due.some((d) => d.late) ? 'alert' : 'warn'} title="Échéances">{due.map((d) => `${d.label}${d.date ? ` : ${frDate(d.date)}` : ''}${d.late ? ' (dépassé)' : ''}`).join(' · ')}</StatusCard></div>}
      <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 12 }}>
        <div className="card"><small className="muted">Kilométrage</small><h3>{lastKm(car).toLocaleString('fr-FR')} km</h3></div>
        <div className="card"><small className="muted">Consommation</small><h3>{conso ? `${conso.toLocaleString('fr-FR')} L/100` : '—'}</h3></div>
        <div className="card"><small className="muted">Carburant (12 mois)</small><h3>{eur(costs.plein)}</h3></div>
        <div className="card"><small className="muted">Total (12 mois)</small><h3>{eur(costs.total)}</h3></div>
      </div>
      <section className="card">
        <div className="card-head"><CalendarClock size={18} className="ic" /><h3>Échéances de {car.name}</h3></div>
        <div className="form-row">
          <label className="muted" style={{ fontSize: 12.5 }}>Contrôle technique <input className="field small" type="date" value={car.deadlines?.ct || ''} onChange={(ev) => setDl('ct', ev.target.value)} /></label>
          <label className="muted" style={{ fontSize: 12.5 }}>Assurance <input className="field small" type="date" value={car.deadlines?.insurance || ''} onChange={(ev) => setDl('insurance', ev.target.value)} /></label>
          <label className="muted" style={{ fontSize: 12.5 }}>Entretien <input className="field small" type="date" value={car.deadlines?.service || ''} onChange={(ev) => setDl('service', ev.target.value)} /></label>
          <label className="muted" style={{ fontSize: 12.5 }}>ou à <input className="field small" type="number" min={0} style={{ width: 110 }} value={car.deadlines?.serviceKm || ''} onChange={(ev) => setDl('serviceKm', ev.target.value)} /> km</label>
        </div>
      </section>
      <section className="card">
        <div className="card-head"><Fuel size={18} className="ic" /><h3>Carnet</h3></div>
        <div className="form-row">
          <select className="field small" value={e.kind} onChange={(ev) => setE({ ...e, kind: ev.target.value })} aria-label="Type">{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input className="field small" type="date" value={e.date} onChange={(ev) => setE({ ...e, date: ev.target.value })} aria-label="Date" />
          <input className="field small" type="number" min={0} placeholder="Compteur km" value={e.km} onChange={(ev) => setE({ ...e, km: ev.target.value })} style={{ flexBasis: 120 }} aria-label="Kilométrage" />
          {e.kind === 'plein' && <input className="field small" type="number" min={0} step="0.01" placeholder="Litres" value={e.liters} onChange={(ev) => setE({ ...e, liters: ev.target.value })} style={{ flexBasis: 90 }} aria-label="Litres" />}
          <input className="field small" type="number" min={0} step="0.01" placeholder="Prix €" value={e.cost} onChange={(ev) => setE({ ...e, cost: ev.target.value })} style={{ flexBasis: 90 }} aria-label="Prix" />
          {e.kind !== 'plein' && <input className="field" placeholder="Détail (ex. vidange + filtres)" value={e.note} onChange={(ev) => setE({ ...e, note: ev.target.value })} />}
          <button className="btn" onClick={addEntry} disabled={!e.cost && !e.km}><Plus size={15} /> Noter</button>
        </div>
        <p className="muted" style={{ fontSize: 12 }}>Pour une consommation juste, faites le plein complet à chaque fois et notez le compteur.</p>
        <div className="list">
          {entries.slice(0, 40).map((x) => (
            <div key={x.id} className="item">
              {x.kind === 'plein' ? <Fuel size={15} /> : <Wrench size={15} />}
              <span className="txt"><b>{KINDS[x.kind] || x.kind}</b> <small className="muted">{frDate(x.date)}{x.km ? ` · ${x.km.toLocaleString('fr-FR')} km` : ''}{x.liters ? ` · ${x.liters} L` : ''}{x.note ? ` · ${x.note}` : ''}</small></span>
              <span className="muted" style={{ fontSize: 12 }}>{eur(x.cost)}</span>
              <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo((fn) => upCar((c) => ({ entries: fn(c.entries) })), (y) => y.id === x.id, 'Entrée supprimée')}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => data.removeWithUndo((fn) => set((x) => ({ ...x, cars: fn(x.cars) })), (c) => c.id === car.id, `${car.name} retiré`)}><Trash2 size={14} /> Retirer ce véhicule</button>
      </section>
    </>
  );
}
