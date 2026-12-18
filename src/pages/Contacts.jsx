import { useMemo, useState } from 'react';
import { Contact, Plus, Search, Upload, Mail, Phone, Cake, Trash2, Building2, MapPin, Sparkles, UserPlus } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { PageTitle, Empty } from '../components/ui.jsx';
import { RingGauge } from '../components/HomeBanner.jsx';
import { parseVCard } from '../importers.js';
import { nextBirthday } from './Family.jsx';

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const initials = (n) => (n || '?').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

/** Carnet de contacts (import vCard depuis Google, Outlook, téléphone). */
export default function Contacts({ data, onAsk }) {
  const { contacts, setContacts, removeWithUndo, log } = data;
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const list = useMemo(() => [...contacts].filter((c) => !q || norm([c.name, c.org, ...c.emails, ...c.phones].join(' ')).includes(norm(q)))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr')), [contacts, q]);
  const c = contacts.find((x) => x.id === openId) || list[0]; // la première fiche est ouverte d'office
  const bday = c?.birthday ? nextBirthday(c.birthday) : null;
  const up = (patch) => setContacts((l) => l.map((x) => (x.id === c.id ? { ...x, ...patch } : x)));

  const add = () => {
    const n = { id: uid(), name: 'Nouveau contact', emails: [], phones: [], birthday: '', org: '', notes: '', address: '' };
    setContacts((l) => [n, ...l]);
    setOpenId(n.id);
  };
  const importVcf = async () => {
    let total = 0;
    for (const p of await bridge.fs.pickFiles()) {
      const r = await bridge.fs.read(p);
      if (!r.ok) { alert(r.error); continue; }
      const found = parseVCard(r.text);
      setContacts((l) => {
        const keys = new Set(l.map((x) => norm(x.name) + '|' + (x.emails[0] || '')));
        const fresh = found.filter((x) => !keys.has(norm(x.name) + '|' + (x.emails[0] || '')));
        total += fresh.length;
        return [...l, ...fresh];
      });
    }
    setTimeout(() => { if (total) log(`${total} contact(s) importé(s)`); alert(total ? `${total} contact(s) importé(s).` : 'Aucun nouveau contact trouvé.'); }, 50);
  };
  const toFamily = () => {
    data.setFamily((f) => ({ shopping: [], menu: {}, ...f, members: [...(f?.members || []), { id: uid(), name: c.name, relation: '', birthday: c.birthday || '' }] }));
    alert(`${c.name} a été ajouté(e) à vos proches.`);
  };
  const listField = (key, label, Icon) => (
    <div className="ct-field">
      <label className="lbl"><Icon size={12} /> {label}</label>
      {(c[key].length ? c[key] : ['']).map((v, i) => (
        <input key={i} className="field" value={v} placeholder={label} style={{ marginBottom: 6 }}
          onChange={(e) => up({ [key]: Object.assign([...(c[key].length ? c[key] : [''])], { [i]: e.target.value }).filter((x, j, a) => x || j === a.length - 1) })} />
      ))}
      <button className="pill" onClick={() => up({ [key]: [...c[key], ''] })}><Plus size={11} /> Ajouter</button>
    </div>
  );

  return (
    <div className="page" style={{ paddingBottom: 18 }}>
      <PageTitle icon={Contact} title="Contacts" sub={`${contacts.length} contact(s) · CLARA peut les retrouver pour vous (« quel est le numéro de… »)`}>
        <button className="btn ghost" onClick={importVcf} disabled={!bridge.isDesktop}><Upload size={15} /> Importer (.vcf)</button>
        <button className="btn" onClick={add}><Plus size={16} /> Nouveau</button>
      </PageTitle>
      <div className="notes">
        <div className="card notes-list">
          <div className="search-in" style={{ marginBottom: 10 }}><Search size={14} /><input placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {list.map((x) => (
            <button key={x.id} className={'note-item ct-item' + (x.id === c?.id ? ' active' : '')} onClick={() => setOpenId(x.id)}>
              <span className="ct-av">{initials(x.name)}</span>
              <span style={{ minWidth: 0 }}><b>{x.name}</b><small>{x.org || x.emails[0] || x.phones[0] || ''}</small></span>
            </button>
          ))}
          {!list.length && <p className="muted" style={{ fontSize: 13 }}>{q ? 'Aucun résultat.' : 'Aucun contact. Importez un fichier .vcf exporté depuis Google Contacts, Outlook ou votre téléphone.'}</p>}
        </div>
        {c ? (
          <div className="card note-editor" style={{ overflowY: 'auto' }}>
            <div className="ct-hero">
              <span className="ct-av huge"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" /><path d="M50 0v8M50 92v8M0 50h8M92 50h8" /></svg>{initials(c.name)}</span>
              <div className="ct-id">
                <input className="title-input" aria-label="Nom" value={c.name} onChange={(e) => up({ name: e.target.value })} />
                <p className="muted">{[c.org, c.address].filter(Boolean).join(' · ') || 'Aucune organisation'}</p>
                <div className="ct-do">
                  <button className="btn" disabled={!c.phones[0]} title={c.phones[0] ? `Appeler le ${c.phones[0]} (application Téléphone ou Teams)` : 'Aucun numéro enregistré'} onClick={() => bridge.open(`tel:${c.phones[0].replace(/\s/g, '')}`)}><Phone size={15} /> Appeler</button>
                  <button className="btn ghost" disabled={!c.emails[0]} title={c.emails[0] || 'Aucune adresse enregistrée'} onClick={() => bridge.open(`mailto:${c.emails[0]}`)}><Mail size={15} /> Écrire</button>
                </div>
              </div>
              {bday && <figure className="ct-bday"><RingGauge value={100 - (bday.days / 365) * 100} size={96} label={bday.days ? `J-${bday.days}` : 'Jour J'} tone="var(--orange)" /><figcaption><Cake size={12} /> {new Date('2000' + c.birthday.slice(4) + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</figcaption></figure>}
              <button className="icon-btn ct-del" title="Supprimer" onClick={() => { removeWithUndo(setContacts, (x) => x.id === c.id, `Contact « ${c.name} » supprimé`); setOpenId(null); }}><Trash2 size={15} /></button>
            </div>
            <div className="ct-grid">
              {listField('emails', 'E-mails', Mail)}
              {listField('phones', 'Téléphones', Phone)}
              <div className="ct-field"><label className="lbl"><Building2 size={12} /> Organisation</label><input aria-label="Organisation" className="field" value={c.org} onChange={(e) => up({ org: e.target.value })} /></div>
              <div className="ct-field"><label className="lbl"><Cake size={12} /> Anniversaire</label><input aria-label="Anniversaire" className="field" type="date" value={c.birthday?.startsWith('0000') ? '' : c.birthday} onChange={(e) => up({ birthday: e.target.value })} /></div>
              <div className="ct-field" style={{ gridColumn: '1 / -1' }}><label className="lbl"><MapPin size={12} /> Adresse</label><input aria-label="Adresse" className="field" value={c.address} onChange={(e) => up({ address: e.target.value })} /></div>
              <div className="ct-field" style={{ gridColumn: '1 / -1' }}><label className="lbl">Notes</label><textarea aria-label="Notes" className="field" rows={4} value={c.notes} onChange={(e) => up({ notes: e.target.value })} /></div>
            </div>
            <div className="note-foot">
              <button className="pill" onClick={() => onAsk(`Aide-moi à écrire un message à ${c.name}${c.notes ? ` (contexte : ${c.notes})` : ''} pour : `)}><Sparkles size={12} /> Écrire un message avec CLARA</button>
              <button className="pill" onClick={toFamily}><UserPlus size={12} /> Ajouter à mes proches</button>
            </div>
          </div>
        ) : <div className="card note-editor empty">{contacts.length ? <Empty icon={Contact}>Sélectionnez un contact.</Empty> : <Empty icon={Contact} action="Créer un contact" onAction={add}>Votre carnet d’adresses est vide.</Empty>}</div>}
      </div>
    </div>
  );
}
