import { useMemo, useState } from 'react';
import FormFiller from '../components/FormFiller.jsx';
import { FileStack, Upload, Loader2, Trash2, Bell, BellOff, FolderOpen, Sparkles } from 'lucide-react';
import { bridge, uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { PageTitle, Tabs, Empty } from '../components/ui.jsx';
import { Route, MailPlus, PackageSearch } from 'lucide-react';
import { Procedures, Letters, Parcels } from '../components/AdminTabs.jsx';
import StatusCard from '../components/StatusCard.jsx';
import { loadAttachment } from '../attachments.js';
import { PAPER_TYPES, DUE_KINDS, paperPrompt, normalizePaper, daysLeft, reminderDate, reminderTitle } from '../papers.js';

const euros = (n) => (n == null ? '' : n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }));
const frDate = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Page Papiers : documents, démarches, courriers, colis. */
export default function Papers(props) {
  const { data, settings, setSettings, exportDoc } = props;
  const [tab, setTab] = useState('docs');
  const [draft, setDraft] = useState(null);
  const tabs = (
    <Tabs value={tab} onChange={(t) => { setDraft(null); setTab(t); }} tabs={[
      { id: 'docs', label: 'Documents', icon: FileStack, count: (data.papers || []).length || undefined },
      { id: 'steps', label: 'Démarches', icon: Route, count: (data.procedures || []).length || undefined },
      { id: 'letters', label: 'Courriers', icon: MailPlus, count: (data.letters || []).length || undefined },
      { id: 'parcels', label: 'Colis', icon: PackageSearch, count: (data.parcels || []).filter((p) => p.status !== 'livré' && p.status !== 'retourné').length || undefined },
    ]} />
  );
  if (tab === 'docs') return <Documents {...props} tabs={tabs} />;
  return (
    <div className="page papers">
      <PageTitle icon={FileStack} title="Papiers et échéances" sub="Documents, démarches, courriers et colis, préparés sur ce PC." />
      {tabs}
      {tab === 'steps' && <Procedures data={data} settings={settings} onLetter={(d) => { setDraft(d); setTab('letters'); }} />}
      {tab === 'letters' && <Letters data={data} settings={settings} exportDoc={exportDoc} draft={draft} />}
      {tab === 'parcels' && <Parcels data={data} settings={settings} setSettings={setSettings} />}
    </div>
  );
}

/** Documents et échéances : factures, contrats, garanties lus par l'IA locale, rappels avant l'échéance. */
function Documents({ data, settings, onAsk, tabs }) {
  const { papers = [], setPapers, setReminders, log } = data;
  const [busy, setBusy] = useState(null);
  const [filter, setFilter] = useState('all');
  const before = settings.paperRemindDays ?? 30;

  const list = useMemo(() => [...papers]
    .filter((p) => filter === 'all' || (filter === 'due' ? p.due && daysLeft(p.due) >= 0 : p.type === filter))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')), [papers, filter]);
  const soon = papers.filter((p) => { const d = daysLeft(p.due); return d != null && d >= 0 && d <= before; });

  /** Crée (ou remplace) le rappel d'un papier. */
  const remind = (p, on = true) => {
    const at = on ? reminderDate(p.due, before) : null;
    const rid = at ? uid() : null;
    setReminders((l) => [...l.filter((r) => r.id !== p.reminderId), ...(at ? [{ id: rid, at: at.toISOString(), title: reminderTitle(p), fired: false }] : [])]);
    return rid;
  };

  const add = async () => {
    if (!settings.model) return alert('Choisissez d’abord un modèle d’IA (Paramètres › Modèles).');
    const files = await bridge.fs.pickFiles();
    for (const path of files) {
      const name = path.split(/[\\/]/).pop();
      setBusy(name);
      try {
        const att = await loadAttachment(path);
        let text = att.text;
        if (att.image) { const { ocrImage } = await import('../ocr.js'); text = await ocrImage(att.image); }
        const p = { id: uid(), path, added: Date.now(), ...normalizePaper(parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.1, prompt: paperPrompt(name, text, localDate()) })), name) };
        if (p.due && settings.paperAutoRemind !== false) p.reminderId = remind(p);
        setPapers((l) => [p, ...(l || [])]);
        log?.(`Papier ajouté : ${p.issuer || name}`);
      } catch (e) { alert(`${name} : ${e.message}`); }
    }
    setBusy(null);
  };

  /** Papier fictif, pour voir à quoi sert la page : aucun fichier, aucun rappel. */
  const addExample = () => {
    const due = new Date(); due.setDate(due.getDate() + 21);
    setPapers((l) => [{ id: uid(), added: Date.now(), name: 'Exemple', type: 'assurance', issuer: 'Exemple : Assurance du Phare', subject: 'Assurance habitation', amount: 184.5, date: localDate(), due: localDate(due), dueKind: 'resiliation',
      summary: 'Document fictif, à retirer quand vous voulez. Contrat annuel : pour en changer, prévenir l’assureur avant l’échéance.' }, ...(l || [])]);
  };

  const up = (id, patch) => setPapers((l) => l.map((p) => {
    if (p.id !== id) return p;
    const n = { ...p, ...patch };
    if (('due' in patch || 'dueKind' in patch) && p.reminderId) n.reminderId = remind(n);
    return n;
  }));
  const del = (p) => {
    if (!window.confirm(`Retirer « ${p.issuer || p.name} » de vos papiers ?\nLe fichier sur le disque n’est pas supprimé.`)) return;
    setReminders((l) => l.filter((r) => r.id !== p.reminderId));
    setPapers((l) => l.filter((x) => x.id !== p.id));
  };

  return (
    <div className="page papers">
      <PageTitle icon={FileStack} title="Papiers et échéances" sub="Factures, contrats, garanties : CLARA lit le document sur ce PC et vous prévient avant l’échéance.">
        <button className="btn" onClick={add} disabled={!!busy}>{busy ? <Loader2 size={15} className="spin" /> : <Upload size={15} />} Ajouter des papiers</button>
      </PageTitle>
      {tabs}
      {busy && <p className="muted" role="status">Lecture de « {busy} »…</p>}
      <FormFiller data={data} settings={settings} />
      {soon.length > 0 && (
        <div style={{ marginBottom: 14 }}><StatusCard level="warn" title={`${soon.length} échéance${soon.length > 1 ? 's' : ''} dans les ${before} jours`}>
          {soon.map((p) => `${p.issuer || p.name} (${frDate(p.due)})`).join(' · ')}</StatusCard></div>
      )}
      <div className="pchips" style={{ marginBottom: 12 }}>
        {[['all', 'Tous'], ['due', 'Avec échéance'], ...Object.entries(PAPER_TYPES)].filter(([id]) => id === 'all' || id === 'due' || papers.some((p) => p.type === id))
          .map(([id, l]) => <button key={id} className={'pchip' + (filter === id ? ' on' : '')} onClick={() => setFilter(id)}>{l}</button>)}
      </div>
      {!papers.length && !busy && (
        <div className="card"><Empty icon={FileStack} action="Choisir des fichiers" onAction={add}
          more={<button className="btn ghost" onClick={addExample}>Voir un exemple</button>}>Déposez ici vos factures, contrats d’assurance, abonnements ou tickets de garantie (PDF, Word, photo).</Empty>
          <p className="muted" style={{ textAlign: 'center' }}>Tout reste sur ce PC. Les documents scannés sont lus par Strata, si son modèle voit les images.</p></div>
      )}
      <div className="paper-list">
        {list.map((p) => {
          const left = daysLeft(p.due);
          const lvl = left == null ? '' : left < 0 ? 'past' : left <= 7 ? 'alert' : left <= before ? 'warn' : 'ok';
          return (
            <article key={p.id} className={'card paper ' + lvl}>
              <div className="paper-head">
                <span className="pill">{PAPER_TYPES[p.type]}</span>
                <b>{p.issuer || p.name}</b>
                {p.amount != null && <span className="paper-amount">{euros(p.amount)}</span>}
                <span className="right" style={{ display: 'flex', gap: 4 }}>
                  {p.path && <button className="icon-btn" title="Ouvrir le document" onClick={() => bridge.open(p.path)}><FolderOpen size={15} /></button>}
                  <button className="icon-btn" title="Résumer et conseiller" onClick={() => onAsk(`Voici un de mes papiers : ${p.issuer} — ${p.subject}. ${p.summary} Échéance : ${frDate(p.due)}. Que dois-je faire, et y a-t-il des points d’attention ?`)}><Sparkles size={15} /></button>
                  <button className="icon-btn" title="Retirer" onClick={() => del(p)}><Trash2 size={15} /></button>
                </span>
              </div>
              {p.subject && <div className="muted" style={{ fontSize: 13 }}>{p.subject}{p.date ? ` · ${frDate(p.date)}` : ''}</div>}
              {p.summary && <p style={{ fontSize: 13.5, margin: '8px 0' }}>{p.summary}</p>}
              <div className="paper-due">
                <select className="field" value={p.dueKind || ''} onChange={(e) => up(p.id, { dueKind: e.target.value || null })} aria-label="Nature de l’échéance">
                  <option value="">Échéance</option>
                  {Object.entries(DUE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <input className="field" type="date" value={p.due || ''} onChange={(e) => up(p.id, { due: e.target.value || null })} aria-label="Date d’échéance" />
                {left != null && <span className={'due-left ' + lvl}>{left < 0 ? 'dépassée' : left === 0 ? 'aujourd’hui' : `dans ${left} j`}</span>}
                {p.due && left >= 0 && (
                  <button className="btn ghost sm" onClick={() => up(p.id, { reminderId: p.reminderId ? (remind(p, false), null) : remind(p) })}
                    title={p.reminderId ? 'Retirer le rappel' : `Rappel ${before} jours avant`}>
                    {p.reminderId ? <><Bell size={14} /> Rappel prévu</> : <><BellOff size={14} /> Pas de rappel</>}</button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
