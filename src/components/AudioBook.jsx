import { useEffect, useRef, useState } from 'react';
import { Headphones, BookOpen, Play, Square, FolderOpen, Loader2 } from 'lucide-react';
import { Mp3Encoder } from '@breezystack/lamejs';
import { bridge } from '../bridge.js';
import { PIPER_VOICES } from '../voice.js';
import { splitChapters, ttsChunks, parseWav, trackName } from '../makers.js';

const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

/** Livre audio : EPUB / PDF / TXT → un MP3 par chapitre, voix Piper locale. */
export default function AudioBook({ settings }) {
  const [book, setBook] = useState(null);
  const [pick, setPick] = useState({});
  const [voice, setVoice] = useState(settings.piperVoice || '');
  const [voices, setVoices] = useState([]);
  const [rate, setRate] = useState(1);
  const [run, setRun] = useState(null);
  const stop = useRef(false);

  useEffect(() => { bridge.tts.status().then((s) => { setVoices(s.voices || []); if (!voice && s.voices?.[0]) setVoice(s.voices[0]); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async () => {
    const r = await bridge.book.open();
    if (!r) return;
    if (!r.ok) { alert(r.error); return; }
    const chapters = r.chapters?.length ? r.chapters : splitChapters(r.text || '');
    setBook({ name: r.name, chapters });
    setPick(Object.fromEntries(chapters.map((_, i) => [i, true])));
  };
  const chosen = book ? book.chapters.map((c, i) => ({ ...c, i })).filter((c) => pick[c.i]) : [];
  const chars = chosen.reduce((t, c) => t + c.text.length, 0);

  const make = async () => {
    const dir = await bridge.out.pickDir(book.name);
    if (!dir) return;
    stop.current = false;
    let done = 0;
    for (const [n, c] of chosen.entries()) {
      const parts = ttsChunks(`${c.title}.\n${c.text}`, 1800);
      const mp3 = []; let enc = null;
      for (const [k, part] of parts.entries()) {
        if (stop.current) break;
        setRun({ chapter: n + 1, of: chosen.length, title: c.title, part: k + 1, parts: parts.length, pct: Math.round(((done + part.length) / chars) * 100), dir: dir.token });
        const r = await bridge.tts.speak(part, voice, rate);
        if (!r?.ok) { alert(r?.error || 'Synthèse vocale impossible.'); stop.current = true; break; }
        const w = parseWav(r.wav);
        enc ||= new Mp3Encoder(1, w.sampleRate, 64);
        mp3.push(enc.encodeBuffer(w.samples));
        done += part.length;
      }
      if (stop.current) break;
      mp3.push(enc.flush());
      const all = new Uint8Array(mp3.reduce((t, b) => t + b.length, 0)); let o = 0;
      for (const b of mp3) { all.set(b, o); o += b.length; }
      const w = await bridge.out.write(dir.token, trackName(c.i, c.title), toB64(all));
      if (!w.ok) { alert(w.error); break; }
    }
    setRun((x) => (x ? { ...x, finished: !stop.current, stopped: stop.current } : x));
  };

  return (
    <section className="card">
      <div className="card-head"><Headphones size={18} className="ic" /><h3>Livre audio</h3>
        <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={open} disabled={run && !run.finished && !run.stopped}><BookOpen size={15} /> Ouvrir un livre</button></div>
      <p className="muted" style={{ marginTop: 0 }}>EPUB, PDF, Word ou texte → un fichier MP3 par chapitre, lu par une voix Piper installée sur ce PC (aucun envoi en ligne). Pour vos livres et documents personnels.</p>
      {!voices.length && <p className="muted" style={{ color: 'var(--orange)' }}>Installez d’abord une voix Piper (Paramètres › Voix).</p>}
      {book && (
        <>
          <h4 style={{ margin: '6px 0' }}>{book.name} · {book.chapters.length} chapitre(s)</h4>
          <div className="list" style={{ maxHeight: 260, overflow: 'auto' }}>
            {book.chapters.map((c, i) => (
              <label key={i} className="item" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={!!pick[i]} onChange={(e) => setPick({ ...pick, [i]: e.target.checked })} />
                <span className="txt">{trackName(i, c.title).replace(/\.mp3$/, '')}</span>
                <small className="muted">≈ {Math.max(1, Math.round(c.text.length / 900))} min</small>
              </label>
            ))}
          </div>
          <div className="form-row" style={{ marginTop: 8 }}>
            <select className="field small" value={voice} onChange={(e) => setVoice(e.target.value)} aria-label="Voix">
              {voices.map((v) => <option key={v} value={v}>{PIPER_VOICES.find((x) => x.id === v)?.label.split(' (')[0] || v}</option>)}
            </select>
            <label className="muted" style={{ fontSize: 12.5 }}>Vitesse <input type="range" min={0.7} max={1.4} step={0.05} value={rate} onChange={(e) => setRate(Number(e.target.value))} /> {rate.toFixed(2)}</label>
            {run && !run.finished && !run.stopped
              ? <button className="btn" onClick={() => { stop.current = true; }}><Square size={15} /> Arrêter</button>
              : <button className="btn" onClick={make} disabled={!chosen.length || !voice}><Play size={15} /> Créer {chosen.length} MP3</button>}
          </div>
          {run && (
            <div style={{ marginTop: 8 }}>
              {!run.finished && !run.stopped && <p className="muted"><Loader2 size={13} className="spin" /> Chapitre {run.chapter}/{run.of} « {run.title} » — morceau {run.part}/{run.parts} · {run.pct} %</p>}
              {run.finished && <p>Terminé. <button className="pill" onClick={() => bridge.out.reveal(run.dir)}><FolderOpen size={12} /> Ouvrir le dossier</button></p>}
              {run.stopped && <p className="muted">Arrêté. Les chapitres terminés sont enregistrés.</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
