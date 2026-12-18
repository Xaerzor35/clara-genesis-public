import { useState } from 'react';
import { Webhook, Plus, Trash2, Play, Check, Loader2, Pencil } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { Switch } from './ui.jsx';

export const EMPTY_ACTION = { name: '', description: '', url: '', method: 'POST', body: '{"texte": "{texte}"}', confirm: true };

/**
 * Actions personnalisées : une adresse Web (scénario Home Assistant, IFTTT, n8n, Make…) que CLARA déclenche
 * quand vous le demandez (« lance le mode cinéma »). Aucune ligne de code à écrire.
 */
export default function CustomActions({ data }) {
  const { customActions = [], setCustomActions } = data;
  const [form, setForm] = useState(null);
  const [test, setTest] = useState({});
  const save = () => {
    const a = { ...form, name: form.name.trim(), url: form.url.trim() };
    if (!a.name || !/^https?:\/\//i.test(a.url)) return alert('Donnez un nom et une adresse commençant par http:// ou https://');
    if (a.method === 'POST' && a.body.trim()) { try { JSON.parse(a.body.replace(/\{texte\}/g, 'x')); } catch { return alert('Le corps doit être du JSON valide (utilisez {texte} pour la précision donnée à CLARA).'); } }
    setCustomActions((l) => (a.id ? (l || []).map((x) => (x.id === a.id ? a : x)) : [...(l || []), { ...a, id: uid() }]));
    setForm(null);
  };
  const run = async (a) => {
    setTest((t) => ({ ...t, [a.id]: 'busy' }));
    const r = await bridge.actions.run(a.url, a.method, a.body, 'test');
    setTest((t) => ({ ...t, [a.id]: r.ok ? `ok ${r.status}` : `erreur : ${r.error || r.status}` }));
  };
  return (
    <section className="card">
      <div className="card-head"><Webhook size={18} className="ic" /><h3>Actions personnalisées</h3>
        <button className="btn ghost right" onClick={() => setForm({ ...EMPTY_ACTION })}><Plus size={15} /> Nouvelle action</button></div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Collez l’adresse d’un scénario (webhook Home Assistant, IFTTT, n8n, Make…). Ensuite, dites simplement à CLARA « lance le mode cinéma » : elle appelle cette adresse.
        Dans le corps, <code>{'{texte}'}</code> est remplacé par la précision que vous donnez (ex. « allume la lumière <i>du salon</i> »).</p>
      {form && (
        <div className="card glow" style={{ marginBottom: 12 }}>
          <div className="task-props" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)' }}>
            <label><span className="lbl">Nom</span><input className="field" autoFocus placeholder="Mode cinéma" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label><span className="lbl">Quand l’utiliser (pour CLARA)</span><input className="field" placeholder="Baisse les lumières et allume la télé du salon" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          </div>
          <div className="task-props" style={{ gridTemplateColumns: '110px minmax(0, 1fr)', marginTop: 10 }}>
            <label><span className="lbl">Méthode</span><select className="field" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}><option>POST</option><option>GET</option></select></label>
            <label><span className="lbl">Adresse</span><input className="field" placeholder="http://homeassistant.local:8123/api/webhook/mode-cinema" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></label>
          </div>
          {form.method === 'POST' && <label><span className="lbl" style={{ marginTop: 10 }}>Corps (JSON)</span><textarea className="field" rows={2} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} style={{ fontFamily: 'Consolas, monospace', fontSize: 12.5 }} /></label>}
          <div className="opt" style={{ borderBottom: 0 }}>
            <div><b>Demander confirmation avant de lancer</b><small>Conseillé pour tout ce qui agit sur la maison ou envoie quelque chose.</small></div>
            <Switch label="Demander confirmation avant de lancer" on={form.confirm} onChange={(v) => setForm({ ...form, confirm: v })} />
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button className="btn ghost" onClick={() => setForm(null)}>Annuler</button>
            <button className="btn" onClick={save}><Check size={15} /> Enregistrer</button>
          </div>
        </div>
      )}
      <div className="list">
        {customActions.map((a) => (
          <div key={a.id} className="item">
            <Webhook size={16} color="#FF8A00" />
            <span className="txt"><b style={{ fontWeight: 500 }}>{a.name}</b> <span className="muted" style={{ fontSize: 12 }}>{a.description || a.url}</span></span>
            {test[a.id] && <span className={'muted' + (String(test[a.id]).startsWith('erreur') ? ' error' : '')} style={{ fontSize: 12 }}>{test[a.id] === 'busy' ? <Loader2 size={12} className="spin" /> : test[a.id]}</span>}
            <button className="pill" onClick={() => run(a)} disabled={!bridge.isDesktop}><Play size={12} /> Tester</button>
            <button className="muted" title="Modifier" onClick={() => setForm({ ...a })}><Pencil size={14} /></button>
            <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(setCustomActions, (x) => x.id === a.id, `Action « ${a.name} » supprimée`)}><Trash2 size={14} /></button>
          </div>
        ))}
        {!customActions.length && !form && <p className="muted" style={{ fontSize: 13, margin: 0 }}>Aucune action. Exemple : « Mode cinéma » → webhook Home Assistant qui baisse les lumières.</p>}
      </div>
    </section>
  );
}
