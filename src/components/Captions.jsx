import { useEffect, useRef, useState } from 'react';
import { X, Mic, MonitorSpeaker, Languages, Pause, Play, Minus, Plus } from 'lucide-react';
import { bridge } from '../bridge.js';
import { askOnce } from '../ai.js';
import { createRecorder } from '../meeting.js';
import { DEFAULT_SETTINGS } from '../appConfig.js';
import { isNoise, looksFrench, translatePrompt, pushLine } from '../captions.js';

/** Son du PC (visio, vidéo) : capture « loopback » de Windows, sans la vidéo. */
async function systemAudio() {
  const s = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
  s.getVideoTracks().forEach((t) => t.stop());
  if (!s.getAudioTracks().length) throw new Error('Aucun son du PC capté.');
  return new MediaStream(s.getAudioTracks());
}

/** Fenêtre #captions : sous-titres en direct (transcription locale Whisper, traduction facultative par le modèle local). */
export default function Captions() {
  const [st, setSt] = useState(null);
  const [source, setSource] = useState(() => localStorage.getItem('clara.capSource') || 'system');
  const [translate, setTranslate] = useState(() => localStorage.getItem('clara.capTranslate') !== '0');
  const [size, setSize] = useState(() => Number(localStorage.getItem('clara.capSize')) || 22);
  const [lines, setLines] = useState([]);
  const [run, setRun] = useState(true);
  const [err, setErr] = useState('');
  const recRef = useRef(null);
  const trRef = useRef(translate);
  trRef.current = translate;

  useEffect(() => { document.body.classList.add('captions-body'); bridge.store.get('settings').then((s) => setSt({ ...DEFAULT_SETTINGS, ...(s || {}) })); }, []);
  useEffect(() => { localStorage.setItem('clara.capSource', source); localStorage.setItem('clara.capTranslate', translate ? '1' : '0'); localStorage.setItem('clara.capSize', String(size)); }, [source, translate, size]);

  useEffect(() => {
    if (!st || !run) return undefined;
    if (!st.voiceConsent) { setErr('Activez d’abord la voix dans CLARA (Paramètres) : la transcription Whisper se fait sur ce PC.'); return undefined; }
    setErr('');
    const model = st.fastModel || st.model;
    const rec = createRecorder({
      model: st.voiceModel, language: null, segmentMs: 6000,
      getStream: source === 'system' ? systemAudio : undefined,
      onError: (e) => setErr(e.message),
      onSegment: async (text) => {
        if (isNoise(text)) return;
        let out = text.trim();
        if (trRef.current && model && !looksFrench(out)) { try { out = (await askOnce({ model, prompt: translatePrompt(out), temperature: 0.2 })).trim() || out; } catch { /* texte original */ } }
        setLines((l) => pushLine(l, out));
      },
    });
    recRef.current = rec;
    rec.start().catch((e) => setErr(source === 'system' ? 'Capture du son du PC impossible : ' + e.message : 'Micro indisponible : ' + e.message));
    return () => { rec.stop().catch(() => {}); };
  }, [st, run, source]);

  return (
    <div className="captions" style={{ fontSize: size }}>
      <div className="cap-bar">
        <button title={source === 'system' ? 'Source : son du PC' : 'Source : micro'} onClick={() => { setLines([]); setSource(source === 'system' ? 'mic' : 'system'); }}>{source === 'system' ? <MonitorSpeaker size={14} /> : <Mic size={14} />}</button>
        <button className={translate ? 'on' : ''} title="Traduire en français" onClick={() => setTranslate(!translate)}><Languages size={14} /></button>
        <button title="Plus petit" onClick={() => setSize((x) => Math.max(14, x - 2))}><Minus size={14} /></button>
        <button title="Plus grand" onClick={() => setSize((x) => Math.min(40, x + 2))}><Plus size={14} /></button>
        <button title={run ? 'Pause' : 'Reprendre'} onClick={() => setRun(!run)}>{run ? <Pause size={14} /> : <Play size={14} />}</button>
        <span className="cap-drag" />
        <button title="Fermer" onClick={() => bridge.captions.close()}><X size={14} /></button>
      </div>
      <div className="cap-text" aria-live="polite">
        {err ? <span className="cap-err">{err}</span> : lines.length ? lines.map((l, i) => <div key={i} className={i === lines.length - 1 ? 'last' : ''}>{l}</div>) : <span className="cap-wait">{run ? 'J’écoute…' : 'En pause'}</span>}
      </div>
    </div>
  );
}
