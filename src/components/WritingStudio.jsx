import { useRef, useState } from 'react';
import { PenTool, Plus, Trash2, Sparkles, Loader2, FileDown, Wand2, SearchCheck, ListTree, ArrowDownToLine } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { wordCount, projectWords, writingPrompt, outlinePrompt, parseOutline, manuscriptMarkdown } from '../makers.js';
import { Markdown } from './Markdown.jsx';
import { Empty } from './ui.jsx';

const SYSTEM = 'Tu es un éditeur et coauteur littéraire francophone. Tu respectes la voix de l’auteur, tu n’inventes pas de faits contraires au plan.';

/** Atelier d'écriture : plan, chapitres, aide de l'IA (suite, réécriture, relecture, cohérence), export Word. */
export default function WritingStudio({ data, settings }) {
  const list = data.writings || [];
  const [sel, setSel] = useState(list[0]?.id || '');
  const [ch, setCh] = useState(0);
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState('');
  const [out, setOut] = useState(null);
  const [view, setView] = useState('text');
  const ta = useRef(null);
  const p = list.find((x) => x.id === sel) || list[0];
  const chapter = p?.chapters?.[Math.min(ch, (p?.chapters?.length || 1) - 1)];

  const up = (patch) => data.setWritings((l) => l.map((x) => (x.id === p.id ? { ...x, ...(typeof patch === 'function' ? patch(x) : patch), updated: Date.now() } : x)));
  const upCh = (patch) => up((x) => ({ chapters: x.chapters.map((c) => (c.id === chapter.id ? { ...c, ...patch } : c)) }));
  const create = async (fromIdea) => {
    let draft = { title: idea.trim() || 'Nouveau livre', chapters: [{ title: 'Chapitre 1', summary: '' }] };
    if (fromIdea && idea.trim()) {
      setBusy('Plan en préparation…');
      try { const o = parseOutline(parseJson(await askOnce({ model: settings.model, system: SYSTEM, prompt: outlinePrompt(idea.trim()), json: true, temperature: 0.7 }))); if (o.chapters.length) draft = { title: o.title || draft.title, chapters: o.chapters }; } catch (e) { alert(e.message); }
      setBusy('');
    }
    const n = { id: uid(), title: draft.title, genre: '', plan: draft.chapters.map((c, i) => `${i + 1}. ${c.title}${c.summary ? ` — ${c.summary}` : ''}`).join('\n'), characters: '', chapters: draft.chapters.map((c) => ({ id: uid(), title: c.title, summary: c.summary, text: '' })), created: Date.now(), updated: Date.now() };
    data.setWritings((l) => [...(l || []), n]); setSel(n.id); setCh(0); setIdea('');
  };
  const run = async (action) => {
    const el = ta.current;
    const selection = el && el.selectionEnd > el.selectionStart ? chapter.text.slice(el.selectionStart, el.selectionEnd) : '';
    if (action === 'reformuler' && !selection) { alert('Sélectionnez d’abord le passage à réécrire.'); return; }
    setBusy('CLARA réfléchit…'); setOut(null);
    try {
      const text = await askOnce({ model: settings.model, system: SYSTEM, prompt: writingPrompt(action, p, chapter, selection), temperature: action === 'continuer' ? 0.8 : 0.4 });
      setOut({ action, text: text.trim(), range: selection ? [el.selectionStart, el.selectionEnd] : null });
    } catch (e) { alert(e.message); } finally { setBusy(''); }
  };
  const apply = () => {
    if (out.action === 'continuer') upCh({ text: `${chapter.text.trimEnd()}\n\n${out.text}` });
    else if (out.action === 'reformuler' && out.range) upCh({ text: chapter.text.slice(0, out.range[0]) + out.text + chapter.text.slice(out.range[1]) });
    setOut(null);
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 14 }}>
      <aside className="card" style={{ alignSelf: 'start' }}>
        <div className="card-head"><PenTool size={18} className="ic" /><h3>Mes livres</h3></div>
        <textarea className="field" rows={3} placeholder="Votre idée (ex. un polar à Brest en 1950)" value={idea} onChange={(e) => setIdea(e.target.value)} />
        <div className="form-row" style={{ marginTop: 6 }}>
          <button className="btn" onClick={() => create(true)} disabled={!!busy || !idea.trim()} title="CLARA propose un plan"><Sparkles size={14} /> Plan</button>
          <button className="btn ghost" onClick={() => create(false)} disabled={!!busy}><Plus size={14} /> Vide</button>
        </div>
        <div className="list" style={{ marginTop: 8 }}>
          {list.map((x) => <button key={x.id} className={'item' + (x.id === p?.id ? ' active' : '')} onClick={() => { setSel(x.id); setCh(0); setOut(null); }} style={{ textAlign: 'left' }}><span className="txt"><b>{x.title}</b><br /><small className="muted">{projectWords(x).toLocaleString('fr-FR')} mots</small></span></button>)}
        </div>
      </aside>
      {!p ? <section className="card"><Empty icon={PenTool} action="Raconter mon idée" focus="Votre idée">À partir d’une idée, CLARA propose un plan de chapitres. Vous écrivez ; elle peut continuer, réécrire un passage, relire comme un éditeur et vérifier la cohérence.</Empty></section> : (
        <section className="card">
          <div className="form-row">
            <input className="field" value={p.title} onChange={(e) => up({ title: e.target.value })} aria-label="Titre du livre" style={{ fontWeight: 700 }} />
            <input className="field small" placeholder="Genre" value={p.genre || ''} onChange={(e) => up({ genre: e.target.value })} style={{ flexBasis: 140 }} />
            <button className="pill" onClick={() => bridge.exportDoc(p.title, manuscriptMarkdown(p), 'docx')}><FileDown size={12} /> Word</button>
            <button className="muted" title="Supprimer le livre" onClick={() => data.removeWithUndo(data.setWritings, (x) => x.id === p.id, `${p.title} supprimé`)}><Trash2 size={14} /></button>
          </div>
          <div className="form-row">
            <button className={'pill' + (view === 'text' ? ' ok' : '')} onClick={() => setView('text')}>Texte</button>
            <button className={'pill' + (view === 'plan' ? ' ok' : '')} onClick={() => setView('plan')}><ListTree size={12} /> Plan et personnages</button>
          </div>
          {view === 'plan' ? (
            <>
              <label className="muted">Plan</label>
              <textarea aria-label="Plan" className="field" rows={10} value={p.plan || ''} onChange={(e) => up({ plan: e.target.value })} />
              <label className="muted">Personnages, lieux, règles du monde</label>
              <textarea aria-label="Personnages, lieux, règles du monde" className="field" rows={8} value={p.characters || ''} onChange={(e) => up({ characters: e.target.value })} />
            </>
          ) : (
            <>
              <div className="form-row" style={{ flexWrap: 'wrap' }}>
                {p.chapters.map((c, i) => <button key={c.id} className={'pill' + (c.id === chapter?.id ? ' ok' : '')} onClick={() => { setCh(i); setOut(null); }}>{i + 1}. {c.title.slice(0, 24)}</button>)}
                <button className="pill" title="Nouveau chapitre" onClick={() => { up((x) => ({ chapters: [...x.chapters, { id: uid(), title: `Chapitre ${x.chapters.length + 1}`, text: '' }] })); setCh(p.chapters.length); }}><Plus size={12} /></button>
              </div>
              {chapter && (
                <>
                  <div className="form-row">
                    <input className="field" value={chapter.title} onChange={(e) => upCh({ title: e.target.value })} aria-label="Titre du chapitre" />
                    <small className="muted">{wordCount(chapter.text).toLocaleString('fr-FR')} mots</small>
                    {p.chapters.length > 1 && <button className="muted" title="Supprimer le chapitre" onClick={() => { up((x) => ({ chapters: x.chapters.filter((c) => c.id !== chapter.id) })); setCh(0); }}><Trash2 size={14} /></button>}
                  </div>
                  {chapter.summary && <p className="muted" style={{ fontSize: 12.5, margin: '0 0 6px' }}>Résumé prévu : {chapter.summary}</p>}
                  <textarea ref={ta} className="field" rows={18} value={chapter.text} onChange={(e) => upCh({ text: e.target.value })} placeholder="Écrivez ici…" style={{ fontFamily: 'Georgia, serif', fontSize: 15, lineHeight: 1.6 }} />
                  <div className="form-row" style={{ marginTop: 6 }}>
                    <button className="pill" onClick={() => run('continuer')} disabled={!!busy}><ArrowDownToLine size={12} /> Continuer</button>
                    <button className="pill" onClick={() => run('reformuler')} disabled={!!busy} title="Sélectionnez un passage"><Wand2 size={12} /> Réécrire la sélection</button>
                    <button className="pill" onClick={() => run('relire')} disabled={!!busy || !chapter.text.trim()}><SearchCheck size={12} /> Relecture</button>
                    <button className="pill" onClick={() => run('coherence')} disabled={!!busy || !chapter.text.trim()}><ListTree size={12} /> Cohérence</button>
                    {busy && <span className="muted"><Loader2 size={13} className="spin" /> {busy}</span>}
                  </div>
                  {out && (
                    <div className="card" style={{ marginTop: 10, background: 'var(--surface)' }}>
                      <Markdown text={out.text} />
                      <div className="form-row">
                        {(out.action === 'continuer' || out.action === 'reformuler') && <button className="btn" onClick={apply}>{out.action === 'continuer' ? 'Ajouter à la suite' : 'Remplacer la sélection'}</button>}
                        <button className="btn ghost" onClick={() => setOut(null)}>Fermer</button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
