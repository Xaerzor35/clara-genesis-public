import { useState } from 'react';
import { Telescope, Plus, Trash2, Play, Loader2, Globe, ExternalLink } from 'lucide-react';
import { bridge, uid } from '../bridge.js';
import { PageTitle, Switch, Empty } from '../components/ui.jsx';
import StatusCard from '../components/StatusCard.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { parseUrls } from '../watch.js';

/** Exemples prêts à ajouter : le formulaire s'ouvre rempli, rien ne part sur Internet avant « Ajouter ». */
const EXAMPLES = [
  { topic: 'Découvertes en astronomie', query: 'nouvelle découverte astronomie' },
  { topic: 'Sorties au cinéma', query: 'sorties cinéma de la semaine' },
  { topic: 'Prix de l’électricité', query: 'tarif réglementé électricité évolution' },
];

/** Veille : sujets surveillés (pages et/ou recherche Web), résumé du nouveau chaque jour. */
export default function Watch({ data, settings, setSettings, runWatches }) {
  const { watches = [], setWatches } = data;
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const up = (id, patch) => setWatches((l) => l.map((w) => (w.id === id ? { ...w, ...patch } : w)));

  const save = () => {
    const urls = parseUrls(form.urls);
    if (!form.topic.trim() || (!urls.length && !form.query.trim())) { setErr('Donnez un sujet, et au moins une adresse ou une recherche.'); return; }
    setWatches((l) => [...l, { id: uid(), topic: form.topic.trim(), urls, query: form.query.trim(), enabled: true, seen: {}, digests: [], created: Date.now() }]);
    setForm(null); setErr('');
  };
  const run = async (id) => { setBusy(id); setErr(''); const r = await runWatches(id); if (!r.ok) setErr(r.error); setBusy(null); };

  return (
    <div className="page">
      <PageTitle icon={Telescope} title="Veille" sub="CLARA surveille des sujets et des pages, et ne vous signale que ce qui est nouveau">
        <button className="btn" onClick={() => setForm({ topic: '', urls: '', query: '' })} disabled={!!form}><Plus size={15} /> Nouvelle veille</button>
      </PageTitle>
      {!settings.web && (
        <div style={{ marginBottom: 14 }}><StatusCard level="warn" title="Le mode Web est désactivé" action={<button className="btn sm" onClick={() => setSettings((s) => ({ ...s, web: true }))}><Globe size={14} /> Activer le mode Web</button>}>
          La veille consulte les pages et le moteur de recherche que vous indiquez. Rien d’autre n’est envoyé que ces adresses et recherches.
        </StatusCard></div>
      )}
      <div className="card"><div className="opt">
        <div><b>Heure du résumé quotidien</b><small>Chaque veille tourne une fois par jour à partir de cette heure (si le PC est allumé). Notification, et Telegram / Discord si vous l’avez activé.</small></div>
        <select aria-label="Heure du résumé quotidien" className="field" style={{ width: 110 }} value={settings.watchHour ?? 8} onChange={(e) => setSettings((s) => ({ ...s, watchHour: Number(e.target.value) }))}>
          {Array.from({ length: 18 }, (_, i) => i + 5).map((h) => <option key={h} value={h}>{h} h</option>)}
        </select>
      </div></div>

      {form && (
        <div className="card agent-form">
          <div className="form-row"><label className="lbl">Sujet</label><input className="field" value={form.topic} placeholder="ex. Prix de l’électricité, nouvelles de mon club, offres d’emploi…" onChange={(e) => setForm({ ...form, topic: e.target.value })} /></div>
          <div className="form-row"><label className="lbl">Recherche Web (facultatif)</label><input className="field" value={form.query} placeholder="ex. tarif réglementé électricité 2027" onChange={(e) => setForm({ ...form, query: e.target.value })} /></div>
          <label className="lbl">Pages à surveiller (facultatif, une par ligne)</label>
          <textarea className="field" rows={3} value={form.urls} placeholder="https://…" onChange={(e) => setForm({ ...form, urls: e.target.value })} />
          {err && <p className="mcp-error">{err}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={save}><Plus size={15} /> Ajouter</button>
            <button className="btn ghost" onClick={() => { setForm(null); setErr(''); }}>Annuler</button>
          </div>
        </div>
      )}
      {!form && err && <p className="mcp-error">{err}</p>}

      <div className="list">
        {watches.map((w) => (
          <div key={w.id} className={'card watch' + (w.enabled ? '' : ' off')}>
            <div className="routine-head">
              <Switch label={`Activer la veille ${w.topic}`} on={w.enabled} onChange={(v) => up(w.id, { enabled: v })} />
              <b style={{ flex: 1 }}>{w.topic}</b>
              <small className="muted">{w.lastCheck ? `vérifié le ${new Date(w.lastCheck).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'jamais vérifié'}</small>
              <button className="icon-btn" title="Vérifier maintenant" disabled={!!busy || !settings.web} onClick={() => run(w.id)}>{busy === w.id ? <Loader2 size={15} className="spin" /> : <Play size={15} />}</button>
              <button className="icon-btn" title="Supprimer" onClick={() => window.confirm(`Supprimer la veille « ${w.topic} » ?`) && setWatches((l) => l.filter((x) => x.id !== w.id))}><Trash2 size={15} /></button>
            </div>
            <small className="muted watch-src">{[w.query && `Recherche : « ${w.query} »`, ...(w.urls || [])].filter(Boolean).join(' · ')}</small>
            {(w.digests || []).slice(0, 3).map((d) => (
              <details key={d.at} className="watch-digest" open={d === w.digests[0]}>
                <summary>{new Date(d.at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</summary>
                <Markdown text={d.text} />
                <div className="watch-links">{d.sources.map((s, i) => <button key={s.url} className="pill" onClick={() => bridge.open(s.url)} title={s.url}><ExternalLink size={11} /> S{i + 1} {String(s.title || s.url).slice(0, 40)}</button>)}</div>
              </details>
            ))}
            {w.lastRun && !(w.digests || []).length && <p className="muted" style={{ fontSize: 12.5 }}>Rien de notable pour l’instant.</p>}
          </div>
        ))}
        {!watches.length && !form && <Empty icon={Telescope} action="Suivre un sujet" onAction={() => setForm({ topic: '', urls: '', query: '' })}
          more={EXAMPLES.map((x) => <button key={x.topic} className="pill" onClick={() => setForm({ ...x, urls: '' })}>{x.topic}</button>)}>Aucune veille. Suivez votre propre sujet, ou choisissez un exemple : le formulaire s’ouvre déjà rempli.</Empty>}
      </div>
    </div>
  );
}
