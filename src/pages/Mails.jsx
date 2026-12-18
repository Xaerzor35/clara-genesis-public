import { useEffect, useState } from 'react';
import { Mail, RefreshCw, Loader2, Sparkles, Reply, ListChecks, Settings2, Paperclip, ExternalLink, ShieldCheck, FileDown, Megaphone, Star, Repeat, Sunrise } from 'lucide-react';
import { classifyMail, senderKey } from '../mailSort.js';
import Subscriptions from '../components/Subscriptions.jsx';
import ScamCheck from '../components/ScamCheck.jsx';
import { scamSignals } from '../scam.js';
import { ShieldAlert } from 'lucide-react';
import { bridge } from '../bridge.js';
import { askOnce } from '../ai.js';
import { PageTitle, Empty } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';

const PRESETS = {
  gmail: { host: 'imap.gmail.com', port: 993, label: 'Gmail (mot de passe d’application)' },
  outlook: { host: 'outlook.office365.com', port: 993, label: 'Outlook / Hotmail' },
  orange: { host: 'imap.orange.fr', port: 993, label: 'Orange' },
  free: { host: 'imap.free.fr', port: 993, label: 'Free' },
  sfr: { host: 'imap.sfr.fr', port: 993, label: 'SFR' },
};

function MailSetup({ settings, setSettings, onDone }) {
  const m = settings.mail || {};
  const [f, setF] = useState({ host: m.host || '', port: m.port || 993, user: m.user || '', pass: '' });
  const save = async () => {
    setSettings((s) => ({ ...s, mail: { host: f.host.trim(), port: Number(f.port) || 993, user: f.user.trim(), secure: true } }));
    if (f.pass) await bridge.mail.setSecret(f.pass);
    onDone();
  };
  return (
    <div className="card">
      <div className="card-head"><Settings2 size={18} className="ic" /><h3>Connecter ma messagerie</h3></div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        CLARA lit vos e-mails en <b>lecture seule</b> (IMAP) pour les résumer et préparer des réponses. Elle n'envoie jamais rien : les réponses s'ouvrent dans votre messagerie.
        Le mot de passe est stocké chiffré sur ce PC. Pour Gmail ou Outlook avec double authentification, créez un <b>mot de passe d'application</b> dans les paramètres de sécurité de votre compte.</p>
      <div className="seg" style={{ marginBottom: 12 }}>
        {Object.entries(PRESETS).map(([k, p]) => <button key={k} className={f.host === p.host ? 'on' : ''} onClick={() => setF({ ...f, host: p.host, port: p.port })}>{p.label}</button>)}
      </div>
      <div className="form-row">
        <input className="field" placeholder="Serveur IMAP (ex. imap.gmail.com)" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} />
        <input className="field small" placeholder="Port" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} style={{ flexBasis: 90 }} />
      </div>
      <div className="form-row">
        <input className="field" placeholder="Adresse e-mail" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} />
        <input className="field" type="password" placeholder={m.user ? 'Mot de passe (inchangé si vide)' : 'Mot de passe d’application'} value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} />
      </div>
      <label className="lbl" style={{ marginTop: 10 }}>Signature (ajoutée aux brouillons de réponse)</label>
      <textarea className="field" rows={3} value={settings.mailSignature || ''} onChange={(e) => setSettings((x) => ({ ...x, mailSignature: e.target.value }))} placeholder={`Bien cordialement,\n${settings.userName}`} />
      <label className="lbl">Mon style d’écriture (facultatif)</label>
      <input className="field" value={settings.mailStyle || ''} onChange={(e) => setSettings((x) => ({ ...x, mailStyle: e.target.value }))} placeholder="ex. je tutoie mes collègues, phrases courtes, pas de formule trop pompeuse" style={{ marginBottom: 12 }} />
      <button className="btn" onClick={save} disabled={!f.host || !f.user}><ShieldCheck size={15} /> Enregistrer</button>
    </div>
  );
}

/** Boîte de réception (lecture seule) avec résumé, extraction de tâches et brouillon de réponse par CLARA. */
export default function Mails({ settings, setSettings, onAsk, exportDoc, data }) {
  const configured = !!settings.mail?.host && !!settings.mail?.user;
  const [setup, setSetup] = useState(!configured);
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState('');
  const [ai, setAi] = useState('');
  const [filter, setFilter] = useState(() => localStorage.getItem('clara.mailFilter') || 'nopub');
  const pickFilter = (f) => { setFilter(f); localStorage.setItem('clara.mailFilter', f); };
  const [subsView, setSubsView] = useState(false);
  const tags = data?.mailTags || {};
  const tagSender = (m, tag) => data?.setMailTags((t) => { const k = senderKey(m); const n = { ...t }; if (tag) n[k] = tag; else delete n[k]; return n; });
  const cat = (m) => classifyMail(m, tags);
  const shown = (list || []).filter((m) => filter === 'all' || (filter === 'important' ? cat(m) === 'important' : cat(m) !== 'pub'));
  const pubCount = (list || []).filter((m) => cat(m) === 'pub').length;

  const load = async () => {
    setErr(''); setList(null);
    const r = await bridge.mail.list(30);
    if (r.ok) setList(r.mails); else { setErr(r.error); setList([]); }
  };
  useEffect(() => { if (configured && !setup) load(); }, [setup]);  

  const [tone, setTone] = useState('cordial');
  const [intent, setIntent] = useState('');
  const [draftMode, setDraftMode] = useState(false);
  const read = async (m) => {
    setOpen({ ...m, loading: true }); setAi('');
    const r = await bridge.mail.read(m.uid);
    setOpen(r.ok ? { ...m, ...r } : { ...m, text: 'Lecture impossible : ' + r.error });
  };
  const run = async (kind) => {
    if (!open?.text) return;
    setBusy(kind); setAi(''); setDraftMode(kind === 'reply');
    const mail = `De : ${open.from}\nObjet : ${open.subject}\n\n${open.text.slice(0, 12000)}`;
    const prompt = {
      resume: `Résume cet e-mail en 3 points et dis-moi s'il demande une action ou une réponse :\n\n${mail}`,
      reply: `Rédige un brouillon de réponse à cet e-mail, au nom de ${settings.userName}.\nTon : ${{ cordial: 'cordial et chaleureux', formel: 'formel et professionnel (vouvoiement)', bref: 'très bref, 3 phrases maximum' }[tone]}.\n${intent.trim() ? `Ce que je veux répondre : ${intent.trim()}\n` : ''}${settings.mailStyle ? `Mon style d'écriture : ${settings.mailStyle}\n` : ''}${settings.mailSignature ? `Termine par ma signature exacte :\n${settings.mailSignature}\n` : ''}Donne uniquement le texte de la réponse, sans objet ni commentaire.\n\n${mail}`,
      tasks: `Liste les actions concrètes et dates limites contenues dans cet e-mail :\n\n${mail}`,
    }[kind];
    try { setAi(await askOnce({ model: settings.model, prompt })); } catch (e) { setAi('Erreur IA : ' + e.message); }
    setBusy('');
  };

  if (setup) return <div className="page"><PageTitle icon={Mail} title="Mails" sub="Vos e-mails résumés et triés par CLARA." /><MailSetup settings={settings} setSettings={setSettings} onDone={() => setSetup(false)} /></div>;

  return (
    <div className="page" style={{ paddingBottom: 18 }}>
      <PageTitle icon={Mail} title="Mails" sub={`${settings.mail.user} · lecture seule`}>
        <button className="btn ghost" onClick={() => setSetup(true)}><Settings2 size={15} /> Compte</button>
        <button className="btn ghost" onClick={load}><RefreshCw size={15} /> Actualiser</button>
        <button className="btn" disabled={!list?.length} onClick={() => onAsk(`Voici mes ${list.length} derniers e-mails (expéditeur — objet) :\n${list.slice(0, 30).map((m) => `${m.seen ? '' : '[NON LU] '}${m.from} — ${m.subject}`).join('\n')}\n\nFais-moi un tri : ce qui est urgent, ce qui demande une réponse, ce qui peut attendre ou être ignoré.`)}>
          <Sparkles size={15} /> Trier ma boîte</button>
      </PageTitle>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <div className="seg">
          <button className={filter === 'nopub' ? 'on' : ''} onClick={() => pickFilter('nopub')}>Sans les pubs{pubCount ? ` (${pubCount} masquée${pubCount > 1 ? 's' : ''})` : ''}</button>
          <button className={filter === 'important' ? 'on' : ''} onClick={() => pickFilter('important')}>Importants</button>
          <button className={filter === 'all' ? 'on' : ''} onClick={() => pickFilter('all')}>Tout</button>
        </div>
        <button className={'pill' + (subsView ? ' ok' : '')} onClick={() => setSubsView((v) => !v)}><Repeat size={12} /> Abonnements</button>
        <label className="muted" style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center', marginLeft: 'auto' }} title="Chaque matin, une notification résume les nouveaux mails (aussi sur Telegram / Discord si activés)">
          <input type="checkbox" checked={!!settings.mailDigest} onChange={(e) => setSettings((x) => ({ ...x, mailDigest: e.target.checked }))} style={{ accentColor: 'var(--orange)' }} />
          <Sunrise size={13} /> Résumé du matin à
          <select className="field small" value={settings.mailDigestHour ?? 8} onChange={(e) => setSettings((x) => ({ ...x, mailDigestHour: Number(e.target.value) }))} style={{ width: 70 }} aria-label="Heure du résumé">
            {[6, 7, 8, 9, 10, 12].map((h) => <option key={h} value={h}>{h} h</option>)}
          </select>
        </label>
      </div>
      {subsView && data && <Subscriptions data={data} settings={settings} list={list} />}
      {err && <div className="card warn">{err}</div>}
      <div className="mails">
        <div className="card mail-list">
          {!list && <p className="muted"><Loader2 size={14} className="spin" /> Connexion à la boîte de réception…</p>}
          {list && shown.map((m) => (
            <button key={m.uid} className={'mail-item' + (open?.uid === m.uid ? ' active' : '') + (m.seen ? '' : ' unread')} onClick={() => read(m)}>
              <b>{m.from.replace(/<.*>/, '').trim() || m.fromAddr}{cat(m) === 'important' && <Star size={11} className="mail-star" />}{cat(m) === 'pub' && <Megaphone size={11} className="mail-pub" />}{scamSignals(`${m.subject}`, { from: m.from }).score >= 4 && <ShieldAlert size={12} className="mail-scam" aria-label="Suspect" />}</b>
              <span>{m.subject}</span>
              <i>{m.date ? new Date(m.date).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</i>
            </button>
          ))}
          {list && !list.length && !err && <p className="muted">Boîte de réception vide.</p>}
          {list?.length > 0 && !shown.length && <p className="muted">Aucun mail dans ce filtre.</p>}
        </div>
        <div className="card mail-view">
          {!open ? <Empty icon={Mail}>Sélectionnez un e-mail.</Empty> : (
            <>
              <h3 style={{ margin: '0 0 4px', fontWeight: 500 }}>{open.subject}</h3>
              <div className="muted" style={{ fontSize: 12.5, marginBottom: 12 }}>{open.from} {open.date ? '· ' + new Date(open.date).toLocaleString('fr-FR') : ''}
                {data && <span className="mail-tagger">
                  <button className={'pill' + (tags[senderKey(open)] === 'important' ? ' ok' : '')} title="Toujours classer cet expéditeur en important" onClick={() => tagSender(open, tags[senderKey(open)] === 'important' ? null : 'important')}><Star size={11} /> Important</button>
                  <button className={'pill' + (tags[senderKey(open)] === 'pub' ? ' ok' : '')} title="Toujours ranger cet expéditeur dans les pubs" onClick={() => tagSender(open, tags[senderKey(open)] === 'pub' ? null : 'pub')}><Megaphone size={11} /> Pub</button>
                </span>}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <button className="pill" onClick={() => run('resume')} disabled={!!busy || open.loading}>{busy === 'resume' ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Résumer</button>
                <button className="pill" onClick={() => run('reply')} disabled={!!busy || open.loading}>{busy === 'reply' ? <Loader2 size={12} className="spin" /> : <Reply size={12} />} Préparer une réponse</button>
                {!open.loading && open.text && <ScamCheck key={open.uid} compact settings={settings} initial={`Objet : ${open.subject}\n\n${open.text}`} from={open.from} />}
                <button className="pill" onClick={() => run('tasks')} disabled={!!busy || open.loading}>{busy === 'tasks' ? <Loader2 size={12} className="spin" /> : <ListChecks size={12} />} Actions à faire</button>
              </div>
              <div className="mail-reply-opts">
                <select className="field" value={tone} onChange={(e) => setTone(e.target.value)} aria-label="Ton de la réponse">
                  <option value="cordial">Ton cordial</option><option value="formel">Ton formel</option><option value="bref">Très bref</option>
                </select>
                <input className="field" value={intent} onChange={(e) => setIntent(e.target.value)} placeholder="Ce que je veux répondre (facultatif) : « d’accord pour jeudi », « je refuse poliment »…" aria-label="Ce que je veux répondre" />
              </div>
              {ai && (
                <div className="routine-result" style={{ marginBottom: 12 }}>
                  {draftMode
                    ? <textarea className="field mail-draft" rows={9} value={ai} onChange={(e) => setAi(e.target.value)} aria-label="Brouillon de réponse" />
                    : <Markdown text={ai} />}
                  {draftMode && <p className="muted" style={{ fontSize: 11.5, margin: '6px 0 0' }}>Brouillon modifiable. CLARA n’envoie jamais de mail : copiez-le ou ouvrez-le dans votre messagerie.</p>}
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button className="pill" onClick={() => bridge.mail.compose(open.fromAddr, 'Re: ' + (open.subject || ''), ai)}><ExternalLink size={12} /> Ouvrir dans ma messagerie</button>
                    <button className="pill" onClick={() => navigator.clipboard.writeText(ai)}>Copier</button>
                    <button className="pill" onClick={() => exportDoc(open.subject || 'E-mail', ai)}><FileDown size={12} /> Exporter</button>
                  </div>
                </div>
              )}
              {open.attachments?.length > 0 && <div className="att-row">{open.attachments.map((a) => <span key={a} className="att"><Paperclip size={11} />{a}</span>)}</div>}
              <div className="mail-body">{open.loading ? <Loader2 size={16} className="spin" /> : open.text}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
