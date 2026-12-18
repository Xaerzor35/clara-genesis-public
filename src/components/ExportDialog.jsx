import { useState } from 'react';
import { FileText, FileType2, X, Loader2 } from 'lucide-react';
import { bridge } from '../bridge.js';
import Overlay from './Overlay.jsx';

/** Choix du format d'export (Word ou PDF) d'une réponse ou d'une note. */
export default function ExportDialog({ req, onClose }) {
  const [title, setTitle] = useState(req.title || 'Document CLARA');
  const [busy, setBusy] = useState(null);
  const go = async (format) => {
    setBusy(format);
    try { if (await bridge.exportDoc(title, req.body, format)) onClose(); } catch (e) { alert('Export impossible : ' + e.message); }
    setBusy(null);
  };
  return (
    <Overlay label="Exporter le document" onClose={onClose} boxClass="export-box" style={{ paddingTop: '20vh', zIndex: 150 }}>
        <div className="card-head"><FileText size={18} className="ic" /><h3>Exporter le document</h3>
          <button className="icon-btn right" onClick={onClose} title="Fermer"><X size={15} /></button></div>
        <label className="lbl">Titre</label>
        <input aria-label="Titre" className="field" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        <div className="export-choices">
          <button onClick={() => go('docx')} disabled={!!busy}>{busy === 'docx' ? <Loader2 size={26} className="spin" /> : <FileText size={26} />}<b>Word</b><small>.docx modifiable</small></button>
          <button onClick={() => go('pdf')} disabled={!!busy}>{busy === 'pdf' ? <Loader2 size={26} className="spin" /> : <FileType2 size={26} />}<b>PDF</b><small>mis en page, prêt à partager</small></button>
        </div>
    </Overlay>
  );
}
