import { useState } from 'react';
import { Zap, Gauge, Plug, Plus, Trash2, RefreshCw, Loader2 } from 'lucide-react';
import { bridge, uid, localDate } from '../bridge.js';
import StatusCard from './StatusCard.jsx';
import { EMPTY_ENERGY, METERS, periods, meterAnomaly, meterSummary, deviceCost, snapshot, sensorRanking, spikes } from '../energy.js';

const eur = (n) => (Number(n) || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const num = (n) => (Number(n) || 0).toLocaleString('fr-FR');

/** Énergie : relevés de compteurs, coût des appareils, capteurs Home Assistant et pics anormaux. */
export default function HouseEnergy({ data, settings }) {
  const e = { ...EMPTY_ENERGY, ...data.energy };
  const set = (fn) => data.setEnergy((x) => fn({ ...EMPTY_ENERGY, ...x }));
  const [kind, setKind] = useState('electricite');
  const [val, setVal] = useState({});
  const [dev, setDev] = useState({ name: '', watts: '', hours: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const addMeter = () => set((x) => ({ ...x, meters: [...x.meters, { id: uid(), kind, name: METERS[kind].label, price: kind === 'electricite' ? x.price : '', readings: [] }] }));
  const upMeter = (id, patch) => set((x) => ({ ...x, meters: x.meters.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)) }));
  const read = (m) => {
    const v = Number(String(val[m.id]?.value || '').replace(',', '.')); const date = val[m.id]?.date || localDate();
    if (!Number.isFinite(v) || !val[m.id]?.value) return;
    upMeter(m.id, (x) => ({ readings: [...x.readings.filter((r) => r.date !== date), { date, value: v }].sort((a, b) => a.date.localeCompare(b.date)) }));
    setVal((s) => ({ ...s, [m.id]: {} }));
  };
  const refresh = async () => {
    setBusy(true); setMsg('');
    const r = await bridge.ha.energy();
    setBusy(false);
    if (!r.ok) { setMsg(r.error); return; }
    if (!r.sensors.length) { setMsg('Home Assistant n’a aucun capteur d’énergie (kWh).'); return; }
    set((x) => ({ ...x, sensors: snapshot(x.sensors, r.sensors.filter((s) => !(x.ignored || []).includes(s.id))) }));
    setMsg(`${r.sensors.length} capteur(s) relevé(s). CLARA les relève ensuite chaque jour.`);
  };
  const rank = sensorRanking(e.sensors, e.price);
  const alerts = [...e.meters.map((m) => { const a = meterAnomaly(m); return a && `${m.name} : +${a.pct} % par rapport à d’habitude`; }).filter(Boolean), ...spikes(e.sensors).map((s) => `${s.name} : ${num(s.kwh)} kWh au lieu de ${num(s.usual)} d’habitude`)];
  return (
    <>
      {alerts.length > 0 && <div style={{ marginBottom: 14 }}><StatusCard level="warn" title="Consommation inhabituelle">{alerts.join(' · ')}</StatusCard></div>}
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><Gauge size={18} className="ic" /><h3>Compteurs</h3>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <select className="field small" aria-label="Type de compteur" value={kind} onChange={(x) => setKind(x.target.value)}>{Object.entries(METERS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select>
            <button className="btn ghost" onClick={addMeter}><Plus size={15} /> Compteur</button></div></div>
        {e.meters.map((m) => {
          const s = meterSummary(m); const p = periods(m.readings).slice(-12); const max = Math.max(...p.map((x) => x.perDay), 0.001); const u = METERS[m.kind].unit;
          return (
            <div key={m.id} className="energy-meter">
              <div className="form-row" style={{ flexWrap: 'wrap', marginBottom: 8 }}>
                <input className="field" aria-label="Nom du compteur" value={m.name} onChange={(x) => upMeter(m.id, { name: x.target.value })} />
                <label className="muted" style={{ fontSize: 12 }}>Prix €/{u} <input className="field small" type="number" step="0.01" min="0" style={{ width: 90 }} value={m.price} onChange={(x) => upMeter(m.id, { price: x.target.value })} /></label>
                <input className="field small" type="date" aria-label="Date du relevé" value={val[m.id]?.date || localDate()} onChange={(x) => setVal((s2) => ({ ...s2, [m.id]: { ...s2[m.id], date: x.target.value } }))} />
                <input className="field small" inputMode="decimal" placeholder={`Index (${u})`} value={val[m.id]?.value || ''} onChange={(x) => setVal((s2) => ({ ...s2, [m.id]: { ...s2[m.id], value: x.target.value } }))} onKeyDown={(x) => x.key === 'Enter' && read(m)} />
                <button className="btn" onClick={() => read(m)}><Plus size={15} /> Relevé</button>
                <button className="icon-btn" title="Supprimer ce compteur" onClick={() => data.removeWithUndo((fn) => set((x) => ({ ...x, meters: fn(x.meters) })), (x) => x.id === m.id, `${m.name} supprimé`)}><Trash2 size={14} /></button>
              </div>
              {s ? <p style={{ margin: '0 0 6px' }}>{num(s.perDay)} {u}/jour, soit environ {num(s.perYear)} {u}/an{s.cost ? ` et ${eur(s.cost)}` : ''} <small className="muted">(sur {s.days} jours relevés)</small></p>
                : <p className="muted">{m.readings.length ? 'Encore un relevé, un autre jour, et CLARA calcule votre consommation.' : 'Notez l’index affiché par le compteur.'}</p>}
              {p.length > 1 && <div className="energy-bars">{p.map((x) => <span key={x.to} title={`${x.from} → ${x.to} : ${num(x.perDay)} ${u}/jour`}><i style={{ height: Math.max(4, (x.perDay / max) * 100) + '%' }} /></span>)}</div>}
            </div>
          );
        })}
        {!e.meters.length && <p className="muted">Ajoutez un compteur, puis notez un relevé de temps en temps : CLARA calcule la consommation et signale une hausse anormale (fuite d’eau, chauffage…).</p>}
      </section>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><Plug size={18} className="ic" /><h3>Coût de mes appareils</h3>
          <label className="muted right" style={{ fontSize: 12 }}>Prix du kWh (€) <input className="field small" type="number" step="0.01" min="0" style={{ width: 90 }} aria-label="Prix du kWh" value={e.price} onChange={(x) => set((y) => ({ ...y, price: x.target.value === '' ? '' : Number(x.target.value) }))} /></label></div>
        <div className="form-row">
          <input className="field" placeholder="Appareil (ex. radiateur du bureau)" value={dev.name} onChange={(x) => setDev({ ...dev, name: x.target.value })} />
          <input className="field small" type="number" min="0" placeholder="Watts" value={dev.watts} onChange={(x) => setDev({ ...dev, watts: x.target.value })} />
          <input className="field small" type="number" min="0" max="24" step="0.5" placeholder="Heures/jour" value={dev.hours} onChange={(x) => setDev({ ...dev, hours: x.target.value })} />
          <button className="btn" disabled={!dev.name.trim() || !dev.watts || !dev.hours} onClick={() => { set((x) => ({ ...x, devices: [...x.devices, { id: uid(), name: dev.name.trim(), watts: Number(dev.watts), hours: Number(dev.hours) }] })); setDev({ name: '', watts: '', hours: '' }); }}><Plus size={15} /> Ajouter</button>
        </div>
        <div className="list">{[...e.devices].sort((a, b) => deviceCost(b, e.price).cost - deviceCost(a, e.price).cost).map((d) => { const c = deviceCost(d, e.price); return (
          <div key={d.id} className="item"><Zap size={15} /><span className="txt">{d.name} <small className="muted">{d.watts} W, {num(d.hours)} h/jour</small></span><b>{eur(c.cost)}/an</b><small className="muted">{num(c.kwh)} kWh</small>
            <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo((fn) => set((x) => ({ ...x, devices: fn(x.devices) })), (y) => y.id === d.id, `${d.name} retiré`)}><Trash2 size={14} /></button></div>); })}</div>
      </section>
      <section className="card">
        <div className="card-head"><Zap size={18} className="ic" /><h3>Capteurs Home Assistant</h3>
          <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={refresh} disabled={busy || !settings.ha?.url}>{busy ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />} Relever maintenant</button></div>
        {e.ignored?.length > 0 && <button className="pill" onClick={() => set((x) => ({ ...x, ignored: [] }))}>Suivre à nouveau {e.ignored.length} capteur(s)</button>}
        {msg && <p className="muted" role="status">{msg}</p>}
        {!settings.ha?.url && <p className="muted">Reliez Home Assistant dans l’onglet Maison connectée pour suivre vos prises et compteurs connectés.</p>}
        <div className="list">{rank.map((r) => (
          <div key={r.id} className="item"><span className="txt">{r.name} <small className="muted">{r.days ? `${num(r.perDay)} kWh/jour sur ${r.days} j` : 'premier relevé fait, résultat demain'}</small></span>{r.days > 0 && <b>{eur(r.costYear)}/an</b>}
            <button className="muted" title="Ne plus suivre" onClick={() => set((x) => { const s = { ...x.sensors }; delete s[r.id]; return { ...x, sensors: s, ignored: [...(x.ignored || []), r.id] }; })}><Trash2 size={14} /></button></div>))}</div>
      </section>
    </>
  );
}
