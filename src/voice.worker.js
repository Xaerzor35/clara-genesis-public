// Reconnaissance vocale 100 % locale (Whisper via ONNX/WASM), exécutée hors du fil de l'interface.
import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true; // le modèle est téléchargé une seule fois puis conservé sur le PC

let asr = null;
let current = null;

async function load(model, ortBase) {
  env.backends.onnx.wasm.wasmPaths = ortBase;
  env.backends.onnx.wasm.numThreads = 1;
  if (asr && current === model) return asr;
  current = model;
  asr = await pipeline('automatic-speech-recognition', model, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (p) => self.postMessage({ type: 'progress', p }),
  });
  return asr;
}

self.onmessage = async (e) => {
  const { type, id, model, ortBase, audio, language } = e.data;
  try {
    const run = await load(model, ortBase);
    if (type === 'load') { self.postMessage({ type: 'ready' }); return; }
    self.postMessage({ type: 'ready' });
    const out = await run(audio, { language: language === undefined ? 'french' : language, task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
    self.postMessage({ type: 'result', id, text: (out.text || '').trim() });
  } catch (err) {
    asr = null;
    self.postMessage({ type: 'error', id, error: String(err?.message || err) });
  }
};
