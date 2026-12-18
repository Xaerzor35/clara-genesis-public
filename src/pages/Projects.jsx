import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LayoutGrid, Plus, ArrowLeft, ArrowRight, Trash2, Sparkles, Loader2, CalendarDays, List, Columns3, Flag } from 'lucide-react';
import { uid } from '../bridge.js';
import { PRIORITIES, STATUSES, statusOf, setTaskStatus, sortTasks, dueLabel } from '../tasks.js';
import { askOnce, parseJson } from '../ai.js';
import { PageTitle, Empty } from '../components/ui.jsx';
import { RingGauge } from '../components/HomeBanner.jsx';
import StepLine, { deadlineText } from '../components/StepLine.jsx';
import { daysTo, stepNodes } from '../goals.js';
import { TickButton } from '../components/TickButton.jsx';
import { morph, rearrange } from '../motion.js';

const COLORS = { '#ff8a00': 'Orange', '#3b82f6': 'Bleu', '#22c55e': 'Vert', '#8b5cf6': 'Violet', '#ec4899': 'Rose', '#14b8a6': 'Turquoise', '#ef4444': 'Rouge', '#f59e0b': 'Ambre' };
const colorOf = (p) => p.color || '#ff8a00'; // projets créés sans couleur (v2.23.1 à 2.25.0)
/** Nom de transition : la carte et la page du projet sont le même objet pendant le mouvement. */
const vt = (on, name) => (on ? { viewTransitionName: name } : undefined);
const STATUS = { actif: 'En cours', pause: 'En pause', termine: 'Terminé' };

function progress(p, tasks) {
  const t = tasks.filter((x) => x.projectId === p.id);
  return { steps: t, next: stepNodes(t).nodes.find((x) => x.state === 'next' || x.state === 'late'), left: daysTo(p.deadline), total: t.length, done: t.filter((x) => x.done).length, pct: t.length ? Math.round((t.filter((x) => x.done).length / t.length) * 100) : 0 };
}

export default function Projects({ data, settings, onAsk }) {
  const { projects, setProjects, tasks, log } = data;
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  const open = projects.find((p) => p.id === openId);
  const nextColor = Object.keys(COLORS)[projects.length % Object.keys(COLORS).length];
  const [moving, setMoving] = useState(null); // projet dont la carte s'ouvre ou se referme
  const [moved, setMoved] = useState(false); // déjà animé : les blocs n'arrivent pas une seconde fois
  const page = useRef(null);
  const listTop = useRef(0);
  /** Ouvre la page d'un projet (id) ou revient à la liste (null). */
  const show = (id) => {
    if (id) listTop.current = page.current?.scrollTop || 0;
    flushSync(() => setMoving(id || openId));
    morph(() => { flushSync(() => { setMoved(true); setOpenId(id); }); if (!id && page.current) page.current.scrollTop = listTop.current; }).then(() => setMoving(null));
  };

  // Le bouton Retour global ferme d'abord le détail du projet.
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => { e.preventDefault(); show(null); };
    window.addEventListener('clara:back', h);
    return () => window.removeEventListener('clara:back', h);
  }, [open]);

  const create = () => {
    if (!form?.name?.trim()) return;
    const p = { id: uid(), name: form.name.trim(), desc: form.desc || '', deadline: form.deadline || '', color: form.color || nextColor, status: 'actif', notes: '', created: Date.now() };
    setProjects((l) => [p, ...l]);
    log(`Nouveau projet : ${p.name}`);
    setForm(null);
    setOpenId(p.id);
  };

  if (open) return <ProjectDetail p={open} data={data} settings={settings} onAsk={onAsk} onBack={() => show(null)} moving={moving === open.id} moved={moved} />;

  return (
    <div className={'page' + (moved ? ' no-in' : '')} ref={page}>
      <PageTitle icon={LayoutGrid} title="Projets" sub={`${projects.filter((p) => p.status === 'actif').length} projet(s) en cours`}>
        <button className="btn" onClick={() => setForm({ color: nextColor })}><Plus size={16} /> Nouveau projet</button>
      </PageTitle>

      {form && (
        <div className="card glow" style={{ marginBottom: 16 }}>
          <div className="form-row">
            <input className="field" autoFocus placeholder="Nom du projet" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && create()} />
            <input aria-label="Échéance du projet" className="field small" type="date" value={form.deadline || ''} onChange={(e) => setForm({ ...form, deadline: e.target.value })} style={{ flexBasis: 170 }} />
          </div>
          <textarea className="field" rows={2} placeholder="Objectif / description (CLARA s'en servira pour planifier)" value={form.desc || ''}
            onChange={(e) => setForm({ ...form, desc: e.target.value })} style={{ marginBottom: 12 }} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {Object.entries(COLORS).map(([c, name]) => <button key={c} title={name} aria-pressed={form.color === c} className={'swatch' + (form.color === c ? ' on' : '')} style={{ background: c }} onClick={() => setForm({ ...form, color: c })} />)}
            <span style={{ flex: 1 }} />
            <button className="btn ghost" onClick={() => setForm(null)}>Annuler</button>
            <button className="btn" onClick={create}>Créer</button>
          </div>
        </div>
      )}

      {projects.length === 0 && !form && (
        <Empty icon={LayoutGrid} action="Lancer un projet" onAction={() => setForm({ color: nextColor })}>Aucun projet. Créez-en un : CLARA peut le découper en tâches pour vous.</Empty>
      )}

      <div className="cards-grid">
        {projects.map((p) => {
          const pr = progress(p, tasks);
          return (
            <button key={p.id} className="card project-card" onClick={() => show(p.id)} style={{ '--pc': colorOf(p), ...vt(moving === p.id, 'card-open') }}>
              <div className="pc-top">
                <span style={vt(moving === p.id, 'card-ring')}><RingGauge value={pr.pct} size={78} label={`${pr.pct}%`} tone={colorOf(p)} /></span>
                <div><b>{p.name}</b><p className="muted">{p.desc || 'Pas de description.'}</p></div>
                <span className={'chip ' + p.status}>{STATUS[p.status]}</span>
              </div>
              <div className="pc-next"><span className="tech">{pr.next ? 'Prochaine étape' : 'Étapes'}</span><b>{pr.next ? pr.next.title : pr.total ? 'Tout est fait.' : 'Aucune étape pour l’instant.'}</b></div>
              <StepLine steps={pr.steps} deadline={p.deadline} />
              <div className="pc-foot"><span>{pr.done}/{pr.total} tâche{pr.total > 1 ? 's' : ''}</span>
                {p.deadline && <span className={pr.left < 0 && p.status !== 'termine' ? 'late' : ''}><CalendarDays size={12} />{new Date(p.deadline + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}{p.status !== 'termine' && ` · ${deadlineText(pr.left)}`}</span>}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ProjectDetail({ p, data, settings, onAsk, onBack, moving, moved }) {
  const { setProjects, tasks, setTasks, log } = data;
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(p.view || 'list');
  const [over, setOver] = useState(null);
  useEffect(() => { if (view !== (p.view || 'list')) update({ view }); }, [view]);  
  const list =tasks.filter((t) => t.projectId === p.id);
  const pr = progress(p, tasks);
  const update = (patch) => setProjects((l) => l.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));

  const grab = useRef(null); // carte du tableau prise à la souris : point saisi et taille
  const board = useRef(null);
  /** Change une tâche de colonne ; `from` : endroit où la carte a été lâchée. */
  const moveTo = (id, st, from) => rearrange(board.current, id, () => flushSync(() => setTasks((l) => setTaskStatus(l, id, st))), { from });

  const add = (t) => setTasks((l) => [...l, { id: uid(), title: t, done: false, created: Date.now(), projectId: p.id, status: 'todo', priority: 1, subtasks: [] }]);

  const plan = async () => {
    setBusy(true);
    try {
      const existing = list.map((t) => '- ' + t.title).join('\n') || '(aucune)';
      const out = await askOnce({
        model: settings.model, json: true,
        prompt: `Projet : « ${p.name} ».\nObjectif : ${p.desc || 'non précisé'}.\nÉchéance : ${p.deadline || 'aucune'}.\nTâches existantes :\n${existing}\n\n`
          + 'Propose entre 5 et 10 nouvelles tâches concrètes, courtes et ordonnées pour mener ce projet à bien, sans répéter les tâches existantes. '
          + 'Réponds uniquement en JSON : {"taches": ["...", "..."]}',
      });
      const j = parseJson(out);
      const items = (j?.taches || j?.tasks || []).filter((x) => typeof x === 'string');
      items.forEach(add);
      log(`CLARA a planifié ${items.length} tâches pour « ${p.name} »`);
      if (!items.length) alert("CLARA n'a pas pu proposer de tâches. Réessayez.");
    } catch (e) {
      alert('Erreur IA : ' + e.message);
    }
    setBusy(false);
  };

  const remove = () => {
    if (!window.confirm(`Supprimer le projet « ${p.name} » et ses ${list.length} tâche(s) ?`)) return;
    setTasks((l) => l.filter((t) => t.projectId !== p.id));
    setProjects((l) => l.filter((x) => x.id !== p.id));
    onBack();
  };

  return (
    <div className={'page' + (moved ? ' no-in' : '')} style={vt(moving, 'card-open')}>
      <button className="pill" onClick={onBack} style={{ marginBottom: 14 }}><ArrowLeft size={13} /> Tous les projets</button>
      <div className="page-title">
        <span style={vt(moving, 'card-ring')}><RingGauge value={pr.pct} size={78} label={`${pr.pct}%`} tone={colorOf(p)} /></span>
        <div style={{ flex: 1 }}>
          <input aria-label="Nom du projet" className="title-input" value={p.name} onChange={(e) => update({ name: e.target.value })} />
          <p>{pr.done}/{pr.total} tâches terminées{p.deadline && p.status !== 'termine' ? ` · échéance ${deadlineText(pr.left)}` : ''}</p>
        </div>
        <select aria-label="Statut du projet" className="field" style={{ width: 140 }} value={p.status} onChange={(e) => update({ status: e.target.value })}>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input aria-label="Échéance du projet" className="field" type="date" style={{ width: 160 }} value={p.deadline} onChange={(e) => update({ deadline: e.target.value })} />
        <button className="icon-btn" title="Supprimer le projet" onClick={remove}><Trash2 size={16} /></button>
      </div>
      {pr.total > 0 && <div className="card step-card" style={{ '--pc': colorOf(p) }}><StepLine steps={pr.steps} deadline={p.deadline} labels /></div>}

      <div style={{ display: 'grid', gridTemplateColumns: view === 'kanban' ? 'minmax(0,1fr)' : 'minmax(0,1.4fr) minmax(0,1fr)', gap: 16 }}>
        <section className="card">
          <div className="card-head"><h3>Tâches du projet</h3>
            <div className="seg right">
              <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} title="Liste"><List size={14} /> Liste</button>
              <button className={view === 'kanban' ? 'on' : ''} onClick={() => setView('kanban')} title="Kanban"><Columns3 size={14} /> Kanban</button>
            </div>
            <button className="btn"onClick={plan} disabled={busy || !settings.model}>
              {busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Planifier avec CLARA</button>
          </div>
          <div className="form-row">
            <input className="field" placeholder="Ajouter une tâche…" value={title} onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && title.trim()) { add(title.trim()); setTitle(''); } }} />
          </div>
          {view === 'list' ? (
            <div className="list">
              {sortTasks(list).map((t) => (
                <div className={'item' + (t.done ? ' done' : '')} key={t.id} data-flip={t.id}>
                  <TickButton task={t} tasks={data.tasks} setTasks={setTasks} />
                  <span className="txt"><span className="tk">{t.title}</span></span>
                  {t.due && <span className="tchip"><CalendarDays size={11} />{dueLabel(t.due)}</span>}
                  <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(setTasks, (x) => x.id === t.id, `Tâche « ${t.title} » supprimée`)}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          ) : (
            <div className="kanban" ref={board}>
              {Object.entries(STATUSES).map(([st, label]) => {
                const col = sortTasks(list.filter((t) => statusOf(t) === st));
                return (
                  <div key={st} className={'kb-col' + (over === st ? ' over' : '')} data-status={st}
                    onDragOver={(e) => { e.preventDefault(); setOver(st); }} onDragLeave={() => setOver(null)}
                    onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/plain'); if (id) moveTo(id, st, grab.current && { left: e.clientX - grab.current.x, top: e.clientY - grab.current.y, bottom: e.clientY - grab.current.y + grab.current.h }); grab.current = null; }}>
                    <div className="kb-head">{label}<span>{col.length}</span></div>
                    {col.map((t) => (
                      <div key={t.id} data-flip={t.id} className={'kb-card' + (t.done ? ' done' : '')} draggable onDragStart={(e) => { const r = e.currentTarget.getBoundingClientRect(); grab.current = { x: e.clientX - r.left, y: e.clientY - r.top, h: r.height }; e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; }}>
                        <span>{t.title}</span>
                        <div className="kb-meta">
                          {t.priority > 1 && <span className={'tchip ' + PRIORITIES[t.priority].cls}><Flag size={10} />{PRIORITIES[t.priority].label}</span>}
                          {t.due && <span className="tchip"><CalendarDays size={10} />{dueLabel(t.due)}</span>}
                          <span style={{ flex: 1 }} />
                          {st !== 'done' && <button className="muted" title="Colonne suivante" onClick={() => moveTo(t.id, st === 'todo' ? 'doing' : 'done')}><ArrowRight size={13} /></button>}
                          <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(setTasks, (x) => x.id === t.id, `Tâche « ${t.title} » supprimée`)}><Trash2 size={12} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
          {!list.length && <p className="muted">Aucune tâche. Cliquez sur « Planifier avec CLARA » pour un plan automatique.</p>}
        </section>
        <section className="card">
          <div className="card-head"><h3>Description & notes</h3>
            <button className="pill right" onClick={() => onAsk(`Je travaille sur le projet « ${p.name} » (${p.desc}). Tâches : ${list.map((t) => (t.done ? '[fait] ' : '') + t.title).join(' ; ')}. Donne-moi ton avis et les risques à anticiper.`)}>
              <Sparkles size={12} /> Conseils</button></div>
          <label className="lbl">Objectif</label>
          <textarea aria-label="Objectif" className="field" rows={3} value={p.desc} onChange={(e) => update({ desc: e.target.value })} style={{ marginBottom: 12 }} />
          <label className="lbl">Notes</label>
          <textarea className="field" rows={12} value={p.notes} placeholder="Idées, liens, décisions…" onChange={(e) => update({ notes: e.target.value })} />
        </section>
      </div>
    </div>
  );
}
