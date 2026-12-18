// Conversion Markdown → HTML (export PDF) et → Word (.docx). Sans dépendance à Electron (testable).
const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function mdToHtml(md) {
  const inline = (s) => escHtml(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|\W)\*([^*]+)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const blocks = md.replace(/\r/g, '').split(/```/);
  blocks.forEach((b, bi) => {
    if (bi % 2 === 1) { closeList(); out.push(`<pre>${escHtml(b.replace(/^[a-z0-9+#-]*\n/i, ''))}</pre>`); return; }
    const lines = b.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
        closeList();
        const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
        const rows = [`<tr>${cells(l).map((c) => `<th>${c}</th>`).join('')}</tr>`];
        i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(`<tr>${cells(lines[i]).map((c) => `<td>${c}</td>`).join('')}</tr>`); i++; }
        i--;
        out.push(`<table>${rows.join('')}</table>`);
        continue;
      }
      const h = l.match(/^(#{1,4})\s+(.*)/);
      const ul = l.match(/^\s*[-*•]\s+(\[[ xX]\]\s+)?(.*)/);
      const ol = l.match(/^\s*\d+[.)]\s+(.*)/);
      if (h) { closeList(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); }
      else if (ul) { if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${ul[1] ? (/x/i.test(ul[1]) ? '☑ ' : '☐ ') : ''}${inline(ul[2])}</li>`); }
      else if (ol) { if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(ol[1])}</li>`); }
      else if (!l.trim()) closeList();
      else { closeList(); out.push(`<p>${inline(l)}</p>`); }
    }
  });
  closeList();
  return out.join('\n');
}

async function mdToDocx(title, md) {
  const d = require('docx');
  const runs = (s) => s.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((p) => (p.startsWith('**') ? new d.TextRun({ text: p.slice(2, -2), bold: true }) : new d.TextRun(p.replace(/`/g, ''))));
  const children = [new d.Paragraph({ text: title, heading: d.HeadingLevel.TITLE })];
  let inCode = false;
  for (const l of md.replace(/\r/g, '').split('\n')) {
    if (l.trim().startsWith('```')) { inCode = !inCode; continue; }
    if (inCode) { children.push(new d.Paragraph({ children: [new d.TextRun({ text: l, font: 'Consolas', size: 19 })] })); continue; }
    const h = l.match(/^(#{1,4})\s+(.*)/);
    const ul = l.match(/^\s*[-*•]\s+(\[[ xX]\]\s+)?(.*)/);
    const ol = l.match(/^\s*\d+[.)]\s+(.*)/);
    if (h) children.push(new d.Paragraph({ children: runs(h[2]), heading: [d.HeadingLevel.HEADING_1, d.HeadingLevel.HEADING_2, d.HeadingLevel.HEADING_3, d.HeadingLevel.HEADING_4][h[1].length - 1] }));
    else if (ul) children.push(new d.Paragraph({ children: runs((ul[1] ? (/x/i.test(ul[1]) ? '☑ ' : '☐ ') : '') + ul[2]), bullet: { level: 0 } }));
    else if (ol) children.push(new d.Paragraph({ children: runs(ol[1]), numbering: { reference: 'num', level: 0 } }));
    else if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue;
    else children.push(new d.Paragraph({ children: runs(l.replace(/^\s*\||\|\s*$/g, '').replace(/\s*\|\s*/g, '   ')) }));
  }
  const doc = new d.Document({
    creator: 'C.L.A.R.A Genesis', title,
    numbering: { config: [{ reference: 'num', levels: [{ level: 0, format: d.LevelFormat.DECIMAL, text: '%1.', alignment: d.AlignmentType.START }] }] },
    sections: [{ children }],
  });
  return d.Packer.toBuffer(doc);
}


module.exports = { escHtml, mdToHtml, mdToDocx };
