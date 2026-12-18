// Lecture à voix haute : découpage en passages (paragraphes regroupés), et position de reprise par document.

/** Passages d'environ `max` caractères, coupés sur les paragraphes puis les phrases (Markdown simplifié). */
export function readingParts(text, max = 420) {
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`>|]/g, '');
  const out = [];
  for (const para of clean.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    const sentences = para.match(/[^.!?…]+[.!?…]+["»”)]*\s*|[^.!?…]+$/g) || [para];
    let cur = '';
    for (const s of sentences) {
      if (cur && (cur + s).length > max) { out.push(cur.trim()); cur = ''; }
      cur += s;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}

/** Recolle les passages indexés (qui se chevauchent d'environ 150 caractères) sans répéter le chevauchement. */
export function joinChunks(chunks = []) {
  let out = '';
  for (const c of chunks) {
    if (!out) { out = c; continue; }
    let k = Math.min(300, out.length, c.length);
    while (k > 20 && !out.endsWith(c.slice(0, k))) k--;
    out += (k > 20 ? c.slice(k) : '\n\n' + c);
  }
  return out;
}

const KEY = 'clara.readPos';
/** Position de reprise (index du passage) d'un document. */
export function getReadPos(id) {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}')[id] || 0; } catch { return 0; }
}
export function setReadPos(id, i) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (i) all[id] = i; else delete all[id];
    const keys = Object.keys(all);
    if (keys.length > 200) delete all[keys[0]];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* stockage indisponible */ }
}
