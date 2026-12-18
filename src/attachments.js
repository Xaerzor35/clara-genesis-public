// Pièces jointes : lecture d'un fichier (texte, PDF, image réduite) pour la Discussion et les autres modules.
import { bridge } from './bridge.js';

/** Réduit une image (max 1280 px, JPEG) pour limiter la taille envoyée au modèle et stockée. */
export async function shrinkImage(base64, mime = 'image/png') {
  const img = new Image();
  img.src = `data:${mime};base64,${base64}`;
  await img.decode();
  const k = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

export async function loadAttachment(path) {
  const r = await bridge.fs.read(path);
  if (!r.ok && /scann/i.test(r.error) && /\.pdf$/i.test(path)) {
    // PDF scanné : lecture des pages par le modèle de vision local
    const { readTextSmart } = await import('./ocr.js');
    const t = await readTextSmart(path);
    return { name: t.name + ' (lu par vision)', text: t.text };
  }
  if (!r.ok) throw new Error(`${path.split(/[\\/]/).pop()} : ${r.error}`);
  if (r.kind === 'image') return { name: r.name, image: await shrinkImage(r.image, r.mime) };
  return { name: r.name, text: r.text };
}
