import { useEffect, useState } from 'react';
import { Baby, ShieldAlert, Clock } from 'lucide-react';
import { bridge } from '../bridge.js';
import { DEFAULT_CHILD, childSummary } from '../childMode.js';

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const FLAG = { détresse: 'tristesse ou peur', violence: 'violence', adulte: 'contenu adulte', danger: 'danger / infos personnelles' };

/** Profils enfants (réglés depuis le profil principal seulement) : plages, sujets, résumé de la semaine. */
export default function ChildProfiles({ profiles, setProfiles, mainHasPin }) {
  const [reports, setReports] = useState({});
  useEffect(() => { bridge.store.get('childReports').then((r) => setReports(r || {})); }, []);
  const upd = (id, patch) => setProfiles((l) => l.map((p) => (p.id === id ? { ...p, child: { ...DEFAULT_CHILD, ...(p.child || {}), ...patch } } : p)));
  const clear = async (id) => { const next = { ...reports, [id]: [] }; setReports(next); await bridge.store.set('childReports', next); };

  if (!profiles.length) return <p className="muted">Créez d’abord un profil pour votre enfant (Paramètres › Profils), puis revenez ici pour le protéger.</p>;
  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>Un profil enfant n’a accès qu’à la discussion, l’agenda, les tâches, les notes, le focus et les révisions. Pas d’Internet, de fichiers ni de commandes ; CLARA adapte son langage et refuse les sujets inadaptés. Vous voyez ici un résumé de ses questions, avec les sujets sensibles signalés.</p>
      {!mainHasPin && <div className="card warn"><ShieldAlert size={15} /> Votre profil principal n’a pas de code : l’enfant pourrait passer dessus. Ajoutez un code dans Paramètres › Sécurité.</div>}
      {profiles.map((p) => {
        const c = { ...DEFAULT_CHILD, ...(p.child || {}) };
        const sum = childSummary(reports[p.id] || []);
        return (
          <section key={p.id} className="card child-card">
            <div className="card-head"><Baby size={18} className="ic" /><h3>{p.userName}</h3>
              <label className="muted" style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={!!c.on} onChange={(e) => upd(p.id, { on: e.target.checked })} style={{ accentColor: 'var(--orange)' }} /> Profil enfant
              </label></div>
            {c.on && (
              <>
                <div className="form-row" style={{ alignItems: 'center' }}>
                  <Clock size={14} className="muted" />
                  <span className="muted" style={{ fontSize: 12.5 }}>Autorisé de</span>
                  <input className="field small" type="time" value={c.from} onChange={(e) => upd(p.id, { from: e.target.value })} style={{ flexBasis: 100 }} aria-label="Début" />
                  <span className="muted" style={{ fontSize: 12.5 }}>à</span>
                  <input className="field small" type="time" value={c.to} onChange={(e) => upd(p.id, { to: e.target.value })} style={{ flexBasis: 100 }} aria-label="Fin" />
                  <span className="muted" style={{ fontSize: 12.5 }}>Âge</span>
                  <input className="field small" type="number" min={4} max={17} value={c.age} onChange={(e) => upd(p.id, { age: Number(e.target.value) || 10 })} style={{ flexBasis: 70 }} aria-label="Âge" />
                </div>
                <div className="seg" style={{ marginBottom: 10 }}>
                  {DAYS.map((d, i) => (
                    <button key={d} className={c.days.includes(i + 1) ? 'on' : ''}
                      onClick={() => upd(p.id, { days: c.days.includes(i + 1) ? c.days.filter((x) => x !== i + 1) : [...c.days, i + 1].sort() })}>{d}</button>
                  ))}
                </div>
                <label className="lbl">Sujets encouragés</label>
                <input aria-label="Sujets encouragés" className="field" value={c.topics} onChange={(e) => upd(p.id, { topics: e.target.value })} />
                <div className="child-report">
                  <b>Cette semaine :</b> {sum.text}
                  {Object.keys(sum.perDay).length > 0 && <span className="muted"> ({Object.entries(sum.perDay).sort().map(([d, n]) => `${new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short' })} ${n}`).join(', ')})</span>}
                  {sum.flagged.map((e) => (
                    <div key={e.at} className="child-flag"><span className="chip warn">{FLAG[e.flag] || e.flag}</span> <small className="muted">{new Date(e.at).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</small> « {e.q} »</div>
                  ))}
                  {(reports[p.id] || []).length > 0 && <button className="pill" style={{ marginTop: 8 }} onClick={() => clear(p.id)}>Effacer le journal</button>}
                </div>
              </>
            )}
          </section>
        );
      })}
    </>
  );
}
