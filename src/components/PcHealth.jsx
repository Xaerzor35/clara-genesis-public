import { useState } from 'react';
import { Stethoscope, Loader2, RefreshCw } from 'lucide-react';
import { bridge } from '../bridge.js';
import { healthReport } from '../pcHealth.js';
import StatusCard from './StatusCard.jsx';

const TITLES = { ok: 'Votre PC va bien', info: 'Quelques remarques', warn: 'Des points à surveiller', alert: 'Action recommandée' };

/** Santé du PC : disques, espace, Windows Update, pilotes, démarrage. Rapport seulement : CLARA ne modifie rien. */
export default function PcHealth() {
  const [rep, setRep] = useState(null);
  const [busy, setBusy] = useState('');
  const run = async (updates) => {
    setBusy(updates ? 'Recherche des mises à jour Windows (jusqu’à 2 minutes)…' : 'Analyse en cours…');
    const raw = await bridge.pc.health({ updates });
    setRep(raw ? { ...healthReport(raw), at: raw.at } : { level: 'info', items: [{ level: 'info', area: 'Système', title: 'Analyse disponible seulement dans l’application Windows', detail: '' }] });
    setBusy('');
  };
  return (
    <section className="card">
      <div className="card-head"><Stethoscope size={18} className="ic" /><h3>Santé du PC</h3></div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>État des disques (SMART), espace libre, mises à jour Windows, pilotes en erreur et programmes au démarrage. C’est un rapport : CLARA ne change rien à votre système.</p>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <button className="btn" onClick={() => run(false)} disabled={!!busy}>{busy ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />} Analyser</button>
        <button className="btn ghost" onClick={() => run(true)} disabled={!!busy}>Analyser + chercher les mises à jour</button>
        {busy && <span className="muted" style={{ fontSize: 12.5 }}>{busy}</span>}
      </div>
      {rep && (
        <>
          <StatusCard level={rep.level} title={TITLES[rep.level]}>{rep.at ? `Relevé du ${new Date(rep.at).toLocaleString('fr-FR')}` : null}</StatusCard>
          <div className="health-list">
            {rep.items.map((i, k) => (
              <div key={k} className={'health-item ' + i.level}>
                <span className="chip">{i.area}</span>
                <div><b>{i.title}</b>{i.detail && <small>{i.detail}</small>}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
