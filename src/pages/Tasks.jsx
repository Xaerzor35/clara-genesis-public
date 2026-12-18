import { useMemo, useState } from 'react';
import { SquareCheckBig, Plus, Check, Trash2, Flag, Repeat, CalendarDays, ListTree, ChevronDown, ChevronUp, StickyNote, LayoutGrid } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { PageTitle, Tabs, Empty } from '../components/ui.jsx';
import { TickButton } from '../components/TickButton.jsx';
import { PRIORITIES, REPEATS, bucketOf, sortTasks, dueLabel, dayWrap } from '../tasks.js';

const BUCKETS = { overdue: 'En retard', today: "Aujourd'hui", week: 'Cette semaine', later: 'Plus tard', nodate: 'Sans échéance' };

function TaskRow({ t, data, open, onOpen }) {
  const { setTasks, projects } = data;
  const today = localDate();
  const up = (patch) => setTasks((l) => l.map((x) => (x.id === t.id ? { ...x, ...patch } : x)));
  const subs = t.subtasks || [];
  const setSubs = (fn) => setTasks((l) => l.map((x) => (x.id === t.id ? { ...x, subtasks: fn(x.subtasks || []) } : x)));
  const project = projects.find((p) => p.id === t.projectId);
  const b = bucketOf(t, today);
  return (
    <div data-flip={t.id} className={'task' + (t.done ? ' done' : '') + (open ? ' open' : '')}>
      <div className="task-line">
        <TickButton task={t} tasks={data.tasks} setTasks={setTasks} title={t.repeat ? 'Terminer (la prochaine occurrence sera créée)' : 'Terminer'} />
        <span className="task-title" onClick={onOpen}><span className="tk">{t.title}</span></span>
        <span className="task-chips">
          {t.priority > 1 && <span className={'tchip ' + PRIORITIES[t.priority].cls}><Flag size={11} />{PRIORITIES[t.priority].label}</span>}
          {t.due && <span className={'tchip' + (!t.done && b === 'overdue' ? ' late' : !t.done && b === 'today' ? ' today' : '')}><CalendarDays size={11} />{dueLabel(t.due, today)}</span>}
          {t.repeat && <span className="tchip" title={REPEATS[t.repeat]}><Repeat size={11} /></span>}
          {subs.length > 0 && <span className="tchip"><ListTree size={11} />{subs.filter((s) => s.done).length}/{subs.length}</span>}
          {t.notes && <span className="tchip"><StickyNote size={11} /></span>}
          {project && <span className="tchip proj" style={{ '--pc': project.color }}><LayoutGrid size={11} />{project.name}</span>}
        </span>
        <button className="muted" onClick={onOpen} title="Détails">{open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
        <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(setTasks, (x) => x.id === t.id, `Tâche « ${t.title} » supprimée`)}><Trash2 size={15} /></button>
      </div>
      {open && (
        <div className="task-edit">
          <input aria-label="Titre de la tâche" className="field" value={t.title} onChange={(e) => up({ title: e.target.value })} />
          <div className="task-props">
            <label><span className="lbl">Échéance</span><input className="field" type="date" value={t.due || ''} onChange={(e) => up({ due: e.target.value || null })} /></label>
            <label><span className="lbl">Priorité</span>
              <select className="field" value={t.priority || 1} onChange={(e) => up({ priority: Number(e.target.value) })}>
                {[3, 2, 1].map((p) => <option key={p} value={p}>{PRIORITIES[p].label}</option>)}</select></label>
            <label><span className="lbl">Répétition</span>
              <select className="field" value={t.repeat || ''} onChange={(e) => up({ repeat: e.target.value || null })}>
                {Object.entries(REPEATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label><span className="lbl">Projet</span>
              <select className="field" value={t.projectId || ''} onChange={(e) => up({ projectId: e.target.value || null })}>
                <option value="">Aucun</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          </div>
          <span className="lbl">Sous-tâches</span>
          <div className="subtasks">
            {subs.map((s) => (
              <div key={s.id} className={'subtask' + (s.done ? ' done' : '')}>
                <button className={'check small' + (s.done ? ' on' : '')} role="checkbox" aria-checked={!!s.done} aria-label={s.title} onClick={() => up({ subtasks: subs.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })}>{s.done && <Check size={11} strokeWidth={3} />}</button>
                <input aria-label="Titre de la sous-tâche" className="inline-edit" value={s.title} onChange={(e) => up({ subtasks: subs.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)) })} />
                <button className="muted" title="Supprimer la sous-tâche" onClick={() => data.removeWithUndo(setSubs, (x) => x.id === s.id, `Sous-tâche « ${s.title} » supprimée`)}><Trash2 size={12} /></button>
              </div>
            ))}
            <input className="inline-edit add-sub" placeholder="+ Ajouter une sous-tâche (Entrée)"
              onKeyDown={(e) => { if (e.key === 'Enter' && e.target.value.trim()) { up({ subtasks: [...subs, { id: uid(), title: e.target.value.trim(), done: false }] }); e.target.value = ''; } }} />
          </div>
          <span className="lbl">Notes</span>
          <textarea className="field" rows={2} value={t.notes || ''} onChange={(e) => up({ notes: e.target.value })} placeholder="Détails, liens…" />
        </div>
      )}
    </div>
  );
}

export default function Tasks({ data }) {
  const { tasks, setTasks, log } = data;
  const [tab, setTabRaw] = useState('today');
  const setTab = (v) => { setTabRaw(v); setLimit(150); };
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [priority, setPriority] = useState(1);
  const [openId, setOpenId] = useState(null);
  const [limit, setLimit] = useState(150); // affichage par paquets : reste fluide avec des milliers de tâches
  const today = localDate();

  const add = () => {
    if (!title.trim()) return;
    const t = { id: uid(), title: title.trim(), done: false, created: Date.now(), due: due || (tab === 'today' ? today : null), priority, status: 'todo', subtasks: [] };
    setTasks((l) => [t, ...l]);
    log(`Nouvelle tâche : ${t.title}`);
    setTitle(''); setDue(''); setPriority(1);
  };

  const open = tasks.filter((t) => !t.done);
  const counts = {
    today: open.filter((t) => ['overdue', 'today'].includes(bucketOf(t, today))).length,
    week: open.filter((t) => bucketOf(t, today) === 'week').length,
    overdue: open.filter((t) => bucketOf(t, today) === 'overdue').length,
  };
  const shown = useMemo(() => {
    const f = {
      today: (t) => !t.done && ['overdue', 'today'].includes(bucketOf(t, today)),
      week: (t) => !t.done && ['today', 'week'].includes(bucketOf(t, today)),
      all: (t) => !t.done,
      nodate: (t) => !t.done && !t.due,
      done: (t) => t.done,
    }[tab];
    return sortTasks(tasks.filter(f));
  }, [tasks, tab, today]);
  const wrap = useMemo(() => dayWrap(tasks, today), [tasks, today]);
  const visible = shown.slice(0, limit);
  const groups = tab === 'all' ? Object.keys(BUCKETS).map((b) => [b, visible.filter((t) => bucketOf(t, today) === b)]).filter(([, l]) => l.length) : [[null, visible]];

  return (
    <div className="page">
      <PageTitle icon={SquareCheckBig} title="Tâches" sub={`${open.length} en cours${counts.overdue ? ` · ${counts.overdue} en retard` : ''}`} />
      <div className="card task-add">
        <input className="field" autoFocus placeholder="Ajouter une tâche…" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <input className="field" type="date" title="Échéance" value={due} onChange={(e) => setDue(e.target.value)} style={{ width: 160, flex: 'none' }} />
        <select className="field" title="Priorité" value={priority} onChange={(e) => setPriority(Number(e.target.value))} style={{ width: 120, flex: 'none' }}>
          {[3, 2, 1].map((p) => <option key={p} value={p}>{PRIORITIES[p].label}</option>)}</select>
        <button className="btn" onClick={add}><Plus size={16} /> Ajouter</button>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'today', label: "Aujourd'hui", count: counts.today || undefined },
        { id: 'week', label: 'Cette semaine', count: counts.week || undefined },
        { id: 'all', label: 'Toutes', count: open.length || undefined },
        { id: 'nodate', label: 'Sans échéance' },
        { id: 'done', label: 'Terminées' },
      ]} />
      {groups.map(([b, list]) => (
        <div key={b || 'x'} style={{ marginBottom: 14 }}>
          {b && <div data-flip={`groupe-${b}`} className={'task-group' + (b === 'overdue' ? ' late' : '')}>{BUCKETS[b]} <span>{list.length}</span></div>}
          <div className="list">
            {list.map((t) => <TaskRow key={t.id} t={t} data={data} open={openId === t.id} onOpen={() => setOpenId(openId === t.id ? null : t.id)} />)}
          </div>
        </div>
      ))}
      {shown.length > limit && (
        <button className="btn ghost" style={{ margin: '4px auto 16px', display: 'flex' }} onClick={() => setLimit((n) => n + 300)}>
          Afficher plus ({shown.length - limit} tâche{shown.length - limit > 1 ? 's' : ''} restante{shown.length - limit > 1 ? 's' : ''})</button>
      )}
      {!shown.length && tab === 'today' && (wrap.done > 0 || wrap.tomorrow.length > 0) ? (
        <div className={'day-wrap' + (wrap.tomorrow.length ? ' two' : '')}>
          <div className="card"><Empty icon={wrap.done ? Check : SquareCheckBig} action="Préparer demain" onAction={() => { setDue(wrap.date); document.querySelector('.task-add input')?.focus(); }}>
            <b>{wrap.done ? 'Journée terminée' : "Rien de prévu aujourd'hui"}</b>
            {wrap.done ? `${wrap.done} tâche${wrap.done > 1 ? 's' : ''} accomplie${wrap.done > 1 ? 's' : ''} aujourd'hui.` : 'Vous pouvez prendre de l’avance, ou souffler.'}
          </Empty></div>
          {wrap.tomorrow.length > 0 && (
            <section className="card">
              <div className="card-head"><CalendarDays size={18} className="ic" /><h3>Demain <small>({wrap.tomorrow.length})</small></h3></div>
              <div className="list">{wrap.tomorrow.slice(0, 12).map((t) => <TaskRow key={t.id} t={t} data={data} open={openId === t.id} onOpen={() => setOpenId(openId === t.id ? null : t.id)} />)}</div>
            </section>
          )}
        </div>
      ) : !shown.length && <Empty icon={SquareCheckBig} action="Noter une tâche" focus="Ajouter une tâche">{tab === 'today' ? "Rien de prévu aujourd'hui. Profitez-en, ou ajoutez une tâche ci-dessus." : 'Aucune tâche ici.'}</Empty>}
    </div>
  );
}
