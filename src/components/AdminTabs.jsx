import { useState } from 'react';
import { Route, Plus, Trash2, Check, ListTodo, MailPlus, Sparkles, Loader2, FileDown, PackageSearch, ExternalLink, RefreshCw, UserRound } from 'lucide-react';
import { bridge, uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { Switch } from './ui.jsx';
import StatusCard from './StatusCard.jsx';
import { PROCEDURES, makeProcedure, moveProcedure, procedurePrompt, parseProcedure, procedureTasks, LETTERS, letterPrompt, cleanLetter, letterMarkdown, missingIn,
  PARCEL_STATUS, setParcelStatus, parcelAlerts, scanParcels, trackingUrl } from '../admin.js';

const frDate = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Démarches : étapes datées d'un événement de la vie, courriers liés, envoi vers les tâches. */
export function Procedures({ data, settings, onLetter }) {
  const { procedures = [], setProcedures } = data;
  const [kind, setKind] = useState('demenagement');
  const [subject, setSubject] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const up = (id, fn) => setProcedures((l) => l.map((p) => (p.id === id ? fn(p) : p)));
  const add = async () => {
    let p = null;
    if (kind !== 'autre') p = makeProcedure(kind, date);
    else {
      setBusy(true);
      try { p = parseProcedure(parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.2, prompt: procedurePrompt(subject, date, localDate()) })), subject, date); } catch (e) { alert('Erreur IA : ' + e.message); }
      setBusy(false);
      if (!p) return;
    }
    if (!p) return;
    setProcedures((l) => [p, ...(l || [])]);
    data.log(`Démarche créée : ${p.title}`);
    setSubject('');
  };
  const toTasks = (p) => { data.setTasks((l) => [...procedureTasks(p), ...l]); up(p.id, (x) => ({ ...x, inTasks: true })); data.log(`Démarche « ${p.title} » ajoutée aux tâches`); };
  const today = localDate();
  return (
    <>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><Route size={18} className="ic" /><h3>Nouvelle démarche</h3></div>
        <div className="form-row" style={{ flexWrap: 'wrap' }}>
          <select className="field" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type de démarche">
            {Object.entries(PROCEDURES).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
            <option value="autre">Autre (étapes proposées par CLARA)</option>
          </select>
          {kind === 'autre' && <input className="field" placeholder="Ex. créer une micro-entreprise" value={subject} onChange={(e) => setSubject(e.target.value)} />}
          <input className="field small" type="date" title={PROCEDURES[kind]?.dateLabel || 'Date prévue'} aria-label="Date de la démarche" value={date} onChange={(e) => setDate(e.target.value)} style={{ flexBasis: 170 }} />
          <button className="btn" onClick={add} disabled={busy || !date || (kind === 'autre' && (!subject.trim() || !settings.model))}>{busy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />} Créer la démarche</button>
        </div>
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>{PROCEDURES[kind]?.dateLabel || 'Date prévue'} : les étapes sont placées avant et après. Les délais sont indicatifs et peuvent changer : vérifiez-les sur service-public.fr.</p>
      </section>
      {procedures.map((p) => {
        const done = p.steps.filter((s) => s.done).length;
        return (
          <section key={p.id} className="card procedure" style={{ marginBottom: 16 }}>
            <div className="card-head"><Route size={18} className="ic" /><h3>{p.title}</h3><span className="pill">{done}/{p.steps.length}</span>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
                <input className="field small" type="date" aria-label={`Date de ${p.title}`} value={p.date} onChange={(e) => up(p.id, (x) => moveProcedure(x, e.target.value))} style={{ width: 150 }} />
                <button className="pill" onClick={() => toTasks(p)} disabled={p.inTasks || done === p.steps.length}><ListTodo size={12} /> {p.inTasks ? 'Dans vos tâches' : 'Mettre dans mes tâches'}</button>
                <button className="icon-btn" title="Supprimer la démarche" onClick={() => data.removeWithUndo(setProcedures, (x) => x.id === p.id, `Démarche « ${p.title} » supprimée`)}><Trash2 size={14} /></button>
              </div></div>
            {p.ai && <p className="muted" style={{ fontSize: 12.5 }}>Étapes proposées par l’IA : vérifiez-les avant de vous y fier.</p>}
            <div className="list">
              {p.steps.map((s) => (
                <div key={s.id} className={'item' + (s.done ? ' done' : '')} style={{ alignItems: 'flex-start' }}>
                  <button className={'check' + (s.done ? ' on' : '')} aria-label={`Fait : ${s.title}`} onClick={() => up(p.id, (x) => ({ ...x, steps: x.steps.map((y) => (y.id === s.id ? { ...y, done: !y.done } : y)) }))}>{s.done && <Check size={14} strokeWidth={3} />}</button>
                  <span className="txt">{s.title}<br /><small className="muted">{s.detail}</small></span>
                  <small style={{ whiteSpace: 'nowrap', color: !s.done && s.due < today ? 'var(--red)' : 'var(--muted)' }}>{frDate(s.due)}</small>
                  {s.letter && <button className="pill" onClick={() => onLetter({ type: s.letter, facts: `${p.title}, ${frDate(p.date)}. ${s.title}.` })}><MailPlus size={12} /> Courrier</button>}
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {!procedures.length && <p className="muted">Déménagement, naissance, décès, achat immobilier… CLARA prépare la liste des étapes avec leurs dates, et vous prévient à l’approche de chacune.</p>}
    </>
  );
}

/** Courriers : modèle + faits → texte rédigé par l'IA locale, modifiable, export Word / PDF. */
export function Letters({ data, settings, exportDoc, draft }) {
  const { letters = [], setLetters, letterSender = {}, setLetterSender } = data;
  const blank = (d = {}) => ({ id: null, type: 'resiliation', recipient: '', address: '', ref: '', body: '', facts: '', date: localDate(), ...d, object: LETTERS[d.type || 'resiliation'].object, registered: !!LETTERS[d.type || 'resiliation'].registered });
  const [l, setL] = useState(() => blank(draft || {}));
  const [busy, setBusy] = useState(false);
  const set = (p) => setL((x) => ({ ...x, ...p }));
  const sender = { name: settings.userName || '', address: '', city: '', email: '', phone: '', ...letterSender };
  const fromContact = (name) => { const c = (data.contacts || []).find((x) => x.name === name); set({ recipient: name, ...(c?.address ? { address: c.address } : {}) }); };
  const fromPaper = (id) => { const p = (data.papers || []).find((x) => x.id === id); if (p) set({ recipient: p.issuer || p.name, facts: `${l.facts ? l.facts + '\n' : ''}${p.subject || ''}. ${p.summary || ''}`.trim() }); };
  const write = async () => {
    setBusy(true);
    try { set({ body: cleanLetter(await askOnce({ model: settings.model, temperature: 0.3, prompt: letterPrompt(l.type, l, localDate()) })) }); } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy(false);
  };
  const save = () => {
    const x = { ...l, id: l.id || uid(), updated: Date.now() };
    setLetters((list) => [x, ...(list || []).filter((y) => y.id !== x.id)].slice(0, 200));
    setL(x); data.log(`Courrier enregistré : ${x.object}`);
  };
  const missing = missingIn(l, sender);
  return (
    <>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><UserRound size={18} className="ic" /><h3>Vos coordonnées</h3></div>
        <div className="form-row" style={{ flexWrap: 'wrap', marginBottom: 0 }}>
          {[['name', 'Nom complet'], ['address', 'Adresse, code postal et ville'], ['city', 'Fait à (ville)'], ['email', 'E-mail'], ['phone', 'Téléphone']].map(([k, label]) => (
            <input key={k} className="field" style={{ flex: k === 'address' ? '2 1 300px' : '1 1 160px' }} placeholder={label} aria-label={label} value={sender[k]} onChange={(e) => setLetterSender((x) => ({ ...x, [k]: e.target.value }))} />
          ))}
        </div>
      </section>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><MailPlus size={18} className="ic" /><h3>{l.id ? 'Modifier le courrier' : 'Nouveau courrier'}</h3>
          {l.id && <button className="pill" style={{ marginLeft: 'auto' }} onClick={() => setL(blank())}><Plus size={12} /> Nouveau</button>}</div>
        <div className="form-row" style={{ flexWrap: 'wrap' }}>
          <select className="field" value={l.type} aria-label="Type de courrier" onChange={(e) => set({ type: e.target.value, object: LETTERS[e.target.value].object, registered: !!LETTERS[e.target.value].registered })}>
            {Object.entries(LETTERS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select>
          {(data.contacts || []).length > 0 && <select className="field" value="" aria-label="Depuis un contact" onChange={(e) => fromContact(e.target.value)}><option value="">Depuis un contact…</option>{data.contacts.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</select>}
          {(data.papers || []).length > 0 && <select className="field" value="" aria-label="Depuis un papier" onChange={(e) => fromPaper(e.target.value)}><option value="">Depuis un de mes papiers…</option>{data.papers.map((p) => <option key={p.id} value={p.id}>{p.issuer || p.name}</option>)}</select>}
        </div>
        <div className="form-row">
          <input className="field" placeholder="Destinataire" value={l.recipient} onChange={(e) => set({ recipient: e.target.value })} />
          <input className="field" placeholder="Adresse du destinataire" value={l.address} onChange={(e) => set({ address: e.target.value })} />
          <input className="field" placeholder="Référence (n° client, contrat…)" value={l.ref} onChange={(e) => set({ ref: e.target.value })} />
        </div>
        <input className="field" style={{ width: '100%', marginBottom: 10 }} aria-label="Objet" value={l.object} onChange={(e) => set({ object: e.target.value })} />
        <textarea className="field" rows={3} style={{ width: '100%', marginBottom: 10 }} placeholder={LETTERS[l.type].hint} aria-label="Faits" value={l.facts} onChange={(e) => set({ facts: e.target.value })} />
        <button className="btn" onClick={write} disabled={busy || !settings.model || l.facts.trim().length < 5}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {l.body ? 'Réécrire avec CLARA' : 'Rédiger avec CLARA'}</button>
        <textarea className="field" rows={14} style={{ width: '100%', margin: '12px 0' }} placeholder="Le texte du courrier apparaît ici. Vous pouvez aussi l’écrire vous-même." aria-label="Texte du courrier" value={l.body} onChange={(e) => set({ body: e.target.value })} />
        <div className="opt" style={{ borderBottom: 0 }}><div><b>Lettre recommandée avec accusé de réception</b><small>La mention est ajoutée au courrier. CLARA n’envoie rien : vous l’imprimez ou l’envoyez vous-même.</small></div><Switch label="Lettre recommandée avec accusé de réception" on={l.registered} onChange={(v) => set({ registered: v })} /></div>
        {l.body && missing.length > 0 && <p className="muted" style={{ color: 'var(--orange)' }}>À compléter avant l’envoi : {missing.join(', ')}.</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={save} disabled={!l.body.trim()}><Check size={15} /> Enregistrer</button>
          <button className="btn ghost" onClick={() => exportDoc(l.object, letterMarkdown(l, sender))} disabled={!l.body.trim()}><FileDown size={15} /> Word ou PDF</button>
        </div>
        <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>Relisez toujours le texte. Pour un litige important, demandez conseil à un professionnel (point-justice, association de consommateurs, avocat).</p>
      </section>
      {letters.length > 0 && <section className="card"><div className="card-head"><h3>Mes courriers</h3></div><div className="list">
        {letters.map((x) => <div key={x.id} className="item"><button className="txt" style={{ textAlign: 'left' }} onClick={() => setL({ ...blank({ type: x.type }), ...x })}>{x.object}<br /><small className="muted">{x.recipient || 'Sans destinataire'} · {frDate(x.date)}</small></button>
          <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(setLetters, (y) => y.id === x.id, 'Courrier supprimé')}><Trash2 size={14} /></button></div>)}
      </div></section>}
    </>
  );
}

/** Colis repérés dans les mails (lecture seule) ou ajoutés à la main ; délais de retour et de garantie. */
export function Parcels({ data, settings, setSettings }) {
  const { parcels = [], setParcels } = data;
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [n, setN] = useState({ merchant: '', item: '', status: 'commandé' });
  const up = (id, patch) => setParcels((l) => l.map((p) => (p.id === id ? (patch.status ? setParcelStatus(p, patch.status) : { ...p, ...patch }) : p)));
  const scan = async () => {
    setBusy('Lecture des mails…'); setMsg('');
    try { const r = await scanParcels(bridge.mail, parcels, 80, (i, t) => setBusy(`Mail ${i}/${t}…`)); setParcels(r.apply); setMsg(r.found.length ? `${r.found.length} mail(s) de commande lu(s).` : 'Aucune nouvelle commande dans les derniers mails.'); } catch (e) { setMsg('Lecture impossible : ' + e.message); }
    setBusy('');
  };
  const add = () => { setParcels((l) => [setParcelStatus({ id: uid(), ...n, merchant: n.merchant.trim() || 'Achat', item: n.item.trim(), ordered: localDate(), uids: [] }, n.status), ...(l || [])]); setN({ merchant: '', item: '', status: 'commandé' }); };
  const alerts = parcelAlerts(parcels);
  const mail = !!settings.mail?.user;
  return (
    <>
      {alerts.length > 0 && <div style={{ marginBottom: 14 }}><StatusCard level="warn" title="Délais à surveiller">{alerts.map((a) => a.text).join(' · ')}</StatusCard></div>}
      <section className="card">
        <div className="card-head"><PackageSearch size={18} className="ic" /><h3>Colis, retours et garanties</h3>
          <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={scan} disabled={!mail || !!busy} title={mail ? '' : 'Configurez d’abord la page Mails'}>{busy ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />} {busy || 'Chercher dans mes mails'}</button></div>
        {msg && <p className="muted" role="status">{msg}</p>}
        {mail && <div className="opt"><div><b>Chercher une fois par jour</b><small>Vos mails sont seulement lus, sur ce PC. Rien n’est envoyé ni modifié.</small></div><Switch label="Chercher une fois par jour" on={settings.parcelScan === true} onChange={(v) => setSettings((s) => ({ ...s, parcelScan: v }))} /></div>}
        <div className="form-row">
          <input className="field" placeholder="Marchand" value={n.merchant} onChange={(e) => setN({ ...n, merchant: e.target.value })} />
          <input className="field" placeholder="Article acheté" value={n.item} onChange={(e) => setN({ ...n, item: e.target.value })} />
          <select className="field small" aria-label="Statut du colis" value={n.status} onChange={(e) => setN({ ...n, status: e.target.value })}>{PARCEL_STATUS.map((s) => <option key={s}>{s}</option>)}</select>
          <button className="btn" onClick={add} disabled={!n.item.trim()}><Plus size={15} /> Ajouter</button>
        </div>
        <div className="list">
          {parcels.map((p) => (
            <div key={p.id} className="item parcel" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <span className="txt" style={{ flex: '1 1 260px' }}><b>{p.item}</b><br /><small className="muted">{p.merchant}{p.order ? ` · commande ${p.order}` : ''}{p.carrier ? ` · ${p.carrier} ${p.tracking}` : ''} · {frDate(p.ordered)}</small></span>
              {p.status === 'livré' && <>
                <label className="muted" style={{ fontSize: 11.5 }}>Retour jusqu’au<br /><input className="field small" type="date" style={{ width: 140 }} value={p.returnUntil || ''} onChange={(e) => up(p.id, { returnUntil: e.target.value })} /></label>
                <label className="muted" style={{ fontSize: 11.5 }}>Garantie jusqu’au<br /><input className="field small" type="date" style={{ width: 140 }} value={p.warrantyUntil || ''} onChange={(e) => up(p.id, { warrantyUntil: e.target.value })} /></label>
                <button className={'pill' + (p.kept ? ' ok' : '')} title="Ne plus rappeler le délai de retour" onClick={() => up(p.id, { kept: !p.kept })}><Check size={12} /> {p.kept ? 'Gardé' : 'Je garde'}</button></>}
              <select className="field small" aria-label={`Statut de ${p.item}`} style={{ width: 130 }} value={p.status} onChange={(e) => up(p.id, { status: e.target.value })}>{PARCEL_STATUS.map((s) => <option key={s}>{s}</option>)}</select>
              {trackingUrl(p) && <button className="icon-btn" title={`Suivi sur le site de ${p.carrier}`} onClick={() => bridge.open(trackingUrl(p))}><ExternalLink size={14} /></button>}
              <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(setParcels, (x) => x.id === p.id, 'Colis retiré')}><Trash2 size={14} /></button>
            </div>
          ))}
          {!parcels.length && <p className="muted">CLARA repère vos commandes dans vos mails et vous prévient 3 jours avant la fin du délai de retour, puis 30 jours avant la fin de la garantie.</p>}
        </div>
        <p className="muted" style={{ fontSize: 12.5 }}>Par défaut : 14 jours de rétractation pour un achat en ligne et 2 ans de garantie légale pour un produit neuf. Des exceptions existent ; corrigez les dates si besoin.</p>
      </section>
    </>
  );
}
