import { useState } from 'react';
import { ShieldQuestion, Loader2, Search } from 'lucide-react';
import { askOnce, parseJson } from '../ai.js';
import { scamSignals, scamPrompt, combineVerdict, VERDICTS } from '../scam.js';
import StatusCard from './StatusCard.jsx';

/** Vérifier un mail, un SMS ou un message : indices + avis du modèle local. Rien ne quitte le PC. */
export default function ScamCheck({ settings, initial = '', from = '', compact = false }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);

  const check = async () => {
    const sig = scamSignals(text, { from });
    setBusy(true); setRes(null);
    let model = null;
    if (settings.model) { try { model = parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.1, prompt: scamPrompt(text, sig.signals) })); } catch { /* indices seuls */ } }
    setRes({ ...combineVerdict(sig, model), ai: !!model });
    setBusy(false);
  };

  return (
    <section className={compact ? 'scam-inline' : 'card'}>
      {!compact && <div className="card-head"><ShieldQuestion size={18} className="ic" /><h3>Est-ce une arnaque ?</h3></div>}
      {!compact && <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>Collez un mail, un SMS ou un message (WhatsApp, Leboncoin…). CLARA cherche les indices d’hameçonnage puis demande l’avis du modèle local. Rien n’est envoyé sur Internet, aucun lien n’est ouvert.</p>}
      {!compact && <textarea className="field" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="« Votre colis est en attente, réglez 1,99 € de frais ici : https://… »" aria-label="Message à vérifier" />}
      <button className={compact ? 'pill' : 'btn'} style={compact ? undefined : { marginTop: 10 }} onClick={check} disabled={busy || text.trim().length < 10}>
        {busy ? <Loader2 size={compact ? 12 : 15} className="spin" /> : <Search size={compact ? 12 : 15} />} {compact ? 'Arnaque ?' : 'Vérifier'}</button>
      {res && (
        <div style={{ marginTop: 12 }}>
          <StatusCard level={VERDICTS[res.verdict].level} title={VERDICTS[res.verdict].label}>{res.advice}</StatusCard>
          {res.reasons.length > 0 && <ul className="scam-reasons">{res.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
          {!res.ai && <p className="muted" style={{ fontSize: 11.5 }}>Avis basé sur les indices seulement (aucun modèle disponible).</p>}
        </div>
      )}
    </section>
  );
}
