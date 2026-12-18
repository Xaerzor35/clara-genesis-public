import { useEffect, useRef, useState } from 'react';
import { Moon, Mic, Square, Loader2, Check, Trash2 } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { VOICE_MODELS } from '../voice.js';
import MoodFace from './MoodFace.jsx';
import { journalPrompt, normalizeJournal, journalDoneToday } from '../journal.js';

const MAX_S = 120;

/** Journal du soir : 2 minutes de dictée → résumé, humeur (Bien-être) et tâches du lendemain proposées. */
export default function EveningJournal({ data, settings, setSettings }) {
  const { wellbeing, setWellbeing, setTasks, log } = data;
  const journal = wellbeing?.journal || [];
  const today = localDate();
  const [rec, setRec] = useState(null); // { secs, level }
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [picked, setPicked] = useState({});
  const recorder = useRef(null);
  const timer = useRef(null);
  const model = settings.voiceModel || 'Xenova/whisper-base';

  useEffect(() => () => { clearInterval(timer.current); recorder.current?.stop(); }, []);

  const start = async () => {
    if (!settings.voiceConsent) {
      const label = VOICE_MODELS.find((v) => v.id === model)?.label || model;
      if (!window.confirm(`La dictée utilise la reconnaissance vocale locale Whisper (${label}), téléchargée une seule fois puis utilisée hors ligne. Télécharger maintenant ?`)) return;
      setSettings((s) => ({ ...s, voiceConsent: true }));
    }
    const { createRecorder } = await import('../meeting.js');
    const r = createRecorder({ model, onSegment: (t) => setText((x) => (x ? x + ' ' : '') + t), onLevel: (level) => setRec((x) => (x ? { ...x, level } : x)) });
    recorder.current = r;
    try { await r.start(); } catch (e) { recorder.current = null; return alert('Micro indisponible : ' + e.message); }
    setRec({ secs: 0, level: 0 });
    const t0 = Date.now();
    timer.current = setInterval(() => {
      const secs = Math.round((Date.now() - t0) / 1000);
      setRec((x) => (x ? { ...x, secs } : x));
      if (secs >= MAX_S) stop();
    }, 500);
  };
  const stop = async () => {
    clearInterval(timer.current);
    const r = recorder.current; recorder.current = null;
    if (!r) return;
    setRec(null); setBusy(true);
    await r.stop();
    setBusy(false);
  };

  const analyse = async () => {
    if (!text.trim() || !settings.model) return;
    setBusy(true);
    try {
      const j = normalizeJournal(parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.4, prompt: journalPrompt(settings.userName, text, today) })));
      const entry = { id: uid(), date: today, at: Date.now(), text: text.trim(), ...j };
      setWellbeing((x) => ({
        ...x,
        journal: [entry, ...((x?.journal) || [])].slice(0, 366),
        moods: j.mood ? [{ id: uid(), at: Date.now(), mood: j.mood, note: 'Journal du soir' }, ...((x?.moods) || [])].slice(0, 200) : (x?.moods || []),
      }));
      setResult(entry);
      setPicked(Object.fromEntries(j.tomorrow.map((_, i) => [i, true])));
      setText('');
      log?.('Journal du soir enregistré');
    } catch (e) { alert('Analyse impossible : ' + e.message); }
    setBusy(false);
  };

  const addTasks = () => {
    const tomorrow = localDate(new Date(Date.now() + 86400000));
    const items = result.tomorrow.filter((_, i) => picked[i]);
    setTasks((l) => [...items.map((title) => ({ id: uid(), title, done: false, created: Date.now(), due: tomorrow, status: 'todo', priority: 2, subtasks: [] })), ...l]);
    setResult({ ...result, added: items.length });
  };

  const left = rec ? MAX_S - rec.secs : MAX_S;
  return (
    <section className="card journal">
      <div className="card-head"><Moon size={18} className="ic" /><h3>Journal du soir</h3>
        {journalDoneToday(journal, today) && <span className="pill right"><Check size={12} /> fait aujourd’hui</span>}</div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Racontez votre journée en 2 minutes : CLARA en fait un résumé, note votre humeur et propose vos tâches de demain. Tout reste sur ce PC.</p>
      <div className="journal-rec">
        {!rec
          ? <button className="btn" onClick={start} disabled={busy}><Mic size={15} /> Raconter ma journée</button>
          : <button className="btn danger" onClick={stop}><Square size={15} /> Terminer ({Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')})</button>}
        {rec && <span className="journal-level" style={{ '--lv': rec.level }} aria-hidden="true"><i /></span>}
        {busy && <Loader2 size={16} className="spin" />}
      </div>
      <textarea className="field" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="… ou écrivez ici. La dictée s’ajoute au fur et à mesure." aria-label="Récit de la journée" />
      <button className="btn ghost" style={{ marginTop: 8 }} onClick={analyse} disabled={busy || !!rec || !text.trim() || !settings.model}>Analyser ma journée</button>

      {result && (
        <div className="routine-result" style={{ marginTop: 12 }}>
          <p style={{ margin: 0 }}>{result.mood && <MoodFace v={result.mood} size={24} />}{result.summary}</p>
          {result.positive && <p className="muted" style={{ fontSize: 13 }}>✨ {result.positive}</p>}
          {result.tomorrow.length > 0 && !result.added && (
            <>
              <b style={{ fontSize: 13 }}>Pour demain :</b>
              {result.tomorrow.map((t, i) => (
                <label key={i} className="journal-task"><input type="checkbox" checked={!!picked[i]} onChange={(e) => setPicked({ ...picked, [i]: e.target.checked })} /> {t}</label>
              ))}
              <button className="btn sm" onClick={addTasks} disabled={!Object.values(picked).some(Boolean)}>Ajouter à mes tâches</button>
            </>
          )}
          {result.added > 0 && <p className="muted" style={{ fontSize: 13 }}>{result.added} tâche(s) ajoutée(s) pour demain.</p>}
        </div>
      )}
      {journal.length > 0 && (
        <details className="journal-past"><summary>Journaux précédents ({journal.length})</summary>
          {journal.slice(0, 14).map((e) => (
            <div key={e.id} className="journal-entry">
              <span>{e.mood ? <MoodFace v={e.mood} size={20} /> : '•'}</span>
              <div><b>{new Date(e.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b><p>{e.summary}</p></div>
              <button className="icon-btn" title="Supprimer" onClick={() => window.confirm('Supprimer ce journal ?') && setWellbeing((x) => ({ ...x, journal: (x.journal || []).filter((y) => y.id !== e.id) }))}><Trash2 size={13} /></button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
