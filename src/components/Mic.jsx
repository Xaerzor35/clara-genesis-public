import { Mic, Square, Loader2, Volume2 } from 'lucide-react';
import { useVoice, listenAndTranscribe, stopListening, preloadVoice, stopSpeaking, VOICE_MODELS } from '../voice.js';

/** Demande (une seule fois) l'accord pour télécharger le modèle Whisper. */
export function ensureVoiceConsent(settings, setSettings) {
  if (settings.voiceConsent) return true;
  const model = settings.voiceModel || 'Xenova/whisper-base';
  const label = VOICE_MODELS.find((m) => m.id === model)?.label || model;
  const ok = window.confirm(
    `Activer la voix locale ?\n\nCLARA va télécharger une seule fois le modèle de reconnaissance vocale Whisper — ${label} — depuis Hugging Face.\n`
    + 'Ensuite, tout fonctionne hors ligne : votre voix ne quitte jamais ce PC.',
  );
  if (!ok) return false;
  setSettings((s) => ({ ...s, voiceConsent: true }));
  preloadVoice(model);
  return true;
}

/**
 * Bouton micro : un clic = CLARA écoute et s'arrête toute seule à la fin de la phrase
 * (un 2e clic termine immédiatement). Transcription 100 % locale, puis onText(texte).
 */
export default function MicButton({ settings, setSettings, onText, size = 56, className = 'mic' }) {
  const v = useVoice();
  const model = settings.voiceModel || 'Xenova/whisper-base';

  const click = async () => {
    if (v.speaking) { stopSpeaking(); return; }
    if (v.status === 'recording') { stopListening(); return; }
    if (v.status !== 'idle') return;
    if (!ensureVoiceConsent(settings, setSettings)) return;
    try {
      const text = await listenAndTranscribe(model);
      if (text) onText(text);
    } catch (e) {
      if (/Permission|NotAllowed|NotFound/i.test(e.name + e.message)) alert('Micro indisponible : ' + (e.message || e));
    }
  };

  const busy = v.status === 'transcribing' || v.status === 'loading';
  const title = v.speaking ? 'Arrêter la lecture'
    : v.status === 'recording' ? 'Je vous écoute… (clic pour terminer)'
      : v.status === 'transcribing' ? 'Transcription…'
        : v.status === 'loading' ? `Préparation du modèle vocal… ${v.progress ?? 0} %`
          : v.error ? 'Erreur vocale : ' + v.error : 'Parler à CLARA';

  return (
    <button className={className + (v.status === 'recording' ? ' on' : '')} style={{ width: size, height: size }}
      onClick={click} title={title} disabled={busy}>
      {v.speaking ? <Volume2 size={size * 0.42} />
        : v.status === 'recording' ? <Square size={size * 0.34} fill="currentColor" />
          : busy ? <Loader2 size={size * 0.42} className="spin" />
            : <Mic size={size * 0.43} />}
    </button>
  );
}

export function voiceHint(v) {
  if (v.speaking) return 'CLARA parle… (cliquez sur le micro pour arrêter)';
  if (v.status === 'recording') return 'Je vous écoute… je m’arrête dès que vous avez fini de parler.';
  if (v.status === 'transcribing') return 'Transcription locale en cours…';
  if (v.status === 'loading') return `Installation du modèle vocal : ${v.progress ?? 0} %`;
  if (v.error) return 'Erreur : ' + v.error.slice(0, 60);
  return null;
}
