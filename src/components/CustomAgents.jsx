import { useState } from 'react';
import { Sparkles, Plus, Trash2, Check, X, Loader2, MessageSquare, Pencil, Undo2, Users, ShieldCheck, History } from 'lucide-react';
import { askOnce, parseJson, modelLabel } from '../ai.js';
import { uid } from '../bridge.js';
import { AGENTS, agentOn, allAgents } from '../agents.js';
import { Switch } from './ui.jsx';
import { draftPrompt, normalizeAgentDraft, makeAgent, canCreate, editAgent, revertAgent, acceptRevision, MAX_CUSTOM_AGENTS, RIGHT_LABELS } from '../customAgents.js';

/** « Mes agents » : agents créés par CLARA (à valider) ou par l'utilisateur ; droits, équipe, versions. */
export default function CustomAgents({ data, onChatWith, settings, setSettings, models }) {
  const list = data.customAgents || [];
  const set = data.setCustomAgents;
  const [form, setForm] = useState(null); // { id?, need, name, desc, prompt, examples }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const up = (id, fn) => set((l) => l.map((a) => (a.id === id ? fn(a) : a)));
  const others = (id) => allAgents().filter((a) => a.kind === 'persona' && a.id !== id && agentOn(data.agents, a.id));

  const draft = async () => {
    if (!settings.model) { setErr('Aucun modèle sélectionné (Paramètres).'); return; }
    setBusy(true); setErr('');
    try {
      const j = parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.5, prompt: draftPrompt(form.need, [...AGENTS, ...list]) }));
      const r = normalizeAgentDraft(j, list.filter((a) => a.id !== form.id));
      if (r.error) setErr('CLARA n’a pas réussi : ' + r.error + ' Réessayez ou remplissez à la main.');
      else setForm((f) => ({ ...f, name: r.agent.name, desc: r.agent.desc, prompt: r.agent.prompt, examples: r.agent.examples.join('\n') }));
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const save = () => {
    const fields = { nom: form.name, description: form.desc, consignes: form.prompt, exemples: String(form.examples || '').split('\n') };
    const r = normalizeAgentDraft(fields, [...AGENTS, ...list.filter((a) => a.id !== form.id)]);
    if (r.error) { setErr(r.error); return; }
    if (form.id) up(form.id, (a) => editAgent(a, { name: r.agent.name, desc: r.agent.desc, prompt: r.agent.prompt, examples: r.agent.examples }));
    else set((l) => [...l, makeAgent(r.agent, { uid, by: 'user', index: l.length })]);
    data.log?.(`${form.id ? 'Agent modifié' : 'Agent créé'} : ${r.agent.name}`);
    setForm(null); setErr('');
  };
  const remove = (a) => window.confirm(`Supprimer l’agent « ${a.name} » ?`) && data.removeWithUndo(set, (x) => x.id === a.id, `Agent « ${a.name} » supprimé`);
  const setRight = (a, k, v) => {
    if (v && k !== 'web' && !window.confirm(`Donner à « ${a.name} » le droit « ${RIGHT_LABELS[k]} » ?\nIl reste soumis aux réglages d’Intégrations et à vos confirmations.`)) return;
    up(a.id, (x) => ({ ...x, rights: { ...x.rights, [k]: v } }));
  };

  const pending = list.filter((a) => a.status === 'pending');
  const mine = list.filter((a) => a.status !== 'pending');

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>
        Demandez à CLARA « crée-moi un agent pour… » : elle rédige sa fiche (avec l’aide d’autres agents si besoin), puis vous la validez.
        Un agent créé se choisit dans la discussion, reçoit des sous-tâches de CLARA et peut coordonner une petite équipe. {list.length}/{MAX_CUSTOM_AGENTS} agents.
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <button className="btn" disabled={!canCreate(list) || !!form} onClick={() => { setErr(''); setForm({ need: '', name: '', desc: '', prompt: '', examples: '' }); }}><Plus size={15} /> Créer un agent</button>
      </div>

      {form && (
        <div className="card agent-form">
          {!form.id && <>
            <label className="lbl">De quoi avez-vous besoin ?</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="field" style={{ flex: 1 }} value={form.need} placeholder="ex. un agent qui prépare mes devis de plomberie à partir de mes notes" onChange={(e) => setForm({ ...form, need: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && form.need.trim() && draft()} />
              <button className="btn ghost" disabled={busy || !form.need.trim()} onClick={draft}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} CLARA le rédige</button>
            </div>
          </>}
          <div className="form-row"><label className="lbl">Nom</label><input aria-label="Nom" className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="form-row"><label className="lbl">Ce qu’il fait</label><input aria-label="Ce qu’il fait" className="field" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} /></div>
          <label className="lbl">Consignes</label>
          <textarea className="field" rows={7} value={form.prompt} placeholder="Tu es… (rôle, méthode, format des réponses, limites)" onChange={(e) => setForm({ ...form, prompt: e.target.value })} />
          <label className="lbl">Exemples de demandes (une par ligne)</label>
          <textarea aria-label="Exemples de demandes (une par ligne)" className="field" rows={2} value={form.examples} onChange={(e) => setForm({ ...form, examples: e.target.value })} />
          {err && <p className="mcp-error">{err}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={save} disabled={!form.name.trim() || !form.prompt.trim()}><Check size={15} /> {form.id ? 'Enregistrer (nouvelle version)' : 'Créer l’agent'}</button>
            <button className="btn ghost" onClick={() => setForm(null)}>Annuler</button>
          </div>
        </div>
      )}

      {pending.length > 0 && <h2 className="section-h">Proposés par CLARA <small>À valider : ils ne font rien avant votre accord</small></h2>}
      <div className="cards-grid">
        {pending.map((a) => (
          <div key={a.id} className="card agent-card custom pending" style={{ '--agent': a.color }}>
            <div className="ca-head"><span className="av" style={{ background: a.color }}><Sparkles size={16} /></span><b>{a.name}</b><span className="ca-badge">proposé</span></div>
            <p className="muted ca-desc">{a.desc}</p>
            <details className="ca-prompt"><summary>Consignes</summary><pre>{a.prompt}</pre>{a.team?.length > 0 && <p className="muted">Équipe : {a.team.map((id) => allAgents().find((x) => x.id === id)?.name || id).join(', ')}</p>}</details>
            <div className="ca-actions">
              <button className="btn sm" onClick={() => data.reviewAgentProposal(a.id, 'agent', true)}><Check size={14} /> Valider</button>
              <button className="btn ghost sm" onClick={() => data.reviewAgentProposal(a.id, 'agent', false)}><X size={14} /> Refuser</button>
            </div>
          </div>
        ))}
      </div>

      {mine.length > 0 && <h2 className="section-h">Mes agents <small>Créés par vous ou par CLARA</small></h2>}
      <div className="cards-grid">
        {mine.map((a) => {
          const on = a.status === 'active';
          return (
            <div key={a.id} className={'card agent-card custom' + (on ? '' : ' off')}>
              <div className="ca-head">
                <span className="av" style={{ background: a.color, boxShadow: on ? `0 0 14px ${a.color}99` : 'none' }}><Sparkles size={16} /></span>
                <b>{a.name}</b>
                <small className="muted">v{a.version || 1}{a.createdBy === 'clara' ? ' · par CLARA' : ''}{a.uses ? ` · ${a.uses} mission(s)` : ''}</small>
                <Switch on={on} onChange={(v) => up(a.id, (x) => ({ ...x, status: v ? 'active' : 'off' }))} title={on ? 'Désactiver' : 'Activer'} />
              </div>
              <p className="muted ca-desc">{a.desc}</p>

              {a.revision && (
                <div className="ca-revision">
                  <b><Sparkles size={13} /> Amélioration proposée par CLARA</b>
                  {a.revision.reason && <small className="muted">{a.revision.reason}</small>}
                  <details><summary>Voir les nouvelles consignes</summary><pre>{a.revision.prompt}</pre></details>
                  <div className="ca-actions">
                    <button className="btn sm" onClick={() => { up(a.id, acceptRevision); data.log?.(`Agent amélioré : ${a.name}`); }}><Check size={14} /> Appliquer</button>
                    <button className="btn ghost sm" onClick={() => up(a.id, (x) => ({ ...x, revision: undefined }))}><X size={14} /> Ignorer</button>
                  </div>
                </div>
              )}

              <details className="ca-prompt"><summary>Consignes, droits et équipe</summary>
                <pre>{a.prompt}</pre>
                <div className="ca-rights"><ShieldCheck size={14} className="ic" />
                  {Object.entries(RIGHT_LABELS).map(([k, l]) => (
                    <label key={k} className="ca-right"><input type="checkbox" checked={!!a.rights?.[k]} onChange={(e) => setRight(a, k, e.target.checked)} /> {l}</label>
                  ))}
                </div>
                <div className="ca-team"><Users size={14} className="ic" /><span className="muted">Équipe (sous-tâches) :</span>
                  {others(a.id).map((o) => (
                    <button key={o.id} className={'pchip' + (a.team?.includes(o.id) ? ' on' : '')}
                      onClick={() => up(a.id, (x) => ({ ...x, team: x.team?.includes(o.id) ? x.team.filter((t) => t !== o.id) : [...(x.team || []), o.id].slice(0, 5) }))}>{o.name}</button>
                  ))}
                </div>
              </details>

              <div className="ca-actions">
                <button className="pill" disabled={!on} onClick={() => onChatWith(a.id)}><MessageSquare size={12} /> Discuter</button>
                <select className="agent-model" value={settings.agentModels?.[a.id] || ''} title="Modèle utilisé par cet agent"
                  onChange={(e) => setSettings((s) => ({ ...s, agentModels: { ...(s.agentModels || {}), [a.id]: e.target.value || undefined } }))}>
                  <option value="">Modèle principal</option>
                  {models.map((m) => <option key={m.name} value={m.name}>{modelLabel(m.name)}</option>)}
                </select>
                <button className="icon-btn" title="Modifier" onClick={() => { setErr(''); setForm({ id: a.id, name: a.name, desc: a.desc, prompt: a.prompt, examples: (a.examples || []).join('\n') }); }}><Pencil size={14} /></button>
                {a.history?.length > 0 && <button className="icon-btn" title={`Revenir à la version ${a.history[0].version}`} onClick={() => window.confirm(`Revenir à la version ${a.history[0].version} de « ${a.name} » ?`) && up(a.id, revertAgent)}><Undo2 size={14} /></button>}
                <button className="icon-btn" title="Supprimer" onClick={() => remove(a)}><Trash2 size={14} /></button>
              </div>
              {a.history?.length > 0 && <small className="muted ca-hist"><History size={11} /> {a.history.length} version(s) précédente(s) gardée(s)</small>}
            </div>
          );
        })}
      </div>
      {!list.length && !form && <p className="muted">Aucun agent créé pour l’instant. Essayez dans la discussion : « Crée-moi un agent qui m’aide à préparer mes entretiens d’embauche. »</p>}
    </>
  );
}
