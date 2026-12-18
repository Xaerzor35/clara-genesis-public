// Lecture des documents scannés : les pages PDF sont rendues en images puis transcrites
// par le modèle qui voit les images (Strata). Aucun moteur OCR à télécharger.
import { bridge } from './bridge.js';
import { askOnce } from './ai.js';

let visionModel = '';
/** Défini par l'application selon les modèles disponibles (capacité « vision »). */
export const setOcrModel = (m) => { visionModel = m || ''; };
export const ocrAvailable = () => !!visionModel;
export const visionModelName = () => visionModel;

const OCR_PROMPT = 'Transcris fidèlement et intégralement tout le texte visible sur cette page (titres, tableaux, montants, dates), '
  + 'en respectant l’ordre de lecture. Réponds uniquement avec le texte transcrit, sans commentaire.';

/** Transcrit une image (base64) en texte. */
export async function ocrImage(base64) {
  if (!visionModel) throw new Error('Aucun modèle ne voit les images pour l’instant : lancez-en un dans Strata pour lire un document scanné.');
  return askOnce({ model: visionModel, prompt: OCR_PROMPT, images: [base64], temperature: 0.1 });
}

/** Rend les pages d'un PDF (octets base64) en images JPEG, puis les transcrit une à une. */
export async function ocrPdf(pdfBase64, { maxPages = 8, onProgress } = {}) {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const bytes = Uint8Array.from(atob(pdfBase64), (c) => c.charCodeAt(0));
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const n = Math.min(pdf.numPages, maxPages);
  const out = [];
  for (let i = 1; i <= n; i++) {
    onProgress?.(i, n);
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 1.7 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(2000, vp.width); canvas.height = Math.round(vp.height * (canvas.width / vp.width));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: 1.7 * (canvas.width / vp.width) }) }).promise;
    const img = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
    out.push(`--- Page ${i}/${pdf.numPages} ---\n${(await ocrImage(img)).trim()}`);
  }
  if (pdf.numPages > n) out.push(`(${pdf.numPages - n} page(s) suivante(s) non lues)`);
  return out.join('\n\n');
}

/** Lit un fichier en texte ; bascule sur la lecture par vision pour les PDF scannés. */
export async function readTextSmart(path, onProgress) {
  const r = await bridge.fs.read(path);
  if (r.ok && r.kind === 'text') return { name: r.name, text: r.text };
  if (r.ok && r.kind === 'image') return { name: r.name, text: await ocrImage(r.image), ocr: true };
  if (!r.ok && /scann/i.test(r.error) && /\.pdf$/i.test(path)) {
    const b = await bridge.fs.readBinary(path);
    if (!b.ok) throw new Error(b.error);
    return { name: path.split(/[\\/]/).pop(), text: await ocrPdf(b.data, { onProgress }), ocr: true };
  }
  throw new Error(r.error || 'Lecture impossible');
}
