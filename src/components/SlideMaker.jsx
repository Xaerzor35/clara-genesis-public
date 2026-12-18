import { useState } from 'react';
import { Presentation, Sparkles, Loader2, FileDown, Trash2, FileUp, Plus } from 'lucide-react';
import { bridge } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { deckPrompt, normalizeDeck } from '../makers.js';

/** Diaporama : une note ou un document → plan de diapos modifiable → PowerPoint (.pptx) avec notes de l'orateur. */
export default function SlideMaker({ data, settings }) {
  const [text, setText] = useState('');
  const [n, setN] = useState(8);
  const [audience, setAudience] = useState('');
  const [deck, setDeck] = useState(null);
  const [busy, setBusy] = useState(false);
  const notes = data.notes || [];

  const fromDoc = async () => { const r = await bridge.doc.markdown(); if (r?.ok) setText(r.md.slice(0, 14000)); else if (r) alert(r.error); };
  const plan = async () => {
    setBusy(true);
    try {
      const d = normalizeDeck(parseJson(await askOnce({ model: settings.model, prompt: deckPrompt(text, n, audience), json: true, temperature: 0.4 })));
      if (!d) throw new Error('Le modèle n’a pas proposé de diapositives. Réessayez ou raccourcissez le texte.');
      setDeck(d);
    } catch (e) { alert(e.message); } finally { setBusy(false); }
  };
  const upSlide = (i, patch) => setDeck((d) => ({ ...d, slides: d.slides.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const save = async () => { const r = await bridge.pptx.save(deck); if (r && !r.ok && !r.canceled) alert(r.error); };

  return (
    <section className="card">
      <div className="card-head"><Presentation size={18} className="ic" /><h3>Diaporama PowerPoint</h3></div>
      {!deck ? (
        <>
          <div className="form-row">
            <select className="field small" value="" onChange={(e) => { const x = notes.find((y) => y.id === e.target.value); if (x) setText(`${x.title || ''}\n\n${x.body || ''}`); }} aria-label="Partir d’une note">
              <option value="">Partir d’une note…</option>
              {notes.slice(0, 100).map((x) => <option key={x.id} value={x.id}>{(x.title || 'Sans titre').slice(0, 50)}</option>)}
            </select>
            <button className="btn ghost" onClick={fromDoc}><FileUp size={15} /> D’un document</button>
          </div>
          <textarea className="field" rows={10} placeholder="Collez le contenu ou décrivez le sujet de la présentation…" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="form-row" style={{ marginTop: 6 }}>
            <label className="muted" style={{ fontSize: 12.5 }}>Diapos <input className="field small" type="number" min={3} max={25} value={n} onChange={(e) => setN(Number(e.target.value) || 8)} style={{ width: 64 }} /></label>
            <input className="field small" placeholder="Public (ex. mon équipe, un client)" value={audience} onChange={(e) => setAudience(e.target.value)} />
            <button className="btn" onClick={plan} disabled={busy || !text.trim()}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Préparer le plan</button>
          </div>
        </>
      ) : (
        <>
          <div className="form-row">
            <input className="field" value={deck.title} onChange={(e) => setDeck({ ...deck, title: e.target.value })} aria-label="Titre" style={{ fontWeight: 700 }} />
            <input className="field" value={deck.subtitle} onChange={(e) => setDeck({ ...deck, subtitle: e.target.value })} placeholder="Sous-titre" aria-label="Sous-titre" />
          </div>
          <div className="list">
            {deck.slides.map((s, i) => (
              <div key={i} className="item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                <div className="form-row"><b style={{ color: 'var(--orange)' }}>{i + 1}</b>
                  <input className="field" value={s.title} onChange={(e) => upSlide(i, { title: e.target.value })} aria-label={`Titre de la diapo ${i + 1}`} />
                  <button className="muted" title="Retirer" onClick={() => setDeck({ ...deck, slides: deck.slides.filter((_, k) => k !== i) })}><Trash2 size={14} /></button></div>
                <textarea className="field" rows={Math.max(2, s.bullets.length)} value={s.bullets.join('\n')} onChange={(e) => upSlide(i, { bullets: e.target.value.split('\n') })} aria-label="Points (un par ligne)" />
                <textarea className="field" rows={2} value={s.notes} onChange={(e) => upSlide(i, { notes: e.target.value })} placeholder="Notes de l’orateur" aria-label="Notes de l’orateur" style={{ fontSize: 12.5 }} />
              </div>
            ))}
          </div>
          <div className="form-row" style={{ marginTop: 8 }}>
            <button className="btn ghost" onClick={() => setDeck({ ...deck, slides: [...deck.slides, { title: 'Nouvelle diapo', bullets: [], notes: '' }] })}><Plus size={15} /> Diapo</button>
            <button className="btn ghost" onClick={() => setDeck(null)}>Recommencer</button>
            <button className="btn" onClick={save} style={{ marginLeft: 'auto' }}><FileDown size={15} /> Enregistrer le PowerPoint</button>
          </div>
        </>
      )}
    </section>
  );
}
