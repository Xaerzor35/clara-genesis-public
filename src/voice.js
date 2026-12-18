// Voix de CLARA : écoute (Whisper local), parole (Piper neuronal ou voix Windows),
// détection de fin de phrase, mot d'activation « Hey CLARA » et niveau audio pour l'avatar.
import { useSyncExternalStore } from 'react';
import { bridge, uid } from './bridge.js';
import { voiceVolume } from './replyStyle.js';
import { sentences, groupSentences, sentenceAt } from './sentences.js';

export const VOICE_MODELS = [
  { id: 'Xenova/whisper-tiny', label: 'Rapide (tiny, ~40 Mo)' },
  { id: 'Xenova/whisper-base', label: 'Équilibré (base, ~80 Mo)' },
  { id: 'Xenova/whisper-small', label: 'Précis (small, ~250 Mo)' },
];

export const PIPER_VOICES = [
  { id: 'fr_FR-siwis-medium', label: 'Siwis — voix féminine (~63 Mo)' },
  { id: 'fr_FR-upmc-medium', label: 'UPMC — voix féminine/masculine (~75 Mo)' },
  { id: 'fr_FR-tom-medium', label: 'Tom — voix masculine (~63 Mo)' },
];

/* ---------------- état partagé ---------------- */
let state = { status: 'idle', progress: null, error: null, ready: false, speaking: false, paused: false, speakingId: null, wake: false };
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useVoice = () => useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => state);

// Niveau audio (0..1) lu en continu par l'avatar, sans re-rendu React.
let level = 0;
export const getLevel = () => level;

// Spectre de la voix en cours (CLARA si elle parle, sinon le micro) : bandes logarithmiques de 90 Hz à 6 kHz, de 0 à 1.
let playAn = null;
let specBuf = null;
/** Remplit `out`. Renvoie false sans source mesurable (voix Windows : le système ne donne pas accès au son). */
export function getSpectrum(out) {
  const an = playAn || (state.speaking ? null : analyser);
  if (!an) return false;
  if (specBuf?.length !== an.frequencyBinCount) specBuf = new Uint8Array(an.frequencyBinCount);
  an.getByteFrequencyData(specBuf);
  const hz = an.context.sampleRate / an.fftSize; const n = out.length;
  for (let i = 0; i < n; i++) {
    const lo = Math.floor((90 * (6000 / 90) ** (i / n)) / hz); const hi = Math.max(lo + 1, Math.ceil((90 * (6000 / 90) ** ((i + 1) / n)) / hz));
    let m = 0; for (let k = lo; k < hi && k < specBuf.length; k++) m = Math.max(m, specBuf[k]);
    out[i] = Math.max(0, (m / 255 - 0.3) / 0.7);
  }
  return true;
}

/* ---------------- worker Whisper ---------------- */
let worker = null;
const pending = new Map();
const files = {};

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./voice.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress' && m.p?.status === 'progress' && m.p.total) {
      files[m.p.file] = { loaded: m.p.loaded, total: m.p.total };
      const all = Object.values(files);
      set({ status: 'loading', progress: Math.round((all.reduce((s, f) => s + f.loaded, 0) / all.reduce((s, f) => s + f.total, 0)) * 100) });
    }
    if (m.type === 'ready') set({ ready: true, progress: null, ...(state.status === 'loading' ? { status: 'idle' } : {}) });
    if (m.type === 'result') { pending.get(m.id)?.resolve(m.text); pending.delete(m.id); }
    if (m.type === 'error') {
      set({ status: 'idle', error: m.error, progress: null });
      if (m.id) { pending.get(m.id)?.reject(new Error(m.error)); pending.delete(m.id); }
    }
  };
  return worker;
}
const ortBase = () => new URL('./ort/', document.baseURI).href;

export function preloadVoice(model) {
  set({ status: 'loading', progress: 0, error: null });
  getWorker().postMessage({ type: 'load', model, ortBase: ortBase() });
}

/** language : 'french' par défaut, une autre langue Whisper (ex. 'english'), ou null pour la détecter. */
export function transcribe(audio, model, language) {
  return new Promise((resolve, reject) => {
    const id = uid();
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ type: 'transcribe', id, model, ortBase: ortBase(), audio, ...(language !== undefined ? { language } : {}) }, [audio.buffer]);
  });
}

/* ---------------- micro avec détection de voix (VAD) ---------------- */
let micStream = null;
let micCtx = null;
let analyser = null;

async function openMic() {
  if (micStream?.active) return;
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  micCtx = new AudioContext();
  analyser = micCtx.createAnalyser();
  analyser.fftSize = 1024;
  micCtx.createMediaStreamSource(micStream).connect(analyser);
}
function closeMic() {
  micStream?.getTracks().forEach((t) => t.stop());
  micCtx?.close().catch(() => {});
  micStream = null; micCtx = null; analyser = null; level = 0;
}
/** Libère le micro si personne n'écoute (fermeture ou pause du mode mains libres). */
export function releaseMic() { if (!current && !state.wake) closeMic(); }
function rms() {
  if (!analyser) return 0;
  const buf = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(buf);
  let s = 0;
  for (const v of buf) s += v * v;
  return Math.sqrt(s / buf.length);
}

async function decode16k(blob) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close();
  return new Float32Array(decoded.getChannelData(0));
}

let current = null; // enregistrement en cours { rec, stop }

/**
 * Écoute une phrase : attend la voix (si waitForSpeech), puis s'arrête après `silenceMs` de silence.
 * Renvoie l'audio 16 kHz, ou null si rien n'a été dit.
 */
export async function listenUtterance({ waitForSpeech = false, silenceMs = 1300, maxMs = 30000, startTimeoutMs = 8000, threshold = 0.018, signal } = {}) {
  await openMic();
  const rec = new MediaRecorder(micStream);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(100);
  const t0 = Date.now();
  let heard = !waitForSpeech;
  let lastVoice = Date.now();
  let speechStart = null;
  let manualStop = false;
  const me = { stop: () => { manualStop = true; } };
  current = me;
  await new Promise((resolve) => {
    const tick = () => {
      const r = rms();
      level = Math.min(1, r * 12);
      const now = Date.now();
      if (r > threshold) { lastVoice = now; if (!heard) { heard = true; speechStart = now; } if (!speechStart) speechStart = now; }
      const done = manualStop || signal?.aborted
        || (heard && speechStart && now - lastVoice > silenceMs)
        || now - t0 > maxMs
        || (!heard && now - t0 > startTimeoutMs);
      if (done) resolve(); else setTimeout(tick, 50);
    };
    tick();
  });
  if (current === me) current = null; // une autre écoute a pu commencer entre-temps
  await new Promise((res) => { rec.onstop = res; rec.stop(); });
  level = 0;
  if (signal?.aborted) releaseMic();
  if (!heard || signal?.aborted || !chunks.length) return null;
  const audio = await decode16k(new Blob(chunks, { type: rec.mimeType }));
  return audio.length > 16000 * 0.4 ? audio : null;
}

/* Bouton micro classique : clic pour parler, fin automatique au silence (ou 2e clic). */
export async function startListening() {
  stopSpeaking();
  set({ error: null, status: 'recording' });
}
export function stopListening() { current?.stop(); }

export async function listenAndTranscribe(model) {
  stopSpeaking();
  set({ error: null, status: 'recording' });
  try {
    const audio = await listenUtterance({ waitForSpeech: true, silenceMs: 1400, startTimeoutMs: 10000 });
    if (!audio) { set({ status: 'idle' }); return ''; }
    set({ status: 'transcribing' });
    const text = await transcribe(audio, model);
    set({ status: 'idle' });
    return text;
  } catch (e) {
    set({ status: 'idle', error: String(e.message || e) });
    throw e;
  } finally {
    if (!state.wake) closeMic();
  }
}

/* ---------------- mot d'activation « Hey CLARA » ---------------- */
let wakeCtrl = null;
const WAKE_RE = /\b(h?[ée]y?|ok|dis|salut)?[\s,]*(c|k)l+[aeè]r+[aà]\b/i;

export function startWakeWord(model, onCommand) {
  if (wakeCtrl) return;
  wakeCtrl = new AbortController();
  const signal = wakeCtrl.signal;
  set({ wake: true });
  (async () => {
    while (!signal.aborted) {
      try {
        if (state.speaking || state.status !== 'idle') { await new Promise((r) => setTimeout(r, 400)); continue; }
        const audio = await listenUtterance({ waitForSpeech: true, silenceMs: 700, maxMs: 6000, startTimeoutMs: 60000, threshold: 0.025, signal });
        if (!audio || signal.aborted) continue;
        const heard = await transcribe(audio, model);
        if (!WAKE_RE.test(heard)) continue;
        // Une commande peut suivre directement : « Hey CLARA, quelle heure est-il ? »
        const rest = heard.replace(/^.*?(c|k)l+[aeè]r+[aà][\s,.!?]*/i, '').trim();
        beep();
        let command = rest.length > 3 ? rest : '';
        if (!command) {
          set({ status: 'recording' });
          const a2 = await listenUtterance({ waitForSpeech: true, silenceMs: 1300, startTimeoutMs: 6000, signal });
          set({ status: a2 ? 'transcribing' : 'idle' });
          command = a2 ? await transcribe(a2, model) : '';
          set({ status: 'idle' });
        }
        if (command) onCommand(command);
      } catch (e) {
        set({ error: String(e.message || e), status: 'idle' });
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  })();
}
export function stopWakeWord() {
  wakeCtrl?.abort();
  wakeCtrl = null;
  set({ wake: false });
  if (!current) closeMic();
}

function beep() {
  try {
    const c = new AudioContext();
    const o = c.createOscillator(); const g = c.createGain();
    o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g).connect(c.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.25);
    o.stop(c.currentTime + 0.26);
    setTimeout(() => c.close(), 400);
  } catch { /* ignoré */ }
}

/* ---------------- parole ---------------- */
export const listVoices = () => (window.speechSynthesis?.getVoices() || []).filter((v) => /^fr/i.test(v.lang));

const cleanForSpeech = (text) => text
  .replace(/```[\s\S]*?```/g, ' (voir le code à l’écran) ')
  .replace(/\[\[[\s\S]*?\]\]/g, '')
  .replace(/[*#`>_|]/g, '')
  .replace(/https?:\/\/\S+/g, 'lien')
  .trim();

let speakToken = 0;
let currentAudio = null;

/** Phrases telles qu'elles seront lues : mêmes indices que `onSentence`. */
export const spokenSentences = (text) => sentences(cleanForSpeech(text));

/** Lit un texte. Renvoie une promesse résolue à la fin de la lecture. `onSentence(i)` : phrase en cours (sous-titres) ; `id` : ce qui est lu (lecteur d'une réponse). */
export function speak(text, settings = {}, { onSentence, id = null } = {}) {
  stopSpeaking();
  const clean = spokenSentences(text);
  if (!clean.length) return Promise.resolve();
  const token = ++speakToken;
  let shown = -1;
  const at = (i) => { if (token === speakToken && i !== shown) { shown = i; onSentence?.(i); } };
  set({ speaking: true, paused: false, speakingId: id });
  const done = () => { if (token === speakToken) { set({ speaking: false, paused: false, speakingId: null }); level = 0; } };
  const p = settings.ttsEngine === 'chatterbox' && bridge.isDesktop
    ? speakChatterbox(clean, settings, token, at).catch((e) => { console.warn('Chatterbox :', e.message); return token === speakToken ? speakWindows(clean, settings, token, at) : null; })
    : settings.ttsEngine === 'piper' && settings.piperVoice && bridge.isDesktop
      ? speakPiper(clean, settings, token, at)
      : speakWindows(clean, settings, token, at);
  return p.catch(() => {}).finally(done);
}

/** Chatterbox (voix expressive locale) : morceaux plus courts, le suivant est synthétisé pendant la lecture. */
async function speakChatterbox(list, settings, token, at) {
  const c = settings.chatterbox || {};
  const opts = { ref: c.preset === 'custom' ? c.ref || null : null, preset: c.preset || 'upmc', exaggeration: c.exaggeration ?? 0.5, cfgWeight: c.cfgWeight ?? 0.5 };
  const parts = groupSentences(list, 260);
  let next = bridge.cb.speak(parts[0].text, opts);
  for (let i = 0; i < parts.length; i++) {
    const r = await next;
    if (token !== speakToken) return;
    if (i + 1 < parts.length) next = bridge.cb.speak(parts[i + 1].text, opts);
    if (!r.ok) throw new Error(r.error);
    await playWav(r.wav, token, (ratio) => at(sentenceAt(parts[i], ratio)), voiceVolume(settings));
  }
}

async function speakPiper(list, settings, token, at) {
  // Découpe en morceaux pour commencer à parler vite, et synthétise le suivant pendant la lecture.
  const parts = groupSentences(list, 220);
  const synth = (g) => bridge.tts.speak(g.text, settings.piperVoice, settings.voiceRate || 1);
  let next = synth(parts[0]);
  for (let i = 0; i < parts.length; i++) {
    const r = await next;
    if (token !== speakToken) return;
    if (i + 1 < parts.length) next = synth(parts[i + 1]);
    if (!r.ok) throw new Error(r.error);
    await playWav(r.wav, token, (ratio) => at(sentenceAt(parts[i], ratio)), voiceVolume(settings));
  }
}

function playWav(b64, token, onTime, volume = 1) {
  return new Promise((resolve) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const audio = new Audio(url);
    currentAudio = audio;
    const ctx = new AudioContext();
    const an = ctx.createAnalyser(); an.fftSize = 512;
    ctx.createMediaElementSource(audio).connect(an);
    const gain = ctx.createGain(); gain.gain.value = volume; // l'onde mesure le son avant le volume
    an.connect(gain).connect(ctx.destination);
    playAn = an;
    const buf = new Float32Array(an.fftSize);
    let raf;
    const meter = () => {
      an.getFloatTimeDomainData(buf);
      let s = 0; for (const v of buf) s += v * v;
      level = Math.min(1, Math.sqrt(s / buf.length) * 6);
      onTime(audio.duration ? audio.currentTime / audio.duration : 0);
      raf = requestAnimationFrame(meter);
    };
    const end = () => { cancelAnimationFrame(raf); if (playAn === an) playAn = null; ctx.close(); URL.revokeObjectURL(url); currentAudio = null; resolve(); };
    audio.onended = end; audio.onerror = end;
    if (token !== speakToken) { end(); return; }
    // En pause au passage d'un morceau à l'autre : le suivant attend « Reprendre ».
    audio.addEventListener('play', () => { cancelAnimationFrame(raf); meter(); });
    if (!state.paused) audio.play().catch(end);
  });
}

function speakWindows(parts, settings, token, at) {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve();
  const voices = synth.getVoices();
  const voice = voices.find((v) => v.name === settings.voiceName)
    || voices.find((v) => /fr-FR/i.test(v.lang) && /natural|online|denise|hortense|julie/i.test(v.name))
    || voices.find((v) => /^fr/i.test(v.lang));
  // Pas de niveau audio réel avec les voix Windows : animation simulée.
  let t = 0;
  const sim = setInterval(() => { t += 0.35; level = 0.35 + 0.3 * Math.abs(Math.sin(t)) * Math.random(); }, 60);
  return new Promise((resolve) => {
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p);
      u.onstart = () => at(i);
      if (voice) u.voice = voice;
      u.lang = voice?.lang || 'fr-FR';
      u.rate = Number(settings.voiceRate) || 1;
      u.volume = voiceVolume(settings);
      if (i === parts.length - 1) { u.onend = () => { clearInterval(sim); resolve(); }; u.onerror = u.onend; }
      synth.speak(u);
    });
    if (state.paused) synth.pause(); // repli depuis Chatterbox pendant une pause
    if (token !== speakToken) { clearInterval(sim); resolve(); }
  });
}

export function stopSpeaking() {
  speakToken++;
  window.speechSynthesis?.cancel();
  if (currentAudio) { currentAudio.pause(); currentAudio.onended?.(); }
  set({ speaking: false, paused: false, speakingId: null });
  level = 0;
}

/** Pause et reprise de la lecture en cours (voix Windows, Piper et Chatterbox). */
export function pauseSpeaking() {
  if (!state.speaking || state.paused) return;
  window.speechSynthesis?.pause();
  currentAudio?.pause();
  set({ paused: true });
}
export function resumeSpeaking() {
  if (!state.paused) return;
  window.speechSynthesis?.resume();
  set({ paused: false });
  currentAudio?.play().catch(() => stopSpeaking()); // reprise impossible : on arrête plutôt que de rester bloqué
}
