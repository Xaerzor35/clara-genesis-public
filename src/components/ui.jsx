import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Search, Bell, Minus, Square, X, Copy, ArrowLeft, ChevronDown, CircleHelp } from 'lucide-react';
import { fitTabs } from '../fitTabs.js';
import { bridge } from '../bridge.js';
import { UserAvatar } from './AvatarPicker.jsx';

/* Emblème : cercle néon type boussole + C central */
export function LogoMark({ size = 46 }) {
  const id = 'lg' + useId().replace(/[^a-z0-9]/gi, ''); // unique : un dégradé partagé disparaît si son premier SVG est masqué
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 48 48" fill="none">
      <defs>
        <radialGradient id={id} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFB347" />
          <stop offset="100%" stopColor="#FF8A00" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="17" stroke={`url(#${id})`} strokeWidth="2.2" />
      <circle cx="24" cy="24" r="21" stroke="#FF8A00" strokeOpacity=".25" strokeWidth="1" />
      <path d="M24 1.5v6M24 40.5v6M1.5 24h6M40.5 24h6" stroke="#FF8A00" strokeWidth="2" strokeLinecap="round" />
      <path d="M30.5 18a9 9 0 1 0 0 12" stroke={`url(#${id})`} strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

/* « C.L.A.R.A » : le C est l'emblème ouvert (anneau fin et repères, masqués par `small` sous 20 px), A en Λ. Taille = font-size. */
export function ClaraText({ className = '', small }) {
  const id = 'cs' + useId().replace(/[^a-z0-9]/gi, '');
  return (
    <span className={'cs ' + className} role="img" aria-label="C.L.A.R.A">
      <svg viewBox={small ? '5 0 43 48' : '0 0 48 48'} fill="none" aria-hidden="true">
        <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="44"><stop style={{ stopColor: 'var(--orange-2)' }} /><stop offset="1" style={{ stopColor: 'var(--orange)' }} /></linearGradient></defs>
        <path d="M35.5 12.6A16.2 16.2 0 1 0 35.5 35.4" stroke={`url(#${id})`} strokeWidth={small ? 4.6 : 3.8} strokeLinecap="round" />
        {!small && <path className="cs-fine" d="M39.6 8.4A22 22 0 1 0 39.6 39.6" strokeOpacity=".4" strokeWidth=".9" />}
        {!small && <path className="cs-fine" d="M24-1v6M24 43v6M-1 24h6" strokeWidth="1.8" strokeLinecap="round" />}
      </svg>
      <span aria-hidden="true"><i>.</i>L<i>.</i><i>Λ</i><i>.</i>R<i>.</i>Λ</span>
    </span>
  );
}

/* Signature complète : le nom, puis GENESIS entre deux traits */
export function Wordmark({ baseline = true, size }) {
  return (
    <div className="wordmark" style={size ? { fontSize: size } : undefined}>
      <ClaraText />
      <div className="genesis"><b>GENESIS</b></div>
      {baseline && <div className="base">L'intelligence au service de votre vie</div>}
    </div>
  );
}

/* Jauge circulaire (État système) */
export function Gauge({ value, label, size = 58 }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="gauge">
      <div className="g-ring" style={{ width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size / 2} cy={size / 2} r={r} strokeWidth="5" fill="none" style={{ stroke: 'var(--track)' }} />
          <circle
            cx={size / 2} cy={size / 2} r={r} strokeWidth="5" fill="none"
            strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)}
            style={{ stroke: 'var(--orange)', transition: 'stroke-dashoffset .8s ease', filter: 'drop-shadow(0 0 4px rgba(var(--accent-rgb),.7))' }}
          />
        </svg>
        <b>{value == null ? '—' : value}<small>%</small></b>
      </div>
      <span>{label}</span>
    </div>
  );
}

/* Ligne de pulsation réseau */
/** Courbe du débit réseau réel (derniers relevés) ; plate tant qu'il n'y a pas de mesure. */
export function Pulse({ values = [] }) {
  const v = values.slice(-24);
  const max = Math.max(1, ...v);
  const pts = v.length > 1 ? v.map((x, i) => `${((i / (v.length - 1)) * 64).toFixed(1)},${(23 - (x / max) * 20).toFixed(1)}`).join(' ') : '0,13 64,13';
  return (
    <svg width="64" height="26" viewBox="0 0 64 26" fill="none" role="img" aria-label="Activité réseau récente">
      <polyline points={pts} stroke="#22C55E" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"
        style={{ filter: 'drop-shadow(0 0 3px rgba(34,197,94,.7))' }} />
    </svg>
  );
}

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000 * 15);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function TopBar({ settings, aiOnline, onNavigate, onSearch, pendingReminders = 0, onBack, backLabel, onAvatar, onBell, onHelp }) {
  const now = useClock();
  const [max, setMax] = useState(false);
  useEffect(() => bridge.win.onState(setMax), []);
  const date = now.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const name = settings.userName || 'Vous';
  return (
    <header className="topbar">
      <button className="back-btn" onClick={onBack} disabled={!backLabel}
        title={backLabel ? `Revenir à « ${backLabel} » (Alt+←)` : 'Vous êtes sur la page d’accueil'}>
        <ArrowLeft size={17} /><span>Retour</span>{backLabel && <small>{backLabel}</small>}
      </button>
      <div className="motto"><span>FOCUS</span>·<span>ÉQUILIBRE</span>·<span>PROGRÈS</span></div>
      <div className="spacer" />
      <div className="status">
        {/^cloud:/.test(settings.model || '') ? (
          <span title="Le modèle principal est un modèle en ligne : vos messages quittent ce PC"><i className="dot warn" /> En ligne</span>
        ) : (
          <span title={aiOnline ? 'IA locale connectée (Strata)' : 'Strata ne répond pas : ouvrez-la et lancez un modèle'}>
            <i className={'dot' + (aiOnline ? '' : ' off')} /> Local
          </span>
        )}
        <span title={settings.pinHash ? 'Protégé par code PIN' : 'Aucun code PIN'}><i className={'dot' + (settings.pinHash ? '' : ' warn')} /> Sécurisé</span>
        <span title={settings.web || /^cloud:/.test(settings.model || '') ? 'Des données peuvent quitter ce PC (mode Web ou modèle en ligne)' : 'Aucune connexion Internet utilisée'}><i className={'dot' + (settings.web || /^cloud:/.test(settings.model || '') ? ' warn' : '')} /> Privé</span>
      </div>
      <button className="icon-btn" title="Aide de cette page (F1)" onClick={onHelp}><CircleHelp size={17} /></button>
      <button className="icon-btn" title="Rechercher partout (Ctrl+K)" onClick={onSearch}><Search size={17} /></button>
      <button className="icon-btn" title={pendingReminders ? `${pendingReminders} notification(s) non lue(s)` : 'Notifications'} onClick={onBell || (() => onNavigate('reminders'))}>
        <Bell size={17} />{pendingReminders > 0 && <i className="badge count">{pendingReminders > 9 ? '9+' : pendingReminders}</i>}</button>
      <button className="user" onClick={onAvatar} title="Changer mon avatar">
        <UserAvatar settings={settings} size={40} />
        <div style={{ textAlign: 'left' }}><div>{name}</div><div className="plan">Premium</div></div>
      </button>
      <div className="clock">
        <div className="date">{date.charAt(0).toUpperCase() + date.slice(1)}</div>
        <div className="time">{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>
      </div>
      <div className="winctl">
        <button onClick={bridge.win.minimize} title="Réduire"><Minus size={15} /></button>
        <button onClick={bridge.win.maximize} title={max ? 'Niveau inférieur' : 'Agrandir'}>{max ? <Copy size={13} /> : <Square size={13} />}</button>
        <button className="close" onClick={bridge.win.close} title="Fermer"><X size={16} /></button>
      </div>
    </header>
  );
}

/**
 * Dégradés SVG partagés par toutes les icônes (charte « Icônes d'exception ») :
 * orange clair en haut → orange profond en bas, et une version translucide pour le remplissage.
 * Unités « userSpaceOnUse » (repère 24×24 des icônes) : fonctionne aussi pour les traits droits.
 */
export function IconDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ci-stroke" gradientUnits="userSpaceOnUse" x1="4" y1="1" x2="20" y2="23">
          {/* Couleurs liées à l'accent choisi dans Apparence */}
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--orange-2) 75%, white)' }} />
          <stop offset="0.45" style={{ stopColor: 'var(--orange)' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--orange) 85%, black)' }} />
        </linearGradient>
        <linearGradient id="ci-fill" gradientUnits="userSpaceOnUse" x1="4" y1="1" x2="20" y2="23">
          <stop offset="0" style={{ stopColor: 'var(--orange-2)', stopOpacity: 0.7 }} />
          <stop offset="1" style={{ stopColor: 'var(--orange)', stopOpacity: 0.35 }} />
        </linearGradient>
        {/* Halo lumineux ; région fixe en coordonnées utilisateur pour ne jamais rogner les traits fins */}
        <filter id="ci-glow" filterUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36">
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.15" result="blur" />
          <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 0.55 0 0 0  0 0 0 0 0  0 0 0 0.85 0" result="glow" />
          <feMerge><feMergeNode in="glow" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
    </svg>
  );
}

export function PageTitle({ icon: I, title, sub, children }) {
  return (
    <div className="page-title">
      <span className="ci-box big"><I size={26} /></span>
      <div className="pt-text"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="pt-actions">{children}</div>}
    </div>
  );
}

/** Page ou liste vide : réticule dessiné autour de l'icône, une phrase, et un bouton pour commencer.
 *  `more` : autres boutons, par exemple un exemple à essayer.
 *  `focus` : début du texte indicatif (placeholder) du champ à activer quand le formulaire est déjà à l'écran. */
export function Empty({ icon: I, children, action, onAction, focus, disabled, small, more }) {
  const run = onAction || (() => { const f = [...document.querySelectorAll('.page input, .page textarea')].find((x) => x.placeholder.startsWith(focus)); f?.scrollIntoView({ block: 'center' }); f?.focus(); });
  return (
    <div className={'blank' + (small ? ' small' : '')}>
      <div className="blank-art" aria-hidden="true">
        <svg viewBox="0 0 160 160"><circle className="b1" cx="80" cy="80" r="74" /><circle className="b2" cx="80" cy="80" r="60" /><path className="b3" d="M80 32a48 48 0 0 1 48 48M80 128a48 48 0 0 1-48-48" /><path className="b4" d="M80 0v14M80 146v14M0 80h14M146 80h14" /></svg>
        <I size={30} />
      </div>
      <p>{children}</p>
      {(action || more) && <div className="blank-acts">{action && <button className="btn" onClick={run} disabled={disabled}>{action}</button>}{more}</div>}
    </div>
  );
}

/** Entrée et Espace sur un élément `role="button"` (pas sur les boutons qu'il contient). */
export const onPress = (fn) => (e) => {
  if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault(); fn();
};

export function Switch({ on, onChange, title, label }) {
  return (
    <button className={'switch' + (on ? ' on' : '')} title={title} aria-label={label} onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      <i />
    </button>
  );
}

export function Tabs({ tabs, value, onChange }) {
  // Le bouton Retour revient d'abord aux onglets précédemment ouverts dans la page.
  const stack = useRef([]);
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    const h = (e) => {
      if (!stack.current.length) return;
      e.preventDefault();
      cb.current(stack.current.pop());
    };
    window.addEventListener('clara:back', h);
    return () => window.removeEventListener('clara:back', h);
  }, []);
  const change = (id) => { setMenu(false); if (id !== value) { stack.current.push(value); onChange(id); } };
  // Une seule ligne : ce qui ne tient pas va dans « Plus ». Les largeurs viennent d'une copie invisible.
  const box = useRef(null); const ghost = useRef(null);
  const [menu, setMenu] = useState(false);
  const [shown, setShown] = useState(null);
  const at = tabs.findIndex((t) => t.id === value);
  const sig = tabs.map((t) => t.label + (t.count ?? '')).join('|');
  useLayoutEffect(() => {
    const fit = () => {
      if (!ghost.current) return;
      const w = [...ghost.current.children].map((e) => Math.ceil(e.getBoundingClientRect().width));
      const next = fitTabs(w.slice(0, -1), box.current.clientWidth, w[w.length - 1], at);
      setShown((s) => (s && s.join() === next.join() ? s : next));
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(box.current); ro.observe(ghost.current);
    return () => ro.disconnect();
  }, [sig, at]);
  useEffect(() => {
    if (!menu) return undefined;
    const off = (e) => { if (!e.target.closest?.('.tabs-more')) setMenu(false); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(false); box.current?.querySelector('.tabs-more > button')?.focus(); } };
    window.addEventListener('pointerdown', off); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('keydown', key, true); };
  }, [menu]);
  const inside = (t) => <>{t.icon && <t.icon size={15} />}{t.label}{t.count != null && <span className="n">{t.count}</span>}</>;
  const vis = shown ? shown.map((i) => tabs[i]).filter(Boolean) : tabs;
  const rest = tabs.filter((t) => !vis.includes(t));
  return (
    <div className="tabs" ref={box}>
      {vis.map((t) => <button key={t.id} data-tab={t.id} className={value === t.id ? 'active' : ''} aria-current={value === t.id ? 'true' : undefined} onClick={() => change(t.id)}>{inside(t)}</button>)}
      {rest.length > 0 && (
        <div className="tabs-more" onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMenu(false); }}>
          <button aria-expanded={menu} onClick={() => setMenu((m) => !m)}>Plus<span className="n">{rest.length}</span><ChevronDown size={14} /></button>
          {menu && <div className="tabs-menu">{rest.map((t) => <button key={t.id} onClick={() => change(t.id)}>{inside(t)}</button>)}</div>}
        </div>
      )}
      <div className="tabs-ghost" ref={ghost} aria-hidden="true">
        {tabs.map((t) => <span key={t.id}>{inside(t)}</span>)}
        <span>Plus<span className="n">{tabs.length}</span><ChevronDown size={14} /></span>
      </div>
    </div>
  );
}

export function Footer({ onNavigate }) {
  return (
    <div className="footer">
      <Wordmark baseline={false} size={22} />
      <div className="ft-tag">L'intelligence augmentée — pour un monde meilleur</div>
      <div className="links">
        <button onClick={() => onNavigate?.('security')}>Confidentialité et données</button>
        <button onClick={() => onNavigate?.('settings')}>Paramètres</button>
        <button onClick={() => window.dispatchEvent(new CustomEvent('clara:whatsnew'))}>Quoi de neuf</button>
        <button onClick={async () => { const r = await bridge.guide.open(); if (!r.ok) bridge.notify('Tutoriel', r.error, null, true); }}>Tutoriel</button>
      </div>
      <div className="signature">L'avenir commence ici.</div>
    </div>
  );
}
