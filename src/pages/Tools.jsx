import { useEffect, useState } from 'react';
import {
  Wrench, FileText, Calculator, FolderOpen, Activity, Settings2, Paintbrush, Terminal, Scissors, Trash2, Loader2, Sparkles, Cpu,
  Monitor, Wifi, RefreshCw, HardDrive, Lock, AppWindow, Volume2, Battery,
} from 'lucide-react';
import { bridge } from '../bridge.js';
import { fmtBytes } from '../ai.js';
import { PageTitle, Gauge } from '../components/ui.jsx';
import { useStats } from '../hooks/useStats.js';
import ImageStudio from './ImageStudio.jsx';
import PcCare from '../components/PcCare.jsx';
import { ClipHistory, Workspaces } from '../components/DeskTools.jsx';

const APPS = [
  { id: 'notepad', label: 'Bloc-notes', icon: FileText },
  { id: 'calc', label: 'Calculatrice', icon: Calculator },
  { id: 'explorer', label: 'Explorateur', icon: FolderOpen },
  { id: 'taskmgr', label: 'Gestionnaire des tâches', icon: Activity },
  { id: 'control', label: 'Panneau de configuration', icon: Settings2 },
  { id: 'paint', label: 'Paint', icon: Paintbrush },
  { id: 'cmd', label: 'Invite de commandes', icon: Terminal },
  { id: 'snip', label: 'Capture d’écran', icon: Scissors },
];

const SETTINGS = [
  { id: 'ms-settings:display', label: 'Affichage', icon: Monitor },
  { id: 'ms-settings:network', label: 'Réseau', icon: Wifi },
  { id: 'ms-settings:windowsupdate', label: 'Windows Update', icon: RefreshCw },
  { id: 'ms-settings:storagesense', label: 'Stockage', icon: HardDrive },
  { id: 'ms-settings:privacy', label: 'Confidentialité', icon: Lock },
  { id: 'ms-settings:appsfeatures', label: 'Applications', icon: AppWindow },
  { id: 'ms-settings:sound', label: 'Son', icon: Volume2 },
  { id: 'ms-settings:powersleep', label: 'Alimentation', icon: Battery },
];

export default function Tools({ onAsk, settings, setSettings, data }) {
  const stats = useStats(2000);
  const [info, setInfo] = useState(null);
  const [procs, setProcs] = useState([]);
  const [temp, setTemp] = useState(null);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    bridge.sys.info().then(setInfo);
    const load = () => bridge.sys.processes().then(setProcs).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  const measure = async () => { setTemp({ loading: true }); setTemp(await bridge.tools.tempSize()); };
  const clean = async () => {
    if (!window.confirm('Supprimer les fichiers temporaires de plus de 24 h (dossier %TEMP%) ?\nLes fichiers en cours d’utilisation sont ignorés automatiquement.')) return;
    setCleaning(true);
    const r = await bridge.tools.tempClean();
    setCleaning(false);
    alert(`${r.removed} fichier(s) supprimé(s) — ${fmtBytes(r.freed)} libérés.`);
    measure();
  };

  return (
    <div className="page">
      <PageTitle icon={Wrench} title="Outils" sub="Votre PC en un coup d'œil, et les raccourcis utiles." >
        <button className="btn" onClick={() => onAsk(`Voici l'état de mon PC : ${info?.cpu}, RAM ${info?.ram}, GPU ${info?.gpu}. Charge actuelle : CPU ${stats.cpu}%, RAM ${stats.ram}%, disque C: ${stats.disk}%. Processus les plus gourmands : ${procs.slice(0, 6).map((p) => `${p.name} (${p.cpu}% CPU, ${p.mem}% RAM)`).join(', ')}. Donne-moi un diagnostic et des conseils concrets pour l'optimiser.`)}>
          <Sparkles size={15} /> Diagnostic par CLARA</button>
      </PageTitle>

      {settings && <div style={{ marginBottom: 16 }}><ImageStudio settings={settings} setSettings={setSettings} /></div>}
      {data && <Workspaces data={data} />}
      {data && <ClipHistory settings={settings} setSettings={setSettings} data={data} onAsk={onAsk} />}
      <div className="tools-grid">
        <section className="card">
          <div className="card-head"><Cpu size={18} className="ic" /><h3>Mon PC</h3></div>
          <div className="gauges" style={{ marginBottom: 14 }}>
            <Gauge value={stats.cpu} label="CPU" /><Gauge value={stats.ram} label="RAM" /><Gauge value={stats.gpu} label="GPU" /><Gauge value={stats.disk} label="Disque" />
          </div>
          {info && (
            <dl className="kv">
              <dt>Système</dt><dd>{info.os}</dd>
              <dt>Machine</dt><dd>{info.machine || info.host}</dd>
              <dt>Processeur</dt><dd>{info.cpu}</dd>
              <dt>Mémoire</dt><dd>{info.ram}</dd>
              <dt>Carte graphique</dt><dd>{info.gpu}</dd>
              <dt>Allumé depuis</dt><dd>{info.uptime}</dd>
            </dl>
          )}
        </section>

        <section className="card">
          <div className="card-head"><Activity size={18} className="ic" /><h3>Processus actifs</h3><span className="muted right" style={{ fontSize: 11 }}>actualisé toutes les 5 s</span></div>
          <table className="table">
            <thead><tr><th>Nom</th><th>PID</th><th>CPU</th><th>RAM</th></tr></thead>
            <tbody>
              {procs.map((p) => (
                <tr key={p.pid}><td>{p.name}</td><td className="muted">{p.pid}</td>
                  <td><span className="mini-bar"><i style={{ width: Math.min(100, p.cpu) + '%' }} /></span>{p.cpu} %</td><td>{p.mem} %</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card">
          <div className="card-head"><AppWindow size={18} className="ic" /><h3>Lancer une application</h3></div>
          <div className="grid-4">
            {APPS.map((a) => <button key={a.id} className="tile" onClick={() => bridge.tools.launch(a.id)} title={a.label}><a.icon size={20} /><span className="tl" style={{ whiteSpace: 'normal' }}>{a.label}</span></button>)}
          </div>
          <div className="card-head" style={{ marginTop: 18 }}><Settings2 size={18} className="ic" /><h3>Paramètres Windows</h3></div>
          <div className="grid-4">
            {SETTINGS.map((a) => <button key={a.id} className="tile" onClick={() => bridge.tools.launch(a.id)} title={a.label}><a.icon size={18} /><span className="tl" style={{ whiteSpace: 'normal' }}>{a.label}</span></button>)}
          </div>
        </section>

        {settings && <PcCare settings={settings} setSettings={setSettings} />}

        <section className="card">
          <div className="card-head"><Trash2 size={18} className="ic" /><h3>Nettoyage des fichiers temporaires</h3></div>
          <p className="muted" style={{ fontSize: 13 }}>Libère de l'espace en supprimant les fichiers temporaires de votre session vieux de plus de 24 h. Rien d'autre n'est touché.</p>
          <div className="big-num">{temp?.loading ? <Loader2 className="spin" /> : temp ? fmtBytes(temp.total) : '—'}</div>
          <p className="muted" style={{ fontSize: 12 }}>{temp && !temp.loading ? `${temp.count} fichier(s) dans %TEMP%` : 'Cliquez sur « Analyser » pour mesurer.'}</p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn ghost" onClick={measure}><RefreshCw size={15} /> Analyser</button>
            <button className="btn" onClick={clean} disabled={cleaning}>{cleaning ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />} Nettoyer</button>
          </div>
        </section>
      </div>
    </div>
  );
}
