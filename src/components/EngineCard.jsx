import { useEffect, useState } from 'react';
import { Cpu, ExternalLink, KeyRound, Layers, RefreshCw } from 'lucide-react';
import { bridge } from '../bridge.js';
import { fmtBytes, isStrataModel, STRATA_MODEL } from '../ai.js';

/** État de Strata, revu toutes les 10 secondes. */
function useStrata() {
  const [st, setSt] = useState(null);
  const load = () => bridge.strata.status().then(setSt);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, []);
  return [st, setSt, load];
}

/** Modèle lancé par Strata, ou ce qu'il faut faire pour en avoir un. */
function StrataState({ st, load }) {
  const open = async () => { const r = await bridge.strata.open(); if (!r.ok) alert(r.error); };
  if (!st) return null;
  return (
    <>
      <p className="engine-now" role="status">{st.up ? <><Cpu size={15} className="ic" /> Modèle choisi par Strata : <b>{st.model.label}</b>{st.model.idle ? ' (se charge à la première question)' : ''}</> : st.error}</p>
      <div className="engine-acts">
        {!st.up && st.installed && <button className="btn" onClick={open}><ExternalLink size={15} /> Ouvrir Strata</button>}
        <button className="btn ghost" onClick={load}><RefreshCw size={15} /> Vérifier</button>
      </div>
    </>
  );
}

/** Premier lancement : Strata est-elle prête ? */
export function EngineCheck() {
  const [st, , load] = useStrata();
  return <StrataState st={st} load={load} />;
}

const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Strata, le moteur de CLARA sur ce PC : elle choisit parmi les modèles téléchargés chez elle. */
export default function EngineCard({ settings, setSettings, refresh }) {
  const [st, setSt, load] = useStrata();
  const [key, setKey] = useState('');
  const main = isStrataModel(settings.model);
  const check = () => { load(); refresh(); };
  const saveKey = async () => { setSt(await bridge.strata.setKey(key)); setKey(''); refresh(); };

  return (
    <section className="card engine-card">
      <div className="card-head"><Layers size={18} className="ic" /><h3>Strata, le moteur de CLARA</h3>
        {st && <span className={'pill right' + (st.up ? ' ok' : '')}>{st.up ? 'Connectée' : 'Pas prête'}</span>}</div>
      <StrataState st={st} load={check} />
      {!main && <p className="engine-now">Le modèle principal est en ligne. <button className="pill" onClick={() => setSettings((s) => ({ ...s, model: STRATA_MODEL }))}>Utiliser Strata</button></p>}
      {st?.downloaded?.length > 0 && (
        <div className="list engine-models" aria-label="Modèles téléchargés dans Strata">
          {st.downloaded.map((m) => {
            const on = st.up && norm(st.model.label).includes(norm(m.name));
            return (
              <div key={m.name} className="item strata-model">
                <Cpu size={16} color={on ? '#FF8A00' : '#6b7380'} />
                <div className="txt"><div>{on ? st.model.label : m.name}</div>
                  <div className="caps"><span className="muted">{fmtBytes(m.size)} · {!m.ready ? 'téléchargement en cours' : on ? 'lancé par Strata' : 'à lancer dans Strata'}</span></div></div>
              </div>
            );
          })}
        </div>
      )}
      <label htmlFor="strata-url">Adresse de Strata (vide : CLARA la trouve toute seule)</label>
      <input id="strata-url" className="field" value={settings.strataUrl || ''} placeholder={st?.url || 'http://127.0.0.1:47831'} onChange={(e) => setSettings((s) => ({ ...s, strataUrl: e.target.value }))} onBlur={check} />
      <label htmlFor="strata-key" style={{ marginTop: 12 }}>Clé d’accès de Strata{st?.hasKey ? ' (enregistrée)' : ' (seulement si Strata la demande)'}</label>
      <div className="form-row">
        <input id="strata-key" type="password" autoComplete="off" className="field" value={key} onChange={(e) => setKey(e.target.value)} placeholder={st?.hasKey ? '••••••••' : ''} />
        <button className="btn ghost" onClick={saveKey} disabled={!key.trim() && !st?.hasKey}><KeyRound size={15} /> {key.trim() || !st?.hasKey ? 'Enregistrer' : 'Retirer'}</button>
      </div>
    </section>
  );
}
