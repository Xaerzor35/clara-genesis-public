// Entretien du PC : alerte disque presque plein, doublons et rangement du dossier Téléchargements.
// Sécurité : seuls les fichiers DIRECTEMENT dans Téléchargements sont touchés ; les doublons vont à la Corbeille
// (récupérables) ; chaque rangement peut être annulé. Rien n'est fait sans le clic de l'utilisateur.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Catégories de rangement (sous-dossiers de Téléchargements). */
const CATEGORIES = [
  ['Factures', null, /factur|invoice|re[çc]u|receipt|avis[ _-]?d.?[ée]ch[ée]ance|quittance/i],
  ['Documents', /\.(pdf|docx?|odt|rtf|txt|md|xlsx?|ods|csv|pptx?|odp|epub)$/i],
  ['Images', /\.(jpe?g|png|gif|webp|heic|bmp|svg|tiff?|avif)$/i],
  ['Vidéos', /\.(mp4|mkv|mov|avi|webm|wmv|m4v)$/i],
  ['Musique', /\.(mp3|wav|flac|m4a|ogg|aac|wma|opus)$/i],
  ['Archives', /\.(zip|rar|7z|tar|gz|bz2|xz|iso)$/i],
  ['Installateurs', /\.(exe|msi|msix|appx|appinstaller)$/i],
];

/** Catégorie d'un fichier d'après son nom (null = laissé en place). Les factures PDF/images passent dans « Factures ». */
function categorize(name) {
  const doc = /\.(pdf|jpe?g|png|heic|docx?)$/i.test(name);
  if (doc && CATEGORIES[0][2].test(name)) return 'Factures';
  for (const [cat, re] of CATEGORIES.slice(1)) if (re.test(name)) return cat;
  return null;
}

/** Fichiers en cours de téléchargement ou temporaires : jamais déplacés. */
const isPartial = (name) => /\.(crdownload|part|partial|download|tmp)$/i.test(name) || name.startsWith('~$') || name.startsWith('.');

/** Nom libre dans le dossier cible : « nom (2).ext » si besoin. */
function freeName(dir, name, exists = fs.existsSync) {
  if (!exists(path.join(dir, name))) return name;
  const ext = path.extname(name); const base = name.slice(0, name.length - ext.length);
  for (let i = 2; i < 1000; i++) { const n = `${base} (${i})${ext}`; if (!exists(path.join(dir, n))) return n; }
  return `${base} (${Date.now()})${ext}`;
}

/** Groupes de doublons : même taille puis même empreinte SHA-1. [{ size, files: [chemins, le plus ancien d'abord] }] */
async function findDuplicates(files) {
  const bySize = new Map();
  for (const f of files) if (f.size > 0) bySize.set(f.size, [...(bySize.get(f.size) || []), f]);
  const groups = [];
  for (const [size, list] of bySize) {
    if (list.length < 2) continue;
    const byHash = new Map();
    for (const f of list) {
      try {
        const h = await new Promise((res, rej) => {
          const hash = crypto.createHash('sha1');
          fs.createReadStream(f.path).on('data', (d) => hash.update(d)).on('end', () => res(hash.digest('hex'))).on('error', rej);
        });
        byHash.set(h, [...(byHash.get(h) || []), f]);
      } catch { /* fichier verrouillé : ignoré */ }
    }
    for (const same of byHash.values()) if (same.length > 1) groups.push({ size, files: same.sort((a, b) => a.mtime - b.mtime).map((f) => f.path) });
  }
  return groups.sort((a, b) => b.size * b.files.length - a.size * a.files.length);
}

module.exports = function pccare({ ipcMain, app, shell, getKey, setKey, notify, logError, si }) {
  const downloads = () => app.getPath('downloads');
  const inDownloads = (p) => { const d = path.resolve(downloads()); const r = path.resolve(p); return path.dirname(r) === d || r.startsWith(d + path.sep); };

  async function listTop() {
    const dir = downloads();
    const out = [];
    for (const d of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!d.isFile() || isPartial(d.name)) continue;
      try { const st = await fs.promises.stat(path.join(dir, d.name)); out.push({ name: d.name, path: path.join(dir, d.name), size: st.size, mtime: st.mtimeMs }); } catch { /* ignoré */ }
    }
    return out;
  }

  ipcMain.handle('pc:downloadsScan', async () => {
    const files = await listTop();
    const recent = Date.now() - 3600 * 1000; // téléchargé il y a moins d'une heure : on n'y touche pas
    const plan = files.filter((f) => f.mtime < recent).map((f) => ({ ...f, category: categorize(f.name) })).filter((f) => f.category);
    return { dir: downloads(), count: files.length, total: files.reduce((s, f) => s + f.size, 0), plan, duplicates: await findDuplicates(files) };
  });

  ipcMain.handle('pc:organize', async (_e, names) => {
    const dir = downloads();
    const moves = [];
    for (const name of names || []) {
      const src = path.join(dir, path.basename(name));
      const cat = categorize(name);
      if (!cat || isPartial(name) || !fs.existsSync(src)) continue;
      const target = path.join(dir, cat);
      try {
        fs.mkdirSync(target, { recursive: true });
        const dest = path.join(target, freeName(target, path.basename(name)));
        fs.renameSync(src, dest);
        moves.push({ from: src, to: dest });
      } catch (e) { logError('rangement', `${name} : ${e.message}`); }
    }
    if (moves.length) setKey('organizeLog', { at: Date.now(), moves });
    return { moved: moves.length };
  });

  ipcMain.handle('pc:undoOrganize', async () => {
    const log = getKey('organizeLog');
    let back = 0;
    for (const m of log?.moves || []) {
      if (!inDownloads(m.from) || !inDownloads(m.to) || !fs.existsSync(m.to) || fs.existsSync(m.from)) continue;
      try { fs.renameSync(m.to, m.from); back++; } catch (e) { logError('rangement', e.message); }
    }
    setKey('organizeLog', undefined);
    return { back };
  });
  ipcMain.handle('pc:organizeLog', () => { const l = getKey('organizeLog'); return l ? { at: l.at, count: l.moves.length } : null; });

  // Doublons → Corbeille (récupérable), seulement dans Téléchargements
  ipcMain.handle('pc:trash', async (_e, paths) => {
    let n = 0;
    for (const p of paths || []) {
      if (!inDownloads(p) || !fs.existsSync(p)) continue;
      try { await shell.trashItem(path.resolve(p)); n++; } catch (e) { logError('corbeille', e.message); }
    }
    return { trashed: n };
  });

  /* Alerte disque presque plein : vérifiée toutes les 6 h, au plus une notification par jour. */
  async function checkDisk() {
    try {
      const s = getKey('settings') || {};
      if (s.pcAlerts === false) return null;
      const sys = (process.env.SystemDrive || 'C:').toUpperCase();
      const d = (await si.fsSize()).find((x) => String(x.mount || x.fs).toUpperCase().startsWith(sys)) || null;
      if (!d) return null;
      const free = d.size - d.used;
      const low = free < 10 * 1024 ** 3 || free / d.size < 0.08;
      const day = new Date().toISOString().slice(0, 10);
      if (low && getKey('diskAlertDay') !== day) {
        setKey('diskAlertDay', day);
        notify('Disque presque plein', `Il reste ${(free / 1024 ** 3).toFixed(1)} Go sur ${sys}. Outils › Entretien pour libérer de la place.`, 'tools');
      }
      return { free, size: d.size, low };
    } catch (e) { logError('disque', e.message); return null; }
  }
  ipcMain.handle('pc:disk', () => checkDisk());

  /* Santé du PC : relevé en lecture seule (aucune modification du système). */
  const { execFile } = require('child_process');
  const psJson = (cmd, timeout = 30000) => new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${cmd} | ConvertTo-Json -Depth 3 -Compress`], { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, out) => { if (err) return resolve(null); try { const j = JSON.parse(out || 'null'); resolve(j == null ? [] : Array.isArray(j) ? j : [j]); } catch { resolve(null); } });
  });
  const msDate = (v) => (typeof v === 'string' && /Date\((\d+)\)/.test(v) ? +v.match(/Date\((\d+)\)/)[1] : v ? Date.parse(v) || null : null);
  ipcMain.handle('pc:health', async (_e, { updates = false } = {}) => {
    const [disks, rel, vols, devs, start, os, hf, reboot, upd] = await Promise.all([
      psJson('Get-PhysicalDisk | Select-Object DeviceId,FriendlyName,MediaType,HealthStatus,Size'),
      psJson('Get-PhysicalDisk | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue | Select-Object DeviceId,Wear,Temperature'),
      psJson("Get-Volume | Where-Object { $_.DriveLetter -and $_.DriveType -eq 'Fixed' } | Select-Object DriveLetter,SizeRemaining,Size"),
      psJson("Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'OK' -and $_.Status -ne 'Unknown' } | Select-Object FriendlyName,Status,Class"),
      psJson('Get-CimInstance Win32_StartupCommand | Select-Object Name,Command,Location'),
      psJson('Get-CimInstance Win32_OperatingSystem | Select-Object LastBootUpTime'),
      psJson('Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 1 HotFixID,InstalledOn'),
      psJson("[pscustomobject]@{ r = (Test-Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired') }"),
      updates ? psJson("$s = New-Object -ComObject Microsoft.Update.Session; $r = $s.CreateUpdateSearcher().Search('IsInstalled=0 and IsHidden=0 and Type=''Software'''); $r.Updates | ForEach-Object { [pscustomobject]@{ t = $_.Title; sec = [bool]($_.Categories | Where-Object { $_.Name -match 'Security|Sécurité' }) } }", 120000) : Promise.resolve(null),
    ]);
    const wear = Object.fromEntries((rel || []).map((r) => [String(r.DeviceId), r]));
    return {
      disks: disks && disks.map((d) => ({ name: d.FriendlyName, type: { 3: 'HDD', 4: 'SSD' }[d.MediaType] || (typeof d.MediaType === 'string' ? d.MediaType : ''), health: typeof d.HealthStatus === 'string' ? d.HealthStatus : { 0: 'Healthy', 1: 'Warning', 2: 'Unhealthy' }[d.HealthStatus] || 'Unknown', size: d.Size, wear: wear[String(d.DeviceId)]?.Wear ?? null, temp: wear[String(d.DeviceId)]?.Temperature || null })),
      volumes: vols && vols.map((v) => ({ letter: v.DriveLetter, free: v.SizeRemaining, size: v.Size })),
      devices: devs && devs.map((d) => ({ name: d.FriendlyName, status: d.Status, class: d.Class })),
      startup: start && start.map((s) => ({ name: s.Name, command: s.Command, location: s.Location })),
      bootTime: os?.[0] ? msDate(os[0].LastBootUpTime) : null,
      lastHotfix: hf?.[0] ? msDate(hf[0].InstalledOn?.DateTime || hf[0].InstalledOn) : null,
      pendingReboot: !!reboot?.[0]?.r,
      updates: upd ? { count: upd.length, security: upd.filter((u) => u.sec).length, titles: upd.map((u) => u.t) } : null,
      at: Date.now(),
    };
  });
  setTimeout(checkDisk, 90 * 1000);
  setInterval(checkDisk, 6 * 3600 * 1000);
};

module.exports.categorize = categorize;
module.exports.isPartial = isPartial;
module.exports.freeName = freeName;
module.exports.findDuplicates = findDuplicates;
