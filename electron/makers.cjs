// v2.15 : documents produits (PowerPoint, livres audio, traductions), contrôle vocal du PC, recherche de fichiers par le sens.
// Tout passe par un dialogue choisi par l'utilisateur ; l'interface ne donne jamais de chemin d'écriture libre.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { insideRoots, realInside } = require('./agentic.cjs');

const safeName = (s, d = 'Document CLARA') => (String(s || d).replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90) || d);
const ps = (cmd, timeout = 15000) => new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout, windowsHide: true },
  (err, out, errOut) => res({ ok: !err, out: String(out || '').trim(), error: err ? String(errOut || err.message).trim().slice(0, 300) : null })));

/* ---------------- PowerPoint ---------------- */
/** deck : { title, subtitle, slides: [{ title, bullets: [], notes }] } → Buffer .pptx */
async function buildPptx(deck) {
  const PptxGenJS = require('pptxgenjs');
  const p = new PptxGenJS();
  p.layout = 'LAYOUT_WIDE';
  p.title = String(deck.title || 'Présentation');
  const ORANGE = 'FF7A00'; const DARK = '1A1F26'; const GREY = '5B6472';
  const cover = p.addSlide();
  cover.background = { color: 'FFFFFF' };
  cover.addShape('rect', { x: 0, y: 0, w: 0.25, h: 7.5, fill: { color: ORANGE } });
  cover.addText(String(deck.title || 'Présentation'), { x: 0.8, y: 2.4, w: 11.5, h: 1.4, fontSize: 40, bold: true, color: DARK, fontFace: 'Segoe UI' });
  if (deck.subtitle) cover.addText(String(deck.subtitle), { x: 0.8, y: 3.8, w: 11.5, h: 0.8, fontSize: 20, color: GREY, fontFace: 'Segoe UI' });
  for (const s of (deck.slides || []).slice(0, 60)) {
    const sl = p.addSlide();
    sl.addShape('rect', { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: ORANGE } });
    sl.addText(String(s.title || ''), { x: 0.6, y: 0.4, w: 12, h: 0.9, fontSize: 28, bold: true, color: DARK, fontFace: 'Segoe UI' });
    const bullets = (s.bullets || []).slice(0, 8).map((b) => ({ text: String(b), options: { bullet: { code: '25A0' }, breakLine: true } }));
    if (bullets.length) sl.addText(bullets, { x: 0.8, y: 1.5, w: 11.8, h: 5.4, fontSize: 20, color: DARK, fontFace: 'Segoe UI', valign: 'top', paraSpaceAfter: 10 });
    if (s.notes) sl.addNotes(String(s.notes));
  }
  return p.write({ outputType: 'nodebuffer' });
}

/* ---------------- Livres : EPUB → chapitres ---------------- */
const ENT = { eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', ucirc: 'û', ugrave: 'ù', icirc: 'î', iuml: 'ï', euml: 'ë', Eacute: 'É', Agrave: 'À', oelig: 'œ', hellip: '…', laquo: '«', raquo: '»', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', apos: '’' };
const stripHtml = (h) => String(h).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/(p|div|h[1-6]|li|br|tr)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, '’')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&([a-z]+);/gi, (m, n) => ENT[n] || m)
  .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n\s*\n+/g, '\n\n').trim();

async function epubChapters(buf) {
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(buf);
  const container = await zip.file('META-INF/container.xml')?.async('string');
  const opfPath = container?.match(/full-path="([^"]+)"/)?.[1];
  if (!opfPath) throw new Error('EPUB illisible (container.xml).');
  const opf = await zip.file(opfPath).async('string');
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const manifest = {};
  for (const m of opf.matchAll(/<item\b[^>]*>/g)) {
    const id = m[0].match(/\bid="([^"]+)"/)?.[1]; const href = m[0].match(/\bhref="([^"]+)"/)?.[1];
    if (id && href) manifest[id] = decodeURIComponent(href);
  }
  const title = stripHtml(opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/)?.[1] || '');
  const out = [];
  for (const m of opf.matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)) {
    const f = zip.file(base + manifest[m[1]]);
    if (!f) continue;
    const html = await f.async('string');
    const text = stripHtml(html.match(/<body[\s\S]*<\/body>/i)?.[0] || html);
    if (text.length < 80) continue;
    const h = stripHtml(html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i)?.[1] || html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    out.push({ title: (h || `Partie ${out.length + 1}`).slice(0, 100), text });
  }
  return { title, chapters: out };
}

/* ---------------- Word → Markdown (traduction en gardant la structure) ---------------- */
async function docxMarkdown(file) {
  const mammoth = require('mammoth');
  const { value } = await mammoth.convertToHtml({ path: file });
  return value
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n${'#'.repeat(Number(n))} ${stripHtml(t)}\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n- ${stripHtml(t)}`)
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, '**$2**').replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, r) => `\n| ${[...r.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => stripHtml(c[1]).replace(/\|/g, '/')).join(' | ')} |`)
    .replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '’')
    .replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------------- Contrôle du PC ---------------- */
const KEYS = { volume_plus: 175, volume_moins: 174, muet: 173, lecture_pause: 179, suivant: 176, precedent: 177 };
const procOk = (n) => /^[\w .-]{1,60}$/.test(String(n || ''));
const CONFIRM = {
  veille: 'Mettre le PC en veille ?',
  eteindre: 'Éteindre le PC dans 60 secondes ? (annulable : « annule l’extinction »)',
  redemarrer: 'Redémarrer le PC dans 60 secondes ? (annulable : « annule l’extinction »)',
  forcer_fermeture: 'Fermer de force « %s » ? Le travail non enregistré sera perdu.',
};

module.exports = function init({ ipcMain, dialog, app, shell, getKey, getWin, logError, extractDoc }) {
  const settings = () => getKey('settings') || {};
  const docs = () => app.getPath('documents');

  /* Enregistrement d'un fichier produit (texte ou base64), dialogue obligatoire. */
  ipcMain.handle('file:saveAs', async (_e, name, data, { ext = 'txt', label = 'Fichier', base64 = false } = {}) => {
    const e = String(ext).replace(/[^a-z0-9]/gi, '').slice(0, 6) || 'txt';
    const r = await dialog.showSaveDialog(getWin(), { defaultPath: path.join(docs(), `${safeName(name)}.${e}`), filters: [{ name: label, extensions: [e] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, base64 ? Buffer.from(String(data), 'base64') : String(data ?? ''), base64 ? undefined : 'utf8');
    return r.filePath;
  });

  /* Dossier de sortie (livre audio) : un jeton, jamais un chemin envoyé par l'interface. */
  const dirs = new Map();
  ipcMain.handle('out:pickDir', async (_e, sub) => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('music') });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = sub ? path.join(r.filePaths[0], safeName(sub, 'Livre audio')) : r.filePaths[0];
    fs.mkdirSync(dir, { recursive: true });
    const token = crypto.randomBytes(12).toString('hex');
    dirs.set(token, dir);
    return { token, dir };
  });
  ipcMain.handle('out:write', async (_e, token, name, base64) => {
    const dir = dirs.get(token);
    if (!dir) return { ok: false, error: 'Dossier inconnu.' };
    const f = path.join(dir, safeName(name, 'piste'));
    if (path.dirname(f) !== dir) return { ok: false, error: 'Nom invalide.' };
    await fs.promises.writeFile(f, Buffer.from(String(base64), 'base64'));
    return { ok: true, path: f };
  });
  ipcMain.handle('out:reveal', (_e, token) => { const d = dirs.get(token); if (d) shell.openPath(d); });

  ipcMain.handle('pptx:save', async (_e, deck) => {
    try {
      const buf = await buildPptx(deck || {});
      const r = await dialog.showSaveDialog(getWin(), { defaultPath: path.join(docs(), `${safeName(deck?.title, 'Présentation')}.pptx`), filters: [{ name: 'PowerPoint', extensions: ['pptx'] }] });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      fs.writeFileSync(r.filePath, buf);
      return { ok: true, path: r.filePath };
    } catch (e) { logError?.('pptx', e.message); return { ok: false, error: e.message }; }
  });

  /* Ouvre un livre (EPUB, PDF, TXT, DOCX) choisi par l'utilisateur. */
  ipcMain.handle('book:open', async () => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile'], filters: [{ name: 'Livres et documents', extensions: ['epub', 'pdf', 'txt', 'docx', 'md'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const f = r.filePaths[0]; const name = path.basename(f).replace(/\.[^.]+$/, '');
    try {
      if ((await fs.promises.stat(f)).size > 80 * 1024 * 1024) return { ok: false, error: 'Fichier trop volumineux (80 Mo maximum).' };
      if (/\.epub$/i.test(f)) { const b = await epubChapters(await fs.promises.readFile(f)); return { ok: true, name: b.title || name, chapters: b.chapters }; }
      const text = /\.(pdf|docx)$/i.test(f) ? await extractDoc(f) : await fs.promises.readFile(f, 'utf8');
      return { ok: true, name, text };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  /* Document à traduire : Word → Markdown (titres, listes, tableaux), PDF / texte → paragraphes. */
  ipcMain.handle('doc:markdown', async () => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile'], filters: [{ name: 'Documents', extensions: ['docx', 'pdf', 'txt', 'md'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const f = r.filePaths[0]; const name = path.basename(f).replace(/\.[^.]+$/, '');
    try {
      if (/\.docx$/i.test(f)) return { ok: true, name, md: await docxMarkdown(f) };
      if (/\.pdf$/i.test(f)) return { ok: true, name, md: (await extractDoc(f)).replace(/\r/g, '') };
      return { ok: true, name, md: await fs.promises.readFile(f, 'utf8') };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  /* Contrôle du PC. Les actions qui coupent le travail demandent une confirmation native (non contournable). */
  ipcMain.handle('pc:control', async (_e, action, arg) => {
    try {
      if (CONFIRM[action]) {
        if (action === 'forcer_fermeture' && !procOk(arg)) return { ok: false, error: 'Nom de programme invalide.' };
        const c = await dialog.showMessageBox(getWin(), { type: 'warning', buttons: ['Confirmer', 'Annuler'], defaultId: 1, cancelId: 1, title: 'CLARA', message: CONFIRM[action].replace('%s', arg || '') });
        if (c.response !== 0) return { ok: false, error: 'Annulé par l’utilisateur.' };
      }
      if (KEYS[action]) {
        const n = Math.max(1, Math.min(25, Number(arg) || (action.startsWith('volume') ? 5 : 1)));
        const r = await ps(`$w = New-Object -ComObject WScript.Shell; 1..${n} | ForEach-Object { $w.SendKeys([char]${KEYS[action]}) }`);
        return r.ok ? { ok: true, text: 'Fait.' } : { ok: false, error: r.error };
      }
      switch (action) {
        case 'luminosite': {
          const v = Math.max(5, Math.min(100, Math.round(Number(arg) || 50)));
          const r = await ps(`(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1 | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=1; Brightness=${v}}) | Out-Null`);
          return r.ok ? { ok: true, text: `Luminosité : ${v} %.` } : { ok: false, error: 'Réglage de luminosité non pris en charge par cet écran (écran externe ?).' };
        }
        case 'tout_reduire': await ps('(New-Object -ComObject Shell.Application).MinimizeAll()'); return { ok: true, text: 'Fenêtres réduites.' };
        case 'reduire':
        case 'fermer': {
          if (!procOk(arg)) return { ok: false, error: 'Indiquez le programme (ex. notepad, chrome).' };
          const n = String(arg).replace(/\.exe$/i, '');
          const cmd = action === 'fermer'
            ? `$p = Get-Process -Name '${n}' -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0; if (-not $p) { 'absent' } else { $p | ForEach-Object { [void]$_.CloseMainWindow() }; 'ok' }`
            : `Add-Type -Name W -Namespace C -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c);'; $p = Get-Process -Name '${n}' -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0; if (-not $p) { 'absent' } else { $p | ForEach-Object { [void][C.W]::ShowWindow($_.MainWindowHandle, 6) }; 'ok' }`;
          const r = await ps(cmd);
          if (r.out.includes('absent')) return { ok: false, error: `Aucune fenêtre ouverte pour « ${n} ».` };
          return r.ok ? { ok: true, text: action === 'fermer' ? `Demande de fermeture envoyée à ${n} (il proposera d’enregistrer si besoin).` : `${n} réduit.` } : { ok: false, error: r.error };
        }
        case 'forcer_fermeture': {
          const n = String(arg).replace(/\.exe$/i, '');
          if (/^(explorer|winlogon|csrss|lsass|svchost|system|electron|clara-genesis-local)$/i.test(n)) return { ok: false, error: 'Programme protégé.' };
          const r = await ps(`Stop-Process -Name '${n}' -Force -ErrorAction Stop`);
          return r.ok ? { ok: true, text: `${n} fermé.` } : { ok: false, error: r.error };
        }
        case 'verrouiller': spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { detached: true, windowsHide: true }).unref(); return { ok: true, text: 'Session verrouillée.' };
        case 'veille': setTimeout(() => spawn('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'], { detached: true, windowsHide: true }).unref(), 1500); return { ok: true, text: 'Mise en veille…' };
        case 'eteindre': await ps('shutdown.exe /s /t 60'); return { ok: true, text: 'Extinction dans 60 secondes.' };
        case 'redemarrer': await ps('shutdown.exe /r /t 60'); return { ok: true, text: 'Redémarrage dans 60 secondes.' };
        case 'annuler_extinction': await ps('shutdown.exe /a'); return { ok: true, text: 'Extinction annulée.' };
        default: return { ok: false, error: `Action inconnue : ${action}` };
      }
    } catch (e) { return { ok: false, error: e.message }; }
  });

  /* ---------------- Recherche de fichiers (dossiers autorisés, lecture seule) ---------------- */
  const roots = () => (settings().fileRoots || []).filter(Boolean);
  const EXT = /\.(txt|md|pdf|docx|xlsx|csv|json|html?|rtf|odt|log|ini|xml|jpg|jpeg|png|pptx|mp3|mp4|zip)$/i;
  const TEXT_EXT = /\.(txt|md|csv|json|html?|log|ini|xml)$/i;
  ipcMain.handle('fsearch:scan', async () => {
    const rs = roots();
    if (!rs.length) return { ok: false, error: 'Aucun dossier autorisé (Intégrations › Fichiers).' };
    const out = [];
    const walk = async (dir, depth) => {
      if (out.length >= 5000 || depth > 8) return;
      let items = [];
      try { items = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const d of items) {
        if (out.length >= 5000) return;
        if (d.name.startsWith('.') || /^(node_modules|\$RECYCLE\.BIN|System Volume Information|AppData)$/i.test(d.name)) continue;
        const p = path.join(dir, d.name);
        if (d.isDirectory()) await walk(p, depth + 1);
        else if (EXT.test(d.name)) {
          const st = await fs.promises.stat(p).catch(() => null);
          if (st) out.push({ path: p, name: d.name, dir: path.relative(rs.find((r) => insideRoots(p, [r])) || dir, dir), size: st.size, mtime: Math.round(st.mtimeMs) });
        }
      }
    };
    for (const r of rs) await walk(path.resolve(r), 0);
    return { ok: true, files: out, truncated: out.length >= 5000 };
  });
  ipcMain.handle('fsearch:excerpt', async (_e, p) => {
    if (!realInside(p, roots())) return { ok: false, error: 'Hors des dossiers autorisés.' };
    try {
      const st = await fs.promises.stat(p);
      if (/\.(pdf|docx|xlsx)$/i.test(p) && st.size < 30 * 1024 * 1024) return { ok: true, text: (await extractDoc(p)).slice(0, 1500) };
      if (TEXT_EXT.test(p) && st.size < 5 * 1024 * 1024) { const fh = await fs.promises.open(p, 'r'); const b = Buffer.alloc(4000); const { bytesRead } = await fh.read(b, 0, 4000, 0); await fh.close(); return { ok: true, text: b.slice(0, bytesRead).toString('utf8').slice(0, 1500) }; }
      return { ok: true, text: '' };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('fsearch:open', async (_e, p, reveal) => {
    if (!realInside(p, roots()) || !EXT.test(p)) return { ok: false, error: 'Hors des dossiers autorisés.' };
    if (reveal) shell.showItemInFolder(p); else { const err = await shell.openPath(p); if (err) return { ok: false, error: err }; }
    return { ok: true };
  });
};
module.exports.buildPptx = buildPptx;
module.exports.stripHtml = stripHtml;
