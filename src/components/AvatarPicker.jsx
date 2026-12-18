import { useEffect, useState } from 'react';
import { User, Bot, Leaf, ArrowRight, X, Upload, Check, LayoutGrid } from 'lucide-react';
import { AVATARS, AVATAR_GROUPS, avatarSrc } from '../avatars.js';
import { bridge } from '../bridge.js';
import { shrinkImage } from '../attachments.js';
import { ClaraText } from './ui.jsx';
import Overlay from './Overlay.jsx';

const GROUP_ICONS = { humain: User, robot: Bot, hybride: Leaf };

/** Avatar rond de l'utilisateur (image choisie, sinon initiale). */
export function UserAvatar({ settings, size = 40, className = 'avatar', onClick, title }) {
  const [broken, setBroken] = useState(null);
  const raw = avatarSrc(settings);
  const src = raw && raw !== broken ? raw : null; // image illisible : on revient à l'initiale (jamais un disque noir)
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={className + (src ? ' has-img' : '')} style={{ width: size, height: size, fontSize: size * 0.4 }} onClick={onClick} title={title}>
      {src ? <img src={src} alt="" draggable="false" onError={() => setBroken(raw)} /> : (settings?.userName || '?').slice(0, 1).toUpperCase()}
    </Tag>
  );
}

/** Choix de l'avatar de profil : 30 identités (humains, robots/IA, hybrides) ou photo personnelle. */
export default function AvatarPicker({ settings, setSettings, onClose }) {
  const [sel, setSel] = useState(settings.avatar || null);
  const [custom, setCustom] = useState(settings.avatarCustom || null);
  const [group, setGroup] = useState('all');

  // « Retour » ferme le sélecteur (Échap : voir Overlay).
  useEffect(() => {
    const back = (e) => { e.preventDefault(); onClose(); };
    window.addEventListener('clara:back', back);
    return () => window.removeEventListener('clara:back', back);
  }, []);  

  const importPhoto = async () => {
    const [p] = await bridge.fs.pickFiles();
    if (!p) return;
    const r = await bridge.fs.read(p);
    if (!r.ok || r.kind !== 'image') { alert(r.error || 'Choisissez une image (PNG, JPG, WebP).'); return; }
    // Recadrage carré centré, 256 px
    const img = new Image();
    img.src = `data:${r.mime};base64,${await shrinkImage(r.image, r.mime)}`;
    await img.decode();
    const s = Math.min(img.width, img.height);
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
    setCustom(c.toDataURL('image/jpeg', 0.9));
    setSel('custom');
  };

  const confirm = () => {
    setSettings((s) => ({ ...s, avatar: sel, ...(sel === 'custom' ? { avatarCustom: custom } : {}) }));
    onClose();
  };

  const chosen = sel === 'custom' ? { name: 'Ma photo', src: custom } : AVATARS.find((a) => a.id === sel);
  const groups = group === 'all' ? AVATAR_GROUPS : AVATAR_GROUPS.filter((g) => g.id === group);

  return (
    <Overlay label="Avatars de profil" onClose={onClose} boxClass="avatar-picker" style={{ paddingTop: '4vh', zIndex: 140 }}>
        <div className="ap-head">
          <div>
            <h2>Avatars de profil</h2>
            <p>30 identités pour tous les horizons</p>
          </div>
          <div className="ap-filters">
            {[{ id: 'all', label: 'Tous', icon: LayoutGrid }, ...AVATAR_GROUPS.map((g) => ({ ...g, icon: GROUP_ICONS[g.id] }))].map((g) => (
              <button key={g.id} className={group === g.id ? 'on' : ''} onClick={() => setGroup(g.id)}><g.icon size={13} />{g.label}</button>
            ))}
          </div>
          <button className="icon-btn" onClick={onClose} title="Fermer"><X size={16} /></button>
        </div>

        <div className="ap-body">
          {groups.map((g) => {
            const I = GROUP_ICONS[g.id];
            return (
              <div key={g.id} className="ap-row">
                <div className="ap-cat"><I size={30} /><b>{g.label}</b><small>{g.desc}</small></div>
                <div className="ap-grid">
                  {AVATARS.filter((a) => a.group === g.id).map((a) => (
                    <button key={a.id} className={'ap-item' + (sel === a.id ? ' on' : '')} onClick={() => setSel(a.id)} onDoubleClick={() => { setSettings((s) => ({ ...s, avatar: a.id })); onClose(); }}>
                      <span className="ap-num">{a.id}</span>
                      <span className="ap-ring"><img src={a.src} alt={a.name} draggable="false" loading="lazy" /></span>
                      {sel === a.id && <span className="ap-check"><Check size={12} strokeWidth={3} /></span>}
                      <span className="ap-name">{a.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="ap-foot">
          <div className="ap-preview">
            {chosen?.src ? <span className="ap-ring big"><img src={chosen.src} alt="" /></span> : <span className="ap-ring big empty"><User size={30} /></span>}
            <div>
              <div className="ap-title">Sélectionnez votre avatar</div>
              <div className="muted" style={{ fontSize: 12.5 }}>{chosen ? <>Vous serez <b style={{ color: '#fff' }}>{chosen.name}</b> aux côtés de <ClaraText small />.</> : 'Une identité. Une expérience unique.'}</div>
            </div>
          </div>
          <button className="btn ghost" onClick={importPhoto} disabled={!bridge.isDesktop}><Upload size={15} /> Ma propre photo</button>
          {settings.avatar && <button className="btn ghost" onClick={() => { setSettings((s) => ({ ...s, avatar: null })); onClose(); }}>Aucun avatar</button>}
          <button className="btn ap-confirm" onClick={confirm} disabled={!sel}>Confirmer mon avatar <ArrowRight size={16} /></button>
        </div>
    </Overlay>
  );
}
