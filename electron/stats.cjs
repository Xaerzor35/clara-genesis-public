// État du PC pour les jauges (processeur, mémoire, disque, réseau, carte graphique), sans ouvrir PowerShell :
// un relevé toutes les 2 ou 3 secondes en lançait plusieurs à chaque fois, ce qui bloquait les petits PC.
const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const SYS32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const run = (exe, args) => new Promise((ok) => { execFile(path.join(SYS32, exe), args, { timeout: 5000, windowsHide: true }, (e, out) => ok(e ? '' : String(out))); });

/** Charge du processeur entre deux relevés de os.cpus(), en %. */
function cpuLoad(before, now) {
  let idle = 0; let all = 0;
  now.forEach((c, i) => { const b = before[i]?.times; if (!b) return; for (const k of Object.keys(c.times)) { const d = c.times[k] - b[k]; all += d; if (k === 'idle') idle += d; } });
  return all > 0 ? Math.min(100, Math.max(0, Math.round(100 * (1 - idle / all)))) : null;
}
/** Octets reçus et envoyés depuis le démarrage : première ligne à deux nombres de « netstat -e », quelle que soit la langue. */
function readNetstat(text) {
  const m = /^\D*?[ \t](\d+)[ \t]+(\d+)[ \t]*$/m.exec(String(text || ''));
  return m ? { rx: Number(m[1]), tx: Number(m[2]) } : null;
}
/** Débit en Ko/s entre deux relevés ; 0 si le compteur est reparti de zéro. */
const rate = (before, now, ms) => (ms > 0 && now >= before ? Math.round((now - before) / 1024 / (ms / 1000)) : 0);

let cpus = os.cpus(); let cpu = null; let cpuAt = 0;
let net = null; let gpu = { value: null, at: 0 }; let pending = null;

async function gpuLoad() {
  if (Date.now() - gpu.at < 10000) return gpu.value;
  gpu.at = Date.now();
  const n = parseInt(await run('nvidia-smi.exe', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits']), 10);
  gpu.value = Number.isFinite(n) ? n : null;
  return gpu.value;
}
async function read() {
  if (Date.now() - cpuAt > 500) { const now = os.cpus(); cpu = cpuLoad(cpus, now) ?? cpu; cpus = now; cpuAt = Date.now(); }
  const [disk, text, g] = await Promise.all([fs.promises.statfs(path.parse(SYS32).root).catch(() => null), run('netstat.exe', ['-e']), gpuLoad()]);
  const n = readNetstat(text); const at = Date.now(); const prev = net;
  if (n) net = { ...n, at };
  return {
    cpu, gpu: g, ram: Math.round((1 - os.freemem() / os.totalmem()) * 100),
    disk: disk ? Math.round((1 - disk.bfree / disk.blocks) * 100) : null,
    rx: n && prev ? rate(prev.rx, n.rx, at - prev.at) : 0, tx: n && prev ? rate(prev.tx, n.tx, at - prev.at) : 0,
  };
}
/** Un seul relevé à la fois : sur un PC chargé, les demandes ne s'empilent pas. */
const stats = () => { pending ||= read().finally(() => { pending = null; }); return pending; };

module.exports = { stats, cpuLoad, readNetstat, rate };
