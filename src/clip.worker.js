// Photos retrouvables par description : CLIP (images et texte dans le même espace), 100 % local via ONNX/WASM.
import { AutoProcessor, AutoTokenizer, CLIPVisionModelWithProjection, CLIPTextModelWithProjection, RawImage, env } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true; // téléchargé une seule fois (après accord), puis conservé sur le PC

let parts = null;
let current = null;

async function load(model, ortBase) {
  env.backends.onnx.wasm.wasmPaths = ortBase;
  env.backends.onnx.wasm.numThreads = 1;
  if (parts && current === model) return parts;
  current = model;
  const opts = { device: 'wasm', dtype: 'q8', progress_callback: (p) => self.postMessage({ type: 'progress', p }) };
  const [processor, tokenizer, vision, text] = await Promise.all([
    AutoProcessor.from_pretrained(model, opts),
    AutoTokenizer.from_pretrained(model, opts),
    CLIPVisionModelWithProjection.from_pretrained(model, opts),
    CLIPTextModelWithProjection.from_pretrained(model, opts),
  ]);
  parts = { processor, tokenizer, vision, text };
  return parts;
}

const unit = (data) => {
  let n = 0;
  for (const v of data) n += v * v;
  n = Math.sqrt(n) || 1;
  return Array.from(data, (v) => Math.round((v / n) * 10000) / 10000);
};

self.onmessage = async (e) => {
  const { type, id, model, ortBase, image, text } = e.data;
  try {
    const p = await load(model, ortBase);
    if (type === 'load') { self.postMessage({ type: 'ready' }); return; }
    if (type === 'image') {
      const img = await RawImage.fromURL(image);
      const { image_embeds } = await p.vision(await p.processor(img));
      self.postMessage({ type: 'result', id, vector: unit(image_embeds.data) });
    } else if (type === 'text') {
      const { text_embeds } = await p.text(p.tokenizer([text], { padding: true, truncation: true }));
      self.postMessage({ type: 'result', id, vector: unit(text_embeds.data) });
    }
  } catch (err) {
    if (type === 'load') parts = null;
    self.postMessage({ type: 'error', id, error: String(err?.message || err) });
  }
};
