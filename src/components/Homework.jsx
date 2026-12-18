import { useState } from 'react';
import { NotebookPen, Camera, Send, Loader2, RotateCcw, Lightbulb } from 'lucide-react';
import { askOnce } from '../ai.js';
import { visionModelName } from '../ocr.js';
import { pickPhoto } from '../photoAsk.js';
import { HOMEWORK_LEVELS, tutorSystem, homeworkFirst, looksLikeAnswer } from '../makers.js';
import { Markdown } from './Markdown.jsx';

const CLASS_BY_AGE = (age) => HOMEWORK_LEVELS[Math.max(0, Math.min(HOMEWORK_LEVELS.length - 1, Number(age) - 6))];

/** Aide aux devoirs : photo de l'exercice → explications pas à pas, questions et indices, sans jamais donner la réponse. */
export default function Homework({ settings }) {
  const child = settings.childMode;
  const [level, setLevel] = useState(child?.age ? CLASS_BY_AGE(child.age) : '');
  const [msgs, setMsgs] = useState([]);
  const [img, setImg] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const model = visionModelName();

  const reply = async (history) => {
    setBusy(true);
    try {
      const system = tutorSystem(level, settings.userName);
      let out = await askOnce({ model: img ? model : settings.model, system, messages: history, temperature: 0.3 });
      if (looksLikeAnswer(out)) out = await askOnce({ model: img ? model : settings.model, system, messages: [...history, { role: 'assistant', content: out }, { role: 'user', content: 'Rappel : ne donne pas la réponse. Reformule avec un indice et une question.' }], temperature: 0.3 });
      setMsgs([...history, { role: 'assistant', content: out }]);
    } catch (e) { setMsgs([...history, { role: 'assistant', content: `Oups : ${e.message}` }]); } finally { setBusy(false); }
  };
  const start = async () => {
    try {
      const im = await pickPhoto();
      if (!im) return;
      setImg(im);
      reply([{ role: 'user', content: homeworkFirst, images: [im] }]);
    } catch (e) { alert(e.message); }
  };
  const send = (t = text) => { if (!t.trim() || busy) return; setText(''); reply([...msgs, { role: 'user', content: t.trim() }]); };

  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <div className="card-head"><NotebookPen size={18} className="ic" /><h3>Aide aux devoirs</h3>
        <select className="field small" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Classe" style={{ marginLeft: 'auto', width: 120 }}>
          <option value="">Classe…</option>{HOMEWORK_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
        {msgs.length > 0 && <button className="pill" onClick={() => { setMsgs([]); setImg(null); }}><RotateCcw size={12} /> Nouvel exercice</button>}</div>
      {!msgs.length ? (
        <>
          <p className="muted" style={{ marginTop: 0 }}>Prends ton exercice en photo : CLARA t’explique pas à pas et te pose des questions, mais ne te donne pas la réponse. C’est toi qui trouves !</p>
          <div className="form-row">
            <button className="btn" onClick={start} disabled={!model || busy}><Camera size={15} /> Photo de l’exercice</button>
            <input className="field" placeholder="…ou écris l’énoncé ici" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send(`Voici mon exercice : ${text}. ${homeworkFirst.replace('Voici la photo de mon exercice. Lis l’énoncé, d', 'D')}`)} />
          </div>
          {!model && <p className="muted" style={{ fontSize: 12.5 }}>Pour les photos, lancez dans Strata un modèle qui voit les images. L’énoncé écrit fonctionne sans.</p>}
        </>
      ) : (
        <>
          <div className="list" style={{ maxHeight: 420, overflow: 'auto' }}>
            {img && <img src={`data:image/jpeg;base64,${img}`} alt="Exercice" style={{ maxWidth: 260, borderRadius: 8 }} />}
            {msgs.slice(1).map((m, i) => (
              <div key={i} className={'item' + (m.role === 'user' ? ' mine' : '')} style={{ display: 'block' }}>{m.role === 'user' ? <b>Moi : </b> : null}<Markdown text={m.content} /></div>
            ))}
            {busy && <p className="muted"><Loader2 size={13} className="spin" /> CLARA réfléchit…</p>}
          </div>
          <div className="form-row" style={{ marginTop: 8 }}>
            <input className="field" placeholder="Ta réponse ou ta question…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} disabled={busy} />
            <button className="pill" onClick={() => send('Je bloque, tu peux me donner un indice ?')} disabled={busy}><Lightbulb size={12} /> Indice</button>
            <button className="btn" onClick={() => send()} title="Envoyer" disabled={busy || !text.trim()}><Send size={15} /></button>
          </div>
        </>
      )}
    </section>
  );
}
