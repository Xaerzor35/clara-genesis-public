import { useEffect, useState } from 'react';
import { Cloud, KeyRound, RefreshCw, Loader2, ExternalLink, Trash2, AlertTriangle, Sparkles } from 'lucide-react';
import { bridge } from '../bridge.js';
import { Switch } from './ui.jsx';

/**
 * Modèles en ligne (Claude, GPT, Gemini, Mistral) : optionnels, désactivés tant qu'aucune clé n'est saisie.
 * Les clés restent dans le processus principal (stockage chiffré), jamais dans l'interface ni la synchronisation.
 */
export default function CloudModels({ settings, setSettings, refresh, models = [] }) {
  const [st, setSt] = useState(null);
  const [keyIn, setKeyIn] = useState({});
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(null);
  const [use, setUse] = useState(null);
  const load = () => { bridge.cloud.status().then(setSt); bridge.cloud.usage().then(setUse); };
  useEffect(() => { load(); }, []);

  const saveKey = async (p) => {
    setBusy(p);
    const r = await bridge.cloud.setKey(p, keyIn[p] || '');
    setBusy('');
    setKeyIn({ ...keyIn, [p]: '' });
    if (!r.ok) alert(r.error);
    await load(); refresh?.();
    setOpen(p);
  };
  const removeKey = async (p) => {
    if (!window.confirm(`Retirer la clé ${st[p].label} ? Ses modèles disparaîtront de CLARA.`)) return;
    await bridge.cloud.setKey(p, '');
    if (String(settings.model).startsWith(`cloud:${p}:`)) setSettings((s) => ({ ...s, model: '' }));
    await load(); refresh?.();
  };
  const reload = async (p) => { setBusy(p); const r = await bridge.cloud.refresh(p); setBusy(''); if (r[p] && !r[p].ok) alert(r[p].error); load(); };
  const toggle = async (p, id, on) => { await bridge.cloud.enable(p, id, on); await load(); refresh?.(); };

  if (!st) return null;
  return (
    <section className="card">
      <div className="card-head"><Cloud size={18} className="ic" /><h3>Modèles en ligne (facultatif)</h3></div>
      <div className="cloud-note"><AlertTriangle size={15} />
        <span>Avec un modèle en ligne, <b>vos messages, pièces jointes et le contexte (agenda, tâches, souvenirs…) sont envoyés au fournisseur</b>.
          C'est payant à l'usage avec votre propre clé. CLARA reste 100 % locale tant que vous n'en choisissez pas un : la barre du haut affiche alors « En ligne ».</span></div>
      <div className="list">
        {Object.entries(st).map(([p, s]) => {
          const list = [...s.all].sort((a, b) => (s.enabled.includes(b) - s.enabled.includes(a)) || (s.newIds.includes(b) - s.newIds.includes(a)) || b.localeCompare(a));
          return (
            <div key={p} className="cloud-prov">
              <div className="cp-head">
                <b>{s.label}</b>
                {s.hasKey
                  ? <span className="chip actif">connecté {s.keyHint} · {s.enabled.length} modèle(s) actif(s)</span>
                  : <span className="muted" style={{ fontSize: 12 }}>non connecté</span>}
                {s.newIds.length > 0 && <span className="chip"><Sparkles size={11} /> {s.newIds.length} nouveau(x)</span>}
                <span style={{ flex: 1 }} />
                <button className="pill" onClick={() => bridge.open(s.site)}><ExternalLink size={12} /> Obtenir une clé</button>
                {s.hasKey && <button className="pill" onClick={() => setOpen(open === p ? null : p)}>{open === p ? 'Masquer' : 'Choisir les modèles'}</button>}
                {s.hasKey && <button className="muted" title="Retirer la clé" onClick={() => removeKey(p)}><Trash2 size={14} /></button>}
              </div>
              {!s.hasKey && (
                <div className="form-row" style={{ margin: '8px 0 0' }}>
                  <KeyRound size={15} className="muted" style={{ alignSelf: 'center' }} />
                  <input className="field" type="password" autoComplete="off" placeholder="Collez votre clé d’accès (elle est chiffrée sur ce PC)" value={keyIn[p] || ''}
                    onChange={(e) => setKeyIn({ ...keyIn, [p]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && keyIn[p] && saveKey(p)} />
                  <button className="btn" disabled={!keyIn[p] || busy === p || !bridge.isDesktop} onClick={() => saveKey(p)}>{busy === p ? <Loader2 size={15} className="spin" /> : null} Connecter</button>
                </div>
              )}
              {s.hasKey && open === p && (
                <div className="cp-models">
                  <div className="muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    Cochez les modèles à proposer dans CLARA. Liste vérifiée le {s.checkedAt ? new Date(s.checkedAt).toLocaleDateString('fr-FR') : '—'}.
                    <button className="pill" onClick={() => reload(p)} disabled={busy === p}>{busy === p ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Actualiser</button>
                  </div>
                  {list.slice(0, 60).map((id) => (
                    <div key={id} className="opt" style={{ padding: '6px 0' }}>
                      <div><b style={{ fontWeight: 500 }}>{id}</b>{s.newIds.includes(id) && <span className="chip" style={{ marginLeft: 6 }}>nouveau</span>}</div>
                      <Switch label={id} on={s.enabled.includes(id)} onChange={(v) => toggle(p, id, v)} />
                    </div>
                  ))}
                  {!list.length && <p className="muted">Aucun modèle de discussion trouvé pour cette clé.</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {models.some((m) => m.cloud) && (
        <div className="cloud-usage">
          <div className="cu-head">
            <b>Ce mois-ci</b>
            <span className="cu-total">{(use?.total || 0).toFixed(2)} $</span>
            {use?.budget > 0 && <span className={'chip' + (use.total >= use.budget ? ' danger' : use.total >= use.budget * 0.8 ? '' : ' actif')}>plafond {use.budget} $</span>}
            <span style={{ flex: 1 }} />
            <label className="cu-budget">Plafond mensuel
              <input className="field small" type="number" min="0" step="1" placeholder="aucun" value={settings.cloudBudget || ''}
                onChange={(e) => setSettings((s) => ({ ...s, cloudBudget: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)) }))} /> $</label>
          </div>
          <p className="muted" style={{ fontSize: 12, margin: '0 0 8px' }}>Au-delà du plafond, CLARA n'envoie plus rien en ligne et répond avec le modèle local. Montants estimés d'après les jetons consommés ; la facture du fournisseur fait foi.</p>
          {Object.entries(use?.models || {}).sort((a, b) => b[1].cost - a[1].cost).map(([k, m]) => (
            <div key={k} className="cu-row">
              <span>{k.split(':').slice(1).join(':')}</span>
              <span className="muted">{m.calls} appel{m.calls > 1 ? 's' : ''} · {Math.round(m.in / 1000)} k jetons lus · {Math.round(m.out / 1000)} k écrits</span>
              <b>{m.priced ? `${m.cost.toFixed(2)} $` : 'tarif inconnu'}</b>
              {!m.priced && <button className="pill" onClick={async () => {
                const v = window.prompt(`Tarif de ${k.split(':').slice(1).join(':')} en $ par million de jetons, sous la forme « entrée sortie » (ex. 2.5 10) :`);
                if (!v) return;
                const [a, b] = v.replace(',', '.').split(/s+/).map(Number);
                if (!Number.isFinite(a) || !Number.isFinite(b)) return alert('Format attendu : deux nombres, par exemple 2.5 10');
                await bridge.cloud.setPrice(k, a, b); load();
              }}>Indiquer le tarif</button>}
            </div>
          ))}
          {!Object.keys(use?.models || {}).length && <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Aucune utilisation ce mois-ci.</p>}
          <div className="task-props" style={{ gridTemplateColumns: 'minmax(0, 1fr)', marginTop: 12 }}>
            <label><span className="lbl">Modèle pour « Réessayer en ligne »</span>
              <select className="field" value={settings.cloudRetryModel || ''} onChange={(e) => setSettings((s) => ({ ...s, cloudRetryModel: e.target.value }))}>
                <option value="">Automatique</option>{models.filter((m) => m.cloud).map((m) => <option key={m.name} value={m.name}>{m.label}</option>)}</select></label>
          </div>
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, margin: '10px 0 0' }}>Une fois activés, les modèles apparaissent avec ☁ dans les listes de modèles (Discussion, Paramètres, Agents). Les recherches dans vos documents, la voix et l'indexation restent locales. Si un modèle en ligne ne répond pas, Strata prend le relais.</p>
    </section>
  );
}
