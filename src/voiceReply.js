// Réponse vocale aux vocaux reçus sur Telegram / Discord : voix Piper locale → OGG Opus (format « message vocal »).
import { bridge } from './bridge.js';

/** Texte lisible à voix haute (sans Markdown, ni liens, ni code), limité pour un message vocal. */
export function speechText(text, max = 900) {
  const t = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[\[[\s\S]*?\]\]/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*#`>_|~]/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('\n'));
  return (end > max / 2 ? cut.slice(0, end + 1) : cut) + ' La suite est dans le message écrit.';
}

/** La réponse vocale est-elle possible et voulue ? */
export const canVoiceReply = (settings) => bridge.isDesktop && settings.remoteVoiceReply !== false && !!settings.piperVoice;

const b64ToBuf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
const bufToB64 = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

/** WAV (base64) → OGG Opus si le moteur le permet (encodage en temps réel, quelques secondes). */
async function wavToOgg(wavB64) {
  const type = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus'].find((t) => window.MediaRecorder?.isTypeSupported?.(t));
  if (!type) return null;
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(b64ToBuf(wavB64));
    const dest = ctx.createMediaStreamDestination();
    const src = ctx.createBufferSource();
    src.buffer = audio; src.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: type, audioBitsPerSecond: 32000 });
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start(); src.start();
    await new Promise((r) => { src.onended = r; });
    rec.stop(); await done;
    const ogg = type.startsWith('audio/ogg');
    return { data: await bufToB64(new Blob(chunks, { type })), mime: ogg ? 'audio/ogg' : 'audio/webm', ext: ogg ? 'ogg' : 'webm', seconds: Math.ceil(audio.duration) };
  } finally { ctx.close().catch(() => {}); }
}

/** Fabrique la pièce jointe vocale (ou null si impossible). */
export async function makeVoiceReply(text, settings) {
  if (!canVoiceReply(settings)) return null;
  const say = speechText(text);
  if (!say) return null;
  const r = await bridge.tts.speak(say, settings.piperVoice, settings.voiceRate || 1);
  if (!r?.ok) return null;
  return (await wavToOgg(r.wav).catch(() => null)) || { data: r.wav, mime: 'audio/wav', ext: 'wav' };
}
