import { useRef, useState } from 'react';
import { Gauge as GaugeIc, Play, Square, Loader2, Trophy, Check } from 'lucide-react';
import { benchOnce } from '../ai.js';

const DEFAULT_QUESTIONS = [
  'Résume en 3 phrases les avantages d’une IA qui tourne en local.',
  'Écris un court e-mail poli pour décaler un rendez-vous de mardi à jeudi.',
  'J’ai 3 pommes, j’en mange une et j’en achète 5. Combien en ai-je ? Explique en une ligne.',
];

/**
 * Banc d'essai : pose les mêmes questions (les vôtres) à plusieurs modèles installés, mesure
 * vitesse et délai, et montre les réponses côte à côte pour choisir le meilleur.
 */
export default function ModelBench({ models, settings, setSettings }) {
  const chatModels = models;
  const [picked, setPicked] = useState(() => chatModels.slice(0, 3).map((m) => m.name));
  const [questions, setQuestions] = useState(() => (localStorage.getItem('clara.benchQ') || DEFAULT_QUESTIONS.join('\n')));
  const [results, setResults] = useState([]); // [{ model, q, ...mesures }]
  const [running, setRunning] = useState(null);
  const [votes, setVotes] = useState({}); // { [q]: model }
  const stop = useRef(false);

  const qs = questions.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6);
  const run = async () => {
    localStorage.setItem('clara.benchQ', questions);
    stop.current = false;
    setResults([]); setVotes({});
    for (const model of picked) {
      for (const [qi, q] of qs.entries()) {
        if (stop.current) break;
        setRunning(`${model} · question ${qi + 1}/${qs.length}`);
        const r = await benchOnce(model, q);
        setResults((l) => [...l, { ...r, q: qi }]);
      }
    }
    setRunning(null);
  };

  const summary = picked.map((m) => {
    const rs = results.filter((r) => r.model === m && r.ok);
    const avg = (k) => (rs.length ? Math.round(rs.reduce((s, r) => s + r[k], 0) / rs.length * 10) / 10 : null);
    return { model: m, n: rs.length, tps: avg('tps'), ttft: avg('ttftMs'), total: avg('totalMs'), wins: Object.values(votes).filter((v) => v === m).length };
  });
  const best = (k, low) => { const v = summary.filter((s) => s[k] != null); return v.length ? v.sort((a, b) => (low ? a[k] - b[k] : b[k] - a[k]))[0].model : null; };
  const fastest = best('tps');
  const fmt = (ms) => (ms == null ? '—' : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);

  return (
    <section className="card">
      <div className="card-head"><GaugeIc size={18} className="ic" /><h3>Comparer les modèles</h3></div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Posez vos propres questions à Strata et à vos modèles en ligne : CLARA mesure leur vitesse et affiche leurs réponses côte à côte. Les questions sont envoyées aux fournisseurs des modèles en ligne choisis.</p>
      <label className="lbl">Modèles à comparer</label>
      <div className="seg" style={{ marginBottom: 12 }}>
        {chatModels.map((m) => (
          <button key={m.name} className={picked.includes(m.name) ? 'on' : ''} disabled={!!running}
            onClick={() => setPicked((l) => (l.includes(m.name) ? l.filter((x) => x !== m.name) : [...l, m.name]))}>{m.name}</button>
        ))}
        {!chatModels.length && <span className="muted">Aucun modèle disponible.</span>}
      </div>
      <label className="lbl">Vos questions (une par ligne, 6 au maximum)</label>
      <textarea aria-label="Vos questions (une par ligne, 6 au maximum)" className="field" rows={3} value={questions} onChange={(e) => setQuestions(e.target.value)} disabled={!!running} />
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '10px 0 4px' }}>
        {running
          ? <button className="btn ghost" onClick={() => { stop.current = true; }}><Square size={14} /> Arrêter</button>
          : <button className="btn" onClick={run} disabled={picked.length < 1 || !qs.length}><Play size={15} /> Lancer le comparatif</button>}
        {running && <span className="muted" style={{ fontSize: 12.5 }}><Loader2 size={13} className="spin" /> {running}</span>}
        {!running && <span className="muted" style={{ fontSize: 12 }}>{picked.length} modèle(s) × {qs.length} question(s). Les modèles sont chargés l'un après l'autre.</span>}
      </div>

      {results.length > 0 && (
        <>
          <div className="bench-table">
            <div className="bh"><span>Modèle</span><span>Vitesse</span><span>1er mot</span><span>Réponse complète</span><span>Préférée</span><span /></div>
            {summary.map((s) => (
              <div key={s.model} className={'br' + (s.model === settings.model ? ' main' : '')}>
                <span><b>{s.model}</b>{s.model === fastest && <span className="chip actif" style={{ marginLeft: 6 }}>le plus rapide</span>}</span>
                <span>{s.tps != null ? `${String(s.tps).replace('.', ',')} jetons/s` : '—'}</span>
                <span>{fmt(s.ttft)}</span>
                <span>{fmt(s.total)}</span>
                <span>{s.wins ? <><Trophy size={12} /> {s.wins}</> : '—'}</span>
                <span>{s.model === settings.model ? <span className="muted" style={{ fontSize: 12 }}>principal</span>
                  : <button className="pill" onClick={() => setSettings((x) => ({ ...x, model: s.model }))}>Utiliser</button>}</span>
              </div>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 11.5, margin: '6px 0 12px' }}>Vitesse = jetons générés par seconde (un jeton ≈ ¾ de mot). Le premier essai d'un modèle inclut son chargement en mémoire.</p>
          {qs.map((q, qi) => (
            <div key={qi} style={{ marginBottom: 14 }}>
              <div className="task-group" style={{ textTransform: 'none', letterSpacing: 0 }}>Question {qi + 1} : {q}</div>
              <div className="bench-answers" style={{ gridTemplateColumns: `repeat(${Math.min(3, picked.length)}, minmax(0, 1fr))` }}>
                {picked.map((m) => {
                  const r = results.find((x) => x.model === m && x.q === qi);
                  return (
                    <div key={m} className={'bench-ans' + (votes[qi] === m ? ' voted' : '')}>
                      <div className="ba-head"><b>{m}</b>{r && <span className="muted">{fmt(r.totalMs)}</span>}</div>
                      <div className="ba-text">{r ? (r.ok ? r.text : <span className="error">{r.error}</span>) : <span className="muted">En attente…</span>}</div>
                      {r?.ok && <button className={'pill' + (votes[qi] === m ? ' ok' : '')} onClick={() => setVotes((v) => ({ ...v, [qi]: m }))}>
                        {votes[qi] === m ? <Check size={12} /> : <Trophy size={12} />} Meilleure réponse</button>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
