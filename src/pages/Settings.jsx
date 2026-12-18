import { useEffect, useState } from 'react';
import { CHAT_MODES, REPLY_STYLES, DETAIL_LEVELS, REPLY_LANGS, voiceVolume } from '../replyStyle.js';
import { JOKE_PACES, poseSrc } from '../jokes.js';
import ModelBench from '../components/ModelBench.jsx';
import CloudModels from '../components/CloudModels.jsx';
import CustomActions from '../components/CustomActions.jsx';
import {
  Settings as SettingsIc, Cpu, User, Sparkles, Mic, Volume2, Download, Trash2, Loader2, Brain, Keyboard, Image as ImageIc, X, Ear,
} from 'lucide-react';
import { WeatherSetting } from '../components/WeatherSetting.jsx';
import { bridge, pkey, uid } from '../bridge.js';
import { VOICE_MODELS, PIPER_VOICES, listVoices, speak, preloadVoice, useVoice } from '../voice.js';
import { PageTitle, Switch, Tabs } from '../components/ui.jsx';
import EngineCard from '../components/EngineCard.jsx';
import { fmtBytes, isCloudModel, modelLabel, pickVision } from '../ai.js';
import { UserAvatar } from '../components/AvatarPicker.jsx';
import { ProfileManager } from '../components/Profiles.jsx';
import { ACCENTS, AMBIENCES, CLARA_MOODS, faceSrc, moodId, resolveTheme, claraPoseSrc } from '../clara.js';
import { HUD_VARIANTS } from '../components/HandsFree.jsx';
import { BANNER_ACTIONS, bannerActions } from '../components/HomeBanner.jsx';
import { Palette, Accessibility, Smartphone, RefreshCw, KeyRound, FolderOpen, Zap, Monitor, QrCode, Usb, Upload, NotebookPen, ListChecks, Users, MessageSquare, ShieldCheck } from 'lucide-react';
import { AVATARS } from '../avatars.js';

/** Import depuis d'autres applications : Google Keep, Todoist, liste de tâches, contacts. */
function Importers({ setNotes, setTasks, setContacts, setMemories, log, go, model, userName }) {
  const [msg, setMsg] = useState('');
  const [chats, setChats] = useState(null); // dernières discussions importées (pour proposer des souvenirs)
  const [busy, setBusy] = useState('');
  const importChats = async () => {
    const r = await bridge.fs.aiExport();
    if (!r) return;
    if (!r.ok) { setMsg('Import impossible : ' + r.error); return; }
    setBusy('Lecture des discussions…');
    try {
      const { parseAIExport } = await import('../importers.js');
      const list = parseAIExport(r.text);
      if (!list.length) { setMsg('Aucune discussion reconnue (export ChatGPT ou Claude attendu).'); setBusy(''); return; }
      const key = pkey('conversations');
      const cur = (await bridge.store.get(key)) || [];
      const known = new Set(cur.map((c) => c.title + '|' + c.created));
      const fresh = list.filter((c) => !known.has(c.title + '|' + c.created));
      await bridge.store.set(key, [...cur, ...fresh].sort((a, b) => (b.created || 0) - (a.created || 0)));
      const folders = [...new Set(fresh.map((c) => c.folder))];
      const fk = pkey('chatFolders');
      await bridge.store.set(fk, [...new Set([...((await bridge.store.get(fk)) || []), ...folders])]);
      setChats(fresh);
      log(`Import : ${fresh.length} discussion(s) depuis « ${r.name} »`);
      setMsg(`${fresh.length} discussion(s) importée(s)${list.length > fresh.length ? ` (${list.length - fresh.length} déjà présente(s))` : ''}, rangées dans le dossier « ${folders.join(' », « ')} ».`);
    } catch (e) { setMsg('Fichier illisible : ' + e.message); }
    setBusy('');
  };
  const suggestMemories = async () => {
    setBusy('CLARA relit vos messages…');
    try {
      const { memoriesFromChatsPrompt } = await import('../importers.js');
      const { askOnce, parseJson } = await import('../ai.js');
      const msgs = chats.flatMap((c) => c.messages.filter((m) => m.role === 'user').map((m) => m.content)).filter((t) => t.length > 20 && t.length < 1500);
      const sample = msgs.sort(() => 0.5 - Math.random()).slice(0, 80);
      const j = parseJson(await askOnce({ model, json: true, temperature: 0.2, prompt: memoriesFromChatsPrompt(userName, sample) }));
      const faits = (j?.faits || []).filter((f) => typeof f === 'string' && f.length > 8).slice(0, 12);
      setMemories((l) => [...faits.map((text) => ({ id: uid(), text, at: Date.now(), pending: true, source: 'import' })), ...l]);
      setMsg(`${faits.length} souvenir(s) proposé(s) : confirmez-les dans Connaissances › Mémoire.`);
      setChats(null);
    } catch (e) { setMsg('Proposition impossible : ' + e.message); }
    setBusy('');
  };
  const run = async (kind) => {
    const { parseKeepNote, parseTodoistCsv, parseTaskLines, parseVCard } = await import('../importers.js');
    let files = [];
    if (kind === 'keep') {
      const dir = await bridge.fs.pickFolder();
      if (!dir) return;
      const r = await bridge.fs.list(dir);
      files = (r.entries || []).filter((e) => !e.isDir && /\.json$/i.test(e.name)).map((e) => e.path);
    } else files = await bridge.fs.pickFiles();
    const items = [];
    for (const p of files) {
      const r = await bridge.fs.read(p);
      if (!r.ok || r.kind !== 'text') continue;
      try {
        if (kind === 'keep') { const n = parseKeepNote(r.text); if (n) items.push(n); }
        if (kind === 'todoist') items.push(...parseTodoistCsv(r.text));
        if (kind === 'tasks') items.push(...parseTaskLines(r.text));
        if (kind === 'vcf') items.push(...parseVCard(r.text));
      } catch { /* fichier ignoré */ }
    }
    if (!items.length) { setMsg('Aucun élément reconnu dans ces fichiers.'); return; }
    if (kind === 'keep') { setNotes((l) => [...items, ...(l || [])]); go('notes'); }
    if (kind === 'todoist' || kind === 'tasks') { setTasks((l) => [...items, ...(l || [])]); go('tasks'); }
    if (kind === 'vcf') { setContacts((l) => [...(l || []), ...items]); go('contacts'); }
    log(`Import : ${items.length} élément(s)`);
    setMsg(`${items.length} élément(s) importé(s).`);
  };
  return (
    <section className="card">
      <div className="card-head"><Upload size={18} className="ic" /><h3>Importer depuis d'autres applications</h3></div>
      <div className="suggest-models">
        <button className="row-btn" onClick={() => run('keep')} disabled={!bridge.isDesktop}><NotebookPen size={15} /><div><b style={{ fontWeight: 500 }}>Google Keep → Notes</b><div className="muted" style={{ fontSize: 11.5 }}>Dossier « Keep » de Google Takeout (takeout.google.com)</div></div></button>
        <button className="row-btn" onClick={() => run('todoist')} disabled={!bridge.isDesktop}><ListChecks size={15} /><div><b style={{ fontWeight: 500 }}>Todoist → Tâches</b><div className="muted" style={{ fontSize: 11.5 }}>Fichier CSV exporté d'un projet Todoist</div></div></button>
        <button className="row-btn" onClick={() => run('tasks')} disabled={!bridge.isDesktop}><ListChecks size={15} /><div><b style={{ fontWeight: 500 }}>Liste de tâches (.txt)</b><div className="muted" style={{ fontSize: 11.5 }}>Une tâche par ligne (Microsoft To Do copié-collé, etc.)</div></div></button>
        <button className="row-btn" onClick={() => run('vcf')} disabled={!bridge.isDesktop}><Users size={15} /><div><b style={{ fontWeight: 500 }}>Contacts (.vcf)</b><div className="muted" style={{ fontSize: 11.5 }}>Google Contacts, Outlook, iPhone, Android</div></div></button>
        <button className="row-btn" onClick={importChats} disabled={!bridge.isDesktop || !!busy}><MessageSquare size={15} /><div><b style={{ fontWeight: 500 }}>ChatGPT ou Claude → Discussions</b><div className="muted" style={{ fontSize: 11.5 }}>Fichier .zip reçu par e-mail après « Exporter les données »</div></div></button>
      </div>
      {busy && <p className="muted" style={{ fontSize: 12.5 }}><Loader2 size={12} className="spin" /> {busy}</p>}
      {msg && <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>{msg}</p>}
      {chats?.length > 0 && model && !busy && (
        <button className="pill" style={{ marginTop: 8 }} onClick={suggestMemories}><Brain size={12} /> Proposer des souvenirs à partir de ces discussions</button>
      )}
    </section>
  );
}

export default function Settings({ settings, setSettings, models, refreshModels, onBannerChange, onPickAvatar, profileTools, importTools, data }) {
  const [tab, setTab] = useState('general');
  return (
    <div className="page">
      <PageTitle icon={SettingsIc} title="Paramètres" sub="Tout est enregistré localement et chiffré sur ce PC." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'general', label: 'Général', icon: User },
        { id: 'appearance', label: 'Apparence', icon: Palette },
        { id: 'models', label: 'Modèles', icon: Cpu, count: models.length },
        { id: 'voice', label: 'Voix', icon: Mic },
        { id: 'connections', label: 'Connexions', icon: Smartphone },
        { id: 'system', label: 'Windows', icon: Keyboard },
      ]} />
      <div className="settings">
        {tab === 'general' && <>
          <General settings={settings} setSettings={setSettings} models={models} onBannerChange={onBannerChange} onPickAvatar={onPickAvatar} />
          {profileTools && <ProfileManager {...profileTools} />}
          {importTools && <Importers {...importTools} />}
        </>}
        {tab === 'appearance' && <Appearance settings={settings} setSettings={setSettings} />}
        {tab === 'connections' && <>
          <Connections settings={settings} setSettings={setSettings} />
          {data && <CustomActions data={data} />}
          <UsbBackup settings={settings} setSettings={setSettings} />
        </>}
        {tab === 'models' && <Models settings={settings} setSettings={setSettings} models={models} refresh={refreshModels} />}
        {tab === 'voice' && <VoiceSettings settings={settings} setSettings={setSettings} />}
        {tab === 'system' && <>
          <SystemSettings settings={settings} setSettings={setSettings} />
          <Updates settings={settings} setSettings={setSettings} />
        </>}
      </div>
    </div>
  );
}

function General({ settings, setSettings, models, onBannerChange, onPickAvatar }) {
  const set = (k) => (e) => setSettings((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const vision = models.filter((m) => m.capabilities?.includes('vision')); const auto = pickVision({ ...settings, visionModel: '' }, models);
  return (
    <>
      <section className="card">
        <div className="card-head"><User size={18} className="ic" /><h3>Profil</h3></div>
        <div className="profile-row">
          <UserAvatar settings={settings} size={84} className="avatar profile-avatar" onClick={onPickAvatar} title="Changer d'avatar" />
          <div style={{ flex: 1 }}>
            <label>Votre prénom</label>
            <input aria-label="Votre prénom" className="field" value={settings.userName} onChange={set('userName')} style={{ marginBottom: 10 }} />
            <button className="btn ghost" onClick={onPickAvatar}><ImageIc size={15} /> {settings.avatar ? 'Changer d’avatar' : 'Choisir mon avatar'}</button>
            {settings.avatar && <span className="muted" style={{ marginLeft: 12, fontSize: 12.5 }}>
              {settings.avatar === 'custom' ? 'Photo personnelle' : AVATARS.find((a) => a.id === settings.avatar)?.name}</span>}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><Cpu size={18} className="ic" /><h3>Modèle d’IA</h3></div>
        <label>Modèle principal</label>
        <select aria-label="Modèle principal" className="field" value={settings.model} onChange={set('model')} style={{ marginBottom: 14 }}>
          {models.map((m) => <option key={m.name} value={m.name}>{modelLabel(m.name)}</option>)}
        </select>
        {vision.some((m) => m.cloud) && <>
          <label>Modèle pour les images (utilisé automatiquement quand vous joignez une image)</label>
          <select aria-label="Modèle pour les images (utilisé automatiquement quand vous joignez une image)" className="field" value={settings.visionModel} onChange={set('visionModel')} style={{ marginBottom: 14 }}>
            <option value="">Automatique{auto ? ` (${modelLabel(auto)})` : ' — aucun pour l’instant'}</option>
            {vision.map((m) => <option key={m.name} value={m.name}>{modelLabel(m.name)}</option>)}
          </select>
        </>}
        <div className="opt">
          <div><b>Confirmer ce que CLARA mémorise</b><small>Quand CLARA retient une information sur vous, elle vous demande de la valider (✓) ou de l'oublier (✕).</small></div>
          <Switch label="Confirmer ce que CLARA mémorise" on={settings.memoryConfirm !== false} onChange={(v) => setSettings((s) => ({ ...s, memoryConfirm: v }))} />
        </div>
        {isCloudModel(settings.model) && <>
          <div className="opt" style={{ marginBottom: 10 }}>
            <div><b>Choix automatique du modèle</b><small>Les questions courtes et simples partent vers un modèle rapide ; le modèle principal garde les tâches complexes.</small></div>
            <Switch label="Choix automatique du modèle" on={!!settings.autoRoute} onChange={(v) => setSettings((s) => ({ ...s, autoRoute: v }))} />
          </div>
          {settings.autoRoute && <>
            <label>Modèle rapide</label>
            <select aria-label="Modèle rapide" className="field" value={settings.fastModel} onChange={set('fastModel')} style={{ marginBottom: 14 }}>
              <option value="">— Choisir —</option>
              {models.filter((m) => m.name !== settings.model).map((m) => <option key={m.name} value={m.name}>{modelLabel(m.name)}</option>)}
            </select>
          </>}
        </>}
        <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <label>Créativité (température) : {settings.temperature}</label>
            <input aria-label="Créativité (température)" type="range" min="0" max="1.5" step="0.1" value={settings.temperature} onChange={set('temperature')} style={{ width: '100%', accentColor: '#FF8A00' }} />
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0, color: 'var(--text)' }}>
            <input type="checkbox" checked={!!settings.think} onChange={set('think')} style={{ accentColor: '#FF8A00' }} />
            Toujours réfléchir (plus lent, plus précis)
          </label>
        </div>
        <div className="opt" style={{ marginTop: 10 }}>
          <div><b><Zap size={13} /> Préparer Strata à l’avance</b><small>Strata lit les consignes de CLARA dès l’ouverture : la première réponse arrive plus vite.</small></div>
          <Switch label="Préparer Strata à l’avance" on={settings.warmup !== false} onChange={(v) => setSettings((s) => ({ ...s, warmup: v }))} />
        </div>
      </section>

      <section className="card">
        <div className="card-head"><Sparkles size={18} className="ic" /><h3>Personnalité de CLARA</h3></div>
        <div className="reply-grid">
          <label>Mode de conversation
            <select aria-label="Mode de conversation" value={settings.chatMode || 'libre'} onChange={set('chatMode')}>{CHAT_MODES.map((x) => <option key={x.id} value={x.id} title={x.hint}>{x.label}</option>)}</select></label>
          <label>Style des réponses
            <select aria-label="Style des réponses" value={settings.replyStyle || 'naturel'} onChange={set('replyStyle')}>{REPLY_STYLES.map((x) => <option key={x.id} value={x.id} title={x.hint}>{x.label}</option>)}</select></label>
          <label>Niveau de détail
            <select aria-label="Niveau de détail" value={settings.replyDetail || 'standard'} onChange={set('replyDetail')}>{DETAIL_LEVELS.map((x) => <option key={x.id} value={x.id} title={x.hint}>{x.label}</option>)}</select></label>
          <label>Langue des réponses
            <select aria-label="Langue des réponses" value={settings.replyLang || 'fr'} onChange={set('replyLang')}>{REPLY_LANGS.map((x) => <option key={x.id} value={x.id} title={x.hint}>{x.label}</option>)}</select></label>
        </div>
        <label>Consignes personnelles (facultatif)</label>
        <textarea className="field" rows={4} value={settings.persona} onChange={set('persona')} placeholder="Ex. : tutoie-moi, sois brève, je travaille dans la logistique…" />
      </section>

      <section className="card">
        <div className="card-head"><ImageIc size={18} className="ic" /><h3>Bannière d'accueil</h3></div>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Remplacez l'image de la bannière par votre visuel en haute définition (format large, environ 2400 × 600 px idéalement).</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn ghost" disabled={!bridge.isDesktop} onClick={async () => {
            const ext = await bridge.banner.set();
            if (ext) { setSettings((s) => ({ ...s, bannerMime: 'image/' + ext, bannerCustom: Date.now() })); onBannerChange(); }
          }}><ImageIc size={15} /> Choisir une image</button>
          {settings.bannerCustom && <button className="btn ghost" onClick={async () => { await bridge.banner.reset(); setSettings((s) => ({ ...s, bannerCustom: 0 })); onBannerChange(); }}>
            <X size={15} /> Image d'origine</button>}
        </div>
      </section>
    </>
  );
}

function Connections({ settings, setSettings }) {
  const [comp, setComp] = useState(null);
  const [pin, setPin] = useState('');
  const [qr, setQr] = useState(null);
  const [ca, setCa] = useState(null);
  const [sync, setSync] = useState(null);
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => { bridge.companion.status().then(setComp); bridge.sync.status().then(setSync); };
  useEffect(() => { refresh(); const t = setInterval(refresh, 4000); return () => clearInterval(t); }, []);
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <>
      <section className="card">
        <div className="card-head"><Smartphone size={18} className="ic" /><h3>CLARA sur votre téléphone</h3>
          <span className={'pill right' + (comp?.running ? ' ok' : '')}>{comp?.running ? 'Actif' : 'Arrêté'}</span></div>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          Ouvrez CLARA depuis le navigateur de votre téléphone, <b>sur le Wi-Fi de la maison</b> : journée, tâches, liste de courses et discussion.
          Rien ne passe par Internet ; l'accès est protégé par un code. Au premier démarrage, Windows peut vous demander d'autoriser CLARA sur le réseau privé.</p>
        <div className="form-row">
          <input className="field" type="password" inputMode="numeric" placeholder={comp?.hasPin ? 'Nouveau code (facultatif)' : 'Code d’accès (6 à 8 chiffres)'} value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} />
          <button className="btn ghost" disabled={pin.length < 6} onClick={async () => { if (await bridge.companion.setPin(pin)) { setPin(''); refresh(); } }}>
            <KeyRound size={15} /> {comp?.hasPin ? 'Changer le code' : 'Définir le code'}</button>
        </div>
        <div className="opt">
          <div><b>Activer le compagnon mobile</b><small>{comp?.hasPin ? `Port ${settings.companionPort || 8765}` : 'Définissez d’abord un code d’accès.'}</small></div>
          <Switch label="Activer le compagnon mobile" on={!!settings.companionEnabled} onChange={(v) => comp?.hasPin && set('companionEnabled', v)} />
        </div>
        <div className="opt">
          <div><b>Connexion chiffrée (HTTPS)</b><small>Recommandé : le code et vos données sont chiffrés sur le Wi-Fi. Pour que le téléphone affiche une connexion sûre (cadenas), installez une fois le certificat de confiance ci-dessous.</small></div>
          <Switch label="Connexion chiffrée (HTTPS)" on={settings.companionHttps !== false} onChange={(v) => set('companionHttps', v)} />
        </div>
        {comp?.running && comp.urls.length > 0 && (
          <>
            <div className="companion-urls">Sur votre téléphone, ouvrez : {comp.urls.map((u) => <code key={u}>{u}</code>)}</div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10 }}>
              <button className="btn" onClick={async () => { const r = await bridge.companion.pair(); if (r.ok) setQr(r); else alert(r.error); }}><QrCode size={15} /> Associer un téléphone (QR code)</button>
              {comp.https && <button className="btn ghost" onClick={async () => setCa(ca ? null : await bridge.companion.ca())}><ShieldCheck size={15} /> Certificat de confiance</button>}
            </div>
            {ca && (
              <div className="qr-box ca-box">
                <img src={ca.qr} alt="QR code du certificat de confiance" />
                <div>
                  <b>Installer le certificat de confiance (une seule fois)</b>
                  <ol className="ca-steps">
                    <li>Scannez ce QR code avec le téléphone (même Wi-Fi). Acceptez une dernière fois l’avertissement : le fichier « CLARA-reseau-local.crt » se télécharge.</li>
                    <li><b>Android</b> : Paramètres › Sécurité › Plus de paramètres › Chiffrement et identifiants › Installer un certificat › Certificat CA, puis choisissez le fichier.</li>
                    <li><b>iPhone</b> : Réglages › Profil téléchargé › Installer ; puis Réglages › Général › Informations › Réglages des certificats › activez « CLARA Genesis - réseau local ».</li>
                    <li>Rouvrez CLARA sur le téléphone : le cadenas s’affiche, sans avertissement.</li>
                  </ol>
                  <p className="muted" style={{ fontSize: 11.5, margin: '6px 0' }}>Ce certificat ne peut servir que pour les adresses de votre réseau local (192.168.x.x, 10.x.x.x…) : il ne peut garantir aucun site Internet.
                    Pour vérifier qu’il vient bien de ce PC, comparez son empreinte SHA-256 si le téléphone l’affiche :</p>
                  <code className="ca-fp">{ca.fingerprint}</code>
                  <button className="pill" style={{ marginTop: 8 }} onClick={() => setCa(null)}>Fermer</button>
                </div>
              </div>
            )}
            {qr && (
              <div className="qr-box">
                <img src={qr.qr} alt="QR code de jumelage" />
                <div>
                  <b>Scannez avec l'appareil photo du téléphone</b>
                  <p className="muted" style={{ fontSize: 12.5 }}>Le téléphone doit être sur le même Wi-Fi. Ce QR code ne sert qu'une fois et expire à {new Date(qr.expires).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Aucun code à taper.</p>
                  <button className="pill" onClick={() => setQr(null)}>Fermer</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="card">
        <div className="card-head"><RefreshCw size={18} className="ic" /><h3>Synchroniser plusieurs PC</h3>
          {sync?.configured && <span className={'pill right' + (sync.conflict ? '' : ' ok')}>{sync.conflict ? 'Conflit à résoudre' : 'Active'}</span>}</div>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          Choisissez un dossier partagé (OneDrive, clé USB, NAS…) : CLARA y dépose une copie de vos données <b>chiffrée en AES-256 avec votre phrase secrète</b>,
          et la relit sur vos autres PC. Utilisez la même phrase partout ; sans elle, le fichier est illisible.</p>
        <div className="form-row">
          <button className="btn ghost" onClick={async () => { const d = await bridge.fs.pickFolder(); if (d) set('syncFolder', d); }} disabled={!bridge.isDesktop}><FolderOpen size={15} /> {settings.syncFolder ? 'Changer de dossier' : 'Choisir le dossier'}</button>
          {settings.syncFolder && <code className="muted" style={{ fontSize: 12, alignSelf: 'center' }}>{settings.syncFolder}</code>}
        </div>
        <div className="form-row">
          <input className="field" type="password" placeholder="Phrase secrète (8 caractères minimum)" value={pass} onChange={(e) => setPass(e.target.value)} />
          <button className="btn ghost" disabled={pass.length < 8} onClick={async () => { if (await bridge.sync.setSecret(pass)) { setPass(''); alert('Phrase secrète enregistrée sur ce PC.'); } }}><KeyRound size={15} /> Enregistrer</button>
        </div>
        <div className="opt">
          <div><b>Synchronisation automatique</b><small>Toutes les {settings.syncEvery || 10} minutes, et au démarrage.</small></div>
          <select aria-label="Fréquence de la synchronisation" className="field" style={{ width: 120 }} value={settings.syncEvery || 10} onChange={(e) => set('syncEvery', Number(e.target.value))}>
            {[5, 10, 30, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
          <Switch label="Synchronisation automatique" on={!!settings.syncEnabled} onChange={(v) => set('syncEnabled', v)} />
        </div>
        {sync?.conflict && (
          <div className="card warn" style={{ display: 'block', marginTop: 10 }}>
            Des modifications ont été faites ici <b>et</b> sur « {sync.conflict.host} » ({new Date(sync.conflict.at).toLocaleString('fr-FR')}). Quelle version garder ?
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="btn" onClick={() => bridge.sync.resolve('local').then(refresh)}>Garder ce PC</button>
              <button className="btn ghost" onClick={() => bridge.sync.resolve('remote')}>Prendre celle de « {sync.conflict.host} »</button>
            </div>
          </div>
        )}
        {sync?.configured && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10 }}>
            <button className="btn ghost" disabled={busy} onClick={async () => { setBusy(true); const r = await bridge.sync.now(); setBusy(false); if (!r.ok) alert(r.error); refresh(); }}>
              {busy ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />} Synchroniser maintenant</button>
            <span className="muted" style={{ fontSize: 12 }}>{sync.lastPush ? `Envoyé : ${new Date(sync.lastPush).toLocaleString('fr-FR')}` : ''} {sync.lastPull ? `· Reçu : ${new Date(sync.lastPull).toLocaleString('fr-FR')}` : ''}</span>
          </div>
        )}
      </section>
    </>
  );
}

/** Sauvegarde automatique sur clé USB / disque externe (Paramètres › Connexions). */
function UsbBackup({ settings, setSettings }) {
  const [drives, setDrives] = useState([]);
  const [st, setSt] = useState({});
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => { bridge.usb.drives().then(setDrives); bridge.usb.status().then(setSt); };
  useEffect(() => { refresh(); const t = setInterval(refresh, 5000); return () => clearInterval(t); }, []);
  const cfg = settings.usbBackup || {};
  const chosen = drives.find((d) => d.id === cfg.id);
  const setCfg = (p) => setSettings((s) => ({ ...s, usbBackup: { ...(s.usbBackup || {}), ...p } }));
  return (
    <section className="card">
      <div className="card-head"><Usb size={18} className="ic" /><h3>Sauvegarde sur clé USB / disque externe</h3>
        {cfg.id && <span className={'pill right' + (chosen ? ' ok' : '')}>{chosen ? `${chosen.label} (${chosen.mount}) branché` : 'Disque non branché'}</span>}</div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Dès que le disque choisi est branché, CLARA y dépose une sauvegarde (une par jour, 10 conservées) dans <code>CLARA-Sauvegardes</code>.
        Elle est chiffrée par <b>votre phrase secrète</b> : vous pourrez la restaurer même sur un autre PC si celui-ci tombe en panne. <b>Ne perdez pas cette phrase.</b></p>
      <div className="form-row">
        <select aria-label="Disque de sauvegarde" className="field" value={cfg.id || ''} onChange={(e) => { const d = drives.find((x) => x.id === e.target.value); setCfg({ id: d?.id || '', label: d?.label || '' }); }}>
          <option value="">{drives.length ? '— Choisir le disque de sauvegarde —' : 'Branchez une clé USB ou un disque externe…'}</option>
          {drives.map((d) => <option key={d.id} value={d.id}>{d.label} ({d.mount}){d.removable ? ' · amovible' : ''}</option>)}
          {cfg.id && !chosen && <option value={cfg.id}>{cfg.label} (non branché)</option>}
        </select>
      </div>
      <div className="form-row">
        <input className="field" type="password" placeholder={st.hasSecret ? 'Phrase secrète enregistrée (la changer…)' : 'Phrase secrète (8 caractères minimum)'} value={pass} onChange={(e) => setPass(e.target.value)} />
        <button className="btn ghost" disabled={pass.length < 8} onClick={async () => { if (await bridge.usb.setSecret(pass)) { setPass(''); refresh(); } }}><KeyRound size={15} /> Enregistrer</button>
      </div>
      <div className="opt">
        <div><b>Sauvegarde automatique</b><small>{st.last ? `Dernière : ${new Date(st.last).toLocaleString('fr-FR')} sur « ${st.drive} »` : 'Aucune sauvegarde USB pour l’instant.'}</small></div>
        <Switch label="Sauvegarde automatique" on={!!cfg.enabled} onChange={(v) => (cfg.id && st.hasSecret) ? setCfg({ enabled: v }) : alert('Choisissez d’abord le disque et la phrase secrète.')} />
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        <button className="btn ghost" disabled={busy || !chosen || !st.hasSecret} onClick={async () => { setBusy(true); const r = await bridge.usb.now(); setBusy(false); refresh(); alert(r.ok ? 'Sauvegarde enregistrée sur le disque.' : r.error); }}>
          {busy ? <Loader2 size={15} className="spin" /> : <Usb size={15} />} Sauvegarder maintenant</button>
        <button className="btn ghost" disabled={!bridge.isDesktop} onClick={async () => {
          const p = window.prompt('Phrase secrète de la sauvegarde à restaurer :');
          if (!p) return;
          if (!window.confirm('Restaurer remplacera toutes les données actuelles de CLARA. Continuer ?')) return;
          const r = await bridge.usb.restore(p);
          if (!r.ok && !r.canceled) alert(r.error);
        }}>Restaurer depuis un disque…</button>
      </div>
    </section>
  );
}

function Appearance({ settings, setSettings }) {
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));
  const THEMES = [
    { id: 'dark', label: 'Sombre', prev: ['#0b0e11', '#171d24'] },
    { id: 'light', label: 'Clair', prev: ['#eef1f5', '#ffffff'] },
    { id: 'auto', label: 'Comme Windows', prev: ['linear-gradient(90deg, #0b0e11 50%, #eef1f5 50%)', '#171d24', '#ffffff'] },
  ];
  const light = resolveTheme(settings.theme) === 'light';
  const prevOf = (id, a) => { const p = [...(light ? a.light : a.prev)]; if (id === 'genesis') p[2] = (ACCENTS[settings.accent] || ACCENTS.orange)[0]; return p; };
  return (
    <>
      <section className="card">
        <div className="card-head"><Palette size={18} className="ic" /><h3>Thème</h3></div>
        <div className="theme-cards">
          {THEMES.map((t) => (
            <button key={t.id} className={'theme-card' + ((settings.theme || 'dark') === t.id ? ' on' : '')} onClick={() => set('theme', t.id)}>
              <div className={'tc-prev' + (t.prev[2] ? ' half' : '')} style={{ background: t.prev[0] }}><i style={{ background: t.prev[1] }} /><i style={{ background: t.prev[2] || t.prev[1] }} /></div>
              {t.label}
            </button>
          ))}
        </div>
        <label style={{ marginTop: 16 }}>Ambiance</label>
        <div className="theme-cards four">
          {Object.entries(AMBIENCES).map(([id, a]) => [id, a, prevOf(id, a)]).map(([id, a, p]) => (
            <button key={id} aria-pressed={(settings.ambience || 'genesis') === id} className={'theme-card' + ((settings.ambience || 'genesis') === id ? ' on' : '')} onClick={() => set('ambience', id)}>
              <div className="tc-prev" style={{ background: `radial-gradient(80% 90% at 85% 0%, ${p[2]}55, transparent), ${p[0]}` }}><i style={{ background: p[1] }} /><i style={{ background: p[1] }} /></div>
              {a.label}<small>{(light && a.hintLight) || a.hint}</small>
            </button>
          ))}
        </div>
        <label style={{ marginTop: 16 }}>Couleur d'accent</label>
        <div className="accent-swatches">
          {Object.entries(ACCENTS).map(([id, [hex, , , label]]) => (
            <button key={id} title={label} className={(settings.accent || 'orange') === id ? 'on' : ''} style={{ background: hex, color: hex }} onClick={() => set('accent', id)} />
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><Sparkles size={18} className="ic" /><h3>Visage de CLARA</h3></div>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>L'humeur affichée dans la discussion. Ailleurs, CLARA change d'humeur selon le contexte : attentive quand elle écoute, analytique quand elle réfléchit, vigilante en cas d'alerte, joyeuse quand vous avancez.</p>
        <div className="clara-faces clara-moods">
          <button className={'clara-face' + (settings.claraFace === 'logo' ? ' on' : '')} onClick={() => set('claraFace', 'logo')}>
            <span className="ci-box" style={{ width: 72, height: 72, borderRadius: '50%' }}><Sparkles size={30} /></span>Emblème</button>
          {CLARA_MOODS.map((f) => (
            <button key={f.id} title={f.hint} className={'clara-face' + (settings.claraFace !== 'logo' && moodId(settings.claraFace) === f.id ? ' on' : '')} onClick={() => set('claraFace', f.id)}>
              <img src={faceSrc(f.id)} alt="" />{f.label}</button>
          ))}
        </div>
        <div className="opt" style={{ marginTop: 10 }}>
          <div><b>Affichage du mode mains libres (HUD)</b><small>α Cockpit : tout l'écran d'information. β Opérationnel : avec la navigation latérale. γ Minimal : réticule et réponse seulement.</small></div>
          <div className="seg">{HUD_VARIANTS.map((v) => (
            <button key={v.id} className={(settings.hudVariant || 'cockpit') === v.id ? 'on' : ''} onClick={() => set('hudVariant', v.id)}>{v.sym} {v.label}</button>
          ))}</div>
        </div>
        <div className="opt">
          <img className="joke-thumb" src={claraPoseSrc('ecoute')} alt="" width="52" height="52" />
          <div><b>Poses de CLARA dans le mode mains libres</b><small>Elle écoute, travaille, répond ou vous alerte avec un geste. Éteint : ses portraits d’humeur.</small></div>
          <Switch label="Poses de CLARA dans le mode mains libres" on={settings.hudPoses !== false} onChange={(v) => set('hudPoses', v)} />
        </div>
        <div className="opt">
          <img className="joke-thumb" src={poseSrc('rires')} alt="" width="52" height="52" />
          <div><b>Le petit robot et ses blagues</b><small>Il passe une tête de temps en temps pour raconter une blague, sans bruit. Il vous laisse tranquille pendant le mode Focus, un enregistrement ou quand vous écrivez.</small>
            <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => window.dispatchEvent(new CustomEvent('clara:joke'))}>Une blague maintenant</button></div>
          <div className="seg" role="group" aria-label="Fréquence des blagues">{JOKE_PACES.map((p) => (
            <button key={p.id} aria-pressed={(settings.jokes || 'parfois') === p.id} className={(settings.jokes || 'parfois') === p.id ? 'on' : ''} onClick={() => set('jokes', p.id)}>{p.label}</button>
          ))}</div>
        </div>
        <label style={{ marginTop: 14 }}>Les 4 boutons de la bannière d'accueil</label>
        <div className="banner-actions-pick">
          {bannerActions(settings.bannerActions).map((id, i) => (
            <select key={i} className="field" aria-label={`Bouton ${i + 1} de la bannière`} value={id}
              onChange={(e) => { const next = bannerActions(settings.bannerActions); next[i] = e.target.value; set('bannerActions', next); }}>
              {Object.entries(BANNER_ACTIONS).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}
            </select>
          ))}
        </div>
        <div className="opt">
          <div><b>Briefing vocal du matin</b><small>À la première ouverture du HUD de la journée, CLARA lit vos rendez-vous, les tâches en retard et l'avancement de vos objectifs.</small></div>
          <Switch label="Briefing vocal du matin" on={!!settings.hudBriefing} onChange={(v) => set('hudBriefing', v)} />
        </div>
        <WeatherSetting settings={settings} setSettings={setSettings} />
      </section>

      <section className="card">
        <div className="card-head"><Accessibility size={18} className="ic" /><h3>Lisibilité et accessibilité</h3></div>
        <label>Taille de l'interface : {Math.round((settings.textScale || 1) * 100)} %</label>
        <div className="seg" style={{ marginBottom: 14 }}>
          {[0.9, 1, 1.1, 1.2, 1.3].map((v) => (
            <button key={v} className={(Number(settings.textScale) || 1) === v ? 'on' : ''} onClick={() => set('textScale', v)}>{Math.round(v * 100)} %</button>
          ))}
        </div>
        <div className="opt">
          <div><b>Contraste renforcé</b><small>Textes secondaires et bordures plus marqués.</small></div>
          <Switch label="Contraste renforcé" on={!!settings.highContrast} onChange={(v) => set('highContrast', v)} />
        </div>
        <div className="opt">
          <div><b>Réduire les animations</b><small>Supprime les transitions et effets animés.</small></div>
          <Switch label="Réduire les animations" on={!!settings.reduceMotion} onChange={(v) => set('reduceMotion', v)} />
        </div>
      </section>
    </>
  );
}

function Models({ settings, setSettings, models, refresh }) {
  const [hw, setHw] = useState(null);
  useEffect(() => { bridge.sys.hardware().then(setHw); }, []);
  const cloud = models.some((m) => m.cloud);

  return (
    <>
      <EngineCard settings={settings} setSettings={setSettings} refresh={refresh} />
      <section className="card">
        <div className="card-head"><Monitor size={18} className="ic" /><h3>Votre PC</h3></div>
        <p style={{ margin: '0 0 8px', fontSize: 13.5 }}>
          {hw?.gpu ? <>Carte graphique : <b>{hw.gpu.model}</b> — {hw.gpu.vramGB} Go de mémoire vidéo</> : 'Carte graphique dédiée non détectée'}{hw?.ramGB ? <> · {hw.ramGB} Go de mémoire vive</> : null}</p>
        <div className="opt" style={{ borderBottom: 0 }}>
          <div><b>Économie d'énergie sur batterie</b><small>Sur un portable débranché, CLARA ne prépare plus Strata à l’avance et espace ses vérifications de fond. La première réponse est alors un peu plus lente.</small></div>
          <Switch label="Économie d'énergie sur batterie" on={settings.batterySaver !== false} onChange={(v) => setSettings((s) => ({ ...s, batterySaver: v }))} />
        </div>
      </section>

      <CloudModels settings={settings} setSettings={setSettings} refresh={refresh} models={models} />
      {cloud && <ModelUpdates settings={settings} setSettings={setSettings} />}
      {cloud && <ModelBench models={models} settings={settings} setSettings={setSettings} />}
    </>
  );
}

/** Nouveaux modèles chez les fournisseurs en ligne connectés : vérification hebdomadaire. */
function ModelUpdates({ settings, setSettings }) {
  const [u, setU] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { bridge.modelUpdates.get().then(setU); }, []);
  const check = async () => { setBusy(true); const r = await bridge.modelUpdates.check(); setU(r); setBusy(false); setSettings((s) => ({ ...s, lastModelCheck: Date.now() })); };
  const cloudNew = Object.entries(u?.cloud || {});
  return (
    <section className="card">
      <div className="card-head"><RefreshCw size={18} className="ic" /><h3>Nouveaux modèles en ligne</h3>
        <button className="pill right" onClick={check} disabled={busy || !bridge.isDesktop}>{busy ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Vérifier maintenant</button></div>
      <div className="opt" style={{ borderBottom: 0, paddingTop: 0 }}>
        <div><b>Vérifier chaque semaine</b><small>CLARA regarde si vos fournisseurs en ligne proposent de nouveaux modèles, et vous prévient. Ceux de Strata se gèrent dans Strata.</small></div>
        <Switch label="Vérifier chaque semaine" on={settings.modelUpdateCheck !== false} onChange={(v) => setSettings((s) => ({ ...s, modelUpdateCheck: v }))} />
      </div>
      {u && <p className="muted" style={{ fontSize: 12, margin: '0 0 8px' }}>Dernière vérification : {new Date(u.checkedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.
        {!cloudNew.length ? ' Rien de nouveau.' : ''}</p>}
      {cloudNew.map(([p, ids]) => (
        <p key={p} style={{ fontSize: 13, margin: '8px 0 0' }}><Sparkles size={13} color="#3b82f6" /> Nouveaux modèles en ligne ({p}) : {ids.slice(0, 6).join(', ')}{ids.length > 6 ? '…' : ''} — à activer dans « Modèles en ligne ».</p>
      ))}
    </section>
  );
}

function VoiceSettings({ settings, setSettings }) {
  const [voices, setVoices] = useState(listVoices());
  const [piper, setPiper] = useState({ engine: false, voices: [] });
  const [prog, setProg] = useState(null);
  const [cb, setCb] = useState(null);
  const [cbProg, setCbProg] = useState(null);
  const refreshCb = () => bridge.cb.status().then(setCb);
  useEffect(() => { refreshCb(); return bridge.cb.onProgress(setCbProg); }, []);
  const cbSet = (patch) => setSettings((s) => ({ ...s, chatterbox: { ...(s.chatterbox || {}), ...patch } }));
  const [cbPresets, setCbPresets] = useState([]);
  useEffect(() => { bridge.cb.presets().then(setCbPresets); }, [cb?.installed, piper.voices.length]);
  /** Timbre féminin prêt à l'emploi : installe au besoin la voix Piper de départ (~60 Mo), puis prépare la référence. */
  const choosePreset = async (p) => {
    if (p.available === false) {
      if (!window.confirm(`Ce timbre part de la voix libre Piper « ${p.piperVoice} ».\nLa télécharger maintenant (environ 60 Mo, depuis Hugging Face) ?`)) return;
      const r = await bridge.tts.install(p.piperVoice);
      setProg(null);
      if (!r.ok) return alert('Installation impossible : ' + r.error);
      setPiper(await bridge.tts.status());
    }
    const r = await bridge.cb.makeRef(p.id);
    if (!r.ok) return alert(r.error);
    cbSet({ preset: p.id, ref: null, refName: null });
    setCbPresets(await bridge.cb.presets());
  };
  const installCb = async () => {
    if (!window.confirm('Installer la voix expressive Chatterbox ?\n\nTéléchargements (une seule fois, environ 7 Go au total) :\n• PyTorch' + (cb?.gpu ? ' pour votre carte NVIDIA (~3 Go)' : ' (~1 Go)') + '\n• les bibliothèques de Chatterbox (~1 Go, depuis PyPI)\n• le modèle vocal multilingue (~3 Go, depuis Hugging Face)\n\nCela peut prendre 10 à 30 minutes. Ensuite, tout fonctionne hors ligne, sur votre PC.')) return;
    const r = await bridge.cb.install();
    await refreshCb();
    if (!r.ok) return alert('Installation impossible : ' + r.error);
    setCbProg(null);
    setSettings((s) => ({ ...s, ttsEngine: 'chatterbox' }));
  };
  const v = useVoice();
  const set = (k) => (e) => setSettings((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => {
    const h = () => setVoices(listVoices());
    window.speechSynthesis?.addEventListener('voiceschanged', h);
    bridge.tts.status().then(setPiper);
    const off = bridge.tts.onProgress(setProg);
    return () => { window.speechSynthesis?.removeEventListener('voiceschanged', h); off(); };
  }, []);

  const installPiper = async (id) => {
    const label = PIPER_VOICES.find((x) => x.id === id)?.label;
    const engine = piper.engine ? '' : '\n• le moteur Piper (~22 Mo, depuis GitHub)';
    if (!window.confirm(`Installer la voix neuronale locale ?\n\nTéléchargements (une seule fois) :${engine}\n• la voix ${label} (depuis Hugging Face)\n\nEnsuite, tout fonctionne hors ligne.`)) return;
    const r = await bridge.tts.install(id);
    setProg(null);
    if (!r.ok) return alert('Installation impossible : ' + r.error);
    setPiper(await bridge.tts.status());
    setSettings((s) => ({ ...s, ttsEngine: 'piper', piperVoice: id }));
  };

  const test = () => speak(`Bonjour ${settings.userName}, je suis CLARA, votre intelligence personnelle. Comment puis-je vous aider aujourd'hui ?`, settings);

  return (
    <>
      <section className="card">
        <div className="card-head"><Volume2 size={18} className="ic" /><h3>Voix de CLARA</h3>
          <button className="btn ghost right" onClick={test}><Volume2 size={15} /> Tester</button></div>
        <div className="seg" style={{ marginBottom: 14 }}>
          <button className={!['piper', 'chatterbox'].includes(settings.ttsEngine) ? 'on' : ''} onClick={() => setSettings((s) => ({ ...s, ttsEngine: 'windows' }))}>Voix Windows</button>
          <button className={settings.ttsEngine === 'piper' ? 'on' : ''} disabled={!piper.voices.length} onClick={() => setSettings((s) => ({ ...s, ttsEngine: 'piper' }))}>
            Voix neuronale (Piper){!piper.voices.length ? ' — à installer' : ''}</button>
          <button className={settings.ttsEngine === 'chatterbox' ? 'on' : ''} disabled={!cb?.installed} onClick={() => setSettings((s) => ({ ...s, ttsEngine: 'chatterbox' }))}>
            Voix expressive (Chatterbox){!cb?.installed ? ' — à installer' : ''}</button>
        </div>
        {settings.ttsEngine === 'chatterbox' ? (
          <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>Voix expressive Chatterbox : réglages dans la carte ci-dessous. La première phrase après le démarrage prend quelques secondes (chargement du modèle).</p>
        ) : settings.ttsEngine === 'piper' ? (
          <>
            <label>Voix neuronale</label>
            <select aria-label="Voix neuronale" className="field" value={settings.piperVoice} onChange={set('piperVoice')} style={{ marginBottom: 14 }}>
              {piper.voices.map((id) => <option key={id} value={id}>{PIPER_VOICES.find((x) => x.id === id)?.label || id}</option>)}
            </select>
          </>
        ) : (
          <>
            <label>Voix Windows (françaises installées)</label>
            <select aria-label="Voix Windows (françaises installées)" className="field" value={settings.voiceName} onChange={set('voiceName')} style={{ marginBottom: 14 }}>
              <option value="">Automatique</option>
              {voices.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
            </select>
          </>
        )}
        <label>Vitesse de parole : {settings.voiceRate}</label>
        <input aria-label="Vitesse de parole" type="range" min="0.6" max="1.6" step="0.1" value={settings.voiceRate} onChange={set('voiceRate')} style={{ width: '100%', accentColor: '#FF8A00' }} />
        <label>Volume de la voix : {Math.round(voiceVolume(settings) * 100)} %</label>
        <input aria-label="Volume de la voix" type="range" min="0.1" max="1" step="0.05" value={voiceVolume(settings)} onChange={(e) => setSettings((s) => ({ ...s, voiceVolume: Number(e.target.value) }))} style={{ width: '100%', accentColor: '#FF8A00' }} />
      </section>

      <section className="card">
        <div className="card-head"><Download size={18} className="ic" /><h3>Voix neuronales Piper (plus naturelles, hors ligne)</h3></div>
        <div className="list">
          {PIPER_VOICES.map((x) => {
            const installed = piper.voices.includes(x.id);
            return (
              <div key={x.id} className="item">
                <Volume2 size={16} color={installed ? '#22c55e' : '#6b7380'} />
                <span className="txt">{x.label}</span>
                {installed ? <span className="chip actif">installée</span>
                  : <button className="pill" disabled={!bridge.isDesktop || !!prog} onClick={() => installPiper(x.id)}><Download size={12} /> Installer</button>}
              </div>
            );
          })}
        </div>
        {prog && !prog.done && (
          <div className="pull"><Loader2 size={14} className="spin" /> {prog.step}{prog.total ? ` · ${fmtBytes(prog.loaded)} / ${fmtBytes(prog.total)}` : ''}
            {prog.error && <span className="error"> {prog.error}</span>}</div>
        )}
      </section>

      <section className="card">
        <div className="card-head"><Volume2 size={18} className="ic" /><h3>Voix expressive Chatterbox (gratuite, sur votre PC)</h3>
          {cb?.installed && <span className="pill ok right">installée{cb.device ? ` · ${cb.device === 'cuda' ? 'carte graphique' : 'processeur'}` : ''}</span>}</div>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          Une voix neuronale plus chaude et plus naturelle que Piper (modèle libre Chatterbox de Resemble AI, licence MIT), qui tourne entièrement sur ce PC.
          Elle demande plus de ressources : une carte NVIDIA est fortement conseillée.</p>
        {!cb?.installed ? (
          <>
            <p style={{ fontSize: 13, margin: '0 0 10px' }}>
              {cb == null ? 'Vérification…' : cb.python ? `Python ${cb.python} détecté · ${cb.gpu ? 'carte NVIDIA détectée' : 'pas de carte NVIDIA : la voix sera lente'}`
                : <span className="error">Python 3.10 à 3.13 est nécessaire. Installez Python 3.12 (python.org ou « winget install Python.Python.3.12 »), puis rouvrez cette page.</span>}</p>
            <button className="btn" onClick={installCb} disabled={!bridge.isDesktop || !cb?.python || cb?.installing || !!cbProg && cbProg.step !== 'Erreur'}><Download size={15} /> Installer (~7 Go)</button>
          </>
        ) : (
          <>
            <label>Timbre de la voix</label>
            <div className="seg" style={{ marginBottom: 6 }}>
              {(cbPresets.length ? cbPresets : [{ id: 'siwis', label: 'Féminine douce (SIWIS)' }, { id: 'upmc', label: 'Féminine claire (Jessica)' }]).map((p) => (
                <button key={p.id} className={(settings.chatterbox?.preset || 'upmc') === p.id ? 'on' : ''} onClick={() => choosePreset(p)}>{p.label}</button>
              ))}
              <button className={settings.chatterbox?.preset === 'custom' ? 'on' : ''} onClick={async () => { const r = await bridge.cb.pickRef(); if (r) cbSet({ preset: 'custom', ref: r.path, refName: r.name }); }}>
                {settings.chatterbox?.preset === 'custom' && settings.chatterbox?.refName ? `Ma référence : ${settings.chatterbox.refName.slice(0, 24)}` : 'Ma propre référence…'}</button>
              <button className={settings.chatterbox?.preset === 'model' ? 'on' : ''} onClick={() => cbSet({ preset: 'model' })}>Voix du modèle</button>
            </div>
            <p className="muted" style={{ fontSize: 11.5, margin: '0 0 12px' }}>
              Chatterbox reprend le timbre d’un court enregistrement. Les voix féminines proposées partent des voix libres Piper SIWIS (CC BY 4.0) et UPMC « Jessica » (CC BY-SA 4.0).
              « Ma propre référence » : 10 à 30 s d’une voix que vous avez le droit d’utiliser (la vôtre, ou celle d’une proche d’accord).</p>
            <label>Expressivité : {settings.chatterbox?.exaggeration ?? 0.5} <span className="muted" style={{ fontSize: 12 }}>(0,3 calme et posé · 0,5 naturel · 0,8 très expressif)</span></label>
            <input aria-label="Expressivité" type="range" min="0.25" max="1" step="0.05" value={settings.chatterbox?.exaggeration ?? 0.5} onChange={(e) => cbSet({ exaggeration: Number(e.target.value) })} style={{ width: '100%', accentColor: '#FF8A00' }} />
            <label>Rythme : {settings.chatterbox?.cfgWeight ?? 0.5} <span className="muted" style={{ fontSize: 12 }}>(plus bas = plus lent et appuyé)</span></label>
            <input aria-label="Rythme" type="range" min="0.2" max="0.8" step="0.05" value={settings.chatterbox?.cfgWeight ?? 0.5} onChange={(e) => cbSet({ cfgWeight: Number(e.target.value) })} style={{ width: '100%', accentColor: '#FF8A00' }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="btn ghost" onClick={() => speak(`Bonjour ${settings.userName}, je suis CLARA. Voici ma voix expressive, entièrement calculée sur votre ordinateur.`, { ...settings, ttsEngine: 'chatterbox' })}><Volume2 size={15} /> Écouter</button>
              <button className="pill" style={{ marginLeft: 'auto' }} onClick={async () => {
                if (!window.confirm('Désinstaller Chatterbox et libérer environ 7 Go ?')) return;
                await bridge.cb.uninstall(); if (settings.ttsEngine === 'chatterbox') setSettings((s) => ({ ...s, ttsEngine: 'windows' })); refreshCb();
              }}><Trash2 size={12} /> Désinstaller</button>
            </div>
          </>
        )}
        {cbProg && cbProg.step !== 'Terminé' && (
          <div className="pull"><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{cbProg.step !== 'Erreur' && <Loader2 size={14} className="spin" />}<b style={{ fontWeight: 500 }}>{cbProg.step}</b></div>
            {cbProg.detail && <div className={cbProg.step === 'Erreur' ? 'error' : 'muted'} style={{ fontSize: 11.5, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cbProg.detail}</div>}</div>
        )}
      </section>

      <section className="card">
        <div className="card-head"><Mic size={18} className="ic" /><h3>Reconnaissance vocale (Whisper, sur votre PC)</h3>
          <span className={'pill right' + (v.ready ? ' ok' : '')}>{v.ready ? 'Prête' : v.status === 'loading' ? `Téléchargement ${v.progress ?? 0} %` : 'Non chargée'}</span></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <select aria-label="Modèle de reconnaissance vocale" className="field" value={settings.voiceModel} onChange={set('voiceModel')}>
            {VOICE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <button className="btn ghost" style={{ flex: 'none' }} disabled={v.status === 'loading'}
            onClick={() => { setSettings((s) => ({ ...s, voiceConsent: true })); preloadVoice(settings.voiceModel); }}>
            <Download size={15} /> Préparer</button>
        </div>
        {v.error && <p className="error" style={{ fontSize: 12.5 }}>{v.error}</p>}
      </section>
    </>
  );
}

/** Mises à jour depuis les « releases » d'un dépôt GitHub : vérification automatique, téléchargement seulement après un clic. */
function Updates({ settings, setSettings }) {
  const [v, setV] = useState(null);
  const [st, setSt] = useState(null);
  const [tok, setTok] = useState({ hasToken: false });
  const [draft, setDraft] = useState('');
  const u = settings.updates || {};
  const setU = (p) => setSettings((s) => ({ ...s, updates: { ...(s.updates || {}), ...p } }));
  useEffect(() => { bridge.update.version().then(setV); bridge.update.token().then(setTok); return bridge.update.onState(setSt); }, []);
  // Ancien emplacement du jeton (réglages) : déplacé vers le stockage protégé du processus principal.
  useEffect(() => {
    if (!u.token) return;
    bridge.update.token(u.token).then(setTok);
    setSettings((s) => { const { token: _t, ...rest } = s.updates || {}; return { ...s, updates: rest }; });
  }, [u.token]);
  const label = {
    checking: 'Recherche de mise à jour…', none: 'CLARA est à jour.',
    available: `Version ${st?.version} disponible${st?.size ? ` (${fmtBytes(st.size)})` : ''}.`,
    downloading: `Téléchargement : ${st?.percent ?? 0} %`, ready: `Version ${st?.version} prête à être installée.`, error: `Erreur : ${st?.error}`,
  }[st?.state];
  const download = async () => {
    if (!confirm(`Télécharger la version ${st.version}${st.size ? ` (${fmtBytes(st.size)})` : ''} depuis GitHub ?`)) return;
    setSt((x) => ({ ...x, state: 'downloading', percent: 0 }));
    const r = await bridge.update.download();
    if (!r.ok) setSt({ state: 'error', error: r.error });
  };
  return (
    <section className="card">
      <div className="card-head"><RefreshCw size={18} className="ic" /><h3>Mises à jour</h3>
        <span className="pill right">Version {v?.version}{v && !v.packaged ? ' (développement)' : ''}</span></div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        CLARA regarde si une nouvelle version est publiée dans les « releases » de votre dépôt GitHub et vous la propose :
        rien n’est téléchargé sans votre clic. Publiez une version avec <code>npm run release</code> (voir le README).</p>
      <div className="form-row">
        <input className="field" placeholder="Propriétaire GitHub (ex. mon-compte)" value={u.owner || ''} onChange={(e) => setU({ owner: e.target.value.trim() })} />
        <input className="field" placeholder="Dépôt (ex. clara-genesis)" value={u.repo || ''} onChange={(e) => setU({ repo: e.target.value.trim() })} />
      </div>
      <div className="opt">
        <div><b>Dépôt privé</b><small>{tok.hasToken ? 'Jeton GitHub enregistré sur ce PC (jamais synchronisé ni exporté).' : 'Collez un jeton GitHub en lecture seule (contenu du dépôt) si le dépôt est privé.'}</small></div>
        {tok.hasToken
          ? <button className="btn ghost" onClick={() => bridge.update.token('').then(setTok)}>Retirer le jeton</button>
          : <span style={{ display: 'flex', gap: 6 }}>
              <input className="field" type="password" autoComplete="off" style={{ width: 190 }} placeholder="Jeton GitHub" aria-label="Jeton GitHub" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <button className="btn ghost" disabled={!draft.trim()} onClick={() => bridge.update.token(draft).then((r) => { setTok(r); setDraft(''); })}>Enregistrer</button>
            </span>}
      </div>
      <div className="opt">
        <div><b>Vérifier automatiquement</b><small>Au démarrage puis toutes les 6 heures. Une notification annonce la nouvelle version.</small></div>
        <Switch label="Vérifier automatiquement" on={u.auto !== false} onChange={(val) => setU({ auto: val })} />
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
        <button className="btn ghost" disabled={!u.owner || !u.repo} onClick={async () => { const r = await bridge.update.check(); if (!r.ok) setSt({ state: 'error', error: r.error }); }}><RefreshCw size={15} /> Vérifier maintenant</button>
        {st?.state === 'available' && <button className="btn" onClick={download}>Télécharger</button>}
        {st?.state === 'ready' && <button className="btn" onClick={() => bridge.update.install()}>Redémarrer et installer</button>}
        {label && <span className="muted" style={{ fontSize: 12.5 }} role="status">{label}</span>}
      </div>
      {st?.state === 'available' && st.notes && <p className="muted update-notes">{st.notes}</p>}
    </section>
  );
}

function SystemSettings({ settings, setSettings }) {
  const [st, setSt] = useState(null);
  useEffect(() => { bridge.app.shortcutStatus().then(setSt); }, [settings.shortcut]);
  const tog = (k) => (v) => setSettings((s) => ({ ...s, [k]: v }));
  return (
    <>
      <section className="card">
        <div className="card-head"><Keyboard size={18} className="ic" /><h3>CLARA dans Windows</h3></div>
        <div className="opt">
          <div><b>Mini-CLARA flottante</b><small>Une petite bulle toujours visible : un clic pour poser une question, un fichier déposé dessus pour l’analyser, clic droit pour la masquer. Elle se déplace en la faisant glisser.</small></div>
          <Switch label="Mini-CLARA flottante" on={!!settings.bubble} onChange={tog('bubble')} />
        </div>
        <div className="opt">
          <div><b>Question rapide depuis n'importe où</b><small>Raccourci global qui ouvre une petite fenêtre CLARA par-dessus vos applications.{st && !st.shortcut ? ' ⚠ Raccourci déjà utilisé par une autre application.' : ''}</small></div>
          <select aria-label="Question rapide depuis n'importe où" className="field" style={{ width: 210 }} value={settings.shortcut} onChange={(e) => setSettings((s) => ({ ...s, shortcut: e.target.value }))}>
            {['Control+Shift+Space', 'Control+Alt+Space', 'Alt+Shift+C', 'Control+Shift+C', 'Super+Shift+C'].map((k) => (
              <option key={k} value={k}>{k.replace('Control', 'Ctrl').replace('Shift', 'Maj').replace('Space', 'Espace').replace('Super', 'Win')}</option>
            ))}
          </select>
        </div>
        {[
          ['dictateShortcut', 'Dictée partout', 'Parlez, CLARA écrit le texte dans l’application ouverte (Word, mails, navigateur…). Même raccourci pour terminer.', 'dictate',
            ['Control+Shift+D', 'Alt+Shift+D', 'Control+Shift+Space', 'Super+Shift+D']],
          ['clipShortcut', 'Assistant presse-papiers', 'Copiez un texte n’importe où, puis ce raccourci propose : résumer, corriger, traduire, répondre…', 'clip',
            ['Control+Shift+X', 'Alt+Shift+X', 'Super+Shift+X']],
          ['screenShortcut', 'Qu’est-ce que je vois ?', 'Capture l’écran et CLARA explique ce qu’il montre (message d’erreur, formulaire, graphique). Nécessite un modèle capable de voir les images.', 'screen',
            ['Control+Shift+E', 'Alt+Shift+E', 'Super+Shift+E']],
        ].map(([key, title, desc, id, opts]) => (
          <div className="opt" key={key}>
            <div><b>{title}</b><small>{desc}{st?.shortcuts && settings[key] && st.shortcuts[id] !== settings[key] ? ' ⚠ Raccourci indisponible (déjà utilisé).' : ''}</small></div>
            <select aria-label={title} className="field" style={{ width: 210 }} value={settings[key]} onChange={(e) => setSettings((s) => ({ ...s, [key]: e.target.value }))}>
              {opts.map((k) => <option key={k} value={k}>{k.replace('Control', 'Ctrl').replace('Shift', 'Maj').replace('Space', 'Espace').replace('Super', 'Win')}</option>)}
            </select>
          </div>
        ))}
        <div className="opt">
          <div><b>Lancer CLARA au démarrage de Windows</b><small>{st?.autostartSupported ? 'Démarre discrètement dans la zone de notification.' : 'Disponible dans la version installée (npm run dist).'}</small></div>
          <Switch label="Lancer CLARA au démarrage de Windows" on={!!settings.autostart} onChange={tog('autostart')} />
        </div>
        <div className="opt">
          <div><b>Garder CLARA active en arrière-plan</b><small>Fermer la fenêtre la range près de l'horloge : rappels, routines et raccourci continuent de fonctionner.</small></div>
          <Switch label="Garder CLARA active en arrière-plan" on={settings.closeToTray !== false} onChange={tog('closeToTray')} />
        </div>
      </section>

      <section className="card">
        <div className="card-head"><Ear size={18} className="ic" /><h3>Mot d'activation « Hey CLARA »</h3></div>
        <div className="opt">
          <div><b>Écoute du mot d'activation</b><small>CLARA écoute en continu (localement) et réagit quand vous dites « Hey CLARA ». Utilise un peu de processeur à chaque fois que vous parlez.</small></div>
          <Switch label="Écoute du mot d'activation" on={!!settings.wakeWord} onChange={(v) => setSettings((s) => ({ ...s, wakeWord: v, ...(v ? { voiceConsent: s.voiceConsent } : {}) }))} />
        </div>
        <div className="opt">
          <div><b>Ouvrir le HUD mains libres</b><small>« Hey CLARA » ouvre l'écran mains libres : la conversation continue à la voix, sans retoucher le clavier. Désactivé : CLARA répond dans la Discussion.</small></div>
          <Switch label="Ouvrir le HUD mains libres" on={settings.wakeHud !== false} onChange={(v) => setSettings((s) => ({ ...s, wakeHud: v }))} />
        </div>
        <p className="muted" style={{ fontSize: 12.5 }}>Exemple : « Hey CLARA, ajoute du pain à la liste de courses ». La réponse est lue à voix haute.</p>
      </section>
    </>
  );
}
