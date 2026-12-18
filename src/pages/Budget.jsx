import { useMemo, useState } from 'react';
import { Wallet, Plus, Trash2, Upload, Sparkles, Loader2, ChevronLeft, ChevronRight, TrendingDown, TrendingUp, PiggyBank } from 'lucide-react';
import { bridge, uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { CATEGORIES, parseBankCsv } from '../budgetCsv.js';
import { recurringOverview } from '../recurring.js';
import { Repeat, Plus as PlusIc, EyeOff } from 'lucide-react';

const eur = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

/** Budget (onglet de Maison & Famille) : opérations, catégories, plafonds, import CSV et analyse par CLARA. */
export default function Budget({ data, settings, onAsk }) {
  const { budget, setBudget } = data;
  const b = { transactions: [], limits: {}, ...budget };
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const [f, setF] = useState({ date: localDate(), label: '', amount: '', category: 'Courses', income: false });
  const [busy, setBusy] = useState(false);

  const tx = useMemo(() => b.transactions.filter((t) => t.date.startsWith(month)).sort((x, y) => y.date.localeCompare(x.date)), [b.transactions, month]);
  const income = tx.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const spent = -tx.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
  const byCat = CATEGORIES.map((c) => ({ c, v: -tx.filter((t) => t.amount < 0 && t.category === c).reduce((s, t) => s + t.amount, 0), limit: b.limits[c] }))
    .filter((x) => x.v > 0 || x.limit).sort((x, y) => y.v - x.v);
  const maxCat = Math.max(1, ...byCat.map((x) => Math.max(x.v, x.limit || 0)));
  const up = (fn) => setBudget((prev) => fn({ transactions: [], limits: {}, ...prev }));

  const shift = (n) => { const d = new Date(month + '-15'); d.setMonth(d.getMonth() + n); setMonth(localDate(d).slice(0, 7)); };
  const add = () => {
    const amount = Math.abs(Number(String(f.amount).replace(',', '.'))) * (f.income ? 1 : -1);
    if (!f.label.trim() || !amount) return;
    up((x) => ({ ...x, transactions: [{ id: uid(), date: f.date, label: f.label.trim(), amount, category: f.income ? 'Revenus' : f.category }, ...x.transactions] }));
    setF({ ...f, label: '', amount: '' });
  };
  const importCsv = async () => {
    for (const p of await bridge.fs.pickFiles()) {
      const r = await bridge.fs.read(p);
      if (!r.ok || r.kind !== 'text') { alert(r.error || 'Choisissez un fichier CSV.'); continue; }
      const rows = parseBankCsv(r.text);
      if (!rows.length) { alert('Aucune opération reconnue dans ce fichier (colonnes date / libellé / montant attendues).'); continue; }
      const seen = new Set(b.transactions.map((t) => `${t.date}|${t.label}|${t.amount}`));
      const fresh = rows.filter((t) => !seen.has(`${t.date}|${t.label}|${t.amount}`));
      up((x) => ({ ...x, transactions: [...fresh, ...x.transactions] }));
      alert(`${fresh.length} opération(s) importée(s)${rows.length - fresh.length ? ` (${rows.length - fresh.length} doublon(s) ignoré(s))` : ''}.`);
      if (fresh.length) setMonth(fresh[0].date.slice(0, 7));
    }
  };
  const categorize = async () => {
    const todo = b.transactions.filter((t) => t.category === 'Autre' && t.amount < 0).slice(0, 60);
    if (!todo.length) return alert('Toutes les dépenses ont déjà une catégorie.');
    setBusy(true);
    try {
      const out = await askOnce({ model: settings.model, json: true,
        prompt: `Catégorise ces dépenses parmi : ${CATEGORIES.join(', ')}.\n${todo.map((t) => `${t.id} : ${t.label}`).join('\n')}\nRéponds en JSON : {"<id>": "<catégorie>"}` });
      const map = parseJson(out) || {};
      up((x) => ({ ...x, transactions: x.transactions.map((t) => (map[t.id] && CATEGORIES.includes(map[t.id]) ? { ...t, category: map[t.id] } : t)) }));
    } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy(false);
  };
  const rec = useMemo(() => recurringOverview(b.transactions, data.subscriptions || []), [b.transactions, data.subscriptions]);
  const track = (x) => data.setSubscriptions?.((l) => [...(l || []), { id: uid(), service: x.name.slice(0, 40), amount: x.monthly, period: 'mensuel', next: '', from: 'relevé bancaire', seen: Date.now() }]);
  const untrack = (x) => data.setSubscriptions?.((l) => l.map((s) => (s.id === x.id ? { ...s, ignored: true } : s)));
  const monthLabel = new Date(month + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  return (
    <>
      <div className="budget-top">
        <button className="icon-btn" onClick={() => shift(-1)} title="Mois précédent"><ChevronLeft size={16} /></button>
        <b style={{ textTransform: 'capitalize', minWidth: 150, textAlign: 'center' }}>{monthLabel}</b>
        <button className="icon-btn" onClick={() => shift(1)} title="Mois suivant"><ChevronRight size={16} /></button>
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={importCsv} disabled={!bridge.isDesktop}><Upload size={15} /> Importer un relevé CSV</button>
        <button className="btn ghost" onClick={categorize} disabled={busy || !settings.model}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Catégoriser avec CLARA</button>
        <button className="btn" disabled={!tx.length} onClick={() => onAsk(`Voici mon budget de ${monthLabel} : revenus ${eur(income)}, dépenses ${eur(spent)}. Par catégorie : ${byCat.map((x) => `${x.c} ${eur(x.v)}${x.limit ? ` (plafond ${eur(x.limit)})` : ''}`).join(', ')}. Analyse mes dépenses et propose 3 pistes d'économies réalistes.`)}>
          <Sparkles size={15} /> Analyse</button>
      </div>
      <div className="stat-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
        <div className="card stat-tile"><span className="ci-box"><TrendingUp size={22} /></span><div><div className="stat-num">{eur(income)}</div><div className="stat-lbl">revenus</div></div></div>
        <div className="card stat-tile"><span className="ci-box"><TrendingDown size={22} /></span><div><div className="stat-num">{eur(spent)}</div><div className="stat-lbl">dépenses</div></div></div>
        <div className="card stat-tile"><span className="ci-box"><PiggyBank size={22} /></span><div><div className="stat-num" style={{ color: income - spent < 0 ? 'var(--red)' : undefined }}>{eur(income - spent)}</div><div className="stat-lbl">solde du mois</div></div></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.2fr)', gap: 16 }}>
        <section className="card">
          <div className="card-head"><Wallet size={18} className="ic" /><h3>Dépenses par catégorie</h3></div>
          {byCat.map((x) => (
            <div key={x.c} className="cat-row" title={x.limit ? `${eur(x.v)} sur ${eur(x.limit)}` : eur(x.v)}>
              <span>{x.c}</span>
              <div className="cat-bar"><i className={x.limit && x.v > x.limit ? 'over' : ''} style={{ width: `${(x.v / maxCat) * 100}%` }} />{x.limit ? <em style={{ left: `${(x.limit / maxCat) * 100}%` }} /> : null}</div>
              <b>{eur(x.v)}</b>
              <input className="inline-edit cat-limit" placeholder="plafond" value={x.limit || ''} onChange={(e) => up((y) => ({ ...y, limits: { ...y.limits, [x.c]: Number(e.target.value.replace(',', '.')) || undefined } }))} />
            </div>
          ))}
          {!byCat.length && <p className="muted" style={{ fontSize: 13 }}>Aucune dépense ce mois-ci.</p>}
        </section>
        <section className="card">
          <div className="card-head"><Plus size={18} className="ic" /><h3>Opérations</h3></div>
          <div className="form-row">
            <input aria-label="Date de l'opération" className="field small" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} style={{ flexBasis: 150 }} />
            <input className="field" placeholder="Libellé" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
            <input className="field small" placeholder="Montant" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} style={{ flexBasis: 100 }} onKeyDown={(e) => e.key === 'Enter' && add()} />
          </div>
          <div className="form-row">
            <select aria-label="Catégorie" className="field" value={f.income ? 'Revenus' : f.category} onChange={(e) => setF({ ...f, category: e.target.value, income: e.target.value === 'Revenus' })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button className="btn" onClick={add}><Plus size={15} /> Ajouter</button>
          </div>
          <div className="list" style={{ maxHeight: 340, overflowY: 'auto' }}>
            {tx.map((t) => (
              <div key={t.id} className="item" style={{ padding: '8px 12px' }}>
                <span className="muted" style={{ width: 46, fontSize: 12 }}>{t.date.slice(8)}/{t.date.slice(5, 7)}</span>
                <span className="txt" style={{ fontSize: 13 }}>{t.label}</span>
                <select aria-label={`Catégorie de ${t.label}`} className="cat-select" value={t.category} onChange={(e) => up((x) => ({ ...x, transactions: x.transactions.map((y) => (y.id === t.id ? { ...y, category: e.target.value } : y)) }))}>
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
                <b style={{ color: t.amount > 0 ? 'var(--green)' : 'var(--text)', minWidth: 90, textAlign: 'right' }}>{eur(t.amount)}</b>
                <button className="muted" title="Supprimer l'opération" onClick={() => data.removeWithUndo((fn) => up((x) => ({ ...x, transactions: fn(x.transactions) })), (y) => y.id === t.id, `Opération « ${t.label} » supprimée`)}><Trash2 size={14} /></button>
              </div>
            ))}
            {!tx.length && <p className="muted" style={{ fontSize: 13 }}>Ajoutez une opération ou importez le relevé CSV de votre banque (tout reste sur ce PC).</p>}
          </div>
        </section>
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-head"><Repeat size={18} className="ic" /><h3>Abonnements et dépenses récurrentes</h3>
          <span className="muted" style={{ marginLeft: 'auto', fontSize: 13 }}>≈ <b>{eur(rec.monthly)}</b> / mois · <b>{eur(rec.yearly)}</b> / an</span></div>
        <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>Abonnements trouvés dans vos mails (Mails › Abonnements) et prélèvements qui reviennent chaque mois dans vos relevés. L’économie indiquée est ce que vous gagneriez sur un an en résiliant.</p>
        <div className="list">
          {rec.items.map((x) => (
            <div key={x.id} className="item rec-row">
              <span className="txt"><b>{x.name}</b> <span className="chip">{x.source === 'mail' ? (x.bank ? 'mail + relevé' : 'mail') : 'relevé'}</span>{x.next ? <small className="muted"> · prochain le {new Date(x.next + 'T12:00').toLocaleDateString('fr-FR')}</small> : null}</span>
              <span>{x.monthly != null ? eur(x.monthly) : '—'} <small className="muted">/ mois</small></span>
              <span className="muted rec-save">{x.monthly ? `−${eur(x.monthly * 12)} / an si résilié` : ''}</span>
              {x.source === 'banque'
                ? <button className="pill" title="Suivre comme abonnement" onClick={() => track(x)} disabled={!data.setSubscriptions}><PlusIc size={12} /> Suivre</button>
                : <button className="muted" title="Ne plus suivre" onClick={() => untrack(x)}><EyeOff size={14} /></button>}
            </div>
          ))}
          {!rec.items.length && <p className="muted" style={{ fontSize: 13 }}>Rien de récurrent pour l’instant : importez au moins deux mois de relevés, ou cherchez vos abonnements dans Mails.</p>}
        </div>
      </section>
    </>
  );
}
