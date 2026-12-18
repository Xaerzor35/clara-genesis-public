import { useMemo, useState } from 'react';
import LangCoach from '../components/LangCoach.jsx';
import Homework from '../components/Homework.jsx';
import { GraduationCap, Plus, Loader2, Eye, Check, RotateCcw, Trash2, Play } from 'lucide-react';
import { uid, localDate } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { PageTitle, Empty } from '../components/ui.jsx';
import { cardsPrompt, normalizeCards, review, dueCards, mastery } from '../flashcards.js';

/** Révision : cartes tirées des notes et documents, revues à intervalles croissants. */
export default function Revision({ data, settings }) {
  const { flashcards: cards = [], setFlashcards, notes = [], knowledge = [], log } = data;
  const today = localDate();
  const [src, setSrc] = useState('');
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState(null); // { deck, queue: [ids], shown, done, ok }

  const decks = useMemo(() => {
    const m = new Map();
    for (const c of cards) { const d = m.get(c.deck) || { name: c.deck, cards: [] }; d.cards.push(c); m.set(c.deck, d); }
    return [...m.values()].sort((a, b) => dueCards(b.cards, today).length - dueCards(a.cards, today).length);
  }, [cards, today]);
  const dueAll = dueCards(cards, today);

  const create = async () => {
    if (!settings.model) return alert('Choisissez d’abord un modèle d’IA (Paramètres › Modèles).');
    let title = 'Texte collé'; let text = paste;
    if (src.startsWith('n:')) { const n = notes.find((x) => x.id === src.slice(2)); title = n?.title; text = n?.body; }
    if (src.startsWith('k:')) { const d = knowledge.find((x) => x.id === src.slice(2)); title = d?.title; text = (d?.chunks || []).map((c) => c.text).join('\n'); }
    if (!String(text || '').trim()) return;
    setBusy(true);
    try {
      const out = normalizeCards(parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.3, prompt: cardsPrompt(title, text) })), { deck: title, source: src || 'texte', today, uid });
      if (!out.length) throw new Error('aucune carte proposée');
      setFlashcards((l) => [...(l || []), ...out]);
      log?.(`${out.length} cartes de révision : ${title}`);
      setPaste(''); setSrc('');
    } catch (e) { alert('Création impossible : ' + e.message); }
    setBusy(false);
  };

  const startSession = (deck = null) => {
    const queue = dueCards(cards, today, deck).slice(0, 30).map((c) => c.id);
    if (queue.length) setSession({ deck, queue, shown: false, done: 0, ok: 0 });
  };
  const answer = (knew) => {
    const id = session.queue[0];
    setFlashcards((l) => l.map((c) => (c.id === id ? review(c, knew, today) : c)));
    setSession((s) => ({ ...s, queue: knew ? s.queue.slice(1) : [...s.queue.slice(1), id].slice(0, 60), shown: false, done: s.done + 1, ok: s.ok + (knew ? 1 : 0) }));
  };
  const current = session && cards.find((c) => c.id === session.queue[0]);

  if (session) {
    return (
      <div className="page revision">
        <PageTitle icon={GraduationCap} title="Révision" sub={session.deck || 'Toutes les cartes du jour'}>
          <button className="btn ghost" onClick={() => setSession(null)}>Terminer</button>
        </PageTitle>
        {current ? (
          <div className="flash-card card" onClick={() => !session.shown && setSession({ ...session, shown: true })}>
            <small className="muted">{session.queue.length} carte{session.queue.length > 1 ? 's' : ''} restante{session.queue.length > 1 ? 's' : ''} · {current.deck}</small>
            <h2>{current.q}</h2>
            {session.shown
              ? <><p className="flash-answer">{current.a}</p>
                <div className="flash-btns">
                  <button className="btn ghost" onClick={(e) => { e.stopPropagation(); answer(false); }}><RotateCcw size={15} /> À revoir</button>
                  <button className="btn" onClick={(e) => { e.stopPropagation(); answer(true); }} autoFocus><Check size={15} /> Je savais</button>
                </div></>
              : <button className="btn ghost" onClick={() => setSession({ ...session, shown: true })} autoFocus><Eye size={15} /> Voir la réponse</button>}
          </div>
        ) : (
          <div className="card empty"><h2>Bravo ! 🎉</h2><p>{session.done} réponse{session.done > 1 ? 's' : ''}, dont {session.ok} juste{session.ok > 1 ? 's' : ''}. Prochaines révisions programmées automatiquement.</p>
            <button className="btn" onClick={() => setSession(null)}>Revenir aux paquets</button></div>
        )}
      </div>
    );
  }

  return (
    <div className="page revision">
      <PageTitle icon={GraduationCap} title="Révision" sub="Des cartes tirées de vos notes et documents, revues juste quand il faut pour bien retenir.">
        <button className="btn" disabled={!dueAll.length} onClick={() => startSession()}><Play size={15} /> Réviser ({dueAll.length})</button>
      </PageTitle>
      <Homework settings={settings} />
      <LangCoach data={data} settings={settings} />
      <section className="card">
        <div className="card-head"><Plus size={18} className="ic" /><h3>Créer des cartes</h3></div>
        <div className="form-row">
          <select className="field" value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Source des cartes">
            <option value="">Texte collé ci-dessous</option>
            {notes.length > 0 && <optgroup label="Notes">{notes.slice(0, 100).map((n) => <option key={n.id} value={'n:' + n.id}>{n.title}</option>)}</optgroup>}
            {knowledge.length > 0 && <optgroup label="Documents">{knowledge.slice(0, 100).map((d) => <option key={d.id} value={'k:' + d.id}>{d.title}</option>)}</optgroup>}
          </select>
          <button className="btn" onClick={create} disabled={busy || (!src && !paste.trim())}>{busy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />} Créer</button>
        </div>
        {!src && <textarea className="field" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Collez un cours, un article, une procédure…" aria-label="Texte à réviser" />}
      </section>
      <div className="deck-list">
        {decks.map((d) => {
          const due = dueCards(d.cards, today).length;
          return (
            <div key={d.name} className="card deck">
              <b>{d.name}</b>
              <small className="muted">{d.cards.length} cartes · {mastery(d.cards)} % maîtrisées</small>
              <div className="deck-bar"><i style={{ width: mastery(d.cards) + '%' }} /></div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="btn sm" disabled={!due} onClick={() => startSession(d.name)}><Play size={13} /> {due ? `Réviser (${due})` : 'À jour'}</button>
                <button className="icon-btn" title="Supprimer le paquet" onClick={() => window.confirm(`Supprimer les ${d.cards.length} cartes « ${d.name} » ?`) && setFlashcards((l) => l.filter((c) => c.deck !== d.name))}><Trash2 size={14} /></button>
              </div>
            </div>
          );
        })}
        {!decks.length && <Empty icon={GraduationCap} action="Coller un texte" focus="Collez un cours" disabled={!!src}>Aucune carte pour l’instant : choisissez une note ou un document ci-dessus.</Empty>}
      </div>
    </div>
  );
}
