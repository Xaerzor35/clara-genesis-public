import { useState } from 'react';
import { Wand2, Check, X } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { planTasks, DEFAULT_HOURS } from '../planner.js';

/** « Planifier mes tâches » : CLARA propose des créneaux libres pour les tâches ; rien n'est ajouté sans validation. */
export default function SmartPlan({ data, settings, setSettings }) {
  const hours = { ...DEFAULT_HOURS, ...(settings.planHours || {}) };
  const [plan, setPlan] = useState(null);
  const [keep, setKeep] = useState({});
  const [days, setDays] = useState(5);

  const propose = () => {
    const p = planTasks({ tasks: data.tasks, events: data.agenda, from: localDate(), days, hours });
    setPlan(p); setKeep(Object.fromEntries(p.map((b) => [b.taskId, true])));
  };
  const apply = () => {
    const chosen = plan.filter((b) => keep[b.taskId]);
    data.setAgenda((a) => [...a, ...chosen.map(({ late, ...b }) => ({ id: uid(), ...b, title: `⏱ ${b.title}`, planned: true }))]);
    data.log(`Agenda intelligent : ${chosen.length} tâche(s) planifiée(s)`);
    setPlan(null);
  };
  const setH = (k, v) => setSettings((s) => ({ ...s, planHours: { ...hours, [k]: v } }));
  const fmt = (d) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <div className="card plan-card">
      <div className="form-row" style={{ marginBottom: 0, alignItems: 'center' }}>
        <button className="btn" onClick={propose} disabled={!data.tasks.some((t) => !t.done)}><Wand2 size={15} /> Planifier mes tâches</button>
        <span className="muted" style={{ fontSize: 12.5 }}>sur</span>
        <select aria-label="Nombre de jours" className="field small" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ flexBasis: 110 }}>
          {[1, 3, 5, 10].map((n) => <option key={n} value={n}>{n} jour{n > 1 ? 's' : ''}</option>)}
        </select>
        <span className="muted" style={{ fontSize: 12.5 }}>de</span>
        <input className="field small" type="time" value={hours.start} onChange={(e) => setH('start', e.target.value)} style={{ flexBasis: 100 }} aria-label="Début de journée" />
        <span className="muted" style={{ fontSize: 12.5 }}>à</span>
        <input className="field small" type="time" value={hours.end} onChange={(e) => setH('end', e.target.value)} style={{ flexBasis: 100 }} aria-label="Fin de journée" />
        <label className="muted" style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center' }} title="Si un rendez-vous arrive sur un créneau planifié, CLARA le déplace et vous prévient">
          <input type="checkbox" checked={settings.autoReplan !== false} onChange={(e) => setSettings((s) => ({ ...s, autoReplan: e.target.checked }))} style={{ accentColor: 'var(--orange)' }} /> Replacer automatiquement
        </label>
      </div>
      {plan && (
        <div className="plan-list">
          {!plan.length && <p className="muted">Aucun créneau libre trouvé (ou toutes les tâches sont déjà planifiées).</p>}
          {plan.map((b) => (
            <label key={b.taskId} className="plan-row">
              <input type="checkbox" checked={!!keep[b.taskId]} onChange={(e) => setKeep({ ...keep, [b.taskId]: e.target.checked })} />
              <span className="plan-when">{fmt(b.date)} · {b.time}</span>
              <span className="txt">{b.title}</span>
              <span className="muted">{b.dur}</span>
              {b.late && <span className="chip warn">après l’échéance</span>}
            </label>
          ))}
          {plan.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button className="btn" onClick={apply} disabled={!plan.some((b) => keep[b.taskId])}><Check size={15} /> Ajouter à l’agenda</button>
              <button className="btn ghost" onClick={() => setPlan(null)}><X size={15} /> Annuler</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
