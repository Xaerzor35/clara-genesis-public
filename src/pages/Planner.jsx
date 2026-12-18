import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Bell, Plus, Trash2, Timer, RefreshCw, Link2, Upload, Loader2, AlarmClockPlus, Wand2 } from 'lucide-react';
import { Empty, PageTitle } from '../components/ui.jsx';
import { uid, localDate, bridge } from '../bridge.js';
import { toICS } from '../ics.js';
import { CalendarPlus } from 'lucide-react';
import { EVENT_KINDS, eventKind } from '../calendar.js';
import CalendarView from '../components/CalendarView.jsx';
import { reminderDay, countdown } from '../hud.js';
import SmartPlan from '../components/SmartPlan.jsx';

const todayStr = () => localDate();

function Calendars({ calendars, setCalendars, sync, syncing }) {
  const [form, setForm] = useState(null);
  const addUrl = () => {
    if (!form?.url?.trim()) return;
    const c = { id: uid(), name: form.name?.trim() || 'Calendrier', url: form.url.trim() };
    setCalendars((l) => [...l, c]);
    setForm(null);
    setTimeout(() => sync(c.id), 300);
  };
  const importFile = async () => {
    const r = await bridge.cal.pick();
    if (!r) return;
    const c = { id: uid(), name: r.name, ics: r.text };
    setCalendars((l) => [...l, c]);
    setTimeout(() => sync(c.id), 300);
  };
  return (
    <div className="card">
      <div className="card-head"><RefreshCw size={18} className="ic" /><h3>Calendriers synchronisés</h3>
        <div className="right" style={{ display: 'flex', gap: 8 }}>
          <button className="pill" onClick={() => setForm({ name: '', url: '' })} disabled={!bridge.isDesktop}><Link2 size={12} /> S'abonner (Google, Outlook…)</button>
          <button className="pill" onClick={importFile} disabled={!bridge.isDesktop}><Upload size={12} /> Importer un .ics</button>
          {calendars.length > 0 && <button className="pill" onClick={() => sync()} disabled={syncing}>{syncing ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Actualiser</button>}
        </div>
      </div>
      {form && (
        <>
          <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
            Google Agenda : Paramètres de l'agenda › « Adresse secrète au format iCal ». Outlook : Paramètres › Calendrier › Calendriers partagés › Publier › lien ICS.
            CLARA lit ce lien en lecture seule et le met à jour toutes les 30 minutes.</p>
          <div className="form-row">
            <input className="field small" placeholder="Nom (ex. Travail)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ flexBasis: 170 }} />
            <input className="field" placeholder="https://… .ics" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addUrl()} />
            <button className="btn" onClick={addUrl}>Ajouter</button>
          </div>
        </>
      )}
      <div className="list">
        {calendars.map((c) => (
          <div key={c.id} className="item">
            <CalendarDays size={16} color={c.error ? 'var(--red)' : 'var(--green)'} />
            <div className="txt">
              <div>{c.name} <span className="muted" style={{ fontSize: 11.5 }}>{c.url ? 'abonnement' : 'fichier importé'}</span></div>
              <div className="muted" style={{ fontSize: 11.5 }}>{c.error ? <span className="error">{c.error}</span> : c.lastSync ? `${c.count} événement(s) · synchronisé ${new Date(c.lastSync).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'En attente…'}</div>
            </div>
            <button className="muted" title="Retirer" onClick={() => window.confirm(`Retirer le calendrier « ${c.name} » ?`) && setCalendars((l) => l.filter((x) => x.id !== c.id))}><Trash2 size={15} /></button>
          </div>
        ))}
        {!calendars.length && !form && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Aucun calendrier externe. Vos rendez-vous Google ou Outlook peuvent apparaître ici, en lecture seule.</p>}
      </div>
    </div>
  );
}

export function Agenda({ data, calendars, setCalendars, syncCalendars, syncing, settings = {}, setSettings = () => {} }) {
  const [f, setF] = useState({ date: todayStr(), time: '09:00', title: '', dur: '', kind: '' });
  const [past, setPast] = useState(false);
  const [view, setView] = useState(() => localStorage.getItem('clara.agendaView') || 'week');
  const pickView = (v) => { setView(v); localStorage.setItem('clara.agendaView', v); };
  const titleRef = useRef(null);
  const [panel, setPanel] = useState(null); // 'add' | 'plan' | 'cal' : un seul volet ouvert à la fois
  const show = (p) => { setPanel((x) => (x === p ? null : p)); if (p === 'add') setTimeout(() => titleRef.current?.focus(), 30); };
  const add = () => {
    if (!f.title.trim()) return;
    data.setAgenda((a) => [...a, { id: uid(), ...f, title: f.title.trim() }]);
    data.log(`Agenda : ${f.title.trim()}`);
    setF({ ...f, title: '', dur: '', kind: '' });
  };
  const moveEvent = (id, date, time) => {
    const e = data.agenda.find((x) => x.id === id);
    if (!e || e.readOnly) return;
    data.setAgenda((a) => a.map((x) => (x.id === id ? { ...x, date, ...(time ? { time, allDay: false } : {}) } : x)));
    data.log(`Agenda : « ${e.title} » déplacé au ${new Date(date + 'T12:00').toLocaleDateString('fr-FR')}${time ? ' à ' + time : ''}`);
  };
  const moveTask = (id, date) => data.setTasks((l) => l.map((t) => (t.id === id ? { ...t, due: date } : t)));
  const pickDay = (date, time) => { setF((x) => ({ ...x, date, ...(time ? { time } : {}) })); setPanel('add'); setTimeout(() => titleRef.current?.focus(), 30); };

  const sorted = [...data.agenda].filter((e) => past || e.date >= todayStr()).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const groups = sorted.reduce((g, e) => ((g[e.date] ||= []).push(e), g), {});
  return (
    <div className={'page' + (view === 'list' ? '' : ' agenda-page')}>
      <PageTitle icon={CalendarDays} title="Agenda" sub={view === 'list' ? 'Vos rendez-vous, jour par jour.' : 'Double-cliquez sur un jour pour y ajouter un rendez-vous.'}>
        <div className="seg">
          <button className={view === 'week' ? 'on' : ''} onClick={() => pickView('week')}>Semaine</button>
          <button className={view === 'month' ? 'on' : ''} onClick={() => pickView('month')}>Mois</button>
          <button className={view === 'list' ? 'on' : ''} onClick={() => pickView('list')}>Liste</button>
        </div>
        <button className={'icon-btn' + (panel === 'cal' ? ' on' : '')} aria-expanded={panel === 'cal'} onClick={() => show('cal')} title={`Calendriers Google, Outlook ou .ics (${calendars.length})`}>{syncing ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}{calendars.some((c) => c.error) && <i className="badge" />}</button>
        <button className="icon-btn" disabled={!bridge.isDesktop} title="Exporter vers Google ou Outlook (fichier .ics)"
          onClick={() => bridge.cal.saveIcs(toICS(data.agenda.filter((e) => !e.readOnly && e.date >= todayStr())))}><CalendarPlus size={16} /></button>
        <button className="btn ghost" aria-expanded={panel === 'plan'} onClick={() => show('plan')}><Wand2 size={15} /> Planifier</button>
        <button className="btn" aria-expanded={panel === 'add'} onClick={() => show('add')}><Plus size={16} /> Rendez-vous</button>
      </PageTitle>
      {panel === 'cal' && <Calendars calendars={calendars} setCalendars={setCalendars} sync={syncCalendars} syncing={syncing} />}
      {panel === 'plan' && <SmartPlan data={data} settings={settings} setSettings={setSettings} />}
      {panel === 'add' && (
        <div className="card glow">
          <div className="form-row" style={{ marginBottom: 0 }}>
            <input ref={titleRef} className="field" placeholder="Titre de l'événement" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') add(); if (e.key === 'Escape') setPanel(null); }} />
            <input className="field small" type="date" aria-label="Jour" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
            <input className="field small" type="time" aria-label="Heure" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} style={{ flexBasis: 110 }} />
            <input className="field small" placeholder="Durée (ex. 1h)" value={f.dur} onChange={(e) => setF({ ...f, dur: e.target.value })} style={{ flexBasis: 120 }} />
            <select className="field small" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} style={{ flexBasis: 130 }} aria-label="Type de rendez-vous" title="Type : donne sa couleur au rendez-vous">
              <option value="">Type : auto</option>{Object.entries(EVENT_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <button className="btn" onClick={add} disabled={!f.title.trim()}><Plus size={16} /> Ajouter</button>
          </div>
        </div>
      )}
      {view === 'list' && (
        <label className="check-row">
          <input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> Afficher les événements passés
        </label>
      )}
      {view !== 'list' ? (
        <CalendarView mode={view} events={data.agenda} tasks={data.tasks} onMoveEvent={moveEvent} onMoveTask={moveTask} onPickDay={pickDay} onOpenWeek={() => pickView('week')} />
      ) : (
        <>
          {Object.keys(groups).length === 0 && <Empty icon={CalendarDays} action="Noter un rendez-vous" onAction={() => show('add')}>Aucun événement.</Empty>}
          {Object.entries(groups).map(([date, items]) => (
            <div key={date} style={{ marginBottom: 18 }}>
              <div className="muted" style={{ margin: '0 0 8px 4px', textTransform: 'capitalize', color: date === todayStr() ? 'var(--orange)' : undefined }}>
                {new Date(date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                {date === todayStr() && " · aujourd'hui"}
              </div>
              <div className="list">
                {items.map((e) => (
                  <div className={`item ev-item k-${eventKind(e)}`} key={e.id}>
                    <span style={{ width: 50, color: 'var(--ev)', fontVariantNumeric: 'tabular-nums' }}>{e.allDay ? 'Journée' : e.time}</span>
                    <span className="txt">{e.title}</span>
                    {e.source && <span className="chip">{e.source}</span>}
                    {e.readOnly ? <span className="ev-kind">{EVENT_KINDS[eventKind(e)]}</span>
                      : <select className="ev-kind" value={eventKind(e)} aria-label={`Type de « ${e.title} »`} onChange={(x) => data.setAgenda((a) => a.map((y) => (y.id === e.id ? { ...y, kind: x.target.value } : y)))}>
                        {Object.entries(EVENT_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
                    <span className="muted ev-dur">{e.allDay ? '' : e.dur}</span>
                    {!e.readOnly && bridge.isDesktop && (
                      <button className="muted" title="Ajouter à mon calendrier (Outlook, Calendrier Windows…)"
                        onClick={() => bridge.cal.openIcs(toICS([e]), e.title)}><CalendarPlus size={15} /></button>
                    )}
                    {e.readOnly
                      ? <span style={{ width: 15 }} title="Calendrier synchronisé (lecture seule)" />
                      : <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(data.setAgenda, (x) => x.id === e.id, `« ${e.title} » retiré de l'agenda`)}><Trash2 size={15} /></button>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/** Réticule : temps restant avant le prochain rappel. L'arc se vide pendant la dernière heure. */
function NextReminder({ next, now }) {
  const s = next ? Math.max(0, Math.round((new Date(next.at) - now) / 1000)) : 0;
  const C = 2 * Math.PI * 78; const part = next ? Math.min(1, s / 3600) : 0;
  return (
    <>
      <div className="rem-scope">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle className="rs1" cx="100" cy="100" r="94" /><circle className="rs2" cx="100" cy="100" r="66" /><circle className="rs3" cx="100" cy="100" r="78" />
          <circle className="rs4" cx="100" cy="100" r="78" strokeDasharray={`${C * part} ${C}`} transform="rotate(-90 100 100)" /><path className="rs5" d="M100 0v14M100 186v14M0 100h14M186 100h14" />
        </svg>
        <b>{!next ? '—' : s < 3600 ? `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : countdown(Math.ceil(s / 60))}</b>
      </div>
      <div className="rem-what"><span className="tech">Prochain rappel</span><b>{next ? next.title : 'Aucun rappel prévu'}</b>
        <small>{next ? new Date(next.at).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'Ajoutez-en un, ou lancez un minuteur.'}</small></div>
    </>
  );
}

export function Reminders({ data }) {
  const inOneHour = new Date(Date.now() + 3600e3);
  const pad = (n) => String(n).padStart(2, '0');
  const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const [f, setF] = useState({ at: local(inOneHour), title: '' });

  const add = (at, title) => {
    data.setReminders((r) => [...r, { id: uid(), at: new Date(at).toISOString(), title, fired: false }]);
    data.log(`Rappel programmé : ${title}`);
  };
  const timer = (min) => add(new Date(Date.now() + min * 60e3), `Minuteur de ${min} min terminé`);
  const list = [...data.reminders].sort((a, b) => (!!a.fired - !!b.fired) || (a.fired ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const day = reminderDay(data.reminders, data.agenda, now);

  return (
    <div className="page">
      <PageTitle icon={Bell} title="Rappels & minuteurs" sub="Notifications Windows, même quand CLARA est en arrière-plan." />
      <div className="rem-top">
        <section className="card rem-next"><NextReminder next={day.next} now={now} /></section>
        <section className="card rem-form">
          <div className="card-head"><AlarmClockPlus size={18} className="ic" /><h3>Nouveau rappel</h3></div>
          <div className="form-row">
            <input className="field" placeholder="Me rappeler de…" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && f.title.trim() && (add(f.at, f.title.trim()), setF({ ...f, title: '' }))} />
            <input className="field small" type="datetime-local" aria-label="Date et heure" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} style={{ flexBasis: 210 }} />
            <button className="btn" onClick={() => f.title.trim() && (add(f.at, f.title.trim()), setF({ ...f, title: '' }))}><Plus size={16} /> Ajouter</button>
          </div>
          <div className="rem-quick">
            <span className="muted"><Timer size={15} /> Minuteur rapide</span>
            {[5, 10, 15, 25, 45, 60].map((m) => <button key={m} className="pill" onClick={() => timer(m)}>{m} min</button>)}
          </div>
        </section>
      </div>
      <section className="card rem-day">
        <div className="card-head"><Bell size={18} className="ic" /><h3>Aujourd'hui <small>rappels et rendez-vous</small></h3>{day.more > 0 && <span className="muted right">{day.more} de plus dans la liste</span>}</div>
        <div className="rd-line" style={{ '--lanes': Math.max(1, ...day.marks.map((m) => m.lane + 1)) }}>
          <i className="rd-past" style={{ width: day.now + '%' }} />
          {Array.from({ length: 9 }, (_, i) => <span key={i} className="rd-h" style={{ left: `${(i / 8) * 100}%` }}>{i * 3} h</span>)}
          {day.marks.map((m) => <div key={m.kind + m.id} className={`rd-m ${m.kind}${m.past ? ' past' : ''}${m.end ? ' end' : ''}`} style={{ left: m.x + '%', '--l': m.lane }} title={`${m.time} · ${m.title}`}><i /><span><b>{m.time}</b> {m.title}</span></div>)}
          <i className="rd-now" style={{ left: day.now + '%' }} />
        </div>
        {!day.marks.length && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Rien de prévu aujourd'hui.</p>}
      </section>
      <div className="list">
        {list.map((r) => (
          <div className={'item' + (r.fired ? ' done' : '')} key={r.id}>
            <Bell size={16} color={r.fired ? 'var(--dim)' : 'var(--orange)'} />
            <span style={{ width: 150 }} className="muted">{new Date(r.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>
            <span className="txt">{r.title}</span>
            {r.fired && (
              <button className="pill" title="Reporter de 10 minutes"
                onClick={() => data.setReminders((l) => l.map((x) => (x.id === r.id ? { ...x, fired: false, at: new Date(Date.now() + 10 * 60000).toISOString() } : x)))}>
                <AlarmClockPlus size={12} /> +10 min</button>
            )}
            <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(data.setReminders, (x) => x.id === r.id, `Rappel « ${r.title} » supprimé`)}><Trash2 size={15} /></button>
          </div>
        ))}
        {list.length === 0 && <Empty icon={Bell} action="Écrire un rappel" focus="Me rappeler de">Aucun rappel. CLARA vous prévient à l’heure dite, même en arrière-plan.</Empty>}
      </div>
    </div>
  );
}
