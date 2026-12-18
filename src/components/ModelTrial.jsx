import { useRef, useState } from 'react';
import { Gauge, Play, Square, Loader2, Trophy } from 'lucide-react';
import { askOnce, parseJson, modelLabel } from '../ai.js';
import { usePersistent } from '../bridge.js';
import { allAgents, agentOn } from '../agents.js';
import { BENCH_TASKS, autoScore, judgePrompt, parseJudge, summarize, bestFor } from '../bench.js';

/** Banc d'essai : chaque modèle local passe les mêmes tâches ; note et vitesse ; choix du modèle par agent. */
export default function ModelTrial({ data, settings, setSettings, models }) {
  const usable = models.filter((m) => !m.cloud);
  const [picked, setPicked] = useState(() => usable.slice(0, 3).map((m) => m.name));
  const [results, setResults] = usePersistent('benchResults', { at: null, items: [] });
  const [run, setRun] = useState(null); // { done, total, current }
  const stop = useRef(false);
  const items = results?.items || [];
  const table = summarize(items);
  const best = bestFor(items);

  const start = async () => {
    if (!settings.model) return;
    if (!window.confirm(`Lancer le banc d’essai sur ${picked.length} modèle(s) × ${BENCH_TASKS.length} tâches ?\nCela peut prendre plusieurs minutes ; chaque modèle est chargé à son tour en mémoire.`)) return;
    stop.current = false;
    const out = [];
    const total = picked.length * BENCH_TASKS.length;
    for (const model of picked) {
      for (const task of BENCH_TASKS) {
        if (stop.current) break;
        setRun({ done: out.length, total, current: `${modelLabel(model)} · ${task.name}` });
        const t0 = performance.now();
        let answer = ''; let error = null;
        try { answer = await askOnce({ model, prompt: task.prompt, temperature: 0.2, json: task.kind === 'json' }); } catch (e) { error = e.message; }
        const ms = Math.round(performance.now() - t0);
        let score = error ? 0 : autoScore(task, answer);
        let reason = error || '';
        if (score == null) {
          try { const j = parseJson(await askOnce({ model: settings.model, json: true, temperature: 0, prompt: judgePrompt(task, answer) })); score = parseJudge(j); reason = j?.raison || ''; } catch { score = null; }
        }
        out.push({ model, task: task.id, score, ms, reason: String(reason).slice(0, 200), answer: answer.slice(0, 1500) });
      }
    }
    setResults({ at: Date.now(), judge: settings.model, items: out });
    setRun(null);
  };

  const assign = (target, model) => {
    if (target === 'main') setSettings((s) => ({ ...s, model }));
    else if (target === 'fast') setSettings((s) => ({ ...s, fastModel: model }));
    else setSettings((s) => ({ ...s, agentModels: { ...(s.agentModels || {}), [target]: model } }));
  };
  const personas = allAgents().filter((a) => a.kind === 'persona' && agentOn(data.agents, a.id));

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>Chaque modèle passe les mêmes {BENCH_TASKS.length} tâches ({BENCH_TASKS.map((t) => t.name.toLowerCase()).join(', ')}). L’extraction et le raisonnement sont vérifiés automatiquement ; le résumé et la rédaction sont relus par votre modèle principal. Tout reste sur ce PC.</p>
      <div className="bench-pick">
        {usable.map((m) => (
          <label key={m.name} className="ca-right"><input type="checkbox" checked={picked.includes(m.name)} disabled={!!run}
            onChange={(e) => setPicked((p) => (e.target.checked ? [...p, m.name] : p.filter((x) => x !== m.name)))} /> {modelLabel(m.name)}</label>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0 14px' }}>
        {!run
          ? <button className="btn" onClick={start} disabled={!picked.length || !settings.model}><Play size={15} /> Lancer le banc d’essai</button>
          : <button className="btn ghost" onClick={() => { stop.current = true; }}><Square size={14} /> Arrêter après cette tâche</button>}
        {run && <span className="muted" role="status"><Loader2 size={14} className="spin" /> {run.current} ({run.done}/{run.total})</span>}
      </div>

      {table.length > 0 && (
        <div className="card">
          <div className="card-head"><Gauge size={18} className="ic" /><h3>Résultats {results.at ? `du ${new Date(results.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</h3></div>
          <table className="bench-table">
            <thead><tr><th>Modèle</th><th>Note /10</th><th>Temps moyen</th>{BENCH_TASKS.map((t) => <th key={t.id}>{t.name}</th>)}<th>Utiliser pour</th></tr></thead>
            <tbody>
              {table.map((r) => (
                <tr key={r.model} className={r.model === best ? 'best' : ''}>
                  <td>{r.model === best && <Trophy size={13} className="ic" />} {modelLabel(r.model)}</td>
                  <td><b>{r.note ?? '—'}</b></td>
                  <td>{r.seconds != null ? `${r.seconds} s` : '—'}</td>
                  {BENCH_TASKS.map((t) => { const x = items.find((i) => i.model === r.model && i.task === t.id); return <td key={t.id} title={x?.reason || x?.answer || ''}>{x?.score ?? '—'}</td>; })}
                  <td>
                    <select aria-label={`Utiliser ${modelLabel(r.model)} pour`} className="agent-model" value="" onChange={(e) => e.target.value && assign(e.target.value, r.model)}>
                      <option value="">Choisir…</option>
                      <option value="main">Modèle principal</option>
                      <option value="fast">Modèle rapide</option>
                      {personas.map((a) => <option key={a.id} value={a.id}>Agent {a.name}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 12 }}>Relecteur : {modelLabel(results.judge || settings.model || '')}. Un modèle se note parfois lui-même avec indulgence : comparez surtout les tâches vérifiées automatiquement. Survolez une note pour voir la raison.</p>
        </div>
      )}
    </>
  );
}
