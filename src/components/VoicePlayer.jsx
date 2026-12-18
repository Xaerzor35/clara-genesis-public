// Lecteur vocal sous une réponse de CLARA : lire, pause, arrêter, rejouer, vitesse, durée et onde pendant la lecture.
import { useEffect, useRef, useState } from 'react';
import { Play, Pause, Square, RotateCcw, Volume2 } from 'lucide-react';
import { speak, stopSpeaking, pauseSpeaking, resumeSpeaking, useVoice, getLevel } from '../voice.js';
import { speechSeconds, VOICE_RATES } from '../replyStyle.js';
import { fmtClock } from '../focus.js';
import { calm } from '../motion.js';

const BARS = 9;
const rateText = (r) => String(r).replace('.', ',') + '×';

/**
 * Petites barres qui suivent le niveau sonore (voix de CLARA ou micro, selon ce qui est actif).
 * @param {{ live: boolean }} props
 */
export function LevelWave({ live }) {
  const wave = useRef(null);

  // Niveau réel (Piper, Chatterbox, micro), mouvement simulé avec les voix Windows.
  useEffect(() => {
    if (!live || calm() || !wave.current) return undefined;
    let raf;
    const bars = [...wave.current.children];
    const tick = (t) => {
      const lv = getLevel();
      bars.forEach((b, i) => { b.style.transform = `scaleY(${0.25 + lv * (0.55 + 0.45 * Math.abs(Math.sin(t / 170 + i * 1.3)))})`; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); bars.forEach((b) => { b.style.transform = ''; }); };
  }, [live]);

  return <span className="vwave" ref={wave} aria-hidden="true">{Array.from({ length: BARS }, (_, i) => <i key={i} />)}</span>;
}

/** @param {{ id: string, text: string, settings: object }} props */
export default function VoicePlayer({ id, text, settings }) {
  const v = useVoice();
  const [rate, setRate] = useState(1);
  const mine = v.speaking && v.speakingId === id;
  const live = mine && !v.paused;

  const baseRate = Number(settings.voiceRate) || 1;
  const play = (r = rate) => speak(text, { ...settings, voiceRate: baseRate * r }, { id });
  const nextRate = () => {
    const r = VOICE_RATES[(VOICE_RATES.indexOf(rate) + 1) % VOICE_RATES.length];
    setRate(r);
    if (mine) play(r); // la vitesse ne change pas en cours de phrase : on reprend au début
  };
  const secs = speechSeconds(text, baseRate * rate);

  return (
    <span className={'vplay' + (mine ? ' on' : '') + (live ? ' live' : '')} role="group" aria-label="Lecture à voix haute">
      {!mine && <button title="Lire à voix haute" onClick={() => play()}>{secs ? <Play size={12} /> : <Volume2 size={12} />}</button>}
      {mine && (
        <>
          {v.paused
            ? <button title="Reprendre la lecture" onClick={resumeSpeaking}><Play size={12} /></button>
            : <button title="Mettre la lecture en pause" onClick={pauseSpeaking}><Pause size={12} /></button>}
          <button title="Arrêter la lecture" onClick={stopSpeaking}><Square size={11} /></button>
          <button title="Rejouer depuis le début" onClick={() => play()}><RotateCcw size={12} /></button>
          <LevelWave live={live} />
        </>
      )}
      {secs > 0 && <span className="vtime" title="Durée estimée de la lecture">≈ {fmtClock(secs)}</span>}
      <button className="vrate" title="Vitesse de lecture" aria-label={`Vitesse de lecture : ${rateText(rate)}`} onClick={nextRate}>{rateText(rate)}</button>
    </span>
  );
}
