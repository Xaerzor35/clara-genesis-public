// Mode réunion / mémo vocal : enregistrement par segments de 30 s, transcrits au fur et à mesure
// par Whisper (local, voice.worker.js). Rien ne quitte le PC.
import { transcribe } from './voice.js';

export const SEGMENT_MS = 30000;

let recorders = 0;
/** Un enregistrement (réunion, journal, mémoires) est-il en cours dans cette fenêtre ? */
export const isRecording = () => recorders > 0;

async function toMono16k(arrayBuffer) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    return new Float32Array(decoded.getChannelData(0));
  } finally { ctx.close(); }
}

/** Découpe un signal 16 kHz en morceaux de `seconds` secondes (pour transcrire un long fichier). */
export function splitAudio(audio, seconds = 30, rate = 16000) {
  const n = seconds * rate;
  const out = [];
  for (let i = 0; i < audio.length; i += n) out.push(audio.slice(i, Math.min(audio.length, i + n)));
  return out.filter((a) => a.length > rate * 0.5);
}

/** Durée lisible : 75 → « 1 min 15 s ». */
export const fmtDuration = (s) => {
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = Math.round(s % 60);
  return h ? `${h} h ${String(m).padStart(2, '0')}` : m ? `${m} min ${String(r).padStart(2, '0')} s` : `${r} s`;
};

/**
 * Enregistreur de réunion. onSegment(texte, index) est appelé à chaque segment transcrit ;
 * onLevel(niveau 0–1) pour l'indicateur. Les segments sont transcrits l'un après l'autre (file d'attente).
 */
export function createRecorder({ model, onSegment, onLevel, onError, language, segmentMs = SEGMENT_MS, getStream }) {
  let stream = null; let ctx = null; let analyser = null; let rec = null; let timer = null; let raf = null;
  let index = 0; let stopped = false; let counted = false;
  let queue = Promise.resolve();
  const startedAt = Date.now();

  const meter = () => {
    if (!analyser) return;
    const buf = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buf);
    let s = 0; for (const v of buf) s += v * v;
    onLevel?.(Math.min(1, Math.sqrt(s / buf.length) * 10));
    raf = requestAnimationFrame(meter);
  };

  const segment = () => new Promise((resolve) => {
    const chunks = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const i = index++;
      const blob = new Blob(chunks, { type: rec.mimeType });
      queue = queue.then(async () => {
        try {
          const audio = await toMono16k(await blob.arrayBuffer());
          if (audio.length < 16000 * 0.5) return;
          const text = await transcribe(audio, model, language);
          if (text && !/^\[?(musique|silence|bruit)/i.test(text)) onSegment?.(text, i);
        } catch (err) { onError?.(err); }
      });
      resolve();
    };
    rec.start(1000);
    timer = setTimeout(() => rec.state !== 'inactive' && rec.stop(), segmentMs);
  });

  async function loop() {
    while (!stopped) await segment();
  }

  return {
    async start() {
      stream = getStream ? await getStream() : await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      ctx = new AudioContext();
      analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      recorders++; counted = true;
      meter();
      loop();
    },
    /** Arrête l'enregistrement et attend la fin des transcriptions. Renvoie la durée en secondes. */
    async stop() {
      stopped = true;
      if (counted) { recorders--; counted = false; }
      clearTimeout(timer);
      if (rec && rec.state !== 'inactive') await new Promise((r) => { const prev = rec.onstop; rec.onstop = (e) => { prev?.(e); r(); }; rec.stop(); });
      cancelAnimationFrame(raf); onLevel?.(0);
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      await queue;
      return Math.round((Date.now() - startedAt) / 1000);
    },
  };
}

/** Transcrit un fichier audio (déjà lu en ArrayBuffer), morceau par morceau. */
export async function transcribeFile(arrayBuffer, model, onProgress) {
  const audio = await toMono16k(arrayBuffer);
  const parts = splitAudio(audio, 30);
  const texts = [];
  for (let i = 0; i < parts.length; i++) {
    onProgress?.(i, parts.length);
    const t = await transcribe(parts[i], model);
    if (t) texts.push(t);
  }
  onProgress?.(parts.length, parts.length);
  return { text: texts.join(' '), seconds: Math.round(audio.length / 16000) };
}

/** Consigne de compte rendu (réponse JSON). */
export const minutesPrompt = (title, transcript, today) => `Date : ${today}. Réunion ou mémo vocal : « ${title} ».\n\nTranscription automatique (peut contenir des erreurs) :\n"""\n${transcript.slice(0, 24000)}\n"""\n\n`
  + 'Rédige le compte rendu en français. Réponds uniquement en JSON : '
  + '{"resume": "5 lignes maximum", "decisions": ["…"], "actions": [{"titre": "action concrète", "qui": "personne si citée, sinon vide", "echeance": "AAAA-MM-JJ si une date est citée, sinon vide"}], "questions": ["points restés en suspens"]}';

/** Langues proposées pour la réunion et la traduction (nom Whisper → libellé). */
export const MEETING_LANGS = { french: 'Français', english: 'Anglais', spanish: 'Espagnol', german: 'Allemand', italian: 'Italien', portuguese: 'Portugais', arabic: 'Arabe' };
export const translatePrompt = (text, to) => `Traduis fidèlement en ${MEETING_LANGS[to] || to} ce passage transcrit d'une conversation (il peut contenir des erreurs de transcription). Réponds uniquement par la traduction, sans commentaire.

${text}`;
