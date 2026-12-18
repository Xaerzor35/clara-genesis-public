import { useEffect, useMemo, useState } from 'react';
import { BarChart3, ClipboardCheck, MessageSquareMore, Layers, Flame, Table2, LineChart, CalendarRange, Sparkles, Loader2, FileDown, NotebookPen, Timer, CalendarDays, TriangleAlert } from 'lucide-react';
import { askOnce } from '../ai.js';
import { weekFacts, weekStrip, factsMarkdown, reviewPrompt, weekOf } from '../review.js';
import MoodChart, { W, padL, padB, padT, Tip, Legend } from '../components/MoodChart.jsx';
import MoodFace, { MOOD_LABELS } from '../components/MoodFace.jsx';
import { eventKind } from '../calendar.js';
import { dueLabel } from '../tasks.js';
import { Markdown } from '../components/Markdown.jsx';
import { uid } from '../bridge.js';
import { bridge, pkey, localDate } from '../bridge.js';
import { ClaraText, PageTitle } from '../components/ui.jsx';
import StatusCard from '../components/StatusCard.jsx';
import { RingGauge, ActivityBars } from '../components/HomeBanner.jsx';
import { goalProgress } from '../goals.js';
import { weekDays, compareWeeks, trendText } from '../trend.js';
import { moodSrc, CLARA_MOODS, MOOD_FOR } from '../clara.js';

const dayKey = (t) => localDate(new Date(t));

/** N derniers jours (du plus ancien au plus récent). */
function lastDays(n) {
  return [...Array(n)].map((_, i) => {
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (n - 1 - i));
    return { key: localDate(d), label: d.toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 2), full: d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }) };
  });
}

/** Barres jumelles, jour par jour. Étiquette directe sur le maximum de la semaine, le reste au survol ou au clavier. */
function BarChart({ points, unit, goal, label, height = 160 }) {
  const [hover, setHover] = useState(null);
  const top = Math.max(goal || 0, 1, ...points.flatMap((p) => [p.value || 0, p.prev || 0]));
  const max = top < 4 ? 4 : top % 2 ? top + 1 : top; // graduations entières
  const H = height; const bw = (W - padL) / points.length; const barW = 20;
  const y = (v) => padT + (H - padT - padB) * (1 - v / max);
  const maxIdx = points.reduce((b, p, i) => (p.value > points[b].value ? i : b), 0);
  // Sommet arrondi, base carrée posée sur l'axe
  const bar = (x, v) => { const t = y(v); const h = H - padB - t; if (h <= 0) return ''; const r = Math.min(4, h); return `M${x},${H - padB}V${t + r}Q${x},${t} ${x + r},${t}H${x + barW - r}Q${x + barW},${t} ${x + barW},${t + r}V${H - padB}Z`; };
  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={label}>
        {[0, max / 2, max].map((t) => <g key={t}><line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="grid" /><text x={padL - 8} y={y(t) + 3.5} className="axis" textAnchor="end">{t}</text></g>)}
        {points.map((p, i) => {
          const cx = padL + bw * i + bw / 2;
          return (
            <g key={p.key} tabIndex={0} role="img" aria-label={`${p.full} : ${p.value} ${unit}, la semaine d'avant ${p.prev}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
              <rect x={padL + bw * i} y={padT} width={bw} height={H - padT - padB} className={'hit' + (hover === i ? ' on' : '')} />
              <path d={bar(cx - barW - 1, p.prev)} className="bar prev" /><path d={bar(cx + 1, p.value)} className="bar" />
              {i === maxIdx && p.value > 0 && hover == null && <text x={cx + 1 + barW / 2} y={y(p.value) - 5} className="val" textAnchor="middle">{p.value}</text>}
              <text x={cx} y={H - 6} className={'axis' + (i === points.length - 1 ? ' today' : '')} textAnchor="middle">{p.label}</text>
            </g>
          );
        })}
        {goal ? <><line x1={padL} x2={W} y1={y(goal)} y2={y(goal)} className="goal" /><text x={W - 2} y={y(goal) - 5} className="axis" textAnchor="end">objectif {goal}</text></> : null}
        <line x1={padL} x2={W} y1={H - padB} y2={H - padB} className="base" />
      </svg>
      {hover != null && <Tip p={points[hover]} x={padL + bw * hover + bw / 2} show={(v) => `${v ?? 0} ${unit}`} />}
      <Legend />
    </div>
  );
}

function Tile({ icon: I, value, label, sub, trend }) {
  return (
    <div className="card stat-tile">
      <span className="ci-box"><I size={22} /></span>
      <div><div className="stat-num">{value}</div><div className="stat-lbl">{label}</div>{sub && <div className="stat-sub">{sub}</div>}{trend && <div className="stat-trend">{trend}</div>}</div>
    </div>
  );
}

/** Tableau équivalent (accessibilité) pour chaque graphique. */
function DataTable({ rows, unit }) {
  const show = (v) => (v == null ? '—' : Number.isInteger(v) ? v : v.toFixed(1).replace('.', ','));
  return (
    <table className="table" style={{ marginTop: 6 }}>
      <thead><tr><th>Jour</th><th>{unit}</th><th>7 jours avant</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}><td>{r.full}</td><td>{show(r.value)}</td><td>{show(r.prev)}</td></tr>)}</tbody>
    </table>
  );
}

function ChartCard({ icon: I, title, sub, children, table }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="card">
      <div className="card-head"><I size={18} className="ic" /><h3>{title} {sub && <small>{sub}</small>}</h3>
        <button className="pill right" onClick={() => setAsTable(!asTable)} title="Basculer graphique / tableau">
          {asTable ? <><LineChart size={12} /> Graphique</> : <><Table2 size={12} /> Tableau</>}</button></div>
      {asTable ? table : children}
    </section>
  );
}

/** Frise des 7 derniers jours : un point par tâche terminée, l'humeur et les rendez-vous. */
function WeekDays({ data, today }) {
  return (
    <div className="wk-strip">
      {weekStrip(data, today).map((d) => {
        const name = new Date(d.date + 'T12:00');
        return (
          <div key={d.date} className={d.date === today ? 'today' : ''} title={d.done.length ? d.done.join('\n') : 'Aucune tâche terminée'}>
            <small>{d.date === today ? 'Aujourd’hui' : name.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}</small>
            <b>{d.done.length}<em>tâche{d.done.length > 1 ? 's' : ''}</em></b>
            <span className="wk-dots" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < d.done.length ? 'on' : ''} />)}</span>
            <span className="wk-foot">{d.mood ? <MoodFace v={d.mood} size={22} title={`Humeur : ${MOOD_LABELS[d.mood]}`} /> : <i className="wk-nomood" title="Humeur non notée" />}<span>{d.events} RDV</span></span>
          </div>
        );
      })}
    </div>
  );
}

/** Bilan de la semaine : faits réels + commentaire de CLARA, exportable en PDF ou en note. */
function WeekReview({ data, settings, onExport }) {
  const today = localDate();
  const facts = useMemo(() => weekFacts(data, today), [data, today]);
  const md = factsMarkdown(facts);
  const key = 'clara.review.' + weekOf(today);
  const [comment, setComment] = useState(() => localStorage.getItem(key) || '');
  const [busy, setBusy] = useState(false);
  const write = async () => {
    setBusy(true);
    try { const c = await askOnce({ model: settings.model, temperature: 0.4, prompt: reviewPrompt(settings.userName, md) }); setComment(c); localStorage.setItem(key, c); }
    catch (e) { alert('Bilan impossible : ' + e.message); }
    setBusy(false);
  };
  const full = md + (comment ? `\n\n## Le mot de CLARA\n${comment}` : '');
  return (
    <section className="card week-review">
      <div className="card-head"><CalendarRange size={18} className="ic" /><h3>Bilan de la semaine</h3>
        <div className="right" style={{ display: 'flex', gap: 6 }}>
          <button className="pill" onClick={write} disabled={busy || !settings.model}>{busy ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} {comment ? 'Réécrire le commentaire' : 'Commentaire de CLARA'}</button>
          {onExport && <button className="pill" onClick={() => onExport(`Bilan de la semaine du ${facts.from}`, full)}><FileDown size={12} /> PDF / Word</button>}
          <button className="pill" onClick={() => { data.setNotes((l) => [{ id: uid(), title: `Bilan de la semaine du ${new Date(facts.from + 'T12:00').toLocaleDateString('fr-FR')}`, body: full, tags: ['bilan'], pinned: false, created: Date.now(), updated: Date.now() }, ...(l || [])]); data.log('Bilan de la semaine enregistré dans Notes'); }}><NotebookPen size={12} /> Enregistrer en note</button>
        </div></div>
      <WeekDays data={data} today={today} />
      <div className="wr-cols">
        {(facts.goals.length > 0 || facts.habits.length > 0) && (
          <div className="wr-rings"><h4>Objectifs et habitudes</h4><div>
            {facts.goals.slice(0, 3).map((g, i) => <figure key={'g' + i}><RingGauge value={g.pct} size={84} label={`${g.pct}%`} tone="var(--orange)" /><figcaption title={g.title}>{g.title}<small>{g.done}/{g.total} étapes</small></figcaption></figure>)}
            {facts.habits.slice(0, Math.max(1, 4 - facts.goals.length)).map((h, i) => <figure key={'h' + i}><RingGauge value={(h.count / 7) * 100} size={84} label={`${h.count}/7`} tone="var(--cyan)" /><figcaption title={h.name}>{h.name}<small>jours tenus</small></figcaption></figure>)}
          </div></div>
        )}
        <div className="wr-next"><h4>Les 7 jours à venir</h4>
          {facts.next.slice(0, 4).map((e) => <div key={e.id} className={'wr-ev k-' + eventKind(e)}><i /><b>{new Date(e.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}</b><span>{e.title}</span><small>{e.allDay ? 'journée' : e.time}</small></div>)}
          {facts.next.length > 4 && <small className="muted">et {facts.next.length - 4} de plus</small>}
          {!facts.next.length && <p className="muted"><CalendarDays size={14} /> Aucun rendez-vous.</p>}
          {facts.late.length > 0 && <div className="wr-late"><TriangleAlert size={14} /><span>{facts.late.length} en retard : {facts.late.slice(0, 2).map((t) => `${t.title} (${dueLabel(t.due, today)})`).join(', ')}{facts.late.length > 2 ? '…' : ''}</span></div>}
        </div>
      </div>
      {comment && <div className="wr-comment"><Markdown text={comment} /></div>}
    </section>
  );
}

/** Bandeau « HUD » du tableau de bord : état de la journée, jauges, activité et humeur de CLARA. */
function HudStrip({ data, streak, doneWeek, msgPts, taskPts }) {
  const today = localDate();
  const late = data.tasks.filter((t) => !t.done && t.due && t.due < today).length;
  const dueToday = data.tasks.filter((t) => t.due === today);
  const dayPct = dueToday.length ? Math.round((dueToday.filter((t) => t.done).length / dueToday.length) * 100) : 100;
  const goals = (data.goals || []).filter((g) => g.status === 'actif');
  const goalPct = goals.length ? Math.round(goals.reduce((s, g) => s + goalProgress(g, data.tasks, today).pct, 0) / goals.length) : 0;
  const water = data.wellbeing?.water?.[today] || 0;
  const wGoal = data.wellbeing?.waterGoal || 8;
  const level = late > 5 ? 'alert' : late ? 'warn' : dueToday.length && dayPct < 100 ? 'info' : 'ok';
  const msg = { alert: `${late} tâches en retard : faisons le tri.`, warn: `${late} tâche${late > 1 ? 's' : ''} en retard.`,
    info: `${dueToday.length - dueToday.filter((t) => t.done).length} tâche(s) prévue(s) aujourd'hui.`, ok: 'Tout est à jour. Bravo !' }[level];
  const mood = level === 'alert' ? MOOD_FOR.alert : level === 'warn' ? MOOD_FOR.warning : streak >= 3 || doneWeek >= 10 ? MOOD_FOR.celebrate : level === 'ok' ? MOOD_FOR.success : MOOD_FOR.goal;
  const m = CLARA_MOODS.find((x) => x.id === mood);
  return (
    <section className="hud-strip">
      <div className="hs-id">
        <img src={moodSrc(mood)} alt={m?.label} />
        <div><ClaraText /><small>{m?.label} · {m?.hint}</small></div>
      </div>
      <StatusCard level={level}>{msg}</StatusCard>
      <div className="hs-rings">
        <RingGauge value={dayPct} size={78} label={`${dayPct}%`} sub="jour" tone="var(--green)" />
        <RingGauge value={goalPct} size={78} label={`${goalPct}%`} sub="buts" />
        <RingGauge value={Math.min(100, (water / wGoal) * 100)} size={78} label={`${water}/${wGoal}`} sub="eau" tone="var(--cyan)" />
      </div>
      <div className="hs-act">
        <span className="tech">Activité · 14 j</span>
        <ActivityBars values={taskPts.map((p, i) => p.value + (msgPts[i]?.value || 0))} n={14} />
      </div>
    </section>
  );
}

export default function Stats({ data, settings = {}, onExport }) {
  const [convs, setConvs] = useState([]);
  useEffect(() => { bridge.store.get(pkey('conversations')).then((c) => setConvs(c || [])); }, []);
  const days14 = useMemo(() => lastDays(14), []);

  const taskPts = days14.map((d) => ({ ...d, value: data.tasks.filter((t) => t.done && t.doneAt && dayKey(t.doneAt) === d.key).length }));
  const msgs = convs.flatMap((c) => c.messages.filter((m) => m.role === 'user').map((m) => m.at || c.created));
  const msgPts = days14.map((d) => ({ ...d, value: msgs.filter((t) => dayKey(t) === d.key).length }));
  const water = data.wellbeing?.water || {};
  const week = useMemo(() => weekDays(), []);
  const count = (times) => { const n = {}; for (const t of times) { const k = dayKey(t); n[k] = (n[k] || 0) + 1; } return (d) => n[d] || 0; };
  const doneCmp = compareWeeks(week, count(data.tasks.filter((t) => t.done && t.doneAt).map((t) => t.doneAt)));
  const msgCmp = compareWeeks(week, count(msgs.filter(Boolean)));
  const waterCmp = compareWeeks(week, (d) => water[d] || 0);
  const goal = data.wellbeing?.waterGoal || 8;
  const moods = data.wellbeing?.moods || [];
  const moodCmp = compareWeeks(week, (d) => { const l = moods.filter((m) => dayKey(m.at) === d); return l.length ? l.reduce((x, m) => x + m.mood, 0) / l.length : null; });
  const focusCmp = compareWeeks(week, (d) => (data.focusSessions || []).filter((x) => dayKey(x.at) === d).reduce((t, x) => t + (x.minutes || 0), 0));
  const hours = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`);
  const any = (c) => c.points.some((p) => p.value || p.prev);

  const doneWeek = doneCmp.total;
  const open = data.tasks.filter((t) => !t.done).length;
  // Série de jours consécutifs avec au moins une tâche terminée
  let streak = 0;
  for (let i = 0; i < 60; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    if (data.tasks.some((t) => t.doneAt && dayKey(t.doneAt) === localDate(d))) streak++; else if (i > 0) break;
  }
  const projects = data.projects.map((p) => {
    const t = data.tasks.filter((x) => x.projectId === p.id);
    return { p, total: t.length, done: t.filter((x) => x.done).length };
  });

  return (
    <div className="page">
      <PageTitle icon={BarChart3} title="Tableau de bord" sub="Votre progression, calculée localement à partir de vos données." />
      <HudStrip data={data} streak={streak} doneWeek={doneWeek} msgPts={msgPts} taskPts={taskPts} />
      <div className="stat-tiles three">
        <Tile icon={ClipboardCheck} value={doneWeek} label="tâches terminées" sub={`en 7 jours · ${open} en cours`} trend={trendText(doneCmp)} />
        <Tile icon={Flame} value={streak} label={`jour${streak > 1 ? 's' : ''} d'affilée`} sub="avec au moins une tâche terminée" />
        <Tile icon={Timer} value={hours(focusCmp.total)} label="de concentration" sub="avec Focus, en 7 jours" trend={focusCmp.prevTotal ? `${hours(focusCmp.prevTotal)} les 7 jours d’avant` : ''} />
      </div>
      <WeekReview data={data} settings={settings} onExport={onExport} />

      <div className="stats-grid">
        <ChartCard icon={ClipboardCheck} title="Tâches terminées" table={<DataTable rows={doneCmp.points} unit="Tâches" />}>
          {any(doneCmp) ? <BarChart points={doneCmp.points} unit="tâche(s)" label="Tâches terminées par jour" /> : <p className="muted empty-chart">Cochez des tâches pour voir votre progression ici.</p>}
        </ChartCard>
        <ChartCard icon={MessageSquareMore} title="Échanges avec CLARA" table={<DataTable rows={msgCmp.points} unit="Messages" />}>
          {any(msgCmp) ? <BarChart points={msgCmp.points} unit="message(s)" label="Messages par jour" /> : <p className="muted empty-chart">Aucun échange récent.</p>}
        </ChartCard>
        <ChartCard icon={Flame} title="Humeur" table={<DataTable rows={moodCmp.points} unit="Humeur / 5" />}>
          {any(moodCmp) ? <MoodChart points={moodCmp.points} label="Humeur par jour" /> : <p className="muted empty-chart">Notez votre humeur dans Bien-être pour suivre son évolution.</p>}
        </ChartCard>
        <ChartCard icon={Layers} title="Hydratation" table={<DataTable rows={waterCmp.points} unit="Verres" />}>
          <BarChart points={waterCmp.points} unit="verre(s)" goal={goal} label="Verres d'eau par jour" />
        </ChartCard>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-head"><Layers size={18} className="ic" /><h3>Progression des projets</h3></div>
        {!projects.length && <p className="muted" style={{ margin: 0 }}>Aucun projet pour l'instant.</p>}
        <div className="list">
          {projects.map(({ p, total, done }) => (
            <div key={p.id} className="proj-row" title={`${done} / ${total} tâches`}>
              <span className="txt">{p.name}</span>
              <div className="bar" style={{ '--pc': p.color }}><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
              <span className="muted">{total ? Math.round((done / total) * 100) : 0} %</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
