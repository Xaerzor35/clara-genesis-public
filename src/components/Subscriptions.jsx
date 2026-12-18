import { useState } from 'react';
import { Repeat, Loader2, Search, Trash2, EyeOff, Eye, AlarmClockPlus } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { askOnce } from '../ai.js';
import { isSubscriptionMail, subscriptionPrompt, parseSubscription, mergeSubscription, monthlyTotal } from '../mailSort.js';

const eur = (n) => (n == null ? '—' : n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }));
const PER = { mensuel: '/ mois', annuel: '/ an', hebdomadaire: '/ sem.' };

/** Abonnements repérés dans les mails (lecture seule) : montant, périodicité, prochaine échéance, rappel. */
export default function Subscriptions({ data, settings, list }) {
  const subs = data.subscriptions || [];
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const scan = async () => {
    const cands = (list || []).filter(isSubscriptionMail).slice(0, 12);
    if (!cands.length) { setMsg('Aucun mail ne ressemble à une facture ou un abonnement parmi les derniers reçus.'); return; }
    let found = 0; let cur = subs;
    for (const [i, m] of cands.entries()) {
      setBusy(`Lecture ${i + 1}/${cands.length} : ${m.subject}`);
      const r = await bridge.mail.read(m.uid);
      if (!r.ok) continue;
      try {
        const sub = parseSubscription(await askOnce({ model: settings.fastModel || settings.model, prompt: subscriptionPrompt({ ...m, ...r }), json: true, temperature: 0.1 }), { ...m, ...r });
        if (sub) { cur = mergeSubscription(cur, sub, uid); found++; }
      } catch { /* mail suivant */ }
    }
    data.setSubscriptions(cur);
    setBusy('');
    setMsg(`${cands.length} mail(s) analysé(s), ${found} abonnement(s) reconnu(s). Rien n’a été envoyé ni modifié dans votre boîte.`);
  };
  const upd = (id, patch) => data.setSubscriptions((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const remind = (s) => {
    const d = new Date(s.next + 'T09:00'); d.setDate(d.getDate() - 2);
    data.setReminders((r) => [...r, { id: uid(), at: d.toISOString(), title: `Renouvellement ${s.service} (${eur(s.amount)}) le ${new Date(s.next + 'T12:00').toLocaleDateString('fr-FR')}`, fired: false }]);
    data.log(`Rappel de renouvellement : ${s.service}`);
    setMsg(`Rappel programmé 2 jours avant le renouvellement de ${s.service}.`);
  };

  return (
    <section className="card">
      <div className="card-head"><Repeat size={18} className="ic" /><h3>Mes abonnements</h3>
        <span className="muted" style={{ marginLeft: 'auto', fontSize: 13 }}>≈ <b>{eur(monthlyTotal(subs))}</b> par mois</span></div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>CLARA lit les factures et confirmations de paiement parmi vos derniers mails, avec le modèle local, et prévient avant chaque renouvellement. Elle ne résilie rien : c’est à vous de le faire chez le fournisseur.</p>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
        <button className="btn" onClick={scan} disabled={!!busy || !list?.length || !settings.model}><Search size={15} /> Chercher dans mes mails</button>
        {busy && <span className="muted" style={{ fontSize: 12 }}><Loader2 size={13} className="spin" /> {busy}</span>}
      </div>
      <div className="list">
        {subs.map((s) => (
          <div key={s.id} className={'item sub-row' + (s.ignored ? ' off' : '')}>
            <span className="txt"><b>{s.service}</b> <small className="muted">{s.from}</small></span>
            <span>{eur(s.amount)} <small className="muted">{PER[s.period] || ''}</small></span>
            <span className="muted" style={{ minWidth: 120 }}>{s.next ? `le ${new Date(s.next + 'T12:00').toLocaleDateString('fr-FR')}` : 'date inconnue'}</span>
            <button className="muted" title="Rappel 2 jours avant" disabled={!s.next || s.ignored} onClick={() => remind(s)}><AlarmClockPlus size={15} /></button>
            <button className="muted" title={s.ignored ? 'Suivre à nouveau' : 'Ne plus suivre (résilié, pas un abonnement…)'} onClick={() => upd(s.id, { ignored: !s.ignored })}>{s.ignored ? <Eye size={15} /> : <EyeOff size={15} />}</button>
            <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(data.setSubscriptions, (x) => x.id === s.id, `${s.service} retiré des abonnements`)}><Trash2 size={15} /></button>
          </div>
        ))}
        {!subs.length && <p className="muted">Aucun abonnement suivi pour l’instant.</p>}
      </div>
      {msg && <p className="muted" role="status" style={{ fontSize: 12.5 }}>{msg}</p>}
    </section>
  );
}
