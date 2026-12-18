import { useEffect, useState } from 'react';
import { Hash, RefreshCw, Loader2, Send } from 'lucide-react';
import { bridge } from '../bridge.js';
import { Switch } from './ui.jsx';

/** Discord dans un serveur : mention, salon de notes, salon d'annonces, commandes « / ». Rien n'est actif sans serveur choisi. */
export default function DiscordSalons({ st, apply }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const s = { guild: '', mention: true, notes: '', news: '', notifyInNews: false, morning: '', ...st.salons };
  const load = async () => {
    setBusy(true); setMsg('');
    const r = await bridge.discord.guilds();
    setBusy(false);
    if (r.ok) setList(r.guilds); else setMsg('Serveurs illisibles : ' + r.error);
  };
  useEffect(() => { if (st.connected) load(); }, [st.connected]);
  const save = async (patch) => apply(await bridge.discord.setSalons({ ...s, ...patch }));
  const pickGuild = (id) => { const g = (list || []).find((x) => x.id === id); save({ guild: id, notes: '', news: g?.guess?.news || '', morning: '', notifyInNews: false }); };
  const guild = (list || []).find((g) => g.id === s.guild);
  const select = (key, empty) => (
    <select className="field" style={{ maxWidth: 240 }} value={s[key]} onChange={(e) => save({ [key]: e.target.value })} aria-label={empty}>
      <option value="">{empty}</option>
      {(guild?.channels || []).map((c) => <option key={c.id} value={c.id}># {c.name}</option>)}
    </select>
  );
  const test = async () => { const r = await bridge.discord.post('👋 CLARA publiera ici ses annonces.'); setMsg(r.ok ? 'Message envoyé dans le salon.' : 'Échec : ' + r.error); };

  return (
    <section className="card">
      <div className="card-head"><Hash size={18} className="ic" /><h3>3. Salons de votre serveur</h3>
        <button className="icon-btn" style={{ marginLeft: 'auto' }} title="Relire les serveurs" onClick={load} disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}</button></div>
      <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>CLARA ne répond qu’aux comptes reliés. Ses réponses à une mention sont visibles par tous les membres du salon ; celles aux commandes « / », par vous seul(e).</p>
      <div className="opt">
        <div><b>Serveur</b><small>Un seul serveur : CLARA ignore tous les autres.</small></div>
        <select className="field" style={{ maxWidth: 240 }} value={s.guild} onChange={(e) => pickGuild(e.target.value)} aria-label="Serveur Discord">
          <option value="">Messages privés seulement</option>
          {(list || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          {s.guild && !guild && <option value={s.guild}>Serveur choisi</option>}
        </select>
      </div>
      {s.guild && <>
        <div className="opt"><div><b>Répondre quand on me mentionne</b><small>Écrivez @{st.bot || 'Clara'} suivi de votre question, dans n’importe quel salon visible par le bot.</small></div>
          <Switch label="Répondre quand on me mentionne" on={s.mention} onChange={(v) => save({ mention: v })} /></div>
        <div className="opt"><div><b>Salon de notes</b><small>Chaque message que vous y écrivez devient une note dans CLARA (✅ sous le message).</small></div>{select('notes', 'Aucun salon de notes')}</div>
        {s.notes && st.contentDenied && (
          <p className="mcp-error">Discord bloque la lecture du salon de notes. Sur le portail développeur, page Bot, activez « Message Content Intent » et enregistrez, puis
            {' '}<button className="pill" onClick={() => save({ retryContent: true })}>Réessayer</button></p>
        )}
        <div className="opt"><div><b>Salon d’annonces</b><small>Pour le briefing du matin et, si vous le voulez, vos notifications.</small></div>{select('news', 'Aucun salon d’annonces')}</div>
        {s.news && <>
          <div className="opt"><div><b>Briefing du matin</b><small>Agenda, tâches et rappels du jour. Vide : pas de briefing.</small></div>
            <input className="field small" type="time" style={{ width: 120 }} value={s.morning} onChange={(e) => save({ morning: e.target.value })} aria-label="Heure du briefing" /></div>
          <div className="opt"><div><b>Notifications dans ce salon</b><small>Au lieu des messages privés. Les autres membres du salon les verront (santé, agenda, mails…).</small></div>
            <Switch label="Notifications dans ce salon" on={s.notifyInNews} onChange={(v) => save({ notifyInNews: v })} /></div>
          <button className="btn ghost" style={{ marginTop: 8 }} onClick={test}><Send size={14} /> Tester le salon d’annonces</button>
        </>}
      </>}
      {msg && <p className="muted" role="status">{msg}</p>}
      <p className="muted" style={{ fontSize: 12.5 }}>Commandes : <code>/clara</code> <code>/tache</code> <code>/taches</code> <code>/agenda</code> <code>/rappel</code> <code>/note</code> <code>/courses</code> <code>/meteo</code>. Elles marchent aussi en message privé.</p>
    </section>
  );
}
