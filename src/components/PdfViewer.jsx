import { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Loader2, ExternalLink } from 'lucide-react';
import { bridge } from '../bridge.js';
import Overlay from './Overlay.jsx';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** Indice de page écrit dans le passage (« --- Page 3/12 --- »), s'il y en a un. */
export const pageHint = (text) => { const m = /---\s*Page\s+(\d+)\s*\/\s*\d+\s*---/i.exec(text || ''); return m ? Number(m[1]) : null; };

/**
 * Score d'une page pour un passage : nombre de mots du passage retrouvés dans la page (pur, testable).
 * `pageWords` : mots de la page ; `target` : ensemble des mots du passage.
 */
export function pageScore(pageWords, target) {
  let s = 0;
  for (const w of pageWords) if (target.has(w)) s++;
  return s;
}

/** Visionneuse PDF intégrée : ouvre le document à la page du passage cité et le surligne. */
export default function PdfViewer({ path, passage, title, onClose }) {
  const canvas = useRef(null);
  const [st, setSt] = useState({ loading: true, error: null, page: 1, pages: 0, boxes: [] });
  const pdfRef = useRef(null);
  const target = useRef(new Set(words((passage || '').replace(/---\s*Page[^-]*---/gi, ' ')).slice(0, 120)));

  const render = async (n) => {
    const pdf = pdfRef.current;
    const page = await pdf.getPage(n);
    const box = canvas.current.parentElement.getBoundingClientRect();
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2.2, Math.max(0.6, (box.width - 8) / base.width));
    const vp = page.getViewport({ scale });
    const c = canvas.current;
    const ratio = window.devicePixelRatio || 1;
    c.width = Math.round(vp.width * ratio); c.height = Math.round(vp.height * ratio);
    c.style.width = `${Math.round(vp.width)}px`; c.style.height = `${Math.round(vp.height)}px`;
    const ctx = c.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    // Surlignage : segments de texte dont la plupart des mots appartiennent au passage
    const tc = await page.getTextContent();
    const boxes = [];
    for (const it of tc.items) {
      const ws = words(it.str);
      if (!ws.length) continue;
      const hit = ws.filter((w) => target.current.has(w)).length;
      if (hit / ws.length < 0.6 || (ws.length < 2 && ws[0].length < 6)) continue;
      const [x, y] = [it.transform[4], it.transform[5]];
      const h = it.height || Math.abs(it.transform[3]) || 10;
      const r = vp.convertToViewportRectangle([x, y, x + it.width, y + h]);
      boxes.push({ left: Math.min(r[0], r[2]), top: Math.min(r[1], r[3]), width: Math.abs(r[2] - r[0]), height: Math.abs(r[3] - r[1]) });
    }
    setSt((s) => ({ ...s, loading: false, page: n, boxes }));
    if (boxes[0]) setTimeout(() => canvas.current?.parentElement?.parentElement?.scrollTo({ top: Math.max(0, boxes[0].top - 80), behavior: 'smooth' }), 30);
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await bridge.fs.readBinary(path);
        if (!r.ok) throw new Error(r.error);
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        const pdf = await pdfjs.getDocument({ data: Uint8Array.from(atob(r.data), (ch) => ch.charCodeAt(0)) }).promise;
        if (!alive) return;
        pdfRef.current = pdf;
        // Page du passage : indice écrit dans l'extrait, sinon la page qui contient le plus de ses mots
        let best = pageHint(passage);
        if (!best || best > pdf.numPages) {
          let top = -1;
          for (let i = 1; i <= pdf.numPages; i++) {
            const tc = await (await pdf.getPage(i)).getTextContent();
            const sc = pageScore(words(tc.items.map((x) => x.str).join(' ')), target.current);
            if (sc > top) { top = sc; best = i; }
          }
        }
        setSt((s) => ({ ...s, pages: pdf.numPages }));
        await render(best || 1);
      } catch (e) { if (alive) setSt((s) => ({ ...s, loading: false, error: e.message })); }
    })();
    return () => { alive = false; pdfRef.current?.destroy?.(); };
  }, [path]);  

  const go = (d) => { const n = st.page + d; if (n >= 1 && n <= st.pages) { setSt((s) => ({ ...s, loading: true })); render(n); } };
  return (
    <Overlay label={title} onClose={onClose} boxClass="export-box pdf-box" style={{ paddingTop: '4vh', zIndex: 170 }}>
        <div className="card-head"><h3 style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</h3>
          <div className="right" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {st.pages > 0 && <>
              <button className="icon-btn" onClick={() => go(-1)} disabled={st.page <= 1} title="Page précédente"><ChevronLeft size={15} /></button>
              <span className="muted" style={{ fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>Page {st.page} / {st.pages}</span>
              <button className="icon-btn" onClick={() => go(1)} disabled={st.page >= st.pages} title="Page suivante"><ChevronRight size={15} /></button>
            </>}
            <button className="pill" onClick={() => bridge.open(path)} title="Ouvrir avec le lecteur PDF de Windows"><ExternalLink size={12} /> Ouvrir</button>
            <button className="icon-btn" onClick={onClose} title="Fermer"><X size={15} /></button>
          </div></div>
        <div className="pdf-scroll">
          {st.error && <p className="error">Ouverture impossible : {st.error}</p>}
          {st.loading && !st.error && <p className="muted"><Loader2 size={13} className="spin" /> Recherche du passage dans le document…</p>}
          <div className="pdf-page">
            <canvas ref={canvas} />
            {st.boxes.map((b, i) => <i key={i} className="pdf-hl" style={b} />)}
          </div>
        </div>
    </Overlay>
  );
}
