// Éditeur de notes : mise en forme directe du Markdown, ligne par ligne. Logique pure (le texte de la note reste du Markdown).

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\[\[[^\]]+\]\]|\*[^*\s][^*]*\*)/g;
/** Morceaux d'une ligne : { t: texte brut, c: classe }. La réunion des `t` redonne toujours la ligne. */
export function inlineParts(text) {
  const out = [];
  for (const p of text.split(INLINE)) {
    if (!p) continue;
    const wrap = (n, c) => out.push({ t: p.slice(0, n), c: 'mk' }, { t: p.slice(n, -n), c }, { t: p.slice(-n), c: 'mk' });
    if (/^`[^`]+`$/.test(p)) wrap(1, 'code');
    else if (/^\*\*[^*]+\*\*$/.test(p)) wrap(2, 'b');
    else if (/^\[\[[^\]]+\]\]$/.test(p)) wrap(2, 'wikilink');
    else if (/^\*[^*\s][^*]*\*$/.test(p)) wrap(1, 'i');
    else out.push({ t: p, c: '' });
  }
  return out;
}

/** Toutes les lignes, avec leur classe. Les blocs de code (```) ne sont pas mis en forme. */
export function noteLines(text) {
  let code = false;
  return String(text ?? '').split('\n').map((raw) => {
    if (/^\s*```/.test(raw)) { code = !code; return { raw, cls: 'pre', parts: [{ t: raw, c: 'mk' }] }; }
    if (code) return { raw, cls: 'pre', parts: raw ? [{ t: raw, c: '' }] : [] };
    let m;
    if ((m = raw.match(/^(#{1,4} )(.*)$/))) return { raw, cls: 'h h' + (m[1].length - 1), parts: [{ t: m[1], c: 'mk' }, ...inlineParts(m[2])] };
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(raw)) return { raw, cls: 'hr', parts: [{ t: raw, c: 'mk' }] };
    if ((m = raw.match(/^(\s*)([-*] \[([ xX])\] )(.*)$/))) return { raw, cls: 'li' + (m[3] === ' ' ? '' : ' checked'), parts: [{ t: m[1], c: '' }, { t: m[2], c: 'box' }, ...inlineParts(m[4])].filter((p) => p.t) };
    if ((m = raw.match(/^(\s*)([-*•] )(.*)$/))) return { raw, cls: 'li', parts: [{ t: m[1], c: '' }, { t: m[2], c: 'dash' }, ...inlineParts(m[3])].filter((p) => p.t) };
    if ((m = raw.match(/^(\s*)(\d{1,3}[.)] )(.*)$/))) return { raw, cls: 'li', parts: [{ t: m[1], c: '' }, { t: m[2], c: 'num' }, ...inlineParts(m[3])].filter((p) => p.t) };
    if ((m = raw.match(/^(> ?)(.*)$/))) return { raw, cls: 'cite', parts: [{ t: m[1], c: 'mk' }, ...inlineParts(m[2])] };
    return { raw, cls: '', parts: inlineParts(raw) };
  });
}

const lineAt = (text, pos) => { const a = text.lastIndexOf('\n', pos - 1) + 1; const e = text.indexOf('\n', pos); return [a, e < 0 ? text.length : e]; };
const cut = (text, a, b, ins) => ({ text: text.slice(0, a) + ins + text.slice(b), pos: a + ins.length });

/** Entrée : la liste continue ; sur une puce vide, elle s'arrête. */
export function enterKey(text, a, b = a) {
  const [s] = lineAt(text, a);
  const before = text.slice(s, a);
  const m = before.match(/^(\s*)(?:([-*•] )(\[[ xX]\] )?|(\d{1,3})([.)] ))(.*)$/);
  if (!m || a !== b) return cut(text, a, b, '\n');
  if (!m[6].trim()) return cut(text, s, a, '');
  return cut(text, a, b, '\n' + m[1] + (m[4] ? Number(m[4]) + 1 + m[5] : m[2] + (m[3] ? '[ ] ' : '')));
}
/** Gras, italique : entoure la sélection, ou retire les marques si elles y sont déjà. */
export function wrapSel(text, a, b, mark) {
  const n = mark.length; const sel = text.slice(a, b);
  if (text.slice(a - n, a) === mark && text.slice(b, b + n) === mark) return { text: text.slice(0, a - n) + sel + text.slice(b + n), a: a - n, b: b - n };
  return { text: text.slice(0, a) + mark + sel + mark + text.slice(b), a: a + n, b: b + n };
}
const PREFIX = /^(\s*)(#{1,4} |[-*•] \[[ xX]\] |[-*•] |\d{1,3}[.)] |> )?/;
/** Titre, liste, case, citation : posé sur chaque ligne de la sélection, ou retiré si toutes l'ont déjà. */
export function setPrefix(text, a, b, mark) {
  const [s] = lineAt(text, a); const [, e] = lineAt(text, b);
  const lines = text.slice(s, e).split('\n');
  const all = lines.every((l) => (l.match(PREFIX)[2] || '') === mark);
  const next = lines.map((l) => l.replace(PREFIX, (_, sp) => sp + (all ? '' : mark))).join('\n');
  const d = next.length - (e - s);
  return { text: text.slice(0, s) + next + text.slice(e), pos: Math.max(s, b + d) };
}
export const toggleBox = (text, line) => text.split('\n').map((l, i) => (i !== line ? l : l.replace(/^(\s*[-*] \[)([ xX])(\])/, (_, x, v, y) => x + (v === ' ' ? 'x' : ' ') + y))).join('\n');

/** Extrait lisible pour la liste des notes. */
export const plainNote = (s, n = 90) => String(s || '').replace(/^\s*```.*$/gm, '').replace(/^\s*(#{1,4}|>|[-*] \[[ xX]\]|[-*•])\s+/gm, '').replace(/\*+|`|\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

const KINDS = ['work', 'leisure', 'family', 'admin', 'health'];
/** Couleur stable d'une étiquette (mêmes teintes que l'agenda, déjà validées pour le daltonisme). Toujours affichée avec son nom. */
export const tagKind = (tag) => { if (!tag) return 'other'; let h = 0; for (const c of tag.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0; return KINDS[h % KINDS.length]; };
