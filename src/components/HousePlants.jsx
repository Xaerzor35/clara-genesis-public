import { useState } from 'react';
import { Sprout, Camera, Droplets, Plus, Trash2, Loader2 } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { EMPTY_HOUSEHOLD, PLANT_PROMPT, parsePlant, nextWatering, plantsToWater, waterEvery } from '../household.js';
import { pickPhoto, thumb, askVision } from '../photoAsk.js';

const frDate = (d) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

/** Plantes : reconnaissance par photo (modèle de vision local) et rappels d'arrosage selon l'espèce et la saison. */
export default function HousePlants({ data }) {
  const h = { ...EMPTY_HOUSEHOLD, ...data.household };
  const set = (fn) => data.setHousehold((x) => fn({ ...EMPTY_HOUSEHOLD, ...x }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const toWater = new Set(plantsToWater(h.plants).map((p) => p.id));
  const month = new Date().getMonth();

  const fromPhoto = async () => {
    setErr('');
    try {
      const img = await pickPhoto();
      if (!img) return;
      setBusy(true);
      const p = parsePlant(await askVision(PLANT_PROMPT, img, { temperature: 0.2 }));
      if (!p) { setErr('Plante non reconnue : ajoutez-la à la main.'); return; }
      const photo = await thumb(img);
      set((x) => ({ ...x, plants: [...x.plants, { id: uid(), ...p, photo, lastWatered: localDate() }] }));
      data.log(`Plante ajoutée : ${p.name}`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const addManual = () => {
    if (!name.trim()) return;
    set((x) => ({ ...x, plants: [...x.plants, { id: uid(), name: name.trim(), summer: 4, winter: 8, lastWatered: localDate() }] }));
    setName('');
  };
  const up = (id, patch) => set((x) => ({ ...x, plants: x.plants.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));

  return (
    <section className="card">
      <div className="card-head"><Sprout size={18} className="ic" /><h3>Mes plantes</h3>
        <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={fromPhoto} disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : <Camera size={15} />} {busy ? 'Reconnaissance…' : 'Reconnaître une plante'}</button></div>
      {err && <p className="muted" style={{ color: 'var(--orange)' }}>{err}</p>}
      <div className="form-row">
        <input className="field" placeholder="Ou son nom (ex. Monstera)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addManual()} />
        <button className="btn" onClick={addManual} disabled={!name.trim()}><Plus size={15} /> Ajouter</button>
      </div>
      <div className="list">
        {[...h.plants].sort((a, b) => nextWatering(a).localeCompare(nextWatering(b))).map((p) => (
          <div key={p.id} className="item" style={{ alignItems: 'flex-start' }}>
            {p.photo ? <img src={`data:image/jpeg;base64,${p.photo}`} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 8 }} /> : <Sprout size={18} />}
            <span className="txt"><b>{p.name}</b> {p.species && <i className="muted">{p.species}</i>}
              <br /><small className="muted">Arrosage tous les {waterEvery(p, month)} j ({month >= 3 && month <= 8 ? 'été' : 'hiver'}) · prochain : {frDate(nextWatering(p))}{p.light ? ` · ${p.light}` : ''}</small>
              {p.care && <><br /><small className="muted">{p.care}</small></>}</span>
            <label className="muted" style={{ fontSize: 11.5 }} title="Jours entre deux arrosages (été / hiver)">
              <input className="field small" type="number" min={1} max={60} value={p.summer || ''} onChange={(e) => up(p.id, { summer: Number(e.target.value) || null })} style={{ width: 52 }} aria-label="Été" /> /
              <input className="field small" type="number" min={1} max={60} value={p.winter || ''} onChange={(e) => up(p.id, { winter: Number(e.target.value) || null })} style={{ width: 52 }} aria-label="Hiver" /></label>
            <button className={'pill' + (toWater.has(p.id) ? ' ok' : '')} onClick={() => up(p.id, { lastWatered: localDate() })}><Droplets size={12} /> {toWater.has(p.id) ? 'À arroser' : 'Arrosée'}</button>
            <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo((fn) => set((x) => ({ ...x, plants: fn(x.plants) })), (x) => x.id === p.id, `${p.name} retirée`)}><Trash2 size={14} /></button>
          </div>
        ))}
        {!h.plants.length && <p className="muted">Prenez une plante en photo : CLARA la reconnaît et vous rappelle quand l’arroser, plus souvent l’été.</p>}
      </div>
    </section>
  );
}
