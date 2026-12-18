import { useEffect, useRef, useState } from 'react';
import { Volume2, Pause, RotateCcw } from 'lucide-react';
import { speak, stopSpeaking } from '../voice.js';
import { readingParts, getReadPos, setReadPos } from '../reading.js';

/** Bouton « Lire à voix haute » : lit passage par passage avec la voix de CLARA et reprend là où on s'est arrêté. */
export default function ReadAloud({ id, text, settings, compact }) {
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(() => getReadPos(id));
  const run = useRef(0);
  const parts = readingParts(text);
  useEffect(() => { setPos(getReadPos(id)); }, [id]);
  useEffect(() => () => { if (run.current) { run.current = 0; stopSpeaking(); } }, [id]);

  const play = async (from = pos) => {
    const token = ++run.current;
    setPlaying(true);
    let i = from >= parts.length ? 0 : from;
    for (; i < parts.length; i++) {
      setPos(i); setReadPos(id, i);
      await speak(parts[i], settings);
      if (run.current !== token) return; // arrêté : la position reste celle du passage en cours
    }
    setReadPos(id, 0); setPos(0);
    setPlaying(false); run.current = 0;
  };
  const pause = () => { run.current = 0; stopSpeaking(); setPlaying(false); };

  if (!parts.length) return null;
  const resume = pos > 0 && pos < parts.length;
  return (
    <span className={'read-aloud' + (compact ? ' compact' : '')}>
      {playing
        ? <button className="btn ghost sm" onClick={pause} title="Mettre en pause"><Pause size={14} /> Pause · {pos + 1}/{parts.length}</button>
        : <button className="btn ghost sm" onClick={() => play()} title={resume ? `Reprendre au passage ${pos + 1} sur ${parts.length}` : 'Écouter à voix haute'}>
          <Volume2 size={14} /> {resume ? `Reprendre (${pos + 1}/${parts.length})` : 'Écouter'}</button>}
      {resume && !playing && <button className="icon-btn" title="Recommencer du début" onClick={() => play(0)}><RotateCcw size={13} /></button>}
    </span>
  );
}
