import { useMemo, useState } from 'react';
import { GraduationCap, Plus, Trash2, Sparkles, Loader2, Play, Pencil, Check, X, Archive, ArchiveRestore, Wand2, FileText, Globe, MessageSquare, ClipboardPaste } from 'lucide-react';
import { Empty } from '../components/ui.jsx';
import { bridge, uid, pkey } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { activeSkills, uniqueSlug, curate, learnPrompt } from '../skills.js';
import { Markdown } from '../components/Markdown.jsx';

/**
 * Savoir-faire : méthodes que CLARA réutilise (« /nom » dans la discussion).
 * Création à la main, ou « Apprendre » à partir d'un texte, d'un fichier, d'une page Web ou d'une discussion.
 */
export default function SkillsTab({ data, settings, onAsk }) {
  const { skills = [], setSkills } = data;
  const [edit, setEdit] = useState(null);     // { id?, title, description, body }
  const [learn, setLearn] = useState(null);   // { mode, text, url, convId, hint }
  const [busy, setBusy] = useState('');
  const [convs, setConvs] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const pending = skills.filter((k) => k.pending);
  const list = skills.filter((k) => !k.pending && (showArchived ? k.archived : !k.archived)).sort((a, b) => (b.uses || 0) - (a.uses || 0) || (b.created || 0) - (a.created || 0));
  const care = useMemo(() => curate(skills), [skills]);

  const save = () => {
    const title = edit.title.trim();
    if (!title || !edit.body.trim()) return;
    if (edit.id) setSkills((l) => l.map((k) => (k.id === edit.id ? { ...k, title, description: edit.description.trim(), body: edit.body.trim(), slug: uniqueSlug(title, l, k.id), updated: Date.now() } : k)));
    else setSkills((l) => [{ id: uid(), slug: uniqueSlug(title, l), title, description: edit.description.trim(), body: edit.body.trim(), created: Date.now(), uses: 0, source: edit.source || 'manuel' }, ...l]);
    data.log(`Savoir-faire enregistré : ${title}`);
    setEdit(null);
  };
  const patch = (id, p) => setSkills((l) => l.map((k) => (k.id === id ? { ...k, ...p } : k)));

  const openLearn = async (mode) => {
    setLearn({ mode, text: '', url: '', convId: '', hint: '' });
    if (mode === 'conv') setConvs(((await bridge.store.get(pkey('conversations'))) || []).slice(0, 40));
  };
  const runLearn = async () => {
    let source = '';
    try {
      setBusy('Lecture de la source…');
      if (learn.mode === 'text') source = learn.text;
      if (learn.mode === 'file') {
        const [p] = await bridge.fs.pickFiles();
        if (!p) { setBusy(''); return; }
        const { readTextSmart } = await import('../ocr.js');
        source = (await readTextSmart(p)).text;
      }
      if (learn.mode === 'url') {
        const r = await bridge.web.fetch(learn.url.trim());
        if (!r.ok) throw new Error(r.error);
        source = `${r.title}\n\n${r.text}`;
      }
      if (learn.mode === 'conv') {
        const c = convs.find((x) => x.id === learn.convId);
        if (!c) throw new Error('choisissez une discussion');
        source = c.messages.filter((m) => m.role !== 'tool').map((m) => `${m.role === 'user' ? 'Utilisateur' : 'CLARA'} : ${String(m.content || '').slice(0, 1500)}`).join('\n');
      }
      if (source.trim().length < 40) throw new Error('la source est trop courte');
      setBusy('CLARA rédige le savoir-faire…');
      const out = parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.3, prompt: learnPrompt(source, learn.hint) }));
      if (!out?.titre || !out?.etapes) throw new Error('réponse du modèle incomplète, réessayez');
      setEdit({ title: String(out.titre), description: String(out.description || ''), body: Array.isArray(out.etapes) ? out.etapes.map((s, i) => `${i + 1}. ${s}`).join('\n') : String(out.etapes), source: learn.mode });
      setLearn(null);
    } catch (e) { alert('Apprentissage impossible : ' + e.message); }
    setBusy('');
  };

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>
        Des méthodes que CLARA garde et réutilise. Tapez <code>/nom</code> au début d'un message pour en appliquer une, ou laissez CLARA choisir celle qui correspond.
        Après une tâche en plusieurs étapes, elle peut aussi vous proposer d'en garder une nouvelle.</p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <button className="btn" onClick={() => setEdit({ title: '', description: '', body: '' })}><Plus size={15} /> Nouveau savoir-faire</button>
        <span className="muted" style={{ alignSelf: 'center', fontSize: 12.5, marginLeft: 6 }}>Apprendre depuis :</span>
        <button className="pill" onClick={() => openLearn('text')} disabled={!settings.model}><ClipboardPaste size={12} /> un texte</button>
        <button className="pill" onClick={() => openLearn('file')} disabled={!settings.model || !bridge.isDesktop}><FileText size={12} /> un fichier</button>
        <button className="pill" onClick={() => openLearn('url')} disabled={!settings.model}><Globe size={12} /> une page Web</button>
        <button className="pill" onClick={() => openLearn('conv')} disabled={!settings.model}><MessageSquare size={12} /> une discussion</button>
      </div>

      {learn && (
        <div className="card glow" style={{ marginBottom: 14 }}>
          <div className="card-head"><Wand2 size={18} className="ic" /><h3>Apprendre un savoir-faire</h3></div>
          {learn.mode === 'text' && <textarea className="field" rows={6} placeholder="Collez une procédure, des notes, une façon de faire…" value={learn.text} onChange={(e) => setLearn({ ...learn, text: e.target.value })} />}
          {learn.mode === 'file' && <p className="muted" style={{ margin: 0 }}>Choisissez un document (PDF, Word, texte…) : CLARA en tirera une méthode.</p>}
          {learn.mode === 'url' && <input className="field" placeholder="https://…" value={learn.url} onChange={(e) => setLearn({ ...learn, url: e.target.value })} />}
          {learn.mode === 'conv' && (
            <select aria-label="Discussion à utiliser" className="field" value={learn.convId} onChange={(e) => setLearn({ ...learn, convId: e.target.value })}>
              <option value="">Choisir une discussion…</option>
              {convs.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          )}
          {learn.mode === 'url' && <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>La page est téléchargée une fois, à votre demande ; le résumé est fait par votre modèle local.</p>}
          <input className="field" style={{ marginTop: 10 }} placeholder="Précision facultative (ex. « seulement la partie sur les relances »)" value={learn.hint} onChange={(e) => setLearn({ ...learn, hint: e.target.value })} />
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', alignItems: 'center', marginTop: 10 }}>
            {busy && <span className="muted" style={{ fontSize: 12.5 }}><Loader2 size={13} className="spin" /> {busy}</span>}
            <button className="btn ghost" onClick={() => setLearn(null)} disabled={!!busy}>Annuler</button>
            <button className="btn" onClick={runLearn} disabled={!!busy}><Sparkles size={15} /> {learn.mode === 'file' ? 'Choisir le fichier' : 'Apprendre'}</button>
          </div>
        </div>
      )}

      {edit && (
        <div className="card glow" style={{ marginBottom: 14 }}>
          <div className="card-head"><GraduationCap size={18} className="ic" /><h3>{edit.id ? 'Modifier le savoir-faire' : 'Nouveau savoir-faire'}</h3>
            {edit.title && <code className="right muted">/{uniqueSlug(edit.title, skills, edit.id)}</code>}</div>
          <input className="field" autoFocus placeholder="Titre (ex. Briefing du matin)" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} style={{ marginBottom: 8 }} />
          <input className="field" placeholder="À quoi ça sert (une phrase : CLARA s'en sert pour savoir quand l'utiliser)" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} style={{ marginBottom: 8 }} />
          <textarea className="field" rows={8} placeholder={'Méthode, étape par étape :\n1. …\n2. …'} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10 }}>
            <button className="btn ghost" onClick={() => setEdit(null)}>Annuler</button>
            <button className="btn" onClick={save} disabled={!edit.title.trim() || !edit.body.trim()}><Check size={15} /> Enregistrer</button>
          </div>
        </div>
      )}

      {pending.length > 0 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-head"><Sparkles size={18} className="ic" /><h3>Proposés par CLARA <small>({pending.length})</small></h3></div>
          <div className="list">
            {pending.map((k) => (
              <div key={k.id} className="item">
                <span className="txt"><b style={{ fontWeight: 500 }}>{k.title}</b> <span className="muted" style={{ fontSize: 12 }}>{k.description}</span></span>
                <button className="pill" onClick={() => setEdit({ ...k })}><Pencil size={12} /> Voir</button>
                <button className="pill ok" onClick={() => patch(k.id, { pending: false })}><Check size={12} /> Garder</button>
                <button className="muted" title="Refuser" onClick={() => setSkills((l) => l.filter((x) => x.id !== k.id))}><X size={15} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {(care.unused.length > 0 || care.duplicates.length > 0) && !showArchived && (
        <div className="card warn-soft" style={{ marginBottom: 14 }}>
          <div className="card-head"><Archive size={18} className="ic" /><h3>Entretien</h3></div>
          {care.duplicates.map(([a, b]) => (
            <div key={a.id + b.id} className="item">
              <span className="txt">« {a.title} » et « {b.title} » se ressemblent beaucoup.</span>
              <button className="pill" onClick={() => onAsk(`/${a.slug} /${b.slug} Fusionne ces deux savoir-faire en une seule méthode claire (titre, description, étapes numérotées).`)}>Fusionner avec CLARA</button>
            </div>
          ))}
          {care.unused.map((k) => (
            <div key={k.id} className="item">
              <span className="txt">« {k.title} » n'a pas servi depuis plus de 2 mois.</span>
              <button className="pill" onClick={() => patch(k.id, { archived: true })}><Archive size={12} /> Archiver</button>
              <button className="pill" onClick={() => patch(k.id, { lastUsed: Date.now() })}>Garder</button>
            </div>
          ))}
        </div>
      )}

      <div className="skills-grid">
        {list.map((k) => (
          <div key={k.id} className={'card skill-card' + (k.archived ? ' off' : '')}>
            <div className="sk-head">
              <GraduationCap size={18} />
              <div style={{ minWidth: 0, flex: 1 }}><b>{k.title}</b><code>/{k.slug}</code></div>
              <span className="muted" style={{ fontSize: 11.5 }}>{k.uses ? `${k.uses} utilisation${k.uses > 1 ? 's' : ''}` : 'jamais utilisé'}</span>
            </div>
            {k.description && <p className="muted" style={{ fontSize: 12.5, margin: '6px 0' }}>{k.description}</p>}
            <div className="sk-body"><Markdown text={k.body} /></div>
            <div className="sk-actions">
              <button className="pill" onClick={() => onAsk(`/${k.slug} `)} disabled={!!k.archived}><Play size={12} /> Utiliser</button>
              <button className="pill" onClick={() => setEdit({ ...k })}><Pencil size={12} /> Modifier</button>
              {k.archived
                ? <button className="pill" onClick={() => patch(k.id, { archived: false, lastUsed: Date.now() })}><ArchiveRestore size={12} /> Réactiver</button>
                : <button className="pill" onClick={() => patch(k.id, { archived: true })}><Archive size={12} /> Archiver</button>}
              <span style={{ flex: 1 }} />
              <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(setSkills, (x) => x.id === k.id, `Savoir-faire « ${k.title} » supprimé`)}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
      {!list.length && !showArchived && !edit && <Empty icon={GraduationCap} action="Enseigner une méthode" onAction={() => setEdit({ title: '', description: '', body: '' })}>Aucun savoir-faire pour l'instant. Exemple : « Mail de relance » — 1. rappeler le contexte en une phrase, 2. préciser ce qui est attendu et pour quand, 3. ton cordial, 5 lignes maximum.</Empty>}
      {skills.some((k) => k.archived) && (
        <button className="pill" style={{ marginTop: 12 }} onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Voir les savoir-faire actifs' : `Voir les archivés (${skills.filter((k) => k.archived).length})`}</button>
      )}
      {activeSkills(skills).length > 0 && <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>Astuce : dans la discussion, tapez « / » pour voir la liste.</p>}
    </>
  );
}
