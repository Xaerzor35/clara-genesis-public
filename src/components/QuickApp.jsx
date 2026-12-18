import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Maximize2, X, Loader2, Copy, Check, ClipboardList, FileText, Languages, SpellCheck, MessageSquareReply, Lightbulb, ListChecks } from 'lucide-react';
import { bridge } from '../bridge.js';
import MicButton from './Mic.jsx';
import { Markdown } from './Markdown.jsx';
import { speak } from '../voice.js';
import { applyAppearance, moodSrc, MOOD_FOR } from '../clara.js';

const CLIP_ACTIONS = [
  { id: 'resume', icon: FileText, label: 'Résumer', prompt: 'Résume ce texte de façon claire et concise :' },
  { id: 'corrige', icon: SpellCheck, label: 'Corriger', prompt: "Corrige l'orthographe, la grammaire et le style de ce texte. Donne uniquement le texte corrigé :" },
  { id: 'en', icon: Languages, label: 'Traduire en anglais', prompt: 'Traduis ce texte en anglais naturel. Donne uniquement la traduction :' },
  { id: 'fr', icon: Languages, label: 'Traduire en français', prompt: 'Traduis ce texte en français naturel. Donne uniquement la traduction :' },
  { id: 'reponse', icon: MessageSquareReply, label: 'Rédiger une réponse', prompt: 'Rédige une réponse polie et efficace à ce message :' },
  { id: 'explique', icon: Lightbulb, label: 'Expliquer', prompt: 'Explique simplement ce texte :' },
  { id: 'actions', icon: ListChecks, label: 'Extraire les actions', prompt: 'Extrais la liste des actions à faire contenues dans ce texte :' },
];

/** Fenêtre « question rapide » (Ctrl+Maj+Espace) et assistant presse-papiers (Ctrl+Maj+X). */
export default function QuickApp() {
  const [settings, setSettingsState] = useState({});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [clip, setClip] = useState(null);
  const [copied, setCopied] = useState(false);
  const input = useRef();
  const settingsRef = useRef(settings); settingsRef.current = settings;

  useEffect(() => {
    document.body.classList.add('quick-body');
    bridge.store.get('settings').then((s) => { setSettingsState(s || {}); applyAppearance(s || {}); });
    const offA = bridge.quick.onAnswer((p) => {
      setAnswer(p.text);
      if (p.partial) return; // réponse en cours d'écriture
      setBusy(false);
      if (p.voice) speak(p.text, settingsRef.current);
    });
    const offF = bridge.quick.onFocus(() => { setText(''); setAnswer(null); setClip(null); setTimeout(() => input.current?.focus(), 50); });
    const offC = bridge.quick.onClip((t) => { setClip(t || ''); setAnswer(null); setBusy(false); setText(''); });
    const esc = (e) => { if (e.key === 'Escape') bridge.quick.hide(); };
    window.addEventListener('keydown', esc);
    return () => { offA(); offF(); offC(); window.removeEventListener('keydown', esc); };
  }, []);

  // Les réglages modifiés ici (accord voix) sont enregistrés dans le stockage partagé.
  const setSettings = (fn) => setSettingsState((s) => {
    const next = typeof fn === 'function' ? fn(s) : fn;
    bridge.store.get('settings').then((cur) => bridge.store.set('settings', { ...cur, voiceConsent: next.voiceConsent }));
    return next;
  });

  const ask = (q, voice = false) => {
    const t = q.trim();
    if (!t || busy) return;
    setBusy(true); setAnswer(null); setCopied(false);
    bridge.quick.ask(t, { voice });
  };
  const copy = () => { navigator.clipboard.writeText(answer || ''); setCopied(true); setTimeout(() => setCopied(false), 1500); };

  return (
    <div className="quick">
      <div className="quick-card">
        <div className="quick-input">
          <span className={'quick-mood' + (busy ? ' busy' : '')} aria-hidden="true">
            <img src={moodSrc(busy ? MOOD_FOR.thinking : answer ? 'bienveillante' : clip != null ? MOOD_FOR.explore : MOOD_FOR.listening)} alt="" />
          </span>
          <input ref={input} autoFocus value={text} placeholder={clip != null ? 'Ou demandez autre chose à propos du texte copié…' : 'Demandez quelque chose à CLARA…'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && ask(clip ? `${text}\n\n« ${clip} »` : text)} />
          <MicButton settings={settings} setSettings={setSettings} size={38} className="mic small" onText={(t) => { setText(t); ask(t, true); }} />
          <button className="send" style={{ width: 40, height: 40 }} title="Envoyer" onClick={() => ask(clip ? `${text}\n\n« ${clip} »` : text)} disabled={!text.trim() || busy}><ChevronRight size={22} /></button>
        </div>
        {clip != null && !answer && !busy && (
          <div className="quick-clip">
            <div className="clip-prev"><ClipboardList size={14} />{clip ? `« ${clip.slice(0, 220)}${clip.length > 220 ? '…' : ''} »` : 'Le presse-papiers ne contient pas de texte.'}</div>
            {clip && (
              <div className="clip-actions">
                {CLIP_ACTIONS.map((a) => (
                  <button key={a.id} className="pill" onClick={() => ask(`${a.prompt}\n\n${clip}`)}><a.icon size={13} />{a.label}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {(busy || answer) && (
          <div className="quick-answer">
            {!answer ? <span className="muted"><Loader2 size={14} className="spin" /> CLARA réfléchit…</span> : <Markdown text={answer} />}
          </div>
        )}
        <div className="quick-foot">
          <span>{clip != null ? 'Assistant presse-papiers · Échap pour fermer' : 'Entrée pour envoyer · Échap pour fermer'}</span>
          {answer && !busy && <button onClick={copy}>{copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copié' : 'Copier la réponse'}</button>}
          <button onClick={() => bridge.quick.openMain()}><Maximize2 size={12} /> Ouvrir dans CLARA</button>
          <button onClick={() => bridge.quick.hide()} title="Fermer"><X size={12} /></button>
        </div>
      </div>
    </div>
  );
}
