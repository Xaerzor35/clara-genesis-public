import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  NotebookPen, Plus, Search, Pin, PinOff, Trash2, Eye, PenLine, Sparkles, Loader2, Link2, ListChecks, Wand2, FileDown, Tag, X,
} from 'lucide-react';
import { uid } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { PageTitle, Empty } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';

const LINK_RE = /\[\[([^\]]+)\]\]/g;
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** Aperçu : Markdown simple + liens [[Titre]] cliquables + cases à cocher. */
function Preview({ body, onLink }) {
  const parts = body.split(/(\[\[[^\]]+\]\])/g);
  return (
    <div className="note-preview">
      {parts.map((p, i) => {
        const m = p.match(/^\[\[([^\]]+)\]\]$/);
        if (m) return <button key={i} className="wikilink" onClick={() => onLink(m[1])}>{m[1]}</button>;
        return <Fragment key={i}><Markdown text={p.replace(/^- \[ \] /gm, '☐ ').replace(/^- \[x\] /gim, '☑ ').replace(/^- /gm, '• ')} /></Fragment>;
      })}
    </div>
  );
}

import NoteEditor from '../components/NoteEditor.jsx';
import { plainNote, tagKind } from '../noteEdit.js';

/** Étiquettes en pastilles : Entrée ou virgule pour ajouter. */
function Tags({ tags, onChange, known }) {
  const [t, setT] = useState('');
  const add = (s) => { const x = s.split(',').map((y) => y.trim().replace(/^#/, '')).filter((y) => y && !tags.includes(y)); if (x.length) onChange([...tags, ...new Set(x)]); setT(''); };
  return (
    <>
      {tags.map((x) => <span key={x} className={'note-tag k-' + tagKind(x)}>{x}<button title={`Retirer l’étiquette « ${x} »`} onClick={() => onChange(tags.filter((y) => y !== x))}><X size={11} /></button></span>)}
      <input className="inline-edit" placeholder={tags.length ? 'ajouter…' : 'ajouter une étiquette (Entrée)'} aria-label="Ajouter une étiquette" list="note-tags-known" value={t}
        onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setT(e.target.value))} onBlur={() => add(t)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(t); } if (e.key === 'Backspace' && !t && tags.length) onChange(tags.slice(0, -1)); }} />
      <datalist id="note-tags-known">{known.filter((x) => !tags.includes(x)).map((x) => <option key={x} value={x} />)}</datalist>
    </>
  );
}

import ReadAloud from '../components/ReadAloud.jsx';

export default function Notes({ data, settings, onAsk, indexDoc, exportDoc }) {
  const { notes, setNotes, setTasks, log } = data;
  const [activeId, setActiveId] = useState(notes[0]?.id || null);
  const [q, setQ] = useState('');
  const [view, setView] = useState('edit');
  const [busy, setBusy] = useState(null);
  const indexTimer = useRef();

  const active = notes.find((n) => n.id === activeId) || null;
  const list = useMemo(() => {
    const s = norm(q);
    return [...notes].filter((n) => !s || norm(n.title + ' ' + n.body + ' ' + (n.tags || []).join(' ')).includes(s))
      .sort((a, b) => (b.pinned - a.pinned) || b.updated - a.updated);
  }, [notes, q]);
  const backlinks = active ? notes.filter((n) => n.id !== active.id && [...n.body.matchAll(LINK_RE)].some((m) => norm(m[1]) === norm(active.title))) : [];

  const create = (title = 'Nouvelle note', body = '') => {
    const n = { id: uid(), title, body, tags: [], pinned: false, created: Date.now(), updated: Date.now() };
    setNotes((l) => [n, ...l]);
    setActiveId(n.id);
    setView('edit');
    return n;
  };
  const update = (patch) => setNotes((l) => l.map((n) => (n.id === activeId ? { ...n, ...patch, updated: Date.now() } : n)));
  const openLink = (title) => {
    const found = notes.find((n) => norm(n.title) === norm(title));
    if (found) { setActiveId(found.id); setView('preview'); } else create(title, '');
  };

  // Indexation automatique dans les Connaissances, 4 s après la dernière modification
  useEffect(() => {
    if (!active || active.body.trim().length < 40) return undefined;
    if (active.indexedAt && active.indexedAt >= active.updated) return undefined;
    clearTimeout(indexTimer.current);
    indexTimer.current = setTimeout(async () => {
      try {
        await indexDoc(`Note — ${active.title}`, `${active.title}\n\n${active.body}`, `note:${active.id}`, null, { silent: true });
        setNotes((l) => l.map((n) => (n.id === active.id ? { ...n, indexedAt: Date.now() } : n)));
      } catch { /* indexation facultative */ }
    }, 4000);
    return () => clearTimeout(indexTimer.current);
  }, [active?.updated]);  

  const ai = async (kind) => {
    if (!active || !settings.model) return;
    setBusy(kind);
    try {
      if (kind === 'tasks') {
        const out = await askOnce({ model: settings.model, json: true, prompt: `Note « ${active.title} » :\n${active.body}\n\nExtrais les actions concrètes à faire. JSON : {"taches": ["..."]}` });
        const items = (parseJson(out)?.taches || []).filter((x) => typeof x === 'string');
        setTasks((l) => [...items.map((t) => ({ id: uid(), title: t, done: false, created: Date.now() })), ...l]);
        log(`${items.length} tâche(s) créée(s) depuis la note « ${active.title} »`);
        alert(items.length ? `${items.length} tâche(s) ajoutée(s) :\n• ${items.join('\n• ')}` : 'Aucune action trouvée dans cette note.');
      } else {
        const prompt = kind === 'improve'
          ? `Améliore et structure cette note (titres, listes, orthographe), sans perdre d'information. Réponds uniquement avec la note en Markdown :\n\n${active.body}`
          : `Résume cette note en 5 points maximum, en Markdown :\n\n${active.body}`;
        const out = await askOnce({ model: settings.model, prompt });
        if (kind === 'improve') update({ body: out });
        else update({ body: `${active.body}\n\n## Résumé (CLARA)\n${out}` });
      }
    } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy(null);
  };

  const remove = () => {
    if (!active) return;
    data.removeWithUndo(setNotes, (n) => n.id === active.id, `Note « ${active.title} » supprimée`);
    data.setKnowledge((l) => l.filter((d) => d.source !== `note:${active.id}`));
    setActiveId(null);
  };

  return (
    <div className="page" style={{ paddingBottom: 18 }}>
      <PageTitle icon={NotebookPen} title="Notes" sub="Vos idées reliées entre elles. Chaque note enrichit automatiquement les Connaissances de CLARA.">
        <button className="btn" onClick={() => create()}><Plus size={16} /> Nouvelle note</button>
      </PageTitle>
      <div className="notes">
        <div className="card notes-list">
          <div className="search-in" style={{ marginBottom: 10 }}><Search size={14} /><input placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {list.map((n) => (
            <button key={n.id} className={`note-item note-card k-${tagKind(n.tags?.[0])}${n.id === activeId ? ' active' : ''}`} onClick={() => setActiveId(n.id)}>
              <b>{n.pinned && <Pin size={11} />} {n.title || 'Sans titre'}</b>
              <small>{plainNote(n.body) || 'Note vide'}</small>
              <i>{(n.tags || []).slice(0, 3).map((t) => <span key={t} className={'note-tag k-' + tagKind(t)}>{t}</span>)}<time>{new Date(n.updated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</time></i>
            </button>
          ))}
          {!list.length && <p className="muted" style={{ fontSize: 13 }}>{q ? 'Aucun résultat.' : 'Aucune note. Créez-en une, ou dites à CLARA « note que… ».'}</p>}
        </div>

        {active ? (
          <div className="card note-editor">
            <div className="note-bar">
              <input className="title-input" style={{ fontSize: 20 }} value={active.title} onChange={(e) => update({ title: e.target.value })} placeholder="Titre" />
              <div className="seg">
                <button className={view === 'edit' ? 'on' : ''} onClick={() => setView('edit')}><PenLine size={13} /> Écrire</button>
                <button className={view === 'preview' ? 'on' : ''} onClick={() => setView('preview')}><Eye size={13} /> Lire</button>
              </div>
              <button className="icon-btn" title={active.pinned ? 'Désépingler' : 'Épingler'} onClick={() => update({ pinned: !active.pinned })}>{active.pinned ? <PinOff size={15} /> : <Pin size={15} />}</button>
              <ReadAloud id={'note:' + active.id} text={`${active.title}.

${active.body || ''}`} settings={settings} compact />
              <button className="icon-btn" title="Exporter en Word ou PDF" onClick={() => exportDoc(active.title, active.body)}><FileDown size={15} /></button>
              <button className="icon-btn" title="Supprimer" onClick={remove}><Trash2 size={15} /></button>
            </div>
            <div className="note-tags">
              <Tag size={13} className="muted" />
              <Tags key={active.id} tags={active.tags || []} known={[...new Set(notes.flatMap((n) => n.tags || []))]} onChange={(tags) => update({ tags })} />
              {active.indexedAt && active.indexedAt >= active.updated ? <span className="chip actif">dans les Connaissances</span> : null}
            </div>
            {view === 'edit' ? (
              <NoteEditor id={active.id} value={active.body} onChange={(body) => update({ body })} onLink={openLink}
                placeholder="Écrivez… # pour un titre, - pour une liste, [[Titre]] pour relier une autre note." />
            ) : <Preview body={active.body} onLink={openLink} />}
            <div className="note-foot">
              <button className="pill" disabled={!!busy || !settings.model} onClick={() => ai('summary')}>{busy === 'summary' ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Résumer</button>
              <button className="pill" disabled={!!busy || !settings.model} onClick={() => ai('improve')}>{busy === 'improve' ? <Loader2 size={12} className="spin" /> : <Wand2 size={12} />} Améliorer</button>
              <button className="pill" disabled={!!busy || !settings.model} onClick={() => ai('tasks')}>{busy === 'tasks' ? <Loader2 size={12} className="spin" /> : <ListChecks size={12} />} Extraire les tâches</button>
              <button className="pill" onClick={() => onAsk(`À propos de ma note « ${active.title} » :\n\n${active.body}\n\nMa question : `)}><Sparkles size={12} /> Discuter de cette note</button>
              {backlinks.length > 0 && (
                <span className="backlinks"><Link2 size={12} /> Citée dans : {backlinks.map((b) => <button key={b.id} className="wikilink" onClick={() => setActiveId(b.id)}>{b.title}</button>)}</span>
              )}
            </div>
          </div>
        ) : (
          <div className="card note-editor empty"><Empty icon={NotebookPen} action="Écrire une note" onAction={() => create()}>Sélectionnez une note ou créez-en une.</Empty></div>
        )}
      </div>
    </div>
  );
}
