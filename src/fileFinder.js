// Recherche de fichiers par description : index des dossiers autorisés (nom + dossier + début du contenu) et recherche par mots.
import { bridge } from './bridge.js';
import { rankPassages } from './ai.js';
import { fileDocText, indexDiff, indexDocs } from './makers.js';

/** (Ré)indexe les dossiers autorisés. Ne relit que les fichiers nouveaux ou modifiés. Renvoie le nouvel index. */
export async function indexFiles(prev, onProgress, signal) {
  const r = await bridge.fsearch.scan();
  if (!r.ok) throw new Error(r.error);
  const { todo, keep } = indexDiff(prev, r.files);
  const fresh = [];
  for (let i = 0; i < todo.length; i += 16) {
    if (signal?.aborted) break;
    const batch = todo.slice(i, i + 16);
    const texts = [];
    for (const f of batch) { const x = await bridge.fsearch.excerpt(f.path); texts.push(fileDocText(f, x.ok ? x.text : '')); }
    batch.forEach((f, k) => fresh.push({ path: f.path, name: f.name, dir: f.dir, size: f.size, mtime: f.mtime, text: texts[k] }));
    onProgress?.(Math.min(todo.length, i + 16), todo.length);
  }
  return { index: [...keep, ...fresh], scanned: r.files.length, added: fresh.length, truncated: r.truncated };
}

/** Fichiers les plus proches de la demande. */
export function findFiles(query, index, k = 8) {
  if (!index?.length) return [];
  const byPath = new Map(index.map((d) => [d.path, d]));
  return rankPassages(indexDocs(index), query, { k }).map((x) => ({ ...byPath.get(x.docId), score: x.score }));
}
