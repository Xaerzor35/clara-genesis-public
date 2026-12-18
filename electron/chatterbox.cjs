// Voix « Chatterbox » (Resemble AI, MIT) : synthèse vocale neuronale locale, expressive, en français.
// Installée à la demande dans un environnement Python dédié (%APPDATA%\CLARA Genesis Local\chatterbox),
// puis servie par un petit serveur local (127.0.0.1 + jeton) lancé au premier usage.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

// Chatterbox fixe torch 2.6, trop ancien pour les cartes RTX 50xx : on installe PyTorch nous-mêmes
// (CUDA 12.8 si carte NVIDIA, sinon processeur), puis Chatterbox sans ses épinglages.
const TORCH_INDEX = { cuda: 'https://download.pytorch.org/whl/cu128', cpu: 'https://download.pytorch.org/whl/cpu' };
const DEPS = ['numpy>=1.24,<2.3', 'librosa==0.11.0', 's3tokenizer', 'transformers==5.2.0', 'diffusers==0.29.0', 'conformer==0.3.2',
  'safetensors>=0.5.3', 'pyloudnorm', 'omegaconf', 'spacy-pkuseg', 'pykakasi==2.3.0', 'soundfile', 'huggingface_hub'];
const PYTHONS = ['3.12', '3.11', '3.13', '3.10'];

// Timbres féminins prêts à l'emploi : une référence est synthétisée une fois avec une voix Piper libre
// (SIWIS, CC BY 4.0 ; UPMC « Jessica », CC BY-SA 4.0), puis Chatterbox en reprend le timbre.
const PRESETS = {
  siwis: { label: 'Féminine douce (SIWIS)', piper: 'fr_FR-siwis-medium', speaker: null },
  upmc: { label: 'Féminine claire (Jessica)', piper: 'fr_FR-upmc-medium', speaker: 0 },
};
const REF_TEXT = "Bonjour, je suis ravie de vous retrouver. Aujourd'hui, nous allons organiser votre journée ensemble, tranquillement. "
  + "Vous avez trois rendez-vous, une tâche importante à terminer, et un peu de temps libre en fin d'après-midi. N'hésitez pas à me demander de l'aide, je suis là pour ça.";

module.exports = function initChatterbox({ ipcMain, dataDir, logError, dialog, getWin, piper }) {
  const root = () => path.join(dataDir(), 'chatterbox');
  const venvPy = () => path.join(root(), 'venv', 'Scripts', 'python.exe');
  const marker = () => path.join(root(), 'installed.json');
  const script = () => path.join(root(), 'chatterbox_server.py');
  const env = () => ({ ...process.env, HF_HOME: path.join(root(), 'hf'), PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', HF_HUB_DISABLE_TELEMETRY: '1' });

  let server = null; // { proc, port, token, ready: Promise }
  let installing = false;

  const run = (exe, argv, onLine) => new Promise((resolve, reject) => {
    const p = spawn(exe, argv, { env: env(), windowsHide: true });
    let tail = '';
    const feed = (d) => {
      const s = d.toString();
      tail = (tail + s).slice(-3000);
      s.split(/\r?\n|\r/).map((l) => l.trim()).filter(Boolean).forEach((l) => onLine?.(l));
    };
    p.stdout.on('data', feed);
    p.stderr.on('data', feed);
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(tail.split('\n').filter(Boolean).slice(-4).join(' ') || `code ${code}`))));
  });

  /** Python compatible installé sur le PC (lanceur « py »). */
  async function findPython() {
    for (const v of PYTHONS) {
      const ok = await new Promise((res) => execFile('py', [`-${v}`, '-c', 'import sys; print(sys.executable)'], { windowsHide: true },
        (err, out) => res(err ? null : String(out).trim())));
      if (ok) return { version: v, exe: ok };
    }
    return null;
  }
  const hasNvidia = () => new Promise((res) => execFile('nvidia-smi', ['-L'], { windowsHide: true }, (err, out) => res(!err && /GPU/i.test(String(out)))));
  const installed = () => fs.existsSync(marker()) && fs.existsSync(venvPy());

  ipcMain.handle('cb:status', async () => {
    const py = installed() ? null : await findPython();
    let info = {};
    try { info = JSON.parse(fs.readFileSync(marker(), 'utf8')); } catch { /* pas installé */ }
    return { installed: installed(), installing, running: !!server, python: py?.version || info.python || null, gpu: info.gpu ?? await hasNvidia(), device: info.device || null };
  });

  ipcMain.handle('cb:install', async (e) => {
    if (installing) return { ok: false, error: 'Installation déjà en cours' };
    installing = true;
    const send = (step, detail = '') => { if (!e.sender.isDestroyed()) e.sender.send('cb:progress', { step, detail: detail.slice(0, 160) }); };
    try {
      const py = await findPython();
      if (!py) throw new Error('Python 3.10 à 3.13 introuvable. Installez Python 3.12 (python.org ou « winget install Python.Python.3.12 »), puis réessayez.');
      const gpu = await hasNvidia();
      fs.mkdirSync(root(), { recursive: true });
      send('Création de l’environnement Python', py.exe);
      if (!fs.existsSync(venvPy())) await run(py.exe, ['-m', 'venv', path.join(root(), 'venv')]);
      const pip = (argv, step) => run(venvPy(), ['-m', 'pip', ...argv, '--disable-pip-version-check'], (l) => send(step, l));
      await pip(['install', '--upgrade', 'pip'], 'Mise à jour de pip');
      await pip(['install', 'torch', 'torchaudio', '--index-url', gpu ? TORCH_INDEX.cuda : TORCH_INDEX.cpu], gpu ? 'PyTorch pour carte NVIDIA (~3 Go)' : 'PyTorch pour processeur');
      await pip(['install', ...DEPS], 'Dépendances');
      try { await pip(['install', 'resemble-perth'], 'Filigrane audio (Perth)'); }
      catch { await pip(['install', 'git+https://github.com/resemble-ai/Perth.git@master'], 'Filigrane audio (Perth, depuis GitHub)'); }
      await pip(['install', 'chatterbox-tts', '--no-deps'], 'Chatterbox');
      fs.copyFileSync(path.join(__dirname, 'chatterbox_server.py'), script());
      send('Téléchargement du modèle multilingue (~3 Go, une seule fois)');
      await run(venvPy(), [script(), '--prefetch', ...(gpu ? [] : ['--cpu'])], (l) => send('Téléchargement du modèle multilingue', l));
      fs.writeFileSync(marker(), JSON.stringify({ at: Date.now(), python: py.version, gpu, device: gpu ? 'cuda' : 'cpu' }));
      send('Terminé');
      return { ok: true };
    } catch (err) {
      logError('Chatterbox (installation)', err.stack || err.message);
      send('Erreur', String(err.message || err));
      return { ok: false, error: String(err.message || err) };
    } finally { installing = false; }
  });

  function start() {
    if (server) return server.ready;
    if (!installed()) return Promise.reject(new Error('Voix Chatterbox non installée'));
    fs.copyFileSync(path.join(__dirname, 'chatterbox_server.py'), script()); // dernière version du script
    const port = 8700 + Math.floor(Math.random() * 200);
    const token = crypto.randomBytes(16).toString('hex');
    let info = {};
    try { info = JSON.parse(fs.readFileSync(marker(), 'utf8')); } catch { /* ignoré */ }
    const proc = spawn(venvPy(), [script(), '--port', String(port), '--token', token, ...(info.device === 'cpu' ? ['--cpu'] : [])], { env: env(), windowsHide: true });
    let log = '';
    const s = { proc, port, token };
    s.ready = new Promise((resolve, reject) => {
      const onData = (d) => {
        log = (log + d.toString()).slice(-4000);
        if (/écoute sur/.test(log)) resolve(s);
      };
      proc.stdout.on('data', onData);
      proc.stderr.on('data', onData);
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (server === s) server = null;
        reject(new Error(`Chatterbox s’est arrêté (code ${code}) : ${log.split('\n').filter(Boolean).slice(-3).join(' ')}`));
      });
      setTimeout(() => reject(new Error('Chatterbox ne répond pas (délai dépassé)')), 180000);
    });
    server = s;
    s.ready.catch((err) => { logError('Chatterbox', err.message); if (server === s) { try { proc.kill(); } catch { /* ignoré */ } server = null; } });
    return s.ready;
  }

  ipcMain.handle('cb:start', async () => { try { await start(); return { ok: true }; } catch (err) { return { ok: false, error: err.message }; } });

  ipcMain.handle('cb:speak', async (_e, text, opts = {}) => {
    try {
      const s = await start();
      // Voix par défaut : féminine (Jessica, sinon SIWIS), sauf choix explicite de la voix du modèle
      let ref = opts.ref || null;
      if (!ref && opts.preset !== 'model') {
        for (const id of [opts.preset, 'upmc', 'siwis'].filter((x) => PRESETS[x])) {
          try { ref = await presetRef(id); break; } catch { /* timbre suivant */ }
        }
      }
      const r = await fetch(`http://127.0.0.1:${s.port}/tts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Token': s.token },
        body: JSON.stringify({ text, language: 'fr', ref, exaggeration: opts.exaggeration, cfg_weight: opts.cfgWeight, temperature: opts.temperature }),
      });
      if (!r.ok) return { ok: false, error: (await r.text()).slice(0, 300) };
      return { ok: true, wav: Buffer.from(await r.arrayBuffer()).toString('base64') };
    } catch (err) { return { ok: false, error: err.message }; }
  });

  /** Voix de référence : un court enregistrement (10 à 30 s) d'une voix que l'on a le droit d'utiliser. */
  ipcMain.handle('cb:pickRef', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: 'Voix de référence (10 à 30 secondes)', properties: ['openFile'], filters: [{ name: 'Audio', extensions: ['wav', 'mp3', 'flac', 'ogg', 'm4a'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    fs.mkdirSync(root(), { recursive: true });
    const dest = path.join(root(), 'reference' + path.extname(r.filePaths[0]).toLowerCase());
    fs.copyFileSync(r.filePaths[0], dest);
    return { path: dest, name: path.basename(r.filePaths[0]) };
  });

  /** Référence d'un timbre prêt à l'emploi (générée une fois avec Piper). */
  async function presetRef(id) {
    const p = PRESETS[id];
    if (!p) throw new Error('Timbre inconnu');
    const dest = path.join(root(), `ref-${id}.wav`);
    if (fs.existsSync(dest)) return dest;
    if (!fs.existsSync(piper.exe()) || !fs.existsSync(piper.voice(p.piper))) throw new Error(`La voix Piper « ${p.piper} » n'est pas installée`);
    fs.mkdirSync(root(), { recursive: true });
    await new Promise((resolve, reject) => {
      const proc = spawn(piper.exe(), ['--model', piper.voice(p.piper), '--output_file', dest, '--sentence_silence', '0.25', ...(p.speaker != null ? ['--speaker', String(p.speaker)] : [])],
        { cwd: path.dirname(piper.exe()), windowsHide: true });
      proc.on('error', reject);
      proc.on('close', (code) => (code === 0 && fs.existsSync(dest) ? resolve() : reject(new Error('Piper a échoué'))));
      proc.stdin.end(REF_TEXT, 'utf8');
    });
    return dest;
  }
  ipcMain.handle('cb:presets', () => Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.label, piperVoice: p.piper, available: fs.existsSync(piper.voice(p.piper)) && fs.existsSync(piper.exe()) })));
  ipcMain.handle('cb:makeRef', async (_e, id) => { try { return { ok: true, path: await presetRef(id), name: PRESETS[id].label }; } catch (err) { return { ok: false, error: err.message }; } });

  const stop = () => { if (server) { try { server.proc.kill(); } catch { /* ignoré */ } server = null; } };
  ipcMain.handle('cb:stop', () => { stop(); return true; });
  ipcMain.handle('cb:uninstall', () => { stop(); fs.rmSync(root(), { recursive: true, force: true }); return true; });

  return { stop };
};
