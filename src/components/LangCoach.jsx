import { useEffect, useRef, useState } from 'react';
import { Languages, Mic, Square, Send, Loader2, Volume2, BookmarkPlus } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { listenUtterance, transcribe, stopListening } from '../voice.js';
import { LANGS, LEVELS, coachSystem, coachPrompt, parseCoach, wordsToCards } from '../langCoach.js';

/** Lit une phrase avec une voix Windows de la langue choisie (si installée). */
function say(text, lang) {
  const synth = window.speechSynthesis;
  if (!synth || !text) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = synth.getVoices().find((x) => x.lang?.toLowerCase().startsWith(lang));
  if (v) u.voice = v;
  u.lang = v?.lang || lang;
  u.rate = 0.95;
  synth.speak(u);
}

/** Coach de langue : conversation à voix haute ou écrite, corrections en français, vocabulaire vers les fiches. */
export default function LangCoach({ data, settings }) {
  const [lang, setLang] = useState(() => localStorage.getItem('clara.coachLang') || 'en');
  const [level, setLevel] = useState(() => localStorage.getItem('clara.coachLevel') || 'A2');
  const [topic, setTopic] = useState('');
  const [hist, setHist] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [aloud, setAloud] = useState(true);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [hist.length]);
  useEffect(() => { localStorage.setItem('clara.coachLang', lang); localStorage.setItem('clara.coachLevel', level); }, [lang, level]);
  const voiceOk = !!settings.voiceConsent;

  const send = async (said) => {
    const t = said.trim();
    if (!t || !settings.model) return;
    setText(''); setBusy('Le professeur réfléchit…');
    const next = [...hist, { role: 'me', text: t }];
    setHist(next);
    try {
      const raw = await askOnce({ model: settings.model, json: true, temperature: 0.6, system: coachSystem(lang, level, topic), prompt: coachPrompt(hist, t) });
      const r = parseCoach(parseJson(raw), raw);
      setHist([...next, { role: 'coach', text: r.reply, correction: r.correction, words: r.words }]);
      if (aloud) say(r.reply, LANGS[lang].tts);
    } catch (e) { setHist([...next, { role: 'coach', text: 'Erreur IA : ' + e.message, words: [] }]); }
    setBusy('');
  };
  const talk = async () => {
    if (busy === 'listen') { stopListening(); return; }
    setBusy('listen');
    try {
      const audio = await listenUtterance({ waitForSpeech: true, silenceMs: 1500 });
      if (!audio) { setBusy(''); return; }
      setBusy('Transcription…');
      const heard = (await transcribe(audio, settings.voiceModel, LANGS[lang].whisper))?.trim();
      setBusy('');
      if (heard) await send(heard);
    } catch (e) { setBusy(''); alert('Micro : ' + e.message); }
  };
  const saveWords = (words) => {
    const add = wordsToCards(words, { lang, cards: data.flashcards || [], today: localDate(), uid });
    if (!add.length) return;
    data.setFlashcards((l) => [...(l || []), ...add]);
    data.log?.(`Coach de langue : ${add.length} mot(s) ajouté(s) aux fiches`);
  };
  const restart = () => { setHist([{ role: 'coach', text: LANGS[lang].hello, words: [] }]); if (aloud) say(LANGS[lang].hello, LANGS[lang].tts); };

  return (
    <section className="card lang-coach">
      <div className="card-head"><Languages size={18} className="ic" /><h3>Coach de langue</h3></div>
      <div className="form-row" style={{ alignItems: 'center' }}>
        <select className="field small" value={lang} onChange={(e) => { setLang(e.target.value); setHist([]); }} aria-label="Langue" style={{ flexBasis: 130 }}>
          {Object.entries(LANGS).map(([k, l]) => <option key={k} value={k}>{l.label}</option>)}
        </select>
        <select className="field small" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Niveau" style={{ flexBasis: 80 }}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
        <input className="field" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Thème (facultatif) : voyage, travail, restaurant…" aria-label="Thème" />
        <label className="muted" style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={aloud} onChange={(e) => setAloud(e.target.checked)} style={{ accentColor: 'var(--orange)' }} /> <Volume2 size={13} /> Lire</label>
        <button className="btn ghost" onClick={restart}>Nouvelle conversation</button>
      </div>
      <div className="coach-chat">
        {!hist.length && <p className="muted">Cliquez sur « Nouvelle conversation », puis parlez ou écrivez dans la langue choisie. Les corrections sont en français.{!voiceOk && ' Pour parler à voix haute, activez d’abord la voix dans Paramètres.'}</p>}
        {hist.map((h, i) => (
          <div key={i} className={'coach-msg ' + h.role}>
            <div>{h.text}</div>
            {h.correction && <div className="coach-corr">✏️ {h.correction}</div>}
            {h.words?.length > 0 && (
              <div className="coach-words">
                {h.words.map((w) => <span key={w.word} className="chip"><b>{w.word}</b> = {w.tr}</span>)}
                <button className="pill" onClick={() => saveWords(h.words)} title="Ajouter aux fiches de révision"><BookmarkPlus size={12} /> Fiches</button>
              </div>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="form-row" style={{ marginTop: 10, marginBottom: 0 }}>
        <button className={'btn' + (busy === 'listen' ? ' danger' : ' ghost')} onClick={talk} disabled={!voiceOk || (!!busy && busy !== 'listen') || !hist.length} title="Parler">{busy === 'listen' ? <Square size={15} /> : <Mic size={15} />}</button>
        <input className="field" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send(text)} placeholder={hist.length ? 'Écrivez votre réponse…' : ''} disabled={!hist.length} aria-label="Votre réponse" />
        <button className="btn" onClick={() => send(text)} title="Envoyer" disabled={!text.trim() || !!busy}>{busy && busy !== 'listen' ? <Loader2 size={15} className="spin" /> : <Send size={15} />}</button>
      </div>
      {busy && busy !== 'listen' && <p className="muted" style={{ fontSize: 12 }}>{busy}</p>}
      {busy === 'listen' && <p className="muted" style={{ fontSize: 12 }}>Je vous écoute… (cliquez pour arrêter)</p>}
    </section>
  );
}
