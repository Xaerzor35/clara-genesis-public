import { useState } from 'react';
import {
  Users, Cake, ShoppingCart, UtensilsCrossed, Plus, Trash2, Check, Sparkles, Loader2, Eraser, Lightbulb, Power, Fan, Blinds, Thermometer, Tv, Lock, Home,
} from 'lucide-react';
import { uid, localDate, bridge } from '../bridge.js';
import { Wallet, Plane } from 'lucide-react';
import Budget from './Budget.jsx';
import ChildProfiles from '../components/ChildProfiles.jsx';
import FridgeMenu from '../components/FridgeMenu.jsx';
import HouseHealth from '../components/HouseHealth.jsx';
import HouseInventory from '../components/HouseInventory.jsx';
import HouseCar from '../components/HouseCar.jsx';
import HousePlants from '../components/HousePlants.jsx';
import HouseEnergy from '../components/HouseEnergy.jsx';
import FamilyStories from '../components/FamilyStories.jsx';
import { HeartPulse, Package, Car, Sprout, BookHeart, Zap } from 'lucide-react';
import { EMPTY_HOUSEHOLD, dosesOfDay, plantsToWater, carDue } from '../household.js';
import { Baby } from 'lucide-react';
import Travel from './Travel.jsx';
import { askOnce, parseJson } from '../ai.js';
import { PageTitle, Tabs, Empty } from '../components/ui.jsx';

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

export function nextBirthday(dateStr) {
  if (!dateStr) return null;
  const [, m, d] = dateStr.split('-').map(Number);
  const now = new Date(); now.setHours(0, 0, 0, 0);
  let next = new Date(now.getFullYear(), m - 1, d);
  if (next < now) next = new Date(now.getFullYear() + 1, m - 1, d);
  const days = Math.round((next - now) / 86400000);
  const age = dateStr.slice(0, 4) !== '0000' ? next.getFullYear() - Number(dateStr.slice(0, 4)) : null;
  return { days, age, date: next };
}

export default function Family({ data, settings, setSettings, home, refreshHome, onAsk, childTools }) {
  const { family, setFamily, log } = data;
  const [tab, setTab] = useState('members');
  const f = { members: [], shopping: [], menu: {}, ...family };
  const up = (patch) => setFamily((x) => ({ members: [], shopping: [], menu: {}, ...x, ...patch(x || {}) }));

  const hh = { ...EMPTY_HOUSEHOLD, ...data.household };
  const dosesLeft = dosesOfDay(hh.meds, hh.doses).filter((d) => d.status === 'à prendre' || d.status === 'en retard').length;
  const carAlerts = hh.cars.reduce((t, c) => t + carDue(c).length, 0);
  return (
    <div className="page">
      <PageTitle icon={Users} title="Maison & Famille" sub="Vos proches, les courses, les repas, le budget, les voyages et la maison connectée." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'members', label: 'Proches', icon: Cake, count: f.members.length },
        { id: 'shopping', label: 'Liste de courses', icon: ShoppingCart, count: f.shopping.filter((s) => !s.done).length },
        { id: 'menu', label: 'Menus de la semaine', icon: UtensilsCrossed },
        { id: 'budget', label: 'Budget', icon: Wallet },
        { id: 'travel', label: 'Voyages', icon: Plane, count: data.trips.length || undefined },
        { id: 'home', label: 'Maison connectée', icon: Lightbulb, count: home.entities?.length || undefined },
        { id: 'health', label: 'Santé', icon: HeartPulse, count: dosesLeft || undefined },
        { id: 'inventory', label: 'Inventaire', icon: Package, count: hh.items.length || undefined },
        { id: 'car', label: 'Voiture', icon: Car, count: carAlerts || undefined },
        { id: 'plants', label: 'Plantes', icon: Sprout, count: plantsToWater(hh.plants).length || undefined },
        { id: 'energy', label: 'Énergie', icon: Zap },
        { id: 'stories', label: 'Mémoires', icon: BookHeart, count: (data.familyStories || []).length || undefined },
        ...(childTools ? [{ id: 'kids', label: 'Profils enfants', icon: Baby }] : []),
      ]} />
      {tab === 'kids' && childTools && <ChildProfiles {...childTools} />}
      {tab === 'health' && <HouseHealth data={data} />}
      {tab === 'inventory' && <HouseInventory data={data} />}
      {tab === 'car' && <HouseCar data={data} />}
      {tab === 'plants' && <HousePlants data={data} />}
      {tab === 'energy' && <HouseEnergy data={data} settings={settings} />}
      {tab === 'stories' && <FamilyStories data={data} settings={settings} />}
      {tab === 'budget' && <Budget data={data} settings={settings} onAsk={onAsk} />}
      {tab === 'travel' && <Travel data={data} settings={settings} />}
      {tab === 'members' && <Members f={f} up={up} log={log} data={data} />}
      {tab === 'shopping' && <Shopping f={f} up={up} settings={settings} data={data} />}
      {tab === 'menu' && <Menu f={f} up={up} settings={settings} log={log} />}
      {tab === 'home' && <SmartHome settings={settings} setSettings={setSettings} home={home} refresh={refreshHome} log={log} />}
    </div>
  );
}

const HA_ICONS = { light: Lightbulb, switch: Power, fan: Fan, cover: Blinds, scene: Sparkles, script: Sparkles, climate: Thermometer, media_player: Tv, lock: Lock, input_boolean: Power };
const ON_STATES = ['on', 'open', 'playing', 'unlocked', 'heat', 'cool', 'auto'];

function SmartHome({ settings, setSettings, home, refresh, log }) {
  const ha = settings.ha || {};
  const [form, setForm] = useState({ url: ha.url || 'http://homeassistant.local:8123', token: ha.token || '' });
  const [busy, setBusy] = useState(null);
  const connected = home.entities?.length > 0;

  const save = async () => {
    setSettings((s) => ({ ...s, ha: { url: form.url.trim(), token: form.token.trim() } }));
    setTimeout(refresh, 600);
  };
  const act = async (e) => {
    setBusy(e.id);
    const r = await bridge.ha.call(e.domain, 'toggle', e.id);
    if (!r.ok) alert('Home Assistant : ' + r.error);
    else log(`Maison : ${e.name} basculé`);
    await refresh();
    setBusy(null);
  };
  const groups = (home.entities || []).reduce((g, e) => ((g[e.domain] ||= []).push(e), g), {});
  const LABELS = { light: 'Lumières', switch: 'Prises & interrupteurs', fan: 'Ventilateurs', cover: 'Volets', scene: 'Scènes', script: 'Scripts', climate: 'Chauffage / clim', media_player: 'Multimédia', lock: 'Serrures', input_boolean: 'Bascules' };

  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><Home size={18} className="ic" /><h3>Connexion à Home Assistant</h3>
          <span className={'pill right' + (connected ? ' ok' : '')}>{connected ? `${home.entities.length} appareil(s)` : home.error ? 'Non connecté' : 'Non configuré'}</span></div>
        <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
          CLARA pilote vos appareils via votre serveur Home Assistant local. Créez un « jeton d'accès longue durée » dans Home Assistant (Profil › Sécurité) et collez-le ici.
          Il est stocké chiffré sur ce PC. Ensuite, dites simplement : « Éteins la lumière du salon ».</p>
        <div className="form-row">
          <input className="field" placeholder="http://homeassistant.local:8123" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          <input className="field" type="password" placeholder="Jeton d'accès longue durée" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} />
          <button className="btn" onClick={save} disabled={!form.url || !form.token}>Connecter</button>
        </div>
        {home.error && <p className="error" style={{ fontSize: 12.5, margin: 0 }}>{home.error}</p>}
      </div>
      {Object.entries(groups).map(([domain, list]) => (
        <div key={domain} style={{ marginBottom: 16 }}>
          <h2 className="section-h" style={{ marginTop: 0 }}>{LABELS[domain] || domain}</h2>
          <div className="ha-grid">
            {list.map((e) => {
              const I = HA_ICONS[e.domain] || Power;
              const on = ON_STATES.includes(e.state);
              return (
                <button key={e.id} className={'ha-tile' + (on ? ' on' : '')} onClick={() => act(e)} disabled={busy === e.id || e.state === 'unavailable'}>
                  {busy === e.id ? <Loader2 size={22} className="spin" /> : <I size={22} />}
                  <span className="tl">{e.name}</span>
                  <small>{e.state === 'unavailable' ? 'indisponible' : on ? 'allumé' : e.domain === 'scene' ? 'activer' : 'éteint'}</small>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

function Members({ f, up, log, data }) {
  const [m, setM] = useState({ name: '', relation: '', birthday: '' });
  const add = () => {
    if (!m.name.trim()) return;
    up((x) => ({ members: [...(x.members || []), { id: uid(), ...m, name: m.name.trim() }] }));
    log(`Proche ajouté : ${m.name.trim()}`);
    setM({ name: '', relation: '', birthday: '' });
  };
  const sorted = [...f.members].sort((a, b) => (nextBirthday(a.birthday)?.days ?? 999) - (nextBirthday(b.birthday)?.days ?? 999));
  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <input className="field" placeholder="Prénom" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
          <input className="field" placeholder="Lien (ex. sœur, ami, fils)" value={m.relation} onChange={(e) => setM({ ...m, relation: e.target.value })} />
          <input className="field small" type="date" title="Date d'anniversaire" value={m.birthday} onChange={(e) => setM({ ...m, birthday: e.target.value })} style={{ flexBasis: 170 }} />
          <button className="btn" onClick={add}><Plus size={16} /> Ajouter</button>
        </div>
      </div>
      <div className="cards-grid">
        {sorted.map((p) => {
          const b = nextBirthday(p.birthday);
          return (
            <div key={p.id} className="card" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <div className="avatar" style={{ width: 46, height: 46 }}>{p.name[0]?.toUpperCase()}</div>
              <div style={{ flex: 1 }}>
                <b style={{ fontWeight: 500 }}>{p.name}</b> <span className="muted">{p.relation}</span>
                {b && <div style={{ fontSize: 12.5, marginTop: 4, color: b.days <= 7 ? 'var(--orange)' : 'var(--muted)' }}>
                  <Cake size={12} /> {b.days === 0 ? "Anniversaire aujourd'hui !" : `Anniversaire dans ${b.days} j`}{b.age ? ` (${b.age} ans)` : ''}</div>}
              </div>
              <button className="muted" title="Retirer ce proche" onClick={() => data.removeWithUndo((fn) => up((x) => ({ members: fn(x.members) })), (y) => y.id === p.id, `Fiche de ${p.name} supprimée`)}><Trash2 size={15} /></button>
            </div>
          );
        })}
      </div>
      {!f.members.length && <Empty icon={Cake} action="Inscrire un proche" focus="Prénom">Ajoutez vos proches : CLARA vous rappellera leurs anniversaires et trouvera des idées pour les fêter.</Empty>}
    </>
  );
}

function Shopping({ f, up, settings, data }) {
  const [item, setItem] = useState('');
  const [busy, setBusy] = useState(false);
  const addMany = (names) => up((x) => ({ shopping: [...(x.shopping || []), ...names.map((n) => ({ id: uid(), name: n, done: false }))] }));
  const add = () => { if (item.trim()) { addMany(item.split(',').map((s) => s.trim()).filter(Boolean)); setItem(''); } };
  const fromMenu = async () => {
    const menu = DAYS.map((d) => `${d} : ${f.menu[d]?.midi || '-'} / ${f.menu[d]?.soir || '-'}`).join('\n');
    setBusy(true);
    try {
      const out = await askOnce({ model: settings.model, json: true,
        prompt: `Voici mes menus de la semaine :\n${menu}\n\nDéjà sur ma liste : ${f.shopping.map((s) => s.name).join(', ') || 'rien'}.\nDonne la liste de courses nécessaire (ingrédients regroupés, sans doublon avec ma liste). Réponds en JSON : {"courses": ["..."]}` });
      const items = parseJson(out)?.courses?.filter((x) => typeof x === 'string') || [];
      addMany(items);
    } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy(false);
  };
  const open = f.shopping.filter((s) => !s.done);
  const done = f.shopping.filter((s) => s.done);
  return (
    <div className="card">
      <div className="form-row">
        <input className="field" autoFocus placeholder="Ajouter (séparez par des virgules : lait, pain, œufs)" value={item}
          onChange={(e) => setItem(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" title="Ajouter à la liste" onClick={add}><Plus size={16} /></button>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <button className="pill" onClick={fromMenu} disabled={busy || !settings.model}>{busy ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Générer depuis les menus</button>
        {done.length > 0 && <button className="pill" onClick={() => up((x) => ({ shopping: x.shopping.filter((s) => !s.done) }))}><Eraser size={12} /> Retirer les articles cochés</button>}
      </div>
      <div className="list">
        {[...open, ...done].map((s) => (
          <div className={'item' + (s.done ? ' done' : '')} key={s.id}>
            <button className={'check' + (s.done ? ' on' : '')} role="checkbox" aria-checked={!!s.done} aria-label={s.name} onClick={() => up((x) => ({ shopping: x.shopping.map((y) => (y.id === s.id ? { ...y, done: !y.done } : y)) }))}>
              {s.done && <Check size={14} strokeWidth={3} />}</button>
            <span className="txt">{s.name}</span>
            <button className="muted" title="Retirer de la liste" onClick={() => data.removeWithUndo((fn) => up((x) => ({ shopping: fn(x.shopping) })), (y) => y.id === s.id, `« ${s.name} » retiré des courses`)}><Trash2 size={14} /></button>
          </div>
        ))}
        {!f.shopping.length && <p className="muted">Liste vide. Astuce : dites à CLARA « ajoute du lait à la liste de courses ».</p>}
      </div>
    </div>
  );
}

function Menu({ f, up, settings, log }) {
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState('');
  const set = (d, k, v) => up((x) => ({ menu: { ...(x.menu || {}), [d]: { ...(x.menu?.[d] || {}), [k]: v } } }));
  const generate = async () => {
    setBusy(true);
    try {
      const out = await askOnce({ model: settings.model, json: true, temperature: 0.8,
        prompt: `Propose des menus équilibrés, simples et variés pour une semaine (déjeuner et dîner), cuisine française du quotidien. ${prefs ? 'Contraintes : ' + prefs : ''}\nRéponds uniquement en JSON : {"Lundi": {"midi": "...", "soir": "..."}, ... jusqu'à "Dimanche"}` });
      const j = parseJson(out);
      if (!j) throw new Error('réponse illisible');
      const menu = {};
      DAYS.forEach((d) => { const v = j[d] || j[d.toLowerCase()]; if (v) menu[d] = { midi: v.midi || v.dejeuner || '', soir: v.soir || v.diner || '' }; });
      up(() => ({ menu }));
      log('CLARA a généré les menus de la semaine');
    } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy(false);
  };
  const today = DAYS[(new Date().getDay() + 6) % 7];
  return (
    <>
      <div className="form-row">
        <input className="field" placeholder="Préférences (ex. végétarien le lundi, rapide en semaine, 4 personnes)…" value={prefs} onChange={(e) => setPrefs(e.target.value)} />
        <button className="btn" onClick={generate} disabled={busy || !settings.model}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Générer avec CLARA</button>
      </div>
      <FridgeMenu f={f} up={up} settings={settings} log={log} />
      <div className="menu-grid">
        {DAYS.map((d) => (
          <div key={d} className={'card' + (d === today ? ' glow' : '')}>
            <b style={{ fontWeight: 500, color: d === today ? 'var(--orange)' : undefined }}>{d}</b>
            <label className="lbl" style={{ marginTop: 10 }}>Midi</label>
            <textarea aria-label={`${d} midi`} className="field" rows={2} value={f.menu[d]?.midi || ''} onChange={(e) => set(d, 'midi', e.target.value)} />
            <label className="lbl" style={{ marginTop: 8 }}>Soir</label>
            <textarea aria-label={`${d} soir`} className="field" rows={2} value={f.menu[d]?.soir || ''} onChange={(e) => set(d, 'soir', e.target.value)} />
          </div>
        ))}
      </div>
    </>
  );
}

export const todayKey = () => localDate();
