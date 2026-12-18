// Découpage du Markdown des réponses en blocs (sans React, testable) : code, tableaux, listes, titres, texte.
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l || '') && l.includes('|');

export function mdBlocks(text) {
  const out = [];
  String(text || '').split(/```/).forEach((b, i) => {
    if (i % 2) {
      const m = b.match(/^([a-zA-Z0-9+#.-]*)\n/);
      out.push({ t: 'code', lang: m?.[1] || '', text: (m ? b.slice(m[0].length) : b).replace(/\n$/, '') });
      return;
    }
    const lines = (i ? b.replace(/^\n/, '') : b).split('\n');
    for (let j = 0; j < lines.length; j++) {
      const l = lines[j];
      const eol = j < lines.length - 1; // la ligne se termine par un retour
      if (l.includes('|') && isSep(lines[j + 1]) && cells(l).length === cells(lines[j + 1]).length) {
        const head = cells(l); const right = cells(lines[j + 1]).map((c) => c.endsWith(':')); const rows = [];
        for (j += 2; j < lines.length && lines[j].includes('|'); j++) { const c = cells(lines[j]); rows.push(head.map((_, k) => c[k] ?? '')); }
        j--;
        out.push({ t: 'table', head, right, rows });
        continue;
      }
      let m;
      if ((m = l.match(/^#{1,4}\s(.*)/))) out.push({ t: 'h', text: m[1], eol });
      else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) out.push({ t: 'hr' });
      else if ((m = l.match(/^(\s*)([-*•]|\d{1,3}[.)])\s+(.*)/))) {
        const box = m[3].match(/^\[([ xX])\]\s+(.*)/);
        out.push({ t: 'li', depth: Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), mark: box ? (box[1] === ' ' ? '☐' : '☑') : /\d/.test(m[2]) ? m[2] : '•', text: box ? box[2] : m[3] });
      } else out.push({ t: 'p', text: l, eol });
    }
  });
  return out;
}
