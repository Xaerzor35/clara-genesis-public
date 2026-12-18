// C.L.A.R.A Genesis — processus principal Electron
const {
  app, BrowserWindow, ipcMain, shell, Notification, dialog, Tray, Menu, globalShortcut, nativeImage, safeStorage, screen,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, spawn } = require('child_process');
const dns = require('dns').promises;
const net = require('net');
const si = require('systeminformation');
const vault = require('./vault.cjs');
const { openKind, appPage } = require('./agentic.cjs');
const { pathToFileURL } = require('url');

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const START_HIDDEN = process.argv.includes('--hidden');
let win;
let quickWin = null;
let tray = null;
let quitting = false;

// Dossier de données unique (développement et version installée), distinct de toute autre application.
(() => {
  // Tests automatisés : dossier de données isolé, jamais celui de l'utilisateur
  if (process.env.CLARA_USER_DATA) { app.setPath('userData', process.env.CLARA_USER_DATA); return; }
  const target = path.join(app.getPath('appData'), 'CLARA Genesis Local');
  const legacy = path.join(app.getPath('appData'), 'CLARA Genesis');
  try {
    fs.mkdirSync(target, { recursive: true });
    for (const f of ['clara-data.enc', 'clara-data.json', 'banner.img']) {
      if (!fs.existsSync(path.join(target, f)) && fs.existsSync(path.join(legacy, f))
        && !fs.existsSync(path.join(target, 'clara-data.enc')) && !fs.existsSync(path.join(target, 'clara-data.json'))) {
        fs.copyFileSync(path.join(legacy, f), path.join(target, f));
      }
    }
  } catch { /* ignoré */ }
  app.setPath('userData', target);
})();

// Une seule instance : relancer CLARA ramène la fenêtre existante.
if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => showMain());

/* ------------------------------------------------------------------ */
/* Stockage local chiffré (DPAPI Windows via safeStorage)              */
/* ------------------------------------------------------------------ */
const dataDir = () => app.getPath('userData');
const encFile = () => path.join(dataDir(), 'clara-data.enc');
const plainFile = () => path.join(dataDir(), 'clara-data.json');
const canEncrypt = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };
const storeFile = () => (canEncrypt() ? encFile() : plainFile());
let storeCache = null;
let writeTimer = null;

/* Fichier illisible au démarrage : une copie est gardée, l'utilisateur est prévenu, et les sauvegardes
   automatiques s'arrêtent jusqu'à une restauration (sinon la rotation effacerait les bonnes). */
const broken = new Map(); // clé (« store » pour le fichier principal) → nom de la copie gardée
const BROKEN_LABELS = { store: 'vos réglages, tâches et agenda', conversations: 'vos discussions', notes: 'vos notes', knowledge: 'vos documents', meetings: 'vos réunions', calEvents: 'votre agenda importé' };
let brokenTimer = null;
function keepBroken(key, file, e) {
  const copy = `${file}.illisible-${Date.now()}`;
  try { fs.copyFileSync(file, copy); } catch { /* fichier absent : rien à garder */ }
  broken.set(key, path.basename(copy));
  logError('données', `${key} illisible (${e.message}) ; copie gardée : ${path.basename(copy)}`);
  clearTimeout(brokenTimer);
  brokenTimer = setTimeout(warnBroken, 1500);
}
function warnBroken() {
  if (!broken.size) return;
  if (!win || win.isDestroyed()) { brokenTimer = setTimeout(warnBroken, 1500); return; } // fenêtre pas encore ouverte
  const what = [...new Set([...broken.keys()].map((k) => BROKEN_LABELS[k.split(':').pop()] || 'une partie de vos données'))].join(', ');
  dialog.showMessageBox(win.isVisible() ? win : undefined, {
    type: 'warning', title: 'CLARA', noLink: true, buttons: ['Compris'],
    message: 'Une partie de vos données n’a pas pu être lue',
    detail: `Concerné : ${what}.\n\nRien n’est effacé : une copie du fichier abîmé est gardée dans le dossier de CLARA. Pour retrouver ces données, restaurez une sauvegarde (Sécurité › Sauvegardes automatiques).\n\nLes sauvegardes automatiques sont suspendues jusque-là, pour ne pas remplacer les bonnes.`,
  }).catch(() => { /* fenêtre fermée */ });
}

function readStore() {
  if (storeCache) return storeCache;
  storeCache = {};
  try {
    if (canEncrypt() && fs.existsSync(encFile())) {
      storeCache = JSON.parse(safeStorage.decryptString(fs.readFileSync(encFile())));
    } else if (fs.existsSync(plainFile())) {
      storeCache = JSON.parse(fs.readFileSync(plainFile(), 'utf8'));
      if (canEncrypt()) { flushStore(); fs.rmSync(plainFile(), { force: true }); } // migration vers le format chiffré
    }
  } catch (e) {
    keepBroken('store', storeFile(), e);
  }
  return storeCache;
}
function flushStore() {
  clearTimeout(writeTimer);
  writeTimer = null;
  fs.mkdirSync(dataDir(), { recursive: true });
  const json = JSON.stringify(storeCache);
  const tmp = storeFile() + '.tmp';
  if (canEncrypt()) fs.writeFileSync(tmp, safeStorage.encryptString(json));
  else fs.writeFileSync(tmp, json, 'utf8');
  fs.renameSync(tmp, storeFile()); // écriture atomique
  if (canEncrypt()) {
    // Supprime les anciennes copies en clair une fois la version chiffrée écrite.
    for (const f of [plainFile(), path.join(app.getPath('appData'), 'CLARA Genesis', 'clara-data.json')]) {
      try { fs.rmSync(f, { force: true }); } catch { /* ignoré */ }
    }
  }
}
function writeStore() {
  clearTimeout(writeTimer);
  writeTimer = setTimeout(flushStore, 400);
}

/* Gros volumes (discussions, documents indexés, historiques) : un fichier chiffré par clé,
   pour ne pas réécrire tout le stockage à chaque message. Les clés de profil « p_xxx:conversations » aussi. */
const BIG_KEYS = ['conversations', 'knowledge', 'calEvents', 'activity', 'notifications', 'meetings', 'notes', 'photoIndex', 'fileIndex', 'familyStories', 'writings', 'photoMeta', 'rpgGames', 'clipItems'];
const isBig = (key) => BIG_KEYS.includes(String(key).split(':').pop());
const bigDir = () => path.join(dataDir(), 'data');
const bigFile = (key) => path.join(bigDir(), String(key).replace(/[^a-z0-9_-]/gi, '_') + (canEncrypt() ? '.enc' : '.json'));
const bigCache = new Map();
const bigTimers = new Map();

function readBig(key) {
  if (bigCache.has(key)) return bigCache.get(key);
  let value;
  try {
    const f = bigFile(key);
    if (fs.existsSync(f)) {
      const raw = fs.readFileSync(f);
      value = JSON.parse(canEncrypt() ? safeStorage.decryptString(raw) : raw.toString('utf8'));
    } else if (readStore()[key] !== undefined) {
      // Migration : la clé vivait dans le fichier principal
      value = readStore()[key];
      delete storeCache[key];
      bigCache.set(key, value);
      flushBig(key);
      writeStore();
    }
  } catch (e) {
    keepBroken(key, bigFile(key), e);
  }
  bigCache.set(key, value);
  return value;
}
function flushBig(key) {
  clearTimeout(bigTimers.get(key));
  bigTimers.delete(key);
  fs.mkdirSync(bigDir(), { recursive: true });
  const f = bigFile(key);
  const value = bigCache.get(key);
  if (value === undefined) { fs.rmSync(f, { force: true }); return; }
  const json = JSON.stringify(value);
  fs.writeFileSync(f + '.tmp', canEncrypt() ? safeStorage.encryptString(json) : json);
  fs.renameSync(f + '.tmp', f);
}
function writeBig(key, value) {
  bigCache.set(key, value);
  clearTimeout(bigTimers.get(key));
  bigTimers.set(key, setTimeout(() => flushBig(key), 600));
}
function flushAll() {
  if (writeTimer) flushStore();
  for (const k of [...bigTimers.keys()]) flushBig(k);
}

/** Toutes les données (fichier principal + gros volumes), pour la sauvegarde / l'export. */
function allData() {
  const out = { ...readStore() };
  if (fs.existsSync(bigDir())) {
    for (const f of fs.readdirSync(bigDir())) {
      if (!/\.(enc|json)$/.test(f)) continue;
      // « pxxxx_conversations » → « pxxxx:conversations » (clé d'un profil secondaire)
      const base = f.replace(/\.(enc|json)$/, '');
      const big = BIG_KEYS.find((b) => base.endsWith('_' + b));
      const key = big ? `${base.slice(0, -big.length - 1)}:${big}` : base;
      out[key] = readBig(key);
    }
  }
  for (const [k, v] of bigCache) out[k] = v;
  return out;
}
function replaceAll(data) {
  broken.clear(); // données remplacées : les fichiers abîmés ne comptent plus
  storeCache = {};
  bigCache.clear();
  fs.rmSync(bigDir(), { recursive: true, force: true });
  for (const [k, v] of Object.entries(data)) {
    if (isBig(k)) { bigCache.set(k, v); flushBig(k); } else storeCache[k] = v;
  }
  flushStore();
}

/** Écriture d'une clé + diffusion aux autres fenêtres (fenêtre rapide, compagnon mobile…) pour qu'elles se mettent à jour. */
let extrasCtx = null; // services compagnon / synchronisation / mails (voir extras.cjs)
/* Coffres de profil (voir vault.cjs) : clé en mémoire seulement pendant que le profil est ouvert. */
const vaultKeys = new Map();
const vaultFails = new Map();
const profileOfKey = (key) => { const m = /^(p[a-z0-9]+):/i.exec(String(key)); return m ? m[1] : null; };
const vaultMeta = (id) => (id ? readStore().vaults?.[id] : null);

function setKey(key, value, senderWc) {
  const pid = profileOfKey(key);
  if (value !== undefined && vaultMeta(pid)) {
    const k = vaultKeys.get(pid);
    if (!k) { logError('coffre', `écriture refusée (profil verrouillé) : ${key}`); return; }
    value = vault.seal(k, value);
  }
  storeRaw(key, value, senderWc);
}
function storeRaw(key, value, senderWc) {
  extrasCtx?.onLocalChange?.(key);
  if (isBig(key)) writeBig(key, value);
  else {
    readStore()[key] = value;
    writeStore();
    if (key === 'settings') applySettings(value);
  }
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && w.webContents !== senderWc) w.webContents.send('store:changed', key);
  }
}
const getRaw = (key) => (isBig(key) ? readBig(key) : readStore()[key]);
function getKey(key) {
  const v = getRaw(key);
  if (!vault.isSealed(v)) return v;
  const k = vaultKeys.get(profileOfKey(key));
  if (!k) return undefined; // profil verrouillé : rien ne sort
  try { return vault.open(k, v); } catch (e) { logError('coffre', `${key} : ${e.message}`); return undefined; }
}

// Secrets (clés d'accès, certificats, codes) : jamais lus ni écrits par l'interface, seulement par le processus principal.
const SECRET_KEYS = new Set(['cloudKeys', 'strataKey', 'companionCA', 'companionCert', 'companionPin', 'syncSecret', 'mailSecret', 'usbSecret', 'updateToken', 'mcpServers', 'telegramToken', 'discordToken', 'clipItems', 'workspaces', 'albumLog']);
/** Données à restaurer, avec les secrets de ce PC (clés, codes, certificats) qui remplacent ceux du fichier. */
function withLocalSecrets(data, keys = SECRET_KEYS) {
  const here = allData();
  return { ...data, ...Object.fromEntries([...keys].filter((k) => here[k] !== undefined).map((k) => [k, here[k]])) };
}
ipcMain.handle('store:get', (_e, key) => (SECRET_KEYS.has(key) ? undefined : getKey(key)));
ipcMain.handle('store:set', (e, key, value) => { if (SECRET_KEYS.has(key)) return false; setKey(key, value, e.sender); return true; });

const profileKeys = (id) => Object.keys(allData()).filter((k) => k.startsWith(id + ':'));
ipcMain.handle('vault:status', () => Object.fromEntries(Object.keys(readStore().vaults || {}).map((id) => [id, { enabled: true, unlocked: vaultKeys.has(id), recovery: readStore().vaults[id]?.v === 2 }])));
ipcMain.handle('vault:unlock', (_e, id, pin) => {
  const meta = vaultMeta(id);
  if (!meta) return { ok: true };
  const f = vaultFails.get(id) || { n: 0, until: 0 };
  if (Date.now() < f.until) return { ok: false, wait: Math.ceil((f.until - Date.now()) / 1000) };
  const key = vault.unlock(meta, pin);
  if (!key) {
    f.n += 1;
    if (f.n >= 5) { f.until = Date.now() + 30000 * 2 ** Math.min(4, f.n - 5); }
    vaultFails.set(id, f);
    return { ok: false, wait: f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0 };
  }
  vaultFails.delete(id);
  vaultKeys.set(id, key);
  return { ok: true };
});
ipcMain.handle('vault:lock', (_e, id) => { flushAll(); vaultKeys.delete(id); bigCache.forEach((_v, k) => { if (profileOfKey(k) === id) bigCache.delete(k); }); return true; });
ipcMain.handle('vault:enable', (_e, id, pin) => {
  if (!/^p[a-z0-9]+$/i.test(id) || vaultMeta(id)) return { ok: false, error: 'Profil invalide ou déjà chiffré.' };
  if (!/^\d{4,8}$/.test(String(pin))) return { ok: false, error: 'Le code doit contenir 4 à 8 chiffres.' };
  const plain = profileKeys(id).map((k) => [k, getKey(k)]);
  const { meta, key, recoveryCode } = vault.create(pin);
  storeRaw('vaults', { ...(readStore().vaults || {}), [id]: meta });
  vaultKeys.set(id, key);
  for (const [k, v] of plain) if (v !== undefined) setKey(k, v);
  flushAll();
  return { ok: true, count: plain.length, recoveryCode }; // montré une seule fois, jamais stocké en clair
});
/** Code oublié : le code de secours ouvre le coffre et fixe un nouveau PIN (un nouveau code de secours est donné). */
ipcMain.handle('vault:recover', (_e, id, code, newPin) => {
  const meta = vaultMeta(id);
  if (!meta) return { ok: false, error: 'Ce profil n’est pas chiffré.' };
  if (!/^\d{4,8}$/.test(String(newPin))) return { ok: false, error: 'Le nouveau code doit contenir 4 à 8 chiffres.' };
  const f = vaultFails.get(id) || { n: 0, until: 0 };
  if (Date.now() < f.until) return { ok: false, error: `Trop d’essais : réessayez dans ${Math.ceil((f.until - Date.now()) / 1000)} s.` };
  const key = vault.unlockWithRecovery(meta, code);
  if (!key) {
    f.n += 1; if (f.n >= 5) f.until = Date.now() + 30000 * 2 ** Math.min(4, f.n - 5); vaultFails.set(id, f);
    return { ok: false, error: meta.v === 2 ? 'Code de secours incorrect.' : 'Ce profil a été chiffré avant les codes de secours : aucune récupération possible.' };
  }
  vaultFails.delete(id);
  const next = vault.rewrap(meta, key, newPin, { newRecovery: true });
  storeRaw('vaults', { ...(readStore().vaults || {}), [id]: next.meta });
  vaultKeys.set(id, key);
  return { ok: true, recoveryCode: next.recoveryCode };
});
/** Nouveau code de secours (ou premier, pour un coffre créé avant cette fonction) : le PIN actuel est demandé. */
ipcMain.handle('vault:newRecovery', (_e, id, pin) => {
  const meta = vaultMeta(id);
  if (!meta) return { ok: false, error: 'Ce profil n’est pas chiffré.' };
  const key = vault.unlock(meta, pin);
  if (!key) return { ok: false, error: 'Code incorrect.' };
  const next = vault.rewrap(meta, key, pin, { newRecovery: true });
  storeRaw('vaults', { ...(readStore().vaults || {}), [id]: next.meta });
  return { ok: true, recoveryCode: next.recoveryCode };
});
// Après suppression d'un profil : oublie la fiche de son coffre s'il ne reste aucune donnée.
ipcMain.handle('vault:forget', (_e, id) => {
  if (!vaultMeta(id) || profileKeys(id).some((k) => getRaw(k) !== undefined)) return false;
  const rest = { ...readStore().vaults }; delete rest[id];
  storeRaw('vaults', rest); vaultKeys.delete(id);
  return true;
});
ipcMain.handle('vault:disable', (_e, id, pin) => {
  const meta = vaultMeta(id);
  if (!meta) return { ok: true };
  const key = vault.unlock(meta, pin);
  if (!key) return { ok: false, error: 'Code incorrect.' };
  vaultKeys.set(id, key);
  const plain = profileKeys(id).map((k) => [k, getKey(k)]);
  const rest = { ...readStore().vaults }; delete rest[id];
  storeRaw('vaults', rest);
  for (const [k, v] of plain) if (v !== undefined) storeRaw(k, v);
  flushAll();
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* Journal local des erreurs (aucun envoi externe)                     */
/* ------------------------------------------------------------------ */
const logFile = () => path.join(dataDir(), 'logs', 'erreurs.log');
function logError(where, message) {
  try {
    fs.mkdirSync(path.dirname(logFile()), { recursive: true });
    if (fs.existsSync(logFile()) && fs.statSync(logFile()).size > 2 * 1024 * 1024) fs.renameSync(logFile(), logFile() + '.old');
    fs.appendFileSync(logFile(), `[${new Date().toISOString()}] ${where} : ${String(message).slice(0, 4000)}\n`);
  } catch { /* ignoré */ }
}
ipcMain.on('log:error', (_e, where, message) => logError(where, message));
ipcMain.on('log:open', () => { if (fs.existsSync(logFile())) shell.openPath(logFile()); else shell.openPath(dataDir()); });
process.on('uncaughtException', (e) => logError('processus principal', e.stack || e.message));
process.on('unhandledRejection', (e) => logError('processus principal (promesse)', e?.stack || e));

/* ------------------------------------------------------------------ */
/* Sauvegardes automatiques chiffrées (une par jour, 7 conservées)     */
/* ------------------------------------------------------------------ */
const backupDir = () => path.join(dataDir(), 'backups');
function makeBackup(label = 'auto') {
  flushAll();
  fs.mkdirSync(backupDir(), { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const json = JSON.stringify(allData());
  const file = path.join(backupDir(), `clara-${stamp}-${label}.${canEncrypt() ? 'enc' : 'json'}`);
  fs.writeFileSync(file, canEncrypt() ? safeStorage.encryptString(json) : json);
  // Vérification immédiate : la sauvegarde doit se relire et se déchiffrer
  try { readBackupFile(path.basename(file)); setKey('backupHealth', { ...(getKey('backupHealth') || {}), lastNewOk: Date.now() }); }
  catch (e) {
    logError('sauvegarde', `illisible juste après écriture : ${path.basename(file)} (${e.message})`); setKey('backupHealth', { ...(getKey('backupHealth') || {}), lastNewError: Date.now() });
    throw new Error('La sauvegarde n’a pas pu être relue juste après l’écriture.', { cause: e }); // pas de rotation : les anciennes restent
  }
  // Rotation : 7 sauvegardes automatiques et 7 d'avant synchronisation au maximum (les manuelles sont gardées)
  for (const kind of ['-auto.', '-avant-synchro.']) {
    const old = fs.readdirSync(backupDir()).filter((f) => f.includes(kind)).sort();
    old.slice(0, Math.max(0, old.length - 7)).forEach((f) => fs.rmSync(path.join(backupDir(), f), { force: true }));
  }
  return path.basename(file);
}
/** Lit et déchiffre une sauvegarde ; erreur si elle est illisible ou vide. */
function readBackupFile(name) {
  const f = path.join(backupDir(), path.basename(name));
  const raw = fs.readFileSync(f);
  const data = JSON.parse(f.endsWith('.enc') ? safeStorage.decryptString(raw) : raw.toString('utf8'));
  if (!data || typeof data !== 'object' || !Object.keys(data).length) throw new Error('contenu vide');
  return data;
}
/** Vérifie toutes les sauvegardes locales (chaque mois, ou à la demande). */
function verifyBackups() {
  const files = fs.existsSync(backupDir()) ? fs.readdirSync(backupDir()).filter((f) => /^clara-.*\.(enc|json)$/.test(f)) : [];
  const bad = [];
  for (const f of files) { try { readBackupFile(f); } catch (e) { bad.push(f); logError('sauvegarde', `illisible : ${f} (${e.message})`); } }
  const h = { ...(getKey('backupHealth') || {}), checkedAt: Date.now(), count: files.length, ok: files.length - bad.length, bad };
  setKey('backupHealth', h);
  return h;
}
ipcMain.handle('backup:verify', () => verifyBackups());
ipcMain.handle('backup:health', () => {
  const usb = getKey('usbState') || {};
  const sync = getKey('syncState') || {};
  return { ...(getKey('backupHealth') || {}), usbLast: usb.last || null, usbVerified: usb.verified ?? null, syncLast: sync.lastPush || null };
});

function dailyBackup() {
  try {
    if (Date.now() - ((getKey('backupHealth') || {}).checkedAt || 0) > 30 * 86400000) verifyBackups();
    const today = new Date().toISOString().slice(0, 10);
    const has = fs.existsSync(backupDir()) && fs.readdirSync(backupDir()).some((f) => f.startsWith(`clara-${today}`) && f.includes('-auto.'));
    if (broken.size) { logError('sauvegarde', 'automatique suspendue : données illisibles au démarrage'); return; }
    if (!has && Object.keys(readStore()).length) makeBackup('auto');
  } catch (e) { logError('sauvegarde', `automatique impossible : ${e.message}`); }
}
ipcMain.handle('backup:list', () => (fs.existsSync(backupDir())
  ? fs.readdirSync(backupDir()).filter((f) => /^clara-.*\.(enc|json)$/.test(f)).sort().reverse()
    .map((f) => ({ name: f, size: fs.statSync(path.join(backupDir(), f)).size, at: fs.statSync(path.join(backupDir(), f)).mtimeMs, auto: f.includes('-auto.') }))
  : []));
ipcMain.handle('backup:now', () => makeBackup('manuelle'));
ipcMain.handle('backup:restore', (_e, name) => {
  const f = path.join(backupDir(), path.basename(name));
  const raw = fs.readFileSync(f);
  const data = JSON.parse(f.endsWith('.enc') ? safeStorage.decryptString(raw) : raw.toString('utf8'));
  makeBackup('avant-restauration');
  replaceAll(withLocalSecrets(data));
  return true;
});
ipcMain.on('backup:reveal', () => shell.openPath(backupDir()));

/* ------------------------------------------------------------------ */
/* Fenêtres                                                            */
/* ------------------------------------------------------------------ */
// En version installée, l'icône est extraite de l'archive (asarUnpack) : Windows en a besoin pour les notifications.
const iconPath = () => (app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked', 'electron', 'icon.png') : path.join(__dirname, 'icon.png'));
const allowedPerms = ['media', 'notifications', 'clipboard-sanitized-write', 'clipboard-read'];

function secure(w) {
  w.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(allowedPerms.includes(perm) || (perm === 'display-capture' && !!captionsWin && !captionsWin.isDestroyed() && wc === captionsWin.webContents)));
  w.webContents.session.setPermissionCheckHandler((wc, perm) => allowedPerms.includes(perm) || (perm === 'display-capture' && !!captionsWin && !captionsWin.isDestroyed() && wc === captionsWin.webContents));
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // La fenêtre ne quitte jamais la page de CLARA : un lien qui voudrait la remplacer est ouvert dans le navigateur.
  w.webContents.on('will-navigate', (e, url) => {
    if (appPage(url, DEV_URL || pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href)) return;
    e.preventDefault();
    if (/^https?:/.test(url)) shell.openExternal(url);
  });
}

function loadPage(w, hash = '') {
  if (DEV_URL) w.loadURL(DEV_URL + (hash ? '#' + hash : ''));
  else w.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), hash ? { hash } : undefined);
}

const webPreferences = {
  preload: path.join(__dirname, 'preload.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  backgroundThrottling: false, // rappels, routines et mot d'activation continuent quand CLARA est réduite
};

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 1000, minWidth: 1200, minHeight: 760,
    frame: false, backgroundColor: '#0B0E11', title: 'C.L.A.R.A Genesis', show: false,
    icon: fs.existsSync(iconPath()) ? iconPath() : undefined,
    webPreferences,
  });
  secure(win);
  win.once('ready-to-show', () => { if (!START_HIDDEN) win.show(); });
  win.on('maximize', () => win.webContents.send('win:state', true));
  win.on('unmaximize', () => win.webContents.send('win:state', false));
  win.on('close', (e) => {
    if (!quitting && readStore().settings?.closeToTray !== false && tray) {
      e.preventDefault();
      win.hide();
    }
  });
  loadPage(win);
}

function showMain(page) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (page) win.webContents.send('app:navigate', page);
}

/* Envoie un message à la fenêtre rapide, en la créant (et en attendant son chargement) si besoin. */
function showQuick(channel, payload) {
  const send = () => { positionQuick(); quickWin.show(); quickWin.focus(); quickWin.webContents.send(channel, payload); };
  if (quickWin && !quickWin.isDestroyed()) {
    if (quickWin.webContents.isLoading()) quickWin.webContents.once('did-finish-load', send); else send();
    return;
  }
  toggleQuick();
  quickWin.webContents.once('did-finish-load', () => setTimeout(send, 50));
}

/* Assistant presse-papiers : copie un texte n'importe où, puis le raccourci propose résumer / traduire / corriger… */
function clipboardAssist() {
  const { clipboard } = require('electron');
  const text = clipboard.readText().trim();
  showQuick('quick:clip', text.slice(0, 20000));
}

/* Dictée partout : CLARA écoute, transcrit localement, puis colle le texte dans l'application active. */
let dictWin = null;
let dictating = false;
function dictationPill(state, text = '') {
  if (!dictWin || dictWin.isDestroyed()) {
    dictWin = new BrowserWindow({
      width: 340, height: 64, frame: false, transparent: true, resizable: false, skipTaskbar: true, focusable: false,
      alwaysOnTop: true, show: false, backgroundColor: '#00000000', webPreferences,
    });
    dictWin.setAlwaysOnTop(true, 'screen-saver');
    loadPage(dictWin, 'dictate');
  }
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  dictWin.setPosition(Math.round(d.workArea.x + (d.workArea.width - 340) / 2), Math.round(d.workArea.y + d.workArea.height - 110));
  const send = () => dictWin.webContents.send('dictate:state', { state, text });
  if (dictWin.webContents.isLoading()) dictWin.webContents.once('did-finish-load', send); else send();
  if (state === 'hidden') dictWin.hide(); else dictWin.showInactive();
}
function toggleDictation() {
  if (!win) return;
  dictating = !dictating;
  win.webContents.send('dictate:toggle', dictating);
  dictationPill(dictating ? 'listening' : 'transcribing');
}
ipcMain.on('dictate:state', (_e, state, text) => {
  if (state === 'listening') { dictating = true; dictationPill('listening'); return; }
  if (state === 'transcribing') { dictating = false; dictationPill('transcribing'); return; }
  dictating = false;
  if (state === 'error') { dictationPill('error', text); setTimeout(() => dictationPill('hidden'), 2500); return; }
  if (state === 'done') {
    if (!text) { dictationPill('hidden'); return; }
    const { clipboard } = require('electron');
    const previous = clipboard.readText();
    clipboard.writeText(text);
    dictationPill('done', text);
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')"], { windowsHide: true }, () => {
      setTimeout(() => { clipboard.writeText(previous); dictationPill('hidden'); }, 900);
    });
  }
});

/* Mini-CLARA flottante : une bulle toujours visible (clic = question rapide, fichier déposé = analyse). */
let bubbleWin = null;
const BUBBLE = 92;
function setBubble(on) {
  if (!on) { if (bubbleWin && !bubbleWin.isDestroyed()) bubbleWin.close(); bubbleWin = null; return; }
  if (bubbleWin && !bubbleWin.isDestroyed()) return;
  const d = screen.getPrimaryDisplay().workArea;
  const pos = getKey('bubblePos') || { x: d.x + d.width - BUBBLE - 24, y: d.y + d.height - BUBBLE - 24 };
  // Toujours visible à l'écran, même si la résolution a changé depuis
  const visible = screen.getAllDisplays().some((s) => pos.x >= s.workArea.x - 20 && pos.x <= s.workArea.x + s.workArea.width - 40 && pos.y >= s.workArea.y - 20 && pos.y <= s.workArea.y + s.workArea.height - 40);
  const p = visible ? pos : { x: d.x + d.width - BUBBLE - 24, y: d.y + d.height - BUBBLE - 24 };
  bubbleWin = new BrowserWindow({
    x: p.x, y: p.y, width: BUBBLE, height: BUBBLE, frame: false, transparent: true, resizable: false, skipTaskbar: true,
    alwaysOnTop: true, show: false, hasShadow: false, focusable: true, backgroundColor: '#00000000', webPreferences,
  });
  bubbleWin.setAlwaysOnTop(true, 'floating');
  secure(bubbleWin);
  bubbleWin.once('ready-to-show', () => bubbleWin.showInactive());
  bubbleWin.on('closed', () => { bubbleWin = null; });
  loadPage(bubbleWin, 'bubble');
}
ipcMain.on('bubble:move', (_e, dx, dy) => {
  if (!bubbleWin) return;
  const [x, y] = bubbleWin.getPosition();
  bubbleWin.setPosition(Math.round(x + dx), Math.round(y + dy));
});
ipcMain.on('bubble:moved', () => { if (bubbleWin) { const [x, y] = bubbleWin.getPosition(); setKey('bubblePos', { x, y }); } });
ipcMain.on('bubble:click', () => toggleQuick());
ipcMain.on('bubble:file', (_e, file) => { if (file && fs.existsSync(file)) { showMain('chat'); win?.webContents.send('bubble:file', file); } });
ipcMain.on('bubble:menu', () => {
  Menu.buildFromTemplate([
    { label: 'Poser une question', click: () => toggleQuick() },
    { label: 'Ouvrir CLARA', click: () => showMain() },
    { type: 'separator' },
    { label: 'Masquer la bulle', click: () => { setBubble(false); win?.webContents.send('bubble:disabled'); } },
  ]).popup({ window: bubbleWin });
});

/* Sous-titres en direct : petite fenêtre toujours au premier plan ; le son du PC est capté (loopback) seulement pour elle. */
let captionsWin = null;
function toggleCaptions() {
  if (captionsWin && !captionsWin.isDestroyed()) { captionsWin.close(); return false; }
  const d = screen.getPrimaryDisplay().workArea;
  captionsWin = new BrowserWindow({
    width: 820, height: 170, x: Math.round(d.x + (d.width - 820) / 2), y: Math.round(d.y + d.height - 200),
    frame: false, transparent: true, resizable: true, skipTaskbar: false, alwaysOnTop: true, minWidth: 420, minHeight: 110,
    backgroundColor: '#00000000', title: 'Sous-titres CLARA', webPreferences,
  });
  captionsWin.setAlwaysOnTop(true, 'screen-saver');
  secure(captionsWin);
  captionsWin.webContents.session.setDisplayMediaRequestHandler((req, cb) => {
    // Seule la fenêtre des sous-titres peut capter le son du PC (jamais l'image : la vidéo est coupée dès réception).
    if (!captionsWin || captionsWin.isDestroyed() || req.frame?.processId !== captionsWin.webContents.mainFrame.processId) { cb({}); return; }
    require('electron').desktopCapturer.getSources({ types: ['screen'] }).then((s) => cb({ video: s[0], audio: 'loopback' })).catch(() => cb({}));
  });
  captionsWin.on('closed', () => { captionsWin = null; });
  loadPage(captionsWin, 'captions');
  return true;
}
ipcMain.handle('captions:toggle', () => toggleCaptions());
ipcMain.on('captions:close', () => captionsWin?.close());

/* Fenêtre rapide : une question à CLARA depuis n'importe quelle application. */
function toggleQuick() {
  if (quickWin && !quickWin.isDestroyed()) {
    if (quickWin.isVisible()) { quickWin.hide(); return; }
    positionQuick(); quickWin.show(); quickWin.focus();
    quickWin.webContents.send('quick:focus');
    return;
  }
  quickWin = new BrowserWindow({
    width: 720, height: 460, frame: false, transparent: true, resizable: false, skipTaskbar: true,
    alwaysOnTop: true, show: false, backgroundColor: '#00000000', webPreferences,
  });
  secure(quickWin);
  positionQuick();
  quickWin.once('ready-to-show', () => { quickWin.show(); quickWin.focus(); });
  quickWin.on('blur', () => { if (!quickWin.webContents.isDevToolsOpened() && readStore().settings?.quickKeepOpen !== true) quickWin.hide(); });
  loadPage(quickWin, 'quick');
}
function positionQuick() {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  quickWin.setPosition(Math.round(d.workArea.x + (d.workArea.width - 720) / 2), Math.round(d.workArea.y + d.workArea.height * 0.18));
}

// La fenêtre rapide délègue la question à la fenêtre principale (qui possède les données et les outils).
ipcMain.on('quick:ask', (_e, text, opts) => win?.webContents.send('quick:ask', text, opts || {}));
ipcMain.on('quick:answer', (_e, payload) => quickWin?.webContents.send('quick:answer', payload));
ipcMain.on('quick:hide', () => quickWin?.hide());
ipcMain.on('quick:openMain', () => { quickWin?.hide(); showMain('chat'); });

/* Icône près de l'horloge, raccourci global, démarrage avec Windows */
function createTray() {
  const img = fs.existsSync(iconPath()) ? nativeImage.createFromPath(iconPath()).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
  tray = new Tray(img);
  tray.setToolTip('C.L.A.R.A Genesis');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Ouvrir CLARA', click: () => showMain() },
    { label: 'Question rapide', click: () => toggleQuick() },
    { label: 'Dictée (écrire en parlant)', click: () => toggleDictation() },
    { label: 'Assistant presse-papiers', click: () => clipboardAssist() },
    { label: 'Mode mains libres', click: () => { showMain(); win.webContents.send('app:handsfree'); } },
    { type: 'separator' },
    { label: 'Discussion', click: () => showMain('chat') },
    { label: 'Agenda', click: () => showMain('agenda') },
    { label: 'Rappels', click: () => showMain('reminders') },
    { type: 'separator' },
    { label: 'Quitter CLARA', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', () => (win.isVisible() && win.isFocused() ? win.hide() : showMain()));
}

let currentShortcut = null;
const shortcuts = {}; // nom → raccourci enregistré
function bindShortcut(name, accel, fn) {
  if (shortcuts[name] === accel) return;
  if (shortcuts[name]) { try { globalShortcut.unregister(shortcuts[name]); } catch { /* ignoré */ } }
  shortcuts[name] = null;
  if (!accel) return;
  try { if (globalShortcut.register(accel, fn)) shortcuts[name] = accel; } catch { /* raccourci invalide ou déjà pris */ }
}
function applySettings(s = {}) {
  bindShortcut('quick', s.shortcut || 'Control+Shift+Space', toggleQuick);
  bindShortcut('dictate', s.dictateShortcut || 'Control+Shift+D', toggleDictation);
  bindShortcut('clip', s.clipShortcut || 'Control+Shift+X', clipboardAssist);
  bindShortcut('screen', s.screenShortcut || 'Control+Shift+E', screenExplain);
  applyWatch(s.watchEnabled ? s.watchFolder : null);
  extras?.apply(s);
  setBubble(!!s.bubble);
  currentShortcut = shortcuts.quick;
  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: !!s.autostart, args: ['--hidden'] });
  }
}
ipcMain.handle('app:shortcutStatus', () => ({ shortcut: currentShortcut, shortcuts: { ...shortcuts }, autostartSupported: app.isPackaged }));

ipcMain.on('win:minimize', () => win?.minimize());
ipcMain.on('win:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()));
ipcMain.on('win:close', () => win?.close());
ipcMain.on('app:quit', () => { quitting = true; app.quit(); });

/* ------------------------------------------------------------------ */
/* État système                                                        */
/* ------------------------------------------------------------------ */
const { stats: pcStats } = require('./stats.cjs'); // sans PowerShell : appelé toutes les 2 ou 3 secondes
ipcMain.handle('sys:stats', () => pcStats());

/* ------------------------------------------------------------------ */
/* IA : Strata sur ce PC, modèles en ligne facultatifs                  */
/* ------------------------------------------------------------------ */
let strata = null; // moteur Strata (strata.cjs), initialisé plus bas
let cloud = null; // modèles en ligne optionnels (cloud.cjs), initialisé plus bas

ipcMain.handle('ai:models', async () => ({ ok: true, models: [await strata.entry(), ...cloud.enabledModels()] }));

/* Humeur de Mini-CLARA : la bulle reflète ce que fait CLARA (réflexion, écoute, notification). */
const thinking = new Set();
function bubbleState(state, ms = 0) { if (bubbleWin && !bubbleWin.isDestroyed()) bubbleWin.webContents.send('bubble:state', state, ms); }
const thinkStart = (id) => { thinking.add(id); if (thinking.size === 1) bubbleState('thinking'); };
const thinkEnd = (id) => { if (thinking.delete(id) && !thinking.size) bubbleState('idle'); };
ipcMain.on('bubble:state', (_e, state, ms) => bubbleState(String(state || 'idle'), Number(ms) || 0));

ipcMain.on('ai:chat', (e, id, body) => {
  thinkStart(id);
  // Tout ce qui n'est pas un modèle en ligne va à Strata, y compris un ancien nom de modèle resté dans un réglage
  const engine = cloud.isCloud(body.model) ? cloud : strata;
  engine.chat(id, body, (p) => { if (p?.done) thinkEnd(id); if (!e.sender.isDestroyed()) e.sender.send('ai:chunk', p); });
});
ipcMain.on('ai:abort', (_e, id) => { thinkEnd(id); if (!cloud?.abort(id)) strata?.abort(id); });

/* ------------------------------------------------------------------ */
/* Utilitaires                                                         */
/* ------------------------------------------------------------------ */
// Guide PDF : la copie posée par l'installateur dans Documents, sinon celle livrée avec l'application.
const GUIDE = 'CLARA-Genesis-Guide-complet.pdf';
ipcMain.handle('guide:open', async () => {
  const bundled = app.isPackaged ? path.join(process.resourcesPath, 'guide', GUIDE) : path.join(__dirname, '..', 'guide', GUIDE);
  const file = [path.join(app.getPath('documents'), 'CLARA Genesis', GUIDE), bundled].find((f) => fs.existsSync(f));
  if (!file) return { ok: false, error: 'Le fichier du tutoriel est introuvable.' };
  const err = await shell.openPath(file);
  return err ? { ok: false, error: err } : { ok: true };
});
// Ouvrir un lien ou un fichier. Les cibles viennent parfois du Web ou du modèle (sources citées) : pas de partage réseau,
// pas d'autre protocole, et tout ce qui n'est pas un document connu (programme, raccourci…) demande une confirmation native.
ipcMain.handle('app:open', async (_e, target) => {
  const t = String(target || '').trim();
  const kind = openKind(t);
  if (!kind) return { ok: false, error: 'Adresse ou chemin refusé.' };
  if (kind === 'url') { await shell.openExternal(t); return { ok: true }; }
  if (!fs.existsSync(t)) return { ok: false, error: 'Fichier introuvable.' };
  if (kind === 'run') {
    const opts = { type: 'warning', buttons: ['Annuler', 'Ouvrir'], defaultId: 0, cancelId: 0, noLink: true, title: 'CLARA', message: 'Ouvrir ce fichier ?', detail: `${t}\n\nCe type de fichier peut lancer un programme. Ne l’ouvrez que si vous savez d’où il vient.` };
    const r = win && !win.isDestroyed() ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
    if (r.response !== 1) return { ok: false, error: 'Annulé.' };
  }
  const err = await shell.openPath(t);
  return err ? { ok: false, error: err } : { ok: true };
});

// Notification cliquable : un clic ramène CLARA sur la bonne page.
const liveNotifs = new Set();
ipcMain.on('app:notify', (_e, title, body, page, inApp) => {
  if (!inApp && Notification.isSupported()) { // inApp : déjà affichée dans la fenêtre, au premier plan
    const n = new Notification({ title, body, icon: fs.existsSync(iconPath()) ? iconPath() : undefined });
    liveNotifs.add(n);
    n.on('click', () => { showMain(page || undefined); liveNotifs.delete(n); });
    n.on('close', () => liveNotifs.delete(n));
    n.show();
  }
  telegram?.forward(title, body);
  discord?.forward(title, body);
  const t = `${title} ${body}`;
  bubbleState(/alerte|erreur|échec|⚠|urgent/i.test(t) ? 'alert' : /terminé|réussi|bravo|objectif atteint|✓|🎉/i.test(t) ? 'success' : 'speaking', 10000);
});

/* Matériel : carte graphique et mémoire vive. */
ipcMain.handle('sys:hardware', async () => {
  const [g, m] = await Promise.all([si.graphics().catch(() => ({ controllers: [] })), si.mem().catch(() => ({}))]);
  const gpus = g.controllers.filter((c) => c.vram).map((c) => ({ model: c.model, vramGB: Math.round((c.vram / 1024) * 10) / 10, vendor: c.vendor }));
  const best = gpus.sort((a, b) => b.vramGB - a.vramGB)[0] || null;
  return { gpu: best, ramGB: m.total ? Math.round(m.total / 1024 ** 3) : null };
});

/* ------------------------------------------------------------------ */
/* Nouveaux modèles chez les fournisseurs en ligne connectés            */
/* ------------------------------------------------------------------ */
ipcMain.handle('models:checkUpdates', async () => {
  const out = { cloud: {}, checkedAt: Date.now() };
  await cloud.refreshAll();
  for (const [p, s] of Object.entries(getKey('cloudModels') || {})) if (s.newIds?.length) out.cloud[p] = s.newIds;
  setKey('modelUpdates', out);
  return out;
});
ipcMain.handle('models:updates', () => getKey('modelUpdates') || null);

/* ------------------------------------------------------------------ */
/* Fichiers                                                            */
/* ------------------------------------------------------------------ */
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|xml|html?|css|js|jsx|ts|tsx|py|java|c|cpp|h|cs|go|rs|php|rb|sh|ps1|bat|ini|cfg|conf|yaml|yml|log|sql|srt|tex|vcf|ics)$/i;

ipcMain.handle('fs:places', () => {
  const p = (k) => { try { return app.getPath(k); } catch { return null; } };
  return [
    { id: 'home', label: 'Dossier personnel', path: p('home') },
    { id: 'desktop', label: 'Bureau', path: p('desktop') },
    { id: 'documents', label: 'Documents', path: p('documents') },
    { id: 'downloads', label: 'Téléchargements', path: p('downloads') },
    { id: 'pictures', label: 'Images', path: p('pictures') },
    { id: 'music', label: 'Musique', path: p('music') },
    { id: 'videos', label: 'Vidéos', path: p('videos') },
  ].filter((x) => x.path);
});

ipcMain.handle('fs:list', async (_e, dir) => {
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    const out = [];
    for (const d of entries) {
      if (d.name.startsWith('.') || /^(desktop\.ini|thumbs\.db|ntuser)/i.test(d.name)) continue;
      const full = path.join(dir, d.name);
      try {
        const st = await fs.promises.stat(full);
        out.push({ name: d.name, path: full, isDir: d.isDirectory(), size: st.size, mtime: st.mtimeMs, text: isReadable(d.name), image: IMG_EXT.test(d.name) });
      } catch { /* fichier inaccessible */ }
    }
    out.sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name, 'fr'));
    return { ok: true, entries: out, parent: path.dirname(dir) !== dir ? path.dirname(dir) : null };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});

const IMG_EXT = /\.(png|jpe?g|webp|gif|bmp)$/i;
const DOC_EXT = /\.(pdf|docx|xlsx)$/i;
const isReadable = (f) => TEXT_EXT.test(f) || IMG_EXT.test(f) || DOC_EXT.test(f);

async function extractDoc(file) {
  if (/\.pdf$/i.test(file)) {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(await fs.promises.readFile(file)));
    const { text, totalPages } = await extractText(pdf, { mergePages: false });
    return text.map((t, i) => `--- Page ${i + 1}/${totalPages} ---\n${t}`).join('\n\n');
  }
  if (/\.docx$/i.test(file)) {
    const mammoth = require('mammoth');
    return (await mammoth.extractRawText({ path: file })).value;
  }
  if (/\.xlsx$/i.test(file)) {
    const ExcelJS = require('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    const out = [];
    wb.eachSheet((ws) => {
      out.push(`--- Feuille « ${ws.name} » ---`);
      ws.eachRow({ includeEmpty: false }, (row) => {
        const cells = row.values.slice(1).map((v) => {
          if (v == null) return '';
          if (typeof v === 'object') return v.result ?? v.text ?? (v.richText ? v.richText.map((r) => r.text).join('') : v instanceof Date ? v.toLocaleDateString('fr-FR') : JSON.stringify(v));
          return String(v);
        });
        out.push(cells.join(' | '));
      });
    });
    return out.join('\n');
  }
  return '';
}

ipcMain.handle('fs:read', async (_e, file) => {
  try {
    const st = await fs.promises.stat(file);
    const name = path.basename(file);
    if (IMG_EXT.test(file)) {
      if (st.size > 15 * 1024 * 1024) return { ok: false, error: 'Image trop volumineuse (15 Mo maximum).' };
      const ext = path.extname(file).slice(1).toLowerCase().replace('jpg', 'jpeg');
      return { ok: true, name, kind: 'image', mime: `image/${ext}`, image: (await fs.promises.readFile(file)).toString('base64') };
    }
    if (DOC_EXT.test(file)) {
      if (st.size > 40 * 1024 * 1024) return { ok: false, error: 'Document trop volumineux (40 Mo maximum).' };
      const text = (await extractDoc(file)).trim();
      if (!text) return { ok: false, error: 'Aucun texte extractible (document scanné ?). Essayez de l’envoyer comme image.' };
      return { ok: true, name, kind: 'text', text };
    }
    if (!TEXT_EXT.test(file)) return { ok: false, error: 'Format non pris en charge.' };
    if (st.size > 2 * 1024 * 1024) return { ok: false, error: 'Fichier trop volumineux (2 Mo maximum).' };
    return { ok: true, name, kind: 'text', text: await fs.promises.readFile(file, 'utf8') };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});

/* ------------------------------------------------------------------ */
/* Export d'une réponse ou d'une note en Word (.docx) ou PDF           */
/* ------------------------------------------------------------------ */
const { escHtml, mdToHtml, mdToDocx } = require('./exporter.cjs');

ipcMain.handle('export:doc', async (_e, title, md, format) => {
  const safe = (title || 'Document CLARA').replace(/[\\/:*?"<>|]/g, '').slice(0, 80);
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), `${safe}.${format}`),
    filters: [format === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: 'Document Word', extensions: ['docx'] }],
  });
  if (r.canceled) return null;
  if (format === 'docx') {
    fs.writeFileSync(r.filePath, await mdToDocx(title, md));
  } else {
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      body{font-family:'Segoe UI',sans-serif;font-size:11pt;line-height:1.5;color:#1a1f26;margin:0}
      h1{font-size:20pt;color:#c2410c;border-bottom:2px solid #ff8a00;padding-bottom:6px}h2{font-size:15pt;color:#c2410c}h3{font-size:12.5pt}
      pre{background:#f4f5f7;padding:10px;border-radius:6px;font-size:9.5pt;white-space:pre-wrap}code{background:#f4f5f7;padding:1px 4px;border-radius:3px}
      table{border-collapse:collapse;margin:8px 0}th,td{border:1px solid #d8dee6;padding:5px 9px;text-align:left}th{background:#fff4e8}
      .foot{margin-top:28px;font-size:8.5pt;color:#8b93a0;border-top:1px solid #e5e7eb;padding-top:6px}
    </style></head><body><h1>${escHtml(title)}</h1>${mdToHtml(md)}
    <div class="foot">Généré par C.L.A.R.A Genesis — ${new Date().toLocaleDateString('fr-FR', { dateStyle: 'long' })}</div></body></html>`;
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.8, bottom: 0.8, left: 0.8, right: 0.8 } });
    w.destroy();
    fs.writeFileSync(r.filePath, pdf);
  }
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});

/* ------------------------------------------------------------------ */
/* Génération d'images locale : serveur Stable Diffusion compatible    */
/* Automatic1111 / Forge (API /sdapi/v1) installé par l'utilisateur.   */
/* ------------------------------------------------------------------ */
const sdUrl = () => (readStore().settings?.sdUrl || 'http://127.0.0.1:7860').replace(/\/$/, '');
const imagesDir = () => path.join(dataDir(), 'images');
ipcMain.handle('img:status', async () => {
  try {
    const r = await fetch(`${sdUrl()}/sdapi/v1/sd-models`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const models = await r.json();
    return { ok: true, models: models.map((m) => m.model_name || m.title) };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});
ipcMain.handle('img:generate', async (_e, prompt, opts = {}) => {
  try {
    const body = {
      prompt, negative_prompt: opts.negative || 'blurry, low quality, deformed, watermark, text',
      width: opts.width || 768, height: opts.height || 768, steps: opts.steps || 25, cfg_scale: opts.cfg || 6.5,
      sampler_name: opts.sampler || 'DPM++ 2M', batch_size: 1, n_iter: 1,
    };
    const r = await fetch(`${sdUrl()}/sdapi/v1/txt2img`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(600000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} : ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    const b64 = j.images?.[0];
    if (!b64) throw new Error('Aucune image renvoyée');
    fs.mkdirSync(imagesDir(), { recursive: true });
    const file = path.join(imagesDir(), `clara-${Date.now()}.png`);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    return { ok: true, image: b64, file };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});
ipcMain.handle('img:list', () => (fs.existsSync(imagesDir())
  ? fs.readdirSync(imagesDir()).filter((f) => f.endsWith('.png')).sort().reverse().slice(0, 40)
    .map((f) => ({ file: path.join(imagesDir(), f), data: fs.readFileSync(path.join(imagesDir(), f)).toString('base64') }))
  : []));

// Octets bruts d'un fichier (PDF scanné à rendre en images côté interface)
ipcMain.handle('fs:readBinary', async (_e, file) => {
  try {
    const st = await fs.promises.stat(file);
    if (st.size > 60 * 1024 * 1024) return { ok: false, error: 'Fichier trop volumineux (60 Mo maximum).' };
    return { ok: true, data: (await fs.promises.readFile(file)).toString('base64') };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});

/* ------------------------------------------------------------------ */
/* Dossier surveillé : tout nouveau document est envoyé à l'interface  */
/* pour être indexé dans les Connaissances.                            */
/* ------------------------------------------------------------------ */
let watcher = null;
let watchedDir = null;
const watchTimers = new Map();
const INDEXABLE = (f) => (TEXT_EXT.test(f) || DOC_EXT.test(f)) && !/(^|[\\/])(~\$|\.)/.test(f) && !/node_modules|\.git[\\/]/.test(f);

function applyWatch(dir) {
  if (dir === watchedDir) return;
  try { watcher?.close(); } catch { /* ignoré */ }
  watcher = null;
  watchedDir = dir || null;
  if (!dir || !fs.existsSync(dir)) return;
  try {
    watcher = fs.watch(dir, { recursive: true }, (_ev, rel) => {
      if (!rel || !INDEXABLE(rel)) return;
      const full = path.join(dir, rel);
      clearTimeout(watchTimers.get(full));
      watchTimers.set(full, setTimeout(() => {
        watchTimers.delete(full);
        if (fs.existsSync(full)) win?.webContents.send('watch:file', { path: full, name: path.basename(full) });
        else win?.webContents.send('watch:removed', { path: full });
      }, 2500));
    });
  } catch (e) { logError('dossier surveillé', e.message); }
}
ipcMain.handle('watch:scan', async (_e, dir) => {
  const files = [];
  const walk = async (d, depth = 0) => {
    if (depth > 4 || files.length >= 400) return;
    let entries = [];
    try { entries = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const en of entries) {
      const full = path.join(d, en.name);
      if (en.isDirectory()) { if (!/^(\.|node_modules)/.test(en.name)) await walk(full, depth + 1); }
      else if (INDEXABLE(en.name)) {
        const st = await fs.promises.stat(full).catch(() => null);
        if (st && st.size < 40 * 1024 * 1024) files.push({ path: full, name: en.name, mtime: st.mtimeMs });
      }
    }
  };
  await walk(dir);
  return files;
});

// Capture de l'écran principal (pour « Analyser mon écran »), la fenêtre CLARA étant masquée pendant la prise.
ipcMain.handle('sys:screenshot', async () => {
  const { desktopCapturer, screen } = require('electron');
  const { width, height } = screen.getPrimaryDisplay().size;
  const wasVisible = win?.isVisible();
  if (wasVisible) win.hide();
  await new Promise((r) => setTimeout(r, 350));
  try {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.min(width, 1920), height: Math.round(Math.min(width, 1920) * height / width) } });
    return { ok: true, image: sources[0].thumbnail.toPNG().toString('base64') };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  } finally {
    if (wasVisible) { win.show(); win.focus(); }
  }
});

/* « Qu'est-ce que je vois ? » : capture l'écran (fenêtres de CLARA masquées) et l'envoie à la Discussion. */
let screenBusy = false;
async function screenExplain() {
  if (screenBusy) return;
  screenBusy = true;
  const { desktopCapturer, screen: scr } = require('electron');
  const d = scr.getDisplayNearestPoint(scr.getCursorScreenPoint());
  const hidden = [win, quickWin, bubbleWin].filter((w) => w && !w.isDestroyed() && w.isVisible());
  hidden.forEach((w) => w.hide());
  try {
    await new Promise((r) => setTimeout(r, 300));
    const w = Math.min(d.size.width, 1920);
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: Math.round(w * d.size.height / d.size.width) } });
    const src = sources.find((x) => String(x.display_id) === String(d.id)) || sources[0];
    if (!src) throw new Error('aucun écran');
    const image = src.thumbnail.toPNG().toString('base64');
    showMain('chat');
    const send = () => win?.webContents.send('screen:explain', image);
    if (win?.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
  } catch (e) {
    logError('capture', e.message);
    hidden.forEach((w) => w.show());
  } finally {
    if (bubbleWin && !bubbleWin.isDestroyed() && !bubbleWin.isVisible()) bubbleWin.showInactive();
    screenBusy = false;
  }
}

ipcMain.handle('fs:pickFiles', async (_e, kind) => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: kind === 'audio' ? [{ name: 'Enregistrements audio', extensions: ['mp3', 'wav', 'm4a', 'ogg', 'webm', 'flac', 'aac', 'opus'] }, { name: 'Tous', extensions: ['*'] }] : [
      { name: 'Documents, images et textes', extensions: ['pdf', 'docx', 'xlsx', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', ...TEXT_EXT.source.match(/\(([^)]+)\)/)[1].split('|')] },
      { name: 'Tous', extensions: ['*'] },
    ],
  });
  return r.canceled ? [] : r.filePaths;
});

/** Actions personnalisées : appelle l'adresse déclarée par l'utilisateur ({texte} remplacé dans le corps). */
ipcMain.handle('action:run', async (_e, url, method = 'POST', body = '', texte = '') => {
  if (!/^https?:\/\//i.test(String(url))) return { ok: false, error: 'adresse invalide' };
  const esc = (s) => JSON.stringify(String(s)).slice(1, -1);
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    const r = await fetch(url, {
      method: method === 'GET' ? 'GET' : 'POST', signal: ctrl.signal,
      ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: String(body || '{}').replace(/\{texte\}/g, esc(texte)) }),
    });
    clearTimeout(t);
    return { ok: r.ok, status: r.status };
  } catch (e) { return { ok: false, error: e.name === 'AbortError' ? 'pas de réponse en 10 s' : String(e.message || e) }; }
});

/** Export ChatGPT / Claude : choisit le .zip (ou conversations.json) et renvoie le texte de conversations.json. */
ipcMain.handle('import:aiExport', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Export ChatGPT ou Claude', properties: ['openFile'], filters: [{ name: 'Export (.zip ou conversations.json)', extensions: ['zip', 'json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  try {
    if ((await fs.promises.stat(file)).size > 400 * 1024 * 1024) return { ok: false, error: 'Fichier trop volumineux (400 Mo maximum).' };
    if (/\.json$/i.test(file)) return { ok: true, name: path.basename(file), text: await fs.promises.readFile(file, 'utf8') };
    const JSZip = require('jszip');
    const zip = await JSZip.loadAsync(await fs.promises.readFile(file));
    const entry = Object.values(zip.files).find((f) => /(^|\/)conversations\.json$/i.test(f.name));
    if (!entry) return { ok: false, error: 'Aucun fichier conversations.json dans cette archive.' };
    return { ok: true, name: path.basename(file), text: await entry.async('string') };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});

ipcMain.handle('fs:pickFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('fs:reveal', (_e, p) => shell.showItemInFolder(p));

/* Partage d'agents et de savoir-faire (fichier .clara.json choisi par l'utilisateur) */
ipcMain.handle('share:save', async (_e, name, text) => {
  const safe = String(name || 'Partage CLARA').replace(/[\\/:*?"<>|]/g, '').slice(0, 80);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `${safe}.clara.json`), filters: [{ name: 'Partage CLARA', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, String(text || ''), 'utf8');
  return r.filePath;
});
ipcMain.handle('share:open', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Partage CLARA', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const st = fs.statSync(r.filePaths[0]);
  if (st.size > 2 * 1024 * 1024) return { ok: false, error: 'Fichier trop volumineux (2 Mo maximum).' };
  return { ok: true, text: fs.readFileSync(r.filePaths[0], 'utf8') };
});

/* Photos retrouvables par description : liste des images d'un dossier (récursif) et vignettes (lecture seule). */
const PHOTO_RE = /\.(jpe?g|png|webp|bmp|gif)$/i;
ipcMain.handle('photos:list', async (_e, dir) => {
  const out = [];
  const walk = async (d, depth) => {
    if (out.length >= 20000 || depth > 8) return;
    for (const e of await fs.promises.readdir(d, { withFileTypes: true }).catch(() => [])) {
      if (e.name.startsWith('.') || e.name.startsWith('$')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p, depth + 1);
      else if (e.isFile() && PHOTO_RE.test(e.name)) {
        try { const st = await fs.promises.stat(p); if (st.size > 8 * 1024) out.push({ path: p, mtime: Math.round(st.mtimeMs), size: st.size }); } catch { /* ignoré */ }
      }
    }
  };
  if (dir && fs.existsSync(dir)) await walk(dir, 0);
  return out;
});
ipcMain.handle('photos:thumb', async (_e, p, size = 224) => {
  try {
    if (!PHOTO_RE.test(String(p)) || !fs.existsSync(p)) return null;
    let img = await nativeImage.createThumbnailFromPath(p, { width: size, height: size }).catch(() => null);
    if (!img || img.isEmpty()) img = nativeImage.createFromPath(p);
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize();
    if (Math.max(width, height) > size) img = img.resize(width >= height ? { width: size } : { height: size });
    return 'data:image/jpeg;base64,' + img.toJPEG(82).toString('base64');
  } catch { return null; }
});

/* ------------------------------------------------------------------ */
/* Web (optionnel, désactivé par défaut)                               */
/* ------------------------------------------------------------------ */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const decodeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
const htmlToText = (html) => decodeHtml(html
  .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
  .replace(/<[^>]+>/g, ' '))
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();

/** Adresses du PC, du réseau local ou réservées. BlockList reconnaît aussi l'IPv4 écrite en IPv6 (::ffff:7f00:1 = 127.0.0.1). */
const PRIVATE_NETS = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) PRIVATE_NETS.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 96], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE_NETS.addSubnet(a, p, 'ipv6'); // ::/96 : IPv4 « compatible » (::7f00:1)
const isPrivateIp = (ip) => PRIVATE_NETS.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');
/** Adresse Internet publique, sinon erreur : une page ou un mail piégé ne doit pas faire lire le compagnon, Strata ou la box. */
// Limite connue : le nom est résolu ici puis de nouveau par fetch ; un serveur DNS hostile peut changer de réponse entre les deux.
async function publicUrl(raw) {
  const u = new URL(String(raw));
  if (!/^https?:$/.test(u.protocol)) throw new Error('URL invalide');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((r) => r.address);
  if (!ips.length || ips.some(isPrivateIp)) throw new Error('Adresse de ce PC ou du réseau local : lecture refusée.');
  return u.href;
}
/** Lecture d'une page publique ; chaque redirection est vérifiée de la même façon. */
async function fetchPublic(url, opts = {}) {
  let href = await publicUrl(url);
  for (let hop = 0; hop < 6; hop++) {
    const r = await fetch(href, { ...opts, redirect: 'manual' });
    const next = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!next) return r;
    href = await publicUrl(new URL(next, href).href);
  }
  throw new Error('Trop de redirections');
}

ipcMain.handle('web:fetch', async (_e, url) => {
  try {
    const r = await fetchPublic(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    const html = await r.text();
    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || url;
    return { ok: true, title: decodeHtml(title.trim()), text: htmlToText(html).slice(0, 12000) };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});

// Bing (page de résultats publique), avec Wikipédia en secours.
function bingTarget(url) {
  const u = url.match(/[?&]u=a1([^&]+)/);
  if (!u) return url;
  try { return Buffer.from(u[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch { return url; }
}

async function searchBing(q) {
  const r = await fetch('https://www.bing.com/search?setlang=fr&cc=FR&q=' + encodeURIComponent(q), {
    headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR,fr;q=0.9' }, signal: AbortSignal.timeout(15000),
  });
  const html = await r.text();
  const results = [];
  const re = /<li class="b_algo"[\s\S]*?<h2[^>]*><a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(html)) && results.length < 6) {
    results.push({ url: bingTarget(decodeHtml(m[1])), title: htmlToText(m[2]), snippet: htmlToText(m[3]) });
  }
  return results;
}

async function searchWikipedia(q) {
  const r = await fetch('https://fr.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=5&srsearch=' + encodeURIComponent(q), {
    headers: { 'User-Agent': 'CLARA-Genesis/1.0' }, signal: AbortSignal.timeout(15000),
  });
  const j = await r.json();
  return (j.query?.search || []).map((s) => ({
    url: 'https://fr.wikipedia.org/wiki/' + encodeURIComponent(s.title.replace(/ /g, '_')),
    title: s.title + ' — Wikipédia',
    snippet: htmlToText(s.snippet),
  }));
}

ipcMain.handle('web:search', async (_e, q) => {
  try {
    let results = await searchBing(q).catch(() => []);
    if (!results.length) results = await searchWikipedia(q);
    return { ok: true, results };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});

/* ------------------------------------------------------------------ */
/* Outils système                                                      */
/* ------------------------------------------------------------------ */
ipcMain.handle('sys:info', async () => {
  const [osInfo, cpu, mem, gfx, sys] = await Promise.all([
    si.osInfo().catch(() => ({})), si.cpu().catch(() => ({})), si.mem().catch(() => ({})),
    si.graphics().catch(() => ({ controllers: [] })), si.system().catch(() => ({})),
  ]);
  return {
    os: `${osInfo.distro || 'Windows'} ${osInfo.release || ''} (${osInfo.arch || ''})`,
    host: osInfo.hostname,
    machine: [sys.manufacturer, sys.model].filter(Boolean).join(' '),
    cpu: `${cpu.manufacturer || ''} ${cpu.brand || ''} — ${cpu.physicalCores || '?'} cœurs / ${cpu.cores || '?'} threads`,
    ram: mem.total ? (mem.total / 1024 ** 3).toFixed(1) + ' Go' : '—',
    gpu: gfx.controllers.map((c) => `${c.model}${c.vram ? ` (${Math.round(c.vram / 1024)} Go)` : ''}`).join(', ') || '—',
    uptime: Math.round(os.uptime() / 3600) + ' h',
  };
});

ipcMain.handle('sys:processes', async () => {
  const p = await si.processes();
  const total = os.totalmem();
  return p.list
    .filter((x) => x.name && x.pid > 4)
    .sort((a, b) => b.cpu - a.cpu || b.memRss - a.memRss)
    .slice(0, 14)
    .map((x) => ({ pid: x.pid, name: x.name, cpu: +x.cpu.toFixed(1), mem: +((x.memRss * 1024 / total) * 100).toFixed(1) }));
});

async function dirSize(dir, depth = 0) {
  let total = 0, count = 0;
  if (depth > 6) return { total, count };
  let entries = [];
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return { total, count }; }
  for (const d of entries) {
    const full = path.join(dir, d.name);
    try {
      if (d.isDirectory()) { const s = await dirSize(full, depth + 1); total += s.total; count += s.count; }
      else { total += (await fs.promises.stat(full)).size; count++; }
    } catch { /* ignoré */ }
  }
  return { total, count };
}

ipcMain.handle('tools:tempSize', () => dirSize(os.tmpdir()));

// Supprime uniquement les fichiers temporaires de l'utilisateur, non verrouillés, vieux de plus de 24 h.
ipcMain.handle('tools:tempClean', async () => {
  const limit = Date.now() - 24 * 3600 * 1000;
  let freed = 0, removed = 0;
  const walk = async (dir, depth = 0) => {
    if (depth > 6) return;
    let entries = [];
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const d of entries) {
      const full = path.join(dir, d.name);
      try {
        if (d.isDirectory()) {
          await walk(full, depth + 1);
          await fs.promises.rmdir(full).catch(() => {});
        } else {
          const st = await fs.promises.stat(full);
          if (st.mtimeMs < limit) { await fs.promises.unlink(full); freed += st.size; removed++; }
        }
      } catch { /* fichier en cours d'utilisation : ignoré */ }
    }
  };
  await walk(os.tmpdir());
  return { freed, removed };
});

const LAUNCHERS = {
  notepad: ['notepad.exe'], calc: ['calc.exe'], explorer: ['explorer.exe'], taskmgr: ['taskmgr.exe'],
  control: ['control.exe'], paint: ['mspaint.exe'], cmd: ['cmd.exe', ['/k', 'cd /d %USERPROFILE%']], snip: ['snippingtool.exe'],
};
ipcMain.handle('tools:launch', async (_e, id) => {
  if (id.startsWith('ms-settings:')) return shell.openExternal(id).then(() => true, () => false);
  const l = LAUNCHERS[id];
  if (!l) return false;
  // Vrai seulement si le programme a démarré : sinon CLARA dirait « ouvert » à tort
  return new Promise((resolve) => {
    let child;
    try { child = spawn(l[0], l[1] || [], { detached: true, stdio: 'ignore', shell: id === 'cmd' }); } catch (e) { logError('application', `${id} : ${e.message}`); resolve(false); return; }
    child.once('spawn', () => { child.unref(); resolve(true); });
    child.once('error', (e) => { logError('application', `${id} : ${e.message}`); resolve(false); });
  });
});

/* ------------------------------------------------------------------ */
/* Sécurité & données                                                  */
/* ------------------------------------------------------------------ */
function ps(command) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { timeout: 20000, windowsHide: true },
      (err, stdout) => resolve(err ? null : stdout));
  });
}

ipcMain.handle('sec:status', async () => {
  const [def, fw] = await Promise.all([
    ps('Get-MpComputerStatus | Select-Object AntivirusEnabled,RealTimeProtectionEnabled,AntivirusSignatureLastUpdated,QuickScanEndTime | ConvertTo-Json'),
    ps('Get-NetFirewallProfile | Select-Object Name,Enabled | ConvertTo-Json'),
  ]);
  const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
  const d = parse(def);
  const f = parse(fw);
  const msDate = (v) => (typeof v === 'string' && /Date\((\d+)\)/.test(v) ? +v.match(/Date\((\d+)\)/)[1] : v ? Date.parse(v) : null);
  return {
    defender: d ? { av: !!d.AntivirusEnabled, realtime: !!d.RealTimeProtectionEnabled, signatures: msDate(d.AntivirusSignatureLastUpdated), lastScan: msDate(d.QuickScanEndTime) } : null,
    firewall: f ? (Array.isArray(f) ? f : [f]).map((p) => ({ name: p.Name, enabled: p.Enabled === 1 || p.Enabled === true || p.Enabled === 'True' })) : null,
    aiLocal: !cloud.isCloud(readStore().settings?.model),
    dataPath: dataDir(),
    dataSize: (fs.existsSync(storeFile()) ? fs.statSync(storeFile()).size : 0)
      + (fs.existsSync(bigDir()) ? fs.readdirSync(bigDir()).reduce((s, f) => s + fs.statSync(path.join(bigDir(), f)).size, 0) : 0),
    encrypted: canEncrypt(),
  };
});

ipcMain.handle('store:export', async () => {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), `clara-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`),
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (r.canceled) return null;
  // Export en clair : jamais les secrets (clés d'accès, phrases secrètes, certificat, code du compagnon)
  const data = Object.fromEntries(Object.entries(allData()).filter(([k]) => !SECRET_KEYS.has(k)));
  fs.writeFileSync(r.filePath, JSON.stringify(data, null, 2), 'utf8');
  return r.filePath;
});

ipcMain.handle('store:import', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled) return false;
  const data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
  if (typeof data !== 'object' || Array.isArray(data)) throw new Error('Fichier de sauvegarde invalide');
  makeBackup('avant-restauration');
  replaceAll(withLocalSecrets(data)); // l'export n'a pas les secrets : sans eux, Telegram, le compagnon et les modèles en ligne s'arrêteraient
  return true;
});

ipcMain.handle('store:wipe', () => {
  replaceAll({});
  fs.rmSync(backupDir(), { recursive: true, force: true }); // « tout effacer » efface aussi les sauvegardes
  for (const f of ['banner.img']) fs.rmSync(path.join(dataDir(), f), { force: true });
  return true;
});

ipcMain.on('app:reload', () => win?.reload());

/* ------------------------------------------------------------------ */
/* Téléchargements (lancés uniquement par un clic de l'utilisateur)    */
/* ------------------------------------------------------------------ */
async function download(url, dest, onProgress) {
  const r = await fetch(url, { headers: { 'User-Agent': 'CLARA-Genesis/1.1' } });
  if (!r.ok) throw new Error(`Téléchargement impossible (${r.status}) : ${url}`);
  const total = Number(r.headers.get('content-length')) || 0;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  const out = fs.createWriteStream(tmp);
  let loaded = 0;
  for await (const chunk of r.body) {
    loaded += chunk.length;
    if (!out.write(chunk)) await new Promise((res) => out.once('drain', res));
    onProgress?.(loaded, total);
  }
  await new Promise((res, rej) => out.end((e) => (e ? rej(e) : res())));
  fs.renameSync(tmp, dest);
}

/* ------------------------------------------------------------------ */
/* Voix neuronale locale : Piper                                       */
/* ------------------------------------------------------------------ */
const PIPER_URL = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip';
const VOICE_BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/fr/fr_FR';
const PIPER_VOICES = {
  'fr_FR-siwis-medium': 'siwis/medium',
  'fr_FR-upmc-medium': 'upmc/medium',
  'fr_FR-tom-medium': 'tom/medium',
};
const piperDir = () => path.join(dataDir(), 'piper');
const piperExe = () => path.join(piperDir(), 'piper', 'piper.exe');
const voicePath = (id) => path.join(piperDir(), 'voices', id + '.onnx');

ipcMain.handle('tts:status', () => ({
  engine: fs.existsSync(piperExe()),
  voices: Object.keys(PIPER_VOICES).filter((id) => fs.existsSync(voicePath(id)) && fs.existsSync(voicePath(id) + '.json')),
}));

ipcMain.handle('tts:install', async (e, voiceId) => {
  const send = (p) => e.sender.send('tts:progress', p);
  try {
    if (!PIPER_VOICES[voiceId]) throw new Error('Voix inconnue');
    if (!fs.existsSync(piperExe())) {
      const zip = path.join(piperDir(), 'piper.zip');
      await download(PIPER_URL, zip, (l, t) => send({ step: 'Moteur Piper', loaded: l, total: t }));
      send({ step: 'Décompression…' });
      await new Promise((res, rej) => execFile('powershell.exe', ['-NoProfile', '-Command',
        `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${piperDir()}' -Force`], { windowsHide: true }, (err) => (err ? rej(err) : res())));
      fs.rmSync(zip, { force: true });
    }
    const base = `${VOICE_BASE}/${PIPER_VOICES[voiceId]}/${voiceId}.onnx`;
    if (!fs.existsSync(voicePath(voiceId) + '.json')) await download(base + '.json', voicePath(voiceId) + '.json');
    if (!fs.existsSync(voicePath(voiceId))) await download(base, voicePath(voiceId), (l, t) => send({ step: 'Voix', loaded: l, total: t }));
    send({ step: 'Terminé', done: true });
    return { ok: true };
  } catch (err) {
    send({ step: 'Erreur', error: String(err.message || err) });
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('tts:speak', async (_e, text, voiceId, rate = 1) => {
  if (!fs.existsSync(piperExe()) || !fs.existsSync(voicePath(voiceId))) return { ok: false, error: 'Voix Piper non installée' };
  const out = path.join(os.tmpdir(), `clara-tts-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
  return new Promise((resolve) => {
    const p = spawn(piperExe(), ['--model', voicePath(voiceId), '--output_file', out, '--length_scale', String((1 / (Number(rate) || 1)).toFixed(2)), '--sentence_silence', '0.15'],
      { cwd: path.dirname(piperExe()), windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => resolve({ ok: false, error: e.message }));
    p.on('close', (code) => {
      if (code !== 0 || !fs.existsSync(out)) return resolve({ ok: false, error: err.slice(-300) || 'Piper a échoué' });
      const wav = fs.readFileSync(out).toString('base64');
      fs.rmSync(out, { force: true });
      resolve({ ok: true, wav });
    });
    p.stdin.end(text, 'utf8');
  });
});

/* ------------------------------------------------------------------ */
/* Maison connectée : Home Assistant (API REST locale)                 */
/* ------------------------------------------------------------------ */
function haConf() {
  const h = readStore().settings?.ha || {};
  if (!h.url || !h.token) throw new Error('Home Assistant non configuré');
  return { url: h.url.replace(/\/$/, ''), headers: { Authorization: `Bearer ${h.token}`, 'Content-Type': 'application/json' } };
}
ipcMain.handle('ha:states', async () => {
  try {
    const c = haConf();
    const r = await fetch(`${c.url}/api/states`, { headers: c.headers, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const all = await r.json();
    const domains = ['light', 'switch', 'fan', 'cover', 'scene', 'script', 'climate', 'media_player', 'lock', 'input_boolean'];
    return { ok: true, entities: all.filter((s) => domains.includes(s.entity_id.split('.')[0])).map((s) => ({
      id: s.entity_id, domain: s.entity_id.split('.')[0], name: s.attributes.friendly_name || s.entity_id, state: s.state,
    })) };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});
/** Compteurs d'énergie cumulés (kWh, Wh, MWh) de Home Assistant. Lecture seule. */
ipcMain.handle('ha:energy', async () => {
  try {
    const c = haConf();
    const r = await fetch(`${c.url}/api/states`, { headers: c.headers, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const unit = { kWh: 1, Wh: 0.001, MWh: 1000 };
    return { ok: true, sensors: (await r.json()).filter((s) => s.entity_id.startsWith('sensor.') && s.attributes?.device_class === 'energy' && unit[s.attributes.unit_of_measurement] && /^total/.test(s.attributes.state_class || 'total') && s.state !== '' && Number.isFinite(Number(s.state)))
      .map((s) => ({ id: s.entity_id, name: s.attributes.friendly_name || s.entity_id, kwh: Number(s.state) * unit[s.attributes.unit_of_measurement] })).slice(0, 60) };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle('ha:call', async (_e, domain, service, entityId) => {
  try {
    const c = haConf();
    const svcDomain = ['scene', 'script'].includes(domain) ? domain : domain === 'cover' ? 'cover' : 'homeassistant';
    const svc = domain === 'scene' || domain === 'script' ? 'turn_on'
      : domain === 'cover' ? ({ turn_on: 'open_cover', turn_off: 'close_cover', toggle: 'toggle' }[service]) : service;
    const r = await fetch(`${c.url}/api/services/${svcDomain}/${svc}`, { method: 'POST', headers: c.headers, body: JSON.stringify({ entity_id: entityId }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});

/* ------------------------------------------------------------------ */
/* Calendriers (fichiers et abonnements iCal / .ics)                   */
/* ------------------------------------------------------------------ */
ipcMain.handle('cal:fetch', async (_e, url) => {
  try {
    const r = await fetch(url.replace(/^webcal:/i, 'https:'), { headers: { 'User-Agent': 'CLARA-Genesis/1.1' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { ok: true, text: await r.text() };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});
// Envoie des événements vers le calendrier de l'utilisateur : fichier .ics ouvert par l'application par défaut (Outlook, Calendrier)
ipcMain.handle('cal:openIcs', async (_e, ics, name = 'evenement') => {
  const file = path.join(os.tmpdir(), `clara-${name.replace(/[^a-z0-9-]/gi, '_').slice(0, 40)}-${Date.now()}.ics`);
  fs.writeFileSync(file, ics, 'utf8');
  const err = await shell.openPath(file);
  return err ? { ok: false, error: err } : { ok: true };
});
ipcMain.handle('cal:saveIcs', async (_e, ics) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), 'agenda-clara.ics'), filters: [{ name: 'Calendrier', extensions: ['ics'] }] });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, ics, 'utf8');
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});

ipcMain.handle('cal:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Calendrier', extensions: ['ics'] }] });
  if (r.canceled) return null;
  return { name: path.basename(r.filePaths[0], '.ics'), text: fs.readFileSync(r.filePaths[0], 'utf8') };
});

/* ------------------------------------------------------------------ */
/* Bannière personnalisée (image HD choisie par l'utilisateur)         */
/* ------------------------------------------------------------------ */
const bannerFile = () => path.join(dataDir(), 'banner.img');
ipcMain.handle('banner:get', () => {
  if (!fs.existsSync(bannerFile())) return null;
  const mime = readStore().settings?.bannerMime || 'image/png';
  return `data:${mime};base64,${fs.readFileSync(bannerFile()).toString('base64')}`;
});
ipcMain.handle('banner:set', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  if (r.canceled) return null;
  fs.copyFileSync(r.filePaths[0], bannerFile());
  return path.extname(r.filePaths[0]).slice(1).toLowerCase().replace('jpg', 'jpeg');
});
ipcMain.handle('banner:reset', () => { fs.rmSync(bannerFile(), { force: true }); return true; });

/* ------------------------------------------------------------------ */
/* Démarrage                                                            */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Mises à jour automatiques (version installée uniquement)            */
/* Source : les « releases » d'un dépôt GitHub configuré par           */
/* l'utilisateur (Paramètres › Windows).                               */
/* ------------------------------------------------------------------ */
let updater = null;
function getUpdater() {
  if (updater || !app.isPackaged) return updater;
  updater = require('electron-updater').autoUpdater;
  updater.autoDownload = false; // téléchargement seulement après le clic de l'utilisateur (taille annoncée)
  updater.autoInstallOnAppQuit = true;
  const send = (state, extra = {}) => win?.webContents.send('update:state', { state, ...extra });
  updater.on('checking-for-update', () => send('checking'));
  let notified = '';
  updater.on('update-available', (i) => {
    if (notified !== i.version && Notification.isSupported()) {
      notified = i.version;
      const n = new Notification({ title: 'Mise à jour de CLARA', body: `La version ${i.version} est disponible. Réglages › Windows pour la télécharger.` });
      n.on('click', () => showMain('settings'));
      n.show();
    }
  });
  updater.on('update-available', (i) => send('available', { version: i.version, size: (i.files || []).reduce((t, x) => t + (x.size || 0), 0), notes: typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, ' ').slice(0, 600) : '' }));
  updater.on('update-not-available', () => send('none', { version: app.getVersion() }));
  updater.on('download-progress', (p) => send('downloading', { percent: Math.round(p.percent) }));
  updater.on('update-downloaded', (i) => send('ready', { version: i.version }));
  updater.on('error', (e) => { logError('mises à jour', e.message); send('error', { error: e.message }); });
  return updater;
}
async function checkUpdates() {
  const s = readStore().settings?.updates || {};
  if (!app.isPackaged) return { ok: false, error: 'Les mises à jour ne concernent que la version installée.' };
  if (!s.owner || !s.repo) return { ok: false, error: 'Indiquez le dépôt GitHub des mises à jour.' };
  const u = getUpdater();
  const token = getKey('updateToken');
  u.setFeedURL({ provider: 'github', owner: s.owner, repo: s.repo, ...(token ? { private: true, token } : {}) });
  try { await u.checkForUpdates(); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
}
ipcMain.handle('update:check', () => checkUpdates());
ipcMain.handle('update:version', () => ({ version: app.getVersion(), packaged: app.isPackaged }));
ipcMain.on('update:install', () => { quitting = true; getUpdater()?.quitAndInstall(); });
ipcMain.handle('update:download', async () => {
  const u = getUpdater();
  if (!u) return { ok: false, error: 'Les mises à jour ne concernent que la version installée.' };
  try { await u.downloadUpdate(); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
});
// Jeton GitHub (dépôt privé) : gardé dans le processus principal, l'interface ne sait que s'il existe.
ipcMain.handle('update:token', (_e, token) => {
  if (token !== undefined) setKey('updateToken', String(token || '').trim() || undefined);
  return { hasToken: !!getKey('updateToken') };
});

/* Services : compagnon mobile, synchronisation entre PC, mails */
extrasCtx = { ipcMain, getKey, setKey, readStore, getWin: () => win, dataDir, logError, allData, replaceAll, shell, makeBackup, withLocalSecrets };
const extras = require('./extras.cjs')(extrasCtx);
cloud = require('./cloud.cjs')({ ipcMain, getKey, setKey, logError });
strata = require('./strata.cjs')({ ipcMain, getKey, setKey, logError, toMessages: (body) => cloud._toOpenAI('strata', body), launch: (f) => spawn(f, [], { detached: true, stdio: 'ignore' }).unref() });
require('./weather.cjs')({ ipcMain, getKey });
require('./forms.cjs')({ ipcMain, dialog, getWin: () => win, app, shell });
require('./makers.cjs')({ ipcMain, dialog, app, shell, getKey, getWin: () => win, logError, extractDoc });
require('./pccare.cjs')({
  ipcMain, app, shell, getKey, setKey, logError, si,
  notify: (title, body, page) => {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, icon: fs.existsSync(iconPath()) ? iconPath() : undefined });
    n.on('click', () => showMain(page));
    n.show();
  },
});
const agentic = require('./agentic.cjs')({ ipcMain, app, dialog, shell, getKey, setKey, getWin: () => win, logError, extractDoc });
const telegram = require('./telegram.cjs')({ ipcMain, getKey, setKey, getWin: () => win, logError, dataDir });
const desk = require('./desk.cjs')({ ipcMain, clipboard: require('electron').clipboard, nativeImage, dialog, shell, getKey, setKey, getWin: () => win, logError });
const discord = require('./discord.cjs')({ ipcMain, getKey, setKey, getWin: () => win, logError, dataDir });
const chatterbox = require('./chatterbox.cjs')({ ipcMain, dataDir, logError, dialog, getWin: extrasCtx.getWin, piper: { exe: piperExe, voice: voicePath } });

app.setAppUserModelId('com.clara.genesis.local');
app.whenReady().then(() => {
  createWindow();
  createTray();
  applySettings(readStore().settings || {});
  setTimeout(dailyBackup, 20000);
  // Vérification des mises à jour au démarrage puis toutes les 6 h (si un dépôt est configuré)
  if (app.isPackaged) { setTimeout(() => readStore().settings?.updates?.auto !== false && checkUpdates(), 60000); setInterval(() => readStore().settings?.updates?.auto !== false && checkUpdates(), 6 * 3600 * 1000); }
  setInterval(dailyBackup, 3 * 3600 * 1000);
  // Batterie / secteur : l'interface passe en mode économie d'énergie sur batterie.
  const { powerMonitor } = require('electron');
  const sendPower = (v) => BrowserWindow.getAllWindows().forEach((w) => !w.isDestroyed() && w.webContents.send('power:changed', v));
  powerMonitor.on('on-battery', () => sendPower(true));
  powerMonitor.on('on-ac', () => sendPower(false));
});
ipcMain.handle('sys:idle', () => { try { return require('electron').powerMonitor.getSystemIdleTime(); } catch { return 0; } });
let awakeId = null;
ipcMain.handle('sys:keepAwake', (_e, on) => {
  const { powerSaveBlocker } = require('electron');
  if (on && awakeId == null) awakeId = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && awakeId != null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
  return awakeId != null;
});
// Affichage calculé par le processeur (pas de carte graphique, pilote refusé, bureau à distance) : l'interface s'allège
ipcMain.handle('power:weak', () => { try { return !/^enabled/.test(app.getGPUFeatureStatus().gpu_compositing || 'enabled'); } catch { return false; } });
ipcMain.handle('power:get', () => { try { return require('electron').powerMonitor.isOnBatteryPower(); } catch { return false; } });
app.on('before-quit', () => { quitting = true; flushAll(); chatterbox.stop(); agentic.stopAll(); discord.stop(); desk.stop(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (!tray) app.quit(); });
