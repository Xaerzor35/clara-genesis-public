import { useEffect, useRef, useState } from 'react';
import { Clapperboard, Dices, Library, Plus, Trash2, Send, Loader2, Volume2, VolumeX, ImagePlus, FileDown, Heart, Backpack, Star, Sparkles, ArrowLeft } from 'lucide-react';
import { bridge } from '../bridge.js';
import { askOnce, parseJson } from '../ai.js';
import { PageTitle, Tabs, Switch, Empty } from '../components/ui.jsx';
import { speak, stopSpeaking } from '../voice.js';
import { STATS, UNIVERSES, CLASSES, newGame, rollD20, gmSystem, gmMessages, parseTurn, applyTurn, say, rollText, needsSummary, summaryPrompt, gameMarkdown,
  MEDIA, MEDIA_STATUS, upsertMedia, tastePrompt, parseAdvice } from '../leisure.js';

export default function Leisure({ data, settings, sdOnline, exportDoc }) {
  const [tab, setTab] = useState('rpg');
  return (
    <div className="page">
      <PageTitle icon={Clapperboard} title="Loisirs" sub="Une aventure dont vous êtes le héros, et tout ce que vous avez envie de voir, lire ou jouer." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'rpg', label: 'Jeu de rôle', icon: Dices, count: (data.rpgGames || []).length || undefined },
        { id: 'library', label: 'Médiathèque', icon: Library, count: (data.library || []).length || undefined },
      ]} />
      {tab === 'rpg' && <Rpg data={data} settings={settings} sdOnline={sdOnline} exportDoc={exportDoc} />}
      {tab === 'library' && <Media data={data} settings={settings} />}
    </div>
  );
}

function Rpg({ data, settings, sdOnline, exportDoc }) {
  const { rpgGames = [], setRpgGames } = data;
  const [openId, setOpenId] = useState(null);
  const [f, setF] = useState({ name: '', cls: 'rodeur', universe: 'fantasy', idea: '' });
  const game = rpgGames.find((g) => g.id === openId);
  if (game) return <Game key={game.id} g={game} settings={settings} sdOnline={sdOnline} exportDoc={exportDoc} onBack={() => setOpenId(null)} save={(fn) => setRpgGames((l) => l.map((x) => (x.id === game.id ? fn(x) : x)))} />;
  const start = () => { const g = newGame(f); setRpgGames((l) => [g, ...(l || [])]); data.log(`Aventure commencée : ${g.title}`); setOpenId(g.id); };
  return (
    <>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><Dices size={18} className="ic" /><h3>Nouvelle aventure</h3></div>
        <div className="form-row">
          <input className="field" placeholder="Nom du personnage" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <select className="field" aria-label="Classe" value={f.cls} onChange={(e) => setF({ ...f, cls: e.target.value })}>{Object.entries(CLASSES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select>
          <select className="field" aria-label="Univers" value={f.universe} onChange={(e) => setF({ ...f, universe: e.target.value })}>{Object.entries(UNIVERSES).map(([k, u]) => <option key={k} value={k}>{u.label}</option>)}</select>
        </div>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <input className="field" placeholder="Une idée de départ ? (facultatif)" value={f.idea} onChange={(e) => setF({ ...f, idea: e.target.value })} />
          <button className="btn" onClick={start} disabled={!f.name.trim() || !settings.model}><Dices size={15} /> Commencer</button>
        </div>
        <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>{UNIVERSES[f.universe].pitch[0].toUpperCase() + UNIVERSES[f.universe].pitch.slice(1)}. CLARA raconte, vous décidez, les dés tranchent.</p>
      </section>
      {!rpgGames.length && <Empty icon={Dices} action="Créer mon personnage" focus="Nom du personnage">Aucune aventure en cours. Choisissez un nom, une classe et un univers : CLARA plante le décor et vous laisse décider.</Empty>}
      <div className="list">{rpgGames.map((g) => (
        <div key={g.id} className="item"><Dices size={16} /><button className="txt" style={{ textAlign: 'left' }} onClick={() => setOpenId(g.id)}><b>{g.title}</b><br /><small className="muted">{g.over ? 'Terminée' : `PV ${g.hero.hp}/${g.hero.maxHp}`} · {g.log.length} échanges · {new Date(g.updated).toLocaleDateString('fr-FR')}</small></button>
          <button className="pill" onClick={() => setOpenId(g.id)}>{g.over ? 'Relire' : 'Continuer'}</button>
          <button className="muted" title="Supprimer l’aventure" onClick={() => data.removeWithUndo(setRpgGames, (x) => x.id === g.id, 'Aventure supprimée')}><Trash2 size={14} /></button></div>
      ))}</div>
    </>
  );
}

function Game({ g, save, settings, sdOnline, exportDoc, onBack }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [voice, setVoice] = useState(false);
  const end = useRef(null); const started = useRef(false); const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; stopSpeaking(); }; }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [g.log.length, busy]);
  useEffect(() => {
    const back = (e) => { e.preventDefault(); onBack(); };
    window.addEventListener('clara:back', back); return () => window.removeEventListener('clara:back', back);
  }, []);

  /** Un passage du maître du jeu à partir de l'état `cur` (déjà enregistré). */
  const play = async (cur) => {
    setBusy('CLARA raconte…'); setErr('');
    try {
      let t = null;
      for (let i = 0; i < 2 && !t; i++) t = parseTurn(parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.85, system: gmSystem(cur), messages: cur.log.length ? gmMessages(cur) : [{ role: 'user', content: 'Commence l’aventure : plante le décor et une première situation qui demande une décision.' }] })));
      if (!t) throw new Error('la réponse était illisible');
      const next = applyTurn(cur, t);
      save(() => next);
      if (live.current) { setBusy(''); if (voice) speak(t.text, settings); }
      if (needsSummary(next)) { // résumé en arrière-plan : la suite reste cohérente sans tout relire
        const s = await askOnce({ model: settings.model, temperature: 0.2, prompt: summaryPrompt(next) });
        save((x) => ({ ...x, summary: s.slice(0, 2000), summaryUpTo: next.log.length - 14 }));
      }
    } catch (e) { if (live.current) setErr(`CLARA n’a pas pu continuer : ${e.message || e}. Réessayez.`); }
    if (live.current) setBusy('');
  };
  useEffect(() => { if (!g.log.length && !started.current) { started.current = true; play(g); } }, []);
  const act = (t) => { const v = t.trim(); if (!v || busy || g.over) return; stopSpeaking(); setText(''); const n = say(g, v); save(() => n); play(n); };
  const roll = () => { const r = rollD20(g.hero, g.roll.stat, g.roll.dc); const n = say(g, rollText(r), r); save(() => n); play(n); };
  const draw = async () => {
    const last = [...g.log].reverse().find((m) => m.who === 'mj'); if (!last) return;
    setBusy('Illustration…'); setErr('');
    try {
      const { toSdPrompt } = await import('./ImageStudio.jsx');
      const r = await bridge.img.generate(await toSdPrompt(settings.model, `Illustration d’une scène : ${last.text.slice(0, 500)}`), {});
      if (!r.ok) throw new Error(r.error);
      const { thumb } = await import('../photoAsk.js');
      const small = await thumb(r.image.replace(/^data:[^,]+,/, ''), 640);
      save((x) => ({ ...x, log: x.log.map((m) => (m.id === last.id ? { ...m, image: small } : m)) }));
    } catch (e) { setErr('Illustration impossible : ' + (e.message || e)); }
    setBusy('');
  };
  const waiting = g.log.length > 0 && g.log[g.log.length - 1].who === 'joueur' && !busy;
  return (
    <div className="rpg">
      <section className="card rpg-story">
        <div className="card-head"><button className="icon-btn" title="Retour aux aventures" onClick={onBack}><ArrowLeft size={16} /></button><h3>{g.title}</h3>
          <button className="icon-btn" style={{ marginLeft: 'auto' }} title="Exporter le récit" onClick={() => exportDoc(g.title, gameMarkdown(g))} disabled={!g.log.length}><FileDown size={15} /></button></div>
        <div className="rpg-log" aria-live="polite">
          {g.log.map((m) => (
            <div key={m.id} className={'rpg-msg ' + m.who + (m.dice ? ' dice' : '')}>
              {m.dice && <b className={m.dice.ok ? 'ok' : 'ko'}><Dices size={14} /> {m.dice.d}</b>}
              {m.image && <img src={`data:image/jpeg;base64,${m.image}`} alt="" />}
              <p>{m.text}</p>
              {(m.hp || m.gain || m.lose) && <small className="muted">{[m.hp && `${m.hp > 0 ? '+' : ''}${m.hp} PV`, m.gain && `Gagné : ${m.gain.join(', ')}`, m.lose && `Perdu : ${m.lose.join(', ')}`].filter(Boolean).join(' · ')}</small>}
            </div>
          ))}
          {busy && <p className="muted" role="status"><Loader2 size={14} className="spin" /> {busy}</p>}
          <div ref={end} />
        </div>
        {err && <p className="mcp-error">{err}</p>}
        {(waiting || (err && !g.log.length)) && <button className="btn ghost" onClick={() => play(g)}>Relancer CLARA</button>}
        {g.over ? <p><b>{g.hero.hp ? 'Fin de l’aventure.' : `${g.hero.name} est hors de combat. Fin de l’aventure.`}</b></p>
          : g.roll ? <button className="btn rpg-roll" onClick={roll} disabled={!!busy}><Dices size={18} /> Lancer le dé : {STATS[g.roll.stat]} +{g.hero.stats[g.roll.stat]} contre {g.roll.dc}{g.roll.why ? ` (${g.roll.why})` : ''}</button>
            : <>
              {g.choices.length > 0 && <div className="pchips" style={{ marginBottom: 10 }}>{g.choices.map((c) => <button key={c} className="pchip" onClick={() => act(c)} disabled={!!busy}>{c}</button>)}</div>}
              <div className="form-row" style={{ marginBottom: 0 }}><input className="field" placeholder="Que faites-vous ?" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && act(text)} disabled={!!busy || waiting} />
                <button className="btn" onClick={() => act(text)} disabled={!!busy || waiting || !text.trim()} aria-label="Envoyer"><Send size={15} /></button></div></>}
      </section>
      <aside className="card rpg-sheet">
        <h3>{g.hero.name}</h3><p className="muted">{CLASSES[g.hero.cls]?.label}</p>
        <p><Heart size={14} /> {g.hero.hp}/{g.hero.maxHp} <span className="mini-bar" style={{ width: 90 }}><i style={{ width: (g.hero.hp / g.hero.maxHp) * 100 + '%' }} /></span></p>
        <dl className="kv">{Object.entries(STATS).map(([k, l]) => <div key={k} style={{ display: 'contents' }}><dt>{l}</dt><dd>+{g.hero.stats[k]}</dd></div>)}</dl>
        <p><Backpack size={14} /> {g.hero.items.join(', ') || 'Rien'}</p>
        <div className="opt"><div><b>{voice ? <Volume2 size={14} /> : <VolumeX size={14} />} Lire à voix haute</b></div><Switch label="Lire à voix haute" on={voice} onChange={(v) => { setVoice(v); if (!v) stopSpeaking(); }} /></div>
        {sdOnline && <button className="btn ghost" onClick={draw} disabled={!!busy || !g.log.length}><ImagePlus size={15} /> Illustrer la scène</button>}
      </aside>
    </div>
  );
}

function Stars({ value, onChange, label }) {
  return <span className="stars" role="group" aria-label={`Note de ${label}`}>{[1, 2, 3, 4, 5].map((n) => <button key={n} className={n <= value ? 'on' : ''} aria-label={`${n} sur 5`} aria-pressed={n === value} onClick={() => onChange(n === value ? 0 : n)}><Star size={14} /></button>)}</span>;
}

function Media({ data, settings }) {
  const { library = [], setLibrary } = data;
  const [n, setN] = useState({ title: '', creator: '', type: 'film', status: 'envie' });
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [wish, setWish] = useState('');
  const [advice, setAdvice] = useState(null);
  const [busy, setBusy] = useState(false);
  const up = (id, patch) => setLibrary((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const add = () => { if (!n.title.trim()) return; setLibrary((l) => upsertMedia(l || [], n).list); setN({ ...n, title: '', creator: '' }); };
  const suggest = async () => {
    setBusy(true); setAdvice(null);
    try { setAdvice(parseAdvice(parseJson(await askOnce({ model: settings.model, json: true, temperature: 0.7, prompt: tastePrompt(library, type, wish) })), library)); } catch (e) { alert('Erreur IA : ' + e.message); }
    setBusy(false);
  };
  const list = library.filter((x) => (!type || x.type === type) && (!status || x.status === status) && (!q.trim() || `${x.title} ${x.creator}`.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="form-row" style={{ flexWrap: 'wrap' }}>
          <input className="field" placeholder="Titre" value={n.title} onChange={(e) => setN({ ...n, title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <input className="field" placeholder="Auteur, réalisateur, studio" value={n.creator} onChange={(e) => setN({ ...n, creator: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <select className="field small" aria-label="Type d’œuvre" value={n.type} onChange={(e) => setN({ ...n, type: e.target.value })}>{Object.entries(MEDIA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="field small" aria-label="Statut" value={n.status} onChange={(e) => setN({ ...n, status: e.target.value })}>{Object.entries(MEDIA_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button className="btn" onClick={add} disabled={!n.title.trim()}><Plus size={15} /> Ajouter</button>
        </div>
        <div className="form-row" style={{ marginBottom: 0, flexWrap: 'wrap' }}>
          <input className="field" placeholder="Filtrer ma liste" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="field small" aria-label="Filtrer par type" value={type} onChange={(e) => setType(e.target.value)}><option value="">Tous les types</option>{Object.entries(MEDIA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="field small" aria-label="Filtrer par statut" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tous</option>{Object.entries(MEDIA_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>
      </section>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><Sparkles size={18} className="ic" /><h3>Que regarder, lire ou jouer ?</h3></div>
        <div className="form-row" style={{ marginBottom: 0 }}><input className="field" placeholder="Une envie ? (court et drôle, dépaysant…)" value={wish} onChange={(e) => setWish(e.target.value)} />
          <button className="btn" onClick={suggest} disabled={busy || !settings.model}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Conseille-moi</button></div>
        {advice && <div className="list" style={{ marginTop: 12 }}>{advice.map((a) => <div key={a.title} className="item"><span className="txt"><b>{a.title}</b> <small className="muted">{MEDIA[a.type]}{a.creator ? ` · ${a.creator}` : ''}{a.year ? ` · ${a.year}` : ''}</small><br /><small>{a.why}</small></span>
          <button className="pill" onClick={() => { setLibrary((l) => upsertMedia(l || [], a).list); setAdvice((l) => l.filter((x) => x !== a)); }}><Plus size={12} /> À découvrir</button></div>)}
          {!advice.length && <p className="muted">Pas de nouvelle idée. Notez quelques œuvres ou précisez votre envie.</p>}
          <p className="muted" style={{ fontSize: 12 }}>Conseils d’une IA locale : un titre ou une date peut être faux.</p></div>}
      </section>
      <div className="list">{list.slice(0, 300).map((x) => (
        <div key={x.id} className="item media"><span className="txt"><b>{x.title}</b> <small className="muted">{MEDIA[x.type]}{x.creator ? ` · ${x.creator}` : ''}{x.year ? ` · ${x.year}` : ''}</small>{x.why && !x.rating && <><br /><small className="muted">{x.why}</small></>}</span>
          <input className="field" style={{ maxWidth: 260 }} placeholder="Où j’en suis, mon avis…" aria-label={`Avis sur ${x.title}`} value={x.note} onChange={(e) => up(x.id, { note: e.target.value })} />
          <Stars value={x.rating} label={x.title} onChange={(v) => up(x.id, { rating: v })} />
          <select className="field small" aria-label={`Statut de ${x.title}`} value={x.status} onChange={(e) => up(x.id, { status: e.target.value })}>{Object.entries(MEDIA_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button className="muted" title="Retirer" onClick={() => data.removeWithUndo(setLibrary, (y) => y.id === x.id, `« ${x.title} » retiré`)}><Trash2 size={14} /></button></div>
      ))}{!list.length && (library.length ? <p className="muted">Rien ne correspond à ces filtres.</p> : <Empty icon={Clapperboard} action="Inscrire un titre" focus="Titre">Ajoutez vos films, séries, livres et jeux. Notez-les : CLARA vous conseille selon vos goûts.</Empty>)}</div>
    </>
  );
}
