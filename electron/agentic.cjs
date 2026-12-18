// Outils « puissants » de CLARA, tous désactivés par défaut :
//  - client MCP (Model Context Protocol, transport stdio) : les outils des serveurs MCP déclarés par l'utilisateur ;
//  - commandes PowerShell : chaque commande est montrée dans une fenêtre de confirmation native (le processus
//    principal la pose lui-même : l'interface ne peut pas la contourner) ;
//  - fichiers : seulement dans les dossiers autorisés ; toute écriture, déplacement ou suppression est confirmé,
//    et les suppressions vont à la Corbeille.
// Les serveurs MCP (commande, variables d'environnement = jetons possibles) sont dans la clé secrète `mcpServers`.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

/* ---------------- logique pure (testée) ---------------- */

/** Nom d'outil présenté au modèle : mcp_<serveur>_<outil>, 64 caractères max, [a-zA-Z0-9_-]. */
function mcpToolName(server, tool) {
  const clean = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return `mcp_${clean(server).slice(0, 20)}_${clean(tool)}`.slice(0, 64);
}

/** Le chemin est-il dans un des dossiers autorisés ? (résolu, insensible à la casse sous Windows) */
function insideRoots(p, roots = []) {
  if (!p || !roots.length) return false;
  const norm = (x) => path.resolve(String(x)).replace(/[\\/]+$/, '').toLowerCase();
  const target = norm(p);
  return roots.some((r) => { const root = norm(r); return target === root || target.startsWith(root + path.sep); });
}

/** Chemin réel : partie existante du chemin, puis la fin telle quelle (fichier à créer). */
function realPath(x) {
  const full = path.resolve(String(x));
  const rest = [];
  for (let cur = full; ;) {
    try { return path.join(fs.realpathSync.native(cur), ...rest.reverse()); } catch { /* n'existe pas encore : on remonte */ }
    const up = path.dirname(cur);
    if (up === cur) return full;
    rest.push(path.basename(cur));
    cur = up;
  }
}

/** Le même contrôle sur le chemin réel : une jonction ou un lien symbolique ne fait pas sortir des dossiers autorisés. */
function realInside(p, roots = []) {
  if (!insideRoots(p, roots)) return false;
  return insideRoots(realPath(p), roots.map(realPath));
}

// Documents ouverts directement. Tout le reste (programme, raccourci, aide .chm, type inconnu…) demande une confirmation :
// une liste de types sûrs résiste mieux qu'une liste de programmes, toujours incomplète.
const DOCUMENT = /\.(pdf|txt|md|csv|json|log|rtf|odt|ods|odp|docx?|xlsx?|pptx?|epub|jpe?g|png|gif|webp|bmp|tiff?|heic|mp3|wav|m4a|ogg|flac|opus|mp4|mkv|avi|mov|webm|zip|7z)$/i;
/**
 * Que faire d'une cible « Ouvrir » venue de l'interface (liens de sources, fichiers…) :
 * 'url' (navigateur, mail, téléphone), 'file' (fichier local absolu), 'run' (programme : confirmation), ou null (refusé :
 * partage réseau UNC, autre protocole, chemin relatif).
 */
function openKind(target) {
  const raw = String(target || '');
  const t = raw.trimStart();
  if (!t) return null;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(t)) return 'url';
  if (/^[\\/]{2}/.test(t)) return null;
  if (!/^[a-z]:[\\/]/i.test(t)) return null;
  // Windows retire un point ou un espace final (« outil.exe. » lance outil.exe) ; « : » après le lecteur = flux NTFS caché
  if (/[.\s]$/.test(t) || t.indexOf(':', 2) !== -1) return null;
  return DOCUMENT.test(t) ? 'file' : 'run';
}

/** L'adresse est-elle la page de CLARA (même fichier ou même origine, quel que soit le #) ? */
function appPage(url, home) {
  try {
    const a = new URL(String(url)); const b = new URL(String(home));
    if (b.protocol === 'file:') return a.protocol === 'file:' && decodeURIComponent(a.pathname).toLowerCase() === decodeURIComponent(b.pathname).toLowerCase();
    return a.origin === b.origin;
  } catch { return false; }
}

/** Découpe un flux stdio en messages JSON (une ligne = un message). Renvoie [messages, reste]. */
function splitJsonLines(buffer) {
  const lines = buffer.split('\n');
  const rest = lines.pop();
  const out = [];
  for (const l of lines) { const t = l.trim(); if (!t) continue; try { out.push(JSON.parse(t)); } catch { /* ligne de journal : ignorée */ } }
  return [out, rest];
}

/** Texte d'un résultat MCP `tools/call`. */
function mcpResultText(result) {
  const parts = (result?.content || []).map((c) => (c.type === 'text' ? c.text : c.type === 'resource' ? (c.resource?.text || c.resource?.uri || '') : `[${c.type}]`));
  if (!parts.length && result?.structuredContent) parts.push(JSON.stringify(result.structuredContent));
  return parts.join('\n').slice(0, 20000);
}

/** Faut-il passer par le shell ? (Windows : commande sans chemin ni .exe, ex. npx, uvx, ou un .cmd/.bat) */
const needsShell = (cmd, platform = process.platform) => platform === 'win32' && (/\.(cmd|bat)$/i.test(cmd) || (!/\.exe$/i.test(cmd) && !path.isAbsolute(cmd)));
/** Argument protégé pour cmd.exe. */
const quoteArg = (s) => (/^[\w@./:=+,-]+$/.test(String(s)) ? String(s) : `"${String(s).replace(/"/g, '\\"')}"`);

/** Masque les valeurs des variables d'environnement avant de les montrer à l'interface. */
const MASK = '••••••';
const maskEnv = (env = {}) => Object.fromEntries(Object.keys(env).map((k) => [k, env[k] ? MASK : '']));
/** Fusionne les variables envoyées par l'interface : une valeur masquée garde l'ancienne. */
const mergeEnv = (next = {}, prev = {}) => Object.fromEntries(Object.entries(next).filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), v === MASK ? prev[k] || '' : String(v ?? '')]));

/* ---------------- client MCP (stdio, JSON-RPC 2.0) ---------------- */

class McpClient {
  constructor(conf, { logError, version }) {
    this.conf = conf; this.logError = logError; this.version = version;
    this.proc = null; this.buf = ''; this.nextId = 1; this.pending = new Map();
    this.tools = []; this.status = 'stopped'; this.error = ''; this.stderr = '';
  }

  start() {
    if (this.proc) return this.ready;
    this.status = 'starting'; this.error = '';
    const { command, args = [], env = {}, cwd } = this.conf;
    this.ready = new Promise((resolve) => {
      try {
        // Sous Windows, npx / uvx sont des scripts .cmd : on passe par le shell, avec une ligne de commande déjà
        // protégée (espaces, guillemets). Un .exe ou un chemin complet est lancé directement.
        const opts = { cwd: cwd || undefined, env: { ...process.env, ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] };
        this.proc = needsShell(command)
          ? spawn([command, ...args].map(quoteArg).join(' '), { ...opts, shell: true })
          : spawn(command, args, opts);
      } catch (e) { this.fail(e.message); resolve(false); return; }
      this.proc.stdout.setEncoding('utf8');
      this.proc.stdout.on('data', (d) => {
        const [msgs, rest] = splitJsonLines(this.buf + d);
        this.buf = rest.length > 5e6 ? '' : rest;
        msgs.forEach((m) => this.onMessage(m));
      });
      this.proc.stderr.on('data', (d) => { this.stderr = (this.stderr + d).slice(-4000); });
      this.proc.on('error', (e) => { this.fail(e.message); resolve(false); });
      this.proc.on('exit', (code) => {
        if (this.status !== 'stopped') this.fail(`Le serveur s'est arrêté (code ${code}). ${this.stderr.split('\n').filter(Boolean).slice(-2).join(' ')}`);
        this.proc = null;
        for (const p of this.pending.values()) p.reject(new Error('Serveur MCP arrêté'));
        this.pending.clear();
        resolve(false);
      });
      (async () => {
        try {
          await this.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'CLARA Genesis Local', version: this.version } }, 60000);
          this.notify('notifications/initialized');
          await this.refreshTools();
          this.status = 'running';
          resolve(true);
        } catch (e) { this.fail(e.message); this.stop(true); resolve(false); }
      })();
    });
    return this.ready;
  }

  fail(msg) { this.status = 'error'; this.error = String(msg).slice(0, 400); this.logError('MCP', `${this.conf.name} : ${this.error}`); }

  send(msg) { this.proc?.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n'); }
  notify(method, params) { this.send({ method, ...(params ? { params } : {}) }); }
  request(method, params, timeout = 60000) {
    if (!this.proc) return Promise.reject(new Error('Serveur MCP non démarré'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error(`Pas de réponse du serveur MCP (${method})`)); }, timeout);
      this.pending.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      this.send({ id, method, params });
    });
  }

  onMessage(m) {
    if (m.id != null && (m.result !== undefined || m.error) && this.pending.has(m.id)) {
      const p = this.pending.get(m.id); this.pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message || 'Erreur MCP')); else p.resolve(m.result);
      return;
    }
    // Requêtes du serveur vers CLARA : ping accepté, le reste (échantillonnage, racines…) refusé poliment.
    if (m.id != null && m.method) {
      if (m.method === 'ping') this.send({ id: m.id, result: {} });
      else if (m.method === 'roots/list') this.send({ id: m.id, result: { roots: [] } });
      else this.send({ id: m.id, error: { code: -32601, message: 'Non pris en charge par CLARA' } });
      return;
    }
    if (m.method === 'notifications/tools/list_changed') this.refreshTools().catch(() => {});
  }

  async refreshTools() {
    const all = [];
    let cursor;
    for (let i = 0; i < 20; i++) {
      const r = await this.request('tools/list', cursor ? { cursor } : {});
      all.push(...(r.tools || []));
      if (!r.nextCursor) break;
      cursor = r.nextCursor;
    }
    this.tools = all;
  }

  async call(tool, args) {
    if (this.status !== 'running') await this.start();
    const r = await this.request('tools/call', { name: tool, arguments: args || {} }, 120000);
    return { ok: !r.isError, text: mcpResultText(r) };
  }

  stop(keepError = false) {
    if (!keepError) { this.status = 'stopped'; this.error = ''; }
    try { this.proc?.stdin.end(); this.proc?.kill(); } catch { /* déjà arrêté */ }
    this.proc = null;
  }
}

module.exports = function agentic({ ipcMain, app, dialog, shell, getKey, setKey, getWin, logError, extractDoc }) {
  const clients = new Map(); // id → McpClient
  const servers = () => getKey('mcpServers') || [];
  const changed = () => getWin()?.webContents.send('mcp:changed');

  const clientFor = (conf) => {
    let c = clients.get(conf.id);
    if (c && JSON.stringify(c.conf) !== JSON.stringify(conf)) { c.stop(); c = null; }
    if (!c) { c = new McpClient(conf, { logError, version: app.getVersion() }); clients.set(conf.id, c); }
    return c;
  };
  async function startEnabled() {
    await Promise.all(servers().filter((s) => s.enabled).map((s) => clientFor(s).start()));
    changed();
  }

  const publicView = (s) => {
    const c = clients.get(s.id);
    return { id: s.id, name: s.name, command: s.command, args: s.args || [], cwd: s.cwd || '', env: maskEnv(s.env), enabled: !!s.enabled, confirm: s.confirm !== false,
      status: s.enabled ? c?.status || 'stopped' : 'stopped', error: c?.error || '', tools: (c?.tools || []).map((t) => ({ name: t.name, description: t.description || '' })) };
  };

  ipcMain.handle('mcp:list', () => servers().map(publicView));
  ipcMain.handle('mcp:save', async (_e, s) => {
    const list = servers();
    const prev = list.find((x) => x.id === s.id) || {};
    const conf = {
      id: s.id || Math.random().toString(36).slice(2, 10), name: String(s.name || 'Serveur MCP').slice(0, 40), command: String(s.command || '').trim(),
      args: (Array.isArray(s.args) ? s.args : []).map(String).filter(Boolean), cwd: String(s.cwd || '').trim(), env: mergeEnv(s.env, prev.env), enabled: !!s.enabled, confirm: s.confirm !== false,
    };
    if (!conf.command) return { ok: false, error: 'Commande manquante.' };
    setKey('mcpServers', [...list.filter((x) => x.id !== conf.id), conf]);
    if (conf.enabled) await clientFor(conf).start(); else clients.get(conf.id)?.stop();
    changed();
    return { ok: true, server: publicView(conf) };
  });
  ipcMain.handle('mcp:remove', (_e, id) => { clients.get(id)?.stop(); clients.delete(id); setKey('mcpServers', servers().filter((x) => x.id !== id)); changed(); return true; });
  ipcMain.handle('mcp:restart', async (_e, id) => {
    const s = servers().find((x) => x.id === id);
    if (!s) return null;
    clients.get(id)?.stop(); clients.delete(id);
    if (s.enabled) await clientFor(s).start();
    changed();
    return publicView(s);
  });
  /** Outils des serveurs actifs, sous la forme attendue par le modèle. */
  ipcMain.handle('mcp:tools', () => servers().filter((s) => s.enabled && clients.get(s.id)?.status === 'running').flatMap((s) =>
    clients.get(s.id).tools.map((t) => ({ server: s.id, serverName: s.name, tool: t.name, name: mcpToolName(s.name, t.name), description: (t.description || t.name).slice(0, 900), readOnly: t.annotations?.readOnlyHint === true, schema: t.inputSchema || { type: 'object', properties: {} }, confirm: s.confirm !== false }))));
  ipcMain.handle('mcp:call', async (_e, serverId, tool, args) => {
    const s = servers().find((x) => x.id === serverId && x.enabled);
    if (!s) return { ok: false, text: 'Serveur MCP inconnu ou désactivé.' };
    try { return await clientFor(s).call(tool, args); } catch (e) { return { ok: false, text: 'Erreur MCP : ' + e.message }; }
  });

  /* ---------------- commandes PowerShell ---------------- */
  const settings = () => getKey('settings') || {};
  const SHOWN = 3000; // ce que la fenêtre d'accord peut montrer en entier
  /** Fenêtre d'accord. `whole` : refuse ce qui ne tient pas dans la fenêtre (une commande ne doit rien cacher après la coupure). */
  async function confirmBox(message, detail, yes, { whole = false } = {}) {
    const w = getWin();
    if (w && !w.isVisible()) w.show();
    const text = String(detail);
    if (whole && text.length > SHOWN) {
      await dialog.showMessageBox(w, { type: 'warning', title: 'CLARA', message: 'Demande refusée : trop longue pour être montrée en entier', detail: `${text.length} caractères, ${SHOWN} au plus. Rien n’a été exécuté.`, buttons: ['OK'], noLink: true });
      return false;
    }
    const shown = text.length > SHOWN ? `${text.slice(0, SHOWN)}\n\n… et ${text.length - SHOWN} caractères de plus, non affichés.` : text;
    const r = await dialog.showMessageBox(w, { type: 'warning', title: 'CLARA demande votre accord', message, detail: shown, buttons: [yes, 'Refuser'], defaultId: 1, cancelId: 1, noLink: true });
    return r.response === 0;
  }
  const journal = (entry) => setKey('commandLog', [{ at: Date.now(), ...entry }, ...(getKey('commandLog') || [])].slice(0, 200));

  ipcMain.handle('sys:exec', async (_e, command, cwd) => {
    if (settings().shellTools !== true) return { ok: false, output: 'Les commandes sont désactivées (Paramètres › Intégrations).' };
    const cmd = String(command || '').trim();
    if (!cmd) return { ok: false, output: 'Commande vide.' };
    const dir = cwd && fs.existsSync(cwd) ? cwd : app.getPath('home');
    if (!(await confirmBox('CLARA veut exécuter une commande PowerShell', `Dossier : ${dir}\n\n${cmd}`, 'Exécuter', { whole: true }))) {
      journal({ kind: 'commande', cmd, refused: true });
      return { ok: false, refused: true, output: 'L’utilisateur a refusé cette commande.' };
    }
    return new Promise((resolve) => {
      const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${cmd}`], { cwd: dir, windowsHide: true });
      let out = '';
      const add = (d) => { out = (out + d).slice(-12000); };
      p.stdout.on('data', add); p.stderr.on('data', add);
      const t = setTimeout(() => { p.kill(); add('\n[Arrêtée après 2 minutes]'); }, 120000);
      p.on('close', (code) => {
        clearTimeout(t);
        journal({ kind: 'commande', cmd, code });
        resolve({ ok: code === 0, code, output: out.trim() || '(aucune sortie)' });
      });
      p.on('error', (e) => { clearTimeout(t); resolve({ ok: false, output: e.message }); });
    });
  });
  ipcMain.handle('sys:commandLog', () => getKey('commandLog') || []);

  /* ---------------- fichiers (dossiers autorisés seulement) ---------------- */
  const roots = () => (settings().fileRoots || []).filter(Boolean);
  const check = (p) => {
    if (settings().fileTools !== true) throw new Error('Les outils de fichiers sont désactivés (Paramètres › Intégrations).');
    if (!realInside(p, roots())) throw new Error(`Chemin hors des dossiers autorisés : ${p}. Dossiers autorisés : ${roots().join(' ; ') || '(aucun)'}`);
    return path.resolve(p);
  };
  ipcMain.handle('files:op', async (_e, op, a = {}) => {
    try {
      switch (op) {
        case 'racines': return { ok: true, text: roots().join('\n') || '(aucun dossier autorisé)' };
        case 'lister': {
          const dir = check(a.chemin);
          const items = await fs.promises.readdir(dir, { withFileTypes: true });
          const lines = await Promise.all(items.slice(0, 300).map(async (d) => {
            if (d.isDirectory()) return `[dossier] ${d.name}`;
            const st = await fs.promises.stat(path.join(dir, d.name)).catch(() => null);
            return `${d.name} (${st ? Math.round(st.size / 1024) + ' Ko, ' + new Date(st.mtimeMs).toLocaleDateString('fr-FR') : '?'})`;
          }));
          return { ok: true, text: `${dir}\n${lines.join('\n')}${items.length > 300 ? `\n… et ${items.length - 300} autres` : ''}` };
        }
        case 'lire': {
          const f = check(a.chemin);
          const st = await fs.promises.stat(f);
          if (/\.(pdf|docx|xlsx)$/i.test(f)) return { ok: true, text: (await extractDoc(f)).slice(0, 30000) };
          if (st.size > 2 * 1024 * 1024) return { ok: false, text: 'Fichier trop volumineux (2 Mo maximum).' };
          return { ok: true, text: (await fs.promises.readFile(f, 'utf8')).slice(0, 30000) };
        }
        case 'chercher': {
          const dir = check(a.chemin);
          const q = String(a.motif || '').toLowerCase();
          const found = [];
          const walk = async (d, depth) => {
            if (found.length >= 100 || depth > 6) return;
            for (const e of await fs.promises.readdir(d, { withFileTypes: true }).catch(() => [])) {
              const p = path.join(d, e.name);
              if (e.name.toLowerCase().includes(q)) found.push(p);
              if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules') await walk(p, depth + 1);
            }
          };
          await walk(dir, 0);
          return { ok: true, text: found.join('\n') || 'Aucun fichier trouvé.' };
        }
        case 'ecrire': {
          const f = check(a.chemin);
          const exists = fs.existsSync(f);
          if (!(await confirmBox(`CLARA veut ${exists ? 'REMPLACER' : 'créer'} un fichier`, `${f}\n\n${String(a.contenu || '')}`, exists ? 'Remplacer' : 'Créer'))) return { ok: false, text: 'L’utilisateur a refusé.' };
          await fs.promises.mkdir(path.dirname(f), { recursive: true });
          if (exists) await shell.trashItem(f).catch(() => {}); // l'ancienne version reste récupérable
          await fs.promises.writeFile(f, String(a.contenu || ''), 'utf8');
          journal({ kind: 'fichier', cmd: `écrire ${f}` });
          return { ok: true, text: `Fichier ${exists ? 'remplacé (ancienne version à la Corbeille)' : 'créé'} : ${f}` };
        }
        case 'creer_dossier': {
          const d = check(a.chemin);
          if (!(await confirmBox('CLARA veut créer un dossier', d, 'Créer'))) return { ok: false, text: 'L’utilisateur a refusé.' };
          await fs.promises.mkdir(d, { recursive: true });
          journal({ kind: 'fichier', cmd: `dossier ${d}` });
          return { ok: true, text: `Dossier créé : ${d}` };
        }
        case 'deplacer': case 'copier': {
          const src = check(a.chemin); const dest = check(a.destination);
          if (fs.existsSync(dest) && fs.statSync(dest).isFile()) return { ok: false, text: 'La destination existe déjà.' };
          const target = fs.existsSync(dest) && fs.statSync(dest).isDirectory() ? path.join(dest, path.basename(src)) : dest;
          if (!(await confirmBox(`CLARA veut ${op === 'copier' ? 'copier' : 'déplacer'} un élément`, `${src}\n→ ${target}`, op === 'copier' ? 'Copier' : 'Déplacer'))) return { ok: false, text: 'L’utilisateur a refusé.' };
          if (op === 'copier') await fs.promises.cp(src, target, { recursive: true, errorOnExist: true, force: false });
          else await fs.promises.rename(src, target);
          journal({ kind: 'fichier', cmd: `${op} ${src} → ${target}` });
          return { ok: true, text: `${op === 'copier' ? 'Copié' : 'Déplacé'} vers ${target}` };
        }
        case 'supprimer': {
          const f = check(a.chemin);
          if (roots().some((r) => path.resolve(r).toLowerCase() === f.toLowerCase())) return { ok: false, text: 'Impossible de supprimer un dossier autorisé lui-même.' };
          if (!(await confirmBox('CLARA veut mettre un élément à la Corbeille', f, 'Mettre à la Corbeille'))) return { ok: false, text: 'L’utilisateur a refusé.' };
          await shell.trashItem(f);
          journal({ kind: 'fichier', cmd: `corbeille ${f}` });
          return { ok: true, text: `Mis à la Corbeille : ${f}` };
        }
        default: return { ok: false, text: 'Opération inconnue.' };
      }
    } catch (e) { return { ok: false, text: e.message }; }
  });

  setTimeout(() => startEnabled().catch((e) => logError('MCP', e.message)), 6000);
  return { stopAll: () => { for (const c of clients.values()) c.stop(); } };
};

module.exports.mcpToolName = mcpToolName;
module.exports.insideRoots = insideRoots;
module.exports.realInside = realInside;
module.exports.openKind = openKind;
module.exports.appPage = appPage;
module.exports.splitJsonLines = splitJsonLines;
module.exports.mcpResultText = mcpResultText;
module.exports.maskEnv = maskEnv;
module.exports.mergeEnv = mergeEnv;
module.exports.McpClient = McpClient;
module.exports.needsShell = needsShell;
module.exports.quoteArg = quoteArg;
