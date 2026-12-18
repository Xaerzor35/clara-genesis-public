// v2.16 : historique du presse-papiers, espaces de travail (programmes + fenêtres), analyse et rangement des photos.
// L'interface ne fournit jamais de programme à lancer : les espaces viennent d'une capture faite ici, et restent ici.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { dhash, sharpness, readExif } = require('./photomath.cjs');

/* ---------------- Presse-papiers : ce qu'il ne faut jamais garder ---------------- */
const luhn = (d) => { let s = 0; for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; };
/** Mot de passe, jeton, clé, code à usage unique, carte bancaire ou IBAN ? Dans le doute, on ne garde pas. */
function looksSecret(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(t)) return true;
  if (/\b(sk-|sk_live_|pk_live_|rk_live_|ghp_|gho_|github_pat_|glpat-|xox[abprs]-|hf_|AKIA|ASIA|AIza|ya29\.)[A-Za-z0-9_-]{8,}/.test(t)) return true;
  if (/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./.test(t)) return true; // JWT
  if (/\b[A-Za-z0-9_-]{23,30}\.[A-Za-z0-9_-]{6,7}\.[A-Za-z0-9_-]{25,}/.test(t)) return true; // jeton de bot Discord
  if (/\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/.test(t)) return true; // jeton Telegram
  if (/(mot de passe|password|passwd|pwd|mdp|secret|api[ _-]?key|token|jeton|code pin)\s*[:=]\s*\S+/i.test(t)) return true;
  if (/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,4})?\b/.test(t)) return true; // IBAN
  for (const m of t.matchAll(/(?:\d[ -]?){13,19}/g)) { const d = m[0].replace(/\D/g, ''); if (d.length >= 13 && d.length <= 19 && luhn(d)) return true; }
  if (/^\d{4,8}$/.test(t) || /^\d{3}[ -]\d{3}$/.test(t)) return true; // code reçu par SMS
  if (!/\s/.test(t) && t.length >= 8 && t.length <= 200) {
    if (/^(https?:\/\/|www\.|mailto:)/i.test(t) || /^[A-Za-z]:\\|^\\\\|^\.{0,2}\//.test(t) || /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(t)) return false;
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(t)).length;
    if (classes >= 3 && /\d/.test(t)) return true;
    if (t.length >= 24 && /\d/.test(t) && /[a-z]/i.test(t) && /^[A-Za-z0-9+/=_-]+$/.test(t) && !/^[A-Za-zà-ÿ]+(-[A-Za-zà-ÿ]+)+(-\d+)?$/.test(t)) return true;
  }
  return false;
}
const DAY = 86400000;
/** Nouvelle liste : doublon remonté, 200 entrées au plus, 7 jours (les épingles restent). */
function addClip(list = [], text, now = Date.now(), max = 200, keepDays = 7) {
  const t = String(text || '').slice(0, 20000);
  const fresh = list.filter((c) => c.pin || now - c.at < keepDays * DAY);
  if (!t.trim() || looksSecret(t)) return fresh;
  const same = fresh.find((c) => c.text === t);
  const rest = fresh.filter((c) => c !== same);
  const out = [{ id: same?.id || crypto.randomBytes(5).toString('hex'), text: t, at: now, ...(same?.pin ? { pin: true } : {}) }, ...rest];
  let free = 0;
  return out.filter((c) => c.pin || ++free <= max);
}
/* Formats posés par les gestionnaires de mots de passe pour demander à ne pas être enregistrés. */
const IGNORE_FORMATS = ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore', 'CanIncludeInClipboardHistory'];

/* ---------------- Espaces de travail ---------------- */
const WIN32 = `
$OutputEncoding = [Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class CW {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int ht, bool p);
}
'@
[void][CW]::SetProcessDPIAware()
`;
const CAPTURE = WIN32 + `
$out = @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -and $_.MainWindowTitle } | ForEach-Object {
  $r = New-Object CW+R; [void][CW]::GetWindowRect($_.MainWindowHandle, [ref]$r)
  [pscustomobject]@{ exe = $_.Path; title = $_.MainWindowTitle; x = $r.L; y = $r.T; w = $r.Ri - $r.L; h = $r.B - $r.T; min = [CW]::IsIconic($_.MainWindowHandle); max = [CW]::IsZoomed($_.MainWindowHandle) }
})
ConvertTo-Json -InputObject $out -Compress`;
// Les chemins arrivent par une variable d'environnement (JSON), jamais dans le texte de la commande.
const PLACE = WIN32 + `
function Set-Place($h, $a) {
  if ($a.min) { [void][CW]::ShowWindow($h, 6); return }
  [void][CW]::ShowWindow($h, 9); [void][CW]::MoveWindow($h, $a.x, $a.y, $a.w, $a.h, $true)
  if ($a.max) { [void][CW]::ShowWindow($h, 3) }
}
function Find-Win($a) { Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -eq $a.exe } | Select-Object -First 1 }
$apps = ConvertFrom-Json $env:CLARA_WS; $left = @($apps); $end = (Get-Date).AddSeconds(25); $n = 0; $late = @()
while ($left.Count -gt 0 -and (Get-Date) -lt $end) {
  $next = @()
  foreach ($a in $left) {
    $p = Find-Win $a
    if (-not $p) { $next += $a; continue }
    Set-Place $p.MainWindowHandle $a; if ($a.started) { $late += $a }; $n++
  }
  $left = $next; if ($left.Count -gt 0) { Start-Sleep -Milliseconds 700 }
}
# Un programme qui vient de s'ouvrir remet souvent sa propre position : on replace une seconde fois.
if ($late.Count -gt 0) { Start-Sleep -Milliseconds 1800; foreach ($a in $late) { $p = Find-Win $a; if ($p) { Set-Place $p.MainWindowHandle $a } } }
$n`;
const SKIP_EXE = /(ApplicationFrameHost|TextInputHost|SystemSettings|ShellExperienceHost|SearchHost|StartMenuExperienceHost|LockApp|explorer|electron|CLARA-Genesis-Local|consent|powershell|pwsh|cmd|WindowsTerminal|conhost)\.exe$/i;
/** Garde les vrais programmes (.exe classiques), un par exécutable, avec une position raisonnable. */
function cleanApps(list = []) {
  const seen = new Set(); const out = [];
  for (const a of Array.isArray(list) ? list : [list]) {
    const exe = String(a?.exe || '');
    if (!/^[A-Za-z]:\\.+\.exe$/i.test(exe) || SKIP_EXE.test(exe) || seen.has(exe.toLowerCase())) continue;
    seen.add(exe.toLowerCase());
    const n = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.round(Math.max(lo, Math.min(hi, Number(v)))) : d);
    const min = !!a.min; // une fenêtre réduite a des coordonnées fictives (-32000)
    out.push({ exe, name: path.win32.basename(exe, path.win32.extname(exe)), x: min ? 80 : n(a.x, -8000, 16000, 80), y: min ? 80 : n(a.y, -8000, 16000, 80), w: min ? 1100 : n(a.w, 200, 8000, 1100), h: min ? 750 : n(a.h, 120, 8000, 750), min, max: !!a.max });
  }
  return out.slice(0, 15);
}
const cleanUrls = (v) => (Array.isArray(v) ? v : String(v || '').split(/\s+/)).map((u) => { try { const x = new URL(/^https?:/i.test(u) ? u : 'https://' + u); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.href : null; } catch { return null; } }).filter(Boolean).slice(0, 10);

const ps = (cmd, env, timeout = 40000) => new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')],
  { timeout, windowsHide: true, maxBuffer: 4e6, env: { ...process.env, ...env } }, (err, out, e2) => res({ ok: !err, out: String(out || '').trim(), error: err ? String(e2 || err.message).slice(0, 300) : null })));

const PHOTO_RE = /\.(jpe?g|png|webp|bmp|gif)$/i;
const safeDir = (s) => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 80);

module.exports = function desk({ ipcMain, clipboard, nativeImage, dialog, shell, getKey, setKey, getWin, logError }) {
  /* Presse-papiers : éteint par défaut (réglage clipHistory). */
  let last = null;
  const on = () => getKey('settings')?.clipHistory === true;
  const flagged = () => IGNORE_FORMATS.some((f) => {
    try {
      if (!clipboard.has(f)) return false;
      if (f !== 'CanIncludeInClipboardHistory') return true;
      const b = clipboard.readBuffer(f); // 0 = « ne pas garder »
      return !b.length || b[0] === 0;
    } catch { return false; }
  });
  const timer = setInterval(() => {
    try {
      if (!on()) { last = null; return; }
      const text = clipboard.readText();
      if (last === null) { last = text; return; } // au démarrage : ce qui est déjà copié n'est pas repris
      if (!text || text === last) return;
      last = text;
      if (flagged()) return;
      const cur = getKey('clipItems') || [];
      const next = addClip(cur, text);
      if (next[0] !== cur[0] || next.length !== cur.length) { setKey('clipItems', next); getWin()?.webContents.send('clips:changed'); }
    } catch (e) { logError('presse-papiers', e.message); }
  }, 1200);
  timer.unref?.();
  const clips = () => getKey('clipItems') || [];
  ipcMain.handle('clips:list', () => clips());
  ipcMain.handle('clips:copy', (_e, id) => { const c = clips().find((x) => x.id === id); if (!c) return false; last = c.text; clipboard.writeText(c.text); return true; });
  ipcMain.handle('clips:pin', (_e, id) => { setKey('clipItems', clips().map((c) => (c.id === id ? { ...c, pin: !c.pin } : c))); return clips(); });
  ipcMain.handle('clips:remove', (_e, id) => { setKey('clipItems', clips().filter((c) => c.id !== id)); return clips(); });
  ipcMain.handle('clips:clear', (_e, all) => { setKey('clipItems', all ? [] : clips().filter((c) => c.pin)); return clips(); });

  /* Espaces de travail : gardés par le processus principal (clé protégée « workspaces »). */
  const spaces = () => getKey('workspaces') || [];
  const pub = () => spaces().map((w) => ({ ...w, apps: w.apps.map((a) => ({ name: a.name, exe: a.exe, max: a.max, min: a.min })) }));
  ipcMain.handle('ws:list', () => pub());
  ipcMain.handle('ws:capture', async (_e, name, id) => {
    const r = await ps(CAPTURE);
    if (!r.ok) return { ok: false, error: r.error };
    let apps = [];
    try { apps = cleanApps(JSON.parse(r.out || '[]')); } catch { return { ok: false, error: 'Fenêtres illisibles.' }; }
    if (!apps.length) return { ok: false, error: 'Aucune fenêtre de programme ouverte. Ouvrez et placez vos programmes, puis recommencez.' };
    const cur = spaces().find((w) => w.id === id);
    const w = cur ? { ...cur, apps } : { id: crypto.randomBytes(5).toString('hex'), name: String(name || 'Espace').trim().slice(0, 40) || 'Espace', apps, urls: [], volume: null };
    setKey('workspaces', cur ? spaces().map((x) => (x.id === id ? w : x)) : [...spaces(), w].slice(0, 20));
    return { ok: true, spaces: pub() };
  });
  ipcMain.handle('ws:update', (_e, id, patch = {}) => {
    setKey('workspaces', spaces().map((w) => (w.id !== id ? w : {
      ...w,
      ...(typeof patch.name === 'string' && patch.name.trim() ? { name: patch.name.trim().slice(0, 40) } : {}),
      ...('urls' in patch ? { urls: cleanUrls(patch.urls) } : {}),
      ...('volume' in patch ? { volume: patch.volume === null || patch.volume === '' ? null : Math.max(0, Math.min(100, Math.round(Number(patch.volume) || 0))) } : {}),
      ...(patch.removeApp ? { apps: w.apps.filter((a) => a.exe !== patch.removeApp) } : {}),
    })));
    return pub();
  });
  ipcMain.handle('ws:remove', (_e, id) => { setKey('workspaces', spaces().filter((w) => w.id !== id)); return pub(); });
  ipcMain.handle('ws:open', async (_e, id) => {
    const w = spaces().find((x) => x.id === id);
    if (!w) return { ok: false, error: 'Espace introuvable.' };
    const apps = cleanApps(w.apps); const missing = []; const started = new Set();
    const run = await ps('@(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path } | ForEach-Object { $_.Path }) -join "|"');
    const running = new Set(run.out.toLowerCase().split('|'));
    for (const a of apps) {
      if (running.has(a.exe.toLowerCase())) continue;
      if (!fs.existsSync(a.exe)) { missing.push(a.name); continue; }
      try { const p = spawn(a.exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(a.exe) }); p.on('error', (e) => logError('espace de travail', `${a.name} : ${e.message}`)); p.unref(); started.add(a.exe); } catch (e) { missing.push(a.name); logError('espace de travail', e.message); }
    }
    for (const u of cleanUrls(w.urls)) await shell.openExternal(u);
    if (w.volume != null) await ps(`$w = New-Object -ComObject WScript.Shell; 1..50 | ForEach-Object { $w.SendKeys([char]174) }; if (${Math.round(w.volume / 2)} -gt 0) { 1..${Math.max(1, Math.round(w.volume / 2))} | ForEach-Object { $w.SendKeys([char]175) } }`);
    const todo = apps.filter((a) => !missing.includes(a.name)).map((a) => ({ ...a, started: started.has(a.exe) }));
    const r = todo.length ? await ps(PLACE, { CLARA_WS: JSON.stringify(todo) }) : { out: '0' };
    return { ok: true, name: w.name, placed: Number(r.out) || 0, total: apps.length, missing };
  });

  /* Photos : mesures (lecture seule), puis Corbeille ou dossier d'album après confirmation native. */
  ipcMain.handle('photos:analyze', async (_e, files) => {
    const out = [];
    for (const p of (Array.isArray(files) ? files : []).slice(0, 40)) {
      try {
        if (!PHOTO_RE.test(String(p))) continue;
        const st = await fs.promises.stat(p);
        let img = await nativeImage.createThumbnailFromPath(p, { width: 256, height: 256 }).catch(() => null);
        if (!img || img.isEmpty()) img = nativeImage.createFromPath(p);
        const m = { path: p, size: st.size, mtime: Math.round(st.mtimeMs) };
        if (!img.isEmpty()) {
          const { width, height } = img.getSize();
          const big = Math.max(width, height) > 256 ? img.resize(width >= height ? { width: 256 } : { height: 256 }) : img;
          const s = big.getSize(); m.sharp = sharpness(big.toBitmap(), s.width, s.height);
          m.hash = dhash(big.resize({ width: 9, height: 8, quality: 'best' }).toBitmap());
        }
        if (/\.jpe?g$/i.test(p)) {
          const fd = await fs.promises.open(p, 'r');
          try { const b = Buffer.alloc(Math.min(st.size, 131072)); await fd.read(b, 0, b.length, 0); Object.assign(m, readExif(b)); } finally { await fd.close(); }
        }
        out.push(m);
      } catch { /* photo illisible : ignorée */ }
    }
    return out;
  });
  const photoPaths = (l) => [...new Set((Array.isArray(l) ? l : []).map(String))].filter((p) => PHOTO_RE.test(p) && fs.existsSync(p)).slice(0, 2000);
  const confirm = async (message, detail, yes) => (await dialog.showMessageBox(getWin(), { type: 'question', buttons: [yes, 'Annuler'], defaultId: 1, cancelId: 1, title: 'CLARA', message, detail })).response === 0;
  ipcMain.handle('photos:trash', async (_e, list) => {
    const l = photoPaths(list);
    if (!l.length) return { trashed: [] };
    if (!(await confirm(`Mettre ${l.length} photo(s) à la Corbeille ?`, l.slice(0, 8).map((p) => path.basename(p)).join('\n') + (l.length > 8 ? `\n… et ${l.length - 8} autre(s)` : '') + '\n\nVous pourrez les restaurer depuis la Corbeille.', 'Mettre à la Corbeille'))) return { trashed: [], cancelled: true };
    const trashed = [];
    for (const p of l) { try { await shell.trashItem(p); trashed.push(p); } catch (e) { logError('photos', e.message); } }
    return { trashed };
  });
  /** Déplace les photos d'un album dans un sous-dossier de `root` ; annulable. */
  ipcMain.handle('photos:album', async (_e, root, name, list) => {
    const base = path.resolve(String(root || '')); const dirName = safeDir(name);
    const l = photoPaths(list).filter((p) => path.resolve(p).toLowerCase().startsWith((base + path.sep).toLowerCase()));
    if (!dirName || !l.length || !fs.existsSync(base)) return { moved: [], error: 'Rien à ranger.' };
    const dir = path.join(base, dirName);
    if (!(await confirm(`Ranger ${l.length} photo(s) dans « ${dirName} » ?`, `Les photos sont déplacées dans :\n${dir}\n\nVous pourrez annuler ce rangement.`, 'Ranger'))) return { moved: [], cancelled: true };
    await fs.promises.mkdir(dir, { recursive: true });
    const moved = [];
    for (const p of l) {
      if (path.dirname(path.resolve(p)).toLowerCase() === dir.toLowerCase()) continue;
      const ext = path.extname(p); const stem = path.basename(p, ext); let to = path.join(dir, stem + ext);
      for (let i = 2; fs.existsSync(to); i++) to = path.join(dir, `${stem} (${i})${ext}`);
      try { await fs.promises.rename(p, to); moved.push({ from: p, to }); } catch (e) { logError('photos', e.message); }
    }
    if (moved.length) setKey('albumLog', { at: Date.now(), name: dirName, dir, moved });
    return { moved };
  });
  ipcMain.handle('photos:lastAlbum', () => { const a = getKey('albumLog'); return a ? { at: a.at, name: a.name, count: a.moved.length } : null; });
  ipcMain.handle('photos:undoAlbum', async () => {
    const a = getKey('albumLog'); if (!a) return { back: [] };
    const back = []; const left = [];
    for (const m of a.moved) { try { if (fs.existsSync(m.from) || !fs.existsSync(m.to)) { left.push(m); continue; } await fs.promises.mkdir(path.dirname(m.from), { recursive: true }); await fs.promises.rename(m.to, m.from); back.push({ from: m.to, to: m.from }); } catch (e) { left.push(m); logError('photos', e.message); } }
    await fs.promises.rmdir(a.dir).catch(() => {}); // seulement s'il est vide
    setKey('albumLog', left.length ? { ...a, moved: left } : undefined);
    return { back, left: left.length };
  });
  return { stop: () => clearInterval(timer) };
};
Object.assign(module.exports, { looksSecret, addClip, cleanApps, cleanUrls });
