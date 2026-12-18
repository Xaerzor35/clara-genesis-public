// Services « au-delà du PC » : compagnon mobile (Wi-Fi local), synchronisation chiffrée entre PC, mails (IMAP, lecture seule).
const http = require('http');
const https = require('https');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Code d'accès du compagnon : 6 à 8 chiffres (un code plus court se devine trop vite sur le Wi-Fi). */
const pinValid = (pin) => /^\d{6,8}$/.test(String(pin));
const LOGIN_MAX_FAILS = 10;
const LOGIN_WINDOW = 3600000; // une heure
const recentFails = (fails, now) => fails.filter((t) => now - t < LOGIN_WINDOW);
/** Verrou global, toutes adresses confondues : 10 codes faux en une heure suspendent toute connexion par code. */
const loginLocked = (fails, now = Date.now()) => recentFails(fails, now).length >= LOGIN_MAX_FAILS;

module.exports = function initExtras(ctx) {
  const { ipcMain, getKey, setKey, readStore, getWin, dataDir, logError, allData, replaceAll, shell, makeBackup, withLocalSecrets } = ctx;
  const sha = (s) => crypto.createHash('sha256').update('clara-genesis:' + s).digest('hex');

  /* ================================================================ */
  /* 1. Compagnon mobile : page Web servie sur le réseau local          */
  /* ================================================================ */
  let server = null;
  let serverPort = null;
  const tokens = new Map(); // jeton → expiration
  const attempts = new Map(); // ip → [horodatages]
  let loginFails = []; // échecs de code, toutes adresses (verrou global)
  const pendingAsks = new Map();

  let serverScheme = 'http';
  const pairings = new Map(); // code de jumelage (QR) → expiration
  const lanIps = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  const lanUrls = (port) => lanIps().map((ip) => `${serverScheme}://${ip}:${port}`);

  /** Certificat HTTPS local, généré une fois et conservé (chiffré avec le reste des données). */
  /* Certificat du compagnon, signé par l'autorité locale de CLARA (voir localca.cjs) : une fois l'autorité
     installée sur le téléphone, la connexion est reconnue comme sûre et toute usurpation est refusée. */
  const localca = require('./localca.cjs');
  async function getCA() {
    let ca = getKey('companionCA');
    if (!ca?.cert) { ca = await localca.createCA(); setKey('companionCA', ca); }
    return ca;
  }
  async function getCert() {
    const ca = await getCA();
    let c = getKey('companionCert');
    // Ancien certificat auto-signé, adresse du PC changée ou expiration proche : on en signe un nouveau
    if (!c?.cert || c.caFingerprint !== ca.fingerprint || localca.needsReissue(c, lanIps())) {
      c = { ...(await localca.issueServer(ca, lanIps(), os.hostname())), caFingerprint: ca.fingerprint, fingerprint: ca.fingerprint };
      setKey('companionCert', c);
    }
    return c;
  }

  const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const body = (req) => new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
  });
  const uid = () => crypto.randomBytes(6).toString('hex');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  function summary() {
    const s = readStore().settings || {};
    const fam = getKey('family') || {};
    return {
      userName: s.userName || 'vous',
      tasks: (getKey('tasks') || []).filter((t) => !t.done).slice(0, 30).map((t) => ({ id: t.id, title: t.title })),
      late: (getKey('tasks') || []).filter((t) => !t.done && t.due && t.due < today()).length,
      shopping: (fam.shopping || []).map((x) => ({ id: x.id, name: x.name, done: !!x.done })),
      agenda: (getKey('agenda') || []).concat(getKey('calEvents') || []).filter((a) => a.date === today()).sort((a, b) => a.time.localeCompare(b.time)).map((a) => ({ time: a.time, title: a.title })),
      reminders: (getKey('reminders') || []).filter((r) => !r.fired).sort((a, b) => a.at.localeCompare(b.at)).slice(0, 10).map((r) => ({ at: r.at, title: r.title })),
    };
  }

  const iconCache = {};
  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const ip = req.socket.remoteAddress;
    // Certificat de l'autorité locale, à installer sur le téléphone (public : il ne contient aucune clé privée)
    if (req.method === 'GET' && url.pathname === '/clara-ca.crt') {
      const ca = await getCA();
      res.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="CLARA-reseau-local.crt"', 'Cache-Control': 'no-store' });
      return res.end(localca.caDer(ca));
    }
    // Application installable (PWA) : manifeste, icônes, service worker minimal.
    if (req.method === 'GET' && url.pathname === '/manifest.webmanifest') {
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
      return res.end(JSON.stringify({
        name: 'CLARA — compagnon', short_name: 'CLARA', lang: 'fr', start_url: '/', scope: '/', display: 'standalone',
        background_color: '#0b0e11', theme_color: '#0b0e11', description: 'Votre assistante CLARA, depuis le téléphone (réseau local).',
        icons: [192, 512].map((s) => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any maskable' })),
      }));
    }
    const ico = /^\/(?:icon-(\d+)|apple-touch-icon)\.png$/.exec(url.pathname);
    if (req.method === 'GET' && ico) {
      const size = Number(ico[1]) || 180;
      if (![180, 192, 512].includes(size)) { res.writeHead(404); return res.end(); }
      iconCache[size] ||= (() => {
        const src = fs.readFileSync(path.join(__dirname, 'icon.png'));
        try { return require('electron').nativeImage.createFromBuffer(src).resize({ width: size, height: size, quality: 'best' }).toPNG(); } catch { return src; }
      })();
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400' });
      return res.end(iconCache[size]);
    }
    // Portraits « humeurs » de CLARA (charte 2.0), servis depuis l'interface compilée. Nom contrôlé : lettres seulement.
    const mood = /^\/mood\/([a-z]+)\.webp$/.exec(url.pathname);
    if (req.method === 'GET' && mood) {
      const file = [path.join(__dirname, '..', 'dist', 'assets', 'clara', `mood-${mood[1]}.webp`), path.join(__dirname, '..', 'public', 'assets', 'clara', `mood-${mood[1]}.webp`)].find((p) => fs.existsSync(p));
      if (!file) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'max-age=86400' });
      return res.end(fs.readFileSync(file));
    }
    if (req.method === 'GET' && url.pathname === '/sw.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      // Pas de cache hors ligne : les données restent sur le PC. Le service worker sert seulement à rendre l'appli installable.
      return res.end("self.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));\n"
        + "self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow('/')))); });\n"
        + "self.addEventListener('fetch', (e) => e.respondWith(fetch(e.request).catch(() => new Response('<h1 style=\"font-family:sans-serif;color:#ff8a00;background:#0b0e11\">CLARA est injoignable : le PC est-il allumé et sur le même Wi-Fi ?</h1>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))));\n");
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(__dirname, 'companion.html')));
    }
    if (url.pathname === '/api/login' && req.method === 'POST') {
      const now = Date.now();
      const list = (attempts.get(ip) || []).filter((t) => now - t < 60000);
      if (list.length >= 5) return json(res, 429, { error: 'Trop de tentatives, réessayez dans une minute.' });
      attempts.set(ip, [...list, now]);
      if (loginLocked(loginFails, now)) return json(res, 429, { error: 'Trop de codes faux : connexion par code suspendue une heure. Utilisez le QR code depuis le PC.' });
      const { pin } = await body(req);
      const expected = getKey('companionPin');
      if (!expected || sha(String(pin || '')) !== expected) {
        loginFails = [...recentFails(loginFails, now), now];
        return json(res, 401, { error: 'Code incorrect' });
      }
      const token = crypto.randomBytes(24).toString('hex');
      tokens.set(token, now + 30 * 86400000);
      return json(res, 200, { token });
    }
    if (url.pathname === '/api/pair' && req.method === 'POST') {
      // Jumelage par QR code : code à usage unique, valable 10 minutes
      const { code } = await body(req);
      const exp = pairings.get(String(code || ''));
      if (!exp || exp < Date.now()) return json(res, 401, { error: 'QR code expiré : générez-en un nouveau sur le PC.' });
      pairings.delete(String(code));
      const token = crypto.randomBytes(24).toString('hex');
      tokens.set(token, Date.now() + 30 * 86400000);
      return json(res, 200, { token });
    }
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!tokens.has(token) || tokens.get(token) < Date.now()) return json(res, 401, { error: 'Session expirée' });

    if (url.pathname === '/api/summary') return json(res, 200, summary());
    if (req.method !== 'POST') return json(res, 404, { error: 'Inconnu' });
    const b = await body(req);
    if (url.pathname === '/api/shopping') {
      const fam = getKey('family') || { members: [], shopping: [], menu: {} };
      let shopping = fam.shopping || [];
      if (b.name) shopping = [...shopping, { id: uid(), name: String(b.name).slice(0, 120), done: false }];
      if (b.toggle) shopping = shopping.map((x) => (x.id === b.toggle ? { ...x, done: !x.done } : x));
      if (b.clearDone) shopping = shopping.filter((x) => !x.done);
      setKey('family', { ...fam, shopping });
      return json(res, 200, summary());
    }
    if (url.pathname === '/api/tasks') {
      let tasks = getKey('tasks') || [];
      if (b.title) tasks = [{ id: uid(), title: String(b.title).slice(0, 200), done: false, created: Date.now() }, ...tasks];
      if (b.done) tasks = tasks.map((t) => (t.id === b.done ? { ...t, done: true, doneAt: Date.now() } : t));
      setKey('tasks', tasks);
      return json(res, 200, summary());
    }
    if (url.pathname === '/api/reminders' && b.title && b.at) {
      setKey('reminders', [...(getKey('reminders') || []), { id: uid(), at: new Date(b.at).toISOString(), title: String(b.title).slice(0, 200), fired: false }]);
      return json(res, 200, summary());
    }
    if (url.pathname === '/api/chat' && b.text) {
      const w = getWin();
      if (!w) return json(res, 503, { error: 'CLARA n’est pas prête' });
      const id = uid();
      const answer = await new Promise((resolve) => {
        const t = setTimeout(() => { pendingAsks.delete(id); resolve('Désolée, la réponse a pris trop de temps.'); }, 180000);
        pendingAsks.set(id, (text) => { clearTimeout(t); resolve(text); });
        w.webContents.send('remote:ask', { id, text: String(b.text).slice(0, 4000) });
      });
      return json(res, 200, { answer });
    }
    return json(res, 404, { error: 'Inconnu' });
  }
  ipcMain.on('remote:answer', (_e, id, text) => { pendingAsks.get(id)?.(text); pendingAsks.delete(id); });

  let applying = Promise.resolve();
  function applyCompanion(s = {}) {
    applying = applying.then(() => applyCompanionNow(s)).catch((e) => logError('compagnon', e.message));
    return applying;
  }
  async function applyCompanionNow(s) {
    // Le code est rangé dans sa propre clé (« companionPin ») : l'interface ne peut pas l'écraser en enregistrant ses réglages.
    const want = s.companionEnabled && getKey('companionPin') ? Number(s.companionPort) || 8765 : null;
    const scheme = s.companionHttps === false ? 'http' : 'https';
    if (want === serverPort && scheme === serverScheme) return;
    if (server) { await new Promise((r) => server.close(r)); server = null; serverPort = null; tokens.clear(); }
    if (!want) return;
    const handler = (req, res) => handle(req, res).catch((e) => { logError('compagnon', e.message); json(res, 500, { error: 'Erreur' }); });
    if (scheme === 'https') {
      const c = await getCert();
      server = https.createServer({ key: c.key, cert: c.cert }, handler);
    } else {
      server = http.createServer(handler);
    }
    serverScheme = scheme;
    server.on('error', (e) => { logError('compagnon', e.message); server = null; serverPort = null; });
    await new Promise((r) => server.listen(want, '0.0.0.0', () => { serverPort = want; r(); }));
    if (scheme === 'https') {
      clearInterval(certTimer);
      certTimer = setInterval(async () => {
        const cur = getKey('companionCert');
        if (server?.setSecureContext && localca.needsReissue(cur, lanIps())) { const c = await getCert(); server.setSecureContext({ key: c.key, cert: c.cert }); }
      }, 10 * 60000);
    }
  }
  let certTimer = null;
  ipcMain.handle('companion:status', () => ({
    running: !!server && !!serverPort, urls: serverPort ? lanUrls(serverPort) : [], hasPin: !!getKey('companionPin'),
    https: serverScheme === 'https', fingerprint: serverScheme === 'https' ? getKey('companionCert')?.fingerprint : null,
  }));
  // QR code de jumelage : l'URL contient un code à usage unique (dans le fragment #, jamais envoyé dans les journaux)
  ipcMain.handle('companion:pair', async () => {
    if (!server || !serverPort) return { ok: false, error: 'Activez d’abord le compagnon mobile.' };
    const code = crypto.randomBytes(12).toString('hex');
    pairings.set(code, Date.now() + 10 * 60000);
    const url = `${lanUrls(serverPort)[0]}/#pair=${code}`;
    const qr = await require('qrcode').toDataURL(url, { margin: 1, width: 320, color: { dark: '#0b0e11', light: '#ffffff' } });
    return { ok: true, url, qr, expires: Date.now() + 10 * 60000 };
  });
  /** Certificat de confiance : empreinte et QR code de téléchargement pour le téléphone. */
  ipcMain.handle('companion:ca', async () => {
    const ca = await getCA();
    const port = serverPort || Number((readStore().settings || {}).companionPort) || 8765;
    const url = `https://${lanIps().find(localca.isPrivate) || lanIps()[0] || '127.0.0.1'}:${port}/clara-ca.crt`;
    const qr = await require('qrcode').toDataURL(url, { margin: 1, width: 260, color: { dark: '#0b0e11', light: '#ffffff' } });
    return { fingerprint: ca.fingerprint, url, qr, running: !!server && serverScheme === 'https' };
  });
  ipcMain.handle('companion:setPin', (_e, pin) => {
    if (!pinValid(pin)) return false;
    setKey('companionPin', sha(pin));
    loginFails = [];
    tokens.clear(); // changer le code déconnecte les téléphones
    applyCompanion(readStore().settings || {});
    return true;
  });

  /* ================================================================ */
  /* 2. Synchronisation entre PC (dossier OneDrive…), AES-256-GCM      */
  /* ================================================================ */
  const deviceId = () => {
    const f = path.join(dataDir(), 'device-id');
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(8).toString('hex'));
    return fs.readFileSync(f, 'utf8');
  };
  const syncFile = (dir) => path.join(dir, 'clara-sync.bin');
  const LOCAL_ONLY = ['syncSecret', 'mailSecret', 'syncState', 'companionPin', 'companionCert', 'usbSecret', 'usbState', 'cloudKeys', 'strataKey', 'companionCA', 'updateToken', 'organizeLog', 'diskAlertDay', 'mcpServers', 'telegramToken', 'telegramState', 'commandLog', 'discordToken', 'discordState', 'fileIndex', 'clipItems', 'workspaces', 'albumLog', 'photoMeta'];
  // Changements à envoyer : gardés sur le disque pour qu'un redémarrage ne les oublie pas.
  // Lu au premier besoin seulement : ce module se charge avant que le chiffrement de Windows soit prêt.
  let dirty = false;
  let dirtyRead = false;
  const isDirty = () => { if (!dirtyRead) { dirtyRead = true; dirty = dirty || !!state().dirty; } return dirty; };
  let syncTimer = null;
  let conflict = null;

  function encrypt(obj, pass) {
    const salt = crypto.randomBytes(16); const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(pass, salt, 32);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
    return Buffer.concat([Buffer.from('CLARASYNC1'), salt, iv, c.getAuthTag(), data]);
  }
  function decrypt(buf, pass) {
    if (buf.subarray(0, 10).toString() !== 'CLARASYNC1') throw new Error('Fichier de synchronisation invalide');
    const salt = buf.subarray(10, 26); const iv = buf.subarray(26, 38); const tag = buf.subarray(38, 54);
    const d = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(pass, salt, 32), iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(buf.subarray(54)), d.final()]).toString('utf8'));
  }
  const conf = () => {
    const s = readStore().settings || {};
    return s.syncEnabled && s.syncFolder && getKey('syncSecret') ? { dir: s.syncFolder, pass: getKey('syncSecret'), every: Number(s.syncEvery) || 10 } : null;
  };
  const state = () => getKey('syncState') || {};
  const setState = (p) => setKey('syncState', { ...state(), ...p });

  /** Tout est envoyé ou reçu : plus rien à transmettre. */
  function markClean(state) { dirty = false; setState({ ...state, dirty: false }); }
  function push() {
    const c = conf(); if (!c) return { ok: false, error: 'Synchronisation non configurée' };
    const data = allData();
    for (const k of LOCAL_ONLY) delete data[k];
    if (data.settings) data.settings = { ...data.settings, syncFolder: undefined };
    const at = Date.now();
    fs.writeFileSync(syncFile(c.dir) + '.tmp', encrypt({ device: deviceId(), host: os.hostname(), at, data }, c.pass));
    fs.renameSync(syncFile(c.dir) + '.tmp', syncFile(c.dir));
    markClean({ lastPush: at, lastSeenRemote: at });
    return { ok: true, at };
  }
  function applyRemote(remote) {
    const keep = Object.fromEntries(LOCAL_ONLY.map((k) => [k, getKey(k)]));
    const localSettings = readStore().settings || {};
    const merged = { ...remote.data, ...keep };
    merged.settings = { ...(remote.data.settings || {}), syncEnabled: localSettings.syncEnabled, syncFolder: localSettings.syncFolder, syncEvery: localSettings.syncEvery,
      shortcut: localSettings.shortcut, dictateShortcut: localSettings.dictateShortcut, clipShortcut: localSettings.clipShortcut, watchFolder: localSettings.watchFolder, watchEnabled: localSettings.watchEnabled };
    makeBackup('avant-synchro'); // la version de l'autre PC remplace tout : copie de celle-ci avant
    replaceAll(merged);
    markClean({ lastPull: Date.now(), lastSeenRemote: remote.at });
    getWin()?.webContents.reload();
  }
  function pull() {
    const c = conf(); if (!c) return { ok: false, error: 'Synchronisation non configurée' };
    if (!fs.existsSync(syncFile(c.dir))) return { ok: true, none: true };
    const remote = decrypt(fs.readFileSync(syncFile(c.dir)), c.pass);
    const st = state();
    if (remote.device === deviceId() || remote.at <= (st.lastSeenRemote || 0)) return { ok: true, upToDate: true };
    if (isDirty()) { conflict = { host: remote.host, at: remote.at }; return { ok: true, conflict }; }
    applyRemote(remote);
    return { ok: true, pulled: true };
  }
  function cycle() {
    try {
      const r = pull();
      if (!r.pulled && !r.conflict && isDirty()) push();
    } catch (e) { logError('synchronisation', e.message); }
  }
  let syncSig = '';
  function applySync() {
    const c = conf();
    const sig = c ? `${c.dir}|${c.every}|${c.pass.length}` : '';
    if (sig === syncSig) return; // rien n'a changé : on ne relance pas les minuteries
    syncSig = sig;
    clearInterval(syncTimer); syncTimer = null;
    if (!c) return;
    syncTimer = setInterval(cycle, c.every * 60000);
    setTimeout(cycle, 15000);
  }
  ctx.onLocalChange = (key) => { if (LOCAL_ONLY.includes(key) || isDirty()) return; dirty = true; setState({ dirty: true }); };
  ipcMain.handle('sync:status', () => ({ configured: !!conf(), device: os.hostname(), dirty: isDirty(), conflict, ...state() }));
  ipcMain.handle('sync:now', () => { try { const r = pull(); return r.pulled || r.conflict ? r : push(); } catch (e) { return { ok: false, error: e.message }; } });
  ipcMain.handle('sync:resolve', (_e, choice) => {
    const c = conf(); if (!c) return false;
    if (choice === 'local') push();
    else applyRemote(decrypt(fs.readFileSync(syncFile(c.dir)), c.pass));
    conflict = null;
    return true;
  });
  ipcMain.handle('sync:setSecret', (_e, pass) => { if (String(pass).length < 8) return false; setKey('syncSecret', String(pass)); setTimeout(applySync, 500); return true; });

  /* ================================================================ */
  /* 2 bis. Sauvegarde automatique sur clé USB / disque externe        */
  /* Chiffrée par phrase secrète (AES-256-GCM) : restaurable sur un    */
  /* autre PC en cas de panne, contrairement au chiffrement Windows.   */
  /* ================================================================ */
  const si = require('systeminformation');
  let usbTimer = null;
  let usbBusy = false;
  const usbDirOn = (mount) => path.join(mount.endsWith('\\') ? mount : mount + '\\', 'CLARA-Sauvegardes');

  async function listDrives() {
    const devs = await si.blockDevices().catch(() => []);
    const sysDrive = (process.env.SystemDrive || 'C:').toUpperCase();
    // Tous les lecteurs avec une lettre, sauf celui de Windows (clés USB, disques externes, seconds disques)
    return devs.filter((d) => d.mount && /^[A-Z]:/i.test(d.mount) && d.mount.toUpperCase().slice(0, 2) !== sysDrive && d.physical !== 'Network')
      .map((d) => ({ mount: d.mount.slice(0, 2).toUpperCase(), label: d.label || d.name || d.mount, id: d.uuid || d.serial || d.label || d.mount, removable: !!d.removable, size: d.size }))
      .filter((d, i, a) => a.findIndex((x) => x.mount === d.mount) === i);
  }
  async function usbBackupNow(force = false) {
    const s = readStore().settings || {};
    const pass = getKey('usbSecret');
    if (!s.usbBackup?.id || !pass) return { ok: false, error: 'Sauvegarde USB non configurée' };
    const drive = (await listDrives()).find((d) => d.id === s.usbBackup.id);
    if (!drive) return { ok: false, error: 'Disque de sauvegarde non branché' };
    const st = getKey('usbState') || {};
    if (!force && st.last && Date.now() - st.last < 20 * 3600 * 1000) return { ok: true, skipped: true };
    if (usbBusy) return { ok: true, skipped: true };
    usbBusy = true;
    try {
      const dir = usbDirOn(drive.mount);
      fs.mkdirSync(dir, { recursive: true });
      const data = allData();
      for (const k of ['usbSecret']) delete data[k];
      const file = path.join(dir, `clara-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.bin`);
      fs.writeFileSync(file, encrypt({ device: os.hostname(), at: Date.now(), data }, pass));
      // Vérification : la copie sur le disque doit se relire et se déchiffrer avec la phrase secrète
      let verified = false;
      try { verified = !!decrypt(fs.readFileSync(file), pass)?.data; } catch (e) { logError('sauvegarde USB', 'copie illisible : ' + e.message); }
      if (!verified) { fs.rmSync(file, { force: true }); return { ok: false, error: 'La copie sur la clé n’a pas pu être relue. Les anciennes sont gardées ; réessayez.' }; }
      const all = fs.readdirSync(dir).filter((f) => /^clara-.*\.bin$/.test(f)).sort();
      all.slice(0, Math.max(0, all.length - 10)).forEach((f) => fs.rmSync(path.join(dir, f), { force: true }));
      setKey('usbState', { last: Date.now(), file, drive: drive.label, verified });
      getWin()?.webContents.send('usb:done', { file, drive: drive.label });
      return { ok: true, file };
    } catch (e) {
      logError('sauvegarde USB', e.message);
      return { ok: false, error: e.message };
    } finally { usbBusy = false; }
  }
  function applyUsb(s) {
    clearInterval(usbTimer); usbTimer = null;
    if (!s.usbBackup?.enabled) return;
    usbTimer = setInterval(() => usbBackupNow(false), 2 * 60000); // vérifie toutes les 2 min si le disque est branché
    setTimeout(() => usbBackupNow(false), 20000);
  }
  let usbSig = '';
  ipcMain.handle('usb:drives', () => listDrives());
  ipcMain.handle('usb:status', () => ({ ...(getKey('usbState') || {}), hasSecret: !!getKey('usbSecret') }));
  ipcMain.handle('usb:setSecret', (_e, pass) => { if (String(pass).length < 8) return false; setKey('usbSecret', String(pass)); return true; });
  ipcMain.handle('usb:now', () => usbBackupNow(true));
  ipcMain.handle('usb:restore', async (_e, pass) => {
    const { dialog } = require('electron');
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile'], filters: [{ name: 'Sauvegarde CLARA', extensions: ['bin'] }] });
    if (r.canceled) return { ok: false, canceled: true };
    try {
      const payload = decrypt(fs.readFileSync(r.filePaths[0]), String(pass || ''));
      makeBackup('avant-restauration');
      replaceAll(withLocalSecrets(payload.data, LOCAL_ONLY)); // tout ce qui reste propre à ce PC : clés, codes, index
      getWin()?.webContents.reload();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: /auth|decrypt/i.test(e.message) ? 'Phrase secrète incorrecte ou fichier abîmé.' : e.message };
    }
  });

  /* ================================================================ */
  /* 3. Mails (IMAP, lecture seule)                                    */
  /* ================================================================ */
  async function withImap(fn) {
    const s = readStore().settings?.mail || {};
    const pass = getKey('mailSecret');
    if (!s.host || !s.user || !pass) throw new Error('Messagerie non configurée');
    const { ImapFlow } = require('imapflow');
    const client = new ImapFlow({ host: s.host, port: Number(s.port) || 993, secure: s.secure !== false, auth: { user: s.user, pass }, logger: false });
    await client.connect();
    try { return await fn(client); } finally { await client.logout().catch(() => {}); }
  }
  ipcMain.handle('mail:setSecret', (_e, pass) => { setKey('mailSecret', String(pass || '')); return true; });
  ipcMain.handle('mail:list', async (_e, limit = 30) => {
    try {
      return { ok: true, mails: await withImap(async (client) => {
        const lock = await client.getMailboxLock('INBOX');
        try {
          const total = client.mailbox.exists;
          if (!total) return [];
          const out = [];
          for await (const m of client.fetch(`${Math.max(1, total - limit + 1)}:*`, { envelope: true, flags: true, uid: true })) {
            out.push({ uid: m.uid, subject: m.envelope.subject || '(sans objet)', from: m.envelope.from?.[0] ? `${m.envelope.from[0].name || ''} <${m.envelope.from[0].address}>`.trim() : '', fromAddr: m.envelope.from?.[0]?.address || '', date: m.envelope.date, seen: m.flags?.has('\\Seen') });
          }
          return out.reverse();
        } finally { lock.release(); }
      }) };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
  });
  ipcMain.handle('mail:read', async (_e, mailUid) => {
    try {
      return { ok: true, ...(await withImap(async (client) => {
        const lock = await client.getMailboxLock('INBOX');
        try {
          const { content } = await client.download(String(mailUid), undefined, { uid: true });
          const { simpleParser } = require('mailparser');
          const p = await simpleParser(content);
          const text = (p.text || (p.html ? String(p.html).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ') : '')).replace(/\n{3,}/g, '\n\n').trim();
          return { subject: p.subject, from: p.from?.text, to: p.to?.text, date: p.date, text: text.slice(0, 30000), attachments: (p.attachments || []).map((a) => a.filename).filter(Boolean) };
        } finally { lock.release(); }
      })) };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
  });
  ipcMain.handle('mail:compose', (_e, to, subject, text) => shell.openExternal(`mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(text || '')}`));

  return {
    apply(s) {
      applyCompanion(s);
      applySync();
      const sig = JSON.stringify(s.usbBackup || {});
      if (sig !== usbSig) { usbSig = sig; applyUsb(s); }
    },
  };
};

module.exports.pinValid = pinValid;
module.exports.loginLocked = loginLocked;
