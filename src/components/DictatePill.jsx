import { useEffect, useState } from 'react';
import { Mic, Loader2, Check, AlertTriangle } from 'lucide-react';
import { bridge } from '../bridge.js';
import { moodSrc, MOOD_FOR } from '../clara.js';

/** Pastille flottante (non focalisable) affichée pendant la dictée partout. */
export default function DictatePill() {
  const [st, setSt] = useState({ state: 'listening', text: '' });
  useEffect(() => {
    document.body.classList.add('quick-body');
    return bridge.dictate.onState(setSt);
  }, []);
  const map = {
    listening: [Mic, 'Je vous écoute… parlez, j’écris pour vous', 'on'],
    transcribing: [Loader2, 'Transcription locale…', 'spin'],
    done: [Check, st.text?.slice(0, 60) || 'Texte collé', ''],
    error: [AlertTriangle, st.text || 'Erreur de dictée', ''],
  };
  const [I, label, cls] = map[st.state] || map.listening;
  return (
    <div className={'dict-pill ' + st.state}>
      <span className="dict-mood"><img src={moodSrc({ listening: MOOD_FOR.listening, transcribing: MOOD_FOR.transcribing, done: MOOD_FOR.success, error: MOOD_FOR.error }[st.state] || MOOD_FOR.listening)} alt="" />
        <span className={'dict-ic ' + cls}><I size={11} className={cls === 'spin' ? 'spin' : ''} /></span></span>
      {st.state === 'listening' && <span className="dict-wave" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 5) * 0.12}s` }} />)}</span>}
      <span className="dict-txt">{label}</span>
      {st.state === 'listening' && <span className="dict-hint">Ctrl+Maj+D pour terminer</span>}
    </div>
  );
}
