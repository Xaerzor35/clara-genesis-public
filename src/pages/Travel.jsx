import { useState } from 'react';
import { Plane, Plus, Trash2, ArrowLeft, Sparkles, Loader2, Check, Luggage, Map, Bell, CalendarDays } from 'lucide-react';
import { Empty } from '../components/ui.jsx';
import { uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { Markdown } from '../components/Markdown.jsx';

const DOCS = ['Carte d’identité / passeport', 'Billets / cartes d’embarquement', 'Réservations d’hébergement', 'Assurance voyage', 'Carte bancaire', 'Permis de conduire'];
const nights = (t) => (t.start && t.end ? Math.max(0, Math.round((new Date(t.end) - new Date(t.start)) / 86400000)) : 0);

/** Voyages (onglet de Maison & Famille) : séjours, liste de bagages, documents, itinéraire, rappels. */
export default function Travel({ data, settings }) {
  const { trips, setTrips, setReminders, log } = data;
  const [openId, setOpenId] = useState(null);
  const [f, setF] = useState({ destination: '', start: '', end: '' });
  const trip = trips.find((t) => t.id === openId);

  const create = () => {
    if (!f.destination.trim()) return;
    const t = { id: uid(), destination: f.destination.trim(), start: f.start, end: f.end, notes: '', itinerary: '',
      checklist: DOCS.map((d) => ({ id: uid(), text: d, done: false, kind: 'doc' })), created: Date.now() };
    setTrips((l) => [t, ...l]);
    setF({ destination: '', start: '', end: '' });
    setOpenId(t.id);
    log(`Voyage créé : ${t.destination}`);
  };

  if (trip) return <TripDetail data={data} trip={trip} setTrips={setTrips} setReminders={setReminders} settings={settings} log={log} onBack={() => setOpenId(null)} />;

  const upcoming = [...trips].sort((a, b) => (a.start || '9').localeCompare(b.start || '9'));
  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <input className="field" placeholder="Destination (ex. Lisbonne)" value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && create()} />
          <input className="field small" type="date" title="Départ" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} style={{ flexBasis: 160 }} />
          <input className="field small" type="date" title="Retour" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} style={{ flexBasis: 160 }} />
          <button className="btn" onClick={create}><Plus size={15} /> Nouveau voyage</button>
        </div>
      </div>
      <div className="cards-grid">
        {upcoming.map((t) => {
          const done = t.checklist.filter((c) => c.done).length;
          const days = t.start ? Math.round((new Date(t.start + 'T12:00') - new Date(localDate() + 'T12:00')) / 86400000) : null;
          return (
            <button key={t.id} className="card project-card" style={{ '--pc': 'var(--orange)' }} onClick={() => setOpenId(t.id)}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Plane size={18} className="ci" /><b style={{ flex: 1, fontWeight: 500, fontSize: 15 }}>{t.destination}</b>
                {days != null && <span className="chip actif">{days > 0 ? `J-${days}` : days === 0 ? "Aujourd'hui" : 'Passé'}</span>}</div>
              <p className="muted" style={{ fontSize: 12.5, margin: '10px 0' }}>{t.start ? `${new Date(t.start + 'T12:00').toLocaleDateString('fr-FR')} → ${t.end ? new Date(t.end + 'T12:00').toLocaleDateString('fr-FR') : '?'} · ${nights(t)} nuit(s)` : 'Dates à définir'}</p>
              <div className="bar"><i style={{ width: `${t.checklist.length ? (done / t.checklist.length) * 100 : 0}%` }} /></div>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Préparatifs : {done}/{t.checklist.length}</div>
            </button>
          );
        })}
      </div>
      {!trips.length && <Empty icon={Plane} action="Choisir une destination" focus="Destination">Aucun voyage prévu. CLARA peut préparer votre liste de bagages et votre itinéraire.</Empty>}
    </>
  );
}

function TripDetail({ data, trip, setTrips, setReminders, settings, log, onBack }) {
  const [busy, setBusy] = useState(null);
  const [item, setItem] = useState('');
  const up = (patch) => setTrips((l) => l.map((t) => (t.id === trip.id ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t)));
  const addItems = (texts, kind = 'bag') => up((t) => ({ checklist: [...t.checklist, ...texts.filter((x) => !t.checklist.some((c) => c.text.toLowerCase() === x.toLowerCase())).map((x) => ({ id: uid(), text: x, done: false, kind }))] }));

  const genBags = async () => {
    setBusy('bags');
    try {
      const out = await askOnce({ model: settings.model, json: true,
        prompt: `Voyage à ${trip.destination}, ${nights(trip)} nuits${trip.start ? `, à partir du ${trip.start}` : ''}. Notes : ${trip.notes || 'aucune'}.\nListe de bagages essentielle et adaptée (climat probable, durée), sans les documents. JSON : {"bagages": ["..."]}` });
      addItems((parseJson(out)?.bagages || []).filter((x) => typeof x === 'string'));
    } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy(null);
  };
  const genItinerary = async () => {
    setBusy('iti');
    try {
      const out = await askOnce({ model: settings.model, temperature: 0.7,
        prompt: `Propose un itinéraire jour par jour pour ${nights(trip) || 3} jours à ${trip.destination}${trip.start ? ` (départ le ${trip.start})` : ''}. Envies et contraintes : ${trip.notes || 'aucune'}. Format Markdown, un titre par jour, 3 à 4 activités, conseils pratiques à la fin.` });
      up({ itinerary: out });
    } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy(null);
  };
  const makeReminders = () => {
    if (!trip.start) return alert('Indiquez d’abord la date de départ.');
    const d = new Date(trip.start + 'T09:00');
    const items = [
      { at: new Date(d.getTime() - 7 * 86400000), title: `Voyage à ${trip.destination} dans une semaine : vérifier les documents` },
      { at: new Date(d.getTime() - 86400000 - 3 * 3600000), title: `Départ demain pour ${trip.destination} : faire les bagages et l’enregistrement` },
    ].filter((r) => r.at > new Date());
    setReminders((l) => [...l, ...items.map((r) => ({ id: uid(), at: r.at.toISOString(), title: r.title, fired: false }))]);
    log(`${items.length} rappel(s) de voyage créés`);
    alert(items.length ? `${items.length} rappel(s) programmé(s) :\n• ${items.map((r) => r.title).join('\n• ')}` : 'Le départ est trop proche pour programmer des rappels.');
  };

  const docs = trip.checklist.filter((c) => c.kind === 'doc');
  const bags = trip.checklist.filter((c) => c.kind !== 'doc');
  const List = ({ items }) => items.map((c) => (
    <div key={c.id} className={'item' + (c.done ? ' done' : '')} style={{ padding: '7px 12px' }}>
      <button className={'check' + (c.done ? ' on' : '')} role="checkbox" aria-checked={!!c.done} aria-label={c.text} onClick={() => up((t) => ({ checklist: t.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) }))}>{c.done && <Check size={13} strokeWidth={3} />}</button>
      <span className="txt" style={{ fontSize: 13 }}>{c.text}</span>
      <button className="muted" title="Retirer" onClick={() => data.removeWithUndo((fn) => up((x) => ({ checklist: fn(x.checklist) })), (y) => y.id === c.id, `« ${c.text} » retiré`)}><Trash2 size={13} /></button>
    </div>
  ));

  return (
    <>
      <button className="pill" onClick={onBack} style={{ marginBottom: 14 }}><ArrowLeft size={13} /> Tous les voyages</button>
      <div className="page-title">
        <span className="ci-box big"><Plane size={26} /></span>
        <div style={{ flex: 1 }}>
          <input aria-label="Destination" className="title-input" value={trip.destination} onChange={(e) => up({ destination: e.target.value })} />
          <p>{nights(trip)} nuit(s)</p>
        </div>
        <input aria-label="Date de départ" className="field" type="date" style={{ width: 160 }} value={trip.start} onChange={(e) => up({ start: e.target.value })} />
        <input aria-label="Date de retour" className="field" type="date" style={{ width: 160 }} value={trip.end} onChange={(e) => up({ end: e.target.value })} />
        <button className="btn ghost" onClick={makeReminders}><Bell size={15} /> Rappels</button>
        <button className="icon-btn" title="Supprimer ce voyage" onClick={() => { if (window.confirm('Supprimer ce voyage ?')) { setTrips((l) => l.filter((t) => t.id !== trip.id)); onBack(); } }}><Trash2 size={15} /></button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.3fr)', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="card">
            <div className="card-head"><CalendarDays size={18} className="ic" /><h3>Documents</h3></div>
            <div className="list"><List items={docs} /></div>
          </section>
          <section className="card">
            <div className="card-head"><Luggage size={18} className="ic" /><h3>Bagages</h3>
              <button className="pill right" onClick={genBags} disabled={!!busy || !settings.model}>{busy === 'bags' ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Préparer avec CLARA</button></div>
            <div className="form-row">
              <input className="field" placeholder="Ajouter un élément…" value={item} onChange={(e) => setItem(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && item.trim()) { addItems([item.trim()]); setItem(''); } }} />
            </div>
            <div className="list" style={{ maxHeight: 300, overflowY: 'auto' }}><List items={bags} /></div>
          </section>
        </div>
        <section className="card">
          <div className="card-head"><Map size={18} className="ic" /><h3>Itinéraire & notes</h3>
            <button className="pill right" onClick={genItinerary} disabled={!!busy || !settings.model}>{busy === 'iti' ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Proposer un itinéraire</button></div>
          <label className="lbl">Envies, contraintes, budget…</label>
          <textarea className="field" rows={3} value={trip.notes} onChange={(e) => up({ notes: e.target.value })} placeholder="Ex. : en famille avec 2 enfants, musées et plage, budget moyen" style={{ marginBottom: 12 }} />
          {trip.itinerary ? <div className="routine-result" style={{ maxHeight: 460, overflowY: 'auto' }}><Markdown text={trip.itinerary} /></div>
            : <p className="muted" style={{ fontSize: 13 }}>CLARA peut proposer un itinéraire jour par jour à partir de vos envies.</p>}
        </section>
      </div>
    </>
  );
}
