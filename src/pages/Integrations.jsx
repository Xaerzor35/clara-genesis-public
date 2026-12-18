import { useEffect, useState } from 'react';
import { Plug, Send, MessagesSquare, Terminal, FolderLock, Plus, Trash2, RefreshCw, Loader2, Users, ShieldCheck, X, ChevronDown, ChevronUp, History } from 'lucide-react';
import DiscordSalons from '../components/DiscordSalons.jsx';
import { bridge } from '../bridge.js';
import { PageTitle, Switch, Tabs, Empty } from '../components/ui.jsx';
import StatusCard from '../components/StatusCard.jsx';

/** Modèles de serveurs MCP courants (paquets npm officiels ou très répandus). Node.js doit être installé. */
export const MCP_PRESETS = [
  { name: 'Navigateur', command: 'npx', args: ['-y', '@playwright/mcp@latest'], desc: 'Ouvrir des pages, cliquer, remplir des formulaires (navigateur piloté).' },
  { name: 'Fichiers', command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '{dossier}'], desc: 'Lire et écrire dans un dossier choisi.', folder: true },
  { name: 'Mémoire', command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'], desc: 'Graphe de connaissances persistant (personnes, liens, faits).' },
  { name: 'Réflexion', command: 'npx', args: ['-y', '@modelcontextprotocol/server-sequential-thinking'], desc: 'Raisonnement pas à pas pour les problèmes complexes.' },
];

/** « a b "c d" » → ['a', 'b', 'c d'] */
export const parseArgs = (s) => (String(s || '').match(/"[^"]*"|\S+/g) || []).map((x) => x.replace(/^"|"$/g, ''));
const showArgs = (args = []) => args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');

export default function Integrations({ settings, setSettings }) {
  const [tab, setTab] = useState('mcp');
  return (
    <div className="page">
      <PageTitle icon={Plug} title="Intégrations" sub="Outils MCP, messageries, commandes et fichiers : tout est désactivé tant que vous ne l’activez pas" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'mcp', label: 'Serveurs MCP', icon: Plug },
        { id: 'telegram', label: 'Telegram', icon: Send },
        { id: 'discord', label: 'Discord', icon: MessagesSquare },
        { id: 'power', label: 'Commandes et fichiers', icon: Terminal },
        { id: 'agents', label: 'Sous-agents', icon: Users },
      ]} />
      {tab === 'mcp' && <McpServers />}
      {tab === 'telegram' && <Messenger key="telegram" kind="telegram" settings={settings} setSettings={setSettings} />}
      {tab === 'discord' && <Messenger key="discord" kind="discord" settings={settings} setSettings={setSettings} />}
      {tab === 'power' && <Power settings={settings} setSettings={setSettings} />}
      {tab === 'agents' && <SubAgents />}
    </div>
  );
}

/* ---------------- MCP ---------------- */
function McpServers() {
  const [list, setList] = useState([]);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(null);
  const load = () => bridge.mcp.list().then(setList);
  useEffect(() => { load(); return bridge.mcp.onChanged(load); }, []);

  const save = async (s) => {
    if (s.enabled && /^(npx|uvx|pnpm|bunx)$/i.test(s.command) && !list.find((x) => x.id === s.id)?.enabled
      && !window.confirm(`Démarrer « ${s.name} » ?\n${s.command} ${showArgs(s.args)}\n\nAu premier démarrage, ${s.command} télécharge le paquet du serveur depuis Internet (quelques Mo à quelques dizaines de Mo). Ensuite il tourne sur ce PC.`)) return;
    setBusy(s.id || 'new');
    const r = await bridge.mcp.save(s);
    setBusy(null);
    if (!r.ok) { alert(r.error); return; }
    setEdit(null);
    load();
  };
  const fromPreset = async (p) => {
    let args = p.args;
    if (p.folder) {
      const dir = await bridge.fs.pickFolder();
      if (!dir) return;
      args = args.map((a) => (a === '{dossier}' ? dir : a));
    }
    setEdit({ name: p.name, command: p.command, args, env: {}, enabled: true, confirm: true });
  };

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>Le protocole MCP (Model Context Protocol) ajoute à CLARA les outils d’autres programmes : navigateur, fichiers, GitHub, bases de données… Chaque serveur tourne sur ce PC ; ses outils apparaissent dans la discussion, les routines et les sous-agents.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <button className="btn" onClick={() => setEdit({ name: '', command: '', args: [], env: {}, enabled: true, confirm: true })}><Plus size={15} /> Ajouter un serveur</button>
        {MCP_PRESETS.filter((p) => !list.some((s) => s.name === p.name)).map((p) => <button key={p.name} className="pill" title={p.desc} onClick={() => fromPreset(p)}><Plus size={12} /> {p.name}</button>)}
      </div>
      {edit && <McpForm value={edit} onSave={save} onCancel={() => setEdit(null)} busy={!!busy} />}
      <div className="list">
        {list.map((s) => (
          <div key={s.id} className={'card mcp-server' + (s.enabled ? '' : ' off')}>
            <div className="routine-head">
              <Switch on={s.enabled} onChange={(v) => save({ ...s, enabled: v })} title={s.enabled ? 'Arrêter' : 'Démarrer'} />
              <b style={{ flex: 1 }}>{s.name}</b>
              <span className={'mcp-status ' + s.status}>{busy === s.id ? 'démarrage…' : { running: `${s.tools.length} outil(s)`, starting: 'démarrage…', error: 'erreur', stopped: 'arrêté' }[s.status]}</span>
              <button className="icon-btn" title="Redémarrer" disabled={!s.enabled} onClick={async () => { setBusy(s.id); await bridge.mcp.restart(s.id); setBusy(null); load(); }}>{busy === s.id ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}</button>
              <button className="icon-btn" title="Modifier" onClick={() => setEdit(s)}><Plug size={15} /></button>
              <button className="icon-btn" title="Outils" onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
              <button className="icon-btn" title="Supprimer" onClick={() => window.confirm(`Supprimer le serveur « ${s.name} » ?`) && bridge.mcp.remove(s.id).then(load)}><Trash2 size={15} /></button>
            </div>
            <code className="mcp-cmd">{s.command} {showArgs(s.args)}</code>
            {s.error && <p className="mcp-error">{s.error}</p>}
            {open === s.id && (
              <ul className="mcp-tools">
                {s.tools.length ? s.tools.map((t) => <li key={t.name}><b>{t.name}</b> <span className="muted">{t.description.slice(0, 160)}</span></li>) : <li className="muted">Aucun outil (serveur arrêté ?).</li>}
              </ul>
            )}
          </div>
        ))}
        {!list.length && !edit && <Empty icon={Plug} action="Essayer le navigateur piloté" onAction={() => fromPreset(MCP_PRESETS[0])}>Aucun serveur. Commencez par « Navigateur » : CLARA pourra ouvrir une page, cliquer et remplir un formulaire pour vous.</Empty>}
      </div>
    </>
  );
}

function McpForm({ value, onSave, onCancel, busy }) {
  const [v, setV] = useState({ ...value, argsText: showArgs(value.args), envRows: Object.entries(value.env || {}) });
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const submit = () => onSave({ id: v.id, name: v.name.trim() || 'Serveur MCP', command: v.command.trim(), args: parseArgs(v.argsText), env: Object.fromEntries(v.envRows.filter(([k]) => k.trim())), enabled: v.enabled, confirm: v.confirm, cwd: v.cwd });
  return (
    <div className="card mcp-form">
      <div className="form-row"><label className="lbl">Nom</label><input className="field" value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="ex. GitHub" /></div>
      <div className="form-row"><label className="lbl">Commande</label><input className="field" value={v.command} onChange={(e) => set({ command: e.target.value })} placeholder="npx, uvx, node, python, chemin d’un .exe…" /></div>
      <div className="form-row"><label className="lbl">Arguments</label><input className="field" value={v.argsText} onChange={(e) => set({ argsText: e.target.value })} placeholder='-y @modelcontextprotocol/server-filesystem "C:\Users\moi\Documents"' /></div>
      <label className="lbl">Variables d’environnement (jetons d’accès : gardés chiffrés sur ce PC, jamais synchronisés)</label>
      {v.envRows.map(([k, val], i) => (
        <div key={i} className="mcp-env">
          <input className="field" value={k} placeholder="NOM" onChange={(e) => set({ envRows: v.envRows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)) })} />
          <input className="field" type="password" value={val} placeholder="valeur" onChange={(e) => set({ envRows: v.envRows.map((r, j) => (j === i ? [r[0], e.target.value] : r)) })} />
          <button className="icon-btn" title="Retirer" onClick={() => set({ envRows: v.envRows.filter((_, j) => j !== i) })}><X size={14} /></button>
        </div>
      ))}
      <button className="pill" onClick={() => set({ envRows: [...v.envRows, ['', '']] })}><Plus size={12} /> Variable</button>
      <div className="opt" style={{ borderBottom: 0 }}>
        <div><b>Demander mon accord avant chaque utilisation</b><small>Recommandé pour les serveurs qui modifient quelque chose (fichiers, comptes, navigateur). Ces outils sont alors refusés à distance et dans les routines.</small></div>
        <Switch label="Demander mon accord avant chaque utilisation" on={v.confirm !== false} onChange={(c) => set({ confirm: c })} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={submit} disabled={busy || !v.command.trim()}>{busy ? <Loader2 size={15} className="spin" /> : <Plug size={15} />} Enregistrer{v.enabled ? ' et démarrer' : ''}</button>
        <button className="btn ghost" onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}

/* ---------------- Messageries (Telegram, Discord) ---------------- */
const MESSENGERS = {
  telegram: {
    label: 'Telegram', api: () => bridge.telegram, people: (st) => st.chats || [], linkLabel: 'Relier une discussion', at: (b) => (b ? '@' + b : 'votre bot'),
    steps: <>
      <li>Dans Telegram, ouvrez <b>@BotFather</b> et envoyez <code>/newbot</code>.</li>
      <li>Choisissez un nom, puis copiez le jeton qu’il vous donne (123456:ABC…).</li>
      <li>Collez-le ici. Il reste chiffré sur ce PC.</li>
    </>,
    listen: 'CLARA interroge Telegram régulièrement (aucun port ouvert sur votre PC). Les messages passent par les serveurs de Telegram.',
    unlink: '/oublier',
  },
  discord: {
    label: 'Discord', api: () => bridge.discord, people: (st) => st.users || [], linkLabel: 'Relier mon compte Discord', at: (b) => (b ? b : 'votre bot') + ' en message privé',
    steps: <>
      <li>Sur <b>discord.com/developers/applications</b>, créez une application, puis l’onglet <b>Bot</b> › <b>Reset Token</b> et copiez le jeton.</li>
      <li>Onglet <b>Installation</b> : cochez « User Install » (ou invitez le bot sur un serveur à vous) pour pouvoir lui écrire en privé.</li>
      <li>Collez le jeton ici. Il reste chiffré sur ce PC. CLARA répond en message privé, et dans un serveur si vous le choisissez plus bas.</li>
    </>,
    listen: 'Connexion sortante à Discord (aucun port ouvert sur votre PC). Les messages passent par les serveurs de Discord.',
    unlink: '!oublier',
  },
};

function Messenger({ kind, settings, setSettings }) {
  const M = MESSENGERS[kind];
  const api = M.api();
  const [st, setSt] = useState(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = () => api.status().then(setSt);
  useEffect(() => { load(); const off = api.onChanged(load); const t = setInterval(load, 5000); return () => { off(); clearInterval(t); }; }, [kind]);
  const apply = (r) => { setSt(r); setErr(r?.error || ''); };
  if (!st) return null;
  const people = M.people(st);
  return (
    <>
      <div style={{ marginBottom: 14 }}><StatusCard level={st.enabled && st.hasToken ? (st.error ? 'warn' : 'ok') : 'info'}
        title={st.enabled && st.hasToken ? (st.error ? `${M.label} : connexion difficile` : `${M.label} actif${st.bot ? ' : ' + st.bot : ''}`) : `${M.label} désactivé`}>
        {st.error || `${people.length} lien(s). CLARA lit les messages tant que le PC est allumé et CLARA ouverte (même dans la zone de notification). Texte, vocaux, photos et documents.`}
      </StatusCard></div>
      <section className="card">
        <div className="card-head"><Send size={18} className="ic" /><h3>1. Votre bot</h3></div>
        <ol className="muted tg-steps">{M.steps}</ol>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input className="field" type="password" style={{ flex: 1, minWidth: 260 }} value={token} placeholder={st.hasToken ? 'Jeton enregistré (collez-en un autre pour le remplacer)' : 'Jeton du bot'} onChange={(e) => setToken(e.target.value)} />
          <button className="btn" disabled={busy || !token.trim()} onClick={async () => { setBusy(true); apply(await api.setToken(token)); setToken(''); setBusy(false); }}>{busy ? <Loader2 size={15} className="spin" /> : <ShieldCheck size={15} />} Vérifier et enregistrer</button>
          {st.hasToken && <button className="btn ghost" onClick={async () => window.confirm(`Oublier le jeton du bot ? CLARA ne lira plus ${M.label}.`) && apply(await api.setToken(''))}>Oublier</button>}
        </div>
        {err && <p className="mcp-error">{err}</p>}
      </section>
      {st.hasToken && (
        <section className="card">
          <div className="card-head"><Plug size={18} className="ic" /><h3>2. Activer et relier</h3></div>
          <div className="opt">
            <div><b>Écouter {M.label}</b><small>{M.listen}</small></div>
            <Switch label={`Écouter ${M.label}`} on={st.enabled} onChange={async (v) => apply(await api.enable(v))} />
          </div>
          <div className="opt">
            <div><b>Recevoir aussi mes notifications</b><small>Rappels, routines, alertes, veille, tri des mails : envoyés aux personnes reliées.</small></div>
            <Switch label="Recevoir aussi mes notifications" on={st.notify} onChange={async (v) => apply(await api.notify(v))} />
          </div>
          <div className="opt">
            <div><b>Répondre en vocal à mes vocaux</b><small>{settings.piperVoice ? 'Avec la voix Piper installée, générée sur ce PC. Le texte est toujours envoyé aussi.' : 'Installez d’abord une voix Piper (Paramètres › Voix).'}</small></div>
            <Switch label="Répondre en vocal à mes vocaux" on={!!settings.piperVoice && settings.remoteVoiceReply !== false} onChange={(v) => setSettings((x) => ({ ...x, remoteVoiceReply: v }))} />
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
            <button className="btn ghost" onClick={async () => apply(await api.pair())}><Plus size={15} /> {M.linkLabel}</button>
            {st.pairCode && <span>Envoyez <b className="tg-code">{st.pairCode}</b> à <b>{M.at(st.bot)}</b> dans les 10 minutes.</span>}
          </div>
          {people.map((c) => (
            <div key={c.id} className="photo-dir"><span>{c.name}</span><small className="muted">relié le {new Date(c.at).toLocaleDateString('fr-FR')}</small>
              <button className="icon-btn" title="Délier" onClick={async () => window.confirm(`Délier « ${c.name} » ?`) && apply(await api.unpair(c.id))}><X size={14} /></button></div>
          ))}
          <p className="muted" style={{ fontSize: 12.5 }}>
            Envoyez du texte, un vocal (transcrit sur ce PC), la photo d’une facture (rangée dans Papiers avec son échéance) ou un document (ajouté à vos connaissances). Ajoutez une légende pour poser une question sur le fichier. {M.unlink} pour vous délier.
            Par sécurité, à distance CLARA ne lance aucune commande, ne modifie aucun fichier et n’utilise pas les outils MCP qui demandent votre accord.
          </p>
        </section>
      )}
      {kind === 'discord' && st.hasToken && st.enabled && <DiscordSalons st={st} apply={apply} />}
    </>
  );
}

/* ---------------- Commandes et fichiers ---------------- */
function Power({ settings, setSettings }) {
  const [log, setLog] = useState([]);
  useEffect(() => { bridge.agentic.commandLog().then(setLog); }, []);
  const roots = settings.fileRoots || [];
  const addRoot = async () => {
    const dir = await bridge.fs.pickFolder();
    if (dir && !roots.includes(dir)) setSettings((s) => ({ ...s, fileRoots: [...(s.fileRoots || []), dir] }));
  };
  return (
    <>
      <section className="card">
        <div className="card-head"><Terminal size={18} className="ic" /><h3>Commandes PowerShell</h3></div>
        <div className="opt" style={{ borderBottom: 0 }}>
          <div><b>Autoriser CLARA à proposer des commandes</b><small>Chaque commande s’affiche dans une fenêtre Windows : rien ne s’exécute sans votre clic « Exécuter ». Jamais depuis Telegram, le téléphone ou une routine.</small></div>
          <Switch label="Autoriser CLARA à proposer des commandes" on={settings.shellTools === true} onChange={(v) => (!v || window.confirm('Une commande peut modifier ou supprimer des données. Lisez toujours la commande avant de cliquer « Exécuter ».\n\nActiver ?')) && setSettings((s) => ({ ...s, shellTools: v }))} />
        </div>
      </section>
      <section className="card">
        <div className="card-head"><FolderLock size={18} className="ic" /><h3>Fichiers</h3></div>
        <div className="opt">
          <div><b>Autoriser CLARA à gérer des fichiers</b><small>Lire, lister et chercher : immédiat. Écrire, déplacer, copier, supprimer : après votre accord ; les suppressions vont à la Corbeille. Seulement dans les dossiers ci-dessous.</small></div>
          <Switch label="Autoriser CLARA à gérer des fichiers" on={settings.fileTools === true} onChange={(v) => setSettings((s) => ({ ...s, fileTools: v }))} />
        </div>
        {roots.map((r) => (
          <div key={r} className="photo-dir"><span title={r}>{r}</span>
            <button className="icon-btn" title="Retirer" onClick={() => setSettings((s) => ({ ...s, fileRoots: (s.fileRoots || []).filter((x) => x !== r) }))}><X size={14} /></button></div>
        ))}
        <button className="btn ghost" style={{ marginTop: 8 }} onClick={addRoot}><Plus size={15} /> Ajouter un dossier autorisé</button>
        {settings.fileTools === true && !roots.length && <p className="muted">Ajoutez au moins un dossier pour que l’outil soit proposé à CLARA.</p>}
      </section>
      {log.length > 0 && (
        <section className="card">
          <div className="card-head"><History size={18} className="ic" /><h3>Dernières commandes et opérations</h3></div>
          <ul className="cmd-log">
            {log.slice(0, 30).map((l, i) => <li key={i}><small className="muted">{new Date(l.at).toLocaleString('fr-FR')}</small> <code>{l.cmd}</code> {l.refused ? <em className="muted">refusée</em> : l.code != null && l.code !== 0 ? <em className="muted">code {l.code}</em> : null}</li>)}
          </ul>
        </section>
      )}
    </>
  );
}

function SubAgents() {
  return (
    <section className="card">
      <div className="card-head"><Users size={18} className="ic" /><h3>Sous-agents</h3></div>
      <p>Pour une demande en plusieurs parties, CLARA peut confier une sous-tâche à un agent spécialisé (Analyse, Création de contenu, Développeur, Professeur, Coach…). L’agent travaille seul avec ses outils et son propre modèle, puis CLARA assemble les résultats.</p>
      <p className="muted">Exemple : « Analyse mes dépenses du mois puis rédige un mail à ma banque pour négocier les frais. » → l’agent Analyse étudie, l’agent Création de contenu rédige.</p>
      <p className="muted">Les agents disponibles sont les agents spécialisés actifs (Agents IA). Le modèle de chacun se choisit sur sa carte. Un sous-agent ne peut pas déléguer à son tour.</p>
    </section>
  );
}
