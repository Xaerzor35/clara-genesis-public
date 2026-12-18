import { useState } from 'react';
import { Goal as Target, Plus, Sparkles, Loader2, Trash2, CalendarDays, MessageSquare, Pause, Play, Trophy, AlertTriangle } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { PageTitle, Tabs, Empty } from '../components/ui.jsx';
import { RingGauge } from '../components/HomeBanner.jsx';
import StepLine, { deadlineText } from '../components/StepLine.jsx';
import { TickButton } from '../components/TickButton.jsx';
import { dueLabel } from '../tasks.js';
import { CHECK_EVERY, goalProgress, planPrompt } from '../goals.js';
import { moodSrc, MOOD_FOR } from '../clara.js';

const STATUS = { actif: 'En cours', pause: 'En pause', atteint: 'Atteint' };

/** Objectifs suivis dans la durée : un but, des étapes (tâches liées), des points réguliers avec CLARA. */
export default function Goals({ data, settings, onAsk }) {
  const { goals = [], setGoals, tasks, setTasks } = data;
  const [tab, setTab] = useState('actif');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(null);
  const [step, setStep] = useState({});
  const today = localDate();
  const patch = (id, p) => setGoals((l) => l.map((g) => (g.id === id ? { ...g, ...p } : g)));

  const create = () => {
    if (!form?.title?.trim()) return;
    const g = { id: uid(), title: form.title.trim(), why: form.why || '', deadline: form.deadline || '', status: 'actif', checkEvery: form.checkEvery || 'weekly', created: Date.now(), log: [] };
    setGoals((l) => [g, ...l]);
    data.log(`Objectif créé : ${g.title}`);
    setForm(null);
    if (settings.model) plan(g);
  };

  const plan = async (g) => {
    setBusy(g.id);
    try {
      const existing = tasks.filter((t) => t.goalId === g.id).map((t) => t.title);
      const j = parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.3,
        prompt: planPrompt(g, today) + (existing.length ? `\nÉtapes déjà prévues (ne pas les répéter) : ${existing.join(' ; ')}` : '') }));
      const items = (j?.etapes || []).filter((x) => x?.titre).slice(0, 12);
      if (!items.length) throw new Error('aucune étape proposée, réessayez');
      setTasks((l) => [...items.map((x) => ({
        id: uid(), title: String(x.titre), done: false, created: Date.now(), status: 'todo', priority: 2, subtasks: [], goalId: g.id,
        due: /^\d{4}-\d{2}-\d{2}$/.test(x.echeance || '') ? (g.deadline && x.echeance > g.deadline ? g.deadline : x.echeance) : null,
      })), ...l]);
      patch(g.id, { log: [{ at: Date.now(), text: `CLARA a proposé ${items.length} étapes.` }, ...(g.log || [])] });
    } catch (e) { alert('Planification impossible : ' + e.message); }
    setBusy(null);
  };

  const addStep = (g) => {
    const s = (step[g.id] || '').trim();
    if (!s) return;
    setTasks((l) => [{ id: uid(), title: s, done: false, created: Date.now(), status: 'todo', priority: 2, subtasks: [], goalId: g.id, due: null }, ...l]);
    setStep({ ...step, [g.id]: '' });
  };

  const checkIn = (g) => {
    const p = goalProgress(g, tasks, today);
    patch(g.id, { lastCheck: today });
    onAsk(`Faisons le point sur mon objectif « ${g.title} »${g.why ? ` (pourquoi : ${g.why})` : ''}${g.deadline ? `, à atteindre pour le ${g.deadline}` : ''}.\n`
      + `Étapes : ${p.steps.map((t) => `${t.done ? '[fait]' : t.due && t.due < today ? '[en retard]' : '[à faire]'} ${t.title}${t.due ? ` (${t.due})` : ''}`).join(' ; ') || 'aucune'}.\n`
      + 'Dis-moi où j’en suis en 3 lignes, ce qui coince, et la prochaine petite action à faire aujourd’hui. Si le plan doit changer, propose les ajustements.');
  };

  const remove = (g) => {
    const n = tasks.filter((t) => t.goalId === g.id && !t.done).length;
    if (!window.confirm(`Supprimer l'objectif « ${g.title} » ?${n ? `\nSes ${n} étape(s) restante(s) resteront dans vos tâches.` : ''}`)) return;
    setTasks((l) => l.map((t) => (t.goalId === g.id ? { ...t, goalId: null } : t)));
    data.removeWithUndo(setGoals, (x) => x.id === g.id, `Objectif « ${g.title} » supprimé`);
  };

  const shown = goals.filter((g) => g.status === tab);
  return (
    <div className="page">
      <PageTitle icon={Target} title="Objectifs" sub="Un but sur plusieurs semaines : CLARA le découpe en étapes et fait le point avec vous.">
        <button className="btn" onClick={() => setForm({ title: '', why: '', deadline: '', checkEvery: 'weekly' })}><Plus size={16} /> Nouvel objectif</button>
      </PageTitle>

      {form && (
        <div className="card glow" style={{ marginBottom: 16 }}>
          <input className="field" autoFocus placeholder="Mon objectif (ex. Préparer le déménagement, Courir 10 km, Trouver un stage…)" value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && create()} style={{ marginBottom: 10 }} />
          <div className="task-props" style={{ gridTemplateColumns: 'minmax(0,2fr) 170px 190px' }}>
            <label><span className="lbl">Pourquoi (ça aide à rester motivé)</span><input className="field" value={form.why} onChange={(e) => setForm({ ...form, why: e.target.value })} /></label>
            <label><span className="lbl">Pour quand</span><input className="field" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} /></label>
            <label><span className="lbl">Faire le point</span>
              <select className="field" value={form.checkEvery} onChange={(e) => setForm({ ...form, checkEvery: e.target.value })}>
                {Object.entries(CHECK_EVERY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="btn ghost" onClick={() => setForm(null)}>Annuler</button>
            <button className="btn" onClick={create} disabled={!form.title.trim()}><Sparkles size={15} /> Créer{settings.model ? ' et découper en étapes' : ''}</button>
          </div>
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={Object.entries(STATUS).map(([id, label]) => ({ id, label, count: goals.filter((g) => g.status === id).length || undefined }))} />

      {!shown.length && !form && (tab === 'actif'
        ? <Empty icon={Target} action="Fixer un objectif" onAction={() => setForm({ title: '', why: '', deadline: '', checkEvery: 'weekly' })}>Aucun objectif en cours. Fixez-en un : CLARA vous aide à le tenir, étape par étape.</Empty>
        : <Empty icon={Target}>Rien ici pour l’instant.</Empty>)}

      <div className="goals">
        {(() => {
          const won = goals.filter((g) => g.status === 'atteint' && g.reachedAt && Date.now() - g.reachedAt < 3 * 86400000);
          return won.length > 0 && tab !== 'atteint' ? (
            <section className="mood-banner celebrate">
              <img src={moodSrc(MOOD_FOR.success)} alt="" />
              <div><b>Bravo, objectif atteint !</b><small>{won.map((g) => g.title).join(' · ')}</small></div>
              <button className="pill" onClick={() => setTab('atteint')}><Trophy size={12} /> Voir</button>
            </section>
          ) : null;
        })()}
        {shown.map((g) => {
          const p = goalProgress(g, tasks, today);
          return (
            <section key={g.id} className="card goal">
              <div className="goal-head">
                <RingGauge value={p.pct} size={88} label={`${p.pct}%`} sub={`${p.done}/${p.total}`} tone={p.pct === 100 ? 'var(--green)' : 'var(--orange)'} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <input aria-label="Titre de l'objectif" className="title-input" value={g.title} onChange={(e) => patch(g.id, { title: e.target.value })} />
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    {[g.why, g.deadline && `pour le ${new Date(g.deadline + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}${g.status === 'actif' ? ` (${deadlineText(p.daysLeft)})` : ''}`].filter(Boolean).join(' · ') || 'Sans échéance'}</div>
                  {p.next && g.status === 'actif' && <div className="goal-next"><span className="tech">Prochaine étape</span><b>{p.next.title}</b>{p.next.due && <span className={'tchip' + (p.next.due < today ? ' late' : '')}><CalendarDays size={11} />{dueLabel(p.next.due, today)}</span>}</div>}
                </div>
                {g.status === 'actif' && <button className="pill" onClick={() => checkIn(g)} disabled={!settings.model}><MessageSquare size={12} /> Faire le point</button>}
                {g.status === 'actif' && <button className="pill" onClick={() => plan(g)} disabled={busy === g.id || !settings.model}>
                  {busy === g.id ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} {p.total ? 'Compléter le plan' : 'Découper en étapes'}</button>}
                {g.status === 'actif' && p.total > 0 && p.done === p.total && <button className="pill ok" onClick={() => { patch(g.id, { status: 'atteint', reachedAt: Date.now() }); data.log(`Objectif atteint : ${g.title} 🎉`); }}><Trophy size={12} /> Atteint !</button>}
                {g.status === 'actif'
                  ? <button className="icon-btn" title="Mettre en pause" onClick={() => patch(g.id, { status: 'pause' })}><Pause size={14} /></button>
                  : <button className="icon-btn" title="Reprendre" onClick={() => patch(g.id, { status: 'actif' })}><Play size={14} /></button>}
                <button className="icon-btn" title="Supprimer" onClick={() => remove(g)}><Trash2 size={14} /></button>
              </div>
              <StepLine steps={p.steps} deadline={g.deadline} today={today} labels />
              {p.late.length > 0 && g.status === 'actif' && <div className="goal-warn"><AlertTriangle size={13} /> {p.late.length} étape{p.late.length > 1 ? 's' : ''} en retard</div>}
              <div className="list">
                {[...p.steps].sort((a, b) => (a.done - b.done) || (a.due || '9999').localeCompare(b.due || '9999')).map((t) => (
                  <div key={t.id} data-flip={t.id} className={'item' + (t.done ? ' done' : '')}>
                    <TickButton task={t} tasks={data.tasks} setTasks={setTasks} />
                    <span className="txt"><span className="tk">{t.title}</span></span>
                    <input type="date" className="field small goal-date" value={t.due || ''} onChange={(e) => setTasks((l) => l.map((x) => (x.id === t.id ? { ...x, due: e.target.value || null } : x)))} title="Échéance" />
                    {t.due && !t.done && <span className={'tchip' + (t.due < today ? ' late' : '')}><CalendarDays size={11} />{dueLabel(t.due, today)}</span>}
                    <button className="muted" title="Retirer l'étape" onClick={() => data.removeWithUndo(setTasks, (x) => x.id === t.id, `Étape « ${t.title} » supprimée`)}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
              {g.status === 'actif' && (
                <div className="form-row" style={{ margin: '10px 0 0' }}>
                  <input className="field" placeholder="Ajouter une étape…" value={step[g.id] || ''} onChange={(e) => setStep({ ...step, [g.id]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addStep(g)} />
                  <select className="field small" style={{ flexBasis: 200 }} value={g.checkEvery || 'weekly'} onChange={(e) => patch(g.id, { checkEvery: e.target.value })} title="Fréquence des points">
                    {Object.entries(CHECK_EVERY).map(([k, v]) => <option key={k} value={k}>Point : {v.toLowerCase()}</option>)}</select>
                </div>
              )}
              {g.status === 'actif' && g.lastCheck && <p className="muted" style={{ fontSize: 11.5, margin: '8px 0 0' }}>Dernier point le {new Date(g.lastCheck + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
