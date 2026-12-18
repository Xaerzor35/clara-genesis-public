import { useEffect, useState } from 'react';
import { Plus, Lock, Trash2, Repeat, Users, ShieldCheck, ShieldOff, KeyRound, Copy, FileDown, LifeBuoy } from 'lucide-react';
import { hashPin } from '../pages/Security.jsx';
import { bridge, uid, PERSONAL_KEYS } from '../bridge.js';
import { UserAvatar } from './AvatarPicker.jsx';
import { Wordmark } from './ui.jsx';
import { moodSrc } from '../clara.js';

/** Écran de démarrage « Qui utilise CLARA ? » (affiché dès qu'il existe plusieurs profils). */
export default function ProfileChooser({ profiles, onPick }) {
  return (
    <div className="profiles-screen">
      <div className="ps-brand"><Wordmark baseline={false} size={56} /></div>
      <div className="ps-mood"><img src={moodSrc(new Date().getHours() < 11 ? 'confiante' : new Date().getHours() >= 20 ? 'apaisee' : 'bienveillante')} alt="" /></div>
      <h1>Qui utilise <span className="accent">CLARA</span> ?</h1>
      <div className="ps-list">
        {profiles.map((p) => (
          <button key={p.id} className="ps-item" onClick={() => onPick(p.id)}>
            <UserAvatar settings={p} size={120} className="avatar ps-avatar" />
            <span className="ps-name">{p.userName}</span>
            {p.pinHash && <span className="ps-lock"><Lock size={12} /> Protégé</span>}
          </button>
        ))}
      </div>
      <p className="muted">Chaque profil a ses propres discussions, sa mémoire, ses tâches, son agenda et son avatar.</p>
    </div>
  );
}

/** Gestion des profils du foyer (Paramètres › Général). */
export function ProfileManager({ currentId, mainName, profiles, setProfiles, onSwitch }) {
  const [name, setName] = useState('');
  const [vs, setVs] = useState({});
  const [form, setForm] = useState(null); // { id, mode: 'enable' | 'disable' | 'recovery', pin, pin2 }
  const [shown, setShown] = useState(null); // { name, code } : code de secours à noter (montré une seule fois)
  const refresh = () => bridge.vault.status().then(setVs);
  useEffect(() => { refresh(); }, []);
  const submitVault = async () => {
    const { id, mode, pin, pin2 } = form;
    if (mode === 'enable') {
      if (!/^\d{4,8}$/.test(pin)) return alert('Le code doit contenir 4 à 8 chiffres.');
      if (pin !== pin2) return alert('Les deux codes ne correspondent pas.');
      const r = await bridge.vault.enable(id, pin);
      if (!r.ok) return alert(r.error);
      const pinHash = await hashPin(pin);
      setProfiles((l) => l.map((x) => (x.id === id ? { ...x, pinHash } : x)));
      setShown({ name: profiles.find((x) => x.id === id)?.userName, code: r.recoveryCode });
    } else if (mode === 'recovery') {
      const r = await bridge.vault.newRecovery(id, pin);
      if (!r.ok) return alert(r.error);
      setShown({ name: profiles.find((x) => x.id === id)?.userName, code: r.recoveryCode });
    } else {
      const r = await bridge.vault.disable(id, pin);
      if (!r.ok) return alert(r.error);
    }
    setForm(null); refresh();
  };
  const add = () => {
    if (!name.trim()) return;
    setProfiles((l) => [...(l || []), { id: 'p' + uid().slice(0, 8).replace(/[^a-z0-9]/gi, ''), userName: name.trim(), createdAt: Date.now() }]);
    setName('');
  };
  const remove = async (p) => {
    if (!window.confirm(`Supprimer le profil « ${p.userName} » et TOUTES ses données (discussions, mémoire, tâches, agenda…) ?\nCette action est irréversible.`)) return;
    for (const k of PERSONAL_KEYS) await bridge.store.set(`${p.id}:${k}`, undefined);
    await bridge.vault.forget(p.id);
    setProfiles((l) => l.filter((x) => x.id !== p.id));
  };
  return (
    <section className="card">
      <div className="card-head"><Users size={18} className="ic" /><h3>Profils du foyer</h3>
        <button className="btn ghost right" onClick={onSwitch} disabled={!profiles.length}><Repeat size={15} /> Changer de profil</button></div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Chaque membre de la famille peut avoir son propre profil, avec son avatar, son code PIN, ses discussions, sa mémoire et son agenda.
        Les modèles, la voix, les proches, la liste de courses et la maison connectée restent communs.</p>
      <div className="list" style={{ marginBottom: 12 }}>
        <div className="item">
          <span className="chip actif">principal</span>
          <span className="txt">{mainName}</span>
          {currentId === 'main' && <span className="muted" style={{ fontSize: 12 }}>profil actuel</span>}
        </div>
        {profiles.map((p) => (
          <div key={p.id} className="item">
            <UserAvatar settings={p} size={28} />
            <span className="txt">{p.userName} {p.pinHash && <Lock size={12} className="muted" />}
              {vs[p.id]?.enabled && <span className="chip actif" style={{ marginLeft: 6 }}>chiffré</span>}</span>
            {bridge.isDesktop && (vs[p.id]?.enabled
              ? <>
                <button className="pill" title={vs[p.id]?.recovery ? 'Remplacer le code de secours' : 'Ce profil n’a pas encore de code de secours'} onClick={() => setForm({ id: p.id, mode: 'recovery', pin: '' })}><KeyRound size={12} /> {vs[p.id]?.recovery ? 'Nouveau code de secours' : 'Créer un code de secours'}</button>
                <button className="muted" title="Retirer le chiffrement de ce profil" onClick={() => setForm({ id: p.id, mode: 'disable', pin: '' })}><ShieldOff size={15} /></button>
              </>
              : <button className="muted" title="Chiffrer les données de ce profil avec son propre code" onClick={() => setForm({ id: p.id, mode: 'enable', pin: '', pin2: '' })}><ShieldCheck size={15} /></button>)}
            {currentId === p.id ? <span className="muted" style={{ fontSize: 12 }}>profil actuel</span>
              : <button className="muted" title="Supprimer ce profil et ses données" onClick={() => remove(p)}><Trash2 size={15} /></button>}
          </div>
        ))}
      </div>
      {form && (
        <div className="card glow" style={{ marginBottom: 12, padding: 14 }}>
          <b style={{ fontWeight: 500 }}>{form.mode === 'enable' ? `Chiffrer le profil « ${profiles.find((x) => x.id === form.id)?.userName} »` : form.mode === 'recovery' ? 'Code de secours' : 'Retirer le chiffrement'}</b>
          <p className="muted" style={{ fontSize: 12.5, margin: '6px 0 10px' }}>{form.mode === 'enable'
            ? 'Ses discussions, sa mémoire, ses tâches, son agenda… seront chiffrés (AES-256), en plus du chiffrement Windows. Ce code devient aussi son code PIN. Un code de secours vous sera donné, à imprimer : il permet de récupérer le profil si le code est oublié.'
            : form.mode === 'recovery' ? 'Entrez le code actuel de ce profil : un nouveau code de secours sera créé (l’ancien ne fonctionnera plus).'
              : 'Entrez le code de ce profil pour remettre ses données au chiffrement Windows seul.'}</p>
          <div className="form-row" style={{ marginBottom: 0 }}>
            <input className="field small" type="password" inputMode="numeric" autoFocus placeholder="Code (4 à 8 chiffres)" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '') })} onKeyDown={(e) => e.key === 'Enter' && submitVault()} />
            {form.mode === 'enable' && <input className="field small" type="password" inputMode="numeric" placeholder="Confirmer le code" value={form.pin2} onChange={(e) => setForm({ ...form, pin2: e.target.value.replace(/\D/g, '') })} onKeyDown={(e) => e.key === 'Enter' && submitVault()} />}
            <button className="btn ghost" onClick={() => setForm(null)}>Annuler</button>
            <button className="btn" onClick={submitVault}>{form.mode === 'enable' ? 'Chiffrer' : form.mode === 'recovery' ? 'Créer le code' : 'Retirer'}</button>
          </div>
        </div>
      )}
      {shown && <RecoveryCodeCard name={shown.name} code={shown.code} onDone={() => { setShown(null); refresh(); }} />}
      <div className="form-row" style={{ marginBottom: 0 }}>
        <input className="field" placeholder="Prénom du nouveau profil" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" onClick={add} disabled={!name.trim()}><Plus size={15} /> Ajouter</button>
      </div>
    </section>
  );
}

/** Code de secours : montré une seule fois, à noter ou imprimer (PDF). */
export function RecoveryCodeCard({ name, code, onDone }) {
  const [copied, setCopied] = useState(false);
  const md = `# Code de secours CLARA\n\nProfil : **${name || ''}**\n\n## ${code}\n\nCe code permet de rouvrir le profil si son code PIN est oublié. Gardez cette feuille en lieu sûr, hors de l'ordinateur.\n\nCréé le ${new Date().toLocaleDateString('fr-FR')}.`;
  return (
    <div className="card glow recovery-card">
      <b><LifeBuoy size={15} /> Code de secours du profil « {name} »</b>
      <p className="muted" style={{ fontSize: 12.5, margin: '6px 0 10px' }}>Notez-le ou imprimez-le maintenant : il ne sera plus jamais affiché. Sans le code PIN ni ce code, les données du profil sont perdues.</p>
      <div className="recovery-code">{code}</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="pill" onClick={() => { navigator.clipboard?.writeText(code); setCopied(true); }}><Copy size={12} /> {copied ? 'Copié' : 'Copier'}</button>
        <button className="pill" onClick={() => bridge.exportDoc(`Code de secours CLARA - ${name || 'profil'}`, md, 'pdf')} disabled={!bridge.isDesktop}><FileDown size={12} /> Enregistrer en PDF pour l'imprimer</button>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={onDone}>Je l'ai noté</button>
      </div>
    </div>
  );
}

/** « Code oublié ? » sur l'écran de déverrouillage d'un profil chiffré. */
export function RecoverVault({ profile, onRecovered, onCancel }) {
  const [code, setCode] = useState('');
  const [pin, setPin] = useState({ a: '', b: '' });
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const submit = async () => {
    setErr('');
    if (!/^\d{4,8}$/.test(pin.a)) return setErr('Le nouveau code doit contenir 4 à 8 chiffres.');
    if (pin.a !== pin.b) return setErr('Les deux codes ne correspondent pas.');
    const r = await bridge.vault.recover(profile.id, code, pin.a);
    if (!r.ok) return setErr(r.error);
    setDone({ code: r.recoveryCode, pinHash: await hashPin(pin.a) });
  };
  if (done) return <div className="lock"><div className="lock-box" style={{ width: 520 }}><RecoveryCodeCard name={profile.userName} code={done.code} onDone={() => onRecovered(done.pinHash)} /></div></div>;
  return (
    <div className="lock">
      <div className="lock-box" style={{ width: 460, textAlign: 'left' }}>
        <h2 style={{ textAlign: 'center' }}>Code oublié</h2>
        <p className="muted" style={{ fontSize: 13 }}>Entrez le code de secours de {profile.userName} (6 groupes de 4 caractères), puis choisissez un nouveau code PIN.</p>
        <input className="field" autoFocus placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} style={{ fontFamily: 'Consolas, monospace', letterSpacing: '.08em', marginBottom: 8 }} />
        <div className="form-row">
          <input className="field" type="password" inputMode="numeric" placeholder="Nouveau code (4 à 8 chiffres)" value={pin.a} onChange={(e) => setPin({ ...pin, a: e.target.value.replace(/\D/g, '') })} />
          <input className="field" type="password" inputMode="numeric" placeholder="Confirmer" value={pin.b} onChange={(e) => setPin({ ...pin, b: e.target.value.replace(/\D/g, '') })} onKeyDown={(e) => e.key === 'Enter' && submit()} />
        </div>
        {err && <p className="error" style={{ fontSize: 13 }}>{err}</p>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={onCancel}>Retour</button>
          <button className="btn" onClick={submit} disabled={code.replace(/[^A-Z0-9]/g, '').length < 24}>Récupérer le profil</button>
        </div>
      </div>
    </div>
  );
}
