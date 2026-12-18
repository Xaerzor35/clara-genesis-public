import { useState } from 'react';
import { ArrowRight, ArrowLeft, Check, Cpu, Shield, Sparkles, User } from 'lucide-react';
import { Wordmark, Switch } from './ui.jsx';
import { moodSrc } from '../clara.js';
import { AGENTS, agentOn } from '../agents.js';
import { hashPin } from '../pages/Security.jsx';
import { UserAvatar } from './AvatarPicker.jsx';
import Overlay from './Overlay.jsx';
import GuidePrompt from './GuidePrompt.jsx';
import { EngineCheck } from './EngineCard.jsx';

/** Premier lancement guidé : proposition du tutoriel (Oui / Non), puis 4 étapes. */
export default function Onboarding({ settings, setSettings, agents, setAgents, onDone, onPickAvatar }) {
  const [intro, setIntro] = useState(true);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(settings.userName || '');
  const [pin, setPin] = useState('');

  const finish = async () => {
    const patch = { userName: name.trim() || 'vous', onboarded: true };
    if (/^\d{4,8}$/.test(pin)) patch.pinHash = await hashPin(pin);
    setSettings((s) => ({ ...s, ...patch }));
    onDone();
  };

  const steps = [
    {
      icon: User, title: 'Bienvenue', body: (
        <>
          <p>Je suis <b>C.L.A.R.A</b>, votre intelligence personnelle. Je fonctionne <b>entièrement sur ce PC</b> : vos conversations, documents et souvenirs ne le quittent jamais.</p>
          <div className="profile-row">
            <UserAvatar settings={{ ...settings, userName: name }} size={76} className="avatar profile-avatar" onClick={onPickAvatar} title="Choisir mon avatar" />
            <div style={{ flex: 1 }}>
              <label className="lbl">Comment souhaitez-vous que je vous appelle ?</label>
              <input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Votre prénom" onKeyDown={(e) => e.key === 'Enter' && name.trim() && setStep(1)} />
              <button className="pill" style={{ marginTop: 10 }} onClick={onPickAvatar}>{settings.avatar ? 'Changer d’avatar' : 'Choisir mon avatar'}</button>
            </div>
          </div>
        </>
      ),
    },
    {
      icon: Cpu, title: 'Mon cerveau', body: (
        <>
          <p>Je réfléchis avec <b>Strata</b>, un programme gratuit qui tourne sur ce PC. Ouvrez-la et lancez un modèle : je m’en sers toute seule.</p>
          <EngineCheck />
          <p className="muted" style={{ fontSize: 12.5 }}>Vous pouvez continuer sans attendre : tout se retrouve dans Paramètres › Modèles.</p>
        </>
      ),
    },
    {
      icon: Sparkles, title: 'Mes agents', body: (
        <>
          <p>Activez les agents qui travailleront pour vous en arrière-plan :</p>
          <div className="ob-agents">
            {AGENTS.filter((a) => a.kind === 'service').map((a) => (
              <div key={a.id} className="opt">
                <span className="av" style={{ background: a.color }}><a.icon size={15} /></span>
                <div><b>{a.name}</b><small>{a.desc}</small></div>
                <Switch label={a.name} on={agentOn(agents, a.id)} onChange={(v) => setAgents((s) => ({ ...s, [a.id]: v }))} />
              </div>
            ))}
          </div>
        </>
      ),
    },
    {
      icon: Shield, title: 'Protection', body: (
        <>
          <p>Vos données sont déjà <b>chiffrées</b> avec votre session Windows. Vous pouvez en plus protéger l'ouverture de CLARA par un code :</p>
          <input className="field" type="password" inputMode="numeric" placeholder="Code PIN (4 à 8 chiffres) — facultatif" value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} />
          <div className="opt" style={{ marginTop: 12 }}>
            <div><b>Mode Web</b><small>Autoriser les recherches sur Internet (désactivé = 100 % hors ligne).</small></div>
            <Switch label="Mode Web" on={!!settings.web} onChange={(v) => setSettings((s) => ({ ...s, web: v }))} />
          </div>
          <p className="muted" style={{ fontSize: 12.5, marginTop: 14 }}>Astuce : appuyez sur <kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>Espace</kbd> n'importe où dans Windows pour me poser une question.</p>
        </>
      ),
    },
  ];
  const S = steps[step];

  if (intro) return <GuidePrompt first onDone={() => { setSettings((p) => ({ ...p, guideAsked: true })); setIntro(false); }} />;

  return (
    <Overlay label="Premier lancement de CLARA" className="ob-overlay" boxClass="onboarding" onEscape={() => setStep((n) => Math.max(0, n - 1))}>
        <div className="ob-brand"><Wordmark baseline={false} size={40} /><img className="ob-mood" src={moodSrc(step === 0 ? 'bienveillante' : step === steps.length - 1 ? 'enthousiaste' : 'attentive')} alt="" /></div>
        <div className="ob-steps">{steps.map((s, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
        <h2><S.icon size={22} color="#FF8A00" /> {S.title}</h2>
        <div className="ob-body">{S.body}</div>
        <div className="ob-nav">
          {step > 0 ? <button className="btn ghost" onClick={() => setStep(step - 1)}><ArrowLeft size={15} /> Retour</button> : <button className="btn ghost" onClick={finish}>Passer</button>}
          {step < steps.length - 1
            ? <button className="btn" onClick={() => setStep(step + 1)} disabled={step === 0 && !name.trim()}>Continuer <ArrowRight size={15} /></button>
            : <button className="btn" onClick={finish}><Check size={15} /> C'est parti</button>}
        </div>
    </Overlay>
  );
}
