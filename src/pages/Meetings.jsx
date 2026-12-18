import { useEffect, useRef, useState } from 'react';
import { Subtitles } from 'lucide-react';
import { AudioLines, Mic, Square, Upload, Loader2, Sparkles, Trash2, FileDown, NotebookPen, ListChecks, ChevronDown, ChevronUp, Download, AlertTriangle, Languages } from 'lucide-react';
import { bridge, uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { PageTitle, Empty } from '../components/ui.jsx';
import { useVoice, preloadVoice, VOICE_MODELS } from '../voice.js';
import { createRecorder, transcribeFile, fmtDuration, minutesPrompt, MEETING_LANGS, translatePrompt } from '../meeting.js';
import { Markdown } from '../components/Markdown.jsx';

/** Compte rendu Markdown d'une réunion (pour la note et l'export). */
function minutesMarkdown(m) {
  const s = m.minutes || {};
  return [`# ${m.title}`, `${new Date(m.at).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })} · ${fmtDuration(m.seconds || 0)}`, '',
    s.resume ? `## Résumé\n${s.resume}` : '',
    s.decisions?.length ? `## Décisions\n${s.decisions.map((d) => `- ${d}`).join('\n')}` : '',
    s.actions?.length ? `## Actions\n${s.actions.map((a) => `- ${a.titre}${a.qui ? ` (${a.qui})` : ''}${a.echeance ? ` — pour le ${a.echeance}` : ''}`).join('\n')}` : '',
    s.questions?.length ? `## Questions en suspens\n${s.questions.map((q) => `- ${q}`).join('\n')}` : '',
    `## Transcription\n${m.transcript || '(vide)'}`].filter(Boolean).join('\n\n');
}

/** Réunions et mémos vocaux : enregistrement, transcription locale (Whisper), compte rendu et tâches. */
export default function Meetings({ data, settings, setSettings, onExport }) {
  const { meetings = [], setMeetings, setTasks, setNotes } = data;
  const v = useVoice();
  const [rec, setRec] = useState(null);       // { id, title, startedAt, segments: [] }
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState('');
  const [openId, setOpenId] = useState(meetings[0]?.id || null);
  const [showTx, setShowTx] = useState(false);
  const [picked, setPicked] = useState({});   // actions cochées pour devenir des tâches
  const recorder = useRef(null);
  const recRef = useRef(null); recRef.current = rec;
  const model = settings.voiceModel || 'Xenova/whisper-base';
  const ready = !!settings.voiceConsent;

  useEffect(() => {
    if (!rec) return undefined;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - rec.startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [rec?.startedAt]);
  // Quitter la page pendant l'enregistrement : on arrête proprement
  useEffect(() => () => { recorder.current?.stop(); }, []);

  const patch = (id, p) => setMeetings((l) => l.map((m) => (m.id === id ? { ...m, ...p } : m)));

  const summarize = async (m) => {
    if (!settings.model || !m.transcript?.trim()) return;
    patch(m.id, { status: 'summarizing' });
    try {
      const j = parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.2, prompt: minutesPrompt(m.title, m.transcript, localDate()) }));
      const minutes = { resume: String(j?.resume || ''), decisions: (j?.decisions || []).filter(Boolean), actions: (j?.actions || []).filter((a) => a?.titre), questions: (j?.questions || []).filter(Boolean) };
      patch(m.id, { status: 'done', minutes });
      setPicked(Object.fromEntries(minutes.actions.map((_, i) => [i, true])));
      data.log(`Compte rendu prêt : ${m.title}`);
    } catch (e) { patch(m.id, { status: 'error', error: e.message }); }
  };

  const spoken = settings.meetingLang || 'french';
  const subs = settings.meetingTranslate || '';
  const tQueue = useRef(Promise.resolve());
  /** Traduit un segment (file d'attente : l'ordre des sous-titres est conservé). */
  const translate = (text, i) => {
    tQueue.current = tQueue.current.then(async () => {
      try {
        const t = await askOnce({ model: settings.fastModel || settings.model, temperature: 0.2, prompt: translatePrompt(text, subs) });
        setRec((x) => (x ? { ...x, subs: [...(x.subs || []), { i, text: t }].sort((a, b) => a.i - b.i) } : x));
      } catch (e) { console.warn('Traduction :', e.message); }
    });
  };

  const start = async () => {
    const id = uid();
    const title = `Réunion du ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    const r = createRecorder({
      model,
      onLevel: setLevel,
      language: spoken === 'auto' ? null : spoken,
      segmentMs: subs ? 12000 : undefined,
      onSegment: (text, i) => { setRec((x) => (x ? { ...x, segments: [...x.segments, { i, text }].sort((a, b) => a.i - b.i) } : x)); if (subs && settings.model) translate(text, i); },
      onError: (e) => console.warn('Transcription :', e.message),
    });
    try { await r.start(); } catch (e) { alert('Micro inaccessible : ' + e.message); return; }
    recorder.current = r;
    setElapsed(0);
    setRec({ id, title, startedAt: Date.now(), segments: [] });
  };

  const stop = async () => {
    setBusy('Fin de la transcription…');
    const seconds = await recorder.current.stop();
    recorder.current = null;
    await new Promise((r) => setTimeout(r, 80)); // derniers segments transcrits pris en compte
    const cur = recRef.current;
    const m = { id: cur.id, title: cur.title, at: cur.startedAt, seconds, source: 'micro', transcript: cur.segments.map((s) => s.text).join(' '), status: 'new' };
    setMeetings((l) => [m, ...l]);
    setRec(null);
    setOpenId(m.id);
    setBusy('');
    summarize(m);
  };

  const importFile = async () => {
    const [p] = await bridge.fs.pickFiles('audio');
    if (!p) return;
    const name = p.split(/[\\/]/).pop();
    setBusy(`Lecture de « ${name} »…`);
    try {
      const r = await bridge.fs.readBinary(p);
      if (!r.ok) throw new Error(r.error);
      const buf = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)).buffer;
      const out = await transcribeFile(buf, model, (i, n) => setBusy(`Transcription de « ${name} » : ${Math.min(i + 1, n)}/${n} morceaux de 30 s`));
      const m = { id: uid(), title: name.replace(/\.[^.]+$/, ''), at: Date.now(), seconds: out.seconds, source: 'fichier', transcript: out.text, status: 'new' };
      setMeetings((l) => [m, ...l]);
      setOpenId(m.id);
      setBusy('');
      summarize(m);
    } catch (e) { setBusy(''); alert('Transcription impossible : ' + e.message); }
  };

  const createTasks = (m) => {
    const acts = (m.minutes?.actions || []).filter((_, i) => picked[i]);
    if (!acts.length) return;
    const ids = acts.map(() => uid());
    setTasks((l) => [...acts.map((a, i) => ({
      id: ids[i], title: a.qui ? `${a.titre} (${a.qui})` : a.titre, done: false, created: Date.now(), status: 'todo', priority: 2, subtasks: [],
      due: /^\d{4}-\d{2}-\d{2}$/.test(a.echeance || '') ? a.echeance : null, notes: `Issue de la réunion « ${m.title} »`,
    })), ...l]);
    patch(m.id, { taskIds: [...(m.taskIds || []), ...ids] });
    data.log(`${acts.length} tâche(s) créée(s) depuis « ${m.title} »`);
  };
  const saveNote = (m) => {
    setNotes((l) => [{ id: uid(), title: `Compte rendu — ${m.title}`, body: minutesMarkdown(m), tags: ['réunion'], pinned: false, created: Date.now(), updated: Date.now() }, ...(l || [])]);
    patch(m.id, { noted: true });
    data.log(`Compte rendu enregistré en note : ${m.title}`);
  };

  const open = meetings.find((m) => m.id === openId);
  return (
    <div className="page">
      <PageTitle icon={AudioLines} title="Réunions et mémos vocaux" sub="CLARA enregistre, transcrit sur ce PC, puis rédige le compte rendu et les tâches.">
        {!rec && <button className="btn ghost" onClick={importFile} disabled={!ready || !!busy || !bridge.isDesktop}><Upload size={15} /> Importer un enregistrement</button>}
        {!rec && <button className="btn" onClick={start} disabled={!ready || !!busy}><Mic size={16} /> Enregistrer</button>}
      </PageTitle>
      <div className="meet-langs">
        {!rec && <><Languages size={16} className="ci" />
          <select className="field" value={spoken} onChange={(e) => setSettings((x) => ({ ...x, meetingLang: e.target.value }))} aria-label="Langue parlée" title="Langue parlée pendant la réunion">
            {Object.entries(MEETING_LANGS).map(([k, l]) => <option key={k} value={k}>Parlé : {l}</option>)}
            <option value="auto">Parlé : détection auto</option>
          </select>
          <select className="field" value={subs} onChange={(e) => setSettings((x) => ({ ...x, meetingTranslate: e.target.value }))} aria-label="Sous-titres traduits" title="Traduction en direct">
            <option value="">Sans traduction</option>
            {Object.entries(MEETING_LANGS).filter(([k]) => k !== spoken).map(([k, l]) => <option key={k} value={k}>Traduire en {l.toLowerCase()}</option>)}
          </select>
        </>}
        <button className="btn ghost" onClick={() => bridge.captions.toggle()} disabled={!bridge.isDesktop} title="Sous-titres en direct (son du PC ou micro), traduits en français si besoin"><Subtitles size={15} /> Sous-titres en direct</button>
      </div>

      {!ready && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-head"><Download size={18} className="ic" /><h3>Préparer la transcription</h3></div>
          <p style={{ margin: '0 0 10px', fontSize: 13.5 }}>La transcription utilise le modèle Whisper, exécuté sur ce PC. Il se télécharge une seule fois depuis Hugging Face.</p>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <select aria-label="Modèle de transcription" className="field" style={{ maxWidth: 280 }} value={model} onChange={(e) => setSettings((s) => ({ ...s, voiceModel: e.target.value }))}>
              {VOICE_MODELS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
            <button className="btn" onClick={() => { setSettings((s) => ({ ...s, voiceConsent: true })); preloadVoice(model); }}><Download size={15} /> Télécharger et préparer</button>
            {v.status === 'loading' && <span className="muted"><Loader2 size={13} className="spin" /> {v.progress ?? 0} %</span>}
          </div>
        </div>
      )}

      {rec && (
        <div className="card rec-card">
          <div className="rec-head">
            <span className="rec-dot" />
            <input aria-label="Titre de la réunion" className="title-input" value={rec.title} onChange={(e) => setRec({ ...rec, title: e.target.value })} />
            <span className="rec-time">{fmtDuration(elapsed)}</span>
            <div className="rec-level"><i style={{ width: `${Math.round(level * 100)}%` }} /></div>
            <button className="btn" onClick={stop} disabled={!!busy}><Square size={14} fill="currentColor" /> Terminer</button>
          </div>
          <p className="muted" style={{ fontSize: 12, margin: '0 0 10px' }}><AlertTriangle size={12} /> Prévenez les participants que la réunion est enregistrée. {subs ? 'Transcription et traduction toutes les 12 secondes environ.' : 'La transcription apparaît toutes les 30 secondes environ.'}</p>
          <div className="rec-live">{rec.segments.length ? rec.segments.map((s) => <span key={s.i}>{s.text} </span>) : <span className="muted">En attente des premières phrases…</span>}</div>
          {subs && (
            <div className="rec-subs" aria-live="polite">
              <b>{MEETING_LANGS[subs]} ·</b> {(rec.subs || []).length ? (rec.subs || []).slice(-6).map((s) => <span key={s.i}>{s.text} </span>) : <span className="muted">La traduction apparaît environ 15 secondes après la parole…</span>}
            </div>
          )}
        </div>
      )}
      {busy && <p className="muted"><Loader2 size={13} className="spin" /> {busy}</p>}

      {!meetings.length && !rec && <div className="card"><Empty icon={AudioLines} action="Importer un mémo" onAction={importFile} disabled={!ready || !!busy}>Aucun enregistrement. Cliquez sur « Enregistrer » au début d'une réunion, ou importez un mémo vocal.</Empty></div>}
      {meetings.length > 0 && <div className="meetings">
        <div className="mt-list">
          {meetings.map((m) => (
            <button key={m.id} className={'mt-item' + (m.id === openId ? ' on' : '')} onClick={() => { setOpenId(m.id); setShowTx(false); setPicked(Object.fromEntries((m.minutes?.actions || []).map((_, i) => [i, true]))); }}>
              <b>{m.title}</b>
              <small>{new Date(m.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · {fmtDuration(m.seconds || 0)}{m.status === 'summarizing' ? ' · compte rendu en cours…' : ''}</small>
            </button>
          ))}
        </div>

        {open && (
          <section className="card mt-detail">
            <div className="card-head"><h3 style={{ whiteSpace: 'normal' }}>{open.title}</h3>
              <div className="right" style={{ display: 'flex', gap: 6 }}>
                {onExport && open.minutes && <button className="pill" onClick={() => onExport(open.title, minutesMarkdown(open))}><FileDown size={12} /> Exporter</button>}
                <button className="muted" title="Supprimer" onClick={() => data.removeWithUndo(setMeetings, (x) => x.id === open.id, `« ${open.title} » supprimée`)}><Trash2 size={15} /></button>
              </div></div>
            {open.status === 'summarizing' && <p className="muted"><Loader2 size={13} className="spin" /> CLARA rédige le compte rendu…</p>}
            {open.status === 'error' && <p className="error">Compte rendu impossible : {open.error}</p>}
            {(open.status === 'new' || open.status === 'error') && settings.model && open.transcript && <button className="btn" onClick={() => summarize(open)}><Sparkles size={15} /> Rédiger le compte rendu</button>}
            {!open.transcript && <p className="muted">Rien n'a été entendu dans cet enregistrement.</p>}
            {open.minutes && (
              <>
                {open.minutes.resume && <div className="mt-block"><h4>Résumé</h4><Markdown text={open.minutes.resume} /></div>}
                {open.minutes.decisions.length > 0 && <div className="mt-block"><h4>Décisions</h4><ul>{open.minutes.decisions.map((d, i) => <li key={i}>{d}</li>)}</ul></div>}
                {open.minutes.actions.length > 0 && (
                  <div className="mt-block"><h4>Actions</h4>
                    {open.minutes.actions.map((a, i) => (
                      <label key={i} className="mt-action">
                        <input type="checkbox" checked={!!picked[i]} onChange={(e) => setPicked({ ...picked, [i]: e.target.checked })} />
                        <span>{a.titre}{a.qui && <em> · {a.qui}</em>}{a.echeance && <em> · pour le {new Date(a.echeance + 'T12:00').toLocaleDateString('fr-FR')}</em>}</span>
                      </label>
                    ))}
                    <button className="pill" style={{ marginTop: 6 }} onClick={() => createTasks(open)} disabled={!Object.values(picked).some(Boolean)}><ListChecks size={12} /> Créer les tâches cochées</button>
                    {open.taskIds?.length > 0 && <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>{open.taskIds.length} tâche(s) déjà créée(s)</span>}
                  </div>
                )}
                {open.minutes.questions.length > 0 && <div className="mt-block"><h4>Questions en suspens</h4><ul>{open.minutes.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></div>}
                <button className="pill" onClick={() => saveNote(open)} disabled={open.noted}><NotebookPen size={12} /> {open.noted ? 'Enregistré dans Notes' : 'Enregistrer dans Notes'}</button>
              </>
            )}
            {open.transcript && (
              <div className="mt-block">
                <button className="mt-tx-toggle" onClick={() => setShowTx(!showTx)}>{showTx ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Transcription complète ({open.transcript.split(/\s+/).length} mots)</button>
                {showTx && <p className="mt-tx">{open.transcript}</p>}
              </div>
            )}
          </section>
        )}
      </div>}
    </div>
  );
}
