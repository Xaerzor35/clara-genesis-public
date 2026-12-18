import { useRef, useState } from 'react';
import { BookHeart, Mic, Square, Loader2, Trash2, FileText, Pencil, Check } from 'lucide-react';
import { bridge, uid, localDate } from '../bridge.js';
import { createRecorder } from '../meeting.js';
import { askOnce } from '../ai.js';
import { STORY_QUESTIONS, storyPrompt, parseStory, familyBook } from '../makers.js';

/** Mémoires de famille : un proche raconte, CLARA transcrit (Whisper local) et met en récit, puis le livre se fait en PDF. */
export default function FamilyStories({ data, settings }) {
  const stories = data.familyStories || [];
  const members = (data.family?.members || []).map((m) => m.name).filter(Boolean);
  const [who, setWho] = useState('');
  const [question, setQuestion] = useState(STORY_QUESTIONS[0]);
  const [rec, setRec] = useState(null);
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState(null);
  const parts = useRef([]);

  const start = async () => {
    parts.current = [];
    const r = createRecorder({
      model: settings.voiceModel || 'Xenova/whisper-base', onLevel: setLevel, language: 'french',
      onSegment: (text, i) => { parts.current[i] = text; setRec((x) => (x ? { ...x, n: parts.current.filter(Boolean).length } : x)); },
      onError: (e) => console.warn('Transcription :', e.message),
    });
    try { await r.start(); setRec({ r, n: 0, at: Date.now() }); } catch (e) { alert('Micro inaccessible : ' + e.message); }
  };
  const stop = async () => {
    const r = rec?.r; setRec(null);
    if (!r) return;
    setBusy('Transcription…');
    try {
      await r.stop();
      const transcript = parts.current.filter(Boolean).join(' ').trim();
      if (!transcript) { setBusy(''); alert('Rien n’a été entendu.'); return; }
      setBusy('Mise en récit…');
      const s = parseStory(await askOnce({ model: settings.model, prompt: storyPrompt(transcript, who, question), temperature: 0.4 }));
      data.setFamilyStories((x) => [...(x || []), { id: uid(), who: who.trim() || 'La famille', question, ...s, transcript, date: localDate() }]);
      data.log(`Souvenir enregistré : ${s.title}`);
    } catch (e) { alert(e.message); } finally { setBusy(''); }
  };
  const save = () => { data.setFamilyStories((x) => x.map((s) => (s.id === edit.id ? { ...s, title: edit.title, body: edit.body } : s))); setEdit(null); };
  const exportBook = () => bridge.exportDoc('Livre de famille', familyBook(stories), 'pdf');

  return (
    <>
      <section className="card">
        <div className="card-head"><BookHeart size={18} className="ic" /><h3>Raconter un souvenir</h3></div>
        <p className="muted" style={{ marginTop: 0 }}>Un proche raconte à voix haute ; CLARA transcrit sur ce PC, met en forme sans rien inventer, et tout se garde pour le livre de famille.</p>
        <div className="form-row">
          <input className="field small" placeholder="Qui raconte ?" list="story-who" value={who} onChange={(e) => setWho(e.target.value)} style={{ flexBasis: 160 }} />
          <datalist id="story-who">{members.map((m) => <option key={m} value={m} />)}</datalist>
          <select className="field" value={question} onChange={(e) => setQuestion(e.target.value)} aria-label="Question">
            {STORY_QUESTIONS.map((q) => <option key={q} value={q}>{q}</option>)}
            <option value="">Sujet libre</option>
          </select>
          {!rec ? <button className="btn" onClick={start} disabled={!!busy}>{busy ? <Loader2 size={15} className="spin" /> : <Mic size={15} />} {busy || 'Enregistrer'}</button>
            : <button className="btn" onClick={stop}><Square size={15} /> Terminer ({rec.n} passage(s))</button>}
        </div>
        {rec && <div className="meter" style={{ height: 6, borderRadius: 3, background: 'var(--surface)', overflow: 'hidden' }}><div style={{ width: `${Math.round(level * 100)}%`, height: '100%', background: 'var(--orange)' }} /></div>}
      </section>
      <section className="card">
        <div className="card-head"><FileText size={18} className="ic" /><h3>Souvenirs ({stories.length})</h3>
          <button className="pill" style={{ marginLeft: 'auto' }} onClick={exportBook} disabled={!stories.length}><FileText size={12} /> Livre de famille (PDF)</button></div>
        <div className="list">
          {[...stories].reverse().map((s) => (
            <div key={s.id} className="item" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 6 }}>
              {edit?.id === s.id ? (
                <>
                  <input className="field" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} aria-label="Titre" />
                  <textarea className="field" rows={8} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} aria-label="Récit" />
                  <button className="pill ok" onClick={save}><Check size={12} /> Enregistrer</button>
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', width: '100%', gap: 8, alignItems: 'center' }}>
                    <b>{s.title}</b> <span className="chip">{s.who}</span> <small className="muted">{new Date(s.date + 'T12:00').toLocaleDateString('fr-FR')}</small>
                    <span style={{ marginLeft: 'auto' }} />
                    <button className="muted" title="Corriger" onClick={() => setEdit({ id: s.id, title: s.title, body: s.body })}><Pencil size={14} /></button>
                    <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(data.setFamilyStories, (x) => x.id === s.id, `${s.title} retiré`)}><Trash2 size={14} /></button>
                  </div>
                  <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 13 }}>{s.body.length > 400 ? s.body.slice(0, 400) + '…' : s.body}</p>
                </>
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
