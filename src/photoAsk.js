// Photo choisie par l'utilisateur → modèle de vision local → JSON. Partagé par l'inventaire, les plantes, les devoirs.
import { bridge } from './bridge.js';
import { askOnce, parseJson } from './ai.js';
import { shrinkImage } from './attachments.js';
import { visionModelName } from './ocr.js';

/** Ouvre le sélecteur de fichiers et renvoie une image réduite (base64 JPEG) ou null. */
export async function pickPhoto() {
  const [p] = await bridge.fs.pickFiles();
  if (!p) return null;
  const r = await bridge.fs.read(p);
  if (!r.ok || r.kind !== 'image') throw new Error('Choisissez une photo (jpg, png…).');
  return shrinkImage(r.image, r.mime);
}

/** Petite vignette (pour l'inventaire). */
export async function thumb(base64, size = 160) {
  const img = new Image(); img.src = `data:image/jpeg;base64,${base64}`; await img.decode();
  const k = Math.min(1, size / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7).split(',')[1];
}

export const hasVision = () => !!visionModelName();

/** Demande au modèle de vision ; renvoie l'objet JSON lu (ou null). */
export async function askVision(prompt, image, { json = true, temperature = 0.1 } = {}) {
  const m = visionModelName();
  if (!m) throw new Error('Aucun modèle ne voit les images. Lancez-en un dans Strata.');
  const out = await askOnce({ model: m, prompt, images: [image], json, temperature });
  return json ? parseJson(out) : out;
}
