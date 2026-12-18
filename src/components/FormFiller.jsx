import { useState } from 'react';
import { FileSignature, FolderOpen, Loader2, Sparkles, Save } from 'lucide-react';
import { bridge } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { knownFacts, formPrompt, normalizeFill, fieldLabel } from '../forms.js';

/** Pré-remplir un formulaire PDF (CAF, école, mutuelle…) : CLARA propose, vous relisez, une copie est enregistrée. */
export default function FormFiller({ data, settings }) {
  const [form, setForm] = useState(null);
  const [vals, setVals] = useState({});
  const [auto, setAuto] = useState({});
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const open = async () => {
    setMsg('');
    const r = await bridge.form.open();
    if (!r) return;
    if (!r.ok) { setMsg(r.error); return; }
    setForm(r); setVals(Object.fromEntries(r.fields.map((f) => [f.name, f.value ?? '']))); setAuto({});
    if (!r.fields.length) setMsg('Ce PDF n’a pas de champs à remplir (formulaire imprimé à la main). Demandez à CLARA dans la discussion de vous préparer les réponses.');
  };
  const prefill = async () => {
    setBusy('CLARA prépare les réponses…');
    try {
      const facts = knownFacts({ settings, userProfile: data.userProfile, memories: data.memories, family: data.family, papers: data.papers });
      const fill = normalizeFill(form.fields, parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.1, prompt: formPrompt(form.fields, facts, form.text) })));
      setVals((v) => ({ ...v, ...fill })); setAuto(Object.fromEntries(Object.keys(fill).map((k) => [k, true])));
      setMsg(`${Object.keys(fill).length} champ(s) pré-rempli(s) sur ${form.fields.length}. Vérifiez chaque valeur : CLARA ne remplit que ce qu’elle sait.`);
    } catch (e) { setMsg('Erreur IA : ' + e.message); }
    setBusy('');
  };
  const save = async () => {
    const r = await bridge.form.save(form.token, vals);
    if (!r) return;
    setMsg(r.ok ? `Copie remplie enregistrée (${r.filled} champ(s)) : ${r.path}. L’original n’a pas été modifié. Relisez-la avant de l’imprimer ou de l’envoyer.` : r.error);
    if (r.ok) data.log?.(`Formulaire rempli : ${form.name}`);
  };

  return (
    <section className="card">
      <div className="card-head"><FileSignature size={18} className="ic" /><h3>Remplir un formulaire PDF</h3></div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>Ouvrez un formulaire PDF à champs (CAF, école, mutuelle, mairie…). CLARA propose les réponses qu’elle connaît (fiche, mémoire, proches, papiers), vous corrigez, puis une copie remplie est enregistrée. Rien n’est envoyé.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn ghost" onClick={open} disabled={!bridge.isDesktop}><FolderOpen size={15} /> Ouvrir un formulaire</button>
        {form?.fields.length > 0 && <button className="btn" onClick={prefill} disabled={!!busy || !settings.model}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Pré-remplir avec CLARA</button>}
        {form?.fields.length > 0 && <button className="btn ghost" onClick={save}><Save size={15} /> Enregistrer la copie remplie</button>}
        {form && <b style={{ fontSize: 13 }}>{form.name}</b>}
      </div>
      {msg && <p className="muted" role="status" style={{ fontSize: 12.5 }}>{msg}</p>}
      {form?.fields.length > 0 && (
        <div className="form-fields">
          {form.fields.map((f) => (
            <label key={f.name} className={'form-field' + (auto[f.name] ? ' auto' : '')} title={f.name}>
              <span>{fieldLabel(f.name)}</span>
              {f.type === 'checkbox'
                ? <input type="checkbox" checked={vals[f.name] === true} onChange={(e) => setVals({ ...vals, [f.name]: e.target.checked })} />
                : f.options
                  ? <select className="field small" value={vals[f.name] || ''} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })}><option value="" />{f.options.map((o) => <option key={o}>{o}</option>)}</select>
                  : <input className="field small" value={vals[f.name] ?? ''} maxLength={f.max || undefined} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })} />}
            </label>
          ))}
        </div>
      )}
    </section>
  );
}
