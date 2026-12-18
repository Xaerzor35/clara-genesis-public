import { useState } from 'react';
import { Refrigerator, Camera, Loader2, Sparkles, ShoppingCart, CalendarPlus, X } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { shrinkImage } from '../attachments.js';
import { visionModelName } from '../ocr.js';
import { FRIDGE_PROMPT, parseIngredients, recipesPrompt, parseRecipes, missingToShopping } from '../fridge.js';
import { onPress } from './ui.jsx';

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

/** Photo du frigo → ingrédients → repas possibles → menu de la semaine et courses. Tout reste local. */
export default function FridgeMenu({ f, up, settings, log }) {
  const [ings, setIngs] = useState([]);
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState('');
  const [recipes, setRecipes] = useState([]);
  const [open, setOpen] = useState(null);
  const vision = visionModelName();

  const photo = async () => {
    const [p] = await bridge.fs.pickFiles();
    if (!p) return;
    const r = await bridge.fs.read(p);
    if (!r.ok || r.kind !== 'image') return alert('Choisissez une photo (jpg, png…).');
    setBusy('Je regarde la photo…');
    try {
      const img = await shrinkImage(r.image, r.mime);
      const found = parseIngredients(parseJson(await askOnce({ model: vision, json: true, temperature: 0.1, prompt: FRIDGE_PROMPT, images: [img] })));
      setIngs((l) => [...new Set([...l, ...found])]);
      if (!found.length) alert('Je n’ai reconnu aucun aliment sur cette photo.');
    } catch (e) { alert('Lecture de la photo impossible : ' + e.message); }
    setBusy('');
  };
  const addTyped = () => { setIngs((l) => [...new Set([...l, ...parseIngredients(extra)])]); setExtra(''); };
  const suggest = async () => {
    setBusy('Je cherche des idées de repas…');
    try { setRecipes(parseRecipes(parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.7, prompt: recipesPrompt(ings, { prefs: settings.menuPrefs || '', people: settings.menuPeople || 2 }) })))); } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy('');
  };
  const toShopping = (list) => {
    const items = missingToShopping(list, f.shopping);
    if (!items.length) return alert('Rien à ajouter : tout est déjà sur la liste ou dans le frigo.');
    up((x) => ({ shopping: [...(x.shopping || []), ...items.map((n) => ({ id: uid(), name: n, done: false }))] }));
    log(`Courses : ${items.join(', ')}`);
    alert(`${items.length} article(s) ajouté(s) à la liste de courses.`);
  };
  const toMenu = (r, day, slot) => {
    up((x) => ({ menu: { ...(x.menu || {}), [day]: { ...(x.menu?.[day] || {}), [slot]: r.name } } }));
    log(`Menu : ${r.name} (${day} ${slot})`);
  };

  return (
    <section className="card fridge">
      <div className="card-head"><Refrigerator size={18} className="ic" /><h3>Que cuisiner avec ce que j’ai ?</h3></div>
      <div className="form-row">
        <button className="btn ghost" onClick={photo} disabled={!!busy || !vision || !bridge.isDesktop} title={vision ? 'Photo du frigo ou du placard' : 'Lancez dans Strata un modèle qui voit les images'}><Camera size={15} /> Photo du frigo</button>
        <input className="field" value={extra} onChange={(e) => setExtra(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTyped()} placeholder="…ou tapez : oeufs, courgette, riz, fromage" aria-label="Ingrédients" />
        <button className="btn ghost" onClick={addTyped} disabled={!extra.trim()}>Ajouter</button>
      </div>
      {ings.length > 0 && (
        <div className="fridge-ings">
          {ings.map((i) => <span key={i} className="chip">{i} <button className="muted" aria-label={`Retirer ${i}`} onClick={() => setIngs((l) => l.filter((x) => x !== i))}><X size={11} /></button></span>)}
          <button className="btn" onClick={suggest} disabled={!!busy || !settings.model}><Sparkles size={15} /> Idées de repas</button>
        </div>
      )}
      {busy && <p className="muted"><Loader2 size={14} className="spin" /> {busy}</p>}
      {recipes.length > 0 && (
        <>
          <div className="fridge-recipes">
            {recipes.map((r, k) => (
              <div key={k} className="fridge-recipe">
                <div className="fr-head" role="button" tabIndex={0} aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)} onKeyDown={onPress(() => setOpen(open === k ? null : k))}><b>{r.name}</b> <small className="muted">{r.time}</small></div>
                <small className="muted">Avec : {r.uses.join(', ') || '—'}{r.missing.length ? ` · À acheter : ${r.missing.join(', ')}` : ' · rien à acheter'}</small>
                {open === k && <ol className="fr-steps">{r.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
                <div className="fr-actions">
                  <select className="field small" defaultValue="" onChange={(e) => { if (e.target.value) { const [d, s] = e.target.value.split('|'); toMenu(r, d, s); e.target.value = ''; } }} aria-label="Ajouter au menu">
                    <option value="">Ajouter au menu…</option>
                    {DAYS.flatMap((d) => [<option key={d + 'm'} value={`${d}|midi`}>{d} midi</option>, <option key={d + 's'} value={`${d}|soir`}>{d} soir</option>])}
                  </select>
                  {r.missing.length > 0 && <button className="pill" onClick={() => toShopping([r])}><ShoppingCart size={12} /> Manquants aux courses</button>}
                </div>
              </div>
            ))}
          </div>
          <button className="pill" style={{ marginTop: 8 }} onClick={() => toShopping(recipes)}><CalendarPlus size={12} /> Tous les manquants aux courses</button>
        </>
      )}
    </section>
  );
}
