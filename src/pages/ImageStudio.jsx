import { useEffect, useState } from 'react';
import { ImagePlus, Loader2, Sparkles, FolderOpen, RefreshCw, AlertTriangle } from 'lucide-react';
import { bridge } from '../bridge.js';
import { askOnce } from '../ai.js';

const SIZES = [['Carré', 768, 768], ['Paysage', 1024, 640], ['Portrait', 640, 1024]];

/** Traduit et enrichit une description en français en prompt anglais pour Stable Diffusion. */
export async function toSdPrompt(model, fr) {
  if (!model) return fr;
  try {
    return (await askOnce({ model, temperature: 0.4,
      prompt: `Transforme cette description en un prompt anglais pour Stable Diffusion : sujet, style, lumière, détails, qualité (mots-clés séparés par des virgules, 60 mots max). Réponds uniquement avec le prompt.\n\nDescription : ${fr}` })).replace(/^["']|["']$/g, '');
  } catch { return fr; }
}

/** Studio d'images local (onglet d'Outils). */
export default function ImageStudio({ settings, setSettings }) {
  const [status, setStatus] = useState(null);
  const [desc, setDesc] = useState('');
  const [size, setSize] = useState(SIZES[0]);
  const [busy, setBusy] = useState('');
  const [gallery, setGallery] = useState([]);
  const check = () => { setStatus(null); bridge.img.status().then(setStatus); };
  useEffect(() => { check(); bridge.img.list().then(setGallery); }, []);

  const generate = async () => {
    if (!desc.trim()) return;
    setBusy('Préparation du prompt…');
    const prompt = await toSdPrompt(settings.model, desc.trim());
    setBusy('Génération de l’image (peut prendre une minute)…');
    const r = await bridge.img.generate(prompt, { width: size[1], height: size[2] });
    setBusy('');
    if (!r.ok) return alert('Génération impossible : ' + r.error);
    setGallery((g) => [{ file: r.file, data: r.image, prompt }, ...g]);
  };

  return (
    <section className="card">
      <div className="card-head"><ImagePlus size={18} className="ic" /><h3>Studio d'images (local)</h3>
        <span className={'pill right' + (status?.ok ? ' ok' : '')}>{!status ? 'Vérification…' : status.ok ? `Connecté · ${status.models.length} modèle(s)` : 'Serveur non détecté'}</span>
        <button className="icon-btn" title="Vérifier à nouveau" onClick={check}><RefreshCw size={14} /></button></div>
      {status && !status.ok && (
        <div className="card warn" style={{ display: 'block' }}>
          <AlertTriangle size={15} /> CLARA génère les images avec un serveur Stable Diffusion qui tourne sur votre PC (compatible Automatic1111 / Forge, lancé avec l'option <code>--api</code>).
          Installez-en un (par ex. Stable Diffusion WebUI Forge), démarrez-le, puis cliquez sur ↻.
          <div className="form-row" style={{ marginTop: 10, marginBottom: 0 }}>
            <input aria-label="Adresse de Stable Diffusion" className="field" value={settings.sdUrl || 'http://127.0.0.1:7860'} onChange={(e) => setSettings((s) => ({ ...s, sdUrl: e.target.value }))} />
          </div>
        </div>
      )}
      <textarea className="field" rows={2} placeholder="Décrivez l'image en français : un chalet dans la neige au coucher du soleil, style aquarelle…" value={desc} onChange={(e) => setDesc(e.target.value)} />
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10 }}>
        <div className="seg">{SIZES.map((s) => <button key={s[0]} className={size[0] === s[0] ? 'on' : ''} onClick={() => setSize(s)}>{s[0]}</button>)}</div>
        <span style={{ flex: 1 }} />
        {busy && <span className="muted" style={{ fontSize: 12.5 }}><Loader2 size={13} className="spin" /> {busy}</span>}
        <button className="btn" onClick={generate} disabled={!!busy || !status?.ok || !desc.trim()}><Sparkles size={15} /> Générer</button>
      </div>
      {gallery.length > 0 && (
        <div className="gallery">
          {gallery.map((g) => (
            <button key={g.file} title={g.prompt || g.file} onClick={() => bridge.fs.reveal(g.file)}>
              <img src={`data:image/png;base64,${g.data}`} alt="" /><span><FolderOpen size={12} /></span></button>
          ))}
        </div>
      )}
    </section>
  );
}
