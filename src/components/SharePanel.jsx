import { useState } from 'react';
import { Download, Upload, Share2 } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { AGENTS } from '../agents.js';
import { exportBundle, parseBundle } from '../share.js';

/** Partage : exporter des agents créés et des savoir-faire dans un fichier, ou importer celui d'un proche. */
export default function SharePanel({ data }) {
  const agents = (data.customAgents || []).filter((a) => a.status !== 'pending');
  const skills = (data.skills || []).filter((k) => !k.pending);
  const [sel, setSel] = useState({});
  const [msg, setMsg] = useState('');
  const chosenA = agents.filter((a) => sel['a' + a.id]);
  const chosenS = skills.filter((k) => sel['s' + k.id]);

  const doExport = async () => {
    const bundle = exportBundle({ agents: chosenA, skills: chosenS, from: data.settings?.userName || '' });
    const file = await bridge.share.save(`Partage CLARA ${new Date().toLocaleDateString('fr-FR').replace(/\//g, '-')}`, JSON.stringify(bundle, null, 2));
    if (file) setMsg(`Enregistré : ${file}. Seules les fiches et méthodes sont dans le fichier (ni vos données, ni les droits accordés).`);
  };
  const doImport = async () => {
    const f = await bridge.share.open();
    if (!f) return;
    if (!f.ok) { setMsg(f.error); return; }
    const r = parseBundle(f.text, { existingAgents: [...AGENTS, ...(data.customAgents || [])], customAgents: data.customAgents || [], skills: data.skills || [], uid });
    if (r.error) { setMsg(r.error); return; }
    if (r.agents.length) data.setCustomAgents((l) => [...l, ...r.agents]);
    if (r.skills.length) data.setSkills((l) => [...r.skills, ...(l || [])]);
    data.log?.(`Import de partage : ${r.agents.length} agent(s), ${r.skills.length} savoir-faire`);
    setMsg(`${r.agents.length} agent(s) et ${r.skills.length} savoir-faire importés, à valider (Mes agents, et dans la discussion pour les savoir-faire).${r.skipped.length ? ` Ignorés : ${r.skipped.join(' ; ')}.` : ''}`);
  };

  const Row = ({ k, label, sub }) => (
    <label className="ca-right"><input type="checkbox" checked={!!sel[k]} onChange={(e) => setSel({ ...sel, [k]: e.target.checked })} /> <b>{label}</b> <small className="muted">{sub}</small></label>
  );
  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>Passez vos agents et savoir-faire d’un PC à l’autre, ou à un proche. Le fichier ne contient que les fiches (nom, consignes, méthode) : aucune donnée personnelle, aucun droit sensible. À l’import, tout arrive « proposé » et attend votre validation.</p>
      <section className="card">
        <div className="card-head"><Share2 size={18} className="ic" /><h3>Exporter</h3></div>
        <div className="share-list">
          {agents.map((a) => <Row key={a.id} k={'a' + a.id} label={a.name} sub={`agent · ${a.desc || ''}`} />)}
          {skills.map((k) => <Row key={k.id} k={'s' + k.id} label={k.title} sub="savoir-faire" />)}
          {!agents.length && !skills.length && <p className="muted">Rien à partager pour l’instant : créez un agent (Mes agents) ou laissez CLARA retenir un savoir-faire.</p>}
        </div>
        <button className="btn" disabled={!chosenA.length && !chosenS.length} onClick={doExport}><Download size={15} /> Exporter {chosenA.length + chosenS.length || ''} élément(s)</button>
      </section>
      <section className="card">
        <div className="card-head"><Upload size={18} className="ic" /><h3>Importer</h3></div>
        <button className="btn ghost" onClick={doImport}><Upload size={15} /> Ouvrir un fichier de partage (.clara.json)</button>
      </section>
      {msg && <p className="muted" role="status">{msg}</p>}
    </>
  );
}
