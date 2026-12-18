import { useEffect, useState } from 'react';
import {
  Shield, ShieldCheck, ShieldAlert, Cpu, Database, Download, Upload, Trash2, Lock, Globe, RefreshCw, Loader2, KeyRound, MessageSquareX,
} from 'lucide-react';
import { bridge } from '../bridge.js';
import { fmtBytes } from '../ai.js';
import { PageTitle, Switch, Tabs } from '../components/ui.jsx';
import ScamCheck from '../components/ScamCheck.jsx';
import PcHealth from '../components/PcHealth.jsx';
import { ShieldQuestion, Stethoscope } from 'lucide-react';
import StatusCard from '../components/StatusCard.jsx';
import { moodSrc, MOOD_FOR } from '../clara.js';

/** Message d'une erreur du processus principal, sans le préfixe technique d'Electron. */
const ipcError = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

/** Synthèse de la page Sécurité : niveau (ok · info · warn · alert) et message. */
export function securityLevel(st, settings) {
  if (!st) return ['info', 'Vérification de la protection en cours…'];
  const d = st.defender;
  const issues = [];
  if (!st.encrypted) issues.push('données non chiffrées');
  if (d && !(d.av && d.realtime)) issues.push('antivirus inactif');
  if (st.firewall && !st.firewall.every((f) => f.enabled)) issues.push('pare-feu désactivé');
  if (issues.length) return ['alert', 'À corriger : ' + issues.join(', ') + '.'];
  const warns = [];
  if (!st.aiLocal) warns.push('IA distante');
  if (settings.web) warns.push('mode Web activé');
  if (d && !(d.signatures && Date.now() - d.signatures < 3 * 86400000)) warns.push('définitions antivirus anciennes');
  if (!d || !st.firewall) warns.push('statut Windows incomplet');
  if (warns.length) return ['warn', 'À surveiller : ' + warns.join(', ') + '.'];
  return ['ok', 'Tout est protégé : IA locale, données chiffrées, antivirus et pare-feu actifs.'];
}

export async function hashPin(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('clara-genesis:' + pin));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function Status({ ok, label, detail, warn }) {
  const I = ok ? ShieldCheck : ShieldAlert;
  return (
    <div className={'sec-row' + (ok ? ' ok' : warn ? ' warn' : ' bad')}>
      <I size={20} />
      <div><b>{label}</b><small>{detail}</small></div>
    </div>
  );
}

export default function Security({ settings, setSettings, onLock, onClearChats }) {
  const [tab, setTab] = useState('protect');
  const [st, setSt] = useState(null);
  const [loading, setLoading] = useState(false);
  const [pin, setPin] = useState({ a: '', b: '' });

  const refresh = async () => { setLoading(true); setSt(await bridge.sec.status()); setLoading(false); };
  useEffect(() => { refresh(); }, []);

  const savePin = async () => {
    if (!/^\d{4,8}$/.test(pin.a)) return alert('Le code doit contenir 4 à 8 chiffres.');
    if (pin.a !== pin.b) return alert('Les deux codes ne correspondent pas.');
    const pinHash = await hashPin(pin.a);
    setSettings((s) => ({ ...s, pinHash }));
    setPin({ a: '', b: '' });
    alert('Code PIN activé. Il sera demandé à chaque démarrage de CLARA.');
  };

  const exportData = async () => {
    if (!window.confirm('La sauvegarde est un fichier JSON NON chiffré (pour pouvoir la restaurer sur un autre PC). Conservez-la en lieu sûr. Continuer ?')) return;
    const p = await bridge.store.export();
    if (p) alert('Sauvegarde enregistrée :\n' + p);
  };
  const importData = async () => {
    if (!window.confirm('Restaurer une sauvegarde remplacera toutes vos données actuelles. Continuer ?')) return;
    try { if (await bridge.store.import()) bridge.reload(); } catch (e) { alert('Import impossible : ' + e.message); }
  };
  const wipe = async () => {
    if (!window.confirm('Effacer DÉFINITIVEMENT toutes les données de CLARA (discussions, mémoire, documents, agenda, tâches, paramètres) ?\nCette action est irréversible.')) return;
    if (!window.confirm('Dernière confirmation : tout effacer ?')) return;
    await bridge.store.wipe();
    bridge.reload();
  };

  const d = st?.defender;
  const fwAll = st?.firewall?.every((f) => f.enabled);

  return (
    <div className="page">
      <PageTitle icon={Shield} title="Sécurité & confidentialité" sub="Vos données restent sur ce PC. Vous gardez le contrôle.">
        {tab === 'protect' && <button className="btn ghost" onClick={refresh}>{loading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />} Actualiser</button>}
      </PageTitle>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'protect', label: 'Protection', icon: Shield },
        { id: 'scam', label: 'Anti-arnaque', icon: ShieldQuestion },
        { id: 'health', label: 'Santé du PC', icon: Stethoscope },
      ]} />
      {tab === 'scam' && <ScamCheck settings={settings} />}
      {tab === 'health' && <PcHealth />}
      {tab === 'protect' && <>

      {(() => {
        const [lv, msg] = securityLevel(st, settings);
        return (
          <div className="sec-summary">
            <img src={moodSrc(lv === 'alert' ? MOOD_FOR.alert : lv === 'warn' ? MOOD_FOR.warning : lv === 'ok' ? 'confiante' : MOOD_FOR.thinking)} alt="" />
            <StatusCard level={lv} title={{ ok: 'Protection optimale', info: 'Vérification', warn: 'Attention', alert: 'Alerte sécurité' }[lv]}>{msg}</StatusCard>
          </div>
        );
      })()}
      <div className="well-grid">
        <section className="card sec-state">
          <div className="card-head"><ShieldCheck size={18} className="ic" /><h3>État de protection</h3></div>
          {!st ? <p className="muted"><Loader2 size={14} className="spin" /> Vérification…</p> : (
            <div className="sec-list">
              <Status ok={st.aiLocal} label={st.aiLocal ? 'IA 100 % locale' : 'IA distante'} detail={st.aiLocal ? 'Strata tourne sur ce PC : aucun message n’est envoyé.' : 'Votre modèle principal est en ligne : vos messages sont envoyés à son fournisseur.'} />
              <Status ok={st.encrypted} label={st.encrypted ? 'Données chiffrées' : 'Données non chiffrées'}
                detail={st.encrypted ? 'Chiffrement Windows (DPAPI) lié à votre session : illisibles depuis un autre compte ou un autre PC.' : 'Le chiffrement Windows n’est pas disponible sur ce poste.'} />
              <Status ok={!settings.web} warn label={settings.web ? 'Mode Web activé' : 'Mode hors ligne'} detail={settings.web ? 'Vos recherches Web passent par Bing (et Wikipédia en secours).' : 'CLARA ne contacte aucun site Internet.'} />
              {d ? <>
                <Status ok={d.av && d.realtime} label="Antivirus Microsoft Defender" detail={d.realtime ? 'Protection en temps réel active' : 'Protection en temps réel DÉSACTIVÉE'} />
                <Status ok={d.signatures && Date.now() - d.signatures < 3 * 86400000} warn label="Définitions antivirus" detail={d.signatures ? 'Mises à jour le ' + new Date(d.signatures).toLocaleDateString('fr-FR') : 'Inconnu'} />
              </> : <Status ok={false} warn label="Microsoft Defender" detail="Statut indisponible (autre antivirus installé ?)" />}
              {st.firewall ? <Status ok={fwAll} label="Pare-feu Windows" detail={st.firewall.map((f) => `${f.name} : ${f.enabled ? 'actif' : 'inactif'}`).join(' · ')} />
                : <Status ok={false} warn label="Pare-feu Windows" detail="Statut indisponible" />}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head"><Lock size={18} className="ic" /><h3>Verrouillage par code PIN</h3></div>
          {settings.pinHash ? (
            <>
              <p className="muted" style={{ fontSize: 13 }}>Un code PIN protège l'accès à CLARA au démarrage.</p>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn" onClick={onLock}><Lock size={15} /> Verrouiller maintenant</button>
                <button className="btn ghost" onClick={() => window.confirm('Désactiver le code PIN ?') && setSettings((s) => ({ ...s, pinHash: '' }))}>Désactiver</button>
              </div>
            </>
          ) : (
            <>
              <p className="muted" style={{ fontSize: 13 }}>Protégez l'accès à vos discussions et documents avec un code de 4 à 8 chiffres.</p>
              <div className="form-row">
                <input className="field" type="password" inputMode="numeric" placeholder="Nouveau code" value={pin.a} onChange={(e) => setPin({ ...pin, a: e.target.value.replace(/\D/g, '') })} />
                <input className="field" type="password" inputMode="numeric" placeholder="Confirmer" value={pin.b} onChange={(e) => setPin({ ...pin, b: e.target.value.replace(/\D/g, '') })} />
              </div>
              <button className="btn" onClick={savePin}><KeyRound size={15} /> Activer le code PIN</button>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-head"><Globe size={18} className="ic" /><h3>Confidentialité</h3></div>
          <div className="opt">
            <div><b>Mode Web</b><small>Autorise CLARA à chercher sur Internet (Bing, Wikipédia) et à lire les liens que vous partagez.</small></div>
            <Switch label="Mode Web" on={!!settings.web} onChange={(v) => setSettings((s) => ({ ...s, web: v }))} />
          </div>
          <div className="opt">
            <div><b>Conserver l'historique des discussions</b><small>Désactivé : les discussions sont effacées à la fermeture.</small></div>
            <Switch label="Conserver l'historique des discussions" on={settings.keepHistory !== false} onChange={(v) => setSettings((s) => ({ ...s, keepHistory: v }))} />
          </div>
          <button className="btn ghost" style={{ marginTop: 6 }} onClick={() => window.confirm('Supprimer toutes les discussions ?') && onClearChats()}>
            <MessageSquareX size={15} /> Effacer toutes les discussions</button>
        </section>

        <Backups />

        <section className="card">
          <div className="card-head"><Database size={18} className="ic" /><h3>Vos données</h3></div>
          <p className="muted" style={{ fontSize: 12.5, wordBreak: 'break-all' }}><Cpu size={12} /> {st?.dataPath} · {fmtBytes(st?.dataSize || 0)}</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn ghost" onClick={exportData}><Download size={15} /> Exporter une sauvegarde</button>
            <button className="btn ghost" onClick={importData}><Upload size={15} /> Restaurer</button>
            <button className="btn danger" onClick={wipe}><Trash2 size={15} /> Tout effacer</button>
          </div>
        </section>
      </div>
      </>}
    </div>
  );
}

/** Sauvegardes automatiques chiffrées (une par jour, 7 gardées) + sauvegarde manuelle et restauration. */
function Backups() {
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(false);
  const refresh = () => { bridge.backup.list().then(setList); bridge.backup.health().then(setHealth); };
  useEffect(() => { refresh(); }, []);
  const verify = async () => { setChecking(true); await bridge.backup.verify(); refresh(); setChecking(false); };
  const day = (t) => (t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : null);
  const offsite = Math.max(health?.usbLast || 0, health?.syncLast || 0);
  const offsiteDays = offsite ? Math.floor((Date.now() - offsite) / 86400000) : null;
  const now = async () => {
    setBusy(true);
    try { await bridge.backup.now(); } catch (e) { alert(`Sauvegarde impossible : ${ipcError(e)}`); } finally { await refresh(); setBusy(false); }
  };
  const restore = async (b) => {
    if (!window.confirm(`Restaurer la sauvegarde du ${new Date(b.at).toLocaleString('fr-FR')} ?\nVos données actuelles seront remplacées (une sauvegarde de sécurité est faite juste avant).`)) return;
    try { await bridge.backup.restore(b.name); } catch (e) { alert(`Restauration impossible : ${ipcError(e)}`); return; }
    bridge.reload();
  };
  return (
    <section className="card">
      <div className="card-head"><RefreshCw size={18} className="ic" /><h3>Sauvegardes automatiques</h3>
        <span className={'pill right' + (list.length ? ' ok' : '')}>{list.length ? `${list.length} sauvegarde(s)` : 'Aucune'}</span></div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>Une sauvegarde chiffrée est créée chaque jour (les 7 dernières sont conservées). Restauration en un clic.</p>
      <div className="list" style={{ maxHeight: 190, overflowY: 'auto', marginBottom: 10 }}>
        {list.map((b) => (
          <div key={b.name} className="item" style={{ padding: '8px 12px' }}>
            <span className={'chip' + (b.auto ? '' : ' actif')}>{b.auto ? 'auto' : b.name.includes('avant-restauration') ? 'sécurité' : 'manuelle'}</span>
            <span className="txt" style={{ fontSize: 13 }}>{new Date(b.at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</span>
            <span className="muted" style={{ fontSize: 11.5 }}>{fmtBytes(b.size)}</span>
            <button className="pill" onClick={() => restore(b)}>Restaurer</button>
          </div>
        ))}
        {!list.length && <p className="muted" style={{ margin: 0, fontSize: 13 }}>La première sauvegarde automatique sera créée dans quelques secondes après le démarrage.</p>}
      </div>
      {health && (
        <div className="backup-health">
          <div className={health.bad?.length ? 'bh-bad' : 'bh-ok'}>
            {health.checkedAt
              ? (health.bad?.length ? `${health.bad.length} sauvegarde(s) illisible(s) lors de la vérification du ${day(health.checkedAt)}.` : `Vérification du ${day(health.checkedAt)} : ${health.ok} sauvegarde(s) lisible(s).`)
              : 'Sauvegardes pas encore vérifiées.'}
            {' '}<span className="muted">Chaque nouvelle sauvegarde est relue aussitôt ; une vérification complète a lieu chaque mois.</span>
          </div>
          <div className={offsiteDays == null || offsiteDays > 30 ? 'bh-bad' : 'bh-ok'}>
            {offsiteDays == null
              ? 'Aucune copie hors de ce PC : en cas de panne ou de vol, tout serait perdu. Activez la sauvegarde sur clé USB ou la synchronisation (Paramètres › Connexions).'
              : `Dernière copie hors de ce PC : ${health.usbLast >= (health.syncLast || 0) ? `clé USB${health.usbVerified ? ' (vérifiée)' : ''}` : 'synchronisation'}, le ${day(offsite)}${offsiteDays > 30 ? ` — il y a ${offsiteDays} jours, pensez à en refaire une.` : '.'}`}
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button className="btn ghost" onClick={verify} disabled={checking || !bridge.isDesktop}>{checking ? <Loader2 size={15} className="spin" /> : <ShieldCheck size={15} />} Vérifier les sauvegardes</button>
        <button className="btn ghost" onClick={now} disabled={busy || !bridge.isDesktop}>{busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Sauvegarder maintenant</button>
        <button className="btn ghost" onClick={() => bridge.backup.reveal()} disabled={!bridge.isDesktop}><Database size={15} /> Ouvrir le dossier</button>
      </div>
    </section>
  );
}

export function LockScreen({ pinHash, onUnlock, name, verify, hint, onCancel, onForgot }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);
  const [wait, setWait] = useState(0);
  const submit = async (value) => {
    const r = verify ? await verify(value) : { ok: (await hashPin(value)) === pinHash };
    if (r.ok) return onUnlock();
    setWait(r.wait || 0);
    setErr(true); setPin(''); setTimeout(() => setErr(false), 600);
  };
  const press = (k) => {
    if (k === '⌫') return setPin((p) => p.slice(0, -1));
    const next = (pin + k).slice(0, 8);
    setPin(next);
  };
  return (
    <div className="lock" onKeyDown={(e) => { if (/^\d$/.test(e.key)) press(e.key); if (e.key === 'Backspace') press('⌫'); if (e.key === 'Enter') submit(pin); }} tabIndex={0} ref={(el) => el?.focus()}>
      <div className={'lock-box' + (err ? ' shake' : '')}>
        <div className="lock-mood"><img src={moodSrc('confiante')} alt="" /><span><Lock size={14} /></span></div>
        <h2>Bonjour {name}</h2>
        <p className="muted">{wait ? `Trop d'essais : réessayez dans ${wait} s.` : hint || 'Entrez votre code pour déverrouiller CLARA'}</p>
        <div className="pin-dots">{[...Array(Math.max(4, pin.length))].map((_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}</div>
        <div className="keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'OK'].map((k) => (
            <button key={k} onClick={() => (k === 'OK' ? submit(pin) : press(k))} className={k === 'OK' ? 'ok' : ''}>{k}</button>
          ))}
        </div>
        {(onCancel || onForgot) && (
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 14 }}>
            {onForgot && <button className="pill" onClick={onForgot}>Code oublié ?</button>}
            {onCancel && <button className="pill" onClick={onCancel}>Choisir un autre profil</button>}
          </div>
        )}
      </div>
    </div>
  );
}
